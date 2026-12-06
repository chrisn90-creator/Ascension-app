import React, { useEffect, useState } from 'react';
import { Icon, IconBtn, Card, Section, NumField, Field, Seg, Select, Stat, Empty, ChartBox, line, Toggle, Banner, BackBar, toast } from '../components/ui.jsx';
import { Ranks, Progression } from '../components/ranks.jsx';
import { PhotoInput } from './Food.jsx';
import {
  uid, pos, num, fmt, round, nice, short, today, addDays, lastN, avg, pad, validDate, getDay, dayNutrition, sleepHours, movingAvg, weeklyRate,
  bmiOf, SCAN_SCHEMA, shrinkImage, geminiCall, MICROS,
} from '../lib/core.js';

/* ---------- Body ---------- */
function WeighForm({ S, update, date, u }) {
  const forDate = d => { const w = S.weights.find(x => x.date === d); return { date: d, weight: w?.weight ?? '', bf: w?.bf ?? '', waist: w?.waist ?? '' }; };
  const [f, setF] = useState(() => forDate(date));
  useEffect(() => { setF(forDate(date)); }, [date]);
  const set = (k, v) => setF(p => ({ ...p, [k]: v }));
  const save = () => {
    if (!pos(f.weight) || !validDate(f.date)) return;
    update(s => { s.weights = s.weights.filter(w => w.date !== f.date); s.weights.push({ id: uid(), ...f }); s.weights.sort((a, b) => a.date.localeCompare(b.date)); });
    toast(`Saved ${u.fw(f.weight)} ${u.w} for ${nice(f.date)}`);
  };
  return (
    <Card title="Weigh-in">
      <div className="grid grid-cols-2 gap-3">
        <NumField label={`Weight (${u.w})`} value={u.wIn(f.weight)} onChange={v => set('weight', u.wOut(v))} />
        <Field label="Date" type="date" value={f.date} onChange={v => { if (validDate(v)) setF(forDate(v)); }} />
        <NumField label="Body fat %" value={f.bf} onChange={v => set('bf', v)} placeholder="Optional" />
        <NumField label={`Waist (${u.len})`} value={u.lenIn(f.waist)} onChange={v => set('waist', u.lenOut(v))} placeholder="Optional" />
      </div>
      <button className="btn btn-p w-full mt-4" disabled={!pos(f.weight)} onClick={save}>Save weigh-in</button>
    </Card>
  );
}

function HistoryRow({ w, update, u }) {
  const [edit, setEdit] = useState(null);
  if (edit) return (
    <div className="py-3">
      <div className="text-sm font-semibold mb-2">{nice(w.date)}</div>
      <div className="grid grid-cols-3 gap-2">
        <NumField label={u.w} value={u.wIn(edit.weight)} onChange={v => setEdit(p => ({ ...p, weight: u.wOut(v) }))} />
        <NumField label="BF %" value={edit.bf ?? ''} onChange={v => setEdit(p => ({ ...p, bf: v }))} />
        <NumField label={`Waist ${u.len}`} value={u.lenIn(edit.waist)} onChange={v => setEdit(p => ({ ...p, waist: u.lenOut(v) }))} />
      </div>
      <div className="flex gap-2 mt-3"><button className="btn flex-1" onClick={() => setEdit(null)}>Cancel</button><button className="btn btn-p flex-1" disabled={!pos(edit.weight)} onClick={() => { update(s => { const i = s.weights.findIndex(x => x.date === w.date); if (i >= 0) s.weights[i] = edit; }); setEdit(null); }}>Save</button></div>
    </div>
  );
  return (
    <div className="flex items-center gap-1">
      <div className="flex-1 min-w-0 py-2"><b className="num">{u.fw(w.weight)} {u.w}</b><div className="t-cap">{nice(w.date)}{w.bf ? ` · ${w.bf}% BF` : ''}{w.waist ? ` · ${u.flen(w.waist)} ${u.len} waist` : ''}</div></div>
      <IconBtn icon="Pencil" label={`Edit weigh-in for ${nice(w.date)}`} onClick={() => setEdit({ ...w })} />
      <IconBtn icon="Trash2" label={`Delete weigh-in for ${nice(w.date)}`} className="!text-red-300" onClick={() => confirm('Delete this weigh-in?') && update(s => { s.weights = s.weights.filter(x => x.date !== w.date); })} />
    </div>
  );
}

export function HeightFields({ value, onChange, u }) {
  const h = pos(value);
  if (u.metric) return <NumField label="Height (cm)" value={h ? round(h * 2.54, 0) : ''} onChange={v => onChange(v === '' ? '' : num(v) / 2.54)} />;
  return (
    <>
      <NumField label="Height (ft)" value={h ? Math.floor(h / 12) : ''} onChange={v => onChange(pos(v) * 12 + (h % 12) || '')} />
      <NumField label="Height (in)" value={h ? round(h % 12, 1) : ''} onChange={v => onChange(Math.floor(h / 12) * 12 + pos(v) || '')} />
    </>
  );
}

function BodyScan({ S, update, go, goSettings, u, online }) {
  const p = S.profile, last = S.weights[S.weights.length - 1];
  const [photos, setPhotos] = useState([]), [ok, setOk] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const set = (k, v) => update(s => { s.profile[k] = v; });
  const bmi = bmiOf(last?.weight, p.heightIn);
  const adult = pos(p.age) >= 18;
  const addPhoto = async f => { setError(''); try { const data = await shrinkImage(f); setPhotos(x => [...x, data].slice(0, 3)); } catch (e) { setError(e.message); } };
  const analyze = async () => {
    setBusy(true); setError('');
    try {
      const prompt = `These are training progress photos an adult user took of themselves. Give a rough, respectful physique estimate to guide exercise programming. Data: sex ${p.sex || 'not given'}, age ${p.age}, height_in ${p.heightIn || 'unknown'}, weight_lb ${last?.weight || 'unknown'}, goals: ${p.goals || 'not given'}.
Set usable=false with a short issue (and zeros) if there is no clearly visible single person, the person could be under 18, the image has nudity, or it is too unclear. Otherwise give a body fat % range and a BMI range (wide when unsure), confidence (low or medium), a 2-3 sentence neutral summary, up to 4 well developed areas and up to 4 areas to train more. Do not identify the person, rate attractiveness, diagnose, or advise dieting.`;
      const r = await geminiCall(S.settings, { schema: SCAN_SCHEMA, contents: [{ role: 'user', parts: [{ text: prompt }, ...photos.map(data => ({ inlineData: { mimeType: 'image/jpeg', data } }))] }] });
      if (r.usable !== true) throw new Error(String(r.issue || 'Those photos could not be analyzed.'));
      const range = (a, b) => (pos(a) && pos(b) ? `${round(Math.min(a, b), 0)}–${round(Math.max(a, b), 0)}` : '');
      update(s => { s.bodyScans.push({ id: uid(), date: today(), weight: last?.weight || '', bmi, bmiRange: range(r.bmi_low, r.bmi_high), bfRange: range(r.bf_low, r.bf_high), confidence: String(r.confidence || 'low'), summary: String(r.summary || ''), strengths: Array.isArray(r.strengths) ? r.strengths.map(String) : [], focus: Array.isArray(r.focus) ? r.focus.map(String) : [] }); s.bodyScans = s.bodyScans.slice(-30); });
      setPhotos([]); toast('Analysis saved');
    } catch (e) { setError(e.message || 'Analysis failed.'); }
    finally { setBusy(false); }
  };
  const scan = S.bodyScans[S.bodyScans.length - 1];
  return (
    <Section id="body-scan" icon="Sparkles" title="AI body analysis" summary={scan ? `Latest ${nice(scan.date)} · body fat ${scan.bfRange || '—'}%` : bmi ? `BMI ${bmi}` : 'Optional photo estimate'}>
      <div className="grid grid-cols-3 gap-2 mb-2"><HeightFields value={p.heightIn} onChange={v => set('heightIn', v)} u={u} /><NumField label="Age" value={p.age} onChange={v => set('age', v)} /></div>
      <p className="t-micro mb-4">{bmi ? `BMI ${bmi}, calculated from your height and latest weigh-in. It does not separate muscle from fat.` : 'Enter height and log a weigh-in for a calculated BMI. A photo alone is only a rough guess.'}</p>
      {scan && <div className="well mb-4">
        <div className="flex justify-between t-micro mb-2"><span>Latest · {nice(scan.date)}</span><span>{scan.confidence} confidence</span></div>
        <div className="grid grid-cols-2 gap-2 mb-2">
          <div><div className="text-xl font-semibold">{scan.bfRange ? scan.bfRange + '%' : '—'}</div><div className="t-micro">Body fat, photo guess</div></div>
          <div><div className="text-xl font-semibold">{scan.bmi || scan.bmiRange || '—'}</div><div className="t-micro">{scan.bmi ? 'BMI, calculated' : 'BMI, photo guess'}</div></div>
        </div>
        <p className="text-sm text-zinc-300">{scan.summary}</p>
        {scan.strengths.length > 0 && <p className="t-cap mt-2"><b className="text-zinc-200">Strong:</b> {scan.strengths.join(', ')}</p>}
        {scan.focus.length > 0 && <p className="t-cap"><b className="text-zinc-200">Focus:</b> {scan.focus.join(', ')}</p>}
        <Toggle checked={p.shareScan} onChange={v => set('shareScan', v)}>Let the coach use this</Toggle>
        <div className="flex gap-2"><button className="btn btn-p flex-1" onClick={() => { set('shareScan', true); go('train', 'coach-body'); }}>Plan with coach</button>
          <button className="btn btn-d" onClick={() => confirm('Delete this analysis?') && update(s => { s.bodyScans = s.bodyScans.filter(x => x.id !== scan.id); })}>Delete</button></div>
        {S.bodyScans.length > 1 && <div className="mt-3 t-micro">{S.bodyScans.slice(0, -1).reverse().slice(0, 5).map(x => <div key={x.id}>{short(x.date)}: body fat {x.bfRange || '—'}%{x.bmi ? `, BMI ${x.bmi}` : ''}</div>)}</div>}
      </div>}
      {!S.settings.apiKey ? <button className="btn w-full" onClick={goSettings}><Icon name="KeyRound" size={18} />Add Gemini key to analyze photos</button>
        : !adult ? <p className="t-cap">Photo analysis is for adults. Enter your age (18 or over) to use it.</p>
          : !online ? <p className="t-cap">You’re offline. Photo analysis needs a connection.</p> : <>
            <label className="flex items-start gap-3 py-2 text-sm text-zinc-300 cursor-pointer"><input type="checkbox" className="w-6 h-6 shrink-0 accent-white" checked={ok} onChange={e => setOk(e.target.checked)} /><span>These are photos of me, clothed (for example shorts or a sports bra). I understand they are sent to Google, and on a free API key may be used by Google and seen by human reviewers.</span></label>
            {ok && <>
              <div className="grid grid-cols-2 gap-2 my-2"><PhotoInput label="Take photo" capture onFile={addPhoto} /><PhotoInput label="Upload" onFile={addPhoto} /></div>
              {photos.length > 0 && <div className="flex gap-2 mb-2">{photos.map((d, i) => <button key={i} aria-label={`Remove photo ${i + 1}`} className="relative" onClick={() => setPhotos(photos.filter((_, j) => j !== i))}><img alt="" src={'data:image/jpeg;base64,' + d} className="w-20 h-24 object-cover rounded-xl" /><span className="absolute top-1 right-1 bg-black rounded-full p-0.5"><Icon name="X" size={14} /></span></button>)}</div>}
              <button className="btn btn-p w-full" disabled={busy || !photos.length} onClick={analyze}>{busy ? 'Analyzing…' : `Analyze ${photos.length || ''} photo${photos.length === 1 ? '' : 's'}`}</button>
              <p className="t-micro mt-2">Up to 3 (front, side, back). Photos are not saved in this app. This is a rough visual estimate, not a medical assessment.</p>
            </>}
          </>}
      {error && <p role="alert" className="text-sm text-red-300 mt-2">{error}</p>}
    </Section>
  );
}

function Body({ S, update, date, go, goSettings, u, online }) {
  const [range, setRange] = useState('30'), [overlay, setOverlay] = useState(''), [limit, setLimit] = useState(14);
  const W = S.weights, first = W[0], last = W[W.length - 1];
  const end = today() > (last?.date || '') ? today() : last.date;
  const start = range === 'all' ? first?.date || end : addDays(end, -(Number(range) - 1));
  const days = []; for (let d = start; d <= end && days.length < 3700; d = addDays(d, 1)) days.push(d);
  const byDate = new Map(W.map(w => [w.date, num(w.weight)]));
  const metric = {
    calories: ['Calories (7-day avg)', d => { const day = getDay(S, d); return day.food.length || Object.keys(day.supps).length ? dayNutrition(S, d).total.calories || null : null; }],
    steps: ['Steps (7-day avg)', d => pos(getDay(S, d).steps) || null],
    sleep: ['Sleep hrs (7-day avg)', d => sleepHours(getDay(S, d).sleep)],
  }[overlay];
  const cw = v => (v == null ? null : round(u.toW(v), 2));
  const datasets = [
    line(`Scale weight (${u.w})`, days.map(d => (byDate.has(d) ? cw(byDate.get(d)) : null)), '#a1a1aa', { showLine: false }),
    line('7-day average', days.map(d => (byDate.size && d >= (first?.date || d) ? cw(movingAvg(W, d)) : null)), '#fafafa', { pointRadius: 0, borderWidth: 3 }),
  ];
  if (metric) datasets.push(line(metric[0], days.map(d => { const v = avg(lastN(d, 7).map(metric[1]).filter(x => x != null)); return v == null ? null : round(v, 1); }), '#38bdf8', { pointRadius: 0, yAxisID: 'y1', borderDash: [5, 4] }));
  const rate = weeklyRate(W), sign = v => (v > 0 ? '+' : '') + fmt(round(u.toW(v), 2));
  return (
    <>
      <WeighForm S={S} update={update} date={date} u={u} />
      <Card title="Weight trend">
        {W.length > 0 && <div className="grid grid-cols-2 gap-2 mb-4">
          <Stat label="Current" value={`${u.fw(last.weight)} ${u.w}`} sub={short(last.date)} />
          <Stat label="7-day average" value={`${fmt(round(u.toW(movingAvg(W, last.date)), 1))} ${u.w}`} />
          <Stat label="Weekly rate" value={rate == null ? '—' : `${sign(rate)} ${u.w}`} sub={rate == null ? 'needs 5+ days of data' : 'last 28 days'} />
          <Stat label="Total change" value={`${sign(num(last.weight) - num(first.weight))} ${u.w}`} sub={`since ${short(first.date)}`} />
        </div>}
        <Seg label="Range" value={range} onChange={setRange} options={[['7', '7D'], ['30', '30D'], ['90', '90D'], ['all', 'All']]} className="mb-3" />
        <ChartBox height={240} empty="Log a weigh-in to start your trend." data={{ labels: days.map(short), datasets: W.length ? datasets : [] }} options={metric ? { scales: { y1: { position: 'right', grid: { display: false }, ticks: { color: '#38bdf8' } } } } : {}} />
        {W.length > 0 && <Select label="Compare with" value={overlay} onChange={setOverlay} options={[['', 'Nothing'], ['calories', 'Calories'], ['steps', 'Steps'], ['sleep', 'Sleep']]} className="mt-4" />}
      </Card>
      <BodyScan S={S} update={update} go={go} goSettings={goSettings} u={u} online={online} />
      <Section id="body-history" icon="History" title="Weigh-in history" summary={W.length ? `${W.length} entr${W.length === 1 ? 'y' : 'ies'}` : 'No weigh-ins yet'}>
        {!W.length && <Empty icon="Scale">No weigh-ins yet.</Empty>}
        <div className="divide">{[...W].reverse().slice(0, limit).map(w => <HistoryRow key={w.id || w.date} w={w} update={update} u={u} />)}</div>
        {W.length > limit && <button className="btn w-full mt-2" onClick={() => setLimit(limit + 60)}>Show more</button>}
      </Section>
    </>
  );
}

/* ---------- Trends ---------- */
function Trends({ S, date }) {
  const [nut, setNut] = useState('all'), [range, setRange] = useState('14');
  const t = S.settings.targets;
  const weeks = Array.from({ length: 8 }, (_, i) => lastN(addDays(date, -7 * (7 - i)), 7));
  const inWeek = (w, k) => S.cardio.filter(c => w.includes(c.date)).reduce((a, c) => a + pos(c[k]), 0);
  const days = lastN(date, Number(range));
  const labels = days.map(short);
  const wake = days.map(d => { const w = getDay(S, d).sleep.wake; if (!w) return null; const [h, m] = w.split(':').map(Number); return round(h + m / 60, 2); });
  const beds = days.map(d => getDay(S, d).sleep.bed).filter(Boolean).map(b => { const [h, m] = b.split(':').map(Number); return (h * 60 + m + 720) % 1440; });
  const sd = a => { if (a.length < 2) return null; const m = avg(a); return Math.sqrt(avg(a.map(x => (x - m) ** 2))); };
  const wsd = sd(wake.filter(x => x != null).map(x => x * 60)), bsd = sd(beds);
  const logged = d => getDay(S, d).food.length > 0 || Object.keys(getDay(S, d).supps).length > 0;
  const adherence = days.map(d => {
    if (!logged(d)) return null;
    const { total } = dayNutrition(S, d);
    const score = n => { const v = total[n.key] || 0, tg = pos(t[n.key]); if (!tg) return null; if (n.key === 'sodium') return v <= tg ? 100 : (tg / v) * 100; return Math.min(100, (v / tg) * 100); };
    if (nut === 'all') return round(avg(MICROS.map(score).filter(x => x != null)), 0);
    const tg = pos(t[nut]); return tg ? round(((total[nut] || 0) / tg) * 100, 0) : null;
  });
  const kcal = days.map(d => (logged(d) ? Math.round(dayNutrition(S, d).total.calories || 0) : null));
  const clock = v => `${Math.floor(v)}:${pad(Math.round((v % 1) * 60) % 60)}`;
  return (
    <>
      <Seg label="Range" value={range} onChange={setRange} options={[['7', '7D'], ['14', '14D'], ['30', '30D'], ['90', '90D']]} className="mb-2" />
      <p className="t-micro mb-4 px-1">Charts end on {nice(date)}.</p>
      <Card title="Calories">
        <ChartBox type="bar" height={200} empty="Log food to see your calorie trend." data={{ labels, datasets: [{ label: `kcal (target ${fmt(t.calories)})`, data: kcal, backgroundColor: kcal.map(v => (v > pos(t.calories) ? '#f87171' : '#e4e4e7')), borderRadius: 4 }] }} options={{ scales: { y: { beginAtZero: true } } }} />
      </Card>
      <Section id="trend-steps" icon="Footprints" title="Daily steps" defaultOpen>
        <ChartBox type="bar" empty="Log steps on Home." data={{ labels, datasets: [{ label: `Steps (target ${fmt(t.steps)})`, data: days.map(d => pos(getDay(S, d).steps) || null), backgroundColor: '#fbbf24', borderRadius: 4 }] }} options={{ scales: { y: { beginAtZero: true } } }} />
      </Section>
      <Section id="trend-sleep" icon="Moon" title="Sleep" summary={wsd == null ? 'Duration and consistency' : `Wake time varies ±${Math.round(wsd)} min`}>
        <ChartBox type="bar" height={180} empty="Log sleep on Home." data={{ labels, datasets: [{ label: 'Hours', data: days.map(d => { const h = sleepHours(getDay(S, d).sleep); return h == null ? null : round(h, 2); }), backgroundColor: '#a78bfa', borderRadius: 4 }] }} options={{ scales: { y: { beginAtZero: true } } }} />
        <p className="text-sm text-zinc-300 my-4">Typical variation: wake {wsd == null ? '—' : `±${Math.round(wsd)} min`}, bedtime {bsd == null ? '—' : `±${Math.round(bsd)} min`}{wake.some(x => x != null) ? ` · average wake ${clock(avg(wake.filter(x => x != null)))}` : ''}</p>
        <ChartBox height={180} empty="Log wake times to see consistency." data={{ labels, datasets: [line('Wake time (24h, decimal)', wake, '#38bdf8')] }} />
      </Section>
      <Section id="trend-cardio" icon="HeartPulse" title="Weekly cardio" summary="Last 8 weeks">
        <ChartBox type="bar" empty="Log cardio to see weekly totals." data={{ labels: weeks.map(w => short(w[0])), datasets: S.cardio.length ? [{ label: 'Minutes', data: weeks.map(w => inWeek(w, 'minutes')), backgroundColor: '#e4e4e7' }, { label: 'Calories', data: weeks.map(w => inWeek(w, 'calories')), backgroundColor: '#fb7185', yAxisID: 'y1' }] : [] }} options={{ scales: { y: { beginAtZero: true }, y1: { position: 'right', beginAtZero: true, grid: { display: false } } } }} />
      </Section>
      <Section id="trend-micros" icon="Atom" title="Micronutrient adherence">
        <Select aria="Nutrient" value={nut} onChange={setNut} options={[['all', 'Average of all micronutrients'], ...MICROS.map(n => [n.key, n.label])]} className="mb-3" />
        <ChartBox empty="Log food or supplements to see adherence." data={{ labels, datasets: [line('% of target', adherence, '#fafafa')] }} options={{ scales: { y: { beginAtZero: true, suggestedMax: 100 } } }} />
      </Section>
    </>
  );
}

export default function Progress(props) {
  const { view, setView, S, update, u } = props;
  const [sel, setSel] = useState('');
  return (
    <>
      <Seg label="Progress section" value={view} onChange={setView} options={[['body', 'Body'], ['ranks', 'Ranks'], ['trends', 'Trends']]} className="mb-5" />
      {view !== 'body' && <BackBar key={'b' + view} title={view === 'ranks' ? 'Ranks' : 'Trends'} onBack={() => setView('body')} className="-mt-3 mb-1" />}
      <div key={view} className="screen">
        {view === 'body' ? <Body {...props} />
          : view === 'ranks' ? <><Ranks S={S} update={update} u={u} onSelect={id => { setSel('lift:' + id); setTimeout(() => { const el = document.getElementById('chart'); el && el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 30); }} /><div id="chart"><Progression S={S} sel={sel} setSel={setSel} u={u} /></div></>
            : <Trends {...props} />}
      </div>
    </>
  );
}
