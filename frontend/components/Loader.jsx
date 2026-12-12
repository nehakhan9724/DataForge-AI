'use client';
// The Visual Data loading moment (KVALITO Time's pattern, in ocean): the mark settles, the name
// opens up, a thin wave draws across, then an ocean wash fills the screen and lifts to reveal the app.
import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Mark } from './Icons';

const E = [0.22, 1, 0.36, 1];

export default function Loader({ done, label = 'Preparing your workspace', onGone }) {
  const reduce = useReducedMotion();
  const [phase, setPhase] = useState(0); // 0 mark, 2 name, 3 exit, 4 gone
  const [minDone, setMinDone] = useState(false);

  useEffect(() => {
    const t = [setTimeout(() => setPhase(2), reduce ? 0 : 520), setTimeout(() => setMinDone(true), reduce ? 300 : 1400)];
    return () => t.forEach(clearTimeout);
  }, [reduce]);
  useEffect(() => { if (done && minDone && phase < 3) setPhase(3); }, [done, minDone, phase]);

  return (
    <AnimatePresence onExitComplete={onGone}>
      {phase < 4 && (
        <motion.div
          key="loader"
          data-testid="loader"
          role="status"
          aria-label={label}
          className="fixed inset-0 z-[150] grid place-items-center overflow-hidden bg-[#fbfcfe]"
          initial={{ opacity: 1 }}
          animate={{ opacity: phase === 3 ? 0 : 1 }}
          transition={{ duration: 0.5, delay: phase === 3 ? (reduce ? 0 : 0.5) : 0, ease: E }}
          onAnimationComplete={() => phase === 3 && setPhase(4)}
        >
          {!reduce && (
            <motion.div
              className="absolute inset-0"
              style={{ background: 'radial-gradient(90% 90% at 50% 55%, #1a6fd6 0%, #0a4aa3 42%, #031a44 100%)' }}
              initial={{ clipPath: 'circle(0% at 50% 55%)' }}
              animate={{ clipPath: phase === 3 ? 'circle(150% at 50% 55%)' : 'circle(0% at 50% 55%)' }}
              transition={{ duration: 0.75, ease: [0.65, 0, 0.35, 1] }}
            >
              <div className="absolute inset-0 bg-[linear-gradient(118deg,transparent_30%,rgb(255_255_255/0.1)_42%,transparent_54%)]" />
            </motion.div>
          )}
          <div className="relative z-[1] flex flex-col items-center gap-3">
            <motion.div initial={{ opacity: 0, scale: 0.86, y: 6 }} animate={{ opacity: 1, scale: 1, y: 0 }} transition={{ type: 'spring', bounce: 0, duration: 0.6 }}>
              <Mark size={64} className="drop-shadow-[0_14px_28px_rgb(10_91_196/0.35)]" />
            </motion.div>
            <motion.div
              className="whitespace-nowrap text-[19px] font-semibold"
              initial={{ opacity: 0, y: 8, letterSpacing: '0.42em' }}
              animate={phase >= 2 ? { opacity: 1, y: 0, letterSpacing: '0.22em', color: phase === 3 ? '#ffffff' : '#0a2e63' } : {}}
              transition={{ duration: 0.7, ease: E }}
            >
              VISUAL <span className="font-medium opacity-70">DATA</span>
            </motion.div>
            <motion.div className="text-[14px] text-fg-2" initial={{ opacity: 0 }} animate={{ opacity: phase === 2 ? 1 : 0 }} transition={{ duration: 0.4 }}>
              {label}
            </motion.div>
          </div>
          <svg className="absolute inset-x-0 bottom-[18vh] z-[1] h-[120px] w-full" viewBox="0 0 1200 120" preserveAspectRatio="none" aria-hidden="true">
            <motion.path
              d="M0 60 C 150 20, 300 100, 450 60 S 750 20, 900 60 S 1100 100, 1200 60"
              fill="none" strokeWidth="2" strokeLinecap="round" stroke="#2a7de1"
              initial={{ pathLength: 0, opacity: 0 }}
              animate={phase >= 2 ? { pathLength: 1, opacity: phase === 3 ? 0 : 0.5 } : {}}
              transition={{ pathLength: { duration: 1.1, ease: E }, opacity: { duration: 0.5 } }}
            />
          </svg>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
