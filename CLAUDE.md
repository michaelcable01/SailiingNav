# Fairlead

An installable web app for passage planning, for one sailor's iPhone. Plain ES modules and Leaflet, with no build step, no server and no framework. An original design: do not copy another product's name, artwork, wording or charts.

## Layout
- `js/core.js`: navigation maths, boat speeds, tide vectors, time-dependent A* router. No DOM, so it runs in Node and in the worker.
- `js/data.js`: all network access, GPX, AIS, area downloads. Falls back to downloaded areas when offline.
- `js/offline.js`: IndexedDB areas ("packs") and the chart layer drawn from them.
- `js/app.js`: map, panels, GPS guidance, anchor watch. Settings live in localStorage under `fl.*`.
- `sw.js`: serves the app from its cache first. **Change `V` in `sw.js` with every change to a shipped file, or phones keep the old version.** Add new files to `FILES`.

## Conventions
- Depth grid values are metres, negative under water. Shrinking a grid keeps the shallowest value.
- Wind vectors (`wu`, `wv`) and stream vectors (`cu`, `cv`) point where the air or water is going, in knots.
- Escape all text from OSM, AIS and GPX with `esc()` before it goes into HTML.
- Be plain in the interface about what the data cannot show. Never drop a safety warning to tidy a screen.

## Data rules
- OpenStreetMap and OpenSeaMap tiles must not be bulk downloaded. Offline areas use Overpass data and EMODnet depths instead.
- Open-Meteo's free service is for non-commercial use. Its tides come from an 8 km model, relative to mean sea level, not chart datum. That model has **no tide data inside the Solent**. Never fill tide gaps from neighbouring points: the nearest ones are on the far side of the Isle of Wight.
- Open-Meteo limits requests per internet address (a cloud session can find the day's quota already used). Do not retry a 429 from it.

## Tests (run from the repository root)
- `node tests/core.mjs`, `node tests/depth.mjs` (when a depth grid may be reused) and `node tests/solent.mjs` (a real Solent depth sample)
- `python3 tests/ui.py` and `python3 tests/offline.py` need Playwright with Chromium. They use invented sea data and save pictures in `tests/shots/`.

## Not yet proven
- Wind fetched live from Open-Meteo on a Cowes to Yarmouth route. On 26 Dec 2026 the route worked with live EMODnet depths, live Open-Meteo tide and that day's GFS wind taken from NOAA, because Open-Meteo's wind quota was used up.
- Live marinas from Overpass, live AIS vessels, and use on a real iPhone.
- iOS stops web apps when the phone locks, so the anchor alarm needs the screen on. A native wrapper would fix that.
