// Downloaded areas: chart data, depths, places and forecast kept in the phone's own database, plus a chart drawn from them.
import { Grid, RAD } from './core.js';
export const packs = [], casts = []; // casts are detailed forecasts downloaded on their own: {id, kind: 'wx', name, b, hours, model, wx, sea, wxAt}
export const covers = (b, q) => b.s <= q.s && b.n >= q.n && b.w <= q.w && b.e >= q.e;
export const holds = (b, p) => p[0] >= b.s && p[0] <= b.n && p[1] >= b.w && p[1] <= b.e;
export const packAt = p => packs.find(k => holds(k.b, p));

let dbp; const db = () => dbp ||= new Promise((ok, no) => { const r = indexedDB.open('fairlead', 1); r.onupgradeneeded = () => r.result.createObjectStore('packs', { keyPath: 'id' }); r.onsuccess = () => ok(r.result); r.onerror = () => { dbp = null; no(r.error); }; });
const run = async (mode, f) => { const d = await db(); return new Promise((ok, no) => { const t = d.transaction('packs', mode), q = f(t.objectStore('packs')); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(Error(t.error?.name === 'QuotaExceededError' ? 'The phone has no room for this area. Delete one or choose a smaller area.' : 'The area could not be stored.')); }); };
export async function loadPacks() { try { const all = await run('readonly', s => s.getAll()); packs.splice(0, packs.length, ...all.filter(k => k.kind !== 'wx')); casts.splice(0, casts.length, ...all.filter(k => k.kind === 'wx')); } catch { } return packs; }
export async function putPack(p) { await run('readwrite', s => s.put(p)); const l = p.kind === 'wx' ? casts : packs, i = l.findIndex(k => k.id === p.id); if (i < 0) l.push(p); else l[i] = p; }
export async function dropPack(id) { await run('readwrite', s => s.delete(id)); for (const l of [packs, casts]) { const i = l.findIndex(k => k.id === id); if (i >= 0) l.splice(i, 1); } }

// Depths are stored as decimetres in 16 bits: half the size, still finer than the data.
export const packZ = g => { const z = new Int16Array(g.z.length); for (let i = 0; i < z.length; i++) z[i] = g.z[i] === g.z[i] ? Math.max(-32000, Math.min(32000, Math.ceil(g.z[i] * 10))) : 32767; return { w: g.w, h: g.h, west: g.west, north: g.north, dx: g.dx, dy: g.dy, source: g.source, z }; };
export function cropGrid(k, b) {
  const x0 = Math.max(0, Math.floor((b.w - k.west) / k.dx)), x1 = Math.min(k.w, Math.ceil((b.e - k.west) / k.dx)), y0 = Math.max(0, Math.floor((k.north - b.n) / k.dy)), y1 = Math.min(k.h, Math.ceil((k.north - b.s) / k.dy)), w = x1 - x0, h = y1 - y0, z = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = k.z[(y + y0) * k.w + x + x0]; z[y * w + x] = v === 32767 ? NaN : v / 10; }
  return new Grid({ w, h, z, west: k.west + x0 * k.dx, north: k.north - y0 * k.dy, dx: k.dx, dy: k.dy, source: k.source });
}

// ---- Turning OpenStreetMap features into compact chart features
const lightText = t => { const g = k => t['seamark:light:' + k] ?? t['seamark:light:1:' + k], ch = g('character'); if (!ch) return ''; const col = (g('colour') || '').split(';').map(c => ({ white: 'W', red: 'R', green: 'G', yellow: 'Y', blue: 'Bu', amber: 'Am' })[c] || '').join(''); return ch + (g('group') ? `(${g('group')})` : '') + (col && col !== 'W' ? ' ' + col : '') + (g('period') ? ` ${g('period')}s` : '') + (g('height') ? ` ${g('height')}m` : '') + (g('range') ? ` ${g('range')}M` : ''); };
const SKIP = /^(sea_area|berth|harbour|small_craft_facility|bridge|gate|crane|shoreline_construction|yes)$/;
export function features(elements, seen = new Set()) {
  const lines = [], marks = [], names = [];
  for (const e of elements) {
    const id = e.type + e.id; if (seen.has(id)) continue; seen.add(id); const t = e.tags || {}, m = t['seamark:type'];
    if (e.geometry) { const a = [], b = { s: 90, w: 180, n: -90, e: -180 }; let l = null; e.geometry.forEach((p, i) => { if (!p) return; if (l && i < e.geometry.length - 1 && Math.abs(p.lat - l.lat) < 4e-5 && Math.abs(p.lon - l.lon) < 6e-5) return; l = p; a.push(p.lat, p.lon); b.s = Math.min(b.s, p.lat); b.n = Math.max(b.n, p.lat); b.w = Math.min(b.w, p.lon); b.e = Math.max(b.e, p.lon); }); if (a.length > 3) lines.push({ coast: t.natural === 'coastline', b, a: new Float32Array(a) }); }
    else if (m && !SKIP.test(m)) { const g = k => t[`seamark:${m}:${k}`] || ''; marks.push({ t: m, p: [e.lat, e.lon], n: t['seamark:name'] || t.name || '', c: g('colour'), cat: g('category'), l: lightText(t) }); }
    else if (t.place && t.name) names.push({ n: t.name, p: [e.lat, e.lon], r: { city: 7, town: 9, island: 10, village: 12, islet: 13 }[t.place] });
  }
  return { lines, marks, names };
}

// ---- Chart drawing
const COL = { red: '#d3212c', green: '#0e8a3e', yellow: '#f2c600', black: '#111', white: '#fff', orange: '#f07d00' };
const minZoom = m => /light_major|light_vessel|light_float|safe_water/.test(m.t) ? 8 : /cardinal|isolated/.test(m.t) ? 10 : /lateral/.test(m.t) ? 11 : /light|wreck|rock|obstruction|anchorage|special/.test(m.t) ? 12 : 14;
function symbol(c, m, x, y, z) {
  const k = z >= 14 ? 1.25 : 1, col = m.c.split(';').map(q => COL[q]).filter(Boolean); c.save(); c.translate(x, y); c.scale(k, k); c.lineWidth = 1.2; c.strokeStyle = '#111';
  const poly = (p, f) => { c.beginPath(); p.forEach(([a, b], i) => i ? c.lineTo(a, b) : c.moveTo(a, b)); c.closePath(); c.fillStyle = f; c.fill(); c.stroke(); };
  if (m.l) { c.save(); c.rotate(.9); c.beginPath(); c.ellipse(0, 11, 3, 9, 0, 0, 7); c.fillStyle = '#b0126faa'; c.fill(); c.restore(); }
  if (/^beacon/.test(m.t)) { c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -5); c.stroke(); c.translate(0, -3); }
  if (/lateral/.test(m.t)) /port/.test(m.cat) ? poly([[-4, -9], [4, -9], [4, 0], [-4, 0]], col[0] || COL.red) : poly([[0, -10], [5, 0], [-5, 0]], col[0] || COL.green);
  else if (/cardinal/.test(m.t)) { const up = y0 => [[0, y0 - 6], [4, y0], [-4, y0]], dn = y0 => [[0, y0], [4, y0 - 6], [-4, y0 - 6]]; const T = { north: [up(-15), up(-8)], south: [dn(-15), dn(-8)], east: [up(-15), dn(-8)], west: [dn(-15), up(-8)] }[m.cat] || []; poly([[-3, -7], [3, -7], [4, 0], [-4, 0]], COL.yellow); T.forEach(t => poly(t, '#111')); }
  else if (/isolated/.test(m.t)) { poly([[-3, -8], [3, -8], [4, 0], [-4, 0]], COL.red); for (const v of [-11, -17]) { c.beginPath(); c.arc(0, v, 2.6, 0, 7); c.fillStyle = '#111'; c.fill(); } }
  else if (/safe_water/.test(m.t)) { c.beginPath(); c.arc(0, -4, 5, 0, 7); c.fillStyle = COL.red; c.fill(); c.stroke(); c.fillStyle = '#fff'; c.fillRect(-1.5, -9, 3, 10); }
  else if (/special|mooring/.test(m.t)) { c.beginPath(); c.arc(0, -3, 4, 0, 7); c.fillStyle = col[0] || COL.yellow; c.fill(); c.stroke(); }
  else if (/^light/.test(m.t)) { c.beginPath(); c.arc(0, 0, /major|vessel|float/.test(m.t) ? 4 : 2.5, 0, 7); c.fillStyle = '#111'; c.fill(); }
  else if (/rock|obstruction|wreck/.test(m.t)) { c.beginPath(); c.moveTo(-5, 0); c.lineTo(5, 0); c.moveTo(0, -5); c.lineTo(0, 5); if (/wreck/.test(m.t)) { c.moveTo(-3, -3); c.lineTo(-3, 3); c.moveTo(3, -3); c.lineTo(3, 3); } c.lineWidth = 1.6; c.stroke(); c.setLineDash([2, 2]); c.beginPath(); c.arc(0, 0, 8, 0, 7); c.lineWidth = 1; c.stroke(); }
  else if (m.t === 'anchorage') { c.font = '16px Arial'; c.fillStyle = '#b0126f'; c.fillText('⚓︎', 0, 5); }
  else { c.beginPath(); c.arc(0, 0, 2, 0, 7); c.fillStyle = '#111'; c.fill(); }
  c.restore();
}
export function chartLayer(opts) { // opts() -> {need, marks, night}
  const S = 256, layer = new (L.GridLayer.extend({
    createTile(co) {
      const cv = document.createElement('canvas'), r = Math.min(2, devicePixelRatio || 1); cv.width = cv.height = S * r; const c = cv.getContext('2d'), o = opts(), n = S * 2 ** co.z, nt = o.night;
      const lon = x => (co.x * S + x) / n * 360 - 180, lat = y => Math.atan(Math.sinh(Math.PI * (1 - 2 * (co.y * S + y) / n))) / RAD, X = l => (l + 180) / 360 * n - co.x * S, Y = l => (1 - Math.asinh(Math.tan(l * RAD)) / Math.PI) / 2 * n - co.y * S;
      const im = c.createImageData(S, S), d = im.data, C = nt ? { no: [16, 14, 14], land: [46, 30, 22], bad: [96, 24, 18], a: [26, 34, 40], b: [20, 26, 31], c: [14, 18, 22], d: [8, 10, 12] } : { no: [222, 224, 225], land: [243, 230, 190], bad: [240, 164, 160], a: [128, 189, 219], b: [168, 212, 232], c: [205, 231, 243], d: [244, 250, 253] };
      const b = { s: lat(S), n: lat(0), w: lon(0), e: lon(S) }, ks = packs.filter(k => k.b.s < b.n && k.b.n > b.s && k.b.w < b.e && k.b.e > b.w), cols = ks.map(k => Int32Array.from({ length: S }, (_, x) => { const v = Math.floor((lon(x + .5) - k.grid.west) / k.grid.dx); return v < 0 || v >= k.grid.w ? -1 : v; }));
      for (let y = 0; y < S; y++) { const la = lat(y + .5), rows = ks.map(k => Math.floor((k.grid.north - la) / k.grid.dy)); for (let x = 0; x < S; x++) {
        let q = C.no; for (let j = 0; j < ks.length; j++) { const g = ks[j].grid, cx = cols[j][x], ry = rows[j]; if (cx < 0 || ry < 0 || ry >= g.h) continue; const v = g.z[ry * g.w + cx] / -10; q = !(v > 0) ? C.land : v < o.need ? C.bad : v < 5 ? C.a : v < 10 ? C.b : v < 20 ? C.c : C.d; break; }
        const i = (y * S + x) * 4; d[i] = q[0]; d[i + 1] = q[1]; d[i + 2] = q[2]; d[i + 3] = 255; } }
      const t = document.createElement('canvas'); t.width = t.height = S; t.getContext('2d').putImageData(im, 0, 0); c.imageSmoothingEnabled = false; c.scale(r, r); c.drawImage(t, 0, 0, S, S); c.lineJoin = 'round'; c.textAlign = 'center';
      const hit = q => q.s < b.n && q.n > b.s && q.w < b.e && q.e > b.w, near = (p, m) => { const x = X(p[1]), y = Y(p[0]); return x > -m && x < S + m && y > -30 && y < S + 30 && [x, y]; };
      for (const k of ks) for (const l of k.lines) if (hit(l.b) && (l.coast || co.z >= 12)) { c.beginPath(); for (let i = 0; i < l.a.length; i += 2) c[i ? 'lineTo' : 'moveTo'](X(l.a[i + 1]), Y(l.a[i])); c.strokeStyle = nt ? '#a8695e' : '#4a4334'; c.lineWidth = l.coast ? 1.4 : 1; c.stroke(); }
      const halo = (s, x, y, f, col) => { c.font = f; c.lineWidth = 3; c.strokeStyle = nt ? '#000c' : '#fffc'; c.strokeText(s, x, y); c.fillStyle = col; c.fillText(s, x, y); };
      if (co.z >= 11) for (let y = 32; y < S; y += 64) for (let x = 32; x < S; x += 64) { const p = [lat(y), lon(x)]; for (const k of ks) { const g = k.grid, cx = Math.floor((p[1] - g.west) / g.dx), ry = Math.floor((g.north - p[0]) / g.dy); if (cx < 0 || ry < 0 || cx >= g.w || ry >= g.h) continue; const v = g.z[ry * g.w + cx] / -10; if (v > 0) { c.font = '11px Arial'; c.fillStyle = nt ? '#a8695e' : '#33454f'; c.fillText(v < 10 ? v.toFixed(1) : Math.round(v), x, y + 4); } break; } }
      const drawn = new Set(); for (const k of ks) {
        for (const q of k.names) { if (co.z < q.r || drawn.has(q.n + q.p)) continue; const p = near(q.p, 160); if (p) { drawn.add(q.n + q.p); halo(q.n, p[0], p[1], `${q.r < 10 ? 600 : 400} 13px Arial`, nt ? '#f0a99b' : '#10181c'); } }
        if (o.marks) for (const m of k.marks) { if (co.z < minZoom(m)) continue; const p = near(m.p, 160), id = m.t + m.p; if (!p || drawn.has(id)) continue; drawn.add(id); symbol(c, m, ...p, co.z); if (m.n && co.z >= 13) halo(m.n, p[0], p[1] + 14, 'italic 11px Arial', nt ? '#f0a99b' : '#10181c'); if (m.l && co.z >= 14) halo(m.l, p[0], p[1] + 26, '10px Arial', nt ? '#e2502f' : '#8a0e57'); }
      }
      return cv;
    }
  }))({ maxZoom: 18, tileSize: S, pane: 'chart', attribution: 'Downloaded chart: © OpenStreetMap contributors, EMODnet Bathymetry' });
  return layer;
}
