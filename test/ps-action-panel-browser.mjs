import assert from "node:assert/strict";
import {workspace} from "./ps-workspace-page.mjs";
await workspace(async({page,$,ev,go,wait,click,drag})=>{
  const panel=$(".ps-actions-panel"),picker=$(".ps-act-pick"),target=$(".ps-act-target");
  const act=id=>click('[data-action-cmd="'+id+'"]');
  const b=id=>$("#ps-batch-"+id);
  const key=async k=>{await page.keyboard.press(k);await wait(130)};
  const pixel=(x,y)=>$("#ps-display").evaluate((canvas,[x,y])=>[...canvas.getContext("2d").getImageData(x,y,1,1).data],[x,y]);
  const size=()=>$("#ps-display").evaluate(c=>[c.width,c.height]);
  const step=kind=>$('[data-action-step="'+kind+'"] input');
  const play=async()=>{await act("play");await page.waitForFunction(()=>!document.querySelector(".ps-act-play.is-playing"));await wait(130)};
  const source=[220,50,95,255];
  const openPhoto=async()=>{
    const png=await ev(c=>{
      const canvas=document.createElement("canvas");canvas.width=450;canvas.height=320;
      const ctx=canvas.getContext("2d");ctx.fillStyle="rgb("+c.slice(0,3).join(",")+")";ctx.fillRect(0,0,450,320);
      return canvas.toDataURL().split(",")[1];
    },source);
    await $("#ps-file-open").setInputFiles({name:"Actions.png",mimeType:"image/png",buffer:Buffer.from(png,"base64")});
    await page.waitForFunction(()=>document.querySelector("#ps-display").width===450);await wait(140);
  };
  await go(1530,960);await openPhoto();
  await click('[data-menu="window"]');
  await click('.ps-menu-drop[data-active-menu="window"] button[title="动作"]');
  await panel.waitFor();await wait(160);

  // Enabled steps are copied from the shared batch catalog. Muting a step
  // is temporary unless the edited action is explicitly saved.
  assert.equal(await target.inputValue(),"layer");
  await picker.selectOption({label:"高对比度黑白"});
  await $(".ps-act-step summary").first().click();
  assert.ok(await $(".ps-act-step dd").count()>=3);
  await step("tone").uncheck();assert.equal(await $(".ps-act-count").textContent(),"1 / 2");
  await act("edit");await b("dialog").waitFor();
  assert.ok(!await b("steps").locator('[data-kind=tone] [data-op=enable]').isChecked());
  await b("close").click();await act("reset");assert.ok(await step("tone").isChecked());
  await play();const gray=await pixel(75,65);assert.deepEqual(gray,[gray[0],gray[0],gray[0],255]);
  await key("Control+z");assert.deepEqual(await pixel(75,65),source);
  await key("Control+Shift+z");assert.deepEqual(await pixel(75,65),gray);
  await key("Control+z");

  await act("add");await b("dialog").waitFor();
  assert.equal(await b("steps").locator("[data-kind]").count(),0);
  await b("kind").selectOption("invert");await b("add").click();
  await b("name").fill("Custom");await b("save").click();await b("close").click();await wait(130);
  assert.equal(await picker.locator("option:checked").textContent(),"Custom");
  await play();assert.deepEqual(await pixel(75,65),[35,205,160,255]);
  await key("Control+z");await key("Alt+F9");assert.ok(!await panel.isVisible());
  await key("Alt+F9");await panel.waitFor();assert.equal(await step("invert").count(),1);

  // Channel isolation and selection must apply once when committing all steps.
  await click('#ps-tools .ps-tool[data-tool="select"]');
  const r=await $("#ps-display").boundingBox();
  await drag(r.x+r.width*.05,r.y+r.height*.07,r.x+r.width*.45,r.y+r.height*.6);
  await key("Control+3");await play();
  assert.deepEqual(await pixel(75,65),[35,50,95,255]);
  assert.deepEqual(await pixel(340,210),source);
  await key("Control+z");assert.deepEqual(await pixel(75,65),source);
  await key("Control+2");await key("Control+d");

  // Locking pixel edits forces a non-destructive composite copy.
  if(!await $("#ps-lock-pixels").isVisible())await key("F7");
  await key("Control+j");
  await click("#ps-lock-pixels");await wait(190);
  assert.equal(await target.inputValue(),"document");
  await play();assert.equal(await $(".ps-doc-tab").count(),2);
  assert.deepEqual(await pixel(75,65),[35,205,160,255]);
  await $(".ps-doc-tab").first().click();await wait(170);
  assert.deepEqual(await pixel(75,65),source);
  await click("#ps-lock-pixels");await wait(160);assert.equal(await target.inputValue(),"layer");
  await picker.selectOption({label:"方形缩略图"});
  assert.equal(await target.inputValue(),"document");
  await play();assert.deepEqual(await size(),[640,640]);
  assert.equal(await $(".ps-doc-tab").count(),3);
  await $(".ps-doc-tab").first().click();await wait(170);
  assert.deepEqual(await size(),[450,320]);assert.deepEqual(await pixel(75,65),source);
  await picker.selectOption({label:"Custom"});await target.selectOption("document");
  await play();assert.equal(await $(".ps-doc-tab").count(),4);assert.deepEqual(await size(),[450,320]);
  assert.deepEqual(await pixel(75,65),[35,205,160,255]);

  // The existing batch editor and player share custom actions, including deletions.
  await act("edit");await b("dialog").waitFor();assert.equal(await b("name").inputValue(),"Custom");
  page.once("dialog",d=>d.accept());await b("delete").click();await b("close").click();
  assert.equal(await picker.locator("option").filter({hasText:"Custom"}).count(),0);
  assert.ok(await $(".ps-act-play").isDisabled());
  console.log("PS Actions passed: step controls, editor, RGB/selection, undo/redo, locks, composite documents and geometry");
});
