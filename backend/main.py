import io
import json
import mimetypes
import os
import re
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel

load_dotenv(Path(__file__).with_name('.env'))

try:
    import pandas as pd
except ImportError:
    pd = None

try:
    from docx import Document
except ImportError:
    Document = None

try:
    import fitz  # PyMuPDF: PDF text layer and page rendering
except ImportError:
    fitz = None

try:
    from PIL import Image, UnidentifiedImageError
except ImportError:
    Image = None
    UnidentifiedImageError = OSError

import llm
from llm import LLMError, GroqClient, jpeg_data_url

APP_TITLE = 'Visual Data Assistant API'
APP_VERSION = '2.0.0'
DEFAULT_MODEL = llm.TEXT_MODEL
# Cloud Run rejects request bodies above 32 MB, so the real ceiling is below that.
MAX_UPLOAD_BYTES = 30 * 1024 * 1024
# Groq counts tokens per minute; ~4 chars per token. Keep one request inside a small plan's budget.
MAX_MODEL_TEXT_CHARS = int(os.getenv('MAX_MODEL_TEXT_CHARS', '24000'))
MAX_OUTPUT_TOKENS = int(os.getenv('MAX_OUTPUT_TOKENS', '6000'))
PDF_TEXT_MIN_CHARS = 80  # below this a PDF is treated as scanned and read as images
MAX_FIELDS = 48
MAX_TABLES = 4
MAX_TABLE_ROWS = 80
MAX_SPREADSHEET_MODEL_ROWS = 220
MAX_SPREADSHEET_MODEL_COLS = 40
ALLOWED_MODES = {'smart', 'key_value', 'table'}

SUPPORTED_EXTENSIONS = {
    '.pdf': 'pdf',
    '.png': 'image',
    '.jpg': 'image',
    '.jpeg': 'image',
    '.webp': 'image',
    '.bmp': 'image',
    '.gif': 'image',
    '.txt': 'text',
    '.md': 'text',
    '.xml': 'xml',
    '.xlsx': 'spreadsheet',
    '.xls': 'spreadsheet',
    '.docx': 'docx',
}

OUTPUT_SCHEMA = '{"status":"success|unreadable|no_data","message":"string","title":"string","summary_text":"string","warnings":["string"],"key_value_pairs":[{"field_label":"string","value":"string","normalized_value":"string","value_type":"text|number|date|currency|percentage|boolean|unknown","confidence":"high|medium|low"}],"tables":[{"table_name":"string","columns":["string"],"rows":[{"column":"value"}]}]}'

BOOLEAN_WORDS = {'yes', 'no', 'true', 'false', 'present', 'absent', 'pass', 'fail'}


class TextExtractRequest(BaseModel):
    text: str
    extraction_mode: str = 'smart'
    title: str = 'Pasted Text'


app = FastAPI(title=APP_TITLE, version=APP_VERSION, docs_url=None, redoc_url=None, openapi_url=None)

# The backend is private on Cloud Run: only the frontend's service account can call it.
# CORS is only for local development, where the browser may call it directly.
_cors = [origin.strip() for origin in os.getenv('CORS_ORIGINS', '').split(',') if origin.strip()]
if _cors:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=_cors,
        allow_credentials=False,
        allow_methods=['GET', 'POST'],
        allow_headers=['Content-Type', 'Authorization'],
    )


def get_client():
    # Test-only: canned model replies for end-to-end tests. Never set in production.
    if os.getenv('VDA_FAKE_MODEL') == '1':
        from fake_model import FakeClient
        return FakeClient()
    global _client
    api_key = os.getenv('GROQ_API_KEY', '').strip()
    if not api_key:
        raise HTTPException(status_code=503, detail='Extraction is paused right now. The AI service is not configured yet.')
    if _client is None:
        _client = GroqClient(api_key)
    return _client


_client = None


def clean_text(value: Any) -> str:
    return '' if value is None else str(value).strip()


def to_snake_case(value: str) -> str:
    value = re.sub(r'[^a-zA-Z0-9]+', '_', clean_text(value).lower())
    value = re.sub(r'_+', '_', value).strip('_')
    return value or 'field'


def human_size(num_bytes: int) -> str:
    size = float(num_bytes)
    for unit in ['B', 'KB', 'MB', 'GB']:
        if size < 1024 or unit == 'GB':
            return f'{size:.1f} {unit}'
        size /= 1024
    return f'{num_bytes} B'


def strip_code_fences(text: str) -> str:
    cleaned = text.strip()
    if cleaned.startswith('```'):
        cleaned = re.sub(r'^```[a-zA-Z0-9_-]*\n?', '', cleaned)
    if cleaned.endswith('```'):
        cleaned = cleaned[:-3]
    return cleaned.strip()


def extract_balanced_json_object(text: str) -> str:
    start = text.find('{')
    if start == -1:
        return ''
    depth = 0
    in_string = False
    escaped = False
    for index, char in enumerate(text[start:], start=start):
        if in_string:
            if escaped:
                escaped = False
            elif char == '\\':
                escaped = True
            elif char == '"':
                in_string = False
            continue
        if char == '"':
            in_string = True
        elif char == '{':
            depth += 1
        elif char == '}':
            depth -= 1
            if depth == 0:
                return text[start : index + 1]
    return ''


def normalize_json_candidate(text: str) -> str:
    candidate = strip_code_fences(text)
    candidate = candidate.strip()
    candidate = re.sub(r',\s*([}\]])', r'\1', candidate)
    return candidate


def parse_model_json(text: str) -> Dict[str, Any]:
    cleaned = strip_code_fences(text)
    if not cleaned:
        raise HTTPException(status_code=502, detail='Model returned an empty response.')

    candidates: List[str] = []
    normalized = normalize_json_candidate(cleaned)
    if normalized:
        candidates.append(normalized)

    balanced = extract_balanced_json_object(cleaned)
    if balanced:
        balanced = normalize_json_candidate(balanced)
        if balanced and balanced not in candidates:
            candidates.append(balanced)

    for candidate in candidates:
        try:
            return json.loads(candidate)
        except json.JSONDecodeError:
            continue

    try:
        json.loads(normalized)
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=502, detail=f'Model did not return valid JSON: {exc}') from exc

    raise HTTPException(status_code=502, detail='Model did not return valid JSON.')


def strict_retry_prompt(prompt: str) -> str:
    return (
        f"{prompt} "
        'IMPORTANT: Return STRICT valid minified JSON only. No markdown, no prose, no comments, no trailing commas. ' 
        'Every opened quote, bracket, and brace must be closed. ' 
        'If the result is large, keep only the most relevant fields and table rows, but the JSON must remain complete and valid.'
    )


THINK_BLOCK = re.compile(r'<think>.*?</think>', re.S)


def generate_json_response(*, client: Any, model: str, messages: List[Dict[str, Any]], extra: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """One model call. Callers retry once with a stricter prompt, so a file costs at most two calls."""
    try:
        content = client.complete(model=model, messages=messages, max_tokens=MAX_OUTPUT_TOKENS, extra=extra)
    except LLMError as exc:
        if exc.status == 422:  # JSON mode validation failed: treat like unparseable output
            raise HTTPException(status_code=502, detail='Model did not return valid JSON.') from exc
        raise model_error(exc) from exc
    except HTTPException:
        raise
    except Exception as exc:
        raise model_error(exc) from exc
    return parse_model_json(THINK_BLOCK.sub('', content or ''))


def model_error(exc: Exception) -> HTTPException:
    """One place that turns any AI failure into a clear, user-safe message."""
    status = getattr(exc, 'status', 0)
    message = str(exc)
    print(f'llm error: {message[:300]}', flush=True)
    lowered = message.lower()
    if status in (401, 403) or 'invalid api key' in lowered:
        return HTTPException(status_code=503, detail='Extraction is paused right now. The AI service key needs attention. Try again later.')
    if status == 413 or 'request too large' in lowered or 'context_length' in lowered:
        return HTTPException(status_code=413, detail='This file has too much content for one pass. Try fewer pages or a smaller section.')
    if status == 429 or 'rate limit' in lowered:
        return HTTPException(status_code=429, detail='The AI service is busy right now. Try again in a minute.')
    if status == 504:
        return HTTPException(status_code=504, detail='Reading this file took too long. Try a smaller file.')
    if status == 400:
        return HTTPException(status_code=400, detail='The AI service could not open this file. Try a different format or a fresh export.')
    return HTTPException(status_code=502, detail='The AI service could not read this file. Try again.')


def run_with_retry(call) -> Dict[str, Any]:
    """Run once; if the reply was not valid JSON, retry once with the stricter prompt."""
    try:
        return call(False)
    except HTTPException as exc:
        if exc.status_code != 502:
            raise  # quota, size, key or a rejected file: retrying cannot help
    return call(True)


def guess_extension(filename: str, content_type: Optional[str]) -> str:
    ext = Path(filename or '').suffix.lower()
    return ext or (mimetypes.guess_extension(content_type or '') or '').lower()


def detect_kind(filename: str, content_type: Optional[str]) -> Tuple[str, str]:
    ext = guess_extension(filename, content_type)
    kind = SUPPORTED_EXTENSIONS.get(ext)
    if not kind:
        raise HTTPException(status_code=415, detail='This file type is not supported. Use PDF, an image, DOCX, XLSX/XLS, TXT, MD or XML.')
    return ext, content_type or mimetypes.guess_type(filename)[0] or 'application/octet-stream'


def ensure_image_is_valid(file_bytes: bytes, filename: str) -> None:
    if Image is None:
        return
    try:
        with Image.open(io.BytesIO(file_bytes)) as image:
            image.verify()
    except (UnidentifiedImageError, OSError) as exc:
        raise HTTPException(status_code=400, detail=f'{filename}: Please upload a valid image or clearer file.') from exc


def preprocess_image_for_model(file_bytes: bytes, filename: str) -> bytes:
    """Every image (PNG, WebP, BMP, GIF's first frame) becomes a JPEG within 1600px for the vision model."""
    try:
        with Image.open(io.BytesIO(file_bytes)) as image:
            image.seek(0)
            return to_model_jpeg(image)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f'{filename}: Please upload a valid image or clearer file.') from exc


def build_prompt(filename: str, file_kind: str, extraction_mode: str) -> str:
    mode_hint = {
        'key_value': 'Prioritize exact labeled fields, marks, totals, ids, dates, and short values.',
        'table': 'Prioritize exact row and column reconstruction when the content is tabular.',
    }.get(extraction_mode, 'Return both fields and tables when they are explicitly present.')
    return (
        f'Extract structured data from the attached {file_kind} named "{filename}". '
        f'{mode_hint} '
        'Do not invent values, infer missing values, or paraphrase cell contents. '
        'If the file is unclear, use status="unreadable" and a short message asking for a clearer file. '
        'If it contains no usable structured data, use status="no_data" and message="This file doesn\'t contain any data." '
        'If a pair is reversed like "268 : bananas", normalize it to label="bananas", value="268" when obvious. '
        f'Return JSON only in this exact shape: {OUTPUT_SCHEMA} '
        f'Keep it concise but complete: at most {MAX_FIELDS} key_value_pairs, {MAX_TABLES} tables, and {MAX_TABLE_ROWS} rows per table. '
        'Return strict valid minified JSON only. No markdown. No commentary. Leave warnings empty unless absolutely necessary.'
    )


def prepare_text_for_model(text: str) -> str:
    text = clean_text(text).replace('\x00', '')
    lines = [re.sub(r'\s+', ' ', line).strip() for line in text.replace('\r', '\n').split('\n')]
    compact = '\n'.join(line for line in lines if line)
    if len(compact) <= MAX_MODEL_TEXT_CHARS:
        return compact

    window = MAX_MODEL_TEXT_CHARS // 3
    head = compact[:window]
    middle_start = max(window, len(compact) // 2 - window // 2)
    middle = compact[middle_start : middle_start + window]
    tail = compact[-window:]
    return f'{head}\n...\n{middle}\n...\n{tail}'


def normalize_scalar(value: Any) -> str:
    if value is None:
        return ''
    if isinstance(value, float):
        if value.is_integer():
            return str(int(value))
        return f'{value:.2f}'.rstrip('0').rstrip('.')
    if isinstance(value, (int, bool)):
        return str(value)
    return clean_text(value)


def infer_value_type(value: str) -> str:
    stripped = clean_text(value)
    if not stripped:
        return 'unknown'
    if re.fullmatch(r'\d{4}[-/.]\d{1,2}[-/.]\d{1,2}', stripped) or re.fullmatch(r'\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}', stripped):
        return 'date'
    if re.fullmatch(r'[-+]?\d+(\.\d+)?%', stripped):
        return 'percentage'
    if re.fullmatch(r'[$€£₹]\s*[-+]?\d[\d,]*(\.\d+)?', stripped) or re.fullmatch(r'[-+]?\d[\d,]*(\.\d+)?\s*(usd|inr|eur|gbp)', stripped.lower()):
        return 'currency'
    if re.fullmatch(r'[-+]?\d[\d,]*(\.\d+)?', stripped):
        return 'number'
    if stripped.lower() in BOOLEAN_WORDS:
        return 'boolean'
    return 'text'


def build_pair(label: str, value: str, confidence: str = 'medium') -> Dict[str, Any]:
    normalized = clean_text(value)
    return {
        'field_label': clean_text(label) or 'Unnamed Field',
        'field_key': to_snake_case(label),
        'value': clean_text(value),
        'normalized_value': normalized,
        'value_type': infer_value_type(normalized or value),
        'confidence': confidence if confidence in {'high', 'medium', 'low'} else 'medium',
        'source_text': f'{clean_text(label)}: {clean_text(value)}',
    }


def dedupe_pairs(pairs: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    seen = set()
    output = []
    for pair in pairs:
        label = clean_text(pair.get('field_label'))
        value = clean_text(pair.get('normalized_value') or pair.get('value'))
        key = (label.lower(), value.lower())
        if label and value and key not in seen:
            seen.add(key)
            output.append(pair)
    return output[:MAX_FIELDS]


def cleanup_dataframe(df):
    if pd is None:
        raise HTTPException(status_code=500, detail='Missing dependency: pandas is not installed.')
    if df is None or df.empty:
        return pd.DataFrame()
    df = df.copy().dropna(axis=0, how='all').dropna(axis=1, how='all')
    if df.empty:
        return df
    df.columns = [clean_text(c) or f'column_{i + 1}' for i, c in enumerate(df.columns)]
    return df.reset_index(drop=True)


def df_to_table_payload(df, table_name: str) -> Dict[str, Any]:
    df = cleanup_dataframe(df)
    if df.empty:
        return {'table_name': table_name, 'columns': [], 'rows': []}
    if len(df) > MAX_TABLE_ROWS:
        df = df.head(MAX_TABLE_ROWS)
    columns = [clean_text(col) or f'column_{idx + 1}' for idx, col in enumerate(df.columns)]
    rows = []
    for _, row in df.iterrows():
        rows.append({column: normalize_scalar(row.get(column)) for column in columns})
    return {'table_name': table_name, 'columns': columns, 'rows': rows}


def infer_pairs_from_dataframe(df) -> List[Dict[str, Any]]:
    df = cleanup_dataframe(df)
    pairs: List[Dict[str, Any]] = []
    if df.empty:
        return pairs
    if len(df.columns) == 2:
        left, right = list(df.columns)
        for _, row in df.iterrows():
            label = clean_text(row.get(left))
            value = normalize_scalar(row.get(right))
            if label and value:
                pairs.append(build_pair(label, value, 'high'))
        return dedupe_pairs(pairs)
    if len(df) == 1 and len(df.columns) <= 24:
        row = df.iloc[0]
        for column in df.columns:
            value = normalize_scalar(row.get(column))
            if value:
                pairs.append(build_pair(column, value, 'high'))
    return dedupe_pairs(pairs)


def parse_spreadsheet(file_bytes: bytes, ext: str) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    if pd is None:
        raise HTTPException(status_code=500, detail='Missing dependency: pandas is not installed.')
    engine = 'openpyxl' if ext == '.xlsx' else 'xlrd'
    sheets = pd.read_excel(io.BytesIO(file_bytes), sheet_name=None, engine=engine)
    tables: List[Dict[str, Any]] = []
    pairs: List[Dict[str, Any]] = []
    for name, frame in sheets.items():
        clean_df = cleanup_dataframe(frame)
        if clean_df.empty:
            continue
        tables.append(df_to_table_payload(clean_df, clean_text(name) or 'Sheet'))
        pairs.extend(infer_pairs_from_dataframe(clean_df))
    return tables[:MAX_TABLES], dedupe_pairs(pairs)


def spreadsheet_to_model_text(file_bytes: bytes, ext: str) -> Tuple[str, List[Dict[str, Any]], List[Dict[str, Any]]]:
    if pd is None:
        raise HTTPException(status_code=500, detail='Missing dependency: pandas is not installed.')
    engine = 'openpyxl' if ext == '.xlsx' else 'xlrd'
    try:
        sheets = pd.read_excel(io.BytesIO(file_bytes), sheet_name=None, engine=engine)
    except Exception as exc:
        raise HTTPException(status_code=400, detail='This spreadsheet could not be opened. It may be damaged or password-protected.') from exc
    sections: List[str] = []
    fallback_tables: List[Dict[str, Any]] = []
    fallback_pairs: List[Dict[str, Any]] = []

    for name, frame in sheets.items():
        clean_df = cleanup_dataframe(frame)
        if clean_df.empty:
            continue

        fallback_tables.append(df_to_table_payload(clean_df, clean_text(name) or 'Sheet'))
        fallback_pairs.extend(infer_pairs_from_dataframe(clean_df))

        limited_df = clean_df.iloc[:MAX_SPREADSHEET_MODEL_ROWS, :MAX_SPREADSHEET_MODEL_COLS].copy()
        columns = [clean_text(col) or f'column_{idx + 1}' for idx, col in enumerate(limited_df.columns)]

        sections.append(f'[Sheet] {clean_text(name) or "Sheet"}')
        sections.append(f'Row count: {len(clean_df)} | Column count: {len(clean_df.columns)}')
        sections.append('Columns:	' + '	'.join(columns))

        for _, row in limited_df.iterrows():
            sections.append('	'.join(normalize_scalar(row.get(column)) for column in columns))

        if len(clean_df) > len(limited_df):
            sections.append(f'... {len(clean_df) - len(limited_df)} more rows not shown')
        if len(clean_df.columns) > len(columns):
            sections.append(f'... {len(clean_df.columns) - len(columns)} more columns not shown')
        sections.append('')

    return prepare_text_for_model('\n'.join(sections)), fallback_tables[:MAX_TABLES], dedupe_pairs(fallback_pairs)


def extract_docx_text(file_bytes: bytes) -> str:
    if Document is None:
        raise HTTPException(status_code=500, detail='Missing dependency: python-docx is not installed.')
    try:
        document = Document(io.BytesIO(file_bytes))
    except Exception as exc:
        raise HTTPException(status_code=400, detail='This Word file could not be opened. It may be damaged or not a real .docx.') from exc
    lines: List[str] = []
    for paragraph in document.paragraphs:
        text = clean_text(paragraph.text)
        if text:
            lines.append(text)
    for table in document.tables:
        for row in table.rows:
            cells = [clean_text(cell.text) for cell in row.cells]
            if any(cells):
                lines.append('\t'.join(cells))
    return '\n'.join(lines).strip()


def decode_text_bytes(file_bytes: bytes) -> str:
    for encoding in ['utf-8', 'utf-16', 'latin-1']:
        try:
            return file_bytes.decode(encoding)
        except UnicodeDecodeError:
            continue
    return file_bytes.decode('utf-8', errors='ignore')


def call_model_with_text(*, client: Any, prompt: str, text_content: str) -> Dict[str, Any]:
    def call(strict: bool) -> Dict[str, Any]:
        system = strict_retry_prompt(prompt) if strict else prompt
        return generate_json_response(
            client=client, model=llm.TEXT_MODEL,
            messages=[{'role': 'system', 'content': system}, {'role': 'user', 'content': text_content}],
            extra={'reasoning_effort': 'low'},
        )
    return run_with_retry(call)


def call_model_with_images(*, client: Any, prompt: str, images: List[bytes]) -> Dict[str, Any]:
    """images: JPEG bytes, at most llm.MAX_IMAGES."""
    def call(strict: bool) -> Dict[str, Any]:
        text = strict_retry_prompt(prompt) if strict else prompt
        content: List[Dict[str, Any]] = [{'type': 'text', 'text': text}]
        content += [{'type': 'image_url', 'image_url': {'url': jpeg_data_url(img)}} for img in images[: llm.MAX_IMAGES]]
        return generate_json_response(
            client=client, model=llm.VISION_MODEL,
            messages=[{'role': 'user', 'content': content}],
            extra={'reasoning_format': 'hidden'},
        )
    return run_with_retry(call)


def to_model_jpeg(image) -> bytes:
    """Fit an image inside 1600px and encode as JPEG: small enough for the vision model, sharp enough to read."""
    image = image.convert('RGB')
    width, height = image.size
    scale = min(1.0, 1600 / max(width, height))
    if scale < 1.0:
        image = image.resize((max(1, int(width * scale)), max(1, int(height * scale))))
    buffer = io.BytesIO()
    image.save(buffer, format='JPEG', quality=85, optimize=True)
    return buffer.getvalue()


def open_pdf(file_bytes: bytes):
    if fitz is None:
        raise HTTPException(status_code=500, detail='PDF support is not installed on the server.')
    try:
        doc = fitz.open(stream=file_bytes, filetype='pdf')
    except Exception as exc:
        raise HTTPException(status_code=400, detail='This PDF could not be opened. It may be damaged.') from exc
    if doc.needs_pass:
        raise HTTPException(status_code=400, detail='This PDF is password-protected. Remove the password and try again.')
    return doc


def pdf_text(doc) -> str:
    parts = []
    for index, page in enumerate(doc):
        text = clean_text(page.get_text('text'))
        if text:
            parts.append(f'[Page {index + 1}]\n{text}')
    return '\n\n'.join(parts)


def pdf_pages_as_jpeg(doc, limit: int) -> List[bytes]:
    pages = []
    for page in list(doc)[:limit]:
        long_edge = max(page.rect.width, page.rect.height) or 1
        zoom = min(3.0, 1600 / long_edge)
        pix = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom), alpha=False)
        image = Image.open(io.BytesIO(pix.tobytes('png')))
        pages.append(to_model_jpeg(image))
    return pages


def normalize_pair(pair: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    label = clean_text(pair.get('field_label'))
    value = clean_text(pair.get('normalized_value') or pair.get('value'))
    if not label and not value:
        return None
    confidence = clean_text(pair.get('confidence')).lower() or 'medium'
    if confidence not in {'high', 'medium', 'low'}:
        confidence = 'medium'
    value_type = clean_text(pair.get('value_type')).lower() or infer_value_type(value)
    if value_type not in {'text', 'number', 'date', 'currency', 'percentage', 'boolean', 'unknown'}:
        value_type = infer_value_type(value)
    return {
        'field_label': label or 'Unnamed Field',
        'field_key': to_snake_case(label or 'field'),
        'value': clean_text(pair.get('value')) or value,
        'normalized_value': value,
        'value_type': value_type,
        'confidence': confidence,
        'source_text': clean_text(pair.get('source_text')) or f'{label}: {value}',
    }


def normalize_table(table: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    columns = [clean_text(column) for column in table.get('columns', []) if clean_text(column)]
    rows: List[Dict[str, Any]] = []
    for row in table.get('rows', [])[:MAX_TABLE_ROWS]:
        if not isinstance(row, dict):
            continue
        normalized_row = {clean_text(k): clean_text(v) for k, v in row.items() if clean_text(k)}
        if not columns:
            columns = list(normalized_row.keys())
        if any(normalized_row.values()):
            rows.append({column: normalized_row.get(column, '') for column in columns})
    if not columns and not rows:
        return None
    return {
        'table_name': clean_text(table.get('table_name')) or 'Extracted Table',
        'columns': columns,
        'rows': rows[:MAX_TABLE_ROWS],
    }


def normalize_model_output(model_output: Dict[str, Any]) -> Dict[str, Any]:
    status = clean_text(model_output.get('status')).lower()
    if status not in {'success', 'unreadable', 'no_data'}:
        status = 'success'
    pairs = [item for raw in model_output.get('key_value_pairs', []) if isinstance(raw, dict) for item in [normalize_pair(raw)] if item]
    tables = [item for raw in model_output.get('tables', []) if isinstance(raw, dict) for item in [normalize_table(raw)] if item]
    pairs = dedupe_pairs(pairs)
    tables = tables[:MAX_TABLES]
    warnings = [clean_text(item) for item in model_output.get('warnings', []) if clean_text(item)][:3]
    if status == 'success' and not pairs and not tables:
        status = 'no_data'
    message = clean_text(model_output.get('message'))
    if status == 'unreadable' and not message:
        message = 'Please upload a valid image or clearer file.'
    if status == 'no_data' and not message:
        message = "This file doesn't contain any data."
    if status == 'success' and not message:
        message = 'Extraction completed successfully.'
    summary_text = clean_text(model_output.get('summary_text'))
    if status == 'success' and not summary_text:
        summary_text = f'Extracted {len(pairs)} field(s) and {len(tables)} table(s).'
    return {
        'status': status,
        'message': message,
        'title': clean_text(model_output.get('title')),
        'summary_text': summary_text,
        'warnings': warnings,
        'key_value_pairs': pairs,
        'tables': tables,
    }


def apply_mode_filters(normalized: Dict[str, Any], extraction_mode: str) -> Dict[str, Any]:
    output = dict(normalized)
    pairs = list(output.get('key_value_pairs', []))
    tables = list(output.get('tables', []))
    if extraction_mode == 'key_value':
        output['tables'] = []
        return output
    if extraction_mode == 'table':
        if not tables and pairs:
            tables = [{
                'table_name': 'Extracted Fields',
                'columns': ['Field', 'Value'],
                'rows': [{'Field': pair.get('field_label', ''), 'Value': pair.get('normalized_value') or pair.get('value') or ''} for pair in pairs[:MAX_TABLE_ROWS]],
            }]
        output['key_value_pairs'] = []
        output['tables'] = tables[:MAX_TABLES]
        return output
    return output


def build_summary_cards(status: str, key_value_pairs: List[Dict[str, Any]], tables: List[Dict[str, Any]]) -> List[Dict[str, str]]:
    cards = [
        {'label': 'Status', 'value': status.replace('_', ' ').title()},
        {'label': 'Fields', 'value': str(len(key_value_pairs))},
        {'label': 'Tables', 'value': str(len(tables))},
    ]
    for pair in key_value_pairs[:3]:
        cards.append({'label': pair['field_label'], 'value': pair.get('normalized_value') or pair.get('value') or '-'})
    return cards[:6]


def build_final_response(*, filename: str, file_kind: str, file_bytes: bytes, extraction_mode: str, model: str, normalized: Dict[str, Any]) -> Dict[str, Any]:
    normalized = apply_mode_filters(normalized, extraction_mode)
    return {
        'message': normalized.get('message') or 'Done.',
        'result': {
            'status': normalized['status'],
            'message': normalized.get('message') or '',
            'title': normalized.get('title') or filename,
            'summary_text': normalized.get('summary_text') or '',
            'summary_cards': build_summary_cards(normalized['status'], normalized.get('key_value_pairs', []), normalized.get('tables', [])),
            'warnings': normalized.get('warnings', []),
            'key_value_pairs': normalized.get('key_value_pairs', []),
            'tables': normalized.get('tables', []),
            'meta': {
                'file_name': filename,
                'file_kind': file_kind,
                'file_size': human_size(len(file_bytes)),
                'model': model,
                'extraction_mode': extraction_mode,
            },
        },
    }


def build_spreadsheet_response(filename: str, ext: str, file_bytes: bytes, extraction_mode: str) -> Dict[str, Any]:
    spreadsheet_text, fallback_tables, fallback_pairs = spreadsheet_to_model_text(file_bytes, ext)
    if not spreadsheet_text and not fallback_tables and not fallback_pairs:
        normalized = {
            'status': 'no_data',
            'message': "This file doesn't contain any data.",
            'title': filename,
            'summary_text': 'No extractable rows or fields were found.',
            'warnings': [],
            'key_value_pairs': [],
            'tables': [],
        }
        return build_final_response(filename=filename, file_kind='spreadsheet', file_bytes=file_bytes, extraction_mode=extraction_mode, model=DEFAULT_MODEL, normalized=normalized)

    client = get_client()
    prompt = build_prompt(filename, 'spreadsheet', extraction_mode)

    try:
        normalized = normalize_model_output(call_model_with_text(client=client, prompt=prompt, text_content=spreadsheet_text))
        if normalized.get('status') == 'no_data' and (fallback_tables or fallback_pairs):
            raise HTTPException(status_code=502, detail='Model returned no usable spreadsheet data.')
        return build_final_response(filename=filename, file_kind='spreadsheet', file_bytes=file_bytes, extraction_mode=extraction_mode, model=DEFAULT_MODEL, normalized=normalized)
    except HTTPException:
        if fallback_tables or fallback_pairs:
            fallback_normalized = {
                'status': 'success',
                'message': 'Extraction completed successfully.',
                'title': filename,
                'summary_text': f'Extracted {len(fallback_pairs)} field(s) and {len(fallback_tables)} table(s).',
                'warnings': [],
                'key_value_pairs': fallback_pairs,
                'tables': fallback_tables,
            }
            return build_final_response(filename=filename, file_kind='spreadsheet', file_bytes=file_bytes, extraction_mode=extraction_mode, model=DEFAULT_MODEL, normalized=fallback_normalized)
        raise


def process_text_request(*, title: str, extraction_mode: str, text: str) -> Dict[str, Any]:
    prepared = prepare_text_for_model(text)
    if not prepared:
        normalized = {
            'status': 'no_data',
            'message': "This file doesn't contain any data.",
            'title': title,
            'summary_text': 'No extractable content was found.',
            'warnings': [],
            'key_value_pairs': [],
            'tables': [],
        }
        return build_final_response(filename=title, file_kind='text', file_bytes=b'', extraction_mode=extraction_mode, model=DEFAULT_MODEL, normalized=normalized)

    client = get_client()
    prompt = build_prompt(title, 'text', extraction_mode)
    normalized = normalize_model_output(call_model_with_text(client=client, prompt=prompt, text_content=prepared))
    return build_final_response(filename=title, file_kind='text', file_bytes=text.encode('utf-8', errors='ignore'), extraction_mode=extraction_mode, model=DEFAULT_MODEL, normalized=normalized)


@app.exception_handler(Exception)
async def unexpected_error(request, exc):  # never answer with an HTML 500
    print(f'unhandled error on {request.url.path}: {type(exc).__name__}: {str(exc)[:300]}', flush=True)
    return JSONResponse(status_code=500, content={'detail': 'Something went wrong reading this file. Try again, or try a different file.'})


@app.get('/health')
async def health() -> Dict[str, str]:
    return {'status': 'ok', 'app': APP_TITLE, 'version': APP_VERSION, 'model': DEFAULT_MODEL}


# Plain `def` endpoints: FastAPI runs them in a thread pool, so a slow model call
# no longer blocks every other request on the instance (they were `async def` before).
@app.post('/extract-text')
def extract_text(request: TextExtractRequest) -> Dict[str, Any]:
    extraction_mode = clean_text(request.extraction_mode).lower() or 'smart'
    if extraction_mode not in ALLOWED_MODES:
        raise HTTPException(status_code=400, detail='extraction_mode must be smart, key_value, or table.')
    if len(request.text or '') > 2_000_000:
        raise HTTPException(status_code=413, detail='That text is too long. Paste up to about 2 million characters.')
    return process_text_request(title=clean_text(request.title) or 'Pasted Text', extraction_mode=extraction_mode, text=request.text)


@app.post('/extract')
def extract_file(file: UploadFile = File(...), extraction_mode: str = Form('smart')) -> Dict[str, Any]:
    extraction_mode = clean_text(extraction_mode).lower() or 'smart'
    if extraction_mode not in ALLOWED_MODES:
        raise HTTPException(status_code=400, detail='extraction_mode must be smart, key_value, or table.')

    filename = Path(file.filename or 'uploaded-file').name
    ext, _content_type = detect_kind(filename, file.content_type)
    file_kind = SUPPORTED_EXTENSIONS[ext]
    file_bytes = file.file.read(MAX_UPLOAD_BYTES + 1)
    if not file_bytes:
        raise HTTPException(status_code=400, detail='This file is empty.')
    if len(file_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail='This file is larger than 30 MB. Split it or compress it, then try again.')

    if file_kind == 'spreadsheet':
        return build_spreadsheet_response(filename, ext, file_bytes, extraction_mode)

    prompt = build_prompt(filename, file_kind, extraction_mode)

    if file_kind == 'image':
        ensure_image_is_valid(file_bytes, filename)
        jpeg = preprocess_image_for_model(file_bytes, filename)
        client = get_client()
        normalized = normalize_model_output(call_model_with_images(client=client, prompt=prompt, images=[jpeg]))
        return build_final_response(filename=filename, file_kind=file_kind, file_bytes=file_bytes, extraction_mode=extraction_mode, model=llm.VISION_MODEL, normalized=normalized)

    if file_kind == 'pdf':
        doc = open_pdf(file_bytes)
        page_count = doc.page_count
        text_layer = pdf_text(doc)
        if len(text_layer) >= PDF_TEXT_MIN_CHARS:
            text_content = text_layer  # digital PDF: read its text, every page
        else:
            # Scanned PDF: render the first pages and let the vision model read them.
            pages = pdf_pages_as_jpeg(doc, llm.MAX_IMAGES)
            if not pages:
                raise HTTPException(status_code=400, detail='This PDF has no pages.')
            client = get_client()
            normalized = normalize_model_output(call_model_with_images(client=client, prompt=prompt, images=pages))
            if page_count > len(pages):
                normalized['warnings'] = (normalized.get('warnings') or [])[:2] + [f'This is a scanned PDF: only the first {len(pages)} of {page_count} pages were read.']
            return build_final_response(filename=filename, file_kind=file_kind, file_bytes=file_bytes, extraction_mode=extraction_mode, model=llm.VISION_MODEL, normalized=normalized)
    elif file_kind == 'docx':
        text_content = extract_docx_text(file_bytes)
    else:
        text_content = decode_text_bytes(file_bytes)

    prepared_text = prepare_text_for_model(text_content)
    if not prepared_text:
        normalized = {
            'status': 'no_data',
            'message': "This file doesn't contain any data.",
            'title': filename,
            'summary_text': 'No extractable content was found.',
            'warnings': [],
            'key_value_pairs': [],
            'tables': [],
        }
        return build_final_response(filename=filename, file_kind=file_kind, file_bytes=file_bytes, extraction_mode=extraction_mode, model=DEFAULT_MODEL, normalized=normalized)

    client = get_client()
    normalized = normalize_model_output(call_model_with_text(client=client, prompt=prompt, text_content=prepared_text))
    if len(text_content) > MAX_MODEL_TEXT_CHARS:
        normalized['warnings'] = (normalized.get('warnings') or [])[:2] + ['This file is long: the start, middle and end were read, not every line.']
    return build_final_response(filename=filename, file_kind=file_kind, file_bytes=file_bytes, extraction_mode=extraction_mode, model=DEFAULT_MODEL, normalized=normalized)
