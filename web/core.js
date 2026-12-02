// Lógica sin pantalla: notas, nivel, previsión y fechas. Se usa en la app y en los tests (node).
// Mismo principio que Sensei 2.5: un control real vale más que una estimación y no se suponen mejoras no demostradas.

export const TEMPLATES = {
  aena_h: {
    name: 'Bombero AENA · hombres',
    tests: [
      { key: 'bench', name: 'Press de banca', unit: 'reps', at5: 28, at10: 40, protocol: '30 s · 40 kg' },
      { key: 'pull', name: 'Dominadas', unit: 'reps', at5: 15, at10: 25, protocol: '30 s' },
      { key: 'rope', name: 'Trepa de cuerda', unit: 's', at5: 12, at10: 5, protocol: '6 m' },
      { key: 'flex', name: 'Flexibilidad', unit: 'cm', at5: 17, at10: 38, protocol: 'Protocolo de la convocatoria' },
      { key: 'speed', name: 'Velocidad 60 m', unit: 's', at5: 10, at10: 7.5, protocol: '60 m desde parado' },
      { key: 'endurance', name: 'Fondo 1500 m', unit: 'min:s', at5: 371, at10: 277, protocol: '1500 m continuos' },
    ],
  },
  custom: { name: 'Personalizada (vacía)', tests: [] },
};

export const SESSION_TYPES = {
  strength_training: 'Fuerza', running: 'Carrera', track_running: 'Pista', cycling: 'Bici', swimming: 'Natación', rope: 'Cuerda', other: 'Otro',
};

const valid = (x) => typeof x === 'number' && Number.isFinite(x);
export const lowerIsBetter = (t) => t.at10 < t.at5;

// Nota lineal entre la marca del 5 y la del 10 (para AENA coincide con puntos × 10/6). Sin tope inferior, tope 10.
export function nota(t, v) {
  if (!valid(v) || t.at10 === t.at5) return null;
  return Math.min(10, 5 + (5 * (v - t.at5)) / (t.at10 - t.at5));
}

export function fmtValue(t, v) {
  if (!valid(v)) return '—';
  if (t.unit === 'min:s') { const s = Math.round(v * 10) / 10, m = Math.floor(s / 60), r = s - m * 60; return `${m}:${r < 10 ? '0' : ''}${r.toFixed(1).replace('.', ',').replace(',0', '')}`; }
  const d = t.unit === 'reps' ? 0 : t.unit === 'cm' ? 0 : 2;
  return v.toLocaleString('es-ES', { maximumFractionDigits: d }) + ' ' + t.unit;
}

// «4:37» o «4:37,5» → segundos; «8,51» → 8.51.
export function parseValue(t, text) {
  const s = String(text ?? '').trim().replace(',', '.');
  if (t.unit === 'min:s') { const m = /^(\d+):(\d{1,2}(?:\.\d+)?)$/.exec(s); if (m) return Number(m[1]) * 60 + Number(m[2]); }
  const n = Number(s);
  return Number.isFinite(n) && s !== '' ? n : null;
}

export const days = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
export const addDays = (d, n) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
export const monday = (d) => { const t = new Date(d + 'T12:00:00Z'); return addDays(d, -((t.getUTCDay() + 6) % 7)); };
export const todayISO = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());

// Nivel de una prueba: el último control real; si solo hay estimados, el último estimado (marcado como tal).
// Tendencia: solo con 2 o más controles reales separados 14 días o más (últimos 120 días). Hacia el examen cuenta la mitad
// y solo si es de mejora.
export function level(t, controls, now, exam) {
  const cs = controls.filter((c) => c.test_key === t.key && c.date <= now).sort((a, b) => a.date.localeCompare(b.date));
  if (!cs.length) return null;
  const real = cs.filter((c) => !c.estimated), last = real.at(-1) ?? cs.at(-1);
  const recent = real.filter((c) => days(c.date, now) <= 120);
  let slope = null;
  if (recent.length >= 2 && days(recent[0].date, recent.at(-1).date) >= 14) {
    const xs = recent.map((c) => days(recent[0].date, c.date) / 7), ys = recent.map((c) => Number(c.value));
    const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length;
    const den = xs.reduce((a, x) => a + (x - mx) ** 2, 0);
    slope = den ? xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0) / den : null;
  }
  const value = Number(last.value), weeks = exam ? Math.max(0, days(now, exam) / 7) : 0;
  const improving = valid(slope) && (lowerIsBetter(t) ? slope < 0 : slope > 0);
  const examValue = improving ? value + slope * weeks * 0.5 : value;
  const need = weeks ? (t.at10 - value) / weeks : null;
  const onTrack = valid(slope) && weeks ? (lowerIsBetter(t) ? slope <= need : slope >= need) : null;
  return { value, date: last.date, estimated: !!last.estimated, n: cs.length, slope, nota: nota(t, value), examNota: nota(t, examValue), onTrack, history: cs };
}

// Lo que falta para el 10, en la unidad de la prueba.
export function gapText(t, v) {
  if (!valid(v)) return '';
  const short = lowerIsBetter(t) ? v - t.at10 : t.at10 - v;
  if (short <= 0) return 'En el 10';
  if (t.unit === 'reps') return `Faltan ${Math.ceil(short - 0.05)} rep.`;
  if (t.unit === 'cm') return `Faltan ${Math.round(short)} cm`;
  if (t.unit === 'min:s') return `Bajar ${Math.round(short)} s`;
  return `Bajar ${short.toLocaleString('es-ES', { maximumFractionDigits: 2 })} s`;
}

export function summary(tests, controls, now, exam) {
  const rows = tests.slice().sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0)).map((t) => ({ t, l: level(t, controls, now, exam) }));
  const known = rows.filter((r) => r.l && r.l.nota !== null);
  const avg = known.length ? known.reduce((a, r) => a + Math.min(10, r.l.nota), 0) / known.length : null;
  const weakest = known.slice().sort((a, b) => a.l.nota - b.l.nota)[0] ?? null;
  const stale = rows.filter((r) => !r.l || days(r.l.date, now) > 21);
  return { rows, avg, weakest, stale };
}

// Validación de una sesión antes de guardarla (mismo formato de bloques que Sensei 2.5).
export function validateSession(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s.date ?? '')) throw Error('Fecha no válida.');
  if (!String(s.name ?? '').trim()) throw Error('Pon un nombre a la sesión (p. ej. «Pista · 6 × 1000 a 3:40»).');
  if (!['planned', 'completed'].includes(s.status)) throw Error('Estado no válido.');
  if (s.time && !/^\d{2}:\d{2}$/.test(s.time)) throw Error('Hora no válida (hh:mm).');
  for (const b of s.blocks ?? []) {
    if (!Array.isArray(b.exercises)) throw Error('Bloque no válido.');
    if (!(b.rounds >= 1 && b.rounds <= 50)) throw Error('Rondas: entre 1 y 50.');
  }
  return s;
}

// ── Cómo aprende la previsión ──
// Para cada control real (desde el segundo), qué habría previsto la app el día anterior con lo que sabía entonces
// (desde el control anterior: último control + tendencia medida, amortiguada a la mitad y solo si es de mejora), y cuánto se equivocó.
// Así se ve si la previsión acierta más a medida que hay más controles. No inventa datos: sin 2 controles no hay nada que comprobar.
export function backtest(t, controls) {
  const real = controls.filter((c) => c.test_key === t.key && !c.estimated).sort((a, b) => a.date.localeCompare(b.date));
  const out = [];
  for (let i = 1; i < real.length; i++) {
    const c = real[i], l = level(t, real.slice(0, i), real[i - 1].date, c.date);
    if (!l) continue;
    const actual = Number(c.value), predicted = l.examNota != null ? valueFromNota(t, l.examNota, l.value) : l.value;
    const err = nota(t, actual) - nota(t, predicted);
    out.push({ date: c.date, predicted, actual, errNota: err, usedTrend: valid(l.slope), known: i });
  }
  const mae = (xs) => (xs.length ? xs.reduce((a, x) => a + Math.abs(x.errNota), 0) / xs.length : null);
  const half = Math.floor(out.length / 2);
  return { rows: out, mae: mae(out), early: out.length >= 4 ? mae(out.slice(0, half)) : null, late: out.length >= 4 ? mae(out.slice(half)) : null };
}
function valueFromNota(t, n, fallback) {
  if (n == null || n >= 10) return fallback; // por encima del 10 la nota satura: uso la marca
  return t.at5 + ((n - 5) * (t.at10 - t.at5)) / 5;
}

// ── Estado de hoy a partir del reloj (Garmin) ──
// Compara la noche con la base de la última semana: VFC, pulso en reposo, sueño y Body Battery al despertar.
export function readiness(wellness, now) {
  const ws = wellness.filter((w) => w.date <= now).sort((a, b) => a.date.localeCompare(b.date));
  const last = ws.at(-1); if (!last) return null;
  const d = last.data ?? last, prev = ws.slice(-8, -1).map((w) => w.data ?? w);
  const avg = (k) => { const xs = prev.map((x) => x[k]).filter(valid); return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null; };
  const reasons = []; let score = 0;
  const hrvBase = valid(d.hrvWeek) ? d.hrvWeek : avg('hrvNight');
  if (valid(d.hrvNight) && valid(hrvBase)) { const r = d.hrvNight / hrvBase; if (r < 0.9) { score -= 2; reasons.push(`VFC ${d.hrvNight} ms, por debajo de tu media (${Math.round(hrvBase)})`); } else if (r > 1.05) { score += 1; reasons.push(`VFC ${d.hrvNight} ms, por encima de tu media (${Math.round(hrvBase)})`); } else reasons.push(`VFC ${d.hrvNight} ms, en tu media`); }
  const rhrBase = valid(d.restingHeartRate7d) ? d.restingHeartRate7d : avg('restingHeartRate');
  if (valid(d.restingHeartRate) && valid(rhrBase)) { const dd = d.restingHeartRate - rhrBase; if (dd >= 4) { score -= 2; reasons.push(`pulso en reposo ${d.restingHeartRate}, ${Math.round(dd)} más de lo habitual`); } else reasons.push(`pulso en reposo ${d.restingHeartRate}`); }
  if (valid(d.sleepScore)) { if (d.sleepScore < 60) { score -= 1; reasons.push(`sueño flojo (${d.sleepScore})`); } else if (d.sleepScore >= 80) { score += 1; reasons.push(`buen sueño (${d.sleepScore})`); } else reasons.push(`sueño ${d.sleepScore}`); }
  if (valid(d.bodyBatteryWake)) { if (d.bodyBatteryWake < 40) { score -= 1; reasons.push(`Body Battery al despertar ${d.bodyBatteryWake}`); } else reasons.push(`Body Battery al despertar ${d.bodyBatteryWake}`); }
  const verdict = score <= -3 ? 'stop' : score <= -1 ? 'warn' : 'go';
  const text = { go: 'Listo para entrenar según lo previsto', warn: 'Entrena, pero vigila la intensidad', stop: 'Día para bajar la carga o descansar' }[verdict];
  return { date: last.date, verdict, text, reasons, sleepH: valid(d.sleepSeconds) ? d.sleepSeconds / 3600 : null, data: d, stale: days(last.date, now) > 1 };
}

// ── Carga de entrenamiento: minutos por semana (actividades del reloj) ──
export function weekly(acts, now, weeks = 8) {
  const start = addDays(monday(now), -7 * (weeks - 1));
  const out = [...Array(weeks)].map((_, i) => ({ from: addDays(start, 7 * i), minutes: 0, n: 0, load: 0 }));
  for (const a of acts) { const i = Math.floor(days(start, a.date) / 7); if (i < 0 || i >= weeks) continue; out[i].minutes += valid(a.minutes) ? a.minutes : 0; out[i].n++; out[i].load += valid(a.load) ? a.load : 0; }
  const past = out.slice(0, -1).filter((w) => w.n), base = past.length ? past.reduce((a, w) => a + w.minutes, 0) / past.length : null;
  return { weeks: out, base, current: out.at(-1) };
}

// ══ Objetivos ══
// «tests»: oposición con pruebas y baremo (controles). «endurance»: prueba de resistencia, sin controles:
// el nivel sale de las actividades del reloj, distancia a distancia, y se aprende de cada deportista.
export const GOALS = {
  aena_h: { name: 'Bombero AENA · hombres', kind: 'tests', template: 'aena_h' },
  custom: { name: 'Oposición · pruebas a medida', kind: 'tests', template: 'custom' },
  tri_sprint: { name: 'Triatlón sprint', kind: 'endurance', legs: [['swim', 750], ['bike', 20000], ['run', 5000]], trans: 150, offBike: 1.04, bikeK: 1.0 },
  tri_olimpico: { name: 'Triatlón olímpico', kind: 'endurance', legs: [['swim', 1500], ['bike', 40000], ['run', 10000]], trans: 180, offBike: 1.06, bikeK: 1.02 },
  tri_media: { name: 'Triatlón media distancia', kind: 'endurance', legs: [['swim', 1900], ['bike', 90000], ['run', 21097]], trans: 300, offBike: 1.1, bikeK: 1.05 },
  tri_larga: { name: 'Triatlón larga distancia', kind: 'endurance', legs: [['swim', 3800], ['bike', 180000], ['run', 42195]], trans: 480, offBike: 1.18, bikeK: 1.1 },
  run_5k: { name: 'Carrera 5 km', kind: 'endurance', legs: [['run', 5000]] },
  run_10k: { name: 'Carrera 10 km', kind: 'endurance', legs: [['run', 10000]] },
  run_21k: { name: 'Media maratón', kind: 'endurance', legs: [['run', 21097]] },
  run_42k: { name: 'Maratón', kind: 'endurance', legs: [['run', 42195]] },
  bike_40k: { name: 'Contrarreloj 40 km en bici', kind: 'endurance', legs: [['bike', 40000]] },
};
export const goalOf = (a) => GOALS[a?.goal] ?? GOALS.aena_h;
export const SPORT = { run: 'Carrera', bike: 'Bici', swim: 'Natación' };
// Volumen orientativo por semana para cada objetivo (km). Es una referencia general, no un plan.
const VOLUME = { tri_sprint: { swim: 3, bike: 60, run: 20 }, tri_olimpico: { swim: 5, bike: 120, run: 30 }, tri_media: { swim: 7, bike: 200, run: 40 }, tri_larga: { swim: 9, bike: 300, run: 50 },
  run_5k: { run: 25 }, run_10k: { run: 35 }, run_21k: { run: 45 }, run_42k: { run: 60 }, bike_40k: { bike: 150 } };
const DEFAULT_K = { run: 1.06, bike: 1.05, swim: 1.04 };
const EASY = /regenerativ|rodaje|suave|recuperaci|soltar|trote|calentamiento|vuelta a la calma|easy|recovery/i;

export function sportOf(type = '') {
  const t = String(type).toLowerCase();
  if (/swim/.test(t)) return 'swim';
  if (/cycl|bik|ride/.test(t)) return /indoor|virtual|spin/.test(t) ? 'bike_indoor' : 'bike';
  if (/run|trail/.test(t)) return /treadmill/.test(t) ? 'run_treadmill' : 'run';
  return null;
}

// Esfuerzos medidos: la actividad entera y, en carrera, el mejor tramo continuo de 3 km o más (por vueltas).
export function efforts(acts) {
  const out = [];
  for (const a of acts) {
    const sp = sportOf(a.type); if (!sp || !valid(a.distance) || a.distance <= 0) continue;
    const base = sp.split('_')[0], indoor = sp.includes('_');
    const secs = valid(a.minutes) ? a.minutes * 60 : null;
    // Rodajes, regenerativos y similares no son esfuerzos de rendimiento: se guardan marcados como «suaves» y no cuentan para el nivel.
    const easy = EASY.test(a.name ?? '');
    if (secs && !(base === 'bike' && indoor)) out.push({ sport: base, date: a.date, d: a.distance, t: secs, src: 'actividad', id: a.id, name: a.name, easy });
    // Carrera con vueltas: cada serie de trabajo (≥ 300 m) es una medida, y también el mejor tramo continuo de 1, 2, 3, 5 y 10 km
    // sin contar calentamiento, recuperaciones ni vuelta a la calma.
    if (base === 'run' && Array.isArray(a.laps) && a.laps.length > 1) {
      const work = (l) => !/WARMUP|RECOVERY|COOLDOWN|REST/i.test(l.intensity ?? '');
      const ls = a.laps.filter((l) => valid(l.distance) && valid(l.seconds) && l.distance > 0 && l.seconds > 0);
      const interval = ls.some((l) => /RECOVERY|REST/i.test(l.intensity ?? ''));
      if (interval) for (const l of ls) if (work(l) && l.distance >= 300 && l.seconds / l.distance > 0.13) out.push({ sport: 'run', date: a.date, d: l.distance, t: l.seconds, src: 'serie', id: a.id, name: a.name });
      // En sesiones de series, cada serie ya cuenta (con su corrección por descanso); un «tramo» ahí sería otra vez la misma serie sin corregir.
      if (!interval) for (const W of [1000, 2000, 3000, 5000, 10000]) {
        let best = null;
        for (let i = 0; i < ls.length; i++) { if (!work(ls[i])) continue; let d = 0, t = 0; for (let j = i; j < ls.length && work(ls[j]); j++) { d += ls[j].distance; t += ls[j].seconds; if (d >= W) { if (d <= W * 1.25 && (!best || t / d < best.t / best.d)) best = { d, t }; break; } } }
        if (best && (!secs || best.d < a.distance - 200) && best.t / best.d > 0.13) out.push({ sport: 'run', date: a.date, d: best.d, t: best.t, src: 'tramo', id: a.id, name: a.name, easy });
      }
    }
  }
  return out;
}

// Exponente de fatiga personal: cuánto se te cae el ritmo al alargar la distancia (Riegel: T2 = T1 · (D2/D1)^k).
// Se aprende de tus mejores esfuerzos en 3 o más distancias distintas; si no hay datos suficientes, el general.
export function learnK(effs, sport, now, days_ = 180, anchors = []) {
  // Solo esfuerzos de rendimiento recientes (no rodajes) y, si hay, anclas medidas por el reloj (p. ej. umbral láctico = ritmo de 1 hora).
  const xs = [...effs.filter((e) => e.sport === sport && !e.easy && days(e.date, now) <= days_ && days(e.date, now) >= 0), ...anchors.filter((x) => x.sport === sport)];
  const edges = sport === 'swim' ? [100, 600, 1200, 2500, 1e9] : sport === 'bike' ? [5000, 20000, 45000, 90000, 1e9] : [1000, 4000, 8000, 16000, 1e9];
  const best = [];
  for (let i = 0; i < edges.length - 1; i++) { const b = xs.filter((e) => e.d >= edges[i] && e.d < edges[i + 1]).sort((p, q) => p.t / p.d - q.t / q.d)[0]; if (b) best.push(b); }
  if (best.length < 2 || (best.length === 2 && !anchors.length)) return { k: DEFAULT_K[sport], learned: false, n: best.length };
  const X = best.map((e) => Math.log(e.d)), Y = best.map((e) => Math.log(e.t)), mx = X.reduce((s, x) => s + x, 0) / X.length, my = Y.reduce((s, y) => s + y, 0) / Y.length;
  const sxx = X.reduce((s, x) => s + (x - mx) ** 2, 0), k = X.reduce((s, x, i) => s + (x - mx) * (Y[i] - my), 0) / sxx;
  const ss = Y.reduce((s, y) => s + (y - my) ** 2, 0), res = Y.reduce((s, y, i) => s + (y - (my + k * (X[i] - mx))) ** 2, 0), r2 = ss ? 1 - res / ss : 0;
  if (!(r2 >= 0.9) || !(k >= 1.02 && k <= 1.16)) return { k: DEFAULT_K[sport], learned: false, n: best.length, r2 };
  return { k, learned: true, n: best.length, r2 };
}

// Corrección de las series: una serie con descanso es más rápida de lo que darías de continuo. Cuánto, se aprende de cada
// deportista comparando sus esfuerzos continuos con lo que predecían sus series de las 3 semanas anteriores (mediana).
export function learnRepFactor(effs, sport, k, date) {
  const reps = effs.filter((e) => e.sport === sport && e.src === 'serie' && e.date <= date), rs = [];
  for (const c of effs.filter((e) => e.sport === sport && e.src !== 'serie' && e.date <= date && e.d >= 1000)) {
    const prior = reps.filter((r) => r.date <= c.date && days(r.date, c.date) <= 21 && r.d >= c.d * 0.2);
    if (!prior.length) continue;
    const pred = Math.min(...prior.map((r) => r.t * Math.pow(c.d / r.d, k)));
    const ratio = c.t / pred; if (ratio > 0.85 && ratio < 1.4) rs.push(ratio);
  }
  if (rs.length < 2) return { f: 1.04, learned: false, n: rs.length };
  const v = rs.sort((x, y) => x - y), m = v.length >> 1, med = v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
  return { f: Math.min(1.2, Math.max(1, med)), learned: true, n: rs.length };
}
// Nivel en una distancia a una fecha: el mejor equivalente de las últimas 6 semanas (esfuerzos de al menos 1/4 de la distancia).
export function levelAt(effs, sport, D, k, date, win = 42, f = 1) {
  const xs = effs.filter((e) => e.sport === sport && !e.easy && e.date <= date && days(e.date, date) <= win && e.d >= D * 0.15);
  let best = null;
  for (const e of xs) { const eq = e.t * Math.pow(D / e.d, k) * (e.src === 'serie' ? f : 1); if (!best || eq < best.eq) best = { eq, from: e }; }
  return best;
}

export function endurance(goal, acts, now, eventDate, anchors = []) {
  const G = GOALS[goal]; if (!G || G.kind !== 'endurance') return null;
  const effs = efforts(acts), weeksLeft = eventDate ? Math.max(0, days(now, eventDate) / 7) : 0;
  const legs = G.legs.map(([sport, D]) => {
    const K = learnK(effs.filter((e) => e.src !== 'serie'), sport, now, 180, anchors), RF = learnRepFactor(effs, sport, K.k, now), cur = levelAt(effs, sport, D, K.k, now, 42, RF.f);
    // Serie semanal del nivel (16 semanas) para la tendencia y para comprobar el acierto.
    const series = [];
    for (let w = 15; w >= 0; w--) { const d = addDays(now, -7 * w), l = levelAt(effs, sport, D, K.k, d, 42, RF.f); if (l) series.push({ date: d, eq: l.eq }); }
    let slope = null;
    if (series.length >= 4) {
      const xs = series.map((s) => days(series[0].date, s.date) / 7), ys = series.map((s) => s.eq), mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length;
      const den = xs.reduce((a, x) => a + (x - mx) ** 2, 0); slope = den ? xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0) / den : null;
    }
    // Hacia la prueba: solo la mitad de una mejora medida, y como mucho un 3 % al mes.
    let proj = cur?.eq ?? null;
    if (cur && valid(slope) && slope < 0) proj = cur.eq + Math.max(slope * weeksLeft * 0.5, -cur.eq * 0.03 * (weeksLeft / 4.3));
    // ¿Acierta? Lo que se habría previsto hace 4 semanas para hoy, frente al nivel medido después.
    const checks = [];
    for (let i = 0; i < series.length; i++) {
      const later = series.find((s) => days(series[i].date, s.date) >= 28); if (!later) continue;
      const before = series.filter((s) => s.date <= series[i].date);
      let sl = null; if (before.length >= 4) { const xs = before.map((s) => days(before[0].date, s.date) / 7), ys = before.map((s) => s.eq), mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length, den = xs.reduce((a, x) => a + (x - mx) ** 2, 0); sl = den ? xs.reduce((a, x, j) => a + (x - mx) * (ys[j] - my), 0) / den : null; }
      const wk = days(series[i].date, later.date) / 7, pred = series[i].eq + (valid(sl) && sl < 0 ? Math.max(sl * wk * 0.5, -series[i].eq * 0.03 * (wk / 4.3)) : 0);
      checks.push({ date: later.date, pred, actual: later.eq, err: (later.eq - pred) / pred });
    }
    const recent = acts.filter((a) => sportOf(a.type)?.startsWith(sport) && days(a.date, now) >= 0 && days(a.date, now) < 28);
    const weekKm = recent.reduce((s, a) => s + (valid(a.distance) ? a.distance : 0), 0) / 4000, weekN = recent.length / 4;
    const longest = acts.filter((a) => sportOf(a.type)?.startsWith(sport) && days(a.date, now) >= 0 && days(a.date, now) < 42).reduce((m, a) => Math.max(m, valid(a.distance) ? a.distance : 0), 0);
    return { sport, D, k: K, rep: RF, now: cur, proj, slope, series, checks, weekKm, weekN, longest, target: VOLUME[goal]?.[sport] ?? null };
  });
  // Total de carrera: cada segmento con su ajuste (aguas abiertas, ritmo sostenible en bici, correr tras la bici) y transiciones.
  const adj = (l, v) => (v == null ? null : l.sport === 'swim' && G.legs.length > 1 ? v * 1.05 : l.sport === 'bike' && G.legs.length > 1 ? v * (G.bikeK ?? 1) : l.sport === 'run' && G.legs.length > 1 ? v * (G.offBike ?? 1) : v);
  const sum = (f) => (legs.every((l) => f(l) != null) ? legs.reduce((s, l) => s + adj(l, f(l)), 0) + (G.trans ?? 0) : null);
  const allChecks = legs.flatMap((l) => l.checks);
  const mae = allChecks.length ? allChecks.reduce((s, c) => s + Math.abs(c.err), 0) / allChecks.length : null;
  return { goal: G, legs, total: sum((l) => l.now?.eq ?? null), totalProj: sum((l) => l.proj), checks: allChecks, mae, conclusions: enduranceConclusions(G, legs, weeksLeft) };
}

export const hms = (s) => { if (!valid(s)) return '—'; s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60; return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`; };
export const paceTxt = (sport, secs, D) => { if (!valid(secs)) return '—'; if (sport === 'bike') return `${(D / 1000 / (secs / 3600)).toLocaleString('es-ES', { maximumFractionDigits: 1 })} km/h`; if (sport === 'swim') return `${hms((secs / D) * 100)} /100 m`; return `${hms((secs / D) * 1000)} /km`; };

function enduranceConclusions(G, legs, weeksLeft) {
  const out = [];
  for (const l of legs) {
    const name = SPORT[l.sport];
    if (!l.now) { out.push({ level: 'watch', text: `${name}: sin esfuerzos recientes de al menos ${(Math.round(l.D * 0.25 / 100) / 10).toLocaleString('es-ES')} km. Sin ellos no hay previsión de este segmento.` }); continue; }
    if (l.target && l.weekKm < l.target * 0.7) out.push({ level: 'watch', text: `${name}: ${l.weekKm.toLocaleString('es-ES', { maximumFractionDigits: 1 })} km/semana en las últimas 4 semanas; para ${G.name.toLowerCase()} se suele trabajar en torno a ${l.target} km (referencia general).` });
    const needLong = l.sport === 'swim' ? 0.8 : l.sport === 'bike' ? 0.75 : G.legs.length > 1 ? 0.6 : 0.75;
    if (l.longest < l.D * needLong && l.D >= 5000) out.push({ level: 'watch', text: `${name}: tu sesión más larga en 6 semanas es de ${(l.longest / 1000).toLocaleString('es-ES', { maximumFractionDigits: 1 })} km; la prueba pide ${(l.D / 1000).toLocaleString('es-ES', { maximumFractionDigits: 1 })} km.` });
    if (valid(l.slope)) out.push({ level: l.slope < 0 ? 'good' : 'none', text: `${name}: ${l.slope < 0 ? `mejoras unos ${Math.abs(Math.round(l.slope))} s por semana en el equivalente a la distancia de la prueba` : 'sin mejora medida en las últimas semanas'}.` });
    if (l.k.learned) out.push({ level: 'none', text: `${name}: tu exponente de fatiga es ${l.k.k.toLocaleString('es-ES', { maximumFractionDigits: 3 })} (aprendido de ${l.k.n} distancias; el general es ${DEFAULT_K[l.sport]}). ${l.k.k > DEFAULT_K[l.sport] + 0.01 ? 'Pierdes más ritmo que la media al alargar: falta fondo.' : l.k.k < DEFAULT_K[l.sport] - 0.01 ? 'Aguantas el ritmo mejor que la media al alargar: falta velocidad.' : 'Pierdes ritmo como la media al alargar.'}` });
  }
  return out;
}

// Comprobación con controles reales de carrera (p. ej. el 1500 m de AENA): con lo que sabía el día anterior a cada control,
// qué tiempo daban sus entrenos del reloj (exponente de fatiga y corrección de series aprendidos solo con datos previos).
export function runChecks(acts, controls, testKey = 'endurance', D = 1500) {
  const E = efforts(acts).filter((e) => e.sport === 'run');
  return controls.filter((c) => c.test_key === testKey && !c.estimated).map((c) => {
    const before = E.filter((e) => e.date < c.date);
    const K = learnK(before.filter((e) => e.src !== 'serie'), 'run', c.date), RF = learnRepFactor(before, 'run', K.k, c.date);
    const l = levelAt(before, 'run', D, K.k, addDays(c.date, -1), 42, RF.f);
    return l ? { date: c.date, pred: l.eq, actual: Number(c.value), err: (l.eq - Number(c.value)) / Number(c.value), k: K, rep: RF, from: l.from } : null;
  }).filter(Boolean);
}
