import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { DateTime } from 'luxon';
import * as C from '../core.js';

const places = C.makePlaces(JSON.parse(fs.readFileSync(new URL('../cities.json', import.meta.url))), Date.UTC(2026, 11, 24));
const zones = [...new Set(places.cities.map(c => c.zone))];
const NY = 'America/New_York';

test('local times match luxon in every zone', () => {
  let seed = 7; const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (const zone of zones) for (let i = 0; i < 40; i++) {
    const t = Math.floor((Date.UTC(2026, 0, 1) + random() * 3 * 365 * C.DAY) / C.MIN) * C.MIN;
    const want = DateTime.fromMillis(t, { zone }), got = C.local(zone, t);
    assert.deepEqual([got.offset, got.min, got.d, got.wd], [want.offset, want.hour * 60 + want.minute, want.day, want.weekday % 7], zone + ' ' + t);
  }
});

test('clock time to instant and back, on ordinary days and clock-change days', () => {
  for (const zone of zones) for (const date of [{ y: 2027, m: 1, d: 5 }, { y: 2027, m: 3, d: 14 }, { y: 2027, m: 3, d: 28 }, { y: 2027, m: 11, d: 7 }])
    for (let min = 0; min < 1440; min += 45) {
      const r = C.instant(zone, date, min), l = C.local(zone, r.t);
      if (r.kind !== 'gap') assert.deepEqual([l.min, l.d], [min, date.d], zone);
    }
});

test('hours that are skipped or repeated', () => {
  const gap = C.instant(NY, { y: 2027, m: 3, d: 14 }, 150);
  assert.equal(gap.kind, 'gap');
  assert.equal(C.clock(C.local(NY, gap.t).min), '3:30 AM');
  assert.equal(C.instant(NY, { y: 2027, m: 11, d: 7 }, 90).kind, 'twice');
});

test('day length', () => {
  const hours = (zone, y, m, d) => { const s = C.daySpan(zone, { y, m, d }); return (s.end - s.start) / C.HOUR; };
  assert.equal(hours(NY, 2027, 3, 14), 23);
  assert.equal(hours(NY, 2027, 11, 7), 25);
  assert.equal(hours('Australia/Lord_Howe', 2027, 4, 4), 24.5);
  assert.equal(hours('Africa/Cairo', 2027, 4, 30), 23);
  assert.equal(hours('Asia/Kolkata', 2027, 3, 14), 24);
});

test('sunrise and sunset are within ten minutes of the almanac', () => {
  const crossing = (lat, lon, from, up) => { for (let t = from; ; t += C.MIN) if (C.sunHeight(lat, lon, t) > -0.833 === up) return t; };
  for (const [zone, lat, lon, date, rise, set] of [
    ['America/Los_Angeles', 37.77, -122.42, { y: 2026, m: 12, d: 24 }, 7 * 60 + 23, 16 * 60 + 55],
    ['Europe/London', 51.51, -0.13, { y: 2027, m: 6, d: 21 }, 4 * 60 + 43, 21 * 60 + 21],
    ['Asia/Tokyo', 35.68, 139.69, { y: 2027, m: 3, d: 21 }, 5 * 60 + 44, 17 * 60 + 53],
  ]) {
    const a = crossing(lat, lon, C.daySpan(zone, date).start, true), b = crossing(lat, lon, a, false);
    assert.ok(Math.abs(C.local(zone, a).min - rise) <= 10, zone + ' sunrise');
    assert.ok(Math.abs(C.local(zone, b).min - set) <= 10, zone + ' sunset');
  }
});

test('reading what people type', () => {
  const today = { y: 2026, m: 12, d: 24 };
  const read = s => { const r = C.read(s, places, { today }); return [r.min === null ? null : C.clock(r.min), r.dur, r.date && C.dayText(r.date), r.places.map(p => p.mine ? 'me' : p.place.name).join(', ')]; };
  for (const [text, want] of [
    ['3pm Tokyo tomorrow', ['3:00 PM', null, 'Fri, Dec 25', 'Tokyo']],
    ['9:30 IST to PST', ['9:30 AM', null, null, 'India Time, Pacific Time']],
    ['3-4pm london', ['3:00 PM', 60, null, 'London']],
    ['11pm to 1am tokyo', ['11:00 PM', 120, null, 'Tokyo']],
    ['10am SF, London and Bangalore next Tuesday for 45 min', ['10:00 AM', 45, 'Tue, Dec 29', 'San Francisco, London, Bengaluru']],
    ['noon utc+5:30 jan 12', ['12:00 PM', null, 'Tue, Jan 12', 'UTC+5:30']],
    ['3pm my time in tokyo', ['3:00 PM', null, null, 'me, Tokyo']],
    ['sao paulo sat 10am', ['10:00 AM', null, 'Sat, Dec 26', 'São Paulo']],
  ]) assert.deepEqual(read(text), want, text);
});

test('links keep the meeting, and junk is ignored', () => {
  const rows = [{ id: '5391959', from: 540, to: 1020 }, { id: 'op330', from: 480, to: 990 }], t = Date.UTC(2027, 0, 5, 17);
  const link = C.pack(rows, t, 45), back = C.unpack('#' + link, places);
  assert.match(link, /^[A-Za-z0-9-]+$/);
  assert.deepEqual([back.t, back.dur, back.rows.map(r => [r.place.name, r.from, r.to])], [t, 45, [['San Francisco', 540, 1020], ['UTC+5:30', 480, 990]]]);
  for (const junk of ['', '#x', '#m-1-2', '#m-202701051700-45', '#m-202701051700-45-999999999']) assert.equal(C.unpack(junk, places), null);
});

test('calendar files fold long lines', () => {
  const file = C.calendarFile({ t: Date.UTC(2027, 0, 5, 17), dur: 45, title: 'Meeting, weekly', details: 'São Paulo; '.repeat(20), link: '' });
  assert.ok(file.split('\r\n').every(line => new TextEncoder().encode(line).length <= 75));
});
