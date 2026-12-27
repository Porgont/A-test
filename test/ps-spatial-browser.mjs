import assert from "node:assert/strict";
import {resolve} from "node:path";
import {workspace} from "./ps-workspace-page.mjs";
await workspace(async({page,$,ev,go,wait,click,drag})=>{
  await go(1390,880);
  const data=await ev(()=>{
    const c=document.createElement("canvas");c.width=440;c.height=304;
    const p=c.getContext("2d"),g=p.createLinearGradient(0,0,440,260);
    g.addColorStop(0,"#24306d");g.addColorStop(.65,"#2772b4");g.addColorStop(1,"#82e7dd");
    p.fillStyle=g;p.fillRect(0,0,c.width,c.height);p.fillStyle="#f8b43f";p.beginPath();p.arc(220,145,81,0,7);p.fill();
    p.lineWidth=4;p.strokeStyle="#fff";p.beginPath();
    for(let y=34;y<295;y+=19){
      p.moveTo(0,y);p.bezierCurveTo(80,y-60,310,y+80,440,y-18);
    }p.stroke();
    return c.toDataURL().split(",")[1];
  });
  await $("#ps-file-open").setInputFiles({name:"geometry.png",mimeType:"image/png",buffer:Buffer.from(data,"base64")});
  await page.waitForFunction(()=>document.querySelector("#ps-display").width===440);
  await $(".ps-layer-item").first().click();
  const hash=async(selector="#ps-display")=>ev(async selector=>{
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    const c=document.querySelector(selector),b=document.createElement("canvas");b.width=c.width;b.height=c.height;
    const ctx=b.getContext("2d");ctx.drawImage(c,0,0);
    const bytes=ctx.getImageData(0,0,c.width,c.height).data;
    let h=19;for(const n of bytes)h=Math.imul(n^h,16777619);return h;
  },selector);
  // Copy the final presentation surface at 1:1. Drivers may round a value
  // exactly between two 8-bit colors differently during GPU compositing.
  const compareWarp=async(save=false)=>{
    const max=await ev(async save=>{
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
      const src=document.querySelector(".ps-sp-stack canvas:not(.ps-sp-lines):not([hidden])"),c=document.createElement("canvas");
      c.width=src.width;c.height=src.height;
      const cx=c.getContext("2d");cx.drawImage(src,0,0);const p=cx.getImageData(0,0,c.width,c.height).data;
      if(save){window.savedWarp=p;return 0}
      return p.reduce((a,v,i)=>Math.max(a,Math.abs(v-window.savedWarp[i])),0);
    },save);
    assert.ok(max<=(path==="webgl2"?1:0),"warp diverged by "+max);
  };
  const preview=()=>hash(".ps-sp-stack canvas:not(.ps-sp-lines):not([hidden])");
  const dialog=$("#ps-spatial[open]");
  const shot=async name=>{if(process.env.PS_SP_SHOTS)await page.screenshot({path:resolve(process.env.PS_SP_SHOTS,name+".png")})};
  const menu=async name=>{await click('[data-menu="filter"]');await $(".ps-menu-drop button").filter({has:page.getByText(name,{exact:true})}).click()};
  const cmd=key=>click('[data-sp="'+key+'"]'),tool=key=>click('[data-sp-tool="'+key+'"]');
  const hot=async(key,kind)=>{
    await page.keyboard.press(key);await dialog.waitFor();
    assert.equal(await dialog.getAttribute("data-filter"),kind);await wait(120);
  };
  const apply=async()=>{await cmd("apply");await dialog.waitFor({state:"detached"});await wait(110)};
  const undo=async()=>{await page.keyboard.press("Control+z");await wait(120)};
  const at=async(x,y)=>{
    const a=await $(".ps-sp-stack").boundingBox();return [a.x+a.width*x,a.y+a.height*y];
  };
  const draw=async(x,y,u,v)=>drag(...await at(x,y),...await at(u,v));
  const tap=async(x,y)=>page.mouse.click(...await at(x,y));
  const start=await hash();
  await menu("液化…");await dialog.waitFor();await wait(130);
  const path=await dialog.getAttribute("data-backend");
  console.log("Liquify preview",path);
  if(process.env.PS_NO_WEBGL==="1")assert.equal(path,"2d");
  if(process.env.PS_REQUIRE_GPU==="1")assert.equal(path,"webgl2");
  assert.ok(await $('[data-sp="apply"]').isDisabled());
  await draw(.48,.4,.59,.6);const liq=await preview();await compareWarp(true);
  assert.notEqual(liq,start);assert.equal(await hash(),start);
  await undo();assert.equal(await preview(),start);
  await cmd("redo");await compareWarp();
  await cmd("original");assert.equal(await preview(),start);
  await cmd("original");await compareWarp();
  await tool("freeze");await draw(.21,.44,.31,.52);await compareWarp();
  await $("#ps-sp-grid").selectOption("1");await shot("liquify");
  await cmd("plus");await cmd("hand");await draw(.5,.5,.56,.47);await cmd("fit");
  await cmd("cancel");assert.equal(await hash(),start);
  await hot("Control+Shift+x","liquify");
  await draw(.4,.4,.55,.6);await apply();const warp=await hash();
  assert.notEqual(warp,start);await undo();assert.equal(await hash(),start);
  await page.keyboard.press("Control+Alt+f");await wait(180);assert.equal(await hash(),warp);
  await undo();assert.equal(await hash(),start);
  console.log("PASS liquify draw, freeze, undo, redo, zoom, pan, compare, cancel, repeat and history");
  await hot("Control+Alt+v","vanishing");
  assert.ok(await $('[data-sp-tool="paint"]').isDisabled());
  for(const xy of [[.13,.2],[.84,.1],[.93,.85],[.21,.78]])await tap(...xy);
  await tool("source");await tap(.5,.55);await tool("stamp");await draw(.32,.53,.27,.32);
  const stamp=await preview();assert.notEqual(stamp,start);
  await tool("paint");await draw(.69,.45,.54,.66);const painted=await preview();
  assert.notEqual(stamp,painted);await shot("vanishing");
  await apply();assert.equal(await hash(),painted);await undo();assert.equal(await hash(),start);
  await hot("Control+Shift+Alt+a","adaptiveWide");
  await tool("level");const wide=await preview();await draw(.2,.27,.8,.38);
  assert.notEqual(await preview(),wide);await shot("adaptive");
  await apply();assert.notEqual(await hash(),start);await undo();assert.equal(await hash(),start);
  await hot("Control+Shift+r","lensCorrection");
  await draw(.1,.6,.8,.77);assert.notEqual(await $("#ps-sp-angle").inputValue(),"0");
  assert.notEqual(await preview(),start);await cmd("reset");assert.equal(await preview(),start);
  await page.setViewportSize({width:390,height:844});await wait(200);await shot("mobile-lens");
  assert.ok(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth+1&&d.scrollHeight<=d.clientHeight+1));
  await page.keyboard.press("Escape");assert.equal(await hash(),start);
  console.log("PASS four-corner perspective plane, clone, paint, wide-angle constraints, straighten and phone layout");
  await page.setViewportSize({width:1390,height:880});await wait(150);
  await menu("转换为智能滤镜");
  await menu("液化…");await dialog.waitFor();await draw(.45,.34,.58,.53);await apply();
  const first=await hash();assert.notEqual(start,first);
  await click("[data-sf-edit]");await dialog.waitFor();
  assert.ok(!await $('[data-sp="apply"]').isDisabled());
  await draw(.3,.4,.43,.49);await apply();assert.notEqual(first,await hash());
  assert.equal(await $("[data-sf-edit]").count(),1);
  await undo();assert.equal(first,await hash());
  console.log("PASS smart spatial re-edit and rollback");
});
