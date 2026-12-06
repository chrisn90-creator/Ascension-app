import React, { useEffect, useState } from 'react';
import { Icon, Spinner, Banner, BackBar } from '../components/ui.jsx';
import { id, authMessage } from '../lib/auth.js';
import { useOnline } from '../lib/useOnline.js';

const Legal = () => (
  <p className="t-micro text-center mt-6 leading-relaxed">
    <a className="underline underline-offset-2 hover:text-zinc-200" href="/privacy">Privacy Policy</a><span aria-hidden="true"> · </span>
    <a className="underline underline-offset-2 hover:text-zinc-200" href="/terms">Terms of Use</a><br />
    Ascension is a fitness log, not medical advice.
  </p>
);

function Shell({ children, title, sub, onBack }) {
  const online = useOnline();
  return (
    <main className="min-h-screen bg-black safe-top safe-bot flex flex-col">
      <div className="w-full max-w-sm mx-auto px-5 pb-10 screen flex-1">
        {onBack ? <BackBar onBack={onBack} className="-mx-1 mb-2" /> : <div className="h-[68px]" />}
        <img src="/icons/apple-touch-icon.png" alt="" className="w-16 h-16 rounded-[18px] mx-auto mb-5" />
        <h1 className="t-title text-center mb-1">{title}</h1>
        {sub && <p className="t-cap text-center mb-8">{sub}</p>}
        {!online && <Banner icon="WifiOff">You’re offline. Connect to the internet to log in or create an account.</Banner>}
        {children}
        <Legal />
      </div>
    </main>
  );
}

export function AuthScreen({ onUser, notice }) {
  const [mode, setMode] = useState('login'), [email, setEmail] = useState(''), [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState(notice || null);
  const go = m => { setMode(m); setMsg(null); setPw(''); };
  const submit = async e => {
    e.preventDefault(); if (busy) return;
    const em = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(em)) { setMsg({ ok: false, text: 'Enter a valid email address.' }); return; }
    if (mode !== 'reset' && !pw) { setMsg({ ok: false, text: 'Enter your password.' }); return; }
    if (mode === 'signup' && pw.length < 8) { setMsg({ ok: false, text: 'Use a password of at least 8 characters.' }); return; }
    setBusy(true); setMsg(null);
    try {
      if (mode === 'reset') {
        await id.requestPasswordRecovery(em);
        setMsg({ ok: true, text: 'If that email has an account, a reset link is on its way. Open it on this device to choose a new password.' });
        return;
      }
      if (mode === 'login') { onUser(await id.login(em, pw)); return; }
      const u = await id.signup(em, pw);
      const now = await id.getUser();
      if (now) onUser(now);
      else if (u && (u.emailVerified || u.confirmedAt)) onUser(await id.login(em, pw));
      else { setMode('login'); setPw(''); setMsg({ ok: true, text: 'Account created. Open the confirmation link we emailed you, then log in. Check spam if it doesn’t arrive in a few minutes.' }); }
    } catch (err) { setMsg(mode === 'reset' && (err?.status === 404 || err?.status === 422) ? { ok: true, text: authMessage(err, 'reset') } : { ok: false, text: authMessage(err, mode) }); }
    finally { setBusy(false); }
  };
  const titles = { login: ['Welcome back', 'Log in to your Ascension account.'], signup: ['Create your account', 'Your log syncs across all your devices.'], reset: ['Reset password', 'We’ll email you a link to choose a new password.'] };
  return (
    <Shell key={mode} title={titles[mode][0]} sub={titles[mode][1]} onBack={mode === 'login' ? undefined : () => go('login')}>
      <form onSubmit={submit} noValidate>
        <label className="block mb-4"><span className="lbl">Email</span><input className="inp" type="email" inputMode="email" autoComplete="email" autoCapitalize="off" autoCorrect="off" spellCheck={false} value={email} onChange={e => setEmail(e.target.value)} /></label>
        {mode !== 'reset' && <label className="block mb-2"><span className="lbl">Password</span><input className="inp" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={pw} onChange={e => setPw(e.target.value)} />{mode === 'signup' && <span className="t-micro block mt-1.5">At least 8 characters.</span>}</label>}
        {mode === 'login' && <div className="text-right mb-3"><button type="button" className="text-sm text-zinc-300 underline underline-offset-2 min-h-[44px]" onClick={() => go('reset')}>Forgot password?</button></div>}
        {msg && <p role={msg.ok ? 'status' : 'alert'} className={'text-sm my-3 rounded-xl px-3 py-2.5 ' + (msg.ok ? 'bg-emerald-950/60 text-emerald-200' : 'bg-red-950/60 text-red-200')}>{msg.text}</p>}
        <button type="submit" className="btn btn-p w-full !min-h-[52px] mt-3" disabled={busy}>{busy ? <><Spinner />Please wait…</> : mode === 'login' ? 'Log in' : mode === 'signup' ? 'Create account' : 'Send reset link'}</button>
        {mode === 'signup' && <p className="t-micro text-center mt-3">By creating an account you agree to the Terms of Use and Privacy Policy.</p>}
      </form>
      <div className="text-center mt-6 text-sm text-zinc-400">
        {mode === 'login' ? <>New to Ascension? <button className="text-white font-semibold underline-offset-2 hover:underline min-h-[44px]" onClick={() => go('signup')}>Create an account</button></>
          : <>Have an account? <button className="text-white font-semibold underline-offset-2 hover:underline min-h-[44px]" onClick={() => go('login')}>Log in</button></>}
      </div>
    </Shell>
  );
}

export function NewPassword({ onDone, onSkip }) {
  const [pw, setPw] = useState(''), [pw2, setPw2] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const submit = async e => {
    e.preventDefault();
    if (pw.length < 8) { setErr('Use at least 8 characters.'); return; }
    if (pw !== pw2) { setErr('The passwords don’t match.'); return; }
    setBusy(true); setErr('');
    try { await id.updateUser({ password: pw }); onDone(await id.getUser()); }
    catch (e2) { setErr(authMessage(e2, 'newpw')); }
    finally { setBusy(false); }
  };
  return (
    <Shell title="Choose a new password" sub="You’re signed in. Set a new password to finish." onBack={onSkip}>
      <form onSubmit={submit} noValidate>
        <label className="block mb-4"><span className="lbl">New password</span><input className="inp" type="password" autoComplete="new-password" value={pw} onChange={e => setPw(e.target.value)} /></label>
        <label className="block mb-4"><span className="lbl">Repeat new password</span><input className="inp" type="password" autoComplete="new-password" value={pw2} onChange={e => setPw2(e.target.value)} /></label>
        {err && <p role="alert" className="text-sm mb-3 text-red-300">{err}</p>}
        <button type="submit" className="btn btn-p w-full !min-h-[52px]" disabled={busy}>{busy ? <Spinner /> : 'Save password'}</button>
      </form>
    </Shell>
  );
}

export function BootError({ onRetry }) {
  return (
    <Shell title="Can’t reach Ascension" sub="Check your connection and try again. Your saved data is not affected.">
      <button className="btn btn-p w-full" onClick={onRetry}><Icon name="RefreshCw" size={18} />Try again</button>
    </Shell>
  );
}
