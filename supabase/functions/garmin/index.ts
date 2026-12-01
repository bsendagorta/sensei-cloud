// Conexión con Garmin Connect para Sensei (Supabase Edge Function «garmin»).
// Garmin no tiene una conexión abierta (OAuth) para particulares: el deportista escribe aquí su email y contraseña de Garmin,
// que se guardan CIFRADOS en public.integrations (nunca legibles desde la app). El proceso programado de GitHub Actions
// (garmin_cloud/sync.py) los usa una sola vez para obtener un token de sesión, borra la contraseña y descarga sus datos.
// Acciones: ?action=save | status | disconnect. Solo el propio deportista.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

const URL_ = Deno.env.get('SUPABASE_URL')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const admin = createClient(URL_, SERVICE, { auth: { persistSession: false } });
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

// Clave de cifrado derivada de la clave de servicio (la misma derivación usa garmin_cloud/sync.py).
async function key() {
  const raw = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(SERVICE + ':sensei-garmin'));
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
}
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
async function encrypt(obj: unknown) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(), new TextEncoder().encode(JSON.stringify(obj))));
  return { iv: b64(iv), ct: b64(ct) };
}

async function selfAthlete(req: Request, aid: string) {
  const u = createClient(URL_, ANON, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false } });
  const { data } = await u.auth.getUser(); if (!data.user) throw Error('Sin sesión.');
  const { data: a } = await admin.from('athletes').select('id,user_id').eq('id', aid).maybeSingle();
  if (!a || a.user_id !== data.user.id) throw Error('Solo el propio deportista puede conectar su Garmin.');
  const { data: p } = await admin.from('profiles').select('status').eq('id', data.user.id).maybeSingle();
  if (p?.status !== 'approved') throw Error('Tu acceso aún no está aprobado.');
}
const mask = (e: string) => e.replace(/^(.).*(@.*)$/, '$1•••$2');

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const action = new URL(req.url).searchParams.get('action');
  try {
    const body = await req.json().catch(() => ({}));
    const aid = body.athlete_id; if (!aid) return json({ error: 'Falta athlete_id.' }, 400);
    await selfAthlete(req, aid);
    const { data: cur } = await admin.from('integrations').select('garmin').eq('athlete_id', aid).maybeSingle();
    if (action === 'save') {
      const email = String(body.email ?? '').trim(), password = String(body.password ?? '');
      if (!/^[^@\s]+@[^@\s]+$/.test(email) || password.length < 4) return json({ error: 'Escribe tu email y tu contraseña de Garmin Connect.' }, 400);
      const garmin = { cred: await encrypt({ email, password }), email: mask(email), status: 'pending', message: 'Conectando en la próxima sincronización (cada hora).', requested_at: new Date().toISOString() };
      await admin.from('integrations').upsert({ athlete_id: aid, garmin, updated_at: new Date().toISOString() });
      return json({ ok: true, status: garmin.status, message: garmin.message });
    }
    if (action === 'status') {
      const g = cur?.garmin;
      return json({ connected: !!g, status: g?.status ?? null, email: g?.email ?? null, message: g?.message ?? null, last_sync: g?.last_sync ?? null });
    }
    if (action === 'disconnect') {
      await admin.from('integrations').update({ garmin: null, updated_at: new Date().toISOString() }).eq('athlete_id', aid);
      if (body.delete_data) { await admin.from('garmin_activities').delete().eq('athlete_id', aid); await admin.from('garmin_wellness').delete().eq('athlete_id', aid); }
      return json({ ok: true });
    }
    return json({ error: 'Acción desconocida.' }, 400);
  } catch (e) {
    return json({ error: (e as Error).message }, 400);
  }
});
