// «review»: análisis de Sensei con Claude. Previsión razonada para el objetivo y evaluación del entrenamiento reciente
// (qué beneficios ha traído y cómo se ha cumplido lo planificado). La puede pedir el propio deportista o su entrenador.
// Los datos los prepara la app (motor de Sensei + Garmin + sesiones). Nunca se envían datos de Strava.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

const URL_ = Deno.env.get('SUPABASE_URL')!, ANON = Deno.env.get('SUPABASE_ANON_KEY')!, SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const KEY = (Deno.env.get('ANTHROPIC_API_KEY') ?? '').trim().replace(/^["']|["']$/g, '').trim();
const MODEL = Deno.env.get('PLAN_MODEL') ?? 'claude-sonnet-5-5';
const admin = createClient(URL_, SERVICE, { auth: { persistSession: false } });
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const SYSTEM = `Eres Sensei, el analista de rendimiento de una app de entrenamiento. Escribes en español de España, claro y directo, sin jerga innecesaria.
Recibes en JSON los datos de un deportista: su objetivo y fecha, lo que el motor estadístico de Sensei ha medido y aprendido de él (previsiones con rangos,
modelo de forma, factores, escenarios, fisiología), métricas de su Garmin y sus sesiones de las últimas 4 semanas con lo planificado y lo que hizo de verdad.

Tu trabajo:
1. PREVISIÓN para el objetivo: lo más probable el día de la prueba, con un rango honesto. Apóyate en los datos medidos (controles, esfuerzos, umbral, tendencias).
   Reglas: la cifra central es la ESPERADA con una progresión realista hasta la fecha (usa «progresion_realista_hasta_el_examen»: su tendencia medida y una referencia
   orientativa ajustada a lo que entrena cada cualidad). Nunca la dejes igual que hoy si quedan semanas de entreno y entrena esa cualidad; tampoco prometas saltos
   irreales. El rango va de «sin mejoras» (lo demostrado hoy) a la progresión optimista. Di de dónde sale cada mejora (medida o referencia) y la confianza.
   Un control real vale más que una extrapolación. Si un dato es una estimación (de Sensei o de Garmin), dilo. Si faltan datos, dilo y baja la confianza.
   Si su tendencia medida es negativa, refléjalo (puede empeorar) y explica por qué (fatiga, poco entreno de esa cualidad).
2. EVALUACIÓN de las últimas 4 semanas:
   - Cumplimiento: para cada sesión planificada, compara lo previsto (distancias, ritmos, series, repeticiones, kilos) con lo que hizo (vueltas, ritmos, pulso, series del reloj).
     Estado: «cumplida», «parcial» (hecha pero lejos de lo previsto: ritmos, series o volumen) o «no hecha». Sé concreto: «series a 3:58 de media frente a 3:55 previstas».
   - Beneficios: qué ha mejorado o empeorado de forma medible (forma, eficiencia, VO2máx, pulso en reposo, VFC, marcas, previsiones), y qué no ha cambiado.
   - Alertas: fatiga, carga, molestias, sesiones clave que faltan.
   - Siguiente paso: una recomendación concreta para la semana que viene.
Devuelve SOLO un JSON válido, sin texto fuera, con esta forma:
{"prevision":{"resumen":"1 frase de 25 palabras como máximo","confianza":"alta|media|baja","nota_o_tiempo_central":"SOLO un número o un tiempo: la nota media prevista (oposiciones) o el tiempo total previsto (carreras y triatlón), p. ej. 8,3 o 11:45:00","rango":"texto corto, p. ej. 7,9 a 8,6","pruebas":[{"prueba":"nombre corto","hoy":"valor corto","al_objetivo":"valor corto","rango":"a–b","tendencia":"sube|igual|baja","por_que":"15 palabras como máximo"}]},
 "evaluacion":{"cumplimiento_pct":0,"resumen":"1 frase de 25 palabras como máximo","sesiones":[{"fecha":"AAAA-MM-DD","sesion":"nombre corto","estado":"cumplida|parcial|no hecha","comentario":"12 palabras como máximo"}],"beneficios":["10 palabras como máximo, con la cifra"],"alertas":["10 palabras como máximo, con la cifra"],"siguiente_paso":"25 palabras como máximo, una acción concreta"}}
Se lee en un móvil: sé muy breve y concreto, con cifras. Como mucho 6 pruebas, 12 sesiones (las más relevantes), 4 beneficios y 3 alertas. Nada de párrafos. Usa comillas simples dentro de los textos, nunca comillas dobles.
cumplimiento_pct: porcentaje de sesiones planificadas cumplidas (parcial cuenta la mitad); null si no había sesiones planificadas.`;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    if (!KEY) return json({ error: 'Falta la clave de Claude en el servidor.' }, 500);
    const body = await req.json().catch(() => ({}));
    const u = createClient(URL_, ANON, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false } });
    const { data: who } = await u.auth.getUser(); if (!who.user) return json({ error: 'Sin sesión.' }, 401);
    // Solo el propio deportista o su entrenador (la regla por filas lo decide: si no lo ve, no existe para él).
    const { data: a } = await u.from('athletes').select('id,name').eq('id', body.athlete_id).maybeSingle();
    if (!a) return json({ error: 'No tienes acceso a este deportista.' }, 403);
    const ctx = JSON.stringify(body.context ?? {}); if (ctx.length > 180_000) return json({ error: 'Demasiados datos para analizar.' }, 413);
    const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'x-api-key': KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: MODEL, max_tokens: 16000, system: SYSTEM, messages: [{ role: 'user', content: `Fecha de hoy: ${body.today}. Datos del deportista ${a.name}:\n${ctx}` }] }) });
    const out = await r.json();
    if (!r.ok) return json({ error: `Claude respondió ${r.status}: ${out?.error?.message ?? ''}` }, 502);
    const text = (out.content ?? []).filter((c: any) => c.type === 'text').map((c: any) => c.text).join('');
    const i = text.indexOf('{'), j = text.lastIndexOf('}');
    let data; try { data = JSON.parse(text.slice(i, j + 1)); } catch {
      // Segundo intento: quitar comas sobrantes y comillas tipográficas que a veces rompen el JSON
      try { data = JSON.parse(text.slice(i, j + 1).replace(/,\s*([}\]])/g, '$1').replace(/[“”]/g, '\\"')); }
      catch { return json({ error: `La respuesta de Claude no se pudo leer (${out.stop_reason === 'max_tokens' ? 'demasiado larga' : 'formato'}). Vuelve a intentarlo.` }, 502); } }
    const row = { athlete_id: a.id, data, model: MODEL };
    const { data: saved } = await admin.from('ai_reviews').insert(row).select('created_at').single();
    return json({ data, created_at: saved?.created_at ?? new Date().toISOString() });
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
});
