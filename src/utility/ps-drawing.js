/* Optional pen-first workspace. Reuses the editor's document, view, undo stack,
   active tool and layers. The pointer gate is installed only for this mode. */
function createPsDrawingMode(api){
  const $=id=>document.getElementById(id),app=$("ps-app"),surface=$("ps-canvas-area"),brush=api.brushes;
  const clamp=(n,l,h)=>Math.min(h,Math.max(l,n));
  const paths={
    gallery:"M3 4h18v16H3zM3 17l5-5 4 4 3-3 6 5M16 8h.01",
    menu:"M20 3l-4 4-3-3 4-3a6 6 0 0 0-8 7L2.8 15a3 3 0 0 0 4.2 4.2l7-6.2a6 6 0 0 0 6-10Zm-15 14h.01",
    adjust:"M3 18l11-11 3 3-11 11-3-3Zm8-8 3 3M6 3v5M3.5 5.5h5M19 14v5M16.5 16.5h5M18 2v3M16.5 3.5h3",
    lasso:"M19 4H9a4 4 0 0 0-4 4c0 5 14 3 14 8a4 4 0 0 1-4 4H5m3-4h8M8 8h8",
    canvas:"M3 3h18v18H3zM7 8q6-8 5 4t5 4",
    video:"M6 3l14 9-14 9z",prefs:"M8 6h8a6 6 0 0 1 0 12H8A6 6 0 0 1 8 6zm8 3a3 3 0 1 1 0 6 3 3 0 1 1 0-6",
    move:"M4 3l16 10-8 1-4 7z",
    more:"M4 12h.01M12 12h.01M20 12h.01",fit:"M3 9V4h5m8 0h5v5m0 6v5h-5m-8 0H3v-5M7 8h10v8H7z",
    brush:"M9 12C13 7 20 2 21 3s-4 9-8 12m-4-3 4 3c-1 5-5 6-11 5 5-1 1-7 7-8ZM12 9l4 3",
    pencil:"M4 16 17 3q1-1 2 0l2 2q1 1 0 2L8 20l-6 2ZM4 16l4 4M15 5l4 4M6 18l11-11",
    mixer:"M8 21c-2-4-6-6-6-8s2-2 4 0l2 1V5a1.5 1.5 0 0 1 3 0v6-8a1.5 1.5 0 0 1 3 0v8-6a1.5 1.5 0 0 1 3 0v7-4a1.5 1.5 0 0 1 3 0v7c0 3-2 5-2 6",
    eraser:"M3 13 13 3q1-1 2 0l6 6q1 1 0 2L11 21H8l-5-5q-1-2 0-3M7 9l8 8m-4 4h10",
    layers:"M6 3h14q1 0 1 1v11q0 1-1 1H9q-1 0-1-1V4q0-1 1-1M4 8H3q-1 0-1 1v11q0 1 1 1h11q1 0 1-1v-1",
    color:"M12 2a10 10 0 1 1 0 20 10 10 0 1 1 0-20",plus:"M5 12h14M12 5v14",close:"M6 6l12 12M6 18 18 6",
    eyedropper:"M14 8 5 17l-1 4 4-1 9-9m-6-6 8 8M14 7l4-4a2 2 0 0 1 3 3l-4 4",
    undo:"M9 5 3 11l6 6M3 11h11q7 0 7 8",redo:"M15 5l6 6-6 6m6-6H10q-7 0-7 8",
    side:"M4 4h16v16H4zM9 4v16M15 10l2 2-2 2",export:"M12 4v11m-4-7 4-4 4 4M5 13v7h14v-7",
    settings:"M4 4h16v16H4zM7 8h10M7 12h10M7 16h10m-6-2v4m3-8v4m-4-8v4",swap:"M4 8h16l-4-4m4 12H4l4 4",
    mirror:"M12 2v20M9 10C-3-7 0 12 8 13c-7 1-6 13 1 3m6-6c12-17 9 2 1 3 7 1 6 13-1 3",
    help:"M12 2a10 10 0 1 1 0 20 10 10 0 1 1 0-20M9 9a3 3 0 1 1 4 3q-1 0-1 2m0 3h.01",
    modify:"M8 3h8a5 5 0 0 1 5 5v8a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5V8a5 5 0 0 1 5-5Z",zoom:"M7 9l5 5 5-5",pressure:"M4 19l2-6 12-11 4 4-12 11zM7 12l4 4M15 21h6"
  };
  const svg=(k)=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[k]+'"/></svg>';
  const btn=(k,title,label="",art=k)=>'<button type="button" title="'+title+'" aria-label="'+title+'" data-paint="'+k+'">'+svg(art)+(label?'<span>'+label+'</span>':"")+'</button>';
  const root=$("ps-draw-space"),head=$("ps-draw-bar"),rail=$("ps-draw-rail"),tools=$("ps-draw-menu"),picker=$("ps-draw-picker");
  const params=$("ps-draw-params"),gallery=$("ps-draw-gallery");
  let expanded=0,details=false,lastPenTool="brush";
  const actions={brush:"画笔",pencil:"铅笔",mixer:"混合器画笔",eraser:"橡皮擦"};
  const pref="pugua-draw-layout-v1";
  let right=false,history=[],previous=null,activePanel="",sampling=false,enterAfterCreate=false,toolBefore="",strokeDown=false;
  const on=()=>previous!==null;
  try{const s=JSON.parse(localStorage.getItem(pref));right=s?.right===true;history=Array.isArray(s?.colors)?s.colors.filter(c=>/^#[\da-f]{6}$/i.test(c)).slice(0,12):[]}catch{}
  const remember=()=>{try{localStorage.setItem(pref,JSON.stringify({right,colors:history}))}catch{}};
  const control=(k,label)=>'<div role="slider" tabindex="0" aria-orientation="vertical" aria-label="'+label+'" title="'+label+'" class="draw-slider" data-slider="'+k+'"><div class="draw-track"><i></i></div><output></output></div>';
  head.innerHTML=btn("gallery","图库","图库")+btn("menu","绘画操作")+btn("adjust","滤镜")+btn("lasso","选区工具")+btn("move","变换工具")+
    '<div class="draw-caption"><button type="button" data-paint="fit" title="适合屏幕" aria-label="适合屏幕">'+svg("more")+'<b id="ps-draw-doc"></b><span id="ps-draw-zoom"></span></button></div>'+
    Object.entries(actions).map(([k,title])=>btn(k,title)).join("")+btn("layers","图层")+btn("color","颜色");
  rail.innerHTML=control("size","笔刷大小")+btn("modify","侧栏快捷键")+control("opacity","不透明度")+
    '<i></i>'+btn("undo","撤销")+btn("redo","重做")+'<div class="draw-bubble" hidden><b></b><span><canvas width="1" height="1" aria-hidden="true"></canvas></span><small></small></div>';
  $("ps-draw-layer-header").innerHTML='<strong>图层</strong>'+btn("details","更多图层操作","","more")+btn("plus","新建图层")+btn("close","关闭图层");
  $("ps-draw-info").innerHTML='<span id="ps-draw-input">'+svg("pressure")+'<b>仅限笔输入</b><i></i></span><button type="button" data-paint="layers" title="当前图层"></button>'+btn("plus","新建图层");
  picker.innerHTML='<div class="draw-panel-title"><strong>颜色</strong>'+btn("swap","交换前景色和背景色")+btn("close","关闭颜色")+'</div>'+
    '<div id="ps-draw-wheel" aria-label="色相"><i></i><div id="ps-draw-sv" aria-label="饱和度与亮度"><i></i></div></div>'+
    '<div class="draw-hex"><i></i><input type="text" id="ps-draw-hex" aria-label="十六进制色值" maxlength="7" spellcheck="false">'+btn("keep","保存色板","存为色板","plus")+'</div>'+
    '<div class="draw-history" aria-label="颜色历史"></div>';
  const {prefs,save}=psDrawPreferences();
  const stylusOnly=()=>prefs.stylusOnly!==false;
  let editPointer=null,rapidTimeout=0,rapidTick=0,lastPenAt=0;
  const ui={app,root,tools,rail,svg,run,sync,closeAll,on,save,btn,fit:api.fit,refit:api.refit,
    right:()=>right,busy:()=>strokeDown||!!editPointer,
    showInputPrefs:()=>{
      showPanel("menu","prefs");
      tools.querySelector('[data-switch="stylusOnly"]')?.focus({preventScroll:true});
    },
    showShortcuts:()=>{showPanel("menu");extra.shortcuts()},resume:()=>api.tool(lastPenTool)};
  const context=createPsDrawTools(ui,api.art,prefs);
  const extra=createPsDrawActions(ui,api.art,prefs,context);
  // The side key and the stylus have independent pointer lifetimes. A held
  // tool must survive releasing the key mid-stroke, but never the next stroke.
  const modify=rail.querySelector('[data-paint="modify"]');
  const quick=document.createElement("div");
  quick.id="ps-draw-quick";quick.className="draw-pop";quick.hidden=true;
  quick.setAttribute("role","group");quick.setAttribute("aria-label","快捷菜单");
  root.append(quick);
  root.insertAdjacentHTML("beforeend",btn("exitFull","退出全屏","","fit"));
  let held=null,restoreTool="",pickOnce=false,lastTap=0,tapTimer=0,autoTimer=0;
  let hover=null,nativeRoll=0,rollTime=0,contactRoll=null,temporaryAssist=false,pencilSuspended=false;
  const assistedLayers=new Set();
  function syncModifier(){
    const label=[prefs.modifyTap,prefs.modifyDouble,prefs.modifyHold,prefs.modifyTouch,prefs.modifyPen].map(key=>psDrawCommands[key]).join(" / ");
    modify.title=label;modify.setAttribute("aria-label",label);
    modify.setAttribute("aria-pressed",String(!!held||sampling||pickOnce));
    modify.setAttribute("aria-expanded",String(!quick.hidden));
  }
  function showQuick(here,kind){
    if(!quick.hidden&&quick.dataset.kind===kind){quick.hidden=true;syncModifier();return}
    closeAll();api.hideCursor();
    const clipboard=kind==="clipboard",tools=kind==="quickTools";
    const s=api.get(),keys=clipboard?["cut","copy","copyAll","paste"]:
      tools?["brush","eraser","mixer","eyedropper","pencil","lasso"]:prefs.quickSets[prefs.quickIndex];
    quick.dataset.kind=kind;
    quick.classList.toggle("is-clipboard",clipboard);
    quick.setAttribute("aria-label",psDrawCommands[kind]);
    quick.innerHTML=keys.map((k,i)=>{
      const disabled=k==="none"||k==="undo"&&!s.canUndo||k==="redo"&&!s.canRedo;
      return '<button type="button" data-slot="'+i+'" data-quick="'+k+'"'+(disabled?" disabled":"")+'>'+psDrawCommands[k]+'</button>';
    }).join("")+(clipboard?"":tools?'<button type="button" data-quick="library">画笔库</button>':
      '<button type="button" data-paint="customize" aria-label="自定义速选菜单">速选菜单 '+(prefs.quickIndex+1)+'</button>');
    quick.hidden=false;
    const area=app.getBoundingClientRect(),b=surface.getBoundingClientRect();
    const w=quick.offsetWidth,h=quick.offsetHeight;
    const left=(here?.x??(b.left+b.width/2))-area.left-w/2,top=(here?.y??(b.top+b.height/2))-area.top-h/2;
    quick.style.left=clamp(left,6,Math.max(6,area.width-w-6))+"px";
    quick.style.top=clamp(top,Math.max(6,b.top-area.top+2),Math.max(6,area.height-h-6))+"px";
    syncModifier();
  }
  function hideAuto(){
    clearTimeout(autoTimer);app.classList.remove("draw-auto-full");
  }
  function fullScreen(value){
    hideAuto();closeAll();
    const w=surface.clientWidth,h=surface.clientHeight;
    app.classList.toggle("draw-full",value);
    api.recenter(w,h);
  }
  function restoreModified(){
    if(strokeDown||held)return;
    temporaryAssist=false;
    if(!restoreTool)return;
    const old=restoreTool;restoreTool="";
    if(on()){api.tool(old);sync()}
  }
  function shortcut(k,temporary=false,here=null){
    if(!on()||ui.busy()||!k||k==="none")return;
    if(k==="quick"||k==="quickTools"||k==="clipboard"){showQuick(here,k);return}
    closeAll();
    if(k==="pick"){
      if(!context.finish())return;
      if(here){api.pick(here.x,here.y);pickOnce=false;sync();return}
      pickOnce=!pickOnce;syncModifier();return;
    }
    pickOnce=false;
    if(k==="assist"){
      if(!context.finish())return;
      if(temporary){temporaryAssist=true;return}
      const id=api.get().layerId;if(!id)return;
      if(assistedLayers.has(id))assistedLayers.delete(id);else assistedLayers.add(id);
      api.toast(assistedLayers.has(id)?"已开启辅助绘图 · 水平与垂直":"已关闭辅助绘图");sync();return;
    }
    if(k==="switchEraser"){
      if(!context.finish())return;
      const from=sampling?toolBefore:api.get().tool;sampling=false;
      api.tool(from==="eraser"?"brush":"eraser");sync();return;
    }
    if(k==="fullscreen"){fullScreen(!app.classList.contains("draw-full"));return}
    if(["flipH","flipV","clearLayer","merge","copy","copyAll","paste","cut","shape"].includes(k)){
      if(!context.finish())return;
      if(k==="flipH"||k==="flipV")api.art.flip(k==="flipH");
      else if(k==="copy"||k==="copyAll")api.art.copy(k==="copyAll");
      else if(k==="cut")api.art.cut();
      else if(k==="paste")extra.paste().catch(err=>api.toast(err.message||"无法粘贴"));
      else if(k==="shape")api.shape(false);
      else if(k==="clearLayer")api.clearLayer();
      else api.merge();
      sync();return;
    }
    if(temporary&&(actions[k]||k==="eyedropper")){
      if(!context.finish())return;
      restoreTool=sampling?toolBefore:api.get().tool;
      sampling=false;api.tool(k);sync();return;
    }
    run(k);
  }
  function tapModifier(){
    const now=performance.now(),key=prefs.modifyTap;
    if(prefs.modifyDouble!=="none"&&lastTap&&now-lastTap<310){
      clearTimeout(tapTimer);lastTap=0;
      if(sampling)run("eyedropper");
      shortcut(prefs.modifyDouble);return;
    }
    lastTap=now;
    // Sampling can be armed immediately. Defer any irreversible single tap
    // until the double-tap interval is over.
    if(key==="eyedropper"||prefs.modifyDouble==="none")shortcut(key);
    else tapTimer=setTimeout(()=>{lastTap=0;shortcut(key)},310);
  }
  function startShortcut(press,key){
    if(!press||press.used)return;
    clearTimeout(press.timer);press.used=true;press.key=key;
    shortcut(key,true);
  }
  function finishShortcut(e){
    if(!held||e&&held.id!==e.pointerId)return;
    const h=held;held=null;clearTimeout(h.timer);
    if(h.key==="pick")pickOnce=false;
    if(e?.type==="pointerup"&&!h.used)tapModifier();
    restoreModified();syncModifier();
  }
  function bindModifier(){
    modify.oncontextmenu=e=>e.preventDefault();
    modify.onpointerdown=e=>{
      if(e.button!==0||held||ui.busy())return;
      e.preventDefault();e.stopPropagation();
      modify.setPointerCapture(e.pointerId);
      const h=held={id:e.pointerId,used:false};
      h.timer=setTimeout(()=>{if(held===h&&prefs.modifyHold!=="none")startShortcut(h,prefs.modifyHold)},440);
      syncModifier();
    };
    for(const name of ["pointerup","pointercancel","lostpointercapture"])modify.addEventListener(name,finishShortcut);
    modify.onclick=e=>{e.stopPropagation();if(!e.detail&&!e.pointerType&&!held)shortcut(prefs.modifyTap)};
    quick.onclick=e=>{
      const b=e.target.closest("button");if(!b||b.disabled)return;
      e.stopPropagation();quick.hidden=true;syncModifier();
      if(b.dataset.paint==="customize"){showPanel("menu");extra.shortcuts(true)}
      if(b.dataset.quick)shortcut(b.dataset.quick);
    };
  }
  function nativePencil(e){
    if(!on()||pencilSuspended||document.hidden)return;
    const d=e.detail||{},kind=d.kind;
    // Hover may end immediately before or after the tip contacts the glass.
    // Keep the last pose for that hand-off, then hold it for the entire
    // stroke. A stationary barrel does not generate continuous roll events.
    if(kind==="leave"){hover=null;if(!strokeDown)api.hideCursor();return}
    // A press-and-hold rolls back the provisional stroke but still owns the
    // pointer until lift. Barrel commands must not replace its menu or sample.
    const interacting=ui.busy()||captured||nav.size||held;
    if(kind==="hover"&&interacting)return;
    const now=performance.now();
    if(Number.isFinite(d.roll)){
      nativeRoll=(d.roll%360+360)%360;rollTime=now;
      if(kind==="roll"&&strokeDown&&!finger)contactRoll=nativeRoll;
    }
    const p=Number.isFinite(d.u)&&Number.isFinite(d.v)?{x:innerWidth*d.u,y:innerHeight*d.v,at:now}:null;
    if(kind==="hover"){
      if(!p)return;
      hover=p;api.hover(p.x,p.y,nativeRoll);return;
    }
    if(!["doubleTap","squeeze"].includes(kind)||interacting||document.querySelector("dialog[open]"))return;
    const at=p||(hover&&now-hover.at<900?hover:null);
    shortcut(prefs[kind],false,at);
  }
  function modifyCanvasDown(e){
    if(held&&!held.used)startShortcut(held,psPenInput.is(e)?prefs.modifyPen:prefs.modifyTouch);
    if(!quick.hidden){quick.hidden=true;syncModifier();return true}
    if(pickOnce){
      api.pick(e.clientX,e.clientY);pickOnce=false;sync();return true;
    }
    return false;
  }
  let inputAt=0,lastReading=null;
  function resetInput(){
    const read=$("ps-draw-input");if(!read)return;
    const label=stylusOnly()?(prefs.tabletMouse?"数位板兼容模式":"仅限笔输入"):"手指 / 鼠标可绘制";
    read.dataset.input=label;read.querySelector("b").textContent=label;
    read.style.setProperty("--pressure","0%");read.classList.remove("has-pen");
  }
  function announceInput(e,force){
    if(!on())return;
    const read=$("ps-draw-input"),pen=psPenInput.is(e);
    const n=pen?Math.round(100*psPenInput.force(e)):0;
    if(pen&&strokeDown&&e.pointerId===penId&&n>0)lastReading=e;
    const painting=strokeDown&&e.pointerId===penId;
    const label=pen?"笔压 "+n+"%":e.pointerType==="touch"?(painting?"手指绘制":"手指平移"):(painting?"鼠标绘制":"鼠标平移");
    // 底栏笔压只做低速刷新，避免高频改文字/样式导致整页重排。
    const now=performance.now();
    if(!force&&now-inputAt<80)return;
    inputAt=now;
    if(read.dataset.input===label)return;
    read.dataset.input=label;read.querySelector("b").textContent=label;
    read.style.setProperty("--pressure",n+"%");read.classList.toggle("has-pen",pen);
  }
  function recordColor(){
    if(!on())return;
    const color=api.get().fg;
    if(color===history[0])return;
    history=[color,...history.filter(c=>c!==color)].slice(0,12);remember();
  }
  function colorUI(){
    const s=api.get(),wheel=$("ps-draw-wheel"),sv=$("ps-draw-sv");
    head.querySelector('[data-paint="color"]').style.setProperty("--dot",s.fg);
    wheel.style.setProperty("--draw-hue",s.hue+"deg");
    sv.style.setProperty("--draw-hue-color","hsl("+s.hue+" 100% 50%)");
    sv.firstElementChild.style.left=(s.sat*100)+"%";sv.firstElementChild.style.top=(100-s.value*100)+"%";
    if(document.activeElement!==$("ps-draw-hex"))$("ps-draw-hex").value=s.fg;
    picker.querySelector(".draw-hex i").style.background=s.fg;
  }
  function colorHistory(){
    const defaults=["#111217","#ffffff","#576071","#8a5a43","#ed5967","#ff9347","#f5d344","#61c576","#2cc3cc","#326ceb","#8d6af1","#f779bf"];
    const list=[...new Set([...history,...api.get().chips,...defaults])].slice(0,18);
    picker.querySelector(".draw-history").replaceChildren(...list.map(hex=>{
      const b=document.createElement("button");b.type="button";b.title=hex;b.ariaLabel=hex;b.style.backgroundColor=hex;b.style.setProperty("--draw-color",hex);
      b.onclick=()=>{api.setColor(hex);colorUI()};return b;
    }));
  }
  function bindPalette(){
    for(const box of [$("ps-draw-wheel"),$("ps-draw-sv")]){
      function change(e){
        const r=box.getBoundingClientRect(),x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height,s=api.get();
        if(box.id==="ps-draw-wheel")api.hsv((Math.atan2(y-.5,x-.5)*180/Math.PI+450)%360,s.sat,s.value);
        else api.hsv(s.hue,clamp(x,0,1),clamp(1-y,0,1));
        colorUI();
      }
      box.onpointerdown=e=>{if(e.button||e.target!==box)return;e.preventDefault();e.stopPropagation();box.setPointerCapture(e.pointerId);change(e)};
      box.onpointermove=e=>{if(box.hasPointerCapture(e.pointerId))change(e)};
    }
    const hex=$("ps-draw-hex");
    hex.onchange=()=>{if(/^#?[\da-f]{6}$/i.test(hex.value))api.setColor("#"+hex.value.slice(-6));hex.value=api.get().fg;colorUI()};
    hex.onkeydown=e=>{if(e.key==="Enter")hex.blur()};
  }
  function updateRail(){
    if(!on())return;
    const s=api.get();
    for(const d of rail.querySelectorAll("[data-slider]")){
      const size=d.dataset.slider==="size",value=size?s.size:s.opacity,max=size?s.max:100;
      const min=size?s.min:1;
      const label=size?"笔刷大小":s.tool==="mixer"?"流量":"不透明度";
      if(d.title!==label){d.title=label;d.setAttribute("aria-label",label)}
      const relative=(value-min)/(max-min),pct=size?Math.pow(relative,1/2.3):relative;
      d.style.setProperty("--position",100*clamp(1-pct,0,1)+"%");
      d.querySelector("output").textContent=value+(size?"":"%");
      d.setAttribute("aria-valuemin",min);d.setAttribute("aria-valuemax",max);d.setAttribute("aria-valuenow",value);
      d.setAttribute("aria-valuetext",value+(size?" px":"%"));
    }
  }
  function bindRail(){
    const bubble=rail.querySelector(".draw-bubble");
    for(const d of rail.querySelectorAll("[data-slider]")){
      const type=d.dataset.slider,size=type==="size";
      let drag=null;
      const change=e=>{
        if(!drag||e.pointerId!==drag.id)return;
        const r=d.firstElementChild.getBoundingClientRect(),s=api.get(),max=size?s.max:100;
        const fine=clamp(1-Math.max(0,Math.abs(e.clientX-drag.x)-24)/140,.08,1);
        const t=clamp(drag.t+(drag.y-e.clientY)/r.height*fine,0,1);
        drag.t=t;drag.y=e.clientY;
        const min=size?s.min:1,n=Math.round(min+(max-min)*Math.pow(t,size?2.3:1));
        api.change(type,n);updateRail();
        bubble.hidden=false;
        const sample=bubble.querySelector("canvas"),tip=api.drawRailTip(sample);
        const h=rail.getBoundingClientRect(),limit=Math.max(48,Math.min(300,innerWidth-h.width-90,innerHeight*.43));
        const scale=Math.min(1,limit/Math.max(tip.w,tip.h));
        sample.style.width=Math.max(1,tip.w*scale)+"px";
        sample.style.height=Math.max(1,tip.h*scale)+"px";
        sample.style.opacity=size?1:n*.01;
        const en=document.documentElement.lang==="en";
        const kind=size?(en?"Size ":"大小 "):s.tool==="mixer"?(en?"Flow ":"流量 "):(en?"Opacity ":"不透明度 ");
        bubble.querySelector("b").textContent=kind+n+(size?" px":"%");
        const note=bubble.querySelector("small"),parts=[];
        if(tip.pressure!==null)parts.push((en?"Pressure ":"笔压 ")+tip.pressure+"% · ≈ "+Math.round(tip.diameter)+" px");
        if(scale<1)parts.push((en?"Preview ":"预览 ")+Math.max(.1,Math.round(scale*1000)/10)+"%");
        note.hidden=!parts.length;note.textContent=parts.join("\n");
        bubble.style.top=clamp(e.clientY-h.top-bubble.offsetHeight/2,-h.top+6,innerHeight-h.top-bubble.offsetHeight-6)+"px";
      };
      d.onpointerdown=e=>{
        if(e.button||strokeDown)return;
        e.preventDefault();d.setPointerCapture(e.pointerId);const r=d.firstElementChild.getBoundingClientRect();
        const start=1-parseFloat(d.style.getPropertyValue("--position"))/100;
        drag={id:e.pointerId,x:e.clientX,y:e.clientY,t:Math.abs(r.bottom-start*r.height-e.clientY)<14?start:(r.bottom-e.clientY)/r.height};
        change(e);
      };
      d.onpointermove=change;
      d.onlostpointercapture=()=>{drag=null;bubble.hidden=true};
      d.onkeydown=e=>{
        if(!["ArrowUp","ArrowRight","ArrowDown","ArrowLeft","Home","End"].includes(e.key))return;
        e.preventDefault();e.stopPropagation();
        const s=api.get(),m=size?s.max:100,step=(e.shiftKey?10:1)*(["ArrowUp","ArrowRight"].includes(e.key)?1:-1);
        const min=size?s.min:1;api.change(type,e.key==="Home"?min:e.key==="End"?m:clamp(s[type]+step,min,m));updateRail();
      };
    }
  }
  function sync(){
    if(!on())return;
    const s=api.get();
    if(!s.docs){exit();return}
    $("ps-draw-doc").textContent=s.name;
    if(actions[s.tool])lastPenTool=s.tool;
    context.read();
    rail.classList.toggle("is-navigating",context.geometry());
    rail.classList.toggle("is-tucked",!prefs.rail);
    const geometry=api.art.state();
    $("ps-draw-layer-header").querySelector('[data-paint="details"]').setAttribute("aria-pressed",String(details));
    if(expanded&&s.layerId!==expanded)collapseBlend();
    $("ps-draw-zoom").textContent=(s.zoom<.1?Number((s.zoom*100).toFixed(1)):Math.round(s.zoom*100))+"%";
    for(const el of head.querySelectorAll("[data-paint]")){
      const k=el.dataset.paint;
      const active=k==="move"?!!geometry.transform:k==="lasso"?!geometry.transform&&(geometry.selection||context.geometry()):s.tool===k||activePanel===k;
      if(actions[k]||["menu","layers","color","gallery","lasso","move"].includes(k))el.setAttribute("aria-pressed",String(active));
    }
    rail.querySelector('[data-paint="undo"]').disabled=!s.canUndo;
    rail.querySelector('[data-paint="redo"]').disabled=!s.canRedo;
    syncModifier();
    rail.classList.toggle("is-right",right);
    $("ps-draw-info").querySelector('[data-paint="layers"]').textContent=(s.layer||"未选择图层")+(assistedLayers.has(s.layerId)?" · 辅助绘图":"");
    extra.sync(s);
    updateRail();colorUI();
  }
  // Mirror the two compact non-preset tools. Their values live in the same
  // toolOpts object as the full editor, including changes made mid-session.
  function showOptions(k){
    params.innerHTML='<div class="draw-panel-title"><strong>'+actions[k]+'</strong>'+btn("close","关闭工具选项")+'</div>';
    const labels={pencilMode:"混合模式",pencilShape:"笔尖",pencilAutoErase:"自动抹除",mixerMix:"混合",mixerWet:"潮湿",mixerHard:"硬度"};
    for(const [field,label] of Object.entries(labels)){
      if(!field.startsWith(k))continue;
      const src=$("ps-opts").querySelector('[data-opt="'+field+'"]');
      if(!src)continue;
      const row=document.createElement("label"),el=src.cloneNode(true),out=document.createElement("output");
      el.removeAttribute("id");el.removeAttribute("data-opt");el.dataset.drawParam=field;el.setAttribute("aria-label",label);
      const value=api.readOption(field);row.textContent=label;row.append(el);
      if(el.type==="checkbox")el.checked=value;else el.value=value;
      if(el.type==="range"){out.textContent=value+"%";row.append(out)}
      el.oninput=()=>{
        const v=el.type==="checkbox"?el.checked:el.type==="range"?Number(el.value):el.value;
        if(el.type==="range")out.textContent=v+"%";
        api.writeOption(field,v);
      };
      params.append(row);
    }
  }
  function renderGallery(){
    gallery.innerHTML='<div class="draw-panel-title"><strong>图库</strong>'+btn("close","关闭图库")+'</div>';
    const {open,recent}=api.gallery();
    for(const [label,list] of [["打开的文档",open],["最近使用项",recent]]){
      if(!list.length)continue;
      const title=document.createElement("h4");title.textContent=label;gallery.append(title);
      for(const d of list){
        const el=document.createElement("button"),icon=document.createElement("i"),name=document.createElement("b"),size=document.createElement("small");
        el.type="button";el.className="draw-gallery-item";el.title=d.name;
        if(d.active)el.setAttribute("aria-current","true");
        if(d.thumb){const image=new Image();image.src=d.thumb;image.alt="";icon.append(image)}
        else icon.innerHTML=svg("gallery");
        name.textContent=d.name;size.textContent=d.w+" × "+d.h;el.append(icon,name,size);
        el.onclick=()=>{closeAll();if(!d.active)api.chooseDoc(d.id,list===recent)};
        gallery.append(el);
      }
    }
  }
  const blendCodes={"pass-through":"P","source-over":"N",multiply:"M",screen:"S",overlay:"O",darken:"D",lighten:"L","soft-light":"SL",difference:"Df","color-dodge":"CD","color-burn":"CB"};
  function collapseBlend(){
    expanded=0;
    const list=$("ps-layer-list");
    list.querySelector(".draw-layer-options")?.remove();
    list.querySelector(".draw-blend-toggle[aria-expanded=true]")?.setAttribute("aria-expanded","false");
  }
  function decorateLayer(l,row,eye,frag){
    eye.setAttribute("role","checkbox");eye.setAttribute("aria-checked",String(l.visible));
    const blend=$("ps-blend-mode"),opacity=$("ps-layer-opacity");
    const toggle=document.createElement("button");
    toggle.type="button";toggle.className="draw-blend-toggle";toggle.textContent=blendCodes[l.blend]||"N";
    toggle.title="混合模式与不透明度";toggle.setAttribute("aria-label",toggle.title);
    toggle.setAttribute("aria-expanded",String(expanded===l.id));
    row.append(toggle);
    toggle.onclick=e=>{
      e.stopPropagation();
      if(expanded===l.id){collapseBlend();return}
      collapseBlend();api.selectLayer(l);
      expanded=l.id;details=false;app.classList.remove("draw-layer-details");
      api.layers();
      const panel=$("ps-layer-list").querySelector(".draw-layer-options");
      if(panel)panel.scrollIntoView({block:"nearest"});
    };
    if(expanded!==l.id)return;
    const panel=document.createElement("section");
    panel.className="draw-layer-options";
    panel.innerHTML='<label><span>不透明度</span><output></output><input type="range" min="0" max="100" step="1" aria-label="图层不透明度"></label><div role="group" aria-label="图层混合模式"></div>';
    const slider=panel.querySelector("input"),label=panel.querySelector("output"),modes=panel.lastElementChild;
    const ui=()=>{label.textContent=slider.value+"%";slider.style.setProperty("--amount",slider.value+"%")};
    slider.value=l.opacity;ui();
    slider.oninput=()=>{
      if(api.get().layerId!==l.id)return;
      ui();opacity.value=slider.value;opacity.dispatchEvent(new Event("input"));
    };
    slider.onchange=()=>{
      if(api.get().layerId!==l.id)return;
      opacity.dispatchEvent(new Event("change"));
      $("ps-layer-list").querySelector(".draw-layer-options input")?.focus({preventScroll:true});
    };
    for(const opt of blend.options){
      if(opt.value==="pass-through"&&!l.isFolder)continue;
      const b=document.createElement("button");
      b.type="button";b.textContent=opt.textContent;b.dataset.code=blendCodes[opt.value]||"";
      b.setAttribute("aria-pressed",String(opt.value===l.blend));
      b.onclick=()=>{
        if(api.get().layerId!==l.id||opt.value===l.blend)return;
        const y=modes.scrollTop;blend.value=opt.value;blend.dispatchEvent(new Event("change"));
        const next=$("ps-layer-list").querySelector(".draw-layer-options div");
        if(next){next.scrollTop=y;next.querySelector('[aria-pressed=true]')?.focus({preventScroll:true})}
      };
      modes.append(b);
    }
    frag.append(panel);
    requestAnimationFrame(()=>{
      const active=modes.querySelector('[aria-pressed=true]');
      if(active&&panel.isConnected)modes.scrollTop=active.offsetTop-(modes.clientHeight-active.offsetHeight)/2;
    });
  }
  function showPanel(k,menuPage){
    activePanel=k;picker.hidden=k!=="color";tools.hidden=k!=="menu";
    api.hideCursor();if(k==="menu")extra.menu(menuPage);
    gallery.hidden=k!=="gallery";if(k==="gallery")renderGallery();
    if(k!=="layers"){collapseBlend();details=false;app.classList.remove("draw-layer-details")}
    app.classList.toggle("draw-layers",k==="layers");
    if(k==="color"){api.foreground();colorHistory()}
    if(k==="layers"){
      api.layers();
      const item=$("ps-layer-list").querySelector(".is-active");
      if(item)requestAnimationFrame(()=>item.scrollIntoView({block:"nearest"}));
    }
    params.hidden=k!=="pencil"&&k!=="mixer";if(!params.hidden)showOptions(k);
    sync();
  }
  function closeAll(){
    quick.hidden=true;
    if(brush.opened())brush.close();
    if(activePanel)showPanel("");
  }
  function select(k){
    const previousPanel=activePanel,wasOpen=brush.opened();
    closeAll();
    if(sampling){sampling=false;api.tool(toolBefore)}
    if(api.get().tool===k){
      if(k==="brush"||k==="eraser"){if(!wasOpen)brush.open("library")}
      else if(previousPanel!==k)showPanel(k);
      return;
    }
    if(k==="eyedropper"){toolBefore=api.get().tool;sampling=true}
    api.tool(k);sync();
  }
  function enter(){
    if(on())return;
    if(!api.get().docs){
      enterAfterCreate=true;api.create();return;
    }
    const saved=api.prepare();
    if(!saved)return;
    previous=saved;sampling=false;strokeDown=false;inputAt=0;lastPenAt=0;resetInput();
    api.hideCursor();
    app.classList.add("is-drawing");root.hidden=false;
    api.tool(["brush","pencil","mixer","eraser"].includes(saved.tool)?saved.tool:"brush");
    api.foreground();api.layout(saved);sync();
    api.toast(stylusOnly()?(prefs.tabletMouse?"数位板兼容模式 · 鼠标和笔绘制，单指平移":"绘画模式 · 用笔绘制，手指或鼠标平移"):"绘画模式 · 手指、鼠标与触控笔均可绘制");
  }
  const nav=new Map();
  let gesture=null,penId=null,finger=null;
  function abandonContact(){
    clearHold();hideAuto();
    const active=strokeDown||!!editPointer;
    strokeDown=false;penId=null;finger=null;editPointer=null;contactRoll=null;rollTime=0;stopRapid();
    if(active){api.cancel();restoreModified()}
  }
  function clearStaleContact(){
    if(strokeDown&&penId!==null&&!surface.hasPointerCapture(penId)||
      editPointer&&!surface.hasPointerCapture(editPointer.id))abandonContact();
  }
  function exit(){
    if(!on()||strokeDown)return;
    if(!context.finish())return;
    endCapture();finishShortcut();closeAll();stopRapid();extra.exit();editPointer=null;api.hideCursor();
    const saved=previous;previous=null;context.read();
    hideAuto();clearTimeout(tapTimer);lastTap=0;hover=null;rollTime=0;clearHold();
    app.classList.remove("is-drawing","draw-layers","draw-full");root.hidden=true;
    gesture=null;nav.clear();penId=null;finger=null;sampling=false;
    api.restore(saved);
  }
  function run(k){
    if(!on()||ui.busy())return;
    pickOnce=false;quick.hidden=true;
    const fromGeometry=context.geometry();
    if(!["move","lasso","undo","redo","fit","original","color","menu","layers","gallery","side","details"].includes(k)&&!context.finish())return;
    if(k==="exitFull"){fullScreen(false);return}
    if(k==="adjust"){closeAll();api.openFilters(head.querySelector('[data-paint="adjust"]'));return}
    if(k==="details"){
      collapseBlend();details=!details;app.classList.toggle("draw-layer-details",details);api.layers();sync();return;
    }
    if(k==="lasso"||k==="move"){
      closeAll();sampling=false;context.toggle(k);sync();return;
    }
    if(["layers","color","menu","gallery"].includes(k)){
      brush.close();showPanel(activePanel===k?"":k);return;
    }
    if(k==="side"){right=!right;remember();sync();api.refit();return}
    if(k==="mirror"){api.mirror();sync();return}
    if(k==="keep"){recordColor();api.keep();colorHistory();return}
    if(k==="swap"){api.swap();colorUI();return}
    if(k==="plus"){api.add();sync();return}
    if(k==="eyedropper"&&sampling){sampling=false;api.tool(toolBefore);sync();return}
    if(actions[k]||k==="eyedropper"){
      if(fromGeometry&&actions[k]){closeAll();sampling=false;api.tool(k);sync()}else select(k);
      return;
    }
    closeAll();
    if(k==="fit")api.fit();
    else if(k==="original")api.one();
    else if(k==="library"||k==="settings"){
      if(sampling){sampling=false;api.tool(toolBefore)}
      if(!["brush","eraser"].includes(api.get().tool))api.tool("brush");
      brush.open(k);
    }
    else if(k==="undo"||k==="redo")api.step(k==="redo");
    else if(k==="export")api.export();
    sync();
  }
  function hotkey(e){
    if(!on()||e.isComposing)return false;
    if(e.target.closest("input,textarea,select,[contenteditable=true]")&&e.key!=="Escape")return false;
    const k=e.key.toLowerCase(),ctrl=e.ctrlKey||e.metaKey;
    if(strokeDown){if(k==="escape")abandonContact();return true}
    if(k==="escape"&&(pickOnce||!quick.hidden||held)){finishShortcut();quick.hidden=true;pickOnce=false;syncModifier();return true}
    if(k==="escape"&&app.classList.contains("draw-full")){fullScreen(false);return true}
    if(!activePanel&&!brush.opened()&&context.key(k))return true;
    if(ctrl&&k==="t"){run("move");return true}
    if(ctrl&&k==="d"&&api.art.state().selection&&!api.art.state().transform){api.art.command("clear");sync();return true}
    if(k==="escape"){
      if(expanded)collapseBlend();
      else if(activePanel||brush.opened())closeAll();
      else if(sampling)run("eyedropper");
      else if(context.geometry())select(lastPenTool);
      else exit();
      return true;
    }
    if(ctrl&&["z","y"].includes(k)){run(k==="y"||e.shiftKey?"redo":"undo");return true}
    if(ctrl&&k==="s"){run("export");return true}
    if(ctrl&&k==="n"&&e.shiftKey){run("plus");return true}
    if(!ctrl&&!e.altKey&&["b","e","i","v","l","f5","f6","f7"].includes(k)){
      if(k==="f5"&&brush.opened()){brush.close();return true}
      run(({b:e.shiftKey?"pencil":"brush",e:"eraser",i:"eyedropper",v:"move",l:"lasso",f5:"settings",f6:"color",f7:"layers"})[k]);return true;
    }
    if(!ctrl&&["[","]"].includes(k)&&["mixer","pencil"].includes(api.get().tool)){
      const s=api.get();api.change("size",clamp(s.size+(k==="["?-1:1),1,s.max));updateRail();return true;
    }
    if(e.code==="Space"||["x","d","[","]","+","-","=","0","1","alt","shift","control","f11","enter"].includes(k))return false;
    // Don't let a hidden PS toolbar switch to a destructive tool.
    return !ctrl||["t","r","i","j","u","w","l","m","a","v","o","n","g","f"].includes(k);
  }
  function stopRapid(){
    clearTimeout(rapidTimeout);clearInterval(rapidTick);rapidTimeout=rapidTick=0;
  }
  function armRapid(){
    stopRapid();
    if(!prefs.taps||!gesture?.touch||![2,3].includes(nav.size)||gesture.panned)return;
    const n=nav.size;
    const step=()=>{
      if(!on()||strokeDown||gesture?.panned||nav.size!==n){stopRapid();return}
      const s=api.get();
      if(n===2?!s.canUndo:!s.canRedo){stopRapid();return}
      gesture.held=true;run(n===2?"undo":"redo");
    };
    rapidTimeout=setTimeout(()=>{step();if(gesture?.held)rapidTick=setInterval(step,120)},prefs.delay*1000);
  }
  // Until the first real movement we can turn a tentative stroke into a
  // sampling drag or command. Cancellation also rolls back any live GPU ink.
  let contact=null,captured=null;
  function clearHold(){
    if(contact)clearTimeout(contact.timer);
    contact=null;
  }
  function dragQuickTool(e){
    const h=captured;
    if(!h.tools||quick.hidden||quick.dataset.kind!=="quickTools")return;
    if(!h.moved&&Math.hypot(e.clientX-h.x,e.clientY-h.y)<10)return;
    h.moved=true;
    const next=document.elementFromPoint(e.clientX,e.clientY)?.closest("#ps-draw-quick [data-slot]:enabled");
    if(next===h.target)return;
    h.target?.classList.remove("is-aimed");h.target=next;next?.classList.add("is-aimed");
  }
  function endCapture(e){
    const h=captured;captured=null;
    if(h?.old)api.sample(null);
    if(!h?.tools||quick.hidden||quick.dataset.kind!=="quickTools")return;
    h.target?.classList.remove("is-aimed");
    // Use the last in-contact sample. A few pens jump to a hover coordinate
    // at lift-off. Only the six tools can be chosen in one uninterrupted drag.
    if(e?.type!=="pointerup"){quick.hidden=true;syncModifier();return}
    if(h.moved&&h.target)h.target.click();
  }
  function armContact(e,drawing){
    clearHold();
    if(held||sampling||restoreTool||context.geometry()||!psPenInput.is(e)&&!["touch","mouse"].includes(e.pointerType))return;
    const pen=psPenInput.is(e),key=pen?prefs.penHold:e.pointerType==="touch"?prefs.touchHold:"none";
    const h=contact={id:e.pointerId,x:e.clientX,y:e.clientY,drawing,moved:false,timer:0};
    if(key==="none"||pen&&psPenInput.eraser(e))return;
    h.timer=setTimeout(()=>{
      if(h!==contact||!on()||h.moved||nav.size>1||!surface.hasPointerCapture(h.id))return;
      abandonContact();nav.clear();gesture=null;hideAuto();
      captured={id:h.id,x:h.x,y:h.y,tools:key==="quickTools"};
      if(key==="eyedropper"){
        captured.old=api.get().fg;api.sample(h.x,h.y,captured.old);
      }else shortcut(key,false,h);
    },(pen?prefs.delays.pen:prefs.delays[key]||.4)*1000);
  }
  function followContact(e){
    const h=contact;
    if(h?.id!==e.pointerId||Math.hypot(e.clientX-h.x,e.clientY-h.y)<(h.moved?3:5))return;
    h.moved=true;h.x=e.clientX;h.y=e.clientY;clearTimeout(h.timer);
    if(!h.drawing)return;
    if(prefs.autoFull&&!app.classList.contains("draw-full")){
      clearTimeout(autoTimer);
      app.classList.add("draw-auto-full");
    }
    if(prefs.drawHold)h.timer=setTimeout(()=>{
      if(h===contact&&on()&&strokeDown&&surface.hasPointerCapture(h.id)&&api.shape(true))clearHold();
    },prefs.delays.shape*1000);
  }
  function segmentGesture(){
    if(!gesture.touch||nav.size!==3||gesture.max!==3)return;
    const all=[...nav.values()],dx=all.map(p=>p.x-p.x0),dy=all.map(p=>p.y-p.y0);
    const x=(dx[0]+dx[1]+dx[2])/3,y=(dy[0]+dy[1]+dy[2])/3;
    // Keep the action tentative until release. Adding a fourth finger must
    // never run a three-finger command.
    if(Math.abs(x)>Math.abs(y)&&Math.max(...dy.map(Math.abs))<48){
      const g=gesture.scrub??={last:0,dir:0,turns:0};
      const d=x-g.last;
      if(Math.abs(d)>24&&Math.max(...dx)-Math.min(...dx)<55){
        if(g.dir&&g.dir!==Math.sign(d))g.turns++;
        g.last=x;g.dir=Math.sign(d);
        if(g.turns>=2)gesture.command=prefs.scrub3;
      }
    }else if(!gesture.command&&y>55&&Math.abs(x)<y*.7&&Math.min(...dy)>28)gesture.command=prefs.swipe3;
  }
  function resetNav(){
    if(!nav.size){gesture=null;return}
    const [a,b]=[...nav.values()],s=api.get();
    gesture.anchor={x:b?(a.x+b.x)/2:a.x,y:b?(a.y+b.y)/2:a.y,d:b?Math.max(3,Math.hypot(b.x-a.x,b.y-a.y)):1,
      angle:b?Math.atan2(b.y-a.y,b.x-a.x):0,view:s.view,size:s.size,opacity:s.opacity};
  }
  function startDraw(e){
    if(penId!==null&&penId!==e.pointerId){e.stopImmediatePropagation();return false}
    if(e.button!==0&&e.button!==5&&!(e.buttons&32))return false;
    if(editPointer){api.cancel();editPointer=null}
    stopRapid();gesture=null;nav.clear();penId=e.pointerId;strokeDown=true;lastReading=null;
    contactRoll=psPenInput.is(e)&&rollTime&&performance.now()-rollTime<500?nativeRoll:null;
    finger=psPenInput.touch(e)?{id:e.pointerId,x:e.clientX,y:e.clientY,x0:e.clientX,y0:e.clientY}:null;
    api.hideCursor();
    if(["brush","pencil","mixer"].includes(api.get().tool))recordColor();
    armContact(e,true);announceInput(e,true);return true;
  }
  function startPen(e){
    hover=null;lastPenAt=performance.now();
    if(finger){abandonContact();restoreModified()}
    if(!held&&!sampling&&!context.geometry()&&!e.button&&!psPenInput.eraser(e)&&prefs.pen!=="none")shortcut(prefs.pen,true);
    return startDraw(e);
  }
  function down(e){
    if(!on()||!e.target.closest("#ps-canvas-area")||e.target.closest("button,textarea,a,input,select,[contenteditable=true]"))return;
    clearStaleContact();
    const eat=()=>{if(e.cancelable)e.preventDefault();e.stopImmediatePropagation()};
    if(captured||extra.beforeDown()||modifyCanvasDown(e)){eat();return}
    if(psPenInput.is(e)){
      if(e.button===2&&!psPenInput.eraser(e)){eat();shortcut(prefs.squeeze,false,{x:e.clientX,y:e.clientY});return}
      if(e.button!==0&&e.button!==5&&!(e.buttons&32))return;
      startPen(e);return;
    }
    if(e.isPrimary&&nav.size){
      for(const id of [...nav.keys()])if(!surface.hasPointerCapture(id))nav.delete(id);
      if(!nav.size)gesture=null;
    }
    if(!strokeDown&&context.geometry()&&e.button===0&&!nav.size&&!editPointer){
      editPointer={id:e.pointerId,x:e.clientX,y:e.clientY,x0:e.clientX,y0:e.clientY};return;
    }
    let firstGeo=null;
    if(editPointer&&e.button===0){firstGeo=editPointer;editPointer=null;api.cancel()}
    // A second touch promotes the first unfinished finger stroke to navigation.
    if(finger&&psPenInput.touch(e)&&e.pointerId!==finger.id){
      firstGeo=finger;abandonContact();restoreModified();
    }
    const first=!firstGeo&&!nav.size&&!strokeDown,touch=psPenInput.touch(e);
    const mouseTip=!touch&&prefs.tabletMouse&&e.button===0;
    const adjust=first&&touch&&prefs.hoverAdjust&&hover&&performance.now()-hover.at<1250;
    const assignment=first&&!adjust&&touch&&!held&&!sampling?prefs.touch:"none";
    const immediate=assignment!=="none"&&["eraser","mixer","assist","eyedropper"].includes(assignment);
    if(immediate)shortcut(assignment,true);
    if(first&&!adjust&&(immediate||assignment==="none"&&(!stylusOnly()||mouseTip||sampling||restoreTool||temporaryAssist))){
      if(!startDraw(e))eat();return;
    }
    eat();
    if(strokeDown||e.button>1)return;
    if(firstGeo){
      gesture={at:performance.now(),max:1,travel:0,touch};
      nav.set(firstGeo.id,firstGeo);
    }
    if(!nav.size)gesture={at:performance.now(),max:0,travel:0,touch,adjust,assignment,possiblePen:!touch&&e.button===0?e:null};
    surface.setPointerCapture(e.pointerId);
    nav.set(e.pointerId,{x:e.clientX,y:e.clientY,x0:e.clientX,y0:e.clientY});
    gesture.max=Math.max(gesture.max,nav.size);
    if(nav.size===1&&!adjust&&touch&&assignment==="none")armContact(e,false);
    else clearHold();
    resetNav();if(!gesture.adjust)armRapid();announceInput(e,true);
  }
  function move(e){
    if(!on())return;
    if(e.pointerId===captured?.id){
      e.stopImmediatePropagation();
      if(captured.old)api.sample(e.clientX,e.clientY,captured.old);
      else if(captured.tools)dragQuickTool(e);
      return;
    }
    if(e.pointerId===editPointer?.id){editPointer.x=e.clientX;editPointer.y=e.clientY;return}
    followContact(e);
    if(psPenInput.is(e)){
      // 有些板子按下先给出普通鼠标的 0.5，移动才给真实压力。还原平移并从原落点起笔。
      if(!strokeDown&&psPenInput.pressed(e)&&nav.size===1&&nav.has(e.pointerId)&&gesture?.max===1&&gesture.possiblePen){
        const {possiblePen:first,anchor,panned}=gesture;
        if(panned)api.pan(anchor,anchor.x,anchor.y,anchor.d);
        psPenInput.recognize(first,e);
        // This move already left the original contact. Do not arm a long
        // press at the old pan origin after promoting the stroke.
        if(startPen(first)){api.beginPen(first);followContact(e)}
      }
      if(strokeDown&&penId===e.pointerId){lastPenAt=performance.now();announceInput(e)}
      else if(!e.buttons&&!e.pressure){hover={x:e.clientX,y:e.clientY,at:performance.now()};if(!quick.hidden)e.stopImmediatePropagation()}
      return;
    }
    if(strokeDown&&e.pointerId===penId){
      if(finger){finger.x=e.clientX;finger.y=e.clientY}
      announceInput(e);return;
    }
    e.stopImmediatePropagation();
    api.hideCursor();
    if(!nav.has(e.pointerId)||!gesture||strokeDown)return;
    const p=nav.get(e.pointerId);p.x=e.clientX;p.y=e.clientY;
    gesture.travel=Math.max(gesture.travel,Math.hypot(p.x-p.x0,p.y-p.y0));
    if(gesture.max>=3){stopRapid();segmentGesture();return}
    if(!gesture.panned&&gesture.travel<(gesture.max>1?9:4))return;
    if(gesture.held){
      if(gesture.travel<(gesture.max>1?16:8))return;
      gesture.held=false;
    }
    stopRapid();clearHold();
    const [a,b]=[...nav.values()],cx=b?(a.x+b.x)/2:a.x,cy=b?(a.y+b.y)/2:a.y,d=b?Math.max(3,Math.hypot(b.x-a.x,b.y-a.y)):1;
    if(gesture.adjust){
      const an=gesture.anchor,s=api.get();
      if(b)api.change("size",clamp(Math.round(an.size*d/an.d),s.min,s.max));
      else if(gesture.max===1)api.change("opacity",clamp(Math.round(an.opacity+(an.y-cy)*.5),1,100));
      updateRail();return;
    }
    if(nav.size>1&&!prefs.pinch)return;
    gesture.panned=true;
    const delta=b&&prefs.rotate?Math.atan2(b.y-a.y,b.x-a.x)-gesture.anchor.angle:0;
    api.pan(gesture.anchor,cx,cy,d,delta);
  }
  // The canvas commits its stroke in the bubble phase. Restore one-shot
  // tools after that handler, before click or the next pen contact. A timer
  // here leaves a race in which the next stroke samples color a second time.
  const finishedTools=new WeakSet();
  function finishTool(e){
    if(!finishedTools.delete(e)||!on())return;
    restoreModified();
    if(e.type==="pointerup"&&sampling&&!strokeDown){
      sampling=false;lastTap=0;api.tool(toolBefore);sync();
    }
  }
  function up(e){
    if(!on()||e.type==="lostpointercapture"&&(e.target!==surface||surface.hasPointerCapture(e.pointerId)))return;
    if(e.pointerId===contact?.id)clearHold();
    if(e.pointerId===captured?.id){endCapture(e);e.stopImmediatePropagation();return}
    if(e.pointerId===editPointer?.id){editPointer=null;setTimeout(sync,0);return}
    if(e.pointerId===penId){
      if(psPenInput.is(e))lastPenAt=performance.now();
      if(lastReading&&e.type==="pointerup")announceInput(lastReading,true);
      lastReading=null;strokeDown=false;penId=null;finger=null;contactRoll=null;rollTime=0;
      if(app.classList.contains("draw-auto-full"))autoTimer=setTimeout(hideAuto,prefs.delays.fullscreen*1000);
      if(restoreTool||temporaryAssist||sampling)finishedTools.add(e);
      if(context.geometry())setTimeout(sync,0);
      return;
    }
    if(psPenInput.is(e)&&!nav.has(e.pointerId))return;
    e.stopImmediatePropagation();
    if(!nav.has(e.pointerId))return;
    stopRapid();nav.delete(e.pointerId);
    if(e.type!=="pointerup"&&gesture)gesture.touch=false;
    if(!nav.size&&gesture?.touch&&!gesture.adjust&&!gesture.held){
      const n=gesture.max;
      if(n===3&&gesture.command)shortcut(gesture.command);
      else if(!gesture.panned&&gesture.travel<9&&performance.now()-gesture.at<Math.max(330,prefs.delay*1000)){
        if(n===4)shortcut(prefs.tap4);
        else if(prefs.taps&&(n===2||n===3))run(n===2?"undo":"redo");
        else if(n===1&&gesture.assignment!=="none")shortcut(gesture.assignment,false,{x:e.clientX,y:e.clientY});
      }
    }
    resetNav();
  }
  function bind(){
    if($("ps-home-draw"))$("ps-home-draw").onclick=enter;
    $("ps-new-dialog").addEventListener("close",()=>{
      if(enterAfterCreate){enterAfterCreate=false;if(api.get().docs)enter()}
    });
    const top=$("ps-menubar");
    const sizeMenu=()=>app.style.setProperty("--draw-menu-h",top.offsetHeight+"px");
    sizeMenu();new ResizeObserver(sizeMenu).observe(top);
    window.addEventListener("pugua:pencil",nativePencil);
    bindRail();bindPalette();bindModifier();app.addEventListener("psbrushchange",updateRail);
    for(const host of [root,$("ps-draw-layer-header")])host.addEventListener("click",e=>{
      const b=e.target.closest("[data-paint]");if(b){e.stopPropagation();run(b.dataset.paint)}
    });
    // A palm can land on a button or slider, not only inside the stage.
    // Remember the touch through click even if the pen lifted before it.
    const palms=new Set();
    document.addEventListener("click",e=>{
      if(on()&&e.pointerType==="touch"&&(strokeDown||palms.has(e.pointerId))){
        e.preventDefault();e.stopImmediatePropagation();palms.delete(e.pointerId);
      }
    },true);
    document.addEventListener("pointerdown",e=>{
      if(!document.hidden)pencilSuspended=false;
      if(!on())return;
      clearStaleContact();
      if(!quick.hidden&&!e.target.closest('#ps-draw-quick,[data-paint="modify"],#ps-canvas-area')){quick.hidden=true;syncModifier()}
      if(psPenInput.touch(e)){
        palms.delete(e.pointerId);
        const second=finger&&e.target.closest("#ps-canvas-area");
        if(strokeDown&&!second||e.width>56&&e.height>56){
          if(palms.size>32)palms.clear();
          palms.add(e.pointerId);e.preventDefault();e.stopImmediatePropagation();return;
        }
      }
      if(e.target.closest("#ps-draw-space,#ps-side,#ps-brush-pop,.ps-pop,.ps-menu-drop,dialog"))return;
      if(activePanel)showPanel("");
    },true);
    function clearInput(){
      pencilSuspended=true;
      if(!on())return;
      hover=null;rollTime=0;clearTimeout(tapTimer);lastTap=0;palms.clear();endCapture();abandonContact();finishShortcut();restoreModified();pickOnce=false;quick.hidden=true;syncModifier();gesture=null;nav.clear();api.hideCursor();
    }
    // WKWebView can finish delivering a queued squeeze after a focus change.
    const resumeInput=()=>{if(!document.hidden)pencilSuspended=false};
    document.addEventListener("visibilitychange",()=>document.hidden?clearInput():resumeInput());
    window.addEventListener("pagehide",clearInput);
    window.addEventListener("pageshow",resumeInput);
    window.addEventListener("focus",resumeInput);
    for(const [name,fn] of Object.entries({pointerdown:down,pointermove:move,pointerup:up,pointercancel:up,lostpointercapture:up})){
      surface.addEventListener(name,fn,{capture:true,passive:false});
      if(fn===up)surface.addEventListener(name,finishTool);
    }
    surface.addEventListener("pointerleave",e=>{if(psPenInput.is(e))hover=null});
    surface.addEventListener("contextmenu",e=>{if(on())e.preventDefault()});
    window.addEventListener("blur",clearInput);
  }
  return {bind,enter,exit,on,sync,hotkey,announceInput,updateRail,decorateLayer,prefs,
    geometry:context.geometry,fillActive:context.fillActive,autoTolerance:context.autoTolerance,refreshTools:context.read,
    pressure:extra.pressure,roll:()=>contactRoll??(rollTime&&performance.now()-rollTime<500?nativeRoll:0),
    assisted:id=>temporaryAssist||assistedLayers.has(id),quickOpen:()=>!quick.hidden,
    temporary:()=>!!restoreTool||temporaryAssist,contact:()=>strokeDown,startPlaced:()=>{closeAll();context.transform("uniform");sync()},
    viewSource:()=>on()?extra.viewSource():null,painted:extra.painted};
}
