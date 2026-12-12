// Shared checks for the extraction routes: signed in, same-site request, per-user hourly limit.
import 'server-only';
import { NextResponse } from 'next/server';
import { readSession } from './session';

const LIMIT = Number(process.env.EXTRACTIONS_PER_HOUR || 30);
const hits = new Map(); // email -> timestamps (per instance; good enough with max 3 instances)

export async function guard(request) {
  if (request.headers.get('x-vda') !== '1') {
    return { error: NextResponse.json({ detail: 'Bad request.' }, { status: 400 }) };
  }
  const user = await readSession();
  if (!user) {
    return { error: NextResponse.json({ detail: 'Your session has ended. Sign in again.', code: 'auth' }, { status: 401 }) };
  }
  const now = Date.now();
  const recent = (hits.get(user.email) || []).filter((t) => now - t < 3_600_000);
  if (recent.length >= LIMIT) {
    const waitMin = Math.max(1, Math.ceil((3_600_000 - (now - recent[0])) / 60_000));
    return { error: NextResponse.json({ detail: `You've used ${LIMIT} extractions this hour. Try again in ${waitMin} min.`, code: 'limit' }, { status: 429 }) };
  }
  recent.push(now);
  hits.set(user.email, recent);
  return { user };
}
