# Fairlead

Passage planning, tide, wind and anchor watch for small boats. A web app for iPhone with no build step and no server.

**Planning aid only.** It uses free, unofficial data. Carry official charts and a tide table.

## Put it online

On a free GitHub account the repository must be public first (Settings, General, Danger Zone, Change visibility). GitHub Pro can publish from a private one. Either way, anyone with the address can open the site.

1. In this repository open Settings, then Pages.
2. Under Build and deployment choose "Deploy from a branch", pick `main` and `/ (root)`, and save.
3. After a minute or two the site is at `https://<your-username>.github.io/<repository>/`.

## Put it on the iPhone

Open the address in Safari, tap Share, then Add to Home Screen. Open it from the new icon and allow location. Download your sailing area from inside that app (Saved, Download an area), because Safari keeps its own separate storage.

## Code

| File | What it does |
| --- | --- |
| `js/core.js` | Navigation maths, boat speeds, tide vectors and the router |
| `js/data.js` | Depths, forecasts, places, AIS and GPX |
| `js/info.js` | Plain-English details of buoys, lights, harbours and food places |
| `js/app.js` | Chart and screens |
| `js/router-worker.js` | Runs the router off the main thread |
| `js/offline.js` | Downloaded areas and the chart drawn from them |
| `sw.js` | Offline copies |

When you change a file, also change `V` at the top of `sw.js`. Phones then fetch the new version and use it from the next start.

## Data

OpenStreetMap, OpenSeaMap, EMODnet Bathymetry, Open-Meteo (free for non-commercial use), Esri World Imagery, RainViewer, Wikipedia summaries, Terrain Tiles and aisstream.io. Leaflet is included under its own licence in `vendor/LICENSE`.
