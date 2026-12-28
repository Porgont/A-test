// Run with node test/ps-recent-pen-browser.mjs using the same Playwright setup as ps-stylus-browser.mjs.
import assert from "node:assert/strict";
import {pathToFileURL} from "node:url";
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:"playwright");
const browser=await chromium.launch({channel:"msedge",headless:true,args:["--disable-background-networking"]});
const page=await browser.newPage({viewport:{width:1320,height:850}});
page.setDefaultTimeout(6000);
const url=new URL("../tools-ps.html",import.meta.url).href;
const $=s=>page.locator(s),click=s=>$(s).first().click(),key=k=>page.keyboard.press(k);
const errors=[];
page.on("pageerror",e=>{errors.push(e.message);console.log("error",e.stack?.slice(0,340))});
await page.route(/^https?:/,r=>r.abort());
const createBlank=async w=>{
  await click("#ps-new-btn");await $("#ps-new-w").fill(String(w));await $("#ps-new-h").fill("420");
  await $("#ps-new-bg").selectOption("transparent");await click("#ps-new-confirm");await page.waitForTimeout(120);
  await key("b");
};
const widthAt=async(x,y)=>page.evaluate(([x,y])=>{
  const c=document.getElementById("ps-display"),d=c.getContext("2d").getImageData(x,y-45,1,90).data;
  let n=0;for(let i=3;i<d.length;i+=4)if(d[i]>25)n++;
  return n;
},[x,y]);
const records=()=>page.evaluate(()=>JSON.parse(localStorage.getItem("ps-recent-items-v1")||"[]"));
const mode=async i=>{
  await click("#ps-mode-btn");
  await $('.ps-menu-drop[data-active-menu="mode"] [role=menuitemradio]').nth(i).click();await page.waitForTimeout(200);
};
// Simulate drivers emitting mouse packets with pen pressure, including delayed recognition.
const line=async(y,type="mouse",start=.15,merged=false,fixed=false)=>page.evaluate(({y,type,start,merged,fixed})=>{
  const c=document.getElementById("ps-display"),r=c.getBoundingClientRect();
  const surface=document.getElementById("ps-canvas-area");
  const original=surface.setPointerCapture;
  surface.setPointerCapture=()=>{};
  try{
    const point=(x,p)=>({clientX:r.x+x*r.width/c.width,clientY:r.y+y*r.height/c.height,pressure:p});
    function send(name,x,p){
      const down=name==="pointerdown",up=name==="pointerup";
      const event=new PointerEvent(name,{...point(x,p),bubbles:true,cancelable:true,pointerId:56,pointerType:type,isPrimary:true,button:down||up?0:-1,buttons:up?0:1});
      if(merged&&!up&&!down){
        Object.defineProperty(event,"getCoalescedEvents",{value:()=>[point(x-6,p),point(x-3,p),point(x,p)]});
      }
      c.dispatchEvent(event);
    }
    send("pointerdown",80,start);
    for(let i=1;i<=48;i++)send("pointermove",80+i*10,fixed?.5:i<24?.15:.94);
    send("pointerup",560,0);
  }finally{surface.setPointerCapture=original}
},{y,type,start,merged,fixed});
const inputEvidence=async y=>{await page.waitForTimeout(85);return [await widthAt(210,y),await widthAt(476,y)]};

try{
  await page.goto(url);
  await $("#ps-mode-tour").waitFor();
  assert.equal(await $("#ps-recent-auto").isChecked(),false);
  await click("#ps-mode-btn");
  await page.waitForFunction(()=>document.getElementById("ps-tour-step")?.textContent==="2 / 2");
  await click("#ps-mode-tour [data-next]");
  await click("#ps-home-guide");
  for(const [id,expected] of [["drawing","drawing"],["photo","photo"],["standard","start"]]){
    await click('[data-guide-mode="'+id+'"]');
    assert.equal(await $('#ps-guide-nav [aria-selected="true"]').getAttribute("data-guide-page"),expected);
  }
  await click("#ps-guide-close");
  await createBlank(640);await line(80,"pen");
  const [narrow,wide]=await inputEvidence(80);
  assert(narrow>0&&wide>2*narrow);
  page.on("dialog",d=>d.accept());
  await click(".ps-doc-close");
  assert.equal((await records()).length,0,"default should not save an unsaved new document");
  await click("#ps-recent-auto");await createBlank(640);
  await line(168,"mouse",.15,true);
  const a=await inputEvidence(168);assert(a[0]>0&&a[1]>a[0]*2,"normal pressure");
  await mode(1);
  const view=await $("#ps-display").boundingBox();
  await line(270,"mouse",.5,true);
  const b=await inputEvidence(270);assert(b[0]>0&&b[1]>b[0]*2,"drawing pressure");
  assert.deepEqual(await $("#ps-display").boundingBox(),view);
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem("ps-recent-items-v1")||"[]")[0]?.draft);
  assert((await records())[0].thumb.startsWith("data:image/"));
  await page.reload();
  await click(".ps-recent-card");
  await $("#ps-app.is-drawing").waitFor();
  assert.equal(await $("#ps-mode-tour").count(),0,"dismissed tour stays dismissed");
  assert.deepEqual(await inputEvidence(168),a);assert.deepEqual(await inputEvidence(270),b);
  console.log("PASS mode spotlight, three guide chapters, opt-in local restore, variable widths",a,b);
  await click('#ps-draw-bar [data-paint="menu"]');await click('#ps-draw-menu [data-draw-tab="prefs"]');
  await click('#ps-draw-menu [data-switch="tabletMouse"]');
  await key("Escape");await page.waitForTimeout(100);
  await line(340,"mouse",.5,false,true);assert(await widthAt(210,340)>0);
  await mode(0);await key("Control+z");await click(".ps-doc-close");
  await page.waitForFunction(()=>document.getElementById("ps-app").classList.contains("is-empty"));
  await click(".ps-recent-card");
  await page.waitForFunction(()=>document.getElementById("ps-display").width===640&&!document.querySelector(".ps-app.is-empty"));
  assert.equal(await widthAt(210,340),0,"immediate close after undo saves restored version");
  assert.deepEqual(await inputEvidence(168),a);
  await click(".ps-doc-close");await click(".ps-recent-remove");
  await page.waitForFunction(()=>!document.querySelector(".ps-recent-card"));
  await page.reload();assert.equal((await records()).length,0);
  assert.deepEqual(errors,[]);
  console.log("PASS quick close, undo, remove, reload");
}finally{await browser.close()}
