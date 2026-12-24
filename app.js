import * as C from './core.js';

const { MIN, HOUR } = C;
const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

const pageAddress = () => location.origin + location.pathname;
const STORE = 'time-zone-planner-1', MAX = 10;

let P;                       // places
const S = { rows: [], t: 0, dur: 30, date: null, strip: null, h24: false, picked: false, live: false, open: null, guest: null, me: null };

/* ---------- helpers on the state ---------- */
const row = (place, extra) => ({ place, id: place.id, zone: place.zone, cc: place.cc, from: 540, to: 1020, you: false, ...extra });
const axis = () => S.rows[0];
const span = () => C.daySpan(axis().zone, S.date);
const nameOf = r => r.place.name;
const whose = () => axis().you ? 'your time' : 'in ' + nameOf(axis());
const T = min => C.clock(min, S.h24);
const cap = s => s[0].toUpperCase() + s.slice(1);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const short = n => n < 60 ? n + ' min' : C.hoursText(n) + ' h';

function setTime(t, { picked = true, moveDay = true } = {}) {
  S.t = t; S.live = false; if (picked) S.picked = true;
  if (moveDay) { const d = C.dateOf(C.local(axis().zone, t)); if (!C.sameDate(d, S.date)) { S.date = d; keepInStrip(); return render(); } }
  tick();
}
function keepInStrip() {
  const n = C.dayNumber(S.date) - C.dayNumber(S.strip);
  if (n < 0 || n > 6) S.strip = S.date;
}
const todayIn = z => C.dateOf(C.local(z, Date.now()));

/** A start for the day on show: the best one still ahead. */
function suggestStart() {
  const best = C.bestTimes(S.rows, span(), S.dur, Date.now())[0] || C.bestTimes(S.rows, span(), S.dur)[0];
  S.t = best.t;
}
function chooseFirstDay() {
  const z = axis().zone, today = todayIn(z);
  S.strip = today;
  for (let i = 0; i < 7; i++) { S.date = C.addDays(today, i); if (S.date.m === 12 && S.date.d === 25 || S.date.m === 1 && S.date.d === 1) continue; if (C.total(C.sharedHours(S.rows, span(), Date.now())) >= S.dur) return; }
  const quiet = d => C.isWeekend(axis().cc, C.weekday(d)) || (d.m === 12 && d.d === 25) || (d.m === 1 && d.d === 1);   // don't open on Christmas or New Year's Day
  let i = 1; while (i < 7 && quiet(C.addDays(today, i))) i++;
  S.date = C.addDays(today, i);
}

/** Say in words how a time sits with everyone. */
function fit(t) {
  const groups = new Map(); let count = 0;
  for (const r of S.rows) {
    const s = C.strain(r, t, S.dur), l = C.local(r.zone, t);
    const what = s.rest ? C.WDL[l.wd] : s.by && s.asleep ? T(l.min) : s.by ? short(s.by) + ' ' + (s.side === 'early' ? 'early' : 'late') : '';
    if (what) { count++; groups.set(what, [...(groups.get(what) || []), nameOf(r)]); }
  }
  const out = [...groups].map(([what, names]) => what + (names.length > 1 && names.length === S.rows.length ? ' for everyone' : ' in ' + (names.length > 3 ? names.length + ' cities' : listed(names)))); out.count = count;
  return out;
}
const listed = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
const fitText = t => {
  const f = fit(t);
  if (!f.length) return S.rows.length > 1 ? 'Working hours for everyone' : 'Working hours';
  if (f.length < 3) return cap(listed(f));
  const cost = r => { const s = C.strain(r, t, S.dur); return s.by + (s.asleep ? 240 : 0); };
  const worst = S.rows.reduce((a, b) => cost(b) > cost(a) ? b : a);
  return 'Outside hours for ' + f.count + ' of ' + S.rows.length + ', hardest in ' + nameOf(worst) + ' at ' + T(C.local(worst.zone, t).min);
};

/* ---------- daylight ---------- */
/** The sun's height over a city, from its real sunrise and sunset. A bare UTC offset has no place, so it gets an even 6 to 6. */
function heightAt(r, t) {
  if (r.spot === undefined) r.spot = r.zone.startsWith('fixed:') ? null : P.spot(r.place);
  if (r.spot) return C.sunHeight(r.spot.lat, r.spot.lon, t);
  return -45 * Math.cos(C.local(r.zone, t).min / 1440 * 2 * Math.PI);
}
/** When the sun is up over a city during the day on show, as [start, end] pairs. */
function daylight(r, sp) {
  const out = []; let from = null;
  for (let t = sp.start; t <= sp.end; t += 5 * MIN) {
    const up = t < sp.end && heightAt(r, t) > -0.8;
    if (up && from === null) from = t; else if (!up && from !== null) { out.push([from, t]); from = null; }
  }
  return out;
}
/** The page's own sky: what it's like outside for whoever is looking, right now. */
function drawSky() {
  const now = Date.now(), me = { zone: S.me.zone, place: S.me }, h = heightAt(me, now), box = $('sky'), orb = $('orb');
  box.dataset.sky = h > 6 ? 'day' : h > -6 ? 'edge' : 'night';
  // the sun crosses from left to right between this morning's sunrise and this evening's sunset
  const day = C.daySpan(me.zone, todayIn(me.zone)); let up = 0, down = 0;
  for (let t = day.start; t < day.end; t += 5 * MIN) if (heightAt(me, t) > -0.8) { up ||= t; down = t; }
  const p = h > -6 && down > up ? clamp((now - up) / (down - up), 0, 1) : 0.88;
  orb.style.left = 7 + p * 86 + '%'; orb.style.setProperty('--drop', Math.max(0, Math.abs(p - .5) - .3) * 5);
}

/* ---------- drawing ---------- */
function render() {
  if (!S.rows.length) { S.rows = [row(S.me, { you: true })]; }
  drawSky(); drawDays(); drawRows(); tick(); save();
}

function drawDays() {
  const z = axis().zone, box = $('days'); box.textContent = '';
  for (let i = 0; i < 7; i++) {
    const d = C.addDays(S.strip, i), n = C.total(C.sharedHours(S.rows, C.daySpan(z, d))), b = el('button', 'day' + (n && S.rows.length > 1 ? ' good' : ''));
    b.type = 'button'; b.setAttribute('aria-pressed', C.sameDate(d, S.date));
    b.append(el('span', '', C.WD[C.weekday(d)]), el('b', '', (d.d === 1 ? C.MO[d.m - 1] + ' ' : '') + d.d));
    b.setAttribute('aria-label', C.WDL[C.weekday(d)] + ', ' + C.MO[d.m - 1] + ' ' + d.d + (S.rows.length < 2 ? '' : n ? ', ' + C.spanText(n) + ' shared' : ', no shared hours'));
    if (n && S.rows.length > 1) b.title = 'Everyone shares ' + C.spanText(n);
    b.onclick = () => goTo(d);
    box.append(b);
  }
}
/** Another day, same clock time if a time was picked, otherwise that day's best. */
function goTo(d) {
  say([]); const min = C.local(axis().zone, S.t).min; S.date = d; keepInStrip(); S.live = false;
  if (S.picked) S.t = C.instant(axis().zone, d, min).t; else suggestStart();
  render();
}

/** One line under the time: how it sits with people, and a better start if there is one. */
function drawFit() {
  const p = $('fit'), sp = span(), now = Date.now(), from = sp.end > now ? now : -Infinity, l = C.local(axis().zone, S.t), f = fit(S.t);
  p.textContent = '';
  p.append(C.WDL[l.wd] + ', ' + C.MO[l.m - 1] + ' ' + l.d + ', for ', lengthPicker(), '. ');
  if (S.rows.length < 2) { p.append('Add a city to compare.'); return; }
  p.append((f.length ? fitText(S.t) : 'Works for everyone') + '. ');
  if (!f.length || S.guest) return;
  const link = (text, go) => { const b = el('button', 'better', text); b.type = 'button'; b.onclick = go; return b; };
  const best = C.bestTimes(S.rows, sp, S.dur, from)[0];
  if (best && best.t !== S.t) p.append(link((fit(best.t).length ? 'Closest is ' : 'Everyone can do ') + T(C.local(axis().zone, best.t).min), () => { say([]); setTime(best.t); save(); }));
  else for (let i = 0; i < 7; i++) {
    const d = C.addDays(todayIn(axis().zone), i);
    if (C.total(C.sharedHours(S.rows, C.daySpan(axis().zone, d), now)) >= S.dur) { p.append(link(C.WDL[C.weekday(d)] + ' works for everyone', () => { S.picked = false; goTo(d); })); break; }
  }
}

function drawRows() {
  const at = S.rows.indexOf(S.open); $('editor').textContent = ''; if (at >= 0) $('editor').append(editor(S.open, at));
  const sp = span(), len = sp.end - sp.start, pct = t => (t - sp.start) / len * 100 + '%', now = Date.now();
  const list = $('rows'); list.textContent = '';
  S.rows.forEach((r, i) => {
    const li = el('li', 'row'), who = el('button', 'who'), name = el('b', '', nameOf(r));
    who.type = 'button'; who.setAttribute('aria-expanded', S.open === r); who.onclick = () => { S.open = S.open === r ? null : r; drawRows(); tick(); }; who.append(name);
    r.sub = el('span', 'sub'); who.append(r.sub);

    const band = el('div', 'band'), track = el('div', 'track'); r.band = band;
    for (const [a, b] of daylight(r, sp)) { const d = el('div', 'sunup' + (a === sp.start ? ' from' : '') + (b >= sp.end ? ' on' : '')); d.style.left = pct(a); d.style.width = (b - a) / len * 100 + '%'; track.append(d); }
    let lastDay = '';
    for (let t = sp.start; t < sp.end; t += 15 * MIN) {
      const l = C.local(r.zone, t), h = l.min / 60, day = l.y + '-' + l.m + '-' + l.d;
      const newDay = lastDay && day !== lastDay || (!lastDay && l.min === 0);
      if (newDay && t > sp.start) { const m = el('div', 'mid'); m.style.left = pct(t); track.append(m); }
      if (l.min % 180 === 0 && t + 30 * MIN <= sp.end) {
        const x = el('span', 'l' + (newDay ? ' d' : '') + (t === sp.start ? ' first' : ''), newDay ? C.WD[l.wd] : S.h24 ? h : h % 12 || 12);
        x.style.left = pct(t); x.style.width = HOUR / len * 100 + '%'; track.append(x);
      }
      lastDay = day;
    }
    band.append(track);
    r.mark = el('div', 'mark'); const grip = el('div', 'grip'); r.mark.append(grip); 
    r.btn = el('button', i ? 'at' : 'at top'); r.btn.type = 'button'; r.btn.onclick = () => { if (!S.dragged) editTime(r); };
    band.append(r.mark, r.btn);
    if (!i) { r.mark.tabIndex = 0; r.mark.setAttribute('role', 'slider'); r.mark.setAttribute('aria-label', 'Meeting start'); r.mark.setAttribute('aria-valuemin', 0); r.mark.setAttribute('aria-valuemax', Math.round(len / MIN)); r.mark.onkeydown = keys; }
    band.onpointerdown = e => press(e, band);

    const x = el('button', 'x', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Remove ' + nameOf(r)); x.hidden = S.rows.length < 2;
    x.onclick = r.drop = () => { S.open = null; S.sample = false; S.rows.splice(i, 1); if (!i) S.date = C.dateOf(C.local(axis().zone, S.t)); keepInStrip(); if (!S.picked) suggestStart(); render(); $('q').focus({ preventScroll: true }); };
    li.append(who, band, x);
    list.append(li);
  });
}

function editor(r, i) {
  const box = el('div', 'edit');
  const pick = (label, value, set, end) => {
    const l = el('label', '', label), s = el('select');
    for (let m = end ? 30 : 0; m <= (end ? 1440 : 1410); m += 30) { const o = el('option', '', m === 1440 ? 'midnight' : T(m)); o.value = m; s.append(o); }
    s.value = value; s.onchange = () => { set(+s.value); if (!S.picked) suggestStart(); render(); }; l.append(s); return l;
  };
  box.append(pick(nameOf(r) + ' works from', r.from, v => { r.from = v; }), pick('to', r.to, v => { r.to = v; }, true));
  if (i) { const b = el('button', 'soft', 'Move to top'); b.type = 'button'; b.onclick = () => { S.rows.splice(i, 1); S.rows.unshift(r); S.open = null; S.date = C.dateOf(C.local(r.zone, S.t)); S.strip = S.date; render(); }; box.append(b); }
  if (S.rows.length > 1) { const b = el('button', 'soft', 'Remove'); b.type = 'button'; b.setAttribute('aria-label', 'Remove ' + nameOf(r)); b.onclick = () => r.drop(); box.append(b); }
  return box;
}

const who = (r, now) => { r.btn.title = 'Now ' + T(C.local(r.zone, now).min) + (r.zone.startsWith('fixed:') ? '' : ', ' + C.zoneName(r.zone, S.t)); };
/** Everything that changes while dragging. */
function tick() {
  const sp = span(), len = sp.end - sp.start, home = C.local(axis().zone, S.t), now = Date.now();
  const left = clamp((S.t - sp.start) / len * 100, 0, 100), width = Math.min(S.dur * MIN / len * 100, 100 - left);
  S.rows.forEach((r, i) => {
    const l = C.local(r.zone, S.t), gap = l.offset - home.offset, shift = C.dayNumber(l) - C.dayNumber(home);
    r.mark.style.left = left + '%'; r.mark.style.width = width + '%'; r.mark.hidden = S.t >= sp.end || S.t < sp.start;
    const at = r.btn.isConnected ? r.btn : r.band.querySelector('input');
    // the time rides on the slider itself: the first city's above it, with the length, the others' on their own strip
    const text = i ? T(l.min) + (shift ? ' ' + C.WD[l.wd] : '') : C.clockRange(l.min, C.local(r.zone, S.t + S.dur * MIN).min, S.h24);
    r.btn.replaceChildren(el('i', heightAt(r, S.t) > -0.8 ? 'sun' : 'moon'), text); r.btn.hidden = r.mark.hidden;
    const half = i ? (shift ? 78 : 60) : 96;
    at.style.left = `clamp(${half}px, ${left + width / 2}%, calc(100% - ${half}px))`;
    r.btn.setAttribute('aria-label', T(l.min) + ' in ' + nameOf(r) + '. Change it');
    const ahead = i ? (gap ? C.hoursText(Math.abs(gap)) + ' h ' + (gap > 0 ? 'ahead' : 'behind') : 'Same time') : '';
    r.sub.textContent = ahead || (r.you ? 'You' : '');
    who(r, now);
    if (!i) { r.mark.setAttribute('aria-valuenow', Math.round((S.t - sp.start) / MIN)); r.mark.setAttribute('aria-valuetext', T(l.min) + ' ' + whose() + ', ' + fitText(S.t)); }
  });

  const e = C.local(axis().zone, S.t + S.dur * MIN);
  $('big').textContent = C.clockRange(home.min, e.min, S.h24);
  drawFit();
  const moves = S.rows.length > 1 ? C.weeklyMoves(S.rows, S.t) : [];
  $('weekly').hidden = !moves.length || !S.picked;
  if (moves.length && S.picked) {
    // the soonest change, with everyone it touches that day
    const first = Math.min(...moves.map(m => C.dayNumber(m.from))), now1 = moves.filter(m => C.dayNumber(m.from) === first), m0 = now1[0];
    let s = 'If it repeats weekly, the clocks change: from ' + C.dayText(m0.from) + ' it’s ' + listed(now1.slice(0, 4).map(m => T(m.now) + ' in ' + nameOf(m.row))) + '.';
    const soon = now1.filter(m => m.back && C.dayNumber(m.back) - first < 60);
    const back = soon.filter(m => C.sameDate(m.back, soon[0].back));
    if (back.length) s += ' Back to normal' + (back.length < now1.length ? ' in ' + listed(back.map(m => nameOf(m.row))) : '') + ' on ' + C.dayText(back[0].back) + '.';
    $('weekly').textContent = s;
  }
  $('gcal').href = C.googleLink({ t: S.t, dur: S.dur, title: 'Meeting', details: timesText(false) });
  drawGuest();
}

/* ---------- moving the time ---------- */
function press(e, band) {
  if (e.button || e.target.tagName === 'INPUT') return;
  S.dragged = false;
  const sp = span(), len = sp.end - sp.start, box = band.getBoundingClientRect(), step = (box.width < 520 ? 30 : 15) * MIN;
  const at = x => sp.start + (x - box.left) / box.width * len, snapTo = t => sp.start + Math.round((t - sp.start) / step) * step;
  const x0 = e.clientX, y0 = e.clientY, touch = e.pointerType !== 'mouse', grip = e.target.classList.contains('grip');
  const held = e.target.closest('.mark, .at') ? at(x0) - S.t : null;
  let moving = false;
  const place = x => {
    say([]);
    if (grip) { S.dur = clamp(Math.round((at(x) - S.t) / (15 * MIN)) * 15, 15, 480); syncDur(); tick(); return; }
    const raw = at(x);
    const t = held === null || !moving ? sp.start + Math.floor((raw - sp.start) / step) * step : snapTo(raw - held);
    setTime(clamp(t, sp.start, sp.end - 15 * MIN), { moveDay: false });
  };
  if (!touch && held === null) { band.setPointerCapture(e.pointerId); place(x0); }
  const move = v => {
    if (!moving && Math.abs(v.clientX - x0) < 5) return;
    if (!moving) { moving = S.dragged = true; try { band.setPointerCapture(e.pointerId); } catch (x) { } }
    place(v.clientX);
  };
  const end = v => {
    band.removeEventListener('pointermove', move); band.removeEventListener('pointerup', end); band.removeEventListener('pointercancel', end);
    if (v.type === 'pointerup' && touch && !moving && held === null && Math.abs(v.clientY - y0) < 8) place(v.clientX);
    if (grip) { drawDays(); tick(); } save();
  };
  band.addEventListener('pointermove', move); band.addEventListener('pointerup', end); band.addEventListener('pointercancel', end);
}
function keys(e) {
  const by = { ArrowRight: 15, ArrowUp: 15, ArrowLeft: -15, ArrowDown: -15, PageUp: 60, PageDown: -60 }[e.key];
  if (by) { e.preventDefault(); nudge(by, true); }
}
function nudge(min, keepFocus) { say([]); setTime(S.t + min * MIN); save(); if (keepFocus) axis().mark.focus(); }

function editTime(r) {
  const i = el('input'), l = C.local(r.zone, S.t); i.type = 'time'; i.value = C.clock(l.min, true); i.setAttribute('aria-label', 'Time in ' + nameOf(r));
  i.className = r.btn.className.replace('at', 'atin'); i.style.cssText = r.btn.style.cssText; r.btn.replaceWith(i); i.focus(); try { i.showPicker?.(); } catch (e) { }
  let last = i.value;
  const put = () => { if (!i.value || i.value === last) return; last = i.value; const [h, m] = i.value.split(':'); const x = C.instant(r.zone, C.dateOf(C.local(r.zone, S.t)), +h * 60 + +m); S.t = x.t; S.live = false; S.picked = true; };
  const close = () => { if (!i.isConnected) return; put(); i.replaceWith(r.btn); const d = C.dateOf(C.local(axis().zone, S.t)); if (!C.sameDate(d, S.date)) { S.date = d; keepInStrip(); } render(); };
  i.onchange = () => { put(); if (C.sameDate(C.local(axis().zone, S.t), S.date)) tick(); };
  i.onblur = close; i.onkeydown = e => { if (e.key === 'Enter') i.blur(); if (e.key === 'Escape') { i.value = last; i.blur(); } };
}

/* ---------- typing ---------- */
const dayFirst = (() => { try { return new Intl.DateTimeFormat(undefined, { month: 'numeric', day: 'numeric' }).formatToParts(0).find(p => p.type !== 'literal').type === 'day'; } catch (e) { return false; } })();
let options = [], active = 0, choice = {};

const parse = text => C.read(text, P, { today: todayIn(S.me.zone), choice, dayFirst });
/** Work out what a line would do, without doing it. */
function plan(text) {
  const r = parse(text); if (r.empty) return null;
  const places = r.places.map(h => h.mine ? { place: S.me, you: true } : { place: h.place, hit: h });
  const out = { r, places, text };
  if (r.min !== null || r.now) {
    const ref = places[0] ? places[0].place : (S.rows.find(x => x.you) || axis()).place; out.ref = ref;
    if (r.now) out.t = Math.floor(Date.now() / (15 * MIN)) * 15 * MIN;
    else if (r.date) { const x = C.instant(ref.zone, r.date, r.min); out.t = x.t; out.kind = x.kind; }
    else {                                        // no date typed: the one that lands on the day on show
      const sp = span(), base = C.dateOf(C.local(ref.zone, sp.start));
      for (let i = -1; i < 3; i++) { const x = C.instant(ref.zone, C.addDays(base, i), r.min); if (x.t >= sp.start && x.t < sp.end) { out.t = x.t; out.kind = x.kind; break; } }
      if (out.t === undefined) out.t = C.instant(ref.zone, base, r.min).t;
    }
  }
  return out;
}
function planWords(p) {
  if (p.t !== undefined) {
    const l = C.local(p.ref.zone, p.t), others = p.places.slice(1).map(x => x.place), to = others.length ? others : [axis().place];
    const a = T(l.min) + ' ' + C.dayText(l) + ' in ' + p.ref.name;
    const b = to.filter(x => x.id !== p.ref.id).map(x => { const m = C.local(x.zone, p.t); return T(m.min) + (C.sameDate(m, l) ? '' : ' ' + C.dayText(m)) + ' in ' + x.name; });
    return { a, b: listed(b) };
  }
  const bits = [];
  if (p.places.length) bits.push('Add ' + listed(p.places.map(x => x.place.name)));
  if (p.r.date) bits.push((bits.length ? 'on ' : 'Go to ') + C.dayText(p.r.date));
  if (p.r.dur) bits.push((bits.length ? 'for ' : 'Set the length to ') + C.spanText(p.r.dur));
  return { a: bits.join(' '), b: '' };
}
function openList() {
  const text = $('q').value, list = $('list'); options = []; list.textContent = '';
  if (!text.trim() || !P) return closeList();
  const p = plan(text), wordy = p && (p.t !== undefined || p.r.date || p.r.dur || p.places.length > 1) && (p.places.length || p.t !== undefined || p.r.date || p.r.dur) && !p.r.unknown.length;
  if (wordy) options.push({ go: () => run(text), plan: planWords(p) });
  if (!wordy || p.places.length < 2 && p.t === undefined) for (const x of P.suggest(text)) options.push({ go: () => { choice = {}; add([{ place: x }]); echoAdded(x); }, place: x });
  if (!options.length && p && p.places.length) options.push({ go: () => run(text), plan: planWords(p) });
  if (!options.length) { const li = el('li', '', 'Nothing by that name yet. Try the nearest big city.'); li.setAttribute('role', 'option'); li.setAttribute('aria-selected', false); list.append(li); }
  options.forEach((o, i) => {
    const li = el('li', o.plan ? 'plan' : ''); li.id = 'opt' + i; li.setAttribute('role', 'option');
    const left = el('span');
    if (o.plan) { left.append(el('b', '', o.plan.a)); if (o.plan.b) { left.append(el('br')); left.append('is ' + o.plan.b); } li.append(left); }
    else { left.append(el('b', '', o.place.name)); if (o.place.where) left.append(el('small', '', o.place.where)); li.append(left, el('span', 't', T(C.local(o.place.zone, Date.now()).min) + ' now')); }
    li.onpointerdown = e => e.preventDefault(); li.onclick = () => take(i); li.onpointerenter = e => { if (e.pointerType === 'mouse') mark(i); };
    list.append(li);
  });
  list.hidden = false; $('q').setAttribute('aria-expanded', true); mark(0);
}
function mark(i) { active = i; [...$('list').children].forEach((li, n) => { li.setAttribute('aria-selected', n === i); if (n === i) li.scrollIntoView({ block: 'nearest' }); }); if (options.length) $('q').setAttribute('aria-activedescendant', 'opt' + i); else $('q').removeAttribute('aria-activedescendant'); }
function closeList() { $('list').hidden = true; $('q').setAttribute('aria-expanded', false); $('q').removeAttribute('aria-activedescendant'); }
function take(i) { const o = options[i]; if (!o) return; closeList(); $('q').value = ''; o.go(); }

function add(places) {
  if (S.sample) { S.sample = false; if (places.some(p => !p.you)) S.rows = S.rows.filter(r => r.you); }   // the example cities make way for real ones
  let full = false, n = 0;
  for (const { place, you } of places) {
    if (you && S.rows.some(r => r.you)) continue;
    if (S.rows.some(r => r.id === place.id || (place.kind === 'zone' && r.zone === place.zone))) continue;   // "PST" is already there if Los Angeles is
    if (S.rows.length >= MAX) { full = true; continue; }
    S.rows.push(row(place, { you: !!you || place.id === S.me.id })); n++;
  }
  if (n && !S.picked) { if (!S.live) { suggestStart(); } }
  render(); return full;
}
function say(lines) { const box = $('echo'); box.textContent = ''; lines.forEach(l => box.append(l)); box.hidden = !lines.length; }
const line = (cls, ...parts) => { const p = el('p', cls); p.append(...parts); return p; };
function echoAdded(x) { say(S.rows.length > MAX - 1 && !S.rows.some(r => r.id === x.id) ? [line('', 'That’s ten places, the most that fit.')] : []); }

function run(text) {
  const p = plan(text); if (!p) return;
  if (p.r.dur) { S.dur = clamp(p.r.dur, 5, 720); syncDur(); }
  if (p.t !== undefined) { S.t = p.t; S.picked = true; S.live = false; S.date = C.dateOf(C.local(axis().zone, p.t)); keepInStrip(); }
  else if (p.r.date) { S.date = p.r.date; keepInStrip(); if (S.picked) S.t = C.instant(axis().zone, S.date, C.local(axis().zone, S.t).min).t; else suggestStart(); }
  const full = add(p.places), lines = [];
  if (p.t !== undefined) { const w = planWords(p); lines.push(line('', el('b', '', w.a), w.b ? ' is ' + w.b + '.' : '.')); }
  for (const { place, hit } of p.places) {
    if (!hit) continue;
    if (hit.alternatives.length) {
      const n = line('note', cap(hit.typed.length < 5 && place.kind === 'zone' ? hit.typed.toUpperCase() : place.name) + (place.kind === 'zone' ? ' is read as ' + place.name + '.' : ' here means ' + place.name + ', ' + (place.where || P.countryName(place.cc)) + '.') + ' Meant another?');
      for (const a of hit.alternatives) { const b = el('button', 'alt', place.kind === 'zone' || a.kind === 'area' && a.name !== place.name ? a.name : a.where || a.name); b.type = 'button'; b.onclick = () => { S.rows = S.rows.filter(r => r.id !== place.id || r.you); choice = { ...choice, [hit.key]: a.id }; run(text); }; n.append(b); }
      lines.push(n);
    }
    // "EST" in July, or "GMT" for London in summer
    const strict = place.exact && place.exact[hit.word], at = p.t ?? S.t, real = C.offsetAt(place.zone, at);
    if (strict !== undefined && strict !== real) lines.push(line('note', hit.word.toUpperCase() + ' isn’t in use on that date. This uses ' + place.name + ' as people keep it then, ' + C.zoneName(place.zone, at) + '.'));
    if (place.id === 'zgmt' && C.offsetAt('Europe/London', at)) lines.push(line('note', 'London is an hour ahead of GMT on that date. If you meant UK time, add London.'));
  }
  if (p.kind === 'gap') lines.push(line('note', 'Clocks jump forward that night in ' + p.ref.name + ', so ' + T(p.r.min) + ' never happens. This is the time an hour on.'));
  if (p.kind === 'twice') lines.push(line('note', 'Clocks go back that night in ' + p.ref.name + ', so ' + T(p.r.min) + ' happens twice. This is the first one.'));
  if (p.r.unknown.length) lines.push(line('note', 'I couldn’t place “' + p.r.unknown.join('”, “') + '”. Try the nearest big city.'));
  if (full) lines.push(line('note', 'That’s ten places, the most that fit.'));
  say(lines);
}

/* ---------- sending it ---------- */
const shareLink = () => pageAddress() + '#' + C.pack(S.rows, S.t, S.dur);
function timesText(link) {
  const home = C.local(axis().zone, S.t);
  const lines = S.rows.map(r => { const a = C.local(r.zone, S.t), b = C.local(r.zone, S.t + S.dur * MIN); return C.clockRange(a.min, b.min, S.h24) + (C.sameDate(a, home) ? '' : ' ' + C.dayText(a)) + ', ' + nameOf(r) + (r.zone.startsWith('fixed:') ? '' : ' (' + C.zoneName(r.zone, S.t) + ')'); });
  return [C.WDL[home.wd] + ', ' + C.MO[home.m - 1] + ' ' + home.d + ', ' + home.y, ...lines, ...(link ? [shareLink()] : [])].join('\n');
}
async function copy(text, done) {
  $('manual').hidden = true;
  try { await navigator.clipboard.writeText(text); $('said').textContent = done; }
  catch (e) { const m = $('manual'); m.value = text; m.hidden = false; m.focus(); m.select(); $('said').textContent = 'Copy this:'; }
}
async function calendarFile() {
  $('cal').open = false;
  const data = C.calendarFile({ t: S.t, dur: S.dur, title: 'Meeting', details: timesText(false), link: pageAddress().startsWith('https://') ? shareLink() : '' }), filename = 'meeting.ics';
  const a = el('a'); a.href = URL.createObjectURL(new Blob([data], { type: 'text/calendar' })); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/* ---------- opening someone's link ---------- */
function openShared(x, me) {
  const back = { rows: S.rows, t: S.t, dur: S.dur, date: S.date, strip: S.strip, picked: S.picked, me: S.me };
  S.me = me; S.sample = false;
  S.rows = x.rows.map(r => row(r.place, { from: r.from, to: r.to }));
  const mine = S.rows.findIndex(r => r.zone === me.zone);
  if (mine >= 0) { const [r] = S.rows.splice(mine, 1); r.you = true; S.rows.unshift(r); } else S.rows.unshift(row(me, { you: true }));
  S.t = x.t; S.dur = x.dur; S.picked = true; S.live = false; S.open = null; S.date = C.dateOf(C.local(me.zone, x.t)); S.strip = S.date;
  S.guest = { back, t: x.t, dur: x.dur, zone: me.zone, name: nameOf(axis()) }; S.guest.details = timesText(false); syncDur(); say([]); render(); scrollTo({ top: 0 });
}
function drawGuest() {
  const g = $('guest'); g.hidden = !S.guest; $('intro').hidden = !!S.guest;
  if (!S.guest) return;
  const G = S.guest, a = C.local(G.zone, G.t), b = C.local(G.zone, G.t + G.dur * MIN);
  g.textContent = '';
  g.append(el('p', 'big', C.clockRange(a.min, b.min, S.h24) ), el('p', '', C.WDL[a.wd] + ', ' + C.MO[a.m - 1] + ' ' + a.d + ', your time in ' + G.name));
  const acts = el('div', 'acts'), cal = el('a', 'main', 'Add to Google Calendar'); cal.href = C.googleLink({ t: G.t, dur: G.dur, title: 'Meeting', details: G.details }); cal.target = '_blank'; cal.rel = 'noopener'; acts.append(cal);
  g.append(acts);
}
/* ---------- keeping it ---------- */
const state = () => { const s = S.guest ? { ...S, ...S.guest.back } : S; return { v: 1, rows: s.rows.map(r => [r.id, r.from, r.to, r.you ? 1 : 0]), dur: s.dur, h24: S.h24, t: s.t, picked: s.picked, q: $('q').value, sample: !!S.sample }; };
function save() { if (S.guest || S.sample || !P) return; try { const { rows, dur, h24 } = state(); localStorage.setItem(STORE, JSON.stringify({ rows, dur, h24 })); } catch (e) { } }
function restore(d) {
  if (!d || !Array.isArray(d.rows)) return false;
  const rows = d.rows.map(([id, from, to, you]) => { const place = you ? S.me : P.get(String(id)); return place && row(place, { from: +from, to: +to, you: !!you }); }).filter(Boolean);
  if (!rows.length) return false;
  S.rows = rows; S.dur = clamp(+d.dur || 30, 5, 720); if (typeof d.h24 === 'boolean') S.h24 = d.h24; return true;
}

function syncDur() { }
/** The meeting length, kept inside the sentence that uses it. */
function lengthPicker() {
  const s = el('select', 'inline'); s.setAttribute('aria-label', 'Meeting length');
  for (const m of [...new Set([15, 30, 45, 60, 90, 120, S.dur])].sort((a, b) => a - b)) { const o = el('option', '', C.spanText(m)); o.value = m; s.append(o); }
  s.value = S.dur; s.onchange = () => { S.dur = +s.value; if (!S.picked) suggestStart(); render(); }; return s;
}
function setClock(h24) { S.h24 = h24; $('h24').textContent = h24 ? '12-hour clock' : '24-hour clock'; }

/* ---------- start ---------- */
function wire() {
  $('h24').onclick = () => { setClock(!S.h24); render(); };
  $('prev').onclick = () => { S.strip = C.addDays(S.strip, -7); goTo(C.addDays(S.date, -7)); }; $('next').onclick = () => { S.strip = C.addDays(S.strip, 7); goTo(C.addDays(S.date, 7)); };
  $('copy').onclick = () => copy(timesText(true), 'Copied, with everyone’s local time and a link.');
  $('ics').onclick = calendarFile;
  const q = $('q');
  q.oninput = () => { choice = {}; openList(); }; q.onfocus = () => { if (q.value) openList(); }; q.onblur = () => setTimeout(closeList, 120);
  q.onkeydown = e => {
    if (e.key === 'Enter') { e.preventDefault(); if ($('list').hidden) openList(); if (options.length) take(active); else if (q.value.trim()) { run(q.value); closeList(); } }
    else if (e.key === 'Escape') closeList();
    else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && options.length) { e.preventDefault(); mark((active + (e.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length); }
  };
  $('gcal').onclick = () => { $('cal').open = false; };
  document.addEventListener('pointerdown', e => { if (!$('cal').contains(e.target)) $('cal').open = false; });
  addEventListener('hashchange', fromHash); addEventListener('resize', () => { if (!document.querySelector('.atin')) tick(); });
  setInterval(() => { if (!document.hidden && !document.querySelector('.atin, .inline:focus')) { if (S.live) { const t = Math.floor(Date.now() / (15 * MIN)) * 15 * MIN; if (t !== S.t) { S.t = t; render(); return; } } drawSky(); tick(); } }, 30000);
}
function fromHash() { const x = C.unpack(location.hash, P); if (x) openShared(x, S.guest?.back.me || S.me); return !!x; }

async function start() {
  const res = await fetch('cities.json'); P = C.makePlaces(await res.json());
  let zone = 'UTC'; try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone || zone; } catch (e) { }
  S.me = P.forZone(zone);
  let h24 = false; try { h24 = !new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hour12; } catch (e) { }
  S.h24 = h24;
  let kept = null; try { kept = JSON.parse(localStorage.getItem(STORE)); } catch (e) { }
  if (!restore(kept)) {
    S.rows = [row(S.me, { you: true })];
    // open with two more cities that share an hour or more with this one
    const day = C.addDays(todayIn(S.me.zone), 7); let wed = day; while (C.weekday(wed) !== 3) wed = C.addDays(wed, 1);
    for (const id of ['2643743', '5128581', '2950159', '3448439', '1277333', '1880252', '1850147', '2147714']) {
      const p = P.get(id); if (!p || S.rows.length > 1 || p.zone === S.me.zone) continue;
      const more = [...S.rows, row(p)]; if (C.total(C.sharedHours(more, C.daySpan(S.me.zone, wed))) >= 60) S.rows = more;
    }
    S.sample = S.rows.length > 1;
  }
  wire(); setClock(S.h24); chooseFirstDay(); suggestStart();
  syncDur(); render(); fromHash();
  document.documentElement.dataset.ready = '1';
}
start().catch(e => { $('fit').textContent = 'The city list didn’t load. Reload the page to try again.'; console.error(e); });
