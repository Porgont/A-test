// Exercise GPU fallback while input is still arriving and at pen-up. Use
// PS_TEST_GPU=1 to require WebGL, otherwise software WebGL is enough.
import {workspace} from "./ps-workspace-page.mjs";
import assert from "node:assert/strict";
await workspace(async({page,$,ev,go,mk,wait})=>{
  await page.addInitScript(()=>localStorage.setItem("pugua.ps.autosave.enabled","0"));
  const key=k=>page.keyboard.press(k);
  const cd=await page.context().newCDPSession(page);
  const inspect=()=>ev(()=>{
    const c=document.getElementById("ps-display");
    const data=c.getContext("2d").getImageData(0,0,c.width,c.height).data;
    let n=0,l=c.width,r=0,h=0;
    for(let i=0;i<data.length;i+=4){
      if(!data[i+3]||data[i]===255)continue;
      n++;const x=i/4%c.width;l=Math.min(l,x);r=Math.max(r,x);
      h=(Math.imul(h,37)+i+(255-data[i])*data[i+3])|0;
    }
    const a=document.getElementById("ps-app").dataset;
    return {n,l,r,h,renderer:a.inkRenderer,live:a.inkLive,entries:document.querySelectorAll(".ps-hist-item").length};
  });
  for(const timing of ["error","exception","erase","blit","during"]){
    // Isolate lost contexts and give every case a clean history.
    await go(1260,850);
    await mk(800,510);
    const r=await $("#ps-display").boundingBox();
    const pen=(type,x,y)=>cd.send("Input.dispatchMouseEvent",{type,pointerType:"pen",button:"left",
      buttons:type==="mouseReleased"?0:1,force:type==="mouseReleased"?0:.8,
      x:r.x+x*r.width/800,y:r.y+y*r.height/510,clickCount:1});
    const begin=async k=>{
      await key(k);await wait(70);await pen("mousePressed",120,210);
      await pen("mouseMoved",210,210);await wait(60);
    };
    const finish=async()=>{
      // Pen-up is already a hover coordinate. Do not draw a tail to it.
      await pen("mouseMoved",340,210);await pen("mouseReleased",740,80);await wait(90);
    };
    let before=await inspect();
    await begin("b");
    if(timing==="erase"){
      await finish();before=await inspect();
      assert.ok(before.n>1200&&before.renderer.startsWith("webgl2"),JSON.stringify(before));
      await begin("e");
    }
    const gpu=await ev(t=>{
      const c=document.getElementById("ps-gpu-view");
      const gl=c?.getContext("webgl2"),ext=gl?.getExtension("WEBGL_lose_context");
      if(!ext||document.getElementById("ps-app").dataset.inkLive!=="1")return false;
      if(t==="during")ext.loseContext();
      else{
        const fn=gl.blitFramebuffer;
        gl.blitFramebuffer=function(...args){
          gl.blitFramebuffer=fn;
          if(t==="exception")throw new DOMException("Framebuffer copy failed","OperationError");
          if(t==="error")args[9]=gl.LINEAR_MIPMAP_LINEAR; // INVALID_ENUM does not throw.
          else ext.loseContext();
          return fn.apply(this,args);
        };
      }
      return true;
    },timing);
    if(!gpu){
      if(process.env.PS_TEST_GPU==="1"||timing!=="error")assert.fail("Live WebGL2 ink or WEBGL_lose_context unavailable");
      console.log("SKIP Live WebGL2 ink or WEBGL_lose_context unavailable");return;
    }
    await wait(50);await finish();
    const first=await inspect();await key("Control+z");await wait(90);const second=await inspect();
    await key("Control+y");await wait(90);const third=await inspect();
    if(timing==="erase")assert.ok(first.n<before.n*.2,JSON.stringify(first));
    else assert.ok(first.n>1200&&first.l<125&&first.r>=335&&first.r<380,JSON.stringify(first));
    assert.equal(first.entries,before.entries+1);assert.equal(first.renderer,"canvas2d");assert.ok(!first.live);
    assert.equal(second.h,before.h);assert.equal(third.h,first.h);
    console.log("PASS GPU ink fallback",timing,"undo and redo");
  }
  await cd.detach();
});
