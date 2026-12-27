// Simulate UIKit's event payload, then use an actual browser pen and touch
// stream. No test hooks into the document, layers or brush engine.
import assert from "node:assert/strict";
import {workspace} from "./ps-workspace-page.mjs";
await workspace(async({page,$,ev,wait,go,mk,click})=>{
  const photo=async key=>{if(process.env.PS_GESTURE_SUMMARY)await page.screenshot({path:process.env.PS_GESTURE_SUMMARY+"/"+key+".png"})};
  await page.addInitScript(()=>localStorage.setItem("pugua.ps.autosave.enabled","0"));
  await go(1376,1032);await mk(900,650);
  await click("#ps-mode-btn");
  await $('.ps-menu-drop[data-active-menu="mode"] [role="menuitemradio"]').nth(1).click();
  await wait(150);
  const pref=()=>ev(()=>JSON.parse(localStorage.getItem("pugua.draw.input.v2")));
  const menu=k=>click('#ps-draw-menu [data-do="'+k+'"]');
  const press=k=>click('#ps-draw-bar [data-paint="'+k+'"]');
  const status=k=>$('#ps-draw-bar [data-paint="'+k+'"]').getAttribute('aria-pressed');
  const signal=(kind,u,v,roll)=>ev(detail=>window.dispatchEvent(new CustomEvent("pugua:pencil",{detail})),{kind,u,v,roll});
  const esc=()=>page.keyboard.press('Escape');
  const read=()=>ev(()=>{
    const c=document.querySelector("#ps-display"),d=c.getContext("2d").getImageData(0,0,c.width,c.height).data;
    let hash=123,ink=0;
    for(let i=0;i<d.length;i+=4){hash=Math.imul(hash^d[i],16777619);if(d[i]<128&&d[i+3]>128)ink++}
    return {hash,ink};
  });
  const cdp=await page.context().newCDPSession(page);
  const rect=()=>$("#ps-display").boundingBox();
  let r=await rect();
  const point=(x,y)=>({x:r.x+r.width*x/900,y:r.y+r.height*y/650});
  const pen=(type,x,y,force=.58)=>cdp.send("Input.dispatchMouseEvent",{type,...point(x,y),force,button:"left",buttons:type==="mouseReleased"?0:1,clickCount:1,pointerType:"pen"});
  const down=(x,y)=>pen("mousePressed",x,y),move=(x,y)=>pen("mouseMoved",x,y),up=(x,y)=>pen("mouseReleased",x,y,0);
  const touch=(type,pts=[])=>cdp.send("Input.dispatchTouchEvent",{type,touchPoints:pts.map(([x,y],i)=>({...point(x,y),id:i+3,force:.5,radiusX:4,radiusY:4}))});
  const fingers=pts=>touch("touchStart",pts),slide=pts=>touch("touchMove",pts),lift=async()=>{await touch("touchEnd");await wait(100)};
  const blank=await read();
  await signal("doubleTap");assert.equal(await status("eraser"),"true");
  await signal("doubleTap");assert.equal(await status("brush"),"true");
  await signal("squeeze");await wait(110);
  const quick=$("#ps-draw-quick");assert.ok(await quick.isVisible());await photo("quick");
  const items=await quick.locator("button").evaluateAll(els=>els.map(e=>[e.dataset.quick||"menu",e.getBoundingClientRect().toJSON()]));
  assert.equal(items.length,7);
  for(const [k,b] of items){
    assert.ok(b.width>140&&b.height>=44&&b.bottom<1032&&b.top>40,k);
    for(const [key,r] of items)if(k!==key)assert.ok(!(r.left<b.right&&b.left<r.right&&r.top<b.bottom&&b.top<r.bottom),k+" intersects "+key);
  }
  await click('#ps-draw-quick [data-quick="plus"]');assert.ok(!await quick.isVisible());
  await signal("squeeze",.99,.99);let q=await quick.boundingBox();
  assert.ok(q.x+q.width<=1376&&q.y+q.height<=1032);await esc();
  await down(430,300);await wait(630);assert.ok(await quick.isVisible(),"hold on pen");
  assert.deepEqual(await quick.locator("[data-slot]").evaluateAll(els=>els.map(el=>el.dataset.quick)),["brush","eraser","mixer","eyedropper","pencil","lasso"]);
  await photo("tools-hold");
  await up(430,300);await wait(90);assert.deepEqual(await read(),blank,"no dot from hold");assert.ok(await quick.isVisible());await esc();
  await down(430,300);await wait(620);const eraser=quick.locator('[data-quick="eraser"]'),eb=await eraser.boundingBox();
  const targetX=(eb.x+eb.width/2-r.x)*900/r.width,targetY=(eb.y+eb.height/2-r.y)*650/r.height;
  for(let n=1;n<=6;n++)await move(430+(targetX-430)*n/6,300+(targetY-300)*n/6);
  await wait(35);assert.ok(await eraser.evaluate(el=>el.classList.contains("is-aimed")));
  await up(targetX,targetY);await wait(100);
  assert.equal(await status("eraser"),"true");assert.ok(!await quick.isVisible());
  assert.deepEqual(await read(),blank,"slide to select must not paint");await signal("doubleTap");
  await signal("squeeze");assert.ok(await quick.locator('[data-quick="plus"]').isVisible());await esc();
  console.log("PASS hold, slide and release to switch tools independently of squeeze");
  const side=$('#ps-draw-rail [data-paint="modify"]');await side.dblclick({delay:30});await wait(40);
  assert.equal(await status("eraser"),"true","double-click the side key");await signal("doubleTap");
  await press('menu');await click('#ps-draw-menu [data-draw-tab=prefs]');
  await menu('pressure');await photo("pressure");
  const graph=$("#ps-draw-menu .draw-curve"),g=await graph.boundingBox(),nodes=graph.locator("[data-curve-node]");
  assert.ok(g.width>=300&&Math.abs(g.width-g.height)<1);assert.equal(await nodes.count(),2);
  await page.mouse.move(g.x+g.width*.5,g.y+g.height*.3);await page.mouse.down();
  await page.mouse.move(g.x+g.width*.6,g.y+g.height*.2,{steps:6});await page.mouse.up();
  assert.equal(await nodes.count(),3);
  let saved=await pref();assert.ok(Math.abs(saved.pressurePoints[1][1]-.8)<.01);
  await click("[data-curve-remove]");assert.equal(await nodes.count(),2);
  const set=async(k,value)=>$('#ps-draw-menu [data-number="'+k+'"]').evaluate((el,v)=>{el.value=v;el.dispatchEvent(new Event("input",{bubbles:true}))},value);
  await set("smooth",49.3);await set("filter",100);await wait(70);await photo("pressure2");
  assert.equal((await pref()).smooth,49.3);
  const tracks=await $("#ps-draw-menu .draw-pref-range input").evaluateAll(sliders=>sliders.map(el=>getComputedStyle(el).backgroundImage));
  assert.equal(tracks.length,3);assert.ok(tracks.every(t=>t.startsWith("linear-gradient(")),JSON.stringify(tracks));
  await menu("follow");assert.equal((await pref()).follow,false);
  await menu("defaults");assert.equal((await pref()).follow,true);assert.equal((await pref()).filter,0);
  await menu('back');await menu('gestures');
  const dialog=$("#ps-gesture-controls"),tab=k=>click('[data-category="'+k+'"]'),toggle=k=>click('[data-gesture="'+k+'"]');
  assert.ok(await dialog.isVisible());assert.equal(await dialog.locator('[data-category]').count(),12);
  for(const name of ["mixer","eraser","assist","eyedropper","shape","quick","fullscreen","clearLayer","clipboard","pick","hover","general"]){
    await tab(name);
    assert.equal(await dialog.locator("button[role=switch]").count()>0,true);
    assert.ok(!(await dialog.locator(".dg-detail").innerText()).includes("undefined"));
    if(name==="eyedropper"||name==="general")await photo("gesture-"+name);
  }
  await tab("eyedropper");assert.equal(await dialog.locator(".dg-delay output").innerText(),"0.40s");
  await tab("shape");assert.equal(await dialog.locator(".dg-delay output").innerText(),"0.65s");
  await tab("eraser");await toggle("modifyPen");assert.equal((await pref()).modifyPen,"eraser");
  await tab("eyedropper");assert.equal(await dialog.locator('[data-gesture="modifyPen"]').getAttribute("aria-checked"),"false");
  await toggle("modifyPen");await tab("general");await toggle("rotate");assert.equal((await pref()).rotate,false);
  await click("#ps-gesture-controls [data-reset]");await click("#ps-gesture-controls .dg-done");
  assert.equal((await pref()).rotate,true);
  console.log("PASS barrel bridge events, anchored QuickMenu, pen hold rollback, pressure graph, 12 categories, remap and reset");
  const draw=async(y,hold=0)=>{
    await down(145,y);
    for(let x=165;x<635;x+=21)await move(x,y+18*Math.sin((x-145)/74));
    await move(638,y);if(hold)await wait(hold);await up(638,y);await wait(100);
  };
  const inkAt=y=>ev(y=>{
    const ctx=document.getElementById("ps-display").getContext("2d"),d=ctx.getImageData(190,y-1,405,3).data;
    let count=0;for(let i=0;i<d.length;i+=4)if(d[i]<180&&d[i+3]>100)count++;return count;
  },y);
  const undo=async()=>{await page.keyboard.press("Control+z");await wait(140)};
  await draw(113,810);
  assert.ok(await inkAt(113)>1000,"draw and hold makes a straight stroke");
  const shaped=await read();assert.notEqual(shaped.hash,blank.hash);
  await undo();assert.deepEqual(await read(),blank);
  await draw(230);
  const wobble=await read();assert.ok(await inkAt(230)<800);
  await press("menu");await click('#ps-draw-menu [data-draw-tab=prefs]');await menu("shortcuts");
  await $('#ps-draw-menu [data-pref="doubleTap"]').selectOption('shape');
  await esc();await signal("doubleTap");await wait(60);
  assert.ok(await inkAt(230)>1000,"shape last committed stroke");
  await undo();assert.deepEqual(await read(),wobble);
  const three=[[300,220],[375,220],[450,220]];
  await fingers(three);await slide(three.map(([x,y])=>[x,y+85]));await lift();
  assert.ok(await quick.isVisible(),"three-finger swipe menu");
  assert.deepEqual(await quick.locator("button").evaluateAll(bs=>bs.map(b=>b.dataset.quick)),["cut","copy","copyAll","paste"]);
  await esc();
  const scrub=[-55,55,-50,56,-60];
  await fingers(three);
  for(const d of scrub)await slide(three.map(([x,y])=>[x+d,y]));
  await lift();assert.deepEqual(await read(),blank,"three-finger scrub");await undo();assert.deepEqual(await read(),wobble);
  await fingers([...three,[525,220]]);await lift();
  assert.ok(await $('#ps-draw-space [data-paint="exitFull"]').isVisible(),"four-finger tap hides interface");
  await click('#ps-draw-space [data-paint="exitFull"]');await wait(160);
  r=await rect();
  await fingers([[570,325]]);await wait(520);
  assert.ok(await $(".ps-sample-ring").isVisible(),"hold starts picker");
  await slide([[500,324]]);await lift();assert.deepEqual(await read(),wobble);
  console.log("PASS in-progress and last-stroke shape conversion, undo, 3-finger swipe and scrub, 4-finger fullscreen, touch hold sampling");
  await press("menu");await click('#ps-draw-menu [data-draw-tab=prefs]');await menu("gestures");
  await tab("hover");await toggle("hoverAdjust");await click(".dg-done");await wait(50);
  const slider=kind=>$('#ps-draw-rail [data-slider="'+kind+'"]').getAttribute("aria-valuenow").then(Number);
  const opacity=await slider("opacity"),size=await slider("size");
  await signal("hover",.5,.55,32);await fingers([[220,164]]);await slide([[220,265]]);await lift();
  assert.ok((await slider("opacity"))<opacity);
  await signal("hover",.5,.55,5);await fingers([[250,300],[350,300]]);await slide([[210,300],[390,300]]);await lift();
  assert.ok(await slider("size")>size);assert.deepEqual(await read(),wobble);await signal("leave");
  await fingers([[310,325],[590,325]]);await slide([[450,170],[450,480]]);await lift();await wait(100);
  const m=await ev(()=>{
    const e=document.getElementById("ps-stage-wrap"),d=new DOMMatrix(getComputedStyle(e).transform);
    const b=document.querySelector("#ps-canvas-area").getBoundingClientRect();
    return {angle:Math.atan2(d.b,d.a),cx:b.x+d.e,cy:b.y+d.f,w:parseFloat(document.getElementById("ps-checker").style.width)};
  });
  assert.ok(Math.abs(m.angle-Math.PI/2)<.04,JSON.stringify(m));
  assert.deepEqual(await read(),wobble,"rotate view only");
  // Use the transformed *visible* bounds as an independent oracle at 90°.
  // A tap to the left of the rotated center must paint below the document center.
  await page.keyboard.press("d");
  const turned=await rect();
  const tapPt={x:turned.x+turned.width*(1-436/650),y:turned.y+turned.height*370/900};
  assert.ok(tapPt.y>65&&tapPt.y<980,JSON.stringify({tapPt,turned}));
  for(const type of ["mousePressed","mouseReleased"])await cdp.send("Input.dispatchMouseEvent",{
    type,...tapPt,force:type==="mousePressed"?.82:0,button:"left",buttons:type==="mousePressed"?1:0,clickCount:1,pointerType:"pen"
  });
  await wait(100);
  const center=await ev(()=>{
    const d=document.getElementById("ps-display").getContext("2d").getImageData(0,300,900,350).data;
    let x=0,y=0,n=0;
    for(let i=0;i<d.length;i+=4){
      const a=(255-d[i])*d[i+3];
      x+=(i/4%900)*a;y+=(300+Math.floor(i/4/900))*a;n+=a;
    }
    return n?{x:x/n,y:y/n}:null;
  });
  assert.ok(center&&Math.hypot(center.x-370,center.y-436)<4,JSON.stringify({center,tapPt,turned}));
  await undo();assert.deepEqual(await read(),wobble,"undo on rotated view");
  console.log("PASS ink at the visible tip after 90 degree rotation",center);
  await press("fit");await wait(110);
  assert.ok(!await ev(()=>document.getElementById("ps-stage-wrap").style.transform.includes("rotate")));
  await page.setViewportSize({width:390,height:784});await wait(180);
  await press("menu");await click('#ps-draw-menu [data-draw-tab=prefs]');await menu("gestures");await tab("quick");
  await photo("gesture-mobile");assert.ok(await dialog.locator("[data-list]").isVisible());
  await click('#ps-gesture-controls [data-list]');await tab("general");await click("#ps-gesture-controls [data-reset]");
  await click(".dg-done");await signal("squeeze",0,0);
  q=await quick.boundingBox();assert.ok(q.x>=0&&q.x+q.width<=390&&q.y>=0&&q.y+q.height<784,JSON.stringify(q));
  console.log("PASS hover-assisted size and opacity, two-finger rotation, fit, compact gestures and edge menu");
});
