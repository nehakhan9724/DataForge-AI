'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'motion/react';
import { useToast } from './Toaster';
import {
  Mark, Upload, FileIcon, TextIcon, Close, Check, Alert, Copy, Download, Search, Logout, Chevron, Table, Fields, Braces, Clock, Refresh,
} from './Icons';
import { exportCsv, exportExcel, exportJson } from '@/lib/exporters';

const MAX = 30 * 1024 * 1024;
const EXT = ['pdf', 'png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'txt', 'md', 'xml', 'xlsx', 'xls', 'docx'];
const ACCEPT = EXT.map((e) => `.${e}`).join(',');
const MODES = [
  { id: 'smart', label: 'Smart', hint: 'Fields and tables from mixed documents' },
  { id: 'key_value', label: 'Fields', hint: 'Forms, cards, labelled values' },
  { id: 'table', label: 'Tables', hint: 'Rows and columns, exactly as laid out' },
];
const STEPS = ['Uploading', 'Reading the file', 'Structuring fields and tables'];
const spring = { type: 'spring', bounce: 0, duration: 0.4 };

const size = (b) => (b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(1)} KB` : `${(b / 1048576).toFixed(1)} MB`);
const extOf = (name) => (String(name).split('.').pop() || '').toLowerCase();
const numeric = new Set(['number', 'currency', 'percentage', 'date']);

/* ---------------------------------------------------------------- Top bar */
function TopBar({ user, onSignOut }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', esc); };
  }, [open]);
  const initials = String(user.name || user.email || '?').split(/\s+/).map((s) => s[0]).join('').slice(0, 2).toUpperCase();

  return (
    <header className="material sticky top-0 z-40 shadow-[0_0.5px_0_rgb(0_0_0/0.12)]">
      <div className="mx-auto flex h-14 max-w-[1400px] items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          <Mark size={28} />
          <span className="text-[15px] font-semibold tracking-[-0.01em]">Visual Data</span>
        </div>
        <div ref={ref} className="relative">
          <button type="button" onClick={() => setOpen((v) => !v)} aria-haspopup="menu" aria-expanded={open} data-testid="account-button"
            className="flex items-center gap-2 rounded-full py-1 pl-1 pr-2.5 transition-colors hover:bg-fill-1">
            {user.picture
              ? <img src={user.picture} alt="" referrerPolicy="no-referrer" className="h-7 w-7 rounded-full" />
              : <span className="grid h-7 w-7 place-items-center rounded-full bg-graphite text-[11px] font-semibold text-white">{initials}</span>}
            <span className="hidden max-w-[160px] truncate text-[13.5px] font-medium sm:block">{user.name}</span>
            <Chevron size={14} className={`text-fg-2 transition-transform ${open ? 'rotate-180' : ''}`} />
          </button>
          <AnimatePresence>
            {open && (
              <motion.div role="menu" initial={{ opacity: 0, y: -6, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -4, scale: 0.98 }} transition={{ duration: 0.18, ease: [0.32, 0.72, 0, 1] }}
                style={{ transformOrigin: 'top right' }}
                className="absolute right-0 top-11 w-64 rounded-2xl bg-surface p-1.5 shadow-[var(--shadow-lg),0_0_0_0.5px_rgb(0_0_0/0.08)]">
                <div className="px-3 py-2.5">
                  <p className="truncate text-[14px] font-semibold">{user.name}</p>
                  <p className="truncate text-[13px] text-fg-2">{user.email}</p>
                </div>
                <div className="my-1 h-px bg-border" />
                <button role="menuitem" type="button" onClick={onSignOut} data-testid="sign-out"
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[14px] transition-colors hover:bg-hover">
                  <Logout size={17} className="text-fg-2" /> Sign out
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </header>
  );
}

/* ---------------------------------------------------------------- Pieces */
function Segmented({ value, onChange, options, id }) {
  return (
    <LayoutGroup id={id}>
      <div role="tablist" className="grid rounded-[12px] bg-fill-1 p-[3px]" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0,1fr))` }}>
        {options.map((o) => (
          <button key={o.id} type="button" role="tab" aria-selected={value === o.id} onClick={() => onChange(o.id)}
            className={`relative flex h-9 items-center justify-center gap-1.5 rounded-[9px] text-[13.5px] font-medium transition-colors ${value === o.id ? 'text-fg' : 'text-fg-2 hover:text-fg'}`}>
            {value === o.id && <motion.span layoutId="thumb" transition={spring} className="absolute inset-0 rounded-[9px] bg-surface shadow-[0_1px_3px_rgb(0_0_0/0.1),0_0_0_0.5px_rgb(0_0_0/0.04)]" />}
            <span className="relative flex items-center gap-1.5">{o.icon}{o.label}</span>
          </button>
        ))}
      </div>
    </LayoutGroup>
  );
}

function Dropzone({ file, onFile, onClear }) {
  const input = useRef(null);
  const [over, setOver] = useState(false);
  const depth = useRef(0);

  if (file) {
    return (
      <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={spring}
        className="flex items-center gap-3 rounded-[14px] border border-border bg-surface p-3" data-testid="selected-file">
        <span className="grid h-10 w-10 flex-none place-items-center rounded-[10px] bg-ocean-tint text-ocean"><FileIcon size={19} /></span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-medium">{file.name}</p>
          <p className="text-[12.5px] text-fg-2">{extOf(file.name).toUpperCase()} · {size(file.size)}</p>
        </div>
        <button type="button" onClick={onClear} aria-label="Remove file" className="grid h-8 w-8 place-items-center rounded-full text-fg-2 transition-colors hover:bg-fill-1 hover:text-fg"><Close size={15} /></button>
      </motion.div>
    );
  }

  return (
    <div
      role="button" tabIndex={0} data-testid="dropzone"
      onClick={() => input.current?.click()}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), input.current?.click())}
      onDragEnter={(e) => { e.preventDefault(); depth.current++; setOver(true); }}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={(e) => { e.preventDefault(); if (--depth.current <= 0) { depth.current = 0; setOver(false); } }}
      onDrop={(e) => { e.preventDefault(); depth.current = 0; setOver(false); const f = e.dataTransfer?.files?.[0]; if (f) onFile(f); }}
      className={`group relative flex flex-col items-center justify-center rounded-[16px] border-[1.5px] border-dashed px-5 py-9 text-center transition-[border-color,background-color,transform] duration-200 ${over ? 'scale-[1.01] border-ocean bg-ocean-tint' : 'border-[rgb(60_60_67/0.24)] bg-[#fafafc] hover:border-[rgb(60_60_67/0.4)] hover:bg-surface'}`}
    >
      <input ref={input} type="file" accept={ACCEPT} className="hidden" data-testid="file-input"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ''; }} />
      <motion.span animate={over ? { y: -4, scale: 1.06 } : { y: 0, scale: 1 }} transition={spring}
        className={`grid h-12 w-12 place-items-center rounded-2xl gloss ${over ? 'bg-ocean text-white' : 'bg-surface text-fg'}`}>
        <Upload size={21} />
      </motion.span>
      <p className="mt-3.5 text-[15px] font-semibold tracking-[-0.01em]">{over ? 'Drop to add' : 'Drop a file, or browse'}</p>
      <p className="mt-1 text-[13px] text-fg-2">You can also paste a screenshot with Ctrl+V</p>
      <p className="mt-3 text-[12px] text-fg-2">PDF · Image · DOCX · XLSX · TXT · XML · up to 30 MB</p>
    </div>
  );
}

function Progress({ step, pct, onCancel }) {
  return (
    <div className="flex h-full flex-col" data-testid="progress">
      <div className="mx-auto w-full max-w-md py-10">
        <ol className="space-y-3">
          {STEPS.map((s, i) => {
            const state = i < step ? 'done' : i === step ? 'now' : 'next';
            return (
              <li key={s} className="flex items-center gap-3">
                <span className={`grid h-6 w-6 flex-none place-items-center rounded-full text-[11px] transition-colors ${state === 'done' ? 'bg-success text-white' : state === 'now' ? 'bg-ocean text-white' : 'bg-fill-1 text-fg-2'}`}>
                  {state === 'done' ? <Check size={13} /> : state === 'now' ? <span className="h-3 w-3 animate-spin rounded-full border-[1.5px] border-white/35 border-t-white" /> : i + 1}
                </span>
                <span className={`text-[14.5px] ${state === 'next' ? 'text-fg-2' : 'font-medium'}`}>{s}{i === 0 && step === 0 && pct != null ? ` · ${pct}%` : ''}</span>
              </li>
            );
          })}
        </ol>
        <button type="button" onClick={onCancel} className="mt-6 text-[13.5px] font-medium text-fg-2 underline-offset-4 hover:text-fg hover:underline">Cancel</button>
      </div>
      <div className="space-y-2.5 px-1">
        {[0.9, 0.7, 0.82, 0.6].map((w, i) => <div key={i} className="skeleton h-9 rounded-[10px]" style={{ width: `${w * 100}%` }} />)}
      </div>
    </div>
  );
}

function ConfidenceDot({ level }) {
  const map = { high: ['bg-success', 'High'], medium: ['bg-[#c27a00]', 'Medium'], low: ['bg-error', 'Low'] };
  const [c, l] = map[level] || map.medium;
  return <span className="inline-flex items-center gap-1.5 text-[12.5px] text-fg-2"><span className={`h-1.5 w-1.5 rounded-full ${c}`} />{l}</span>;
}

/* ---------------------------------------------------------------- Results */
function FieldsView({ pairs, onCopy }) {
  const [q, setQ] = useState('');
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? pairs.filter((p) => `${p.field_label} ${p.normalized_value || p.value}`.toLowerCase().includes(s)) : pairs;
  }, [pairs, q]);
  if (!pairs.length) return <Empty title="No fields in this result" text="Try Smart or Fields mode to pull labelled values." />;
  return (
    <div>
      <label className="relative mb-3 block">
        <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-fg-2" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${pairs.length} fields`} aria-label="Search fields"
          className="h-9 w-full rounded-[10px] bg-fill-1 pl-9 pr-3 text-[14px] outline-none transition-shadow placeholder:text-fg-2 focus:bg-surface focus:shadow-[0_0_0_3px_rgb(0_122_255/0.25),0_0_0_1px_var(--color-focus)]" />
      </label>
      <div className="overflow-hidden rounded-[14px] border border-border">
        <table className="w-full text-left text-[14px]" data-testid="fields-table">
          <thead className="bg-[#fafafc] text-[12px] font-medium uppercase tracking-[0.04em] text-fg-2">
            <tr><th className="px-4 py-2.5 font-medium">Field</th><th className="px-4 py-2.5 font-medium">Value</th><th className="hidden px-4 py-2.5 font-medium md:table-cell">Type</th><th className="hidden px-4 py-2.5 font-medium sm:table-cell">Confidence</th><th className="w-10" /></tr>
          </thead>
          <tbody>
            {shown.map((p, i) => {
              const v = p.normalized_value || p.value || '';
              return (
                <motion.tr key={`${p.field_key}-${i}`} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: Math.min(i, 12) * 0.025 }}
                  className="group border-t border-border transition-colors first:border-t-0 hover:bg-[#fafafc]">
                  <td className="px-4 py-3 align-top text-fg-2">{p.field_label}</td>
                  <td className={`px-4 py-3 align-top font-medium ${numeric.has(p.value_type) ? 'font-mono text-[13.5px] tabular-nums' : ''}`}>{v || '—'}</td>
                  <td className="hidden px-4 py-3 align-top text-[13px] capitalize text-fg-2 md:table-cell">{p.value_type}</td>
                  <td className="hidden px-4 py-3 align-top sm:table-cell"><ConfidenceDot level={p.confidence} /></td>
                  <td className="px-2 py-2 align-top">
                    <button type="button" onClick={() => onCopy(v, p.field_label)} aria-label={`Copy ${p.field_label}`}
                      className="grid h-8 w-8 place-items-center rounded-lg text-fg-2 opacity-0 transition-[opacity,background-color] hover:bg-fill-1 hover:text-fg focus:opacity-100 group-hover:opacity-100 max-sm:opacity-100"><Copy size={15} /></button>
                  </td>
                </motion.tr>
              );
            })}
            {!shown.length && <tr><td colSpan={5} className="px-4 py-8 text-center text-[14px] text-fg-2">Nothing matches “{q}”.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function TablesView({ tables, onCopyTable }) {
  if (!tables.length) return <Empty title="No tables in this result" text="Try Smart or Tables mode for rows and columns." />;
  return (
    <div className="space-y-4">
      {tables.map((t, i) => (
        <section key={i} className="overflow-hidden rounded-[14px] border border-border" data-testid="data-table">
          <div className="flex items-center justify-between gap-3 border-b border-border bg-[#fafafc] px-4 py-2.5">
            <div className="min-w-0">
              <h4 className="truncate text-[14px] font-semibold">{t.table_name || `Table ${i + 1}`}</h4>
              <p className="text-[12.5px] text-fg-2">{t.rows.length} rows · {t.columns.length} columns</p>
            </div>
            <button type="button" onClick={() => onCopyTable(t)} className="flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-fg-2 transition-colors hover:bg-fill-1 hover:text-fg"><Copy size={14} />Copy</button>
          </div>
          <div className="max-h-[440px] overflow-auto">
            <table className="w-full min-w-max text-left text-[13.5px]">
              <thead className="sticky top-0 bg-surface shadow-[0_0.5px_0_var(--color-border)]">
                <tr>{t.columns.map((c, j) => <th key={j} className="whitespace-nowrap px-4 py-2.5 text-[12px] font-medium uppercase tracking-[0.04em] text-fg-2">{c}</th>)}</tr>
              </thead>
              <tbody>
                {t.rows.map((r, k) => (
                  <tr key={k} className="border-t border-border transition-colors hover:bg-[#fafafc]">
                    {t.columns.map((c, j) => <td key={j} className="whitespace-nowrap px-4 py-2.5 tabular-nums">{r[c] || <span className="text-fg-2">—</span>}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}

function Empty({ title, text, children }) {
  return (
    <div className="grid place-items-center px-6 py-14 text-center">
      <div>
        <p className="text-[15px] font-semibold">{title}</p>
        <p className="mx-auto mt-1 max-w-sm text-[14px] text-fg-2">{text}</p>
        {children}
      </div>
    </div>
  );
}

function Result({ result, onReset, toast }) {
  const [tab, setTab] = useState(result.key_value_pairs.length ? 'fields' : result.tables.length ? 'tables' : 'fields');
  const [menu, setMenu] = useState(false);
  const menuRef = useRef(null);
  useEffect(() => {
    if (!menu) return;
    const close = (e) => { if (!menuRef.current?.contains(e.target)) setMenu(false); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [menu]);

  const copy = async (text, what) => {
    try { await navigator.clipboard.writeText(text); toast.success(`${what} copied`); } catch { toast.error('Copy was blocked', 'Allow clipboard access for this site.'); }
  };
  const copyTable = (t) => copy([t.columns.join('\t'), ...t.rows.map((r) => t.columns.map((c) => r[c] ?? '').join('\t'))].join('\n'), 'Table');
  const run = async (fn, label) => {
    setMenu(false);
    try { await fn(result); toast.success(`${label} downloaded`); } catch (e) { console.error(e); toast.error(`${label} export failed`, 'Try again, or copy the data instead.'); }
  };

  const pairs = result.key_value_pairs;
  const high = pairs.length ? Math.round((pairs.filter((p) => p.confidence === 'high').length / pairs.length) * 100) : null;
  const ok = result.status === 'success';

  if (!ok) {
    const unreadable = result.status === 'unreadable';
    return (
      <Empty title={unreadable ? 'This file is hard to read' : 'No data found'} text={result.message || (unreadable ? 'Try a sharper scan or a different file.' : "This file doesn't contain any structured data.")}>
        <button type="button" onClick={onReset} className="mt-5 inline-flex h-10 items-center gap-2 rounded-full bg-graphite px-5 text-[14px] font-medium text-white gloss hover:bg-graphite-hover"><Refresh size={16} />Try another file</button>
      </Empty>
    );
  }

  const TABS = [
    { id: 'fields', label: `Fields ${pairs.length}`, icon: <Fields size={15} /> },
    { id: 'tables', label: `Tables ${result.tables.length}`, icon: <Table size={15} /> },
    { id: 'json', label: 'JSON', icon: <Braces size={15} /> },
  ];

  return (
    <div data-testid="result">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-success-tint px-2 py-0.5 text-[12px] font-semibold text-success"><Check size={12} />Done</span>
            <span className="truncate text-[12.5px] text-fg-2">{[result.meta?.file_kind, result.meta?.file_size, MODES.find((m) => m.id === result.meta?.extraction_mode)?.label].filter(Boolean).join(' · ')}</span>
          </div>
          <h2 className="mt-2 truncate text-[22px] font-semibold tracking-[-0.02em]">{result.title || result.meta?.file_name}</h2>
          {result.summary_text && <p className="mt-1 text-[14px] text-fg-2">{result.summary_text}</p>}
        </div>
        <div ref={menuRef} className="relative">
          <button type="button" onClick={() => setMenu((v) => !v)} aria-haspopup="menu" aria-expanded={menu} data-testid="export-button"
            className="flex h-9 items-center gap-1.5 rounded-full bg-graphite pl-3.5 pr-3 text-[13.5px] font-medium text-white gloss transition-colors hover:bg-graphite-hover active:scale-[.97]">
            <Download size={16} />Export<Chevron size={14} />
          </button>
          <AnimatePresence>
            {menu && (
              <motion.div role="menu" initial={{ opacity: 0, y: -6, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.18, ease: [0.32, 0.72, 0, 1] }}
                style={{ transformOrigin: 'top right' }} className="absolute right-0 top-11 z-20 w-48 rounded-2xl bg-surface p-1.5 shadow-[var(--shadow-lg),0_0_0_0.5px_rgb(0_0_0/0.08)]">
                {[['Excel (.xlsx)', () => run(exportExcel, 'Excel file')], ['CSV (.csv)', () => run(exportCsv, 'CSV file')], ['JSON (.json)', () => run(exportJson, 'JSON file')]].map(([l, fn]) => (
                  <button key={l} role="menuitem" type="button" onClick={fn} className="w-full rounded-xl px-3 py-2 text-left text-[14px] transition-colors hover:bg-hover">{l}</button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {result.warnings?.length > 0 && (
        <div className="mt-4 flex gap-2.5 rounded-[12px] bg-warning-tint px-3.5 py-3 text-[13.5px] text-warning">
          <Alert size={17} className="mt-px flex-none" />
          <ul className="space-y-0.5">{result.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
        </div>
      )}

      <dl className="mt-5 grid grid-cols-3 gap-2.5">
        {[['Fields', pairs.length], ['Tables', result.tables.length], ['High confidence', high == null ? '—' : `${high}%`]].map(([k, v]) => (
          <div key={k} className="rounded-[14px] bg-[#fafafc] px-4 py-3 shadow-[inset_0_0_0_0.5px_rgb(0_0_0/0.06)]">
            <dt className="text-[12.5px] text-fg-2">{k}</dt>
            <dd className="mt-0.5 text-[22px] font-semibold tabular-nums tracking-[-0.02em]">{v}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-5 max-w-[360px]"><Segmented id="tabs" value={tab} onChange={setTab} options={TABS} /></div>

      <div className="mt-4">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={tab} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.2, ease: [0.32, 0.72, 0, 1] }}>
            {tab === 'fields' && <FieldsView pairs={pairs} onCopy={(v, l) => copy(v, l)} />}
            {tab === 'tables' && <TablesView tables={result.tables} onCopyTable={copyTable} />}
            {tab === 'json' && (
              <div className="relative">
                <button type="button" onClick={() => copy(JSON.stringify(result, null, 2), 'JSON')} className="absolute right-2 top-2 flex h-8 items-center gap-1.5 rounded-lg bg-surface/90 px-2.5 text-[13px] font-medium text-fg-2 shadow-[var(--shadow-sm)] hover:text-fg"><Copy size={14} />Copy</button>
                <pre className="max-h-[480px] overflow-auto rounded-[14px] bg-[#fafafc] p-4 font-mono text-[12.5px] leading-relaxed shadow-[inset_0_0_0_0.5px_rgb(0_0_0/0.06)]">{JSON.stringify({ key_value_pairs: result.key_value_pairs, tables: result.tables }, null, 2)}</pre>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- Workspace */
function send({ input, mode, file, title, text, onProgress, signal }) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const url = input === 'file' ? '/api/extract' : '/api/extract-text';
    xhr.open('POST', url);
    xhr.setRequestHeader('x-vda', '1');
    xhr.timeout = 185_000;
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.upload.onload = () => onProgress(100);
    xhr.onload = () => {
      let body = {};
      try { body = JSON.parse(xhr.responseText || '{}'); } catch { body = {}; }
      resolve({ status: xhr.status, body });
    };
    xhr.onerror = () => reject(Object.assign(new Error('You seem to be offline. Check your connection and try again.'), { kind: 'network' }));
    xhr.ontimeout = () => reject(Object.assign(new Error('This took too long. Try a smaller file.'), { kind: 'timeout' }));
    xhr.onabort = () => reject(Object.assign(new Error('Cancelled'), { kind: 'abort' }));
    signal.addEventListener('abort', () => xhr.abort(), { once: true });
    if (input === 'file') {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('extraction_mode', mode);
      xhr.send(fd);
    } else {
      xhr.setRequestHeader('Content-Type', 'application/json');
      xhr.send(JSON.stringify({ text, title, extraction_mode: mode }));
    }
  });
}

export default function Workspace({ user, onSignOut, onSessionEnded }) {
  const toast = useToast();
  const reduce = useReducedMotion();
  const [input, setInput] = useState('file');
  const [mode, setMode] = useState('smart');
  const [file, setFile] = useState(null);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);
  const [pct, setPct] = useState(null);
  const [result, setResult] = useState(null);
  const [history, setHistory] = useState([]);
  const abort = useRef(null);
  const timers = useRef([]);

  const accept = useCallback((f) => {
    const ext = extOf(f.name);
    if (!EXT.includes(ext)) return toast.error(`.${ext || '?'} files are not supported`, 'Use PDF, an image, DOCX, XLSX/XLS, TXT, MD or XML.');
    if (f.size === 0) return toast.error('This file is empty', 'Choose a file with some content.');
    if (f.size > MAX) return toast.error('This file is larger than 30 MB', 'Split it or compress it, then try again.');
    setFile(f);
  }, [toast]);

  // Paste a screenshot or file anywhere while the file tab is open.
  useEffect(() => {
    const onPaste = (e) => {
      if (input !== 'file' || busy) return;
      const item = [...(e.clipboardData?.items || [])].find((i) => i.kind === 'file');
      const f = item?.getAsFile();
      if (!f) return;
      e.preventDefault();
      const named = f.name && f.name !== 'image.png' ? f : new File([f], `pasted-${new Date().toISOString().slice(11, 19).replace(/:/g, '')}.${(f.type.split('/')[1] || 'png').replace('jpeg', 'jpg')}`, { type: f.type });
      accept(named);
      toast.info('Pasted from clipboard', named.name);
    };
    addEventListener('paste', onPaste);
    return () => removeEventListener('paste', onPaste);
  }, [input, busy, accept, toast]);

  const canRun = !busy && (input === 'file' ? Boolean(file) : Boolean(text.trim()));

  const run = useCallback(async () => {
    if (!canRun) {
      toast.error(input === 'file' ? 'Choose a file first' : 'Paste some text first');
      return;
    }
    const controller = new AbortController();
    abort.current = controller;
    setBusy(true); setResult(null); setStep(0); setPct(input === 'file' ? 0 : null);
    timers.current.forEach(clearTimeout);
    try {
      const { status, body } = await send({
        input, mode, file, title: title.trim() || 'Pasted text', text, signal: controller.signal,
        onProgress: (p) => {
          setPct(p);
          if (p >= 100) {
            setStep((s) => Math.max(s, 1));
            timers.current = [setTimeout(() => setStep((s) => Math.max(s, 2)), 3500)];
          }
        },
      });
      if (input === 'text') { setStep(1); timers.current = [setTimeout(() => setStep(2), 2500)]; }
      if (status === 401) { onSessionEnded(); return; }
      if (status < 200 || status >= 300 || !body?.result) {
        const msg = body?.detail || 'Something went wrong on our side. Try again.';
        const head = status === 429 ? 'Slow down a little' : status === 503 ? 'Extraction is paused' : 'Extraction failed';
        toast.error(head, typeof msg === 'string' ? msg : 'Check the file and try again.');
        return;
      }
      const r = body.result;
      r.key_value_pairs = r.key_value_pairs || [];
      r.tables = (r.tables || []).map((t) => ({ ...t, columns: t.columns || [], rows: t.rows || [] }));
      setResult(r);
      setHistory((h) => [{ id: Date.now(), name: r.meta?.file_name || r.title, at: new Date(), result: r }, ...h].slice(0, 6));
      if (r.status === 'success') toast.success('Extraction complete', `${r.key_value_pairs.length} fields · ${r.tables.length} tables`);
    } catch (err) {
      if (err.kind !== 'abort') toast.error('Extraction failed', err.message);
      else toast.info('Extraction cancelled');
    } finally {
      timers.current.forEach(clearTimeout);
      setBusy(false); setPct(null); abort.current = null;
    }
  }, [canRun, input, mode, file, title, text, toast, onSessionEnded]);

  useEffect(() => {
    const onKey = (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); run(); } };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [run]);

  // On narrow screens the results sit below the form: bring them into view when work starts or ends.
  const resultsRef = useRef(null);
  useEffect(() => {
    if ((busy || result) && innerWidth < 1024) resultsRef.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }, [busy, result, reduce]);

  const reset = () => { setResult(null); setFile(null); };

  return (
    <div className="min-h-dvh">
      <TopBar user={user} onSignOut={onSignOut} />
      <main className="mx-auto grid max-w-[1400px] gap-5 px-4 py-5 sm:px-6 sm:py-6 lg:grid-cols-[400px_minmax(0,1fr)]">
        {/* Composer */}
        <motion.section initial={reduce ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: 0.05 }}
          className="h-fit rounded-[20px] bg-surface p-5 shadow-[var(--shadow-sm),0_0_0_0.5px_rgb(0_0_0/0.05)] lg:sticky lg:top-[76px]">
          <h1 className="text-[17px] font-semibold tracking-[-0.01em]">New extraction</h1>
          <p className="mt-0.5 text-[13.5px] text-fg-2">Add a file or paste text, choose what to pull out.</p>

          <div className="mt-4">
            <Segmented id="input" value={input} onChange={setInput}
              options={[{ id: 'file', label: 'File', icon: <FileIcon size={15} /> }, { id: 'text', label: 'Text', icon: <TextIcon size={15} /> }]} />
          </div>

          <div className="mt-3">
            <AnimatePresence mode="wait" initial={false}>
              {input === 'file' ? (
                <motion.div key="file" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
                  <Dropzone file={file} onFile={accept} onClear={() => setFile(null)} />
                </motion.div>
              ) : (
                <motion.div key="text" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="space-y-2.5">
                  <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title (optional)" aria-label="Title" maxLength={120}
                    className="h-10 w-full rounded-[10px] border border-border bg-surface px-3 text-[14px] outline-none transition-shadow placeholder:text-fg-2 focus:border-focus focus:shadow-[0_0_0_3px_rgb(0_122_255/0.2)]" />
                  <div className="relative">
                    <textarea value={text} onChange={(e) => setText(e.target.value)} rows={9} aria-label="Text to extract from" data-testid="text-input"
                      placeholder="Paste an invoice, form, report or list…"
                      className="w-full resize-y rounded-[10px] border border-border bg-surface px-3 py-2.5 text-[14px] leading-relaxed outline-none transition-shadow placeholder:text-fg-2 focus:border-focus focus:shadow-[0_0_0_3px_rgb(0_122_255/0.2)]" />
                    <span className="pointer-events-none absolute bottom-2.5 right-3 text-[11.5px] tabular-nums text-fg-2">{text.length.toLocaleString()}</span>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <fieldset className="mt-4">
            <legend className="mb-2 text-[13px] font-medium text-fg-2">Pull out</legend>
            <div className="space-y-1.5">
              {MODES.map((m) => (
                <label key={m.id} className={`relative flex cursor-pointer items-center gap-3 rounded-[12px] px-3 py-2.5 transition-colors ${mode === m.id ? 'bg-ocean-tint' : 'hover:bg-fill-1'}`}>
                  <input type="radio" name="mode" value={m.id} checked={mode === m.id} onChange={() => setMode(m.id)} className="peer sr-only" />
                  <span className={`grid h-[18px] w-[18px] flex-none place-items-center rounded-full border-[1.5px] transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-focus ${mode === m.id ? 'border-ocean bg-ocean' : 'border-[#8e8e93] bg-surface'}`}>
                    {mode === m.id && <motion.span layoutId="radio" transition={spring} className="h-[7px] w-[7px] rounded-full bg-white" />}
                  </span>
                  <span className="min-w-0">
                    <span className={`block text-[14px] font-medium ${mode === m.id ? 'text-ocean-deep' : ''}`}>{m.label}</span>
                    <span className="block text-[12.5px] text-fg-2">{m.hint}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <button type="button" onClick={run} disabled={busy} data-testid="extract-button"
            className={`mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-full text-[15px] font-semibold text-white transition-[background-color,transform,opacity] active:scale-[.98] ${canRun || busy ? 'bg-graphite gloss hover:bg-graphite-hover' : 'bg-graphite/40'}`}>
            {busy ? <><span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />Extracting…</> : 'Extract data'}
          </button>
          <p className="mt-2 text-center text-[12px] text-fg-2">or press Ctrl + Enter</p>

          {history.length > 0 && (
            <div className="mt-5 border-t border-border pt-4">
              <p className="mb-1.5 flex items-center gap-1.5 text-[13px] font-medium text-fg-2"><Clock size={14} />This session</p>
              <ul>
                {history.map((h) => (
                  <li key={h.id}>
                    <button type="button" onClick={() => setResult(h.result)} className={`flex w-full items-center justify-between gap-3 rounded-[10px] px-2.5 py-2 text-left text-[13.5px] transition-colors hover:bg-fill-1 ${result === h.result ? 'bg-fill-1' : ''}`}>
                      <span className="truncate">{h.name}</span>
                      <span className="flex-none text-[12px] tabular-nums text-fg-2">{h.at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </motion.section>

        {/* Results */}
        <motion.section initial={reduce ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: 0.1 }}
          ref={resultsRef}
          className="min-h-[560px] scroll-mt-[72px] rounded-[20px] bg-surface p-5 shadow-[var(--shadow-sm),0_0_0_0.5px_rgb(0_0_0/0.05)] sm:p-6" aria-live="polite">
          <AnimatePresence mode="wait" initial={false}>
            {busy ? (
              <motion.div key="busy" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="h-full">
                <Progress step={step} pct={pct} onCancel={() => abort.current?.abort()} />
              </motion.div>
            ) : result ? (
              <motion.div key={`r-${history[0]?.id}-${result.title}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={spring}>
                <Result result={result} onReset={reset} toast={toast} />
              </motion.div>
            ) : (
              <motion.div key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="grid h-full min-h-[500px] place-items-center" data-testid="empty-state">
                <div className="max-w-md text-center">
                  <div className="mx-auto grid w-fit grid-cols-3 gap-1.5" aria-hidden="true">
                    {Array.from({ length: 9 }, (_, i) => (
                      <motion.span key={i} className={`h-5 w-9 rounded-[6px] ${i < 3 ? 'bg-ocean/80' : 'bg-fill-1'}`}
                        initial={reduce ? false : { opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={{ ...spring, delay: 0.15 + i * 0.04 }} />
                    ))}
                  </div>
                  <h2 className="mt-6 text-[20px] font-semibold tracking-[-0.02em]">Your data will appear here</h2>
                  <p className="mt-1.5 text-[14px] text-fg-2">Fields, tables and a JSON view, ready to copy or export to Excel, CSV or JSON.</p>
                  <ol className="mx-auto mt-6 grid max-w-sm gap-2 text-left text-[13.5px]">
                    {['Add a file, paste a screenshot, or paste text', 'Choose Smart, Fields or Tables', 'Review, copy, and export'].map((s, i) => (
                      <li key={s} className="flex items-center gap-3 rounded-[12px] bg-[#fafafc] px-3 py-2.5"><span className="grid h-6 w-6 flex-none place-items-center rounded-full bg-surface text-[12px] font-semibold shadow-[var(--shadow-sm)]">{i + 1}</span>{s}</li>
                    ))}
                  </ol>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.section>
      </main>
    </div>
  );
}
