// Live smoke test: signs a 2-minute test session with SESSION_SECRET (from env) and runs one
// real text extraction through the deployed frontend -> private backend -> Gemini.
// Usage: SESSION_SECRET=... node scripts/live-check.mjs https://<frontend-url>
import { SignJWT } from 'jose';

const base = process.argv[2];
const secret = new TextEncoder().encode(process.env.SESSION_SECRET || '');
const token = await new SignJWT({ email: 'live-check@visual-data.test', name: 'Live check', picture: '' })
  .setProtectedHeader({ alg: 'HS256' }).setSubject('live-check').setIssuedAt().setExpirationTime('2m').sign(secret);

const t0 = Date.now();
const res = await fetch(`${base}/api/extract-text`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'x-vda': '1', Cookie: `vda_session=${token}` },
  body: JSON.stringify({ title: 'Live check', extraction_mode: 'smart', text: 'Invoice No: INV-77\nDate: 2026-11-25\nCustomer: Acme Ltd\nItem | Qty | Price\nPens | 10 | 50\nPads | 4 | 120\nTotal: 980' }),
});
const body = await res.json().catch(() => ({}));
const r = body.result || {};
console.log(JSON.stringify({
  status: res.status,
  seconds: ((Date.now() - t0) / 1000).toFixed(1),
  resultStatus: r.status,
  model: r.meta?.model,
  fields: (r.key_value_pairs || []).map((p) => `${p.field_label}=${p.normalized_value}`),
  tables: (r.tables || []).map((t) => `${t.table_name}: ${t.rows?.length} rows`),
  detail: body.detail,
}, null, 1));
