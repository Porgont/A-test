// Browser integration tests. Use local self-contained output or an HTTPS
// release. No personal profiles, external fonts or user photographs.
import {resolve,isAbsolute} from "node:path";
import {pathToFileURL} from "node:url";
import assert from "node:assert/strict";
const pw=process.env.PLAYWRIGHT_MODULE||"playwright";
const {chromium,webkit}=await import(isAbsolute(pw)?pathToFileURL(pw).href:pw);
const file=process.argv[2]||"tools-ps.html",url=/^https:/.test(file)?file:pathToFileURL(resolve(file)).href;
export async function workspace(test,{mobile=false}={}){
  const args=["--disable-background-networking"];
  if(process.env.PS_TEST_GPU!=="1")args.push("--disable-gpu");
  if(process.env.PS_NO_WEBGL==="1")args.push("--disable-webgl");
  if(url.startsWith("file:")&&file.endsWith("tools-ps.html"))args.push("--allow-file-access-from-files");
  // The DOM-only cases can also run on WebKit. Pen/touch CDP cases use Edge.
  const browser=process.env.PS_TEST_WEBKIT==="1"?await webkit.launch({headless:true}):
    await chromium.launch({channel:"msedge",headless:true,args});
  try{
    const page=await browser.newPage({viewport:{width:1440,height:900},hasTouch:true,isMobile:mobile,acceptDownloads:true});
    const errors=[];
    page.on("pageerror",e=>{errors.push(e.message);console.log(e.stack?.slice(0,550))});
    page.setDefaultTimeout(10000);
    await page.route(/^https?:/,r=>{
      const target=new URL(r.request().url());
      const own=target.origin===new URL(url).origin;
      const ok=own&&(target.pathname===new URL(url).pathname||/\/assets\/vendor\/(?:libraw|ps-examples)\//.test(target.pathname));
      return ok&&r.request().method()==="GET"?r.continue():r.abort();
    });
    const $=s=>page.locator(s),wait=ms=>page.waitForTimeout(ms),click=s=>$(s).first().click();
    const val=s=>$(s).inputValue(),ev=(fn,arg)=>page.evaluate(fn,arg);
    const go=async(w=1440,h=900)=>{
      await page.setViewportSize({width:w,height:h});
      await page.goto(url,{timeout:70000});await wait(300);
    };
    const mk=async(w=800,h=480)=>{
      await click("#ps-new-btn");await $("#ps-new-w").fill(String(w));await $("#ps-new-h").fill(String(h));
      await click("#ps-new-confirm");await wait(180);
    };
    const drag=async(x,y,X,Y)=>{
      await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(X,Y,{steps:6});await page.mouse.up();await wait(130);
    };
    await test({page,$,wait,click,val,ev,go,mk,drag,errors});
    assert.deepEqual(errors,[]);
  }finally{await browser.close()}
}
