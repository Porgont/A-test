// Synthetic coordinate images make a one-pixel shift visible at either edge.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {workspace} from "./ps-workspace-page.mjs";

await workspace(async({page,$,click,go,ev,drag})=>{
  const action=key=>click('#ps-studio [data-action="'+key+'"]:visible');
  const picture=$("#ps-studio .st-picture"),ratio=$("#ps-studio [data-crop-ratio]");
  const open=async(w,h)=>{
    const name=w+"x"+h+".png";
    const data=await ev(([w,h])=>{
      const canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;
      const ctx=canvas.getContext("2d"),im=ctx.createImageData(w,h);
      for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++){
        im.data[i++]=x%256;im.data[i++]=y%256;im.data[i++]=x>>8;im.data[i++]=255;
      }
      ctx.putImageData(im,0,0);return canvas.toDataURL().split(",")[1];
    },[w,h]);
    await $("#ps-studio [data-files]").setInputFiles({name,mimeType:"image/png",buffer:Buffer.from(data,"base64")});
    await page.waitForFunction(name=>document.querySelector("#ps-studio [data-file-name]").textContent===name,name);
    await picture.waitFor({state:"visible"});
  };
  const corners=async(saved=false)=>{
    let encoded=null;
    if(saved){
      await action("export");
      const pending=page.waitForEvent("download");
      await action("applySheet");
      encoded=(await readFile(await (await pending).path())).toString("base64");
    }
    return ev(async input=>{
      let c=document.querySelector("#ps-studio [data-image]");
      if(input){
        const img=new Image();img.src="data:image/png;base64,"+input;await img.decode();
        c=document.createElement("canvas");c.width=img.width;c.height=img.height;c.getContext("2d").drawImage(img,0,0);
      }
      const {width:w,height:h}=c,ctx=c.getContext("2d"),at=(x,y)=>[...ctx.getImageData(x,y,1,1).data];
      return [w,h,at(0,0),at(w-1,0),at(w-1,h-1),at(0,h-1)];
    },encoded);
  };
  const frame=(x,y,w,h)=>{
    const at=(x,y)=>[x%256,y%256,x>>8,255];
    return [w,h,at(x,y),at(x+w-1,y),at(x+w-1,y+h-1),at(x,y+h-1)];
  };
  const squareCrop=async()=>{await action("crop");await ratio.selectOption("1");await action("crop")};
  const check=async(expected,preview=true)=>{
    assert.equal(await $("#ps-studio [data-meta]").textContent(),expected[0]+" × "+expected[1]);
    if(preview)assert.deepEqual(await corners(),expected);
    assert.deepEqual(await corners(true),expected);
  };

  await go();await click("#ps-home-studio");
  await open(321,148);await squareCrop();
  const square=frame(87,0,148,148);
  await check(square);
  await action("undo");assert.deepEqual(await corners(),frame(0,0,321,148));
  await action("redo");assert.deepEqual(await corners(),square);
  await action("crop");await ratio.selectOption("0");await action("abortCrop");
  assert.deepEqual(await corners(),square);
  await click('#ps-studio [data-section="frame"] .st-group-name');
  let [w,h,a,b,c,d]=square;
  await action("mirror");assert.deepEqual(await corners(),[w,h,b,a,d,c]);
  await action("mirror");assert.deepEqual(await corners(),square);
  for(let i=0;i<4;i++){
    await action("rotate");[a,b,c,d]=[d,a,b,c];
    assert.deepEqual(await corners(),[w,h,a,b,c,d]);
  }
  await check(square);
  console.log("PASS odd margins, cancel, undo/redo, two mirrors and four quarter turns");

  await action("rotate");await click('#ps-studio [data-ratio="2"]');
  const rect=await $("#ps-studio [data-crop-box]").boundingBox();
  const cx=rect.x+rect.width/2,cy=rect.y+rect.height/2;
  await drag(cx,cy,cx,rect.y+rect.height);await action("crop");
  const [,,tl,tr,br,bl]=frame(99,0,222,148);
  await check([148,222,bl,tl,tr,br]);
  await click('#ps-studio [data-section="presence"] .st-group-name');
  await $("#st-val-vignette").fill("-70");await $("#st-val-vignette").blur();
  await page.waitForFunction(()=>document.querySelector("#ps-studio [data-image]").getContext("2d").getImageData(0,0,1,1).data[1]<147);
  const shaded=await corners();
  assert.deepEqual(shaded.slice(0,2),[148,222]);assert.equal(shaded[2][3],255);
  assert.deepEqual(await corners(true),shaded);
  console.log("PASS rotated portrait aspect, dragging to the edge and post-crop vignette");

  // A 2048 × 66 preview cannot supply the exact aspect of the original.
  await open(4096,131);await squareCrop();await check(frame(1983,0,131,131),false);
  const [pw,ph,pa,pb,pc,pd]=await corners();
  assert.deepEqual([pw,ph],[66,66]);
  await action("mirror");assert.deepEqual(await corners(),[pw,ph,pb,pa,pd,pc]);
  await action("rotate");assert.deepEqual(await corners(),[ph,pw,pc,pb,pa,pd]);
  await open(2048,9);await squareCrop();await check(frame(1020,0,9,9));
  console.log("PASS original-size square on a downscaled preview and a crop below 0.5%");

  await open(32,32);await action("crop");
  const box=await picture.boundingBox(),nw=await $('#ps-studio [data-edge="nw"]').boundingBox();
  await drag(nw.x+nw.width/2,nw.y+nw.height/2,box.x+box.width+5,box.y+box.height+5);
  await action("crop");await check(frame(31,31,1,1));
  await action("mirror");await action("rotate");await check(frame(31,31,1,1));
  console.log("PASS bottom-right single pixel in preview and PNG");
});
