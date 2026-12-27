import assert from "node:assert/strict";
import {workspace} from "./ps-workspace-page.mjs";

await workspace(async({page,$,wait,click,go,mk})=>{
  const key=async k=>{await page.keyboard.press(k);await wait(70)};
  const row=id=>'.ps-ks-item[data-command="'+id+'"]';
  const open=async()=>{
    await key("Control+Alt+Shift+k");
    await $("#ps-shortcuts-dialog").waitFor();
  };
  const done=async()=>{await click("#ps-ks-apply");await wait(90)};
  const bind=async(id,k,conflict=false)=>{
    await click(row(id)+" .ps-ks-edit");await key(k);
    assert.equal(await $("#ps-ks-assign").isEnabled(),true);
    assert.equal(await $("#ps-ks-message.is-warning").count(),conflict?1:0,"Shortcut conflict for "+id);
    await click("#ps-ks-assign");
  };
  const tool=()=>$('[aria-pressed="true"].ps-tool').evaluateAll(items=>items.map(b=>b.dataset.tool));
  const count=()=>$("#ps-layer-list .ps-layer-item").count();
  const top=k=>click('#ps-menubar [data-menu="'+k+'"]');
  const menu=(text,sub=false)=>$(sub?".ps-submenu-drop":".ps-menu-drop").locator(".ps-menu-item").filter({has:page.getByText(text,{exact:true})});

  await go(1450,920);await mk();
  await top("edit");await menu("键盘快捷键和菜单…").click();
  await $("#ps-ks-search").fill("Ctrl+Shift+N");
  assert.equal(await $(row("layer/新建图层")).count(),1);
  await $("#ps-ks-search").fill("画笔");
  await click(row("tool/brush")+" .ps-ks-edit");await key("e");
  assert.match(await $("#ps-ks-message").textContent(),/橡皮擦/);
  await click("#ps-ks-assign");await click("#ps-ks-cancel");await wait(110);
  await key("e");assert.deepEqual(await tool(),["eraser"],"Cancel discards conflict reassignment");

  await open();
  await bind("tool/brush","e",true);
  await bind("layer/新建图层","Control+Shift+k");
  await bind("select/修改/扩展…","q");
  await bind("channels/1","Shift+f");
  await click(row("tool/zoom")+" .ps-ks-clear");
  await click("#ps-ks-menus");
  assert.ok(await $(row("edit/键盘快捷键和菜单…")+" .ps-ks-eye").isDisabled());
  assert.ok(await $(row("window/工作区")+" .ps-ks-eye").isDisabled());
  await click(row("layer/新建图层组")+" .ps-ks-eye");
  await $(row("layer/新建图层")+" .ps-ks-tint").selectOption("5");
  await done();

  await key("v");await key("b");await key("z");
  assert.deepEqual(await tool(),["move"],"Removed defaults no longer activate tools");
  await key("e");assert.deepEqual(await tool(),["brush"]);
  assert.equal(await $('#ps-tools [data-group-main="brush"] kbd').textContent(),"E");
  await top("layer");
  assert.equal(await menu("新建图层组").count(),0);
  assert.equal(await menu("新建图层").getAttribute("data-menu-tint"),"5");
  assert.equal(await menu("新建图层").locator(".m-kbd").textContent(),"Ctrl+Shift+K");
  await key("Escape");
  const n=await count();
  await key("Control+Shift+n");assert.equal(await count(),n);
  await key("Control+Shift+k");assert.equal(await count(),n+1);
  await key("Control+z");assert.equal(await count(),n);
  const field=$("#ps-layer-search");
  await field.fill("x");await key("e");await key("Control+Shift+k");
  assert.equal(await field.inputValue(),"xe","Typing is independent from custom shortcuts");
  await field.fill("");await field.blur();
  assert.equal(await count(),n);
  let prompts=0;
  page.on("dialog",d=>{prompts++;d.dismiss()});
  await key("q");assert.equal(prompts,0,"A disabled parent blocks its child shortcut");
  await key("Control+a");await key("q");assert.equal(prompts,1);
  await key("Control+d");
  await key("Shift+f");
  assert.equal(await $(".ps-channel-row.is-active").getAttribute("data-channel"),"r");
  assert.equal(await $(".ps-channel-row.is-active kbd").textContent(),"Shift+F");
  await key("Control+2");await key("Control+3");
  assert.equal(await $(".ps-channel-row.is-active").getAttribute("data-channel"),"rgb");
  console.log("PASS keyboard, conflicts, modified menu hints, channel mapping, command availability and text input");

  // Capture shortcuts and menu state together. An ordinary layout must not
  // implicitly replace a user's shortcuts when switching workspaces.
  const ws=async name=>{
    await top("window");await menu("工作区").click();
    await menu(name,true).click();await wait(150);
  };
  await ws("新建工作区…");
  await $(".ps-ws-dialog input[type=text]").fill("Keys & panels");
  await $(".ps-ws-dialog input[type=checkbox]").check();
  await click(".ps-ws-dialog [type=submit]");await wait(100);
  await go(1450,920);await mk();
  await key("v");await key("e");assert.deepEqual(await tool(),["brush"]);
  await top("layer");assert.equal(await menu("新建图层组").count(),0);
  await menu("管理隐藏菜单项…").click();await $("#ps-shortcuts-dialog").waitFor();
  await click(row("layer/新建图层组")+" .ps-ks-eye");await done();
  await top("layer");assert.equal(await menu("新建图层组").count(),1);await key("Escape");
  await top("window");await menu("工作区").click();
  await menu("键盘快捷键和菜单…",true).click();await $("#ps-shortcuts-dialog").waitFor();
  await click(row("tool/eraser")+" .ps-ks-revert");
  assert.equal(await $("#ps-ks-message.is-warning").count(),1);
  await click("#ps-ks-assign");
  await click(row("tool/brush")+" .ps-ks-revert");
  await done();
  await key("b");assert.deepEqual(await tool(),["brush"]);
  await key("e");assert.deepEqual(await tool(),["eraser"]);
  await open();await click("#ps-ks-reset");await click("#ps-ks-menus");await click("#ps-ks-reset");await done();
  await key("z");assert.deepEqual(await tool(),["zoom"]);
  const restored=await count();await key("Control+Shift+n");assert.equal(await count(),restored+1);
  await top("layer");assert.equal(await menu("新建图层").getAttribute("data-menu-tint"),null);await key("Escape");
  console.log("PASS reload persistence, workspace entry, restore hidden items, single-key and tab resets");

  await ws("绘画");await key("e");assert.deepEqual(await tool(),["eraser"]);
  await ws("Keys & panels");await key("v");await key("e");assert.deepEqual(await tool(),["brush"]);
  await top("layer");assert.equal(await menu("新建图层组").count(),0);
  assert.equal(await menu("新建图层").getAttribute("data-menu-tint"),"5");await key("Escape");
  await open();await click("#ps-ks-reset");await click("#ps-ks-menus");await click("#ps-ks-reset");await done();
  await ws("保存当前布局");await ws("复位「Keys & panels」");
  await key("e");assert.deepEqual(await tool(),["eraser"]);
  console.log("PASS named workspaces restore and resave keys, visibility, menu tint after reload");
  await page.setViewportSize({width:375,height:720});await wait(120);
  await open();await $("#ps-ks-group").selectOption("tools");
  await click(row("tool/patch")+" .ps-ks-edit");
  await click("#ps-ks-Ctrl");await click("#ps-ks-Shift");
  await $("#ps-ks-base").selectOption("K");
  assert.equal(await $("#ps-ks-record").textContent(),"Ctrl+Shift+K");
  assert.ok(await $("#ps-shortcuts-dialog").evaluate(d=>d.scrollWidth<=d.clientWidth+1&&d.scrollHeight<=d.clientHeight+1));
  await click("#ps-ks-assign");await done();await key("Control+Shift+k");assert.deepEqual(await tool(),["patch"]);
  console.log("PASS touch-only assignment controls and phone-sized layout");
});
