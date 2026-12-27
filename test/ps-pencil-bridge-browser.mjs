// Exercise the WKWebView payload with Chromium pen input. Measure the ink, so
// a correctly rotated cursor cannot conceal an unrotated or drifting brush.
import assert from "node:assert/strict";
import {workspace} from "./ps-workspace-page.mjs";

await workspace(async({page,$,ev,go,mk,click,wait})=>{
  await page.addInitScript(()=>localStorage.setItem("pugua.ps.autosave.enabled","0"));
  await go(1376,1032);await mk(900,650);
  await click("#ps-mode-btn");
  await $('.ps-menu-drop[data-active-menu="mode"] [role="menuitemradio"]').nth(1).click();
  await click('#ps-draw-bar [data-paint="brush"]');
  await $("#ps-ink-search").fill("书法扁笔");
  await $('.ink-pick[data-id="broad-nib"]').first().tap();
  if(await $("#ps-brush-pop").isVisible())await click('#ps-draw-bar [data-paint="brush"]');
  await wait(80);

  const cdp=await page.context().newCDPSession(page);
  const canvas=$("#ps-display"),r=await canvas.boundingBox();
  const pen=(type,x,y)=>cdp.send("Input.dispatchMouseEvent",{
    type,x:r.x+r.width*x/900,y:r.y+r.height*y/650,pointerType:"pen",
    force:type==="mouseReleased"?0:.9,button:"left",buttons:type==="mouseReleased"?0:1,clickCount:1
  });
  const signal=detail=>ev(d=>window.dispatchEvent(new CustomEvent("pugua:pencil",{detail:d})),detail);
  async function stroke(y,source,roll){
    if(source==="hover")await signal({kind:"hover",u:(r.x+r.width*.2)/1376,v:(r.y+r.height*y/650)/1032,roll});
    await pen("mousePressed",180,y);
    if(source==="contact")await signal({kind:"roll",roll});
    // The last hover event can arrive after the first contact sample.
    if(source)await signal({kind:"leave"});
    // No further pose updates for >500 ms, even though the nib keeps moving.
    for(let x=200;x<=700;x+=20){
      await pen("mouseMoved",x,y);
      if(source)await wait(28);
    }
    await pen("mouseReleased",700,y);await wait(80);
    return canvas.evaluate((c,y)=>[270,370,460,540,630].map(x=>{
      const p=c.getContext("2d").getImageData(x,y-45,1,90).data;
      let thickness=0;
      for(let i=0;i<p.length;i+=4)if(p[i]<150&&p[i+3]>128)thickness++;
      return thickness;
    }),y);
  }
  // This nib's preset angle is -38 degrees. Align its narrow and broad
  // sides with the horizontal stroke, then verify the next neutral stroke.
  const neutral=await stroke(90);
  for(const [source,y] of [["hover",190],["contact",390]]){
    const thin=await stroke(y,source,38),thick=await stroke(y+100,source,128);
    const details=JSON.stringify({source,thin,thick,neutral});
    for(const row of [thin,thick]){
      assert.ok(Math.min(...row)>0&&Math.max(...row)-Math.min(...row)<=2,details);
    }
    assert.ok(Math.min(...thick)>Math.max(...thin)*2,details);
    assert.ok(Math.max(...thin)<Math.min(...neutral)&&Math.min(...thick)>Math.max(...neutral),details);
    console.log("PASS stable Pencil roll",details);
  }
  const next=await stroke(590);
  assert.ok(next.every((width,i)=>Math.abs(width-neutral[i])<=2),
    "lifting the Pencil must release the previous barrel angle "+JSON.stringify({neutral,next}));
  await cdp.detach();
});

// Simulate the native payload separately from pointer contact. The two input
// streams can overlap, or a queued native callback may arrive after blur.
await workspace(async({page,$,ev,go,mk,click,wait})=>{
  await page.addInitScript(()=>{localStorage.setItem("pugua.ps.autosave.enabled","0");window.__psPencilNative="pro"});
  await go(1376,1032);await mk(900,650);
  const mode=async n=>{
    await click("#ps-mode-btn");
    await $('.ps-menu-drop[data-active-menu="mode"] [role="menuitemradio"]').nth(n).click();await wait(145);
  };
  const cdp=await page.context().newCDPSession(page);
  const canvas=$("#ps-display"),quick=$("#ps-draw-quick");
  const selected=name=>$('#ps-draw-bar [data-paint="'+name+'"]').getAttribute("aria-pressed");
  const signal=kind=>ev(kind=>window.dispatchEvent(new CustomEvent("pugua:pencil",{detail:{kind,u:.45,v:.43}})),kind);
  const phase=type=>ev(t=>window.dispatchEvent(t.startsWith("page")?new PageTransitionEvent(t,{persisted:true}):new Event(t)),type);
  const ink=()=>canvas.evaluate(c=>{
    const p=c.getContext("2d").getImageData(0,0,c.width,c.height).data;
    let n=0;for(let i=0;i<p.length;i+=4)if(p[i+3]>128&&p[i]<130)n++;
    return n;
  });
  const pen=async(type,x,y)=>{
    const b=await canvas.boundingBox(),up=type==="mouseReleased";
    await cdp.send("Input.dispatchMouseEvent",{type,x:b.x+b.width*x/900,y:b.y+b.height*y/650,
      pointerType:"pen",button:"left",buttons:up?0:1,force:up?0:.7,clickCount:1});
  };
  const down=()=>pen("mousePressed",220,260),move=()=>pen("mouseMoved",450,260);
  const up=async()=>{await pen("mouseReleased",450,260);await wait(100)};
  const hold=async()=>{
    await pen("mousePressed",450,260);await quick.waitFor({state:"visible",timeout:2500});
    assert.equal(await quick.getAttribute("data-kind"),"quickTools");
  };
  const ignoreBarrel=async(stage,holding=false)=>{
    for(const kind of ["doubleTap","squeeze"]){
      await signal(kind);
      assert.equal(await selected("brush"),"true",stage+" changed tool on "+kind);
      assert.equal(await quick.isVisible(),holding,stage+" menu visibility on "+kind);
      if(holding)assert.equal(await quick.getAttribute("data-kind"),"quickTools",stage+" replaced held menu");
    }
  };
  for(let i=0;i<3;i++){
    if(i)await mode(0);
    await signal("doubleTap");await signal("squeeze");await mode(1);
    assert.equal(await selected("brush"),"true");assert.ok(!await quick.isVisible());
    await signal("doubleTap");assert.equal(await selected("eraser"),"true");
    await signal("doubleTap");assert.equal(await selected("brush"),"true");
  }
  await down();await move();await ignoreBarrel("active stroke");
  await phase("blur");await up();await ignoreBarrel("blur");
  assert.equal(await ink(),0,"interruption leaked provisional ink");
  await phase("focus");await signal("squeeze");assert.ok(await quick.isVisible());
  await phase("pagehide");await ignoreBarrel("pagehide");
  await phase("pageshow");await signal("squeeze");assert.ok(await quick.isVisible());
  await signal("squeeze");assert.ok(!await quick.isVisible());

  await hold();await ignoreBarrel("pen-tip hold",true);await up();
  assert.equal(await ink(),0);await page.keyboard.press("Escape");
  const touch=(type,pts)=>cdp.send("Input.dispatchTouchEvent",{type,touchPoints:pts.map(([x,y],id)=>({x,y,id:id+2,radiusX:4,radiusY:4,force:.5}))});
  await touch("touchStart",[[550,490],[770,490]]);await touch("touchMove",[[500,460],[820,460]]);
  await ignoreBarrel("two-finger navigation");await touch("touchEnd",[]);
  // Leave while a held pen owns pointer capture. Its release arrives in the
  // other mode, so the next visit cannot rely on that up event for cleanup.
  await hold();await page.keyboard.press("Escape");await page.keyboard.press("Escape");await wait(150);
  assert.ok(!await $("#ps-draw-bar").isVisible());await up();await mode(1);
  assert.equal(await ink(),0);await down();await move();await up();
  assert.ok(await ink()>100,"first stroke after re-entry was swallowed");
  await cdp.detach();
  console.log("PASS barrel vs hold, navigation, interruptions, mode re-entry and first resumed pen stroke");
});
