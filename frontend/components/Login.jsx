'use client';
// Sign-in, laid out like KVALITO Time's: a calm panel on the left, ocean silk on the right.
import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import Silk from './Silk';
import { Mark } from './Icons';
import { useToast } from './Toaster';

const E = [0.22, 1, 0.36, 1];
const GSI = 'https://accounts.google.com/gsi/client';

function loadGsi() {
  if (typeof window === 'undefined') return Promise.reject(new Error('no window'));
  if (window.google?.accounts?.id) return Promise.resolve();
  return new Promise((resolve, reject) => {
    let s = document.querySelector(`script[src="${GSI}"]`);
    if (!s) {
      s = document.createElement('script');
      s.src = GSI;
      s.async = true;
      document.head.appendChild(s);
    }
    s.addEventListener('load', () => resolve(), { once: true });
    s.addEventListener('error', () => reject(new Error('gsi')), { once: true });
    setTimeout(() => (window.google?.accounts?.id ? resolve() : reject(new Error('gsi timeout'))), 12000);
  });
}

export default function Login({ clientId, devLogin, onSignedIn }) {
  const toast = useToast();
  const slot = useRef(null);
  const [state, setState] = useState(clientId ? 'loading' : 'off'); // loading | ready | busy | failed | off
  const [width, setWidth] = useState(360);

  useEffect(() => {
    const measure = () => setWidth(Math.max(240, Math.min(400, slot.current?.parentElement?.clientWidth || 360)));
    measure();
    addEventListener('resize', measure);
    return () => removeEventListener('resize', measure);
  }, []);

  useEffect(() => {
    if (!clientId) return;
    let alive = true;
    loadGsi()
      .then(() => {
        if (!alive || !slot.current) return;
        window.google.accounts.id.initialize({
          client_id: clientId,
          ux_mode: 'popup',
          auto_select: false,
          cancel_on_tap_outside: true,
          itp_support: true,
          callback: async ({ credential }) => {
            setState('busy');
            try {
              const res = await fetch('/api/auth/session', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'x-vda': '1' },
                body: JSON.stringify({ credential }),
              });
              const data = await res.json().catch(() => ({}));
              if (!res.ok) throw new Error(data.detail || 'We could not sign you in. Try again.');
              onSignedIn(data.user);
            } catch (err) {
              setState('ready');
              toast.error('Sign-in did not finish', err.message);
            }
          },
        });
        slot.current.innerHTML = '';
        window.google.accounts.id.renderButton(slot.current, {
          type: 'standard', theme: 'filled_black', size: 'large', shape: 'pill',
          text: 'continue_with', logo_alignment: 'left', width,
        });
        setState('ready');
      })
      .catch(() => {
        if (!alive) return;
        setState('failed');
        toast.error('Google sign-in could not load', 'Check your connection or turn off blockers for accounts.google.com, then reload.');
      });
    return () => { alive = false; };
  }, [clientId, width, onSignedIn, toast]);

  const devSignIn = async () => {
    setState('busy');
    const res = await fetch('/api/auth/dev', { method: 'POST', headers: { 'x-vda': '1' } });
    if (res.ok) onSignedIn({ email: 'tester@example.com', name: 'Test User', picture: '' });
    else { setState('ready'); toast.error('Test sign-in is off'); }
  };

  const item = (i) => ({ initial: { opacity: 0, y: 14 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.8, delay: 0.15 + i * 0.07, ease: E } });

  return (
    <div className="fixed inset-0 overflow-hidden bg-[#fdfeff]">
      <Silk speed={1.6} />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[1] bg-[linear-gradient(90deg,rgb(253_254_255/0.94)_0%,rgb(253_254_255/0.74)_26%,rgb(253_254_255/0)_48%)] max-[900px]:bg-[rgb(253_254_255/0.6)]" />

      <div className="relative z-[2] grid h-full grid-cols-[minmax(380px,520px)_1fr] max-[900px]:grid-cols-1">
        <div className="flex h-full flex-col overflow-y-auto px-14 py-11 max-[900px]:bg-[linear-gradient(180deg,rgb(253_254_255/0.95),rgb(253_254_255/0.84))] max-[900px]:px-6 max-[900px]:py-7">
          <motion.div className="flex items-center gap-3" {...item(0)}>
            <Mark size={40} />
            <div className="leading-tight">
              <b className="text-[15px] font-bold tracking-[0.2em] text-[#0a2e63]">VISUAL DATA</b>
              <br />
              <span className="text-[13.5px] tracking-[0.02em] text-fg-2">AI extraction</span>
            </div>
          </motion.div>

          <div className="my-auto w-full max-w-[400px] py-12">
            <motion.h1 {...item(1)} className="text-[46px] font-bold leading-[1.04] tracking-[-0.035em] max-[900px]:text-[38px]">Welcome</motion.h1>
            <motion.p {...item(2)} className="mt-3 text-[19px] leading-snug text-[#3a3a3c]">
              Turn PDFs, images and spreadsheets into clean fields and tables.
            </motion.p>

            <div className="mt-9 flex flex-col gap-3.5">
              <motion.div {...item(3)} className="relative min-h-[44px]">
                {state === 'loading' && <div className="skeleton h-[44px] w-full rounded-full" aria-label="Loading Google sign-in" />}
                <div ref={slot} data-testid="google-button" className={state === 'loading' ? 'absolute inset-0 opacity-0' : ''} aria-busy={state === 'busy'} />
                {state === 'busy' && (
                  <div className="absolute inset-0 grid place-items-center rounded-full bg-graphite text-[15px] font-medium text-white">
                    <span className="flex items-center gap-2.5"><span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />Signing you in…</span>
                  </div>
                )}
                {state === 'failed' && (
                  <button type="button" onClick={() => location.reload()} className="h-11 w-full rounded-full bg-graphite text-[15px] font-medium text-white gloss hover:bg-graphite-hover">Reload sign-in</button>
                )}
                {state === 'off' && !devLogin && (
                  <p className="rounded-xl bg-warning-tint px-4 py-3 text-[14px] text-warning">Sign-in is not set up yet. Add GOOGLE_CLIENT_ID to the server.</p>
                )}
              </motion.div>
              {devLogin && (
                <motion.button {...item(4)} type="button" data-testid="dev-login" onClick={devSignIn}
                  className="h-11 w-full rounded-full bg-fill-1 text-[14.5px] font-medium text-fg transition-colors hover:bg-fill-2">
                  Test sign-in (local only)
                </motion.button>
              )}
              <motion.p {...item(5)} className="text-[13.5px] leading-relaxed text-fg-2">
                Any Google account works. We only receive your name, email address and profile photo.
              </motion.p>
            </div>
          </div>

          <motion.div {...item(6)} className="flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-[#8e8e93]">
            <span>© {new Date().getFullYear()} Visual Data</span>
            <span>Files are read once and not stored</span>
            <a href="/privacy" className="hover:text-fg">Privacy</a>
            <a href="/terms" className="hover:text-fg">Terms</a>
          </motion.div>
        </div>

        <div className="relative max-[900px]:hidden">
          <motion.div
            className="absolute bottom-11 right-12 max-w-[360px] text-right text-[rgb(234_243_255/0.94)]"
            initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1.2, delay: 0.6, ease: E }}
          >
            <b className="block text-[22px] font-semibold leading-[1.3] tracking-[-0.01em]">From messy files to clean tables.</b>
            <span className="mt-2 block text-[14.5px] text-[rgb(200_222_250/0.8)]">Invoices, forms, reports and sheets, read in seconds.</span>
          </motion.div>
        </div>
      </div>
    </div>
  );
}
