// מסכים, שמירה, מפה, האנגר וניהול הטיסות
import * as THREE from 'three';
import { PLANES, AIRPORTS, LIVERIES, FACTORY, REGIONS, MISSIONS, RANKS, RESCUE_CP, FIGHTER_CP, MIL, unit, byCode, kmBetween } from './data.js';
import { World, loadLand, landPolys, pickTod } from './world.js';
import { buildPlane, animatePlane, planeSpec } from './aircraft.js';
import { Flight, plan, WHY } from './flight.js';
import { Rescue, RC } from './rescue.js';
import { Combat, CC, STAGES, stagePay } from './combat.js';
import { Battle } from './battle.js';
import * as Cmd from './command.js';
import { GIFTS, ACH, chal, ensure, giftReady, giftIndex, takeGift, track, waiting } from './daily.js';
import { buildUnit, animateFighter } from './military.js';
import { landingScore, clamp } from './sim.js';
import { audioInit, setSound, sfx } from './audio.js';
import * as Save from './save.js';
import * as Theme from './theme.js';
import { free } from './gpu.js';
import { tilt } from './tilt.js';
import { angle, full, initView, keepAwake, portrait, touch } from './view.js';

const $ = id => document.getElementById(id), nis = n => Math.round(n).toLocaleString() + ' ₪', KEY = Save.KEY;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fresh = () => ({ name: '', money: 0, cp: 0, xp: 0, owned: [0], plane: 0, livery: {}, liv: { }, fuel: {}, landings: 0, missions: 0, challenges: 0, mission: 0, modes: [], log: [], sound: true, gfx: 'auto', cam: 'chase', best: 0, ctl: 'tilt', sens: 'mid', inv: false, tz: [0, 0], mil: ['uh60', 'f16'], heli: 'uh60', jet: 'f16', seen: [], sorties: 0 });
const art = n => (window.__ART && window.__ART[n]) || `art/${n}.webp`;
const boot = Save.load(fresh); let S = boot.data, fullT = 0;
// הערכה לא ב-fresh בכוונה: save.js היה פוסל את כל השמירה בגלל צבע פגום. כאן ערך חסר או פגום פשוט הופך למקורית
S.theme = Theme.clean(S.theme); Theme.apply(S.theme); // לפני שהתפריט מוצג
const save = () => { if (!Save.store(S, fresh) && Date.now() - fullT > 6e4) { fullT = Date.now(); toast('אין מקום לשמור בדפדפן. השמירה הקודמת לא נמחקה'); } };
const plane = () => PLANES[S.plane], fuel = () => S.fuel[S.plane] ?? 100, liv = id => S.livery[id] || 'factory';

/* --- מנוע הציור --- */
const canvas = $('gl'); let R = null, cur = null, show = null, last = 0, pr = 1, slow = 0, screen = '';
const mobile = matchMedia('(pointer: coarse)').matches, quality = () => S.gfx === 'high' ? 1 : S.gfx === 'low' ? .45 : mobile ? .7 : 1, maxPR = () => Math.min(devicePixelRatio || 1, S.gfx === 'high' ? 2 : S.gfx === 'low' ? 1 : mobile ? 1.6 : 1.75);
function initGL() {
  try { R = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); } catch (e) { return false; }
  R.toneMapping = THREE.ACESFilmicToneMapping; R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap; setPR(maxPR()); return true;
}
function setPR(v) { pr = v; R.setPixelRatio(v); }
function loop(t) {
  requestAnimationFrame(loop); const raw = (t - last) / 1000; if (!cur && raw < .03) return; last = t; const dt = clamp(raw, .001, .05), o = cur || show; if (!o || window.__stop || turned) return; o.frame(dt); if (cur && t - runT > 2500) { runT = t; saveRun(); }
  if (S.gfx === 'auto' && cur && raw < .25) { slow += (raw > .030 ? 1 : raw < .019 ? -.6 : 0); slow = Math.max(-60, slow); if (slow > 40 && pr > .75) { setPR(Math.max(.75, pr - .2)); cur.resize(); slow = 0; } }
}
addEventListener('resize', () => { if (!R) return; (cur || show)?.resize(); if (screen === 'map') drawMap(); });

/* --- אולם תצוגה: המטוס שלך על המסלול, מאחורי התפריטים --- */
class Showroom {
  constructor() { this.world = new World(R, { a: byCode('TLV'), b: byCode('LCA'), D: 14000, lat: 700, turn: .1, tod: 'day', cruise: 500, seed: 3, quality: Math.min(.6, quality()), cloud: .7 }); this.cam = new THREE.PerspectiveCamera(34, 1, .5, 60000); this.a = -.75; this.world.prime(0, 900); this.set(); this.resize(); this.drag(); }
  set(id = S.plane, lv) {
    const mil = typeof id === 'string'; lv = lv || (mil ? '' : liv(id)); const k = id + lv; if (k === this.k) return; this.k = k; if (this.m) { this.world.scene.remove(this.m); (this.old = this.old || []).push(this.m); } this.mil = mil; this.m = mil ? buildUnit(unit(id)) : buildPlane(id, lv); this.L = mil ? this.m.userData.L : planeSpec(id).L; this.jet = mil && unit(id).kind === 'jet';
    this.world.scene.add(this.m); this.m.position.set(0, 14 + this.m.userData.gearH, 900); this.world.shadowSize(this.L * 1.1);
  }
  resize() { const w = innerWidth, h = innerHeight, c = this.cam, land = w > h; c.aspect = w / h; c.fov = land ? 34 : 50; const up = screen === 'hangar' ? .16 : screen === 'menu' ? .125 : .1; c.setViewOffset(w, h, land ? w * .17 : 0, land ? 0 : h * up, w, h); c.updateProjectionMatrix(); R.setSize(w, h, false); if (this.world.uH) this.world.uH.value = h * pr; }
  drag() { let x = null; const c = $('ui'); c.onpointerdown = e => { if (e.target.closest('button,select,input,.sheet,.list,.cards,.scroll,nav')) return; x = e.clientX; }; c.onpointermove = e => { if (x !== null) { this.a -= (e.clientX - x) * .008; x = e.clientX; this.hold = 1.5; } }; c.onpointerup = c.onpointercancel = () => { x = null; }; }
  frame(dt) {
    this.hold = Math.max(0, (this.hold || 0) - dt); if (!this.hold) this.a += dt * .12; const L = this.L, H = this.m.position.y, d = (L * 1.5 + 2) * (innerWidth > innerHeight ? 1.25 : clamp(.95 * innerHeight / innerWidth / 1.15, 1, 1.75)); this.cam.position.set(Math.sin(this.a) * d, H + L * .09, 900 - Math.cos(this.a) * d); this.cam.lookAt(0, H + L * .07, 900);
    if (!this.mil) animatePlane(this.m, { engines: Array(4).fill({ n: 0 }), flapPos: 0, gearPos: 1, battery: false, lights: false, ground: true, V: 0, running: 0 }, dt, false); else if (this.jet) animateFighter(this.m, { thr: .1, burner: false, gear: 1, ground: true, V: 0 }, dt); else this.m.userData.rotor.rotation.y += dt * .6;
    this.world.update(this.m.position, this.cam.position, dt, { x: 3, z: 1 }); R.render(this.world.scene, this.cam);
    if (this.old) { free(this.old); this.old = null; } // אחרי הציור, כדי שהמטוס החדש ישתמש באותם שיידרים
  }
  dispose() { free(this.old, true); this.world.dispose(); }
}
const openShow = () => { if (!show) show = new Showroom(); else show.set(); }, closeShow = () => { if (show) { show.dispose(); show = null; } };

/* --- ניווט בין מסכים --- */
const SUBS = { hangar: 'האנגר', map: 'בחירת מסלול', log: 'יומן טיסות', modes: 'משימות', prize: 'פרסים', cmd: 'הפיקוד' }, HUDS = ['flight', 'rescue', 'combat'];
function go(id) {
  screen = id; document.querySelectorAll('#ui>.screen,.hud').forEach(e => { e.hidden = e.id !== 's-' + id; }); document.body.dataset.s = id; $('ui').hidden = HUDS.includes(id); const hd = SUBS[id], menu = id === 'menu'; $('head').hidden = !hd && !menu; $('back').hidden = id !== 'map' && id !== 'cmd'; $('me').hidden = !menu; $('b-set').hidden = !menu; $('head-h').hidden = menu; $('head-h').textContent = hd || ''; $('nav').hidden = !['menu', 'hangar', 'modes', 'prize', 'log'].includes(id); document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('act', b.dataset.g === id));
  ensure(S, k => { const m = MODES.find(x => x.k === k); return m && isOpen(m); }); const wn = waiting(S); for (const e of document.querySelectorAll('.dot')) { e.hidden = !wn; e.textContent = wn; }
  const short = n => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : Math.round(n).toLocaleString(); $('head-t').textContent = S.name; $('h-money').textContent = short(S.money); $('h-cp').textContent = short(S.cp); if (show) show.resize(); ({ menu: rMenu, hangar: rHangar, map: rMap, log: rLog, modes: rModes, prize: rPrize, cmd: () => Cmd.render() }[id] || (() => {}))();
}
function toast(t) { const e = $('toast'); e.textContent = t; e.hidden = false; clearTimeout(e.t); e.t = setTimeout(() => { e.hidden = true; }, 2600); }
const rank = () => { let i = 0; RANKS.forEach((r, k) => { if (S.xp >= r[0]) i = k; }); return i; };
/* --- פיקוד צבא אווירי --- */
function cmdBox(h, own) { $('modal-card').innerHTML = own ? h : h + '<button class="btn" id="q1">הבנתי</button>'; $('modal').hidden = false; if (!own) $('q1').onclick = () => { $('modal').hidden = true; }; }
Cmd.bindCmd({ get S() { return S; }, save, art, sfx, toast: t => toast(t), box: cmdBox, close: () => { $('modal').hidden = true; }, go: () => { if (!HUDS.includes(screen)) go(screen); }, start: o => startBattle(null, o) });
function investBox(m) { $('modal-card').innerHTML = `<div class="mart cmd"></div><h2>${m.t}</h2><p>${m.d}</p><p>מקבלים צבא התחלתי: 2 מטוסי קרב, מסוק, מטוס תובלה, 3 טילים ו-8 טייסים.</p><p class="gold big">השקעה: ${nis(m.invest)}</p><button class="btn go" id="q1" ${S.money < m.invest ? 'disabled' : ''}>${S.money < m.invest ? `חסרים ${nis(m.invest - S.money)}` : 'משקיעים ופותחים'}</button><button class="btn sec" id="q2">אחר כך</button>`; $('modal').hidden = false; $('q1').onclick = () => { S.money -= m.invest; Cmd.openCmd(S); S.modes.push('command'); save(); sfx.good(); $('modal').hidden = true; cmdOpen(); }; $('q2').onclick = () => { $('modal').hidden = true; }; }
function cmdOpen() { if (!S.cmdSeen) { S.cmdSeen = 1; save(); go('cmd'); cmdBox('<div class="mart cmd"></div><h2>ברוך הבא, מפקד</h2><ul><li><b>מפה:</b> לוחצים על נקודה אדומה, רואים את כוח האויב ומתכננים תקיפה.</li><li><b>צבא:</b> קונים ומשדרגים כלים, ומשלמים לטייסים בזמן.</li><li><b>שעון:</b> כשהטיימר של נקודה נגמר, היא תוקפת אותך. השעונים עוצרים כשהמשחק סגור.</li></ul>'); return; } go('cmd'); if (S.cmd.ev && !S.cmd.ev.hold) Cmd.alertBox(); }
function startBattle(j, o) {
  o = j ? j.o : { ...o, u: S.jet, tod: ['day', 'day', 'sunset'][Math.floor(Math.random() * 3)], seed: 1 + Math.floor(Math.random() * 9999) }; audioInit(); setSound(S.sound); tilt.set(S); tilt.start(toast); busy('הטייסת מתכוננת להמראה...', () => {
    if (cur) { cur.dispose(); cur = null; } closeShow(); setPR(maxPR()); slow = 0; go('combat'); let over = false; run = { k: 'battle', o }; cur = new Battle(R, { b: o.b, unit: unit(o.u), tod: o.tod, seed: o.seed, quality: quality(), onKill: k => report(track(S, 'kill', k)), onEnd: (k, r) => { over = true; run = null; clearRun(); return Cmd.onEnd(o, k, r); } }, () => { leave('cmd'); }); if (j) resumed(j.d); saveRun(); syncWake();
  });
}
let lastTick = performance.now(), sv = 0; setInterval(() => {
  const n = performance.now(), dt = Math.min(2, (n - lastTick) / 1000); lastTick = n; syncWake(); if (!S.cmd || document.hidden || window.__stop || turned || !$('load').hidden) return; const calm = !cur && $('modal').hidden, r = Cmd.tick(dt, calm); if (screen === 'cmd') Cmd.live(); if (r.alert) { sfx.alarm(); Cmd.alertBox(); } if (++sv % 10 === 0) save();
}, 1000);

/* --- מצבי משחק --- */
const MODES = [
  { k: 'command', art: 'k-command', t: 'פיקוד צבא אווירי', d: 'בנה צבא, כבוש את נקודות האויב בכל העולם והקם בהן בסיסים', invest: Cmd.CMD.invest, need: Cmd.CMD.cp, prize: () => S.cmd ? `${Cmd.control()}% מהעולם` : 'מוכן להשקעה', run: () => cmdOpen() },
  { k: 'fighter', art: 'k-jet', t: 'מטוס קרב', d: '5 שלבים, מטוסי אויב, ובסוף הבוס', need: FIGHTER_CP, prize: () => { const l = Math.min(S.clvl || 1, STAGES.length), p = stagePay(l); return `שלב ${l} · ${nis(p.money)}`; }, run: () => startCombat() },
  { k: 'rescue', art: 'k-rescue', t: 'טיסת חילוץ', d: 'במסוק אל בסיס האויב, חילוץ והשמדה', need: RESCUE_CP, prize: () => `${nis(RC.money)} + ${RC.cp} CP`, run: () => startRescue() },
  { k: 'emergency', art: 'k-emergency', t: 'אימון חירום', d: 'תקלה מובטחת באוויר. טפל בה ונחת בבטחה', cost: 15, prize: () => 'בונוס 30%', run: () => { M.mode = 'emergency'; go('map'); } },
  { k: 'supply', art: 'k-supply', t: 'משימת אספקה', d: 'שתי נקודות ניווט ונחיתה בשדה היעד', cost: 30, prize: () => 'בונוס 25%', run: () => { M.mode = 'supply'; go('map'); } }
];
const isOpen = m => m.k === 'command' ? !!S.cmd : S.modes.includes(m.k) || (m.need && S.cp >= m.need);
function modeCard(m, wide) {
  if (m.invest && !S.cmd && S.cp >= m.need) return `<button class="mc" data-m="${m.k}" style="background-image:url(${art(m.art)})"><span class="new">אפשר לפתוח!</span><div><b>${m.t}</b>${wide ? `<small>${m.d}</small><span class="ac">השקעה: ${nis(m.invest)}</span>` : `<small>השקעה: ${nis(m.invest)}</small>`}</div></button>`;
  const o = isOpen(m), goal = m.need || m.cost, can = !o && m.cost && S.cp >= m.cost; return `<button class="mc ${o ? '' : 'off'}" data-m="${m.k}" style="background-image:url(${art(m.art)})">${o ? S.seen.includes(m.k) ? '' : '<span class="new">חדש!</span>' : '<div class="lk"><svg><use href="#i-lock"/></svg></div>'}<div><b>${m.t}</b>${wide ? `<small>${m.d}</small>` : ''}${o ? wide ? `<span class="ac">צא למשימה · ${m.prize()}</span>` : `<small>${m.prize()}</small>` : `${can ? wide ? '' : `<small>אפשר לפתוח! ${goal} CP</small>` : `<small>${S.cp.toLocaleString()} / ${goal.toLocaleString()} CP</small><div class="bar"><i style="width:${Math.min(100, S.cp / goal * 100)}%"></i></div>`}${wide ? `<span class="ac ${can ? '' : 'no'}">${can ? `פתח ב-${m.cost} CP` : m.need ? 'נפתח לבד כשמגיעים' : `עולה ${m.cost} CP`}</span>` : ''}`}</div></button>`;
}
function tapMode(k) {
  const m = MODES.find(x => x.k === k); audioInit(); setSound(S.sound); sfx.click(); if (isOpen(m)) { if (!S.seen.includes(k)) S.seen.push(k); if (!S.modes.includes(k)) S.modes.push(k); save(); return m.run(); }
  if (m.invest && S.cp >= m.need) return investBox(m);
  if (m.cost && S.cp >= m.cost) { S.cp -= m.cost; S.modes.push(k); save(); sfx.good(); toast(`${m.t} נפתח!`); return go(screen); } toast(`עוד ${((m.need || m.cost) - S.cp).toLocaleString()} CP ו${m.t} נפתח. כל טיסה נותנת לפחות 10`);
}
const wireModes = el => el.querySelectorAll('.mc').forEach(b => { b.onclick = () => tapMode(b.dataset.m); });
function rMenu() {
  if (show) show.set(); $('m-plane').textContent = plane().name; const i = rank(), n = RANKS[i + 1]; $('m-lvl').textContent = i + 1; $('m-next').textContent = RANKS[i][1]; $('m-xp').style.width = (n ? (S.xp - RANKS[i][0]) / (n[0] - RANKS[i][0]) * 100 : 100) + '%';
  $('m-cards').innerHTML = MODES.map(m => modeCard(m)).join(''); wireModes($('m-cards'));
  const nw = MODES.find(m => m.need && !m.invest && isOpen(m) && !S.modes.includes(m.k)); if (nw && $('modal').hidden) { S.modes.push(nw.k); save(); $('modal-card').innerHTML = `<div class="mart" style="background-image:url(${art(nw.art)})"></div><h2>נפתח מצב חדש!</h2><p><b>${nw.t}</b><br>${nw.d}</p><button class="btn go" id="q1">יוצאים למשימה</button><button class="btn sec" id="q2">אחר כך</button>`; $('modal').hidden = false; sfx.good(); $('q1').onclick = () => { $('modal').hidden = true; tapMode(nw.k); }; $('q2').onclick = () => { $('modal').hidden = true; }; }
}
/* --- שחזור שמירה --- */
const copyRows = l => l.slice(0, 4).map((c, i) => `<div class="set"><span>${esc(c.data.name)}<br><small>${nis(c.data.money)} · ${c.data.landings} נחיתות · ${c.at ? new Date(c.at).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' }) : 'גיבוי אחרון'}</small></span><button class="btn sec" data-r="${i}">שחזר</button></div>`).join('');
const wireCopies = l => $('modal-card').querySelectorAll('[data-r]').forEach(b => { b.onclick = () => { if (Save.restore(l[+b.dataset.r].k, fresh)) location.reload(); else toast('השחזור לא הצליח. שום שמירה לא נמחקה'); }; });
function brokenBox() {
  const l = Save.copies(fresh); $('modal-card').innerHTML = `<h2 class="red" data-keep>השמירה נפגמה</h2><p>${l.length ? 'יש גיבוי תקין. אפשר להמשיך ממנו.' : 'לא נמצא גיבוי תקין.'} שמרנו בצד גם את העותק הפגום.</p>${copyRows(l)}<button class="btn sec" id="q1">להתחיל מחדש</button>`; $('modal').hidden = false; wireCopies(l);
  $('q1').onclick = () => { if (Save.archive()) $('modal').hidden = true; else toast('אין מקום לשמור את הגיבוי בצד. לא נמחק כלום'); };
}
function restoreBox() {
  const l = Save.copies(fresh); $('modal-card').innerHTML = `<h2>שחזור שמירה</h2><p>${l.length ? 'השמירה הנוכחית תישמר בצד, ואפשר יהיה לחזור אליה.' : 'עוד אין גיבוי.'}</p>${copyRows(l)}<button class="btn" id="q1" data-back>חזרה</button>`; wireCopies(l); $('q1').onclick = settings;
}
function settings() {
  const G = { auto: 'אוטומטית', high: 'גבוהה', low: 'חסכונית' }; tilt.set(S); const tiltOn = tilt.on; $('modal-card').innerHTML = `<h2>הגדרות</h2><div class="set">צליל<button class="btn sec" id="snd">${S.sound ? 'פועל' : 'כבוי'}</button></div><div class="set">גרפיקה<button class="btn sec" id="gfx">${G[S.gfx]}</button></div>${touch ? `<div class="set">שליטה במטוס<button class="btn sec" id="ctl">${tiltOn ? 'הטיה' : 'הגה'}</button></div>${tiltOn ? `<div class="set">רגישות ההטיה<button class="btn sec" id="sens">${{ low: 'נמוכה', high: 'גבוהה' }[S.sens] || 'רגילה'}</button></div><div class="set">הטיה קדימה<button class="btn sec" id="inv">${S.inv ? 'אף למעלה' : 'אף למטה'}</button></div><div class="set">המטוס ישר כשהטלפון<button class="btn sec" id="tz" ${tilt.moved ? '' : 'disabled'}>${tilt.moved ? 'חזרה לזקוף' : 'זקוף'}</button></div>` : ''}` : ''}<div class="set">שם הטייס<button class="btn sec" id="b-name">החלף</button></div><div class="set">שמירה<button class="btn sec" id="b-rest">שחזור</button></div><form class="set" id="code-f"><label for="code">קוד</label><input id="code" inputmode="numeric" autocomplete="off" maxlength="8" placeholder="הקלד קוד"></form><p class="hint">${S.landings} נחיתות · ${S.missions} משימות · ${S.sorties} גיחות קרב · שיא נחיתה ${S.best}</p><button class="btn" id="q1" data-back>סגור</button>`; $('modal').hidden = false;
  $('q1').onclick = () => { $('modal').hidden = true; go(screen); }; $('snd').onclick = () => { S.sound = !S.sound; setSound(S.sound); save(); settings(); }; $('gfx').onclick = () => { S.gfx = { auto: 'high', high: 'low', low: 'auto' }[S.gfx]; save(); setPR(Math.min(1.5, maxPR())); show?.resize(); settings(); }; if (touch) { $('ctl').onclick = () => { tilt.retry(); S.ctl = tiltOn ? 'stick' : 'tilt'; save(); settings(); }; if (tiltOn) { $('sens').onclick = () => { S.sens = { low: 'mid', mid: 'high', high: 'low' }[S.sens] || 'mid'; save(); settings(); }; $('inv').onclick = () => { S.inv = !S.inv; save(); settings(); }; $('tz').onclick = () => { S.tz = [0, 0]; save(); settings(); }; } }
  $('b-rest').onclick = restoreBox; $('b-name').onclick = () => { $('modal').hidden = true; $('name').value = S.name; go('name'); };
  // קוד בדיקה למפתח המשחק: פותח את כל המצבים ונותן כסף
  $('code-f').onsubmit = e => { e.preventDefault(); if ($('code').value.trim() !== '6767') { $('code').value = ''; return toast('הקוד לא נכון'); } S.cp = Math.max(S.cp, Cmd.CMD.cp); S.money = Math.max(S.money, 700000); for (const m of MODES) if (!m.invest && !S.modes.includes(m.k)) S.modes.push(m.k); S.clvl = STAGES.length; save(); sfx.good(); $('modal').hidden = true; go('menu'); toast('כל המצבים פתוחים!'); };
}

/* --- חלון הצבעים. עד "שמור" הבחירה רק מוצגת: S.theme לא משתנה, ולכן ביטול, חזור ורענון מחזירים את השמורה --- */
function paintTheme(t) { Theme.apply(t); $('cm-c').done = 0; if (screen === 'map') drawMap(); if (screen === 'cmd') Cmd.render(); } // מפת הפיקוד מצוירת פעם אחת ונשמרת, לכן מסמנים שצריך לצייר שוב
function colorsBox() {
  const shut = t => { paintTheme(t); $('modal').hidden = true; $('modal').classList.remove('colorwin'); }; $('modal').classList.add('colorwin'); $('modal').hidden = false;
  Theme.openBox($('modal-card'), { saved: S.theme, paint: paintTheme, cancel: () => shut(S.theme), save: t => {
    S.theme = t; shut(t); save(); let ok = false; try { ok = JSON.parse(localStorage.getItem(KEY)).theme.id === t.id; } catch (e) {} toast(ok ? 'הצבעים נשמרו' : 'אי אפשר לשמור בדפדפן הזה. הצבעים יישארו עד סגירת המשחק');
  } });
}

/* --- האנגר --- */
let hv = 0, ht = 'civ';
const sbar = (n, v, p) => `<div><span>${n}<b>${v}</b></span><div class="bar"><i style="width:${Math.max(6, Math.min(100, p))}%"></i></div></div>`;
function rHangar() {
  document.querySelectorAll('#hg-tabs button').forEach(b => { b.classList.toggle('act', b.dataset.t === ht); b.onclick = () => { sfx.click(); ht = b.dataset.t; hv = ht === 'civ' ? S.plane : S[ht]; rHangar(); }; }); $('s-hangar').classList.toggle('mil', ht !== 'civ'); const b = $('hg-buy');
  if (ht !== 'civ') { // כלי טיס צבאיים
    const u = unit(hv), own = S.mil.includes(hv), sel = S[ht] === hv, mode = MODES.find(m => m.k === (ht === 'jet' ? 'fighter' : 'rescue')); if (show) show.set(hv); $('hg-n').textContent = u.name; $('hg-r').textContent = u.real; $('hg-d').textContent = u.desc; $('hg-liv').hidden = true; $('hg-fuel').hidden = true; $('hg-buy').parentElement.style.gridTemplateColumns = '1fr';
    $('hg-s').innerHTML = sbar('מהירות', u.kmh.toLocaleString() + ' קמ״ש', ht === 'jet' ? u.kmh / 16 : u.kmh / 3.7) + sbar('טילי מתקפה', u.atk, u.atk / (ht === 'jet' ? 18 : 8) * 100) + sbar('טילי יירוט', u.int, u.int / 22 * 100) + sbar('שריון', u.hp + (u.hp > 1 ? ' פגיעות' : ' פגיעה'), u.hp / 4 * 100);
    b.disabled = sel || !own && S.money < u.price; b.textContent = sel ? 'הכלי הנבחר' : own ? 'בחר למשימה' : S.money < u.price ? `חסרים ${nis(u.price - S.money)}` : `קנה ב-${nis(u.price)}`; b.onclick = () => { if (!own) { S.money -= u.price; S.mil.push(u.id); sfx.good(); toast(`${u.name} הצטרף להאנגר!`); } else sfx.click(); S[ht] = u.id; save(); go('hangar'); }; void mode;
    $('hg-list').innerHTML = MIL.filter(q => q.kind === ht).map(q => `<button class="un ${q.id === hv ? 'act' : ''} ${S.mil.includes(q.id) ? 'own' : ''}" data-i="${q.id}"><img src="${art(q.id)}" alt=""><span>${q.name}</span><small>${S[ht] === q.id ? 'נבחר' : S.mil.includes(q.id) ? 'שלך' : nis(q.price)}</small></button>`).join(''); $('hg-list').querySelectorAll('button').forEach(e => { e.onclick = () => { hv = e.dataset.i; rHangar(); }; }); return;
  }
  const p = PLANES[hv], own = S.owned.includes(hv), sel = S.plane === hv, fu = Math.round(S.fuel[hv] ?? 100); if (show) show.set(hv, liv(hv)); $('hg-n').textContent = p.name; $('hg-r').textContent = ''; $('hg-d').textContent = p.desc; $('hg-liv').hidden = false; $('hg-s').innerHTML = sbar('מהירות', p.max.toLocaleString() + ' קמ״ש', p.max / 10.5) + sbar('זריזות', ['', 'כבד', 'בינוני', 'זריז', 'זריז מאוד'][Math.ceil(p.rollRate / 11.3)] || 'זריז', p.rollRate / 45 * 100) + sbar('מנועים', p.eng + (p.jet ? ' סילון' : ' בוכנה'), p.eng * 25) + sbar('דלק', own ? fu + '%' : 'מלא', own ? fu : 100);
  b.disabled = sel || !own && S.money < p.price; b.textContent = sel ? 'המטוס הנבחר' : own ? 'בחר מטוס' : S.money < p.price ? `חסרים ${nis(p.price - S.money)}` : `קנה ב-${nis(p.price)}`;
  b.onclick = () => { if (!own) { S.money -= p.price; S.owned.push(hv); sfx.good(); toast(`${p.name} הצטרף להאנגר!`); } S.plane = hv; save(); go('hangar'); }; const nf = !own || fu >= 100; $('hg-fuel').hidden = nf; b.parentElement.style.gridTemplateColumns = nf ? '1fr' : ''; $('hg-fuel').onclick = () => { S.fuel[hv] = 100; save(); rHangar(); toast('המטוס מתודלק'); };
  $('hg-list').innerHTML = PLANES.map(q => `<button class="un ${q.id === hv ? 'act' : ''} ${S.owned.includes(q.id) ? 'own' : ''}" data-i="${q.id}"><img src="${art('p' + q.id)}" alt=""><span dir="ltr">${q.name}</span><small>${S.plane === q.id ? 'נבחר' : S.owned.includes(q.id) ? 'שלך' : nis(q.price)}</small></button>`).join(''); $('hg-list').querySelectorAll('button').forEach(e => { e.onclick = () => { hv = +e.dataset.i; rHangar(); }; });
  const has = S.liv[hv] || []; $('hg-liv').innerHTML = LIVERIES.map(l => { const c = l.base ? l : FACTORY[hv], o = !l.price || has.includes(l.id), on = liv(hv) === l.id; return `<button class="liv ${on ? 'act' : ''}" data-l="${l.id}"><i style="background:linear-gradient(135deg,${c.base} 45%,${c.a} 45% 72%,${c.b} 72%)"></i><b>${l.name}</b><span>${on ? 'פעילה' : o ? 'בחר' : nis(l.price)}</span></button>`; }).join('');
  $('hg-liv').querySelectorAll('button').forEach(e => { e.onclick = () => { const l = LIVERIES.find(x => x.id === e.dataset.l), o = !l.price || has.includes(l.id); if (!own) { show?.set(hv, l.id); return toast('תצוגה בלבד. קונים קודם את המטוס'); } if (!o) { if (S.money < l.price) { show?.set(hv, l.id); return toast(`תצוגה בלבד. חסרים ${nis(l.price - S.money)}`); } S.money -= l.price; S.liv[hv] = [...has, l.id]; sfx.good(); } S.livery[hv] = l.id; save(); go('hangar'); }; });
}

/* --- מפה --- */
const M = { from: null, to: null, reg: 'all', mission: false, chal: false, tod: 'auto', diff: 'normal', mode: null };
function proj(w, h) { const [, , a, b, c, d] = REGIONS.find(r => r[0] === M.reg), kx = Math.cos((c + d) / 2 * Math.PI / 180 * (M.reg === 'all' ? .4 : 1)), k = Math.min(w / ((b - a) * kx), h / (d - c)), cx = (a + b) / 2, cy = (c + d) / 2; return (lon, lat) => [w / 2 + (lon - cx) * kx * k, h / 2 - (lat - cy) * k]; }
function drawMap() {
  const st = getComputedStyle(document.documentElement), v = n => st.getPropertyValue('--m' + n).trim(); // צבעי המפה מהערכה, ראו style.css
  const c = $('map'), d = Math.min(2, devicePixelRatio || 1), b = c.getBoundingClientRect(); if (!b.width) return; c.width = b.width * d; c.height = b.height * d; const g = c.getContext('2d'); g.scale(d, d); const w = b.width, h = b.height, P = proj(w, h); g.fillStyle = v('sea'); g.fillRect(0, 0, w, h);
  g.strokeStyle = v('grid'); for (let a = -180; a <= 180; a += M.reg === 'all' ? 30 : 10) { const [x] = P(a, 0); g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } for (let a = -80; a <= 80; a += M.reg === 'all' ? 20 : 10) { const [, y] = P(0, a); g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  g.fillStyle = v('land'); g.strokeStyle = v('shore'); g.lineWidth = 1; g.beginPath(); for (const { p, a, b: B, c: C, e } of landPolys()) { const [x0, y0] = P(a, e), [x1, y1] = P(B, C); if (x1 < 0 || x0 > w || y1 < 0 || y0 > h || x1 - x0 < .8 && y1 - y0 < .8) continue; for (let i = 0; i < p.length; i += 2) { const [x, y] = P(p[i], p[i + 1]); i ? g.lineTo(x, y) : g.moveTo(x, y); } g.closePath(); } g.fill(); g.stroke();
  if (M.from && M.to) { g.strokeStyle = v('red'); g.lineWidth = 3.5; g.setLineDash([9, 6]); g.beginPath(); const vec = a => { const t = a.lat * Math.PI / 180, o = a.lon * Math.PI / 180; return [Math.cos(t) * Math.cos(o), Math.cos(t) * Math.sin(o), Math.sin(t)]; }, A = vec(M.from), B = vec(M.to), O = Math.acos(clamp(A[0] * B[0] + A[1] * B[1] + A[2] * B[2], -1, 1)); let px = null; for (let i = 0; i <= 60; i++) { const f = i / 60, k = Math.sin((1 - f) * O) / Math.sin(O), l = Math.sin(f * O) / Math.sin(O), x = A.map((q, n) => q * k + B[n] * l), [X, Y] = P(Math.atan2(x[1], x[0]) * 57.29578, Math.asin(clamp(x[2], -1, 1)) * 57.29578); px !== null && Math.abs(X - px) < w * .5 ? g.lineTo(X, Y) : g.moveTo(X, Y); px = X; } g.stroke(); g.setLineDash([]); }
  M.pts = AIRPORTS.map(a => { const [x, y] = P(a.lon, a.lat); return { a, x, y }; }); const used = []; g.font = '800 12px Rubik, Arial'; g.textAlign = 'center';
  const pr1 = a => a === M.from || a === M.to ? 0 : ['TLV', 'JFK', 'LHR', 'HND', 'SYD', 'DXB', 'GIG', 'JNB', 'LAX', 'DEL', 'SIN'].includes(a.code) ? 1 : 2; [...M.pts].sort((a, b) => pr1(a.a) - pr1(b.a)).forEach(({ a, x, y }) => { if (x < 0 || y < 0 || x > w || y > h) return; const s = a === M.from || a === M.to; g.beginPath(); g.arc(x, y, s ? 8 : 4, 0, 7); g.fillStyle = a === M.from ? '#ffcb2e' : a === M.to ? '#ff5238' : v('dot'); g.fill(); g.strokeStyle = v('ink'); g.lineWidth = 2; g.stroke(); const lx = clamp(x, 16, w - 16), ly = y < 20 ? y + 17 : y - 9; if (!s && used.some(u => Math.abs(u[0] - lx) < 32 && Math.abs(u[1] - ly) < 14)) return; used.push([lx, ly]); g.strokeStyle = v('halo'); g.lineWidth = 4; g.strokeText(a.code, lx, ly); g.fillStyle = s ? v('redt') : v('ink'); g.fillText(a.code, lx, ly); });
}
const missionNow = () => { const [a, b, t] = MISSIONS[S.mission % MISSIONS.length]; return { a, b, t, n: S.mission + 1 }; };
function quote() { if (!M.from || !M.to) return null; const P = plan(M.from, M.to, plane()), base = (400 + P.norm * 4600) * (1 + S.plane * .35), mi = missionNow(), isM = M.mission && mi.a === M.from.code && mi.b === M.to.code; return { P, base, bonus: isM ? Math.max(250, base * .3) : 0, isM, chal: M.chal || M.mode === 'supply' ? base * .25 : 0, cp: Math.max(10, Math.round(P.km / 100)) }; }
function rMap() {
  const o = (v, t, s) => `<option value="${v}"${s ? ' selected' : ''}>${t}</option>`, list = s => o('', 'בחר שדה תעופה', !s) + REGIONS.slice(1).map(([r, n]) => `<optgroup label="${n}">${AIRPORTS.filter(a => a.reg === r).map(a => o(a.code, `${a.code} · ${a.name}`, s === a)).join('')}</optgroup>`).join('');
  $('mp-reg').innerHTML = REGIONS.map(r => o(r[0], r[1], r[0] === M.reg)).join(''); $('mp-from').innerHTML = list(M.from); $('mp-to').innerHTML = list(M.to); $('mp-tod').value = M.tod; $('mp-diff').value = M.diff; $('mp-chal').checked = M.chal; $('mp-chal').disabled = !!M.mode; $('mp-mode').hidden = !M.mode; $('mp-mode').textContent = M.mode ? { emergency: 'אימון חירום: תקלה מובטחת באוויר', supply: 'משימת אספקה: שתי נקודות ניווט ונחיתה' }[M.mode] : '';
  const m = missionNow(); $('mp-mi').textContent = `משימה ${m.n}: ${m.t}`; $('mp-mid').textContent = `${byCode(m.a).name} אל ${byCode(m.b).name} · בונוס 30% לפחות`; const q = quote(), need = q ? q.P.fuel : 0, low = fuel() < need + 3;
  $('mp-info').innerHTML = q ? `<div><span>מרחק</span><b>${Math.round(q.P.km).toLocaleString()} ק״מ</b></div><div><span>זמן טיסה</span><b>כ-${Math.max(3, Math.round(q.P.sec / 60))} דק׳</b></div><div><span>שכר</span><b>${nis(q.base + q.bonus + q.chal)}</b></div><div><span>דלק</span><b class="${low ? 'red' : ''}">${Math.round(fuel())}% · צריך ${Math.round(need)}%</b></div>` : '<p>בחר שדה המראה ושדה נחיתה על המפה או ברשימות</p>';
  tilt.set(S); $('mp-hold').innerHTML = tilt.hold; $('mp-fuel').hidden = fuel() >= 100; $('mp-go').disabled = !q || low; $('mp-go').textContent = q && low ? 'צריך לתדלק' : 'התחל טיסה'; requestAnimationFrame(drawMap);
}
function pick(a) { M.mission = false; if (!M.from || M.to) { M.from = a; M.to = null; } else if (a !== M.from) M.to = a; rMap(); }

/* --- פרסים --- */
const pays = p => [p.m ? `<span><svg><use href="#i-coin"/></svg>${p.m.toLocaleString()}</span>` : '', p.c ? `<span><svg><use href="#i-star"/></svg>${p.c}</span>` : ''].join('');
function give(p, t) { S.money += p.m || 0; S.cp += p.c || 0; save(); audioInit(); setSound(S.sound); sfx.good(); toast(t); }
const report = l => { save(); l.forEach((t, i) => setTimeout(() => toast(`${t} ✓ הפרס מחכה לך`), 500 + i * 2700)); };
const giftTiles = () => { const k = giftIndex(S), rd = giftReady(S); return `<div class="gifts">${GIFTS.map((g, i) => `<div class="${i < k || i === k && !rd ? 'got' : i === k ? 'now' : ''}"><small>יום ${i + 1}</small>${pays(g)}</div>`).join('')}</div>`; };
function claimGift() { const g = takeGift(S); if (!g) return; give(g, `קיבלת ${[g.m && nis(g.m), g.c && g.c + ' CP'].filter(Boolean).join(' + ')}!`); go(screen); }
function giftBox() { if (!giftReady(S) || !$('modal').hidden) return; $('modal-card').innerHTML = `<h2>המתנה היומית שלך!</h2><p>נכנסים כל יום, והמתנה גדלה.</p>${giftTiles()}<button class="btn go" id="q1">קח את המתנה</button>`; $('modal').hidden = false; $('q1').onclick = () => { $('modal').hidden = true; claimGift(); }; }
function rPrize() {
  const row = (t, v, n, p, got, a) => { const ok = v >= n; return `<div class="pz ${got ? 'got' : ok ? 'ok' : ''}"><div><b>${t}</b><div class="bar"><i style="width:${Math.min(100, v / n * 100)}%"></i></div><small>${got ? 'הפרס נאסף' : `${Math.min(n, Math.round(v)).toLocaleString()} / ${n.toLocaleString()}`}</small></div><button class="btn ${ok && !got ? 'go' : 'sec'}" ${a} ${ok && !got ? '' : 'disabled'}>${got ? '✓' : pays(p)}</button></div>`; };
  const A = ACH.map(a => ({ a, v: a.f(S.st), got: S.ach.includes(a.id) })).sort((x, y) => (x.got - y.got) || ((y.v >= y.a.n) - (x.v >= x.a.n)) || y.v / y.a.n - x.v / x.a.n);
  $('prize').innerHTML = `<div class="sheet"><h3>מתנה יומית</h3>${giftTiles()}<button class="btn ${giftReady(S) ? 'go' : ''}" id="pz-g" ${giftReady(S) ? '' : 'disabled'}>${giftReady(S) ? 'קח את המתנה' : 'המתנה הבאה מחר'}</button></div><h3 class="sh">אתגרי היום</h3>${S.dl.ids.map((id, i) => { const q = chal(id); return row(q.t, S.dl.p[i], q.n, q.pay, S.dl.got[i], `data-d="${i}"`); }).join('')}<h3 class="sh">הישגים · ${S.ach.length}/${ACH.length}</h3>${A.map(({ a, v, got }) => row(a.t, v, a.n, a.pay, got, `data-a="${a.id}"`)).join('')}`;
  $('pz-g').onclick = claimGift; $('prize').querySelectorAll('[data-d]').forEach(b => { b.onclick = () => { const i = +b.dataset.d, q = chal(S.dl.ids[i]); if (S.dl.got[i] || S.dl.p[i] < q.n) return; S.dl.got[i] = true; give(q.pay, 'הפרס שלך!'); go('prize'); }; }); $('prize').querySelectorAll('[data-a]').forEach(b => { b.onclick = () => { const a = ACH.find(x => x.id === b.dataset.a); if (S.ach.includes(a.id) || a.f(S.st) < a.n) return; S.ach.push(a.id); give(a.pay, `הישג: ${a.t}`); go('prize'); }; });
}

/* --- יומן ומצבים --- */
function rLog() { $('log').innerHTML = S.log.length ? S.log.map(l => `<div class="row"><div><b>${esc(l.f)} ← ${esc(l.t)}</b><span>${esc(l.p)} · ${esc(l.d)}</span></div><div class="${l.ok ? 'mint' : 'red'}"><b>${l.ok ? 'ציון ' + l.s : esc(l.w)}</b><span>${l.m ? '+' + nis(l.m) : ''}</span></div></div>`).join('') : '<p class="empty">עוד אין טיסות ביומן. הטיסה הראשונה שלך תופיע כאן.</p>'; }
function rModes() { $('modes').innerHTML = `<p class="hint">כל נחיתה נותנת לפחות 10 CP, וטיסות ארוכות מאוד נותנות יותר.</p><div class="wide" style="display:grid;gap:12px">${MODES.map(m => modeCard(m, true)).join('')}</div>`; wireModes($('modes')); }

/* --- טיסה --- */
const busy = (t, f) => { $('load-t').innerHTML = t + (t.startsWith('חוזרים') ? '' : tilt.hold); $('load').hidden = false; requestAnimationFrame(() => setTimeout(() => { try { f(); } finally { $('load').hidden = true; if (turned && cur && run) pauseBox('המשחק בהשהיה'); } }, 60)); };
let lastCfg = null, q0 = null;

/* --- שמירה באמצע משחק. הטלפון סוגר את הדף ברקע, אז שומרים כל הזמן וממשיכים מאותה נקודה --- */
const RUN = KEY + '_run'; let run = null, runT = 0;
function saveRun() {
  if (!cur || !run) return; try { const d = cur.snapshot(); if (d) localStorage.setItem(RUN, JSON.stringify({ ...run, at: Date.now(), d })); else clearRun(); } catch (e) {}
}
function clearRun() { try { localStorage.removeItem(RUN); } catch (e) {} }
function loadRun() { try { const j = JSON.parse(localStorage.getItem(RUN)); return j && j.d && Date.now() - j.at < 7 * 864e5 ? j : null; } catch (e) { return null; } }
function pauseBox(t) {
  if (!cur || !$('modal').hidden) return; window.__stop = true; setSound(false); syncWake(); $('modal-card').innerHTML = `<h2>${t}</h2><p>המשחק מחכה לך בדיוק מאותה נקודה.</p>${tilt.hold}<button class="btn go" id="q1"><svg><use href="#i-play"/></svg>ממשיכים</button><button class="btn sec" id="q2">יציאה לתפריט</button>`; $('modal').hidden = false;
  $('q1').onclick = () => { $('modal').hidden = true; window.__stop = false; last = performance.now(); audioInit(); setSound(S.sound); tilt.gentle(); syncWake(); }; $('q2').onclick = () => { window.__stop = false; leave(); };
}
function resumed(d) { cur.restore(d); cur.frame(.001); pauseBox('חזרת לטיסה!'); }
function resumeRun(j) {
  if (j.k === 'flight') { const c = { ...j.cfg, from: byCode(j.cfg.from), to: byCode(j.cfg.to), plane: PLANES[j.cfg.plane], quality: quality() }; q0 = j.q0; startFlight(c, j.d); }
  else ({ rescue: startRescue, combat: startCombat, battle: startBattle })[j.k](j);
}
function askResume() {
  const j = loadRun(); if (!j) return clearRun(); const n = { flight: 'טיסה', rescue: 'טיסת חילוץ', combat: 'משימת מטוס קרב', battle: 'קרב של הטייסת' }[j.k], w = j.k === 'flight' ? `${byCode(j.cfg.from).name} אל ${byCode(j.cfg.to).name}` : j.k === 'battle' ? (j.o.b.mode === 'attack' ? 'תקיפת ' + j.o.b.zone : 'הגנה על ' + j.o.b.base) : j.k === 'combat' ? `שלב ${j.d.lvl || 1} · ${j.d.s.kills} מתוך 10 מטרות הושמדו` : 'השבויים מחכים לך';
  $('modal-card').innerHTML = `<div class="mart" style="background-image:url(${art({ flight: 'k-flight', rescue: 'k-rescue', combat: 'k-jet', battle: 'k-command' }[j.k])})"></div><h2 data-keep>יש לך ${n} באמצע</h2><p>${w}</p><button class="btn go" id="q1"><svg><use href="#i-play"/></svg>ממשיכים מאותה נקודה</button><button class="btn sec" id="q2">לוותר עליה</button>`; $('modal').hidden = false;
  $('q1').onclick = () => { $('modal').hidden = true; resumeRun(j); }; $('q2').onclick = () => { $('modal').hidden = true; clearRun(); if (j.k === 'battle' && S.cmd) Cmd.abandon(j.o, j.d); go('menu'); giftBox(); };
}
// טיסה שרצה עכשיו באמת, לא בהשהיה ולא במסך סיכום. רק אז המסך נשאר דולק
const syncWake = () => keepAwake(!!(cur && run && !cur.paused && !document.hidden && !window.__stop && !turned));
/* --- סיבוב המסך. לאורך: הכול עצור מאחורי "סובב את הטלפון". היפוך לצד השני באמצע טיסה: השהיה, ו"ממשיכים" מחזיר את השליטה בהדרגה --- */
let turned = false, side = angle();
function onTurn() {
  const t = portrait(), a = angle(), flip = a !== side; side = a; if (t !== turned) { turned = t; $('turn').hidden = !t; last = performance.now(); }
  if ((t || flip) && cur && run) pauseBox(t ? 'המשחק בהשהיה' : 'הטלפון התהפך'); syncWake();
}

function startFlight(cfg, snap) {
  audioInit(); setSound(S.sound); tilt.set(S); tilt.start(toast); busy('מכינים את המטוס...', () => {
    if (cur) { cur.dispose(); cur = null; } closeShow(); if (!cfg) {
      q0 = quote(); const hard = M.diff === 'hard', chal = M.chal || M.mode === 'supply', d = Math.random() * 6.28, ws = M.chal ? 4.5 : hard ? 5 : Math.random() * 2.5, wind = M.chal ? { x: (Math.random() < .5 ? -1 : 1) * ws, z: 0 } : { x: Math.cos(d) * ws, z: Math.sin(d) * ws }, tod = pickTod(M.tod);
      cfg = { from: M.from, to: M.to, plane: plane(), livery: liv(S.plane), plan: q0.P, turn: (Math.random() - .5) * .5, lat: (Math.random() - .5) * q0.P.D * .12, tod, seed: 1 + Math.floor(Math.random() * 9999), quality: quality(), wind, turb: M.chal ? .3 : hard ? .4 : .05, hard, faults: M.mode === 'emergency' ? 1 : hard ? 2 : 0, wpsN: chal ? 2 : 0, challenge: M.chal, mode: M.mode, fuel: fuel(), cam: S.cam, wx: (ws > 3 ? 'רוחות צד' : 'רוח קלה') + ' · ' + { day: 'יום', sunset: 'שקיעה', night: 'לילה' }[tod] };
    } lastCfg = cfg; setPR(maxPR()); slow = 0; go('flight'); cur = new Flight(R, cfg, finish); $('f-snd').textContent = S.sound ? 'צליל פועל' : 'צליל כבוי'; run = { k: 'flight', cfg: { ...cfg, from: cfg.from.code, to: cfg.to.code, plane: cfg.plane.id }, q0 }; if (snap) resumed(snap); saveRun(); syncWake();
  });
}
function finish(s) {
  run = null; clearRun();
  const c = lastCfg, ov = s.over; S.fuel[c.plane.id] = Math.max(0, s.fuel); S.cam = c.cam || S.cam; c.fuel = Math.max(s.fuel, c.plan.fuel + 5); let h = '', ok = ov.ok && !ov.wrong; const date = new Date().toLocaleDateString('he-IL');
  if (ok) {
    const sc = landingScore(s.firstTouch), t = s.firstTouch, w = s.o.wps, all = w && w.every(x => x.done), needW = c.mode === 'supply' && !all, mul = sc >= 90 ? 1.15 : sc >= 60 ? 1 : .8; let m = q0.base * mul; const L = [['שכר טיסה', nis(q0.base)]]; if (mul !== 1) L.push([mul > 1 ? 'בונוס נחיתה מושלמת' : 'קנס נחיתה קשה', nis(m - q0.base)]); if (q0.bonus) { m += q0.bonus; L.push(['בונוס משימה', nis(q0.bonus)]); S.mission++; S.missions++; } if (w) { if (all) { m += q0.base * .25; L.push(['בונוס נקודות ניווט', nis(q0.base * .25)]); if (c.challenge) S.challenges++; } else L.push(['נקודות ניווט', 'לא הושלמו']); } if (c.mode === 'emergency' && s.faultsFixed > 0 && !s.fault) { m += q0.base * .3; L.push(['טיפול בתקלה', nis(q0.base * .3)]); }
    m = Math.round(m / 10) * 10; const xp = Math.round(40 + sc * .6 + q0.P.norm * 200); S.money += m; S.cp += q0.cp; S.xp += xp; S.landings++; S.best = Math.max(S.best, sc); report(track(S, 'land', { score: sc, km: c.plan.km, night: c.tod === 'night', code: c.to.code, mission: !!q0.bonus, wps: !!all, cross: Math.abs(t.cross), fpm: t.sink * 197 })); S.log.unshift({ f: c.from.name, t: c.to.name, p: c.plane.name, d: date, ok: 1, s: sc, m });
    h = `<h2 class="mint">${sc >= 90 ? 'נחיתה מושלמת!' : sc >= 60 ? 'נחיתה טובה!' : 'נחתת, אבל קשה'}</h2><p>${esc(c.to.name)}${needW ? ' · נקודות הניווט לא הושלמו' : ''}</p><div class="score"><b>${sc}</b><span>ציון נחיתה</span></div><div class="facts"><div><span>קצב נגיעה</span><b>${Math.round(t.sink * 197)} רגל/דק׳</b></div><div><span>סטייה מהמרכז</span><b>${Math.abs(t.cross).toFixed(1)} מ׳</b></div><div><span>מרחק מהסף</span><b>${Math.round(t.along)} מ׳</b></div></div><div class="bill">${L.map(([a, b]) => `<div><span>${a}</span><b>${b}</b></div>`).join('')}<div class="sum"><span>סך הכול</span><b><bdi>${nis(m)}</bdi> · <bdi>${q0.cp} CP</bdi> · <bdi>${xp} XP</bdi></b></div></div>`; M.mission = false; q0 = { ...q0, bonus: 0 };
  } else { // חזרה למוצא: 30% מהשכר אם הייתה תקלה אמיתית (faultsLeft ירד), אחרת אפס
    const part = ov.wrong && s.faultsLeft < (s.o.faults || 0) ? Math.round(q0.base * .3 / 10) * 10 : 0, w = part ? ['חזרת בשלום אחרי תקלה', 'החלטה נכונה. לא הגעת ליעד, ולכן מקבלים 30% מהשכר.'] : ov.wrong ? ['חזרת לשדה המוצא', 'המטוס נחת בשלום, אבל לא ביעד. אין שכר על הטיסה הזאת.'] : WHY[ov.why] || WHY.terrain; S.money += part; S.log.unshift({ f: c.from.name, t: c.to.name, p: c.plane.name, d: date, ok: 0, w: w[0], ...(part && { m: part }) });
    h = `<h2 class="${part ? 'mint' : 'red'}">${w[0]}</h2><p>${w[1]}</p>${part ? `<div class="bill"><div class="sum"><span>סך הכול</span><b><bdi>${nis(part)}</bdi></b></div></div>` : ''}`; }
  S.log = S.log.slice(0, 40); save(); $('modal-card').innerHTML = h + `<button class="btn" id="q1">המשך לתפריט</button><button class="btn sec" id="q2">${ok ? 'טוס שוב' : 'נסה שוב'}</button>`; $('modal').hidden = false; $('q1').onclick = leave; $('q2').onclick = () => { $('modal').hidden = true; if (c.fuel > s.fuel) toast('המטוס תודלק לטיסה הבאה'); startFlight(c); };
}
function leave(to) { if (run?.k === 'battle' && S.cmd) { Cmd.abandon(run.o, cur && cur.snapshot && (cur.snapshot() || { losses: cur.losses, wing: cur.wing, ms: cur.ms, lost: cur.lost })); to = 'cmd'; } run = null; clearRun(); tilt.stop(); syncWake(); setSound(S.sound); $('modal').hidden = true; if (cur) { if (cur.cfg) { S.cam = cur.cfg.cam || S.cam; if (cur.sim) S.fuel[cur.cfg.plane.id] = Math.max(0, cur.sim.fuel); } save(); } busy('חוזרים הביתה...', () => { if (cur) { cur.dispose(); cur = null; } M.mode = null; setPR(Math.min(1.5, maxPR())); openShow(); go(to === 'cmd' ? 'cmd' : 'menu'); if (to !== 'cmd') giftBox(); }); }
function startRescue(j) { audioInit(); setSound(S.sound); tilt.set(S); tilt.start(toast); busy('מתניעים את המסוק...', () => { if (cur) { cur.dispose(); cur = null; } closeShow(); setPR(maxPR()); slow = 0; go('rescue'); const o = j ? j.o : { u: S.heli, tod: ['day', 'sunset'][Math.random() < .5 ? 0 : 1] }; cur = new Rescue(R, { unit: unit(o.u), tod: o.tod, dir: j?.d.dir, quality: quality() }, r => { if (r === 'win') { run = null; clearRun(); S.money += RC.money; S.cp += RC.cp; S.xp += 250; report(track(S, 'rescue')); if (!S.modes.includes('rescue')) S.modes.push('rescue'); save(); } else if (r === 'retry') startRescue(); else leave(); }); run = { k: 'rescue', o }; if (j) resumed(j.d); saveRun(); syncWake(); }); }

let goLvl = 0;
function startCombat(j) { audioInit(); setSound(S.sound); tilt.set(S); tilt.start(toast); busy('מחמשים את מטוס הקרב...', () => { if (cur) { cur.dispose(); cur = null; } closeShow(); setPR(maxPR()); slow = 0; go('combat'); const o = j ? j.o : { lvl: Math.min(goLvl || S.clvl || 1, STAGES.length), u: S.jet, tod: ['day', 'day', 'sunset'][Math.floor(Math.random() * 3)], seed: 1 + Math.floor(Math.random() * 9999) }; cur = new Combat(R, { unit: unit(o.u), tod: o.tod, seed: o.seed, level: o.lvl, top: S.clvl, onStage: l => { o.lvl = l; }, onKill: k => report(track(S, 'kill', k)), quality: quality() }, (r, d) => { if (r === 'win') { run = null; clearRun(); const pay = stagePay(d.lvl); S.money += pay.money + (d.clean ? CC.clean : 0); S.cp += pay.cp; S.clvl = Math.max(S.clvl, Math.min(STAGES.length, d.lvl + 1)); if (d.clean) report(track(S, 'clean')); S.xp += CC.xp; S.sorties++; S.log.unshift({ f: 'בסיס חיל האוויר', t: `שלב ${d.lvl}: ${STAGES[d.lvl - 1].t}`, p: unit(o.u).name, d: new Date().toLocaleDateString('he-IL'), ok: 1, s: d.clean ? 100 : 90, m: pay.money + (d.clean ? CC.clean : 0) }); save(); } else if (r === 'retry') { goLvl = d?.next ? 0 : o.lvl; startCombat(); goLvl = 0; } else leave(); }); run = { k: 'combat', o }; if (j) resumed(j.d); saveRun(); syncWake(); }); }

/* --- חיבורים --- */
const click = (id, f) => { $(id).onclick = () => { audioInit(); setSound(S.sound); sfx.click(); f(); }; };
$('name-form').onsubmit = e => { e.preventDefault(); const v = $('name').value.trim(); if (!v) { $('name-err').hidden = false; return; } $('name-err').hidden = true; S.name = v; save(); audioInit(); setSound(S.sound); go('menu'); giftBox(); };
click('b-fly', () => { M.mode = null; go('map'); }); click('back', () => { const m = M.mode; M.mode = null; go(m || screen === 'cmd' ? 'modes' : 'menu'); }); click('b-set', settings); click('b-pal', colorsBox); click('m-gift', () => go('prize')); click('m-ptag', () => { ht = 'civ'; hv = S.plane; go('hangar'); });
document.querySelectorAll('#nav button').forEach(b => { b.onclick = () => { audioInit(); setSound(S.sound); sfx.click(); const g = b.dataset.g; if (g === 'hangar') hv = ht === 'civ' ? S.plane : S[ht]; go(g); }; });
$('f-snd').onclick = () => { S.sound = !S.sound; setSound(S.sound); save(); $('f-snd').textContent = S.sound ? 'צליל פועל' : 'צליל כבוי'; };
// חלון היציאה. אם כבר פתוח חלון אחר (תדריך, השהיה), "להמשיך" מחזיר אותו כמו שהיה
function exitBox() {
  const card = $('modal-card'), old = $('modal').hidden ? null : [...card.childNodes], o = cur; o.hold = true; const st = window.__stop; window.__stop = true; syncWake(); card.replaceChildren(); card.innerHTML = '<h2>לצאת מהטיסה?</h2><p>לא תקבל שכר על טיסה שלא הסתיימה.</p><button class="btn" id="q1" data-back>להמשיך לטוס</button><button class="btn danger" id="q2">יציאה</button>'; $('modal').hidden = false;
  $('q1').onclick = () => { if (old) card.replaceChildren(...old); else $('modal').hidden = true; window.__stop = st; last = performance.now(); tilt.gentle(); syncWake(); }; $('q2').onclick = () => { window.__stop = false; leave(); };
}
for (const id of ['f-exit', 'r-exit', 'c-exit']) $(id).onclick = () => { if ($('modal').hidden) exitBox(); };
/* --- כפתור "חזור" של הטלפון: מסך אחד אחורה ---
   הדפדפן מחזיר דף בהיסטוריה, ולכן שומרים בה דף לכל מסך שאפשר לחזור ממנו. בתפריט הראשי אין דפים כאלה, ו"חזור" יוצא מהמשחק.
   data-back = הכפתור ש"חזור" לוחץ עליו. data-keep = חלון שחייבים לענות עליו, "חזור" לא סוגר אותו */
function goBack() {
  if (!$('load').hidden || turned) return; const over = cur && !cur.snapshot();
  if (!$('modal').hidden) { const b = $('modal-card').querySelector('[data-back]'); if (b) b.click(); else if (over) leave(cur instanceof Battle ? 'cmd' : ''); else if (cur) exitBox(); else { $('modal').hidden = true; go(screen); } }
  else if (cur) { if (!over) exitBox(); } else if (screen === 'map' || screen === 'cmd') $('back').click(); else go('menu');
}
const depth = () => $('modal-card').querySelector('[data-keep]') && !$('modal').hidden ? 0 : (cur ? 3 : screen === 'menu' || !S.name ? 0 : screen === 'map' && M.mode ? 2 : 1) + ($('modal').hidden ? 0 : 1);
let shrinking = false;
function syncBack() {
  if (shrinking || !$('load').hidden) return; const want = depth(); let have = history.state?.back || 0;
  if (have > want) { shrinking = true; history.go(want - have); } else while (have < want) history.pushState({ back: ++have }, '');
}
// יציאה ממסך מלא שלא ביקשנו: לא "חזור". בטיסה השהיה, בתפריט נשארים, והנגיעה הבאה מחזירה למסך מלא
for (const b of document.querySelectorAll('.recal')) b.onclick = () => { if (!cur) return; sfx.click(); const z = tilt.calibrate(); if (!z) return toast('החיישן עוד לא מוכן. נסה שוב'); S.tz = z; tilt.set(S); save(); cur.msg('כויל. ככה זה ישר', screen === 'rescue' ? true : 'good'); };
const goFull = async () => { if (!await full.enter()) toast('מסך מלא לא זמין כאן. אפשר לשחק גם בלעדיו'); };
$('b-full').onclick = () => { sfx.click(); full.on ? full.exit() : goFull(); }; $('turn-full').onclick = goFull;
initView({ lost: () => { if (cur && run) pauseBox('יצאת ממסך מלא'); }, turn: onTurn }); onTurn();
addEventListener('popstate', () => { if (shrinking) shrinking = false; else goBack(); syncBack(); });
{ const o = new MutationObserver(syncBack); for (const e of [$('modal'), $('load')]) o.observe(e, { attributeFilter: ['hidden'] }); o.observe(document.body, { attributeFilter: ['data-s'] }); }
$('map').onclick = e => { const b = $('map').getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top; let m = 26, a = null; for (const p of M.pts || []) { const d = Math.hypot(p.x - x, p.y - y); if (d < m) { m = d; a = p.a; } } if (a) pick(a); };
$('mp-reg').onchange = e => { M.reg = e.target.value; rMap(); }; $('mp-from').onchange = e => { M.from = byCode(e.target.value) || null; if (M.to === M.from) M.to = null; rMap(); }; $('mp-to').onchange = e => { M.to = byCode(e.target.value) || null; if (M.to === M.from) M.to = null; rMap(); }; $('mp-tod').onchange = e => { M.tod = e.target.value; }; $('mp-diff').onchange = e => { M.diff = e.target.value; }; $('mp-chal').onchange = e => { M.chal = e.target.checked; rMap(); };
click('mp-pick', () => { const m = missionNow(); M.from = byCode(m.a); M.to = byCode(m.b); M.mission = true; const r = M.from.reg === M.to.reg ? M.from.reg : 'all'; M.reg = r; rMap(); }); click('mp-fuel', () => { S.fuel[S.plane] = 100; save(); rMap(); }); click('mp-clear', () => { M.from = M.to = null; M.mission = false; rMap(); }); $('mp-go').onclick = () => startFlight();
document.addEventListener('visibilitychange', () => { last = performance.now(); setSound(document.hidden ? false : S.sound); if (document.hidden) { saveRun(); if (cur && run) pauseBox('המשחק בהשהיה'); } syncWake(); });
// Ctrl מוריד מצערת ו-W מוריד אף, אבל יחד זה קיצור לסגירת הלשונית, ואת זה אי אפשר לבטל. לכן מבקשים מהדפדפן לשאול קודם
addEventListener('beforeunload', e => { if (cur && cur.keys && (cur.keys.ControlLeft || cur.keys.m)) e.preventDefault(); });
addEventListener('pagehide', saveRun); addEventListener('freeze', saveRun);

{ const st = document.createElement('style'); st.textContent = `#load{background-image:url(${art('splash')})}.mart.jet{background-image:url(${art('k-jet')})}.mart.rescue{background-image:url(${art('k-rescue')})}.mart.cmd{background-image:url(${art('k-command')})}`; document.head.append(st); }
// שומר את המשחק במכשיר, רק אחרי שהוא עלה תקין. ראו sw.js
function offlineReady() {
  try { // יש אתרים שחוסמים, ואז פשוט משחקים עם רשת
    if (!('serviceWorker' in navigator)) return; const had = navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js').then(() => { if (had) had.postMessage('save'); }).catch(() => {});
  } catch (e) {}
}
(async () => {
  $('load').hidden = false; if (!initGL()) { bootDone(); $('load-t').textContent = 'הדפדפן הזה לא תומך בתלת ממד. נסה Chrome מעודכן.'; return; }
  try { await loadLand(); } catch (e) { bootDone(); loadFail('המפה לא נטענה. בדוק את החיבור לאינטרנט ונסה שוב.'); return; }
  setPR(Math.min(1.5, maxPR())); openShow(); go(S.name ? 'menu' : 'name'); bootDone(); $('load').hidden = true; requestAnimationFrame(loop); if (boot.state === 'broken') brokenBox(); else if (S.name) { if (boot.state === 'fixed') { save(); toast('חלק מהשמירה נפגם ותוקן. העותק המקורי נשמר'); } askResume(); giftBox(); }
  offlineReady();
})();
window.__game = { get renderer() { return R; }, get cur() { return cur; }, get S() { return S; }, M, go, startFlight, startRescue, startCombat, startBattle, Cmd, rMap, byCode, show: () => show };
