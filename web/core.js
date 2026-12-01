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
