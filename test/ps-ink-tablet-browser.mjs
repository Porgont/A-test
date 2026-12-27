// Tablet regression. A stroke spanning several 96 px tiles must not enqueue
// the same mutable stamp canvas for multiple tile destinations in one frame.
import assert from "node:assert/strict";
import {resolve,isAbsolute} from "node:path";
import {pathToFileURL} from "node:url";
const pw=process.env.PLAYWRIGHT_MODULE||"playwright";
const {chromium}=await import(isAbsolute(pw)?pathToFileURL(pw).href:pw);
const url=process.argv[2]?(/^https:/.test(process.argv[2])?process.argv[2]:pathToFileURL(resolve(process.argv[2])).href):new URL("../tools-ps.html",import.meta.url).href;
const browser=await chromium.launch({channel:"msedge",headless:true,args:["--disable-background-networking",...(process.env.PS_TEST_GPU==="1"?[]:["--disable-gpu","--disable-webgl"])]});
try{
 const page=await browser.newPage({viewport:{width:1180,height:820},hasTouch:true,deviceScaleFactor:1.25});
 page.setDefaultTimeout(8000);
 const errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.route(/^https?:/,r=>url.startsWith("https:")&&r.request().url()===url?r.continue():r.abort());
 await page.addInitScript(()=>{
   const destinations=new WeakMap(),real=CanvasRenderingContext2D.prototype.drawImage;
   window.sharedDabCount=0;
   CanvasRenderingContext2D.prototype.drawImage=function(source,...args){
     if(source instanceof HTMLCanvasElement&&source.width===96&&source.height===96&&args.length===8&&this.canvas.width===1163){
       const target=args[4]+","+args[5];
       if(destinations.has(source)&&destinations.get(source)!==target)window.sharedDabCount++;
       destinations.set(source,target);
     }
     return real.call(this,source,...args);
   };
 });
 await page.goto(url,{timeout:65000});
 const $=s=>page.locator(s).first(),click=s=>$(s).click(),pause=ms=>page.waitForTimeout(ms);
 const order=async()=>{const mode=await $("#ps-mode-btn").boundingBox(),file=await $('[data-menu="file"]').boundingBox();return mode.x+mode.width<=file.x+1};
 const W=1163,H=769;
 const png=await page.evaluate(([w,h])=>{
   const c=document.createElement("canvas");c.width=w;c.height=h;
   const ctx=c.getContext("2d");ctx.fillStyle="#382919";ctx.fillRect(0,0,w,h);
   return c.toDataURL().split(",")[1];
 },[W,H]);
 await $("#ps-file-open").setInputFiles({name:"test.png",mimeType:"image/png",buffer:Buffer.from(png,"base64")});
 await page.waitForFunction(()=>document.getElementById("ps-display").width===1163);
 await page.locator(".ps-layer-item .main-thumb").first().click();await page.keyboard.press("b");
 const pick=async size=>{
   await click("#ps-brush-pop-btn");
   await click('.ink-pick[data-id="hard-round"]');
   if(!await $("#ps-brush-pop-size").isVisible())await click("#ps-brush-pop-btn");
   await $("#ps-brush-pop-size").fill(String(size));await $("#ps-brush-pop-size").press("Tab");
   await page.keyboard.press("Escape");
 };
 await pick(320);
 await click("#ps-mode-btn");await page.locator('.ps-menu-drop[data-active-menu=mode] [role=menuitemradio]').nth(1).click();
 await pause(220);
 assert.ok(await $("#ps-app").evaluate(e=>e.classList.contains("is-drawing")));
 const dest=await $("#ps-display").boundingBox(),cdp=await page.context().newCDPSession(page);
 const pen=(type,x,y,force=.8)=>cdp.send("Input.dispatchMouseEvent",{type,x:dest.x+x*dest.width/W,y:dest.y+y*dest.height/H,button:"left",buttons:type==="mouseReleased"?0:1,clickCount:1,force,pointerType:"pen"});
 const inspect=async()=>page.locator("#ps-display").evaluate(c=>{
   const pixels=c.getContext("2d").getImageData(0,0,c.width,c.height).data;
   let changed=0,inside=0,holes=0,outside=0;
   for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){
     const i=4*(y*c.width+x),d=Math.hypot(y+.5-385,x+.5-492);
     const original=pixels[i]===56&&pixels[i+1]===41&&pixels[i+2]===25&&pixels[i+3]===255;
     if(!original)changed++;
     if(d<147){inside++;if(original)holes++}
     if(d>165&&!original)outside++;
   }
   return {changed,inside,holes,outside};
 });
 await pen("mousePressed",492,385);await pause(65);
 if(process.env.PS_TEST_GPU==="1"){
   const mid=await page.evaluate(()=>{
     const app=document.getElementById("ps-app"),src=document.getElementById("ps-gpu-view");
     const r=src.getBoundingClientRect(),d=document.getElementById("ps-display").getBoundingClientRect();
     const c=document.createElement("canvas");c.width=src.width;c.height=src.height;
     const cx=c.getContext("2d");cx.drawImage(src,0,0);
     const pixel=(x,y)=>Array.from(cx.getImageData((d.left+x*d.width/1163-r.left)*src.width/r.width,(d.top+y*d.height/769-r.top)*src.height/r.height,1,1).data);
     return {live:app.dataset.inkLive,center:pixel(492,385),outside:pixel(702,385),error:src.getContext("webgl2").getError()};
   });
   assert.equal(mid.live,"1");assert.equal(mid.error,0);
   assert.notDeepEqual(mid.center,mid.outside);assert.deepEqual(mid.outside,[56,41,25,255]);
 }
 // The GPU preview keeps the document immutable until the stroke is committed.
 await pen("mouseReleased",492,385,0);await pause(35);
 const a=await inspect();
 assert.equal(a.holes,0,JSON.stringify(a));
 assert.equal(a.outside,0,JSON.stringify(a));assert.ok(a.changed>77000);
 await page.keyboard.press("Control+z");await pause(60);assert.equal((await inspect()).changed,0);
 await pen("mousePressed",492,385);
 await pen("mouseMoved",705,385,.65);await pause(150);
 await pen("mouseMoved",1099,385,.55);await pen("mouseReleased",1099,385,0);await pause(60);
 const strip=await page.locator("#ps-display").evaluate(c=>{
   const data=c.getContext("2d").getImageData(412,365,748,39).data;
   let holes=0;for(let i=0;i<data.length;i+=4)if(data[i]===56&&data[i+1]===41&&data[i+2]===25)holes++;
   return holes;
 });
 assert.equal(strip,0,"A stroke must cross all tile edges and the narrow last tile");
 await page.keyboard.press("Control+z");await pause(75);assert.equal((await inspect()).changed,0);
 await page.keyboard.press("Control+Shift+z");await pause(75);const resumed=await inspect();assert.ok(resumed.changed>a.changed);
 await pen("mousePressed",190,260);await pen("mouseMoved",327,220);await page.keyboard.press("Escape");await pen("mouseReleased",327,220,0);
 assert.deepEqual(await inspect(),resumed,"Cancel restores each touched tile");
 assert.equal(await page.evaluate(()=>window.sharedDabCount),0,"Mutable 96 px stamp sent to multiple destinations");
 assert.ok(await order(),"Mode must precede File");
 assert.deepEqual(errors,[]);console.log("PASS tablet pen on opaque photo, 320 px dab, continuous crossing, narrow edge, undo/redo/cancel, independent tile writes and Mode placement",a);
}finally{await browser.close()}
