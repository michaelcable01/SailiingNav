// Zooming in must fetch finer depths, never stretch a grid fetched for a larger area. No network: answers are invented.
import assert from 'assert';
globalThis.localStorage = { getItem: () => null, setItem() { } };
globalThis.document = { createElement: () => ({ getContext: () => ({ drawImage() { }, getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) }) }) };
globalThis.createImageBitmap = async () => ({});
function tiff(s, n, w, e, f) { // smallest float GeoTIFF that parseTiff accepts
  const W = Math.round((e - w) * 960 * f), H = Math.round((n - s) * 960 * f), d = new DataView(new ArrayBuffer(300 + W * H * 4)), tags = [[256, 4, W], [257, 4, H], [258, 3, 32], [259, 3, 1], [273, 4, 300], [278, 4, H], [33550, 12, [(e - w) / W, (n - s) / H, 0]], [33922, 12, [0, 0, 0, w, n, 0]]];
  d.setUint16(0, 0x4949); d.setUint32(4, 8, true); d.setUint16(8, tags.length, true); let at = 120;
  tags.forEach(([t, ty, v], i) => { const q = 10 + i * 12, l = [].concat(v); d.setUint16(q, t, true); d.setUint16(q + 2, ty, true); d.setUint32(q + 4, l.length, true); if (ty === 12) { d.setUint32(q + 8, at, true); for (const x of l) { d.setFloat64(at, x, true); at += 8; } } else ty === 3 ? d.setUint16(q + 8, v, true) : d.setUint32(q + 8, v, true); });
  return d.buffer;
}
let calls = 0;
globalThis.fetch = async u => {
  calls++; if (!/emodnet/.test(u)) return new Response(new Blob(['x']));
  const [, s, n] = /Lat\(([^,]+),([^)]+)\)/.exec(u), [, w, e] = /Long\(([^,]+),([^)]+)\)/.exec(u); return new Response(tiff(+s, +n, +w, +e, +(/scaleFactor=([\d.]+)/.exec(u)?.[1] ?? 1)));
};
const { depthGrid } = await import('../js/data.js'), M = 4.5e5;
const world = { s: 15, n: 50, w: -45, e: 10 }, isles = { s: 27, n: 30, w: -16, e: -13 }, bay = { s: 28.14, n: 28.24, w: -14.12, e: -13.92 }, cove = { s: 28.16, n: 28.22, w: -14.1, e: -13.95 };
const a = await depthGrid(world, M); assert(a.source !== 'EMODnet');
const i = await depthGrid(isles, M); assert.equal(i.source, 'EMODnet', 'world map reused for the islands');
const b = await depthGrid(bay, M); assert(b.dx < 1.01 / 960, 'coarse grid reused for the bay');
let k = calls; assert.equal(await depthGrid(cove, M), b); assert.equal(await depthGrid(isles, M), i); assert.equal(await depthGrid(world, M), a); assert.equal(calls, k, 'good grids are still reused');
// Outside EMODnet both grids come from terrain tiles
const o = await depthGrid({ s: -40, n: -20, w: 150, e: 175 }, M), p = await depthGrid({ s: -34, n: -33.8, w: 151.2, e: 151.4 }, M); assert(p.dx < o.dx / 10, 'coarse terrain reused');
k = calls; await depthGrid({ s: -33.95, n: -33.85, w: 151.25, e: 151.35 }, M); assert.equal(calls, k);
// A long passage's grid must not be used to route a short one
await depthGrid({ s: 44, n: 52, w: -8, e: 2 }, 1.2e6); assert((await depthGrid({ s: 50.6, n: 50.9, w: -1.6, e: -1 }, 1.2e6)).dx < 1.01 / 960, 'coarse grid reused for routing');
console.log('depth grid reuse ok');
