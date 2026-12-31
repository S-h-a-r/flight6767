// קרב של "פיקוד צבא אווירי": השחקן מוביל טייסת, מפעיל טילים, כובש ומקים בסיס, או מגן על בסיס
import * as THREE from 'three';
import { Combat, CC } from './combat.js';
import { npc } from './military.js';
import { unit } from './data.js';
import { clamp, wrap, rwyLocal } from './sim.js';
import { sfx, say, tone } from './audio.js';
import { tilt } from './tilt.js';

const $ = id => document.getElementById(id), hyp = Math.hypot, rnd = Math.random;
const txt = (id, v) => { const e = $(id); v = String(v); if (e.textContent !== v) e.textContent = v; };
export const BIOMES = { desert: null, green: { tint: [.86, 1, .74], arid: 0, forest: .42 }, jungle: { tint: [.74, 1.02, .66], arid: 0, forest: .7 }, ice: { tint: [.95, 1, 1.05], arid: .1, forest: 0, snow: 1 } };
// טילי הפיקוד. pI הוא הסיכוי שהאויב יירט אותם כשכל ההגנה שלו פעילה
export const MSL = {
  brk: { name: 'ברק', desc: 'מהיר ומדויק, פגיעה קטנה', price: 9000, v: 1150, rad: 330, pI: .22 },
  han: { name: 'חנית', desc: 'טיל שיוט, פגיעה בינונית', price: 16000, v: 620, rad: 650, pI: .42 },
  pat: { name: 'פטיש', desc: 'איטי וכבד, מוחק אזור שלם', price: 30000, v: 480, rad: 1250, pI: .55 }
};
const isHeli = id => ['uh60', 'ah1', 'ah64'].includes(id);

export class Battle extends Combat {
  // cfg.b: { mode, tier, sams, jets, helis, boss, dz, force:[{id,l}], ms:{brk:n}, msl:{brk:l}, mood, c130, biome, base, zone, baseHp, rockets }
  layout(r) {
    const b = this.cfg.b; this.zc = b.mode === 'attack' ? -b.dz : -1500; const T = []; if (b.mode !== 'attack') return T; let g = 0;
    while (T.length < b.sams && g++ < 1500) { const a = r() * 6.283, d = 1000 + r() * 2300, x = Math.cos(a) * d, z = Math.sin(a) * d; if (Math.abs(x) < 800 && Math.abs(z) < 2350) continue; if (T.every(t => hyp(t.x - x, t.z - this.zc - z) > 900 - g * .5)) T.push({ x, z: this.zc + z }); }
    return T;
  }
  extra(T) {
    const b = this.cfg.b, z = this.zc; return { biome: BIOMES[b.biome], runway2: b.mode === 'attack' ? { x: 0, z } : null, corridor: (x, q) => Math.min(...T.map(t => hyp(t.x - x, t.z - q)), Math.abs(x) * .75 + (q > 2500 ? 9e9 : 0), 2600) };
  }
  setLevel() {
    const b = this.cfg.b, A = b.mode === 'attack'; this.lvl = 1; this.L = { t: b.zone, foes: 0, cap: Math.min(6, 2 + Math.ceil(b.tier * .6)), gap: Math.max(2.1, 4 - b.tier * .28), speed: 365 + b.tier * 7, turn: 1 + b.tier * .015, k: 1, boss: b.boss ? 6 : 0 };
    this.foes.forEach(f => this.world.drop(f.o)); this.foes = []; const n = b.jets + b.helis;
    for (let i = 0; i < n; i++) { const h = i >= b.jets, o = npc(h ? ['ah1', 'ah64'][i % 2] : ['f16', 'f35', 'f15'][i % 3], true); this.scene.add(o); const a = i / n * 6.283, x = A ? Math.cos(a) * 1700 : (i - (n - 1) / 2) * 520, z = A ? this.zc + Math.sin(a) * 1700 : -8600 - (h ? 0 : 900) - (i % 3) * 500; this.foes.push({ air: true, heli: h, name: h ? 'מסוק אויב' : 'מטוס אויב', x, z, y: h ? 420 : 850, hx: x, hz: z, psi: A ? a : Math.PI, gam: 0, phi: 0, V: h ? 95 : 178, alive: true, hp: b.tier > 3 && !h ? 2 : 1, cool: 8 + i * 3, brk: 0, inc: 0, o }); }
    this.wing = b.force.map((f, i) => { const u = unit(f.id), o = npc(f.id); this.scene.add(o); const H = isHeli(f.id), rk = Math.floor(i / 2) + 1, sd = i % 2 ? 1 : -1; return { w: true, id: f.id, l: f.l, name: u.name, heli: H, hp: u.hp + Math.floor(f.l / 2), ammo: (H ? 4 : 3) + f.l, slot: [sd * (13 + rk * 15), H ? -17 : -2 - rk * 2, 12 + rk * 16], x: sd * (40 + rk * 30), y: 260, z: 2600 + i * 90, psi: 0, gam: 0, phi: 0, V: 150, alive: true, safe: false, cool: rnd() * 4, brk: 0, o }; });
    this.losses = []; this.ms = { ...b.ms }; this.bm = this.bm || []; this.rockets = b.rockets || 0; this.baseHp = b.baseHp || 0; this.lost = false; this.selT = Object.keys(MSL).find(k => this.ms[k] > 0) || 'brk'; this.selP = null;
  }
  actors() { return [...this.foes, ...(this.boss ? [this.boss] : []), ...this.wing.filter(w => !w.safe), ...(this.tr ? [this.tr] : [])]; }
  get att() { return this.cfg.b.mode === 'attack'; }
  get cleared() { return this.att && !this.left; }
  get left() { return super.left + (this.att ? 0 : this.rockets + this.s.missiles.filter(m => m.base && !m.dead).length); }
  get total() { return super.total + (this.att ? 0 : this.cfg.b.rockets); }
  brief() {
    const b = this.cfg.b; $('s-combat').classList.add('bt'); this.modal(`<div class="mart cmd"></div><h2>${this.att ? 'תוקפים את ' : 'מגינים על '}${this.att ? b.zone : b.base}</h2><div class="facts"><div><span>הטייסת שלך</span><b>${b.force.length} כלים</b></div><div><span>כוח האויב</span><b>${b.sams + b.jets + b.helis + (b.boss ? 1 : 0)}</b></div>${this.att ? `<div><span>טילים</span><b>${Object.values(b.ms).reduce((x, y) => x + y, 0)}</b></div>` : `<div><span>חוסן הבסיס</span><b>${this.baseHp}</b></div>`}</div><ul>${this.att ? '<li><b>הטייסת</b> מצטרפת אחרי ההמראה ונלחמת לצידך.</li><li><b>"הגנה אוטומטית"</b> מטיסה במקומך ופותחת את שיגור הטילים.</li><li><b>"נסיגה"</b> מחזירה את כולם. כלי שנהרס אבוד לתמיד.</li><li><b>אחרי הניצחון</b> מזניקים מטוס תובלה שמקים בסיס.</li>' : '<li>האויב מגיע מצפון. עצור אותו לפני שהוא מגיע לבסיס.</li><li>"יירוט" עוצר גם טילים שטסים אל הבסיס.</li><li>בסוף נוחתים בחזרה.</li>'}</ul>${tilt.hold}<button class="btn go" id="q1">ממריאים!</button>`); this.btns({ q1: () => this.modal() });
  }
  bind() {
    super.bind(); const on = (id, f) => { $(id).onclick = () => { if (!this.paused) { sfx.click(); f(); } }; }; on('c-auto', () => this.toggleAuto()); on('c-ret', () => this.askRetreat()); on('m-close', () => this.toggleAuto()); on('m-fire', () => this.fireMsl());
    $('m-map').onpointerdown = e => { const r = $('m-map').getBoundingClientRect(), k = this.mk; if (!k) return; let x = (e.clientX - r.left - r.width / 2) / k, z = this.zc + (e.clientY - r.top - r.height / 2) / k, b = 380; for (const t of this.targets) if (t.alive) { const d = hyp(t.x - x, t.z - z); if (d < b) { b = d; x = t.x; z = t.z; } } this.selP = { x, z }; sfx.click(); this.mslUI(); };
  }
  /* --- הגנה אוטומטית --- */
  toggleAuto() { const s = this.s; if (!this.flying || s.gd) return this.msg(s.gd && this.flying && !s.up ? 'קודם קפל גלגלים' : 'זמין באוויר, אחרי ההמראה'); s.autoDef = !s.autoDef; s.ap = s.autoDef; this.fin = false; tone(s.ap ? 900 : 500, .16, 'sine', .1); this.msg(s.ap ? 'טיסה והגנה אוטומטית פועלת' : 'ההגה אצלך!', 'good', 1500); this.panel(); }
  panel() { const o = !!this.s.autoDef && this.att && !this.cleared; $('c-msl').hidden = !o; this.vo = o && this.W < this.H ? .15 : 0; this.resize(); if (o) { this.mslUI(); this.drawMap(); } }
  auto(dt) {
    const s = this.s; if (!s.autoDef) return super.auto(dt); if (this.nearSam(820) && this.t >= s.flareReady) this.flare(); else if (s.int && this.t - (this.ai || -9) > 1.6 && this.nearSam(2700, true)) { this.ai = this.t; this.intercept(); }
    const cz = this.att ? this.zc : -2600, dx = s.x, dz = s.z - cz, d = hyp(dx, dz), R = 3300; s.thr = d > R + 1500 ? .86 : .5;
    // משיק למעגל סביב האזור, עם תיקון פנימה או החוצה
    let tx, tz; if (d > R + 700) { tx = -dx / d; tz = -dz / d; } else { const k = clamp((d - R) / 900, -1, 1); tx = -dz / d - dx / d * k; tz = dx / d - dz / d * k; } const h = Math.atan2(tx, -tz), alt = Math.max(950, this.world.height(s.x, s.z) + 500); return [clamp(wrap(h - s.psi) * 1.8, -.8, .8), clamp((clamp((alt - s.y) / 700, -.35, .35) - s.gam) * 4, -1, 1)];
  }
  /* --- טילי הפיקוד --- */
  fireMsl() {
    const k = this.selT, M = MSL[k]; if (!this.ms[k]) return this.msg('אין טילים מהסוג הזה'); if (!this.selP) return this.msg('סמן נקודת פגיעה על המפה'); this.ms[k]--; const l = this.cfg.b.msl[k] || 1, al = this.targets.filter(t => t.alive).length / Math.max(1, this.targets.length), p = clamp(M.pI * (.25 + .75 * al) * (1 - .1 * (l - 1)), .03, .7), x0 = this.selP.x * .1 + 300, z0 = 900, D = hyp(this.selP.x - x0, this.selP.z - z0);
    this.bm.push({ k, x0, z0, x1: this.selP.x, z1: this.selP.z, x: x0, z: z0, y: 20, p: 0, T: D / M.v, D, rad: M.rad * (1 + .08 * (l - 1)), stop: rnd() < p ? .72 + rnd() * .2 : 2, v: M.v, o: this.mis(0x2b9cf2, 3) }); sfx.launch(); this.msg(`טיל ${M.name} שוגר! עקוב במכ״ם`, 'good', 2200); this.selP = null; if (!this.ms[k]) this.selT = Object.keys(MSL).find(q => this.ms[q] > 0) || k; this.mslUI();
  }
  ballistic(dt) {
    for (const m of this.bm) {
      m.p += dt / m.T; const p = Math.min(1, m.p), px = m.x, py = m.y, pz = m.z; m.x = m.x0 + (m.x1 - m.x0) * p; m.z = m.z0 + (m.z1 - m.z0) * p; m.y = 20 + Math.sin(p * Math.PI) * Math.min(1500, m.D * .16); const n = hyp(m.x - px, m.y - py, m.z - pz) || 1; m.dx = (m.x - px) / n; m.dy = (m.y - py) / n; m.dz = (m.z - pz) / n; m.o.position.set(m.x, m.y, m.z); _v.set(m.x + m.dx, m.y + m.dy, m.z + m.dz); m.o.lookAt(_v); m.o.rotateY(Math.PI); if (this.dist(m) < 9000) this.trail(m, 0xd8ecff, dt, 5);
      if (m.p >= m.stop) { m.dead = true; this.fx.boom(m.x, m.y, m.z, 9); sfx.boom(); this.msg(`הטיל ${MSL[m.k].name} יורט על ידי האויב`); }
      else if (m.p >= 1) { m.dead = true; let c = 0; this.fx.boom(m.x1, 14, m.z1, 14 + m.rad / 70); sfx.boom(); this.shake = Math.max(this.shake, clamp(1500 / this.dist(m), 0, 1)); for (const t of this.targets) if (t.alive && hyp(t.x - m.x1, t.z - m.z1) < m.rad) { t.alive = false; t.live.visible = false; t.dead.visible = true; this.s.kills++; c++; this.fx.boom(t.x, t.y + 5, t.z, 10); } this.msg(c ? `פגיעה ישירה! ${c} מטרות הושמדו` : 'הטיל פגע בשטח ריק', c ? 'good' : 'bad', 2600); if (this.cleared) { this.panel(); } }
    }
    this.bm = this.bm.filter(m => { if (m.dead) this.world.drop(m.o); return !m.dead; });
  }
  mslUI() {
    $('m-types').innerHTML = Object.entries(MSL).map(([k, m]) => `<button data-k="${k}" class="${k === this.selT ? 'act' : ''}" ${this.ms[k] ? '' : 'disabled'}><b>${m.name}</b><small>${this.ms[k] || 0} במלאי</small></button>`).join(''); $('m-types').querySelectorAll('button').forEach(b => { b.onclick = () => { this.selT = b.dataset.k; sfx.click(); this.mslUI(); }; }); const f = $('m-fire'); f.disabled = !this.selP || !this.ms[this.selT]; txt('m-fire', !this.ms[this.selT] ? 'אין טילים' : this.selP ? 'שגר!' : 'סמן מטרה במפה');
  }
  drawMap() {
    const c = $('m-map'), r = c.getBoundingClientRect(); if (!r.width) return; const d = this.od, g = c.getContext('2d'); if (c.width !== Math.round(r.width * d)) { c.width = Math.round(r.width * d); c.height = Math.round(r.height * d); } const k = this.mk = Math.min(r.width / 8200, r.height / 8200 * 1.15); g.setTransform(d, 0, 0, d, r.width / 2 * d, r.height / 2 * d); const X = r.width / 2, Y = r.height / 2; g.fillStyle = '#0f2f74'; g.fillRect(-X, -Y, X * 2, Y * 2); g.strokeStyle = 'rgba(255,255,255,.13)'; g.lineWidth = 1; for (let i = -6; i <= 6; i++) { g.beginPath(); g.moveTo(i * 1000 * k, -Y); g.lineTo(i * 1000 * k, Y); g.moveTo(-X, i * 1000 * k); g.lineTo(X, i * 1000 * k); g.stroke(); }
    const P = (x, z) => [x * k, (z - this.zc) * k], dot = (x, z, col, q) => { const [a, b] = P(x, z); g.fillStyle = col; g.beginPath(); g.arc(a, b, q, 0, 7); g.fill(); }; g.fillStyle = '#8fa2cf'; g.fillRect(-3, -1500 * k, 6, 3000 * k); for (const t of this.targets) { if (t.alive) { dot(t.x, t.z, '#ff5238', 6); dot(t.x, t.z, '#fff', 2); } else { const [a, b] = P(t.x, t.z); g.strokeStyle = '#7f8db5'; g.lineWidth = 2; g.beginPath(); g.moveTo(a - 4, b - 4); g.lineTo(a + 4, b + 4); g.moveTo(a + 4, b - 4); g.lineTo(a - 4, b + 4); g.stroke(); } } for (const f of this.foes) if (f.alive) dot(f.x, f.z, '#ff9a3d', 3.5); for (const w of this.wing) if (w.alive && !w.safe) dot(w.x, w.z, '#6fd0ff', 3); dot(this.s.x, this.s.z, '#fff', 4);
    if (this.selP) { const [a, b] = P(this.selP.x, this.selP.z); g.strokeStyle = '#ffcb2e'; g.fillStyle = 'rgba(255,203,46,.18)'; g.lineWidth = 2.5; g.beginPath(); g.arc(a, b, MSL[this.selT].rad * k, 0, 7); g.fill(); g.stroke(); g.beginPath(); g.moveTo(a - 9, b); g.lineTo(a + 9, b); g.moveTo(a, b - 9); g.lineTo(a, b + 9); g.stroke(); }
    for (const m of this.bm) { const [a, b] = P(m.x, m.z), [e, f] = P(m.x1, m.z1), [h, q] = P(m.x0, m.z0); g.strokeStyle = 'rgba(111,208,255,.6)'; g.lineWidth = 2; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(h, q); g.lineTo(e, f); g.stroke(); g.setLineDash([]); g.fillStyle = '#7dffc0'; g.beginPath(); g.arc(a, Math.min(Y - 8, b), 6, 0, 7); g.fill(); g.font = '800 13px Rubik, Arial'; g.fillStyle = '#fff'; g.textAlign = 'center'; g.fillText(Math.round(Math.min(1, m.p) * 100) + '%', clamp(a, -X + 20, X - 20), Math.min(Y - 18, b - 11)); }
  }

  /* --- הטייסת --- */
  askRetreat() { const s = this.s; if (s.retreat || !this.flying) return; if (!this.left) return this.msg('הקרב כבר הוכרע', 'good'); this.modal(`<h2>לסגת?</h2><p>כל הטייסת תפסיק להילחם ותחזור לבסיס. גם אתה צריך לחזור ולנחות בשלום כדי להציל את מי שעוד באוויר.</p><button class="btn danger" id="q1">נסיגה לבסיס</button><button class="btn sec" id="q2">ממשיכים להילחם</button>`); this.btns({ q1: () => { this.modal(); s.retreat = true; s.autoDef = false; this.panel(); s.ap = true; s.gd = false; s.lock = null; say('Return to base'); this.msg('נסיגה! כולם חוזרים לבסיס', 'good', 3000); }, q2: () => this.modal() }); }
  squad(dt) {
    const s = this.s, W = this.world, up = this.flying || s.phase === 'roll' && s.landed, sp = Math.sin(s.psi), cp = Math.cos(s.psi), mood = this.cfg.b.mood; for (const e of this.all()) if (e.inc && e.incT < this.t) e.inc = 0;
    for (const w of this.wing) {
      if (w.safe) continue; if (!w.alive) { this.fall(w, dt); continue; } if (!up && !w.out) { w.o.visible = false; continue; } if (!w.out) { w.out = true; w.o.visible = true; } let tx, ty, tz, V = w.heli ? 150 : 205, form = false;
      if (s.retreat || !this.left && !this.flying) { tx = 0; tz = 600; ty = 260; V = w.heli ? 140 : 215; if (hyp(w.x, w.z - 600) < 1000) { w.safe = true; w.o.visible = false; continue; } }
      else {
        if (w.tgt && !w.tgt.alive) w.tgt = null; if (!w.tgt && w.ammo > 0 && this.t > (w.look || 0)) { w.look = this.t + .7 + rnd() * .5; let b = null, k = 7500; for (const e of this.all()) { if (!e.alive || e.inc) continue; const d = hyp(e.x - w.x, e.z - w.z), q = d * (e.air === !w.heli || (!e.air && w.heli) ? 1 : 1.7) * (this.wing.some(o => o !== w && o.tgt === e) ? 1.8 : 1); if (d < 7000 && q < k) { k = q; b = e; } } w.tgt = b; }
        if (w.tgt) { const t = w.tgt, d = hyp(t.x - w.x, t.z - w.z); tx = t.x; tz = t.z; ty = t.air ? t.y : t.y + (w.heli ? 190 : 420); if (d < 700 && w.brk < this.t) { w.brk = this.t + 4; w.bx = (rnd() - .5) * 2400; } if (w.brk > this.t) { tx = t.x + w.bx; tz = t.z + 2400; }
          if (d < (w.heli ? 2300 : 3000) && Math.abs(wrap(Math.atan2(t.x - w.x, -(t.z - w.z)) - w.psi)) < .5 && w.cool < this.t && w.brk < this.t && !t.inc) { w.cool = this.t + 7.5 - w.l * .7; w.ammo--; if (!t.big) { t.inc = 1; t.incT = this.t + 9; } const miss = rnd() > clamp((.38 + .1 * w.l) * mood - this.cfg.b.tier * .04, .2, .9); s.strikes.push({ x: w.x, y: w.y - 1, z: w.z, v: 240, t, by: 1, miss, o: this.mis(0x6fd0ff, 1.1) }); if (this.dist(w) < 2500) sfx.launch(); } }
        else { form = true; const [ox, oy, oz] = w.slot; tx = s.x + cp * ox - sp * oz; tz = s.z + sp * ox + cp * oz; ty = s.y + oy; }
      }
      const gy = W.height(w.x, w.z), dx = tx - w.x, dz = tz - w.z, d = hyp(dx, dz);
      if (form && d < 260) { const k = Math.min(1, dt * 1.7); w.x += Math.sin(s.psi) * s.V * dt + dx * k; w.z += -Math.cos(s.psi) * s.V * dt + dz * k; w.y += (Math.max(gy + 40, ty) - w.y) * Math.min(1, dt * 2); w.psi = wrap(w.psi + wrap(s.psi - w.psi) * Math.min(1, dt * 4)); w.phi += (s.phi * .9 - w.phi) * Math.min(1, dt * 3); w.gam = s.gam; w.V = s.V; continue; }
      if (form) V = Math.min(s.V + clamp(d * .12, 20, 130), 360); w.V += clamp(V - w.V, -40 * dt, 50 * dt); const q = clamp(wrap(Math.atan2(dx, -dz) - w.psi) * 1.5, -.5, .5); w.psi = wrap(w.psi + q * dt); w.phi += (q / .5 * 1.1 - w.phi) * Math.min(1, dt * 2.5); w.gam += (clamp((Math.max(gy + 130, ty) - w.y) / 380, -.4, .5) - w.gam) * Math.min(1, dt * 1.6); w.x += Math.sin(w.psi) * w.V * dt; w.z -= Math.cos(w.psi) * w.V * dt; w.y = Math.max(gy + 45, w.y + Math.sin(w.gam) * w.V * dt);
    }
  }
  fall(f, dt) { if (f.fall === undefined) f.fall = 3; if (f.fall <= 0) return; f.fall -= dt; f.y -= (90 + (3 - f.fall) * 60) * dt; f.x += Math.sin(f.psi) * 120 * dt; f.z -= Math.cos(f.psi) * 120 * dt; f.phi += dt * 4; f.gam = -.6; if (rnd() < .6) this.fx.add(f.x, f.y, f.z, 0, 4, 0, 9, 3, rnd() < .4 ? 0xff8a2a : 0x25211f, { grow: 3, a: .6 }); if (f.y < this.world.height(f.x, f.z) + 4 || f.fall <= 0) { f.fall = 0; f.o.visible = false; this.fx.boom(f.x, f.y, f.z, 8); } }
  victim(p, R, who) { const s = this.s, L = []; if (who !== 'w' && this.flying && !s.gd) { const d = this.dist(p); if (d < R) L.push([null, s.autoDef ? .5 : 1.1]); } if (who !== 'c') for (const w of this.wing) if (w.alive && w.out && !w.safe && hyp(w.x - p.x, w.y - p.y, w.z - p.z) < R) L.push([w, .55]); let t = rnd() * L.reduce((a, b) => a + b[1], 0); for (const q of L) { t -= q[1]; if (t <= 0) return q; } return L[0]; }
  shoot(p, e, dx, dy, dz, v, turn) { this.launch(p, dx, dy, dz, v, turn); const m = this.s.missiles.at(-1); m.e = e; if (!e) this.msg('שיגור! טיל בדרך אליך', 'bad', 1400); return m; }
  sams(dt) {
    // שני תורים נפרדים: טילים על המפקד, וטילים על הטייסת
    const s = this.s, tr = this.cfg.b.tier; for (const who of ['c', 'w']) { const act = s.missiles.filter(m => !m.decoy && !m.base && (who === 'w') === !!m.e).length, k0 = who === 'c' ? 'lastSam' : 'lastW'; if (act < (who === 'c' ? this.L.cap - 1 : 1 + Math.ceil(tr * .7)) && this.t - (s[k0] || 0) > this.L.gap * (who === 'c' ? 1.15 : .8)) { const c = this.targets.filter(t => t.alive && t.cool < this.t); for (let k = 0; k < 3 && c.length; k++) { const t = c.splice(Math.floor(rnd() * c.length), 1)[0], v = this.victim(t, CC.samRange, who); if (v) { t.cool = this.t + 6; s[k0] = this.t; this.shoot({ x: t.x, y: t.y + 6, z: t.z }, v[0], 0, 1, 0, 110); break; } } } }
    if (this.rockets > 0 && !this.att && this.t > (this.nr || 14) && s.phase !== 'ready') { this.nr = this.t + 13; this.rockets--; this.launch({ x: (rnd() - .5) * 4000, y: 500, z: -11500 }, 0, .1, 1, 200, .8); const m = s.missiles.at(-1); m.base = true; m.bx = (rnd() - .5) * 500; m.bz = (rnd() - .5) * 1600; this.msg('טיל אויב בדרך אל הבסיס! יירט אותו', 'bad', 2200); }
    const fl = this.t < s.flareU; for (const m of s.missiles) {
      m.age += dt; const e = m.e || s, base = m.base; m.v = Math.min(base ? 235 : this.L.speed, m.v + 170 * dt); let tx = e.x, ty = e.y, tz = e.z; if (base) { const d = hyp(m.bx - m.x, m.bz - m.z); tx = m.bx; tz = m.bz; ty = d > 1500 ? 480 : 8; } const d = hyp(tx - m.x, ty - m.y, tz - m.z), dc = this.dist(m);
      if (m.e && !m.e.alive && !m.decoy) { m.decoy = true; m.die = this.t + 1; m.q = [m.x, m.y + 300, m.z]; } if (!base && !m.decoy && (!m.e ? fl && d < CC.flareR : d < 650 && !m.roll)) { m.roll = 1; if (!m.e || rnd() < clamp((.36 + .085 * m.e.l) * this.cfg.b.mood - tr * .03, .2, .8)) { m.decoy = true; m.die = this.t + .5 + d / CC.samSpeed * .6; m.q = [e.x + (rnd() - .5) * 200, e.y - 140, e.z + (rnd() - .5) * 200]; if (!m.e) { s.evaded++; this.msg('התחמקות מוצלחת!', 'good', 1300); } else for (let i = 0; i < 8; i++) this.fx.add(e.x, e.y, e.z, (rnd() - .5) * 60, -10 - rnd() * 20, (rnd() - .5) * 60, 5, 1.6, 0xfff2b0, { g: 12, a: 1 }); } }
      if (m.decoy) [tx, ty, tz] = m.q; if (m.age < .55) { ty = m.y + 900; tx = m.x; tz = m.z; } let ax = tx - m.x, ay = ty - m.y, az = tz - m.z, n = hyp(ax, ay, az) || 1; ax /= n; ay /= n; az /= n; const an = Math.acos(clamp(m.dx * ax + m.dy * ay + m.dz * az, -1, 1)), k = Math.min(1, (m.decoy ? 4 : (m.turn || this.L.turn) * (m.e ? 1.6 : 1) * (m.age < 2 ? 2.6 : 1)) * dt / Math.max(an, 1e-4)); m.dx += (ax - m.dx) * k; m.dy += (ay - m.dy) * k; m.dz += (az - m.dz) * k; n = hyp(m.dx, m.dy, m.dz) || 1; m.dx /= n; m.dy /= n; m.dz /= n; m.x += m.dx * m.v * dt; m.y += m.dy * m.v * dt; m.z += m.dz * m.v * dt; if (dc < 6000) this.trail(m, 0xeee8e0, dt, 3.2);
      const gr = m.age > 1 && m.y < this.world.height(m.x, m.z) + (base ? 2 : 0); if (base && (gr || d < 25)) { m.dead = true; this.hitBase(m.x, m.z); continue; } if (base && !m.tgt && rnd() < dt * .02 * this.wing.filter(w => w.alive && w.out && !w.safe && !w.heli).length) { m.dead = true; this.fx.boom(m.x, m.y, m.z, 6); this.msg('הטייסת יירטה טיל!', 'good'); continue; }
      if (!base && (m.decoy ? this.t > m.die : m.age > CC.samLife) || gr) { m.dead = true; if (dc < 5000) this.fx.boom(m.x, m.y, m.z, 4); } else if (!m.decoy && !base && d < CC.hitR + m.v * dt * .5 && (m.e || this.flying)) { m.dead = true; this.fx.boom(m.x, m.y, m.z, 4); if (m.e) { if (--m.e.hp <= 0) this.down(m.e); } else { s.hits++; s.hp--; this.shake = 1.3; this.hurt = .8; sfx.boom(); if (s.hp <= 0) this.die('המפקד הופל', 'בלי מפקד, חלק מהטייסת לא מצליח לחזור הביתה.'); else { this.msg(`נפגענו! שריון ${s.hp}/${this.u.hp}`); say('Warning'); } } }
    }
    this.clean('missiles');
  }
  down(w) { w.alive = false; w.fall = 3; this.losses.push(w.id); sfx.boom(); this.msg(`איבדנו ${w.name} מהטייסת`, 'bad', 2400); }
  hitBase(x, z) { this.fx.boom(x, 14, z, 13); sfx.boom(); this.shake = Math.max(this.shake, clamp(1500 / this.dist({ x, y: 14, z }), 0, .9)); if (--this.baseHp <= 0 && !this.lost) { this.lost = true; this.msg('הבסיס נפל!', 'bad', 3500); if (['ready', 'roll'].includes(this.s.phase)) this.die('הבסיס נפל', 'האויב פגע בבסיס לפני שהספקת להמריא.'); } else if (this.baseHp > 0) this.msg(`הבסיס נפגע! חוסן ${this.baseHp}`, 'bad', 2200); }
  flyFoes(dt) {
    const s = this.s, W = this.world, act = s.missiles.filter(m => !m.decoy).length; for (const f of this.foes) {
      if (!f.alive) { this.fall(f, dt); continue; } let e = null, d = 1e9; if (this.flying && !s.gd) { const q = this.dist(f); if (q < 6500) { d = q; e = s; } } for (const w of this.wing) if (w.alive && w.out && !w.safe) { const q = hyp(w.x - f.x, w.z - f.z) * 1.15; if (q < d && q < 6000) { d = q; e = w; } } if (this.att && e && (hyp(f.x, f.z - this.zc) > 6500)) e = null; if (!this.att && (d > 2600 || f.heli)) e = d < 1500 ? e : null;
      let want, alt; if (e) { const to = Math.atan2(e.x - f.x, -(e.z - f.z)); want = to; alt = e.y + 50; if (d < 650 && f.brk < this.t) { f.brk = this.t + 4; f.side = rnd() < .5 ? 1.7 : -1.7; } if (f.brk > this.t) want = to + Math.PI + f.side * .4; if (d < 3200 && d > 600 && Math.abs(wrap(to - f.psi)) < .5 && f.cool < this.t && act < this.L.cap + 2) { f.cool = this.t + (f.heli ? 13 : 10); this.shoot(f, e === s ? null : e, Math.sin(f.psi), 0, -Math.cos(f.psi), 230, .92); } }
      else if (this.att) { want = hyp(f.x - f.hx, f.z - f.hz) > 1500 ? Math.atan2(f.hx - f.x, -(f.hz - f.z)) : f.psi + .5; alt = f.heli ? 420 : 850; } else { const db = hyp(f.x, f.z); want = f.brk > this.t ? f.psi : Math.atan2(-f.x, f.z); alt = 420; if (db < 1100 && f.brk < this.t) { f.brk = this.t + 9; this.hitBase((rnd() - .5) * 400, (rnd() - .5) * 1200); } }
      const mx = f.heli ? .3 : .36, q = clamp(wrap(want - f.psi) * 1.3, -mx, mx), gy = Math.max(W.height(f.x, f.z), W.height(f.x + Math.sin(f.psi) * 500, f.z - Math.cos(f.psi) * 500)); f.psi = wrap(f.psi + q * dt); f.phi += (q / mx * (f.heli ? .5 : 1.15) - f.phi) * Math.min(1, dt * 2.5); alt = clamp(alt, gy + 180, 2400); f.gam += (clamp((alt - f.y) / 450, -.35, .45) - f.gam) * Math.min(1, dt * 1.5); f.x += Math.sin(f.psi) * f.V * dt; f.z -= Math.cos(f.psi) * f.V * dt; f.y = Math.max(gy + 60, f.y + Math.sin(f.gam) * f.V * dt);
    }
  }

  /* --- כיבוש והקמת בסיס --- */
  get canBuild() { return this.cleared && !this.built && !this.tr && this.cfg.b.c130 > 0 && !this.s.retreat; }
  callTransport() { const o = npc('c130'); this.scene.add(o); this.tr = { x: 0, z: this.zc + 5600, y: 330, psi: 0, gam: -.05, phi: 0, V: 95, o, alive: true, big: true }; sfx.good(); this.msg('מטוס התובלה בדרך לנחיתה ביעד', 'good', 3000); }
  transport(dt) {
    const t = this.tr; if (!t) return; if (!t.done && t.V > 0) { const d = t.z - this.zc, gy = 10 + t.o.userData.gearH; t.z -= t.V * dt; const g = gy + Math.max(0, d - 1050) * .07; t.gam = t.y > gy + .5 ? -.06 : 0; if (t.y > gy + .5 && g <= gy + .5) { sfx.chirp(); for (let i = 0; i < 10; i++) this.fx.add(t.x + (i % 2 ? 2 : -2), 11, t.z, 0, 1, 0, 3, 1.5, 0xdddddd, { grow: 3, a: .5 }); } t.y = g; if (t.y <= gy + .5) t.V = Math.max(0, t.V - 6 * dt); if (t.V <= 0) { t.bp = 0; this.msg('הכוחות פורקים ציוד ומקימים בסיס', 'good', 2600); } }
    else if (!this.built) { t.bp += dt / 11; if (!this.bs) this.camp(); this.bs.children.forEach((c, i) => { const k = clamp(t.bp * this.bs.children.length - i, 0, 1); c.scale.setScalar(Math.max(.001, k)); }); if (rnd() < dt * 8) this.fx.add((rnd() - .5) * 160 + 60, 12, this.zc + (rnd() - .5) * 200, 0, 3, 0, 6, 2, 0xd9cdbb, { grow: 3, a: .4 }); if (t.bp >= 1) this.finishBase(); }
  }
  camp() { // המבנים שצומחים ליד המסלול
    const g = this.bs = new THREE.Group(), M = this.world.M; g.position.set(90, 10, this.zc); this.scene.add(g); const add = (geo, m, x, y, z, ry = 0) => { const p = new THREE.Group(), o = new THREE.Mesh(geo, m); o.position.y = y; o.castShadow = true; p.add(o); p.position.set(x, 0, z); p.rotation.y = ry; g.add(p); }; for (let i = 0; i < 4; i++) add(new THREE.CylinderGeometry(9, 9, 26, 16, 1, false, -1.5, 3).rotateX(Math.PI / 2), M.blue, 10 + (i % 2) * 34, 0, -90 + i * 34); add(new THREE.CylinderGeometry(3, 4, 24, 12), M.wall, 20, 12, 70); add(new THREE.CylinderGeometry(7, 5.5, 5, 12), M.glass, 20, 26, 70); add(new THREE.BoxGeometry(30, 9, 18), M.wall, 52, 4.5, 76); add(new THREE.BoxGeometry(22, 12, 26), M.roof, 50, 6, 30);
    const c = document.createElement('canvas'); c.width = 220; c.height = 160; const x = c.getContext('2d'); x.fillStyle = '#2b9cf2'; x.fillRect(0, 0, 220, 160); x.fillStyle = '#fff'; x.font = '900 72px Arial'; x.textAlign = 'center'; x.fillText('6767', 110, 105); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; add(new THREE.CylinderGeometry(.3, .4, 34, 8), M.wall, -8, 17, 0); add(new THREE.PlaneGeometry(18, 12), new THREE.MeshStandardMaterial({ map: t, side: THREE.DoubleSide }), 2, 28, 0);
  }
  finishBase(q) { this.built = true; if (!this.bs) this.camp(); this.bs.children.forEach(c => c.scale.setScalar(1)); if (q) return; sfx.good(); this.msg('הבסיס הוקם! אפשר לנחות בו או לחזור הביתה', 'good', 4500); say('Base established'); }
  get near2() { return this.att && this.built && hyp(this.s.x, this.s.z - this.zc) < 6500; }
  rws() { const r = super.rws(); if (this.built) r.push(this.world.r2, { ...this.world.r2, hdg: 0 }); return r; }
  main() { const s = this.s; if (this.flying && this.canBuild) return this.callTransport(); if (this.flying && this.near2 && !s.up) { s.ap = false; s.gd = !s.gd; sfx.gear(); return this.msg(s.gd ? 'הגלגלים יורדים. נוחתים בבסיס החדש' : 'הגלגלים מתקפלים', 'good', 1800); } s.autoDef = false; this.panel(); super.main(); }
  stopped() { const s = this.s; if (s.retreat) return this.end('retreat'); if (this.lost) return this.end('lose'); if (!this.left) return this.end('win'); this.rearm(); }
  fail() { this.end('lose'); }
  end(k) {
    const s = this.s; this.ended = true; s.phase = 'done'; $('c-msl').hidden = true; const died = !!this.why, out = this.wing.filter(w => w.alive && !w.safe); if (died) for (const w of out) if (!this.lost && rnd() < .5) this.losses.push(w.id); if (k === 'lose' && this.why) $('c-msg').hidden = true;
    const h = this.cfg.onEnd(k, { losses: this.losses, ms: { ...this.ms }, built: !!this.built || !!this.tr && this.cleared, kills: this.total - this.left, total: this.total, lost: this.lost, died, hits: s.hits, why: this.why }); this.modal(h + '<button class="btn go" id="q1">למרכז הפיקוד</button>'); this.btns({ q1: () => this.done('exit') }); if (k === 'win') sfx.good();
  }

  update(dt) {
    const s = this.s; if (this.near2 && !s.ap) this.rw = Math.abs(wrap(s.psi)) < 1.57 ? { ...this.world.r2, hdg: 0 } : this.world.r2; else if (this.world.to !== this.rw) this.rw = this.world.to; const far = s.autoDef && this.att && hyp(s.x, s.z - this.zc) > 5600 && !s.missiles.length; this.warp = far;
    if (this.cleared && !this.clr) { this.clr = 1; this.panel(); this.msg(this.cfg.b.c130 > 0 ? 'האזור נקי! הזנק מטוס תובלה' : 'האזור נקי! חזור לבסיס', 'good', 4000); }
    for (let i = 0; i < (far ? 3 : 1); i++) { super.update(dt); if (!s.ap && s.autoDef) { s.autoDef = false; this.panel(); } this.squad(dt); this.ballistic(dt); this.transport(dt); if (this.lost && !this.lostT) { this.lostT = 1; s.retreat = false; } }
  }
  guide() {
    const s = this.s; if (this.flying && !this.pull && !(s.gd && !s.up)) {
      if (this.lost) return ['הבסיס נפל', 'חזור לנחיתה כדי להציל את הכלים', 1]; if (s.autoDef) return this.warp ? ['בדרך ליעד', 'טיסה מהירה עד אזור הקרב'] : ['הגנה אוטומטית', this.att ? 'סמן מטרה ושגר טיל' : 'גע בהגה כדי לחזור להטיס']; if (s.retreat) return ['נסיגה', s.ap ? 'חוזרים לבסיס. את הנחיתה אתה עושה' : 'חזור לבסיס ונחת'];
      if (this.canBuild) return ['האזור נקי!', 'לחץ "הזנק מטוס תובלה" כדי להקים בסיס']; if (this.tr && !this.built) return this.tr.V > 0 ? ['מטוס התובלה נוחת', 'הישאר באזור או חזור לבסיס'] : ['מקימים בסיס', Math.round(clamp(this.tr.bp || 0, 0, 1) * 100) + '%']; if (this.built) return ['הבסיס הוקם!', this.near2 ? 'הורד גלגלים ונחת בו, או חזור הביתה' : 'חזור לבסיס ונחת']; if (this.cleared) return ['האזור נקי!', 'אין מטוס תובלה. חזור, וקנה אחד בפיקוד'];
      if (this.att && this.left && hyp(s.x, s.z - this.zc) > 6500 && !s.lock) return ['בדרך ליעד', `${Math.round(hyp(s.x, s.z - this.zc) / 100) / 10} ק״מ. "הגנה אוטומטית" תאיץ את הדרך`]; if (!this.att && !this.left) return ['המתקפה נהדפה!', 'חזור לבסיס ונחת'];
    }
    return super.guide();
  }
  ui() {
    super.ui(); const s = this.s, al = this.wing.filter(w => w.alive).length; txt('c-sq', `${al}/${this.wing.length}`); $('c-auto').classList.toggle('act', !!s.autoDef); $('c-ret').classList.toggle('act', !!s.retreat); if (s.autoDef) { txt('c-main-t', 'חזרה לבסיס'); $('c-main').className = 'rb'; } if (this.flying && this.canBuild) { txt('c-main-t', 'הזנק מטוס תובלה'); $('c-main').className = 'rb hot'; } else if (this.flying && this.near2 && !s.ap) { txt('c-main-t', s.gd ? 'גלגלים פתוחים' : 'גלגלים לנחיתה'); $('c-main').className = 'rb' + (s.gd ? '' : ' hot'); }
    const bx = $('c-boss'), nm = bx.querySelector('b'); if (this.tr && this.tr.bp !== undefined && !this.built) { bx.hidden = false; nm.textContent = 'הקמת בסיס'; $('c-boss-b').style.width = clamp(this.tr.bp, 0, 1) * 100 + '%'; } else if (!this.att && !this.boss) { bx.hidden = false; nm.textContent = 'חוסן הבסיס'; $('c-boss-b').style.width = clamp(this.baseHp / this.cfg.b.baseHp, 0, 1) * 100 + '%'; } else nm.textContent = 'הנשר השחור';
    if (!$('c-msl').hidden && (this.mf = (this.mf || 0) + 1) % 3 === 0) this.drawMap();
  }
  radar() { super.radar(); const c = $('c-radar'); if (!c.width) return; const g = c.getContext('2d'), R = c.width / 2, s = this.s, k = R / 6500, C = Math.cos(s.psi), S = Math.sin(s.psi), dot = (x, z, col, r) => { const a = x - s.x, b = z - s.z; let X = (a * C + b * S) * k, Y = (-a * S + b * C) * k; const n = hyp(X, Y), m = R * .9; if (n > m) { X *= m / n; Y *= m / n; } g.fillStyle = col; g.beginPath(); g.arc(X, Y, r * this.od, 0, 7); g.fill(); }; for (const w of this.wing) if (w.alive && w.out && !w.safe) dot(w.x, w.z, '#6fd0ff', 2.6); for (const m of this.bm) dot(m.x, m.z, '#7dffc0', 4.4); if (this.tr) dot(this.tr.x, this.tr.z, '#fff', 3); }
  snapshot() {
    if (this.ended) return null; const d = super.snapshot(); if (!d) return null; const ms = { ...this.ms }; this.bm.forEach(m => { ms[m.k]++; }); const rk = this.s.missiles.filter(m => m.base).length; d.s = { ...d.s, autoDef: false, ap: d.s.ap && !d.s.autoDef };
    return { ...d, wing: this.wing.map(({ o, tgt, ...w }) => w), losses: this.losses, ms, rockets: this.rockets + rk, nr: this.nr || 14, baseHp: this.baseHp, lost: this.lost, built: !!this.built, tr: !!this.tr };
  }
  restore(d) { super.restore(d); $('s-combat').classList.add('bt'); d.wing.forEach((w, i) => { Object.assign(this.wing[i], w, { tgt: null }); this.wing[i].o.visible = !!w.out && !w.safe && (w.alive || w.fall > 0); }); Object.assign(this, { losses: d.losses, ms: d.ms, rockets: d.rockets, nr: d.nr ?? d.t + 13, baseHp: d.baseHp, lost: d.lost }); if (d.tr || d.built) { const o = npc('c130'); this.scene.add(o); this.tr = { x: 0, z: this.zc, y: 10 + o.userData.gearH, psi: 0, gam: 0, phi: 0, V: 0, bp: d.built ? 1 : .1, o, alive: true, big: true }; if (d.built) this.finishBase(true); } this.place(0, true); this.ui(); }
  dispose() { super.dispose(); $('s-combat').classList.remove('bt'); $('c-msl').hidden = true; $('c-boss').hidden = true; }
}
const _v = new THREE.Vector3();
