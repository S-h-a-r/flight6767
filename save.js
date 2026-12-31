// שמירה: בודקים תקינות, מחזיקים גיבוי תקין אחרון, ולעולם לא מוחקים עותק קיים
// KEY = השמירה. KEY_bak = השמירה התקינה הקודמת. KEY_bad_<זמן> = עותק פגום. KEY_old_<זמן> = שמירה תקינה שהוחלפה
export const KEY = 'flight6767_save_v3';
const BAK = KEY + '_bak', BAD = KEY + '_bad_', OLD = KEY + '_old_', get = k => localStorage.getItem(k), put = (k, v) => localStorage.setItem(k, v);
const keys = pre => Object.keys(localStorage).filter(k => k.startsWith(pre)), stamp = pre => { let t = Date.now(); while (get(pre + t) !== null) t++; return pre + t; };
const kind = v => Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v;

// מחזיר { data, bad }: bad = שדות מסוג לא נכון. null = אי אפשר לקרוא. שדה שחסר הוא תקין, כי שמירות ישנות קצרות יותר
function parse(raw, fresh) {
  let j; try { j = JSON.parse(raw); } catch (e) { return null; }
  if (kind(j) !== 'object' || typeof j.name !== 'string' || !j.name) return null;
  const f = fresh(), bad = Object.keys(f).filter(k => k in j && kind(j[k]) !== kind(f[k])), data = { ...f, ...j }; for (const k of bad) data[k] = f[k]; return { data, bad };
}
const good = (raw, fresh) => { const p = raw === null ? null : parse(raw, fresh); return p && !p.bad.length ? p.data : null; };
const keepBad = raw => { if (!keys(BAD).some(k => get(k) === raw)) put(stamp(BAD), raw); };

// state: ok | new | broken (צריך לשאול את השחקן) | fixed (אין גיבוי, תוקנו רק השדות הפגומים)
export function load(fresh) {
  try {
    const raw = get(KEY), d = good(raw, fresh); if (d) { if (get(BAK) === null) try { put(BAK, raw); } catch (e) {} return { state: 'ok', data: d }; }
    const any = copies(fresh).length; if (raw === null) return { state: any ? 'broken' : 'new', data: fresh() };
    try { keepBad(raw); } catch (e) {} const p = parse(raw, fresh); return p && !any ? { state: 'fixed', data: p.data } : { state: 'broken', data: fresh() };
  } catch (e) { return { state: 'new', data: fresh() }; } // אין גישה לאחסון
}
// מחזיר false רק אם אין מקום. במקרה כזה השמירה הקודמת נשארת כמו שהיא
export function store(S, fresh) {
  let raw; try { raw = get(KEY); } catch (e) { return true; }
  try {
    const next = JSON.stringify(S); if (raw === next) return true;
    if (raw !== null) { if (good(raw, fresh)) { try { put(BAK, raw); } catch (e) {} } else keepBad(raw); }
    put(KEY, next); return true;
  } catch (e) { return false; }
}
// כל העותקים התקינים שאפשר לחזור אליהם, מהחדש לישן
export function copies(fresh) {
  try { return [BAK, ...keys(OLD).sort().reverse()].map(k => ({ k, data: good(get(k), fresh), at: k === BAK ? 0 : +k.slice(OLD.length) })).filter(c => c.data); } catch (e) { return []; }
}
const keepCurrent = fresh => { const raw = get(KEY); if (raw !== null) { if (good(raw, fresh)) put(stamp(OLD), raw); else keepBad(raw); } };
export function restore(k, fresh) { try { const raw = get(k); if (raw !== get(KEY)) { keepCurrent(fresh); put(KEY, raw); } if (k !== BAK) localStorage.removeItem(k); return true; } catch (e) { return false; } }
// התחלה מחדש אחרי תקלה: הגיבוי עובר לארכיון, כדי שהמשחק החדש לא ידרוס אותו
export function archive() { try { const raw = get(BAK); if (raw !== null) { put(stamp(OLD), raw); localStorage.removeItem(BAK); } return true; } catch (e) { return false; } }
