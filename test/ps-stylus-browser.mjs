// Run with node test/ps-stylus-browser.mjs
// Verifies the drawing-mode stylus-only switch for mouse and finger input.
import assert from "node:assert/strict";
import { dirname, join, resolve, isAbsolute } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const pw=process.env.PLAYWRIGHT_MODULE||process.env.PS_SMART_PW_MODULE||"playwright";
const {chromium}=await import(isAbsolute(pw)?pathToFileURL(pw).href:pw);
const root=dirname(dirname(fileURLToPath(import.meta.url)));
const url=pathToFileURL(process.argv[2]?resolve(process.argv[2]):join(root,"tools-ps.html")).href;
const browser=await chromium.launch({channel:process.env.PS_BROWSER||"msedge",headless:true,args:["--disable-gpu","--disable-background-networking"]});
const page=await browser.newPage({viewport:{width:1260,height:806}});
const errors=[];
page.on("pageerror",e=>{errors.push(e.message);console.error(e.stack?.slice(0,380))});
page.setDefaultTimeout(6000);
await page.route(/^https?:/,r=>r.abort());
await page.addInitScript(()=>localStorage.setItem("pugua.ps.autosave.enabled","0"));
const $=s=>page.locator(s),wait=ms=>page.waitForTimeout(ms),click=s=>$(s).first().click();
const key=s=>page.keyboard.press(s);
const ev=(fn,arg)=>page.evaluate(fn,arg);
try{
  await page.goto(url);await wait(220);
  await click("#ps-home-draw");await click("#ps-new-dialog [data-close-modal]");await wait(85);
  const newDrawing=async()=>{
    await click("#ps-new-btn");await $("#ps-new-w").fill("640");await $("#ps-new-h").fill("440");await $("#ps-new-bg").selectOption("transparent");await click("#ps-new-confirm");await wait(140);
    await click("#ps-mode-btn");await $('.ps-menu-drop[data-active-menu="mode"] [role="menuitemradio"]').nth(1).click();await wait(280);
    await key("b");await wait(80);
  };
  await newDrawing();
  const session=await page.context().newCDPSession(page);
  const fingers=(type,xy=[])=>session.send("Input.dispatchTouchEvent",{type,touchPoints:xy.map(([x,y],i)=>({id:i+110,x:Math.round(x),y:Math.round(y),radiusX:5,radiusY:5,force:.58}))});
  const inkCount=()=>ev(()=>{const c=document.getElementById("ps-display"),d=c.getContext("2d").getImageData(0,0,c.width,c.height).data;let n=0;for(let i=3;i<d.length;i+=4)if(d[i]>16)n++;return n});
  const mouseStroke=async()=>{
    const r=await $("#ps-display").boundingBox();
    await page.mouse.move(r.x+r.width*.22,r.y+r.height*.45);await page.mouse.down();
    await page.mouse.move(r.x+r.width*.78,r.y+r.height*.45,{steps:8});await page.mouse.up();await wait(120);
  };
  const touchStroke=async()=>{
    const r=await $("#ps-display").boundingBox();
    const a=[r.x+r.width*.22,r.y+r.height*.6],b=[r.x+r.width*.78,r.y+r.height*.6];
    await fingers("touchStart",[a]);
    for(let i=1;i<=8;i++)await fingers("touchMove",[[a[0]+(b[0]-a[0])*i/8,b[1]]]);
    await fingers("touchEnd",[]);await wait(140);
  };
  const menu=async()=>{await click('#ps-draw-bar [data-paint="menu"]');await click('#ps-draw-menu [data-draw-tab="prefs"]');await wait(40)};
  const closeMenu=async()=>{await key("Escape");await wait(60)};

  const pinch=async(expectedInk=0,y=.45)=>{
    const r=await $("#ps-display").boundingBox();
    const a=[r.x+r.width*.4,r.y+r.height*y],b=[a[0]+r.width*.2,a[1]];
    await fingers("touchStart",[a]);
    await fingers("touchStart",[a,b]);
    await fingers("touchMove",[[a[0]-60,a[1]],[b[0]+60,b[1]]]);
    await fingers("touchEnd");await wait(110);
    assert.ok((await $("#ps-display").boundingBox()).width>r.width*1.2,"pinch zooms the document");
    assert.equal(await inkCount(),expectedInk,"a pinch must not draw or erase");
    if(!expectedInk)assert.ok(await $('#ps-draw-rail [data-paint="undo"]').isDisabled(),"no undo entry for a pinch");
    await click('#ps-draw-bar [data-paint="fit"]');await wait(100);
  };
  await pinch();
  await menu();
  const sw=$('#ps-draw-menu [data-switch="stylusOnly"]');
  assert.equal(await sw.getAttribute("aria-checked"),"true","stylus-only defaults on");
  await closeMenu();
  await mouseStroke();
  assert.equal(await inkCount(),0,"mouse pans without marking by default");
  await touchStroke();
  assert.equal(await inkCount(),0,"finger pans without marking by default");
  await click('#ps-draw-bar [data-paint="fit"]');await wait(120);

  await menu();await sw.click();await wait(80);
  assert.equal(await sw.getAttribute("aria-checked"),"false","switch turns off");
  assert.equal(await ev(()=>JSON.parse(localStorage.getItem("pugua.draw.input.v2")).stylusOnly),false,"preference persists");
  assert.match(await ev(()=>document.getElementById("ps-draw-input")?.dataset.input||""),/手指 \/ 鼠标可绘制/);
  await closeMenu();await pinch();
  await mouseStroke();
  const mouseInk=await inkCount();
  assert.ok(mouseInk>200,"mouse paints when stylus-only is off: "+mouseInk);
  await key("Control+z");await wait(100);assert.equal(await inkCount(),0,"undo clears mouse stroke");
  await touchStroke();
  const touchInk=await inkCount();
  assert.ok(touchInk>200,"finger paints when stylus-only is off: "+touchInk);
  await key("Control+z");await wait(100);assert.equal(await inkCount(),0,"undo clears finger stroke");

  await key("F5");await wait(100);
  assert.equal(await $("#ps-ink-pen-only").isChecked(),false,"F5 brush setting follows switch");
  await key("Escape");await wait(60);

  await menu();await sw.click();await wait(60);
  assert.equal(await sw.getAttribute("aria-checked"),"true","switch turns back on");
  await closeMenu();
  await mouseStroke();
  assert.equal(await inkCount(),0,"mouse pans again when re-enabled");
  await page.reload();await wait(220);
  assert.equal(await ev(()=>JSON.parse(localStorage.getItem("pugua.draw.input.v2")).stylusOnly),true,"preference survives reload");
  assert.deepEqual(errors,[]);
  console.log("PASS stylus-only default, toggle, mouse/finger paint, undo, F5 link and reload persistence");

  // A saved v2 profile already has the canonical setting. Its old inverse
  // gesture switch must neither reappear nor overwrite it on gesture reset.
  await ev(()=>localStorage.setItem("pugua.draw.input.v2",JSON.stringify({stylusOnly:false,touch:"eraser",rotate:false})));
  await page.reload();await wait(220);await newDrawing();
  const profile=()=>ev(()=>JSON.parse(localStorage.getItem("pugua.draw.input.v2")));
  const dialog=$("#ps-gesture-controls"),link=dialog.locator("[data-input-prefs]");
  const gestures=async tab=>{
    await click('#ps-draw-menu [data-do="gestures"]');
    await dialog.locator('[data-category="'+tab+'"]').click();
  };
  const jumpToPrefs=async expected=>{
    assert.equal(await dialog.locator('[data-gesture="stylusOnly"]').count(),0);
    assert.equal(await link.count(),1);
    await link.click();await wait(70);
    assert.ok(await dialog.isHidden());
    assert.ok(await sw.isVisible());assert.equal(await sw.count(),1);
    assert.equal(await sw.getAttribute("aria-checked"),String(expected));
    assert.ok(await sw.evaluate(b=>b===document.activeElement),"input link focuses the single preference");
  };
  await menu();assert.equal(await sw.getAttribute("aria-checked"),"false");
  await gestures("general");
  assert.match(await link.innerText(),/默认使用当前工具绘画/);
  assert.match(await link.innerText(),/橡皮擦/);
  await jumpToPrefs(false);
  assert.equal((await profile()).touch,"eraser");
  await gestures("general");await dialog.locator("[data-reset]").click();
  assert.equal((await profile()).stylusOnly,false,"gesture reset leaves drawing preference alone");
  assert.equal((await profile()).touch,"none");
  assert.equal((await profile()).rotate,true);
  assert.doesNotMatch(await link.innerText(),/橡皮擦/);
  await jumpToPrefs(false);await closeMenu();
  await touchStroke();assert.ok(await inkCount()>200,"finger can draw after a gesture reset");
  await key("Control+z");await wait(100);assert.equal(await inkCount(),0);
  console.log("PASS v2 input profile, single preference link, keyboard focus and independent gesture reset");

  await menu();await sw.click();await gestures("general");
  assert.match(await link.innerText(),/默认平移画布/);
  await jumpToPrefs(true);await closeMenu();
  const fit=async()=>{await click('#ps-draw-bar [data-paint="fit"]');await wait(100)};
  const box=()=>$("#ps-display").boundingBox();
  const label=()=>$("#ps-draw-input").getAttribute("data-input");
  const before=await box();await touchStroke();
  assert.ok((await box()).x-before.x>30,"ordinary finger contact pans when pen-only is restored");
  assert.equal(await inkCount(),0);assert.equal(await label(),"手指平移");
  await fit();await pinch();

  const penStroke=async()=>{
    const r=await box();
    const pen=(type,p)=>session.send("Input.dispatchMouseEvent",{type,x:r.x+r.width*p,y:r.y+r.height*.6,
      pointerType:"pen",button:"left",buttons:type==="mouseReleased"?0:1,force:type==="mouseReleased"?0:.85,clickCount:1});
    await pen("mousePressed",.18);
    for(let i=1;i<=8;i++)await pen("mouseMoved",.18+i*.08);
    await pen("mouseReleased",.82);await wait(100);
  };
  const centerAlpha=()=>ev(()=>document.querySelector("#ps-display").getContext("2d").getImageData(320,264,1,1).data[3]);
  const brush=()=>$('#ps-draw-bar [data-paint="brush"]').getAttribute("aria-pressed");
  await penStroke();const ink=await inkCount(),alpha=await centerAlpha();
  assert.ok(ink>200&&alpha>100,"pen draws a visible stripe");
  await menu();await gestures("eraser");await dialog.locator('[data-gesture="touch"]').click();
  await dialog.locator(".dg-done").click();await wait(60);
  assert.equal((await profile()).stylusOnly,true);assert.equal((await profile()).touch,"eraser");
  const view=await box();await touchStroke();
  assert.deepEqual(await box(),view,"assigned eraser must not pan");
  assert.ok(await inkCount()<ink,"explicit finger eraser removes pixels in pen-only mode");
  assert.ok(await centerAlpha()<alpha,"eraser reduces opacity along the actual pen stroke");
  assert.equal(await label(),"手指绘制");assert.equal(await brush(),"true","finger release restores the brush");
  await key("Control+z");await wait(100);
  assert.equal(await inkCount(),ink);assert.equal(await centerAlpha(),alpha);
  // Start directly on the stripe. A second finger must cancel the tentative
  // erase and promote the first contact to a pinch with no extra undo step.
  await pinch(ink,.6);assert.equal(await centerAlpha(),alpha);assert.equal(await brush(),"true");
  await mouseStroke();assert.ok((await box()).x-view.x>30,"touch assignment does not change mouse pan");
  assert.equal(await inkCount(),ink);await fit();
  await key("Control+z");await wait(110);assert.equal(await inkCount(),0);
  await pinch();assert.equal(await brush(),"true");
  await penStroke();assert.ok(await inkCount()>200,"pen still paints after the touch override and pinch");
  assert.deepEqual(errors,[]);
  console.log("PASS explicit finger erasing, temporary tool restoration, mouse pan, pen input and pinch without stray marks");
}finally{await browser.close()}