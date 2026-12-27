import {workspace} from "./ps-workspace-page.mjs";
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
const cm=Function(readFileSync(new URL("../src/utility/ps-color-modes.js",import.meta.url),"utf8")+"\nreturn createPsColorModes();")();
const w=32,h=20;
const words=Uint16Array.from({length:w*h*4},(_,i)=>[65500-i,1321+i,2662+i,65535][i%4]);
const data=Uint8ClampedArray.from(words,n=>Math.round(n/257));
const m=cm.normalize({space:"rgb",depth:16,source:{w,h,data:words,preview:data}});
const png=await cm.png({width:w,height:h,getContext:()=>({getImageData:()=>({data})})},m);
function tags(bytes){
  const tags=new Map(),offset=bytes.readUInt32LE(4);
  assert.equal(bytes.toString("ascii",0,2),"II");
  assert.equal(bytes.readUInt16LE(2),42);
  for(let i=0;i<bytes.readUInt16LE(offset);i++){
    const at=offset+2+i*12,n=bytes.readUInt32LE(at+4);
    const p=n>2?bytes.readUInt32LE(at+8):at+8;
    tags.set(bytes.readUInt16LE(at),bytes.readUInt16LE(p));
  }
  return tags;
}
await workspace(async({page,$,wait,click,go,val,ev})=>{
  await go();
  const label=()=>$("#ps-color-status").textContent();
  const pixel=()=>ev(()=>[...document.querySelector("#ps-display").getContext("2d").getImageData(0,0,1,1).data]);
  const convert=async(space,depth,extra)=>{
    await click("#ps-color-status");await $("#ps-color-space").selectOption(space);
    if(depth&&!await $("#ps-color-depth").isDisabled())await $("#ps-color-depth").selectOption(String(depth));
    if(extra)await extra();
    await click("#ps-color-apply");await wait(90);
  };
  const save=async(fmt,project=false)=>{
    await click("#ps-export-btn");await $("#ps-export-as-dialog").waitFor();
    assert.equal(await val("#ps-expas-fmt"),fmt);
    if(project)await click("#ps-expas-proj-btn");
    const download=page.waitForEvent("download");
    await click(project?"#ps-export-confirm":"#ps-expas-go");
    if(project)await click("#ps-preflight-dialog [data-pf-go]");
    const d=await download;
    if(!project)assert.ok(d.suggestedFilename().endsWith(fmt==="image/tiff"?".tif":".png"));
    const bytes=readFileSync(await d.path());await wait(50);return bytes;
  };
  const open=async(name,buffer,type,count)=>{
    await $("#ps-file-open").setInputFiles({name,buffer,mimeType:type});
    await page.waitForFunction(n=>document.querySelectorAll(".ps-doc-tab").length===n,count);
    await wait(170);
  };
  await open("powers.png",Buffer.from(await png.arrayBuffer()),"image/png",1);
  assert.equal(await label(),"RGB/16");
  const out=await save("image/png");
  assert.equal(out[24],16);
  assert.deepEqual((await cm.read16(new Blob([out]),w,h)).data,words);
  const project=await save("image/png",true);
  assert.equal(JSON.parse(project).colorMode.depth,16);
  await open("native.pugua-ps.json",project,"application/json",2);
  assert.equal(await label(),"RGB/16");
  assert.deepEqual((await cm.read16(new Blob([await save("image/png")]),w,h)).data,words);
  console.log("PASS 16-bit PNG low bits preserved through import, project reload and export");
  const start=await pixel();
  await convert("gray",16);
  assert.equal(await label(),"灰度/16");
  const gray=await pixel();assert.ok(gray[0]===gray[1]&&gray[1]===gray[2]&&gray[2]>5);
  const g=await save("image/png");assert.equal(g[24],16);assert.equal(g[25],4);
  await page.keyboard.press("Control+z");await wait(140);
  assert.equal(await label(),"RGB/16");assert.deepEqual(await pixel(),start);
  await page.keyboard.press("Control+Shift+z");await wait(140);
  assert.equal(await label(),"灰度/16");
  await $(".ps-doc-tab").first().click();assert.equal(await label(),"RGB/16");
  await $(".ps-doc-tab").last().click();assert.equal(await label(),"灰度/16");
  console.log("PASS grayscale conversion, undo, redo and tab isolation");
  for(const [space,depth,code,count] of [["cmyk",16,5,5],["lab",8,8,4],["rgb",32,2,4]]){
    await convert(space,depth);
    const t=tags(await save("image/tiff"));
    assert.equal(t.get(258),depth);assert.equal(t.get(262),code);assert.equal(t.get(277),count);
    if(depth===32)assert.equal(t.get(339),3);
    await page.keyboard.press("Control+2");await wait(60);
    assert.equal(await $(".ps-channel-row").count(),count);
  }
  console.log("PASS CMYK, D50 Lab, linear float TIFF headers and process-channel thumbnails");
  await convert("indexed",8,async()=>{
    await $("#ps-color-count").fill("4");await $("#ps-color-dither").selectOption("diffusion");
  });
  const idx=await save("image/png");assert.equal(idx[25],3);assert.equal(await label(),"索引/8");
  await convert("bitmap",1);const mono=await save("image/png");
  assert.equal(mono[24],1);assert.equal(mono[25],0);assert.equal(await label(),"位图/1");
  await page.keyboard.press("Control+z");await wait(100);assert.equal(await label(),"索引/8");
  await click("#ps-new-btn");await $("#ps-new-space").selectOption("cmyk");
  await $("#ps-new-depth").selectOption("16");await click("#ps-new-confirm");assert.equal(await label(),"CMYK/16");
  await page.keyboard.press("Control+Alt+e");await $("#ps-export-as-dialog").waitFor();
  assert.equal(await val("#ps-expas-fmt"),"image/tiff");
  console.log("PASS indexed, bitmap, new-document controls and shared export entry");
});
