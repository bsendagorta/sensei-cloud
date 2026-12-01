import assert from 'node:assert/strict';
import { TEMPLATES, nota, fmtValue, parseValue, level, gapText, summary, validateSession, monday, addDays } from '../web/core.js';
const T = Object.fromEntries(TEMPLATES.aena_h.tests.map((t) => [t.key, t]));
// Nota lineal = baremo AENA (puntos × 10/6): mínimo 5, máximo 10.
assert.equal(nota(T.pull, 15), 5); assert.equal(nota(T.pull, 25), 10); assert.equal(nota(T.pull, 24), 9.5); assert.equal(nota(T.pull, 30), 10);
assert.ok(Math.abs(nota(T.endurance, 334.1) - 6.96) < 0.01); assert.equal(nota(T.rope, 5), 10);
assert.equal(parseValue(T.endurance, '5:34,1'), 334.1); assert.equal(parseValue(T.speed, '8,51'), 8.51); assert.equal(parseValue(T.pull, ''), null);
assert.equal(fmtValue(T.endurance, 277), '4:37'); assert.equal(fmtValue(T.pull, 24), '24 reps');
assert.equal(gapText(T.pull, 22.7), 'Faltan 3 rep.'); assert.equal(gapText(T.endurance, 334.1), 'Bajar 57 s'); assert.equal(gapText(T.rope, 4.9), 'En el 10');
// Nivel: manda el último control real; la tendencia necesita 2 controles reales separados ≥ 14 días y solo cuenta la mitad.
const cs = [{ test_key: 'pull', date: '2026-11-05', value: 21 }, { test_key: 'pull', date: '2026-11-19', value: 23, estimated: true }, { test_key: 'pull', date: '2026-12-01', value: 24 }];
const l = level(T.pull, cs, '2026-12-01', '2027-01-15');
assert.equal(l.value, 24); assert.equal(l.estimated, false); assert.ok(l.slope > 0); assert.ok(l.examNota > l.nota && l.examNota <= 10);
const only = level(T.bench, [{ test_key: 'bench', date: '2026-11-05', value: 35 }], '2026-12-01', '2027-01-15');
assert.equal(only.slope, null); assert.equal(only.examNota, only.nota); assert.equal(only.onTrack, null);
const worse = level(T.bench, [{ test_key: 'bench', date: '2026-11-05', value: 35 }, { test_key: 'bench', date: '2026-12-01', value: 34 }], '2026-12-01', '2027-01-15');
assert.equal(worse.examNota, worse.nota); assert.equal(worse.onTrack, false);
const sm = summary(TEMPLATES.aena_h.tests, cs, '2026-12-01', '2027-01-15');
assert.equal(sm.weakest.t.key, 'pull'); assert.equal(sm.stale.length, 5);
assert.throws(() => validateSession({ date: '2026-12-01', name: '', status: 'planned' }));
assert.equal(monday('2026-12-03'), '2026-11-30'); assert.equal(addDays('2026-12-31', 1), '2027-01-01');
console.log('Sensei nube: notas, formatos, nivel, tendencia, resumen y validación verificados.');

// Previsión que aprende, estado de hoy y carga semanal
{
  const { backtest, readiness, weekly, TEMPLATES } = await import('../web/core.js');
  const t = TEMPLATES.aena_h.tests.find((x) => x.key === 'pull');
  const cs = [['2026-09-01', 18], ['2026-09-20', 20], ['2026-10-10', 21], ['2026-11-01', 23], ['2026-12-01', 24]].map(([date, value]) => ({ test_key: 'pull', date, value, estimated: false }));
  const bt = backtest(t, cs);
  if (bt.rows.length !== 4) throw Error('backtest: 4 comprobaciones');
  if (bt.rows[0].usedTrend) throw Error('con un solo control no hay tendencia');
  if (!(bt.mae >= 0)) throw Error('mae');
  if (backtest(t, cs.slice(0, 1)).rows.length) throw Error('sin 2 controles no hay comprobación');
  const r = readiness([{ date: '2026-12-01', data: { hrvNight: 60, hrvWeek: 75, restingHeartRate: 52, restingHeartRate7d: 46, sleepScore: 50, bodyBatteryWake: 30 } }], '2026-12-01');
  if (r.verdict !== 'stop') throw Error('readiness rojo');
  const g = readiness([{ date: '2026-12-01', data: { hrvNight: 78, hrvWeek: 71, restingHeartRate: 46, restingHeartRate7d: 46, sleepScore: 92, bodyBatteryWake: 89 } }], '2026-12-01');
  if (g.verdict !== 'go') throw Error('readiness verde');
  if (readiness([], '2026-12-01') !== null) throw Error('sin datos, null');
  const w = weekly([{ date: '2026-12-01', minutes: 60 }, { date: '2026-11-24', minutes: 120 }], '2026-12-01', 4);
  if (w.current.minutes !== 60 || w.base !== 120) throw Error('weekly');
  console.log('Previsión que aprende, estado de hoy y carga semanal verificados.');
}
