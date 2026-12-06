/* Turns typed food text ("chicken breast 6 oz", "200g rice, 1 tbsp olive oil") into reviewable items.
 * Nutrition comes from Open Food Facts when it has a plausible match, otherwise from a Gemini estimate
 * (the user's own key). Values from Gemini are flagged as estimated, per nutrient. Nothing is logged here. */
import { NUTRIENTS, NKEYS, uid, num, pos, cleanN, scaleN, arr, geminiCall, offPer100 } from './core.js';

/* ---------- Units ---------- */
const MASS = { g: 1, kg: 1000, mg: 0.001, oz: 28.3495, lb: 453.592 };
const VOLUME = { ml: 1, l: 1000, 'fl oz': 29.5735, cup: 240, tbsp: 15, tsp: 5 };
const ALIASES = {
  g: 'g', gr: 'g', gram: 'g', grams: 'g', gm: 'g', kg: 'kg', kgs: 'kg', kilo: 'kg', kilos: 'kg', kilogram: 'kg', kilograms: 'kg', mg: 'mg',
  oz: 'oz', ozs: 'oz', ounce: 'oz', ounces: 'oz', lb: 'lb', lbs: 'lb', pound: 'lb', pounds: 'lb',
  ml: 'ml', mls: 'ml', milliliter: 'ml', milliliters: 'ml', millilitre: 'ml', millilitres: 'ml', l: 'l', liter: 'l', liters: 'l', litre: 'l', litres: 'l',
  'fl oz': 'fl oz', floz: 'fl oz', cup: 'cup', cups: 'cup', c: 'cup', tbsp: 'tbsp', tbs: 'tbsp', tbl: 'tbsp', tablespoon: 'tbsp', tablespoons: 'tbsp', T: 'tbsp',
  tsp: 'tsp', teaspoon: 'tsp', teaspoons: 'tsp', t: 'tsp',
  serving: 'serving', servings: 'serving', slice: 'slice', slices: 'slice', piece: 'piece', pieces: 'piece', pc: 'piece', pcs: 'piece',
  scoop: 'scoop', scoops: 'scoop', can: 'can', cans: 'can', handful: 'handful', handfuls: 'handful', each: 'each',
  large: 'large', medium: 'medium', small: 'small', whole: 'each',
};
export const UNITS = ['g', 'oz', 'lb', 'kg', 'ml', 'cup', 'tbsp', 'tsp', 'slice', 'piece', 'scoop', 'serving'];
/** Unit dropdown choices. 'each' (whole items) shows as a blank "None"; odd units read from text are kept as an option. */
export const unitChoices = u => [['', 'None'], ...(u && u !== 'each' && !UNITS.includes(u) ? [u] : []), ...UNITS];
export const unitValue = u => (u === 'each' ? '' : u || '');
export const normUnit = u => { const k = String(u || '').trim().replace(/\.$/, ''); return ALIASES[k] || ALIASES[k.toLowerCase()] || k.toLowerCase(); };
const factor = u => MASS[u] ?? VOLUME[u] ?? 0; // grams per unit (volume assumes water density)
export const isMass = u => u in MASS;

/* ---------- Text parsing (works without AI) ---------- */
const FRACTIONS = { '½': ' 1/2', '⅓': ' 1/3', '⅔': ' 2/3', '¼': ' 1/4', '¾': ' 3/4', '⅛': ' 1/8' };
const WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, half: 0.5 };
const Q = '(\\d+\\s+\\d+\\/\\d+|\\d+\\/\\d+|\\d+(?:[.,]\\d+)?|(?:a|an|one|two|three|four|five|six|half)(?=\\s))';
const UNIT_RE = Object.keys(ALIASES).sort((a, b) => b.length - a.length).map(u => u.replace(' ', '\\s?')).join('|');
const FRONT = new RegExp(`^${Q}\\s*(?:(${UNIT_RE})(?![a-z]))?\\.?\\s*(?:of\\s+)?(.+)$`, 'i');
const BACK = new RegExp(`^(.+?)[\\s,:-]+${Q}\\s*(?:(${UNIT_RE})(?![a-z]))?\\.?$`, 'i');
const qty = s => {
  s = String(s).toLowerCase().trim();
  if (s in WORDS) return WORDS[s];
  const mixed = s.match(/^(\d+)\s+(\d+)\/(\d+)$/); if (mixed) return +mixed[1] + mixed[2] / mixed[3];
  const frac = s.match(/^(\d+)\/(\d+)$/); if (frac) return frac[2] > 0 ? frac[1] / frac[2] : 0;
  return num(s);
};
const cap = s => { s = String(s || '').trim().replace(/\s+/g, ' '); return s ? s[0].toUpperCase() + s.slice(1) : ''; };

export function parseLine(line) {
  let s = String(line || '');
  Object.entries(FRACTIONS).forEach(([k, v]) => { s = s.split(k).join(v); });
  s = s.replace(/[()[\]]/g, ' ').replace(/^\s*[-*•·]+\s*/, '').replace(/^\s*\d+[.)]\s+/, '').replace(/\s+/g, ' ').trim();
  if (!s) return null;
  let m = s.match(FRONT), amount, unit, name;
  if (m) { amount = qty(m[1]); unit = m[2]; name = m[3]; }
  else if ((m = s.match(BACK))) { name = m[1]; amount = qty(m[2]); unit = m[3]; }
  else { name = s; amount = 1; unit = 'serving'; }
  const given = !!m;
  name = String(name).replace(/^(of|x)\s+/i, '').replace(/[,:-]+$/, '').trim();
  if (!name) return null;
  unit = unit ? normUnit(unit.replace(/\s+/g, ' ')) : 'each';
  if (['large', 'medium', 'small'].includes(unit)) { name = `${unit} ${name}`; unit = 'each'; }
  amount = amount > 0 ? amount : 1;
  return { name: cap(name), search: name.toLowerCase(), amount, unit, grams: factor(unit) * amount, given };
}

/* ---------- Food / Amount / Unit boxes ---------- */
const TO_LISTED = { l: ['ml', 1000], 'fl oz': ['ml', 29.5735], mg: ['g', 0.001] };
/** Reads typed text into the three boxes. Unit '' means whole items. */
export function readBoxes(text) {
  const p = parseLine(text);
  if (!p) return { name: '', amount: '', unit: '' };
  if (!p.given) return { name: p.name, amount: '', unit: '' };
  let { amount, unit } = p;
  if (TO_LISTED[unit]) { amount = Math.round(amount * TO_LISTED[unit][1] * 10) / 10; unit = TO_LISTED[unit][0]; }
  return { name: p.name, amount, unit: unitValue(unit) };
}
/** Fills defaults for blank boxes: no amount and no unit is 1 serving; a blank unit counts whole items. */
export function fromBoxes(b) {
  const name = String(b.name || '').trim();
  const amount = pos(b.amount) || 1;
  const unit = b.unit ? normUnit(b.unit) : pos(b.amount) ? 'each' : 'serving';
  return { name: cap(name), search: name.toLowerCase(), amount, unit, grams: factor(unit) * amount };
}
export const boxText = b => { const f = fromBoxes(b); return `${+f.amount.toFixed(3)} ${f.unit === 'each' ? '' : f.unit + ' '}${f.name}`.replace(/\s+/g, ' ').trim(); };
// Splits on new lines, semicolons and commas, but not decimal commas ("1,5 kg").
export const splitLines = text => String(text || '').split(/\n|;|,(?!\d)|\s+\+\s+/).map(s => s.trim()).filter(Boolean);

/* ---------- Open Food Facts text search ---------- */
const STOP = new Set(['of', 'and', 'with', 'the', 'a', 'an', 'fresh', 'plain', 'whole', 'large', 'medium', 'small', 'boneless', 'skinless']);
const stem = w => (w.length > 3 ? w.replace(/ies$/, 'y').replace(/(es|s)$/, '').replace(/e$/, '') : w);
const tokens = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/[^a-z0-9]+/).filter(w => w && !STOP.has(w)).map(stem);
const NEGATIVE = /\b(no|free|paste|spread|dip|substitute|replacer|alternative|imitation|flavou?r(ed)?|style|vegan|plant[- ]based|meatless|pudding|cake|bar|chips?|crisps?|sauce|soup|cereal)\b/i;
const brandOf = b => { const s = (Array.isArray(b) ? b[0] : String(b || '').split(',')[0]) || ''; return cap(s.replace(/^[a-z]{2}:/, '').replace(/-/g, ' ')); };
const median = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : 0; };
const cache = new Map();
const failed = () => Object.assign([], { failed: true }); // Open Food Facts errored or timed out (not cached)

async function offSearch(query) {
  const q = String(query || '').replace(/[^\p{L}\p{N}\s'&]/gu, ' ').replace(/\s+/g, ' ').trim();
  if (!q) return [];
  if (cache.has(q)) return cache.get(q);
  const want = tokens(q);
  if (!want.length) return [];
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 9000);
  let hits = [];
  try {
    const url = `https://search.openfoodfacts.org/search?q=${encodeURIComponent(q)}&langs=en&page_size=24&fields=product_name,product_name_en,brands,nutriments,serving_quantity`;
    const res = await fetch(url, { signal: ctl.signal });
    if (!res.ok) return failed();
    const body = await res.json().catch(() => null);
    if (!body) return failed();
    hits = arr(body.hits);
  } catch (e) { return failed(); }
  finally { clearTimeout(timer); }
  const valid = hits.map(h => {
    const name = String(h.product_name_en || h.product_name || '').trim();
    const have = tokens(name);
    if (!name || !want.every(w => have.includes(w)) || have.length > want.length + 4) return null;
    if (NEGATIVE.test(name) && !NEGATIVE.test(q)) return null;
    const per100 = offPer100(h.nutriments), k = per100.calories || 0;
    if (k <= 0 || k > 900) return null;
    const atwater = 4 * (per100.protein || 0) + 4 * (per100.carbs || 0) + 9 * (per100.fat || 0);
    if (atwater > 0 && Math.abs(atwater - k) / k > 0.35) return null; // inconsistent entry
    if (!atwater && k > 20) return null; // no macros at all
    return { kind: 'off', name: cap(name), brand: brandOf(h.brands), per100, serving: pos(h.serving_quantity), extra: have.length - want.length };
  }).filter(Boolean);
  // Community data is noisy: prefer entries close to the typical calorie value among matches.
  const mid = median(valid.map(v => v.per100.calories));
  const seen = new Set();
  const out = valid
    .filter(v => mid && Math.abs(v.per100.calories - mid) / mid <= 0.25)
    .sort((a, b) => a.extra - b.extra || Math.abs(a.per100.calories - mid) - Math.abs(b.per100.calories - mid))
    .filter(v => { const key = v.name.toLowerCase() + '|' + Math.round(v.per100.calories); if (seen.has(key)) return false; seen.add(key); return true; })
    .slice(0, 3);
  out.serving = median(valid.map(v => v.serving).filter(Boolean));
  cache.set(q, out);
  return out;
}

/* ---------- Gemini parsing and estimate ---------- */
async function aiParse(text, single, settings) {
  const units = NUTRIENTS.map(n => `${n.key} (${n.unit})`).join(', ');
  const prompt = `You turn a food diary note into structured foods with nutrition. ${single ? 'Treat the whole text as ONE food and return exactly one item.' : 'Return one item per ingredient or food listed, in the order given.'}
For each item:
- name: short, clean English food name. Include the preparation state when it changes nutrition (e.g. "White rice, cooked"). If the state is not stated, assume the most common way it is weighed and eaten.
- search: 1 to 3 plain words to find it in a packaged-food database (e.g. "chicken breast", "olive oil", "eggs").
- amount and unit: the quantity as written. unit is one of g, oz, lb, kg, ml, cup, tbsp, tsp, or a count word such as each, slice, piece, scoop, serving. If no quantity is given use 1 serving.
- grams: estimated total weight of that amount in grams.
- nutrients: TOTALS for that amount (not per 100 g), from standard food composition data such as USDA. Units: ${units}. vitA is mcg RAE, b9 is mcg DFE, omega3 is EPA+DHA only. Use 0 only when a nutrient is essentially absent.
If the text contains no food, return an empty items array.
Text: """${String(text).slice(0, 2000)}"""`;
  const props = { name: { type: 'STRING' }, search: { type: 'STRING' }, amount: { type: 'NUMBER' }, unit: { type: 'STRING' }, grams: { type: 'NUMBER' } };
  NKEYS.forEach(k => { props[k] = { type: 'NUMBER' }; });
  const out = await geminiCall(settings, { contents: [{ role: 'user', parts: [{ text: prompt }] }],
    schema: { type: 'OBJECT', properties: { items: { type: 'ARRAY', items: { type: 'OBJECT', properties: props, required: ['name', 'search', 'amount', 'unit', 'grams', ...NKEYS] } } }, required: ['items'] } });
  const items = arr(out.items).map(i => ({ name: cap(i.name) || 'Food', search: String(i.search || i.name || ''), amount: pos(i.amount) || 1, unit: normUnit(i.unit) || 'serving', grams: pos(i.grams), ai: { n: cleanN(i), grams: pos(i.grams) } }));
  return single ? items.slice(0, 1) : items;
}

/* ---------- Items ---------- */
const allKeys = n => Object.fromEntries(Object.keys(n).map(k => [k, true]));
const AI_OPT = { kind: 'ai', name: 'AI estimate' };

/** Recomputes nutrition from the chosen source for the item's current weight. */
export function applySource(it, sel) {
  const o = it.opts[sel], next = { ...it, sel, est: {} };
  if (!o) return { ...next, src: 'manual' };
  if (o.kind === 'ai') {
    const f = it.ai.grams && it.grams ? it.grams / it.ai.grams : it.qty / (it.ai.amount || it.qty || 1);
    next.n = scaleN(it.ai.n, f); next.est = allKeys(next.n); next.src = 'ai';
    return next;
  }
  next.src = 'off';
  if (!it.grams) { next.n = {}; return next; }
  next.n = scaleN(o.per100, it.grams / 100);
  if (it.ai) { // fill nutrients Open Food Facts doesn't report with the AI estimate
    const f = it.ai.grams ? it.grams / it.ai.grams : 1;
    Object.entries(it.ai.n).forEach(([k, v]) => { if (!next.n[k]) { next.n[k] = v * f; next.est[k] = true; } });
  }
  return next;
}

function build(p, offs) {
  const opts = [...offs, ...(p.ai ? [AI_OPT] : [])];
  let grams = p.grams;
  if (!grams && offs.serving && !factor(p.unit)) grams = offs.serving * p.amount; // "2 eggs": use a typical serving weight
  const it = { id: uid(), name: p.name, amount: p.amount, qty: p.amount, unit: p.unit, grams, n: {}, est: {}, src: 'manual', opts, sel: -1, ai: p.ai ? { ...p.ai, amount: p.amount } : null };
  if (!opts.length) return it;
  let sel = 0;
  if (p.ai && offs.length) {
    const aiK = p.ai.grams ? (p.ai.n.calories || 0) / p.ai.grams * 100 : 0, offK = offs[0].per100.calories;
    if (!grams || (aiK && Math.abs(offK - aiK) / aiK > 0.3)) sel = opts.length - 1; // the match looks like a different food: trust the estimate
  }
  return applySource(it, sel);
}

/** Looks up every food in `text`. Returns { items, notice }. `single` treats the text as one food. */
export async function lookupFoods(text, { single = false, settings, fixed }) {
  let parsed = null, notice = '', offFailed = false;
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  if (offline) notice = 'You’re offline, so nutrition can’t be looked up. Enter the values below.';
  else if (settings.apiKey && settings.apiKey.trim()) {
    try { parsed = await aiParse(text, single, settings); if (!parsed.length) parsed = null; }
    catch (e) { notice = `AI estimate unavailable: ${e.message}`; }
  }
  if (!parsed) parsed = fixed ? [fromBoxes(fixed)] : (single ? [parseLine(text)] : splitLines(text).map(parseLine)).filter(Boolean);
  else if (fixed) parsed = [alignTo(parsed[0], fromBoxes(fixed))];
  const results = [];
  for (let i = 0; i < parsed.length; i += 3) { // a few at a time to stay polite to Open Food Facts
    const chunk = parsed.slice(i, i + 3);
    results.push(...await Promise.all(chunk.map(p => (offline ? Promise.resolve([]) : offSearch(p.search || p.name)).then(offs => { if (offs.failed) offFailed = true; return build(p, offs); }))));
  }
  const hasKey = !!(settings.apiKey && settings.apiKey.trim());
  if (!offline && offFailed) {
    const manual = results.filter(r => r.src === 'manual');
    notice = (notice ? notice + ' ' : '') + (manual.length
      ? 'Open Food Facts didn’t respond, so nutrition couldn’t be looked up. Enter it manually' + (hasKey ? '.' : ', or add a Gemini key in Settings for an AI estimate.')
      : 'Open Food Facts didn’t respond, so the AI estimate is shown.');
  } else if (!offline && results.some(r => r.src === 'manual')) {
    const names = results.filter(r => r.src === 'manual').map(r => `“${r.name}”`).join(', ');
    const noKey = !(settings.apiKey && settings.apiKey.trim());
    notice = (notice ? notice + ' ' : '') + `No match found for ${names}.` + (noKey ? ' Add a Gemini key in Settings for AI estimates, or enter the values below.' : ' Enter the values below.');
  }
  return { items: results, notice };
}

/** Keeps what was typed (food, amount, unit) but uses the user's read of the box values, not the AI's. */
function alignTo(p, f) {
  let grams = f.grams;
  if (!grams) grams = p.unit === f.unit && p.amount ? p.grams * f.amount / p.amount : p.grams;
  return { ...p, amount: f.amount, unit: f.unit, grams };
}

/** A blank item for manual entry. */
export const blankItem = (name = '', b) => {
  const f = b ? fromBoxes(b) : { amount: 1, unit: 'serving', grams: 0 };
  return { id: uid(), name: b ? f.name : name, amount: f.amount, qty: f.amount, unit: f.unit, grams: f.grams, n: {}, est: {}, src: 'manual', opts: [], sel: -1, ai: null };
};
/** Same food and amount, nutrition cleared for typing in by hand. Matches stay available to pick again. */
export const toManual = it => ({ ...it, n: {}, est: {}, typed: {}, src: 'manual', sel: -1 });
/** A saved food or meal as a reviewable item at its saved portion. */
export function fromSaved(f) {
  const amount = pos(f.amount) || 1, unit = f.unit || 'serving';
  return { id: uid(), name: f.name, brand: f.brand || '', amount, qty: amount, unit, grams: factor(unit) * amount, n: scaleN(f.per || {}, amount), est: {}, src: 'saved', opts: [], sel: -1, ai: null, parts: f.items };
}

/* ---------- Editing (all return a new item) ---------- */
function regrams(it, grams) {
  if (it.grams > 0 && grams > 0) return { ...it, grams, n: scaleN(it.n, grams / it.grams) };
  if (grams > 0 && it.opts[it.sel]) return applySource({ ...it, grams }, it.sel);
  return { ...it, grams };
}
export function setAmount(it, v) {
  const a = pos(v);
  if (!a) return { ...it, amount: v };
  const r = a / (it.qty || 1);
  const next = { ...it, amount: v, qty: a };
  if (it.grams > 0) return { ...next, grams: it.grams * r, n: scaleN(it.n, r) };
  if (factor(it.unit)) return regrams(next, a * factor(it.unit));
  return { ...next, n: scaleN(it.n, r) };
}
export function setUnit(it, unit) {
  const f0 = factor(it.unit), f1 = factor(unit);
  let gpu = 0;
  if (isMass(unit)) gpu = f1;
  else if (unit in VOLUME) gpu = it.unit in VOLUME && it.grams ? (it.grams / it.qty) * (f1 / f0) : f1;
  const next = { ...it, unit };
  if (!gpu) return next; // count units: just a new label
  return regrams(next, it.qty * gpu);
}
export const setGrams = (it, v) => (pos(v) ? regrams(it, pos(v)) : { ...it, grams: 0 });
export function setNutrient(it, k, v) {
  const est = { ...it.est }; delete est[k];
  return { ...it, n: { ...it.n, [k]: v }, est };
}
/** What gets logged: nutrition per unit, so editing the amount later still scales correctly. */
export const toEntry = it => ({ name: String(it.name || '').trim() || 'Food', brand: it.brand ?? (it.src === 'off' ? it.opts[it.sel].brand || '' : ''), amount: it.qty, unit: it.unit, per: cleanN(scaleN(it.n, 1 / (it.qty || 1))) });
export const srcLabel = it => it.src === 'off' ? `Open Food Facts${it.opts[it.sel].brand ? ' · ' + it.opts[it.sel].brand : ''}` : it.src === 'ai' ? 'AI estimate' : it.src === 'saved' ? 'Saved meals' : 'Entered by you';
