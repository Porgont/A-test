// 8-bit RGB PSD fixtures built independently of the Studio exporter.
import assert from "node:assert/strict";
import {deflateSync} from "node:zlib";
import {workspace} from "./ps-workspace-page.mjs";

const cat=(...parts)=>Buffer.concat(parts.map(x=>Buffer.from(x)));
const u16=n=>Buffer.from([n>>>8,n]),u32=n=>Buffer.from([n>>>24,n>>>16,n>>>8,n]);
const block=data=>cat(u32(data.length),data);
const colors=[[253,1,9,77,37,213],[13,63,17,29,253,6],[25,61,55,41,95,92]];
const rgba=colors[0].flatMap((_,i)=>[...colors.map(c=>c[i]),255]);
function encode(raw,mode,width=3){
  const bytes=Buffer.from(raw);
  if(mode===0)return bytes;
  if(mode===1){
    const counts=[],rows=[];
    for(let i=0;i<bytes.length;i+=width){
      counts.push(u16(width+1));rows.push([width-1],bytes.subarray(i,i+width));
    }
    return cat(...counts,...rows);
  }
  if(mode===3)for(let i=bytes.length-1;i>0;i--)if(i%width)bytes[i]-=bytes[i-1];
  return deflateSync(bytes);
}
function fixture(mode,{layers=false,mask=false,edit=x=>x,channels=3,w=3,h=2,raw=colors.flat()}={}){
  const header=cat("8BPS",u16(1),Buffer.alloc(6),u16(channels),u32(h),u32(w),u16(8),u16(3),u32(0),u32(0));
  if(!layers)return cat(header,u32(0),u16(mode),edit(encode(raw,mode,w)));
  const parts=colors.map((c,i)=>cat(u16(mode),i?encode(c,mode):edit(encode(c,mode))));
  if(mask)parts.push(cat(u16(mode),encode([255,0,0,255],mode,2)));
  const maskData=mask?cat(u32(0),u32(0),u32(2),u32(2),[0,0,0,0]):Buffer.alloc(0);
  const extra=cat(block(maskData),u32(0),[3],"RGB");
  const info=cat(u16(1),u32(0),u32(0),u32(2),u32(3),u16(parts.length),
    ...parts.map((p,i)=>cat(u16(i===3?-2:i),u32(p.length))),"8BIMnorm",[255,0,0,0],block(extra),...parts);
  const sections=cat(block(cat(info,Buffer.alloc(info.length%2))),u32(0));
  return cat(header,block(sections),u16(0),Buffer.alloc(18));
}

await workspace(async({go,page,$,click})=>{
  await go();
  const mimeType="image/vnd.adobe.photoshop";
  const name="predicted.psd";
  await $("#ps-file-open").setInputFiles({name,mimeType,buffer:fixture(3,{layers:true})});
  await page.waitForFunction(n=>document.querySelector("#ps-doc-name").textContent===n,name);
  assert.deepEqual(await $("#ps-display").evaluate(c=>[...c.getContext("2d").getImageData(0,0,3,2).data]),rgba);
  // Also exercise the batch decoder without starting a batch or saving any files.
  await page.evaluate(()=>document.addEventListener("ps:batch",e=>{
    e.stopImmediatePropagation();window.decodeTestPSD=e.detail.decodePSD;
  },{capture:true,once:true}));
  await click('[data-menu="file"]');await $(".ps-menu-drop").getByText("自动",{exact:true}).click();
  await $(".ps-submenu-drop").getByText("批处理…",{exact:true}).click();
  const decode=async psd=>page.evaluate(async data=>{
    const c=await window.decodeTestPSD(new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))]));
    return [...c.getContext("2d").getImageData(0,c.height-2,3,2).data];
  },psd.toString("base64"));
  for(const mode of [0,1,2,3])for(const layers of [true,false])
    assert.deepEqual(await decode(fixture(mode,{layers})),rgba,JSON.stringify({mode,layers}));
  const masked=await decode(fixture(3,{layers:true,mask:true}));
  assert.deepEqual(masked.filter((_,i)=>i%4===3),[255,0,0,0,255,0]);
  const raw=[...colors.flat(),...Array(6).fill(255),...Array(6).fill(15)];
  assert.deepEqual(await decode(fixture(3,{channels:5,raw})),rgba);
  // Force multiple compressed reads, with row and plane boundaries inside chunks.
  let seed=42;
  const large=Buffer.concat(colors.map(c=>{
    const plane=Buffer.alloc(3*5000);
    for(let i=0;i<plane.length;i++)plane[i]=(seed=(Math.imul(seed,1664525)+1013904223)>>>0)>>>24;
    plane.set(c,plane.length-6);return plane;
  }));
  assert.deepEqual(await decode(fixture(3,{h:5000,raw:large})),rgba);
  console.log("PASS PSD raw, RLE, ZIP and row prediction across layers, masks and composite channels");

  for(const layers of [false,true])for(const edit of [
    z=>z.subarray(0,-2),z=>cat(z,[1,2,3]),()=>deflateSync(Buffer.from([7])),()=>deflateSync(Buffer.alloc(2**20)),
    z=>{z[z.length-1]^=1;return z}
  ])await assert.rejects(()=>decode(fixture(2,{layers,edit})),/PSD ZIP/);
  await assert.rejects(()=>decode(fixture(3,{channels:5,w:16384,h:16384})),/PSD 解压/);
  await assert.rejects(()=>decode(fixture(2,{channels:57})),/PSD 通道/);
  await page.evaluate(()=>Object.defineProperty(window,"DecompressionStream",{value:undefined}));
  await assert.rejects(()=>decode(fixture(3)),/不支持 PSD ZIP/);
  assert.deepEqual(await decode(fixture(1,{layers:true})),rgba);
  console.log("PASS PSD ZIP truncation, short, overlong and corrupt streams, limits and legacy browser");
});
