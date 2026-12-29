// Synthetic coordinates at native resolution. Compare the committed pixels to
// the rectangle the user actually saw, including fractional-zoom rounding.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {workspace} from "./ps-workspace-page.mjs";

await workspace(async({page,$,go,ev,click,drag})=>{
  await page.addInitScript(()=>{
    localStorage.setItem("conium.ps.modes-tour.v1","1");
    localStorage.setItem("pugua.ps.autosave.enabled","0");
  });
  await page.emulateMedia({reducedMotion:"reduce"});
  await go(1980,1440);
  const canvas=$("#ps-display"),key=k=>page.keyboard.press(k);
  await ev(()=>{
    // Observe only the crop overlay. Drive both handles and confirmation via the UI.
    const ctx=document.querySelector("#ps-crop-screen").getContext("2d"),stroke=ctx.strokeRect;
    const test=window.cropTest={};
    ctx.strokeRect=function(x,y,w,h){
      const m=this.getTransform(),r=this.canvas.getBoundingClientRect(),scale=r.width/this.canvas.width;
      test.origin={left:r.left+m.e*scale,top:r.top+m.f*scale,zoom:m.a*scale};
      test.preview={x,y,w,h};
      return stroke.call(this,x,y,w,h);
    };
    // Use a consistent readback path for alpha 1..6, even after repeated GPU reads.
    test.rgba=c=>{
      const copy=document.createElement("canvas");copy.width=c.width;copy.height=c.height;
      const g=copy.getContext("2d",{willReadFrequently:true});g.drawImage(c,0,0);
      const data=g.getImageData(0,0,c.width,c.height).data;copy.width=1;
      return new Uint32Array(data.buffer);
    };
  });
  async function open(name,buffer,mimeType="image/png"){
    await $("#ps-file-open").setInputFiles({name,buffer,mimeType});
    await page.waitForFunction(n=>document.querySelector("#ps-doc-name")?.textContent===n,name);
  }
  async function source(name,n,faint=false){
    const mimeType=name.endsWith(".jpg")?"image/jpeg":"image/png";
    const data=await ev(({n,faint,mimeType})=>{
      const c=document.createElement("canvas");c.width=c.height=n;
      const g=c.getContext("2d"),im=g.createImageData(n,n),p=im.data;
      for(let y=0,i=0;y<n;y++)for(let x=0;x<n;x++){
        p[i++]=x&255;p[i++]=y&255;p[i++]=(x>>8)+16*(y>>8);
        p[i++]=!faint||(x>n*.42&&x<n*.55&&y>n*.12&&y<n*.3)?255:0;
      }
      if(faint){
        // Only faint points lie beyond the crop. Reveal All must still be possible.
        for(const [x,y,a] of [[0,0,2],[n-1,n-1,1],[n*.7,n*.4,3],[n*.8,n*.5,6]])
          p[(y*n+x)*4+3]=a;
      }
      g.putImageData(im,0,0);
      return c.toDataURL(mimeType,.95).split(",")[1];
    },{n,faint,mimeType});
    await open(name,Buffer.from(data,"base64"),mimeType);
    assert.deepEqual(await canvas.evaluate(c=>{
      const test=window.cropTest,n=c.width;
      test.original=test.rgba(c);test.stride=n;
      const alpha=(x,y)=>test.original[y*n+x]>>>24;
      return [n,c.height,alpha(n/2,n/5),alpha(0,0),alpha(n*.7,n*.4),alpha(n*.8,n*.5)];
    }),[n,n,255,...(faint?[2,3,6]:[255,255,255])]);
    return {x:0,y:0,w:n,h:n};
  }
  async function check(box,label){
    await page.waitForFunction(w=>document.querySelector("#ps-display").width===w,box.w);
    const error=await canvas.evaluate((c,{x,y,w,h})=>{
      if(c.height!==h)return {height:c.height,expected:h};
      const {original,rgba,stride}=window.cropTest,out=rgba(c);
      for(let j=0;j<h;j++)for(let i=0;i<w;i++){
        const expected=original[(y+j)*stride+x+i],pixel=out[j*w+i];
        if(pixel!==expected)return {x:i,y:j,expected,pixel};
      }
      return null;
    },box);
    assert.equal(error,null,label+" "+JSON.stringify(error));
  }
  async function crop(parent,x,y,size,keep=false){
    page.once("dialog",d=>d.accept("38"));await click("#ps-zoom-read");
    assert.equal(await $("#ps-zoom-read").textContent(),"38%");
    await key("c");await $('[data-opt="cropPreset"]').selectOption("1:1");
    await $('[data-opt="cropDelete"]').setChecked(!keep);
    const {left,top,zoom}=await ev(()=>window.cropTest.origin);
    const move=(x0,y0,x1,y1)=>drag(left+x0*zoom,top+y0*zoom,left+x1*zoom,top+y1*zoom);
    await move(parent.w-2,parent.h-2,size,size);
    await move(size/2,size/2,size/2+x,size/2+y);
    const r=await ev(()=>window.cropTest.preview);
    assert.ok(Math.abs(r.x-x)<=4&&Math.abs(r.y-y)<=4&&Math.abs(r.w-size)<=4&&r.w===r.h,JSON.stringify(r));
    await click("#ps-crop-apply");
    const box={...r,x:r.x+parent.x,y:r.y+parent.y};
    await check(box,"crop "+JSON.stringify(box));return box;
  }

  const original=await source("coordinates.png",2880);
  const first=await crop(original,895,0,1682);
  // Edge delivers fractional mouse coordinates. Some WebKit builds round
  // those to CSS pixels, so always verify their actual frame pixel-for-pixel.
  if(process.env.PS_TEST_WEBKIT!=="1")assert.deepEqual(first,{x:895,y:0,w:1682,h:1682});
  await key("Control+z");await check(original,"undo");
  await key("Control+Shift+z");await check(first,"redo");
  await crop(first,274,311,970);
  await key("Control+z");await check(first,"undo second crop");
  await click("#ps-export-btn");await $("#ps-expas-fmt").selectOption("image/png");
  const pending=page.waitForEvent("download");await click("#ps-expas-go");
  await open("exported.png",await readFile(await (await pending).path()));
  await check(first,"exported PNG");
  console.log("PASS offset 1:1 crop at 38%, undo, redo, repeated crop and PNG export");

  for(const name of ["coordinates.jpg","faint.png"]){
    const full=await source(name,960,name==="faint.png");
    await crop(full,298,0,560,true);
    await key("c");await click("#ps-reveal");await check(full,"reveal "+name);
  }
  console.log("PASS retained JPEG and faint PNG pixels inside and outside the crop");

  const drawing=await source("drawing.png",480);
  const mode=async n=>{
    await click("#ps-mode-btn");await $('.ps-menu-drop[data-active-menu=mode] [role=menuitemradio]').nth(n).click();
  };
  await mode(1);
  await click('#ps-draw-bar [data-paint="menu"]');await click('[data-draw-tab="canvas"]');
  await click('#ps-draw-menu [data-do="resize"]');
  const corner={x:479,y:479,w:1,h:1};
  for(const [k,v] of Object.entries(corner))await $('[data-crop="'+k+'"]').fill(String(v));
  await click('#ps-draw-menu [data-do="crop"]');await check(corner,"drawing corner");
  await mode(0);await key("c");await click("#ps-reveal");await check(drawing,"drawing reveal");
  console.log("PASS drawing mode last source pixel and full recovery in regular mode");

  // Open a second document while the first still has a rotated crop preview.
  await key("c");await $('[data-opt="cropPreset"]').selectOption("original");
  await $("#ps-angle").fill("23");
  const project=await ev(()=>{
    const c=document.createElement("canvas");c.width=c.height=960;
    const g=c.getContext("2d");
    g.fillStyle="#00f";g.fillRect(0,0,960,960);const base=c.toDataURL();
    g.fillStyle="#f00";g.fillRect(0,0,960,960);const red=c.toDataURL();
    g.clearRect(0,0,620,960);const mask=c.toDataURL();
    c.width=c.height=56;g.fillStyle="#0f0";g.fillRect(0,0,56,56);
    return {W:960,H:960,layers:[{id:1,name:"base",data:base},{id:2,name:"red",data:red,mask},
      {id:3,name:"tile",data:c.toDataURL(),pixelRect:{x:720,y:228}}]};
  });
  await open("masked.json",Buffer.from(JSON.stringify(project)),"application/json");
  assert.equal(await $("#ps-checker").evaluate(c=>c.classList.contains("is-straightening")),false);
  assert.deepEqual(await canvas.evaluate(c=>{
    const t=window.cropTest;t.original=t.rgba(c);t.stride=c.width;
    return [200,671,730].map(x=>[...c.getContext("2d").getImageData(x,240,1,1).data]);
  }),[[0,0,255,255],[255,0,0,255],[0,255,0,255]]);
  const masked={x:0,y:0,w:960,h:960};
  const shifted=await crop(masked,298,0,560,true);
  await key("Control+z");await check(masked,"mask undo");
  await key("Control+Shift+z");await check(shifted,"mask redo");
  await key("c");await click("#ps-reveal");await check(masked,"mask reveal");
  console.log("PASS document switch, offset layer, mask, undo, redo and retained content");
});
