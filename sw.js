// 인터넷 없이도 열리도록 파일을 보관하고, 연결되면 새 버전을 받아 다음 실행에 쓴다.
const C = 'salary-app-v1', FILES = ['./', 'store.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-180.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('salary-app-') && k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  const key = e.request.mode === 'navigate' ? './' : e.request;
  const net = caches.open(C).then(async c => { const r = await fetch(e.request, { cache: 'no-cache' }); if (r.ok) await c.put(key, r.clone()); return r; });
  e.waitUntil(net.catch(() => {}));
  e.respondWith(caches.open(C).then(c => c.match(key)).then(r => r || net));
});
