import {workspace} from "./ps-workspace-page.mjs";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
await workspace(async({page,$,go,mk,click,wait,ev,drag})=>{
  const key=k=>page.keyboard.press(k);
  const signature=()=>$("#ps-display").evaluate(c=>{
    const p=c.getContext("2d").getImageData(0,0,c.width,c.height).data;
    let x=0,n=0,l=c.width,r=0,t=c.height,b=0;
    for(let i=0;i<p.length;i+=4){
      const a=p[i+3]*(255-p[i]);x=(Math.imul(x,31)+a)|0;
      if(a>1500){n++;l=Math.min(l,i/4%c.width);r=Math.max(r,i/4%c.width);t=Math.min(t,Math.floor(i/4/c.width));b=Math.max(b,Math.floor(i/4/c.width))}
    }
    return {x,n,l,t,r,b};
  });
  const project=async()=>{
    await click("#ps-export-btn");await click("#ps-expas-proj-btn");
    await $("#ps-export-fmt").selectOption("project");await click("#ps-export-confirm");
    const pending=page.waitForEvent("download");await click("#ps-preflight-dialog [data-pf-go]");
    return JSON.parse(await readFile(await (await pending).path(),"utf8"));
  };
  const warp=async()=>{
    await click("#ps-text-warp-btn");await $("#ps-warp-style").waitFor();
    assert.equal(await $("#ps-tp-warp").count(),0);
  };
  const choose=async s=>{await click("#ps-warp-style");assert.equal(await $("[data-warp-style]").count(),17);
    await click('[data-warp-style="'+s+'"]');await wait(90)};
  const type=p=>p.layers.find(l=>l.textData)?.textData;
  const snap=async name=>{if(process.env.PS_PANEL_SUMMARY)await page.screenshot({path:process.env.PS_PANEL_SUMMARY+"/"+name+".png"})};
  const input=$(".ps-text-editor textarea");
  await go(1520,990);await mk(1250,810);
  await click(".ps-tool[data-tool=text]");
  const box=await $("#ps-display").boundingBox();
  await page.mouse.click(box.x+box.width*.23,box.y+box.height*.41);
  await input.waitFor();await input.focus();await page.keyboard.insertText("孝陵 Studio");await input.press("Control+a");
  assert.equal(await input.inputValue(),"孝陵 Studio");
  await $("#ps-tf-size").fill("102");await key("Enter");await wait(90);
  const flat=await signature();assert.ok(flat.n>1000,JSON.stringify(flat));
  await warp();await choose("wave");await snap("warp");
  assert.ok((await signature()).n>100);assert.notDeepEqual(await signature(),flat);
  await click("#ps-xf-cancel");assert.deepEqual(await signature(),flat);
  await click("[data-tf-pop=more]");await click('[data-tf-act="warp"]');
  await choose("wave");
  await $("#ps-warp-bend").fill("73");await wait(120);
  const preview=await signature(),renderer=await $("#ps-app").getAttribute("data-warp-renderer");
  if(process.env.PS_TEST_GPU==="1")assert.equal(renderer,"webgl2");
  if(process.env.PS_NO_WEBGL==="1")assert.equal(renderer,"canvas2d");
  await $("#ps-warp-bend").blur();
  await click("#ps-xf-ok");await wait(120);const wave=await signature();
  assert.notDeepEqual(wave,flat);
  for(const k of ["l","t","r","b"])assert.ok(Math.abs(preview[k]-wave[k])<4,JSON.stringify({renderer,preview,wave}));
  assert.ok(Math.abs(preview.n/wave.n-1)<.04,JSON.stringify({renderer,preview,wave}));
  console.log("PASS",renderer,"preview bounds and coverage", preview, wave);
  await key("Control+z");await wait(90);assert.deepEqual(await signature(),flat);
  await key("Control+y");await wait(90);assert.deepEqual(await signature(),wave);
  await warp();assert.equal(+await $("#ps-warp-bend").inputValue(),73);
  await click("#ps-xf-ok");await wait(90);assert.deepEqual(await signature(),wave);
  await key("Control+z");await wait(90);assert.deepEqual(await signature(),flat,"unchanged warp must not add a history entry");
  await key("Control+y");await wait(90);
  await click("#ps-edit-type");await input.waitFor();await input.press("Control+a");
  await page.keyboard.insertText("可编辑 Warp");await wait(90);await snap("warp-edit");
  await key("Control+Enter");await wait(100);
  const edited=await signature();assert.notDeepEqual(edited,wave);
  const p=await project(),td=type(p);assert.equal(td.text,"可编辑 Warp");assert.equal(td.envelope.warp.style,"wave");assert.equal(td.envelope.warp.bend,73);
  await $("#ps-file-open").setInputFiles({name:"type.pugua-ps.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(p))});
  await wait(500);assert.deepEqual(await signature(),edited);
  await click(".ps-tool[data-tool=text]");await warp();
  assert.equal(+await $("#ps-warp-bend").inputValue(),73);
  await click("#ps-warp-reset");await $("#ps-warp-grid").selectOption("4");await wait(50);
  const rect=await $("#ps-display").boundingBox();
  const normal=await signature(),x=rect.x+(normal.l+normal.r)/2*rect.width/p.W,y=rect.y+(normal.t+normal.b)/2*rect.height/p.H;
  await drag(x,y,x+39,y-57);await click("#ps-xf-ok");await wait(100);
  const custom=type(await project());
  assert.equal(custom.text,"可编辑 Warp");assert.equal(custom.envelope.warp.n,4);
  assert.ok(custom.envelope.warp.delta.some(v=>v!==0));
  await warp();await click("#ps-warp-reset");await click("#ps-xf-ok");await wait(80);
  const cleared=type(await project());assert.equal(cleared.envelope,undefined);assert.equal(cleared.text,td.text);
  console.log("PASS editable warp from both type bars, cancel, undo/redo, text edit, 17 styles, re-open, custom grid, reset");
});
