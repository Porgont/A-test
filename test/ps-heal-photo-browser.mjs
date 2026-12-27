// Real photograph with known damage. Exercise the same UI, mouse input and
// composite that the user sees. Use the decoded JPEG once, then PNG throughout
// so JPEG recompression cannot be mistaken for changes from the healing brush.
import assert from "node:assert/strict";
import {readFile,writeFile} from "node:fs/promises";
import {workspace} from "./ps-workspace-page.mjs";

// Optional PS_HEAL_CONTACT is a path for a PNG showing the pristine, damaged
// and repaired versions of each site from left to right.
const width=800,height=480,brush=72;
const marks=[
  // Endpoints and diameters are in unscaled crop pixels. Keep brush strokes
  // disjoint so that each observation belongs to exactly one defect.
  {name:"foliage / wall",a:[302,188],b:[379,208],size:4,color:"#f2f2ec"},
  {name:"windows / wall",a:[72,265],b:[176,254],size:4,color:"#929292"},
  {name:"brick",a:[583,306],size:14,color:"#f6f5ef"},
  {name:"plaster",a:[54,146],size:12,color:"#858585"},
  // Real marks can retain some of the underlying texture, and a freehand
  // correction can be several pixels off the centre of the scratch.
  {name:"roof, offset",a:[464,75],b:[561,91],size:5,color:"#eeeade",alpha:.9,dx:0,dy:4},
  {name:"brick, offset",a:[615,172],size:16,color:"#878787",alpha:.85,dx:4,dy:-3}
];
const toPixels=s=>Buffer.from(s,"base64");
const round=x=>+x.toFixed(3);

function score(clean,input,result){
  const areas=marks.map(()=>({bad:0,good:0,before:0,after:0,side:0,large:0}));
  let leak=0,alphaLoss=0;
  for(let y=0,i=0;y<height;y++)for(let x=0;x<width;x++,i+=4){
    const error=v=>(Math.abs(v[i]-clean[i])+Math.abs(v[i+1]-clean[i+1])+Math.abs(v[i+2]-clean[i+2]))/3;
    const before=error(input),after=error(result);
    if(result[i+3]!==255)alphaLoss++;
    let under=false;
    for(let j=0;j<marks.length;j++){
      const {a,b=a,dx:ox=0,dy:oy=0}=marks[j],dx=b[0]-a[0],dy=b[1]-a[1];
      const u=x+.5-a[0]-ox,v=y+.5-a[1]-oy;
      const t=Math.min(1,Math.max(0,(u*dx+v*dy)/(dx*dx+dy*dy||1)));
      const d=Math.hypot(u-t*dx,v-t*dy);
      if(d>brush/2+2)continue;
      under=true;
      const s=areas[j];
      // Compare with the exact clean pixels. Antialiased and partially
      // transparent damage must count too. Include the perimeter in the
      // net error even if browser input coordinates round by one pixel.
      if(before>0){
        s.bad++;s.before+=before;s.after+=after;
      }else{
        s.good++;s.side+=after;
        if(after>20)s.large++;
      }
      break;
    }
    if(!under&&(before||after))leak++;
  }
  const total=areas.reduce((sum,s)=>{
    for(const k in s)sum[k]=(sum[k]||0)+s[k];
    return sum;
  },{});
  const rows=[...areas,total].map((s,i)=>({
    site:marks[i]?.name??"all",damaged:s.bad,clean:s.good,
    before:round(s.before/s.bad),after:round(s.after/s.bad),
    recovered:round(1-s.after/s.before),cleanMAE:round(s.side/s.good),
    altered:round(s.large/s.good),netError:round((s.after+s.side)/s.before)
  }));
  return {rows,leak,alphaLoss};
}

await workspace(async({page,$,go,ev,click,wait})=>{
  await page.addInitScript(()=>localStorage.setItem("pugua.ps.autosave.enabled","0"));
  const photo=await readFile(new URL("../assets/vendor/ps-examples/street.jpg",import.meta.url));
  await go(1600,1024);
  const fixture=await ev(async({jpeg,width:w,height:h,marks})=>{
    const img=new Image();img.src="data:image/jpeg;base64,"+jpeg;await img.decode();
    const c=document.createElement("canvas");c.width=w;c.height=h;
    const g=c.getContext("2d");
    g.drawImage(img,400,360,w,h,0,0,w,h);
    const encode=()=>{
      const data=g.getImageData(0,0,w,h).data,parts=[];
      for(let i=0;i<data.length;i+=16384)parts.push(String.fromCharCode(...data.subarray(i,i+16384)));
      return btoa(parts.join(""));
    };
    const clean=encode();
    for(const {a,b,size,color,alpha=1} of marks){
      g.globalAlpha=alpha;
      g.strokeStyle=g.fillStyle=color;g.lineCap="round";g.lineWidth=size;
      g.beginPath();
      if(b){g.moveTo(...a);g.lineTo(...b);g.stroke()}
      else {g.arc(...a,size/2,0,2*Math.PI);g.fill()}
    }
    return {clean,input:encode(),png:c.toDataURL().split(",")[1]};
  },{jpeg:photo.toString("base64"),width,height,marks});
  const clean=toPixels(fixture.clean),input=toPixels(fixture.input);
  const canvas=$("#ps-display");
  const snapshot=async()=>toPixels(await canvas.evaluate(c=>{
    const data=c.getContext("2d").getImageData(0,0,c.width,c.height).data,parts=[];
    for(let i=0;i<data.length;i+=16384)parts.push(String.fromCharCode(...data.subarray(i,i+16384)));
    return btoa(parts.join(""));
  }));
  const scores=[];
  let reference;
  for(const top of [false,true]){
    if(top)await go(1600,1024);
    await $("#ps-file-open").setInputFiles({name:"street.png",mimeType:"image/png",buffer:toPixels(fixture.png)});
    await page.waitForFunction(w=>document.getElementById("ps-display").width===w,width);
    await $("#ps-layer-list .ps-layer-item").first().waitFor();
    if(top)await click("#ps-layer-add");
    await click('[data-tool="heal"]');
    await $("#ps-heal-size").fill(String(brush));await $("#ps-heal-size").blur();
    assert.equal(await $('[data-opt="healSource"]').inputValue(),"auto");
    assert.ok((await snapshot()).equals(input),"opened photograph changed");
    const box=await canvas.boundingBox();
    const move=([x,y])=>page.mouse.move(box.x+x*box.width/width,box.y+y*box.height/height,{steps:10});
    for(const {a,b,dx=0,dy=0} of marks){
      const offset=([x,y])=>[x+dx,y+dy];
      await move(offset(a));await page.mouse.down();
      if(b)await move(offset(b));
      await page.mouse.up();await wait(120);
    }
    const result=await snapshot(),metrics=score(clean,input,result);
    scores.push(metrics);
    console.log(top?"transparent":"direct","outside changes",metrics.leak);
    console.table(metrics.rows);
    if(top){
      // Ignore sub-level rounding from compositing the translucent edge.
      // Measure across the footprint alone so a large empty area cannot dilute it.
      let difference=0;
      for(let i=0;i<result.length;i++)difference+=Math.abs(result[i]-reference[i]);
      const all=metrics.rows.at(-1);
      assert.ok(difference/(3*(all.damaged+all.clean))<.25,"direct and merged repairs diverged");
      await click("#ps-layer-list .ps-layer-item.is-active .ps-layer-eye");await wait(100);
      assert.ok((await snapshot()).equals(input),"hiding retouch layer must reveal exact input");
    }else{
      reference=result;
      if(process.env.PS_HEAL_CONTACT){
        const png=await ev(({images,marks,width,height})=>{
          const c=document.createElement("canvas");c.width=660;c.height=marks.length*110;
          const g=c.getContext("2d");
          for(const [column,encoded] of images.entries()){
            const p=Uint8ClampedArray.from(atob(encoded),ch=>ch.charCodeAt(0));
            const frame=new ImageData(p,width,height);
            for(const [row,{a,b=a}] of marks.entries()){
              const x=Math.max(0,Math.round((a[0]+b[0])/2)-110),y=Math.round((a[1]+b[1])/2)-55;
              g.putImageData(frame,column*220-x,row*110-y,x,y,220,110);
            }
          }
          return c.toDataURL().split(",")[1];
        },{images:[fixture.clean,fixture.input,result.toString("base64")],marks,width,height});
        await writeFile(process.env.PS_HEAL_CONTACT,toPixels(png));
      }
    }
  }
  // A whole-footprint check prevents a repair that overwrites good detail
  // from passing merely because it removed the blemish. Include the subtle
  // grey mark on foliage, where a little texture survives under the stain.
  for(const {rows,leak,alphaLoss} of scores){
    assert.equal(leak,0,"changed pixels outside the brush");
    assert.equal(alphaLoss,0,"opaque photograph became translucent");
    const all=rows.at(-1);
    assert.ok(all.damaged>1800&&all.clean>40000,"photograph or test geometry changed");
    assert.ok(all.recovered>=.5,"expected at least half of the original damage removed");
    assert.ok(all.netError<.9,"repair should reduce total error including collateral damage");
    assert.ok(all.cleanMAE<=2&&all.altered<=.03,"damaged healthy texture inside the brush");
    for(const s of rows.slice(0,-1)){
      assert.ok(s.cleanMAE<=4&&s.altered<=.06,s.site+" damage spread into surrounding texture");
      assert.ok(s.netError<1&&s.recovered>.25,s.site+" ineffective repair");
    }
  }
  console.log("PASS street photograph healing on both image and transparent retouch layers");
});
