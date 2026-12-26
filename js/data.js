// Everything that talks to the network. All sources are free and need no key, except AIS.
import { Grid, Field, parseTiff, fillGaps, RAD, HOUR } from './core.js';
import { packs, casts, covers, holds, packAt, cropGrid, packZ, features } from './offline.js';
import { toFeature, metres, FOOD_AMENITY, FOOD_SHOP } from './info.js';

export const net = { down: false }; // set by the app when the connection is too poor to use
export const offline = () => net.down || !navigator.onLine;

export let offlineAt = 0; // set when the service worker hands back a stored copy
// Open-Meteo counts every grid point as a request. Once it refuses, stop asking until its limit resets.
export const quota = { until: 0, why: '' };
function overQuota(why) { const now = Date.now(); quota.why = why; quota.until = /dai/i.test(why) ? (Math.floor(now / 864e5) + 1) * 864e5 + 6e4 : /hour/i.test(why) ? (Math.floor(now / HOUR) + 1) * HOUR + 3e4 : now + 65e3; }
async function get(url, as = 'json', { ms = 30000, ...opts } = {}) {
  const om = /open-meteo\.com\//.test(url); if (om && Date.now() < quota.until) throw Error(quota.why);
  let r;
  for (let i = 0; ; i++) {
    try { r = await fetch(url, { signal: AbortSignal.timeout(ms), ...opts }); } catch { throw Error('No connection to ' + new URL(url).hostname); }
    if (r.ok || i > 1 || (r.status === 429 && /open-meteo/.test(url)) || // its limits last a minute to a day, so asking again at once only makes it worse
      ![429, 502, 503, 504].includes(r.status)) break;
    await new Promise(s => setTimeout(s, 900 * (i + 1)));
  }
  const old = r.headers.get('x-stored-at'); offlineAt = old ? +old : 0;
  if (!r.ok) { let why = ''; try { why = (await r.json()).reason; } catch { } if (om && r.status === 429) overQuota(why ||= 'The free forecast service is busy.'); throw Error(why || `${new URL(url).hostname} answered ${r.status}`); }
  return r[as]();
}

// ---- Depth and land. EMODnet covers European seas; elsewhere fall back to global terrain tiles.
const EU = { s: 25, n: 85, w: -36, e: 43 }, gridCache = [];
export async function depthGrid(b, maxCells = 2.5e6) { // b = {s,w,n,e}
  // Reuse an earlier grid only if it is about as detailed as a new one would be. One fetched for a much larger area shows shoals that are not there and hides real ones.
  const eu = b.s > EU.s && b.n < EU.n && b.w > EU.w && b.e < EU.e, cells = (b.n - b.s) * (b.e - b.w) * 960 * 960, f = Math.min(1, Math.sqrt(maxCells / cells)), cell = eu ? 1 / 960 / f : 360 / 256 / 2 ** terrainZoom(b, maxCells);
  const hit = gridCache.find(c => c.b.s <= b.s && c.b.n >= b.n && c.b.w <= b.w && c.b.e >= b.e && c.g.dx <= cell * 1.3 && (!eu || c.g.source === 'EMODnet') && c.cells < maxCells * 1.3); if (hit) return hit.g;
  const pk = packs.find(k => covers(k.b, b)) || (offline() && packs.find(k => k.b.s < b.n && k.b.n > b.s && k.b.w < b.e && k.b.e > b.w && holds(k.b, [(b.s + b.n) / 2, (b.w + b.e) / 2]))); if (pk) return cropGrid(pk.grid, b);
  let g;
  if (eu) {
    const u = `https://ows.emodnet-bathymetry.eu/wcs?service=WCS&version=2.0.1&request=GetCoverage&CoverageId=emodnet__mean&format=image/tiff&subset=Lat(${b.s.toFixed(4)},${b.n.toFixed(4)})&subset=Long(${b.w.toFixed(4)},${b.e.toFixed(4)})` + (f < .99 ? `&scaleFactor=${f.toFixed(3)}` : '');
    g = parseTiff(await get(u, 'arrayBuffer'));
  } else g = await terrain(b, maxCells);
  gridCache.unshift({ b, g, cells: g.w * g.h }); gridCache.length = Math.min(gridCache.length, 6);
  return g;
}
const px = (lon, z) => (lon + 180) / 360 * 2 ** z * 256, py = (lat, z) => (1 - Math.asinh(Math.tan(lat * RAD)) / Math.PI) / 2 * 2 ** z * 256;
const terrainSpan = (b, z) => [px(b.e, z) - px(b.w, z), py(b.s, z) - py(b.n, z)];
function terrainZoom(b, maxCells) { let z = 11; for (; z > 3; z--) { const [w, h] = terrainSpan(b, z); if (w * h <= maxCells && w * h <= 40 * 65536) break; } return z; }
async function terrain(b, maxCells) {
  const z = terrainZoom(b, maxCells);
  const X0 = Math.floor(px(b.w, z) / 256), X1 = Math.floor(px(b.e, z) / 256), Y0 = Math.floor(py(b.n, z) / 256), Y1 = Math.floor(py(b.s, z) / 256);
  const W = (X1 - X0 + 1) * 256, H = (Y1 - Y0 + 1) * 256, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const cx = cv.getContext('2d', { willReadFrequently: true }), jobs = [];
  for (let x = X0; x <= X1; x++) for (let y = Y0; y <= Y1; y++) jobs.push(get(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`, 'blob').then(createImageBitmap).then(i => cx.drawImage(i, (x - X0) * 256, (y - Y0) * 256)));
  await Promise.all(jobs);
  const d = cx.getImageData(0, 0, W, H).data, [w, h] = terrainSpan(b, z).map(Math.round), dx = (b.e - b.w) / w, dy = (b.n - b.s) / h, out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) { const Y = Math.floor(py(b.n - (y + .5) * dy, z)) - Y0 * 256; for (let x = 0; x < w; x++) { const i = (Y * W + Math.floor(px(b.w + (x + .5) * dx, z)) - X0 * 256) * 4; out[y * w + x] = d[i] * 256 + d[i + 1] + d[i + 2] / 256 - 32768; } }
  return new Grid({ w, h, z: out, west: b.w, north: b.n, dx, dy, source: 'Global terrain (coarse depths)' });
}

// ---- Forecast fields
const uv = (sp, dir, from) => { const s = from ? -1 : 1; return [s * sp * Math.sin(dir * RAD), s * sp * Math.cos(dir * RAD)]; };
const fieldCache = new Map();
const revive = f => f && new Field(f), storedIn = k => k?.wx && { wx: revive(k.wx), sea: revive(k.sea), storedAt: k.wxAt, pack: k }, ends = k => k.wx.t0 + (k.wx.nt - 1) * HOUR;
// The best stored forecast for a place: a detailed one if it lasts from t0 to t1 and holds the whole of `cover`, otherwise the downloaded area's.
const castFor = (p, t0, t1, cover) => casts.filter(k => holds(k.b, p) && k.wx.t0 <= t0 && ends(k) >= t1 && (!cover || covers(k.b, cover))).sort((a, b) => b.wxAt - a.wxAt)[0];
const stored = (p, { t0 = Date.now(), t1 = t0, cover } = {}) => storedIn(castFor(p, t0, t1, cover) || packAt(p));
export const storedInView = (b, t = Date.now()) => storedIn([...casts.filter(k => k.wx.t0 <= t && ends(k) >= t).sort((a, b) => b.wxAt - a.wxAt), ...packs].find(k => k.wx && k.b.s < b.n && k.b.n > b.s && k.b.w < b.e && k.b.e > b.w)); // for drawing only: it covers just part of the view
export async function fields(b, n, model, days = 10, sea = true, want = {}) { // live if possible, otherwise the downloaded forecast. want: {t0, t1, cover, prefer}
  const p = [(b.s + b.n) / 2, (b.w + b.e) / 2], s = stored(p, want), k = s?.pack; if (s && (offline() || (want.prefer && k.kind === 'wx' && k.model === model && Date.now() - k.wxAt < 3 * HOUR))) return s; // a recent detailed download beats a coarse live grid
  try { const f = await liveFields(b, n, model, days, s ? 9000 : 30000, sea); return !f.wx && s ? { ...s, why: f.why } : f; } catch (e) { if (s) return { ...s, why: e.message }; throw e; }
}
const build = (list, map, { nx, ny, west, south, dx, dy }) => {
    list = [].concat(list); const T = list[0].hourly.time, nt = T.length, vars = {};
    for (const name of map.names) vars[name] = new Float32Array(nt * nx * ny).fill(NaN);
    list.forEach((p, i) => { for (let k = 0; k < nt; k++) { const v = map.fn(p.hourly, k); map.names.forEach((nm, j) => vars[nm][k * nx * ny + i] = v[j] ?? NaN); } });
    for (const nm of map.names) if (!map.gaps?.includes(nm)) fillGaps(vars[nm], nx, ny, nt);
    // stop at the last hour that has real data
    let last = nt; const main = vars[map.names.find(nm => vars[nm].some(Number.isFinite))]; while (last > 1 && !main?.subarray((last - 1) * nx * ny, last * nx * ny).some(Number.isFinite)) last--;
    return new Field({ nx, ny, nt: last, west, south, dx, dy, t0: T[0] * 1000, vars });
};
const N = v => v == null ? NaN : v;
function seaGrid(b) {
  // Tide points sit on the centres of the model's own 1/12 degree cells, so a point with no data shows exactly where the model stops.
  const X0 = Math.floor(b.w * 12 - .5), Y0 = Math.floor(b.s * 12 - .5), X = Math.max(1, Math.ceil(b.e * 12 - .5) - X0), Y = Math.max(1, Math.ceil(b.n * 12 - .5) - Y0); let m = 1; while ((Math.ceil(X / m) + 1) * (Math.ceil(Y / m) + 1) > 48) m++;
  const S = { nx: Math.ceil(X / m) + 1, ny: Math.ceil(Y / m) + 1, west: (X0 + .5) / 12, south: (Y0 + .5) / 12, dx: m / 12, dy: m / 12 }, sa = [], so = [];
  for (let y = 0; y < S.ny; y++) for (let x = 0; x < S.nx; x++) { sa.push((S.south + y * S.dy).toFixed(4)); so.push((S.west + x * S.dx).toFixed(4)); }
  return { S, sa, so };
}
const MARINE = 'hourly=ocean_current_velocity,ocean_current_direction,wave_height,wave_direction,sea_level_height_msl', seaVars = { names: ['cu', 'cv', 'wave', 'xu', 'xv', 'lv'], gaps: ['cu', 'cv', 'lv'], fn: (h, k) => [...uv(N(h.ocean_current_velocity[k]), N(h.ocean_current_direction[k]), false), h.wave_height[k], ...uv(1, N(h.wave_direction[k]), true), h.sea_level_height_msl[k]] };
async function liveFields(b, n, model, days, ms, sea = true) {
  const key = [b.s, b.w, b.n, b.e].map(v => v.toFixed(3)).join() + n + model + days + sea, c = fieldCache.get(key); if (c && Date.now() - c.at < 30 * 60e3) return c.v;
  const asp = (b.e - b.w) * Math.cos((b.n + b.s) / 2 * RAD) / (b.n - b.s), opt = { ms }, top = Math.max(8, n + 2), nx = Math.max(2, Math.min(top, Math.round(n * Math.sqrt(asp)))), ny = Math.max(2, Math.min(top, Math.round(n / Math.sqrt(asp))));
  const dx = (b.e - b.w) / (nx - 1), dy = (b.n - b.s) / (ny - 1), la = [], lo = [];
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { la.push((b.s + y * dy).toFixed(4)); lo.push((b.w + x * dx).toFixed(4)); }
  const query = (la, lo) => `latitude=${la}&longitude=${lo}&forecast_days=${days}&timeformat=unixtime&wind_speed_unit=kn&cell_selection=nearest`, q = query(la, lo);
  const { S, sa, so } = seaGrid(b);
  let why = ''; const [w, s] = await Promise.all([
    get(`https://api.open-meteo.com/v1/forecast?${q}&hourly=wind_speed_10m,wind_direction_10m,wind_gusts_10m${model === 'best' ? '' : '&models=' + model}`, 'json', opt).then(j => build(j, { names: ['wu', 'wv', 'gust'], fn: (h, k) => [...uv(N(h.wind_speed_10m[k]), N(h.wind_direction_10m[k]), true), h.wind_gusts_10m[k]] }, { nx, ny, west: b.w, south: b.s, dx, dy })).catch(e => { why = e.message; return null; }),
    sea && get(`https://marine-api.open-meteo.com/v1/marine?${query(sa, so)}&${MARINE}`, 'json', opt).then(j => build(j, seaVars, S)).catch(() => null)
  ]);
  const seaOk = s && (s.vars.cu.some(Number.isFinite) || s.vars.wave.some(Number.isFinite)) ? s : null, v = { wx: w, sea: seaOk, why, storedAt: offlineAt };
  if (!w) { if (!seaOk) throw Error(why); return v; } // the tide is still worth having without the wind
  fieldCache.set(key, { at: Date.now(), v }); if (fieldCache.size > 20) fieldCache.delete(fieldCache.keys().next().value);
  return v;
}
const EXTRA = { temp: 'temperature_2m', rain: 'precipitation', hpa: 'pressure_msl', vis: 'visibility', code: 'weather_code' }, nearest = (f, p) => [f.south + Math.max(0, Math.min(f.ny - 1, Math.round((p[0] - f.south) / f.dy))) * f.dy, f.west + Math.max(0, Math.min(f.nx - 1, Math.round((p[1] - f.west) / f.dx))) * f.dx]; // a weather code cannot be averaged
function storedPoint(p) { // rebuild the hour-by-hour table from a downloaded area
  const cast = castFor(p, Date.now(), Date.now()), pk = packAt(p), a = cast && storedTable(storedIn(cast), p), b = pk?.wx && storedTable(storedIn(pk), p); if (!a || !b) return a || b || null;
  const from = b.t.findIndex(t => t > a.t.at(-1)), join = (x, y) => Object.fromEntries(Object.keys(x || y).map(n => [n, [...(x?.[n] || a.t.map(() => null)), ...(y?.[n]?.slice(from) || b.t.slice(from).map(() => null))]])); if (from < 0) return a; // the detailed hours first, then the longer coarse forecast
  return { ...a, t: [...a.t, ...b.t.slice(from)], w: join(a.w, b.w), s: a.s || b.s ? join(a.s, b.s) : null };
}
function storedTable(k, p) {
  const T = Array.from({ length: k.wx.nt }, (_, i) => k.wx.t0 + i * HOUR), nul = v => Number.isFinite(v) ? v : null;
  const vec = (f, a, b, from) => T.map(t => { const u = f.get(a, ...p, t), v = f.get(b, ...p, t); return u === u ? [Math.hypot(u, v), (Math.atan2(from ? -u : u, from ? -v : v) / RAD + 360) % 360] : [null, null]; }), gone = T.map(() => null), wd = vec(k.wx, 'wu', 'wv', true), w = { wind_speed_10m: wd.map(x => x[0]), wind_direction_10m: wd.map(x => x[1]), wind_gusts_10m: T.map(t => nul(k.wx.get('gust', ...p, t))), ...Object.fromEntries(Object.entries(EXTRA).map(([v, n]) => [n, k.wx.vars[v] ? T.map(t => nul(v === 'code' ? k.wx.get(v, ...nearest(k.wx, p), t) : k.wx.get(v, ...p, t))) : gone])) };
  let s = null; if (k.sea) { const c = vec(k.sea, 'cu', 'cv', false), g = n => T.map(t => k.sea.covers(t) ? nul(k.sea.get(n, ...p, t)) : null); s = { ocean_current_velocity: c.map(x => x[0]), ocean_current_direction: c.map(x => x[1]), wave_height: g('wave'), sea_level_height_msl: g('lv') }; }
  return { storedAt: k.storedAt, t: T, w, s, short: true };
}
export async function pointForecast(p, model, days = 10) {
  const s = castFor(p, Date.now(), Date.now()) || packAt(p)?.wx; if (s && offline()) return storedPoint(p);
  try { return await livePoint(p, model, days, s ? 9000 : 30000); } catch (e) { if (s) return storedPoint(p); throw e; }
}
async function livePoint(p, model, days, ms) {
  const q = `latitude=${p[0].toFixed(4)}&longitude=${p[1].toFixed(4)}&forecast_days=${days}&timeformat=unixtime&wind_speed_unit=kn`;
  const [w, s] = await Promise.all([
    get(`https://api.open-meteo.com/v1/forecast?${q}&hourly=wind_speed_10m,wind_direction_10m,wind_gusts_10m,temperature_2m,precipitation,pressure_msl,visibility,weather_code${model === 'best' ? '' : '&models=' + model}`, 'json', { ms }),
    get(`https://marine-api.open-meteo.com/v1/marine?${q}&hourly=wave_height,wave_period,wave_direction,sea_level_height_msl,ocean_current_velocity,ocean_current_direction,sea_surface_temperature`, 'json', { ms }).catch(() => null)]);
  const T = w.hourly.time.map(t => t * 1000), si = s ? new Map(s.hourly.time.map((t, i) => [t * 1000, i])) : null;
  return { storedAt: offlineAt, seaAt: s && [s.latitude, s.longitude], t: T, w: w.hourly, s: s && Object.fromEntries(Object.entries(s.hourly).map(([k, v]) => [k, T.map(t => v[si.get(t)] ?? null)])) };
}
export async function radar() { const j = await get('https://api.rainviewer.com/public/weather-maps.json'), f = j.radar.past.at(-1); return { url: `${j.host}${f.path}/256/{z}/{x}/{y}/2/1_1.png`, t: f.time * 1000 }; }

// ---- Places. The Overpass server allows each phone about two requests at once, so background loads wait in one line and leave room for a tap.
const overpass = async (q, ms = 30000) => { const j = await get('https://overpass-api.de/api/interpreter?data=' + encodeURIComponent(q), 'json', { ms }); if (j.remark) throw Error('The chart data server is busy. Try again in a few minutes.'); return j.elements; };
let line = Promise.resolve(); const queued = (f, wanted = () => true) => { const r = line.then(() => { if (!wanted()) throw Error('No longer needed'); return f(); }); line = r.catch(() => { }); return r; };
const bbox = b => `(${b.s.toFixed(4)},${b.w.toFixed(4)},${b.n.toFixed(4)},${b.e.toFixed(4)})`, toFeatures = l => { const seen = new Set(); return l.map(toFeature).filter(f => f && !seen.has(f.id) && seen.add(f.id)); };
const CHARTED = a => `nwr["seamark:type"]${a};nwr["man_made"="lighthouse"]${a};nwr["leisure"~"^(marina|slipway)$"]${a};nwr["waterway"~"^(fuel|boatyard|lock_gate)$"]${a};nwr["club"="sailing"]${a};nwr["amenity"="ferry_terminal"]${a};nwr["emergency"~"^(lifeboat_station|coast_guard|water_rescue)$"]${a};`;
const MAJOR = a => `nwr["seamark:type"~"^(light_major|light_vessel|light_float|landmark|harbour|anchorage)$"]${a};nwr["man_made"="lighthouse"]${a};nwr["leisure"="marina"]${a};`;
const EAT = a => `nwr["amenity"~"^(${FOOD_AMENITY})$"]${a};nwr["shop"~"^(${FOOD_SHOP})$"]${a};`;
const packFor = b => packs.find(k => covers(k.b, b)) || (offline() && packAt([(b.s + b.n) / 2, (b.w + b.e) / 2])), noNet = () => { if (offline()) throw Error('No connection.'); };
export async function charted(b, wanted) { // -> {list, full}. full is false if there was too much to load, so a tap should ask again.
  const pk = packFor(b); if (pk?.feats) return { list: pk.feats, full: true }; noNet();
  const l = await queued(() => overpass(`[out:json][timeout:25];(${CHARTED(bbox(b))});out geom 3000;`), wanted); return { list: toFeatures(l), full: l.length < 3000 };
}
export async function chartedNear(p, r, major) { noNet(); const a = `(around:${Math.ceil(r)},${p[0].toFixed(5)},${p[1].toFixed(5)})`; return toFeatures(await overpass(`[out:json][timeout:15];(${(major ? MAJOR : CHARTED)(a)});out geom 200;`, 20000)); }
export async function food(b, wanted) { const pk = packFor(b); if (pk?.food) return pk.food.filter(f => holds(b, f.pos)); noNet(); return toFeatures(await queued(() => overpass(`[out:json][timeout:25];(${EAT(bbox(b))});out center 400;`), wanted)); }
export async function foodNear(p, r) { // nearest first, straight-line metres
  const near = l => l.map(f => ({ ...f, m: metres(p, f.pos) })).filter(f => f.m <= r).sort((a, b) => a.m - b.m), pk = packs.find(k => k.food && holds(k.b, p)); if (pk) return near(pk.food);
  if (offline()) throw Error(packAt(p) ? 'This area was downloaded without food places. Download it again when you have a signal.' : 'No connection, and this place is not in a downloaded area.');
  return near(toFeatures(await overpass(`[out:json][timeout:20];(${EAT(`(around:${r},${p[0].toFixed(5)},${p[1].toFixed(5)})`)});out center 400;`)));
}
export const wikiSummary = w => offline() ? Promise.resolve('') : get(`https://${w.lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(w.title)}`, 'json', { ms: 9000 }).then(j => j.type === 'standard' ? j.extract || '' : '');
export async function places(b, max = 250, wanted) {
  const pk = max === 250 && (packs.find(k => covers(k.b, b)) || (offline() && packAt([(b.s + b.n) / 2, (b.w + b.e) / 2]))); if (pk) return pk.places.filter(p => holds(b, p.pos));
  const bb = `(${b.s.toFixed(3)},${b.w.toFixed(3)},${b.n.toFixed(3)},${b.e.toFixed(3)})`;
  const q = `[out:json][timeout:25];(nwr["leisure"="marina"]${bb};nwr["seamark:type"~"^(anchorage|harbour|mooring|small_craft_facility)$"]["name"]${bb};node["seamark:type"="anchorage"]${bb};nwr["waterway"="fuel"]${bb};nwr["club"="sailing"]${bb};);out center ${max};`;
  const els = await queued(() => overpass(q), wanted), seen = new Set();
  return els.map(e => { const t = e.tags || {}, st = t['seamark:type']; return { tags: t, pos: [e.lat ?? e.center?.lat, e.lon ?? e.center?.lon], name: t.name || t['seamark:name'] || '', kind: t.waterway === 'fuel' ? 'Fuel berth' : st === 'anchorage' ? 'Anchorage' : st === 'mooring' ? 'Mooring' : t.leisure === 'marina' ? 'Marina' : t.club ? 'Sailing club' : 'Harbour', vhf: t['contact:vhf'] || t.vhf || t['seamark:communication:channel'] || t['seamark:harbour:communication:channel'] || '', phone: t.phone || t['contact:phone'] || '', web: t.website || t['contact:website'] || '', info: t['seamark:information'] || t.description || '', berths: t.capacity || '', hours: t.opening_hours || '' }; })
    .filter(p => p.pos[0] != null && !/proposed/i.test(p.name) && !seen.has(p.name + p.kind + p.pos.map(v => v.toFixed(2))) && seen.add(p.name + p.kind + p.pos.map(v => v.toFixed(2))));
}
export const findPlace = async q => {
  const l = q.toLowerCase(), near = () => packs.flatMap(k => [...k.names.map(x => ({ name: x.n, pos: x.p })), ...k.places.map(x => ({ name: x.name, pos: x.pos })), ...k.marks.map(x => ({ name: x.n, pos: x.p })), ...(k.food || []).map(x => ({ name: x.tags.name || '', pos: x.pos }))]).filter(x => x.name.toLowerCase().includes(l)).slice(0, 12);
  if (offline()) { if (packs.length) return near(); throw Error('No connection, and no downloaded areas to search.'); }
  try { return await onlineFind(q); } catch (e) { const r = near(); if (r.length) return r; throw e; }
};
const onlineFind = q => get(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=8&q=${encodeURIComponent(q)}`).then(l => l.map(p => ({ name: p.display_name, pos: [+p.lat, +p.lon] })));

// ---- Downloading an area for use with no signal
export const areaSize = b => { const c = (b.n - b.s) * (b.e - b.w) * 960 * 960; return { cells: c, mb: c * 2 / 1e6 + .6 + (b.n - b.s) * (b.e - b.w) * 4, ok: c < 5.6e6 }; };
export async function refreshForecast(p, model) { const f = await liveFields(p.b, 6, model, 10, 30000); if (!f.wx) throw Error('Wind forecast unavailable. ' + f.why); return { ...p, wx: { ...f.wx }, sea: f.sea && { ...f.sea }, wxAt: Date.now() }; }
export async function downloadArea(b, name, model, step, stopped) {
  const D = 1 / 960, sn = (v, f) => f(v * 960) / 960; b = { s: sn(b.s, Math.floor), w: sn(b.w, Math.floor), n: sn(b.n, Math.ceil), e: sn(b.e, Math.ceil) };
  const boxes = []; for (let s = b.s; s < b.n - D; s += 1) for (let w = b.w; w < b.e - D; w += 1.5) boxes.push({ s, w, n: Math.min(b.n, s + 1), e: Math.min(b.e, w + 1.5) });
  const total = boxes.length * 4 + 2; let done = 0; const tick = async (label, f) => { if (stopped()) throw Error('Download stopped.'); step(label, done / total); const r = await f(); done++; return r; };
  const eu = b.s > EU.s && b.n < EU.n && b.w > EU.w && b.e < EU.e; let grid;
  if (eu) { const w = Math.round((b.e - b.w) * 960), h = Math.round((b.n - b.s) * 960); grid = new Grid({ w, h, z: new Float32Array(w * h).fill(NaN), west: b.w, north: b.n, dx: D, dy: D, source: 'EMODnet' }); }
  for (const q of boxes) await tick('Depths', async () => {
    if (!eu) { if (!grid) grid = await terrain(b, 2.5e6); return; }
    const g = parseTiff(await get(`https://ows.emodnet-bathymetry.eu/wcs?service=WCS&version=2.0.1&request=GetCoverage&CoverageId=emodnet__mean&format=image/tiff&subset=Lat(${q.s.toFixed(6)},${q.n.toFixed(6)})&subset=Long(${q.w.toFixed(6)},${q.e.toFixed(6)})`, 'arrayBuffer', { ms: 90000 }));
    const x0 = Math.round((g.west - b.w) * 960), y0 = Math.round((b.n - g.north) * 960); for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) { const X = x + x0, Y = y + y0; if (X >= 0 && Y >= 0 && X < grid.w && Y < grid.h) grid.z[Y * grid.w + X] = g.z[y * g.w + x]; }
  });
  const seen = new Set(), F = { lines: [], marks: [], names: [] };
  for (const q of boxes) await tick('Coastline, buoys and lights', async () => {
    const bb = `(${q.s.toFixed(4)},${q.w.toFixed(4)},${q.n.toFixed(4)},${q.e.toFixed(4)})`, j = await get('https://overpass-api.de/api/interpreter?data=' + encodeURIComponent(`[out:json][timeout:80];(way["natural"="coastline"]${bb};way["man_made"~"^(pier|breakwater|groyne)$"]${bb};);out geom;node["seamark:type"]${bb};out;node["place"~"^(city|town|village|island|islet)$"]${bb};out;`), 'json', { ms: 90000 });
    if (j.remark) throw Error('The chart data server is busy. Try again in a few minutes.'); const f = features(j.elements, seen); for (const k in F) F[k].push(...f[k]);
  });
  // Details and food are extras: if the busy public server refuses them, keep the chart and say so.
  const extra = async (label, query) => { const out = []; for (const q of boxes) await tick(label, async () => { out.push(...toFeatures(await overpass(query(bbox(q)), 90000))); }); const ids = new Set(); return out.filter(f => !ids.has(f.id) && ids.add(f.id)); };
  const missing = [], optional = async (name, f) => { try { return await f(); } catch (e) { if (stopped()) throw e; missing.push(name); return null; } };
  const feats = await optional('feature details', () => extra('Feature details', a => `[out:json][timeout:80];(${CHARTED(a)});out geom;`));
  const eat = await optional('food places', () => extra('Food near the coast', a => `[out:json][timeout:80];way["natural"="coastline"]${a}->.c;nwr["leisure"="marina"]${a}->.m;(${EAT(a)})->.f;(nwr.f(around.c:1000);nwr.f(around.m:1000););out center;`));
  const pl = await tick('Marinas and anchorages', () => places(b, 3000)); let p = { id: Date.now(), name, b, at: Date.now(), grid: packZ(grid), ...F, places: pl, feats, food: eat, missing };
  p = await tick('10-day forecast', () => refreshForecast(p, model)); if (stopped()) throw Error('Download stopped.'); return p;
}

// ---- A detailed forecast on its own: closely spaced points for the next 12 or 48 hours
export function castPlan(b) { const mid = (b.n + b.s) / 2, h = (b.n - b.s) * 60, w = (b.e - b.w) * 60 * Math.cos(mid * RAD), step = Math.max(1.2, Math.sqrt(h * w / 196)), nx = Math.max(2, Math.ceil(w / step) + 1), ny = Math.max(2, Math.ceil(h / step) + 1); return { nx, ny, w, h, step, ok: step <= 10 && nx * ny <= 300 }; }
export async function downloadCast(o, model, step = () => { }) { // o = {b, name, hours, id?}
  const { b, hours } = o, { nx, ny } = castPlan(b), dx = (b.e - b.w) / (nx - 1), dy = (b.n - b.s) / (ny - 1), P = []; for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) P.push([(b.s + y * dy).toFixed(4), (b.w + x * dx).toFixed(4)]);
  const tail = `forecast_hours=${hours + 1}&timeformat=unixtime&wind_speed_unit=kn&cell_selection=nearest`, at = l => `latitude=${l.map(p => p[0])}&longitude=${l.map(p => p[1])}&${tail}`, out = [];
  for (let i = 0; i < P.length; i += 100) { step(i / P.length); out.push(...[].concat(await get(`https://api.open-meteo.com/v1/forecast?${at(P.slice(i, i + 100))}&hourly=wind_speed_10m,wind_direction_10m,wind_gusts_10m,temperature_2m,precipitation,pressure_msl,visibility,weather_code${model === 'best' ? '' : '&models=' + model}`))); }
  const short = Math.min(...out.map(p => p.hourly.time.length)); if (out.length !== P.length || short < 2 || out.some(p => p.hourly.time[0] !== out[0].hourly.time[0])) throw Error('The forecast came back incomplete. Try again.');
  const wx = build(out, { names: ['wu', 'wv', 'gust', 'temp', 'rain', 'hpa', 'vis', 'code'], gaps: ['temp', 'rain', 'hpa', 'vis', 'code'], fn: (h, k) => [...uv(N(h.wind_speed_10m[k]), N(h.wind_direction_10m[k]), true), h.wind_gusts_10m[k], h.temperature_2m[k], h.precipitation[k], h.pressure_msl[k], h.visibility?.[k], h.weather_code[k]] }, { nx, ny, west: b.w, south: b.s, dx, dy }); if (!wx.vars.wu.some(Number.isFinite)) throw Error('This weather model has no wind here. Choose another under Forecast.');
  step(.95); const { S, sa, so } = seaGrid(b), sea = await get(`https://marine-api.open-meteo.com/v1/marine?${at(sa.map((v, i) => [v, so[i]]))}&${MARINE}`).then(j => build(j, seaVars, S)).catch(() => null);
  return { id: o.id || Date.now(), kind: 'wx', name: o.name, b, hours, model, wx: { ...wx }, sea: sea && { ...sea }, wxAt: Date.now() };
}

// ---- Live AIS from aisstream.io, using the person's own free key
export class Ais {
  constructor(onUpdate, onState) { this.ships = new Map(); this.onUpdate = onUpdate; this.onState = onState; }
  start(key, b) {
    this.stop(); this.key = key; this.b = b; this.want = true; this.got = false; this.onState('Connecting to AIS');
    const ws = this.ws = new WebSocket('wss://stream.aisstream.io/v0/stream');
    ws.onopen = () => { ws.send(JSON.stringify({ APIKey: key, BoundingBoxes: [[[b.s, b.w], [b.n, b.e]]], FilterMessageTypes: ['PositionReport', 'StandardClassBPositionReport', 'ShipStaticData', 'StaticDataReport'] })); this.onState('AIS connected, waiting for vessels'); };
    ws.onmessage = async e => { try { this.take(JSON.parse(typeof e.data === 'string' ? e.data : await e.data.text())); } catch { } };
    ws.onclose = () => { if (ws !== this.ws || !this.want) return; this.onState(this.got ? 'AIS dropped, reconnecting' : 'AIS closed the connection. Check the key in Settings.'); this.retry = setTimeout(() => this.want && this.start(key, this.b), this.got ? 4000 : 20000); };
  }
  stop() { this.want = false; clearTimeout(this.retry); const w = this.ws; this.ws = null; w?.close(); }
  take(m) {
    if (m.error) return this.onState('AIS: ' + m.error);
    const md = m.MetaData || {}, id = md.MMSI; if (!id) return; const s = this.ships.get(id) || { id }, r = Object.values(m.Message || {})[0] || {};
    if (!this.got) { this.got = true; this.onState(''); }
    if (md.ShipName) s.name = md.ShipName.trim();
    if (r.Sog != null) Object.assign(s, { pos: [r.Latitude, r.Longitude], sog: r.Sog >= 102 ? 0 : r.Sog, cog: r.Cog >= 360 ? 0 : r.Cog, hdg: r.TrueHeading < 360 ? r.TrueHeading : r.Cog, at: Date.now() });
    if (r.Destination) s.dest = r.Destination.trim(); if (r.Type) s.type = r.Type; if (r.Dimension) s.len = (r.Dimension.A || 0) + (r.Dimension.B || 0) || s.len;
    this.ships.set(id, s); if (s.pos) this.onUpdate(s);
  }
}

// ---- GPX
const x = s => String(s ?? '').replace(/[<>&"']/g, c => `&#${c.charCodeAt(0)};`);
export function toGpx({ routes = [], tracks = [], markers = [] }) {
  const pt = (tag, p, name, t) => `<${tag} lat="${p[0].toFixed(6)}" lon="${p[1].toFixed(6)}">${t ? `<time>${new Date(t).toISOString()}</time>` : ''}${name ? `<name>${x(name)}</name>` : ''}</${tag}>`;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Fairlead" xmlns="http://www.topografix.com/GPX/1/1">\n${markers.map(m => pt('wpt', m.pos, m.name)).join('\n')}\n${routes.map(r => `<rte><name>${x(r.name)}</name>\n${r.way.map((p, i) => pt('rtept', p, 'WP' + String(i + 1).padStart(3, '0'))).join('\n')}\n</rte>`).join('\n')}\n${tracks.map(k => `<trk><name>${x(k.name)}</name><trkseg>\n${k.pts.map(p => pt('trkpt', p, '', p[2])).join('\n')}\n</trkseg></trk>`).join('\n')}\n</gpx>`;
}
export function fromGpx(text) {
  const d = new DOMParser().parseFromString(text, 'text/xml'); if (d.querySelector('parsererror')) throw Error('That file is not valid GPX');
  const P = e => [+e.getAttribute('lat'), +e.getAttribute('lon')], nm = (e, f) => [...e.children].find(c => c.localName === 'name')?.textContent.trim() || f, all = (n, r = d) => [...r.getElementsByTagNameNS('*', n)], ok = p => p.slice(0, 2).every(Number.isFinite);
  return { markers: all('wpt').map(e => ({ name: nm(e, 'Marker'), pos: P(e) })).filter(m => ok(m.pos)), routes: all('rte').map(e => ({ name: nm(e, 'Imported route'), way: all('rtept', e).map(P).filter(ok) })).filter(r => r.way.length > 1), tracks: all('trk').map(e => ({ name: nm(e, 'Imported track'), pts: all('trkpt', e).map(p => [...P(p), Date.parse(all('time', p)[0]?.textContent) || 0]).filter(ok) })).filter(t => t.pts.length > 1) };
}
