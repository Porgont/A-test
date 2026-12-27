// Lossless optimizer, using a separate encoder and decoder for the reference.
// All rows are checked as straight alpha, including RGB hidden by alpha 0.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {crc32,deflateSync,inflateSync} from "node:zlib";
const src=["ps-color-modes","ps-studio-library"].map(k=>
  readFileSync(new URL("../src/utility/"+k+".js",import.meta.url),"utf8")).join("\n");
const {pack,compact}=Function(src+"\nreturn {pack:psStudioRepackPng,compact:psStudioCompactPng}")();
const signature=Buffer.from("89504e470d0a1a0a","hex");
function part(name,bytes=Buffer.alloc(0)){
  const p=Buffer.alloc(12+bytes.length);
  p.writeUInt32BE(bytes.length);p.write(name,4);bytes.copy(p,8);
  p.writeUInt32BE(crc32(p.subarray(4,-4)),p.length-4);return p;
}
function prediction(k,a,b,c){
  if(k<3)return [0,a,b][k];
  if(k===3)return Math.floor((a+b)/2);
  const v=a+b-c;
  return [a,b,c].reduce((x,y)=>Math.abs(y-v)<Math.abs(x-v)?y:x);
}
const w=367,h=259,physical=Buffer.from("00000ec400000ec401","hex");
function fixture(channels,alpha,interlaced=false){
  const header=Buffer.alloc(13);header.writeUInt32BE(w);header.writeUInt32BE(h,4);
  header.set([8,channels===3?2:6,0,0,Number(interlaced)],8);
  const pitch=w*channels,pixels=Buffer.alloc(w*h*4),raw=Buffer.alloc((pitch+1)*h);
  let prev=Buffer.alloc(pitch),r=0;
  for(let y=0;y<h;y++){
    const row=Buffer.alloc(pitch),filter=y%5;raw[r++]=filter;
    for(let x=0;x<w;x++){
      const i=(y*w+x)*4;
      pixels[i]=x;pixels[i+1]=y;pixels[i+2]=x+2*y;pixels[i+3]=alpha(x,y);
      pixels.copy(row,x*channels,i,i+channels);
    }
    for(let j=0;j<pitch;j++)raw[r++]=row[j]-prediction(filter,row[j-channels]||0,prev[j],prev[j-channels]||0);
    prev=row;
  }
  const z=deflateSync(raw,{level:0}),parts=[signature,part("IHDR",header),part("sBIT",Buffer.from([5,6,7,8].slice(0,channels))),part("sRGB",Buffer.from([0])),part("pHYs",physical)];
  for(let i=0;i<z.length;i+=2191)parts.push(part("IDAT",z.subarray(i,i+2191)));
  return {blob:new Blob([...parts,part("IEND")],{type:"image/png"}),pixels};
}
async function decode(blob,channels){
  const png=Buffer.from(await blob.arrayBuffer());
  assert.ok(png.subarray(0,8).equals(signature));
  assert.equal(png.readUInt32BE(16),w);assert.equal(png.readUInt32BE(20),h);
  assert.equal(png[24],8);assert.equal(png[25],channels===3?2:6);
  const data=[],tags=[];
  for(let i=8;i<png.length;){
    const n=png.readUInt32BE(i),name=png.toString("ascii",i+4,i+8),bytes=png.subarray(i+8,i+8+n);
    assert.equal(crc32(png.subarray(i+4,i+8+n)),png.readUInt32BE(i+8+n));
    if(name==="IDAT")data.push(bytes);
    else{
      tags.push(name);
      if(name==="pHYs")assert.ok(bytes.equals(physical));
      if(name==="sBIT")assert.deepEqual([...bytes],[5,6,7,8].slice(0,channels));
    }
    i+=12+n;
  }
  assert.deepEqual(tags,["IHDR","sBIT","sRGB","pHYs","IEND"]);
  const z=inflateSync(Buffer.concat(data)),stride=w*channels+1,pixels=Buffer.alloc(w*h*4,255);
  assert.equal(z.length,stride*h);
  for(let y=0;y<h;y++){
    const start=y*stride;
    assert.ok(z[start]<=4);
    for(let j=0;j<w*channels;j++){
      const k=start+1+j;
      z[k]+=prediction(z[start],j>=channels?z[k-channels]:0,y?z[k-stride]:0,
        y&&j>=channels?z[k-stride-channels]:0);
      pixels[4*(y*w+Math.floor(j/channels))+j%channels]=z[k];
    }
  }
  return pixels;
}
for(const [channels,alpha,target] of [
  [3,()=>255,3],[4,()=>255,3],
  [4,(x,y)=>x===w-1&&y===h-1?254:255,4],
  [4,(x,y)=>(x+y)&255,4]
]){
  const {blob,pixels}=fixture(channels,alpha),out=await pack(blob);
  assert.ok(out?.size<blob.size);
  assert.ok((await decode(out,target)).equals(pixels),"no colour or alpha drift");
  assert.ok(!await pack(out),"do not replace a PNG unless the result is smaller");
}
const source=fixture(4,()=>255,true).blob;
assert.ok(!await pack(source),"ignore interlaced data");
assert.equal(await compact(source),source,"preserve original without worker support");
const ac=new AbortController();ac.abort();
await assert.rejects(compact(source,ac.signal),{name:"AbortError"});
console.log("PASS PNG filters 0-4, multiple chunks, colour, resolution, last-pixel alpha, fallback and cancel");
