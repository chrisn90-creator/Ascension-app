import { useCallback, useEffect, useRef, useState } from 'react';
import { getToken } from './auth.js';
import { clone, normalize } from './core.js';
import { hasContent, readMeta, writeMeta, stash } from './storage.js';

const ERR = (message, code) => Object.assign(new Error(message), { code });

export async function api(method, path, body) {
  if (navigator.onLine === false) throw ERR('You’re offline.', 'network');
  const token = await getToken();
  if (!token) throw ERR('Your session ended. Log out and log in again.', 'auth');
  let res;
  try {
    res = await fetch(path, {
      method,
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (e) {
    throw ERR('Could not reach the server. Check your connection.', 'network');
  }
  const json = await res.json().catch(() => ({}));
  if (res.status === 409) return { conflict: true, ...json };
  if (res.status === 401) throw ERR('Your session ended. Log out and log in again.', 'auth');
  if (res.status === 413) throw ERR('Your data is too large to sync. Export a backup and clear old chat or scans.', 'server');
  if (!res.ok) throw ERR(json.error || `The server had a problem (${res.status}). Your data is safe on this device.`, 'server');
  return json;
}

// The Gemini API key never leaves the device.
const forCloud = s => { const c = clone(s); if (c.settings) c.settings.apiKey = ''; return c; };

/**
 * Keeps one account's data in step with the cloud copy.
 * Every change is saved on the device first; the cloud copy is updated shortly after, or when the device is back online.
 * Each cloud write names the revision it was based on, so two devices can never silently overwrite each other.
 */
export function useCloudSync({ storeKey, S, adopt, localStatus }) {
  const [status, setStatus] = useState(navigator.onLine === false ? 'offline' : 'syncing');
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState(null);
  const [ready, setReady] = useState(false);
  const [syncedAt, setSyncedAt] = useState(0);

  const meta = useRef(null);
  if (meta.current === null) {
    const m = readMeta(storeKey);
    // Unreadable or empty local data must never be pushed: start from the cloud copy instead.
    if (localStatus !== 'ok') meta.current = { rev: 0, dirty: false, syncedAt: 0 };
    else meta.current = m || { rev: 0, dirty: hasContent(S), syncedAt: 0 };
  }
  const SRef = useRef(S); SRef.current = S;
  const edits = useRef(0), busy = useRef(false), again = useRef(false), timer = useRef(null), paused = useRef(false);

  const saveMeta = patch => { meta.current = { ...meta.current, ...patch }; writeMeta(storeKey, meta.current); };
  const done = () => { const t = Date.now(); saveMeta({ syncedAt: t }); setSyncedAt(t); setStatus('synced'); setError(''); };

  const takeRemote = remote => {
    const next = normalize(remote.data);
    next.settings.apiKey = SRef.current.settings.apiKey;
    adopt(next);
    saveMeta({ rev: remote.rev, dirty: false });
  };

  const run = useCallback(async ({ force = false } = {}) => {
    if (paused.current && !force) return;
    if (busy.current) { again.current = true; return; }
    if (navigator.onLine === false) { setStatus('offline'); setReady(true); return; }
    busy.current = true; setStatus('syncing');
    try {
      const m = meta.current;
      if (m.dirty || force) {
        const local = SRef.current;
        if (!hasContent(local) && !force) { saveMeta({ dirty: false }); done(); return; }
        const seq = edits.current;
        const res = await api('PUT', '/api/sync', { data: forCloud(local), baseRev: m.rev, force });
        if (res.conflict) {
          if (!hasContent(local)) takeRemote(res);
          else if (!hasContent(res.data)) { saveMeta({ rev: res.rev, dirty: true }); again.current = true; }
          else { paused.current = true; setConflict(res); setStatus('conflict'); return; }
        } else {
          saveMeta({ rev: res.rev, dirty: edits.current !== seq });
          if (edits.current !== seq) again.current = true;
        }
      } else {
        const res = await api('GET', '/api/sync');
        if (res.rev && res.rev !== m.rev && res.data) takeRemote(res);
        else if (!res.rev && hasContent(SRef.current)) { saveMeta({ dirty: true }); again.current = true; }
      }
      done();
    } catch (e) {
      setStatus(e.code === 'network' ? 'offline' : 'error');
      setError(e.message || 'Sync failed.');
    } finally {
      busy.current = false;
      setReady(true);
      if (again.current) { again.current = false; clearTimeout(timer.current); timer.current = setTimeout(() => run(), 400); }
    }
  }, [storeKey]);

  // Called after every change the user makes.
  const changed = useCallback(() => {
    edits.current++;
    if (!meta.current.dirty) saveMeta({ dirty: true });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => run(), 1500);
    if (navigator.onLine === false) setStatus('offline');
  }, [run]);

  // Replace the cloud copy even if it has content or is newer (used after erasing data or importing a backup).
  const forcePush = useCallback(() => { edits.current++; saveMeta({ dirty: true }); paused.current = false; return run({ force: true }); }, [run]);

  const resolve = useCallback(choice => {
    const remote = conflict; if (!remote) return;
    if (choice === 'cloud') { stash(storeKey, 'device-copy', SRef.current); takeRemote(remote); }
    else { stash(storeKey, 'cloud-copy', remote.data); saveMeta({ rev: remote.rev, dirty: true }); }
    paused.current = false; setConflict(null); run();
  }, [conflict, run, storeKey]);

  useEffect(() => {
    run();
    const onOnline = () => run();
    const onOffline = () => setStatus('offline');
    const onVisible = () => { if (document.visibilityState === 'visible') run(); };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisible);
    const poll = setInterval(() => { if (document.visibilityState === 'visible') run(); }, 120000);
    return () => {
      window.removeEventListener('online', onOnline); window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisible); clearInterval(poll); clearTimeout(timer.current);
    };
  }, [run]);

  return { status, error, ready, syncedAt, conflict, changed, forcePush, resolve, syncNow: () => run(), pending: () => !!meta.current.dirty };
}
