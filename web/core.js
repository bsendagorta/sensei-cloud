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
