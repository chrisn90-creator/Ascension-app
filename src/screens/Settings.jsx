import React, { useState } from 'react';
import { Icon, IconBtn, Card, Section, NumField, Field, Select, Seg, Toggle, Banner, Modal, Spinner, Area, toast } from '../components/ui.jsx';
import { HeightFields } from './Progress.jsx';
import { clone, today, nice, isObj, normalize, defaultSettings, defaultState, num, round, OZ, MICRO_GROUPS, MICROS, saveFile, workoutCSV, nutritionCSV } from '../lib/core.js';
import { planCSVImport } from '../lib/csvImport.js';
import { id } from '../lib/auth.js';
import { authMessage } from '../lib/auth.js';

export const APP_VERSION = '2.0.0';
export const DISCLAIMER = 'Ascension is a fitness and nutrition log, not a medical device. Its numbers, targets, ranks and AI suggestions are general estimates for healthy adults and are not medical, nutritional or professional advice. Talk to a doctor or registered dietitian before changing your diet or training, especially if you are pregnant, under 18, or have a medical condition, an injury or a history of disordered eating. Stop exercising and get help if you feel chest pain, faintness or severe shortness of breath.';

function SyncLine({ sync, online }) {
  const map = {
    synced: ['Cloud', 'Synced', 'text-emerald-300'],
    syncing: ['RefreshCw', 'Syncing…', 'text-zinc-300'],
    offline: ['CloudOff', 'Offline: changes are saved on this device and sync when you reconnect', 'text-amber-200'],
    error: ['TriangleAlert', sync.error || 'Sync failed', 'text-red-300'],
    conflict: ['TriangleAlert', 'Needs your choice: this device and the cloud both changed', 'text-amber-200'],
  };
  const [icon, text, tone] = map[online ? sync.status : 'offline'] || map.syncing;
  return (
    <div className="flex items-start gap-2 text-sm">
      <Icon name={icon} size={18} className={tone + (sync.status === 'syncing' && online ? ' spin' : '')} />
      <div className="min-w-0"><div className={tone}>{text}</div>{sync.syncedAt > 0 && <div className="t-micro">Last synced {new Date(sync.syncedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</div>}</div>
    </div>
  );
}

function ContactForm({ user, online }) {
  const [f, setF] = useState({ name: '', email: user?.email || '', topic: 'Question', message: '' });
  const [state, setState] = useState('idle'), [err, setErr] = useState('');
  const set = (k, v) => setF(p => ({ ...p, [k]: v }));
  const submit = async e => {
    e.preventDefault();
    if (!f.message.trim() || !/^\S+@\S+\.\S+$/.test(f.email)) { setErr('Add a reply email and a message.'); return; }
    setState('busy'); setErr('');
    try {
      const body = new URLSearchParams({ 'form-name': 'contact', 'bot-field': '', ...f, subject: `Ascension support: ${f.topic}`, app_version: APP_VERSION }).toString();
      const res = await fetch('/__forms.html', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
      if (!res.ok) throw new Error();
      setState('sent'); setF(p => ({ ...p, message: '' }));
    } catch (e2) { setState('idle'); setErr(online ? 'Your message couldn’t be sent. Try again in a moment.' : 'You’re offline. Connect to send your message.'); }
  };
  if (state === 'sent') return <Banner kind="info" icon="CircleCheck" onClose={() => setState('idle')}>Thanks, your message was sent. We usually reply within 2 business days.</Banner>;
  return (
    <form name="contact" onSubmit={submit} noValidate>
      <input type="hidden" name="form-name" value="contact" />
      <p className="sr-only"><label>Leave this empty<input name="bot-field" tabIndex={-1} autoComplete="off" /></label></p>
      <div className="grid grid-cols-2 gap-3 mb-3 max-[359px]:grid-cols-1">
        <Field label="Name (optional)" name="name" value={f.name} onChange={v => set('name', v)} autoComplete="name" />
        <Select label="Topic" value={f.topic} onChange={v => set('topic', v)} options={['Question', 'Bug report', 'Feature idea', 'Account or data', 'Privacy request']} />
      </div>
      <Field label="Reply email" type="email" value={f.email} onChange={v => set('email', v)} autoComplete="email" className="mb-3" />
      <Area label="Message" value={f.message} onChange={v => set('message', v)} placeholder="How can we help?" className="mb-3" />
      {err && <p role="alert" className="text-sm text-red-300 mb-3">{err}</p>}
      <button type="submit" className="btn btn-p w-full" disabled={state === 'busy'}>{state === 'busy' ? <Spinner /> : <Icon name="Send" size={18} />}Send message</button>
    </form>
  );
}

const FAQ = [
  ['Where is my data stored?', 'Every change is saved on your device first, then copied to your account in the cloud so it’s available when you log in on another device. Your Gemini API key never leaves the device.'],
  ['Does it work offline?', 'Yes. Once installed or loaded, you can log food, workouts and body stats offline. Changes sync automatically when you reconnect. Barcode lookup and AI features need a connection.'],
  ['How do I install it?', 'On iPhone, open the site in Safari, tap Share, then “Add to Home Screen”. On Android or desktop Chrome, use “Install app” in the browser menu.'],
  ['How are calories burned estimated?', 'Steps, lifting and cardio use standard MET and step formulas based on your bodyweight. They’re rough estimates. You can override the daily total on Home.'],
  ['Can I move my data to another app?', 'Yes. Export a full backup (JSON) or spreadsheets (CSV) under Data & backup. You can import them again later.'],
];

export default function Settings({ S, update, replace, u, user, onLogout, sync, online, api, onAccountDeleted, onRedoSetup }) {
  const st = S.settings, t = st.targets;
  const [showKey, setShowKey] = useState(false), [withKey, setWithKey] = useState(false);
  const [pw, setPw] = useState(''), [pwBusy, setPwBusy] = useState(false);
  const [del, setDel] = useState(null);
  const set = (k, v) => update(s => { s.settings[k] = v; });
  const tg = (k, v) => update(s => { s.settings.targets[k] = v; });
  const ml = st.waterUnit === 'ml';

  const backup = async () => {
    const data = clone(S); if (!withKey) data.settings.apiKey = '';
    const ok = await saveFile(`ascension-backup-${today()}.json`, JSON.stringify({ app: 'Ascension', format: 1, exportedAt: new Date().toISOString(), data }, null, 2), 'application/json');
    if (ok) { update(s => { s.lastBackup = today(); }); toast('Backup exported'); }
  };
  const importJSON = async e => {
    const file = e.target.files && e.target.files[0]; e.target.value = ''; if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const data = parsed && parsed.data ? parsed.data : parsed;
      if (!isObj(data) || !isObj(data.settings) || !isObj(data.days)) throw new Error('This isn’t an Ascension backup file.');
      const next = normalize(data);
      if (!confirm(`Replace ALL current data with this backup?\n${next.workouts.length} workouts, ${next.weights.length} weigh-ins, ${Object.keys(next.days).length} logged days.\nThis also replaces your cloud copy.`)) return;
      if (!next.settings.apiKey) next.settings.apiKey = st.apiKey;
      next.profile.onboarded = true;
      replace(next); toast('Backup imported');
    } catch (err) { toast(err instanceof SyntaxError ? 'That file isn’t valid JSON.' : err.message, 'err'); }
  };
  const importCSV = async e => {
    const file = e.target.files && e.target.files[0]; e.target.value = ''; if (!file) return;
    try {
      const plan = planCSVImport(await file.text());
      if (!confirm(`Import ${plan.summary} from this CSV? Existing entries are kept; duplicates are skipped.`)) return;
      const next = clone(S); const msg = plan.apply(next);
      update(s => { Object.keys(next).forEach(k => { s[k] = next[k]; }); });
      toast(msg);
    } catch (err) { toast(err.message || 'That CSV couldn’t be read.', 'err'); }
  };
  const changePassword = async () => {
    if (pw.length < 8) { toast('Use at least 8 characters.', 'err'); return; }
    setPwBusy(true);
    try { await id.updateUser({ password: pw }); setPw(''); toast('Password updated'); }
    catch (e) { toast(authMessage(e, 'newpw'), 'err'); }
    finally { setPwBusy(false); }
  };
  const target = (k, label) => <NumField key={k} label={label} value={t[k]} onChange={v => tg(k, v)} />;

  return (
    <>
      <section className="card">
        <div className="flex items-center gap-3 mb-4">
          <span className="w-12 h-12 rounded-2xl bg-zinc-800 flex items-center justify-center text-lg font-semibold uppercase" aria-hidden="true">{(S.profile.name || user?.email || '?').slice(0, 1)}</span>
          <div className="min-w-0"><div className="t-h2 truncate">{S.profile.name || 'Your account'}</div><div className="t-cap truncate">{user?.email}</div></div>
        </div>
        <SyncLine sync={sync} online={online} />
        <button className="btn btn-sm mt-3" disabled={!online || sync.status === 'syncing'} onClick={sync.syncNow}><Icon name="RefreshCw" size={16} />Sync now</button>
      </section>

      <Section backable id="set-profile" icon="User" title="Profile & units" summary={`${u.metric ? 'Metric (kg, cm, km)' : 'Imperial (lb, in, mi)'} · water in ${ml ? 'mL' : 'oz'}`}>
        <span className="lbl">Units</span>
        <Seg label="Units" value={u.metric ? 'metric' : 'imperial'} onChange={v => set('units', v)} options={[['imperial', 'lb · in · mi'], ['metric', 'kg · cm · km']]} className="mb-4" />
        <div className="grid grid-cols-2 gap-3">
          <Field label="First name (optional)" value={S.profile.name || ''} onChange={v => update(s => { s.profile.name = v; })} autoComplete="given-name" className="col-span-2" />
          <Select label="Sex (for estimates)" value={S.profile.sex} onChange={v => update(s => { s.profile.sex = v; })} options={[['', 'Not set'], ['male', 'Male'], ['female', 'Female']]} />
          <NumField label="Age" value={S.profile.age} onChange={v => update(s => { s.profile.age = v; })} />
          <HeightFields value={S.profile.heightIn} onChange={v => update(s => { s.profile.heightIn = v; })} u={u} />
          <Select label="Water unit" value={st.waterUnit} onChange={v => set('waterUnit', v)} options={[['oz', 'oz'], ['ml', 'mL']]} />
        </div>
        <button className="btn w-full mt-4" onClick={onRedoSetup}><Icon name="Sparkles" size={18} />Redo setup & recalculate targets</button>
      </Section>

      <Section backable id="set-targets" icon="Target" title="Daily targets" summary={`${num(t.calories)} kcal · P ${num(t.protein)} · C ${num(t.carbs)} · F ${num(t.fat)}`}>
        <div className="grid grid-cols-2 gap-3">
          {target('calories', 'Calories (kcal)')}{target('protein', 'Protein (g)')}{target('carbs', 'Carbs (g)')}{target('fat', 'Fat (g)')}
          <NumField key={st.waterUnit} label={`Water (${ml ? 'mL' : 'oz'})`} value={t.water === '' ? '' : ml ? Math.round(t.water * OZ) : round(t.water, 1)} onChange={v => tg('water', v === '' ? '' : ml ? v / OZ : v)} />
          {target('steps', 'Daily steps')}{target('burn', 'Active kcal burned')}{target('sleep', 'Sleep (hours)')}
        </div>
      </Section>

      <Section backable id="set-micros" icon="Atom" title="Micronutrient targets" summary="Vitamins, minerals and fiber">
        {MICRO_GROUPS.map(g => <div key={g} className="mb-4"><div className="text-sm font-semibold text-zinc-200 mb-2">{g}</div><div className="grid grid-cols-2 gap-3">{MICROS.filter(n => n.group === g).map(n => target(n.key, `${n.label} (${n.unit})`))}</div></div>)}
        <button className="btn w-full" onClick={() => confirm('Reset all targets to defaults?') && update(s => { s.settings.targets = defaultSettings().targets; })}>Reset all targets to defaults</button>
        <p className="t-micro mt-3">Micronutrient defaults are general adult-male reference values. Edit them for you. Omega-3 has no official daily requirement.</p>
      </Section>

      <Section backable id="set-training" icon="Timer" title="Training & estimates" summary={`Rest timer ${num(st.rest)}s`}>
        <span className="lbl">Default rest timer</span>
        <Seg label="Default rest timer" value={num(st.rest)} onChange={v => set('rest', v)} options={[[60, '60s'], [90, '90s'], [120, '120s'], [180, '180s']]} className="mb-3" />
        <div className="grid grid-cols-2 gap-3">
          <NumField label="Custom rest (s)" value={st.rest} onChange={v => set('rest', v)} />
          <NumField label={`Bodyweight if none logged (${u.w})`} value={u.wIn(st.defaultWeight)} onChange={v => set('defaultWeight', u.wOut(v))} />
          <NumField label="Resting kcal/day (optional)" value={st.restingCal || ''} onChange={v => set('restingCal', v)} className="col-span-2" />
        </div>
        <Toggle checked={st.dedupeSteps} onChange={v => set('dedupeSteps', v)} className="mt-2">Don’t count walk/run cardio steps twice</Toggle>
      </Section>

      <Section backable id="set-ai" icon="Bot" title="AI features" summary={st.apiKey ? 'Gemini key added' : 'Add a Gemini key for photo scan and coach'}>
        <p className="t-cap mb-3">Photo food scanning, label scanning, body analysis and the coach use your own Google Gemini API key. It is stored only on this device and is never synced or sent to Ascension.</p>
        <span className="lbl">API key</span>
        <div className="flex gap-2 mb-3"><input className="inp" aria-label="Gemini API key" type={showKey ? 'text' : 'password'} autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} value={st.apiKey} onChange={e => set('apiKey', e.target.value.trim())} placeholder="Paste key" /><IconBtn icon={showKey ? 'EyeOff' : 'Eye'} label={showKey ? 'Hide key' : 'Show key'} onClick={() => setShowKey(!showKey)} /></div>
        <Field label="Model" value={st.model} onChange={v => set('model', v.trim())} />
        <p className="t-micro mt-3">If a model is unavailable, the app tries gemini-3.5-flash-lite, then gemini-3.8-flash. On a free key, Google may use what you send to improve its products.</p>
      </Section>

      <Section backable id="set-data" icon="Database" title="Data & backup" summary={`Last backup: ${S.lastBackup ? nice(S.lastBackup) : 'never'}`}>
        <h3 className="text-sm font-semibold mb-2">Export</h3>
        <Toggle checked={withKey} onChange={setWithKey}>Include my API key in the backup file</Toggle>
        <div className="grid gap-2 mb-5">
          <button className="btn btn-p" onClick={backup}><Icon name="Download" size={18} />Full backup (.json)</button>
          <button className="btn" onClick={() => saveFile(`ascension-workouts-${today()}.csv`, workoutCSV(S), 'text/csv')}><Icon name="FileText" size={18} />Workouts & cardio (.csv)</button>
          <button className="btn" onClick={() => saveFile(`ascension-nutrition-body-${today()}.csv`, nutritionCSV(S), 'text/csv')}><Icon name="FileText" size={18} />Nutrition & body (.csv)</button>
        </div>
        <h3 className="text-sm font-semibold mb-2">Import</h3>
        <div className="grid gap-2 mb-2">
          <label className="btn cursor-pointer"><Icon name="Upload" size={18} />Restore full backup (.json)<input type="file" accept=".json,application/json" className="sr-only" onChange={importJSON} /></label>
          <label className="btn cursor-pointer"><Icon name="Upload" size={18} />Add from CSV<input type="file" accept=".csv,text/csv" className="sr-only" onChange={importCSV} /></label>
        </div>
        <p className="t-micro mb-5">A JSON backup replaces everything (older backups work too). A CSV exported from Ascension adds entries without removing anything.</p>
        <button className="btn btn-d w-full" onClick={() => { if (confirm('Erase ALL your logs, settings and history, on this device and in the cloud? Your account stays. Export a backup first.') && confirm('This cannot be undone. Erase everything?')) { const fresh = defaultState(); fresh.settings.apiKey = st.apiKey; fresh.profile.onboarded = true; replace(fresh); toast('All data erased'); } }}>Erase all data</button>
      </Section>

      <Section backable id="set-account" icon="Lock" title="Account & security" summary={user?.email}>
        <span className="lbl">Change password</span>
        <div className="flex gap-2 mb-5">
          <input className="inp" type="password" aria-label="New password" autoComplete="new-password" placeholder="New password (8+ characters)" value={pw} onChange={e => setPw(e.target.value)} />
          <button className="btn" disabled={!pw || pwBusy || !online} onClick={changePassword}>{pwBusy ? <Spinner /> : 'Save'}</button>
        </div>
        <button className="btn w-full mb-2" onClick={onLogout}><Icon name="LogOut" size={18} />Log out</button>
        <button className="btn btn-d w-full" disabled={!online} onClick={() => setDel({ text: '', busy: false, err: '' })}><Icon name="Trash2" size={18} />Delete account</button>
        {!online && <p className="t-micro mt-2">Connect to the internet to change your password or delete your account.</p>}
      </Section>

      <Section backable id="set-help" icon="CircleHelp" title="Help & contact" summary="FAQ and send us a message">
        <div className="divide mb-5">
          {FAQ.map(([q, a]) => (
            <details key={q} className="group py-1">
              <summary className="list-none cursor-pointer min-h-[48px] flex items-center justify-between gap-2 font-medium text-[15px]">{q}<Icon name="ChevronDown" size={18} className="text-zinc-400 transition-transform group-open:rotate-180" /></summary>
              <p className="t-cap pb-3">{a}</p>
            </details>
          ))}
        </div>
        <h3 className="text-sm font-semibold mb-3">Contact support</h3>
        <ContactForm user={user} online={online} />
      </Section>

      <Section backable id="set-about" icon="Info" title="About & legal" summary={`Ascension ${APP_VERSION}`}>
        <div className="grid grid-cols-2 gap-2 mb-4">
          <a className="btn" href="/privacy"><Icon name="Shield" size={18} />Privacy</a>
          <a className="btn" href="/terms"><Icon name="FileText" size={18} />Terms</a>
        </div>
        <h3 className="text-sm font-semibold mb-1">Health disclaimer</h3>
        <p className="t-cap">{DISCLAIMER}</p>
        <p className="t-micro mt-4">Food data from barcodes comes from Open Food Facts (ODbL).</p>
      </Section>

      {del && <Modal title="Delete account" onClose={() => !del.busy && setDel(null)} footer={<>
        <button className="btn flex-1" disabled={del.busy} onClick={() => setDel(null)}>Cancel</button>
        <button className="btn flex-1 !bg-red-600 !text-white" disabled={del.text !== 'DELETE' || del.busy} onClick={async () => {
          setDel(d => ({ ...d, busy: true, err: '' }));
          try { await api('DELETE', '/api/account'); onAccountDeleted(); }
          catch (e) { setDel(d => ({ ...d, busy: false, err: e.message || 'Could not delete your account.' })); }
        }}>{del.busy ? <Spinner /> : 'Delete forever'}</button></>}>
        <p className="text-sm text-zinc-300 mb-3">This permanently deletes your account, your login and all of your data: food logs, workouts, cardio, weigh-ins, settings, coach chat and body analyses, in the cloud and on this device.</p>
        <p className="text-sm text-zinc-300 mb-4">Export a backup first if you might want your data later.</p>
        <Field label="Type DELETE to confirm" value={del.text} onChange={v => setDel(d => ({ ...d, text: v }))} autoCapitalize="characters" autoComplete="off" />
        {del.err && <p role="alert" className="text-sm text-red-300 mt-3">{del.err}</p>}
      </Modal>}
    </>
  );
}
