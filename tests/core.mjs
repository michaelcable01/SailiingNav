import * as C from '../js/core.js'; import assert from 'assert';
const near=(a,b,e,m)=>assert(Math.abs(a-b)<=e,`${m}: ${a} vs ${b}`);
near(C.dist([50,0],[51,0]),60.04,.05,'dist'); near(C.bearing([0,0],[0,1]),90,1e-6,'brg');
near(C.dist([50,-1],C.destination([50,-1],37,12)),12,1e-6,'dest'); assert(C.crossTrack([50.5,.1],[50,0],[51,0])>0);
let c=C.cpa({pos:[50,0],sog:5,cog:0},{pos:C.destination([50,0],0,5),sog:5,cog:180}); near(c.cpa,0,1e-6,'cpa'); near(c.tcpa,30,.05,'tcpa');
const T0=Date.UTC(2026,5,1); const mk=(o,nt=72)=>new C.Field({nx:2,ny:2,nt,west:-2,south:50,dx:1,dy:1,t0:T0,vars:Object.fromEntries(Object.entries(o).map(([k,v])=>[k,new Float32Array(4*nt).fill(v)]))});
const M=new C.Boat({type:'motor',motor:6});
// Vector triangle: track 000, 6 kn boat, 3 kn stream setting east -> steer 330, SOG 5.196
let o=C.conditions(M,null,mk({cu:3,cv:0}),50.5,-1.5,T0,0); near(o.hdg,330,1e-6,'cts'); near(o.sog,5.196,.001,'sog');
o=C.conditions(M,null,mk({cu:0,cv:2}),50.5,-1.5,T0,0); near(o.sog,8,1e-6,'fair tide');
// Sail: wind from north at 12 kn -> beating north, reaching east
const S=new C.Boat({}); const N=mk({wu:0,wv:-12}); o=C.conditions(S,N,null,50.5,-1.5,T0,0); assert.equal(o.mode,1); assert(o.sog>3&&o.sog<5.2,'vmg '+o.sog);
let q=C.conditions(S,N,null,50.5,-1.5,T0,90); assert.equal(q.mode,0); near(q.sog,6.9,.1,'reach');
o=C.conditions(S,mk({wu:0,wv:-2}),null,50.5,-1.5,T0,90); assert.equal(o.mode,3);
// Router round an island with a gap that is too shallow
const w=300,h=300,z=new Float32Array(w*h).fill(-20); for(let y=0;y<230;y++)for(let x=140;x<160;x++)z[y*w+x]=(y>100&&y<110)?-2:30;
const g=new C.Grid({w,h,z,west:-1.3,north:50.8,dx:1/960,dy:1/960});
const A=[50.7,-1.25],B=[50.7,-1.05]; const run=(need,sea,wx,boat=M)=>C.plan({grid:g,points:[A,B],need,t0:T0,boat,wx,sea});
let t=Date.now(); let r=run(2.5); assert(!r.error,r.error); const len=r.way.slice(1).reduce((s,p,i)=>s+C.dist(r.way[i],p),0);
const P=C.prepare(g,2.5); for(let i=1;i<r.way.length;i++)assert(C.clear(P,r.way[i-1],r.way[i]),'crosses hazard');
let r2=run(1.5); const len2=r2.way.slice(1).reduce((s,p,i)=>s+C.dist(r2.way[i],p),0); assert(len2<len-3,'uses gap when draught allows '+len2+' '+len);
console.log('deep route',len.toFixed(1),'nm',r.way.length,'pts; shallow-gap route',len2.toFixed(1),'nm',Date.now()-t,'ms');
r=run(2.5,mk({cu:1,cv:.5}),N,S); assert(!r.error,r.error); const tr=C.timeRoute(r.way,T0,S,N,mk({cu:1,cv:.5}),g,3); console.log('sail h',tr.hours.toFixed(2),'min depth',tr.minDepth); assert(tr.minDepth>=2.5);
assert(run(100).error);
// tide turns
const ts=[...Array(48)].map((_,i)=>T0+i*C.HOUR), lv=ts.map((_,i)=>2*Math.cos((i-3.4)/12.42*2*Math.PI)); const u=C.turns(ts,lv); near((u[0].t-T0)/C.HOUR,3.4,.05,'HW'); near(u[0].h,2,.03,'HW h'); assert(u[0].high&&!u[1].high);
// shrink stays conservative
const s=g.shrink(3); assert(s.at(50.7,-1.149)>0);
// open-water optimality: straight line
const g3=new C.Grid({w:700,h:700,z:new Float32Array(490000).fill(-20),west:-1.6,north:51,dx:1/960,dy:1/960}); t=Date.now();
r=C.plan({grid:g3,points:[[50.95,-1.5],[50.4,-1]],need:3,t0:T0,boat:S,wx:mk({wu:8,wv:3}),sea:mk({cu:1,cv:0})}); console.log('490k cells',Date.now()-t,'ms, pts',r.way.length); assert(r.way.length<=4);
// a line that clips the corner of a shallow cell is not clear, and the depth report sees it
{ const z=new Float32Array(100).fill(-20); z[4*10+4]=-1; const g=new C.Grid({w:10,h:10,z,west:0,north:10,dx:1,dy:1}),P=C.prepare(g,3),a=[9.5,.5],b=[1.5,8.62],m=new C.Boat({type:'motor'});
  assert(!C.clear(P,a,b),'corner clip'); assert(!C.clear(P,b,a),'corner clip reversed'); near(C.timeRoute([a,b],T0,m,null,null,g).minDepth,1,1e-6,'corner depth'); assert(C.clear(P,[9.5,.5],[9.5,9.5])); assert(C.clear(P,[9.5,.5],[.5,.5])); assert(!C.clear(P,[9.5,4.5],[.5,4.5])); }
// tide is never carried into places with no data
{ const N=NaN,f=new C.Field({nx:2,ny:1,nt:2,west:0,south:50,dx:1,dy:1,t0:T0,vars:{cu:Float32Array.of(3,N,3,N),cv:Float32Array.of(0,N,0,N)}});
  near(f.get('cu',50,.2,T0),3,1e-6,'near data'); assert(Number.isNaN(f.get('cu',50,.8,T0)),'no data'); const x=C.conditions(M,null,f,50,.8,T0,0); assert(!x.tide); near(x.sog,6,1e-6,'no tide');
  const r=C.timeRoute([[50,0],[50,1]],T0,M,null,f,null); assert(r.noTide>.4&&r.noTide<.6,'share '+r.noTide); }
console.log('ALL PASS');
