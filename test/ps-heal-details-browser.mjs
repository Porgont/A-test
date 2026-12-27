// Exercise the visible editor, including the draft overlay and the composited
// result. No direct calls into the healing algorithm or layer model.
import assert from "node:assert/strict";
import {workspace} from "./ps-workspace-page.mjs";

await workspace(async({page,$,go,ev,click,wait})=>{
  await page.addInitScript(()=>localStorage.setItem("pugua.ps.autosave.enabled","0"));
  const width=2304,height=864;
  await go(1600,1024);
  const png=await ev(([w,h])=>{
    const c=document.createElement("canvas");c.width=w;c.height=h;
    const g=c.getContext("2d");
    g.fillStyle="rgb(206,216,226)";g.fillRect(0,0,w,h);
    // Slight texture forces the feather to blend a real colour change. A
    // completely uniform background would skip those pixels and hide halos.
    for(let y=50;y<120;y++){
      const v=210+(y%3)*4;
      g.fillStyle="rgb("+v+","+v+","+v+")";g.fillRect(0,y,w,1);
    }
    g.fillStyle="#191919";
    g.fillRect(110,169,2070,3);g.fillRect(110,89,2070,3);
    g.fillRect(372,305,24,24);g.fillRect(1093,355,118,88);
    g.fillRect(230,618,1840,130);
    return c.toDataURL().split(",")[1];
  },[width,height]);
  const canvas=$("#ps-display"),source=$('[data-opt="healSource"]');
  const key=async k=>{await page.keyboard.press(k);await wait(100)};
  const size=async n=>{await $("#ps-heal-size").fill(String(n));await $("#ps-heal-size").blur()};
  const mode=async k=>{await source.selectOption(k);await source.blur()};
  async function start(x,y,end){
    const b=await canvas.boundingBox(),cx=u=>b.x+u*b.width/width,cy=b.y+y*b.height/height;
    await page.mouse.move(cx(x),cy);await page.mouse.down();
    if(end!==undefined)await page.mouse.move(cx(end),cy,{steps:14});
  }
  const release=async()=>{await page.mouse.up();await wait(100)};
  const stroke=async(...a)=>{await start(...a);await release()};
  const snapshot=()=>canvas.evaluate(c=>{
    const d=c.getContext("2d").getImageData(0,0,c.width,c.height).data;
    let hash=123;for(let i=0;i<d.length;i++)hash=Math.imul(hash^d[i],16777619);
    return {hash,steps:document.querySelectorAll(".ps-hist-item").length};
  });
  const blue=()=>$("#ps-overlay").evaluate(c=>{
    const d=c.getContext("2d").getImageData(0,0,c.width,c.height).data;
    let n=0;for(let i=0;i<d.length;i+=4)if(d[i+3]>45&&d[i+2]>d[i]+35)n++;
    return n;
  });
  const red=(x,y,w=1,h=1)=>canvas.evaluate((c,rect)=>{
    const d=c.getContext("2d").getImageData(...rect).data,values=[];
    for(let i=0;i<d.length;i+=4)values.push(d[i]);
    return values;
  },[x,y,w,h]);
  const expectRange=(row,lo,hi,label)=>{
    const i=row.findIndex(v=>v<lo||v>hi);
    assert.equal(i,-1,label+" at "+i+" value="+row[i]);
  };
  let reference;
  for(const topLayer of [false,true]){
    if(topLayer)await go(1600,1024);
    await $("#ps-file-open").setInputFiles({name:"scratches.png",mimeType:"image/png",buffer:Buffer.from(png,"base64")});
    await page.waitForFunction(w=>document.getElementById("ps-display").width===w,width);
    await $("#ps-layer-list .ps-layer-item").first().waitFor();
    if(topLayer)await click("#ps-layer-add");
    await click('[data-tool="heal"]');await size(40);
    const initial=await snapshot();
    expectRange(await red(110,170,2070),25,25,"input scratch");
    await start(92,170,2201);await wait(80);
    assert.ok(await blue()>5000,"drag must preview its footprint");
    assert.deepEqual(await snapshot(),initial,"draft wrote pixels or history");
    await key("Escape");await release();
    assert.equal(await blue(),0);assert.deepEqual(await snapshot(),initial,"cancelled repair");
    await page.keyboard.down("Alt");await stroke(384,317);await page.keyboard.up("Alt");
    assert.deepEqual(await snapshot(),initial,"Alt must not repair the sample point");
    if(topLayer){
      await mode("layer");await stroke(384,317);
      assert.deepEqual(await snapshot(),initial,"current-layer sampling on an empty layer");
      await mode("auto");
    }

    await key("m");
    const b=await canvas.boundingBox(),cx=x=>b.x+x*b.width/width,cy=y=>b.y+y*b.height/height;
    await page.mouse.move(cx(620),cy(86));await page.mouse.down();
    await page.mouse.move(cx(1380),cy(252),{steps:6});await release();
    await key("j");await stroke(92,170,2201);
    expectRange(await red(110,170,490),25,25,"before selection");
    expectRange(await red(640,170,720),204,208,"within selection");
    expectRange(await red(1400,170,780),25,25,"after selection");
    const selected=await snapshot(),applied=await red(110,169,2070,3);
    await stroke(384,317);
    assert.deepEqual(await snapshot(),selected,"stroke entirely outside selection");
    await key("Control+z");assert.equal((await snapshot()).hash,initial.hash);
    await key("Control+y");
    // Pointer positions can round to CSS pixels at low zoom. Find the two
    // actual boundary columns and verify their positions against that scale.
    // Only a partially selected pixel may differ by a compositing round-off.
    const row=applied.slice(0,2070),first=row.findIndex(v=>v>25),last=row.findLastIndex(v=>v>25);
    const pixel=Math.ceil(width/b.width)+1;
    assert.ok(Math.abs(first+110-620)<=pixel&&Math.abs(last+110-1380)<=pixel,"selection moved");
    const restored=await red(110,169,2070,3);
    assert.ok(restored.every((v,i)=>{
      const x=i%2070,partial=(x===first||x===last)&&applied[i]>25&&applied[i]<204;
      return Math.abs(v-applied[i])<=(partial?1:0);
    }),"redo must restore the selected repair");
    await key("Control+z");await key("Control+d");

    await stroke(92,170,2201);
    assert.equal(await blue(),0,"committed preview must disappear");
    expectRange(await red(110,169,2070,3),204,208,"thin scratch across tiles");
    await stroke(384,317);expectRange(await red(384,317),204,208,"spot on tile boundary");
    await stroke(1152,399);
    expectRange(await red(1140,399,21),195,211,"brush narrower than a flat blemish");
    expectRange(await red(1100,399),25,25,"narrow brush must not paint outside its radius");
    await size(170);await stroke(1152,399);
    expectRange(await red(1093,355,118,88),204,208,"covered flat blemish");
    await size(200);await stroke(200,683,2090);
    expectRange(await red(230,683,1840),204,208,"wide stroke across tiles");
    await size(40);await stroke(92,90,2201);
    const rim=await red(1147,64,10,52);
    expectRange(rim,200,226,"dark feather on textured background");
    if(topLayer){
      assert.ok(rim.every((v,i)=>Math.abs(v-reference[i])<=2),"transparent and direct repairs diverged");
      await click("#ps-layer-list .ps-layer-item.is-active .ps-layer-eye");await wait(100);
      assert.equal((await snapshot()).hash,initial.hash,"hidden retouch layer must reveal the original");
    }else reference=rim;
    console.log("PASS healing",topLayer?"transparent layer":"base image","preview, cancellation, selection, wide marks, tile seams and feathering");
  }
});
