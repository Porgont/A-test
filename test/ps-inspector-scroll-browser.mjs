// Exercise real scrolling. A locator.click() can implicitly scroll a clipped
// control into view and hide the nested-scroll regression.
import assert from "node:assert/strict";
import {workspace} from "./ps-workspace-page.mjs";
await workspace(async({page,$,go,mk,click,wait,drag})=>{
  await page.addInitScript(()=>{
    localStorage.setItem("pugua.ps.autosave.enabled","0");
    const dock=(tabs,height)=>({tabs,height,active:tabs[0]});
    localStorage.setItem("pugua.ps.workspace.v2",JSON.stringify({layout:{width:336,docks:[
      dock(["color","swatches","grad","pattern"],178),dock(["props","adjust","library"],640),dock(["layers","channels","paths"],330)
    ],floats:[]}}));
  });
  await go(1780,1330);await mk(1800,1140);
  await click(".ps-tool[data-tool=text]");
  const r=await $("#ps-display").boundingBox();
  await page.mouse.click(r.x+r.width*.26,r.y+r.height*.36);
  const input=$(".ps-text-editor textarea"),text="我回来了，孩子们";
  await input.waitFor();await input.focus();await page.keyboard.insertText(text);
  await input.press("Control+a");await wait(160);
  const pane=$("#ps-inspector-props"),head="#ps-properties .ps-dock-head",number="#ps-properties [data-list=number]";
  const center=async s=>{
    const b=await $(s).boundingBox();assert.ok(b,s);
    return [b.x+b.width/2,b.y+b.height/2];
  };
  const top=()=>pane.evaluate(e=>e.scrollTop);
  const reachable=async s=>assert.ok(await $(s).evaluate(e=>{
    const b=e.getBoundingClientRect(),p=e.closest("#ps-inspector-props").getBoundingClientRect();
    return b.top>=p.top-1&&b.bottom<=p.bottom+1&&e.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));
  }),s+" must be reachable without implicit scrolling");
  const wheel=async dy=>{
    const p=await pane.boundingBox();
    await page.mouse.move(p.x+p.width*.38,p.y+p.height*.84);
    await page.mouse.wheel(0,dy);await wait(240);
  };
  const hit=async s=>{await reachable(s);await page.mouse.click(...await center(s));await wait(140)};
  const checkEnd=async()=>{
    await reachable(number);
    assert.ok(await pane.evaluate(e=>e.scrollHeight-e.scrollTop-e.clientHeight<=1&&e.scrollWidth<=e.clientWidth+1));
    assert.ok(await $("#ps-prop-body").evaluate(e=>e.scrollTop===0&&e.scrollHeight<=e.clientHeight+1));
  };
  assert.ok(await pane.evaluate(e=>e.scrollHeight>e.clientHeight));
  await wheel(1500);await checkEnd();
  await wheel(-1500);assert.equal(await top(),0);
  for(const i of [3,1,2]){
    const jump=head+" [data-jump='"+i+"']",section="#ps-prop-body details:nth-child("+(i+1)+")";
    await hit(jump);await hit(section+" summary");assert.ok(!await $(section).evaluate(e=>e.open));
    await hit(jump);assert.ok(await $(section).evaluate(e=>e.open));await reachable(section+" summary");
  }
  await hit(head+" [data-jump='3']");await reachable(number);
  const before=await top();
  await $("#ps-properties select[data-spacing=tracking]").selectOption("200");
  assert.equal(await $("#ps-tracking-field").inputValue(),"200");
  assert.equal(await input.inputValue(),text);await reachable(number);
  await hit("#ps-edit-type");assert.ok(!await input.isVisible());
  await hit("#ps-edit-type");assert.equal(await input.inputValue(),text);
  assert.ok(Math.abs(await top()-before)<=1,"resuming text editing should not reset the inspector");
  await hit("#ps-edit-type");await reachable(number);
  await click("[data-ws-tab=adjust]");
  const thumbs=$("#ps-layer-list .main-thumb");
  await thumbs.last().click();await thumbs.first().click();await click("[data-ws-tab=props]");await wait(160);
  assert.equal(await top(),0,"a different layer should reset the hidden inspector");
  console.log("PASS single scrolling, jumps to folded sections, spacing, editing and layer switch");

  await drag(...await center("[data-ws-tab=props]"),640,285);
  const win=".ps-ws-window";
  assert.ok(await $(win+" #ps-inspector-props").isVisible());
  const box=await $(win).boundingBox(),[x,y]=await center(win+' [data-edge="se"]');
  await drag(x,y,x+262-box.width,y+166-box.height);await wait(200);
  assert.ok(await pane.evaluate(e=>e.clientHeight<150));
  assert.notEqual(await $(head).evaluate(e=>getComputedStyle(e).position),"sticky");
  await wheel(2200);await checkEnd();
  await wheel(-2200);assert.equal(await top(),0);
  console.log("PASS narrow floating inspector");

  await page.setViewportSize({width:390,height:844});await wait(300);
  if(!await $("#ps-side").evaluate(e=>e.classList.contains("is-open"))){await click("#ps-side-tab");await wait(300)}
  await click("[data-mobile-panel=props]");await wait(260);
  if(!await pane.isVisible())await click("[data-inspector-tab=props]");
  await click(head+" [data-jump='1']");await wait(150);
  await reachable("#ps-prop-font");await reachable("#ps-tracking-field");
  assert.ok(await $("#ps-edit-type").evaluate(e=>{
    const b=e.getBoundingClientRect();return e.contains(document.elementFromPoint(b.right-12,b.top+b.height/2));
  }),"canvas toolbar arrows must not cover the editor button");
  if(process.env.PS_TEST_WEBKIT!=="1"){
    const cdp=await page.context().newCDPSession(page);
    const touch=(type,x,y)=>cdp.send("Input.dispatchTouchEvent",{type,touchPoints:type==="touchEnd"?[]:[
      {x:Math.round(x),y:Math.round(y),radiusX:4,radiusY:4,id:1,force:.5}
    ]});
    const [tx,ty]=await center("#ps-tracking-field");
    await touch("touchStart",tx,ty);
    for(let i=1;i<=10;i++)await touch("touchMove",tx,ty-21*i);
    await touch("touchEnd");await wait(500);
    assert.equal(await $("#ps-tracking-field").inputValue(),"200","swiping must not change tracking");
  }else await wheel(1500);
  await checkEnd();await reachable("#ps-edit-type");
  console.log("PASS mobile properties and paragraph controls");
});
