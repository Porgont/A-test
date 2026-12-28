// Synthetic PSD round trip. Exercise open and folded group markers and their lock flags.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {workspace} from "./ps-workspace-page.mjs";

function lockOffsets(psd){
  assert.equal(psd.toString("ascii",0,4),"8BPS");
  const offsets=[];
  for(let i=psd.indexOf("8BIMlspf");i>=0;i=psd.indexOf("8BIMlspf",i+16)){
    assert.equal(psd.readUInt32BE(i+8),4);
    offsets.push(i+12);
  }
  return offsets;
}
const flags=psd=>lockOffsets(psd).map(i=>psd.readUInt32BE(i));

await workspace(async({go,page,$,click})=>{
  await go();
  const data=await page.evaluate(()=>{
    const c=document.createElement("canvas");c.width=40;c.height=32;
    c.getContext("2d").fillRect(0,0,10,10);return c.toDataURL();
  });
  const layers=[],expected=[0,1,2,4,7,7];
  for(const [i,bits] of expected.entries()){
    const id=2*i+2;
    layers.push({id:id-1,name:"Pixels"+i,data,folderId:id},
      {id,name:"Group"+i,isFolder:true,folded:i%2===1,
        alphaLock:!!(bits&1),pixelLock:!!(bits&2),lockPos:!!(bits&4)});
  }
  const open=async(name,mimeType,buffer)=>{
    await $("#ps-file-open").setInputFiles({name,mimeType,buffer});
    await page.waitForFunction(n=>document.querySelector("#ps-doc-name").textContent===n,name);
  };
  const save=async()=>{
    await click('[data-menu="file"]');
    await $(".ps-menu-drop").getByText("导出",{exact:true}).click();
    const [dl]=await Promise.all([page.waitForEvent("download"),$(".ps-submenu-drop").getByText("导出分层 PSD (.psd)",{exact:true}).click()]);
    return readFile(await dl.path());
  };
  await open("groups.json","application/json",Buffer.from(JSON.stringify({W:40,H:32,layers})));
  const psd=await save();
  assert.deepEqual(flags(psd),[1,2,4,7,7]);
  // Inject a complete lock without individual flags and one with an extra flag.
  const offsets=lockOffsets(psd),original=[1,2,4,0x80000000,0x80000008];
  psd.writeUInt32BE(original[3],offsets[3]);psd.writeUInt32BE(original[4],offsets[4]);
  await open("groups.psd","image/vnd.adobe.photoshop",psd);
  const row=i=>$(".ps-layer-item").filter({has:page.getByText("Group"+i,{exact:true})});
  for(const [i,bits] of expected.entries()){
    const status=await row(i).locator(".ps-layer-meta small").textContent();
    for(const [n,label] of ["锁透明","锁像素","锁位置"].entries())assert.equal(status.includes(label),!!(bits&(1<<n)),status);
  }
  assert.deepEqual(flags(await save()),original);
  await row(4).locator(".ps-layer-lock").click();
  await row(5).locator(".ps-layer-lock").click();
  assert.deepEqual(flags(await save()),[1,2,4,8]);
  await page.keyboard.press("Control+z");await page.keyboard.press("Control+z");
  assert.deepEqual(flags(await save()),original);
  await click("#ps-export-btn");await click("#ps-expas-proj-btn");
  await $("#ps-export-fmt").selectOption("project");await click("#ps-export-confirm");
  const download=page.waitForEvent("download");
  await click("#ps-preflight-dialog [data-pf-go]");
  await open("again.json","application/json",await readFile(await (await download).path()));
  assert.deepEqual(flags(await save()),original);
  console.log("PASS PSD group locks, extended flags, unlock, undo and JSON round trip");
});
