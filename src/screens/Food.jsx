import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Icon, IconBtn, Card, Section, Modal, NumField, Field, Select, Empty, Bar, MacroBar, Toggle, Banner, toast } from '../components/ui.jsx';
import { MACRO_COLORS } from './Home.jsx';
import { LookupModal, MealModal, SavedModal, FoodEntry, EMPTY_ENTRY } from './FoodLookup.jsx';
import {
  MACROS, MICROS, MICRO_GROUPS, SLOTS, TIMINGS, NUTRIENTS, uid, clone, pos, num, fmt, round, today, nice, scaleN, addN, entryN, cleanN, getDay, ensureDay,
  dayNutrition, macroLine, logFood, keepFood, defaultSlot, fetchBarcode, shrinkImage, geminiScan, nutrientStatus,
} from '../lib/core.js';

function NutrientInputs({ values, onChange, open: initial = false }) {
  const [open, setOpen] = useState(initial);
  const field = n => <NumField key={n.key} label={`${n.label} (${n.unit})`} value={values[n.key] === undefined ? '' : typeof values[n.key] === 'number' ? round(values[n.key], 6) : values[n.key]} onChange={v => onChange(n.key, v)} placeholder="0" />;
  return (
    <>
      <div className="grid grid-cols-2 gap-3">{MACROS.map(field)}</div>
      <button type="button" className="btn btn-ghost w-full my-2 text-zinc-300" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name={open ? 'ChevronUp' : 'ChevronDown'} size={16} />{open ? 'Hide' : 'Show'} micronutrients</button>
      {open && MICRO_GROUPS.map(g => <div key={g} className="mb-4"><div className="text-sm font-semibold text-zinc-200 mb-2">{g}</div><div className="grid grid-cols-2 gap-3">{MICROS.filter(n => n.group === g).map(field)}</div></div>)}
    </>
  );
}

// Create (isNew) or edit any food entry. Nutrient fields show totals for the chosen amount.
function FoodForm({ title, initial, isNew, onSave, onClose, extra, saved, onDelete }) {
  const [f, setF] = useState(() => ({ name: initial.name || '', brand: initial.brand || '', amount: initial.amount ?? 1, unit: initial.unit || 'serving', per: { ...(initial.per || {}) }, slot: initial.slot || defaultSlot() }));
  const [keep, setKeep] = useState(false);
  const amt = pos(f.amount);
  const [totals, setTotals] = useState(() => scaleN(initial.per || {}, initial.amount ?? 1));
  const changeAmount = v => { setF(p => ({ ...p, amount: v })); if (pos(v)) setTotals(scaleN(f.per, pos(v))); };
  const changeTotal = (k, v) => { setTotals(t => ({ ...t, [k]: v })); setF(p => ({ ...p, per: { ...p.per, [k]: pos(v) / (amt || 1) } })); };
  const save = () => onSave({ ...f, name: f.name.trim() || 'Quick entry', amount: amt }, keep);
  return (
    <Modal title={title} onClose={onClose} footer={<>{onDelete ? <button className="btn btn-d" onClick={onDelete}>Delete</button> : <button className="btn flex-1" onClick={onClose}>Cancel</button>}<button className="btn btn-p flex-1" disabled={!amt} onClick={save}>{isNew ? 'Log food' : 'Save'}</button></>}>
      {extra}
      <div className="grid grid-cols-2 gap-3 mb-3">
        <Field label="Food name" value={f.name} onChange={v => setF(p => ({ ...p, name: v }))} className="col-span-2" />
        <Field label="Brand" value={f.brand} onChange={v => setF(p => ({ ...p, brand: v }))} placeholder="Optional" />
        {!saved && <Select label="Meal" value={f.slot} onChange={v => setF(p => ({ ...p, slot: v }))} options={SLOTS} />}
        <NumField label={f.unit === 'g' ? 'Grams eaten' : 'Servings'} value={f.amount} onChange={changeAmount} />
        {f.unit !== 'g' && <Field label="Serving label" value={f.unit} onChange={v => setF(p => ({ ...p, unit: v }))} />}
      </div>
      <p className="t-micro mb-3">Values below are totals for the amount above.</p>
      <NutrientInputs values={totals} onChange={changeTotal} />
      {!saved && <Toggle checked={keep} onChange={setKeep}>Save to Saved meals</Toggle>}
    </Modal>
  );
}

function BarcodeModal({ update, date, onClose }) {
  const [code, setCode] = useState(''), [status, setStatus] = useState('Starting camera…'), [error, setError] = useState(''), [busy, setBusy] = useState(false), [product, setProduct] = useState(null);
  const scanner = useRef(null), alive = useRef(true), looking = useRef(false), lib = useRef(null);
  const stop = async () => { const q = scanner.current; scanner.current = null; if (!q) return; try { await q.ready; await q.h.stop(); } catch (e) { /* ignore */ } try { q.h.clear(); } catch (e) { /* ignore */ } };
  const load = async () => { if (!lib.current) lib.current = await import('html5-qrcode'); return lib.current; };
  const lookup = async c => {
    if (looking.current) return; looking.current = true;
    setBusy(true); setError(''); setStatus('');
    try { await stop(); const p = await fetchBarcode(c); if (alive.current) setProduct(p); }
    catch (e) { if (alive.current) setError(e.message); }
    finally { looking.current = false; if (alive.current) setBusy(false); }
  };
  const startCamera = async () => {
    setError('');
    let m; try { m = await load(); } catch (e) { setStatus('The scanner couldn’t load (offline?). Type the barcode below.'); return; }
    if (!alive.current) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { setStatus('Live camera isn’t available here. Type the barcode or scan from a photo.'); return; }
    try {
      const F = m.Html5QrcodeSupportedFormats;
      const h = new m.Html5Qrcode('reader', { formatsToSupport: [F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E], verbose: false });
      setStatus('Starting camera…');
      const ready = h.start({ facingMode: 'environment' }, { fps: 10, qrbox: (w, ht) => ({ width: Math.floor(w * 0.85), height: Math.floor(Math.min(ht * 0.5, 180)) }) }, text => { setCode(text); lookup(text); }, () => {});
      scanner.current = { h, ready };
      ready.then(() => alive.current && setStatus('Point at a UPC or EAN barcode.')).catch(() => { scanner.current = null; if (alive.current) setStatus('Camera unavailable or permission denied. Type the barcode or scan from a photo.'); });
    } catch (e) { setStatus('Camera could not start. Type the barcode below.'); }
  };
  useEffect(() => { alive.current = true; startCamera(); return () => { alive.current = false; stop(); }; }, []);
  const fromPhoto = async e => {
    const file = e.target.files && e.target.files[0]; e.target.value = '';
    if (!file) return;
    await stop(); setError('');
    try { const m = await load(); const h = new m.Html5Qrcode('filereader'); const text = await h.scanFile(file, false); setCode(text); lookup(text); }
    catch (err) { setError('No barcode found in that photo. Type the number instead.'); }
  };
  if (product) return <FoodForm title="Barcode result" isNew onClose={() => { setProduct(null); setTimeout(() => { if (alive.current) startCamera(); }, 60); }}
    initial={{ name: product.name, brand: product.brand, unit: 'g', amount: product.grams, per: scaleN(product.per100, 0.01) }}
    extra={<p className="text-sm mb-4 text-zinc-300">Adjust grams to your portion. Source: Open Food Facts (community data, so check against the package).{product.missing && <b className="text-amber-300"> No calorie data for this product: fill it in below.</b>}</p>}
    onSave={(f, keep) => { logFood(update, date, f.slot, [f]); if (keep) keepFood(update, f); toast(`Logged ${f.name}`); onClose(); }} />;
  return (
    <Modal title="Scan barcode" onClose={onClose}>
      <div id="reader" className="w-full mb-3 overflow-hidden rounded-2xl bg-zinc-950 min-h-[40px]" />
      <div id="filereader" aria-hidden="true" style={{ position: 'fixed', left: -9999, width: 300, height: 300 }} />
      {status && <p className="text-sm text-zinc-300 mb-3" role="status">{status}</p>}
      {busy && <p className="font-medium mb-3 flex items-center gap-2"><Icon name="LoaderCircle" size={16} className="spin" />Looking up product…</p>}
      {error && <p role="alert" className="text-red-300 font-medium mb-3">{error}</p>}
      <div className="flex gap-2 mb-3"><input className="inp" inputMode="numeric" aria-label="Barcode number" placeholder="Type barcode number" value={code} onChange={e => setCode(e.target.value)} /><button className="btn btn-p" disabled={busy || !code} onClick={() => lookup(code)}>Look up</button></div>
      <div className="grid grid-cols-2 gap-2">
        <label className="btn cursor-pointer"><Icon name="Image" size={16} />From photo<input type="file" accept="image/*" capture="environment" className="sr-only" onChange={fromPhoto} /></label>
        <button className="btn" onClick={async () => { await stop(); startCamera(); }}>Restart camera</button>
      </div>
    </Modal>
  );
}

export function PhotoInput({ onFile, label, capture }) {
  return <label className={'btn cursor-pointer ' + (capture ? 'btn-p' : '')}><Icon name={capture ? 'Camera' : 'Image'} size={18} />{label}
    <input type="file" accept="image/*" {...(capture ? { capture: 'environment' } : {})} className="sr-only" onChange={e => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) onFile(f); }} /></label>;
}
function useScan(settings, mode) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const run = async file => {
    setBusy(true); setError('');
    try { return await geminiScan(await shrinkImage(file), mode, settings); }
    catch (e) { setError(e.message || 'Scan failed.'); return null; }
    finally { setBusy(false); }
  };
  return { busy, error, run };
}

function PhotoModal({ S, update, date, onClose, onManual, goSettings }) {
  const { busy, error, run } = useScan(S.settings, 'meal');
  const [items, setItems] = useState(null), [slot, setSlot] = useState(defaultSlot()), [open, setOpen] = useState(-1);
  const scan = async f => { const r = await run(f); if (r) setItems(r.map(i => ({ ...i, id: uid() }))); };
  const change = (i, fn) => setItems(list => list.map((x, j) => (j === i ? fn({ ...x, n: { ...x.n } }) : x)));
  const setGrams = (i, v) => change(i, x => { if (pos(v) && x.grams) { x.n = scaleN(x.n, pos(v) / x.grams); x.grams = pos(v); } else if (pos(v)) x.grams = pos(v); return x; });
  const log = () => { logFood(update, date, slot, items.map(i => ({ name: i.name, brand: i.brand, amount: 1, unit: i.grams ? `${Math.round(i.grams)} g portion` : i.serving || 'serving', per: i.n }))); toast(`Logged ${items.length} item${items.length === 1 ? '' : 's'}`); onClose(); };
  const total = (items || []).reduce((a, i) => addN(a, i.n), {});
  return (
    <Modal title="AI photo scan" onClose={onClose} footer={items && items.length ? <><button className="btn" onClick={() => setItems(null)}>Retake</button><button className="btn btn-p flex-1" onClick={log}>Log {items.length} item{items.length === 1 ? '' : 's'}</button></> : null}>
      {!S.settings.apiKey && <Banner kind="info" icon="KeyRound" action={<button className="btn btn-sm" onClick={() => { onClose(); goSettings(); }}>Open Settings</button>}>Photo scanning uses your own Gemini API key. Add one in Settings, or enter food manually.</Banner>}
      {(!items || !items.length) && <>
        <p className="text-sm text-zinc-300 mb-4">Photograph a plate or a nutrition label. The photo is sent to Google’s Gemini API using your key and is not stored in this app.</p>
        <div className="grid grid-cols-2 gap-2 mb-4"><PhotoInput capture label="Take photo" onFile={scan} /><PhotoInput label="Upload" onFile={scan} /></div>
        {busy && <p className="font-medium flex items-center gap-2 mb-3"><Icon name="LoaderCircle" size={16} className="spin" />Analyzing…</p>}
        {error && <p role="alert" className="text-red-300 font-medium mb-3">{error}</p>}
        <button className="btn w-full" onClick={onManual}>Enter manually instead</button>
      </>}
      {items && items.length > 0 && <>
        <Banner>These are estimates. Check portions before logging.</Banner>
        <Select label="Meal" value={slot} onChange={setSlot} options={SLOTS} className="mb-3" />
        <p className="font-semibold mb-3 num">{macroLine(total)}</p>
        {items.map((it, i) => (
          <div key={it.id} className="well mb-3">
            <div className="flex gap-2 mb-2"><input className="inp" aria-label="Food name" value={it.name} onChange={e => change(i, x => { x.name = e.target.value; return x; })} /><IconBtn icon="Trash2" label={`Remove ${it.name}`} className="!text-red-300" onClick={() => { setOpen(-1); setItems(items.filter((_, j) => j !== i)); }} /></div>
            <div className="flex gap-2 items-end"><NumField label="Grams" value={round(it.grams, 1) || ''} onChange={v => setGrams(i, v)} className="w-24 shrink-0" /><div className="t-cap flex-1 pb-3 num">{macroLine(it.n)}</div><IconBtn icon="SlidersHorizontal" label="Edit nutrients" onClick={() => setOpen(open === i ? -1 : i)} /></div>
            {open === i && <div className="mt-3"><NutrientInputs values={it.n} onChange={(k, v) => change(i, x => { x.n[k] = v; return x; })} /></div>}
          </div>
        ))}
      </>}
    </Modal>
  );
}

function SearchModal({ S, slot: initialSlot, onClose, onLookup }) {
  const [v, setV] = useState(EMPTY_ENTRY), [slot, setSlot] = useState(initialSlot || defaultSlot());
  const ok = !!v.name.trim();
  const find = () => { if (ok) onLookup({ name: v.name.trim(), amount: v.amount, unit: v.unit }, slot); };
  return (
    <Modal title="Search" onClose={onClose} footer={<button className="btn btn-p flex-1" disabled={!ok} onClick={find}><Icon name="Search" size={18} />Find nutrition</button>}>
      <p className="t-cap mb-3">Type one food with its amount, like “1lb ground beef” or “2 scoops whey protein”. Check how it was read in the boxes below, or fill them in yourself.</p>
      <FoodEntry S={S} value={v} onChange={setV} onSubmit={find} />
      <p className="t-micro mt-2 mb-4">Leave Unit as None to count whole items, like 2 eggs.</p>
      <Select label="Meal" value={slot} onChange={setSlot} options={SLOTS} className="mb-3" />
      <p className="t-micro">{S.settings.apiKey ? 'Nutrition comes from Open Food Facts and your Gemini key.' : 'Nutrition comes from Open Food Facts. Add a Gemini key in Settings for AI estimates.'} Nothing is logged until you tap Log.</p>
    </Modal>
  );
}

function SupplementForm({ S, update, initial, onClose }) {
  const [f, setF] = useState(() => clone(initial));
  const { busy, error, run } = useScan(S.settings, 'supplement');
  const set = (k, v) => setF(p => ({ ...p, [k]: v }));
  const scan = async file => { const r = await run(file); if (!r) return; const i = r[0]; setF(p => ({ ...p, name: i.name || p.name, brand: i.brand || p.brand, serving: i.serving || p.serving, n: i.n })); };
  const exists = S.supplements.some(x => x.id === f.id);
  const save = () => {
    const rec = { ...f, name: f.name.trim(), n: cleanN(f.n) };
    update(s => {
      const i = s.supplements.findIndex(x => x.id === f.id); if (i >= 0) s.supplements[i] = rec; else s.supplements.push(rec);
      const d = s.days[today()]; if (d && d.supps[rec.id]) d.supps[rec.id] = { name: rec.name, n: rec.n }; // past days keep what was actually taken
    });
    toast('Supplement saved'); onClose();
  };
  return (
    <Modal title={exists ? 'Edit supplement' : 'Add supplement'} onClose={onClose} footer={<>
      {exists && <button className="btn btn-d" onClick={() => { if (confirm('Remove from your stack? Past logs are kept.')) { update(s => { s.supplements = s.supplements.filter(x => x.id !== f.id); }); onClose(); } }}>Delete</button>}
      <button className="btn btn-p flex-1" disabled={!f.name.trim()} onClick={save}>Save to stack</button></>}>
      {S.settings.apiKey && <div className="well mb-4"><span className="lbl">AI label scan: fill in from a Supplement Facts label</span>
        <div className="grid grid-cols-2 gap-2"><PhotoInput capture label="Scan label" onFile={scan} /><PhotoInput label="Upload" onFile={scan} /></div>
        {busy && <p className="font-medium mt-2">Reading label…</p>}{error && <p role="alert" className="text-red-300 text-sm mt-2">{error}</p>}
      </div>}
      <div className="grid grid-cols-2 gap-3 mb-4">
        <Field label="Name" value={f.name} onChange={v => set('name', v)} className="col-span-2" />
        <Field label="Brand" value={f.brand} onChange={v => set('brand', v)} />
        <Field label="Serving size" value={f.serving} onChange={v => set('serving', v)} placeholder="2 capsules" />
        <Select label="Timing" value={f.timing} onChange={v => set('timing', v)} options={TIMINGS} className="col-span-2" />
      </div>
      <p className="t-micro mb-3">Amounts per serving you take. Vitamin D: 1,000 IU = 25 mcg.</p>
      <NutrientInputs values={f.n} onChange={(k, v) => setF(p => ({ ...p, n: { ...p.n, [k]: v } }))} open />
    </Modal>
  );
}

function Supplements({ S, update, date }) {
  const [edit, setEdit] = useState(null);
  const taken = getDay(S, date).supps;
  const take = (list, on) => update(s => { const d = ensureDay(s, date); list.forEach(x => { if (on) { if (!d.supps[x.id]) d.supps[x.id] = { name: x.name, n: clone(x.n) }; } else delete d.supps[x.id]; }); });
  const orphans = Object.entries(taken).filter(([id]) => !S.supplements.some(x => x.id === id));
  const n = S.supplements.filter(x => taken[x.id]).length;
  return (
    <div id="supps" style={{ scrollMarginTop: 90 }}>
      <Section id="food-supps" icon="Pill" title="Supplements" summary={S.supplements.length ? `${n} of ${S.supplements.length} taken` : 'Set up your stack'} right={<IconBtn icon="Plus" label="Add supplement" onClick={() => setEdit({ id: uid(), name: '', brand: '', serving: '', timing: 'Morning', n: {} })} />}>
        {!S.supplements.length && <Empty icon="Pill" action={<button className="btn btn-sm" onClick={() => setEdit({ id: uid(), name: '', brand: '', serving: '', timing: 'Morning', n: {} })}>Add supplement</button>}>Add supplements once, then check them off daily.</Empty>}
        {TIMINGS.map(t => {
          const list = S.supplements.filter(x => x.timing === t); if (!list.length) return null;
          const all = list.every(x => taken[x.id]);
          return (
            <div key={t} className="mb-4">
              <div className="flex justify-between items-center mb-1"><span className="t-micro font-semibold uppercase tracking-wider">{t}</span><button className="btn btn-ghost btn-sm" onClick={() => take(list, !all)}>{all ? 'Uncheck all' : 'Take all'}</button></div>
              {list.map(x => (
                <div key={x.id} className="flex items-center gap-3 py-1.5">
                  <button aria-label={(taken[x.id] ? 'Uncheck ' : 'Take ') + x.name} aria-pressed={!!taken[x.id]} className={'check w-12 h-12 shrink-0 ' + (taken[x.id] ? 'on' : '')} onClick={() => take([x], !taken[x.id])}><Icon name="Check" /></button>
                  <button className="flex-1 min-w-0 text-left min-h-[48px]" onClick={() => setEdit(x)}><div className="font-medium truncate">{x.name}</div><div className="t-cap truncate">{[x.brand, x.serving, `${Object.keys(x.n).length} nutrients`].filter(Boolean).join(' · ')}</div></button>
                  <Icon name="ChevronRight" className="text-zinc-500" />
                </div>
              ))}
            </div>
          );
        })}
        {orphans.map(([id, x]) => <div key={id} className="flex justify-between items-center t-cap"><span>{x.name} (removed from stack, taken)</span><IconBtn icon="X" label={`Uncheck ${x.name}`} onClick={() => take([{ id }], false)} /></div>)}
      </Section>
      {edit && <SupplementForm S={S} update={update} initial={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function MicroPanel({ S, date }) {
  const [open, setOpen] = useState({});
  const { total, supp } = dayNutrition(S, date), t = S.settings.targets;
  const metAll = MICROS.filter(n => (n.key === 'sodium' ? (total.sodium || 0) <= pos(t.sodium) : (total[n.key] || 0) >= pos(t[n.key]))).length;
  return (
    <Section id="food-micros" icon="Atom" title="Micronutrients" summary={`${metAll} of ${MICROS.length} targets met · food + supplements`}>
      <div className="divide">
        {MICRO_GROUPS.map(g => {
          const list = MICROS.filter(n => n.group === g);
          const met = list.filter(n => (n.key === 'sodium' ? (total.sodium || 0) <= pos(t.sodium) : (total[n.key] || 0) >= pos(t[n.key]))).length;
          return (
            <div key={g}>
              <button className="w-full flex justify-between items-center text-left min-h-[52px]" aria-expanded={!!open[g]} onClick={() => setOpen(o => ({ ...o, [g]: !o[g] }))}>
                <span className="font-medium text-sm">{g}</span><span className="flex items-center gap-1 t-cap">{met}/{list.length} met<Icon name={open[g] ? 'ChevronUp' : 'ChevronDown'} size={16} /></span>
              </button>
              {open[g] && <div className="pb-2 fade">{list.map(n => {
                const v = total[n.key] || 0, tg = pos(t[n.key]), s = nutrientStatus(n, v, supp[n.key] || 0, tg);
                return (
                  <div key={n.key} className="mb-3">
                    <div className="flex justify-between text-sm mb-1"><span>{n.label}</span><span className="text-zinc-300 num">{fmt(v)} / {fmt(tg)} {n.unit}</span></div>
                    <Bar value={v} target={tg} color={s.color} height={6} label={`${n.label} ${tg ? Math.round((v / tg) * 100) : 0}% of target`} />
                    <div className="flex justify-between t-micro mt-1"><span style={{ color: s.color }}>{s.tag}{n.key === 'sodium' ? ' (target is a ceiling)' : ''}</span><span>{tg ? Math.round((v / tg) * 100) : 0}%{supp[n.key] ? ` · ${fmt(supp[n.key])} from supplements` : ''}</span></div>
                  </div>
                );
              })}</div>}
            </div>
          );
        })}
      </div>
      <p className="t-micro mt-3">Foods often lack micronutrient data, so “Low” can mean “not reported”. Targets and limits are general adult references, not medical advice.</p>
    </Section>
  );
}

export default function Food({ S, update, date, intent, clearIntent, goSettings }) {
  const [modal, setModal] = useState(null), [scan, setScan] = useState(false);
  const { total } = dayNutrition(S, date), t = S.settings.targets, food = getDay(S, date).food;
  useEffect(() => {
    if (!intent) return;
    if (['barcode', 'photo', 'search'].includes(intent)) setModal({ type: intent });
    if (intent === 'new') setModal({ type: 'meal' });
    if (intent === 'supps') setTimeout(() => { const el = document.getElementById('supps'); el && el.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 80);
    clearIntent();
  }, [intent]);
  const close = () => setModal(null);
  const back = () => setModal(m => (m && m.from) || null);
  const push = m => setModal(cur => ({ ...m, from: cur }));
  const over = initial => push({ type: 'new', initial });
  // Screens stack: each one keeps the screen it came from open underneath, so back returns there.
  const at = t => { for (let m = modal; m; m = m.from) if (m.type === t) return m; return null; };
  const saveMeal = (slot, list) => {
    const name = prompt('Name this meal', `My ${slot.toLowerCase()}`); if (!name || !name.trim()) return;
    update(s => { s.foods.unshift({ id: uid(), name: name.trim(), brand: '', unit: 'meal', amount: 1, per: cleanN(list.reduce((a, e) => addN(a, entryN(e)), {})), items: list.map(e => e.name) }); });
    toast('Meal saved to Saved meals');
  };
  const eaten = Math.round(total.calories || 0), goal = pos(t.calories);
  return (
    <>
      <section className="card">
        <div className="flex items-baseline justify-between mb-2">
          <span className="t-cap">Calories</span>
          <span className="num"><b className="text-2xl font-semibold">{eaten.toLocaleString()}</b><span className="t-cap"> / {fmt(goal)} kcal</span></span>
        </div>
        <Bar value={eaten} target={goal} height={8} color={eaten > goal && goal ? '#f87171' : '#fafafa'} label="Calories eaten" />
        <div className="grid grid-cols-3 gap-4 mt-5 max-[359px]:grid-cols-1">
          {[['protein', 'Protein'], ['carbs', 'Carbs'], ['fat', 'Fat']].map(([k, l]) => <MacroBar key={k} label={l} value={total[k] || 0} target={pos(t[k])} color={MACRO_COLORS[k]} />)}
        </div>
      </section>

      <div className={'grid grid-cols-4 gap-2 ' + (scan ? 'mb-2' : 'mb-5')}>
        {[['search', 'Search', 'Search'], ['scan', 'ScanLine', 'Scan'], ['meal', 'PenLine', 'Manual entry'], ['saved', 'Bookmark', 'Saved meals']].map(([type, i, l]) =>
          <button key={type} aria-expanded={type === 'scan' ? scan : undefined} className={'btn !flex-col !gap-1.5 !px-1 !min-h-[72px] !text-[13px] !font-medium !leading-tight text-center ' + (type === 'scan' && scan ? '!border-zinc-500 !bg-zinc-800' : '')}
            onClick={() => (type === 'scan' ? setScan(!scan) : setModal({ type }))}><Icon name={i} size={22} />{l}</button>)}
      </div>
      {scan && <div className="grid grid-cols-2 gap-2 mb-5 fade">
        <button className="btn" onClick={() => setModal({ type: 'barcode' })}><Icon name="ScanBarcode" size={18} />Barcode</button>
        <button className="btn" onClick={() => setModal({ type: 'photo' })}><Icon name="Camera" size={18} />AI photo</button>
      </div>}

      <section className="card">
        <h2 className="t-h2 mb-1">Meals</h2>
        <div className="divide">
          {SLOTS.map(slot => {
            const list = food.filter(e => e.slot === slot);
            const kcal = Math.round(list.reduce((a, e) => a + num(entryN(e).calories), 0));
            return (
              <div key={slot} className="py-2">
                <div className="flex items-center gap-2 min-h-[48px]">
                  <span className="font-semibold flex-1">{slot}</span>
                  <span className="t-cap num">{kcal} kcal</span>
                  <IconBtn icon="Plus" label={'Add to ' + slot} className="bg-zinc-900 !text-white" onClick={() => setModal({ type: 'search', slot })} />
                </div>
                {list.map(e => (
                  <div key={e.id} className="flex items-center">
                    <button className="flex-1 min-w-0 text-left py-2" onClick={() => setModal({ type: 'edit', entry: e })}>
                      <div className="truncate">{e.name}</div><div className="t-cap num truncate">{fmt(e.amount)} {e.unit} · {macroLine(entryN(e))}</div>
                    </button>
                    <IconBtn icon="Copy" label={date === today() ? `Duplicate ${e.name}` : `Copy ${e.name} to today`} onClick={() => { logFood(update, today(), e.slot, [e]); toast(date === today() ? 'Duplicated' : 'Copied to today'); }} />
                    <IconBtn icon="Trash2" label={`Delete ${e.name}`} className="!text-red-300" onClick={() => confirm(`Delete ${e.name}?`) && update(s => { const d = ensureDay(s, date); d.food = d.food.filter(x => x.id !== e.id); })} />
                  </div>
                ))}
                {list.length > 1 && <button className="btn btn-ghost btn-sm text-zinc-300 -ml-2" onClick={() => saveMeal(slot, list)}><Icon name="BookmarkPlus" size={16} />Save as meal</button>}
              </div>
            );
          })}
        </div>
        {!food.length && <p className="t-cap pt-2">Nothing logged on {nice(date) === 'Today' ? 'today' : nice(date)} yet. Tap + on a meal to add food.</p>}
      </section>

      <Supplements S={S} update={update} date={date} />
      <MicroPanel S={S} date={date} />

      {at('barcode') && <BarcodeModal update={update} date={date} onClose={close} />}
      {at('photo') && <PhotoModal S={S} update={update} date={date} onClose={close} onManual={() => over({})} goSettings={goSettings} />}
      {at('search') && <SearchModal S={S} slot={at('search').slot} onClose={back} onLookup={(query, slot) => push({ type: 'lookup', query, slot })} />}
      {at('saved') && <SavedModal S={S} update={update} onClose={back} onOpen={f => push({ type: 'lookup', saved: f })} onEdit={f => push({ type: 'editSaved', food: f })} />}
      {at('meal') && <MealModal S={S} update={update} date={date} onClose={back} onDone={close} goSettings={goSettings} />}
      {modal?.type === 'lookup' && <LookupModal S={S} update={update} date={date} query={modal.query} saved={modal.saved} slot={modal.slot} onClose={back} onDone={close} goSettings={goSettings} />}
      {modal?.type === 'new' && <FoodForm title="Log food" isNew initial={modal.initial} onClose={back} onSave={(f, keep) => { logFood(update, date, f.slot, [f]); if (keep) keepFood(update, f); toast(`Logged ${f.name}`); close(); }} />}
      {modal?.type === 'edit' && <FoodForm title="Edit entry" initial={modal.entry} onClose={close} onSave={(f, keep) => { update(s => { const d = ensureDay(s, date); const i = d.food.findIndex(x => x.id === modal.entry.id); if (i >= 0) d.food[i] = { ...f, id: modal.entry.id, per: cleanN(f.per) }; }); if (keep) keepFood(update, f); toast('Entry updated'); close(); }} />}
      {modal?.type === 'editSaved' && <FoodForm saved title={modal.food.items ? 'Edit saved meal' : 'Edit saved food'} initial={modal.food} onClose={back}
        onDelete={() => { if (confirm(`Delete “${modal.food.name}” from Saved meals? This can’t be undone.`)) { update(s => { s.foods = s.foods.filter(x => x.id !== modal.food.id); }); toast(`Deleted ${modal.food.name}`); back(); } }}
        onSave={f => { update(s => { const i = s.foods.findIndex(x => x.id === modal.food.id); if (i >= 0) s.foods[i] = { ...s.foods[i], name: f.name, brand: f.brand.trim(), amount: f.amount, unit: String(f.unit || '').trim() || 'serving', per: cleanN(f.per) }; }); toast('Saved meal updated'); back(); }} />}
    </>
  );
}
