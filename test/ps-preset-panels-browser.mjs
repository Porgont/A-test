import {workspace} from "./ps-workspace-page.mjs";
import assert from "node:assert/strict";
await workspace(async({page,$,go,wait,mk,click})=>{
  const labels={brushes:"画笔",toolPresets:"工具预设",cloneSource:"仿制源",shapes:"形状",styles:"样式",materials:"材质"};
  let current="brushes";
  const root=k=>'[data-preset-panel="'+k+'"]';
  const menu=async k=>{
    await click('[data-menu="window"]');
    await click('.ps-menu-drop[data-active-menu="window"] button[title="'+labels[k]+'"]');
    await wait(90);
  };
  const show=async k=>{
    if(current!==k&&await $(root(current)).isVisible())await menu(current);
    if(!await $(root(k)).isVisible())await menu(k);
    current=k;await $(root(k)).waitFor();await wait(130);
  };
  const panel=s=>$(root(current)+" "+s);
  const act=id=>panel('[data-preset-action="'+id+'"]').click();
  const key=k=>page.keyboard.press(k),field=k=>panel('[data-preset-key="'+k+'"]');
  const set=async(k,v)=>{await field(k).fill(String(v));await field(k).press("Enter");await wait(110)};
  const count=()=>$("#ps-layer-list .ps-layer-item").count();
  const pixel=async(x,y)=>$("#ps-display").evaluate((c,{x,y})=>[...c.getContext("2d").getImageData(x,y,1,1).data],{x,y});
  const point=async(x,y)=>{
    const b=await $("#ps-display").boundingBox();
    return [b.x+x*b.width/800,b.y+y*b.height/540];
  };
  const stamp=async(x,y)=>{await page.mouse.click(...await point(x,y));await wait(130)};
  const preset=name=>panel('[data-palette-preset="'+name+'"]');
  const ink=[0,0,0,255],white=[255,255,255,255],berry=[213,37,75,255];
  await go(1540,985);await mk(800,540);await show("brushes");

  // The docked brush selector shares tips/settings with the F5 brush window.
  assert.ok(await panel("[data-preset-brush]").count()>10);
  await field("search").fill("硬边圆");
  const hard=panel('[data-preset-brush="hard-round"]');
  await hard.click();await set("size",26);
  assert.ok((await hard.boundingBox()).height>52);
  await stamp(400,270);assert.deepEqual(await pixel(400,270),ink);
  await key("F5");await $("#ps-brush-pop").waitFor();
  await key("Escape");await $("#ps-brush-pop").waitFor({state:"hidden"});
  await show("toolPresets");
  await field("name").fill("Review");await act("save");
  await preset("细铅笔").click();
  await field("currentOnly").check();
  assert.equal(await preset("Review").count(),0);
  await field("currentOnly").uncheck();await preset("Review").click();
  await show("brushes");assert.equal(await field("size").inputValue(),"26");

  // Clone slots are independent, document-local, and changes affect pixels.
  await show("cloneSource");await act("center");await set("angle",90);
  await panel('[data-source-slot="1"]').click();assert.ok(await field("x").isDisabled());
  await page.keyboard.down("Alt");await stamp(240,170);await page.keyboard.up("Alt");
  assert.ok(Math.abs(Number(await field("x").inputValue())-240)<2);
  assert.equal(await field("angle").inputValue(),"0");
  await panel('[data-source-slot="0"]').click();
  assert.equal(await field("angle").inputValue(),"90");
  await stamp(490,325);assert.deepEqual(await pixel(490,325),ink);
  await key("Control+z");await wait(120);assert.deepEqual(await pixel(490,325),white);
  await mk(800,540);assert.ok(await field("x").isDisabled());
  await $(".ps-doc-tab").first().click();await wait(180);
  assert.equal(await field("angle").inputValue(),"90");
  await act("reset");assert.equal(await field("angle").inputValue(),"0");

  // New geometry goes through the existing shape layer and effects pipelines.
  await show("shapes");const base=await count();
  await panel('[data-preset-shape="heart"]').click();
  await field("shapeMode").selectOption("vector");
  await set("width",180);await set("height",160);
  await act("create");await wait(180);assert.equal(await count(),base+1);
  assert.deepEqual(await pixel(430,270),ink);
  await show("styles");await preset("绛红").click();await wait(180);
  assert.deepEqual(await pixel(430,270),berry);
  await key("Control+z");await wait(140);assert.deepEqual(await pixel(430,270),ink);
  await key("Control+Shift+z");await wait(140);assert.deepEqual(await pixel(430,270),berry);
  await field("name").fill("Proof");await act("save");
  await act("clear");await wait(100);assert.deepEqual(await pixel(430,270),ink);
  await preset("Proof").click();await wait(160);assert.deepEqual(await pixel(430,270),berry);

  // Clipped texture is composited below the base's color overlay. Clear
  // the opaque style first so the texture is visible on the heart.
  await act("clear");await wait(120);
  await show("materials");await panel('[data-material-id="oak"]').click();
  await set("opacity",70);await set("angle",30);await field("clip").check();await act("apply");
  await wait(180);assert.equal(await count(),base+2);
  assert.notDeepEqual(await pixel(430,270),ink);assert.deepEqual(await pixel(20,20),white);
  await key("Control+z");await wait(150);assert.equal(await count(),base+1);
  assert.deepEqual(await pixel(430,270),ink);

  // Saved tool and style entries survive a page reload and can be managed.
  await go(1540,985);
  // A deliberately interrupted session may offer the generated test canvas.
  const discard=$("#ps-recover-dialog [data-rec=discard]");
  if(await discard.waitFor({timeout:2700}).then(()=>true,()=>false))await discard.click();
  await mk(800,540);
  for(const [id,name] of [["toolPresets","Review"],["styles","Proof"]]){
    await show(id);await preset(name).click();
    await field("name").fill(name+" 2");await act("rename");assert.equal(await preset(name+" 2").count(),1);
    await act("remove");assert.equal(await preset(name+" 2").count(),0);
  }
  console.log("PS preset panels: brushes, tool presets, clone sources, shapes, effects, materials and persistence passed");
});
