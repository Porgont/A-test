import assert from "node:assert/strict";
import {workspace} from "./ps-workspace-page.mjs";

await workspace(async({go,page,$,click,ev,wait})=>{
  await go(1480,920);
  const open=async(width,height)=>{
    const png=await ev(([w,h])=>{
      const c=document.createElement("canvas");c.width=w;c.height=h;
      c.getContext("2d").fillRect(0,0,w,h);
      return c.toDataURL().split(",")[1];
    },[width,height]);
    await $("#ps-file-open").setInputFiles({name:"view-"+width+".png",mimeType:"image/png",buffer:Buffer.from(png,"base64")});
    await page.waitForFunction(w=>document.querySelector("#ps-display").width===w,width);
    await wait(140);
  };
  const zoom=async()=>parseFloat(await $("#ps-zoom-read").textContent());
  const prefs=async()=>{await page.keyboard.press("Control+k");await click('[data-pref-cat="general"]')};
  await open(32,24);assert.equal(await zoom(),31);
  await prefs();await $("#ps-pref-open-zoom").selectOption("fit");await click("#ps-pref-ok");
  await open(16384,8);
  const area=await $("#ps-canvas-area").boundingBox();
  assert.ok(await zoom()<8);
  assert.ok((await $("#ps-display").boundingBox()).width<=area.width);
  await prefs();await $("#ps-pref-open-zoom").selectOption("actual");
  await click('[data-pref-cat="tools"]');await $("#ps-pref-wheel-mode").selectOption("zoom");
  await $("#ps-pref-anim-zoom").check();await click("#ps-pref-ok");
  await open(1450,970);assert.equal(await zoom(),100);
  const wheel=async(dy,props={})=>{
    await $("#ps-canvas-area").dispatchEvent("wheel",{deltaY:dy,cancelable:true,bubbles:true,clientX:area.x+area.width/2,clientY:area.y+area.height/2,...props});
    await wait(70);
  };
  await wheel(-100);assert.equal(await zoom(),110);
  await wheel(100);assert.equal(await zoom(),100);
  await wheel(100,{shiftKey:true});assert.equal(await zoom(),100);
  await click("#ps-zoom-in");await wait(260);assert.equal(await zoom(),125);
  await prefs();await click('[data-pref-cat="tools"]');await $("#ps-pref-wheel-mode").selectOption("pan");
  await page.keyboard.press("Escape");await wheel(-100);assert.equal(await zoom(),138);
  await prefs();await click('[data-pref-cat="tools"]');await $("#ps-pref-wheel-mode").selectOption("pan");
  await click("#ps-pref-ok");
  const start=await $("#ps-display").boundingBox();
  await wheel(80);assert.equal(await zoom(),138);
  assert.equal((await $("#ps-display").boundingBox()).y,start.y-80);
  await wheel(100,{altKey:true});assert.equal(await zoom(),125);
  console.log("PASS 31%, fit below 8%, actual pixels, zoom animation, wheel pan/zoom, cancel, Alt and Shift");
});
