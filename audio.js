// צלילים מסונתזים: מנוע, רוח, גלגלים, אזעקות וקול תא הטייס
let ctx, master, N = {}, on = true;
export function audioInit() {
  try {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)(); master = ctx.createGain(); master.gain.value = on ? .55 : 0; const comp = ctx.createDynamicsCompressor(); master.connect(comp).connect(ctx.destination);
      const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = b.getChannelData(0); let l = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; l = l * .55 + w * .45; d[i] = l * 1.4; } N.buf = b;
      const noise = (type, f, q) => { const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q || .7; const g = ctx.createGain(); g.gain.value = 0; s.connect(fl).connect(g).connect(master); s.start(); return { fl, g }; };
      const osc = (type, f, lp) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; const g = ctx.createGain(); g.gain.value = 0; const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = lp; o.connect(fl).connect(g).connect(master); o.start(); return { o, g, fl }; };
      N.rumble = noise('lowpass', 200); N.roar = noise('bandpass', 700, .5); N.wind = noise('bandpass', 900, .4); N.roll = noise('lowpass', 120); N.whine = osc('sine', 900, 6000); N.saw = osc('sawtooth', 40, 420); N.saw2 = osc('square', 41, 300); N.horn = osc('square', 720, 2500);
    }
    if (ctx.state === 'suspended') ctx.resume();
  } catch (e) { ctx = null; }
}
export function setSound(v) { on = v; if (master) master.gain.setTargetAtTime(v ? .55 : 0, ctx.currentTime, .05); if (!v) try { speechSynthesis.cancel(); } catch (e) {} }
const set = (p, v) => p.setTargetAtTime(v, ctx.currentTime, .06);
export function engineSound(kind, n, V, roll, stall, inside) {
  if (!ctx) return; const m = inside ? .6 : 1, a = Math.min(1, n * 4);
  if (kind === 'jet') { set(N.rumble.g.gain, (.05 * a + n * n * .8) * m); set(N.rumble.fl.frequency, 110 + n * 330); set(N.roar.g.gain, n ** 2.4 * .42 * m); set(N.roar.fl.frequency, 380 + n * 1000); set(N.whine.o.frequency, 260 + n * 2700); set(N.whine.g.gain, (n > .02 ? .010 + .014 * n : 0) * m); set(N.saw.g.gain, 0); set(N.saw2.g.gain, 0); }
  else if (kind === 'prop') { const f = 18 + n * 78; set(N.saw.o.frequency, f); set(N.saw2.o.frequency, f * 1.503); set(N.saw.fl.frequency, 180 + n * 700); set(N.saw.g.gain, a * (.12 + n * .22) * m); set(N.saw2.g.gain, a * (.05 + n * .08) * m); set(N.rumble.g.gain, a * (.05 + n * .3) * m); set(N.rumble.fl.frequency, 160 + n * 260); set(N.roar.g.gain, n * n * .12); set(N.whine.g.gain, 0); }
  else if (kind === 'heli') { const t = ctx.currentTime; N.rumble.g.gain.setTargetAtTime(n * (.22 + .5 * Math.max(0, Math.sin(t * 34)) ** 3), t, .012); set(N.rumble.fl.frequency, 170); set(N.saw.g.gain, n * .05); set(N.saw.o.frequency, 62); set(N.whine.o.frequency, 1500); set(N.whine.g.gain, n * .010); set(N.roar.g.gain, n * .05); set(N.saw2.g.gain, 0); }
  else for (const k of ['rumble', 'roar', 'whine', 'saw', 'saw2']) set(N[k].g.gain, 0);
  set(N.wind.g.gain, Math.min(.35, (V / 170) ** 1.5 * .34) * (inside ? .7 : 1)); set(N.wind.fl.frequency, 500 + V * 5); set(N.roll.g.gain, roll * .5); set(N.horn.g.gain, stall ? .035 : 0);
}
export function silence() { if (ctx) { engineSound('', 0, 0, 0, false); set(N.wind.g.gain, 0); set(N.roll.g.gain, 0); } }
export function tone(f, d = .12, type = 'sine', v = .12, f2) { if (!ctx) return; const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime; o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0008, t + d); o.connect(g).connect(master); o.start(t); o.stop(t + d + .02); }
export function burst(d = .3, f = 1200, v = .5, type = 'bandpass', f2) { if (!ctx) return; const s = ctx.createBufferSource(), g = ctx.createGain(), l = ctx.createBiquadFilter(), t = ctx.currentTime; s.buffer = N.buf; l.type = type; l.frequency.setValueAtTime(f, t); if (f2) l.frequency.exponentialRampToValueAtTime(f2, t + d); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.001, t + d); s.connect(l).connect(g).connect(master); s.start(t, Math.random()); s.stop(t + d); }
export const sfx = {
  click: () => { burst(.04, 2600, .5); }, motor: () => tone(170, .7, 'sawtooth', .03, 210), gear: () => { tone(90, 1.6, 'sawtooth', .05, 120); setTimeout(() => burst(.12, 200, .8, 'lowpass'), 2600); },
  chirp: () => { burst(.28, 2400, .5, 'bandpass', 1100); burst(.3, 130, 1.1, 'lowpass'); }, thud: () => burst(.35, 100, 1.4, 'lowpass'), boom: () => { burst(1.9, 900, 1.7, 'lowpass', 60); tone(70, 1.1, 'sine', .5, 28); },
  alarm: () => { [0, .22, .44].forEach(t => setTimeout(() => tone(880, .14, 'square', .06), t * 1000)); }, chime: () => { tone(660, .3, 'sine', .14); setTimeout(() => tone(523, .5, 'sine', .14), 220); }, good: () => [523, 659, 784].forEach((f, i) => setTimeout(() => tone(f, .35, 'sine', .13), i * 110)),
  launch: () => burst(.9, 500, .9, 'bandpass', 2200), flare: () => burst(.5, 3000, .5, 'highpass')
};
export function say(t) { if (!on) return; try { const u = new SpeechSynthesisUtterance(t); u.lang = 'en-US'; u.rate = 1.15; u.pitch = .75; u.volume = .8; speechSynthesis.speak(u); } catch (e) {} }
