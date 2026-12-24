// Time and place logic for the planner. No page code here, so it can be tested on its own.
// All instants are milliseconds in UTC. Clock rules come from the browser's own time zone data.

export const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;

/* ---------- time zones ---------- */

// Newer names that an older browser may not know, with the name it does know.
const OLD_NAMES = { 'Europe/Kyiv': 'Europe/Kiev', 'America/Ciudad_Juarez': 'America/Denver', 'Asia/Qostanay': 'Asia/Almaty', 'America/Nuuk': 'America/Godthab', 'Pacific/Kanton': 'Pacific/Enderbury', 'America/Coyhaique': 'America/Punta_Arenas' };
const formats = new Map(), offsets = new Map();

function formatFor(zone) {
  let f = formats.get(zone);
  if (!f) {
    const make = z => new Intl.DateTimeFormat('en-US', { timeZone: z, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' });
    try { f = make(zone); } catch (e) { f = make(OLD_NAMES[zone] || 'UTC'); }
    formats.set(zone, f);
  }
  return f;
}

/** Minutes ahead of UTC in a zone at an instant. "fixed:330" is a plain offset. */
export function offsetAt(zone, t) {
  if (zone.startsWith('fixed:')) return +zone.slice(6);
  const quarter = Math.floor(t / (15 * MIN)), key = zone + quarter;
  let o = offsets.get(key);
  if (o === undefined) {
    const at = quarter * 15 * MIN, p = {};
    for (const x of formatFor(zone).formatToParts(at)) p[x.type] = +x.value;
    o = Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - at) / MIN);
    offsets.set(key, o);
  }
  return o;
}

/** The clock and calendar in a zone at an instant. */
export function local(zone, t) {
  const offset = offsetAt(zone, t), d = new Date(t + offset * MIN);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), wd: d.getUTCDay(), min: d.getUTCHours() * 60 + d.getUTCMinutes(), offset };
}

/** Turn a clock time in a zone into an instant. kind says if clocks skip it ("gap") or show it twice ("twice"). */
export function instant(zone, date, min) {
  const wall = Date.UTC(date.y, date.m - 1, date.d) + min * MIN;
  const before = offsetAt(zone, wall - DAY), after = offsetAt(zone, wall + DAY);
  const good = [...new Set([before, after])].map(o => wall - o * MIN).filter(t => t + offsetAt(zone, t) * MIN === wall).sort((a, b) => a - b);
  if (good.length) return { t: good[0], kind: good.length > 1 ? 'twice' : 'ok' };
  return { t: wall - before * MIN, kind: 'gap' };
}

export const addDays = (date, n) => { const d = new Date(Date.UTC(date.y, date.m - 1, date.d + n)); return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() }; };
export const dateOf = l => ({ y: l.y, m: l.m, d: l.d });
export const sameDate = (a, b) => a.y === b.y && a.m === b.m && a.d === b.d;
export const weekday = date => new Date(Date.UTC(date.y, date.m - 1, date.d)).getUTCDay();
export const dayNumber = date => Math.round(Date.UTC(date.y, date.m - 1, date.d) / DAY);

/** First and last instant of a calendar day. It is 23 or 25 hours long when clocks change. */
export function daySpan(zone, date) {
  return { start: instant(zone, date, 0).t, end: instant(zone, addDays(date, 1), 0).t };
}

/* ---------- words for times ---------- */

export const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const WDL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function clock(min, h24) {
  min = ((min % 1440) + 1440) % 1440;
  const h = Math.floor(min / 60), m = String(min % 60).padStart(2, '0');
  if (h24) return String(h).padStart(2, '0') + ':' + m;
  return (h % 12 || 12) + ':' + m + ' ' + (h < 12 ? 'AM' : 'PM');
}
export function clockRange(a, b, h24) {
  const x = clock(a, h24), y = clock(b, h24);
  return !h24 && x.slice(-2) === y.slice(-2) ? x.slice(0, -3) + ' to ' + y : x + ' to ' + y;
}
export const dayText = d => WD[d.wd ?? weekday(d)] + ', ' + MO[d.m - 1] + ' ' + d.d;
export function hoursText(min) {
  const h = Math.floor(min / 60), q = { 0: '', 15: '¼', 30: '½', 45: '¾' }[min % 60];
  return (h || !q ? h : '') + q;
}
export function spanText(min) {
  if (min < 60) return min + ' minutes';
  return min === 60 ? '1 hour' : hoursText(min) + ' hours';
}
export function offsetText(o) {
  const a = Math.abs(o), m = a % 60;
  return o === 0 ? 'UTC' : 'UTC' + (o < 0 ? '−' : '+') + Math.floor(a / 60) + (m ? ':' + String(m).padStart(2, '0') : '');
}
const shortNames = new Map();
/** "PST", "CET", "IST" when there is a usual short name, or "UTC+4". */
export function zoneName(zone, t) {
  const o = offsetAt(zone, t);
  if (zone.startsWith('fixed:')) return offsetText(o);
  const key = zone + o;
  if (!shortNames.has(key)) {
    let name = '';
    for (const l of ['en-US', 'en-GB', 'en-AU', 'en-IN', 'en-ZA', 'en-NZ']) {
      try { name = new Intl.DateTimeFormat(l, { timeZone: zone, timeZoneName: 'short' }).formatToParts(t).find(p => p.type === 'timeZoneName').value; } catch (e) { name = ''; }
      if (name === 'GMT' || (name && !/^(GMT|UTC)/.test(name))) break;
      name = '';
    }
    shortNames.set(key, name || usualName(zone, o) || offsetText(o));
  }
  return shortNames.get(key);
}

/* ---------- daylight ---------- */

/** How high the sun stands, in degrees, at a latitude and longitude. Below zero is after sunset. */
export function sunHeight(lat, lon, t) {
  const rad = Math.PI / 180, n = t / DAY - 10957.5;                    // days since noon on Jan 1, 2000, UTC
  const g = (357.529 + 0.98560028 * n) * rad, q = 280.459 + 0.98564736 * n;
  const l = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad, e = 23.439 * rad;
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)) / rad, dec = Math.asin(Math.sin(e) * Math.sin(l));
  const hour = (((280.46062 + 360.98564737 * n + lon - ra) % 360 + 540) % 360 - 180) * rad;
  return Math.asin(Math.sin(lat * rad) * Math.sin(dec) + Math.cos(lat * rad) * Math.cos(dec) * Math.cos(hour)) / rad;
}

/* ---------- working hours ---------- */

const FRI_SAT = new Set('SA EG IQ JO KW QA BH OM YE LY SD SY DZ BD MV PS IL'.split(' '));
export const isWeekend = (cc, wd) => cc === 'IR' ? wd === 5 : FRI_SAT.has(cc) ? wd === 5 || wd === 6 : wd === 0 || wd === 6;

// row: { zone, cc, from, to } with from/to in minutes. A night shift has to <= from.
const closing = r => r.to <= r.from ? r.to + 1440 : r.to;

/** What part of someone's day an instant falls in: work, near, night or off (a weekend day). */
export function partOfDay(row, t) {
  const l = local(row.zone, t), end = closing(row);
  const m = l.min < row.from && l.min + 1440 < end ? l.min + 1440 : l.min;
  // the small hours of a night shift belong to the day before
  const wd = m >= 1440 ? (l.wd + 6) % 7 : l.wd;
  const rest = isWeekend(row.cc, wd);
  if (m >= row.from && m < end) return rest ? 'off' : 'work';
  const near = (row.from - l.min + 1440) % 1440 <= 120 || (l.min - end + 2880) % 1440 < 180;
  if (near) return rest ? 'off' : 'near';
  return rest && l.min >= 420 && l.min < 1320 ? 'off' : 'night';
}

/** How far a meeting falls outside someone's working day. */
export function strain(row, t, dur) {
  const a = local(row.zone, t), end = closing(row), len = end - row.from;
  const into = (a.min - row.from + 1440) % 1440;
  const wd = a.min < row.from && a.min + 1440 < end ? (a.wd + 6) % 7 : a.wd;
  const rest = isWeekend(row.cc, wd);
  if (into + dur <= len) return { side: 'in', by: 0, rest, min: a.min };
  const early = (row.from - a.min + 1440) % 1440, late = ((a.min + dur - end) % 1440 + 1440) % 1440;
  const b = (a.min + dur) % 1440;
  const asleep = a.min >= 1320 || a.min < 360 || (b > 0 && b <= 360);
  return early <= late ? { side: 'early', by: early, rest, min: a.min, asleep } : { side: 'late', by: late, rest, min: a.min, asleep };
}

function score(rows, t, dur) {
  let worst = 0, sum = 0, edge = 0;
  for (const r of rows) {
    const s = strain(r, t, dur), c = s.by + (s.asleep ? 240 : 0) + (s.rest ? 900 : 0);
    worst = Math.max(worst, c); sum += c;
    if (!c) {
      const into = (s.min - r.from + 1440) % 1440, left = closing(r) - r.from - into - dur;
      edge += into < 30 ? 6 : 0; edge += left < 30 ? 6 : 0;            // not the first or last half hour
      if (s.min < 780 && s.min + dur > 720) edge += 4;                  // not lunch
    }
  }
  return worst * 2 + sum + edge / 100;
}

/** Up to three good starts on a day, best first, at least an hour apart. */
export function bestTimes(rows, span, dur, notBefore = -Infinity) {
  const all = [];
  for (let t = span.start; t < span.end; t += 30 * MIN) if (t >= notBefore) all.push({ t, score: score(rows, t, dur) });
  all.sort((a, b) => a.score - b.score || a.t - b.t);
  const out = [];
  for (const x of all) {
    if (out.length && out[0].score < 1 && x.score >= 1) break;         // when some times suit everyone, show only those
    if (out.every(o => Math.abs(o.t - x.t) >= HOUR)) out.push(x);
    if (out.length === 3) break;
  }
  return out;
}

/** The stretches of a day when everyone is in working hours. */
export function sharedHours(rows, span, notBefore = -Infinity) {
  const out = [];
  for (let t = span.start; t < span.end; t += 15 * MIN) {
    if (t < notBefore || !rows.every(r => partOfDay(r, t) === 'work')) continue;
    const last = out[out.length - 1];
    if (last && last.end === t) last.end = t + 15 * MIN; else out.push({ start: t, end: t + 15 * MIN });
  }
  return out;
}
export const total = spans => spans.reduce((n, s) => n + (s.end - s.start) / MIN, 0);

/**
 * A weekly meeting held at the same clock time in the first row's city: when does it move for the others?
 * Looks half a year ahead and gives the first move for each row, with the date it moves back.
 */
export function weeklyMoves(rows, t) {
  const home = rows[0], base = local(home.zone, t), moves = [];
  for (const row of rows.slice(1)) {
    const was = local(row.zone, t).min;
    let move = null;
    for (let w = 1; w <= 30; w++) {
      const at = instant(home.zone, addDays(dateOf(base), 7 * w), base.min).t, now = local(row.zone, at);
      if (!move && now.min !== was) move = { row, was, now: now.min, from: local(home.zone, at), back: null };
      else if (move && now.min === was) { move.back = local(home.zone, at); break; }
      else if (move && now.min !== move.now) break;
    }
    if (move) moves.push(move);
  }
  return moves;
}

/* ---------- places ---------- */

export const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’'`.]/g, '').replace(/ı/g, 'i').replace(/ø/g, 'o').replace(/ł/g, 'l').replace(/ß/g, 'ss').replace(/æ/g, 'ae').replace(/đ/g, 'd').replace(/[^a-z0-9+:]+/g, ' ').trim();

// Named zones. [id, label, zone, words people type, { word: the exact offset it means }, short names shared with another place]
const ZONES = [
  ['zpt', 'Pacific Time', 'America/Los_Angeles', 'pt pst pdt|pacific|pacific time|west coast', { pst: -480, pdt: -420 }],
  ['zmt', 'Mountain Time', 'America/Denver', 'mt mst mdt|mountain time', { mst: -420, mdt: -360 }],
  ['zct', 'Central Time', 'America/Chicago', 'ct cst cdt|central time', { cst: -360, cdt: -300 }],
  ['zet', 'Eastern Time', 'America/New_York', 'et est edt|eastern|eastern time|east coast', { est: -300, edt: -240 }],
  ['zak', 'Alaska Time', 'America/Anchorage', 'akst akdt|alaska time', { akst: -540, akdt: -480 }],
  ['zhi', 'Hawaii Time', 'Pacific/Honolulu', 'hst|hawaii time', { hst: -600 }],
  ['zat', 'Atlantic Time', 'America/Halifax', 'ast adt|atlantic time', { ast: -240, adt: -180 }],
  ['znf', 'Newfoundland Time', 'America/St_Johns', 'nst ndt|newfoundland time', { nst: -210, ndt: -150 }],
  ['zutc', 'UTC', 'fixed:0', 'utc z|zulu|coordinated universal time'],
  ['zgmt', 'GMT', 'fixed:0', 'gmt|greenwich mean time'],
  ['zuk', 'UK time', 'Europe/London', 'bst|uk time|british time|british summer time', { bst: 60 }],
  ['zie', 'Irish time', 'Europe/Dublin', 'irish time|irish standard time'],
  ['zwe', 'Western European Time', 'Europe/Lisbon', 'wet west|western european time', { wet: 0, west: 60 }],
  ['zce', 'Central European Time', 'Europe/Berlin', 'cet cest|central european time', { cet: 60, cest: 120 }],
  ['zee', 'Eastern European Time', 'Europe/Athens', 'eet eest|eastern european time', { eet: 120, eest: 180 }],
  ['zmsk', 'Moscow Time', 'Europe/Moscow', 'msk|moscow time', { msk: 180 }],
  ['zil', 'Israel Time', 'Asia/Jerusalem', 'idt|israel time|israel standard time', { idt: 180 }],
  ['zar', 'Arabia Time', 'Asia/Riyadh', 'arabia time|arabian standard time|arabia standard time'],
  ['zgst', 'Gulf Time', 'Asia/Dubai', 'gst|gulf time|gulf standard time', { gst: 240 }],
  ['zpk', 'Pakistan Time', 'Asia/Karachi', 'pkt|pakistan standard time', { pkt: 300 }],
  ['zin', 'India Time', 'Asia/Kolkata', 'ist|india time|india standard time|indian standard time|indian time', { ist: 330 }],
  ['znp', 'Nepal Time', 'Asia/Kathmandu', 'npt|nepal time', { npt: 345 }],
  ['zbd', 'Bangladesh Time', 'Asia/Dhaka', 'bangladesh time|bangladesh standard time'],
  ['zict', 'Indochina Time', 'Asia/Bangkok', 'ict|indochina time', { ict: 420 }],
  ['zwib', 'Western Indonesia Time', 'Asia/Jakarta', 'wib', { wib: 420 }],
  ['zcn', 'China Time', 'Asia/Shanghai', 'china time|china standard time|beijing time'],
  ['zhk', 'Hong Kong Time', 'Asia/Hong_Kong', 'hkt|hong kong time', { hkt: 480 }],
  ['zsg', 'Singapore Time', 'Asia/Singapore', 'sgt|singapore time', { sgt: 480 }],
  ['zph', 'Philippine Time', 'Asia/Manila', 'pht phst|philippine time|philippine standard time', { pht: 480, phst: 480 }],
  ['zjp', 'Japan Time', 'Asia/Tokyo', 'jst|japan time|japan standard time', { jst: 540 }],
  ['zkr', 'Korea Time', 'Asia/Seoul', 'kst|korea time', { kst: 540 }],
  ['zaw', 'Western Australia Time', 'Australia/Perth', 'awst', { awst: 480 }],
  ['zac', 'Central Australia Time', 'Australia/Adelaide', 'acst acdt', { acst: 570, acdt: 630 }],
  ['zae', 'Eastern Australia Time', 'Australia/Sydney', 'aest aedt aet', { aest: 600, aedt: 660 }],
  ['znz', 'New Zealand Time', 'Pacific/Auckland', 'nzst nzdt nzt', { nzst: 720, nzdt: 780 }],
  ['zbr', 'Brasília Time', 'America/Sao_Paulo', 'brt|brasilia time', { brt: -180 }],
  ['zag', 'Argentina Time', 'America/Argentina/Buenos_Aires', 'art|argentina time', { art: -180 }],
  ['zcu', 'Cuba Time', 'America/Havana', 'cuba time'],
  ['zwa', 'West Africa Time', 'Africa/Lagos', 'wat|west africa time', { wat: 60 }],
  ['zca', 'Central Africa Time', 'Africa/Maputo', 'cat|central africa time', { cat: 120 }],
  ['zsa', 'South Africa Time', 'Africa/Johannesburg', 'sast|south africa time', { sast: 120 }],
  ['zea', 'East Africa Time', 'Africa/Nairobi', 'eat|east africa time', { eat: 180 }],
];
const SHARED = { ist: ['zin', 'zil', 'zie'], cst: ['zct', 'zcn', 'zcu'], bst: ['zuk', 'zbd'], ast: ['zat', 'zar'], };
function usualName(zone, o) { for (const z of ZONES) if (z[2] === zone && z[4]) for (const w in z[4]) if (z[4][w] === o) return w.toUpperCase(); return ''; }
const ZONE_CC = { pt: 'US', mt: 'US', ct: 'US', et: 'US', il: 'IL', ar: 'SA', bd: 'BD' };

const ALIASES = {
  nyc: 5128581, 'new york city': 5128581, 'new york ny': 5128581, sf: 5391959, 'san fran': 5391959, 'bay area': 5391959, 'silicon valley': 5392171, la: 5368361, dc: 4140963, 'washington dc': 4140963, 'washington d c': 4140963, philly: 4560349, vegas: 5506956,
  bangalore: 1277333, bombay: 1275339, calcutta: 1275004, madras: 1264527, gurgaon: 1270642, saigon: 1566083, hcmc: 1566083, kiev: 703448, peking: 1816670, rangoon: 1298824, 'nur sultan': 1526273, bengaluru: 1277333,
  cologne: 2886242, geneva: 2660646, 'st petersburg': 498817, 'saint petersburg': 498817, cdmx: 3530597, 'mexico df': 3530597, kl: 1735161, hk: 1819729, 'tel aviv': 293397, gothenburg: 2711537, seville: 2510911, hague: 2747373, 'the hague': 2747373, macau: 1821274,
};
const COUNTRY_WORDS = { usa: 'US', 'united states of america': 'US', america: 'US', uk: 'GB', 'great britain': 'GB', britain: 'GB', uae: 'AE', emirates: 'AE', holland: 'NL', korea: 'KR', turkey: 'TR', turkiye: 'TR', 'czech republic': 'CZ', 'ivory coast': 'CI', burma: 'MM' };
const NATIONS = { england: 2643743, scotland: 2650225, wales: 2653822, 'northern ireland': 2655984 };

/**
 * Look places up by name. data is cities.json: { tz: [...], adm: { "US.CA": "California" }, c: "id|name|cc|adm|tz|pop|lat|lon\n..." },
 * biggest cities first.
 */
export function makePlaces(data, now = Date.now()) {
  const cities = [], byName = new Map(), byId = new Map(), country = {}, region = new Map(), zoneMain = new Map(), zonesOf = {};
  let names; try { names = new Intl.DisplayNames(['en'], { type: 'region' }); } catch (e) { names = { of: c => c }; }
  const push = (map, k, v) => { const a = map.get(k); if (a) a.push(v); else map.set(k, [v]); };
  for (const line of data.c.split('\n')) {
    const [id, name, cc, adm, tz, pop, lat, lon] = line.split('|');
    const p = { id, name, cc, zone: data.tz[tz], pop: +pop, lat: +lat, lon: +lon, adm: data.adm[cc + '.' + adm] || '', code: adm, key: plain(name) };
    cities.push(p); byId.set(id, p); push(byName, p.key, p);
    if (!country[cc]) country[cc] = names.of(cc) || cc;
    if (!zoneMain.has(p.zone)) zoneMain.set(p.zone, p);
    (zonesOf[cc] ||= new Map()).set(p.zone, (zonesOf[cc].get(p.zone) || 0) + p.pop);
    if (p.adm) { const k = cc + '.' + adm; let r = region.get(k); if (!r) region.set(k, r = { cc, code: adm, name: p.adm, key: plain(p.adm), pop: 0, zones: new Map() }); r.pop += p.pop; r.zones.set(p.zone, (r.zones.get(p.zone) || 0) + p.pop); }
  }
  for (const c of cities) c.where = c.cc === 'US' || c.cc === 'CA' || c.cc === 'AU' ? c.adm || country[c.cc] : country[c.cc];

  const top = m => [...m].sort((a, b) => b[1] - a[1])[0][0];
  const zones = ZONES.map(([id, name, zone, words, exact = {}]) => ({ id, name, zone, where: '', cc: ZONE_CC[id.slice(1)] || (zoneMain.get(zone) || {}).cc || '', words: words.split('|').flatMap((w, i) => i ? [w] : w.split(' ').length > 1 && w.split(' ').every(x => x.length < 5) ? w.split(' ') : [w]), exact, kind: 'zone' }));
  const zoneWord = new Map();
  for (const z of zones) { byId.set(z.id, z); for (const w of z.words) if (!zoneWord.has(w)) zoneWord.set(w, z); zoneWord.set(plain(z.name), z); }

  // Whole countries and states. One with several clocks gives one entry for each.
  const areas = [];
  const probe = [Date.UTC(new Date(now).getUTCFullYear(), 0, 15), Date.UTC(new Date(now).getUTCFullYear(), 6, 15)];
  for (const cc in zonesOf) {
    const kinds = new Map();
    for (const [z, pop] of [...zonesOf[cc]].sort((a, b) => b[1] - a[1])) { const k = probe.map(t => offsetAt(z, t)).join(); const e = kinds.get(k); if (e) e.pop += pop; else kinds.set(k, { zone: z, pop }); }
    const list = [...kinds.values()].sort((a, b) => b.pop - a.pop).filter((e, i, all) => !i || e.pop * 100 > all[0].pop);
    list.slice(0, 6).forEach((e, i) => { const main = cities.find(c => c.cc === cc && c.zone === e.zone); areas.push({ id: 'c' + cc + (i || ''), name: country[cc], where: list.length > 1 ? main.name + ' time' : 'Country', cc, zone: e.zone, key: plain(country[cc]), kind: 'area', pop: e.pop, part: i, many: list.length }); });
  }
  for (const r of region.values()) areas.push({ id: 'r' + r.cc + String(r.code).replace(/[^A-Za-z0-9]/g, ''), name: r.name, where: country[r.cc], cc: r.cc, zone: top(r.zones), key: r.key, kind: 'area', pop: r.pop, part: 0, many: 1, region: true });
  for (const a of areas) if (!byId.has(a.id)) byId.set(a.id, a);
  const areaByName = new Map();
  for (const a of [...areas].sort((x, y) => x.part - y.part || y.pop - x.pop)) push(areaByName, a.key, a);
  for (const w in COUNTRY_WORDS) { const a = areas.find(x => x.id === 'c' + COUNTRY_WORDS[w]); if (a) byNameAdd(w, a); }
  function byNameAdd(w, a) { push(areaByName, w, a); }

  function fixed(word) {
    const m = /^(?:utc|gmt)\s*([+\-−])\s*(\d{1,2})(?::?(\d{2}))?$/.exec(word);
    if (!m) return null;
    const o = (m[1] === '+' ? 1 : -1) * (+m[2] * 60 + +(m[3] || 0));
    if (Math.abs(o) > 840) return null;
    return offsetPlace(o);
  }
  function offsetPlace(o) { return { id: 'o' + (o < 0 ? 'm' : 'p') + String(Math.abs(o)).padStart(3, '0'), name: offsetText(o), where: 'Fixed offset', cc: '', zone: 'fixed:' + o, kind: 'zone', exact: {} }; }

  function qualified(words) {                      // "portland maine", "london ontario", "paris texas"
    for (let k = words.length - 1; k > 0; k--) {
      const name = words.slice(0, k).join(' '), q = words.slice(k).join(' ');
      const list = byName.get(name) || (ALIASES[name] ? [byId.get(String(ALIASES[name]))] : []);
      const hit = list.filter(Boolean).find(c => plain(c.adm) === q || (c.code || '').toLowerCase() === q || c.cc.toLowerCase() === q || plain(country[c.cc]) === q || COUNTRY_WORDS[q] === c.cc);
      if (hit) return hit;
    }
    return null;
  }

  /** One name to one place, or null. alternatives holds others it could mean. */
  function resolve(text, choice = {}) {
    const raw = text.trim(), f = fixed(raw.toLowerCase());
    if (f) return { place: f, alternatives: [] };
    let key = plain(raw).replace(/^(the|city of) /, '').replace(/ (time|time zone|timezone)$/, m => zoneWord.has(plain(raw)) ? m : '');
    if (!key) return null;
    if (choice[key]) return { place: byId.get(choice[key]), alternatives: [], chosen: true, key };
    if (zoneWord.has(key)) {
      const z = zoneWord.get(key);
      return { place: z, word: key, key, alternatives: (SHARED[key] || []).filter(i => i !== z.id).map(i => byId.get(i)) };
    }
    if (ALIASES[key] && byId.has(String(ALIASES[key]))) return { place: byId.get(String(ALIASES[key])), alternatives: [], key };
    if (NATIONS[key]) { const c = byId.get(String(NATIONS[key])); return { place: { ...c, id: c.id }, alternatives: [], key }; }
    const c = byName.get(key), a = areaByName.get(key);
    if (c && a && a[0].pop > c[0].pop * 3 && !(a[0].region && a[0].cc === c[0].cc)) return area(a, key);   // "Georgia", "Mexico"
    if (c) return { place: c[0], key, alternatives: c.slice(1).filter(x => x.zone !== c[0].zone && (x.pop >= 300 || x.pop >= Math.max(50, c[0].pop / 12))).slice(0, 2) };
    if (a) return area(a, key);
    const q = qualified(key.split(' '));
    return q ? { place: q, alternatives: [], key } : null;
  }
  function area(a, key) {
    const first = a[0], parts = first.many > 1 ? areas.filter(x => x.cc === first.cc && !x.region) : [first];
    const other = a.filter(x => x.cc !== first.cc || x.region !== first.region);
    return { place: first, key, alternatives: [...other.filter(x => !x.part).slice(0, 1), ...parts.slice(1)].slice(0, 3) };
  }

  /** Suggestions while typing, best first. */
  function suggest(text, max = 7) {
    const key = plain(text), out = [], seen = new Set();
    const add = p => {
      if (!p || seen.has(p.id) || out.length >= max) return;
      if (out.some(o => o.zone === p.zone && o.cc === p.cc && o.kind !== 'zone' && plain(o.name) === plain(p.name))) return;   // a city and the state named after it
      seen.add(p.id); out.push(p);
    };
    const f = fixed(text.trim().toLowerCase()); if (f) return [f];
    if (!key) return out;
    if (SHARED[key]) SHARED[key].forEach(i => add(byId.get(i)));
    if (ALIASES[key]) add(byId.get(String(ALIASES[key])));
    zoneWord.has(key) && add(zoneWord.get(key));
    const exactArea = areaByName.get(key) || [], exactCity = (byName.get(key) || []).filter(c => key.length > 4 || c.pop > 300);
    [...exactArea.filter(a => !a.region || a.pop > (exactCity[0]?.pop || 0)), ...exactCity.slice(0, 4), ...exactArea].sort((x, y) => (y.pop || 0) - (x.pop || 0)).forEach(p => { add(p); if (p.many > 1) areas.filter(x => x.cc === p.cc && !x.region).forEach(add); });
    if (key.length > 1) {
      if (key.length > 2) for (const w in ALIASES) if (w.startsWith(key) && byId.has(String(ALIASES[w]))) add(byId.get(String(ALIASES[w])));
      const pre = [];
      for (const c of cities) if (c.key.startsWith(key)) { pre.push(c); if (pre.length > 11) break; }
      for (const a of areas) if (a.part === 0 && a.key.startsWith(key)) pre.push(a);
      const weight = p => p.pop * (p.region ? 0.2 : 1); pre.sort((x, y) => weight(y) - weight(x));   // cities before the regions named after them
      if (key.length > 2) pre.splice(1, 0, ...zones.filter(z => plain(z.name).startsWith(key)).slice(0, 2));
      pre.forEach(add);
      const q = qualified(key.split(' ')); add(q);
      const w = key.split(' ');
      if (w.length > 1) for (let k = w.length - 1; k > 0; k--) { const list = byName.get(w.slice(0, k).join(' ')), rest = w.slice(k).join(' '); if (list) list.filter(c => plain(c.adm).startsWith(rest) || plain(country[c.cc]).startsWith(rest)).forEach(add); }
      if (key.length > 3 && out.length < 3) for (const c of cities) if ((' ' + c.key).includes(' ' + key)) { add(c); if (out.length >= max) break; }
    }
    return out;
  }

  const same = z => { try { return new Intl.DateTimeFormat('en', { timeZone: z }).resolvedOptions().timeZone; } catch (e) { return z; } };
  /** The visitor's own zone as a place. */
  function forZone(zone) {
    const city = plain(zone.split('/').pop()), hit = (byName.get(city) || []).find(c => c.zone === zone) || zoneMain.get(zone);
    if (hit) return hit;
    const s = same(zone);
    for (const [z, c] of zoneMain) if (same(z) === s) return c;
    if (/^(UTC|Etc\/(UTC|GMT|UCT|Zulu|Universal|Greenwich)|GMT)$/.test(zone)) return byId.get('zutc');
    return { id: '', name: zone.split('/').pop().replace(/_/g, ' '), where: '', cc: '', zone, kind: 'zone', exact: {} };
  }
  function get(id) {
    if (byId.has(id)) return byId.get(id);
    const m = /^o([pm])(\d{3})$/.exec(id); return m && +m[2] <= 840 ? offsetPlace((m[1] === 'm' ? -1 : 1) * +m[2]) : null;
  }
  /** Where the sun is measured for a place: a zone or a country uses its biggest city. */
  const spot = p => p.lat !== undefined ? p : zoneMain.get(p.zone) || null;
  return { cities, get, spot, resolve, suggest, forZone, countryName: cc => country[cc] || '' };
}

/* ---------- reading what people type ---------- */

const MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const DAYS = '(sun(?:day)?|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?)';
const AP = '(am|pm|a\\.m\\.?|p\\.m\\.?|a|p)';
const ONE = '(\\d{1,2})(?:[:.](\\d{2}))?\\s*' + AP + '?';

const toMin = (h, m, ap) => {
  h = +h; m = +(m || 0);
  if (m > 59) return null;
  if (ap) { if (h < 1 || h > 12) return null; return (h % 12 + (ap[0] === 'p' ? 12 : 0)) * 60 + m; }
  return h > 24 || (h === 24 && m) ? null : (h % 24) * 60 + m;
};

/**
 * Read a line like "3pm Tokyo tomorrow", "9:30 IST to PST" or "Berlin and Nairobi on Jan 12".
 * today is the visitor's calendar date. Gives what was found and never guesses silently: unknown holds words it could not place.
 */
export function read(text, places, { today, choice = {}, dayFirst = false } = {}) {
  let s = ' ' + text.toLowerCase().replace(/[–—]/g, '-').replace(/\s+/g, ' ') + ' ';
  const out = { min: null, dur: null, date: null, now: false, places: [], unknown: [], shared: [] };
  const take = (re, fn) => { const m = re.exec(s); if (m && fn(m) !== false) { s = s.slice(0, m.index) + ' | ' + s.slice(m.index + m[0].length); return true; } return false; };

  take(/\b(?:what(?:'?s| is)?(?: the)? time(?: is it| will it be| is)?|what(?:'?s| is)|when(?: is|'s)|convert|find a time|meet(?:ing)?|call)\b/, () => { });
  // offsets first, so "utc+5:30" is not read as a time
  const held = []; s = s.replace(/\b(?:utc|gmt)\s?[+\-−]\s?\d{1,2}(?::?\d{2})?\b/g, m => { held.push(m.replace(/\s/g, '')); return ' qq' + 'x'.repeat(held.length) + ' '; });

  // dates
  const future = (mo, d, y) => {
    if (!y) { y = today.y; if (dayNumber({ y, m: mo, d }) < dayNumber(today)) y++; }
    const ok = addDays({ y, m: mo, d }, 0); if (ok.m !== mo || ok.d !== d) return false; out.date = ok;
  };
  const mon = w => MO.findIndex(x => w.startsWith(x.toLowerCase())) + 1;
  take(/\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/, m => future(+m[2], +m[3], +m[1]))
    || take(new RegExp('\\b' + MONTH + '\\.? (\\d{1,2})(?:st|nd|rd|th)?(?!:|\\d| ?[ap]m)(?:,? (20\\d{2}))?\\b'), m => future(mon(m[1]), +m[2], +m[3]))
    || take(new RegExp('\\b(\\d{1,2})(?:st|nd|rd|th)?(?: of)? ' + MONTH + '\\b(?:,? (20\\d{2}))?'), m => future(mon(m[2]), +m[1], +m[3]))
    || take(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?\b/, m => { const y = m[3] ? +m[3] % 100 + 2000 : 0; const [a, b] = dayFirst || +m[1] > 12 ? [+m[2], +m[1]] : [+m[1], +m[2]]; return a > 12 ? false : future(a, b, y); })
    || take(/\bday after tomorrow\b/, () => { out.date = addDays(today, 2); })
    || take(/\b(?:tomorrow|tmrw|tmr|tomorow|tommorow|tommorrow)\b/, () => { out.date = addDays(today, 1); })
    || take(/\b(?:today|tonight)\b/, () => { out.date = today; });
  if (!out.date) take(new RegExp('\\b(?:(next|this|on|every) )?' + DAYS + '\\b(?! ?paulo)'), m => { const want = WD.findIndex(x => m[2].startsWith(x.toLowerCase())); let n = (want - weekday(today) + 7) % 7; if (!n && m[1] === 'next') n = 7; out.date = addDays(today, n); });
  else take(new RegExp('\\b' + DAYS + '\\b'), () => { });

  // how long
  take(/\b(?:for )?(?:an hour and a half|1½ hours?)\b/, () => { out.dur = 90; })
    || take(/\b(?:for )?(\d+(?:\.\d+)?) ?(?:hours?|hrs?|h)(?: (?:and )?(\d{1,2}) ?(?:minutes?|mins?|m))?\b/, m => { const d = Math.round(+m[1] * 60) + +(m[2] || 0); if (d < 5 || d > 720) return false; out.dur = d; })
    || take(/\b(?:for )?(\d{1,3}) ?(?:-)?(?:minutes?|mins?)\b/, m => { if (+m[1] < 5) return false; out.dur = +m[1]; })
    || take(/\bfor (?:half an hour|a half hour)\b|\bhalf an hour\b/, () => { out.dur = 30; })
    || take(/\bfor an hour\b/, () => { out.dur = 60; });

  // clock times
  const setRange = (a, b) => { out.min = a; const d = (b - a + 1440) % 1440; if (d) out.dur = d; };
  take(new RegExp('(?:\\b(?:from|between|at) )?\\b' + ONE + ' ?(?:-|to|until|till|and) ?' + ONE + '(?![\\w:])'), m => {
    let ap1 = m[3], ap2 = m[6]; if (!ap1 && !ap2 && !(m[2] && m[5])) return false;
    const b = toMin(m[4], m[5], ap2 || (ap1 && +m[4] >= +m[1] % 12 && +m[4] <= 12 ? ap1 : ap1 ? (ap1[0] === 'a' ? 'pm' : 'am') : undefined));
    let a = toMin(m[1], m[2], ap1 || ap2);
    if (a === null || b === null) return false;
    if (!ap1 && ap2 && a > b) a = (a + 720) % 1440;
    setRange(a, b);
  })
    || take(new RegExp('(?:\\b(?:at|from) )?\\b(\\d{1,2})(?:[:.](\\d{2}))?\\s*' + AP + '(?![\\w])'), m => { const v = toMin(m[1], m[2], m[3]); if (v === null) return false; out.min = v; })
    || take(/(?:\bat )?\b(\d{1,2}):(\d{2})\b/, m => { const v = toMin(m[1], m[2]); if (v === null) return false; out.min = v; })
    || take(/(?:\bat )?\b(noon|midday|midnight)\b/, m => { out.min = m[1] === 'midnight' ? 0 : 720; })
    || take(/\b([01]\d|2[0-3])([0-5]\d)(?: ?h(?:rs|ours)?)?\b/, m => { if (/^20[2-4]/.test(m[1] + m[2])) return false; out.min = toMin(m[1], m[2]); })
    || take(/\bat (\d{1,2})\b(?!:)/, m => { const h = +m[1]; if (h > 23) return false; out.min = h > 12 ? h * 60 : ((h % 12) + (h < 7 || h === 12 ? 12 : 0)) * 60; })
    || take(/\bnow\b|\bright now\b/, () => { out.now = true; });

  // what is left is places
  const mine = /^(me|my time|my|here|mine|my city|local|local time|home)$/;
  const join = /\s*(?:\||,|;|&|→|=|>|\/|\s\+\s|\b(?:and|to|in|vs|versus|with|between|for|at|on|from|is|into|time in|plus)\b)\s*/;
  const find = words => {                          // longest name first: "new york london" is two places
    let i = 0; const lost = [];
    while (i < words.length) {
      let hit = null, n = Math.min(4, words.length - i);
      for (; n > 0; n--) {
        const part = words.slice(i, i + n).join(' ');
        if (mine.test(part)) { hit = { mine: true }; break; }
        const h = /^qqx+$/.exec(part); hit = places.resolve(h ? held[part.length - 3] : part, choice);
        if (hit) { hit.typed = h ? held[part.length - 3] : part; break; }
      }
      if (hit) { out.places.push(hit); i += n; } else lost.push(words[i++]);
    }
    if (lost.length) out.unknown.push(lost.join(' '));
  };
  for (const chunk of s.split(join)) {
    const words = (chunk || '').replace(/[?!"()]/g, ' ').replace(/\btime ?zones?\b/g, ' ').trim().split(' ').filter(w => w && !/^(time|the|a|of|oclock|o'clock|please|@|-|→|\.)$/.test(w));
    if (words.length) find(words);
  }
  out.empty = out.min === null && !out.dur && !out.date && !out.now && !out.places.length && !out.unknown.length;
  return out;
}

/* ---------- shared links and calendars ---------- */

const p2 = n => String(n).padStart(2, '0');
export const stamp = t => { const d = new Date(t); return d.getUTCFullYear() + p2(d.getUTCMonth() + 1) + p2(d.getUTCDate()) + 'T' + p2(d.getUTCHours()) + p2(d.getUTCMinutes()) + '00Z'; };

/** Letters, digits and hyphens only: m-<UTC minute>-<length>-<place>[x<from><to> in half hours]-... */
export function pack(rows, t, dur) {
  const s = stamp(t);
  return ['m', s.slice(0, 8) + s.slice(9, 13), dur, ...rows.map(r => r.id + (r.from === 540 && r.to === 1020 ? '' : 'x' + p2(r.from / 30) + p2(r.to / 30)))].join('-');
}
export function unpack(hash, places) {
  const p = hash.replace(/^#/, '').split('-');
  if (p[0] !== 'm' || !/^\d{12}$/.test(p[1]) || !/^\d{1,3}$/.test(p[2])) return null;
  const n = p[1], t = Date.UTC(+n.slice(0, 4), +n.slice(4, 6) - 1, +n.slice(6, 8), +n.slice(8, 10), +n.slice(10, 12));
  const rows = [];
  for (const part of p.slice(3, 13)) {
    const m = /^([A-Za-z0-9]+?)(?:x(\d{2})(\d{2}))?$/.exec(part), place = m && places.get(m[1]);
    if (place) rows.push({ place, from: m[2] ? Math.min(+m[2], 47) * 30 : 540, to: m[3] ? Math.min(+m[3], 48) * 30 : 1020 });
  }
  const dur = Math.min(720, Math.max(5, +p[2]));
  return Number.isFinite(t) && rows.length ? { t, dur, rows } : null;
}

const icsText = s => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');
const fold = line => { let out = '', n = 0; for (const ch of line) { const b = new TextEncoder().encode(ch).length; if (n + b > 73) { out += '\r\n '; n = 1; } out += ch; n += b; } return out; };
export function calendarFile({ t, dur, title, details, link, now = Date.now() }) {
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Daylap//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT',
    'UID:' + stamp(t) + '-' + dur + '-' + now + '@daylap', 'DTSTAMP:' + stamp(now), 'DTSTART:' + stamp(t), 'DTEND:' + stamp(t + dur * MIN),
    'SUMMARY:' + icsText(title), 'DESCRIPTION:' + icsText(details), ...(link ? ['URL:' + link] : []), 'END:VEVENT', 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}
export const googleLink = ({ t, dur, title, details }) => 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(title) + '&dates=' + stamp(t) + '/' + stamp(t + dur * MIN) + '&details=' + encodeURIComponent(details);
