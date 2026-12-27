// Measured in CSS pixels, including iPad-sized viewports and stylus hover
// events with buttons=0. The reference is the painted raster, not the formula.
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
 await pick("hard-round-pressure",274);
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
 async function compare(x){
   const b=await ring.boundingBox();
   assert.ok(b,"cursor must be visible immediately on pen contact");
   // A live GPU overlay becomes part of the exported composite on release.
   await pen("mouseReleased",x,0);
   const c=await $("#ps-display").boundingBox();
   const pixels=await $("#ps-display").evaluate((a,x)=>{
     const d=a.getContext("2d").getImageData(x,370,1,310).data;
     let n=0;
     for(let i=0;i<d.length;i+=4)if(d[i]<150)n++;
     return n;
   },x);
   const expected=pixels*c.height/H;
   assert.ok(pixels>1&&Math.abs(expected-b.width)<2&&Math.abs(expected-b.height)<2,JSON.stringify({pixels,expected,b}));
   return Math.round(b.width*10)/10;
 }
 const start=await $("#ps-display").boundingBox();
 await $("#ps-canvas-area").dispatchEvent("pointermove",{clientX:start.x+start.width/2,clientY:start.y+start.height/2,pointerType:"pen",buttons:0,pressure:.2,pointerId:99});
 assert.equal(await ring.isVisible(),true,"A hovering stylus needs a locator in drawing mode");
 const hover=await ring.boundingBox();
 assert.ok(hover.width>=4&&hover.width<start.width*274/W,JSON.stringify(hover));
 assert.ok(Math.abs(hover.x+hover.width/2-start.x-start.width/2)<1);
 await $("#ps-canvas-area").dispatchEvent("pointerleave",{pointerType:"pen",buttons:0,pointerId:99});
 assert.equal(await ring.isVisible(),false,"Leaving range clears the locator");
 for(const tool of ["b","e","Shift+b"]){
   await page.keyboard.press(tool);await pause(60);
   await pen("mousePressed",720,.17,745);
   assert.equal(await ring.isVisible(),false,"No circle at pen down for "+tool);
   await pen("mouseMoved",960,.5,745);
   assert.equal(await ring.isVisible(),false,"No drawing-mode outline for "+tool);
   await pen("mouseReleased",960,0,745);
   assert.equal(await ring.isVisible(),false);
 }
 await page.keyboard.press("b");
 await switchMode(0);
 await page.keyboard.press("Control+0");await pause(180);
 const sizes=[];
 for(const [x,force] of [[310,.055],[900,.4],[1550,.95]]){
   await pen("mousePressed",x,force);sizes.push(await compare(x));
   assert.equal(await ring.isVisible(),false,"stale pen cursor after release");
 }
 assert.ok(sizes[0]<sizes[1]&&sizes[1]<sizes[2]&&sizes[2]>50);
 const r=await $("#ps-display").boundingBox();
 await $("#ps-canvas-area").dispatchEvent("pointermove",{clientX:r.x+r.width/2,clientY:r.y+r.height/2,pointerType:"pen",buttons:0,pressure:.055,pointerId:83});
 assert.ok(Math.abs((await ring.boundingBox()).width-sizes[0])<1,"hover must not turn into full mouse pressure");
 await pen("mousePressed",640,.1,850);
 const small=(await ring.boundingBox()).width;
 await pen("mouseMoved",1050,.8,850);const large=(await ring.boundingBox()).width;
 assert.ok(large>small*2);
 await page.keyboard.press("Escape");await pen("mouseReleased",1050,0,850);
 assert.equal(await ring.isVisible(),false);
 await page.keyboard.press("Control+1");await pause(200);
 await pen("mousePressed",945,.2,820);
 const actual=await ring.boundingBox(),dest=await $("#ps-display").boundingBox();
 assert.ok(actual&&Math.abs(actual.width-274*(.08+.92*.2)*dest.width/W)<1,JSON.stringify({actual,dest}));
 await pen("mouseReleased",945,0,820);
 assert.deepEqual(errors,[]);
 console.log("PASS pen hover locator and hidden on contact. Normal mode 274 px pressure brush (CSS px)",sizes,"hover, stroke dynamics, first contact, release, cancel and 100% zoom");
}finally{await browser.close()}
