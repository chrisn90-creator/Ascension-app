import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Icon, Banner, Boundary, Modal, Toaster, Bar, toast, useBackLayer } from './components/ui.jsx';
import Home from './screens/Home.jsx';
import Food from './screens/Food.jsx';
import Train from './screens/Train.jsx';
import Progress from './screens/Progress.jsx';
import Settings from './screens/Settings.jsx';
import Onboarding from './screens/Onboarding.jsx';
import { AuthScreen, NewPassword, BootError } from './screens/Auth.jsx';
import { today, clone, normalize, pad, beep, ensureDay, OZ } from './lib/core.js';
import { userKey, claimLegacyData, readLocal, writeLocal, hasContent, clearAccountData } from './lib/storage.js';
import { useCloudSync, api } from './lib/sync.js';
import { id, restoreSessionCookie } from './lib/auth.js';
import { unitsOf } from './lib/units.js';
import { useOnline } from './lib/useOnline.js';

const TABS = [['home', 'Home', 'House'], ['food', 'Food', 'Utensils'], ['train', 'Train', 'Dumbbell'], ['progress', 'Progress', 'ChartColumn'], ['settings', 'Settings', 'Settings']];

function RestBanner({ S, update }) {
  const [now, setNow] = useState(Date.now()), [done, setDone] = useState(0);
  const end = S.restEnd;
  useEffect(() => {
    if (!end) return;
    setDone(0); setNow(Date.now());
    let fired = false;
    const t = setInterval(() => {
      const n = Date.now(); setNow(n);
      if (n >= end && !fired) { fired = true; clearInterval(t); if (n - end < 5000) { beep(); setDone(end); } update(s => { if (s.restEnd === end) s.restEnd = 0; }); }
    }, 250);
    return () => clearInterval(t);
  }, [end]);
  useEffect(() => { if (!done) return; const t = setTimeout(() => setDone(0), 5000); return () => clearTimeout(t); }, [done]);
  if (!end && !done) return null;
  const left = Math.max(0, Math.ceil((end - now) / 1000));
  const adjust = d => update(s => { if (s.restEnd) { s.restEnd = Math.max(Date.now() + 1000, s.restEnd + d * 1000); s.restTotal = Math.max(1, s.restTotal + d); } });
  return (
    <div className="fixed inset-x-0 z-40 px-3 lg:pl-64 sheet" style={{ bottom: 'calc(80px + var(--finish-bar, 0px) + env(safe-area-inset-bottom))' }}>
      <div role="timer" aria-label="Rest timer" className={'max-w-xl mx-auto rounded-2xl border border-zinc-700 bg-zinc-950/95 backdrop-blur p-3 shadow-2xl ' + (!end && done ? 'flash' : '')}>
        {end ? <>
          <div className="flex items-center gap-2">
            <div className="flex-1 pl-1"><div className="t-micro font-medium">Rest</div><div className="text-3xl font-semibold font-mono leading-none num">{Math.floor(left / 60)}:{pad(left % 60)}</div></div>
            <button className="btn btn-sm !px-2.5" aria-label="15 seconds less" onClick={() => adjust(-15)}>−15</button><button className="btn btn-sm !px-2.5" aria-label="15 seconds more" onClick={() => adjust(15)}>+15</button><button className="btn btn-p btn-sm" onClick={() => update(s => { s.restEnd = 0; })}>Skip</button>
          </div>
          <div className="mt-2"><Bar value={left} target={S.restTotal} height={4} /></div>
        </> : <button className="w-full text-xl font-semibold min-h-[48px]" onClick={() => setDone(0)}>Rest complete: go!</button>}
      </div>
    </div>
  );
}

function QuickAdd({ S, update, date, go, onClose }) {
  const ml = S.settings.waterUnit === 'ml';
  const act = fn => () => { onClose(); fn(); };
  const items = [
    ['Search', 'Log food', () => go('food', 'search')],
    ['ScanBarcode', 'Scan barcode', () => go('food', 'barcode')],
    ['Camera', 'AI meal photo', () => go('food', 'photo')],
    ['PenLine', 'Manual entry', () => go('food', 'new')],
    ['Droplet', ml ? '+250 mL water' : '+8 oz water', () => { update(s => { ensureDay(s, date).water.push(ml ? 250 / OZ : 8); }); toast('Water added'); }],
    ['Scale', 'Weigh in', () => go('progress', 'body')],
    ['Dumbbell', S.active ? 'Resume workout' : 'Start workout', () => go('train')],
    ['HeartPulse', 'Log cardio', () => go('train', 'cardio')],
    ['Pill', 'Supplements', () => go('food', 'supps')],
  ];
  return (
    <Modal title="Quick add" onClose={onClose}>
      <div className="grid grid-cols-3 gap-2">
        {items.map(([i, l, fn]) => <button key={l} className="btn !flex-col !gap-2 !min-h-[92px] !px-1 !text-[13px] !font-medium leading-tight text-center" onClick={act(fn)}><Icon name={i} size={24} />{l}</button>)}
      </div>
    </Modal>
  );
}

function ConflictDialog({ S, conflict, resolve }) {
  const count = s => { const n = normalize(s); return `${n.workouts.length} workouts, ${n.weights.length} weigh-ins, ${Object.keys(n.days).length} logged days`; };
  return (
    <Modal title="Choose which data to keep" locked onClose={() => {}} footer={<><button className="btn flex-1" onClick={() => resolve('cloud')}>Use cloud copy</button><button className="btn btn-p flex-1" onClick={() => resolve('device')}>Keep this device</button></>}>
      <p className="text-sm text-zinc-300 mb-4">This device and your account in the cloud were both changed separately, so they can’t be merged automatically.</p>
      <div className="well mb-2"><div className="font-semibold">This device</div><div className="t-cap">{count(S)}</div></div>
      <div className="well mb-4"><div className="font-semibold">Cloud copy</div><div className="t-cap">{count(conflict.data)}{conflict.updatedAt ? ` · saved ${new Date(conflict.updatedAt).toLocaleString()}` : ''}</div></div>
      <p className="t-micro">The copy you don’t keep is saved on this device as a backup, so nothing is lost.</p>
    </Modal>
  );
}

function Loading() {
  return (
    <div className="max-w-xl mx-auto px-4 pt-8" aria-busy="true" aria-label="Loading your data">
      <div className="skeleton h-5 w-32 mb-5" /><div className="skeleton h-44 mb-4" /><div className="skeleton h-24 mb-4" /><div className="skeleton h-32" />
      <p className="t-cap text-center mt-6">Loading your data…</p>
    </div>
  );
}

function App({ user, onLogout }) {
  const storeKey = useMemo(() => { const k = userKey(user.id); claimLegacyData(k); return k; }, [user.id]);
  const [boot] = useState(() => readLocal(storeKey));
  const [S, setS] = useState(boot.state);
  const [tab, setTab] = useState('home'), [intent, setIntent] = useState(null), [progView, setProgView] = useState('body');
  const [date, setDate] = useState(today()), [quick, setQuick] = useState(false), [redo, setRedo] = useState(false);
  const [writable, setWritable] = useState(boot.status !== 'corrupt' && boot.status !== 'blocked');
  const [warn, setWarn] = useState(
    boot.status === 'blocked' ? 'This browser is blocking storage (private mode?). Nothing is saved on this device; your data is still kept in your account while you’re online.'
      : boot.status === 'aside' ? 'Saved data on this device couldn’t be read. A copy was set aside and your cloud copy is being loaded.' : '');
  const online = useOnline();
  const u = unitsOf(S);
  const lastToday = useRef(today()), first = useRef(true), force = useRef(false), pushAfter = useRef(false);

  const sync = useCloudSync({ storeKey, S, adopt: next => setS(next), localStatus: boot.status });

  // Save every change on the device. A blank state never replaces saved data unless the user asked for it.
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (writable) {
      const r = writeLocal(storeKey, S, { force: force.current });
      if (!r.ok && r.reason === 'failed') setWarn('Couldn’t save on this device: storage is full or blocked. Your changes still sync to your account while you’re online. Export a backup in Settings.');
    }
    force.current = false;
    if (pushAfter.current) { pushAfter.current = false; sync.forcePush(); }
  }, [S]);

  useEffect(() => {
    try { navigator.storage && navigator.storage.persist && navigator.storage.persist().catch(() => {}); } catch (e) { /* ignore */ }
    const roll = () => { const t = today(); if (t !== lastToday.current) { lastToday.current = t; setDate(t); } }; // always today, rolls over at midnight
    const other = e => { if (e.key === storeKey && e.newValue) { try { const n = normalize(JSON.parse(e.newValue)); setS(p => (JSON.stringify(p) === JSON.stringify(n) ? p : n)); } catch (_) { /* ignore */ } } };
    document.addEventListener('visibilitychange', roll); window.addEventListener('storage', other);
    const t = setInterval(roll, 60000);
    return () => { document.removeEventListener('visibilitychange', roll); window.removeEventListener('storage', other); clearInterval(t); };
  }, []);

  const update = fn => { setS(prev => { const next = clone(prev); fn(next); return next; }); sync.changed(); };
  const replace = next => { force.current = true; pushAfter.current = true; setS(next); };
  const switchTab = t => { setTab(t); window.scrollTo({ top: 0 }); };
  const go = (t, what) => { switchTab(t); if (t === 'progress') setProgView(what || 'body'); else if (t === 'food' || t === 'train') setIntent(what || null); };
  const goSettings = () => switchTab('settings');
  const clearIntent = () => setIntent(null);

  const downloadRaw = () => { try { const raw = localStorage.getItem(storeKey) || ''; const url = URL.createObjectURL(new Blob([raw], { type: 'application/json' })); const a = document.createElement('a'); a.href = url; a.download = 'ascension-unreadable-data.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 4000); } catch (e) { /* ignore */ } };
  const deleted = async () => {
    clearAccountData(user.id);
    try { await id.logout(); } catch (e) { /* session already gone */ }
    onLogout(true);
  };

  useBackLayer(() => switchTab('home'), tab !== 'home' && !redo);

  const fresh = !hasContent(S);
  if (fresh && !sync.ready && online) return <Loading />;
  if ((fresh && !S.profile.onboarded) || redo) return <Onboarding S={S} update={update} redo={redo} onDone={() => { if (redo) setRedo(false); else setTab('home'); window.scrollTo(0, 0); }} />;

  const props = { S, update, date, u, online, go, goSettings };
  const titles = { home: 'Today', food: 'Food', train: 'Train', progress: 'Progress', settings: 'Settings' };
  const syncIcon = !online ? ['CloudOff', 'Offline, changes saved on this device', 'text-amber-300'] : sync.status === 'error' || sync.status === 'conflict' ? ['TriangleAlert', 'Sync problem', 'text-red-300'] : sync.status === 'syncing' ? ['RefreshCw', 'Syncing', 'text-zinc-400 spin'] : ['Cloud', 'Synced', 'text-zinc-500'];

  return (
    <div className="min-h-screen bg-black">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[80] btn btn-p">Skip to content</a>
      <header className="safe-top sticky top-0 z-30 bg-black/90 backdrop-blur-md border-b border-zinc-900 lg:pl-60">
        <div className="max-w-xl mx-auto px-3 h-[60px] flex items-center gap-1">
          <h1 className="t-h2 flex-1 pl-2 !text-[19px]">{titles[tab]}</h1>
          <button className="icon-btn" aria-label={syncIcon[1]} title={syncIcon[1]} onClick={goSettings}><Icon name={syncIcon[0]} size={19} className={syncIcon[2]} /></button>
        </div>
        {S.active && tab !== 'train' && <button className="w-full bg-white text-black font-semibold min-h-[44px] text-sm fade" onClick={() => switchTab('train')}>Workout in progress: {S.active.name} →</button>}
      </header>

      <div className="lg:pl-60"><main id="main" className="max-w-xl mx-auto px-4 pt-5 lg:pt-8" style={{ paddingBottom: 'calc(180px + env(safe-area-inset-bottom))' }}>
        {!online && <Banner icon="WifiOff" kind="info">You’re offline. Everything you log is saved on this device and syncs when you reconnect. Barcode lookup and AI features need a connection.</Banner>}
        {!writable && boot.status === 'corrupt' && <Banner kind="err" action={<div className="flex flex-wrap gap-2"><button className="btn btn-sm" onClick={downloadRaw}>Download it</button><button className="btn btn-sm" onClick={() => { if (confirm('Save new changes on this device? The unreadable data will be replaced. Download it first if you need it.')) { setWritable(true); force.current = true; setS(s => clone(s)); } }}>Save on this device anyway</button></div>}>Saved data on this device couldn’t be read, and there was no room to copy it aside. It hasn’t been touched. New changes are only synced to your account until you choose.</Banner>}
        {warn && <Banner onClose={() => setWarn('')}>{warn}</Banner>}
        {online && sync.status === 'error' && <Banner kind="err" action={<button className="btn btn-sm" onClick={sync.syncNow}>Retry sync</button>}>{sync.error} Your data is safe on this device.</Banner>}
        <Boundary key={tab}>
          <div key={tab} className="screen">
            {tab === 'home' && <Home {...props} />}
            {tab === 'food' && <Food {...props} intent={intent} clearIntent={clearIntent} />}
            {tab === 'train' && <Train {...props} intent={intent} clearIntent={clearIntent} />}
            {tab === 'progress' && <Progress {...props} view={progView} setView={setProgView} />}
            {tab === 'settings' && <Settings {...props} replace={replace} user={user} onLogout={() => onLogout(false)} sync={sync} api={api} onAccountDeleted={deleted} onRedoSetup={() => { setRedo(true); window.scrollTo(0, 0); }} />}
          </div>
        </Boundary>
      </main></div>

      {tab === 'home' && !S.restEnd && <button aria-label="Quick add" className="fixed z-40 right-4 lg:right-8 lg:!bottom-8 w-16 h-16 rounded-full bg-white text-black shadow-[0_8px_30px_rgba(0,0,0,.6)] flex items-center justify-center transition-transform active:scale-95 sheet" style={{ bottom: 'calc(88px + env(safe-area-inset-bottom))' }} onClick={() => setQuick(true)}><Icon name="Plus" size={28} strokeWidth={2.5} /></button>}
      <RestBanner S={S} update={update} />
      <Toaster />

      <nav aria-label="Main" className="safe-bot fixed bottom-0 inset-x-0 z-40 bg-black/95 backdrop-blur-md border-t border-zinc-900 lg:top-0 lg:right-auto lg:w-60 lg:border-t-0 lg:border-r lg:pt-6">
        <div className="hidden lg:flex items-center gap-3 px-5 mb-8"><img src="/icons/apple-touch-icon.png" alt="" className="w-9 h-9 rounded-xl" /><span className="font-semibold tracking-[.18em] text-sm">ASCENSION</span></div>
        <div className="max-w-xl mx-auto grid grid-cols-5 lg:grid-cols-1 lg:gap-1 lg:px-3">
          {TABS.map(([tid, label, icon]) =>
            <button key={tid} aria-current={tab === tid ? 'page' : undefined} onClick={() => { setIntent(null); switchTab(tid); }}
              className={'flex flex-col lg:flex-row items-center lg:justify-start justify-center gap-1 lg:gap-3 h-[64px] lg:h-12 lg:px-4 lg:rounded-xl text-[11px] lg:text-[15px] transition-colors ' + (tab === tid ? 'text-white font-semibold lg:bg-zinc-900' : 'text-zinc-400 hover:text-zinc-200')}>
              <Icon name={icon} size={23} strokeWidth={tab === tid ? 2.3 : 1.8} />{label}
            </button>)}
        </div>
      </nav>

      {quick && <QuickAdd S={S} update={update} date={date} go={go} onClose={() => setQuick(false)} />}
      {sync.conflict && <ConflictDialog S={S} conflict={sync.conflict} resolve={sync.resolve} />}
    </div>
  );
}

export default function AuthGate() {
  const [phase, setPhase] = useState('loading'), [user, setUser] = useState(null), [notice, setNotice] = useState(null), [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let off = () => {}, alive = true;
    (async () => {
      restoreSessionCookie();
      let cb = null;
      try { cb = await id.handleAuthCallback(); }
      catch (e) { if (/token|expired|invalid/i.test(e?.message || '')) setNotice({ ok: false, text: 'That link has expired or was already used. Request a new one.' }); }
      let u = null; try { u = await id.getUser(); } catch (e) { /* signed out */ }
      if (!alive) return;
      setUser(u && u.id ? u : null);
      if (cb?.type === 'recovery' && u) setPhase('recovery');
      else setPhase('ready');
      if (cb?.type === 'confirmation') toast('Email confirmed. Welcome to Ascension!');
      try { off = id.onAuthChange((ev, u2) => { if (ev === id.AUTH_EVENTS.LOGOUT) setUser(null); else if ((ev === id.AUTH_EVENTS.LOGIN) && u2) setUser(u2); }); } catch (e) { /* ignore */ }
    })().catch(() => alive && setPhase('error'));
    return () => { alive = false; try { off(); } catch (e) { /* ignore */ } };
  }, [attempt]);
  useEffect(() => { if (phase !== 'loading') { const s = document.getElementById('splash'); if (s) { s.classList.add('out'); setTimeout(() => s.remove(), 400); } } }, [phase]);

  const logout = async wasDeleted => {
    if (!wasDeleted) { try { await id.logout(); } catch (e) { /* ignore */ } }
    setUser(null); setNotice(wasDeleted ? { ok: true, text: 'Your account and all of its data were deleted.' } : null); window.scrollTo(0, 0);
  };
  if (phase === 'loading') return null;
  if (phase === 'error') return <BootError onRetry={() => { setPhase('loading'); setAttempt(a => a + 1); }} />;
  if (phase === 'recovery') return <NewPassword onDone={u => { if (u) setUser(u); setPhase('ready'); toast('Password updated'); }} onSkip={() => setPhase('ready')} />;
  if (!user) return <><AuthScreen notice={notice} onUser={u => { setNotice(null); setUser(u); }} /><Toaster /></>;
  return <Boundary><App key={user.id} user={user} onLogout={logout} /></Boundary>;
}
