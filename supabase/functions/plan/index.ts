// Propuesta de la semana con Claude (Supabase Edge Function «plan»). Solo para el entrenador (admin) de ese deportista.
// Junta lo que sabe el motor de aprendizaje de Sensei (lo calcula la app y lo envía), las actividades del reloj (Garmin) de las
// últimas 8 semanas, la recuperación y lo ya planificado, y pide a Claude una semana de entrenamiento en JSON.
// Strava no se envía: su acuerdo de API no permite pasar los datos de un deportista a terceros.
// Secreto: ANTHROPIC_API_KEY (Supabase → Edge Functions → Secrets).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

const URL_ = Deno.env.get('SUPABASE_URL')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
// Se limpian espacios, saltos de línea y comillas que a veces se cuelan al pegar la clave.
const KEY = (Deno.env.get('ANTHROPIC_API_KEY') ?? '').trim().replace(/^["']|["']$/g, '').trim();
const MODEL = Deno.env.get('PLAN_MODEL') ?? 'claude-sonnet-5-5';
const admin = createClient(URL_, SERVICE, { auth: { persistSession: false } });
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const addDays = (d: string, n: number) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const r1 = (x: unknown) => (typeof x === 'number' && isFinite(x) ? Math.round(x * 10) / 10 : null);

const SYSTEM = `Eres el asistente del entrenador en Sensei, una app de preparación física (oposiciones de bombero y pruebas de resistencia).
Propones el entrenamiento de un deportista concreto para el intervalo de fechas indicado (de unos días a 4 semanas). El entrenador la revisa antes de aplicarla.
Reglas:
- Básate solo en los datos que recibes: nivel, objetivo, días disponibles, recuperación (VFC, sueño, Body Battery), fatiga por músculo, carga semanal reciente, lo que ha aprendido el motor (nivel por prueba, tendencias, puntos débiles, qué contexto le ayuda o le penaliza) y sus mejores actividades del reloj.
- No supongas mejoras que no estén demostradas. Si faltan datos, dilo en el resumen y propón cómo medirlos (un control o un test) en vez de inventar.
- Respeta los días de entreno del deportista: pon sesiones SOLO en esos días de la semana; el resto son de descanso (no propongas nada). Si no hay días definidos, usa como máximo «dias_por_semana» sesiones con carga por semana.
- La «semana_deportiva_fija» (en motor_sensei) son actividades que el deportista ya hace cada semana (p. ej. barre, hockey) en esos días y horas: cuéntalas como carga real, no pongas otra sesión a la misma hora, evita trabajo duro de las mismas piernas o del mismo grupo muscular el día de antes de una actividad fija de intensidad alta, y menciónalas en el resumen. No las incluyas como sesiones nuevas.
- Las sesiones ya planificadas son fijas (las pone el entrenador de carrera u otro entrenador): no las dupliques ni las cambies; complétalas.
- Progresión prudente: la carga semanal no debe subir más de un 10 % sobre la media reciente; si la recuperación es mala o hay músculos en sobrecarga, baja la intensidad.
- Usa «combinaciones»: ordena las sesiones de la semana según lo que le sienta mejor a este deportista (qué hacer el día antes de una sesión clave, si le conviene doble sesión y en qué orden), y evita las combinaciones que peor le sientan o que más le cuesta recuperar. Lo marcado «Indicio» solo como desempate.
- Usa «escenarios_aprendidos»: ordena las sesiones de la semana para repetir los escenarios en los que rinde mejor (qué hacer el día anterior, dobles sesiones) y evitar los que le penalizan, si son «Indicio» o «Patrón»; usa «recuperacion_por_combinacion» para no juntar en un día combinaciones que le hunden la VFC. Explícalo en el resumen.
- Usa «gemelo_digital»: evita que la forma (fitness − fatiga) baje de forma sostenida a «sobrecarga»; si hay una prueba o control, busca que llegue fresco; usa su respuesta medida por tipo de sesión (días que tarda en recuperar la VFC) para separar las sesiones duras, y sus ritmos estimados (umbral) para fijar los ritmos.
- Usa «aprendido_de_este_deportista»: lo marcado como «Patrón» es fiable; los «Indicio» solo como desempate. Usa «carga_y_riesgo»: si la relación 7/28 pasa de 1,3, el cambio semanal supera el 30 % o hay molestias recientes, no subas la carga esa semana y explica por qué; con músculos en sobrecarga, no los cargues fuerte en 48 h; si hay una molestia en una zona, evita los ejercicios que la cargan y dilo.
- Nivel principiante: sesiones cortas, técnica y explicaciones sencillas. Avanzado: más especificidad.
- Prioriza la prueba más débil y lo que más acerca a la meta.
- Nombres de sesión con el formato «Tipo · contenido» (p. ej. «Pista · 6 × 400 a 1:30», «Gimnasio · dominadas + banca», «Rodaje · 45 min Z2»).
- Escribe en español de España.
Devuelve SOLO un objeto JSON válido, sin texto alrededor, con esta forma:
{"resumen": "2-4 frases: el foco del periodo y por qué, citando los datos", "sesiones": [{"date": "AAAA-MM-DD", "time": "HH:MM o null", "name": "Tipo · contenido", "type": "strength_training|running|track_running|cycling|swimming|rope|other", "minutes": número, "distance": metros o null, "blocks": [{"title": "Calentamiento", "rounds": 1, "exercises": [{"name": "…", "dose": "…", "rest": "…"}]}], "why": "1 frase con el dato que la justifica"}]}`;

async function coachOf(req: Request, aid: string) {
  const u = createClient(URL_, ANON, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false } });
  const { data } = await u.auth.getUser(); if (!data.user) throw Error('Sin sesión.');
  const { data: p } = await admin.from('profiles').select('role').eq('id', data.user.id).maybeSingle();
  const { data: a } = await admin.from('athletes').select('*').eq('id', aid).maybeSingle();
  if (p?.role !== 'admin' || !a || a.coach_id !== data.user.id) throw Error('Solo el entrenador de este deportista puede pedir propuestas.');
  return a;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    if (!KEY) return json({ error: 'Falta la clave de Claude (ANTHROPIC_API_KEY) en Supabase → Edge Functions → Secrets.' }, 500);
    const body = await req.json().catch(() => ({}));
    const a = await coachOf(req, body.athlete_id);
    const start = String(body.start ?? ''), end = /^\d{4}-\d{2}-\d{2}$/.test(String(body.end ?? '')) ? String(body.end) : addDays(start, 6);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || end < start) return json({ error: 'Fechas no válidas.' }, 400);
    if ((Date.parse(end) - Date.parse(start)) / 864e5 > 27) return json({ error: 'Como máximo 4 semanas por propuesta.' }, 400);
    const today = String(body.today ?? start);
    const since = addDays(today, -56);
    const [{ data: acts }, { data: planned }, { data: done }, { data: well }] = await Promise.all([
      admin.from('garmin_activities').select('date,data').eq('athlete_id', a.id).gte('date', since).order('date'),
      admin.from('sessions').select('date,time,name,type,minutes,status').eq('athlete_id', a.id).gte('date', start).lte('date', end).order('date'),
      admin.from('sessions').select('date,name,type,status,notes').eq('athlete_id', a.id).gte('date', addDays(today, -14)).lte('date', today).order('date'),
      admin.from('garmin_wellness').select('date,data').eq('athlete_id', a.id).gte('date', addDays(today, -7)).order('date'),
    ]);
    const activities = (acts ?? []).map((r) => { const d = r.data ?? {}; const laps = (d.laps ?? []).filter((l: any) => l.distance >= 200);
      const best = laps.length ? laps.reduce((b: any, l: any) => (!b || l.seconds / l.distance < b.seconds / b.distance ? l : b), null) : null;
      return { date: r.date, type: d.type, name: d.name, min: r1(d.minutes), km: r1((d.distance ?? 0) / 1000), hr: r1(d.hr), load: r1(d.load), te: d.teLabel ?? null,
        best_lap: best ? `${Math.round(best.distance)} m en ${r1(best.seconds)} s` : null, sets: (d.sets ?? []).length || null }; });
    const top = [...activities].sort((x, y) => (y.load ?? 0) - (x.load ?? 0)).slice(0, 12);
    const input = {
      deportista: { nombre: a.name, objetivo: a.goal, prueba: a.exam_name, fecha_prueba: a.exam_date, nivel: a.level, sexo: a.sex, edad: a.birth_year ? new Date().getFullYear() - a.birth_year : null, altura_cm: a.height_cm, peso_kg: a.weight_kg, dias_por_semana: a.days_per_week, dias_de_entreno: (a.training_days ?? []).map((n: number) => ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'][n - 1]) },
      semana: { desde: start, hasta: end, hoy: today },
      ya_planificadas: planned ?? [], ultimas_2_semanas: done ?? [],
      recuperacion_7_dias: (well ?? []).map((w) => ({ date: w.date, vfc: w.data?.hrvNight, vfc_media: w.data?.hrvWeek, pulso_reposo: w.data?.restingHeartRate, sueno_h: w.data?.sleepSeconds ? r1(w.data.sleepSeconds / 3600) : null, sueno_nota: w.data?.sleepScore, body_battery: w.data?.bodyBatteryWake, disposicion: w.data?.readiness })),
      motor_sensei: body.context ?? null,
      actividades_8_semanas: activities.slice(-60), actividades_mas_exigentes: top,
    };
    const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'x-api-key': KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: MODEL, max_tokens: 16000, system: SYSTEM, messages: [{ role: 'user', content: `Datos del deportista (JSON):\n${JSON.stringify(input)}\n\nPropón el entrenamiento del ${start} al ${end} (ambos incluidos).` }] }) });
    const out = await r.json();
    if (!r.ok) return json({ error: `Claude respondió ${r.status}: ${out?.error?.message ?? 'error'}` }, 502);
    const text = (out.content ?? []).filter((c: any) => c.type === 'text').map((c: any) => c.text).join('');
    const i = text.indexOf('{'), j = text.lastIndexOf('}');
    let plan; try { plan = JSON.parse(text.slice(i, j + 1)); } catch { return json({ error: 'La respuesta de Claude no se pudo leer. Vuelve a intentarlo.' }, 502); }
    plan.sesiones = (plan.sesiones ?? []).filter((s: any) => /^\d{4}-\d{2}-\d{2}$/.test(s.date) && s.date >= start && s.date <= end && s.name);
    return json({ plan, model: MODEL, usage: out.usage ?? null });
  } catch (e) {
    return json({ error: (e as Error).message }, 400);
  }
});
