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
    zoom:"M7 9l5 5 5-5",pressure:"M4 19l2-6 12-11 4 4-12 11zM7 12l4 4M15 21h6"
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
  rail.innerHTML=control("size","笔刷大小")+btn("eyedropper","取色后回到画笔")+control("opacity","不透明度")+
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
    resume:()=>api.tool(lastPenTool)};
  const context=createPsDrawTools(ui,api.art,prefs);
  const extra=createPsDrawActions(ui,api.art,prefs,context);
  let inputAt=0;
  function resetInput(){
    const read=$("ps-draw-input");if(!read)return;
    const label=stylusOnly()?"仅限笔输入":"手指 / 鼠标可绘制";
    read.dataset.input=label;read.querySelector("b").textContent=label;
    read.style.setProperty("--pressure","0%");read.classList.remove("has-pen");
  }
  function announceInput(e,force){
    if(!on())return;
    const read=$("ps-draw-input"),pen=e.pointerType==="pen";
    const n=pen?Math.round(100*(e.pressure??0)):0;
    const label=pen?"笔压 "+n+"%":e.pointerType==="touch"?(stylusOnly()?"手指平移":"手指绘制"):(stylusOnly()?"鼠标平移":"鼠标绘制");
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
    rail.querySelector('[data-paint="eyedropper"]').setAttribute("aria-pressed",String(sampling));
    rail.classList.toggle("is-right",right);
    $("ps-draw-info").querySelector('[data-paint="layers"]').textContent=s.layer||"未选择图层";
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
  function showPanel(k){
    activePanel=k;picker.hidden=k!=="color";tools.hidden=k!=="menu";
    api.hideCursor();if(k==="menu")extra.menu();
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
    api.toast(stylusOnly()?"绘画模式 · 用笔绘制，手指或鼠标平移":"绘画模式 · 手指、鼠标与触控笔均可绘制");
  }
  const nav=new Map();
  let gesture=null,penId=null;
  function exit(){
    if(!on()||strokeDown)return;
    if(!context.finish())return;
    closeAll();stopRapid();extra.exit();editPointer=null;api.hideCursor();
    const saved=previous;previous=null;context.read();
    app.classList.remove("is-drawing","draw-layers");root.hidden=true;
    gesture=null;nav.clear();penId=null;sampling=false;
    api.restore(saved);
  }
  function run(k){
    if(!on()||ui.busy())return;
    const fromGeometry=context.geometry();
    if(!["move","lasso","undo","redo","fit","original","color","menu","layers","gallery","side","details"].includes(k)&&!context.finish())return;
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
    if(strokeDown){if(k==="escape"){api.cancel();strokeDown=false;penId=null}return true}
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
  function resetNav(){
    if(!nav.size){gesture=null;return}
    const [a,b]=[...nav.values()],s=api.get();
    gesture.anchor={x:b?(a.x+b.x)/2:a.x,y:b?(a.y+b.y)/2:a.y,d:b?Math.max(3,Math.hypot(b.x-a.x,b.y-a.y)):1,view:s.view};
  }
  function startDraw(e){
    if(penId!==null&&penId!==e.pointerId){e.stopImmediatePropagation();return false}
    if(e.button!==0&&e.button!==5&&!(e.buttons&32))return false;
    if(editPointer){api.cancel();editPointer=null}
    stopRapid();gesture=null;nav.clear();penId=e.pointerId;strokeDown=true;
    api.hideCursor();
    if(["brush","pencil","mixer"].includes(api.get().tool))recordColor();
    announceInput(e,true);return true;
  }
  function down(e){
    if(!on()||!e.target.closest("#ps-canvas-area")||e.target.closest("button,textarea,a,input,select,[contenteditable=true]"))return;
    // 某些驱动会丢失抬笔事件。浏览器已释放指针捕获时不能再让残留的
    // strokeDown 把后续双指手势全部当成掌拒拦掉。
    if(strokeDown&&penId!==null&&!surface.hasPointerCapture(penId)){strokeDown=false;penId=null;stopRapid();api.cancel()}
    if(editPointer&&!surface.hasPointerCapture(editPointer.id))editPointer=null;
    if(extra.beforeDown()) {e.preventDefault();e.stopImmediatePropagation();return}
    if(e.pointerType==="pen"){
      if(e.button!==0&&e.button!==5&&!(e.buttons&32))return;
      lastPenAt=performance.now();
      startDraw(e);return;
    }
    if(e.isPrimary&&nav.size){
      for(const id of [...nav.keys()])if(!surface.hasPointerCapture(id))nav.delete(id);
      if(!nav.size)gesture=null;
    }
    if(!strokeDown&&context.geometry()&&e.button===0&&!nav.size&&!editPointer){
      editPointer={id:e.pointerId,x:e.clientX,y:e.clientY,x0:e.clientX,y0:e.clientY};
      return;
    }
    // 选中/变换时第一根手指交给普通编辑器拖动；第二根手指落下则转成双指缩放。
    let firstGeo=null;
    if(editPointer&&e.button===0){firstGeo=editPointer;editPointer=null;api.cancel()}
    if(!stylusOnly()&&!firstGeo){
      if(!startDraw(e)){e.stopImmediatePropagation();if(e.cancelable)e.preventDefault()}
      return;
    }
    e.stopImmediatePropagation();if(e.cancelable)e.preventDefault();
    if(strokeDown||e.button>1)return;
    if(firstGeo){
      gesture={at:performance.now(),max:1,travel:0,touch:e.pointerType==="touch"};
      nav.set(firstGeo.id,firstGeo);
    }
    // Navigation pointers stay out of the document pointer map. A resting
    // finger cannot cancel a captured pen or become a dot after a pinch.
    if(!nav.size)gesture={at:performance.now(),max:0,travel:0,touch:e.pointerType==="touch"};
    surface.setPointerCapture(e.pointerId);
    nav.set(e.pointerId,{x:e.clientX,y:e.clientY,x0:e.clientX,y0:e.clientY});
    gesture.max=Math.max(gesture.max,nav.size);
    resetNav();armRapid();announceInput(e,true);
  }
  function move(e){
    if(!on())return;
    if(editPointer?.id===e.pointerId){editPointer.x=e.clientX;editPointer.y=e.clientY;return}
    if(e.pointerType==="pen"){
      if(strokeDown&&penId===e.pointerId){lastPenAt=performance.now();announceInput(e)}
      return;
    }
    if(strokeDown&&e.pointerId===penId){announceInput(e);return}
    e.stopImmediatePropagation();
    api.hideCursor();
    if(!nav.has(e.pointerId)||!gesture||strokeDown)return;
    const p=nav.get(e.pointerId);p.x=e.clientX;p.y=e.clientY;
    gesture.travel=Math.max(gesture.travel,Math.hypot(p.x-p.x0,p.y-p.y0));
    // Small two-finger tap drift must not pan the image before undoing.
    if(nav.size>2||(!gesture.panned&&gesture.travel<(gesture.max>1?9:4)))return;
    if(gesture.held){
      // 快速撤销触发后若手指开始明显移动，放弃连发并恢复双指缩放/平移。
      if(gesture.travel<(gesture.max>1?16:8))return;
      stopRapid();gesture.held=false;
    }else stopRapid();
    if(nav.size>1&&!prefs.pinch)return;
    gesture.panned=true;
    const [a,b]=[...nav.values()],cx=b?(a.x+b.x)/2:a.x,cy=b?(a.y+b.y)/2:a.y,d=b?Math.max(3,Math.hypot(b.x-a.x,b.y-a.y)):1;
    api.pan(gesture.anchor,cx,cy,d);
  }
  function up(e){
    if(!on())return;
    if(e.pointerId===editPointer?.id){editPointer=null;queueMicrotask(sync);return}
    if(e.pointerId===penId){
      if(e.pointerType==="pen")lastPenAt=performance.now();
      strokeDown=false;penId=null;
      if(context.geometry())queueMicrotask(sync);
      if(e.type==="pointerup"&&sampling)queueMicrotask(()=>{if(on()&&sampling){sampling=false;api.tool(toolBefore);sync()}});
      return;
    }
    if(e.pointerType==="pen")return;
    e.stopImmediatePropagation();
    if(!nav.has(e.pointerId))return;
    stopRapid();nav.delete(e.pointerId);
    if(e.type!=="pointerup"&&gesture)gesture.touch=false;
    if(prefs.taps&&!nav.size&&gesture?.touch&&!gesture.panned&&!gesture.held&&gesture.travel<9&&performance.now()-gesture.at<Math.max(330,prefs.delay*1000)&&[2,3].includes(gesture.max)){
      run(gesture.max===2?"undo":"redo");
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
    bindRail();bindPalette();app.addEventListener("psbrushchange",updateRail);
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
      if(!on())return;
      if(e.pointerType==="touch"){
        palms.delete(e.pointerId);
        // 笔或绘图指针的捕获已由浏览器释放时，视为丢失抬笔，清理残留状态。
        if(strokeDown&&penId!==null&&!surface.hasPointerCapture(penId)){strokeDown=false;penId=null;stopRapid();api.cancel()}
        if(editPointer&&!surface.hasPointerCapture(editPointer.id))editPointer=null;
        if(strokeDown||e.width>56&&e.height>56){
          if(palms.size>32)palms.clear();
          palms.add(e.pointerId);e.preventDefault();e.stopImmediatePropagation();return;
        }
      }
      if(e.target.closest("#ps-draw-space,#ps-side,#ps-brush-pop,.ps-pop,.ps-menu-drop,dialog"))return;
      if(activePanel)showPanel("");
    },true);
    document.addEventListener("visibilitychange",()=>{
      if(!document.hidden)return;
      stopRapid();palms.clear();strokeDown=false;penId=null;editPointer=null;
      gesture=null;nav.clear();api.hideCursor();
    });
    for(const [name,fn] of Object.entries({pointerdown:down,pointermove:move,pointerup:up,pointercancel:up,lostpointercapture:up})){
      surface.addEventListener(name,fn,{capture:true,passive:false});
    }
    window.addEventListener("blur",()=>{palms.clear();stopRapid();strokeDown=false;gesture=null;penId=null;editPointer=null;nav.clear();api.hideCursor()});
  }
  return {bind,enter,exit,on,sync,hotkey,announceInput,updateRail,decorateLayer,prefs,
    geometry:context.geometry,fillActive:context.fillActive,autoTolerance:context.autoTolerance,refreshTools:context.read,
    contact:()=>strokeDown,startPlaced:()=>{closeAll();context.transform("uniform");sync()},
    viewSource:()=>on()?extra.viewSource():null,painted:extra.painted};
}
