import React, { useMemo, useState } from 'react';
import { Icon, NumField, Field, Select, Seg, BackBar } from '../components/ui.jsx';
import { HeightFields } from './Progress.jsx';
import { DISCLAIMER } from './Settings.jsx';
import { unitsOf } from '../lib/units.js';
import { pos, round, uid, today } from '../lib/core.js';

const ACTIVITY = [['1.2', 'Mostly sitting'], ['1.375', 'Lightly active'], ['1.55', 'Active'], ['1.725', 'Very active']];

// Mifflin–St Jeor estimate. Returns null until enough is known.
export function suggestTargets({ sex, age, heightIn, weightLb, activity, goal }) {
  const kg = pos(weightLb) / 2.20462, cm = pos(heightIn) * 2.54, a = pos(age);
  if (!kg || !cm || !a) return null;
  const bmr = 10 * kg + 6.25 * cm - 5 * a + (sex === 'male' ? 5 : sex === 'female' ? -161 : -78);
  const tdee = bmr * (Number(activity) || 1.375);
  const minor = a < 18;
  let kcal = tdee + (minor ? 0 : goal === 'lose' ? -Math.min(500, tdee * 0.2) : goal === 'gain' ? 300 : 0);
  kcal = Math.max(sex === 'male' ? 1500 : 1300, Math.round(kcal / 10) * 10);
  const protein = Math.round(Math.min(pos(weightLb) * (goal === 'maintain' ? 0.7 : 0.8), 250));
  const fat = Math.round((kcal * 0.28) / 9);
  const carbs = Math.max(50, Math.round((kcal - protein * 4 - fat * 9) / 4));
  const water = Math.min(128, Math.max(64, Math.round(pos(weightLb) * 0.5)));
  return { calories: kcal, protein, carbs, fat, water, minor };
}

export default function Onboarding({ S, update, onDone, redo }) {
  const [step, setStep] = useState(redo ? 1 : 0), [agree, setAgree] = useState(!!redo);
  const last = S.weights[S.weights.length - 1];
  const [f, setF] = useState(() => ({
    units: S.settings.units === 'metric' ? 'metric' : 'imperial', name: S.profile.name || '', sex: S.profile.sex || '', age: S.profile.age || '', heightIn: S.profile.heightIn || '',
    weight: last?.weight || '', goal: 'maintain', activity: '1.375', experience: S.profile.experience || 'Intermediate', days: S.profile.days || 4, goals: S.profile.goals || '',
  }));
  const set = (k, v) => setF(p => ({ ...p, [k]: v }));
  const u = unitsOf({ settings: { units: f.units } });
  const sug = useMemo(() => suggestTargets({ ...f, weightLb: f.weight }), [f]);
  const [tgt, setTgt] = useState(null);
  const targets = tgt || (sug ? { calories: sug.calories, protein: sug.protein, carbs: sug.carbs, fat: sug.fat } : { calories: S.settings.targets.calories, protein: S.settings.targets.protein, carbs: S.settings.targets.carbs, fat: S.settings.targets.fat });
  const setT = (k, v) => setTgt({ ...targets, [k]: v });

  const finish = skip => {
    update(s => {
      s.profile.onboarded = true;
      if (skip) return;
      s.settings.units = f.units;
      if (f.units === 'metric' && !s.days[today()]?.water?.length) s.settings.waterUnit = 'ml';
      Object.assign(s.profile, { name: f.name.trim(), sex: f.sex, age: f.age, heightIn: f.heightIn, experience: f.experience, days: f.days, goals: f.goals.trim() || s.profile.goals });
      Object.assign(s.settings.targets, targets);
      if (sug) s.settings.targets.water = sug.water;
      if (pos(f.weight)) {
        s.settings.defaultWeight = round(pos(f.weight), 1);
        if (!s.weights.some(w => w.date === today())) { s.weights.push({ id: uid(), date: today(), weight: round(pos(f.weight), 2), bf: '', waist: '' }); s.weights.sort((a, b) => a.date.localeCompare(b.date)); }
      }
    });
    onDone();
  };

  const steps = 4;
  const Next = ({ disabled, label = 'Continue', onClick }) => <button className="btn btn-p w-full !min-h-[54px]" disabled={disabled} onClick={onClick || (() => setStep(step + 1))}>{label}</button>;
  return (
    <div className="min-h-screen bg-black safe-top safe-bot">
      <div className="max-w-md mx-auto px-5 pt-6 pb-10">
        <BackBar key={'bar' + step} className="mb-6 -mx-1"
          onBack={step > 0 ? () => (redo && step === 1 ? onDone() : setStep(step - 1)) : redo ? onDone : undefined}
          title={<div className="flex gap-1.5 justify-center" aria-label={`Step ${step + 1} of ${steps}`}>{Array.from({ length: steps }, (_, i) => <span key={i} className={'h-1.5 rounded-full transition-all ' + (i === step ? 'w-6 bg-white' : 'w-1.5 bg-zinc-700')} />)}</div>}
          right={step > 0 ? <button className="btn btn-ghost btn-sm text-zinc-400" onClick={() => (redo ? onDone() : finish(true))}>{redo ? 'Cancel' : 'Skip'}</button> : <span className="w-11" />} />

        <div key={step} className="screen">
          {step === 0 && <>
            <img src="/icons/apple-touch-icon.png" alt="" className="w-20 h-20 rounded-[22px] mb-6" />
            <h1 className="t-title mb-2">Welcome to Ascension</h1>
            <p className="text-zinc-300 mb-6">Log food, training and body progress in one place. Let’s set up your profile and daily targets. It takes about a minute.</p>
            <ul className="space-y-3 mb-8">
              {[['Utensils', 'Calories, macros and micronutrients'], ['Dumbbell', 'Workouts, cardio, PRs and ranks'], ['TrendingUp', 'Weight trend, sleep and steps'], ['Cloud', 'Synced across your devices, works offline']].map(([i, t]) => <li key={t} className="flex items-center gap-3"><span className="w-10 h-10 rounded-xl bg-zinc-900 flex items-center justify-center"><Icon name={i} size={18} /></span><span>{t}</span></li>)}
            </ul>
            <div className="well mb-4"><p className="t-cap">{DISCLAIMER}</p></div>
            <label className="flex items-start gap-3 mb-6 cursor-pointer text-sm"><input type="checkbox" className="w-6 h-6 shrink-0 accent-white" checked={agree} onChange={e => setAgree(e.target.checked)} /><span>I understand Ascension isn’t medical advice, and I agree to the <a className="underline" href="/terms">Terms</a> and <a className="underline" href="/privacy">Privacy Policy</a>.</span></label>
            <Next disabled={!agree} label="Get started" />
          </>}

          {step === 1 && <>
            <h1 className="t-title mb-2">About you</h1>
            <p className="t-cap mb-6">Used to estimate calories and to scale strength ranks. All fields are optional.</p>
            <span className="lbl">Units</span>
            <Seg label="Units" value={f.units} onChange={v => set('units', v)} options={[['imperial', 'lb · in · mi'], ['metric', 'kg · cm · km']]} className="mb-5" />
            <div className="grid grid-cols-2 gap-3 mb-8">
              <Field label="First name" value={f.name} onChange={v => set('name', v)} autoComplete="given-name" className="col-span-2" />
              <Select label="Sex" value={f.sex} onChange={v => set('sex', v)} options={[['', 'Prefer not to say'], ['male', 'Male'], ['female', 'Female']]} />
              <NumField label="Age" value={f.age} onChange={v => set('age', v)} />
              <HeightFields value={f.heightIn} onChange={v => set('heightIn', v)} u={u} />
              <NumField label={`Weight (${u.w})`} value={u.wIn(f.weight)} onChange={v => set('weight', u.wOut(v))} className={u.metric ? '' : 'col-span-2'} />
            </div>
            <Next />
          </>}

          {step === 2 && <>
            <h1 className="t-title mb-2">Your goal</h1>
            <p className="t-cap mb-6">You can change this any time in Settings.</p>
            <span className="lbl">Main goal</span>
            <div className="grid gap-2 mb-5" role="radiogroup" aria-label="Main goal">
              {[['lose', 'Lose fat', 'A moderate calorie deficit'], ['maintain', 'Maintain & recomp', 'Eat around maintenance'], ['gain', 'Build muscle', 'A small calorie surplus']].map(([v, l, d]) => (
                <button key={v} role="radio" aria-checked={f.goal === v} onClick={() => { set('goal', v); setTgt(null); }} className={'text-left rounded-2xl border px-4 py-3 min-h-[64px] transition-colors ' + (f.goal === v ? 'border-white bg-zinc-900' : 'border-zinc-800')}>
                  <div className="font-semibold">{l}</div><div className="t-cap">{d}</div>
                </button>
              ))}
            </div>
            <Select label="Daily activity outside workouts" value={f.activity} onChange={v => { set('activity', v); setTgt(null); }} options={ACTIVITY} className="mb-3" />
            <div className="grid grid-cols-2 gap-3 mb-8">
              <Select label="Training experience" value={f.experience} onChange={v => set('experience', v)} options={['Beginner', 'Intermediate', 'Advanced']} />
              <NumField label="Training days / week" value={f.days} onChange={v => set('days', v)} />
            </div>
            <Next />
          </>}

          {step === 3 && <>
            <h1 className="t-title mb-2">Daily targets</h1>
            <p className="t-cap mb-6">{sug ? 'Estimated from your profile and goal. Adjust them if you like.' : 'Add age, height and weight in the previous step for a personal estimate, or set your own numbers here.'}</p>
            {sug?.minor && <p className="text-sm text-amber-200 mb-4">Because you’re under 18, targets are set for maintenance, not weight loss.</p>}
            <div className="card !p-5 text-center mb-4">
              <div className="t-cap">Calories per day</div>
              <div className="t-display my-2">{Math.round(pos(targets.calories)).toLocaleString()}</div>
            </div>
            <div className="grid grid-cols-2 gap-3 mb-4">
              <NumField label="Calories (kcal)" value={targets.calories} onChange={v => setT('calories', v)} className="col-span-2" />
              <NumField label="Protein (g)" value={targets.protein} onChange={v => setT('protein', v)} />
              <NumField label="Carbs (g)" value={targets.carbs} onChange={v => setT('carbs', v)} />
              <NumField label="Fat (g)" value={targets.fat} onChange={v => setT('fat', v)} />
            </div>
            <p className="t-micro mb-8">These are general estimates, not medical or dietary advice.</p>
            <Next label={redo ? 'Save' : 'Start using Ascension'} onClick={() => finish(false)} />
          </>}
        </div>
      </div>
    </div>
  );
}
