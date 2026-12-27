// Large-photo stress regression. Deliberately paint on an imported locked-alpha
// background and its mask. All pixels in the edited region are compared at
// every step; the immutable source must survive document switches and jumps.
import assert from "node:assert/strict";
import {workspace} from "./ps-workspace-page.mjs";
await workspace(async({go,page,$,ev,wait,click,mk})=>{
  await page.addInitScript(()=>localStorage.setItem("pugua.ps.autosave.enabled","0"));
  await go(1540,1000);
  const jpg=await ev(()=>{
    const c=document.createElement("canvas");c.width=4000;c.height=3000;
    const p=c.getContext("2d"),g=p.createLinearGradient(500,100,3900,2100);
    g.addColorStop(0,"#f5d480");g.addColorStop(1,"#a1b7e7");
    p.fillStyle=g;p.fillRect(0,0,4000,3000);
    return c.toDataURL("image/jpeg",.85).split(",")[1];
  });
  await $("#ps-file-open").setInputFiles({name:"stress.jpg",mimeType:"image/jpeg",buffer:Buffer.from(jpg,"base64")});
  await page.waitForFunction(()=>document.querySelector("#ps-display").width===4000);await wait(330);
  const hash=()=>$("#ps-display").evaluate(c=>{
    const p=c.getContext("2d").getImageData(1360,1024,924,1096).data;
    let h=123;for(let i=0;i<p.length;i++)h=Math.imul(h^p[i],16777619);
    return h>>>0;
  });
  const info=()=>$("#ps-hist-list").evaluate(n=>[...n.querySelectorAll(".ps-hist-item")].map(b=>b.firstChild.textContent));
  const key=k=>page.keyboard.press(k);
  const r=await $("#ps-display").boundingBox(),cd=await page.context().newCDPSession(page);
  const pen=(type,x,y)=>cd.send("Input.dispatchMouseEvent",{type,pointerType:"pen",button:"left",buttons:type==="mouseReleased"?0:1,
    force:type==="mouseReleased"?0:.72,x:r.x+x*r.width/4000,y:r.y+y*r.height/3000,clickCount:1});
  const stroke=async(n,mask=false)=>{
    const x=mask?1880:1440,y=1070+n*36;
    await pen("mousePressed",x,y);await pen("mouseMoved",x+120,y+6);await pen("mouseMoved",x+290,y-5);await pen("mouseReleased",x+290,y-5);
  };
  await key("b");await wait(120);
  const states=[await hash()];
  for(let i=0;i<25;i++){
    await stroke(i);
    const current=await hash();assert.notEqual(current,states.at(-1),"paint "+i);states.push(current);
  }
  const marks=await info();
  assert.equal(marks.length,26,marks.join());
  await click("#ps-layer-mask");await wait(100);
  states.push(await hash());assert.equal(states.at(-1),states.at(-2));
  for(let i=0;i<14;i++){
    await stroke(i,true);const current=await hash();assert.notEqual(current,states.at(-1),"mask "+i);states.push(current);
  }
  assert.equal((await info()).length,states.length);
  await key("Control+k");await click('[data-pref-cat="perf"]');
  await $("#ps-pref-hist").selectOption("20");await key("Escape");await wait(90);
  assert.equal((await info()).length,states.length,"cancelling preferences must not discard history");
  console.log("PASS preference preview/cancel keeps all steps");
  await mk(650,490);await wait(130);assert.equal((await info()).length,1);
  await $(".ps-doc-tab").first().click();await wait(160);
  assert.equal(await hash(),states.at(-1));assert.equal((await info()).length,states.length);
  console.log("PASS 12MP JPEG, 25 strokes, add mask, 14 mask strokes, second document");
  const track=()=>ev(()=>{
    const p=CanvasRenderingContext2D.prototype,draw=p.drawImage;
    let copies=0;
    p.drawImage=function(...args){
      const w=args[7]??args[3]??args[0].width,h=args[8]??args[4]??args[0].height;
      if(w*h>=10000000)copies++;
      return draw.apply(this,args);
    };
    window.endTrack=()=>{p.drawImage=draw;return copies};
  });
  await track();
  for(let i=states.length-2;i>=0;i--){
    await key("Control+z");assert.equal(await hash(),states[i],"undo "+i);
  }
  assert.ok(await $("#ps-undo-btn").isDisabled());
  for(let i=1;i<states.length;i++){
    await key("Control+Shift+z");assert.equal(await hash(),states[i],"redo "+i);
  }
  const copies=await ev(()=>window.endTrack());
  console.log("PASS all 40 undo and 40 redo hashes, full-sized draws across all steps",copies);
  assert.ok(copies<20,"only adding/removing the mask should need a full refresh");
  const jump=async i=>{await $("#ps-hist-list .ps-hist-item").nth(states.length-i-1).evaluate(b=>b.click());assert.equal(await hash(),states[i],"jump "+i)};
  await pen("mousePressed",1880,1250);await pen("mouseMoved",2045,1250);
  await jump(5);await pen("mouseReleased",2100,1250);await wait(80);
  assert.equal(await hash(),states[5],"a late pen up must not paint after a history jump");
  assert.equal((await info()).length,states.length);
  await jump(31);await jump(states.length-1);
  await key("Control+z");await key("Control+z");await stroke(21,true);
  assert.notEqual(await hash(),states.at(-1));assert.ok(await $("#ps-redo-btn").isDisabled());
  await key("Control+z");assert.equal(await hash(),states.at(-3));
  console.log("PASS jump, branch after undo, undo on the new branch");
});
