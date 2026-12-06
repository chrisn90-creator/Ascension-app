import { fmt, round, num } from './core.js';

// Everything is stored in imperial units (lb, in, mi) so the saved data format never changes.
// These helpers only convert at the edges: what is shown and what is typed.
export const LB_PER_KG = 2.20462262;
export const CM_PER_IN = 2.54;
export const KM_PER_MI = 1.609344;

export function unitsOf(S) {
  const m = S?.settings?.units === 'metric';
  const toW = lb => (m ? num(lb) / LB_PER_KG : num(lb));
  const toLen = inch => (m ? num(inch) * CM_PER_IN : num(inch));
  const toDist = mi => (m ? num(mi) * KM_PER_MI : num(mi));
  // Input helpers: blank stays blank so optional fields stay optional.
  const inp = (v, f, d = 2) => (v === '' || v == null ? '' : round(f(v), d));
  return {
    metric: m,
    w: m ? 'kg' : 'lb',
    len: m ? 'cm' : 'in',
    dist: m ? 'km' : 'mi',
    pace: m ? 'min/km' : 'min/mile',
    toW, toLen, toDist,
    fw: lb => fmt(toW(lb)),
    fd: mi => fmt(toDist(mi)),
    flen: inch => fmt(toLen(inch)),
    // Display <-> stored for inputs
    wIn: lb => inp(lb, toW),
    wOut: v => (v === '' ? '' : m ? num(v) * LB_PER_KG : num(v)),
    lenIn: inch => inp(inch, toLen, 1),
    lenOut: v => (v === '' ? '' : m ? num(v) / CM_PER_IN : num(v)),
    dIn: mi => inp(mi, toDist),
    dOut: v => (v === '' ? '' : m ? num(v) / KM_PER_MI : num(v)),
    paceOf: minPerMile => (m ? minPerMile / KM_PER_MI : minPerMile),
  };
}
