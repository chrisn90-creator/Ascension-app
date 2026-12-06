import React, { useEffect, useId, useRef, useState } from 'react';
import Chart from 'chart.js/auto';
import { ICONS as L } from './icons.js';
import { num, clone } from '../lib/core.js';

/* ---------- Icons ---------- */
const ALIAS = { LayoutDashboard: 'House', HardDriveDownload: 'Download' };
export function Icon({ name, size = 20, className = '', strokeWidth = 2 }) {
  const C = L[ALIAS[name] || name] || L.Circle;
  return <C size={size} strokeWidth={strokeWidth} className={'shrink-0 ' + className} aria-hidden="true" />;
}
export function IconBtn({ icon, label, onClick, className = '', disabled, size = 20 }) {
  return (
    <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick} className={'icon-btn ' + className}>
      <Icon name={icon} size={size} />
    </button>
  );
}
export const Spinner = ({ size = 18, className = '' }) => <Icon name="LoaderCircle" size={size} className={'spin ' + className} />;

/* ---------- Toasts ---------- */
export const toast = (text, kind = 'ok') => window.dispatchEvent(new CustomEvent('asc-toast', { detail: { text, kind, id: Math.random() } }));
export function Toaster() {
  const [t, setT] = useState(null);
  useEffect(() => {
    let timer;
    const on = e => { setT(e.detail); clearTimeout(timer); timer = setTimeout(() => setT(null), 2600); };
    window.addEventListener('asc-toast', on);
    return () => { window.removeEventListener('asc-toast', on); clearTimeout(timer); };
  }, []);
  if (!t) return null;
  return (
    <div className="fixed inset-x-0 z-[70] flex justify-center px-4 pointer-events-none" style={{ bottom: 'calc(96px + env(safe-area-inset-bottom))' }}>
      <div key={t.id} role="status" className={'sheet pointer-events-auto max-w-sm rounded-2xl px-4 py-3 text-sm font-medium shadow-2xl border flex items-center gap-2 ' + (t.kind === 'err' ? 'bg-red-950 border-red-900 text-red-100' : 'bg-zinc-900 border-zinc-800 text-zinc-100')}>
        <Icon name={t.kind === 'err' ? 'TriangleAlert' : 'CircleCheck'} size={18} />{t.text}
      </div>
    </div>
  );
}

/* ---------- Layout ---------- */
export function Card({ title, sub, right, children, className = '', icon }) {
  return (
    <section className={'card ' + className}>
      {(title || right) && (
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="min-w-0 flex items-center gap-2.5">
            {icon && <Icon name={icon} size={18} className="text-zinc-400" />}
            <div className="min-w-0"><h2 className="t-h2 truncate">{title}</h2>{sub && <p className="t-cap truncate">{sub}</p>}</div>
          </div>
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

const readOpen = (id, d) => { try { const v = localStorage.getItem('asc.open.' + id); return v === null ? d : v === '1'; } catch (e) { return d; } };
/** Collapsible section. Remembers whether it was open when given an id.
 * With `backable`, an open section acts as a sub-screen: it shows the shared back arrow and
 * back (arrow, gesture or browser button) closes it. These always start closed. */
export function Section({ id, title, summary, icon, defaultOpen = false, children, right, className = '', backable }) {
  const persist = id && !backable;
  const [open, setOpen] = useState(() => (backable ? false : persist ? readOpen(id, defaultOpen) : defaultOpen));
  const cid = useId();
  const toggle = () => setOpen(o => { const n = !o; if (persist) { try { localStorage.setItem('asc.open.' + id, n ? '1' : '0'); } catch (e) { /* ignore */ } } return n; });
  const head = pad => (
    <button type="button" className={'flex-1 w-full min-w-0 flex items-center gap-3 text-left min-h-[64px] ' + pad} aria-expanded={open} aria-controls={cid} onClick={toggle}>
      {icon && <span className="w-9 h-9 rounded-xl bg-zinc-900 flex items-center justify-center shrink-0"><Icon name={icon} size={18} className="text-zinc-300" /></span>}
      <span className="flex-1 min-w-0">
        <span className="t-h2 block truncate">{title}</span>
        {summary != null && summary !== '' && <span className="t-cap block truncate">{summary}</span>}
      </span>
      <Icon name="ChevronDown" size={20} className={'text-zinc-400 transition-transform duration-200 ' + (open ? 'rotate-180' : '')} />
    </button>
  );
  return (
    <section className={'card !p-0 overflow-hidden ' + className}>
      {backable && open
        ? <BackBar onBack={toggle} title={head('pr-[18px] pl-1')} right={right && <div className="pr-3">{right}</div>} className="pl-2" />
        : <div className="flex items-center">{head('px-[18px]')}{right && <div className="pr-3">{right}</div>}</div>}
      <div id={cid} className={'acc-panel ' + (open ? 'open' : '')}>
        <div><div className="px-[18px] pb-[18px]" hidden={!open}>{children}</div></div>
      </div>
    </section>
  );
}

export function Empty({ icon = 'Sparkles', title, children, action }) {
  return (
    <div className="text-center py-6 px-2">
      <span className="mx-auto mb-3 w-12 h-12 rounded-2xl bg-zinc-900 flex items-center justify-center"><Icon name={icon} size={22} className="text-zinc-400" /></span>
      {title && <p className="font-semibold mb-1">{title}</p>}
      {children && <p className="t-cap max-w-xs mx-auto">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Banner({ kind = 'warn', icon, children, onClose, action }) {
  const tone = kind === 'err' ? 'bg-red-950/70 border-red-900/80 text-red-100' : kind === 'info' ? 'bg-zinc-900 border-zinc-800 text-zinc-200' : 'bg-amber-950/60 border-amber-900/70 text-amber-100';
  return (
    <div role={kind === 'err' ? 'alert' : 'status'} className={'flex items-start gap-3 border rounded-2xl px-4 py-3 mb-4 text-sm ' + tone}>
      <Icon name={icon || (kind === 'info' ? 'Info' : 'TriangleAlert')} size={18} className="mt-0.5" />
      <div className="flex-1 min-w-0">{children}{action && <div className="mt-2">{action}</div>}</div>
      {onClose && <button type="button" aria-label="Dismiss" className="-m-2 p-2 min-w-[40px] min-h-[40px] flex items-center justify-center" onClick={onClose}><Icon name="X" size={16} /></button>}
    </div>
  );
}

/* ---------- Inputs ---------- */
// Keeps the typed text locally (so "7." survives) while saving on every keystroke.
export function NumField({ label, value, onChange, placeholder, className = '', aria, suffix }) {
  const [text, setText] = useState(value === 0 || value ? String(value) : '');
  useEffect(() => {
    if (value === '' || value == null) { if (text !== '' && text !== '.') setText(''); }
    else if (Math.abs(num(value) - num(text)) > 0.005 || text === '') setText(String(value));
  }, [value]);
  const input = (
    <div className="relative">
      <input className={'inp num ' + (suffix ? 'pr-12' : '')} type="text" inputMode="decimal" autoComplete="off" aria-label={aria || label || placeholder} placeholder={placeholder} value={text}
        onFocus={e => e.target.select()}
        onChange={e => { const t = e.target.value.replace(',', '.'); if (/^\d*\.?\d*$/.test(t)) { setText(t); onChange(t === '' || t === '.' ? '' : num(t)); } }} />
      {suffix && <span className="absolute right-3 top-1/2 -translate-y-1/2 t-cap pointer-events-none">{suffix}</span>}
    </div>
  );
  return label ? <label className={'block min-w-0 ' + className}><span className="lbl">{label}</span>{input}</label> : <div className={'min-w-0 ' + className}>{input}</div>;
}
export function Field({ label, value, onChange, type = 'text', placeholder, className = '', ...rest }) {
  return <label className={'block min-w-0 ' + className}><span className="lbl">{label}</span><input className="inp" type={type} value={value ?? ''} placeholder={placeholder} onChange={e => onChange(e.target.value)} {...rest} /></label>;
}
export function Area({ label, value, onChange, placeholder, className = '' }) {
  return <label className={'block min-w-0 ' + className}><span className="lbl">{label}</span><textarea className="inp" value={value ?? ''} placeholder={placeholder} onChange={e => onChange(e.target.value)} /></label>;
}
export function Select({ label, value, onChange, options, className = '', aria }) {
  return (
    <label className={'block min-w-0 ' + className}>
      {label && <span className="lbl">{label}</span>}
      <select aria-label={aria || label} className="inp" value={value} onChange={e => onChange(e.target.value)}>
        {options.map(o => (Array.isArray(o) ? <option key={o[0]} value={o[0]}>{o[1]}</option> : <option key={o} value={o}>{o}</option>))}
      </select>
    </label>
  );
}
export function Seg({ options, value, onChange, className = '', label }) {
  return (
    <div role="group" aria-label={label} className={'flex bg-zinc-900/80 rounded-2xl p-1 gap-1 ' + className}>
      {options.map(o => {
        const [v, l] = Array.isArray(o) ? o : [o, o];
        const on = value === v;
        return <button type="button" key={v} aria-pressed={on} onClick={() => onChange(v)} className={'flex-1 min-w-0 min-h-[42px] rounded-xl text-sm leading-tight px-1.5 transition-colors ' + (on ? 'bg-zinc-700 text-white font-semibold shadow' : 'text-zinc-400 hover:text-zinc-200')}>{l}</button>;
      })}
    </div>
  );
}
export function Toggle({ checked, onChange, children, className = '' }) {
  return (
    <label className={'flex items-center gap-3 min-h-[48px] text-sm cursor-pointer ' + className}>
      <input type="checkbox" className="w-6 h-6 shrink-0 accent-white" checked={!!checked} onChange={e => onChange(e.target.checked)} />
      <span className="text-zinc-200">{children}</span>
    </label>
  );
}

/* ---------- Back navigation ----------
 * Every sub-screen, dialog and detail view registers one "layer" in browser history.
 * The on-screen back arrow, the phone back gesture and the browser back button all close
 * the top layer, exactly one step, instead of leaving the app. */
const layers = [];
let pendingBack = 0, ignorePops = 0, flushQueued = false;
if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    if (ignorePops > 0) { ignorePops--; return; }
    const top = layers.pop();
    if (!top) return;
    top.onBack();
    // If the screen didn't close (for example a busy dialog), keep its history entry.
    setTimeout(() => { if (top.mounted && !layers.includes(top)) { layers.push(top); history.pushState({ asc: 1 }, ''); } }, 0);
  });
}
export function useBackLayer(onBack, active = true) {
  const ref = useRef(onBack); ref.current = onBack;
  useEffect(() => {
    if (!active) return;
    const entry = { mounted: true, onBack: () => ref.current && ref.current() };
    layers.push(entry);
    // A layer that closed in this same update leaves an entry behind: reuse it instead of pushing.
    if (pendingBack > 0) { pendingBack--; history.replaceState({ asc: 1 }, ''); }
    else history.pushState({ asc: 1 }, '');
    return () => {
      entry.mounted = false;
      const i = layers.indexOf(entry);
      if (i < 0) return; // already removed by a back gesture
      layers.splice(i, 1);
      pendingBack++;
      if (!flushQueued) {
        flushQueued = true;
        queueMicrotask(() => { flushQueued = false; if (pendingBack > 0) { const n = pendingBack; pendingBack = 0; ignorePops++; history.go(-n); } });
      }
    };
  }, [active]);
}
/** Shared top bar for sub-screens and dialogs: back arrow at the top left. */
export function BackBar({ title, onBack, right, className = '' }) {
  useBackLayer(onBack, !!onBack);
  return (
    <div className={'flex items-center gap-1 min-h-[60px] ' + className}>
      {onBack ? <IconBtn icon="ArrowLeft" label="Back" onClick={onBack} size={22} className="-ml-1" /> : <span className="w-11 shrink-0" aria-hidden="true" />}
      <div className="flex-1 min-w-0">{typeof title === 'string' ? <h2 className="t-h2 truncate">{title}</h2> : title}</div>
      {right}
    </div>
  );
}

/* ---------- Dialog ---------- */
let openModals = 0;
export function Modal({ title, onClose, children, footer, wide, locked }) {
  const ref = useRef(null);
  useEffect(() => {
    const prev = document.activeElement;
    openModals++; document.body.style.overflow = 'hidden';
    const key = e => { if (e.key === 'Escape' && !locked) { e.stopPropagation(); onClose && onClose(); } };
    window.addEventListener('keydown', key);
    setTimeout(() => ref.current && ref.current.focus(), 30);
    return () => {
      window.removeEventListener('keydown', key);
      if (--openModals <= 0) { openModals = 0; document.body.style.overflow = ''; }
      try { prev && prev.focus && prev.focus(); } catch (e) { /* ignore */ }
    };
  }, []);
  return (
    <div className="fixed inset-0 z-50 flex sm:items-center sm:justify-center sm:p-6" role="dialog" aria-modal="true" aria-label={title}>
      <div className="fade absolute inset-0 bg-black/80 sm:backdrop-blur-sm" onClick={locked ? undefined : onClose} />
      <div ref={ref} tabIndex={-1} className={'sheet relative flex flex-col w-full h-full bg-black sm:h-auto sm:max-h-[88vh] sm:rounded-3xl sm:border sm:border-zinc-800 sm:bg-[#0b0b0d] outline-none ' + (wide ? 'sm:max-w-2xl' : 'sm:max-w-lg')}>
        <div className="safe-top sm:pt-0 border-b border-zinc-900 shrink-0">
          <BackBar title={title} onBack={locked ? undefined : onClose} className="px-2" />
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain"><div className="p-5">{children}</div></div>
        {footer && <div className="safe-bot sm:pb-0 border-t border-zinc-900 shrink-0"><div className="p-4 flex gap-2">{footer}</div></div>}
      </div>
    </div>
  );
}

/* ---------- Data display ---------- */
export function Bar({ value, target, color = '#fafafa', height = 8, label }) {
  const p = target > 0 ? Math.min(100, (value / target) * 100) : 0;
  return (
    <div className="w-full bg-zinc-800/80 rounded-full overflow-hidden" style={{ height }} role={label ? 'progressbar' : undefined} aria-label={label} aria-valuenow={label ? Math.round(p) : undefined} aria-valuemin={label ? 0 : undefined} aria-valuemax={label ? 100 : undefined}>
      <div style={{ width: p + '%', height: '100%', background: color, transition: 'width .4s ease' }} />
    </div>
  );
}
export function Ring({ value, target, size = 168, stroke = 12, color = '#fafafa', children, label }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, p = target > 0 ? Math.min(1, value / target) : 0;
  const over = target > 0 && value > target;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#1f1f23" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={over ? '#f87171' : color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - p)} transform={`rotate(-90 ${size / 2} ${size / 2})`} style={{ transition: 'stroke-dashoffset .6s ease' }} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
}
export function Stat({ label, value, sub }) {
  return <div className="well min-w-0"><div className="t-micro">{label}</div><div className="text-xl font-semibold truncate num mt-0.5">{value}</div>{sub && <div className="t-micro">{sub}</div>}</div>;
}
export function MacroBar({ label, value, target, color, unit = 'g' }) {
  const left = Math.round(target - value);
  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between gap-2 mb-1.5">
        <span className="text-sm font-medium">{label}</span>
        <span className="t-cap num">{Math.round(value)}<span className="text-zinc-500">/</span>{Math.round(target)}{unit}</span>
      </div>
      <Bar value={value} target={target} color={value > target && target > 0 ? '#f87171' : color} height={6} label={`${label} ${Math.round(value)} of ${Math.round(target)}${unit}`} />
      <div className={'t-micro mt-1 ' + (left < 0 ? '!text-red-300' : '')}>{left < 0 ? `${-left}${unit} over` : `${left}${unit} left`}</div>
    </div>
  );
}

/* ---------- Charts ---------- */
export function ChartBox({ type = 'line', data, options = {}, height = 220, empty, label }) {
  const ref = useRef(null);
  const has = data.datasets.some(d => d.data.some(v => v != null));
  const sig = JSON.stringify([type, data, options]);
  useEffect(() => {
    if (!has || !ref.current) return;
    let chart;
    try {
      const scales = { x: { ticks: { color: '#a1a1aa', maxTicksLimit: 7, maxRotation: 0, font: { size: 12 } }, grid: { color: '#18181b' } }, y: { ticks: { color: '#a1a1aa', font: { size: 12 } }, grid: { color: '#222226' } } };
      Object.entries(options.scales || {}).forEach(([k, v]) => { scales[k] = { ...(scales[k] || { ticks: { color: '#a1a1aa' } }), ...v }; });
      chart = new Chart(ref.current, {
        type, data: clone(data),
        options: { responsive: true, maintainAspectRatio: false, animation: { duration: 300 }, interaction: { mode: 'index', intersect: false },
          plugins: { legend: { labels: { color: '#e4e4e7', boxWidth: 12, font: { size: 12 } } } }, ...options, scales },
      });
    } catch (e) { /* a bad dataset must not break the screen */ }
    return () => { try { chart && chart.destroy(); } catch (e) { /* ignore */ } };
  }, [sig]);
  if (!has) return <Empty icon="ChartLine">{empty || 'No data yet.'}</Empty>;
  return <div style={{ height, position: 'relative' }}><canvas ref={ref} role="img" aria-label={label || data.datasets.map(d => d.label).join(', ')} /></div>;
}
export const line = (label, data, color, extra = {}) => ({ label, data, borderColor: color, backgroundColor: color, borderWidth: 2, pointRadius: 3, tension: 0.25, spanGaps: true, ...extra });

/* ---------- Errors ---------- */
export class Boundary extends React.Component {
  constructor(p) { super(p); this.state = { err: null }; }
  static getDerivedStateFromError(err) { return { err }; }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div className="card">
        <div className="flex items-center gap-2 mb-2 text-red-300"><Icon name="TriangleAlert" /><h2 className="t-h2">Something went wrong on this screen</h2></div>
        <p className="text-sm text-zinc-300 mb-4">Your data is still saved. Try again, or switch tabs. If it keeps happening, export a backup in Settings and contact support.</p>
        <button className="btn btn-p" onClick={() => this.setState({ err: null })}>Try again</button>
      </div>
    );
  }
}
