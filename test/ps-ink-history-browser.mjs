// Headless cross-tool input regression. No account, OS pointer or personal document.
import {workspace} from "./ps-workspace-page.mjs";
import assert from "node:assert/strict";
await workspace(async({page,$,ev,go,mk,click,wait})=>{
  await page.addInitScript(()=>localStorage.setItem("pugua.ps.autosave.enabled","0"));
  await go(1100,780);await mk(800,500);
  await click("#ps-mode-btn");await $('.ps-menu-drop[data-active-menu="mode"] [role="menuitemradio"]').nth(1).click();
  await wait(100);
  const cdp=await page.context().newCDPSession(page);
  const r=await $("#ps-display").boundingBox();
  const pen=(type,x,y,force=0.65)=>cdp.send("Input.dispatchMouseEvent",{type,
    x:r.x+r.width*x/800,y:r.y+r.height*y/500,force,button:"left",buttons:type==="mouseReleased"?0:1,clickCount:1,pointerType:"pen"});
  const stroke=async(y,offset=0)=>{
    await pen("mousePressed",110,y);
    for(let x=130;x<=550;x+=20)await pen("mouseMoved",x,y);
    if(offset)await pen("mouseMoved",560,y+offset,0);
    await pen("mouseReleased",570,y+offset,0);await wait(48);
  };
  const hash=(rect=[0,0,800,500])=>ev(box=>{
    const d=document.getElementById("ps-display").getContext("2d").getImageData(...box).data;
    let h=2166136261;for(let i=0;i<d.length;i++)h=Math.imul(h^d[i],16777619);
    return h>>>0;
  },rect);
  const key=async k=>{await page.keyboard.press(k);await wait(55)};
  const tap=async k=>{await $('#ps-draw-space [data-paint="'+k+'"]').first().tap();await wait(55)};
  const choose=async(id,q)=>{
    await tap("brush");
    if(!await $("#ps-ink-library").isVisible())await tap("brush");
    await $("#ps-ink-search").fill(q);
    await $('.ink-pick[data-id="'+id+'"]').first().tap();
    if(await $("#ps-brush-pop").isVisible())await tap("brush");
    await wait(50);
  };
  const hashes=[await hash()],end=[500,260,170,200],tail=await hash(end);
  for(const [i,[id,q]] of [["studio-pen","工作室"],["graphite","HB"],["charcoal","柳炭条"],["hard-round","硬边圆"]].entries()){
    await choose(id,q);
    if(i)assert.ok(await $('#ps-draw-rail [data-paint="undo"]').isEnabled(),id+" selection must leave undo enabled");
    await stroke(50+i*55,158);
    const h=await hash();assert.notEqual(h,hashes.at(-1),"stroke recorded "+id);hashes.push(h);
    assert.equal(await hash(end),tail,"ignore hover and release positions "+id);
    await tap("undo");assert.equal(await hash(),hashes[i],"undo "+id);
    await tap("redo");assert.equal(await hash(),h,"redo "+id);
  }
  for(let i=3;i>=0;i--){await key("Control+z");assert.equal(await hash(),hashes[i],"undo "+i)}
  for(let i=1;i<=4;i++){await key("Control+Shift+z");assert.equal(await hash(),hashes[i],"redo "+i)}
  await tap("undo");await choose("graphite","HB");await stroke(290);
  assert.ok(await $('#ps-draw-rail [data-paint="redo"]').isDisabled());
  await tap("undo");assert.equal(await hash(),hashes[3]);
  console.log("PASS repeated pen, brush switch, up/hover jump suppression, rail and keyboard history, branch after undo");
  const side=$('#ps-draw-rail [data-paint="modify"]'),box=await side.boundingBox();
  const hold=async()=>{await page.mouse.move(box.x+10,box.y+14);await page.mouse.down();await wait(500);await page.mouse.up()};
  await hold();await $("#ps-draw-quick").waitFor();
  assert.deepEqual(await $("#ps-draw-quick [data-quick]").evaluateAll(a=>a.map(b=>b.dataset.quick)),["plus","flipH","copy","merge","clearLayer","flipV"]);
  const pref=k=>$('#ps-draw-menu [data-pref="'+k+'"]');
  await click('#ps-draw-quick [data-paint="customize"]');
  await pref("quickIndex").selectOption("1");await key("Escape");
  await hold();await click('#ps-draw-quick [data-quick="undo"]');assert.equal(await hash(),hashes[2]);
  await hold();await click('#ps-draw-quick [data-paint="customize"]');
  await click('#ps-draw-menu [data-do="back"]');
  await pref("modifyTap").selectOption("redo");await pref("modifyHold").selectOption("undo");
  await pref("modifyPen").selectOption("eraser");
  await key("Escape");await side.tap();await wait(390);assert.equal(await hash(),hashes[3]);
  await hold();assert.equal(await hash(),hashes[2]);
  const touch=(type,pts=[])=>cdp.send("Input.dispatchTouchEvent",{type,touchPoints:pts.map(([x,y],i)=>({x,y,id:i+9,force:.6,radiusX:5,radiusY:5}))});
  await touch("touchStart",[[box.x+10,box.y+12]]);
  await pen("mousePressed",130,50);await pen("mouseMoved",250,50);
  assert.equal(await $('#ps-draw-bar [data-paint="eraser"]').getAttribute("aria-pressed"),"true");
  await touch("touchEnd");await pen("mouseReleased",250,50,0);await wait(90);
  assert.equal(await $('#ps-draw-bar [data-paint="brush"]').getAttribute("aria-pressed"),"true");
  assert.notEqual(await hash(),hashes[2]);await tap("undo");assert.equal(await hash(),hashes[2]);
  assert.equal(await ev(()=>JSON.parse(localStorage.getItem("pugua.draw.input.v2")).modifyPen),"eraser");
  console.log("PASS side button tap, hold, quick menu, temporary eraser across two pointers, restoration and preference storage");
});
