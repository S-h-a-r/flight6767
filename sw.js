// service worker: שומר את המשחק במכשיר כדי שייפתח בלי אינטרנט.
// יש רשת: תמיד מביאים מהשרת, ולכן עדכון מגיע ברענון הבא. אין צורך לשנות כאן מספר גרסה.
// אין רשת: פותחים מהעותק השמור. העותק מתחלף רק כשכל הקבצים ירדו, ולכן אף פעם לא מתערבבות שתי גרסאות.
// קובץ חדש במשחק? מוסיפים אותו לרשימה. הבדיקה tests/test_b3_offline.py נכשלת אם שוכחים.
const FILES = [
  'index.html', 'style.css', 'land.json', 'three.min.js',
  'aircraft.js', 'app.js', 'audio.js', 'battle.js', 'combat.js', 'command.js', 'daily.js', 'data.js', 'flight.js', 'fx.js', 'gpu.js', 'keys.js', 'military.js', 'rescue.js', 'save.js', 'sim.js', 'theme.js', 'tilt.js', 'trivia.js', 'view.js', 'world.js',
  'fonts/rubik-hebrew.woff2', 'fonts/rubik-latin.woff2',
  'art/ah1.webp', 'art/ah64.webp', 'art/c130.webp', 'art/f15.webp', 'art/f16.webp', 'art/f35.webp', 'art/uh60.webp', 'art/splash.webp',
  'art/k-command.webp', 'art/k-emergency.webp', 'art/k-flight.webp', 'art/k-jet.webp', 'art/k-rescue.webp', 'art/k-supply.webp',
  'art/p0.webp', 'art/p1.webp', 'art/p2.webp', 'art/p3.webp', 'art/p4.webp', 'art/p5.webp'
];
const PRE = 'flight6767-', BASE = new URL('./', self.location).href, offline = new Set(); // offline = דפים שנפתחו בלי רשת
const ours = async () => (await caches.keys()).filter(k => k.startsWith(PRE)).sort().reverse();
async function current() { for (const k of await ours()) { const c = await caches.open(k); if (await c.match('done')) return c; } return null; }
const fresh = f => fetch(BASE + f, { cache: 'no-cache' }); // no-cache = לשאול את השרת אם השתנה, גם אם מותר לשמור
const same = (a, b) => { if (a.byteLength !== b.byteLength) return false; const x = new Uint8Array(a), y = new Uint8Array(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false; return true; };

async function saveAll() {
  const got = await Promise.all(FILES.map(async f => { const r = await fresh(f); if (!r.ok) throw new Error(f + ' ' + r.status); return [f, r, await r.clone().arrayBuffer()]; }));
  const old = await current(); let changed = !old;
  if (old) for (const [f, , b] of got) { const o = await old.match(f); if (!o || !same(await o.arrayBuffer(), b)) { changed = true; break; } }
  if (!changed) return;
  const name = PRE + Date.now(), c = await caches.open(name); await Promise.all(got.map(([f, r]) => c.put(f, r))); await c.put('done', new Response('1'));
  for (const k of await ours()) if (k !== name) await caches.delete(k);
}
let job = Promise.resolve(); const queue = () => (job = job.catch(() => {}).then(saveAll));

self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(queue()); });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('message', e => { if (e.data === 'save') e.waitUntil(queue().catch(() => {})); }); // המשחק עלה תקין: זה הזמן לשמור
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || !u.href.startsWith(BASE)) return;
  const nav = e.request.mode === 'navigate', f = u.origin + u.pathname === BASE ? 'index.html' : (u.origin + u.pathname).slice(BASE.length); if (!FILES.includes(f)) return;
  const saved = async () => (await current())?.match(f);
  e.respondWith((async () => {
    if (!nav && offline.has(e.clientId)) { const r = await saved(); if (r) return r; }
    const net = fresh(f);
    try {
      if (!nav) return await net;
      // רשת תקועה: אחרי 4 שניות פותחים מהעותק השמור
      const r = await Promise.race([net, new Promise((_, no) => setTimeout(no, 4000, new Error('slow')))]); if (r.status < 500) return r; throw new Error('server');
    } catch (err) { net.catch(() => {}); const r = await saved(); if (!r) return net; if (nav) offline.add(e.resultingClientId); return r; }
  })());
});
