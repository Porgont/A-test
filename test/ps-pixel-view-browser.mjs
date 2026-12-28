// Use single-pixel stripes so any interpolation adds a color absent from the document.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {workspace} from "./ps-workspace-page.mjs";

await workspace(async({page,$,ev,go,wait,click})=>{
  await page.addInitScript(()=>{
    localStorage.setItem("conium.ps.modes-tour.v1","1");
    localStorage.setItem("pugua.ps.autosave.enabled","0");
  });
  await go(1720,1024);
  if(process.env.PS_TEST_WEBKIT!=="1"){
    const session=await page.context().newCDPSession(page);
    await session.send("Emulation.setDeviceMetricsOverride",{width:1720,height:1024,deviceScaleFactor:1.25,mobile:false});
  }
  const png=await ev(()=>{
    const c=document.createElement("canvas");c.width=2160;c.height=96;
    const ctx=c.getContext("2d");
    for(let x=0;x<c.width;x++){ctx.fillStyle=x%2?"white":"black";ctx.fillRect(x,0,1,c.height)}
    return c.toDataURL().split(",")[1];
  });
  await $("#ps-file-open").setInputFiles({name:"stripes.png",mimeType:"image/png",buffer:Buffer.from(png,"base64")});
  await page.waitForFunction(()=>document.querySelector("#ps-display").width===2160);
  const key=async k=>{await page.keyboard.press(k);await wait(125)};
  const zoom=async percent=>{
    page.once("dialog",d=>d.accept(String(percent)));
    await $("#ps-zoom-read").evaluate(b=>b.click());await wait(100);
    assert.equal(await $("#ps-zoom-read").textContent(),percent+"%");
  };
  const row=(sel="#ps-view")=>$(sel).evaluate(c=>{
    const ctx=c.getContext("2d"),n=Math.min(c.width,340);
    const px=ctx.getImageData((c.width-n)>>1,(c.height>>1)+3,n,1).data;
    return [...new Set([...px].filter((_,i)=>i%4===0))].sort((a,b)=>a-b);
  });
  const crisp=async sel=>assert.deepEqual(await row(sel),[0,255]);
  const countBlack=()=>$("#ps-display").evaluate(c=>{
    const data=c.getContext("2d").getImageData(0,0,c.width,c.height).data;
    let count=0;for(let i=0;i<data.length;i+=4)if(data[i]===0)count++;return count;
  });
  const original=await countBlack();
  await zoom(50);assert.ok(await $("#ps-view").evaluate(c=>c.getContext("2d").imageSmoothingEnabled));
  await zoom(6400);
  assert.ok((await row()).length>2,"grid is visible above the pixels");
  await click("#ps-grid-btn");await crisp();
  for(const z of [100,200,800,1600,6400]){await zoom(z);await crisp()}
  await key("Control+3");await crisp();
  const renderer=await $("#ps-app").getAttribute("data-channel-renderer");
  if(process.env.PS_REQUIRE_GPU==="1")assert.equal(renderer,"webgl2");
  if(process.env.PS_NO_WEBGL==="1")assert.equal(renderer,"canvas2d");
  const pref=async mode=>{
    await key("Control+k");await click('[data-pref-cat="general"]');
    await $("#ps-pref-zoom-preview").selectOption(mode);await wait(100);
  };
  await pref("smooth");assert.ok((await row()).length>2);
  await key("Escape");await crisp();
  await pref("smooth");await click("#ps-pref-ok");
  await key("Control+2");assert.ok((await row()).length>2);
  await pref("pixel");await click("#ps-pref-ok");await crisp();
  assert.equal(await countBlack(),original);
  // A preview preference must not silently change the resampling of an export.
  await click("#ps-export-btn");await $("#ps-export-as-dialog").waitFor();
  assert.equal(await $("#ps-expas-interp").inputValue(),"smooth");
  await $("#ps-expas-scales select").first().selectOption("2");
  await $("#ps-expas-zoom").selectOption("1");await wait(110);
  const mixed=await row("#ps-expas-cv-a");
  assert.ok(mixed.some(value=>value>0&&value<255),"smooth 2x should mix stripe colors: "+mixed);
  await $("#ps-expas-interp").selectOption("nearest");await crisp("#ps-expas-cv-a");
  const pending=page.waitForEvent("download");await click("#ps-expas-go");
  const file=await pending,bytes=await readFile(await file.path());
  assert.deepEqual(await ev(async data=>{
    const bitmap=await createImageBitmap(await (await fetch("data:image/png;base64,"+data)).blob());
    const c=document.createElement("canvas");c.width=bitmap.width;c.height=1;
    const g=c.getContext("2d");g.drawImage(bitmap,0,0);
    const d=new Uint32Array(g.getImageData(0,0,c.width,1).data.buffer);
    return [bitmap.width,bitmap.height,d.every((px,i)=>px===(i%4<2?0xff000000:0xffffffff))];
  },bytes.toString("base64")),[4320,192,true]);
  await $("#ps-export-as-dialog").waitFor({state:"hidden"});
  assert.equal(await countBlack(),original);
  console.log("PASS 2x pixel art PNG, exact color blocks and unchanged source");
  await key("Control+Shift+n");
  await $('[data-group-main="brush"]').click({button:"right"});
  await click('[data-subtool="pencil"]');
  const box=await $("#ps-display").boundingBox();
  await page.mouse.click(box.x+box.width/2-32,box.y+box.height/2+32);await wait(160);
  assert.equal(await countBlack(),original+1,"one pencil dot changes exactly one document pixel");
  await crisp();await key("Control+z");assert.equal(await countBlack(),original);
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
  await page.keyboard.down("Space");await page.mouse.down();
  await page.mouse.move(box.x+box.width/2+123,box.y+box.height/2-93,{steps:4});
  await page.mouse.up();await page.keyboard.up("Space");await wait(130);await crisp();
  await click('[data-menu="window"]');
  await click('.ps-menu-drop[data-active-menu="window"] button[title="排列"]');
  await click('.ps-submenu-drop button[title$="新建窗口"]');await wait(180);
  const linked=".ps-dv-window:not([hidden]):not(.is-active) .ps-dv-image";
  await crisp(linked);await key("Control+3");await crisp();await crisp(linked);
  await key("Control+2");await click("#ps-mode-btn");
  await $('.ps-menu-drop[data-active-menu="mode"] [role=menuitemradio]').nth(1).click();await wait(250);
  await zoom(1600);await crisp();
  assert.equal(await countBlack(),original);
  console.log("PASS pixel zoom, grid, linked views, pencil, pan, preferences, drawing and channels",renderer);
});
