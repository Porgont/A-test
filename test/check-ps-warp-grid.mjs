// Cubic patch subdivision must not modify artwork, including previously edited tangents.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const code=readFileSync(new URL("../src/utility/ps-warp.js",import.meta.url),"utf8");
const g=vm.runInNewContext(code+"\ncreatePsWarpGrid()");
const w=g.freshWarp(3,2);
assert.equal(w.delta.length,140);
const original=Array.from(w.delta,(_,i)=>Math.sin(i*6.179)*.11);
w.delta.set(original);
const points=Array.from({length:415},(_,i)=>[i/414,(i*17%101)/100]);
const evaluate=()=>points.flatMap(([x,y])=>Object.values(g.warpDelta(w,x,y)));
function check(a,b,reason){
  assert.equal(a.length,b.length);const err=Math.max(...a.map((n,i)=>Math.abs(n-b[i])));
  assert(err<1e-9,reason+" "+err);
}
const ref=evaluate();
for(const [axis,t] of [["x",.245],["y",.378],["x",.851],["y",.865]]){
  assert(g.editLine(w,axis,t));check(evaluate(),ref,"split changed curve");
}
assert(!g.editLine(w,"x",.245));
for(const [axis,t] of [["y",.865],["x",.245],["x",.851],["y",.378]]){
  assert(g.editLine(w,axis,t,true));check(evaluate(),ref,"remerge changed curve");
}
check(original,Array.from(w.delta),"net not restored");
assert(!g.editLine(w,"y",0,true));assert(!g.editLine(w,"x",1,true));
const blank=g.freshWarp(2,4);
const h=g.handles(blank,4).find(p=>p.a===1);assert(g.linked(blank,4));
g.pullHandle(blank,blank.delta.slice(),h,.02,.03);
const other=g.handles(blank,4).find(p=>p.a===-1);
assert.equal(other.dy,-.03);assert.equal(other.dx,-.02);
g.toggle(blank,4);g.pullHandle(blank,blank.delta.slice(),h,.02,.03);
assert.equal(g.handles(blank,4).find(p=>p.a===-1).dy,-.03);
const saved=JSON.parse(JSON.stringify(g.copy(blank)));
assert.deepEqual([...g.read(saved).delta],[...blank.delta]);assert.equal(g.read({...saved,n:99}),null);
for(const [cols,rows] of [[12,12],[3,5],[5,4],[12,1],[1,1]]){
  g.resizeWarpGrid(w,cols,rows);assert.equal(w.n,cols);assert.equal(w.m,rows);
  assert(w.delta.every(Number.isFinite));assert(g.read(g.copy(w)));
}
console.log("PASS exact subdivision and rejoin, unison/independent handles, JSON validation and custom warp grids");