// Optional Playwright + Edge regression. Same setup as ps-browser-smoke.mjs.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {pathToFileURL} from "node:url";

const pw=process.env.PLAYWRIGHT_MODULE;
const {chromium}=await (pw?import(pathToFileURL(pw).href):import("playwright").catch(()=>import(pathToFileURL(join(tmpdir(),"qa-playwright-runner/node_modules/playwright/index.mjs")).href)));
const at=process.argv.indexOf("--url"),url=at<0?new URL("../tools-ps.html",import.meta.url).href:process.argv[at+1];
const browser=await chromium.launch({channel:"msedge",headless:true});
const page=await browser.newPage({viewport:{width:1440,height:960},acceptDownloads:true}),errors=[];
page.setDefaultTimeout(8000);
page.on("pageerror",e=>errors.push(e.message));
if(url.startsWith("file:"))await page.route(/^https?:/,r=>r.abort());
const $=s=>page.locator(s),click=s=>$(s).click(),key=k=>page.keyboard.press(k);
const open=async(name,mimeType,buffer)=>{
  await $("#ps-file-open").setInputFiles({name,mimeType,buffer});
  await page.waitForFunction(name=>document.querySelector("#ps-doc-name")?.textContent===name,name);
};
const tab=name=>$(".ps-doc-tab").filter({has:page.getByText(name,{exact:true})});
const row=name=>$(".ps-layer-item").filter({has:page.getByText(name,{exact:true})});
async function check(name,w,h,color){
  await tab(name).locator("b").click();
  const pixels=await $("#ps-display").evaluate(c=>[c.width,c.height,...c.getContext("2d").getImageData(4,4,1,1).data]);
  assert.deepEqual(pixels,[w,h,...color,255],name);
}
async function fileMenu(section,command){
  await click('[data-menu="file"]');
  await $(".ps-menu-drop").getByText(section,{exact:true}).hover();
  await $(".ps-submenu-drop").getByText(command,{exact:true}).click();
}
async function receive(action){
  const [dl]=await Promise.all([page.waitForEvent("download"),action()]);
  return readFile(await dl.path());
}

try{
  await page.goto(url);
  const [red,green,blue,base,clip]=await page.evaluate(()=>[[72,40,"red"],[52,36,"lime"],[44,68,"blue"],[44,68,"red",15],[44,68,"yellow"]].map(([w,h,color,area])=>{
    const c=document.createElement("canvas");c.width=w;c.height=h;
    const ctx=c.getContext("2d");ctx.fillStyle=color;ctx.fillRect(0,0,area||w,h);return c.toDataURL();
  }));
  for(const [name,data] of [["red.png",red],["green.png",green]])await open(name,"image/png",Buffer.from(data.split(",")[1],"base64"));
  const layers=[
    {id:1,name:"Blue",data:blue},{id:2,name:"Base",data:base,folderId:4},
    {id:3,name:"Clip",data:clip,folderId:4,clipped:true,blend:"multiply"},
    {id:4,name:"Inner",isFolder:true,folderId:5,blend:"pass-through"},
    {id:5,name:"Outer",isFolder:true,folded:true,visible:false,opacity:25,blend:"multiply"}
  ];
  await open("project.json","application/json",Buffer.from(JSON.stringify({W:44,H:68,layers})));
  const psd=await receive(()=>fileMenu("导出","导出分层 PSD (.psd)"));
  // Simulate a delayed permission prompt without touching a real file.
  await page.evaluate(data=>{
    const file=new File([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],"nested.psd",{type:"image/vnd.adobe.photoshop"});
    window.mockWrites=0;
    window.showOpenFilePicker=async()=>[{name:file.name,getFile:async()=>file,
      queryPermission:()=>new Promise(done=>{window.grantTestWrite=()=>done("granted")}),
      createWritable:async()=>{window.mockWrites++;throw Error("Unexpected write")}
    }];
  },psd.toString("base64"));
  await key("Control+o");await page.waitForFunction(()=>document.querySelector("#ps-doc-name")?.textContent==="nested.psd");
  const docs=[["red.png",72,40,[255,0,0]],["green.png",52,36,[0,255,0]],["project.json",44,68,[0,0,255]],["nested.psd",44,68,[0,0,255]]];
  for(const item of docs){
    await check(...item);
    const n=await $(".ps-layer-item").count();
    await key("Control+Shift+n");assert.equal(await $(".ps-layer-item").count(),n+1,item[0]);
    await key("Control+z");assert.equal(await $(".ps-layer-item").count(),n,item[0]);
  }
  const recent=await page.evaluate(()=>JSON.parse(localStorage.getItem("ps-recent-items-v1")||"[]"));
  for(const [name,w,h] of docs)assert(recent.some(r=>r.name===name&&r.w===w&&r.h===h),name);
  console.log("PASS PNG, project and PSD tabs keep their dimensions, pixels, recent snapshots and keyboard history");
  await key("Control+s");await page.waitForFunction(()=>!!window.grantTestWrite);
  await check(...docs[0]);await page.evaluate(()=>window.grantTestWrite());
  await $("#ps-toast").getByText(/已取消写回原文件/).waitFor();
  assert.equal(await page.evaluate(()=>window.mockWrites),0);await check(...docs[3]);
  console.log("PASS switching tabs while awaiting permission prevents a write to the original");

  await row("Outer").locator(".ps-layer-meta").click();
  assert.equal(await $("#ps-blend-mode").inputValue(),"multiply");
  assert.equal(await $("#ps-layer-opacity-num").inputValue(),"25");
  assert.equal(await row("Inner").count(),0);
  await click("#ps-layer-dup");await $("#ps-dup-name").fill("Copied");
  await $("#ps-dup-doc").selectOption(await tab("red.png").getAttribute("data-doc-id"));
  await click("#ps-dup-confirm");assert.equal(await $("#ps-doc-name").textContent(),"nested.psd");
  await check(...docs[0]);assert.equal(await row("Copied").count(),1);
  await key("Control+z");assert.equal(await row("Copied").count(),0);
  await key("Control+Shift+z");await row("Copied").getByTitle("展开组").click();
  await row("Inner").locator(".ps-layer-meta").click();
  assert.equal(await $("#ps-blend-mode").inputValue(),"pass-through");
  assert(await row("Clip").evaluate(r=>r.classList.contains("is-clipped-layer")));
  await row("Clip").locator(".ps-layer-meta").click();assert.equal(await $("#ps-blend-mode").inputValue(),"multiply");
  for(const item of docs)await check(...item);
  console.log("PASS nested group PSD round trip, cross-document copy, clipping, undo and redo");

  await fileMenu("自动","批处理…");await click("#ps-batch-docs");await $("#ps-batch-action").selectOption("0");
  await $("#ps-batch-pattern").fill("{name}_{w}x{h}");
  const zip=await receive(()=>click("#ps-batch-run"));
  for(const [name,w,h] of docs){
    const entry=Buffer.from(name.split(".")[0]+"_"+w+"x"+h+".png"),offset=zip.indexOf(entry);
    assert(offset>=30,name);
    const png=offset+entry.length;
    assert.deepEqual([zip.readUInt32BE(png+16),zip.readUInt32BE(png+20)],[w,h]);
  }
  await click("#ps-batch-close");for(const item of docs)await check(...item);
  assert.deepEqual(errors,[]);console.log("PASS batch exports preserve the four originals");
}finally{await browser.close()}
