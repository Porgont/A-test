// The brush sampler runs on ordinary JS arrays. These tests require no browser, DOM, canvas or native driver.
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
const createInk=Function(readFileSync(new URL("../src/utility/ps-ink.js",import.meta.url),"utf8")+"\nreturn createPsInk;")();
const tips={stamp:{width:3,height:2,alpha:new Uint8Array([255,255,255,255,0,0])}};
const ink=createInk(tips);
let total=0;
function test(name,fn){fn();console.log("PASS",name);total++}
const point=[60.5,60.5],line=[[20.5,60.5],[210.5,60.5]];
function raster(cfg={},pts=[point],opt={}){
  const params={width:240,height:125,seed:417,fg:"#ed2365",...opt};
  const {width,height}=params;
  const stroke=ink.begin({size:24,...cfg},params);
  const img=new Uint8ClampedArray(width*height*4);
  for(const p of pts)stroke.point(...p);
  stroke.finish();
  const dirty=stroke.flush((t,d)=>{
    assert.equal(d.length,t.w*t.h*4);
    for(let i=0;i<t.h;i++)img.set(d.subarray(i*t.w*4,(i+1)*t.w*4),((i+t.y)*width+t.x)*4);
  });
  assert.equal(stroke.flush(()=>assert.fail("already flushed")),null);
  const rgba=(x,y)=>Array.from(img.subarray((y*width+x)*4,(y*width+x+1)*4));
  const alpha=(x,y)=>rgba(x,y)[3];
  const span=(x)=>Array.from({length:height},(_,y)=>alpha(x,y)>90).filter(Boolean).length;
  const coverage=img.reduce((a,n,i)=>a+(i%4===3?n:0),0);
  return {rgba,alpha,span,coverage,img,dirty,tiles:stroke.tiles};
}
test("normalized settings are bounded and stable",()=>{
  const cfg=ink.normalize({size:-80,angle:4000,mode:"oops",flow:Infinity,pressureSize:true,color:"var(--bad)",hard:500,name:" a "+String.fromCharCode(0)});
  assert.deepEqual([cfg.size,cfg.angle,cfg.mode,cfg.flow,cfg.sizeControl,cfg.color,cfg.hard,cfg.name],[1,180,"source-over",100,"pressure","#000000",100,"a"]);
  assert.deepEqual(ink.normalize(cfg),cfg);
  assert.equal(ink.nib("constructor"),null);
});
test("pressure, tilt, angle and symmetry share the primary cursor footprint",()=>{
  const cfg=ink.normalize({size:80,angle:35,roundness:65,sizeControl:"pressure",minSize:8,roundControl:"tilt",minRound:10});
  const s=ink.begin(cfg,{width:500,height:300,symmetry:"both"});
  const pen={pressure:.12,tiltX:45,tiltY:0};
  s.point(50,90,pen);
  assert.deepEqual(ink.cursor(cfg,pen),[s.footprint.w,s.footprint.h]);
  assert.ok(Math.abs(s.footprint.angle-35)<1e-7);
  assert.ok(Math.abs(s.footprint.w-80*(.08+.92*.12))<1e-7);
  assert.ok(Math.abs(s.footprint.h-s.footprint.w*.65*.55)<1e-7);
  const fixed=ink.normalize({...cfg,pose:true,overridePressure:true,pressure:50});
  assert.ok(Math.abs(ink.cursor(fixed,null)[0]-80*.54)<1e-7);
  const taper=ink.begin({size:80,spacing:1,sizeControl:"fade",fade:8,minSize:5},{width:350,height:150});
  taper.point(50,70);assert.equal(taper.footprint.w,80);
  taper.point(180,70);assert.equal(taper.footprint.w,4);
  const stamp=ink.begin({size:102,shape:"sample",tip:"stamp",angleControl:"twist",dual:true,dualSize:7},{width:500,height:300});
  stamp.point(220,150,{pressure:.3,twist:72});
  assert.deepEqual(stamp.footprint,{w:102,h:68,angle:72});
});
test("pixel dots, partial edge tiles, no drawing beyond the canvas",()=>{
  const r=raster({size:1},[[239.99,124.9]]);
  assert.deepEqual(r.dirty,{x:239,y:124,w:1,h:1});assert.equal(r.coverage,255);
  assert.deepEqual(r.rgba(239,124),[237,35,101,255]);
  for(const p of [[-1,40],[240.01,5],[2,-1],[20,125],[NaN,10],[2,Infinity]])assert.equal(raster({size:1},[p]).coverage,0);
  const stroke=ink.begin({size:7},{width:16384,height:16384});stroke.point(35,25);
  assert.equal(stroke.tiles.size,1);assert.ok(stroke.tiles.values().next().value.data.length<=96*96*4);
});
test("fixed spacing is independent of input event grouping",()=>{
  const cfg={spacing:25,hard:80,scatter:18,scatterBoth:true,angleJitter:60,roundness:40,flow:45};
  const a=raster(cfg,line),b=raster(cfg,Array.from({length:20},(_,i)=>[20.5+i*10,60.5]));
  assert.deepEqual(a.img,b.img);assert.ok(a.coverage>0);
  assert.notDeepEqual(a.img,raster({...cfg,spacing:43},line).img);
});
test("size, opacity and flow react to real pressure values, mouse remains full strength",()=>{
  const ps=[[20,60,{pressure:.08}],[211,60,{pressure:.95}]];
  const r=raster({sizeControl:"pressure"},ps);
  assert.ok(r.span(28)<r.span(190)*.4);
  const mouse=raster({sizeControl:"pressure",opacityControl:"pressure"},line);
  assert.equal(mouse.span(70),raster({},line).span(70));assert.equal(mouse.alpha(100,60),255);
  for(const k of ["opacityControl","flowControl"]){
    const a=raster({[k]:"pressure"},[[...point,{pressure:.2}]]),b=raster({[k]:"pressure"},[[...point,{pressure:.9}]]);
    assert.ok(a.alpha(60,60)<b.alpha(60,60)/2);
  }
  const pressure=curve=>raster({curve,sizeControl:"pressure"},[[...point,{pressure:.5}]]).span(60);
  assert.ok(pressure("soft")>pressure("linear")&&pressure("firm")<pressure("linear"));
});
test("pose overrides and tilt change the footprint independently of hardware",()=>{
  const p={pose:true,overridePressure:true,pressure:50,sizeControl:"pressure",minSize:0};
  assert.equal(raster(p).span(60),raster(p,[[...point,{pressure:.99}]]).span(60));
  assert.equal(raster(p).span(60),13);
  const a={roundness:20,angleControl:"tilt"};
  assert.ok(raster(a,[[...point,{tiltY:45}]]).span(60)>raster(a,[[...point,{tiltX:45}]]).span(60)*3);
  assert.ok(raster({...a,angleControl:"twist"},[[...point,{twist:90}]]).span(60)>20);
});
test("flow builds as long as the airbrush stays down, pressure limits the maximum",()=>{
  const s=ink.begin({size:8,build:true,flow:25,opacityControl:"pressure",minOp:0},{width:32,height:32});
  s.point(10.5,10.5,{pressure:.5});
  const at=()=>{let n;s.flush((t,d)=>n=d[(10*32+10)*4+3]);return n};
  const before=at();s.buildup();const during=at();
  for(let i=0;i<60;i++)s.buildup();const after=at();
  assert.ok(before>0&&before<during&&during<after&&after<=128&&after>=124);
});
test("texture, grain, wet edges, scatter and secondary tips produce actual coverage changes",()=>{
  const n=raster({},line).coverage;
  for(const cfg of [{texture:true},{wet:true},{noise:true},{dual:true,dualSize:7},{texture:true,texEach:true,textureType:"dots"}]){
    const r=raster(cfg,line);assert.ok(r.coverage>0&&r.coverage<n);
  }
  assert.ok(raster({scatter:140,count:6},line).coverage>n);
  assert.ok(raster({hard:0}).coverage<raster({hard:100}).coverage);
});
test("sample mask, flip and angle are applied at rasterization",()=>{
  const cfg={shape:"sample",tip:"stamp",size:42};
  const a=raster(cfg),b=raster({...cfg,flipX:true});
  assert.ok(a.alpha(42,71)>a.alpha(78,71)+130);
  assert.ok(b.alpha(42,71)<b.alpha(78,71));
  assert.notDeepEqual(a.img,raster({...cfg,angle:90}).img);
});
test("symmetry reflects ink and mask strokes stay monochrome",()=>{
  const cfg={colors:true,hueJitter:100,perTip:true,satJitter:20};
  const a=raster(cfg,[[30,28]],{symmetry:"both",mono:true});
  for(const [x,y] of [[30,28],[210,28],[30,97],[210,97]])assert.deepEqual(a.rgba(x,y),[237,35,101,255]);
  assert.notDeepEqual(raster(cfg,line).rgba(45,60),raster(cfg,line).rgba(160,60));
  assert.deepEqual(raster({...cfg,perTip:false},line).rgba(45,60),raster({...cfg,perTip:false},line).rgba(160,60));
});
test("stroke smoothing can catch up to the exact endpoint without a second history entry",()=>{
  for(const catchUp of [true,false]){
    const a=raster({smooth:100,catchUp},line);
    assert.equal(a.alpha(210,60)>0,catchUp);
  }
});
test("motion filtering removes jitter and expression restores detail only when active",()=>{
  const norm=ink.normalize({motionFilter:180,motionExpr:-5});
  assert.equal(norm.motionFilter,100);assert.equal(norm.motionExpr,0);
  const pts=Array.from({length:81},(_,i)=>[30+i*2.2,60.5+Math.sin(i*.95)*4]);
  const band=r=>{let lo=999,hi=-1;for(let y=0;y<125;y++)for(let x=0;x<240;x++)if(r.alpha(x,y)>90){lo=Math.min(lo,y);hi=Math.max(hi,y)}return hi-lo+1};
  const raw=raster({size:10},pts);
  const off=raster({size:10,motionFilter:0,motionExpr:100},pts);
  assert.deepEqual(off.img,raw.img);
  const filtered=raster({size:10,motionFilter:40},pts);
  const expr=raster({size:10,motionFilter:40,motionExpr:80},pts);
  assert.ok(band(filtered)<band(raw),"motion filtering should reduce vertical jitter");
  assert.ok(band(expr)>band(filtered)&&band(expr)<=band(raw),"expression restores some stroke detail");
  assert.ok(filtered.alpha(Math.round(pts[80][0]),Math.round(pts[80][1]))>0,"filtered stroke catches up to final pointer");
});
test("taper start, speed response and pressure smoothing are opt-in and affect ink",()=>{
  const base=ink.normalize({});
  assert.deepEqual([base.pressureSmooth,base.taperStart,base.speedSize,base.speedFlow],[0,0,0,0]);
  const clamped=ink.normalize({pressureSmooth:180,taperStart:-5,speedSize:140,speedFlow:-1});
  assert.deepEqual([clamped.pressureSmooth,clamped.taperStart,clamped.speedSize,clamped.speedFlow],[100,0,100,0]);
  const taperPts=Array.from({length:106},(_,i)=>[10+i*2,60.5]);
  const plainTaper=raster({size:16,hard:100,spacing:8},taperPts);
  const tapered=raster({size:16,hard:100,spacing:8,taperStart:100},taperPts);
  assert.ok(tapered.span(160)>tapered.span(13)*2,"taper makes the beginning much thinner");
  assert.ok(Math.abs(tapered.span(160)-plainTaper.span(160))<=2,"taper settles to full width");
  const slow=Array.from({length:46},(_,i)=>[30+i*4,60.5]),fast=Array.from({length:10},(_,i)=>[30+i*20,60.5]);
  const slowR=raster({size:16,hard:100,spacing:8,speedSize:100},slow),fastR=raster({size:16,hard:100,spacing:8,speedSize:100},fast);
  assert.ok(slowR.span(100)>fastR.span(100)*2,"fast movement thins the brush");
  const wiggle=Array.from({length:101},(_,i)=>[20+i*2,60.5,{pressure:i%2?.12:1}]);
  const rawP=raster({size:24,hard:100,spacing:6,sizeControl:"pressure",minSize:20},wiggle);
  const smoothP=raster({size:24,hard:100,spacing:6,sizeControl:"pressure",minSize:20,pressureSmooth:85},wiggle);
  const spread=r=>{const s=[];for(let x=90;x<=130;x+=2)s.push(r.span(x));return Math.max(...s)-Math.min(...s)};
  assert.ok(spread(smoothP)<spread(rawP),"pressure smoothing reduces stroke width oscillation");
});
test("zero-phase motion filtering exposes a provisional tail without committing it",()=>{
  const s=ink.begin({size:8,motionFilter:60,motionExpr:0},{width:240,height:125});
  for(let i=0;i<20;i++)s.point(30+i*3,60+Math.sin(i)*2);
  const tail=s.preview();
  assert.ok(tail&&tail.length>=2,"unsettled tail is available for preview");
  assert.equal(s.preview().length,tail.length);
  s.finish();
  assert.equal(s.preview(),null,"preview clears once the stroke settles");
});
test("Apple Pencil Pro twist roll rotates angled brushes when enabled",()=>{
  const cfg={size:28,angle:0,roundness:35,hard:100,spacing:6};
  const pen=p=>({pressure:.8,twist:p});
  const flat=raster(cfg,[[60.5,60.5,pen(0)]]),turned=raster({...cfg,twistRoll:true},[[60.5,60.5,pen(90)]]);
  const legacy=raster(cfg,[[60.5,60.5,pen(90)]]);
  assert.notDeepEqual(flat.img,turned.img);
  assert.deepEqual(flat.img,legacy.img);
  const stroke=ink.begin({...cfg,twistRoll:true},{width:240,height:125,fg:"#000000"});
  stroke.point(20.5,60.5,pen(0));stroke.point(120,60.5,pen(90));stroke.point(210.5,60.5,pen(90));stroke.finish();
  let n=0;stroke.flush((t,d)=>{for(let i=3;i<d.length;i+=4)n+=d[i]});
  assert.ok(n>0);
});
console.log(total+" brush engine checks passed.");