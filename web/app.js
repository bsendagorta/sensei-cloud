import { connect } from './data.js';
import { TEMPLATES, SESSION_TYPES, nota, fmtValue, parseValue, days, addDays, monday, todayISO, level, gapText, summary, validateSession, lowerIsBetter, backtest, readiness, weekly } from './core.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n1 = (x, d = 1) => (Number.isFinite(x) ? x.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—');
const dShort = (d) => new Date(d + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }).replace('.', '');
const dLong = (d) => new Date(d + 'T12:00:00').toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const tone = (n) => (n == null ? 'none' : n >= 9.5 ? 'good' : n >= 8 ? 'ok' : n >= 6.5 ? 'watch' : 'bad');

let db, me, athletes = [], S = { view: 'home', aid: null, sub: 'hoy', week: monday(todayISO()) };
const app = () => $('#app');

function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 2600); }
async function guard(fn) { try { await fn(); } catch (e) { toast(e.message || String(e)); } }

// ── Arranque ──
async function boot() {
  db = await connect();
  db.onAuth(() => start());
  await start();
  const h = /strava=(\w+)/.exec(location.hash)?.[1];
  if (h) { history.replaceState(null, '', location.pathname); S.view = 'profile'; await render(); toast(h === 'ok' ? 'Strava conectado: actividades sincronizadas' : h === 'cancelado' ? 'Conexión con Strava cancelada' : 'No se pudo conectar Strava. Inténtalo de nuevo.'); }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
}
let starting = null;
async function start() { if (starting) return starting; starting = start1().finally(() => (starting = null)); return starting; }
async function start1() {
  me = await db.me();
  if (!me) return renderLogin();
  athletes = await db.athletes();
  const self = athletes.find((a) => a.user_id === me.id);
  if (me.role !== 'admin') { S = { ...S, view: 'athlete', aid: self?.id ?? null }; }
  render();
}

// ── Login ──
function renderLogin(sent = false) {
  app().innerHTML = `<main class="login"><div class="brand"><span class="flame"></span>Sensei</div>
  <h1>Tu camino al 10</h1><p class="muted">Entra con tu cuenta de Google o con un enlace a tu email, sin contraseña.</p>
  ${db.mode === 'cloud' && !sent ? `<button class="btn google" id="google"><svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>Entrar con Google</button><div class="or">o con tu email</div>` : ''}
  ${sent ? `<p class="ok-box">Revisa tu correo y abre el enlace en este dispositivo.</p>` : `<form id="login"><input type="email" id="email" placeholder="tu@email.com" autocomplete="email" required><button class="btn primary" type="submit">Enviarme el enlace</button></form>`}
  ${db.mode === 'demo' ? `<div class="demo-box"><p><b>Modo de prueba</b> (sin nube configurada): los datos se guardan solo en este navegador.</p><div class="row"><button class="btn" data-demo="entrenador@demo">Entrar como entrenador</button><button class="btn" data-demo="deportista@demo">Entrar como deportista</button></div></div>` : ''}</main>`;
  $('#login')?.addEventListener('submit', (e) => { e.preventDefault(); guard(async () => { await db.signIn($('#email').value.trim()); if (db.mode === 'cloud') renderLogin(true); }); });
  $('#google')?.addEventListener('click', () => guard(() => db.signInGoogle()));
  app().querySelectorAll('[data-demo]').forEach((b) => (b.onclick = () => guard(() => db.signIn(b.dataset.demo))));
}

// ── Estructura: cabecera + contenido + barra inferior ──
function tabs() {
  const admin = me.role === 'admin';
  const self = selfId(), own = S.view === 'athlete' && S.aid === self && (S.asSelf || !admin);
  const items = admin ? [['home', 'Equipo', 'team'], ...(self ? [['me', 'Mi entreno', 'flame']] : []), ['calendar', 'Calendario', 'cal'], ['profile', 'Perfil', 'user']] : [['athlete', 'Hoy', 'flame'], ['calendar', 'Calendario', 'cal'], ['profile', 'Perfil', 'user']];
  const sel = (v) => (admin ? (v === 'me' ? own : v === 'home' ? S.view === 'home' || (S.view === 'athlete' && !own) : S.view === v) : S.view === v);
  return `<nav class="tabbar">${items.map(([v, label, ic]) => `<button data-nav="${v}" aria-selected="${sel(v)}">${icon(ic)}<span>${label}</span></button>`).join('')}</nav>`;
}
const selfId = () => athletes.find((a) => a.user_id === me?.id)?.id ?? null;
const ICONS = {
  team: '<path d="M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm8 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2 19c0-3 3-5 6-5s6 2 6 5zm12 0c0-1.5-.5-2.8-1.4-3.8.9-.8 2.1-1.2 3.4-1.2 3 0 6 2 6 5z"/>',
  cal: '<path d="M4 6h16v14H4zM4 10h16M8 3v5m8-5v5" fill="none" stroke="currentColor" stroke-width="2"/>',
  user: '<path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-8 9c0-4 4-6 8-6s8 2 8 6z"/>',
  flame: '<path d="M12 2c1 4 5 6 5 11a5 5 0 0 1-10 0c0-3 2-4 2-7 2 1 3 3 3 5 1-2 1-5 0-9z"/>',
  plus: '<path d="M11 4h2v16h-2zM4 11h16v2H4z"/>',
  back: '<path d="M15 4 7 12l8 8" fill="none" stroke="currentColor" stroke-width="2.4"/>',
};
const icon = (k) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICONS[k]}</svg>`;

async function render() {
  const v = S.view;
  let body = '';
  if (v === 'home') body = await viewTeam();
  else if (v === 'athlete') body = S.aid ? await viewAthlete() : `<header class="top"><h1>Hola</h1></header><p class="muted pad">Tu entrenador aún no ha creado tu ficha con este email (${esc(me.email)}). Pídele que te añada.</p>`;
  else if (v === 'calendar') body = await viewCalendar();
  else if (v === 'profile') body = viewProfile();
  app().innerHTML = `<main class="screen">${body}</main>${tabs()}`;
  bind();
  if (v === 'profile') stravaBox();
}

function bind() {
  app().querySelectorAll('[data-nav]').forEach((b) => (b.onclick = () => { const v = b.dataset.nav; if (v === 'me') { S.view = 'athlete'; S.aid = selfId(); S.sub = 'hoy'; S.asSelf = true; } else { S.view = v; if (v === 'athlete' && me.role !== 'admin') S.aid = selfId(); } render(); }));
  app().querySelectorAll('[data-open]').forEach((b) => (b.onclick = () => { S.view = 'athlete'; S.aid = b.dataset.open; S.sub = 'hoy'; S.asSelf = false; render(); }));
  app().querySelectorAll('[data-sub]').forEach((b) => (b.onclick = () => { S.sub = b.dataset.sub; render(); }));
  app().querySelectorAll('[data-week]').forEach((b) => (b.onclick = () => { S.week = addDays(S.week, Number(b.dataset.week) * 7); render(); }));
  app().querySelectorAll('[data-act]').forEach((b) => (b.onclick = () => guard(() => ACTIONS[b.dataset.act](b.dataset))));
}

// ── Equipo (admin) ──
async function viewTeam() {
  const now = todayISO(), to = addDays(now, 14);
  const cards = await Promise.all(athletes.map(async (a) => {
    const [tests, controls, sessions, well, acts] = await Promise.all([db.tests(a.id), db.controls(a.id), db.sessions(a.id, now, to), db.wellness(a.id, addDays(now, -10)), db.garminActivities(a.id, addDays(now, -63))]);
    const sm = summary(tests, controls, now, a.exam_date), next = sessions.find((s) => s.status === 'planned');
    const r = readiness(well, now), w = weekly(acts, now);
    const left = a.exam_date ? days(now, a.exam_date) : null;
    return `<button class="card athlete" data-open="${a.id}"><div class="a-top"><div><b>${esc(a.name)}</b><small>${esc(a.exam_name || 'Sin oposición')}${left != null ? ` · ${left} días` : ''}</small></div><span class="pill t-${tone(sm.avg)}">${sm.avg != null ? n1(sm.avg) : '—'}</span></div>
     <div class="mini-bars">${sm.rows.map((r) => `<i class="t-${tone(r.l?.nota)}" style="height:${r.l?.nota != null ? Math.max(8, (Math.min(10, r.l.nota) - 4) / 6 * 100) : 8}%" title="${esc(r.t.name)}"></i>`).join('')}</div>
     ${r || w.base ? `<p class="a-state">${r ? `<span class="r-dot v-${r.verdict}"></span>${esc(r.text)}${r.stale ? ` (${dShort(r.date)})` : ''}` : ''}${w.base ? `<span class="muted"> · ${Math.round(w.current.minutes)} min esta semana (${paceVs(w)} % de lo habitual a estas alturas)</span>` : ''}</p>` : ''}
     <p class="muted">${sm.weakest ? `Prioridad: ${esc(sm.weakest.t.name)} (${n1(sm.weakest.l.nota)})` : 'Sin controles todavía'}${next ? ` · Próxima: ${esc(next.name)} (${dShort(next.date)})` : ''}</p>${a.user_id ? '' : '<p class="tag">Aún no ha entrado</p>'}</button>`;
  }));
  return `<header class="top"><h1>Equipo</h1><button class="icon-btn" data-act="newAthlete" aria-label="Añadir deportista">${icon('plus')}</button></header>
  <section class="list">${cards.join('') || '<p class="muted pad">Añade tu primer deportista con el botón +. Puedes añadirte a ti mismo con tu email.</p>'}</section>`;
}

// ── Ficha de un deportista: la misma para el entrenador y para el propio deportista ──
const MU = () => globalThis.SenseiMuscles;
const slopeTxt = (t, sl) => { if (!Number.isFinite(sl)) return null; const u = t.unit === 'min:s' ? 's' : t.unit === 'reps' ? 'rep' : t.unit; const v = Math.abs(sl) < 0.05 ? 0 : sl; return `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toLocaleString('es-ES', { maximumFractionDigits: t.unit === 'reps' || t.unit === 'cm' ? 1 : 2 })} ${u}/semana`; };
// Datos que comparten Hoy y Previsión (una sola carga por pantalla).
async function athleteData(a) {
  const now = todayISO();
  const [tests, controls, sessions, well, acts] = await Promise.all([db.tests(a.id), db.controls(a.id), db.sessions(a.id, addDays(now, -42), addDays(now, 21)), db.wellness(a.id, addDays(now, -10)), db.garminActivities(a.id, addDays(now, -63))]);
  return { now, tests, controls, sessions, well, acts, sm: summary(tests, controls, now, a.exam_date) };
}
function muscleState(sessions, acts, now) {
  const M = MU(); if (!M) return null;
  const sess = sessions.filter((s) => s.date <= now).map((s) => ({ date: s.date, status: s.status, garminId: s.garmin_id, blocks: (s.blocks ?? []).map((b) => ({ ...b, exercises: (b.exercises ?? []).map((e) => ({ name: e.name, reps: e.result ?? e.reps ?? '' })) })) }));
  const sets = acts.flatMap((x) => (x.sets ?? []).map((y) => ({ ...y, id: x.id, date: x.date })));
  return M.state(M.dailyLoads({ sessions: sess, activities: acts, sets }), now);
}
const ready = (r) => !r ? `<section class="card ready none"><h2>Estado de hoy</h2><p class="muted">Sin datos del reloj todavía.</p></section>` :
  `<section class="card ready v-${r.verdict}"><div class="r-top"><span class="r-dot"></span><div><h2>${esc(r.text)}</h2><p class="muted">${r.stale ? `Último dato del reloj: ${dShort(r.date)}` : 'Según tu noche'}${r.sleepH ? ` · ${n1(r.sleepH)} h de sueño` : ''}</p></div></div>
   <ul class="r-why">${r.reasons.map((x) => `<li>${esc(cap(x))}</li>`).join('')}</ul></section>`;
// La semana en curso está a medias: se compara con la parte proporcional de tu semana media (lunes = 1/7, domingo = 7/7).
const paceVs = (w) => { if (!w.base) return null; const part = (days(w.current.from, todayISO()) + 1) / 7; return Math.round((w.current.minutes / (w.base * part)) * 100); };
function weekBars(w) {
  const max = Math.max(1, ...w.weeks.map((x) => x.minutes));
  const vs = paceVs(w);
  return `<section class="card"><div class="w-top"><h2>Carga semanal</h2><p class="muted">${Math.round(w.current.minutes)} min esta semana${vs != null ? ` · ${vs} % de lo habitual a estas alturas` : ''}</p></div>
   <div class="wbars">${w.weeks.map((x, i) => `<div class="wb${i === w.weeks.length - 1 ? ' now' : ''}" title="${dShort(x.from)}: ${Math.round(x.minutes)} min, ${x.n} actividades"><i style="height:${Math.max(3, (x.minutes / max) * 100)}%"></i><span>${dShort(x.from).split(' ')[0]}</span></div>`).join('')}</div>
   ${w.base ? `<p class="foot">Media de las semanas anteriores: ${Math.round(w.base)} min. Datos del reloj (Garmin).</p>` : '<p class="foot">Sin actividades del reloj.</p>'}</section>`;
}
async function viewAthlete() {
  const a = athletes.find((x) => x.id === S.aid); if (!a) return '<p class="pad muted">Deportista no encontrado.</p>';
  const isSelf = a.user_id === me.id, coachOf = me.role === 'admin' && a.coach_id === me.id;
  // El admin ve a cualquier deportista en modo entrenador desde Equipo, y su propio entreno en modo deportista desde «Mi entreno».
  const own = isSelf && (S.asSelf || !coachOf), coach = coachOf && !own, canEdit = coachOf || isSelf;
  const subs = [['hoy', 'Hoy'], ['prev', 'Previsión'], ['cal', 'Calendario'], ['ctl', 'Controles'], ...(coach ? [['tests', 'Pruebas']] : [])];
  const now = todayISO();
  const head = `<header class="top">${coach ? `<button class="icon-btn" data-nav="home" aria-label="Volver al equipo">${icon('back')}</button>` : ''}<div class="grow"><h1>${esc(own ? 'Hoy' : a.name)}</h1><small class="muted">${esc(cap(dLong(now)))}${own && coachOf ? ' · tu vista de deportista' : coach && isSelf ? ' · vista de entrenador' : ''}</small></div></header>
  <div class="seg">${subs.map(([k, l]) => `<button data-sub="${k}" aria-selected="${S.sub === k}">${l}</button>`).join('')}</div>`;
  if (S.sub === 'cal') return head + (await calendarFor([a], canEdit));
  if (S.sub === 'ctl') return head + (await controlsFor(a));
  if (S.sub === 'tests' && coach) return head + (await testsFor(a));
  const D = await athleteData(a);
  if (S.sub === 'prev') return head + previsionFor(a, D);
  const { sm } = D, left = a.exam_date ? days(now, a.exam_date) : null;
  const lanes = sm.rows.map(({ t, l }) => !l ? `<div class="tcard"><div class="tc-top"><h3>${esc(t.name)}</h3><span class="pill">—</span></div><p class="muted">Sin medir. Meta: ${esc(fmtValue(t, t.at10))}</p></div>` :
    `<div class="tcard t-${tone(l.nota)}"><div class="tc-top"><h3>${esc(t.name)}</h3><span class="pill">${n1(Math.min(10, l.nota))}</span></div><b class="big">${esc(fmtValue(t, l.value))}</b>
     <p class="muted">${esc(gapText(t, l.value))} · meta ${esc(fmtValue(t, t.at10))}</p><div class="bar"><i style="width:${Math.max(0, Math.min(100, (Math.min(10, l.nota) - 5) / 5 * 100))}%"></i></div>
     <p class="foot">${l.estimated ? 'Estimado' : 'Control'} del ${dShort(l.date)} · ${l.onTrack === true ? '<span class="ok">al ritmo del 10</span>' : l.onTrack === false ? '<span class="no">por debajo del ritmo</span>' : 'sin tendencia medida'}${l.examNota != null && left ? ` · al examen ${n1(Math.min(10, l.examNota))}` : ''}</p></div>`).join('');
  const next = D.sessions.filter((s) => s.status === 'planned' && s.date >= now).slice(0, 5);
  const done = D.sessions.filter((s) => s.status === 'completed' && s.date <= now).slice(-4).reverse();
  const ms = muscleState(D.sessions, D.acts, now);
  return head + `<section class="hero card"><div><p class="muted">${esc(a.exam_name || 'Oposición')}</p><b class="huge">${left != null ? left : '—'}</b><p class="muted">días para el examen${a.exam_date ? ` · ${dShort(a.exam_date)}${a.exam_date_confirmed ? '' : ' (provisional)'}` : ''}</p></div><div class="avg"><span>Nota media actual</span><b>${sm.avg != null ? n1(sm.avg) : '—'}</b></div></section>
  ${ready(readiness(D.well, now))}
  ${sm.weakest || sm.stale.length ? `<section class="card concl">${sm.weakest ? `<p><span class="dot watch"></span><b>Prioridad:</b> ${esc(sm.weakest.t.name)} (${n1(sm.weakest.l.nota)}): ${esc(gapText(sm.weakest.t, sm.weakest.l.value).toLowerCase())} para el 10.</p>` : ''}${sm.stale.length ? `<p><span class="dot"></span><b>Toca medir:</b> ${esc(sm.stale.map((r) => r.t.name.toLowerCase()).join(', '))} (más de 3 semanas o nunca).</p>` : ''}</section>` : ''}
  <h2 class="sec">Lo siguiente</h2><section class="card">${next.length ? `<ul class="agenda">${next.map((s) => `<li data-act="editSession" data-id="${s.id}" data-aid="${a.id}"><time>${s.date === now ? 'Hoy' : s.date === addDays(now, 1) ? 'Mañana' : cap(dShort(s.date))}${s.time ? ' · ' + esc(s.time) : ''}</time><b>${esc(s.name)}</b></li>`).join('')}</ul>` : '<p class="muted">Nada planificado en las próximas 3 semanas.</p>'}
   ${canEdit ? `<div class="row act-row"><button class="btn primary" data-act="newSession" data-date="${now}">${icon('plus')} Planificar sesión</button><button class="btn" data-act="newControl" data-aid="${a.id}">Registrar control</button></div>` : ''}</section>
  <h2 class="sec">Tu cuerpo</h2><section class="card">${ms ? MU().render(ms) : '<p class="muted">No se pudo cargar la silueta.</p>'}</section>
  ${weekBars(weekly(D.acts, now))}
  ${done.length ? `<h2 class="sec">Últimas sesiones</h2><section class="card"><ul class="agenda">${done.map((s) => `<li data-act="editSession" data-id="${s.id}" data-aid="${a.id}"><time>${cap(dShort(s.date))}${s.time ? ' · ' + esc(s.time) : ''}</time><b>${esc(s.name)}${s.garmin_id ? ' <small class="muted">· Garmin</small>' : ''}</b></li>`).join('')}</ul></section>` : ''}
  <h2 class="sec">Camino al 10</h2><section class="tgrid">${lanes || '<p class="muted pad">Sin pruebas configuradas.</p>'}</section>`;
}

// ── Previsión: nota por prueba, en qué se basa y cómo de bien ha acertado hasta ahora ──
function spark(t, hist) {
  const pts = hist.filter((c) => Number.isFinite(Number(c.value))); if (pts.length < 2) return '';
  const xs = pts.map((c) => Date.parse(c.date)), ys = pts.map((c) => Math.min(10, nota(t, Number(c.value)) ?? 0));
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(5, ...ys), y1 = 10;
  const X = (x) => 4 + ((x - x0) / (x1 - x0 || 1)) * 232, Y = (y) => 52 - ((y - y0) / (y1 - y0 || 1)) * 46;
  return `<svg class="spark" viewBox="0 0 240 58" role="img" aria-label="Evolución de la nota"><line x1="4" x2="236" y1="${Y(10)}" y2="${Y(10)}" class="ten"/><polyline points="${pts.map((c, i) => `${X(xs[i])},${Y(ys[i])}`).join(' ')}"/>${pts.map((c, i) => `<circle cx="${X(xs[i])}" cy="${Y(ys[i])}" r="3.2" class="${c.estimated ? 'est' : ''}"><title>${dShort(c.date)}: ${fmtValue(t, Number(c.value))}${c.estimated ? ' (estimado)' : ''}</title></circle>`).join('')}</svg>`;
}
function previsionFor(a, D) {
  const { sm, controls, now } = D, left = a.exam_date ? days(now, a.exam_date) : null;
  const exam = sm.rows.filter((r) => r.l?.examNota != null), examAvg = exam.length ? exam.reduce((s, r) => s + Math.min(10, r.l.examNota), 0) / exam.length : null;
  const allBt = sm.rows.flatMap(({ t }) => backtest(t, controls).rows);
  const mae = allBt.length ? allBt.reduce((s, x) => s + Math.abs(x.errNota), 0) / allBt.length : null;
  const half = Math.floor(allBt.length / 2), sorted = allBt.slice().sort((x, y) => x.date.localeCompare(y.date));
  const m = (xs) => xs.reduce((s, x) => s + Math.abs(x.errNota), 0) / xs.length;
  const early = allBt.length >= 4 ? m(sorted.slice(0, half)) : null, late = allBt.length >= 4 ? m(sorted.slice(half)) : null;
  const cards = sm.rows.map(({ t, l }) => {
    if (!l) return `<div class="card pv"><div class="tc-top"><h3>${esc(t.name)}</h3><span class="pill">—</span></div><p class="muted">Sin controles: no hay previsión. Haz un control para empezar.</p></div>`;
    const bt = backtest(t, controls), st = slopeTxt(t, l.slope), real = l.history.filter((c) => !c.estimated).length;
    return `<div class="card pv t-${tone(l.nota)}"><div class="tc-top"><h3>${esc(t.name)}</h3><span class="pill">${n1(Math.min(10, l.nota))}</span></div>
    <div class="pv-nums"><div><span>Ahora</span><b>${esc(fmtValue(t, l.value))}</b><small>${l.estimated ? 'estimado' : 'control'} del ${dShort(l.date)}</small></div><div><span>Al examen</span><b>${l.examNota != null ? n1(Math.min(10, l.examNota)) : '—'}</b><small>${st && l.examNota > l.nota + 0.05 ? 'con la mitad de tu tendencia' : 'igual que ahora: sin mejora demostrada'}</small></div></div>
    ${spark(t, l.history)}
    <ul class="pv-why"><li><b>Se basa en:</b> ${real} control${real === 1 ? '' : 'es'} real${real === 1 ? '' : 'es'}${l.history.length > real ? ` y ${l.history.length - real} estimado${l.history.length - real === 1 ? '' : 's'}` : ''}.</li>
     <li><b>Tendencia:</b> ${st ? `${st} (controles de los últimos 120 días)` : 'todavía no medida: hacen falta 2 controles reales separados al menos 2 semanas'}.</li>
     ${l.onTrack != null ? `<li><b>Ritmo para el 10:</b> ${l.onTrack ? 'vas al ritmo' : 'por debajo; hace falta ' + esc(slopeTxt(t, (t.at10 - l.value) / Math.max(1, left / 7)))}.</li>` : ''}
     <li><b>Acierto:</b> ${bt.rows.length ? `en ${bt.rows.length} comprobación${bt.rows.length === 1 ? '' : 'es'}, error medio de ${n1(bt.mae)} puntos de nota` : 'aún sin comprobar (hace falta un segundo control)'}.</li></ul>
    ${bt.rows.length ? `<details><summary>Previsto frente a real</summary><table class="bt"><thead><tr><th>Control</th><th>Previsto</th><th>Real</th><th>Error</th></tr></thead><tbody>${bt.rows.map((r) => `<tr><td>${dShort(r.date)}</td><td>${esc(fmtValue(t, r.predicted))}</td><td>${esc(fmtValue(t, r.actual))}</td><td class="${Math.abs(r.errNota) <= 0.3 ? 'ok' : r.errNota > 0 ? 'up' : 'no'}">${r.errNota > 0 ? '+' : ''}${n1(r.errNota)}</td></tr>`).join('')}</tbody></table></details>` : ''}</div>`;
  }).join('');
  return `<section class="hero card"><div><p class="muted">Previsión al examen${left != null ? ` · faltan ${left} días` : ''}</p><b class="huge">${examAvg != null ? n1(examAvg) : '—'}</b><p class="muted">nota media prevista · ahora ${sm.avg != null ? n1(sm.avg) : '—'}</p></div></section>
  <section class="card learn"><h2>Cómo aprende la previsión</h2>
   <p>Cada vez que registras un control, la previsión se recalcula: la marca actual es tu último control real y la tendencia sale de tus controles de los últimos 120 días. Hacia el examen solo cuenta la mitad de la tendencia, y solo si es de mejora. No se suponen mejoras que no hayas demostrado.</p>
   <p>Para saber si acierta, la app comprueba sus previsiones pasadas: con lo que sabía en cada control, qué habría previsto para el siguiente, y cuánto se equivocó.</p>
   ${mae != null ? `<div class="learn-nums"><div><span>Comprobaciones</span><b>${allBt.length}</b></div><div><span>Error medio</span><b>${n1(mae)}</b><small>puntos de nota</small></div>${early != null ? `<div><span>Primeras → últimas</span><b>${n1(early)} → ${n1(late)}</b><small>${late < early - 0.05 ? 'acierta más con más controles' : late > early + 0.05 ? 'acierta menos: revisa los últimos controles' : 'acierto estable'}</small></div>` : ''}</div>` : '<p class="muted">Aún no hay dos controles reales de ninguna prueba para comprobar el acierto.</p>'}
  </section>
  <section class="pv-grid">${cards}</section>`;
}

// ── Calendario semanal (de uno o de todo el equipo) ──
async function viewCalendar() {
  const list = me.role === 'admin' ? athletes : athletes.filter((a) => a.user_id === me.id);
  return `<header class="top"><h1>Calendario</h1></header>` + (await calendarFor(list, true));
}
async function calendarFor(list, canEdit) {
  const from = S.week, to = addDays(from, 6), now = todayISO();
  const all = (await Promise.all(list.map(async (a) => (await db.sessions(a.id, from, to)).map((s) => ({ ...s, who: a })))) ).flat();
  const many = list.length > 1;
  const daysHtml = [...Array(7)].map((_, i) => {
    const d = addDays(from, i), xs = all.filter((s) => s.date === d).sort((a, b) => (a.time ?? '').localeCompare(b.time ?? ''));
    return `<div class="day${d === now ? ' today' : ''}"><div class="day-h"><b>${cap(new Date(d + 'T12:00:00').toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric' }).replace('.', ''))}</b>${canEdit ? `<button class="add" data-act="newSession" data-date="${d}" aria-label="Añadir sesión el ${dShort(d)}">${icon('plus')}</button>` : ''}</div>
    ${xs.map((s) => `<button class="sess ${s.status}" data-act="editSession" data-id="${s.id}" data-aid="${s.who.id}">${many ? `<span class="who">${esc(s.who.name)}</span>` : ''}<b>${esc(s.name)}</b><small>${s.time ? esc(s.time) + ' · ' : ''}${s.status === 'completed' ? 'Hecha' : 'Planificada'}${s.garmin_id ? ' · Garmin' : ''}${s.strava_id && s.who.user_id === me.id ? ' · Strava' : ''}</small></button>`).join('') || '<p class="empty">—</p>'}</div>`;
  }).join('');
  return `<div class="weeknav"><button class="btn" data-week="-1">‹ Anterior</button><b>${dShort(from)} – ${dShort(to)}</b><button class="btn" data-week="1">Siguiente ›</button></div><section class="week">${daysHtml}</section>`;
}

// ── Controles ──
async function controlsFor(a) {
  const [tests, controls] = await Promise.all([db.tests(a.id), db.controls(a.id)]), byKey = Object.fromEntries(tests.map((t) => [t.key, t]));
  const rows = controls.slice().reverse().map((c) => { const t = byKey[c.test_key]; if (!t) return ''; const nn = nota(t, Number(c.value));
    return `<li><div><b>${esc(t.name)}</b><small>${dShort(c.date)}${c.estimated ? ' · estimado' : ''}${c.notes ? ' · ' + esc(c.notes) : ''}</small></div><div class="r"><b>${esc(fmtValue(t, Number(c.value)))}</b><span class="pill t-${tone(nn)}">${nn == null ? '—' : nn < 5 ? '<5' : n1(nn)}</span></div><button class="x" data-act="delControl" data-id="${c.id}" aria-label="Borrar control">×</button></li>`; }).join('');
  return `<div class="row pad"><button class="btn primary" data-act="newControl" data-aid="${a.id}">${icon('plus')} Registrar control</button></div><section class="card"><ul class="ctl">${rows || '<p class="muted">Aún no hay controles.</p>'}</ul></section>`;
}

// ── Pruebas y datos del deportista (solo entrenador) ──
async function testsFor(a) {
  const tests = await db.tests(a.id);
  return `<section class="card form"><h2>Oposición</h2><label>Nombre<input id="f-exam" value="${esc(a.exam_name ?? '')}"></label><label>Fecha del examen<input type="date" id="f-date" value="${esc(a.exam_date ?? '')}"></label><label class="check"><input type="checkbox" id="f-conf" ${a.exam_date_confirmed ? 'checked' : ''}> Fecha confirmada</label><button class="btn primary" data-act="saveAthlete" data-aid="${a.id}">Guardar</button></section>
  <h2 class="sec">Pruebas y baremo</h2><p class="muted pad">La nota es lineal: la marca del 5 y la del 10. Para el 1500, en segundos (4:37 = 277).</p>
  <section class="list">${tests.map((t) => `<div class="card form test" data-tid="${t.id}"><div class="row"><input class="t-name" value="${esc(t.name)}" aria-label="Nombre"><button class="x" data-act="delTest" data-id="${t.id}" aria-label="Borrar prueba">×</button></div>
   <div class="grid3"><label>Unidad<select class="t-unit">${['reps', 's', 'cm', 'min:s', 'm', 'kg'].map((u) => `<option ${u === t.unit ? 'selected' : ''}>${u}</option>`).join('')}</select></label><label>Marca del 5<input class="t-5" inputmode="decimal" value="${t.at5}"></label><label>Marca del 10<input class="t-10" inputmode="decimal" value="${t.at10}"></label></div>
   <label>Protocolo<input class="t-proto" value="${esc(t.protocol ?? '')}"></label></div>`).join('')}</section>
  <div class="row pad"><button class="btn" data-act="addTest" data-aid="${a.id}">${icon('plus')} Añadir prueba</button><button class="btn primary" data-act="saveTests" data-aid="${a.id}">Guardar pruebas</button></div>`;
}

// ── Perfil ──
function viewProfile() {
  const self = athletes.find((a) => a.user_id === me.id);
  const conn = !self ? '' : `<h2 class="sec">Conexiones</h2>
  <section class="card conn" id="conn-strava"><div class="c-top"><span class="c-logo strava">S</span><div class="grow"><b>Strava</b><p class="muted" id="strava-st">Comprobando…</p></div></div><div class="row c-act" id="strava-act"></div>
   <p class="foot">Tus actividades de Strava solo las ves tú; tu entrenador no (lo exige Strava). Se emparejan con las de Garmin por la hora de inicio.</p></section>
  <section class="card conn"><div class="c-top"><span class="c-logo garmin">G</span><div class="grow"><b>Garmin Connect</b><p class="muted">Se actualiza desde Sensei en tu Mac (sincronización de Garmin). Tu entrenador ve tus actividades y tu recuperación.</p></div></div>
   <p class="foot">Garmin no tiene una conexión abierta como Strava: para conectarlo desde aquí hace falta que Garmin apruebe Sensei en su programa para desarrolladores.</p></section>`;
  const ios = /iPhone|iPad/.test(navigator.userAgent), standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  return `<header class="top"><h1>Perfil</h1></header><section class="card"><p><b>${esc(me.name)}</b></p><p class="muted">${esc(me.email)} · ${me.role === 'admin' ? 'Entrenador (admin)' : 'Deportista'}</p></section>
  ${conn}
  ${standalone ? '' : `<section class="card"><h2>Instálala en tu iPhone</h2><ol class="steps"><li>Abre esta página en <b>Safari</b>.</li><li>Pulsa <b>Compartir</b> (el cuadrado con la flecha).</li><li>Elige <b>Añadir a pantalla de inicio</b> y pulsa <b>Añadir</b>.</li></ol>${ios ? '' : '<p class="muted">En Android: menú ⋮ → Instalar aplicación.</p>'}</section>`}
  ${db.mode === 'demo' ? `<section class="card"><p><b>Modo de prueba</b>: sin nube configurada. Los datos solo están en este navegador.</p><button class="btn" data-act="resetDemo">Volver a los datos de ejemplo</button></section>` : ''}
  <div class="row pad"><button class="btn" data-act="signOut">Cerrar sesión</button></div>`;
}

async function stravaBox() {
  const self = athletes.find((a) => a.user_id === me.id), st = $('#strava-st'), act = $('#strava-act'); if (!self || !st) return;
  try {
    const s = await db.strava('status', self.id);
    st.textContent = s.connected ? `Conectado${s.name ? ' como ' + s.name : ''} · ${s.activities} actividades` : 'Sin conectar';
    act.innerHTML = s.connected ? `<button class="btn" data-sa="sync">Sincronizar ahora</button><button class="btn danger-t" data-sa="disconnect">Desconectar</button>` : `<button class="btn strava-btn" data-sa="connect">Conectar con Strava</button>`;
  } catch (e) { st.textContent = e.message; act.innerHTML = ''; return; }
  act.querySelectorAll('[data-sa]').forEach((b) => (b.onclick = () => guard(async () => {
    const a = b.dataset.sa;
    if (a === 'connect') { const { url } = await db.strava('connect', self.id); location.href = url; return; }
    if (a === 'sync') { b.disabled = true; const r = await db.strava('sync', self.id); toast(r.added ? `${r.added} actividades de Strava actualizadas` : 'Strava ya estaba al día'); }
    if (a === 'disconnect') {
      if (!confirm('¿Desconectar Strava? Sensei dejará de recibir tus actividades.')) return;
      const del = confirm('¿Borrar también de Sensei las actividades de Strava ya guardadas? (Aceptar = borrar, Cancelar = conservarlas). No se puede deshacer.');
      await db.strava('disconnect', self.id, { delete_data: del }); toast('Strava desconectado');
    }
    await stravaBox();
  })));
}

// ── Diálogos ──
function dialog(title, inner, onSave, extra = '') {
  const d = $('#dlg');
  d.innerHTML = `<form method="dialog" class="dlg"><header><h2>${esc(title)}</h2><button type="button" class="x" data-close aria-label="Cerrar">×</button></header><div class="dlg-body">${inner}</div><p class="error" role="alert"></p><footer>${extra}<button type="button" class="btn" data-close>Cancelar</button><button type="submit" class="btn primary">Guardar</button></footer></form>`;
  d.querySelectorAll('[data-close]').forEach((b) => (b.onclick = () => d.close()));
  d.querySelector('form').onsubmit = async (e) => { e.preventDefault(); try { await onSave(d); d.close(); await refresh(); } catch (err) { d.querySelector('.error').textContent = err.message; } };
  d.showModal();
  return d;
}
async function refresh() { athletes = await db.athletes(); await render(); }

const blockEditor = (blocks) => `<div class="blocks">${blocks.map((b, i) => `<fieldset class="blk" data-i="${i}"><div class="row"><input class="b-title" placeholder="Título del bloque" value="${esc(b.title ?? '')}"><input class="b-rounds" type="number" min="1" max="50" value="${b.rounds ?? 1}" aria-label="Rondas"><button type="button" class="x" data-delblock="${i}" aria-label="Quitar bloque">×</button></div>
  ${(b.exercises ?? []).map((x, j) => `<div class="ex" data-j="${j}"><input class="e-name" placeholder="Ejercicio" value="${esc(x.name ?? '')}"><input class="e-dose" placeholder="Dosis (8 reps · 45 kg)" value="${esc(x.dose ?? '')}"><input class="e-rest" placeholder="Descanso" value="${esc(x.rest ?? '')}"><input class="e-res" placeholder="Resultado" value="${esc(x.result ?? x.reps ?? '')}"></div>`).join('')}
  <button type="button" class="link" data-addex="${i}">+ ejercicio</button></fieldset>`).join('')}<button type="button" class="btn" data-addblock>+ Bloque</button></div>`;
function readBlocks(d) {
  return [...d.querySelectorAll('.blk')].map((f) => ({ title: f.querySelector('.b-title').value.trim(), rounds: Math.max(1, Number(f.querySelector('.b-rounds').value) || 1),
    exercises: [...f.querySelectorAll('.ex')].map((e) => ({ name: e.querySelector('.e-name').value.trim(), dose: e.querySelector('.e-dose').value.trim(), rest: e.querySelector('.e-rest').value.trim(), result: e.querySelector('.e-res').value.trim() })).filter((x) => x.name) }));
}

async function sessionDialog(s, aid) {
  const isNew = !s.id, list = me.role === 'admin' ? athletes : athletes.filter((a) => a.user_id === me.id);
  let blocks = JSON.parse(JSON.stringify(s.blocks?.length ? s.blocks : [{ title: 'Calentamiento', rounds: 1, exercises: [{ name: '', dose: '', rest: '' }] }]));
  const inner = () => `<label>Deportista<select id="s-aid" ${isNew ? '' : 'disabled'}>${list.map((a) => `<option value="${a.id}" ${a.id === aid ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>
   <div class="grid3"><label>Fecha<input type="date" id="s-date" value="${esc(s.date)}" required></label><label>Hora<input type="time" id="s-time" value="${esc(s.time ?? '')}"></label><label>Estado<select id="s-status"><option value="planned">Planificada</option><option value="completed" ${s.status === 'completed' ? 'selected' : ''}>Hecha</option></select></label></div>
   <label>Nombre<input id="s-name" value="${esc(s.name ?? '')}" placeholder="Pista · 6 × 1000 a 3:40" required></label>
   <div class="grid3"><label>Tipo<select id="s-type">${Object.entries(SESSION_TYPES).map(([k, v]) => `<option value="${k}" ${k === s.type ? 'selected' : ''}>${v}</option>`).join('')}</select></label><label>Minutos<input id="s-min" type="number" min="0" value="${s.minutes ?? ''}"></label><label>Metros<input id="s-dist" type="number" min="0" value="${s.distance ?? ''}"></label></div>
   <div id="s-linked"></div><label>Notas<textarea id="s-notes" rows="2">${esc(s.notes ?? '')}</textarea></label><h3>Bloques, en orden</h3><div id="s-blocks">${blockEditor(blocks)}</div>`;
  const d = dialog(isNew ? 'Nueva sesión' : 'Editar sesión', inner(), async (d) => {
    const row = validateSession({ ...(isNew ? {} : { id: s.id }), athlete_id: d.querySelector('#s-aid').value, date: d.querySelector('#s-date').value, time: d.querySelector('#s-time').value || null, status: d.querySelector('#s-status').value,
      name: d.querySelector('#s-name').value.trim(), type: d.querySelector('#s-type').value, minutes: Number(d.querySelector('#s-min').value) || null, distance: Number(d.querySelector('#s-dist').value) || null, notes: d.querySelector('#s-notes').value.trim(), blocks: readBlocks(d).filter((b) => b.exercises.length || b.title) });
    await db.saveSession(row); toast(isNew ? 'Sesión añadida' : 'Sesión guardada');
  }, isNew ? '' : `<button type="button" class="btn danger" id="s-del">Borrar</button>`);
  const wire = () => {
    d.querySelectorAll('[data-addex]').forEach((b) => (b.onclick = () => { blocks = readBlocks(d).map((x, i) => (i === Number(b.dataset.addex) ? { ...x, exercises: [...x.exercises, { name: '', dose: '', rest: '' }] } : x)); redraw(); }));
    d.querySelectorAll('[data-delblock]').forEach((b) => (b.onclick = () => { blocks = readBlocks(d).filter((_, i) => i !== Number(b.dataset.delblock)); redraw(); }));
    d.querySelector('[data-addblock]').onclick = () => { blocks = [...readBlocks(d), { title: `Bloque ${d.querySelectorAll('.blk').length + 1}`, rounds: 1, exercises: [{ name: '', dose: '', rest: '' }] }]; redraw(); };
  };
  const redraw = () => { blocks = blocks.map((b) => ({ ...b, exercises: b.exercises.length ? b.exercises : [{ name: '', dose: '', rest: '' }] })); d.querySelector('#s-blocks').innerHTML = blockEditor(blocks); wire(); };
  wire();
  if (s.garmin_id || s.strava_id) {
    const self = athletes.find((a) => a.id === aid)?.user_id === me.id, g = s.garmin_id ? await db.garminActivity(aid, s.garmin_id) : null;
    const fmtMin = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${String(Math.round(m % 60)).padStart(2, '0')} min` : `${Math.round(m)} min`);
    d.querySelector('#s-linked').innerHTML = `<div class="linked">${g ? `<p><b>Garmin</b> · ${esc(g.time ?? '')} · ${fmtMin(g.minutes ?? 0)}${g.distance ? ` · ${(g.distance / 1000).toLocaleString('es-ES', { maximumFractionDigits: 2 })} km` : ''}${g.hr ? ` · FC media ${Math.round(g.hr)}` : ''}${g.sets?.length ? ` · ${g.sets.length} series` : ''}${g.laps?.length ? ` · ${g.laps.length} vueltas` : ''}</p>` : s.garmin_id ? '<p><b>Garmin</b> · vinculada</p>' : ''}
     ${s.strava_id && self ? `<p><a href="https://www.strava.com/activities/${encodeURIComponent(s.strava_id)}" target="_blank" rel="noopener">Ver en Strava</a></p>` : ''}</div>`;
  }
  d.querySelector('#s-del')?.addEventListener('click', () => guard(async () => { if (!confirm('¿Borrar esta sesión?')) return; await db.deleteSession(s.id); d.close(); toast('Sesión borrada'); await refresh(); }));
}

const ACTIONS = {
  async newAthlete() {
    dialog('Nuevo deportista', `<label>Nombre<input id="a-name" required></label><label>Email (con él entrará en la app)<input id="a-email" type="email"></label><label>Oposición<input id="a-exam" placeholder="Bombero AENA"></label><label>Fecha del examen<input id="a-date" type="date"></label>
     <label>Pruebas<select id="a-tpl">${Object.entries(TEMPLATES).map(([k, v]) => `<option value="${k}">${esc(v.name)}</option>`).join('')}</select></label><p class="muted">Podrás cambiar pruebas y baremo en su ficha → Pruebas.</p>`, async (d) => {
      const name = d.querySelector('#a-name').value.trim(); if (!name) throw Error('Falta el nombre.');
      await db.createAthlete({ name, email: d.querySelector('#a-email').value.trim() || null, exam_name: d.querySelector('#a-exam').value.trim() || null, exam_date: d.querySelector('#a-date').value || null }, d.querySelector('#a-tpl').value);
      toast('Deportista añadido');
    });
  },
  async newSession({ date }) { const aid = S.view === 'athlete' ? S.aid : (me.role === 'admin' ? athletes[0]?.id : athletes.find((a) => a.user_id === me.id)?.id); if (!aid) throw Error('Primero añade un deportista.'); await sessionDialog({ date, status: 'planned', type: 'strength_training', blocks: [] }, aid); },
  async editSession({ id, aid }) { const all = await db.sessions(aid, '0000-01-01', '9999-12-31'); const s = all.find((x) => x.id === id); if (s) await sessionDialog(s, aid); },
  async newControl({ aid }) {
    const tests = await db.tests(aid);
    dialog('Registrar control', `<label>Prueba<select id="c-test">${tests.map((t) => `<option value="${t.key}">${esc(t.name)} (${esc(t.unit)})</option>`).join('')}</select></label><div class="grid3"><label>Fecha<input type="date" id="c-date" value="${todayISO()}"></label><label class="span2">Marca<input id="c-val" inputmode="decimal" placeholder="24 · 8,51 · 5:34" required></label></div>
     <label class="check"><input type="checkbox" id="c-est"> Es una estimación (no el protocolo completo)</label><label>Notas<input id="c-notes" placeholder="Parciales, condiciones…"></label>`, async (d) => {
      const t = tests.find((x) => x.key === d.querySelector('#c-test').value), v = parseValue(t, d.querySelector('#c-val').value);
      if (v == null) throw Error(t.unit === 'min:s' ? 'Escribe la marca como 5:34 o 5:34,5.' : 'Escribe un número.');
      await db.addControl({ athlete_id: aid, test_key: t.key, date: d.querySelector('#c-date').value, value: v, estimated: d.querySelector('#c-est').checked, notes: d.querySelector('#c-notes').value.trim() || null });
      toast('Control registrado: la previsión se actualiza');
    });
  },
  async delControl({ id }) { if (!confirm('¿Borrar este control? No se puede deshacer.')) return; await db.deleteControl(id); toast('Control borrado'); await render(); },
  async saveAthlete({ aid }) { await db.updateAthlete(aid, { exam_name: $('#f-exam').value.trim() || null, exam_date: $('#f-date').value || null, exam_date_confirmed: $('#f-conf').checked }); toast('Guardado'); await refresh(); },
  async addTest({ aid }) { const tests = await db.tests(aid); await db.saveTest({ athlete_id: aid, key: 'prueba' + (tests.length + 1), name: 'Nueva prueba', unit: 'reps', at5: 0, at10: 10, protocol: '', sort: tests.length }); await render(); },
  async delTest({ id }) { if (!confirm('¿Borrar esta prueba? Sus controles dejarán de contar.')) return; await db.deleteTest(id); await render(); },
  async saveTests({ aid }) {
    const tests = await db.tests(aid);
    for (const card of app().querySelectorAll('.test')) {
      const t = tests.find((x) => x.id === card.dataset.tid); if (!t) continue;
      const unit = card.querySelector('.t-unit').value, at5 = Number(card.querySelector('.t-5').value.replace(',', '.')), at10 = Number(card.querySelector('.t-10').value.replace(',', '.'));
      if (!Number.isFinite(at5) || !Number.isFinite(at10) || at5 === at10) throw Error(`${t.name}: la marca del 5 y la del 10 deben ser números distintos.`);
      await db.saveTest({ ...t, name: card.querySelector('.t-name').value.trim() || t.name, unit, at5, at10, protocol: card.querySelector('.t-proto').value.trim() });
    }
    toast('Pruebas guardadas'); await render();
  },
  async signOut() { await db.signOut(); },
  async resetDemo() { db.reset(); location.reload(); },
};

boot();
