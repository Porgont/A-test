// Regression tests for tools-ps.html. Use the same optional Playwright installation
// as ps-browser-smoke.mjs, then run node test/ps-batch-browser.mjs [--url <URL>].
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { crc32 } from "node:zlib";

const modulePath=process.env.PLAYWRIGHT_MODULE;
const {chromium}=await (modulePath?import(pathToFileURL(modulePath).href):
  import("playwright").catch(()=>import(pathToFileURL(join(tmpdir(),"qa-playwright-runner","node_modules","playwright","index.mjs")).href)));
const at=process.argv.indexOf("--url");
const url=at<0?new URL("../tools-ps.html",import.meta.url).href:process.argv[at+1];
const browser=await chromium.launch({channel:"msedge",headless:true});
const page=await browser.newPage({viewport:{width:1350,height:830},acceptDownloads:true});
page.setDefaultTimeout(10000);
if(url.startsWith("file:"))await page.route(/^https?:/,route=>route.abort());
const errors=[];
page.on("pageerror",e=>errors.push(e.message));
const b=id=>page.locator("#ps-batch-"+id);
const step=kind=>b("steps").locator('[data-kind="'+kind+'"]');
const add=async kind=>{await b("kind").selectOption(kind);await b("add").click()};
const field=key=>b("steps").locator('[data-param="'+key+'"]');
async function menu(processor=false){
  await page.locator('button[data-menu="file"]').click();
  await page.locator(".ps-menu-drop").getByText(processor?"脚本":"自动",{exact:true}).hover();
  await page.locator(".ps-submenu-drop").getByText(processor?"图像处理器…":"批处理…",{exact:true}).click();
  await b("dialog").waitFor({state:"visible"});
}
async function close(){
  await b("close").click();await b("dialog").waitFor({state:"detached"});
}
async function download(button){
  const [result]=await Promise.all([page.waitForEvent("download"),button.click()]);
  return readFile(await result.path());
}
// Check both ZIP headers, UTF-8 names and payload CRCs instead of only checking the download.
function unzip(data){
  const files=new Map(),end=data.length-22;
  assert.equal(data.readUInt32LE(end),0x06054b50);
  let pos=data.readUInt32LE(end+16);
  for(let i=0;i<data.readUInt16LE(end+10);i++){
    assert.equal(data.readUInt32LE(pos),0x02014b50);
    assert.equal(data.readUInt16LE(pos+8),0x800);
    const local=data.readUInt32LE(pos+42),size=data.readUInt32LE(pos+24),n=data.readUInt16LE(pos+28);
    const name=data.toString("utf8",pos+46,pos+46+n);
    assert.equal(data.readUInt32LE(local),0x04034b50);
    assert.equal(data.toString("utf8",local+30,local+30+n),name);
    const content=data.subarray(local+30+n,local+30+n+size);
    assert.equal(crc32(content),data.readUInt32LE(pos+16));
    assert.equal(crc32(content),data.readUInt32LE(local+14));
    assert(!files.has(name));files.set(name,content);
    pos+=46+n;
  }
  assert.equal(pos,end);
  return files;
}
async function pixels(bytes){
  return page.evaluate(async base64=>{
    const image=await createImageBitmap(await (await fetch("data:image/png;base64,"+base64)).blob());
    const c=document.createElement("canvas");c.width=image.width;c.height=image.height;
    const ctx=c.getContext("2d");ctx.drawImage(image,0,0);image.close();
    const read=(x,y)=>[...ctx.getImageData(x,y,1,1).data];
    return [c.width,c.height,read(Math.min(c.width-1,2),Math.min(c.height-1,2)),read(Math.max(0,c.width-3),Math.max(0,c.height-3))];
  },bytes.toString("base64"));
}
async function layout(){
  const overflow=await b("dialog").evaluate(dialog=>[dialog,...dialog.querySelectorAll(".ps-batch-section,.ps-batch-foot,.ps-batch-main")].filter(node=>node.scrollWidth>node.clientWidth+1).map(node=>node.id||node.className));
  assert.deepEqual(overflow,[]);
  const run=await b("run").boundingBox();
  assert(run.y>=0&&run.y+run.height<=page.viewportSize().height+1);
}
try{
  await page.goto(url);
  const png=Buffer.from(await page.evaluate(()=>{
    const c=document.createElement("canvas");c.width=80;c.height=60;
    const ctx=c.getContext("2d");ctx.fillStyle="#f00";ctx.fillRect(0,0,40,60);
    return c.toDataURL().split(",")[1];
  }),"base64");
  const image={name:"原图.png",mimeType:"image/png",buffer:png};
  await menu();await layout();
  await b("action").selectOption("0");
  await b("input").setInputFiles([image,{...image,name:"原图.PNG"}]);
  await add("camera");await field("exposure").fill("-2.2");await field("luminance").fill("22");
  const photos=unzip(await download(b("run")));
  assert.equal(photos.size,2);
  for(const data of photos.values()){
    const [w,h,left,right]=await pixels(data);
    assert.deepEqual([w,h],[80,60]);assert.ok(Math.abs(left[0]-128)<=1);
    assert.deepEqual(right,[0,0,0,0]);
  }
  await step("camera").locator('[data-op="remove"]').click();
  console.log("PASS Camera corrections on two PNGs preserve alpha and adjust exposure");
  await add("crop");await add("resize");await field("width").fill("32");await field("height").fill("24");
  await add("rotate");await add("flip");await add("invert");await add("watermark");
  await field("text").fill("© {name} {n}");
  await step("watermark").locator('[data-op="enable"]').uncheck();
  await step("flip").locator('[data-op="up"]').click();
  assert.deepEqual(await b("steps").locator("[data-kind]").evaluateAll(nodes=>nodes.map(node=>node.dataset.kind)),["crop","resize","flip","rotate","invert","watermark"]);
  await b("name").fill("自定义动作");await b("save").click();
  await b("action").selectOption("0");
  await b("action").selectOption({label:"自定义动作"});
  assert.equal(await b("steps").locator("[data-kind]").count(),6);
  await b("dimensions").getByText(/24 × 24/).waitFor();
  await b("before").check();await b("dimensions").getByText(/^80 × 60 px$/).waitFor();
  await b("before").uncheck();
  for(const kind of ["jpg","webp","psd","tif"])await b("format-"+kind).check();
  await b("pattern").fill("{name}");
  const files=unzip(await download(b("run")));
  assert.equal(files.size,10);
  for(const [fmt,ext] of [["PNG","png"],["JPEG","jpg"],["WebP","webp"],["PSD","psd"],["TIFF","tif"]]){
    assert(files.has(fmt+"/原图."+ext));assert(files.has(fmt+"/原图_2."+ext));
  }
  const output=await pixels(files.get("PNG/原图.png"));
  assert.deepEqual(output,[24,24,[0,0,0,0],[0,255,255,255]]);
  assert.equal(files.get("PSD/原图.psd").toString("ascii",0,4),"8BPS");
  assert.equal(files.get("TIFF/原图.tif").readUInt32LE(0),0x2a4949);
  assert.equal((await pixels(files.get("JPEG/原图.jpg")))[2][3],255);
  assert.equal((await pixels(files.get("WebP/原图.webp")))[2][3],0);
  console.log("PASS action order, disabled steps, preview, names, ZIP CRC, five export formats");
  await close();
  await menu(true);
  assert.equal(await b("action").inputValue(),"0");
  assert(await b("format-jpg").isChecked());
  await b("format-png").check();await b("format-jpg").uncheck();
  await b("input").setInputFiles({name:"合成.psd",mimeType:"image/vnd.adobe.photoshop",buffer:files.get("PSD/原图.psd")});
  const roundtrip=unzip(await download(b("run")));
  assert.deepEqual(await pixels([...roundtrip.values()][0]),output);
  await b("clear").click();
  await b("directory").evaluate((input,png)=>{
    const transfer=new DataTransfer();
    for(const path of ["图库/1.png","图库/子目录/2.png","图库/备注.txt"]){
      const file=new File([Uint8Array.from(atob(png),c=>c.charCodeAt(0))],path.split("/").at(-1),{type:path.endsWith(".png")?"image/png":"text/plain"});
      Object.defineProperty(file,"webkitRelativePath",{value:path});
      transfer.items.add(file);
    }
    input.files=transfer.files;input.dispatchEvent(new Event("change",{bubbles:true}));
  },png.toString("base64"));
  assert.equal(await b("files").locator("option").count(),2);
  await b("recursive").uncheck();assert.equal(await b("files").locator("option").count(),1);
  await b("recursive").check();
  await b("start").fill("9");await b("digits").fill("2");await b("pattern").fill("{letter}-{n}-{w}x{h}");
  const nested=unzip(await download(b("run")));
  assert.deepEqual([...nested.keys()],["图库/A-09-80x60.png","图库/子目录/B-10-80x60.png"]);
  console.log("PASS Image Processor, PSD round trip, subfolders, serial names");
  // Redirect only the directory picker. Exercise real file handles in Edge's private
  // browser storage, including an already occupied target directory and duplicate names.
  const picker=await page.evaluate(async()=>{
    if(!window.showDirectoryPicker||!navigator.storage?.getDirectory)return false;
    const root=await navigator.storage.getDirectory().catch(()=>null);
    if(!root)return false; // file: origins may have no private storage.
    window.showDirectoryPicker=async()=>({
      async getFileHandle(name){
        if(!window.testExistingBatch){
          window.testExistingBatch=name;
          const existing=await root.getDirectoryHandle(name,{create:true});
          const file=await existing.getFileHandle("keep.txt",{create:true});
          const stream=await file.createWritable();await stream.write("original");await stream.close();
        }
        return root.getFileHandle(name);
      },
      getDirectoryHandle:(...args)=>root.getDirectoryHandle(...args)
    });
    return true;
  });
  if(picker){
    await b("destination").selectOption("folder");await b("paths").uncheck();
    await b("pattern").fill("CON");await b("files").selectOption("1");
    assert.equal(await b("example").textContent(),"_CON_2.png");
    await b("run").click();await b("run").waitFor({state:"visible"});
    const result=await page.evaluate(async()=>{
      const root=await navigator.storage.getDirectory();
      const existing=await root.getDirectoryHandle(window.testExistingBatch);
      const file=await existing.getFileHandle("keep.txt");
      const output=await root.getDirectoryHandle(window.testExistingBatch+"_2");
      const names=[];for await(const name of output.keys())names.push(name);
      return [(await (await file.getFile()).text()),names.sort()];
    });
    assert.deepEqual(result,["original",["_CON.png","_CON_2.png"]]);
    await b("destination").selectOption("zip");
    console.log("PASS browser directory writes, collision avoidance, reserved names");
  }
  await b("clear").click();
  await b("input").setInputFiles([{name:"坏.png",mimeType:"image/png",buffer:Buffer.from("not an image")},image]);
  await b("errors").selectOption("stop");await b("run").click();await b("resume").waitFor();
  assert((await b("log").textContent()).includes("坏.png"));
  assert.equal(unzip(await download(b("resume"))).size,1);
  assert((await download(b("report"))).toString().includes("坏.png"));
  await b("clear").click();await b("input").setInputFiles([image,image,image]);
  await b("progress").evaluate(el=>{
    const watch=new MutationObserver(()=>{
      if(el.value>=1){watch.disconnect();document.querySelector("#ps-batch-cancel").click()}
    });watch.observe(el,{attributes:true,attributeFilter:["value"]});
  });
  await b("run").click();await b("status").getByText(/已取消/).waitFor();
  assert.equal(unzip(await download(b("download"))).size,1);
  console.log("PASS pause, error report, resume, cancel and recover the completed file");
  await close();
  const strip=Buffer.from(await page.evaluate(()=>{
    const c=document.createElement("canvas");c.width=4096;c.height=128;
    const g=c.getContext("2d");g.fillStyle="red";g.fillRect(0,0,c.width,c.height);
    g.fillStyle="blue";g.fillRect(c.width-1,0,1,c.height);
    return c.toDataURL().split(",")[1];
  }),"base64");
  await menu();await b("action").selectOption("0");
  await b("input").setInputFiles({...image,buffer:strip});
  await add("flip");await field("axis").selectOption("1");
  await add("crop");await field("mode").selectOption("1");
  await field("width").fill("1");await field("height").fill("1");await field("anchor").selectOption("8");
  await b("dimensions").getByText(/→ 1 × 1 px/).waitFor();
  const blue=[0,0,255,255];
  assert.deepEqual(await b("canvas").evaluate(c=>[...c.getContext("2d").getImageData(0,0,1,1).data]),blue);
  const cropped=unzip(await download(b("run")));
  assert.deepEqual(await pixels([...cropped.values()][0]),[1,1,blue,blue]);
  console.log("PASS one-pixel batch crop after flip matches original and exported color");
  await close();
  await page.locator("#ps-new-btn").click();
  await page.locator("#ps-new-w").fill("160");await page.locator("#ps-new-h").fill("90");
  await page.locator("#ps-new-confirm").click();
  const original=await page.locator("#ps-display").evaluate(c=>c.toDataURL());
  await menu();await b("docs").click();
  assert.equal(await b("files").locator("option").count(),1);
  await b("action").selectOption("0");await add("noise");await field("amount").fill("10");
  await add("rotate");
  const transformed=unzip(await download(b("run")));
  const doc=await pixels([...transformed.values()][0]);
  assert.deepEqual(doc.slice(0,2),[90,160]);
  await page.setViewportSize({width:390,height:844});
  for(const area of ["source","actions","output"]){await b("go-"+area).click();await layout()}
  await page.evaluate(()=>{document.documentElement.dataset.psTheme="light";window.CALanguage.set("en")});
  await b("run").getByText("Run",{exact:true}).waitFor();
  await layout();
  await close();
  assert.equal(await page.locator("#ps-display").evaluate(c=>c.toDataURL()),original);
  assert.deepEqual(errors,[]);
  console.log("PASS read-only open document, core filter, mobile navigation, light theme and English");
}finally{await browser.close()}
