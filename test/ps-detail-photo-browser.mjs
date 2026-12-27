// Real photos shipped with the editor. Use fixed crops and degradation
// kernels, and keep the unmodified originals outside the model inputs.
import assert from "node:assert/strict";
import {readFile,writeFile,mkdir} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {workspace} from "./ps-workspace-page.mjs";

const files=["canal","redwall","street","whitewall"];
const photos=await Promise.all(files.map(async name=>({
  name,jpg:(await readFile(new URL("../assets/vendor/ps-examples/"+name+".jpg",import.meta.url))).toString("base64")
})));
await workspace(async({page,go,ev,click,$,wait})=>{
  await page.addInitScript(()=>localStorage.setItem("pugua.ps.autosave.enabled","0"));
  await go(1440,1000);
  const result=await ev(async photos=>{
    const w=392,h=188,pixels=w*h,report=[],samples=[];
    const canvas=(w,h)=>{const c=document.createElement("canvas");c.width=w;c.height=h;return c};
    const tile=canvas(w,h),tc=tile.getContext("2d",{willReadFrequently:true});
    const png=c=>c.toDataURL().split(",")[1];
    const sheet=canvas((w+12)*3+12,48+photos.length*2*(h+34));
    const ink=sheet.getContext("2d");
    ink.fillStyle="#17191e";ink.fillRect(0,0,sheet.width,sheet.height);
    ink.font="600 19px sans-serif";ink.fillStyle="#fafafa";
    ["原图","退化","默认参数恢复"].forEach((name,i)=>ink.fillText(name,12+(w+12)*i,31));
    let seed=0xab1752f3;
    const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return (seed+.5)/4294967296};
    const normal=()=>Math.sqrt(-2*Math.log(random()))*Math.cos(2*Math.PI*random());
    const corrupt=(clean,noise)=>{
      const out=clean.slice();
      for(let y=0;y<h;y++)for(let x=0;x<w;x++)for(let c=0;c<3;c++){
        const i=4*(y*w+x)+c;
        if(noise){out[i]=clean[i]+14*normal();continue}
        // Separable [1,2,1] / 4 blur. Replicate edge pixels.
        let sum=0;
        for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
          const X=Math.max(0,Math.min(w-1,x+dx)),Y=Math.max(0,Math.min(h-1,y+dy));
          sum+=(dx?1:2)*(dy?1:2)*clean[4*(Y*w+X)+c];
        }
        out[i]=sum/16;
      }
      return out;
    };
    const luma=d=>Float32Array.from({length:pixels},(_,p)=>
      .2126*d[4*p]+.7152*d[4*p+1]+.0722*d[4*p+2]);
    const rms=(s,n)=>Math.sqrt(s/n);
    function measure(src,truth,ref){
      const y=luma(src),bias=[0,0,0],tone=[0,0,0],counts=[0,0,0];
      let err=0,yerr=0,chroma=0,edges=0,grad=0,contrast=0,mean=0,halos=0;
      for(let p=0;p<pixels;p++){
        const k=p*4,delta=y[p]-ref[p],band=ref[p]<64?0:ref[p]>191?2:1;
        mean+=y[p];contrast+=y[p]**2;yerr+=delta**2;
        tone[band]+=delta;counts[band]++;
        for(let c=0;c<3;c++){
          const d=src[k+c]-truth[k+c];bias[c]+=d;err+=d*d;
          if(c!==1)chroma+=(d-delta)**2;
        }
        if(p<w||p>=pixels-w||p%w===0||p%w===w-1)continue;
        const dx=ref[p+1]-ref[p-1],dy=ref[p+w]-ref[p-w];
        if(dx*dx+dy*dy<24**2)continue;
        edges++;
        grad+=(y[p+1]-y[p-1]-dx)**2+(y[p+w]-y[p-w]-dy)**2;
        let hi=0,lo=255;
        for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
          const light=ref[p+j*w+i];hi=Math.max(hi,light);lo=Math.min(lo,light);
        }
        if(y[p]>hi+3||y[p]<lo-3)halos++;
      }
      const rmse=rms(err,3*pixels);
      return {rmse,psnr:20*Math.log10(255/rmse),y:rms(yerr,pixels),chroma:rms(chroma,2*pixels),
        mean:mean/pixels,contrast:Math.sqrt(contrast/pixels-(mean/pixels)**2),
        grad:rms(grad,edges),outside:100*halos/edges,edges,bias:bias.map(v=>v/pixels),
        tone:tone.map((v,i)=>counts[i]>=100?v/counts[i]:null)};
    }

    for(const {name,jpg} of photos){
      const img=new Image();img.src="data:image/jpeg;base64,"+jpg;await img.decode();
      tc.drawImage(img,(img.width-w)>>1,(img.height-h)>>1,w,h,0,0,w,h);
      const truth=tc.getImageData(0,0,w,h).data,ref=luma(truth);
      const base=measure(truth,truth,ref);
      for(const kind of ["aiDenoise","aiSharpen"]){
        const def=psDetailFilters.defs[kind],noise=kind==="aiDenoise";
        const params=Object.fromEntries(def.fields.map(f=>[f[0],f[6]]));
        const degraded=corrupt(truth,noise);
        const cpu=psDetailFilters.apply(kind,params,w,h,degraded.slice(),false);
        const restored=psDetailFilters.apply(kind,params,w,h,degraded.slice(),true);
        const backend=psDetailFilters.apply.backend;
        let maxDiff=0,maxAlpha=0;
        for(let i=0;i<restored.length;i++){
          maxDiff=Math.max(maxDiff,Math.abs(cpu[i]-restored[i]));
          if(i%4===3)maxAlpha=Math.max(maxAlpha,Math.abs(restored[i]-truth[i]));
        }
        const before=measure(degraded,truth,ref),after=measure(restored,truth,ref);
        const row=48+report.length*(h+34);
        report.push({name,kind,backend,maxDiff,maxAlpha,before,after,mean:base.mean,contrast:base.contrast});
        ink.fillStyle="#cdd4de";ink.font="15px sans-serif";
        ink.fillText(name+".jpg    "+def.name+"    "+(noise?"RGB Gaussian σ=14":"3×3 binomial blur")+
          "    PSNR  "+before.psnr.toFixed(2)+" → "+after.psnr.toFixed(2)+" dB",12,row+16);
        [truth,degraded,restored].forEach((v,col)=>ink.putImageData(new ImageData(v,w,h),12+col*(w+12),row+23));
        if(name==="street"){
          tc.putImageData(new ImageData(degraded,w,h),0,0);
          const input=png(tile);tc.putImageData(new ImageData(restored,w,h),0,0);
          samples.push({title:def.name,kind,png:input,expected:png(tile)});
        }
      }
    }
    return {report,sheet:png(sheet),samples};
  },photos);
  const dir=join(tmpdir(),"ps-v415-audit-1227");
  await mkdir(dir,{recursive:true});
  await writeFile(join(dir,"detail-photo.png"),Buffer.from(result.sheet,"base64"));
  await writeFile(join(dir,"detail-photo.json"),JSON.stringify(result.report,null,2));
  for(const r of result.report){
    const b=r.before,a=r.after,f=n=>n==null?"n/a":n.toFixed(2),pair=k=>f(b[k])+"→"+f(a[k]);
    console.log(r.name,r.kind,r.backend,"maxDiff",r.maxDiff,"RMSE",pair("rmse"),"PSNR",pair("psnr"),
      "grad",pair("grad"),"outside%",pair("outside"),"chroma",pair("chroma"),
      "contrast",f(r.contrast),pair("contrast"),"RGB bias",a.bias.map(f).join("/"),"tone",a.tone.map(f).join("/"));
  }
  for(const r of result.report){
    assert.equal(r.maxAlpha,0);
    assert.ok(r.maxDiff<=1,"software and accelerated outputs disagree");
    if(process.env.PS_NO_WEBGL==="1")assert.equal(r.backend,"cpu");
    if(process.env.PS_REQUIRE_GPU==="1")assert.equal(r.backend,"webgl2");
    assert.ok(r.after.psnr>r.before.psnr,r.name+" "+r.kind+" did not improve PSNR");
    assert.ok(r.after.edges>100,"fixture has insufficient detail");
    assert.ok(Math.abs(r.after.mean-r.mean)<1.5,"brightness drift");
    assert.ok(r.after.bias.every(b=>Math.abs(b)<2),"color cast");
    if(r.kind==="aiSharpen"){
      assert.ok(r.after.grad<r.before.grad,"edges less faithful after sharpening");
      assert.ok(r.after.contrast>r.before.contrast,"sharpening lost contrast");
      assert.ok(r.after.outside<1,"too many new outliers at edges");
    }else{
      assert.ok(r.after.chroma<r.before.chroma,"no chroma reduction");
      assert.ok(r.after.contrast>.93*r.contrast,"lost too much contrast");
      if(r.after.grad>1.05*r.before.grad)console.warn("Check fine textures on",r.name);
    }
  }
  // Import the real degraded street crop into the editor. Compare the
  // default preview and committed image with the measured output, then undo.
  for(const sample of result.samples){
    const filename=sample.kind+".png";
    await $("#ps-file-open").setInputFiles({name:filename,mimeType:"image/png",buffer:Buffer.from(sample.png,"base64")});
    await page.waitForFunction(name=>document.getElementById("ps-doc-name")?.innerText.includes(name),filename);
    await wait(155);
    const diff=expected=>$("#ps-display").evaluate(async(c,data)=>{
      const i=new Image();i.src="data:image/png;base64,"+data;await i.decode();
      if(c.width!==i.width||c.height!==i.height)throw Error("unexpected dimensions");
      const temp=document.createElement("canvas");temp.width=i.width;temp.height=i.height;
      temp.getContext("2d").drawImage(i,0,0);
      const read=el=>el.getContext("2d").getImageData(0,0,el.width,el.height).data;
      const a=read(c),b=read(temp);
      let m=0;
      for(let i=0;i<a.length;i++)m=Math.max(m,Math.abs(a[i]-b[i]));
      return m;
    },expected);
    assert.equal(await diff(sample.png),0);
    await click('[data-menu="filter"]');
    await $(".ps-menu-drop").getByText(sample.title+"…",{exact:true}).click();
    await $("#ps-filter[open]").waitFor();await wait(180);
    assert.ok(await diff(sample.expected)<=1,sample.title+" preview");
    await click("#ps-filter-ok");await wait(150);
    assert.ok(await diff(sample.expected)<=1,sample.title+" commit");
    await page.keyboard.press("Control+z");await wait(170);
    assert.equal(await diff(sample.png),0,sample.title+" undo");
  }
  console.log("PASS bundled photo crops, preview, commit and undo. Comparison sheet in",dir);
});
