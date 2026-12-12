// Calls the private backend. On Cloud Run the frontend's service account proves itself
// with a Google-signed ID token from the metadata server. Server-only.
import 'server-only';

const BACKEND_URL = (process.env.BACKEND_URL || 'http://127.0.0.1:8000').replace(/\/$/, '');
let cached = { token: '', exp: 0 };

async function identityToken() {
  if (!process.env.K_SERVICE) return ''; // local dev: backend runs without auth
  if (cached.token && Date.now() < cached.exp) return cached.token;
  const url = `http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity?audience=${encodeURIComponent(BACKEND_URL)}`;
  const res = await fetch(url, { headers: { 'Metadata-Flavor': 'Google' }, cache: 'no-store' });
  if (!res.ok) throw new Error(`metadata identity ${res.status}`);
  cached = { token: await res.text(), exp: Date.now() + 50 * 60 * 1000 };
  return cached.token;
}

/** Forwards to the backend; always resolves to { status, body } with a JSON body. */
export async function callBackend(path, init) {
  let res;
  try {
    const token = await identityToken();
    res = await fetch(`${BACKEND_URL}${path}`, {
      ...init,
      headers: { ...(init.headers || {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      cache: 'no-store',
      signal: AbortSignal.timeout(170_000),
    });
  } catch (err) {
    const timedOut = err?.name === 'TimeoutError';
    console.error('backend call failed', path, err?.message);
    return {
      status: timedOut ? 504 : 502,
      body: { detail: timedOut ? 'This file took too long to read. Try a smaller file or fewer pages.' : 'The extraction service is not reachable. Try again in a moment.' },
    };
  }
  const text = await res.text();
  try {
    return { status: res.status, body: JSON.parse(text) };
  } catch {
    console.error('backend non-JSON', path, res.status, text.slice(0, 200));
    return { status: res.status >= 400 ? res.status : 502, body: { detail: friendly(res.status) } };
  }
}

function friendly(status) {
  if (status === 413) return 'This file is larger than 30 MB. Split it or compress it, then try again.';
  if (status === 429) return 'Too many requests right now. Try again in a minute.';
  return 'Something went wrong on our side. Try again.';
}
