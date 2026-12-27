// The composite is the authoritative image. Solo-channel previews never replace it.
import assert from "node:assert/strict";
import {workspace} from "./ps-workspace-page.mjs";
await workspace(async({go,page,$,click,ev,wait})=>{
  await go(1440,930);
  const png=await ev(()=>{
    const c=document.createElement("canvas");c.width=480;c.height=288;
    const ctx=c.getContext("2d");
    ctx.fillStyle="rgb(192,119,67)";ctx.fillRect(0,0,c.width,c.height);
    ctx.fillStyle="rgb(192,60,187)";ctx.fillRect(265,0,215,c.height);
    return c.toDataURL().split(",")[1];
  });
  await $("#ps-file-open").setInputFiles({name:"individual-channels.png",mimeType:"image/png",buffer:Buffer.from(png,"base64")});
  await page.waitForFunction(()=>document.querySelector("#ps-display").width===480);await wait(180);
  const key=async k=>{await page.keyboard.press("Control+"+k);await wait(145)};
  const pixel=(x=143,y=144)=>ev(([x,y])=>[...document.querySelector("#ps-display").getContext("2d").getImageData(x,y,1,1).data],[x,y]);
  const verify=ch=>ev(ch=>{
    const c=document.querySelector("#ps-display");
    const a=c.getContext("2d").getImageData(0,0,480,288).data;let changes=0;
    for(let x=0;x<480;x++){
      const orig=x<265?[192,119,67,255]:[192,60,187,255];
      for(let y=0;y<288;y++)for(let k=0;k<4;k++)if(a[(y*480+x)*4+k]!==orig[k]){
        if(k!==ch)return {x,y,k,v:a[(y*480+x)*4+k]};
        changes++;
      }
    }
    return {changes};
  },ch);
  const mark=async x=>{
    const b=await $("#ps-display").boundingBox();
    const p=u=>b.x+u*b.width/480;
    await page.mouse.move(p(x-50),b.y+b.height/2);await page.mouse.down();
    await page.mouse.move(p(x+50),b.y+b.height/2,{steps:11});await page.mouse.up();await wait(175);
  };
  for(const [ch,tool] of [[0,"brush"],[1,"pencil"],[2,"brush"]]){
    await key(String(ch+3));
    await page.keyboard.press(tool==="pencil"?"n":"b");await mark(143);
    const res=await verify(ch);
    assert.ok(res.changes>60,tool+" changed a different component or no pixels "+JSON.stringify(res));
    const mid=async()=>Promise.all([141,142,143,144,145,146].map(y=>pixel(143,y)));
    const band=await mid(),after=band.find(px=>px[ch]<[192,119,67][ch]);
    assert.ok(after,"No ink at the center of the stroke "+JSON.stringify(band));
    await key("2");assert.deepEqual(await mid(),band);
    await key("z");assert.deepEqual(await verify(-1),{changes:0});
    await key("y");assert.deepEqual(await mid(),band);
    await key("z");assert.deepEqual(await verify(-1),{changes:0});
    console.log("PASS channel ink",ch,tool,res.changes,after);
  }
  // Both regions have red=192 but very different green/blue.
  await key("3");await click('[data-tool="fill"]');
  const b=await $("#ps-display").boundingBox();await page.mouse.click(b.x+b.width*.2,b.y+b.height*.3);await wait(100);
  assert.deepEqual(await pixel(100),[0,119,67,255]);
  assert.deepEqual(await pixel(310),[0,60,187,255]);
  assert.deepEqual(await verify(0),{changes:480*288});
  await key("z");assert.deepEqual(await verify(-1),{changes:0});
  await key("4");await click('[data-menu="filter"]');
  await $(".ps-menu-drop button[aria-haspopup=menu]").filter({has:page.getByText("模糊",{exact:true})}).click();
  await $(".ps-submenu-drop button").filter({hasText:"高斯模糊"}).first().click();await wait(200);
  if(await $("#ps-blur-fallback-dialog").isVisible())await $("#ps-blur-fallback-dialog [data-bf-ok]").click();
  await $("#ps-filter-ok").click();await wait(180);
  const res=await verify(1);assert.ok(res.changes,JSON.stringify(res));
  await key("2");await key("z");assert.deepEqual(await verify(-1),{changes:0});
  console.log("PASS channel flood tolerance uses just the selected component, filter preserves other channels");
});
