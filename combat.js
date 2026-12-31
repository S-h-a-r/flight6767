// משימת מטוס קרב: המראה, 10 מטרות שמשגרות טילים, וחזרה לנחיתה. מטרים ושניות, y הוא גובה
import * as THREE from 'three';
import { World, rng } from './world.js';
import { FX } from './fx.js';
import { buildFighter, buildBoss, animateFighter, missile, npc } from './military.js';
import { planeQuat, std } from './aircraft.js';
import { Rescue } from './rescue.js';
import { unit } from './data.js';
import { bindKeys } from './keys.js';
import { tilt } from './tilt.js';
import { rwyLocal, clamp, wrap } from './sim.js';
import { engineSound, silence, sfx, say, tone } from './audio.js';

const $ = id => document.getElementById(id), hyp = Math.hypot, D2 = 180 / Math.PI;
const txt = (id, v) => { const e = $(id); v = String(v); if (e.textContent !== v) e.textContent = v; };
export const CC = { money: 25000, cp: 150, clean: 5000, xp: 700, targets: 10, vr: 72.23, samRange: 4300, samSpeed: 370, samTurn: 1.02, samLife: 15, hitR: 15, flareR: 950, flareT: 1.3, flareCd: 3, intR: 3600, intP: .88 };
// שלבים: כל שלב מוסיף מטוסי אויב וטילים מהירים יותר. בשלב האחרון מגיע הבוס
export const STAGES = [
  { t: 'סערה במדבר', foes: 0, cap: 2, gap: 4.4, speed: 370, turn: 1.02, k: 1 },
  { t: 'מיירטים באוויר', foes: 2, cap: 2, gap: 4.1, speed: 380, turn: 1.04, k: 1.25 },
  { t: 'שמיים בוערים', foes: 3, cap: 3, gap: 3.8, speed: 390, turn: 1.06, k: 1.5 },
  { t: 'טבעת האש', foes: 4, cap: 3, gap: 3.4, speed: 400, turn: 1.08, k: 1.8 },
  { t: 'הנשר השחור', foes: 3, cap: 3, gap: 3.6, speed: 400, turn: 1.08, k: 2.4, boss: 6 }
];
export const stagePay = l => ({ money: Math.round(CC.money * STAGES[l - 1].k / 500) * 500, cp: Math.round(CC.cp * (1 + (l - 1) * .2)) });
const START = { x: 0, z: 1380 };
const NAMES = ['סוללת טילים', 'מכ״ם', 'מחסן דלק', 'בונקר', 'מפקדה'];

export class Combat {
  constructor(renderer, cfg, done) {
    this.r = renderer; this.done = done; this.cfg = cfg; this.u = cfg.unit || unit('f16'); this.stick = { x: 0, y: 0 }; this.keys = {}; this.t = 0; this.shake = 0; this.hurt = 0;
    const r = rng(cfg.seed || 1), T = this.layout(r);
    const w = this.world = new World(renderer, { rescue: T.length ? T : [{ x: 0, z: 60000 }], runway: true, corridor: (x, z) => Math.min(...T.map(t => hyp(t.x - x, t.z - z)), z < 2500 && z > -7500 ? Math.abs(x) * .75 : 9e9, 2600), tod: cfg.tod, cruise: 900, seed: 50 + (cfg.seed || 1) % 40, quality: cfg.quality, cloud: .6, parked: (i, q) => npc(['f16', 'f15', 'f35'][Math.floor(q() * 3)]), ...this.extra(T) });
    this.scene = w.scene; w.shadowSize(60); this.fx = new FX(this.scene, 900); this.rw = w.to; this.rwS = { ...w.to, hdg: 0 };
    this.jet = buildFighter(this.u.id); this.jet.rotation.order = 'YXZ'; this.scene.add(this.jet); this.gh = this.jet.userData.gearH;
    this.cam = new THREE.PerspectiveCamera(60, 1, 1, 60000); this.targets = T.map((t, i) => this.site(t, i, r));
    this.s = { phase: 'ready', ...START, y: 10 + this.gh, V: 0, psi: 0, gam: 0, phi: 0, th: 0, thr: 0, gear: 1, gd: true, hp: this.u.hp, atk: this.u.atk, int: this.u.int, missiles: [], shots: [], strikes: [], lock: null, lockP: 0, flareU: -9, flareReady: 0, lastSam: -9, kills: 0, hits: 0, evaded: 0, ap: false, chute: 0 };
    this.foes = []; this.boss = null; this.setLevel(cfg.level || 1); this.stk = { ax: 0, ay: 0 }; w.prime(0, 900); w.updateTerrain(0, -4000, false); this.resize(); this.bind(); this.place(0, true); this.paused = true; this.ui(); this.brief();
  }
  snapshot() {
    const s = this.s; if (['dead', 'over', 'done'].includes(s.phase)) return null;
    const F = f => { const { o, inc, ...q } = f; return { ...q, inc: 0 }; }; return { lvl: this.lvl, foes: this.foes.map(F), boss: this.boss && F(this.boss), bossDone: this.bossDone, t: this.t, rot: this.rot, fin: this.fin, gr: this.gr, alive: this.targets.map(t => t.alive), s: { ...s, missiles: [], shots: [], strikes: [], lock: null, lockP: 0, atk: s.atk + s.strikes.length, lastSam: this.t, flareU: -9, flareReady: 0 } };
  }
  restore(d) { const s = Object.assign(this.s, d.s); if (d.lvl) { this.setLevel(d.lvl); d.foes.forEach((f, i) => { Object.assign(this.foes[i], f); this.foes[i].o.visible = f.alive; }); this.bossDone = d.bossDone; if (d.boss && d.boss.alive) this.spawnBoss(d.boss); } this.t = d.t; this.rot = d.rot; this.fin = d.fin; this.gr = d.gr; this.targets.forEach((t, i) => { t.alive = d.alive[i]; t.live.visible = t.alive; t.dead.visible = !t.alive; }); this.modal(); this.world.updateTerrain(s.x, s.z, true); this.place(0, true); this.ui(); }
  layout(r) {
    const T = []; let guard = 0;
    while (T.length < CC.targets && guard++ < 900) { // פיזור בקשת מצפון לבסיס, במרחק אחת מהשנייה
      const a = -Math.PI / 2 + (r() - .5) * 1.75, d = 5200 + r() * 6200, x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (T.every(t => hyp(t.x - x, t.z - z) > 1500 - guard)) T.push({ x, z });
    }
    return T;
  }
  resize() { const w = this.W = innerWidth, h = this.H = innerHeight, c = this.cam; c.aspect = w / h; this.fov = w > h ? 52 : 68; c.fov = this.fov; c.setViewOffset(w, h, 0, h * ((w > h ? .03 : .085) + (this.vo || 0)), w, h); c.updateProjectionMatrix(); this.r.setSize(w, h, false); if (this.world.uH) this.world.uH.value = h * this.r.getPixelRatio(); const o = $('c-ov'), d = this.od = Math.min(2, devicePixelRatio || 1); o.width = w * d; o.height = h * d; const q = $('c-radar'), b = q.getBoundingClientRect(); if (b.width) { q.width = b.width * d; q.height = b.height * d; } }

  extra() { return {}; }
  actors() { return this.boss ? [...this.foes, this.boss] : this.foes; }
  setLevel(l) {
    this.lvl = l; const L = this.L = STAGES[l - 1]; this.foes.forEach(f => this.world.drop(f.o)); this.foes = [];
    for (let i = 0; i < L.foes; i++) { const a = -Math.PI / 2 + (i - (L.foes - 1) / 2) * .55, o = npc(['f16', 'f35', 'f15'][i % 3], true); this.scene.add(o); const x = Math.cos(a) * 8200, z = Math.sin(a) * 8200; this.foes.push({ air: true, name: 'מטוס אויב', x, z, y: 900, hx: x, hz: z, psi: Math.random() * 6, gam: 0, phi: 0, V: 185, alive: true, cool: 12 + i * 5, brk: 0, inc: 0, o }); }
  }
  all() { return this.boss ? [...this.targets, ...this.foes, this.boss] : [...this.targets, ...this.foes]; }
  get total() { return this.targets.length + this.foes.length + (this.L.boss ? 1 : 0); }
  spawnBoss(d) {
    const o = buildBoss(); o.rotation.order = 'YXZ'; this.scene.add(o); this.boss = { air: true, big: true, name: 'הנשר השחור', a: -Math.PI / 2, x: 0, y: 1100, z: (this.zc || -7200) - 2400, psi: 0, hp: this.L.boss, max: this.L.boss, alive: true, cool: this.t + 6, inc: 0, o, ...d };
    if (!d) { sfx.alarm(); say('Warning. Boss approaching'); this.msg('הנשר השחור הגיע! צריך 6 פגיעות', 'bad', 4500); }
  }
  fly(dt) { this.flyFoes(dt); this.flyBoss(dt); }
  flyFoes(dt) {
    const s = this.s, W = this.world, act = s.missiles.filter(m => !m.decoy).length;
    for (const f of this.foes) {
      if (!f.alive) { if (f.fall > 0) { f.fall -= dt; f.y -= (90 + (3 - f.fall) * 60) * dt; f.x += Math.sin(f.psi) * 130 * dt; f.z -= Math.cos(f.psi) * 130 * dt; f.phi += dt * 4; f.gam = -.6; if (Math.random() < .7) this.fx.add(f.x, f.y, f.z, 0, 4, 0, 9, 3, Math.random() < .4 ? 0xff8a2a : 0x25211f, { grow: 3, a: .6 }); if (f.y < W.height(f.x, f.z) + 4 || f.fall <= 0) { f.fall = 0; f.o.visible = false; this.fx.boom(f.x, f.y, f.z, 8); } } continue; }
      const d = this.dist(f), hunt = this.flying && !s.gd && d < 7000, to = Math.atan2(s.x - f.x, -(s.z - f.z)); let want = hunt ? to : hyp(f.x - f.hx, f.z - f.hz) > 1600 ? Math.atan2(f.hx - f.x, -(f.hz - f.z)) : f.psi + .5; if (hunt && d < 650 && f.brk < this.t) { f.brk = this.t + 4; f.side = Math.random() < .5 ? 1.7 : -1.7; } if (f.brk > this.t) want = to + Math.PI + f.side * .4;
      const q = clamp(wrap(want - f.psi) * 1.3, -.36, .36); f.psi = wrap(f.psi + q * dt); f.phi += (q / .36 * 1.15 - f.phi) * Math.min(1, dt * 2.5); const gy = Math.max(W.height(f.x, f.z), W.height(f.x + Math.sin(f.psi) * 500, f.z - Math.cos(f.psi) * 500)), alt = clamp(hunt ? s.y + 60 : 900, gy + 280, 2400); f.gam += (clamp((alt - f.y) / 450, -.35, .45) - f.gam) * Math.min(1, dt * 1.5); f.V = 185; f.x += Math.sin(f.psi) * f.V * dt; f.z -= Math.cos(f.psi) * f.V * dt; f.y = Math.max(gy + 60, f.y + Math.sin(f.gam) * f.V * dt);
      if (hunt && d < 3300 && d > 700 && Math.abs(wrap(to - f.psi)) < .5 && f.cool < this.t && act < this.L.cap + 1 && s.missiles.length < 6) { f.cool = this.t + 11; this.launch(f, Math.sin(f.psi), 0, -Math.cos(f.psi), 230, .92); this.msg('מטוס אויב שיגר עליך!', 'bad', 1500); }
    }
  }
  flyBoss(dt) {
    const s = this.s, act = s.missiles.filter(m => !m.decoy).length, b = this.boss; if (!b) { if (this.L.boss && this.flying && this.targets.every(t => !t.alive) && this.foes.every(f => !f.alive) && !this.bossDone) this.spawnBoss(); return; }
    if (!b.alive) { if (b.fall > 0) { b.fall -= dt; b.y -= 45 * dt; b.phi = (b.phi || 0) + dt * .25; if (Math.random() < dt * 9) { this.fx.boom(b.x + (Math.random() - .5) * 70, b.y, b.z + (Math.random() - .5) * 40, 6); if (Math.random() < .5) sfx.boom(); } if (b.fall <= 0) { b.o.visible = false; this.fx.boom(b.x, b.y, b.z, 26); sfx.boom(); this.shake = 1.4; } } return; }
    b.a += 105 / 2400 * dt; const nx = Math.cos(b.a) * 2400, nz = (this.zc || -7200) + Math.sin(b.a) * 2400; b.psi = wrap(Math.atan2(-Math.sin(b.a), -Math.cos(b.a))); b.x = nx; b.z = nz; b.y = 1100 + Math.sin(this.t * .3) * 60; b.phi = .16; const d = this.dist(b); if (b.hp < b.max && Math.random() < dt * (b.max - b.hp) * 5) this.fx.add(b.x + (Math.random() - .5) * 50, b.y + 3, b.z, 0, 5, 0, 13, 4, Math.random() < .3 ? 0xff8a2a : 0x25211f, { grow: 3, a: .6 });
    if (this.flying && !s.gd && d < 5400 && b.cool < this.t && act < 4) { b.cool = this.t + (b.hp <= 2 ? 5 : 6.5); for (const k of [-1, 1]) this.launch({ x: b.x + Math.cos(b.psi) * 24 * k, y: b.y - 4, z: b.z + Math.sin(b.psi) * 24 * k }, Math.cos(b.psi) * k * .7, -.2, Math.sin(b.psi) * k * .7, 180, .9); this.msg('הבוס שיגר מטח כפול!', 'bad', 1600); }
  }
  launch(p, dx, dy, dz, v, turn) { this.s.missiles.push({ x: p.x, y: p.y, z: p.z, dx, dy, dz, v, turn, age: dy ? 0 : .6, o: this.mis(0xd01f2e, 1.5) }); if (this.t - (this.at || -9) > 2) { sfx.alarm(); this.at = this.t; } }

  /* --- מטרות --- */
  site(t, i, r) {
    const M = this.world.M, g = new THREE.Group(), kind = i % 5, y = this.world.height(t.x, t.z); g.position.set(t.x, y, t.z); g.rotation.y = r() * 6.28; this.scene.add(g); const live = new THREE.Group(), dead = new THREE.Group(); dead.visible = false; g.add(live, dead);
    const box = (G, w, h, d, x, Y, z, m, ry = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, Y + h / 2, z); o.rotation.y = ry; o.castShadow = o.receiveShadow = true; G.add(o); return o; }, geo = (q, m, x, Y, z) => { const o = new THREE.Mesh(q, m); o.position.set(x, Y, z); o.castShadow = o.receiveShadow = true; live.add(o); return o; };
    const fl = new THREE.Mesh(new THREE.CircleGeometry(58, 36).rotateX(-Math.PI / 2), M.sand); fl.position.y = .1; fl.receiveShadow = true; g.add(fl);
    for (let k = 0; k < 22; k++) { const a = k / 22 * 6.283; if (k % 11 < 2) continue; box(live, 12, 3, 3, Math.cos(a) * 54, 0, Math.sin(a) * 54, M.brick, -a + 1.571); }
    const lr = Rescue.prototype.launcher; lr(live, -24, -14, M); lr(live, 26, 18, M); let spin = null;
    if (kind === 0) { lr(live, 0, 26, M); lr(live, 8, -30, M); box(live, 9, 5, 5, 0, 0, 0, M.olive); }
    if (kind === 1) { geo(new THREE.CylinderGeometry(6, 8, 12, 12), M.brick, 0, 6, 0); spin = geo(new THREE.SphereGeometry(9, 22, 10, 0, 6.3, 0, 1.05), new THREE.MeshStandardMaterial({ color: 0xc4c8c2, side: THREE.DoubleSide, roughness: .5 }), 0, 19, 0); spin.rotation.x = 1.9; }
    if (kind === 2) for (const [x, z] of [[-9, 8], [9, 8], [0, -9]]) { geo(new THREE.CylinderGeometry(7.5, 7.5, 9, 24), M.wall, x, 4.5, z); geo(new THREE.CylinderGeometry(7.6, 7.6, .8, 24), M.red, x, 9, z); }
    if (kind === 3) { box(live, 30, 6, 22, 0, 0, 0, M.brick); box(live, 24, 3, 16, 0, 6, 0, M.sand); box(live, 7, 4, 1, 0, 0, 11.2, M.dark); }
    if (kind === 4) { box(live, 24, 11, 14, 0, 0, 0, M.wall); box(live, 12, 5, 10, 0, 11, 0, M.sand); geo(new THREE.CylinderGeometry(.3, .4, 16, 8), M.red, 4, 24, 0); box(live, 12, 5, 10, -20, 0, 16, M.sand); }
    const ch = std(0x1c1916, 1); for (let k = 0; k < 30; k++) { const a = r() * 6.28, d = r() * 34; box(dead, 2 + r() * 8, 1 + r() * 4, 2 + r() * 7, Math.cos(a) * d, -.5, Math.sin(a) * d, k % 3 ? ch : M.brick, r() * 3).rotation.z = (r() - .5) * .6; }
    const sc = new THREE.Mesh(new THREE.CircleGeometry(46, 28).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x17130f, roughness: 1, transparent: true, opacity: .85 })); sc.position.y = .25; dead.add(sc);
    return { ...t, y, i, kind, live, dead, spin, alive: true, cool: 0, inc: 0 };
  }

  /* --- ממשק --- */
  modal(h) { $('modal-card').innerHTML = h || ''; $('modal').hidden = !h; if (h) { this.stick.x = this.stick.y = 0; $('c-knob').style.transform = ''; } else tilt.gentle(); this.paused = !!h; }
  btns(m) { for (const [id, f] of Object.entries(m)) $(id).onclick = () => { sfx.click(); f(); }; }
  brief() {
    const L = this.L, P = stagePay(this.lvl), top = this.cfg.top || 1; this.modal(`<div class="mart jet"></div><h2>שלב ${this.lvl}: ${L.t}</h2><div class="stg">${STAGES.map((q, i) => `<button data-l="${i + 1}" class="${i + 1 === this.lvl ? 'act' : ''}" ${i + 1 > top ? 'disabled' : ''}>${i + 1 > top ? '<svg><use href="#i-lock"/></svg>' : i + 1}${q.boss ? '<em>בוס</em>' : ''}</button>`).join('')}</div>
      <div class="facts"><div><span>מטרות קרקע</span><b>${CC.targets}</b></div><div><span>מטוסי אויב</span><b>${L.foes}${L.boss ? ' + בוס' : ''}</b></div><div><span>פרס</span><b>${P.money.toLocaleString()} ₪</b></div></div>
      <ul><li><b>המראה:</b> מצערת למעלה, ובמהירות 260 מושכים את ההגה למטה.</li><li><b>תקיפה:</b> מכוונים את האף למטרה, "התבייתות" ואז "שיגור".</li><li><b>הגנה:</b> "יירוט" מרחוק, "התחמקות" כשהטיל קרוב.</li><li><b>סיום:</b> חוזרים, מורידים גלגלים ונוחתים. אפשר גם לנחות באמצע כדי להתחמש.</li></ul>${tilt.hold}<button class="btn go" id="q1">להמראה!</button><button class="btn sec" id="q2">חזרה לתפריט</button>`);
    this.btns({ q1: () => { this.cfg.onStage?.(this.lvl); this.modal(); }, q2: () => this.done('exit') }); $('modal-card').querySelectorAll('.stg button').forEach(b => { b.onclick = () => { sfx.click(); this.setLevel(+b.dataset.l); this.brief(); this.ui(); }; });
  }
  msg(t, k = 'bad', ms = 2000) { const e = $('c-msg'); e.textContent = t; e.className = 'hmsg ' + k; e.hidden = false; this.mt = ms / 1000; }
  bind() {
    const drag = (el, mv, up) => { let id = null; el.onpointerdown = e => { id = e.pointerId; try { el.setPointerCapture(id); } catch (x) {} mv(e); e.preventDefault(); }; el.onpointermove = e => { if (e.pointerId === id) mv(e); }; el.onpointerup = el.onpointercancel = e => { if (e.pointerId === id) { id = null; up && up(); } }; };
    const st = $('c-stick'); drag(st, e => { this.held = true; const b = st.getBoundingClientRect(), m = b.width * .34; let x = e.clientX - b.left - b.width / 2, y = e.clientY - b.top - b.height / 2; const n = hyp(x, y); if (n > m) { x *= m / n; y *= m / n; } this.stick.x = x / m; this.stick.y = y / m; $('c-knob').style.transform = `translate(${x}px,${y}px)`; }, () => { this.held = false; this.stick.x = this.stick.y = 0; $('c-knob').style.transform = ''; });
    const tk = $('c-thr'); drag(tk, e => { const b = tk.getBoundingClientRect(); this.s.thr = clamp((b.bottom - 14 - e.clientY) / (b.height - 28), 0, 1); });
    const A = { 'c-main': () => this.main(), 'c-int': () => this.intercept(), 'c-flare': () => this.flare(), 'c-lock': () => this.lockOn(), 'c-fire': () => this.fire() }; for (const k in A) $(k).onpointerdown = e => { e.preventDefault(); if (!this.paused) A[k](); };
    const KM = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd', ShiftLeft: 'p', ControlLeft: 'm' }, KA = { Space: 'c-fire', KeyE: 'c-lock', KeyQ: 'c-flare', KeyF: 'c-int', KeyG: 'c-main' };
    this.kd = e => { if (this.paused) return; if (KM[e.code]) { this.keys[KM[e.code]] = 1; e.preventDefault(); } else if (KA[e.code] && !e.repeat) { e.preventDefault(); A[KA[e.code]](); } }; this.ku = e => { if (KM[e.code]) this.keys[KM[e.code]] = 0; }; this.unkey = bindKeys(this.kd, this.ku, () => { this.keys = {}; });
  }
  get flying() { return this.s.phase === 'air'; }
  get left() { return this.targets.filter(t => t.alive).length + this.foes.filter(f => f.alive).length + (this.L.boss && !this.bossDone ? 1 : 0); }
  dist(o) { const s = this.s; return hyp(o.x - s.x, o.y - s.y, o.z - s.z); }
  off(o) { return Math.abs(wrap(Math.atan2(o.x - this.s.x, -(o.z - this.s.z)) - this.s.psi)); }
  main() { // הכפתור הגדול: גלגלים, וחזרה אוטומטית לבסיס
    const s = this.s; if (s.phase === 'ready') { this.msg('העלה את המצערת בצד שמאל', 'good'); return; } if (!this.flying) return;
    if (this.left && !s.gd) { this.msg(`נשארו ${this.left} מטרות. אפשר לנחות בבסיס כדי להתחמש`, 'good', 2600); }
    if (!s.ap && !s.gd && hyp(s.x, s.z + 1500) > 3800) { s.ap = true; tone(900, .15, 'sine', .1); return this.msg('טייס אוטומטי חוזר לבסיס', 'good'); }
    s.gd = !s.gd; sfx.gear(); this.msg(s.gd ? 'הגלגלים יורדים' : 'הגלגלים מתקפלים', 'good', 1400);
  }
  nearSam(maxD, free) { let b = null, d = maxD; for (const m of this.s.missiles) { if (m.decoy || free && m.tgt) continue; const q = this.dist(m); if (q < d) { d = q; b = m; } } return b; }
  intercept() { const s = this.s; if (!this.flying) return; if (!s.int) return this.msg('נגמרו טילי היירוט!'); const m = this.nearSam(CC.intR, true); if (!m) return this.msg('אין טיל אויב בטווח'); s.int--; m.tgt = true; sfx.launch(); s.shots.push({ ...this.pos(), v: s.V + 250, m, hit: Math.random() < CC.intP, o: this.mis(0x2f7fe0, 1) }); }
  flare() {
    const s = this.s; if (!this.flying) return; if (this.t < s.flareReady) return this.msg('ההתחמקות נטענת...'); s.flareReady = this.t + CC.flareCd; s.flareU = this.t + CC.flareT; sfx.flare(); const p = this.jet.position;
    for (let i = 0; i < 30; i++) { const a = Math.random() * 6.28, v = 20 + Math.random() * 45, dx = Math.sin(s.psi) * s.V * .35, dz = -Math.cos(s.psi) * s.V * .35; this.fx.add(p.x, p.y - 1, p.z, dx + Math.cos(a) * v, 8 - Math.random() * 30, dz + Math.sin(a) * v, 5, 1.9, 0xfff2b0, { g: 12, drag: .9, grow: .7, a: 1 }); if (i % 2) this.fx.add(p.x, p.y - 1, p.z, dx + Math.cos(a) * v * .8, -8, dz + Math.sin(a) * v * .8, 4, 2.6, 0xe0e0e0, { drag: 1.4, grow: 5, a: .35 }); }
    if (s.missiles.length && !this.nearSam(CC.flareR + 500)) this.msg('מוקדם מדי! חכה שהטיל יתקרב');
  }
  cand() { let b = null, k = 1e9; const s = this.s; for (const t of this.all()) { if (!t.alive || t.inc) continue; const d = this.dist(t) * (t.big ? .7 : 1), a = this.off(t); if (d > this.u.lock || a > .7) continue; const q = d * (.5 + a * 1.6); if (q < k) { k = q; b = t; } } void s; return b; }
  lockOn() { const s = this.s; if (!this.flying) return; if (!s.atk) return this.msg('נגמרו טילי המתקפה. נחת בבסיס להתחמש'); const t = this.cand(); if (!t) return this.msg(this.left ? 'אין מטרה מולך. כוון את האף לפי החץ' : 'כל המטרות הושמדו!'); if (s.lock !== t) { s.lock = t; s.lockP = 0; tone(1100, .08, 'square', .05); } }
  fire() { const s = this.s; if (!this.flying) return; if (!s.lock || s.lockP < 1) { if (!s.lock) this.lockOn(); else this.msg('עוד רגע, מתביית...', 'good', 900); return; } if (!s.atk) return; s.atk--; if (!s.lock.big) { s.lock.inc = 1; s.lock.incT = 1e9; } sfx.launch(); s.strikes.push({ ...this.pos(), v: s.V + 120, t: s.lock, o: this.mis(0x3a7d44, 1.25), vx: 0, vy: -.2, vz: 0 }); s.lock = null; s.lockP = 0; }
  pos() { const p = this.jet.position; return { x: p.x, y: p.y - 1.2, z: p.z, trail: 0 }; }
  mis(col, k) { const o = missile(3.6, .14, col), g = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glow || (this.glow = Rescue.prototype.fxGlow.call({})), color: 0xffb050, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); g.scale.setScalar(6); g.position.z = 2.4; o.add(g); o.scale.setScalar(k * 1.5); this.scene.add(o); return o; }

  /* --- עדכון --- */
  update(dt) {
    const s = this.s, W = this.world, fx = this.fx; this.t += dt; this.shake = Math.max(0, this.shake - dt * 1.6); this.hurt = Math.max(0, this.hurt - dt); const K = this.keys;
    let ix = this.stick.x, iy = this.stick.y; const t = tilt.steer(this, dt, s.ap, this.held || K.l || K.r || K.u || K.d); if (t) { ix = t.x; iy = t.y; const m = $('c-stick').clientWidth * .34; $('c-knob').style.transform = `translate(${ix * m}px,${iy * m}px)`; } if (K.l || K.r) ix = (K.r ? 1 : 0) - (K.l ? 1 : 0); if (K.u || K.d) iy = (K.d ? 1 : 0) - (K.u ? 1 : 0); if (K.p) s.thr = Math.min(1, s.thr + dt * .8); if (K.m) s.thr = Math.max(0, s.thr - dt * .8);
    if (s.ap) { if (Math.abs(ix) > .3 || Math.abs(iy) > .3) { s.ap = false; this.msg('ההגה אצלך', 'good', 1200); } else [ix, iy] = this.auto(dt); }
    ix = Math.sign(ix) * Math.abs(ix) ** 1.3; iy = Math.sign(iy) * Math.abs(iy) ** 1.3; this.stk.ax += (ix - this.stk.ax) * Math.min(1, dt * 7); this.stk.ay += (iy - this.stk.ay) * Math.min(1, dt * 7);
    s.gear = clamp(s.gear + (s.gd ? 1 : -1) * dt * .6, 0, 1); s.burner = s.thr > .9 && s.phase !== 'dead';
    if (s.phase === 'ready' || s.phase === 'roll') this.ground(dt, ix, iy); else if (this.flying) this.air(dt, ix, iy);
    this.sams(dt); this.fly(dt); this.weapons(dt);
    for (const t of this.targets) { if (t.spin && t.alive) t.spin.rotation.y += dt; if (!t.alive && hyp(t.x - s.x, t.z - s.z) < 5200 && Math.random() < dt * 5) fx.add(t.x + (Math.random() - .5) * 30, t.y + 6, t.z + (Math.random() - .5) * 30, 4, 14 + Math.random() * 8, 2, 20, 6, Math.random() < .2 ? 0xff7a20 : 0x25211f, { grow: 3.5, a: .55, drag: .08 }); }
    if (s.phase === 'dead' && this.t - s.deadAt > 2.3) { s.phase = 'over'; this.fail(); }
  }
  ground(dt, ix, iy) {
    const s = this.s, r = this.gr || this.rwS, l = rwyLocal(r, s.x, s.z), dir = Math.abs(wrap(s.psi)) < 1.57 ? 0 : Math.PI, brake = s.phase === 'roll' && s.landed && s.thr < .15;
    s.V = Math.max(0, s.V + (s.thr * (s.burner ? 13 : 10) - s.V * s.V * .00035 - (s.V > 0 ? .25 : 0) - (brake ? 5.5 + s.chute * 4 : s.thr < .03 ? 2.5 : 0)) * dt); if (s.phase === 'ready' && s.V > 1) s.phase = 'roll'; if (s.landed && s.thr > .5) { s.landed = false; s.chute = 0; }
    const hold = Math.abs(ix) < .08 ? clamp(-(dir ? -l.cross : l.cross) * .012 - wrap(s.psi - dir) * 1.4, -.3, .3) : ix * .3; s.psi = wrap(s.psi + hold * Math.min(1, s.V / 12) * dt * (s.V > 50 ? .55 : 1)); s.phi *= 1 - Math.min(1, dt * 6);
    const up = iy > .12 && s.V > CC.vr * .85; s.th += ((up ? .2 * iy : 0) - s.th) * Math.min(1, dt * 2.6); s.x += Math.sin(s.psi) * s.V * dt; s.z -= Math.cos(s.psi) * s.V * dt; s.y = this.world.height(s.x, s.z) + this.gh; s.gam = 0;
    if (s.V > CC.vr && s.th > .1 && !s.landed) { s.phase = 'air'; s.gam = .05; s.y += .3; s.up = this.t; this.msg('באוויר! לך על המטרות', 'good'); } if (!this.rot && s.V > CC.vr) { this.rot = 1; say('Rotate'); }
    if (Math.abs(l.cross) > 70 || Math.abs(l.along) > 1640) return this.die('המטוס ירד מהמסלול', 'שמור על קו האמצע, ומשוך את ההגה למטה כשמגיעים ל-260 קמ״ש.');
    if (s.landed && s.V < 1.5) { s.V = 0; this.stopped(); }
  }
  stopped() { if (!this.left) { this.s.phase = 'done'; this.win(); } else this.rearm(); }
  rws() { return [this.rw, this.rwS]; }
  air(dt, ix, iy) {
    const s = this.s, u = this.u, W = this.world, D = s.gd; if (s.up && this.t - s.up > 2.4) { s.up = 0; if (s.gd) { s.gd = false; sfx.gear(); } }
    const vt = D ? 58 + s.thr * 95 : 115 + s.thr * (u.v - 115) + (s.burner ? 25 : 0); s.V += clamp(vt - s.V, -22, s.burner ? 34 : 20) * Math.min(1, dt * 1.2);
    const ph = ix * (D ? .6 : 1.32); s.phi += clamp(ph - s.phi, -3.2 * dt, 3.2 * dt); s.psi = wrap(s.psi + Math.sin(s.phi) * u.turn * (D ? .5 : 1) * (1 - .15 * clamp((s.V - 200) / 100, 0, 1)) * dt);
    const agl = s.y - this.gh - Math.max(0, W.height(s.x, s.z)); this.agl = agl;
    if (D) { const ge = agl < 14 ? .5 + agl / 28 : 1, tg = s.up ? .14 + Math.max(0, iy) * .1 : -.052 * ge + iy * .17; s.gam += (tg - s.gam) * Math.min(1, dt * 1.9); } else if (Math.abs(iy) < .07) s.gam += -s.gam * Math.min(1, dt * .9); else s.gam = clamp(s.gam + iy * .62 * dt, -.8, .95);
    // מניעת התנגשות אוטומטית, כמו במטוסי קרב אמיתיים
    this.pull = false; if (!D) { const sx = Math.sin(s.psi) * s.V, sz = -Math.cos(s.psi) * s.V, vy = Math.sin(s.gam) * s.V; for (const k of [.4, .9, 1.5, 2.2, 3]) if (s.y + vy * k < W.height(s.x + sx * k, s.z + sz * k) + 55) { this.pull = true; s.gam = Math.min(.9, s.gam + (k < 1 ? 2.6 : 1.5) * dt); break; } if (this.pull && this.t - (this.pt || -9) > 2.5) { this.pt = this.t; say('Pull up'); } if (s.y > 2900) s.gam = Math.min(s.gam, 0); }
    const h = s.V * Math.cos(s.gam); s.vy = s.V * Math.sin(s.gam); s.x += Math.sin(s.psi) * h * dt; s.z -= Math.cos(s.psi) * h * dt; s.y += s.vy * dt; s.th = s.gam + (D ? .13 : .035) + Math.abs(Math.sin(s.phi)) * .06;
    const gy = W.height(s.x, s.z); if (s.y - this.gh * (D ? 1 : .5) <= gy) this.contact(gy);
  }
  auto(dt) { // מביא לגישה מצפון, ומחזיר את ההגה לפני הנחיתה
    const s = this.s, r = this.rw, l = rwyLocal(r, s.x, s.z), d = -r.len / 2 + 250 - l.along, he = wrap(s.psi - r.hdg); let tx, tz, alt;
    if (d > 2600 && Math.abs(l.cross) < d * .45 && d < 9000 || this.fin) { this.fin = true; alt = 10 + this.gh + Math.max(0, d) * .0524; const want = r.hdg + clamp(-l.cross * .0032, -.6, .6), ph = clamp(wrap(want - s.psi) * 3, -.8, .8); if (d < 5200) { s.thr = Math.max(.0, s.thr - dt * .5); if (!s.gd) { s.gd = true; sfx.gear(); this.msg('גלגלים למטה', 'good'); } s.thr = .16; } else s.thr = .15; if (this.agl < 75 && d < 1900) { s.ap = false; this.fin = false; sfx.chime(); this.msg('הנחיתה שלך! רכך ומצערת ל-0', 'good', 3500); } if (d < 0) { this.fin = false; } const g = -.0524 + clamp((alt - s.y) / 350, -.16, .16); return [clamp(ph / (s.gd ? .6 : 1.32), -1, 1), s.gd ? clamp((g + .052) / .17, -1, 1) : clamp((g - s.gam) * 6, -1, 1)]; }
    const S = l.cross > 0 ? 1 : -1, near = d < 4200; tx = near ? -S * 2600 : 0; tz = near ? -7000 : -7600; alt = 420; s.thr = .35; const a = wrap(Math.atan2(tx - s.x, -(tz - s.z)) - s.psi); void he; const ga = clamp((alt - s.y) / 900, -.3, .3); return [clamp(a * 1.6, -.85, .85), clamp((ga - s.gam) * 4, -1, 1)];
  }
  contact(gy) {
    const s = this.s, sink = -s.vy, a = this.rws().map(r => [r, rwyLocal(r, s.x, s.z), Math.abs(wrap(s.psi - r.hdg))]).find(q => Math.abs(q[1].cross) < 32 && Math.abs(q[1].along) < 1540 && q[2] < .6);
    if (!a) return this.die('פגיעה בקרקע', 'המטוס פגע בקרקע מחוץ למסלול.'); if (s.gear < .95) return this.die('נחיתה בלי גלגלים', 'לפני הנחיתה לוחצים על "גלגלים".'); if (sink > 7.5) return this.die('נחיתה קשה מדי', 'משוך את ההגה למטה בעדינות ממש לפני הנגיעה.'); if (Math.abs(s.phi) > .35) return this.die('הכנף פגעה במסלול', 'יישר את הכנפיים לפני הנגיעה.');
    this.gr = { ...a[0], hdg: 0 }; s.phase = 'roll'; s.landed = true; s.ap = false; this.fin = false; s.y = gy + this.gh; s.gam = 0; s.sink = sink; s.cross = Math.abs(a[1].cross); s.chute = 1; s.lock = null; sfx.chirp(); this.shake = clamp(sink * .15, .1, .9); this.msg(sink < 2 ? 'נגיעה חלקה! מצערת ל-0' : 'נגיעה! מצערת ל-0', 'good'); for (let i = 0; i < 18; i++) this.fx.add(s.x + (i % 2 ? 1 : -1), s.y - this.gh + .3, s.z, (Math.random() - .5) * 4, 1, (Math.random() - .5) * 4, 1.6, 1.3, 0xd8d8d8, { grow: 3, a: .5 });
  }
  rearm() { const s = this.s; this.gr = null; Object.assign(s, START, { phase: 'ready', psi: 0, thr: 0, landed: false, chute: 0, atk: this.u.atk, int: this.u.int, hp: this.u.hp, missiles: s.missiles }); s.missiles.forEach(m => this.world.drop(m.o)); s.missiles = []; sfx.good(); this.place(0, true); this.msg(`תודלקת וחומשת. נשארו ${this.left} מטרות`, 'good', 3200); }
  sams(dt) {
    const s = this.s, cap = this.L.cap, stealth = this.u.stealth || 1; if (this.flying && !s.gd) { const act = s.missiles.filter(m => !m.decoy).length; if (act < cap && this.t - s.lastSam > this.L.gap * (this.targets.filter(t => t.alive).length <= 5 ? .8 : 1) / stealth) { const c = this.targets.filter(t => t.alive && t.cool < this.t && this.dist(t) < CC.samRange * stealth); if (c.length) { const t = c.sort((a, b) => this.dist(a) - this.dist(b))[Math.floor(Math.random() * Math.min(2, c.length))]; t.cool = this.t + 7; s.lastSam = this.t; s.missiles.push({ x: t.x, y: t.y + 6, z: t.z, dx: 0, dy: 1, dz: 0, v: 110, age: 0, o: this.mis(0xd01f2e, 1.5) }); if (this.t - (this.at || -9) > 2) { sfx.alarm(); this.at = this.t; } this.msg('שיגור! טיל בדרך אליך', 'bad', 1500); for (let i = 0; i < 16; i++) this.fx.add(t.x, t.y + 3, t.z, (Math.random() - .5) * 26, 5, (Math.random() - .5) * 26, 12, 3, 0xd9cdbb, { grow: 3, a: .55 }); } } }
    const flare = this.t < s.flareU, J = this.jet.position; for (const m of s.missiles) {
      m.age += dt; m.v = Math.min(this.L.speed, m.v + 170 * dt); let tx = s.x, ty = s.y, tz = s.z; const d = this.dist(m);
      if (flare && !m.decoy && d < CC.flareR) { m.decoy = true; m.die = this.t + .5 + d / CC.samSpeed * .6; m.q = [s.x + (Math.random() - .5) * 200, s.y - 130 - Math.random() * 80, s.z + (Math.random() - .5) * 200]; s.evaded++; this.msg('התחמקות מוצלחת!', 'good', 1400); }
      if (m.decoy) [tx, ty, tz] = m.q; if (m.age < .55) ty = m.y + 900, tx = m.x, tz = m.z; let ax = tx - m.x, ay = ty - m.y, az = tz - m.z, n = hyp(ax, ay, az) || 1; ax /= n; ay /= n; az /= n; const dot = clamp(m.dx * ax + m.dy * ay + m.dz * az, -1, 1), an = Math.acos(dot), k = Math.min(1, (m.decoy ? 4 : (m.turn || this.L.turn) * (m.age < 2 ? 2.6 : 1)) * dt / Math.max(an, 1e-4)); m.dx += (ax - m.dx) * k; m.dy += (ay - m.dy) * k; m.dz += (az - m.dz) * k; n = hyp(m.dx, m.dy, m.dz) || 1; m.dx /= n; m.dy /= n; m.dz /= n;
      m.x += m.dx * m.v * dt; m.y += m.dy * m.v * dt; m.z += m.dz * m.v * dt; this.trail(m, 0xeee8e0, dt, 3.2); const end = m.decoy ? this.t > m.die : m.age > CC.samLife, gr = m.age > 1 && m.y < this.world.height(m.x, m.z);
      if (end || gr) { m.dead = true; if (d < 5000) this.fx.boom(m.x, m.y, m.z, 4); if (!m.decoy && this.flying) { s.evaded++; } } else if (!m.decoy && this.flying && d < CC.hitR + m.v * dt * .5) { m.dead = true; s.hits++; s.hp--; this.shake = 1.3; this.hurt = .8; sfx.boom(); this.fx.boom(m.x, m.y, m.z, 4); if (s.hp <= 0) this.die('המטוס הופל', 'טיל אויב הפיל אותך. יירט מרחוק, ולחץ "התחמקות" כשהכפתור מהבהב.'); else { this.msg(`נפגענו! שריון ${s.hp}/${this.u.hp}`); say('Warning'); } }
      m.close = d; void J;
    }
    this.clean('missiles');
  }
  weapons(dt) {
    const s = this.s; if (s.lock) { const t = s.lock; if (!t.alive || this.dist(t) > this.u.lock * (t.big ? 1.8 : 1.2) || this.off(t) > 1.05) { s.lock = null; s.lockP = 0; this.msg('ההתבייתות אבדה'); } else if (s.lockP < 1) { s.lockP = Math.min(1, s.lockP + dt / this.u.lockT); if (s.lockP === 1) { tone(1500, .25, 'square', .06); this.msg('נעול! שגר', 'good', 1300); } } }
    for (const q of s.shots) { const m = q.m; if (m.dead || m.decoy) { q.dead = true; continue; } q.v = Math.min(820, q.v + 400 * dt); const d = this.step(q, m, dt); this.trail(q, 0xbfd8ff, dt, 2); if (d < q.v * dt + 14) { q.dead = true; if (q.hit) { m.dead = true; this.fx.boom(m.x, m.y, m.z, 5); sfx.boom(); s.evaded++; this.msg('יירוט מוצלח!', 'good', 1400); } else { m.tgt = false; this.msg('היירוט החטיא!'); } } }
    for (const q of s.strikes) { q.v = Math.min(q.t.air ? 680 : 560, q.v + 200 * dt); q.age = (q.age || 0) + dt; const d = this.step(q, q.t, dt); this.trail(q, 0xffe0b0, dt, 2.4); if (d < q.v * dt + 6) { q.dead = true; const t = q.t; if (!t.alive || q.miss) { this.fx.boom(q.x + (Math.random() - .5) * 60, q.y + 4, q.z + (Math.random() - .5) * 60, 5); continue; } sfx.boom(); this.fx.boom(t.x, t.y + (t.air ? 0 : 5), t.z, t.big ? 9 : 12);
      if (t.big) { t.hp--; this.shake = .4; if (t.hp > 0) { this.msg(`פגיעה בבוס! נשארו ${t.hp}`, 'good'); continue; } t.alive = false; t.fall = 3; this.bossDone = true; !q.by && this.cfg.onKill?.('boss'); }
      else if (t.air && t.hp > 1) { t.hp--; t.inc = 0; if (!q.by) this.msg('פגיעה! עוד אחת והוא נופל', 'good', 1500); continue; }
      else if (t.air) { t.alive = false; t.fall = 3; !q.by && this.cfg.onKill?.('air'); }
      else { t.alive = false; t.live.visible = false; t.dead.visible = true; s.kills++; !q.by && this.cfg.onKill?.('ground'); setTimeout(() => { if (!this.gone) this.fx.boom(t.x + 10, t.y + 5, t.z - 8, 8); }, 280); }
      this.shake = Math.max(this.shake, clamp(900 / this.dist(t), 0, .7)); this.msg(this.left ? `${t.air ? 'מטוס אויב הופל!' : 'מטרה הושמדה!'} ${this.total - this.left}/${this.total}` : 'הכול הושמד! חוזרים לבסיס', 'good', this.left ? 1800 : 4000); if (!this.left) { sfx.good(); s.missiles.forEach(m => { if (!m.decoy) { m.decoy = true; m.die = this.t + 1; m.q = [m.x, m.y + 500, m.z]; } }); } } }
    this.clean('shots'); this.clean('strikes');
  }
  step(q, t, dt) { const ty = t.y + (t.live ? 5 : 0), dx = t.x - q.x, dy = ty - q.y, dz = t.z - q.z, d = hyp(dx, dy, dz) || 1, k = Math.min(1, q.v * dt / d); const lift = q.age < 1.2 ? 26 * dt : 0; q.x += dx * k; q.y += dy * k + (d > 500 ? lift : 0); q.z += dz * k; q.dx = dx / d; q.dy = dy / d; q.dz = dz / d; return d; }
  trail(m, col, dt, size) { m.tr = (m.tr || 0) + m.v * dt; let n = 0; while (m.tr > 9 && n++ < 4) { m.tr -= 9; this.fx.add(m.x - (m.dx || 0) * m.tr, m.y - (m.dy || 0) * m.tr, m.z - (m.dz || 0) * m.tr, 0, 0, 0, size, 1.5, col, { grow: 3, a: .5 }); } if (m.tr > 9) m.tr = 0; }
  clean(k) { this.s[k] = this.s[k].filter(o => { if (o.dead) this.world.drop(o.o); return !o.dead; }); }
  die(t, d) { const s = this.s; if (s.phase === 'dead' || s.phase === 'over') return; s.phase = 'dead'; s.deadAt = this.t; this.why = [t, d]; this.jet.visible = false; this.shake = 1.4; this.fx.boom(s.x, s.y, s.z, 7); sfx.boom(); this.msg(t); }
  fail() { const [t, d] = this.why; this.modal(`<h2 class="red">${t}</h2><p>${d}</p><div class="facts"><div><span>מטרות</span><b>${this.total - this.left}/${this.total}</b></div><div><span>טילים שנמנעו</span><b>${this.s.evaded}</b></div></div><button class="btn" id="q1">נסה שוב</button><button class="btn sec" id="q2">חזרה לתפריט</button>`); this.btns({ q1: () => this.done('retry'), q2: () => this.done('exit') }); }
  win() { const s = this.s, clean = s.hits === 0; const P = stagePay(this.lvl), up = this.lvl < STAGES.length && this.lvl >= (this.cfg.top || 1); this.done('win', { clean, lvl: this.lvl }); const m = Math.floor(this.t / 60), q = Math.round(this.t % 60); this.modal(`<div class="mart jet"></div><h2 class="mint">${this.L.boss ? 'הבוס הובס!' : `שלב ${this.lvl} הושלם!`}</h2>${up ? `<p><b>שלב ${this.lvl + 1} נפתח: ${STAGES[this.lvl].t}</b></p>` : ''}<div class="facts"><div><span>מטרות</span><b>${this.total}/${this.total}</b></div><div><span>פגיעות</span><b>${s.hits}</b></div><div><span>זמן</span><b dir="ltr">${m}:${String(q).padStart(2, '0')}</b></div></div><div class="bill"><div><span>פרס משימה</span><b>${P.money.toLocaleString()} ₪</b></div>${clean ? `<div><span>בונוס בלי פגיעה</span><b>${CC.clean.toLocaleString()} ₪</b></div>` : ''}<div class="sum"><span>סך הכול</span><b><bdi>${(P.money + (clean ? CC.clean : 0)).toLocaleString()} ₪</bdi> · <bdi>${P.cp} CP</bdi></b></div></div><button class="btn" id="q1">המשך לתפריט</button><button class="btn sec" id="q2">${up ? 'לשלב הבא' : 'משימה נוספת'}</button>`); sfx.good(); this.btns({ q1: () => this.done('exit'), q2: () => this.done('retry', { next: up }) }); }

  /* --- מצלמה ותצוגה --- */
  place(dt, snap) {
    for (const f of this.actors()) { f.o.position.set(f.x, f.y, f.z); planeQuat(f.o.quaternion, f.psi, f.gam || 0, f.phi || 0); if (f.o.userData.rotor) f.o.userData.rotor.rotation.y += dt * 22; }
    const s = this.s, j = this.jet, c = this.cam; if (s.phase !== 'dead' && s.phase !== 'over') { j.position.set(s.x, s.y, s.z); planeQuat(j.quaternion, s.psi, s.th, s.phi); } for (const o of [...s.missiles, ...s.shots, ...s.strikes]) { o.o.position.set(o.x, o.y, o.z); _v.set(o.x + (o.dx || 0), o.y + (o.dy || 0), o.z + (o.dz || 0)); if (hyp(o.dx || 0, o.dz || 0) + Math.abs(o.dy || 0) > .01) { o.o.lookAt(_v); o.o.rotateY(Math.PI); } }
    animateFighter(j, { thr: s.thr, burner: s.burner, gear: s.gear, ax: this.stk.ax, ay: this.stk.ay, ground: !this.flying, V: s.V, store: Math.ceil(s.atk / this.u.atk * j.userData.stores.length) }, dt);
    const L = j.userData.L, port = this.W < this.H; let d = L * (port ? 1.75 : 1.5) + 6 + s.V * .02; this.far = snap ? 0 : (this.far || 0) + ((s.autoDef ? 34 : 0) - (this.far || 0)) * Math.min(1, dt * 1.5); d += this.far; this.yaw = snap || this.yaw === undefined ? s.psi : this.yaw + wrap(s.psi - this.yaw) * Math.min(1, dt * 3.4); this.pit = snap || this.pit === undefined ? 0 : this.pit + (s.gam * .8 - this.pit) * Math.min(1, dt * 3); const el = .17 - this.pit, p = c.position;
    if (s.phase !== 'dead' && s.phase !== 'over') p.set(s.x - Math.sin(this.yaw) * d * Math.cos(el), s.y + L * .08 + Math.sin(el) * d, s.z + Math.cos(this.yaw) * d * Math.cos(el)); const g = this.world.height(p.x, p.z) + 1.5; if (p.y < g) p.y = g; if (this.shake > 0) { p.x += (Math.random() - .5) * this.shake * 1.5; p.y += (Math.random() - .5) * this.shake * 1.5; }
    c.up.set(0, 1, 0); c.lookAt(s.x + Math.sin(this.yaw) * 60, s.y + L * .12 + Math.sin(this.pit) * 60, s.z - Math.cos(this.yaw) * 60); c.rotateZ(-s.phi * .22); const f = this.fov + (s.burner && this.flying ? 7 : 0) + s.V * .012; if (Math.abs(f - c.fov) > .1) { c.fov += (f - c.fov) * Math.min(1, snap ? 1 : dt * 3); c.updateProjectionMatrix(); } c.updateMatrixWorld();
  }
  guide() {
    const s = this.s, l = rwyLocal(this.rw, s.x, s.z), d = -this.rw.len / 2 + 250 - l.along, km = Math.round(s.V * 3.6);
    if (s.phase === 'ready') return ['מוכן להמראה', 'דחוף את המצערת (שמאל) עד למעלה']; if (s.phase === 'roll') return s.landed ? ['בלימה', s.thr > .15 ? 'מצערת ל-0' : 'מצנח בלימה נפתח'] : km < CC.vr * 3.6 ? ['ריצת המראה', `מרימים אף ב-${Math.round(CC.vr * 3.6)} קמ״ש`] : ['הרם אף!', 'משוך את ההגה למטה']; if (!this.flying) return s.phase === 'done' ? ['כל הכבוד!', ''] : ['נפגענו', ''];
    if (this.pull) return ['משוך למעלה!', 'קרוב מדי לקרקע', 1]; if (s.gd && !s.up) { if (d < -300) return ['עברת את הסף', 'אפשר לנחות אם נשאר מסלול']; const h = s.y - this.gh - 10 - Math.max(0, d) * .0524; if (this.agl < 16) return ['רכך!', 'ההגה מעט למטה, מצערת ל-0']; return ['גישה לנחיתה', Math.abs(l.cross) > 60 + d * .06 ? 'התיישר מול המסלול' : (h > 25 + d * .015 ? 'גבוה, הנמך' : h < -18 - d * .012 ? 'נמוך, הרם' : 'מצוין, המשך כך') + ` · ${km} קמ״ש`]; }
    if (s.ap) return ['חזרה לבסיס', 'טייס אוטומטי. גע בהגה כדי לקחת פיקוד']; if (!this.left) return ['כל המטרות הושמדו!', 'לחץ "חזרה לבסיס"']; if (!s.atk && !s.strikes.length) return ['נגמר החימוש', 'חזור לבסיס כדי להתחמש']; if (s.lock) return s.lockP < 1 ? ['מתביית...', 'שמור את המטרה מולך'] : ['המטרה נעולה', 'שגר!']; return this.cand() ? ['מטרה בטווח', 'לחץ "התבייתות"'] : ['אל המטרות', 'טוס לפי החץ הצהוב'];
  }
  ui() {
    const s = this.s, near = this.flying && this.nearSam(CC.flareR), w = s.flareReady - this.t, g = this.guide(); txt('c-spd', Math.round(s.V * 3.6).toLocaleString()); txt('c-alt', Math.max(0, Math.round((s.y - this.gh - 10) * 3.281 / 10) * 10).toLocaleString()); txt('c-kill', (this.total - this.left) + '/' + this.total); const bs = this.boss; $('c-boss').hidden = !(bs && bs.alive); if (bs && bs.alive) $('c-boss-b').style.width = bs.hp / bs.max * 100 + '%'; txt('c-t', g[0]); txt('c-s', g[1]); $('c-guide').classList.toggle('bad', !!g[2]);
    if (this.hpD !== s.hp) { this.hpD = s.hp; $('c-hp').innerHTML = Array.from({ length: this.u.hp }, (_, i) => `<i class="${i < s.hp ? 'on' : ''}"></i>`).join(''); } const B = (id, t, on, hot) => { const e = $(id), c = 'rb' + (on ? hot ? ' hot' : '' : ' off'); txt(id + '-t', t); if (e.className !== c) e.className = c; };
    const rtb = this.flying && !s.gd && hyp(s.x, s.z + 1500) > 3800; B('c-main', s.phase === 'ready' || s.phase === 'roll' ? 'על המסלול' : rtb ? s.ap ? 'חוזרים...' : 'חזרה לבסיס' : s.gd ? 'גלגלים פתוחים' : 'הורד גלגלים', this.flying, this.flying && !s.ap && (!this.left || !s.atk) && !s.gd); B('c-int', s.int, this.flying && s.int && this.nearSam(CC.intR, true), false); B('c-flare', w > 0 ? Math.ceil(w) : '', this.flying && w <= 0, near && w <= 0); const cd = this.flying && !s.lock && s.atk && this.cand(); B('c-lock', s.lock ? s.lockP < 1 ? Math.round(s.lockP * 100) + '%' : 'נעול' : '', cd || s.lock, !!cd); B('c-fire', s.atk, s.lock && s.lockP >= 1, s.lock && s.lockP >= 1);
    const k = Math.round(s.thr * 100); if (k !== this.pk) { this.pk = k; $('c-thr-f').style.height = k + '%'; $('c-thr-k').style.bottom = `calc(${k}% - ${k * .3}px)`; txt('c-thr-p', k > 90 ? 'מבער' : k + '%'); $('c-thr').classList.toggle('ab', k > 90); } $('c-warn').hidden = !(near || this.hurt > 0) || this.paused; $('c-warn').classList.toggle('hurt', this.hurt > 0);
    this.overlay(); this.radar();
  }
  overlay() {
    const o = $('c-ov'), g = o.getContext('2d'), d = this.od, W = this.W, H = this.H, s = this.s; g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, H); if (this.paused || s.phase === 'over') return; g.font = '700 13px Rubik, Arial'; g.textAlign = 'center'; const sc = (x, y, z) => { _v.set(x, y, z).project(this.cam); const b = _v.z > 1; return [(b ? -_v.x : _v.x) * W / 2 + W / 2, (b ? Math.abs(_v.y) + 1 : -_v.y) * H / 2 + H / 2, b]; }, T0 = 150, B0 = H - (W > H ? 40 : 250), vis = (x, y, b) => !b && x > 8 && x < W - 8 && y > 60 && y < H - 60;
    const lab = (t, x, y, c) => { g.lineWidth = 3.5; g.strokeStyle = 'rgba(8,16,40,.8)'; g.strokeText(t, x, y); g.fillStyle = c; g.fillText(t, x, y); }, fmt = q => q > 999 ? (q / 1000).toFixed(1) + ' ק״מ' : Math.round(q / 10) * 10 + ' מ׳';
    const arrow = (x, y, c, t, r = 15) => { const cx = W / 2, cy = (T0 + B0) / 2, a = Math.atan2(y - cy, x - cx), rx = W / 2 - 34, ry = (B0 - T0) / 2, px = cx + Math.cos(a) * rx, py = cy + Math.sin(a) * ry; g.save(); g.translate(px, py); g.rotate(a); g.fillStyle = c; g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(r, 0); g.lineTo(-r * .7, -r * .8); g.lineTo(-r * .3, 0); g.lineTo(-r * .7, r * .8); g.closePath(); g.stroke(); g.fill(); g.restore(); if (t) lab(t, px, py + 30, '#fff'); };
    if (this.flying) {
      if (!s.gd) { // קו המטוס: כוונת קדמית
        const [x, y, b] = sc(s.x + Math.sin(s.psi) * Math.cos(s.gam) * 900, s.y + Math.sin(s.gam) * 900, s.z - Math.cos(s.psi) * Math.cos(s.gam) * 900); if (!b) { g.strokeStyle = 'rgba(120,255,190,.9)'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 9, 0, 7); g.moveTo(x - 24, y); g.lineTo(x - 9, y); g.moveTo(x + 9, y); g.lineTo(x + 24, y); g.moveTo(x, y - 9); g.lineTo(x, y - 17); g.stroke(); } }
      let nb = null, nd = 1e9; const cd = this.cand(); for (const t of this.all()) { if (!t.alive) continue; const q = this.dist(t); if (q < nd && !t.inc) { nd = q; nb = t; } const [x, y, b] = sc(t.x, t.y + (t.air ? 0 : 8), t.z); t.sx = x; t.sy = y; t.vis = vis(x, y, b); if (!t.vis) continue; const L = s.lock === t, c = L ? '#ff4433' : t === cd ? '#ffd52e' : t.air ? '#ff9a5c' : 'rgba(255,255,255,.85)', k = L ? 40 - 16 * s.lockP : t === cd ? 22 : 10; g.strokeStyle = c; g.lineWidth = L ? 4 : 2.5; if (L || t === cd) { g.beginPath(); for (const [a, e] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { g.moveTo(x + a * k, y + e * (k - 9)); g.lineTo(x + a * k, y + e * k); g.lineTo(x + a * (k - 9), y + e * k); } g.stroke(); lab((t.name || NAMES[t.kind]) + ' · ' + fmt(q), x, y - k - 8, c); } else if (q < 9000) { g.beginPath(); g.moveTo(x, y - k); g.lineTo(x + k, y); g.lineTo(x, y + k); g.lineTo(x - k, y); g.closePath(); g.stroke(); if (q < 6000) lab(fmt(q), x, y - k - 6, '#fff'); } }
      if (nb && !nb.vis && !s.gd) arrow(nb.sx, nb.sy, '#ffcb2e', fmt(nd)); if ((!this.left || s.gd || !s.atk) && !s.up) { const [x, y, b] = sc(0, 30, 0); if (vis(x, y, b)) lab('בסיס · ' + fmt(hyp(s.x, s.z)), x, y - 26, '#8fffd0'); else arrow(x, y, '#25c26e', 'בסיס'); }
      for (const m of s.missiles) { if (m.decoy) continue; const [x, y, b] = sc(m.x, m.y, m.z), q = this.dist(m); if (vis(x, y, b)) { g.strokeStyle = '#ff3b2e'; g.lineWidth = 3; g.beginPath(); g.arc(x, y, 14, 0, 7); g.stroke(); lab(fmt(q), x, y + 31, '#ffb3a8'); } else arrow(x, y, '#ff3b2e', fmt(q), 17); }
      if (s.gd && !s.up) { const l = rwyLocal(this.rw, s.x, s.z), D = -this.rw.len / 2 + 250 - l.along; if (D > 0 && D < 9000) { const cx = W / 2, y = 176, h = clamp((s.y - this.gh - 10 - D * .0524) / Math.max(18, D * .02), -1, 1), e = clamp(-l.cross / Math.max(30, D * .06), -1, 1), bar = (x, Y, w, hh) => { g.fillStyle = 'rgba(8,16,40,.6)'; g.beginPath(); g.roundRect(x, Y, w, hh, 7); g.fill(); }, dia = (x, Y) => { g.fillStyle = '#ff6ad5'; g.beginPath(); g.moveTo(x, Y - 8); g.lineTo(x + 8, Y); g.lineTo(x, Y + 8); g.lineTo(x - 8, Y); g.fill(); }; bar(cx - 70, y, 140, 14); g.fillStyle = '#fff'; g.fillRect(cx - 1, y, 2, 14); dia(cx + e * 60, y + 7); bar(cx - 98, y - 4, 14, 110); g.fillStyle = '#fff'; g.fillRect(cx - 98, y + 50, 14, 2); dia(cx - 91, y + 51 + h * 46); } }
    }
  }
  radar() { const c = $('c-radar'); if (!c.width) return; const g = c.getContext('2d'), R = c.width / 2, s = this.s, k = R / 6500, C = Math.cos(s.psi), S = Math.sin(s.psi), P = (x, z) => { const a = x - s.x, b = z - s.z; let X = (a * C + b * S) * k, Y = (-a * S + b * C) * k; const n = hyp(X, Y), m = R * .9; if (n > m) { X *= m / n; Y *= m / n; } return [X, Y, n > m]; }, u = this.od; g.setTransform(1, 0, 0, 1, R, R); g.clearRect(-R, -R, R * 2, R * 2); g.strokeStyle = 'rgba(255,255,255,.28)'; g.lineWidth = u; for (const q of [.33, .66, .97]) { g.beginPath(); g.arc(0, 0, R * q, 0, 7); g.stroke(); } const dot = (x, z, col, r) => { const [X, Y] = P(x, z); g.fillStyle = col; g.beginPath(); g.arc(X, Y, r * u, 0, 7); g.fill(); }; const [bx, by] = P(0, 0); g.fillStyle = '#3fe08f'; g.fillRect(bx - 4 * u, by - 4 * u, 8 * u, 8 * u); for (const t of this.all()) if (t.alive) dot(t.x, t.z, t === s.lock ? '#ff4433' : t.air ? '#ff8a3d' : '#ffcb2e', t.big ? 7 : t.air ? 4.6 : 3.6); if (Math.floor(this.t * 6) % 2) for (const m of s.missiles) if (!m.decoy) dot(m.x, m.z, '#ff3b2e', 3.2); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0, -7 * u); g.lineTo(5 * u, 6 * u); g.lineTo(0, 3 * u); g.lineTo(-5 * u, 6 * u); g.fill(); }
  frame(dt) {
    if (this.mt > 0 && (this.mt -= dt) <= 0) $('c-msg').hidden = true; if (!this.paused) this.update(dt); this.place(dt); const s = this.s, j = this.jet; if (j.visible && this.flying && !s.gd && Math.abs(s.phi) > .75 && s.V > 150) for (const k of [-1, 1]) { _v.set(k * j.userData.vap, .1, 2.4).applyQuaternion(j.quaternion).add(j.position); this.fx.add(_v.x, _v.y, _v.z, 0, 0, 0, 1.0, .55, 0xffffff, { a: .3, grow: 1.6 }); } if (s.landed && s.chute && s.V > 6) { _v.set(0, .4, 17).applyQuaternion(j.quaternion).add(j.position); this.chute(_v, true); } else this.chute(null, false);
    this.world.update(j.position, this.cam.position, dt, { x: 2, z: 1 }); this.fx.update(dt, this.H * this.r.getPixelRatio()); engineSound('jet', s.phase === 'dead' || s.phase === 'over' ? 0 : .22 + s.thr * .68 + (s.burner ? .1 : 0), s.V, s.phase === 'roll' ? s.V / 80 : 0, false, false); this.r.render(this.scene, this.cam); this.ui();
  }
  chute(p, on) { if (on && !this.ch) { const g = this.ch = new THREE.Group(), a = new THREE.Mesh(new THREE.SphereGeometry(1.75, 20, 10, 0, 6.3, 0, 1.35).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xff8a2b, side: THREE.DoubleSide, roughness: .9, transparent: true, opacity: .8 })); g.add(a); const pts = []; for (let i = 0; i < 8; i++) { const q = i * .785; pts.push(new THREE.Vector3(Math.cos(q) * 1.7, Math.sin(q) * 1.7, .4), new THREE.Vector3(0, -.4, -8)); } g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xdddddd }))); this.scene.add(g); } if (this.ch) { this.ch.visible = on; if (on) { this.ch.position.copy(p); this.ch.quaternion.copy(this.jet.quaternion); this.ch.rotateZ(Math.sin(this.t * 3) * .1); } } }
  dispose() { this.gone = true; silence(); this.unkey(); this.world.dispose(); $('modal').hidden = true; $('c-msg').hidden = true; }
}
const _v = new THREE.Vector3();
