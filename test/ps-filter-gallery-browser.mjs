// Public editor controls only. A generated high-contrast pattern makes
// both chroma-only changes and geometry changes visible to the comparison.
import assert from "node:assert/strict";
import {workspace} from "./ps-workspace-page.mjs";
await workspace(async({page,$,ev,go,wait,click})=>{
  await go(1440,940);
  const data=await ev(()=>{
    const c=document.createElement("canvas");c.width=288;c.height=192;
    const p=c.getContext("2d"),g=p.createLinearGradient(0,0,288,192);
    g.addColorStop(0,"red");g.addColorStop(.3,"gold");g.addColorStop(1,"blue");
    p.fillStyle=g;p.fillRect(0,0,288,192);p.fillStyle="magenta";p.fillRect(25,45,80,65);
    p.fillStyle="#111";p.fillRect(127,62,45,81);p.fillStyle="#eee";p.fillRect(161,13,41,150);
    for(let x=0;x<288;x+=7){p.fillStyle=x%2?"#29f":"#252";p.fillRect(x,119+x%13,4,23)}
    return c.toDataURL().split(",")[1];
  });
  await $("#ps-file-open").setInputFiles({name:"gallery.png",mimeType:"image/png",buffer:Buffer.from(data,"base64")});
  await page.waitForFunction(()=>document.querySelector("#ps-display").width===288);
  await $(".ps-layer-item").first().click();
  const hash=async()=>ev(async()=>{
    await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
    const c=document.querySelector("#ps-display"),v=c.getContext("2d").getImageData(0,0,c.width,c.height).data;
    let h=123;for(let i=0;i<v.length;i++)h=Math.imul(h^v[i],16777619);
    return h>>>0;
  });
  const menu=()=>click('[data-menu="filter"]');
  const item=name=>$(".ps-menu-drop button").filter({has:page.getByText(name,{exact:true})});
  const choose=kind=>click('[data-filter-kind="'+kind+'"]');
  const group=name=>$(".ps-gallery-browser select").selectOption(name);
  const number=key=>$('[data-filter-field="'+key+'"] input[type=number]');
  const open=async()=>{await menu();await item("滤镜库…").click();await $("#ps-filter.ps-filter-gallery[open]").waitFor()};
  const checkFields=async()=>{
    const spaces=await $(".ps-gallery-browser :is(input,select)").evaluateAll(list=>list.map(el=>{
      const s=getComputedStyle(el);
      return (el.clientHeight-parseFloat(s.paddingTop)-parseFloat(s.paddingBottom))/parseFloat(s.fontSize);
    }));
    assert.equal(spaces.length,2);
    assert.ok(spaces.every(r=>r>=1.2),"Gallery group and search fields must fit a full line: "+spaces);
  };
  const base=await hash();
  await menu();
  const labels=await $(".ps-menu-drop button[aria-haspopup=menu] .m-left").allTextContents();
  const order=["风格化","模糊","模糊画廊","扭曲","锐化","视频","像素化","渲染","杂色","其它"];
  assert.deepEqual(labels.filter(n=>order.includes(n)),order);
  assert.ok(await item("Neural Filters…").isDisabled());
  await item("滤镜库…").click();
  await $("#ps-filter.ps-filter-gallery[open]").waitFor();
  await checkFields();
  assert.notEqual(await hash(),base,"Initial gallery preview");
  await number("levels").fill("3");const woodcut=await hash();
  await group("stylize");await choose("oilPaint");
  await number("radius").fill("7");
  const oil=await hash();assert.notEqual(oil,woodcut);
  await group("artistic");await choose("cutout");assert.equal(await number("levels").inputValue(),"3");
  assert.equal(await hash(),woodcut,"Switching previews must not bake the previous filter in");
  await $("#ps-filter-live").uncheck();assert.equal(await hash(),base);
  await $("#ps-filter-live").check();assert.equal(await hash(),woodcut);
  await $("#ps-filter-cancel").click();assert.equal(await hash(),base);
  console.log("PASS filter menu, gallery controls, preview switching, compare and cancel");

  await open();
  await $(".ps-gallery-browser input[type=search]").fill("光圈模糊");
  await choose("irisBlur");await number("radius").fill("18");
  const iris=await hash();assert.notEqual(iris,base);
  await click("#ps-filter-ok");assert.equal(await hash(),iris,"Raster apply");
  await page.keyboard.press("Control+Alt+f");assert.notEqual(await hash(),iris,"Repeat filter");
  await page.keyboard.press("Control+z");assert.equal(await hash(),iris);
  await page.keyboard.press("Control+z");assert.equal(await hash(),base);
  await menu();await item("转换为智能滤镜").click();
  await open();await group("pixelate");await choose("crystallize");await number("size").fill("16");
  const cells=await hash();assert.notEqual(cells,base);
  await click("#ps-filter-ok");assert.equal(await hash(),cells);
  assert.equal(await $("[data-sf-edit]").count(),1);
  await click("[data-sf-edit]");assert.equal(await number("size").inputValue(),"16");
  await number("size").fill("24");const edited=await hash();assert.notEqual(edited,cells);
  await click("#ps-filter-ok");assert.equal(await hash(),edited);
  assert.equal(await $("[data-sf-edit]").count(),1);
  console.log("PASS raster apply, Alt+Ctrl+F, undo, smart apply and re-edit");

  await open();
  await group("video");await choose("deinterlace");assert.notEqual(await hash(),edited);
  await page.setViewportSize({width:390,height:844});await wait(160);
  assert.ok(await $("#ps-filter-fields").evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await checkFields();
  await group("other");await choose("customKernel");
  assert.equal(await $(".ps-gallery-kernel input[type=number]").count(),9);
  await page.keyboard.press("Escape");assert.equal(await hash(),edited);
  console.log("PASS responsive gallery, deinterlace, custom matrix and Escape");
});
