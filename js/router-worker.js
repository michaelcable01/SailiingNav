import { Grid, Field, Boat, plan } from './core.js';
onmessage = e => {
  const m = e.data;
  try { postMessage(plan({ ...m, grid: new Grid(m.grid), wx: m.wx && new Field(m.wx), sea: m.sea && new Field(m.sea), boat: new Boat(m.boat) })); }
  catch (x) { postMessage({ error: 'Routing failed: ' + x.message }); }
};
