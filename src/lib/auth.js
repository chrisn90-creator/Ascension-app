import * as id from '@netlify/identity';

export { id };

const GOTRUE_KEY = 'gotrue.user';

// The login cookie is a session cookie, so browsers drop it on restart. The session itself lives in
// localStorage; restore the cookie from it before asking who is signed in so users stay logged in.
export function restoreSessionCookie() {
  try {
    if (/(?:^|; )nf_jwt=/.test(document.cookie)) return;
    const saved = JSON.parse(localStorage.getItem(GOTRUE_KEY) || 'null');
    const t = saved && saved.token;
    if (!t || !t.access_token) return;
    const secure = location.protocol === 'https:' ? '; secure' : '';
    document.cookie = `nf_jwt=${encodeURIComponent(t.access_token)}; path=/; samesite=lax${secure}`;
    if (t.refresh_token) document.cookie = `nf_refresh=${encodeURIComponent(t.refresh_token)}; path=/; samesite=lax${secure}`;
  } catch (e) { /* storage blocked */ }
}

/** A fresh access token for calls to this site's API, or null when signed out. */
export async function getToken() {
  try { await id.refreshSession(); } catch (e) { /* offline: use the current token */ }
  try {
    const saved = JSON.parse(localStorage.getItem(GOTRUE_KEY) || 'null');
    if (saved && saved.token && saved.token.access_token) return saved.token.access_token;
  } catch (e) { /* ignore */ }
  const m = /(?:^|; )nf_jwt=([^;]*)/.exec(document.cookie);
  return m ? decodeURIComponent(m[1]) : null;
}

export function authMessage(e, mode) {
  const st = e && e.status;
  const msg = (e && e.message) || '';
  if (navigator.onLine === false) return 'You’re offline. Connect to the internet and try again.';
  if (e && e.name === 'MissingIdentityError') return 'Accounts aren’t available right now. Try again later.';
  if (/confirm/i.test(msg)) return 'Confirm your email first: open the link we sent you, then log in.';
  if (mode === 'reset') {
    if (st === 429) return 'A reset email was sent recently. Check your inbox (and spam) or try again in 15 minutes.';
    if (st === 404 || st === 422) return 'If that email has an account, a reset link is on its way.';
  }
  if (mode === 'newpw' && st === 422) return 'Use a password of at least 8 characters.';
  if (st === 401 || st === 400 || (mode === 'login' && /invalid|grant|password/i.test(msg))) return mode === 'login' ? 'Wrong email or password.' : (msg || 'Something went wrong.');
  if (st === 403) return 'New signups are turned off right now.';
  if (st === 422) return /registered|exists/i.test(msg) ? 'That email already has an account. Log in instead.' : 'Check your email and use a password of at least 8 characters.';
  if (st === 429) return 'Too many attempts. Wait a minute and try again.';
  return msg || 'Something went wrong. Check your connection and try again.';
}
