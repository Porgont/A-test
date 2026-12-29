import assert from "node:assert/strict";
import {workspace} from "./ps-workspace-page.mjs";

await workspace(async({go,page,$,click,ev,wait,drag})=>{
  await page.addInitScript(()=>{
    localStorage.setItem("conium.ps.modes-tour.v1","1");
    localStorage.setItem("pugua.ps.autosave.enabled","0");
  });
  await go(1720,1000);
  const png=await ev(()=>{
    const c=document.createElement("canvas");c.width=800;c.height=600;
    const g=c.getContext("2d");
    ["#f00","#0f0","#00f","#ff0"].forEach((color,i)=>{
      g.fillStyle=color;g.fillRect(i%2*400,(i>>1)*300,400,300);
    });
    return c.toDataURL().split(",")[1];
  });
  const canvas=$("#ps-display"),dims=()=>canvas.evaluate(c=>[c.width,c.height]);
  const preset=p=>$('[data-opt="cropPreset"]').selectOption(p);
  const w=$("#ps-crop-w"),h=$("#ps-crop-h"),angle=$("#ps-angle");
  const key=async k=>{await page.keyboard.press(k);await wait(120)};
  const crop=async()=>{await key("c");await click("#ps-crop-reset")};
  const undo=async()=>{await key("Control+z");assert.deepEqual(await dims(),[800,600])};
  const point=async(x,y)=>{
    const b=await $("#ps-checker").boundingBox();
    return [b.x+x*b.width/800,b.y+y*b.height/600];
  };
  // The two color boundaries locate the original center after the crop.
  const checkPixels=async(x,y)=>{
    const [splitX,splitY,opaque]=await canvas.evaluate(c=>{
      const a=c.getContext("2d").getImageData(0,0,c.width,c.height).data;
      const first=channel=>Math.floor(a.findIndex((v,i)=>i%4===channel&&v>128)/4);
      return [first(1),Math.floor(first(2)/c.width),a.every((v,i)=>i%4!==3||v===255)];
    });
    assert.ok(opaque,"crop added unwanted transparency");
    assert.ok(Math.abs(splitX-x)<=1&&Math.abs(splitY-y)<=1,"crop shifted the image");
  };
  await $("#ps-file-open").setInputFiles({name:"quadrants.png",mimeType:"image/png",buffer:Buffer.from(png,"base64")});
  await page.waitForFunction(()=>document.querySelector("#ps-display").width===800&&document.querySelector("#ps-doc-name").textContent==="quadrants.png");
  await key("Control+1");await crop();
  await w.fill("1");await h.fill("1");await h.press("Enter");
  assert.deepEqual(await dims(),[600,600]);await checkPixels(300,300);await undo();
  await crop();await preset("16:9");await click("#ps-crop-swap");await click("#ps-crop-apply");
  const [sw,sh]=await dims();assert.ok(Math.abs(sw-338)<=1);assert.equal(sh,600);
  await checkPixels(sw/2,300);await undo();
  console.log("PASS manual square, ratio swap, opaque centered pixels and undo");

  await crop();await preset("dimensions");await w.fill("400");await h.fill("300");await h.press("Tab");
  await drag(...await point(600,450),...await point(500,375));
  const resized=[Number(await w.inputValue()),Number(await h.inputValue())];
  assert.ok(Math.abs(resized[0]-300)<=1&&Math.abs(resized[1]-225)<=1,"drag should update the dimension fields");
  await key("Enter");assert.deepEqual(await dims(),resized);await checkPixels(200,150);await undo();
  console.log("PASS Enter keeps the resized crop instead of restoring typed dimensions");

  await crop();await preset("1:1");
  await drag(...await point(400,300),...await point(550,300));
  await click("#ps-crop-apply");assert.deepEqual(await dims(),[600,600]);
  await checkPixels(200,300);await undo();
  await key("c");
  assert.equal(await $('[data-opt="cropPreset"]').inputValue(),"1:1");
  await drag(...await point(700,600),...await point(700,500));
  await click("#ps-crop-apply");
  const [cw,ch]=await dims();assert.ok(cw===ch&&Math.abs(ch-500)<=1);
  await checkPixels(300,300);await undo();
  await crop();await preset("1:1");
  await drag(...await point(700,300),...await point(600,300));
  await click("#ps-crop-apply");await checkPixels(300,250);await undo();
  console.log("PASS clipped move, preset reentry, vertical corner drag and centered side drag");

  await crop();await preset("1:1");
  const checkShade=async()=>{
    const p=await point(100,150);
    const [outside,inside]=await $("#ps-crop-screen").evaluate((c,[x,y])=>{
      const b=c.getBoundingClientRect(),ctx=c.getContext("2d");
      return [-16,16].map(dx=>ctx.getImageData((x+dx-b.left)*c.width/b.width,(y-b.top)*c.height/b.height,1,1).data[3]);
    },p);
    assert.ok(outside>0&&inside===0,"crop shade must follow the left edge of the square");
  };
  await checkShade();
  const [x,y]=await point(400,300);
  await page.keyboard.down("Space");await drag(x,y,x+80,y);await page.keyboard.up("Space");
  assert.ok((await point(400,300))[0]-x>40,"Space drag should pan the image");await checkShade();

  // Sample the composed screen so a rotation applied only to a hidden canvas fails.
  const visibleColor=async()=>{
    const [x,y]=await point(250,150);
    const shot=await page.screenshot({clip:{x:Math.round(x),y:Math.round(y),width:3,height:3}});
    return ev(async png=>{
      const image=new Image();image.src="data:image/png;base64,"+png;await image.decode();
      const g=document.createElement("canvas").getContext("2d");g.drawImage(image,0,0);
      const [r,,b]=g.getImageData(1,1,1,1).data;return b-r;
    },shot.toString("base64"));
  };
  assert.ok(await visibleColor()<-150);await angle.fill("90");assert.ok(await visibleColor()>150);
  await angle.press("Escape");assert.ok(await angle.isHidden());assert.deepEqual(await dims(),[800,600]);
  assert.ok(await visibleColor()<-150,"Escape should restore the unrotated view");
  await crop();await preset("1:1");await angle.fill("90");await angle.press("Enter");
  assert.deepEqual(await dims(),[600,600]);
  assert.deepEqual(await canvas.evaluate(c=>Array.from(c.getContext("2d").getImageData(150,150,1,1).data)),[0,0,255,255]);
  console.log("PASS crop overlay pan, visible straighten preview, Escape and angle Enter");
  await undo();await crop();
  page.once("dialog",d=>d.accept("320x200 @123"));
  await preset("__new");assert.equal(await $("#ps-crop-ppi").inputValue(),"123");
  await click("#ps-crop-cancel");await key("c");
  assert.equal(await w.inputValue(),"320");assert.equal(await h.inputValue(),"200");
  await click("#ps-crop-apply");assert.deepEqual(await dims(),[320,200]);
  await key("Control+Alt+i");assert.equal(await $("#ps-size-ppi").inputValue(),"123");
  await key("Escape");await undo();await crop();
  await preset("dimensions");await w.fill("810");await h.fill("600");await h.press("Enter");
  assert.deepEqual(await dims(),[810,600]);
  assert.deepEqual(await canvas.evaluate(c=>[0,4,5,804,805,809].map(x=>c.getContext("2d").getImageData(x,123,1,1).data[3])),[0,0,255,255,0,0]);
  console.log("PASS saved pixel preset, print resolution and explicit canvas extension");
  await undo();await crop();await key("Control+1");
  const nearCenter=async()=>{
    await drag(...await point(800,300),...await point(405,300));
    return parseInt(await $("#ps-crop-size").textContent(),10);
  };
  assert.equal(await nearCenter(),400);
  await click("#ps-crop-reset");await page.keyboard.down("Control");
  try{assert.ok(Math.abs(await nearCenter()-405)<=1)}finally{await page.keyboard.up("Control")}
  console.log("PASS magnetic center guide and temporary snap override");
});
