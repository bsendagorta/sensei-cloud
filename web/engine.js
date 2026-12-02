import { efforts, learnK, learnRepFactor, levelAt, days, addDays } from './core.js';
// Puente entre los datos de la nube y el motor «Sensei te conoce» (conoce.js, el mismo de la app del Mac).
// Solo para objetivos con las pruebas de AENA: el motor conoce sus seis pruebas y su baremo.
const AENA = ['bench', 'pull', 'rope', 'flex', 'speed', 'endurance'];
export const conoceReady = (tests) => !!globalThis.SeinseiConoce && tests.length > 0 && tests.every((t) => AENA.includes(t.key));

function macBase(acts, well) {
  return {
    sessions: acts.map((x) => ({ id: String(x.id), date: x.date, name: x.name, type: x.type, minutes: x.minutes, distance: x.distance, hr: x.hr, time: x.time, maxHr: x.maxHr, aerobicTE: x.aerobicTE, anaerobicTE: x.anaerobicTE, load: x.load, teLabel: x.teLabel })),
    laps: acts.flatMap((x) => (x.laps ?? []).map((l, i) => ({ ...l, id: String(x.id), date: l.date ?? x.date, lap: l.lap ?? i + 1 }))),
    sets: acts.flatMap((x) => (x.sets ?? []).map((s) => ({ ...s, id: String(x.id), date: s.date ?? x.date }))),
    wellness: { days: well.map((w) => w.data ?? w) },
  };
}
const macSessions = (sessions) => sessions.map((s) => ({ id: s.local_id ?? s.id, date: s.date, time: s.time, status: s.status, name: s.name, type: s.type, garminId: s.garmin_id ?? null,
  blocks: (s.blocks ?? []).map((b) => ({ ...b, exercises: (b.exercises ?? []).map((e) => ({ ...e, reps: e.result ?? e.reps ?? '' })) })) }));
export function conoceModel(athlete, { controls, sessions, acts, well }, now) {
  const C = globalThis.SeinseiConoce; if (!C) return null;
  const base = macBase(acts, well);
  const state = {
    examDate: athlete.exam_date ?? null,
    controls: controls.map((c) => ({ id: c.id, test: c.test_key, value: Number(c.value), date: c.date, protocol: 'nube', notes: `${c.notes ?? ''}${c.estimated ? ' · estimado' : ''}` })),
    sessions: macSessions(sessions),
  };
  try { return C.model(base, state, now); } catch (e) { console.warn('Sensei te conoce:', e); return null; }
}

// ── Qué te ayuda y qué te penaliza, para cualquier objetivo ──
// Rendimiento de cada sesión medida = tu nivel previsto ese día (solo con datos anteriores) ÷ lo que hiciste. 1 = a tu nivel.
// Se mide en series de calidad y en carreras/controles, no en rodajes suaves (que no buscan rendimiento).
// Solo datos de Garmin y de la app: los de Strava no entran en el aprendizaje (condiciones de su API).
const RACE = /carrera|race|test|control|competi|10k|5k|media marat|marat[oó]n|triat|duatl|crono|simulacro/i;
const median = (xs) => { const v = [...xs].sort((a, b) => a - b), m = v.length >> 1; return v.length ? (v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2) : null; };
function enduranceItems(acts, ctx, C, now) {
  const effs = efforts(acts), out = [], bySession = new Map();
  for (const e of effs) { if (!(e.src === 'serie' || (e.src === 'actividad' && RACE.test(e.name ?? '')))) continue; const k = `${e.id}`; if (!bySession.has(k)) bySession.set(k, []); bySession.get(k).push(e); }
  const K = {}, RF = {};
  for (const sp of ['run', 'bike', 'swim']) { K[sp] = learnK(effs.filter((e) => e.src !== 'serie'), sp, now, 365).k; RF[sp] = learnRepFactor(effs, sp, K[sp], now).f; }
  for (const [id, es] of bySession) {
    const date = es[0].date, sp = es[0].sport, prior = effs.filter((x) => x.date < date);
    const sc = es.map((e) => { const l = levelAt(prior, sp, e.d, K[sp], addDays(date, -1), 42, RF[sp]); return l ? l.eq / (e.t * (e.src === 'serie' ? RF[sp] : 1)) : null; }).filter((x) => x != null && x > 0.7 && x < 1.3);
    if (!sc.length) continue;
    const c = C.context(date, id, ctx);
    out.push({ date, id, score: median(sc), flags: c.flags, vars: c.vars, src: 'resistencia' });
  }
  // Más datos, antes: cada carrera continua al aire libre con pulso también es una medida, por su eficiencia aeróbica
  // (metros por minuto ÷ pulso medio) frente a su propia mediana de las 6 semanas anteriores. 1 = como siempre.
  // Lo mismo en bici (salidas de 10 km o más) y en natación (400 m o más), cada deporte comparado consigo mismo.
  const spOf = (a) => { const t = a.type ?? ''; return /run/.test(t) && !/track|treadmill/.test(t) ? 'run' : /cycl|bik|ride/.test(t) && !/indoor|virtual/.test(t) ? 'bike' : /swim/.test(t) ? 'swim' : null; };
  const minD = { run: 3000, bike: 10000, swim: 400 };
  const eff = acts.filter((a) => spOf(a) && Number.isFinite(a.hr) && a.hr > 80 && Number.isFinite(a.distance) && a.distance >= minD[spOf(a)]
    && Number.isFinite(a.minutes) && a.minutes >= 10 && !(a.laps ?? []).some((l) => /RECOVERY|REST/i.test(l.intensity ?? '')) && !bySession.has(String(a.id)))
    .map((a) => ({ a, sp: spOf(a), e: a.distance / a.minutes / a.hr }));
  for (const { a, sp, e } of eff) {
    const prior = eff.filter((x) => x.sp === sp && x.a.date < a.date && x.a.date >= addDays(a.date, -42)).map((x) => x.e);
    if (prior.length < 3) continue;
    const sc = e / median(prior); if (!(sc > 0.8 && sc < 1.2)) continue;
    const c = C.context(a.date, a.id, ctx);
    out.push({ date: a.date, id: a.id, score: sc, flags: c.flags, vars: c.vars, src: 'eficiencia', sport: sp });
  }
  return out.sort((x, y) => (x.date < y.date ? -1 : 1));
}
// Lo esperable según la fisiología (para avisar cuando un resultado con pocos datos sale al revés y probablemente sea casualidad).
const EXPECT = { sleepH: 1, sleepScore: 1, shortSleep: -1, hrvDev: 1, lowHrv: -1, restBefore: 1, readiness: 1, lowReady: -1, bbWake: 1, rhrDev: -1, load3: -1, load3tl: -1, prevLoad: -1, prevMin: -1, prevAnTE: -1, musLegs: -1, musUpper: -1, musOver: -1, daysSince: 1 };
export function learning({ acts, well, sessions }, D, now) {
  const C = globalThis.SeinseiConoce, MU = globalThis.SenseiMuscles; if (!C) return null;
  const base = macBase(acts, well), done = macSessions(sessions.filter((s) => s.status === 'completed'));
  const loads = MU ? MU.dailyLoads({ sessions: done, activities: base.sessions, sets: base.sets }) : null;
  const ctx = { activities: base.sessions, sessions: done, sets: base.sets, days: base.wellness.days, loads };
  const perf = enduranceItems(acts, ctx, C, now); // sesiones medidas de resistencia: también alimentan el gemelo digital
  const items = D.m ? null : perf; // oposición: los factores los calcula el motor completo (dominadas, banca y series de carrera)
  const fs = items ? C.factors(items) : D.m.factors.all, R = items ? C.ridge(items) : D.m.ridge, n = items ? items.length : D.m.counts.runs + D.m.counts.strength;
  const joint = R?.active ? R.effects.filter((f) => Math.abs(f.delta) >= 0.25).slice(0, 8).map((f) => ({ ...f, conf: R.r2 >= 0.3 ? 'Patrón' : 'Indicio' })) : [];
  const seen = new Set(joint.map((f) => f.key));
  const list = [...joint, ...fs.filter((f) => !seen.has(f.key) && f.delta != null && Math.abs(f.delta) >= 1)]
    .map((f) => ({ ...f, odd: EXPECT[f.key] != null && Math.sign(f.delta) !== EXPECT[f.key] }))
    .sort((a, b) => (b.conf === 'Patrón') - (a.conf === 'Patrón') || Math.abs(b.delta) - Math.abs(a.delta));
  return { n, perf, list, ridge: R, learning: fs.filter((f) => f.delta == null).map((f) => f.label), risk: risk(acts, sessions, loads, now, MU) };
}

// ── Carga y riesgo de lesión ──
// Relación carga aguda (7 días) / crónica (28 días) con la carga de Garmin (o minutos si no hay). Referencia general:
// 0,8–1,3 zona habitual; por encima de 1,5 el riesgo de lesión sube en muchos estudios (Gabbett 2016), aunque es una guía, no una ley.
function loadOf(a) { return Number.isFinite(a.load) && a.load > 0 ? a.load : null; }
export function acwrAt(acts, date) {
  const win = (from, to) => acts.filter((a) => a.date > addDays(date, -to) && a.date <= addDays(date, -from) && !/meditation|walking|sauna/i.test((a.type ?? '') + (a.name ?? '')));
  const useLoad = win(0, 28).filter(loadOf).length >= win(0, 28).length * 0.8;
  const val = (a) => (useLoad ? loadOf(a) ?? 0 : Number.isFinite(a.minutes) ? a.minutes : 0);
  const acute = win(0, 7).reduce((s, a) => s + val(a), 0), chronic = win(0, 28).reduce((s, a) => s + val(a), 0) / 4;
  const history = acts.some((a) => a.date <= addDays(date, -21));
  return { acute, chronic, ratio: chronic > 0 && history ? acute / chronic : null, unit: useLoad ? 'carga' : 'min' };
}
function risk(acts, sessions, loads, now, MU) {
  const a = acwrAt(acts, now), prev = acwrAt(acts, addDays(now, -7));
  const ramp = prev.acute > 0 ? a.acute / prev.acute - 1 : null;
  const ms = loads && MU ? MU.state(loads, now) : null, over = ms ? Object.entries(ms).filter(([, v]) => v.level === 'over').map(([k]) => k) : [];
  const zone = a.ratio == null ? null : a.ratio > 1.5 ? 'alta' : a.ratio > 1.3 ? 'vigilar' : a.ratio < 0.8 ? 'baja' : 'ok';
  // Molestias anotadas: qué carga había antes de cada una frente al resto de sesiones con molestia anotada.
  const marked = sessions.filter((s) => s.status === 'completed' && Number.isFinite(s.pain));
  const pain = marked.filter((s) => s.pain >= 3), fine = marked.filter((s) => s.pain < 3);
  let painInfo = null;
  if (pain.length >= 2 && fine.length >= 4) {
    const r = (xs) => median(xs.map((s) => acwrAt(acts, addDays(s.date, -1)).ratio).filter(Number.isFinite));
    painInfo = { n: pain.length, m: fine.length, acwrPain: r(pain), acwrFine: r(fine), areas: [...new Set(pain.map((s) => s.pain_area).filter(Boolean))] };
  }
  return { ...a, prevAcute: prev.acute, zone, ramp, over, marked: marked.length, painN: pain.length, painInfo, recentPain: pain.filter((s) => days(s.date, now) <= 14).map((s) => ({ date: s.date, pain: s.pain, area: s.pain_area })) };
}
