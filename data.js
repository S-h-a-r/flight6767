// נתוני המשחק: מטוסים, שדות תעופה, צביעות, משימות ודרגות
export const PLANES = [
  { id: 0, name: 'Cessna 172', price: 0, max: 240, vr: 102, t0: 2.9, spool: 1.2, eng: 1, jet: false, fixedGear: true, pitchRate: 13, rollRate: 45, burn: 1, size: 8.3, desc: 'מטוס קל ופשוט למתחילים' },
  { id: 1, name: 'Beechcraft Baron', price: 1500, max: 360, vr: 145, t0: 3.2, spool: 1.0, eng: 2, jet: false, pitchRate: 12, rollRate: 42, burn: 1.1, size: 9.1, desc: 'מטוס דו-מנועי מהיר ויציב' },
  { id: 2, name: 'Learjet 45', price: 4500, max: 540, vr: 200, t0: 3.9, spool: .5, eng: 2, jet: true, pitchRate: 11, rollRate: 42, burn: 1.2, size: 17.7, desc: 'מטוס מנהלים סילוני זריז' },
  { id: 3, name: 'Boeing 737', price: 12000, max: 720, vr: 240, t0: 3.3, spool: .36, eng: 2, jet: true, pitchRate: 8, rollRate: 28, burn: 1.3, size: 39.5, desc: 'מטוס נוסעים בינוני אמין' },
  { id: 4, name: 'Boeing 747', price: 28000, max: 880, vr: 265, t0: 3.0, spool: .3, eng: 4, jet: true, pitchRate: 6.5, rollRate: 21, burn: 1.45, size: 70.6, desc: 'מטוס ג\'מבו ענק לטיסות ארוכות' },
  { id: 5, name: 'Air Force One', price: 60000, max: 1050, vr: 275, t0: 3.5, spool: .34, eng: 4, jet: true, pitchRate: 7, rollRate: 24, burn: 1.4, size: 70.6, desc: 'המטוס הנשיאותי המתקדם בעולם' }
];

export const LIVERIES = [
  { id: 'factory', name: 'Factory Original', price: 0 },
  { id: 'ocean', name: 'Ocean Blue', price: 450, base: '#e8f1f8', a: '#0b5fa5', b: '#38b6e8' },
  { id: 'red', name: 'Redline', price: 650, base: '#f4f4f2', a: '#c4161c', b: '#2b2b2f' },
  { id: 'gold', name: 'Night Gold', price: 900, base: '#1b1e26', a: '#d9a441', b: '#f3d58a' },
  { id: 'arctic', name: 'Arctic', price: 1200, base: '#ffffff', a: '#9fd3e6', b: '#4a7f9c' }
];
export const FACTORY = [
  { base: '#f5f5f2', a: '#b3202a', b: '#1f3a63' }, { base: '#f3f4f5', a: '#1d6fa3', b: '#c9a227' },
  { base: '#f7f7f5', a: '#c08a2b', b: '#2f3540' }, { base: '#f4f6f7', a: '#0f7d6b', b: '#0a4d63' },
  { base: '#f2f4f6', a: '#1c4f8f', b: '#7f8fa0' }, { base: '#eef3f6', a: '#2f7fb8', b: '#123a66' }
];

// שם, קוד, רוחב, אורך, אזור, אקלים (m ים תיכוני, d מדבר, t ממוזג, r טרופי, n צפוני), הרים
const A = `אוסלו|OSL|60.19|11.1|eu|n|.5;אמסטרדם|AMS|52.31|4.76|eu|t|0;אתונה|ATH|37.94|23.94|eu|m|.6;בודפשט|BUD|47.44|19.26|eu|t|.2;ברלין|BER|52.36|13.5|eu|t|.1;ברצלונה|BCN|41.3|2.08|eu|m|.5;וינה|VIE|48.11|16.57|eu|t|.3;לונדון|LHR|51.47|-.45|eu|t|.1;ליסבון|LIS|38.77|-9.13|eu|m|.3;מדריד|MAD|40.47|-3.56|eu|m|.5;סטוקהולם|ARN|59.65|17.92|eu|n|.1;פראג|PRG|50.1|14.26|eu|t|.3;פריז|CDG|49.01|2.55|eu|t|.1;פרנקפורט|FRA|50.03|8.56|eu|t|.3;ציריך|ZRH|47.46|8.55|eu|t|1;רומא|FCO|41.8|12.25|eu|m|.4;רייקיאוויק|KEF|63.98|-22.6|eu|n|.7;אבו דאבי|AUH|24.43|54.65|me|d|0;אילת (רמון)|ETM|29.72|35.01|me|d|.9;איסטנבול|IST|41.27|28.75|me|m|.3;דובאי|DXB|25.25|55.36|me|d|.2;דוחה|DOH|25.27|51.61|me|d|0;לרנקה|LCA|34.87|33.62|me|m|.4;עמאן|AMM|31.72|35.99|me|d|.4;תל אביב (נתב״ג)|TLV|32.01|34.88|me|m|.3;באלי|DPS|-8.75|115.17|as|r|.7;בייג׳ינג|PEK|40.08|116.58|as|t|.5;בנגקוק|BKK|13.69|100.75|as|r|0;הונג קונג|HKG|22.31|113.91|as|r|.8;טוקיו|HND|35.55|139.78|as|t|.5;מומבאי|BOM|19.09|72.87|as|r|.2;ניו דלהי|DEL|28.56|77.1|as|m|.1;סיאול|ICN|37.46|126.44|as|t|.5;סינגפור|SIN|1.36|103.99|as|r|.1;שנגחאי|PVG|31.14|121.81|as|t|0;ונקובר|YVR|49.19|-123.18|na|t|1;טורונטו|YYZ|43.68|-79.63|na|t|.1;לאס וגאס|LAS|36.08|-115.15|na|d|.9;לוס אנג׳לס|LAX|33.94|-118.41|na|m|.6;מיאמי|MIA|25.79|-80.29|na|r|0;מקסיקו סיטי|MEX|19.44|-99.07|na|m|.9;ניו יורק|JFK|40.64|-73.78|na|t|.1;סן פרנסיסקו|SFO|37.62|-122.38|na|m|.5;שיקגו|ORD|41.98|-87.9|na|t|0;בואנוס איירס|EZE|-34.82|-58.54|sa|t|0;בוגוטה|BOG|4.7|-74.15|sa|r|1;לימה|LIM|-12.02|-77.11|sa|d|.8;סאו פאולו|GRU|-23.43|-46.47|sa|r|.4;סנטיאגו|SCL|-33.39|-70.79|sa|m|1;ריו דה ז׳ניירו|GIG|-22.81|-43.25|sa|r|.8;אדיס אבבה|ADD|8.98|38.8|af|m|.8;יוהנסבורג|JNB|-26.14|28.25|af|m|.2;ניירובי|NBO|-1.32|36.93|af|m|.4;קהיר|CAI|30.12|31.41|af|d|.1;קזבלנקה|CMN|33.37|-7.59|af|m|.2;קייפטאון|CPT|-33.97|18.6|af|m|.8;אוקלנד|AKL|-37.01|174.79|oc|t|.4;בריסביין|BNE|-27.38|153.12|oc|r|.3;מלבורן|MEL|-37.67|144.84|oc|m|.2;סידני|SYD|-33.95|151.18|oc|t|.3;פרת׳|PER|-31.94|115.97|oc|m|.1`;
export const AIRPORTS = A.split(';').map(s => {
  const [name, code, lat, lon, reg, bio, mt] = s.split('|');
  return { name, code, lat: +lat, lon: +lon, reg, bio, mt: +mt };
});
export const byCode = c => AIRPORTS.find(a => a.code === c);
export const REGIONS = [
  ['all', 'כל העולם', -170, 180, -58, 78], ['eu', 'אירופה', -28, 38, 33, 68], ['me', 'המזרח התיכון', 22, 62, 20, 44],
  ['as', 'אסיה', 66, 146, -14, 48], ['na', 'צפון אמריקה', -130, -62, 14, 56], ['sa', 'דרום אמריקה', -88, -32, -42, 14],
  ['af', 'אפריקה', -22, 56, -38, 38], ['oc', 'אוקיאניה', 108, 180, -48, -4]
];
export const MISSIONS = [
  ['TLV', 'LCA', 'טיסת נוסעים לים התיכון'], ['LCA', 'ATH', 'קפיצה בין האיים'], ['TLV', 'ETM', 'אל המדבר'],
  ['ATH', 'FCO', 'שתי בירות עתיקות'], ['ZRH', 'BCN', 'מעל האלפים'], ['LHR', 'KEF', 'אל הצפון הקר'],
  ['DXB', 'BOM', 'חוצים את הים הערבי'], ['LAX', 'LAS', 'לילה בווגאס'], ['HKG', 'HND', 'מזרחה עם הזריחה'],
  ['JFK', 'LHR', 'חציית האוקיינוס האטלנטי'], ['GIG', 'CPT', 'בין שתי יבשות'], ['SYD', 'SIN', 'הטיסה הארוכה']
];
export const RANKS = [[0, 'מתלמד'], [200, 'טייס משנה'], [600, 'טייס'], [1400, 'טייס בכיר'], [3000, 'קברניט'], [6000, 'קברניט ראשי'], [12000, 'אגדת תעופה']];
export const RESCUE_CP = 500;

const R = Math.PI / 180;
export function kmBetween(a, b) {
  const s = Math.sin((b.lat - a.lat) * R / 2) ** 2 + Math.cos(a.lat * R) * Math.cos(b.lat * R) * Math.sin((b.lon - a.lon) * R / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(s));
}
export function bearing(a, b) {
  const d = (b.lon - a.lon) * R;
  return Math.atan2(Math.sin(d) * Math.cos(b.lat * R), Math.cos(a.lat * R) * Math.sin(b.lat * R) - Math.sin(a.lat * R) * Math.cos(b.lat * R) * Math.cos(d));
}
export function travel(a, brg, km) {
  const d = km / 6371, la = a.lat * R;
  const lat = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(brg));
  const lon = a.lon * R + Math.atan2(Math.sin(brg) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(lat));
  return { lat: lat / R, lon: ((lon / R + 540) % 360) - 180 };
}

/* --- כלי טיס צבאיים --- */
// v מהירות מרבית (מ׳/ש׳ במטוס, מקדם במסוק), turn כושר פנייה, atk טילי מתקפה, int טילי יירוט, hp פגיעות שהכלי סופג
export const FIGHTER_CP = 1500;
export const MIL = [
  { id: 'uh60', kind: 'heli', name: 'ינשוף', real: 'UH-60 Black Hawk', price: 0, desc: 'מסוק החילוץ. אמין ונוח לשליטה', kmh: 290, spd: 1, atk: 2, int: 10, hp: 1 },
  { id: 'ah1', kind: 'heli', name: 'צפע', real: 'AH-1 Cobra', price: 18000, desc: 'מסוק קרב צר ומהיר, קשה לפגיעה', kmh: 350, spd: 1.22, atk: 4, int: 14, hp: 2 },
  { id: 'ah64', kind: 'heli', name: 'שרף', real: 'AH-64 Apache', price: 45000, desc: 'מסוק תקיפה משוריין עם חימוש כבד', kmh: 365, spd: 1.32, atk: 8, int: 18, hp: 3 },
  { id: 'f16', kind: 'jet', name: 'סופה', real: 'F-16', price: 0, desc: 'מטוס קרב זריז לכל משימה', kmh: 1250, v: 235, turn: .46, atk: 12, int: 12, hp: 2, lock: 3400, lockT: 1.0 },
  { id: 'f15', kind: 'jet', name: 'רעם', real: 'F-15', price: 40000, desc: 'שני מנועים, מהיר ועמוס בטילים', kmh: 1600, v: 285, turn: .48, atk: 18, int: 18, hp: 3, lock: 4000, lockT: .8 },
  { id: 'f35', kind: 'jet', name: 'אדיר', real: 'F-35', price: 95000, desc: 'חמקן. האויב מגלה אותו מאוחר יותר', kmh: 1450, v: 275, turn: .56, atk: 16, int: 22, hp: 4, lock: 5000, lockT: .5, stealth: .68 }
];
export const unit = id => MIL.find(u => u.id === id);
