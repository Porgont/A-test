import assert from "node:assert/strict";
import {workspace} from "./ps-workspace-page.mjs";
await workspace(async({page,$,go,click,wait,ev})=>{
  await go(1536,950);
  const b=await ev(()=>{
    const c=document.createElement("canvas");c.width=5712;c.height=4284;
    const x=c.getContext("2d"),g=x.createLinearGradient(0,0,c.width,c.height);
    g.addColorStop(0,"#264284");g.addColorStop(.5,"#ffc47f");g.addColorStop(1,"#afe0ec");
    x.fillStyle=g;x.fillRect(0,0,c.width,c.height);
    x.font="bold 1120px Arial";x.fillStyle="white";x.fillText("PS",1700,2400);
    return c.toDataURL("image/jpeg",.9).split(",")[1];
  });
  await $("#ps-file-open").setInputFiles({name:"stage.jpeg",mimeType:"image/jpeg",buffer:Buffer.from(b,"base64")});
  await page.waitForFunction(()=>document.querySelector("#ps-display").width===5712);
  await click("#ps-export-btn");await $("#ps-export-as-dialog").waitFor();
  assert.equal(await $("#ps-expas-fmt").inputValue(),"image/jpeg");
  await $("#ps-expas-fmt").selectOption("image/png");await wait(400);
  const measure=async(count)=>{
    const a=await $("#ps-expas-pane-a").boundingBox();
    const from=await $("#ps-expas-cv-a").boundingBox();
    const cx=a.x+a.width*.5,cy=a.y+a.height*.5;
    await page.mouse.move(cx,cy);
    await ev(()=>{
      const el=HTMLCanvasElement.prototype,cx=CanvasRenderingContext2D.prototype;
      const toBlob=el.toBlob,draw=cx.drawImage,reads=cx.getImageData;
      const stats=window.panStats={encode:0,copy:0,read:0};
      el.toBlob=function(...args){stats.encode++;return toBlob.apply(this,args)};
      cx.drawImage=function(...args){stats.copy++;return draw.apply(this,args)};
      cx.getImageData=function(...args){stats.read++;return reads.apply(this,args)};
      window.endPan=()=>{el.toBlob=toBlob;cx.drawImage=draw;cx.getImageData=reads;return stats};
    });
    const start=Date.now();await page.mouse.down();
    await page.mouse.move(cx+92,cy+47,{steps:count});await page.mouse.up();
    const elapsed=Date.now()-start;await wait(100);
    const stats=await ev(()=>window.endPan()),to=await $("#ps-expas-cv-a").boundingBox();
    assert.ok(Math.abs(to.x-from.x-92)<1.1&&Math.abs(to.y-from.y-47)<1.1,JSON.stringify({from,to}));
    console.log("export pan",count,"moves",elapsed,"ms",stats,"proof",await $("#ps-expas-cv-a").evaluate(c=>[c.width,c.height]));
    assert.deepEqual(stats,{encode:0,copy:0,read:0});
  };
  await measure(60);
  const before=await $("#ps-expas-cv-a").boundingBox();
  await click("#ps-expas-zin");await wait(300);
  const after=await $("#ps-expas-cv-a").boundingBox();
  assert.ok(Math.abs(after.width/before.width-1.25)<.01);
  await click("#ps-expas-2up");await wait(300);await measure(24);
  const a=await $("#ps-expas-cv-a").boundingBox(),b2=await $("#ps-expas-cv-b").boundingBox();
  assert.ok(Math.abs(a.y-b2.y)<1);
  await $("#ps-expas-zoom").selectOption("fit");await wait(160);
  const p=await $("#ps-expas-pane-a").boundingBox(),x=p.x+p.width/2,y=p.y+p.height/2;
  const cdp=await page.context().newCDPSession(page);
  const touch=(type,k)=>cdp.send("Input.dispatchTouchEvent",{type,touchPoints:!k?[]:[{x:x-k,y,id:1},{x:x+k,y,id:2}]});
  const start=await $("#ps-expas-cv-a").boundingBox();
  await touch("touchStart",35);await touch("touchMove",60);await touch("touchMove",70);await touch("touchEnd");await wait(260);
  assert.ok((await $("#ps-expas-cv-a").boundingBox()).width>1.8*start.width);
  await cdp.detach();
  for(const [side,v,other,expected,pct] of [["ih","2142","iw","2856","50"],["iw","1428","ih","1071","25"]]){
    const input=$("#ps-expas-"+side);await input.fill(v);await input.blur();
    assert.equal(await $("#ps-expas-"+other).inputValue(),expected);
    assert.equal(await $("#ps-expas-pct").inputValue(),pct);
    assert.equal(await $("#ps-expas-pct-val").textContent(),pct+"%");
  }
  console.log("PASS synchronized export image dimensions and slider");
  await $("#ps-export-as-dialog [data-close-expas]").first().click();
  await wait(100);
  assert.equal(await $("#ps-expas-cv-a").evaluate(c=>c.width),1);
  console.log("PASS large image DOM-composited pan, fit-relative zoom, pinch, linked comparison and release");
});
