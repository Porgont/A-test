import assert from "node:assert/strict";
import {readFileSync,writeFileSync} from "node:fs";
import {join} from "node:path";
const cm=Function(readFileSync(new URL("../src/utility/ps-color-modes.js",import.meta.url),"utf8")+"\nreturn createPsColorModes();")();
const mode=(space,depth,options)=>cm.normalize({space,depth,...options});
const bytes=[255,0,0,255,0,255,0,255,0,0,255,255,255,255,255,255,0,0,0,255,128,128,128,128];
const img={width:3,height:2,getContext:()=>({getImageData:()=>({data:Uint8ClampedArray.from(bytes)})})};
assert.equal(mode("cmyk",32).depth,16);
assert.equal(mode("indexed",16).depth,8);
assert.equal(mode("bitmap",8).depth,1);
assert.equal(mode("gray",32).depth,32);
assert.equal(mode("__proto__",8).space,"rgb");
assert.deepEqual([...cm.encodeRows(bytes,3,2,mode("cmyk",8),true).slice(0,10)],[0,255,255,0,255,255,0,255,0,255]);
assert.deepEqual([...cm.encodeRows(bytes,3,2,mode("lab",8),false).slice(0,3)],[138,81,70]);
const dark=cm.encodeRows(bytes,3,2,mode("gray",8),true);
assert.deepEqual([...dark.slice(0,6)],[127,255,220,255,76,255]);
const hdr=cm.encodeRows(bytes,3,2,mode("rgb",32,{exposure:1}),true);
assert.equal(new DataView(hdr.buffer).getFloat32(0,true),2);
assert.equal(new DataView(hdr.buffer).getFloat32(12,true),1);
console.log("PASS D50 Lab, black generation, relative luminance and floating-point exposure");
const p=Uint8ClampedArray.from(bytes);
const indexed=mode("indexed",8,{colors:4,transparent:false});
indexed.palette=cm.paletteFor(p,4);
assert.equal(indexed.palette.length,4);
for(const method of ["none","ordered","diffusion"]){
  const test=p.slice();cm.reduce(test,3,2,{...indexed,method},true);
  for(let k=0;k<test.length;k+=4)assert.ok(indexed.palette.some(v=>v.every((x,i)=>x===test[k+i])));
  const mono=p.slice();cm.reduce(mono,3,2,mode("bitmap",1,{method}),true);
  assert.ok(mono.every(x=>x===0||x===255));
}
const bits=cm.encodeRows([255,0,0,255,0,0,0,255,255,0,0,255,0,0,0,255],2,2,mode("bitmap",1),false);
assert.deepEqual([...bits],[128,128]);
console.log("PASS palette count, ordered and diffused reduction, bitmap row padding");
const words=new Uint16Array([65500,122,2,65535,0,65493,62,65535,21,10,65524,65535,65534,65535,65517,65535,0,73,16,65535,32768,32943,32803,32768]);
const source={w:3,h:2,data:words,preview:p};
const m=mode("rgb",16,{source});
const png=await cm.png(img,m),decoded=await cm.read16(png,3,2);
assert.deepEqual(decoded.data,words);
assert.equal(await cm.read16(png,4,2),null);
const changed=p.slice();changed[0]=18;
assert.equal(new DataView(cm.encodeRows(changed,3,2,m,true).buffer).getUint16(0,true),18*257);
const gray=await cm.png(img,mode("gray",16));
const rgba=await cm.read16(gray,3,2);
assert.equal(rgba.gray,true);
assert.equal(rgba.data[0],rgba.data[1]);
assert.ok(rgba.data[0]%257!==0);
console.log("PASS 16-bit PNG native low bits survive, changed pixels replace original channels");
for(const space of Object.keys(cm.depths)){
  for(const depth of cm.depths[space]){
    const m=space==="indexed"?indexed:mode(space,depth);
    const blob=cm.tiff(img,m,!["lab","cmyk"].includes(space));
    const view=new DataView(await blob.arrayBuffer()),tags=new Map();
    assert.equal(view.getUint16(2,true),42);
    for(let i=0;i<view.getUint16(8,true);i++){
      const p=10+12*i;tags.set(view.getUint16(p,true),view.getUint32(p+8,true));
    }
    assert.equal(tags.get(273)+tags.get(279),blob.size);
    if(depth===32)assert.equal(space==="gray"?tags.get(339)&65535:view.getUint16(tags.get(339),true),3);
    if(process.argv[2])writeFileSync(join(process.argv[2],space+depth+".tif"),new Uint8Array(view.buffer));
    if(cm.nativePng(m)){
      const b=new Uint8Array(await (await cm.png(img,m)).arrayBuffer());
      assert.equal(b[24],m.depth);
      if(process.argv[2])writeFileSync(join(process.argv[2],space+depth+".png"),b);
    }
  }
}
console.log("PASS native channel layouts, TIFF strip lengths and PNG headers");
