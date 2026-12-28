// Normal editor shortcuts should respect the current selection, target and locks.
import assert from "node:assert/strict";
import {workspace} from "./ps-workspace-page.mjs";
await workspace(async({go,page,$,click,ev,wait,drag})=>{
  await go(1450,949);
  const png=await ev(()=>{
    const c=document.createElement("canvas");c.width=160;c.height=100;
    const g=c.getContext("2d");
    g.fillStyle="#de1234";g.fillRect(20,40,8,20);
    g.fillStyle="#1234ef";g.fillRect(100,40,10,20);
    return c.toDataURL().split(",")[1];
  });
  const doc=async name=>{
    await $("#ps-file-open").setInputFiles({name:name+".png",mimeType:"image/png",buffer:Buffer.from(png,"base64")});
    await page.waitForFunction(()=>document.querySelector("#ps-display").width===160);
    await wait(270);
  };
  const key=async k=>{await page.keyboard.press(k);await wait(100)};
  const pixel=x=>ev(x=>[...document.querySelector("#ps-display").getContext("2d").getImageData(x,50,1,1).data],x);
  const count=()=>$("#ps-layer-list .ps-layer-item").count();
  const left=async()=>{
    await click('#ps-tools .ps-tool[data-tool="select"]');
    const b=await $("#ps-display").boundingBox();
    await drag(b.x+b.width*.0625,b.y+b.height*.25,b.x+b.width*.45,b.y+b.height*.85);
  };
  const red=[222,18,52,255],blue=[18,52,239,255],clear=[0,0,0,0];
  await doc("nudge");await left();await key("v");await key("ArrowRight");
  assert.deepEqual(await pixel(20),clear);assert.deepEqual(await pixel(28),red);
  assert.deepEqual(await pixel(100),blue,"the unselected block must stay put");
  await key("Shift+ArrowRight");assert.deepEqual(await pixel(31),red);assert.deepEqual(await pixel(100),blue);
  await key("Control+z");assert.deepEqual(await pixel(28),red);
  await key("Control+z");assert.deepEqual(await pixel(20),red);
  await key("Control+d");await click("#ps-lock-pos");await key("Shift+ArrowRight");
  assert.deepEqual(await pixel(20),red,"position lock must prevent keyboard moves");
  await left();await key("v");await key("ArrowRight");
  assert.deepEqual(await pixel(20),red,"a selection must not bypass an explicit position lock");
  await key("Control+d");
  await click("#ps-lock-pos");await key("ArrowRight");assert.deepEqual(await pixel(100),clear);
  await doc("selection");await key("Control+j");await left();
  await click("#ps-layer-list .main-thumb");await key("Backspace");
  assert.equal(await count(),2,"selection must take precedence over layer panel focus");
  await $("#ps-layer-list .ps-layer-eye").last().click();await wait(110);
  assert.deepEqual(await pixel(20),clear);assert.deepEqual(await pixel(100),blue);
  await key("Control+d");await click("#ps-layer-list .main-thumb");await key("Delete");assert.equal(await count(),1);
  await doc("mask");await click("#ps-layer-mask");await key("Control+a");await key("Control+Shift+j");
  assert.equal(await count(),1);await key("Control+x");assert.deepEqual(await pixel(20),clear);
  await key("Control+Backspace");assert.deepEqual(await pixel(20),red,"revealing the mask must recover the original artwork");
  await key("Control+v");assert.deepEqual(await pixel(100),[255,255,255,255],"cut copied the mask");
  await key("Control+z");await key("Delete");await key("Control+c");await key("Control+v");
  assert.deepEqual(await pixel(100),[0,0,0,255],"fully hidden mask pixels copy as black");
  console.log("PASS selection, position lock, layer deletion, mask cut/copy and undo");
});
