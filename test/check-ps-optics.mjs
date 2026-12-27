import {readFile} from "node:fs/promises";
import assert from "node:assert/strict";
import vm from "node:vm";

const window={};
vm.runInNewContext(await readFile(new URL("../src/utility/ps-optics.js",import.meta.url),"utf8"),
  {window,Uint8ClampedArray});
const {defs,apply,tools,gesture,draw}=window.PsOptics;
const lens="lensCorrection",wide="adaptiveWide";
const defaults=kind=>Object.fromEntries(defs[kind].fields.map(f=>[f[0],f[6]]));
const near=(actual,want,tol=.01)=>assert.ok(Math.abs(actual-want)<tol,actual+" expected "+want);
const sample=(w,h,fn)=>{
  const data=new Uint8ClampedArray(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)data.set(fn(x,y),(x+y*w)*4);
  return data;
};
const w=161,h=121,mx=(w-1)/2,my=(h-1)/2;
const source=sample(w,h,(x,y)=>[x,y,155,255]),copy=source.slice();
const pix=(out,x,y)=>Array.from(out.slice((y*w+x)*4,(y*w+x+1)*4));
const corner=(out)=>pix(out,0,0);
for(const kind of [wide,lens]){
  assert.ok(tools(kind).length>=3);
  const p=defaults(kind);
  for(const [,label,min,max,step,,def,choices] of defs[kind].fields){
    assert.ok(label.length&&step>0&&def>=min&&def<=max);
    if(choices)assert.equal(choices.length,max-min+1);
  }
  const before=JSON.stringify(p);
  const out=apply(kind,p,w,h,source);
  assert.ok(out instanceof Uint8ClampedArray);
  assert.equal(out.length,source.length);assert.notEqual(out,source);
  assert.deepEqual(pix(out,mx,my),pix(source,mx,my));
  assert.equal(JSON.stringify(p),before);assert.deepEqual(source,copy);
}
assert.deepEqual(apply(lens,{},w,h,source),source);
assert.deepEqual(apply(wide,{amount:0},w,h,source),source);
const projection=new Set();
for(let mode=0;mode<5;mode++){
  const out=apply(wide,{projection:mode,focal:17},w,h,source);
  projection.add(corner(out).join());
}
assert.equal(projection.size,5,"different projection models must produce distinct sampling maps");
const p={...defaults(lens),angle:90};
const clockwise=apply(lens,p,w,h,source);
assert.deepEqual(pix(clockwise,mx+30,my),pix(source,mx,my-30));
assert.equal(corner(clockwise)[3],0);
for(const edge of [1,2])assert.equal(corner(apply(lens,{angle:90,edge},w,h,source))[3],255);
const crop=apply(lens,{scale:200},w,h,source);
assert.deepEqual(pix(crop,mx+40,my),pix(source,mx+20,my));
const fix=apply(lens,{distortion:90},w,h,source);
assert.ok(pix(fix,mx+75,my)[0]<mx+75);
assert.notDeepEqual(apply(lens,{vertical:50},w,h,source),apply(lens,{horizontal:50},w,h,source));
const chroma=apply(lens,{red:-100},w,h,source);
const before=pix(source,159,7),after=pix(chroma,159,7);
assert.ok(before[0]>after[0]);assert.deepEqual(before.slice(1),after.slice(1));
const shade=apply(lens,{vignette:-75},w,h,source);
assert.ok(corner(shade)[2]<100);assert.deepEqual(pix(shade,mx,my),pix(source,mx,my));
// Interpolation next to a fully transparent green texel must preserve red.
const rgba=Uint8ClampedArray.of(255,0,0,255,0,255,0,0);
const mixed=apply(lens,{offsetX:25},2,1,rgba);
assert.deepEqual(Array.from(mixed.slice(4)),[255,0,0,128]);
const gestureLine=(kind,p,tool,a,b,extra={})=>{
  const start=structuredClone(p),initial=JSON.stringify(start);
  const event={phase:"down",x:a[0],y:a[1],sx:a[0],sy:a[1],w:800,h:600,px:1,dx:0,dy:0,start,...extra};
  let changed=gesture(kind,p,tool,event);
  for(const [phase,t] of [["move",.5],["move",1],["up",1]]){
    changed=gesture(kind,p,tool,{...event,phase,x:a[0]+(b[0]-a[0])*t,y:a[1]+(b[1]-a[1])*t})||changed;
  }
  assert.equal(JSON.stringify(start),initial,"start state was mutated");
  assert.equal(JSON.stringify(p),JSON.stringify(JSON.parse(JSON.stringify(p))));
  return changed;
};
const l=defaults(lens);
assert.ok(gestureLine(lens,l,"straighten",[.2,.2],[.8,.4]));near(l.angle,-14,.1);
assert.ok(gestureLine(lens,l,"distort",[.5,.5],[.8,.8]));assert.ok(l.distortion>0);
assert.ok(gestureLine(lens,l,"move",[.5,.5],[.6,.3]));near(l.offsetX,10);near(l.offsetY,-20);
const c={...defaults(wide),projection:2};
assert.ok(gestureLine(wide,c,"constraint",[.12,.4],[.88,.6],{shift:true}));
assert.equal(c.constraints.length,1);assert.equal(c.constraints[0].axis,"level");
assert.ok(gestureLine(wide,c,"edit",[.5,.5],[.5,.64]));
near(c.constraints[0].my,.64);
const straight=apply(wide,c,w,h,source);
near(pix(straight,mx,my)[1],.64*h-.5,1);
assert.ok(pix(straight,30,my)[1]<my&&pix(straight,130,my)[1]>my);
// A sampled quadratic in the source should appear on the straight horizontal target.
const curveY=x=>{
  const t=(x+.5-.12*w)/(.76*w);
  return h*(.4+.2*t+4*t*(1-t)*.14)-.5;
};
const line=sample(w,h,(x,y)=>[Math.abs(y-curveY(x))<1.75?255:0,0,0,255]);
const corrected=apply(wide,c,w,h,line);
for(let i=30;i<132;i+=10)assert.ok(pix(corrected,i,my)[0]>170,"deviation at x="+i);
// The same object must work at preview and export sizes without rescaling.
const full=sample(w*3,h*3,(x,y)=>[(x-1)/3,(y-1)/3,155,255]);
const fullResult=apply(wide,c,w*3,h*3,full);
for(let i=26;i<135;i+=9){
  near(fullResult[((my*3+1)*w*3+3*i+1)*4+1],pix(straight,i,my)[1],1.1);
}
assert.ok(gestureLine(wide,c,"upright",[.28,.12],[.33,.81]));assert.equal(c.constraints.length,2);
assert.ok(gestureLine(wide,c,"delete",[.28,.12],[.28,.12]));assert.equal(c.constraints.length,1);
assert.ok(gestureLine(wide,c,"constraint",[.5,.64],[.5,.64],{alt:true}));assert.equal(c.constraints.length,0);
assert.ok(!gestureLine(wide,c,"level",[.1,.1],[.1,.1]));
assert.ok(gestureLine(wide,c,"level",[.2,.5],[.8,.5]));
assert.ok(gestureLine(wide,c,"edit",[.2,.5],[.15,.46]));near(c.constraints[0].x1,.15);
const counts={};
const ctx=new Proxy({}, {get:(_,name)=>(...args)=>{
  counts[name]=(counts[name]||0)+1;
  assert.ok(!args.some(x=>typeof x==="number"&&!Number.isFinite(x)));
}});
draw(wide,c,ctx,w,h,"edit",.8);
assert.equal(counts.save,counts.restore);assert.equal(counts.arc,3);assert.equal(counts.quadraticCurveTo,1);
assert.throws(()=>apply(wide,{},0,1,source),/dimensions/);
assert.throws(()=>apply(lens,{},120,120,source),/dimensions/);
assert.throws(()=>apply("constructor",{},w,h,source),/Unknown/);
const invalid={focal:Infinity,angle:NaN,crop:-1,edge:101,grid:null,constraints:[null,{},0,{x1:NaN}]};
for(const kind of [wide,lens]){
  const pixel=Uint8ClampedArray.of(13,21,39,255);
  assert.deepEqual(apply(kind,invalid,1,1,pixel),pixel);
  assert.equal(apply(kind,invalid,w,h,source).length,source.length);
}
assert.deepEqual(source,copy);
console.log("PASS optics projection models, distortion, perspective, rotation, fringes, vignette, edge and alpha sampling");
console.log("PASS lens gestures, straightening a quadratic, editing and removing constraints, preview/export consistency, validation");
