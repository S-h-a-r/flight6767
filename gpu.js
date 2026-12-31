// שחרור זיכרון גרפי. Three.js לא מוחק לבד גאומטריות, חומרים וטקסטורות מכרטיס המסך: צריך לבקש
// משאב משותף (keep) שייך לכמה מודלים, ולכן מודל בודד לא משחרר אותו. בסוף סצנה משחררים גם אותו (all), והוא עולה שוב רק אם יצטרכו.
// forever: טקסטורות העולם, שכל סצנה צריכה. לא משתחררות אף פעם, כדי שהטעינה תהיה מהירה
const shared = new WeakSet(), always = new WeakSet();
export function keep(x, forever) { walk(x, o => { shared.add(o); if (forever) always.add(o); }); return x; }

// עובר על כל מה ששייך ל-x: מודל, סצנה, חומר, גאומטריה, טקסטורה, או מערך ואובייקט פשוט של כאלה
function walk(x, f, seen = new Set()) {
  if (!x || typeof x !== 'object' || seen.has(x)) return; seen.add(x);
  if (x.isObject3D) { x.traverse(o => { if (o.geometry) { if (o.isSprite) shared.add(o.geometry); f(o.geometry); } walk(o.material, f, seen); if (o.isInstancedMesh) f(o); }); return; } // לכל ה-Sprite יש גאומטריה אחת משותפת
  if (x.isMaterial) { f(x); for (const v of Object.values(x)) if (v && v.isTexture) f(v); if (x.uniforms) for (const u of Object.values(x.uniforms)) if (u.value && u.value.isTexture) f(u.value); return; }
  if (x.isBufferGeometry || x.isTexture) return f(x);
  if (Array.isArray(x) || Object.getPrototypeOf(x) === Object.prototype) for (const v of Object.values(x)) walk(v, f, seen);
}
export function free(x, all = false) {
  const l = new Set(); walk(x, o => { if (!always.has(o) && (all || !shared.has(o))) l.add(o); });
  // version = 0: חומר הצללים הפנימי של Three.js זוכר את הטקסטורה האחרונה ומעלה אותה שוב אחרי השחרור. כך הוא לא יכול
  l.forEach(o => { if (o.isShaderMaterial && anchor(o)) return; o.dispose(); if (o.isTexture && !shared.has(o)) o.version = 0; });
}
// שיידר שכבר קומפל נשאר מוכן לטיסה הבאה, אחרת כל טעינה מתארכת. מספרם חסום, והם לא מחזיקים טקסטורות.
// שיידר מותאם (שמיים, עננים, אורות) נשמר לפי הקוד שלו: חומר אחד לכל קוד, בלי הטקסטורות
const codes = new Set();
function anchor(m) { const k = m.vertexShader + m.fragmentShader; if (codes.has(k)) return false; codes.add(k); for (const u of Object.values(m.uniforms)) if (u.value && u.value.isTexture) u.value = null; return true; }
const pinned = new WeakSet();
export function keepShaders(renderer) { for (const p of renderer.info.programs) if (p.type !== 'ShaderMaterial' && !pinned.has(p)) { pinned.add(p); p.usedTimes++; } }
