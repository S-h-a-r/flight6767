// טיסה אחת: עולם, מטוס, מצלמות, מכשירים וממשק
import * as THREE from 'three';
import { World, rwyPoint } from './world.js';
import { Sim, rwyLocal, clamp, wrap, FLAP_DEG } from './sim.js';
import { buildPlane, animatePlane, planeQuat, gearHeight, planeSpec, tube, V3 } from './aircraft.js';
import { FX } from './fx.js';
import { kmBetween } from './data.js';
import { free } from './gpu.js';
import { bindKeys } from './keys.js';
import { tilt } from './tilt.js';
import { engineSound, silence, sfx, say, tone } from './audio.js';

const $ = id => document.getElementById(id), D2 = 180 / Math.PI;
const txt = (id, v) => { const e = $(id); v = String(v); if (e.textContent !== v) e.textContent = v; };
const cls = (id, c, on) => { const e = $(id); if (e.classList.contains(c) !== !!on) e.classList.toggle(c, !!on); };
export const CAMS = ['chase', 'cockpit', 'wing', 'tower'];
const CAM_HE = { chase: 'מבט אחורי', cockpit: 'תא טייס', wing: 'מבט מהכנף', tower: 'מבט מהקרקע' };
const WHY = {
  water: ['נחיתה במים', 'המטוס פגע במים. שמור על גובה עד שהמסלול מתחתיך.'], terrain: ['פגיעה בקרקע', 'נגעת בקרקע מחוץ למסלול. עקוב אחרי מעוין הגלישה ואורות ה-PAPI.'],
  gear: ['נחיתה בלי גלגלים', 'הגלגלים לא היו פתוחים. מורידים אותם לפני הגישה הסופית.'], hard: ['נחיתה קשה מדי', 'ירדת מהר מדי. בגובה נמוך משוך בעדינות את ההגה כדי לרכך.'],
  wing: ['הכנף פגעה במסלול', 'המטוס היה מוטה בזמן הנגיעה. יישר כנפיים לפני הנחיתה.'], nose: ['גלגל האף פגע ראשון', 'הרם מעט את האף לפני הנגיעה, כדי לנחות על הגלגלים הראשיים.'], excursion: ['ירידה מהמסלול', 'המטוס ירד מהמסלול. שמור על קו האמצע ובלום בזמן.']
};
export { WHY };

export function plan(from, to, plane) { // אורך המסלול בעולם המשחק וזמן משוער
  const km = kmBetween(from, to), norm = clamp((km - 300) / 11000, 0, 1), cruise = plane.max / 3.6 * .75;
  const D = clamp(cruise * (125 + norm * 330), 12500, 92000);
  return { km, norm, D, cruiseAlt: clamp(D * .036, 430, 2600), sec: D / cruise * 1.12 + 40, fuel: 9 + norm * 62 };
}

export class Flight {
  constructor(renderer, cfg, done) {
    this.r = renderer; this.cfg = cfg; this.done = done; const P = cfg.plan, turn = cfg.turn, lat = cfg.lat;
    const parked = (i, r) => { const k = [3, 3, 2, 3, 4, 3][i], key = k + '|' + ['factory', 'ocean', 'red', 'arctic'][Math.floor(r() * 4)]; this.pk = this.pk || {}; return (this.pk[key] = this.pk[key] || buildPlane(k, key.split('|')[1], { static: true })).clone(); };
    this.world = new World(renderer, { a: cfg.from, b: cfg.to, D: P.D, lat, turn, tod: cfg.tod, cruise: P.cruiseAlt, seed: cfg.seed, quality: cfg.quality, cloud: cfg.challenge ? .95 : .35 + Math.random() * .5, parked });
    const w = this.world, sc = w.scene; this.scene = sc; this.night = w.tod.night > .3;
    this.model = buildPlane(cfg.plane.id, cfg.livery); sc.add(this.model); const size = planeSpec(cfg.plane.id).L; this.size = size; w.shadowSize(Math.max(26, size * 1.15));
    const wd = cfg.wind, wps = cfg.wpsN ? [.4, .58].map((f, i) => ({ x: lat * f + (i ? -1 : 1) * Math.min(1500, P.D * .055), z: w.to.z * f, y: 14 + P.cruiseAlt * (i ? .92 : 1.05) })) : null;
    this.sim = new Sim(cfg.plane, { from: w.from, to: w.to, ground: (x, z) => Math.max(0, w.height(x, z)), gearH: gearHeight(cfg.plane.id) > 0 ? planeSpec(cfg.plane.id).gear : 2, wind: wd, turb: cfg.turb, hard: cfg.hard, cruiseAlt: P.cruiseAlt, wps, fuel: cfg.fuel, burn: P.fuel / P.sec * 1.5, faults: cfg.faults, anyRunway: cfg.mode === 'emergency', noAP: s => cfg.challenge && wps && s.wp < wps.length });
    this.sim.y = w.from.elev + this.sim.gearH;
    this.cam = new THREE.PerspectiveCamera(58, 1, 1, 70000); this.camMode = cfg.cam || 'chase'; this.fx = new FX(sc); this.look = { x: 0, y: 0, idle: 9 }; this.cp = new THREE.Vector3(); this.q = new THREE.Quaternion(); this.speed = 1; this.t = 0; this.msgT = 0; this.fps = 16; this.shake = 0;
    if (wps) this.rings = wps.map(p => { const o = new THREE.Mesh(new THREE.TorusGeometry(150, 7, 12, 48), new THREE.MeshStandardMaterial({ color: 0x5ff0c0, emissive: 0x2be0a0, emissiveIntensity: 1.6 })); o.position.set(p.x, p.y, p.z); o.rotation.y = -Math.atan2(lat, -w.to.z); sc.add(o); return o; });
    if (this.night) { const L = this.spot = new THREE.SpotLight(0xfff0d0, 0, 420, .32, .6, 1); this.model.add(L, L.target); L.position.set(0, -.3, -size * .3); L.target.position.set(0, -6, -90); }
    this.buildCockpit(); this.resize(); this.bind();
    w.prime(this.sim.x, this.sim.z);
    document.body.dataset.jet = cfg.plane.jet ? 1 : 0; $('eng-list').innerHTML = this.sim.engines.map((e, i) => `<button class="eng" data-i="${i}"><span class="dial"><i></i><b>0</b></span><span class="en">מנוע ${this.sim.engines.length > 1 ? i + 1 : ''}</span><span class="es">כבוי</span></button>`).join('');
    $('eng-list').querySelectorAll('.eng').forEach(b => b.onclick = () => this.engine(+b.dataset.i));
    $('fl-msg').hidden = true; $('eng-panel').classList.add('open'); $('route-code').textContent = cfg.from.code + ' → ' + cfg.to.code; $('wx').textContent = cfg.wx; $('apoff-note').hidden = true; txt('cam-name', CAM_HE[this.camMode]);
    $('gear-btn').classList.toggle('off', !!cfg.plane.fixedGear); this.place(0, true); this.thrUI(); this.yokeUI(0, 0); this.ui(true);
  }
  snapshot() { return this.sim.over ? null : { sim: this.sim.snapshot(), rot: this.rot, cam: this.camMode, mode: this.mode }; }
  restore(d) {
    const s = this.sim; s.restore(d.sim); this.rot = d.rot; this.mode = d.mode; while (d.cam && this.camMode !== d.cam) this.camera(); if (this.rings) this.rings.forEach((r, i) => { r.visible = i >= s.wp; });
    if (s.running === s.engines.length) $('eng-panel').classList.remove('open'); this.world.updateTerrain(s.x, s.z, true); this.pa = s.agl * 3.281; this.pThr = -1; this.place(0, true); this.ui(true);
  }
  resize() {
    const w = innerWidth, h = innerHeight, c = this.cam; this.W = w; this.H = h; c.aspect = w / h; c.fov = w > h ? 50 : 62; const sh = w > h ? .06 : .105; c.setViewOffset(w, h, 0, h * sh, w, h); c.updateProjectionMatrix();
    this.r.setSize(w, h, false); if (this.ck) { this.ck.cam.aspect = w / h; this.ck.cam.fov = c.fov; this.ck.cam.setViewOffset(w, h, 0, h * sh, w, h); this.ck.cam.updateProjectionMatrix(); const k = Math.min(1, w / h * .9); this.ck.pn.scale.setScalar(k); this.ck.pn.position.y = -.337 - .172 * k; }
    if (this.world.uH) this.world.uH.value = h * this.r.getPixelRatio();
    for (const id of ['radar', 'pfd']) { const e = $(id), d = Math.min(2, devicePixelRatio || 1), b = e.getBoundingClientRect(); if (b.width) { e.width = b.width * d; e.height = b.height * d; } }
  }

  /* --- תא הטייס --- */
  buildCockpit() {
    const s = new THREE.Scene(), cam = new THREE.PerspectiveCamera(58, 1, .02, 20), jet = this.cfg.plane.jet, m = (c, r = .85, x = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: r, ...x });
    s.environment = this.world.scene.environment; s.environmentIntensity = this.night ? .35 : .55; const sun = new THREE.DirectionalLight(this.world.tod.sunC, this.world.tod.sunI * .55); s.add(sun, new THREE.HemisphereLight(0xffffff, 0x333333, this.night ? .18 : .7));
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 384; const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace;
    const g = new THREE.Group(); s.add(g); const add = (geo, mt, x, y, z, rx = 0) => { const o = new THREE.Mesh(geo, mt); o.position.set(x, y, z); o.rotation.x = rx; g.add(o); return o; };
    const dash = m(jet ? 0x3c4248 : 0x26282b), trim = m(jet ? 0x5a626a : 0x3a3530);
    add(new THREE.BoxGeometry(2.1, .5, .05), dash, 0, -.52, -.83, -.16); const pn = add(new THREE.PlaneGeometry(.92, .345), new THREE.MeshBasicMaterial({ map: tx, toneMapped: false }), 0, -.48, -.79, -.16);
    const hood = new THREE.Shape(); hood.moveTo(-1.1, 0); hood.quadraticCurveTo(-.8, .04, 0, .052); hood.quadraticCurveTo(.8, .04, 1.1, 0); hood.lineTo(1.1, -.015); hood.lineTo(-1.1, -.015); add(new THREE.ExtrudeGeometry(hood, { depth: .34, bevelEnabled: false }), m(0x2b2e31, .95), 0, -.298, -1.08);
    const post = (a, b, r) => { const o = tube(V3(...a), V3(...b), r, trim); g.add(o); }; const W = jet ? .62 : .72;
    for (const k of [-1, 1]) { post([k * W, -.3, -1.0], [k * W * .78, .62, -.62], .028); post([k * 1.02, -.3, -.5], [k * .9, .62, -.25], .04); post([k * W * .78, .62, -.62], [k * .9, .62, -.25], .035); } post([-W * .78, .62, -.62], [W * .78, .62, -.62], .04); if (jet) post([0, -.2, -1.12], [0, .62, -.66], .018);
    const y = new THREE.Group(); y.position.set(0, -.56, -.56); g.add(y); const yk = m(0x111214, .6); const h = new THREE.Shape(); void h; for (const k of [-1, 1]) { y.add(tube(V3(0, 0, 0), V3(k * .13, .015, .01), .017, yk), tube(V3(k * .13, .0, .01), V3(k * .145, .12, .0), .019, yk)); } y.add(tube(V3(0, 0, 0), V3(0, -.12, -.2), .018, yk));
    this.ck = { pn, s, cam, g, cv, x: cv.getContext('2d'), tx, yoke: y, sun, t: 9 };
  }
  drawInstruments() {
    const c = this.ck.x, s = this.sim, i = s.ils(); c.fillStyle = '#0a0d10'; c.fillRect(0, 0, 1024, 384); if (!s.battery) { this.ck.tx.needsUpdate = true; return; }
    this.att(c, 24, 20, 330, 344, true, i);
    c.save(); c.translate(530, 192); c.strokeStyle = '#7fd8c8'; c.lineWidth = 2; for (const r of [60, 120, 165]) { c.beginPath(); c.arc(0, 0, r, 0, 7); c.stroke(); } c.beginPath(); c.arc(0, 0, 168, 0, 7); c.clip(); this.nav(c, 165); c.restore(); c.fillStyle = '#eafff8'; c.font = 'bold 26px Arial'; c.textAlign = 'center'; c.fillText(this.hdg() + '°', 530, 30);
    s.engines.forEach((e, k) => { const n = s.engines.length, x = 770 + (k % 2) * 130 - (n === 1 ? -65 : 0), y = n > 2 ? 90 + Math.floor(k / 2) * 150 : 120; c.lineWidth = 11; c.strokeStyle = '#26343c'; c.beginPath(); c.arc(x, y, 46, 2.4, 7.0); c.stroke(); c.strokeStyle = e.fail ? '#ff4d4d' : '#5ff0c0'; c.beginPath(); c.arc(x, y, 46, 2.4, 2.4 + e.n * 4.6); c.stroke(); c.fillStyle = '#fff'; c.font = 'bold 27px Arial'; c.fillText(Math.round(e.n * 100), x, y + 9); });
    c.font = '20px Arial'; c.fillStyle = '#9fb6bd'; c.fillText(this.cfg.plane.jet ? 'N1 %' : 'RPM %', 835, 24); c.textAlign = 'left'; c.fillStyle = '#ffd98a'; c.fillText('FUEL ' + Math.round(s.fuel) + '%', 710, 368); c.fillStyle = s.gearPos > .95 ? '#5ff08a' : s.gearPos < .05 ? '#666' : '#ff9a4a'; c.fillText('GEAR', 850, 368); c.fillStyle = '#8fd7ff'; c.fillText('FLAP ' + FLAP_DEG[s.flap], 920, 368); this.ck.tx.needsUpdate = true;
  }
  att(c, X, Y, W, H, big, i) { // אופק מלאכותי עם מעוייני ILS
    const s = this.sim, cx = X + W / 2, cy = Y + H / 2, k = H / 44; c.save(); c.beginPath(); c.roundRect(X, Y, W, H, 10); c.clip(); c.translate(cx, cy); c.rotate(-s.phi); c.translate(0, s.th * D2 * k);
    c.fillStyle = '#2f7fc4'; c.fillRect(-W * 1.5, -H * 4, W * 3, H * 4); c.fillStyle = '#7a5230'; c.fillRect(-W * 1.5, 0, W * 3, H * 4); c.strokeStyle = '#fff'; c.lineWidth = big ? 3 : 1.6; c.beginPath(); c.moveTo(-W * 1.5, 0); c.lineTo(W * 1.5, 0); for (let a = -30; a <= 30; a += 5) if (a) { const w = a % 10 ? .09 : .2; c.moveTo(-W * w, -a * k); c.lineTo(W * w, -a * k); } c.stroke(); c.restore();
    c.save(); c.strokeStyle = '#ffd24a'; c.lineWidth = big ? 6 : 3; c.beginPath(); c.moveTo(cx - W * .3, cy); c.lineTo(cx - W * .11, cy); c.lineTo(cx - W * .11, cy + H * .035); c.moveTo(cx + W * .3, cy); c.lineTo(cx + W * .11, cy); c.lineTo(cx + W * .11, cy + H * .035); c.stroke(); c.fillStyle = '#ffd24a'; c.fillRect(cx - 2, cy - 2, 4, 4);
    if (i.valid && !s.ground) { const g = clamp((s.y - i.gsAlt) / Math.max(14, i.dist * .012), -1, 1), d = (x, y) => { const q = big ? 11 : 5; c.beginPath(); c.moveTo(x, y - q); c.lineTo(x + q, y); c.lineTo(x, y + q); c.lineTo(x - q, y); c.closePath(); c.fillStyle = '#ff5fd2'; c.fill(); }; c.fillStyle = 'rgba(0,0,0,.45)'; c.fillRect(X + W - W * .09, Y + H * .12, W * .09, H * .76); c.fillRect(X + W * .12, Y + H - H * .09, W * .76, H * .09); c.fillStyle = '#fff'; c.fillRect(X + W - W * .09, cy - 1, W * .09, 2); c.fillRect(cx - 1, Y + H - H * .09, 2, H * .09); d(X + W - W * .045, cy + g * H * .33); d(cx + i.loc * W * .33, Y + H - H * .045); }
    if (big) { c.fillStyle = '#fff'; c.font = 'bold 30px Arial'; c.textAlign = 'left'; c.fillText(Math.round(s.V * 3.6), X + 8, cy + 10); c.textAlign = 'right'; c.fillText(Math.round(s.agl * 3.281), X + W - 34, cy + 10); } c.restore();
  }
  hdg() { let h = (this.sim.psi + this.world.brg0) * D2; h = Math.round((h % 360 + 360) % 360); return String(h || 360).padStart(3, '0'); }
  nav(c, R) { // כיוון הטיסה למעלה
    const s = this.sim, w = this.world, i = s.ils(), rg = clamp(Math.hypot(w.to.x - s.x, w.to.z - s.z) * 1.15, 2600, 20000), k = R / rg, ps = s.psi, tr = (x, z) => { const dx = x - s.x, dz = z - s.z; return [(dx * Math.cos(ps) + dz * Math.sin(ps)) * k, (-dx * Math.sin(ps) + dz * Math.cos(ps)) * k]; }; void i;
    const L = (a, b, col, wd) => { c.strokeStyle = col; c.lineWidth = wd; c.beginPath(); c.moveTo(...a); c.lineTo(...b); c.stroke(); }, u = R / 60;
    const pts = [[s.x, s.z]]; if (s.o.wps) s.o.wps.slice(s.wp).forEach(p => pts.push([p.x, p.z])); const f = rwyPoint(w.to, -w.to.len / 2 - 6200); if (rwyLocal(w.to, s.x, s.z).along < -w.to.len / 2 - 6200) pts.push([f.x, f.z]); const th = rwyPoint(w.to, -w.to.len / 2); pts.push([th.x, th.z]);
    for (let q = 1; q < pts.length; q++) L(tr(...pts[q - 1]), tr(...pts[q]), '#e06ad0', 1.4 * u);
    for (const r of [w.from, w.to]) { const a = rwyPoint(r, -r.len / 2), b = rwyPoint(r, r.len / 2); L(tr(a.x, a.z), tr(b.x, b.z), r === w.to ? '#5ff0a0' : '#cfd8dc', 3 * u); }
    if (s.o.wps) s.o.wps.forEach((p, q) => { if (q < s.wp) return; const [x, y] = tr(p.x, p.z); c.strokeStyle = '#5ff0c0'; c.beginPath(); c.arc(x, y, 3.4 * u, 0, 7); c.stroke(); });
    c.fillStyle = '#fff'; c.beginPath(); c.moveTo(0, -6 * u); c.lineTo(4 * u, 5 * u); c.lineTo(0, 2.4 * u); c.lineTo(-4 * u, 5 * u); c.fill();
  }

  /* --- פקודות --- */
  msg(t, kind = '', ms = 3200) { const e = $('fl-msg'); e.textContent = t; e.className = kind; e.hidden = false; this.msgT = ms / 1000; }
  engine(i) { const r = this.sim.engineBtn(i); if (r === 'battery') this.msg('קודם מפעילים את המצבר', 'warn'); else if (r === 'pump') this.msg('קודם פותחים את הדלק', 'warn'); else if (r === 'fuel') this.msg('אין דלק!', 'bad'); }
  autoStart() { const s = this.sim; if (!s.battery) s.toggleBattery(); if (!s.pump) s.togglePump(); s.engines.forEach((e, i) => { if (!e.on && !e.starting) setTimeout(() => { if (!s.over && !e.on && !e.starting) s.engineBtn(i); }, 300 + i * (s.p.jet ? 1500 : 900)); }); }
  gear() { const r = this.sim.toggleGear(); if (r === 'fixed') this.msg('במטוס הזה הגלגלים קבועים'); if (r === 'ground') this.msg('אי אפשר לקפל גלגלים על הקרקע', 'warn'); if (r === 'jam') { this.msg('הגלגלים תקועים! לחץ שוב לפתיחת חירום', 'bad'); sfx.alarm(); } }
  flaps(i) { const s = this.sim; if (i === undefined) i = (s.flap + 1) % 4; if (s.setFlap(i) === 'fast') this.msg('מהר מדי למדפים. האט קודם', 'warn'); }
  preset(m) { const s = this.sim; if (m === 'takeoff') this.flaps(1); if (m === 'cruise') { this.flaps(0); if (!s.ground && s.gearDown && !s.p.fixedGear && s.agl > 20) this.gear(); } if (m === 'landing') { if (!s.p.fixedGear && !s.gearDown) this.gear(); this.flaps(s.ils().dist < 6500 || s.V < s.vapp * 1.25 ? 3 : 2); } this.mode = m; }
  ap() { const s = this.sim; if (s.ap) { s.ap = false; s.sx = s.sy = 0; this.speed = 1; tone(500, .2, 'square', .05); return; } if (s.canAP()) { s.ap = true; s.sx = s.sy = 0; tone(900, .15, 'sine', .1); this.msg('טייס אוטומטי פעיל. גלגלים ומדפים עליך', 'good'); } else this.msg(s.ground || s.agl < 100 ? 'הטייס האוטומטי זמין מעל 330 רגל' : 'קודם עוברים את שתי נקודות הניווט', 'warn'); }
  warp() { const s = this.sim; if (this.speed > 1) this.speed = 1; else if (!s.ap) this.msg('האצת זמן עובדת רק עם טייס אוטומטי', 'warn'); else if (s.ils().dist < 9500) this.msg('קרוב מדי ליעד להאצת זמן', 'warn'); else this.speed = 5; }
  camera() { this.camMode = CAMS[(CAMS.indexOf(this.camMode) + 1) % CAMS.length]; this.cfg.cam = this.camMode; this.tw = null; this.look.x = this.look.y = 0; txt('cam-name', CAM_HE[this.camMode]); this.place(0, true); }
  setThr(v) { this.sim.thr = clamp(v, 0, 1); if (this.sim.ap && this.userThr) this.msg('הטייס האוטומטי שולט במצערת', 'warn'); this.thrUI(); }
  thrUI() { const p = Math.round(this.sim.thr * 100); if (p === this.pThr) return; this.pThr = p; $('thr-fill').style.height = p + '%'; $('thr-knob').style.bottom = p + '%'; txt('thr-pct', p + '%'); }
  yoke(x, y) { const s = this.sim; if (s.ap && (Math.abs(x) > .25 || Math.abs(y) > .25)) { s.ap = false; this.speed = 1; this.msg('הטייס האוטומטי נותק. ההגה אצלך', 'warn'); tone(500, .25, 'square', .05); } if (!s.ap) { s.sx = Math.sign(x) * Math.abs(x) ** 1.35; s.sy = Math.sign(y) * Math.abs(y) ** 1.35; } this.yokeUI(x, y); }
  yokeUI(x, y) { const b = $('yoke').clientWidth / 2 - 24; $('yoke-h').style.transform = `translate(${x * b}px,${y * b}px) rotate(${x * 40}deg)`; }

  bind() {
    const s = this.sim, on = (id, f) => { $(id).onclick = () => { sfx.click(); f(); }; };
    on('eng-open', () => $('eng-panel').classList.toggle('open')); on('eng-close', () => $('eng-panel').classList.remove('open')); on('bat', () => s.toggleBattery()); on('pump', () => s.togglePump()); on('auto-start', () => this.autoStart());
    on('gear-btn', () => this.gear()); on('flap-btn', () => this.flaps()); on('brake-btn', () => { s.brake = !s.brake; }); on('light-btn', () => { s.lights = !s.lights; }); on('ap-btn', () => this.ap()); on('cam-btn', () => this.camera()); on('warp-btn', () => this.warp()); on('radar-tg', () => $('radar-box').classList.toggle('min'));
    for (const m of ['takeoff', 'cruise', 'landing']) on('m-' + m, () => this.preset(m));
    const drag = (el, move, up) => { let id = null; el.onpointerdown = e => { id = e.pointerId; try { el.setPointerCapture(id); } catch (x) {} move(e, true); e.preventDefault(); }; el.onpointermove = e => { if (e.pointerId === id) move(e); }; el.onpointerup = el.onpointercancel = e => { if (e.pointerId === id) { id = null; up && up(); } }; };
    const tk = $('thr-track'); drag(tk, e => { const b = tk.getBoundingClientRect(); this.userThr = true; this.setThr((b.bottom - e.clientY) / b.height); }, () => { this.userThr = false; });
    const yk = $('yoke'); drag(yk, e => { this.held = true; const b = yk.getBoundingClientRect(), m = b.width / 2 - 16; this.yoke(clamp((e.clientX - b.left - b.width / 2) / m, -1, 1), clamp((e.clientY - b.top - b.height / 2) / m, -1, 1)); }, () => { this.held = false; this.yoke(0, 0); });
    let lx, ly; const cv = this.r.domElement; drag(cv, (e, first) => { if (!first) { this.look.x = clamp(this.look.x - (e.clientX - lx) * .006, -3.1, 3.1); this.look.y = clamp(this.look.y + (e.clientY - ly) * .005, -.7, 1.1); this.look.idle = 0; this.look.held = true; } lx = e.clientX; ly = e.clientY; }, () => { this.look.held = false; });
    const K = this.keys = {}; this.kd = e => { if (e.target.tagName === 'INPUT') return; const k = e.code; K[k] = true; if (e.repeat) return; const f = { KeyG: () => this.gear(), KeyF: () => this.flaps(), KeyB: () => { s.brake = !s.brake; }, KeyL: () => { s.lights = !s.lights; }, KeyC: () => this.camera(), KeyP: () => this.ap(), KeyT: () => this.warp(), KeyE: () => this.autoStart() }[k]; if (f) f(); if (/Arrow|Space/.test(k) || e.ctrlKey && (f || /Key[WASD]/.test(k))) e.preventDefault(); }; this.ku = e => { K[e.code] = false; if (/Arrow|Key[WASD]/.test(e.code) && !this.sim.ap) this.yoke(0, 0); };
    this.unkey = bindKeys(this.kd, this.ku, () => { if (!Object.values(K).some(Boolean)) return; for (const k in K) K[k] = false; if (!s.ap) this.yoke(0, 0); });
  }
  // הטיית הטלפון נכנסת באותו מקום שבו נכנס ההגה שעל המסך
  tiltTick(dt) { const K = this.keys, busy = this.held || ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyA', 'KeyD', 'KeyW', 'KeyS'].some(k => K[k]), t = tilt.steer(this, dt, this.sim.ap, busy); if (t) this.yoke(t.x, t.y); }
  keysTick(dt) { const K = this.keys, x = (K.ArrowRight || K.KeyD ? 1 : 0) - (K.ArrowLeft || K.KeyA ? 1 : 0), y = (K.ArrowDown || K.KeyS ? 1 : 0) - (K.ArrowUp || K.KeyW ? 1 : 0); if (x || y) this.yoke(x * .75, y * .7); if (K.ShiftLeft || K.PageUp) this.setThr(this.sim.thr + dt * .5); if (K.ControlLeft || K.PageDown) this.setThr(this.sim.thr - dt * .5); }

  /* --- מצלמה --- */
  place(dt, snap) {
    const s = this.sim, m = this.model, L = this.size, c = this.cam; m.position.set(s.x, s.y, s.z); planeQuat(m.quaternion, s.psi, s.th, s.phi); if (this.shake > .01) { m.position.y += (Math.random() - .5) * this.shake * .12; }
    if (!this.look.held) { this.look.idle += dt; if (this.look.idle > 2.5 && this.camMode !== 'wing') { this.look.x *= 1 - Math.min(1, dt * 2); this.look.y *= 1 - Math.min(1, dt * 2); } }
    const ck = this.camMode === 'cockpit'; m.visible = !ck; c.near = ck ? .5 : 1;
    if (ck) { const e = planeSpec(this.cfg.plane.id).eye; c.position.set(...e).applyQuaternion(m.quaternion).add(m.position); c.quaternion.copy(m.quaternion).multiply(_q.setFromEuler(_e.set(-.05 - this.look.y, this.look.x, 0, 'YXZ'))); }
    else if (this.camMode === 'chase') {
      const d = L * (this.W < this.H ? 2.0 : 1.7) + 4, yaw = this.yaw === undefined || snap ? s.psi : this.yaw + wrap(s.psi - this.yaw) * Math.min(1, dt * 2.6); this.yaw = yaw; const pt = this.pt = snap || this.pt === undefined ? 0 : this.pt + ((s.ground ? 0 : s.gam * .75) - this.pt) * Math.min(1, dt * 2);
      const a = yaw + this.look.x, el = .2 + this.look.y - pt, y = Math.sin(el) * d; c.position.set(s.x - Math.sin(a) * d * Math.cos(el), s.y + L * .1 + y, s.z + Math.cos(a) * d * Math.cos(el));
      const g = Math.max(0, this.world.height(c.position.x, c.position.z)) + 1.2; if (c.position.y < g) c.position.y = g; c.up.set(0, 1, 0); c.lookAt(s.x + Math.sin(yaw) * L * .4, s.y + L * .16, s.z - Math.cos(yaw) * L * .4); c.rotateZ(-s.phi * .16);
    } else if (this.camMode === 'wing') { const sp = planeSpec(this.cfg.plane.id), t = sp.wing[sp.wing.length - 1][0]; c.position.set(-(t * 1.05 + L * .5) * Math.cos(this.look.x), L * .22 + this.look.y * L, -L * .55 + Math.sin(this.look.x) * L).applyQuaternion(_q.setFromEuler(_e.set(s.th * .6, -s.psi, -s.phi * .8, 'YXZ'))).add(m.position); c.up.set(0, 1, 0); c.lookAt(s.x, s.y + L * .05, s.z); }
    else { const far = !this.tw || Math.hypot(this.tw.x - s.x, this.tw.z - s.z) > 420 + L * 8; if (far) { const f = s.ground && s.V < 5 ? 90 : 260 + L * 4, sd = 40 + L * 1.4, x = s.x + Math.sin(s.psi) * f + Math.cos(s.psi) * sd, z = s.z - Math.cos(s.psi) * f + Math.sin(s.psi) * sd; this.tw = new THREE.Vector3(x, Math.max(Math.max(0, this.world.height(x, z)) + 3, s.y - (s.agl > 60 ? 12 : 1e3) + (s.agl > 60 ? 0 : 0)), z); } c.position.copy(this.tw); c.up.set(0, 1, 0); c.lookAt(s.x, s.y, s.z); }
    const bf = this.W > this.H ? 50 : 62, f = this.camMode === 'tower' ? clamp(2 * Math.atan(L * (this.W > this.H ? .8 : 1.5) / Math.max(20, c.position.distanceTo(m.position))) * D2, 7, bf) : bf; if (Math.abs(f - c.fov) > .05) { c.fov = f; c.updateProjectionMatrix(); }
    c.updateMatrixWorld();
  }

  guide() {
    const s = this.sim, i = s.ils(), p = this.cfg.plane, vr = p.vr, km = Math.round(s.V * 3.6), jet = p.jet;
    if (s.fault) return { engine: ['תקלה: מנוע כבה!', 'פתח "מנועים" והתנע מחדש. שמור מהירות והנמך אף', 1], elec: ['תקלה: אין חשמל', 'פתח "מנועים" והדלק שוב את המצבר', 1], gear: ['תקלה: הגלגלים תקועים', 'לחץ "גלגלים" פעמיים לפתיחת חירום', 1] }[s.fault.type];
    if (s.touch) return s.thr > .2 ? ['נגעת בקרקע', 'משוך את המצערת ל-0'] : s.brake ? ['בלימה', 'שמור על קו האמצע עד עצירה מלאה'] : ['נגעת בקרקע', 'לחץ "בלמים"'];
    if (s.ground) {
      if (!s.battery) return ['התנעה', 'הדלק את המצבר']; if (!s.pump) return ['התנעה', 'פתח את הדלק']; const on = s.running; if (on < p.eng) return s.engines.some(e => e.starting) ? ['מתניע...', 'המתן שהסל״ד יעלה ויתייצב'] : ['התנעה', p.eng > 1 ? `התנע את כל המנועים (${on}/${p.eng})` : 'לחץ על כפתור המנוע'];
      if (s.flap === 0 && s.V < 15) return ['הכנה להמראה', 'פתח מדפים ל-10° (כפתור "המראה")']; if (s.brake) return ['מוכן להמראה', 'שחרר בלמים והעלה מצערת ל-100%']; if (s.thr < .85) return ['המראה', 'מצערת עד הסוף, ל-100%'];
      return km < vr ? ['ריצת המראה', `שמור על קו האמצע. מרימים אף ב-${vr} קמ״ש`] : ['הרם אף!', 'משוך את ההגה למטה בעדינות'];
    }
    if (s.stall) return ['הזדקרות!', 'הורד אף והוסף מצערת', 1]; if (s.fuel <= 0) return ['נגמר הדלק', 'דאה למקום נחיתה', 1];
    const wp = s.o.wps && s.o.wps[s.wp];
    if (s.airT < 200 && i.dist > 9000 && s.agl < 90 && !s.gsCap) return s.gearDown && !p.fixedGear && s.agl > 15 ? ['טיפוס', 'קפל גלגלים'] : ['טיפוס', 'שמור אף קצת מעל האופק'];
    if (wp) return [`נקודת ניווט ${s.wp + 1} מתוך ${s.o.wps.length}`, `טוס דרך הטבעת הירוקה · גובה ${Math.round(wp.y * 3.281 / 50) * 50} רגל`];
    if (!s.ap && i.dist > 9000 && s.y > s.profile(i.dist) + 160) return ['הנמכה', `הנמך ל-${Math.round(s.profile(i.dist) * 3.281 / 100) * 100} רגל והורד מצערת`];
    if (i.dist > 10500 || Math.abs(i.cross) > i.dist * .5 + 300) return s.flap ? ['טיפוס', 'סגור מדפים (כפתור "שיוט")'] : s.ap ? ['שיוט', 'הטייס האוטומטי מטיס. אפשר להאיץ זמן'] : ['שיוט', `טוס לפי הקו הוורוד. גובה ${Math.round(this.cfg.plan.cruiseAlt * 3.281 / 100) * 100} רגל, או הפעל AP`];
    if (i.dist < 0) return ['עברת את המסלול', 'הוסף מצערת, טפס והקף לגישה חוזרת'];
    if (!s.gearDown || s.gearPos < 1) return ['גישה', s.gearDown ? 'הגלגלים יורדים...' : 'הורד גלגלים']; if (s.flap < 2) return ['גישה', `האט ל-${Math.round(s.vs0 * 2.3 * 3.6)} קמ״ש ופתח מדפים (כפתור "נחיתה")`];
    if (i.dist < 5500 && s.flap < 3) return ['גישה סופית', 'מדפים מלאים, 40°'];
    const v = Math.round(s.vapp * 3.6); if (s.agl < Math.max(9, s.V * .16)) return ['רכך!', 'מצערת ל-0 והרם אף בעדינות'];
    const h = s.y - i.gsAlt, lim = Math.max(8, i.dist * .012); return ['גישה סופית', (h > lim ? 'גבוה מדי, הנמך' : h < -lim ? 'נמוך מדי, הרם' : 'על הגלישה') + ` · מהירות ${v} קמ״ש`];
  }

  ui(force) {
    const s = this.sim, i = s.ils(), c = this.cfg, el = s.battery; this.uiT = (this.uiT || 0) + 1; if (!force && this.uiT % 4) { this.thrUI(); return; }
    const dist = Math.hypot(s.o.to.x - s.x, s.o.to.z - s.z), left = Math.max(0, dist - 1000) / c.plan.D;
    txt('h-spd', el ? Math.round(s.V * 3.6) : '--'); txt('h-alt', el ? Math.max(0, Math.round((s.y - s.gearH - 14) * 3.281 / 10) * 10).toLocaleString() : '--'); txt('h-dist', Math.round(left * c.plan.km).toLocaleString()); const sec = Math.round(Math.max(0, dist - 1000) / Math.max(s.V, c.plane.max / 3.6 * .6)); txt('h-time', Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0')); $('prog').style.width = clamp(1 - left, 0, 1) * 100 + '%';
    const g = this.guide(); txt('g-t', g[0]); txt('g-s', g[1]); cls('guide', 'bad', g[2]);
    txt('flap-v', FLAP_DEG[s.flap] + '°'); txt('gear-v', s.p.fixedGear ? 'קבועים' : s.gearPos > .98 ? 'פתוחים' : s.gearPos < .02 ? 'מקופלים' : 'בתנועה'); txt('brake-l', s.ground ? 'בלמים' : 'ספוילרים'); txt('brake-v', s.brake ? 'פעילים' : 'משוחררים'); txt('light-v', s.lights ? 'דולקים' : 'כבויים');
    cls('brake-btn', 'hot', s.brake); cls('light-btn', 'act', s.lights); cls('gear-btn', 'act', s.gearPos > .98); cls('flap-btn', 'act', s.flap > 0); cls('ap-btn', 'act', s.ap); txt('ap-v', s.ap ? (s.gsCap ? 'גלישה' : 'פעיל') : 'כבוי'); cls('warp-btn', 'act', this.speed > 1); txt('warp-v', '×' + this.speed);
    const md = s.gearDown && s.flap > 1 ? 'landing' : s.flap === 1 ? 'takeoff' : 'cruise'; for (const m of ['takeoff', 'cruise', 'landing']) cls('m-' + m, 'act', m === md);
    const n = s.running, st = s.engines.some(e => e.starting); txt('eng-t', st ? 'מתניע...' : n === s.engines.length ? (n > 1 ? 'המנועים פועלים' : 'המנוע פועל') : n ? `${n}/${s.engines.length} מנועים` : 'התנעת מנועים'); cls('eng-led', 'on', n === s.engines.length); cls('eng-led', 'mid', st || n && n < s.engines.length); cls('eng-open', 'pulse', s.ground && n < s.engines.length && !$('eng-panel').classList.contains('open') || s.fault && s.fault.type !== 'gear');
    if ($('eng-panel').classList.contains('open')) { cls('bat', 'act', s.battery); cls('pump', 'act', s.pump); [...$('eng-list').children].forEach((b, k) => { const e = s.engines[k]; b.querySelector('i').style.background = `conic-gradient(from 225deg, ${e.fail ? '#ff5a5a' : '#5ff0c0'} ${e.n * 270}deg, #22343d 0 270deg, transparent 0)`; b.querySelector('b').textContent = Math.round(e.n * 100); b.querySelector('.es').textContent = e.starting ? 'מתניע' : e.on ? 'פועל' : e.fail ? 'תקלה' : 'כבוי'; b.classList.toggle('act', e.on); b.classList.toggle('bad', e.fail); b.classList.toggle('mid', e.starting > 0); }); }
    txt('fuel-v', Math.round(s.fuel) + '%'); $('fuel-b').style.width = s.fuel + '%'; txt('hdg', this.hdg() + '°'); const pw = s.o.to.papiW; $('papi').hidden = !(i.valid && i.dist < 9000 && !s.ground); if (pw !== undefined) [...$('papi').children].forEach((e, k) => { e.className = k < pw ? 'w' : 'r'; });
    const rc = $('radar'); if (rc.width && !$('radar-box').classList.contains('min')) { const x = rc.getContext('2d'), R = rc.width / 2; x.clearRect(0, 0, rc.width, rc.height); x.save(); x.translate(R, R); x.strokeStyle = 'rgba(130,220,200,.35)'; x.lineWidth = 1; for (const k of [.35, .7, .98]) { x.beginPath(); x.arc(0, 0, R * k, 0, 7); x.stroke(); } if (el) { x.beginPath(); x.arc(0, 0, R * .98, 0, 7); x.clip(); this.nav(x, R * .95); } x.restore(); }
    const pf = $('pfd'); if (pf.width) { const x = pf.getContext('2d'); x.clearRect(0, 0, pf.width, pf.height); if (el) this.att(x, 0, 0, pf.width, pf.height, false, i); else { x.fillStyle = '#0a1216'; x.fillRect(0, 0, pf.width, pf.height); } }
    if (this.camMode === 'cockpit') this.drawInstruments(); this.thrUI(); if (s.ap) this.yokeUI(clamp(s.sx, -1, 1) * .5, clamp(s.sy, -1, 1) * .5);
  }

  events() {
    const s = this.sim; for (const { type, data } of s.events.splice(0)) {
      if (type === 'click' || type === 'clickoff' || type === 'shutdown') sfx.click(); if (type === 'motor') sfx.motor(); if (type === 'gear') sfx.gear(); if (type === 'starter') { tone(120, s.p.jet ? 3 : 1.4, 'sawtooth', .05, s.p.jet ? 900 : 190); }
      if (type === 'running') { tone(700, .12, 'sine', .08); if (s.running === s.engines.length && s.ground) setTimeout(() => $('eng-panel').classList.remove('open'), 900); }
      if (type === 'liftoff') { this.msg('המראה! ✈️', 'good', 2000); this.shake = 0; } if (type === 'touch') { sfx.chirp(); this.shake = clamp(data.sink * .5, .4, 3); const L = this.size * .1; for (let k = 0; k < 16; k++) this.fx.add(s.x + (k % 2 ? 1 : -1) * L, s.y - s.gearH + .3, s.z, (Math.random() - .5) * 3, 1 + Math.random(), (Math.random() - .5) * 3, 1.2 + L * .5, 1.2, 0xd8d8d8, { grow: 3, a: .5 }); this.speed = 1; $('eng-panel').classList.remove('open'); this.msg(data.sink < 1.2 ? 'נגיעה חלקה!' : data.sink < 2.6 ? 'נגיעה טובה' : 'נגיעה קשה', data.sink < 2.6 ? 'good' : 'warn', 2200); }
      if (type === 'grass') this.msg('ירדת מהמסלול!', 'bad'); if (type === 'apoff') { sfx.chime(); this.msg('הטייס האוטומטי נותק. הנחיתה שלך!', 'warn', 4000); this.speed = 1; this.thrUI(); } if (type === 'gs') this.msg('על שביל הגלישה', 'good');
      if (type === 'fault') { sfx.alarm(); this.speed = 1; this.msg('תקלה! קרא את ההוראות למעלה', 'bad', 4000); if (data.type !== 'gear') $('eng-panel').classList.add('open'); } if (type === 'fixed') { sfx.good(); this.msg('התקלה טופלה', 'good'); setTimeout(() => $('eng-panel').classList.remove('open'), 1200); }
      if (type === 'wp') { sfx.good(); this.rings[data - 1].material.emissive.set(0x444444); this.rings[data - 1].visible = false; this.msg('עברת את הנקודה!', 'good'); } if (type === 'wpmiss') { this.rings[data - 1].visible = false; this.msg('פספסת את הנקודה. ממשיכים', 'warn'); }
      if (type === 'crash') { sfx.boom(); this.fx.boom(s.x, s.y, s.z, Math.min(9, 2.5 + this.size * .1)); this.model.visible = false; if (this.camMode === 'cockpit') this.camMode = 'chase'; this.endT = 2.4; } if (type === 'stopped') { this.endT = 1; sfx.good(); }
    }
    const c = [500, 100, 50, 40, 30, 20, 10], a = s.agl * 3.281; if (!s.ground && s.vsp < -.3 && s.ils().dist < 9000) { for (const k of c) if (this.pa > k && a <= k) say(String(k)); } this.pa = a; if (s.ground && !this.rot && s.V * 3.6 > s.p.vr && !s.touch) { this.rot = true; say('Rotate'); } if (s.stall && this.t - (this.stT || -9) > 4) { this.stT = this.t; say('Stall'); }
  }

  frame(dt) {
    const s = this.sim; this.t += dt; if (this.msgT > 0 && (this.msgT -= dt) <= 0) $('fl-msg').hidden = true; this.keysTick(dt); this.tiltTick(dt);
    if (this.speed > 1 && (!s.ap || s.ils().dist < 9500)) { this.speed = 1; }
    let left = dt * this.speed; while (left > 1e-5 && !s.over) { const h = Math.min(left, 1 / 60); s.step(h); left -= h; } this.events();
    this.shake = Math.max(s.ground && s.V > 3 ? Math.min(.35, s.V * .006) : s.stall ? .8 : 0, this.shake * (1 - dt * 3)); if (!(s.over && !s.over.ok)) this.place(dt); animatePlane(this.model, s, dt, this.night); if (this.spot) this.spot.intensity = s.lights && s.battery ? 260 : 0;
    const w = this.world, inC = w.update(this.model.position, this.cam.position, dt, s.o.wind); $('fog').style.opacity = clamp(inC * 1.5, 0, .82); if (this.rings) this.rings.forEach(o => { o.rotation.z += dt * .4; }); this.fx.update(dt, this.H * this.r.getPixelRatio());
    if (s.spoil || (s.agl > 200 && Math.abs(s.phi) > .5 && s.V > 60)) { const t = planeSpec(this.cfg.plane.id).wing.at(-1); for (const k of [-1, 1]) { _v.set(k * t[0], t[1], t[2] + t[3]).applyQuaternion(this.model.quaternion).add(this.model.position); this.fx.add(_v.x, _v.y, _v.z, 0, 0, 0, this.size * .03, .5, 0xffffff, { a: .28 }); } }
    engineSound(s.p.jet ? 'jet' : 'prop', s.over && !s.over.ok ? 0 : s.power, s.V, s.ground ? Math.min(1, s.V / 60) : 0, s.stall, this.camMode === 'cockpit');
    const r = this.r; r.autoClear = true; r.render(this.scene, this.cam);
    if (this.camMode === 'cockpit') { const k = this.ck; k.cam.quaternion.setFromEuler(_e.set(-.16 - this.look.y, this.look.x, 0, 'YXZ')); k.sun.position.copy(w.sunDir).applyQuaternion(_q.copy(this.model.quaternion).invert()); k.yoke.rotation.z = -(this.model.userData.ax || 0) * .7; k.yoke.position.z = -.56 + (this.model.userData.ay || 0) * .05; if (this.uiT % 4 === 0 && !k.init) { this.drawInstruments(); k.init = 1; } r.autoClear = false; r.clearDepth(); r.render(k.s, k.cam); r.autoClear = true; }
    this.ui(); if (this.endT > 0 && (this.endT -= dt) <= 0) this.done(s);
  }
  dispose() { silence(); this.unkey(); free([this.ck, this.pk], true); this.world.dispose(); $('fl-msg').hidden = true; $('fog').style.opacity = 0; const c = this.r.domElement; c.onpointerdown = c.onpointermove = c.onpointerup = c.onpointercancel = null; }
}
const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3();
