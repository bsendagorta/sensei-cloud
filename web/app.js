import { connect } from './data.js';
import { TEMPLATES, SESSION_TYPES, nota, fmtValue, parseValue, days, addDays, monday, todayISO, level, gapText, summary, validateSession, lowerIsBetter } from './core.js';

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
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
}
async function start() {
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
  const items = admin ? [['home', 'Equipo', 'team'], ['calendar', 'Calendario', 'cal'], ['profile', 'Perfil', 'user']] : [['athlete', 'Hoy', 'flame'], ['calendar', 'Calendario', 'cal'], ['profile', 'Perfil', 'user']];
  return `<nav class="tabbar">${items.map(([v, label, ic]) => `<button data-nav="${v}" aria-selected="${S.view === v || (v === 'home' && S.view === 'athlete' && admin)}">${icon(ic)}<span>${label}</span></button>`).join('')}</nav>`;
}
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
}

function bind() {
  app().querySelectorAll('[data-nav]').forEach((b) => (b.onclick = () => { const v = b.dataset.nav; S.view = v; if (v === 'athlete' && me.role !== 'admin') S.aid = athletes.find((a) => a.user_id === me.id)?.id ?? null; render(); }));
  app().querySelectorAll('[data-open]').forEach((b) => (b.onclick = () => { S.view = 'athlete'; S.aid = b.dataset.open; S.sub = 'hoy'; render(); }));
  app().querySelectorAll('[data-sub]').forEach((b) => (b.onclick = () => { S.sub = b.dataset.sub; render(); }));
  app().querySelectorAll('[data-week]').forEach((b) => (b.onclick = () => { S.week = addDays(S.week, Number(b.dataset.week) * 7); render(); }));
  app().querySelectorAll('[data-act]').forEach((b) => (b.onclick = () => guard(() => ACTIONS[b.dataset.act](b.dataset))));
}

// ── Equipo (admin) ──
async function viewTeam() {
  const now = todayISO(), to = addDays(now, 14);
  const cards = await Promise.all(athletes.map(async (a) => {
    const [tests, controls, sessions] = await Promise.all([db.tests(a.id), db.controls(a.id), db.sessions(a.id, now, to)]);
    const sm = summary(tests, controls, now, a.exam_date), next = sessions.find((s) => s.status === 'planned');
    const left = a.exam_date ? days(now, a.exam_date) : null;
    return `<button class="card athlete" data-open="${a.id}"><div class="a-top"><div><b>${esc(a.name)}</b><small>${esc(a.exam_name || 'Sin oposición')}${left != null ? ` · ${left} días` : ''}</small></div><span class="pill t-${tone(sm.avg)}">${sm.avg != null ? n1(sm.avg) : '—'}</span></div>
     <div class="mini-bars">${sm.rows.map((r) => `<i class="t-${tone(r.l?.nota)}" style="height:${r.l?.nota != null ? Math.max(8, (Math.min(10, r.l.nota) - 4) / 6 * 100) : 8}%" title="${esc(r.t.name)}"></i>`).join('')}</div>
     <p class="muted">${sm.weakest ? `Prioridad: ${esc(sm.weakest.t.name)} (${n1(sm.weakest.l.nota)})` : 'Sin controles todavía'}${next ? ` · Próxima: ${esc(next.name)} (${dShort(next.date)})` : ''}</p>${a.user_id ? '' : '<p class="tag">Aún no ha entrado</p>'}</button>`;
  }));
  return `<header class="top"><h1>Equipo</h1><button class="icon-btn" data-act="newAthlete" aria-label="Añadir deportista">${icon('plus')}</button></header>
  <section class="list">${cards.join('') || '<p class="muted pad">Añade tu primer deportista con el botón +. Puedes añadirte a ti mismo con tu email.</p>'}</section>`;
}

// ── Ficha de un deportista (la ve el entrenador y el propio deportista) ──
async function viewAthlete() {
  const a = athletes.find((x) => x.id === S.aid); if (!a) return '<p class="pad muted">Deportista no encontrado.</p>';
  const admin = me.role === 'admin' && a.coach_id === me.id, now = todayISO();
  const subs = [['hoy', 'Hoy'], ['cal', 'Calendario'], ['ctl', 'Controles'], ...(admin ? [['tests', 'Pruebas']] : [])];
  const head = `<header class="top">${admin ? `<button class="icon-btn" data-nav="home" aria-label="Volver">${icon('back')}</button>` : ''}<div class="grow"><h1>${esc(me.role === 'admin' ? a.name : 'Hoy')}</h1><small class="muted">${esc(cap(dLong(now)))}</small></div></header>
  <div class="seg">${subs.map(([k, l]) => `<button data-sub="${k}" aria-selected="${S.sub === k}">${l}</button>`).join('')}</div>`;
  if (S.sub === 'cal') return head + (await calendarFor([a], admin || a.user_id === me.id));
  if (S.sub === 'ctl') return head + (await controlsFor(a));
  if (S.sub === 'tests' && admin) return head + (await testsFor(a));
  const [tests, controls, sessions] = await Promise.all([db.tests(a.id), db.controls(a.id), db.sessions(a.id, now, addDays(now, 21))]);
  const sm = summary(tests, controls, now, a.exam_date), left = a.exam_date ? days(now, a.exam_date) : null;
  const lanes = sm.rows.map(({ t, l }) => !l ? `<div class="tcard"><div class="tc-top"><h3>${esc(t.name)}</h3><span class="pill">—</span></div><p class="muted">Sin medir. Meta: ${esc(fmtValue(t, t.at10))}</p></div>` :
    `<div class="tcard t-${tone(l.nota)}"><div class="tc-top"><h3>${esc(t.name)}</h3><span class="pill">${n1(Math.min(10, l.nota))}</span></div><b class="big">${esc(fmtValue(t, l.value))}</b>
     <p class="muted">${esc(gapText(t, l.value))} · meta ${esc(fmtValue(t, t.at10))}</p><div class="bar"><i style="width:${Math.max(0, Math.min(100, (Math.min(10, l.nota) - 5) / 5 * 100))}%"></i></div>
     <p class="foot">${l.estimated ? 'Estimado' : 'Control'} del ${dShort(l.date)} · ${l.onTrack === true ? '<span class="ok">al ritmo del 10</span>' : l.onTrack === false ? '<span class="no">por debajo del ritmo</span>' : 'sin tendencia medida'}${l.examNota != null && left ? ` · al examen ${n1(Math.min(10, l.examNota))}` : ''}</p></div>`).join('');
  const next = sessions.filter((s) => s.status === 'planned').slice(0, 4);
  return head + `<section class="hero card"><div><p class="muted">${esc(a.exam_name || 'Oposición')}</p><b class="huge">${left != null ? left : '—'}</b><p class="muted">días para el examen${a.exam_date ? ` · ${dShort(a.exam_date)}${a.exam_date_confirmed ? '' : ' (provisional)'}` : ''}</p></div><div class="avg"><span>Nota media</span><b>${sm.avg != null ? n1(sm.avg) : '—'}</b></div></section>
  ${sm.weakest || sm.stale.length ? `<section class="card concl">${sm.weakest ? `<p><span class="dot watch"></span><b>Prioridad:</b> ${esc(sm.weakest.t.name)} (${n1(sm.weakest.l.nota)}): ${esc(gapText(sm.weakest.t, sm.weakest.l.value).toLowerCase())} para el 10.</p>` : ''}${sm.stale.length ? `<p><span class="dot"></span><b>Toca medir:</b> ${esc(sm.stale.map((r) => r.t.name.toLowerCase()).join(', '))} (más de 3 semanas o nunca).</p>` : ''}</section>` : ''}
  <h2 class="sec">Camino al 10</h2><section class="tgrid">${lanes || '<p class="muted pad">Sin pruebas configuradas.</p>'}</section>
  <h2 class="sec">Lo siguiente</h2><section class="card">${next.length ? `<ul class="agenda">${next.map((s) => `<li data-act="editSession" data-id="${s.id}" data-aid="${a.id}"><time>${s.date === now ? 'Hoy' : s.date === addDays(now, 1) ? 'Mañana' : cap(dShort(s.date))}${s.time ? ' · ' + esc(s.time) : ''}</time><b>${esc(s.name)}</b></li>`).join('')}</ul>` : '<p class="muted">Nada planificado en las próximas 3 semanas.</p>'}</section>`;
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
  const ios = /iPhone|iPad/.test(navigator.userAgent), standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  return `<header class="top"><h1>Perfil</h1></header><section class="card"><p><b>${esc(me.name)}</b></p><p class="muted">${esc(me.email)} · ${me.role === 'admin' ? 'Entrenador (admin)' : 'Deportista'}</p></section>
  ${standalone ? '' : `<section class="card"><h2>Instálala en tu iPhone</h2><ol class="steps"><li>Abre esta página en <b>Safari</b>.</li><li>Pulsa <b>Compartir</b> (el cuadrado con la flecha).</li><li>Elige <b>Añadir a pantalla de inicio</b> y pulsa <b>Añadir</b>.</li></ol>${ios ? '' : '<p class="muted">En Android: menú ⋮ → Instalar aplicación.</p>'}</section>`}
  ${db.mode === 'demo' ? `<section class="card"><p><b>Modo de prueba</b>: sin nube configurada. Los datos solo están en este navegador.</p><button class="btn" data-act="resetDemo">Volver a los datos de ejemplo</button></section>` : ''}
  <div class="row pad"><button class="btn" data-act="signOut">Cerrar sesión</button></div>`;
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
