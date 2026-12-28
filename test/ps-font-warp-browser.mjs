// Deliver a real font after the editable warp is already open. The preview,
// cancel target and history should all render the current glyphs.
import {workspace} from "./ps-workspace-page.mjs";
import {fileURLToPath} from "node:url";
import assert from "node:assert/strict";
await workspace(async({page,$,go,mk,click,wait})=>{
  const input=$(".ps-text-editor textarea"),key=k=>page.keyboard.press(k);
  let release;
  const pending=new Promise(r=>release=r);
  await page.route(/\/assets\/ps-fonts\/HarmonyOS_Sans_SC_Regular\.ttf$/,async route=>{
    await pending;
    return route.fulfill({path:fileURLToPath(new URL("../assets/ps-fonts/HarmonyOS_Sans_SC_Regular.ttf",import.meta.url)),
      headers:{"access-control-allow-origin":"*"}});
  });
  const hash=(selector="#ps-display")=>$(selector).evaluate(c=>{
    // Avoid changing Chromium's raster backend by reading the live overlay
    // repeatedly. Keep comparing all pixels, including antialiased edges.
    const tmp=document.createElement("canvas");tmp.width=c.width;tmp.height=c.height;
    const ctx=tmp.getContext("2d",{willReadFrequently:true});ctx.drawImage(c,0,0);
    const d=ctx.getImageData(0,0,c.width,c.height).data;
    let h=0;for(let i=0;i<d.length;i+=4)h=Math.imul(h^((255-d[i])*d[i+3]),16777619);
    return h;
  });
  const warp=async()=>{
    await click("#ps-text-warp-btn");await click("#ps-warp-style");await click('[data-warp-style="wave"]');
    await $("#ps-warp-bend").fill("61");await $("#ps-warp-bend").blur();await wait(160);
  };
  const apply=async()=>{await click("#ps-xf-ok");await wait(90);return hash()};
  await go(1600,950);await mk(1300,740);
  await click(".ps-tool[data-tool=text]");
  const b=await $("#ps-display").boundingBox();
  await page.mouse.click(b.x+b.width*.07,b.y+b.height*.45);
  await input.waitFor();await wait(220);await input.focus();await page.keyboard.insertText("孝陵高校明城");
  assert.equal(await input.inputValue(),"孝陵高校明城");await input.press("Control+a");
  await $("#ps-tf-size").fill("171");await key("Enter");await wait(120);
  const old=await hash();assert.notEqual(old,0);
  await warp();const fallback=await hash();assert.notEqual(old,fallback);
  release();
  await page.waitForFunction(()=>[...document.fonts].some(f=>f.family.includes("HarmonyOS")&&f.status==="loaded"));
  await wait(150);
  assert.equal(+await $("#ps-warp-bend").inputValue(),61);
  const refreshed=await hash();assert.notEqual(refreshed,fallback);
  // Undo inside the live mesh must restore the bend without reverting to the fallback font bounds.
  const grid=await hash("#ps-overlay");
  await key("Control+z");await wait(120);assert.notEqual(await hash(),refreshed);
  await key("Control+y");await wait(120);
  assert.equal(await hash(),refreshed,"redo should use the loaded font");
  assert.equal(await hash("#ps-overlay"),grid,"redo should use the loaded font frame");
  await click("#ps-xf-cancel");await wait(100);
  const clean=await hash();assert.notEqual(clean,old);assert.notEqual(clean,refreshed);
  await warp();assert.equal(await hash(),refreshed);
  const warped=await apply();assert.notEqual(warped,clean);
  await key("Control+z");await wait(120);assert.equal(await hash(),clean,"undo should preserve the loaded glyph pixels and baseline");
  await key("Control+y");await wait(120);assert.equal(await hash(),warped);
  console.log("PASS delayed font during a live warp, cancel, reapply, undo and redo with the downloaded face");
});
