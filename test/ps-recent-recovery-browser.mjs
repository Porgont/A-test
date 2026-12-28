import assert from "node:assert/strict";
import {workspace} from "./ps-workspace-page.mjs";

await workspace(async({page,$,go,click,drag,ev})=>{
  await page.addInitScript(()=>localStorage.setItem("conium.ps.modes-tour.v1","1"));
  await go();await click("#ps-recent-auto");
  const blank=async(name,width)=>{
    await click("#ps-new-btn");await $("#ps-new-name").fill(name);
    await $("#ps-new-w").fill(String(width));await $("#ps-new-h").fill("420");
    await $("#ps-new-bg").selectOption("transparent");await click("#ps-new-confirm");await page.keyboard.press("b");
  };
  const paint=async y=>{
    const r=await $("#ps-display").boundingBox(),top=r.y+r.height*y/420;
    await drag(r.x+r.width*.15,top,r.x+r.width*.85,top);
  };
  const guarded=()=>ev(()=>!window.dispatchEvent(new Event("beforeunload",{cancelable:true})));
  const version=name=>ev(name=>JSON.parse(localStorage.getItem("ps-recent-items-v1")).find(r=>r.name===name).version,name);
  await blank("Target",720);await paint(80);
  await blank("Source",640);await paint(160);
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem("ps-recent-items-v1")||"[]").length===2);
  const target=await version("Target.png"),source=await version("Source.png");

  // Fail only the active document. A successful copy to the other slot must keep its warning.
  await ev(()=>{
    const real=HTMLCanvasElement.prototype.toBlob;
    window.restoreEncoding=()=>{HTMLCanvasElement.prototype.toBlob=real};
    HTMLCanvasElement.prototype.toBlob=function(cb,...args){
      if(this.width===640&&this.height===420)return queueMicrotask(()=>cb(null));
      return real.call(this,cb,...args);
    };
  });
  await paint(320);
  await $("#ps-recent-state").filter({hasText:/Source.*保存失败/}).waitFor();
  await $("#ps-layer-dup").evaluate(b=>b.click());await $("#ps-dup-doc").selectOption({index:0});await click("#ps-dup-confirm");
  await page.waitForFunction(v=>JSON.parse(localStorage.getItem("ps-recent-items-v1")).some(r=>r.name==="Target.png"&&r.version!==v),target);
  assert.equal(await version("Source.png"),source);
  assert.equal(await guarded(),true);assert.match(await $("#ps-recent-state").textContent(),/Source.*保存失败/);

  await ev(()=>window.restoreEncoding());
  await click('#ps-menubar [data-menu="file"]');await $(".ps-menu-drop").getByText("保存到最近工程",{exact:true}).click();
  await page.waitForFunction(v=>JSON.parse(localStorage.getItem("ps-recent-items-v1")).some(r=>r.name==="Source.png"&&r.version!==v),source);
  assert.equal(await guarded(),false);
  await page.reload();await $(".ps-recent-card").filter({hasText:"Target.png"}).click();
  await $("#ps-app:not(.is-empty)").waitFor();
  assert.deepEqual(await $("#ps-display").evaluate(c=>[c.width,...[80,160,320].map(y=>c.getContext("2d").getImageData(320,y,1,1).data[3])]),[720,255,255,255]);
  console.log("PASS inactive document save, isolated failure, manual retry and restored pixels");
});
