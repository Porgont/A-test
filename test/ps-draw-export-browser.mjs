import {workspace} from "./ps-workspace-page.mjs";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
await workspace(async({page,$,wait,click,ev,val,go,mk,drag,errors})=>{
  const mode=async n=>{await click("#ps-mode-btn");await page.locator('.ps-menu-drop[data-active-menu=mode] [role=menuitemradio]').nth(n).click();await wait(190)};
  const tap=async k=>{await click('#ps-draw-bar [data-paint="'+k+'"]');await wait(55)};
  const item=async k=>{await click('#ps-draw-menu [data-do="'+k+'"]');await wait(65)};
  const tab=async k=>{if(!await $("#ps-draw-menu").isVisible())await tap("menu");await click('[data-draw-tab="'+k+'"]');await wait(45)};
  const op=async k=>{await click('#ps-draw-ops [data-op="'+k+'"]');await wait(65)};
  const start=async(w=1280,h=830,width=720,height=480)=>{await go(w,h);await mk(width,height);await mode(1)};
  const pos=async(x,y)=>{const b=await $("#ps-display").boundingBox();return [b.x+b.width*x,b.y+b.height*y]};
  const box=async(x=.25,y=.23,u=.7,v=.66)=>drag(...await pos(x,y),...await pos(u,v));
  await start(1160,780,320,224);
  await tap("lasso");await op("rect");await box(.22,.2,.48,.58);await op("fill");await op("copyLayer");
  await tap("move");await op("free");await box(.35,.38,.65,.38);await op("done");
  await tab("share");
  const get=async k=>{
    const btn=$('[data-share="'+k+'"]');
    const dl=page.waitForEvent("download",{timeout:15000});
    await btn.click();const f=await dl;
    assert.equal(await f.failure(),null);
    return readFile(await f.path());
  };
  const project=JSON.parse((await get("project")).toString("utf8"));
  assert.deepEqual([project.W,project.H,project.layers.length],[320,224,3]);
  const png=await get("png"),jpg=await get("jpg"),tif=await get("tiff");
  assert.equal(png.readUInt32BE(0),0x89504e47);assert.equal(jpg.readUInt16BE(0),0xffd8);
  assert.equal(tif.readUInt32LE(0),0x002a4949);assert.equal(tif.readUInt32LE(18),320);
  for(const [k,n] of [["pdf",1],["pages",3]]){
    const pdf=(await get(k)).toString("latin1");
    assert.ok(pdf.startsWith("%PDF"));assert.ok(pdf.includes("/Count "+n));
    const off=Number(pdf.match(/startxref\s+(\d+)/)[1]);
    assert.equal(pdf.slice(off,off+4),"xref");
  }
  const zip=await get("pngs");
  assert.equal(zip.readUInt32LE(0),0x04034b50);assert.equal(zip.readUInt16LE(zip.length-12),3);
  console.log("PASS local editable project, raster files, PDF pages, TIFF and layer ZIP");
  for(const [k,type] of [["gif","image/gif"],["apng","image/png"]]){
    const bytes=await get(k);
    if(k==="gif")assert.equal(bytes.toString("ascii",0,6),"GIF89a");
    else assert.equal(bytes.readUInt32BE(bytes.indexOf("acTL")+4),2);
    const result=await ev(async ({type,b64})=>{
      const data=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
      if(!globalThis.ImageDecoder||!(await ImageDecoder.isTypeSupported(type)))return null;
      const decoder=new ImageDecoder({data,type,preferAnimation:true});
      await decoder.tracks.ready;
      const frames=decoder.tracks.selectedTrack.frameCount,colors=[];
      for(let i=0;i<frames;i++){
        const {image}=await decoder.decode({frameIndex:i});
        const c=document.createElement("canvas");c.width=320;c.height=224;
        const ctx=c.getContext("2d");ctx.drawImage(image,0,0);image.close();
        colors.push(Array.from(ctx.getImageData(100,75,1,1).data));
      }
      decoder.close();return {frames,colors};
    },{type,b64:bytes.toString("base64")});
    if(result){
      assert.equal(result.frames,2);
      assert.deepEqual(result.colors,[[0,0,0,255],[255,255,255,255]]);
    }
  }
  console.log("PASS two-frame GIF and PNG animations with separate layer positions");
  for(const k of ["mp4","hevc","webm"]){
    if(await $('[data-share="'+k+'"]').isDisabled()){console.log("Codec unavailable:",k);continue}
    const bytes=await get(k);assert.ok(bytes.length>200);
    const result=await ev(async ({type,b64})=>{
      const video=document.createElement("video"),blob=new Blob([Uint8Array.from(atob(b64),c=>c.charCodeAt(0))],{type});
      const src=URL.createObjectURL(blob);
      const c=document.createElement("canvas"),ctx=c.getContext("2d",{willReadFrequently:true}),frames=[];
      const sample=time=>{
        ctx.drawImage(video,100,75,1,1,0,0,1,1);
        frames.push([time,...ctx.getImageData(0,0,1,1).data]);
      };
      let timeout,callback;
      try{
        return await new Promise((resolve,reject)=>{
          timeout=setTimeout(()=>reject(Error("video decode timed out")),6000);
          if(video.requestVideoFrameCallback){
            const next=(_,frame)=>{sample(frame.mediaTime);callback=video.requestVideoFrameCallback(next)};
            callback=video.requestVideoFrameCallback(next);
          }else video.onloadeddata=()=>sample(video.currentTime);
          video.onended=()=>{
            sample(video.currentTime);
            resolve({size:[video.videoWidth,video.videoHeight],frames});
          };
          video.onerror=()=>reject(Error(video.error?.message||"unplayable"));
          video.muted=true;video.playsInline=true;video.playbackRate=.25;video.src=src;
          video.play().catch(reject);
        });
      }finally{
        clearTimeout(timeout);if(callback)video.cancelVideoFrameCallback(callback);
        video.pause();video.removeAttribute("src");video.load();URL.revokeObjectURL(src);
      }
    },{type:k==="webm"?"video/webm":"video/mp4",b64:bytes.toString("base64")});
    assert.deepEqual(result.size,[320,224]);
    const [first,...later]=result.frames;
    assert.ok(first[4]===255&&Math.max(...first.slice(1,4))<35,k+" missing dark first frame "+JSON.stringify(result.frames));
    assert.ok(later.some(([time,r,g,b,a])=>time>first[0]&&a===255&&Math.min(r,g,b)>220),k+" missing light second frame "+JSON.stringify(result.frames));
    console.log("PASS video dimensions and decoded dark/light frames",k);
  }
  const psd=await get("psd");assert.equal(psd.toString("ascii",0,4),"8BPS");
  assert.deepEqual([psd.readUInt32BE(18),psd.readUInt32BE(14)],[320,224]);
  console.log("PASS layered PSD");
});
