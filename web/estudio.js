// Inscripción pública al estudio de Sensei: datos básicos → enlazar Garmin → enlazado.
import { CONFIG } from './config.js';
const FN = `${CONFIG.supabaseUrl}/functions/v1/estudio`, KEY = 'sensei-estudio';
const $ = (s) => document.querySelector(s), root = $('#st');
const esc = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let token = null; try { token = localStorage.getItem(KEY); } catch {}
async function call(action, body = {}) {
  const r = await fetch(`${FN}?action=${action}`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: CONFIG.supabaseAnonKey }, body: JSON.stringify({ ...body, token }) });
  const d = await r.json().catch(() => ({})); if (!r.ok || d.error) throw Error(d.error || 'No se pudo completar. Prueba otra vez.'); return d;
}
const steps = (n) => `<div class="steps" aria-hidden="true">${[1, 2, 3].map((i) => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</div>`;
const busy = (f, b) => { const btn = f.querySelector('button[type=submit]'); btn.disabled = b; btn.textContent = b ? 'Un momento…' : btn.dataset.t; };

function step1() {
  root.innerHTML = `${steps(1)}<h1>Únete al estudio de Sensei</h1>
  <p class="lead">Sensei aprende de los datos de tu reloj Garmin para entender cómo responde cada deportista al entrenamiento. Solo te pedimos tu nombre, tu objetivo y enlazar tu Garmin.</p>
  <form id="f1" novalidate>
    <label>Nombre<input type="text" id="nombre" autocomplete="given-name" required maxlength="40"></label>
    <label>Apellidos<input type="text" id="apellidos" autocomplete="family-name" required maxlength="60"></label>
    <label>Objetivo<input type="text" id="objetivo" placeholder="Ironman Valencia" required maxlength="80"></label>
    <label>Fecha del objetivo<input type="text" id="fecha" inputmode="numeric" placeholder="21.10.2027" required maxlength="10"></label>
    <input class="hp" type="text" id="website" tabindex="-1" autocomplete="off" aria-hidden="true">
    <label class="check"><input type="checkbox" id="consent"> <span>Acepto que Sensei descargue y analice los datos de mi Garmin (actividades, pulso, sueño, VFC) para este estudio. Solo los ve el responsable del estudio; puedo pedir que se borren en cualquier momento.</span></label>
    <p class="err" id="e1"></p>
    <button class="btn primary" type="submit" data-t="Continuar">Continuar</button>
  </form>`;
  $('#f1').onsubmit = async (e) => { e.preventDefault(); const f = e.target; $('#e1').textContent = ''; busy(f, true);
    try { const d = await call('enroll', { nombre: $('#nombre').value, apellidos: $('#apellidos').value, objetivo: $('#objetivo').value, fecha: $('#fecha').value, consent: $('#consent').checked, website: $('#website').value });
      token = d.token; try { localStorage.setItem(KEY, token); } catch {} step2(); }
    catch (x) { $('#e1').textContent = x.message; busy(f, false); } };
}
function step2(msg = '') {
  root.innerHTML = `${steps(2)}<h1>Enlaza tu Garmin</h1>
  <p class="lead">Escribe el email y la contraseña con los que entras en Garmin Connect. Se guardan cifrados y solo se usan una vez para obtener el permiso de lectura; después la contraseña se borra.</p>
  <form id="f2"><label>Email de Garmin Connect<input type="email" id="gm" autocomplete="username" required></label>
    <label>Contraseña de Garmin Connect<input type="password" id="gp" autocomplete="current-password" required></label>
    <p class="err" id="e2">${esc(msg)}</p><button class="btn primary" type="submit" data-t="Enlazar Garmin">Enlazar Garmin</button></form>
  <p class="fine">Si tienes la verificación en dos pasos, Garmin te enviará un código y lo escribirás en la siguiente pantalla. Es una conexión no oficial: Garmin podría cortarla.</p>`;
  $('#f2').onsubmit = async (e) => { e.preventDefault(); const f = e.target; $('#e2').textContent = ''; busy(f, true);
    try { await call('garmin', { email: $('#gm').value.trim(), password: $('#gp').value }); step3(); } catch (x) { $('#e2').textContent = x.message; busy(f, false); } };
}
let timer = null;
async function step3() {
  clearTimeout(timer);
  let s; try { s = await call('status'); } catch (x) { root.innerHTML = `<h1>No encontramos tu inscripción</h1><p class="lead">${esc(x.message)}</p><button class="btn primary" id="again">Empezar de nuevo</button>`; $('#again').onclick = () => { try { localStorage.removeItem(KEY); } catch {} token = null; step1(); }; return; }
  if (!s.connected || s.status === 'error') return step2(s.status === 'error' ? s.message : '');
  if (s.status === 'ok' || s.status === 'syncing') {
    root.innerHTML = `${steps(3)}<p class="ok-big">Garmin enlazado correctamente</p><h1>Gracias, ${esc(s.name.split(' ')[0])}</h1>
    <p class="lead">Ya estás en el estudio. Sensei está descargando tu historial${s.activities ? ` (${s.activities} actividades por ahora)` : ''} y aprenderá de cada entrenamiento nuevo. No tienes que hacer nada más: sigue entrenando con tu reloj como siempre.</p>`;
    return;
  }
  if (s.status === 'mfa') {
    root.innerHTML = `${steps(2)}<h1>Código de Garmin</h1><p class="lead">Garmin te ha enviado un código de verificación por email o SMS. Escríbelo aquí en los próximos 10 minutos.</p>
    <form id="f3"><label>Código<input type="text" id="code" inputmode="numeric" autocomplete="one-time-code" maxlength="8" required></label><p class="err" id="e3"></p><button class="btn primary" type="submit" data-t="Enviar código">Enviar código</button></form>`;
    $('#code').focus();
    $('#f3').onsubmit = async (e) => { e.preventDefault(); const f = e.target; busy(f, true); try { await call('mfa', { code: $('#code').value }); waiting('Código enviado. Conectando…'); } catch (x) { $('#e3').textContent = x.message; busy(f, false); } };
    return;
  }
  if (s.status === 'mfa_expired') {
    root.innerHTML = `${steps(2)}<h1>El código no llegó a tiempo</h1><p class="lead">${esc(s.message ?? '')}</p><button class="btn primary" id="retry">Pedir un código nuevo</button>`;
    $('#retry').onclick = async () => { try { await call('retry'); waiting('Conectando con Garmin…'); } catch (x) { root.insertAdjacentHTML('beforeend', `<p class="err">${esc(x.message)}</p>`); } };
    return;
  }
  waiting(s.message || 'Conectando con Garmin…');
}
function waiting(msg) {
  root.innerHTML = `${steps(2)}<h1>Conectando con Garmin</h1><p class="lead">${esc(msg)}</p><p class="fine">Suele tardar uno o dos minutos. No cierres esta página: si Garmin pide un código, aparecerá aquí.</p>`;
  timer = setTimeout(step3, 6000);
}
token ? step3() : step1();
