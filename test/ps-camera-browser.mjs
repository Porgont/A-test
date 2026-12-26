// In-browser Camera Raw regression. No private photos, embedded previews or network calls required.
import {strict as assert} from "node:assert";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE)).href:"playwright");
import {makeDNG} from "./ps-bayer-fixture.mjs";
const url=process.argv[2]?(process.argv[2].startsWith("http")?process.argv[2]:pathToFileURL(resolve(process.argv[2])).href):new URL("../tools-ps.html",import.meta.url).href;
const browser=await chromium.launch({channel:"msedge",headless:true});
try{
 const page=await browser.newPage({viewport:{width:1360,height:860}}),errors=[];
 page.on("pageerror",e=>errors.push(e.message));
 page.setDefaultTimeout(10000);
 await page.route(/^https?:/,route=>url.startsWith("http")&&new URL(route.request().url()).origin===new URL(url).origin?route.continue():route.abort());
 await page.goto(url);
 const $=s=>page.locator(s),ui=k=>$('[data-photo="'+k+'"]'),click=k=>ui(k).click();
 const set=(key,value)=>$('.ps-photo-row[data-param="'+key+'"] input[type=number]').fill(String(value));
 const dlg=$("#ps-camera-dialog"),ready=async()=>{await ui("preview").waitFor({state:"visible"});await $("#ps-camera-dialog[open]:not([aria-busy])").waitFor()};
 const pixel=(x=20,y=20,which=$("#ps-display"))=>which.evaluate((c,[x,y])=>Array.from(c.getContext("2d").getImageData(x,y,1,1).data),[x,y]);
 const file=async(name,mimeType,buffer)=>$("#ps-file-open").setInputFiles({name,mimeType,buffer});
 const documentOpen=async name=>page.waitForFunction(name=>document.querySelector("#ps-doc-name").textContent===name,name);
 const show=async()=>{await page.keyboard.press("Control+Shift+A");await ready()};
 const apply=async()=>{await click("accept");await dlg.waitFor({state:"hidden"})};
 const fixtures=await page.evaluate(()=>{
   const c=document.createElement("canvas"),W=c.width=440,H=c.height=280,x=c.getContext("2d");
   x.fillStyle="#848484";x.fillRect(0,0,W,H);x.fillStyle="#3456aa";x.fillRect(90,90,140,130);
   const jpeg=c.toDataURL("image/jpeg",.95);x.clearRect(0,0,12,H);
   x.clearRect(15,0,12,H);x.fillStyle="#f05a5388";x.fillRect(15,0,12,H);
   const png=c.toDataURL("image/png");
   const smart={sourceId:"photo",matrix:[1,0,0,1,0,0],sourceW:W,sourceH:H,version:1,filters:[]};
   return {jpeg,png,smart:{format:"pugua-ps-project",version:2,W,H,smartSources:[{id:"photo",version:1,width:W,height:H,data:png}],layers:[{id:1,name:"Photo",smart,data:png}]}};
 });
 await file("photo.jpg","image/jpeg",Buffer.from(fixtures.jpeg.split(",")[1],"base64"));
 await documentOpen("photo.jpg");const base=await pixel();
 await $('[data-menu="filter"]').first().click();
 await $('.ps-menu-drop button').filter({hasText:"Camera Raw"}).first().click();await ready();
 assert.equal(await ui("manualBox").isVisible(),true);
 await set("vignette",-70);await ready();
 assert.ok((await pixel(20,20,ui("preview")))[0]<base[0]-20);
 await click("compare");assert.equal(await ui("divider").isVisible(),true);
 await click("original");assert.equal(await ui("divider").isVisible(),false);
 await click("original");await click("reset");await ready();
 assert.deepEqual(await pixel(20,20,ui("preview")),base);
 await set("vignette",50);await ready();await click("cancel");
 assert.deepEqual(await pixel(),base);
 await show();await set("vignette",-70);await ready();const preview=await pixel(20,20,ui("preview"));
 await apply();assert.deepEqual(await pixel(),preview);
 await page.keyboard.press("Control+z");assert.deepEqual(await pixel(),base);
 await page.keyboard.press("Control+Shift+z");assert.deepEqual(await pixel(),preview);
 console.log("PASS JPEG manual correction, before/after, reset, cancel, preview parity, undo/redo");
 await file("transparent.png","image/png",Buffer.from(fixtures.png.split(",")[1],"base64"));
 await documentOpen("transparent.png");const half=await pixel();await show();
 await click("profiles");assert.ok(await ui("enabled").isDisabled());
 await ui("lens").selectOption({label:"FE 35mm f/1.4 GM (SEL35F14GM)"});
 assert.ok(await ui("enabled").isChecked());assert.equal(await $('[data-param=shadeStrength]').isVisible(),false);
 await click("reset");await click("manual");
 await set("colorNoise",45);await set("luminance",30);await set("vignette",55);
 await click("zoom");await ready();await apply();
 assert.deepEqual(await pixel(3,3),[0,0,0,0]);assert.equal((await pixel())[3],half[3]);assert.notDeepEqual(await pixel(),half);
 console.log("PASS PNG transparency, partial alpha, 100% preview and supported lens controls");
 await file("smart.pugua-ps.json","application/json",Buffer.from(JSON.stringify(fixtures.smart)));
 await $(".ps-layer-item").filter({hasText:"Photo"}).first().click();await show();
 await set("vignette",-45);await apply();const dark=await pixel();
 await $("[data-sf-edit]").first().click();await ready();
 assert.equal(await $('.ps-photo-row[data-param=vignette] input[type=number]').inputValue(),"-45");
 await set("vignette",40);await apply();assert.equal(await $("[data-sf-edit]").count(),1);const bright=await pixel();
 assert.ok(dark[0]<bright[0]);await page.keyboard.press("Control+z");assert.deepEqual(await pixel(),dark);
 console.log("PASS Re-editable smart filter and undo without stacking the same filter twice");
 const raw=makeDNG();
 // Pick reduced resolution as soon as the dialog opens. A small in-memory
 // fixture can otherwise finish before Playwright's click becomes actionable.
 const tabsBefore=await $("#ps-doc-tabs").textContent();
 await dlg.evaluate(dialog=>{
   const pick=new MutationObserver(()=>{
     if(!dialog.open)return;
     pick.disconnect();dialog.querySelector('[data-photo="half"]').click();
   });
   pick.observe(dialog,{attributes:true,attributeFilter:["open"]});
 });
 await file("sample.DNG","application/octet-stream",raw);await ready();
 assert.match(await ui("dimensions").textContent(),/160 × 112 .*½/);
 await click("cancel");await dlg.waitFor({state:"hidden"});
 assert.equal(await $("#ps-doc-tabs").textContent(),tabsBefore);
 assert.deepEqual(await pixel(),dark);
 console.log("PASS Switching to half-size RAW on load, cancel without changing the active document");
 await file("sample.DNG","application/octet-stream",raw);await ready();
 assert.match(await ui("dimensions").textContent(),/320 × 224/);assert.match(await ui("meta").textContent(),/Offline Test Camera/);
 await click("auto");await ready();await apply();await documentOpen("sample.DNG");
 assert.ok((await pixel())[3]===255);assert.notDeepEqual(await pixel(12,10),await pixel(215,156));
 await file("invalid.ARW","application/octet-stream",Buffer.from("This is not an image."));await $(".ps-photo-wait.is-error").waitFor();
 await click("cancel");await documentOpen("sample.DNG");
 console.log("PASS RAW Bayer DNG with no embedded thumbnail, invalid ARW rejection and recovery");
 for(const [width,height] of [[320,644],[390,844],[844,390],[1024,720]]){
   await page.setViewportSize({width,height});await show();
   assert.ok(await dlg.evaluate(d=>d.scrollWidth<=d.clientWidth+1&&d.scrollHeight<=d.clientHeight+1));
   const f=await ui("frame").boundingBox();assert.ok(f.width>10&&f.height>10&&f.y>0);
   await click("profiles");await ui("lens").selectOption({label:"E 18-135mm f/3.5-5.6 OSS"});
   await set("focal",30);await ready();await click("cancel");
 }
 assert.deepEqual(errors,[]);console.log("PASS Mobile portrait, landscape and tablet camera workspace");
}finally{await browser.close()}
