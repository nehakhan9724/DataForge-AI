"""Real Groq check (not part of the test suite). Needs GROQ_API_KEY in the environment."""
import io
import json
import time

from fastapi.testclient import TestClient
from PIL import Image, ImageDraw

import main

client = TestClient(main.app, raise_server_exceptions=False)

t = time.time()
r = client.post('/extract-text', json={'extraction_mode': 'smart', 'title': 'Live text', 'text': 'Invoice No: INV-77\nDate: 2026-11-25\nCustomer: Acme Ltd\nItem | Qty | Price\nPens | 10 | 50\nPads | 4 | 120\nTotal: 980'})
res = r.json().get('result', {})
print('TEXT', r.status_code, f'{time.time() - t:.1f}s', res.get('status'), res.get('meta', {}).get('model'),
      [f"{p['field_label']}={p['normalized_value']}" for p in res.get('key_value_pairs', [])][:6], [len(x['rows']) for x in res.get('tables', [])], r.json().get('detail'))

img = Image.new('RGB', (900, 420), 'white')
d = ImageDraw.Draw(img)
lines = ['RECEIPT  #R-5521', 'Store: Blue Mart', 'Date: 24/11/2026', 'Milk      2   x 60  = 120', 'Bread     1   x 45  =  45', 'TOTAL              165']
for i, line in enumerate(lines):
    d.text((40, 40 + i * 55), line, fill='black', font_size=34)
buf = io.BytesIO()
img.save(buf, format='PNG')
t = time.time()
r = client.post('/extract', files={'file': ('receipt.png', io.BytesIO(buf.getvalue()), 'image/png')}, data={'extraction_mode': 'smart'})
res = r.json().get('result', {})
print('IMAGE', r.status_code, f'{time.time() - t:.1f}s', res.get('status'), res.get('meta', {}).get('model'),
      [f"{p['field_label']}={p['normalized_value']}" for p in res.get('key_value_pairs', [])][:6], [len(x['rows']) for x in res.get('tables', [])], r.json().get('detail'))
