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

let raw = null, base = null, live = false, silent = 0, dead = false, on = false, sens = 'mid', inv = false, side = 0, warn = () => {};
const hear = e => { if (e.beta === null || e.gamma === null || e.beta === undefined) return; raw = { b: e.beta, g: e.gamma }; live = true; };
export const tilt = {
  get on() { return on && !dead; },
  set(o) { on = touch && o.ctl !== 'stick'; sens = SENS[o.sens] ? o.sens : 'mid'; inv = !!o.inv; document.body.dataset.ctl = this.on ? 'tilt' : 'stick'; },
  retry() { dead = false; },
  start(f) { // בתחילת כל טיסה, מתוך לחיצה. f = מה להגיד אם אין חיישן
    warn = f; silent = 0; live = false; this.zero(); if (!this.on) return; addEventListener('deviceorientation', hear);
    try { window.DeviceOrientationEvent?.requestPermission?.().catch(() => {}); } catch (e) {} // באייפון צריך אישור
  },
  stop() { removeEventListener('deviceorientation', hear); },
  zero() { base = null; }, // הזווית הבאה שתימדד היא האמצע
  // g = מסך הטיסה. null = לא לגעת בהגה: אין הטיה, ההגה או המקלדת בשימוש, או טייס אוטומטי
  steer(g, dt, auto, busy) {
    if (g.wasAuto && !auto) this.zero(); g.wasAuto = auto; if (!this.on) return null;
    // מחכים למדידה ראשונה בטיסה הזאת. אם אין, אבל פעם הייתה, הטלפון פשוט לא זז (אז אין אירועים) והמדידה הישנה נכונה
    if (!live && (silent += dt) <= 1.5) return null;
    if (!raw) { dead = true; document.body.dataset.ctl = 'stick'; this.stop(); warn(window.isSecureContext ? 'לא נמצא חיישן הטיה. עברנו להגה שעל המסך' : 'הטיה עובדת רק בדף מאובטח. עברנו להגה שעל המסך'); return null; }
    const now = angle(), m = lean(raw.b, raw.g, base ? side : now);
    if (!base) { base = { ...m, r: new Smooth(0), f: new Smooth(0) }; side = now; } if (now !== side) return { x: 0, y: 0 }; // המסך התהפך, עד הכיול
    const r = base.r.next(wrap(m.roll - base.roll), dt), f = base.f.next(wrap(m.fwd - base.fwd), dt); if (auto || busy) return null;
    return { x: axis(r, ROLL * SENS[sens]), y: axis(f, PITCH * SENS[sens]) * (inv ? 1 : -1) };
  }
};
