// Real canvas input on an opaque JPEG, including a non-destructive retouch layer.
import assert from "node:assert/strict";
import {workspace} from "./ps-workspace-page.mjs";

await workspace(async({go,page,$,ev,wait,click})=>{
  await page.addInitScript(()=>localStorage.setItem("pugua.ps.autosave.enabled","0"));
  await go(1390,940);
  const jpeg=await ev(()=>{
    const c=document.createElement("canvas");c.width=800;c.height=510;
    const p=c.getContext("2d"),g=p.createLinearGradient(0,0,c.width,c.height);
    g.addColorStop(0,"#ba8fa8");g.addColorStop(1,"#ffc47f");
    p.fillStyle=g;p.fillRect(0,0,c.width,c.height);
    p.fillStyle="#c0a080";p.fillRect(0,0,224,224); // Uniform area well inside JPEG block boundaries.
    p.fillStyle="#121212";
    p.beginPath();p.arc(320,135,6,0,Math.PI*2);p.fill();
    p.fillRect(410,277,120,6);
    return c.toDataURL("image/jpeg",.98).split(",")[1];
  });
  const snapshot=()=>ev(()=>{
    const c=document.querySelector("#ps-display");
    const data=c.getContext("2d").getImageData(0,0,c.width,c.height).data;
    const red=(x,y)=>data[4*(y*c.width+x)];
    let hash=123;
    for(let i=0;i<data.length;i++)hash=Math.imul(hash^data[i],16777619);
    return {hash:hash>>>0,dot:red(320,135),scratch:[420,470,520].map(x=>red(x,280)),
      steps:document.querySelectorAll(".ps-hist-item").length};
  });
  const stroke=async(x,y,end=x)=>{
    const b=await $("#ps-display").boundingBox();
    const clientX=u=>b.x+u*b.width/800,clientY=b.y+y*b.height/510;
    await page.mouse.move(clientX(x),clientY);
    await page.mouse.down();
    if(end!==x)await page.mouse.move(clientX(end),clientY,{steps:15});
    await page.mouse.up();await wait(130);
  };
  const verifyHistory=async(before,after,label)=>{
    assert.equal(after.steps,before.steps+1,label+" must create one history entry");
    await page.keyboard.press("Control+z");await wait(100);
    assert.equal((await snapshot()).hash,before.hash,label+" undo");
    await page.keyboard.press("Control+y");await wait(100);
    assert.equal((await snapshot()).hash,after.hash,label+" redo");
  };
  for(const mode of ["transparent","background","unlocked"]){
    if(mode!=="transparent")await go(1390,940);
    await $("#ps-file-open").setInputFiles({name:"heal.jpg",mimeType:"image/jpeg",buffer:Buffer.from(jpeg,"base64")});
    await page.waitForFunction(()=>document.querySelector("#ps-display").width===800);
    await $(".ps-layer-lock").first().waitFor();
    if(mode==="unlocked")await click(".ps-layer-lock");
    if(mode==="transparent")await click("#ps-layer-add");
    await click('[data-tool="heal"]');await wait(100);
    const before=await snapshot();
    assert.ok(before.dot<35&&before.scratch.every(v=>v<35),"Fixture must contain both defects");
    await stroke(320,135);
    const dot=await snapshot();
    assert.ok(dot.dot>120&&dot.hash!==before.hash,mode+" click "+JSON.stringify(dot));
    assert.deepEqual(dot.scratch,before.scratch,mode+" click must leave the scratch intact");
    await verifyHistory(before,dot,mode+" click");

    // After the first repair, the new layer is still empty over the second defect.
    await stroke(396,280,544);
    const drag=await snapshot();
    assert.ok(drag.scratch.every(v=>v>120)&&drag.hash!==dot.hash,mode+" drag "+JSON.stringify(drag));
    assert.equal(drag.dot,dot.dot,mode+" drag must not change the previous repair");
    await verifyHistory(dot,drag,mode+" drag");

    await stroke(100,110);await stroke(74,110,132);
    assert.deepEqual(await snapshot(),drag,mode+" uniform area must not add empty history");
    if(mode==="transparent"){
      await click("#ps-layer-list .ps-layer-item.is-active .ps-layer-eye");await wait(100);
      assert.equal((await snapshot()).hash,before.hash,"Hiding the repair layer must reveal the unmodified photo");
    }
    console.log("PASS spot healing",mode,"click, drag, undo/redo, uniform area");
  }
});
