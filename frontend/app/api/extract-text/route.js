import { NextResponse } from 'next/server';
import { guard } from '@/lib/guard';
import { callBackend } from '@/lib/backend';

export const runtime = 'nodejs';
export const maxDuration = 180;

const MODES = new Set(['smart', 'key_value', 'table']);

export async function POST(request) {
  const { error } = await guard(request);
  if (error) return error;

  let input;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ detail: 'Bad request.' }, { status: 400 });
  }
  const text = String(input?.text || '').trim();
  const title = String(input?.title || 'Pasted text').trim().slice(0, 120) || 'Pasted text';
  const mode = String(input?.extraction_mode || 'smart');
  if (!text) return NextResponse.json({ detail: 'Paste some text first.' }, { status: 400 });
  if (text.length > 2_000_000) return NextResponse.json({ detail: 'That text is too long. Paste up to about 2 million characters.' }, { status: 413 });
  if (!MODES.has(mode)) return NextResponse.json({ detail: 'Pick an extraction mode.' }, { status: 400 });

  const { status, body } = await callBackend('/extract-text', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, title, extraction_mode: mode }),
  });
  return NextResponse.json(body, { status });
}
