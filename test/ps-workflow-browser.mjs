// Real input and read-back checks for shape layers, clipping, internal layer drag and keyboard commands.
// With Playwright available: node test/ps-workflow-browser.mjs [optional-local-html]
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve, isAbsolute } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const pw = process.env.PLAYWRIGHT_MODULE || process.env.PS_SMART_PW_MODULE || "playwright";
const { chromium } = await import(isAbsolute(pw) ? pathToFileURL(pw).href : pw);
const root=dirname(dirname(fileURLToPath(import.meta.url)));
const url=pathToFileURL(process.argv[2]?resolve(process.argv[2]):join(root,"tools-ps.html")).href;
const browser=await chromium.launch({channel:process.env.PS_BROWSER||"msedge",headless:true});
const errors=[],report=(s)=>console.log("PASS",s);
const page=await browser.newPage({viewport:{width:1480,height:1280},acceptDownloads:true});
page.setDefaultTimeout(5000);
page.on("pageerror",e=>{errors.push(e.message);console.error(e.stack?.slice(0,450))});
await page.route(/^https?:/,r=>r.abort());
await page.addInitScript(()=>{localStorage.setItem("pugua.ps.autosave.enabled","0");window.nativeLayerDrags=0;
document.addEventListener("dragstart",e=>{if(e.target.closest(".ps-layer-list"))window.nativeLayerDrags++},true)});
const $=s=>page.locator(s),click=s=>$(s).first().click(),val=s=>$(s).inputValue(),ev=(fn,arg)=>page.evaluate(fn,arg);
const wait=ms=>page.waitForTimeout(ms),key=k=>page.keyboard.press(k),row=i=>$(".ps-layer-item").nth(i);
const go=async()=>{await page.goto(url);await page.waitForSelector("#ps-new-btn");await wait(180)};
const mk=async(w=640,h=360)=>{await click("#ps-new-btn");if(await $("#ps-new-chain").getAttribute("aria-pressed")==="true")await click("#ps-new-chain");
await $("#ps-new-w").fill(String(w));await $("#ps-new-h").fill(String(h));await click("#ps-new-confirm");await wait(160)};
const drag=async(x,y,X,Y,steps=8)=>{await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(X,Y,{steps});await page.mouse.up();await wait(100)};
const draw=async()=>{await key("u");await wait(100);const r=await $("#ps-display").boundingBox();
await drag(r.x+r.width*.22,r.y+r.height*.22,r.x+r.width*.62,r.y+r.height*.6)};
const number=async(s,n)=>{await $(s).fill(String(n));await $(s).press("Tab");await wait(65)};
const rgba=async(x,y)=>ev(([x,y])=>[...document.querySelector("#ps-display").getContext("2d").getImageData(x,y,1,1).data],[x,y]);
const exportJSON=async()=>{
 await click("#ps-export-btn");await click("#ps-expas-proj-btn");await $("#ps-export-fmt").selectOption("project");await click("#ps-export-confirm");
 const d=page.waitForEvent("download");await click("#ps-preflight-dialog [data-pf-go]");
 return JSON.parse(readFileSync(await (await d).path(),"utf8"));
};
const loadJSON=async p=>{
 await $("#ps-file-open").setInputFiles({name:"layers.pugua-ps.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(p))});
 await page.waitForSelector(".ps-layer-item");await wait(180)
};
const loadStack=async (spec,w=120,h=100)=>{
 await go();
 const proj=await ev(({spec,w,h})=>{
   function image(color,box){const c=document.createElement("canvas");c.width=w;c.height=h;const ctx=c.getContext("2d");
    ctx.fillStyle=color||"#0000";ctx.fillRect(...(box||[0,0,w,h]));return c.toDataURL()}
   return {W:w,H:h,format:"pugua-ps-project",version:2,layers:spec.map(({color,box,maskColor,...l},i)=>
     ({id:i+1,visible:true,opacity:100,blend:"source-over",data:image(color,box),mask:maskColor?image(maskColor):null,...l}))}
 },{spec,w,h});await loadJSON(proj);
};
const stack=()=>ev(()=>Array.from(document.querySelectorAll(".ps-layer-item")).reverse().map(el=>el.querySelector("b").innerText+(el.classList.contains("is-clipped-layer")?"*":"")));
const moveRow=async(from,to,y=.85,alt=false,fx=false)=>{
 const src=fx?row(from).locator(".ps-layer-fx-tag"):row(from),target=row(to);
 await target.scrollIntoViewIfNeeded();await src.scrollIntoViewIfNeeded();
 const a=await src.boundingBox(),b=await target.boundingBox();
 if(alt)await page.keyboard.down("Alt");
 try{await drag(a.x+a.width*.55,a.y+a.height*.5,b.x+b.width*.51,b.y+b.height*y)}
 finally{if(alt)await page.keyboard.up("Alt")}
};
const U={name:"Under",color:"#0000ff"},B={name:"Base",color:"#ff0000",box:[10,10,55,55]},C={name:"Green",color:"#00ff00",clipped:true},D={name:"Cyan",color:"#00ffff",clipped:true},A={name:"A"},Z={name:"Z"};
try{
 await go();await mk();await draw();
 assert.ok(await $("#ps-shape-props").isVisible());assert.equal(await row(0).locator(".ps-smart-badge").count(),1);
 assert.equal(await $(".ps-layer-item.is-active").count(),1);
 await number("#ps-shape-stroke-w",8);
 assert.equal(await val('#ps-opts [data-shape-field=strokeWidth]'),"8");
 await $("#ps-opt-fill").fill("#e25b12");await wait(90);
 assert.equal(await val("#ps-shape-fill"),"#e25b12");assert.deepEqual(await rgba(220,133),[226,91,18,255]);
 await number('#ps-opts [data-shape-field=radius]',27);
 assert.equal(await val("#ps-shape-r3"),"27");
 await click("#ps-shape-link");await number("#ps-shape-r2",14);
 assert.equal(await val("#ps-shape-r0"),"27");assert.equal(await val('#ps-opts [data-shape-field=radius]'),"");
 await click('[data-shape-align=outside]');await $("#ps-shape-props [data-shape-field=strokeStyle]").selectOption("dash");
 assert.equal(await val("#ps-opts [data-shape-field=strokeStyle]"),"dash");
 await click("#ps-shape-opt-link");await number("#ps-shape-opt-w",213);
 assert.equal(await val("[data-lframe=w]"),"213");
 await number("[data-lframe=x]",80);await number("[data-lframe=y]",60);
 await number("#ps-shape-angle",25);assert.equal(await val("#ps-shape-angle"),"25");
 const saved=await exportJSON(),sh=saved.layers.at(-1).smart.shape;
 assert.deepEqual(sh.radii,[27,27,27,14]);assert.equal(sh.strokeAlign,"outside");assert.equal(sh.fill,"#e25b12");assert.equal(sh.w,213);
 await go();await loadJSON(saved);await row(0).click();
 assert.equal(await val("#ps-shape-r2"),"14");assert.equal(await val("#ps-shape-angle"),"25");
 await number("#ps-shape-stroke-w",12);
 await row(0).click();await key("Control+z");await wait(80);assert.equal(await val("#ps-shape-stroke-w"),"8");
 await key("Control+Shift+z");await wait(80);assert.equal(await val("#ps-shape-stroke-w"),"12");
 report("editable Smart Object properties, live toolbar, corners, rotation, JSON and undo/redo");
 await key("Control+t");await page.waitForSelector("#ps-xf-w");await key("Escape");
 await key("Control+Alt+t");await page.waitForSelector("#ps-xf-w");await key("Escape");
 await key("F2");await page.waitForSelector("#ps-xf-w");await key("Escape");
 await key("u");await wait(100);await $("[data-opt=shapeMode]").selectOption("vector");
 const view=await $("#ps-display").boundingBox();await page.mouse.click(view.x+view.width*.61,view.y+view.height*.44);
 await page.waitForSelector("#ps-shape-new[open]");await number("#ps-shape-new-w",129);await number("#ps-shape-new-h",91);
 await click("#ps-shape-new-form button[type=submit]");assert.equal(await val("[data-lframe=w]"),"129");
 assert.equal(await row(0).locator(".ps-smart-badge").count(),0);
 await number("#ps-shape-r0",18);assert.equal(await val("#ps-shape-r1"),"18");
 report("Free Transform shortcuts and click-to-create vector shape");
 await loadStack([U,B,C,D]);assert.deepEqual(await rgba(20,20),[0,255,255,255]);assert.deepEqual(await rgba(89,80),[0,0,255,255]);
 await row(2).click();await click("#ps-layer-add");
 assert.equal((await stack()).filter(t=>t.endsWith("*")).length,3);
 assert.deepEqual(await rgba(20,20),[0,255,255,255]);assert.deepEqual(await rgba(89,80),[0,0,255,255]);
 await key("Control+z");await wait(80);
 await moveRow(2,3,.16);assert.deepEqual(await stack(),["Under","Base","Green*","Cyan*"]);
 const boundary=await row(2).boundingBox();await page.keyboard.down("Alt");
 await page.mouse.click(boundary.x+boundary.width*.55,boundary.y+1);await page.keyboard.up("Alt");
 assert.deepEqual(await stack(),["Under","Base","Green","Cyan"]);
 await key("Control+Alt+g");assert.deepEqual(await stack(),["Under","Base","Green*","Cyan"]);
 await row(0).click();await key("Control+Alt+g");assert.deepEqual(await stack(),["Under","Base","Green*","Cyan*"]);
 await page.keyboard.down("Alt");await row(1).locator(".ps-layer-eye").click();await page.keyboard.up("Alt");
 assert.deepEqual(await rgba(20,20),[0,255,0,255]);assert.equal((await rgba(88,80))[3],0);
 await page.keyboard.down("Alt");await row(1).locator(".ps-layer-eye").click();await page.keyboard.up("Alt");
 await row(2).click();await key("Control+e");assert.deepEqual(await stack(),["Under","Base"]);assert.deepEqual(await rgba(20,20),[0,255,255,255]);assert.deepEqual(await rgba(89,80),[0,0,255,255]);
 await key("Control+z");await wait(80);assert.deepEqual(await stack(),["Under","Base","Green*","Cyan*"]);
 report("insert, same-slot drop, Alt-click boundary, release upward, solo clipped layer and merge clipping mask");
 for(const on of [true,false]){
  await loadStack([{...B,opacity:50,fx:{blendClipped:on}},C]);assert.deepEqual(await rgba(20,20),[0,255,0,128]);assert.equal((await rgba(85,85))[3],0);
  await row(1).click();await number("#ps-fill-num",0);assert.equal((await rgba(20,20))[3],0);
 }
 await loadStack([{...U,folderId:3},{...B,folderId:3},{name:"Group",isFolder:true,opacity:50}]);
 assert.deepEqual(await rgba(20,20),[255,0,0,128]);assert.deepEqual(await rgba(86,70),[0,0,255,128]);
 await loadStack([U,{...B,folderId:3},{name:"Group",isFolder:true,blend:"multiply"}]);
 assert.deepEqual(await rgba(20,20),[0,0,0,255]);
 report("translucent clipping groups, zero fill, group opacity and blend mode");
 await loadStack([U,B,A,Z]);await row(2).click();await row(1).click({modifiers:["Control"]});
 await moveRow(1,0,.14);assert.deepEqual(await stack(),["Under","Z","Base","A"]);
 assert.equal(await $(".ps-layer-item.is-active").count(),2);
 await row(1).click();await moveRow(1,3,.85);assert.deepEqual(await stack(),["Base","Under","Z","A"]);
 await moveRow(3,0,.15,true);assert.deepEqual(await stack(),["Base","Under","Z","A","Base 副本"]);
 await key("Control+z");await wait(100);assert.deepEqual(await stack(),["Base","Under","Z","A"]);
 const top=await row(0).boundingBox(),list=await $(".ps-layer-list").boundingBox();
 await drag(top.x+top.width*.5,top.y+top.height/2,list.x+list.width*.5,list.y+list.height-3);
 assert.deepEqual(await stack(),["A","Base","Under","Z"]);
 assert.equal(await ev(()=>window.nativeLayerDrags),0);
 await loadStack([U,B,C,A]);await moveRow(2,0,.13,true);
 assert.deepEqual(await stack(),["Under","Base","Green*","A","Base 副本"]);
 assert.deepEqual(await rgba(89,80),[0,0,255,255]);
 report("internal drag, blank space, multiple selection, Alt-copy with clipping stack retained");
 await loadStack([U,{...B,fx:{colorOverlay:{on:true,color:"#33aabb",opacity:100}}}]);
 await moveRow(0,1,.5,true,true);
 assert.equal(await $(".ps-layer-fx-tag").count(),2);assert.equal(await ev(()=>window.nativeLayerDrags),0);
 await key("Control+z");await wait(100);assert.equal(await $(".ps-layer-fx-tag").count(),1);
 await moveRow(0,1,.5,false,true);
 assert.equal(await row(0).locator(".ps-layer-fx-tag").count(),0);assert.equal(await row(1).locator(".ps-layer-fx-tag").count(),1);
 await row(1).click();await click('[data-percent=ps-layer-opacity] button');
 assert.ok(await $("#ps-layer-opacity").isVisible());
 await $("#ps-layer-opacity").press("ArrowLeft");assert.equal(await val("#ps-layer-opacity-num"),"99");
 await key("Escape");assert.ok(!await $("#ps-layer-opacity").isVisible());
 await number("#ps-layer-opacity-num",55);assert.equal(await val("#ps-layer-opacity"),"55");
 report("Alt-drag fx copies effects, drag fx moves, opacity slider and numeric entry");
 {
   await go();await mk();await draw();await key("v");await key("Control+t");await click("#ps-xf-warp");
   await $("#ps-warp-grid").selectOption("custom");await page.waitForSelector("#ps-grid-dialog[open]");
   await $("#ps-grid-cols").fill("4");await $("#ps-grid-rows").fill("2");await click("#ps-grid-dialog [type=submit]");
   assert.match(await $("#ps-warp-grid option:checked").textContent(),/4 × 2/);
   await click("#ps-warp-settings");await $("#ps-grid-mode").selectOption("auto");await number("#ps-grid-density",4);await key("Escape");
   assert.equal(await $("#ps-warp-grid").count(),1);await click("#ps-warp-style");
   const styles=await ev(()=>Array.from(document.querySelectorAll("[data-warp-style]"),b=>b.dataset.warpStyle));
   assert.equal(styles.length,17);await key("Escape");const signatures=new Set();
   for(const style of styles.slice(1)){
      await click("#ps-warp-style");await click('[data-warp-style="'+style+'"]');assert(!await $(".ps-warp-pop").count());
      assert.equal(await val("#ps-warp-bend"),"50.0");await click("#ps-warp-axis");
      const sig=await ev(()=>{const c=document.getElementById("ps-display");const d=c.getContext("2d").getImageData(0,0,c.width,c.height).data;let sum=1;for(let k=0;k<d.length;k+=4)sum=Math.imul(sum^d[k],16777619);return sum});
      signatures.add(sig);
   }
   assert(signatures.size>=14,"expected distinct warp previews, saw "+signatures.size);
   await click("#ps-warp-reset");await click("#ps-xf-cancel");
   await click('[data-menu="edit"]');await $(".ps-menu-drop").getByText("变换",{exact:true}).click();
   await $(".ps-submenu-drop").getByText("扭曲",{exact:true}).click();
   const r=await $("#ps-display").boundingBox();
   await drag(r.x+r.width*.22,r.y+r.height*.22,r.x+r.width*.35,r.y+r.height*.27);await key("Enter");
   const doc=await exportJSON();assert(doc.layers.at(-1).smart.warp.quad[0].x>.2);await key("Control+z");
   report("17 warp styles, custom grid, guide options and Edit > Transform > Distort");
 }
 await go();await mk();await draw();await key("v");await key("Control+t");
 const gap=await ev(()=>document.getElementById("ps-xf-cancel").getBoundingClientRect().left-document.getElementById("ps-xf-interp").getBoundingClientRect().right);
 assert(gap<75&&gap>0,"confirmation group next to transform options: "+gap);
 const box=await $("#ps-display").boundingBox(),pt=(x,y)=>[box.x+box.width*(.22+.40*x),box.y+box.height*(.22+.38*y)];
 const pixels=()=>ev(()=>{const c=document.getElementById("ps-display"),a=c.getContext("2d").getImageData(0,0,c.width,c.height).data;let v=1;for(const k of a)v=Math.imul(v^k,16777619);return v});
 const start=await pixels();
 assert(await $("#ps-undo-btn").isDisabled());
 const anchorX=Number(await val("#ps-xf-x"));
 await key("Shift+ArrowRight");assert.equal(Number(await val("#ps-xf-x")),anchorX+10);
 const moved=await pixels();assert.notEqual(moved,start);
 await number("#ps-xf-w",76);const shrunk=await pixels();assert.notEqual(shrunk,moved);
 await click("#ps-xf-warp");await drag(...pt(.4,.4),...pt(.5,.5));
 const warped=await pixels();assert.notEqual(warped,shrunk);
 await click("#ps-undo-btn");assert.equal(await pixels(),shrunk);
 await key("Control+z");assert.equal(await pixels(),moved);assert.equal(Number(await val("#ps-xf-w")),100);
 await click("#ps-undo-btn");assert.equal(await pixels(),start);assert(await $("#ps-undo-btn").isDisabled());
 await click("#ps-redo-btn");assert.equal(await pixels(),moved);
 await key("Control+Shift+z");assert.equal(await pixels(),shrunk);
 await key("Control+y");assert.equal(await pixels(),warped);
 await key("Escape");assert.equal(await pixels(),start);
 await key("F2");await drag(...pt(.5,.5),...pt(.6,.6));assert.notEqual(await pixels(),start);
 await key("Control+z");assert.equal(await pixels(),start);
 report("transform field, pointer, arrows, warp and toolbar undo stay in the active edit");
 await click("#ps-xf-warp");await wait(120);assert.equal(await val("#ps-warp-grid"),"3");
 await drag(...pt(1/3,1/3),...pt(.28,.02));const bent=await pixels();assert.notEqual(start,bent);
 await click("#ps-xf-warp");assert.equal(await pixels(),bent);await click("#ps-xf-warp");assert.equal(await pixels(),bent);
 await key("Control+z");assert.equal(await pixels(),start);await key("Control+Shift+z");assert.equal(await pixels(),bent);
 await click('[data-warp-split="cross"]');await page.mouse.click(...pt(.77,.72));await wait(100);
 assert.equal(await val("#ps-warp-grid"),"current");await key("Delete");assert.equal(await val("#ps-warp-grid"),"3");
 await click("#ps-xf-ok");await wait(80);assert.equal(await pixels(),bent);
 const project=await exportJSON(),smart=project.layers.at(-1).smart;
 assert.ok(smart.shape&&smart.warp.warp.delta.some(n=>n!==0));
 await key("Control+z");assert.equal(await pixels(),start);await key("Control+Shift+z");assert.equal(await pixels(),bent);
 await go();await loadJSON(project);await row(0).click();
 assert.equal(await pixels(),bent);await key("Control+t");await click("#ps-xf-warp");
 await click("#ps-warp-reset");assert.equal(await pixels(),start);await key("Escape");assert.equal(await pixels(),bent);
 report("transform buttons, Smart Object warp, toggle, split/delete, local undo, cancel, document history and save/reopen");
 await go();
 for(const gpu of [true,false]){
   await ev(g=>localStorage.setItem("conium.ps.prefs.v1",JSON.stringify({gpu:g})),gpu);
   await loadStack([U,{...B,box:[160,130,260,200]},C],1240,740);await key("v");await key("Control+0");await wait(130);
   await row(1).click();const bd=await $("#ps-display").boundingBox();
   const from=bd.x+260*bd.width/1240,to=bd.x+610*bd.width/1240,y=bd.y+220*bd.height/740;
   const before=await rgba(260,220);assert.deepEqual(before,[0,255,0,255]);
   await page.mouse.move(from,y);await page.mouse.down();await page.mouse.move(to,y,{steps:6});await wait(120);
   const renderer=await $("#ps-app").getAttribute("data-move-renderer");
   assert(gpu?["canvas2d","webgl2"].includes(renderer):renderer==="canvas2d",String(renderer));
   assert.equal(await $(".ps-drag-preview:visible").count(),1);await page.mouse.up();await wait(160);
   assert.equal(await $(".ps-drag-preview:visible").count(),0);
   assert.deepEqual(await rgba(610,220),before);assert.deepEqual(await rgba(260,220),[0,0,255,255]);
   await key("Control+z");await wait(90);assert.deepEqual(await rgba(260,220),before);
   report("clipped drag, full-size release and undo ("+renderer+")");
 }
 {
 const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2});
 const mobile=await ctx.newPage();mobile.setDefaultTimeout(5500);
 mobile.on("pageerror",e=>{errors.push(e.message);console.error(e.stack?.slice(0,380))});
 await mobile.route(/^https?:/,r=>r.abort());
 await mobile.goto(url);
 const el=s=>mobile.locator(s),tap=s=>el(s).first().tap(),pause=n=>mobile.waitForTimeout(n);
 await tap("#ps-home-new");if(await el("#ps-new-chain").getAttribute("aria-pressed")==="true")await tap("#ps-new-chain");
 await el("#ps-new-w").fill("480");await el("#ps-new-h").fill("430");await tap("#ps-new-confirm");await pause(220);
 const cd=await ctx.newCDPSession(mobile),finger=(x,y,id=1)=>({x,y,id,radiusX:2,radiusY:2});
 const touches=(type,...points)=>cd.send("Input.dispatchTouchEvent",{type,touchPoints:points});
 const press=(x,y)=>touches("touchStart",finger(x,y)),release=()=>touches("touchEnd");
 const r=await el("#ps-display").boundingBox(),x=r.x+r.width/2,y=r.y+r.height/2;
 const kb=k=>mobile.keyboard.press(k);
 await kb("u");await pause(120);
 const cue=el('.ps-hscroll-cue.is-right[data-bar="ps-opts"]');
 assert(await cue.isVisible(),"shape toolbar overflow cue");await cue.tap();await pause(400);
 assert(await el("#ps-opts").evaluate(n=>n.scrollLeft>0));
 await mobile.evaluate(()=>{
   window.mobileEvents={touch:0,menu:0,drag:0,select:0,cancel:0};
   for(const [name,key] of [["touchstart","touch"],["contextmenu","menu"],["dragstart","drag"],["selectstart","select"]])
     document.addEventListener(name,e=>{if(e.defaultPrevented)window.mobileEvents[key]++});
   document.getElementById("ps-canvas-area").addEventListener("pointercancel",()=>window.mobileEvents.cancel++);
 });
 await press(x-55,y-35);await pause(680);
 assert(!await el(".ps-pop:visible").count(),"holding a shape must not open a menu");
 await touches("touchMove",finger(x+55,y+35));await release();await pause(180);
 const blocked=await el("#ps-stage-wrap").evaluate(n=>["contextmenu","dragstart","selectstart"].map(type=>!n.dispatchEvent(new PointerEvent(type,{cancelable:true,bubbles:true,pointerType:"touch"}))));
 assert.deepEqual(blocked,[true,true,true]);
 assert(await mobile.evaluate(()=>window.mobileEvents.touch>0&&window.mobileEvents.cancel===0));
 await kb("Control+t");await pause(130);
 assert(await el("#ps-xf-ok").evaluate(n=>{const r=n.getBoundingClientRect();return r.right<=innerWidth&&r.left>0&&n.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))}));
 await tap("#ps-xf-warp");await press(x,y);await pause(660);
 assert(await el(".ps-pop").isVisible(),"custom transform menu appears on hold");
 await release();await pause(100);await kb("Escape");await pause(100);await tap("#ps-xf-cancel");
 const widthBefore=(await el("#ps-display").boundingBox()).width;
 await kb("h");await pause(120);await touches("touchStart",finger(x-25,y),finger(x+25,y,2));
 await touches("touchMove",finger(x-46,y),finger(x+46,y,2));await release();await pause(180);
 assert((await el("#ps-display").boundingBox()).width>widthBefore*1.2,"pinch remains available");
 await tap("#ps-mobile-menu-btn");await tap('[data-menu=file]');
 await el(".ps-menu-drop").getByText("自动",{exact:true}).tap();
 await el(".ps-submenu-drop").getByText("批处理…",{exact:true}).tap();
 assert(await el("#ps-batch-dialog").isVisible());
 await ctx.close();report("touch long press, native menu suppression, pinch, toolbar cues, narrow transform actions and batch navigation");
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close()}
