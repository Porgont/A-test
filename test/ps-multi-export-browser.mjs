// Decode the real PNG downloads in memory. The two layers have different aspect ratios.
import assert from "node:assert/strict";
import {workspace} from "./ps-workspace-page.mjs";

await workspace(async({go,page,$,click,ev,wait,drag})=>{
  await go(1450,949);
  const bytes=await ev(()=>{
    window.exportedPng=[];
    const original=HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click=function(){
      if(!this.download||!this.href.startsWith("blob:"))return original.call(this);
      const name=this.download;
      window.exportedPng.push(fetch(this.href).then(r=>r.blob()).then(async blob=>{
        const bitmap=await createImageBitmap(blob);
        const {width:w,height:h}=bitmap;
        const c=document.createElement("canvas");c.width=w;c.height=h;
        const g=c.getContext("2d");g.drawImage(bitmap,0,0);bitmap.close();
        const sample=x=>[...g.getImageData(x,h>>1,1,1).data];
        return {name,w,h,middle:sample(w>>1),edge:sample(w-2)};
      }));
    };
    const c=document.createElement("canvas");c.width=160;c.height=100;
    const g=c.getContext("2d");
    g.fillStyle="#de1234";g.fillRect(20,40,8,20);
    g.fillStyle="#1234ef";g.fillRect(100,40,10,20);
    return c.toDataURL().split(",")[1];
  });
  const key=async k=>{await page.keyboard.press(k);await wait(90)};
  const field=async (id,value)=>{
    const el=$("#ps-expas-"+id);await el.fill(String(value));await el.blur();
  };
  const layers=$("#ps-layer-list .ps-layer-item"),rows=$("#ps-expas-items .ps-expas-item");
  const dialog=$("#ps-export-as-dialog");
  const open=async()=>{
    await layers.last().click({button:"right"});
    await $(".ps-pop button").filter({hasText:/^导出为/}).click();
    await dialog.waitFor();
    await page.waitForFunction(()=>document.querySelector("#ps-expas-cv-a").width>1);
  };
  const preview=async (iw,ih,cw=iw,ch=ih,scale=1)=>{
    assert.deepEqual(await ev(()=>["iw","ih","cw","ch"].map(k=>+document.getElementById("ps-expas-"+k).value)),[iw,ih,cw,ch]);
    assert.deepEqual(await $("#ps-expas-cv-a").evaluate(c=>[c.width,c.height]),[cw*scale,ch*scale]);
  };
  const sizes=()=>rows.locator("small").allTextContents();
  const download=async()=>{
    await click("#ps-expas-go");await dialog.waitFor({state:"hidden"});
    return ev(()=>Promise.all(window.exportedPng.splice(0)));
  };
  const rejected=async()=>{
    await click("#ps-expas-go");await wait(120);
    assert.ok(await dialog.isVisible());assert.equal(await ev(()=>window.exportedPng.length),0);
  };
  await $("#ps-file-open").setInputFiles({name:"blocks.png",mimeType:"image/png",buffer:Buffer.from(bytes,"base64")});
  await page.waitForFunction(()=>document.querySelector("#ps-display").width===160);await wait(210);
  await click('#ps-tools .ps-tool[data-tool="select"]');
  const b=await $("#ps-display").boundingBox();
  await drag(b.x+b.width*.0625,b.y+b.height*.25,b.x+b.width*.45,b.y+b.height*.85);
  await key("Control+j");await layers.last().click({modifiers:["Control"]});
  await open();await preview(90,20);
  assert.deepEqual(await sizes(),["PNG · 90×20","PNG · 8×20"]);
  await rows.last().click();await preview(8,20);
  await field("iw",16);await preview(16,40);
  await rows.first().click();await preview(180,40);
  await field("ih",10);await preview(45,10);
  await rows.last().click();await preview(4,10);
  await field("cw",12);await preview(4,10,12,10);
  await click("#ps-expas-reset");await preview(8,20);
  await click("#ps-expas-add-scale");
  await $("#ps-expas-scales select").first().selectOption("2");
  await preview(8,20,8,20,2);
  await $("#ps-expas-scales select").first().selectOption("1");
  await $("#ps-expas-scales input").first().fill("");
  assert.deepEqual(await sizes(),["PNG · 90×20 / 180×40","PNG · 8×20 / 16×40"]);
  await click("#ps-expas-check-all");await rejected();await click("#ps-expas-check-all");
  const files=await download();
  assert.deepEqual(files.map(x=>[x.w,x.h]),[[90,20],[180,40],[8,20],[16,40]]);
  const red=[222,18,52,255],blue=[18,52,239,255];
  for(const [i,f] of files.entries()){
    assert.deepEqual(f.edge,i<2?blue:red);assert.equal(f.middle[3],i<2?0:255);
    assert.equal(f.name.endsWith("@2x.png"),i%2===1);
  }

  // Put the smaller layer first. Only the second layer at 2x exceeds 16384.
  // Preflight must fail before downloading any file, unless that layer is unchecked.
  await layers.first().click();await key("Control+BracketLeft");
  await layers.first().click({modifiers:["Control"]});await open();
  await preview(8,20);await field("iw",800);await click("#ps-expas-add-scale");
  assert.deepEqual(await sizes(),["PNG · 800×2000 / 1600×4000","PNG · 9000×2000 / 18000×4000"]);
  await rejected();await rows.last().locator('input[type="checkbox"]').uncheck();
  const checked=await download();assert.deepEqual(checked.map(x=>[x.w,x.h]),[[800,2000],[1600,4000]]);

  await layers.last().click();await open();await preview(8,20);
  await field("iw",16);await field("cw",24);await preview(16,40,24,40);
  const [padded]=await download();
  assert.deepEqual([padded.w,padded.h],[24,40]);assert.deepEqual(padded.middle,red);assert.equal(padded.edge[3],0);
  console.log("PASS per-layer sizes, proportional edits, 1x/2x, preflight, exclusions, single-layer padding");
});
