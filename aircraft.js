// בניית המטוסים והמסוק. האף פונה ל ‎-z‎, ימין הוא ‎+x‎. יחידות במטרים.
import * as THREE from 'three';
import { merge, getTextures } from './world.js';
import { FACTORY, LIVERIES } from './data.js';
import { keep } from './gpu.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const lerp = (a, b, t) => a + (b - a) * t;
const std = (color, roughness = .5, metalness = 0, x = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...x });
let MAT = null;
function mats() {
  return MAT || (MAT = keep({
    rubber: std(0x17181a, .95), metal: std(0xc9ced3, .28, .85), strut: std(0xdde1e4, .4, .4), dark: std(0x1b1d20, .6, .3), hot: std(0x5a5450, .45, .8), glass: std(0x0e1a24, .06, .5, { envMapIntensity: 1.6 }),
    red: std(0xc0261c, .5), black: std(0x101113, .5), disc: new THREE.MeshBasicMaterial({ color: 0x2a2c2f, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
  }));
}

/* --- גוף: חתכים לאורך z. sec = [z, yמרכז, רוחב, גובה, חזקה] --- */
function loft(sec, seg = 36, sub = 6) {
  const at = (i, k) => sec[Math.max(0, Math.min(sec.length - 1, i))][k] ?? 2, R = [];
  for (let i = 0; i < sec.length - 1; i++) for (let s = 0; s < sub; s++) {
    const t = s / sub, z = lerp(at(i, 0), at(i + 1, 0), t), row = [z];
    for (let k = 1; k < 5; k++) { // הרמיט מונוטוני, כדי שלא יהיו בליטות
      const h = at(i + 1, 0) - at(i, 0), d = (at(i + 1, k) - at(i, k)) / h, dl = i ? (at(i, k) - at(i - 1, k)) / (at(i, 0) - at(i - 1, 0)) : d, dr = i < sec.length - 2 ? (at(i + 2, k) - at(i + 1, k)) / (at(i + 2, 0) - at(i + 1, 0)) : d;
      const m0 = dl * d > 0 ? 2 * dl * d / (dl + d) : 0, m1 = dr * d > 0 ? 2 * dr * d / (dr + d) : 0, t2 = t * t, t3 = t2 * t;
      const a = i === 0 && k > 1 && k < 4 ? null : m0;
      if (a === null) { row.push(lerp(at(i, k), at(i + 1, k), Math.sqrt(t * (2 - t)) * .75 + t * .25)); continue; }
      row.push((2 * t3 - 3 * t2 + 1) * at(i, k) + (t3 - 2 * t2 + t) * h * a + (-2 * t3 + 3 * t2) * at(i + 1, k) + (t3 - t2) * h * m1);
    }
    R.push(row);
  }
  R.push(sec[sec.length - 1].slice()); if (R[R.length - 1].length < 5) R[R.length - 1].push(2);
  const z0 = R[0][0], L = R[R.length - 1][0] - z0, pos = [], uv = [], idx = [];
  for (const [z, y, w, h, n] of R) for (let j = 0; j <= seg; j++) {
    const a = j / seg * Math.PI * 2, s = Math.sin(a), c = -Math.cos(a), e = 2 / n;
    pos.push(Math.sign(s) * Math.abs(s) ** e * w / 2, y + Math.sign(c) * Math.abs(c) ** e * h / 2, z); uv.push((z - z0) / L, j / seg);
  }
  for (let i = 0; i < R.length - 1; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + 1, c = a + seg + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const N = g.attributes.normal; for (let i = 0; i < R.length; i++) { const a = i * (seg + 1), b = a + seg, v = V3(N.getX(a) + N.getX(b), N.getY(a) + N.getY(b), N.getZ(a) + N.getZ(b)).normalize(); N.setXYZ(a, v.x, v.y, v.z); N.setXYZ(b, v.x, v.y, v.z); }
  return g;
}

/* --- כנף: תחנות [x,y,z של שפת ההתקפה, מיתר, עובי] , c0..c1 חלק מהמיתר --- */
const naca = x => 5 * (.2969 * Math.sqrt(x) - .126 * x - .3516 * x * x + .2843 * x ** 3 - .1036 * x ** 4);
function wing(st, c0 = 0, c1 = 1, fin = false, mirror = false) {
  const N = 12, pos = [], idx = [], uv = [], prof = [];
  for (let i = 0; i <= N; i++) { const t = i / N; prof.push([lerp(c1, c0, c0 === 0 ? 1 - (1 - t) ** 1 : t), 1]); }
  if (c0 === 0) for (let i = 0; i <= N; i++) prof[i][0] = c1 * (1 - i / N) ** 1.7;
  for (let i = 1; i <= N; i++) prof.push([prof[N - i][0], -1]);
  if (c0 > 0) prof.push([c1, 1]);
  const M = prof.length, sg = mirror ? -1 : 1;
  for (const [x, y, z, c, th] of st) for (const [p, s] of prof) {
    let t = naca(Math.min(1, p)) * th * c * s * (fin ? 1 : s > 0 ? 1.15 : .75); if (c1 < 1 && p === c1 && c0 === 0) t *= 1;
    if (fin) pos.push(x + t, y, z + p * c); else pos.push(sg * x, y + t, z + p * c); uv.push(p, x);
  }
  const flip = mirror !== fin;
  for (let i = 0; i < st.length - 1; i++) for (let j = 0; j < M - 1; j++) { const a = i * M + j, b = a + 1, c = a + M, d = c + 1; flip ? idx.push(a, c, b, b, c, d) : idx.push(a, b, c, b, d, c); }
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  // מכסים בקצוות
  const cap = (row, rev) => { const b = row * M, ps = [], u = []; for (let j = 1; j < M - 1; j++) { const tri = rev ? [0, j + 1, j] : [0, j, j + 1]; for (const k of tri) { ps.push(pos[(b + k) * 3], pos[(b + k) * 3 + 1], pos[(b + k) * 3 + 2]); u.push(0, 0); } } const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(ps, 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); q.computeVertexNormals(); return q; };
  g = merge([g, cap(0, flip), cap(st.length - 1, !flip)]); return g;
}
const stAt = (st, f) => { // תחנה בחלק f ממוטת הכנף
  const x0 = st[0][0], x1 = st[st.length - 1][0], x = lerp(x0, x1, f); for (let i = 0; i < st.length - 1; i++) if (x <= st[i + 1][0] + 1e-6) { const t = (x - st[i][0]) / (st[i + 1][0] - st[i][0]); return st[i].map((v, k) => lerp(v, st[i + 1][k], t)); } return st[st.length - 1];
};
// משטח היגוי על ציר, ממוקם כך שסיבוב הציר מזיז אותו
function surface(st, f0, f1, cut, mat, mirror, fin) {
  const a = fin ? fin[0] : stAt(st, f0), b = fin ? fin[1] : stAt(st, f1), sg = mirror ? -1 : 1;
  const A = V3((fin ? 1 : sg) * a[0], a[1], a[2] + cut * a[3]), B = V3((fin ? 1 : sg) * b[0], b[1], b[2] + cut * b[3]);
  const g = wing([a, b], cut, 1, !!fin, mirror); g.translate(-A.x, -A.y, -A.z);
  const o = new THREE.Group(), m = new THREE.Mesh(g, mat); m.castShadow = true; o.position.copy(A); o.add(m); o.userData.axis = B.clone().sub(A).normalize(); if (mirror) o.userData.axis.negate(); return o;
}

/* --- צבע הגוף --- */
function paint(type, lv, L) {
  const W = 2048, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  const { base, a, b } = lv, X = m => m / L * W;
  g.fillStyle = base; g.fillRect(0, 0, W, H);
  // v=0 בבטן, 0.25 ימין, 0.5 גב, 0.75 שמאל. הקנבס הפוך אנכית
  const sides = f => { g.save(); f(); g.restore(); g.save(); g.translate(0, H); g.scale(1, -1); f(); g.restore(); }; // f מצייר צד אחד בחצי התחתון (y גדל אל הבטן)
  const y = v => H - v * H; // v בין 0 ל 0.5
  sides(() => {
    const jet = type >= 2;
    g.fillStyle = jet ? '#aab2b9' : a; g.fillRect(0, y(jet ? .085 : .10), W, H);
    if (jet) {
      g.fillStyle = a; g.beginPath(); g.moveTo(0, y(.17)); g.bezierCurveTo(W * .3, y(.15), W * .55, y(.17), W * .74, y(.26)); g.bezierCurveTo(W * .84, y(.34), W * .9, y(.5), W * .93, y(.52)); g.lineTo(W, y(.52)); g.lineTo(W, y(.085)); g.lineTo(0, y(.085)); g.fill();
      g.fillStyle = b; g.beginPath(); g.moveTo(0, y(.185)); g.bezierCurveTo(W * .3, y(.165), W * .54, y(.185), W * .72, y(.275)); g.bezierCurveTo(W * .82, y(.35), W * .87, y(.5), W * .9, y(.52)); g.lineTo(W * .925, y(.52)); g.bezierCurveTo(W * .88, y(.44), W * .84, y(.34), W * .74, y(.26)); g.bezierCurveTo(W * .55, y(.17), W * .3, y(.15), 0, y(.17)); g.fill();
    } else {
      g.fillStyle = b; g.beginPath(); g.moveTo(0, y(.2)); g.lineTo(W * .5, y(.17)); g.lineTo(W, y(.25)); g.lineTo(W, y(.21)); g.lineTo(W * .5, y(.135)); g.lineTo(0, y(.165)); g.fill();
      g.fillStyle = a; g.beginPath(); g.moveTo(0, y(.155)); g.lineTo(W * .5, y(.125)); g.lineTo(W, y(.2)); g.lineTo(W, y(.15)); g.lineTo(W * .5, y(.10)); g.lineTo(0, y(.10)); g.fill();
    }
    // קווי חיבור עדינים
    g.strokeStyle = 'rgba(40,50,60,.16)'; g.lineWidth = 1; for (let x = 60; x < W; x += type >= 3 ? 52 : 120) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
    for (const v of [.12, .33, .42]) { g.beginPath(); g.moveTo(0, y(v)); g.lineTo(W, y(v)); g.stroke(); }
    const win = (x, v, w, h, r = 3) => { g.fillStyle = '#aeb6bc'; g.beginPath(); g.roundRect(x - 1.5, y(v) - h / 2 - 1.5, w + 3, h + 3, r); g.fill(); g.fillStyle = '#0d1822'; g.beginPath(); g.roundRect(x, y(v) - h / 2, w, h, r); g.fill(); };
    const door = (x, w) => { g.strokeStyle = 'rgba(20,28,36,.7)'; g.lineWidth = 2; g.beginPath(); g.roundRect(x, y(.335), w, y(.2) - y(.335), 5); g.stroke(); win(x + w / 2 - 3, .295, 6, 9); };
    const poly = (pts) => { g.fillStyle = '#0b151e'; g.beginPath(); pts.forEach(([m, v], i) => g[i ? 'lineTo' : 'moveTo'](X(m), y(v))); g.closePath(); g.fill(); g.strokeStyle = '#8b949b'; g.lineWidth = 2; g.stroke(); };
    if (type === 0) { poly([[1.62, .30], [2.12, .47], [2.12, .5], [1.5, .5], [1.42, .34]]); poly([[1.75, .29], [2.2, .43], [2.95, .43], [2.95, .285]]); poly([[3.05, .285], [3.05, .43], [3.75, .42], [4.05, .30]]); poly([[4.2, .31], [3.95, .41], [4.6, .39], [4.75, .33]]); }
    if (type === 1) { poly([[2.35, .32], [2.95, .47], [2.95, .5], [2.2, .5], [2.15, .36]]); poly([[2.5, .31], [3.02, .43], [3.7, .435], [3.7, .30]]); poly([[3.8, .30], [3.8, .435], [4.6, .43], [4.6, .30]]); poly([[4.7, .305], [4.7, .42], [5.3, .40], [5.45, .32]]); }
    if (type === 2) { poly([[1.55, .345], [2.2, .43], [2.35, .5], [1.75, .5], [1.45, .4]]); poly([[1.7, .335], [2.35, .42], [2.95, .40], [2.95, .335]]); for (let i = 0; i < 7; i++) win(X(4.6 + i * .95), .315, 34, 25, 11); door(X(3.35), X(.8)); }
    if (type === 3) { poly([[1.75, .345], [2.25, .415], [2.35, .5], [1.75, .5], [1.45, .41]]); poly([[1.9, .335], [2.4, .405], [3.35, .395], [3.35, .335]]); door(X(4.5), X(.9)); door(X(31.8), X(.8)); for (let i = 0; i < 48; i++) if (i !== 20) win(X(6 + i * .52), .292, 9, 14, 4); }
    if (type >= 4) { poly([[2.9, .40], [3.6, .435], [3.7, .5], [2.95, .5], [2.6, .44]]); poly([[3.05, .394], [3.7, .428], [4.7, .425], [4.7, .392]]); for (const d of [8, 17.5, 29, 40.5, 52]) door(X(d), X(1.05)); for (let i = 0; i < 88; i++) { const m = 9.6 + i * .51; if ([17.5, 29, 40.5, 52].some(d => m > d - .5 && m < d + 1.4)) continue; win(X(m), .262, 7, 11, 3); } for (let i = 0; i < (type === 5 ? 12 : 24); i++) win(X(6.2 + i * .55), .415, 7, 8, 3); }
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

/* --- חלקים משותפים --- */
function wheel(r, w) { const M = mats(), g = new THREE.Group(), t = new THREE.Mesh(new THREE.TorusGeometry(r * .72, r * .3, 10, 22).rotateY(Math.PI / 2).scale(w / (r * .6), 1, 1), M.rubber), h = new THREE.Mesh(new THREE.CylinderGeometry(r * .5, r * .5, w * .7, 14).rotateZ(Math.PI / 2), M.metal); t.castShadow = true; g.add(t, h); return g; }
const tube = (a, b, r, m) => { const d = b.clone().sub(a), o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), 10), m); o.position.copy(a).addScaledVector(d, .5); o.quaternion.setFromUnitVectors(V3(0, 1, 0), d.normalize()); o.castShadow = true; return o; };
function gearLeg(len, r, w, axles, track) { // רגל אחת, ציר הקיפול בראש
  const M = mats(), g = new THREE.Group(), wh = []; g.add(tube(V3(0, 0, 0), V3(0, -len * .55, 0), r * .24, M.strut), tube(V3(0, -len * .5, 0), V3(0, -len + r, 0), r * .15, M.metal), tube(V3(0, -len * .15, 0), V3(0, -len * .62, len * .02 - r * 1.1), r * .09, M.strut));
  const ax = axles > 1 ? [-r * 1.15, r * 1.15] : [0]; if (axles > 1) g.add(tube(V3(0, -len + r, -r * 1.3), V3(0, -len + r, r * 1.3), r * .16, M.strut));
  for (const z of ax) { if (track) { g.add(tube(V3(-track, -len + r, z), V3(track, -len + r, z), r * .12, M.strut)); for (const s of [-1, 1]) { const q = wheel(r, w); q.position.set(s * track, -len + r, z); g.add(q); wh.push(q); } } else { const q = wheel(r, w); q.position.set(0, -len + r, z); g.add(q); wh.push(q); } }
  g.userData.wheels = wh; g.userData.r = r; return g;
}
function propeller(r, n) {
  const M = mats(), g = new THREE.Group(), bl = [];
  for (let i = 0; i < n; i++) { const b = new THREE.BoxGeometry(r * .11, r * .94, .03, 1, 6), p = b.attributes.position; for (let k = 0; k < p.count; k++) { const y = (p.getY(k) / r + .47), tw = lerp(1.0, .28, y), x = p.getX(k) * (1.1 - Math.abs(y - .55) * .7), z = p.getZ(k); p.setXYZ(k, x * Math.cos(tw) - z * Math.sin(tw), p.getY(k) + r * .53, x * Math.sin(tw) + z * Math.cos(tw)); } b.computeVertexNormals(); b.rotateZ(i / n * Math.PI * 2); bl.push(b); }
  const blades = new THREE.Mesh(merge(bl), M.black); blades.castShadow = true;
  const sp = new THREE.Mesh(new THREE.SphereGeometry(r * .16, 18, 12).scale(1, 1, 1.7), M.metal);
  const dc = document.createElement('canvas'); dc.width = dc.height = 128; const x = dc.getContext('2d'), q = x.createRadialGradient(64, 64, 8, 64, 64, 64); q.addColorStop(0, 'rgba(40,42,46,.75)'); q.addColorStop(.86, 'rgba(40,42,46,.42)'); q.addColorStop(.9, 'rgba(210,190,60,.55)'); q.addColorStop(.965, 'rgba(210,190,60,.5)'); q.addColorStop(1, 'rgba(40,42,46,0)'); x.fillStyle = q; x.fillRect(0, 0, 128, 128);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(r, 40), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(dc), transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
  g.add(blades, sp, disc); g.userData = { blades, disc }; return g;
}
let FAN = null;
function nacelle(r, len, paintMat) { // מנוע סילון, הפתח ב z=0
  const M = mats(), g = new THREE.Group(), pr = [[.80, .06], [.86, 0], [.93, -.02], [1, .05], [1.06, .2], [1.08, .42], [1.0, .68], [.84, .88], [.76, .94], [.70, .94]].map(([a, z]) => new THREE.Vector2(a * r, z * len));
  const cowl = new THREE.Mesh(new THREE.LatheGeometry(pr, 40).rotateX(Math.PI / 2), paintMat); cowl.castShadow = true;
  const lip = new THREE.Mesh(new THREE.TorusGeometry(r * .93, r * .075, 12, 40), M.metal); lip.position.z = 0;
  const duct = new THREE.Mesh(new THREE.CylinderGeometry(r * .86, r * .82, len * .24, 36, 1, true).rotateX(Math.PI / 2), std(0x54595e, .5, .5, { side: THREE.BackSide })); duct.position.z = len * .12;
  if (!FAN) { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.fillStyle = '#0b0c0e'; x.fillRect(0, 0, 256, 256); x.translate(128, 128); for (let i = 0; i < 26; i++) { x.rotate(Math.PI * 2 / 26); const q = x.createLinearGradient(-9, 0, 12, 0); q.addColorStop(0, '#23272b'); q.addColorStop(.7, '#8d969d'); q.addColorStop(1, '#30353a'); x.fillStyle = q; x.beginPath(); x.moveTo(-3, 30); x.quadraticCurveTo(-14, 80, -6, 126); x.lineTo(12, 124); x.quadraticCurveTo(4, 80, 4, 30); x.fill(); } x.fillStyle = '#2b2f33'; x.beginPath(); x.arc(0, 0, 34, 0, 7); x.fill(); x.strokeStyle = '#f2f2f2'; x.lineWidth = 5; x.beginPath(); for (let a = 0; a < 8; a += .2) x.lineTo(Math.cos(a) * a * 3.4, Math.sin(a) * a * 3.4); x.stroke(); FAN = new THREE.CanvasTexture(c); keep(FAN); FAN.colorSpace = THREE.SRGBColorSpace; }
  const fan = new THREE.Mesh(new THREE.CircleGeometry(r * .83, 40).rotateY(Math.PI), std(0xffffff, .4, .4, { map: FAN })); fan.position.z = len * .2;
  const core = new THREE.Mesh(new THREE.CylinderGeometry(r * .36, r * .6, len * .34, 28, 1, true).rotateX(-Math.PI / 2), M.hot); core.position.z = len * 1.04;
  const plug = new THREE.Mesh(new THREE.ConeGeometry(r * .3, len * .3, 24).rotateX(Math.PI / 2), M.hot); plug.position.z = len * 1.18;
  const back = new THREE.Mesh(new THREE.CircleGeometry(r * .74, 32), M.dark); back.position.z = len * .9;
  g.add(cowl, lip, duct, fan, core, plug, back); g.userData = { fan }; return g;
}

const SPEC = [
  { L: 8.28, gear: 1.32, eye: [-.28, .72, -1.05], body: [[0, -.12, .62, .6, 2.4], [.35, -.1, .95, .92, 2.6], [1.45, -.05, 1.1, 1.06, 2.8], [2.05, .17, 1.12, 1.5, 3], [3.4, .18, 1.12, 1.5, 3], [4.5, .12, .9, 1.22, 2.8], [6.3, .16, .42, .62, 2.3], [8.0, .24, .1, .3, 2]] , z0: -3.0,
    wing: [[0, .93, -.75, 1.63, .13], [2.6, .97, -.75, 1.63, .13], [5.5, 1.06, -.55, 1.12, .12]], tail: [[.05, .3, 3.85, 1.0, .1], [1.72, .3, 4.1, .72, .09]], fin: [[0, .35, 3.2, 1.75, .1], [0, 1.0, 3.95, 1.12, .1], [0, 1.75, 4.45, .72, .09]] },
  { L: 9.09, gear: 1.25, eye: [-.3, .6, -.95], body: [[0, -.15, .12, .1, 2], [.5, -.12, .72, .66, 2.2], [1.5, -.05, 1.08, 1.0, 2.5], [2.8, .13, 1.2, 1.36, 2.7], [4.5, .14, 1.16, 1.34, 2.7], [6.2, .1, .78, .9, 2.4], [8.9, .16, .14, .34, 2]], z0: -3.6,
    wing: [[0, -.38, -1.15, 2.2, .15], [1.9, -.22, -.95, 1.9, .14], [5.76, .32, -.55, 1.0, .12]], tail: [[.05, .12, 4.25, 1.15, .1], [2.42, .16, 4.62, .65, .09]], fin: [[0, .3, 2.9, 2.4, .08], [0, .8, 4.0, 1.4, .1], [0, 2.0, 4.85, .72, .09]] },
  { L: 17.0, gear: 1.75, eye: [-.36, .62, -5.75], body: [[0, -.22, .1, .08, 2], [.7, -.16, .82, .7, 2.1], [2.0, -.05, 1.42, 1.32, 2.1], [3.2, .06, 1.72, 1.75, 2.1], [4.2, .08, 1.76, 1.82, 2.1], [10.4, .08, 1.76, 1.8, 2.1], [13.4, .22, 1.2, 1.25, 2], [16.4, .5, .22, .32, 2]], z0: -8.3,
    wing: [[0, -.62, -1.6, 4.0, .12], [2.0, -.52, -.55, 2.8, .115], [7.0, -.18, 1.55, 1.25, .10]], winglet: [[0, 0, 0, 1.2, .08], [.35, .45, .5, .85, .08], [.5, 1.25, 1.1, .5, .07]], tail: [[.05, 3.18, 7.35, 1.55, .09], [2.6, 3.12, 8.35, .85, .08]], fin: [[0, .7, 3.8, 4.1, .08], [0, 1.4, 5.3, 2.7, .1], [0, 3.2, 7.2, 1.75, .09]] },
  { L: 39.5, gear: 3.35, eye: [-.55, .95, -17.3], body: [[0, -.6, .1, .1, 2], [.9, -.52, 1.55, 1.45, 2], [2.4, -.2, 2.85, 2.85, 2], [4.3, .05, 3.6, 3.75, 2], [6.5, .1, 3.76, 4.0, 2], [24.5, .1, 3.76, 4.0, 2], [31, .65, 2.75, 2.9, 2], [36.2, 1.2, 1.2, 1.45, 2], [38.4, 1.4, .4, .6, 2]], z0: -19.5,
    wing: [[0, -1.35, -6.6, 9.6, .13], [5.2, -.92, -3.1, 5.6, .115], [17.0, .28, 4.0, 1.75, .10]], winglet: [[0, 0, 0, 1.7, .08], [.45, .7, .75, 1.3, .08], [.75, 2.4, 2.2, .6, .07]], tail: [[.3, 1.15, 13.8, 4.0, .1], [7.15, 1.75, 17.3, 1.5, .09]], fin: [[0, 1.7, 8.7, 8.6, .07], [0, 2.9, 12.0, 6.0, .1], [0, 8.9, 17.0, 2.2, .09]] },
  { L: 69.0, gear: 5.1, eye: [-.6, 3.6, -30.6], body: [[0, -.7, .1, .1, 2], [1.4, -.6, 2.8, 2.5, 2], [4.0, .15, 5.2, 5.6, 2.05], [7.0, .62, 6.3, 7.4, 2.1], [10, .72, 6.5, 7.7, 2.1], [20, .7, 6.5, 7.7, 2.1], [27, .05, 6.5, 6.5, 2], [46, .05, 6.5, 6.5, 2], [56, .8, 4.6, 5.0, 2], [64, 1.6, 2.0, 2.6, 2], [68, 1.9, .5, .9, 2]], z0: -33.5,
    wing: [[0, -2.3, -14, 17.5, .13], [10.5, -1.5, -5.2, 10.6, .11], [30.5, 1.1, 10.5, 4.0, .09]], winglet: [[0, 0, 0, 3.8, .07], [.5, .7, 1.2, 2.6, .07], [.95, 2.0, 2.6, 1.3, .06]], tail: [[.6, 1.6, 23.5, 7.8, .09], [11.0, 2.7, 30.6, 2.6, .08]], fin: [[0, 2.6, 15.5, 14.5, .06], [0, 4.4, 20.5, 11.0, .1], [0, 14.2, 29.5, 4.0, .09]] }
];
SPEC[5] = { ...SPEC[4], winglet: null };
export const planeSpec = id => SPEC[id];
export const gearHeight = id => SPEC[id].gear + SPEC[id].body.reduce((m, s) => s[3] > 0 ? Math.min(m, 0) : m, 0);

export function buildPlane(id, livery = 'factory', opt = {}) {
  const S = SPEC[id], M = mats(), lvO = LIVERIES.find(l => l.id === livery), lv = lvO && lvO.base ? lvO : FACTORY[id], root = new THREE.Group(), A = { surfaces: {}, gears: [], fans: [], props: [], lights: [] };
  const pm = new THREE.MeshPhysicalMaterial({ map: paint(id, lv, S.body[S.body.length - 1][0]), roughness: .34, metalness: .08, clearcoat: .6, clearcoatRoughness: .15 });
  const wm = std(id >= 2 ? '#c3cad0' : lv.base, .36, id >= 2 ? .35 : .05), fm = std(lv.a, .34, .08), em = std(id >= 2 ? lv.base : lv.base, .32, .1), add = (g, m) => { const o = new THREE.Mesh(g, m); o.castShadow = true; o.receiveShadow = true; root.add(o); return o; };
  add(loft(S.body, 40, id >= 3 ? 7 : 6).translate(0, 0, S.z0), pm);
  // כנפיים, מדפים ומאזנות
  for (const mir of [false, true]) {
    add(wing(S.wing, 0, .74, false, mir), wm);
    const n = mir ? 'L' : 'R', f0 = id === 0 ? .11 : .13, fl = surface(S.wing, f0, .58, .72, wm, mir), al = surface(S.wing, .60, .95, .72, wm, mir), tipA = stAt(S.wing, .95), rootA = stAt(S.wing, f0);
    root.add(fl, al); A.surfaces['flap' + n] = fl; A.surfaces['ail' + n] = al;
    add(wing([tipA, S.wing[S.wing.length - 1]], .72, 1, false, mir), wm); add(wing([S.wing[0], rootA], .72, 1, false, mir), wm);
    if (S.winglet) { const t = S.wing[S.wing.length - 1]; add(wing(S.winglet.map(w => [t[0] + w[0], t[1] + w[1], t[2] + w[2] + (t[3] - S.winglet[0][3]) * .6, w[3], w[4]]), 0, 1, false, mir), fm); }
    add(wing(S.tail, 0, .7, false, mir), id >= 2 ? wm : wm); const el = surface(S.tail, .04, .98, .68, wm, mir); root.add(el); A.surfaces['el' + n] = el;
    if (id === 0) root.add(tube(V3((mir ? -1 : 1) * .5, -.42, -.15), V3((mir ? -1 : 1) * 2.6, .93, -.1), .045, wm));
    if (id >= 3) for (const f of id === 3 ? [.25, .42, .56] : [.2, .33, .46, .57]) { const s = stAt(S.wing, f), o = add(new THREE.SphereGeometry(1, 12, 10).scale(id === 3 ? .18 : .3, id === 3 ? .24 : .42, s[3] * .3), wm); o.position.set((mir ? -1 : 1) * s[0], s[1] - (id === 3 ? .28 : .5), s[2] + s[3] * .82); }
  }
  const fTop = S.fin[2], fMid = S.fin[1]; add(wing(S.fin, 0, .68, true), fm); const rd = surface(null, 0, 0, .66, fm, false, [fMid.map((v, i) => i === 1 ? v + (fTop[1] - fMid[1]) * .02 : v), fTop]); root.add(rd); A.surfaces.rud = rd;
  add(wing([S.fin[0], fMid], .68, 1, true), fm);
  if (id >= 3) { const b = add(new THREE.SphereGeometry(1, 24, 16).scale(id === 3 ? 1.75 : 3.0, id === 3 ? .75 : 1.3, id === 3 ? 6.6 : 11), em); b.position.set(0, id === 3 ? -1.7 : -2.75, id === 3 ? -1.6 : -3); }
  // מנועים
  if (id <= 1) {
    const spots = id === 0 ? [[0, -.1, -3.12]] : [[-1.72, .05, -2.32], [1.72, .05, -2.32]];
    for (const [x, y, z] of spots) {
      if (id === 1) { add(loft([[0, 0, .5, .5, 2.2], [.35, 0, .78, .74, 2.6], [1.5, -.02, .82, .8, 2.6], [2.8, -.04, .6, .5, 2.2], [3.6, -.05, .1, .1, 2]], 24, 5).translate(x, y - .1, z + .1), em); }
      const p = propeller(id === 0 ? .95 : .98, id === 0 ? 2 : 3); p.position.set(x, y - (id ? .1 : 0), z - .06); root.add(p); A.props.push(p);
      for (const s of [-1, 1]) { const o = add(new THREE.CylinderGeometry(.13, .13, .04, 14).rotateX(Math.PI / 2), M.dark); o.position.set(x + s * .2, y - .1 - (id ? .02 : .02), z + (id ? .1 : .13)); }
    }
  } else {
    const spots = id === 2 ? [[-1.5, .62, 2.6], [1.5, .62, 2.6]] : id === 3 ? [[-4.85, -1.95, -7.3], [4.85, -1.95, -7.3]] : [[-20.6, -1.95, -1.2], [-11.7, -3.15, -9.2], [11.7, -3.15, -9.2], [20.6, -1.95, -1.2]];
    const r = id === 2 ? .52 : id === 3 ? 1.02 : 1.38, len = id === 2 ? 2.5 : id === 3 ? 3.7 : 5.2;
    for (const [x, y, z] of spots) {
      const e = nacelle(r, len, id >= 4 || id === 3 ? em : fm); e.position.set(x, y, z); root.add(e); A.fans.push(e.userData.fan);
      if (id === 2) add(new THREE.BoxGeometry(.8, .16, 1.5), em).position.set(x * .66, y - .05, z + 1.2);
      else { const w = stAt(S.wing, Math.abs(x) / S.wing[S.wing.length - 1][0]), py = new THREE.Shape(); const yT = w[1] - y, zW = w[2] - z; py.moveTo(len * .22, r * .85); py.lineTo(zW + w[3] * .55, yT - .1); py.lineTo(zW + .1, yT + .1); py.lineTo(len * .3, r * 1.18); add(new THREE.ExtrudeGeometry(py, { depth: r * .24, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(x + r * .12, y, z), em); }
    }
  }
  // כני נסע
  const H = S.gear, G = (leg, x, y, z, ax, ang) => { leg.position.set(x, y, z); root.add(leg); A.gears.push({ leg, ax, ang }); };
  if (id === 0) {
    G(gearLeg(1.05, .19, .13, 1), 0, -.27, -2.35, 'x', 0); const l = new THREE.Group(); root.add(l);
    for (const s of [-1, 1]) { root.add(tube(V3(s * .35, -.55, .35), V3(s * 1.2, -1.12, .4), .05, wm)); const w = wheel(.21, .15); w.position.set(s * 1.26, -1.11, .4); root.add(w); const f = add(new THREE.SphereGeometry(1, 16, 12).scale(.13, .19, .42), wm); f.position.set(s * 1.26, -1.02, .42); }
    const f = add(new THREE.SphereGeometry(1, 16, 12).scale(.13, .19, .4), wm); f.position.set(0, -1.04, -2.32); void l;
  } else if (id === 1) { G(gearLeg(.95, .2, .13, 1), 0, -.3, -2.6, 'x', -1.5); for (const s of [-1, 1]) G(gearLeg(.93, .24, .16, 1), s * 1.55, -.32, .25, 'z', s * 1.5); }
  else if (id === 2) { G(gearLeg(1.05, .23, .12, 1, .13), 0, -.7, -5.3, 'x', -1.5); for (const s of [-1, 1]) G(gearLeg(1.12, .3, .15, 1, .19), s * 1.42, -.63, .75, 'z', s * 1.45); }
  else if (id === 3) { G(gearLeg(1.75, .36, .2, 1, .23), 0, -1.6, -15.2, 'x', -1.5); for (const s of [-1, 1]) G(gearLeg(1.95, .55, .36, 1, .42), s * 2.85, -1.4, .7, 'z', s * 1.45); }
  else { G(gearLeg(2.7, .6, .36, 1, .44), 0, -2.4, -25.6, 'x', -1.5); for (const s of [-1, 1]) { G(gearLeg(3.0, .62, .44, 2, .56), s * 5.5, -2.1, -.4, 'z', s * 1.45); G(gearLeg(2.9, .62, .44, 2, .56), s * 1.9, -2.2, 2.9, 'x', -1.5); } }
  // אורות
  const T = getTextures().glow, spr = (c, s, p, kind) => { const o = new THREE.Sprite(new THREE.SpriteMaterial({ map: T, color: c, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); o.scale.setScalar(s); o.position.set(...p); o.userData = { kind, s }; root.add(o); A.lights.push(o); };
  const tp = S.wing[S.wing.length - 1], k = Math.sqrt(S.L) * .22;
  spr(0xff2a1a, k, [-tp[0] - .1, tp[1], tp[2]], 'nav'); spr(0x20ff70, k, [tp[0] + .1, tp[1], tp[2]], 'nav'); spr(0xffffff, k, [0, S.body[S.body.length - 1][1], S.z0 + S.L], 'nav');
  spr(0xffffff, k * 2.6, [-tp[0], tp[1] + .1, tp[2] + tp[3]], 'strobe'); spr(0xffffff, k * 2.6, [tp[0], tp[1] + .1, tp[2] + tp[3]], 'strobe'); spr(0xff3020, k * 1.9, [0, id >= 3 ? (id === 3 ? 2.15 : 4.7) : id === 0 ? 1.95 : 1.1, id >= 3 ? -2 : id === 0 ? 4.6 : 1], 'beacon');
  for (const s of [-1, 1]) spr(0xfff4d8, k * 2.4, [s * (id < 2 ? 1.4 : id === 2 ? 1.2 : id === 3 ? 2.4 : 4), id === 0 ? .9 : id < 3 ? -.4 : -1.2, id === 0 ? -.8 : id < 3 ? -1.4 : id === 3 ? -5.8 : -12], 'land');
  root.userData = A; root.userData.gearH = H; root.userData.eye = S.eye; root.userData.id = id;
  if (opt.static) { root.updateMatrixWorld(true); A.gears = []; }
  return root;
}

const Q = new THREE.Quaternion();
export function animatePlane(root, s, dt, night) { // s: מצב הסימולציה
  const A = root.userData, f = A.surfaces, set = (o, a) => o && o.quaternion.setFromAxisAngle(o.userData.axis, a);
  A.ax = (A.ax || 0) + ((s.sx || 0) - (A.ax || 0)) * Math.min(1, dt * 8); A.ay = (A.ay || 0) + ((s.sy || 0) - (A.ay || 0)) * Math.min(1, dt * 8);
  // ציר הכנף הימנית פונה ימינה: זווית חיובית מורידה את השפה האחורית
  const fl = s.flapPos * .68; set(f.flapR, fl); set(f.flapL, fl); const sp = s.spoil || (s.touch && s.ground && s.V > 8);
  set(f.ailR, -A.ax * .35 - (sp ? .3 : 0)); set(f.ailL, A.ax * .35 - (sp ? .3 : 0)); set(f.elR, -A.ay * .4); set(f.elL, -A.ay * .4); set(f.rud, -A.ax * .25);
  for (const g of A.gears) { const k = 1 - s.gearPos; g.leg.rotation[g.ax] = g.ang * k; g.leg.visible = s.gearPos > .02 || !g.ang; if (s.ground) for (const w of g.leg.userData.wheels) w.rotation.x -= s.V / g.leg.userData.r * dt; }
  s.engines.forEach((e, i) => {
    if (A.fans[i]) A.fans[i].rotation.z += Math.min(e.n * 40, 17) * dt;
    if (A.props[i]) { const p = A.props[i], w = e.n * 1.0; p.rotation.z += Math.min(w * 70, 23) * dt; p.userData.disc.material.opacity = Math.min(1, Math.max(0, (w - .1) * 5)) * .55; p.userData.blades.visible = w < .24; }
  });
  A.tm = (A.tm || 0) + dt; const st = (A.tm % 1.15) < .06 || (A.tm % 1.15 > .16 && A.tm % 1.15 < .21), bc = (A.tm % 1.3) < .16, on = s.battery;
  for (const l of A.lights) { const kd = l.userData.kind; l.visible = on && (kd === 'nav' ? s.lights || night : kd === 'strobe' ? st && (s.lights || !s.ground) : kd === 'beacon' ? bc && s.running > 0 : s.lights); l.material.opacity = kd === 'nav' ? .8 : kd === 'land' ? .75 : 1; }
}
export function planeQuat(q, psi, th, phi) { return q.setFromEuler(_e.set(th, -psi, -phi, 'YXZ')); }
const _e = new THREE.Euler(); void Q;

/* --- מסוק חילוץ --- */
export function buildHeli() {
  const M = mats(), g = new THREE.Group(), body = std(0x3f5a45, .55, .15), dk = std(0x263229, .6, .2), add = (geo, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; g.add(o); return o; };
  add(loft([[0, -.35, .2, .2, 2], [.8, -.2, 1.7, 1.5, 2.3], [2.2, .1, 2.35, 2.2, 2.8], [5.2, .15, 2.4, 2.3, 3], [7.2, .35, 1.7, 1.7, 2.6], [9, .75, .75, .85, 2.2], [14.2, 1.15, .4, .55, 2], [15, 1.2, .1, .2, 2]], 32, 6).translate(0, 0, -5.2), body);
  add(loft([[0, .28, .9, .3, 2.2], [.6, .5, 1.75, 1.0, 2.3], [1.35, .72, 2.1, 1.15, 2.6], [1.9, .72, 2.1, 1.05, 2.8]], 28, 5).translate(0, 0, -4.72), M.glass);
  for (const s of [-1, 1]) { for (const z of [-2.35, -.95]) add(new THREE.BoxGeometry(.06, .75, 1.05), M.glass, s * 1.19, .5, z); add(new THREE.CylinderGeometry(.42, .46, 2.7, 18).rotateX(Math.PI / 2), dk, s * .62, 1.55, -.3); add(new THREE.CylinderGeometry(.3, .3, .1, 18).rotateX(Math.PI / 2), M.hot, s * .62, 1.55, 1.08);
    add(wing([[1.1, -.1, -1.3, 1.2, .12], [2.6, -.2, -1.2, 1.0, .1]], 0, 1, false, s < 0), dk); for (const x of [1.75, 2.45]) { add(new THREE.CylinderGeometry(.13, .13, 1.9, 12).rotateX(Math.PI / 2), M.strut, s * x, -.45, -.8); add(new THREE.ConeGeometry(.13, .4, 12).rotateX(-Math.PI / 2), M.red, s * x, -.45, -1.95); }
    const w = wheel(.34, .26); w.position.set(s * 1.45, -1.55, -2.2); g.add(w, tube(V3(s * .8, -.7, -1.9), V3(s * 1.4, -1.55, -2.2), .09, M.strut)); }
  const tw = wheel(.26, .2); tw.position.set(0, -1.62, 3.2); g.add(tw, tube(V3(0, -.3, 3), V3(0, -1.55, 3.2), .08, M.strut));
  add(new THREE.BoxGeometry(1.15, .55, 3.2), body, 0, 1.75, -.2);
  add(wing([[0, 1.1, 8.3, 1.7, .1], [0, 3.1, 9.3, .9, .1]], 0, 1, true), body); add(wing([[0, 1.2, 8.1, .9, .1], [1.7, 1.2, 8.3, .7, .1]], 0, 1, false, false), body); add(wing([[0, 1.2, 8.1, .9, .1], [1.7, 1.2, 8.3, .7, .1]], 0, 1, false, true), body);
  add(new THREE.CylinderGeometry(.16, .2, .9, 12), M.dark, 0, 2.35, -.4);
  const rotor = new THREE.Group(); rotor.position.set(0, 2.8, -.4); g.add(rotor); const bl = []; for (let i = 0; i < 4; i++) bl.push(new THREE.BoxGeometry(7.4, .05, .42).translate(3.95, 0, 0).rotateY(i * Math.PI / 2)); const b = new THREE.Mesh(merge(bl), M.black); b.castShadow = true; rotor.add(b, new THREE.Mesh(new THREE.CylinderGeometry(.35, .35, .25, 14), M.metal));
  const disc = new THREE.Mesh(new THREE.CircleGeometry(7.6, 48).rotateX(-Math.PI / 2), M.disc.clone()); rotor.add(disc);
  const tr = new THREE.Group(); tr.position.set(.38, 2.5, 9.7); g.add(tr); const tb = []; for (let i = 0; i < 4; i++) tb.push(new THREE.BoxGeometry(.05, 1.35, .17).translate(0, .75, 0).rotateX(i * Math.PI / 2)); tr.add(new THREE.Mesh(merge(tb), M.black));
  g.userData = { rotor, tr, disc, blades: b, gearH: 1.9 }; return g;
}
export { mats, tube, std, V3, loft, wing, gearLeg, wheel, propeller };
