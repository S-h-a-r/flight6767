// העולם: שמיים, שטח, ים, עננים, שדות תעופה
import * as THREE from 'three';
import { travel, bearing, kmBetween } from './data.js';
import { rwyLocal, rwyPoint, clamp } from './sim.js';
import { free, keep, keepShaders } from './gpu.js';

const smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
const mix = (a, b, t) => a + (b - a) * t;

/* ---------- רעש ---------- */
export function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const P = new Uint8Array(512), GX = new Float32Array(256), GY = new Float32Array(256);
export function seedNoise(seed) {
  const r = rng(seed), p = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) P[i] = p[i & 255];
  for (let i = 0; i < 256; i++) { const a = r() * 6.2832; GX[i] = Math.cos(a); GY[i] = Math.sin(a); }
}
export function noise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, X = xi & 255, Y = yi & 255;
  const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10), v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
  const a = P[P[X] + Y], b = P[P[X + 1] + Y], c = P[P[X] + Y + 1], d = P[P[X + 1] + Y + 1];
  const n0 = GX[a] * xf + GY[a] * yf, n1 = GX[b] * (xf - 1) + GY[b] * yf, n2 = GX[c] * xf + GY[c] * (yf - 1), n3 = GX[d] * (xf - 1) + GY[d] * (yf - 1);
  return (n0 + (n1 - n0) * u + (n2 + (n3 - n2) * u - n0 - (n1 - n0) * u) * v) * 1.5;
}

/* ---------- טקסטורות ---------- */
const canvas = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); return c; };
function tex(c, rep, srgb = true) {
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}
function grain(ctx, w, h, amt, r) {
  const d = ctx.getImageData(0, 0, w, h), a = d.data;
  for (let i = 0; i < a.length; i += 4) { const n = (r() - .5) * amt; a[i] += n; a[i + 1] += n; a[i + 2] += n; }
  ctx.putImageData(d, 0, 0);
}
let TX = null;
function textures() {
  if (TX) return TX;
  const r = rng(77);
  // חלקות חקלאיות, דרכים ושדרות עצים. נחתך מחדש עד שמגיעים לגודל של שדה
  const farm = canvas(1024, 1024, (g, w) => {
    const cols = ['#6f7d3c', '#7f8a45', '#8f9650', '#5d7236', '#a39a5a', '#8b7a4b', '#69803f', '#b0a566', '#566b33', '#7b6a43', '#738f48'];
    g.fillStyle = '#6d7a3e'; g.fillRect(0, 0, w, w);
    const cut = (x, y, W, H, d) => {
      if (d > 2 && (W < 130 || H < 130 || r() < .12)) {
        g.save(); g.beginPath(); g.rect(x, y, W, H); g.clip();
        g.fillStyle = cols[Math.floor(r() * cols.length)]; g.fillRect(x, y, W, H);
        const v = r() < .5, st = 3 + r() * 4; g.strokeStyle = r() < .5 ? 'rgba(0,0,0,.10)' : 'rgba(255,255,220,.10)'; g.lineWidth = 1.4;
        for (let i = 0; i < Math.max(W, H); i += st) { g.beginPath(); if (v) { g.moveTo(x + i, y); g.lineTo(x + i, y + H); } else { g.moveTo(x, y + i); g.lineTo(x + W, y + i); } g.stroke(); }
        for (let i = 0; i < 5; i++) { g.fillStyle = `rgba(${r() < .5 ? '40,50,20' : '200,190,130'},.08)`; g.beginPath(); g.ellipse(x + r() * W, y + r() * H, 15 + r() * 50, 10 + r() * 30, r() * 3, 0, 7); g.fill(); }
        g.restore();
        if (r() < .55) for (let i = 0; i < W; i += 5) { g.fillStyle = `rgba(${28 + r() * 16},${44 + r() * 18},20,.95)`; g.beginPath(); g.arc(x + i, y + 1, 2.2 + r() * 2.2, 0, 7); g.fill(); }
        return;
      }
      if (W > H) { const c = W * (.3 + r() * .4); cut(x, y, c, H, d + 1); cut(x + c, y, W - c, H, d + 1); if (d < 3) { g.fillStyle = d < 2 ? '#8f8a7c' : '#a3956c'; g.fillRect(x + c - 1.2, y, 2.6, H); } }
      else { const c = H * (.3 + r() * .4); cut(x, y, W, c, d + 1); cut(x, y + c, W, H - c, d + 1); if (d < 3) { g.fillStyle = d < 2 ? '#8f8a7c' : '#a3956c'; g.fillRect(x, y + c - 1.2, W, 2.6); } }
    };
    cut(0, 0, w, w, 0); grain(g, w, w, 16, r);
  });
  const desert = canvas(512, 512, (g, w) => {
    const im = g.createImageData(w, w), n2 = (x, y, s) => { const a = x / w * 6.2832, b = y / w * 6.2832; return noise(Math.cos(a) * s + 9, Math.sin(b) * s + Math.sin(a) * s + 3) + noise(Math.sin(a) * s + 40, Math.cos(b) * s + Math.cos(a) * s * .5); };
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
      const v = n2(x, y, 2) * .5 + n2(x, y, 6) * .3 + Math.sin(y / w * 6.2832 * 14 + n2(x, y, 2) * 5) * .10 + (r() - .5) * .10, i = (y * w + x) * 4;
      im.data[i] = 196 + v * 34; im.data[i + 1] = 162 + v * 32; im.data[i + 2] = 112 + v * 28; im.data[i + 3] = 255;
    }
    g.putImageData(im, 0, 0);
  });
  const forest = canvas(512, 512, (g, w) => {
    g.fillStyle = '#22341a'; g.fillRect(0, 0, w, w);
    for (let i = 0; i < 5200; i++) { const x = r() * w, y = r() * w, s = 3 + r() * 5, k = r(); for (const [ox, oy] of [[0, 0], [w, 0], [0, w], [-w, 0], [0, -w]]) { if (x + ox < -9 || x + ox > w + 9 || y + oy < -9 || y + oy > w + 9) continue; g.fillStyle = `rgb(${30 + k * 36},${50 + k * 40},${22 + k * 18})`; g.beginPath(); g.arc(x + ox, y + oy, s, 0, 7); g.fill(); g.fillStyle = 'rgba(130,155,80,.16)'; g.beginPath(); g.arc(x + ox - s * .3, y + oy - s * .3, s * .5, 0, 7); g.fill(); } }
  });
  const detail = canvas(256, 256, (g, w) => { g.fillStyle = '#808080'; g.fillRect(0, 0, w, w); for (let i = 0; i < 2600; i++) { const v = 90 + r() * 90; g.fillStyle = `rgba(${v},${v},${v},.35)`; g.fillRect(r() * w, r() * w, 1 + r() * 4, 1 + r() * 4); } grain(g, w, w, 46, r); });
  const asphalt = canvas(256, 256, (g, w) => { g.fillStyle = '#4b4d50'; g.fillRect(0, 0, w, w); grain(g, w, w, 34, r); g.strokeStyle = 'rgba(20,20,22,.35)'; g.lineWidth = 1.5; g.strokeRect(0, 0, w, w); for (let i = 0; i < 7; i++) { g.beginPath(); let x = r() * w, y = r() * w; g.moveTo(x, y); for (let k = 0; k < 7; k++) g.lineTo(x += (r() - .5) * 50, y += (r() - .5) * 50); g.stroke(); } });
  const concrete = canvas(256, 256, (g, w) => { g.fillStyle = '#9b9a94'; g.fillRect(0, 0, w, w); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.fillStyle = `rgba(${r() < .5 ? '255,255,255' : '0,0,0'},${r() * .07})`; g.fillRect(i * 64, j * 64, 64, 64); } g.strokeStyle = 'rgba(50,50,48,.5)'; for (let i = 0; i < 4; i++) { g.strokeRect(i * 64, 0, 64, 256); g.strokeRect(0, i * 64, 256, 64); } grain(g, w, w, 18, r); });
  const puff = canvas(256, 256, (g, w) => {
    const im = g.createImageData(w, w);
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
      const dx = x / w * 2 - 1, dy = y / w * 2 - 1, d = Math.hypot(dx, dy);
      let n = 0, a = 1, f = 3; for (let o = 0; o < 5; o++) { n += noise(dx * f + 7, dy * f + 3) * a; a *= .55; f *= 2; }
      const v = clamp((1 - d) * 1.7 + n * .62 - .28, 0, 1) * smooth(1, .72, d), i = (y * w + x) * 4;
      const l = 225 + n * 42; im.data[i] = im.data[i + 1] = im.data[i + 2] = clamp(l, 150, 255); im.data[i + 3] = 255 * v * v * (3 - 2 * v);
    }
    g.putImageData(im, 0, 0);
  });
  const waves = canvas(256, 256, (g, w) => {
    const hgt = new Float32Array(w * w), ws = []; for (let i = 0; i < 26; i++) { const k = 2 + Math.floor(r() * 15), l = Math.floor((r() - .5) * 18); ws.push([k, l, r() * 6.28, 1 / Math.hypot(k, l)]); }
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { let v = 0; for (const [a, b, c, d] of ws) v += Math.sin((a * x + b * y) / w * 6.28318 + c) * d; hgt[y * w + x] = v; }
    const im = g.createImageData(w, w);
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, q = (X, Y) => hgt[((Y + w) % w) * w + (X + w) % w]; const dx = (q(x - 1, y) - q(x + 1, y)) * 3.2, dy = (q(x, y - 1) - q(x, y + 1)) * 3.2, l = 1 / Math.hypot(dx, dy, 1); im.data[i] = (dx * l * .5 + .5) * 255; im.data[i + 1] = (dy * l * .5 + .5) * 255; im.data[i + 2] = (l * .5 + .5) * 255; im.data[i + 3] = 255; }
    g.putImageData(im, 0, 0);
  });
  const glow = canvas(64, 64, (g) => { const q = g.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(.18, 'rgba(255,255,255,.85)'); q.addColorStop(.45, 'rgba(255,255,255,.18)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); });
  const facade = canvas(128, 256, (g, w, h) => { g.fillStyle = '#c9c4b8'; g.fillRect(0, 0, w, h); for (let y = 0; y < 16; y++) for (let x = 0; x < 8; x++) { g.fillStyle = `rgb(${50 + r() * 40},${66 + r() * 40},${80 + r() * 44})`; g.fillRect(x * 16 + 3, y * 16 + 4, 10, 9); } });
  const facadeN = canvas(128, 256, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); for (let y = 0; y < 16; y++) for (let x = 0; x < 8; x++) if (r() < .42) { g.fillStyle = r() < .75 ? '#ffd38a' : '#dfe9ff'; g.fillRect(x * 16 + 3, y * 16 + 4, 10, 9); } });
  const glass = canvas(512, 128, (g, w, h) => { g.fillStyle = '#d7dadb'; g.fillRect(0, 0, w, h); for (let x = 0; x < 32; x++) for (let y = 0; y < 3; y++) { const v = 60 + r() * 34; g.fillStyle = `rgb(${v * .7},${v * 1.1},${v * 1.35})`; g.fillRect(x * 16 + 1, 12 + y * 34, 14, 31); } });
  return TX = keep({ farm: tex(farm, 1), desert: tex(desert, 1), forest: tex(forest, 1), detail: tex(detail, 1, false), asphalt: tex(asphalt, 1), concrete: tex(concrete, 1), puff: tex(puff), waves: tex(waves, 1, false), glow: tex(glow), facade: tex(facade, 1), facadeN: tex(facadeN, 1), glass: tex(glass, 1) }, true);
}
export const getTextures = textures;

/* ---------- זמן יום ---------- */
const TOD = {
  day: { sun: [.42, .72, .3], zen: 0x2a66b4, hor: 0xb4cfe4, glow: 0xfff2d8, sunC: 0xfff1dc, sunI: 3.5, hemiS: 0xbcd6f2, hemiG: 0x7d7455, hemiI: 1.15, exp: .82, stars: 0, cloud: 0xffffff, cloudD: 0x9fb2c6, water: 0x0c3348, night: 0 },
  sunset: { sun: [-.55, .13, -.8], zen: 0x31497f, hor: 0xf0a878, glow: 0xff9a4a, sunC: 0xffa765, sunI: 3.0, hemiS: 0xb39cc0, hemiG: 0x6a5548, hemiI: .95, exp: .9, stars: .12, cloud: 0xffd2ae, cloudD: 0x8a6a80, water: 0x1c2f48, night: .45 },
  night: { sun: [.35, .62, -.45], zen: 0x050a18, hor: 0x17243c, glow: 0x9fb6e0, sunC: 0xa9c0ea, sunI: .5, hemiS: 0x34466b, hemiG: 0x14161c, hemiI: .75, exp: 1.12, stars: 1, cloud: 0x3a475f, cloudD: 0x141b2a, water: 0x050d18, night: 1 }
};
export function pickTod(v) { if (v !== 'auto') return v; const h = new Date().getHours(); return h >= 7 && h < 17 ? 'day' : h >= 19 || h < 5 ? 'night' : 'sunset'; }

const BIO = { // גוון, מדבר, יער, קו שלג, גוון סלע
  m: { tint: [1.0, .97, .84], arid: .22, forest: .30, snow: 1700 }, d: { tint: [1, .96, .9], arid: 1, forest: 0, snow: 9000 },
  t: { tint: [.86, 1.0, .74], arid: 0, forest: .48, snow: 1150 }, r: { tint: [.74, 1.02, .66], arid: 0, forest: .66, snow: 6000 }, n: { tint: [.88, .93, .84], arid: .1, forest: .52, snow: 420 }
};

/* ---------- יבשות אמיתיות ---------- */
let LAND = [];
export async function loadLand() {
  const raw = window.__LAND || await (await fetch('land.json')).json();
  LAND = raw.map(d => {
    const p = new Float32Array(d.length); let x = 0, y = 0, a = 999, b = -999, c = 999, e = -999;
    for (let i = 0; i < d.length; i += 2) { x += d[i]; y += d[i + 1]; const X = x / 20, Y = y / 20; p[i] = X; p[i + 1] = Y; if (X < a) a = X; if (X > b) b = X; if (Y < c) c = Y; if (Y > e) e = Y; }
    return { p, a, b, c, e };
  });
}
export const landPolys = () => LAND;
function isLand(lat, lon) {
  for (const { p, a, b, c, e } of LAND) {
    if (lon < a || lon > b || lat < c || lat > e) continue;
    let inside = false;
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
      if ((p[i + 1] > lat) !== (p[j + 1] > lat) && lon < (p[j] - p[i]) * (lat - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) inside = !inside;
    }
    if (inside) return true;
  }
  return false;
}

const CH = 3000, NEAR = 1.7;
const SKY_V = `varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position,1.); gl_Position = p.xyww; }`;
const SKY_F = `varying vec3 vD; uniform vec3 zen,hor,glow,sun; uniform float stars,sunI;
float h(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
void main(){ vec3 d=normalize(vD); float y=max(d.y,0.); float s=max(dot(d,sun),0.);
 vec3 c=mix(hor,zen,1.-pow(1.-y,3.2)); c=mix(c,hor*1.06,exp(-y*14.));
 float g=pow(s,6.)*.28+pow(s,48.)*.42; c=mix(c,glow,clamp(g*sunI,0.,.85)*(1.-stars*.6));
 c+=glow*smoothstep(.99955,.9998,s)*mix(9.,1.6,stars)+glow*pow(s,900.)*.8*sunI;
 if(stars>.05){ vec3 q=floor(d*230.); float r=h(q); c+=vec3(.9,.95,1.)*step(.9965,r)*smoothstep(.02,.3,d.y)*stars*(.35+fract(r*911.)*.9)*(1.-smoothstep(.2,.55,length(fract(d*230.)-.5))); }
 gl_FragColor=vec4(c,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;

export class World {
  constructor(renderer, o) {
    // o: a,b (שדות) , D אורך המסלול, tod, wide, cloud, rescue, seed
    this.o = o; this.renderer = renderer; this.scene = new THREE.Scene(); this.tod = TOD[o.tod]; this.time = 0;
    this.quality = o.quality || 1;
    seedNoise(o.seed || 7); textures();
    this.chunks = new Map(); this.queue = []; this.gone = [];
    this.setupSky(); this.setupGrid(); this.setupMats();
    this.airports = [];
    if (!o.rescue) {
      const mk = (ap, x, z, hdg, real) => ({ ap, x, z, hdg, len: 3000, wid: 50, elev: 14, num: this.rwyNum(real), code: ap.code });
      const brg = this.brg0 = bearing(o.a, o.b);
      this.from = mk(o.a, 0, 0, 0, brg); this.to = mk(o.b, o.lat, -Math.sqrt(o.D ** 2 - o.lat ** 2), o.turn, brg + o.turn);
      this.flat = [this.from, this.to];
      this.airports = this.flat.map(r => this.buildAirport(r));
    } else if (o.runway) {
      this.from = null; const r = { ap: {}, x: 0, z: 0, hdg: Math.PI, len: 3000, wid: 50, elev: 10, num: '18', code: 'IAF' };
      this.to = r; this.flat = [r]; if (o.runway2) { this.r2 = { ...r, ...o.runway2, code: 'ENM', noPark: true }; this.flat.push(this.r2); } this.airports = this.flat.map(q => this.buildAirport(q));
    } else this.flat = [];
    this.setupWater(); this.setupClouds();
  }
  rwyNum(rad) { let n = Math.round(((rad * 180 / Math.PI) % 360 + 360) % 360 / 10); return String(n || 36).padStart(2, '0'); }

  setupSky() {
    const t = this.tod, sc = this.scene, sun = new THREE.Vector3(...t.sun).normalize(); this.sunDir = sun;
    const c = h => new THREE.Color(h);
    this.skyMat = new THREE.ShaderMaterial({ vertexShader: SKY_V, fragmentShader: SKY_F, side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false,
      uniforms: { zen: { value: c(t.zen) }, hor: { value: c(t.hor) }, glow: { value: c(t.glow) }, sun: { value: sun }, stars: { value: t.stars }, sunI: { value: t.night > .9 ? .25 : 1 } } });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), this.skyMat); this.sky.frustumCulled = false; this.sky.renderOrder = -10;
    const pm = new THREE.PMREMGenerator(this.renderer), es = new THREE.Scene(); es.add(this.sky);
    const gm = new THREE.Mesh(new THREE.CircleGeometry(50, 24).rotateX(-Math.PI / 2).translate(0, -4, 0), new THREE.MeshBasicMaterial({ color: c(t.hemiG).lerp(c(t.hor), .35) })); es.add(gm);
    this.env = pm.fromScene(es, .01, .1, 100); pm.dispose(); free(es, true); sc.environment = this.env.texture; sc.environmentIntensity = t.night > .9 ? .5 : .75;
    sc.add(this.sky);
    sc.fog = new THREE.FogExp2(t.hor, this.o.runway ? .000085 : this.o.rescue ? .00016 : .000058);
    this.hemi = new THREE.HemisphereLight(t.hemiS, t.hemiG, t.hemiI); sc.add(this.hemi);
    this.sun = new THREE.DirectionalLight(t.sunC, t.sunI); this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(this.quality > .7 ? 2048 : 1024, this.quality > .7 ? 2048 : 1024); this.sun.shadow.bias = -.0004; this.sun.shadow.normalBias = .06;
    sc.add(this.sun, this.sun.target);
    this.renderer.toneMappingExposure = t.exp;
  }
  shadowSize(s) { const c = this.sun.shadow.camera; c.left = c.bottom = -s; c.right = c.top = s; c.near = 10; c.far = 900; c.updateProjectionMatrix(); this.shadowR = s; }

  /* --- מיפוי העולם לגאוגרפיה אמיתית --- */
  setupGrid() {
    const o = this.o; if (o.rescue) return;
    const km = kmBetween(o.a, o.b), brg0 = bearing(o.a, o.b), D = o.D;
    const nx = 41, nz = 65, x0 = -D * .62, x1 = D * .62, z0 = D * .4, z1 = -D * 1.4, g = new Float32Array(nx * nz);
    const kx = Math.min(km / D, .06);  // לרוחב לא דוחסים יותר מדי, כדי שחוף יישאר חוף
    for (let j = 0; j < nz; j++) {
      const f = -mix(z0, z1, j / (nz - 1)) / D, c = travel(o.a, brg0, f * km), c2 = travel(o.a, brg0, f * km + 5), b = bearing(c, c2);
      for (let i = 0; i < nx; i++) { const lx = mix(x0, x1, i / (nx - 1)) * kx, p = travel(c, b + Math.PI / 2, lx); g[j * nx + i] = isLand(p.lat, p.lon) ? 1 : -1; }
    }
    this.grid = { g, nx, nz, x0, x1, z0, z1 };
    const A = BIO[o.a.bio], B = BIO[o.b.bio];
    this.bio = f => { f = smooth(.2, .8, f); return { tint: A.tint.map((v, i) => mix(v, B.tint[i], f)), arid: mix(A.arid, B.arid, f), forest: mix(A.forest, B.forest, f), snow: mix(A.snow, B.snow, f), mt: mix(o.a.mt, o.b.mt, f) }; };
  }
  mask(x, z) {
    const { g, nx, nz, x0, x1, z0, z1 } = this.grid;
    const u = clamp((x - x0) / (x1 - x0), 0, .9999) * (nx - 1), v = clamp((z - z0) / (z1 - z0), 0, .9999) * (nz - 1), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * nx + i;
    return mix(mix(g[k], g[k + 1], a), mix(g[k + nx], g[k + nx + 1], a), b);
  }
  apDist(x, z) {
    let m = 1e9;
    for (const r of this.flat) { const l = rwyLocal(r, x, z), d = Math.hypot(Math.max(0, Math.abs(l.along) - r.len / 2), l.cross * 1.25); if (d < m) m = d; }
    return m;
  }
  siteDist(x, z) { // מרחק מהבסיס או המטרה הקרובים
    let m = 1e9; for (const b of this.o.rescue) { const d = Math.hypot(x - b.x, z - b.z); if (d < m) m = d; }
    return m;
  }
  height(x, z) {
    if (this.o.rescue) {
      const d = this.siteDist(x, z), f = smooth(160, 420, d) * (this.flat.length ? smooth(760, 1900, this.apDist(x, z)) : 1);
      const c = smooth(500, 1800, this.o.corridor(x, z));
      return 10 + f * ((noise(x / 260, z / 260) * 5 + noise(x / 90, z / 70) * 1.6 + 3) + c * (Math.abs(noise(x / 900 + 5, z / 900)) * 420 + noise(x / 200, z / 200) * 40));
    }
    const d = this.apDist(x, z), a = 1 - smooth(1100, 3300, d);
    let c = this.mask(x, z) + noise(x / 2600, z / 2600) * .55 + noise(x / 700, z / 700) * .22;
    c = mix(c, 1, a);
    let h = c < 0 ? c * 45 : c < .12 ? c * 60 : 7.2 + (c - .12) * 22;
    if (c > 0) {
      const f = clamp(-z / this.o.D, 0, 1), mt = mix(this.o.a.mt, this.o.b.mt, smooth(.2, .8, f)), far = smooth(2600, 9500, d), land = smooth(.1, .9, c);
      const side = .4 + .6 * smooth(1500, 6500, Math.abs(x - this.o.lat * f));
      const roll = noise(x / 1500, z / 1500) * 38 + noise(x / 420, z / 420) * 11;
      let r1 = 1 - Math.abs(noise(x / 6800 + 3.3, z / 6800)), r2 = 1 - Math.abs(noise(x / 2400, z / 2400 + 8)), r3 = 1 - Math.abs(noise(x / 900, z / 900));
      const ridge = Math.max(0, r1 * r1 * .62 + r2 * r2 * r1 * .3 + r3 * r3 * r1 * .13 - .34);
      h += land * (Math.max(-6, roll) * mix(.35, 1, far) * (1 - a) + ridge * far * side * mt * this.o.cruise * 1.15);
    }
    h = mix(h, 14, 1 - smooth(500, 2300, d));
    // פרוזדור נקי מהרים בגישה ובהמראה
    if (h > 25) for (const [r, sg] of [[this.to, -1], [this.from, 1]]) {
      const l = rwyLocal(r, x, z), f = l.along * sg - r.len / 2; if (f < 0 || f > 20000) continue;
      const k = 1 - smooth(900 + f * .1, 2200 + f * .22, Math.abs(l.cross)), lim = 25 + f * .024; if (k > 0 && h > lim) h = mix(h, lim, k * (1 - smooth(15000, 20000, f)));
    }
    return h;
  }

  setupMats() {
    const T = TX, self = this;
    this.terrMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.terrMat.onBeforeCompile = s => {
      Object.assign(s.uniforms, { tFarm: { value: T.farm }, tDes: { value: T.desert }, tFor: { value: T.forest }, tDet: { value: T.detail }, uTime: self.uTime = { value: 0 } });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aMix; varying vec4 vM; varying vec2 vU; varying float vDst; varying vec2 vS;\nuniform vec2 uOff;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvM=aMix; vU=position.xz/3000.; vDst=-mvPosition.z; vS=(modelMatrix*vec4(position,1.)).xz/9000.;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec4 vM; varying vec2 vU; varying float vDst; varying vec2 vS; uniform sampler2D tFarm,tDes,tFor,tDet; uniform float uTime;`)
        .replace('#include <color_fragment>', `
        vec3 farm=texture2D(tFarm,vU).rgb; vec3 des=mix(texture2D(tDes,vU*4.).rgb,texture2D(tDes,vU*23.).rgb,.45*(1.-smoothstep(300.,3000.,vDst)));
        vec3 fo=texture2D(tFor,vU*12.).rgb; vec3 fo2=texture2D(tFor,vU*3.).rgb; fo=mix(fo,fo2,smoothstep(800.,6000.,vDst))*1.15;
        float big=texture2D(tDet,vS*2.).r*.6+texture2D(tDet,vS*.7+.3).r*.4;
        fo=mix(vec3(dot(fo,vec3(.3,.6,.1))),fo,.72)*1.12; farm=mix(vec3(dot(farm,vec3(.3,.6,.1))),farm,.8); vec3 c=farm*vColor.rgb*1.12; c=mix(c,des,vM.x);
        float ed=texture2D(tDet,vU*6.).r-.5; c=mix(c,fo*vColor.rgb,smoothstep(.40,.60,vM.y+ed*.9));
        vec3 rock=mix(vec3(.20,.18,.16),vec3(.42,.31,.22),vM.x)*(.65+.8*texture2D(tDet,vU*31.).r); c=mix(c,rock,smoothstep(.35,.7,vM.z+ed*.4));
        vec3 sand=vec3(.60,.52,.37); c=mix(c,sand,clamp(vM.w,0.,1.)); c=mix(c,vec3(.86,.89,.93),smoothstep(.3,.7,-vM.w+ed*.5));
        float nr=1.-smoothstep(120.,1500.,vDst); if(nr>0.){ float dt=texture2D(tDet,vU*160.).r+texture2D(tDet,vU*37.).r; c*=mix(1.,.45+dt*.58,nr); }
        c*=.82+big*.38;
        float cs=texture2D(tDet,vS*.35+uTime*.0006).r; diffuseColor.rgb=c;`);
    };
    const sm = (c, r = .8, m = 0, x = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, ...x });
    const po = (n) => ({ polygonOffset: true, polygonOffsetFactor: -n, polygonOffsetUnits: -n * 4 });
    const nt = this.tod.night;
    this.M = {
      asphalt: sm(0xffffff, .92, 0, { map: T.asphalt, ...po(2) }), taxi: sm(0xb9bbbd, .95, 0, { map: T.asphalt, ...po(1) }), concrete: sm(0xffffff, .92, 0, { map: T.concrete, ...po(1) }),
      white: sm(0xf2f2ee, .8, 0, po(4)), yellow: sm(0xe3b21c, .8, 0, po(4)), skid: new THREE.MeshBasicMaterial({ color: 0x141414, transparent: true, opacity: .42, depthWrite: false, ...po(3) }),
      glass: sm(0xffffff, .16, .35, { map: T.glass, emissive: 0xffdca0, emissiveMap: T.glass, emissiveIntensity: nt * .5 }),
      roof: sm(0xc9ced2, .45, .4), wall: sm(0xd8d5cc, .8), dark: sm(0x30363c, .5, .3), blue: sm(0x5d7f98, .55, .3), red: sm(0xc23a2c, .7), sand: sm(0xb59b72, .95), olive: sm(0x5b6044, .85), brick: sm(0x8c7a60, .95),
      bld: new THREE.MeshLambertMaterial({ map: T.facade, emissiveMap: T.facadeN, emissive: 0xffffff, emissiveIntensity: nt * 1.1 }),
      tree: new THREE.MeshLambertMaterial({ vertexColors: true })
    };
    // עצים: מחט ורחב עלים, מתמזגים לגאומטריה אחת
    const paint = (g, c0, c1) => { g = g.index ? g.toNonIndexed() : g; g.computeVertexNormals(); g.computeBoundingBox(); const b = g.boundingBox, p = g.attributes.position, a = new Float32Array(p.count * 3), A = new THREE.Color(c0), B = new THREE.Color(c1); for (let i = 0; i < p.count; i++) { const k = (p.getY(i) - b.min.y) / (b.max.y - b.min.y); a[i * 3] = mix(A.r, B.r, k); a[i * 3 + 1] = mix(A.g, B.g, k); a[i * 3 + 2] = mix(A.b, B.b, k); } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; };
    const lump = (r, x, y, z, s) => { const g = new THREE.IcosahedronGeometry(r, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const X = p.getX(i), Y = p.getY(i), Z = p.getZ(i), k = 1 + noise(X * .7 + s, Y * .7 + Z * .7) * .35; p.setXYZ(i, X * k + x, Y * k * .85 + y, Z * k + z); } return g; };
    this.treeGeo = [
      merge([paint(new THREE.CylinderGeometry(.22, .35, 3, 5).translate(0, 1.5, 0), 0x3a2c1e, 0x4a3826), paint(lump(2.9, 0, 5.2, 0, 1), 0x20331a, 0x5e7a35), paint(lump(2, 1.7, 4.2, .7, 5), 0x1e3018, 0x55702f), paint(lump(1.9, -1.4, 4.4, -1, 9), 0x1e3018, 0x587432)]),
      merge([paint(new THREE.CylinderGeometry(.18, .3, 2, 5).translate(0, 1, 0), 0x33261b, 0x44331f), paint(new THREE.ConeGeometry(2.5, 5, 7).translate(0, 4, 0), 0x14261a, 0x2f4a2c), paint(new THREE.ConeGeometry(1.8, 4.2, 7).translate(0, 7, 0), 0x182c1c, 0x3a5933)])
    ];
    this.boxGeo = new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0);
  }

  /* --- שטח בחלקות, עם רמת פירוט לפי מרחק --- */
  buildChunk(cx, cz, n) {
    const x0 = cx * CH, z0 = cz * CH, st = CH / n, m = n + 3, H = new Float32Array(m * m), M = [];
    for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) H[j * m + i] = this.height(x0 + (i - 1) * st, z0 + (j - 1) * st);
    const nv = (n + 1) ** 2, sk = 4 * (n + 1), pos = new Float32Array((nv + sk) * 3), nor = new Float32Array((nv + sk) * 3), col = new Float32Array((nv + sk) * 3), mx = new Float32Array((nv + sk) * 4);
    let maxH = -99, minH = 1e9;
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
      const k = j * (n + 1) + i, q = (j + 1) * m + i + 1, h = H[q], x = x0 + i * st, z = z0 + j * st;
      pos[k * 3] = i * st; pos[k * 3 + 1] = h; pos[k * 3 + 2] = j * st; if (h > maxH) maxH = h; if (h < minH) minH = h;
      const nx = (H[q - 1] - H[q + 1]) / (2 * st), nz = (H[q - m] - H[q + m]) / (2 * st), l = 1 / Math.hypot(nx, 1, nz);
      nor[k * 3] = nx * l; nor[k * 3 + 1] = l; nor[k * 3 + 2] = nz * l;
      const slope = 1 - l;
      if (this.o.rescue) {
        const B = this.o.biome; if (!B) { col.set([1, 1, 1], k * 3); mx.set([1, 0, clamp(slope * 5, 0, 1), 0], k * 4); continue; }
        const v = 1 + noise(x / 1900 + 7, z / 1900) * .22; col.set(B.tint.map(c => c * v), k * 3); mx.set([B.arid, B.forest ? clamp((noise(x / 900 + 11, z / 900) * .6 + B.forest) * smooth(150, 420, this.siteDist(x, z)) * smooth(650, 1100, this.apDist(x, z)), 0, 1) : 0, clamp(slope * 5, 0, 1), B.snow ? -clamp(.75 + noise(x / 500, z / 500) * .5 - slope * 3, 0, 1) : 0], k * 4); continue;
      }
      const b = this.bio(clamp(-z / this.o.D, 0, 1)), d = this.apDist(x, z), v = 1 + noise(x / 1900 + 7, z / 1900) * .22;
      col[k * 3] = b.tint[0] * v; col[k * 3 + 1] = b.tint[1] * v; col[k * 3 + 2] = b.tint[2] * v;
      const snow = clamp((h - b.snow) / 220 + noise(x / 500, z / 500) * .3, 0, 1), shore = 1 - smooth(1.5, 7, h);
      mx[k * 4] = clamp(b.arid + noise(x / 2400, z / 2400 + 4) * .35 * (b.arid > .05 && b.arid < 1 ? 1 : 0), 0, 1);
      mx[k * 4 + 1] = clamp((noise(x / 1500 + 11, z / 1500) * .6 + b.forest + clamp(h / 500, 0, .35)) * smooth(700, 1900, d) * (b.forest > 0 ? 1 : 0), 0, 1);
      mx[k * 4 + 2] = clamp(slope * 7 - .12, 0, 1); mx[k * 4 + 3] = snow > shore ? -snow : shore;
    }
    // שוליים יורדים שמסתירים תפרים בין רמות פירוט
    let e = nv; const idx = [], edge = [];
    const add = (k) => { for (const [A, w] of [[pos, 3], [nor, 3], [col, 3], [mx, 4]]) for (let q = 0; q < w; q++) A[e * w + q] = A[k * w + q]; pos[e * 3 + 1] -= 30 + st * .3; return e++; };
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1; if ((i + j) & 1) idx.push(a, c, b, b, c, d); else idx.push(a, c, d, a, d, b); }
    const W = n + 1, sides = [i => i, i => n * W + (n - i), i => (n - i) * W, i => i * W + n];
    for (const f of sides) { let pt = f(0), pb = add(pt); for (let i = 1; i <= n; i++) { const t = f(i), bt = add(t); idx.push(pt, t, pb, t, bt, pb); pt = t; pb = bt; } }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aMix', new THREE.BufferAttribute(mx, 4)); g.setIndex(idx);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(CH / 2, (maxH + minH) / 2, CH / 2), Math.hypot(CH * .708, (maxH - minH) / 2 + 60));
    const mesh = new THREE.Mesh(g, this.terrMat); mesh.position.set(x0, 0, z0); mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.updateMatrix();
    mesh.visible = maxH > -8;
    return { mesh, n, cx, cz, props: null };
  }
  forestAt(x, z) { const b = this.bio(clamp(-z / this.o.D, 0, 1)); return b.forest > 0 ? noise(x / 1500 + 11, z / 1500) * .6 + b.forest : 0; }
  buildProps(c) {
    const x0 = c.cx * CH, z0 = c.cz * CH, r = rng((c.cx * 73856093) ^ (c.cz * 19349663) ^ 99), grp = new THREE.Group(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), s = new THREE.Vector3();
    const T = [[], []], B = [], res = this.o.rescue, dens = this.quality;
    for (let i = 0; i < (res ? 160 : 1500 * dens); i++) {
      const x = x0 + r() * CH, z = z0 + r() * CH, d = res ? Math.min(this.siteDist(x, z), this.flat.length ? this.apDist(x, z) - 600 : 1e9) : this.apDist(x, z); if (d < (res ? 170 : 330)) continue;
      const h = this.height(x, z); if (h < 4 || h > 900) continue;
      let p; if (res) p = .5; else { const b = this.bio(clamp(-z / this.o.D, 0, 1)); p = (noise(x / 1500 + 11, z / 1500) * .6 + b.forest > .45 ? 1 : .13) * (b.forest > .02 ? 1 : .05) * (d < 900 ? .5 : 1); }
      if (r() > p) continue;
      const sc = (res ? .28 : .85) + r() * .6; q.setFromAxisAngle(up, r() * 6.28); const cold = !res && (this.bio(clamp(-z / this.o.D, 0, 1)).snow < 1300);
      T[cold && r() < .7 ? 1 : 0].push(m4.compose(v.set(x - x0, h - .3, z - z0), q, s.set(sc, sc * (.85 + r() * .4), sc)).clone());
    }
    if (!res) for (let t = 0; t < 7; t++) { // יישובים
      const tx = x0 + r() * CH, tz = z0 + r() * CH, d = this.apDist(tx, tz); if (d < 900 || r() > (d < 6500 ? .85 : .4)) continue;
      const hh = this.height(tx, tz); if (hh < 5 || hh > 200 || this.forestAt(tx, tz) > .5) continue;
      const ang = r() * 3, big = r() < .3, n = (big ? 85 : 38) * dens;
      for (let i = 0; i < n; i++) {
        const gx = Math.floor((r() - .5) * 15) * 46, gz = Math.floor((r() - .5) * 13) * 46, ca = Math.cos(ang), sa = Math.sin(ang), x = tx + gx * ca - gz * sa, z = tz + gx * sa + gz * ca, h = this.height(x, z);
        if (h < 4 || this.apDist(x, z) < 520) continue; const cen = 1 - Math.hypot(gx, gz) / 480;
        q.setFromAxisAngle(up, -ang); const H = big && d > 1800 ? 9 + Math.max(0, cen) ** 2 * r() * 75 : 5 + r() * 9;
        B.push([m4.compose(v.set(x - x0, h - 1.5, z - z0), q, s.set(12 + r() * 16, H, 12 + r() * 16)).clone(), r()]);
      }
    }
    T.forEach((a, i) => { if (!a.length) return; const im = new THREE.InstancedMesh(this.treeGeo[i], this.M.tree, a.length); a.forEach((x, k) => { im.setMatrixAt(k, x); im.setColorAt(k, _c.setHSL(.2 + r() * .06, .25, .42 + r() * .22).multiplyScalar(1.7)); }); im.castShadow = false; grp.add(im); });
    if (B.length) { const im = new THREE.InstancedMesh(this.boxGeo, this.M.bld, B.length), P = [0xffffff, 0xe9ddc8, 0xd8c3a5, 0xf0ebe0, 0xc7b8a6, 0xbfc6cc]; B.forEach(([x, k], i) => { im.setMatrixAt(i, x); im.setColorAt(i, _c.setHex(P[Math.floor(k * 6)])); }); grp.add(im); }
    grp.position.set(x0, 0, z0); grp.children.forEach(m => { m.computeBoundingSphere(); }); this.scene.add(grp); c.props = grp;
  }
  updateTerrain(x, z, all) {
    const cx = x / CH - .5, cz = z / CH - .5, R = this.o.runway ? 4.6 : this.o.rescue ? 2.6 : this.quality > .7 ? 7.6 : 6, want = [];
    for (let j = Math.floor(cz - R); j <= cz + R + 1; j++) for (let i = Math.floor(cx - R); i <= cx + R + 1; i++) {
      const d = Math.hypot(i - cx, j - cz); if (d > R) continue;
      const n = d < 1.55 ? 60 : d < 3.4 ? 30 : 12, k = i + ',' + j, c = this.chunks.get(k);
      if (!c) want.push([d, i, j, n, k]); else { c.seen = this.frame; if (c.n !== n && (n > c.n || d > 2.2)) want.push([d + 2, i, j, n, k]); if (!c.props && d < NEAR) want.push([d + 1, i, j, 0, k]); else if (c.props) c.props.visible = d < NEAR + .9; }
      if (c) c.d = d;
    }
    want.sort((a, b) => a[0] - b[0]);
    const lim = all ? 1e9 : 2;
    for (let q = 0; q < want.length && q < lim; q++) {
      const [d, i, j, n, k] = want[q], c = this.chunks.get(k);
      if (n === 0) { this.buildProps(c); continue; }
      const nc = this.buildChunk(i, j, n); nc.seen = this.frame; nc.d = d;
      if (c) { nc.props = c.props; this.scene.remove(c.mesh); c.mesh.geometry.dispose(); }
      this.scene.add(nc.mesh); this.chunks.set(k, nc); if (all && !nc.props && d < NEAR) this.buildProps(nc);
    }
    if (this.frame % 40 === 0) for (const [k, c] of this.chunks) if (Math.hypot(c.cx - cx, c.cz - cz) > R + 1.5) { this.scene.remove(c.mesh); c.mesh.geometry.dispose(); if (c.props) { this.scene.remove(c.props); c.props.children.forEach(m => m.dispose()); } this.chunks.delete(k); }
  }

  setupWater() {
    if (this.o.rescue) return;
    const g = new THREE.CircleGeometry(60000, 48).rotateX(-Math.PI / 2);
    const m = this.waterMat = new THREE.MeshStandardMaterial({ color: this.tod.water, roughness: .16, metalness: .02, envMapIntensity: 1.25 });
    m.onBeforeCompile = s => {
      s.uniforms.tW = { value: TX.waves }; s.uniforms.uT = this.uW = { value: 0 }; s.uniforms.uO = this.uO = { value: new THREE.Vector2() };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vW; varying float vZ;').replace('#include <project_vertex>', '#include <project_vertex>\nvW=position.xz; vZ=-mvPosition.z;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vW; varying float vZ; uniform sampler2D tW; uniform float uT; uniform vec2 uO;')
        .replace('#include <normal_fragment_maps>', `vec2 p=vW+uO; vec3 n1=texture2D(tW,p/70.+uT*vec2(.021,.013)).xyz*2.-1.; vec3 n2=texture2D(tW,p/310.-uT*vec2(.006,.009)).xyz*2.-1.; vec3 n3=texture2D(tW,p/1900.+uT*.0012).xyz*2.-1.;
          float f1=1.-smoothstep(200.,2600.,vZ), f2=1.-smoothstep(1500.,11000.,vZ); vec2 q=n1.xy*f1*.55+n2.xy*f2*.6+n3.xy*.35; q*=.15; normal=normalize((viewMatrix*vec4(normalize(vec3(q.x,1.,q.y)),0.)).xyz);`);
    };
    this.water = new THREE.Mesh(g, m); this.water.renderOrder = -1; this.scene.add(this.water);
  }

  setupClouds() {
    const o = this.o, r = rng(o.seed + 5 || 5), cover = o.cloud ?? .5, N = Math.round((o.runway ? 34 : o.rescue ? 10 : 46) * cover * (.55 + .45 * this.quality) + 6), per = 15, tot = N * per;
    this.cl = []; const R = this.clR = o.runway ? 11000 : o.rescue ? 3500 : 13000;
    for (let i = 0; i < N; i++) {
      const s = (o.rescue && !o.runway ? 90 : 210) + r() * 330, pf = [], base = (o.runway ? 1500 : o.rescue ? 380 : clamp(o.cruise * .72, 420, 1500)) + r() * 260;
      for (let k = 0; k < per; k++) { const a = r() * 6.28, d = Math.sqrt(r()), y = r() ** 1.6 * (1 - d * .8); pf.push([Math.cos(a) * d * s * 1.7, y * s * .95, Math.sin(a) * d * s * 1.1, s * (.62 + r() * .55) * (1 - d * .35), y, r() * 6.28]); }
      this.cl.push({ x: (r() - .5) * 2 * R, z: (r() - .5) * 2 * R, y: base, s, pf });
    }
    const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(2, 2); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv);
    this.clA = new THREE.InstancedBufferAttribute(new Float32Array(tot * 4), 4); this.clB = new THREE.InstancedBufferAttribute(new Float32Array(tot * 2), 2); this.clA.setUsage(THREE.DynamicDrawUsage); this.clB.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aP', this.clA); g.setAttribute('aQ', this.clB); g.instanceCount = tot;
    const t = this.tod;
    this.clMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { map: { value: TX.puff }, lit: { value: new THREE.Color(t.cloud) }, drk: { value: new THREE.Color(t.cloudD) }, hor: { value: new THREE.Color(t.hor) }, sun: { value: this.sunDir }, far: { value: R } },
      vertexShader: `attribute vec4 aP; attribute vec2 aQ; varying vec2 vU; varying float vY,vF,vA; varying vec3 vN; uniform float far;
        void main(){ vU=uv; float c=cos(aQ.y),s=sin(aQ.y); vec2 p=mat2(c,s,-s,c)*position.xy; vec4 m=modelViewMatrix*vec4(aP.xyz,1.); float d=-m.z; m.xy+=p*aP.w; vY=clamp(aQ.x+position.y*.0+p.y*.38,0.,1.2); vF=1.-exp(-pow(d*.000058,2.)*1.5); vA=smoothstep(aP.w*.25,aP.w*1.5,d)*(1.-smoothstep(far*.75,far*.98,length(m.xyz))); gl_Position=projectionMatrix*m; }`,
      fragmentShader: `varying vec2 vU; varying float vY,vF,vA; uniform sampler2D map; uniform vec3 lit,drk,hor;
        void main(){ vec4 t=texture2D(map,vU); if(t.a*vA<.01) discard; vec3 c=mix(drk,lit,clamp(vY*1.1+.12,0.,1.))*t.rgb*1.05; c=mix(c,hor,vF*.9); gl_FragColor=vec4(c,t.a*vA*.8);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }` });
    this.clouds = new THREE.Mesh(g, this.clMat); this.clouds.frustumCulled = false; this.clouds.renderOrder = 5; this.scene.add(this.clouds);
  }
  updateClouds(p, wind, dt) {
    const R = this.clR;
    for (const c of this.cl) { c.x += (wind ? wind.x : 2) * dt; c.z += (wind ? wind.z : 1) * dt; if (c.x - p.x > R) c.x -= 2 * R; if (c.x - p.x < -R) c.x += 2 * R; if (c.z - p.z > R) c.z -= 2 * R; if (c.z - p.z < -R) c.z += 2 * R; c.d = Math.hypot(c.x - p.x, c.y - p.y, c.z - p.z); }
    if (this.frame % 3 && this.clInit) { return this.inCloud; }
    this.clInit = true; this.cl.sort((a, b) => b.d - a.d); let k = 0; this.inCloud = 0;
    for (const c of this.cl) {
      const near = c.d < 2500, list = near ? c.pf.map(q => [q, (c.x + q[0] - p.x) ** 2 + (c.y + q[1] - p.y) ** 2 + (c.z + q[2] - p.z) ** 2]).sort((a, b) => b[1] - a[1]) : null;
      for (let i = 0; i < c.pf.length; i++) { const q = near ? list[i][0] : c.pf[i]; this.clA.setXYZW(k, c.x + q[0] - p.x, c.y + q[1] - p.y, c.z + q[2] - p.z, q[3]); this.clB.setXY(k, q[4], q[5]); k++; if (near) this.inCloud = Math.max(this.inCloud, 1 - Math.sqrt(list[i][1]) / (q[3] * .8)); }
    }
    this.clouds.position.set(p.x, p.y, p.z); this.clA.needsUpdate = this.clB.needsUpdate = true; return this.inCloud;
  }

  /* --- שדה תעופה --- */
  buildAirport(r) {
    const g = new THREE.Group(), M = this.M, rnd = rng(r.code.charCodeAt(0) * 91 + r.code.charCodeAt(1) * 7 + r.code.charCodeAt(2)), L = r.len, W = r.wid;
    g.position.set(r.x, r.elev, r.z); g.rotation.y = -r.hdg;
    const flat = (w, l, x, z, m, y = .02, uv) => { const q = new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2); if (uv) { const a = q.attributes.uv; for (let i = 0; i < a.count; i++) a.setXY(i, a.getX(i) * w / uv, a.getY(i) * l / uv); } const o = new THREE.Mesh(q, m); o.position.set(x, y, z); o.receiveShadow = true; g.add(o); return o; };
    // רחבות ומסלולי הסעה. צד המסוף: ימין
    const S = r === this.from ? 1 : -1, TW = S * 190;
    flat(24, L, TW, 0, M.taxi, .03, 18); for (const z of [-L / 2 + 30, -L * .22, L * .12, L / 2 - 30]) flat(Math.abs(TW), 26, TW / 2, z, M.taxi, .03, 18);
    flat(250, 1050, S * 330, 80, M.concrete, .04, 40); flat(W + 14, L + 130, 0, 0, M.taxi, .04, 22); flat(W, L, 0, 0, M.asphalt, .06, 26);
    // סימוני מסלול
    const wh = [], ye = [], sk = [], quad = (a, w, l, x, z) => a.push(new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2).translate(x, .08, z));
    for (const e of [1, -1]) {
      const zt = z => e * (L / 2 - z);
      for (let i = 0; i < 12; i++) quad(wh, 1.9, 30, (i < 6 ? -22 + i * 3.6 : 4 + (i - 6) * 3.6), zt(24));
      for (const s of [-1, 1]) { quad(wh, 7, 50, s * 9.5, zt(330)); for (const [d, n] of [[160, 3], [480, 2], [640, 2], [800, 1], [960, 1]]) for (let i = 0; i < n; i++) quad(wh, 1.9, 23, s * (8 + i * 3), zt(d)); }
      for (let i = 0; i < 26; i++) quad(sk, .5 + rnd() * .8, 40 + rnd() * 190, (rnd() < .5 ? -1 : 1) * (2 + rnd() * 5), zt(300 + rnd() * 420));
      const num = e > 0 ? r.num : String((+r.num + 17) % 36 + 1).padStart(2, '0');
      const nt = tex(canvas(128, 128, c => { c.fillStyle = '#f2f2ee'; c.font = 'bold 112px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(num, 64, 70, 122); }));
      const nm = new THREE.Mesh(new THREE.PlaneGeometry(17, 22).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: nt, transparent: true, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -20, depthWrite: false })); nm.position.set(0, .08, zt(62)); if (e < 0) nm.rotation.y = Math.PI; g.add(nm);
    }
    for (let z = -L / 2 + 110; z < L / 2 - 100; z += 50) quad(wh, .9, 30, 0, z);
    for (const s of [-1, 1]) quad(wh, .9, L, s * (W / 2 - 1.2), 0);
    quad(ye, .5, L - 60, TW, 0); for (const z of [-L / 2 + 30, -L * .22, L * .12, L / 2 - 30]) quad(ye, Math.abs(TW) - 28, .5, TW / 2 + S * 14, z); for (let i = 0; i < 7; i++) quad(ye, 150, .5, S * 280, -330 + i * 130);
    for (const [a, m] of [[wh, M.white], [ye, M.yellow], [sk, M.skid]]) { const o = new THREE.Mesh(merge(a), m); o.receiveShadow = true; o.renderOrder = 1; g.add(o); }
    // מבנים
    const box = (w, h, d, x, y, z, m, cast = true) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y + h / 2, z); o.castShadow = cast; o.receiveShadow = true; g.add(o); return o; };
    const tx = S * 480; const tm = box(52, 17, 560, tx, 0, 80, M.glass); const ua = tm.geometry.attributes.uv; for (let i = 0; i < ua.count; i++) ua.setX(i, ua.getX(i) * 7);
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(60, 60, 580, 24, 1, false, -.52, 1.04).rotateX(Math.PI / 2), M.roof); roof.position.set(tx, -31, 80); roof.castShadow = true; g.add(roof);
    box(90, 9, 640, tx + S * 62, 0, 80, M.wall);
    for (let i = 0; i < 6; i++) { box(34, 4, 4.5, tx - S * 42, 4.5, -170 + i * 100, M.roof); box(3, 5, 3, tx - S * 56, 0, -170 + i * 100, M.dark); }
    const tw = new THREE.Group(); const add = (geo, m, y) => { const o = new THREE.Mesh(geo, m); o.position.y = y; o.castShadow = true; tw.add(o); };
    add(new THREE.CylinderGeometry(4.4, 6, 52, 14), M.wall, 26); add(new THREE.CylinderGeometry(9, 5, 5, 14), M.wall, 54); add(new THREE.CylinderGeometry(10.5, 8.6, 6.5, 14), M.glass, 59.5); add(new THREE.CylinderGeometry(9.5, 10.8, 2, 14), M.roof, 63.7); add(new THREE.CylinderGeometry(.25, .25, 14, 6), M.red, 71);
    tw.position.set(S * 400, 0, 470); g.add(tw);
    for (let i = 0; i < 3; i++) { const z = -520 - i * 95, h = new THREE.Mesh(new THREE.CylinderGeometry(36, 36, 74, 22, 1, false, -1.05, 2.1).rotateX(Math.PI / 2).rotateY(Math.PI / 2), i % 2 ? M.blue : M.roof); h.scale.y = .72; h.position.set(S * 440, -6, z); h.castShadow = true; g.add(h); box(1, 16, 52, S * 403, 0, z, M.dark); }
    for (let i = 0; i < 5; i++) { const o = new THREE.Mesh(new THREE.CylinderGeometry(13, 13, 12, 20), M.wall); o.position.set(S * (430 + (i % 2) * 34), 6, 600 + i * 24); o.castShadow = true; g.add(o); }
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.12, .16, 7), M.wall); pole.position.set(-S * 55, 3.5, L / 2 - 330); g.add(pole);
    const sock = r.sock = new THREE.Group(); const sk2 = new THREE.Mesh(new THREE.ConeGeometry(.75, 5, 10, 1, true).rotateX(-Math.PI / 2).translate(0, 0, -2.5), new THREE.MeshStandardMaterial({ color: 0xff6a1f, side: THREE.DoubleSide, roughness: .8 })); sock.add(sk2); sock.position.set(-S * 55, 6.8, L / 2 - 330); g.add(sock);
    // מטוסים חונים
    if (this.o.parked && !r.noPark) { for (let i = 0; i < 6; i++) if (rnd() < .8) { const p = this.o.parked(i, rnd); p.position.set(S * 385, 0, -170 + i * 100 + 30); p.rotation.y = -S * Math.PI / 2; g.add(p); } }
    this.scene.add(g);
    // אורות
    const pt = [], c = (x, y, z, col, s) => pt.push([x, y, z, col, s]);
    for (let z = -L / 2; z <= L / 2; z += 60) for (const s of [-1, 1]) c(s * (W / 2 + 2), .6, z, Math.min(L / 2 - z, z + L / 2) < 600 ? 0xffd27a : 0xfff4dc, 1);
    for (let z = -L / 2 + 30; z < L / 2; z += 30) c(0, .25, z, 0xffffff, .6);
    for (let i = -8; i <= 8; i++) { c(i * 3.1, .6, L / 2 + 3, 0x35ff8a, 1.1); c(i * 3.1, .6, -L / 2 - 3, 0xff4030, 1.1); }
    for (let d = 60; d <= 900; d += 60) { for (let i = -2; i <= 2; i++) c(i * 2.2, 1.6, L / 2 + d, 0xfff6e4, 1.25); if (d === 300) for (let i = -9; i <= 9; i++) c(i * 3, 1.6, L / 2 + d, 0xfff6e4, 1.25); }
    for (let z = -L / 2; z <= L / 2; z += 50) for (const s of [-1, 1]) c(TW + s * 13, .5, z, 0x3a78ff, .8);
    for (let i = 0; i < 8; i++) c(tx - S * 28, 21, -190 + i * 78, 0xffe2b0, 2.6);
    c(S * 400, 79, 470, 0xff3020, 2);
    this.scene.add(r.lights = this.points(pt, r)); r.papi = [];
    const pp = []; for (let i = 0; i < 4; i++) pp.push([-W / 2 - 16 - i * 8, 1.2, L / 2 - 330, 0xffffff, 2.6]); r.papiPts = this.points(pp, r, true); this.scene.add(r.papiPts);
    return r;
  }
  points(list, r, always) {
    const n = list.length, p = new Float32Array(n * 3), c = new Float32Array(n * 3), s = new Float32Array(n);
    list.forEach(([x, y, z, col, sz], i) => { p.set([x, y, z], i * 3); _c.setHex(col); c.set([_c.r, _c.g, _c.b], i * 3); s[i] = sz; });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('aS', new THREE.BufferAttribute(s, 1));
    const nt = this.tod.night, m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { map: { value: TX.glow }, k: { value: always ? 1 : mix(.34, 1, nt) }, h: this.uH = this.uH || { value: 800 } },
      vertexShader: 'attribute float aS; attribute vec3 color; varying vec3 vC; varying float vF; uniform float k,h; void main(){ vC=color; vec4 m=modelViewMatrix*vec4(position,1.); float d=-m.z; vF=exp(-pow(d*.00007,2.)); gl_PointSize=clamp(aS*h*4./d,mix(1.6,4.2*sqrt(aS),k),30.*aS)*mix(.6,1.,k); gl_Position=projectionMatrix*m; }',
      fragmentShader: 'varying vec3 vC; varying float vF; uniform sampler2D map; uniform float k; void main(){ vec4 t=texture2D(map,gl_PointCoord); gl_FragColor=vec4(mix(vC,vec3(1.),t.a*t.a*.55),min(1.,t.a*1.4)*vF*k); }' });
    const o = new THREE.Points(g, m); o.position.set(r.x, r.elev, r.z); o.rotation.y = -r.hdg; o.frustumCulled = false; o.renderOrder = 6; return o;
  }
  updateLights(p, wind) {
    for (const r of this.airports) {
      const l = rwyLocal(r, p.x, p.z), d = -l.along - r.len / 2 + 330, a = Math.atan2(p.y - r.elev, Math.max(1, d)) * 57.3, c = r.papiPts.geometry.attributes.color;
      [3.5, 3.17, 2.83, 2.5].forEach((v, i) => { const w = a > v; c.setXYZ(i, 1, w ? 1 : .08, w ? .95 : .04); }); c.needsUpdate = true; r.papiW = [3.5, 3.17, 2.83, 2.5].filter(v => a > v).length;
      r.sock.rotation.y = Math.atan2(-wind.x, -wind.z) + r.hdg; r.sock.children[0].rotation.x = -.15 + Math.sin(this.time * 5) * .05 - (Math.hypot(wind.x, wind.z) < 2 ? .8 : 0);
    }
  }

  update(focus, cam, dt, wind) {
    this.frame = (this.frame || 0) + 1; this.time += dt;
    this.updateTerrain(focus.x, focus.z, false);
    this.sun.target.position.copy(focus); this.sun.position.copy(focus).addScaledVector(this.sunDir, 420);
    if (this.water) { this.water.position.set(cam.x, 0, cam.z); if (this.uW) { this.uW.value = this.time; const m = 1900 * 310 * 70 / 100; this.uO.value.set(cam.x % 412300, cam.z % 412300); void m; } }
    if (this.airports.length) this.updateLights(cam, wind || { x: 0, z: 0 });
    return this.updateClouds(cam, wind, dt);
  }
  // מסיר אובייקט באמצע משחק. הגאומטריה משתחררת מיד, והחומרים בסוף, כדי שלא יקומפל שיידר מחדש בזמן קרב
  drop(o) { this.scene.remove(o); this.gone.push(o); o.traverse(m => { if (m.isMesh) free(m.geometry); }); }
  prime(x, z) { this.frame = 0; this.updateTerrain(x, z, true); }
  dispose() {
    keepShaders(this.renderer); free(Object.values(this), true); // כולל הסצנה, החומרים, העצים ומה שהוסר באמצע
    this.env.dispose(); this.sun.shadow.map?.dispose(); this.chunks.clear();
  }
}
const _c = new THREE.Color();

export function merge(list) {
  list = list.map(g => g.index ? g.toNonIndexed() : g);
  const names = Object.keys(list[0].attributes).filter(n => list.every(g => g.attributes[n])), out = new THREE.BufferGeometry(), n = list.reduce((s, g) => s + g.attributes.position.count, 0);
  for (const k of names) { const w = list[0].attributes[k].itemSize, a = new Float32Array(n * w); let o = 0; for (const g of list) { a.set(g.attributes[k].array, o); o += g.attributes[k].array.length; } out.setAttribute(k, new THREE.BufferAttribute(a, w)); }
  return out;
}
export { rwyPoint };
