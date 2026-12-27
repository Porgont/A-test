import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {workspace} from "./ps-workspace-page.mjs";
await workspace(async({go,page,$,ev,click,drag,wait})=>{
  await page.addInitScript(()=>localStorage.setItem("pugua.ps.autosave.enabled","0"));
  await go(1540,960);
  const width=480,height=320;
  const photo=await ev(([w,h])=>{
    const c=document.createElement("canvas");c.width=w;c.height=h;
    const ctx=c.getContext("2d"),p=ctx.createImageData(w,h);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const k=4*(y*w+x);
      p.data[k]=x/2;p.data[k+1]=y*.75;p.data[k+2]=((x>>4)+(y>>4))%2?210:50;
      p.data[k+3]=y<h/4?((x>>3)%5)*63:y<3*h/4?128:255;
    }
    ctx.putImageData(p,0,0);return c.toDataURL().split(",")[1];
  },[width,height]);
  const upload=async(name,mimeType,buffer)=>{
    const n=await $(".ps-doc-tab").count();
    await $("#ps-file-open").setInputFiles({name,mimeType,buffer});
    await page.waitForFunction(n=>document.querySelectorAll(".ps-doc-tab").length>n,n);await wait(165);
  };
  await upload("半透明坐标.png","image/png",Buffer.from(photo,"base64"));
  const real="#ps-display",preview=".ps-sp-stack canvas:not(.ps-sp-lines):not([hidden])",stack=".ps-sp-stack";
  const key=async k=>{await page.keyboard.press(k);await wait(120)};
  const button=async id=>{await click('[data-sp="'+id+'"]');await wait(155)};
  const tool=async id=>{await click('[data-sp-tool="'+id+'"]');await wait(60)};
  const menu=async name=>{
    await click('[data-menu="filter"]');
    await $(".ps-menu-drop button").filter({has:page.getByText(name,{exact:true})}).click();await wait(170);
  };
  const at=async(x,y,sel=stack)=>{const b=await $(sel).boundingBox();return [b.x+x*b.width,b.y+y*b.height]};
  const tap=async(x,y)=>{await page.mouse.click(...await at(x,y));await wait(80)};
  const stroke=async(x,y,u,v,s=stack)=>drag(...await at(x,y,s),...await at(u,v,s));
  const param=async(name,val)=>{await $("#ps-sp-"+name).fill(String(val));await key("Enter")};
  const snap=async(sel=real,label="")=>$(sel).first().evaluate((can,l)=>{
    const c=document.createElement("canvas");c.width=can.width;c.height=can.height;
    const ctx=c.getContext("2d");ctx.drawImage(can,0,0);
    const data=ctx.getImageData(0,0,c.width,c.height).data;
    const pixel=(x,y)=>[...ctx.getImageData(x,y,1,1).data];let hash=17;
    for(const v of data)hash=Math.imul(hash^v,16777619);
    if(l)window[l]=data;
    return {hash,center:pixel(c.width/2,c.height/2),size:[c.width,c.height]};
  },label);
  const diff=async(a,b)=>ev(([a,b])=>{
    const x=window[a],y=window[b];let count=0,maxRGB=0,maxAlpha=0,maxP=0,inside=0,outside=0,core=0;
    for(let i=0;i<x.length;i+=4){
      let change=false;
      maxAlpha=Math.max(maxAlpha,Math.abs(x[i+3]-y[i+3]));
      for(let k=0;k<3;k++){
        maxRGB=Math.max(maxRGB,Math.abs(x[i+k]-y[i+k]));
        maxP=Math.max(maxP,Math.abs(Math.round(x[i+k]*x[i+3]/255)-Math.round(y[i+k]*y[i+3]/255)));
        if(x[i+k]!==y[i+k])change=true;
      }
      if(change||x[i+3]!==y[i+3]){
        count++;const u=i/4%480,v=Math.floor(i/4/480);
        if(Math.hypot(u-240,v-160)<16)core++;
        if(u<115||u>364||v<75||v>244)outside++;else inside++;
      }
    }
    return {count,maxRGB,maxAlpha,maxP,core,inside,outside};
  },[a,b]);
  const project=async()=>{
    await click("#ps-export-btn");await click("#ps-expas-proj-btn");
    await $("#ps-export-fmt").selectOption("project");await click("#ps-export-confirm");
    const download=page.waitForEvent("download");await click("#ps-preflight-dialog [data-pf-go]");
    const bytes=await readFile(await (await download).path());await wait(120);
    return {bytes,document:JSON.parse(bytes.toString("utf8"))};
  };
  const original=await snap(real,"baseQA");

  const dialog=$("#ps-spatial[open]");
  const hot=async (shortcut,name)=>{
    await key(shortcut);await dialog.waitFor();
    assert.equal(await $("#ps-sp-title").innerText(),name);
  };
  const commit=async()=>{await button("apply");await dialog.waitFor({state:"detached"})};
  const rollback=async()=>{
    await key("Control+z");
    assert.equal((await snap()).hash,original.hash,"undo did not restore input");
  };
  // Compare premultiplied bytes. One unit of alpha error on a nearly
  // transparent pixel can cause a much larger difference in straight RGB.
  const matches=async (a,b,limit=1)=>{
    const d=await diff(a,b);
    assert.ok(d.maxAlpha<=1&&d.maxP<=limit,a+" vs "+b+" "+JSON.stringify(d));
  };
  await hot("Control+Shift+x","液化");
  const backend=await dialog.getAttribute("data-backend");
  if(process.env.PS_REQUIRE_GPU==="1")assert.equal(backend,"webgl2");
  if(process.env.PS_NO_WEBGL==="1")assert.equal(backend,"2d");
  // Default freeze and thaw must cover the center even when push pressure
  // is deliberately below 100. Gather the remaining scope checks on failure.
  const failures=[];
  const check=(ok,message)=>{if(!ok)failures.push(message)};
  await tool("freeze");await tap(.5,.5);
  await tool("push");await stroke(.42,.5,.58,.5);await snap(preview,"defaultFrozen");
  const core=(await diff("baseQA","defaultFrozen")).core;
  check(core===0,"default freeze moved "+core+" protected pixels");
  await button("undo");await tool("thaw");await tap(.5,.5);
  await tool("push");await stroke(.42,.5,.58,.5);await snap(preview,"defaultThawed");
  check((await diff("baseQA","defaultThawed")).core>700,"default thaw did not release the mask");
  await button("reset");
  await param("pressure",100);
  await tool("freeze");await tap(.5,.5);
  assert.ok(await $('[data-sp="apply"]').isDisabled(),"mask alone must not write pixels");
  await tool("push");await stroke(.42,.5,.58,.5);await snap(preview,"frozenQA");
  const frozen=await diff("baseQA","frozenQA");
  assert.equal(frozen.core,0);assert.ok(frozen.inside>1000);
  await button("undo");await tool("thaw");await tap(.5,.5);
  await tool("push");await stroke(.42,.5,.58,.5);await snap(preview,"thawQA");
  assert.ok((await diff("baseQA","thawQA")).core>700,"thawed core did not move");
  await stroke(.2,.16,.6,.26);await snap(preview,"warpedQA");
  await key("Control+z");await snap(preview,"undoQA");await matches("thawQA","undoQA");
  await button("redo");await snap(preview,"redoQA");await matches("warpedQA","redoQA");
  assert.equal((await snap()).hash,original.hash,"edit leaked into document");
  await commit();await snap(real,"appliedQA");await matches("warpedQA","appliedQA",2);
  await rollback();
  console.log("PASS translucent "+backend+" liquify, freeze, thaw, local and document undo");

  await hot("Control+Alt+v","消失点");
  const status=()=>$("#ps-spatial [role=status]").innerText();
  const corners=[[.4,.1],[.6,.1],[.9,.9],[.1,.9]];
  for(const i of [0,2,1,3])await tap(...corners[i]);
  assert.match(await status(),/无效/);
  assert.ok(await $('[data-sp-tool="stamp"]').isDisabled());
  await button("reset");for(const a of corners)await tap(...a);
  assert.match(await status(),/就绪/);await tool("stamp");
  await page.keyboard.down("Alt");await tap(.45,.33);await page.keyboard.up("Alt");
  assert.match(await status(),/仿制源/);await tap(.65,.79);await snap(preview,"stampQA");
  // A symmetric trapezoid has horizontal span 0.2+0.75*(y-0.1).
  // At y=.79 the source span is compressed to ~52% of the destination
  // span. Test off-center samples, so copying a flat image patch fails.
  const samples=await ev(()=>[.57,.65,.69].map(x=>{
    const k=4*(Math.floor(.79*320)*480+Math.floor(x*480));
    return [...window.stampQA.slice(k,k+4)];
  }));
  for(const [i,x] of [.57,.65,.69].entries()){
    const sourceX=.45+(x-.65)*(.2+.75*(.33-.1))/(.2+.75*(.79-.1));
    const red=240*(sourceX*128+x*127)/255;
    assert.ok(Math.abs(samples[i][0]-red)<1.5,"wrong projective sample "+samples[i]);
    assert.ok(Math.abs(samples[i][1]-134)<=2);assert.equal(samples[i][3],255);
  }
  assert.ok(Math.abs(samples[1][2]-130)<2);
  await commit();await snap(real,"stampDocQA");await matches("stampDocQA","stampQA");
  await rollback();
  console.log("PASS invalid quadrilateral, Alt source and perspective-correct half-alpha stamp");

  await key("m");await stroke(.25,.25,.75,.75,real);
  for(const [shortcut,name] of [["Control+Shift+r","镜头校正"],["Control+Shift+Alt+a","自适应广角"],["Control+Shift+x","液化"]]){
    await hot(shortcut,name);
    if(name==="自适应广角")await tool("level");
    await stroke(.1,.45,.9,.67);await snap(preview,"selectionPreview");
    await commit();await snap(real,"selQA");await matches("selectionPreview","selQA",2);
    const d=await diff("baseQA","selQA");
    assert.equal(d.outside,0,name+" outside selection");assert.ok(d.inside>5000);
    await rollback();
  }
  await key("Control+d");await key("Control+4");
  await hot("Control+Shift+r","镜头校正");await param("angle",30);await commit();await snap(real,"channelQA");
  const changed=await ev(()=>{
    const n=[0,0,0,0];
    window.channelQA.forEach((v,i)=>{if(v!==window.baseQA[i])n[i%4]++});
    return n;
  });
  assert.ok(changed[1]>10000);assert.deepEqual([changed[0],changed[2],changed[3]],[0,0,0]);
  await rollback();await key("Control+2");
  console.log("PASS pixel layer selections and single green channel");

  await menu("转换为智能滤镜");
  await hot("Control+Shift+x","液化");
  await tool("freeze");await tap(.55,.72);await tool("push");await stroke(.22,.22,.46,.31);await commit();
  await hot("Control+Alt+v","消失点");
  for(const a of corners)await tap(...a);
  await tool("source");await tap(.5,.24);await tool("stamp");await tap(.36,.60);await commit();
  await hot("Control+Shift+r","镜头校正");await param("distortion",15);await commit();
  await hot("Control+Shift+Alt+a","自适应广角");await tool("level");await stroke(.14,.65,.85,.72);await commit();
  await snap(real,"lastQA");
  const doc=await project(),filters=doc.document.layers[0].smart.filters;
  assert.deepEqual(filters.map(f=>f.kind),["liquify","vanishing","lensCorrection","adaptiveWide"]);
  assert.deepEqual(filters[0].params.strokes.map(s=>s.type),["freeze","push"]);
  assert.equal(filters[1].params.plane.length,4);assert.equal(filters[1].params.strokes[0].type,"stamp");
  assert.equal(filters[2].params.distortion,15);assert.equal(filters[3].params.constraints.length,1);
  await upload("几何测试.pugua-ps.json","application/json",doc.bytes);
  await snap(real,"readQA");await matches("lastQA","readQA");
  const entries=$("[data-sf-edit]");assert.equal(await entries.count(),4);
  for(const name of ["液化","消失点","镜头校正","自适应广角"]){
    await entries.filter({hasText:name}).first().click();await dialog.waitFor();await wait(145);
    assert.equal(await $("#ps-sp-title").innerText(),name);
    assert.ok(await $('[data-sp="apply"]').isEnabled(),name+" lost parameters");
    await snap(preview,"peekQA");await matches("peekQA","lastQA");
    await button("cancel");
  }
  await entries.filter({hasText:"镜头校正"}).first().click();await dialog.waitFor();
  await param("distortion",-28);await commit();await snap(real,"editedQA");
  assert.ok((await diff("lastQA","editedQA")).count>5000,"re-edit had no effect");
  assert.equal(await entries.count(),4,"editing appended an extra smart filter");
  await key("Control+z");await snap(real,"restoredQA");await matches("restoredQA","readQA");
  console.log("PASS four-filter JSON round trip, tail replay, re-edit and history");

  // Two filters affect different parts of the same source. Reopening or
  // editing either one must not borrow the current selection or channel.
  await upload("局部智能滤镜.png","image/png",Buffer.from(photo,"base64"));
  await menu("转换为智能滤镜");await snap(real,"scopeBase");
  const inspectScope=async(a,b)=>ev(([a,b])=>{
    const A=window[a],B=window[b],channels=[0,0,0,0];let inner=0,outer=0;
    for(let i=0;i<A.length;i+=4){
      const x=i/4%480,y=Math.floor(i/4/480);
      let changed=false;
      for(let k=0;k<4;k++){
        const d=k===3?Math.abs(A[i+3]-B[i+3]):
          Math.abs(A[i+k]*A[i+3]-B[i+k]*B[i+3])/255;
        if(d>1.1){channels[k]++;changed=true}
      }
      if(!changed)continue;
      if(x<116||y<76||x>=364||y>=244)outer++;
      if(x>=124&&y>=84&&x<356&&y<236)inner++;
    }
    return {channels,inner,outer};
  },[a,b]);
  const masked=async(label,phase)=>{
    const d=await inspectScope("scopeBase",label);
    check(d.outer===0&&d.inner>10000,phase+" selection scope "+JSON.stringify(d));
  };
  const blue=async (a,b,phase)=>{
    const d=await inspectScope(a,b),[r,g,bCount,alpha]=d.channels;
    check(r+g+alpha===0&&bCount>1000&&d.outer>1000,phase+" blue scope "+JSON.stringify(d));
  };
  const bluePreview=async (a,b,under,phase)=>{
    // The presentation may be RGB with only blue edited or the grayscale
    // projection of blue. Compare the blue and alpha of both representations.
    const d=await inspectScope(a,b);
    const gray=await ev(name=>{
      const data=window[name];
      for(let i=0;i<data.length;i+=4)if(data[i+3]>32&&
         (Math.abs(data[i]-data[i+2])>1||Math.abs(data[i+1]-data[i+2])>1))return false;
      return true;
    },a);
    check(!d.channels[2]&&!d.channels[3]&&(gray||!d.channels[0]&&!d.channels[1]),
      phase+" preview vs composite "+JSON.stringify(d));
    const source=await inspectScope(under,a);
    check(!source.channels[3]&&source.channels[2]>1000&&(gray||!source.channels[0]&&!source.channels[1]),
      phase+" preview altered another component "+JSON.stringify(source));
  };
  await key("m");await stroke(.25,.25,.75,.75,real);
  await hot("Control+Shift+r","镜头校正");await param("angle",27);
  await snap(preview,"maskedPreview");await masked("maskedPreview","live");
  await commit();await snap(real,"firstScope");await masked("firstScope","commit");
  await key("Control+d");await key("Control+5");
  await hot("Control+Shift+Alt+a","自适应广角");
  await tool("level");await stroke(.18,.62,.81,.69);await snap(preview,"blueLive");
  await commit();await key("Control+2");await snap(real,"secondScope");
  await blue("firstScope","secondScope","commit");await bluePreview("blueLive","secondScope","firstScope","commit");
  await click('[data-layer-tab="layers"]');
  const scoped=await project();
  assert.equal(scoped.document.layers[0].smart.filters.length,2);
  await upload("局部重开.pugua-ps.json","application/json",scoped.bytes);
  await snap(real,"openedScope");await matches("openedScope","secondScope");
  const toggle=async index=>{await $("[data-sf-on]").nth(index).click();await wait(165)};
  await toggle(1);await snap(real,"onlyFirst");await matches("onlyFirst","firstScope");
  await masked("onlyFirst","reopen");await blue("onlyFirst","openedScope","reopen");
  await toggle(0);await snap(real,"none");await matches("none","scopeBase");
  await toggle(0);await toggle(1);
  await entries.nth(0).click();await dialog.waitFor();await wait(180);
  await snap(preview,"maskedTail");await matches("maskedTail","secondScope");
  await param("angle",-18);await commit();
  await snap(real,"changedBoth");await toggle(1);await snap(real,"changedFirst");
  await masked("changedFirst","re-edit");await blue("changedFirst","changedBoth","tail");
  check((await inspectScope("firstScope","changedFirst")).inner>5000,"re-edit of first filter had no effect");
  await toggle(1);await entries.nth(1).click();await dialog.waitFor();await wait(180);
  await snap(preview,"blueTail");await bluePreview("blueTail","changedBoth","changedFirst","re-edit");
  await param("angle",8);await commit();await snap(real,"changedBlue");
  await blue("changedFirst","changedBlue","re-edit");
  check((await inspectScope("changedBlue","changedBoth")).channels[2]>1000,"blue filter was not re-edited");
  assert.equal(await entries.count(),2);assert.deepEqual(failures,[]);
  console.log("PASS default freeze, independent smart selection and RGB channel masks, reload and re-edit");
});
