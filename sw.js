// מטמון קוד בלבד (לא נתונים), כדי שהאפליקציה תיפתח גם בלי קליטה.
// הנתונים עצמם במטמון של Firestore (firebase.js). בקשות ל-Firestore ול-Auth לא עוברות כאן.
const CACHE = 'monox-v2';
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
// מטמון של גרסה קודמת נמחק, כדי שלא יישארו קבצים ישנים
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
));

// גרסה אחת לכל טעינה: אם דף הבית הגיע מהמטמון (אין קליטה), כל הקבצים של אותו מסך מהמטמון;
// אם מהרשת — כולם מהרשת. אחרת בקליטה חלשה עלולים להתערבב קובץ חדש וקובץ ישן, והאפליקציה לא עולה
const fromCache = new Set();

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET') return;
  if (request.url.startsWith(SDK)) e.respondWith(cacheFirst(request));     // כתובת עם גרסה — לא משתנה
  else if (new URL(request.url).origin !== location.origin) return;
  else if (request.mode === 'navigate') e.respondWith(page(e));
  else e.respondWith(fromCache.has(e.clientId) ? cacheFirst(request) : networkFirst(request));
});

// דף הבית: רשת, ובקליטה חלשה אחרי 4 שניות מהמטמון — ואז כל המסך הזה מהמטמון
async function page(e) {
  const net = fetch(e.request, { cache: 'no-cache' }).then(keep(e.request));
  net.catch(() => {});
  try {
    const res = await Promise.race([net, new Promise((r) => setTimeout(r, 4000))]);
    if (res) return res;
  } catch { /* אין רשת */ }
  const cached = await caches.match(e.request, { ignoreSearch: true }) || await caches.match('./');
  if (!cached) return net;
  fromCache.add(e.resultingClientId);
  return cached;
}

async function cacheFirst(request) {
  return (await caches.match(request)) || fetch(request).then(keep(request));
}

// שאר הקבצים כשדף הבית הגיע מהרשת: רשת, כדי שעדכון יגיע מיד ושכל הקבצים מאותה גרסה.
// מטמון רק אם הרשת נכשלה ממש
async function networkFirst(request) {
  try {
    return await fetch(request, { cache: 'no-cache' }).then(keep(request));
  } catch {
    const cached = await caches.match(request, { ignoreSearch: true });
    if (cached) return cached;
    throw new Error('offline');
  }
}

function keep(request) {
  return (res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(request, copy)); }
    return res;
  };
}
