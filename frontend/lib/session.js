// Signed session cookie (HS256 JWT). Server-only.
import 'server-only';
import { SignJWT, jwtVerify, createRemoteJWKSet } from 'jose';
import { cookies } from 'next/headers';

export const COOKIE = 'vda_session';
const MAX_AGE = 60 * 60 * 24 * 7; // 7 days
const GOOGLE_JWKS = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error('SESSION_SECRET is missing or shorter than 32 characters.');
  return new TextEncoder().encode(s);
}

export function googleClientId() {
  return process.env.GOOGLE_CLIENT_ID || '';
}

/** Verifies a Google Identity Services ID token. Any Google account with a verified email is allowed. */
export async function verifyGoogleCredential(credential) {
  const clientId = googleClientId();
  if (!clientId) throw new Error('Google sign-in is not configured.');
  const { payload } = await jwtVerify(credential, GOOGLE_JWKS, {
    issuer: ['https://accounts.google.com', 'accounts.google.com'],
    audience: clientId,
  });
  if (!payload.email || payload.email_verified !== true) throw new Error('This Google account has no verified email.');
  return {
    sub: String(payload.sub),
    email: String(payload.email).toLowerCase(),
    name: String(payload.name || payload.email),
    picture: typeof payload.picture === 'string' ? payload.picture : '',
  };
}

export async function createSession(user) {
  const token = await new SignJWT({ email: user.email, name: user.name, picture: user.picture })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(user.sub)
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(secret());
  const jar = await cookies();
  jar.set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: MAX_AGE,
  });
}

export async function readSession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ['HS256'] });
    return { sub: payload.sub, email: payload.email, name: payload.name, picture: payload.picture || '' };
  } catch {
    return null;
  }
}

export async function clearSession() {
  const jar = await cookies();
  jar.delete(COOKIE);
}
