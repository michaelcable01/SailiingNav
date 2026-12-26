// Navigation maths, forecast fields, boat model and passage router. No DOM in here.
export const RAD = Math.PI / 180, NM = 3440.065, HOUR = 3600e3;
export const norm = d => ((d % 360) + 360) % 360;
export const angDiff = (a, b) => ((a - b + 540) % 360 + 360) % 360 - 180;

export function dist(a, b) { // nautical miles
  const p1 = a[0] * RAD, p2 = b[0] * RAD, dl = (b[1] - a[1]) * RAD;
  const h = Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * NM * Math.asin(Math.min(1, Math.sqrt(h)));
}
export function bearing(a, b) {
  const p1 = a[0] * RAD, p2 = b[0] * RAD, dl = (b[1] - a[1]) * RAD;
  return norm(Math.atan2(Math.sin(dl) * Math.cos(p2),
    Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl)) / RAD);
}
export function destination(a, brg, d) {
  const r = d / NM, p = a[0] * RAD, l = a[1] * RAD, t = brg * RAD;
  const p2 = Math.asin(Math.sin(p) * Math.cos(r) + Math.cos(p) * Math.sin(r) * Math.cos(t));
  return [p2 / RAD, (l + Math.atan2(Math.sin(t) * Math.sin(r) * Math.cos(p), Math.cos(r) - Math.sin(p) * Math.sin(p2))) / RAD];
}
// Signed cross-track error in nm: positive means right of track.
export function crossTrack(p, a, b) {
  return Math.asin(Math.sin(dist(a, p) / NM) * Math.sin((bearing(a, p) - bearing(a, b)) * RAD)) * NM;
}
// Closest approach of a target. Own ship and target: {pos, sog, cog}. Returns nm and minutes.
export function cpa(own, tgt) {
  const d = dist(own.pos, tgt.pos), b = bearing(own.pos, tgt.pos) * RAD;
  const x = d * Math.sin(b), y = d * Math.cos(b);
  const vx = tgt.sog * Math.sin(tgt.cog * RAD) - own.sog * Math.sin(own.cog * RAD);
  const vy = tgt.sog * Math.cos(tgt.cog * RAD) - own.sog * Math.cos(own.cog * RAD);
  const v2 = vx * vx + vy * vy;
  const t = v2 < 1e-6 ? 0 : -(x * vx + y * vy) / v2;
  return { d, tcpa: t * 60, cpa: Math.hypot(x + vx * t, y + vy * t) };
}

// ---- Seabed grid. z is height in metres: negative under water, positive on land. North-up rows.
export class Grid {
  constructor(o) { Object.assign(this, o); }
  col(lon) { return Math.floor((lon - this.west) / this.dx); }
  row(lat) { return Math.floor((this.north - lat) / this.dy); }
  centre(i) { const x = i % this.w, y = (i / this.w) | 0; return [this.north - (y + .5) * this.dy, this.west + (x + .5) * this.dx]; }
  at(lat, lon) { const x = this.col(lon), y = this.row(lat); return x < 0 || y < 0 || x >= this.w || y >= this.h ? NaN : this.z[y * this.w + x]; }
  // Shrink by k, keeping the SHALLOWEST value in each block so nothing hazardous is averaged away.
  shrink(k) {
    if (k <= 1) return this;
    const w = Math.ceil(this.w / k), h = Math.ceil(this.h / k), z = new Float32Array(w * h).fill(-Infinity);
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      const v = this.z[y * this.w + x], j = ((y / k) | 0) * w + ((x / k) | 0);
      if (!(v <= z[j])) z[j] = v; // NaN also lands here and is treated as blocked
    }
    return new Grid({ w, h, z, west: this.west, north: this.north, dx: this.dx * k, dy: this.dy * k, source: this.source });
  }
}

// Minimal reader for the uncompressed single-band float GeoTIFFs the EMODnet service returns.
export function parseTiff(buf) {
  const d = new DataView(buf), m = d.getUint16(0), le = m === 0x4949;
  if (m !== 0x4949 && m !== 0x4d4d) throw Error('Depth service did not return a grid');
  const size = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 11: 4, 12: 8 }, tag = {};
  const p = d.getUint32(4, le), n = d.getUint16(p, le);
  for (let i = 0; i < n; i++) {
    const q = p + 2 + i * 12, ty = d.getUint16(q + 2, le), c = d.getUint32(q + 4, le);
    const a = size[ty] * c <= 4 ? q + 8 : d.getUint32(q + 8, le), v = [];
    if (ty === 3 || ty === 4 || ty === 12) for (let k = 0; k < c; k++) v.push(ty === 3 ? d.getUint16(a + 2 * k, le) : ty === 4 ? d.getUint32(a + 4 * k, le) : d.getFloat64(a + 8 * k, le));
    tag[d.getUint16(q, le)] = v;
  }
  if (tag[259]?.[0] !== 1 || tag[258]?.[0] !== 32) throw Error('Depth grid format not supported');
  const w = tag[256][0], h = tag[257][0], z = new Float32Array(w * h);
  const tw = tag[322]?.[0] || w, th = tag[323]?.[0] || tag[278]?.[0] || h, off = tag[324] || tag[273], across = Math.ceil(w / tw);
  off.forEach((o, i) => {
    const x0 = (i % across) * tw, y0 = ((i / across) | 0) * th;
    for (let y = 0; y < th && y0 + y < h; y++) for (let x = 0; x < tw && x0 + x < w; x++) {
      const v = d.getFloat32(o + (y * tw + x) * 4, le);
      z[(y0 + y) * w + x0 + x] = v > 9000 || v < -12000 ? NaN : v;
    }
  });
  let dx, dy, west, north;
  if (tag[34264]) { const t = tag[34264]; dx = t[0]; west = t[3]; dy = -t[5]; north = t[7]; }
  else { [dx, dy] = tag[33550]; west = tag[33922][3]; north = tag[33922][4]; }
  return new Grid({ w, h, z, west, north, dx, dy, source: 'EMODnet' });
}

// ---- Forecast field on a regular lat/lon lattice, hourly. vars[name] = Float32Array(nt*ny*nx)
export class Field {
  constructor(o) { Object.assign(this, o); }
  spans(lat, lon) { const e = 1e-6; return lat >= this.south - e && lat <= this.south + (this.ny - 1) * this.dy + e && lon >= this.west - e && lon <= this.west + (this.nx - 1) * this.dx + e; } // get() holds the edge value outside this
  covers(t) { return t >= this.t0 && t <= this.t0 + (this.nt - 1) * HOUR; }
  get(name, lat, lon, t) {
    const a = this.vars[name]; if (!a) return NaN;
    const { nx, ny, nt } = this, cl = (v, m) => v < 0 ? 0 : v > m ? m : v;
    const x = cl((lon - this.west) / this.dx, nx - 1), y = cl((lat - this.south) / this.dy, ny - 1), k = cl((t - this.t0) / HOUR, nt - 1);
    const x0 = Math.min(x | 0, Math.max(0, nx - 2)), y0 = Math.min(y | 0, Math.max(0, ny - 2)), k0 = Math.min(k | 0, Math.max(0, nt - 2));
    const x1 = Math.min(x0 + 1, nx - 1), y1 = Math.min(y0 + 1, ny - 1), k1 = Math.min(k0 + 1, nt - 1), fx = x - x0, fy = y - y0, fk = k - k0;
    const s = q => { const b = q * nx * ny; return (a[b + y0 * nx + x0] * (1 - fx) + a[b + y0 * nx + x1] * fx) * (1 - fy) + (a[b + y1 * nx + x0] * (1 - fx) + a[b + y1 * nx + x1] * fx) * fy; };
    const r = s(k0) * (1 - fk) + s(k1) * fk; if (r === r) return r;
    // Some corners have no data. Use the ones that do, but only if they carry at least half the weight: never invent a tide.
    let sum = 0, wt = 0;
    for (const [q, fq] of [[k0, 1 - fk], [k1, fk]]) for (const [Y, wy] of [[y0, 1 - fy], [y1, fy]]) for (const [X, wx] of [[x0, 1 - fx], [x1, fx]]) { const v = a[(q * ny + Y) * nx + X], g = fq * wy * wx; if (v === v) { sum += v * g; wt += g; } }
    return wt >= .5 ? sum / wt : NaN;
  }
}
// Fill gaps from the nearest points with data. Fine for wind and waves. Not for tide: the nearest wet point may be on the far side of an island.
export function fillGaps(a, nx, ny, nt) {
  for (let k = 0; k < nt; k++) {
    const b = k * nx * ny, ok = [];
    for (let i = 0; i < nx * ny; i++) if (Number.isFinite(a[b + i])) ok.push([i, a[b + i]]);
    if (!ok.length || ok.length === nx * ny) continue;
    for (let i = 0; i < nx * ny; i++) if (!Number.isFinite(a[b + i])) {
      let s = 0, w = 0;
      for (const [j, v] of ok) { const q = 1 / (((i % nx) - (j % nx)) ** 2 + (((i / nx) | 0) - ((j / nx) | 0)) ** 2) ** 2; s += q * v; w += q; }
      a[b + i] = s / w;
    }
  }
  return a;
}

// ---- Boat model
const TWS = [0, 6, 8, 10, 12, 16, 20, 25], TWA = [0, 30, 45, 52, 60, 75, 90, 110, 120, 135, 150, 180];
const POLAR = [ // generic 10 m cruising yacht, knots
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], [0, 1.2, 3.9, 4.4, 4.8, 5.1, 5.2, 5.2, 5, 4.4, 3.7, 3.1],
  [0, 1.5, 4.8, 5.3, 5.7, 6, 6.1, 6.1, 5.9, 5.4, 4.7, 4], [0, 1.7, 5.4, 5.9, 6.2, 6.5, 6.6, 6.7, 6.5, 6.1, 5.5, 4.8],
  [0, 1.8, 5.7, 6.2, 6.5, 6.8, 6.9, 7.1, 7, 6.6, 6.2, 5.5], [0, 1.9, 6, 6.4, 6.7, 7, 7.2, 7.5, 7.5, 7.3, 6.9, 6.3],
  [0, 1.9, 6.1, 6.5, 6.8, 7.1, 7.4, 7.8, 7.9, 7.8, 7.4, 6.9], [0, 1.8, 5.8, 6.3, 6.7, 7.1, 7.5, 8, 8.2, 8.2, 7.9, 7.4]];
const seg = (arr, v) => { let i = 0; while (i < arr.length - 2 && v > arr[i + 1]) i++; return [i, Math.max(0, Math.min(1, (v - arr[i]) / (arr[i + 1] - arr[i])))]; };
function polar(tws, twa) {
  const [i, a] = seg(TWS, tws), [j, b] = seg(TWA, twa), P = POLAR;
  return (P[i][j] * (1 - b) + P[i][j + 1] * b) * (1 - a) + (P[i + 1][j] * (1 - b) + P[i + 1][j + 1] * b) * a;
}
export class Boat {
  constructor(o) {
    Object.assign(this, { type: 'sail', cruise: 6, motor: 5.5, motorBelow: 3, useMotor: true }, o);
    // Speed made good in any direction, allowing for tacking upwind and gybing downwind.
    this.v = new Float32Array(41 * 181); this.tack = new Uint8Array(41 * 181);
    for (let s = 0; s <= 40; s++) {
      const k = this.cruise / 6; let up = 0, dn = 0, ua = 45, da = 150;
      for (let a = 30; a <= 180; a++) { const q = polar(s, a) * k, c = q * Math.cos(a * RAD); if (c > up) { up = c; ua = a; } if (-c > dn) { dn = -c; da = a; } }
      for (let a = 0; a <= 180; a++) {
        const i = s * 181 + a;
        if (a < ua) { this.v[i] = up / Math.cos(a * RAD); this.tack[i] = 1; }
        else if (a > da) { this.v[i] = -dn / Math.cos(a * RAD); this.tack[i] = 2; }
        else this.v[i] = polar(s, a) * k;
      }
    }
    this.vmax = this.type === 'motor' ? this.motor : Math.max(8.2 * this.cruise / 6, this.motor);
  }
  speed(tws, twa) { // -> [knots, mode] mode: 0 sail, 1 beating, 2 gybing, 3 engine
    if (this.type === 'motor') return [this.motor, 3];
    const i = Math.min(40, Math.round(tws)) * 181 + Math.min(180, Math.round(twa));
    if (this.useMotor && this.v[i] < this.motorBelow) return [this.motor, 3];
    return [Math.max(.1, this.v[i]), this.tack[i]];
  }
}

const ZERO = { get: () => 0 };
// What happens when the boat tries to make good `track` at this place and time.
export function conditions(boat, wx, sea, lat, lon, t, track, out = {}) {
  let cu = 0, cv = 0, wu = 0, wv = 0;
  out.tide = false;
  if (sea) { cu = sea.get('cu', lat, lon, t); cv = sea.get('cv', lat, lon, t); out.tide = cu === cu && cv === cv; if (!out.tide) cu = cv = 0; }
  if (wx) { wu = wx.get('wu', lat, lon, t) || 0; wv = wx.get('wv', lat, lon, t) || 0; }
  const s = Math.sin(track * RAD), c = Math.cos(track * RAD);
  const along = cu * s + cv * c, cross = cu * c - cv * s; // cross > 0 sets the boat to starboard
  const rx = wu - cu, ry = wv - cv, tws = Math.hypot(rx, ry), from = norm(Math.atan2(-rx, -ry) / RAD);
  let hdg = track, v = 0, mode = 0, off = 0;
  for (let i = 0; i < 3; i++) {
    [v, mode] = boat.speed(tws, Math.abs(angDiff(from, hdg)));
    off = Math.asin(Math.max(-1, Math.min(1, cross / v)));
    hdg = track - off / RAD;
  }
  out.sog = v * Math.cos(off) + along; out.v = v; out.mode = mode; out.hdg = norm(hdg);
  out.stuck = Math.abs(cross) >= v || out.sog < .25;
  out.tws = tws; out.twa = angDiff(from, hdg); out.along = along;
  return out;
}

// Step along a straight leg, returning arrival time and averages.
export function sail(boat, wx, sea, a, b, t, stepNm = .25, trace) {
  const D = dist(a, b), n = Math.max(1, Math.ceil(D / stepNm)), d = D / n, brg = bearing(a, b), o = {};
  const r = { t, stuck: false, wind: 0, hx: 0, hy: 0, mode: [0, 0, 0, 0], engineH: 0 };
  for (let i = 0; i < n; i++) {
    const f = (i + .5) / n, la = a[0] + (b[0] - a[0]) * f, lo = a[1] + (b[1] - a[1]) * f;
    conditions(boat, wx, sea, la, lo, r.t, brg, o);
    const sog = Math.max(.25, o.sog), dt = d / sog;
    if (o.stuck) r.stuck = true;
    trace?.push({ pos: [la, lo], t: r.t + dt * HOUR / 2, sog, cog: brg, hdg: o.hdg, mode: o.mode, tide: o.tide });
    r.hx += Math.sin(o.hdg * RAD) * o.v * dt; r.hy += Math.cos(o.hdg * RAD) * o.v * dt;
    r.wind = Math.max(r.wind, o.tws); r.mode[o.mode] += dt; if (o.mode === 3) r.engineH += dt;
    r.t += dt * HOUR;
  }
  r.dist = D; r.brg = brg; r.cts = norm(Math.atan2(r.hx, r.hy) / RAD); r.hours = (r.t - t) / HOUR; r.sog = r.hours ? D / r.hours : 0;
  return r;
}

// ---- Router
export function prepare(grid, need) { // need = metres of charted depth required
  const { w, h, z } = grid, N = w * h, near = new Uint8Array(N).fill(255), q = new Int32Array(N);
  let e = 0;
  for (let i = 0; i < N; i++) if (!(z[i] <= -need)) { near[i] = 0; q[e++] = i; }
  for (let s = 0; s < e; s++) { // distance to hazard, in cells, capped at 4
    const i = q[s], x = i % w, y = (i / w) | 0, v = near[i] + 1; if (v > 4) continue;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const j = Y * w + X; if (near[j] > v) { near[j] = v; q[e++] = j; } }
  }
  const comp = new Int32Array(N); let c = 0;
  for (let i = 0; i < N; i++) if (near[i] && !comp[i]) {
    comp[i] = ++c; let s = 0; e = 0; q[e++] = i;
    while (s < e) { const j = q[s++], x = j % w; for (const k of [x ? j - 1 : -1, x < w - 1 ? j + 1 : -1, j - w, j + w]) if (k >= 0 && k < N && near[k] && !comp[k]) { comp[k] = c; q[e++] = k; } }
  }
  return { grid, near, comp };
}
function nearestByComp(P, pt, maxNm) {
  const { grid: g, near, comp } = P, m = new Map(), ky = 60, kx = 60 * Math.cos(pt[0] * RAD);
  const ry = Math.ceil(maxNm / ky / g.dy), rx = Math.ceil(maxNm / kx / g.dx), X = g.col(pt[1]), Y = g.row(pt[0]);
  for (let y = Math.max(0, Y - ry); y <= Math.min(g.h - 1, Y + ry); y++) for (let x = Math.max(0, X - rx); x <= Math.min(g.w - 1, X + rx); x++) {
    const i = y * g.w + x; if (!near[i]) continue;
    const d = Math.hypot((y - Y) * g.dy * ky, (x - X) * g.dx * kx); if (d > maxNm) continue;
    const o = m.get(comp[i]); if (!o || d < o.d) m.set(comp[i], { i, d });
  }
  return m;
}
// Snap all points to the same connected body of deep-enough water.
export function snap(P, pts, maxNm = 3) {
  const maps = pts.map(p => nearestByComp(P, p, maxNm)); let best = null;
  for (const c of maps[0].keys()) { if (!maps.every(m => m.has(c))) continue; const s = maps.reduce((a, m) => a + m.get(c).d, 0); if (!best || s < best.s) best = { s, idx: maps.map(m => m.get(c).i) }; }
  return best && best.idx;
}
// Visit every grid cell a straight line touches, corners included. Stops early if f returns false.
function eachCell(g, a, b, f) {
  let x0 = (a[1] - g.west) / g.dx, y0 = (g.north - a[0]) / g.dy, x1 = (b[1] - g.west) / g.dx, y1 = (g.north - b[0]) / g.dy; const e = 1e-6;
  if (x0 > x1) [x0, y0, x1, y1] = [x1, y1, x0, y0];
  const at = x => x1 - x0 < 1e-12 ? y0 : y0 + (y1 - y0) * (Math.max(x0, Math.min(x1, x)) - x0) / (x1 - x0);
  for (let x = Math.floor(x0 - e); x <= Math.floor(x1 + e); x++) {
    const p = at(x - e), q = x1 - x0 < 1e-12 ? y1 : at(x + 1 + e);
    for (let y = Math.floor(Math.min(p, q) - e); y <= Math.floor(Math.max(p, q) + e); y++) if (f(x, y) === false) return false;
  }
  return true;
}
export function clear(P, a, b) { // is the straight line in safe water?
  const { grid: g, near } = P;
  return eachCell(g, a, b, (x, y) => x >= 0 && y >= 0 && x < g.w && y < g.h && near[y * g.w + x] > 0);
}
const NB = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1], [2, 1], [1, 2], [-1, 2], [-2, 1], [-2, -1], [-1, -2], [1, -2], [2, -1]];
export function search(P, s, e, t0, boat, wx, sea) { // time-dependent A*
  const { grid: g, near } = P, { w, h } = g, N = w * h, cost = new Float64Array(N).fill(Infinity), time = new Float64Array(N), prev = new Int32Array(N).fill(-1), done = new Uint8Array(N);
  let heap = new Int32Array(1 << 16), key = new Float64Array(1 << 16), n = 0;
  const push = (i, k) => {
    if (n === heap.length) { const a = new Int32Array(n * 2), b = new Float64Array(n * 2); a.set(heap); b.set(key); heap = a; key = b; }
    let p = n++; while (p) { const u = (p - 1) >> 1; if (key[u] <= k) break; heap[p] = heap[u]; key[p] = key[u]; p = u; } heap[p] = i; key[p] = k;
  };
  const pop = () => { const r = heap[0], i = heap[--n], k = key[n]; let p = 0; for (;;) { let c = 2 * p + 1; if (c >= n) break; if (c + 1 < n && key[c + 1] < key[c]) c++; if (key[c] >= k) break; heap[p] = heap[c]; key[p] = key[c]; p = c; } heap[p] = i; key[p] = k; return r; };
  let cmax = 0; if (sea) for (let i = 0; i < sea.vars.cu.length; i++) { const v = Math.hypot(sea.vars.cu[i], sea.vars.cv[i]); if (v > cmax) cmax = v; }
  const vtop = boat.vmax + cmax, E = g.centre(e), o = {};
  const ky = 60, hx = Math.min(...[g.north, g.north - h * g.dy].map(l => 60 * Math.cos(l * RAD)));
  const hEst = i => { const x = i % w, y = (i / w) | 0; return Math.hypot((g.north - (y + .5) * g.dy - E[0]) * ky, (g.west + (x + .5) * g.dx - E[1]) * hx) / vtop; };
  const brgs = new Float64Array(16), mid = 60 * Math.cos((g.north - h * g.dy / 2) * RAD); NB.forEach(([a, b], k) => brgs[k] = norm(Math.atan2(a * g.dx * mid, -b * g.dy * ky) / RAD));
  cost[s] = 0; time[s] = t0; push(s, hEst(s));
  while (n) {
    const i = pop(); if (done[i]) continue; done[i] = 1; if (i === e) break;
    const x = i % w, y = (i / w) | 0, la = g.north - (y + .5) * g.dy, lo = g.west + (x + .5) * g.dx, kx = 60 * Math.cos(la * RAD);
    for (let k = 0; k < 16; k++) {
      const a = NB[k][0], b = NB[k][1], X = x + a, Y = y + b; if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
      const j = Y * w + X; if (!near[j] || done[j]) continue;
      if (k < 8) { if (a && b && (!near[y * w + X] || !near[Y * w + x])) continue; }
      else if (a === 2 || a === -2) { if (!near[y * w + x + a / 2] || !near[Y * w + x + a / 2]) continue; }
      else if (!near[(y + b / 2) * w + x] || !near[(y + b / 2) * w + X]) continue;
      conditions(boat, wx, sea, la - b * g.dy / 2, lo + a * g.dx / 2, time[i], brgs[k], o); if (o.stuck) continue;
      const dt = Math.hypot(a * g.dx * kx, b * g.dy * ky) / o.sog, pen = near[j] === 1 ? 1.6 : near[j] === 2 ? 1.25 : near[j] === 3 ? 1.08 : 1, c = cost[i] + dt * pen;
      if (c < cost[j]) { cost[j] = c; time[j] = time[i] + dt * HOUR; prev[j] = i; push(j, c + hEst(j)); }
    }
  }
  if (!done[e]) return null;
  const path = []; for (let i = e; i >= 0; i = prev[i]) path.push(i); path.reverse();
  return { pts: path.map(i => g.centre(i)), times: path.map(i => time[i]) };
}
// Pull the staircase tight wherever a straight line is safe and no slower.
export function straighten(P, r, boat, wx, sea) {
  const { pts, times } = r, out = [pts[0]]; let i = 0;
  while (i < pts.length - 1) {
    let best = i + 1, lo = i + 1, hi = pts.length - 1;
    const good = j => { if (!clear(P, pts[i], pts[j])) return false; const s = sail(boat, wx, sea, pts[i], pts[j], times[i], .5); return !s.stuck && s.t - times[i] <= (times[j] - times[i]) * 1.01 + 20e3; };
    for (let j = hi, k = 0; j > i + 1 && k < 60; j = i + 1 + Math.floor((j - i - 1) * .9), k++) if (good(j)) { best = j; break; }
    while (best < hi && good(best + 1)) best++;
    out.push(pts[best]); i = best;
  }
  return out;
}
const NEEDTXT = 'No way through was found at your draught and safety margin. ';
export function plan({ grid, points, need, t0, boat, wx, sea }) {
  if (grid.w * grid.h > 5.5e5) grid = grid.shrink(Math.ceil(Math.sqrt(grid.w * grid.h / 5.5e5)));
  const P = prepare(grid, need), idx = snap(P, points);
  if (!idx) return { error: NEEDTXT + 'One end may be up a river or in a harbour too small for the depth data.' };
  let t = t0, way = [];
  for (let k = 0; k < idx.length - 1; k++) {
    if (idx[k] === idx[k + 1]) continue;
    const r = search(P, idx[k], idx[k + 1], t, boat, wx, sea);
    if (!r) return { error: NEEDTXT + 'The tide or wind may also be too strong to make progress at that time.' };
    const s = straighten(P, r, boat, wx, sea);
    for (let i = 1; i < s.length; i++) t = sail(boat, wx, sea, s[i - 1], s[i], t).t;
    way.push(...(way.length ? s.slice(1) : s));
  }
  if (way.length < 2) return { error: 'Start and destination are too close together to plan a route.' };
  return { way, snapped: points.map((p, i) => dist(p, grid.centre(idx[i]))), cellM: Math.round(grid.dy * 111120) };
}
// Full timing for a fixed set of waypoints.
export function timeRoute(way, t0, boat, wx, sea, grid, burn = 0) {
  let t = t0; const legs = [], trace = []; let D = 0, engineH = 0, wind = 0, wave = 0, minDepth = Infinity, stuck = false;
  for (let i = 1; i < way.length; i++) { const l = sail(boat, wx, sea, way[i - 1], way[i], t, .25, trace); l.start = t; l.a = way[i - 1]; l.b = way[i]; t = l.t; legs.push(l); D += l.dist; engineH += l.engineH; wind = Math.max(wind, l.wind); stuck ||= l.stuck; }
  if (sea) for (const p of trace) wave = Math.max(wave, sea.get('wave', ...p.pos, p.t) || 0);
  if (grid) for (let i = 1; i < way.length; i++) eachCell(grid, way[i - 1], way[i], (x, y) => { const z = x >= 0 && y >= 0 && x < grid.w && y < grid.h ? grid.z[y * grid.w + x] : NaN; if (z === z) minDepth = Math.min(minDepth, -z); });
  const noTide = trace.length ? trace.filter(p => !p.tide).length / trace.length : 0; // share of the route with no tidal stream data
  const end = t0 + (t - t0), beyond = !!(wx && !wx.covers(end)) || !!(sea && !sea.covers(end));
  return { t0, t1: t, hours: (t - t0) / HOUR, dist: D, legs, trace, engineH, fuel: engineH * burn, wind, wave, minDepth, stuck, beyond, noTide };
}
// High and low water from an hourly curve, refined with a parabola.
export function turns(times, lv) {
  const out = [];
  for (let i = 1; i < lv.length - 1; i++) {
    const [a, b, c] = [lv[i - 1], lv[i], lv[i + 1]]; if (![a, b, c].every(Number.isFinite)) continue;
    if ((b >= a && b > c) || (b <= a && b < c)) { const den = a - 2 * b + c, o = den ? .5 * (a - c) / den : 0; out.push({ t: times[i] + o * HOUR, h: b - .25 * (a - c) * o, high: b > c }); }
  }
  return out;
}
