import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {workspace} from "./ps-workspace-page.mjs";

await workspace(async({page,$,ev,go,wait,click})=>{
  await go(1440,940);
  const colors=[[238,31,96],[21,188,74],[5,83,211]];
  const png=await ev(values=>{
    const c=document.createElement("canvas");c.width=300;c.height=150;
    const ctx=c.getContext("2d");
    values.forEach((rgb,k)=>{ctx.fillStyle="rgb("+rgb.join(",")+")";ctx.fillRect(k*100,0,100,150)});
    return c.toDataURL().split(",")[1];
  },colors);
  await $("#ps-file-open").setInputFiles({name:"channels.png",mimeType:"image/png",buffer:Buffer.from(png,"base64")});
  await page.waitForFunction(()=>document.querySelector("#ps-display").width===300);
  await wait(140);
  const samples=selector=>$(selector).evaluate(c=>{
    const ctx=c.getContext("2d");
    return [1,3,5].map(x=>[...ctx.getImageData(Math.floor(c.width*x/6),Math.floor(c.height/2),1,1).data].slice(0,3));
  });
  const key=async k=>{await page.keyboard.press("Control+"+k);await wait(90)};
  const gray=values=>values.map(v=>[v,v,v]);
  const channel=i=>gray(colors.map(c=>c[i]));
  const row=id=>'.ps-channel-row[data-channel="'+id+'"]';
  const thumb=id=>samples(row(id)+" canvas"),view=()=>samples("#ps-view"),composite=()=>samples("#ps-display");
  const menu=async name=>{
    await click('[data-active-panel="channels"] .ps-ws-options');
    await $(".ps-ws-menu").getByText(name,{exact:true}).click();await wait(90);
  };
  const convert=async space=>{
    await click("#ps-color-status");await $("#ps-color-space").selectOption(space);
    if(!await $("#ps-color-depth").isDisabled())await $("#ps-color-depth").selectOption(space==="bitmap"?"1":"8");
    await click("#ps-color-apply");await wait(160);
  };

  await key("2");
  assert.equal(await $(".ps-channel-row").count(),4);
  assert.deepEqual(await thumb("rgb"),colors);
  for(const [i,id] of ["r","g","b"].entries()){
    await key(String(i+3));
    assert.equal(await $(".ps-channel-row.is-active").getAttribute("data-channel"),id);
    assert.deepEqual(await thumb(id),channel(i),id+" thumbnail");
    assert.deepEqual(await view(),channel(i),id+" solo");
    assert.deepEqual(await composite(),colors,"Solo must not overwrite the composite");
    assert.deepEqual(await thumb("rgb"),colors,"RGB thumb stays in color");
  }
  await click(row("r")+" .ps-channel-eye");
  assert.deepEqual(await view(),colors.map(([r,g,b])=>[r,0,b]));
  await click(row("rgb")+" .ps-channel-eye");
  assert.deepEqual(await view(),colors);
  await click(row("r")+" .ps-channel-eye");
  assert.deepEqual(await view(),colors.map(([r,g,b])=>[0,g,b]));
  await click(row("g")+" .ps-channel-select");
  assert.deepEqual(await view(),channel(1));
  await key("2");assert.deepEqual(await view(),colors);
  console.log("PASS exact RGB split, thumbnails, eyes, Ctrl+2/3/4/5 and composite isolation");

  // Export while viewing just one channel. Decode the PNG bytes again and
  // sample its actual content, rather than assuming the preview is the file.
  await key("3");await click("#ps-export-btn");await $("#ps-export-as-dialog").waitFor();
  await $("#ps-expas-fmt").selectOption("image/png");
  const download=page.waitForEvent("download");await click("#ps-expas-go");
  const bytes=readFileSync(await (await download).path());
  const saved=await ev(async b64=>{
    const img=new Image();img.src="data:image/png;base64,"+b64;await img.decode();
    const c=document.createElement("canvas");c.width=img.width;c.height=img.height;
    const ctx=c.getContext("2d");ctx.drawImage(img,0,0);
    return [50,150,250].map(x=>[...ctx.getImageData(x,75,1,1).data].slice(0,3));
  },bytes.toString("base64"));
  assert.deepEqual(saved,colors);
  assert.deepEqual(await view(),channel(0));
  console.log("PASS PNG export contains all components during solo view");

  await menu("浮动面板");
  assert.equal(await $(".ps-ws-window .ps-channel-row").count(),4);
  await menu("复制通道");
  const alpha=await $(".ps-channel-row.is-active").getAttribute("data-channel");
  assert.ok(alpha.startsWith("a"));assert.deepEqual(await view(),channel(0));
  assert.deepEqual(await thumb(alpha),channel(0));
  page.once("dialog",d=>d.accept("My mask"));
  await $(row(alpha)+" .ps-channel-name").dblclick();await wait(130);
  assert.equal(await $(row(alpha)+" b").textContent(),"My mask");
  await click("#ps-ch-load");await wait(70);
  await click("#ps-ch-store");await wait(70);
  assert.equal(await $(".ps-channel-row").count(),6);
  assert.deepEqual(await view(),channel(0),"Restored selection must retain channel values");
  await click("#ps-ch-del");assert.equal(await $(".ps-channel-row").count(),5);
  await key("z");assert.equal(await $(".ps-channel-row").count(),6);
  assert.deepEqual(await view(),channel(0),"Undo restores active alpha preview");
  await key("y");assert.equal(await $(".ps-channel-row").count(),5);
  await key("2");assert.deepEqual(await view(),colors);
  await menu("停靠面板");await key("d");
  console.log("PASS floating panel, duplicate and rename, Alpha selection, delete, undo and redo");

  await key("4");
  const save=async()=>{
    await click("#ps-export-btn");await click("#ps-expas-proj-btn");
    const download=page.waitForEvent("download");
    await click("#ps-export-confirm");await click("#ps-preflight-dialog [data-pf-go]");
    const bytes=readFileSync(await (await download).path());await wait(90);return bytes;
  };
  const open=async(n,buffer)=>{
    await $("#ps-file-open").setInputFiles({name:"multi-"+n+".pugua-ps.json",buffer,mimeType:"application/json"});
    await page.waitForFunction(n=>document.querySelectorAll(".ps-doc-tab").length===n,n);await wait(170);
  };
  const first=JSON.parse(await save());
  const topData=await ev(()=>{
    const c=document.createElement("canvas");c.width=300;c.height=150;
    const ctx=c.getContext("2d");ctx.fillStyle="rgb(73,99,86)";ctx.fillRect(100,0,100,150);
    return c.toDataURL();
  });
  first.layers.push({...first.layers[0],id:888,name:"Top",background:false,pixelLock:false,lockPos:false,data:topData});
  await open(2,Buffer.from(JSON.stringify(first)));
  const combined=[colors[0],[73,99,86],colors[2]],blue=gray(combined.map(rgb=>rgb[2]));
  assert.deepEqual(await view(),combined);
  await key("5");await menu("浮动面板");
  if(!await $(".ps-layer-item .main-thumb").last().isVisible()){await page.keyboard.press("F7");await wait(120)}
  await $(".ps-layer-item .main-thumb").last().click();await wait(120);
  assert.deepEqual(await view(),blue);assert.deepEqual(await thumb("b"),blue);
  await $(".ps-layer-item .ps-layer-eye").first().click();await wait(120);
  assert.deepEqual(await view(),channel(2));assert.deepEqual(await thumb("b"),channel(2));
  await key("z");assert.deepEqual(await view(),blue,"Undo preserves solo channel view");
  await key("y");assert.deepEqual(await view(),channel(2));
  const second=await save();assert.deepEqual(await view(),channel(2));
  await open(3,second);assert.deepEqual(await view(),colors,"Project opens in full color");
  await $(".ps-doc-tab").first().click();await wait(150);assert.deepEqual(await view(),channel(1));
  await $(".ps-doc-tab").nth(1).click();await wait(150);assert.deepEqual(await view(),channel(2));
  await $(".ps-doc-tab").last().click();await wait(150);assert.deepEqual(await view(),colors);
  await $(".ps-channel-row").last().locator(".ps-channel-select").click();await wait(90);
  assert.deepEqual(await view(),channel(0),"Saved Alpha still contains the original red channel");
  await menu("停靠面板");await key("2");
  console.log("PASS multilayer composite and thumbnails, undo, project reload and per-tab isolation");

  for(const [space,labels] of [
    ["cmyk",["CMYK","青色","洋红","黄色","黑色"]],
    ["lab",["Lab","明度","a","b"]],
    ["gray",["灰度"]],["indexed",["索引"]],["bitmap",["位图"]]
  ]){
    await convert(space);await key("2");
    const names=await $(".ps-channel-name b").allTextContents();
    assert.deepEqual(names.slice(0,labels.length),labels);
    assert.equal(names.length,labels.length+1,"Alpha survives color conversion");
    const reference=await composite();
    if(space==="cmyk"){
      await key("6");
      assert.deepEqual(await view(),gray(reference.map(rgb=>Math.max(...rgb))),"CMYK key plate");
      await key("3");
      assert.deepEqual(await view(),gray(reference.map(rgb=>Math.round(255*rgb[0]/Math.max(...rgb)))),"CMYK cyan plate");
    }
    if(space==="lab"){
      await key("3");
      const linear=v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4;
      const L=reference.map(rgb=>{
        const [r,g,b]=rgb.map(c=>linear(c/255)),y=.2225045*r+.7168786*g+.0606169*b;
        return Math.round(255*(y>216/24389?116*Math.cbrt(y)-16:24389/27*y)/100);
      });
      assert.deepEqual(await view(),gray(L),"Lab lightness plate");
    }
    await key("2");assert.deepEqual(await view(),reference);
  }
  console.log("PASS CMYK, Lab, grayscale, indexed and bitmap channels");
});
