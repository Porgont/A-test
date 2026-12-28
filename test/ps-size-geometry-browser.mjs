import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {workspace} from "./ps-workspace-page.mjs";

await workspace(async({go,page,$,click,ev,wait,drag})=>{
  await page.addInitScript(()=>localStorage.setItem("pugua.ps.autosave.enabled","0"));
  await go(1440,980);
  const key=async k=>{await page.keyboard.press(k);await wait(130)};
  const canvas=$("#ps-display"),dims=()=>canvas.evaluate(c=>[c.width,c.height]);
  const project=async()=>{
    await click("#ps-export-btn");await click("#ps-expas-proj-btn");
    await $("#ps-export-fmt").selectOption("project");await click("#ps-export-confirm");
    const pending=page.waitForEvent("download");await click("#ps-preflight-dialog [data-pf-go]");
    return JSON.parse(await readFile(await (await pending).path(),"utf8"));
  };
  const load=async (p,name)=>{
    await $("#ps-file-open").setInputFiles({name,mimeType:"application/json",buffer:Buffer.from(JSON.stringify(p))});
    await page.waitForFunction(n=>document.querySelector("#ps-doc-name").textContent===n,name);
    await wait(120);
  };
  await click("#ps-new-btn");await $("#ps-new-unit").selectOption("px");
  const w=$("#ps-new-w"),h=$("#ps-new-h");
  await w.fill("16385");await h.fill("14");assert.ok(await $("#ps-new-confirm").isDisabled());
  assert.ok(await $("#ps-new-save-preset").isDisabled());
  await w.fill("10000");await h.fill("7000");assert.ok(await $("#ps-new-confirm").isDisabled());
  await w.fill("8");await h.fill("6");
  assert.equal(await $("#ps-new-px-read").textContent(),"8 × 6 px");
  await click("#ps-new-confirm");await wait(180);assert.deepEqual(await dims(),[8,6]);
  await key("Control+Alt+c");assert.ok(await $("#ps-size-resample-row").isHidden());
  await $("#ps-size-w").fill("8200");await $("#ps-size-h").fill("1");await click("#ps-size-ok");
  assert.deepEqual(await dims(),[8200,1]);await key("Control+z");assert.deepEqual(await dims(),[8,6]);
  console.log("PASS small pixel canvas, long strip, dimension warnings and canvas undo");
  page.once("dialog",d=>d.accept("6400"));await $("#ps-zoom-read").evaluate(b=>b.click());await wait(140);
  const box=await canvas.boundingBox(),ruler=await $("#ps-ruler-x").boundingBox();
  const x0=box.x+box.width/2;
  assert.equal(box.height,384);assert.ok(await $("#ps-snap-btn").evaluate(b=>b.classList.contains("is-on")));
  await drag(x0,ruler.y+ruler.height/2,x0,box.y+64);
  assert.deepEqual((await project()).guides,[{axis:"h",pos:1}]);
  await key("Control+z");assert.equal((await project()).guides,undefined);
  await key("Control+Shift+z");assert.deepEqual((await project()).guides,[{axis:"h",pos:1}]);
  console.log("PASS one-pixel guide placement at 6400% with snapping on, undo and redo");

  const [data,selection]=await ev(()=>{
    const c=document.createElement("canvas");c.width=8;c.height=6;
    const g=c.getContext("2d");g.fillRect(0,0,8,6);g.fillStyle="white";g.fillRect(1,2,1,1);
    const data=c.toDataURL();g.clearRect(0,0,8,6);g.fillRect(1,2,1,1);
    return [data,c.toDataURL()];
  });
  const path={points:[{x:1,y:2,ix:0,iy:2,ox:2,oy:2},{x:3,y:4,ix:2,iy:4,ox:4,oy:4}]};
  await load({W:8,H:6,layers:[{id:1,name:"Spot",data}],channels:[{name:"Spot mask",data}],
    guides:[{axis:"v",pos:1}],savedSelections:[{name:"Star",data:selection}],
    pathState:{work:path,saved:[{...path,name:"Saved"}],index:-1}},"spot.json");
  await key("Control+Alt+i");assert.ok(await $("#ps-size-link").isChecked());
  await $("#ps-size-w").fill("24");assert.equal(await $("#ps-size-h").inputValue(),"18");
  await $("#ps-size-h").fill("12");assert.equal(await $("#ps-size-w").inputValue(),"16");
  await $("#ps-size-interp").selectOption("nearest");await click("#ps-size-ok");await wait(140);
  const inspect=async(width,height,x,y,span,point)=>{
    const snap=await project();
    assert.deepEqual([snap.W,snap.H],[width,height]);
    for(const p of [snap.pathState.work,snap.pathState.saved[0]])assert.deepEqual(p.points[0],point);
    assert.deepEqual(snap.guides,[{axis:width===12?"h":"v",pos:span}]);
    assert.deepEqual(snap.savedSelections.map(item=>item.name),["Star"]);
    const pixels=await ev(async sources=>{
      const decoded=await Promise.all(sources.map(async source=>{
        const image=new Image();image.src=source;await image.decode();
        const temp=document.createElement("canvas");temp.width=image.width;temp.height=image.height;
        temp.getContext("2d").drawImage(image,0,0);
        return temp;
      }));
      return [document.querySelector("#ps-display"),...decoded].map((c,index)=>{
        const d=c.getContext("2d").getImageData(0,0,c.width,c.height).data,points=[];
        const offset=index===2?3:0;
        for(let i=0;i<d.length;i+=4)if(d[i+offset])points.push([(i/4)%c.width,Math.floor(i/4/c.width),d[i+offset]]);
        return [c.width,c.height,points];
      });
    },[snap.channels[0].data,snap.savedSelections[0].data]);
    const points=[];
    for(let j=0;j<span;j++)for(let i=0;i<span;i++)points.push([x+i,y+j,255]);
    for(const item of pixels)assert.deepEqual(item,[width,height,points]);
    return snap;
  };
  const scaled={x:2,y:4,ix:0,iy:4,ox:4,oy:4};
  await inspect(16,12,2,4,2,scaled);
  await key("Control+z");await inspect(8,6,1,2,1,path.points[0]);
  await key("Control+Shift+z");await inspect(16,12,2,4,2,scaled);
  await click('[data-menu="image"]');await click('.ps-menu-drop button[title="图像旋转"]');
  await click('.ps-submenu-drop button[title="顺时针 90°"]');await wait(120);
  const turn={x:8,y:2,ix:8,iy:0,ox:8,oy:4};
  const saved=await inspect(12,16,6,2,2,turn);
  await load(saved,"reopen.json");await inspect(12,16,6,2,2,turn);
  console.log("PASS proportional resize, nearest pixels, channels, paths, guides and named masks, undo, redo, rotation and reopen");
  await key("Control+a");
  page.once("dialog",d=>d.accept("Canvas"));
  await click('[data-menu="select"]');await click('.ps-menu-drop button[title="存储选区…"]');await wait(110);
  const names=async()=>(await project()).savedSelections.map(s=>s.name);
  assert.deepEqual(await names(),["Star","Canvas"]);
  await key("Control+z");assert.deepEqual(await names(),["Star"]);
  await key("Control+Shift+z");assert.deepEqual(await names(),["Star","Canvas"]);
  console.log("PASS storing a selection adds an undoable project change");
  await key("Control+z");await key("Control+d");await key("c");
  await $('[data-opt="cropPreset"]').selectOption("dimensions");
  await $("#ps-crop-w").fill("3");await $("#ps-crop-h").fill("1");
  await click("#ps-crop-swap");
  assert.equal(await $("#ps-crop-w").inputValue(),"1");
  assert.equal(await $("#ps-crop-h").inputValue(),"3");
  await $('[data-opt="cropDelete"]').uncheck();await click("#ps-crop-apply");
  assert.deepEqual(await dims(),[1,3]);
  await key("Control+Alt+i");await $("#ps-size-w").fill("4096");
  assert.equal(await $("#ps-size-h").inputValue(),"12288");
  assert.ok(await $("#ps-size-ok").isDisabled());
  assert.match(await $("#ps-size-warning").textContent(),/画布外/);
  await key("Escape");await key("Control+z");await inspect(12,16,6,2,2,turn);
  console.log("PASS one-pixel crop, swap, retained off-canvas size check and undo");
});
