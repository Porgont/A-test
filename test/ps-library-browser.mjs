import assert from "node:assert/strict";
import {workspace} from "./ps-workspace-page.mjs";

await workspace(async({page,$,click,wait,go,mk})=>{
  await go(1366,768);await mk(660,440);
  const sample=()=>$("#ps-display").evaluate(c=>[...c.getContext("2d").getImageData(240,180,1,1).data]);
  const before=await sample(),hex=$("#ps-pick-hex");
  await hex.fill("#2b65d1");await hex.press("Enter");
  assert.equal(await $("#ps-fg-color").inputValue(),"#2b65d1");
  assert.notEqual(await $("#ps-bg-color").inputValue(),"#2b65d1");
  await click('[data-inspector-tab="library"]');
  const fill=$('[data-lib="bgfill"]');
  await fill.click();await wait(130);
  assert.deepEqual(await sample(),[43,101,209,255],"The library card uses the foreground color");
  await page.keyboard.press("Control+z");await wait(130);
  assert.deepEqual(await sample(),before,"Undo restores the document in one step");

  await click("#ps-lock-pixels");
  assert.equal(await $("#ps-lock-pixels").getAttribute("aria-pressed"),"true");
  if(await fill.isEnabled()){
    await fill.click();await wait(110);
    const message=await $("#ps-toast").innerText();
    assert.match(message,/锁|lock/i,"Show the lock warning instead of a success message");
    assert.doesNotMatch(message,/已用.+填充|填充成功|filled.+color/i);
  }
  assert.deepEqual(await sample(),before,"The locked layer stays unchanged");
  console.log("PASS Library foreground fill, undo and pixel lock warning");

  const layerState=()=>$("#ps-layer-list .ps-layer-item").evaluateAll(rows=>rows.map(row=>{
    const thumb=row.querySelector(".main-thumb canvas");
    return {
      id:row.dataset.id,name:row.querySelector(".ps-layer-name-row").innerText,
      flags:row.className,lock:row.querySelector(".ps-layer-lock")?.title??"",
      detail:row.innerText,rgba:[...thumb.getContext("2d").getImageData(thumb.width/2,thumb.height/2,1,1).data]
    };
  }));
  const original=await layerState(),background=original.at(-1);
  assert.match(background.flags,/is-background/);assert.ok(background.lock);
  await click('[data-lib="white"]');await wait(130);
  const inserted=await layerState(),bottom=inserted.at(-1);
  assert.equal(inserted.length,original.length+1);
  assert.deepEqual(inserted.slice(0,-1).map(l=>l.id),original.map(l=>l.id),"The original stack stays above the new layer");
  assert.ok(inserted.at(-2).lock,"The previous background retains its locks");
  assert.match(bottom.name,/白色背景|white background/i);
  assert.match(bottom.flags,/is-active/);
  assert.deepEqual(bottom.rgba,[255,255,255,255]);
  await page.keyboard.press("Control+z");await wait(130);
  assert.deepEqual(await layerState(),original,"Single undo restores the stack, locked background and active layer");
  assert.equal(await $("#ps-lock-pixels").getAttribute("aria-pressed"),"true");
  assert.deepEqual(await sample(),before);
  console.log("PASS Library white layer under a locked background and single-step undo");
});

await workspace(async({page,$,go,wait,ev})=>{
  await go(390,844);
  const png=await ev(()=>{
    const c=document.createElement("canvas");c.width=460;c.height=320;
    c.getContext("2d").fillRect(0,0,c.width,c.height);
    return c.toDataURL().split(",")[1];
  });
  await $("#ps-file-open").setInputFiles({name:"Library.png",mimeType:"image/png",buffer:Buffer.from(png,"base64")});
  await page.waitForFunction(()=>document.querySelector("#ps-display")?.width===460);
  await $("#ps-side-tab").tap();await wait(350);
  for(const [card,pane,control] of [
    ["swatch","swatches","#ps-swatch-search"],
    ["pattern","pattern","button"],
    ["grad","grad",".ps-preset-group-head"]
  ]){
    await $('[data-mobile-panel="props"]').tap();
    await $('[data-inspector-tab="library"]').tap();
    await $('[data-lib="'+card+'"]').tap();await wait(260);
    const drawer=$("#ps-side.is-open");
    assert.equal(await drawer.count(),1);
    assert.equal(await drawer.getAttribute("data-mobile-tab"),"color",card+" opens the color drawer");
    const chip=drawer.locator('[data-ws-pane="'+pane+'"]').locator(control).first();
    await chip.waitFor();
    // A translated off-screen drawer can still return true for isVisible().
    assert.ok(await chip.evaluate(n=>{
      const r=n.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
      return !!hit&&n.contains(hit);
    }),card+" has an unobstructed control");
  }
  assert.equal(await $('#ps-tools .ps-tool[data-tool="gradient"]').getAttribute("aria-pressed"),"true");
  console.log("PASS Mobile Library opens Swatches, Patterns and Gradients with working controls");
},{mobile:true});
