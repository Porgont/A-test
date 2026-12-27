// The work area owns the original live panels. Moving a tab never clones its
// controls, undo state, canvases or listeners. Only layout data is persisted.
function createPsPanels(api){
  const {app,side,$,toast}=api,area=side.parentElement;
  const query=matchMedia("(max-width:900px), (max-height:560px) and (pointer:coarse), (orientation:landscape) and (max-height:600px)");
  const storeKey="pugua.ps.workspace.v2";
  const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
  const num=(v,def)=>Number.isFinite(v)?Math.round(v):def;
  const el=(tag,cls="",text="")=>{
    const e=document.createElement(tag);if(cls)e.className=cls;if(text)e.textContent=text;return e;
  };
  const btn=(name,glyph,cls)=>{
    const b=el("button",cls,glyph);b.type="button";b.title=name;b.setAttribute("aria-label",name);return b;
  };
  const extras={
    actions:"动作",brushes:"画笔",toolPresets:"工具预设",cloneSource:"仿制源",shapes:"形状",styles:"样式",materials:"材质",
    histogram:"直方图",measurements:"测量记录",comps:"图层复合",notes:"注释",timeline:"时间轴",
    character:"字符",paragraph:"段落",charStyles:"字符样式",paraStyles:"段落样式",glyphs:"字形"};
  const additional=["info","navigator",...Object.keys(extras)];
  const anchors=["palette","inspector","layers"],labels={
    color:"颜色",swatches:"色板",grad:"渐变",pattern:"图案",props:"属性",adjust:"调整",library:"库",
    layers:"图层",channels:"通道",paths:"路径",history:"历史记录",info:"信息",navigator:"导航器",...extras
  };
  const original=[["color","swatches","grad","pattern"],["props","adjust","library"],["layers","channels","paths"]];
  const byName=k=>Object.hasOwn(labels,k);
  const dock=(tabs,active=tabs[0])=>({tabs,active,collapsed:false});
  const fresh=()=>({width:0,docks:original.map(row=>dock([...row])),floats:[]});
  const presetNames=["基本功能","摄影","绘画","排版","图形和 Web","动感"];
  const builtin=i=>{
    const m=fresh();
    if(i===1){
      m.docks=[dock(["navigator","histogram","info","color"]),dock(["adjust","props","history"]),dock(["layers","channels","paths"])];
      m.width=352;
    }else if(i===2){
      m.docks=[dock(["color","swatches","grad","pattern"]),dock(["brushes","toolPresets","history","navigator","props"]),dock(["layers","channels"])];
      m.width=320;
    }else if(i===3){
      m.docks=[dock(["color","swatches"]),dock(["character","paragraph","glyphs","props","charStyles","paraStyles","library"]),dock(["layers","paths","history"])];
      m.width=408;m.docks[0].collapsed=true;
    }else if(i===4){
      m.docks=[dock(["swatches","color","grad","pattern"]),dock(["shapes","props","styles","adjust","library"]),dock(["layers","paths","channels"])];
      m.width=356;
    }else if(i===5){
      m.docks=[dock(["navigator","info"]),dock(["timeline","history","props","comps"]),dock(["layers","channels","paths"])];
      m.width=348;
    }
    return m;
  };
  function clean(src){
    if(!Array.isArray(src?.docks)||src.docks.length!==3||!Array.isArray(src.floats))return fresh();
    const seen=new Set();
    const group=(g,i)=>{
      const tabs=(Array.isArray(g?.tabs)?g.tabs:[]).filter(k=>{
        if(typeof k!=="string"||!byName(k)||seen.has(k))return false;
        seen.add(k);return true;
      });
      const v={tabs,active:tabs.includes(g?.active)?g.active:tabs[0],collapsed:!!g?.collapsed};
      if(i<3)v.height=clamp(num(g?.height,0),0,4096);
      else Object.assign(v,{x:num(g?.x,80),y:num(g?.y,60),w:num(g?.w,312),h:num(g?.h,340)});
      return v;
    };
    return {width:clamp(num(src.width,0),0,2048),tools:src.tools!==false,options:src.options!==false,docks:src.docks.map(group),
      floats:src.floats.slice(0,Object.keys(labels).length).map(g=>group(g,3)).filter(g=>g.tabs.length)};
  }
  let loaded=null;
  try{loaded=JSON.parse(localStorage.getItem(storeKey))}catch{}
  let layout=clean(loaded?.layout),saved=[],selected=0;
  if(Array.isArray(loaded?.saved)){
    for(const item of loaded.saved.slice(0,24)){
      const name=typeof item?.name==="string"&&item.name.trim().slice(0,40);
      if(name&&!presetNames.includes(name)&&!saved.some(s=>s.name===name))saved.push({name,layout:clean(item.layout),shortcuts:item.shortcuts&&typeof item.shortcuts==="object"?item.shortcuts:undefined});
    }
  }
  if(Number.isInteger(loaded?.selected)){
    const shift=!loaded.presetCount&&loaded.selected>=4?presetNames.length-4:0;
    selected=clamp(loaded.selected+shift,0,presetNames.length+saved.length-1);
  }
  function save(explicit=false){
    try{localStorage.setItem(storeKey,JSON.stringify({layout,saved,selected,locked,presetCount:presetNames.length}));return true}
    catch{if(explicit)toast("无法写入本地存储，工作区仅本次有效");return false}
  }
  const groups=()=>[...layout.docks,...layout.floats];
  const owner=k=>groups().find(g=>g.tabs.includes(k));
  const isFloat=g=>layout.floats.includes(g);
  const home=k=>Math.max(0,original.findIndex(list=>list.includes(k)));
  const anchorIdx=k=>k==="history"?2:k==="info"||k==="navigator"?0:home(k);
  const boxes=new Map(),panes={},tabs={},homes={};
  const layer=el("div","ps-ws-layer"),ghost=el("div","ps-ws-ghost"),zone=el("div","ps-ws-zone");
  layer.id="ps-ws-layer";area.append(layer,ghost,zone);ghost.hidden=zone.hidden=true;
  const shelf=el("div","ps-ws-stash");shelf.hidden=true;app.append(shelf);
  const dockBlocks=[$("ps-palette"),$("ps-block-inspector"),$("ps-block-layers")];
  const dockBodies=[$("ps-palette-body"),$("ps-inspector-body"),$("ps-bottom-body")];
  const heads=dockBlocks.map(b=>b.firstElementChild);
  const toggles=[$("ps-palette-toggle"),...side.querySelectorAll("[data-block-toggle]")];
  const splitters=[...side.querySelectorAll(".ps-panel-resizer")];
  const handle=el("div","ps-side-resizer");handle.id="ps-side-resizer";handle.tabIndex=0;
  handle.setAttribute("role","separator");handle.setAttribute("aria-orientation","vertical");handle.setAttribute("aria-controls",side.id);
  handle.title="拖动调整右栏宽度，双击恢复默认";handle.setAttribute("aria-label","调整右栏宽度");side.before(handle);
  let active=false,drawing=false,drag=null,task=0,refreshTask=0,z=1,menu=null,locked=loaded?.locked===true,blockClickUntil=0;
  const allowed=()=>!query.matches&&!drawing;
  const bounds=()=>area.getBoundingClientRect();
  function widthLimits(){
    const available=area.clientWidth;
    return {min:252,max:Math.max(252,Math.min(960,Math.floor(available*.59),available-412))};
  }
  function adjustWidth(n,persist=false){
    const {min,max}=widthLimits();
    if(n)side.style.width=clamp(n,min,max)+"px";else side.style.removeProperty("width");
    handle.setAttribute("aria-valuemin",min);handle.setAttribute("aria-valuemax",max);
    handle.setAttribute("aria-valuenow",String(Math.round(side.getBoundingClientRect().width)));
    if(persist){layout.width=n?clamp(n,min,max):0;save()}
  }
  handle.onkeydown=e=>{
    if(e.key==="Home"||e.key==="Enter")adjustWidth(0,true);
    else if(["ArrowLeft","ArrowRight"].includes(e.key))adjustWidth(side.offsetWidth+(e.shiftKey?40:8)*(e.key==="ArrowLeft"?1:-1),true);
    else return;
    e.stopPropagation();e.preventDefault();api.resized();
  };
  handle.ondblclick=()=>{adjustWidth(0,true);api.resized()};
  handle.onpointerdown=e=>{
    if(!active||e.button||drag)return;
    e.preventDefault();handle.setPointerCapture(e.pointerId);
    drag={kind:"sidebar",id:e.pointerId,start:e.clientX,w:side.offsetWidth};
    handle.classList.add("is-dragging");
  };
  const dataKey=["palette","inspectorTab","layerTab"];
  for(const [i,head] of heads.entries())for(const b of head.querySelectorAll("button")){
    const k=b.dataset[dataKey[i]];if(!k)continue;
    const ids={color:"ps-color-picker",swatches:"ps-ws-swatches",grad:"ps-grad-grid",pattern:"ps-pattern-grid"};
    const pane=$(ids[k]||(i===1?"ps-inspector-":"ps-pane-")+k);
    if(!pane)throw Error("Missing panel "+k);
    panes[k]=pane;tabs[k]=b;homes[k]={i,click:b.onclick};
  }
  for(const k of additional){
    const p=el("div","ps-side-pane ps-ws-"+k);p.id="ps-ws-"+k;
    panes[k]=p;tabs[k]=btn(labels[k],labels[k],"");
    if(Object.hasOwn(extras,k)){p.classList.add("ps-ws-extras");api.mountExtra(k,p)}
  }
  for(const k of Object.keys(labels)){
    const t=tabs[k],p=panes[k];t.dataset.wsTab=k;t.type="button";t.setAttribute("aria-controls",p.id);
    p.dataset.wsPane=k;
  }
  const info=panes.info,nav=panes.navigator;
  const infoTitle=el("strong"),infoFields=el("dl"),infoChip=el("span","ps-ws-sample");
  info.append(infoTitle,infoFields);
  const values=[];
  for(const name of ["图像尺寸","颜色模式","当前图层","缩放比例","坐标","像素颜色"]){
    const dt=el("dt","",name),dd=el("dd"),v=el("span");if(name==="像素颜色")dd.append(infoChip);
    dd.append(v);values.push(v);infoFields.append(dt,dd);
  }
  const preview=el("canvas"),frame=el("div","ps-ws-frame"),mat=el("div","ps-ws-mat");
  const zoomBar=el("div","ps-ws-zoom"),minus=btn("缩小","−"),plus=btn("放大","＋"),fit=btn("适合屏幕","适合屏幕"),slider=el("input"),value=el("output");
  slider.type="range";slider.min=-36;slider.max=60;slider.step=.1;slider.setAttribute("aria-label","缩放比例");
  mat.append(preview,frame);zoomBar.append(minus,slider,plus,value,fit);nav.append(mat,zoomBar);
  minus.onclick=()=>api.zoom(api.view().zoom/1.25);plus.onclick=()=>api.zoom(api.view().zoom*1.25);fit.onclick=api.fit;
  slider.oninput=()=>api.zoom(2**(+slider.value/10));
  function pan(e){
    const b=preview.getBoundingClientRect();
    if(b.width&&b.height)api.pan(clamp((e.clientX-b.left)/b.width,0,1),clamp((e.clientY-b.top)/b.height,0,1));
  }
  mat.onpointerdown=e=>{if(!e.button){e.preventDefault();mat.setPointerCapture(e.pointerId);pan(e)}};
  mat.onpointermove=e=>{if(mat.hasPointerCapture(e.pointerId))pan(e)};
  let sample=null,lastImage=null,dirtyPreview=true;
  const compact=el("div","ps-ws-mobile-extras");
  const picker=el("select"),more=btn("更多面板","更多","");
  more.dataset.mobilePanel="extras";more.setAttribute("role","tab");more.setAttribute("aria-selected","false");
  picker.setAttribute("aria-label","更多面板");
  for(const k of additional)picker.add(new Option(labels[k],k));
  picker.value="navigator";picker.onchange=()=>mobileTab("extras");
  side.querySelector(".ps-side-mobile-tabs").append(more);
  compact.hidden=true;compact.append(picker);side.append(compact);
  function mobileTab(name){
    if(active||drawing)return;
    for(const k of additional){
      const pane=panes[k];
      if(pane.parentNode===compact&&k!==picker.value){pane.hidden=true;shelf.append(pane)}
    }
    compact.hidden=name!=="extras";
    liveInfo=liveNav=false;
    if(compact.hidden)return;
    const k=picker.value,pane=panes[k];
    compact.append(pane);pane.hidden=false;api.activate(k);
    liveInfo=k==="info";liveNav=k==="navigator";
    refresh(true);
  }
  const mobileOpen=()=>!active&&!drawing&&!compact.hidden&&side.classList.contains("is-open")&&side.dataset.mobileTab==="extras";
  const isShown=k=>!app.classList.contains("is-immersive")&&(active?owner(k)?.active===k&&!owner(k)?.collapsed:mobileOpen()&&picker.value===k);
  function update(){
    refreshTask=0;
    const inf=isShown("info"),map=isShown("navigator");
    if(!inf&&!map)return;
    const v=api.view();
    if(inf){
      infoTitle.textContent=v.name||"没有打开的文档";
      const current=sample&&v.name?api.read(sample):null;
      const rows=v.name?[v.w+" × "+v.h+" px",v.mode,v.layer,Math.round(v.zoom*100)+"%",current?.pos,current?.hex]:[];
      values.forEach((x,i)=>x.textContent=rows[i]||"—");
      infoChip.style.backgroundColor=current?.hex||"transparent";
    }
    if(!map)return;
    const r=mat.getBoundingClientRect();
    if(!r.width||!r.height||!v.name){preview.hidden=frame.hidden=true;return}
    preview.hidden=frame.hidden=false;
    const s=Math.min((r.width-8)/v.w,(r.height-8)/v.h),w=Math.max(1,Math.round(v.w*s)),h=Math.max(1,Math.round(v.h*s));
    if(dirtyPreview||lastImage!==v.canvas||preview.width!==w*2||preview.height!==h*2){
      preview.width=w*2;preview.height=h*2;preview.style.width=w+"px";preview.style.height=h+"px";
      preview.getContext("2d").drawImage(v.canvas,0,0,w*2,h*2);dirtyPreview=false;lastImage=v.canvas;
    }
    const left=clamp(-v.x/v.zoom/v.w,0,1),top=clamp(-v.y/v.zoom/v.h,0,1);
    const right=clamp((v.vw-v.x)/v.zoom/v.w,left,1),bottom=clamp((v.vh-v.y)/v.zoom/v.h,top,1);
    Object.assign(frame.style,{left:(r.width-w)/2+left*w+"px",top:(r.height-h)/2+top*h+"px",
      width:Math.max(2,(right-left)*w)+"px",height:Math.max(2,(bottom-top)*h)+"px"});
    slider.value=10*Math.log2(v.zoom);value.textContent=Math.round(v.zoom*100)+"%";
  }
  let liveInfo=false,liveNav=false;
  let extraTask=0;
  function updateExtras(){
    if(extraTask)return;
    if(active?!groups().some(g=>!g.collapsed&&Object.hasOwn(extras,g.active)):!mobileOpen())return;
    extraTask=requestAnimationFrame(()=>{
      extraTask=0;
      for(const k of Object.keys(extras))if(isShown(k))api.refreshExtra(k);
    });
  }
  function refresh(changed=false){
    if(changed)updateExtras();
    if(!liveInfo&&!liveNav||!active&&!mobileOpen())return;
    dirtyPreview||=changed;
    if(!refreshTask)refreshTask=requestAnimationFrame(update);
  }
  api.canvas.addEventListener("pointermove",e=>{
    if(!liveInfo||e.buttons)return;sample={x:e.clientX,y:e.clientY};refresh();
  },{passive:true});
  if(typeof ResizeObserver!=="undefined")new ResizeObserver(()=>refresh()).observe(nav);

  function constrain(g){
    const r=bounds();
    g.w=clamp(g.w,248,Math.max(248,r.width-8));g.h=clamp(g.h,140,Math.max(140,r.height-8));
    g.x=clamp(g.x,3,Math.max(3,r.width-g.w-3));g.y=clamp(g.y,3,Math.max(3,r.height-(g.collapsed?36:g.h)-3));
    const b=boxes.get(g);if(!b)return;
    Object.assign(b.box.style,{left:Math.round(g.x)+"px",top:Math.round(g.y)+"px",width:Math.round(g.w)+"px",height:g.collapsed?"auto":Math.round(g.h)+"px"});
  }
  function raise(g){
    const b=boxes.get(g);if(!b||!isFloat(g))return;
    for(const child of layer.children)child.classList.toggle("ws-front",child===b.box);
    b.box.style.zIndex=++z;
  }
  function updateBox(g){
    const b=boxes.get(g);if(!b)return;
    const {box,body,toggle}=b;
    box.hidden=!g.tabs.length;
    box.classList.toggle("is-collapsed",g.collapsed);
    body.hidden=g.collapsed;
    toggle.setAttribute("aria-expanded",String(!g.collapsed));
    toggle.title=g.collapsed?"展开面板组":"折叠面板组";toggle.setAttribute("aria-label",toggle.title);
    box.dataset.activePanel=g.active||"";
    if(box===dockBlocks[0])box.classList.toggle("ps-dock",original[0].includes(g.active));
    if(isFloat(g))box.setAttribute("aria-label",labels[g.active]);
    for(const k of g.tabs){
      const selected=g.active===k;
      tabs[k].setAttribute("aria-selected",String(selected));tabs[k].tabIndex=selected?0:-1;
      if(tabs[k].dataset.palette)tabs[k].setAttribute("aria-pressed",String(selected));
      panes[k].hidden=!selected;
    }
    if(g.active&&!g.collapsed){
      const t=tabs[g.active],strip=b.strip;
      if(t.offsetLeft<strip.scrollLeft)strip.scrollLeft=t.offsetLeft;
      else if(t.offsetLeft+t.offsetWidth>strip.scrollLeft+strip.clientWidth)strip.scrollLeft=t.offsetLeft+t.offsetWidth-strip.clientWidth;
      api.activate(g.active);
    }
    if(isFloat(g))constrain(g);
    liveNav=isShown("navigator");liveInfo=isShown("info");
    refresh(true);
  }
  function collapse(g,value=!g.collapsed){
    if(!active||!g)return;
    g.collapsed=value;updateBox(g);save();api.resized();
  }
  function makeBox(g,i){
    const floating=i>=3,box=floating?el("section","ps-ws-window ps-panel-block"):dockBlocks[i];
    const head=floating?el("div","ps-panel-tabs"):heads[i],body=floating?el("div","ps-panel-body"):dockBodies[i];
    const toggle=floating?btn("折叠面板组","⌃","ps-block-toggle"):toggles[i];
    const strip=el("div","ps-ws-tabs"),grip=el("div","ps-ws-grip"),options=btn("面板选项","≡","ps-ws-options");
    const b={box,head,body,toggle,strip};boxes.set(g,b);
    box.classList.add("ps-ws-group");head.classList.add("ps-ws-head");head.removeAttribute("role");
    grip.title=locked?"已锁定面板拖动":"拖动面板组";head.classList.toggle("is-locked",locked);strip.setAttribute("role","tablist");
    strip.onwheel=e=>{
      if(strip.scrollWidth<=strip.clientWidth)return;
      e.preventDefault();strip.scrollLeft+=e.deltaX||e.deltaY;
    };
    toggle.onclick=()=>collapse(g);
    options.setAttribute("aria-haspopup","menu");options.onclick=()=>panelMenu(g,options);
    head.replaceChildren(grip,strip,toggle,options);
    if(floating){
      const close=btn("关闭面板","×","ps-ws-close");
      close.onclick=()=>removePanel(g.active);head.append(close);
      box.setAttribute("role","region");box.setAttribute("aria-label",labels[g.active]);
      box.append(head,body);layer.append(box);
      for(const dir of ["n","ne","e","se","s","sw","w","nw"]){
        const edge=el("div","ps-ws-edge");edge.dataset.edge=dir;
        edge.onpointerdown=e=>begin(e,g,"edge",null,dir);box.append(edge);
      }
      box.onpointerdown=()=>raise(g);raise(g);
    }else{
      box.style.height=g.height?g.height+"px":"";
      box.style.flex=g.height?"0 1 "+g.height+"px":"";
    }
    for(const k of g.tabs){
      const t=tabs[k];
      t.hidden=false;t.title=labels[k];t.setAttribute("role","tab");t.onclick=()=>show(k);
      t.onkeydown=e=>{
        const right=e.key==="ArrowRight";if(!right&&e.key!=="ArrowLeft")return;
        const next=g.tabs[(g.tabs.indexOf(k)+(right?1:-1)+g.tabs.length)%g.tabs.length];
        e.preventDefault();e.stopPropagation();
        if(e.shiftKey&&!locked){const a=g.tabs.indexOf(k),n=g.tabs.indexOf(next);[g.tabs[n],g.tabs[a]]=[k,next];rebuild();tabs[k].focus()}
        else{show(next);tabs[next].focus()}
      };
      strip.append(t);body.append(panes[k]);
    }
    head.oncontextmenu=e=>{e.preventDefault();const k=e.target.closest("[data-ws-tab]")?.dataset.wsTab;if(k)show(k);panelMenu(g,options)};
    head.onpointerdown=e=>{
      const key=e.target.closest("[data-ws-tab]")?.dataset.wsTab;
      if(!key&&e.target.closest("button"))return;
      begin(e,g,key?"tab":"group",key);
    };
    head.ondblclick=e=>{if(!e.target.closest("button:not([data-ws-tab])"))collapse(g)};
  }
  function unmount(){
    dismiss();
    for(const k of Object.keys(tabs)){
      const t=tabs[k];panes[k].hidden=true;t.hidden=true;shelf.append(t,panes[k]);
    }
    layer.replaceChildren();boxes.clear();z=1;
  }
  function chrome(){
    app.classList.toggle("ws-hide-tools",active&&layout.tools===false);
    app.classList.toggle("ws-hide-options",active&&layout.options===false);
  }
  function chromeItem(k){
    return {label:k==="options"?"选项":"工具",checked:layout[k]!==false,run:()=>{
      app.classList.remove("is-immersive");layout[k]=layout[k]===false;chrome();save();api.resized();
    }};
  }
  function rebuild(persist=true){
    if(!active)return;
    unmount();chrome();
    layout.floats=layout.floats.filter(g=>g.tabs.length);
    const used=layout.docks.map(g=>!!g.tabs.length);
    side.classList.toggle("ps-ws-empty",!used.some(Boolean));handle.hidden=!used.some(Boolean);
    splitters.forEach((s,i)=>s.hidden=!used[i]||!used.slice(i+1).some(Boolean));
    adjustWidth(layout.width);
    const list=groups();
    list.forEach(makeBox);
    list.forEach(updateBox);
    if(persist)save();
    api.resized();
  }
  function legacy(){
    unmount();active=false;chrome();liveInfo=liveNav=false;handle.hidden=true;
    side.style.removeProperty("width");side.classList.remove("ps-ws-empty");
    splitters.forEach(s=>s.hidden=false);
    for(const [i,head] of heads.entries()){
      const body=dockBodies[i],box=dockBlocks[i],toggle=toggles[i];
      box.classList.remove("ps-ws-group","is-collapsed");head.classList.remove("ps-ws-head");box.hidden=body.hidden=false;
      box.style.height=box.style.flex="";
      head.oncontextmenu=head.onpointerdown=head.ondblclick=null;
      head.replaceChildren(toggle);toggle.onclick=()=>api.fold(anchors[i]);toggle.setAttribute("aria-expanded","true");
      if(i)head.setAttribute("role","tablist");
    }
    for(const [k,h] of Object.entries(homes)){
      const t=tabs[k],p=panes[k];
      t.hidden=k==="history";t.tabIndex=0;t.removeAttribute("role");t.onclick=h.click;t.onkeydown=null;
      heads[h.i].insertBefore(t,toggles[h.i]);dockBodies[h.i].append(p);
    }
    dockBlocks[0].classList.add("ps-dock");
    api.defaults();
  }
  function changeMode(isDrawing=drawing){
    drawing=isDrawing;
    if(active===allowed()){
      if(drawing)compact.hidden=true;
      return;
    }
    if(drag)finish(null,true);
    if(allowed()){
      active=true;compact.hidden=true;api.closeHistory();rebuild(false);
    }else legacy();
    api.resized();
  }
  function removeFrom(g,k){
    const idx=g?.tabs.indexOf(k)??-1;if(idx<0)return;
    g.tabs.splice(idx,1);if(g.active===k)g.active=g.tabs[Math.min(idx,g.tabs.length-1)];
  }
  function removePanel(k){
    const g=owner(k);if(!g)return;
    removeFrom(g,k);rebuild();
  }
  function place(w,h){
    const aw=area.clientWidth,ah=area.clientHeight,right=Math.max(16,aw-side.offsetWidth-w-20);
    const x=[right,68],y=[38,Math.max(8,ah-h-20)];
    for(const b of layout.floats){
      x.push(b.x-w-12,b.x+b.w+12);y.push(b.y-h-12,b.y+b.h+12);
    }
    let best=Infinity,point={x:right,y:38};
    for(const top of y)for(const left of x){
      if(left<4||top<3||left>right||top+h>ah-3)continue;
      let cost=0;
      for(const b of layout.floats){
        const overlap=Math.max(0,Math.min(left+w,b.x+b.w)-Math.max(left,b.x));
        const block=Math.max(0,Math.min(top+h,b.y+(b.collapsed?36:b.h))-Math.max(top,b.y));
        // Keep both title bars usable, even when full panels won't fit.
        cost+=overlap*(block+(Math.abs(top-b.y)<36?1000:0));
      }
      if(cost<best){point={x:left,y:top};best=cost}
    }
    return point;
  }
  function move(keys,to,index,rect){
    const source=owner(keys[0]);
    const focus=keys.includes(source?.active)?source.active:keys[0];
    const pos=typeof index==="number"?index:to?.tabs.length;
    const n=to?.tabs.slice(0,pos).filter(k=>!keys.includes(k)).length||0;
    for(const k of keys)removeFrom(owner(k),k);
    if(to){to.tabs.splice(n,0,...keys);to.active=focus;to.collapsed=false}
    else{
      const w=318,h=Math.min(area.clientHeight-44,({layers:430,history:400,info:228,navigator:268,character:272,paragraph:243,charStyles:348,paraStyles:377,glyphs:420,measurements:354,comps:330,notes:304,histogram:334,timeline:328,actions:402,brushes:402,toolPresets:334,cloneSource:346,shapes:430,styles:326,materials:430})[focus]||328);
      to={...dock([...keys],focus),w,h,...(rect||place(w,h))};
      layout.floats.push(to);
    }
    rebuild();raise(to);
  }
  function show(k){
    if(!byName(k))return;
    if(!active){
      if(additional.includes(k)&&!drawing){picker.value=k;api.showMore();return}
      api.mobile(k);return;
    }
    app.classList.remove("is-immersive");
    const g=owner(k);
    if(!g){
      const separate=additional.includes(k)||k==="history";
      move([k],separate?null:layout.docks[anchorIdx(k)]);return;
    }
    g.active=k;g.collapsed=false;updateBox(g);raise(g);save();
  }
  function toggle(k){
    if(!active){
      if(additional.includes(k)?isShown(k):api.mobileVisible(k))api.hideMore();
      else show(k);
      return;
    }
    if(isShown(k))removePanel(k);else show(k);
  }
  function moveHome(g,all=false){
    move(all?[...g.tabs]:[g.active],layout.docks[anchorIdx(g.active)]);
  }
  function dismiss(){menu?.remove();menu=null}
  function panelMenu(g,button){
    dismiss();
    const root=menu=el("div","ps-ws-menu ps-menu-drop");root.setAttribute("role","menu");
    const entry=(s,fn,off=false)=>{
      const b=btn(s,s,"ps-menu-item");b.disabled=off;b.setAttribute("role","menuitem");b.onclick=()=>{dismiss();fn()};root.append(b);
    };
    const line=()=>root.append(el("hr","ps-menu-sep"));
    const actions=api.panelActions?.(g.active)||[];
    for(const item of actions)entry(item.label,item.run,item.disabled);
    if(actions.length)line();
    for(const k of g.tabs)entry((g.active===k?"✓  ":"　 ")+labels[k],()=>show(k));
    line();
    entry("浮动面板",()=>move([g.active]),isFloat(g)&&g.tabs.length===1);
    entry("浮动面板组",()=>move([...g.tabs]),isFloat(g)||g.tabs.length<2);
    entry("停靠面板",()=>moveHome(g),g===layout.docks[anchorIdx(g.active)]);
    if(isFloat(g)&&g.tabs.length>1)entry("停靠面板组",()=>moveHome(g,true));
    entry(g.collapsed?"展开面板组":"折叠面板组",()=>collapse(g));
    line();entry("关闭面板",()=>removePanel(g.active));
    if(g.tabs.length>1)entry("关闭面板组",()=>{g.tabs=[];g.active=null;rebuild()});
    app.append(root);const r=button.getBoundingClientRect();
    root.style.left=clamp(r.right-root.offsetWidth,6,innerWidth-root.offsetWidth-6)+"px";
    root.style.top=clamp(r.bottom+3,6,innerHeight-root.offsetHeight-6)+"px";
    root.onkeydown=e=>{
      if(e.key==="Escape"){dismiss();button.focus();e.preventDefault();e.stopPropagation()}
      if(e.key!=="ArrowUp"&&e.key!=="ArrowDown")return;
      const items=[...root.querySelectorAll("button:enabled")];e.preventDefault();e.stopPropagation();
      items[(items.indexOf(document.activeElement)+(e.key==="ArrowUp"?-1:1)+items.length)%items.length]?.focus();
    };
    root.querySelector("button")?.focus({preventScroll:true});
  }
  document.addEventListener("pointerdown",e=>{
    // Only discard the synthetic click generated by the completed drag.
    blockClickUntil=0;
    if(menu&&!menu.contains(e.target))dismiss();
  },true);
  document.addEventListener("click",e=>{
    if(e.detail&&performance.now()<blockClickUntil&&e.target.closest?.(".ps-ws-head,.ps-ws-edge")){
      e.preventDefault();e.stopImmediatePropagation();
    }
  },true);

  function begin(e,g,kind,key,dir){
    if(!active||drag||e.button!==0||!e.isPrimary||locked&&kind!=="edge")return;
    const b=boxes.get(g),r=b.box.getBoundingClientRect(),a=bounds();
    if(kind==="edge"||!key)e.preventDefault();
    drag={kind,id:e.pointerId,g,key,dir,sx:e.clientX,sy:e.clientY,box:b.box,
      x:r.left-a.left,y:r.top-a.top,w:r.width,h:g.collapsed?g.h||300:r.height,
      all:kind==="group"||g.tabs.length===1,area:a,dx:0,dy:0};
    if(kind==="edge")b.box.setPointerCapture(e.pointerId);
  }
  function destination(d,x,y){
    const groupElement=document.elementsFromPoint(x,y).map(e=>e.closest?.(".ps-ws-group")).find(e=>e&&(!d.all||e!==d.box));
    if(groupElement){
      const target=groups().find(g=>boxes.get(g).box===groupElement);
      if(target){
        const box=boxes.get(target),r=box.box.getBoundingClientRect(),head=box.head.getBoundingClientRect();
        if(d.g===target&&(y>head.bottom||x<head.left||y<head.top))return null;
        if(y<=head.bottom){
          let i=target.tabs.findIndex(k=>{const b=tabs[k].getBoundingClientRect();return x<b.left+b.width/2});
          if(i<0)i=target.tabs.length;
          const edge=i===target.tabs.length?tabs[target.tabs.at(-1)].getBoundingClientRect().right:tabs[target.tabs[i]].getBoundingClientRect().left;
          return {target,i,x:clamp(edge-2,r.left,r.right-4),y:head.top,w:4,h:head.height};
        }
        return {target,x:r.left,y:r.top,w:r.width,h:r.height};
      }
    }
    const a=d.area;
    if(x>=a.right-36){
      const i=clamp(Math.floor((y-a.top)/a.height*3),0,2);
      return {target:layout.docks[i],x:a.right-(side.offsetWidth||300),y:a.top+i*a.height/3,w:side.offsetWidth||300,h:a.height/3};
    }
    return null;
  }
  function drawDrag(){
    task=0;
    const d=drag;if(!d)return;
    if(d.kind==="sidebar"){
      if(d.next!=null)adjustWidth(d.next);return;
    }
    if(!d.moved)return;
    const {g,dx,dy,dir,area:a}=d;
    if(d.kind==="edge"){
      const l=dir.includes("w")?clamp(d.x+dx,3,d.x+d.w-248):d.x;
      const t=dir.includes("n")?clamp(d.y+dy,3,d.y+d.h-140):d.y;
      const r=dir.includes("e")?clamp(d.x+d.w+dx,l+248,a.width-3):d.x+d.w;
      const b=dir.includes("s")?clamp(d.y+d.h+dy,t+140,a.height-3):d.y+d.h;
      Object.assign(g,{x:l,y:t,w:r-l,h:b-t});constrain(g);return;
    }
    const x=d.sx+dx,y=d.sy+dy;
    const target=d.target=d.force?null:destination(d,x,y);
    zone.hidden=!target;
    if(target)Object.assign(zone.style,{left:target.x-a.left+"px",top:target.y-a.top+"px",width:target.w+"px",height:target.h+"px"});
    if(d.all&&isFloat(g)){
      d.box.style.transform="translate3d("+Math.round(dx)+"px,"+Math.round(dy)+"px,0)";
    }else{
      ghost.hidden=false;
      ghost.style.transform="translate3d("+Math.round(x-a.left-38)+"px,"+Math.round(y-a.top-14)+"px,0)";
    }
  }
  function schedule(){if(!task)task=requestAnimationFrame(drawDrag)}
  function motion(e){
    const d=drag;if(!d||d.id!==e.pointerId)return;
    if(d.kind==="sidebar"){d.next=Math.max(1,d.w+d.start-e.clientX);schedule();return}
    d.dx=e.clientX-d.sx;d.dy=e.clientY-d.sy;d.force=e.ctrlKey||e.metaKey;
    if(!d.moved){
      if(Math.hypot(d.dx,d.dy)<(e.pointerType==="touch"?8:4))return;
      d.moved=true;
      d.box.setPointerCapture(e.pointerId);d.box.classList.add("ws-moving");
      area.classList.add("ws-active-drag");
      ghost.textContent=d.key?tabs[d.key].textContent:d.g.tabs.map(k=>tabs[k].textContent).join(" · ");
    }
    e.preventDefault();schedule();
  }
  function finish(e,cancel=false){
    const d=drag;if(!d||e&&e.pointerId!==d.id)return;
    cancelAnimationFrame(task);task=0;
    if(!cancel)drawDrag();
    drag=null;ghost.hidden=zone.hidden=true;area.classList.remove("ws-active-drag");
    if(d.kind==="sidebar"){
      handle.classList.remove("is-dragging");
      if(cancel)adjustWidth(layout.width);
      else if(d.next!=null)adjustWidth(d.next,true);
      api.resized();return;
    }
    if(!d.moved)return;
    blockClickUntil=performance.now()+220;
    const {g,box}=d;box.style.transform="";box.classList.remove("ws-moving");
    if(d.kind==="edge"){
      if(cancel){Object.assign(g,{x:d.x,y:d.y,w:d.w,h:d.h});constrain(g)}
      else save();
      return;
    }
    if(cancel)return;
    const keys=d.all?[...g.tabs]:[d.key];
    if(d.target)move(keys,d.target.target,d.target.i);
    else if(d.all&&isFloat(g)){
      g.x=d.x+d.dx;g.y=d.y+d.dy;constrain(g);save();
    }else{
      const w=clamp(d.w,266,520),h=clamp(d.h,218,660);
      move(keys,null,null,{x:d.sx+d.dx-d.area.left-Math.min(w-60,Math.max(36,d.sx-d.area.left-d.x)),
        y:d.sy+d.dy-d.area.top-15,w,h});
    }
  }
  window.addEventListener("pointermove",motion,{capture:true,passive:false});
  window.addEventListener("pointerup",e=>finish(e),true);
  window.addEventListener("pointercancel",e=>finish(e,true),true);
  window.addEventListener("lostpointercapture",e=>{
    if(drag&&e.target===(drag.kind==="sidebar"?handle:drag.box))finish(e,true);
  },true);
  window.addEventListener("blur",()=>{finish(null,true);dismiss()});
  window.addEventListener("keydown",e=>{
    if(e.key==="Escape"&&(drag||menu)){e.preventDefault();e.stopImmediatePropagation();finish(null,true);dismiss()}
  },true);
  for(const [i,s] of splitters.entries()){
    const remember=()=>{
      if(!active)return;
      layout.docks[i].height=parseInt(dockBlocks[i].style.height,10)||0;
      save();
    };
    for(const ev of ["pointerup","lostpointercapture","dblclick","keydown"])s.addEventListener(ev,remember);
  }
  function sized(){
    if(!active)return;
    adjustWidth(layout.width);
    for(const g of layout.floats)constrain(g);
    refresh();
  }
  window.addEventListener("resize",sized,{passive:true});
  if(typeof ResizeObserver!=="undefined")new ResizeObserver(sized).observe(area);
  query.addEventListener("change",()=>changeMode());
  function restoreKeys(i){
    const keys=saved[i-presetNames.length]?.shortcuts;
    if(keys)api.restoreShortcuts(keys);
  }
  function choose(i){
    if(i<0||i>=presetNames.length+saved.length)return;
    selected=i;
    layout=i<presetNames.length?builtin(i):clean(saved[i-presetNames.length].layout);restoreKeys(i);
    app.classList.remove("is-immersive");
    rebuild();save(true);
  }
  function manage(remove=false){
    const dlg=el("dialog","ps-modal ps-ws-dialog"),form=el("form"),title=el("h3","",remove?"删除工作区":"新建工作区");
    const field=el(remove?"select":"input"),hint=el("small"),footer=el("div","ps-dialog-foot");
    const ok=btn(remove?"删除":"保存",remove?"删除":"保存","ps-btn primary"),cancel=btn("取消","取消","ps-btn");
    const body=el("div","ps-dialog-body");
    const include=el("label","ps-ws-include"),check=el("input");
    check.type="checkbox";include.append(check,el("span","","同时保存快捷键和菜单"));
    field.setAttribute("aria-label","工作区名称");
    if(remove){
      for(const [i,item] of saved.entries())field.add(new Option(item.name,String(i)));
      field.selectedIndex=Math.max(0,selected-presetNames.length);
      hint.textContent="仅删除已保存的布局，文档内容不变。";
    }else{
      field.type="text";field.maxLength=40;field.required=true;
      field.value="工作区 "+(saved.length+1);
      hint.textContent="保存面板位置、分组、折叠状态和右栏宽度。";
    }
    ok.type="submit";cancel.onclick=()=>dlg.close();
    form.onsubmit=e=>{
      e.preventDefault();
      if(remove){
        const i=field.selectedIndex;if(i<0)return;
        saved.splice(i,1);
        if(selected===i+presetNames.length)selected=0;
        else if(selected>i+presetNames.length)selected--;
      }else{
        const name=field.value.trim();
        if(!name||presetNames.includes(name)||saved.some(s=>s.name===name)){
          hint.textContent="请输入不同的工作区名称";field.focus();return;
        }
        if(saved.length>=24){hint.textContent="已保存 24 个工作区，请先删除一个";return}
        saved.push({name,layout:clean(layout),shortcuts:check.checked?api.shortcutData():undefined});selected=presetNames.length+saved.length-1;
      }
      save(true);dlg.close();
    };
    footer.append(cancel,ok);body.append(title,field,hint);if(!remove)body.append(include);form.append(body,footer);dlg.append(form);
    dlg.onclose=()=>dlg.remove();document.body.append(dlg);dlg.showModal();
    if(!remove)field.select();
  }
  const workspaceNames=()=>[...presetNames,...saved.map(s=>s.name)];
  function preferenceOptions(){
    const {min,max}=widthLimits(),names=workspaceNames();
    const width=n=>n?clamp(n,min,max):0;
    return {min,max,locked,selected,names,width:width(layout.width),
      widths:[...presetNames.map((_,i)=>width(builtin(i).width)),...saved.map(s=>width(s.layout.width))]};
  }
  function applyWorkspace({index,width,lock}){
    if(!active)return;
    locked=!!lock;
    if(index>=0&&index<workspaceNames().length){
      selected=index;layout=index<presetNames.length?builtin(index):clean(saved[index-presetNames.length].layout);restoreKeys(index);
      app.classList.remove("is-immersive");
    }
    const {min,max}=widthLimits();
    if(width!==undefined)layout.width=width?clamp(Math.round(width),min,max):0;
    rebuild();
  }
  function workspaces(){
    const names=workspaceNames();
    const order=[0,4,5,2,1,3,...saved.map((_,i)=>i+presetNames.length)];
    return [...order.map(i=>({label:i?names[i]:"基本功能（默认）",checked:i===selected,radio:true,run:()=>choose(i)})),
      "---",{label:"复位「"+names[selected]+"」",run:()=>choose(selected)},
      {label:"新建工作区…",run:()=>manage()},
      {label:"保存当前布局",disabled:selected<presetNames.length,run:()=>{
        if(selected>=presetNames.length){const row=saved[selected-presetNames.length];row.layout=clean(layout);if(row.shortcuts)row.shortcuts=api.shortcutData();if(save(true))toast("已保存当前布局")}
      }},
      {label:"删除工作区…",disabled:!saved.length,run:()=>manage(true)},
      "---",{label:"键盘快捷键和菜单…",run:()=>api.shortcuts()},
      {label:"锁定工作区",checked:locked,run:()=>applyWorkspace({lock:!locked})}];
  }
  function arrange(){
    const reset=()=>choose(0);
    return [
      {label:"浮动所有面板组",disabled:!layout.docks.some(g=>g.tabs.length),run:()=>{
        const list=layout.docks.filter(g=>g.tabs.length);
        const w=clamp(Math.floor((area.clientWidth-116)/list.length)-12,258,344);
        for(const [i,g] of list.entries()){
          layout.floats.push({...g,x:72+i*(w+12),y:44,w,h:Math.min(area.clientHeight-80,548)});
          layout.docks[layout.docks.indexOf(g)]=dock([]);
        }
        rebuild();
      }},
      {label:"停靠所有面板",disabled:!layout.floats.length,run:()=>{
        for(const g of layout.floats)for(const k of g.tabs){
          const dest=layout.docks[anchorIdx(k)];dest.tabs.push(k);dest.active??=k;dest.collapsed=false;
        }
        layout.floats=[];rebuild();
      }},
      {label:"展开全部面板组",run:()=>{for(const g of groups())g.collapsed=false;rebuild()}},
      {label:"全部折叠",run:()=>{for(const g of groups())g.collapsed=true;rebuild()}},
      "---",{label:"重置面板布局",run:reset}];
  }
  function item(k,kbd){
    return {label:labels[k],kbd,checked:active||additional.includes(k)?isShown(k):api.mobileVisible(k),run:()=>toggle(k)};
  }
  changeMode();if(!active){handle.hidden=true;for(const k of additional)shelf.append(panes[k])}
  return {enabled:()=>active,show,toggle,arrange,workspaces,chromeItem,preferenceOptions,applyWorkspace,item,refresh,updateExtras,mobileTab,changeMode,
    shown:isShown,fold:(id,value)=>{
      const g=layout.docks[anchors.indexOf(id)];
      if(g&&active)collapse(g,value===undefined?!g.collapsed:!value);
    }};
}
