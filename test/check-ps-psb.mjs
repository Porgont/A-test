import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {fixture,sample} from "./ps-psd-samples.mjs";
const ps=Function(readFileSync(new URL("../src/utility/ps-psd.js",import.meta.url),"utf8")+";return createPsPsdCodec()")();
const buf=b=>Uint8Array.from(b).buffer;
const crop={x:2,y:3,width:7,height:5,outW:7,outH:5};
for(const depth of [8,16])for(const large of [true,false])for(const comp of [0,1,2,3]){
  const data=fixture({large,depth,comp}),reader=ps.open(buf(data));
  assert.equal(reader.depth,depth);assert.equal(reader.large,large);
  assert.equal(reader.records.length,1);assert.equal(reader.records[0].locks,4);
  const block=reader.records[0].rawBlocks[0];
  assert.equal(ps.wireBlock(block,!large).length,large?16:20);
  const merged=await reader.composite(),{planes}=await reader.layer(reader.records[0]);
  const copy=await ps.readCopy(new Blob([data]),reader,crop);
  for(let c=0;c<3;c++){
    assert.deepEqual(planes[c],merged[c]);
    for(let k=0;k<planes[c].length;k++)assert.equal(planes[c][k],sample(c,k%29,Math.floor(k/29),depth));
    for(let k=0;k<35;k++)assert.equal(copy[c][k],sample(c,2+k%7,3+Math.floor(k/7),depth));
  }
  await assert.rejects(()=>ps.readCopy(new Blob([data]),reader,{...crop,x:28}),/尺寸/);
}
console.log("PASS PSD and PSB 8/16, raw/RLE/ZIP/prediction, Lr16, extra blocks and original-size region reads");
const big=fixture({comp:1,w:34003,h:3,layers:false}),info=ps.header(buf(big));
assert.throws(()=>ps.open(buf(big)),/PSD 解压/);
const small=await ps.readCopy(new Blob([big]),info,{x:33700,y:0,width:200,height:3,outW:20,outH:3});
for(let c=0;c<3;c++)for(let i=0;i<60;i++)assert.equal(small[c][i],sample(c,33705+i%20*10,Math.floor(i/20)));
console.log("PASS PSB RLE byte counts exceeding 65535 and scaled region sampling");
// A virtual gap tests actual 64-bit file seeking without allocating gigabytes.
const base=fixture({comp:0,layers:false}),offset=2**32+136;
base.writeBigUInt64BE(BigInt(offset),34);
const file={size:base.length+offset,slice(a,b){
  assert.ok(b-a<=1024*1024);
  if(a>=42){assert.ok(a>=42+offset);a-=offset;b-=offset}
  return new Blob([base.subarray(a,b)]);
}};
assert.equal((await ps.readCopy(file,ps.header(buf(base)),crop))[1][0],sample(1,2,3));
assert.throws(()=>ps.open(buf(base)),/PSD 文件不完整/);
base.writeUInt32BE(0xffffffff,34);
assert.throws(()=>ps.open(buf(base)),/PSB 数据长度/);
const broken=fixture({comp:1,layers:false});broken.writeUInt32BE(1,44);
await assert.rejects(()=>ps.open(buf(broken)).composite(),/通道数据/);
const tooShort=fixture({comp:2,layers:false}).subarray(0,-2);
await assert.rejects(()=>ps.readCopy(new Blob([tooShort]),ps.header(buf(tooShort)),crop));
const abort=new AbortController();abort.abort();
await assert.rejects(()=>ps.readCopy(new Blob([big]),info,{...crop,y:0,height:1,outH:1},abort.signal),{name:"AbortError"});
console.log("PASS >4 GiB seek, invalid block lengths, truncated RLE/ZIP and cancellation");

// A decoded channel may be wider than the header even if its channel ID is
// unknown. Reject it before allocating a canvas or walking its pixel count.
const oversized=ps.open(buf(fixture()));
await assert.rejects(()=>oversized.layer({...oversized.records[0],chs:[],lw:300000,lh:20000}),ps.CapacityError);
const blank=new Uint8ClampedArray(48);
const ctx={getImageData:()=>({data:blank})};
for(const count of [1,12]){
  const r=Uint8Array.from({length:12},(_,k)=>k<count?k+1:0);
  const planes={0:r,"-1":new Uint8Array(12)};
  let reserved=0;
  const src=ps.rememberRGB(ctx,planes,4,3,0,0,n=>{reserved+=n});
  assert.equal(src.data.byteLength,count===1?11:7*12);
  assert.equal(reserved,src.data.byteLength);
  for(const binary of [true,false]){
    const writer=ps.projectWriter(binary),id=writer.add(src);
    const restored=await ps.projectReader(writer.sources)(id,0);
    const channels=ps.planar({getContext:()=>ctx},{w:4,h:3},8,restored);
    assert.deepEqual(channels[0],r);
  }
  assert.throws(()=>ps.rememberRGB(ctx,planes,4,3,0,0,()=>{throw new ps.CapacityError()}),ps.CapacityError);
}
assert.equal(ps.rememberRGB({getImageData:()=>assert.fail("Unneeded readback")},{0:new Uint8Array(12),"-1":new Uint8Array(12)},4,3,0,0),null);
assert.equal(ps.place({data:blank},{a:1.1,b:0,c:0,d:1,e:0,f:0}),null);
const source={x:0,y:1,w:4,h:3,data:new Uint16Array(48)};
const positioned=ps.place(source,{a:0,b:1,c:-1,d:0,e:5,f:0});
assert.equal(positioned.data,source.data);
assert.equal(positioned.x,3);
const writer=ps.projectWriter(true);
writer.add(positioned);writer.sources[0].axis=[1,1,0,1];
await assert.rejects(()=>ps.projectReader(writer.sources)(0,4),/高位深/);
console.log("PASS oversized records, memory reservation, dense and sparse correction data, immutable transforms");
