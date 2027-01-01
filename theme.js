// צבעי האפליקציה: ערכות מוכנות, צבעים חופשיים, וחישוב שדואג שהכול יישאר קריא
// שחקן בוחר 3 צבעים: bg (רקע), main (ראשי), go (הכפתור הבולט). כל שאר הגוונים מחושבים מהם ונכנסים למשתנים של style.css
const K = '#000000', W = '#ffffff', AA = 4.5;
export const THEMES = [
  { id: 'orig', name: 'המקורית', main: '#1450b8', go: '#ffcb2e', bg: '#ffffff' },
  { id: 'dark', name: 'כהה', main: '#64b0ff', go: '#ffcb2e', bg: '#161e31' },
  { id: 'sunset', name: 'שקיעה', main: '#7b2d6b', go: '#ffb02e', bg: '#ffe1e3' },
  { id: 'lagoon', name: 'לגונה', main: '#0b6b79', go: '#ff9a86', bg: '#effaf8' },
  { id: 'desert', name: 'מדבר', main: '#565d20', go: '#f08a3c', bg: '#f6ead0' },
  { id: 'galaxy', name: 'גלקסיה', main: '#b79bff', go: '#ff7ac8', bg: '#1f1638' }
];
// צבעים מוכנים לבחירה בהתאמה אישית
export const READY = {
  bg: ['#ffffff', '#fff6e0', '#ffe1e3', '#e3f6e8', '#e2f0ff', '#ece6ff', '#161e31', '#1f1638', '#14281f', '#1b1b1d'],
  main: ['#1450b8', '#0b6b79', '#1d6b3a', '#565d20', '#7a4a1e', '#a02c5a', '#7b2d6b', '#5b3fc4', '#64b0ff', '#b79bff'],
  go: ['#ffcb2e', '#ffb02e', '#f08a3c', '#ff9a86', '#ff7ac8', '#c59bff', '#6cc4ff', '#4fd8c4', '#a6dc4e', '#ffffff']
};

/* --- חשבון צבעים --- */
const two = v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0');
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), hex = a => '#' + a.map(two).join('');
const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * t)); };
const lum = h => { const [r, g, b] = rgb(h).map(v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
export const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); }; // לפי תקן WCAG
export function toHsl(h) {
  const [r, g, b] = rgb(h).map(v => v / 255), a = Math.max(r, g, b), z = Math.min(r, g, b), l = (a + z) / 2, d = a - z; if (!d) return [0, 0, Math.round(l * 100)];
  const q = a === r ? ((g - b) / d + 6) % 6 : a === g ? (b - r) / d + 2 : (r - g) / d + 4; return [Math.round(q * 60) % 360, Math.round(d / (1 - Math.abs(2 * l - 1)) * 100), Math.round(l * 100)];
}
export function fromHsl(h, s, l) { s /= 100; l /= 100; const f = n => { const k = (n + h / 30) % 12; return 255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))); }; return hex([f(0), f(8), f(4)]); }
const worst = (c, bs) => Math.min(...bs.map(b => contrast(c, b))), best = bs => worst(K, bs) >= worst(W, bs) ? K : W;
// מזיז צבע בצעדים קטנים לעבר שחור או לבן, עד שהוא קריא על כל הרקעים
const fit = (c, bs, r = AA, end = best(bs)) => { for (let t = 0; t < 1; t += .02) { const x = mix(c, end, t); if (worst(x, bs) >= r) return x; } return end; };
// אותו דבר, אבל משתנה רק הבהירות והגוון נשאר: לצבע עם משמעות (אדום, ירוק) ולצבע הראשי שהשחקן בחר
const shade = (c, bs, r = AA) => { const [h, s, l] = toHsl(c), d = best(bs) === W ? 1 : -1; if (worst(c, bs) >= r) return c; for (let i = l + d; i > 0 && i < 100; i += d) { const x = fromHsl(h, s, i); if (worst(x, bs) >= r) return x; } return d > 0 ? W : K; };
const textOn = (bs, tint) => worst(W, bs) >= AA ? W : fit(mix(tint, K, .7), bs, AA, K);
const like = (a, b) => { const y = rgb(b); return Math.hypot(...rgb(a).map((v, i) => v - y[i])) < 45; }; // שני צבעים שהעין כמעט לא מבדילה ביניהם
const alpha = (h, a) => h + two(a * 255);

/* --- מ-3 צבעים לכל המשתנים. fixed = אילו צבעים היה צריך לתקן, shown = הצבע שמוצג בפועל --- */
export function derive({ main, go, bg }) {
  const end = best([bg]), D = end === W, away = D ? K : W; let paper = bg; for (let t = 0; contrast(end, paper) < 8; t += .02) paper = mix(bg, away, t); // רקע באמצע הדרך בין בהיר לכהה לא משאיר מקום לטקסט
  const on = (c, t) => { let x = mix(paper, c, t); while (contrast(end, x) < 7) x = mix(x, paper, .1); return x; }, m0 = shade(main, [paper]);
  // הכפתור הבולט: מחפשים את הצבע הכי קרוב שיש עליו טקסט קריא, מהחלק הבהיר ועד הכהה שלו
  const stops = c => [mix(c, W, .28), c, mix(c, K, .06)], okGo = c => { const s = stops(c); return worst(W, s) >= AA || worst(K, s) >= AA; }; let G = go; for (let t = .02; !okGo(G); t += .02) G = okGo(mix(go, W, t)) ? mix(go, W, t) : mix(go, K, t);
  const S = stops(G), ongo = textOn(S, G), green = '#12a35c', red = '#e2402c';
  const tint = on(m0, D ? .24 : .14), sf = on(m0, D ? .24 : .12), soft = contrast(sf, paper) < 1.1 ? mix(paper, away, .25) : sf, pale = on(m0, D ? .13 : .07), field = on(m0, D ? .09 : .05), hot = on(G, D ? .2 : .22), hot2 = on(G, D ? .32 : .38), hot3 = on(G, D ? .13 : .13), got = on(green, D ? .3 : .18), off = on(end, .11), all = [paper, tint, soft, pale, field, hot, hot2, hot3, got, off];
  const deep = shade(m0, [paper, tint, soft, pale, field]), u1 = on(deep, D ? .12 : .06), u2 = on(deep, D ? .34 : .26), l1 = on('#e08a30', D ? .16 : .14), l2 = on('#e08a30', D ? .42 : .45), U = [u1, u2], L = [l1, l2];
  const ink = fit(mix(deep, end, D ? .88 : .62), [...all, ...U, ...L], 7), dim = fit(mix(ink, paper, .38), all), onmain = textOn([deep], deep), redb = shade(red, [W]), greenb = shade(green, [W]), offt = fit(mix(ink, paper, .45), [off]);
  // M: הצבע הראשי בגרסה כהה שלבן קריא עליה. ממנה הפיקוד, הלשוניות והכפתורים בטיסה
  let M = fit(main, [W], 4.7, K); while (lum(M) < .055) M = mix(M, W, .03);
  const near = Math.abs(((toHsl(M)[0] - 8 + 540) % 360) - 180) < 30 && toHsl(M)[1] > 30, dk = t => mix(M, K, t), B = D ? [.32, .13, .07].map(t => on(deep, t)) : [.55, .7, .84].map(t => mix(deep, W, t));
  const onbg = fit(mix(deep, end, D ? .85 : .6), B, 5), toast = D ? on(deep, .3) : dk(.5), sea = D ? mix(paper, deep, .14) : mix(deep, W, .6), land = D ? mix(paper, deep, .4) : mix(deep, W, .86), hb = dk(.55), glass = [mix(hb, W, .1), hb];
  const vars = {
    ink, dim, nav: dim, paper, p94: paper, p95: paper, tint, soft, softd: mix(soft, D ? K : deep, D ? .45 : .2), pale, giftbg: pale, field, line: mix(paper, deep, .3), track: mix(paper, deep, D ? .3 : .2), edge: mix(paper, D ? K : deep, D ? .45 : .24), hintp: ink,
    sky: deep, deep, onsky: onmain, ondeep: onmain, skysh: onmain === W ? 'rgba(0,0,0,.3)' : 'transparent', gift: deep, stat1: deep, stat2: mix(deep, W, .35),
    sun: G, sund: lum(G) < .03 ? mix(G, W, .3) : mix(G, K, .3), go1: S[0], go2: S[2], ongo, gosh: 'transparent', ring: [paper, soft, ...B, M].some(b => like(G, b)) ? ink : 'transparent', lvl: S[0], focus: fit(G, [paper], 3), hot, hot2, hot3,
    gold: shade('#a86400', all), score: shade(G, [paper]), star: shade('#ff9d1a', [paper], 3), star0: mix(paper, ink, .2),
    off, offt, offd: mix(off, D ? K : ink, D ? .4 : .15), stgo: off, stgt: offt, stpo: off, stpt: offt, got, goto: 1, pzo: 1, mto: 1, mtb: off,
    red: redb, redd: mix(redb, K, .3), redt: shade(red, all), green: greenb, greend: mix(greenb, K, .3), greent: shade(green, all),
    un1: u1, un2: u2, unt: fit(mix(ink, u2, .25), U), mil1: l1, mil2: l2, milt: fit('#7a4413', L), own: shade('#08683a', [...U, ...L]), ic1: shade('#1c72dc', U, 3), ic2: shade('#b96300', U, 3), ic3: shade('#d63a26', U, 3),
    bg1: B[0], bg2: B[1], bg3: B[2], onbg, head: onbg, headsh: 'none', cbg1: dk(.6), cbg2: dk(.3), cbg3: M, oncmd: W, tabs: dk(.4), ontabs: W, toast, ontoast: fit(W, [toast]), cdb: fit(G, [toast]), pwi: near ? '#12234f' : M,
    msea: sea, mland: land, mshore: mix(land, D ? W : deep, .3), mgrid: alpha(D ? W : deep, .12), mink: ink, mhalo: alpha(paper, .95), mdot: paper, mred: shade(red, [sea, land], 3), mredt: D ? shade('#ff4a36', [paper, sea]) : shade('#b3200d', [paper]), // ברקע כהה הקוד של השדה שנבחר צריך להיקרא גם מול הים, כי ההילה סביבו דקה
   
    cm1: dk(.5), cm2: dk(.62), cmland: M, cmline: mix(M, W, .45), cmgrid: 'rgba(255,255,255,.08)',
    hb: alpha(hb, .92), hbl: alpha(mix(M, W, .4), .6), hbt: W, hbs: fit(mix(M, W, .85), glass, AA, W), hbo: .85, hboa: .96,
    glass: alpha(hb, .92), gl: alpha(mix(M, W, .4), .6), glt: fit(mix(M, W, .9), glass, AA, W), yk1: M, yk2: dk(.52), st1: alpha(M, .8), st2: alpha(dk(.52), .85)
  };
  return { vars, dark: D, shown: { bg: paper, main: deep, go: G }, fixed: { bg: paper !== bg, main: deep !== main, go: G !== go } };
}

/* --- הבחירה השמורה: { id } לערכה מוכנה, { id: 'custom', main, go, bg } לצבעים אישיים. כל דבר אחר הוא המקורית --- */
const HEX = /^#[0-9a-f]{6}$/;
export const colors = t => t.id === 'custom' ? t : THEMES.find(x => x.id === t.id);
export function clean(t) {
  try { if (t.id === 'custom' && [t.main, t.go, t.bg].every(c => typeof c === 'string' && HEX.test(c))) return { id: 'custom', main: t.main, go: t.go, bg: t.bg }; if (THEMES.some(x => x.id === t.id)) return { id: t.id }; } catch (e) {} return { id: 'orig' };
}
// בטיסה מקבלים את הערכה הכפתורים והלוחות (PANEL: הפס העליון, מכ״ם, מצערת, הגה), בלי כפתורי הפעולה הצבעוניים (.rb) ובלי כפתורי המנועים (.eng), שהצבע שלהם הוא מידע
const HUD = '.hud .btn,.hud button.sb,.hud .cb,.hud .recal,.hud .top button,#eng-close,.sw button,#c-msl button';
const PANEL = ['glass', 'gl', 'glt', 'yk1', 'yk2', 'st1', 'st2', 'hb', 'hbl', 'hbt', 'hbs'];
export function apply(t) {
  let e = document.getElementById('theme'); if (t.id === 'orig') { if (e) e.remove(); return; } // המקורית היא style.css עצמו, בלי חישוב
  const { vars, dark } = derive(colors(t)), v = Object.entries(vars).map(([k, c]) => `--${k}:${c}`).join(';');
  if (!e) { e = document.createElement('style'); e.id = 'theme'; document.head.append(e); } e.textContent = `:root{color-scheme:only ${dark ? 'dark' : 'light'};${v}}.hud{${PANEL.map(k => `--${k}:${vars[k]}`).join(';')}}${HUD}{${v}}`;
}

/* --- חלון "צבעים". saved = הבחירה השמורה, paint = הצגה מיידית, save ו-cancel סוגרים את החלון --- */
const PARTS = { bg: ['רקע', 'התפריט, החלונות והכרטיסים'], main: ['ראשי', 'סמלים, כפתורים, ורקע המפה והפיקוד'], go: ['כפתור בולט', 'הכפתור הגדול, סימון הבחירה ודרגת הטייס'] };
const BARS = [['גוון', 360, ' מעלות'], ['עוצמה', 100, '%'], ['בהירות', 100, '%']];
const tile = t => { const v = derive(t).vars, o = t.id === 'orig', c = (k, x) => o ? x : v[k]; return `<button class="th" data-th="${t.id}"><span class="thp" style="background:linear-gradient(${c('bg1', '#2b9cf2')},${c('bg3', '#c4e6ff')})"><i style="background:${t.bg}"><u style="background:${t.main}"></u></i><b style="background:${t.go}"></b></span>${t.name}</button>`; };
export function openBox(card, { saved, paint, save, cancel }) {
  let cur = { ...saved }, part = 'bg', hsl = {}, wait = 0; const $ = q => card.querySelector(q), all = q => card.querySelectorAll(q);
  card.innerHTML = `<h2>צבעים</h2><div class="cbody"><div class="ths">${THEMES.map(tile).join('')}</div><h3>התאמה אישית</h3><div class="cps">${Object.entries(PARTS).map(([k, p]) => `<button data-p="${k}"><i></i>${p[0]}</button>`).join('')}</div><p class="cd2"></p><div class="crow"></div>${BARS.map(([n, m], i) => `<label class="cbar"><span>${n}</span><input type="range" min="0" max="${m}" data-b="${i}" aria-label="${n}"></label>`).join('')}</div><p class="cfix" role="status"></p><div class="cft"><button class="btn go" id="q1">שמור</button><button class="btn sec" id="q2" data-back>ביטול</button><button class="btn sec" id="q3">איפוס</button></div>`;
  const show = () => { // מציג את cur בכל המשחק ובחלון עצמו
    wait = 0; paint(cur); const c = colors(cur), custom = cur.id === 'custom', d = custom ? derive(c) : { shown: c, fixed: {} }; if (!hsl[part]) hsl[part] = toHsl(c[part]); const [h, s, l] = hsl[part];
    all('[data-th]').forEach(b => { b.classList.toggle('act', b.dataset.th === cur.id); b.setAttribute('aria-pressed', b.dataset.th === cur.id); });
    all('[data-p]').forEach(b => { b.classList.toggle('act', b.dataset.p === part); b.setAttribute('aria-pressed', b.dataset.p === part); b.firstChild.style.background = d.shown[b.dataset.p]; });
    $('.cd2').textContent = `${PARTS[part][0]}: ${PARTS[part][1]}`; all('[data-c]').forEach(b => { b.classList.toggle('act', b.dataset.c === c[part]); b.setAttribute('aria-pressed', b.dataset.c === c[part]); });
    all('.cbar input').forEach((e, i) => { e.value = hsl[part][i]; e.setAttribute('aria-valuetext', hsl[part][i] + BARS[i][2]); });
    const tr = [[0, 60, 120, 180, 240, 300, 360].map(x => fromHsl(x, 100, 50)), [fromHsl(h, 0, l), fromHsl(h, 100, l)], [K, fromHsl(h, s, 50), W]]; all('.cbar input').forEach((e, i) => e.style.setProperty('--tr', `linear-gradient(to left,${tr[i]})`));
    const f = Object.values(d.fixed).some(Boolean); $('.cfix').textContent = f ? 'הצבע הותאם כדי שיהיה קריא' : '';
  };
  const edit = c => { const { main, go, bg } = colors(cur); cur = { id: 'custom', main, go, bg, [part]: c }; if (!wait) wait = requestAnimationFrame(show); }; // גרירה מהירה: לכל היותר ציור אחד לפריים
  const pickPart = k => { part = k; $('.crow').innerHTML = READY[k].map(c => `<button data-c="${c}" style="background:${c}" aria-label="${PARTS[k][0]} ${READY[k].indexOf(c) + 1}"></button>`).join(''); all('[data-c]').forEach(b => { b.onclick = () => { hsl[part] = toHsl(b.dataset.c); edit(b.dataset.c); }; }); show(); };
  const end = f => () => { cancelAnimationFrame(wait); f(clean(cur)); };
  all('[data-th]').forEach(b => { b.onclick = () => { cur = { id: b.dataset.th }; hsl = {}; show(); }; }); all('[data-p]').forEach(b => { b.onclick = () => pickPart(b.dataset.p); });
  all('.cbar input').forEach(e => { e.oninput = () => { hsl[part] = [...all('.cbar input')].map(x => +x.value); edit(fromHsl(...hsl[part])); }; });
  $('#q1').onclick = end(save); $('#q2').onclick = end(cancel); $('#q3').onclick = () => { cur = { id: 'orig' }; hsl = {}; show(); }; pickPart(part);
}
