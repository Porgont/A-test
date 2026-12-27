import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {workspace} from "./ps-workspace-page.mjs";

// Measure painted pixels, independently of the editor's layout/selection boxes.
await workspace(async({page,$,go,mk,click,wait,drag})=>{
  const key=k=>page.keyboard.press(k),input=$(".ps-text-editor textarea");
  const spacing=async(k,v)=>{
    await click("[data-tf-pop=char]");
    await $(".ps-text-pop select[data-spacing="+k+"]").selectOption(String(v));
    await wait(110);await key("Escape");
  };
  const ink=()=>$("#ps-display").evaluate(c=>{
    const p=c.getContext("2d").getImageData(0,0,c.width,c.height).data;
    let l=c.width,r=0,t=c.height,b=0,n=0,hash=0;
    for(let i=0;i<p.length;i+=4){
      if(p[i+3]<=90||p[i]>=130)continue;
      const x=(i/4)%c.width,y=Math.floor(i/4/c.width);
      l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
      hash=(Math.imul(hash,31)^(i+p[i]))|0;n++;
    }
    return {l,r,t,b,n,hash};
  });
  const near=(a,b)=>assert.ok(Math.abs(a-b)<=1,a+" vs "+b);
  await go(1610,1030);await mk(1300,960);await key("t");await key("Shift+t");
  const box=await $("#ps-display").boundingBox();
  await page.mouse.click(box.x+box.width*.52,box.y+box.height*.28);
  await input.waitFor();await input.focus();await page.keyboard.insertText("孝陵");await input.press("Control+a");
  await $("#ps-tf-size").fill("113");await key("Enter");await wait(120);
  await click("[data-tf-align=center]");await wait(90);
  await spacing("tracking",50);const narrow=await ink();assert.ok(narrow.n>1000);
  // Detaching, using and closing Properties must preserve the active type selection.
  const tab=await $('[data-ws-tab="props"]').boundingBox();
  await drag(tab.x+tab.width/2,tab.y+tab.height/2,400,300);
  assert.deepEqual(await ink(),narrow);assert.equal(await input.count(),1);
  await $(".ps-ws-window select[data-spacing=tracking]").selectOption("250");await wait(110);
  const wide=await ink();
  await click(".ps-ws-window .ps-ws-close");assert.equal(await input.count(),1);
  near(narrow.t-wide.t,100);near(wide.b-narrow.b,100);
  await spacing("leading",200);assert.deepEqual(await ink(),wide,"leading changed a single column");
  await spacing("leading","auto");assert.deepEqual(await ink(),wide);

  await input.press("Control+a");await page.keyboard.insertText("孝陵\n孝陵");await input.press("Control+a");await wait(100);
  const auto=await ink();
  await spacing("leading",100);const tight=await ink();
  await spacing("leading",200);const loose=await ink();
  for(const columns of [tight,loose,auto]){
    near(columns.r,wide.r);near(columns.t,wide.t);near(columns.b,wide.b);
  }
  near(tight.l-loose.l,113);near(tight.l-auto.l,113*.25);
  await spacing("leading","auto");assert.deepEqual(await ink(),auto);
  console.log("PASS vertical centered tracking, independent column leading and Auto");

  // A compact pair of columns puts ink within reach of the central mesh point.
  await spacing("tracking",50);const flat=await ink();
  await click("#ps-text-warp-btn");await $("#ps-warp-style").waitFor();
  await click("#ps-warp-reset");await $("#ps-warp-grid").selectOption("4");await wait(100);
  const rect=await $("#ps-display").boundingBox();
  const x=rect.x+(flat.l+flat.r)/2*rect.width/1300,y=rect.y+(flat.t+flat.b)/2*rect.height/960;
  await drag(x,y,x+35,y-47);await click("#ps-xf-ok");await wait(140);
  const warped=await ink();assert.notDeepEqual(warped,flat);
  await key("Control+z");await wait(110);assert.deepEqual(await ink(),flat);
  await key("Control+y");await wait(110);assert.deepEqual(await ink(),warped);
  await click('[data-menu="window"]');
  await click('.ps-menu-drop[data-active-menu="window"] button[title="属性"]');await wait(130);
  await click("#ps-edit-type");await input.waitFor();await input.press("Control+a");
  await page.keyboard.insertText("孝陵\n孝墓");await wait(100);await key("Control+Enter");await wait(120);
  const edited=await ink();assert.notDeepEqual(edited,warped);
  await click("#ps-export-btn");await click("#ps-expas-proj-btn");
  await $("#ps-export-fmt").selectOption("project");await click("#ps-export-confirm");
  const download=page.waitForEvent("download");await click("#ps-preflight-dialog [data-pf-go]");
  const buffer=await readFile(await (await download).path()),project=JSON.parse(buffer.toString());
  const td=project.layers.find(l=>l.textData).textData;
  assert.equal(td.text,"孝陵\n孝墓");assert.equal(td.direction,"vertical");
  assert.equal(td.leading,125);assert.equal(td.runs[0].tracking,50);
  assert.equal(td.envelope.warp.style,"custom");assert.equal(td.envelope.warp.n,4);
  assert.ok(td.envelope.warp.delta.some(v=>v!==0));
  await $("#ps-file-open").setInputFiles({name:"vertical.pugua-ps.json",mimeType:"application/json",buffer});
  await wait(500);assert.deepEqual(await ink(),edited);
  console.log("PASS vertical custom mesh, history, editable text, project round trip");
});
