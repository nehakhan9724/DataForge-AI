import { NextResponse } from 'next/server';
import { guard } from '@/lib/guard';
import { callBackend } from '@/lib/backend';

export const runtime = 'nodejs';
export const maxDuration = 180;

const MAX = 30 * 1024 * 1024;
const MODES = new Set(['smart', 'key_value', 'table']);

export async function POST(request) {
  const { error } = await guard(request);
  if (error) return error;

  const length = Number(request.headers.get('content-length') || 0);
  if (length > MAX + 64 * 1024) {
    return NextResponse.json({ detail: 'This file is larger than 30 MB. Split it or compress it, then try again.' }, { status: 413 });
  }

  let form;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ detail: 'The upload did not arrive in one piece. Try again.' }, { status: 400 });
  }
  const file = form.get('file');
  const mode = String(form.get('extraction_mode') || 'smart');
  if (!file || typeof file === 'string') return NextResponse.json({ detail: 'Choose a file first.' }, { status: 400 });
  if (!MODES.has(mode)) return NextResponse.json({ detail: 'Pick an extraction mode.' }, { status: 400 });
  if (file.size === 0) return NextResponse.json({ detail: 'This file is empty.' }, { status: 400 });
  if (file.size > MAX) return NextResponse.json({ detail: 'This file is larger than 30 MB. Split it or compress it, then try again.' }, { status: 413 });

  const out = new FormData();
  out.append('file', file, file.name);
  out.append('extraction_mode', mode);
  const { status, body } = await callBackend('/extract', { method: 'POST', body: out });
  return NextResponse.json(body, { status });
}
