"""Groq chat-completions client (OpenAI-compatible REST). Open-weight models only."""
import base64
import os
from typing import Any, Dict, List, Optional

import httpx

GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions'
TEXT_MODEL = os.getenv('GROQ_TEXT_MODEL', 'openai/gpt-oss-120b').strip()
VISION_MODEL = os.getenv('GROQ_VISION_MODEL', 'qwen/qwen3.8-27b').strip()
MAX_IMAGES = 3  # vision model limit per request


class LLMError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(f'{status} {message}')
        self.status = status
        self.message = message


def jpeg_data_url(data: bytes) -> str:
    return 'data:image/jpeg;base64,' + base64.b64encode(data).decode('ascii')


class GroqClient:
    def __init__(self, api_key: str):
        self.api_key = api_key.strip()
        self.http = httpx.Client(timeout=httpx.Timeout(150.0, connect=10.0))

    def complete(self, *, model: str, messages: List[Dict[str, Any]], max_tokens: int, extra: Optional[Dict[str, Any]] = None) -> str:
        body: Dict[str, Any] = {
            'model': model,
            'messages': messages,
            'temperature': 0,
            'max_completion_tokens': max_tokens,
            'response_format': {'type': 'json_object'},
            **(extra or {}),
        }
        headers = {'Authorization': f'Bearer {self.api_key}', 'Content-Type': 'application/json'}
        for attempt in range(2):
            try:
                r = self.http.post(GROQ_URL, json=body, headers=headers)
            except httpx.TimeoutException as exc:
                raise LLMError(504, 'timeout') from exc
            except httpx.HTTPError as exc:
                raise LLMError(502, f'network: {exc}') from exc
            if r.status_code == 200:
                return (r.json()['choices'][0]['message'].get('content') or '').strip()
            text = r.text[:500]
            # Some models reject optional knobs (reasoning settings): retry once without them.
            if r.status_code == 400 and attempt == 0 and extra and any(k in text for k in ('reasoning', 'property', 'unsupported', 'not supported')):
                body = {k: v for k, v in body.items() if k not in extra}
                continue
            # JSON mode can fail validation when the model drifts; surface it as a parse problem.
            if r.status_code == 400 and 'json_validate_failed' in text:
                raise LLMError(422, text)
            raise LLMError(r.status_code, text)
        raise LLMError(502, 'no response')
