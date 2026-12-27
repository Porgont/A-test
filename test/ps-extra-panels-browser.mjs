import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {workspace} from "./ps-workspace-page.mjs";

await workspace(async({page,$,wait,click,go,ev,drag})=>{
  await go(1440,920);
  const pane=k=>'[data-extra-panel="'+k+'"]';
  const action=(k,id)=>pane(k)+' [data-xp="'+id+'"]';
  const labels={histogram:"直方图",measurements:"测量记录",comps:"图层复合",notes:"注释",timeline:"时间轴"};
  const show=async k=>{
    if(await $(pane(k)).isVisible())return;
    await click('#ps-menubar [data-menu="window"]');
    await $(".ps-menu-drop").getByText(labels[k],{exact:true}).click();await wait(200);
    await $(pane(k)).waitFor({timeout:1600});
  };
  const tap=async(k,id)=>{await click(action(k,id));await wait(100)};
  const key=async k=>{await page.keyboard.press("Control+"+k);await wait(150)};
  const open=async(name,type,buffer,n)=>{
    await $("#ps-file-open").setInputFiles({name,mimeType:type,buffer});
    await page.waitForFunction(n=>document.querySelectorAll(".ps-doc-tab").length===n,n);await wait(180);
  };
  const png=await ev(()=>{
    const c=document.createElement("canvas");c.width=300;c.height=180;
    const ctx=c.getContext("2d");
    ctx.fillStyle="rgb(40,120,240)";ctx.fillRect(0,0,150,180);
    ctx.fillStyle="rgb(160,200,20)";ctx.fillRect(150,0,150,180);
    return c.toDataURL().split(",")[1];
  });
  await open("testing.png","image/png",Buffer.from(png,"base64"),1);
  const sample=sel=>$(sel).evaluate(c=>Array.from(c.getContext("2d").getImageData(Math.floor(c.width*.25),Math.floor(c.height*.45),1,1).data));
  const display=()=>sample("#ps-display");
  const original=[40,120,240,255],black=[0,0,0,255];
  const file=async run=>{
    const dl=page.waitForEvent("download");await run();
    return readFileSync(await (await dl).path());
  };
  const saveProject=async()=>{
    await click("#ps-export-btn");await click("#ps-expas-proj-btn");
    await click("#ps-export-confirm");
    return file(()=>click("#ps-preflight-dialog [data-pf-go]"));
  };
  const xp=k=>$(pane(k));
  const hist=xp("histogram");
  await show("histogram");
  await hist.locator("select").first().selectOption("1");
  const stat=k=>hist.locator('[data-stat="'+k+'"]').textContent();
  await hist.locator('[data-stat="count"]').getByText("54000",{exact:true}).waitFor({timeout:3500});
  assert.equal(await stat("mean"),"100");assert.equal(await stat("sd"),"60");
  const chart=await hist.locator("canvas").boundingBox();
  await drag(chart.x+chart.width*.09,chart.y+30,chart.x+chart.width*.3,chart.y+30);
  assert.equal(await stat("amount"),"27000");
  await hist.locator("canvas").dblclick();
  await tap("histogram","exact");await wait(180);
  assert.equal(await stat("amount"),"54000");
  console.log("PASS exact channel histogram, mean, standard deviation and interactive range");

  await show("measurements");await tap("measurements","record");
  const records=xp("measurements").locator("tbody tr");
  const metrics=async i=>records.nth(i).locator("td").evaluateAll(cells=>cells.map(c=>Number(c.textContent)));
  assert.deepEqual(await metrics(0),[1,0,0,300,180,54000,100,160,130]);
  await key("1");await page.keyboard.press("m");await wait(160);
  const rect=await $("#ps-display").boundingBox();
  await drag(rect.x+.1*rect.width,rect.y+.2*rect.height,rect.x+.4*rect.width,rect.y+.6*rect.height);
  await tap("measurements","record");
  const [,x,y,w,h,area,...rgb]=await metrics(1);
  assert.ok(Math.abs(x-30)<=2&&Math.abs(y-36)<=2&&Math.abs(w-90)<=2&&Math.abs(h-72)<=2,JSON.stringify([x,y,w,h]));
  assert.deepEqual(rgb,[40,120,240]);assert.equal(area,w*h);
  const csv=await file(()=>tap("measurements","csv"));
  assert.match(csv.toString(),/300,180,54000,100,160,130/);
  await key("z");assert.equal(await records.count(),1);
  await key("y");assert.equal(await records.count(),2);
  await records.nth(1).click();await tap("measurements","delete");assert.equal(await records.count(),1);
  await key("d");await page.keyboard.press("v");
  console.log("PASS exact selection dimensions, area and mean RGB, CSV download, undo and redo");

  await show("notes");const notes=xp("notes");
  const text="Local color proof";
  await notes.locator("input").fill("Artist");
  await notes.locator("textarea").fill(text);
  await tap("notes","locate");
  const surface=await $(".ps-xp-placing").boundingBox();
  await page.mouse.click(surface.x+.3*surface.width,surface.y+.4*surface.height);
  await tap("notes","save");
  assert.equal(await notes.locator("output").textContent(),"1 / 1");
  assert.equal(await $(".ps-xp-pins span").count(),1);
  assert.deepEqual(await display(),original);
  await key("z");assert.equal(await notes.locator("output").textContent(),"0 / 0");
  await key("y");assert.equal(await notes.locator("textarea").inputValue(),text);
  console.log("PASS positioned annotation, no image contamination, undo and redo");

  await click('#ps-menubar [data-menu="window"]');
  await $(".ps-menu-drop").getByText("注释",{exact:true}).click();await wait(160);
  await show("comps");const comps=xp("comps"),name=comps.locator("input");
  assert.equal(await $(".ps-xp-pins span").count(),0);
  await key("Shift+n");await page.keyboard.press("Alt+Backspace");await wait(200);
  assert.deepEqual(await display(),black);
  await name.fill("Dark");await tap("comps","new");
  if(!await $("#ps-layer-list .ps-layer-eye").first().isVisible())await page.keyboard.press("F7");
  await click("#ps-layer-list .ps-layer-eye");await wait(160);
  assert.deepEqual(await display(),original);
  await show("comps");await name.fill("Photo");await tap("comps","new");
  const comp=i=>$(action("comps","show")).nth(i);
  await comp(0).click();await wait(150);assert.deepEqual(await display(),black);
  await key("z");assert.deepEqual(await display(),original);
  console.log("PASS layer comps capture, apply and revert");

  await show("timeline");const line=xp("timeline");
  await tap("timeline","capture");await show("comps");await comp(0).click();await wait(190);
  await show("timeline");await tap("timeline","capture");
  await line.locator("input").fill("0.37");await line.locator("input").blur();await wait(100);
  assert.equal(await $(action("timeline","frame")).count(),2);
  await tap("timeline","frame");assert.deepEqual(await sample(".ps-xp-preview"),original);
  assert.deepEqual(await display(),black);
  await tap("timeline","play");await wait(185);
  assert.deepEqual(await sample(".ps-xp-preview"),black);
  await tap("timeline","play");assert.equal(await $(".ps-xp-preview").count(),0);
  const pngFile=await file(()=>tap("timeline","export"));
  const tags=[],delays=[];
  for(let off=8;off+12<=pngFile.length;){
    const tag=pngFile.toString("ascii",off+4,off+8);
    tags.push(tag);
    if(tag==="acTL")assert.equal(pngFile.readUInt32BE(off+8),2);
    if(tag==="fcTL")delays.push(pngFile.readUInt16BE(off+28));
    off+=pngFile.readUInt32BE(off)+12;
  }
  assert.deepEqual(delays,[200,370]);assert.ok(tags.includes("fdAT"));
  const decoded=await ev(async b64=>{
    const buffer=Uint8Array.from(atob(b64),ch=>ch.charCodeAt(0));
    const decoder=new ImageDecoder({data:buffer,type:"image/png"});
    const c=document.createElement("canvas");c.width=300;c.height=180;
    const ctx=c.getContext("2d"),samples=[];
    for(const frameIndex of [0,1]){
      const {image}=await decoder.decode({frameIndex});ctx.drawImage(image,0,0);image.close();
      samples.push(Array.from(ctx.getImageData(75,81,1,1).data));
    }
    decoder.close();return samples;
  },pngFile.toString("base64"));
  assert.deepEqual(decoded,[original,black]);
  assert.deepEqual(await display(),black);
  console.log("PASS frame capture, playback isolation, per-frame delay and actual APNG decoding");

  const project=await saveProject(),metadata=JSON.parse(project).panelData;
  assert.equal(metadata.notes.length,1);assert.equal(metadata.notes[0].text,text);
  assert.ok(Math.abs(metadata.notes[0].x-.3)<.02&&Math.abs(metadata.notes[0].y-.4)<.02);
  assert.equal(metadata.comps.length,2);assert.equal(metadata.timeline[1].ms,370);
  assert.equal(metadata.measurements[0].area,54000);
  await open("clean.png","image/png",Buffer.from(png,"base64"),2);
  await show("notes");assert.equal(await notes.locator("textarea").inputValue(),"");
  await open("extra.pugua-ps.json","application/json",project,3);
  assert.equal(await notes.locator("textarea").inputValue(),text);
  await show("comps");await comp(1).click();await wait(160);
  assert.deepEqual(await display(),original,"Remapped IDs must refer to the imported layers");
  await show("timeline");await tap("timeline","frame");
  assert.deepEqual(await sample(".ps-xp-preview"),original);
  await $(".ps-doc-tab").first().click();await wait(160);
  assert.equal(await $(".ps-xp-preview").count(),0);
  assert.deepEqual(await display(),black,"Applying a comp in the imported doc leaves the first doc intact");
  console.log("PASS project metadata round-trip, layer ID remapping and document isolation");


  await show("timeline");
  await key("Shift+n");await page.keyboard.press("Alt+Backspace");await wait(140);
  await tap("timeline","frame");
  assert.deepEqual(await sample(".ps-xp-preview"),original,"Later layers cannot appear in earlier animation frames");
  await tap("timeline","apply");assert.deepEqual(await display(),original);
  await key("z");assert.deepEqual(await display(),black);
  console.log("PASS existing frames ignore newly added layers and apply without changing recorded layer contents");

  // Sampling uses a detached scratch surface. Never sample during an active
  // brush stroke, or when hidden, and avoid getImageData on the display.
  await show("histogram");await key("1");
  await page.keyboard.press("b");await page.keyboard.press("x");await wait(340);
  await ev(()=>{
    const original=CanvasRenderingContext2D.prototype.getImageData;
    window._panelReads=0;window._displayReads=0;
    CanvasRenderingContext2D.prototype.getImageData=function(...args){
      if(this.canvas.id==="ps-display"&&args[2]===this.canvas.width&&args[3]===this.canvas.height)window._displayReads++;
      if(this.canvas.classList?.contains("ps-xp-sampling"))window._panelReads++;
      return original.apply(this,args);
    };
  });
  const surface2=await $("#ps-display").boundingBox(),y2=surface2.y+surface2.height*.4,x2=surface2.x+surface2.width*.25;
  await page.mouse.move(x2,y2);await page.mouse.down();await page.mouse.move(x2+45,y2+12,{steps:3});
  await wait(340);
  assert.equal(await ev(()=>window._panelReads),0,"No histogram reads during active stroke");
  await page.mouse.up();
  await page.waitForFunction(()=>window._panelReads>0,null,{timeout:2300});
  assert.equal(await ev(()=>window._displayReads),0,"Histogram reads must stay on the scratch surface");
  await click('#ps-menubar [data-menu="window"]');
  await $(".ps-menu-drop").getByText(labels.histogram,{exact:true}).click();await wait(190);
  assert.equal(await hist.isVisible(),false);
  await ev(()=>{window._panelReads=0});await key("z");await wait(320);
  assert.equal(await ev(()=>window._panelReads),0,"No histogram reads after hiding the panel");
  console.log("PASS no histogram readback during a stroke or after hiding the panel");
});
