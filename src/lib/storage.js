import { normalize, defaultState, isObj, SAMPLE_ROUTINES } from './core.js';

// Storage keys keep their original names so existing saved data is found after the rename.
export const LEGACY_KEY = 'ironlog.v1';
export const userKey = id => `${LEGACY_KEY}.user.${id}`;
const metaKey = key => key + '.sync';
const SAMPLE = JSON.stringify(SAMPLE_ROUTINES);

// True when a state holds anything the user entered. Used to refuse writing a blank state over real data.
export function hasContent(s) {
  if (!isObj(s)) return false;
  const list = k => Array.isArray(s[k]) && s[k].length > 0;
  if (['weights', 'workouts', 'cardio', 'foods', 'supplements', 'customExercises', 'chat', 'bodyScans'].some(list)) return true;
  if (s.active) return true;
  if (Array.isArray(s.routines) && JSON.stringify(s.routines) !== SAMPLE) return true;
  if (isObj(s.profile) && (s.profile.onboarded || s.profile.goals || s.profile.age || s.profile.heightIn)) return true;
  return isObj(s.days) && Object.values(s.days).some(d => isObj(d) && (
    (Array.isArray(d.food) && d.food.length) || (Array.isArray(d.water) && d.water.length) || d.steps ||
    (isObj(d.sleep) && (d.sleep.bed || d.sleep.wake)) || (isObj(d.supps) && Object.keys(d.supps).length) ||
    (d.activeOverride !== '' && d.activeOverride != null)));
}

// Data saved before accounts existed goes to the first account that signs in on this device, once.
export function claimLegacyData(key) {
  try {
    if (localStorage.getItem(key) !== null) return;
    const old = localStorage.getItem(LEGACY_KEY);
    if (old === null) return;
    localStorage.setItem(key, old);
    if (localStorage.getItem(key) === old) localStorage.removeItem(LEGACY_KEY);
  } catch (e) { /* storage blocked: nothing to move */ }
}

/**
 * status:
 *  ok      – saved data loaded
 *  empty   – nothing saved yet
 *  blocked – the browser refuses storage access; nothing can be read or written
 *  corrupt – saved data could not be parsed AND could not be copied aside: the main key must not be written
 *  aside   – saved data could not be parsed but a verified copy was set aside
 */
export function readLocal(key) {
  let raw;
  try { raw = localStorage.getItem(key); } catch (e) { return { status: 'blocked', state: defaultState() }; }
  if (raw === null || raw === '') return { status: 'empty', state: defaultState() };
  try { return { status: 'ok', state: normalize(JSON.parse(raw)) }; }
  catch (e) {
    const aside = `${key}.corrupt.${Date.now()}`;
    let kept = false;
    try { localStorage.setItem(aside, raw); kept = localStorage.getItem(aside) === raw; } catch (_) { /* full */ }
    return { status: kept ? 'aside' : 'corrupt', state: defaultState() };
  }
}

/** Writes state. Unless force is set, a blank state never replaces stored data that has content or can't be read. */
export function writeLocal(key, state, { force = false } = {}) {
  try {
    if (!force && !hasContent(state)) {
      const cur = localStorage.getItem(key);
      if (cur) {
        let parsed = null;
        try { parsed = JSON.parse(cur); } catch (_) { return { ok: false, reason: 'guard' }; }
        if (hasContent(parsed)) return { ok: false, reason: 'guard' };
      }
    }
    localStorage.setItem(key, JSON.stringify(state));
    return { ok: true };
  } catch (e) {
    return { ok: false, reason: 'failed' };
  }
}

export function readMeta(key) {
  try {
    const m = JSON.parse(localStorage.getItem(metaKey(key)) || 'null');
    if (isObj(m)) return { rev: Number(m.rev) || 0, dirty: !!m.dirty, syncedAt: Number(m.syncedAt) || 0 };
  } catch (e) { /* ignore */ }
  return null;
}
export function writeMeta(key, meta) {
  try { localStorage.setItem(metaKey(key), JSON.stringify(meta)); } catch (e) { /* ignore */ }
}
export function stash(key, label, state) {
  try { localStorage.setItem(`${key}.${label}`, JSON.stringify({ savedAt: new Date().toISOString(), data: state })); } catch (e) { /* ignore */ }
}

/** Removes every local key that belongs to one account (data, sync info, set-aside copies). */
export function clearAccountData(id) {
  try {
    const prefix = userKey(id);
    const doomed = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && (k === prefix || k.startsWith(prefix + '.'))) doomed.push(k);
    }
    doomed.forEach(k => localStorage.removeItem(k));
  } catch (e) { /* ignore */ }
}
