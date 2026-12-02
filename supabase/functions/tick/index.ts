// «tick»: lanza la sincronización de Garmin (workflow garmin.yml de GitHub Actions).
// La llama cada hora el programador de Supabase (pg_cron) y la app cuando alguien pulsa «Sincronizar ahora».
// Secreto: GITHUB_DISPATCH_TOKEN, una clave de GitHub limitada al repositorio sensei-cloud con permiso «Actions: escritura».
// Para que nadie pueda lanzarla en bucle, no hace nada si ya hay una sincronización en marcha o empezó hace menos de 10 minutos.
const TOKEN = (Deno.env.get('GITHUB_DISPATCH_TOKEN') ?? '').trim();
const REPO = 'bsendagorta/sensei-cloud', WF = 'garmin.yml';
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const gh = (path: string, init: RequestInit = {}) => fetch(`https://api.github.com/repos/${REPO}/${path}`, { ...init, headers: { Authorization: `Bearer ${TOKEN}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'sensei-tick', ...(init.headers ?? {}) } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (!TOKEN) return json({ error: 'Falta GITHUB_DISPATCH_TOKEN en Supabase → Edge Functions → Secrets.' }, 500);
  try {
    const r = await gh(`actions/workflows/${WF}/runs?per_page=1`);
    if (!r.ok) return json({ error: `GitHub respondió ${r.status} al consultar.` }, 502);
    const last = (await r.json()).workflow_runs?.[0];
    if (last && (last.status !== 'completed' || Date.now() - Date.parse(last.created_at) < 10 * 60e3))
      return json({ started: false, message: last.status !== 'completed' ? 'Ya hay una sincronización en marcha.' : 'Se sincronizó hace menos de 10 minutos.' });
    const d = await gh(`actions/workflows/${WF}/dispatches`, { method: 'POST', body: JSON.stringify({ ref: 'main' }) });
    if (d.status !== 204) return json({ error: `GitHub respondió ${d.status} al lanzar.` }, 502);
    return json({ started: true, message: 'Sincronizando: tarda uno o dos minutos.' });
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
});
