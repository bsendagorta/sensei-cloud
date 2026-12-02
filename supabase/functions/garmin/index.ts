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

// Clave de cifrado compartida con garmin_cloud/sync.py: vive en public.app_keys (solo la lee la clave de servicio).
let KEY: CryptoKey | null = null;
async function key() {
  if (KEY) return KEY;
  const { data } = await admin.from('app_keys').select('value').eq('name', 'garmin').maybeSingle();
  if (!data?.value) throw Error('Falta la clave de cifrado de Garmin en el servidor.');
  KEY = await crypto.subtle.importKey('raw', Uint8Array.from(atob(data.value), (c) => c.charCodeAt(0)), 'AES-GCM', false, ['encrypt', 'decrypt']);
  return KEY;
}
// Clave antigua (derivada de la clave de servicio): solo para pasar al formato nuevo lo guardado antes.
async function legacyKey() {
  const raw = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(SERVICE + ':sensei-garmin'));
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
}
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function encrypt(obj: unknown) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(), new TextEncoder().encode(JSON.stringify(obj))));
  return { iv: b64(iv), ct: b64(ct) };
}
async function tryDecrypt(box: { iv: string; ct: string }, k: CryptoKey) {
  try { return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, k, unb64(box.ct)))); } catch { return null; }
}
// Si lo guardado está cifrado con la clave antigua, se vuelve a cifrar con la nueva (sin pedir de nuevo la contraseña).
async function migrate(aid: string, g: any) {
  if (!g) return g; let changed = false; const out = { ...g };
  for (const f of ['cred', 'tokens']) {
    if (!g[f] || (await tryDecrypt(g[f], await key()))) continue;
    const old = await tryDecrypt(g[f], await legacyKey());
    if (old) { out[f] = await encrypt(old); changed = true; }
  }
  if (changed) { out.status = out.status === 'error' ? 'pending' : out.status; out.message = 'Conectando en la próxima sincronización (cada hora).'; await admin.from('integrations').update({ garmin: out, updated_at: new Date().toISOString() }).eq('athlete_id', aid); }
  return out;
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
    if (action === 'mfa') { // código de verificación en dos pasos que Garmin acaba de enviar
      const code = String(body.code ?? '').replace(/\s/g, '');
      if (!/^\d{4,8}$/.test(code)) return json({ error: 'Escribe el código de Garmin (solo números).' }, 400);
      if (cur?.garmin?.status !== 'mfa') return json({ error: 'Ahora mismo Garmin no está esperando un código.' }, 400);
      await admin.from('integrations').update({ garmin: { ...cur.garmin, mfa_code: await encrypt(code), message: 'Código enviado. Conectando…' }, updated_at: new Date().toISOString() }).eq('athlete_id', aid);
      return json({ ok: true, message: 'Código enviado. Conectando…' });
    }
    if (action === 'retry') {
      if (!cur?.garmin) return json({ error: 'Garmin no está conectado.' }, 400);
      await admin.from('integrations').update({ garmin: { ...cur.garmin, hold: false, status: 'pending', mfa_code: null, message: 'Se reintentará en la próxima sincronización: Garmin te enviará un código y tendrás 10 minutos para escribirlo aquí.' }, updated_at: new Date().toISOString() }).eq('athlete_id', aid);
      return json({ ok: true });
    }
    if (action === 'status') {
      const g = await migrate(aid, cur?.garmin);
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
