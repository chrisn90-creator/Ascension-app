import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Icon, IconBtn, Modal, NumField, Field, Select, Toggle, Banner, Empty, toast } from '../components/ui.jsx';
import { MACROS, MICROS, SLOTS, uid, pos, round, fmt, addN, cleanN, scaleN, macroLine, logFood, keepFood, defaultSlot } from '../lib/core.js';
import { lookupFoods, blankItem, applySource, setAmount, setUnit, setGrams, setNutrient, toEntry, srcLabel, unitChoices, unitValue, readBoxes, boxText, toManual, fromSaved } from '../lib/foodLookup.js';
import { COMMON_FOODS } from '../lib/commonFoods.js';

/** Small tag shown on values that came from the AI estimate. */
export const Est = ({ className = '' }) => <span className={'inline-flex items-center rounded-md bg-amber-950/70 text-amber-200 px-1.5 py-px text-[11px] font-medium leading-4 ' + className}>estimated</span>;

const KEY_MICROS = ['fiber', 'sodium', 'potassium', 'calcium', 'iron', 'vitC'];
const anyEst = it => Object.keys(it.est || {}).some(k => it.est[k] && (it.n[k] || 0) > 0);
const nice = v => round(v, v >= 100 ? 0 : v >= 10 ? 1 : 2);

function NutritionFields({ item, onChange }) {
  const [more, setMore] = useState(false);
  const field = n => {
    const v = item.n[n.key];
    const shown = v === undefined || v === '' ? '' : item.typed && item.typed[n.key] ? v : nice(v);
    return <NumField key={n.key} aria={`${n.label} (${n.unit})${item.est[n.key] ? ', estimated' : ''}`} placeholder="0" value={shown}
      label={<span className="block truncate">{n.label} ({n.unit})</span>} suffix={item.est[n.key] ? <Est className="-mr-1" /> : null}
      onChange={val => onChange({ ...setNutrient(item, n.key, val), typed: { ...(item.typed || {}), [n.key]: true } })} />;
  };
  const key = MICROS.filter(n => KEY_MICROS.includes(n.key)), rest = MICROS.filter(n => !KEY_MICROS.includes(n.key));
  return (
    <>
      <div className="grid grid-cols-2 gap-3 mb-4">{MACROS.map(field)}</div>
      <div className="text-sm font-semibold text-zinc-200 mb-2">Key micronutrients</div>
      <div className="grid grid-cols-2 gap-3">{key.map(field)}</div>
      <button type="button" className="btn btn-ghost w-full my-2 text-zinc-300" aria-expanded={more} onClick={() => setMore(!more)}><Icon name={more ? 'ChevronUp' : 'ChevronDown'} size={16} />{more ? 'Hide' : 'Show'} all micronutrients</button>
      {more && <div className="grid grid-cols-2 gap-3 mb-2">{rest.map(field)}</div>}
    </>
  );
}

function Sources({ item, onChange }) {
  if (!item.opts.length) return null;
  return (
    <div className="mb-4">
      <span className="lbl">Matches</span>
      <div className="grid grid-cols-1 gap-2 min-w-0">
        {item.opts.map((o, i) => {
          const on = item.sel === i;
          return (
            <button key={i} type="button" aria-pressed={on} onClick={() => onChange({ ...applySource(item, i), typed: {} })}
              className={'well !p-3 w-full min-w-0 overflow-hidden text-left flex items-center gap-3 min-h-[56px] border transition-colors ' + (on ? 'border-zinc-400' : 'border-transparent')}>
              <Icon name={on ? 'CircleCheck' : 'Circle'} size={20} className={on ? 'text-white' : 'text-zinc-500'} />
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-medium truncate">{o.kind === 'ai' ? 'AI estimate' : o.name}</span>
                <span className="block t-micro truncate">{o.kind === 'ai' ? 'Gemini, from what you typed' : `Open Food Facts${o.brand ? ' · ' + o.brand : ''} · ${Math.round(o.per100.calories)} kcal/100 g`}</span>
              </span>
              {o.kind === 'ai' && <Est />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const unitOptions = it => (it.src === 'saved' && it.unit === 'meal' ? ['meal'] : unitChoices(it.unit));
const unitSelect = (item, onChange, props) => <Select value={unitValue(item.unit)} onChange={v => onChange({ ...setUnit(item, v || 'each'), typed: {} })} options={unitOptions(item)} {...props} />;

/* ---------- Food, Amount and Unit input (shared by Search and Manual entry) ---------- */
export const EMPTY_ENTRY = { text: '', name: '', amount: '', unit: '' };
const sugScore = (name, t) => { const l = name.toLowerCase(); if (l === t) return -1; if (l.startsWith(t)) return 0; if (l.split(/\s+/).some(w => w.startsWith(t))) return 1; return l.includes(t) ? 2 : -1; };
const sugRank = (names, t, n) => names.map(x => [x, sugScore(x, t)]).filter(x => x[1] >= 0).sort((a, b) => a[1] - b[1]).slice(0, n).map(x => x[0]);
function useLogged(S) {
  return useMemo(() => { // foods only: logged meals are left out
    const seen = new Map();
    Object.keys(S.days).sort().reverse().forEach(d => [...S.days[d].food].reverse().forEach(e => { const k = String(e.name || '').trim(); if (k && e.unit !== 'meal' && !seen.has(k.toLowerCase())) seen.set(k.toLowerCase(), k); }));
    return [...seen.values()];
  }, [S.days]);
}

export function FoodEntry({ S, value, onChange, onSubmit, placeholder = 'e.g. 6oz chicken or 2 scoops whey' }) {
  const [at, setAt] = useState(null);
  const logged = useLogged(S);
  const t = value.name.trim().toLowerCase();
  const sugs = useMemo(() => {
    if (!t) return [];
    const common = sugRank(COMMON_FOODS, t, 5), seen = new Set(common.map(x => x.toLowerCase()));
    return [...common.map(name => ({ name })), ...sugRank(logged.filter(x => !seen.has(x.toLowerCase())), t, 4).map(name => ({ name, logged: true }))];
  }, [t, logged]);
  const hide = () => setTimeout(() => setAt(null), 150);
  const enter = e => { if (e.key === 'Enter') { e.preventDefault(); setAt(null); onSubmit && onSubmit(); } else if (e.key === 'Escape' && at) { e.stopPropagation(); setAt(null); } };
  const pick = name => {
    const next = { ...value, name };
    if (at === 'text') next.text = [value.amount, value.unit, name].filter(x => x !== '' && x != null).join(' ');
    onChange(next); setAt(null);
  };
  const list = where => at === where && sugs.length > 0 && (
    <ul aria-label="Suggestions" className={'well !p-1 col-span-2 ' + (where === 'text' ? 'mt-2' : '')}>
      {sugs.map(x => <li key={(x.logged ? 'l:' : 'c:') + x.name}>
        <button type="button" className="w-full text-left min-h-[44px] px-3 rounded-xl hover:bg-zinc-800 flex items-center gap-2" onMouseDown={e => e.preventDefault()} onClick={() => pick(x.name)}>
          <Icon name={x.logged ? 'History' : 'Search'} size={16} className="text-zinc-500" /><span className="flex-1 min-w-0 truncate">{x.name}</span>{x.logged && <span className="t-micro">logged</span>}
        </button></li>)}
    </ul>);
  return (
    <div>
      <input className="inp" type="search" enterKeyHint="search" autoComplete="off" autoCapitalize="none" aria-label="Type a food and amount" placeholder={placeholder} value={value.text}
        onChange={e => { onChange({ text: e.target.value, ...readBoxes(e.target.value) }); setAt('text'); }} onKeyDown={enter} onBlur={hide} />
      {list('text')}
      <div className="grid grid-cols-2 gap-3 mt-3">
        <Field label="Food" value={value.name} onChange={v => { onChange({ ...value, name: v }); setAt('name'); }} onKeyDown={enter} onBlur={hide} autoComplete="off" placeholder="Food name" className="col-span-2" />
        {list('name')}
        <NumField label="Amount" value={value.amount} onChange={v => onChange({ ...value, amount: v })} placeholder="1" />
        <Select label="Unit" value={value.unit} onChange={v => onChange({ ...value, unit: v })} options={unitChoices(value.unit)} />
      </div>
    </div>
  );
}

/** Editable fields for one looked-up food. `inline` hides name/amount/unit (the meal card shows those). */
function ItemEditor({ item, onChange, inline }) {
  const noWeight = item.src === 'off' && !item.grams;
  return (
    <>
      {!inline && <div className="grid grid-cols-2 gap-3 mb-4">
        <Field label="Food name" value={item.name} onChange={v => onChange({ ...item, name: v })} className="col-span-2" />
        <NumField label="Amount" value={item.amount} onChange={v => onChange({ ...setAmount(item, v), typed: {} })} />
        {unitSelect(item, onChange, { label: 'Unit' })}
      </div>}
      <Sources item={item} onChange={onChange} />
      {item.unit !== 'g' && item.src !== 'saved' && (item.src === 'off' || item.grams > 0) &&
        <NumField label="Weight of this amount" suffix="g" value={item.grams ? round(item.grams, 1) : ''} onChange={v => onChange({ ...setGrams(item, v), typed: {} })} className="mb-1" />}
      {noWeight ? <p className="text-sm text-amber-300 mb-4 mt-2">Enter the weight in grams to calculate nutrition from this match.</p>
        : item.unit !== 'g' && item.src !== 'saved' && (item.src === 'off' || item.grams > 0) ? <p className="t-micro mb-4 mt-1">Used to scale nutrition from per-100 g data.</p> : null}
      <div className="flex items-center gap-2 mb-3"><span className="t-cap">Totals for this amount</span>{anyEst(item) && <Est />}</div>
      <NutritionFields item={item} onChange={onChange} />
    </>
  );
}

function Loading({ text }) {
  return (
    <div role="status" aria-live="polite">
      <p className="font-medium flex items-center gap-2 mb-4"><Icon name="LoaderCircle" size={16} className="spin" />{text}</p>
      <div className="skeleton h-12 mb-3" /><div className="grid grid-cols-2 gap-3 mb-3"><div className="skeleton h-12" /><div className="skeleton h-12" /></div><div className="skeleton h-24" />
    </div>
  );
}

function useAlive() { const r = useRef(true); useEffect(() => () => { r.current = false; }, []); return r; }

/* ---------- Review screen (one food from Search, or a saved food or meal) ---------- */
const focusCalories = root => setTimeout(() => { const el = root && root.querySelector('input[aria-label^="Calories"]'); if (el) { el.focus(); el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } }, 60);

export function LookupModal({ S, update, date, query, saved, slot: initialSlot, onClose, onDone, goSettings }) {
  const [item, setItem] = useState(() => (saved ? fromSaved(saved) : null)), [notice, setNotice] = useState(''), [slot, setSlot] = useState(initialSlot || defaultSlot()), [keep, setKeep] = useState(false);
  const alive = useAlive(), box = useRef(null);
  const text = saved ? saved.name : boxText(query);
  useEffect(() => {
    if (saved) return;
    lookupFoods(text, { single: true, settings: S.settings, fixed: query })
      .then(r => { if (!alive.current) return; setItem(r.items[0] || blankItem('', query)); setNotice(r.notice); })
      .catch(e => { if (alive.current) { setItem(blankItem('', query)); setNotice(e.message || 'Lookup failed. Enter the values manually.'); } });
  }, []);
  const log = () => { const e = toEntry(item); logFood(update, date, slot, [e]); if (keep) keepFood(update, e); toast(`Logged ${e.name}`); onDone(); };
  const manual = () => { if (item.src !== 'manual') setItem(toManual(item)); focusCalories(box.current); };
  const failed = item && item.src === 'manual' && !item.n.calories;
  return (
    <Modal title="Review food" onClose={onClose} footer={<><button className="btn flex-1" onClick={onClose}>Cancel</button><button className="btn btn-p flex-1" disabled={!item || !pos(item.amount)} onClick={log}>Log</button></>}>
      {!item ? <Loading text={`Finding nutrition for “${text}”…`} /> : <div ref={box}>
        {notice && <Banner kind={failed ? 'warn' : 'info'} action={failed ? <div className="flex flex-wrap gap-2">
          <button className="btn btn-sm" onClick={manual}><Icon name="PenLine" size={16} />Enter manually</button>
          <button className="btn btn-sm" onClick={() => { onDone(); goSettings(); }}><Icon name="Settings" size={16} />Open Settings</button></div> : null}>{notice}</Banner>}
        {saved ? <p className="t-cap mb-4">Change the amount to match your portion, then tap Log.{item.parts && item.parts.length ? <span className="block t-micro mt-1">Includes {item.parts.join(', ')}.</span> : null}</p>
          : <p className="t-cap mb-4">Check the details, then tap Log. Nothing is saved until you do. <span className="text-zinc-400">Source: {srcLabel(item)}{item.src === 'off' && anyEst(item) ? ', missing values estimated' : ''}.</span>{' '}
            <button type="button" className="underline underline-offset-2 text-zinc-200 py-1" onClick={manual}>Enter manually</button></p>}
        <Select label="Meal" value={slot} onChange={setSlot} options={SLOTS} className="mb-3" />
        <ItemEditor item={item} onChange={setItem} />
        {!saved && <Toggle checked={keep} onChange={setKeep}>Save to Saved meals</Toggle>}
      </div>}
    </Modal>
  );
}

/* ---------- Meal with ingredients ---------- */
const mealName = items => { const s = items.map(i => i.name.split(',')[0].trim()).filter(Boolean).slice(0, 3).map((n, i) => (i ? n[0].toLowerCase() + n.slice(1) : n)).join(', '); return s.length > 48 ? s.slice(0, 45) + '…' : s; };

function IngredientCard({ item, open, onToggle, onChange, onRemove }) {
  return (
    <div className="well mb-3">
      <div className="flex gap-2 mb-2"><input className="inp" aria-label="Ingredient name" value={item.name} onChange={e => onChange({ ...item, name: e.target.value })} /><IconBtn icon="Trash2" label={`Remove ${item.name || 'ingredient'}`} className="!text-red-300" onClick={onRemove} /></div>
      <div className="flex gap-2 mb-2">
        <NumField aria="Amount" value={item.amount} onChange={v => onChange({ ...setAmount(item, v), typed: {} })} className="w-24 shrink-0" />
        {unitSelect(item, onChange, { aria: 'Unit', className: 'flex-1' })}
        <IconBtn icon={open ? 'ChevronUp' : 'SlidersHorizontal'} label={open ? 'Hide details' : `Edit ${item.name || 'ingredient'} nutrition`} onClick={onToggle} className="bg-zinc-900 shrink-0" />
      </div>
      <div className="flex items-center gap-2 flex-wrap"><span className="t-cap num">{macroLine(item.n)}</span>{anyEst(item) && <Est />}</div>
      <div className={'t-micro mt-1 ' + (item.src === 'manual' && !item.n.calories ? '!text-amber-300' : '')}>{item.src === 'manual' && !item.n.calories ? 'No match found. Type the nutrition in below.' : srcLabel(item) + (item.src === 'off' && anyEst(item) ? ' · missing values estimated' : '')}</div>
      {open && <div className="mt-4 pt-4 border-t border-zinc-800"><ItemEditor item={item} onChange={onChange} inline /></div>}
    </div>
  );
}

export function MealModal({ S, update, date, slot: initialSlot, onClose, onDone, goSettings }) {
  const [items, setItems] = useState([]), [notice, setNotice] = useState('');
  const [name, setName] = useState(null), [slot, setSlot] = useState(initialSlot || defaultSlot()), [keep, setKeep] = useState(false), [open, setOpen] = useState(null);
  const [entry, setEntry] = useState(EMPTY_ENTRY), [adding, setAdding] = useState(false);
  const alive = useAlive();
  const noKey = !S.settings.apiKey;
  const push = it => { setItems(list => [...list, it]); setEntry(EMPTY_ENTRY); if (it.src === 'manual') setOpen(it.id); };
  const add = async () => {
    if (!entry.name.trim() || adding) return;
    const b = entry;
    setAdding(true); setNotice('');
    try {
      const r = await lookupFoods(boxText(b), { single: true, settings: S.settings, fixed: b });
      if (!alive.current) return;
      push(r.items[0] || blankItem('', b)); if (r.notice) setNotice(r.notice);
    } catch (e) { if (alive.current) { push(blankItem('', b)); setNotice(e.message || 'Lookup failed. Enter the values manually.'); } }
    finally { if (alive.current) setAdding(false); }
  };
  const addManual = () => { if (entry.name.trim()) push(blankItem('', entry)); };
  const change = (id, it) => setItems(list => list.map(x => (x.id === id ? it : x)));
  const total = cleanN(items.reduce((a, i) => addN(a, i.n), {}));
  const est = items.some(anyEst);
  const log = () => {
    const mealTitle = (name ?? mealName(items)).trim() || mealName(items) || 'Meal';
    const entry = { name: mealTitle, brand: '', amount: 1, unit: 'meal', per: total };
    logFood(update, date, slot, [entry]);
    if (keep) update(s => { s.foods.unshift({ id: uid(), ...entry, items: items.map(i => `${fmt(i.qty)} ${i.unit === 'each' ? '' : i.unit} ${i.name}`.replace(/\s+/g, ' ').trim()) }); });
    toast(`Logged ${mealTitle}`); onDone();
  };
  const failed = items.some(i => i.src === 'manual' && !i.n.calories);
  return (
    <Modal title="Manual entry" onClose={onClose} footer={<button className="btn btn-p flex-1" disabled={!items.length || adding} onClick={log}>Log meal</button>}>
      <p className="t-cap mb-4">Build a meal one item at a time, including things a photo can’t show, like oil, butter and sauces. Nothing is logged until you tap Log meal.</p>
      {notice && <Banner kind={failed ? 'warn' : 'info'} action={failed && noKey ? <button className="btn btn-sm" onClick={() => { onDone(); goSettings(); }}><Icon name="Settings" size={16} />Open Settings</button> : null} onClose={() => setNotice('')}>{notice}</Banner>}
      <div className="grid grid-cols-2 gap-3 mb-4">
        <Field label="Meal name" value={name ?? mealName(items)} onChange={setName} placeholder="Meal" className="col-span-2" />
        <Select label="Log to" value={slot} onChange={setSlot} options={SLOTS} className="col-span-2" />
      </div>
      {items.length > 0 && <>
        <div className="well mb-4" aria-live="polite">
          <div className="flex items-center justify-between gap-2 mb-1"><span className="font-semibold">Meal total</span>{est && <Est />}</div>
          <div className="num text-sm">{macroLine(total)}</div>
          <div className="t-micro num mt-1">{KEY_MICROS.filter(k => total[k]).map(k => { const n = MICROS.find(x => x.key === k); return `${n.label} ${fmt(total[k])} ${n.unit}`; }).join(' · ') || 'No micronutrient data'}</div>
        </div>
        <h3 className="t-cap font-medium uppercase tracking-wider mb-2">{items.length} item{items.length === 1 ? '' : 's'}</h3>
        {items.map(it => <IngredientCard key={it.id} item={it} open={open === it.id} onToggle={() => setOpen(open === it.id ? null : it.id)} onChange={x => change(it.id, x)} onRemove={() => { setItems(items.filter(x => x.id !== it.id)); if (open === it.id) setOpen(null); }} />)}
      </>}
      <div className="well mb-3 border border-zinc-800">
        <div className="font-semibold mb-3">{items.length ? 'Add another item' : 'Add an item'}</div>
        <FoodEntry S={S} value={entry} onChange={setEntry} onSubmit={add} placeholder="e.g. 1 tbsp olive oil" />
        <p className="t-micro mt-2 mb-3">Leave Unit as None to count whole items, like 2 eggs.</p>
        <button className="btn btn-p w-full" disabled={!entry.name.trim() || adding} onClick={add}>{adding ? <><Icon name="LoaderCircle" size={18} className="spin" />Looking up…</> : <><Icon name="Plus" size={18} />Add item</>}</button>
        <button className="btn btn-ghost btn-sm w-full mt-1 text-zinc-300" disabled={!entry.name.trim() || adding} onClick={addManual}><Icon name="PenLine" size={16} />Add and type nutrition myself</button>
      </div>
      <Toggle checked={keep} onChange={setKeep}>Save meal for reuse</Toggle>
      <p className="t-micro">{noKey ? 'Nutrition comes from Open Food Facts. Add a Gemini key in Settings for AI estimates.' : 'Items are sent to Google’s Gemini API using your key, and checked against Open Food Facts.'} Community and AI values can be off, so check portions.</p>
    </Modal>
  );
}

/* ---------- Saved meals ---------- */
export function SavedModal({ S, update, onClose, onOpen, onEdit }) {
  const [q, setQ] = useState('');
  const t = q.trim().toLowerCase();
  const list = S.foods.filter(f => !t || [f.name, f.brand, ...(f.items || [])].join(' ').toLowerCase().includes(t));
  const del = f => { if (confirm(`Delete “${f.name}” from Saved meals? This can’t be undone.`)) { update(s => { s.foods = s.foods.filter(x => x.id !== f.id); }); toast(`Deleted ${f.name}`); } };
  return (
    <Modal title="Saved meals" onClose={onClose}>
      {S.foods.length > 0 && <input className="inp mb-3" type="search" autoComplete="off" aria-label="Search saved meals" placeholder="Search saved meals and foods" value={q} onChange={e => setQ(e.target.value)} />}
      {!S.foods.length ? <Empty icon="Bookmark">Nothing saved yet. In Manual entry, turn on “Save meal for reuse”, or use “Save as meal” on a meal you’ve logged.</Empty>
        : !list.length ? <p className="t-cap">No saved meals match “{q.trim()}”.</p>
          : <div className="divide">{list.map(f => (
            <div key={f.id} className="flex items-center gap-1">
              <button className="flex-1 min-w-0 text-left py-3" onClick={() => onOpen(f)}>
                <div className="font-medium truncate">{f.name} {f.items && <span className="t-micro">meal · {f.items.length} item{f.items.length === 1 ? '' : 's'}</span>}</div>
                <div className="t-cap num truncate">{fmt(f.amount || 1)} {f.unit === 'each' ? '' : f.unit} · {macroLine(scaleN(f.per || {}, f.amount || 1))}</div>
              </button>
              <IconBtn icon="Pencil" label={`Edit ${f.name}`} onClick={() => onEdit(f)} />
              <IconBtn icon="Trash2" label={`Delete ${f.name}`} className="!text-red-300" onClick={() => del(f)} />
            </div>))}</div>}
    </Modal>
  );
}
