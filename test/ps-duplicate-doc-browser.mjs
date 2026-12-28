// Synthetic layered document, no user files.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {workspace} from "./ps-workspace-page.mjs";

await workspace(async({page,$,click,wait,go,ev})=>{
  await page.addInitScript(()=>localStorage.setItem("pugua.ps.autosave.enabled","0"));
  await go();
  const fixture=await ev(()=>{
    const W=96,H=64;
    const paint=(color,w=W,h=H)=>{
      const c=document.createElement("canvas");c.width=w;c.height=h;
      const g=c.getContext("2d");g.fillStyle=color;g.fillRect(0,0,w,h);return c.toDataURL();
    };
    const red=paint("red"),blue=paint("blue"),white=paint("white"),data=paint("lime",8,8);
    const tile=x=>{
      const c=document.createElement("canvas");c.width=W;c.height=H;
      const g=c.getContext("2d");g.fillStyle="lime";g.fillRect(x,8,8,8);return c.toDataURL();
    };
    const smart=x=>({sourceId:"linked",matrix:[1,0,0,1,x,8],sourceW:8,sourceH:8,version:1,filters:[]});
    const path={points:[{x:1,y:2,ix:1,iy:2,ox:1,oy:2},{x:6,y:8,ix:6,iy:8,ox:6,oy:8}]};
    return {W,H,ppi:240,layers:[
      {id:1,name:"Canvas",data:blue,mask:white,colorTag:"#e5484d"},
      {id:2,name:"First",data:tile(8),smart:smart(8)},
      {id:3,name:"Second",data:tile(24),smart:smart(24)},
      {id:4,name:"Hidden",data:red,folderId:6,backing:{x:-3,y:-1,canvas:red,mask:white},alphaLock:true,pixelLock:true,lockPos:true},
      {id:5,name:"Clipped",data,folderId:6,pixelRect:{x:3,y:6},clipped:true},
      {id:6,name:"Inner",isFolder:true,folderId:7,folded:true,lockPos:true,psdGroupLocks:4},
      {id:7,name:"Outer",isFolder:true,visible:false,blend:"multiply"}
    ],smartSources:[{id:"linked",version:1,width:8,height:8,data}],
      channels:[{name:"Alpha",data:white,visible:false}],savedSelections:[{name:"Saved",data:white}],
      guides:[{axis:"v",pos:22}],pathState:{work:path,index:-1,saved:[{...path,name:"Curve"}]},
      panelData:{comps:[{name:"Only",layers:[{id:7,visible:false}]}],timeline:[{layer:2,ms:80}]}};
  });
  const project=async()=>{
    await click("#ps-export-btn");await click("#ps-expas-proj-btn");
    await $("#ps-export-fmt").selectOption("project");await click("#ps-export-confirm");
    const pending=page.waitForEvent("download");await click("#ps-preflight-dialog [data-pf-go]");
    return JSON.parse(await readFile(await (await pending).path(),"utf8"));
  };
  const pixel=x=>$("#ps-display").evaluate((c,x)=>[...c.getContext("2d").getImageData(x,10,1,1).data],x);
  const row=name=>$(".ps-layer-item").filter({has:page.getByText(name,{exact:true})});
  await $("#ps-file-open").setInputFiles({name:"source.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(fixture))});
  await page.waitForFunction(()=>document.querySelector("#ps-doc-name").textContent==="source.json");
  const original=await project();
  if(!await $("#ps-snap-doc").isVisible()){
    if(await $('[data-layer-tab="history"]').isVisible())await click('[data-layer-tab="history"]');
    else{await click('[data-menu="window"]');await $('.ps-menu-drop button').filter({hasText:"历史记录"}).first().click()}
  }
  await click("#ps-snap-doc");await wait(150);
  assert.equal(await $("#ps-doc-name").textContent(),"source-副本.png");
  assert.deepEqual(await pixel(50),[0,0,255,255]);
  for(const x of [10,26])assert.deepEqual(await pixel(x),[0,255,0,255]);
  const copy=await project();
  assert.equal(copy.ppi,240);
  for(const k of ["ppi","channels","savedSelections","guides","pathState","smartSources"])assert.deepEqual(copy[k],original[k],k);
  const ids=new Map(original.layers.map((l,i)=>[l.id,copy.layers[i]?.id]));
  assert.deepEqual(copy.layers,original.layers.map(l=>({...l,id:ids.get(l.id),folderId:ids.get(l.folderId)||0})));
  assert.equal(copy.panelData.comps[0].layers[0].id,copy.layers[6].id);
  assert.equal(copy.panelData.timeline[0].layer,copy.layers[1].id);
  console.log("PASS duplicate document groups, layer properties, smart objects, paths, channels and references");

  if(!await row("First").isVisible())await click('[data-layer-tab="layers"]');
  await row("First").locator(".ps-smart-badge").click();await click("#ps-smart-clear");await click("#ps-smart-apply");
  for(const x of [10,26])assert.deepEqual(await pixel(x),[0,0,255,255]);
  await row("Canvas").locator(".mask-thumb").click();await page.keyboard.press("Control+a");await page.keyboard.press("Delete");
  assert.deepEqual(await pixel(50),[0,0,0,0]);
  await page.keyboard.press("Control+z");assert.deepEqual(await pixel(50),[0,0,255,255]);
  await row("Canvas").locator(".main-thumb").click();await page.keyboard.press("Control+a");await page.keyboard.press("Delete");
  assert.deepEqual(await pixel(50),[0,0,0,0]);
  await $(".ps-doc-tab").filter({has:page.getByText("source.json",{exact:true})}).locator("b").click();
  assert.deepEqual(await project(),original);
  console.log("PASS linked edits stay in the copy and the original remains intact");
});
