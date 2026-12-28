import assert from "node:assert/strict";
import {workspace} from "./ps-workspace-page.mjs";

await workspace(async({page,go,click,$,ev})=>{
  await page.addInitScript(()=>localStorage.setItem("conium.ps.modes-tour.v1","1"));
  await go(1550,980);
  const stripes=async w=>{
    const base64=await ev(width=>{
      const c=document.createElement("canvas");c.width=width;c.height=400;
      const ctx=c.getContext("2d");
      for(let x=0;x<width;x++){
        ctx.fillStyle=x%2?"#e0e0e0":"#202020";ctx.fillRect(x,0,1,c.height);
      }
      return c.toDataURL().split(",")[1];
    },w);
    return {name:"stripes.png",mimeType:"image/png",buffer:Buffer.from(base64,"base64")};
  };
  const check=async selector=>{
    const peaks=await $(selector).evaluate(c=>{
      const row=c.getContext("2d").getImageData(0,Math.floor(c.height*.72),c.width,1).data;
      const bins=[];
      for(let i=0;i<c.width;i++)if(row[4*i+3]>80)bins.push(255*i/c.width);
      return bins;
    });
    for(const n of [32,224])assert(peaks.some(x=>Math.abs(x-n)<3),"missing histogram peak at "+n);
    assert(peaks.every(x=>Math.abs(x-32)<3||Math.abs(x-224)<3),"spurious intermediate tones");
  };
  await $("#ps-file-open").setInputFiles(await stripes(800));
  await page.waitForFunction(()=>document.querySelector("#ps-display").width===800);
  await page.keyboard.press("Control+Shift+A");
  await $("#ps-camera-dialog[open]:not([aria-busy])").waitFor();
  await check('[data-photo="hist"]');
  await click('[data-photo="cancel"]');
  await page.reload();await click("#ps-home-studio");
  await $("#ps-studio [data-files]").setInputFiles(await stripes(900));
  await page.waitForFunction(()=>document.querySelector("#ps-studio [data-image]").width===900);
  await check("#ps-studio [data-histogram]");
  console.log("PASS Camera Raw and photo histograms retain both original tones");
});
