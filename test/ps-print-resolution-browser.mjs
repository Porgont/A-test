import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {workspace} from "./ps-workspace-page.mjs";

await workspace(async({go,page,$,click,wait})=>{
  await go(1550,940);
  const key=async k=>{await page.keyboard.press(k);await wait(125)};
  const open=async(name,buffer)=>{
    await $("#ps-file-open").setInputFiles({name,mimeType:name.endsWith(".psd")?"image/vnd.adobe.photoshop":"application/json",buffer});
    await page.waitForFunction(n=>document.querySelector("#ps-doc-name").textContent===n,name);
    await wait(110);
  };
  const psd=async()=>{
    await click('[data-menu="file"]');
    await $(".ps-menu-drop").getByText("导出",{exact:true}).click();
    const pending=page.waitForEvent("download");
    await $(".ps-submenu-drop").getByText("导出分层 PSD (.psd)",{exact:true}).click();
    return readFile(await (await pending).path());
  };
  const check=(data,ppi)=>{
    assert.deepEqual([data.readUInt32BE(18),data.readUInt32BE(14)],[300,150]);
    const resource=data.indexOf(Buffer.from("3842494d03ed","hex"));assert.ok(resource>0);
    for(const offset of [12,20])assert.equal(data.readUInt32BE(resource+offset)/65536,ppi);
    const other=data.indexOf(Buffer.from("3842494d040d","hex"));assert.ok(other>0);
    return data.readUInt32BE(other+12);
  };
  await click("#ps-new-btn");await $("#ps-new-unit").selectOption("in");
  await $("#ps-new-w").fill("1");await $("#ps-new-h").fill("0.5");await $("#ps-new-ppi").fill("300");
  await click("#ps-new-confirm");await wait(130);
  const original=await psd();check(original,300);
  const light=original.indexOf(Buffer.from("3842494d040d","hex"));
  original.writeUInt32BE(135,light+12);
  await open("print.psd",original);await key("Control+Alt+i");
  assert.equal(await $("#ps-size-ppi").inputValue(),"300");
  assert.equal(await $("#ps-size-print").textContent(),"25.40 × 12.70 mm");
  await $("#ps-size-ppi").fill("0");assert.ok(await $("#ps-size-ok").isDisabled());
  await $("#ps-size-ppi").fill("150");assert.equal(await $("#ps-size-print").textContent(),"50.80 × 25.40 mm");
  await click("#ps-size-ok");await wait(130);
  const changed=await psd();assert.equal(check(changed,150),135);
  assert.deepEqual(changed.subarray(-300*150*4),original.subarray(-300*150*4));
  await key("Control+z");assert.equal(check(await psd(),300),135);
  await key("Control+Shift+z");assert.equal(check(await psd(),150),135);
  console.log("PASS one-inch image, physical dimensions, PSD resolution, source lighting, unchanged pixel data, undo and redo");
  await click("#ps-export-btn");await click("#ps-expas-proj-btn");
  await $("#ps-export-fmt").selectOption("project");await click("#ps-export-confirm");
  const pending=page.waitForEvent("download");await click("#ps-preflight-dialog [data-pf-go]");
  const data=await readFile(await (await pending).path());assert.equal(JSON.parse(data).ppi,150);
  await open("reopen.json",data);check(await psd(),150);
  console.log("PASS project reopen and subsequent PSD export");
});
