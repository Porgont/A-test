// The same two glyphs, type size, weight and document dimensions as the
// large-photo layout. Fulfil font requests from the in-repo originals.
import {workspace} from "./ps-workspace-page.mjs";
import {fileURLToPath} from "node:url";
import assert from "node:assert/strict";
await workspace(async({page,go,mk,click,ev,$,wait})=>{
  await page.addInitScript(()=>localStorage.setItem("pugua.ps.autosave.enabled","0"));
  await page.route(/\/assets\/ps-fonts\/HarmonyOS_Sans_SC_(Regular|Black)\.ttf$/,route=>{
    const name=new URL(route.request().url()).pathname.split("/").at(-1);
    return route.fulfill({path:fileURLToPath(new URL("../assets/ps-fonts/"+name,import.meta.url)),headers:{"access-control-allow-origin":"*"}});
  });
  const snap=async name=>{if(process.env.PS_PANEL_SUMMARY)await page.screenshot({path:process.env.PS_PANEL_SUMMARY+"/"+name+".png"})};
  const key=k=>page.keyboard.press(k);
  await go(1660,1070);await mk(5712,4284);await click("#ps-zoom-fit");await wait(180);
  const display=$("#ps-display"),stage=()=>display.boundingBox();
  await key("h");
  const b=await stage(),ox=b.x+b.width/2,oy=b.y+b.height/2;
  await page.mouse.move(ox,oy);await wait(100);
  await ev(()=>{
    const d=CanvasRenderingContext2D.prototype,draw=d.drawImage,read=d.getImageData;
    const counts={view:0,large:0,reads:0};
    d.drawImage=function(...args){
      if(this.canvas.id==="ps-view")counts.view++;
      if((args[0].width||0)*(args[0].height||0)>8000000)counts.large++;
      return draw.apply(this,args);
    };
    d.getImageData=function(...args){counts.reads++;return read.apply(this,args)};
    window.stopPanCheck=()=>{d.drawImage=draw;d.getImageData=read;return counts};
  });
  await page.mouse.down();await page.mouse.move(ox+98,oy-48,{steps:32});await page.mouse.up();await wait(90);
  const counts=await ev(()=>window.stopPanCheck()),to=await stage();
  assert.ok(Math.abs(to.x-b.x-98)<1.1&&Math.abs(to.y-b.y+48)<1.1,JSON.stringify({b,to}));
  assert.deepEqual(counts,{view:0,large:0,reads:0});
  console.log("PASS main canvas, 32 pan moves",counts);
  await click("#ps-zoom-fit");await key("t");await wait(100);
  const r=await stage();
  // A point layer starts left aligned. Centering it after changing the
  // size keeps the previous line midpoint (approximately +1200 px).
  await page.mouse.click(r.x+r.width*(.5-1200/5712),r.y+r.height*.4);
  const input=$(".ps-text-editor textarea");
  await input.waitFor();await input.focus();await page.keyboard.insertText("孝陵");await input.press("Control+a");
  await $("#ps-tf-weight").selectOption("900");
  await page.waitForFunction(()=>[...document.fonts].some(f=>f.weight==="900"&&f.status==="loaded"));
  await wait(150);
  await input.press("Control+a");await $("#ps-tf-size").fill("1200");await key("Enter");
  await click("[data-tf-align=center]");await wait(190);
  assert.equal(await $("#ps-tf-weight").inputValue(),"900");
  const set=async v=>{
    await click("[data-tf-pop=char]");await $(".ps-text-pop select[data-spacing=tracking]").selectOption(v);
    await key("Escape");await wait(180);
  };
  const bounds=()=>display.evaluate(c=>{
    const p=c.getContext("2d").getImageData(560,950,4592,2700).data;
    const ranges=[[6000,0],[6000,0]];let top=4284,bottom=0;
    for(let i=0;i<p.length;i+=4)if(p[i+3]>200&&p[i]<90){
      const x=(i>>2)%4592+560,r=ranges[+(x>2856)];
      r[0]=Math.min(r[0],x);r[1]=Math.max(r[1],x);
      const y=950+Math.floor((i>>2)/4592);
      if(y<top)top=y;bottom=y;
    }
    return [...ranges.flat(),top,bottom];
  });
  await set("50");const a=await bounds();await set("250");const z=await bounds();await snap("large-title");
  assert.ok(a[3]-a[0]>1900,JSON.stringify({a,z}));
  for(let i=0;i<=3;i++)assert.ok(Math.abs(z[i]-a[i]-(i<2?-100:100))<3,JSON.stringify({a,z}));
  console.log("PASS 1200 px Black tracking at 50 and 250",a,z);
  await click("[data-tf-pop=more]");await click('[data-tf-act="warp"]');
  await click("#ps-warp-style");await click('[data-warp-style="arch"]');await wait(160);
  const frames=await ev(async()=>{
    const c=CanvasRenderingContext2D.prototype,g=WebGL2RenderingContext.prototype;
    const read=c.getImageData,tex=g.texImage2D,paint=g.drawElements;
    const stat={read:0,upload:0,draw:0,ms:0};
    c.getImageData=function(...a){if(a[2]*a[3]>1000000)stat.read++;return read.apply(this,a)};
    g.texImage2D=function(...a){stat.upload++;return tex.apply(this,a)};
    g.drawElements=function(...a){stat.draw++;return paint.apply(this,a)};
    const el=document.getElementById("ps-warp-bend"),start=performance.now();
    for(let v=31;v<=70;v+=3){
      el.value=String(v);el.dispatchEvent(new Event("input",{bubbles:true}));
      await new Promise(requestAnimationFrame);
    }
    stat.ms=Math.round(performance.now()-start);
    c.getImageData=read;g.texImage2D=tex;g.drawElements=paint;
    stat.renderer=document.getElementById("ps-app").dataset.warpRenderer;
    return stat;
  });
  if(process.env.PS_TEST_GPU==="1"){
    assert.equal(frames.renderer,"webgl2");assert.equal(frames.draw,14);
    assert.equal(frames.read,0);assert.equal(frames.upload,0);
  }
  await snap("large-warp");
  const preview=await bounds();
  await click("#ps-xf-ok");await wait(160);
  const done=await bounds();assert.notDeepEqual(done,z);
  for(let i=0;i<6;i++)assert.ok(Math.abs(preview[i]-done[i])<7,JSON.stringify({preview,done}));
  console.log("PASS cached warp mesh",frames,"preview and committed bounds",preview,done);
  await key("Control+z");await wait(100);assert.deepEqual(await bounds(),z);
  await key("Control+y");await wait(100);assert.deepEqual(await bounds(),done);
});
