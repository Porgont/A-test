// Compare actual pen marks against the drawing sidebar on a Retina viewport.
import assert from "node:assert/strict";
import {resolve,isAbsolute} from "node:path";
import {pathToFileURL} from "node:url";
const pw=process.env.PLAYWRIGHT_MODULE||"playwright";
const {chromium}=await import(isAbsolute(pw)?pathToFileURL(pw).href:pw);
const file=process.argv[2]||"tools-ps.html",url=/^https:/.test(file)?file:pathToFileURL(resolve(file)).href;
const browser=await chromium.launch({channel:"msedge",headless:true,args:["--disable-gpu","--disable-background-networking"]});
try{
 const page=await browser.newPage({viewport:{width:1280,height:840},hasTouch:true,deviceScaleFactor:2});
 page.setDefaultTimeout(8000);
 const errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.route(/^https?:/,r=>url.startsWith("https:")&&r.request().url()===url?r.continue():r.abort());
 await page.goto(url,{timeout:65000});
 const $=s=>page.locator(s).first(),click=s=>$(s).click(),pause=ms=>page.waitForTimeout(ms);
 const W=1920,H=1080;
 const png=await page.evaluate(([w,h])=>{
   const c=document.createElement("canvas");c.width=w;c.height=h;
   const ctx=c.getContext("2d");ctx.fillStyle="#ffffff";ctx.fillRect(0,0,w,h);
   return c.toDataURL().split(",")[1];
 },[W,H]);
 await $("#ps-file-open").setInputFiles({name:"white.png",mimeType:"image/png",buffer:Buffer.from(png,"base64")});
 await page.waitForFunction(()=>document.getElementById("ps-display").width===1920);
 await click(".ps-layer-item .main-thumb");await page.keyboard.press("b");
 const pick=async(id,size)=>{
   await click("#ps-brush-pop-btn");
   await click('.ink-pick[data-id="'+id+'"]');
   if(!await $("#ps-brush-pop-size").isVisible())await click("#ps-brush-pop-btn");
   await $("#ps-brush-pop-size").fill(String(size));await $("#ps-brush-pop-size").press("Tab");
   await page.keyboard.press("Escape");
 };
 await pick("hard-round-pressure",82);
 const switchMode=async(n)=>{
   await click("#ps-mode-btn");await page.locator('.ps-menu-drop[data-active-menu=mode] [role=menuitemradio]').nth(n).click();
   await pause(210);
 };
 await switchMode(1);
 const cdp=await page.context().newCDPSession(page),ring=$("#ps-brush-cursor");
 const pen=async(type,x,force,atY=525)=>{
   const r=await $("#ps-display").boundingBox();
   await cdp.send("Input.dispatchMouseEvent",{type,x:r.x+x*r.width/W,y:r.y+atY*r.height/H,button:"left",
     buttons:type==="mouseReleased"?0:1,clickCount:1,force,pointerType:"pen"});
   await pause(45);
 };

 const dark=async(x,y)=>$("#ps-display").evaluate((c,[x,y])=>{
   const d=c.getContext("2d").getImageData(x,y-130,1,260).data;let count=0;
   for(let i=0;i<d.length;i+=4)if(d[i]<150)count++;
   return count;
 },[x,y]);
 async function peek(x,y){
   const slider=await $('#ps-draw-rail [data-slider="size"] i').boundingBox();
   await page.mouse.move(slider.x+slider.width/2,slider.y+slider.height/2);await page.mouse.down();
   const pop=$(".draw-bubble canvas");
   await pop.waitFor({state:"visible"});
   const mark=await dark(x,y),r=await $("#ps-display").boundingBox(),box=await pop.boundingBox();
   const size=await $(".draw-bubble").innerText();
   const actual=mark*r.height/H;
   console.log("ink",mark,"document px, on screen",actual.toFixed(1),"preview",box?.width,size);
   assert.ok(mark>0&&Math.abs(actual-box.width)<2,JSON.stringify({actual,box,size}));
   await page.mouse.up();await pop.waitFor({state:"hidden"});
   return box.width;
 }
 await pen("mousePressed",400,1);
 assert.equal(await dark(400,525),0,"the initial impulse must not produce a fat dot");
 await pen("mouseMoved",610,.12);await pen("mouseMoved",860,.12);
 await pen("mouseReleased",860,0);
 const start=await dark(400,525),body=await dark(610,525);
 assert.ok(body>3&&Math.abs(start-body)<=1,JSON.stringify({start,body}));
 assert.equal(await ring.isVisible(),false);
 const a=await peek(610,525);
 await pen("mousePressed",890,.88,710);await pen("mouseReleased",890,0,710);
 const b=await peek(890,710);assert.ok(b>a*2);
 await page.keyboard.press("Control+1");await pause(240);
 const changed=await peek(890,710);assert.ok(changed>b);
 await pen("mousePressed",883,.75,354);await page.keyboard.press("Escape");await pen("mouseReleased",883,0,354);
 assert.equal(await dark(883,354),0,"aborted contact must leave the canvas untouched");
 assert.deepEqual(errors,[]);
 console.log("PASS initial pressure spike, unbroken lead-in, tap, pen memory, zoom, cancel");
}finally{await browser.close()}
