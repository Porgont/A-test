// Compare every staged GPU ink tile with its framebuffer before it is applied
// to the layer. Only the test harness reads framebuffer pixels.
import {workspace} from "./ps-workspace-page.mjs";
import assert from "node:assert/strict";
await workspace(async({page,$,wait,click,go,mk,ev})=>{
  await page.addInitScript(()=>{
    localStorage.setItem("pugua.ps.autosave.enabled","0");
    if(!window.WebGL2RenderingContext)return;
    const gp=WebGL2RenderingContext.prototype,cp=CanvasRenderingContext2D.prototype;
    const blit=gp.blitFramebuffer,read=gp.readPixels,draw=cp.drawImage;
    const stat=window.staging={copies:0,reads:0,checked:0,paint:0,diff:0,failAt:0,x:0,y:0};
    let tile;
    gp.readPixels=function(...a){
      if(this.canvas.id==="ps-gpu-view")stat.reads++;
      return read.apply(this,a);
    };
    gp.blitFramebuffer=function(...a){
      if(this.canvas.id==="ps-gpu-view"){
        stat.copies++;
        if(stat.copies===stat.failAt)throw new DOMException("Second tile failed","OperationError");
        const w=a[2]-a[0],h=a[3]-a[1],data=new Uint8Array(w*h*4);
        read.call(this,a[0],a[1],w,h,this.RGBA,this.UNSIGNED_BYTE,data);
        tile={w,h,data};
      }
      return blit.apply(this,a);
    };
    cp.drawImage=function(source,...args){
      const result=draw.call(this,source,...args);
      if(source.id!=="ps-gpu-view"||!tile)return result;
      const {w,h,data}=tile;tile=null;
      const [x,y]=args.slice(4,6);
      const pixels=this.getImageData(x,y,w,h).data;
      stat.x=Math.max(stat.x,x);stat.y=Math.max(stat.y,y);
      for(let row=0;row<h;row++)for(let col=0;col<w;col++){
        const i=(row*w+col)*4,j=((h-1-row)*w+col)*4;
        const alpha=pixels[i+3];
        if(alpha)stat.paint++;
        if(alpha!==data[j+3]){stat.diff++;continue}
        for(let n=0;n<3;n++)if(Math.abs(Math.round(pixels[i+n]*alpha/255)-data[j+n])>1)stat.diff++;
      }
      stat.checked++;
      return result;
    };
  });
  await go(1230,830);await mk(2440,1720);
  const key=k=>page.keyboard.press(k);
  await key("b");await wait(70);
  const stroke=async()=>{
    const b=await $("#ps-display").boundingBox();
    await page.mouse.move(b.x+b.width*.08,b.y+b.height*.11);
    await page.mouse.down();await wait(60);
    const live=await $("#ps-app").getAttribute("data-ink-live");
    await page.mouse.move(b.x+b.width*.91,b.y+b.height*.89,{steps:14});
    await page.mouse.up();await wait(140);return live;
  };
  const signature=()=>ev(()=>{
    const c=document.getElementById("ps-display");
    const p=new Uint32Array(c.getContext("2d").getImageData(0,0,c.width,c.height).data.buffer);
    let h=19;
    for(let i=0;i<p.length;i++)h=Math.imul(h^p[i],31);
    return h;
  });
  const original=await signature();
  if(await stroke()!=="1"){
    if(process.env.PS_TEST_GPU==="1")assert.fail("Live WebGL2 unavailable");
    console.log("SKIP no WebGL2 live layer");return;
  }
  const stat=await ev(()=>window.staging);
  assert.ok(stat.copies>=4&&stat.x&&stat.y&&stat.paint>6000,JSON.stringify(stat));
  assert.equal(stat.checked,stat.copies);assert.equal(stat.diff,0);assert.equal(stat.reads,0);
  const result=await signature();assert.notEqual(result,original);
  const undo=async k=>{await key(k);await wait(160);return signature()};
  assert.equal(await undo("Control+z"),original);assert.equal(await undo("Control+y"),result);
  assert.equal(await undo("Control+z"),original);
  console.log("PASS framebuffer vs staged ink, two axes, no application pixel reads",stat);
  await ev(()=>{window.staging.failAt=window.staging.copies+2});
  assert.equal(await stroke(),"1");
  assert.equal(await $("#ps-app").getAttribute("data-ink-renderer"),"canvas2d");
  const replay=await signature();assert.notEqual(replay,original);
  assert.equal(await undo("Control+z"),original);assert.equal(await undo("Control+y"),replay);
  await click('[data-menu="edit"]');
  await click('.ps-menu-drop[data-active-menu="edit"] button[title="首选项"]');
  await click('.ps-submenu-drop button[title="性能…"]');await wait(90);
  await $("#ps-pref-gpu").uncheck();await wait(110);
  assert.equal(await $("#ps-gpu-view").count(),0);
  await key("Escape");await wait(170);
  await key("b");assert.equal(await stroke(),"1");
  assert.equal(await $("#ps-gpu-view").count(),1);
  page.once("dialog",d=>d.accept());await click(".ps-doc-tab .ps-doc-close");await wait(140);
  assert.equal(await $(".ps-doc-tab").count(),0);
  assert.equal(await $("#ps-gpu-view").count(),0);
  console.log("PASS interrupted second tile, single undo, GPU release and recovery");
});
