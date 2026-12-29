// node test/ps-pen-routing-browser.mjs [path/to/tools-ps.html]
// Pointer packets that CDP cannot express, e.g. a touch-origin mouse or
// an eraser with only button=5. Check committed pixels and navigation.
import {workspace} from "./ps-workspace-page.mjs";
import assert from "node:assert/strict";
await workspace(async({page,$,ev,go,wait,click})=>{
  await page.addInitScript(()=>{
    localStorage.setItem("pugua.ps.autosave.enabled","0");
    localStorage.setItem("pugua.draw.input.v2",JSON.stringify({
      drawHold:false,delays:{pen:.18},pressurePoints:[[0,0],[.4,0],[.95,.95],[1,1]]
    }));
  });
  await go(1310,860);
  await click("#ps-new-btn");await $("#ps-new-w").fill("640");await $("#ps-new-h").fill("460");
  await $("#ps-new-bg").selectOption("transparent");await click("#ps-new-confirm");await wait(130);
  const key=k=>page.keyboard.press(k),display=$("#ps-display");
  const mode=async i=>{
    await click("#ps-mode-btn");
    await $('.ps-menu-drop[data-active-menu="mode"] [role="menuitemradio"]').nth(i).click();
    await wait(220);
  };
  const view=async()=>{
    const r=await display.boundingBox();
    return [r.x,r.y,r.width,r.height].map(Math.round);
  };
  await ev(()=>{
    const surface=document.getElementById("ps-canvas-area"),canvas=document.getElementById("ps-display");
    // Model capture for synthetic IDs only. Real mouse and touch inputs
    // still use the browser's own pointer capture.
    const held=new Set(),set=surface.setPointerCapture.bind(surface),has=surface.hasPointerCapture.bind(surface);
    surface.setPointerCapture=id=>id>=1000?held.add(id):set(id);
    surface.hasPointerCapture=id=>id>=1000?held.has(id):has(id);
    const point=(x,y,p)=>{
      const r=canvas.getBoundingClientRect();
      return {clientX:r.x+x*r.width/canvas.width,clientY:r.y+y*r.height/canvas.height,pressure:p};
    };
    window.probe=(id,type,phase,x,y,p,extra={})=>{
      id+=1000;
      const up=phase==="up"||phase==="cancel"||phase==="lost",move=phase==="move";
      const {coalesced,touchSource,stylus,...detail}=extra;
      const name=phase==="lost"?"lostpointercapture":"pointer"+phase;
      const event=new PointerEvent(name,{bubbles:true,cancelable:true,pointerId:id,isPrimary:true,pointerType:type,
        buttons:up?0:1,button:move?-1:0,...point(x,y,p),...detail});
      // WebKit's PointerEvent constructor can return tiltX=90 for an
      // untilted synthetic mouse. Specify this packet's flat axes directly.
      Object.defineProperties(event,{tiltX:{value:0},tiltY:{value:0}});
      if(stylus)Object.defineProperty(event,"touchType",{value:"stylus"});
      if(touchSource)Object.defineProperty(event,"sourceCapabilities",{value:{firesTouchEvents:true}});
      if(coalesced)Object.defineProperty(event,"getCoalescedEvents",{value:()=>coalesced.map(a=>point(...a))});
      if(phase==="lost")held.delete(id);
      (phase==="lost"?surface:canvas).dispatchEvent(event);
      if(up)held.delete(id);
    };
  });
  const send=(...args)=>ev(args=>window.probe(...args),args);
  const widths=(y,xs=[100,200,300,400,500])=>ev(({y,xs})=>{
    const ctx=document.getElementById("ps-display").getContext("2d");
    return xs.map(x=>{
      const d=ctx.getImageData(x,y-22,1,44).data;
      let n=0;for(let i=3;i<d.length;i+=4)if(d[i]>20)n++;return n;
    });
  },{y,xs});
  const stripe=async(y,type="pen",p=.93,detail={})=>{
    await send(1,type,"down",70,y,p,detail);
    for(let x=100;x<=550;x+=30)await send(1,type,"move",x,y,p,{...detail,button:-1});
    await send(1,type,"up",550,y,0,{...detail,buttons:0});await wait(90);
  };
  const blank=async y=>assert.deepEqual(await widths(y),[0,0,0,0,0],"unexpected ink at y="+y);
  const full=async y=>assert.ok((await widths(y)).every(n=>n>0),"missing ink at y="+y);
  const undo=async()=>{await key("Control+z");await wait(105)};

  await key("b");
  await send(2,"pen","down",70,55,.9);
  await send(2,"pen","move",450,100,.5,{coalesced:[[175,55,.9],[290,55,.9],[430,55,.9]]});
  await send(2,"pen","up",510,130,0);await wait(90);
  assert.ok((await widths(55,[100,200,300,400])).every(n=>n>5));
  assert.deepEqual(await widths(96,[448]),[0],"the display-aligned parent is not an extra packet");
  await undo();await blank(55);
  await stripe(125);await full(125);
  await stripe(125,"mouse",.5,{button:5,buttons:1});await blank(125);
  await undo();await full(125);
  await key("Shift+b");await wait(80);
  await send(3,"pen","down",70,55,.9);await send(3,"pen","move",310,55,.9);
  await send(3,"pen","move",510,55,0,{buttons:0});await send(3,"pen","up",510,55,0);await wait(90);
  const pencil=await widths(55);
  assert.ok(pencil[1]>0&&pencil[3]===0&&pencil[4]===0,"hover extended a pencil stroke");
  await key("b");await wait(80);
  await send(4,"pen","down",70,185,.8);await send(4,"pen","move",350,185,.8);
  await ev(()=>{for(const name of ["pagehide","pageshow"])window.dispatchEvent(new PageTransitionEvent(name,{persisted:true}))});
  await wait(80);await blank(185);
  const r=await display.boundingBox();
  await page.mouse.move(r.x+r.width*.12,r.y+r.height*185/460);await page.mouse.down();
  await page.mouse.move(r.x+r.width*.85,r.y+r.height*185/460,{steps:8});await page.mouse.up();await wait(110);
  await full(185);await undo();await blank(185);
  console.log("PASS raw coalesced packets, eraser button, pencil hover, page suspension and mouse recovery");

  await mode(1);
  const original=await view(),rect=await display.boundingBox();
  await page.mouse.move(rect.x+190,rect.y+345);await page.mouse.down();
  await page.mouse.move(rect.x+280,rect.y+345,{steps:5});await page.mouse.up();await wait(100);
  assert.ok((await view())[0]>original[0]+60,"native mouse must pan in pen-only mode");
  await blank(230);await click('#ps-draw-bar [data-paint="fit"]');await wait(130);
  await stripe(125,"mouse",.5,{button:5,buttons:1});await blank(125);
  await undo();await full(125);
  await send(5,"mouse","down",70,125,.5);await send(5,"mouse","move",130,125,.5);await wait(70);
  assert.ok((await view())[0]>original[0]+30,"ordinary mouse must pan");
  await send(5,"mouse","move",430,125,.5,{buttons:32});await send(5,"mouse","up",430,125,0,{button:5});await wait(100);
  assert.deepEqual(await widths(125,[120,220,320]),[0,0,0],"late eraser bit must erase");
  assert.deepEqual(await view(),original);
  await undo();await full(125);
  await send(6,"mouse","down",70,235,.5,{touchSource:true});
  await send(6,"mouse","move",270,235,.5,{touchSource:true,coalesced:[[120,235,.8],[200,235,.6],[270,235,.85]]});
  await send(6,"mouse","up",270,235,0,{touchSource:true});await wait(100);
  await blank(235);assert.ok((await view())[0]>original[0]+80,"touch-origin mouse must pan");
  await click('#ps-draw-bar [data-paint="fit"]');await wait(130);
  await send(7,"touch","down",70,285,.9,{stylus:true});
  await send(7,"touch","move",330,285,.9,{stylus:true});
  await send(8,"touch","down",370,340,.7);
  await send(7,"touch","move",520,285,.9,{stylus:true});
  await send(7,"touch","up",520,285,0,{stylus:true});await send(8,"touch","up",370,340,0);await wait(100);
  await full(285);assert.deepEqual(await view(),original);
  console.log("PASS temporary eraser, late eraser promotion, touch-source guard and touch stylus with a second finger");

  await send(9,"pen","down",70,345,.9);
  for(let x=100;x<=550;x+=15)await send(9,"pen","move",x,345,x<200||x>410?.9:.2);
  await send(9,"pen","up",550,345,0);await wait(90);
  const w=await widths(345);
  assert.ok(w[0]>w[2]*2&&w[4]>w[2]*2,"zero on pressure curve should narrow the stroke "+w);
  for(const end of ["cancel","lost"]){
    await send(10,"pen","down",70,405,.82);await send(10,"pen","move",360,405,.82);
    await send(10,"pen",end,360,405,0);await wait(70);await blank(405);
  }
  await send(10,"mouse","down",70,405,.5);await send(10,"mouse","move",120,405,.5);await wait(80);
  await send(10,"mouse","move",520,405,.9);await wait(320);
  assert.ok(await $("#ps-draw-quick").isHidden(),"a delayed pen already moved past the hold threshold");
  await send(10,"mouse","up",520,405,0);await wait(100);
  await full(405);assert.deepEqual(await view(),original);
  await click('#ps-draw-bar [data-paint="menu"]');await click('#ps-draw-menu [data-draw-tab="prefs"]');
  await click('#ps-draw-menu [data-do="gestures"]');
  await click('#ps-gesture-controls [data-category="eraser"]');await click('#ps-gesture-controls [data-gesture="pen"]');
  await click("#ps-gesture-controls .dg-done");await wait(90);
  assert.ok(await $("#ps-app.is-drawing").isVisible());
  await send(11,"mouse","down",70,285,.5);await send(11,"mouse","move",530,285,.86);
  await send(11,"mouse","up",530,285,0);await wait(100);
  await blank(285);assert.equal(await $('#ps-draw-bar [data-paint="brush"]').getAttribute("aria-pressed"),"true");
  await undo();await full(285);
  await mode(0);await undo();await blank(405);await full(345);
  await undo();await blank(345);await full(285);
  console.log("PASS pressure curve",w,"cancel, lost capture, delayed pen, tool assignment and cross-mode undo");
});
