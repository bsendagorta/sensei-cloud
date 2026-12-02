// Guarda la app (no los datos) para que abra al instante y sin cobertura. Los datos siempre vienen de la nube.
const CACHE = 'sensei-v61';
const SHELL = ['./', './index.html', './tokens.css', './style.css', './app.js', './core.js', './engine.js', './twin.js', './estudio.html', './estudio.js', './data.js', './muscles.js', './conoce.js', './config.js', './manifest.webmanifest', './icons/icon-192.png', './icons/apple-touch-icon.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // Supabase y librerías: siempre de la red.
  // Primero la red, revalidando (para recibir cada versión nueva al momento); sin conexión, lo guardado.
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request)));
});
