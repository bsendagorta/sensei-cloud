// Conexión con Strava para Sensei (Supabase Edge Function «strava»).
// Cada deportista conecta SU cuenta; los tokens se guardan en public.integrations (nunca legibles desde la app)
// y las actividades en public.strava_activities, que solo ve el propio deportista (acuerdo de la API de Strava).
// Acciones: ?action=connect | callback | sync | status | disconnect.
// Secretos: STRAVA_CLIENT_ID y STRAVA_CLIENT_SECRET (los pone el dueño del proyecto en Supabase → Edge Functions → Secrets).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

const URL_ = Deno.env.get('SUPABASE_URL')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const CID = Deno.env.get('STRAVA_CLIENT_ID') ?? '';
const CSECRET = Deno.env.get('STRAVA_CLIENT_SECRET') ?? '';
const APP = 'https://bsendagorta.github.io/sensei-cloud/';
const CALLBACK = `${URL_}/functions/v1/strava?action=callback`;
const admin = createClient(URL_, SERVICE, { auth: { persistSession: false } });

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const back = (q: string) => new Response(null, { status: 302, headers: { Location: `${APP}#strava=${q}` } });

// Firma del parámetro state (evita que alguien conecte su Strava a la ficha de otro).
async function sign(text: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(CSECRET + SERVICE.slice(-16)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text)));
  return btoa(String.fromCharCode(...sig)).replace(/[+/=]/g, (c) => ({ '+': '-', '/': '_', '=': '' }[c]!));
}

// Quién llama y si es el propio deportista (solo él puede conectar o leer su Strava).
async function selfAthlete(req: Request, aid: string) {
  const auth = req.headers.get('Authorization') ?? '';
  const u = createClient(URL_, ANON, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data } = await u.auth.getUser(); if (!data.user) throw Error('Sin sesión.');
  const { data: a } = await admin.from('athletes').select('id,user_id').eq('id', aid).maybeSingle();
  if (!a || a.user_id !== data.user.id) throw Error('Solo el propio deportista puede conectar su Strava.');
  return data.user;
}

async function token(aid: string) {
  const { data } = await admin.from('integrations').select('strava').eq('athlete_id', aid).maybeSingle();
  const s = data?.strava; if (!s?.refresh_token) return null;
  if (s.expires_at > Date.now() / 1000 + 120) return s;
  const r = await fetch('https://www.strava.com/oauth/token', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_id: CID, client_secret: CSECRET, grant_type: 'refresh_token', refresh_token: s.refresh_token }) });
  if (!r.ok) throw Error('Strava no renovó el acceso: vuelve a conectar.');
  const t = await r.json(); const next = { ...s, access_token: t.access_token, refresh_token: t.refresh_token, expires_at: t.expires_at };
  await admin.from('integrations').upsert({ athlete_id: aid, strava: next, updated_at: new Date().toISOString() });
  return next;
}

const hm = (t?: string | null) => { const m = /(\d{2}):(\d{2})/.exec(t ?? ''); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };

// Trae actividades de Strava y las empareja con las de Garmin del mismo día (inicio a ±3 min).
// La primera vez descarga TODO el historial; después, solo lo nuevo. Son datos solo para su dueño:
// no alimentan el aprendizaje ni se envían a la IA (condiciones de la API de Strava).
async function sync(aid: string) {
  const s = await token(aid); if (!s) throw Error('Strava no está conectado.');
  const { data: last } = await admin.from('strava_activities').select('date').eq('athlete_id', aid).order('date', { ascending: false }).limit(1);
  const full = !s.history_done; // la primera vez (o si aún no se completó) se baja todo el historial
  const since = !full && last?.[0]?.date ? Date.parse(last[0].date + 'T00:00:00Z') / 1000 - 86400 : 0;
  let complete = true;
  const acts: any[] = [];
  for (let page = 1; page <= 50; page++) {
    const r = await fetch(`https://www.strava.com/api/v3/athlete/activities?after=${Math.floor(since)}&per_page=200&page=${page}`, { headers: { Authorization: `Bearer ${s.access_token}` } });
    if (r.status === 429) { complete = false; break; } // límite de Strava: lo que falte entra en la próxima sincronización
    if (!r.ok) throw Error(`Strava respondió ${r.status}.`);
    const xs = await r.json(); acts.push(...xs); if (xs.length < 200) break;
  }
  const markDone = async () => { if (full && complete) { const { data } = await admin.from('integrations').select('strava').eq('athlete_id', aid).maybeSingle(); if (data?.strava) await admin.from('integrations').update({ strava: { ...data.strava, history_done: true } }).eq('athlete_id', aid); } };
  if (!acts.length) { await markDone(); return 0; }
  const dates = [...new Set(acts.map((a) => a.start_date_local.slice(0, 10)))], gs: any[] = [];
  for (let i = 0; i < dates.length; i += 150) {
    const { data } = await admin.from('garmin_activities').select('id,date,time:data->>time').eq('athlete_id', aid).in('date', dates.slice(i, i + 150));
    gs.push(...(data ?? []));
  }
  const rows = acts.map((a) => {
    const date = a.start_date_local.slice(0, 10), start = hm(a.start_date_local.slice(11, 16));
    const g = gs.find((x) => x.date === date && start != null && hm(x.time) != null && Math.abs(hm(x.time)! - start) <= 3);
    return { athlete_id: aid, id: String(a.id), date, data: { id: String(a.id), name: a.name, sport_type: a.sport_type, start_local: a.start_date_local.replace('Z', ''), moving_time: a.moving_time, elapsed_time: a.elapsed_time, distance: a.distance, calories: a.calories ?? null, relative_effort: a.suffer_score ?? null, garmin_id: g?.id ?? null } };
  });
  for (let i = 0; i < rows.length; i += 500) await admin.from('strava_activities').upsert(rows.slice(i, i + 500));
  const byGarmin = new Map(rows.filter((r) => r.data.garmin_id).map((r) => [r.data.garmin_id, r.id]));
  const { data: open } = await admin.from('sessions').select('id,garmin_id').eq('athlete_id', aid).not('garmin_id', 'is', null).is('strava_id', null);
  for (const x of open ?? []) if (byGarmin.has(x.garmin_id)) await admin.from('sessions').update({ strava_id: byGarmin.get(x.garmin_id) }).eq('id', x.id);
  await markDone();
  return rows.length;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const url = new URL(req.url), action = url.searchParams.get('action');
  try {
    if (!CID || !CSECRET) return json({ error: 'Falta configurar STRAVA_CLIENT_ID y STRAVA_CLIENT_SECRET en Supabase.' }, 500);
    if (action === 'callback') {
      const code = url.searchParams.get('code'), state = url.searchParams.get('state') ?? '', [aid, uid, sig] = state.split('.');
      if (url.searchParams.get('error') || !code) return back('cancelado');
      if (!aid || sig !== (await sign(`${aid}.${uid}`))) return back('error');
      const r = await fetch('https://www.strava.com/oauth/token', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_id: CID, client_secret: CSECRET, code, grant_type: 'authorization_code' }) });
      if (!r.ok) return back('error');
      const t = await r.json();
      await admin.from('integrations').upsert({ athlete_id: aid, strava: { access_token: t.access_token, refresh_token: t.refresh_token, expires_at: t.expires_at, scope: url.searchParams.get('scope'), athlete: { id: t.athlete?.id, name: [t.athlete?.firstname, t.athlete?.lastname].filter(Boolean).join(' ') }, connected_at: new Date().toISOString() }, updated_at: new Date().toISOString() });
      // El historial completo puede tardar: se descarga en segundo plano y la app vuelve enseguida.
      const job = sync(aid).catch(() => { /* se puede repetir desde la app */ });
      const ER = (globalThis as any).EdgeRuntime; if (ER?.waitUntil) ER.waitUntil(job); else await job;
      return back('ok');
    }
    const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {};
    const aid = body.athlete_id ?? url.searchParams.get('athlete_id'); if (!aid) return json({ error: 'Falta athlete_id.' }, 400);
    const user = await selfAthlete(req, aid);
    if (action === 'connect') {
      const state = `${aid}.${user.id}.${await sign(`${aid}.${user.id}`)}`;
      const q = new URLSearchParams({ client_id: CID, redirect_uri: CALLBACK, response_type: 'code', approval_prompt: 'auto', scope: 'read,activity:read_all', state });
      return json({ url: `https://www.strava.com/oauth/authorize?${q}` });
    }
    if (action === 'status') {
      const { data } = await admin.from('integrations').select('strava').eq('athlete_id', aid).maybeSingle();
      const { count } = await admin.from('strava_activities').select('id', { count: 'exact', head: true }).eq('athlete_id', aid);
      return json({ connected: !!data?.strava?.refresh_token, name: data?.strava?.athlete?.name ?? null, since: data?.strava?.connected_at ?? null, activities: count ?? 0 });
    }
    if (action === 'sync') return json({ added: await sync(aid) });
    if (action === 'disconnect') {
      const s = await token(aid).catch(() => null);
      if (s) await fetch('https://www.strava.com/oauth/deauthorize', { method: 'POST', headers: { Authorization: `Bearer ${s.access_token}` } });
      await admin.from('integrations').update({ strava: null, updated_at: new Date().toISOString() }).eq('athlete_id', aid);
      if (body.delete_data) { await admin.from('strava_activities').delete().eq('athlete_id', aid); await admin.from('sessions').update({ strava_id: null }).eq('athlete_id', aid); }
      return json({ ok: true });
    }
    return json({ error: 'Acción desconocida.' }, 400);
  } catch (e) {
    return json({ error: (e as Error).message }, 400);
  }
});
