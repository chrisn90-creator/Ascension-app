import React, { useEffect, useRef, useState } from 'react';
import { Icon, IconBtn, Card, Section, Modal, NumField, Field, Area, Select, Seg, Stat, Empty, Toggle, Banner, BackBar, toast } from '../components/ui.jsx';
import { RankLine, Emblem } from '../components/ranks.jsx';
import { createPortal } from 'react-dom';
import { Elapsed } from './Home.jsx';
import {
  EX_RAW, allExercises, exInfo, uid, clone, pos, num, fmt, round, nice, short, today, validDate, chrono, exHistory, exStats, doneSets,
  findPRs, rankUps, metCal, bodyWeight, MODALITIES, TIERS, unlockAudio, geminiCall, COACH_RULES, COACH_SCHEMA, coachContext, addRoutine, arr,
} from '../lib/core.js';
import { startWorkout } from '../lib/workout.js';

function ExercisePicker({ S, update, onPick, onClose }) {
  const [q, setQ] = useState(''), [muscle, setMuscle] = useState('All'), [name, setName] = useState(''), [newM, setNewM] = useState('Chest'), [make, setMake] = useState(false);
  const muscles = [...Object.keys(EX_RAW), 'Other'];
  const list = allExercises(S).filter(e => (muscle === 'All' || e.muscle === muscle) && (e.name + ' ' + e.muscle).toLowerCase().includes(q.toLowerCase()));
  const create = () => { const n = name.trim(); if (!n) return; const ex = { id: 'c-' + uid(), name: n, muscle: newM }; update(s => { s.customExercises.unshift(ex); }); onPick(ex); };
  return (
    <Modal title="Add exercise" onClose={onClose}>
      <div className="flex gap-2 mb-3"><input className="inp" aria-label="Search exercises" placeholder="Search exercises" value={q} onChange={e => setQ(e.target.value)} /><Select aria="Muscle group" value={muscle} onChange={setMuscle} options={['All', ...muscles]} className="w-36 shrink-0" /></div>
      {make ? (
        <div className="well mb-3">
          <Field label="Custom exercise name" value={name} onChange={setName} className="mb-2" />
          <div className="flex gap-2"><Select aria="Muscle group for custom exercise" value={newM} onChange={setNewM} options={muscles} className="flex-1" /><button className="btn btn-p" disabled={!name.trim()} onClick={create}>Create</button></div>
        </div>
      ) : <button className="btn w-full mb-3" onClick={() => setMake(true)}><Icon name="Plus" size={18} />Create custom exercise</button>}
      <div className="divide">
        {list.map(e => <button key={e.id} className="row-btn justify-between" onClick={() => onPick(e)}><span className="font-medium">{e.name}</span><span className="t-cap">{e.muscle}</span></button>)}
      </div>
      {!list.length && <Empty icon="Search">No matches. Create it as a custom exercise.</Empty>}
    </Modal>
  );
}

function RoutineEditor({ S, update, routine, onClose }) {
  const [r, setR] = useState(() => clone(routine)), [pick, setPick] = useState(false);
  const change = fn => setR(prev => { const n = clone(prev); fn(n); return n; });
  const move = (i, d) => change(n => { const j = i + d; if (j < 0 || j >= n.exercises.length) return; [n.exercises[i], n.exercises[j]] = [n.exercises[j], n.exercises[i]]; });
  const save = () => { update(s => { const clean = { ...r, name: r.name.trim() || 'Routine' }; const i = s.routines.findIndex(x => x.id === r.id); if (i < 0) s.routines.push(clean); else s.routines[i] = clean; }); toast('Routine saved'); onClose(); };
  return (
    <>
      <Modal title="Edit routine" onClose={onClose} footer={<><button className="btn flex-1" onClick={onClose}>Cancel</button><button className="btn btn-p flex-1" onClick={save}>Save routine</button></>}>
        <Field label="Routine name" value={r.name} onChange={v => change(n => { n.name = v; })} className="mb-4" />
        {r.exercises.map((x, i) => (
          <div key={i} className="well mb-3">
            <div className="flex items-center justify-between gap-1 mb-2"><b className="min-w-0 truncate">{exInfo(S, x.exId).name}</b>
              <div className="flex shrink-0"><IconBtn icon="ArrowUp" label="Move up" onClick={() => move(i, -1)} /><IconBtn icon="ArrowDown" label="Move down" onClick={() => move(i, 1)} /><IconBtn icon="Trash2" label="Remove exercise" className="!text-red-300" onClick={() => change(n => { n.exercises.splice(i, 1); })} /></div></div>
            <div className="grid grid-cols-3 gap-2">
              <NumField label="Sets" value={x.sets} onChange={v => change(n => { n.exercises[i].sets = v; })} />
              <Field label="Reps" value={x.reps} onChange={v => change(n => { n.exercises[i].reps = v; })} />
              <NumField label="Rest (s)" value={x.rest ?? ''} placeholder={String(S.settings.rest)} onChange={v => change(n => { n.exercises[i].rest = v; })} />
            </div>
          </div>
        ))}
        {!r.exercises.length && <Empty icon="Dumbbell">No exercises yet.</Empty>}
        <button className="btn w-full" onClick={() => setPick(true)}><Icon name="Plus" />Add exercise</button>
      </Modal>
      {pick && <ExercisePicker S={S} update={update} onClose={() => setPick(false)} onPick={e => { change(n => { n.exercises.push({ exId: e.id, sets: 3, reps: '8-12' }); }); setPick(false); }} />}
    </>
  );
}

// Shared by the live workout and by editing a saved one. Weights are stored in lb.
function SetTable({ ex, prev, onChange, onCheck, u }) {
  const set = (i, k, v) => onChange(x => { x.sets[i][k] = v; });
  const cols = 'grid grid-cols-[22px_minmax(0,1.2fr)_1fr_1fr_1fr_44px] max-[359px]:grid-cols-[18px_minmax(0,1fr)_1fr_1fr_0px_44px] gap-1.5';
  const show = w => (w === '' || w == null ? '' : String(u.wIn(w)));
  return (
    <div>
      <div className={cols + ' t-micro font-medium mb-1.5 text-center'}><span>#</span><span>Last</span><span>{u.w}</span><span>Reps</span><span className="max-[359px]:hidden">RPE</span><span>Done</span></div>
      {ex.sets.map((s, i) => {
        const p = prev && prev.sets[i];
        return (
          <div key={s.id || i} className={cols + ' items-center mb-1.5 rounded-xl transition-colors ' + (s.done ? 'bg-zinc-900' : '')}>
            <span className="text-center font-semibold text-sm">{i + 1}</span>
            <button className="text-xs text-zinc-300 text-center leading-tight min-h-[44px] num" disabled={!p} aria-label={p ? `Copy last session: ${show(p.w) || 'bodyweight'} by ${p.r}` : 'No previous set'} onClick={() => onChange(x => { x.sets[i].w = p.w; x.sets[i].r = p.r; })}>{p ? `${show(p.w) || 'BW'}×${p.r}` : '—'}</button>
            <NumField aria={`Set ${i + 1} weight in ${u.w}`} value={show(s.w)} onChange={v => set(i, 'w', u.wOut(v))} placeholder={p ? show(p.w) : ''} />
            <NumField aria={`Set ${i + 1} reps`} value={s.r} onChange={v => set(i, 'r', v)} placeholder={p ? String(p.r ?? '') : ''} />
            <div className="max-[359px]:hidden min-w-0"><NumField aria={`Set ${i + 1} RPE or RIR`} value={s.rpe} onChange={v => set(i, 'rpe', v)} /></div>
            <button aria-label={s.done ? `Uncheck set ${i + 1}` : `Complete set ${i + 1}`} aria-pressed={!!s.done} className={'check h-11 ' + (s.done ? 'on' : '')} onClick={() => onCheck(i, p)}><Icon name="Check" /></button>
          </div>
        );
      })}
      <div className="flex gap-2 mt-2">
        <button className="btn btn-sm flex-1" onClick={() => onChange(x => { const l = x.sets[x.sets.length - 1] || {}; x.sets.push({ id: uid(), w: l.w ?? '', r: l.r ?? '', rpe: '', done: false }); })}><Icon name="Plus" size={16} />Set</button>
        <button className="btn btn-sm flex-1" disabled={!ex.sets.length} onClick={() => onChange(x => { x.sets.pop(); })}><Icon name="Minus" size={16} />Set</button>
      </div>
    </div>
  );
}

// True while the on-screen keyboard is likely open (a text field is focused or the visual viewport shrank).
function useKeyboardOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const vv = window.visualViewport;
    const typing = () => { const el = document.activeElement; return !!el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !['checkbox', 'radio', 'button', 'file', 'range'].includes(el.type))); };
    const check = () => setOpen(typing() || (vv ? vv.height < window.innerHeight * 0.75 : false));
    const later = () => setTimeout(check, 50);
    document.addEventListener('focusin', check); document.addEventListener('focusout', later);
    vv && vv.addEventListener('resize', check);
    return () => { document.removeEventListener('focusin', check); document.removeEventListener('focusout', later); vv && vv.removeEventListener('resize', check); };
  }, []);
  return open;
}

// Sticky bar above the tab bar with the timer and Finish. Hidden while typing so the keyboard can't push it over inputs.
function FinishBar({ since, onFinish }) {
  const kb = useKeyboardOpen();
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--finish-bar', kb ? '0px' : '76px');
    root.style.scrollPaddingBottom = kb ? '' : 'calc(160px + env(safe-area-inset-bottom))';
    return () => { root.style.removeProperty('--finish-bar'); root.style.scrollPaddingBottom = ''; };
  }, [kb]);
  if (kb) return null;
  // Portaled to <body>: the animated .screen ancestors would otherwise become the containing block for position:fixed.
  return createPortal(
    <div className="fixed inset-x-0 z-40 px-3 lg:pl-64 fade" style={{ bottom: 'calc(66px + env(safe-area-inset-bottom))' }}>
      <div className="max-w-xl mx-auto flex items-center gap-3 rounded-2xl border border-zinc-800 bg-zinc-950/95 backdrop-blur pl-4 pr-2 py-2 shadow-2xl">
        <div className="flex-1 min-w-0"><div className="t-micro">Workout time</div><Elapsed since={since} className="font-mono font-semibold text-xl leading-tight" /></div>
        <button className="btn btn-p !min-h-[52px] !px-6 text-[16px]" onClick={onFinish}><Icon name="Flag" size={18} />Finish</button>
      </div>
    </div>,
    document.body
  );
}

// "..." menu for the workout in progress. End workout discards it after confirmation.
function WorkoutMenu({ onDiscard }) {
  const [open, setOpen] = useState(false), ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const away = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const esc = e => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <IconBtn icon="Ellipsis" label="Workout options" onClick={() => setOpen(o => !o)} />
      {open && <div role="menu" className="absolute right-0 top-full mt-1 z-50 min-w-[200px] rounded-2xl border border-zinc-800 bg-zinc-950 p-1.5 shadow-2xl fade">
        <button role="menuitem" className="w-full text-left min-h-[48px] px-3 rounded-xl text-red-300 font-medium flex items-center gap-2 hover:bg-zinc-900" onClick={() => { setOpen(false); if (confirm('Discard this workout?')) onDiscard(); }}><Icon name="Trash2" size={18} />End workout</button>
      </div>}
    </div>
  );
}

function ActiveWorkout({ S, update, onFinished, u }) {
  const a = S.active, [pick, setPick] = useState(false), [mins, setMins] = useState('');
  useEffect(() => { // keep the screen awake while training, where supported
    let lock = null, gone = false;
    const req = () => { if (navigator.wakeLock && document.visibilityState === 'visible') navigator.wakeLock.request('screen').then(l => { if (gone) l.release(); else lock = l; }).catch(() => {}); };
    req(); document.addEventListener('visibilitychange', req);
    return () => { gone = true; document.removeEventListener('visibilitychange', req); lock && lock.release().catch(() => {}); };
  }, []);
  const backdated = a.date !== today();
  const finish = () => {
    const exercises = a.exercises.map(e => ({ ...e, sets: e.sets.filter(s => s.done && pos(s.r) > 0) })).filter(e => e.sets.length);
    if (!exercises.length) { alert('Check off at least one set with reps before finishing, or discard the workout.'); return; }
    const open = a.exercises.reduce((n, e) => n + e.sets.filter(s => !s.done).length, 0);
    if (open && !confirm(`${open} unchecked set(s) will not be saved. Finish anyway?`)) return;
    const elapsed = Math.max(1, Math.round((Date.now() - a.startedAt) / 60000));
    const durationMin = pos(mins) || (backdated || elapsed > 240 ? 60 : elapsed);
    const w = { ...a, exercises, durationMin, calories: metCal(5, bodyWeight(S, a.date), durationMin) };
    w.prs = findPRs(w, S.workouts.filter(x => x.date <= w.date), u);
    w.rankUps = rankUps(S, w);
    update(s => { s.workouts.push(w); s.active = null; s.restEnd = 0; });
    onFinished(w);
  };
  const check = (ei, i, p) => {
    unlockAudio();
    update(s => {
      const ex = s.active.exercises[ei], st = ex.sets[i];
      if (st.done) { st.done = false; s.restEnd = 0; return; }
      if (st.w === '' && p) st.w = p.w;
      if (st.r === '' && p) st.r = p.r;
      if (!pos(st.r)) return;
      st.done = true;
      const rest = pos(ex.rest) || pos(s.settings.rest) || 90;
      s.restEnd = Date.now() + rest * 1000; s.restTotal = rest;
    });
  };
  return (
    <>
      <section className="card flex items-center justify-between gap-3">
        <div className="min-w-0"><div className="t-h2 truncate">{a.name}</div><div className="t-cap">Logging to {nice(a.date)}</div></div>
        <Elapsed since={a.startedAt} />
      </section>
      {a.exercises.map((ex, ei) => {
        const hist = exHistory(S.workouts.filter(w => w.date <= a.date), ex.exId), prev = hist[hist.length - 1];
        const best = Math.max(0, ...hist.map(h => h.best1));
        return (
          <Card key={ex.key || ei} title={ex.name} right={<IconBtn icon="Trash2" label={`Remove ${ex.name}`} className="!text-red-300" onClick={() => confirm(`Remove ${ex.name}?`) && update(s => { s.active.exercises.splice(ei, 1); })} />}>
            <div className="-mt-2 mb-2"><RankLine S={S} exId={ex.exId} name={ex.name} muscle={ex.muscle} u={u} /></div>
            {ex.note && <p className="text-sm text-zinc-300 mb-1">{ex.note}</p>}
            <p className="t-micro mb-3">{ex.muscle}{ex.target ? ` · target ${ex.target} reps` : ''}{prev ? ` · last ${short(prev.date)} · best e1RM ${u.fw(best)} ${u.w}` : ' · no history yet'}</p>
            <SetTable ex={ex} prev={prev} u={u} onChange={fn => update(s => { fn(s.active.exercises[ei]); })} onCheck={(i, p) => check(ei, i, p)} />
          </Card>
        );
      })}
      {!a.exercises.length && <Empty icon="Dumbbell" title="Empty workout">Add your first exercise to begin.</Empty>}
      <button className="btn w-full mb-4" onClick={() => setPick(true)}><Icon name="Plus" />Add exercise</button>
      <p className="t-micro mb-4 px-1">Tap “Last” to copy last session’s set. Checking an empty set uses last session’s numbers.</p>
      <NumField label="Duration in minutes (blank uses the timer)" value={mins} onChange={setMins} placeholder={backdated ? '60' : 'Auto'} className="mb-3" />
      {/* Room so the sticky bar (and rest timer) never cover the last set or the duration field. */}
      <div aria-hidden="true" className="h-28" />
      <FinishBar since={a.startedAt} onFinish={finish} />
      {pick && <ExercisePicker S={S} update={update} onClose={() => setPick(false)} onPick={e => { update(s => { s.active.exercises.push({ key: uid(), exId: e.id, name: e.name, muscle: e.muscle, sets: [1, 2, 3].map(() => ({ id: uid(), w: '', r: '', rpe: '', done: false })) }); }); setPick(false); }} />}
    </>
  );
}

function WorkoutEditor({ S, update, workout, onClose, u }) {
  const [w, setW] = useState(() => clone(workout));
  const change = fn => setW(p => { const n = clone(p); fn(n); return n; });
  const save = () => { update(s => { const i = s.workouts.findIndex(x => x.id === w.id); if (i >= 0) { s.workouts[i] = w; w.prs = findPRs(w, chrono(s.workouts.filter(x => x.id !== w.id && x.date <= w.date)), u); } }); toast('Workout updated'); onClose(); };
  return (
    <Modal title="Edit workout" onClose={onClose} footer={<><button className="btn btn-d" onClick={() => { if (confirm('Delete this workout?')) { update(s => { s.workouts = s.workouts.filter(x => x.id !== w.id); }); onClose(); } }}>Delete</button><button className="btn btn-p flex-1" onClick={save}>Save changes</button></>}>
      <div className="grid grid-cols-2 gap-3 mb-4">
        <Field label="Name" value={w.name} onChange={v => change(n => { n.name = v; })} />
        <Field label="Date" type="date" value={w.date} onChange={v => validDate(v) && change(n => { n.date = v; })} />
        <NumField label="Minutes" value={w.durationMin} onChange={v => change(n => { n.durationMin = v; })} />
        <NumField label="Calories" value={w.calories} onChange={v => change(n => { n.calories = v; })} />
      </div>
      {w.exercises.map((ex, ei) => <div key={ei} className="well mb-3"><div className="font-semibold mb-2">{ex.name}</div><SetTable ex={ex} u={u} onChange={fn => change(n => { fn(n.exercises[ei]); })} onCheck={i => change(n => { const s = n.exercises[ei].sets[i]; s.done = !s.done; })} /></div>)}
    </Modal>
  );
}

function CardioForm({ S, update, date, u }) {
  const blank = { modality: 'Incline Treadmill Walk', minutes: '', distance: '', hr: '', calories: '' };
  const [f, setF] = useState(blank), [editId, setEdit] = useState(null);
  const set = (k, v) => setF(p => ({ ...p, [k]: v }));
  const est = metCal(MODALITIES[f.modality] || 5, bodyWeight(S, date), f.minutes);
  const save = () => {
    if (!pos(f.minutes)) return;
    const manual = f.calories !== '';
    update(s => {
      const rec = { ...f, id: editId || uid(), date, calories: manual ? pos(f.calories) : est, manual };
      const i = s.cardio.findIndex(c => c.id === editId); if (i >= 0) s.cardio[i] = rec; else s.cardio.push(rec);
    });
    toast(editId ? 'Session updated' : 'Cardio logged');
    setF(blank); setEdit(null);
  };
  const list = S.cardio.filter(c => c.date === date);
  return (
    <>
      <Card title={editId ? 'Edit cardio' : 'Log cardio'} sub={nice(date)}>
        <Select label="Type" value={f.modality} onChange={v => set('modality', v)} options={Object.keys(MODALITIES)} className="mb-3" />
        <div className="grid grid-cols-2 gap-3">
          <NumField label="Minutes" value={f.minutes} onChange={v => set('minutes', v)} />
          <NumField label={`Distance (${u.dist})`} value={u.dIn(f.distance)} onChange={v => set('distance', u.dOut(v))} placeholder="Optional" />
          <NumField label="Avg heart rate" value={f.hr} onChange={v => set('hr', v)} placeholder="Optional" />
          <NumField label="Calories" value={f.calories} onChange={v => set('calories', v)} placeholder={est ? `Auto ${est}` : 'Auto'} />
        </div>
        <div className="flex gap-2 mt-4">
          {editId && <button className="btn" onClick={() => { setF(blank); setEdit(null); }}>Cancel</button>}
          <button className="btn btn-p flex-1" disabled={!pos(f.minutes)} onClick={save}>{editId ? 'Save' : 'Log session'} {pos(f.minutes) ? `· ${f.calories === '' ? est : pos(f.calories)} kcal` : ''}</button>
        </div>
      </Card>
      <Card title="Sessions this day">
        {!list.length && <Empty icon="HeartPulse">No cardio logged on {nice(date).toLowerCase() === 'today' ? 'today' : nice(date)}.</Empty>}
        <div className="divide">
          {list.map(c => (
            <div key={c.id} className="flex items-center gap-1 py-2">
              <div className="min-w-0 flex-1"><div className="font-semibold truncate">{c.modality}</div><div className="t-cap">{c.minutes} min{c.distance ? ` · ${u.fd(c.distance)} ${u.dist}` : ''}{c.hr ? ` · ${c.hr} bpm` : ''} · {c.calories} kcal</div></div>
              <IconBtn icon="Pencil" label={`Edit ${c.modality}`} onClick={() => { setEdit(c.id); setF({ modality: c.modality, minutes: c.minutes ?? '', distance: c.distance ?? '', hr: c.hr ?? '', calories: c.manual ? c.calories : '' }); window.scrollTo({ top: 0, behavior: 'smooth' }); }} />
              <IconBtn icon="Trash2" label={`Delete ${c.modality}`} className="!text-red-300" onClick={() => confirm('Delete this session?') && update(s => { s.cardio = s.cardio.filter(x => x.id !== c.id); })} />
            </div>
          ))}
        </div>
      </Card>
    </>
  );
}

/* ---------- AI coach ---------- */
export function GoalsFields({ S, update }) {
  const p = S.profile;
  const set = (k, v) => update(s => { s.profile[k] = v; });
  return (
    <>
      <Area label="Goals" value={p.goals} onChange={v => set('goals', v)} placeholder="Build chest and back, lose some fat, run a 5K" className="mb-3" />
      <Area label="Injuries, conditions, limits" value={p.conditions} onChange={v => set('conditions', v)} placeholder="Sore left shoulder, no overhead pressing" className="mb-3" />
      <div className="grid grid-cols-2 gap-3">
        <Select label="Experience" value={p.experience} onChange={v => set('experience', v)} options={['Beginner', 'Intermediate', 'Advanced']} />
        <Select label="Equipment" value={p.equipment} onChange={v => set('equipment', v)} options={['Full gym', 'Dumbbells only', 'Home basics', 'Bodyweight only']} />
        <NumField label="Days per week" value={p.days} onChange={v => set('days', v)} />
        <NumField label="Minutes per session" value={p.minutes} onChange={v => set('minutes', v)} />
      </div>
    </>
  );
}
let coachBusy = false;
function Coach({ S, update, draft, setDraft, onStart, goSettings, online }) {
  const [busy, setBusy] = useState(coachBusy), [error, setError] = useState(''), [listening, setListening] = useState(false);
  const rec = useRef(null), endRef = useRef(null);
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
  const chat = S.chat;
  useEffect(() => () => { try { rec.current && rec.current.abort(); window.speechSynthesis && speechSynthesis.cancel(); } catch (e) { /* ignore */ } }, []);
  useEffect(() => { if (chat.length) endRef.current && endRef.current.scrollIntoView({ block: 'nearest' }); }, [chat.length, busy]);

  const ask = async history => {
    coachBusy = true; setBusy(true); setError('');
    try {
      let turns = history.slice(-12); while (turns.length && turns[0].role !== 'user') turns = turns.slice(1);
      const out = await geminiCall(S.settings, { system: COACH_RULES + '\n\nATHLETE DATA:\n' + coachContext(S), schema: COACH_SCHEMA,
        contents: turns.map(m => ({ role: m.role === 'ai' ? 'model' : 'user', parts: [{ text: m.role === 'ai' ? JSON.stringify({ reply: m.text, routines: m.routines || [] }) : m.text }] })) });
      const routines = arr(out.routines).map(r => ({ name: String(r.name || 'Routine'), exercises: arr(r.exercises) })).filter(r => r.exercises.length);
      const text = String(out.reply || (routines.length ? 'Here is your plan.' : 'I have no answer for that. Try rephrasing.'));
      update(s => { if (!s.chat.some(m => m.id === history[history.length - 1].id)) return; s.chat.push({ id: uid(), role: 'ai', text, routines, added: [] }); s.chat = s.chat.slice(-40); });
      if (S.profile.speak && window.speechSynthesis) { speechSynthesis.cancel(); speechSynthesis.speak(new SpeechSynthesisUtterance(text)); }
    } catch (e) { setError(e.message || 'The coach could not answer.'); }
    finally { coachBusy = false; setBusy(false); }
  };
  const send = text => {
    const t = (text ?? draft).trim(); if (!t || coachBusy) return;
    if (!S.settings.apiKey) { setError('Add your Gemini API key first.'); return; }
    try { if (S.profile.speak && window.speechSynthesis) speechSynthesis.speak(new SpeechSynthesisUtterance('')); } catch (e) { /* unlock audio on iOS */ }
    const msg = { id: uid(), role: 'user', text: t };
    update(s => { s.chat.push(msg); }); setDraft(''); ask([...chat, msg]);
  };
  const talk = () => {
    if (listening) { try { rec.current.stop(); } catch (e) { /* ignore */ } return; }
    try {
      const r = new Speech(), base = draft ? draft + ' ' : '';
      r.lang = navigator.language || 'en-US'; r.interimResults = true;
      r.onresult = e => setDraft(base + Array.from(e.results).map(x => x[0].transcript).join(''));
      r.onerror = () => setError('Voice input is unavailable here. Use the microphone key on your keyboard.');
      r.onend = () => setListening(false);
      rec.current = r; r.start(); setListening(true); setError('');
    } catch (e) { setListening(false); setError('Voice input is unavailable here. Use the microphone key on your keyboard.'); }
  };
  const save = (m, i, startNow) => {
    if (startNow && S.active) { setError('Finish or discard your current workout first.'); return; }
    if (startNow) { const tmp = clone(S); const made = addRoutine(tmp, m.routines[i]); update(s => { s.customExercises = tmp.customExercises; }); onStart(made); return; }
    update(s => { const msg = s.chat.find(x => x.id === m.id); if (!msg || msg.added.includes(i)) return; addRoutine(s, m.routines[i]); msg.added.push(i); });
    toast('Routine saved');
  };
  const waiting = !busy && chat.length && chat[chat.length - 1].role === 'user';
  return (
    <>
      <Section id="coach-goals" icon="Target" title="My goals & conditions" summary={S.profile.goals || 'Tell the coach what you’re working toward'} defaultOpen={!S.profile.goals}>
        <GoalsFields S={S} update={update} />
      </Section>
      {!S.settings.apiKey && <Banner kind="info" icon="KeyRound" action={<button className="btn btn-p btn-sm" onClick={goSettings}>Add key in Settings</button>}>The AI coach uses your own Google Gemini API key.</Banner>}
      {!online && <Banner icon="WifiOff">You’re offline. The coach needs a connection.</Banner>}
      <Card title="Coach" right={chat.length > 0 && <button className="btn btn-d btn-sm" onClick={() => confirm('Clear this chat?') && update(s => { s.chat = []; })}>Clear</button>}>
        {!chat.length && <Empty icon="Bot" title="Ask your coach">Tell me what you want to train. I can see your goals, ranks, history and body analysis.</Empty>}
        {chat.map(m => (
          <div key={m.id} className={'mb-4 ' + (m.role === 'user' ? 'flex justify-end' : '')}>
            <div className={m.role === 'user' ? 'bg-zinc-800 rounded-2xl rounded-br-md px-4 py-2.5 max-w-[85%] text-[15px] whitespace-pre-wrap break-words' : 'text-[15px] text-zinc-200 whitespace-pre-wrap break-words'}>{m.text}</div>
            {m.role === 'ai' && (m.routines || []).map((r, i) => (
              <div key={i} className="well mt-3">
                <div className="font-semibold mb-1">{r.name}</div>
                {r.exercises.map((x, j) => <div key={j} className="t-cap py-0.5"><span className="text-zinc-100">{x.name}</span> · {x.sets} × {x.reps}{x.note ? <div className="text-zinc-400">{x.note}</div> : null}</div>)}
                <div className="grid grid-cols-2 gap-2 mt-3"><button className="btn btn-sm" disabled={m.added.includes(i)} onClick={() => save(m, i, false)}>{m.added.includes(i) ? 'Saved' : 'Save routine'}</button><button className="btn btn-p btn-sm" onClick={() => save(m, i, true)}>Start now</button></div>
              </div>
            ))}
          </div>
        ))}
        {busy && <p className="t-cap flex items-center gap-2 mb-3"><Icon name="LoaderCircle" size={16} className="spin" />Thinking…</p>}
        {error && <p role="alert" className="text-sm text-red-300 mb-3">{error}</p>}
        {waiting ? <button className="btn w-full mb-3" onClick={() => ask(chat)}>Retry last message</button> : null}
        <div ref={endRef} />
        <div className="flex gap-2 overflow-x-auto pb-3 no-scrollbar -mx-1 px-1">{['Build my weekly plan', 'Quick 30-minute workout', 'Target my weakest rank', 'Work around my injury'].map(q => <button key={q} className="chip shrink-0" disabled={busy} onClick={() => send(q)}>{q}</button>)}</div>
        <textarea className="inp mb-2" aria-label="Message the coach" placeholder="Message your coach" value={draft} onChange={e => setDraft(e.target.value)} />
        <div className="flex gap-2">
          {Speech && <button className={'btn ' + (listening ? 'btn-p' : '')} aria-label={listening ? 'Stop listening' : 'Speak'} onClick={talk}><Icon name="Mic" size={18} /><span className="max-[359px]:hidden">{listening ? 'Listening' : 'Speak'}</span></button>}
          <button className="btn btn-p flex-1" disabled={busy || !draft.trim()} onClick={() => send()}><Icon name="Send" size={18} />Send</button>
        </div>
        <Toggle checked={S.profile.speak} onChange={v => update(s => { s.profile.speak = v; })} className="mt-1">Read replies aloud</Toggle>
        <p className="t-micro">Messages, goals, conditions and training data go to Google’s Gemini API. On a free key Google may use them and human reviewers may read them. AI suggestions are not medical advice.</p>
      </Card>
    </>
  );
}

export default function Train({ S, update, date, intent, clearIntent, goSettings, u, online }) {
  const [mode, setMode] = useState(intent && intent.startsWith('coach') ? 'coach' : intent === 'cardio' ? 'cardio' : 'strength');
  const [menu, setMenu] = useState(''), [draft, setDraft] = useState(intent === 'coach-body' ? 'Use my latest body analysis, ranks and history to build a routine that fits my goals.' : '');
  const [editR, setEditR] = useState(null), [editW, setEditW] = useState(null), [summary, setSummary] = useState(null), [limit, setLimit] = useState(8);
  // The workout in progress is a sub-screen of Strength: back minimizes it (it keeps running) to the routine list.
  const [showActive, setShowActive] = useState(true);
  const start = r => { startWorkout(update, r, date); setShowActive(true); window.scrollTo(0, 0); };
  const live = S.active && showActive && mode === 'strength';
  const history = chrono(S.workouts).reverse();
  useEffect(() => { if (intent) clearIntent(); }, [intent]);
  return (
    <>
      <Seg label="Training section" value={mode} onChange={setMode} options={[['strength', 'Strength'], ['cardio', 'Cardio'], ['coach', 'AI Coach']]} className="mb-5" />
      {mode !== 'strength' && <BackBar key={'b' + mode} title={mode === 'coach' ? 'AI Coach' : 'Cardio'} onBack={() => setMode('strength')} className="-mt-3 mb-1" />}
      {live && <BackBar key="b-live" title="Workout in progress" onBack={() => { setShowActive(false); window.scrollTo(0, 0); }} right={<WorkoutMenu onDiscard={() => update(s => { s.active = null; s.restEnd = 0; })} />} className="-mt-3 mb-1" />}
      <div key={mode} className="screen">
        {mode === 'coach' ? <Coach S={S} update={update} draft={draft} setDraft={setDraft} goSettings={goSettings} online={online} onStart={r => { start(r); setMode('strength'); }} />
          : mode === 'cardio' ? <CardioForm key={date} S={S} update={update} date={date} u={u} />
            : live ? <ActiveWorkout S={S} update={update} onFinished={setSummary} u={u} /> : (
              <>
                {S.active && <button className="w-full well flex items-center gap-3 text-left mb-4" onClick={() => setShowActive(true)}>
                  <span className="w-11 h-11 rounded-xl bg-white text-black flex items-center justify-center shrink-0"><Icon name="Play" size={18} /></span>
                  <span className="flex-1 min-w-0"><span className="block font-semibold truncate">{S.active.name}</span><span className="t-cap">Workout in progress</span></span>
                  <span className="btn btn-p btn-sm">Resume</span>
                </button>}
                <Card title="Routines" right={<button className="btn btn-sm" onClick={() => setEditR({ id: uid(), name: 'New routine', exercises: [] })}><Icon name="Plus" size={16} />New</button>}>
                  {!S.routines.length && <Empty icon="ClipboardList">No routines. Create one or start an empty workout.</Empty>}
                  <div className="divide">
                    {S.routines.map(r => (
                      <div key={r.id} className="py-3">
                        <div className="flex items-center gap-1">
                          <div className="flex-1 min-w-0"><div className="font-semibold truncate">{r.name}</div><div className="t-cap truncate">{r.exercises.map(x => exInfo(S, x.exId).name).join(', ') || 'No exercises yet'}</div></div>
                          <IconBtn icon="Ellipsis" label={'Options for ' + r.name} onClick={() => setMenu(menu === r.id ? '' : r.id)} />
                          <button className="btn btn-p btn-sm" aria-label={'Start ' + r.name} disabled={!!S.active} onClick={() => start(r)}>Start</button>
                        </div>
                        {menu === r.id && <div className="grid grid-cols-3 gap-2 mt-3 fade">
                          <button className="btn btn-sm" onClick={() => setEditR(r)}>Edit</button>
                          <button className="btn btn-sm" onClick={() => { update(s => { s.routines.push({ ...clone(r), id: uid(), name: r.name + ' (copy)' }); }); setMenu(''); }}>Duplicate</button>
                          <button className="btn btn-d btn-sm" onClick={() => confirm(`Delete routine “${r.name}”?`) && update(s => { s.routines = s.routines.filter(x => x.id !== r.id); })}>Delete</button>
                        </div>}
                      </div>
                    ))}
                  </div>
                  <button className="btn w-full mt-3" disabled={!!S.active} onClick={() => start(null)}>Start empty workout</button>
                </Card>
                <Section id="train-history" icon="History" title="Workout history" summary={history.length ? `${history.length} workout${history.length === 1 ? '' : 's'} · last ${nice(history[0].date)}` : 'No workouts yet'} defaultOpen>
                  {!history.length && <Empty icon="History">Finished workouts appear here.</Empty>}
                  <div className="divide">
                    {history.slice(0, limit).map(w => (
                      <button key={w.id} className="w-full text-left py-3 min-h-[56px]" onClick={() => setEditW(w)}>
                        <div className="flex justify-between gap-2"><b className="truncate">{w.name}</b><span className="t-cap shrink-0">{nice(w.date)}</span></div>
                        <div className="t-cap">{w.durationMin} min · {w.exercises.reduce((n, e) => n + doneSets(e).length, 0)} sets · {u.fw(w.exercises.reduce((n, e) => n + exStats(e).vol, 0))} {u.w} · {w.calories} kcal{w.prs.length ? ` · 🏆 ${w.prs.length} PR` : ''}</div>
                      </button>
                    ))}
                  </div>
                  {history.length > limit && <button className="btn w-full mt-2" onClick={() => setLimit(limit + 20)}>Show more</button>}
                </Section>
              </>
            )}
      </div>
      {editR && <RoutineEditor S={S} update={update} routine={editR} onClose={() => setEditR(null)} />}
      {editW && <WorkoutEditor S={S} update={update} workout={editW} u={u} onClose={() => setEditW(null)} />}
      {summary && <Modal title="Workout saved" onClose={() => setSummary(null)} footer={<button className="btn btn-p flex-1" onClick={() => setSummary(null)}>Done</button>}>
        <div className="grid grid-cols-3 gap-2 mb-4"><Stat label="Minutes" value={summary.durationMin} /><Stat label="Kcal est." value={summary.calories} /><Stat label={`Volume (${u.w})`} value={u.fw(summary.exercises.reduce((n, e) => n + exStats(e).vol, 0))} /></div>
        {summary.rankUps?.length > 0 && <div className="well mb-3"><div className="font-semibold mb-2">Rank up</div>{summary.rankUps.map(r => <div key={r.name} className="flex items-center gap-3 py-1"><Emblem tier={r.tier} size={40} /><div><div className="font-semibold">{TIERS[r.tier][0]}</div><div className="t-cap">{r.name}</div></div></div>)}</div>}
        <div className="well"><div className="font-semibold mb-2">Personal records</div>{summary.prs.length ? summary.prs.map((p, i) => <p key={i} className="text-zinc-100 font-medium py-1">🏆 {p}</p>) : <p className="t-cap">No new records this time. A first session sets your baseline.</p>}</div>
      </Modal>}
    </>
  );
}
