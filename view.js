// המסך של הטלפון: לרוחב, מסך מלא, ומסך שלא נכבה בזמן טיסה. במחשב שום דבר מזה לא פעיל
const $ = id => document.getElementById(id);
export const touch = matchMedia('(pointer: coarse)').matches;
// בכמה מעלות המסך מסובב מהמצב הרגיל של המכשיר. שני הצדדים של מצב לרוחב: 90 ו-270
export const angle = () => screen.orientation?.angle ?? ((window.orientation || 0) + 360) % 360;
// לא לפי גודל החלון, כי מקלדת פתוחה מקטינה אותו
export const portrait = () => touch && (screen.orientation ? screen.orientation.type.startsWith('portrait') : innerHeight > innerWidth);

/* --- מסך מלא ונעילה לרוחב. want = השחקן ביקש מסך מלא ועוד לא ביטל --- */
const root = document.documentElement; let own = false;
export const full = {
  want: false, can: touch && !!root.requestFullscreen && document.fullscreenEnabled, get on() { return !!document.fullscreenElement; },
  async enter() { // מחזיר false אם הדפדפן סירב. המשחק ממשיך גם בלי
    if (!this.can) return false; this.want = true;
    try { if (!this.on) await root.requestFullscreen({ navigationUI: 'hide' }); } catch (e) { this.want = false; return false; }
    try { await screen.orientation.lock('landscape'); } catch (e) {} return true; // בלי נעילה נשאר המסך "סובב את הטלפון"
  },
  async exit() { this.want = false; own = true; try { await document.exitFullscreen(); } catch (e) { own = false; } }
};
// lost: יצאנו ממסך מלא בלי הכפתור שלנו (חזור, מחווה, התראה). turn: המסך הסתובב
export function initView({ lost, turn }) {
  if (!touch) return;
  document.addEventListener('fullscreenchange', () => { if (full.on) return; const o = own; own = false; if (!o && full.want) lost(); });
  document.addEventListener('click', e => { if (full.want && !full.on && !e.target.closest('[data-full]')) full.enter(); }, true); // הנגיעה הבאה מחזירה למסך מלא
  screen.orientation?.addEventListener?.('change', turn); addEventListener('orientationchange', turn); addEventListener('resize', turn);
  for (const b of document.querySelectorAll('[data-full]')) b.hidden = !full.can;
}

/* --- שהמסך לא יכבה. on = יש עכשיו טיסה שרצה. אם הדפדפן לא תומך או מסרב, ממשיכים כרגיל --- */
let lock = null, asking = false, wanted = false, retry = 0;
const drop = () => { const l = lock; lock = null; if (l && !l.released) l.release().catch(() => {}); };
export async function keepAwake(on) {
  wanted = on; if (!on) return drop(); if (lock && !lock.released || asking || !navigator.wakeLock || performance.now() < retry) return;
  asking = true; try { lock = await navigator.wakeLock.request('screen'); } catch (e) { retry = performance.now() + 10000; } asking = false; if (!wanted) drop();
}
