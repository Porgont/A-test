// Synthetic RGBA only. Exercise the real document switcher, including
// cached previews of inactive windows, without reading the app's model.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {workspace} from "./ps-workspace-page.mjs";

await workspace(async({page,$,go,ev,wait,click,drag})=>{
  await page.addInitScript(()=>localStorage.setItem("pugua.ps.autosave.enabled","0"));
  await go(1640,1060);
  const width=480,height=288;
  const open=async(name,colors)=>{
    const data=await ev(([width,height,colors])=>{
      const c=document.createElement("canvas");c.width=width;c.height=height;
      const ctx=c.getContext("2d");
      colors.forEach((rgba,i)=>{
        ctx.fillStyle="rgba("+rgba.join(",")+")";
        ctx.fillRect(i*width/3,0,width/3,height);
      });
      return c.toDataURL().split(",")[1];
    },[width,height,colors]);
    await $("#ps-file-open").setInputFiles({name:name+".png",mimeType:"image/png",buffer:Buffer.from(data,"base64")});
    await page.waitForFunction(name=>document.querySelector("#ps-doc-name")?.innerText.includes(name),name);
    await wait(180);
  };
  const key=async k=>{await page.keyboard.press(k);await wait(115)};
  const choose=async selector=>{await click(selector);await wait(140)};
  const arrange=async title=>{
    await click('[data-menu="window"]');
    await click('.ps-menu-drop[data-active-menu="window"] button[title="排列"]');
    await choose(title==="new"?'.ps-submenu-drop button[title$="新建窗口"]':'.ps-submenu-drop button[title="'+title+'"]');
  };
  const win=".ps-dv-window:not([hidden])",other=win+":not(.is-active)";
  const current=()=>$(".ps-channel-row.is-active").getAttribute("data-channel");
  const pixel=(sel="#ps-display")=>$(sel).first().evaluate(c=>
    [...c.getContext("2d").getImageData(c.width>>1,c.height>>1,1,1).data]);
  const paired=async expected=>{
    assert.deepEqual(await pixel("#ps-view"),expected,"active projection");
    assert.deepEqual(await pixel(other+" .ps-dv-image"),expected,"sibling projection");
  };
  const gray=([r,g,b,a],i)=>{const v=[r,g,b][i];return [v,v,v,a]};
  const eye=id=>choose('.ps-channel-row[data-channel="'+id+'"] .ps-channel-eye');
  const mark=async(x=240,fill=false)=>{
    const b=await $("#ps-display").boundingBox(),px=t=>b.x+t*b.width/width,y=b.y+b.height/2;
    if(fill){await page.mouse.click(px(x),y);await wait(130)}
    else await drag(px(x-24),y,px(x+24),y);
  };
  // The encoded and decoded premultiplied RGB values may differ. Save
  // the actual decoded pixels before the first edit as our baseline.
  const save=()=>$("#ps-display").evaluate(c=>{
    window.qaBase=c.getContext("2d").getImageData(0,0,c.width,c.height).data;
  });
  const changes=()=>$("#ps-display").evaluate(c=>{
    const now=c.getContext("2d").getImageData(0,0,c.width,c.height).data,count=[0,0,0,0];
    for(let i=0;i<now.length;i++)if(now[i]!==window.qaBase[i])count[i%4]++;
    return count;
  });
  const clean=async()=>assert.deepEqual(await changes(),[0,0,0,0]);
  const changedOnly=async ch=>{
    const n=await changes();
    assert.ok(n[ch]>30,"no meaningful edit "+JSON.stringify(n));
    assert.deepEqual(n.filter((_,i)=>i!==ch),[0,0,0],"leak into a different channel or alpha");
    return n;
  };
  const verifyPng=async()=>{
    await click("#ps-export-btn");await $("#ps-export-as-dialog").waitFor();
    await $("#ps-expas-fmt").selectOption("image/png");
    const pending=page.waitForEvent("download");await click("#ps-expas-go");
    const bytes=await readFile(await (await pending).path());
    const identical=await ev(async encoded=>{
      const img=new Image();img.src="data:image/png;base64,"+encoded;await img.decode();
      const src=document.querySelector("#ps-display"),c=document.createElement("canvas");
      c.width=img.width;c.height=img.height;
      if(c.width!==src.width||c.height!==src.height)return false;
      c.getContext("2d").drawImage(img,0,0);
      const pixels=canvas=>canvas.getContext("2d").getImageData(0,0,c.width,c.height).data;
      const expected=pixels(src);return pixels(c).every((v,i)=>v===expected[i]);
    },bytes.toString("base64"));
    assert.ok(identical,"PNG does not match the complete RGBA composite");
    await wait(135);
  };

  await open("orange",[[184,44,132,1],[214,91,41,.5],[213,48,161,.25]]);
  await save();
  const original=await pixel();assert.equal(original[3],128);
  for(const [ch,tool,x] of [[0,"b",400],[1,"n",240],[2,"b",245],[0,"e",236],[2,"g",390],[1,"Control+i"]]){
    await key("Control+"+(ch+3));await key(tool);
    if(tool!=="Control+i")await mark(x,tool==="g");
    await changedOnly(ch);
    await key("Control+z");await clean();assert.equal(await current(),"rgb"[ch]);
  }
  // Restore the original layer underneath a hidden copy. The selected
  // channel remains the target after switching to the Layers panel.
  await key("Control+j");await choose('[data-layer-tab="layers"]');
  await choose(".ps-layer-item:not(.is-active) .ps-layer-name-row");
  await choose(".ps-layer-item:not(.is-active) .ps-layer-eye");await clean();
  await key("b");await mark();await changedOnly(1);
  await key("Control+2");await key("Control+z");await clean();
  assert.deepEqual(await pixel("#ps-view"),original);
  console.log("PASS single-channel tools, layer changes and undo preserve other RGBA components");

  await key("Control+3");await arrange("new");await paired(gray(original,0));
  await eye("g");await paired([original[0],original[1],0,original[3]]);
  await eye("r");await paired(gray(original,1));
  await eye("g");await paired([0,0,0,0]);
  await key("Control+2");await paired(original);await clean();

  const history=async()=>{
    if(await $("#ps-snap-new").isVisible())return;
    if(await $('[data-layer-tab="history"]').isVisible())return choose('[data-layer-tab="history"]');
    await click('[data-menu="window"]');
    await $('.ps-menu-drop[data-active-menu="window"] button').filter({hasText:"历史记录"}).first().click();
    await wait(150);
  };
  await key("Control+3");await history();await click("#ps-snap-new");
  await key("Control+4");await paired(gray(original,1));
  await key("b");await mark();const edited=await pixel(),count=await changedOnly(1);
  assert.notEqual(edited[1],original[1]);await paired(gray(edited,1));
  await verifyPng();
  await choose(other+" .ps-dv-title");await paired(gray(edited,1));
  await history();await choose("#ps-snap-list button");await clean();
  await paired(gray(original,0));await key("Control+z");
  assert.deepEqual(await changes(),count);assert.deepEqual(await pixel(),edited);
  await key("Control+y");await clean();
  await key("Control+z");await key("Control+z");await clean();
  await key("Control+5");await paired(gray(original,2));
  console.log("PASS linked projection, all channels hidden, snapshot, undo and full-color PNG export");

  const prompts=[];
  page.on("dialog",d=>{prompts.push(d.message());return d.dismiss()});
  await open("blue",[[42,216,53,1],[82,173,216,.75],[110,178,210,.25]]);
  const blue=await pixel();
  await arrange("三联垂直");assert.equal(await $(win).count(),3);
  await key("Control+4");await arrange("在窗口中浮动");
  const parked=other+" .ps-dv-image";
  assert.equal(await $(parked).count(),2);
  for(const c of await $(parked).all()){
    assert.deepEqual(await c.evaluate(c=>[...c.getContext("2d").getImageData(c.width>>1,c.height>>1,1,1).data]),gray(original,2));
  }
  await choose(".ps-doc-tab b");await clean();assert.equal(await current(),"b");
  assert.deepEqual(await pixel(other+".is-floating .ps-dv-image"),gray(blue,1));
  await choose(other+".is-floating .ps-dv-title");
  assert.equal(await current(),"g");assert.deepEqual(await pixel(),blue);
  await arrange("将所有内容合并到选项卡中");
  assert.equal(await $(win).count(),0);assert.equal(await $(".ps-doc-tab").count(),3);
  await choose(".ps-doc-tab .ps-doc-close");
  assert.equal(await $(".ps-doc-tab").count(),2);assert.equal(prompts.length,0);
  await choose(".ps-doc-tab .ps-doc-close");
  assert.equal(prompts.length,1);assert.match(prompts[0],/orange\.png/);
  assert.equal(await $(".ps-doc-tab").count(),2);assert.deepEqual(await pixel(),blue);
  await choose(".ps-doc-tab b");await clean();assert.equal(await current(),"b");
  assert.deepEqual(await pixel("#ps-view"),gray(original,2));
  console.log("PASS floating and tiled documents retain separate channel state and protect last dirty tab");
});
