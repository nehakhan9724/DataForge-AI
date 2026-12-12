"""Backend tests. Run: VDA_FAKE_MODEL=1 .venv\\Scripts\\python.exe -m pytest -q"""
import io
import os

os.environ['VDA_FAKE_MODEL'] = '1'

from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402

client = TestClient(main.app)


def test_health():
    r = client.get('/health')
    assert r.status_code == 200 and r.json()['status'] == 'ok'


def test_docs_hidden():
    assert client.get('/docs').status_code == 404


def test_text_extract_success():
    r = client.post('/extract-text', json={'text': 'Invoice INV-2041 total 48250', 'extraction_mode': 'smart'})
    body = r.json()['result']
    assert r.status_code == 200
    assert body['status'] == 'success'
    assert len(body['key_value_pairs']) == 5
    assert body['tables'][0]['columns'] == ['Item', 'Qty', 'Unit price', 'Amount']


def test_text_extract_no_data():
    r = client.post('/extract-text', json={'text': 'nothing here', 'extraction_mode': 'smart'})
    assert r.json()['result']['status'] == 'no_data'


def test_key_value_mode_drops_tables():
    r = client.post('/extract-text', json={'text': 'invoice', 'extraction_mode': 'key_value'})
    assert r.json()['result']['tables'] == []


def test_table_mode_drops_pairs():
    r = client.post('/extract-text', json={'text': 'invoice', 'extraction_mode': 'table'})
    result = r.json()['result']
    assert result['key_value_pairs'] == [] and result['tables']


def test_bad_mode():
    r = client.post('/extract-text', json={'text': 'x', 'extraction_mode': 'magic'})
    assert r.status_code == 400


def test_model_failure_is_friendly():
    r = client.post('/extract-text', json={'text': 'fail-model', 'extraction_mode': 'smart'})
    assert r.status_code == 502
    assert 'AI service' in r.json()['detail']


def test_model_quota_is_429():
    r = client.post('/extract-text', json={'text': 'busy-model', 'extraction_mode': 'smart'})
    assert r.status_code == 429


def test_model_key_problem_is_503():
    r = client.post('/extract-text', json={'text': 'broke-model', 'extraction_mode': 'smart'})
    assert r.status_code == 503
    assert 'paused' in r.json()['detail']


def _pdf(text=None, pages=1, image=False):
    import fitz
    doc = fitz.open()
    for i in range(pages):
        page = doc.new_page(width=400, height=200)
        if text:
            page.insert_text((20, 60), f'{text} page {i + 1} ' * 3)
        if image:
            from PIL import Image as PILImage
            buf = io.BytesIO()
            PILImage.new('RGB', (200, 80), (230, 230, 240)).save(buf, format='PNG')
            page.insert_image(fitz.Rect(20, 20, 220, 100), stream=buf.getvalue())
    return doc.tobytes()


def test_pdf_with_text_uses_text_model():
    from fake_model import FakeClient
    FakeClient.calls.clear()
    pdf = _pdf('Invoice INV-2041 Northwind total 48,250')
    r = client.post('/extract', files={'file': ('invoice.pdf', io.BytesIO(pdf), 'application/pdf')})
    assert r.status_code == 200 and r.json()['result']['status'] == 'success'
    assert FakeClient.calls[-1] == (main.llm.TEXT_MODEL, 0)


def test_scanned_pdf_uses_vision_with_page_cap():
    from fake_model import FakeClient
    FakeClient.calls.clear()
    pdf = _pdf(pages=5, image=True)
    r = client.post('/extract', files={'file': ('scan.pdf', io.BytesIO(pdf), 'application/pdf')})
    result = r.json()['result']
    assert r.status_code == 200 and result['status'] == 'success'
    assert FakeClient.calls[-1] == (main.llm.VISION_MODEL, 3)
    assert any('first 3 of 5 pages' in w for w in result['warnings'])


def test_image_uses_vision():
    from fake_model import FakeClient
    from PIL import Image as PILImage
    FakeClient.calls.clear()
    buf = io.BytesIO()
    PILImage.new('RGB', (3000, 1000), (255, 255, 255)).save(buf, format='PNG')
    r = client.post('/extract', files={'file': ('receipt.png', io.BytesIO(buf.getvalue()), 'image/png')})
    assert r.status_code == 200
    assert FakeClient.calls[-1] == (main.llm.VISION_MODEL, 1)


def test_broken_pdf_is_400():
    r = client.post('/extract', files={'file': ('bad.pdf', io.BytesIO(b'%PDF-1.4 not really'), 'application/pdf')})
    assert r.status_code == 400 and 'PDF' in r.json()['detail']


def test_bad_key_is_503_paused():
    pdf = _pdf('broke-model invoice text that is long enough to count as a text layer')
    r = client.post('/extract', files={'file': ('broke-model.pdf', io.BytesIO(pdf), 'application/pdf')})
    assert r.status_code == 503
    assert 'paused' in r.json()['detail']


def test_too_large_is_413():
    r = client.post('/extract-text', json={'text': 'huge-model', 'extraction_mode': 'smart'})
    assert r.status_code == 413


def test_unexpected_error_is_json(monkeypatch):
    def boom(**_):
        raise ValueError('kaboom')
    monkeypatch.setattr(main, 'build_final_response', boom)
    local = TestClient(main.app, raise_server_exceptions=False)
    r = local.post('/extract-text', json={'text': 'invoice'})
    assert r.status_code == 500 and 'detail' in r.json()


def test_file_txt():
    r = client.post('/extract', files={'file': ('notes.txt', io.BytesIO(b'invoice data'), 'text/plain')}, data={'extraction_mode': 'smart'})
    assert r.status_code == 200 and r.json()['result']['meta']['file_kind'] == 'text'


def test_file_unsupported():
    r = client.post('/extract', files={'file': ('run.exe', io.BytesIO(b'MZ'), 'application/octet-stream')})
    assert r.status_code == 415


def test_file_empty():
    r = client.post('/extract', files={'file': ('a.txt', io.BytesIO(b''), 'text/plain')})
    assert r.status_code == 400


def test_file_too_big():
    big = io.BytesIO(b'a' * (main.MAX_UPLOAD_BYTES + 1))
    r = client.post('/extract', files={'file': ('big.txt', big, 'text/plain')})
    assert r.status_code == 413


def test_bad_image():
    r = client.post('/extract', files={'file': ('x.png', io.BytesIO(b'not an image'), 'image/png')})
    assert r.status_code == 400


def test_bad_docx():
    r = client.post('/extract', files={'file': ('x.docx', io.BytesIO(b'not a docx'), 'application/octet-stream')})
    assert r.status_code == 400


def test_spreadsheet_fallback():
    import pandas as pd
    buf = io.BytesIO()
    pd.DataFrame({'Name': ['A', 'B'], 'Score': [1, 2]}).to_excel(buf, index=False)
    r = client.post('/extract', files={'file': ('s.xlsx', io.BytesIO(buf.getvalue()), 'application/octet-stream')})
    assert r.status_code == 200 and r.json()['result']['status'] == 'success'


def test_date_types():
    assert main.infer_value_type('2026-11-02') == 'date'
    assert main.infer_value_type('02/11/2026') == 'date'
    assert main.infer_value_type('12%') == 'percentage'
