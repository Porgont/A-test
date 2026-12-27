import assert from "node:assert/strict";
import {workspace} from "./ps-workspace-page.mjs";
await workspace(async({go,page,$,click,ev,wait})=>{
  await go(1376,1024);
  const data=await ev(()=>{
    const w=1093,h=200,n=w*h,src=new Uint8ClampedArray(n*4),truth=new Uint8ClampedArray(n);
    const report=[];
    let seed=870512;
    const rn=()=>{seed=Math.imul(seed,1664525)+1013904223|0;return (seed>>>0)/4294967296};
    const signal=(x,y)=>125+45*Math.sin(x*.88+y*.09)+32*Math.sin(y*.72)+(x%67>21?28:-21);
    for(const kind of ["aiDenoise","aiSharpen"]){
      const opt=Object.fromEntries(psDetailFilters.defs[kind].fields.map(f=>[f[0],f[6]]));
      const noise=kind==="aiDenoise";
      for(let i=0;i<n;i++){
        const x=i%w,y=(i/w)|0,k=i*4;
        const v=truth[i]=noise?105+21*Math.sin(x*.19)+(y<98?-31:41):signal(x,y);
        const d=noise?v+14*(rn()+rn()+rn()-1.5)*2: .25*(signal(x-1,y)+signal(x+1,y)+signal(x,y+1)+signal(x,y-1));
        src[k]=src[k+1]=src[k+2]=d;src[k+3]=i%131===0?88:255;
      }
      const cpu=psDetailFilters.apply(kind,opt,w,h,src,false),gpu=psDetailFilters.apply(kind,opt,w,h,src,true);
      let min=0,err=0,max=0,lost=0;
      for(let i=0;i<n;i++){
        const k=i*4;min+=(src[k]-truth[i])**2;err+=(gpu[k]-truth[i])**2;
        for(let j=0;j<3;j++)max=Math.max(max,Math.abs(cpu[k+j]-gpu[k+j]));
        if(src[k+3]!==gpu[k+3])lost++;
      }
      report.push({kind,path:psDetailFilters.apply.backend,original:Math.sqrt(min/n),after:Math.sqrt(err/n),max,lost});
    }
    const c=document.createElement("canvas");c.width=w;c.height=h;c.getContext("2d").putImageData(new ImageData(src,w,h),0,0);
    return {report,photo:c.toDataURL().split(",")[1]};
  });
  for(const r of data.report){
    console.log(r);assert.ok(r.after<r.original);assert.ok(r.max<=1);assert.equal(r.lost,0);
    if(process.env.PS_NO_WEBGL==="1")assert.equal(r.path,"cpu");
    if(process.env.PS_REQUIRE_GPU==="1")assert.equal(r.path,"webgl2");
  }
  await $("#ps-file-open").setInputFiles({name:"detail.png",mimeType:"image/png",buffer:Buffer.from(data.photo,"base64")});
  await page.waitForFunction(()=>document.querySelector("#ps-display").width===1093);
  const hash=()=>$("#ps-display").evaluate(c=>{
    let v=57;for(const n of c.getContext("2d").getImageData(0,0,c.width,c.height).data)v=Math.imul(v^n,16777619);
    return v;
  });
  await $(".ps-layer-item").first().waitFor();await wait(160);
  // Chrome may move a newly uploaded canvas to a CPU backing after its
  // first read. Prime the readback so partially transparent RGB rounding is stable.
  await hash();
  const initial=await hash();
  for(const name of ["AI 降噪","AI 锐化"]){
    await click('[data-menu="filter"]');
    await $(".ps-menu-drop").getByText(name+"…",{exact:true}).click();
    await $("#ps-filter[open]").waitFor();await wait(160);
    const changed=await hash();assert.notEqual(changed,initial);
    await click("#ps-filter-ok");await wait(150);assert.equal(await hash(),changed);
    await page.keyboard.press("Control+z");await wait(160);assert.equal(await hash(),initial);
  }
  console.log("PASS detail network quality, GPU agreement, alpha, preview, apply and history");
});
