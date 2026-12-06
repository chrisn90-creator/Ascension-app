import { NUTRIENTS, NKEYS, MODALITIES, cleanN, ensureDay, uid, validDate, num, pos, slug, allExercises, EX_RAW } from './core.js';

// Reads the CSV files this app exports (workout history, and nutrition & biometrics) and merges them in.
export function parseCSV(text) {
  const rows = []; let row = [], cell = '', q = false;
  const s = String(text).replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some(x => x !== '')) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell); if (row.some(x => x !== '')) rows.push(row);
  // Undo the spreadsheet-formula guard added on export.
  return rows.map(r => r.map(v => (/^'[=+\-@\t\r]/.test(v) ? v.slice(1) : v)));
}

const asObjects = rows => {
  const head = rows[0].map(h => h.trim().toLowerCase());
  return rows.slice(1).map(r => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? '').trim()])));
};
const optNum = v => (v === '' || v == null ? '' : num(v));

export function detectCSV(rows) {
  const h = (rows[0] || []).map(x => x.trim().toLowerCase());
  if (h.includes('workout_or_modality') && h.includes('exercise')) return 'workouts';
  if (h.includes('date') && h.includes('calories_kcal')) return 'nutrition';
  return null;
}

/** Returns { apply(state), summary } without changing anything until apply is called. */
export function planCSVImport(text) {
  const rows = parseCSV(text);
  if (rows.length < 2) throw new Error('That CSV file has no rows to import.');
  const kind = detectCSV(rows);
  if (!kind) throw new Error('This CSV isn’t one Ascension can read. Use a workout or nutrition CSV exported from the app.');
  const items = asObjects(rows).filter(r => validDate(r.date));
  if (!items.length) throw new Error('No rows with a valid date (YYYY-MM-DD) were found.');
  return kind === 'workouts' ? planWorkouts(items) : planNutrition(items);
}

function planWorkouts(items) {
  const groups = new Map(), cardio = [];
  items.forEach(r => {
    if (r.type === 'cardio') { cardio.push(r); return; }
    if (r.type !== 'strength' || !r.exercise) return;
    const k = [r.date, r.workout_or_modality, r.duration_min, r.calories].join('|');
    if (!groups.has(k)) groups.set(k, { date: r.date, name: r.workout_or_modality || 'Imported workout', durationMin: optNum(r.duration_min), calories: pos(r.calories), rows: [] });
    groups.get(k).rows.push(r);
  });
  const apply = s => {
    let w = 0, c = 0;
    groups.forEach(g => {
      if (s.workouts.some(x => x.date === g.date && x.name === g.name)) return;
      const exercises = [];
      g.rows.forEach(r => {
        let ex = exercises.find(e => e.name === r.exercise);
        if (!ex) {
          let info = allExercises(s).find(e => slug(e.name) === slug(r.exercise));
          if (!info) { info = { id: 'c-' + uid(), name: r.exercise, muscle: EX_RAW[r.muscle] ? r.muscle : 'Other' }; s.customExercises.unshift(info); }
          ex = { key: uid(), exId: info.id, name: info.name, muscle: r.muscle || info.muscle, sets: [] };
          exercises.push(ex);
        }
        ex.sets.push({ id: uid(), w: optNum(r.weight_lb), r: optNum(r.reps), rpe: optNum(r.rpe_rir), done: true });
      });
      s.workouts.push({ id: uid(), date: g.date, name: g.name, startedAt: 0, durationMin: g.durationMin, calories: g.calories, exercises, prs: [] });
      w++;
    });
    cardio.forEach(r => {
      const modality = MODALITIES[r.workout_or_modality] ? r.workout_or_modality : 'Other';
      if (s.cardio.some(x => x.date === r.date && x.modality === modality && num(x.minutes) === num(r.duration_min))) return;
      s.cardio.push({ id: uid(), date: r.date, modality, minutes: optNum(r.duration_min), distance: optNum(r.distance_mi), hr: optNum(r.avg_hr), calories: pos(r.calories), manual: true });
      c++;
    });
    return `Imported ${w} workout${w === 1 ? '' : 's'} and ${c} cardio session${c === 1 ? '' : 's'}. Ones already in your log were skipped.`;
  };
  return { summary: `${groups.size} workout${groups.size === 1 ? '' : 's'} and ${cardio.length} cardio session${cardio.length === 1 ? '' : 's'}`, apply };
}

function planNutrition(items) {
  const apply = s => {
    let days = 0, weights = 0;
    items.forEach(r => {
      const per = cleanN(Object.fromEntries(NUTRIENTS.map(n => [n.key, r[`${n.key}_${n.unit}`.toLowerCase()]])));
      const d = ensureDay(s, r.date);
      let touched = false;
      if (!d.food.length && NKEYS.some(k => per[k])) { d.food.push({ id: uid(), slot: 'Snacks', name: 'Imported daily total', brand: '', amount: 1, unit: 'day', per }); touched = true; }
      if (!d.water.length && pos(r.water_oz)) { d.water.push(pos(r.water_oz)); touched = true; }
      if (!d.steps && pos(r.steps)) { d.steps = pos(r.steps); touched = true; }
      if (!d.sleep.bed && !d.sleep.wake && /^\d{1,2}:\d{2}$/.test(r.bedtime) && /^\d{1,2}:\d{2}$/.test(r.wake)) {
        d.sleep = { bed: r.bedtime.padStart(5, '0'), wake: r.wake.padStart(5, '0'), quality: Math.min(5, pos(r.sleep_quality)) };
        touched = true;
      }
      if (pos(r.weight_lb) && !s.weights.some(w => w.date === r.date)) {
        s.weights.push({ id: uid(), date: r.date, weight: pos(r.weight_lb), bf: optNum(r.body_fat_pct), waist: optNum(r.waist_in) });
        weights++;
      }
      if (touched) days++;
    });
    s.weights.sort((a, b) => a.date.localeCompare(b.date));
    return `Imported ${days} day${days === 1 ? '' : 's'} of logs and ${weights} weigh-in${weights === 1 ? '' : 's'}. Days that already had entries were kept as they were.`;
  };
  return { summary: `${items.length} day${items.length === 1 ? '' : 's'} of nutrition and body data`, apply };
}
