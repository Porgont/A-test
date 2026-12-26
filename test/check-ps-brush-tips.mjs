// Run with node test/check-ps-brush-tips.mjs. No browser, fonts, canvas or fixture files needed.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";

const source=readFileSync(new URL("../src/utility/ps-brush-tips.js",import.meta.url),"utf8");
const math=Object.create(Math);
math.random=()=>assert.fail("Brush generation must not depend on global RNG state");
const create=vm.runInNewContext(source+"\ncreatePsBrushTips",{Math:math,Uint8Array,Float32Array});
const {presets,tips}=create();
const ids=new Set(),groups=new Set(),references=new Set();
assert(presets.length>=32);
assert.deepEqual(Array.from(presets.slice(0,6),p=>p.name),[
  "柔边圆","硬边圆","柔边圆 压力大小","硬边圆 压力大小","柔边圆 压力不透明度","硬边圆 压力不透明度"
]);
for(const [i,p] of presets.slice(0,6).entries()){
  assert.equal(p.group,"常规画笔");assert.equal(p.shape,"round");assert.equal(p.hard,i%2===0?0:100);
  assert.equal(p.pressureSize,i===2||i===3);assert.equal(p.pressureOp,i===4||i===5);
}
const ranges={
  size:[1,300],hard:[0,100],opacity:[1,100],flow:[1,100],smooth:[0,100],spacing:[1,200],
  angle:[-180,180],roundness:[1,100],minSize:[0,100],minOp:[0,100],minFlow:[0,100],
  scatter:[0,200],sizeJitter:[0,100],angleJitter:[0,180]
};
for(const p of presets){
  assert.match(p.id,/^[a-z][a-z0-9-]*$/);
  assert(!ids.has(p.id)&&p.name.trim(),p.id);ids.add(p.id);groups.add(p.group);
  assert(["round","square","sample"].includes(p.shape),p.id);
  for(const [key,[min,max]] of Object.entries(ranges)){
    assert(Number.isFinite(p[key])&&p[key]>=min&&p[key]<=max,p.id+"."+key);
  }
  for(const key of ["pressureSize","pressureOp","pressureFlow","follow"])assert.equal(typeof p[key],"boolean",p.id+"."+key);
  if(p.shape==="sample"){
    assert(Object.hasOwn(tips,p.tip),p.id+" missing tip");references.add(p.tip);
  }
}
assert.deepEqual([...groups],["常规画笔","干介质画笔","湿介质画笔","特殊效果画笔"]);
assert.deepEqual([...new Set(Array.from(presets,p=>p.group))],Array.from(presets.filter((p,i)=>i===0||p.group!==presets[i-1].group),p=>p.group));
assert.deepEqual(references,new Set(Object.keys(tips)));

// Saved settings can still resolve the original seven IDs to the same shape and pressure behavior.
const originals=[
  ["soft-round","柔边圆","round",0],["hard-round","硬边圆","round",100],
  ["soft-square","柔边方","square",0],["hard-square","硬边方（正方形）","square",100],
  ["hard-round-pressure","硬边圆 压力大小","round",100,"pressureSize"],
  ["soft-round-pressure","柔边圆 压力不透明度","round",0,"pressureOp"],
  ["hard-square-pressure","硬边方 压力不透明度","square",100,"pressureOp"]
];
for(const [id,name,shape,hard,pressure] of originals){
  const p=presets.find(v=>v.id===id);
  assert.deepEqual([p.name,p.group,p.shape,p.hard],[name,"常规画笔",shape,hard]);
  for(const k of ["pressureSize","pressureOp","pressureFlow"])assert.equal(p[k],pressure===k,id);
}
const studio=presets.find(p=>p.id==="studio-pen");
assert.deepEqual([studio.size,studio.hard,studio.pressureSize,studio.opacity,studio.flow,studio.spacing],[18,75,true,100,100,12]);

// Materialize the same tips in reverse order. Each brush owns its seed and remains stable on re-selection.
const other=create().tips,seen=[];
for(const id of [...references].reverse())void other[id];
for(const id of references){
  const tip=tips[id],{width:w,height:h,alpha}=tip;
  assert.equal(tips[id],tip,id+" failed to cache");
  assert(w>=128&&w<=256&&h>=128&&h<=256&&alpha instanceof Uint8Array,id);
  assert.equal(alpha.length,w*h);
  assert.deepEqual(alpha,other[id].alpha,id+" is not repeatable");
  assert(!seen.some(bytes=>bytes.equals(alpha)),id+" duplicated another mask");seen.push(Buffer.from(alpha));
  const ink=alpha.reduce((sum,v)=>sum+v,0)/(w*h*255);
  assert(ink>.02&&ink<.85&&alpha.some(v=>v>145),id+" has insufficient contrast");
  assert(!alpha.some((v,k)=>v&&(k<w||k>=w*(h-1)||k%w===0||k%w===w-1)),id+" touches the texture boundary");
}

const hatch=tips.hatch;
let bands=0,previous=false;
for(let y=0;y<hatch.height;y++){
  const hit=hatch.alpha.subarray(y*hatch.width,(y+1)*hatch.width).some(a=>a>154);
  if(hit&&!previous)bands++;previous=hit;
}
assert.equal(bands,5,"Hatching channels have merged");
const wash=tips.wash;
function averageWash(lo,hi){
  let sum=0,count=0;
  for(let y=0;y<wash.height;y++)for(let x=0;x<wash.width;x++){
    const u=Math.abs((x+.5)/wash.width-.5)*2,v=Math.abs((y+.5)/wash.height-.5)*2;
    if(u<.23&&v>=lo&&v<hi){sum+=wash.alpha[y*wash.width+x];count++}
  }
  return sum/count;
}
assert(averageWash(.55,.79)>averageWash(0,.31)*1.2,"Watercolor lost its pigment rim");
console.log("PASS",presets.length,"brushes,",references.size,"distinct deterministic tips, legacy presets, hatching and watercolor");
