// Puente entre los datos de la nube y el motor «Sensei te conoce» (conoce.js, el mismo de la app del Mac).
// Solo para objetivos con las pruebas de AENA: el motor conoce sus seis pruebas y su baremo.
const AENA = ['bench', 'pull', 'rope', 'flex', 'speed', 'endurance'];
export const conoceReady = (tests) => !!globalThis.SeinseiConoce && tests.length > 0 && tests.every((t) => AENA.includes(t.key));

export function conoceModel(athlete, { controls, sessions, acts, well }, now) {
  const C = globalThis.SeinseiConoce; if (!C) return null;
  const base = {
    sessions: acts.map((x) => ({ id: String(x.id), date: x.date, name: x.name, type: x.type, minutes: x.minutes, distance: x.distance, hr: x.hr, time: x.time, maxHr: x.maxHr, aerobicTE: x.aerobicTE, anaerobicTE: x.anaerobicTE, load: x.load, teLabel: x.teLabel })),
    laps: acts.flatMap((x) => (x.laps ?? []).map((l, i) => ({ ...l, id: String(x.id), date: l.date ?? x.date, lap: l.lap ?? i + 1 }))),
    sets: acts.flatMap((x) => (x.sets ?? []).map((s) => ({ ...s, id: String(x.id), date: s.date ?? x.date }))),
    wellness: { days: well.map((w) => w.data ?? w) },
  };
  const state = {
    examDate: athlete.exam_date ?? null,
    controls: controls.map((c) => ({ id: c.id, test: c.test_key, value: Number(c.value), date: c.date, protocol: 'nube', notes: `${c.notes ?? ''}${c.estimated ? ' · estimado' : ''}` })),
    sessions: sessions.map((s) => ({ id: s.local_id ?? s.id, date: s.date, time: s.time, status: s.status, name: s.name, type: s.type, garminId: s.garmin_id ?? null,
      blocks: (s.blocks ?? []).map((b) => ({ ...b, exercises: (b.exercises ?? []).map((e) => ({ ...e, reps: e.result ?? e.reps ?? '' })) })) })),
  };
  try { return C.model(base, state, now); } catch (e) { console.warn('Sensei te conoce:', e); return null; }
}
