import {workspace} from "./ps-workspace-page.mjs";
import assert from "node:assert/strict";
await workspace(async({page,$,ev,go,mk,click,wait,drag})=>{
  const key=k=>page.keyboard.press(k);
  const menu=async()=>{
    await click('[data-menu="window"]');
    await click('.ps-menu-drop[data-active-menu="window"] button[title="排列"]');
  };
  const command=name=>$('.ps-submenu-drop button[title="'+name+'"]');
  const arrange=async name=>{
    await menu();
    await (name==="new"?$('.ps-submenu-drop button[title$="新建窗口"]'):command(name)).first().click();await wait(145);
  };
  const windows=".ps-dv-window:not([hidden])",current=windows+".is-active",other=windows+":not(.is-active)";
  const state=()=>ev(()=>[...document.querySelectorAll(".ps-dv-window:not([hidden])")].map(v=>{
    const r=v.getBoundingClientRect();
    return {name:v.querySelector("b").textContent,doc:+v.dataset.viewDoc,id:+v.dataset.viewId,
      zoom:+v.dataset.zoom,angle:+v.dataset.angle,
      active:v.classList.contains("is-active"),float:v.classList.contains("is-floating"),x:r.x,y:r.y,w:r.width,h:r.height};
  }));
  await go(1530,990);await mk(800,500);
  const center=async s=>{
    const b=await $(s).first().boundingBox();assert.ok(b,s);
    return [b.x+b.width/2,b.y+b.height/2];
  };
  const pull=async(s,x,y)=>{const [a,b]=await center(s);await drag(a,b,a+x,b+y)};
  const ink=async s=>$(s).first().evaluate(c=>{
    const d=c.getContext("2d").getImageData(0,0,c.width,c.height).data;
    let count=0;for(let i=0;i<d.length;i+=4)if(d[i+3]&&d[i]<128)count++;
    return count;
  });
  const real="#ps-display",peer=other+" canvas";
  const mode=async n=>{
    await click("#ps-mode-btn");await $(".ps-menu-drop[data-active-menu=mode] [role=menuitemradio]").nth(n).click();
    await wait(210);
  };
  const active=async()=>(await state()).find(v=>v.active);
  const sameZoom=async()=>new Set((await state()).map(v=>v.zoom)).size===1;
  const pose=()=>ev(()=>{
    const s=document.getElementById("ps-stage-wrap"),r=document.getElementById("ps-canvas-area").getBoundingClientRect();
    const p=new DOMMatrix(getComputedStyle(s).transform).inverse().transformPoint({x:r.width/2,y:r.height/2});
    return [p.x/s.offsetWidth,p.y/s.offsetHeight];
  });
  const closeTo=(a,b)=>assert.ok(Math.abs(a-b)<.008,a+" ≈ "+b);
  const aligned=(p,q)=>{closeTo(p[0],q[0]);closeTo(p[1],q[1])};
  await menu();
  for(const name of ["全部垂直拼贴","双联水平","三联堆积","四联","六联","匹配位置"])assert.ok(await command(name).isDisabled(),name);
  await key("Escape");await arrange("new");
  let list=await state();
  assert.equal(list.length,2);assert.equal(list[0].doc,list[1].doc);assert.notEqual(list[0].id,list[1].id);
  assert.equal(await $(".ps-doc-tab").count(),2);
  assert.ok(list[0].name.endsWith(": 1")&&list[1].name.endsWith(": 2"));
  assert.equal(await ink(real),0);assert.equal(await ink(peer),0);
  // Paint in the actual canvas, then undo from the other camera.
  await key("b");await pull("#ps-canvas-area",70,30);
  const painted=await ink(real);assert.ok(painted>30);assert.ok(await ink(peer)>20);
  assert.ok((await $(".ps-doc-tab span").allTextContents()).every(t=>t.endsWith("*")));
  const peerId=list[0].id;
  await click(other+" .ps-dv-stage");assert.equal((await active()).id,peerId);
  assert.equal(await ink(real),painted);
  await key("Control+z");await wait(130);assert.equal(await ink(real),0);assert.equal(await ink(peer),0);
  await key("Control+Shift+z");await wait(130);assert.equal(await ink(real),painted);assert.ok(await ink(peer)>20);
  // Resize tiles and confirm local zoom, pan, rotation and matching.
  const before=await active();await pull(".ps-dv-divider",80,0);assert.ok((await active()).w>before.w+70);
  await arrange("双联垂直");
  await click(current+" .ps-dv-plus");assert.ok(!await sameZoom());
  await arrange("匹配缩放");assert.ok(await sameZoom());
  await key("h");await pull("#ps-canvas-area",-68,42);
  const moved=await pose();assert.ok(Math.abs(moved[0]-.5)>.04);
  await arrange("匹配位置");await click(other+" .ps-dv-stage");aligned(await pose(),moved);
  await click(current+" .ps-dv-rotate");assert.ok((await active()).angle>1.5);
  await arrange("匹配旋转");assert.ok((await state()).every(v=>v.angle>1.5));
  await click(current+" .ps-dv-plus");await arrange("全部匹配");assert.ok(await sameZoom());
  const camera=await pose();await click(other+" .ps-dv-title");aligned(await pose(),camera);
  await click(current+" .ps-dv-fit");
  await pull(current+" .ps-dv-head b",65,40);const floating=await active();assert.ok(floating.float);
  await pull(current+" .ps-dv-grip",-78,-55);
  assert.ok((await active()).w<floating.w-65);assert.ok((await active()).h<floating.h-35);
  const [x,y]=await center(current+" b"),[tx,ty]=await center("#ps-doc-tabs");
  await drag(x,y,tx,ty);assert.ok(!(await active()).float);
  await arrange("将所有内容合并到选项卡中");
  assert.equal((await state()).length,0);assert.equal(await $(".ps-doc-tab").count(),2);
  await pull("#ps-doc-tab b",270,190);assert.ok((await active()).float);assert.ok((await active()).y>200);
  // Closing a second view must not ask to discard this document or lose edits.
  await click(current+" .ps-dv-close");
  assert.equal(await $(".ps-doc-tab").count(),1);assert.equal(await ink(real),painted);
  assert.equal((await state()).length,0);
  await mk(690,410);await arrange("双联水平");
  list=await state();assert.equal(list.length,2);assert.notEqual(list[0].doc,list[1].doc);
  assert.equal(list[0].x,list[1].x);assert.equal(list[0].y+list[0].h,list[1].y);
  assert.equal(await ink(real),0);assert.ok(await ink(peer)>10);
  // Changing actual documents commits a live text edit only to its owner.
  await click(current+" .ps-dv-rotate");
  await key("t");await page.mouse.click(...await center("#ps-canvas-area"));
  const input=$(".ps-text-editor textarea");await input.waitFor();await input.focus();
  await page.keyboard.insertText("linked");await wait(120);
  const turn=await $(".ps-text-editor").evaluate(e=>new DOMMatrix(getComputedStyle(e).transform).b);
  closeTo(turn,1);
  await click(other+" .ps-dv-head b");await wait(160);
  assert.equal(await input.count(),0);assert.equal(await ink(real),painted);
  await click(other+" .ps-dv-head b");assert.ok(await ink(real)>0);
  assert.equal(await $(real).evaluate(c=>c.width),690);
  await key("b");await mode(1);
  assert.ok(await $("#ps-document-views").isHidden());await mode(0);
  assert.equal((await state()).length,2);
  await page.setViewportSize({width:742,height:830});await wait(280);
  assert.ok(await $("#ps-document-views").isHidden());
  await page.setViewportSize({width:1530,height:990});await wait(300);assert.equal((await state()).length,2);
  await mk(550,410);await arrange("三联堆积");list=await state();
  assert.equal(list.length,3);assert.equal(list[0].h,list[1].h+list[2].h);
  await arrange("三联水平");assert.equal(new Set((await state()).map(v=>v.x)).size,1);
  await arrange("三联垂直");assert.equal(new Set((await state()).map(v=>v.y)).size,1);
  await mk(490,380);await arrange("四联");assert.equal((await state()).length,4);
  await mk(420,330);await mk(375,305);await arrange("六联");
  list=await state();assert.equal(list.length,6);assert.equal(new Set(list.map(v=>v.x)).size,3);assert.equal(new Set(list.map(v=>v.y)).size,2);
  await arrange("全部水平拼贴");assert.equal(new Set((await state()).map(v=>v.y)).size,6);
  await arrange("全部垂直拼贴");assert.equal(new Set((await state()).map(v=>v.x)).size,6);
  await arrange("层叠");list=await state();
  assert.ok(list.every(v=>v.float));assert.equal(new Set(list.map(v=>v.y)).size,6);
  await arrange("平铺");assert.ok((await state()).every(v=>!v.float));
  await arrange("在窗口中浮动");assert.equal((await state()).filter(v=>v.float).length,1);
  await arrange("使所有内容在窗口中浮动");assert.ok((await state()).every(v=>v.float));
  await arrange("双联水平");assert.equal((await state()).length,2);
  // The active tab and editor must track the requested document when there are more tabs than tiles.
  await $(".ps-doc-tab b").nth(2).click();await wait(120);
  assert.equal(await $(real).evaluate(c=>c.width),550);assert.equal((await state()).length,2);
  assert.equal((await active()).id,Number(await $("#ps-doc-tab").getAttribute("data-view-id")));
  await arrange("将所有内容合并到选项卡中");assert.equal((await state()).length,0);
  assert.equal(await $(".ps-doc-tab").count(),6);
  console.log("Document views: tile layouts, linked history, camera matching, floating, resize and text switching passed.");
});
