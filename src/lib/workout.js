import { uid, exInfo, pos, unlockAudio, chrono } from './core.js';

export function startWorkout(update, r, date) {
  unlockAudio();
  update(s => {
    s.active = {
      id: uid(), date, name: r ? r.name : 'Quick Workout', startedAt: Date.now(), prs: [],
      exercises: (r ? r.exercises : []).map(x => {
        const e = exInfo(s, x.exId);
        return { key: uid(), exId: x.exId, name: e.name, muscle: e.muscle, target: x.reps, rest: x.rest, note: x.note,
          sets: Array.from({ length: Math.min(20, Math.max(1, pos(x.sets) || 3)) }, () => ({ id: uid(), w: '', r: '', rpe: '', done: false })) };
      }),
    };
  });
}

// The routine after the one trained most recently, so the home screen can suggest what's next.
export function nextRoutine(S) {
  if (!S.routines.length) return null;
  const last = chrono(S.workouts).reverse().find(w => S.routines.some(r => r.name === w.name));
  if (!last) return S.routines[0];
  const i = S.routines.findIndex(r => r.name === last.name);
  return S.routines[(i + 1) % S.routines.length];
}
