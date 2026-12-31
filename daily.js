// סיבות לחזור: מתנה יומית, אתגרי היום והישגים
export const GIFTS = [{ m: 1000 }, { c: 10 }, { m: 2500 }, { c: 15 }, { m: 5000 }, { c: 25 }, { m: 10000, c: 40 }];
export const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const yesterday = () => { const d = new Date(); d.setDate(d.getDate() - 1); return today(d); };

// e: סוג האירוע, f: כמה הוא מקדם
const POOL = {
  a: [{ id: 'l2', t: 'נחת בשלום פעמיים', n: 2, e: 'land', f: () => 1 }, { id: 's70', t: 'נחת בציון 70 ומעלה', n: 1, e: 'land', f: d => d.score >= 70 ? 1 : 0 }, { id: 'k800', t: 'טוס 800 ק״מ בסך הכול', n: 800, e: 'land', f: d => d.km }],
  b: [{ id: 's90', t: 'נחת בציון 90 ומעלה', n: 1, e: 'land', f: d => d.score >= 90 ? 1 : 0 }, { id: 'nt', t: 'נחת בלילה', n: 1, e: 'land', f: d => d.night ? 1 : 0 }, { id: 'ms', t: 'השלם משימת נוסעים', n: 1, e: 'land', f: d => d.mission ? 1 : 0 }, { id: 'cr', t: 'נחת עד 5 מטרים מקו האמצע', n: 1, e: 'land', f: d => d.cross <= 5 ? 1 : 0 }, { id: 'sm', t: 'נגיעה חלקה, עד 200 רגל לדקה', n: 1, e: 'land', f: d => d.fpm <= 200 ? 1 : 0 }],
  c: [{ id: 'l4', t: 'השלם 4 טיסות', n: 4, e: 'land', f: () => 1 }, { id: 'k4', t: 'טוס 4,000 ק״מ בסך הכול', n: 4000, e: 'land', f: d => d.km }, { id: 'wp', t: 'עבור את נקודות הניווט ונחת', n: 1, e: 'land', f: d => d.wps ? 1 : 0 }, { id: 'rs', t: 'השלם טיסת חילוץ', n: 1, e: 'rescue', f: () => 1, need: 'rescue' }, { id: 'g12', t: 'השמד 12 מטרות במטוס קרב', n: 12, e: 'kill', f: () => 1, need: 'fighter' }, { id: 'a3', t: 'הפל 2 מטוסי אויב', n: 2, e: 'kill', f: d => d === 'air' ? 1 : 0, need: 'fighter2' }]
};
const PAY = { a: { m: 800, c: 3 }, b: { m: 2000, c: 5 }, c: { m: 5000, c: 10 } }, BY = {};
for (const g of 'abc') POOL[g].forEach(q => { q.g = g; q.pay = PAY[g]; BY[q.id] = q; });
export const chal = id => BY[id];

export const ACH = [
  ['first', 'נחיתה ראשונה', 1, s => s.land, 500, 5], ['l10', '10 נחיתות', 10, s => s.land, 3000, 10], ['l50', '50 נחיתות', 50, s => s.land, 15000, 40],
  ['p1', 'נחיתה מושלמת, ציון 90', 1, s => s.perfect, 1500, 5], ['p10', '10 נחיתות מושלמות', 10, s => s.perfect, 10000, 30],
  ['km1', '10,000 ק״מ באוויר', 10000, s => s.km, 5000, 20], ['km2', 'סביב העולם: 40,000 ק״מ', 40000, s => s.km, 20000, 60],
  ['ap10', '10 שדות תעופה שונים', 10, s => s.codes.length, 6000, 20], ['ap30', '30 שדות תעופה שונים', 30, s => s.codes.length, 25000, 60],
  ['n5', '5 נחיתות לילה', 5, s => s.night, 4000, 15], ['w3', '3 טיסות מאתגרות', 3, s => s.wps, 4000, 15],
  ['r1', 'חילוץ ראשון', 1, s => s.rescue, 4000, 20], ['r10', '10 חילוצים', 10, s => s.rescue, 25000, 60],
  ['g50', '50 מטרות הושמדו', 50, s => s.ground, 15000, 40], ['a10', '10 מטוסי אויב הופלו', 10, s => s.air, 15000, 40], ['cl', 'משימת קרב בלי אף פגיעה', 1, s => s.clean, 8000, 25], ['boss', 'ניצחון על הנשר השחור', 1, s => s.boss, 40000, 100],
  ['civ', 'כל המטוסים האזרחיים', 6, s => s.civ, 30000, 60], ['mil', 'כל הכלים הצבאיים', 6, s => s.milN, 40000, 80], ['str', '7 ימים ברצף', 7, s => s.streak, 10000, 50]
].map(([id, t, n, f, m, c]) => ({ id, t, n, f, pay: { m, c } }));

// מצב ראשוני, גם לשמירות ישנות
export function ensure(S, open) {
  S.st = { land: S.landings || 0, perfect: S.best >= 90 ? 1 : 0, km: 0, codes: [], night: 0, wps: S.challenges || 0, rescue: 0, ground: (S.sorties || 0) * 10, air: 0, clean: 0, boss: 0, streak: 0, ...(S.st || {}) }; S.ach = S.ach || []; S.gift = S.gift || { day: '', n: 0 }; S.clvl = S.clvl || 1;
  const d = today(); if (!S.dl || S.dl.day !== d) { let h = 7; for (const c of d) h = (h * 31 + c.charCodeAt(0)) >>> 0; const ids = ['a', 'b', 'c'].map((g, i) => { const l = POOL[g].filter(q => !q.need || (q.need === 'fighter2' ? open('fighter') && S.clvl > 1 : open(q.need))); return l[(h >>> (i * 5)) % l.length].id; }); S.dl = { day: d, ids, p: [0, 0, 0], got: [false, false, false] }; }
  S.st.civ = S.owned.length; S.st.milN = S.mil.length;
}
export const giftReady = S => S.gift.day !== today();
export const giftIndex = S => !giftReady(S) ? (S.gift.n - 1) % 7 : S.gift.day === yesterday() ? S.gift.n % 7 : 0;
export function takeGift(S) { if (!giftReady(S)) return null; const i = giftIndex(S), n = S.gift.day === yesterday() ? S.gift.n + 1 : 1; S.gift = { day: today(), n }; S.st.streak = Math.max(S.st.streak, n); return GIFTS[i]; }
// מקדם אתגרים והישגים. מחזיר את שמות אלה שהושלמו עכשיו
export function track(S, e, d) {
  const out = [], T = S.st, before = ACH.map(a => a.f(T) >= a.n);
  if (e === 'land') { T.land++; T.km += Math.round(d.km); if (d.score >= 90) T.perfect++; if (d.night) T.night++; if (d.wps) T.wps++; if (!T.codes.includes(d.code)) T.codes.push(d.code); } if (e === 'rescue') T.rescue++; if (e === 'kill') T[d]++; if (e === 'clean') T.clean++; T.civ = S.owned.length; T.milN = S.mil.length;
  S.dl.ids.forEach((id, i) => { const q = BY[id]; if (q.e !== e || S.dl.p[i] >= q.n) return; S.dl.p[i] = Math.min(q.n, S.dl.p[i] + q.f(d)); if (S.dl.p[i] >= q.n) out.push('אתגר יומי: ' + q.t); });
  ACH.forEach((a, i) => { if (!before[i] && a.f(T) >= a.n) out.push('הישג: ' + a.t); }); return out;
}
export const waiting = S => (giftReady(S) ? 1 : 0) + S.dl.ids.filter((id, i) => S.dl.p[i] >= BY[id].n && !S.dl.got[i]).length + ACH.filter(a => a.f(S.st) >= a.n && !S.ach.includes(a.id)).length;
