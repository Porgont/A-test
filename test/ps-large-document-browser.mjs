// Large, sparse layered poster. Generates every pixel in memory so the test
// runs without local files or an Internet connection.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE)).href:"playwright");
const browser=await chromium.launch({channel:"msedge",headless:true});
const url=process.argv[2]?pathToFileURL(resolve(process.argv[2])).href:new URL("../tools-ps.html",import.meta.url).href;
try{
  const page=await browser.newPage({viewport:{width:1380,height:916},acceptDownloads:true}),errors=[];
  page.setDefaultTimeout(14000);page.on("pageerror",e=>errors.push(e.message));
  await page.route(/^https?:/,r=>r.abort());
  await page.goto(url);
  const $=s=>page.locator(s),click=s=>$(s).first().click(),key=k=>page.keyboard.press(k);
  const open=async(name,buffer)=>{
    await $("#ps-file-open").setInputFiles({name,mimeType:name.endsWith(".psd")?"image/vnd.adobe.photoshop":"application/json",buffer});
    await page.waitForFunction(name=>document.querySelector("#ps-doc-name")?.textContent===name,name);
    await page.waitForTimeout(320);
  };
  async function save(fmt="project"){
    await click("#ps-export-btn");await click("#ps-expas-proj-btn");await $("#ps-export-fmt").selectOption(fmt);
    await click("#ps-export-confirm");
    const download=page.waitForEvent("download");await click("#ps-preflight-dialog [data-pf-go]");
    return readFile(await (await download).path());
  }
  const pixels=async(x,y,w=1,h=1)=>$("#ps-display").evaluate((c,[x,y,w,h])=>Array.from(c.getContext("2d").getImageData(x,y,w,h).data),[x,y,w,h]);
  const W=800,H=5400;
  const project=await page.evaluate(([W,H])=>{
    const c=document.createElement("canvas");c.width=W;c.height=H;
    const ctx=c.getContext("2d");
    const rect=(name,id,color,x,y,w,h)=>{ctx.clearRect(0,0,W,H);ctx.fillStyle=color;ctx.fillRect(x,y,w,h);return {name,id,visible:true,opacity:100,blend:"source-over",data:c.toDataURL()}};
    const layers=[rect("base",1,"#103050",0,0,W,H),rect("red",2,"#c80000",100,2500,220,260),rect("green",3,"#008b3a",500,2730,210,190)];
    return {format:"pugua-ps-project",version:2,W,H,layers};
  },[W,H]);
  const base=[16,48,80,255],green=[0,139,58,255],red=[200,0,0,255];
  await open("old.pugua-ps.json",Buffer.from(JSON.stringify(project)));
  assert.deepEqual(await pixels(501,2735),green);assert.deepEqual(await pixels(240,2560),red);
  const row=name=>$(".ps-layer-item").filter({hasText:name}).first().click();
  await row("green");await key("v");await key("Shift+ArrowRight");
  assert.deepEqual(await pixels(501,2735),base);assert.deepEqual(await pixels(715,2735),green);
  await key("Shift+ArrowDown");assert.deepEqual(await pixels(515,2735),base);
  await key("Control+z");assert.deepEqual(await pixels(515,2735),green);
  await key("Control+z");assert.deepEqual(await pixels(501,2735),green);
  await key("Control+Shift+z");await key("Control+Shift+z");
  assert.deepEqual(await pixels(515,2735),base);
  const bytes=await save(),saved=JSON.parse(bytes);
  assert.equal(saved.version,3);assert.equal(saved.layers.length,3);
  assert.deepEqual(saved.layers[2].pixelRect,{x:510,y:2740});
  const compact=await page.evaluate(async data=>{const img=new Image();img.src=data;await img.decode();return [img.naturalWidth,img.naturalHeight]},saved.layers[2].data);
  assert.deepEqual(compact,[210,190]);console.log("PASS Legacy project, local pixels, arrow nudges, history and compact PNG storage");
  await open("roundtrip.pugua-ps.json",bytes);
  assert.deepEqual(await pixels(501,2735),base);assert.deepEqual(await pixels(515,2745),green);
  const psd=await save("psd");assert.equal(psd.toString("ascii",0,4),"8BPS");
  await open("roundtrip.psd",psd);
  assert.deepEqual(await pixels(515,2745),green);assert.deepEqual(await pixels(240,2560),red);
  assert.deepEqual(await pixels(799,5399),base);
  console.log("PASS Portable project and PSD export/reopen at original dimensions");
  await row("red");await key("v");
  const box=await $("#ps-display").boundingBox();
  const mouse=(x,y,n=1)=>page.mouse.move(box.x+box.width*x/W,box.y+box.height*y/H,{steps:n});
  await mouse(210,2610);await page.mouse.down();await mouse(410,2680,5);await page.waitForTimeout(120);
  await mouse(410,2890,5);await page.mouse.up();await page.waitForTimeout(120);
  assert.deepEqual(await pixels(210,2610),base);assert.deepEqual(await pixels(410,2890),red);
  await key("Control+z");assert.deepEqual(await pixels(210,2610),red);assert.deepEqual(await pixels(410,2890),base);
  console.log("PASS Move after a mid-drag pause and undo without trails or lost pixels");
  await key("t");await mouse(90,1770);await page.mouse.down();await mouse(710,2390,6);await page.mouse.up();
  await $(".ps-text-editor textarea").waitFor({state:"attached"});
  const sample="ABCDEFGHIJKLMNOPQRSTUVWXYZ".repeat(3);
  await page.keyboard.insertText(sample);
  for(const ch of "Hello World")await page.keyboard.insertText(ch);
  await key("Home");await page.keyboard.insertText("123");
  const frame=()=>$("#ps-display").evaluate(c=>{const slice=document.createElement("canvas");slice.width=780;slice.height=900;slice.getContext("2d").drawImage(c,10,1650,780,900,0,0,780,900);return slice.toDataURL()});
  const live=await frame();await key("Control+Enter");await $(".ps-text-editor textarea").waitFor({state:"detached"});
  assert.ok((await frame())===live,"live type rendering differs from the committed text");
  await key("Control+z");assert.ok((await frame())!==live,"text not undone");
  await key("Control+Shift+z");assert.ok((await frame())===live,"redo lost text");
  const typed=await save(),text=JSON.parse(typed).layers.find(x=>x.textData);
  assert.ok(text?.textData?.text.includes("123"));assert.ok(text.pixelRect,"Expected a cropped text surface");
  await open("text.pugua-ps.json",typed);
  assert.ok((await frame())===live,"saved text rendering differs after reopening");
  assert.deepEqual(errors,[]);
  console.log("PASS Live paragraph, commit, undo/redo, save and restore match at native resolution");
}finally{await browser.close()}
