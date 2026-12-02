// Acceso a datos. Con Supabase configurado (config.js) usa la nube; si no, un modo de prueba guardado en este navegador.
import { CONFIG } from './config.js';
import { TEMPLATES } from './core.js';

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Math.random().toString(36).slice(2) + Date.now());

// ── Nube ──
async function cloud() {
  const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2.45.4');
  const sb = createClient(CONFIG.supabaseUrl, CONFIG.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  const ok = ({ data, error }) => { if (error) throw Error(error.message); return data; };
  return {
    mode: 'cloud',
    async me() {
      // getSession lee la sesión guardada (rápido y sin bloquear); getUser podía quedarse esperando al refrescar el token.
      const { data } = await sb.auth.getSession(); const u = data.session?.user; if (!u) return null;
      // Si la sesión ya no vale en el servidor (cerrada en otro dispositivo), se cierra aquí y se pide entrar de nuevo.
      const chk = await Promise.race([sb.auth.getUser(), new Promise((r) => setTimeout(() => r({}), 6000))]);
      if (chk.error?.status === 403 || chk.error?.status === 401) { await sb.auth.signOut({ scope: 'local' }); return null; }
      const p = ok(await sb.from('profiles').select('*').eq('id', u.id).maybeSingle());
      return { id: u.id, email: u.email, name: p?.name ?? u.email, role: p?.role ?? 'athlete', status: p?.status ?? 'pending', onboarded: !!p?.onboarded, profile: p ?? {} };
    },
    // select_account: deja elegir otra cuenta de Google aunque el móvil tenga una guardada.
    async signInGoogle() { ok(await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: 'select_account' } } })); },
    async signUp(name, email, password) { const d = ok(await sb.auth.signUp({ email, password, options: { data: { full_name: name } } })); return !!d.session; },
    async signInPassword(email, password) { const { error } = await sb.auth.signInWithPassword({ email, password }); if (error) throw Error(/invalid/i.test(error.message) ? 'Email o contraseña incorrectos.' : error.message); },
    async saveRoutine(r) { return ok(await sb.rpc('save_routine', { p: r })); },
    async setAthleteName(aid, n) { return ok(await sb.rpc('set_athlete_name', { p_athlete: aid, p_name: n })); },
    async accountOf(uid) { return uid ? ok(await sb.from('profiles').select('id,email,name,status,role,created_at,goal,level,sex,height_cm,weight_kg,birth_year').eq('id', uid).maybeSingle()) : null; },
    async setMyName(n) { return ok(await sb.rpc('set_my_name', { p_name: n })); },
    async saveQuestionnaire(q) { return ok(await sb.rpc('save_questionnaire', { p: q })); },
    async profileOf(uid) { return uid ? ok(await sb.from('profiles').select('*').eq('id', uid).maybeSingle()) : null; },
    async signIn(email) { ok(await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + location.pathname } })); },
    async signOut() { await sb.auth.signOut({ scope: 'local' }); }, // solo este dispositivo
    // Nunca llamar a Supabase dentro del aviso (bloqueo interno de supabase-js): se aplaza con setTimeout.
    onAuth(cb) { sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_IN' || ev === 'SIGNED_OUT') setTimeout(() => cb(ev), 0); }); },
    async pending() { return ok(await sb.from('profiles').select('id,email,name,status,created_at,goal,level,sex,height_cm,weight_kg,birth_year,days_per_week,onboarded').neq('status', 'approved').order('created_at')); },
    async deleteAthlete(aid, account) { return ok(await sb.rpc('delete_athlete', { p_athlete: aid, p_account: account })); },
    async deleteAccount(uid) { return ok(await sb.rpc('delete_account', { p_user: uid })); },
    async review(uid, okay, goal) { return ok(await sb.rpc('review_user', { p_user: uid, p_ok: okay, p_goal: goal })); },
    async athletes() { return ok(await sb.from('athletes').select('*').order('name')); },
    async createAthlete(a, template) {
      const me = (await sb.auth.getSession()).data.session?.user;
      const row = ok(await sb.from('athletes').insert({ ...a, coach_id: me.id }).select().single());
      await this.seedTests(row.id, template);
      return row;
    },
    async seedTests(aid, template) {
      const tests = (TEMPLATES[template]?.tests ?? []).map((t, i) => ({ ...t, athlete_id: aid, sort: i }));
      if (tests.length) ok(await sb.from('tests').insert(tests));
    },
    async updateAthlete(id, patch) { return ok(await sb.from('athletes').update(patch).eq('id', id).select().single()); },
    async tests(aid) { return ok(await sb.from('tests').select('*').eq('athlete_id', aid).order('sort')); },
    async saveTest(t) { return ok(await sb.from('tests').upsert(t).select().single()); },
    async deleteTest(id) { ok(await sb.from('tests').delete().eq('id', id)); },
    async controls(aid) { return ok(await sb.from('controls').select('*').eq('athlete_id', aid).order('date')); },
    async addControl(c) { return ok(await sb.from('controls').insert(c).select().single()); },
    async deleteControl(id) { ok(await sb.from('controls').delete().eq('id', id)); },
    async sessions(aid, from, to) { return all((a, b) => sb.from('sessions').select('*').eq('athlete_id', aid).gte('date', from).lte('date', to).order('date').order('id').range(a, b)); },
    async saveSession(s) { return ok(await sb.from('sessions').upsert({ ...s, updated_at: new Date().toISOString() }).select().single()); },
    async deleteSession(id) { ok(await sb.from('sessions').delete().eq('id', id)); },
    async markPush(id) { ok(await sb.from('sessions').update({ garmin_push: 'pending', garmin_push_msg: null }).eq('id', id)); },
    async wellness(aid, from) { return all((a, b) => sb.from('garmin_wellness').select('*').eq('athlete_id', aid).gte('date', from).order('date').range(a, b)); },
    // Strava: lo gestiona la función del servidor «strava» (los tokens nunca llegan al navegador).
    async strava(action, aid, extra = {}) { return this.fn('strava', action, aid, extra); },
    async garmin(action, aid, extra = {}) { return this.fn('garmin', action, aid, extra); },
    async tick() { const { data, error } = await sb.functions.invoke('tick', { body: {} }); if (error) throw Error('No se pudo lanzar la sincronización.'); if (data?.error) throw Error(data.error); return data; },
    async plan(aid, extra) { return this.fn('plan', 'propose', aid, extra); },
    async review(aid, extra) { return this.fn('review', 'run', aid, extra); },
    async lastReview(aid) { const { data } = await sb.from('ai_reviews').select('created_at,data').eq('athlete_id', aid).order('created_at', { ascending: false }).limit(1); return data?.[0] ?? null; },
    async fn(name, action, aid, extra = {}, retry = true) {
      const tok = (await sb.auth.getSession()).data.session?.access_token;
      const r = await fetch(`${CONFIG.supabaseUrl}/functions/v1/${name}?action=${action}`, { method: 'POST', headers: { Authorization: `Bearer ${tok}`, apikey: CONFIG.supabaseAnonKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ athlete_id: aid, ...extra }) });
      const j = await r.json().catch(() => ({}));
      // Sesión caducada o cerrada desde otro dispositivo: se renueva una vez; si no se puede, hay que volver a entrar.
      if (j.error === 'Sin sesión.' && retry) { const { error } = await sb.auth.refreshSession(); if (!error) return this.fn(name, action, aid, extra, false); await sb.auth.signOut({ scope: 'local' }); throw Error('Tu sesión ha caducado: vuelve a entrar.'); }
      if (!r.ok || j.error) throw Error(j.error || `Error ${r.status} del servidor.`); return j;
    },
    async garminActivities(aid, from) { return (await all((a, b) => sb.from('garmin_activities').select('date,data').eq('athlete_id', aid).gte('date', from).order('date').order('id').range(a, b))).map((r) => ({ ...r.data, date: r.date })); },
    async garminMetrics(aid) { return all((a, b) => sb.from('garmin_metrics').select('date,kind,data').eq('athlete_id', aid).order('date', { ascending: false }).range(a, b)); },
    async garminActivity(aid, id) { return ok(await sb.from('garmin_activities').select('data').eq('athlete_id', aid).eq('id', id).maybeSingle())?.data ?? null; },
  };
}

// ── Modo de prueba (sin nube): todo en este navegador, con un entrenador y dos deportistas de ejemplo ──
function demo() {
  const KEY = 'sensei-demo-v1';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) ?? null; } catch { return null; } };
  const save = (d) => { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch {} };
  let D = load();
  if (!D) {
    const coach = 'demo-coach', a1 = uid(), a2 = uid(), t = new Date().toISOString().slice(0, 10);
    const ad = (n) => { const d = new Date(t + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
    D = {
      user: null, users: { [coach]: { id: coach, email: 'entrenador@demo', name: 'Entrenador (demo)', role: 'admin' } },
      athletes: [
        { id: a1, coach_id: coach, user_id: coach, name: 'Beltran', email: 'entrenador@demo', exam_name: 'Bombero AENA', exam_date: '2027-01-15', exam_date_confirmed: false },
        { id: a2, coach_id: coach, user_id: null, name: 'Deportista de ejemplo', email: 'deportista@demo', exam_name: 'Bombero AENA', exam_date: '2027-03-01', exam_date_confirmed: false },
      ],
      tests: [], controls: [], sessions: [],
    };
    for (const a of [a1, a2]) TEMPLATES.aena_h.tests.forEach((x, i) => D.tests.push({ ...x, id: uid(), athlete_id: a, sort: i }));
    const c = (a, k, d, v, e = false) => D.controls.push({ id: uid(), athlete_id: a, test_key: k, date: d, value: v, estimated: e, notes: '' });
    c(a1, 'pull', ad(-26), 21); c(a1, 'pull', ad(0), 24); c(a1, 'bench', ad(-26), 35); c(a1, 'bench', ad(0), 34); c(a1, 'rope', ad(-8), 5, true);
    c(a1, 'flex', ad(-21), 26); c(a1, 'speed', ad(-13), 8.51); c(a1, 'endurance', ad(-17), 334.1);
    c(a2, 'pull', ad(-10), 14); c(a2, 'endurance', ad(-6), 352);
    const s = (a, d, name, type, status = 'planned', time = '') => D.sessions.push({ id: uid(), athlete_id: a, date: d, time, status, name, type, blocks: [], notes: '' });
    s(a1, ad(0), 'Gimnasio · test 30 s + circuito', 'strength_training', 'completed', '20:01'); s(a1, ad(1), 'Rodaje · 45 min', 'running');
    s(a1, ad(3), 'Pista · 3 × (3 × 300 a 54")', 'track_running'); s(a2, ad(2), 'Gimnasio · fuerza máxima', 'strength_training');
    save(D);
  }
  const me = () => (D.user ? D.users[D.user] : null);
  const listeners = [];
  return {
    mode: 'demo',
    async me() { return me(); },
    async signIn(email) {
      let u = Object.values(D.users).find((x) => x.email === email);
      if (!u) { u = { id: uid(), email, name: email.split('@')[0], role: 'athlete' }; D.users[u.id] = u; for (const a of D.athletes) if (!a.user_id && a.email === email) a.user_id = u.id; }
      D.user = u.id; save(D); listeners.forEach((f) => f());
    },
    async signOut() { D.user = null; save(D); listeners.forEach((f) => f()); },
    onAuth(cb) { listeners.push(cb); },
    async athletes() { const m = me(); return D.athletes.filter((a) => a.coach_id === m?.id || a.user_id === m?.id).sort((a, b) => a.name.localeCompare(b.name)); },
    async createAthlete(a, template) { const row = { ...a, id: uid(), coach_id: me().id, user_id: null }; D.athletes.push(row); (TEMPLATES[template]?.tests ?? []).forEach((t, i) => D.tests.push({ ...t, id: uid(), athlete_id: row.id, sort: i })); save(D); return row; },
    async updateAthlete(id, patch) { const a = D.athletes.find((x) => x.id === id); Object.assign(a, patch); save(D); return a; },
    async tests(aid) { return D.tests.filter((t) => t.athlete_id === aid).sort((a, b) => a.sort - b.sort); },
    async saveTest(t) { if (!t.id) t.id = uid(); const i = D.tests.findIndex((x) => x.id === t.id); if (i >= 0) D.tests[i] = t; else D.tests.push(t); save(D); return t; },
    async deleteTest(id) { D.tests = D.tests.filter((t) => t.id !== id); save(D); },
    async controls(aid) { return D.controls.filter((c) => c.athlete_id === aid).sort((a, b) => a.date.localeCompare(b.date)); },
    async addControl(c) { const row = { ...c, id: uid() }; D.controls.push(row); save(D); return row; },
    async deleteControl(id) { D.controls = D.controls.filter((c) => c.id !== id); save(D); },
    async sessions(aid, from, to) { return D.sessions.filter((s) => s.athlete_id === aid && s.date >= from && s.date <= to).sort((a, b) => (a.date + (a.time ?? '')).localeCompare(b.date + (b.time ?? ''))); },
    async saveSession(s) { if (!s.id) s.id = uid(); const i = D.sessions.findIndex((x) => x.id === s.id); if (i >= 0) D.sessions[i] = s; else D.sessions.push(s); save(D); return s; },
    async deleteSession(id) { D.sessions = D.sessions.filter((s) => s.id !== id); save(D); },
    async markPush() {},
    async tick() { return { message: 'Sin nube.' }; },
    async wellness() { return []; },
    async garminActivity() { return null; },
    async garminActivities() { return []; },
    async garminMetrics() { return []; },
    async lastReview() { return null; },
    async review() { throw Error('Necesita la nube.'); },
    async pending() { return []; },
    async saveQuestionnaire() {},
    async saveRoutine() {},
    async setMyName() {},
    async setAthleteName() {},
    async accountOf() { return null; },
    async profileOf() { return null; },
    async signUp() { return true; },
    async signInPassword(e) { return this.signIn(e); },
    async deleteAthlete() {},
    async deleteAccount() {},
    async review() { return {}; },
    async seedTests() {},
    async strava() { throw Error('Strava solo funciona con la nube configurada.'); },
    async garmin() { throw Error('Garmin solo funciona con la nube configurada.'); },
    async plan() { throw Error('Las propuestas con Claude solo funcionan con la nube configurada.'); },
    reset() { localStorage.removeItem(KEY); },
  };
}

// Supabase devuelve como máximo 1000 filas por consulta: se pide por páginas hasta tenerlo todo.
async function all(q) { const out = []; for (let a = 0; ; a += 1000) { const { data, error } = await q(a, a + 999); if (error) throw Error(error.message); out.push(...(data ?? [])); if (!data || data.length < 1000) return out; } }
export async function connect() {
  if (CONFIG.supabaseUrl && CONFIG.supabaseAnonKey) return cloud();
  return demo();
}
