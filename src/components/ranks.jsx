import React, { useState } from 'react';
import { Card, Section, Select, Seg, Bar, Empty, ChartBox, line } from './ui.jsx';
import { TIERS, MODALITIES, liftRank, cardioRank, avg, fmt, round, exHistory, short, pos } from '../lib/core.js';

// Rank values are stored in lb and min/mile. Convert for display only.
export const rankVal = (v, r, u) => (r.unit === 'lb e1RM' ? u.toW(v) : r.unit === 'min/mile' ? u.paceOf(v) : v);
export const rankUnit = (r, u) => (r.unit === 'lb e1RM' ? `${u.w} e1RM` : r.unit === 'min/mile' ? u.pace : r.unit);

// Original badge: a hexagon in the tier colour with the level number inside.
export function Emblem({ tier, size = 36 }) {
  const color = tier < 0 ? '#52525b' : TIERS[tier][1];
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" className="shrink-0" role="img" aria-label={tier < 0 ? 'Unranked' : TIERS[tier][0]}>
      <path d="M20 2 36 11V29L20 38 4 29V11Z" fill={color} fillOpacity=".16" stroke={color} strokeWidth="2" strokeLinejoin="round" />
      <text x="20" y="25.5" textAnchor="middle" fontSize="15" fontWeight="700" fill={color}>{tier < 0 ? '–' : tier + 1}</text>
    </svg>
  );
}
export const nextText = (r, u) => {
  if (r.tier >= 7) return 'Top rank reached';
  const target = r.steps[r.tier + 1], gap = Math.abs(rankVal(target, r, u) - rankVal(r.value, r, u));
  return `${fmt(round(gap, r.lower ? 2 : 0))} ${rankUnit(r, u)} ${r.lower ? 'faster' : 'more'} to ${TIERS[r.tier + 1][0]}`;
};
export function RankLine({ S, exId, name, muscle, u }) {
  const r = liftRank(S, exId, name, muscle);
  if (!r) return <p className="t-micro">Unranked: finish a session to place.</p>;
  return <div className="flex items-center gap-2"><Emblem tier={r.tier} size={26} /><span className="t-micro"><b className="text-zinc-100">{r.tier < 0 ? 'Unranked' : TIERS[r.tier][0]}</b> · {nextText(r, u)}</span></div>;
}

export function Ranks({ S, update, onSelect, u }) {
  const lifts = [...new Map(S.workouts.flatMap(w => w.exercises).map(e => [e.exId, e])).values()]
    .map(e => ({ id: e.exId, name: e.name, muscle: e.muscle, r: liftRank(S, e.exId, e.name, e.muscle) })).filter(x => x.r).sort((a, b) => b.r.tier - a.r.tier);
  const cardio = Object.keys(MODALITIES).map(m => ({ name: m, r: cardioRank(S, m) })).filter(x => x.r);
  const strength = lifts.filter(x => !x.r.progressOnly);
  const overall = strength.length ? Math.floor(avg(strength.map(x => x.r.tier + 1))) - 1 : -1;
  const row = (x, key, click) => (
    <button key={key} className="row-btn" onClick={click} disabled={!click} style={{ opacity: 1 }}>
      <Emblem tier={x.r.tier} />
      <div className="flex-1 min-w-0">
        <div className="flex justify-between gap-2"><span className="truncate font-medium">{x.name}</span><span className="text-xs shrink-0 font-medium" style={{ color: x.r.tier < 0 ? '#a1a1aa' : TIERS[x.r.tier][1] }}>{x.r.tier < 0 ? 'Unranked' : TIERS[x.r.tier][0]}</span></div>
        <div className="my-1.5"><Bar height={3} color={TIERS[Math.min(7, x.r.tier + 1)][1]} value={x.r.tier >= 7 ? 1 : x.r.lower ? x.r.steps[x.r.tier + 1] / x.r.value : x.r.value - (x.r.steps[x.r.tier] || 0)} target={x.r.tier >= 7 || x.r.lower ? 1 : x.r.steps[x.r.tier + 1] - (x.r.steps[x.r.tier] || 0)} /></div>
        <div className="t-micro">{fmt(rankVal(x.r.value, x.r, u))} {rankUnit(x.r, u)} · {nextText(x.r, u)}{x.r.progressOnly ? ' · progress rank' : ''}</div>
      </div>
    </button>
  );
  return (
    <>
      <section className="card">
        <div className="flex items-center gap-4">
          <Emblem tier={overall} size={64} />
          <div><div className="t-cap">Overall strength rank</div><div className="t-title">{overall < 0 ? 'Unranked' : TIERS[overall][0]}</div><div className="t-micro">{strength.length} ranked lift{strength.length === 1 ? '' : 's'}</div></div>
        </div>
        <div className="flex justify-between mt-5" aria-hidden="true">{TIERS.map(([n], i) => <div key={n} className="flex flex-col items-center gap-1" style={{ opacity: i <= overall ? 1 : 0.4 }}><Emblem tier={i} size={26} /><span className="text-[10px] text-zinc-400 max-[359px]:hidden">{n.slice(0, 4)}</span></div>)}</div>
      </section>
      <Card title="Lifts">{lifts.length ? <div className="divide">{lifts.map(x => row(x, x.id, () => onSelect(x.id)))}</div> : <Empty icon="Medal" title="No ranks yet">Finish a workout to get your first rank.</Empty>}</Card>
      {cardio.length > 0 && <Card title="Cardio"><div className="divide">{cardio.map(x => row(x, x.name))}</div></Card>}
      <Section id="ranks-info" icon="Info" title="How ranks work">
        <Select label="Rank standards" className="mb-3" value={S.profile.sex} onChange={v => update(s => { s.profile.sex = v; })} options={[['', 'Not set (uses male)'], ['male', 'Male'], ['female', 'Female']]} />
        <p className="t-cap">Lifts compare your best estimated 1RM (sets capped at 12 reps) with your bodyweight on that day. Bodyweight moves use reps. Custom exercises rank on % improvement. Cardio uses longest session, or best pace for runs of 1 mile (1.6 km) or more. Enter dumbbell weight per hand. These thresholds are this app’s own game scale, not an official strength standard. Machines vary a lot between gyms.</p>
      </Section>
    </>
  );
}

export function Progression({ S, sel, setSel, u }) {
  const lifted = [...new Map(S.workouts.flatMap(w => w.exercises).map(e => [e.exId, e.name])).entries()];
  const options = [...lifted.map(([id, n]) => ['lift:' + id, n]), ...Object.keys(MODALITIES).filter(m => S.cardio.some(c => c.modality === m)).map(m => ['cardio:' + m, 'Cardio: ' + m]), ...(S.cardio.length ? [['cardio:*', 'Cardio: all']] : [])];
  const [metric, setMetric] = useState('best1'), [cm, setCm] = useState('minutes');
  const cur = options.some(o => o[0] === sel) ? sel : options[0] && options[0][0];
  if (!cur) return <Card title="Progression"><Empty icon="TrendingUp">Finish a workout or log cardio to see progress charts.</Empty></Card>;
  const isLift = cur.startsWith('lift:'), key = cur.slice(cur.indexOf(':') + 1);
  let labels, data, label;
  if (isLift) {
    const by = {};
    exHistory(S.workouts, key).forEach(h => { const o = by[h.date] || (by[h.date] = { maxW: 0, best1: 0, vol: 0 }); o.maxW = Math.max(o.maxW, h.maxW); o.best1 = Math.max(o.best1, h.best1); o.vol += h.vol; });
    labels = Object.keys(by).sort(); data = labels.map(d => round(u.toW(by[d][metric]), 1));
    label = { maxW: `Max weight (${u.w})`, best1: `Est. 1RM (${u.w}, Epley)`, vol: `Total volume (${u.w})` }[metric];
  } else {
    const by = {};
    S.cardio.filter(c => key === '*' || c.modality === key).forEach(c => { by[c.date] = (by[c.date] || 0) + pos(c[cm]); });
    labels = Object.keys(by).sort(); data = labels.map(d => round(cm === 'distance' ? u.toDist(by[d]) : by[d], 2));
    label = { minutes: 'Minutes', distance: `Distance (${u.dist})`, calories: 'Calories' }[cm];
  }
  return (
    <Card title="Progression">
      <Select aria="Exercise or cardio type" value={cur} onChange={setSel} options={options} className="mb-3" />
      {isLift ? <Seg label="Metric" value={metric} onChange={setMetric} options={[['maxW', 'Max wt'], ['best1', 'e1RM'], ['vol', 'Volume']]} className="mb-3" />
        : <Seg label="Metric" value={cm} onChange={setCm} options={[['minutes', 'Minutes'], ['distance', 'Distance'], ['calories', 'Calories']]} className="mb-3" />}
      <ChartBox data={{ labels: labels.map(short), datasets: [line(label, data, '#fafafa')] }} />
    </Card>
  );
}
