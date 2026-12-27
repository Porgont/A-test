import {workspace} from "./ps-workspace-page.mjs";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
await workspace(async({page,$,ev,wait,click,go,mk,drag})=>{
  const key=k=>page.keyboard.press(k);
  await go(1500,1000);await mk(800,500);
  const rect=await $("#ps-display").boundingBox(),x=u=>rect.x+rect.width*u/800,y=v=>rect.y+rect.height*v/500;
  const tap=(u,v)=>page.mouse.click(x(u),y(v)),pull=(u,v,U,V)=>drag(x(u),y(v),x(U),y(V));
  const group=g=>'[data-tool-group="'+g+'"]';
  const choose=async(k,g="pen")=>{
    await $(group(g)+" [data-group-main]").click({button:"right"});
    await click(group(g)+' [data-subtool="'+k+'"]');await wait(50);
  };
  const active=()=>$(".ps-tool[aria-pressed=true]").evaluateAll(es=>es.map(e=>e.dataset.tool));
  const status=()=>$("#ps-path-status").textContent();
  const expectMode=async k=>{
    assert.deepEqual(await active(),[k]);
    assert.equal(await $("#ps-opts .ps-opt-tag").textContent(),await $('[data-subtool="'+k+'"] span').textContent());
  };
  const count=async n=>assert.match(await status(),new RegExp("· "+n+" 个锚点"));
  const project=async()=>{
    await click("#ps-export-btn");await click("#ps-expas-proj-btn");
    await $("#ps-export-fmt").selectOption("project");await click("#ps-export-confirm");
    const pending=page.waitForEvent("download");await click("#ps-preflight-dialog [data-pf-go]");
    return JSON.parse(await readFile(await (await pending).path(),"utf8"));
  };
  const near=(a,b,tol=1.4)=>assert.ok(Math.abs(a-b)<tol,a+" expected "+b);
  for(const [g,choices] of [["pen",["钢笔工具","自由钢笔工具","弯度钢笔工具","添加锚点工具","删除锚点工具","转换点工具"]],["path",["路径选择工具","直接选择工具"]]]){
    await click(group(g)+" .ps-tool-caret");await wait(160);
    const menu=$(group(g)+" [data-tool-flyout]");
    assert.ok(await menu.isVisible());
    assert.deepEqual(await menu.locator("button span").allTextContents(),choices);
    assert.equal(await menu.locator("button svg").count(),choices.length);
    assert.equal(await menu.locator("button[aria-pressed=true]").count(),1);
    await page.mouse.move(520,330);await wait(300);
  }
  await key("p");await expectMode("pen");await key("Shift+p");await expectMode("freePen");
  await key("Shift+p");await expectMode("curvePen");await key("Shift+p");await expectMode("pen");
  await pull(125,160,175,100);await tap(400,160);await tap(400,380);await tap(125,380);await tap(125,160);
  await count(4);assert.match(await status(),/已闭合/);
  await choose("addAnchor");await tap(281.25,137.5);await count(5);
  const split=(await project()).pathState.work.points;
  near(split[0].ox,150);near(split[0].oy,130);near(split[1].x,281.25);near(split[1].y,137.5);
  near(split[1].ix,218.75);near(split[1].ox,343.75);
  await choose("deleteAnchor");await tap(281.25,137.5);await count(4);
  await key("Control+z");await count(5);await key("Control+y");await count(4);
  await choose("convertPoint");await pull(400,160,435,135);
  await key("a");await expectMode("pathSelect");await pull(250,240,287,252);
  await key("Shift+a");await expectMode("directSelect");await pull(437,392,462,410);
  await key("Shift+ArrowRight");
  await click("#ps-pen-save");
  const project1=await project(),saved=project1.pathState.saved[0],pts=saved.points;
  assert.ok(saved.closed);near(pts[0].x,162);near(pts[0].y,172);
  near(pts[1].x,437);near(pts[1].ix,402);near(pts[1].ox,472);
  near(pts[2].x,472);near(pts[2].y,410);near(pts[3].x,162);near(pts[3].y,392);
  const ink=()=>$("#ps-display").evaluate(c=>{
    const d=c.getContext("2d").getImageData(0,0,c.width,c.height).data;
    let n=0;for(let i=0;i<d.length;i+=4)if(d[i+3]&&d[i]<120)n++;return n;
  });
  assert.equal(await ink(),0,"paths are editable independently of pixels");
  await click("#ps-pen-stroke");assert.ok(await ink()>1000);
  await key("Control+z");assert.equal(await ink(),0);
  await click("#ps-pen-fill");assert.ok(await ink()>20000);
  await key("Control+z");assert.equal(await ink(),0);
  await key("p");await key("Shift+p");await expectMode("freePen");
  await pull(130,190,220,250);await count(2);
  await key("Shift+p");await expectMode("curvePen");
  await tap(100,220);await tap(300,300);await tap(500,240);await key("Enter");await count(3);
  const second=await project();
  const curve=second.pathState.work.points[1];
  assert.ok(curve.ix<curve.x&&curve.ox>curve.x);assert.deepEqual(second.pathState.saved[0],saved);
  await $("#ps-file-open").setInputFiles({name:"paths.pugua-ps.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(second))});
  await wait(460);await click('[data-ws-tab="paths"]');await wait(100);
  await click('[data-path-index="0"]');await count(4);
  await click("#ps-path-del");assert.equal(await $('[data-path-index="0"]').count(),0);
  await key("Control+z");await count(4);
  await click('[data-path-index="-1"]');await count(3);
  console.log("PASS pen and path flyouts, cubic splitting, anchor editing, selection, history, path pixels and editable project");
  for(const lang of ["zh","en"]){
    if(lang==="en"){await click("#ps-lang-toggle");await wait(200)}
    for(const [g,options] of [["pen",["pen","freePen","curvePen","addAnchor","deleteAnchor","convertPoint"]],["path",["pathSelect","directSelect"]]]){
      for(const k of options){
        await choose(k,g);await expectMode(k);
        const label=await $("#ps-opts .ps-opt-tag").textContent();
        assert.match(label,lang==="zh"?/工具$/:/ Tool$/);
      }
    }
  }
  console.log("PASS Chinese and English path names in the options bar and both flyouts");
});

if(process.env.PS_TEST_WEBKIT!=="1"){
await workspace(async({page,$,ev,go,wait,click,mk})=>{
  const tap=s=>$(s).first().tap(),key=k=>page.keyboard.press(k);
  const client=await page.context().newCDPSession(page);
  const send=(type,points)=>client.send("Input.dispatchTouchEvent",{type,touchPoints:points.map(([x,y],i)=>({x,y,id:i+1,force:.6,radiusX:3,radiusY:3}))});
  const press=(x,y)=>send("touchStart",[[x,y]]);
  const drag=async(x,y,X,Y,n=7)=>{for(let i=1;i<=n;i++)await send("touchMove",[[x+(X-x)*i/n,y+(Y-y)*i/n]]);};
  const release=async(cancel=false)=>{await send(cancel?"touchCancel":"touchEnd",[]);await wait(110)};
  const group=g=>'[data-tool-group="'+g+'"]';
  const main=g=>$(group(g)+" [data-group-main]");
  const active=()=>$(".ps-tool[aria-pressed=true]").evaluateAll(es=>es.map(e=>e.dataset.tool));
  const status=()=>$("#ps-path-status").textContent();
  await go(390,844);
  await tap("#ps-home-new");if(await $("#ps-new-chain").getAttribute("aria-pressed")==="true")await tap("#ps-new-chain");
  await $("#ps-new-w").fill("480");await $("#ps-new-h").fill("430");await tap("#ps-new-confirm");await wait(260);
  await main("pen").scrollIntoViewIfNeeded();await wait(150);
  const b=await main("pen").boundingBox();
  await press(b.x+b.width/2,b.y+b.height/2);await wait(510);await release();
  const fly=await $("[data-tool-flyout=pen]").boundingBox();
  assert.ok(fly&&fly.y>=0&&fly.y+fly.height<=b.y&&fly.x>=0&&fly.x+fly.width<=390);
  await tap("[data-subtool=freePen]");await wait(130);
  assert.deepEqual(await active(),["freePen"]);
  const box=await $("#ps-display").boundingBox(),x=u=>box.x+box.width*u/480,y=v=>box.y+box.height*v/430;
  await press(x(80),y(90));await drag(x(80),y(90),x(200),y(260));await drag(x(200),y(260),x(370),y(115));await release();
  assert.match(await status(),/3 个锚点/);
  await tap(group("path")+" .ps-tool-caret");await wait(160);
  await tap("[data-subtool=directSelect]");await wait(90);
  await press(x(200),y(260));await drag(x(200),y(260),x(211),y(215));await release();
  assert.deepEqual(await active(),["directSelect"]);assert.match(await status(),/已选 1/);
  await key("p");await press(x(119),y(220));await send("touchStart",[[x(119),y(220)],[x(190),y(220)]]);await wait(60);await release();
  assert.match(await status(),/3 个锚点/);
  await key("Control+z");assert.match(await status(),/3 个锚点/);
  await key("Control+z");assert.match(await status(),/暂无路径/);
  console.log("PASS touch long press, flyout placement, free drawing, direct selection and pinch cancellation");
},{mobile:true});
}
