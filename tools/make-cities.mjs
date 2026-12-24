// Builds cities.json: every city over 15,000 people, every capital, and at least one place in each time zone.
// Run it with: npm run cities
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const all = require('all-the-cities');
const { find } = require('geo-tz/all');
const regions = Object.fromEntries(require('cities.json/admin1.json').map(a => [a.code, a.name]));

// names people type more often than the ones in the data, by GeoNames id
const RENAME = {
  1526273: 'Astana', 5128581: 'New York', 2886242: 'Cologne', 2660646: 'Geneva', 2510911: 'Seville', 4140963: 'Washington, DC',
  2861650: 'Nuremberg', 2910831: 'Hanover', 2803138: 'Antwerp', 2800931: 'Bruges', 2711537: 'Gothenburg',
};

const zoneOf = c => find(c.loc.coordinates[1], c.loc.coordinates[0])[0];
const bySize = (a, b) => b.population - a.population;
const real = all.filter(c => !/^PPL[XQHW]$/.test(c.featureCode)); // no city sections, abandoned or destroyed places
const isBig = c => c.population >= 15000 || c.featureCode === 'PPLC';

const keep = real.filter(isBig).sort(bySize);
const covered = new Set(keep.map(zoneOf));
for (const c of real.filter(c => !isBig(c)).sort(bySize)) {
  const zone = zoneOf(c);
  if (zone && !covered.has(zone)) { covered.add(zone); keep.push(c); }
}

const zones = [], adm = {}, lines = [];
for (const c of keep) {
  const zone = zoneOf(c), [lon, lat] = c.loc.coordinates, region = c.country + '.' + c.adminCode;
  if (!zone || zone.startsWith('Etc')) continue;
  if (!zones.includes(zone)) zones.push(zone);
  if (regions[region]) adm[region] = regions[region];
  const name = (RENAME[c.cityId] || c.name).replace(/\|/g, ' ');
  lines.push([c.cityId, name, c.country, c.adminCode, zones.indexOf(zone), Math.round(c.population / 1000), Math.round(lat), Math.round(lon)].join('|'));
}
fs.writeFileSync(new URL('../cities.json', import.meta.url), JSON.stringify({ tz: zones, adm, c: lines.join('\n') }));
console.log(lines.length + ' places in ' + zones.length + ' time zones');
