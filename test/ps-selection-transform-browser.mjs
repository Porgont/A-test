// Use sparse, asymmetric pixels to distinguish the selection, layer and canvas pivots.
import assert from "node:assert/strict";
import {workspace} from "./ps-workspace-page.mjs";
await workspace(async({go,page,$,click,ev,wait,drag})=>{
  await page.addInitScript(()=>localStorage.setItem("pugua.ps.autosave.enabled","0"));
  await go(1480,970);
  const open=async mode=>{
    const png=await ev(mode=>{
      const c=document.createElement("canvas");c.width=160;c.height=100;
      const g=c.getContext("2d");
      if(mode==="sparse"){
        g.fillStyle="#de1234";g.fillRect(20,40,8,20);
        g.fillStyle="#1234ef";g.fillRect(100,40,10,20);
      }else{
        g.fillStyle="#1234ef";
        if(mode==="alpha")g.globalAlpha=128/255;
        g.fillRect(0,0,c.width,c.height);
      }
      return c.toDataURL().split(",")[1];
    },mode);
    await $("#ps-file-open").setInputFiles({name:mode+".png",mimeType:"image/png",buffer:Buffer.from(png,"base64")});
    await page.waitForFunction(()=>document.querySelector("#ps-display").width===160);
    await wait(200);
    page.once("dialog",d=>d.accept("200"));
    await $("#ps-zoom-read").evaluate(b=>b.click());await wait(110);
  };
  const key=async k=>{await page.keyboard.press(k);await wait(90)};
  const pixel=(x,y=50)=>$("#ps-display").evaluate((c,[x,y])=>[...c.getContext("2d").getImageData(x,y,1,1).data],[x,y]);
  const box=async(x=10,y=20,right=74,bottom=80)=>{
    await click('#ps-tools .ps-tool[data-tool="select"]');
    const b=await $("#ps-display").boundingBox();
    await drag(b.x+2*x,b.y+2*y,b.x+2*right,b.y+2*bottom);
  };
  const command=async title=>{
    await click('[data-menu="edit"]');
    await click('.ps-menu-drop[data-active-menu="edit"] button[title="变换"]');
    await click('.ps-submenu-drop button[title="'+title+'"]');await wait(140);
  };
  const color=(id,value)=>$(id).evaluate((el,v)=>{
    el.value=v;for(const name of ["input","change"])el.dispatchEvent(new Event(name,{bubbles:true}));
    el.blur();
  },value);
  const red=[222,18,52,255],blue=[18,52,239,255],clear=[0,0,0,0],bg=[255,34,0,255];
  await open("sparse");await box();await command("水平翻转");
  assert.deepEqual(await pixel(20),clear);assert.deepEqual(await pixel(59),red);
  assert.deepEqual(await pixel(100),blue,"unselected pixels must not move");
  await key("Control+z");assert.deepEqual(await pixel(20),red);
  await key("Control+Shift+z");assert.deepEqual(await pixel(59),red);
  await key("Control+z");await command("顺时针 90°");
  assert.deepEqual(await pixel(42,31),red);assert.deepEqual(await pixel(100),blue);
  await key("Control+z");await key("Control+d");await command("水平翻转");
  assert.deepEqual(await pixel(20),blue);assert.deepEqual(await pixel(109),red);
  await key("Control+z");await click("#ps-lock-pos");await command("水平翻转");
  assert.deepEqual(await pixel(20),red);await box();await command("水平翻转");assert.deepEqual(await pixel(20),red);
  console.log("PASS selection and layer pivots, position lock, undo and redo");

  await open("opaque");await color("#ps-bg-color","#ff2200");await box();
  for(const k of ["Delete","Control+x","Shift+ArrowRight"]){
    if(k==="Shift+ArrowRight")await key("v");
    await key(k);assert.deepEqual(await pixel(14),bg,k);assert.deepEqual(await pixel(120),blue);
    await key("Control+z");assert.deepEqual(await pixel(14),blue);
  }
  await key("Control+Shift+j");await $("#ps-layer-list .ps-layer-eye").first().click();
  assert.deepEqual(await pixel(14),bg);
  console.log("PASS opaque background after delete, cut, nudge and layer via cut");

  await open("alpha");await click("#ps-alpha");await box();await key("v");await key("Shift+ArrowRight");
  for(const x of [14,25,79])assert.equal((await pixel(x))[3],128);
  await key("Control+x");assert.equal((await pixel(14))[3],128);
  await key("Control+z");await key("Control+d");await click("#ps-alpha");
  await click("#ps-layer-mask");await box(20,40,36,60);
  await color("#ps-fg-color","#808080");await key("Alt+Backspace");assert.equal((await pixel(22))[3],64);
  await color("#ps-fg-color","#000000");await key("Alt+Backspace");assert.equal((await pixel(22))[3],0);
  await key("v");await key("Shift+ArrowRight");assert.equal((await pixel(41))[3],0);
  await key("Control+z");assert.equal((await pixel(41))[3],128);
  await key("Control+d");await box();await command("水平翻转");
  assert.equal((await pixel(22))[3],128);assert.equal((await pixel(62))[3],0);
  console.log("PASS alpha lock, mask fill, black mask nudge and mask flip");
  await key("Control+i");
  assert.equal((await pixel(22))[3],0);assert.equal((await pixel(62))[3],128);
  assert.equal((await pixel(120))[3],128,"invert must respect the selection");
  const fill=async (choice,opacity)=>{
    await key("Shift+F5");await $("#ps-fill-content").selectOption(choice);
    await $("#ps-fill-opacity").evaluate((el,value)=>{el.value=value;el.dispatchEvent(new Event("input"))},opacity);
    await click("#ps-fill-ok");await wait(95);
  };
  await fill("black",0);assert.equal((await pixel(62))[3],128,"0% must not act like 100%");
  await fill("gray50",100);assert.equal((await pixel(62))[3],64);
  await fill("white",100);assert.equal((await pixel(62))[3],128);
  assert.deepEqual(await pixel(22),await pixel(120),"mask operations must leave RGB untouched");
  await color("#ps-fg-color","#000000");await click('#ps-tools .ps-tool[data-tool="fill"]');
  const r=await $("#ps-display").boundingBox();
  await page.mouse.click(r.x+2*60,r.y+2*50);await wait(120);
  assert.equal((await pixel(62))[3],0);assert.equal((await pixel(120))[3],128);
  await key("Control+z");await key("Control+d");await key("d");
  await click('#ps-tools .ps-tool[data-tool="gradient"]');
  await drag(r.x+24,r.y+100,r.x+280,r.y+100);
  assert.ok((await pixel(22))[3]<20&&(await pixel(120))[3]>95,"mask gradient must run from hidden to visible");
  console.log("PASS mask inversion, modal fill, zero opacity, bucket and gradient");
});
