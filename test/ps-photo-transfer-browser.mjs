// Verify the bytes of unedited originals, the format of retouched copies,
// transparency, and the separate, lossless path for edited composites.
import {workspace} from "./ps-workspace-page.mjs";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

await workspace(async({page,$,go,click,ev,wait,drag})=>{
  const action=k=>click('#ps-studio [data-action="'+k+'"]:visible');
  const download=async run=>{
    const pending=page.waitForEvent("download",{timeout:20000});await run();
    const f=await pending;return {name:f.suggestedFilename(),data:await readFile(await f.path())};
  };
  const check=async name=>page.waitForFunction(s=>document.getElementById("ps-doc-name")?.textContent===s,name);
  const digest=()=>$("#ps-display").evaluate(c=>{
    const data=c.getContext("2d").getImageData(0,0,c.width,c.height).data;let hash=0;
    for(const b of data)hash=Math.imul(hash,31)+b|0;
    return [c.width,c.height,hash,data[3]];
  });
  const toStudio=async()=>{
    await click("#ps-mode-btn");
    await click('.ps-menu-drop[data-active-menu="mode"] [role="menuitem"]');
    await $("#ps-studio .st-picture").waitFor({state:"visible",timeout:24000});
    const back=$("#ps-studio .st-retouch");await page.waitForFunction(()=>!document.querySelector("#ps-studio .st-retouch")?.disabled);
    assert.match(await back.innerText(),/转到普通模式/);await wait(220);
  };
  const back=async name=>{
    await action("retouch");await page.waitForFunction(()=>!document.querySelector("#ps-studio").open);
    await check(name);await wait(180);
  };
  for(const [ext,mime,fmt,magic] of [["JPEG","image/jpeg","jpg","ffd8"],["webp","image/webp","webp","52494646"],["png","image/png","png","89504e47"]]){
    await go();
    const name="photo."+ext,copy="photo-edit."+ext;
    const buffer=Buffer.from(await ev(type=>{
      const c=document.createElement("canvas");c.width=511;c.height=367;
      const p=c.getContext("2d");p.fillStyle="#123d81";p.fillRect(12,14,445,367);
      p.fillStyle="#ffda30";p.fillRect(47,24,391,249);
      return c.toDataURL(type,.84).split(",")[1];
    },mime),"base64");
    await $("#ps-file-open").setInputFiles({name,mimeType:mime,buffer});await check(name);await wait(200);
    const before=await digest();
    assert.deepEqual(before.slice(0,2),[511,367]);assert.equal(before[3],fmt==="jpg"?255:0);
    await toStudio();await action("export");
    assert.equal(await $("#ps-studio [data-format]").inputValue(),fmt);
    const original=await download(()=>action("applySheet"));
    assert.ok(original.name.endsWith("."+ext),original.name);
    assert.ok(original.data.equals(buffer),"unedited photo kept original bytes "+ext);
    if(fmt!=="png"){
      for(const cap of ["4096","0"]){
        await action("export");
        await $("#ps-studio [data-size]").selectOption(cap);
        await $("#ps-studio [data-quality]").fill("30");
        const compressed=await download(()=>action("applySheet"));
        assert.ok(!compressed.data.equals(buffer),"honour custom quality, even without resizing "+ext);
        assert.ok(compressed.data.toString("hex",0,4).startsWith(magic),compressed.name);
      }
    }
    await back(copy);assert.deepEqual(await digest(),before);
    assert.equal(await $(".ps-doc-tab").count(),2);
    await click("#ps-export-btn");assert.equal(await $("#ps-expas-fmt").inputValue(),mime);
    const result=await download(()=>click("#ps-expas-go"));
    assert.ok(result.name.endsWith("."+ext),result.name);
    assert.ok(result.data.toString("hex",0,4).startsWith(magic),result.name);
    if(ext==="JPEG"){
      // An edited JPEG travels through a lossless internal copy, retaining
      // its original display extension. This must not silently discard edits.
      await click("#ps-layer-add");await page.keyboard.press("b");await wait(100);
      const r=await $("#ps-display").boundingBox();
      await drag(r.x+r.width*.23,r.y+r.height*.45,r.x+r.width*.66,r.y+r.height*.58);
      const edited=await digest();assert.notEqual(edited[2],before[2]);
      await toStudio();await back(copy);assert.deepEqual(await digest(),edited);
      assert.equal(await $(".ps-doc-tab").count(),3);
      await $(".ps-doc-tab").first().click();await check(name);assert.deepEqual(await digest(),before);
    }
    console.log("PASS",ext,"original, retouch, normal output signature, dimensions and alpha",result.name);
  }
});
