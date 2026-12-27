// Run with node test/ps-brush-browser.mjs [path to a self-contained PS page].
// The simulated digitizer lives solely inside a disposable, offline headless browser.
import assert from "node:assert/strict";
import fs from "node:fs";
import { dirname, join, resolve, isAbsolute } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const pw=process.env.PLAYWRIGHT_MODULE||process.env.PS_SMART_PW_MODULE||"playwright";
const {chromium}=await import(isAbsolute(pw)?pathToFileURL(pw).href:pw);
const root=dirname(dirname(fileURLToPath(import.meta.url)));
const url=pathToFileURL(process.argv[2]?resolve(process.argv[2]):join(root,"tools-ps.html")).href;
const browser=await chromium.launch({channel:process.env.PS_BROWSER||"msedge",headless:true,args:["--disable-gpu","--disable-background-networking"]});
const page=await browser.newPage({viewport:{width:1260,height:806},acceptDownloads:true});
const errors=[],report=msg=>console.log("PASS",msg);
page.on("pageerror",e=>{errors.push(e.message);console.error(e.stack?.slice(0,380))});
page.setDefaultTimeout(5300);
await page.route(/^https?:/,r=>r.abort());
await page.addInitScript(()=>localStorage.setItem("pugua.ps.autosave.enabled","0"));
const $=s=>page.locator(s),wait=ms=>page.waitForTimeout(ms),click=s=>$(s).first().click();
const ev=(fn,arg)=>page.evaluate(fn,arg),val=s=>$(s).inputValue();
const drag=async(x,y,X,Y)=>{await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(X,Y,{steps:6});await page.mouse.up();await wait(55)};
try{
  await page.goto(url);await wait(220);
  await click("#ps-home-draw");await click("#ps-new-dialog [data-close-modal]");await wait(85);
const newDoc=async(w=640,h=440)=>{await click("#ps-new-btn");await $("#ps-new-w").fill(String(w));await $("#ps-new-h").fill(String(h));await $("#ps-new-bg").selectOption("transparent");await click("#ps-new-confirm");await wait(90)};
const key=s=>page.keyboard.press(s);
await newDoc();
await key("b");await wait(80);
const rect=await $('#ps-display').boundingBox(),sx=x=>rect.x+rect.width*x/640,sy=y=>rect.y+rect.height*y/440;
const session=await page.context().newCDPSession(page);
const pen=async(type,x,y,force=.5,extra={})=>session.send("Input.dispatchMouseEvent",{type,x:sx(x),y:sy(y),button:"left",buttons:type==="mouseReleased"?0:1,clickCount:1,force,pointerType:"pen",...extra});
const stroke=async(y,from=.15,to=.95,a=50,b=550)=>{
 await pen("mousePressed",a,y,from);
 for(let i=1;i<=8;i++)await pen("mouseMoved",a+(b-a)*i/8,y,from+(to-from)*i/8);
 await pen("mouseReleased",b,y,0);
};
const alphas=async points=>ev(points=>{
  const disp=document.getElementById("ps-display"),gpu=document.getElementById("ps-gpu-view");
  if(gpu&&getComputedStyle(gpu).display!=="none"){
    const g=document.createElement("canvas");g.width=gpu.width;g.height=gpu.height;
    const gctx=g.getContext("2d");gctx.drawImage(gpu,0,0);
    const d=disp.getBoundingClientRect(),r=gpu.getBoundingClientRect();
    const alpha=(x,y)=>{const gx=Math.floor((d.left+x/disp.width*d.width-r.left)/r.width*gpu.width),gy=Math.floor((d.top+y/disp.height*d.height-r.top)/r.height*gpu.height);return gx>=0&&gy>=0&&gx<gpu.width&&gy<gpu.height?gctx.getImageData(gx,gy,1,1).data[3]:0};
    return points.map(([x,y,rad=0])=>{if(!rad)return alpha(x,y);let n=0;for(let k=-rad;k<=rad;k++)n+=alpha(x,y+k)>64;return n});
  }
  const ctx=disp.getContext("2d");
  return points.map(([x,y,rad=0])=>{const a=ctx.getImageData(x,y-rad,1,rad*2+1).data;if(!rad)return a[3];let n=0;for(let k=3;k<a.length;k+=4)n+=a[k]>64;return n});
},points);
const pick=async id=>{if(!await $("#ps-ink-library").isVisible())await click("#ps-brush-pop-btn");await click('.ink-pick[data-id="'+id+'"]');await key("Escape")};
const f5=async()=>{await key("F5"); await wait(100)};

assert.equal(await $("#ps-draw-bar").isVisible(),false,"cancelled creation should not change workspace");
const mode=async draw=>{
  await click("#ps-mode-btn");
  const options=$('.ps-menu-drop[data-active-menu="mode"] [role=menuitemradio]');
  assert.equal(await options.count(),3);
  assert.equal(await options.nth(draw?0:1).getAttribute("aria-checked"),"true");
  await options.nth(draw?1:0).click();
};
const tap=async k=>{
  const opt=$('#ps-draw-space [data-paint="'+k+'"]:visible');
  if(!await opt.count()&&k==="fit"){
    await click('#ps-draw-bar [data-paint="menu"]');
    await click('#ps-draw-menu [data-draw-tab="help"]');
  }
  await opt.first().click();
};
const refreshBox=async()=>Object.assign(rect,await $("#ps-display").boundingBox());
const sample=async(x,y,r=0)=>(await alphas([[x,y,r]]))[0];
const drawing=()=>$("#ps-app").evaluate(e=>e.classList.contains("is-drawing"));
const readSize=async()=>Number(await $('#ps-draw-rail [data-slider="size"]').getAttribute("aria-valuenow"));
const fingers=(type,xy=[])=>session.send("Input.dispatchTouchEvent",{type,touchPoints:xy.map(([x,y],i)=>({id:i+110,x:Math.round(sx(x)),y:Math.round(sy(y)),radiusX:4,radiusY:4,force:.58}))});
const multiTap=async n=>{const pts=[[100,302],[270,302],[398,300]].slice(0,n);await fingers('touchStart',pts);await fingers('touchEnd');await wait(55)};

await stroke(50);
const sizes=await alphas([[95,50,22],[500,50,22]]);
assert.ok(sizes[0]>0&&sizes[1]>=2*sizes[0],JSON.stringify(sizes));
await pick("hard-round-pressure-opacity");
await stroke(95);
const ink=await alphas([[95,95],[470,95]]);
assert.ok(ink[0]>0&&ink[0]<140&&ink[1]>165,String(ink));
await key("Control+z");assert.equal(await sample(470,95),0);assert.ok(await sample(470,50));
await key("Control+Shift+z");assert.equal(await sample(470,95),ink[1]);
await pick("hard-round");
await drag(sx(72),sy(160),sx(450),sy(160));
assert.equal(await sample(259,160),255);
await key("Control+z");
report("Editor pressure controls, mouse fallback, single-stroke undo and redo");

await f5();
await click("[data-ink-section=dynamics]");
for(const k of ["sizeControl","angleControl","roundControl"])await $('#ps-ink-fields [data-ink-val="'+k+'"]').selectOption("fade");
assert.equal(await $("#ps-ink-fade").count(),1);
for(const k of ["tip","scattering","texture","dual","colors","pose","transfer","noise","wet","build","smoothing","protect"]){
  await click('[data-ink-section="'+k+'"]');
  assert.ok(await $("#ps-ink-fields").isVisible());
  assert.equal(await $("#ps-ink-fields").evaluate(e=>e.scrollWidth>e.clientWidth+2),false,k);
}
// Protect Texture deliberately carries the current texture over to other presets.
assert.ok(await $('[data-ink-enable="protect"]').isChecked());
await $('[data-ink-enable="protect"]').uncheck();
await click("#ps-ink-pen-only");
await key("Escape");
await drag(sx(60),sy(142),sx(200),sy(142));
assert.equal(await sample(105,142),0);
await key("Control+0");await f5();await click("#ps-ink-pen-only");await key("Escape");
await pick("studio-pen");await refreshBox();
report("Brush Settings panel, shared fade control, pen-only switch");

const oldView={...rect};
await mode(true);await wait(120);await refreshBox();
assert.ok(await drawing());
assert.ok(await $("#ps-menubar").isVisible());
assert.ok(await $("#ps-mode-btn").isVisible());
assert.equal(await $("#ps-menubar .ps-menu-list [data-menu]").count(),10);
await tap("adjust");await $(".ps-menu-drop[data-active-menu=filter]").waitFor();await key("Escape");
assert.ok(await drawing(),"Escape must dismiss the menu before exiting drawing mode");
assert.ok(!await $(".ps-menu-drop").isVisible());
await tap("adjust");await tap("adjust");assert.ok(!await $(".ps-menu-drop").isVisible());
const view={...rect};
await drag(sx(60),sy(142),sx(220),sy(142));await refreshBox();
assert.ok(Math.abs(view.x-rect.x)>20);assert.equal(await sample(110,142),0);
await tap("fit");await refreshBox();
await fingers("touchStart",[[80,138]]);
await fingers("touchMove",[[128,138]]);await fingers("touchEnd");
assert.equal(await sample(83,138),0);await tap("fit");await refreshBox();
await stroke(145);
assert.ok(await sample(300,145));
assert.ok(await sample(80,145,24)<await sample(490,145,24));
// A two-finger tap can have a few CSS pixels of drift. Do not also pan.
const tapView=await $("#ps-display").boundingBox();
const jitter=6*640/rect.width;
await fingers("touchStart",[[100,302],[270,302]]);
await fingers("touchMove",[[100+jitter,302],[270+jitter,302]]);await fingers("touchEnd");await wait(55);
assert.equal(await sample(300,145),0);
assert.deepEqual(await $("#ps-display").boundingBox(),tapView);
await multiTap(3);assert.ok(await sample(300,145));
await fingers("touchStart",[[120,310],[270,310]]);
await fingers("touchMove",[[78,310],[304,310]]);await fingers("touchEnd");await refreshBox();
assert.ok(rect.width>view.width*1.1);await tap("fit");await refreshBox();
report("Pen-only drawing, pan, two-finger pinch, two/three-finger history");

await pen("mousePressed",110,201,.88);
await fingers("touchStart",[[128,380],[275,380]]);
await pen("mouseMoved",320,201,.8);await fingers("touchEnd");
const exitBtn=await $("#ps-mode-btn").boundingBox();
await session.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:exitBtn.x+15,y:exitBtn.y+16,id:9,force:.6}]});
await session.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
await pen("mouseReleased",320,201,0);
assert.ok(await drawing());
assert.deepEqual(await alphas([[126,201],[239,201],[310,201],[128,380]]),[255,255,255,0]);
await pen("mousePressed",89,235,.5);await pen("mouseMoved",407,235,.94);
assert.ok(await sample(288,235));await key("Escape");await pen("mouseReleased",407,235,0);
assert.equal(await sample(288,235),0);assert.ok(await drawing());
report("Palm rejection on canvas and toolbar, Escape restores interrupted stroke");

await tap("pencil");await tap("pencil");
await $('[data-draw-param="pencilShape"]').selectOption("square");
await tap("pencil");
// Aim at a pixel center. Fractional fit zoom can put an integer edge in the preceding row.
await stroke(247.5);
assert.deepEqual(await alphas([[155,246],[155,247],[155,248]]),[0,255,0]);
await tap("mixer");await tap("mixer");
await $('[data-draw-param="mixerWet"]').focus();await key("End");
assert.equal(await val('[data-draw-param="mixerWet"]'),"100");
await tap("mixer");await stroke(300,.17,.99);
const mixed=await alphas([[91,300],[479,300],[240,290],[240,320]]);
assert.ok(mixed[0]>0&&mixed[0]<mixed[1]&&mixed[2]>0&&mixed[3]<mixed[2],String(mixed));
await tap("eraser");await stroke(201,.7,.7,171,281);
assert.deepEqual(await alphas([[125,201],[208,201],[300,201]]),[255,0,255]);
// Check inside the same event dispatch. A timeout can leave the picker armed
// for an extra contact, even if an eventual UI assertion sees the eraser.
await tap("modify");
await ev(()=>document.addEventListener("pointerup",e=>{
  if(e.pointerType==="pen")window._toolAtLift=[
    document.querySelector('#ps-draw-bar [data-paint="eraser"]').ariaPressed,
    document.querySelector('#ps-draw-rail [data-paint="modify"]').ariaPressed
  ];
},{once:true}));
await pen("mousePressed",120,201,.6);await pen("mouseReleased",120,201,0);
assert.equal(await $('#ps-draw-bar [data-paint="eraser"]').getAttribute("aria-pressed"),"true");
assert.deepEqual(await ev(()=>window._toolAtLift),["true","false"]);
assert.equal(await sample(120,201),255,"Sampling leaves the layer intact");
await pen("mousePressed",120,201,.9);await pen("mouseReleased",120,201,0);
assert.equal(await sample(120,201),0,"The next contact erases instead of sampling again");
await key("Control+z");assert.equal(await sample(120,201),255);
report("Pencil tip, wet mixer on transparent canvas, eraser and one-tap color sampling");

await tap("brush");await tap("brush");
assert.ok(await $("#ps-ink-library").isVisible());await tap("brush");assert.ok(await $("#ps-brush-pop").isHidden());
await f5();assert.ok(await $("#ps-ink-pen-only").isChecked());assert.ok(await $("#ps-ink-pen-only").isDisabled());
await key("Escape");
const slider='#ps-draw-rail [data-slider="size"]';
await $(slider).focus();const before=await readSize();await key("ArrowUp");assert.equal(await readSize(),before+1);
await tap("color");await $("#ps-draw-hex").fill("#829c46");await key("Enter");await tap("color");
await tap("menu");await click('#ps-draw-menu [data-draw-tab="prefs"]');await tap("side");await tap("menu");
assert.ok((await $("#ps-draw-rail").boundingBox()).x>640);await refreshBox();
await stroke(385,.85,.85);
const dot=await ev(()=>Array.from(document.querySelector("#ps-display").getContext("2d").getImageData(155,385,1,1).data));
assert.ok(dot.every((v,i)=>Math.abs(v-[130,156,70,255][i])<=1),String(dot));
const layerCount=async()=>$("#ps-layer-list .ps-layer-item").count();
const beforeCount=await layerCount();await tap("plus");assert.equal(await layerCount(),beforeCount+1);
await tap("layers");assert.ok(await $("#ps-layer-list").isVisible());
await click("#ps-layer-list .draw-blend-toggle");
const blendSlider=$(".draw-layer-options input");
await blendSlider.fill("63");await blendSlider.dispatchEvent("change");
assert.equal(await $("#ps-layer-opacity").inputValue(),"63");
await click('.draw-layer-options [data-code="M"]');
assert.equal(await $("#ps-blend-mode").inputValue(),"multiply");
await click('.draw-layer-options [data-code="N"]');
await blendSlider.fill("100");await blendSlider.dispatchEvent("change");
await tap("layers");
await mode(false);await wait(160);await refreshBox();
assert.equal(await drawing(),false);
for(const key of ["x","y","width","height"])assert.ok(Math.abs(rect[key]-oldView[key])<=1.1,key);
assert.equal(await sample(155,385),255);
await f5();assert.ok(await $("#ps-ink-pen-only").isEnabled());assert.ok(!await $("#ps-ink-pen-only").isChecked());await key("Escape");
await drag(sx(66),sy(355),sx(410),sy(355));assert.equal(await sample(110,355),255);
report("Shared document, sliders, left-hand layout, color picker, layers, view and editor input restored");

// Minimal ABR v1 analytic tip. No source artwork or proprietary assets.
const analytic=Buffer.from("0001000100010000000e00000000000d001d0037ffef0011","hex");
await click("#ps-brush-pop-btn");
const file=$("#ps-ink-import"),custom='#ps-brush-list [data-id^="custom-"]';
const count=async n=>page.waitForFunction(({selector,n})=>document.querySelectorAll(selector).length===n,{selector:custom,n});
await file.setInputFiles({name:"circle.abr",mimeType:"application/octet-stream",buffer:analytic});
await count(1);
await click('[data-ink-tab="settings"]');await click('[data-ink-section="tip"]');
assert.equal(await val("#ps-ink-hard"),"17");
assert.equal(await val("#ps-ink-angle"),"-17");
assert.equal(await val("#ps-ink-roundness"),"55");
await click('[data-ink-tab="library"]');
await click('[data-ink-action="menu"]');await click('[data-menu-cmd="new"]');
const name="水墨 <demo>";
await $("#ps-ink-prompt input[name=name]").fill(name);await click("#ps-ink-prompt [type=submit]");
await count(2);
assert.ok((await $(custom).allTextContents()).some(v=>v.includes(name)));
await click('[data-ink-action="menu"]');
const downloaded=page.waitForEvent("download");await click('[data-menu-cmd="export-all"]');
const download=await downloaded,bytes=fs.readFileSync(await download.path());
assert.match(download.suggestedFilename(),/\.pugua-brushes\.json$/);
const pack=JSON.parse(bytes);
assert.equal(pack.presets.length,2);assert.equal(pack.presets[0].shape,"round");
assert.equal(pack.presets[0].hard,17);
await page.reload();await wait(250);await newDoc();await key("b");await click("#ps-brush-pop-btn");await count(2);
await file.setInputFiles({name:"test.pugua-brushes.json",mimeType:"application/json",buffer:bytes});await count(4);
const dat=await ev(()=>{
  const c=document.createElement("canvas");c.width=c.height=25;
  const g=c.getContext("2d");g.fillRect(0,0,3,25);g.fillRect(0,0,25,3);
  return c.toDataURL().split(",")[1];
});
await file.setInputFiles({name:"tip.png",mimeType:"image/png",buffer:Buffer.from(dat,"base64")});
await count(5);await key("Escape");await refreshBox();await page.mouse.click(sx(220),sy(250));
assert.ok(await sample(209,240)>190);assert.equal(await sample(219,250),0);
await click("#ps-brush-pop-btn");await click('[data-ink-action="menu"]');await click('[data-menu-cmd="define"]');
await click("#ps-ink-prompt [type=submit]");await count(6);
await key("Escape");
report("Import ABR hardness once, create preset, export, restore, import image, define from layer");

await page.reload();await wait(180);await click("#ps-home-draw");await $("#ps-new-w").fill("640");await $("#ps-new-h").fill("440");await click("#ps-new-confirm");
await $("#ps-draw-bar").waitFor({state:"visible"});
assert.ok((await $("#ps-draw-rail").boundingBox()).x>640);
for(const [width,height] of [[390,844],[844,390],[320,568],[1024,768]]){
  await page.setViewportSize({width,height});await wait(180);await tap("fit");await refreshBox();
  const rail=await $("#ps-draw-rail").boundingBox();
  assert.ok(rect.x+rect.width<rail.x,width+"px, canvas covered by slider");
  assert.ok(rect.y+rect.height<(await $("#ps-draw-info").boundingBox()).y,width+"px, canvas covered by status");
  const outside=await ev(()=>[...document.querySelectorAll("#ps-draw-bar button,#ps-draw-rail,#ps-draw-info")].filter(e=>{
    const r=e.getBoundingClientRect();
    if(!r.width&&e.closest(".draw-caption,[data-paint=pencil]")&&innerWidth<=620)return false;
    return !r.width||!r.height||r.right>innerWidth+.1||r.left<0||r.bottom>innerHeight+.1;
  }).map(e=>e.id||e.title));
  assert.deepEqual(outside,[],width+"px toolbar");
  const modeRect=await $("#ps-mode-btn").boundingBox();
  assert.ok(modeRect.x>=0&&modeRect.x+modeRect.width<=width);
  assert.ok(await $("#ps-menubar").isVisible());
  await tap("layers");assert.ok(await $("#ps-layer-list").isVisible());await tap("layers");
  await tap("color");assert.ok(await $("#ps-draw-sv").isVisible());await tap("color");
}
await mode(false);assert.equal(await drawing(),false);
report("Home entry, saved handedness and drawing layout at 320, 390, 844 and 1024 pixels");


// A layer's own editing dialog is a separate canvas. It must also respect
// the pen gate, while explicit type editing needs the full editor's UI.
await page.reload();await wait(220);await page.setViewportSize({width:1260,height:806});await newDoc();
await key("b");await refreshBox();
await drag(sx(58),sy(38),sx(451),sy(280));
await $("#ps-layer-list .ps-layer-item").first().click({button:"right"});
await page.getByText("转换为智能对象",{exact:true}).click();
await mode(true);await tap("layers");await click("#ps-layer-list .ps-smart-badge");
await $("#ps-smart-dialog[open]").waitFor();
const smartBox=await $("#ps-smart-canvas").boundingBox();
const rawCanvas=()=>$("#ps-smart-canvas").evaluate(el=>el.toDataURL());
const original=await rawCanvas();
const smX=smartBox.x+smartBox.width*.2,smY=smartBox.y+smartBox.height*.68;
await drag(smX,smY,smX+48,smY+33);
assert.ok((await rawCanvas())===original,"mouse left an ink mark in smart object");
await pen("mousePressed",0,0,.7,{x:smX,y:smY});
await pen("mouseMoved",0,0,.7,{x:smX+48,y:smY+33});
await pen("mouseReleased",0,0,0,{x:smX+48,y:smY+33});
assert.ok((await rawCanvas())!==original,"pen failed inside smart object");
await click("#ps-smart-cancel");
assert.ok(await drawing());await mode(false);
await refreshBox();await key("t");await page.mouse.click(sx(203),sy(215));
await page.keyboard.insertText("Lettering");await key("Control+Enter");
await mode(true);await tap("layers");
await $("#ps-layer-list .ps-layer-item").first().click({button:"right"});
await page.getByText("编辑文字…",{exact:true}).click();
assert.equal(await drawing(),false);
assert.ok(await $("#ps-text-ok").isVisible());assert.ok(await $("#ps-text-cancel").isVisible());
await key("Escape");
report("Pen-only smart objects and full editing controls for text layer actions");

assert.deepEqual(errors,[]);
}finally{await browser.close()}
