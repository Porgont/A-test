import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const {processPhoto,models,match,readMeta}=new Function(read("src/utility/ps-lens-data.js")+"\n"+read("src/utility/ps-camera-core.js")+"\nreturn {processPhoto:psPhotoProcess,models:PS_LENS_DATA,match:psMatchLens,readMeta:psReadPhotoMeta}")();
const w=96,h=64,src=new Uint8ClampedArray(w*h*4);
let seed=4;
function noise(){seed=Math.imul(seed,1664525)+1013904223|0;return (seed>>>28)-8}
for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=(y*w+x)*4,v=(x<w/2?64:195)+noise();
  src[i]=v+noise();src[i+1]=v;src[i+2]=v+noise();src[i+3]=y<4?0:y<12?92:255;
  if(!src[i+3])src.fill(0,i,i+3);
}
const apply=(p,rect)=>processPhoto(src,w,h,p,rect);
assert.deepEqual(apply({}),src);
const smooth=apply({luminance:85,colorNoise:90,detail:35});
let before=0,after=0,oldC=0,newC=0;
for(let i=0;i<src.length;i+=4){
  assert.equal(smooth[i+3],src[i+3],"alpha changed");
  if(!src[i+3])continue;
  const v=i/4%w<w/2?64:195;
  before+=(src[i+1]-v)**2;after+=(smooth[i+1]-v)**2;
  oldC+=Math.abs(src[i]-src[i+1]);newC+=Math.abs(smooth[i]-smooth[i+1]);
}
assert.ok(after<before*.45&&newC<oldC*.6,"failed to reduce noise");
const middle=4*(32*w+48);
assert.ok(smooth[middle]-smooth[middle-4]>105,"smoothed across strong edge");
console.log("PASS Identity, denoising, transparent pixels, color noise and edge preservation");
const match35=match({make:"SONY",lens:"FE 35mm F1.4 GM",focal:35});
assert.ok(match35?.model.includes("SEL35F14GM"));assert.equal(match35.shade,undefined);
assert.equal(match({make:"Sony",lens:"SEL35F14GM",focal:35}),match35);
assert.equal(match({make:"Other",lens:"FE 35mm F1.4 GM",focal:35}),null);
assert.equal(match({make:"Sony",lens:"FE 35mm F1.4 GM",focal:50}),null);
const zoom=match({make:"Sony",lens:"E 18-135mm F3.5-5.6 OSS",focal:29});
assert.ok(zoom?.distortion.length>1);assert.notDeepEqual(apply({lens:zoom.model,enabled:true,focal:29}),src);
assert.deepEqual(apply({lens:"unknown",enabled:true}),src);
for(const lens of models){
  assert.equal(match({make:"Sony",lens:lens.model}),lens);
  const result=apply({lens:lens.model,focal:lens.distortion[0][0],aperture:4,enabled:true,removeCA:true});
  assert.ok(result[middle+3]===255&&result[middle+1]>20,"invalid coefficients for "+lens.model);
}
console.log("PASS "+models.length+" Sony E/FE profiles, exact match, aperture and focal calibration, safe fallback");
const p={temperature:17,tint:-5,exposure:-.05,luminance:90,colorNoise:45,contrast:16,saturation:17,sharpen:40,detail:55,distortion:-20,vignette:-25,midpoint:30,removeCA:true,redCyan:-18,blueYellow:20,scale:110,lens:zoom.model,enabled:true,aperture:5,focal:29};
const out=apply(p),r={x:11,y:3,w:73,h:49},crop=apply(p,r);
for(let y=0;y<r.h;y++){
  const pos=4*((y+r.y)*w+r.x);
  assert.deepEqual(crop.slice(y*r.w*4,(y+1)*r.w*4),out.slice(pos,pos+r.w*4));
}
console.log("PASS 100% crop equals full-resolution output, including lens and neighborhood filters");
// Single IFD and ExifIFD. Avoid confusing GPS, serial or owner strings with a lens.
for(const endian of ["LE","BE"]){
  const b=Buffer.alloc(168),put16=(i,v)=>b["writeUInt16"+endian](v,i),put32=(i,v)=>b["writeUInt32"+endian](v,i);
  const tag=(i,t,ty,n,v)=>{put16(i,t);put16(i+2,ty);put32(i+4,n);put32(i+8,v)};
  b.write(endian==="LE"?"II":"MM",0);put16(2,42);put32(4,8);put16(8,2);
  tag(10,271,2,5,90);tag(22,0x8769,4,1,40);put16(40,3);
  tag(42,0xa434,2,18,100);tag(54,0x920a,5,1,120);tag(66,0x829d,5,1,128);
  b.write("SONY",90);b.write("FE 35mm F1.4 GM",100);put32(120,35);put32(124,1);put32(128,14);put32(132,10);b.write("do not read this",148);
  const jpg=Buffer.alloc(12);jpg.writeUInt32BE(0xffd8ffe1);jpg.writeUInt16BE(b.length+8,4);jpg.write("Exif",6);
  const png=Buffer.alloc(16);png.writeUInt32BE(0x89504e47);png.writeUInt32BE(b.length,8);png.write("eXIf",12);
  for(const header of [jpg,png]){
    const meta=await readMeta(new Blob([header,b]));
    assert.equal(match(meta),match35);assert.equal(meta.aperture,1.4);assert.ok(!JSON.stringify(meta).includes("do not read"));
  }
}
assert.equal(await readMeta(new Blob([Uint8Array.of(0xff,0xd8,0xff,0xe1,0x00)])),null);
console.log("PASS Limited optical metadata from JPEG and PNG in both byte orders, malformed input fallback");
console.log("4 passed, 0 failed");
