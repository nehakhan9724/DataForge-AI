'use client';
// Small glass pills that drop in at the top centre and leave on their own. Never at the bottom.
import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Alert, Check, Close, Info } from './Icons';

const Ctx = createContext(null);

const TONES = {
  success: { Icon: Check, ring: 'text-success', bg: 'bg-success-tint' },
  error: { Icon: Alert, ring: 'text-error', bg: 'bg-error-tint' },
  info: { Icon: Info, ring: 'text-ocean', bg: 'bg-ocean-tint' },
};

export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const seq = useRef(0);

  const dismiss = useCallback((id) => setItems((list) => list.filter((t) => t.id !== id)), []);
  const push = useCallback((tone, title, detail) => {
    const id = ++seq.current;
    setItems((list) => [...list.filter((t) => t.title !== title), { id, tone, title, detail }].slice(-3));
    setTimeout(() => dismiss(id), tone === 'error' ? 6000 : 3600);
    return id;
  }, [dismiss]);

  const api = useMemo(() => ({
    success: (t, d) => push('success', t, d),
    error: (t, d) => push('error', t, d),
    info: (t, d) => push('info', t, d),
    dismiss,
  }), [push, dismiss]);

  return (
    <Ctx.Provider value={api}>
      {children}
      <div aria-live="polite" role="status" className="pointer-events-none fixed inset-x-0 top-3 z-[200] flex flex-col items-center gap-2 px-4">
        <AnimatePresence initial={false}>
          {items.map((t) => {
            const { Icon, ring, bg } = TONES[t.tone];
            return (
              <motion.div
                key={t.id}
                layout
                data-toast={t.tone}
                initial={{ opacity: 0, y: -14, scale: 0.96, filter: 'blur(4px)' }}
                animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
                exit={{ opacity: 0, y: -10, scale: 0.97, filter: 'blur(4px)' }}
                transition={{ type: 'spring', bounce: 0, duration: 0.42 }}
                className="material pointer-events-auto flex max-w-[min(440px,100%)] items-start gap-2.5 rounded-2xl py-2.5 pl-2.5 pr-2 shadow-[0_12px_32px_-8px_rgb(0_0_0/0.18),0_0_0_0.5px_rgb(0_0_0/0.08)]"
              >
                <span className={`mt-px grid h-6 w-6 flex-none place-items-center rounded-full ${bg} ${ring}`}><Icon size={14} /></span>
                <div className="min-w-0 flex-1 py-0.5">
                  <p className="text-[13.5px] font-semibold leading-tight tracking-[-0.005em]">{t.title}</p>
                  {t.detail && <p className="mt-0.5 text-[13px] leading-snug text-fg-2">{t.detail}</p>}
                </div>
                <button type="button" onClick={() => dismiss(t.id)} aria-label="Dismiss" className="grid h-6 w-6 flex-none place-items-center rounded-full text-fg-2 transition-colors hover:bg-fill-1 hover:text-fg">
                  <Close size={13} />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </Ctx.Provider>
  );
}

export const useToast = () => useContext(Ctx);
