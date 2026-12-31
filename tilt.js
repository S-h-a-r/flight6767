// הטלפון הוא ההגה: מהחיישן אל שני מספרים בין -1 ל-1. x ימינה = גלגול ימינה, y חיובי = אף למעלה
import { angle, touch } from './view.js';
const D = Math.PI / 180, wrap = a => ((a + 180) % 360 + 360) % 360 - 180, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const DEAD = 2, ROLL = 25, PITCH = 18, SENS = { low: 1.4, mid: 1, high: .7 }; // מעלות. רגישות גבוהה = צריך להטות פחות

// beta ו-gamma קופצות כשהטלפון עומד לרוחב, אבל יחד הן נותנות חץ אחד שמראה איפה "למעלה", והוא זז חלק.
// את החץ מסובבים לפי צד המסך, ומודדים בו שתי זוויות: כמה צד ימין נמוך, וכמה המסך נשען קדימה
export function lean(beta, gamma, side) {
  const b = beta * D, g = gamma * D, a = side * D, X = -Math.cos(b) * Math.sin(g), Y = Math.sin(b), Z = Math.cos(b) * Math.cos(g);
  const x = X * Math.cos(a) - Y * Math.sin(a), y = X * Math.sin(a) + Y * Math.cos(a);
  return { roll: Math.asin(clamp(-x, -1, 1)) / D, fwd: Math.atan2(Z, y) / D };
}
// אזור מת, ואחריו עלייה מאפס בלי קפיצה עד הגה מלא
export const axis = (deg, max) => Math.sign(deg) * clamp((Math.abs(deg) - DEAD) / (max - DEAD), 0, 1);
// החלקה שמשתנה: יד יציבה = חזקה, תנועה מהירה = כמעט אין, ולכן לא מרגישים השהיה (One Euro filter)
export class Smooth {
  constructor(v) { this.v = this.p = v; this.d = 0; }
  next(v, dt) { const k = f => 1 / (1 + 1 / (2 * Math.PI * f * dt)); this.d += ((v - this.p) / dt - this.d) * k(2); this.p = v; return this.v += (v - this.v) * k(2.5 + .15 * Math.abs(this.d)); }
}

const EASE = 1; // שניות עד שליטה מלאה: בתחילת טיסה, אחרי השהיה וכשהטייס האוטומטי מתנתק
// zero = הזווית שבה המטוס ישר, [גלגול, קדימה]. 0,0 = טלפון זקוף לרוחב, המסך מולך. משתנה רק בכפתור "כייל מחדש"
let raw = null, zero = [0, 0], flt = null, soft = 0, live = false, silent = 0, dead = false, on = false, sens = 'mid', inv = false, side = 0, warn = () => {};
const hear = e => { if (e.beta === null || e.gamma === null || e.beta === undefined) return; raw = { b: e.beta, g: e.gamma }; live = true; };
export const tilt = {
  get on() { return on && !dead; },
  get moved() { return !!(zero[0] || zero[1]); }, // השחקן כייל לזווית משלו
  get hold() { return this.on ? `<p class="hold">${this.moved ? 'החזק את הטלפון בזווית שכיילת' : 'החזק את הטלפון זקוף, עם המסך מולך'}</p>` : ''; },
  set(o) { on = touch && o.ctl !== 'stick'; sens = SENS[o.sens] ? o.sens : 'mid'; inv = !!o.inv; zero = Array.isArray(o.tz) && o.tz.length === 2 && o.tz.every(Number.isFinite) ? o.tz : [0, 0]; document.body.dataset.ctl = this.on ? 'tilt' : 'stick'; },
  retry() { dead = false; },
  start(f) { // בתחילת כל טיסה, מתוך לחיצה. f = מה להגיד אם אין חיישן
    warn = f; silent = 0; live = false; this.gentle(); if (!this.on) return; addEventListener('deviceorientation', hear);
    try { window.DeviceOrientationEvent?.requestPermission?.().catch(() => {}); } catch (e) {} // באייפון צריך אישור
  },
  stop() { removeEventListener('deviceorientation', hear); },
  gentle() { flt = null; soft = 0; }, // השליטה חוזרת בהדרגה, בלי קפיצה. נקודת האפס לא זזה
  calibrate() { if (!this.on || !raw) return null; const m = lean(raw.b, raw.g, angle()); flt = null; return [m.roll, m.fwd].map(v => Math.round(v * 10) / 10); }, // הזווית של עכשיו, לשמירה ב-tz
  // g = מסך הטיסה. null = לא לגעת בהגה: אין הטיה, ההגה או המקלדת בשימוש, או טייס אוטומטי
  steer(g, dt, auto, busy) {
    if (g.wasAuto && !auto) this.gentle(); g.wasAuto = auto; if (!this.on) return null;
    // מחכים למדידה ראשונה בטיסה הזאת. אם אין, אבל פעם הייתה, הטלפון פשוט לא זז (אז אין אירועים) והמדידה הישנה נכונה
    if (!live && (silent += dt) <= 1.5) return null;
    if (!raw) { dead = true; document.body.dataset.ctl = 'stick'; this.stop(); warn(window.isSecureContext ? 'לא נמצא חיישן הטיה. עברנו להגה שעל המסך' : 'הטיה עובדת רק בדף מאובטח. עברנו להגה שעל המסך'); return null; }
    const now = angle(), m = lean(raw.b, raw.g, now), a = wrap(m.roll - zero[0]), b = wrap(m.fwd - zero[1]);
    if (now !== side) { side = now; this.gentle(); } // המסך התהפך
    if (!flt) flt = { r: new Smooth(a), f: new Smooth(b) }; const r = flt.r.next(a, dt), f = flt.f.next(b, dt); if (auto || busy) return null;
    soft = Math.min(1, soft + dt / EASE); const k = soft * soft * (3 - 2 * soft);
    return { x: k * axis(r, ROLL * SENS[sens]), y: k * axis(f, PITCH * SENS[sens]) * (inv ? 1 : -1) };
  }
};
