// Run the photo export sheet with native PNG encoding and with the worker.
// The browser decodes both downloads so this also exercises its PNG reader.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {crc32} from "node:zlib";
import {workspace} from "./ps-workspace-page.mjs";
await workspace(async({page,$,ev,go,wait,click})=>{
  await go(1450,930);
  const action=k=>click('#ps-studio [data-action="'+k+'"]:visible');
  const images=await ev(()=>{
    const c=document.createElement("canvas");c.width=1171;c.height=667;
    const ctx=c.getContext("2d"),img=ctx.createImageData(c.width,c.height);
    const result=[];
    for(let kind=0;kind<2;kind++){
      for(let y=0,p=0;y<c.height;y++)for(let x=0;x<c.width;x++){
        img.data[p++]=(x>>2)&255;img.data[p++]=(y>>1)&255;img.data[p++]=((x+y)>>3)&255;
        img.data[p++]=kind?Math.min(x,255):255;
      }
      ctx.putImageData(img,0,0);result.push(c.toDataURL("image/png").split(",")[1]);
    }
    return result;
  });
  const fixture=images.map((data,i)=>({name:(i?"alpha":"rgb")+".png",mimeType:"image/png",buffer:Buffer.from(data,"base64")}));
  await click("#ps-home-studio");
  await $("#ps-studio [data-files]").setInputFiles(fixture);
  const tiles=$("#ps-studio .st-film .st-tile");await tiles.nth(1).waitFor();
  const save=async(size="0")=>{
    await action("export");
    await $("#ps-studio [data-format]").selectOption("png");
    await $("#ps-studio [data-size]").selectOption(size);
    const pending=page.waitForEvent("download",{timeout:30000});
    await action("applySheet");const f=await pending;return readFile(await f.path());
  };
  const downloads=new Map();
  for(const [i,file] of fixture.entries()){
    await tiles.nth(i).click();await wait(270);
    assert.ok((await save("4096")).equals(file.buffer),"no resize must preserve original bytes");
    const small=await save("1080");assert.equal(small.readUInt32BE(16),1080);
    const exposure=$("#st-val-exposure");await exposure.fill("0.35");await exposure.blur();await wait(250);
    assert.equal(+await exposure.inputValue(),.35);
    await ev(()=>{window.savedCompression=window.CompressionStream;window.CompressionStream=undefined});
    const native=await save();
    await ev(()=>{window.CompressionStream=window.savedCompression;delete window.savedCompression});
    const packed=await save();
    assert.ok(packed.length<=native.length,"larger results must fall back to native");
    assert.equal(packed.readUInt32BE(16),1171);assert.equal(packed.readUInt32BE(20),667);
    const equal=await ev(async urls=>{
      const pixels=async url=>{
        const img=new Image();img.src="data:image/png;base64,"+url;await img.decode();
        const c=document.createElement("canvas");c.width=img.width;c.height=img.height;
        const ctx=c.getContext("2d");ctx.drawImage(img,0,0);
        return ctx.getImageData(0,0,img.width,img.height).data;
      };
      const [a,b]=await Promise.all(urls.map(pixels));
      return a.length===b.length&&a.every((n,j)=>b[j]===n);
    },[native,packed].map(b=>b.toString("base64")));
    assert.ok(equal,"RGBA changed after packing");
    // WebKit already compresses the alpha gradient efficiently. Its opaque
    // version should still exercise the worker and remove redundant alpha.
    if(!i||process.env.PS_TEST_WEBKIT!=="1")assert.ok(packed.length<native.length,"expected a smaller PNG");
    assert.equal(packed[25],i?6:2,"drop alpha only for opaque images");
    console.log(file.name,native.length,"=>",packed.length);
    downloads.set(file.name.replace(".png","-edit.png"),packed);
  }
  await action("selectAll");const zip=await save();
  assert.equal(zip.readUInt16LE(zip.length-12),2);
  let offset=0;
  while(zip.readUInt32LE(offset)===0x04034b50){
    const n=zip.readUInt32LE(offset+18),k=zip.readUInt16LE(offset+26);
    const name=zip.toString("utf8",offset+30,offset+30+k);
    const start=offset+30+k+zip.readUInt16LE(offset+28),data=zip.subarray(start,start+n);
    assert.equal(crc32(data),zip.readUInt32LE(offset+14));
    assert.ok(downloads.get(name)?.equals(data),"same PNG in batch archive: "+name);
    downloads.delete(name);offset=start+n;
  }
  assert.equal(downloads.size,0);
  console.log("PASS unchanged originals, real resize, RGB and alpha, native fallback and batch ZIP");
});
