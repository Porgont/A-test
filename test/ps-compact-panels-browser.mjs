import {workspace} from "./ps-workspace-page.mjs";
import assert from "node:assert/strict";
import {resolve} from "node:path";
const shot=async(page,name)=>{
  if(process.env.PS_WORKSPACE_SHOTS)await page.screenshot({path:resolve(process.env.PS_WORKSPACE_SHOTS,name+".png")});
};
const names=["navigator","info","histogram","measurements","comps","notes","timeline","brushes","toolPresets","cloneSource",
  "shapes","styles","materials","actions","character","paragraph","charStyles","paraStyles","glyphs"];
await workspace(async({page,go,mk,$,wait,click})=>{
  await go(390,844);await click("#ps-home-new");
  await $("#ps-new-w").fill("640");await $("#ps-new-h").fill("400");await click("#ps-new-confirm");await wait(280);
  await click("#ps-side-tab");await wait(300);
  await click("[data-mobile-panel=extras]");
  const select=$(".ps-ws-mobile-extras>select");
  assert.equal(await select.locator("option").count(),names.length);
  for(const k of names){
    await select.selectOption(k);await wait(100);
    const current=$('[data-ws-pane="'+k+'"]');
    assert.ok(await current.isVisible(),k+" visible");
    const size=await current.evaluate(n=>[n.clientWidth,n.scrollWidth,n.clientHeight,n.getBoundingClientRect().right]);
    assert.ok(size[0]>200&&size[2]>110&&size[3]<=391,k+" positioned "+size);
    assert.ok(size[1]<=size[0]+2,k+" overflow "+size);
    assert.equal(await $('.ps-hscroll-cue[data-bar=ps-tools]:visible').count(),0);
    if(["timeline","materials","glyphs"].includes(k))await shot(page,"phone-"+k);
  }
  await click("[data-mobile-panel=layers]");assert.ok(await $("#ps-pane-layers").isVisible());
  assert.equal(await select.isVisible(),false);
  await click("#ps-side-mobile-close");await wait(310);
  const mobileItem=async(name,checked)=>{
    await click("#ps-mobile-menu-btn");await click('[data-menu="window"]');
    const b=$('.ps-menu-drop button[title="'+name+'"]');
    assert.equal(await b.getAttribute("aria-checked"),String(checked));
    await b.click();await wait(330);
    assert.equal(await $("#ps-side").evaluate(s=>s.classList.contains("is-open")),!checked);
  };
  for(const name of ["图层","颜色","调整","字符"]){
    await mobileItem(name,false);await mobileItem(name,true);
  }
  await click("#ps-mobile-menu-btn");await click('[data-menu="window"]');
  await click('.ps-menu-drop button[title="直方图"]');await wait(350);
  assert.equal(await select.inputValue(),"histogram");
  assert.ok(await $('[data-ws-pane="histogram"]').isVisible());
  await page.setViewportSize({width:1280,height:800});await wait(250);
  assert.equal(await select.isVisible(),false);
  assert.equal(await $(".ps-ws-window").count(),0);
  await click('[data-menu="window"]');await click('.ps-menu-drop button[title="直方图"]');
  await $(".ps-ws-window [data-ws-pane=histogram]").waitFor();
  await page.setViewportSize({width:390,height:844});await wait(200);
  if(!await $('[data-mobile-panel=extras]').isVisible())await click("#ps-side-tab");
  await click("[data-mobile-panel=extras]");await wait(180);
  assert.ok(await $("#ps-ws-histogram").isVisible());
  console.log("PASS 19 compact panes, Window menu route, desktop promotion and mobile restoration");
},{mobile:true});
await workspace(async({page,go,mk,$,wait,click})=>{
  await go(1720,1180);
  await $("#ps-file-open").setInputFiles(resolve("assets/vendor/ps-examples/redwall.jpg"));
  await $(".ps-layer-item").first().waitFor();await wait(500);
  const menu=async(name)=>{
    await click('[data-menu="window"]');await wait(160);
    if(name)await click('.ps-menu-drop button[title="'+name+'"]');
    await wait(170);
  };
  await menu("排列");
  assert.equal(await $(".ps-submenu-drop .m-layout svg").count(),14);
  const mergeTabs=$('.ps-submenu-drop button[title="将所有内容合并到选项卡中"]');
  assert.equal(await mergeTabs.getAttribute("aria-current"),"true");
  await shot(page,"arrange-menu");
  await mergeTabs.focus();await page.keyboard.press("ArrowLeft");
  assert.equal(await $(".ps-submenu-drop").isVisible(),false);
  assert.equal(await $('.ps-menu-drop button[title="排列"]:focus').getAttribute("aria-expanded"),"false");
  await page.keyboard.press("ArrowRight");assert.ok(await mergeTabs.evaluate(b=>document.activeElement===b));
  await page.keyboard.press("Escape");await wait(100);await menu("工作区");await shot(page,"workspace-menu");
  const sub=()=>$(".ps-submenu-drop [role=menuitemradio]");
  assert.deepEqual((await sub().allTextContents()).map(s=>s.replace(/✓|▸/g,"").trim()).slice(0,5),
    ["基本功能（默认）","图形和 Web","动感","绘画","摄影"]);
  await click('.ps-submenu-drop button[title="摄影"]');await wait(180);
  assert.ok(await $("#ps-adj-bri").isVisible());
  await menu("直方图");await wait(400);
  await menu("通道");await wait(150);
  await page.keyboard.press("Control+3");await wait(330);
  await shot(page,"channels-red");
  if(process.env.PS_WORKSPACE_SHOTS){
    for(const [code,color] of [["4","green"],["5","blue"]]){
      await page.keyboard.press("Control+"+code);await wait(330);await shot(page,"channels-"+color);
    }
  }
  await page.keyboard.press("Control+2");await wait(330);await shot(page,"channels-rgb");
  await page.keyboard.press("Alt+F9");await wait(280);assert.ok(await $("#ps-ws-actions").isVisible());
  await page.keyboard.press("Alt+F9");await wait(180);assert.equal(await $("#ps-ws-actions").isVisible(),false);
  for(const name of ["图形和 Web","动感","绘画","排版","基本功能（默认）"]){
    await menu("工作区");await click('.ps-submenu-drop button[title="'+name+'"]');await wait(120);
    assert.equal(await $(".ps-ws-window").count(),0);
  }
  await menu();await $(".ps-menu-drop").evaluate(b=>b.scrollTop=b.scrollHeight);await wait(80);
  assert.ok(await $(".ps-menu-drop").evaluate(b=>b.scrollTop>0));
  await page.keyboard.press("Escape");await menu();
  assert.equal(await $(".ps-menu-drop").evaluate(b=>b.scrollTop),0);
  await page.keyboard.press("Escape");
  const longName="试验 ".repeat(56)+"123456789.jpg";
  const {readFile}=await import("node:fs/promises");
  await $("#ps-file-open").setInputFiles({name:longName,mimeType:"image/jpeg",buffer:await readFile("assets/vendor/ps-examples/redwall.jpg")});
  await wait(640);await menu("排列");
  const popup=$(".ps-submenu-drop");
  assert.ok(await popup.evaluate(b=>b.scrollWidth<=b.clientWidth+1&&b.getBoundingClientRect().right<=innerWidth));
  assert.ok((await popup.locator('[title$="新建窗口"]').first().getAttribute("title")).includes("123456789.jpg"));
  console.log("PASS all workspaces, keyboard navigation, long titles, Alt+F9, channel switching and document menu");
});
