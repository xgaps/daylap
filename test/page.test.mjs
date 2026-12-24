import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

process.env.TZ = 'America/Los_Angeles';
const file = name => fs.readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const { window } = new JSDOM(file('index.html'), { url: 'https://example.com/planner/', pretendToBeVisual: true });
const { document } = window, $ = id => document.getElementById(id);
Object.assign(window.Element.prototype, { scrollIntoView() {}, setPointerCapture() {} });
window.scrollTo = () => {};
Object.assign(globalThis, {
  window, document, location: window.location, localStorage: window.localStorage, scrollTo: () => {}, setInterval: () => 0,
  addEventListener: window.addEventListener.bind(window), fetch: async () => ({ json: async () => JSON.parse(file('cities.json')) }),
});
Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true });

const type = text => {
  $('q').value = text; $('q').dispatchEvent(new window.Event('input'));
  $('q').dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
};
const names = () => [...document.querySelectorAll('.who b')].map(b => b.textContent);
const times = () => [...document.querySelectorAll('.at')].map(b => b.textContent);

test('the page', async t => {
  await import('../app.js');
  for (let i = 0; i < 200 && !document.documentElement.dataset.ready; i++) await new Promise(r => setTimeout(r, 20));

  await t.test('opens on your own city with one more', () => {
    assert.equal(names()[0], 'Los Angeles');
    assert.equal(names().length, 2);
  });
  await t.test('a typed line converts a time', () => {
    type('3pm Tokyo jan 12 2027');
    assert.ok(names().includes('Tokyo'));
    assert.match(times()[0], /^10:00 to 10:30 PM$/);
  });
  await t.test('every time stays on the slider while it moves', () => {
    const band = document.querySelector('.band');
    band.getBoundingClientRect = () => ({ left: 0, width: 960, top: 0, height: 80 });
    const send = (kind, x) => { const e = new window.MouseEvent(kind, { clientX: x, clientY: 10, bubbles: true }); Object.defineProperties(e, { pointerId: { value: 1 }, pointerType: { value: 'mouse' } }); band.dispatchEvent(e); };
    send('pointerdown', 400);
    for (const x of [5, -80, 250, 700, 990, 422]) {
      send('pointermove', x);
      for (const b of document.querySelectorAll('.at')) { assert.ok(!b.hidden); assert.match(b.textContent, /\d:\d\d/); }
    }
    send('pointerup', 422);
    assert.match(times()[0], /^10:30 to 11:00 AM$/);
  });
});
