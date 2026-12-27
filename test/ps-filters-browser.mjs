// Run after building tools-ps.html. Set PLAYWRIGHT_MODULE to playwright/index.mjs if Playwright is installed elsewhere.
import {strict as assert} from "node:assert";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE)).href:"playwright");
const browser=await chromium.launch({channel:"msedge",headless:true});
try{
  const page=await browser.newPage({viewport:{width:1360,height:880}});
  page.setDefaultTimeout(6000);
  const errors=[];
  page.on("pageerror",error=>errors.push(error.message));
  await page.route(/^https?:/,route=>route.abort());
  await page.goto(new URL("../tools-ps.html",import.meta.url).href);
  const $=s=>page.locator(s);
  const field=key=>$('[data-filter-field="'+key+'"]');
  const number=key=>field(key).locator("input[type=number]");
  const choose=(key,value)=>field(key).locator("select").selectOption(String(value));
  const image=async()=>{
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
    return $("#ps-display").evaluate(c=>c.toDataURL());
  };
  async function open(group,name){
    await $('[data-menu="filter"]').click();
    await $('.ps-menu-drop button[aria-haspopup="menu"]').filter({has:page.getByText(group,{exact:true})}).hover();
    await $(".ps-submenu-drop button").filter({hasText:name}).first().click();
    await $("#ps-filter[open]").waitFor();
  }
  // A single embedded smart layer with both flat tones and hard edges. No fixture files or app hooks.
  const project=await page.evaluate(()=>{
    const c=document.createElement("canvas"),W=c.width=224,H=c.height=148,ctx=c.getContext("2d");
    ctx.fillStyle="#838383";ctx.fillRect(0,0,W,H);ctx.fillStyle="#245392";ctx.fillRect(35,22,71,89);
    const data=c.toDataURL(),smart={sourceId:"test-source",matrix:[1,0,0,1,0,0],sourceW:W,sourceH:H,version:1,filters:[]};
    return {format:"pugua-ps-project",version:2,W,H,smartSources:[{id:smart.sourceId,width:W,height:H,version:1,data}],layers:[{id:1,name:"Filter test",data,smart}]};
  });
  await $("#ps-file-open").setInputFiles({name:"filters.pugua-ps.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(project))});
  await $(".ps-layer-item").first().click();
  const base=await image();
  await open("杂色","添加杂色");
  assert.equal(await number("amount").getAttribute("max"),"400");
  await number("amount").fill("12.35");await choose("distribution",1);
  await field("monochromatic").locator("input").check();
  const preview=await image();
  assert.ok(preview!==base,"Noise should change the image");
  await $("#ps-filter-live").uncheck();assert.ok(await image()===base);
  await $("#ps-filter-live").check();assert.ok(await image()===preview);
  await $("#ps-filter-ok").click();assert.ok(await image()===preview,"Noise seed changed on confirmation");
  await $("[data-sf-edit]").first().click();
  assert.equal(await number("amount").inputValue(),"12.35");
  assert.equal(await field("distribution").locator("select").inputValue(),"1");
  assert.ok(await field("monochromatic").locator("input").isChecked());
  await number("amount").fill("24.15");const edited=await image();assert.ok(edited!==preview);
  await $("#ps-filter-ok").click();assert.ok(await image()===edited);
  assert.equal(await $("[data-sf-edit]").count(),1,"Re-edit must replace the original smart filter");
  await page.keyboard.press("Control+f");await $("[data-sf-edit]").nth(1).waitFor({state:"attached"});
  assert.ok(await image()!==edited,"Ctrl+F should add a second smart filter");
  await page.keyboard.press("Control+z");assert.ok(await image()===edited,"Undo should restore the previous smart stack");
  console.log("PASS Noise, preview, apply, smart filter re-edit, repeat and undo");

  await open("锐化","智能锐化");assert.ok(!await number("angle").isVisible());
  await choose("remove",2);await number("angle").fill("45");await number("radius").fill("3.5");
  await $(".ps-filt-tones summary").click();await number("shadowFade").fill("80");
  const sharp=await image();assert.ok(sharp!==edited);
  await number("reduceNoise").fill("95");assert.ok(await image()!==sharp,"Reduce Noise must affect pixels");
  await $("#ps-filter-cancel").click();assert.ok(await image()===edited);
  console.log("PASS Smart Sharpen motion controls, noise reduction and cancel");

  await open("模糊","径向模糊");await choose("method",0);await choose("quality",2);
  await page.setViewportSize({width:390,height:844});
  const canvas=$(".ps-filt-preview canvas");await canvas.hover();const r=await canvas.boundingBox();
  await page.mouse.move(r.x+r.width/2,r.y+r.height/2);await page.mouse.down();
  await page.mouse.move(r.x+r.width*0.25,r.y+r.height*0.72,{steps:4});await page.mouse.up();
  assert.ok(Math.abs(+await number("x").inputValue()-25)<1);
  assert.ok(Math.abs(+await number("y").inputValue()-72)<1);
  assert.ok(await $("#ps-filter-fields").evaluate(e=>e.scrollWidth<=e.clientWidth+1),"Phone dialog overflows horizontally");
  await $("#ps-filter-reset").click();assert.equal(await number("x").inputValue(),"50");
  await page.keyboard.press("Escape");assert.ok(await image()===edited);
  assert.deepEqual(errors,[]);
  console.log("PASS Radial Blur center, mobile layout, reset and Escape");
}finally{
  await browser.close();
}
