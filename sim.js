// פיזיקת הטיסה. לא תלוי בגרפיקה. מטרים, שניות, רדיאנים.
// כיוון 0 הוא ‎-z‎ וגדל עם כיוון השעון. y הוא גובה.
const G = 9.81, D = Math.PI / 180;
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const wrap = a => { a = (a + Math.PI) % (2 * Math.PI); return (a < 0 ? a + 2 * Math.PI : a) - Math.PI; };
export const FLAPS = [0, .33, .66, 1];
export const FLAP_DEG = [0, 10, 25, 40];

export function rwyLocal(r, x, z) {
  const dx = x - r.x, dz = z - r.z, s = Math.sin(r.hdg), c = Math.cos(r.hdg);
  return { along: dx * s - dz * c, cross: dx * c + dz * s };
}
export function rwyPoint(r, along, cross = 0) {
  const s = Math.sin(r.hdg), c = Math.cos(r.hdg);
  return { x: r.x + along * s + cross * c, z: r.z - along * c + cross * s };
}

export class Sim {
  constructor(plane, o) {
    this.p = plane; this.o = o;               // o: from, to, ground(x,z), wind, turb, hard, cruiseAlt, wps, fuel, burnRate, fault
    this.gearH = o.gearH || 2;
    this.vs0 = plane.vr / 3.6 / 1.29;
    this.vapp = this.vs0 * 1.35;
    this.vmax = plane.max / 3.6;
    this.cd0 = .65 * plane.t0 / this.vmax ** 2;
    this.ki = .5 * 1.69 * this.vs0 ** 2 / 96;
    const s = rwyPoint(o.from, -o.from.len / 2 + 70 + plane.size);
    this.x = s.x; this.z = s.z; this.y = o.from.elev + this.gearH;
    this.V = 0; this.gam = 0; this.th = 0; this.phi = 0; this.psi = o.from.hdg; this.q = 0; this.pr = 0;
    this.sx = 0; this.sy = 0; this.thr = 0;
    this.battery = false; this.pump = false;
    this.engines = Array.from({ length: plane.eng }, () => ({ on: false, starting: 0, n: 0, fail: false, fan: 0 }));
    this.flap = 0; this.flapPos = 0; this.gearDown = true; this.gearPos = 1; this.brake = true; this.lights = false;
    this.ground = true; this.air = false; this.t = 0; this.airT = 0; this.nz = 1; this.stall = false;
    this.fuel = o.fuel ?? 100; this.events = []; this.over = null; this.touch = null; this.bounces = 0;
    this.ap = false; this.wp = 0; this.gsCap = false; this.fault = null; this.faultsLeft = o.faults || 0;
    this.nextFault = o.faults ? 28 + Math.random() * 25 : 1e9; this.gust = { p: 0, r: 0, v: 0 }; this.agl = 0; this.vsp = 0; this.maxAgl = 0;
  }
  // תמונת מצב לשמירה באמצע טיסה
  snapshot() {
    const o = {}, skip = ['p', 'o', 'events', 'over', 'sx', 'sy']; for (const k of Object.keys(this)) if (!skip.includes(k) && typeof this[k] !== 'function') o[k] = this[k];
    for (const k of ['touch', 'firstTouch']) if (o[k]) o[k] = { ...o[k], rwy: undefined };
    o.wps = this.o.wps && this.o.wps.map(w => ({ done: w.done, missed: w.missed })); return JSON.parse(JSON.stringify(o));
  }
  restore(d) { const { wps, ...r } = d; Object.assign(this, r); if (d.nextFault == null) this.nextFault = 1e9; if (wps && this.o.wps) wps.forEach((w, i) => Object.assign(this.o.wps[i], w)); this.sx = this.sy = 0; }
  ev(type, data) { this.events.push({ type, data }); }
  get vsFlap() { return this.vs0 * (1.25 - .25 * this.flapPos); }
  get running() { return this.engines.filter(e => e.on).length; }
  get power() { return this.engines.reduce((s, e) => s + e.n, 0) / this.engines.length; }

  /* --- מערכות --- */
  toggleBattery() {
    this.battery = !this.battery;
    if (this.battery && this.fault && this.fault.type === 'elec') this.fixFault();
    this.ev(this.battery ? 'click' : 'clickoff');
  }
  togglePump() { this.pump = !this.pump; this.ev('click'); }
  engineBtn(i) {
    const e = this.engines[i];
    if (e.on) { e.on = false; this.ev('shutdown', i); return 'off'; }
    if (e.starting) return 'busy';
    if (!this.battery) return 'battery';
    if (!this.pump) return 'pump';
    if (this.fuel <= 0) return 'fuel';
    e.starting = this.p.jet ? 5.5 : 2.6; e.dur = e.starting; this.ev('starter', i);
    return 'start';
  }
  setFlap(i) {
    i = clamp(i, 0, 3);
    if (FLAPS[i] > FLAPS[this.flap] && this.V > this.vs0 * 2.4) return 'fast';
    this.flap = i; this.ev('motor'); return 'ok';
  }
  toggleGear() {
    if (this.p.fixedGear) return 'fixed';
    if (this.ground) return 'ground';
    if (this.fault && this.fault.type === 'gear') {
      this.fault.tries = (this.fault.tries || 0) + 1;
      if (this.fault.tries < 2) return 'jam';
      this.fixFault(); this.gearDown = true; this.ev('gear'); return 'ok';
    }
    this.gearDown = !this.gearDown; this.ev('gear'); return 'ok';
  }
  startFault() {
    const types = ['engine', 'elec'];
    if (!this.p.fixedGear && !this.gearDown) types.push('gear');
    const type = types[Math.floor(Math.random() * types.length)];
    this.fault = { type };
    if (type === 'engine') {
      const i = Math.floor(Math.random() * this.engines.length);
      this.fault.i = i; this.engines[i].on = false; this.engines[i].fail = true;
    }
    if (type === 'elec') this.battery = false;
    this.faultsLeft--; this.ev('fault', this.fault);
  }
  fixFault() { const f = this.fault; this.fault = null; this.faultsFixed = (this.faultsFixed || 0) + 1; this.ev('fixed', f); }

  /* --- טייס אוטומטי --- */
  canAP() { return !this.ground && this.agl > 100 && !this.over && !this.o.noAP?.(this); }
  ils() {
    const r = this.o.to, l = rwyLocal(r, this.x, this.z), aim = -r.len / 2 + 300, dist = aim - l.along;
    const hdgErr = wrap(this.psi - r.hdg);
    return { dist, cross: l.cross, along: l.along, gsAlt: r.elev + this.gearH + Math.max(0, dist) * .0524, hdgErr,
      loc: clamp(-l.cross / Math.max(120, dist * .05), -1, 1), gs: 0, valid: dist > 0 && dist < 16000 && Math.abs(l.cross) < dist * .6 + 200 };
  }
  target() {
    const w = this.o.wps && this.o.wps[this.wp];
    if (w) return w;
    const i = this.ils();
    if (i.dist > 7000) return { ...rwyPoint(this.o.to, i.along + Math.max(1500, (i.dist - 6000) * .55)), faf: true };
    return rwyPoint(this.o.to, -this.o.to.len / 2 + 300);
  }
  // גובה רצוי לפי המרחק: מתחילים להנמיך מוקדם ומגיעים נמוך לתחילת הגלישה
  profile(d) { return Math.min(this.o.cruiseAlt, 600 + Math.max(0, d - 14500) * .066); }
  autopilot(dt) {
    const i = this.ils(), w = this.o.wps && this.o.wps[this.wp];
    let hdg, alt = i.dist > 0 ? this.profile(i.dist) : this.o.cruiseAlt, gamT;
    if (w) { hdg = Math.atan2(w.x - this.x, -(w.z - this.z)); alt = w.y; }
    else if (i.dist > 5500 && Math.abs(i.cross) > 150 || i.dist > 9000) {
      const t = this.target(); hdg = Math.atan2(t.x - this.x, -(t.z - this.z));
    } else {
      const h = this.o.to.hdg, wc = this.o.wind.x * Math.cos(h) + this.o.wind.z * Math.sin(h);
      hdg = h + Math.asin(clamp((clamp(-i.cross * .1, -14, 14) - wc) / this.V, -.6, .6));
    }
    if (!w && !this.gsCap && i.dist < 14000 && i.dist > 0 && i.gsAlt < this.y + 15 && Math.abs(i.hdgErr) < .7) { this.gsCap = true; this.ev('gs'); }
    if (this.gsCap) gamT = -.0524 + clamp((i.gsAlt - this.y) / 420, -.07, .07);
    else gamT = clamp((alt - this.y) / (this.V * 6 + 1), -.09, .13);
    if (this.V < this.vsFlap * 1.25) gamT = Math.min(gamT, 0);
    const bank = clamp(wrap(hdg - this.psi) * 1.5, -.45, .45);
    this.sx = clamp((bank - this.phi) * 2.4, -1, 1);
    this.sy = clamp((gamT - this.gam) * 8 - this.q * 1.2, -1, 1);
    const v1 = this.vapp * 1.3, near = this.slowing = !w && i.dist > 0 && (this.slowing || i.dist < 9500 + Math.max(0, this.V ** 2 - v1 ** 2) / .95);
    let vt = near ? (i.dist < 6500 ? this.vapp * 1.03 : v1) : this.vmax * .75;
    vt = Math.max(vt, this.vsFlap * 1.28);
    this.vT = vt; this.airbrake = this.V > vt * 1.08 && near;
    this.thr = clamp(this.thr + ((vt - this.V) * .05 - (this.acc || 0) * .28) * dt, 0, 1);
    if (this.gsCap && this.agl < 55) { this.ap = false; this.sx = this.sy = 0; this.ev('apoff'); }
  }

  /* --- צעד זמן --- */
  step(dt) {
    if (this.over) return;
    const p = this.p, o = this.o; this.t += dt;
    if (this.ap) { if (this.ground) this.ap = false; else this.autopilot(dt); }

    // מנועים: סיבובים עולים לאט, כמו במציאות
    let thrust = 0, yawT = 0;
    this.engines.forEach((e, i) => {
      const idle = .2;
      if (e.starting > 0) {
        e.starting -= dt; e.n = Math.max(e.n, idle * .8 * (1 - e.starting / e.dur));
        if (e.starting <= 0) {
          e.starting = 0; e.on = true; e.fail = false; this.ev('running', i);
          if (this.fault && this.fault.type === 'engine' && this.fault.i === i) this.fixFault();
        }
      } else {
        if (e.on && (this.fuel <= 0 || (!this.pump && this.t > 1))) { e.on = false; this.ev('flameout', i); }
        const tgt = e.on ? idle + (1 - idle) * this.thr : 0;
        e.n += clamp(tgt - e.n, -(e.on ? p.spool * 1.3 : .16) * dt, p.spool * dt * (.45 + e.n));
      }
      e.fan += e.n * dt * 60;
      const f = clamp((e.n - idle) / (1 - idle), 0, 1) + (e.on ? .035 : 0);
      thrust += f / p.eng; yawT += f * (i < p.eng / 2 ? 1 : -1) / p.eng;
    });
    this.fuel = Math.max(0, this.fuel - (o.burn || 0) * this.power * dt);
    this.flapPos += clamp(FLAPS[this.flap] - this.flapPos, -.16 * dt, .16 * dt);
    this.gearPos += clamp((this.gearDown ? 1 : 0) - this.gearPos, -.28 * dt, .28 * dt);

    // אווירודינמיקה
    const V = this.V, vs = this.vsFlap, deg = 1 / D;
    const gy = o.ground(this.x, this.z), agl = this.y - this.gearH - gy; this.agl = agl;
    const alpha = this.th - this.gam, a = alpha * deg, a0 = -2 - 4 * this.flapPos;
    let cl = (a - a0) / (15 - a0);
    this.stall = !this.ground && a > 12.6;
    if (a > 15) cl = Math.max(.45, 1 - (a - 15) * .09);
    cl = clamp(cl, -.6, 1.05);
    const ge = 1 + .16 * Math.exp(-Math.max(0, agl) / (p.size * .28));
    let nz = (V / vs) ** 2 * cl * ge; nz = clamp(nz, -1.2, 3.4);
    if (this.touch && this.ground && this.thr < .3) nz *= .25;     // ספוילרים אחרי נגיעה
    this.nz = nz;
    const T = p.t0 * thrust * (1 - .35 * Math.min(1.1, V / this.vmax));
    const Vd = Math.max(V, 1);
    let drag = (this.cd0 + (.45 * this.flapPos ** 1.4 + .25 * this.gearPos * (p.fixedGear ? 0 : 1)) / this.vapp ** 2) * V * V
      + this.ki * (G * nz) ** 2 / Math.max(Vd * Vd, vs * vs * .4) * (this.ground ? Math.min(1, V / vs) : 1) + (a > 15 ? 1.5 : 0);

    // מערבולות
    const tb = (o.turb || 0) * clamp(this.agl / 60, .25, 1), k = Math.exp(-dt * 1.6), rn = () => (Math.random() - .5) * Math.sqrt(dt) * 6;
    this.gust.p = this.gust.p * k + rn() * tb; this.gust.r = this.gust.r * k + rn() * tb; this.gust.v = this.gust.v * k + rn() * tb;

    const auth = clamp(V / (this.vs0 * 1.15), 0, 1) ** 2;
    if (this.ground) {
      // גלגול על הקרקע
      const onRw = this.onRunway();
      const w = Math.max(0, 1 - nz);
      let fr = G * w * (onRw ? .018 : .09);
      if (this.brake) fr += G * (onRw ? .34 : .2) * Math.max(.35, w) + (p.jet && this.touch && this.thr < .1 && V > 18 ? .8 : 0);
      let acc = T * Math.cos(this.th) - drag;
      if (V < .3 && this.brake && T < 3) { acc = 0; this.V = 0; }
      else acc -= Math.min(fr, V / dt + Math.max(0, acc));
      this.acc = acc; this.V = Math.max(0, this.V + acc * dt);
      const steer = this.sx * (V < 1 ? V : 1) * (V < 14 ? 22 : Math.max(3, 22 * 14 / V * .55)) * D;
      this.steerR = (this.steerR || 0) + (steer - (this.steerR || 0)) * Math.min(1, dt * 3);
      this.psi = wrap(this.psi + (this.steerR + (V > 8 ? (o.wind.x * Math.cos(this.psi) + o.wind.z * Math.sin(this.psi)) * -.0004 * auth : 0)) * dt);
      this.phi += (0 - this.phi) * Math.min(1, dt * 5);
      const want = this.sy > .05 && V > this.vs0 * .85 ? this.sy * p.pitchRate * .55 * D * auth : (this.th > 0 ? -5 * D * (this.touch ? 1 : 1 - .5 * auth) : 0);
      this.q += (want - this.q) * Math.min(1, dt * 4);
      const prev = this.th;
      this.th = clamp(this.th + this.q * dt, 0, 11 * D);
      if (prev > .01 && this.th <= 0) this.ev('nose');
      if (this.th === 0 && this.q < 0) this.q = 0;
      this.gam = 0; this.vsp = 0;
      this.x += Math.sin(this.psi) * this.V * dt; this.z -= Math.cos(this.psi) * this.V * dt;
      this.y = o.ground(this.x, this.z) + this.gearH;
      if (!onRw && !this.grass) { this.grass = true; this.ev('grass'); } else if (onRw) this.grass = false;
      if (this.nz > 1.0 && this.V > this.vsFlap * .98 && !(this.touch && this.thr < .3)) {
        this.ground = false; this.touch = null; this.gam = .004; this.y += .05; this.air = true; this.ev('liftoff');
      }
      this.checkGround();
    } else {
      this.airT += dt;
      const neutralR = Math.abs(this.sx) < .06;
      let rr = neutralR ? clamp(-this.phi * 1.4, -12 * D, 12 * D) : this.sx * p.rollRate * D;
      if (Math.abs(this.phi) > 50 * D && Math.sign(rr) === Math.sign(this.phi)) rr = 0;
      rr = rr * Math.max(.25, auth) + this.gust.r * .22 - yawT * .05;
      this.pr += (rr - this.pr) * Math.min(1, dt * 4.5); this.phi += this.pr * dt;
      let qr = this.sy * Math.abs(this.sy) ** .3 * p.pitchRate * D * Math.max(.3, auth) + this.gust.p * .1;
      if (a > 14) qr = Math.min(qr, -(a - 13) * 3 * D);
      if (nz > 2.8) qr = Math.min(qr, 0);
      this.q += (qr - this.q) * Math.min(1, dt * 4.5);
      this.th = clamp(this.th + this.q * dt, -40 * D, 35 * D);
      // כפתור הבלמים משמש באוויר כמעצורי אוויר
      this.spoil = (this.ap ? this.airbrake : this.brake) && V > this.vapp * 1.12;
      if (this.spoil) drag += 1.25;
      let acc = T * Math.cos(alpha) - drag - G * Math.sin(this.gam);
      this.acc = acc; this.V = clamp(this.V + acc * dt, 8, this.vmax * 1.25);
      const gd = (G * nz * Math.cos(this.phi) + T * Math.sin(alpha) - G * Math.cos(this.gam)) / Math.max(12, V);
      this.gam = clamp(this.gam + gd * dt, -1.2, 1);
      this.psi = wrap(this.psi + (G * Math.max(.3, nz) * Math.sin(this.phi) / Math.max(15, V * Math.cos(this.gam)) + yawT * .03) * dt);
      const h = this.V * Math.cos(this.gam);
      const fade = clamp(agl / 25, .25, 1);
      const vx = Math.sin(this.psi) * h + o.wind.x * fade, vz = -Math.cos(this.psi) * h + o.wind.z * fade;
      this.vsp = this.V * Math.sin(this.gam) + this.gust.v * 1.6;
      this.xv = vx * Math.cos(o.to.hdg) + vz * Math.sin(o.to.hdg);
      this.x += vx * dt; this.z += vz * dt; this.y += this.vsp * dt;
      this.maxAgl = Math.max(this.maxAgl, agl);
      if (agl > 30) this.firstTouch = null; // שוב באוויר: הציון נקבע בנחיתה הבאה. קפיצה נמוכה עדיין נענשת
      const g2 = o.ground(this.x, this.z);
      if (this.y - this.gearH * (this.gearPos > .9 ? 1 : .45) <= g2) this.contact(g2);
      const w = o.wps && o.wps[this.wp];
      if (w) {
        const d = Math.hypot(w.x - this.x, w.z - this.z);
        if (d < 230 && Math.abs(w.y - this.y) < 170) { w.done = true; this.wp++; this.ev('wp', this.wp); }
        else if (d < (w.min ?? 1e9)) w.min = d;
        else if (d > w.min + 700 && w.min < 1500 || (w.z - this.z) * Math.sign(-o.to.z) > 1800) { w.missed = true; this.wp++; this.ev('wpmiss', this.wp); }
      }
      if (this.t > this.nextFault && !this.fault && this.faultsLeft > 0 && agl > 130 && !this.gsCap) { this.startFault(); this.nextFault = this.t + 40 + Math.random() * 40; }
    }
  }
  onRunway() {
    for (const r of [this.o.from, this.o.to]) {
      const l = rwyLocal(r, this.x, this.z);
      if (Math.abs(l.along) < r.len / 2 + 60 && Math.abs(l.cross) < r.wid / 2 + 4) return r;
    }
    return null;
  }
  crash(why) { this.over = { ok: false, why }; this.ev('crash', why); }
  contact(gy) {
    const sink = -this.vsp, bank = Math.abs(this.phi) / D, r = this.onRunway(), hard = this.o.hard;
    if (gy < .5) return this.crash('water');
    if (!r) return this.crash('terrain');
    if (sink > (hard ? 5 : 6.5)) return this.crash('hard'); // לפני הגלגלים: פגיעה כזאת קטלנית גם כשהם פתוחים
    if (this.gearPos < .95) return this.crash('gear');
    if (bank > (hard ? 10 : 15)) return this.crash('wing');
    if (this.th < -3 * D) return this.crash('nose');
    const l = rwyLocal(r, this.x, this.z);
    if (Math.abs(wrap(this.psi - r.hdg)) > 1.2 && Math.abs(Math.abs(wrap(this.psi - r.hdg)) - Math.PI) > 1.2) return this.crash('terrain');
    this.ground = true; this.ap = false; this.y = gy + this.gearH; this.bounces++;
    const first = !this.firstTouch;
    const info = { sink, bank, cross: l.cross, along: l.along + r.len / 2, rwy: r, V: this.V };
    if (first || sink > this.firstTouch.sink) this.firstTouch = first ? info : { ...this.firstTouch, sink };
    this.touch = info; this.gam = 0; this.th = Math.max(0, this.th); this.q = 0;
    this.ev('touch', info);
  }
  checkGround() {
    const r = this.onRunway();
    if (!r) {
      const best = [this.o.from, this.o.to].map(q => rwyLocal(q, this.x, this.z)).find(l => Math.abs(l.along) < 2000 && Math.abs(l.cross) < 130);
      if (!best) return this.crash('excursion');
    }
    if (this.touch && this.V < 1.5) {
      if (!r) return this.crash('excursion');
      this.over = { ok: r === this.o.to || !!this.o.anyRunway, wrong: r !== this.o.to, rwy: r }; this.ev('stopped');
    }
  }
}

// ציון נחיתה, 0 עד 100
export function landingScore(t) {
  const s1 = clamp(1 - (t.sink - 1) / 5, 0, 1), s2 = clamp(1 - (Math.abs(t.cross) - 2) / 20, 0, 1), s3 = clamp(1 - (Math.abs(t.along - 400) - 200) / 1400, 0, 1);
  return Math.round(50 * s1 + 25 * s2 + 25 * s3);
}
