import { NextResponse } from 'next/server';
import { verifyGoogleCredential, createSession, clearSession, readSession } from '@/lib/session';

export const runtime = 'nodejs';

export async function GET() {
  const user = await readSession();
  return NextResponse.json({ user });
}

/** Google Identity Services posts its ID token here; we verify it and set our own session cookie. */
export async function POST(request) {
  if (request.headers.get('x-vda') !== '1') return NextResponse.json({ detail: 'Bad request.' }, { status: 400 });
  let credential = '';
  try {
    ({ credential } = await request.json());
  } catch {
    return NextResponse.json({ detail: 'Bad request.' }, { status: 400 });
  }
  if (!credential || typeof credential !== 'string') return NextResponse.json({ detail: 'Google did not return a sign-in token. Try again.' }, { status: 400 });
  try {
    const user = await verifyGoogleCredential(credential);
    await createSession(user);
    return NextResponse.json({ user: { email: user.email, name: user.name, picture: user.picture } });
  } catch (err) {
    console.warn('google sign-in rejected:', err?.message);
    return NextResponse.json({ detail: 'We could not verify that Google sign-in. Try again.' }, { status: 401 });
  }
}

export async function DELETE(request) {
  if (request.headers.get('x-vda') !== '1') return NextResponse.json({ detail: 'Bad request.' }, { status: 400 });
  await clearSession();
  return NextResponse.json({ ok: true });
}
