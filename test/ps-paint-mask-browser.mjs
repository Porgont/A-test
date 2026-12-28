// Synthetic pixels only. Run with the same browser harness as ps-brush-browser.
import assert from "node:assert/strict";
import {workspace} from "./ps-workspace-page.mjs";

await workspace(async({page,$,wait,click,go,drag})=>{
  await page.addInitScript(()=>localStorage.setItem("pugua.ps.autosave.enabled","0"));
  await go(1520,1000);
  const key=k=>page.keyboard.press(k),canvas=$("#ps-display");
  const doc=async(bg="transparent")=>{
    await click("#ps-new-btn");await $("#ps-new-w").fill("500");await $("#ps-new-h").fill("320");
    await $("#ps-new-bg").selectOption(bg);await click("#ps-new-confirm");await wait(150);
  };
  const input=(sel,value)=>$(sel).first().evaluate((el,v)=>{
    el.value=v;el.dispatchEvent(new Event("input",{bubbles:true}));
    el.dispatchEvent(new Event("change",{bubbles:true}));el.blur();
  },value);
  const opt=(k,v)=>input('#ps-opts [data-opt="'+k+'"]',v),fg=v=>input("#ps-fg-color",v);
  const stroke=async(x,y,X,Y)=>{
    const r=await canvas.boundingBox(),sx=v=>r.x+v*r.width/500,sy=v=>r.y+v*r.height/320;
    await drag(sx(x),sy(y),sx(X),sy(Y));
  };
  const sample=(x,y=140)=>canvas.evaluate((c,[x,y])=>Array.from(c.getContext("2d").getImageData(x,y,1,1).data),[x,y]);
  const paint=async opacity=>{
    await key("n");await opt("pencilSize",95);await opt("pencilOpacity",opacity);await fg("#104080");
    await stroke(60,140,445,140);
  };
  const red=[255,34,0],blue=[16,64,128];
  const brushColor=(actual,expected)=>{
    // Premultiplied brush composites can round by a single RGB step on software Canvas.
    assert.equal(actual[3],expected[3]);
    assert.ok(expected.slice(0,3).every((v,i)=>Math.abs(v-actual[i])<=1),JSON.stringify({actual,expected}));
  };
  await doc("white");await $("#ps-layer-list .ps-layer-item").last().click();
  await input("#ps-bg-color","#ff2200");await key("e");
  await stroke(260,140,340,140);brushColor(await sample(300),[...red,255]);
  await key("Control+z");assert.deepEqual(await sample(300),[255,255,255,255]);

  await doc();await paint(50);await click("#ps-alpha");
  await key("m");await stroke(200,60,350,220);await key("e");
  await stroke(120,140,320,140);
  assert.deepEqual(await sample(160),[...blue,128]);brushColor(await sample(280),[...red,128]);
  await key("Control+d");await opt("eraserType","pencil");
  await stroke(100,70,100,160);assert.deepEqual(await sample(100),[...red,128]);
  assert.equal((await sample(100,75))[3],0);
  await click("#ps-lock-pixels");await stroke(390,110,390,170);
  assert.deepEqual(await sample(390),[...blue,128]);
  await click("#ps-lock-pixels");await click("#ps-alpha");
  await stroke(390,110,390,170);assert.equal((await sample(390))[3],0);
  console.log("PASS background, alpha lock, selection, pixel lock and ordinary erasure");

  await doc();await paint(100);await click("#ps-layer-mask");
  await key("b");await click("#ps-brush-pop-btn");await click('.ink-pick[data-id="hard-round"]');await key("Escape");
  await fg("#808080");await stroke(90,140,140,140);
  await fg("#404040");await stroke(170,140,220,140);
  await key("n");await opt("pencilSize",25);
  await fg("#808080");await stroke(250,140,300,140);
  await fg("#404040");await stroke(330,140,380,140);
  for(const [x,alpha] of [[115,128],[195,64],[275,128],[355,64]])assert.equal((await sample(x))[3],alpha);
  await key("Control+z");assert.equal((await sample(355))[3],255);
  await key("Control+Shift+z");assert.equal((await sample(355))[3],64);
  await opt("pencilOpacity",50);await fg("#ffffff");await stroke(330,140,380,140);
  assert.ok(Math.abs((await sample(355))[3]-160)<=1);
  console.log("PASS brush and pencil grayscale masks, undo/redo and partial opacity");

  await key("b");await click("#ps-brush-pop-btn");await click('.ink-pick[data-id="hard-round-pressure-opacity"]');await key("Escape");
  await fg("#000000");
  const session=await page.context().newCDPSession(page),r=await canvas.boundingBox();
  const pen=(type,x,force)=>session.send("Input.dispatchMouseEvent",{
    type,pointerType:"pen",button:"left",buttons:type==="mouseReleased"?0:1,clickCount:1,force,
    x:r.x+x*r.width/500,y:r.y+168*r.height/320
  });
  await pen("mousePressed",60,.15);
  for(let i=1;i<=8;i++)await pen("mouseMoved",60+i*45,.15+i*.1);
  await pen("mouseReleased",420,0);await wait(100);await session.detach();
  const light=(await sample(100,168))[3],heavy=(await sample(380,168))[3];
  assert.ok(light>150&&heavy<100&&light>heavy,JSON.stringify({light,heavy}));
  console.log("PASS mask pressure response",{light,heavy});
});
