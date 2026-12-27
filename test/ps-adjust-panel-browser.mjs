import {workspace} from "./ps-workspace-page.mjs";
import assert from "node:assert/strict";

for(const fallback of [false,true])await workspace(async({page,go,mk,click,ev,wait,$,drag})=>{
  if(fallback)await page.addInitScript(()=>{
    Object.defineProperty(CanvasRenderingContext2D.prototype,"filter",{get:()=>"none",set:()=>{},configurable:true});
  });
  await go(1420,930);
  const png=await ev(()=>{
    const c=document.createElement("canvas");c.width=432;c.height=240;
    const ctx=c.getContext("2d");ctx.fillStyle="rgb(152,80,44)";ctx.fillRect(0,0,432,240);
    ctx.fillStyle="#ffffff";ctx.fillRect(250,0,182,240);
    return c.toDataURL().split(",")[1];
  });
  await $("#ps-file-open").setInputFiles({name:"adjust.png",mimeType:"image/png",buffer:Buffer.from(png,"base64")});
  await page.waitForFunction(()=>document.querySelector("#ps-display").width===432);await wait(220);
  const k=async key=>{await page.keyboard.press(key);await wait(100)};
  const pixel=(x=120)=>ev(x=>[...document.querySelector("#ps-display").getContext("2d").getImageData(x,120,1,1).data],x);
  const original=await pixel(),white=await pixel(255);
  const change=async(id,value)=>{
    await $("#ps-adj-"+id).evaluate((s,v)=>{s.value=v;s.dispatchEvent(new Event("input",{bubbles:true}))},value);
    await wait(100);
  };
  const open=async tab=>{await click('[data-menu="window"]');await click('.ps-menu-drop button[title="'+tab+'"]');await wait(200)};
  await open("调整");
  assert.ok(await $("#ps-adj-bri").isVisible(),"nested controls must be displayed");
  for(const [id,value] of [["bri",35],["con",45],["sat",-85],["hue",110],["temp",42],["blur",12]]){
    const x=id==="blur"?255:120;
    await change(id,value);assert.notDeepEqual(await pixel(x),x===255?white:original,id);
    await click("#ps-adj-reset");assert.deepEqual(await pixel(x),x===255?white:original,id+" reset");
  }
  const direct=$("#ps-adj-bri-val");
  await direct.click();await k("Control+a");await direct.pressSequentially("-50",{delay:30});await wait(100);
  assert.equal(await $("#ps-adj-bri").inputValue(),"-50");
  assert.ok(Math.abs((await pixel())[0]-76)<=1);
  await k("Enter");assert.equal(await direct.inputValue(),"0");
  await direct.blur();await k("Control+z");assert.deepEqual(await pixel(),original);
  await direct.fill("134");await direct.blur();assert.equal(await direct.inputValue(),"100");
  await click("#ps-adj-reset");assert.deepEqual(await pixel(),original);
  await change("bri",50);await change("hue",60);await k("Escape");assert.deepEqual(await pixel(),original);
  await k("Control+3");
  await change("bri",25);await change("bri",50);await change("bri",-50);
  const red=await pixel();
  assert.ok(Math.abs(red[0]-76)<=1);assert.deepEqual(red.slice(1),original.slice(1));
  await click("#ps-adj-apply");await wait(150);await k("Control+2");assert.deepEqual(await pixel(),red);
  await k("Control+z");assert.deepEqual(await pixel(),original);
  await k("Control+y");assert.deepEqual(await pixel(),red);
  await k("Control+z");assert.deepEqual(await pixel(),original);
  const tab=await $("[data-ws-tab=adjust]").boundingBox();
  await drag(tab.x+16,tab.y+10,650,270);await wait(220);
  assert.ok(await $(".ps-ws-window #ps-adj-bri").isVisible(),"undocked adjustment panel");
  await change("sat",-100);
  const mono=await pixel();assert.ok(Math.max(...mono.slice(0,3))-Math.min(...mono.slice(0,3))<=1);
  await click("#ps-new-btn");await $("#ps-new-w").fill("260");await $("#ps-new-h").fill("210");
  await click("#ps-new-confirm");await wait(180);await click("#ps-adj-reset");
  assert.notDeepEqual(await pixel(),original);
  await $("#ps-doc-tabs [data-doc-id]").first().click();await wait(200);assert.deepEqual(await pixel(),mono);
  await k("Control+z");assert.deepEqual(await pixel(),original);
  await page.setViewportSize({width:390,height:844});await wait(240);
  await click("#ps-mobile-menu-btn");await open("调整");
  assert.ok(await $("#ps-adj-hue").isVisible());
  await change("hue",78);assert.notDeepEqual(await pixel(),original);
  await click("#ps-adj-reset");assert.deepEqual(await pixel(),original);
  console.log("PASS adjustments: six controls, reset, one history step, channel, floating, documents, mobile. Forced fallback:",fallback);
});
