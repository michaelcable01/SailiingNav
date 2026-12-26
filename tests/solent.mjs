// Real EMODnet sample of the Solent at 1/3 resolution
import * as C from '../js/core.js'; import fs from 'fs'; import assert from 'assert';
const V={L:10,s:-1.5,m:-6,d:-20},z=[];for(const [,n,c] of fs.readFileSync(new URL('./solent.rle',import.meta.url),'utf8').trim().matchAll(/(\d*)([Lsmd])/g))for(let i=0;i<(+n||1);i++)z.push(V[c]);
console.log('cells',z.length);assert.equal(z.length,192*96);const g=new C.Grid({w:192,h:96,z:Float32Array.from(z),west:-1.65,north:50.85,dx:.6/192,dy:.3/96});
const M=new C.Boat({type:'motor',motor:6});for(const [n,a,b] of [['Cowes-Yarmouth',[50.767,-1.297],[50.71,-1.50]],['Cowes-Bembridge ledge',[50.767,-1.297],[50.68,-1.06]],['Lymington-Portsmouth',[50.74,-1.51],[50.785,-1.11]],['Yarmouth-Ventnor',[50.71,-1.50],[50.59,-1.20]]]){const r=C.plan({grid:g,points:[a,b],need:3.3,t0:0,boat:M,wx:null,sea:null});console.log(n,r.error||r.way.slice(1).reduce((s,p,i)=>s+C.dist(r.way[i],p),0).toFixed(1)+' nm, snapped '+r.snapped.map(x=>x.toFixed(2)));}
