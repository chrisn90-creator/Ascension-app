import React, { useEffect, useState } from 'react';
import { Icon, Section, Bar, Ring, MacroBar, NumField, Field, ChartBox, toast } from '../components/ui.jsx';
import { getDay, ensureDay, dayNutrition, dayBurn, sleepHours, lastN, short, round, pos, num, fmt, OZ, doneSets, exInfo, pad } from '../lib/core.js';
import { startWorkout, nextRoutine } from '../lib/workout.js';

export const MACRO_COLORS = { protein: '#f472b6', carbs: '#38bdf8', fat: '#fbbf24' };

export function Elapsed({ since, className = 'font-mono font-semibold text-xl' }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick(x => x + 1), 1000); return () => clearInterval(t); }, []);
  const s = Math.max(0, Math.floor((Date.now() - since) / 1000));
  return <span className={className + ' num'}>{s >= 3600 ? Math.floor(s / 3600) + ':' : ''}{pad(Math.floor(s / 60) % 60)}:{pad(s % 60)}</span>;
}

function CalorieHero({ S, date }) {
  const { total } = dayNutrition(S, date), burn = dayBurn(S, date), t = S.settings.targets;
  const eaten = Math.round(total.calories || 0), goal = pos(t.calories), left = Math.round(goal - eaten);
  const resting = pos(S.settings.restingCal), net = eaten - burn.total;
  return (
    <section className="card !p-5">
      <div className="flex items-center gap-5 max-[359px]:flex-col">
        <Ring value={eaten} target={goal} size={148} stroke={11} label={`${eaten} of ${goal} calories eaten`}>
          <span className={'text-[34px] font-light leading-none num ' + (left < 0 ? 'text-red-300' : '')}>{Math.abs(left).toLocaleString()}</span>
          <span className="t-micro mt-1">kcal {left < 0 ? 'over' : 'left'}</span>
        </Ring>
        <dl className="flex-1 min-w-0 w-full grid grid-cols-1 max-[359px]:grid-cols-3 gap-3">
          {[['Goal', fmt(goal)], ['Eaten', eaten.toLocaleString()], ['Burned', burn.total.toLocaleString()]].map(([l, v]) => (
            <div key={l} className="flex items-baseline justify-between gap-2 max-[359px]:flex-col max-[359px]:items-center">
              <dt className="t-cap">{l}</dt><dd className="font-semibold num text-[17px]">{v}</dd>
            </div>
          ))}
        </dl>
      </div>
      {resting > 0 && <p className="t-micro text-center mt-3">Energy balance with {resting} resting kcal: {net - resting > 0 ? '+' : ''}{net - resting}</p>}
    </section>
  );
}

function Macros({ S, date }) {
  const { total } = dayNutrition(S, date), t = S.settings.targets;
  return (
    <section className="card">
      <div className="grid grid-cols-3 gap-4 max-[359px]:grid-cols-1">
        {[['protein', 'Protein'], ['carbs', 'Carbs'], ['fat', 'Fat']].map(([k, l]) => <MacroBar key={k} label={l} value={total[k] || 0} target={pos(t[k])} color={MACRO_COLORS[k]} />)}
      </div>
    </section>
  );
}

function WorkoutCard({ S, update, date, go, u }) {
  const a = S.active;
  const done = S.workouts.filter(w => w.date === date);
  const cardio = S.cardio.filter(c => c.date === date);
  const next = nextRoutine(S);
  return (
    <section className="card">
      <div className="flex items-center justify-between mb-3"><h2 className="t-h2">Workout</h2>{cardio.length > 0 && <span className="t-cap">{cardio.reduce((n, c) => n + pos(c.minutes), 0)} min cardio</span>}</div>
      {a ? (
        <button className="w-full well flex items-center gap-3 text-left" onClick={() => go('train')}>
          <span className="w-11 h-11 rounded-xl bg-white text-black flex items-center justify-center shrink-0"><Icon name="Play" size={18} /></span>
          <span className="flex-1 min-w-0"><span className="block font-semibold truncate">{a.name}</span><span className="t-cap">In progress · <Elapsed since={a.startedAt} className="" /></span></span>
          <span className="btn btn-p btn-sm">Resume</span>
        </button>
      ) : done.length ? (
        <>
          {done.map(w => (
            <div key={w.id} className="well flex items-center gap-3 mb-2">
              <span className="w-11 h-11 rounded-xl bg-emerald-500/15 text-emerald-300 flex items-center justify-center shrink-0"><Icon name="Check" size={20} /></span>
              <div className="min-w-0"><div className="font-semibold truncate">{w.name}</div><div className="t-cap">{w.durationMin} min · {w.exercises.reduce((n, e) => n + doneSets(e).length, 0)} sets{w.prs.length ? ` · ${w.prs.length} PR` : ''}</div></div>
            </div>
          ))}
          <button className="btn w-full mt-1" onClick={() => go('train')}>Start another</button>
        </>
      ) : next ? (
        <>
          <div className="well mb-3">
            <div className="t-micro mb-0.5">Up next</div>
            <div className="font-semibold">{next.name}</div>
            <div className="t-cap line-clamp-2">{next.exercises.map(x => exInfo(S, x.exId).name).join(' · ') || 'No exercises yet'}</div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button className="btn" onClick={() => go('train')}>Choose</button>
            <button className="btn btn-p" onClick={() => { startWorkout(update, next, date); go('train'); }}><Icon name="Play" size={16} />Start</button>
          </div>
        </>
      ) : (
        <button className="btn btn-p w-full" onClick={() => { startWorkout(update, null, date); go('train'); }}>Start a workout</button>
      )}
    </section>
  );
}

// A choice list for a daily habit: preset amounts plus "Custom…", which reveals a number field.
function HabitPicker({ label, value, options: preset, onPick, customLabel, customPlaceholder, suffix, format = String, placeholder = 'Choose…' }) {
  const [custom, setCustom] = useState(false), [text, setText] = useState('');
  const has = value !== '' && value != null;
  // A saved custom value is shown as its own option so the list always reflects what's logged.
  const options = has && !preset.some(([v]) => String(v) === String(value)) ? [...preset, [value, format(value)]].sort((a, b) => a[0] - b[0]) : preset;
  const sel = custom ? 'custom' : has ? String(value) : '';
  return (
    <div>
      <label className="block">
        <span className="lbl">{label}</span>
        <select className="inp" value={sel} onChange={e => { const v = e.target.value; if (v === 'custom') { setCustom(true); setText(''); } else if (v !== '') { setCustom(false); onPick(Number(v)); } }}>
          <option value="" disabled>{placeholder}</option>
          {options.map(([v, l]) => <option key={v} value={String(v)}>{l}</option>)}
          <option value="custom">{customLabel || 'Custom…'}</option>
        </select>
      </label>
      {sel === 'custom' && custom && (
        <div className="flex gap-2 mt-2 fade">
          <NumField className="flex-1" aria={customPlaceholder} placeholder={customPlaceholder} value={text} onChange={setText} suffix={suffix} />
          <button className="btn btn-p" disabled={!pos(text)} onClick={() => { onPick(pos(text)); setCustom(false); setText(''); }}>Save</button>
        </div>
      )}
    </div>
  );
}

function Water({ S, update, date }) {
  const ml = S.settings.waterUnit === 'ml', unit = ml ? 'mL' : 'oz';
  const log = getDay(S, date).water, total = log.reduce((a, b) => a + b, 0), target = pos(S.settings.targets.water);
  const show = oz => (ml ? Math.round(oz * OZ) : round(oz, 1));
  const add = oz => { if (oz > 0) { update(s => { ensureDay(s, date).water.push(oz); }); toast(`Added ${show(oz)} ${unit}`); } };
  const opts = (ml ? [100, 250, 330, 500, 750, 1000] : [4, 8, 12, 16, 20, 24, 32]).map(v => [v, `+ ${v} ${unit}${ml ? '' : v === 8 ? ' (1 cup)' : v === 16 ? ' (2 cups)' : v === 32 ? ' (1 quart)' : ''}`]);
  return (
    <Section id="home-water" icon="Droplet" title="Water" summary={`${show(total)} of ${show(target)} ${unit}`}>
      <div className="flex items-baseline justify-between mb-2"><span className="text-2xl font-semibold text-sky-300 num">{show(total)} <span className="t-cap">/ {show(target)} {unit}</span></span><span className="t-cap">{log.length} drink{log.length === 1 ? '' : 's'}</span></div>
      <Bar value={total} target={target} color="#38bdf8" height={10} label="Water progress" />
      <div className="flex gap-2 items-end mt-4">
        <div className="flex-1 min-w-0"><HabitPicker label="Add water" value="" placeholder="Choose an amount…" options={opts} customLabel="Custom amount…" customPlaceholder={`Amount in ${unit}`} suffix={unit} onPick={v => add(ml ? v / OZ : v)} /></div>
        <button className="btn self-end" aria-label="Undo last water entry" disabled={!log.length} onClick={() => update(s => { ensureDay(s, date).water.pop(); })}><Icon name="Undo2" size={18} /></button>
      </div>
    </Section>
  );
}

const toMin = t => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };
const toTime = m => { m = ((Math.round(m) % 1440) + 1440) % 1440; return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`; };

function Sleep({ S, update, date }) {
  const sl = getDay(S, date).sleep, hrs = sleepHours(sl), target = pos(S.settings.targets.sleep);
  const [times, setTimes] = useState(false);
  const set = (k, v) => update(s => { ensureDay(s, date).sleep[k] = v; });
  // Sleep is saved as bed and wake times. Picking hours keeps the wake time (7:00 if none) and sets bedtime from it.
  const setHours = h => update(s => { const d = ensureDay(s, date).sleep; const wake = d.wake || '07:00'; d.wake = wake; d.bed = toTime(toMin(wake) - h * 60); });
  const opts = [4, 5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10].map(h => [h, `${Math.floor(h)} h${h % 1 ? ' 30 m' : ''}`]);
  const days = lastN(date, 7), data = days.map(d => { const h = sleepHours(getDay(S, d).sleep); return h == null ? null : round(h, 2); });
  return (
    <Section id="home-sleep" icon="Moon" title="Sleep" summary={hrs == null ? 'Not logged' : `${Math.floor(hrs)}h ${Math.round((hrs % 1) * 60)}m${num(sl.quality) ? ` · quality ${sl.quality}/5` : ''}`}>
      <HabitPicker label="Hours slept last night" value={hrs == null ? '' : round(hrs, 2)} placeholder="Choose hours…" options={opts} customLabel="Custom hours…" customPlaceholder="Hours, e.g. 7.25" suffix="h" format={h => `${Math.floor(h)} h ${Math.round((h % 1) * 60)} m`} onPick={v => setHours(Math.min(24, v))} />
      <button type="button" className="btn btn-ghost btn-sm text-zinc-300 -ml-2 mt-1" aria-expanded={times} onClick={() => setTimes(!times)}><Icon name={times ? 'ChevronUp' : 'ChevronDown'} size={16} />{times ? 'Hide' : 'Set'} exact bed and wake times</button>
      {times && <div className="grid grid-cols-2 gap-3 mt-1 fade">
        <Field label="Bedtime (night before)" type="time" value={sl.bed} onChange={v => set('bed', v)} />
        <Field label="Wake-up" type="time" value={sl.wake} onChange={v => set('wake', v)} />
      </div>}
      <span className="lbl mt-4">Sleep quality</span>
      <div className="grid grid-cols-5 gap-2 mb-4" role="group" aria-label="Sleep quality, 1 to 5">
        {[1, 2, 3, 4, 5].map(q => <button key={q} aria-pressed={num(sl.quality) === q} className={'btn !px-0 ' + (num(sl.quality) === q ? 'btn-p' : '')} onClick={() => set('quality', num(sl.quality) === q ? 0 : q)}>{q}</button>)}
      </div>
      <ChartBox type="bar" height={140} empty="Log sleep to see your week." data={{ labels: days.map(short), datasets: [{ label: `Hours (target ${target})`, data, backgroundColor: data.map(h => (h >= target ? '#a78bfa' : '#6d28d9')), borderRadius: 6 }] }} options={{ scales: { y: { beginAtZero: true, suggestedMax: target + 1 } } }} />
    </Section>
  );
}

function Steps({ S, update, date }) {
  const d = getDay(S, date), b = dayBurn(S, date), t = S.settings.targets;
  const set = (k, v) => update(s => { ensureDay(s, date)[k] = v; });
  const opts = [1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000, 10000, 12000, 15000, 20000].map(v => [v, `${v.toLocaleString()} steps`]);
  return (
    <Section id="home-steps" icon="Footprints" title="Steps & activity" summary={`${fmt(pos(d.steps))} steps · ${b.total} active kcal`}>
      <HabitPicker label="Steps today" value={pos(d.steps) || ''} placeholder="Choose a step count…" options={opts} customLabel="Custom count…" customPlaceholder="Exact step count" format={v => `${v.toLocaleString()} steps`} onPick={v => set('steps', Math.round(v))} />
      <div className="mt-4 text-sm flex justify-between mb-1.5"><span>Steps</span><span className="text-zinc-300 num">{fmt(pos(d.steps))} / {fmt(t.steps)}</span></div>
      <Bar value={pos(d.steps)} target={pos(t.steps)} color="#fbbf24" label="Steps progress" />
      <div className="mt-3 text-sm flex justify-between mb-1.5"><span>Active burn {b.manual && '(manual)'}</span><span className="text-zinc-300 num">{b.total} / {fmt(t.burn)} kcal</span></div>
      <Bar value={b.total} target={pos(t.burn)} color="#fb7185" label="Active burn progress" />
      <NumField label="Active kcal override (optional)" value={d.activeOverride} onChange={v => set('activeOverride', v)} placeholder="Auto" className="mt-4" />
      <p className="t-micro mt-3">Estimates: steps {b.stepCal} + lifting {b.liftCal} + cardio {b.cardioCal} kcal. {S.settings.dedupeSteps && 'Walk and run cardio minutes are subtracted from steps to limit double counting. '}An override replaces the total.</p>
    </Section>
  );
}

export default function Home(props) {
  const { S, date } = props;
  const name = S.profile.name ? String(S.profile.name).split(' ')[0] : '';
  const h = new Date().getHours();
  return (
    <>
      <p className="t-cap mb-3">{h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'}{name ? `, ${name}` : ''}</p>
      <CalorieHero S={S} date={date} />
      <Macros S={S} date={date} />
      <WorkoutCard {...props} />
      <h2 className="t-cap font-medium uppercase tracking-wider mt-8 mb-3 px-1">Daily habits</h2>
      <Water {...props} />
      <Sleep key={'s' + date} {...props} />
      <Steps key={'a' + date} {...props} />
    </>
  );
}
