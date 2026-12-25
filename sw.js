// 앱 파일을 한 묶음으로 보관해 인터넷 없이도 연다. 파일을 고칠 때마다 V를 올려야 휴대폰에 새 버전이 간다.
const V = 4, C = 'salary-app-v' + V, FILES = ['./', 'store.js', 'scan.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-180.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('salary-app-') && k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  // 글자 인식 파일은 커서 처음 쓸 때만 받아 따로 보관한다. 파일을 바꾸면 이름(v1)도 올린다.
  if (e.request.url.startsWith(self.registration.scope + 'ocr/')) {
    e.respondWith(caches.open('salary-ocr-v1').then(async c => {
      const hit = await c.match(e.request.url); if (hit) return hit;
      const r = await fetch(e.request); if (r.status === 200) await c.put(e.request.url, r.clone()); return r;
    }));
    return;
  }
  e.respondWith(caches.open(C).then(c => c.match(e.request.mode === 'navigate' ? './' : e.request)).then(r => r || fetch(e.request)));
});
