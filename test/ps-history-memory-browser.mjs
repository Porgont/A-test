// Measure newly copied full-size surfaces. This counts RGBA work, not process RSS.
// Pass an older HTML path followed by --measure-only to print a baseline.
import assert from "node:assert/strict";
import {workspace} from "./ps-workspace-page.mjs";

await workspace(async({go,page,$,click,drag,ev,wait})=>{
  const side=2048;
  await page.addInitScript(size=>{
    localStorage.setItem("pugua.ps.autosave.enabled","0");
    const proto=CanvasRenderingContext2D.prototype,draw=proto.drawImage;
    let seen=new WeakSet(),count=0;
    const full=c=>c?.width===size&&c?.height===size;
    proto.drawImage=function(src,...args){
      if(full(src)&&full(this.canvas)&&!this.canvas.id&&args.length===2&&!seen.has(this.canvas)){
        count++;seen.add(this.canvas);
      }
      return draw.call(this,src,...args);
    };
    window.copies=()=>{const n=count;count=0;seen=new WeakSet();return n};
  },side);
  await go();
  const key=k=>page.keyboard.press(k),copies=()=>ev(()=>window.copies());
  const doc=async(name,size)=>{
    await click("#ps-new-btn");await $("#ps-new-name").fill(name);
    await $("#ps-new-w").fill(String(size));await $("#ps-new-h").fill(String(size));
    await $("#ps-new-bg").selectOption("transparent");await click("#ps-new-confirm");await wait(140);
  };
  const paint=async(f,color)=>{
    await key("b");
    await $("#ps-fg-color").evaluate((el,c)=>{el.value=c;el.dispatchEvent(new Event("input",{bubbles:true}))},color);
    const box=await $("#ps-display").boundingBox(),y=box.y+box.height*f;
    await drag(box.x+box.width*.4,y,box.x+box.width*.6,y);
  };
  const pixel=f=>$("#ps-display").evaluate((c,f)=>[...c.getContext("2d").getImageData(c.width/2,c.height*f,1,1).data],f);
  const saved=async()=>{
    await click('[data-menu="file"]');await $(".ps-menu-drop").getByText("保存到最近工程",{exact:true}).click();
  };
  const blue=[0,0,255,255],red=[255,0,0,255],clear=[0,0,0,0];
  await doc("Layered",side);
  await paint(.25,"#ff0000");
  await $("#ps-layer-list .main-thumb").last().click();
  await paint(.75,"#0000ff");
  assert.deepEqual(await pixel(.25),red);assert.deepEqual(await pixel(.75),blue);
  await copies();
  await ev(()=>{for(let i=0;i<4;i++)document.querySelector("#ps-snap-new").click()});
  const snaps=await copies();
  await key("Control+a");await copies();
  await ev(()=>{for(let i=0;i<2;i++)document.querySelector("#ps-snap-new").click()});
  const selected=await copies();
  await key("Control+d");await copies();
  await key("Control+z");await key("Control+y");
  const undo=await copies();
  await ev(size=>{
    const proto=HTMLCanvasElement.prototype,blob=proto.toBlob;
    proto.toBlob=function(cb,...args){
      if(this.width!==size||this.height!==size)return blob.call(this,cb,...args);
      proto.toBlob=blob;
      window.resume=()=>blob.call(this,cb,...args);
    };
  },side);
  await saved();await page.waitForFunction(()=>!!window.resume);
  const first=await copies();
  await doc("Small",160);
  await $(".ps-doc-tab").filter({hasText:"Layered.png"}).locator("b").click();
  await key("Control+z");await key("Control+z");await key("Control+z");
  assert.deepEqual(await pixel(.75),clear);
  await ev(()=>window.resume());
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem("ps-recent-items-v1")||"[]").some(x=>x.name==="Layered.png"));
  await copies();
  await $("#ps-snap-list button").first().evaluate(b=>b.click());
  const restore=await copies();
  assert.deepEqual(await pixel(.75),blue);
  await key("Control+z");assert.deepEqual(await pixel(.75),clear);
  await key("Control+y");assert.deepEqual(await pixel(.75),blue);
  page.on("dialog",d=>d.accept());
  await $(".ps-doc-tab").filter({hasText:"Small.png"}).locator(".ps-doc-close").click();await click("#ps-doc-tab .ps-doc-close");
  const closed=await ev(()=>[document.querySelectorAll("#ps-snap-list button").length,document.querySelector("#ps-display").width]);
  console.log("Full-size copies and closed-document state",{snaps,selected,undo,first,restore,closed});
  await $(".ps-recent-card").filter({hasText:"Layered.png"}).click();
  await $("#ps-app:not(.is-empty)").waitFor();
  assert.deepEqual(await pixel(.25),red);assert.deepEqual(await pixel(.75),blue);
  if(process.argv.includes("--measure-only"))return;
  assert.equal(snaps,0,"snapshots must reuse committed layer pixels");
  assert.equal(selected,0,"snapshots also share the committed selection mask");
  assert.ok(undo<=1,"only the restored selection needs a writable copy");
  assert.ok(first<=1,"draft capture must defer later layers until the first PNG is done");
  assert.ok(restore<=2,"restoring a snapshot must not copy its pixels again for history");
  assert.deepEqual(closed,[0,1],"closing the last tab must release the snapshots and native canvas");
  console.log("PASS snapshot sharing, history, blocked draft save, tab switching and recovery");

  // A mask has its own tile map. Reopening must retain both the hidden pixels
  // and the independently edited mask, even when the original draft used patches.
  await $("#ps-layer-list .main-thumb").first().click();await click("#ps-layer-mask");
  await paint(.25,"#000000");assert.deepEqual(await pixel(.25),clear);
  const version=await ev(()=>JSON.parse(localStorage.getItem("ps-recent-items-v1")).find(x=>x.name==="Layered.png").version);
  await saved();
  await page.waitForFunction(v=>JSON.parse(localStorage.getItem("ps-recent-items-v1")).some(x=>x.name==="Layered.png"&&x.version!==v),version);
  await click("#ps-doc-tab .ps-doc-close");
  await $(".ps-recent-card").filter({hasText:"Layered.png"}).click();
  await $("#ps-app:not(.is-empty)").waitFor();
  assert.deepEqual(await pixel(.25),clear);assert.deepEqual(await pixel(.75),blue);
  await $("#ps-layer-list .mask-thumb").first().click();await paint(.25,"#ffffff");
  assert.deepEqual(await pixel(.25),red);
  console.log("PASS independently saved mask tiles retain the underlying pixels");
});
