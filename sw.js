// מטמון קוד בלבד (לא נתונים), כדי שהאפליקציה תיפתח גם בלי קליטה.
// הנתונים עצמם במטמון של Firestore (firebase.js). בקשות ל-Firestore ול-Auth לא עוברות כאן.
const CACHE = 'monox-v1';
const SDK = 'https://www.gstatic.com/firebasejs/13.5.1/';
const SHELL = [
  './', 'index.html', 'style.css', 'manifest.json', 'icon-192.png', 'icon-512.png',
  'app.js', 'core.js', 'firebase.js', 'companies.js', 'meetings.js', 'users.js', 'backup.js', 'events.js', 'resources.js', 'rewards.js', 'performance.js', 'rotation.js', 'calendar.js', 'route.js', 'i18n.js', 'i18n-dict.js', 'audit.js', 'icons.js',
  SDK + 'firebase-app.js', SDK + 'firebase-auth.js', SDK + 'firebase-firestore.js',
];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  // מהשרת, לא ממטמון הדפדפן (GitHub Pages שומר 10 דקות) — אחרת התקנה אחרי עדכון מביאה קבצים ישנים
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))));
});
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET') return;
  if (request.url.startsWith(SDK)) e.respondWith(cacheFirst(request));     // כתובת עם גרסה — לא משתנה
  else if (new URL(request.url).origin === location.origin) e.respondWith(networkFirst(request));
});

async function cacheFirst(request) {
  return (await caches.match(request)) || fetch(request).then(keep(request));
}

// הקבצים שלנו: רשת קודם, כדי שעדכון שעלה לאתר יגיע מיד. קליטה חלשה — אחרי 4 שניות מהמטמון
async function networkFirst(request) {
  const net = fetch(request, { cache: 'no-cache' }).then(keep(request));
  net.catch(() => {}); // כשהמטמון עונה, כישלון הרשת אינו שגיאה
  try {
    const res = await Promise.race([net, new Promise((r) => setTimeout(r, 4000))]);
    if (res) return res;
  } catch { /* אין רשת — נופלים למטמון */ }
  return (await caches.match(request, { ignoreSearch: true })) || net;
}

function keep(request) {
  return (res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(request, copy)); }
    return res;
  };
}
