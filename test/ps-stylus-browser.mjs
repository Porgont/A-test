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
  await click("#ps-new-btn");await $("#ps-new-w").fill("640");await $("#ps-new-h").fill("440");await $("#ps-new-bg").selectOption("transparent");await click("#ps-new-confirm");await wait(140);
  await click("#ps-mode-btn");await $('.ps-menu-drop[data-active-menu="mode"] [role="menuitemradio"]').nth(1).click();await wait(280);
  await key("b");await wait(80);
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
  await closeMenu();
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
}finally{await browser.close()}