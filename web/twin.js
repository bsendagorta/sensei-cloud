// Gemelo digital del deportista: un modelo de cómo responde CADA deportista a la carga, aprendido de sus datos.
// Piezas (todas con datos de Garmin y de la app; nunca de Strava):
//  1. Carga diaria: la de Garmin; si falta, TRIMP de Banister con su FC media, su FC en reposo y su FC máxima, calibrado a la escala de Garmin.
//  2. Forma, fitness y fatiga (modelo impulso-respuesta de Banister). Las constantes de tiempo y los pesos se AJUSTAN a cada
//     deportista con sus sesiones medidas y se validan dejando una fuera. Si el ajuste no mejora a «predecir su media», se dice y
//     se usan los valores estándar (42 y 7 días) solo para describir la forma, nunca para prometer rendimiento.
//  3. Respuesta medida a cada tipo de sesión: cómo cambian su VFC y su pulso en reposo a la mañana siguiente y cuántos días tarda en volver.
//  4. Fisiología: FC en reposo, FC máxima observada, VFC frente a su línea base, eficiencia aeróbica (velocidad por latido) con su tendencia,
//     y ritmos y velocidades estimados con su curva distancia–tiempo personal.
//  5. Factores extra que se ponen a prueba con sus datos: la forma del día y la fase lunar (que casi seguro no influye: se mide, no se supone).
import { addDays, days, efforts, learnK, learnRepFactor, levelAt, hms } from './core.js';

const valid = (x) => typeof x === 'number' && Number.isFinite(x);
const median = (xs) => { const v = xs.filter(valid).sort((a, b) => a - b), m = v.length >> 1; return v.length ? (v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2) : null; };
const mean = (xs) => { const v = xs.filter(valid); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
const sd = (xs) => { const v = xs.filter(valid), m = mean(v); return v.length > 1 ? Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / (v.length - 1)) : null; };
const NOT_TRAINING = /meditation|breathwork|sauna|walking|yoga_?nidra/i;

// ── Fase lunar (algoritmo astronómico simple: mes sinódico desde la luna nueva del 6-1-2000 18:14 UTC) ──
export function moon(date) {
  const syn = 29.530588853, ref = Date.UTC(2000, 0, 6, 18, 14), t = Date.parse(date + 'T12:00:00Z');
  const age = (((t - ref) / 864e5) % syn + syn) % syn, illum = (1 - Math.cos((2 * Math.PI * age) / syn)) / 2;
  const name = age < 1.85 || age > 27.68 ? 'Luna nueva' : age < 5.54 ? 'Creciente' : age < 9.23 ? 'Cuarto creciente' : age < 12.92 ? 'Gibosa creciente'
    : age < 16.61 ? 'Luna llena' : age < 20.30 ? 'Gibosa menguante' : age < 23.99 ? 'Cuarto menguante' : 'Menguante';
  return { age, illum, name, full: Math.abs(age - syn / 2) <= 2, nueva: age <= 2 || age >= syn - 2 };
}

// ── 1. Carga diaria ──
function hrBase(well, acts) {
  const rhr = median(well.slice(-60).map((w) => (w.data ?? w).restingHeartRate)) ?? null;
  const obs = acts.filter((a) => valid(a.maxHr) && a.maxHr > 120 && a.maxHr < 230).map((a) => a.maxHr).sort((a, b) => b - a);
  const hrMax = obs.length >= 3 ? obs[Math.min(2, obs.length - 1)] : obs[0] ?? null; // la 3.ª más alta: evita picos falsos del sensor
  return { rhr, hrMax };
}
function trimp(a, rhr, hrMax, female) {
  if (!valid(a.minutes) || !valid(a.hr) || !valid(rhr) || !valid(hrMax) || hrMax <= rhr) return null;
  const x = Math.max(0, Math.min(1, (a.hr - rhr) / (hrMax - rhr)));
  return a.minutes * x * (female ? 0.86 * Math.exp(1.67 * x) : 0.64 * Math.exp(1.92 * x));
}
export function loadSeries(acts, well, female, from, to) {
  const { rhr, hrMax } = hrBase(well, acts), pairs = [];
  for (const a of acts) { const t = trimp(a, rhr, hrMax, female); if (valid(a.load) && a.load > 0 && t > 0) pairs.push(a.load / t); }
  const scale = median(pairs) ?? 1, perMin = {};
  // Carga por minuto típica de cada tipo de actividad, para estimar las sesiones planificadas.
  for (const a of acts) if (valid(a.minutes) && a.minutes > 5) { const l = valid(a.load) && a.load > 0 ? a.load : trimp(a, rhr, hrMax, female) * scale; if (valid(l)) (perMin[kindOf(a.type)] ??= []).push(l / a.minutes); }
  const lpm = Object.fromEntries(Object.entries(perMin).map(([k, v]) => [k, median(v)]));
  const byDay = new Map(); let est = 0, tot = 0;
  for (const a of acts) {
    if (a.date < from || a.date > to || NOT_TRAINING.test(a.type ?? '')) continue;
    let l = valid(a.load) && a.load > 0 ? a.load : null;
    if (l == null) { const t = trimp(a, rhr, hrMax, female); l = t != null ? t * scale : valid(a.minutes) && lpm[kindOf(a.type)] ? a.minutes * lpm[kindOf(a.type)] : null; if (l != null) est++; }
    if (l == null) continue; tot++;
    byDay.set(a.date, (byDay.get(a.date) ?? 0) + l);
  }
  return { byDay, rhr, hrMax, scale, lpm, estimated: est, total: tot };
}
export function kindOf(type = '') {
  const t = String(type).toLowerCase();
  if (/swim|natac/.test(t)) return 'natación';
  if (/cycl|bik|ride|bici/.test(t)) return 'bici';
  if (/track|pista|interval|series/.test(t)) return 'carrera de calidad';
  if (/run|carrera|rodaje|trail/.test(t)) return 'carrera';
  if (/strength|fuerza|gym|gimnasio/.test(t)) return 'fuerza';
  return 'otra';
}

// ── 2. Banister: fitness (τ1), fatiga (τ2), forma = fitness − fatiga ──
function filter(byDay, from, to, t1, t2) {
  const out = new Map(); let f = 0, g = 0; const e1 = Math.exp(-1 / t1), e2 = Math.exp(-1 / t2);
  for (let d = from; d <= to; d = addDays(d, 1)) { const w = byDay.get(d) ?? 0; f = f * e1 + w * (1 - e1); g = g * e2 + w * (1 - e2); out.set(d, { fit: f, fat: g }); }
  return out;
}
// Mínimos cuadrados p = a + b1·fit − b2·fat (b1, b2 ≥ 0) con «dejar uno fuera».
function fit3(rows) {
  const solve = (R) => { const X = R.map((r) => [1, r.fit, -r.fat]), y = R.map((r) => r.p); const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], b = [0, 0, 0];
    X.forEach((x, i) => { for (let p = 0; p < 3; p++) { b[p] += x[p] * y[i]; for (let q = 0; q < 3; q++) A[p][q] += x[p] * x[q]; } });
    for (let p = 1; p < 3; p++) A[p][p] += 1e-6 * (A[p][p] || 1); // estabilidad numérica
    const M = A.map((r, i) => [...r, b[i]]); for (let c = 0; c < 3; c++) { let p = c; for (let r = c + 1; r < 3; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r; [M[c], M[p]] = [M[p], M[c]]; const dv = M[c][c]; if (Math.abs(dv) < 1e-12) return null; for (let k = c; k < 4; k++) M[c][k] /= dv; for (let r = 0; r < 3; r++) if (r !== c) { const f = M[r][c]; for (let k = c; k < 4; k++) M[r][k] -= f * M[c][k]; } }
    const [a, b1, b2] = M.map((r) => r[3]); return b1 >= 0 && b2 >= 0 ? { a, b1, b2 } : null; };
  const all = solve(rows); if (!all) return null;
  let err = 0; for (let i = 0; i < rows.length; i++) { const m = solve(rows.filter((_, j) => j !== i)); if (!m) return null; err += Math.abs(rows[i].p - (m.a + m.b1 * rows[i].fit - m.b2 * rows[i].fat)); }
  return { ...all, loo: err / rows.length };
}
export function banister(byDay, perf, from, to) {
  const base = perf.length ? perf.reduce((s, x) => s + x.score, 0) / perf.length : null;
  const naive = perf.length > 1 ? perf.reduce((s, x, i) => { const m = (base * perf.length - x.score) / (perf.length - 1); return s + Math.abs(x.score - m); }, 0) / perf.length : null;
  let best = null;
  if (perf.length >= 8) for (const t1 of [28, 35, 42, 50, 60]) for (const t2 of [4, 5, 7, 9, 12, 15]) {
    if (t2 >= t1) continue; const s = filter(byDay, from, to, t1, t2);
    const rows = perf.map((x) => ({ p: x.score, ...(s.get(addDays(x.date, -1)) ?? { fit: 0, fat: 0 }) }));
    const m = fit3(rows); if (m && (!best || m.loo < best.loo)) best = { t1, t2, ...m };
  }
  const ok = best && naive != null && best.loo < naive * 0.85;
  let range = null;
  if (ok) { const s = filter(byDay, from, to, best.t1, best.t2), r = perf.map((x) => s.get(addDays(x.date, -1))).filter(Boolean); range = { fit: [Math.min(...r.map((x) => x.fit)), Math.max(...r.map((x) => x.fit))], fat: [Math.min(...r.map((x) => x.fat)), Math.max(...r.map((x) => x.fat))] }; }
  return { t1: ok ? best.t1 : 42, t2: ok ? best.t2 : 7, k: ok ? { a: best.a, b1: best.b1, b2: best.b2 } : null, validated: !!ok, range, n: perf.length, loo: best?.loo ?? null, naive };
}

// ── 3. Respuesta medida de su cuerpo a cada tipo de sesión (VFC y pulso en reposo a la mañana siguiente) ──
function responses(acts, well) {
  const W = new Map(well.map((w) => [w.date ?? (w.data ?? w).date, w.data ?? w]));
  const base = (d, key) => mean([...Array(7)].map((_, i) => W.get(addDays(d, -1 - i))?.[key]));
  const out = {};
  for (const a of acts) {
    if (NOT_TRAINING.test(a.type ?? '') || !valid(a.minutes) || a.minutes < 15) continue;
    const k = kindOf(a.type), next = W.get(addDays(a.date, 1)), b = base(a.date, 'hrvNight'), br = base(a.date, 'restingHeartRate');
    if (!next) continue; const r = (out[k] ??= { n: 0, hrv: [], rhr: [], back: [] });
    if (valid(next.hrvNight) && valid(b) && b > 0) { r.hrv.push(next.hrvNight / b - 1);
      let back = null; for (let i = 1; i <= 5; i++) { const w = W.get(addDays(a.date, i)); if (valid(w?.hrvNight) && w.hrvNight >= b * 0.97) { back = i; break; } } if (back != null) r.back.push(back); }
    if (valid(next.restingHeartRate) && valid(br)) r.rhr.push(next.restingHeartRate - br);
    r.n++;
  }
  return Object.entries(out).filter(([, r]) => r.hrv.length >= 3 || r.rhr.length >= 3)
    .map(([k, r]) => ({ kind: k, n: r.n, hrv: r.hrv.length >= 3 ? median(r.hrv) : null, nHrv: r.hrv.length, rhr: r.rhr.length >= 3 ? median(r.rhr) : null, back: r.back.length >= 3 ? median(r.back) : null }))
    .sort((a, b) => (a.hrv ?? 0) - (b.hrv ?? 0));
}

// ── 4. Fisiología y ritmos ──
function slope(pts) { // regresión lineal con error típico: devuelve pendiente por día y t
  const n = pts.length; if (n < 6) return null; const mx = mean(pts.map((p) => p.x)), my = mean(pts.map((p) => p.y));
  const sxx = pts.reduce((s, p) => s + (p.x - mx) ** 2, 0); if (!sxx) return null; const b = pts.reduce((s, p) => s + (p.x - mx) * (p.y - my), 0) / sxx;
  const res = pts.reduce((s, p) => s + (p.y - (my + b * (p.x - mx))) ** 2, 0), se = Math.sqrt(res / (n - 2) / sxx);
  return { b, t: se > 0 ? b / se : 0, n, my };
}
function physiology(acts, well, now) {
  const W = well.map((w) => w.data ?? w).filter((w) => w.date <= now).sort((a, b) => (a.date < b.date ? -1 : 1));
  const last = (n, key) => W.filter((w) => days(w.date, now) < n).map((w) => w[key]);
  const hrv7 = mean(last(7, 'hrvNight')), hrv60 = mean(last(60, 'hrvNight')), hrvSd = sd(last(60, 'hrvNight'));
  const rhr7 = mean(last(7, 'restingHeartRate')), rhr60 = mean(last(60, 'restingHeartRate'));
  const rhrTrend = slope(W.filter((w) => days(w.date, now) < 90 && valid(w.restingHeartRate)).map((w) => ({ x: -days(w.date, now), y: w.restingHeartRate })));
  const hrvTrend = slope(W.filter((w) => days(w.date, now) < 90 && valid(w.hrvNight)).map((w) => ({ x: -days(w.date, now), y: w.hrvNight })));
  // Eficiencia aeróbica: metros por minuto divididos por la FC media, en carreras continuas de 3 km o más (sin series).
  const runs = acts.filter((a) => /run/.test(a.type ?? '') && !/track|treadmill/.test(a.type ?? '') && valid(a.hr) && a.hr > 90 && valid(a.distance) && a.distance >= 3000 && valid(a.minutes) && a.minutes >= 15
    && !(a.laps ?? []).some((l) => /RECOVERY|REST/i.test(l.intensity ?? '')) && days(a.date, now) <= 180 && days(a.date, now) >= 0);
  const eff = runs.map((a) => ({ x: -days(a.date, now), y: a.distance / a.minutes / a.hr, date: a.date }));
  const effTrend = slope(eff);
  const { hrMax } = hrBase(well, acts);
  return { hrv7, hrv60, hrvSd, rhr7, rhr60, rhrTrend, hrvTrend, hrMax, eff: { n: eff.length, now: effTrend ? effTrend.my + effTrend.b * 0 : mean(eff.map((e) => e.y)), trend: effTrend } };
}
function paces(acts, now, gm) {
  const effs = efforts(acts), out = {};
  // Ancla medida por el reloj: el umbral láctico de Garmin equivale a su ritmo sostenible durante 1 hora.
  const anchors = gm?.lt?.pace ? [{ sport: 'run', date: gm.lt.date || now, d: 3600 / gm.lt.pace * 1000, t: 3600, src: 'umbral', name: 'Umbral láctico (Garmin)' }] : [];
  const at = (sp, D) => { const k = learnK(effs.filter((e) => e.src !== 'serie'), sp, now, 180, sp === 'run' ? anchors : []), f = learnRepFactor(effs, sp, k.k, now).f, l = levelAt(effs, sp, D, k.k, now, 56, f);
    return l ? { secs: l.eq, k: k.k, learned: k.learned, from: l.from, anchored: sp === 'run' && anchors.length > 0 && k.learned } : null; };
  const r5 = at('run', 5000), r10 = at('run', 10000), r21 = at('run', 21097);
  if (r10) { // umbral ≈ ritmo sostenible 1 h: se resuelve con su exponente personal
    const D60 = 10000 * Math.pow(3600 / r10.secs, 1 / r10.k);
    out.run = { k: r10.k, learned: r10.learned, anchored: r10.anchored, from: r10.from, r5: r5?.secs ?? null, r10: r10.secs, r21: r21?.secs ?? null, threshold: 3600 / D60 * 1000 };
  }
  const b40 = at('bike', 40000); if (b40) out.bike = { kmh: 40000 / b40.secs * 3.6, t40: b40.secs };
  const s15 = at('swim', 1500), s4 = at('swim', 400); if (s15) out.swim = { per100: s15.secs / 15, css: s4 && s15 ? (1500 - 400) / (s15.secs - s4.secs) : null };
  return out;
}

// ── Modelo completo ──
export function twin({ acts, well, sessions }, perf, now, opts = {}) {
  const from = addDays(now, -400), horizon = opts.until && opts.until > now ? opts.until : addDays(now, 21), to = horizon < addDays(now, 120) ? horizon : addDays(now, 120);
  const L = loadSeries(acts, well, opts.female, from, now);
  const hasData = L.total > 0;
  // El modelo se ajusta con las sesiones de calidad, con todas (incluida la eficiencia de los rodajes) o solo con la eficiencia,
  // y se queda el que mejor acierta dejando una fuera respecto a suponer la media. Si ninguno acierta, se dice.
  const usable = perf.filter((p) => p.date > addDays(from, 42)), sets = [usable.filter((p) => p.src !== 'eficiencia'), usable, usable.filter((p) => p.src === 'eficiencia')];
  const fits = sets.map((x, i) => [x, ['calidad', 'todas', 'eficiencia'][i]]).filter(([x]) => x.length >= 8).map(([x, set]) => ({ ...banister(L.byDay, x, from, now), set }));
  const B = fits.filter((f) => f.validated).sort((a, b) => a.loo / a.naive - b.loo / b.naive)[0] ?? fits[0] ?? banister(L.byDay, usable, from, now);
  // Proyección con lo ya planificado (carga estimada de cada sesión por sus minutos y la carga por minuto típica de ese tipo).
  const fut = new Map(L.byDay), planned = [];
  for (const s of sessions.filter((s) => s.status === 'planned' && s.date > now && s.date <= to)) {
    const lpm = L.lpm[kindOf(s.type)] ?? L.lpm[kindOf(s.name)] ?? median(Object.values(L.lpm)); const l = valid(s.minutes) && valid(lpm) ? s.minutes * lpm : null;
    if (l != null) { fut.set(s.date, (fut.get(s.date) ?? 0) + l); planned.push({ date: s.date, name: s.name, load: l }); }
  }
  for (const r of opts.routine ?? []) { // semana deportiva fija (hockey, barre…): cuenta como carga real
    for (let d = addDays(now, 1); d <= to; d = addDays(d, 1)) if (((new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7) === r.day) { const l = valid(r.minutes) ? r.minutes * (L.lpm.otra ?? median(Object.values(L.lpm)) ?? 1) : null; if (l) fut.set(d, (fut.get(d) ?? 0) + l); }
  }
  const S = filter(fut, from, to, B.t1, B.t2), series = [];
  for (let d = addDays(now, -42); d <= to; d = addDays(d, 1)) { const x = S.get(d); series.push({ date: d, fit: x.fit, fat: x.fat, form: x.fit - x.fat, load: fut.get(d) ?? 0, future: d > now }); }
  // Solo se predice rendimiento dentro del rango de fitness y fatiga en el que se ha medido al deportista: fuera de él sería extrapolar.
  const inside = (x) => { const r = B.range; if (!r) return false; const m = (lo, hi) => (hi - lo) * 0.1; return x.fit >= r.fit[0] - m(...r.fit) && x.fit <= r.fit[1] + m(...r.fit) && x.fat >= r.fat[0] - m(...r.fat) && x.fat <= r.fat[1] + m(...r.fat); };
  const today = S.get(now), perfAt = (d) => { if (!B.k) return null; const x = S.get(addDays(d, -1)); return x && inside(x) ? B.k.a + B.k.b1 * x.fit - B.k.b2 * x.fat : null; };
  const fwd = series.filter((x) => x.future && days(now, x.date) <= 21), peak = fwd.length ? fwd.reduce((a, b) => (b.form > a.form ? b : a)) : null;
  // Cómo te afecta cada entrenamiento reciente: fatiga ahora, y cuándo su efecto neto pasa a ser positivo.
  const k1 = B.k?.b1 ?? 1, k2 = B.k?.b2 ?? 2, cross = Math.log(k2 / k1) / (1 / B.t2 - 1 / B.t1);
  const recent = acts.filter((a) => !NOT_TRAINING.test(a.type ?? '') && days(a.date, now) <= 10 && days(a.date, now) >= 0).sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 8)
    .map((a) => ({ date: a.date, name: a.name, kind: kindOf(a.type), load: valid(a.load) && a.load > 0 ? a.load : null, positiveFrom: valid(cross) && cross > 0 ? addDays(a.date, Math.round(cross)) : null }));
  // Factores extra puestos a prueba: forma del día y fase lunar.
  const byId = new Map(acts.map((a) => [String(a.id), a]));
  const extra = perf.map((p) => { const x = S.get(addDays(p.date, -1)), m = moon(p.date), w = byId.get(String(p.id))?.weather;
    return { score: p.score, flags: { lunaLlena: m.full, lunaNueva: m.nueva, calor: valid(w?.temp) ? w.temp >= 24 : undefined }, vars: { forma: x ? x.fit - x.fat : null, luna: m.illum * 100, temp: valid(w?.temp) ? w.temp : null, humedad: valid(w?.humidity) ? w.humidity : null } }; });
  return { hasData, load: L, banister: B, today: today ? { fit: today.fit, fat: today.fat, form: today.fit - today.fat } : null, series, planned, peak,
    perfNow: perfAt(now), perfAt, recent, seq: sequences(acts, well, perf), cross: valid(cross) && cross > 0 ? cross : null, responses: responses(acts, well), phys: physiology(acts, well, now), paces: paces(acts, now, opts.gm), extraItems: extra, moonToday: moon(now) };
}

// Mismo análisis que Conoce (mediana por encima/debajo, o con/sin) para los factores extra.
const pearson = (xs, ys) => { const mx = mean(xs), my = mean(ys); let a = 0, b = 0, c = 0; xs.forEach((x, i) => { a += (x - mx) * (ys[i] - my); b += (x - mx) ** 2; c += (ys[i] - my) ** 2; }); return b && c ? a / Math.sqrt(b * c) : null; };
export function extraFactors(items) {
  const out = [], FL = { lunaLlena: 'Luna llena (±2 días)', lunaNueva: 'Luna nueva (±2 días)', calor: 'Calor (24 °C o más)' }, VA = { forma: ['Forma del día (fitness − fatiga)', ''], luna: ['Iluminación de la luna', '%'], temp: ['Temperatura', '°C'], humedad: ['Humedad', '%'] };
  for (const k of Object.keys(FL)) { const y = items.filter((i) => i.flags[k] === true), n = items.filter((i) => i.flags[k] === false), ok = y.length >= 2 && n.length >= 2;
    out.push({ key: k, kind: 'flag', label: FL[k], yes: y.length, no: n.length, n: y.length + n.length, delta: ok ? (median(y.map((i) => i.score)) - median(n.map((i) => i.score))) * 100 : null, conf: !ok ? 'Aprendiendo' : Math.min(y.length, n.length) >= 6 ? 'Patrón' : 'Indicio' }); }
  for (const k of Object.keys(VA)) { const p = items.filter((i) => valid(i.vars[k])); if (p.length < 4) { out.push({ key: k, kind: 'var', label: VA[k][0], n: p.length, delta: null, conf: 'Aprendiendo' }); continue; }
    const xs = p.map((i) => i.vars[k]), cut = median(xs), hi = p.filter((i) => i.vars[k] > cut), lo = p.filter((i) => i.vars[k] <= cut), r = pearson(xs, p.map((i) => i.score));
    out.push({ key: k, kind: 'var', label: VA[k][0], unit: VA[k][1], n: p.length, cut, r, delta: hi.length && lo.length ? (median(hi.map((i) => i.score)) - median(lo.map((i) => i.score))) * 100 : null, conf: p.length >= 15 && Math.abs(r ?? 0) >= 0.5 ? 'Patrón' : 'Indicio' }); }
  return out;
}
export { hms };

// ── Métricas que calcula Garmin (se muestran como lo que son: estimaciones de Garmin, no medidas de Sensei) ──
const STATUS = { PRODUCTIVE: 'Productivo', MAINTAINING: 'Mantenimiento', RECOVERY: 'Recuperación', UNPRODUCTIVE: 'Improductivo', DETRAINING: 'Desentrenamiento', PEAKING: 'En pico de forma', OVERREACHING: 'Sobrecarga', STRAINED: 'Forzado', NO_STATUS: 'Sin estado' };
const BALANCE = { AEROBIC_LOW_SHORTAGE: 'le falta volumen aeróbico suave', AEROBIC_HIGH_SHORTAGE: 'le falta trabajo aeróbico intenso', ANAEROBIC_SHORTAGE: 'le falta trabajo anaeróbico', BALANCED: 'equilibrada',
  AEROBIC_LOW_FOCUS: 'centrada en aeróbico suave', AEROBIC_HIGH_FOCUS: 'centrada en aeróbico intenso', ANAEROBIC_FOCUS: 'centrada en anaeróbico' };
export function garminMetrics(rows) {
  const latest = (k) => rows.filter((r) => r.kind === k).sort((a, b) => (a.date < b.date ? 1 : -1))[0]?.data ?? null, out = {};
  const mm = rows.filter((r) => r.kind === 'maxmet').flatMap((r) => (Array.isArray(r.data) ? r.data : [r.data]));
  const vo2 = new Map(); for (const x of mm) { const g = x?.generic; if (g?.calendarDate && valid(g.vo2MaxPreciseValue ?? g.vo2MaxValue)) vo2.set(g.calendarDate, g.vo2MaxPreciseValue ?? g.vo2MaxValue); }
  const ts = latest('training_status'); const recent = ts?.mostRecentVO2Max?.generic; if (recent?.calendarDate && valid(recent.vo2MaxPreciseValue)) vo2.set(recent.calendarDate, recent.vo2MaxPreciseValue);
  const vs = [...vo2].sort((a, b) => (a[0] < b[0] ? -1 : 1));
  if (vs.length) { const last = vs[vs.length - 1], ago = vs.filter(([d]) => d <= addDays(last[0], -90)).pop(); out.vo2 = { value: last[1], date: last[0], before: ago ? { value: ago[1], date: ago[0] } : null, series: vs }; }
  const st = ts ? Object.values(ts.mostRecentTrainingStatus?.latestTrainingStatusData ?? {})[0] : null;
  if (st) { const ph = String(st.trainingStatusFeedbackPhrase ?? '').replace(/_\d+$/, ''); const a = st.acuteTrainingLoadDTO ?? {};
    out.status = { label: STATUS[ph] ?? null, acute: a.dailyTrainingLoadAcute ?? null, chronic: a.dailyTrainingLoadChronic ?? null, ratio: a.dailyAcuteChronicWorkloadRatio ?? null, acwr: a.acwrStatus ?? null }; }
  const lb = ts ? Object.values(ts.mostRecentTrainingLoadBalance?.metricsTrainingLoadBalanceDTOMap ?? {})[0] : null;
  if (lb) out.balance = { text: BALANCE[lb.trainingBalanceFeedbackPhrase] ?? null, low: lb.monthlyLoadAerobicLow, high: lb.monthlyLoadAerobicHigh, anaer: lb.monthlyLoadAnaerobic,
    lowT: [lb.monthlyLoadAerobicLowTargetMin, lb.monthlyLoadAerobicLowTargetMax], highT: [lb.monthlyLoadAerobicHighTargetMin, lb.monthlyLoadAerobicHighTargetMax], anaerT: [lb.monthlyLoadAnaerobicTargetMin, lb.monthlyLoadAnaerobicTargetMax] };
  const rp = latest('race_predictions'); if (rp && (rp.time5K || rp.time10K)) out.race = { r5: rp.time5K ?? null, r10: rp.time10K ?? null, r21: rp.timeHalfMarathon ?? null, r42: rp.timeMarathon ?? null };
  const lt = latest('lactate'); const sh = lt?.speed_and_heart_rate;
  if (sh && valid(sh.speed) && sh.speed > 0) out.lt = { pace: 1000 / (sh.speed * 10), hr: sh.heartRate ?? null, date: String(sh.calendarDate ?? '').slice(0, 10), power: lt?.power?.functionalThresholdPower ?? null };
  const en = latest('endurance'); if (en && valid(en.overallScore)) out.endurance = { score: en.overallScore, level: en.overallScore >= en.classificationLowerLimitElite ? 'élite' : en.overallScore >= en.classificationLowerLimitSuperior ? 'superior' : en.overallScore >= en.classificationLowerLimitExpert ? 'experto' : en.overallScore >= en.classificationLowerLimitWellTrained ? 'muy entrenado' : en.overallScore >= en.classificationLowerLimitTrained ? 'entrenado' : 'intermedio' };
  const ftp = latest('ftp'); if (ftp && valid(ftp.functionalThresholdPower)) out.ftp = { watts: ftp.functionalThresholdPower, date: String(ftp.calendarDate ?? '').slice(0, 10) };
  const body = latest('body'); const wl = body?.dateWeightList?.[0]; if (wl && valid(wl.weight)) out.weight = { kg: wl.weight / 1000, date: wl.calendarDate };
  return out;
}

// ── Historia completa de forma, para detectar picos (deportistas del estudio) ──
export function formHistory(acts, well, female, t1 = 42, t2 = 7) {
  const ds = acts.map((a) => a.date).filter(Boolean).sort(); if (!ds.length) return { series: [], peaks: [] };
  const from = ds[0], to = ds[ds.length - 1] > todayStr() ? ds[ds.length - 1] : todayStr();
  const L = loadSeries(acts, well, female, from, to), S = filter(L.byDay, from, to, t1, t2), series = [];
  for (let d = from; d <= to; d = addDays(d, 1)) { const x = S.get(d); series.push({ date: d, fit: x.fit, fat: x.fat, form: x.fit - x.fat, load: L.byDay.get(d) ?? 0 }); }
  // Picos de forma: máximos locales de fitness (lo construido) con ventana de ±21 días, por encima de su mediana.
  const fits = series.map((x) => x.fit), medFit = median(fits) ?? 0, peaks = [];
  for (let i = 21; i < series.length - 1; i++) {
    const w = series.slice(Math.max(0, i - 21), Math.min(series.length, i + 22)), x = series[i];
    if (x.fit > medFit && x.fit >= Math.max(...w.map((y) => y.fit)) && (!peaks.length || days(peaks[peaks.length - 1].date, x.date) > 28)) peaks.push(x);
  }
  return { series, peaks, from, to };
}
const todayStr = () => new Date().toISOString().slice(0, 10);

// ── Combinaciones y orden de entrenamientos: qué le sienta mejor ──
// Para cada sesión medida (rendimiento frente a su nivel) se mira qué hizo antes: el día anterior, dos días antes y, si es
// doble sesión, qué hizo antes ese mismo día. Para cada día entrenado se mira además cómo amaneció su VFC al día siguiente
// según la combinación de ese día. Así se comparan escenarios: nadar el lunes y correr el martes frente a al revés, doble
// sesión frente a sesión única, etc. Solo se dan como resultado los escenarios con datos suficientes.
const KIND_SHORT = (a) => { const k = kindOf(a?.type); return k === 'carrera de calidad' ? 'series' : k; };
export function sequences(acts, well, perf) {
  const byDay = new Map(); for (const a of acts) { if (NOT_TRAINING.test(a.type ?? '') || !(a.minutes >= 10)) continue; (byDay.get(a.date) ?? byDay.set(a.date, []).get(a.date)).push(a); }
  for (const xs of byDay.values()) xs.sort((x, y) => String(x.time ?? '').localeCompare(String(y.time ?? '')));
  const kindsOn = (d) => [...new Set((byDay.get(d) ?? []).map(KIND_SHORT))];
  const byId = new Map(acts.map((a) => [String(a.id), a]));
  const groups = new Map(), add = (key, label, target, score) => { const g = groups.get(key) ?? { key, label, target, xs: [] }; g.xs.push(score); groups.set(key, g); };
  for (const p of perf) {
    const a = byId.get(String(p.id)); if (!a) continue;
    const tgt = KIND_SHORT(a), d1 = kindsOn(addDays(p.date, -1)), d2 = kindsOn(addDays(p.date, -2));
    const same = (byDay.get(p.date) ?? []).filter((x) => String(x.id) !== String(p.id) && String(x.time ?? '') < String(a.time ?? '~'));
    const prev = d1.length ? d1 : ['descanso'];
    for (const k of prev) add(`d1:${k}>${tgt}`, `${cap(k)} el día anterior → ${tgt}`, tgt, p.score);
    add(`d1n:${d1.length > 1 ? 'doble' : d1.length ? 'una' : 'nada'}>${tgt}`, `${d1.length > 1 ? 'Doble sesión' : d1.length ? 'Una sesión' : 'Descanso'} el día anterior → ${tgt}`, tgt, p.score);
    for (const k of d2.length ? d2 : ['descanso']) add(`d2:${k}>${tgt}`, `${cap(k)} dos días antes → ${tgt}`, tgt, p.score);
    if (same.length) for (const x of same) add(`same:${KIND_SHORT(x)}>${tgt}`, `${cap(KIND_SHORT(x))} antes el mismo día → ${tgt}`, tgt, p.score);
    else add(`single>${tgt}`, `Sesión única ese día → ${tgt}`, tgt, p.score);
  }
  // Base de comparación: todas las sesiones medidas del mismo tipo
  const base = new Map(); for (const p of perf) { const t = KIND_SHORT(byId.get(String(p.id))); (base.get(t) ?? base.set(t, []).get(t)).push(p.score); }
  const perfOut = [...groups.values()].filter((g) => g.xs.length >= 3).map((g) => { const b = median(base.get(g.target) ?? []), m = median(g.xs);
    return { ...g, n: g.xs.length, delta: b ? (m / b - 1) * 100 : null, conf: g.xs.length >= 8 ? 'Patrón' : 'Indicio', nBase: (base.get(g.target) ?? []).length }; })
    .filter((g) => g.delta != null && g.n < g.nBase).sort((x, y) => y.delta - x.delta);
  // Recuperación: VFC de la mañana siguiente según la combinación del día
  const W = new Map(well.map((w) => [w.date ?? (w.data ?? w).date, w.data ?? w]));
  const rec = new Map();
  for (const [d, xs] of byDay) {
    const next = W.get(addDays(d, 1))?.hrvNight, b = mean([...Array(7)].map((_, i) => W.get(addDays(d, -1 - i))?.hrvNight));
    if (!valid(next) || !valid(b) || b <= 0) continue;
    const combo = xs.map(KIND_SHORT).join(' + '), key = xs.length > 1 ? combo : xs[0] ? KIND_SHORT(xs[0]) : null; if (!key) continue;
    (rec.get(key) ?? rec.set(key, []).get(key)).push(next / b - 1);
  }
  const recOut = [...rec].filter(([, v]) => v.length >= 3).map(([k, v]) => ({ combo: k, n: v.length, hrv: median(v), double: k.includes(' + ') })).sort((x, y) => y.hrv - x.hrv);
  return { perf: perfOut, recovery: recOut };
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// ── Escenarios: qué entrenamiento le precede y cómo rinde (orden, combinaciones y dobles sesiones) ──
// Para cada sesión medida (series, controles, carreras y rodajes con pulso) se mira qué hizo el día anterior y qué hizo antes ese
// mismo día, y se compara su rendimiento (frente a su propio nivel) por escenario. También cómo queda su VFC a la mañana siguiente
// según la combinación de entrenos del día (p. ej. natación + carrera). Solo cuenta lo medido; con pocas sesiones se marca como indicio.
export function scenarios(acts, well, perf) {
  const train = acts.filter((a) => !NOT_TRAINING.test(a.type ?? '') && valid(a.minutes) && a.minutes >= 10);
  const byDate = new Map(); for (const a of train) (byDate.get(a.date) ?? byDate.set(a.date, []).get(a.date)).push(a);
  const main = (xs) => { if (!xs?.length) return 'descanso'; const k = new Map(); for (const a of xs) k.set(kindOf(a.type), (k.get(kindOf(a.type)) ?? 0) + (valid(a.load) ? a.load : a.minutes)); return [...k].sort((x, y) => y[1] - x[1])[0][0]; };
  const byId = new Map(acts.map((a) => [String(a.id), a])), cells = new Map(), base = new Map();
  const add = (key, target, ctx, kind, score) => { const c = cells.get(key) ?? { target, ctx, kind, xs: [] }; c.xs.push(score); cells.set(key, c); };
  for (const p of perf) {
    const a = byId.get(String(p.id)); if (!a) continue;
    const target = kindOf(a.type); (base.get(target) ?? base.set(target, []).get(target)).push(p.score);
    const yest = main(byDate.get(addDays(a.date, -1))), two = main(byDate.get(addDays(a.date, -2)));
    add(`${target}|ayer|${yest}`, target, yest, 'ayer', p.score);
    add(`${target}|2d|${two}+${yest}`, target, `${two} → ${yest}`, 'dos días', p.score);
    const before = (byDate.get(a.date) ?? []).filter((x) => x !== a && (x.time ?? '') < (a.time ?? '99'));
    add(`${target}|hoy|${before.length ? main(before) : 'nada'}`, target, before.length ? main(before) : 'nada antes', 'mismo día', p.score);
  }
  const out = [];
  for (const c of cells.values()) {
    const b = median(base.get(c.target) ?? []); if (b == null || c.xs.length < 2) continue;
    out.push({ target: c.target, ctx: c.ctx, kind: c.kind, n: c.xs.length, delta: (median(c.xs) - b) * 100, conf: c.xs.length >= 6 ? 'Patrón' : c.xs.length >= 3 ? 'Indicio' : 'Pocos datos' });
  }
  // VFC de la mañana siguiente según la combinación de entrenos del día
  const W = new Map(well.map((w) => [(w.data ?? w).date, w.data ?? w])), combos = new Map();
  for (const [d, xs] of byDate) {
    const next = W.get(addDays(d, 1))?.hrvNight, b = mean([...Array(7)].map((_, i) => W.get(addDays(d, -1 - i))?.hrvNight));
    if (!valid(next) || !valid(b) || b <= 0) continue;
    const ks = [...new Set(xs.sort((x, y) => ((x.time ?? '') < (y.time ?? '') ? -1 : 1)).map((x) => kindOf(x.type)))], key = ks.join(' + ');
    (combos.get(key) ?? combos.set(key, []).get(key)).push(next / b - 1);
  }
  const recovery = [...combos].filter(([, v]) => v.length >= 2).map(([k, v]) => ({ combo: k, double: k.includes('+'), n: v.length, hrv: median(v) })).sort((x, y) => x.hrv - y.hrv);
  return { cells: out.sort((x, y) => x.target.localeCompare(y.target) || y.delta - x.delta), recovery };
}
