// «estudio»: inscripción pública para el estudio de Sensei (sin cuenta) y enlace con Garmin Connect.
// Acciones: enroll | garmin | mfa | retry | status. Cada inscripción recibe una clave secreta que solo tiene su navegador;
// con ella puede enlazar SU Garmin y ver si quedó enlazado, nada más. Los datos y lo aprendido solo los ve el administrador.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

const URL_ = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ADMIN_EMAIL = 'bsendagorta@gmail.com';
const admin = createClient(URL_, SERVICE, { auth: { persistSession: false } });
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const hex = (u: ArrayBuffer) => [...new Uint8Array(u)].map((x) => x.toString(16).padStart(2, '0')).join('');
const sha = async (t: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)));

let KEY: CryptoKey | null = null;
async function key() {
  if (KEY) return KEY;
  const { data } = await admin.from('app_keys').select('value').eq('name', 'garmin').maybeSingle();
  if (!data?.value) throw Error('Falta la clave de cifrado en el servidor.');
  KEY = await crypto.subtle.importKey('raw', Uint8Array.from(atob(data.value), (c) => c.charCodeAt(0)), 'AES-GCM', false, ['encrypt']);
  return KEY;
}
async function encrypt(obj: unknown) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return { iv: b64(iv), ct: b64(new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(), new TextEncoder().encode(JSON.stringify(obj))))) };
}
const tick = () => fetch(`${URL_}/functions/v1/tick`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).catch(() => null);

// Objetivo en texto libre → tipo de prueba de Sensei
function goalOf(t: string) {
  const s = t.toLowerCase();
  if (/ironman(?!\s*70)|larga distancia|full distance|\b226\b/.test(s)) return 'tri_larga';
  if (/70[.,]?3|media distancia|half|\b113\b/.test(s)) return 'tri_media';
  if (/ol[ií]mpic/.test(s)) return 'tri_olimpico';
  if (/sprint|supersprint/.test(s)) return 'tri_sprint';
  if (/triat/.test(s)) return 'tri_olimpico';
  if (/media marat|medio marat|\b21\s?k|half marathon/.test(s)) return 'run_21k';
  if (/marat/.test(s)) return 'run_42k';
  if (/\b10\s?k|10\s?km|10\.000/.test(s)) return 'run_10k';
  if (/\b5\s?k|5\s?km/.test(s)) return 'run_5k';
  if (/contrarreloj|crono|ciclis|bici/.test(s)) return 'bike_40k';
  if (/bombero|aena|oposici/.test(s)) return 'aena_h';
  return null;
}
function parseDate(t: string) {
  const m = /^\s*(\d{1,2})[./-](\d{1,2})[./-](\d{4})\s*$/.exec(t) ?? null, iso = /^\d{4}-\d{2}-\d{2}$/.test(t.trim()) ? t.trim() : null;
  const d = iso ?? (m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null);
  return d && !Number.isNaN(Date.parse(d + 'T12:00:00Z')) ? d : null;
}
async function byToken(token: unknown) {
  if (typeof token !== 'string' || token.length < 30) throw Error('Inscripción no encontrada. Vuelve a empezar desde el enlace.');
  const { data } = await admin.from('athletes').select('id,name').eq('enroll_hash', await sha(token)).eq('study', true).maybeSingle();
  if (!data) throw Error('Inscripción no encontrada. Vuelve a empezar desde el enlace.');
  return data;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const action = new URL(req.url).searchParams.get('action');
  try {
    const b = await req.json().catch(() => ({}));
    if (action === 'enroll') {
      if (b.website) return json({ error: 'No válido.' }, 400); // trampa para robots
      const nombre = String(b.nombre ?? '').trim(), apellidos = String(b.apellidos ?? '').trim(), objetivo = String(b.objetivo ?? '').trim(), fecha = parseDate(String(b.fecha ?? ''));
      if (nombre.length < 2 || apellidos.length < 2 || nombre.length > 40 || apellidos.length > 60) return json({ error: 'Escribe tu nombre y tus apellidos.' }, 400);
      if (objetivo.length < 3 || objetivo.length > 80) return json({ error: 'Escribe tu objetivo (p. ej. Ironman Valencia).' }, 400);
      if (!fecha) return json({ error: 'Escribe la fecha del objetivo como 21.10.2027.' }, 400);
      if (b.consent !== true) return json({ error: 'Para participar tienes que aceptar el uso de tus datos.' }, 400);
      const since = new Date(Date.now() - 3600e3).toISOString();
      const { count } = await admin.from('athletes').select('id', { count: 'exact', head: true }).eq('study', true).gte('created_at', since);
      if ((count ?? 0) >= 30) return json({ error: 'Demasiadas inscripciones ahora mismo. Prueba en un rato.' }, 429);
      const { data: coach } = await admin.from('profiles').select('id').eq('email', ADMIN_EMAIL).maybeSingle();
      if (!coach) return json({ error: 'El estudio no está disponible.' }, 500);
      const token = b64(crypto.getRandomValues(new Uint8Array(32))).replace(/[+/=]/g, '');
      const { data: a, error } = await admin.from('athletes').insert({ coach_id: coach.id, name: `${nombre} ${apellidos}`, exam_name: objetivo, exam_date: fecha, goal: goalOf(objetivo) ?? 'run_10k',
        study: true, learning_only: true, enroll_hash: await sha(token), consent_at: new Date().toISOString(), notes: 'Inscrito en el estudio (enlace público).' }).select('id').single();
      if (error) return json({ error: 'No se pudo guardar la inscripción.' }, 500);
      return json({ token, id: a.id });
    }
    const a = await byToken(b.token);
    const { data: cur } = await admin.from('integrations').select('garmin').eq('athlete_id', a.id).maybeSingle();
    if (action === 'garmin') {
      const email = String(b.email ?? '').trim(), password = String(b.password ?? '');
      if (!/^[^@\s]+@[^@\s]+$/.test(email) || password.length < 4) return json({ error: 'Escribe tu email y tu contraseña de Garmin Connect.' }, 400);
      const garmin = { cred: await encrypt({ email, password }), email: email.replace(/^(.).*(@.*)$/, '$1•••$2'), status: 'pending', message: 'Conectando con Garmin…', requested_at: new Date().toISOString() };
      await admin.from('integrations').upsert({ athlete_id: a.id, garmin, updated_at: new Date().toISOString() });
      await tick();
      return json({ ok: true });
    }
    if (action === 'mfa') {
      const code = String(b.code ?? '').replace(/\s/g, '');
      if (!/^\d{4,8}$/.test(code)) return json({ error: 'Escribe el código de Garmin (solo números).' }, 400);
      if (cur?.garmin?.status !== 'mfa') return json({ error: 'Ahora mismo Garmin no está esperando un código.' }, 400);
      await admin.from('integrations').update({ garmin: { ...cur.garmin, mfa_code: await encrypt(code), message: 'Código enviado. Conectando…' }, updated_at: new Date().toISOString() }).eq('athlete_id', a.id);
      return json({ ok: true });
    }
    if (action === 'retry') {
      if (!cur?.garmin) return json({ error: 'Primero escribe tus datos de Garmin.' }, 400);
      await admin.from('integrations').update({ garmin: { ...cur.garmin, hold: false, status: 'pending', mfa_code: null, message: 'Conectando con Garmin…' }, updated_at: new Date().toISOString() }).eq('athlete_id', a.id);
      await tick();
      return json({ ok: true });
    }
    if (action === 'status') {
      const g = cur?.garmin;
      const { count } = await admin.from('garmin_activities').select('id', { count: 'exact', head: true }).eq('athlete_id', a.id);
      return json({ name: a.name, connected: !!g, status: g?.status ?? null, message: g?.message ?? null, activities: count ?? 0 });
    }
    return json({ error: 'Acción desconocida.' }, 400);
  } catch (e) {
    return json({ error: (e as Error).message }, 400);
  }
});
