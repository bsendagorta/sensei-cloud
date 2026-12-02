import { connect } from './data.js';
import { TEMPLATES, SESSION_TYPES, nota, fmtValue, parseValue, days, addDays, monday, todayISO, level, gapText, summary, validateSession, lowerIsBetter, backtest, readiness, weekly, GOALS, goalOf, endurance, hms, paceTxt, SPORT, runChecks, efforts, learnK, learnRepFactor, levelAt } from './core.js';
import { conoceReady, conoceModel, learning } from './engine.js';
import { twin, extraFactors, kindOf, garminMetrics, formHistory, moon, scenarios } from './twin.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n1 = (x, d = 1) => (Number.isFinite(x) ? x.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—');
const dShort = (d) => new Date(d + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }).replace('.', '');
const dLong = (d) => new Date(d + 'T12:00:00').toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const tone = (n) => (n == null ? 'none' : n >= 9.5 ? 'good' : n >= 8 ? 'ok' : n >= 6.5 ? 'watch' : 'bad');

let db, me, athletes = [], S = { view: 'home', aid: null, sub: 'hoy', week: monday(todayISO()), day: todayISO(), cal: (() => { try { return localStorage.getItem('sensei-cal') || 'semana'; } catch { return 'semana'; } })() };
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
  if ('serviceWorker' in navigator) {
    // Cuando se publica una versión nueva, la app se recarga sola una vez para no quedarse con la anterior.
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !boot.reloaded) { boot.reloaded = true; location.reload(); } });
    navigator.serviceWorker.register('./sw.js').then((r) => r.update()).catch(() => {});
  }
}
let starting = null;
async function start() { if (starting) return starting; starting = start1().finally(() => (starting = null)); return starting; }
async function start1() {
  me = await db.me();
  if (!me) return renderLogin();
  if (me.role !== 'admin' && !me.onboarded) return renderQuestionnaire();
  if (me.role !== 'admin' && me.status !== 'approved') return renderPending();
  athletes = await db.athletes();
  const self = athletes.find((a) => a.user_id === me.id);
  if (mode() === 'athlete') { S = { ...S, view: 'athlete', aid: self?.id ?? null }; }
  render();
}

// ── Login ──
const GOOGLE_SVG = '<svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';
// Entrar: con Google (eligiendo cuenta) o con email y contraseña. Crear cuenta: queda pendiente hasta que el administrador la apruebe.
function renderLogin(tab = 'in') {
  const demo = db.mode === 'demo';
  app().innerHTML = `<main class="login"><div class="brand"><span class="flame"></span>Sensei</div>
  <h1>${tab === 'up' ? 'Crea tu cuenta' : 'Tu camino a la meta'}</h1>
  ${demo ? '' : `<button class="btn google" id="google">${GOOGLE_SVG}Entrar con Google</button><div class="or">o con email y contraseña</div>`}
  <div class="seg tight"><button data-tab="in" aria-selected="${tab === 'in'}">Entrar</button><button data-tab="up" aria-selected="${tab === 'up'}">Crear cuenta</button></div>
  ${tab === 'up' ? `<form id="up"><input id="u-name" placeholder="Nombre y apellido" autocomplete="name" required><input type="email" id="u-email" placeholder="tu@email.com" autocomplete="email" required><input type="password" id="u-pass" placeholder="Contraseña (mínimo 8 caracteres)" autocomplete="new-password" minlength="8" required><button class="btn primary" type="submit">Crear cuenta</button><p class="muted">Tu entrenador tendrá que aprobar tu acceso.</p></form>`
    : `<form id="in"><input type="email" id="i-email" placeholder="tu@email.com" autocomplete="username" required>${demo ? '' : '<input type="password" id="i-pass" placeholder="Contraseña" autocomplete="current-password" required>'}<button class="btn primary" type="submit">Entrar</button>${demo ? '' : '<p class="muted">¿Olvidaste la contraseña? Entra con Google o pide a tu entrenador que te ayude.</p>'}</form>`}
  ${demo ? `<div class="demo-box"><p><b>Modo de prueba</b> (sin nube configurada): los datos se guardan solo en este navegador.</p><div class="row"><button class="btn" data-demo="entrenador@demo">Entrar como entrenador</button><button class="btn" data-demo="deportista@demo">Entrar como deportista</button></div></div>` : ''}</main>`;
  app().querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => renderLogin(b.dataset.tab)));
  $('#google')?.addEventListener('click', () => guard(() => db.signInGoogle()));
  $('#in')?.addEventListener('submit', (e) => { e.preventDefault(); guard(() => (demo ? db.signIn($('#i-email').value.trim()) : db.signInPassword($('#i-email').value.trim(), $('#i-pass').value))); });
  $('#up')?.addEventListener('submit', (e) => { e.preventDefault(); guard(async () => { const ok = await db.signUp($('#u-name').value.trim(), $('#u-email').value.trim(), $('#u-pass').value); if (!ok) toast('Cuenta creada. Entra con tu email y contraseña.'); }); });
  app().querySelectorAll('[data-demo]').forEach((b) => (b.onclick = () => guard(() => db.signIn(b.dataset.demo))));
}

// ── Cuestionario inicial: lo primero es el tipo de prueba y el nivel; después, los datos físicos ──
const WEEKDAYS = [[1, 'L', 'Lunes'], [2, 'M', 'Martes'], [3, 'X', 'Miércoles'], [4, 'J', 'Jueves'], [5, 'V', 'Viernes'], [6, 'S', 'Sábado'], [7, 'D', 'Domingo']];
const dayPicker = (name, sel) => `<div class="days">${WEEKDAYS.map(([n, s, l]) => `<label class="daychip" title="${l}"><input type="checkbox" name="${name}" value="${n}" ${(sel ?? []).includes(n) ? 'checked' : ''}><span>${s}</span></label>`).join('')}</div>`;
const pickedDays = (name, root = document) => [...root.querySelectorAll(`input[name=${name}]:checked`)].map((x) => Number(x.value));
const daysTxt = (td) => (td?.length ? WEEKDAYS.filter(([n]) => td.includes(n)).map(([, , l]) => l.slice(0, 3).toLowerCase()).join(', ') : null);
// ── Semana deportiva: actividades fijas que ya hace cada semana ──
const INTENS = { suave: 'Suave', media: 'Media', alta: 'Alta' };
const routineRow = (r = {}, i = 0) => `<div class="rt" data-i="${i}"><input class="rt-name" placeholder="Actividad (barre, hockey, pádel…)" value="${esc(r.name ?? '')}">
  <div class="rt-line">${dayPicker('rt-d' + i, r.days ?? [])}</div>
  <div class="rt-line"><label>De<input type="time" class="rt-s" value="${esc(r.start ?? '')}"></label><label>a<input type="time" class="rt-e" value="${esc(r.end ?? '')}"></label><label>Intensidad<select class="rt-i">${Object.entries(INTENS).map(([k, v]) => `<option value="${k}" ${(r.intensity ?? 'media') === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label><button type="button" class="x" data-rtdel="${i}" aria-label="Quitar actividad">×</button></div></div>`;
const routineEditor = (rs) => `<div class="routine" id="routine">${(rs?.length ? rs : []).map(routineRow).join('')}</div><button type="button" class="btn" id="rt-add">${icon('plus')} Añadir actividad fija</button>`;
function readRoutine(root = document) {
  return [...root.querySelectorAll('.rt')].map((el) => ({ name: el.querySelector('.rt-name').value.trim(), days: pickedDays('rt-d' + el.dataset.i, el), start: el.querySelector('.rt-s').value || null, end: el.querySelector('.rt-e').value || null, intensity: el.querySelector('.rt-i').value })).filter((r) => r.name && r.days.length);
}
function wireRoutine(root = document) {
  const box = root.querySelector('#routine'); if (!box) return;
  const redraw = (rs) => { box.innerHTML = rs.map(routineRow).join(''); wire(); };
  const wire = () => box.querySelectorAll('[data-rtdel]').forEach((b) => (b.onclick = () => redraw(readRoutine(root).filter((_, i) => i !== Number(b.dataset.rtdel)))));
  root.querySelector('#rt-add').onclick = () => redraw([...readRoutineAll(root), { days: [], intensity: 'media' }]);
  wire();
}
// Como readRoutine pero sin descartar las filas a medio rellenar (para no perderlas al añadir otra).
const readRoutineAll = (root) => [...root.querySelectorAll('.rt')].map((el) => ({ name: el.querySelector('.rt-name').value, days: pickedDays('rt-d' + el.dataset.i, el), start: el.querySelector('.rt-s').value, end: el.querySelector('.rt-e').value, intensity: el.querySelector('.rt-i').value }));
const routineTxt = (rs) => (rs ?? []).map((r) => `${r.name} (${daysTxt(r.days)}${r.start ? ` ${r.start}${r.end ? '–' + r.end : ''}` : ''})`).join(', ');
const LEVELS = { principiante: ['Principiante', 'Empiezo o llevo menos de un año entrenando con regularidad.'], intermedio: ['Intermedio', 'Entreno con regularidad desde hace 1–3 años y he hecho pruebas o controles.'], avanzado: ['Avanzado', 'Más de 3 años entrenando de forma estructurada y compitiendo o preparando pruebas.'] };
function renderQuestionnaire(edit = false) {
  const p = me.profile ?? {}, yr = new Date().getFullYear();
  app().innerHTML = `<main class="login quest"><div class="brand"><span class="flame"></span>Sensei</div>
  <h1>${edit ? 'Tus datos' : 'Configura tu perfil'}</h1><p class="muted">Con esto la app adapta la previsión y los entrenamientos a ti. Tarda un minuto.</p>
  <form id="q" class="q-form">
   <fieldset><legend>1. ¿Qué prueba preparas?</legend><select id="q-goal" required>${goalOptions(p.goal ?? '')}</select></fieldset>
   <fieldset><legend>2. ¿Cuál es tu nivel?</legend><div class="levels">${Object.entries(LEVELS).map(([k, [t, d]]) => `<label class="lvl"><input type="radio" name="lvl" value="${k}" ${p.level === k ? 'checked' : ''} required><b>${t}</b><small>${d}</small></label>`).join('')}</div></fieldset>
   <fieldset><legend>3. Sobre ti</legend><div class="grid2"><label>Sexo<select id="q-sex" required><option value="">Elige</option><option value="hombre" ${p.sex === 'hombre' ? 'selected' : ''}>Hombre</option><option value="mujer" ${p.sex === 'mujer' ? 'selected' : ''}>Mujer</option></select></label>
    <label>Año de nacimiento<input id="q-born" type="number" inputmode="numeric" min="${yr - 90}" max="${yr - 16}" value="${p.birth_year ?? ''}" required></label>
    <label>Altura (cm)<input id="q-h" type="number" inputmode="decimal" min="120" max="230" value="${p.height_cm ?? ''}" required></label>
    <label>Peso (kg)<input id="q-w" type="number" inputmode="decimal" step="0.1" min="35" max="200" value="${p.weight_kg ?? ''}" required></label></div></fieldset>
   <fieldset><legend>4. ¿Qué días puedes entrenar?</legend><p class="muted">Marca tus días de entreno; los demás serán de descanso. Puedes cambiarlo cuando quieras.</p>${dayPicker('q-day', p.training_days ?? [1, 2, 4, 6])}</fieldset>
   <fieldset><legend>5. Tu semana deportiva (opcional)</legend><p class="muted">Actividades que ya haces cada semana y que no cambian: barre los lunes, hockey martes y jueves de 20:00 a 21:00… Se tendrán en cuenta al planificar.</p>${routineEditor(p.routine)}</fieldset>
   <button class="btn primary" type="submit">${edit ? 'Guardar' : 'Empezar'}</button>${edit ? '<button class="btn" type="button" id="q-cancel">Cancelar</button>' : ''}
  </form></main>`;
  $('#q-cancel')?.addEventListener('click', () => render());
  wireRoutine(app());
  $('#q').onsubmit = (e) => { e.preventDefault(); guard(async () => {
    await db.saveQuestionnaire({ goal: $('#q-goal').value, level: $('input[name=lvl]:checked').value, sex: $('#q-sex').value, birth_year: Number($('#q-born').value), height_cm: Number($('#q-h').value), weight_kg: Number($('#q-w').value), training_days: (() => { const d = pickedDays('q-day'); if (!d.length) throw Error('Marca al menos un día de entreno.'); return d; })() });
    await db.saveRoutine(readRoutine(app()));
    toast('Perfil guardado'); await start();
  }); };
}

// Cuenta nueva: espera a que el administrador la apruebe (la base de datos no le deja ver nada hasta entonces).
function renderPending() {
  app().innerHTML = `<main class="login"><div class="brand"><span class="flame"></span>Sensei</div>
  <h1>${me.status === 'rejected' ? 'Acceso no aprobado' : 'Pendiente de aprobación'}</h1>
  <p class="muted">${me.status === 'rejected' ? 'El administrador no ha aprobado el acceso de esta cuenta. Si crees que es un error, habla con él.' : `Has entrado como <b>${esc(me.email)}</b>. El administrador tiene que aprobar tu acceso; cuando lo haga, vuelve a abrir la app.`}</p>
  <div class="row"><button class="btn" id="re">Comprobar de nuevo</button><button class="btn" id="out">Cerrar sesión</button></div></main>`;
  $('#re').onclick = () => start(); $('#out').onclick = () => guard(() => db.signOut());
}

// ── Estructura: cabecera + contenido + barra inferior ──
function tabs() {
  const admin = me.role === 'admin';
  const coachMode = mode() === 'coach';
  const items = coachMode ? [['home', 'Equipo', 'team'], ['calendar', 'Calendario', 'cal'], ['profile', 'Perfil', 'user']] : [['athlete', 'Hoy', 'flame'], ['calendar', 'Calendario', 'cal'], ['profile', 'Perfil', 'user']];
  const sel = (v) => (coachMode && v === 'home' ? S.view === 'home' || S.view === 'athlete' : S.view === v);
  return `<nav class="tabbar">${items.map(([v, label, ic]) => `<button data-nav="${v}" aria-selected="${sel(v)}">${icon(ic)}<span>${label}</span></button>`).join('')}</nav>`;
}
// El admin cambia entre vista de entrenador (equipo) y vista de deportista (su propio entreno, su Strava y su Garmin).
const MODE_KEY = 'sensei-vista';
function mode() { if (me?.role !== 'admin') return 'athlete'; if (!S.mode) { try { S.mode = localStorage.getItem(MODE_KEY); } catch {} } return S.mode === 'athlete' && selfId() ? 'athlete' : 'coach'; }
function setMode(m) { S.mode = m; try { localStorage.setItem(MODE_KEY, m); } catch {} S.view = m === 'coach' ? 'home' : 'athlete'; S.aid = m === 'coach' ? null : selfId(); S.sub = 'hoy'; render(); }
const modeSwitch = () => (me?.role === 'admin' && selfId() ? `<div class="mode" role="group" aria-label="Vista"><button data-mode="coach" aria-pressed="${mode() === 'coach'}">Entrenador</button><button data-mode="athlete" aria-pressed="${mode() === 'athlete'}">Deportista</button></div>` : '');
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
  else if (v === 'patterns') body = await viewPatterns();
  else if (v === 'profile') body = S.uid ? await viewUser(S.uid) : viewProfile();
  app().innerHTML = `<main class="screen">${body}</main>${tabs()}`;
  bind();
  if (v === 'profile' && !S.uid) { stravaBox(); garminBox(); }
  wireRoutine(app());
}

function bind() {
  app().querySelectorAll('[data-nav]').forEach((b) => (b.onclick = () => { const v = b.dataset.nav; S.view = v; S.uid = null; if (v === 'athlete' && mode() === 'athlete') { S.aid = selfId(); S.sub = 'hoy'; } render(); }));
  app().querySelectorAll('[data-mode]').forEach((b) => (b.onclick = () => setMode(b.dataset.mode)));
  app().querySelectorAll('[data-open]').forEach((b) => (b.onclick = () => { S.view = 'athlete'; S.aid = b.dataset.open; S.sub = 'hoy'; render(); }));
  app().querySelectorAll('[data-sub]').forEach((b) => (b.onclick = () => { S.sub = b.dataset.sub; render(); }));
  app().querySelectorAll('[data-calview]').forEach((b) => (b.onclick = () => { S.cal = b.dataset.calview; try { localStorage.setItem('sensei-cal', S.cal); } catch {} render(); }));
  app().querySelectorAll('[data-calnav]').forEach((b) => (b.onclick = () => { const n = Number(b.dataset.calnav), ref = S.day ?? todayISO(), v = S.cal ?? 'semana';
    S.day = n === 0 ? todayISO() : v === 'dia' ? addDays(ref, n) : v === 'semana' ? addDays(ref, 7 * n) : v === 'mes' ? addMonths(ref, n) : addMonths(ref, 12 * n); S.week = monday(S.day); render(); }));
  app().querySelectorAll('[data-calday]').forEach((b) => (b.onclick = (e) => { e.stopPropagation(); S.day = b.dataset.calday; S.cal = 'dia'; render(); }));
  app().querySelectorAll('[data-calmonth]').forEach((b) => (b.onclick = () => { S.day = b.dataset.calmonth; S.cal = 'mes'; render(); }));
  app().querySelectorAll('[data-act]').forEach((b) => (b.onclick = () => guard(() => ACTIONS[b.dataset.act](b.dataset))));
}

// ── Equipo (admin) ──
const goalOptions = (sel) => `<optgroup label="Oposición">${Object.entries(GOALS).filter(([, g]) => g.kind === 'tests').map(([k, g]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</optgroup><optgroup label="Resistencia (sin controles)">${Object.entries(GOALS).filter(([, g]) => g.kind === 'endurance').map(([k, g]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</optgroup>`;
async function viewTeam() {
  const now = todayISO(), to = addDays(now, 14);
  const allReq = await db.pending(), pend = allReq.filter((p) => p.status === 'pending'), rej = allReq.filter((p) => p.status === 'rejected');
  const reqs = pend.length ? `<h2 class="sec">Solicitudes de acceso</h2><section class="list">${pend.map((p) => `<div class="card req"><div><b>${esc(p.name || p.email)}</b><small class="muted">${esc(p.email)}, ${dShort(p.created_at.slice(0, 10))}</small></div>
    ${p.onboarded ? `<p class="muted q-sum">${esc([GOALS[p.goal]?.name, LEVELS[p.level]?.[0], p.sex, p.birth_year ? `${new Date().getFullYear() - p.birth_year} años` : null, p.height_cm ? `${p.height_cm} cm` : null, p.weight_kg ? `${p.weight_kg} kg` : null, p.training_days?.length ? `entrena ${daysTxt(p.training_days)}` : p.days_per_week ? `${p.days_per_week} días/semana` : null].filter(Boolean).join(', '))}</p>` : '<p class="muted">Aún no ha rellenado el cuestionario.</p>'}
    <label>Objetivo<select id="goal-${p.id}">${goalOptions(p.goal ?? 'aena_h')}</select></label><div class="row"><button class="btn primary" data-act="approve" data-uid="${p.id}">Aprobar</button><button class="btn danger-t" data-act="reject" data-uid="${p.id}">Rechazar</button><button class="btn danger-t" data-act="delAccount" data-uid="${p.id}" data-name="${esc(p.email)}">Eliminar</button></div></div>`).join('')}</section>` : '';
  const rejs = rej.length ? `<details class="pad rej"><summary>Accesos rechazados (${rej.length})</summary><ul class="ctl">${rej.map((p) => `<li><div><b>${esc(p.name || p.email)}</b><small>${esc(p.email)}</small></div><div></div><button class="btn danger-t" data-act="delAccount" data-uid="${p.id}" data-name="${esc(p.email)}">Eliminar</button></li>`).join('')}</ul></details>` : '';
  const cards = await Promise.all(athletes.map(async (a) => [a, await (async () => {
    const [tests, controls, sessions, well, acts] = await Promise.all([db.tests(a.id), db.controls(a.id), db.sessions(a.id, now, to), db.wellness(a.id, addDays(now, -10)), db.garminActivities(a.id, addDays(now, -63))]);
    const sm = summary(tests, controls, now, a.exam_date), next = sessions.find((s) => s.status === 'planned');
    const r = readiness(well, now), w = weekly(acts, now), G = goalOf(a), E = G.kind === 'endurance' ? endurance(a.goal, acts, now, a.exam_date) : null;
    const left = a.exam_date ? days(now, a.exam_date) : null;
    return `<button class="card athlete" data-open="${a.id}"><div class="a-top"><div><b>${esc(a.name)}</b><small>${esc(a.exam_name || G.name)}${a.level ? `, ${LEVELS[a.level][0].toLowerCase()}` : ''}${left != null ? `, ${left} días` : ''}</small></div>${E ? `<span class="pill">${hms(E.totalProj ?? E.total)}</span>` : `<span class="pill t-${tone(sm.avg)}">${sm.avg != null ? n1(sm.avg) : '—'}</span>`}</div>
     ${E ? '' : `<div class="mini-bars">${sm.rows.map((r) => `<i class="t-${tone(r.l?.nota)}" style="height:${r.l?.nota != null ? Math.max(8, (Math.min(10, r.l.nota) - 4) / 6 * 100) : 8}%" title="${esc(r.t.name)}"></i>`).join('')}</div>`}
     ${r || w.base ? `<p class="a-state">${r ? `<span class="r-dot v-${r.verdict}"></span>${esc(r.text)}${r.stale ? ` (${dShort(r.date)})` : ''}` : ''}${w.base ? `<span class="muted">${r ? '' : ''}${Math.round(w.current.minutes)} min esta semana (${paceVs(w)} % de lo habitual a estas alturas)</span>` : ''}</p>` : ''}
     <p class="muted">${E ? esc(E.conclusions[0]?.text ?? 'Sin datos del reloj todavía') : sm.weakest ? `Prioridad: ${esc(sm.weakest.t.name)} (${n1(sm.weakest.l.nota)}), último control` : 'Sin controles todavía'}${next ? `, Próxima: ${esc(next.name)} (${dShort(next.date)})` : ''}</p>${a.user_id ? '' : '<p class="tag">Aún no ha entrado</p>'}</button>`;
  })()]));
  const team = cards.filter(([a]) => !a.study).map(([, h]) => h), study = cards.filter(([a]) => a.study).map(([, h]) => h);
  const link = new URL('estudio.html', location.href).href;
  return reqs + rejs + `<header class="top"><h1>Equipo</h1>${modeSwitch()}<button class="icon-btn" data-act="newAthlete" aria-label="Añadir deportista">${icon('plus')}</button></header>
  <section class="list">${team.join('') || '<p class="muted pad">Añade tu primer deportista con el botón +. Puedes añadirte a ti mismo con tu email.</p>'}</section>
  <h2 class="sec">Estudio <span class="coach-only">solo tú lo ves</span></h2>
  <section class="card study-box"><p class="muted">Enlace de inscripción: nombre, apellidos, objetivo y fecha, y después enlazan su Garmin. No tienen acceso a la app; tú ves sus actividades y lo que aprende el algoritmo.</p>
   <div class="row c-act"><input class="grow" readonly value="${esc(link)}" aria-label="Enlace de inscripción" id="study-link"><button class="btn" data-act="copyStudy">Copiar</button></div>
   <div class="row c-act"><button class="btn primary" data-act="openPatterns">Patrones comunes (${athletes.length} deportistas)</button></div></section>
  <section class="list">${study.join('') || '<p class="muted pad">Aún no se ha inscrito nadie con el enlace.</p>'}</section>`;
}

// ── Ficha de un deportista: la misma para el entrenador y para el propio deportista ──
const MU = () => globalThis.SenseiMuscles;
const slopeTxt = (t, sl) => { if (!Number.isFinite(sl)) return null; const u = t.unit === 'min:s' ? 's' : t.unit === 'reps' ? 'rep' : t.unit; const v = Math.abs(sl) < 0.05 ? 0 : sl; return `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toLocaleString('es-ES', { maximumFractionDigits: t.unit === 'reps' || t.unit === 'cm' ? 1 : 2 })} ${u}/semana`; };
const parseMS = (v) => { const m = /^(\d{1,3})[:'.,](\d{1,2})$/.exec(String(v).trim()); return m ? Number(m[1]) * 60 + Number(m[2]) : /^\d+$/.test(String(v).trim()) ? Number(v) * 60 : NaN; };
const fmtDelta = (t, d) => { if (!t || !Number.isFinite(d)) return '—'; if (t.unit === 'min:s') return d >= 60 ? `${Math.floor(d / 60)}:${String(Math.round(d % 60)).padStart(2, '0')}` : `${Math.round(d)} s`;
  if (t.unit === 'reps') return `${Math.ceil(d - 1e-9)} rep${Math.ceil(d - 1e-9) === 1 ? '' : 's'}`; return `${d.toLocaleString('es-ES', { maximumFractionDigits: t.unit === 's' ? 2 : 0 })} ${t.unit}`; };
const needTxt = (t, sl, days) => { const lower = t.unit === 's' || t.unit === 'min:s', u = t.unit === 'min:s' || t.unit === 's' ? 's' : t.unit === 'reps' ? 'rep' : t.unit, w = Math.max(1, days / 7);
  const f = (v) => Math.abs(v).toLocaleString('es-ES', { maximumFractionDigits: u === 'rep' || u === 'cm' ? 0 : 1 });
  return `${lower ? 'bajar' : 'subir'} ${f(sl * w)} ${u} en ${Math.round(w)} semanas (${f(sl)} ${u} por semana)`; };
// Todos los datos de la ficha, en una sola carga. El motor «Sensei te conoce» necesita el historial completo.
async function athleteData(a) {
  const now = todayISO(), G = goalOf(a);
  const [tests, controls, sessions, well, acts, gm, ai] = await Promise.all([db.tests(a.id), db.controls(a.id), db.sessions(a.id, '2000-01-01', addDays(now, 60)), db.wellness(a.id, '2000-01-01'), db.garminActivities(a.id, '2000-01-01'), db.garminMetrics(a.id).catch(() => []), db.lastReview(a.id).catch(() => null)]);
  const D = { now, G, tests, controls, sessions, well, acts, sm: summary(tests, controls, now, a.exam_date) , gm: garminMetrics(gm ?? []), ai};
  if (G.kind === 'endurance') D.end = endurance(a.goal, acts, now, a.exam_date, D.gm?.lt?.pace ? [{ sport: 'run', date: D.gm.lt.date || now, d: 3600 / D.gm.lt.pace * 1000, t: 3600, src: 'umbral' }] : []);
  else if (conoceReady(tests)) D.m = conoceModel(a, D, now);
  try { D.learn = learning(D, D, now); } catch (e) { console.warn('Aprendizaje:', e); D.learn = null; }
  try {
    const routine = (a.routine ?? []).flatMap((r) => (r.days ?? []).map((day) => ({ day: day - 1, minutes: r.start && r.end ? Math.max(15, (Number(r.end.slice(0, 2)) * 60 + Number(r.end.slice(3, 5))) - (Number(r.start.slice(0, 2)) * 60 + Number(r.start.slice(3, 5)))) : 60 })));
    D.twin = twin(D, D.learn?.perf ?? [], now, { until: a.exam_date ?? D.m?.exam ?? null, female: a.sex === 'mujer', routine, gm: D.gm });
    D.scen = scenarios(D.acts, D.well, D.learn?.perf ?? []);
    if (D.learn) { const seen = new Set(D.learn.list.map((f) => f.key)); D.learn.list.push(...extraFactors(D.twin.extraItems).filter((f) => !seen.has(f.key) && f.delta != null && Math.abs(f.delta) >= 1)); }
  } catch (e) { console.warn('Gemelo:', e); D.twin = null; }
  return D;
}
function muscleState(sessions, acts, now) {
  const M = MU(); if (!M) return null;
  const sess = sessions.filter((s) => s.date <= now).map((s) => ({ date: s.date, status: s.status, garminId: s.garmin_id, blocks: (s.blocks ?? []).map((b) => ({ ...b, exercises: (b.exercises ?? []).map((e) => ({ name: e.name, reps: e.result ?? e.reps ?? '' })) })) }));
  const sets = acts.flatMap((x) => (x.sets ?? []).map((y) => ({ ...y, id: x.id, date: x.date })));
  return M.state(M.dailyLoads({ sessions: sess, activities: acts, sets }), now);
}
const ready = (r) => !r ? `<section class="card ready none"><h2>Estado de hoy</h2><p class="muted">Sin datos del reloj todavía.</p></section>` :
  `<section class="card ready v-${r.verdict}"><div class="r-top"><span class="r-dot"></span><div><h2>${esc(r.text)}</h2><p class="muted">${r.stale ? `Último dato del reloj: ${dShort(r.date)}` : 'Según tu noche'}${r.sleepH ? `, ${n1(r.sleepH)} h de sueño` : ''}</p></div></div>
   <ul class="r-why">${r.reasons.map((x) => `<li>${esc(cap(x))}</li>`).join('')}</ul></section>`;
// La semana en curso está a medias: se compara con la parte proporcional de tu semana media (lunes = 1/7, domingo = 7/7).
const paceVs = (w) => { if (!w.base) return null; const part = (days(w.current.from, todayISO()) + 1) / 7; return Math.round((w.current.minutes / (w.base * part)) * 100); };
function weekBars(w) {
  const max = Math.max(1, ...w.weeks.map((x) => x.minutes)), vs = paceVs(w);
  return `<section class="card"><div class="w-top"><h2>Carga semanal</h2><p class="muted">${Math.round(w.current.minutes)} min esta semana${vs != null ? `, ${vs} % de lo habitual a estas alturas` : ''}</p></div>
   <div class="wbars">${w.weeks.map((x, i) => `<div class="wb${i === w.weeks.length - 1 ? ' now' : ''}" title="${dShort(x.from)}: ${Math.round(x.minutes)} min, ${x.n} actividades"><i style="height:${Math.max(3, (x.minutes / max) * 100)}%"></i><span>${dShort(x.from).split(' ')[0]}</span></div>`).join('')}</div>
   ${w.base ? `<p class="foot">Media de las semanas anteriores: ${Math.round(w.base)} min. Datos del reloj (Garmin).</p>` : '<p class="foot">Sin actividades del reloj.</p>'}</section>`;
}
// Nota media de hoy y al examen: del motor si lo hay; si no, del último control.
function headline(D) {
  if (D.m) { const ts = Object.values(D.m.tests).filter((t) => t.est), av = (f) => (ts.length ? ts.reduce((s, t) => s + Math.min(10, f(t)), 0) / ts.length : null); return { now: av((t) => t.now), exam: av((t) => t.exam ?? t.now) }; }
  if (D.end) return null;
  const exam = D.sm.rows.filter((r) => r.l?.examNota != null);
  return { now: D.sm.avg, exam: exam.length ? exam.reduce((s, r) => s + Math.min(10, r.l.examNota), 0) / exam.length : null };
}
// ── Widgets estilo «De un vistazo» ──
const WICON = {
  heart: '<path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.7 4.5c2 0 3.5 1.1 5.3 3 1.8-1.9 3.3-3 5.3-3 3.7 0 5.8 3.9 4.3 7.3C19.5 16.4 12 21 12 21z"/>',
  moon: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/>',
  bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  wave: '<path d="M2 12h4l2-6 4 12 3-9 2 3h5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>',
  flag: '<path d="M5 3v18M5 4h11l-2 4 2 4H5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/>',
  run: '<circle cx="14" cy="4" r="2"/><path d="M9 21l2-6-3-2 1-5 4 2 2 3h3M8 13l-3 2" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  bars: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  body: '<circle cx="12" cy="4" r="2"/><path d="M6 8h12M12 8v7l-3 6M12 15l3 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
};
const wico = (k, c) => `<svg class="wico" viewBox="0 0 24 24" style="color:${c}" aria-hidden="true">${WICON[k]}</svg>`;
// Anillo de progreso (0–1) con el valor en el centro.
const ring = (frac, color, big, small = '') => { const r = 34, C = 2 * Math.PI * r, f = Math.max(0, Math.min(1, Number.isFinite(frac) ? frac : 0));
  return `<svg class="ring" viewBox="0 0 88 88" role="img" aria-label="${esc(String(big))} ${esc(small)}"><circle cx="44" cy="44" r="${r}" class="ring-t"/><circle cx="44" cy="44" r="${r}" class="ring-v" style="stroke:${color};stroke-dasharray:${(f * C).toFixed(1)} ${C.toFixed(1)}"/><text x="44" y="45" class="ring-n">${esc(String(big))}</text></svg>`.replace('<svg class="ring"', `<div class="ring-box"><svg class="ring"`) + `${small ? `<span class="ring-cap">${esc(small)}</span>` : ''}</div>`; };
const widget = (icon, color, title, body, opts = {}) => `<${opts.act ? 'button' : 'section'} class="wg${opts.wide ? ' wide' : ''}${opts.cls ? ' ' + opts.cls : ''}" ${opts.act ?? ''}><header>${wico(icon, color)}<h3>${esc(title)}</h3></header>${body}</${opts.act ? 'button' : 'section'}>`;
const kv = (rows) => `<dl class="kv">${rows.filter(Boolean).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
const C_BLUE = '#2D9CFF', C_GREEN = '#3DDC84', C_AMBER = '#FFB020', C_RED = '#FF5A5F', C_PURPLE = '#A78BFA', C_ORANGE = '#FF7A1A';
const verdictColor = (v) => (v === 'go' ? C_GREEN : v === 'warn' ? C_AMBER : C_RED);
function glanceGrid(a, D, own, now) {
  const r = readiness(D.well, now), d = r?.data ?? {}, w = weekly(D.acts, now), vs = paceVs(w), h = headline(D), left = a.exam_date ? days(now, a.exam_date) : null;
  const lastAct = D.acts.filter((x) => x.date <= now).sort((x, y) => (x.date + (x.time ?? '')).localeCompare(y.date + (y.time ?? ''))).at(-1);
  const out = [];
  out.push(widget('heart', verdictColor(r?.verdict), 'Disposición', r ? `${ring(d.readiness != null ? d.readiness / 100 : 0, verdictColor(r.verdict), d.readiness ?? '—', d.readiness == null ? 'sin dato hoy' : '')}<p class="wg-note">${esc(r.text)}</p>` : '<p class="wg-empty">Sin datos del reloj</p>'));
  out.push(widget('moon', C_PURPLE, 'Sueño', d.sleepScore != null || r?.sleepH ? `${ring((d.sleepScore ?? 0) / 100, C_PURPLE, d.sleepScore ?? '—')}<p class="wg-big">${r?.sleepH ? n1(r.sleepH) + ' h' : '—'}</p>` : '<p class="wg-empty">Sin datos</p>'));
  out.push(widget('wave', C_GREEN, 'VFC', d.hrvNight != null ? `<p class="wg-num" style="color:${d.hrvWeek && d.hrvNight < d.hrvWeek * 0.9 ? C_AMBER : C_GREEN}">${d.hrvNight}<small>ms</small></p>${kv([['Media 7 días', d.hrvWeek ? d.hrvWeek + ' ms' : '—'], ['Pulso reposo', d.restingHeartRate ? d.restingHeartRate + ' ppm' : '—']])}` : '<p class="wg-empty">Sin datos</p>'));
  out.push(widget('bolt', C_BLUE, 'Body Battery', d.bodyBatteryWake != null ? `${ring(d.bodyBatteryWake / 100, C_BLUE, d.bodyBatteryWake, 'al despertar')}${kv([['Ahora', d.bodyBatteryLast ?? '—']])}` : '<p class="wg-empty">Sin datos</p>'));
  out.push(widget('bars', C_ORANGE, 'Carga semanal', `${ring(vs != null ? vs / 150 : 0, vs == null ? '#555' : vs > 130 ? C_AMBER : C_ORANGE, Math.round(w.current.minutes), 'min')}<p class="wg-note">${vs != null ? `${vs} % de lo habitual a estas alturas` : 'Sin semanas previas'}</p>`));
  out.push(widget('flag', C_RED, a.exam_name || goalOf(a).name, D.end ? `<p class="wg-num">${hms(D.end.totalProj ?? D.end.total)}</p><p class="wg-note">tiempo previsto${left != null ? `, faltan ${left} días` : ''}</p>` : `<p class="wg-num">${h?.now != null ? n1(h.now) : '—'}<small>/10</small></p>${kv([['Al examen', h?.exam != null ? n1(h.exam) : '—'], ['Faltan', left != null ? left + ' días' : '—']])}`, { act: 'data-sub="prev"' }));
  if (lastAct) out.push(widget('run', '#fff', 'Última actividad', `<div class="wg-act"><p class="wg-num">${lastAct.distance > 0 ? (lastAct.distance / 1000).toLocaleString('es-ES', { maximumFractionDigits: 2 }) + '<small>km</small>' : Math.round(lastAct.minutes ?? 0) + '<small>min</small>'}</p>${kv([['Actividad', esc(lastAct.name ?? '')], ['Fecha', `${dShort(lastAct.date)}${lastAct.time ? ' ' + esc(lastAct.time) : ''}`], ['Tiempo', hms((lastAct.minutes ?? 0) * 60)], lastAct.distance > 0 && /run/.test(lastAct.type ?? '') ? ['Ritmo', paceTxt('run', lastAct.minutes * 60, lastAct.distance)] : null, lastAct.hr ? ['FC media', Math.round(lastAct.hr) + ' ppm'] : null])}</div>`, { wide: true, cls: 'hot' }));
  return `<div class="glance">${out.join('')}</div>`;
}

async function viewAthlete() {
  const a = athletes.find((x) => x.id === S.aid); if (!a) return '<p class="pad muted">Deportista no encontrado.</p>';
  const isSelf = a.user_id === me.id, coachOf = me.role === 'admin' && a.coach_id === me.id;
  // El admin ve a cualquier deportista en modo entrenador desde Equipo, y su propio entreno en modo deportista desde «Mi entreno».
  const own = isSelf && mode() === 'athlete', coach = coachOf && !own, canEdit = coachOf || isSelf, G = goalOf(a);
  // En la vista propia el calendario es la pestaña de abajo: aquí no se repite.
  const subs = [['hoy', 'Hoy'], ['prev', 'Previsión'], ...(coach ? [['cal', 'Calendario']] : []), ...(G.kind === 'tests' ? [['ctl', 'Controles']] : []), ...(coach ? [['tests', G.kind === 'tests' ? 'Pruebas' : 'Objetivo']] : [])];
  if (!subs.some(([k]) => k === S.sub)) S.sub = 'hoy';
  const now = todayISO();
  const head = `<header class="top">${coach ? `<button class="icon-btn" data-nav="home" aria-label="Volver al equipo">${icon('back')}</button>` : ''}<div class="grow"><h1>${esc(own ? 'Hoy' : a.name)}</h1><small class="muted">${esc(cap(dLong(now)))}, ${esc(a.exam_name || G.name)}</small></div>${own ? modeSwitch() : ''}</header>
  <div class="seg">${subs.map(([k, l]) => `<button data-sub="${k}" aria-selected="${S.sub === k}">${l}</button>`).join('')}</div>`;
  if (a.study && coach) return await studyView(a);
  if (S.sub === 'cal') return head + (await calendarFor([a], canEdit));
  if (S.sub === 'ctl') return head + (await controlsFor(a));
  if (S.sub === 'tests' && coach) return head + (await testsFor(a));
  const D = await athleteData(a);
  if (S.sub === 'prev') {
    // Arriba lo que importa: el análisis de Sensei (Claude) y la tabla de previsión. Todo lo demás, plegado.
    const view = D.end ? enduranceView(a, D, coach) : D.m ? conoceView(a, D, coach) : previsionFor(a, D), cut = view.indexOf('<!--more-->');
    const main = cut >= 0 ? view.slice(0, cut) : view, rest = cut >= 0 ? view.slice(cut) : '';
    // La tabla y los datos del modelo se siguen calculando (y alimentan el análisis), pero no se enseñan: solo el entrenador puede desplegarlos.
    return head + aiCard(a, D) + (D.ai ? '' : main) + (coach ? `<details class="more-model"><summary>Datos del modelo (entrenador)</summary>${D.ai ? main : ''}${rest}${twinView(a, D, coach)}${seqView(D.twin)}${learnView(D, coach)}</details>` : '');
  }
  const left = a.exam_date ? days(now, a.exam_date) : null, h = headline(D);
  const next = D.sessions.filter((s) => s.status === 'planned' && s.date >= now).slice(0, 3);
  const ms = muscleState(D.sessions, D.acts, now);
  const prio = D.m ? Object.values(D.m.tests).filter((t) => t.est).sort((x, y) => x.now - y.now)[0] : null;
  const concl = D.end ? D.end.conclusions.slice(0, 3).map((c) => `<p><span class="dot ${c.level}"></span>${esc(c.text)}</p>`).join('')
    : prio ? `<p><span class="dot watch"></span><b>Prioridad:</b> ${esc(prio.name)} (${n1(Math.min(10, prio.now))}).</p>` : D.sm.weakest ? `<p><span class="dot watch"></span><b>Prioridad:</b> ${esc(D.sm.weakest.t.name)} (${n1(D.sm.weakest.l.nota)}).</p>` : '';
  const stale = G.kind === 'tests' && D.sm.stale.length ? `<p><span class="dot"></span><b>Toca medir:</b> ${esc(D.sm.stale.map((r) => r.t.name.toLowerCase()).join(', '))}.</p>` : '';
  return head + glanceGrid(a, D, own, now) + `
  ${(coach || !D.end) && (concl || stale) ? `<section class="card concl">${concl}${stale}<button class="link" data-sub="prev">Ver previsión completa</button></section>` : ''}
  <h2 class="sec">Lo siguiente</h2><section class="card">${next.length ? `<ul class="agenda">${next.map((s) => `<li data-act="viewSession" data-id="${s.id}" data-aid="${a.id}"><time>${s.date === now ? 'Hoy' : s.date === addDays(now, 1) ? 'Mañana' : cap(dShort(s.date))}${s.time ? ', ' + esc(s.time) : ''}</time><b>${esc(s.name)}</b></li>`).join('')}</ul>` : '<p class="muted">Nada planificado.</p>'}
   ${coach && !a.learning_only ? `<div class="row act-row"><button class="btn claude" data-act="proposeWeek" data-aid="${a.id}">Proponer planificación</button></div>` : ''}
   ${canEdit ? `<div class="row act-row"><button class="btn primary" data-act="newSession" data-date="${now}">${icon('plus')} Planificar sesión</button>${G.kind === 'tests' ? `<button class="btn" data-act="newControl" data-aid="${a.id}">Registrar control</button>` : ''}</div>` : ''}</section>
  <h2 class="sec">${own ? 'Tu cuerpo' : 'Su cuerpo'}</h2><section class="card">${ms ? MU().render(ms) : '<p class="muted">No se pudo cargar la silueta.</p>'}</section>
  ${weekBars(weekly(D.acts, now))}`;
}

// Lo que el motor ha aprendido de este deportista, resumido para Claude (sin datos de Strava).
function planContext(a, D) {
  const now = D.now, r = readiness(D.well, now), w = weekly(D.acts, now), ms = muscleState(D.sessions, D.acts, now);
  const c = { objetivo: goalOf(a).name, semana_deportiva_fija: (a.routine ?? []).map((r) => ({ actividad: r.name, dias: WEEKDAYS.filter(([n]) => (r.days ?? []).includes(n)).map(([, , l]) => l), de: r.start, a: r.end, intensidad: r.intensity })), dias_de_entreno: a.training_days?.length ? WEEKDAYS.filter(([n]) => a.training_days.includes(n)).map(([, , l]) => l) : null, recuperacion_hoy: r ? { veredicto: r.text, motivos: r.reasons } : null,
    carga_semanal_min: { esta_semana: Math.round(w.current.minutes), media_anterior: w.base ? Math.round(w.base) : null, ultimas: w.weeks.map((x) => Math.round(x.minutes)) },
    musculos_cargados: ms ? Object.entries(ms).filter(([, v]) => v.level === 'over' || v.level === 'loaded').map(([k, v]) => `${k}: ${v.level === 'over' ? 'sobrecarga' : 'cargado'} (${n1(v.ratio)}×)`) : [] };
  if (D.m) {
    c.pruebas = Object.values(D.m.tests).map((t) => ({ prueba: t.name, nota_hoy: t.now != null ? Math.round(Math.min(10, t.now) * 10) / 10 : null, nota_examen: t.exam != null ? Math.round(Math.min(10, t.exam) * 10) / 10 : null, marca_hoy: t.est ? fmtValue(D.tests.find((x) => x.key === t.id) ?? { unit: t.unit }, t.est.value) : null, meta_10: fmtValue(D.tests.find((x) => x.key === t.id) ?? { unit: t.unit }, t.max), tendencia_semanal: t.est?.slope ?? null, tendencia_firme: !!t.est?.firm, evidencias: t.est?.n ?? 0, ritmo_10: t.proj?.onTrack ?? null }));
    c.comprobacion_1500_con_entrenos = runChecks(D.acts, D.controls).map((x) => ({ fecha: x.date, predicho: hms(x.pred), hecho: hms(x.actual), error_pct: Math.round(x.err * 1000) / 10 }));
    c.acierto = D.m.checks.slice(-6).map((x) => ({ prueba: D.m.tests[x.test].name, fecha: x.date, previsto: x.pred, hecho: x.actual }));
  } else if (D.end) {
    c.segmentos = D.end.legs.map((l) => ({ deporte: SPORT[l.sport], distancia_km: l.D / 1000, tiempo_hoy: l.now ? hms(l.now.eq) : null, tiempo_prueba: l.proj ? hms(l.proj) : null, mejor_esfuerzo: l.now ? `${(l.now.from.d / 1000).toFixed(2)} km en ${hms(l.now.from.t)} (${l.now.from.date})` : null, exponente_fatiga: l.k.k, exponente_aprendido: l.k.learned, km_semana: Math.round(l.weekKm * 10) / 10, sesion_mas_larga_km: Math.round(l.longest / 100) / 10, referencia_km_semana: l.target }));
    c.conclusiones = D.end.conclusions.map((x) => x.text); c.total_previsto = hms(D.end.totalProj ?? D.end.total);
  } else c.pruebas = D.sm.rows.map(({ t, l }) => ({ prueba: t.name, ultimo: l ? fmtValue(t, l.value) : null, nota: l?.nota ?? null }));
  if (D.learn) {
    const L = D.learn, k = L.risk;
    c.aprendido_de_este_deportista = { sesiones_medidas: L.n, factores: L.list.filter((f) => !f.odd).slice(0, 8).map((f) => `${f.label}: ${factorLine(f)} [${f.conf}]`) };
    if (D.twin?.hasData) { const T = D.twin, P = T.phys;
      c.gemelo_digital = { forma_hoy: T.today ? { fitness: Math.round(T.today.fit), fatiga: Math.round(T.today.fat), forma: Math.round(T.today.form), estado: formState(T.today)?.[0] ?? null } : null,
        modelo: T.banister.validated ? `ajustado: fitness ${T.banister.t1} d, fatiga ${T.banister.t2} d` : 'estándar 42/7 (sin validar para este deportista)',
        efecto_neto_positivo_tras_dias: T.cross ? Math.round(T.cross) : null,
        respuesta_por_tipo: T.responses.map((r) => ({ tipo: r.kind, vfc_dia_siguiente_pct: valid(r.hrv) ? Math.round(r.hrv * 100) : null, pulso_reposo_ppm: valid(r.rhr) ? Math.round(r.rhr * 10) / 10 : null, dias_en_recuperar_vfc: r.back, n: r.n })),
        vfc_7d_vs_base: valid(P.hrv7) && valid(P.hrv60) ? Math.round((P.hrv7 / P.hrv60 - 1) * 100) : null, pulso_reposo_7d: valid(P.rhr7) ? Math.round(P.rhr7) : null,
        ritmo_umbral_min_km: T.paces.run?.threshold ? paceKm(T.paces.run.threshold) : null,
        garmin: D.gm ? { vo2max: D.gm.vo2?.value ?? null, umbral_lactico: D.gm.lt ? { ritmo: paceKm(D.gm.lt.pace), fc: D.gm.lt.hr } : null, prediccion_5k_10k: D.gm.race ? [hms(D.gm.race.r5), hms(D.gm.race.r10)] : null, estado: D.gm.status?.label ?? null, reparto_carga_mes: D.gm.balance?.text ?? null, ftp_w: D.gm.ftp?.watts ?? null } : null, bici_40km_kmh: T.paces.bike ? Math.round(T.paces.bike.kmh * 10) / 10 : null, natacion_100m: T.paces.swim ? hms(T.paces.swim.per100) : null };
    }
    if (D.twin?.seq) c.combinaciones = { mejor: D.twin.seq.perf.filter((g) => g.delta > 0).slice(0, 5).map((g) => `${g.label}: +${Math.round(g.delta * 10) / 10} % (${g.n}, ${g.conf})`), peor: D.twin.seq.perf.filter((g) => g.delta < 0).slice(-5).map((g) => `${g.label}: ${Math.round(g.delta * 10) / 10} % (${g.n}, ${g.conf})`), recuperacion_vfc: D.twin.seq.recovery.map((r) => `${r.combo}: ${Math.round(r.hrv * 100)} % (${r.n})`) };
    if (D.scen) c.escenarios_aprendidos = { rinde_mejor_o_peor: D.scen.cells.filter((x) => x.n >= 3 && Math.abs(x.delta) >= 2).sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta)).slice(0, 10).map((x) => `${x.target} ${x.kind === 'ayer' ? 'después de ' + x.ctx + ' el día anterior' : x.kind === 'mismo día' ? 'el mismo día tras ' + x.ctx : 'tras ' + x.ctx}: ${x.delta > 0 ? '+' : ''}${Math.round(x.delta * 10) / 10} % (${x.n} sesiones, ${x.conf})`),
      recuperacion_por_combinacion: D.scen.recovery.map((r) => `${r.combo}: VFC ${Math.round(r.hrv * 100)} % al día siguiente (${r.n} días)`) };
    c.carga_y_riesgo = { relacion_7_28: k.ratio != null ? Math.round(k.ratio * 100) / 100 : null, zona: k.zone, cambio_semana_pct: k.ramp != null ? Math.round(k.ramp * 100) : null, musculos_en_sobrecarga: k.over, molestias_recientes: k.recentPain, molestias_vs_carga: k.painInfo };
  }
  return c;
}

// ── Previsión con «Sensei te conoce» (oposición AENA): el mismo motor que la app del Mac ──
function conoceView(a, D, coach = true) {
  const m = D.m, h = headline(D), ts = ['endurance', 'pull', 'bench', 'rope', 'speed', 'flex'].map((id) => m.tests[id]).filter(Boolean);
  const testOf = (id) => D.tests.find((t) => t.key === id) ?? { unit: m.tests[id]?.unit, key: id };
  const fmt = (id, v) => fmtValue(testOf(id), v);
  // Hoja de previsión: una fila por prueba con lo previsto al examen; al tocarla, la trayectoria hasta esa fecha.
  const exam = a.exam_date ?? m.exam, left = exam ? days(D.now, exam) : null;
  const chart = (t) => {
    const e = t.est, p = t.proj; if (!e) return '';
    const pts = (t.ev ?? []).filter((x) => Number.isFinite(x.value)).map((x) => ({ d: x.date, v: x.value, k: x.kind }));
    const t0 = Date.parse((pts[0]?.d ?? D.now) + 'T12:00:00Z'), tn = Date.parse(D.now + 'T12:00:00Z'), te = Date.parse((exam ?? D.now) + 'T12:00:00Z');
    const vs = [...pts.map((x) => x.v), e.lo, e.hi, p?.value ?? e.value, t.max, t.min].filter(Number.isFinite), up = t.max > t.min;
    let y0 = Math.min(...vs), y1 = Math.max(...vs); const pad = (y1 - y0) * 0.12 || 1; y0 -= pad; y1 += pad;
    const W = 320, H = 120, X = (ms) => 8 + ((ms - t0) / (te - t0 || 1)) * (W - 16), Y = (v) => (up ? H - 14 - ((v - y0) / (y1 - y0)) * (H - 28) : 14 + ((v - y0) / (y1 - y0)) * (H - 28));
    const xn = X(tn), xe = X(te), pv = p?.value ?? e.value, d = pv - e.value;
    return `<svg class="fc" viewBox="0 0 ${W} ${H}" role="img" aria-label="Trayectoria prevista de ${esc(t.name)}">
      <line x1="8" x2="${W - 8}" y1="${Y(t.max)}" y2="${Y(t.max)}" class="fc-ten"/><text x="${W - 10}" y="${Y(t.max) - 4}" class="fc-l" text-anchor="end">10 · ${esc(fmt(t.id, t.max))}</text>
      <line x1="8" x2="${W - 8}" y1="${Y(t.min)}" y2="${Y(t.min)}" class="fc-five"/><text x="${W - 10}" y="${Y(t.min) - 4}" class="fc-l" text-anchor="end">5</text>
      <polygon points="${xn},${Y(e.lo)} ${xe},${Y(e.lo + d)} ${xe},${Y(e.hi + d)} ${xn},${Y(e.hi)}" class="fc-band"/>
      <line x1="${xn}" y1="${Y(e.value)}" x2="${xe}" y2="${Y(pv)}" class="fc-proj"/>
      ${pts.map((x) => `<circle cx="${X(Date.parse(x.d + 'T12:00:00Z'))}" cy="${Y(x.v)}" r="${x.k === 'Control' ? 3.6 : 2.4}" class="fc-pt ${x.k === 'Control' ? 'ctl' : ''}"><title>${dShort(x.d)}: ${esc(fmt(t.id, x.v))} (${esc(x.k.toLowerCase())})</title></circle>`).join('')}
      <circle cx="${xn}" cy="${Y(e.value)}" r="4" class="fc-now"/><circle cx="${xe}" cy="${Y(pv)}" r="4.5" class="fc-end"/>
      <line x1="${xn}" x2="${xn}" y1="10" y2="${H - 8}" class="fc-today"/><text x="${xn + 3}" y="${H - 2}" class="fc-l">hoy</text><text x="${xe - 2}" y="${H - 2}" class="fc-l" text-anchor="end">examen ${exam ? dShort(exam) : ''}</text></svg>`;
  };
  const row = (t) => {
    const e = t.est, p = t.proj;
    if (!e) return `<details class="sb"><summary><span class="sb-name">${esc(t.name)}</span><span class="sb-now">—</span><span class="sb-exam">—</span><span class="sb-goal">—</span><span class="sb-grade">—</span></summary><p class="sb-more muted">Sin datos: haz un control para poder prever esta prueba.</p></details>`;
    const now10 = Math.min(10, t.now), ex10 = Math.min(10, t.exam ?? t.now), pctN = Math.max(0, (now10 - 5) / 5 * 100), pctE = Math.max(0, (ex10 - 5) / 5 * 100);
    const flat = !(Number.isFinite(e.slope) && Math.abs((p?.value ?? e.value) - e.value) > 1e-6);
    const pv = p?.value ?? e.value, shift = pv - e.value, lo = e.lo + shift, hi = e.hi + shift, T = testOf(t.id), lower = T ? lowerIsBetter(T) : false;
    const goal = Number.isFinite(a.targets?.[t.id]) ? a.targets[t.id] : t.max, custom = Number.isFinite(a.targets?.[t.id]);
    const gap = goal - pv, done = lower ? gap >= 0 : gap <= 0, lastEv = (t.ev ?? []).filter((x) => Number.isFinite(x.value)).sort((x, y) => (x.date < y.date ? 1 : -1))[0];
    const gapTxt = done ? 'lo alcanzas' : `${lower ? 'bajar' : 'subir'} ${fmtDelta(T, Math.abs(gap))}`;
    return `<details class="sb t-${tone(ex10)}"><summary><span class="sb-name">${esc(t.name)}</span>
      <span class="sb-now">${esc(fmt(t.id, e.value))}${lastEv ? `<small>${lastEv.kind === 'Control' ? 'control' : 'estimado'}, hace ${days(lastEv.date, D.now)} d</small>` : ''}</span>
      <span class="sb-exam">${esc(fmt(t.id, Math.min(lo, hi)).replace(/ (reps|cm|s)$/, ''))}–${esc(fmt(t.id, Math.max(lo, hi)))}<small>${flat ? 'sin mejora demostrada' : `centro ${esc(fmt(t.id, pv))}`}</small></span>
      <span class="sb-goal">${esc(fmt(t.id, goal))}<small class="${done ? 'ok' : ''}">${custom ? 'tu objetivo' : 'el 10'}, ${esc(gapTxt)}</small></span>
      <span class="sb-grade"><small>${n1(now10)} →</small><b>${n1(ex10)}</b></span></summary>
      <div class="sb-more">${chart(t)}
      ${kv([['Previsto al examen', `${esc(fmt(t.id, p?.value ?? e.value))} (${n1(ex10)})`], ['Rango probable', `${esc(fmt(t.id, e.lo + ((p?.value ?? e.value) - e.value)))} a ${esc(fmt(t.id, e.hi + ((p?.value ?? e.value) - e.value)))}`],
        ['Tu ritmo de mejora', Number.isFinite(e.slope) ? esc(slopeTxt(testOf(t.id), e.slope)) + (e.firm ? '' : ' (indicio)') : 'sin medir'], p && Number.isFinite(p.need) && ex10 < 10 ? ['Para el 10 necesitas', esc(needTxt(testOf(t.id), p.need, left))] : null])}
      <p class="sb-why">${ex10 >= 10 ? 'Llegas al 10 si mantienes lo que tienes.' : flat ? `Sin tendencia medida la previsión no supone mejoras: se queda en ${n1(now10)}. ${left > 21 ? 'Un control en las próximas 2–3 semanas permitirá medir tu tendencia.' : ''}` : p?.onTrack ? 'Vas al ritmo necesario para el 10.' : `Con tu ritmo actual te quedas en ${n1(ex10)}; para el 10 hace falta mejorar más rápido.`}</p></div></details>`;
  };
  // Escenarios: lo previsto, lo mínimo (sin mejoras) y lo que pasaría alcanzando el ritmo necesario en cada prueba.
  const withEst = ts.filter((t) => t.est), avgOf = (f) => (withEst.length ? withEst.reduce((x, t) => x + Math.min(10, f(t)), 0) / withEst.length : null);
  const scen = { base: avgOf((t) => t.now), prev: avgOf((t) => t.exam ?? t.now) };
  const risk = withEst.filter((t) => (t.exam ?? t.now) < 6).map((t) => t.name), gain = withEst.map((t) => ({ t, g: 10 - Math.min(10, t.exam ?? t.now) })).sort((x, y) => y.g - x.g)[0];
  const checks = m.checks.slice(-6).reverse();
  const R = m.ridge, fs = (R?.active ? R.effects.filter((f) => Math.abs(f.delta) >= 1) : m.factors.all).filter((f) => f.delta !== null && Math.abs(f.delta) >= (R?.active ? 1 : 2));
  const help = fs.filter((f) => f.delta > 0).sort((x, y) => y.delta - x.delta).slice(0, 4), hurt = fs.filter((f) => f.delta < 0).sort((x, y) => x.delta - y.delta).slice(0, 4);
  const chip = (f, good) => `<li class="${good ? 'up' : 'down'}"><b>${good ? '▲' : '▼'} ${esc(f.label)}</b> <span class="muted">${n1(Math.abs(f.delta), 0)} %</span></li>`;
  const rc = runChecks(D.acts, D.controls), last = rc.at(-1);
  return `<section class="board">
    <div class="board-main"><span class="board-k">Nota prevista al examen${exam ? ` (${dShort(exam)})` : ''}</span><b class="huge">${scen.prev != null ? n1(scen.prev) : '—'}</b><span class="board-sub">Hoy ${scen.base != null ? n1(scen.base) : '—'}${scen.prev != null && scen.base != null ? `, ${scen.prev - scen.base >= 0.05 ? '+' + n1(scen.prev - scen.base) + ' si mantienes tu ritmo' : 'sin mejoras demostradas todavía'}` : ''}</span></div>
    ${left != null ? `<div class="board-side"><b class="mid">${left}</b><span>días</span></div>` : ''}
  </section>
  <section class="block"><div class="sb-head"><span>Prueba</span><span>Hoy</span><span>Al examen (rango)</span><span>Objetivo</span><span>Nota</span></div>${ts.map(row).join('')}
   <p class="foot"><span class="only-wide">La barra clara es lo previsto para el examen; la intensa, lo de hoy. </span>Toca una prueba para ver su trayectoria.</p></section>
  <!--more-->${gain && scen.prev != null ? `<section class="block"><h2 class="sec">Dónde está tu margen</h2><div class="stats"><div><b class="mid">${esc(gain.t.name)}</b><span>es la prueba con más puntos por ganar (${n1(gain.g)} hasta el 10)</span></div>${risk.length ? `<div><b class="mid no">${risk.length}</b><span>prueba${risk.length === 1 ? '' : 's'} por debajo del 6 al examen: ${esc(risk.join(', '))}</span></div>` : ''}</div></section>` : ''}
  ${coach && last ? `<section class="block"><h2 class="sec">¿Acierta con datos reales?</h2>
    <div class="proof"><div><span>Tu 1500 m del ${dShort(last.date)}</span><b class="mid">${hms(last.actual)}</b></div><div><span>Lo que predecían tus entrenos antes</span><b class="mid">${hms(last.pred)}</b></div><div><span>Error</span><b class="mid ${Math.abs(last.err) <= 0.03 ? 'ok' : 'no'}">${last.err > 0 ? '+' : ''}${n1(last.err * 100)} %</b></div></div>
    <p class="foot">Aprendido de tus datos: pierdes ritmo al alargar con un exponente de ${last.k.k.toLocaleString('es-ES', { maximumFractionDigits: 3 })}${last.k.learned ? '' : ' (general)'} y tus series se corrigen ×${last.rep.f.toLocaleString('es-ES', { maximumFractionDigits: 2 })}${last.rep.learned ? ` (${last.rep.n} comparaciones)` : ''}.</p></section>` : ''}
  ${coach ? `<section class="block"><h2 class="sec">Cómo aprende <span class="coach-only">solo entrenador</span></h2>
   <div class="stats"><div><b class="mid">${m.checks.length}</b><span>previsiones comprobadas</span></div><div><b class="mid">${m.counts.runs + m.counts.strength}</b><span>sesiones medidas</span></div><div><b class="mid">${n1(m.weights.seriesW)}</b><span>peso de las series${m.weights.learned ? '' : ' (por defecto)'}</span></div></div>
   ${checks.length ? `<details><summary>Últimas comprobaciones</summary><table class="bt"><thead><tr><th>Prueba</th><th>Preveía</th><th>Hiciste</th><th>Error</th></tr></thead><tbody>${checks.map((c) => { const t = m.tests[c.test]; const better = t.max > t.min ? c.err > 0 : c.err < 0; return `<tr><td>${esc(t.name)}, ${dShort(c.date)}</td><td>${esc(fmt(c.test, c.pred))}</td><td>${esc(fmt(c.test, c.actual))}</td><td class="${Math.abs(c.err) <= 0.03 ? 'ok' : better ? 'up' : 'no'}">${n1(Math.abs(c.err) * 100)} % ${better ? 'mejor' : 'peor'}</td></tr>`; }).join('')}</tbody></table></details>` : ''}
   <details><summary>Cómo se calcula</summary><p class="muted">El nivel de cada prueba es una media ponderada de controles (lo que más pesa), equivalencias y series cortas, con más peso a lo reciente. Aprende tu curva en 30 s de tus parciales y cuánto valen tus series según lo que han acertado. Hacia el examen solo cuenta la mitad de una tendencia medida; un control real manda sobre todo lo demás.</p></details>
   <p class="foot">Lo que te ayuda y te penaliza está más abajo, en «Qué mejora y qué empeora tu rendimiento».</p>
  </section>` : ''}`;
}



// ── Gemelo digital: forma, cómo le afecta cada sesión, fisiología y ritmos ──
const pct = (x, d = 0) => `${x > 0 ? '+' : ''}${(x * 100).toLocaleString('es-ES', { maximumFractionDigits: d })} %`;
const paceKm = (secsPerKm) => (valid(secsPerKm) ? `${Math.floor(secsPerKm / 60)}:${String(Math.round(secsPerKm % 60)).padStart(2, '0')} /km` : '—');
const valid = (x) => typeof x === 'number' && Number.isFinite(x);
function formState(f) { if (!f || !(f.fit > 0)) return null; const r = f.form / f.fit;
  return r > 0.1 ? ['fresco', 'ok', 'Fresco: buen momento para rendir o para un control'] : r > -0.1 ? ['equilibrio', 'ok', 'En equilibrio: entrena con normalidad'] : r > -0.3 ? ['cargando', 'warn', 'Cargando: estás asimilando trabajo, es lo normal en semanas de carga'] : ['sobrecarga', 'no', 'Mucha fatiga acumulada: el rendimiento baja y sube el riesgo; conviene descargar']; }
function formChart(T, event) {
  const xs = T.series; if (xs.length < 3) return '';
  const W = 640, H = 190, P = 26, max = Math.max(1, ...xs.map((x) => Math.max(x.fit, x.fat))), minF = Math.min(0, ...xs.map((x) => x.form)), maxF = Math.max(1, ...xs.map((x) => x.form));
  const X = (i) => P + (i / (xs.length - 1)) * (W - 2 * P), Y = (v) => 12 + (1 - v / max) * (H - 70), Yf = (v) => H - 14 - ((v - minF) / (maxF - minF || 1)) * 40;
  const line = (key, Yfn, part) => xs.map((x, i) => ({ x, i })).filter(({ x }) => (part === 'past' ? !x.future : x.future || x.date === xs.find((y) => y.future)?.date)).map(({ x, i }, j) => `${j ? 'L' : 'M'}${X(i).toFixed(1)},${Yfn(x[key]).toFixed(1)}`).join('');
  const it = xs.findIndex((x) => x.future) - 1, ie = event ? xs.findIndex((x) => x.date === event) : -1;
  return `<svg class="tw" viewBox="0 0 ${W} ${H}" role="img" aria-label="Fitness, fatiga y forma">
    ${['past', 'fut'].map((p) => `<path class="tw-fit ${p}" d="${line('fit', Y, p)}"/><path class="tw-fat ${p}" d="${line('fat', Y, p)}"/>`).join('')}
    <line class="tw-zero" x1="${P}" x2="${W - P}" y1="${Yf(0)}" y2="${Yf(0)}"/>
    ${xs.map((x, i) => `<rect class="tw-form ${x.form >= 0 ? 'pos' : 'neg'} ${x.future ? 'fut' : ''}" x="${(X(i) - 3.5).toFixed(1)}" width="7" y="${Math.min(Yf(0), Yf(x.form)).toFixed(1)}" height="${Math.max(1, Math.abs(Yf(x.form) - Yf(0))).toFixed(1)}"/>`).join('')}
    ${T.planned.map((p) => { const i = xs.findIndex((x) => x.date === p.date); return i >= 0 ? `<circle class="tw-plan" cx="${X(i)}" cy="${H - 6}" r="3"><title>${esc(p.name)}</title></circle>` : ''; }).join('')}
    ${it >= 0 ? `<line class="tw-today" x1="${X(it)}" x2="${X(it)}" y1="8" y2="${H - 8}"/><text class="tw-l" x="${X(it) + 4}" y="14">hoy</text>` : ''}
    ${ie >= 0 ? `<line class="tw-ev" x1="${X(ie)}" x2="${X(ie)}" y1="8" y2="${H - 8}"/><text class="tw-l" x="${X(ie) - 4}" y="14" text-anchor="end">prueba</text>` : ''}
  </svg><p class="tw-key"><span class="k-fit"></span>Fitness (lo que has construido) <span class="k-fat"></span>Fatiga (lo que aún pesa) <span class="k-form"></span>Forma = fitness − fatiga. Discontinuo: con lo ya planificado.</p>`;
}
function twinView(a, D, coach) {
  const T = D.twin; if (!T) return '';
  if (!T.hasData) return `<section class="block"><h2 class="sec">Gemelo digital</h2><p class="muted">Aún no hay actividades del reloj. En cuanto ${esc(a.name)} conecte Garmin en su Perfil (Conexiones), Sensei importa todo su historial y empieza a modelar cómo le afecta cada entrenamiento.</p></section>`;
  const B = T.banister, st = formState(T.today), ev = a.exam_date ?? D.m?.exam ?? D.end?.event ?? null, P = T.phys, R = T.paces;
  const evIn = ev && T.series.some((x) => x.date === ev), evRow = evIn ? T.series.find((x) => x.date === ev) : null;
  const pred = B.validated && valid(T.perfNow) ? (d) => { const p = T.perfAt(d); return valid(p) ? p / T.perfNow - 1 : null; } : null;
  const peak = T.peak, perm = (b) => (b ? `${(b * 30 > 0 ? '+' : '')}${(b * 30).toLocaleString('es-ES', { maximumFractionDigits: 1 })}` : '—');
  const effT = P.eff.trend, effTxt = effT && Math.abs(effT.t) >= 2 ? `${pct((effT.b * 30) / effT.my, 1)} al mes (${P.eff.n} carreras, tendencia clara)` : P.eff.n >= 6 ? `sin cambio demostrado (${P.eff.n} carreras)` : `faltan carreras continuas con pulso (${P.eff.n} de 6)`;
  const GM = D.gm ?? {}, thr = GM.lt?.pace ?? R.run?.threshold, zones = thr ? [['Z1 suave', thr * 1.25, null], ['Z2 aeróbico', thr * 1.12, thr * 1.25], ['Z3 tempo', thr * 1.04, thr * 1.12], ['Z4 umbral', thr * 0.97, thr * 1.04], ['Z5 VO2', null, thr * 0.97]] : [];
  const state = `<section class="block"><h2 class="sec">Gemelo digital: forma y fatiga</h2>
    ${st ? `<div class="stats"><div><b class="mid ${st[1]}">${esc(cap(st[0]))}</b><span>${esc(st[2])}</span></div><div><b class="mid">${Math.round(T.today.fit)}</b><span>fitness</span></div><div><b class="mid">${Math.round(T.today.fat)}</b><span>fatiga</span></div><div><b class="mid">${T.today.form > 0 ? '+' : ''}${Math.round(T.today.form)}</b><span>forma hoy</span></div></div>` : ''}
    ${formChart(T, evIn ? ev : null)}
    ${evRow ? `<p class="concl-line"><span class="dot"></span>El día de la prueba (${dShort(ev)}), con lo que hay planificado ahora: forma ${evRow.form > 0 ? '+' : ''}${Math.round(evRow.form)} (${esc(formState({ fit: evRow.fit, form: evRow.form })?.[0] ?? '—')})${pred ? (valid(pred(ev)) ? `, y rendimiento previsto ${pct(pred(ev), 1)} respecto a hoy` : '; su rendimiento ese día no se predice porque esa combinación de fitness y fatiga queda fuera de lo que se le ha medido') : ''}.</p>` : ''}
    ${peak ? `<p class="concl-line"><span class="dot good"></span>Mejor forma en las próximas 3 semanas: ${dLong(peak.date)} (${peak.form > 0 ? '+' : ''}${Math.round(peak.form)})${pred && valid(pred(peak.date)) ? `, ${pct(pred(peak.date), 1)} de rendimiento previsto` : ''}. Buen día para un control.</p>` : ''}
    <p class="foot">${B.validated ? `Modelo ajustado a ${esc(a.name)}: el fitness tarda ${B.t1} días en irse y la fatiga ${B.t2}. Probado dejando cada sesión fuera: error medio ${n1(B.loo * 100)} % frente a ${n1(B.naive * 100)} % de suponer su rendimiento medio (${B.n} sesiones medidas).`
      : `Con constantes estándar (fitness 42 días, fatiga 7): con ${B.n} sesiones medidas el ajuste personal todavía no acierta mejor que suponer su rendimiento medio${B.n < 8 ? ' (hacen falta al menos 8)' : ''}. La forma describe la carga; no se usa para prometer rendimiento.`}
      Carga: la de Garmin${T.load.estimated ? `; ${T.load.estimated} actividades sin ella se estiman con su pulso (TRIMP calibrado a su escala)` : ''}.</p></section>`;
  const phys = `<section class="block"><h2 class="sec">Fisiología y ritmos</h2>
    <dl class="sb-more tw-dl">
      ${valid(P.rhr7) ? `<div><dt>Pulso en reposo (7 días)</dt><dd>${Math.round(P.rhr7)} ppm${valid(P.rhr60) ? `, media de 60 días ${Math.round(P.rhr60)}` : ''}${P.rhrTrend && Math.abs(P.rhrTrend.t) >= 2 ? `; ${perm(P.rhrTrend.b)} ppm al mes` : ''}</dd></div>` : ''}
      ${valid(P.hrv7) ? `<div><dt>VFC nocturna (7 días)</dt><dd>${Math.round(P.hrv7)} ms${valid(P.hrv60) ? ` frente a ${Math.round(P.hrv60)} de su base` : ''}${valid(P.hrvSd) && valid(P.hrv60) ? (Math.abs(P.hrv7 - P.hrv60) > P.hrvSd ? (P.hrv7 < P.hrv60 ? ', por debajo de su rango normal' : ', por encima de su rango normal') : ', dentro de su rango normal') : ''}</dd></div>` : ''}
      ${valid(P.hrMax) ? `<div><dt>FC máxima observada</dt><dd>${Math.round(P.hrMax)} ppm (la 3.ª más alta registrada)</dd></div>` : ''}
      <div><dt>Eficiencia aeróbica (velocidad por latido)</dt><dd>${esc(effTxt)}</dd></div>
      ${R.run ? `<div><dt>Carrera, ritmos estimados</dt><dd>5 km ${hms(R.run.r5)} (${paceKm(R.run.r5 / 5)}), 10 km ${hms(R.run.r10)} (${paceKm(R.run.r10 / 10)})</dd></div>
        <div><dt>Umbral (ritmo de 1 hora)</dt><dd>${GM.lt ? `${paceKm(GM.lt.pace)}${GM.lt.hr ? ` a ${GM.lt.hr} ppm` : ''}, umbral láctico medido por el reloj (${dShort(GM.lt.date)})` : `${paceKm(R.run.threshold)}, estimado por Sensei`}</dd></div>
        <div><dt>Cómo se calculan</dt><dd>Desde ${R.run.from ? `su ${esc(R.run.from.src === 'serie' ? 'serie' : 'esfuerzo')} de ${n1(R.run.from.d / 1000, 1)} km del ${dShort(R.run.from.date)}` : 'sus mejores esfuerzos'}, con un exponente de fatiga de ${n1(R.run.k, 3)} ${R.run.anchored ? 'aprendido de sus esfuerzos y del umbral láctico del reloj' : R.run.learned ? 'aprendido de sus esfuerzos' : 'general (aún no hay datos para aprender el suyo)'}. Los rodajes no cuentan: no son esfuerzos de rendimiento.</dd></div>
        <div><dt>Zonas de ritmo${GM.lt ? ' (desde el umbral láctico de Garmin)' : ''}</dt><dd>${zones.map(([n, lo, hi]) => `${n} ${lo && hi ? `${paceKm(lo)}–${paceKm(hi).replace(' /km', '')}` : lo ? `más lento de ${paceKm(lo)}` : `más rápido de ${paceKm(hi)}`}`).join('; ')}</dd></div>` : ''}
      ${R.bike ? `<div><dt>Bici 40 km</dt><dd>${n1(R.bike.kmh)} km/h (${hms(R.bike.t40)})</dd></div>` : ''}
      ${R.swim ? `<div><dt>Natación 1500 m</dt><dd>${hms(R.swim.per100)} /100 m${valid(R.swim.css) ? `, velocidad crítica ${hms(100 / R.swim.css)} /100 m` : ''}</dd></div>` : ''}
      ${GM.vo2 ? `<div><dt>VO2máx (Garmin)</dt><dd>${n1(GM.vo2.value)}${GM.vo2.before ? `, ${GM.vo2.value >= GM.vo2.before.value ? '+' : ''}${n1(GM.vo2.value - GM.vo2.before.value)} desde ${dShort(GM.vo2.before.date)}` : ''}</dd></div>` : ''}
      ${GM.race ? `<div><dt>Predicción de Garmin</dt><dd>5 km ${hms(GM.race.r5)}, 10 km ${hms(GM.race.r10)}${GM.race.r21 ? `, media ${hms(GM.race.r21)}` : ''}${R.run ? `; Sensei estima 5 km ${hms(R.run.r5)} y 10 km ${hms(R.run.r10)}` : ''}</dd></div>` : ''}
      ${GM.status ? `<div><dt>Estado de entrenamiento (Garmin)</dt><dd>${esc(GM.status.label ?? '—')}${valid(GM.status.ratio) ? `, carga aguda/crónica ${n1(GM.status.ratio)}` : ''}</dd></div>` : ''}
      ${GM.balance?.text ? `<div><dt>Reparto de la carga del mes</dt><dd>${esc(cap(GM.balance.text))}: suave ${Math.round(GM.balance.low)} (objetivo ${GM.balance.lowT.join('–')}), intenso ${Math.round(GM.balance.high)} (${GM.balance.highT.join('–')}), anaeróbico ${Math.round(GM.balance.anaer)} (${GM.balance.anaerT.join('–')})</dd></div>` : ''}
      ${GM.endurance ? `<div><dt>Resistencia (Garmin)</dt><dd>${GM.endurance.score.toLocaleString('es-ES')}, nivel ${esc(GM.endurance.level)}</dd></div>` : ''}
      ${GM.ftp ? `<div><dt>FTP en bici</dt><dd>${GM.ftp.watts} W${GM.weight ? ` (${n1(GM.ftp.watts / GM.weight.kg, 2)} W/kg)` : ''}</dd></div>` : ''}
      ${GM.weight ? `<div><dt>Peso (Garmin)</dt><dd>${n1(GM.weight.kg)} kg, ${dShort(GM.weight.date)}</dd></div>` : ''}
      <div><dt>Luna hoy</dt><dd>${esc(T.moonToday.name)}, ${Math.round(T.moonToday.illum * 100)} % iluminada. Se mide si influye en su rendimiento; no se supone.</dd></div>
    </dl><p class="foot">Ritmos de Sensei: su mejor equivalente de las últimas 8 semanas con su curva distancia–tiempo. Las métricas «Garmin» las calcula el reloj con sus propios modelos. Todo son estimaciones: un control real manda.</p></section>`;
  if (!coach) return state + phys;
  const resp = T.responses, rec = T.recent;
  const effect = `<section class="block"><h2 class="sec">Cómo le afecta cada entrenamiento <span class="coach-only">solo entrenador</span></h2>
    ${resp.length ? `<table class="bt st"><thead><tr><th>Tipo de sesión</th><th>VFC al día siguiente</th><th>Pulso en reposo</th><th>Vuelve a su VFC</th></tr></thead><tbody>${resp.map((r) => `<tr><td><b>${esc(cap(r.kind))}</b><small>${r.n} sesiones</small></td><td>${valid(r.hrv) ? pct(r.hrv) : '—'}</td><td>${valid(r.rhr) ? `${r.rhr > 0 ? '+' : ''}${n1(r.rhr)} ppm` : '—'}</td><td>${valid(r.back) ? `${n1(r.back, 0)} días` : '—'}</td></tr>`).join('')}</tbody></table>
      <p class="foot">Medido en su cuerpo: cambio de la VFC nocturna y del pulso en reposo la mañana siguiente frente a su media de los 7 días anteriores (mediana de cada tipo, mínimo 3 sesiones).</p>`
      : '<p class="muted">Aún no hay al menos 3 sesiones de un mismo tipo con VFC o pulso en reposo de la mañana siguiente.</p>'}
    ${rec.length ? `<h3 class="sub">Últimos entrenamientos</h3><ul class="tw-rec">${rec.map((r) => `<li><span>${dShort(r.date)}</span><b>${esc(r.name)}</b><em>${r.load != null ? `carga ${Math.round(r.load)}` : 'sin carga'}${r.positiveFrom ? `, ${r.positiveFrom <= todayISO() ? 'ya suma' : `suma a partir del ${dShort(r.positiveFrom)}`}` : ''}</em></li>`).join('')}</ul>
      <p class="foot">«Suma a partir de»: el día en que, según ${B.validated ? 'su modelo' : 'el modelo con valores estándar'}, el fitness que deja la sesión supera la fatiga que genera (${n1(T.cross ?? NaN, 0)} días después).</p>` : ''}</section>`;
  return state + effect + phys;
}

// ── Aprendizaje individual: carga y riesgo (todos) y qué mejora o empeora el rendimiento (solo entrenador) ──
const MUSCLE_ES = { cuadriceps: 'cuádriceps', isquios: 'isquios', gemelos: 'gemelos', gluteos: 'glúteos', dorsales: 'dorsales', pecho: 'pecho', biceps: 'bíceps', triceps: 'tríceps', hombros: 'hombros', core: 'core', antebrazos: 'antebrazos', lumbares: 'lumbares' };
const VAR_UNIT = { hrvDev: '%', rhrDev: 'ppm', sleepH: 'h', prevMin: 'min', load3: 'min', hour: 'h', daysSince: 'd', musLegs: '×', musUpper: '×' };
function factorLine(f) {
  const pct = `${n1(Math.abs(f.delta))} %`, good = f.delta > 0;
  if (f.perSd) return `Análisis conjunto de todas las variables: ${good ? 'sube' : 'baja'} tu rendimiento un ${pct} por cada variación típica${f.kind === 'flag' ? '' : ` (${f.perSd.toLocaleString('es-ES', { maximumFractionDigits: 1 })}${VAR_UNIT[f.key] ? ' ' + VAR_UNIT[f.key] : ''})`}.`;
  if (f.kind === 'flag') return `Con esto rindes un ${pct} ${good ? 'mejor' : 'peor'} (${f.yes} sesiones con, ${f.no} sin).`;
  const cut = Number.isFinite(f.cut) ? `${f.cut.toLocaleString('es-ES', { maximumFractionDigits: 1 })}${f.unit ? ' ' + f.unit : ''}` : 'tu mediana';
  if (f.cut === 0) return `Cuando hubo algo (más de 0) rindes un ${pct} ${good ? 'mejor' : 'peor'} que cuando no (${f.n} sesiones).`;
  return `Por encima de ${cut} rindes un ${pct} ${good ? 'mejor' : 'peor'} que por debajo (${f.n} sesiones).`;
}
function learnView(D, coach) {
  const L = D.learn; if (!L) return '';
  const k = L.risk, zc = { ok: 'ok', baja: 'mid', vigilar: 'warn', alta: 'no' }[k.zone] ?? '';
  const zt = { ok: 'zona habitual (0,8–1,3)', baja: 'por debajo de lo habitual: pierdes forma si se alarga', vigilar: 'subiendo rápido: vigila', alta: 'pico de carga: más riesgo de lesión' }[k.zone] ?? 'hacen falta 3 semanas de datos';
  const riskHtml = `<section class="block"><h2 class="sec">Carga y riesgo de lesión</h2>
    <div class="stats"><div><b class="mid ${zc}">${k.ratio != null ? n1(k.ratio) : '—'}</b><span>carga de 7 días frente a tu media de 28: ${esc(zt)}</span></div>
    <div><b class="mid">${Math.round(k.acute)}</b><span>${k.unit === 'carga' ? 'carga Garmin' : 'minutos'} en 7 días (media semanal ${Math.round(k.chronic)})</span></div>
    ${k.ramp != null ? `<div><b class="mid ${k.ramp > 0.3 ? 'no' : ''}">${k.ramp > 0 ? '+' : ''}${Math.round(k.ramp * 100)} %</b><span>frente a la semana anterior${k.prevAcute != null && k.chronic > 0 && k.prevAcute < k.chronic * 0.5 ? ` (que fue muy suave: ${Math.round(k.prevAcute)} frente a tu media de ${Math.round(k.chronic)})` : ''}</span></div>` : ''}</div>
    ${k.over.length ? `<p class="concl-line"><span class="dot warn"></span>Sobrecarga en ${esc(k.over.map((m) => MUSCLE_ES[m] ?? m).join(', '))}: conviene no repetir ese grupo fuerte en 48 h.</p>` : ''}
    ${k.recentPain.length ? `<p class="concl-line"><span class="dot no"></span>Molestias anotadas en las últimas 2 semanas: ${esc(k.recentPain.map((p) => `${dShort(p.date)} (${p.pain}/10${p.area ? ', ' + p.area : ''})`).join('; '))}.</p>` : ''}
    ${k.painInfo ? `<p class="concl-line"><span class="dot"></span>Antes de tus ${k.painInfo.n} molestias la carga 7/28 estaba en ${k.painInfo.acwrPain != null ? n1(k.painInfo.acwrPain) : '—'}, frente a ${k.painInfo.acwrFine != null ? n1(k.painInfo.acwrFine) : '—'} en ${k.painInfo.m} sesiones sin molestias${k.painInfo.areas.length ? ` (zonas: ${esc(k.painInfo.areas.join(', '))})` : ''}.</p>`
      : `<p class="foot">Al editar una sesión hecha puedes anotar molestias (0–10) y su zona. Con 2 o más, Sensei compara qué carga había antes de ellas y lo tiene en cuenta al planificar.${k.marked ? ` Llevas ${k.marked} sesiones con el dato anotado.` : ''}</p>`}
    <p class="foot">La relación 7/28 días es una referencia general de la literatura deportiva, no una regla: sirve para ver picos de carga, no para predecir una lesión concreta.</p></section>`;
  if (!coach) return riskHtml;
  const few = L.n < 10, shown = L.list.slice(0, few ? 6 : 12);
  const badge = (f) => f.kind === 'flag' || f.perSd ? (f.delta > 0 ? ['Te ayuda', 'ok'] : ['Te penaliza', 'no']) : (f.delta > 0 ? ['Más alto, mejor', 'ok'] : ['Más alto, peor', 'no']);
  return riskHtml + `<section class="block"><h2 class="sec">Qué mejora y qué empeora tu rendimiento <span class="coach-only">solo entrenador</span></h2>
    <p class="foot">Compara ${L.n} sesiones medidas de este deportista: rendimiento frente a su propio nivel previsto ese día (solo con datos anteriores), según sueño, VFC, pulso en reposo, disposición, carga de los días previos, descanso, doble sesión y partes del cuerpo trabajadas. «Indicio» con pocos datos puede ser casualidad; «Patrón» cuando se repite (15 sesiones o más con relación clara) o con el análisis conjunto, desde 20.</p>
    ${few && shown.length ? `<p class="concl-line"><span class="dot warn"></span>Con ${L.n} sesiones estas diferencias son muy inestables (una sola sesión mueve mucho la mediana): sirven para saber qué vigilar, no para planificar todavía.</p>` : ''}
    ${shown.length ? `<ul class="fx">${shown.map((f) => { const [bt, bc] = badge(f); return `<li><span class="fx-b ${bc}">${bt}</span><div><b>${esc(f.label)}</b><p>${esc(factorLine(f))}</p><small class="${f.conf === 'Patrón' ? 'ok' : ''}">${esc(f.conf)}${f.odd ? ', va al revés de lo esperable: puede ser casualidad o algo propio de este deportista; confírmalo antes de decidir con ello' : ''}</small></div></li>`; }).join('')}</ul>`
      : `<p class="muted">${L.n ? `Con ${L.n} sesiones medidas, ningún factor mueve todavía su rendimiento de forma apreciable.` : 'Aún no hay sesiones medidas (series de calidad, carreras o controles con datos del reloj).'}</p>`}
    ${L.learning.length ? `<p class="foot">Aún aprendiendo (pocos datos): ${esc(L.learning.slice(0, 8).join(', ').toLowerCase())}.</p>` : ''}</section>`;
}



// ── Progresión realista hasta el examen ──
// Tres fuentes, de más a menos fiable: (1) su tendencia medida en controles y series, (2) la tendencia de su nivel en los
// entrenos (1500 m a partir de sus series y esfuerzos), (3) una referencia orientativa de mejora en 6 semanas de entreno
// específico para alguien entrenado, ajustada a cuánto entrena esa cualidad. Se combinan y se da un rango:
// de «sin mejoras» (lo demostrado) a «progresión optimista». La cifra central es la esperada, no la demostrada.
const PRIOR = { endurance: { rel: -0.0025, label: '≈0,25 % de tiempo por semana' }, pull: { abs: 0.3, label: '≈0,3 repeticiones por semana' }, bench: { abs: 0.5, label: '≈0,5 repeticiones por semana' },
  rope: { rel: -0.005, label: '≈0,5 % de tiempo por semana' }, speed: { rel: -0.0015, label: '≈0,15 % de tiempo por semana' }, flex: { abs: 0.4, label: '≈0,4 cm por semana' } };
const EXPOSURE = { endurance: [/pista|series|1000|1500|300|400|600|800|espec[ií]fico|track/i, 2], pull: [/dominad|pull/i, 2], bench: [/banca|bench|press/i, 2], rope: [/cuerda|rope|trepa/i, 1], speed: [/velocidad|sprint|salidas|60 m|aceleraci/i, 1], flex: [/flexibil|movilidad|estiramiento|stretch|yoga/i, 3] };
function progression(a, D) {
  if (!D.m) return null;
  const exam = a.exam_date ?? D.m.exam, weeks = exam ? Math.max(0, days(D.now, exam) / 7) : 0, since = addDays(D.now, -28);
  const recent = [...D.sessions.filter((s) => s.status === 'completed' && s.date >= since).map((s) => `${s.name} ${(s.blocks ?? []).flatMap((b) => (b.exercises ?? []).map((x) => x.name)).join(' ')}`),
    ...D.acts.filter((x) => x.date >= since).map((x) => `${x.name} ${x.type} ${(x.sets ?? []).map((y) => y.exercise).join(' ')}`)];
  // Tendencia del 1500 a partir de los entrenos (nivel semanal en las últimas 12 semanas)
  let run = null;
  try { const effs = efforts(D.acts), K = learnK(effs.filter((e) => e.src !== 'serie'), 'run', D.now, 180, D.gm?.lt?.pace ? [{ sport: 'run', date: D.gm.lt.date || D.now, d: 3600 / D.gm.lt.pace * 1000, t: 3600 }] : []), RF = learnRepFactor(effs, 'run', K.k, D.now);
    const pts = []; for (let w = 12; w >= 0; w--) { const d = addDays(D.now, -7 * w), l = levelAt(effs, 'run', 1500, K.k, d, 42, RF.f); if (l) pts.push({ x: -w, y: l.eq }); }
    if (pts.length >= 6) { const mx = pts.reduce((x, p) => x + p.x, 0) / pts.length, my = pts.reduce((x, p) => x + p.y, 0) / pts.length, den = pts.reduce((x, p) => x + (p.x - mx) ** 2, 0); run = den ? { slope: pts.reduce((x, p) => x + (p.x - mx) * (p.y - my), 0) / den, n: pts.length } : null; } } catch (e) { run = null; }
  const grade = (t, v) => Math.max(0, Math.min(10, 5 + 5 * (v - t.min) / (t.max - t.min)));
  return Object.values(D.m.tests).filter((t) => t.est).map((t) => {
    const e = t.est, v = e.value, [re, target] = EXPOSURE[t.id] ?? [/$^/, 1];
    const perWeek = recent.filter((x) => re.test(x)).length / 4, expo = Math.min(1, perWeek / target);
    const pr = PRIOR[t.id] ?? {}, prior = (pr.abs ?? (pr.rel ?? 0) * v) * expo;
    let personal = Number.isFinite(e.slope) ? e.slope : null, src = personal != null ? (e.firm ? 'tendencia medida en controles' : 'tendencia de series (indicio)') : null;
    if (t.id === 'endurance' && run && Number.isFinite(run.slope) && personal == null) { personal = run.slope; src = `tendencia de su nivel en entrenos (${run.n} semanas)`; }
    // Si su tendencia va en contra (empeora), se respeta, pero no se extrapola entera: la mitad.
    const w = personal != null ? (e.firm ? 0.7 : 0.4) : 0, rate = personal != null ? w * personal + (1 - w) * prior : prior;
    const capRate = Math.sign(rate) * Math.min(Math.abs(rate), Math.abs(pr.abs ?? (pr.rel ?? 0) * v) * 2.5); // nunca más de 2,5 veces la referencia
    const exp = v + capRate * weeks * (personal != null && Math.sign(personal) !== Math.sign(pr.abs ?? pr.rel ?? 1) ? 0.5 : 1);
    const opt = v + Math.max(Math.abs(capRate), Math.abs(prior)) * Math.sign(pr.abs ?? pr.rel ?? 1) * weeks * 1.3;
    const fmtV = (x) => (t.id === 'endurance' ? `${Math.floor(x / 60)}:${(x % 60).toFixed(1).padStart(4, '0').replace('.', ',')}` : t.unit === 's' ? `${x.toFixed(2).replace('.', ',')} s` : `${Math.round(x * 10) / 10} ${t.unit}`.replace('.', ','));
    return { prueba: t.name, hoy: fmtV(v), nota_hoy: Math.round(grade(t, v) * 10) / 10, esperado: fmtV(exp), nota_esperada: Math.round(grade(t, exp) * 10) / 10,
      rango: `${fmtV(v)} (sin mejoras) a ${fmtV(opt)} (optimista)`, nota_rango: [Math.round(grade(t, v) * 10) / 10, Math.round(grade(t, opt) * 10) / 10],
      fuente: src ? `${src}, combinada con la referencia orientativa (${pr.label})` : `sin tendencia propia: referencia orientativa (${pr.label}) ajustada a lo que entrena esta cualidad`,
      entrenos_por_semana_de_esta_cualidad: Math.round(perWeek * 10) / 10 };
  });
}

// ── Análisis de Sensei con Claude: previsión razonada y evaluación del entrenamiento (beneficios y cumplimiento) ──
function reviewContext(a, D) {
  const c = planContext(a, D), since = addDays(D.now, -28), byG = new Map(D.acts.map((x) => [String(x.id), x]));
  c.progresion_realista_hasta_el_examen = progression(a, D);
  c.objetivo = { nombre: a.exam_name || goalOf(a).name, tipo: goalOf(a).name, fecha: a.exam_date ?? D.m?.exam ?? null, dias_restantes: (a.exam_date ?? D.m?.exam) ? days(D.now, a.exam_date ?? D.m.exam) : null,
    nota_media_prevista_por_sensei: D.m ? (() => { const ts = Object.values(D.m.tests ?? {}).filter((t) => t.est); return ts.length ? { hoy: Math.round(ts.reduce((x, t) => x + Math.min(10, t.now), 0) / ts.length * 10) / 10, al_examen: Math.round(ts.reduce((x, t) => x + Math.min(10, t.exam ?? t.now), 0) / ts.length * 10) / 10 } : null; })() : null,
    tiempo_previsto_por_sensei: D.end ? hms(D.end.totalProj ?? D.end.total) : null };
  const planTxt = (s) => (s.blocks ?? []).map((b) => `${b.rounds > 1 ? b.rounds + '× ' : ''}${b.title}: ${(b.exercises ?? []).map((x) => [x.name, x.dose, x.rest && `rec ${x.rest}`, x.result && `resultado ${x.result}`].filter(Boolean).join(' ')).join('; ')}`).join(' | ').slice(0, 700);
  const real = (g) => g && { min: Math.round(g.minutes ?? 0), km: g.distance > 0 ? Math.round(g.distance / 10) / 100 : null, ritmo_medio: g.distance > 0 && /run/.test(g.type ?? '') ? paceKm(g.minutes * 60 / g.distance * 1000) : null, fc_media: g.hr ?? null, carga: g.load ? Math.round(g.load) : null,
    vueltas_trabajo: (g.laps ?? []).filter((l) => !/WARMUP|RECOVERY|COOLDOWN|REST/i.test(l.intensity ?? '')).slice(0, 16).map((l) => `${Math.round(l.distance)} m en ${hms(l.seconds)}${l.hr ? ` a ${Math.round(l.hr)} ppm` : ''}`),
    series_reloj: (g.sets ?? []).slice(0, 24).map((x) => `${SET_NAMES[x.exercise] ?? x.exercise ?? 'serie'} ${x.reps ?? ''}${x.weightKg ? ` × ${x.weightKg} kg` : ''}`) };
  const linked = new Set(D.sessions.map((s) => String(s.garmin_id)).filter(Boolean));
  c.sesiones_ultimas_4_semanas = D.sessions.filter((s) => s.date >= since && s.date <= D.now).map((s) => ({ fecha: s.date, sesion: s.name, estado: s.status === 'completed' ? 'hecha' : 'planificada, sin actividad registrada', previsto: planTxt(s), notas: s.notes ?? null, esfuerzo_percibido: s.rpe ?? null, molestias: s.pain ?? null, real: real(s.garmin_id ? byG.get(String(s.garmin_id)) : null) }));
  c.actividades_sin_planificar = D.acts.filter((x) => x.date >= since && !linked.has(String(x.id)) && !/meditation|sauna|walking/i.test(x.type ?? '')).map((x) => ({ fecha: x.date, nombre: x.name, ...real(x) }));
  const T = D.twin, at = (d) => T?.series?.find((x) => x.date === d);
  c.beneficios_medidos = { forma_hace_28_dias: at(addDays(D.now, -28)) ? { fitness: Math.round(at(addDays(D.now, -28)).fit), fatiga: Math.round(at(addDays(D.now, -28)).fat) } : null,
    forma_hoy: T?.today ? { fitness: Math.round(T.today.fit), fatiga: Math.round(T.today.fat) } : null,
    eficiencia_aerobica: T?.phys?.eff?.trend ? { cambio_mensual_pct: Math.round((T.phys.eff.trend.b * 30) / T.phys.eff.trend.my * 1000) / 10, clara: Math.abs(T.phys.eff.trend.t) >= 2, carreras: T.phys.eff.n } : null,
    pulso_reposo: { ultimos_7: T?.phys?.rhr7 ?? null, media_60: T?.phys?.rhr60 ?? null }, vfc: { ultimos_7: T?.phys?.hrv7 ?? null, base_60: T?.phys?.hrv60 ?? null },
    vo2max_garmin: D.gm?.vo2 ? { ahora: D.gm.vo2.value, hace_3_meses: D.gm.vo2.before?.value ?? null } : null,
    rendimiento_sesiones_medidas: (() => { const p = D.learn?.perf ?? [], m = (xs) => { const v = xs.map((x) => x.score).sort((x, y) => x - y); return v.length ? Math.round((v[v.length >> 1] - 1) * 1000) / 10 : null; };
      return { ultimas_4_semanas_pct_sobre_su_nivel: m(p.filter((x) => x.date >= since)), cuatro_semanas_anteriores: m(p.filter((x) => x.date < since && x.date >= addDays(since, -28))) }; })(),
    controles_recientes: D.controls.filter((x) => x.date >= addDays(D.now, -90)).map((x) => ({ fecha: x.date, prueba: x.test_key ?? x.test_id, valor: x.value, estimado: !!x.estimated })) };
  return c;
}
function aiCard(a, D) {
  const R = D.ai, d = R?.data, P = d?.prevision, E = d?.evaluacion, when = R ? new Date(R.created_at) : null, old = !when || Date.now() - when > 20 * 3600e3;
  const btn = `<button class="btn ${R ? 'ghost-btn' : 'primary'}" data-act="aiReview" data-aid="${a.id}">${R ? 'Actualizar' : 'Generar análisis'}</button>`;
  if (!d) return `<section class="block ai-card"><div class="ai-h"><h2 class="sec">Análisis de Sensei</h2></div><p class="muted">Previsión razonada y evaluación de tus últimas 4 semanas: qué te han aportado y cómo has cumplido el plan.</p><div class="row c-act">${btn}</div></section>`;
  const pctC = E?.cumplimiento_pct, col = pctC >= 80 ? 'var(--go)' : pctC >= 50 ? 'var(--warn)' : 'var(--stop)';
  const conf = { alta: 'ok', media: 'warn', baja: 'no' }[P?.confianza] ?? '', arrow = { sube: '↗', igual: '→', baja: '↘' }, st = { cumplida: 'ok', parcial: 'warn', 'no hecha': 'no' };
  return `<section class="block ai-card">
    <div class="ai-h"><h2 class="sec">Análisis de Sensei</h2><small>${when.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}, ${when.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}</small></div>
    <div class="ai-hero">
      <div class="ai-pred"><span>Previsión</span><b>${esc(P?.nota_o_tiempo_central ?? '—')}</b><small>${esc(P?.rango ?? '')}</small>${P?.confianza ? `<em class="pill ${conf}">confianza ${esc(P.confianza)}</em>` : ''}</div>
      ${pctC != null ? `<div class="ai-ring">${ring(pctC / 100, col, Math.round(pctC) + '%', 'del plan')}</div>` : ''}
    </div>
    ${P?.resumen ? `<p class="ai-sum">${esc(P.resumen)}</p>` : ''}
    ${P?.pruebas?.length ? `<ul class="ai-tests">${P.pruebas.map((x) => `<li><details><summary><span class="t-n">${esc(x.prueba)}</span><span class="t-v">${esc(x.hoy)} <i>${arrow[x.tendencia] ?? '→'}</i> <b>${esc(x.al_objetivo)}</b></span></summary><p>${x.rango ? `<span class="muted">Rango ${esc(x.rango)}.</span> ` : ''}${esc(x.por_que ?? '')}</p></details></li>`).join('')}</ul>` : ''}
    ${E ? `${E.beneficios?.length || E.alertas?.length ? `<div class="ai-chips">${(E.beneficios ?? []).map((x) => `<span class="chip good">${esc(x)}</span>`).join('')}${(E.alertas ?? []).map((x) => `<span class="chip bad">${esc(x)}</span>`).join('')}</div>` : ''}
      ${E.siguiente_paso ? `<div class="ai-next"><span>Siguiente paso</span><p>${esc(E.siguiente_paso)}</p></div>` : ''}
      ${E.sesiones?.length ? `<details class="ai-sess"><summary>Cumplimiento sesión a sesión${E.resumen ? `<small>${esc(E.resumen)}</small>` : ''}</summary><ul>${E.sesiones.map((x) => `<li><i class="dotc ${st[x.estado] ?? ''}"></i><div><b>${esc(x.sesion)}</b><small>${dShort(x.fecha)}, ${esc(x.estado)}${x.comentario ? `: ${esc(x.comentario)}` : ''}</small></div></li>`).join('')}</ul></details>` : ''}` : ''}
    <div class="ai-foot"><small>Con Claude, datos de Sensei y Garmin${old ? '. Puede haber datos nuevos' : ''}.</small>${btn}</div></section>`;
}

// ── Previsión para pruebas a medida (sin el motor de AENA): último control y tendencia, comprobada ──
function spark(t, hist) {
  const pts = hist.filter((c) => Number.isFinite(Number(c.value))); if (pts.length < 2) return '';
  const xs = pts.map((c) => Date.parse(c.date)), ys = pts.map((c) => Math.min(10, nota(t, Number(c.value)) ?? 0));
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(5, ...ys), y1 = 10;
  const X = (x) => 4 + ((x - x0) / (x1 - x0 || 1)) * 232, Y = (y) => 52 - ((y - y0) / (y1 - y0 || 1)) * 46;
  return `<svg class="spark" viewBox="0 0 240 58" role="img" aria-label="Evolución de la nota"><line x1="4" x2="236" y1="${Y(10)}" y2="${Y(10)}" class="ten"/><polyline points="${pts.map((c, i) => `${X(xs[i])},${Y(ys[i])}`).join(' ')}"/>${pts.map((c, i) => `<circle cx="${X(xs[i])}" cy="${Y(ys[i])}" r="3.2" class="${c.estimated ? 'est' : ''}"><title>${dShort(c.date)}: ${fmtValue(t, Number(c.value))}</title></circle>`).join('')}</svg>`;
}
function previsionFor(a, D) {
  const { sm, controls, now } = D, h = headline(D);
  const cards = sm.rows.map(({ t, l }) => {
    if (!l) return `<div class="card pv"><div class="tc-top"><h3>${esc(t.name)}</h3><span class="pill">—</span></div><p class="muted">Sin controles todavía.</p></div>`;
    const bt = backtest(t, controls), st = slopeTxt(t, l.slope);
    return `<div class="card pv t-${tone(l.nota)}"><div class="tc-top"><h3>${esc(t.name)}</h3><span class="pill">${n1(Math.min(10, l.nota))}</span></div>
    <div class="pv-nums"><div><span>Ahora</span><b>${esc(fmtValue(t, l.value))}</b><small>${l.estimated ? 'estimado' : 'control'} del ${dShort(l.date)}</small></div><div><span>Al examen</span><b>${l.examNota != null ? n1(Math.min(10, l.examNota)) : '—'}</b><small>${st && l.examNota > l.nota + 0.05 ? 'con la mitad de tu tendencia' : 'sin mejora demostrada'}</small></div></div>
    ${spark(t, l.history)}<ul class="pv-why"><li><b>Tendencia:</b> ${st ?? 'hacen falta 2 controles separados 2 semanas'}.</li><li><b>Acierto:</b> ${bt.rows.length ? `error medio ${n1(bt.mae)} puntos en ${bt.rows.length} comprobaciones` : 'aún sin comprobar'}.</li></ul></div>`;
  }).join('');
  return `<section class="hero card"><div><p class="muted">Previsión al examen</p><b class="huge">${h?.exam != null ? n1(h.exam) : '—'}</b><p class="muted">nota media prevista, ahora ${h?.now != null ? n1(h.now) : '—'}</p></div></section><section class="pv-grid">${cards}</section>`;
}

// ── Previsión para pruebas de resistencia: sin controles, distancia a distancia desde el reloj ──
const SPORT_C = { swim: C_BLUE, bike: C_ORANGE, run: C_GREEN }, SPORT_I = { swim: 'wave', bike: 'bolt', run: 'run' };
function enduranceView(a, D, coach = true) {
  const E = D.end, G = E.goal, multi = G.legs.length > 1, left = a.exam_date ? days(D.now, a.exam_date) : null;
  // Tiempo de cada segmento el día de la prueba, con los ajustes de triatlón (aguas abiertas, bici sostenible, correr tras la bici).
  const adj = (l) => (l.proj == null ? null : !multi ? l.proj : l.sport === 'swim' ? l.proj * 1.05 : l.sport === 'bike' ? l.proj * (G.bikeK ?? 1) : l.proj * (G.offBike ?? 1));
  const segs = []; E.legs.forEach((l, i) => { segs.push({ k: l.sport, label: SPORT[l.sport], t: adj(l) }); if (multi && i < E.legs.length - 1) segs.push({ k: 'trans', label: `T${i + 1}`, t: (G.trans ?? 0) / 2 }); });
  const known = segs.every((x) => x.t != null), tot = known ? segs.reduce((x, y) => x + y.t, 0) : null;
  const split = known && multi ? `<div class="split">${segs.map((x) => `<i class="s-${x.k}" style="flex:${x.t}" title="${x.label}: ${hms(x.t)}"></i>`).join('')}</div><div class="split-lbl">${segs.map((x) => `<span class="s-${x.k}"><b>${x.label}</b>${hms(x.t)}</span>`).join('')}</div>` : '';
  const tg = a.targets ?? {}, goalT = (l) => (l.sport === 'swim' && Number.isFinite(tg.swim) ? tg.swim * l.D / 100 : l.sport === 'bike' && Number.isFinite(tg.bike) ? l.D / (tg.bike / 3.6) : l.sport === 'run' && Number.isFinite(tg.run) ? tg.run * l.D / 1000 : null);
  const goalBlock = (l, t) => { const g = goalT(l); if (g == null) return '';
    const diff = t != null ? t - g : null, pctOff = diff != null ? diff / g : null;
    return `<div class="goal-row"><div><span>Objetivo</span><b>${esc(paceTxt(l.sport, g, l.D))}</b><small>${hms(g)}</small></div><div><span>Ahora</span><b>${t != null ? esc(paceTxt(l.sport, t, l.D)) : '—'}</b><small>${t != null ? hms(t) : 'sin datos'}</small></div>
      <div><span>${diff == null ? 'Diferencia' : diff > 0 ? 'Te falta' : 'Margen'}</span><b class="${diff == null ? '' : diff > 0 ? 'warn' : 'ok'}">${diff == null ? '—' : hms(Math.abs(diff))}</b><small>${pctOff == null ? '' : `${n1(Math.abs(pctOff) * 100)} %`}</small></div></div>
      ${diff != null ? `<div class="goal-bar" title="Hoy frente al objetivo"><i style="width:${Math.max(4, Math.min(100, (g / t) * 100))}%;background:${SPORT_C[l.sport]}"></i></div>` : ''}`; };
  const legCard = (l) => {
    const t = adj(l), km = (l.D / 1000).toLocaleString('es-ES', { maximumFractionDigits: 3 });
    const body = !l.now ? `<p class="wg-empty">Sin ${l.sport === 'swim' ? 'nados' : l.sport === 'bike' ? 'salidas en bici' : 'carreras'} de al menos ${(l.D * 0.25 / 1000).toLocaleString('es-ES', { maximumFractionDigits: 1 })} km en 6 semanas. Registra una con el reloj y aparecerá aquí.</p>`
      : `<p class="wg-num" style="color:${SPORT_C[l.sport]}">${hms(t)}</p>${kv([['Ritmo previsto', esc(paceTxt(l.sport, t, l.D))], ['Hoy (fresco)', hms(l.now.eq)], ['Mejor esfuerzo', `${(l.now.from.d / 1000).toLocaleString('es-ES', { maximumFractionDigits: 2 })} km en ${hms(l.now.from.t)} (${dShort(l.now.from.date)})`], ['Volumen', `${l.weekKm.toLocaleString('es-ES', { maximumFractionDigits: 1 })} km/sem${l.target ? ` de ${l.target}` : ''}`], ['Más larga (6 sem)', `${(l.longest / 1000).toLocaleString('es-ES', { maximumFractionDigits: 1 })} km de ${km}`], coach ? ['Exponente de fatiga', `${l.k.k.toLocaleString('es-ES', { maximumFractionDigits: 3 })}${l.k.learned ? ' (aprendido)' : ' (general)'}`] : null])}
        ${l.target ? `<div class="vol"><i style="width:${Math.min(100, (l.weekKm / l.target) * 100)}%;background:${SPORT_C[l.sport]}"></i></div>` : ''}`;
    return widget(SPORT_I[l.sport], SPORT_C[l.sport], `${SPORT[l.sport]} · ${km} km`.replace(' · ', ' '), goalBlock(l, t) + body, { wide: true });
  };
  const gAll = E.legs.map(goalT), goalTot = gAll.every((x) => x != null) ? gAll.reduce((x, y) => x + y, 0) + (multi ? G.trans ?? 0 : 0) : null;
  const goalLine = goalTot != null ? `<section class="block goal-total"><div><span>Objetivo total</span><b>${hms(goalTot)}</b></div><div><span>Previsto hoy</span><b>${tot != null ? hms(tot) : '—'}</b></div><div><span>${tot == null ? 'Diferencia' : tot > goalTot ? 'Te falta' : 'Margen'}</span><b class="${tot == null ? '' : tot > goalTot ? 'warn' : 'ok'}">${tot != null ? hms(Math.abs(tot - goalTot)) : '—'}</b></div>${multi ? `<p class="foot">Incluye ${hms(G.trans ?? 0)} de transiciones.</p>` : ''}</section>` : '';
  return goalLine + `<section class="board"><div class="board-main"><span class="board-k">${esc(a.exam_name || G.name)}: tiempo previsto</span><b class="huge">${hms(tot ?? E.totalProj ?? E.total)}</b><span class="board-sub">${known ? (multi ? 'Natación, transiciones, bici y carrera, el día de la prueba' : 'el día de la prueba') : 'Faltan datos de algún segmento'}</span></div>${left != null ? `<div class="board-side"><b class="mid">${left}</b><span>días para el ${dShort(a.exam_date)}</span></div>` : ''}</section>
  ${split ? `<section class="block">${split}</section>` : ''}
  <div class="glance">${E.legs.map(legCard).join('')}</div>
  <!--more-->${coach ? `<section class="block"><h2 class="sec">Conclusiones <span class="coach-only">solo entrenador</span></h2>${E.conclusions.length ? E.conclusions.map((c) => `<p class="concl-line"><span class="dot ${c.level}"></span>${esc(c.text)}</p>`).join('') : '<p class="muted">Sin conclusiones todavía.</p>'}
    <div class="stats"><div><b class="mid">${E.checks.length}</b><span>previsiones comprobadas</span></div><div><b class="mid">${E.mae != null ? n1(E.mae * 100) + ' %' : '—'}</b><span>error medio</span></div></div>
    <details><summary>Cómo se calcula</summary><p class="muted">Sin controles: cada actividad del reloj es una medida. Para cada segmento se toma el mejor esfuerzo de las últimas 6 semanas (actividad entera, tramo o serie) y se lleva a la distancia de la prueba con el exponente de fatiga del deportista. Las series se corrigen con lo aprendido al compararlas con sus esfuerzos continuos. ${multi ? 'En triatlón se suma un 5 % en natación por aguas abiertas, un ritmo sostenible en bici, el coste de correr tras la bici y las transiciones.' : ''} Hacia la prueba solo cuenta la mitad de una mejora medida, como mucho un 3 % al mes.</p></details></section>` : ''}`;
}

// ── Calendario semanal (de uno o de todo el equipo) ──
async function viewCalendar() {
  const list = mode() === 'coach' ? athletes : athletes.filter((a) => a.user_id === me.id);
  return `<header class="top"><h1>Calendario</h1></header>` + (await calendarFor(list, true));
}
// Calendario con cuatro vistas: día, semana, mes y año. S.day es la fecha de referencia de la vista.
const CAL_VIEWS = [['dia', 'Día'], ['semana', 'Semana'], ['mes', 'Mes'], ['anio', 'Año']];
const monthStart = (d) => d.slice(0, 8) + '01';
const addMonths = (d, n) => { const t = new Date(d.slice(0, 8) + '01T12:00:00Z'); t.setUTCMonth(t.getUTCMonth() + n); return t.toISOString().slice(0, 10); };
const monthEnd = (d) => addDays(addMonths(d, 1), -1);
const wdOf = (d) => ((new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7) + 1; // 1 = lunes
const fmtDate = (d, o) => cap(new Date(d + 'T12:00:00').toLocaleDateString('es-ES', o).replace('.', ''));
async function calendarFor(list, canEdit) {
  const v = S.cal ?? 'semana', ref = S.day ?? S.week ?? todayISO(), now = todayISO(), many = list.length > 1;
  const from = v === 'dia' ? ref : v === 'semana' ? monday(ref) : v === 'mes' ? monday(monthStart(ref)) : ref.slice(0, 4) + '-01-01';
  const to = v === 'dia' ? ref : v === 'semana' ? addDays(from, 6) : v === 'mes' ? addDays(monday(monthEnd(ref)), 6) : ref.slice(0, 4) + '-12-31';
  const all = (await Promise.all(list.map(async (a) => (await db.sessions(a.id, from, to)).map((s) => ({ ...s, who: a }))))).flat();
  const on = (d) => all.filter((s) => s.date === d).sort((a, b) => (a.time ?? '').localeCompare(b.time ?? ''));
  const fixedOn = (d) => list.flatMap((a) => (a.routine ?? []).filter((r) => (r.days ?? []).includes(wdOf(d))).map((r) => ({ ...r, who: a }))).sort((x, y) => (x.start ?? '').localeCompare(y.start ?? ''));
  const sessBtn = (s) => `<button class="sess ${s.status}" data-act="viewSession" data-id="${s.id}" data-aid="${s.who.id}">${many ? `<span class="who">${esc(s.who.name)}</span>` : ''}<b>${esc(s.name)}</b><small>${s.time ? esc(s.time) + ', ' : ''}${s.status === 'completed' ? 'Hecha' : 'Planificada'}${s.garmin_id ? ', Garmin' : ''}${s.status === 'planned' && s.garmin_push === 'sent' ? ', en el reloj' : s.status === 'planned' && s.garmin_push === 'pending' ? ', enviando a Garmin' : ''}</small></button>`;
  const fixedDiv = (r) => `<div class="sess fixed" title="Actividad fija de su semana deportiva">${many ? `<span class="who">${esc(r.who.name)}</span>` : ''}<b>${esc(r.name)}</b><small>${r.start ? esc(r.start) + (r.end ? '–' + esc(r.end) : '') + ', ' : ''}Fija, ${esc(INTENS[r.intensity] ?? '')}</small></div>`;
  const addBtn = (d) => (canEdit ? `<button class="add" data-act="newSession" data-date="${d}" aria-label="Añadir sesión el ${dShort(d)}">${icon('plus')}</button>` : '');
  const dayCard = (d, label) => `<div class="day${d === now ? ' today' : ''}"><div class="day-h"><b>${label}</b>${addBtn(d)}</div>${fixedOn(d).map(fixedDiv).join('')}${on(d).map(sessBtn).join('')}${!on(d).length && !fixedOn(d).length ? '<span class="muted small">—</span>' : ''}</div>`;
  let title, body;
  if (v === 'dia') {
    title = fmtDate(ref, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    body = `<section class="week one">${dayCard(ref, fmtDate(ref, { weekday: 'long', day: 'numeric' }))}</section>`;
  } else if (v === 'semana') {
    title = `${dShort(from)} – ${dShort(to)}`;
    body = `<section class="week">${[...Array(7)].map((_, i) => { const d = addDays(from, i); return dayCard(d, fmtDate(d, { weekday: 'short', day: 'numeric' })); }).join('')}</section>`;
  } else if (v === 'mes') {
    title = fmtDate(ref, { month: 'long', year: 'numeric' });
    const n = days(from, to) + 1, m = ref.slice(0, 7);
    body = `<section class="month"><div class="mh">${['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((x) => `<span>${x}</span>`).join('')}</div><div class="mg">${[...Array(n)].map((_, i) => {
      const d = addDays(from, i), xs = on(d), fx = fixedOn(d), out = d.slice(0, 7) !== m;
      return `<div class="mc${out ? ' out' : ''}${d === now ? ' today' : ''}"><button class="mc-d" data-calday="${d}" aria-label="Ver el ${dLong(d)}">${Number(d.slice(8))}</button>
        ${xs.slice(0, 3).map((s) => `<button class="mchip ${s.status}" data-act="viewSession" data-id="${s.id}" data-aid="${s.who.id}" title="${esc(s.name)}">${many ? esc(s.who.name.split(' ')[0]) + ': ' : ''}${esc(s.name)}</button>`).join('')}
        ${fx.length && xs.length < 3 ? `<span class="mchip fixed">${esc(fx[0].name)}${fx.length > 1 ? ` +${fx.length - 1}` : ''}</span>` : ''}${xs.length > 3 ? `<button class="mmore" data-calday="${d}">+${xs.length - 3} más</button>` : ''}</div>`; }).join('')}</div></section>`;
  } else {
    const y = ref.slice(0, 4); title = y;
    const done = all.filter((s) => s.status === 'completed').length, plan = all.filter((s) => s.status === 'planned').length;
    body = `<p class="muted pad">${done} sesiones hechas y ${plan} planificadas en ${y}.</p><section class="year">${[...Array(12)].map((_, k) => {
      const ms = `${y}-${String(k + 1).padStart(2, '0')}-01`, me_ = monthEnd(ms), lead = wdOf(ms) - 1, nd = days(ms, me_) + 1;
      const cnt = all.filter((s) => s.date.slice(0, 7) === ms.slice(0, 7));
      return `<div class="ym"><button class="ym-h" data-calmonth="${ms}"><b>${fmtDate(ms, { month: 'long' })}</b><small>${cnt.filter((s) => s.status === 'completed').length} hechas${cnt.some((s) => s.status === 'planned') ? `, ${cnt.filter((s) => s.status === 'planned').length} plan.` : ''}</small></button>
        <div class="yg">${'<i></i>'.repeat(lead)}${[...Array(nd)].map((_, i) => { const d = addDays(ms, i), xs = on(d), c = xs.some((s) => s.status === 'completed') ? 'done' : xs.length ? 'plan' : fixedOn(d).length ? 'fix' : '';
          return `<button class="yd ${c}${d === now ? ' today' : ''}" data-calday="${d}" title="${dShort(d)}${xs.length ? ': ' + esc(xs.map((s) => s.name).join(', ')) : ''}">${i + 1}</button>`; }).join('')}</div></div>`; }).join('')}</section>
      <p class="tw-key pad"><span class="yk done"></span>Hecha <span class="yk plan"></span>Planificada <span class="yk fix"></span>Solo actividad fija</p>`;
  }
  return `<div class="calbar"><div class="seg tight cal-seg" role="tablist">${CAL_VIEWS.map(([k, l]) => `<button role="tab" data-calview="${k}" aria-selected="${v === k}">${l}</button>`).join('')}</div>
    <div class="weeknav"><button class="btn" data-calnav="-1" aria-label="Anterior">‹</button><b>${esc(title)}</b><button class="btn" data-calnav="1" aria-label="Siguiente">›</button>${ref !== now ? '<button class="btn" data-calnav="0">Hoy</button>' : ''}</div></div>${body}`;
}

// ── Controles ──
async function controlsFor(a) {
  const [tests, controls] = await Promise.all([db.tests(a.id), db.controls(a.id)]), byKey = Object.fromEntries(tests.map((t) => [t.key, t]));
  const rows = controls.slice().reverse().map((c) => { const t = byKey[c.test_key]; if (!t) return ''; const nn = nota(t, Number(c.value));
    return `<li><div><b>${esc(t.name)}</b><small>${dShort(c.date)}${c.estimated ? ', estimado' : ''}${c.notes ? ', ' + esc(c.notes) : ''}</small></div><div class="r"><b>${esc(fmtValue(t, Number(c.value)))}</b><span class="pill t-${tone(nn)}">${nn == null ? '—' : nn < 5 ? '<5' : n1(nn)}</span></div><button class="x" data-act="delControl" data-id="${c.id}" aria-label="Borrar control">×</button></li>`; }).join('');
  return `<div class="row pad"><button class="btn primary" data-act="newControl" data-aid="${a.id}">${icon('plus')} Registrar control</button></div><section class="card"><ul class="ctl">${rows || '<p class="muted">Aún no hay controles.</p>'}</ul></section>`;
}

// ── Pruebas y datos del deportista (solo entrenador) ──
async function testsFor(a) {
  const tests = await db.tests(a.id), G = goalOf(a);
  const danger = '', _oldDanger = a.user_id === me.id ? '' : `<section class="card danger-zone"><h2>Eliminar deportista</h2><p class="muted">Borra su ficha y todo lo suyo: controles, sesiones, datos de Garmin y Strava. No se puede deshacer.</p><div class="row c-act"><button class="btn danger-t" data-act="delAthlete" data-aid="${a.id}" data-account="0">Eliminar ficha</button>${a.user_id ? `<button class="btn danger" data-act="delAthlete" data-aid="${a.id}" data-account="1">Eliminar ficha y cuenta</button>` : ''}</div>${a.user_id ? '<p class="foot">«Ficha y cuenta» también borra su acceso: si vuelve a entrar, tendrá que pedir permiso de nuevo.</p>' : ''}</section>`;
  const top = `<section class="card form"><label class="check"><input type="checkbox" id="f-lonly" ${a.learning_only ? 'checked' : ''}> Solo aprendizaje: Sensei aprende de sus datos pero no le propone planificación (sí se pueden enviar a su Garmin las sesiones que se elijan)</label><h2>Objetivo</h2><label>Tipo<select id="f-goal">${goalOptions(a.goal ?? 'aena_h')}</select></label><label>Nombre de la prueba<input id="f-exam" value="${esc(a.exam_name ?? '')}"></label><label>Fecha del examen<input type="date" id="f-date" value="${esc(a.exam_date ?? '')}"></label><label class="check"><input type="checkbox" id="f-conf" ${a.exam_date_confirmed ? 'checked' : ''}> Fecha confirmada</label>
   <h2>Deportista</h2><div class="grid3"><label>Nivel<select id="f-level"><option value="">—</option>${Object.entries(LEVELS).map(([k, [t]]) => `<option value="${k}" ${a.level === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label><label>Sexo<select id="f-sex"><option value="">—</option><option value="hombre" ${a.sex === 'hombre' ? 'selected' : ''}>Hombre</option><option value="mujer" ${a.sex === 'mujer' ? 'selected' : ''}>Mujer</option></select></label><label>Año de nacimiento<input id="f-born" type="number" value="${a.birth_year ?? ''}"></label>
   <label>Altura (cm)<input id="f-h" type="number" value="${a.height_cm ?? ''}"></label><label>Peso (kg)<input id="f-w" type="number" step="0.1" value="${a.weight_kg ?? ''}"></label></div><label>Días de entreno (los demás, descanso)${dayPicker('f-day', a.training_days)}</label>
   <h2>Semana deportiva</h2><p class="muted">Actividades fijas que ya hace cada semana. Se tienen en cuenta al planificar.</p>${routineEditor(a.routine)}
   <button class="btn primary" data-act="saveAthlete" data-aid="${a.id}">Guardar</button></section>`;
  const tg = a.targets ?? {}, ms = (x) => (Number.isFinite(x) ? `${Math.floor(x / 60)}:${String(Math.round(x % 60)).padStart(2, '0')}` : '');
  const tgField = { swim: ['Natación: ritmo por 100 m', 'p. ej. 2:00', ms(tg.swim)], bike: ['Bici: velocidad media (km/h)', 'p. ej. 30', Number.isFinite(tg.bike) ? String(tg.bike).replace('.', ',') : ''], run: ['Carrera: ritmo por km', 'p. ej. 6:00', ms(tg.run)] };
  const tgCard = G.kind === 'endurance' ? `<section class="card form"><h2>Objetivos por segmento</h2><p class="muted">A dónde quieres llegar. En Previsión verás cada segmento comparado con dónde estás hoy y el tiempo total objetivo.</p>
    <div class="grid3">${[...new Set(G.legs.map(([sp]) => sp))].map((sp) => `<label>${tgField[sp][0]}<input id="tg-${sp}" inputmode="decimal" placeholder="${tgField[sp][1]}" value="${esc(tgField[sp][2])}"></label>`).join('')}</div>
    <button class="btn primary" data-act="saveTargets" data-aid="${a.id}">Guardar objetivos</button></section>` : '';
  if (G.kind === 'endurance') return top + tgCard + danger + `<section class="card"><p class="muted">${esc(G.name)}: ${G.legs.map(([sp, d]) => `${SPORT[sp].toLowerCase()} ${(d / 1000).toLocaleString('es-ES', { maximumFractionDigits: 3 })} km`).join(', ')}. Sin controles: la previsión sale de sus actividades del reloj.</p></section>`;
  return top + `<h2 class="sec">Pruebas y baremo</h2><p class="muted pad">La nota es lineal: la marca del 5 y la del 10. Para el 1500, en segundos (4:37 = 277).</p>
  <section class="list">${tests.map((t) => `<div class="card form test" data-tid="${t.id}"><div class="row"><input class="t-name" value="${esc(t.name)}" aria-label="Nombre"><button class="x" data-act="delTest" data-id="${t.id}" aria-label="Borrar prueba">×</button></div>
   <div class="grid3"><label>Unidad<select class="t-unit">${['reps', 's', 'cm', 'min:s', 'm', 'kg'].map((u) => `<option ${u === t.unit ? 'selected' : ''}>${u}</option>`).join('')}</select></label><label>Marca del 5<input class="t-5" inputmode="decimal" value="${t.at5}"></label><label>Marca del 10<input class="t-10" inputmode="decimal" value="${t.at10}"></label></div><label>Objetivo propio (vacío = el 10)<input class="t-goal" placeholder="${t.unit === 'min:s' ? 'p. ej. 5:00' : 'p. ej. ' + t.at10}" value="${Number.isFinite(a.targets?.[t.key]) ? esc(fmtValue(t, a.targets[t.key]).replace(/ (reps|cm|s|kg|m)$/, '')) : ''}"></label>
   <label>Protocolo<input class="t-proto" value="${esc(t.protocol ?? '')}"></label></div>`).join('')}</section>
  <div class="row pad"><button class="btn" data-act="addTest" data-aid="${a.id}">${icon('plus')} Añadir prueba</button><button class="btn primary" data-act="saveTests" data-aid="${a.id}">Guardar pruebas</button></div>` + danger;
}

// ── Perfil ──
function viewProfile() {
  const self = athletes.find((a) => a.user_id === me.id);
  // Strava y Garmin son del perfil de deportista: en vista de entrenador no se muestran.
  const conn = !self || mode() !== 'athlete' ? '' : `<h2 class="sec">Conexiones</h2>
  <section class="card conn" id="conn-strava"><div class="c-top"><span class="c-logo strava">S</span><div class="grow"><b>Strava</b><p class="muted" id="strava-st">Comprobando…</p></div></div><div class="row c-act" id="strava-act"></div>
   <p class="foot">Tus actividades de Strava solo las ves tú; tu entrenador no (lo exige Strava). Se emparejan con las de Garmin por la hora de inicio.</p></section>
  <section class="card conn" id="conn-garmin"><div class="c-top"><span class="c-logo garmin">G</span><div class="grow"><b>Garmin Connect</b><p class="muted" id="garmin-st">Comprobando…</p></div></div><div id="garmin-act"></div>
   <p class="foot">Tus datos de Garmin (actividades, sueño, VFC) los ves tú y tu entrenador. Se descargan cada hora en la nube.</p></section>`;
  const ios = /iPhone|iPad/.test(navigator.userAgent), standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  return `<header class="top"><h1>Perfil</h1>${modeSwitch()}</header><section class="card"><div class="row c-act name-row"><p class="grow"><b id="my-name">${esc(me.name)}</b></p><button class="btn" data-act="renameMe">Cambiar nombre</button></div><p class="muted">${esc(me.email)}, ${me.role === 'admin' ? (mode() === 'coach' ? 'Entrenador (admin), vista de entrenador' : 'Vista de deportista: tu entreno, tu Strava y tu Garmin') : 'Deportista'}</p></section>
  ${me.role === 'admin' && mode() === 'coach' ? `<h2 class="sec">Deportistas</h2><section class="card"><ul class="ctl users">${athletes.filter((a) => a.user_id !== me.id).map((a) => `<li><button class="user-row" data-act="openUser" data-aid="${a.id}"><div><b>${esc(a.name)}</b><small>${esc([GOALS[a.goal]?.name, a.user_id ? 'con cuenta' : 'sin cuenta'].filter(Boolean).join(', '))}</small></div><span aria-hidden="true">›</span></button></li>`).join('') || '<p class="muted">Aún no hay deportistas.</p>'}</ul></section>` : ''}
  ${me.role === 'admin' && mode() === 'coach' && self ? '<section class="card"><p class="muted">Para conectar tu Strava y tu Garmin, cambia a <b>Deportista</b> (arriba): se enlazan solo a tu ficha de deportista.</p></section>' : ''}
  ${mode() === 'athlete' ? `<section class="card row c-act"><div class="grow"><b>Tus datos</b><p class="muted">${esc([GOALS[me.profile?.goal]?.name, LEVELS[me.profile?.level]?.[0], me.profile?.height_cm ? me.profile.height_cm + ' cm' : null, me.profile?.weight_kg ? me.profile.weight_kg + ' kg' : null, me.profile?.training_days?.length ? 'entrena ' + daysTxt(me.profile.training_days) : null].filter(Boolean).join(', ') || 'Sin rellenar')}</p>${me.profile?.routine?.length ? `<p class="muted">Semana deportiva: ${esc(routineTxt(me.profile.routine))}</p>` : ''}</div><button class="btn" data-act="editData">Editar</button></section>` : ''}
  ${conn}
  ${standalone ? '' : `<section class="card"><h2>Instálala en tu iPhone</h2><ol class="steps"><li>Abre esta página en <b>Safari</b>.</li><li>Pulsa <b>Compartir</b> (el cuadrado con la flecha).</li><li>Elige <b>Añadir a pantalla de inicio</b> y pulsa <b>Añadir</b>.</li></ol>${ios ? '' : '<p class="muted">En Android: menú ⋮ → Instalar aplicación.</p>'}</section>`}
  ${db.mode === 'demo' ? `<section class="card"><p><b>Modo de prueba</b>: sin nube configurada. Los datos solo están en este navegador.</p><button class="btn" data-act="resetDemo">Volver a los datos de ejemplo</button></section>` : ''}
  <div class="row pad"><button class="btn" data-act="signOut">Cerrar sesión</button></div>`;
}


// ── Perfil de usuario de un deportista (solo entrenador): nombre, cuenta y eliminar. Strava y Garmin solo los enlaza el propio deportista. ──
async function viewUser(aid) {
  const a = athletes.find((x) => x.id === aid); if (!a) { S.uid = null; return viewProfile(); }
  const acc = await db.accountOf(a.user_id).catch(() => null);
  const st = { approved: 'Acceso aprobado', pending: 'Pendiente de aprobar', rejected: 'Acceso rechazado' }[acc?.status] ?? null;
  return `<header class="top"><button class="icon-btn" data-act="closeUser" aria-label="Volver">${icon('back')}</button><h1>${esc(a.name)}</h1></header>
  <section class="card"><div class="row c-act name-row"><p class="grow"><b>${esc(a.name)}</b></p><button class="btn" data-act="renameUser" data-aid="${a.id}">Cambiar nombre</button></div>
   <p class="muted">${acc ? `${esc(acc.email)}${st ? ', ' + st.toLowerCase() : ''}` : 'Sin cuenta en la app: solo existe su ficha de deportista.'}</p></section>
  <section class="card"><p class="muted">Sus datos personales, su semana deportiva y sus conexiones con Strava y Garmin los gestiona ${esc(a.name.split(' ')[0])} desde su propio Perfil. Strava y Garmin solo se pueden enlazar desde su cuenta.</p>
   <div class="row c-act"><button class="btn" data-act="openAthleteFromUser" data-aid="${a.id}">Ver su ficha de entreno</button></div></section>
  <section class="card danger-zone"><h2>Eliminar</h2><p class="muted">Borra su ficha y todo lo suyo: controles, sesiones, datos de Garmin y Strava. No se puede deshacer.</p>
   <div class="row c-act"><button class="btn danger-t" data-act="delAthlete" data-aid="${a.id}" data-account="0">Eliminar ficha</button>${a.user_id ? `<button class="btn danger" data-act="delAthlete" data-aid="${a.id}" data-account="1">Eliminar ficha y cuenta</button>` : ''}</div>
   ${a.user_id ? '<p class="foot">«Ficha y cuenta» también borra su acceso: si vuelve a entrar, tendrá que pedir permiso de nuevo.</p>' : ''}</section>`;
}




// Combinaciones y orden de entrenamientos (qué escenario le sienta mejor)
function seqView(T) {
  const Q = T?.seq; if (!Q) return '';
  const row = (g) => `<li><span class="fx-b ${g.delta >= 0 ? 'ok' : 'no'}">${g.delta >= 0 ? '+' : '−'}${n1(Math.abs(g.delta), 1)} %</span><div><b>${esc(g.label)}</b><p>${g.n} sesiones frente a ${g.nBase} de ${esc(g.target)} en total.</p><small class="${g.conf === 'Patrón' ? 'ok' : ''}">${esc(g.conf)}</small></div></li>`;
  const best = Q.perf.filter((g) => g.delta > 0).slice(0, 6), worst = Q.perf.filter((g) => g.delta < 0).slice(-6).reverse();
  return `<section class="block"><h2 class="sec">Combinaciones y orden de entrenamientos <span class="coach-only">solo entrenador</span></h2>
   <p class="foot">Compara cada sesión medida según lo que hizo antes (el día anterior, dos días antes y antes ese mismo día) con todas sus sesiones del mismo tipo. Así se ve, por ejemplo, si rinde mejor corriendo tras nadar que al revés, o qué le hace una doble sesión. Mínimo 3 sesiones por escenario; «Patrón» desde 8.</p>
   ${Q.perf.length ? `<h3 class="sub">Lo que mejor le sienta</h3>${best.length ? `<ul class="fx">${best.map(row).join('')}</ul>` : '<p class="muted">Ningún escenario mejora su rendimiento de forma medible todavía.</p>'}
     <h3 class="sub">Lo que peor le sienta</h3>${worst.length ? `<ul class="fx">${worst.map(row).join('')}</ul>` : '<p class="muted">Ningún escenario lo empeora de forma medible todavía.</p>'}`
     : '<p class="muted">Aún no hay escenarios distintos con al menos 3 sesiones medidas cada uno.</p>'}
   ${Q.recovery.length ? `<h3 class="sub">Cómo se recupera según lo que hace en el día</h3><table class="bt st"><thead><tr><th>Día de entreno</th><th>VFC a la mañana siguiente</th><th>Días</th></tr></thead><tbody>${Q.recovery.map((r) => `<tr><td><b>${esc(cap(r.combo))}</b>${r.double ? '<small>doble sesión</small>' : ''}</td><td class="${r.hrv < -0.05 ? 'warn-t' : ''}">${pct(r.hrv)}</td><td>${r.n}</td></tr>`).join('')}</tbody></table><p class="foot">Frente a su VFC media de los 7 días anteriores. Una caída fuerte indica que esa combinación le cuesta más recuperar.</p>` : ''}</section>`;
}


// ── Escenarios: orden y combinación de entrenamientos (solo entrenador) ──
function scenarioView(D) {
  const S2 = D.scen; if (!S2) return '';
  const targets = [...new Set(S2.cells.map((c) => c.target))];
  const row = (c) => `<li><span class="fx-b ${c.delta >= 0 ? 'ok' : 'no'}">${c.delta >= 0 ? '+' : '−'}${n1(Math.abs(c.delta), 1)} %</span><div><b>${esc(cap(c.target))} ${c.kind === 'ayer' ? 'después de' : c.kind === 'mismo día' ? 'el mismo día tras' : 'tras'} ${esc(c.ctx)}${c.kind === 'ayer' ? ' el día anterior' : c.kind === 'dos días' ? ' (dos días antes → ayer)' : ''}</b><small class="${c.conf === 'Patrón' ? 'ok' : ''}">${c.n} sesiones, ${c.conf.toLowerCase()}</small></div></li>`;
  const blocks = targets.map((t) => { const cs = S2.cells.filter((c) => c.target === t && c.n >= 2); if (!cs.length) return '';
    const best = [...cs].sort((x, y) => y.delta - x.delta).slice(0, 3), worst = [...cs].sort((x, y) => x.delta - y.delta).filter((c) => c.delta < 0 && !best.includes(c)).slice(0, 3);
    return `<h3 class="sub">${esc(cap(t))}: qué le hace rendir mejor y peor</h3><ul class="fx">${[...best, ...worst].map(row).join('')}</ul>`; }).join('');
  return `<section class="block"><h2 class="sec">Escenarios: orden y combinación de entrenamientos <span class="coach-only">solo entrenador</span></h2>
    <p class="foot">Para cada sesión medida se mira qué hizo el día anterior, los dos días anteriores y antes ese mismo día (doble sesión), y se compara su rendimiento con su nivel habitual en ese tipo de sesión. Así se ve, por ejemplo, si corre mejor tras nadar o tras descansar.</p>
    ${blocks || '<p class="muted">Aún no hay sesiones medidas suficientes para comparar escenarios.</p>'}
    ${S2.recovery.length ? `<h3 class="sub">Cómo queda al día siguiente según lo que entrena en el día</h3><table class="bt st"><thead><tr><th>Día de</th><th>VFC a la mañana siguiente</th><th>Días</th></tr></thead><tbody>${S2.recovery.map((r) => `<tr><td><b>${esc(cap(r.combo))}</b>${r.double ? '<small>doble sesión</small>' : ''}</td><td>${pct(r.hrv)}</td><td>${r.n}</td></tr>`).join('')}</tbody></table>
      <p class="foot">Frente a su media de VFC de los 7 días anteriores. Cuanto más baja, más le cuesta recuperarse de esa combinación.</p>` : ''}
    <p class="foot">Con menos de 3 sesiones por escenario es solo una pista; desde 6, un patrón. Lo que salga como patrón se usa al proponer entrenamientos.</p></section>`;
}


// ── Previsión del objetivo para el estudio: tiempo previsto, cómo ha ido cambiando y en qué se apoya ──
function studyForecast(a, D) {
  const E = D.end, now = D.now;
  if (!E) return D.m ? conoceView(a, D, true) : `<section class="block"><h2 class="sec">Previsión del objetivo</h2><p class="muted">«${esc(a.exam_name || goalOf(a).name)}» se mide con pruebas y controles, no con tiempos de carrera: sin controles registrados no hay previsión. Si su objetivo es una carrera o un triatlón, cambia el tipo en su ficha (Objetivo) y la previsión saldrá de sus actividades.</p></section>`;
  const G = E.goal, multi = G.legs.length > 1;
  const adj = (sp, v) => (v == null ? null : !multi ? v : sp === 'swim' ? v * 1.05 : sp === 'bike' ? v * (G.bikeK ?? 1) : v * (G.offBike ?? 1));
  // Evolución: lo que se habría previsto cada semana con los datos que había entonces (sin mirar el futuro).
  const weeks = [...new Set(E.legs.flatMap((l) => l.series.map((x) => x.date)))].sort();
  const evo = weeks.map((d) => { const parts = E.legs.map((l) => adj(l.sport, l.series.find((x) => x.date === d)?.eq ?? null)); return parts.every((v) => v != null) ? { x: d, y: (parts.reduce((s2, v) => s2 + v, 0) + (multi ? G.trans ?? 0 : 0)) / 60 } : null; }).filter(Boolean);
  const legRows = E.legs.map((l) => { const t = adj(l.sport, l.proj ?? l.now?.eq ?? null), cover = l.longest > 0 ? l.longest / l.D : 0;
    return `<tr><td><b>${esc(SPORT[l.sport])} ${n1(l.D / 1000, l.D < 10000 ? 1 : 0)} km</b></td><td>${t != null ? hms(t) : '—'}</td><td>${t != null ? esc(paceTxt(l.sport, t, l.D)) : '—'}</td><td>${l.longest > 0 ? `${n1(l.longest / 1000, 1)} km (${Math.round(cover * 100)} %)` : '—'}</td><td>${cover >= 0.7 ? 'buena' : cover >= 0.35 ? 'media' : 'baja'}</td></tr>`; }).join('');
  const lowCover = E.legs.some((l) => !(l.longest / l.D >= 0.35));
  const tot = E.totalProj ?? E.total;
  return `<section class="block"><h2 class="sec">Previsión del objetivo</h2>
    <div class="stats"><div><b class="mid">${tot != null ? hms(tot) : '—'}</b><span>tiempo previsto en ${esc(a.exam_name || G.name)}${a.exam_date ? ` (${dShort(a.exam_date)})` : ''}</span></div>
      ${E.total != null && E.totalProj != null && Math.abs(E.totalProj - E.total) > 30 ? `<div><b class="mid">${hms(E.total)}</b><span>si fuera hoy</span></div>` : ''}
      <div><b class="mid">${E.checks.length ? `${n1(E.mae * 100)} %` : '—'}</b><span>error medio de sus previsiones pasadas (${E.checks.length})</span></div></div>
    <table class="bt st"><thead><tr><th>Segmento</th><th>Tiempo</th><th>Ritmo</th><th>Lo más largo en 6 semanas</th><th>Fiabilidad</th></tr></thead><tbody>${legRows}${multi ? `<tr><td><b>Transiciones</b></td><td>${hms(G.trans ?? 0)}</td><td colspan="3"></td></tr>` : ''}</tbody></table>
    <h3 class="sub">Cómo ha cambiado la previsión (horas)</h3>${lineSvg([evo], { cls: ['l1'], h: 130 })}
    <p class="foot">Cada punto es la previsión que se habría hecho esa semana con los datos que había entonces; se recalcula con cada entreno nuevo. Solo se proyecta la mitad de una mejora medida, con tope del 3 % al mes.${lowCover ? ' En algún segmento sus entrenos son mucho más cortos que la prueba: la previsión estira esfuerzos cortos y es poco fiable hasta que haga tiradas más largas.' : ''}</p></section>`;
}

// ── Deportista del estudio: solo lo que aprende el algoritmo (sin planificación, calendario ni controles) ──
const medianOf = (xs) => { const v = xs.filter(Number.isFinite).sort((p, q) => p - q); return v.length ? (v.length % 2 ? v[v.length >> 1] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2) : null; };
function lineSvg(series, { h = 150, cls = ['l1', 'l2', 'l3'], marks = [], zero = false, labels = [] } = {}) {
  const all = series.flat().filter((p) => Number.isFinite(p.y)); if (all.length < 2) return '<p class="muted">Aún no hay datos suficientes.</p>';
  const W = 640, P = 28, xs = all.map((p) => Date.parse(p.x + 'T12:00:00Z')), x0 = Math.min(...xs), x1 = Math.max(...xs), ys = all.map((p) => p.y);
  let y0 = Math.min(...ys, zero ? 0 : Infinity), y1 = Math.max(...ys, zero ? 0 : -Infinity); if (y0 === y1) { y0 -= 1; y1 += 1; } const pad = (y1 - y0) * 0.08; y0 -= pad; y1 += pad;
  const X = (d) => P + ((Date.parse(d + 'T12:00:00Z') - x0) / (x1 - x0 || 1)) * (W - 2 * P), Y = (v) => 8 + (1 - (v - y0) / (y1 - y0)) * (h - 26);
  const path = (pts) => pts.filter((p) => Number.isFinite(p.y)).map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join('');
  const fmtY = (v) => Math.abs(y1 - y0) < 10 ? n1(v) : Math.round(v);
  return `<svg class="sv" viewBox="0 0 ${W} ${h}" role="img">${zero && y0 < 0 && y1 > 0 ? `<line class="sv-zero" x1="${P}" x2="${W - P}" y1="${Y(0)}" y2="${Y(0)}"/>` : ''}
    ${series.map((pts, i) => `<path class="sv-${cls[i]}" d="${path(pts)}"/>`).join('')}
    ${marks.map((m) => `<g><circle class="sv-mark" cx="${X(m.x)}" cy="${Y(m.y)}" r="4"/>${m.t ? `<text class="sv-t" x="${X(m.x)}" y="${Y(m.y) - 8}" text-anchor="middle">${esc(m.t)}</text>` : ''}</g>`).join('')}
    <text class="sv-t" x="${P}" y="${h - 4}">${dShort(new Date(x0).toISOString().slice(0, 10))}</text><text class="sv-t" x="${W - P}" y="${h - 4}" text-anchor="end">${dShort(new Date(x1).toISOString().slice(0, 10))}</text>
    <text class="sv-t" x="2" y="14">${fmtY(y1)}</text><text class="sv-t" x="2" y="${h - 18}">${fmtY(y0)}</text></svg>${labels.length ? `<p class="tw-key">${labels.map((l, i) => `<span class="k-${cls[i]}"></span>${esc(l)}`).join(' ')}</p>` : ''}`;
}
function barsSvg(items, { h = 120, fmt = (v) => n1(v) } = {}) {
  if (!items.length) return '<p class="muted">Aún no hay datos.</p>';
  const W = 640, P = 4, max = Math.max(...items.map((i) => Math.abs(i.v ?? 0)), 1e-9), bw = (W - 2 * P) / items.length;
  return `<svg class="sv" viewBox="0 0 ${W} ${h + 30}" role="img">${items.map((it, i) => { const v = it.v ?? 0, bh = Math.abs(v) / max * (h - 18);
    return `<g><rect class="sv-bar ${it.cls ?? ''}" x="${(P + i * bw + bw * 0.15).toFixed(1)}" width="${(bw * 0.7).toFixed(1)}" y="${(h - bh).toFixed(1)}" height="${Math.max(1, bh).toFixed(1)}"><title>${esc(it.l)}: ${esc(it.v == null ? '—' : fmt(it.v))}${it.n != null ? ` (${it.n})` : ''}</title></rect>
      <text class="sv-t" x="${(P + i * bw + bw / 2).toFixed(1)}" y="${h + 14}" text-anchor="middle">${esc(it.l)}</text>${it.v != null && items.length <= 12 ? `<text class="sv-t" x="${(P + i * bw + bw / 2).toFixed(1)}" y="${(h - bh - 4).toFixed(1)}" text-anchor="middle">${esc(fmt(it.v))}</text>` : ''}${it.n != null && items.length <= 12 ? `<text class="sv-t dim" x="${(P + i * bw + bw / 2).toFixed(1)}" y="${h + 27}" text-anchor="middle">n=${it.n}</text>` : ''}</g>`; }).join('')}</svg>`;
}
async function studyView(a) {
  const D = await athleteData(a), now = D.now, acts = D.acts, perf = D.learn?.perf ?? [], T = D.twin, GM = D.gm ?? {};
  const head = `<header class="top"><button class="icon-btn" data-nav="home" aria-label="Volver al equipo">${icon('back')}</button><div class="grow"><h1>${esc(a.name)}</h1><small class="muted">Estudio, ${esc(a.exam_name || goalOf(a).name)}${a.exam_date ? `, ${dShort(a.exam_date)} (${days(now, a.exam_date)} días)` : ''}</small></div></header>`;
  if (!acts.length) return head + `<section class="block"><p class="muted">Aún no hay datos de su Garmin. En cuanto se enlace y termine la primera sincronización, aquí aparecerá lo que aprende el algoritmo.</p></section>`;
  const first = acts[0].date, wellDays = D.well.length;
  const cover = `<section class="block"><div class="stats"><div><b class="mid">${acts.length}</b><span>actividades desde ${dShort(first)} ${first.slice(0, 4)}</span></div><div><b class="mid">${wellDays}</b><span>días de sueño, VFC y pulso</span></div><div><b class="mid">${perf.length}</b><span>sesiones medidas para aprender</span></div><div><b class="mid">${T?.banister?.validated ? 'Sí' : 'Aún no'}</b><span>modelo de forma validado</span></div></div></section>`;
  // Picos de forma y si coinciden con sus mejores rendimientos
  const H = formHistory(acts, D.well, a.sex === 'mujer', T?.banister?.t1 ?? 42, T?.banister?.t2 ?? 7), last = H.series.filter((x) => days(x.date, now) <= 540);
  const pmap = new Map(H.series.map((x) => [x.date, x]));
  const withForm = perf.map((p) => ({ ...p, f: pmap.get(addDays(p.date, -1)) })).filter((p) => p.f && p.f.fit > 0), q = [...withForm].sort((x, y) => y.score - x.score), topN = Math.max(1, Math.round(q.length / 4));
  const bestForm = medianOf(q.slice(0, topN).map((p) => p.f.form / p.f.fit)), restForm = medianOf(q.slice(topN).map((p) => p.f.form / p.f.fit));
  const peaksHtml = H.peaks.slice(-6).reverse().map((pk) => { const near = perf.filter((p) => Math.abs(days(pk.date, p.date)) <= 14), best = near.sort((x, y) => y.score - x.score)[0];
    return `<li><span>${dShort(pk.date)} ${pk.date.slice(0, 4)}</span><b>fitness ${Math.round(pk.fit)}</b><em>${best ? `mejor sesión cerca: ${pct(best.score - 1, 1)} sobre su nivel (${dShort(best.date)})` : 'sin sesiones medidas cerca'}</em></li>`; }).join('');
  const forma = `<section class="block"><h2 class="sec">Picos de forma</h2>${lineSvg([last.map((x) => ({ x: x.date, y: x.fit })), last.map((x) => ({ x: x.date, y: x.fat })), last.map((x) => ({ x: x.date, y: x.form }))], { h: 180, zero: true, marks: H.peaks.filter((p) => days(p.date, now) <= 540).map((p) => ({ x: p.date, y: p.fit, t: '▲' })), labels: ['Fitness', 'Fatiga', 'Forma'] })}
    ${peaksHtml ? `<ul class="tw-rec">${peaksHtml}</ul>` : '<p class="muted">Aún sin picos claros.</p>'}
    ${withForm.length >= 8 ? `<p class="concl-line"><span class="dot good"></span>Sus mejores sesiones (el 25 % mejor) llegan con una forma de ${pct(bestForm ?? NaN)} del fitness, frente a ${pct(restForm ?? NaN)} en el resto (${withForm.length} sesiones). ${bestForm > restForm ? 'Rinde mejor fresco: conviene descargar antes de las pruebas.' : 'Rinde bien incluso con fatiga acumulada.'}</p>` : `<p class="foot">Con ${withForm.length} sesiones medidas aún no se puede saber con qué nivel de frescura rinde mejor (hacen falta 8).</p>`}
    ${T?.peak ? `<p class="concl-line"><span class="dot"></span>Próximo pico previsto (3 semanas): ${dLong(T.peak.date)}.</p>` : ''}</section>`;
  // Frecuencia cardiaca y VFC
  const W = D.well.map((w) => w.data ?? w), wk = (key) => { const m = new Map(); for (const w of W) { if (!Number.isFinite(w[key]) || days(w.date, now) > 365) continue; const k = monday(w.date); (m.get(k) ?? m.set(k, []).get(k)).push(w[key]); } return [...m].sort().map(([x, v]) => ({ x, y: medianOf(v) })); };
  const effPts = acts.filter((x) => /run/.test(x.type ?? '') && Number.isFinite(x.hr) && x.hr > 90 && x.distance >= 3000 && x.minutes >= 15 && days(x.date, now) <= 365).map((x) => ({ x: x.date, y: x.distance / x.minutes / x.hr * 100 }));
  const P = T?.phys ?? {};
  const fc = `<section class="block"><h2 class="sec">Frecuencia cardiaca y VFC</h2>
    <h3 class="sub">Pulso en reposo y VFC nocturna (mediana semanal, último año)</h3>${lineSvg([wk('restingHeartRate'), wk('hrvNight')], { labels: ['Pulso en reposo (ppm)', 'VFC (ms)'] })}
    <h3 class="sub">Eficiencia aeróbica en carrera (metros por minuto ÷ pulso × 100)</h3>${lineSvg([effPts], { cls: ['l3'] })}
    <dl class="sb-more tw-dl">${Number.isFinite(P.hrMax) ? `<div><dt>FC máxima observada</dt><dd>${Math.round(P.hrMax)} ppm</dd></div>` : ''}${GM.lt ? `<div><dt>Umbral láctico (Garmin)</dt><dd>${paceKm(GM.lt.pace)}${GM.lt.hr ? ` a ${GM.lt.hr} ppm` : ''}</dd></div>` : ''}
      <div><dt>Tendencia de la eficiencia</dt><dd>${P.eff?.trend && Math.abs(P.eff.trend.t) >= 2 ? `${pct((P.eff.trend.b * 30) / P.eff.trend.my, 1)} al mes (clara)` : 'sin cambio demostrado'}</dd></div>
      ${GM.vo2 ? `<div><dt>VO2máx (Garmin)</dt><dd>${n1(GM.vo2.value)}${GM.vo2.before ? ` (${GM.vo2.value >= GM.vo2.before.value ? '+' : ''}${n1(GM.vo2.value - GM.vo2.before.value)} en 3 meses)` : ''}</dd></div>` : ''}</dl>
    ${GM.vo2?.series?.length > 2 ? `<h3 class="sub">VO2máx</h3>${lineSvg([GM.vo2.series.map(([x, y]) => ({ x, y }))], { cls: ['l1'], h: 120 })}` : ''}</section>`;
  // Entrenamientos realizados
  const weeks = []; for (let i = 51; i >= 0; i--) { const m0 = addDays(monday(now), -7 * i), xs = acts.filter((x) => x.date >= m0 && x.date < addDays(m0, 7)); weeks.push({ l: i % 4 === 0 ? dShort(m0) : '', v: xs.reduce((s2, x) => s2 + (x.minutes ?? 0), 0) / 60 }); }
  const kinds = new Map(); for (const x of acts.filter((x) => days(x.date, now) <= 365)) { const k = kindOf(x.type); const r = kinds.get(k) ?? { n: 0, h: 0, km: 0 }; r.n++; r.h += (x.minutes ?? 0) / 60; r.km += (x.distance ?? 0) / 1000; kinds.set(k, r); }
  const train = `<section class="block"><h2 class="sec">Entrenamientos realizados</h2><h3 class="sub">Horas por semana (último año)</h3>${barsSvg(weeks, { fmt: (v) => n1(v, 1) + ' h' })}
    <table class="bt st"><thead><tr><th>Tipo</th><th>Sesiones</th><th>Horas</th><th>Km</th></tr></thead><tbody>${[...kinds].sort((x, y) => y[1].h - x[1].h).map(([k, r]) => `<tr><td><b>${esc(cap(k))}</b></td><td>${r.n}</td><td>${n1(r.h, 0)}</td><td>${r.km >= 1 ? n1(r.km, 0) : '—'}</td></tr>`).join('')}</tbody></table>
    <h3 class="sub">Últimas actividades</h3><ul class="tw-rec">${acts.slice(-12).reverse().map((x) => `<li><span>${dShort(x.date)}</span><b>${esc(x.name)}</b><em>${[x.minutes ? `${Math.round(x.minutes)} min` : null, x.distance > 0 ? `${n1(x.distance / 1000, 1)} km` : null, x.hr ? `${Math.round(x.hr)} ppm` : null, x.load ? `carga ${Math.round(x.load)}` : null, x.weather?.temp != null ? `${Math.round(x.weather.temp)} °C` : null].filter(Boolean).join(', ')}</em></li>`).join('')}</ul></section>`;
  // Fechas: día de la semana, hora y mes; fase lunar
  const byKey = (fn, keys, labels) => keys.map((k, i) => { const xs = perf.filter((p) => fn(p) === k).map((p) => p.score); return { l: labels[i], v: xs.length ? (medianOf(xs) - 1) * 100 : null, n: xs.length, cls: xs.length && medianOf(xs) >= 1 ? 'pos' : 'neg' }; });
  const actOf = new Map(acts.map((x) => [String(x.id), x]));
  const wd = byKey((p) => ((new Date(p.date + 'T12:00:00Z').getUTCDay() + 6) % 7), [0, 1, 2, 3, 4, 5, 6], ['L', 'M', 'X', 'J', 'V', 'S', 'D']);
  const hr = byKey((p) => { const t = actOf.get(String(p.id))?.time; const h = t ? Number(t.slice(0, 2)) : null; return h == null ? null : h < 12 ? 0 : h < 17 ? 1 : 2; }, [0, 1, 2], ['Mañana', 'Tarde', 'Noche']);
  const PH = ['Nueva', 'Creciente', 'C. creciente', 'Gibosa cr.', 'Llena', 'Gibosa mg.', 'C. menguante', 'Menguante'];
  const ph = byKey((p) => Math.floor(((moon(p.date).age / 29.530588853) * 8 + 0.5) % 8), [0, 1, 2, 3, 4, 5, 6, 7], PH);
  const enough = perf.length >= 12;
  const fechas = `<section class="block"><h2 class="sec">Fechas, horas y fase lunar</h2><p class="foot">Rendimiento de sus sesiones medidas frente a su propio nivel (0 % = su nivel). Las barras con pocas sesiones (n) son poco fiables.${enough ? '' : ` Con ${perf.length} sesiones aún es pronto para sacar conclusiones.`}</p>
    <h3 class="sub">Por día de la semana</h3>${barsSvg(wd, { fmt: (v) => `${v > 0 ? '+' : ''}${n1(v, 1)} %` })}
    <h3 class="sub">Por hora del día</h3>${barsSvg(hr, { fmt: (v) => `${v > 0 ? '+' : ''}${n1(v, 1)} %` })}
    <h3 class="sub">Por fase lunar</h3>${barsSvg(ph, { fmt: (v) => `${v > 0 ? '+' : ''}${n1(v, 1)} %` })}
    <p class="foot">La fase lunar se mide como cualquier otro factor: no hay evidencia general de que influya, así que solo contará si sale clara y repetida en sus datos. Hoy: ${esc(moon(now).name)}.</p></section>`;
  return head + cover + studyForecast(a, D) + forma + seqView(T) + fc + train + fechas + twinView(a, D, true).replace(/<section class="block"><h2 class="sec">Gemelo digital: forma y fatiga[\s\S]*?<\/section>/, '') + learnView(D, true);
}

// ── Patrones comunes entre deportistas (solo entrenador): lo que se repite en varios y la ficha de aprendizaje de cada uno ──
async function viewPatterns() {
  const list = athletes.filter((a) => a.user_id !== me.id || true), rows = [];
  for (const a of list) { try { rows.push({ a, D: await athleteData(a) }); } catch (e) { console.warn(a.name, e); } }
  const withData = rows.filter((r) => r.D.acts.length);
  const factor = new Map();
  for (const { a, D } of withData) for (const f of D.learn?.list ?? []) { if (f.delta == null) continue; const x = factor.get(f.key) ?? { label: f.label, kind: f.kind, items: [] }; x.items.push({ name: a.name, delta: f.delta, conf: f.conf, odd: f.odd }); factor.set(f.key, x); }
  const common = [...factor.values()].filter((x) => x.items.length >= 2).map((x) => { const pos = x.items.filter((i) => i.delta > 0).length, neg = x.items.length - pos, med = x.items.map((i) => i.delta).sort((p, q) => p - q)[x.items.length >> 1];
    return { ...x, agree: Math.max(pos, neg), dir: pos >= neg ? 1 : -1, med }; }).sort((p, q) => q.agree / q.items.length - p.agree / p.items.length || q.items.length - p.items.length);
  const scen = new Map();
  for (const { a, D } of withData) for (const c of D.scen?.cells ?? []) { if (c.n < 3) continue; const k = `${c.target}|${c.kind}|${c.ctx}`; const x = scen.get(k) ?? { c, items: [] }; x.items.push({ name: a.name, delta: c.delta }); scen.set(k, x); }
  const scenCommon = [...scen.values()].filter((x) => x.items.length >= 2).map((x) => ({ ...x, pos: x.items.filter((i) => i.delta > 0).length })).sort((p, q) => q.items.length - p.items.length);
  const resp = new Map();
  for (const { a, D } of withData) for (const r of D.twin?.responses ?? []) { if (r.hrv == null) continue; const x = resp.get(r.kind) ?? []; x.push({ name: a.name, hrv: r.hrv, back: r.back }); resp.set(r.kind, x); }
  const med = (xs) => { const v = xs.filter(Number.isFinite).sort((p, q) => p - q); return v.length ? v[v.length >> 1] : null; };
  const tbl = `<table class="bt st"><thead><tr><th>Deportista</th><th>Objetivo</th><th>Actividades</th><th>Medidas</th><th>Modelo de forma</th><th>VO2máx</th><th>Umbral</th><th>Forma hoy</th></tr></thead><tbody>${rows.map(({ a, D }) => { const T = D.twin, B = T?.banister;
    return `<tr><td><button class="link" data-open="${a.id}"><b>${esc(a.name)}</b></button>${a.study ? '<small>estudio</small>' : ''}</td><td>${esc(a.exam_name || goalOf(a).name)}${a.exam_date ? `<small>${dShort(a.exam_date)}</small>` : ''}</td><td>${D.acts.length}</td><td>${D.learn?.perf?.length ?? 0}</td>
      <td>${T?.hasData && B ? (B.validated ? `ajustado: ${B.t1}/${B.t2} d` : 'estándar') : 'sin datos'}</td><td>${D.gm?.vo2 ? n1(D.gm.vo2.value) : '—'}</td><td>${D.gm?.lt ? paceKm(D.gm.lt.pace) : T?.paces?.run ? paceKm(T.paces.run.threshold) : '—'}</td><td>${T?.hasData && T.today ? `${T.today.form > 0 ? '+' : ''}${Math.round(T.today.form)}` : '—'}</td></tr>`; }).join('')}</tbody></table>`;
  return `<header class="top"><button class="icon-btn" data-nav="home" aria-label="Volver">${icon('back')}</button><h1>Patrones comunes</h1></header>
  <section class="block"><h2 class="sec">Cada deportista</h2>${tbl}<p class="foot">«Medidas»: sesiones con las que aprende (series, controles, carreras y rodajes con pulso). «Modelo de forma ajustado» solo cuando acierta mejor que suponer su media.</p></section>
  <section class="block"><h2 class="sec">Lo que se repite en varios</h2>
   ${common.length ? `<ul class="fx">${common.slice(0, 14).map((x) => `<li><span class="fx-b ${x.dir > 0 ? 'ok' : 'no'}">${x.agree} de ${x.items.length}</span><div><b>${esc(x.label)}</b><p>${x.kind === 'flag' ? (x.dir > 0 ? 'Les ayuda' : 'Les penaliza') : x.dir > 0 ? 'Más alto, mejor' : 'Más alto, peor'} en ${x.agree} de ${x.items.length} deportistas; efecto mediano ${n1(Math.abs(x.med))} %.</p><small>${esc(x.items.map((i) => `${i.name.split(' ')[0]} ${i.delta > 0 ? '+' : '−'}${n1(Math.abs(i.delta))} % (${i.conf.toLowerCase()})`).join(', '))}</small></div></li>`).join('')}</ul>`
     : '<p class="muted">Aún no hay factores medidos en al menos dos deportistas.</p>'}
   <p class="foot">Un patrón común pesa más cuando coincide en muchos deportistas y cada uno lo tiene como «patrón», no como «indicio». Con pocos deportistas, tómalo como hipótesis.</p></section>
  <section class="block"><h2 class="sec">Escenarios que se repiten</h2>${scenCommon.length ? `<ul class="fx">${scenCommon.slice(0, 12).map((x) => `<li><span class="fx-b ${x.pos * 2 >= x.items.length ? 'ok' : 'no'}">${Math.max(x.pos, x.items.length - x.pos)} de ${x.items.length}</span><div><b>${esc(cap(x.c.target))} ${x.c.kind === 'ayer' ? 'después de ' + esc(x.c.ctx) + ' el día anterior' : x.c.kind === 'mismo día' ? 'el mismo día tras ' + esc(x.c.ctx) : 'tras ' + esc(x.c.ctx)}</b><small>${esc(x.items.map((i) => `${i.name.split(' ')[0]} ${i.delta > 0 ? '+' : '−'}${n1(Math.abs(i.delta), 1)} %`).join(', '))}</small></div></li>`).join('')}</ul>` : '<p class="muted">Aún no hay escenarios medidos (3 sesiones o más) en al menos dos deportistas.</p>'}</section>
  <section class="block"><h2 class="sec">Cómo responde el cuerpo a cada tipo de sesión</h2>
   ${resp.size ? `<table class="bt st"><thead><tr><th>Tipo</th><th>VFC al día siguiente (mediana)</th><th>Días hasta recuperar</th><th>Deportistas</th></tr></thead><tbody>${[...resp].map(([k, xs]) => `<tr><td><b>${esc(cap(k))}</b></td><td>${pct(med(xs.map((x) => x.hrv)))}</td><td>${med(xs.map((x) => x.back)) != null ? n1(med(xs.map((x) => x.back)), 0) : '—'}</td><td>${xs.length}<small>${esc(xs.map((x) => x.name.split(' ')[0]).join(', '))}</small></td></tr>`).join('')}</tbody></table>` : '<p class="muted">Aún sin datos de VFC suficientes.</p>'}</section>`;
}

async function stravaBox() {
  const self = athletes.find((a) => a.user_id === me.id), st = $('#strava-st'), act = $('#strava-act'); if (!self || !st) return;
  try {
    const s = await db.strava('status', self.id);
    st.textContent = s.connected ? `Conectado${s.name ? ' como ' + s.name : ''}, ${s.activities} actividades` : 'Sin conectar';
    act.innerHTML = s.connected ? `<button class="btn" data-sa="sync">Sincronizar ahora</button><button class="btn danger-t" data-sa="disconnect">Desconectar</button>` : `<button class="btn strava-btn" data-sa="connect">Conectar con Strava</button>`;
  } catch (e) { st.textContent = e.message; act.innerHTML = ''; return; }
  act.querySelectorAll('[data-sa]').forEach((b) => (b.onclick = () => guard(async () => {
    const a = b.dataset.sa;
    if (a === 'connect') { const { url } = await db.strava('connect', self.id); location.href = url; return; }
    if (a === 'sync') { b.disabled = true; const r = await db.strava('sync', self.id); toast(r.added ? `${r.added} actividades de Strava actualizadas` : 'Strava ya estaba al día'); }
    if (a === 'disconnect') {
      if (!(await ask('Desconectar Strava', 'Sensei dejará de recibir tus actividades de Strava.', { ok: 'Desconectar', danger: true }))) return;
      const del = await ask('¿Borrar también las ya guardadas?', 'Puedes borrar de Sensei las actividades de Strava ya guardadas o conservarlas. Borrarlas no se puede deshacer.', { ok: 'Borrarlas', cancel: 'Conservarlas', danger: true });
      await db.strava('disconnect', self.id, { delete_data: del }); toast('Strava desconectado');
    }
    await stravaBox();
  })));
}

// Garmin no tiene conexión abierta para particulares: el deportista escribe su email y contraseña de Garmin; el servidor
// los guarda cifrados, la primera sincronización los cambia por un token de sesión y borra la contraseña.
async function garminBox() {
  const self = athletes.find((a) => a.user_id === me.id), st = $('#garmin-st'), act = $('#garmin-act'); if (!self || !st) return;
  let g; try { g = await db.garmin('status', self.id); } catch (e) { st.textContent = e.message; return; }
  const when = g.last_sync ? new Date(g.last_sync).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : null;
  st.textContent = !g.connected ? 'Sin conectar' : g.status === 'ok' ? `Conectado (${g.email}), última sincronización ${when}${g.message && /historial/.test(g.message) ? '. ' + g.message.replace(/^Sincronizado:[^.]*\.\s*/, '') : ''}` : g.status === 'error' ? `Hay que volver a conectar: ${g.message}` : `${g.email ? g.email + ', ' : ''}${g.message ?? 'Conectando…'}`;
  const form = `<form class="g-form" id="g-form" autocomplete="on"><input type="email" name="username" id="g-email" placeholder="Email de Garmin Connect" autocomplete="username" required><input type="password" id="g-pass" placeholder="Contraseña de Garmin Connect" autocomplete="current-password" required>
    <p class="foot">Se guardan cifrados y solo se usan una vez, para obtener el permiso de lectura de tus datos: después la contraseña se borra. Si tienes la verificación en dos pasos, Garmin te enviará un código y lo escribirás aquí. Es una conexión no oficial: Garmin podría cortarla.</p>
    <button class="btn primary" type="submit">Conectar Garmin</button></form>`;
  const mfa = `<form class="g-form" id="g-mfa"><input id="g-code" inputmode="numeric" autocomplete="one-time-code" placeholder="Código de Garmin" maxlength="8" required><button class="btn primary" type="submit">Enviar código</button></form>`;
  act.innerHTML = !g.connected || g.status === 'error' ? form : `${g.status === 'mfa' ? mfa : ''}<div class="row c-act">${g.status === 'mfa_expired' ? '<button class="btn primary" id="g-retry">Reintentar</button>' : ''}${g.status !== 'mfa' ? '<button class="btn" id="g-now">Sincronizar ahora</button>' : ''}<button class="btn danger-t" id="g-off">Desconectar</button></div>`;
  $('#g-now')?.addEventListener('click', () => guard(async () => { const r = await db.tick(); toast(r.message ?? 'Sincronizando'); }));
  $('#g-mfa')?.addEventListener('submit', (e) => { e.preventDefault(); guard(async () => { const r = await db.garmin('mfa', self.id, { code: $('#g-code').value }); toast(r.message); await garminBox(); }); });
  $('#g-retry')?.addEventListener('click', () => guard(async () => { await db.garmin('retry', self.id); await db.tick().catch(() => null); toast('Garmin te enviará un código en uno o dos minutos'); await garminBox(); }));
  clearTimeout(garminBox.t); if (['pending', 'syncing'].includes(g.status)) garminBox.t = setTimeout(() => { if ($('#garmin-st')) garminBox(); }, 10000); // al esperar el código no se refresca, para no borrar lo que escribes
  $('#g-form')?.addEventListener('submit', (e) => { e.preventDefault(); guard(async () => { const r = await db.garmin('save', self.id, { email: $('#g-email').value.trim(), password: $('#g-pass').value }); const t = await db.tick().catch(() => null); toast(t?.started ? 'Conectando con Garmin: si te pide un código, te llegará en uno o dos minutos' : r.message ?? 'Guardado'); await garminBox(); }); });
  $('#g-off')?.addEventListener('click', () => guard(async () => {
    if (!(await ask('Desconectar Garmin', 'Sensei dejará de recibir tus datos de Garmin.', { ok: 'Desconectar', danger: true }))) return;
    const del = await ask('¿Borrar también los ya guardados?', 'Puedes borrar de Sensei tus actividades y datos de bienestar de Garmin ya guardados o conservarlos. Borrarlos no se puede deshacer.', { ok: 'Borrarlos', cancel: 'Conservarlos', danger: true });
    await db.garmin('disconnect', self.id, { delete_data: del }); toast('Garmin desconectado'); await garminBox();
  }));
}

// ── Detalle de una sesión (planificada o hecha), con los datos del reloj si está vinculada ──
const SET_NAMES = { PULL_UP: 'Dominadas', BENCH_PRESS: 'Press de banca', SHOULDER_PRESS: 'Press de hombro', ROW: 'Remo', CURL: 'Curl', PUSH_UP: 'Flexiones', LUNGE: 'Zancadas', SQUAT: 'Sentadilla', DEADLIFT: 'Peso muerto', PLYO: 'Pliometría', OLYMPIC_LIFT: 'Halterofilia', CORE: 'Core', CRUNCH: 'Abdominales', PLANK: 'Plancha', SIT_UP: 'Abdominales', TOTAL_BODY: 'Cuerpo completo', TRICEPS_EXTENSION: 'Tríceps', LATERAL_RAISE: 'Elevaciones laterales', HIP_RAISE: 'Hip thrust', UNKNOWN: 'Sin identificar' };
// Una sola tabla por sesión: lo planificado (con tus resultados, que mandan) emparejado con lo que midió el reloj.
const CAT_RE = [[/dominad|pull.?up/i, 'PULL_UP'], [/banca|bench/i, 'BENCH_PRESS'], [/cargada|clean|snatch|arrancada/i, 'OLYMPIC_LIFT'], [/push press|press (de )?hombro|militar/i, 'SHOULDER_PRESS'], [/wall ?ball|thruster/i, 'TOTAL_BODY'], [/curl/i, 'CURL'], [/tr[ií]ceps|fondos/i, 'TRICEPS_EXTENSION'], [/sentadilla|squat/i, 'SQUAT'], [/zancada|lunge/i, 'LUNGE'], [/salto|rana|pliom|cajón/i, 'PLYO'], [/remo|row/i, 'ROW'], [/plancha|plank/i, 'PLANK'], [/abdominal|crunch|sit.?up/i, 'CRUNCH'], [/peso muerto|deadlift|rdl/i, 'DEADLIFT'], [/flexiones|push.?up/i, 'PUSH_UP'], [/elevaciones laterales/i, 'LATERAL_RAISE']];
const catOf = (name) => CAT_RE.find(([re]) => re.test(name ?? ''))?.[1] ?? null;
const NOLOAD_RE = /^(calentamiento|movilidad|trote|rodaje suave|progresivos|vuelta a la calma|estiramientos|sauna|ducha|andar|recordatorio)/i;
function plannedRows(s) {
  const rows = [];
  for (const b of s.blocks ?? []) {
    const n = Math.max(1, Number(b.rounds) || 1);
    for (let r = 0; r < n; r++) for (const x of b.exercises ?? []) {
      if (!x.name) continue;
      const parts = String(x.result ?? x.reps ?? '').split(/\s*[,;]\s*/).filter(Boolean);
      const res = n > 1 && parts.length === n ? parts[r] : r === 0 ? (x.result ?? x.reps ?? '') : '';
      rows.push({ block: b.title || '', round: n > 1 ? r + 1 : null, name: x.name, dose: x.dose ?? '', rest: x.rest ?? '', result: res, cat: catOf(x.name), noload: NOLOAD_RE.test(x.name) });
    }
  }
  return rows;
}
// Emparejamiento por alineación (Needleman–Wunsch): mismo tipo de ejercicio suma, repeticiones parecidas suman, huecos restan.
function alignToSets(rows, sets) {
  const A = rows.map((r, i) => ({ ...r, i })).filter((r) => !r.noload), B = sets;
  if (!A.length || !B.length) return { pairs: new Map(), extra: B };
  const repsOf = (r) => Number(String(r.dose).match(/(\d+)\s*(reps|rep|×)/i)?.[1] ?? String(r.result).match(/^\d+/)?.[0] ?? NaN);
  const sc = (r, x) => (r.cat && r.cat === x.exercise ? 3 : 0) + (Number.isFinite(repsOf(r)) && x.reps && Math.abs(repsOf(r) - x.reps) <= 1 ? 2 : 0) - (r.cat && x.exercise && x.exercise !== 'UNKNOWN' && r.cat !== x.exercise ? 1 : 0);
  if (A.length === B.length) return { pairs: new Map(A.map((r, k) => [r.i, B[k]])), extra: [] };
  const n = A.length, m = B.length, F = [...Array(n + 1)].map(() => Array(m + 1).fill(0)), gap = -1;
  for (let x = 1; x <= n; x++) F[x][0] = x * gap; for (let y = 1; y <= m; y++) F[0][y] = y * gap;
  for (let x = 1; x <= n; x++) for (let y = 1; y <= m; y++) F[x][y] = Math.max(F[x - 1][y - 1] + sc(A[x - 1], B[y - 1]), F[x - 1][y] + gap, F[x][y - 1] + gap);
  const pairs = new Map(), used = new Set(); let x = n, y = m;
  while (x > 0 && y > 0) { if (F[x][y] === F[x - 1][y - 1] + sc(A[x - 1], B[y - 1])) { pairs.set(A[x - 1].i, B[y - 1]); used.add(y - 1); x--; y--; } else if (F[x][y] === F[x - 1][y] + gap) x--; else y--; }
  return { pairs, extra: B.filter((_, k) => !used.has(k)) };
}
function alignToLaps(rows, laps) {
  const work = laps.filter((l) => !/WARMUP|RECOVERY|COOLDOWN|REST/i.test(l.intensity ?? '')), pairs = new Map(); let k = 0;
  rows.forEach((r, i) => { if (r.noload) return; const dm = Number(String(r.name + ' ' + r.dose).match(/(\d{2,5})\s*m\b/)?.[1]); if (!dm || k >= work.length) return;
    const l = work[k]; if (Math.abs(l.distance - dm) <= Math.max(25, dm * 0.3)) { pairs.set(i, l); k++; } });
  return { pairs, extra: work.slice(k).filter((l) => ![...pairs.values()].includes(l)) };
}
const repsIn = (dose) => Number(String(dose ?? '').match(/(\d+)\s*reps?\b/i)?.[1] ?? NaN);
function sessionTable(s, g) {
  const rows = plannedRows(s), isRun = /run/.test(g?.type ?? s.type ?? '');
  const al = g ? (isRun ? alignToLaps(rows, g.laps ?? []) : alignToSets(rows, g.sets ?? [])) : { pairs: new Map(), extra: [] };
  const pace = (sec, mm) => (mm > 0 ? paceTxt('run', sec, mm) : '');
  const out = rows.map((r, i) => { const w = al.pairs.get(i);
    return { name: r.name, sub: [r.block !== r.name ? r.block : '', r.round ? `ronda ${r.round}` : ''].filter(Boolean).join(', '), dose: r.dose, rest: r.rest,
      result: r.result || (w && !isRun && w.reps ? `${w.reps}` : ''), fromWatch: !r.result && !!w, off: !r.result && w && !isRun && w.reps && Number.isFinite(repsIn(r.dose)) && Math.abs(w.reps - repsIn(r.dose)) > 1 ? repsIn(r.dose) : null, weight: w?.weightKg ? `${Number(w.weightKg).toLocaleString("es-ES")} kg` : '',
      time: w ? (isRun ? hms(w.seconds) : w.seconds ? Math.round(w.seconds) + ' s' : '') : '', dist: isRun && w ? Math.round(w.distance) + ' m' : '', pace: isRun && w ? pace(w.seconds, w.distance) : '', hr: w?.hr ? Math.round(w.hr) : '' }; });
  for (const w of al.extra) out.push({ name: isRun ? `Vuelta ${w.lap ?? ''}` : (SET_NAMES[w.exercise] ?? w.exercise ?? 'Serie'), sub: 'solo en el reloj', dose: '', rest: '', result: isRun ? '' : (w.reps ? String(w.reps) : ''), fromWatch: true,
    weight: w.weightKg ? `${Number(w.weightKg).toLocaleString("es-ES")} kg` : '', time: isRun ? hms(w.seconds) : w.seconds ? Math.round(w.seconds) + ' s' : '', dist: isRun ? Math.round(w.distance) + ' m' : '', pace: isRun ? pace(w.seconds, w.distance) : '', hr: w.hr ? Math.round(w.hr) : '', extra: true });
  if (!out.length) return '';
  const cols = [['dose', 'Previsto'], ['rest', 'Recup.'], ['result', 'Resultado'], ['weight', 'Carga'], ['dist', 'Distancia'], ['time', 'Tiempo'], ['pace', 'Ritmo'], ['hr', 'FC']].filter(([k]) => out.some((r) => r[k] !== '' && r[k] != null));
  return `<table class="bt st"><thead><tr><th>Ejercicio</th>${cols.map(([, l]) => `<th>${l}</th>`).join('')}</tr></thead><tbody>${out.map((r) => `<tr class="${r.extra ? 'dim' : ''}"><td><b>${esc(r.name)}</b>${r.sub ? `<small>${esc(r.sub)}</small>` : ''}</td>${cols.map(([k]) => k === 'result' && r.off != null ? `<td class="watch-off" title="El reloj contó ${esc(r.result)}; previsto ${r.off}. Si hiciste ${r.off}, anótalo en Editar.">${esc(r.result)} <small>reloj, previsto ${r.off}</small></td>` : `<td${k === 'result' && r.fromWatch ? ' class="watch-v" title="Dato del reloj"' : ''}>${esc(String(r[k] ?? ''))}</td>`).join('')}</tr>`).join('')}</tbody></table>
   ${g && out.some((r) => r.fromWatch) ? `<p class="foot">En azul, datos del reloj. Tus resultados anotados mandan sobre los del reloj.${out.some((r) => r.off != null) ? ' En naranja, donde el reloj no coincide con lo previsto: anota tu dato real en Editar.' : ''}</p>` : ''}`;
}

const PUSH_TXT = { none: 'No está en Garmin.', pending: 'Enviándose al calendario de Garmin (uno o dos minutos), si tiene Garmin conectado.', sent: 'En el calendario de Garmin: aparece en el reloj al sincronizarlo.', error: 'No se pudo enviar a Garmin.' };
async function sessionDetail(s, aid) {
  const a = athletes.find((x) => x.id === aid), self = a?.user_id === me.id, canEdit = (me.role === 'admin' && a?.coach_id === me.id) || self;
  const g = s.garmin_id ? await db.garminActivity(aid, s.garmin_id) : null;
  const blocks = (s.blocks ?? []).filter((b) => (b.exercises ?? []).length || b.title);
  const pace = (sec, m) => (m > 0 ? paceTxt('run', sec, m) : '—');
  const inner = `<div class="sd-head"><span class="sd-status ${s.status}">${s.status === 'completed' ? 'Hecha' : 'Planificada'}</span><span class="muted">${esc(cap(dLong(s.date)))}${s.time ? `, ${esc(s.time)}` : ''}${a && me.role === 'admin' && mode() === 'coach' ? `, ${esc(a.name)}` : ''}</span></div>
   ${kv([['Tipo', esc(SESSION_TYPES[s.type] ?? s.type ?? '—')], s.minutes ? ['Duración prevista', Math.round(s.minutes) + ' min'] : null, s.distance ? ['Distancia prevista', (s.distance / 1000).toLocaleString('es-ES', { maximumFractionDigits: 2 }) + ' km'] : null])}
   ${g ? `<h3>Del reloj</h3><div class="sd-garmin">${kv([['Hora', esc(g.time ?? '—')], ['Tiempo', hms((g.minutes ?? 0) * 60)], g.distance > 0 ? ['Distancia', (g.distance / 1000).toLocaleString('es-ES', { maximumFractionDigits: 2 }) + ' km'] : null, g.distance > 0 && /run/.test(g.type ?? '') ? ['Ritmo', pace(g.minutes * 60, g.distance)] : null, g.hr ? ['FC media', Math.round(g.hr) + ' ppm'] : null, g.maxHr ? ['FC máx.', Math.round(g.maxHr) + ' ppm'] : null, g.load ? ['Carga', Math.round(g.load)] : null, g.teLabel ? ['Efecto', esc(String(g.teLabel).replace(/_/g, ' ').toLowerCase())] : null])}</div>
` : s.status === 'completed' ? '<p class="foot">Sin actividad del reloj vinculada.</p>' : ''}
   ${(() => { const tb = sessionTable(s, g); return tb ? `<h3>Sesión</h3>${tb}` : ''; })()}
   ${s.rpe != null || s.pain != null ? kv([s.rpe != null ? ['Esfuerzo percibido', `${s.rpe}/10`] : null, s.pain != null ? ['Molestias', `${s.pain}/10${s.pain_area ? ', ' + esc(s.pain_area) : ''}`] : null]) : ''}
   ${s.notes ? `<h3>Notas</h3><p class="muted">${esc(s.notes)}</p>` : ''}
   ${s.status === 'planned' && s.date >= todayISO() ? `<div class="sd-push"><p class="muted">${esc(PUSH_TXT[s.garmin_push ?? 'none'])}${s.garmin_push_msg ? ' ' + esc(s.garmin_push_msg) : ''}</p>${s.garmin_push === 'pending' ? '' : `<button type="button" class="btn" data-act="pushGarmin" data-id="${s.id}" data-aid="${aid}">${s.garmin_push === 'sent' ? 'Volver a enviar a Garmin' : 'Enviar a Garmin'}</button>`}</div>` : ''}
   ${s.strava_id && self ? `<p><a class="sd-link" href="https://www.strava.com/activities/${encodeURIComponent(s.strava_id)}" target="_blank" rel="noopener">Ver en Strava</a></p>` : ''}`;
  const d = $('#dlg');
  d.innerHTML = `<form method="dialog" class="dlg"><header><h2>${esc(s.name)}</h2><button type="button" class="x" data-close aria-label="Cerrar">×</button></header><div class="dlg-body">${inner}</div><footer><button type="button" class="btn" data-close>Cerrar</button>${canEdit ? '<button type="button" class="btn primary" id="sd-edit">Editar</button>' : ''}</footer></form>`;
  d.querySelectorAll('[data-close]').forEach((b) => (b.onclick = () => d.close()));
  d.querySelector('#sd-edit')?.addEventListener('click', () => { d.close(); guard(() => sessionDialog(s, aid)); });
  d.showModal();
}

// ── Confirmaciones dentro de la app (confirm/prompt del navegador no funcionan en todas partes: navegador integrado, apps instaladas) ──
function ask(title, text, { ok = 'Aceptar', cancel = 'Cancelar', danger = false, typeToConfirm = null } = {}) {
  return new Promise((resolve) => {
    let d = $('#ask'); if (!d) { d = document.createElement('dialog'); d.id = 'ask'; document.body.appendChild(d); }
    d.innerHTML = `<form method="dialog" class="dlg ask"><header><h2>${esc(title)}</h2></header><div class="dlg-body"><p>${esc(text)}</p>${typeToConfirm ? `<label>Para confirmar, escribe <b>${esc(typeToConfirm)}</b><input id="ask-type" autocomplete="off"></label>` : ''}</div>
      <footer><button type="button" class="btn" data-v="0">${esc(cancel)}</button><button type="button" class="btn ${danger ? 'danger' : 'primary'}" data-v="1" ${typeToConfirm ? 'disabled' : ''}>${esc(ok)}</button></footer></form>`;
    const okBtn = d.querySelector('[data-v="1"]');
    d.querySelector('#ask-type')?.addEventListener('input', (e) => (okBtn.disabled = e.target.value.trim() !== typeToConfirm));
    d.querySelectorAll('[data-v]').forEach((b) => (b.onclick = () => { d.close(); resolve(b.dataset.v === '1'); }));
    d.onclose = () => resolve(false);
    d.showModal();
  });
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

const numOrNull = (v, lo, hi) => { if (String(v).trim() === '') return null; const n = Math.round(Number(v)); if (!(n >= lo && n <= hi)) throw Error(`Valor fuera de rango (${lo}–${hi}).`); return n; };
async function sessionDialog(s, aid) {
  const isNew = !s.id, list = mode() === 'coach' ? athletes : athletes.filter((a) => a.user_id === me.id);
  let blocks = JSON.parse(JSON.stringify(s.blocks?.length ? s.blocks : [{ title: 'Calentamiento', rounds: 1, exercises: [{ name: '', dose: '', rest: '' }] }]));
  const inner = () => `<label>Deportista<select id="s-aid" ${isNew ? '' : 'disabled'}>${list.map((a) => `<option value="${a.id}" ${a.id === aid ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>
   <div class="grid3"><label>Fecha<input type="date" id="s-date" value="${esc(s.date)}" required></label><label>Hora<input type="time" id="s-time" value="${esc(s.time ?? '')}"></label><label>Estado<select id="s-status"><option value="planned">Planificada</option><option value="completed" ${s.status === 'completed' ? 'selected' : ''}>Hecha</option></select></label></div>
   <label>Nombre<input id="s-name" value="${esc(s.name ?? '')}" placeholder="Pista · 6 × 1000 a 3:40" required></label>
   <div class="grid3"><label>Tipo<select id="s-type">${Object.entries(SESSION_TYPES).map(([k, v]) => `<option value="${k}" ${k === s.type ? 'selected' : ''}>${v}</option>`).join('')}</select></label><label>Minutos<input id="s-min" type="number" min="0" value="${s.minutes ?? ''}"></label><label>Metros<input id="s-dist" type="number" min="0" value="${s.distance ?? ''}"></label></div>
   <div id="s-linked"></div><div class="grid3 s-done"><label>Esfuerzo (1–10)<input type="number" id="s-rpe" min="1" max="10" inputmode="numeric" value="${s.rpe ?? ''}" placeholder="sin anotar"></label><label>Molestias (0–10)<input type="number" id="s-pain" min="0" max="10" inputmode="numeric" value="${s.pain ?? ''}" placeholder="sin anotar"></label><label>Zona<input id="s-parea" maxlength="60" value="${esc(s.pain_area ?? '')}" placeholder="p. ej. rodilla izq."></label></div><label>Notas<textarea id="s-notes" rows="2">${esc(s.notes ?? '')}</textarea></label><h3>Bloques, en orden</h3><div id="s-blocks">${blockEditor(blocks)}</div>`;
  const d = dialog(isNew ? 'Nueva sesión' : 'Editar sesión', inner(), async (d) => {
    const row = validateSession({ ...(isNew ? {} : { id: s.id }), athlete_id: d.querySelector('#s-aid').value, date: d.querySelector('#s-date').value, time: d.querySelector('#s-time').value || null, status: d.querySelector('#s-status').value,
      name: d.querySelector('#s-name').value.trim(), type: d.querySelector('#s-type').value, minutes: Number(d.querySelector('#s-min').value) || null, distance: Number(d.querySelector('#s-dist').value) || null, notes: d.querySelector('#s-notes').value.trim(), rpe: numOrNull(d.querySelector('#s-rpe').value, 1, 10), pain: numOrNull(d.querySelector('#s-pain').value, 0, 10), pain_area: d.querySelector('#s-parea').value.trim() || null, blocks: readBlocks(d).filter((b) => b.exercises.length || b.title) });
    if (!isNew && row.status === 'planned' && ['sent', 'error'].includes(s.garmin_push)) { row.garmin_push = 'pending'; row.garmin_push_msg = null; } // cambiada: se vuelve a enviar a Garmin
    await db.saveSession(row); toast(isNew ? 'Sesión añadida' : row.garmin_push === 'pending' ? 'Sesión guardada; se actualizará en Garmin' : 'Sesión guardada');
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
    d.querySelector('#s-linked').innerHTML = `<div class="linked">${g ? `<p><b>Garmin</b> ${esc(g.time ?? '')}, ${fmtMin(g.minutes ?? 0)}${g.distance ? `, ${(g.distance / 1000).toLocaleString('es-ES', { maximumFractionDigits: 2 })} km` : ''}${g.hr ? `, FC media ${Math.round(g.hr)}` : ''}${g.sets?.length ? `, ${g.sets.length} series` : ''}${g.laps?.length ? `, ${g.laps.length} vueltas` : ''}</p>` : s.garmin_id ? '<p><b>Garmin</b>, vinculada</p>' : ''}
     ${s.strava_id && self ? `<p><a href="https://www.strava.com/activities/${encodeURIComponent(s.strava_id)}" target="_blank" rel="noopener">Ver en Strava</a></p>` : ''}</div>`;
  }
  d.querySelector('#s-del')?.addEventListener('click', () => guard(async () => { if (!(await ask('Borrar sesión', '¿Borrar esta sesión?', { ok: 'Borrar', danger: true }))) return; await db.deleteSession(s.id); d.close(); toast('Sesión borrada'); await refresh(); }));
}

const ACTIONS = {
  async newAthlete() {
    dialog('Nuevo deportista', `<label>Nombre<input id="a-name" required></label><label>Email (con él entrará en la app)<input id="a-email" type="email"></label><label>Objetivo<select id="a-goal">${goalOptions('aena_h')}</select></label><label>Nombre de la prueba (opcional)<input id="a-exam" placeholder="Bombero AENA 2027, Triatlón de Getxo…"></label><label>Fecha de la prueba<input id="a-date" type="date"></label>
     <p class="muted">En oposiciones hay controles con baremo; en resistencia la previsión sale de sus actividades del reloj, sin controles.</p>`, async (d) => {
      const name = d.querySelector('#a-name').value.trim(); if (!name) throw Error('Falta el nombre.');
      const goal = d.querySelector('#a-goal').value;
      await db.createAthlete({ name, email: d.querySelector('#a-email').value.trim() || null, goal, exam_name: d.querySelector('#a-exam').value.trim() || null, exam_date: d.querySelector('#a-date').value || null }, GOALS[goal].template ?? 'none');
      toast('Deportista añadido');
    });
  },
  async newSession({ date }) { const aid = mode() === 'athlete' ? selfId() : S.view === 'athlete' ? S.aid : athletes[0]?.id; if (!aid) throw Error('Primero añade un deportista.'); await sessionDialog({ date, status: 'planned', type: 'strength_training', blocks: [] }, aid); },
  async aiReview({ aid }) {
    const a = athletes.find((x) => x.id === aid), box = $('.ai-card .ai-foot') ?? $('.ai-card .c-act');
    if (box) box.innerHTML = '<p class="muted">Analizando con Claude… (unos 30 segundos)</p>';
    try { const D = await athleteData(a); const r = await db.review(aid, { context: reviewContext(a, D), today: todayISO() }); toast('Análisis actualizado'); }
    catch (e) { toast(/401|x-api-key/.test(e.message) ? 'La clave de Claude no es válida.' : e.message); }
    await render();
  },
  async pushGarmin({ id, aid }) { await db.markPush(id); const t = await db.tick().catch(() => null); toast(t?.started ? 'Enviando a Garmin: estará en uno o dos minutos' : 'Se enviará a Garmin en la próxima sincronización'); $('#dlg')?.close(); await render(); },
  async viewSession({ id, aid }) { const all = await db.sessions(aid, '1900-01-01', '2999-12-31'); const s = all.find((x) => x.id === id); if (s) await sessionDetail(s, aid); },
  async editSession({ id, aid }) { const all = await db.sessions(aid, '1900-01-01', '2999-12-31'); const s = all.find((x) => x.id === id); if (s) await sessionDialog(s, aid); },
  async newControl({ aid }) {
    const tests = await db.tests(aid);
    dialog('Registrar control', `<label>Prueba<select id="c-test">${tests.map((t) => `<option value="${t.key}">${esc(t.name)} (${esc(t.unit)})</option>`).join('')}</select></label><div class="grid3"><label>Fecha<input type="date" id="c-date" value="${todayISO()}"></label><label class="span2">Marca<input id="c-val" inputmode="decimal" placeholder="24, 8,51, 5:34" required></label></div>
     <label class="check"><input type="checkbox" id="c-est"> Es una estimación (no el protocolo completo)</label><label>Notas<input id="c-notes" placeholder="Parciales, condiciones…"></label>`, async (d) => {
      const t = tests.find((x) => x.key === d.querySelector('#c-test').value), v = parseValue(t, d.querySelector('#c-val').value);
      if (v == null) throw Error(t.unit === 'min:s' ? 'Escribe la marca como 5:34 o 5:34,5.' : 'Escribe un número.');
      await db.addControl({ athlete_id: aid, test_key: t.key, date: d.querySelector('#c-date').value, value: v, estimated: d.querySelector('#c-est').checked, notes: d.querySelector('#c-notes').value.trim() || null });
      toast('Control registrado: la previsión se actualiza');
    });
  },
  async delControl({ id }) { if (!(await ask('Borrar control', 'Se borra este control y la previsión se recalcula. No se puede deshacer.', { ok: 'Borrar', danger: true }))) return; await db.deleteControl(id); toast('Control borrado'); await render(); },
  async saveAthlete({ aid }) {
    const goal = $('#f-goal')?.value, a = athletes.find((x) => x.id === aid);
    if (goal && goal !== a.goal) { await db.updateAthlete(aid, { goal }); if (GOALS[goal].template && !(await db.tests(aid)).length) await db.seedTests(aid, GOALS[goal].template); }
    const num = (id) => { const v = $(id)?.value; return v === '' || v == null ? null : Number(v); };
    await db.updateAthlete(aid, { level: $('#f-level')?.value || null, sex: $('#f-sex')?.value || null, birth_year: num('#f-born'), height_cm: num('#f-h'), weight_kg: num('#f-w'), training_days: (() => { const d = pickedDays('f-day'); return d.length ? d : null; })(), days_per_week: pickedDays('f-day').length || null, ...($('#routine') ? { routine: readRoutine(app()) } : {}) });
    await db.updateAthlete(aid, { learning_only: !!$('#f-lonly')?.checked, exam_name: $('#f-exam').value.trim() || null, exam_date: $('#f-date').value || null, exam_date_confirmed: $('#f-conf').checked }); toast('Guardado'); await refresh(); },
  async addTest({ aid }) { const tests = await db.tests(aid); await db.saveTest({ athlete_id: aid, key: 'prueba' + (tests.length + 1), name: 'Nueva prueba', unit: 'reps', at5: 0, at10: 10, protocol: '', sort: tests.length }); await render(); },
  async delTest({ id }) { if (!(await ask('Borrar prueba', 'Sus controles dejarán de contar.', { ok: 'Borrar', danger: true }))) return; await db.deleteTest(id); await render(); },
  async copyStudy() { const i = $('#study-link'); try { await navigator.clipboard.writeText(i.value); toast('Enlace copiado'); } catch { i.select(); toast('Selecciona y copia el enlace'); } },
  async openPatterns() { S.view = 'patterns'; await render(); scrollTo(0, 0); },
  async openUser({ aid }) { S.uid = aid; await render(); scrollTo(0, 0); },
  async closeUser() { S.uid = null; await render(); },
  async openAthleteFromUser({ aid }) { S.uid = null; S.view = 'athlete'; S.aid = aid; await render(); scrollTo(0, 0); },
  async renameUser({ aid }) {
    const a = athletes.find((x) => x.id === aid), box = $('.name-row'); if (!box || !a) return;
    box.innerHTML = `<form class="row c-act grow" id="name-form"><input id="name-in" class="grow" maxlength="60" value="${esc(a.name)}" aria-label="Nombre"><button class="btn primary" type="submit">Guardar</button><button class="btn" type="button" id="name-cancel">Cancelar</button></form>`;
    const inp = $('#name-in'); inp.focus(); inp.select();
    $('#name-cancel').onclick = () => render();
    $('#name-form').onsubmit = (e) => { e.preventDefault(); guard(async () => {
      const n = inp.value.trim(); if (n.length < 2) throw Error('Escribe al menos 2 caracteres.');
      await db.setAthleteName(aid, n); a.name = n; toast('Nombre cambiado'); await render(); }); };
  },
  async renameMe() {
    const box = $('.name-row'); if (!box) return;
    box.innerHTML = `<form class="row c-act grow" id="name-form"><input id="name-in" class="grow" maxlength="60" value="${esc(me.name)}" aria-label="Tu nombre" autocomplete="name"><button class="btn primary" type="submit">Guardar</button><button class="btn" type="button" id="name-cancel">Cancelar</button></form>`;
    const inp = $('#name-in'); inp.focus(); inp.select();
    $('#name-cancel').onclick = () => render();
    $('#name-form').onsubmit = (e) => { e.preventDefault(); guard(async () => {
      const n = inp.value.trim(); if (n.length < 2) throw Error('Escribe al menos 2 caracteres.');
      await db.setMyName(n); me.name = n; athletes.filter((a) => a.user_id === me.id).forEach((a) => { a.name = n; }); toast('Nombre cambiado'); await render(); }); };
  },
  async saveTargets({ aid }) {
    const a = athletes.find((x) => x.id === aid), targets = { ...(a.targets ?? {}) };
    for (const sp of ['swim', 'bike', 'run']) { const el = $(`#tg-${sp}`); if (!el) continue; const v = el.value.trim();
      if (!v) { delete targets[sp]; continue; }
      const n = sp === 'bike' ? Number(v.replace(',', '.')) : parseMS(v);
      if (!Number.isFinite(n) || n <= 0) throw Error(sp === 'bike' ? 'Bici: escribe la velocidad en km/h (p. ej. 30).' : `${sp === 'swim' ? 'Natación' : 'Carrera'}: escribe el ritmo como minutos:segundos (p. ej. ${sp === 'swim' ? '2:00' : '6:00'}).`);
      targets[sp] = n; }
    await db.updateAthlete(aid, { targets }); a.targets = targets; toast('Objetivos guardados'); await render();
  },
  async saveTests({ aid }) {
    const tests = await db.tests(aid);
    for (const card of app().querySelectorAll('.test')) {
      const t = tests.find((x) => x.id === card.dataset.tid); if (!t) continue;
      const unit = card.querySelector('.t-unit').value, at5 = Number(card.querySelector('.t-5').value.replace(',', '.')), at10 = Number(card.querySelector('.t-10').value.replace(',', '.'));
      if (!Number.isFinite(at5) || !Number.isFinite(at10) || at5 === at10) throw Error(`${t.name}: la marca del 5 y la del 10 deben ser números distintos.`);
      await db.saveTest({ ...t, name: card.querySelector('.t-name').value.trim() || t.name, unit, at5, at10, protocol: card.querySelector('.t-proto').value.trim() });
    }
    const a = athletes.find((x) => x.id === aid), targets = { ...(a.targets ?? {}) };
    for (const card of app().querySelectorAll('.test')) { const t = tests.find((x) => x.id === card.dataset.tid); if (!t) continue; const v = card.querySelector('.t-goal')?.value.trim();
      if (!v) delete targets[t.key]; else { const n = t.unit === 'min:s' ? parseMS(v) : Number(v.replace(',', '.')); if (!Number.isFinite(n)) throw Error(`${t.name}: objetivo no válido.`); targets[t.key] = n; } }
    await db.updateAthlete(aid, { targets }); a.targets = targets;
    toast('Pruebas guardadas'); await render();
  },
  async approve({ uid }) {
    const goal = $(`#goal-${uid}`)?.value ?? 'aena_h', r = await db.review(uid, true, goal);
    if (r?.created && GOALS[goal].template) await db.seedTests(r.athlete_id, GOALS[goal].template);
    toast('Acceso aprobado'); await refresh();
  },
  async reject({ uid }) { if (!(await ask('Rechazar acceso', 'Esta cuenta no podrá ver ningún dato.', { ok: 'Rechazar', danger: true }))) return; await db.review(uid, false, null); toast('Acceso rechazado'); await refresh(); },
  async delAthlete({ aid, account }) {
    const a = athletes.find((x) => x.id === aid), acc = account === '1';
    if (!(await ask(`Eliminar a ${a.name}${acc ? ' y su cuenta' : ''}`, `Se borran su ficha, controles, sesiones y datos de Garmin y Strava${acc ? ', y su acceso a la app' : ''}. No se puede deshacer.`, { ok: 'Eliminar', danger: true, typeToConfirm: a.name }))) return;
    await db.deleteAthlete(aid, acc); toast(`${a.name} eliminado`); if (S.uid) { S.uid = null; S.view = 'profile'; } else S.view = 'home'; S.aid = null; await refresh();
  },
  async delAccount({ uid, name }) {
    if (!(await ask('Eliminar cuenta', `Se elimina la cuenta ${name}. Si vuelve a entrar, tendrá que pedir acceso de nuevo. No se puede deshacer.`, { ok: 'Eliminar', danger: true }))) return;
    await db.deleteAccount(uid); toast('Cuenta eliminada'); await refresh();
  },
  async editData() { renderQuestionnaire(true); },
  async proposeWeek({ aid }) {
    const a = athletes.find((x) => x.id === aid), today = todayISO(), nextMon = addDays(monday(today), 7);
    const d = dialog(`Planificación para ${a.name}`, `<div class="grid2"><label>Desde<input type="date" id="pw-start" value="${nextMon}" min="${today}"></label><label>Hasta<input type="date" id="pw-end" value="${addDays(nextMon, 6)}" min="${today}"></label></div>
      <p class="muted">Días de entreno: <b>${esc(daysTxt(a.training_days) ?? 'sin definir (ponlos en su ficha → Objetivo)')}</b>. Los demás se dejan de descanso. Máximo 4 semanas.</p>${a.routine?.length ? `<p class="muted">Actividades fijas: <b>${esc(routineTxt(a.routine))}</b>.</p>` : ''}
      <p class="muted">Sensei usa lo que ha aprendido de ${esc(a.name)}, sus actividades de Garmin de las últimas 8 semanas, su recuperación y lo ya planificado. Los datos de Strava no se envían (su acuerdo no lo permite).</p><label class="check"><input type="checkbox" id="pw-garmin" checked> Enviar también al calendario de Garmin (al reloj) si ${esc(a.name)} tiene Garmin conectado</label><div id="pw-out"></div>`, async (dd) => {
      const toGarmin = dd.querySelector('#pw-garmin')?.checked;
      const sel = [...dd.querySelectorAll('[data-pw]:checked')].map((x) => d.plan.sesiones[Number(x.dataset.pw)]);
      if (!d.plan) throw Error('Primero pide la propuesta.'); if (!sel.length) throw Error('Marca al menos una sesión.');
      for (const s of sel) await db.saveSession(validateSession({ ...(toGarmin ? { garmin_push: 'pending' } : {}), athlete_id: aid, date: s.date, time: /^\d{2}:\d{2}$/.test(s.time ?? '') ? s.time : null, status: 'planned', name: String(s.name).slice(0, 120), type: SESSION_TYPES[s.type] ? s.type : 'other', minutes: Number(s.minutes) || null, distance: Number(s.distance) || null, notes: s.why ? `Propuesta de Sensei: ${s.why}` : 'Propuesta de Sensei', blocks: (s.blocks ?? []).map((b) => ({ title: b.title ?? '', rounds: Math.min(50, Math.max(1, Number(b.rounds) || 1)), exercises: (b.exercises ?? []).map((x) => ({ name: x.name ?? '', dose: x.dose ?? '', rest: x.rest ?? '', result: '' })) })) }));
      if (toGarmin) await db.tick().catch(() => null);
      toast(`${sel.length} sesiones añadidas al calendario${toGarmin ? '; se están enviando a Garmin' : ''}`);
    }, `<button type="button" class="btn claude" id="pw-go">Generar propuesta</button>`);
    d.querySelector('[type=submit]').textContent = 'Añadir al calendario';
    d.querySelector('#pw-go').onclick = () => { const out = d.querySelector('#pw-out'), btn = d.querySelector('#pw-go'); btn.disabled = true; return guard(async () => {
      out.innerHTML = '<p class="muted">Preparando la propuesta… (puede tardar medio minuto)</p>';
      try {
      const D = await athleteData(a);
      const start = d.querySelector('#pw-start').value, end = d.querySelector('#pw-end').value;
      if (!start || !end || end < start) throw Error('Elige una fecha de inicio y otra de fin posterior.');
      if (days(start, end) > 27) throw Error('Como máximo 4 semanas por propuesta.');
      const r = await db.plan(aid, { start, end, today, context: planContext(a, D) });
      d.plan = r.plan;
      out.innerHTML = `<div class="pw"><p>${esc(r.plan.resumen ?? '')}</p>${r.plan.sesiones.length ? r.plan.sesiones.map((s, i) => `<label class="pw-s"><input type="checkbox" data-pw="${i}" checked><div><b>${cap(new Date(s.date + 'T12:00:00').toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric' }))}, ${esc(s.name)}</b><small>${s.minutes ? s.minutes + ' min, ' : ''}${esc(s.why ?? '')}</small>${(s.blocks ?? []).length ? `<details><summary>Bloques</summary>${s.blocks.map((b) => `<p><b>${esc(b.title ?? '')}</b>${b.rounds > 1 ? `, ${b.rounds} rondas` : ''}: ${esc((b.exercises ?? []).map((x) => [x.name, x.dose, x.rest && 'desc. ' + x.rest].filter(Boolean).join(' ')).join(', '))}</p>`).join('')}</details>` : ''}</div></label>`).join('') : '<p class="muted">Sin sesiones propuestas.</p>'}<p class="foot">Propuesta generada con IA a partir de los datos de Sensei. Revisa antes de añadir: puedes editar cada sesión después en el calendario.</p></div>`;
      } catch (e) {
        const m = String(e.message || e);
        out.innerHTML = `<p class="err">${esc(/401|x-api-key|authentication/i.test(m) ? 'Sensei no puede hablar con Claude: la clave de Claude guardada en Supabase no es válida. Hay que poner una nueva en Supabase, Edge Functions, Secrets, ANTHROPIC_API_KEY.' : /429|overloaded|529/i.test(m) ? 'Claude está saturado ahora mismo. Prueba de nuevo en un minuto.' : /credit|billing|402/i.test(m) ? 'La cuenta de Claude se ha quedado sin saldo: hay que recargarla en la consola de Anthropic.' : m)}</p>`;
        throw e;
      } finally { btn.disabled = false; }
    }); };
  },
  async signOut() { await db.signOut(); },
  async resetDemo() { db.reset(); location.reload(); },
};

boot();
