// Live PDF smoke test through the deployed frontend (2-minute test session signed with SESSION_SECRET).
// Usage: SESSION_SECRET=... node scripts/live-pdf-check.mjs https://<frontend-url>
import { SignJWT } from 'jose';

const base = process.argv[2];
const token = await new SignJWT({ email: 'live-check@visual-data.test', name: 'Live check', picture: '' })
  .setProtectedHeader({ alg: 'HS256' }).setSubject('live-check').setIssuedAt().setExpirationTime('2m')
  .sign(new TextEncoder().encode(process.env.SESSION_SECRET || ''));

// A tiny valid one-page PDF with "Invoice INV-9 Total 120".
const pdf = `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 120]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj
4 0 obj<</Length 54>>stream
BT /F1 14 Tf 20 60 Td (Invoice INV-9 Total 120) Tj ET
endstream endobj
5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj
trailer<</Root 1 0 R>>
%%EOF`;

const fd = new FormData();
fd.append('file', new Blob([pdf], { type: 'application/pdf' }), 'live-check.pdf');
fd.append('extraction_mode', 'smart');
const res = await fetch(`${base}/api/extract`, { method: 'POST', headers: { 'x-vda': '1', Cookie: `vda_session=${token}` }, body: fd });
const body = await res.json().catch(() => ({ detail: '(non-JSON)' }));
console.log(JSON.stringify({ status: res.status, resultStatus: body.result?.status, fields: (body.result?.key_value_pairs || []).length, detail: body.detail }));
