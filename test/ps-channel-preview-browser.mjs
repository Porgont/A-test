import {workspace} from "./ps-workspace-page.mjs";
import assert from "node:assert/strict";
await workspace(async({page,$,go,wait,click,ev,drag})=>{
  await page.addInitScript(()=>{
    const original=CanvasRenderingContext2D.prototype.getImageData;
    window.largeReads=0;window.channelUploads=0;
    CanvasRenderingContext2D.prototype.getImageData=function(...args){
      if(args[2]*args[3]>96000)window.largeReads++;
      return original.apply(this,args);
    };
    if(window.WebGL2RenderingContext){
      const upload=WebGL2RenderingContext.prototype.texImage2D;
      WebGL2RenderingContext.prototype.texImage2D=function(...args){
        if(this.canvas.classList.contains("ps-drag-preview"))window.channelUploads++;
        return upload.apply(this,args);
      };
    }
  });
  await go(2130,1410);
  const pic=await ev(()=>{
    const c=document.createElement("canvas");c.width=2190;c.height=1590;
    const ctx=c.getContext("2d");
    ["rgb(158,86,40)","rgba(52,122,234,0.5)","rgba(99,242,130,0.25)","rgba(0,0,0,0)"].forEach((col,i)=>{
      ctx.fillStyle=col;ctx.fillRect(0,c.height*i/4,c.width,c.height/4);
    });
    return c.toDataURL().split(",")[1];
  });
  await $("#ps-file-open").setInputFiles({name:"project.png",mimeType:"image/png",buffer:Buffer.from(pic,"base64")});
  await page.waitForFunction(()=>document.querySelector("#ps-display").width===2190);
  const key=async k=>{await page.keyboard.press("Control+"+k);await wait(100)};
  const sample=async()=>$("#ps-view").evaluate(c=>[1,3,5,7].map(n=>
    Array.from(c.getContext("2d").getImageData(c.width>>1,Math.floor(c.height*n/8),1,1).data)));
  await wait(250);await click("#ps-zoom-fit");await wait(350);
  const base=await sample();
  assert.ok(base[0][3]===255&&base[1][3]>120&&base[2][3]>55&&base[3][3]===0,JSON.stringify(base));
  const projected=(colors,channel)=>colors.map(pixel=>[pixel[channel],pixel[channel],pixel[channel],pixel[3]]);
  await key("3");const active=await $("#ps-app").getAttribute("data-channel-renderer");
  console.log("channel preview",active);
  if(process.env.PS_REQUIRE_GPU==="1")assert.equal(active,"webgl2");
  if(process.env.PS_NO_WEBGL==="1")assert.equal(active,"canvas2d");
  assert.deepEqual(await sample(),projected(base,0));
  await key("4");assert.deepEqual(await sample(),projected(base,1));
  await key("5");assert.deepEqual(await sample(),projected(base,2));
  const measure=()=>ev(()=>{
    window.largeReads=0;window.channelUploads=0;
    const view=document.getElementById("ps-view"),start=performance.now();
    let switches=0;
    for(let i=0;i<18;i++){
      const digit=String(3+i%3);
      document.dispatchEvent(new KeyboardEvent("keydown",{key:digit,code:"Digit"+digit,ctrlKey:true,bubbles:true,cancelable:true}));
      if(document.querySelector(".ps-channel-row.is-active")?.dataset.channel==="rgb"[i%3])switches++;
    }
    const end=performance.now();
    // Synchronize once before stopping the timer, never during a channel swap.
    view.getContext("2d").getImageData(0,0,1,1);
    return {switches,reads:window.largeReads,uploads:window.channelUploads,w:view.width,h:view.height,submit:Math.round(end-start),elapsed:Math.round(performance.now()-start)};
  });
  const timings=[];
  for(let i=0;i<3;i++){timings.push(await measure());await wait(80)}
  console.log("18 swaps",JSON.stringify(timings));
  for(const stats of timings)assert.equal(stats.switches,18);
  if(active==="webgl2")for(const stats of timings){assert.equal(stats.reads,0);assert.equal(stats.uploads,0)}
  await key("3");
  await click('.ps-channel-row[data-channel="g"] .ps-channel-eye');
  await wait(110);assert.deepEqual(await sample(),base.map(v=>[v[0],v[1],0,v[3]]));
  await key("4");await key("i");
  const changed=await sample();
  assert.ok(Math.abs(changed[0][0]-(255-base[0][1]))<2,"Updated preview must not reuse the texture from before editing");
  await key("z");assert.deepEqual(await sample(),projected(base,1));
  if(active==="webgl2"){
    const lost=await ev(()=>{
      const gl=document.querySelector(".ps-drag-preview").getContext("webgl2");
      const ext=gl.getExtension("WEBGL_lose_context");if(!ext)return false;
      window.restoreProjection=()=>ext.restoreContext();ext.loseContext();return true;
    });
    if(lost){
      await wait(150);await key("3");
      assert.equal(await $("#ps-app").getAttribute("data-channel-renderer"),"canvas2d");
      assert.deepEqual(await sample(),projected(base,0));
      await ev(()=>window.restoreProjection());await wait(320);await key("5");
      assert.equal(await $("#ps-app").getAttribute("data-channel-renderer"),"webgl2");
      assert.deepEqual(await sample(),projected(base,2));
    }
  }
  await key("2");assert.deepEqual(await sample(),base);
  const host=$(".ps-drag-preview");if(await host.count())assert.ok(await host.evaluate(c=>c.width<=1||c.width===300));
  await key("4");
  if(active==="webgl2"){
    await click('[data-menu="edit"]');
    await click('.ps-menu-drop[data-active-menu="edit"] button[title="首选项"]');
    await click('.ps-submenu-drop button[title="性能…"]');await wait(90);
    await $("#ps-pref-gpu").uncheck();await wait(100);
    assert.ok(await host.evaluate(c=>c.width===1&&c.height===1),"disabling GPU should release the channel projection");
    await page.keyboard.press("Escape");await wait(150);
    await key("3");assert.deepEqual(await sample(),projected(base,0));
    assert.equal(await $("#ps-app").getAttribute("data-channel-renderer"),"webgl2");
  }
  page.once("dialog",dialog=>dialog.accept());
  await click(".ps-doc-tab .ps-doc-close");await wait(150);
  assert.equal(await $(".ps-doc-tab").count(),0);
  assert.equal(await $("#ps-app").getAttribute("data-channel-renderer"),null);
  if(active==="webgl2")assert.ok(await host.evaluate(c=>c.width===1&&c.height===1));
  console.log("PASS full view, exact RGB, two channels, alpha, editing, undo, context fallback and release");
});