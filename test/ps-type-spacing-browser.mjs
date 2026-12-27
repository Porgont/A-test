import {workspace} from "./ps-workspace-page.mjs";
import assert from "node:assert/strict";
await workspace(async({page,$,go,mk,ev,click,wait})=>{
  await go();await mk(1800,1024);
  await click(".ps-tool[data-tool=text]");
  const display=await $("#ps-display").boundingBox();
  await page.mouse.click(display.x+display.width*.48,display.y+display.height*.4);
  const input=$(".ps-text-editor textarea");
  await input.waitFor();await input.focus();
  await page.keyboard.insertText("孝陵");
  await input.press("Control+a");assert.equal(await input.inputValue(),"孝陵");
  await $("#ps-tf-size").fill("128");await page.keyboard.press("Enter");
  const measure=async(vertical=false)=>ev(vertical=>{
    const c=document.querySelector("#ps-display"),p=c.getContext("2d").getImageData(0,0,c.width,c.height).data;
    const use=new Set();
    for(let i=0;i<p.length;i+=4)if(p[i+3]>100&&p[i]<100&&p[i+1]<100)use.add(vertical?Math.floor(i/4/c.width):i/4%c.width);
    const ns=[...use].sort((a,b)=>a-b);let at=1;
    for(let i=1;i<ns.length;i++)if(ns[i]-ns[i-1]>ns[at]-ns[at-1])at=i;
    return [ns[0],ns[at-1],ns[at],ns.at(-1)];
  },vertical);
  const set=async(k,v)=>{
    if(!await $("#ps-tp-"+k).isVisible())await click("[data-tf-pop=char]");
    const sel=$(".ps-text-pop select[data-spacing="+k+"]");
    await sel.selectOption(String(v));await wait(70);
    const val=await $("#ps-tp-"+k).inputValue();await page.keyboard.press("Escape");
    return val;
  };
  const near=(x,y)=>assert.ok(Math.abs(x-y)<2,x+" expected "+y);
  for(const [align,dx] of [["center",-100],["right",-200],["left",0]]){
    await click("[data-tf-align="+align+"]");
    await set("tracking",50);const a=await measure();
    await set("tracking",250);const b=await measure();
    console.log(align,a,b);
    near(b[0]-a[0],dx);near(b[1]-a[1],dx);
    near(b[2]-a[2],dx+200);near(b[3]-a[3],dx+200);
  }
  assert.equal(await set("tracking",4000),"4000");
  assert.equal(await set("tracking","auto"),"0");
  assert.equal(await set("leading",200),"200");
  assert.equal(await set("leading","auto"),"125");
  await page.keyboard.press("Control+Enter");
  await $("#ps-properties select[data-spacing=tracking]").selectOption("200");
  assert.equal(await $("[data-char=tracking]").inputValue(),"200");
  await $("#ps-properties select[data-spacing=tracking]").selectOption("auto");
  assert.equal(await $("[data-char=tracking]").inputValue(),"0");
  await $("#ps-properties select[data-spacing=leading]").selectOption("150");
  assert.equal(await $("[data-char=leading]").inputValue(),"150");
  await $("#ps-properties select[data-spacing=leading]").selectOption("auto");
  assert.equal(await $("[data-char=leading]").inputValue(),"125");
  console.log("PASS two-glyph tracking only between glyphs, all three alignment anchors, 4000 px and Auto in both panels");
});
