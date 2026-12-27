// Broad, multicolour damage has no dominant colour to isolate. Check that
// the inpainted texture keeps its contrast and that no dark gaps remain at
// the tile boundary. Uniform fills fail this test.
import {workspace} from "./ps-workspace-page.mjs";
import assert from "node:assert/strict";
await workspace(async({page,$,go,ev,click,wait})=>{
  await go(1360,840);
  const w=900,h=360,center=180;
  const image=await ev(([w,h])=>{
    const c=document.createElement("canvas");c.width=w;c.height=h;
    const g=c.getContext("2d"),p=g.createImageData(w,h);
    let seed=17412;
    const noise=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/(2**32)};
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const k=(y*w+x)*4,inside=y>150&&y<210&&x>=160&&x<740;
      const v=175+16*Math.sin(.217*x+.334*y)+17*Math.sin(.13*x-.19*y)+36*(noise()-.5);
      for(let z=0;z<3;z++)p.data[k+z]=inside?noise()*104:v-z*14;
      p.data[k+3]=255;
    }
    g.putImageData(p,0,0);
    return c.toDataURL().split(",")[1];
  },[w,h]);
  await $("#ps-file-open").setInputFiles({name:"texture.png",mimeType:"image/png",buffer:Buffer.from(image,"base64")});
  const canvas=$("#ps-display");
  await page.waitForFunction(w=>document.querySelector("#ps-display").width===w,w);
  await click('[data-tool="heal"]');
  await $("#ps-heal-size").fill("108");await $("#ps-heal-size").blur();await wait(120);
  const box=await canvas.boundingBox();
  const point=x=>[box.x+x*box.width/w,box.y+center*box.height/h];
  const stats=async y=>canvas.evaluate((c,y)=>{
    const w=560,h=52,d=c.getContext("2d").getImageData(170,y-26,w,h).data;
    let s=0,q=0,hg=0,vg=0,min=255,max=0;
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){
      const k=(j*w+i)*4,v=d[k];s+=v;q+=v*v;min=Math.min(min,v);max=Math.max(max,v);
      if(i>=1)hg+=Math.abs(v-d[k-4]);
      if(j>=1)vg+=Math.abs(v-d[k-4*w]);
    }
    return {mean:s/(w*h),sd:Math.sqrt(q/(w*h)-(s/(w*h))**2),hg:hg/((w-1)*h),vg:vg/(w*(h-1)),min,max};
  },y);
  const initial=await stats(center),reference=await stats(70);
  assert.ok(initial.max<reference.min);
  await page.mouse.move(...point(135));await page.mouse.down();
  await page.mouse.move(...point(765),{steps:35});await page.mouse.up();await wait(150);
  const result=await stats(center);
  assert.ok(Math.abs(result.mean-reference.mean)<3,"texture changed the local tone");
  assert.ok(result.min>initial.max&&result.max<250,"streaks or unclipped outliers");
  for(const k of ["sd","hg","vg"]){
    const ratio=result[k]/reference[k];
    assert.ok(ratio>.75&&ratio<1.32,k+" texture ratio "+ratio);
  }
  await page.keyboard.press("Control+z");await wait(120);
  assert.deepEqual(await stats(center),initial);
  await page.keyboard.press("Control+y");await wait(120);
  assert.deepEqual(await stats(center),result);
  console.log("PASS textured repair, large stroke, seam coverage, undo and redo");
});