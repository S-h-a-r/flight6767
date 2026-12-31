// מטוסי קרב ומסוקי קרב. האף פונה ל ‎-z‎, יחידות במטרים
import * as THREE from 'three';
import { mats, tube, std, V3, loft, wing, gearLeg, wheel, propeller, buildHeli } from './aircraft.js';
import { merge, noise, seedNoise, getTextures } from './world.js';
import { keep } from './gpu.js';

const tx = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
// הסוואה: כתמים רכים, קווי פח, פסי אזהרה
function camo(cols, seed, sx, sy, lines = true) {
  return tx(1024, 512, (g, w, h) => {
    seedNoise(seed); const im = g.createImageData(w, h), C = cols.map(c => new THREE.Color(c).getHex()).map(v => [v >> 16, v >> 8 & 255, v & 255]);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const a = y / h * 6.2832, n = noise(x / w * sx + 3, Math.cos(a) * sy + 9) + noise(x / w * sx * 2.2 + 20, Math.sin(a) * sy + 40) * .55, k = n > .16 ? 1 : n < -.2 && C[2] ? 2 : 0, c = C[k], v = (Math.random() - .5) * 7, i = (y * w + x) * 4;
      im.data[i] = c[0] + v; im.data[i + 1] = c[1] + v; im.data[i + 2] = c[2] + v; im.data[i + 3] = 255;
    }
    g.putImageData(im, 0, 0); if (!lines) return;
    g.strokeStyle = 'rgba(20,25,30,.28)'; g.lineWidth = 1.2; for (let x = 30; x < w; x += 58 + (x * 7) % 40) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } for (const v of [.14, .3, .42, .58, .7, .86]) { g.beginPath(); g.moveTo(0, h * v); g.lineTo(w, h * v); g.stroke(); }
    g.fillStyle = 'rgba(20,25,30,.35)'; for (let i = 0; i < 260; i++) g.fillRect((i * 97) % w, (i * 53) % h, 2, 2);
  });
}
let RND = null;
const roundel = () => RND || (RND = keep(new THREE.MeshStandardMaterial({ transparent: true, roughness: .5, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6, map: tx(128, 128, g => { g.fillStyle = '#fff'; g.beginPath(); g.arc(64, 64, 62, 0, 7); g.fill(); g.fillStyle = '#1550c0'; for (const f of [1, -1]) { g.beginPath(); for (let i = 0; i < 3; i++) { const a = i * 2.0944 - Math.PI / 2 * f; g[i ? 'lineTo' : 'moveTo'](64 + Math.cos(a) * 50, 64 + Math.sin(a) * 50); } g.fill(); } }) })));
const mirrorZ = [false, true];
// כנף אנכית: מיפוי הטקסטורה לפי המיקום, כדי שההסוואה לא תימרח
const finW = st => { const g = wing(st, 0, 1, true), p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getZ(i) * .22, p.getY(i) * .9 + p.getX(i) * .3); return g; };

function missile(len, r, col, m) { const M = mats(), g = new THREE.Group(), a = (q, k) => { const o = new THREE.Mesh(q, k); o.castShadow = true; g.add(o); }; const w = m || std(0xe4e6e4, .45); a(new THREE.CylinderGeometry(r, r, len, 12).rotateX(Math.PI / 2), w); a(new THREE.ConeGeometry(r, len * .16, 12).rotateX(-Math.PI / 2).translate(0, 0, -len * .58), col ? std(col, .4) : M.dark); for (const z of [-len * .12, len * .4]) { a(new THREE.BoxGeometry(r * 6, .03, len * .1).translate(0, 0, z), w); a(new THREE.BoxGeometry(.03, r * 6, len * .1).translate(0, 0, z), w); } return g; }

function canopy(root, z, y, w, h, l, frame) {
  const g = loft([[0, 0, .05, .05, 2], [l * .16, .10 * h, w * .72, h * .55, 2], [l * .42, .16 * h, w, h, 2], [l * .7, .08 * h, w * .86, h * .8, 2], [l, -.12 * h, w * .3, h * .3, 2]], 28, 7);
  const o = new THREE.Mesh(g, new THREE.MeshPhysicalMaterial({ color: frame ? 0x2a1f0c : 0x101a22, roughness: .05, metalness: .75, envMapIntensity: 2.2, clearcoat: 1 })); o.position.set(0, y, z); o.castShadow = true; root.add(o);
}
function nozzle(root, x, y, z, r, A) {
  const M = mats(), o = new THREE.Mesh(new THREE.CylinderGeometry(r * .98, r * .78, r * 1.7, 24, 1, true).rotateX(-Math.PI / 2), std(0x4a4642, .42, .85, { side: THREE.DoubleSide })); o.position.set(x, y, z); o.castShadow = true; root.add(o);
  const pet = []; for (let i = 0; i < 18; i++) { const a = i / 18 * 6.2832; pet.push(new THREE.BoxGeometry(.03, .05, r * 1.5).translate(0, r * .9, 0).rotateZ(a)); } const pm = new THREE.Mesh(merge(pet), M.dark); pm.position.set(x, y, z); root.add(pm);
  const hot = new THREE.Mesh(new THREE.CircleGeometry(r * .8, 24), new THREE.MeshBasicMaterial({ color: 0x120c08 })); hot.position.set(x, y, z + r * .1); root.add(hot);
  const fl = new THREE.Group(); fl.position.set(x, y, z + r * .7); const mk = (R, L, c, op) => { const q = new THREE.Mesh(new THREE.ConeGeometry(R, L, 20, 1, true).rotateX(Math.PI / 2).translate(0, 0, L / 2), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); fl.add(q); }; mk(r * .74, r * 9, 0xff7a2a, .42); mk(r * .5, r * 6, 0xffc46a, .6); mk(r * .3, r * 4, 0xbfd8ff, .8);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: getTextures().glow, color: 0xffa040, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); sp.scale.setScalar(r * 6); fl.add(sp); fl.visible = false; root.add(fl); A.flames.push(fl); A.hot.push(hot);
}

const CAMO = { f16: [['#b9a27c', '#8a6f4e', '#7d8a5e'], 21, 4.2, .9], f15: [['#c2ab86', '#94704b', '#76875a'], 33, 4.6, 1], f35: [['#737b83', '#697178'], 5, 5, 1], uh60: null, ah1: [['#6d6a4e', '#55573f'], 8, 5, 1.2], ah64: [['#7a6f52', '#665f46'], 12, 5, 1.2] };

export function buildFighter(id, enemy) {
  const root = new THREE.Group(), M = mats(), A = root.userData = { id, flames: [], hot: [], gears: [], stores: [], elev: [], L: 15, gearH: 1.9 }, T = camo(...(enemy ? [['#34383f', '#5e1f22', '#22252a'], 9, 4, 1] : CAMO[id])), W = T.clone(); W.wrapS = W.wrapT = THREE.RepeatWrapping; W.repeat.set(.55, .09); W.needsUpdate = true;
  const rough = id === 'f35' ? .5 : .55, sk = new THREE.MeshPhysicalMaterial({ map: T, roughness: rough, metalness: .12, clearcoat: .25, clearcoatRoughness: .4 }), wm = new THREE.MeshStandardMaterial({ map: W, roughness: rough, metalness: .1 }), gray = std(id === 'f35' ? 0x5b636b : 0x8f938f, .5, .2);
  const add = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; root.add(o); return o; }, both = f => mirrorZ.forEach(f);
  const mark = (x, y, z, r) => { if (enemy) return; const o = new THREE.Mesh(new THREE.CircleGeometry(r, 28).rotateX(-Math.PI / 2), roundel()); o.position.set(x, y, z); o.rotation.y = 0; root.add(o); };
  const tail = (st) => both(m => { const p = V3((m ? -1 : 1) * st[0][0], st[0][1], st[0][2] + st[0][3] * .5), g = wing(st, 0, 1, false, m).translate(-p.x, -p.y, -p.z), o = add(g, wm, p.x, p.y, p.z); A.elev.push(o); });
  if (id === 'f16') {
    A.L = 15; add(loft([[0, -.05, .05, .05, 2], [1.0, 0, .5, .46, 2], [2.6, .08, .92, .9, 2], [4.4, .14, 1.15, 1.2, 2.1], [7.2, .1, 1.45, 1.3, 2.4], [10.5, .05, 1.35, 1.25, 2.2], [13.4, .05, 1.06, 1.06, 2]], 40, 7).translate(0, 0, -7.6), sk);
    add(loft([[0, -.72, 1.12, .62, 3], [.9, -.68, 1.2, .74, 3], [3.6, -.5, 1.24, .8, 2.8], [7.4, -.2, .9, .5, 2.4]], 32, 5).translate(0, 0, -3.7), sk); add(new THREE.CircleGeometry(.5, 28).scale(1.02, .56, 1).rotateY(Math.PI), M.black, 0, -.73, -3.72);
    canopy(root, -5.35, .52, .92, .86, 3.3, true); both(m => { const s = m ? -1 : 1; add(wing([[.42, .12, -4.6, 5.6, .02], [.95, .1, -2.4, 3.3, .025]], 0, 1, false, m), wm); add(wing([[.6, .08, -1.75, 4.6, .045], [4.75, .02, 1.35, 1.15, .04]], 0, 1, false, m), wm); const q = missile(2.9, .065, 0xc0392b); q.position.set(s * 4.86, .02, 1.5); root.add(q); for (const [x, y, z] of [[3.6, -.34, 1.2], [2.4, -.42, .7]]) { add(new THREE.BoxGeometry(.08, .3, 1.5), gray, s * x, y + .2, z); const k = missile(3.1, .11, 0x3a7d44); k.position.set(s * x, y - .08, z); root.add(k); A.stores.push(k); } add(loft([[0, 0, .05, .05], [.9, 0, .44, .44], [3.0, 0, .46, .46], [4.4, 0, .06, .06]], 20, 4), gray, s * 1.5, -.5, -1.7); add(finW([[s * .5, -.42, 3.6, 1.5, .05], [s * .72, -1.05, 4.1, .9, .05]]), wm); mark(s * 3.3, .16, 1.0, .5); });
    tail([[.55, 0, 4.4, 2.5, .04], [2.75, -.18, 6.0, .85, .035]]); add(finW([[0, .5, 2.3, 4.2, .05], [0, 1.0, 3.0, 3.3, .05], [0, 3.3, 5.3, 1.15, .045]]), wm); nozzle(root, 0, .05, 6.1, .52, A);
    leg(0, -1.0, -2.9, .85, .22, 0); both(m => leg((m ? -1 : 1) * 1.05, -.75, 1.15, 1.1, .3, m ? -1 : 1)); A.gearH = 1.85;
  } else if (id === 'f15') {
    A.L = 19.4; add(loft([[0, -.1, .06, .06, 2], [1.2, -.04, .62, .6, 2], [3.2, .1, 1.1, 1.15, 2], [5.4, .22, 1.3, 1.5, 2.1], [9.4, .22, 1.4, 1.3, 2.4], [14.0, .1, 1.0, .8, 2.4], [17.6, 0, .3, .3, 2]], 36, 7).translate(0, 0, -9.8), sk);
    both(m => { const s = m ? -1 : 1; add(loft([[0, .02, 1.0, 1.3, 7], [2.2, -.06, 1.15, 1.35, 6], [6.2, -.02, 1.35, 1.2, 4], [10.4, 0, 1.2, 1.15, 2.4], [12.2, 0, 1.06, 1.06, 2]], 32, 5).translate(s * 1.12, 0, -4.6), sk); add(new THREE.PlaneGeometry(.86, 1.14).rotateY(Math.PI), M.black, s * 1.12, .02, -4.62); add(wing([[1.35, .42, -2.9, 7.6, .045], [2.4, .42, -1.6, 6.2, .045], [6.5, .3, 2.6, 1.8, .04]], 0, 1, false, m), wm); add(finW([[s * 1.75, .4, 3.7, 3.7, .05], [s * 1.8, 1.3, 4.9, 2.6, .05], [s * 1.84, 3.6, 6.9, 1.1, .045]]), wm); nozzle(root, s * .86, 0, 7.9, .54, A); for (const [x, y, z] of [[3.3, -.35, 1.3], [2.65, -.35, 1.0], [1.25, -1.0, -1.5], [1.25, -1.0, 2.0]]) { if (x > 2) add(new THREE.BoxGeometry(.1, .62, 1.7), gray, s * 2.98, .08, 1.2); const k = missile(3.5, .115, 0x3a7d44); k.position.set(s * x, y, z); root.add(k); A.stores.push(k); } mark(s * 4.6, .54, 2.4, .65); });
    canopy(root, -7.3, .72, 1.05, 1.1, 4.4); tail([[1.7, 0, 5.1, 3.2, .04], [4.2, 0, 7.4, 1.35, .035]]); leg(0, -.45, -4.6, 1.5, .27, 0); both(m => leg((m ? -1 : 1) * 1.5, -.55, 1.7, 1.42, .38, m ? -1 : 1)); A.gearH = 1.97;
  } else {
    A.L = 15.7; add(loft([[0, .0, .06, .06, 2], [1.1, .04, .8, .55, 1.7], [2.8, .1, 1.45, 1.1, 1.7], [4.8, .14, 2.3, 1.5, 1.9], [7.6, .1, 3.2, 1.62, 2.4], [10.4, .08, 2.9, 1.5, 2.4], [12.6, .1, 1.5, 1.3, 2.1], [13.5, .1, 1.2, 1.2, 2]], 44, 7).translate(0, 0, -7.7), sk);
    both(m => { const s = m ? -1 : 1; add(loft([[0, .02, .72, 1.1, 5], [1.6, .02, 1.0, 1.25, 4], [4.4, .05, .9, 1.1, 3], [7.0, .08, .3, .4, 2]], 28, 5).translate(s * 1.18, 0, -3.5), sk); const f = add(new THREE.PlaneGeometry(.62, .96).rotateY(Math.PI), M.black, s * 1.2, .02, -3.53); f.rotation.y = s * .25; add(wing([[1.2, .18, -2.7, 6.6, .05], [5.35, .12, 1.7, 1.5, .04]], 0, 1, false, m), wm); add(finW([[s * 1.35, .5, 2.7, 3.3, .05], [s * 1.75, 1.35, 3.7, 2.3, .05], [s * 2.35, 2.75, 5.0, 1.2, .045]]), wm); mark(s * 3.6, .32, 1.4, .5); add(new THREE.BoxGeometry(.5, .4, 4.2), sk, s * 1.25, .1, 3.9); for (const [x, y, z] of [[.55, -.95, -1.6], [.55, -.95, 1.4]]) { const k = missile(3.2, .1, 0x3a7d44); k.position.set(s * x, y, z); k.visible = false; root.add(k); A.stores.push(k); } });
    canopy(root, -5.6, .52, 1.05, .9, 3.2, true); tail([[1.45, .1, 4.3, 3.2, .04], [3.45, .05, 5.9, 1.3, .035]]); nozzle(root, 0, .1, 6.2, .62, A); leg(0, -.55, -3.6, 1.3, .24, 0); both(m => leg((m ? -1 : 1) * 1.45, -.55, 1.2, 1.3, .36, m ? -1 : 1)); A.gearH = 1.85;
  }
  function leg(x, y, z, len, r, s) { const g = gearLeg(len, r, r * .62, 1); g.position.set(x, y, z); root.add(g); A.gears.push({ g, s, r }); }
  const T0 = getTextures().glow, L = (c, k, x, y, z) => { const o = new THREE.Sprite(new THREE.SpriteMaterial({ map: T0, color: c, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); o.scale.setScalar(k); o.position.set(x, y, z); root.add(o); return o; }; const wx = { f16: 4.9, f15: 6.5, f35: 5.35 }[id]; L(0xff2a1a, .8, -wx, .1, 2); L(0x20ff70, .8, wx, .1, 2);
  A.vap = wx; return root;
}
export function animateFighter(root, s, dt) { // s: thr, burner, gear, ax, ay, ground, V, store
  const A = root.userData, k = 1 - s.gear; for (const { g, s: d, r } of A.gears) { g.rotation.set(d ? k * -.5 : k * 1.5, 0, d * k * 1.45); g.visible = s.gear > .03; if (s.ground) for (const w of g.userData.wheels) w.rotation.x -= s.V / r * dt; }
  A.f = (A.f || 0) + ((s.burner ? 1 : 0) - (A.f || 0)) * Math.min(1, dt * 7); A.flames.forEach(f => { f.visible = A.f > .04; f.scale.set(1, 1, A.f * (.85 + Math.random() * .3)); f.children.forEach(c => { c.material.opacity = Math.min(.9, A.f * (c.isSprite ? .8 : .6)); }); }); A.hot.forEach(h => h.material.color.setRGB(.05 + s.thr * .9 + A.f * 2, .03 + s.thr * .28 + A.f, .02 + A.f * .4));
  A.elev.forEach((e, i) => { e.rotation.x = -(s.ay || 0) * .3 + (i ? -1 : 1) * -(s.ax || 0) * .14; }); if (s.store !== undefined) A.stores.forEach((m, i) => { m.visible = (A.id !== 'f35' || s.gear < 0) && i < s.store; });
}

export function buildAttackHeli(id, enemy) {
  if (id === 'uh60') { const h = buildHeli(); h.userData.L = 15; h.userData.id = id; return h; }
  const M = mats(), g = new THREE.Group(), ap = id === 'ah64', T = camo(...(enemy ? [['#34383f', '#5e1f22'], 9, 5, 1.2] : CAMO[id]), true), sk = new THREE.MeshStandardMaterial({ map: T, roughness: .7, metalness: .1 }), W = T.clone(); W.wrapS = W.wrapT = THREE.RepeatWrapping; W.repeat.set(.5, .2); W.needsUpdate = true; const wm = new THREE.MeshStandardMaterial({ map: W, roughness: .7 }), dk = std(0x2b2f28, .6, .25), w = ap ? 1.35 : 1.0;
  const add = (q, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(q, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  add(loft([[0, -.35, .2, .22, 2], [.7, -.3, w * .75, .8, 2.6], [2.0, -.1, w, 1.25, 3.2], [4.6, .1, w * 1.08, 1.6, 3.4], [6.6, .3, w * .95, 1.45, 3], [8.3, .5, w * .5, .8, 2.4], [13.4, .8, .3, .5, 2.2], [14.3, .85, .12, .25, 2]], 36, 6).translate(0, 0, -5.4), sk);
  const gl = new THREE.MeshPhysicalMaterial({ color: 0x121c1c, roughness: .06, metalness: .7, envMapIntensity: 2.2, clearcoat: 1 }); for (const [z, y, l] of [[-4.55, .38, 1.9], [-3.05, .82, 2.1]]) { add(loft([[0, 0, w * .4, .12, 4], [l * .3, .22, w * .8, .75, 4], [l * .75, .3, w * .84, .95, 4], [l, .18, w * .7, .6, 4]], 24, 5), gl, 0, y, z); for (const k of [.32, .72]) add(new THREE.BoxGeometry(w * .86, .05, .07), dk, 0, y + .72 + (k > .5 ? .06 : -.08), z + l * k); }
  for (const s of [-1, 1]) { add(loft([[0, 0, .5, .55, 3], [.8, 0, .74, .74, 2.6], [2.3, 0, .66, .66, 2.4], [2.9, -.03, .4, .4, 2]], 22, 4), sk, s * (w * .5 + .28), .92, -.9); add(new THREE.CircleGeometry(.24, 18).rotateY(Math.PI), M.black, s * (w * .5 + .28), .92, -.91); add(new THREE.CylinderGeometry(.24, .28, .5, 16, 1, true).rotateX(Math.PI / 2).rotateY(s * .35), M.hot, s * (w * .5 + .34), .9, 2.1);
    add(wing([[w * .45, .02, -1.5, 1.35, .13], [ap ? 2.6 : 2.1, -.06, -1.35, 1.05, .11]], 0, 1, false, s < 0), wm); const xs = ap ? [1.35, 2.25] : [1.15, 1.85]; add(new THREE.CylinderGeometry(.24, .24, 1.7, 18).rotateX(Math.PI / 2), dk, s * xs[0], -.42, -1.0); add(new THREE.CircleGeometry(.2, 18).rotateY(Math.PI), M.black, s * xs[0], -.42, -1.86); for (const a of [-.17, .17]) for (const b of [-.17, .17]) { const m = missile(1.6, .085, 0x3a7d44, dk); m.position.set(s * xs[1] + a, -.42 + b, -1.05); g.add(m); }
    if (ap) { const q = wheel(.36, .26); q.position.set(s * 1.05, -1.52, -2.1); g.add(q, tube(V3(s * .55, -.4, -1.7), V3(s * 1.0, -1.5, -2.1), .1, dk)); } else { g.add(tube(V3(s * .95, -1.72, -3.4), V3(s * .95, -1.72, .9), .06, dk), tube(V3(s * .95, -1.72, -3.4), V3(s * .95, -1.5, -3.75), .06, dk)); for (const z of [-2.4, -.1]) g.add(tube(V3(s * .4, -.6, z), V3(s * .95, -1.72, z), .055, dk)); } }
  add(new THREE.SphereGeometry(.3, 18, 12), dk, 0, -.62, -4.7); for (const a of [-.05, .05]) g.add(tube(V3(a, -.75, -3.8), V3(a, -.78, -5.7), .035, M.dark)); add(new THREE.BoxGeometry(.4, .34, .5), dk, 0, -.72, -3.7); if (ap) { add(new THREE.CylinderGeometry(.2, .24, .34, 16), dk, 0, -.2, -5.55); const q = wheel(.24, .16); q.position.set(0, -1.3, 7.4); g.add(q, tube(V3(0, .5, 7), V3(0, -1.3, 7.4), .06, dk)); }
  add(loft([[0, 0, .3, .2, 3], [.7, .1, w * .8, .6, 3], [2.4, .1, w * .7, .6, 3], [3.4, 0, .2, .2, 2]], 24, 4), sk, 0, 1.25, -1.9); add(finW([[0, .9, 7.2, 1.7, .1], [0, 2.7, 8.4, .9, .1]]), wm); for (const m of [false, true]) add(wing([[0, .85, ap ? 8.1 : 5.2, .85, .1], [1.55, .85, ap ? 8.3 : 5.3, .6, .1]], 0, 1, false, m), wm);
  add(new THREE.CylinderGeometry(.14, .19, .8, 12), M.dark, 0, 1.95, -.4); const rotor = new THREE.Group(); rotor.position.set(0, 2.36, -.4); g.add(rotor); const n = ap ? 4 : 2, bl = []; for (let i = 0; i < n; i++) bl.push(new THREE.BoxGeometry(6.7, .05, ap ? .46 : .62).translate(3.6, 0, 0).rotateY(i * Math.PI * 2 / n)); const b = new THREE.Mesh(merge(bl), M.black); b.castShadow = true; rotor.add(b, new THREE.Mesh(new THREE.CylinderGeometry(.32, .32, .24, 14), M.metal)); if (ap) { const d = new THREE.Mesh(new THREE.CylinderGeometry(.62, .62, .42, 24), sk); d.position.y = .5; d.castShadow = true; rotor.add(d); }
  const disc = new THREE.Mesh(new THREE.CircleGeometry(6.9, 48).rotateX(-Math.PI / 2), M.disc.clone()); rotor.add(disc); const tr = new THREE.Group(); tr.position.set(.3, 2.3, 8.7); g.add(tr); const tb = []; for (let i = 0; i < n; i++) tb.push(new THREE.BoxGeometry(.05, 1.2, .16).translate(0, .66, 0).rotateX(i * Math.PI * 2 / n)); tr.add(new THREE.Mesh(merge(tb), M.black));
  g.userData = { rotor, tr, disc, blades: b, gearH: ap ? 1.88 : 1.78, L: 14, id }; return g;
}
// מטוס תובלה: ארבעה מנועי מדחף וכנף עליונה
export function buildTransport() {
  const root = new THREE.Group(), A = root.userData = { id: 'c130', L: 29.8, gearH: 2.9, gears: [], props: [], flames: [], hot: [], stores: [], elev: [] }, T = camo(['#8d8f7c', '#6f735f'], 17, 5, 1.2), W = T.clone(); W.wrapS = W.wrapT = THREE.RepeatWrapping; W.repeat.set(1, .06); W.needsUpdate = true;
  const sk = new THREE.MeshStandardMaterial({ map: T, roughness: .6, metalness: .1 }), wm = new THREE.MeshStandardMaterial({ map: W, roughness: .6 }), M = mats(), add = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; root.add(o); return o; };
  add(loft([[0, -.5, .8, .7, 2], [1.2, -.25, 2.9, 2.6, 2.2], [3.2, .1, 4.1, 4.2, 2.4], [6, .2, 4.3, 4.6, 2.5], [17, .2, 4.3, 4.6, 2.5], [22, .9, 3.4, 3.2, 2.3], [28, 1.9, .7, 1.1, 2]], 36, 6).translate(0, 0, -14), sk);
  add(loft([[0, 0, 1.8, .2, 3], [.8, .4, 3, 1.3, 3], [1.9, .6, 3.4, 1.2, 3], [2.4, .7, 3.2, .4, 3]], 24, 4), M.glass, 0, 1.15, -12.6);
  for (const m of [false, true]) { const s = m ? -1 : 1; add(wing([[.4, 2.5, -3.4, 4.9, .15], [6, 2.6, -3.3, 4.7, .14], [20.2, 3.1, -1.7, 2.4, .11]], 0, 1, false, m), wm); add(wing([[.2, 2.3, 10.6, 3.6, .1], [8, 2.4, 11.8, 2, .09]], 0, 1, false, m), wm); add(loft([[0, 0, .9, .9, 3], [2, 0, 1.3, 1.5, 3], [7, 0, 1.2, 1.4, 3], [9, .2, .3, .3, 2]], 18, 4), sk, s * 2.2, -1.5, -3); for (const x of [5, 10.2]) { add(loft([[0, 0, .7, .7, 2], [.8, 0, 1.15, 1.2, 2.2], [3, 0, 1.1, 1.25, 2.2], [5, .1, .4, .4, 2]], 22, 4), sk, s * x, 2.35, -5.6); const p = propeller(2.05, 4); p.position.set(s * x, 2.35, -5.75); root.add(p); A.props.push(p); } const w = wheel(.68, .5); w.position.set(s * 2.05, -2.2, 0); const w2 = wheel(.68, .5); w2.position.set(s * 2.05, -2.2, 1.6); root.add(w, w2); const rd = new THREE.Mesh(new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2), roundel()); rd.position.set(s * 14, 3.18, -.9); root.add(rd); }
  add(finW([[0, 2, 8.6, 6.4, .1], [0, 4.5, 10.6, 4.4, .11], [0, 9.2, 12.6, 2.2, .1]]), wm); const n = wheel(.5, .4); n.position.set(0, -2.35, -10.6); root.add(n); return root;
}

/* --- מודל קל לטייסת ולאויב: כל החלקים מתמזגים לכמה גושים, כדי שהטלפון יעמוד בעשרות כלים --- */
const NPC = new Map();
export function npc(id, enemy) {
  const key = id + (enemy ? '!' : ''); if (!NPC.has(key)) {
    const heli = ['uh60', 'ah1', 'ah64'].includes(id), src = id === 'c130' ? buildTransport() : heli ? buildAttackHeli(id, enemy) : buildFighter(id, enemy), A = src.userData, skip = new Set([...(A.flames || []), ...(A.gears || []).map(g => g.g), A.rotor, A.tr].filter(Boolean)); src.updateMatrixWorld(true); const by = new Map();
    const walk = (o, inv, map) => { if (map === by && skip.has(o)) return; if (o.isMesh && o.visible) { const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld)); if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); if (!g.attributes.normal) g.computeVertexNormals(); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); if (!map.has(o.material)) map.set(o.material, []); map.get(o.material).push(g); } o.children.forEach(c => walk(c, inv, map)); };
    const out = new THREE.Group(), emit = (map, to) => { for (const [m, l] of map) { const q = new THREE.Mesh(merge(l), m); q.castShadow = m.opacity === 1; to.add(q); } }; walk(src, new THREE.Matrix4(), by); emit(by, out);
    if (heli) { const R = new Map(), g = new THREE.Group(); g.name = 'rotor'; g.position.copy(A.rotor.position); A.disc.material.opacity = .16; walk(A.rotor, new THREE.Matrix4().makeTranslation(-g.position.x, -g.position.y, -g.position.z), R); emit(R, g); out.add(g); }
    else if (id !== 'c130') { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: getTextures().glow, color: 0xffa040, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); s.scale.setScalar(2.6); s.position.set(0, 0, A.L * .47); out.add(s); }
    out.userData = { L: A.L, gearH: A.gearH }; NPC.set(key, keep(out));
  }
  const o = NPC.get(key).clone(); o.userData = { ...NPC.get(key).userData, npc: true, rotor: o.children.find(c => c.name === 'rotor') }; o.rotation.order = 'YXZ'; return o;
}

// הבוס: כנף מעופפת ענקית
export function buildBoss() {
  const root = new THREE.Group(), M = mats(), A = root.userData = { flames: [], hot: [], L: 62 }, T = camo(['#2a2d33', '#4a1a1e', '#1a1c20'], 14, 6, 1.2), W = T.clone(); W.wrapS = W.wrapT = THREE.RepeatWrapping; W.repeat.set(1, .05); W.needsUpdate = true;
  const sk = new THREE.MeshStandardMaterial({ map: T, roughness: .5, metalness: .3 }), wm = new THREE.MeshStandardMaterial({ map: W, roughness: .5, metalness: .3 }), red = new THREE.MeshBasicMaterial({ color: 0xff3a22 }), add = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; root.add(o); return o; };
  add(loft([[0, 0, .4, .3, 2], [5, .3, 6, 3, 2], [14, .8, 11, 6.4, 2.2], [30, .8, 12, 6.6, 2.4], [44, .5, 8, 4, 2.2], [52, .3, 1, .6, 2]], 40, 7).translate(0, 0, -28), sk);
  for (const m of [false, true]) { const s = m ? -1 : 1; add(wing([[3, 0, -17, 36, .11], [16, .4, -4, 21, .1], [45, 2.4, 17, 6, .08]], 0, 1, false, m), wm); add(finW([[s * 13, 2, 8, 11, .08], [s * 14.500, 6, 12, 8, .08], [s * 16, 11, 16, 4, .07]]), wm); add(finW([[s * 45, 2.2, 17, 6, .08], [s * 46.500, 6, 20, 2.400, .07]]), wm); for (const x of [8, 13.500, 19]) nozzle(root, s * x, 1, 17 + x * .12, 1.500, A); for (const [x, z] of [[9, -6], [24, 8]]) { add(new THREE.SphereGeometry(1.500, 18, 12), M.dark, s * x, -1.100, z); for (const k of [-.4, .4]) root.add(tube(V3(s * x + k, -1.500, z), V3(s * x + k, -1.900, z - 4.500), .16, M.dark)); } for (let i = 0; i < 5; i++) add(new THREE.BoxGeometry(2.600, .14, .3), red, s * (8 + i * 7.200), 1.700 + i * .1, -8 + i * 4.300); }
  add(loft([[0, 0, .3, .1, 3], [2, .5, 4.600, 1.300, 3], [5, .6, 5, 1.500, 3], [7, .3, 3, .5, 3]], 24, 5), red, 0, 3.400, -18); A.flames.forEach(f => { f.visible = true; }); A.hot.forEach(h => h.material.color.setRGB(2, .8, .3)); return root;
}
export const buildUnit = u => u.kind === 'jet' ? buildFighter(u.id) : buildAttackHeli(u.id);
export { missile };
