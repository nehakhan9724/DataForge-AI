// Test-only sign-in for local end-to-end tests. Disabled unless VDA_DEV_LOGIN=1 and not on Cloud Run.
import { NextResponse } from 'next/server';
import { createSession } from '@/lib/session';

export const runtime = 'nodejs';

export async function POST(request) {
  if (process.env.VDA_DEV_LOGIN !== '1' || process.env.K_SERVICE) return new NextResponse(null, { status: 404 });
  if (request.headers.get('x-vda') !== '1') return NextResponse.json({ detail: 'Bad request.' }, { status: 400 });
  await createSession({ sub: 'test-user', email: 'tester@example.com', name: 'Test User', picture: '' });
  return NextResponse.json({ ok: true });
}
