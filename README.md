# Daylap

A time zone meeting planner. Find a time that works in every city. Free, no sign-up, and nothing you type leaves your browser.

**Try it:** https://xgaps.github.io/daylap/

![San Francisco, London and Bengaluru side by side in Daylap, with daylight in blue and one slider set to 7:00 AM, 3:00 PM and 8:30 PM](docs/compare.png)

- See real daylight in each city, side by side.
- Drag the slider to pick a time. Every city's time moves with it.
- Type a line like `3pm Tokyo tomorrow` or `9:30 IST to PST` to convert it.
- Copy the time for everyone, or add it to Google Calendar, Apple Calendar or Outlook.
- Weekly meeting? It tells you when a clock change will move it for someone.

### Type a time to convert it

![Typing 3pm Tokyo tomorrow in Daylap, which answers 10:00 PM Friday in San Francisco](docs/convert.png)

### Works on your phone

<img src="docs/phone.png" width="320" alt="Daylap at phone width, comparing San Francisco, London and Bengaluru">

## Run it

There's no build step.

```
git clone https://github.com/xgaps/daylap.git
cd daylap
npm start
```

Then open http://localhost:8000.

## How it works

| File | What it does |
| --- | --- |
| `core.js` | Times, clock changes, daylight, city lookup and reading typed text. It never touches the page. |
| `app.js` | The page itself |
| `cities.json` | 23,416 places in 395 time zones |

Time zone rules come from your browser, so they stay as current as the browser is. Public holidays aren't included.

Run the tests with `npm install` and then `npm test`. Rebuild the city list with `npm run cities`.

## Credits

- Cities from [GeoNames](https://www.geonames.org/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), through [all-the-cities](https://www.npmjs.com/package/all-the-cities) and [cities.json](https://www.npmjs.com/package/cities.json). Some names were changed, and coordinates are rounded.
- Each city's time zone was looked up with [geo-tz](https://github.com/evansiroky/node-geo-tz), which uses data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors.
- Fonts: [Inter](https://github.com/rsms/inter) and [Source Serif 4](https://github.com/adobe-fonts/source-serif), under the SIL Open Font License.

Daylap is a [Gaps Labs](https://gapsinc.xyz/) product, from the makers of [HootNote](https://hootnote.ai), AI meeting notes for Mac.

The code is under the [MIT license](LICENSE). The HootNote name and logo aren't part of it, so take them out if you publish your own version.
