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
  await start(1250,824,640,442);

  const ring=$("#ps-brush-cursor"),surface=$("#ps-canvas-area"),canvas=$("#ps-display");
  const loc=k=>$('[data-op="'+k+'"]');
  const pixel=async(x=.4,y=.35)=>canvas.evaluate((a,[x,y])=>[...a.getContext("2d").getImageData(a.width*x,a.height*y,1,1).data],[x,y]);
  const raster=()=>canvas.evaluate(c=>c.toDataURL());
  const count=()=>$("#ps-layer-list .ps-layer-item").count();
  const pen=async(kind,pressure=.4,x=.4,y=.35)=>{
   const [X,Y]=await pos(x,y);
   await cdp.send("Input.dispatchMouseEvent",{type:kind,pointerType:"pen",x:X,y:Y,button:"left",buttons:kind==="mouseReleased"?0:1,clickCount:1,force:pressure});await wait(34);
  };
  const hover=async(type="pen")=>{
   const [clientX,clientY]=await pos(.42,.45);
   await surface.dispatchEvent("pointermove",{pointerType:type,pointerId:99,clientX,clientY,buttons:0,pressure:0});
  };
  const cdp=await page.context().newCDPSession(page);
  const pref=(k,v)=>$('[data-pref="'+k+'"]').selectOption(v);
  const closeMenu=async()=>{if(await $("#ps-draw-menu").isVisible())await tap("menu")};
  const undo=async()=>{await page.keyboard.press("Control+z");await wait(120)};
  const assertSame=(x,y)=>assert.ok(x===y,"image mismatch");
  const initial=await raster();
  await hover();assert.ok(await ring.isVisible());await hover("mouse");assert.ok(!await ring.isVisible());
  await tab("prefs");await item("cursorPage");await pref("marker","point");await closeMenu();
  await hover();assert.equal((await ring.boundingBox()).width,9);
  await tab("prefs");await item("cursorPage");await pref("cursor","both");await pref("outline","color");await closeMenu();
  await hover();assert.ok(await ring.isVisible());await pen("mousePressed");assert.ok(await ring.isVisible());await pen("mouseReleased",0);await undo();assertSame(await raster(),initial);
  await tab("prefs");await item("cursorPage");await pref("cursor","paint");await closeMenu();
  await hover();assert.ok(!await ring.isVisible());await pen("mousePressed");assert.ok(await ring.isVisible());await pen("mouseReleased",0);await undo();
  await tab("prefs");await item("cursor");await closeMenu();await hover();assert.ok(!await ring.isVisible());await pen("mousePressed");assert.ok(!await ring.isVisible());await pen("mouseReleased",0);await undo();
  await tab("prefs");await item("cursor");await item("cursorPage");await pref("cursor","hover");await pref("marker","tip");await closeMenu();
  console.log("PASS cursor visibility, tip/locator, mouse pan, pen-only down and undo");
  await tap("lasso");await op("rect");await box();assert.ok(await loc("invert").isEnabled());
  await op("masks");await op("save");assert.equal(await loc("load").count(),1);await op("masks");
  await op("invert");await op("invert");await op("subtract");await op("ellipse");await box(.33,.28,.52,.47);
  await op("fill");assert.deepEqual(await pixel(),[255,255,255,255]);assert.ok((await pixel(.61,.4))[0]<100);
  await op("fill");await op("clear");await op("masks");await op("load");await op("fill");assert.ok((await pixel())[0]<100);
  await op("feather");await $('[data-adjust=feather]').fill("4");await op("applyFeather");
  await op("copyLayer");assert.equal(await count(),3);assert.ok(await loc("clear").isDisabled());
  await op("auto");await page.mouse.click(...await pos(.4,.35));await wait(180);assert.ok(await loc("invert").isEnabled());await op("clear");
  await op("freehand");await page.mouse.move(...await pos(.32,.3));await page.mouse.down();
  for(const pt of [[.54,.27],[.62,.49],[.42,.56],[.32,.3]])await page.mouse.move(...await pos(...pt),{steps:4});await page.mouse.up();
  await wait(60);assert.ok(await loc("invert").isEnabled());await op("clear");await tap("brush");
  console.log("PASS rectangle, ellipse subtract, save/load, fill, feather, copy, automatic and freehand");
  const before=await raster();await tap("move");await op("uniform");await op("rotate");
  await op("interpolation");await click('[data-interp="nearest"]');
  await op("align");await click('[data-adjust="magnet"]');await op("align");
  await op("fit");await op("flipH");await op("flipV");await op("free");await op("distort");await op("warp");await op("reset");await op("cancel");
  assertSame(await raster(),before);
  await tap("move");await op("uniform");await op("rotate");await op("done");assert.ok(await raster()!==before);
  await undo();assertSame(await raster(),before);
  console.log("PASS transform modes, interpolation, snapping, fit, flips, reset, cancel, commit and undo");

  await start(1220,805,512,360);
  const switchOn=async k=>await $('[data-switch="'+k+'"]').getAttribute("aria-checked")==="true";
  const layers=()=>$("#ps-layer-list .ps-layer-item").count();
  const el=key=>$("#ps-draw-timeline [data-step="+key+"]"),ctl=async key=>{await el(key).click();await wait(100)};

  await tab("prefs");await item("light");assert.equal(await switchOn("light"),true);

  await item("rail");assert.ok(!await $("#ps-draw-rail").isVisible());
  await item("rail");await item("light");
  await tab("canvas");await item("guide");assert.equal(await switchOn("guide"),true);await item("guide");
  await item("reference");assert.ok(await $("#ps-draw-reference").isVisible());
  await click('#ps-draw-reference [data-step="close"]');
  await tab("video");await item("recording");await wait(220);
  await tab("add");await item("text");await $("[data-words]").fill("Test 文本");await item("newText");await wait(360);

  assert.equal(await layers(),3);
  await tab("canvas");await item("flipH");await wait(200);
  await tab("canvas");await item("animation");await wait(155);

  await ctl("new");await ctl("prev");await ctl("next");await ctl("onion");await ctl("play");await wait(315);await ctl("play");
  await ctl("exit");assert.ok(!await $("#ps-draw-timeline").isVisible());assert.equal(await layers(),4);
  await tab("canvas");await item("pages");await ctl("prev");assert.ok(!await el("play").isVisible());await ctl("exit");
  await tab("video");await item("recording");console.log("frames",await $("#ps-draw-menu [data-count]").textContent());await item("replay");
  await wait(250);assert.ok(await $("#ps-draw-replay").isVisible());await click('#ps-draw-replay [data-step=close]');
  await tab("video");const capture=page.waitForEvent("download");await item("gif");const movie=await capture;assert.ok(movie.suggestedFilename().endsWith("-timelapse.gif"));assert.equal((await readFile(await movie.path())).toString("ascii",0,6),"GIF89a");
  await tab("canvas");await item("resize");await $('[data-crop="w"]').fill("200");await item("crop");await wait(190);assert.equal(await $("#ps-display").evaluate(c=>c.width),200);await page.keyboard.press("Control+z");await wait(180);assert.equal(await $("#ps-display").evaluate(c=>c.width),512);console.log("PASS actions and assistance");

  await start(1024,768,1024,768);

  const touch=async (type,pts)=>{await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:pts.map(([x,y],i)=>({id:i,x,y,radiusX:4,radiusY:4,force:.6}))});await wait(50)};
  const pixels=async (x=.4,y=.42)=>$("#ps-display").evaluate((a,[x,y])=>[...a.getContext('2d').getImageData(x*a.width,y*a.height,1,1).data],[x,y]);
  const touched=async (x,y,z,w)=>{await touch("touchStart",[await pos(x,y)]);await touch("touchMove",[await pos(z,w)]);await touch("touchEnd",[]);await wait(180)};
  await tap("lasso");await op("rect");await touched(.26,.28,.58,.54);await op("fill");
  assert.ok((await pixels())[0]<50);
  await tap('move');await op("uniform");await touched(.38,.4,.58,.41);await op("done");
  assert.ok((await pixels())[0]>210);assert.ok((await pixels(.65,.43))[0]<50);
  console.log("PASS finger marquee and selected pixel transform");
  await tap("lasso");await op("clear");await op("rect");
  const wd=await $("#ps-display").boundingBox();
  await touch('touchStart',[await pos(.28,.4),await pos(.65,.5)]);await touch('touchMove',[await pos(.2,.4),await pos(.74,.5)]);await touch('touchEnd',[]);await wait(140);
  const next=await $("#ps-display").boundingBox();assert.ok(next.width>wd.width);assert.ok(await $('[data-op=clear]').isDisabled());
  assert.deepEqual(errors,[]);
});
