import {workspace} from "./ps-workspace-page.mjs";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

await workspace(async({go,mk,page,ev,$,click,wait})=>{
  await go(1600,940);await mk(64,36);
  const stripes=await ev(()=>{
    const c=document.createElement("canvas");c.width=256;c.height=144;
    const g=c.getContext("2d");g.fillStyle="white";g.fillRect(0,0,256,144);
    g.fillStyle="black";for(let x=0;x<256;x+=2)g.fillRect(x,0,1,144);
    return c.toDataURL().split(",")[1];
  });
  const place=async(name,mimeType,buffer)=>{
    await $("#ps-file-place").setInputFiles({name,mimeType,buffer});
    await $("#ps-xf-ok").waitFor();await click("#ps-xf-ok");await wait(125);
  };
  const check=async()=>{
    const actual=await $("#ps-display").evaluate(c=>{
      const row=c.getContext("2d").getImageData(0,c.height/2,c.width,1).data;
      return Array.from(row).filter((_,i)=>i%4===0);
    });
    assert.deepEqual(actual,Array.from({length:256},(_,i)=>i%2?255:0));
  };
  await place("thin.png","image/png",Buffer.from(stripes,"base64"));
  await click("#ps-export-btn");await click("#ps-expas-proj-btn");
  await $("#ps-export-fmt").selectOption("project");await click("#ps-export-confirm");
  const project=page.waitForEvent("download");await click("#ps-preflight-dialog [data-pf-go]");
  const buffer=await readFile(await (await project).path());
  const snap=JSON.parse(buffer);
  assert.deepEqual([snap.W,snap.H],[64,36]);
  assert.deepEqual(snap.layers.at(-1).smart.matrix,[.25,0,0,.25,0,0]);
  assert.deepEqual(snap.smartSources.map(s=>[s.width,s.height]),[[256,144]]);
  await $("#ps-file-open").setInputFiles({name:"placed.json",mimeType:"application/json",buffer});
  await page.waitForFunction(()=>document.querySelector("#ps-doc-name").textContent==="placed.json");
  const enlarge=async()=>{
    await page.keyboard.press("Control+Alt+i");await $("#ps-size-w").fill("256");
    await click("#ps-size-ok");await wait(160);await check();
  };
  await enlarge();
  console.log("PASS placed PNG keeps its original single-pixel detail through a 4x reduction, project reload and 4x enlargement");
  await click('[data-menu="file"]');await $(".ps-menu-drop").getByText("导出",{exact:true}).click();
  const pending=page.waitForEvent("download");
  await $(".ps-submenu-drop").getByText("导出分层 PSD (.psd)",{exact:true}).click();
  const psd=await readFile(await (await pending).path());
  await mk(64,36);
  const tabs=await $("#ps-doc-name").textContent();
  await place("striped.psd","image/vnd.adobe.photoshop",psd);
  assert.equal(await $("#ps-doc-name").textContent(),tabs);
  await enlarge();
  console.log("PASS Place Embedded composites a PSD into the active document and retains its original pixels");
  await mk(64,36);await page.keyboard.press("Control+k");await click('[data-pref-cat="general"]');
  await $("#ps-pref-resize-place").uncheck();await $("#ps-pref-smart-place").uncheck();
  await $("#ps-pref-skip-transform").check();await click("#ps-pref-ok");
  await $("#ps-file-place").setInputFiles({name:"raster.png",mimeType:"image/png",buffer:Buffer.from(stripes,"base64")});
  await $(".ps-layer-item").filter({hasText:"raster"}).first().waitFor();
  assert.ok(await $("#ps-xf-ok").isHidden());
  await click('[data-menu="image"]');await click('.ps-menu-drop button[title="显示全部"]');
  await wait(150);await check();
  console.log("PASS native-size placement without transform, reveal off-canvas pixels");
});
