# Fairlead

An installable web app for passage planning, for one sailor's iPhone. Plain ES modules and Leaflet, with no build step, no server and no framework. An original design: do not copy another product's name, artwork, wording or charts.

## Layout
- `js/core.js`: navigation maths, boat speeds, tide vectors, time-dependent A* router. No DOM, so it runs in Node and in the worker.
- `js/data.js`: all network access, GPX, AIS, area downloads. Falls back to downloaded areas when offline.
- `js/info.js`: turns OSM and seamark tags into plain descriptions, and works out what is under a tap. No DOM. Its output is raw text, so escape it.
- `js/offline.js`: IndexedDB areas ("packs") and the chart layer drawn from them.
- Detailed forecasts ("casts") share the `packs` store, marked `kind: 'wx'`, but load into `casts`, never `packs`: they have no chart data. `castFor` in `js/data.js` decides when one is used.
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
- Overpass allows about two requests at once per address. Background loads go through `queued()` in `js/data.js`, which leaves room for a tap.
- Areas downloaded before `fairlead-5` have no `feats` or `food`. Keep the fallbacks to `marks`.
- Open-Meteo limits requests per internet address (a cloud session can find the day's quota already used). Do not retry a 429 from it: `quota` in `js/data.js` blocks calls until the limit resets. Every grid point counts as one request, so only fetch tide and waves when they are shown.

## Tests (run from the repository root)
- `node tests/info.mjs`, `node tests/core.mjs`, `node tests/depth.mjs` (when a depth grid may be reused) and `node tests/solent.mjs` (a real Solent depth sample)
- `python3 tests/ui.py`, `python3 tests/features.py`, `python3 tests/weather.py`, `python3 tests/cast.py` and `python3 tests/offline.py` (each on its own port, so they can run together) need Playwright with Chromium. They use invented sea data and save pictures in `tests/shots/`.

## Not yet proven
- Wind fetched live from Open-Meteo on a Cowes to Yarmouth route. On 26 Dec 2026 the route worked with live EMODnet depths, live Open-Meteo tide and that day's GFS wind taken from NOAA, because Open-Meteo's wind quota was used up.
- Anything live from Overpass (marinas, tapped features, food, and those parts of an area download) or Wikipedia. Overpass reset every connection from the cloud session. The queries are untested against the real server, including the food-near-coast one, which may be slow.
- The detailed 12 and 48 hour forecast download against the real Open-Meteo server (`forecast_hours`, 100 points a request).
- Live AIS vessels, and use on a real iPhone.
- iOS stops web apps when the phone locks, so the anchor alarm needs the screen on. A native wrapper would fix that.
