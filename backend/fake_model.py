"""Canned stand-in for the Groq client in local end-to-end tests (enabled by VDA_FAKE_MODEL=1 only)."""
import json

from llm import LLMError

INVOICE = {
    'status': 'success',
    'message': 'Extraction completed successfully.',
    'title': 'Invoice INV-2041',
    'summary_text': 'Invoice from Northwind Traders with 3 line items.',
    'warnings': [],
    'key_value_pairs': [
        {'field_label': 'Invoice number', 'value': 'INV-2041', 'normalized_value': 'INV-2041', 'value_type': 'text', 'confidence': 'high'},
        {'field_label': 'Invoice date', 'value': '2026-11-02', 'normalized_value': '2026-11-02', 'value_type': 'date', 'confidence': 'high'},
        {'field_label': 'Vendor', 'value': 'Northwind Traders', 'normalized_value': 'Northwind Traders', 'value_type': 'text', 'confidence': 'high'},
        {'field_label': 'Total', 'value': '₹ 48,250', 'normalized_value': '₹ 48,250', 'value_type': 'currency', 'confidence': 'medium'},
        {'field_label': 'Payment terms', 'value': 'Net 30', 'normalized_value': 'Net 30', 'value_type': 'text', 'confidence': 'low'},
    ],
    'tables': [
        {
            'table_name': 'Line items / services',
            'columns': ['Item', 'Qty', 'Unit price', 'Amount'],
            'rows': [
                {'Item': 'Data audit', 'Qty': '1', 'Unit price': '20,000', 'Amount': '20,000'},
                {'Item': 'Dashboard build', 'Qty': '1', 'Unit price': '22,500', 'Amount': '22,500'},
                {'Item': 'Training (hours)', 'Qty': '5', 'Unit price': '1,150', 'Amount': '5,750'},
            ],
        }
    ],
}

EMPTY = {'status': 'no_data', 'message': "This file doesn't contain any data.", 'title': '', 'summary_text': '', 'warnings': [], 'key_value_pairs': [], 'tables': []}


def _flatten(messages):
    out = []
    for m in messages:
        c = m.get('content')
        if isinstance(c, str):
            out.append(c)
        else:
            out += [p.get('text', '') for p in c if p.get('type') == 'text']
    return ' '.join(out).lower()


class FakeClient:
    calls = []  # (model, image_count) for assertions

    def complete(self, *, model, messages, max_tokens, extra=None):
        images = sum(1 for m in messages if not isinstance(m.get('content'), str) for p in m['content'] if p.get('type') == 'image_url')
        FakeClient.calls.append((model, images))
        text = _flatten(messages)
        if 'fail-model' in text:
            raise LLMError(500, 'internal fake failure')
        if 'broke-model' in text:
            raise LLMError(401, 'Invalid API Key')
        if 'busy-model' in text:
            raise LLMError(429, 'Rate limit reached')
        if 'huge-model' in text:
            raise LLMError(413, 'Request too large')
        return json.dumps(EMPTY if 'nothing here' in text else INVOICE)
