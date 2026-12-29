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

// Simulate engines that reject Blob values and a later failure during the
// index update. The prior thumbnail, version and document must survive together.
await workspace(async({page,$,go,click,drag,ev})=>{
  await page.addInitScript(()=>{
    localStorage.setItem("conium.ps.modes-tour.v1","1");
    localStorage.setItem("pugua.ps.autosave.enabled","0");
    const put=IDBObjectStore.prototype.put;
    window.draftWrites=[];
    IDBObjectStore.prototype.put=function(value,key){
      if(this.transaction.db.name==="pugua-ps-autosave-v1"){
        if(value?.proj?.layers){
          const layer=value.proj.layers[0].data;
          window.draftWrites.push(layer instanceof Blob?"blob":layer instanceof ArrayBuffer?"buffer":"other");
          if(layer instanceof Blob)throw new DOMException("Blob not supported","DataCloneError");
        }
        if(key==="recent:index"&&window.failCatalog)throw new DOMException("Out of space","QuotaExceededError");
      }
      return put.apply(this,arguments);
    };
  });
  await go();await click("#ps-new-btn");await $("#ps-new-name").fill("Fallback");
  await $("#ps-new-w").fill("500");await $("#ps-new-h").fill("360");
  await $("#ps-new-bg").selectOption("transparent");await click("#ps-new-confirm");await page.keyboard.press("b");
  const paint=async y=>{
    const r=await $("#ps-display").boundingBox();
    await drag(r.x+r.width*.2,r.y+r.height*y/360,r.x+r.width*.8,r.y+r.height*y/360);
  };
  const save=async()=>{
    await click('#ps-menubar [data-menu="file"]');
    await $(".ps-menu-drop").getByText("保存到最近工程",{exact:true}).click();
  };
  await paint(75);await save();
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem("ps-recent-items-v1")||"[]").some(r=>r.draft));
  const before=await ev(()=>localStorage.getItem("ps-recent-items-v1"));
  const writes=await ev(()=>window.draftWrites);
  assert.equal(writes.at(-1),"buffer");assert.ok(writes.includes("blob"));
  await paint(260);await ev(()=>{window.failCatalog=true});await save();
  await $("#ps-recent-state").filter({hasText:/保存失败/}).waitFor();
  assert.equal(await ev(()=>localStorage.getItem("ps-recent-items-v1")),before);
  assert.deepEqual(await ev(()=>window.draftWrites),[...writes,"buffer"]);
  assert.equal(await ev(()=>!window.dispatchEvent(new Event("beforeunload",{cancelable:true}))),true);
  page.once("dialog",d=>d.accept());
  await page.reload();await $(".ps-recent-card").filter({hasText:"Fallback.png"}).click();
  await $("#ps-app:not(.is-empty)").waitFor();
  assert.deepEqual(await $("#ps-display").evaluate(c=>[75,260].map(y=>c.getContext("2d").getImageData(250,y,1,1).data[3])),[255,0]);
  console.log("PASS Blob fallback, storage-full rollback, unchanged recent index and prior pixels");

  // Model another tab updating our draft and opening seven other projects.
  // Our page still has the old version. Both edits must remain independently openable.
  const original=await ev(async()=>{
    const db=await new Promise((resolve,reject)=>{
      const r=indexedDB.open("pugua-ps-autosave-v1",1);
      r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
    });
    try{
      return await new Promise((resolve,reject)=>{
        const tx=db.transaction("kv","readwrite"),st=tx.objectStore("kv"),q=st.get("recent:index");
        let id;
        tx.onabort=()=>reject(tx.error);tx.oncomplete=()=>resolve(id);
        q.onsuccess=()=>{
          const meta=q.result[0];id=meta.id;
          const r=st.get("recent:"+id);
          r.onsuccess=()=>{
            meta.owner="other-tab";meta.version="other-version";meta.time=1;
            const original={...r.result,version:meta.version};
            st.put(original,"recent:"+id);
            const rows=[meta];
            for(let i=1;i<=7;i++){
              const key="fixture-"+i;
              rows.unshift({...meta,id:key,name:key+".png",time:i+1});
              st.put({...original,docName:key+".png"},"recent:"+key);
            }
            st.put(rows,"recent:index");
          };
        };
      });
    }finally{db.close()}
  });
  await page.keyboard.press("b");await paint(260);await save();
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem("ps-recent-items-v1")||"[]").some(r=>r.conflict));
  const rows=await ev(()=>JSON.parse(localStorage.getItem("ps-recent-items-v1")));
  assert.equal(rows.length,8);assert.equal(rows.filter(r=>r.conflict).length,1);
  assert.ok(rows.some(r=>r.id===original&&r.version==="other-version"));assert.ok(!rows.some(r=>r.id==="fixture-1"));
  for(const [index,alpha] of [[0,255],[1,0]]){
    await page.reload();await $(".ps-recent-card").filter({hasText:"Fallback.png"}).nth(index).click();
    await $("#ps-app:not(.is-empty)").waitFor();
    assert.equal(await $("#ps-display").evaluate(c=>c.getContext("2d").getImageData(250,260,1,1).data[3]),alpha);
  }
  console.log("PASS full recent list preserves both sides of a concurrent draft conflict");
});
