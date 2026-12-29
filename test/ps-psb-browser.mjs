import {workspace} from "./ps-workspace-page.mjs";
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {fixture,sample} from "./ps-psd-samples.mjs";
const cm=Function(readFileSync(new URL("../src/utility/ps-color-modes.js",import.meta.url),"utf8")+";return createPsColorModes()")();
const codec=Function(readFileSync(new URL("../src/utility/ps-psd.js",import.meta.url),"utf8")+";return createPsPsdCodec()")();
const buf=b=>Uint8Array.from(b).buffer;
await workspace(async({go,page,$,click,wait})=>{
  await page.addInitScript(()=>{localStorage.setItem("conium.ps.modes-tour.v1","1");localStorage.setItem("pugua.ps.autosave.enabled","0")});
  await go(1480,980);
  const open=async(name,buffer,large=false)=>{
    const total=await $(".ps-doc-tab").count();
    await $("#ps-file-open").setInputFiles({name,buffer,mimeType:name.endsWith(".json")?"application/json":"image/vnd.adobe.photoshop"});
    if(large){await $("#ps-big-dialog").waitFor();return}
    await page.waitForFunction(n=>document.querySelectorAll(".ps-doc-tab").length===n,total+1);
    await wait(100);
  };
  const download=async(fn)=>{
    const down=page.waitForEvent("download");await fn();
    const file=await down;return {name:file.suggestedFilename(),bytes:readFileSync(await file.path())};
  };
  const save=async()=>download(()=>page.keyboard.press("Control+s"));
  const layered=async large=>{
    await click('[data-menu="file"]');await $(".ps-menu-drop").getByText("导出",{exact:true}).click();
    const {bytes}=await download(()=>$(".ps-submenu-drop").getByText(large?"导出分层 PSB (.psb)":"导出分层 PSD (.psd)",{exact:true}).click());
    return codec.open(buf(bytes));
  };
  const project=async()=>{
    await click("#ps-export-btn");await click("#ps-expas-proj-btn");await $("#ps-export-fmt").selectOption("project");
    await click("#ps-export-confirm");
    return (await download(()=>click("#ps-preflight-dialog [data-pf-go]"))).bytes;
  };
  const check=async(reader,large,depth,expected)=>{
    assert.equal(reader.large,large);assert.equal(reader.depth,depth);
    assert.equal(reader.records.length,1);
    const {planes}=await reader.layer(reader.records[0]);
    for(const id of Object.keys(expected))assert.deepEqual(planes[id],expected[id]);
  };
  assert.ok((await $("#ps-file-open").getAttribute("accept")).includes(".psb"));
  await open("colors.psb",fixture());
  assert.equal(await $("#ps-color-status").textContent(),"RGB/16");
  const keys=codec.open(buf(fixture())),{planes}=await keys.layer(keys.records[0]);
  const psb=await save();
  assert.match(psb.name,/colors-副本\.psb$/);
  await check(codec.open(buf(psb.bytes)),true,16,planes);
  const asPSD=await layered(false);await check(asPSD,false,16,planes);
  assert.equal(asPSD.records[0].locks,4);
  const copy=await project();
  const json=JSON.parse(copy);assert.equal(json.samples16.length,1);
  await open("reopen.json",copy);
  await check(await layered(true),true,16,planes);
  await click("#ps-export-btn");const png=await download(()=>click("#ps-expas-go"));
  assert.equal(png.bytes[24],16);
  const data=(await cm.read16(new Blob([png.bytes]),29,13)).data;
  for(let i=0;i<29*13;i++)for(let c=0;c<3;c++)assert.equal(data[i*4+c],planes[c][i]);
  await click('[data-menu="file"]');await $(".ps-menu-drop").getByText("导出",{exact:true}).click();
  const quick=await download(()=>$(".ps-submenu-drop").getByText("快速导出为 PNG",{exact:true}).click());
  assert.equal(quick.bytes[24],16);
  assert.deepEqual((await cm.read16(new Blob([quick.bytes]),29,13)).data,data);
  assert.ok(await $('#ps-pref-quick-fmt option[value="psb"]').count());
  console.log("PASS 16-bit PSB to PSB/PSD, editable project, exact native PNG samples and protected original");
  for(const depth of [8,16]){
    const input=fixture({alpha:true,large:false,depth,comp:1});
    const src=codec.open(buf(input)),original=(await src.layer(src.records[0])).planes;
    await open("alpha-"+depth+".psd",input);
    await check(await layered(true),true,depth,original);
    for(let round=1;round<=2;round++)await open("alpha-"+depth+"-"+round+".json",await project());
    await check(await layered(false),false,depth,original);
  }
  console.log("PASS 8-bit and 16-bit hidden and partially transparent RGB across PSD/PSB and project reload");
  const rotate=async title=>{
    await click('[data-menu="image"]');await click('.ps-menu-drop button[title="图像旋转"]');
    await click('.ps-submenu-drop button[title="'+title+'"]');await wait(75);
  };
  for(const depth of [8,16]){
    const data=fixture({alpha:true,depth,locks:0});
    const original=codec.open(buf(data)),v=(await original.layer(original.records[0])).planes;
    await open("orient-"+depth+".psb",data);
    const verify=async(reader,width,height,at)=>{
      assert.equal(reader.w,width);assert.equal(reader.h,height);
      const record=reader.records[0],p=(await reader.layer(record)).planes;
      for(let j=0;j<height;j++)for(let i=0;i<width;i++){
        const k=at(i,j);if(k<0)continue;
        const dest=(j-record.top)*record.lw+i-record.left;
        for(const id of [-1,0,1,2])assert.equal(p[id][dest],v[id][k],depth+" bit, channel "+id+" at "+i+","+j);
      }
    };
    await page.keyboard.press("v");await page.keyboard.press("ArrowRight");await wait(80);
    await verify(await layered(true),29,13,(x,y)=>x===0?-1:y*29+x-1);
    await page.keyboard.press("Control+z");await wait(80);
    await check(await layered(true),true,depth,v);
    await rotate("顺时针 90°");
    await verify(await layered(false),13,29,(x,y)=>(12-x)*29+y);
    await rotate("水平翻转画布");
    await open("rotated-"+depth+".json",await project());
    await verify(await layered(true),13,29,(x,y)=>x*29+y);
    if(depth===16){
      await click("#ps-export-btn");const rotated=await download(()=>click("#ps-expas-go"));
      const rgba=(await cm.read16(new Blob([rotated.bytes]),13,29)).data;
      for(let y=0;y<29;y++)for(let x=0;x<13;x++)for(let c=0;c<4;c++)
        assert.equal(rgba[4*(y*13+x)+c],v[c===3?-1:c][x*29+y]);
    }
  }
  console.log("PASS exact native data after translation, undo, rotation, reflection, project reload and PNG export");
  const offset=fixture({comp:0,locks:0}),bounds=offset.indexOf("8BIMnorm")-18-3*10;
  for(const [i,v] of [-3,-9,10,20].entries())offset.writeInt32BE(v,bounds+i*4);
  await open("overhang.psb",offset);
  const overhang=await layered(true),first=overhang.records[0];
  assert.deepEqual([first.left,first.top,first.right,first.bottom],[-9,-3,20,10]);
  await check(overhang,true,16,planes);
  console.log("PASS unmasked pixels and negative offsets outside the document bounds");
  const large=fixture({w:1024,h:520,comp:1,layers:false});
  await open("strips.psb",large);
  const strips=await layered(false),full=(await strips.layer(strips.records[0])).planes;
  for(const [x,y] of [[0,0],[43,255],[1,256],[1023,519]])for(let c=0;c<3;c++)
    assert.equal(full[c][y*1024+x],sample(c,x,y));
  console.log("PASS layer data spans multiple readback strips and a 4 MiB blob boundary");
  const wide=fixture({w:34003,h:3,comp:1,layers:false});
  await open("wide.psb",wide,true);
  await $("#ps-big-preview").waitFor({state:"hidden"});
  await $("#ps-big-mode").selectOption("crop");
  const set=async(k,value)=>$("#ps-big-"+k).fill(String(value));
  await set("w",11);await set("h",2);await set("x",33999);
  assert.ok(await $("#ps-big-open").isDisabled());
  await set("x",33411);await set("y",1);
  await click("#ps-big-open");await $("#ps-big-dialog").waitFor({state:"hidden"});
  await page.waitForFunction(()=>document.querySelector("#ps-display").width===11);
  const crop=codec.open(buf((await save()).bytes));
  assert.equal(crop.depth,16);assert.equal(crop.w,11);assert.equal(crop.h,2);
  const orig=await crop.composite();
  for(let c=0;c<3;c++)for(let k=0;k<22;k++)assert.equal(orig[c][k],sample(c,33411+k%11,1+Math.floor(k/11)));
  await open("scaled.psb",wide,true);await $("#ps-big-max").selectOption("2048");await click("#ps-big-open");
  await page.waitForFunction(()=>document.querySelector("#ps-display").width===2048);
  assert.equal(await $("#ps-display").evaluate(c=>c.height),1);
  const tabs=await $(".ps-doc-tab").count();await open("cancel.psb",wide,true);
  await page.keyboard.press("Escape");await $("#ps-big-dialog").waitFor({state:"hidden"});
  assert.equal(await $(".ps-doc-tab").count(),tabs);
  console.log("PASS 34,003 px PSB, original-size crop beyond x=33,000, exact 16-bit composite, scale and cancel");
  const semi=fixture({alpha:true,large:true,depth:16,comp:1});
  const ref=codec.open(buf(semi)),channels=(await ref.layer(ref.records[0])).planes;
  await open("alpha-draft.psb",semi);
  await click('[data-menu="file"]');await $(".ps-menu-drop").getByText("保存到最近工程",{exact:true}).click();
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem("ps-recent-items-v1")||"[]").some(r=>r.name==="alpha-draft.psb"&&r.draft));
  await page.reload({waitUntil:"load"});
  await $(".ps-recent-card").filter({hasText:"alpha-draft.psb"}).first().click();
  await $(".ps-doc-tab").first().waitFor();await wait(120);
  await check(await layered(true),true,16,channels);
  console.log("PASS semi-transparent channels after IndexedDB draft restore");
});
