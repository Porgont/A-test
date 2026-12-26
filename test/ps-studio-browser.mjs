import {makeDNG} from "./ps-bayer-fixture.mjs";
import {workspace} from "./ps-workspace-page.mjs";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
await workspace(async({page,$,wait,click,ev,val,go})=>{
  const action=k=>click('#ps-studio [data-action="'+k+'"]:visible');
  const picture=$("#ps-studio .st-picture"),tiles=$("#ps-studio .st-film .st-tile");
  const until=(fn,arg)=>page.waitForFunction(fn,arg,{timeout:30000});
  const ready=async n=>{
    await picture.waitFor({state:"visible",timeout:35000});
    await until(n=>document.querySelectorAll("#ps-studio .st-film .st-tile").length===n,n);
    await wait(230);
  };
  const sample=()=>$("#ps-studio [data-image]").evaluate(c=>[c.width,c.height,...c.getContext("2d").getImageData(200,200,1,1).data]);
  const save=async()=>{
    await action("export");
    const d=page.waitForEvent("download",{timeout:40000});
    await action("applySheet");
    const f=await d;return [f.suggestedFilename(),await readFile(await f.path())];
  };
  await go();await click("#ps-home-studio");await action("example");await ready(4);
  const before=await sample();
  await click('[data-look="look-3"]');await wait(550);
  const temperature=await val("#st-val-temperature");
  assert.notEqual(Number(temperature),0);
  assert.notDeepEqual(await sample(),before);
  const presetXmp=`<?xpacket begin=""?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:crs="http://ns.adobe.com/camera-raw-settings/1.0/" crs:Exposure2012="+0.65" crs:IncrementalTemperature="14"><crs:Name><rdf:Alt><rdf:li xml:lang="x-default">Film Warm &amp; Teal</rdf:li></rdf:Alt></crs:Name></rdf:Description></rdf:RDF></x:xmpmeta>`;
  await $("#ps-studio [data-import-preset]").setInputFiles({name:"film-warm.xmp",mimeType:"application/xml",buffer:Buffer.from(presetXmp)});
  await until(()=>[...document.querySelectorAll("#ps-studio [data-looks] [data-look]")].some(b=>b.title==="Film Warm & Teal"));
  await click('#ps-studio [data-looks] button[title="Film Warm & Teal"]');await wait(520);
  assert.equal(Number(await val("#st-val-temperature")),14);
  assert.ok(Number(await val("#st-val-exposure"))>.6);
  await $("#ps-studio [data-import-preset]").setInputFiles({name:"cool.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify({name:"JSON Cool",Exposure2012:.3,IncrementalTemperature:-12,Clarity2012:15}))});
  await until(()=>[...document.querySelectorAll("#ps-studio [data-looks] [data-look]")].some(b=>b.title==="JSON Cool"));
  await click('#ps-studio [data-looks] button[title="JSON Cool"]');await wait(520);
  assert.equal(Number(await val("#st-val-temperature")),-12);
  assert.equal(await page.locator("#ps-studio [data-looks] [data-look]").count(),9);
  console.log("PASS Lightroom XMP and generic JSON preset import");
  await click('[data-look="look-3"]');await wait(550);
  await action("compare");assert.ok(await $("#ps-studio [data-before]").isVisible());await action("compare");
  await action("rate4");await action("pick");await tiles.nth(1).locator("button").click();
  await action("sync");await wait(450);await tiles.nth(1).click();await wait(400);
  assert.equal(await val("#st-val-temperature"),temperature);
  await page.keyboard.press("Control+z");await wait(200);assert.equal(Number(await val("#st-val-temperature")),0);
  await page.keyboard.press("Control+Shift+z");await wait(220);
  assert.equal(await val("#st-val-temperature"),temperature);
  await action("crop");await $("#ps-studio [data-crop-ratio]").selectOption("1");await action("crop");await wait(430);
  const [width,height]=await sample();
  assert.equal(width,height);assert.ok(width>300);
  const [file,bytes]=await save();assert.match(file,/\.(?:jpg|png|webp)$/i);assert.ok(bytes.length>1024);
  await action("selectAll");const [archive,zip]=await save();
  assert.match(archive,/\.zip$/);assert.equal(zip.readUInt32LE(),0x04034b50);assert.equal(zip.readUInt16LE(zip.length-12),4);
  console.log("PASS local samples, color, split preview, pick, selective sync, undo/redo, crop and batch ZIP");
  for(const w of [320,390,590,768,842,1024,1450]){
    await page.setViewportSize({width:w,height:w===842?390:844});await wait(125);
    const overflowing=await ev(()=>[...document.querySelectorAll("#ps-studio :is(.st-bar,.st-brand,.st-center,.st-end,.st-filmtools,.st-under,.st-body,.st-view,.st-rating,.st-groups)")]
      .filter(el=>el.clientWidth&&el.scrollWidth>el.clientWidth+2).map(el=>el.className));
    assert.deepEqual(overflowing,[],w+" px");
  }
  await action("retouch");await until(()=>!document.getElementById("ps-studio").open);
  assert.ok(await $("#ps-display").evaluate(c=>c.width>300&&c.width===c.height));
  console.log("PASS phone, landscape, tablet and desktop controls, edited copy into PS");
  await page.reload();await click("#ps-home-studio");await wait(300);
  assert.equal(await tiles.count(),0,"temporary demos should not enter the library");
  const png=await ev(()=>{
    const c=document.createElement("canvas");c.width=345;c.height=123;
    const ctx=c.getContext("2d");ctx.fillStyle="#7548a2";ctx.fillRect(20,13,190,90);return c.toDataURL().split(",")[1];
  });
  await $("#ps-studio [data-files]").setInputFiles([
    {name:"Playground.DNG",mimeType:"image/x-adobe-dng",buffer:makeDNG()},
    {name:"overlay.png",mimeType:"image/png",buffer:Buffer.from(png,"base64")},
    {name:"broken.ARW",mimeType:"image/x-sony-arw",buffer:Buffer.from([1,2,3])}
  ]);
  await $("#ps-studio [data-failures] li").first().waitFor({state:"visible",timeout:30000});
  assert.equal(await $("#ps-studio [data-failures] li").count(),1);
  assert.match(await $("#ps-studio [data-failures]").textContent(),/broken\.ARW/);
  await action("applySheet");await ready(2);
  assert.equal(await $("#ps-studio [data-type]").textContent(),"RAW");
  await action("rate5");await click('[data-look="look-3"]');await wait(510);
  const [developed,rawBytes]=await save();
  assert.match(developed,/Playground/i);assert.ok(rawBytes.length>500);
  await page.reload();await click("#ps-home-studio");await ready(2);
  assert.equal(await val("#st-val-temperature"),temperature);
  console.log("PASS raw Bayer DNG decode/export, alpha PNG, unreadable ARW isolation, IndexedDB recovery");
});
