// Conium Acid 的工具箱 · Photoshop 专业网页修图引擎（100% 本地处理，仿 PS 交互，适配桌面与移动端）
(function(){
  "use strict";
  const app=document.getElementById("ps-app");
  if(!app)return;

  const $=id=>document.getElementById(id);
  const display=$("ps-display"),dctx=display.getContext("2d");
  const viewCanvas=$("ps-view"),viewCtx=viewCanvas?viewCanvas.getContext("2d"):null;
  const overlay=$("ps-overlay"),octx=overlay.getContext("2d");
  const cropScreen=$("ps-crop-screen"),cropSctx=cropScreen?cropScreen.getContext("2d"):null;
  const canvasArea=$("ps-canvas-area"),stageWrap=$("ps-stage-wrap"),checker=$("ps-checker");
  const optsBar=$("ps-opts"),layerListEl=$("ps-layer-list"),hud=$("ps-hud"),toastEl=$("ps-toast");
  const sideEl=$("ps-side"),zoomRead=$("ps-zoom-read"),brushCursor=$("ps-brush-cursor");
  const blendSel=$("ps-blend-mode"),layerOpRange=$("ps-layer-opacity"),layerOpVal=$("ps-layer-opacity-val");
  const docNameEl=$("ps-doc-name"),docMetaEl=$("ps-doc-meta"),histListEl=$("ps-hist-list");
  let drawingMode=null;
  let textMorePop=null,textMoreKind="",textMoreAnchor=null;
  // 画布视口矩形缓存：避免笔触 pointermove 在写入光标/笔压 DOM 后，再调
  // getBoundingClientRect() 强制同步整页样式与布局（大页面每帧会卡数毫秒）。
  let viewRect=null;
  function refreshViewRect(){viewRect=canvasArea.getBoundingClientRect();return viewRect}
  function viewBox(){return viewRect||refreshViewRect()}

  /* ---------- 界面主题：默认专业深色工作区，可切换浅色，记忆到 localStorage ---------- */
  const PS_THEME_KEY="conium.ps.theme.v1";
  let psTheme="dark";
  try{if(localStorage.getItem(PS_THEME_KEY)==="light")psTheme="light"}catch{}
  function applyPsTheme(t,remember){
    psTheme=t==="light"?"light":"dark";
    document.documentElement.setAttribute("data-ps-theme",psTheme);
    const b=$("ps-theme-btn");
    if(b){
      b.setAttribute("aria-pressed",String(psTheme==="light"));
      const tip=psTheme==="light"?"切换到深色界面":"切换到浅色界面";
      b.title=tip;b.setAttribute("aria-label",tip);
    }
    if(remember)try{localStorage.setItem(PS_THEME_KEY,psTheme)}catch{}
  }
  applyPsTheme(psTheme,false);

  /* ---------- 左侧工具栏：可在窄条 / 展开（显示工具名称）之间切换 ---------- */
  const PS_TOOLS_KEY="conium.ps.tools.v1";
  let toolsExpanded=false;
  try{toolsExpanded=localStorage.getItem(PS_TOOLS_KEY)==="1"}catch{}
  function applyToolsExpanded(on,remember){
    toolsExpanded=!!on;
    app.classList.toggle("is-tools-expanded",toolsExpanded);
    const b=$("ps-tools-toggle");
    if(b){
      b.setAttribute("aria-expanded",String(toolsExpanded));
      const tip=toolsExpanded?"收起工具栏":"展开工具栏（显示工具名称）";
      b.title=tip;b.setAttribute("aria-label",tip);
    }
    if(remember)try{localStorage.setItem(PS_TOOLS_KEY,toolsExpanded?"1":"0")}catch{}
    if(docs.length)requestAnimationFrame(()=>{if(docs.length)fitView()});
  }

  let W=1280,H=720,docName="未命名-1.png",dirty=false;
  let zoom=1,panX=40,panY=30;
  let tool="brush",fgColor="#1c5bdc",bgColor="#ffffff";
  let layerPanelTab="layers",inspectorPanelTab="props",libraryTabBuilt=false;
  let layers=[],activeIdx=0,layerSeq=1,editingMask=false;
  let history=[],histIdx=-1,MAX_HIST=50;
  let selection=null,lastSelection=null; // 已确认选区使用 alpha 蒙版。
  let selFloatBuf=null; // 选区像素浮动层（支持多次停顿续拖不破坏中途经过的底层像素）
  const savedSelections=new Map();
  let appClip=null,lastFilter=null,lastFilterParams=null,fillPickMode=false;
  let healSrc=null,quickAcc=null,quickLast=null,lastSeed=null;
  let penPath=null,penHover=null,paths=[],activePathIdx=-1;
  let snapshots=[],histSourceIdx=0;
  const filterDlg=$("ps-filter"),selMaskDlg=$("ps-selmask");
  let cropRect=null;
  let xform=null; // {items?, selectionOnly?, origMask?, bx,by,bw,bh, cx,cy, sx,sy, rot}
  let textEdit=null; // {el, textarea, x,y,w,h, editingLayerId}
  let cloneSrc=null; // {x,y,offsetX,offsetY,active}
  let spaceDown=false,toastTimer=0,antsOffset=0,adjBackup=null;
  let showRulers=true,showGuides=true,snapEnabled=true,showPixelGrid=true;
  let gridConfig={show:false,type:"square",size:64,columns:12,gutter:20,margin:40,baseline:24,color:"#38bdf8",opacity:28};
  const snapTo={canvas:true,guides:true,layers:true,grid:true};
  let symMode="off",layerSearchQuery="",layerFilter=null;
  const SYM_MODES=["off","vertical","horizontal","both"];
  const SYM_LABELS={off:"对称：关",vertical:"对称：左右",horizontal:"对称：上下",both:"对称：四向"};
  function symmetryPoints(x,y){
    const out=[[x,y]];
    if(symMode==="vertical"||symMode==="both")out.push([W-x,y]);
    if(symMode==="horizontal"||symMode==="both")out.push([x,H-y]);
    if(symMode==="both")out.push([W-x,H-y]);
    return out;
  }
  let guides=[]; // {axis:'h'|'v', pos:number}
  let smartLines=[]; // {axis:'h'|'v', pos:number}
  const rulerX=$("ps-ruler-x"),rulerY=$("ps-ruler-y");
  const selFloat=$("ps-sel-float"),scrollXEl=$("ps-scroll-x"),scrollYEl=$("ps-scroll-y");
  const scrollXThumb=$("ps-scroll-x-thumb"),scrollYThumb=$("ps-scroll-y-thumb");
  const fillDlg=$("ps-fill-dialog"),strokeDlg=$("ps-stroke-dialog");

  const DEFAULT_TEXT_FONT="HarmonyOS Sans SC",FALLBACK_TEXT_FONT="Microsoft YaHei",FONT_LAST_KEY="ps-text-last-font-v1";
  const toolOpts={
    feather:0,lassoMode:"free",textLeading:125,textTracking:0,
    autoSelect:true,showTransform:false,alignTo:"canvas",
    selShape:"rect",selMode:"replace",wandContiguous:true,wandAllLayers:false,
    brushSize:18,brushHard:75,brushOpacity:100,brushFlow:100,brushSmooth:0,brushSpacing:12,brushShape:"round",brushMode:"source-over",brushPreset:"studio-pen",
    pencilSize:1,pencilOpacity:100,pencilShape:"round",pencilMode:"source-over",pencilAutoErase:false,
    eraserSize:28,eraserHard:80,eraserOpacity:100,eraserFlow:100,eraserSpacing:18,eraserShape:"round",eraserMode:"source-over",eraserType:"brush",
    cloneSize:30,cloneHard:65,
    healSize:40,healHard:70,quickSize:36,quickTol:30,histSize:36,wGroup:"wand",
    mosaicSize:32,mosaicMode:"mosaic",mosaicStrength:12,
    tolerance:32,
    gradType:"linear",gradPresetIdx:0,gradReverse:false,gradDither:false,
    shapeType:"rect",shapeFill:true,shapeStroke:true,shapeWidth:4,shapeSides:5,shapePoints:5,shapeInner:48,shapeCustom:"heart",shapeLockRatio:true,
    replaceSize:36,replaceHard:80,replaceTol:32,replaceOpacity:100,replaceMode:"hue",
    mixerSize:42,mixerHard:20,mixerMix:50,mixerWet:35,mixerFlow:60,
    textFont:DEFAULT_TEXT_FONT,textWeight:"400",textItalic:false,textUnderline:false,textStrike:false,textSize:48,textAlign:"left",textColor:"#000000",textWarp:"none",textWarpBend:50,textVerticalLatin:true,
    cropRatio:"free",cropPreset:"custom",cropPpi:300,cropDelete:true,cropFill:"transparent",textDir:"horizontal"
  };

  const BRUSH_GROUP=["brush","pencil","replaceColor","mixer"];
  const SHAPE_CYCLE=["rect","roundrect","ellipse","triangle","polygon","star","line","arrow","custom"];
  let lastBrushTool="brush";
  function clearFlyoutHover(g){clearTimeout(g._hoverOpen);clearTimeout(g._hoverClose);g._hoverOpen=0;g._hoverClose=0}
  function closeToolFlyouts(){
    for(const g of document.querySelectorAll(".ps-tool-group")){clearFlyoutHover(g);g.classList.remove("is-open");const f=g.querySelector("[data-tool-flyout]");if(f)f.hidden=true}
  }
  function openToolFlyout(group){
    const f=group?.querySelector("[data-tool-flyout]");if(!f)return;
    const wasOpen=!f.hidden;closeToolFlyouts();
    if(wasOpen)return;
    f.hidden=false;group.classList.add("is-open");
    // 飞出菜单统一使用 fixed 定位：工具栏本身是滚动容器（overflow 会裁切子元素），fixed 可同时适配桌面和手机
    f.style.position="fixed";f.style.bottom="auto";f.style.right="auto";
    const r=group.getBoundingClientRect(),fw=f.offsetWidth||180,fh=f.offsetHeight||200,vw=innerWidth,vh=innerHeight;
    let left=r.right+6;
    if(left+fw>vw-5)left=Math.max(5,r.left-fw-6);
    let top=Math.min(Math.max(r.top-4,5),Math.max(5,vh-fh-5));
    f.style.left=left+"px";f.style.top=top+"px";
  }
  function syncToolGroups(){
    const bg=document.querySelector('.ps-tool-group[data-tool-group="brush"]');
    if(bg){
      const cur=BRUSH_GROUP.includes(tool)?tool:(lastBrushTool||"brush");
      const src=bg.querySelector(`[data-subtool="${cur}"]`)||bg.querySelector('[data-subtool="brush"]');
      const main=bg.querySelector("[data-group-main]");
      if(src&&main){
        const ico=main.querySelector(".ps-tool-ico"),nm=main.querySelector(".ps-tool-name");
        if(ico)ico.innerHTML=src.querySelector("svg")?.outerHTML||"";
        if(nm)nm.textContent=(src.querySelector("span")?.textContent||cur).replace("工具","");
        main.dataset.tool=cur;
        main.setAttribute("aria-pressed",String(BRUSH_GROUP.includes(tool)));
      }
      for(const b of bg.querySelectorAll("[data-subtool]"))b.setAttribute("aria-pressed",String(b.dataset.subtool===cur));
    }
    const tg=document.querySelector('.ps-tool-group[data-tool-group="text"]');
    if(tg){
      const cur=toolOpts.textDir==="vertical"?"vtext":"text";
      const src=tg.querySelector(`[data-subtool="${cur}"]`)||tg.querySelector('[data-subtool="text"]');
      const main=tg.querySelector("[data-group-main]");
      if(src&&main){
        const ico=main.querySelector(".ps-tool-ico"),nm=main.querySelector(".ps-tool-name");
        if(ico)ico.innerHTML=src.querySelector("svg")?.outerHTML||"";
        if(nm)nm.textContent=cur==="vtext"?"直排文字":"横排文字";
        main.dataset.tool=cur;
        main.setAttribute("aria-pressed",String(tool==="text"));
      }
      for(const b of tg.querySelectorAll("[data-subtool]"))b.setAttribute("aria-pressed",String(b.dataset.subtool===cur));
    }
    const sg=document.querySelector('.ps-tool-group[data-tool-group="shape"]');
    if(sg){
      const cur=SHAPE_CYCLE.includes(toolOpts.shapeType)?toolOpts.shapeType:"rect";
      const src=sg.querySelector(`[data-shaper="${cur}"]`)||sg.querySelector('[data-shaper="rect"]');
      const main=sg.querySelector("[data-group-main]");
      if(src&&main){
        const ico=main.querySelector(".ps-tool-ico"),nm=main.querySelector(".ps-tool-name");
        if(ico)ico.innerHTML=src.querySelector("svg")?.outerHTML||"";
        if(nm)nm.textContent=src.querySelector("span")?.textContent||"形状工具";
        main.dataset.tool="shape";
        main.setAttribute("aria-pressed",String(tool==="shape"));
      }
      for(const b of sg.querySelectorAll("[data-shaper]"))b.setAttribute("aria-pressed",String(b.dataset.shaper===cur));
    }
  }
  function setupToolGroups(){
    for(const group of document.querySelectorAll(".ps-tool-group")){
      const main=group.querySelector("[data-group-main]"),fly=group.querySelector("[data-tool-flyout]");
      if(!main||!fly)continue;
      let lpTimer=0,lpFired=false,lpStart=null;
      const isMouseHover=e=>e.pointerType==="mouse";
      group.addEventListener("pointerenter",e=>{
        if(!isMouseHover(e))return;
        clearTimeout(group._hoverClose);group._hoverClose=0;
        if(!fly.hidden)return;
        clearTimeout(group._hoverOpen);
        group._hoverOpen=setTimeout(()=>{if(!fly.hidden)return;openToolFlyout(group)},130);
      });
      const scheduleHoverClose=e=>{
        if(e&&e.pointerType&&!isMouseHover(e))return;
        clearTimeout(group._hoverOpen);group._hoverOpen=0;
        clearTimeout(group._hoverClose);
        group._hoverClose=setTimeout(()=>{if(!fly.hidden&&!group.matches(":hover"))closeToolFlyouts()},260);
      };
      group.addEventListener("pointerleave",scheduleHoverClose);
      fly.addEventListener("pointerenter",e=>{if(!isMouseHover(e))return;clearTimeout(group._hoverClose);group._hoverClose=0});
      fly.addEventListener("pointerleave",scheduleHoverClose);
      main.addEventListener("contextmenu",e=>{e.preventDefault();if(!fly.hidden)return;openToolFlyout(group)});
      main.addEventListener("pointerdown",e=>{
        lpFired=false;lpStart={x:e.clientX,y:e.clientY};
        if(e.pointerType!=="mouse"){clearTimeout(lpTimer);lpTimer=setTimeout(()=>{lpFired=true;openToolFlyout(group)},420)}
      });
      const cancelLp=()=>{clearTimeout(lpTimer);lpTimer=0};
      main.addEventListener("pointermove",e=>{if(lpStart&&Math.hypot(e.clientX-lpStart.x,e.clientY-lpStart.y)>8)cancelLp()});
      for(const ev of ["pointerup","pointercancel","pointerleave"])main.addEventListener(ev,cancelLp);
      main.addEventListener("click",e=>{
        if(lpFired){lpFired=false;e.preventDefault();e.stopPropagation();return}
        const grp=group.dataset.toolGroup;
        if(grp==="brush"){lastBrushTool=lastBrushTool||"brush";setTool(lastBrushTool)}
        else if(grp==="text"){selectTextTool(toolOpts.textDir==="vertical"?"vertical":"horizontal")}
        else if(grp==="shape"){setTool("shape");renderToolOpts()}
        closeToolFlyouts();
      });
      fly.addEventListener("click",e=>{
        const b=e.target.closest("button");if(!b)return;
        e.stopPropagation();
        if(group.dataset.toolGroup==="brush"){
          const bt=b.dataset.subtool;if(!BRUSH_GROUP.includes(bt))return;
          lastBrushTool=bt;setTool(bt);
        }else if(group.dataset.toolGroup==="text"){
          const st=b.dataset.subtool;if(st!=="text"&&st!=="vtext")return;
          selectTextTool(st==="vtext"?"vertical":"horizontal");
        }else{
          const st=b.dataset.shaper;if(!SHAPE_CYCLE.includes(st))return;
          toolOpts.shapeType=st;setTool("shape",true);renderToolOpts();
        }
        closeToolFlyouts();
        const tn=document.getElementById("ps-tools");
        if(tn?.classList.contains("is-mobile-open")){
          tn.classList.remove("is-mobile-open");
          const mb=document.getElementById("ps-mobile-tools-btn");
          mb?.setAttribute("aria-expanded","false");
          const lb=mb?.querySelector("span");if(lb)lb.textContent="全部";
        }
      });
    }
    document.addEventListener("pointerdown",e=>{if(!e.target.closest(".ps-tool-group"))closeToolFlyouts()},true);
    document.addEventListener("scroll",e=>{if(e.target?.closest?.(".ps-tools"))closeToolFlyouts()},true);
  }

  /* ---------- 渐变预设与自定义渐变 ---------- */
  const GRAD_KEY="ps-grad-presets-v1";
  const BUILTIN_GRADS=[
    {name:"前景 → 背景",dynamic:"fg-bg"},
    {name:"前景 → 透明",dynamic:"fg-clear"},
    {name:"晴空蓝",stops:[{pos:0,color:"#2563eb",op:100},{pos:55,color:"#38bdf8",op:100},{pos:100,color:"#e0f2fe",op:100}]},
    {name:"日落晚霞",stops:[{pos:0,color:"#ff512f",op:100},{pos:55,color:"#f09819",op:100},{pos:100,color:"#fde68a",op:100}]},
    {name:"赛博霓虹",stops:[{pos:0,color:"#06b6d4",op:100},{pos:50,color:"#6366f1",op:100},{pos:100,color:"#ec4899",op:100}]},
    {name:"薄荷清风",stops:[{pos:0,color:"#10b981",op:100},{pos:55,color:"#34d399",op:100},{pos:100,color:"#a7f3d0",op:100}]},
    {name:"樱花粉白",stops:[{pos:0,color:"#fb7185",op:100},{pos:55,color:"#fda4af",op:100},{pos:100,color:"#fff1f2",op:100}]},
    {name:"暗夜紫罗兰",stops:[{pos:0,color:"#1e1b4b",op:100},{pos:52,color:"#6d28d9",op:100},{pos:100,color:"#c084fc",op:100}]},
    {name:"经典彩虹",stops:[{pos:0,color:"#ef4444",op:100},{pos:25,color:"#f59e0b",op:100},{pos:50,color:"#22c55e",op:100},{pos:75,color:"#3b82f6",op:100},{pos:100,color:"#a855f7",op:100}]},
    {name:"金属银灰",stops:[{pos:0,color:"#334155",op:100},{pos:38,color:"#94a3b8",op:100},{pos:68,color:"#f1f5f9",op:100},{pos:100,color:"#64748b",op:100}]}
  ];
  let customGrads=[];
  try{const raw=localStorage.getItem(GRAD_KEY);if(raw)customGrads=JSON.parse(raw)||[]}catch{}
  function allGradPresets(){return [...BUILTIN_GRADS,...customGrads]}
  /* ---------- 首选项（图四「常规」页） ---------- */
  const PREF_KEY="conium.ps.prefs.v1";
  const DEFAULT_PREFS={picker:"adobe",hud:"hue-s",interpolation:"bicubicSmooth",autoUpdate:false,sound:false,showHome:true,exportClipboard:true,legacyNew:false,resizeOnPlace:true,skipTransform:false,smartObject:true,legacyXform:false,newLayerOnSmear:false,
    uiScheme:"dark",highlight:"blue",neutral:"normal",uiFont:"default",uiDensity:"comfortable",dynamicColors:true,menuColors:false,simpleMenus:false,showTooltips:true,
    shiftTools:false,springTools:false,wheelZoom:true,animZoom:false,hudSize:true,hudHard:true,hudOp:false,mouseWheelPan:false,springDelay:300,xformValues:"canvas",
    quickFmt:"image/png",quickTrans:true,quickSmall:false,quickSrgb:true,quickLegacy:false,quickMeta:"none",
    histSteps:50,reduceMotion:false,lowMem:false,fastGrid:true,lazyThumbs:false,gpu:true};
  let prefs={...DEFAULT_PREFS};
  try{Object.assign(prefs,JSON.parse(localStorage.getItem(PREF_KEY)||"{}"))}catch{}
  function savePrefs(){try{localStorage.setItem(PREF_KEY,JSON.stringify(prefs))}catch{}}
  function applyInterp(ctx,p){
    const mode=p||prefs.interpolation;
    if(mode==="nearest"){ctx.imageSmoothingEnabled=false;return}
    ctx.imageSmoothingEnabled=true;
    ctx.imageSmoothingQuality=mode==="bilinear"?"low":mode==="bicubicSharper"?"high":mode==="bicubic"?"medium":"high";
  }
  function resolveGradStops(p){
    if(!p)return [{pos:0,color:fgColor,op:100},{pos:100,color:bgColor,op:100}];
    if(p.dynamic==="fg-bg")return [{pos:0,color:fgColor,op:100},{pos:100,color:bgColor,op:100}];
    if(p.dynamic==="fg-clear")return [{pos:0,color:fgColor,op:100},{pos:100,color:fgColor,op:0}];
    return (p.stops||[]).map(s=>({...s}));
  }
  let activeGradStops=null;
  function getActiveGradStops(){
    if(activeGradStops&&activeGradStops.length>=2)return activeGradStops;
    return resolveGradStops(allGradPresets()[toolOpts.gradPresetIdx]||BUILTIN_GRADS[0]);
  }
  function gradCss(stops,rev){
    const list=[...stops].sort((a,b)=>a.pos-b.pos).map(s=>`${rgbaStr(s.color,s.op)} ${rev?100-s.pos:s.pos}%`);
    if(rev)list.reverse();
    return `linear-gradient(90deg,${list.join(",")})`;
  }

  function defaultStroke(){return {on:false,size:4,pos:"outside",color:"#ffffff",opacity:100,blendMode:"normal"}}
  // 与 Photoshop 默认混合模式一致：投影 / 内阴影=正片叠底（Mltp），外发光 / 内发光=滤色（Scrn）
  function defaultDropShadow(){return {on:false,color:"#0a1938",opacity:55,angle:120,dist:8,spread:0,size:14,blendMode:"multiply"}}
  function defaultFX(){
    const s0=defaultStroke(),d0=defaultDropShadow();
    return {
      fillOpacity:100,
      strokes:[s0],stroke:s0,
      innerShadow:{on:false,color:"#000000",opacity:55,angle:120,dist:6,spread:0,size:10,blendMode:"multiply"},
      innerGlow:{on:false,color:"#ffffff",opacity:60,spread:0,size:12,blendMode:"screen"},
      colorOverlay:{on:false,color:"#1c5bdc",opacity:100},
      gradOverlay:{on:false,c1:"#3074ef",c2:"#57d4ff",stops:[{pos:0,color:"#3074ef",op:100},{pos:100,color:"#57d4ff",op:100}],angle:135,reverse:false,align:true,offsetX:0,offsetY:0,scale:100,opacity:100},
      outerGlow:{on:false,color:"#38bdf8",opacity:80,spread:0,size:18,blendMode:"screen"},
      backdropBlur:{on:false,radius:14,tint:"#ffffff",tintOpacity:35},
      dropShadows:[d0],dropShadow:d0
    };
  }
  function canvasBlendMode(mode){return mode==="multiply"?"multiply":mode==="screen"?"screen":mode==="overlay"?"overlay":mode==="darken"?"darken":mode==="lighten"?"lighten":mode==="color-dodge"?"color-dodge":mode==="color-burn"?"color-burn":"source-over"}
  function psdFxBlend(v,def){const s=String(v||"").trim().toLowerCase();if(!s)return def||"normal";
    if(s==="mltp"||s==="mul")return "multiply";
    if(s==="scrn"||s==="scrn")return "screen";
    if(s==="nrml"||s==="norm")return "normal";
    if(s==="ovrl"||s==="over")return "overlay";
    if(s==="drkn"||s==="dark")return "darken";
    if(s==="lite"||s==="lite")return "lighten";
    if(s==="div "||s==="div")return "color-dodge";
    if(s==="idiv")return "color-burn";
    return def||"normal";}
  function normalizeFX(raw){
    const def=defaultFX();
    if(!raw||typeof raw!=="object")return def;
    raw.fillOpacity=clamp(Number(raw.fillOpacity??100),0,100);
    const rawStrokes=Array.isArray(raw.strokes)&&raw.strokes.length?raw.strokes:(raw.stroke?[raw.stroke]:[defaultStroke()]);
    raw.strokes=rawStrokes.map(s=>Object.assign(defaultStroke(),s||{},{pos:["outside","center","inside"].includes(s?.pos)?s.pos:"outside"}));
    raw.stroke=raw.strokes[0];
    const rawShadows=Array.isArray(raw.dropShadows)&&raw.dropShadows.length?raw.dropShadows:(raw.dropShadow?[raw.dropShadow]:[defaultDropShadow()]);
    raw.dropShadows=rawShadows.map(d=>Object.assign(defaultDropShadow(),d||{},{spread:clamp(Number(d?.spread??0),0,100)}));
    raw.dropShadow=raw.dropShadows[0];
    raw.innerShadow=Object.assign(def.innerShadow,raw.innerShadow||{},{spread:clamp(Number((raw.innerShadow||{}).spread??0),0,100)});
    raw.innerGlow=Object.assign(def.innerGlow,raw.innerGlow||{},{spread:clamp(Number((raw.innerGlow||{}).spread??0),0,100)});
    raw.colorOverlay=Object.assign(def.colorOverlay,raw.colorOverlay||{});
    const go=Object.assign(def.gradOverlay,raw.gradOverlay||{});
    if(!Array.isArray(go.stops)||go.stops.length<2){
      go.stops=[{pos:0,color:go.c1||"#3074ef",op:100},{pos:100,color:go.c2||"#57d4ff",op:100}];
    }else{
      go.stops=go.stops.map(s=>({pos:clamp(Number(s.pos)||0,0,100),color:s.color||"#3074ef",op:clamp(Number(s.op??100),0,100)}));
    }
    go.scale=clamp(Number(go.scale??100),10,200);
    go.reverse=!!go.reverse;
    go.align=go.align!==false;
    go.offsetX=clamp(Number(go.offsetX??0),-100,100);
    go.offsetY=clamp(Number(go.offsetY??0),-100,100);
    raw.gradOverlay=go;
    raw.outerGlow=Object.assign(def.outerGlow,raw.outerGlow||{},{spread:clamp(Number((raw.outerGlow||{}).spread??0),0,100)});
    raw.backdropBlur=Object.assign(def.backdropBlur,raw.backdropBlur||{});
    raw.backdropBlur.radius=clamp(Number(raw.backdropBlur.radius??14),0,100);
    raw.backdropBlur.tintOpacity=clamp(Number(raw.backdropBlur.tintOpacity??35),0,100);
    return raw;
  }
  function cloneFX(fx){return normalizeFX(JSON.parse(JSON.stringify(fx||defaultFX())))}
  function hasAnyFX(fx){
    if(!fx)return false;
    const strokes=Array.isArray(fx.strokes)?fx.strokes:(fx.stroke?[fx.stroke]:[]);
    const shadows=Array.isArray(fx.dropShadows)?fx.dropShadows:(fx.dropShadow?[fx.dropShadow]:[]);
    return !!(strokes.some(s=>s?.on)||shadows.some(d=>d?.on)||fx.innerShadow?.on||fx.innerGlow?.on||fx.colorOverlay?.on||fx.gradOverlay?.on||fx.outerGlow?.on||fx.backdropBlur?.on);
  }
  const GLASS_PRESETS={
    blur:{label:"仅模糊",radius:14,tint:"#ffffff",tintOpacity:0,stroke:null,shadow:false},
    soft:{label:"轻磨砂",radius:7,tint:"#ffffff",tintOpacity:22,stroke:{color:"#ffffff",size:1.2,opacity:42},shadow:false},
    white:{label:"毛玻璃白",radius:16,tint:"#ffffff",tintOpacity:38,stroke:{color:"#ffffff",size:1.6,opacity:62},shadow:{opacity:22,dist:8,size:18}},
    dark:{label:"暗色玻璃",radius:18,tint:"#0f172a",tintOpacity:44,stroke:{color:"#ffffff",size:1.3,opacity:32},shadow:{opacity:30,dist:10,size:22}},
    strong:{label:"强磨砂",radius:32,tint:"#ffffff",tintOpacity:46,stroke:{color:"#ffffff",size:1.6,opacity:55},shadow:{opacity:18,dist:6,size:14}},
    neon:{label:"霓虹玻璃",radius:14,tint:"#6d28d9",tintOpacity:32,stroke:{color:"#a78bfa",size:1.8,opacity:85},shadow:{opacity:28,dist:8,size:20}}
  };
  function applyGlassPreset(l,key){
    if(!l||l.isFolder||l.adjustment){toast("请先选择形状、文字或像素图层");return}
    commitTextEdit();commitTransform();
    if(key==="off"){
      if(l._glassBase){l.fx=l._glassBase;delete l._glassBase}
      else{
        const fx=normalizeFX(l.fx);
        fx.backdropBlur={on:false,radius:0,tint:"#ffffff",tintOpacity:0};
        if(fx.fillOpacity===0)fx.fillOpacity=100;
        l.fx=fx;
      }
      render();syncInspectorProps();syncFXQuickPane();changed("关闭背景模糊");
      toast("已关闭背景模糊 · 毛玻璃预设");
      return;
    }
    const pr=GLASS_PRESETS[key];if(!pr)return;
    if(!l.fx?.backdropBlur?.on)l._glassBase=cloneFX(l.fx||defaultFX());
    const fx=normalizeFX(l.fx);
    fx.backdropBlur={on:true,radius:pr.radius,tint:pr.tint,tintOpacity:pr.tintOpacity};
    fx.fillOpacity=0;
    if(pr.stroke){
      fx.strokes=[{on:true,color:pr.stroke.color,size:pr.stroke.size,pos:"outside",opacity:pr.stroke.opacity}];fx.stroke=fx.strokes[0];
    }else{fx.strokes=[defaultStroke()];fx.stroke=fx.strokes[0]}
    if(pr.shadow){fx.dropShadows=[{on:true,color:"#0a1938",opacity:pr.shadow.opacity,angle:120,dist:pr.shadow.dist,spread:0,size:pr.shadow.size}];fx.dropShadow=fx.dropShadows[0]}
    else{fx.dropShadows=[defaultDropShadow()];fx.dropShadow=fx.dropShadows[0]}
    l.fx=fx;render();syncInspectorProps();syncFXQuickPane();
    histChangedIds=new Set();changed("毛玻璃预设 · "+pr.label);
    toast("已套用「"+pr.label+"」：仅模糊形状下方内容，可继续调半径");
  }
  // 高斯模糊快捷按钮：不启用实时背景模糊，直接生成 Photoshop 式普通图层结构（当前图层 + 上方剪贴的高斯模糊副本）
  function applyGlassShortcut(l=activeLayer()){
    if(!l||l.isFolder||l.adjustment){toast("请先选择形状图层");return false}
    if(l._glassBlurOf){toast("请选择底图形状图层，而不是它上方的高斯模糊副本");return false}
    if(l.fx?.backdropBlur?.on)return materializeGlassLayer(l);
    if(!editableShape(l)){toast("高斯模糊快捷按钮仅支持形状图层");return false}
    const idx=layers.indexOf(l);if(idx<0)return false;
    commitTextEdit();commitTransform();
    const radius=GLASS_PRESETS.blur?.radius||14;
    const below=glassBelowSnapshot(idx);
    const copy=makeCanvas(W,H),cc=copy.getContext("2d");
    if(radius>0){
      const pad=Math.max(2,Math.ceil(radius*2));
      const ext=makeCanvas(W+pad*2,H+pad*2),ec=ext.getContext("2d");
      drawPaddedImage(ec,below,W,H,pad);
      drawBlurCanvas(cc,ext,-pad,-pad,radius);
    }else cc.drawImage(below,0,0);
    let pos=idx+1,nl=null;
    while(pos<layers.length&&layers[pos].clipped&&(layers[pos].folderId||0)===(l.folderId||0)){
      if(layers[pos]._glassBlurOf===l.id)nl=layers[pos];
      pos++;
    }
    if(nl){
      nl.ctx.clearRect(0,0,W,H);nl.ctx.drawImage(copy,0,0);
      focusLayers([l]);histChangedIds=new Set([nl.id]);changed("更新高斯模糊副本");
      toast("已更新剪贴的高斯模糊副本");return nl;
    }
    nl=createLayer("高斯模糊副本","transparent");
    nl._glassBlurOf=l.id;
    nl.ctx.clearRect(0,0,W,H);nl.ctx.drawImage(copy,0,0);
    nl.clipped=true;nl.folderId=l.folderId||0;nl.opacity=100;
    layers.splice(pos,0,nl);
    focusLayers([l]);histChangedIds=new Set([nl.id]);changed("高斯模糊 · 剪贴副本");
    toast("已生成剪贴的高斯模糊副本（不加染色/描边/投影，移动形状即可带动毛玻璃区域）");
    return nl;
  }
  function glassBelowSnapshot(idx){
    const c=makeCanvas(W,H),xc=c.getContext("2d");
    paintLayerStack(xc,idx);
    return c;
  }
  function materializeGlassLayer(l=activeLayer(),opts={}){
    const silent=!!opts?.silent;
    if(!l||!l.fx?.backdropBlur?.on){if(!silent)toast("请先选择已套用背景模糊的图层");return false}
    const idx=layers.indexOf(l);if(idx<0)return false;
    commitTextEdit();commitTransform();
    const bb=l.fx.backdropBlur;
    const below=glassBelowSnapshot(idx);
    const copy=makeCanvas(W,H),cc=copy.getContext("2d");
    const radius=Math.max(0,Number(bb.radius||14));
    if(radius>0){
      const pad=Math.max(2,Math.ceil(radius*2));
      const ext=makeCanvas(W+pad*2,H+pad*2),ec=ext.getContext("2d");
      drawPaddedImage(ec,below,W,H,pad);
      drawBlurCanvas(cc,ext,-pad,-pad,radius);
    }else cc.drawImage(below,0,0);
    if((bb.tintOpacity??0)>0){
      cc.save();cc.globalAlpha=clamp((bb.tintOpacity??35)/100,0,1);
      cc.fillStyle=bb.tint||"#ffffff";cc.fillRect(0,0,W,H);cc.restore();
    }
    const prevFill=l._glassBase?.fillOpacity;
    const fx=normalizeFX(l.fx);
    fx.backdropBlur={on:false,radius:0,tint:"#ffffff",tintOpacity:0};
    fx.fillOpacity=(prevFill==null||prevFill===0)?100:prevFill;
    l.fx=fx;delete l._glassBase;
    const nl=createLayer("高斯模糊副本","transparent");
    nl.ctx.clearRect(0,0,W,H);nl.ctx.drawImage(copy,0,0);
    nl.clipped=true;nl.folderId=l.folderId||0;nl.opacity=100;
    let pos=idx+1;
    while(pos<layers.length&&layers[pos].clipped&&(layers[pos].folderId||0)===(l.folderId||0))pos++;
    layers.splice(pos,0,nl);
    if(!silent)focusLayers([l]);
    histChangedIds=new Set([nl.id]);changed("转为普通样式");
    if(!silent)toast("已还原为普通图层：底图 + 矩形 + 剪贴的高斯模糊副本");
    return true;
  }
  let copiedFX=null,soloBackup=null;

  function clamp(v,a,b){return Math.max(a,Math.min(b,v))}
  function toast(msg){
    toastEl.textContent=msg;toastEl.hidden=false;
    clearTimeout(toastTimer);
    toastTimer=setTimeout(()=>{toastEl.hidden=true},2100);
  }
  const layerPixels=createPsLayerPixels(makeCanvas);
  function makeCanvas(w,h){const c=document.createElement("canvas");c.width=w;c.height=h;return c}
  function cloneCanvas(src){if(!src)return null;const c=makeCanvas(src.width,src.height);c.getContext("2d").drawImage(src,0,0);return c}
  // iOS Safari 等环境不支持 CanvasRenderingContext2D.filter：做一次真实像素检测，避免只赋值属性被误判为可用。
  let _canvasFilterSupport=null;
  function supportsCanvasFilter(){
    if(_canvasFilterSupport!==null)return _canvasFilterSupport;
    try{
      const s=makeCanvas(9,9),sc=s.getContext("2d",{willReadFrequently:true});
      sc.fillStyle="#fff";sc.fillRect(4,4,1,1);
      const d=makeCanvas(9,9),dc=d.getContext("2d",{willReadFrequently:true});
      dc.filter="blur(2px)";dc.drawImage(s,0,0);
      _canvasFilterSupport=dc.getImageData(0,0,9,9).data[(4*9+1)*4+3]>0;
    }catch{_canvasFilterSupport=false}
    return _canvasFilterSupport;
  }
  // Canvas filter 不可用时的近似高斯模糊：多级高质量降采样 + 一次放大，全程 drawImage（GPU 友好、内存低）。
  function blurCanvasFallback(src,sigma){
    if(!src)return src;
    const sw=src.width,sh=src.height,s=Math.max(0,Number(sigma)||0);
    if(s<=0.01||sw<2||sh<2)return cloneCanvas(src);
    let cur=src,k=Math.max(1.25,s*1.45);
    while(k>1.01){
      const step=Math.min(k,2);
      const dw=Math.max(1,Math.round(cur.width/step)),dh=Math.max(1,Math.round(cur.height/step));
      if(dw===cur.width&&dh===cur.height)break;
      const small=makeCanvas(dw,dh),sc=small.getContext("2d");
      sc.imageSmoothingEnabled=true;sc.imageSmoothingQuality="high";
      sc.drawImage(cur,0,0,cur.width,cur.height,0,0,dw,dh);
      cur=small;k/=step;
      if(cur.width<=2||cur.height<=2)break;
    }
    if(cur===src)return cloneCanvas(src);
    const out=makeCanvas(sw,sh),oc=out.getContext("2d");
    oc.imageSmoothingEnabled=true;oc.imageSmoothingQuality="high";
    oc.drawImage(cur,0,0,cur.width,cur.height,0,0,sw,sh);
    return out;
  }
  function drawBlurCanvas(ctx,src,dx,dy,sigma){
    if(!src)return;
    if(!(sigma>0)){ctx.drawImage(src,dx,dy);return}
    if(supportsCanvasFilter()){
      ctx.filter=`blur(${sigma}px)`;ctx.drawImage(src,dx,dy);ctx.filter="none";return;
    }
    ctx.drawImage(blurCanvasFallback(src,sigma),dx,dy);
  }
  let smartSourceSeq=1;
  function nextSmartId(){
    let id;
    do{id="ps-smart-"+smartSourceSeq++}while(layers.some(l=>l.smart?.sourceId===id));
    return id;
  }
  function matrixToArray(m){return [m.a,m.b,m.c,m.d,m.e,m.f]}
  function matrixFromArray(a){return new DOMMatrix(Array.isArray(a)&&a.length===6?a:[1,0,0,1,0,0])}
  function smartStateMeta(l){
    if(!l?.smart)return null;
    return {
      sourceId:l.smart.sourceId,
      shape:cloneShapeData(l.smart.shape),
      warp:l.smart.warp?structuredClone(l.smart.warp):null,
      matrix:[...l.smart.matrix],
      sourceW:l.smart.sourceW||l.smart.source?.width||0,
      sourceH:l.smart.sourceH||l.smart.source?.height||0,
      version:l.smart.version||1,
      filters:Array.isArray(l.smart.filters)?l.smart.filters.map(f=>({id:f.id,kind:f.kind,params:{...f.params},on:f.on!==false,seed:f.seed||1})):[]
    };
  }
  function collectSmartSources(list,previous=null){
    const out=[];
    const seen=new Map();
    const oldSources=new Map((previous?.smartSources||[]).map(s=>[s.id,s]));
    for(const l of list){
      if(!l?.smart?.source||seen.has(l.smart.sourceId))continue;
      const id=l.smart.sourceId,version=l.smart.version||1;
      const old=oldSources.get(id);
      const reusable=old&&old.version===version&&old.canvas&&old.canvas.width===l.smart.source.width&&old.canvas.height===l.smart.source.height;
      const entry=reusable?old:{id,version,canvas:cloneCanvas(l.smart.source)};
      seen.set(id,entry);
      out.push(entry);
    }
    return out;
  }
  // Keep just the latest immutable filter result. Transforms only change the
  // target matrix; replaying a full-resolution lens correction on each grab
  // would make those otherwise cheap interactions block for seconds.
  let smartRasterCache=new WeakMap();
  function smartRasterKey(smart,filters){
    return smart.version+"|"+JSON.stringify(filters.map(f=>[f.kind,f.params,f.seed||1]));
  }
  function rememberSmartRaster(smart,canvas){
    if(smart.preview||canvas.width*canvas.height>32000000)return;
    const filters=(smart.filters||[]).filter(f=>f.on!==false);
    if(!filters.length)return;
    smartRasterCache=new WeakMap();
    smartRasterCache.set(smart.source,{key:smartRasterKey(smart,filters),canvas});
  }
  function smartRenderedSource(l){
    const base=l.smart.source;
    const filters=(Array.isArray(l.smart.filters)?l.smart.filters:[]).filter(f=>f.on!==false);
    if(l.smart.preview&&filterState?.layer===l&&filterState.smartPreviewBase){
      const pb=filterState.smartPreviewBase,pv=l.smart.preview;
      const sp=scaledFilterParams(pv.kind,pv.params,pb.scale);
      let out=filterImageData(pv.kind,{...sp,_seed:pv.seed||1},pb.pw,pb.ph,pb.data);
      for(const f of pb.tail){
        const next=scaledFilterParams(f.kind,f.params,pb.scale);
        out=filterImageData(f.kind,{...next,_seed:f.seed||1},pb.pw,pb.ph,out);
      }
      const small=makeCanvas(pb.pw,pb.ph);
      small.getContext("2d").putImageData(new ImageData(out,pb.pw,pb.ph),0,0);
      small._isPreview=true;small._targetW=pb.width;small._targetH=pb.height;
      return small;
    }
    if(l.smart.preview)filters.push({...l.smart.preview,on:true,preview:true});
    if(!filters.length)return base;
    const cache=!l.smart.preview&&smartRasterCache.get(base);
    if(cache&&cache.key===smartRasterKey(l.smart,filters))return cache.canvas;
    let c=cloneCanvas(base),img=c.getContext("2d").getImageData(0,0,c.width,c.height);
    for(const f of filters){
      if(!FILTER_DEFS[f.kind])continue;
      const out=filterImageData(f.kind,{...f.params,_seed:(f.seed||1)+(f.preview?Math.random()*1000:0)},c.width,c.height,img.data);
      img=new ImageData(out,c.width,c.height);
      if(f.preview)break;
    }
    c.getContext("2d").putImageData(img,0,0);
    rememberSmartRaster(l.smart,c);
    return c;
  }
  function paintSmartSource(ctx,l,source){
    if(l.smart.warp&&paintSavedWarp(ctx,l,source))return;
    // 未加滤镜时直接按目标分辨率绘制路径，放大不会放大边缘像素。
    if(l.smart.shape&&!l.smart.preview&&!l.smart.filters?.some(f=>f.on!==false)){
      drawShapeData(ctx,l.smart.shape);
    }else{
      ctx.drawImage(source,0,0,source._targetW||source.width,source._targetH||source.height);
    }
  }
  function renderSmartLayer(l){
    if(!l?.smart?.source)return;
    paintSmartPixels(l,smartRenderedSource(l));
  }
  function paintSmartPixels(l,source){
    const m=matrixFromArray(l.smart.matrix);
    const paint=(c,x=0,y=0)=>{
      const ctx=c.getContext("2d");
      ctx.save();ctx.resetTransform();ctx.clearRect(0,0,c.width,c.height);
      ctx.setTransform(m.a,m.b,m.c,m.d,m.e-x,m.f-y);
      applyInterp(ctx);
      paintSmartSource(ctx,l,source);ctx.restore();
      alphaBoundsCache.delete(c);
    };
    const c=makeCanvas(W,H);
    paint(c);l.canvas=c;l.ctx=c.getContext("2d");
    if(l.backing?.canvas)paint(l.backing.canvas,l.backing.x,l.backing.y);
    layerBoundsMemo.delete(l);
  }
  function hexToRgb(hex){const h=(hex||"#000000").replace("#","");return [parseInt(h.slice(0,2),16)||0,parseInt(h.slice(2,4),16)||0,parseInt(h.slice(4,6),16)||0]}
  function rgbToHex(r,g,b){return "#"+[r,g,b].map(x=>clamp(Math.round(x),0,255).toString(16).padStart(2,"0")).join("")}
  function rgbaStr(hex,op){const [r,g,b]=hexToRgb(hex);return `rgba(${r},${g},${b},${clamp(op,0,100)/100})`}

  /* ---------- 图层模型 ---------- */
  function createLayer(name,fill,opts){
    // 打开新标签前，W/H 仍属于当前文档。导入层使用自己的画布，不改动当前文档尺寸。
    const canvas=opts?.canvas||makeCanvas(W,H),ctx=canvas.getContext("2d",{willReadFrequently:true});
    const solid=!!fill&&fill!=="transparent";
    if(solid){ctx.fillStyle=fill;ctx.fillRect(0,0,canvas.width,canvas.height)}
    return Object.assign({
      id:layerSeq++,name:name||("图层 "+layerSeq),canvas,ctx,mask:null,maskCtx:null,
      visible:true,opacity:100,blend:opts?.isFolder?"pass-through":"source-over",fx:defaultFX(),
      isFolder:false,folded:false,folderId:0,textData:null,background:false,
      _solid:solid,_solidBox:solid?{x:0,y:0,w:canvas.width,h:canvas.height}:null
    },opts||{});
  }
  function activeLayer(){return layers[activeIdx]}
  let multi=new Set(),lastStroke=null,polygon=null,cropAngle=0,cropSnapX=null,cropSnapY=null;
  function cropSnapValues(axis){return [0,axis==="v"?W:H,(axis==="v"?W:H)/2,...guides.filter(g=>g.axis===axis).map(g=>g.pos)]}
  function snapLine(val,list,thr){
    let best=val,hit=null,bd=thr+0.001;
    for(const g of list){const d=Math.abs(val-g);if(d<=thr&&d<bd){bd=d;best=g;hit=g}}
    return {val:best,hit};
  }
  function cropSnapEdge(val,axis,thr,targets){
    if(targets)return snapLine(val,axis==="v"?targets.xs:targets.ys,thr);
    return snapLine(val,cropSnapValues(axis),thr);
  }
  const chosen=l=>l===activeLayer()||multi.has(l.id);
  const parent=l=>l?.folderId?layers.find(g=>g.isFolder&&g.id===l.folderId):null;
  function ancestorMatches(l,predicate){
    if(!l?.folderId)return false;
    let g=parent(l);
    // 导入损坏工程时，环状引用不能造成死循环。
    for(let n=0;g&&n<layers.length;n++,g=parent(g))if(predicate(g))return true;
    return false;
  }
  const foldedParent=l=>ancestorMatches(l,g=>g.folded);
  const hiddenParent=l=>ancestorMatches(l,g=>!g.visible||!g.opacity);
  const targets=()=>layers.filter(l=>!l.isFolder&&(chosen(l)||ancestorMatches(l,chosen)));
  function clipLinks(){
    const links=new Map();let base=null;
    for(const l of layers){
      if(!l.clipped)base=l.isFolder||l.adjustment?null:l;
      else if(base&&!l.isFolder&&l.folderId===base.folderId)links.set(l,base);
      else base=null;
    }
    return links;
  }
  // 图层关系由相邻顺序决定。插到剪贴链内部的普通层加入该链，移出时不误挂到其他基底。
  function restoreClipLinks(links,moved){
    const indices=new Map(layers.map((l,i)=>[l,i])),clipped=new Map();
    for(const [child,base] of links){
      const a=indices.get(base),b=indices.get(child);
      if(a==null||b==null||a>=b||base.folderId!==child.folderId)continue;
      let first=b;
      for(let j=b-1;j>a;j--){
        const l=layers[j];
        if(clipped.get(l)===base){first=j+1;break}
        if(l.isFolder||l.folderId!==base.folderId||links.get(l)!==base&&(!moved.has(l)||moved.has(base)||moved.has(child))){first=-1;break}
        first=j;
      }
      if(first>0)for(let j=first;j<=b;j++)clipped.set(layers[j],base);
    }
    for(const l of layers){
      l.clipped=clipped.has(l);
      if(l._glassBlurOf&&clipped.get(l)?.id!==l._glassBlurOf)l._glassBlurOf=null;
    }
  }
  function focusLayers(list){
    if(adjBackup){adjBackup=null;resetAdjSliders()}
    activeIdx=layers.indexOf(list.at(-1));multi=new Set(list.slice(0,-1).map(l=>l.id));editingMask=false;
  }
  // 每次松手单独入栈，裁片和未被覆盖的底图由同一段拖动共享。
  let floatFrame=0;
  function commitSelFloat(){
    if(floatFrame)cancelAnimationFrame(floatFrame);
    floatFrame=0;selFloatBuf=null;
  }
  function saveFloatStep(){
    const f=selFloatBuf;
    if(!f.editingMask)f.layer.textData=null;
    paintSelFloat(true);render();updateSelFloat();
    pushHistory(f.copy?"复制移动选区内容":"移动选区内容",f);
  }
  function cancelFloatDrag(){
    if(action?.type!=="move-sel-pixels")return;
    action=null;restoreHistory(histIdx);
  }
  function paintSelFloat(syncMask=false){
    if(!selFloatBuf)return;
    const f=selFloatBuf;
    const targetCtx=f.editingMask?f.layer.maskCtx:f.layer.ctx;
    // 只还原上一次裁片覆盖的矩形，避免每次鼠标移动都复制整幅图。
    const x=f.bx+(f.paintedX||0),y=f.by+(f.paintedY||0);
    targetCtx.clearRect(x,y,f.bw,f.bh);
    targetCtx.drawImage(f.baseCanvas,x,y,f.bw,f.bh,x,y,f.bw,f.bh);
    f.paintedX=f.dx;f.paintedY=f.dy;
    targetCtx.drawImage(f.floatCanvas,f.bx+f.dx,f.by+f.dy);
    const path=new Path2D();path.addPath(f.origPath,new DOMMatrix().translate(f.dx,f.dy));
    if(syncMask||!f.liveMask){
      if(!f.liveMask||f.liveMask.width!==W||f.liveMask.height!==H)f.liveMask=makeCanvas(W,H);
      const mc=f.liveMask.getContext("2d");
      mc.clearRect(0,0,W,H);mc.drawImage(f.origMask,f.dx,f.dy);
    }
    selection={mask:f.liveMask,path};
  }
  function selectRow(l,extend){
    commitSelFloat();
    if(textEdit)commitTextEdit();
    if(xform)commitTransform();
    let list=extend?layers.filter(chosen):[];
    if(l&&extend==="range"&&activeIdx>=0){
      const end=layers.indexOf(l);
      list=layers.slice(Math.min(end,activeIdx),Math.max(end,activeIdx)+1).filter(x=>x!==l&&!foldedParent(x));list.push(l);
    }else if(l&&!list.includes(l))list.push(l);else if(l)list.splice(list.indexOf(l),1);
    focusLayers(list);
    // 选层本身不占历史步。首个编辑被撤销时保留用户主动选中的图层和属性面板。
    const snap=history[histIdx];
    if(snap&&snap.layers.length===layers.length&&snap.layers.every((item,i)=>item.id===layers[i].id)){
      snap.activeIdx=activeIdx;snap.multi=[...multi];snap.editingMask=editingMask;
    }
    if(tool==="shape"&&editableShape(l)){toolOpts.shapeType=editableShape(l).type;syncToolGroups()}
    syncLayerControls();syncFXQuickPane();drawOverlay();renderToolOpts();
  }
  function insertLayer(l){
    const cur=activeLayer();
    if(!cur){layers.push(l);focusLayers([l]);return}
    l.folderId=cur.isFolder?cur.id:cur.folderId;
    if(cur.isFolder)cur.folded=false;
    const position=activeIdx+(cur.isFolder?0:1);
    if(!l.isFolder&&layers[position]?.clipped&&layers[position].folderId===l.folderId)l.clipped=true;
    layers.splice(position,0,l);focusLayers([l]);
  }
  function copyLayers(opts={}){
    const linkedSmart=opts.linkedSmart===true;
    const customName=(opts.name||"").trim(),active=activeLayer();
    const originals=layers.filter(chosen),copies=new Map(),links=clipLinks();
    for(const l of layers.filter(l=>chosen(l)||ancestorMatches(l,chosen))){
      const region=layerPixels.read(l);
      const canvas=region?.canvas||cloneCanvas(l.canvas),mask=cloneCanvas(l.mask);
      const smart=l.smart?(linkedSmart?{
        ...smartStateMeta(l),source:l.smart.source
      }:{
        ...smartStateMeta(l),sourceId:nextSmartId(),source:cloneCanvas(l.smart.source)
      }):null;
      const copy={...layerPixels.copyProps(l),id:layerSeq++,name:customName&&l===active?customName:(l.name+" 副本"),canvas,ctx:canvas.getContext("2d"),mask,maskCtx:mask?.getContext("2d"),fx:cloneFX(l.fx),textData:l.textData&&structuredClone(l.textData),shapeData:cloneShapeData(l.shapeData),smart,background:false,...(l.background?{lockPos:false,alphaLock:false}:{})};
      if(region)layerPixels.attach(copy,region);
      if(smart)renderSmartLayer(copy);
      copies.set(l,copy);
    }
    const destinations=new Map();
    for(const [l,c] of copies){
      if(copies.has(parent(l)))c.folderId=copies.get(parent(l)).id;
      const base=links.get(l);
      if(base)links.set(c,copies.get(base)||base);
      if(c._glassBlurOf&&copies.has(base))c._glassBlurOf=copies.get(base).id;
      let root=l;
      for(let n=0;n<layers.length&&copies.has(parent(root));n++)root=parent(root);
      const id=root.folderId||0;
      if(!destinations.has(id))destinations.set(id,{values:[],top:root});
      const group=destinations.get(id);
      group.values.push(c);group.top=root;
    }
    for(const {values,top} of destinations.values())layers.splice(layers.indexOf(top)+1,0,...values);
    restoreClipLinks(links,new Set(copies.values()));
    focusLayers(originals.map(l=>copies.get(l)));renderLayerList();
    return [...copies.values()];
  }
  function extraState(l){
    return {photoMeta:l.photoMeta?psPhotoMeta(l.photoMeta):undefined,alphaLock:!!l.alphaLock,pixelLock:!!l.pixelLock,lockPos:!!l.lockPos,background:!!l.background,colorTag:l.colorTag||"",clipped:!!l.clipped,adjustment:l.adjustment,backing:l.backing,shapeData:l.shapeData?cloneShapeData(l.shapeData):null,smart:smartStateMeta(l),_glassBlurOf:l._glassBlurOf||null};
  }
  /* ---------- 空启动屏 & 多文档标签隔离管理 ---------- */
  const docTabsEl=$("ps-doc-tabs"),emptyHomeEl=$("ps-empty-home");
  let docs=[],activeDocId=0,docSeq=1;
  function syncEmptyState(){
    syncProperties();
    const empty=docs.length===0;
    app.classList.toggle("is-empty",empty);
    if(empty&&drawingMode?.on())drawingMode.exit();
    if(emptyHomeEl)emptyHomeEl.hidden=!empty;
  }
  if($("ps-home-new"))$("ps-home-new").onclick=()=>openNewDialog();
  if($("ps-home-open"))$("ps-home-open").onclick=()=>openFileDialog();
  const RECENT_FILES_KEY="ps-recent-files-v1";
  let recentFiles=[];
  try{recentFiles=JSON.parse(localStorage.getItem(RECENT_FILES_KEY)||"[]")}catch{}
  function recordRecentFile(name){
    if(!name)return;
    recentFiles=[name,...recentFiles.filter(x=>x!==name)].slice(0,8);
    try{localStorage.setItem(RECENT_FILES_KEY,JSON.stringify(recentFiles))}catch{}
  }
  /* ---------- 主页「最近使用项」：缩略图 + IndexedDB 工程快照，点击可直接重新打开 ---------- */
  const RECENT_ITEMS_KEY="ps-recent-items-v1";
  let recentItems=[];
  try{recentItems=JSON.parse(localStorage.getItem(RECENT_ITEMS_KEY)||"[]").filter(x=>x&&x.id&&x.name)}catch{}
  function renderRecentHome(){
    const wrap=$("ps-recent"),grid=$("ps-recent-grid");if(!wrap||!grid)return;
    recentItems=recentItems.filter(x=>x&&x.id&&x.name);
    wrap.hidden=!recentItems.length;grid.innerHTML="";
    for(const it of recentItems){
      const card=document.createElement("button");card.type="button";card.className="ps-recent-card";card.title="打开 "+it.name;
      const th=document.createElement("div");th.className="ps-recent-thumb";
      if(it.thumb){const img=document.createElement("img");img.alt="";img.src=it.thumb;th.append(img)}
      const b=document.createElement("b");b.textContent=it.name;
      const sm=document.createElement("small");sm.textContent=`${it.kind||"工程"} · ${it.w||"?"} × ${it.h||"?"}`;
      card.append(th,b,sm);card.onclick=()=>openRecentItem(it.id);grid.append(card);
    }
  }
  async function openRecentItem(id){
    const it=recentItems.find(x=>x.id===id);if(!it)return;
    try{
      toast("正在打开最近使用项…");
      const rec=await autosaveStore("readonly",st=>st.get("recent:"+id));
      if(!rec?.proj)throw Error("快照已不存在");
      await loadProjectObject(rec.proj,it.name);
    }catch(err){toast("无法打开最近使用项："+(err?.message||err))}
  }
  function captureRecentSnapshot(){
    // 编码可以延后，缩略图和图层必须先取自同一文档。复用历史中的不可变像素。
    const frame=history[histIdx],saved=new Map((frame?.layers||[]).map(l=>[l.id,l]));
    const smart=new Map((frame?.smartSources||[]).map(s=>[s.id,s.canvas]));
    const list=layers.map(l=>{
      const item=saved.get(l.id);
      if(!item||frame.floating?.layerId===l.id)return {...layerPixels.copyProps(l),...historySource(l),canvas:layerPixels.read(l)?.canvas||cloneCanvas(l.canvas),mask:cloneCanvas(l.mask)};
      return {...item,folded:l.folded,canvas:item.canvas||l.canvas,
        smart:item.smart?{...item.smart,source:smart.get(item.smart.sourceId)||l.smart?.source}:null};
    });
    let thumb="";
    try{
      const c=document.createElement("canvas");c.width=240;c.height=180;const x=c.getContext("2d");
      const aw=display.width||W,ah=display.height||H,s=Math.min(240/aw,180/ah);
      if(aw>0&&ah>0){x.imageSmoothingEnabled=true;x.imageSmoothingQuality="high";x.drawImage(display,(240-aw*s)/2,(180-ah*s)/2,aw*s,ah*s);thumb=c.toDataURL("image/png")}
    }catch{}
    return {W,H,layers:list,thumb};
  }
  async function saveRecentSnapshot(name,source=captureRecentSnapshot()){
    if(!name)return;
    const old=recentItems.find(x=>x.name===name);
    const id=old?.id||("r"+Date.now().toString(36)+Math.random().toString(36).slice(2,6));
    const ext=(String(name).match(/\.([^.]+)$/)||[])[1]||"";
    const meta={id,name:String(name),w:source.W,h:source.H,time:Date.now(),kind:ext?ext.toUpperCase():"工程",thumb:source.thumb};
    recentItems=[meta,...recentItems.filter(x=>x.name!==name&&x.id!==id)].slice(0,8);
    for(let n=recentItems.length;n>=1;n--){
      try{localStorage.setItem(RECENT_ITEMS_KEY,JSON.stringify(recentItems.slice(0,n)));if(n<recentItems.length)recentItems=recentItems.slice(0,n);break}catch{}
    }
    renderRecentHome();
    try{
      await new Promise(resolve=>setTimeout(resolve,260));
      if(!recentItems.includes(meta))return;
      const proj=await serializeLocal(source,true);
      if(!recentItems.includes(meta))return;
      await autosaveStore("readwrite",st=>st.put({proj,docName:name,savedAt:Date.now()},"recent:"+id));
    }catch(err){/* 超出配额时保留缩略图记录，不打断编辑 */}
  }
  $("ps-recent-clear")?.addEventListener("click",async e=>{
    e.stopPropagation();
    const ids=recentItems.map(x=>x.id);recentItems=[];
    try{localStorage.removeItem(RECENT_ITEMS_KEY)}catch{}
    try{await autosaveStore("readwrite",st=>{for(const id of ids)st.delete("recent:"+id)})}catch{}
    renderRecentHome();toast("已清除最近使用记录");
  });
  renderRecentHome();
  function snapshotCurrentDoc(){
    const d=docs.find(x=>x.id===activeDocId);if(!d)return;
    Object.assign(d,{
      W,H,docName,dirty,layers,activeIdx,multi:new Set(multi),editingMask,
      history,histIdx,selection,lastSelection,selFloatBuf,savedSelections:new Map(savedSelections),
      guides:[...guides],zoom,panX,panY,layerSeq,snapshots,paths:[...paths],psdResRaw:psdImageResourcesRaw||null
    });
  }
  function applyDocState(d){
    activeDocId=d.id;
    W=d.W;H=d.H;docName=d.docName;dirty=d.dirty;layers=d.layers;activeIdx=d.activeIdx;
    multi=new Set(d.multi);editingMask=d.editingMask;history=d.history;histIdx=d.histIdx;
    selection=d.selection;lastSelection=d.lastSelection;selFloatBuf=d.selFloatBuf||null;
    savedSelections.clear();for(const [k,v] of d.savedSelections)savedSelections.set(k,v);
    guides=[...d.guides];zoom=d.zoom;panX=d.panX;panY=d.panY;layerSeq=d.layerSeq;
    snapshots=d.snapshots||[];paths=d.paths||[];psdImageResourcesRaw=d.psdResRaw||null;penPath=null;histSourceIdx=0;
    cropRect=null;cropAngle=0;polygon=null;display.style.transform="";adjBackup=null;resetAdjSliders();
    syncCanvasSize();applyView();render();renderLayerList();syncFXQuickPane();updateHistoryUI();updateSelFloat();renderDocTabs();
  }
  const OPEN_FILE_ZOOM=0.31;
  function applyOpenZoom(){
    const vr=canvasArea.getBoundingClientRect();
    zoom=OPEN_FILE_ZOOM;
    panX=(vr.width-W*zoom)/2;panY=(vr.height-H*zoom)/2;
    viewManual=false;
    applyView();
  }
  function openNewDocTab({name,w,h,bg,bgColor:bgC,initLayers,useOpenZoom}){
    if(drawingMode?.on())drawingMode.exit();
    if(activeDocId){commitTransform();commitTextEdit();snapshotCurrentDoc()}
    const id=docSeq++;
    W=w;H=h;docName=name||("未命名-"+id+".png");dirty=false;
    let newLayers=null;
    if(!initLayers){
      const baseColor=bg==="white"?"#ffffff":bg==="black"?"#000000":bg==="custom"?(bgC||"#ffffff"):"transparent";
      const base=createLayer("背景",baseColor);
      // 与 Photoshop 一致：只有白色/黑色/自定义颜色等不透明新文档才有锁定的「背景」；透明文档不锁。
      if(baseColor!=="transparent"){base.background=true;base.lockPos=true;base.alphaLock=true}
      newLayers=[base,createLayer("图层 1","transparent")];
    }
    layers=initLayers||newLayers;
    // 在首个历史快照前选中可见图层。避免新建图层、撤销等命令落在折叠组的隐藏成员上。
    activeIdx=layers.findLastIndex(l=>!l.isFolder&&l.visible&&!foldedParent(l)&&!hiddenParent(l));
    if(activeIdx<0)activeIdx=layers.findLastIndex(l=>!foldedParent(l));
    multi=new Set();editingMask=false;layerFilter=null;
    {const fb=$("ps-layer-filter-btn");if(fb){fb.classList.remove("is-on");fb.title="筛选图层";fb.setAttribute("aria-label","筛选图层")}}
    history=[];histIdx=-1;selection=null;lastSelection=null;selFloatBuf=null;savedSelections.clear();guides=[];
    snapshots=[];paths=[];activePathIdx=-1;penPath=null;histSourceIdx=0;
    const doc={id,W,H,docName,dirty,layers,activeIdx,multi,editingMask,history,histIdx,selection,lastSelection,savedSelections:new Map(),guides:[],zoom:1,panX:40,panY:30,layerSeq,snapshots,paths:[],psdResRaw:null};
    psdImageResourcesRaw=null;
    docs.push(doc);activeDocId=id;
    syncEmptyState();
    syncCanvasSize();if(useOpenZoom)applyOpenZoom();else fitView();render();renderLayerList();syncFXQuickPane();pushHistory("新建文档");
    dirty=false;history[histIdx].dirty=false;
    snapshotCurrentDoc();renderDocTabs();
    return doc;
  }
  function switchDoc(id){
    if(id===activeDocId)return;
    const target=docs.find(d=>d.id===id);if(!target)return;
    commitTransform();commitTextEdit();
    snapshotCurrentDoc();
    applyDocState(target);
  }
  function closeAllDocs(){
    while(docs.length){
      const count=docs.length;
      closeDoc(docs[count-1].id);
      if(docs.length===count)break;
    }
  }
  function closeDoc(id){
    const idx=docs.findIndex(d=>d.id===id);if(idx<0)return;
    const d=docs[idx];
    if(d.id===activeDocId)snapshotCurrentDoc();
    if(d.dirty&&!confirm(`文档「${d.docName}」有未保存的更改，确定要关闭吗？`))return;
    docs.splice(idx,1);
    if(!docs.length){
      activeDocId=0;layers=[];activeIdx=0;multi.clear();editingMask=false;
      history=[];histIdx=-1;selection=null;lastSelection=null;cropRect=null;xform=null;soloBackup=null;
      dctx.clearRect(0,0,W,H);octx.clearRect(0,0,W,H);
      syncEmptyState();renderDocTabs();renderLayerList();updateHistoryUI();updateSelFloat();
      return;
    }
    if(d.id===activeDocId){
      const next=docs[Math.min(idx,docs.length-1)];
      applyDocState(next);
    }else renderDocTabs();
  }
  function renderDocTabs(){
    if(!docTabsEl)return;
    docTabsEl.innerHTML="";
    for(const d of docs){
      const isAct=d.id===activeDocId;
      const tab=document.createElement("div");
      tab.className="ps-doc-tab"+(isAct?" is-active":"");
      tab.setAttribute("role","tab");tab.setAttribute("aria-selected",String(isAct));
      tab.dataset.docId=String(d.id);
      if(isAct)tab.id="ps-doc-tab";
      const nm=document.createElement("b");if(isAct)nm.id="ps-doc-name";nm.textContent=isAct?docName:d.docName;
      const mt=document.createElement("span");if(isAct)mt.id="ps-doc-meta";
      const curL=isAct?activeLayer():d.layers[d.activeIdx];
      const zPct=Math.round((isAct?zoom:d.zoom)*100);
      const isDirty=isAct?dirty:d.dirty;
      mt.textContent=`@ ${zPct}% (${curL?curL.name:"未选中图层"}, RGB/8)${isDirty?" *":""}`;
      const cls=document.createElement("button");cls.type="button";cls.className="ps-doc-close";cls.title="关闭文档";cls.textContent="✕";
      cls.onclick=e=>{e.stopPropagation();closeDoc(d.id)};
      tab.onclick=()=>switchDoc(d.id);
      tab.append(nm,mt,cls);
      docTabsEl.append(tab);
    }
  }
  function updateDocTab(){
    const l=activeLayer();
    const nm=$("ps-doc-name"),mt=$("ps-doc-meta");
    if(nm)nm.textContent=docName;
    if(mt)mt.textContent=`@ ${Math.round(zoom*100)}% (${l?l.name:"未选中图层"}, RGB/8)${dirty?" *":""}`;
  }

  /* ---------- 历史记录 ---------- */
  // 大型画布（如上万像素照片）每份历史若全量克隆所有图层会瞬间吃满内存并提前丢弃旧步骤；
  // 只改动部分图层的操作（移动、转为普通样式等）可显式声明改动图层，其余图层复用上一份历史的画布。
  let histChangedIds=null;
  // Immutable patches are safe to share with every history frame and snapshot.
  // Keep native PSD descriptors too, so undo does not strip an untouched TySh.
  function historySource(l){
    return {region:layerPixels.freeze(l),textPreviewRaster:l.textPreviewRaster,_psdRaw:l._psdRaw,_psdSig:l._psdSig};
  }
  function restoreSource(l,saved){
    if(saved.region)layerPixels.attach(l,saved.region);
    if(saved._psdRaw){l._psdRaw=saved._psdRaw;l._psdSig=saved._psdSig}
    if(saved.textPreviewRaster!==undefined)l.textPreviewRaster=saved.textPreviewRaster;
  }
  function pushHistory(label,f=null,selectionOnly=false){
    if(!f)commitSelFloat();
    if(adjBackup){adjBackup=null;resetAdjSliders()}
    if(!selectionOnly)dirty=true;
    const previous=history[histIdx];
    const reuse=selectionOnly||!!f;
    const prior=new Map(reuse&&previous?previous.layers.map(l=>[l.id,l]):[]);
    const changedIds=histChangedIds;histChangedIds=null;
    const shared=new Map(!reuse&&changedIds&&previous?previous.layers.map(l=>[l.id,l]):[]);
    // 不保存活动图层引用或可写预览缓冲。浮动步骤仅记录偏移与不可变素材。
    const floating=f?{...f,layerId:f.layer.id,layer:null,liveMask:null}:null;
    const snap={
      floating,lastSelection,dirty,
      W,H,activeIdx,editingMask,label:label||"编辑",multi:[...multi],
      selMask:f?null:selection?maskOf(selection):null,
      layers:layers.map(l=>({
        id:l.id,name:l.name,visible:l.visible,opacity:l.opacity,blend:l.blend,...extraState(l),
        solid:!!l._solid,solidBox:l._solidBox?{...l._solidBox}:null,shapeClipped:!!l._shapeClipped,
        fx:cloneFX(l.fx),isFolder:l.isFolder,folded:l.folded,folderId:l.folderId,
        textData:l.textData?cloneTextData(l.textData):null,
        ...historySource(l),
        canvas:(l.isFolder||l.adjustment)?null:layerPixels.read(l)?.canvas||(f?.layer===l&&!f.editingMask?f.baseCanvas:
          (prior.get(l.id)?.canvas&&!prior.get(l.id).region&&previous.floating?.layerId!==l.id?prior.get(l.id).canvas:
            (shared.has(l.id)&&!shared.get(l.id).region&&!changedIds.has(l.id)&&!previous.floating?shared.get(l.id).canvas:cloneCanvas(l.canvas)))),
        mask:f?.layer===l&&f.editingMask?f.baseCanvas:
          (prior.get(l.id)?.mask&&previous.floating?.layerId!==l.id?prior.get(l.id).mask:
            (shared.has(l.id)&&!changedIds.has(l.id)&&!previous.floating?shared.get(l.id).mask:cloneCanvas(l.mask))),
        backing:l.backing?(prior.get(l.id)?.backing||(shared.has(l.id)&&!changedIds.has(l.id)&&!previous.floating&&shared.get(l.id).backing)||{x:l.backing.x,y:l.backing.y,canvas:cloneCanvas(l.backing.canvas),mask:cloneCanvas(l.backing.mask)}):null
      })),
      smartSources:collectSmartSources(layers,previous)
    };
    history=history.slice(0,histIdx+1);
    history.push(snap);
    // 按共享画布去重计费，包含选区和裁剪保留的画布外内容。
    const seen=new Set();let bytes=0;
    function count(c){if(c&&!seen.has(c)){seen.add(c);bytes+=c.width*c.height*4}}
    for(let i=history.length-1;i>=0;i--){
      const h=history[i];
      count(h.selMask);count(h.lastSelection);count(h.floating?.origMask);count(h.floating?.floatCanvas);
      for(const l of h.layers){count(l.canvas);count(l.mask);count(l.backing?.canvas);count(l.backing?.mask)}
      for(const s of h.smartSources||[])count(s.canvas);
      if(history.length-i>MAX_HIST||(history.length-i>3&&bytes>768*1024*1024)){history.splice(0,i+1);break}
    }
    histIdx=history.length-1;
    updateHistoryUI();updateDocTab();
  }
  function restoreHistory(idx){
    if(idx<0||idx>=history.length)return;
    selFloatBuf=null;
    cancelTransform();cancelTextEdit();
    adjBackup=null;resetAdjSliders();
    const snap=history[idx];
    polygon=null;cropRect=null;cropAngle=0;display.style.transform="";lastStroke=null;multi=new Set(snap.multi);
    W=snap.W;H=snap.H;editingMask=!!snap.editingMask;
    dirty=snap.dirty;lastSelection=snap.lastSelection;
    selection=snap.selMask?maskSelection(cloneCanvas(snap.selMask)):null;
    const smartSourceMap=new Map((snap.smartSources||[]).map(s=>[s.id,cloneCanvas(s.canvas)]));
    layers=snap.layers.map(l=>{
      const canvas=l.region?.canvas||(l.canvas?cloneCanvas(l.canvas):makeCanvas(W,H)),mask=cloneCanvas(l.mask);
      const restored={
        id:l.id,name:l.name,visible:l.visible,opacity:l.opacity,blend:l.blend,...extraState(l),
        _solid:!!l.solid,_solidBox:l.solidBox?{...l.solidBox}:null,_shapeClipped:!!l.shapeClipped,
        backing:l.backing?{x:l.backing.x,y:l.backing.y,canvas:cloneCanvas(l.backing.canvas),mask:cloneCanvas(l.backing.mask)}:null,
        fx:cloneFX(l.fx),isFolder:l.isFolder,folded:l.folded,folderId:l.folderId,
        textData:l.textData?cloneTextData(l.textData):null,
        canvas,ctx:canvas.getContext("2d"),mask,maskCtx:mask?mask.getContext("2d"):null
      };
      restoreSource(restored,l);
      if(restored.smart){
        const source=smartSourceMap.get(restored.smart.sourceId);
        if(source)restored.smart={...restored.smart,source};
        else restored.smart=null;
      }
      return restored;
    });
    activeIdx=clamp(snap.activeIdx,-1,layers.length-1);
    histIdx=idx;
    if(snap.floating){
      const layer=layers.find(l=>l.id===snap.floating.layerId);
      selFloatBuf={...snap.floating,layer};paintSelFloat(true);
    }
    syncCanvasSize();render();renderLayerList();syncFXQuickPane();updateHistoryUI();updateDocTab();updateSelFloat();if(tool==="shape")renderToolOpts();
  }
  function snapCapture(label){
    return {
      label:label||"快照",lastSelection,dirty,W,H,activeIdx,editingMask,multi:[...multi],
      selMask:selection?cloneCanvas(maskOf(selection)):null,
      layers:layers.map(l=>({
        id:l.id,name:l.name,visible:l.visible,opacity:l.opacity,blend:l.blend,...extraState(l),
        solid:!!l._solid,solidBox:l._solidBox?{...l._solidBox}:null,shapeClipped:!!l._shapeClipped,
        fx:cloneFX(l.fx),isFolder:l.isFolder,folded:l.folded,folderId:l.folderId,
        textData:l.textData?cloneTextData(l.textData):null,
        ...historySource(l),canvas:(l.isFolder||l.adjustment)?null:layerPixels.read(l)?.canvas||cloneCanvas(l.canvas),
        mask:cloneCanvas(l.mask),
        backing:l.backing?{x:l.backing.x,y:l.backing.y,canvas:cloneCanvas(l.backing.canvas),mask:cloneCanvas(l.backing.mask)}:null
      })),
      smartSources:collectSmartSources(layers)
    };
  }
  function snapApply(snap){
    selFloatBuf=null;cancelTransform();cancelTextEdit();adjBackup=null;resetAdjSliders();
    polygon=null;cropRect=null;cropAngle=0;display.style.transform="";lastStroke=null;multi=new Set(snap.multi||[]);
    W=snap.W;H=snap.H;editingMask=!!snap.editingMask;
    dirty=!!snap.dirty;lastSelection=snap.lastSelection;
    selection=snap.selMask?maskSelection(cloneCanvas(snap.selMask)):null;
    const smartSourceMap=new Map((snap.smartSources||[]).map(s=>[s.id,cloneCanvas(s.canvas)]));
    layers=snap.layers.map(l=>{
      const canvas=l.region?.canvas||(l.canvas?cloneCanvas(l.canvas):makeCanvas(W,H)),mask=cloneCanvas(l.mask);
      const restored={id:l.id,name:l.name,visible:l.visible,opacity:l.opacity,blend:l.blend,...extraState(l),
        _solid:!!l.solid,_solidBox:l.solidBox?{...l.solidBox}:null,_shapeClipped:!!l.shapeClipped,
        backing:l.backing?{x:l.backing.x,y:l.backing.y,canvas:cloneCanvas(l.backing.canvas),mask:cloneCanvas(l.backing.mask)}:null,
        fx:cloneFX(l.fx),isFolder:l.isFolder,folded:l.folded,folderId:l.folderId,
        textData:l.textData?cloneTextData(l.textData):null,canvas,ctx:canvas.getContext("2d"),mask,maskCtx:mask?mask.getContext("2d"):null};
      restoreSource(restored,l);
      if(restored.smart){
        const source=smartSourceMap.get(restored.smart.sourceId);
        if(source)restored.smart={...restored.smart,source};
        else restored.smart=null;
      }
      return restored;
    });
    activeIdx=clamp(snap.activeIdx,-1,layers.length-1);
    syncCanvasSize();render();renderLayerList();syncFXQuickPane();updateHistoryUI();updateDocTab();updateSelFloat();if(tool==="shape")renderToolOpts();
  }
  // 仍在编辑的文字与变换使用各自的步骤，确认后才进入文档历史。
  function canStep(redo){
    if(textEdit)return redo?textEdit.step<textEdit.steps.length-1:textEdit.step>0;
    if(xform)return !!(redo?xform.warpRedo:xform.warpUndo)?.length;
    return redo?histIdx<history.length-1:histIdx>0;
  }
  function syncHistoryButtons(){
    $("ps-undo-btn").disabled=!canStep(false);
    $("ps-redo-btn").disabled=!canStep(true);
    if(drawingMode?.on())drawingMode.sync();
  }
  function updateHistoryUI(){
    syncHistoryButtons();
    histListEl.innerHTML="";
    for(let i=history.length-1;i>=0;i--){
      const row=document.createElement("div");row.className="ps-hist-row";
      const b=document.createElement("button");
      b.type="button";
      b.className="ps-hist-item"+(i===histIdx?" is-cur":i>histIdx?" is-future":"");
      b.innerHTML=`<span>${i+1}. ${history[i].label}</span><small>${history[i].W}×${history[i].H}</small>`;
      b.onclick=()=>restoreHistory(i);
      const src=document.createElement("button");
      src.type="button";src.className="ps-hist-src"+(i===histSourceIdx?" is-source":"");
      src.title="设为历史记录画笔 (Y) 的取样源";src.textContent="◎";src.setAttribute("aria-label","设为历史记录画笔源");
      src.onclick=e=>{e.stopPropagation();histSourceIdx=i;updateHistoryUI();toast("已将「"+history[i].label+"」设为历史画笔源")};
      row.append(b,src);histListEl.append(row);
    }
    const snapList=$("ps-snap-list");
    if(snapList){
      snapList.replaceChildren();
      if(!snapshots.length){const p=document.createElement("small");p.style.color="var(--muted)";p.style.fontSize="11px";p.textContent="点击「新建快照」保存当前画面状态";snapList.append(p)}
      snapshots.forEach((s,i)=>{
        const b=document.createElement("button");b.type="button";b.className="ps-hist-item ps-path-item";
        b.innerHTML=`<span>◈ ${s.label}</span><small>${s.W}×${s.H}</small>`;
        b.title="点击恢复该快照（可撤销）";
        b.onclick=()=>{snapApply(s);pushHistory("恢复快照 · "+s.label);toast("已恢复快照："+s.label)};
        snapList.append(b);
      });
    }
    renderPathsUI();
  }
  function renderPathsUI(){
    const status=$("ps-path-status"),list=$("ps-path-list");
    if(status){
      const n=penPath?.points.length||0;
      status.textContent=n?`当前工作路径：${n} 个锚点${penPath.closed?"（已闭合）":""}。可转为选区、填充或描边。`:"暂无路径。选择钢笔工具在画布上点击添加锚点、拖动拉出贝塞尔手柄，Enter 或双击结束，点击起点闭合。";
    }
    if(!list)return;
    list.replaceChildren();
    if(!paths.length){const p=document.createElement("small");p.style.color="var(--muted)";p.style.fontSize="11px";p.textContent="暂无保存的路径";list.append(p);return}
    paths.forEach((p,i)=>{
      const b=document.createElement("button");b.type="button";b.className="ps-hist-item ps-path-item"+(i===activePathIdx?" is-cur":"");
      b.innerHTML=`<span>▱ ${p.name}</span><small>${p.points.length} 锚点</small>`;
      b.onclick=()=>{penPath=clonePen(p.points,p.closed);activePathIdx=i;setTool("pen");drawOverlay();renderPathsUI()};
      list.append(b);
    });
  }

  /* ---------- 视口与合成渲染（含蒙版 + 完整 PS 图层样式 FX） ---------- */
  function syncCanvasSize(){
    if(display.width!==W)display.width=W;
    if(display.height!==H)display.height=H;
    sizePreview();
    $("ps-resize-w").value=W;$("ps-resize-h").value=H;
    updateHud(0,0);updateDocTab();
  }
  function drawRulers(){
    if(!showRulers||!rulerX||!rulerY)return;
    const vr=canvasArea.getBoundingClientRect();
    const rw=Math.max(1,Math.floor(vr.width-20)),rh=Math.max(1,Math.floor(vr.height-20));
    const dpr=Math.min(2,window.devicePixelRatio||1);
    if(rulerX.width!==Math.round(rw*dpr)||rulerX.height!==Math.round(20*dpr)){rulerX.width=Math.round(rw*dpr);rulerX.height=Math.round(20*dpr)}
    if(rulerY.width!==Math.round(20*dpr)||rulerY.height!==Math.round(rh*dpr)){rulerY.width=Math.round(20*dpr);rulerY.height=Math.round(rh*dpr)}
    const isDark=(document.documentElement.dataset.psTheme||"dark")!=="light";
    const tickCol=isDark?"rgba(190,190,205,0.42)":"rgba(40,55,80,0.42)";
    const textCol=isDark?"rgba(178,178,194,0.85)":"rgba(40,55,80,0.75)";
    const rawStep=60/Math.max(0.05,zoom);
    const nice=[1,2,5,10,20,25,50,100,200,250,500,1000,2000];
    const step=nice.find(n=>n>=rawStep)||2000;
    const sub=step>=50?step/5:step/2;

    // 水平标尺
    const cx=rulerX.getContext("2d");
    cx.setTransform(dpr,0,0,dpr,0,0);cx.clearRect(0,0,rw,20);
    cx.strokeStyle=tickCol;cx.fillStyle=textCol;cx.font="9px system-ui,sans-serif";cx.textBaseline="top";
    const startX=Math.floor((20-panX)/zoom/sub)*sub,endX=(vr.width-panX)/zoom;
    cx.beginPath();
    for(let v=startX;v<=endX;v+=sub){
      const sx=panX+v*zoom-20;if(sx<0||sx>rw)continue;
      const major=Math.abs(Math.round(v)%step)<0.01;
      cx.moveTo(sx,major?2:12);cx.lineTo(sx,20);
      if(major)cx.fillText(String(Math.round(v)),sx+2,1);
    }
    cx.stroke();

    // 垂直标尺
    const cy=rulerY.getContext("2d");
    cy.setTransform(dpr,0,0,dpr,0,0);cy.clearRect(0,0,20,rh);
    cy.strokeStyle=tickCol;cy.fillStyle=textCol;cy.font="9px system-ui,sans-serif";
    const startY=Math.floor((20-panY)/zoom/sub)*sub,endY=(vr.height-panY)/zoom;
    cy.beginPath();
    for(let v=startY;v<=endY;v+=sub){
      const sy=panY+v*zoom-20;if(sy<0||sy>rh)continue;
      const major=Math.abs(Math.round(v)%step)<0.01;
      cy.moveTo(major?2:12,sy);cy.lineTo(20,sy);
      if(major){
        cy.save();cy.translate(1,sy+2);cy.rotate(-Math.PI/2);
        cy.textAlign="right";cy.textBaseline="top";
        cy.fillText(String(Math.round(v)),0,0);
        cy.restore();
      }
    }
    cy.stroke();
  }
  function viewBounds(){
    const vr=canvasArea.getBoundingClientRect();
    const ox=showRulers?20:0,oy=showRulers?20:0;
    const vw=Math.max(80,vr.width-ox-12),vh=Math.max(80,vr.height-oy-12);
    const dw=W*zoom,dh=H*zoom;
    const minVisX=Math.min(dw,vw*0.15,120),minVisY=Math.min(dh,vh*0.15,120);
    return {
      ox,oy,vw,vh,dw,dh,
      minX:ox+minVisX-dw,maxX:ox+vw-minVisX,
      minY:oy+minVisY-dh,maxY:oy+vh-minVisY
    };
  }
  function syncScrollbars(){
    if(!scrollXEl||!scrollYEl)return;
    const b=viewBounds();
    const rx=Math.max(1,b.maxX-b.minX),ry=Math.max(1,b.maxY-b.minY);
    const trackX=scrollXEl.clientWidth||1,trackY=scrollYEl.clientHeight||1;
    const thumbW=clamp(Math.round(trackX*(b.vw/(b.vw+rx))),28,trackX);
    const thumbH=clamp(Math.round(trackY*(b.vh/(b.vh+ry))),28,trackY);
    const px=clamp((b.maxX-panX)/rx,0,1),py=clamp((b.maxY-panY)/ry,0,1);
    scrollXThumb.style.width=thumbW+"px";scrollXThumb.style.left=Math.round(px*(trackX-thumbW))+"px";
    scrollYThumb.style.height=thumbH+"px";scrollYThumb.style.top=Math.round(py*(trackY-thumbH))+"px";
  }
  function bindScrollbar(track,thumb,axis){
    if(!track||!thumb)return;
    let drag=null;
    track.addEventListener("pointerdown",e=>{
      e.stopPropagation();track.setPointerCapture(e.pointerId);
      const b=viewBounds(),r=track.getBoundingClientRect();
      const tLen=axis==="x"?thumb.offsetWidth:thumb.offsetHeight;
      const trLen=(axis==="x"?r.width:r.height)-tLen;
      if(e.target!==thumb&&trLen>0){
        const frac=clamp(((axis==="x"?e.clientX-r.left:e.clientY-r.top)-tLen/2)/trLen,0,1);
        if(axis==="x")panX=b.maxX-frac*(b.maxX-b.minX);else panY=b.maxY-frac*(b.maxY-b.minY);
        applyView();
      }
      thumb.classList.add("is-drag");
      drag={s:axis==="x"?e.clientX:e.clientY,pan:axis==="x"?panX:panY,trLen:Math.max(1,trLen),min:axis==="x"?b.minX:b.minY,max:axis==="x"?b.maxX:b.maxY};
    });
    track.addEventListener("pointermove",e=>{
      if(!drag)return;
      const delta=(axis==="x"?e.clientX:e.clientY)-drag.s;
      const dp=(delta/drag.trLen)*(drag.max-drag.min);
      if(axis==="x")panX=drag.pan-dp;else panY=drag.pan-dp;
      applyView();
    });
    track.addEventListener("pointerup",()=>{drag=null;thumb.classList.remove("is-drag")});
    track.addEventListener("pointercancel",()=>{drag=null;thumb.classList.remove("is-drag")});
  }
  bindScrollbar(scrollXEl,scrollXThumb,"x");
  bindScrollbar(scrollYEl,scrollYThumb,"y");
  let sizePreviewKey="";
  function sizePreview(){
    const dpr=Math.min(2,window.devicePixelRatio||1);
    const key=W+"x"+H+"@"+zoom+"|"+dpr;
    if(key===sizePreviewKey)return;
    sizePreviewKey=key;
    checker.style.width=W*zoom+"px";checker.style.height=H*zoom+"px";
    display.style.imageRendering=zoom>=1?"pixelated":"auto";
    overlay.style.imageRendering=zoom>=1?"pixelated":"auto";
    if(viewCanvas)viewCanvas.style.imageRendering=zoom>=1?"pixelated":"auto";
  }
  // 视口显示层：只渲染当前可见的视口区域（画布分辨率固定为视口大小 × dpr），不再按整张文档 × zoom × dpr 建大画布。
  // 既避免 iOS Safari 在高缩放（>=90%）时因单个 canvas 面积过大而卡顿/崩溃，也让平移/缩放只重采样可见区域。
  let viewPaintKey="";
  function paintView(force=false){
    if(!viewCtx||!viewCanvas)return;
    if(!docs.length){viewCtx.clearRect(0,0,viewCanvas.width,viewCanvas.height);viewPaintKey="";viewCanvas.style.display="none";return}
    viewCanvas.style.display="block";
    const vr=viewBox();
    const vw=Math.max(1,vr.width),vh=Math.max(1,vr.height);
    const dpr=Math.min(2,window.devicePixelRatio||1);
    let outW=Math.max(1,Math.round(vw*dpr)),outH=Math.max(1,Math.round(vh*dpr));
    // 安全上限：任何设备下单视口位图不超过 4M 像素 / 4096px 边长（iOS canvas 面积与内存上限远低于桌面）
    const maxPx=isCoarse()?4000000:6000000,maxDim=4096;
    const cap=Math.min(1,maxDim/Math.max(outW,outH),Math.sqrt(maxPx/(outW*outH)));
    if(cap<1){outW=Math.max(1,Math.floor(outW*cap));outH=Math.max(1,Math.floor(outH*cap))}
    const px=Math.round(panX),py=Math.round(panY);
    const gridOn=showPixelGrid&&zoom>=4;
    const key=W+"x"+H+"@"+zoom+"|"+vw.toFixed(1)+"x"+vh.toFixed(1)+"|"+outW+"x"+outH+"|"+px+","+py+"|g"+(gridOn?1:0);
    if(!force&&key===viewPaintKey)return;
    // 画布自身覆盖整个视口，但通过反平移固定在视口坐标系中；只把文档中真正可见的那一块画到对应位置
    viewCanvas.style.left=(-px)+"px";viewCanvas.style.top=(-py)+"px";
    viewCanvas.style.width=vw+"px";viewCanvas.style.height=vh+"px";
    if(viewCanvas.width!==outW||viewCanvas.height!==outH){viewCanvas.width=outW;viewCanvas.height=outH}
    viewCtx.setTransform(1,0,0,1,0,0);
    viewCtx.clearRect(0,0,outW,outH);
    const stageW=W*zoom,stageH=H*zoom;
    const dx0=Math.max(0,px),dy0=Math.max(0,py),dx1=Math.min(vw,px+stageW),dy1=Math.min(vh,py+stageH);
    if(dx1>dx0&&dy1>dy0){
      // 高分屏/放大查看时也使用高质量重采样，避免最近邻放大把笔触边缘
      // 变成台阶状锯齿；GPU 笔触本身带解析抗锯齿，叠加后保持平滑锐利。
      viewCtx.imageSmoothingEnabled=true;viewCtx.imageSmoothingQuality="high";
      const sx=(dx0-px)/zoom,sy=(dy0-py)/zoom,sw=(dx1-dx0)/zoom,sh=(dy1-dy0)/zoom;
      const kx=outW/vw,ky=outH/vh;
      viewCtx.drawImage(drawingMode?.viewSource()||display,sx,sy,sw,sh,dx0*kx,dy0*ky,(dx1-dx0)*kx,(dy1-dy0)*ky);
    }
    // 高倍缩放时在显示层直接画 1 像素细网格（每 8 像素一条强调线），屏幕像素对齐且不参与导出
    if(gridOn){
      const kx=outW/vw,ky=outH/vh;
      const xA=Math.round(Math.max(0,px)*kx),xB=Math.round(Math.min(vw,px+stageW)*kx);
      const yA=Math.round(Math.max(0,py)*ky),yB=Math.round(Math.min(vh,py+stageH)*ky);
      if(xB>xA&&yB>yA){
        const fine="rgba(148,163,184,0.42)",major="rgba(56,189,248,0.62)";
        const docL=Math.max(0,-px/zoom),docR=Math.min(W,(vw-px)/zoom);
        const i0=Math.ceil(docL),i1=Math.floor(docR);
        for(let i=i0;i<=i1;i++){
          const gx=Math.round((px+i*zoom)*kx);
          if(gx<0||gx>=outW)continue;
          viewCtx.fillStyle=(i%8===0)?major:fine;
          viewCtx.fillRect(gx,yA,1,yB-yA);
        }
        const docT=Math.max(0,-py/zoom),docB=Math.min(H,(vh-py)/zoom);
        const j0=Math.ceil(docT),j1=Math.floor(docB);
        for(let j=j0;j<=j1;j++){
          const gy=Math.round((py+j*zoom)*ky);
          if(gy<0||gy>=outH)continue;
          viewCtx.fillStyle=(j%8===0)?major:fine;
          viewCtx.fillRect(xA,gy,xB-xA,1);
        }
      }
    }
    viewPaintKey=key;
  }
  // 移动图层时的视口增量重绘：只把脏矩形对应的屏幕区域从合成画布重新采样，避免每帧重画整屏
  function paintViewDirty(dr){
    if(!viewCtx||!viewCanvas||!dr||!docs.length)return;
    const prevKey=viewPaintKey;
    paintView(false);
    if(viewPaintKey!==prevKey)return;
    if(showPixelGrid&&zoom>=4){paintView(true);return}
    const vr=viewBox();
    const vw=Math.max(1,vr.width),vh=Math.max(1,vr.height);
    const dpr=Math.min(2,window.devicePixelRatio||1);
    let outW=Math.max(1,Math.round(vw*dpr)),outH=Math.max(1,Math.round(vh*dpr));
    const maxPx=isCoarse()?4000000:6000000,maxDim=4096;
    const cap=Math.min(1,maxDim/Math.max(outW,outH),Math.sqrt(maxPx/(outW*outH)));
    if(cap<1){outW=Math.max(1,Math.floor(outW*cap));outH=Math.max(1,Math.floor(outH*cap))}
    const px=Math.round(panX),py=Math.round(panY),kx=outW/vw,ky=outH/vh;
    const sx0=Math.max(0,Math.floor((px+dr.x*zoom)*kx)-1),sx1=Math.min(outW,Math.ceil((px+(dr.x+dr.w)*zoom)*kx)+1);
    const sy0=Math.max(0,Math.floor((py+dr.y*zoom)*ky)-1),sy1=Math.min(outH,Math.ceil((py+(dr.y+dr.h)*zoom)*ky)+1);
    if(sx1<=sx0||sy1<=sy0)return;
    const docX0=(sx0/kx-px)/zoom,docY0=(sy0/ky-py)/zoom,docW=(sx1-sx0)/kx/zoom,docH=(sy1-sy0)/ky/zoom;
    viewCtx.clearRect(sx0,sy0,sx1-sx0,sy1-sy0);
    viewCtx.imageSmoothingEnabled=true;viewCtx.imageSmoothingQuality="high";
    viewCtx.drawImage(drawingMode?.viewSource()||display,docX0,docY0,docW,docH,sx0,sy0,sx1-sx0,sy1-sy0);
  }
  function applyView(){
    refreshViewRect();
    const b=viewBounds();
    panX=clamp(panX,b.minX,b.maxX);
    panY=clamp(panY,b.minY,b.maxY);
    sizePreview();
    paintView();
    stageWrap.style.transform=`translate3d(${Math.round(panX)}px,${Math.round(panY)}px,0)`;
    if(shownZoom!==zoom){if(drawingMode?.on())drawingMode.sync();shownZoom=zoom;zoomRead.textContent=Math.round(zoom*100)+"%";updateDocTab()}
    drawRulers();
    syncScrollbars();
    updateSelFloat();
    if(textEdit)positionTextEditor();else if(!textFloat.hidden)positionTextFloat();
    drawOverlay();
  }
  const isCoarse=()=>matchMedia("(pointer:coarse)").matches;
  if(isCoarse()){const vpMeta=document.querySelector('meta[name=viewport]');if(vpMeta)vpMeta.content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover"}
  function fitView(){
    const vr=refreshViewRect();
    if(!vr.width||!vr.height)return;
    const drawing=drawingMode?.on(),pad=drawing?Math.min(18,vr.width*.03,vr.height*.035):vr.width<600?12:36;
    // Fit into the unobstructed part of the stage. Only the occupied side
    // needs to make room for the sliders, including on left-handed layouts.
    let left=pad,right=pad,bottom=pad;
    if(drawing){
      const rail=$("ps-draw-rail").getBoundingClientRect();
      if(rail.width){
        if(rail.left>vr.left+vr.width/2)right+=vr.right-rail.left;
        else left+=rail.right-vr.left;
      }
      for(const id of ["ps-draw-ops","ps-draw-timeline","ps-draw-info"]){
        const strip=$(id)?.getBoundingClientRect();
        if(strip?.height){bottom+=Math.min(vr.height*.6,vr.bottom-strip.top);break}
      }
    }
    const fit=Math.min((vr.width-left-right)/W,(vr.height-pad-bottom)/H);
    zoom=clamp(Math.max(W,H)<=256&&fit>=1?Math.floor(fit):Math.min(fit,isCoarse()?2:1.5),drawing ? .005 : .08,64);
    panX=(vr.width+left-right-W*zoom)/2;panY=(vr.height+pad-bottom-H*zoom)/2;
    viewManual=false;
    applyView();
  }
  let viewManual=false,shownZoom=-1;
  function setZoom(next,cx,cy){
    const vr=canvasArea.getBoundingClientRect();
    const mx=cx!==undefined?cx-vr.left:vr.width/2,my=cy!==undefined?cy-vr.top:vr.height/2;
    const prev=zoom;zoom=clamp(next,drawingMode?.on() ? .005 : .08,64);viewManual=true;
    panX=mx-(mx-panX)*(zoom/prev);panY=my-(my-panY)*(zoom/prev);
    applyView();
  }
  function clientToCanvas(cx,cy){
    const vr=viewBox();
    return {x:(cx-vr.left-panX)/zoom,y:(cy-vr.top-panY)/zoom};
  }
  let hudAt=0,hudText="",hudPos=null,hudTimer=0;
  function updateHud(x,y,force){
    if(drawingMode?.on())return;
    const selTxt=selection?` · 选区${selection.inverted?"(反选)":""}`:"";
    const maskTxt=editingMask?" · [编辑蒙版]":"";
    const text=`${W} × ${H} · X ${Math.round(x)}, Y ${Math.round(y)}${selTxt}${maskTxt}`;
    const now=performance.now();
    if(!force&&now-hudAt<60){
      hudPos={x,y};
      if(!hudTimer)hudTimer=setTimeout(()=>{
        hudTimer=0;
        if(hudPos)updateHud(hudPos.x,hudPos.y,true);
      },Math.max(16,60-(now-hudAt)));
      return;
    }
    hudAt=now;hudPos=null;
    if(hud.textContent!==text)hud.textContent=text;
  }

  let scratchA=makeCanvas(1,1),scratchB=makeCanvas(1,1),scratchC=makeCanvas(1,1),clipScratch=makeCanvas(1,1);
  function ensureClipScratch(w,h){
    w=Math.max(1,Math.ceil(w));h=Math.max(1,Math.ceil(h));
    if(clipScratch.width<w||clipScratch.height<h){clipScratch.width=Math.max(w,clipScratch.width);clipScratch.height=Math.max(h,clipScratch.height)}
    return clipScratch;
  }
  function clippedBaseBounds(base){
    if(!base)return null;
    if(layerPixels.read(base))return layerPixels.bounds(layerPixels.read(base),findContentBounds,true);
    if(base.smart)return smartBounds(base);
    if(base.textData)return textBoxBounds(base.textData);
    if(base.shapeData)return shapeBounds(base.shapeData);
    if(base._solid&&!base.mask)return solidLayerBounds(base);
    return cachedAlphaBounds(base.canvas);
  }
  function ensureScratch(){
    if(scratchA.width!==W||scratchA.height!==H){scratchA.width=W;scratchA.height=H;scratchB.width=W;scratchB.height=H;scratchC.width=W;scratchC.height=H}
  }

  // Color/gradient overlays are local pixel operations. Use the same gradient
  // maths on either a whole layer or a native-resolution patch, with absolute
  // coordinates preserved for gradients aligned to the document.
  function overlayFills(source,fx,scratchB,scratchC,offsetX=0,offsetY=0){
    const w=source.width,h=source.height;
    const hasCO=fx.colorOverlay?.on,hasGO=fx.gradOverlay?.on;
    const bctx=scratchB.getContext("2d"),cctx=scratchC?.getContext("2d");
    bctx.clearRect(0,0,w,h);
    bctx.drawImage(source,0,0);
    if(hasCO){
      bctx.globalCompositeOperation="source-in";
      bctx.fillStyle=rgbaStr(fx.colorOverlay.color,fx.colorOverlay.opacity);
      bctx.fillRect(0,0,w,h);
      bctx.globalCompositeOperation="source-over";
    }
    if(hasGO){
      cctx.clearRect(0,0,w,h);
      cctx.drawImage(source,0,0);
      cctx.globalCompositeOperation="source-in";
      const go=fx.gradOverlay,rad=(go.angle??135)*Math.PI/180,sc=clamp(go.scale??100,10,200)/100;
      // 与 Photoshop 一致：勾选「与图层对齐」时渐变按图层内容范围铺满，而不是按整幅画布；支持偏移与缩放
      let gx=W/2-offsetX,gy=H/2-offsetY,ghw=W/2,ghh=H/2;
      if(go.align!==false){
        const bb=cachedAlphaBounds(source);
        if(bb&&bb.w>0&&bb.h>0){gx=bb.x+bb.w/2;gy=bb.y+bb.h/2;ghw=bb.w/2;ghh=bb.h/2}
      }
      gx+=clamp(Number(go.offsetX??0),-100,100)/100*ghw;
      gy-=clamp(Number(go.offsetY??0),-100,100)/100*ghh;
      const halfLen=Math.max(1,(Math.abs(Math.cos(rad))*ghw+Math.abs(Math.sin(rad))*ghh)*sc);
      const dx=Math.cos(rad)*halfLen,dy=Math.sin(rad)*halfLen;
      const gr=cctx.createLinearGradient(gx-dx,gy-dy,gx+dx,gy+dy);
      const stops=(go.stops&&go.stops.length>=2?go.stops:[{pos:0,color:go.c1||"#3074ef",op:100},{pos:100,color:go.c2||"#57d4ff",op:100}]).slice().sort((a,b)=>a.pos-b.pos);
      for(const s of stops){
        const p=clamp(go.reverse?1-s.pos/100:s.pos/100,0,1);
        gr.addColorStop(p,rgbaStr(s.color,(s.op??100)*(go.opacity??100)/100));
      }
      cctx.fillStyle=gr;cctx.fillRect(0,0,w,h);
      cctx.globalCompositeOperation="source-over";
      bctx.drawImage(scratchC,0,0);
      // 渐变半透明时叠加会抬高抗锯齿边缘 alpha，这里按原图层 alpha 重新裁一次，保证边缘透明度与 Photoshop 一致
      bctx.globalCompositeOperation="destination-in";bctx.drawImage(source,0,0);
      bctx.globalCompositeOperation="source-over";
    }
    return scratchB;
  }
  const styledPatches=new WeakMap();
  function localStyle(l){
    const fx=l.fx;
    return !l.mask&&!l.adjustment&&!(fx?.innerShadow?.on||fx?.innerGlow?.on||fx?.outerGlow?.on||
      fx?.backdropBlur?.on||fx?.strokes?.some(s=>s.on)||fx?.dropShadows?.some(s=>s.on)||fx?.stroke?.on||fx?.dropShadow?.on);
  }
  function styledPatch(l,r){
    const fx=l.fx,co=fx?.colorOverlay,go=fx?.gradOverlay,alpha=(fx?.fillOpacity??100)/100;
    if(!co?.on&&!go?.on&&alpha===1)return r;
    const key=JSON.stringify([co,go,alpha]);
    const prev=styledPatches.get(r);
    if(prev?.key===key)return prev.result;
    const src=r.canvas,w=src.width,h=src.height;
    let image=src;
    if(co?.on||go?.on){
      const tmp=go?.on?makeCanvas(w,h):null;
      image=overlayFills(src,fx,makeCanvas(w,h),tmp,r.x,r.y);
      if(tmp)tmp.width=1;
    }
    if(alpha!==1){
      const out=makeCanvas(w,h),c=out.getContext("2d");
      c.globalAlpha=clamp(alpha,0,1);c.drawImage(image,0,0);image=out;
    }
    const result={...r,canvas:image};
    styledPatches.set(r,{key,result});
    return result;
  }
  function paintPatch(ctx,l,opacity,dr,r){
    if(!layerPixels.clip(r,dr))return;
    ctx.save();ctx.globalAlpha=opacity;ctx.globalCompositeOperation=l.blend||"source-over";
    layerPixels.draw(ctx,styledPatch(l,r),dr);
    ctx.restore();
  }
  function renderLayerComposite(l){
    ensureScratch();
    const sctx=scratchA.getContext("2d");
    sctx.clearRect(0,0,W,H);
    // 1. 绘制原图（颜色叠加/渐变叠加在 Photoshop 中会“替换”图层填充颜色，而不是叠在原图上）：
    // 直接叠在原图上会让抗锯齿边缘 alpha 叠加成 a+a(1-a) 并透出底图原色，看起来像凭空多了一圈描边（如青色文字底的渐变叠加）。
    const fx=l.fx||defaultFX();
    const fillAlpha=clamp(fx.fillOpacity??100,0,100)/100;
    const hasCO=!!fx.colorOverlay?.on,hasGO=!!fx.gradOverlay?.on;
    const fill=hasCO||hasGO?overlayFills(l.canvas,fx,scratchB,scratchC):l.canvas;
    sctx.save();sctx.globalAlpha=fillAlpha;sctx.drawImage(fill,0,0);sctx.restore();
    if(fx.innerGlow?.on)drawInnerEffect(sctx,l.canvas,{...fx.innerGlow,dist:0,angle:0});
    if(fx.innerShadow?.on)drawInnerEffect(sctx,l.canvas,fx.innerShadow);
    // 2. 应用无损图层蒙版
    if(l.mask){
      sctx.save();
      sctx.globalCompositeOperation="destination-in";
      sctx.drawImage(l.mask,0,0);
      sctx.restore();
    }
    return scratchA;
  }

  function dilateMask(srcCanvas,radius,colorStr){
    const out=makeCanvas(W,H),oc=out.getContext("2d");
    const tint=makeCanvas(W,H),tc=tint.getContext("2d");
    tc.drawImage(srcCanvas,0,0);
    tc.globalCompositeOperation="source-in";
    tc.fillStyle=colorStr;tc.fillRect(0,0,W,H);
    const r=Math.max(0.5,radius);
    const steps=Math.max(8,Math.min(28,Math.round(r*2.4)));
    for(let i=0;i<steps;i++){
      const a=(i/steps)*Math.PI*2;
      oc.drawImage(tint,Math.cos(a)*r,Math.sin(a)*r);
    }
    if(r>4){
      const innerR=r*0.5,innerSteps=Math.max(8,Math.min(16,Math.round(innerR*2)));
      for(let i=0;i<innerSteps;i++){
        const a=(i/innerSteps)*Math.PI*2;
        oc.drawImage(tint,Math.cos(a)*innerR,Math.sin(a)*innerR);
      }
    }
    return out;
  }
  // 只绘制「阴影」本身：把投射源画到画布外再用 shadowOffset 拉回，避免源像素被一并画进缓冲。
  // 旧写法先 drawImage(caster) 再 destination-out(caster)，抗锯齿边会残留 a*(1-a) 的原色像素，看起来像凭空多了一圈描边。
  function drawShadowOnly(ctx,src,color,blur,dx,dy){
    const off=(ctx.canvas.width||W)+(ctx.canvas.height||H)+64;
    ctx.save();
    ctx.shadowColor=color;ctx.shadowBlur=blur;ctx.shadowOffsetX=dx-off;ctx.shadowOffsetY=dy;
    ctx.drawImage(src,off,0);
    ctx.restore();
  }
  function drawInnerEffect(destCtx,shape,o){
    const sz=Math.max(0,Number(o.size)||0),sp=clamp(Number(o.spread??0),0,100);
    const spreadPx=sp>0?Math.max(1,Math.round((sp/100)*Math.max(2,sz))):0;
    const blurPx=Math.max(0,sz*(1-sp/100));
    // 内阴影/内发光：把形状外部当作投射源，阴影从边缘向形状内部投射，再裁回原形状
    const hole=makeCanvas(W,H),hc=hole.getContext("2d");
    hc.fillStyle="#fff";hc.fillRect(0,0,W,H);
    hc.globalCompositeOperation="destination-out";hc.drawImage(shape,0,0);
    const source=spreadPx>0?dilateMask(hole,spreadPx,"#ffffff"):hole;
    const buf=makeCanvas(W,H),bc=buf.getContext("2d");
    const rad=(o.angle||0)*Math.PI/180,dist=Number(o.dist)||0;
    drawShadowOnly(bc,source,rgbaStr(o.color,o.opacity),blurPx,Math.cos(rad)*dist,Math.sin(rad)*dist);
    bc.globalCompositeOperation="destination-in";bc.drawImage(shape,0,0);
    bc.globalCompositeOperation="source-over";
    destCtx.save();destCtx.globalCompositeOperation=canvasBlendMode(o.blendMode||"normal");destCtx.drawImage(buf,0,0);destCtx.restore();
  }
  function drawStrokeInstance(destCtx,silhouette,st){
    if(!st?.on||!(st.size>0))return;
    const pos=st.pos||"outside",r=st.size,col=rgbaStr(st.color,st.opacity);
    if(pos==="outside"){
      const dil=dilateMask(silhouette,r,col),dc=dil.getContext("2d");
      dc.globalCompositeOperation="destination-out";dc.drawImage(silhouette,0,0);
      destCtx.drawImage(dil,0,0);
    }else if(pos==="inside"){
      const inv=makeCanvas(W,H),ic=inv.getContext("2d");
      ic.fillStyle="#000";ic.fillRect(0,0,W,H);
      ic.globalCompositeOperation="destination-out";ic.drawImage(silhouette,0,0);
      const dil=dilateMask(inv,r,col),dc=dil.getContext("2d");
      dc.globalCompositeOperation="destination-in";dc.drawImage(silhouette,0,0);
      destCtx.drawImage(dil,0,0);
    }else{
      const hr=Math.max(0.5,r/2);
      const outDil=dilateMask(silhouette,hr,col),odc=outDil.getContext("2d");
      odc.globalCompositeOperation="destination-out";odc.drawImage(silhouette,0,0);
      destCtx.drawImage(outDil,0,0);
      const inv=makeCanvas(W,H),ic=inv.getContext("2d");
      ic.fillStyle="#000";ic.fillRect(0,0,W,H);
      ic.globalCompositeOperation="destination-out";ic.drawImage(silhouette,0,0);
      const inDil=dilateMask(inv,hr,col),idc=inDil.getContext("2d");
      idc.globalCompositeOperation="destination-in";idc.drawImage(silhouette,0,0);
      destCtx.drawImage(inDil,0,0);
    }
  }
  function drawDropShadowInstance(destCtx,silhouette,ds){
    if(!ds?.on)return;
    const rad=(ds.angle??120)*Math.PI/180,dist=ds.dist??8,sz=ds.size??14,sp=clamp(ds.spread??0,0,100);
    const spreadPx=sp>0?Math.max(1,Math.round((sp/100)*Math.max(2,sz))):0;
    const blurPx=Math.max(0,sz*(1-sp/100));
    // 只用膨胀后的 alpha 作为投射源；阴影本体在绘制后连同膨胀源一起擦除，不能残留成一圈“描边”
    const caster=spreadPx>0?dilateMask(silhouette,spreadPx,"#ffffff"):silhouette;
    const buf=makeCanvas(W,H),bc=buf.getContext("2d");
    drawShadowOnly(bc,caster,rgbaStr(ds.color,ds.opacity),blurPx,Math.cos(rad)*dist,Math.sin(rad)*dist);
    // 只擦除原图层本体（不是膨胀后的 caster）：扩展/阻塞让阴影可超出图层轮廓，不能反过来把扩展区域擦掉，否则阴影与文字之间会出现缝隙
    bc.globalCompositeOperation="destination-out";bc.drawImage(silhouette,0,0);
    const prevOp=destCtx.globalCompositeOperation;
    if(prevOp==="source-over")destCtx.globalCompositeOperation=canvasBlendMode(ds.blendMode||"normal");
    destCtx.drawImage(buf,0,0);
    destCtx.globalCompositeOperation=prevOp;
  }
  function drawLayerWithFX(targetCtx,l,opacity,base){
    const region=layerPixels.read(l);
    if(region&&(!l.clipped||!base)&&localStyle(l)){paintPatch(targetCtx,l,opacity,null,region);return}
    const fx=(l.fx&&Array.isArray(l.fx.strokes)&&Array.isArray(l.fx.dropShadows))?l.fx:(l.fx=normalizeFX(l.fx));
    let src=(l.mask||hasAnyFX(fx)||(fx.fillOpacity??100)<100)?renderLayerComposite(l):l.canvas;
    let silhouette=src;
    const hasExtFX=fx.dropShadows.some(d=>d.on)||fx.outerGlow?.on||fx.strokes.some(s=>s.on);
    if(l.clipped&&base){
      // 快速路径：剪贴层自身无样式/蒙版时，只在基底内容包围盒内做裁切合成，避免每帧分配整张画布（大图移动时非常关键）
      // 形状/文字/实心底图直接取几何包围盒，避免对整幅 17MP 图层画布做 getImageData 扫描；中间缓冲复用，不再每帧分配。
      const bb=clippedBaseBounds(base);
      if(bb&&!hasAnyFX(fx)&&!l.mask){
        const c=ensureClipScratch(bb.w,bb.h),cc=c.getContext("2d");
        // 直接重置状态，避免在每帧的裁剪缓冲上 save/restore（restore 会触发一次同步光栅化，明显拖慢拖动）
        cc.setTransform(1,0,0,1,0,0);cc.globalAlpha=1;cc.globalCompositeOperation="source-over";
        cc.clearRect(0,0,bb.w,bb.h);
        cc.drawImage(src,bb.x,bb.y,bb.w,bb.h,0,0,bb.w,bb.h);
        cc.globalCompositeOperation="destination-in";cc.globalAlpha=base.opacity/100;
        cc.drawImage(base.canvas,bb.x,bb.y,bb.w,bb.h,0,0,bb.w,bb.h);
        cc.globalAlpha=1;if(base.mask)cc.drawImage(base.mask,bb.x,bb.y,bb.w,bb.h,0,0,bb.w,bb.h);
        cc.globalCompositeOperation="source-over";
        const blend=l.blend||"source-over";
        if(opacity===1&&(blend==="source-over"||blend==="normal"))targetCtx.drawImage(c,0,0,bb.w,bb.h,bb.x,bb.y,bb.w,bb.h);
        else{
          targetCtx.save();targetCtx.globalAlpha=opacity;targetCtx.globalCompositeOperation=blend;
          targetCtx.drawImage(c,0,0,bb.w,bb.h,bb.x,bb.y,bb.w,bb.h);targetCtx.restore();
        }
        return;
      }
      const c=makeCanvas(W,H),ctx=c.getContext("2d");
      ctx.drawImage(src,0,0);ctx.globalCompositeOperation="destination-in";
      ctx.globalAlpha=base.opacity/100;ctx.drawImage(base.canvas,0,0);
      ctx.globalAlpha=1;if(base.mask)ctx.drawImage(base.mask,0,0);src=c;silhouette=src;
    }
    if((fx.fillOpacity??100)<100&&!l.clipped&&hasExtFX){
      silhouette=l.canvas;
      if(l.mask){
        silhouette=cloneCanvas(l.canvas);const ctx=silhouette.getContext("2d");
        ctx.globalCompositeOperation="destination-in";ctx.drawImage(l.mask,0,0);
      }
    }
    targetCtx.save();
    targetCtx.globalAlpha=opacity;
    targetCtx.globalCompositeOperation=l.blend||"source-over";
    // 1. 多实例投影（按列表从底到顶叠加，支持扩展与掏空）
    for(let i=fx.dropShadows.length-1;i>=0;i--)drawDropShadowInstance(targetCtx,silhouette,fx.dropShadows[i]);
    // 2. 外发光
    if(fx.outerGlow?.on){
      const g=fx.outerGlow,gsz=Math.max(0,Number(g.size)||18),gsp=clamp(Number(g.spread??0),0,100);
      const gspreadPx=gsp>0?Math.max(1,Math.round((gsp/100)*Math.max(2,gsz))):0;
      const caster=gspreadPx>0?dilateMask(silhouette,gspreadPx,"#ffffff"):silhouette;
      const buf=makeCanvas(W,H),bc=buf.getContext("2d");
      drawShadowOnly(bc,caster,rgbaStr(g.color,g.opacity),gsz,0,0);
      bc.globalCompositeOperation="destination-out";bc.drawImage(silhouette,0,0);
      const prevOp=targetCtx.globalCompositeOperation;
      if(prevOp==="source-over")targetCtx.globalCompositeOperation=canvasBlendMode(g.blendMode||"normal");
      targetCtx.drawImage(buf,0,0);
      targetCtx.globalCompositeOperation=prevOp;
    }
    // 3. 外部描边（多实例从底到顶绘制）
    for(let i=fx.strokes.length-1;i>=0;i--)if(fx.strokes[i].on&&fx.strokes[i].pos==="outside")drawStrokeInstance(targetCtx,silhouette,fx.strokes[i]);
    // 4. 图层主体（fillOpacity=0 时主体完全透明）
    targetCtx.drawImage(src,0,0);
    // 5. 居中 / 内部描边绘制在主体之上
    for(let i=fx.strokes.length-1;i>=0;i--)if(fx.strokes[i].on&&fx.strokes[i].pos!=="outside")drawStrokeInstance(targetCtx,silhouette,fx.strokes[i]);
    targetCtx.restore();
  }

  function backdropBlurLayer(l,belowCanvas,opacity=100,targetCtx=null){
    const b=l.fx?.backdropBlur;if(!b?.on)return null;
    const dst=targetCtx||dctx,radius=Math.max(0,Number(b.radius||14));
    // 每次重绘都直接读取当前已经画好的下方内容；图层移动/下方内容变化时自动跟随，不缓存快照
    const out=makeCanvas(W,H),oc=out.getContext("2d");
    if(radius>0){
      const pad=Math.max(2,Math.ceil(radius*2));
      const ext=makeCanvas(W+pad*2,H+pad*2),ec=ext.getContext("2d");
      drawPaddedImage(ec,belowCanvas,W,H,pad);
      drawBlurCanvas(oc,ext,-pad,-pad,radius);
    }else oc.drawImage(belowCanvas,0,0);
    // 只保留当前玻璃图层形状范围内（含蒙版）的模糊像素
    oc.globalCompositeOperation="destination-in";oc.drawImage(l.canvas,0,0);
    if(l.mask){oc.globalCompositeOperation="destination-in";oc.drawImage(l.mask,0,0)}
    if((b.tintOpacity??0)>0){
      const tint=makeCanvas(W,H),tc=tint.getContext("2d");
      tc.globalAlpha=clamp((b.tintOpacity??35)/100,0,1);
      tc.fillStyle=b.tint||"#ffffff";tc.fillRect(0,0,W,H);
      tc.globalAlpha=1;tc.globalCompositeOperation="destination-in";tc.drawImage(l.canvas,0,0);
      if(l.mask){tc.globalCompositeOperation="destination-in";tc.drawImage(l.mask,0,0)}
      oc.globalCompositeOperation="source-over";oc.drawImage(tint,0,0);
    }
    dst.save();dst.globalAlpha=opacity;dst.drawImage(out,0,0);dst.restore();
    return out;
  }
  function glassLayerIsolated(l,belowCanvas){
    const out=makeCanvas(W,H);const tmpBelow=belowCanvas||makeCanvas(W,H);
    const tmp=makeCanvas(W,H);backdropBlurLayer(l,tmpBelow,100,tmp.getContext("2d"));
    drawLayerWithFX(tmp.getContext("2d"),l,100,null);
    return tmp;
  }
  function smartBounds(l){
    if(!l.smart?.source)return null;
    const {width:w,height:h}=l.smart.source,m=matrixFromArray(l.smart.matrix);
    if(l._warpPreviewBox)return l._warpPreviewBox;
    if(l.smart.warp){const b=cachedWarpBounds(l,m);if(b)return b}
    const x=[m.e,m.e+m.a*w,m.e+m.c*h,m.e+m.a*w+m.c*h];
    const y=[m.f,m.f+m.b*w,m.f+m.d*h,m.f+m.b*w+m.d*h];
    const x0=Math.floor(Math.min(...x)),y0=Math.floor(Math.min(...y));
    return {x:x0,y:y0,w:Math.ceil(Math.max(...x))-x0,h:Math.ceil(Math.max(...y))-y0};
  }
  function clipBaseAt(index){
    const l=layers[index];if(!l||l.isFolder)return null;
    for(let i=index-1;i>=0;i--){
      const b=layers[i];if(b.isFolder||b.folderId!==l.folderId)return null;
      if(!b.clipped)return b.adjustment?null:b;
    }
    return null;
  }
  function releaseClipsFrom(i){
    const folder=layers[i]?.folderId;
    while(layers[i]?.clipped&&layers[i].folderId===folder){
      layers[i].clipped=false;layers[i]._glassBlurOf=null;i++;
    }
  }
  function paintClipGroup(target,base,clips,opacity){
    // 先在基底的透明度范围内混合，再统一应用基底蒙版、样式和不透明度。
    // 逐层 source-over 会使半透明处愈叠愈实，尤其容易在圆角外沿留下一圈底色。
    const full=hasAnyFX(base.fx)||clips.some(l=>l.adjustment||hasAnyFX(l.fx)||!["source-over","normal"].includes(l.blend));
    const b=full?{x:0,y:0,w:W,h:H}:clippedBaseBounds(base);
    if(!b)return;
    const x=Math.max(0,Math.floor(b.x)),y=Math.max(0,Math.floor(b.y));
    const w=Math.min(W,Math.ceil(b.x+b.w))-x,h=Math.min(H,Math.ceil(b.y+b.h))-y;
    if(w<=0||h<=0)return;
    const buf=ensureClipScratch(w,h),c=buf.getContext("2d");
    c.save();c.resetTransform();c.clearRect(0,0,w,h);
    const copy=src=>c.drawImage(src,x,y,w,h,0,0,w,h);
    copy(base.canvas);
    // 关闭「将剪贴图层混合成组」时，仅基底先与下方颜色混合。
    // 整组的透明度始终只计算一次，不能让剪贴层在半透明边缘堆积。
    const separate=base.fx?.blendClipped===false&&base.blend&&base.blend!=="source-over"&&base.blend!=="normal";
    if(separate){
      const src=c.getImageData(0,0,w,h),alpha=new Uint8Array(w*h);
      for(let j=3;j<src.data.length;j+=4){alpha[j>>2]=src.data[j];src.data[j]=255}
      const opaque=makeCanvas(w,h);opaque.getContext("2d").putImageData(src,0,0);
      c.clearRect(0,0,w,h);copy(target.canvas);
      c.save();c.globalCompositeOperation=base.blend;c.drawImage(opaque,0,0);c.restore();
      const mixed=c.getImageData(0,0,w,h);
      for(let j=3;j<mixed.data.length;j+=4)mixed.data[j]=alpha[j>>2];
      c.putImageData(mixed,0,0);opaque.width=1;
    }
    const groupBlend=separate?"source-over":base.blend||"source-over";
    for(const l of clips){
      if(l.adjustment){applyTone(l,l.opacity/100,null,c);continue}
      let src=l.canvas;
      if(hasAnyFX(l.fx)){
        src=makeCanvas(W,H);drawLayerWithFX(src.getContext("2d"),{...l,clipped:false,blend:"source-over"},1,null);
      }else if(l.mask){
        src=cloneCanvas(l.canvas);const mc=src.getContext("2d");mc.globalCompositeOperation="destination-in";mc.drawImage(l.mask,0,0);
      }
      c.save();c.globalAlpha=l.opacity/100*(hasAnyFX(l.fx)?1:(l.fx?.fillOpacity??100)/100);
      if(!l.blend||l.blend==="source-over"||l.blend==="normal"){
        c.globalCompositeOperation="source-atop";copy(src);
      }else{
        // 混合模式先对未预乘的基底颜色求值，然后还原剪贴前的 alpha。
        const pixels=c.getImageData(0,0,w,h),data=pixels.data,alpha=new Uint8Array(w*h);
        for(let j=3;j<data.length;j+=4){alpha[j>>2]=data[j];data[j]=255}
        c.putImageData(pixels,0,0);c.globalCompositeOperation=l.blend;copy(src);
        const merged=c.getImageData(0,0,w,h);
        for(let j=3;j<data.length;j+=4)merged.data[j]=alpha[j>>2];
        c.putImageData(merged,0,0);
      }
      c.restore();
    }
    if(!full&&base.mask){c.globalCompositeOperation="destination-in";copy(base.mask)}
    c.restore();
    if(full){
      // scratch 可能比当前文档更大，效果运算必须使用实际文档尺寸。
      let image=buf;
      if(buf.width!==W||buf.height!==H){image=makeCanvas(W,H);image.getContext("2d").drawImage(buf,0,0)}
      drawLayerWithFX(target,{...base,canvas:image,blend:groupBlend},opacity,null);
    }else{
      target.save();target.globalAlpha=opacity*(base.fx?.fillOpacity??100)/100;
      target.globalCompositeOperation=groupBlend;
      target.drawImage(buf,0,0,w,h,x,y,w,h);target.restore();
    }
  }
  // 组内图层先按原始层序合成。穿透模式把下方画面纳入计算，组不透明度只应用一次。
  function paintLayerStack(ctx,end=layers.length,dr=null){
    const slice=end===layers.length?layers:layers.slice(0,end);
    if(!slice.some(l=>l.isFolder))return paintSiblingLayers(ctx,slice,dr);
    const tree=new Map(),root=[];
    for(const l of slice)if(l.isFolder)tree.set(l.id,[]);
    for(const l of slice)(tree.get(l.folderId)||root).push(l);
    paintSiblingLayers(ctx,root,dr,tree);
  }
  function paintSiblingLayers(ctx,list,dr,tree){
    for(let i=0;i<list.length;i++){
      const l=list[i];
      if(l.clipped||!l.visible||l.opacity<=0)continue;
      const opacity=l.opacity/100;
      if(l.isFolder){
        const children=tree?.get(l.id);if(!children?.length)continue;
        const through=l.blend==="pass-through"&&!l.mask&&!hasAnyFX(l.fx);
        if(through&&opacity===1){paintSiblingLayers(ctx,children,dr,tree);continue}
        const buf=through?cloneCanvas(ctx.canvas):makeCanvas(W,H),gc=buf.getContext("2d");
        paintSiblingLayers(gc,children,null,tree);
        if(through){
          ctx.save();ctx.globalAlpha=opacity;
          ctx.globalCompositeOperation="destination-out";ctx.fillStyle="#000";ctx.fillRect(0,0,W,H);
          ctx.globalCompositeOperation="lighter";ctx.drawImage(buf,0,0);ctx.restore();
        }else drawLayerWithFX(ctx,{...l,canvas:buf,isFolder:false,blend:l.blend==="pass-through"?"source-over":l.blend},opacity,null);
        buf.width=1;continue;
      }
      if(l.adjustment){applyTone(l,opacity,null,ctx);continue}
      if(l.fx?.backdropBlur?.on)backdropBlurLayer(l,cloneCanvas(ctx.canvas),opacity,ctx);
      const clips=[];
      while(i+1<list.length&&list[i+1].clipped&&!list[i+1].isFolder&&list[i+1].folderId===l.folderId){
        const child=list[++i];if(child.visible&&child.opacity>0)clips.push(child);
      }
      if(clips.length){paintClipGroup(ctx,l,clips,opacity);continue}
      const gs=gpuInkActive&&gpuInkActive.layer===l?gpuInkActive:null;
      if(gs&&l.canvas?.width===W&&l.canvas?.height===H){
        const sx=dr?dr.x:0,sy=dr?dr.y:0,sw=dr?dr.w:W,sh=dr?dr.h:H;
        const fo=(l.fx?.fillOpacity??100)/100;
        const fast=!gs.erase&&!l.mask&&fo===1&&l.opacity===100&&(!l.blend||l.blend==="source-over"||l.blend==="normal");
        if(fast){
          ctx.save();ctx.globalAlpha=opacity;ctx.globalCompositeOperation=l.blend||"source-over";
          ctx.drawImage(l.canvas,sx,sy,sw,sh,sx,sy,sw,sh);
          if(!gs.lost){ctx.globalAlpha=opacity*(gs.opacity??1);ctx.drawImage(gs.canvas,sx,sy,sw,sh,sx,sy,sw,sh);}
          ctx.restore();
        }else{
          const sc=ensureGpuCompCanvas(sw,sh),scx=sc.getContext("2d");
          scx.save();scx.setTransform(1,0,0,1,0,0);scx.globalAlpha=1;scx.globalCompositeOperation="source-over";
          scx.clearRect(0,0,sw,sh);
          scx.drawImage(l.canvas,sx,sy,sw,sh,0,0,sw,sh);
          if(!gs.lost){
            scx.save();
            scx.globalAlpha=gs.opacity??1;
            scx.globalCompositeOperation=gs.erase?"destination-out":"source-over";
            scx.drawImage(gs.canvas,sx,sy,sw,sh,0,0,sw,sh);
            scx.restore();
          }
          if(l.mask){scx.globalCompositeOperation="destination-in";scx.drawImage(l.mask,sx,sy,sw,sh,0,0,sw,sh);}
          scx.restore();
          ctx.save();ctx.globalAlpha=opacity*fo;ctx.globalCompositeOperation=l.blend||"source-over";
          ctx.drawImage(sc,0,0,sw,sh,sx,sy,sw,sh);ctx.restore();
        }
        continue;
      }
      const region=layerPixels.read(l);
      if(region&&localStyle(l)){paintPatch(ctx,l,opacity,dr,region);continue}
      if(dr&&!l.mask&&!hasAnyFX(l.fx)&&(l.fx?.fillOpacity??100)>=100&&l.canvas?.width===W&&l.canvas?.height===H){
        ctx.save();ctx.globalAlpha=opacity;ctx.globalCompositeOperation=l.blend||"source-over";
        ctx.drawImage(l.canvas,dr.x,dr.y,dr.w,dr.h,dr.x,dr.y,dr.w,dr.h);
        ctx.restore();
      }else drawLayerWithFX(ctx,l,opacity,null);
    }
  }
  function render(dirty){
    if(!docs.length)return;
    invalidateLayerBounds();
    const hiddenFolders=new Set(layers.filter(l=>l.isFolder&&!l.visible).map(l=>l.id));
    let dr=null;
    if(dirty&&dirty.w>0&&dirty.h>0){
      const x=Math.max(0,Math.floor(dirty.x)),y=Math.max(0,Math.floor(dirty.y));
      const x2=Math.min(W,Math.ceil(dirty.x+dirty.w)),y2=Math.min(H,Math.ceil(dirty.y+dirty.h));
      if(x2>x&&y2>y&&(x2-x)*(y2-y)<W*H*0.8)dr={x,y,w:x2-x,h:y2-y};
    }
    // 增量重绘的安全性检查：参与合成的图层都必须能用“脏区子矩形/几何剪贴”精确重画。
    // 否则（调整图层、实时背景模糊、带样式/蒙版的层、普通剪贴层）回退整幅重绘，保证画面正确。
    if(dr){
      const inside=(bb,r)=>!!bb&&bb.x>=r.x-0.5&&bb.y>=r.y-0.5&&bb.x+bb.w<=r.x+r.w+0.5&&bb.y+bb.h<=r.y+r.h+0.5;
      let safe=true,base=null;
      for(const l of layers){
        if(l.isFolder&&(l.opacity!==100||l.blend!=="pass-through"||l.mask||hasAnyFX(l.fx))){safe=false;break}
        if(!l.clipped)base=null;
        if(l.isFolder||!l.visible||l.opacity<=0||hiddenFolders.has(l.folderId))continue;
        if(l.clipped&&(!base||base.folderId!==l.folderId))continue;
        if(l.adjustment||(!l.clipped&&l.fx?.backdropBlur?.on)){safe=false;break}
        if(l.clipped){
          if(l._glassBlurOf!==base.id||hasAnyFX(l.fx)||l.mask){safe=false;break}
          let bb=null;
          if(base.shapeData)bb=shapeBounds(base.shapeData);
          else if(base.textData)bb=textBoxBounds(base.textData);
          else if(base._solid&&!base.mask)bb=solidLayerBounds(base);
          if(!inside(bb,dr)){safe=false;break}
        }else{
          if(gpuInkActive&&gpuInkActive.layer===l&&!hasAnyFX(l.fx)&&l.canvas?.width===W&&l.canvas?.height===H){base=l;continue}
          if(!(layerPixels.read(l)&&localStyle(l))&&(l.mask||hasAnyFX(l.fx)||(l.fx?.fillOpacity??100)<100||!l.canvas||l.canvas.width!==W||l.canvas.height!==H)){safe=false;break}
          base=l;
        }
      }
      if(!safe)dr=null;
    }
    if(dr)dctx.clearRect(dr.x,dr.y,dr.w,dr.h);
    else dctx.clearRect(0,0,W,H);
    paintLayerStack(dctx,layers.length,dr);
    // A pen sample changes pixels, not guides, selections or the layer
    // hierarchy. Refresh ancillary UI once at stroke end, even on large art.
    if(action?.pointerId==null){
      if(action?.type!=="move"&&action?.type!=="move-sel-pixels")updateActiveThumb();
      if(layerPanelTab==="channels"&&!$("ps-pane-channels")?.hidden)scheduleChannelUpdate();
      drawOverlay();
    }
    if(drawingMode?.on())drawingMode.painted();
    if(dr)paintViewDirty(dr);
    else paintView(true);
  }

  /* ---------- 选区路径与覆盖层（蚂蚁线 / 自由变换框 / 裁剪框） ---------- */
  function traceSelectionPath(ctx,sel){
    if(!sel)return;
    ctx.beginPath();
    if(sel.kind==="ellipse"){
      ctx.ellipse(sel.x+sel.w/2,sel.y+sel.h/2,Math.max(0.5,sel.w/2),Math.max(0.5,sel.h/2),0,0,Math.PI*2);
    }else if(sel.kind==="lasso"&&sel.points?.length>2){
      ctx.moveTo(sel.points[0].x,sel.points[0].y);
      for(let i=1;i<sel.points.length;i++)ctx.lineTo(sel.points[i].x,sel.points[i].y);
      ctx.closePath();
    }else{
      ctx.rect(sel.x,sel.y,sel.w,sel.h);
    }
  }
  function maskOf(shape){
    if(shape?.mask)return shape.mask;
    const m=makeCanvas(W,H),c=m.getContext("2d");
    if(shape){traceSelectionPath(c,shape);c.fill()}
    return m;
  }
  function selectionPathFromShape(sel){
    const path=new Path2D();
    if(sel.kind==="ellipse")path.ellipse(sel.x+sel.w/2,sel.y+sel.h/2,Math.max(0.5,sel.w/2),Math.max(0.5,sel.h/2),0,0,Math.PI*2);
    else if(sel.kind==="lasso"&&sel.points?.length>2){
      path.moveTo(sel.points[0].x,sel.points[0].y);
      for(let i=1;i<sel.points.length;i++)path.lineTo(sel.points[i].x,sel.points[i].y);
      path.closePath();
    }else path.rect(sel.x,sel.y,sel.w,sel.h);
    return path;
  }
  function selectionFromShape(shape){
    let x=shape.x||0,y=shape.y||0,w=shape.w||0,h=shape.h||0;
    if(shape.kind==="lasso"&&shape.points?.length){
      let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
      for(const p of shape.points){if(p.x<x0)x0=p.x;if(p.x>x1)x1=p.x;if(p.y<y0)y0=p.y;if(p.y>y1)y1=p.y}
      if(Number.isFinite(x0)){x=x0;y=y0;w=Math.max(0,x1-x0);h=Math.max(0,y1-y0)}
    }
    return {mask:maskOf(shape),path:selectionPathFromShape(shape),bounds:{x,y,w,h}};
  }
  function maskSelection(mask){
    const pixels=mask.getContext("2d").getImageData(0,0,W,H).data;
    let peak=0,minX=W,minY=H,maxX=-1,maxY=-1;
    for(let y=0,p=3;y<H;y++){
      for(let x=0;x<W;x++,p+=4){
        const a=pixels[p];if(!a)continue;
        if(a>peak)peak=a;
        if(x<minX)minX=x;if(x>maxX)maxX=x;
        if(y<minY)minY=y;if(y>maxY)maxY=y;
      }
    }
    if(!peak)return null;
    // Only trace the occupied rectangle instead of scanning the whole canvas twice.
    const path=new Path2D(),edge=Math.min(128,peak);
    for(let y=minY;y<=maxY+1;y++){
      const row=y*W,above=(y-1)*W;
      let start=-1;
      for(let x=minX;x<=maxX+1;x++){
        const hit=(y<=maxY&&x<=maxX&&pixels[(row+x)*4+3]>=edge)!==(y>minY&&x<=maxX&&pixels[(above+x)*4+3]>=edge);
        if(hit&&start<0)start=x;
        if(!hit&&start>=0){path.moveTo(start,y);path.lineTo(x,y);start=-1}
      }
    }
    for(let x=minX;x<=maxX+1;x++){
      let start=-1;
      for(let y=minY;y<=maxY+1;y++){
        const hit=(x<=maxX&&y<=maxY&&pixels[(y*W+x)*4+3]>=edge)!==(x>minX&&y<=maxY&&pixels[(y*W+x-1)*4+3]>=edge);
        if(hit&&start<0)start=y;
        if(!hit&&start>=0){path.moveTo(x,start);path.lineTo(x,y);start=-1}
      }
    }
    return {mask,path};
  }
  function selectionBounds(sel){
    if(!sel)return null;
    if(sel.mask)return sel.bounds??(sel.bounds=findContentBounds(sel.mask,true));
    if(sel.w>0&&sel.h>0)return {x:sel.x,y:sel.y,w:sel.w,h:sel.h};
    return null;
  }
  function updateSelFloat(){
    // 像素选区或自由变换接管画布时，收起文字工具条，结束后恢复。
    if(!textEdit&&!textFloatHidden){
      const td=floatTypeTarget();
      if(textFloat.hidden===!!td){
        positionTextFloat();
        if(td)syncFloatType(td,inspectRangeStyles(td,0,td.text.length));
      }
    }
    if(!selFloat)return;
    if(drawingMode?.on()){selFloat.hidden=true;drawingMode.refreshTools();return}
    if(!selection||!selection.mask||action||xform||textEdit||tool==="crop"){selFloat.hidden=true;return}
    const b=selectionBounds(selection);
    if(!b){selFloat.hidden=true;return}
    selFloat.hidden=false;
    const vr=canvasArea.getBoundingClientRect();
    const ox=showRulers?24:8,oy=showRulers?24:8;
    const cx=panX+(b.x+b.w/2)*zoom,by=panY+(b.y+b.h)*zoom+10;
    const fw=selFloat.offsetWidth||280,fh=selFloat.offsetHeight||36;
    const left=clamp(cx-fw/2,ox,Math.max(ox,vr.width-fw-16));
    const top=by+fh<vr.height-16?clamp(by,oy,vr.height-fh-16):clamp(panY+b.y*zoom-fh-10,oy,vr.height-fh-16);
    selFloat.style.left=Math.round(left)+"px";
    selFloat.style.top=Math.round(top)+"px";
  }
  function clearSelection(save=true,record=true){
    const had=!!selection;
    commitSelFloat();
    if(save&&selection?.mask)lastSelection=selection.mask;
    selection=null;drawOverlay();updateHud(0,0);updateSelFloat();
    if(had&&record)pushHistory("取消选择",null,true);
  }
  function combineSelection(shape,previous,mode){
    commitSelFloat();
    // A plain new shape/selection needs no full-canvas rescan or extra copies:
    // the mask is painted once and its outline comes straight from the geometry.
    if(mode==="replace"&&shape&&!toolOpts.feather){
      selection=selectionFromShape(shape);
      lastSelection=selection.mask;
      const filled=!!(selection&&inDrawing()&&drawingMode.fillActive()&&artFill());
      pushHistory(filled?"选区填色":"建立选区",null,!filled);
      drawOverlay();updateHud(0,0);updateSelFloat();return;
    }
    const prevMask=previous?.mask;
    const out=mode!=="replace"&&previous?cloneCanvas(maskOf(previous)):makeCanvas(W,H),c=out.getContext("2d");
    if(mode==="subtract")c.globalCompositeOperation="destination-out";
    else if(mode==="intersect")c.globalCompositeOperation="destination-in";
    if(shape){
      if(toolOpts.feather>0&&!supportsCanvasFilter()){c.drawImage(blurCanvasFallback(maskOf(shape),toolOpts.feather),0,0)}
      else{
        if(toolOpts.feather)c.filter=`blur(${toolOpts.feather}px)`;
        c.drawImage(maskOf(shape),0,0);
        c.filter="none";
      }
    }
    selection=maskSelection(out);
    if(selection?.mask)lastSelection=selection.mask;
    else if(prevMask)lastSelection=prevMask;
    const filled=!!(selection&&inDrawing()&&drawingMode.fillActive()&&artFill());
    if(selection||previous)pushHistory(filled?"选区填色":"建立选区",null,!filled);
    drawOverlay();updateHud(0,0);updateSelFloat();
  }
  function invertSelection(){
    if(!selection)return;
    const m=makeCanvas(W,H),c=m.getContext("2d");
    c.fillRect(0,0,W,H);c.globalCompositeOperation="destination-out";c.drawImage(maskOf(selection),0,0);
    selection=maskSelection(m);
    if(selection?.mask)lastSelection=selection.mask;
    pushHistory("反选",null,true);
    drawOverlay();updateHud(0,0);updateSelFloat();
  }
  function reselectLast(){
    if(!lastSelection){toast("没有可重新选择的选区");return}
    if(lastSelection.width!==W||lastSelection.height!==H){toast("上次选区尺寸与当前画布不匹配");return}
    selection=maskSelection(cloneCanvas(lastSelection));drawOverlay();updateHud(0,0);updateSelFloat();
    pushHistory("重新选择",null,true);
  }
  function finishPolygon(){
    if(!polygon)return;
    const p=polygon;polygon=null;dragPreview=null;
    if(p.points.length>=3)combineSelection({kind:"lasso",points:p.points},selection,p.mode);
    else drawOverlay();
  }
  function withSelection(ctx,fn){
    const al=activeLayer();
    const locked=al?.alphaLock&&ctx===al.ctx;
    if(!selection&&!locked){ctx.save();fn(ctx);ctx.restore();return}
    if(selection&&(ctx===al?.ctx||ctx===al?.maskCtx))dropLayerSolid(al);
    const next=cloneCanvas(ctx.canvas),nc=next.getContext("2d");
    fn(nc);
    if(selection){
      const mask=maskOf(selection);
      nc.globalCompositeOperation="destination-in";nc.drawImage(mask,0,0);
      const old=cloneCanvas(ctx.canvas),oc=old.getContext("2d");
      oc.globalCompositeOperation="destination-out";oc.drawImage(mask,0,0);
      nc.globalCompositeOperation="lighter";nc.drawImage(old,0,0);
    }
    if(locked){
      const before=ctx.getImageData(0,0,W,H),after=nc.getImageData(0,0,W,H),d=after.data;
      const coverage=selection?maskOf(selection).getContext("2d").getImageData(0,0,W,H).data:null;
      for(let i=3;i<d.length;i+=4){
        if(coverage&&coverage[i]===0||!d[i]&&before.data[i]){
          d[i-3]=before.data[i-3];d[i-2]=before.data[i-2];d[i-1]=before.data[i-1];
        }
        d[i]=before.data[i];
      }
      ctx.putImageData(after,0,0);
    }else{ctx.clearRect(0,0,W,H);ctx.drawImage(next,0,0)}
  }
  function fillColor(color){
    if(protectText())return;
    const l=activeLayer();if(!l||l.isFolder||l.adjustment&&!editingMask)return;
    withSelection(editingMask&&l.maskCtx||l.ctx,c=>{c.fillStyle=color;c.fillRect(0,0,W,H)});
    render();pushHistory("填充颜色");
  }

  let dragPreview=null;
  function getBoxHandles(cx,cy,bw,bh,rot){
    const hw=bw/2,hh=bh/2,c=Math.cos(rot),s=Math.sin(rot);
    const pt=(lx,ly)=>({x:cx+lx*c-ly*s,y:cy+lx*s+ly*c});
    return [
      {id:"nw",...pt(-hw,-hh)},{id:"n",...pt(0,-hh)},{id:"ne",...pt(hw,-hh)},
      {id:"e",...pt(hw,0)},{id:"se",...pt(hw,hh)},{id:"s",...pt(0,hh)},
      {id:"sw",...pt(-hw,hh)},{id:"w",...pt(-hw,0)},
      {id:"rot",...pt(0,-hh-26/zoom)}
    ];
  }
  function xformRefPoint(t){return {x:t.bx+t.bw/2+(t.refX||0)*t.bw/2,y:t.by+t.bh/2+(t.refY||0)*t.bh/2}}
  function xformAnchorWorld(t,m){
    const p=xformRefPoint(t);return (m||xformMatrix(t)).transformPoint({x:p.x,y:p.y});
  }
  function getXformHandles(){
    if(!xform)return [];
    const t=xform,m=xformMatrix(t),cx=t.bx+t.bw/2,cy=t.by+t.bh/2;
    const pt=(ux,uy)=>{const p=m.transformPoint({x:cx+ux*t.bw/2,y:cy+uy*t.bh/2});return {x:p.x,y:p.y}};
    const hs=[
      {id:"nw",...pt(-1,-1)},{id:"n",...pt(0,-1)},{id:"ne",...pt(1,-1)},
      {id:"e",...pt(1,0)},{id:"se",...pt(1,1)},{id:"s",...pt(0,1)},
      {id:"sw",...pt(-1,1)},{id:"w",...pt(-1,0)}
    ];
    // 旋转柄沿顶边中点的外法线方向偏移，倾斜/旋转/缩放后仍贴在变换框外侧
    const c=m.transformPoint({x:cx,y:cy}),top=hs[1];
    let vx=top.x-c.x,vy=top.y-c.y,len=Math.hypot(vx,vy)||1;
    hs.push({id:"rot",x:top.x+vx/len*26/zoom,y:top.y+vy/len*26/zoom});
    return hs;
  }
  function getLiveMoveHandles(){
    if(tool!=="move"||!toolOpts.showTransform||xform||selection?.mask||action?.type==="move-sel-pixels")return null;
    let b=null;
    if(action?.type==="move"&&action.bounds){
      b={x:action.bounds.x+(action.lastDx||0),y:action.bounds.y+(action.lastDy||0),w:action.bounds.w,h:action.bounds.h};
    }else{
      b=unionBounds(targets());
    }
    if(!b)return null;
    return {bounds:b,handles:getBoxHandles(b.x+b.w/2,b.y+b.h/2,b.w,b.h,0)};
  }
  function getCropHandles(r){
    if(!r)return [];
    const mx=r.x+r.w/2,my=r.y+r.h/2,x2=r.x+r.w,y2=r.y+r.h;
    return [
      {id:"nw",x:r.x,y:r.y},{id:"n",x:mx,y:r.y},{id:"ne",x:x2,y:r.y},
      {id:"e",x:x2,y:my},{id:"se",x:x2,y:y2},{id:"s",x:mx,y:y2},
      {id:"sw",x:r.x,y:y2},{id:"w",x:r.x,y:my}
    ];
  }
  function fitCropRatio(ratio){
    if(!ratio||ratio==="free")return {x:0,y:0,w:W,h:H};
    const r=Number(ratio)||1;
    let cw=W,ch=Math.round(W/r);
    if(ch>H){ch=H;cw=Math.round(H*r)}
    return {x:Math.round((W-cw)/2),y:Math.round((H-ch)/2),w:Math.max(8,cw),h:Math.max(8,ch)};
  }
  /* ---------- 裁剪预设（仿 PS 比例 / 宽×高×分辨率 / 尺寸预设 / 自定义预设） ---------- */
  const CROP_RATIO_PRESETS={
    "1:1":{label:"1 : 1（方形）",w:1,h:1},
    "4:5":{label:"4 : 5（8 : 10）",w:4,h:5},
    "5:7":{label:"5 : 7",w:5,h:7},
    "2:3":{label:"2 : 3（4 : 6）",w:2,h:3},
    "16:9":{label:"16 : 9",w:16,h:9}
  };
  const CROP_SIZE_PRESETS={
    "4x5in300":{label:"4 x 5 英寸 300 ppi",w:1200,h:1500,ppi:300},
    "8.5x11in300":{label:"8.5 x 11 英寸 300 ppi",w:2550,h:3300,ppi:300},
    "1024x768px92":{label:"1024 x 768 像素 92 ppi",w:1024,h:768,ppi:92},
    "1280x800px113":{label:"1280 x 800 像素 113 ppi",w:1280,h:800,ppi:113},
    "1366x768px135":{label:"1366 x 768 像素 135 ppi",w:1366,h:768,ppi:135}
  };
  const CROP_PRESET_KEY="ps-crop-presets-v1";
  let cropCustomPresets=[];
  try{const raw=localStorage.getItem(CROP_PRESET_KEY);if(raw)cropCustomPresets=JSON.parse(raw)||[]}catch{}
  function saveCropCustomPresets(){try{localStorage.setItem(CROP_PRESET_KEY,JSON.stringify(cropCustomPresets))}catch{}}
  function cropGcd(a,b){a=Math.abs(a);b=Math.abs(b);while(b){const t=a%b;a=b;b=t}return a||1}
  function cropRectRatioTerms(r){
    const w=Math.max(1,Math.round(r.w)),h=Math.max(1,Math.round(r.h)),g=cropGcd(w,h);
    return [Math.max(1,Math.round(w/g)),Math.max(1,Math.round(h/g))];
  }
  function setCropRectSizeCentered(w,h,cx=W/2,cy=H/2){
    w=clamp(Math.round(w)||8,8,16384);h=clamp(Math.round(h)||8,8,16384);
    cropRect={x:Math.round(cx-w/2),y:Math.round(cy-h/2),w,h};
  }
  function fitCropRectToAspect(r,preserveArea=false){
    r=Number(r)||1;
    if(!cropRect||preserveArea){
      const cx=cropRect?cropRect.x+cropRect.w/2:W/2,cy=cropRect?cropRect.y+cropRect.h/2:H/2;
      let cw,ch;
      if(preserveArea&&cropRect){const area=Math.max(64,cropRect.w*cropRect.h);cw=Math.sqrt(area*r);ch=cw/r}
      else{cw=W;ch=W/r;if(ch>H){ch=H;cw=H*r}}
      if(cw>16384){cw=16384;ch=cw/r}if(ch>16384){ch=16384;cw=ch*r}
      cropRect={x:Math.round(cx-cw/2),y:Math.round(cy-ch/2),w:Math.max(8,Math.round(cw)),h:Math.max(8,Math.round(ch))};
    }
  }
  function parseCropPresetInput(raw){
    const s=String(raw||"").trim();
    let m=s.match(/^(\d+(?:\.\d+)?)\s*[xX×]\s*(\d+(?:\.\d+)?)(?:\s*[@,，]?\s*(\d+)\s*(?:ppi)?)?$/i);
    if(m){const w=clamp(Math.round(+m[1]),8,16384),h=clamp(Math.round(+m[2]),8,16384),ppi=m[3]?clamp(Math.round(+m[3]),36,1200):300;return {w,h,ppi,label:`${w} x ${h} 像素 ${ppi} ppi`,name:`${w} x ${h} 像素 ${ppi} ppi`}}
    m=s.match(/^(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)$/);
    if(m){const w=+m[1],h=+m[2];if(w>0&&h>0)return {ratio:w/h,w,h,ppi:toolOpts.cropPpi||300,label:`${w} : ${h}`,name:`${w} : ${h}`}}
    return null;
  }
  function cropPresetValue(){const v=toolOpts.cropPreset;return v==="custom"||v==="dimensions"||CROP_RATIO_PRESETS[v]||CROP_SIZE_PRESETS[v]||cropCustomPresets.some(p=>"custom:"+p.id===v)?v:"custom"}
  function resetCropFieldInputs(){toolOpts.cropInputW="";toolOpts.cropInputH="";toolOpts.cropInputPpi=""}
  function applyCropPreset(val){
    const v=String(val||"custom");
    if(v==="__new"){
      const raw=prompt("新建裁剪预设（输入 宽x高 或 比例，如 1200x800、4:3）：","");
      const p=parseCropPresetInput(raw);if(!p){toast("裁剪预设格式无效，请输入如 1200x800 或 4:3");return}
      const item={id:"p"+Date.now().toString(36),...p};
      cropCustomPresets.push(item);saveCropCustomPresets();
      toolOpts.cropPreset="custom:"+item.id;
      applyCropPreset(toolOpts.cropPreset);return;
    }
    if(v==="__delete"){
      if(!cropCustomPresets.length){toast("还没有自定义裁剪预设");return}
      const names=cropCustomPresets.map(p=>p.name);
      const ans=prompt("删除哪个裁剪预设？（输入名称）\n"+names.join("\n"),names.at(-1));
      if(ans==null)return;
      const idx=cropCustomPresets.findIndex(p=>p.name===ans.trim());
      if(idx<0){toast("没有找到该预设");return}
      cropCustomPresets.splice(idx,1);saveCropCustomPresets();toolOpts.cropPreset="custom";renderToolOpts();return;
    }
    if(v==="dimensions"){
      // 仿 PS：宽度、高度、分辨率输入框默认留空等用户填写，不沿用当前裁剪框数值
      toolOpts.cropPreset="dimensions";toolOpts.cropRatio="free";resetCropFieldInputs();
      renderToolOpts();drawOverlay();return;
    }
    if(v==="original"){
      resetCropFieldInputs();
      const r=W/Math.max(1,H);toolOpts.cropPreset="original";toolOpts.cropRatio=String(r);
      cropRect=fitCropRatio(toolOpts.cropRatio);renderToolOpts();drawOverlay();return;
    }
    if(CROP_RATIO_PRESETS[v]){
      resetCropFieldInputs();
      const p=CROP_RATIO_PRESETS[v],r=p.w/p.h;
      toolOpts.cropPreset=v;toolOpts.cropRatio=String(r);cropRect=fitCropRatio(toolOpts.cropRatio);
      renderToolOpts();drawOverlay();return;
    }
    if(v==="front"){
      resetCropFieldInputs();
      const other=docs.find(d=>d.id!==activeDocId)||{W,H};
      const fw=other.W,fh=other.H;toolOpts.cropPreset="front";toolOpts.cropRatio=String(fw/Math.max(1,fh));
      setCropRectSizeCentered(fw,fh,W/2,H/2);renderToolOpts();drawOverlay();return;
    }
    if(CROP_SIZE_PRESETS[v]){
      resetCropFieldInputs();
      const p=CROP_SIZE_PRESETS[v];toolOpts.cropPreset=v;toolOpts.cropPpi=p.ppi;toolOpts.cropRatio=String(p.w/p.h);
      setCropRectSizeCentered(p.w,p.h,W/2,H/2);renderToolOpts();drawOverlay();return;
    }
    if(v.startsWith("custom:")){
      const p=cropCustomPresets.find(x=>"custom:"+x.id===v);
      if(p){
        resetCropFieldInputs();
        toolOpts.cropPreset=v;toolOpts.cropPpi=p.ppi||toolOpts.cropPpi||300;
        if(p.ratio){toolOpts.cropRatio=String(p.ratio);cropRect=fitCropRatio(toolOpts.cropRatio)}
        else{const pw=p.w||p.h*(p.ratio||1),ph=p.h||pw/(p.ratio||1);toolOpts.cropRatio=String(pw/Math.max(1,ph));setCropRectSizeCentered(pw,ph,W/2,H/2)}
        renderToolOpts();drawOverlay();return;
      }
    }
    // 自定义比例（“比例”）：保留当前裁剪框，解除锁定；宽高输入框留空等用户填写
    toolOpts.cropPreset="custom";toolOpts.cropRatio="free";resetCropFieldInputs();
    renderToolOpts();drawOverlay();
  }
  function cropFieldValues(){
    const p=cropPresetValue();
    if(p==="dimensions"||p==="custom")return [toolOpts.cropInputW??"",toolOpts.cropInputH??""];
    if(CROP_SIZE_PRESETS[p])return [cropRect?Math.round(cropRect.w):W,cropRect?Math.round(cropRect.h):H];
    if(CROP_RATIO_PRESETS[p])return [CROP_RATIO_PRESETS[p].w,CROP_RATIO_PRESETS[p].h];
    return cropRectRatioTerms(cropRect||{w:W,h:H});
  }
  function cropFieldPpiValue(){
    const p=cropPresetValue();
    if(p==="dimensions")return toolOpts.cropInputPpi??"";
    return toolOpts.cropPpi||300;
  }
  function syncCropFieldInputs(){
    if(!$("ps-crop-w"))return;
    const [vw,vh]=cropFieldValues();
    $("ps-crop-w").value=vw;$("ps-crop-h").value=vh;
    if($("ps-crop-ppi"))$("ps-crop-ppi").value=cropFieldPpiValue();
  }
  function updateCropFromFields(){
    if(!cropRect)return;
    const rawW=$("ps-crop-w")?.value.trim(),rawH=$("ps-crop-h")?.value.trim();
    const vw=Number(rawW)||0,vh=Number(rawH)||0;
    const blankMode=["dimensions","custom"].includes(cropPresetValue());
    if(blankMode){toolOpts.cropInputW=rawW||"";toolOpts.cropInputH=rawH||""}
    if(vw<=0||vh<=0)return;
    const dim=toolOpts.cropPreset==="dimensions"||!!CROP_SIZE_PRESETS[cropPresetValue()];
    if(dim){
      const cx=cropRect.x+cropRect.w/2,cy=cropRect.y+cropRect.h/2;
      setCropRectSizeCentered(vw,vh,cx,cy);
      toolOpts.cropRatio=String(cropRect.w/cropRect.h);
      if($("ps-crop-ppi")){
        const pv=$("ps-crop-ppi").value.trim();
        if(toolOpts.cropPreset==="dimensions")toolOpts.cropInputPpi=pv;
        toolOpts.cropPpi=clamp(Number(pv)||300,36,1200);
      }
    }else{
      const r=vw/vh;
      if(CROP_RATIO_PRESETS[toolOpts.cropPreset])toolOpts.cropPreset="custom";
      toolOpts.cropRatio=String(r);
      fitCropRectToAspect(r,true);
    }
    drawOverlay();
  }
  function drawTransformBox(hs){
    const draw=inDrawing(),r=(draw?5.5:5)/zoom;
    octx.save();
    octx.strokeStyle=draw?"#fff":"#2563eb";octx.lineWidth=draw?1.8/zoom:Math.max(1.5,1.8/zoom);
    octx.beginPath();octx.moveTo(hs[0].x,hs[0].y);octx.lineTo(hs[2].x,hs[2].y);octx.lineTo(hs[4].x,hs[4].y);octx.lineTo(hs[6].x,hs[6].y);octx.closePath();octx.stroke();
    if(draw){octx.strokeStyle="#172336";octx.lineWidth=1/zoom;octx.setLineDash([5/zoom,4/zoom]);octx.stroke();octx.setLineDash([])}
    if(hs[8]){octx.beginPath();octx.moveTo(hs[1].x,hs[1].y);octx.lineTo(hs[8].x,hs[8].y);octx.stroke()}
    for(const h of hs){
      octx.fillStyle=h.id==="rot"?"#2563eb":"#ffffff";
      octx.strokeStyle="#2563eb";octx.lineWidth=1.5/zoom;
      octx.beginPath();
      if(draw){octx.fillStyle=h.id==="rot"?"#2bb979":"#1089ff";octx.strokeStyle="#fff";octx.arc(h.x,h.y,r,0,Math.PI*2)}
      else if(h.id==="rot")octx.arc(h.x,h.y,r*1.15,0,Math.PI*2);
      else octx.rect(h.x-r,h.y-r,r*2,r*2);
      octx.fill();octx.stroke();
    }
    octx.restore();
  }

  function gridColumnLines(){
    const out=[],cols=Math.max(1,Math.round(gridConfig.columns)),g=Math.max(0,gridConfig.gutter),m=Math.max(0,gridConfig.margin);
    const avail=Math.max(20,W-m*2-g*(cols-1)),cw=avail/cols;
    for(let i=0;i<cols;i++){const x=m+i*(cw+g);out.push({x,w:cw})}
    return out;
  }
  // Edit handles, guides and the caret cover just the viewport on a long
  // document. Clearing a 100 MiB overlay for every blink used to stall input.
  function clearOverlay(){
    const windowed=W*H>=4000000&&viewCanvas?.width>0&&viewCanvas?.height>0&&docs.length;
    const w=windowed?viewCanvas.width:W,h=windowed?viewCanvas.height:H;
    if(overlay.width!==w)overlay.width=w;
    if(overlay.height!==h)overlay.height=h;
    octx.resetTransform();octx.clearRect(0,0,w,h);
    if(!windowed){
      if(overlay.dataset.windowed){delete overlay.dataset.windowed;for(const k of ["left","top","width","height"])overlay.style[k]=""}
      return;
    }
    overlay.dataset.windowed="1";
    const px=Math.round(panX),py=Math.round(panY);
    const vw=parseFloat(viewCanvas.style.width)||w,vh=parseFloat(viewCanvas.style.height)||h;
    const kx=w/vw,ky=h/vh;
    overlay.style.left=-px+"px";overlay.style.top=-py+"px";overlay.style.width=vw+"px";overlay.style.height=vh+"px";
    octx.setTransform(zoom*kx,0,0,zoom*ky,px*kx,py*ky);
  }
  function drawOverlay(){
    clearOverlay();
    if(gridConfig.show){
      const g=gridConfig,alpha=clamp(g.opacity/100,0.05,0.8);
      octx.save();octx.lineWidth=Math.max(1,1/zoom);octx.strokeStyle=g.color;octx.globalAlpha=alpha;
      if(g.type==="square"){
        const bs=Math.max(4,Math.round(g.size||64));octx.beginPath();
        for(let x=bs;x<W;x+=bs){octx.moveTo(x,0);octx.lineTo(x,H)}
        for(let y=bs;y<H;y+=bs){octx.moveTo(0,y);octx.lineTo(W,y)}
        octx.stroke();
      }else if(g.type==="baseline"){
        const bs=Math.max(4,Math.round(g.baseline||24));octx.beginPath();
        for(let y=bs;y<H;y+=bs){octx.moveTo(0,y);octx.lineTo(W,y)}
        octx.stroke();
      }else if(g.type==="columns"){
        for(const c of gridColumnLines()){octx.globalAlpha=alpha*0.22;octx.fillStyle=g.color;octx.fillRect(c.x,0,c.w,H);octx.globalAlpha=alpha;octx.strokeRect(c.x,0,c.w,H)}
      }
      octx.restore();
    }
    // 像素网格已改画在视口显示层（paintView），以获得屏幕像素级 1px 细线
    if(symMode!=="off"&&["brush","pencil","eraser","mixer"].includes(tool)){
      octx.save();
      octx.strokeStyle="rgba(56,189,248,0.9)";octx.lineWidth=Math.max(1,1.2/zoom);
      octx.setLineDash([6/zoom,5/zoom]);
      octx.beginPath();
      if(symMode==="vertical"||symMode==="both"){octx.moveTo(W/2,0);octx.lineTo(W/2,H)}
      if(symMode==="horizontal"||symMode==="both"){octx.moveTo(0,H/2);octx.lineTo(W,H/2)}
      octx.stroke();octx.restore();
    }
    const lw=Math.max(1,1.5/zoom);
    if(selection){
      shadeOutsideSelection(octx);
      octx.save();
      octx.lineWidth=lw;octx.strokeStyle="#000";
      if(selection.path)octx.stroke(selection.path);else{traceSelectionPath(octx,selection);octx.stroke()}
      octx.strokeStyle="#fff";octx.setLineDash([6/zoom,6/zoom]);octx.lineDashOffset=-antsOffset/zoom;
      if(selection.path)octx.stroke(selection.path);else{traceSelectionPath(octx,selection);octx.stroke()}
      octx.restore();
    }
    // 裁剪框允许超出原画布：改由覆盖整个视口的屏幕层绘制（见 drawCropScreenOverlay），主覆盖层不再裁切它
    if(tool==="crop"&&cropRect&&cropRect.w>0&&cropRect.h>0){
      // 兼容旧逻辑：主覆盖层不绘制裁剪框，避免超出画布部分被裁掉
    }
    if(xform){
      if(xform.deform)drawWarpOverlay(octx,xform);
      else drawTransformBox(getXformHandles());
    }else if(!textEdit&&frameLayer()){
      drawTransformBox(getTextEditHandles(activeLayer().textData,tool==="move"));
    }else if(tool==="move"&&toolOpts.showTransform){
      const live=getLiveMoveHandles();
      if(live)drawTransformBox(live.handles);
    }
    // 用户自定义参考线（PS 青色 #06b6d4）
    if(showGuides&&guides.length){
      octx.save();
      octx.strokeStyle="#06b6d4";octx.lineWidth=Math.max(1,1.2/zoom);
      octx.beginPath();
      for(const g of guides){
        if(g.axis==="h"){octx.moveTo(0,g.pos);octx.lineTo(W,g.pos)}
        else{octx.moveTo(g.pos,0);octx.lineTo(g.pos,H)}
      }
      octx.stroke();octx.restore();
    }
    // 智能参考线吸附提示（PS 品红色 #ff2e97；贴画布边时内缩半线宽避免被画布裁切看不见）
    if(smartLines.length){
      octx.save();
      const slw=Math.max(1.6,2/zoom);
      octx.strokeStyle="#ff2e97";octx.lineWidth=slw;
      octx.beginPath();
      for(const sl of smartLines){
        if(sl.axis==="h"){const py=clamp(sl.pos,slw/2,H-slw/2);octx.moveTo(0,py);octx.lineTo(W,py)}
        else{const px=clamp(sl.pos,slw/2,W-slw/2);octx.moveTo(px,0);octx.lineTo(px,H)}
      }
      octx.stroke();octx.restore();
    }
    if(tool==="clone"&&cloneSrc){
      octx.save();octx.strokeStyle="#2563eb";octx.lineWidth=1.5/zoom;const rr=8/zoom;
      octx.beginPath();octx.arc(cloneSrc.x,cloneSrc.y,rr,0,Math.PI*2);
      octx.moveTo(cloneSrc.x-rr*1.4,cloneSrc.y);octx.lineTo(cloneSrc.x+rr*1.4,cloneSrc.y);
      octx.moveTo(cloneSrc.x,cloneSrc.y-rr*1.4);octx.lineTo(cloneSrc.x,cloneSrc.y+rr*1.4);octx.stroke();
      octx.restore();
    }
    if(textEdit){drawTextEditOverlay()}
    if(tool==="pen"&&penPath&&penPath.points.length){
      octx.save();
      const pp=buildPenPath(penPath.points,penPath.closed,penHover&&!action?penHover:null);
      octx.lineWidth=Math.max(1,1.6/zoom);octx.strokeStyle="#38bdf8";octx.stroke(pp);
      const pts=penPath.points,hr=3.4/zoom;
      pts.forEach((p,i)=>{
        if(Math.abs(p.ox-p.x)>0.5||Math.abs(p.oy-p.y)>0.5){
          octx.strokeStyle="#93c5fd";octx.lineWidth=Math.max(0.8,1/zoom);
          octx.beginPath();octx.moveTo(p.ix,p.iy);octx.lineTo(p.ox,p.oy);octx.stroke();
          octx.fillStyle="#38bdf8";
          [[p.ix,p.iy],[p.ox,p.oy]].forEach(([hx,hy])=>{octx.beginPath();octx.arc(hx,hy,hr*0.85,0,Math.PI*2);octx.fill()});
        }
        octx.fillStyle=i===0?"#ffffff":"#38bdf8";octx.strokeStyle="#0b4a7a";octx.lineWidth=Math.max(0.8,1/zoom);
        octx.fillRect(p.x-hr,p.y-hr,hr*2,hr*2);octx.strokeRect(p.x-hr,p.y-hr,hr*2,hr*2);
      });
      octx.restore();
    }
    if(dragPreview)dragPreview(octx,lw);
    drawCropScreenOverlay();
  }
  /* 裁剪屏幕层：把裁剪框画在整个视口上（而非仅画布范围），拉出原画布外时仍能看到边框与手柄 */
  function drawCropScreenOverlay(){
    if(!cropScreen||!cropSctx)return;
    const active=tool==="crop"&&cropRect&&cropRect.w>0&&cropRect.h>0;
    canvasArea.classList.toggle("is-cropping",!!active);
    if(!active){cropSctx.setTransform(1,0,0,1,0,0);cropSctx.clearRect(0,0,cropScreen.width,cropScreen.height);return}
    const vr=canvasArea.getBoundingClientRect();
    if(!vr.width||!vr.height)return;
    const dpr=Math.min(2,window.devicePixelRatio||1);
    const sw=Math.max(1,Math.round(vr.width*dpr)),sh=Math.max(1,Math.round(vr.height*dpr));
    if(cropScreen.width!==sw||cropScreen.height!==sh){cropScreen.width=sw;cropScreen.height=sh}
    const c=cropSctx;
    c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,sw,sh);
    c.setTransform(dpr*zoom,0,0,dpr*zoom,dpr*panX,dpr*panY);
    const ox=showRulers?20:0,oy=showRulers?20:0;
    const vx0=(ox-panX)/zoom,vy0=(oy-panY)/zoom,vx1=(vr.width-panX)/zoom,vy1=(vr.height-panY)/zoom;
    const r=cropRect,x1=r.x,y1=r.y,x2=r.x+r.w,y2=r.y+r.h;
    c.save();
    c.beginPath();c.rect(vx0,vy0,vx1-vx0,vy1-vy0);c.rect(x1,y1,r.w,r.h);
    c.fillStyle="rgba(6,16,36,0.52)";c.fill("evenodd");
    c.strokeStyle="#ffffff";c.lineWidth=Math.max(1.5,2/zoom);
    c.strokeRect(x1,y1,r.w,r.h);
    c.strokeStyle="rgba(255,255,255,0.45)";c.lineWidth=Math.max(0.8,1/zoom);
    for(let i=1;i<=2;i++){
      const gx=x1+r.w*i/3,gy=y1+r.h*i/3;
      c.beginPath();c.moveTo(gx,y1);c.lineTo(gx,y2);c.moveTo(x1,gy);c.lineTo(x2,gy);c.stroke();
    }
    const hl=Math.min(18/zoom,r.w/4,r.h/4),ht=Math.max(3,4.2/zoom);
    c.strokeStyle="#38bdf8";c.lineWidth=ht;c.lineCap="square";
    const mx=(x1+x2)/2,my=(y1+y2)/2;
    c.beginPath();
    c.moveTo(x1,y1+hl);c.lineTo(x1,y1);c.lineTo(x1+hl,y1);
    c.moveTo(x2-hl,y1);c.lineTo(x2,y1);c.lineTo(x2,y1+hl);
    c.moveTo(x1,y2-hl);c.lineTo(x1,y2);c.lineTo(x1+hl,y2);
    c.moveTo(x2-hl,y2);c.lineTo(x2,y2);c.lineTo(x2,y2-hl);
    c.moveTo(mx-hl*0.7,y1);c.lineTo(mx+hl*0.7,y1);
    c.moveTo(mx-hl*0.7,y2);c.lineTo(mx+hl*0.7,y2);
    c.moveTo(x1,my-hl*0.7);c.lineTo(x1,my+hl*0.7);
    c.moveTo(x2,my-hl*0.7);c.lineTo(x2,my+hl*0.7);
    c.stroke();
    if(cropSnapX!=null||cropSnapY!=null){
      c.strokeStyle="#ff2bd6";c.lineWidth=Math.max(1,1.4/zoom);c.beginPath();
      if(cropSnapX!=null){c.moveTo(cropSnapX,vy0);c.lineTo(cropSnapX,vy1)}
      if(cropSnapY!=null){c.moveTo(vx0,cropSnapY);c.lineTo(vx1,cropSnapY)}
      c.stroke();
    }
    c.restore();
  }
  let lastAnts=0;
  function tickAnts(time){
    if(selection&&!action&&time-lastAnts>65){lastAnts=time;antsOffset=(antsOffset+1)%24;drawOverlay()}
    requestAnimationFrame(tickAnts);
  }
  requestAnimationFrame(tickAnts);

  /* ---------- 智能参考线吸附引擎（对齐画布边缘/中心、自定义参考线、其他图层） ---------- */
  function collectSnapTargets(excludeLayerId,opts={}){
    const xs=[],ys=[];
    if(snapTo.canvas){xs.push(0,W/2,W);ys.push(0,H/2,H)}
    if(showGuides&&snapTo.guides){
      for(const g of guides){if(g.axis==="v")xs.push(g.pos);else ys.push(g.pos)}
    }
    if(gridConfig.show&&snapTo.grid){
      const g=gridConfig;
      if(g.type==="columns"){
        for(const c of gridColumnLines())xs.push(c.x,c.x+c.w/2,c.x+c.w);
        ys.push(0,H/2,H);
      }else if(g.type==="baseline"){
        const bs=Math.max(4,g.baseline||24);for(let y=bs;y<H;y+=bs)ys.push(y);
      }else if(g.type==="square"){
        const bs=Math.max(4,g.size||64);
        for(let x=bs;x<W;x+=bs)xs.push(x);
        for(let y=bs;y<H;y+=bs)ys.push(y);
      }
    }
    if(snapTo.layers){
      const hiddenFolders=new Set(layers.filter(l=>l.isFolder&&!l.visible).map(l=>l.id));
      const chosenLayers=opts.allLayers?null:new Set(targets());
      for(const l of layers){
        if(chosenLayers&&chosenLayers.has(l))continue;
        if(l.id===excludeLayerId||l.isFolder||!l.visible||l.opacity<=0||l.adjustment)continue;
        if(l.folderId&&(hiddenFolders.has(l.folderId)||hiddenParent(l)))continue;
        // 剪贴内容的可见区域已由基底提供；避免再次扫描一张完整的模糊副本。
        if(l.clipped)continue;
        const profile=layerSnapProfile(l),b=profile?.bounds;
        if(!b)continue;
        const fullBleed=b.x<=0.5&&b.y<=0.5&&b.x+b.w>=W-0.5&&b.y+b.h>=H-0.5;
        if(!fullBleed){xs.push(b.x,b.x+b.w/2,b.x+b.w);ys.push(b.y,b.y+b.h/2,b.y+b.h)}
        for(const h of profile.holes){
          xs.push(h.x,h.x+h.w/2,h.x+h.w);
          ys.push(h.y,h.y+h.h/2,h.y+h.h);
        }
      }
    }
    return {xs:[...new Set(xs)],ys:[...new Set(ys)]};
  }
  function pushSmartLine(axis,pos){
    if(pos==null)return;
    if(!smartLines.some(s=>s.axis===axis&&Math.abs(s.pos-pos)<0.001))smartLines.push({axis,pos});
  }
  function snapPoint(x,y,targets,disableSnap){
    const res={x,y,lineX:null,lineY:null};
    if(!snapEnabled||disableSnap||!targets)return res;
    const thr=Math.max(4,8/zoom);
    const hx=snapLine(x,targets.xs,thr),hy=snapLine(y,targets.ys,thr);
    if(hx.hit!=null){res.x=hx.val;res.lineX=hx.hit}
    if(hy.hit!=null){res.y=hy.val;res.lineY=hy.hit}
    return res;
  }
  function guideSnapTargets(g){
    const t=collectSnapTargets(null,{allLayers:true});
    if(g.axis==="v")t.xs=t.xs.filter(v=>Math.abs(v-g.pos)>0.001);
    else t.ys=t.ys.filter(v=>Math.abs(v-g.pos)>0.001);
    return t;
  }
  function snapBox(x,y,w,h,targets,disableSnap){
    smartLines=[];
    if(!snapEnabled||disableSnap||!targets)return {dx:0,dy:0};
    const thr=inDrawing()?drawingMode.prefs.distance/zoom:Math.max(4,8/zoom);
    let bestDx=null,bestDistX=thr+1,hitX=null;
    const cx=[x,x+w/2,x+w];
    for(const t of targets.xs){
      for(const p of cx){
        const d=Math.abs(t-p);
        if(d<=thr&&d<bestDistX){bestDistX=d;bestDx=t-p;hitX=t}
      }
    }
    let bestDy=null,bestDistY=thr+1,hitY=null;
    const cy=[y,y+h/2,y+h];
    for(const t of targets.ys){
      for(const p of cy){
        const d=Math.abs(t-p);
        if(d<=thr&&d<bestDistY){bestDistY=d;bestDy=t-p;hitY=t}
      }
    }
    if(hitX!==null)smartLines.push({axis:"v",pos:hitX});
    if(hitY!==null)smartLines.push({axis:"h",pos:hitY});
    return {dx:bestDx||0,dy:bestDy||0};
  }

  /* ---------- 自动选择点击处图层 & 自由变换（Ctrl+T） ---------- */
  function pickLayerAt(px,py){
    const ix=Math.floor(px),iy=Math.floor(py);
    if(ix<0||iy<0||ix>=W||iy>=H)return null;
    const hiddenFolders=new Set(layers.filter(l=>l.isFolder&&!l.visible).map(l=>l.id));
    const r=2,x0=Math.max(0,ix-r),y0=Math.max(0,iy-r),bw=Math.min(W,ix+r+1)-x0,bh=Math.min(H,iy+r+1)-y0;
    for(let i=layers.length-1;i>=0;i--){
      const l=layers[i];
      if(l.isFolder||!l.visible||l.opacity<=0)continue;
      if(l.folderId&&(hiddenFolders.has(l.folderId)||hiddenParent(l)))continue;
      if(l.clipped){
        const base=clipBaseAt(i);
        // 剪贴副本只在基底可见部分可点。选中基底时优先拖动基底，显式选中副本可单独移动纹理。
        if(!base||!base.visible||base.opacity<=0||l._glassBlurOf||chosen(base)||l.adjustment)continue;
        if(base.ctx.getImageData(ix,iy,1,1).data[3]<8||base.maskCtx&&base.maskCtx.getImageData(ix,iy,1,1).data[3]<8)continue;
      }
      // 文字 / 形状 / 实心矩形图层直接按几何边界或包围盒命中，避免在超大画布上读取整张像素
      if(l.textData){
        const local=new DOMMatrix(l.textData.matrix||[1,0,0,1,0,0]).inverse().transformPoint({x:ix+0.5,y:iy+0.5});
        if(l.textData.psdText&&l.textPreviewRaster!==false&&layerPixels.read(l)){
          // PSD fallback font metrics can cover several neighboring layers.
          if(layerPixels.at(layerPixels.read(l),x0,y0,bw,bh,6))return l;
        }else if(inBox(local,l.textData))return l;
        continue;
      }
      if(l.shapeData&&!l._shapeClipped&&!l.mask){
        const b=shapeBounds(l.shapeData);
        if(b&&ix>=b.x-r&&ix<b.x+b.w+r&&iy>=b.y-r&&iy<b.y+b.h+r)return l;
        continue;
      }
      if(l._solid&&!l.mask){
        const b=solidLayerBounds(l);
        if(b&&ix>=b.x-r&&ix<b.x+b.w+r&&iy>=b.y-r&&iy<b.y+b.h+r)return l;
        continue;
      }
      const cb=layerContentBounds(l);
      if(cb&&(ix<cb.x-r||ix>=cb.x+cb.w+r||iy<cb.y-r||iy>=cb.y+cb.h+r))continue;
      const rgn=layerPixels.read(l);
      if(rgn&&!l.mask){
        if(layerPixels.at(rgn,x0,y0,bw,bh,10))return l;
        continue;
      }
      const d=l.ctx.getImageData(x0,y0,bw,bh).data;
      let hit=false;
      for(let k=3;k<d.length;k+=4)if(d[k]>10){hit=true;break}
      if(hit){
        if(l.mask){
          const ma=l.maskCtx.getImageData(ix,iy,1,1).data[3];
          if(ma<=10)continue;
        }
        return l;
      }
    }
    return null;
  }
  // 32 位读取 + 四边扫描：不透明/满幅图片从边缘第一行就能命中，避免整幅逐像素 4 倍索引运算
  function findContentBounds(canvas,strict){
    const cw=canvas.width,ch=canvas.height;
    if(!cw||!ch)return strict?null:{x:0,y:0,w:0,h:0};
    let img;
    try{img=canvas.getContext("2d").getImageData(0,0,cw,ch)}catch{return strict?null:{x:Math.round(cw*0.2),y:Math.round(ch*0.2),w:Math.round(cw*0.6),h:Math.round(ch*0.6)}}
    const u=new Uint32Array(img.data.buffer,img.data.byteOffset,cw*ch);
    const hit=v=>(v>>>24)>6;
    let top=0;
    outerTop:for(;top<ch;top++){
      const off=top*cw;
      for(let x=0;x<cw;x++)if(hit(u[off+x]))break outerTop;
    }
    if(top>=ch)return strict?null:{x:Math.round(cw*0.2),y:Math.round(ch*0.2),w:Math.round(cw*0.6),h:Math.round(ch*0.6)};
    let bot=ch-1;
    outerBot:for(;bot>top;bot--){
      const off=bot*cw;
      for(let x=0;x<cw;x++)if(hit(u[off+x]))break outerBot;
    }
    let left=0;
    outerLeft:for(;left<cw;left++){
      for(let y=top;y<=bot;y++)if(hit(u[y*cw+left]))break outerLeft;
    }
    let right=cw-1;
    outerRight:for(;right>left;right--){
      for(let y=top;y<=bot;y++)if(hit(u[y*cw+right]))break outerRight;
    }
    return {x:left,y:top,w:right-left+1,h:bot-top+1};
  }
  // 以画布对象为键缓存有效像素包围盒（移动/变换会生成新画布对象，缓存自动失效）
  const alphaBoundsCache=new WeakMap();
  function cachedAlphaBounds(canvas){
    if(!canvas)return null;
    let b=alphaBoundsCache.get(canvas);
    if(b===undefined){try{b=findContentBounds(canvas,true)}catch{b=null}alphaBoundsCache.set(canvas,b)}
    return b;
  }
  let layerBoundsEpoch=1;
  const layerBoundsMemo=new WeakMap();
  function invalidateLayerBounds(){layerBoundsEpoch++}
  function shapeBounds(sd,unclipped=false){
    if(!sd)return null;
    if(clamp((sd.opacity??100),0,100)<=0)return null;
    const st=sd.type||"rect",sw=sd.strokeOn?Math.max(0,Number(sd.strokeWidth)||0):0;
    let ax0,ay0,ax1,ay1;
    if(st==="line"||st==="arrow"){
      const a=sd.p0||{x:sd.x,y:sd.y},b=sd.p1||{x:sd.x+sd.w,y:sd.y+sd.h};
      const pad=sw/2+(st==="arrow"?Math.max(12,sw*3.5):0)+1;
      ax0=Math.min(a.x,b.x)-pad;ay0=Math.min(a.y,b.y)-pad;ax1=Math.max(a.x,b.x)+pad;ay1=Math.max(a.y,b.y)+pad;
    }else{
      const align=sd.strokeAlign||"center";
      const sharp=sd.strokeJoin==="miter"&&!["rect","roundrect","ellipse"].includes(st);
      const pad=!sw||align==="inside"?0:(align==="outside"?sw:sw/2)*(sharp?3:1);
      ax0=sd.x-pad;ay0=sd.y-pad;ax1=sd.x+sd.w+pad;ay1=sd.y+sd.h+pad;
    }
    let x0=ax0,y0=ay0,x1=ax1,y1=ay1;
    if(sd.angle){
      const cx=sd.x+sd.w/2,cy=sd.y+sd.h/2,rad=sd.angle*Math.PI/180,co=Math.cos(rad),si=Math.sin(rad);
      const pts=[[ax0,ay0],[ax1,ay0],[ax1,ay1],[ax0,ay1]].map(([x,y])=>{const dx=x-cx,dy=y-cy;return [cx+dx*co-dy*si,cy+dx*si+dy*co]});
      x0=Math.min(...pts.map(p=>p[0]));x1=Math.max(...pts.map(p=>p[0]));y0=Math.min(...pts.map(p=>p[1]));y1=Math.max(...pts.map(p=>p[1]));
    }
    if(unclipped)return {x:Math.floor(x0),y:Math.floor(y0),w:Math.max(1,Math.ceil(x1)-Math.floor(x0)),h:Math.max(1,Math.ceil(y1)-Math.floor(y0))};
    const bx0=clamp(Math.floor(x0),0,W),by0=clamp(Math.floor(y0),0,H),bx1=clamp(Math.ceil(x1),0,W),by1=clamp(Math.ceil(y1),0,H);
    return bx1>bx0&&by1>by0?{x:bx0,y:by0,w:bx1-bx0,h:by1-by0}:null;
  }
  // 完全不透明的实心图层（如 JPEG 照片、纯色填充）：内容就是一块矩形，移动后也能直接算出包围盒，无需回读像素
  function solidLayerBounds(l){
    if(!l?._solid||l.mask)return null;
    const b=l._solidBox;
    if(!b)return null;
    const x0=clamp(Math.floor(b.x),0,W),y0=clamp(Math.floor(b.y),0,H),x1=clamp(Math.ceil(b.x+b.w),0,W),y1=clamp(Math.ceil(b.y+b.h),0,H);
    return x1>x0&&y1>y0?{x:x0,y:y0,w:x1-x0,h:y1-y0}:null;
  }
  function dropLayerSolid(l){if(l){l._solid=false;l._solidBox=null}}
  function layerContentBounds(l){
    if(!l||l.isFolder)return null;
    if(textEdit?.layer===l)return textBoxBounds(textEdit.td);
    const region=layerPixels.read(l);
    if(region&&(!l.textData||l.textData.psdText&&l.textPreviewRaster!==false))return layerPixels.bounds(region,findContentBounds);
    if(l.clipped&&l._glassBlurOf){
      const base=layers.find(x=>x.id===l._glassBlurOf);
      if(base){const bb=layerContentBounds(base);if(bb)return bb}
      return null;
    }
    if(l.textData)return textBoxBounds(l.textData);
    if(l.smart)return smartBounds(l);
    if(l.shapeData&&!l._shapeClipped)return shapeBounds(l.shapeData);
    if(l._solid&&!l.mask)return solidLayerBounds(l);
    const memo=layerBoundsMemo.get(l);
    if(memo&&memo.epoch===layerBoundsEpoch)return memo.box;
    let box=null;
    if(l.backing?.canvas){
      const b=findContentBounds(l.backing.canvas,true);
      if(b)box={x:b.x+l.backing.x,y:b.y+l.backing.y,w:b.w,h:b.h};
    }
    if(!box)box=findContentBounds(l.canvas,true);
    layerBoundsMemo.set(l,{epoch:layerBoundsEpoch,box});
    return box;
  }
  function textBoxBounds(td){
    if(!td)return null;
    const m=new DOMMatrix(td.matrix),x=td.x||0,y=td.y||0,w=Math.max(16,td.w||80),h=Math.max(16,td.h||40);
    const pts=[[x,y],[x+w,y],[x+w,y+h],[x,y+h]].map(([px,py])=>m.transformPoint({x:px,y:py}));
    const minX=Math.min(...pts.map(p=>p.x)),minY=Math.min(...pts.map(p=>p.y));
    const maxX=Math.max(...pts.map(p=>p.x)),maxY=Math.max(...pts.map(p=>p.y));
    return {x:minX,y:minY,w:Math.max(8,maxX-minX),h:Math.max(8,maxY-minY)};
  }
  // 图层吸附特征：有效透明度（图层像素 × 蒙版）的外包围盒，以及被不透明区域完全包围的
  // 透明孔洞（例如中间擦空 / 蒙版挖空的矩形、圆环）。孔洞边缘与中心同样作为对齐线。
  const patchSnaps=new WeakMap();
  function layerSnapProfile(l){
    const r=layerPixels.read(l);
    if(!r||l.mask||l.backing||l.clipped)return scanSnapProfile(l);
    if(patchSnaps.has(r))return patchSnaps.get(r);
    const b=layerContentBounds(l);
    const profile=!b?null:l.textData||layerPixels.solid(r.canvas)?{bounds:b,holes:[]}:scanSnapProfile(l,r);
    patchSnaps.set(r,profile);
    return profile;
  }
  function scanSnapProfile(l,region){
    if(l.clipped&&l._glassBlurOf){
      const base=layers.find(x=>x.id===l._glassBlurOf);
      const b=base?layerContentBounds(base):null;
      return b?{bounds:b,holes:[]}:null;
    }
    if(l.smart&&!l.mask){const b=smartBounds(l);return b?{bounds:b,holes:[]}:null}
    if(l.textData){const b=textBoxBounds(l.textData);return b?{bounds:b,holes:[]}:null}
    if(l.shapeData&&!l._shapeClipped){const b=shapeBounds(l.shapeData);return b?{bounds:b,holes:[]}:null}
    if(l._solid&&!l.mask){const b=solidLayerBounds(l);return b?{bounds:b,holes:[]}:null}
    // 大型无蒙版照片的四边均不透明时，直接使用文档边界。保留带孔透明图的精确吸附。
    if(W*H>4000000&&!l.mask&&!l.backing&&fullPhotoLayer(l))return {bounds:{x:0,y:0,w:W,h:H},holes:[]};
    const raw=layerContentBounds(l);
    if(!raw)return null;
    const src=region?region:l.backing?.canvas?{canvas:l.backing.canvas,mask:l.backing.mask,x:l.backing.x,y:l.backing.y}
      :l.canvas?{canvas:l.canvas,mask:l.mask,x:0,y:0}:null;
    if(!src)return null;
    const cw=src.canvas.width,ch=src.canvas.height;
    const rx0=clamp(Math.floor(raw.x-src.x),0,cw),ry0=clamp(Math.floor(raw.y-src.y),0,ch);
    const rx1=clamp(Math.ceil(raw.x+raw.w-src.x),0,cw),ry1=clamp(Math.ceil(raw.y+raw.h-src.y),0,ch);
    const bw=rx1-rx0,bh=ry1-ry0;
    if(bw<=0||bh<=0)return null;
    let img,mimg=null;
    const stride=Math.max(1,Math.ceil(Math.sqrt(bw*bh/2500000)));
    const gw=Math.ceil(bw/stride),gh=Math.ceil(bh/stride),n=gw*gh;
    const sample=stride>1&&region&&!src.mask;
    try{
      if(sample){
        const reduced=makeCanvas(gw,gh),gc=reduced.getContext("2d",{willReadFrequently:true});
        gc.imageSmoothingEnabled=false;
        gc.drawImage(src.canvas,rx0,ry0,bw,bh,0,0,bw/stride,bh/stride);
        img=gc.getImageData(0,0,gw,gh);reduced.width=1;
      }else img=src.canvas.getContext("2d").getImageData(rx0,ry0,bw,bh);
    }catch{return {bounds:raw,holes:[]}}
    if(src.mask&&src.mask.width===cw&&src.mask.height===ch){
      try{mimg=src.mask.getContext("2d").getImageData(rx0,ry0,bw,bh)}catch{mimg=null}
    }
    const opaque=new Uint8Array(n);
    let minX=gw,minY=gh,maxX=-1,maxY=-1;
    for(let gy=0;gy<gh;gy++){
      const sy=gy*stride;
      for(let gx=0;gx<gw;gx++){
        const sx=gx*stride,di=((sample?gy*gw+gx:sy*bw+sx)<<2)+3;
        let a=img.data[di];
        if(mimg)a=a*mimg.data[di]/255;
        if(a>6){
          opaque[gy*gw+gx]=1;
          if(gx<minX)minX=gx;if(gx>maxX)maxX=gx;if(gy<minY)minY=gy;if(gy>maxY)maxY=gy;
        }
      }
    }
    if(maxX<minX)return {bounds:null,holes:[]};
    const outX=src.x+rx0+minX*stride,outY=src.y+ry0+minY*stride;
    const bounds={x:outX,y:outY,w:Math.min(bw-minX*stride,(maxX-minX+1)*stride),h:Math.min(bh-minY*stride,(maxY-minY+1)*stride)};
    // 从采样区域四边向内部灌水标记外部透明区；未被访问到的透明连通块就是内部孔洞。
    const seen=new Uint8Array(n),q=new Int32Array(n);let qt=0;
    const seed=i=>{if(!seen[i]&&!opaque[i]){seen[i]=1;q[qt++]=i}};
    for(let gx=0;gx<gw;gx++){seed(gx);seed((gh-1)*gw+gx)}
    for(let gy=0;gy<gh;gy++){seed(gy*gw);seed(gy*gw+gw-1)}
    for(let qh=0;qh<qt;qh++){
      const i=q[qh],x=i%gw,y=(i/gw)|0;
      if(x>0){const j=i-1;if(!seen[j]&&!opaque[j]){seen[j]=1;q[qt++]=j}}
      if(x+1<gw){const j=i+1;if(!seen[j]&&!opaque[j]){seen[j]=1;q[qt++]=j}}
      if(y>0){const j=i-gw;if(!seen[j]&&!opaque[j]){seen[j]=1;q[qt++]=j}}
      if(y+1<gh){const j=i+gw;if(!seen[j]&&!opaque[j]){seen[j]=1;q[qt++]=j}}
    }
    const holes=[];
    for(let i=0;i<n;i++){
      if(opaque[i]||seen[i])continue;
      let hminx=gw,hminy=gh,hmaxx=-1,hmaxy=-1,area=0;
      qt=0;seen[i]=1;q[qt++]=i;
      while(qt>0){
        const j=q[--qt],x=j%gw,y=(j/gw)|0;
        area++;if(x<hminx)hminx=x;if(x>hmaxx)hmaxx=x;if(y<hminy)hminy=y;if(y>hmaxy)hmaxy=y;
        if(x>0){const k=j-1;if(!seen[k]&&!opaque[k]){seen[k]=1;q[qt++]=k}}
        if(x+1<gw){const k=j+1;if(!seen[k]&&!opaque[k]){seen[k]=1;q[qt++]=k}}
        if(y>0){const k=j-gw;if(!seen[k]&&!opaque[k]){seen[k]=1;q[qt++]=k}}
        if(y+1<gh){const k=j+gw;if(!seen[k]&&!opaque[k]){seen[k]=1;q[qt++]=k}}
      }
      const lx=hminx*stride,ly=hminy*stride;
      const lw=Math.min(bw-lx,(hmaxx-hminx+1)*stride),lh=Math.min(bh-ly,(hmaxy-hminy+1)*stride);
      if(lw>=4&&lh>=4&&area>=4)holes.push({x:src.x+rx0+lx,y:src.y+ry0+ly,w:lw,h:lh});
    }
    return {bounds:region?raw:bounds,holes};
  }
  function unionBounds(list){
    const boxes=list.map(layerContentBounds).filter(Boolean);
    if(!boxes.length)return null;
    const x=Math.min(...boxes.map(b=>b.x)),y=Math.min(...boxes.map(b=>b.y));
    return {x,y,w:Math.max(...boxes.map(b=>b.x+b.w))-x,h:Math.max(...boxes.map(b=>b.y+b.h))-y};
  }
  // 每次重建底图时先把可见区域换成最新笔触，包括擦除留下的透明区域。
  function snapshot(l){
    const b=l.backing;
    function combine(visible,full){
      if(!b||!visible)return visible;
      const out=full?cloneCanvas(full):makeCanvas(b.canvas.width,b.canvas.height),c=out.getContext("2d");
      if(!full)c.fillRect(0,0,out.width,out.height);
      c.clearRect(-b.x,-b.y,W,H);c.drawImage(visible,-b.x,-b.y);return out;
    }
    return {l,b,canvas:l.canvas,mask:l.mask,td:l.textData,src:combine(l.canvas,b?.canvas),ms:combine(l.mask,b?.mask),
      solidBox:l._solid&&l._solidBox?{...l._solidBox}:null,
      sd:l.shapeData?{...l.shapeData,radii:l.shapeData.radii?[...l.shapeData.radii]:undefined,p0:l.shapeData.p0?{...l.shapeData.p0}:undefined,p1:l.shapeData.p1?{...l.shapeData.p1}:undefined}:null,
      shapeClipped:l._shapeClipped,shapeDrawnBounds:l._shapeDrawnBounds,smartWarp:l.smart?.warp||null,smartBounds:l.smart?smartBounds(l):null,
      smartSource:l.smart?.source||null,smartMatrix:l.smart?.matrix?[...l.smart.matrix]:null,smartVersion:l.smart?.version||1};
  }
  function mapLayer(item,m,keep=false,interp=null){
    const {l,b,src,ms,td}=item,sx=b?.x||0,sy=b?.y||0;
    if(l.smart&&item.smartSource){
      const initial=matrixFromArray(item.smartMatrix);
      const next=m.multiply(initial);
      const sw=item.smartSource.width,sh=item.smartSource.height;
      const pts=[[0,0],[sw,0],[sw,sh],[0,sh]].map(([x,y])=>next.transformPoint({x,y}));
      if(l.smart.warp&&keep){
        const wt=savedWarpFrame(l,next);if(wt){const mesh=makeWarpMesh(wt,false);pts.push({x:mesh.x,y:mesh.y},{x:mesh.r,y:mesh.b})}
      }
      const x=Math.floor(Math.min(0,...pts.map(p=>p.x))),y=Math.floor(Math.min(0,...pts.map(p=>p.y)));
      const w=Math.ceil(Math.max(W,...pts.map(p=>p.x)))-x,h=Math.ceil(Math.max(H,...pts.map(p=>p.y)))-y;
      const paint=(image,matrix,dx,dy,width,height,ix=0,iy=0)=>{
        if(!image)return null;
        const c=makeCanvas(width,height),ctx=c.getContext("2d");
        ctx.translate(-dx,-dy);ctx.transform(matrix.a,matrix.b,matrix.c,matrix.d,matrix.e,matrix.f);
        applyInterp(ctx,interp);
        if(image===item.smartSource)paintSmartSource(ctx,l,item.filteredSource||(item.filteredSource=smartRenderedSource(l)));
        else ctx.drawImage(image,ix,iy);
        ctx.resetTransform();return c;
      };
      // 仅平移时用已有的全分辨率变形缓存。提交旋转或缩放时从源图重新采样。
      const translateOnly=m.a===1&&m.b===0&&m.c===0&&m.d===1&&Number.isInteger(m.e)&&Number.isInteger(m.f);
      const sb=item.smartBounds;
      // 平移整像素不会改变采样。复用完整渲染结果，避免每次拖动重新执行智能滤镜。
      const cachedTranslation=translateOnly&&(l.smart.warp||null)===item.smartWarp&&!!(item.b||sb&&sb.x>=0&&sb.y>=0&&sb.x+sb.w<=W&&sb.y+sb.h<=H)&&!item.l._warpPreviewBox;
      if(cachedTranslation||l.smart.warp&&!keep){
        l.canvas=paint(src,m,0,0,W,H,sx,sy);
      }else l.canvas=paint(item.smartSource,next,0,0,W,H);
      l.ctx=l.canvas.getContext("2d");
      if(ms){
        const maskCanvas=paint(ms,m,0,0,W,H,sx,sy);
        l.mask=maskCanvas;l.maskCtx=maskCanvas.getContext("2d");
      }else{
        l.mask=null;l.maskCtx=null;
      }
      const overflow=keep&&(w>W||h>H||pts.some(p=>p.x<0||p.y<0||p.x>W||p.y>H));
      l.backing=overflow?{
        x,y,
        canvas:cachedTranslation?paint(src,m,x,y,w,h,sx,sy):paint(item.smartSource,next,x,y,w,h),
        mask:ms?paint(ms,m,x,y,w,h,sx,sy):null
      }:null;
      l.smart.matrix=matrixToArray(next);
      return;
    }
    const pts=[sx,sx+src.width].flatMap(x=>[sy,sy+src.height].map(y=>m.transformPoint({x,y})));
    const x=Math.floor(Math.min(0,...pts.map(p=>p.x))),y=Math.floor(Math.min(0,...pts.map(p=>p.y)));
    const w=Math.ceil(Math.max(W,...pts.map(p=>p.x)))-x,h=Math.ceil(Math.max(H,...pts.map(p=>p.y)))-y;
    function draw(image,dx=0,dy=0,width=W,height=H,sub=null,reuse=null){
      if(!image)return null;
      // 拖动过程中复用上一步生成的中间画布，避免每个 pointermove 都新分配整张 W×H 画布（大图明显掉帧）
      let c=reuse&&reuse!==item.canvas&&reuse!==item.mask&&reuse.width===width&&reuse.height===height?reuse:null;
      if(!c)c=makeCanvas(width,height);
      const ctx=c.getContext("2d");
      ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=1;ctx.globalCompositeOperation="source-over";
      if(c===reuse)ctx.clearRect(0,0,width,height);
      ctx.translate(-dx,-dy);ctx.transform(m.a,m.b,m.c,m.d,m.e,m.f);
      applyInterp(ctx,interp);
      // 只绘制有像素的内容包围盒（栅格化文字等小面积图层缩放时大幅提速）
      if(sub&&sub.w>0&&sub.h>0&&(sub.w<image.width||sub.h<image.height))ctx.drawImage(image,sub.x,sub.y,sub.w,sub.h,sx+sub.x,sy+sub.y,sub.w,sub.h);
      else ctx.drawImage(image,sx,sy);
      ctx.restore();return c;
    }
    const skipRaster=!!(l.shapeData&&item.sd&&!l.smart);
    if(!skipRaster&&item._cb===undefined){
      if(!b&&!l._shapeClipped&&(l.textData||l.shapeData||l._solid)){
        const lb=layerContentBounds(l);
        item._cb=lb?{x:lb.x,y:lb.y,w:lb.w,h:lb.h}:null;
      }else{try{item._cb=findContentBounds(src,true)}catch{item._cb=null}}
    }
    if(item._mb===undefined){try{item._mb=ms?findContentBounds(ms,true):null}catch{item._mb=null}}
    // 矢量形状的像素画布随后会由 renderShapeLayer 重画：这里不再把旧整幅画布拷贝一遍
    if(!skipRaster){l.canvas=draw(src,0,0,W,H,item._cb,l.canvas);l.ctx=l.canvas.getContext("2d");alphaBoundsCache.delete(l.canvas)}
    l.mask=draw(ms,0,0,W,H,item._mb,l.mask);l.maskCtx=l.mask?.getContext("2d");
    let needBack=false;
    if(!skipRaster&&keep&&(w>W||h>H)){
      if(b)needBack=true;
      else{
        const cb=findContentBounds(src,true);
        if(cb){
          const cpts=[cb.x,cb.x+cb.w].flatMap(cx=>[cb.y,cb.y+cb.h].map(cy=>m.transformPoint({x:cx,y:cy})));
          needBack=cpts.some(p=>p.x<0||p.y<0||p.x>W||p.y>H);
        }
      }
    }
    l.backing=needBack?{x,y,canvas:draw(src,x,y,w,h),mask:draw(ms,x,y,w,h)}:null;
    // 不透明实心图层（照片/纯色）做平移或轴对齐缩放后，内容矩形可直接精确变换，无需扫描像素
    if(item.solidBox&&Math.abs(m.b)<1e-6&&Math.abs(m.c)<1e-6){
      const sb=item.solidBox,pts=[[sb.x,sb.y],[sb.x+sb.w,sb.y],[sb.x+sb.w,sb.y+sb.h],[sb.x,sb.y+sb.h]].map(([px,py])=>m.transformPoint({x:px,y:py}));
      const nx0=Math.min(...pts.map(p=>p.x)),ny0=Math.min(...pts.map(p=>p.y)),nx1=Math.max(...pts.map(p=>p.x)),ny1=Math.max(...pts.map(p=>p.y));
      l._solid=true;l._solidBox={x:nx0,y:ny0,w:Math.max(0,nx1-nx0),h:Math.max(0,ny1-ny0)};
    }else if(l._solid)dropLayerSolid(l);
    if(td){
      const a=m.multiply(new DOMMatrix(td.matrix)).translate(td.x,td.y);
      const nextTd={...td,runs:td.runs?td.runs.map(r=>({...r})):undefined,x:0,y:0,matrix:[a.a,a.b,a.c,a.d,a.e,a.f]};
      if(Math.abs(a.a-1)<1e-6&&Math.abs(a.b)<1e-6&&Math.abs(a.c)<1e-6&&Math.abs(a.d-1)<1e-6){
        nextTd.x=a.e;nextTd.y=a.f;nextTd.matrix=undefined;
      }
      l.textData=nextTd;
      // 矢量重绘文字图层，不静默栅格化失真
      drawTextToLayer(l,l.textData);
    }
    if(l.shapeData){
      const base=item.sd||l.shapeData;
      const sd={...base,radii:base.radii?[...base.radii]:undefined,p0:base.p0?{...base.p0}:undefined,p1:base.p1?{...base.p1}:undefined};
      const cx0=base.x+base.w/2,cy0=base.y+base.h/2,a0=(base.angle||0)*Math.PI/180,ca0=Math.cos(a0),sa0=Math.sin(a0);
      const c=m.transformPoint({x:cx0,y:cy0});
      const ux=m.transformPoint({x:cx0+ca0*base.w/2,y:cy0+sa0*base.w/2});
      const uy=m.transformPoint({x:cx0-sa0*base.h/2,y:cy0+ca0*base.h/2});
      const dx=ux.x-c.x,dy=ux.y-c.y;
      // 半轴长变换回全宽高：右缘点距离中心是 w/2，需乘 2；并始终基于变换开始时的原始形状计算，避免拖动中反复叠加
      const nx=Math.max(1,Math.hypot(dx,dy)*2),ny=Math.max(1,Math.hypot(uy.x-c.x,uy.y-c.y)*2);
      sd.w=nx;sd.h=ny;sd.x=c.x-nx/2;sd.y=c.y-ny/2;
      sd.angle=Math.atan2(dy,dx)*180/Math.PI;
      if(sd.p0&&sd.p1){sd.p0=m.transformPoint(base.p0);sd.p1=m.transformPoint(base.p1)}
      l.shapeData=sd;
      renderShapeLayer(l);
    }
  }
  let psDragRenderer=null;
  function getDragRenderer(){
    if(!psDragRenderer&&typeof createPsDragRenderer==="function")psDragRenderer=createPsDragRenderer(viewCanvas);
    return psDragRenderer;
  }
  // For a tall poster the fixed layers outside the viewport contribute no
  // pixels to a drag. Compose only the visible stack below/above the moving
  // patch, then redraw that patch against these two buffers until release.
  function placedMovePreview(item){
    const l=item.l,r=item.region;
    if(!r||!viewCanvas||!viewCtx||!l.visible||l.opacity<=0||l.clipped||hiddenParent(l)||
      showPixelGrid&&zoom>=4||l.fx?.gradOverlay?.on&&l.fx.gradOverlay.align===false)return null;
    if(layers.some(x=>x.visible&&x.opacity>0&&(x.isFolder||x.clipped||!localStyle(x)||
      !["source-over","normal"].includes(x.blend)||!layerPixels.read(x))))return null;
    const mover=styledPatch(l,r);
    const under=makeCanvas(1,1),over=makeCanvas(1,1);
    let key=null,view=null;
    function place(c,src,alpha){
      c.save();
      c.setTransform(view.sx,0,0,view.sy,view.x,view.y);
      c.globalAlpha=alpha;c.imageSmoothingEnabled=zoom<1;c.imageSmoothingQuality="low";
      layerPixels.draw(c,src,view.rect);
      c.restore();
    }
    function refresh(){
      key=viewPaintKey;
      const w=viewCanvas.width,h=viewCanvas.height,px=Math.round(panX),py=Math.round(panY);
      const vw=parseFloat(viewCanvas.style.width)||w,vh=parseFloat(viewCanvas.style.height)||h;
      view={x:px*w/vw,y:py*h/vh,sx:zoom*w/vw,sy:zoom*h/vh,rect:{
        x:Math.floor(-px/zoom)-2,y:Math.floor(-py/zoom)-2,w:Math.ceil(vw/zoom)+5,h:Math.ceil(vh/zoom)+5}};
      for(const c of [under,over]){c.width=w;c.height=h}
      let dest=under.getContext("2d");
      for(const x of layers){
        if(x===l){dest=over.getContext("2d");continue}
        if(!x.visible||x.opacity<=0)continue;
        const p=layerPixels.read(x);
        if(p&&layerPixels.clip(p,view.rect))place(dest,styledPatch(x,p),x.opacity/100);
      }
    }
    return {
      draw(x,y){
        if(key!==viewPaintKey)refresh();
        viewCtx.clearRect(0,0,under.width,under.height);
        viewCtx.drawImage(under,0,0);
        place(viewCtx,{...mover,x:r.x+Math.round(x*W),y:r.y+Math.round(y*H)},l.opacity/100);
        viewCtx.drawImage(over,0,0);
        return "viewport";
      },
      dispose(commit){under.width=over.width=1;viewPaintKey="";if(!commit)paintView(true)}
    };
  }
  function prepareMovePreview(items){
    if(items.length===1&&items[0].region&&items[0].region.canvas.width*items[0].region.canvas.height>=1200000&&W*H>=4000000){
      const view=placedMovePreview(items[0]);
      if(view)return view;
    }
    // 复杂混合、可变调整层和画布外内容继续用原合成器。视图缓存仅在拖动期间有效。
    if(items.length!==1||zoom>1||W*H<350000||!viewCanvas)return null;
    const patch=items[0].region;
    if(patch&&(patch.canvas.width*patch.canvas.height<1800000||patch.x<0||patch.y<0||
      patch.x+patch.canvas.width>W||patch.y+patch.canvas.height>H||items[0].l.fx?.gradOverlay?.align===false&&items[0].l.fx?.gradOverlay?.on))return null;
    const l=items[0].l,index=layers.indexOf(l);
    if(!l.visible||l.clipped||l.adjustment||l.isFolder||l.backing||l.fx?.blendClipped===false||hiddenParent(l))return null;
    const bounds=items[0].smartBounds;
    if(bounds&&(bounds.x<0||bounds.y<0||bounds.x+bounds.w>W||bounds.y+bounds.h>H))return null;
    if(layers.some(g=>g.isFolder&&(g.opacity!==100||!["pass-through","source-over"].includes(g.blend)||g.mask||hasAnyFX(g.fx))))return null;
    const visible=x=>x.visible&&x.opacity>0&&!x.isFolder&&!hiddenParent(x);
    let end=index+1;
    while(end<layers.length&&layers[end].clipped&&l.folderId===layers[end].folderId)end++;
    for(let i=0;i<layers.length;i++){
      const x=layers[i];if(!visible(x))continue;
      if(x.adjustment||hasAnyFX(x.fx)&&!(layerPixels.read(x)&&localStyle(x))||!["source-over","normal"].includes(x.blend))return null;
    }
    const cap=prefs.lowMem||isCoarse()?1800000:4600000;
    const scale=Math.min(1,zoom*Math.min(2,window.devicePixelRatio||1),Math.sqrt(cap/(W*H)),4096/Math.max(W,H));
    const w=Math.max(1,Math.round(W*scale)),h=Math.max(1,Math.round(H*scale));
    if(scale<zoom*.65)return null;
    const images=Array.from({length:4},()=>makeCanvas(w,h));
    const alpha=x=>x.opacity/100*(layerPixels.read(x)&&localStyle(x)?1:(x.fx?.fillOpacity??100)/100);
    // 在预览尺寸合成其他静止的剪贴组，每次手势只做一次。
    let group=null,masked=null;
    function paint(ctx,x,opacity){
      const r=layerPixels.read(x);
      if(r&&localStyle(x)){
        ctx.save();ctx.scale(w/W,h/H);ctx.globalAlpha=opacity;ctx.imageSmoothingQuality="medium";
        layerPixels.draw(ctx,styledPatch(x,r));ctx.restore();
        return;
      }
      let src=x.canvas;
      if(x.mask){
        masked??=makeCanvas(w,h);
        const mc=masked.getContext("2d");
        mc.clearRect(0,0,w,h);mc.globalCompositeOperation="source-over";mc.drawImage(src,0,0,w,h);
        mc.globalCompositeOperation="destination-in";mc.drawImage(x.mask,0,0,w,h);src=masked;
      }
      ctx.globalAlpha=opacity;ctx.imageSmoothingQuality="medium";ctx.drawImage(src,0,0,w,h);
    }
    for(let i=0;i<layers.length;i++){
      const x=layers[i];if(!visible(x))continue;
      const part=i<index?0:i===index?1:i<end?2:3;
      const ctx=images[part].getContext("2d");
      if(part===1||part===2){paint(ctx,x,part===1?1:alpha(x));continue}
      if(x.clipped)continue;
      if(!layers[i+1]?.clipped||layers[i+1].folderId!==x.folderId){paint(ctx,x,alpha(x));continue}
      group??=makeCanvas(w,h);
      const gc=group.getContext("2d");
      gc.clearRect(0,0,w,h);gc.globalCompositeOperation="source-over";paint(gc,x,1);
      gc.globalCompositeOperation="source-atop";
      while(layers[i+1]?.clipped&&layers[i+1].folderId===x.folderId){
        const clip=layers[++i];if(visible(clip))paint(gc,clip,alpha(clip));
      }
      ctx.globalAlpha=alpha(x);ctx.drawImage(group,0,0);
    }
    if(group)group.width=1;if(masked)masked.width=1;
    try{return getDragRenderer()?.start(images,w,h,alpha(l),prefs.gpu!==false)}
    catch{viewCanvas.style.visibility="";return null}
  }
  function disposeMovePreview(act,commit=false){
    if(!act||act.type!=="move")return;
    if(act.raf)cancelAnimationFrame(act.raf);
    act.preview?.dispose(commit);act.preview=null;act.raf=0;
  }
  function moveSnapshot(l){
    const region=layerPixels.read(l);
    if(!region||l.mask||l.smart||l.shapeData||l.backing||!localStyle(l))return snapshot(l);
    return {l,region,td:l.textData};
  }
  function moveItems(items,dx,dy,commit){
    for(const item of items){
      const {l,region,td}=item;
      if(!region){mapLayer(item,new DOMMatrix().translate(dx,dy),!!commit);continue}
      // Position is relative to the pointer-down snapshot, never to a previous
      // preview. Keep the PSD raster and original font when translating text.
      layerPixels.attach(l,dx||dy?{...region,x:region.x+dx,y:region.y+dy}:region);
      if(td){
        if(td.matrix){const matrix=[...td.matrix];matrix[4]+=dx;matrix[5]+=dy;l.textData={...td,matrix}}
        else l.textData={...td,x:td.x+dx,y:td.y+dy};
      }
    }
  }
  function moveDamage(items,dx,dy,px=0,py=0){
    if(!items.every(i=>i.region))return null;
    let x=Infinity,y=Infinity,right=-Infinity,bottom=-Infinity;
    for(const {region:r} of items){
      x=Math.min(x,r.x+dx,r.x+px);y=Math.min(y,r.y+dy,r.y+py);
      right=Math.max(right,r.x+r.canvas.width+Math.max(dx,px));
      bottom=Math.max(bottom,r.y+r.canvas.height+Math.max(dy,py));
    }
    return {x:x-2,y:y-2,w:right-x+4,h:bottom-y+4};
  }
  function moveDirtyPadding(items){
    let pad=0;
    for(const item of items||[]){
      const fx=item.l?.fx;if(!fx)continue;
      const strokes=Array.isArray(fx.strokes)?fx.strokes:(fx.stroke?[fx.stroke]:[]);
      const shadows=Array.isArray(fx.dropShadows)?fx.dropShadows:(fx.dropShadow?[fx.dropShadow]:[]);
      for(const s of strokes)if(s?.on)pad=Math.max(pad,(Number(s.size)||0)+2);
      for(const d of shadows)if(d?.on)pad=Math.max(pad,(Number(d.size)||0)+(Number(d.dist)||0)+(Number(d.spread)||0)+2);
      if(fx.outerGlow?.on)pad=Math.max(pad,(Number(fx.outerGlow.size)||18)*2+2);
    }
    // 留出变换框边线与手柄的屏幕像素余量，避免增量重绘后手柄周围出现残影
    return Math.max(pad,Math.ceil(18/zoom))+4;
  }
  function extractMasked(srcCanvas,maskCanvas){
    const out=makeCanvas(W,H),c=out.getContext("2d");
    c.drawImage(srcCanvas,0,0);
    c.globalCompositeOperation="destination-in";c.drawImage(maskCanvas,0,0);
    return out;
  }
  function hasOpaquePixels(canvas){
    const d=canvas.getContext("2d").getImageData(0,0,canvas.width,canvas.height).data;
    for(let i=3;i<d.length;i+=4)if(d[i]>0)return true;
    return false;
  }
  function startTransform(keepDrawing=false){
    // Placing a dropped image can start a transform without a shortcut.
    // Always reveal its controls before the first handle is drawn.
    if(drawingMode?.on()&&keepDrawing!==true)drawingMode.exit();
    commitSelFloat();
    if(xform){commitTransform();return}
    commitTextEdit();
    if(!activeLayer()&&layers.length===1)selectRow(layers[0],false);
    // 有选区时只变换当前图层选区内的像素（未选区域保持原位）
    if(selection?.mask){
      const l=activeLayer();
      if(protectText())return;
      if(!l||l.isFolder||l.adjustment&&!editingMask){toast("请先选择可编辑的像素图层");return}
      const m=cloneCanvas(maskOf(selection));
      const drawCanvas=editingMask&&l.mask?l.mask:l.canvas;
      const floated=extractMasked(drawCanvas,m);
      const b=findContentBounds(floated,true);
      if(!b){toast("当前图层选区内没有可变换的像素");return}
      const base=cloneCanvas(drawCanvas);
      const bc=base.getContext("2d");bc.globalCompositeOperation="destination-out";bc.drawImage(m,0,0);
      xform={
        selTransform:true,layer:l,editingMask:!!(editingMask&&l.mask),
        origCanvas:cloneCanvas(drawCanvas),baseCanvas:base,floatCanvas:floated,origMask:m,
        bx:b.x,by:b.y,bw:b.w,bh:b.h,ocx:b.x+b.w/2,ocy:b.y+b.h/2,cx:b.x+b.w/2,cy:b.y+b.h/2,sx:1,sy:1,rot:0,skewH:0,skewV:0,refX:0,refY:0,interp:defaultXformInterp(),flipX:false,flipY:false,lockRatio:true
      };
      $("ps-xform-btn").classList.add("is-on");renderToolOpts();updateSelFloat();drawOverlay();return;
    }
    const movable=targets().filter(l=>!l.lockPos);
    if(!movable.length){toast(activeLayer()?"所选图层已锁定位置":"请先选择图层");return}
    const b=unionBounds(movable);
    if(!b){toast("请选择有内容的图层");return}
    xform={items:movable.map(snapshot),bx:b.x,by:b.y,bw:b.w,bh:b.h,ocx:b.x+b.w/2,ocy:b.y+b.h/2,cx:b.x+b.w/2,cy:b.y+b.h/2,sx:1,sy:1,rot:0,skewH:0,skewV:0,refX:0,refY:0,interp:defaultXformInterp(),flipX:false,flipY:false,lockRatio:true};
    $("ps-xform-btn").classList.add("is-on");renderToolOpts();updateSelFloat();drawOverlay();
  }
  function startTransformSelection(){
    if(!selection?.mask){toast("请先创建选区");return}
    if(xform)commitTransform();
    commitTextEdit();
    const m=cloneCanvas(maskOf(selection)),b=findContentBounds(m,true);
    if(!b){toast("选区为空");return}
    xform={
      selectionOnly:true,origMask:m,
      bx:b.x,by:b.y,bw:b.w,bh:b.h,ocx:b.x+b.w/2,ocy:b.y+b.h/2,cx:b.x+b.w/2,cy:b.y+b.h/2,sx:1,sy:1,rot:0,skewH:0,skewV:0,refX:0,refY:0,interp:defaultXformInterp(),flipX:false,flipY:false,lockRatio:true
    };
    $("ps-xform-btn").classList.add("is-on");renderToolOpts();updateSelFloat();drawOverlay();
  }
  function outsideTransform(pt){
    const t=xform;
    try{
      const p=xformMatrix(t).inverse().transformPoint(pt);
      return Math.abs(p.x-(t.bx+t.bw/2))>t.bw/2+0.01||Math.abs(p.y-(t.by+t.bh/2))>t.bh/2+0.01;
    }catch{
      const x=pt.x-t.cx,y=pt.y-t.cy,c=Math.cos(t.rot),s=Math.sin(t.rot);
      return Math.abs(x*c+y*s)>t.bw*t.sx/2||Math.abs(y*c-x*s)>t.bh*t.sy/2;
    }
  }
  function defaultXformInterp(){
    // 仿 Photoshop：变换栏默认显示「两次立方」，用户在首选项里显式改过其他插值则沿用
    return prefs.interpolation&&prefs.interpolation!=="bicubicSmooth"?prefs.interpolation:"bicubic";
  }
  function xformMatrix(t){
    const m=new DOMMatrix().translate(t.cx,t.cy).rotate(t.rot*180/Math.PI);
    const sh=Math.tan(clamp(t.skewH||0,-1.48,1.48)),sv=Math.tan(clamp(t.skewV||0,-1.48,1.48));
    if(sh)m.multiplySelf(new DOMMatrix([1,0,sh,1,0,0]));
    if(sv)m.multiplySelf(new DOMMatrix([1,sv,0,1,0,0]));
    return m.scale(t.sx*(t.flipX?-1:1),t.sy*(t.flipY?-1:1)).translate(-t.bx-t.bw/2,-t.by-t.bh/2);
  }
  // 以当前参考点为锚修改状态：先记下锚点位置，改完再把中心补回原处，保证数值变换围绕左下/右上等参考点进行
  function xfAnchorEdit(fn){
    if(!xform)return false;
    const t=xform,before=xformAnchorWorld(t),old=warpSnapshot(t);
    fn(t);
    const after=xformAnchorWorld(t);
    t.cx+=before.x-after.x;t.cy+=before.y-after.y;
    rememberAffine(t,old);
    return true;
  }
  function freeTextTransform(t){
    return t.items?.length===1&&!!t.items[0].td&&!t.selectionOnly&&!t.selTransform;
  }
  /* ---------- 自由变换：统一曲面、图像和选区采样 ---------- */
  const warpStyles=[
    ["custom","自定"], ["arc","扇形"],["lower","下弧"],["upper","上弧"],
    ["arch","拱形"],["bulge","凸起"],["shellDown","贝壳"],["shellUp","花冠"],
    ["flag","旗帜"],["wave","波浪"],["fish","鱼形"],["rise","增加"],
    ["fisheye","鱼眼"],["inflate","膨胀"],["squeeze","挤压"],["twist","扭转"],["cylinder","圆柱体"]
  ];
  const warpGrid=createPsWarpGrid(),{freshWarp,warpDelta,resizeWarpGrid}=warpGrid;
  function warpChanged(t){
    const w=t.warp;
    return !!(t.quad||w&&(w.bend||w.h||w.v||w.delta.some(a=>Math.abs(a)>1e-9)));
  }
  // 预设与网格在对象自身坐标中计算。方向切换不旋转位图，弯曲为零时各预设严格还原。
  function warpPreset(w,u,v){
    let x=2*(w.vertical?v:u)-1,y=2*(w.vertical?u:v)-1;
    const b=w.bend/100,cap=1-x*x,side=1-y*y,pi=Math.PI;
    switch(w.base||w.style){
      case "arc": {
        const a=b*1.35,r=1-y*b*.57;
        if(Math.abs(a)>1e-8){y=r*(1-Math.cos(x*a))/a+y-.48*b;x=r*Math.sin(x*a)/a}
        break;
      }
      case "lower":y+=.5*b*cap*(1+y);break;
      case "upper":y-=.5*b*cap*(1-y);break;
      case "arch":y-=.85*b*cap;break;
      case "bulge":y*=1+.7*b*cap;x*=1+.12*b*side;break;
      case "shellDown":x*=1+.36*b*y;y+=.65*b*cap*(.64+.36*y);break;
      case "shellUp":x*=1-.36*b*y;y-=.65*b*cap*(.64-.36*y);break;
      case "flag":y+=.54*b*Math.sin(pi*x);break;
      case "wave":y+=.51*b*Math.cos(pi*x);break;
      case "fish":y*=1+b*(.37*Math.cos(pi*(x+.4))-.25*x);x-=.24*b*side*cap;break;
      case "rise":y-=.68*b*Math.sin(pi*x/2);break;
      case "fisheye": {
        const k=1+.96*b*Math.max(0,1-x*x-y*y)**2;x*=k;y*=k;break;
      }
      case "inflate":x*=1+.45*b*side;y*=1+.45*b*cap;break;
      case "squeeze":x*=1+.24*b*side;y*=1-.66*b*cap;break;
      case "twist": {
        const a=2*b*Math.max(0,1-(x*x+y*y)*.5)**2,c=Math.cos(a),s=Math.sin(a);
        [x,y]=[x*c-y*s,x*s+y*c];break;
      }
      case "cylinder":x+=Math.abs(b)*(Math.sin(x*pi/2)-x)*.87;y+=.48*b*cap;break;
    }
    if(w.vertical)[x,y]=[y,x];
    // 两轴共用一个透视分母，避免同时推到极值时翻面。
    const d=Math.max(.24,1+.003*(w.h*x+w.v*y));
    return {x:(1+x/d)/2,y:(1+y/d)/2};
  }
  // 智能对象按原始源图的单位坐标保存变形。移动、改填色或重新打开工程都不烘焙网格。
  function readSmartWarp(data){
    if(!data)return null;
    const warp=warpGrid.read(data.warp);
    if(warp&&!warpStyles.some(([key])=>key===warp.style))return null;
    const q=data.quad;
    const quad=Array.isArray(q)&&q.length===4&&q.every(p=>Number.isFinite(p?.x)&&Number.isFinite(p?.y)&&Math.abs(p.x)<100&&Math.abs(p.y)<100)&&convexQuad(q)?q.map(p=>({x:p.x,y:p.y})):null;
    return warp||quad?{warp,quad,interp:typeof data.interp==="string"?data.interp:"bicubic"}:null;
  }
  function savedWarpFrame(l,matrix,src){
    const d=readSmartWarp(l.smart.warp);
    if(!d)return null;
    const w=l.smart.source.width,h=l.smart.source.height;
    return {...d,bx:0,by:0,bw:src?.width||w,bh:src?.height||h,sx:Math.hypot(matrix.a,matrix.b),sy:Math.hypot(matrix.c,matrix.d),unitMatrix:matrix.scale(w,h)};
  }
  function cachedWarpBounds(l,matrix){
    const s=l.smart,tag=s.matrix.join(",")+";"+s.source.width+";"+s.source.height;
    if(l._warpBounds?.tag===tag&&l._warpBounds.warp===s.warp)return l._warpBounds.box;
    const t=savedWarpFrame(l,matrix);if(!t)return null;
    const mesh=makeWarpMesh(t,true);
    const box={x:mesh.x,y:mesh.y,w:mesh.r-mesh.x,h:mesh.b-mesh.y};
    l._warpBounds={tag,warp:s.warp,box};return box;
  }
  function paintSavedWarp(ctx,l,source){
    const t=savedWarpFrame(l,ctx.getTransform(),source);if(!t)return false;
    const mesh=makeWarpMesh(t,!!source._isPreview),x=Math.max(0,mesh.x),y=Math.max(0,mesh.y);
    const w=Math.min(ctx.canvas.width,mesh.r)-x,h=Math.min(ctx.canvas.height,mesh.b)-y;
    if(w>0&&h>0){
      const patch=warpRaster(t,mesh,source,0,0,{x,y,w,h},!!source._isPreview);
      ctx.save();ctx.resetTransform();ctx.imageSmoothingEnabled=t.interp!=="nearest";ctx.drawImage(patch,x,y,w,h);ctx.restore();
    }
    return true;
  }
  function setupWarpFrame(t,mode){
    if(t.preparedWarp)return;
    t.preparedWarp=true;
    if(t.selTransform){
      const b=findContentBounds(t.origMask,true);
      if(b){
        const p=xformMatrix(t).transformPoint({x:b.x+b.w/2,y:b.y+b.h/2});
        Object.assign(t,{bx:b.x,by:b.y,bw:b.w,bh:b.h,cx:p.x,cy:p.y,ocx:b.x+b.w/2,ocy:b.y+b.h/2});
        t.warpSources=null;
      }
    }
    const item=t.items?.length===1?t.items[0]:null;
    if(!item?.smartSource||item.ms)return;
    const src=item.smartSource;
    t.smartFrame=matrixFromArray(item.smartMatrix).scale(src.width,src.height);
    const old=readSmartWarp(item.smartWarp);
    if(old){
      t.warp=old.warp;t.quad=old.quad;t.interp=old.interp;
      t.hasSavedWarp=true;
    }
  }
  function warpWorld(t){
    if(t.unitMatrix)return t.unitMatrix;
    const m=xformMatrix(t);
    return t.smartFrame?m.multiply(t.smartFrame):m.translate(t.bx,t.by).scale(t.bw,t.bh);
  }
  const unitQuad=()=>[{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:0,y:1}];
  function convexQuad(q){
    return q.every((a,i)=>{
      const b=q[(i+1)%4],c=q[(i+2)%4];return (b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x)>.003;
    });
  }
  function warpMapping(t,frame=false){
    const m=warpWorld(t),w=frame?null:t.warp,custom=w?.delta.some(v=>v!==0);
    // 单位矩形到四角的投影变换，直线在透视变换后仍为直线。
    const [a,b,c,d]=t.quad||unitQuad();
    const dx=b.x-c.x,dy=b.y-c.y,ex=d.x-c.x,ey=d.y-c.y;
    const rx=a.x-b.x+c.x-d.x,ry=a.y-b.y+c.y-d.y,det=dx*ey-ex*dy;
    const g=(rx*ey-ex*ry)/det,h=(dx*ry-rx*dy)/det;
    return (u,v)=>{
      let x=u,y=v;
      if(w){const p=warpPreset(w,u,v);x=p.x;y=p.y}
      if(t.quad){
        const f=Math.max(1e-7,1+g*x+h*y);
        const s=x*(1+g)/f,r=y*(1+h)/f;
        x=a.x+(b.x-a.x)*s+(d.x-a.x)*r;y=a.y+(b.y-a.y)*s+(d.y-a.y)*r;
      }
      if(custom){const p=warpDelta(w,u,v);x+=p.x;y+=p.y}
      return {x:m.a*x+m.c*y+m.e,y:m.b*x+m.d*y+m.f,u,v};
    };
  }
  function makeWarpMesh(t,fast){
    const map=warpMapping(t),n=Math.max(2,t.warp?.n||3,t.warp?.m||3);
    const size=Math.max(t.bw*t.sx,t.bh*t.sy);
    const div=Math.min(fast?96:240,n*clamp(Math.ceil(Math.sqrt(size)*(fast?1.4:3.3)/n),6,fast?20:56));
    const points=[];let x=Infinity,y=Infinity,r=-Infinity,b=-Infinity;
    for(let j=0;j<=div;j++)for(let i=0;i<=div;i++){
      const p=map(i/div,j/div);points.push(p);
      x=Math.min(x,p.x);y=Math.min(y,p.y);r=Math.max(r,p.x);b=Math.max(b,p.y);
    }
    return {points,div,x:Math.floor(x),y:Math.floor(y),r:Math.ceil(r),b:Math.ceil(b)};
  }
  function warpCubic(s,a){
    const ss=s*s,sss=ss*s;
    return [a*(sss-2*ss+s),1-(a+3)*ss+(a+2)*sss,-a*s+(2*a+3)*ss-(a+2)*sss,a*(ss-sss)];
  }
  // 在目标像素中心反查源坐标，三角形之间不做 Canvas clip，透明边缘用预乘 alpha 插值。
  function warpRaster(t,mesh,src,sx,sy,rect,fast){
    const {points,div}=mesh,{x,y,w,h}=rect,near=t.interp==="nearest";
    const factor=fast?Math.min(1,Math.sqrt(650000/(w*h))):1;
    const rw=Math.ceil(w*factor),rh=Math.ceil(h*factor),fx=rw/w,fy=rh/h;
    const out=makeCanvas(rw,rh),ctx=out.getContext("2d"),img=ctx.createImageData(rw,rh),dst=img.data;
    const ox=Math.floor(t.bx),oy=Math.floor(t.by),sourceW=Math.ceil(t.bx+t.bw)-ox,sourceH=Math.ceil(t.by+t.bh)-oy;
    t.warpSources??=new WeakMap();
    let cache=t.warpSources.get(src);
    if(!cache||cache.x!==ox-sx||cache.y!==oy-sy||cache.w!==sourceW||cache.h!==sourceH){
      const pixels=src.getContext("2d").getImageData(ox-sx,oy-sy,sourceW,sourceH).data;
      cache={x:ox-sx,y:oy-sy,w:sourceW,h:sourceH,levels:[{data:pixels,w:sourceW,h:sourceH}]};
      t.warpSources.set(src,cache);
    }
    let {data,w:sw,h:sh}=cache.levels[0],scaleX=1,scaleY=1;
    // 由曲面横纵线的实际投影长度判断缩小倍数，旋转 90° 或单轴缩放也能正确选级。
    // 每级按需缩小一半，RGB 按 alpha 加权。只缓存一条缩小链，避免拖动时无限积累。
    if(!near){
      let spanX=0,spanY=0;
      const length=(a,b)=>Math.hypot((b.x-a.x)*fx,(b.y-a.y)*fy);
      for(let j=0;j<=div;j++){
        let u=0,v=0;
        for(let i=0;i<div;i++){
          const a=j*(div+1)+i,b=i*(div+1)+j;
          u+=length(points[a],points[a+1]);v+=length(points[b],points[b+div+1]);
        }
        spanX=Math.max(spanX,u);spanY=Math.max(spanY,v);
      }
      for(let level=1;;level++){
        const dx=sw>1&&t.bw*scaleX>=Math.max(1,spanX)*1.999999?2:1;
        const dy=sh>1&&t.bh*scaleY>=Math.max(1,spanY)*1.999999?2:1;
        if(dx===1&&dy===1)break;
        const cols=Math.ceil(sw/dx),rows=Math.ceil(sh/dy);
        let next=cache.levels[level];
        if(!next||next.w!==cols||next.h!==rows){
          const small=new Uint8ClampedArray(cols*rows*4);
          for(let j=0,k=0;j<rows;j++){
            const row=j*dy*sw,below=Math.min(j*dy+dy-1,sh-1)*sw;
            for(let i=0;i<cols;i++,k+=4){
              const left=i*dx,right=Math.min(left+dx-1,sw-1);
              const a=4*(row+left),b=4*(row+right),c=4*(below+left),d=4*(below+right);
              const wa=data[a+3],wb=data[b+3],wc=data[c+3],wd=data[d+3],sum=wa+wb+wc+wd;
              if(!sum)continue;
              small[k+3]=sum*.25;
              for(let ch=0;ch<3;ch++)small[k+ch]=(data[a+ch]*wa+data[b+ch]*wb+data[c+ch]*wc+data[d+ch]*wd)/sum;
            }
          }
          next={w:cols,h:rows,data:small};cache.levels.length=level;cache.levels.push(next);
        }
        sw=cols;sh=rows;data=next.data;scaleX/=dx;scaleY/=dy;
      }
    }
    const cubic=!fast&&t.interp?.startsWith("bicubic");
    const alpha=t.interp==="bicubicSharper"?-.8:t.interp==="bicubicSmooth"?-.25:-.5;
    const table=cubic?Array.from({length:257},(_,i)=>warpCubic(i/256,alpha)):null;
    const ux=(t.bx-ox)*scaleX-.5,vy=(t.by-oy)*scaleY-.5,uw=t.bw*scaleX,vh=t.bh*scaleY;
    function sample(px,py,k){
      const u=clamp(ux+px*uw,0,sw-1),v=clamp(vy+py*vh,0,sh-1);
      if(near){
        const i=(Math.round(v)*sw+Math.round(u))*4;
        dst[k]=data[i];dst[k+1]=data[i+1];dst[k+2]=data[i+2];dst[k+3]=data[i+3];return;
      }
      const ix=u|0,iy=v|0,dx=u-ix,dy=v-iy;
      let red=0,green=0,blue=0,sum=0;
      if(cubic){
        const wx=table[Math.round(dx*256)],wy=table[Math.round(dy*256)];
        for(let j=0;j<4;j++){
          const line=clamp(iy+j-1,0,sh-1)*sw;
          for(let i=0;i<4;i++){
            const pos=(line+clamp(ix+i-1,0,sw-1))*4,a=wx[i]*wy[j]*data[pos+3];
            sum+=a;red+=data[pos]*a;green+=data[pos+1]*a;blue+=data[pos+2]*a;
          }
        }
      }else{
        const i=(iy*sw+ix)*4,j=i+(ix+1<sw?4:0),p=i+(iy+1<sh?sw*4:0),q=p+j-i;
        const a=data[i+3]*(1-dx)*(1-dy),b=data[j+3]*dx*(1-dy),c=data[p+3]*(1-dx)*dy,d=data[q+3]*dx*dy;
        sum=a+b+c+d;
        red=data[i]*a+data[j]*b+data[p]*c+data[q]*d;
        green=data[i+1]*a+data[j+1]*b+data[p+1]*c+data[q+1]*d;
        blue=data[i+2]*a+data[j+2]*b+data[p+2]*c+data[q+2]*d;
      }
      if(sum>.5){dst[k]=red/sum;dst[k+1]=green/sum;dst[k+2]=blue/sum;dst[k+3]=sum}
      else dst[k]=dst[k+1]=dst[k+2]=dst[k+3]=0;
    }
    // 只沿网格外轮廓统计 4×4 子像素覆盖率。相邻三角形用位或合并命中，避免内部接缝。
    // 标记表每像素占一位，实际覆盖率只为边界像素保存。与像素边界对齐的整条边不必处理。
    let edgeBits=null;
    const coverage=new Map();
    function mark(i,j){
      if(i<0||j<0||i>=rw||j>=rh)return;
      const k=j*rw+i;
      edgeBits??=new Uint8Array(Math.ceil(rw*rh/8));edgeBits[k>>3]|=1<<(k&7);
    }
    function markLine(a,b){
      const ax=(a.x-x)*fx,ay=(a.y-y)*fy,bx=(b.x-x)*fx,by=(b.y-y)*fy,dx=bx-ax,dy=by-ay;
      if(Math.abs(dx)<1e-7&&Math.abs(ax-Math.round(ax))<1e-7)return;
      if(Math.abs(dy)<1e-7&&Math.abs(ay-Math.round(ay))<1e-7)return;
      if(Math.abs(dx)>Math.abs(dy)){
        const end=Math.min(rw-1,Math.floor(Math.max(ax,bx)));
        for(let i=Math.max(0,Math.floor(Math.min(ax,bx)));i<=end;i++){
          const j=Math.floor(ay+(i+.5-ax)*dy/dx);
          mark(i,j-1);mark(i,j);mark(i,j+1);
        }
      }else if(dy){
        const end=Math.min(rh-1,Math.floor(Math.max(ay,by)));
        for(let j=Math.max(0,Math.floor(Math.min(ay,by)));j<=end;j++){
          const i=Math.floor(ax+(j+.5-ay)*dx/dy);
          mark(i-1,j);mark(i,j);mark(i+1,j);
        }
      }
    }
    if(!near&&!fast)for(let i=0;i<div;i++){
      const a=div*(div+1)+i,b=i*(div+1),c=b+div;
      markLine(points[i],points[i+1]);markLine(points[a],points[a+1]);
      markLine(points[b],points[b+div+1]);markLine(points[c],points[c+div+1]);
    }
    const pad=edgeBits?0.375:0;
    function triangle(a,b,c){
      const ax=(a.x-x)*fx,ay=(a.y-y)*fy,bx=(b.x-x)*fx,by=(b.y-y)*fy,cx=(c.x-x)*fx,cy=(c.y-y)*fy;
      const det=(bx-ax)*(cy-ay)-(cx-ax)*(by-ay);if(Math.abs(det)<1e-10)return;
      const x0=Math.max(0,Math.ceil(Math.min(ax,bx,cx)-.500001-pad)),x1=Math.min(rw-1,Math.floor(Math.max(ax,bx,cx)-.499999+pad));
      const y0=Math.max(0,Math.ceil(Math.min(ay,by,cy)-.500001-pad)),y1=Math.min(rh-1,Math.floor(Math.max(ay,by,cy)-.499999+pad));
      const ds=(cy-ay)/det,dt=(ay-by)/det,es=(ax-cx)/det,et=(bx-ax)/det;
      const du=b.u-a.u,dv=b.v-a.v,eu=c.u-a.u,ev=c.v-a.v;
      for(let j=y0;j<=y1;j++){
        let s=(x0+.5-ax)*ds+(j+.5-ay)*es,r=(x0+.5-ax)*dt+(j+.5-ay)*et;
        for(let i=x0;i<=x1;i++,s+=ds,r+=dt){
          const k=j*rw+i,inside=s>=-1e-7&&r>=-1e-7&&s+r<=1.0000001;
          if(edgeBits&&(edgeBits[k>>3]&(1<<(k&7)))){
            let bits=coverage.get(k)||0;
            for(let sy=-3,bit=1;sy<=3;sy+=2)for(let sx=-3;sx<=3;sx+=2,bit<<=1){
              const p=s+(sx*ds+sy*es)/8,q=r+(sx*dt+sy*et)/8;
              if(p< -1e-7||q< -1e-7||p+q>1.0000001)continue;
              if(!inside&&!bits)sample(a.u+p*du+q*eu,a.v+p*dv+q*ev,k*4);
              bits|=bit;
            }
            if(bits||inside)coverage.set(k,bits);
          }
          if(inside)sample(a.u+s*du+r*eu,a.v+s*dv+r*ev,k*4);
        }
      }
    }
    for(let j=0;j<div;j++)for(let i=0;i<div;i++){
      const k=j*(div+1)+i,a=points[k],b=points[k+1],c=points[k+div+2],d=points[k+div+1];
      triangle(a,b,c);triangle(a,c,d);
    }
    for(const [k,bits] of coverage){
      let count=0;for(let m=bits;m;m&=m-1)count++;
      dst[k*4+3]*=count/16;
    }
    ctx.putImageData(img,0,0);return out;
  }
  function restoreTransformSource(t){
    if(t.selectionOnly||t.selTransform){
      if(t.selTransform){
        const ctx=t.editingMask?t.layer.maskCtx:t.layer.ctx;
        ctx.clearRect(0,0,W,H);ctx.drawImage(t.origCanvas,0,0);
      }
      selection=t.originalSelection||maskSelection(cloneCanvas(t.origMask));return;
    }
    for(const item of t.items){
      const {l,canvas,mask,b,td,sd,solidBox,smartMatrix}=item;
      Object.assign(l,{canvas,ctx:canvas.getContext('2d'),mask,maskCtx:mask?.getContext('2d'),textData:td,shapeData:sd,
        _shapeClipped:item.shapeClipped,_shapeDrawnBounds:item.shapeDrawnBounds,_solid:!!solidBox,_solidBox:solidBox,backing:b});
      if(l.smart&&smartMatrix){l.smart.matrix=[...smartMatrix];l.smart.warp=item.smartWarp;delete l._warpPreviewBox}
    }
  }
  function paintWarp(t,commit,fast){
    const mesh=makeWarpMesh(t,fast);
    // 预览只绘制可见部分。提交时把画布外的真实像素也交回 backing，后续平移可以找回。
    const full=commit&&!!t.items;
    const x=full?mesh.x:Math.max(0,mesh.x),y=full?mesh.y:Math.max(0,mesh.y);
    const w=(full?mesh.r:Math.min(W,mesh.r))-x,h=(full?mesh.b:Math.min(H,mesh.b))-y;
    const left=Math.min(x,0),top=Math.min(y,0),width=Math.max(x+w,W)-left,height=Math.max(y+h,H)-top;
    const overflow=full&&(width>W||height>H);
    if(overflow&&(width*height>64000000||width>16384||height>16384)){
      toast("变形范围过大，请缩小后重试");return false;
    }
    function raster(src,sx=0,sy=0,base=null,sampling=t){
      const dst=makeCanvas(overflow?width:W,overflow?height:H),ctx=dst.getContext('2d');
      if(base)ctx.drawImage(base,0,0);
      if(w>0&&h>0){
        const patch=warpRaster(sampling,mesh,src,sx,sy,{x,y,w,h},fast);
        ctx.imageSmoothingEnabled=t.interp!=="nearest";ctx.drawImage(patch,x-left,y-top,w,h);
      }
      return dst;
    }
    if(t.selectionOnly||t.selTransform){
      if(t.selTransform){
        const target=t.editingMask?t.layer.maskCtx:t.layer.ctx;
        const result=raster(t.floatCanvas,0,0,t.baseCanvas);
        target.clearRect(0,0,W,H);target.drawImage(result,0,0);
        if(commit&&!t.editingMask){dropLayerSolid(t.layer);alphaBoundsCache.delete(t.layer.canvas)}
      }
      selection=maskSelection(raster(t.origMask));
    }else{
      const visible=c=>{if(!overflow||!c)return c;const cv=makeCanvas(W,H);cv.getContext('2d').drawImage(c,left,top);return cv};
      for(const item of t.items){
        const {l,b,src,ms}=item;
        let image;
        if(t.smartFrame){
          const source=item.filteredSource||(item.filteredSource=smartRenderedSource(l));
          const sampling={bx:0,by:0,bw:source.width,bh:source.height,interp:t.interp,warpSources:t.warpSources??=new WeakMap()};
          image=raster(source,0,0,null,sampling);
          if(commit){
            l.smart.warp={warp:warpGrid.copy(t.warp),quad:t.quad?.map(p=>({...p}))||null,interp:t.interp};
            l.smart.matrix=matrixToArray(xformMatrix(t).multiply(matrixFromArray(item.smartMatrix)));
            delete l._warpPreviewBox;
          }else l._warpPreviewBox={x:mesh.x,y:mesh.y,w:mesh.r-mesh.x,h:mesh.b-mesh.y};
        }else image=raster(src,b?.x||0,b?.y||0);
        const mask=ms?raster(ms,b?.x||0,b?.y||0):null;
        l.canvas=visible(image);l.ctx=l.canvas.getContext('2d');l.mask=visible(mask);l.maskCtx=l.mask?.getContext('2d');
        l.backing=overflow?{canvas:image,mask,x:left,y:top}:null;dropLayerSolid(l);
        if(commit&&t.allowRaster){
          l.textData=null;l.textPreviewRaster=false;l.shapeData=null;l._shapeClipped=false;l._shapeDrawnBounds=null;l.smart=null;
        }
      }
    }
    render();return true;
  }
  function queueWarp(t){
    if(t.warpFrame)return;
    t.warpFrame=requestAnimationFrame(()=>{
      t.warpFrame=0;if(xform===t)paintTransform(false,true);
    });
  }
  function paintTransform(commit=false,fast=false){
    const t=xform,m=xformMatrix(t);
    if(t.warpFrame){cancelAnimationFrame(t.warpFrame);t.warpFrame=0}
    if(warpChanged(t))return paintWarp(t,commit,fast);
    if(t.hasSavedWarp){const item=t.items[0];item.l.smart.warp=null;delete item.l._warpPreviewBox}
    if(m.isIdentity&&!t.hasSavedWarp){restoreTransformSource(t);render();return}
    if(t.selectionOnly){
      const nm=makeCanvas(W,H),nc=nm.getContext("2d");
      applyInterp(nc,t.interp);nc.transform(m.a,m.b,m.c,m.d,m.e,m.f);nc.drawImage(t.origMask,0,0);
      selection=maskSelection(nm);drawOverlay();return;
    }
    if(t.selTransform){
      const targetCtx=t.editingMask?t.layer.maskCtx:t.layer.ctx;
      targetCtx.clearRect(0,0,W,H);targetCtx.drawImage(t.baseCanvas,0,0);
      targetCtx.save();targetCtx.transform(m.a,m.b,m.c,m.d,m.e,m.f);
      applyInterp(targetCtx,t.interp);
      targetCtx.drawImage(t.floatCanvas,0,0);targetCtx.restore();
      const nm=makeCanvas(W,H),nc=nm.getContext("2d");
      applyInterp(nc,t.interp);nc.transform(m.a,m.b,m.c,m.d,m.e,m.f);nc.drawImage(t.origMask,0,0);
      selection=maskSelection(nm);render();return;
    }
    for(const item of t.items)mapLayer(item,m,!!commit,t.interp);
    render();
  }
  function finishTransform(){
    if(xform.warpFrame)cancelAnimationFrame(xform.warpFrame);
    if(action?.type.startsWith('xform-'))action=null;
    closeWarpPopup();xform=null;smartLines=[];$("ps-xform-btn").classList.remove("is-on");
    renderToolOpts();render();renderLayerList();updateSelFloat();
  }
  function commitTransform(){
    if(!xform)return;
    const t=xform,warped=warpChanged(t);
    if(xformMatrix(t).isIdentity){
      // 重新打开智能对象查看网格，未动任何参数就确认时保留原图与撤销链。
      if(!warped&&!t.hasSavedWarp){cancelTransform();return}
      if(t.hasSavedWarp){
        const old=readSmartWarp(t.items[0].smartWarp);
        const geometry=(w,q)=>JSON.stringify([warpGrid.copy(w)||null,q||null]);
        if(old&&t.interp===old.interp&&geometry(t.warp,t.quad)===geometry(old.warp,old.quad)){cancelTransform();return}
      }
    }
    const label=t.selectionOnly?"变换选区":t.selTransform?"自由变换选区内容":warped?"变形":"自由变换";
    if(paintTransform(true)===false)return;
    if(t.drawingBackground){
      const l=t.drawingBackground;
      l.background=false;l.lockPos=false;l.alphaLock=false;
    }
    finishTransform();pushHistory(label,null,!!t.selectionOnly);
  }
  function cancelTransform(){
    if(!xform)return;
    restoreTransformSource(xform);finishTransform();
  }
  function flipTransform(axis){
    if(!xform)return;
    saveWarpStep(xform);
    if(axis==="h")xform.flipX=!xform.flipX;else xform.flipY=!xform.flipY;
    paintTransform();drawOverlay();
  }
  function rotateTransform(deg){
    if(!xform)return;
    xfAnchorEdit(t=>{t.rot+=deg*Math.PI/180});
    paintTransform();drawOverlay();renderToolOpts();
  }
  function resetTransform(){
    if(!xform)return;
    const t=xform;
    saveWarpStep(t);
    t.sx=1;t.sy=1;t.rot=0;t.skewH=0;t.skewV=0;t.flipX=false;t.flipY=false;t.refX=0;t.refY=0;
    t.cx=t.ocx??t.cx;t.cy=t.ocy??t.cy;
    t.quad=null;if(t.warp)t.warp=freshWarp();t.activeLine=null;t.anchorSelection=[];t.split=null;
    paintTransform();drawOverlay();renderToolOpts();
  }
  function linkRatioBtn(id,on,title){
    return `<button type="button" class="ps-link-btn${on?" is-on":""}" id="${id}" aria-pressed="${on}" title="${title}"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 7H8a5 5 0 0 0 0 10h2"/><path d="M14 7h2a5 5 0 0 1 0 10h-2"/><path d="M8.5 12h7"/></svg></button>`;
  }
  function setXformWidth(v){
    if(!xform||!isFinite(v)||v<=0)return;
    const pct=clamp(v,1,2000)/100,locked=xform.lockRatio!==false;
    xfAnchorEdit(t=>{t.sx=pct;if(locked)t.sy=pct});
    paintTransform();drawOverlay();renderToolOpts();
  }
  function setXformHeight(v){
    if(!xform||!isFinite(v)||v<=0)return;
    const pct=clamp(v,1,2000)/100,locked=xform.lockRatio!==false;
    xfAnchorEdit(t=>{t.sy=pct;if(locked)t.sx=pct});
    paintTransform();drawOverlay();renderToolOpts();
  }
  function setXformAngle(deg){
    if(!xform||!isFinite(deg))return;
    xfAnchorEdit(t=>{t.rot=deg*Math.PI/180});
    paintTransform();drawOverlay();renderToolOpts();
  }
  function setXformSkew(axis,deg){
    if(!xform||!isFinite(deg))return;
    const rad=clamp(deg,-85,85)*Math.PI/180;
    xfAnchorEdit(t=>{if(axis==="h")t.skewH=rad;else t.skewV=rad});
    paintTransform();drawOverlay();renderToolOpts();
  }
  function setXformPosition(axis,v){
    if(!xform||!isFinite(v))return;
    const t=xform,cur=xformAnchorWorld(t),old=warpSnapshot(t);
    if(axis==="x")t.cx+=v-cur.x;else t.cy+=v-cur.y;
    rememberAffine(t,old);
    paintTransform();drawOverlay();renderToolOpts();
  }
  /* ---------- 变形栏和画布控制点（与文字工具的变形相互独立） ---------- */
  let warpPopup=null;
  function closeWarpPopup(){
    if(!warpPopup)return;
    warpPopup.anchor.setAttribute('aria-expanded','false');warpPopup.remove();warpPopup=null;
  }
  document.addEventListener('pointerdown',e=>{
    if(warpPopup&&!warpPopup.contains(e.target)&&!warpPopup.anchor.contains(e.target))closeWarpPopup();
  },true);
  optsBar.addEventListener('scroll',closeWarpPopup,{passive:true});
  window.addEventListener('resize',closeWarpPopup);
  function changeWarpMode(mode){
    const existing=!!xform;
    if(!existing)startTransform();
    const t=xform;if(!t)return;
    if(mode&&!t.allowRaster){
      const list=t.items?.map(i=>i.l)||(t.selTransform&&!t.editingMask?[t.layer]:[]);
      if(list.some(l=>l.adjustment)){
        toast("调整图层不能直接变形");if(!existing)cancelTransform();return;
      }
      const singleSmart=t.items?.length===1&&t.items[0].smartSource&&!t.items[0].ms;
      if(!singleSmart&&list.some(l=>l.textData||l.shapeData||l.smart)){
        if(!confirm("所选内容包含文字、形状或智能对象。应用变形后这些图层将转为像素，取消将保留原件。继续吗？")){
          if(!existing)cancelTransform();return;
        }
        t.allowRaster=true;
      }
    }
    if(mode)setupWarpFrame(t,mode);
    if(mode==="warp"&&!t.warp)t.warp=freshWarp();
    t.split=null;t.anchorSelection=[];t.activeLine=null;
    t.deform=mode;smartLines=[];paintTransform();renderToolOpts();optsBar.scrollLeft=0;drawOverlay();
  }
  function warpIcon(style){
    const w={style,bend:style==='custom'?0:72,h:0,v:0};
    const paths=[];let xMin=0,yMin=0,xMax=1,yMax=1;
    for(let dir=0;dir<2;dir++)for(let i=0;i<=2;i++){
      const row=[];
      for(let k=0;k<=20;k++){
        const p=dir?warpPreset(w,i/2,k/20):warpPreset(w,k/20,i/2);
        xMin=Math.min(xMin,p.x);xMax=Math.max(xMax,p.x);yMin=Math.min(yMin,p.y);yMax=Math.max(yMax,p.y);row.push(p);
      }
      paths.push(row);
    }
    const line=row=>'M'+row.map(p=>[(2+20*(p.x-xMin)/(xMax-xMin)).toFixed(1),(2+20*(p.y-yMin)/(yMax-yMin)).toFixed(1)].join(',')).join('L');
    return `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5"><path d="${[0,2,3,5].map(i=>line(paths[i])).join('')}"/><path opacity=".68" d="${line(paths[1])+line(paths[4])}"/></svg>`;
  }
  function openWarpPopup(anchor,settings){
    const same=warpPopup?.anchor===anchor;closeWarpPopup();if(same||!xform)return;
    const t=xform,w=t.warp,pop=document.createElement('div');warpPopup=pop;pop.anchor=anchor;
    pop.className='ps-warp-pop';anchor.setAttribute('aria-expanded','true');
    if(settings){
      pop.classList.add("ps-warp-guide-options");
      pop.innerHTML='<label>参考线<select id="ps-grid-mode"><option value="always">始终显示</option><option value="auto">自动显示</option><option value="never">从不显示</option></select></label>'+
        '<label><span>网格颜色</span><input type="color" value="'+(t.gridColor||"#408bff")+'"></label>'+
        '<label><span>不透明度</span><input id="ps-grid-opacity" type="range" min="0" max="100" value="'+(t.gridOpacity??85)+'"><output>'+(t.gridOpacity??85)+'%</output></label>'+
        '<label><span>密度</span><input id="ps-grid-density" type="number" min="0" max="5" step="1" value="'+(t.guideDensity??2)+'"></label>'+
        '<label><input id="ps-grid-extras" type="checkbox" '+(t.extrasHidden?'':'checked')+'><span>显示网格和控制点</span></label>';
      const mode=pop.querySelector("select");mode.value=t.guideMode||"always";
      mode.onchange=()=>{t.guideMode=mode.value;drawOverlay()};
      pop.querySelector('[type=color]').oninput=e=>{t.gridColor=e.target.value;drawOverlay()};
      pop.querySelector('[type=range]').oninput=e=>{t.gridOpacity=+e.target.value;pop.querySelector("output").value=t.gridOpacity+"%";drawOverlay()};
      pop.querySelector('[type=number]').oninput=e=>{if(e.target.value!==""){t.guideDensity=clamp(Math.round(+e.target.value),0,5);drawOverlay()}};
      pop.querySelector('[type=number]').onchange=e=>{e.target.value=t.guideDensity??2};
      pop.querySelector('[type=checkbox]').onchange=e=>{t.extrasHidden=!e.target.checked;drawOverlay()};
    }else{
      pop.setAttribute('role','menu');
      pop.innerHTML=warpStyles.map(([id,name],i)=>`${[1,4,8,12,16].includes(i)?'<hr>':''}<button type="button" role="menuitemradio" aria-checked="${w.style===id}" data-warp-style="${id}">${warpIcon(id)}<span>${name}</span></button>`).join('');
      pop.onclick=e=>{
        const id=e.target.closest('[data-warp-style]')?.dataset.warpStyle;if(!id||t!==xform)return;
        closeWarpPopup();
        if(id!==w.style){
          saveWarpStep(t);clearWarpSelection(t);
          if(id==='custom'){w.base=w.style;w.style=id}
          else{
            t.warp={...freshWarp(w.n,w.m),style:id,vertical:w.vertical,bend:w.style==='custom'&&!w.base?50:w.bend,h:w.h,v:w.v};
          }
        }
        renderToolOpts();paintTransform();$('ps-warp-style').focus({preventScroll:true});
      };
      pop.onkeydown=e=>{
        const list=[...pop.querySelectorAll('button')],i=list.indexOf(document.activeElement);
        if(e.key==='ArrowDown'||e.key==='ArrowUp'){
          e.preventDefault();list[(i+(e.key==='ArrowUp'?-1:1)+list.length)%list.length].focus();
        }else if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();list[i]?.click()}
      };
    }
    app.append(pop);
    const a=anchor.getBoundingClientRect();
    pop.style.maxHeight=Math.max(80,innerHeight-a.bottom-10)+'px';
    pop.style.left=clamp(a.left,5,Math.max(5,innerWidth-pop.offsetWidth-6))+'px';pop.style.top=a.bottom+2+'px';
    const sel=pop.querySelector('[aria-checked=true]');if(sel){sel.focus({preventScroll:true});sel.scrollIntoView({block:'nearest'})}
  }
  function warpToolIcon(){
    const title=xform.deform?"切换到自由变换":"切换到变形";
    return `<button type="button" id="ps-xf-warp" class="ps-btn icon-only ps-xf-act" aria-pressed="${!!xform.deform}" aria-label="${title}" title="${title}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linejoin="round" aria-hidden="true"><path d="M3 6Q12 -1 21 6L17 14Q12 10 7 14ZM5 10Q12 5 19 10M12 2.5V12M2 21Q12 13 22 21"/><path d="M1 20h2v2H1zM21 20h2v2h-2z"/></svg></button>`;
  }
  function warpSplitIcons(t){
    return '<span class="ps-warp-splits">'+[["cross","交叉分割变形"],["vertical","垂直分割变形"],["horizontal","水平分割变形"]].map(([id,label])=>
      '<button type="button" class="ps-btn icon-only ps-xf-act" data-warp-split="'+id+'" aria-pressed="'+(t.split===id)+'" title="'+label+'" aria-label="'+label+'"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="4" y="4" width="16" height="16" rx="1"/><path d="'+(id==="vertical"?"":'M1 12h22')+(id==="horizontal"?"":'M12 1v22')+'"/></svg></button>').join("")+'</span>';
  }
  function warpSizeOptions(w){
    const regular=(w.n===w.m&&[1,3,4,5].includes(w.n)&&[w.xs,w.ys].every(q=>q.every((k,i)=>Math.abs(k-i/w.n)<1e-6)));
    return [1,3,4,5].map(n=>'<option value="'+n+'" '+(regular&&w.n===n?"selected":"")+'>'+(n===1?"默认":n+' × '+n)+'</option>').join("")+
      (regular?'':'<option value="current" selected disabled>'+w.n+' × '+w.m+'</option>')+'<option value="custom">自定义…</option>';
  }
  function changeWarpGrid(t,cols,rows=cols){
    saveWarpStep(t);clearWarpSelection(t);resizeWarpGrid(t.warp,cols,rows);renderToolOpts();paintTransform();
  }
  function customGridDialog(t){
    const dlg=document.createElement("dialog");dlg.className="ps-modal ps-grid-dialog";dlg.id="ps-grid-dialog";
    dlg.innerHTML='<form method="dialog"><h3>自定义网格大小</h3><div class="ps-grid-inputs">'+
      [["cols","列数",t.warp.n],["rows","行数",t.warp.m]].map(([key,label,val])=>'<label>'+label+'<input type="number" id="ps-grid-'+key+'" value="'+val+'" min="1" max="'+warpGrid.limit+'" step="1" required></label>').join("")+
      '</div><div class="ps-grid-buttons"><button type="button" class="ps-btn">取消</button><button class="ps-btn primary" type="submit">确定</button></div></form>';
    dlg.querySelector('[type=button]').onclick=()=>dlg.close();
    dlg.querySelector('form').onsubmit=e=>{
      e.preventDefault();
      if(t===xform)changeWarpGrid(t,$("ps-grid-cols").valueAsNumber,$("ps-grid-rows").valueAsNumber);
      dlg.close();
    };
    dlg.onclose=()=>dlg.remove();
    app.appendChild(dlg);dlg.showModal();$('ps-grid-cols').select();
  }
  function warpControls(t){
    if(t.deform!=='warp')return `<span class="ps-opt-tag">${t.deform==='distort'?'扭曲':'透视'}</span>`;
    const w=t.warp,custom=w.style==='custom',name=warpStyles.find(([k])=>k===w.style)[1];
    const field=(k,label,title)=>`<span class="ps-opt ps-xf-field"><label for="ps-warp-${k}">${label}</label><input id="ps-warp-${k}" data-warp-field="${k}" type="number" min="-100" max="100" step="0.1" value="${w[k].toFixed(1)}" title="${title}" ${custom?'disabled':''}><small class="ps-xf-unit">%</small></span>`;
    return `<label class="ps-opt">网格<select id="ps-warp-grid" ${custom?'':'disabled'}>${warpSizeOptions(w)}</select></label>
      ${custom?warpSplitIcons(t):""}
      <span class="ps-opt">变形<button id="ps-warp-style" type="button" aria-haspopup="menu" aria-expanded="false">${warpIcon(w.style)}<span>${name}</span><i></i></button></span>
      <button type="button" class="ps-btn icon-only ps-xf-act" id="ps-warp-settings" title="网格选项" aria-label="网格选项" aria-expanded="false"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path stroke-width="3" d="M12 1v4m0 14v4M1 12h4m14 0h4M4 4l3 3m10 10 3 3M4 20l3-3M17 7l3-3"/></svg></button>
      <button type="button" class="ps-btn icon-only ps-xf-act" id="ps-warp-axis" title="切换变形方向" aria-label="切换变形方向" aria-pressed="${w.vertical}" ${custom?'disabled':''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 2v14m-3-3 3 3 3-3M7 20h15m-3-3 3 3-3 3M8 5Q15 0 22 5L19 13Q15 10 11 13ZM15 3v9M10 9Q15 5 20 9"/></svg></button>
      ${field('bend','弯曲','弯曲')}${field('h','H:','水平扭曲')}${field('v','V:','垂直扭曲')}`;
  }
  function bindWarpTools(t){
    $('ps-xf-warp').onclick=()=>changeWarpMode(t.deform?'':'warp');
    if(!t.deform)return;
    $('ps-warp-reset').onclick=()=>{
      saveWarpStep(t);clearWarpSelection(t);
      if(t.deform==='warp')t.warp=freshWarp();else t.quad=null;
      renderToolOpts();paintTransform();
    };
    if(t.deform!=='warp')return;
    const w=t.warp;
    $('ps-warp-style').onclick=e=>openWarpPopup(e.currentTarget,false);
    $('ps-warp-settings').onclick=e=>openWarpPopup(e.currentTarget,true);
    $('ps-warp-grid').onchange=e=>{
      if(e.target.value==="custom"){e.target.innerHTML=warpSizeOptions(w);customGridDialog(t);return}
      changeWarpGrid(t,+e.target.value);
    };
    const splits=[...optsBar.querySelectorAll("[data-warp-split]")];
    for(const b of splits)b.onclick=()=>{
      const id=b.dataset.warpSplit;t.split=t.split===id?null:id;t.splitPoint=null;
      for(const btn of splits)btn.setAttribute("aria-pressed",btn.dataset.warpSplit===t.split);
      canvasArea.style.cursor=t.split?"crosshair":"move";drawOverlay();
    };
    $('ps-warp-axis').onclick=e=>{saveWarpStep(t);w.vertical=!w.vertical;e.currentTarget.setAttribute('aria-pressed',w.vertical);paintTransform()};
    for(const el of optsBar.querySelectorAll('[data-warp-field]')){
      const key=el.dataset.warpField;
      let hasEdit=false;
      el.oninput=()=>{if(Number.isFinite(el.valueAsNumber)){if(!hasEdit)saveWarpStep(t);hasEdit=true;w[key]=clamp(el.valueAsNumber,-100,100);queueWarp(t)}};
      el.onchange=()=>{hasEdit=false;el.value=w[key].toFixed(1);paintTransform()};
    }
  }
  function warpHandles(t){
    const w=t.warp,project=t.deform!=='warp',map=warpMapping(t,project);
    if(project)return unitQuad().map(({x,y},i)=>({...map(x,y),i}));
    const hs=[],n=w.n;
    for(let j=0;j<=w.m;j++)for(let i=0;i<=n;i++)hs.push({...map(w.xs[i],w.ys[j]),i:j*(n+1)+i});
    if(w.style!=='custom'){
      // 蓝色手柄位于预设响应最明显处，沿变形方向拖拽可直接调节弯曲。
      const test=bend=>warpMapping({...t,warp:{...w,bend}}),lo=test(-75),hi=test(75);
      let best=-1,handle;
      for(let [u,v] of [[.5,0],[.5,1],[.25,0],[.75,1],[.75,.5],[0,.5],[.2,.5],[.5,.25]]){
        const a=lo(u,v),b=hi(u,v),dx=b.x-a.x,dy=b.y-a.y,r=dx*dx+dy*dy;
        if(r>best){best=r;handle={...map(u,v),i:-1,dx,dy}}
      }
      if(best>1)hs.push(handle);
    }
    return hs;
  }
  function warpTangents(t){
    const w=t.warp,sel=t.anchorSelection;
    if(t.deform!=="warp"||w.style!=="custom"||!sel?.length||t.extrasHidden)return [];
    const base=warpMapping({...t,warp:{...w,delta:[]}}),m=warpWorld(t),out=[];
    for(const i of sel){
      if(i<0||i>=(w.n+1)*(w.m+1))continue;
      for(const h of warpGrid.handles(w,i)){
        const p=base(h.u+h.du,h.v+h.dv);
        out.push({...h,tangent:true,x:p.x+m.a*h.dx+m.c*h.dy,y:p.y+m.b*h.dx+m.d*h.dy});
      }
    }
    return out;
  }
  function warpHit(t,pt,radius){
    if(t.extrasHidden)return null;
    let dist=radius/zoom,hit=null;
    for(const h of warpHandles(t).concat(warpTangents(t))){
      const d=Math.hypot(pt.x-h.x,pt.y-h.y);if(d<=dist){dist=d;hit=h}
    }
    return hit;
  }
  function warpPoint(t,pt){
    // 先用粗网格反查曲面，再在局部细分。可选中超出原始矩形的弯曲部分。
    const map=warpMapping(t);
    let best=Infinity,u=0,v=0;
    const test=(a,b)=>{
      const p=map(clamp(a,0,1),clamp(b,0,1)),d=(pt.x-p.x)**2+(pt.y-p.y)**2;
      if(d<best){best=d;u=p.u;v=p.v}
    };
    for(let i=0;i<=16;i++)for(let j=0;j<=16;j++)test(i/16,j/16);
    for(let step=1/32;step>=1/32768;step/=2){
      const x=u,y=v;
      for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)test(x+a*step,y+b*step);
    }
    const close=key=>{
      let index=-1,dist=6/zoom;
      t.warp[key].forEach((k,i)=>{
        const p=key==="xs"?map(k,v):map(u,k),d=Math.hypot(pt.x-p.x,pt.y-p.y);
        if(d<dist){dist=d;index=i}
      });
      return index;
    };
    return {u,v,ix:close("xs"),iy:close("ys"),inside:best<(10/zoom)**2};
  }
  // 仅记录几何参数，不在每个手势中复制原始像素。跨越变形模式时也要还原局部坐标系。
  const affineKeys=["cx","cy","sx","sy","rot","skewH","skewV","flipX","flipY","interp"];
  function rememberAffine(t,old){
    if(affineKeys.some(k=>t[k]!==old[k]))saveWarpStep(t,old);
  }
  function warpSnapshot(t){
    const keys=[...affineKeys,"bx","by","bw","bh","ocx","ocy","refX","refY","lockRatio","preparedWarp","hasSavedWarp","smartFrame"];
    return {...Object.fromEntries(keys.map(k=>[k,t[k]])),warp:warpGrid.copy(t.warp),quad:t.quad?.map(p=>({...p}))||null,deform:t.deform,
      anchorSelection:[...(t.anchorSelection||[])],activeLine:t.activeLine};
  }
  function saveWarpStep(t,old=warpSnapshot(t)){
    (t.warpUndo??=[]).push(old);if(t.warpUndo.length>40)t.warpUndo.shift();t.warpRedo=[];
    syncHistoryButtons();
  }
  function undoWarp(t,redo){
    const src=redo?t.warpRedo:t.warpUndo;if(!src?.length||action)return;
    (redo?t.warpUndo:t.warpRedo).push(warpSnapshot(t));
    const state=src.pop();
    Object.assign(t,state,{split:null,box:null,splitPoint:null,warpSources:null,warp:warpGrid.read(state.warp)});
    if(t.items?.length===1&&t.items[0].l.smart){
      const item=t.items[0];item.l.smart.warp=item.smartWarp;delete item.l._warpPreviewBox;
    }
    smartLines=[];closeWarpPopup();renderToolOpts();paintTransform();drawOverlay();
  }
  function clearWarpSelection(t){t.anchorSelection=[];t.activeLine=null;t.split=null;t.box=null;t.splitPoint=null}
  function splitWarp(t,p,kind){
    if(!p.inside)return;
    const w=t.warp,old=warpSnapshot(t);
    if(!kind)kind=p.iy>=0?"vertical":p.ix>=0?"horizontal":"cross";
    const col=kind!=="horizontal"&&p.ix<0&&warpGrid.editLine(w,"x",p.u);
    const row=kind!=="vertical"&&p.iy<0&&warpGrid.editLine(w,"y",p.v);
    clearWarpSelection(t);
    if(col||row){
      saveWarpStep(t,old);
      const x=col?w.xs.indexOf(p.u):p.ix,y=row?w.ys.indexOf(p.v):p.iy;
      if(x>=0&&y>=0)t.anchorSelection=[y*(w.n+1)+x];
      else selectWarpLine(t,col?"x":"y",col?x:y);
    }else toast("请选择两条网格线之间的位置，每个方向最多 12 格");
    renderToolOpts();drawOverlay();
  }
  function selectWarpLine(t,axis,index){
    const {n,m}=t.warp;t.activeLine={axis,index};
    t.anchorSelection=Array.from({length:(axis==="x"?m:n)+1},(_,j)=>axis==="x"?j*(n+1)+index:index*(n+1)+j);
  }
  function eraseWarpSelection(t){
    const w=t.warp,old=warpSnapshot(t),xs=new Set(),ys=new Set();
    if(t.activeLine){
      const {axis,index}=t.activeLine;
      if(axis==="x")xs.add(w.xs[index]);else ys.add(w.ys[index]);
    }else for(const id of t.anchorSelection||[]){
      const [i,j]=warpGrid.indices(w,id);xs.add(w.xs[i]);ys.add(w.ys[j]);
    }
    let removed=false;
    for(const k of xs)if(warpGrid.editLine(w,"x",k,true))removed=true;
    for(const k of ys)if(warpGrid.editLine(w,"y",k,true))removed=true;
    if(removed){saveWarpStep(t,old);clearWarpSelection(t);renderToolOpts();paintTransform()}
  }
  function toggleWarpHandles(t){
    if(!t.anchorSelection?.length)return;
    saveWarpStep(t);for(const i of t.anchorSelection)warpGrid.toggle(t.warp,i);drawOverlay();
  }
  function nudgeTransform(t,dx,dy,repeat){
    if(action||!t)return;
    const w=t.warp;
    if(t.deform==="warp"&&w?.style==="custom"&&t.anchorSelection?.length){
      const m=warpWorld(t).inverse();
      if(!Number.isFinite(m.a))return;
      if(!repeat)saveWarpStep(t);
      const weights=warpGrid.weightNet(w,Array.from({length:(w.n+1)*(w.m+1)},(_,i)=>+t.anchorSelection.includes(i)));
      const du=m.a*dx+m.c*dy,dv=m.b*dx+m.d*dy;
      for(let k=0;k<w.delta.length;k+=2){
        w.delta[k]+=weights[k]*du;w.delta[k+1]+=weights[k]*dv;
      }
    }else{
      if(!repeat)saveWarpStep(t);
      t.cx+=dx;t.cy+=dy;
    }
    smartLines=[];renderToolOpts();paintTransform();
  }
  function warpOutline(t,map=warpMapping(t)){
    const path=new Path2D();
    for(let i=0;i<=48;i++){const p=map(i/48,0);path.lineTo(p.x,p.y)}
    for(let i=1;i<=48;i++){const p=map(1,i/48);path.lineTo(p.x,p.y)}
    for(let i=47;i>=0;i--){const p=map(i/48,1);path.lineTo(p.x,p.y)}
    for(let i=47;i>=0;i--){const p=map(0,i/48);path.lineTo(p.x,p.y)}
    path.closePath();return path;
  }
  function drawWarpOverlay(c,t){
    if(t.extrasHidden)return;
    const project=t.deform!=="warp",map=warpMapping(t,project),w=t.warp,color=t.gridColor||"#408bff";
    const path=warpOutline(t,map),grid=new Path2D(),fine=new Path2D(),selected=new Path2D();
    const line=(dest,axis,q)=>{
      for(let i=0;i<=56;i++){
        const p=axis==="x"?map(q,i/56):map(i/56,q);
        if(i===0)dest.moveTo(p.x,p.y);else dest.lineTo(p.x,p.y);
      }
    };
    const guides=!project&&t.guideMode!=="never"&&(t.guideMode!=="auto"||action?.type==="xform-grid"||t.anchorSelection?.length||t.split);
    if(guides){
      const density=t.guideDensity??2;
      for(const [axis,values] of [["x",w.xs],["y",w.ys]]){
        for(let j=0;j<values.length-1;j++){
          if(j)line((t.activeLine?.axis===axis&&t.activeLine.index===j)?selected:grid,axis,values[j]);
          for(let i=1;i<=density;i++)line(fine,axis,values[j]+(values[j+1]-values[j])*i/(density+1));
        }
      }
    }
    if(!project&&t.split&&t.splitPoint?.inside){
      if(t.split!=="horizontal")line(selected,"x",t.splitPoint.u);
      if(t.split!=="vertical")line(selected,"y",t.splitPoint.v);
    }
    c.save();c.lineJoin="round";c.strokeStyle="rgba(0,0,0,.48)";c.lineWidth=2.5/zoom;c.stroke(path);
    c.strokeStyle=color;c.lineWidth=1.35/zoom;c.stroke(path);
    const opacity=(t.gridOpacity??85)/100;
    c.globalAlpha=opacity*.35;c.lineWidth=.75/zoom;c.stroke(fine);
    c.globalAlpha=opacity;c.lineWidth=1.1/zoom;c.stroke(grid);c.globalAlpha=1;c.lineWidth=2.1/zoom;c.stroke(selected);
    const anchors=warpHandles(t),chosen=project?[]:t.anchorSelection||[];
    if(t.box||chosen.length>1&&!t.activeLine){
      let {x,y,x2,y2}=t.box||{};
      if(!t.box){
        const sel=anchors.filter(p=>chosen.includes(p.i)),xs=sel.map(p=>p.x),ys=sel.map(p=>p.y);
        x=Math.min(...xs)-5/zoom;y=Math.min(...ys)-5/zoom;x2=Math.max(...xs)+5/zoom;y2=Math.max(...ys)+5/zoom;
      }
      c.save();c.setLineDash([4/zoom,3/zoom]);c.lineWidth=1/zoom;c.strokeRect(x,y,x2-x,y2-y);c.restore();
    }
    for(const h of warpTangents(t)){
      const p=anchors[h.i];if(!p)continue;
      c.strokeStyle=color;c.lineWidth=1/zoom;c.beginPath();c.moveTo(p.x,p.y);c.lineTo(h.x,h.y);c.stroke();
      c.beginPath();c.arc(h.x,h.y,3.3/zoom,0,2*Math.PI);c.fillStyle=color;c.fill();c.strokeStyle="#fff";c.stroke();
    }
    for(const p of anchors){
      const active=chosen.includes(p.i)||action?.type==="xform-grid"&&action.hit?.i===p.i,primary=p.i===-1;
      const r=(primary?5.6:project||active?4.4:3.4)/zoom;
      c.beginPath();if(!primary&&!project&&warpGrid.linked(w,p.i))c.arc(p.x,p.y,r,0,2*Math.PI);else c.rect(p.x-r,p.y-r,2*r,2*r);
      c.fillStyle=primary||active?color:"#fff";c.fill();c.strokeStyle=primary||active?"#fff":color;c.lineWidth=1.4/zoom;c.stroke();
    }
    c.restore();
  }
  function startWarpDrag(t,pt,e){
    const hit=warpHit(t,pt,e.pointerType==="touch"?16:8);
    const inverse=warpWorld(t).inverse(),w=t.warp||freshWarp();
    if(!Number.isFinite(inverse.a))return;
    if(!hit&&t.deform!=="warp"){
      action={type:"xform-move",sx:pt.x,sy:pt.y,start:{...t},snapTargets:collectSnapTargets()};return;
    }
    const act={type:"xform-grid",hit,sx:pt.x,sy:pt.y,inverse,quad:t.quad||unitQuad(),delta:w.delta.slice(),bend:w.bend,before:warpSnapshot(t)};
    if(t.deform==="warp"){
      const old=t.anchorSelection||[];
      if(w.style==="custom"&&(t.split||e.ctrlKey||e.metaKey)){
        splitWarp(t,warpPoint(t,pt),t.split);return;
      }
      if(!hit&&e.shiftKey){
        action={...act,boxSelect:true,old};t.activeLine=null;t.box={x:pt.x,y:pt.y,x2:pt.x,y2:pt.y};drawOverlay();return;
      }
      if(hit&&hit.i>=0&&!hit.tangent){
        t.activeLine=null;
        if(e.shiftKey&&old.includes(hit.i)){t.anchorSelection=old.filter(i=>i!==hit.i);drawOverlay();return}
        if(!old.includes(hit.i))t.anchorSelection=e.shiftKey?[...old,hit.i]:[hit.i];
        if(e.altKey){toggleWarpHandles(t);return}
        act.weights=warpGrid.weightNet(w,Array.from({length:(w.n+1)*(w.m+1)},(_,i)=>+t.anchorSelection.includes(i)));
      }else if(!hit){
        const p=warpPoint(t,pt);
        clearWarpSelection(t);
        if(!p.inside){drawOverlay();return}
        if(w.style==="custom"&&(p.ix>=0||p.iy>=0)){
          selectWarpLine(t,p.ix>=0?"x":"y",p.ix>=0?p.ix:p.iy);
        }
        act.weights=warpGrid.weightsAt(w,p.u,p.v);
      }
    }
    action=act;canvasArea.style.cursor="grabbing";drawOverlay();
  }
  function dragWarp(t,act,pt){
    const w=t.warp,m=act.inverse,x=pt.x-act.sx,y=pt.y-act.sy;
    const dx=m.a*x+m.c*y,dy=m.b*x+m.d*y,i=act.hit?.i;
    if(act.boxSelect){
      t.box={x:act.sx,y:act.sy,x2:pt.x,y2:pt.y};
      const next=new Set(act.old);
      for(const p of warpHandles(t))if(p.i>=0&&(p.x-pt.x)*(p.x-act.sx)<=0&&(p.y-pt.y)*(p.y-act.sy)<=0){
        if(next.has(p.i))next.delete(p.i);else next.add(p.i);
      }
      t.anchorSelection=[...next];drawOverlay();return;
    }
    if(!act.moved&&Math.hypot(x,y)*zoom<1)return;
    if(!act.moved)saveWarpStep(t,act.before);
    act.moved=true;
    if(t.deform!=='warp'){
      const q=act.quad.map(p=>({...p}));
      if(t.deform==='perspective'){
        if(Math.abs(dx*t.bw)>Math.abs(dy*t.bh)){q[i].x+=dx;q[i^1].x-=dx}
        else{q[i].y+=dy;q[i^3].y-=dy}
      }else{q[i].x+=dx;q[i].y+=dy}
      if(!convexQuad(q))return;
      t.quad=q;
    }else if(i===-1){
      const a=act.hit.dx,b=act.hit.dy;
      w.bend=clamp(act.bend+150*(x*a+y*b)/(a*a+b*b),-100,100);
      $('ps-warp-bend').value=w.bend.toFixed(1);
    }else{
      if(w.style!=='custom'){w.base=w.style;w.style='custom';renderToolOpts()}
      if(act.hit?.tangent)warpGrid.pullHandle(w,act.delta,act.hit,dx,dy);
      else for(let k=0;k<w.delta.length;k+=2){
        const weight=act.weights?.[k]||0;
        w.delta[k]=act.delta[k]+weight*dx;w.delta[k+1]=act.delta[k+1]+weight*dy;
      }
    }
    queueWarp(t);
  }
  function focusTransformField(id){
    if(!xform)startTransform();
    if(!xform)return;
    if(xform.deform)changeWarpMode("");
    $(id)?.focus();$(id)?.select();
  }
  function openTransformMenu(x,y){
    if(!xform)return;
    popup({clientX:x,clientY:y},[
      ["自由变换",()=>changeWarpMode('')],
      ["扭曲",()=>changeWarpMode('distort')],
      ["透视",()=>changeWarpMode('perspective')],
      ["变形",()=>changeWarpMode('warp')],
      ...(xform.deform==="warp"&&xform.warp.style==="custom"?[
        ["交叉分割变形",()=>splitWarp(xform,warpPoint(xform,clientToCanvas(x,y)),"cross")],
        ["水平分割变形",()=>splitWarp(xform,warpPoint(xform,clientToCanvas(x,y)),"horizontal")],
        ["垂直分割变形",()=>splitWarp(xform,warpPoint(xform,clientToCanvas(x,y)),"vertical")],
        ...(xform.anchorSelection?.length?[["转换变形锚点",()=>toggleWarpHandles(xform)],["删除变形分割线",()=>eraseWarpSelection(xform)]]:[])
      ]:[]),
      '---',
      ["水平翻转",()=>flipTransform("h")],
      ["垂直翻转",()=>flipTransform("v")],
      "---",
      ["顺时针旋转 90°",()=>rotateTransform(90)],
      ["逆时针旋转 90°",()=>rotateTransform(-90)],
      ["旋转 180°",()=>rotateTransform(180)],
      "---",
      ["重置变换",resetTransform],
      "---",
      ["确认变换    Enter",commitTransform],
      ["取消变换    Esc",cancelTransform]
    ]);
  }

  /* ---------- 本地字体管理（TTF/OTF/WOFF/WOFF2 + IndexedDB & localStorage 双重持久化） ---------- */
  const BUILTIN_FONTS=["Microsoft YaHei","PingFang SC","SimHei","KaiTi","FangSong","SimSun","Arial","Georgia","Impact","Times New Roman","Verdana","Consolas","Segoe UI"];
  /* 免费商用字体：首次选用某个字重时才按需下载原始字体文件，并缓存到 IndexedDB；之后离线直接使用。
     许可证：标小智无界黑 = SIL OFL 1.1；HarmonyOS Sans = HarmonyOS Sans 字体许可协议（未修改原文件）。 */
  const BUILTIN_FONT_CDN=[
    "https://raw.githubusercontent.com/Porgont/A-test/main/assets/ps-fonts/",
    "https://cdn.jsdelivr.net/gh/Porgont/A-test@main/assets/ps-fonts/"
  ];
  const BUILTIN_WEB_FONTS=[
    {family:"HarmonyOS Sans SC",recommended:true,aliases:["HarmonyOS Sans","HarmonyOS_Sans_SC","HarmonyOS_Sans_SC_Regular","HarmonyOS Sans SC Regular"],files:{
      100:{file:"HarmonyOS_Sans_SC_Thin.ttf",size:8408996},
      300:{file:"HarmonyOS_Sans_SC_Light.ttf",size:8336364},
      400:{file:"HarmonyOS_Sans_SC_Regular.ttf",size:8261128},
      500:{file:"HarmonyOS_Sans_SC_Medium.ttf",size:8227312},
      700:{file:"HarmonyOS_Sans_SC_Bold.ttf",size:8158996},
      900:{file:"HarmonyOS_Sans_SC_Black.ttf",size:8125608}
    }},
    {family:"标小智无界黑",aliases:["LogoSC Unbounded Sans","LogoSCUnboundedSans-Regular","Unbounded Sans","标小智无界黑 Regular"],files:{
      400:{file:"LogoSCUnboundedSans-Regular.ttf",size:2836736}
    }},
    {family:"思源黑体",aliases:["Source Han Sans CN","Source Han Sans CN VF","思源黑体 CN VF","思源黑体 CN","Source Han Sans SC","SourceHanSansCN","SourceHanSansCNVF-ExtraLight"],variable:true,variableRange:"250 900",files:{
      400:{file:"SourceHanSansCN-VF.ttf",size:17749860,urls:[
        "https://raw.githubusercontent.com/adobe-fonts/source-han-sans/release/Variable/TTF/Subset/SourceHanSansCN-VF.ttf",
        "https://cdn.jsdelivr.net/gh/adobe-fonts/source-han-sans@release/Variable/TTF/Subset/SourceHanSansCN-VF.ttf"
      ]}
    }},
    {family:"思源宋体",aliases:["Source Han Serif CN","Source Han Serif CN VF","思源宋体 CN VF","思源宋体 CN","Source Han Serif SC","SourceHanSerifCN","SourceHanSerifCNVF-ExtraLight"],variable:true,variableRange:"250 900",files:{
      400:{file:"SourceHanSerifCN-VF.ttf",size:25125104,urls:[
        "https://raw.githubusercontent.com/adobe-fonts/source-han-serif/release/Variable/TTF/Subset/SourceHanSerifCN-VF.ttf"
      ]}
    }},
    {family:"得意黑",aliases:["Smiley Sans","Smiley Sans Oblique","SmileySans-Oblique","SmileySans-Oblique.ttf"],files:{
      400:{file:"SmileySans-Oblique.ttf",size:2629764}
    }},
    {family:"Inter",aliases:["Inter Variable","InterVariable","InterVariable.ttf"],variable:true,variableRange:"100 900",files:{
      400:{file:"InterVariable.ttf",size:879708,urls:[
        "https://raw.githubusercontent.com/rsms/inter/master/docs/font-files/InterVariable.ttf",
        "https://cdn.jsdelivr.net/gh/rsms/inter@master/docs/font-files/InterVariable.ttf"
      ]}
    }},
    {family:"霞鹜文楷",aliases:["LXGW WenKai","LXGW WenKai Regular","LXGWWenKai-Regular","LXGW WenKai Screen"],files:{
      400:{file:"LXGWWenKai-Regular.ttf",size:25928940,urls:[
        "https://raw.githubusercontent.com/lxgw/LxgwWenKai/main/fonts/TTF/LXGWWenKai-Regular.ttf",
        "https://cdn.jsdelivr.net/gh/lxgw/LxgwWenKai@main/fonts/TTF/LXGWWenKai-Regular.ttf"
      ]}
    }},
    {family:"Bebas Neue",aliases:["BebasNeue","Bebas Neue Regular","BebasNeue-Regular"],files:{
      400:{file:"BebasNeue-Regular.ttf",size:61400,urls:[
        "https://raw.githubusercontent.com/google/fonts/main/ofl/bebasneue/BebasNeue-Regular.ttf",
        "https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/bebasneue/BebasNeue-Regular.ttf"
      ]}
    }},
    {family:"Playfair Display",aliases:["PlayfairDisplay","Playfair Display Variable","PlayfairDisplay-Variable"],variable:true,variableRange:"400 900",files:{
      400:{file:"PlayfairDisplay-Variable.ttf",size:300724,urls:[
        "https://raw.githubusercontent.com/google/fonts/main/ofl/playfairdisplay/PlayfairDisplay%5Bwght%5D.ttf",
        "https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/playfairdisplay/PlayfairDisplay%5Bwght%5D.ttf"
      ]}
    }},
    {family:"Space Grotesk",aliases:["SpaceGrotesk","Space Grotesk Variable","SpaceGrotesk-Variable"],variable:true,variableRange:"300 700",files:{
      400:{file:"SpaceGrotesk-Variable.ttf",size:136676,urls:[
        "https://raw.githubusercontent.com/google/fonts/main/ofl/spacegrotesk/SpaceGrotesk%5Bwght%5D.ttf",
        "https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/spacegrotesk/SpaceGrotesk%5Bwght%5D.ttf"
      ]}
    }},
    {family:"马善政毛笔楷书",aliases:["Ma Shan Zheng","MaShanZheng-Regular","Ma Shan Zheng Regular"],files:{
      400:{file:"MaShanZheng-Regular.ttf",size:5857936,urls:[
        "https://raw.githubusercontent.com/google/fonts/main/ofl/mashanzheng/MaShanZheng-Regular.ttf",
        "https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/mashanzheng/MaShanZheng-Regular.ttf"
      ]}
    }}
  ];
  const WEIGHT_STYLE_LABELS={100:"Thin",200:"Extra Light",250:"Extra Light",300:"Light",350:"Normal",400:"Regular",500:"Medium",600:"Semi Bold",700:"Bold",800:"Extra Bold",900:"Black"};
  const STANDARD_WEIGHT_VALUES=[100,200,300,400,500,600,700,800,900];
  /* 官方字重集（其余字体按浏览器可用的标准字重进行匹配/合成） */
  const FONT_WEIGHT_SETS={
    "HarmonyOS Sans SC":[100,300,400,500,700,900],
    "思源黑体":[250,300,350,400,500,700,900],
    "思源宋体":[250,300,400,500,600,700,900]
  };
  const FONT_WEIGHT_LABEL_OVERRIDES={
    "思源黑体":{250:"Extra Light",350:"Normal",900:"Heavy"},
    "思源宋体":{250:"Extra Light",600:"Semi Bold",900:"Heavy"}
  };
  function weightOptionsForFont(font){
    const def=builtinWebFontDef(font),fam=def?def.family:font;
    const labels=Object.assign({},WEIGHT_STYLE_LABELS,FONT_WEIGHT_LABEL_OVERRIDES[fam]||{});
    return (FONT_WEIGHT_SETS[fam]||STANDARD_WEIGHT_VALUES).map(v=>({value:String(v),label:labels[v]||String(v)}));
  }
  function normalizeTextWeight(font,weight){
    const opts=weightOptionsForFont(font).map(o=>Number(o.value)),w=Number(weight)||400;
    if(opts.includes(w))return String(w);
    let best=opts[0],bestD=Math.abs(best-w);
    for(const x of opts){const d=Math.abs(x-w);if(d<bestD||(d===bestD&&x>best)){best=x;bestD=d}}
    return String(best);
  }
  function fillWeightSelect(sel,font,weight){
    if(!sel)return;
    const opts=weightOptionsForFont(font),sig=opts.map(o=>o.value+":"+o.label).join("|");
    if(sel.dataset.wsig!==sig){sel.innerHTML=opts.map(o=>`<option value="${o.value}">${o.label}</option>`).join("");sel.dataset.wsig=sig}
    sel.value=normalizeTextWeight(font,weight);
  }
  /* 免费商用但授权不允许随软件再分发/嵌入的字体：本机已安装时直接可用；未安装时提供官方下载入口，导入后可用。 */
  const FONT_DOWNLOAD_URLS={
    alibaba:"https://www.alibabafonts.com/#/font",chuangkit:"https://www.fontgoods.com/font/392789/",
    founderHei:"https://www.foundertype.com/index.php/FontInfo/ductdetail/id/131.html",
    founderSong:"https://www.foundertype.com/index.php/FontInfo/ductdetail/id/151.html",
    founderFang:"https://www.foundertype.com/index.php/FontInfo/ductdetail/id/128.html",
    founderKai:"https://www.foundertype.com/index.php/FontInfo/ductdetail/id/137.html",
    pangmen:"https://www.100font.com/thread-89.htm"
  };
  const OPTIONAL_SYSTEM_FONTS=[
    {family:"Alibaba PuHuiTi 3.0",label:"阿里巴巴普惠体 3.0",downloadUrl:FONT_DOWNLOAD_URLS.alibaba,free:true,detect:["Alibaba PuHuiTi 3.0","阿里巴巴普惠体 3.0"],aliases:["阿里巴巴普惠体 3.0","Alibaba PuHuiTi 3.0","AlibabaPuHuiTi-3-55-Regular","AlibabaPuHuiTi-3-65-Medium","AlibabaPuHuiTi-3-85-Bold"]},
    {family:"Alibaba PuHuiTi 2.0",label:"阿里巴巴普惠体 2.0",free:true,detect:["Alibaba PuHuiTi 2.0","阿里巴巴普惠体 2.0"],aliases:["阿里巴巴普惠体 2.0","Alibaba PuHuiTi 2.0"]},
    {family:"Alimama ShuHeiTi",label:"阿里妈妈数黑体",free:true,detect:["Alimama ShuHeiTi","阿里妈妈数黑体"],aliases:["阿里妈妈数黑体","AlimamaShuHeiTi"]},
    {family:"创客贴金刚体",label:"创客贴金刚体",downloadUrl:FONT_DOWNLOAD_URLS.chuangkit,free:true,detect:["创客贴金刚体","CKTKingKong"],aliases:["CKTKingKong","CKTKingkong-Bold","CKTKingkong"]},
    {family:"方正黑体",label:"方正黑体",downloadUrl:FONT_DOWNLOAD_URLS.founderHei,free:true,freeNote:"方正免费字体：商业发布免费，不含嵌入/APP/在线云字库",detect:["方正黑体","方正黑体简体","方正黑体_GBK","FZHei-B01","FZHei-B01S"],aliases:["方正黑体","方正黑体简体","方正黑体_GBK","FZHei-B01","FZHei-B01S"]},
    {family:"方正书宋",label:"方正书宋",downloadUrl:FONT_DOWNLOAD_URLS.founderSong,free:true,freeNote:"方正免费字体：商业发布免费，不含嵌入/APP/在线云字库",detect:["方正书宋","方正书宋简体","方正书宋_GBK","FZShuSong-Z01","FZShuSong-Z01S"],aliases:["方正书宋","方正书宋简体","方正书宋_GBK","FZShuSong-Z01","FZShuSong-Z01S"]},
    {family:"方正仿宋",label:"方正仿宋",downloadUrl:FONT_DOWNLOAD_URLS.founderFang,free:true,freeNote:"方正免费字体：商业发布免费，不含嵌入/APP/在线云字库",detect:["方正仿宋","方正仿宋简体","方正仿宋_GBK","FZFangSong-Z02","FZFangSong-Z02S"],aliases:["方正仿宋","方正仿宋简体","方正仿宋_GBK","FZFangSong-Z02","FZFangSong-Z02S"]},
    {family:"方正楷体",label:"方正楷体",downloadUrl:FONT_DOWNLOAD_URLS.founderKai,free:true,freeNote:"方正免费字体：商业发布免费，不含嵌入/APP/在线云字库",detect:["方正楷体","方正楷体简体","方正楷体_GBK","FZKai-Z03","FZKai-Z03S"],aliases:["方正楷体","方正楷体简体","方正楷体_GBK","FZKai-Z03","FZKai-Z03S"]},
    {family:"庞门正道标题体",label:"庞门正道标题体",downloadUrl:FONT_DOWNLOAD_URLS.pangmen,free:true,freeNote:"庞门正道：免费商用，不含商标/转售/嵌入用途",detect:["庞门正道标题体","PangMenZhengDaoBiaoTiTi","PangMenZhengDao","PMZDBTT"],aliases:["庞门正道标题体","PangMenZhengDaoBiaoTiTi","PangMenZhengDao","PMZDBTT"]}
  ];
  const FONT_FAV_KEY="ps-font-fav-v1",FONT_REC_KEY="ps-font-rec-v1",FONT_META_KEY="ps-font-meta-v1",FONT_BIN_PRE="ps-font-bin-v1:",FONT_DB="pugua-ps-fonts-v1";
  let importedFonts=[]; // {family, fileName, addedAt, loaded}
  let favFonts=new Set(),recentFonts=[];
  let optionalFontsCache=null;
  const builtinFontPromises=new Map();
  const builtinFontLoadedKeys=new Set();
  const builtinFontFailedAt=new Map();
  const builtinDownloadState=new Map();
  let builtinDlEl=null,builtinDlKey="",builtinDlTimer=0;
  function builtinWebFontDef(family){
    const low=String(family||"").toLowerCase();
    if(!low)return null;
    return BUILTIN_WEB_FONTS.find(f=>f.family.toLowerCase()===low||(f.aliases||[]).some(a=>a.toLowerCase()===low))||null;
  }
  function builtinFontKey(family,weight){return family+"|"+weight}
  function getFontDlHud(){
    if(builtinDlEl&&builtinDlEl.isConnected)return builtinDlEl;
    const el=document.createElement("div");el.id="ps-font-dl";el.className="ps-font-dl";el.hidden=true;el.setAttribute("role","status");el.setAttribute("aria-live","polite");
    el.innerHTML=`<div class="ps-font-dl-top"><span class="ps-font-dl-ico" aria-hidden="true">↓</span><div class="ps-font-dl-info"><div class="ps-font-dl-name"></div><div class="ps-font-dl-sub"></div></div><span class="ps-font-dl-pct"></span></div><div class="ps-font-dl-bar"><i></i></div>`;
    document.body.appendChild(el);builtinDlEl=el;return el;
  }
  function paintFontDownload(){
    if(!builtinDlKey)return;
    const st=builtinDownloadState.get(builtinDlKey);if(!st)return;
    const el=getFontDlHud();el.hidden=false;
    const isDone=st.status==="done",isError=st.status==="error";
    el.classList.toggle("is-loading",!isDone&&!isError);
    el.classList.toggle("is-done",isDone);
    el.classList.toggle("is-error",isError);
    const pct=isDone?100:st.total?Math.min(100,Math.max(0,Math.round(st.loaded/st.total*100))):0;
    el.querySelector(".ps-font-dl-ico").textContent=isDone?"✓":isError?"!":"↓";
    el.querySelector(".ps-font-dl-name").textContent=isDone?`${st.label} 已下载并应用`:isError?`${st.label} 下载失败`:`正在下载 ${st.label}`;
    el.querySelector(".ps-font-dl-sub").textContent=isDone?"字体已缓存到浏览器，下次使用无需再次下载":isError?"请检查网络后重试，或暂时使用其他字体":"下载完成后会自动应用字体，请稍候…";
    el.querySelector(".ps-font-dl-pct").textContent=isDone?"✓":isError?"!":pct+"%";
    el.querySelector(".ps-font-dl-bar i").style.width=(isError?100:pct)+"%";
  }
  function builtinSingleFileWeight(def){
    if(!def||def.variable)return 0;
    const keys=Object.keys(def.files||{});
    return keys.length===1?(Number(keys[0])||400):0;
  }
  function builtinDlLabel(def,w){
    if(def.variable)return `${def.family} 可变字体`;
    if(builtinSingleFileWeight(def))return def.family;
    return `${def.family} ${WEIGHT_STYLE_LABELS[Number(w)]||""}`.trim();
  }
  function updateBuiltinDownload(key,def,w,loaded,total,status){
    const label=builtinDlLabel(def,w);
    builtinDownloadState.set(key,{key,family:def.family,weight:Number(w),label,loaded:Number(loaded)||0,total:Number(total)||0,status:status||"loading"});
    builtinDlKey=key;clearTimeout(builtinDlTimer);
    paintFontDownload();
  }
  function settleBuiltinDownload(key,def,w,status,quiet=false){
    const cur=builtinDownloadState.get(key),total=cur?.total||cur?.loaded||0;
    updateBuiltinDownload(key,def,w,status==="done"?total:(cur?.loaded||0),total,status);
    clearTimeout(builtinDlTimer);
    builtinDlTimer=setTimeout(()=>{
      if(builtinDlKey===key&&builtinDownloadState.get(key)?.status===status&&builtinDlEl)builtinDlEl.hidden=true;
    },status==="done"?1800:6000);
    if(status==="error"){
      console.warn("字体下载失败",builtinDlLabel(def,w));
      if(!quiet)toast(`字体下载失败：${builtinDlLabel(def,w)}，请检查网络后重试`);
    }
  }
  function builtinFontUrls(meta){
    if(Array.isArray(meta.urls)&&meta.urls.length)return meta.urls.slice();
    const urls=[];
    if(/^https?:$/.test(location.protocol))urls.push("assets/ps-fonts/"+meta.file);
    for(const base of BUILTIN_FONT_CDN)urls.push(base+meta.file);
    return [...new Set(urls)];
  }
  async function fetchBuiltinFontBuffer(def,w,meta,key){
    let lastErr=null;
    for(const url of builtinFontUrls(meta)){
      try{
        const res=await fetch(url);
        if(!res.ok)throw Error("HTTP "+res.status);
        const total=Number(res.headers.get("content-length"))||meta.size||0;
        updateBuiltinDownload(key,def,w,0,total,"loading");
        if(!res.body||!res.body.getReader){
          const ab=await res.arrayBuffer();
          updateBuiltinDownload(key,def,w,ab.byteLength,ab.byteLength||total,"loading");
          return ab;
        }
        const reader=res.body.getReader(),chunks=[];let received=0;
        for(;;){
          const {done,value}=await reader.read();if(done)break;
          if(value?.length){chunks.push(value);received+=value.length;updateBuiltinDownload(key,def,w,received,total,"loading")}
        }
        if(!received)throw Error("empty font file");
        const out=new Uint8Array(received);let off=0;for(const c of chunks){out.set(c,off);off+=c.length}
        updateBuiltinDownload(key,def,w,received,total||received,"loading");
        return out.buffer;
      }catch(err){lastErr=err}
    }
    throw lastErr||Error("font download failed");
  }
  /* ---------- 通用确认弹窗（字体下载确认 / 外部链接跳转确认） ---------- */
  const builtinDlConsent=new Set();
  let psConfirmEl=null,psConfirmResolver=null,psConfirmQueue=Promise.resolve();
  function formatFontSize(bytes){
    const n=Number(bytes)||0;
    if(!n)return "";
    if(n>=1048576)return (n/1048576).toFixed(n>=10485760?0:1)+" MB";
    return Math.max(1,Math.round(n/1024))+" KB";
  }
  function ensurePsConfirmDialog(){
    if(psConfirmEl&&psConfirmEl.isConnected)return psConfirmEl;
    const dlg=document.createElement("dialog");dlg.id="ps-confirm-dialog";dlg.className="ps-modal ps-confirm-modal";
    dlg.innerHTML=`<div class="ps-modal-head"><h3></h3><button type="button" class="ps-btn icon-only" data-ps-confirm-cancel aria-label="关闭">✕</button></div><div class="ps-modal-body"><p class="ps-confirm-msg"></p><div class="ps-confirm-detail"><b class="ps-confirm-title"></b><span class="ps-confirm-url"></span></div><div class="ps-confirm-note"></div></div><div class="ps-modal-foot"><button type="button" class="ps-btn" data-ps-confirm-cancel>取消</button><button type="button" class="ps-btn primary" data-ps-confirm-ok>确定</button></div>`;
    document.body.appendChild(dlg);
    try{makeDraggableDialog(dlg)}catch{}
    dlg.querySelectorAll("[data-ps-confirm-cancel]").forEach(b=>b.onclick=()=>closePsConfirm(false));
    dlg.querySelector("[data-ps-confirm-ok]").onclick=()=>closePsConfirm(true);
    dlg.addEventListener("cancel",e=>{e.preventDefault();closePsConfirm(false)});
    dlg.addEventListener("click",e=>{if(e.target===dlg)closePsConfirm(false)});
    psConfirmEl=dlg;return dlg;
  }
  function closePsConfirm(ok){
    if(!psConfirmEl?.open)return;
    const r=psConfirmResolver;psConfirmResolver=null;
    try{psConfirmEl.close()}catch{}
    if(r)r(!!ok);
  }
  function psConfirm(opts={}){
    return new Promise(resolve=>{
      psConfirmQueue=psConfirmQueue.then(()=>new Promise(res=>{
        const dlg=ensurePsConfirmDialog();
        dlg.querySelector("h3").textContent=opts.title||"请确认";
        dlg.querySelector(".ps-confirm-msg").textContent=opts.message||"";
        const detail=dlg.querySelector(".ps-confirm-detail");
        const titleEl=dlg.querySelector(".ps-confirm-title"),urlEl=dlg.querySelector(".ps-confirm-url");
        if(opts.detailTitle||opts.detailUrl){
          detail.hidden=false;
          titleEl.textContent=opts.detailTitle||"";titleEl.hidden=!opts.detailTitle;
          urlEl.textContent=opts.detailUrl||"";urlEl.hidden=!opts.detailUrl;
        }else detail.hidden=true;
        const note=dlg.querySelector(".ps-confirm-note");
        note.textContent=opts.note||"";note.hidden=!opts.note;
        dlg.querySelector("[data-ps-confirm-ok]").textContent=opts.confirmText||"确定";
        dlg.querySelectorAll("[data-ps-confirm-cancel]:not(.icon-only)").forEach(b=>b.textContent=opts.cancelText||"取消");
        psConfirmResolver=res;
        try{dlg.showModal()}catch{psConfirmResolver=null;res(false);return}
        setTimeout(()=>{if(psConfirmEl?.open)dlg.querySelector("[data-ps-confirm-ok]").focus()},30);
      })).then(resolve,()=>resolve(false));
    });
  }
  async function confirmBuiltinFontDownload(def,w,meta){
    if(builtinDlConsent.has(def.family))return true;
    const size=formatFontSize(meta?.size);
    const singleW=builtinSingleFileWeight(def);
    const weightNote=def.variable?(def.variableRange?`可变字重 ${def.variableRange.replace(" ","–")}`:"可变字体"):singleW?"":`字重 ${WEIGHT_STYLE_LABELS[Number(w)]||w}`;
    const ok=await psConfirm({
      title:"确认下载字体",
      message:`当前使用的「${def.family}」还没有下载到本机。首次选用需要下载${size?`约 ${size} `:""}的字体文件，是否继续？`,
      detailTitle:`${def.family}${weightNote?` · ${weightNote}`:""}`,
      detailUrl:`字体文件：${meta?.file||"字体资源"}${size?`（${size}）`:""}`,
      note:"下载完成后会自动应用到文字，并缓存在当前浏览器中，之后离线也能继续使用。",
      confirmText:"下载并使用",
      cancelText:"取消"
    });
    if(ok)builtinDlConsent.add(def.family);
    return ok;
  }
  function builtinFontNeedsDownload(family,weight){
    const def=builtinWebFontDef(family);
    if(!def)return null;
    if(importedFonts.some(f=>f.family===family&&f.loaded!==false))return null;
    const w=normalizeTextWeight(def.family,weight);
    const singleW=builtinSingleFileWeight(def);
    const key=def.variable?builtinFontKey(def.family,"var"):builtinFontKey(def.family,singleW||w);
    if(builtinFontLoadedKeys.has(builtinFontKey(def.family,w))||builtinFontLoadedKeys.has(key))return null;
    return {family:def.family,weight:w};
  }
  async function ensureBuiltinFontsForText(td){
    if(!td)return true;
    const seen=new Set(),items=[];
    const add=(f,w)=>{
      if(!f||!builtinWebFontDef(f))return;
      if(importedFonts.some(x=>x.family===f&&x.loaded!==false))return;
      const nw=normalizeTextWeight(f,w),k=f+"|"+nw;
      if(seen.has(k))return;seen.add(k);items.push([f,nw]);
    };
    add(td.font,td.weight);
    for(const r of td.runs||[])add(r.font,r.weight??td.weight);
    for(const [f,w] of items){
      const need=builtinFontNeedsDownload(f,w);
      if(need){
        // 默认字体由后台静默准备，不阻塞编辑；加载完后自动重绘图层。
        if(need.family===DEFAULT_TEXT_FONT){preloadDefaultFont();continue}
        const ok=await ensureBuiltinFont(need.family,need.weight,true);if(!ok)return false;
      }
    }
    return true;
  }
  async function ensureBuiltinFont(family,weight="400",force=false,opts={}){
    const def=builtinWebFontDef(family);
    if(!def)return Promise.resolve(false);
    const w=normalizeTextWeight(def.family,weight),wkey=builtinFontKey(def.family,w);
    const singleW=builtinSingleFileWeight(def),fileW=singleW||w;
    const key=def.variable?builtinFontKey(def.family,"var"):builtinFontKey(def.family,fileW);
    if(builtinFontLoadedKeys.has(wkey)||builtinFontLoadedKeys.has(key))return Promise.resolve(true);
    if(builtinFontPromises.has(key))return builtinFontPromises.get(key);
    if(!force){const failed=builtinFontFailedAt.get(key);if(failed&&Date.now()-failed<8000)return Promise.resolve(false)}
    builtinFontFailedAt.delete(key);
    const meta=(def.files||{})[def.variable?400:fileW]||Object.values(def.files||{})[0];
    if(!meta)return Promise.resolve(false);
    const cacheOnly=opts.quietError&&!force&&(location.protocol==="file:"||!navigator.onLine);
    const p=(async()=>{
      try{
        let buf=await readBuiltinFontFromCache(key);
        if(!buf){
          // 离线入口启动只读本地字体缓存，用户选用字体时再尝试下载。
          if(cacheOnly){builtinFontPromises.delete(key);return false}
          const skipConfirm=!!opts.skipConfirm||def.family===DEFAULT_TEXT_FONT;
          if(!skipConfirm){
            const confirmed=await confirmBuiltinFontDownload(def,w,meta);
            if(!confirmed){builtinFontPromises.delete(key);return false}
          }
          updateBuiltinDownload(key,def,w,0,meta.size,"loading");
          buf=await fetchBuiltinFontBuffer(def,w,meta,key);
          try{await saveBuiltinFontCache({key,family:def.family,weight:def.variable?(def.variableRange||"100 900"):fileW,fileName:meta.file,buffer:buf,addedAt:Date.now()})}catch{}
        }
        await registerBuiltinFace(def,key,def.variable?Number(w):fileW,buf);
        builtinFontFailedAt.delete(key);
        if(!cacheOnly)settleBuiltinDownload(key,def,w,"done",!!opts.quietError);
        try{rerenderAllTextLayers()}catch{}
        try{if($("ps-font-pop")&&!$("ps-font-pop").hidden)renderFontPicker()}catch{}
        return true;
      }catch{
        builtinFontFailedAt.set(key,Date.now());
        builtinFontPromises.delete(key);
        if(!cacheOnly)settleBuiltinDownload(key,def,w,"error",!!opts.quietError);
        return false;
      }
    })();
    builtinFontPromises.set(key,p);
    return p;
  }
  let defaultFontPreloadTimer=0;
  function preloadDefaultFont(){
    if(!builtinWebFontDef(DEFAULT_TEXT_FONT))return;
    if(defaultFontPreloadTimer){clearTimeout(defaultFontPreloadTimer);defaultFontPreloadTimer=0}
    if(builtinFontLoadedKeys.has(builtinFontKey(DEFAULT_TEXT_FONT,"400")))return;
    // 网页版加载本站资源，离线版启动时不发起外部请求。
    ensureBuiltinFont(DEFAULT_TEXT_FONT,"400",false,{skipConfirm:true,quietError:true});
  }
  function scheduleDefaultFontPreload(delay=350){
    clearTimeout(defaultFontPreloadTimer);
    defaultFontPreloadTimer=setTimeout(()=>{defaultFontPreloadTimer=0;preloadDefaultFont()},delay);
  }
  function optionalSystemFonts(){
    if(optionalFontsCache)return optionalFontsCache;
    optionalFontsCache=[];
    for(const o of OPTIONAL_SYSTEM_FONTS){
      try{
        const hit=o.detect.find(n=>fontFaceAvailable(n));
        if(hit)optionalFontsCache.push({family:hit,name:o.label||o.family,downloadUrl:o.downloadUrl||"",aliases:o.aliases||[],free:!!o.free,freeNote:o.freeNote||"",optional:true,optionalId:o.family,loaded:true});
      }catch{}
    }
    return optionalFontsCache;
  }
  function openFontDownload(url,label){
    if(!url)return;
    const name=label||"字体";
    psConfirm({
      title:"确认打开外部链接",
      message:`即将打开「${name}」的字体下载页面，是否继续？`,
      detailTitle:name,
      detailUrl:url,
      note:"该页面由第三方网站提供，将在新标签页中打开；下载后的字体文件需要点「导入本地字体」导入使用。",
      confirmText:"打开下载页",
      cancelText:"取消"
    }).then(ok=>{
      if(!ok)return;
      try{
        const a=document.createElement("a");a.href=url;a.target="_blank";a.rel="noopener noreferrer";a.style.display="none";
        document.body.appendChild(a);a.click();a.remove();
        toast(`已打开${name}字体下载页，下载后点「+ 导入本地字体」导入`);
      }catch{toast("无法打开下载页，请手动访问："+url)}
    });
  }
  function findOptionalFont(cands){
    return OPTIONAL_SYSTEM_FONTS.find(o=>[o.family,o.label||"",...(o.aliases||[])].some(a=>cands.some(c=>String(c).toLowerCase()===String(a).toLowerCase())));
  }
  function readFontNames(key){
    try{
      const names=JSON.parse(localStorage.getItem(key)||"[]");
      if(Array.isArray(names))return names.filter(n=>typeof n==="string"&&n.trim());
    }catch{}
    return [];
  }
  favFonts=new Set(readFontNames(FONT_FAV_KEY));
  recentFonts=readFontNames(FONT_REC_KEY);
  try{
    const savedMeta=JSON.parse(localStorage.getItem(FONT_META_KEY)||"[]");
    if(Array.isArray(savedMeta))importedFonts=savedMeta.filter(x=>x?.family).map(x=>({family:x.family,fileName:x.fileName||x.family,addedAt:x.addedAt||0,aliases:Array.isArray(x.aliases)?x.aliases:[],loaded:false}));
  }catch{}
  // 记住用户上次选用的字体；首次使用或记录无效时回到默认的 HarmonyOS Sans SC
  try{
    const last=localStorage.getItem(FONT_LAST_KEY)||"";
    if(last&&(BUILTIN_FONTS.includes(last)||builtinWebFontDef(last)||importedFonts.some(f=>f.family===last)||findOptionalFont([last])))toolOpts.textFont=last;
    else if(last)localStorage.removeItem(FONT_LAST_KEY);
  }catch{}
  function saveFontMeta(){
    try{localStorage.setItem(FONT_META_KEY,JSON.stringify(importedFonts.map(({family,fileName,addedAt,aliases})=>({family,fileName,addedAt,aliases:aliases||[]}))))}catch{}
  }
  function bufToB64(buf){
    const bytes=new Uint8Array(buf);let bin="";
    for(let i=0;i<bytes.length;i+=0x8000)bin+=String.fromCharCode(...bytes.subarray(i,i+0x8000));
    return btoa(bin);
  }
  function b64ToBuf(b64){
    const bin=atob(b64),arr=new Uint8Array(bin.length);
    for(let i=0;i<bin.length;i++)arr[i]=bin.charCodeAt(i);
    return arr.buffer;
  }
  function saveFontPrefs(){
    try{localStorage.setItem(FONT_FAV_KEY,JSON.stringify([...favFonts]));localStorage.setItem(FONT_REC_KEY,JSON.stringify(recentFonts.slice(0,12)))}catch{}
  }
  function markRecentFont(family){
    if(!family)return;
    recentFonts=[family,...recentFonts.filter(f=>f!==family)].slice(0,12);
    saveFontPrefs();
  }
  function allFonts(){
    const seen=new Set(),out=[];
    for(const f of importedFonts){if(!seen.has(f.family)){seen.add(f.family);const opt=findOptionalFont([f.family,...(f.aliases||[])]);out.push({family:f.family,custom:true,fileName:f.fileName,aliases:f.aliases||[],free:!!opt?.free,freeNote:opt?.freeNote||"",loaded:f.loaded!==false})}}
    for(const f of BUILTIN_WEB_FONTS){if(!seen.has(f.family)){seen.add(f.family);out.push({family:f.family,builtin:true,recommended:!!f.recommended,free:true,aliases:f.aliases||[],loaded:true})}}
    for(const f of BUILTIN_FONTS){if(!seen.has(f)){seen.add(f);out.push({family:f,custom:false,loaded:true})}}
    for(const f of optionalSystemFonts()){if(!seen.has(f.family)){seen.add(f.family);out.push(f)}}
    const installedOpt=new Set(optionalSystemFonts().map(f=>f.optionalId||f.family));
    for(const o of OPTIONAL_SYSTEM_FONTS){
      if(!o.downloadUrl||seen.has(o.family)||installedOpt.has(o.family))continue;
      seen.add(o.family);
      out.push({family:o.family,name:o.label||o.family,aliases:o.aliases||[],downloadUrl:o.downloadUrl,downloadOnly:true,free:!!o.free,freeNote:o.freeNote||"",loaded:false});
    }
    return out;
  }
  /* 读取 TTF / OTF 的 name 表，拿到真实字体家族名、全名与 PostScript 名 */
  function readFontFileNames(buffer){
    const res={family:"",full:"",ps:"",all:[]};
    try{
      const u8=new Uint8Array(buffer),dv=new DataView(buffer),tag=(p)=>String.fromCharCode(u8[p],u8[p+1],u8[p+2],u8[p+3]);
      const sig=tag(0);
      if(!["OTTO","true"].includes(sig)&&!(u8[0]===0&&u8[1]===1&&u8[2]===0&&u8[3]===0))return res;
      const num=dv.getUint16(4);let nameOff=0;
      for(let i=0;i<num;i++){const p=12+i*16;if(tag(p)==="name"){nameOff=dv.getUint32(p+8);break}}
      if(!nameOff||nameOff+6>u8.length)return res;
      const count=dv.getUint16(nameOff+2),strOff=nameOff+dv.getUint16(nameOff+4),byname={};
      for(let i=0;i<count;i++){
        const r=nameOff+6+i*12,plat=dv.getUint16(r),lang=dv.getUint16(r+4),nid=dv.getUint16(r+6),len=dv.getUint16(r+8),off=dv.getUint16(r+10);
        if(![1,4,6,16].includes(nid)||strOff+off+len>u8.length)continue;
        let s="";
        if(plat===0||plat===3){for(let k=0;k+1<len;k+=2){const c=(u8[strOff+off+k]<<8)|u8[strOff+off+k+1];if(c)s+=String.fromCharCode(c)}}
        else{for(let k=0;k<len;k++){const c=u8[strOff+off+k];if(c)s+=String.fromCharCode(c)}}
        s=s.replace(/\0/g,"").trim();if(!s)continue;
        if(!byname[nid]||(plat===3&&lang===0x409)||(plat===3&&!byname[nid]._win))byname[nid]={s,win:plat===3};
        res.all.push(s);
      }
      res.family=(byname[16]||byname[1]||{}).s||"";res.full=(byname[4]||{}).s||"";res.ps=(byname[6]||{}).s||"";
      res.all=[...new Set(res.all)];
    }catch{}
    return res;
  }
  const PSD_FONT_ALIASES={
    "MicrosoftYaHei":"Microsoft YaHei","MicrosoftYaHeiUI":"Microsoft YaHei","SimSun":"SimSun","SimHei":"SimHei","KaiTi":"KaiTi","FangSong":"FangSong","STSong":"STSong","NSimSun":"NSimSun",
    "SourceHanSansSC":"思源黑体","SourceHanSansSC-Regular":"思源黑体","SourceHanSerifSC":"思源宋体","NotoSansSC":"思源黑体","NotoSerifSC":"思源宋体",
    "PingFangSC":"PingFang SC","HiraginoSansGB":"Hiragino Sans GB","STHeiti":"Heiti SC","AdobeHeitiStd":"Adobe Heiti Std","AdobeSongStd":"Adobe Song Std",
    "ArialMT":"Arial","Arial-BoldMT":"Arial","TimesNewRomanPSMT":"Times New Roman","TimesNewRomanPS-BoldMT":"Times New Roman","Georgia":"Georgia",
    "LogoSCUnboundedSans-Regular":"标小智无界黑","LogoSCUnboundedSans":"标小智无界黑","LogoSC Unbounded Sans":"标小智无界黑","标小智无界黑":"标小智无界黑",
    "HarmonyOS_Sans_SC":"HarmonyOS Sans SC","HarmonyOS_Sans_SC_Regular":"HarmonyOS Sans SC","HarmonyOS Sans SC":"HarmonyOS Sans SC","HarmonyOS Sans":"HarmonyOS Sans SC",
    "SourceHanSansCN":"思源黑体","SourceHanSansCN-VF":"思源黑体","SourceHanSansCNVF-ExtraLight":"思源黑体","思源黑体 CN VF":"思源黑体","思源黑体 CN":"思源黑体",
    "SourceHanSerifCN":"思源宋体","SourceHanSerifCN-VF":"思源宋体","SourceHanSerifCNVF-ExtraLight":"思源宋体","思源宋体 CN VF":"思源宋体","思源宋体 CN":"思源宋体",
    "SmileySans-Oblique":"得意黑","Smiley Sans":"得意黑","Smiley Sans Oblique":"得意黑","得意黑":"得意黑",
    "InterVariable":"Inter","Inter Variable":"Inter","Inter-Regular":"Inter","Inter-Bold":"Inter","Inter-Medium":"Inter","Inter-SemiBold":"Inter","Inter-Black":"Inter",
    "FZHei-B01":"方正黑体","FZHei-B01S":"方正黑体","方正黑体简体":"方正黑体","方正黑体_GBK":"方正黑体",
    "FZShuSong-Z01":"方正书宋","FZShuSong-Z01S":"方正书宋","方正书宋简体":"方正书宋","方正书宋_GBK":"方正书宋",
    "FZFangSong-Z02":"方正仿宋","FZFangSong-Z02S":"方正仿宋","方正仿宋简体":"方正仿宋","方正仿宋_GBK":"方正仿宋",
    "FZKai-Z03":"方正楷体","FZKai-Z03S":"方正楷体","方正楷体简体":"方正楷体","方正楷体_GBK":"方正楷体",
    "PangMenZhengDaoBiaoTiTi":"庞门正道标题体","PangMenZhengDao":"庞门正道标题体","PMZDBTT":"庞门正道标题体","庞门正道标题体":"庞门正道标题体",
    "CKTKingKong":"创客贴金刚体","CKTKingkong-Bold":"创客贴金刚体","CKTKingkong":"创客贴金刚体","创客贴金刚体":"创客贴金刚体"
  };
  function psdFontCandidates(psName){
    const raw=String(psName||"").replace(/^\//,"").trim(),out=[];
    const add=s=>{if(s&&!out.some(x=>x.toLowerCase()===s.toLowerCase()))out.push(s)};
    add(PSD_FONT_ALIASES[raw]);
    // 去掉 PostScript 样式后缀，保留家族名
    const base=raw.replace(/-(?:Regular|Bold|Italic|BoldItalic|Medium|Semibold|SemiBold|Light|Thin|Black|Heavy|Extrabold|ExtraBold|Demi|DemiBold|Condensed|MT|PS)$/i,"");
    add(raw);add(base);
    if(PSD_FONT_ALIASES[base])add(PSD_FONT_ALIASES[base]);
    // 常见中文字体的英文/拼音候选
    if(/yahei/i.test(raw))add("Microsoft YaHei");
    if(/simsun|song/i.test(raw)&&/simsun/i.test(raw))add("SimSun");
    if(/simhei/i.test(raw))add("SimHei");
    if(/kaiti/i.test(raw))add("KaiTi");
    if(/fangsong/i.test(raw))add("FangSong");
    if(/sourcehansans|notosanssc|思源黑体/i.test(raw)){add("思源黑体");add("Source Han Sans CN");add("Source Han Sans SC");add("Noto Sans SC");add("思源黑体 CN")}
    if(/sourcehanserif|notoserifsc|思源宋体/i.test(raw)){add("思源宋体");add("Source Han Serif CN");add("Source Han Serif SC");add("Noto Serif SC");add("思源宋体 CN")}
    if(/smileysans|smiley\s*sans|得意黑/i.test(raw)){add("得意黑");add("Smiley Sans");add("Smiley Sans Oblique")}
    if(/^inter(?:[- _]|$)|intervariable/i.test(raw)){add("Inter");add("Inter Variable")}
    if(/fzhei|founderhei|方正黑体/i.test(raw)){add("方正黑体");add("FZHei-B01");add("方正黑体简体")}
    if(/fzshusong|foundersong|方正书宋/i.test(raw)){add("方正书宋");add("FZShuSong-Z01");add("方正书宋简体")}
    if(/fzfangsong|founderfang|方正仿宋/i.test(raw)){add("方正仿宋");add("FZFangSong-Z02");add("方正仿宋简体")}
    if(/fzkai|founderkai|方正楷体/i.test(raw)){add("方正楷体");add("FZKai-Z03");add("方正楷体简体")}
    if(/pangmen|庞门正道|pmzd/i.test(raw)){add("庞门正道标题体");add("PangMenZhengDaoBiaoTiTi");add("PangMenZhengDao")}
    if(/pingfang/i.test(raw))add("PingFang SC");
    if(/logosc|unbounded\s*sans|wujiehei|无界黑/i.test(raw)){add("标小智无界黑");add("LogoSCUnboundedSans-Regular");add("LogoSC Unbounded Sans")}
    if(/harmonyos/i.test(raw)){add("HarmonyOS Sans SC");add("HarmonyOS Sans")}
    if(/alibabapuhuiti|puhuiti|普惠体/i.test(raw)){add("Alibaba PuHuiTi 3.0");add("阿里巴巴普惠体 3.0");add("Alibaba PuHuiTi 2.0");add("阿里巴巴普惠体 2.0")}
    if(/alimamashuheiti|shuheiti|数黑体/i.test(raw)){add("Alimama ShuHeiTi");add("阿里妈妈数黑体")}
    if(/cktkingkong|chuangkit|jingang|金刚体/i.test(raw)){add("创客贴金刚体");add("CKTKingKong")}
    return out;
  }
  function fontFaceAvailable(family){
    if(!family)return false;
    const lower=family.toLowerCase();
    if(importedFonts.some(f=>f.loaded!==false&&(f.family.toLowerCase()===lower||(f.aliases||[]).some(a=>a.toLowerCase()===lower))))return true;
    try{
      const c=fontFaceAvailable._c||(fontFaceAvailable._c=document.createElement("canvas").getContext("2d"));
      const sample="mmmmmmmmmmmmmmmmmmmmmmmmmmmmmmlli1W";
      for(const base of ["monospace","serif","sans-serif"]){
        c.font=`72px ${base}`;const bw=c.measureText(sample).width;
        c.font=`72px "${family.replace(/"/g,'')}", ${base}`;
        if(Math.abs(c.measureText(sample).width-bw)>0.5)return true;
      }
    }catch{}
    return false;
  }
  function findFontEntry(list,cands){
    return list.find(f=>[f.family,...(f.aliases||[])].some(a=>cands.some(c=>c.toLowerCase()===a.toLowerCase())));
  }
  function resolveFontFamily(psName){
    const cands=psdFontCandidates(psName);
    const imported=findFontEntry(importedFonts.filter(f=>f.loaded!==false),cands);
    if(imported)return {family:imported.family,available:true,matched:imported.family};
    const builtin=BUILTIN_WEB_FONTS.find(f=>[f.family,...(f.aliases||[])].some(a=>cands.some(c=>c.toLowerCase()===a.toLowerCase())));
    if(builtin)return {family:builtin.family,available:true,matched:builtin.family}
    const optional=findFontEntry(optionalSystemFonts(),cands);
    if(optional)return {family:optional.family,available:true,matched:optional.family};
    for(const c of cands)if(fontFaceAvailable(c))return {family:c,available:true,matched:c};
    return {family:cands[0]||"Microsoft YaHei",available:false,matched:""};
  }
  function psdParseFontStyle(psName){
    const raw=String(psName||"");
    let weight=400,italic=/italic|oblique/i.test(raw);
    if(/black|heavy|extrabold|ultra/i.test(raw))weight=900;
    else if(/bold|demi|semibold/i.test(raw))weight=700;
    else if(/medium/i.test(raw))weight=500;
    else if(/light|thin/i.test(raw))weight=300;
    return {weight,italic};
  }
  function openFontDB(){
    return new Promise((res,rej)=>{
      if(typeof indexedDB==="undefined")return rej(new Error("no-idb"));
      const req=indexedDB.open(FONT_DB,2);
      req.onupgradeneeded=()=>{
        const db=req.result;
        if(!db.objectStoreNames.contains("fonts"))db.createObjectStore("fonts",{keyPath:"family"});
        if(!db.objectStoreNames.contains("builtinFonts"))db.createObjectStore("builtinFonts",{keyPath:"key"});
      };
      req.onsuccess=()=>res(req.result);
      req.onerror=()=>rej(req.error);
    });
  }
  async function registerBuiltinFace(def,key,weight,buf){
    if(builtinFontLoadedKeys.has(key))return true;
    const isVar=!!def.variable,singleW=builtinSingleFileWeight(def);
    const face=new FontFace(def.family,buf.slice(0),{weight:isVar?(def.variableRange||"100 900"):String(singleW||weight),style:def.style||"normal"});
    await face.load();document.fonts.add(face);
    if(isVar||singleW){
      /* 可变字体 / 单文件字体：一次下载后所有可用字重共用同一个字体文件，切换字重不再重复下载 */
      builtinFontLoadedKeys.add(key);
      for(const o of weightOptionsForFont(def.family))builtinFontLoadedKeys.add(builtinFontKey(def.family,o.value));
    }else builtinFontLoadedKeys.add(key);
    return true;
  }
  async function saveBuiltinFontCache(rec){
    const db=await openFontDB();
    const tx=db.transaction("builtinFonts","readwrite");
    tx.objectStore("builtinFonts").put(rec);
    await new Promise((res,rej)=>{tx.oncomplete=res;tx.onerror=()=>rej(tx.error)});
    return true;
  }
  async function readBuiltinFontFromCache(key){
    try{
      const db=await openFontDB();
      const tx=db.transaction("builtinFonts","readonly");
      const rec=await new Promise((res,rej)=>{const r=tx.objectStore("builtinFonts").get(key);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});
      return rec?.buffer||null;
    }catch{return null}
  }
  async function registerLoadedFont(family,fileName,buf,addedAt,aliases){
    const face=new FontFace(family,buf);await face.load();document.fonts.add(face);
    const existing=importedFonts.find(x=>x.family===family);
    if(existing){existing.loaded=true;existing.fileName=fileName||existing.fileName;if(aliases?.length)existing.aliases=[...new Set([...(existing.aliases||[]),...aliases])]}
    else importedFonts.unshift({family,fileName:fileName||family,addedAt:addedAt||Date.now(),aliases:aliases||[],loaded:true});
  }
  async function loadSavedFontsFromIDB(){
    let anyLoaded=false;
    try{
      const db=await openFontDB();
      const tx=db.transaction("fonts","readonly"),st=tx.objectStore("fonts");
      const items=await new Promise((res,rej)=>{const r=st.getAll();r.onsuccess=()=>res(r.result||[]);r.onerror=()=>rej(r.error)});
      for(const it of items){
        if(!it?.family||!it?.buffer)continue;
        try{await registerLoadedFont(it.family,it.fileName,it.buffer,it.addedAt,it.aliases)}catch{}
      }
      if(db.objectStoreNames.contains("builtinFonts")){
        const btx=db.transaction("builtinFonts","readonly"),bst=btx.objectStore("builtinFonts");
        const bitems=await new Promise((res,rej)=>{const r=bst.getAll();r.onsuccess=()=>res(r.result||[]);r.onerror=()=>rej(r.error)});
        for(const it of bitems){
          if(!it?.key||!it?.buffer||!it?.family)continue;
          try{
            const def=builtinWebFontDef(it.family);if(!def)continue;
            await registerBuiltinFace(def,it.key,Number(it.weight)||400,it.buffer);anyLoaded=true;
          }catch{}
        }
      }
    }catch{}
    // file:// 等 IndexedDB 不可用时自动从 localStorage 恢复字体文件
    for(const it of importedFonts){
      if(it.loaded)continue;
      try{
        const b64=localStorage.getItem(FONT_BIN_PRE+it.family);
        if(b64){await registerLoadedFont(it.family,it.fileName,b64ToBuf(b64),it.addedAt,it.aliases);anyLoaded=true}
      }catch{}
    }
    saveFontMeta();
    if(anyLoaded){rerenderAllTextLayers();if(tool==="text")renderToolOpts();if(fontPop&&!fontPop.hidden)renderFontPicker()}
  }
  async function saveFontBinary(rec){
    let ok=false;
    try{
      const db=await openFontDB();
      const tx=db.transaction("fonts","readwrite");
      tx.objectStore("fonts").put(rec);
      await new Promise((res,rej)=>{tx.oncomplete=res;tx.onerror=()=>rej(tx.error)});
      ok=true;
    }catch{}
    if(!ok&&rec.buffer&&rec.buffer.byteLength<=3.2*1024*1024){
      try{localStorage.setItem(FONT_BIN_PRE+rec.family,bufToB64(rec.buffer));ok=true}catch{}
    }
    return ok;
  }
  async function deleteFontFromIDB(family){
    try{localStorage.removeItem(FONT_BIN_PRE+family)}catch{}
    saveFontMeta();
    try{
      const db=await openFontDB();
      const tx=db.transaction("fonts","readwrite");
      tx.objectStore("fonts").delete(family);
    }catch{}
  }
  function rerenderAllTextLayers(){
    let any=false;
    for(const l of layers){if(l!==textEdit?.layer&&l.textData&&!l.textPreviewRaster&&!l.textData.missingFonts?.length){drawTextToLayer(l,l.textData);any=true}}
    if(textEdit){syncTextEditLive()}
    if(any){render();renderLayerList()}
  }
  async function importFontFiles(files,opts={}){
    const valid=[...files].filter(f=>/\.(ttf|otf|woff2?)$/i.test(f.name||""));
    if(!valid.length){toast("请选择 TTF / OTF / WOFF / WOFF2 字体文件");return []}
    // 导入前先结束字体悬停预览。保留打开文件时的文档、图层和选区。
    const fromInspector=fontAnchor?.id==="ps-prop-font";
    if(opts.applyChoice!==false)closeFontPicker(true);
    const owner=textEdit||activeLayer(),range=textEdit&&[textEdit.selStart,textEdit.selEnd],epoch=fontChoiceEpoch;
    let loaded=0,saved=true,lastFamily="";
    const results=[];
    for(const f of valid){
      const fileStem=f.name.replace(/\.(ttf|otf|woff2?)$/i,"").replace(/[^\w\u4e00-\u9fa5\- ]+/g,"").trim()||("CustomFont_"+Date.now());
      try{
        const buf=await f.arrayBuffer();
        const names=readFontFileNames(buf);
        const family=names.family||fileStem;
        const aliases=[...new Set([fileStem,names.full,names.ps,...(names.all||[])].filter(Boolean).filter(x=>x.toLowerCase()!==family.toLowerCase()))];
        await registerLoadedFont(family,f.name,buf,Date.now(),aliases);
        const ok=await saveFontBinary({family,fileName:f.name,buffer:buf,addedAt:Date.now(),aliases});
        if(!ok)saved=false;
        loaded++;lastFamily=family;results.push({family,aliases,requested:opts.requested||""});
      }catch{toast("字体文件无效或无法解析："+f.name)}
    }
    if(loaded){
      saveFontMeta();
      markRecentFont(lastFamily);
      if(opts.applyChoice!==false&&epoch===fontChoiceEpoch&&owner===(textEdit||activeLayer())&&
         (!range||(range[0]===textEdit.selStart&&range[1]===textEdit.selEnd)))await applyFontChoice(lastFamily,true,fromInspector);
      rerenderAllTextLayers();
      if(fontPop&&!fontPop.hidden)renderFontPicker();
      if(opts.silent!==true)toast(saved?`已永久记住本地字体：${lastFamily}`:`已导入 ${lastFamily}（本地文件页刷新后点一次即可重新载入）`);
    }
    return results;
  }
  loadSavedFontsFromIDB();

  // 字体选择器浮层
  const fontPop=$("ps-font-pop"),fontListEl=$("ps-font-list"),fontSearchEl=$("ps-font-search"),textFloat=$("ps-text-float");
  let fontTab="all",fontHoverPrev=null,fontHoverStyle=null,fontHiIdx=-1,fontChoiceEpoch=0,fontAnchor=null;
  const fontButtons="#ps-font-pick-btn,#ps-tf-font,#ps-prop-font";
  function applyFontChoice(family,commit=true,fromInspector=false){
    const owner=textEdit||activeLayer(),epoch=++fontChoiceEpoch;
    const baseWeight=textEdit?toolOpts.textWeight:floatTypeTarget(fromInspector)?.weight??toolOpts.textWeight;
    const range=textEdit&&[textEdit.selStart,textEdit.selEnd];
    const importedLoaded=importedFonts.some(f=>f.family===family&&f.loaded!==false);
    const def=!importedLoaded?builtinWebFontDef(family):null;
    const applyNow=()=>{
      if(owner!==(textEdit||activeLayer())||epoch!==fontChoiceEpoch||
         range&&(range[0]!==textEdit.selStart||range[1]!==textEdit.selEnd))return;
      toolOpts.textFont=family;
      toolOpts.textWeight=normalizeTextWeight(family,baseWeight);
      if(commit){try{localStorage.setItem(FONT_LAST_KEY,family)}catch{}}
      if(textEdit){
        applyStyleToTextEdit({font:family,weight:toolOpts.textWeight},commit);
      }else if(commit){
        if(floatTypeTarget(fromInspector))floatTypePatch({font:family,weight:toolOpts.textWeight},false,fromInspector);
        markRecentFont(family);renderToolOpts();
      }
      if($("ps-tf-font"))$("ps-tf-font").textContent=family;
      const topLbl=$("ps-font-pick-label");if(topLbl)topLbl.textContent=family;
    };
    if(!def){applyNow();return Promise.resolve(true)}
    const weight=normalizeTextWeight(family,baseWeight);
    return ensureBuiltinFont(family,weight,true).then(ok=>{
      if(!ok){try{syncTextToolbars()}catch{};return false}
      applyNow();return true;
    });
  }
  function filteredFonts(){
    const q=(fontSearchEl?.value||"").trim().toLowerCase();
    let list=allFonts();
    if(fontTab==="builtin")list=list.filter(f=>f.builtin);
    else if(fontTab==="mine")list=list.filter(f=>f.custom);
    else if(fontTab==="fav")list=list.filter(f=>favFonts.has(f.family));
    else if(fontTab==="recent")list=recentFonts.map(n=>list.find(x=>x.family===n)||{family:n,custom:false});
    if(q)list=list.filter(f=>String(f.name||f.family).toLowerCase().includes(q)||f.family.toLowerCase().includes(q)||(f.aliases||[]).some(a=>String(a).toLowerCase().includes(q)));
    return list;
  }
  let fontPreviewTimer=0;
  const canPreviewFont=f=>!!f&&!f.downloadOnly&&!(f.custom&&!f.loaded)&&
    (!f.builtin||builtinFontLoadedKeys.has(builtinFontKey(f.family,normalizeTextWeight(f.family,toolOpts.textWeight))));
  function renderFontPicker(){
    clearTimeout(fontPreviewTimer);
    if(!fontListEl)return;
    const list=filteredFonts();
    const current=fontAnchor?.id==="ps-prop-font"?fontAnchor.textContent:toolOpts.textFont;
    fontListEl.innerHTML="";
    if(!list.length){
      fontListEl.innerHTML=`<div style="padding:18px;text-align:center;color:var(--muted);font-size:12px">暂无匹配字体，可点击右上角「+ 导入本地字体」</div>`;
      return;
    }
    list.forEach((f,idx)=>{
      const row=document.createElement("div");
      const rowName=f.name||f.family;
      row.className="ps-font-item"+(current===f.family?" is-cur":"")+(idx===fontHiIdx?" is-hi":"")+(f.downloadOnly?" is-download":"");
      row.dataset.family=f.family;
      row.dataset.download=f.downloadOnly?"1":"";
      const recTag=f.recommended?`<span class="tag tag-rec" title="默认推荐字体：现代中文字形，免费商用">推荐</span>`:"";
      const freeTag=f.free?`<span class="tag tag-free" title="${f.freeNote||"可免费商用，具体范围以官方许可为准"}">免费商用</span>`:"";
      const tagHtml=(f.downloadOnly?"":recTag)+freeTag+(f.downloadOnly?'<span class="tag tag-get" title="点击打开字体下载页">下载</span>':f.builtin?'<span class="tag tag-builtin" title="免费商用字体，首次选用按需下载并缓存">内置</span>':f.custom?(f.loaded?'<span class="tag">本地</span>':'<span class="tag" title="点击重新选择该字体文件载入">待载入</span>'):f.optional?'<span class="tag" title="检测到本机已安装">本机</span>':"");
      const dlBtn=f.downloadUrl&&!f.downloadOnly?`<button type="button" class="dl" title="打开官方下载页">⤓</button>`:"";
      row.innerHTML=`<span class="name"></span>${tagHtml}${dlBtn}<button type="button" class="fav" title="收藏/取消收藏">${favFonts.has(f.family)?"★":"☆"}</button>${f.custom?'<button type="button" class="del" title="移除本地字体">✕</button>':""}`;
      const name=row.querySelector(".name");
      name.textContent=rowName;name.title=rowName;name.style.fontFamily=JSON.stringify(f.family)+',"Microsoft YaHei",sans-serif';
      row.onmouseenter=()=>{
        clearTimeout(fontPreviewTimer);
        // 快速滚动时只预览停留的字形，避免每经过一行都重绘大图。
        fontPreviewTimer=setTimeout(()=>{
          if(fontPop.hidden||!row.isConnected||!row.matches(":hover")||fontHiIdx>=0)return;
          if(canPreviewFont(f))previewTypeFont(f.family);else revertTypeFontPreview();
        },85);
      };
      row.onmousedown=e=>e.preventDefault();
      row.onclick=e=>{
        if(e.target.closest(".fav")){
          e.stopPropagation();
          if(favFonts.has(f.family))favFonts.delete(f.family);else favFonts.add(f.family);
          saveFontPrefs();renderFontPicker();return;
        }
        if(e.target.closest(".dl")&&f.downloadUrl){
          e.stopPropagation();openFontDownload(f.downloadUrl,rowName);return;
        }
        if(f.downloadOnly){openFontDownload(f.downloadUrl,rowName);return;}
        if(e.target.closest(".del")){
          e.stopPropagation();
          importedFonts=importedFonts.filter(x=>x.family!==f.family);
          deleteFontFromIDB(f.family);renderFontPicker();toast("已移除字体 "+f.family);return;
        }
        if(f.custom&&!f.loaded){
          toast(`请重新选择 ${f.fileName||f.family} 以恢复字体文件`);
          $("ps-font-input").click();return;
        }
        chooseTypeFont(f.family);
      };
      fontListEl.append(row);
    });
  }
  function previewTypeFont(family){
    if(!textEdit||textEdit.composing||(textEdit.selStart===textEdit.selEnd&&textEdit.td.text.length))return;
    if(!fontHoverPrev){
      fontHoverPrev=cloneTextData(textEdit.td);fontHoverStyle=textEdit.pendingStyle;
    }
    const {td,selStart,selEnd}=textEdit;
    if(selStart!==selEnd)applyRunsPatch(td,selStart,selEnd,{font:family});
    else if(!td.text.length)td.font=family;
    else return;
    syncTextEditLive();
  }
  function revertTypeFontPreview(){
    clearTimeout(fontPreviewTimer);
    if(!fontHoverPrev||!textEdit)return;
    Object.assign(textEdit.td,fontHoverPrev);textEdit.pendingStyle=fontHoverStyle;
    fontHoverPrev=fontHoverStyle=null;syncTextEditLive();syncTextToolbars();
  }
  function chooseTypeFont(family){
    const fromInspector=fontAnchor?.id==="ps-prop-font";
    closeFontPicker(true);
    markRecentFont(family);applyFontChoice(family,true,fromInspector);
  }
  function closeFontPicker(restore=false){
    if(!fontPop||fontPop.hidden)return;
    if(restore)revertTypeFontPreview();
    fontHoverPrev=fontHoverStyle=null;fontPop.hidden=true;
    const anchor=fontAnchor;fontAnchor=null;
    anchor?.setAttribute("aria-expanded","false");
    if(textEdit)focusTextInput(textEdit.textarea);
    else if(anchor?.isConnected&&fontPop.contains(document.activeElement))anchor.focus({preventScroll:true});
  }
  function positionFontPicker(){
    if(!fontPop||fontPop.hidden)return;
    const vv=window.visualViewport,ox=vv?.offsetLeft||0,oy=vv?.offsetTop||0;
    const availW=vv?.width||innerWidth,availH=vv?.height||innerHeight;
    const r=fontAnchor?.getBoundingClientRect?.()||{left:40,top:80,bottom:120};
    fontPop.style.maxHeight=Math.max(92,Math.min(availH-12,Math.max(333,availH*.82)))+"px";
    fontPop.style.maxWidth=Math.max(120,availW-12)+"px";
    fontPop.classList.toggle("is-short",availH<365);
    fontPop.classList.toggle("is-tiny",availH<185);
    const pw=fontPop.offsetWidth,ph=fontPop.offsetHeight;
    const below=oy+availH-r.bottom,above=r.top-oy;
    const y=below>=ph+10||below>above?r.bottom+4:r.top-ph-4;
    fontPop.style.left=clamp(r.left,ox+6,ox+Math.max(6,availW-pw-6))+"px";
    fontPop.style.top=clamp(y,oy+6,oy+Math.max(6,availH-ph-6))+"px";
  }
  function focusFontList(){
    // 触屏先让用户浏览字体，只有点进搜索框才唤起软键盘。
    (isCoarse()?fontPop:fontSearchEl).focus({preventScroll:true});
  }
  function openFontPicker(anchorEl){
    if(!fontPop)return;
    if(!fontPop.hidden){
      const same=anchorEl===fontAnchor;
      closeFontPicker(true);if(same)return;
    }
    fontAnchor=anchorEl;anchorEl?.setAttribute("aria-expanded","true");
    fontHoverPrev=fontHoverStyle=null;fontHiIdx=-1;fontSearchEl.value="";
    renderFontPicker();fontPop.hidden=false;fontListEl.scrollTop=0;
    positionFontPicker();focusFontList();
  }
  if(fontPop){
    // 三处入口共用一个浮层，始终在工作区顶层，避免受画布滚轮和侧栏裁剪影响。
    app.append(fontPop);
    window.addEventListener("resize",positionFontPicker);
    window.visualViewport?.addEventListener("resize",positionFontPicker);
    window.visualViewport?.addEventListener("scroll",positionFontPicker);
    $("ps-prop-font").onclick=e=>{closeTextMorePop();openFontPicker(e.currentTarget)};
    fontPop.addEventListener("keydown",e=>{
      if(e.isComposing||e.keyCode===229)return;
      if(e.key==="Escape"){e.preventDefault();closeFontPicker(true)}
      e.stopPropagation();
    });
    fontPop.addEventListener("pointerdown",e=>e.stopPropagation());
    fontPop.addEventListener("mousedown",e=>e.stopPropagation());
    $("ps-font-import-btn").onclick=()=>$("ps-font-input").click();
    $("ps-font-input").onchange=e=>{if(e.target.files?.length)importFontFiles(e.target.files);e.target.value=""};
    const resetFontList=()=>{
      revertTypeFontPreview();fontHiIdx=-1;renderFontPicker();fontListEl.scrollTop=0;
    };
    const clearFontHighlight=()=>{
      if(fontHiIdx<0)return;
      fontListEl.children[fontHiIdx]?.classList.remove("is-hi");fontHiIdx=-1;
    };
    fontListEl.addEventListener("pointermove",clearFontHighlight,{passive:true});
    fontPop.addEventListener("wheel",e=>{
      if(e.ctrlKey||e.metaKey||!e.deltaY)return;
      clearFontHighlight();
      if(fontListEl.contains(e.target))return; // 列表内部交给浏览器，保留触控板的惯性。
      e.preventDefault();
      fontListEl.scrollTop+=e.deltaY*(e.deltaMode===1?18:e.deltaMode===2?fontListEl.clientHeight:1);
    },{passive:false});
    fontSearchEl.oninput=resetFontList;
    fontSearchEl.onkeydown=e=>{
      if(e.isComposing||e.keyCode===229)return;
      const list=filteredFonts();
      if(e.key==="Escape"){e.preventDefault();e.stopPropagation();closeFontPicker(true);return}
      if(e.key==="ArrowDown"||e.key==="ArrowUp"){
        e.preventDefault();
        if(!list.length)return;
        clearTimeout(fontPreviewTimer);
        fontListEl.children[fontHiIdx]?.classList.remove("is-hi");
        fontHiIdx=e.key==="ArrowDown"?(fontHiIdx+1)%list.length:fontHiIdx<=0?list.length-1:fontHiIdx-1;
        const row=fontListEl.children[fontHiIdx],f=list[fontHiIdx];
        row?.classList.add("is-hi");row?.scrollIntoView({block:"nearest"});
        if(canPreviewFont(f))previewTypeFont(f.family);else revertTypeFontPreview();
        return;
      }
      if(e.key==="Enter"&&list[Math.max(0,fontHiIdx)]){
        e.preventDefault();const f=list[Math.max(0,fontHiIdx)];
        if(f.downloadOnly){openFontDownload(f.downloadUrl,f.name||f.family);return;}
        if(f.custom&&!f.loaded){
          toast(`请重新选择 ${f.fileName||f.family} 以恢复字体文件`);
          $("ps-font-input").click();return;
        }
        chooseTypeFont(f.family);
      }
    };
    $("ps-font-tabs").onclick=e=>{
      const b=e.target.closest("button[data-ftab]");if(!b)return;
      fontTab=b.dataset.ftab;fontHiIdx=-1;
      for(const x of $("ps-font-tabs").querySelectorAll("button"))x.setAttribute("aria-selected",String(x===b));
      resetFontList();focusFontList();
    };
    fontListEl.onmouseleave=revertTypeFontPreview;
    document.addEventListener("pointerdown",e=>{
      if(!fontPop.hidden&&!fontPop.contains(e.target)&&!e.target.closest(fontButtons))closeFontPicker(true);
    },true);
  }

  /* ---------- 真 PS 富文本文字引擎（分段字符样式 / 同行基线对齐 / 画布原地编辑） ---------- */
  const MIXED=Symbol("mixed");
  function defaultCharStyle(src){
    const s=src||toolOpts;
    return {
      font:s.font??s.textFont??"Microsoft YaHei",
      weight:String(s.weight??s.textWeight??"400"),
      size:Number(s.size??s.textSize??48),
      color:s.color??s.textColor??"#000000",
      italic:!!(s.italic??s.textItalic),
      underline:!!(s.underline??s.textUnderline),
      strike:!!(s.strike??s.textStrike),
      caps:s.caps||"",script:s.script||"",
      tracking:Number(s.tracking??s.textTracking??0),
      baseline:Number(s.baseline??s.textBaseline??0)
    };
  }
  function sameCharStyle(a,b){
    return a.font===b.font&&a.weight===b.weight&&a.size===b.size&&a.color===b.color&&
      a.italic===b.italic&&a.underline===b.underline&&a.strike===b.strike&&a.tracking===b.tracking&&a.caps===b.caps&&a.script===b.script&&(a.baseline||0)===(b.baseline||0);
  }
  function normalizeRuns(runs,len,fallback){
    const base=defaultCharStyle(fallback);
    if(!len)return [];
    const out=[];
    for(const r of (runs||[])){
      const s=clamp(r.start,0,len),e=clamp(r.end,0,len);
      if(e<=s)continue;
      const st=defaultCharStyle({...base,...r});
      if(out.length&&out.at(-1).end===s&&sameCharStyle(out.at(-1),st))out.at(-1).end=e;
      else out.push({start:s,end:e,...st});
    }
    if(!out.length)return [{start:0,end:len,...base}];
    if(out[0].start>0)out.unshift({start:0,end:out[0].start,...base});
    if(out.at(-1).end<len)out.push({start:out.at(-1).end,end:len,...base});
    return out;
  }
  function migrateTextData(td){
    if(!td)return null;
    const text=String(td.text||"");
    const base=defaultCharStyle(td);
    const runs=normalizeRuns(td.runs,text.length,base);
    const fontDeps=[...new Set(runs.length?runs.map(r=>r.font):[base.font])];
    return {
      mode:td.mode||"paragraph",
      text,runs,fontDeps,
      x:Number(td.x)||0,y:Number(td.y)||0,w:Math.max(18,Number(td.w)||240),h:Math.max(24,Number(td.h)||base.size*1.6),
      align:td.align||"left",leading:Number(td.leading??125),
      warp:td.warp||"none",warpBend:Number(td.warpBend??50),
      direction:td.direction==="vertical"?"vertical":"horizontal",
      verticalLatinRotate:!!td.verticalLatinRotate,
      matrix:td.matrix?[...td.matrix]:undefined,
      missingFonts:Array.isArray(td.missingFonts)?[...td.missingFonts]:[],
      fontUsage:Array.isArray(td.fontUsage)?td.fontUsage.slice():[],
      psdText:!!td.psdText,
      ...base
    };
  }
  function cloneTextData(td){
    const m=migrateTextData(td);
    return m?{...m,runs:m.runs.map(r=>({...r})),fontDeps:[...m.fontDeps],matrix:m.matrix?[...m.matrix]:undefined,missingFonts:[...(m.missingFonts||[])],fontUsage:[...(m.fontUsage||[])]}:null;
  }
  function styleAt(td,idx){
    if(!td?.runs?.length)return defaultCharStyle(td);
    for(const r of td.runs)if(idx>=r.start&&idx<r.end)return r;
    return td.runs.at(-1);
  }
  function spliceTextRuns(td,oldText,newText,fallbackStyle,range){
    // 重复字符不能靠最长公共前缀推断插入处，优先使用 beforeinput 的真实选区。
    let pre=0,suf=0;
    if(range){
      pre=range.start;suf=oldText.length-range.end;
      if(range.start===range.end&&oldText.length>newText.length){
        if(range.kind?.endsWith("Backward"))pre=Math.max(0,pre+newText.length-oldText.length);
        else suf=Math.max(0,suf+newText.length-oldText.length);
      }
      if(pre+suf>newText.length||!newText.startsWith(oldText.slice(0,pre))||!newText.endsWith(oldText.slice(oldText.length-suf)))range=null;
    }
    if(!range){
      pre=0;suf=0;
      while(pre<oldText.length&&pre<newText.length&&oldText[pre]===newText[pre])pre++;
      while(suf<oldText.length-pre&&suf<newText.length-pre&&oldText[oldText.length-1-suf]===newText[newText.length-1-suf])suf++;
    }
    const delEnd=oldText.length-suf,insLen=newText.length-pre-suf;
    const insStyle=defaultCharStyle(fallbackStyle||styleAt(td,delEnd>pre?pre:Math.max(0,pre-1)));
    const next=[];
    for(const r of td.runs){
      if(r.end<=pre)next.push({...r});
      else if(r.start>=delEnd)next.push({...r,start:r.start+(insLen-(delEnd-pre)),end:r.end+(insLen-(delEnd-pre))});
      else{
        if(r.start<pre)next.push({...r,end:pre});
        if(r.end>delEnd)next.push({...r,start:pre+insLen,end:r.end+(insLen-(delEnd-pre))});
      }
    }
    if(insLen>0)next.push({start:pre,end:pre+insLen,...insStyle});
    next.sort((a,b)=>a.start-b.start);
    td.text=newText;
    td.runs=normalizeRuns(next,newText.length,insStyle);
    td.fontDeps=[...new Set(td.runs.length?td.runs.map(r=>r.font):[td.font])];
  }
  function applyRunsPatch(td,start,end,patch){
    const s=clamp(Math.min(start,end),0,td.text.length),e=clamp(Math.max(start,end),0,td.text.length);
    if(e<=s){Object.assign(td,patch);return}
    const next=[];
    for(const r of td.runs){
      if(r.end<=s||r.start>=e){next.push({...r});continue}
      if(r.start<s)next.push({...r,end:s});
      next.push({...r,start:Math.max(r.start,s),end:Math.min(r.end,e),...patch});
      if(r.end>e)next.push({...r,start:e});
    }
    td.runs=normalizeRuns(next,td.text.length,td);
    td.fontDeps=[...new Set(td.runs.map(r=>r.font))];
    // 若全选修改则同步根默认字段
    if(s===0&&e===td.text.length)Object.assign(td,patch);
  }
  function inspectRangeStyles(td,start,end,pending){
    const s=Math.min(start,end),e=Math.max(start,end);
    if(e<=s)return defaultCharStyle(pending||(s>0?styleAt(td,s-1):td.runs[0]||td));
    const hits=td.runs.filter(r=>r.end>s&&r.start<e);
    if(!hits.length)return defaultCharStyle(td);
    const keys=["font","weight","size","color","italic","underline","strike","tracking","caps","script","baseline"];
    const res={};
    for(const k of keys){
      const first=hits[0][k]?? (k==="baseline"?0:undefined);
      res[k]=hits.every(h=>h[k]===first)?first:MIXED;
    }
    return res;
  }

  let measureCanvas=makeCanvas(1,1),measureCtx=measureCanvas.getContext("2d");
  function fontString(st){
    return `${st.italic?"italic":"normal"} ${st.weight||"400"} ${st.size}px ${JSON.stringify(st.font)},"Pugua Sans","Microsoft YaHei",sans-serif`;
  }
  // 保留浏览器 textarea 的 UTF-16 索引，但组合音标、Emoji 和连字符序列不能拆行或插入光标。
  const typeGraphemes=typeof Intl.Segmenter==="function"?new Intl.Segmenter(undefined,{granularity:"grapheme"}):null;
  function layoutRichText(ctx,td){
    const m=migrateTextData(td),text=m.text,isPara=m.mode!=="point",maxW=Math.max(16,m.w-8);
    const lines=[],glyphs=[];
    let clusters=null;
    if(typeGraphemes&&/[\u200d\u{10000}-\u{10FFFF}]|\p{Mark}/u.test(text)){
      clusters=new Map();
      for(const {segment,index} of typeGraphemes.segment(text)){
        if(segment.length>1&&segment!=="\r\n")clusters.set(index,segment);
      }
    }
    const clusterAt=i=>clusters?.get(i)??String.fromCodePoint(text.codePointAt(i));
    if(m.direction==="vertical"){
      // 直排（仿 PS）：每列自上而下；段落框满一列后自动换到左侧新列，列顺序严格从右往左。
      // 中文与全角字符逐字正立；英文/数字默认按 PS 标准垂直罗马对齐旋转 90°（取消勾选“旋转英文”可改为正立逐字向下）。
      const maxColH=isPara?Math.max(24,m.h-8):Infinity;
      const rotateLatin=!!m.verticalLatinRotate;
      const isHalfwidth=ch=>ch!==" "&&/^[\u0000-\u024F\u2000-\u206F]+$/.test(ch);
      const rawCols=[[]];
      let col=rawCols[0],colH=0;
      const startCol=()=>{col=[];rawCols.push(col);colH=0};
      for(let i=0;i<text.length;){
        const ch=clusterAt(i),chLen=ch.length;
        if(ch==="\r"){i+=chLen;continue}
        if(ch==="\n"){
          col.push({start:i,end:i+chLen,ch:"\n",w:0,st:styleAt(m,i)});
          startCol();i+=chLen;continue;
        }
        const st=styleAt(m,i),glyph=st.caps?ch.toUpperCase():ch;
        const scale=(st.caps==="small"&&glyph!==ch?0.76:1)*(st.script?0.65:1);
        const face=scale===1?st:{...st,size:st.size*scale};
        ctx.font=fontString(face);
        const cw=Math.max(0.5,ctx.measureText(glyph).width);
        const rot=rotateLatin&&isHalfwidth(glyph);
        const tracking=Number(st.tracking)||0;
        const adv=Math.max(1,(rot?cw:st.size*(m.leading??125)/100)+tracking);
        // 段落直排：当前列放不下就另起一列（向左流动）；点文字不自动换列，由回车换列
        if(isPara&&colH+adv>maxColH+0.01&&col.some(g=>g.ch!=="\n"))startCol();
        col.push({start:i,end:i+chLen,ch:glyph,w:cw,adv,st,face,rot});
        colH+=adv;
        i+=chLen;
      }
      // 保留末尾空列，回车后插入点应移至新列。
      if(!rawCols.length)rawCols.push([]);
      const baseRight=m.x+m.w-4;
      let cursorX=baseRight,maxColW=0,maxColHUsed=0,overflow=false;
      for(let colIdx=0;colIdx<rawCols.length;colIdx++){
        const items=rawCols[colIdx];
        const visible=items.filter(g=>g.ch!=="\n");
        const maxSize=visible.length?Math.max(...visible.map(g=>g.st.size)):(items[0]?.st.size||m.size);
        const colW=Math.max(maxSize,...visible.filter(g=>g.rot).map(g=>g.st.size));
        const x=cursorX-colW;
        // 段落框宽度不足以容纳下一列时视为溢出（首列始终保留）
        if(isPara&&colIdx>0&&x<m.x+1){overflow=true;break}
        const useH=visible.reduce((sum,g)=>sum+g.adv,0);
        const anchor=m.align==="center"?.5:m.align==="right"?1:0;
        let y=m.y+4+anchor*Math.max(0,m.h-8-useH);
        const colRec={lineIdx:colIdx,y,h:colW,startX:x,width:colW,items:[],bottom:0,vertical:true};
        for(const g of items){
          const adv=g.adv||g.st.size*(m.leading??125)/100;
          if(g.ch==="\n"){
            const rec={...g,x,y,h:Math.max(1,adv),w:colW,baselineY:y+g.st.size*0.82,lineIdx:colIdx,vertical:true};
            colRec.items.push(rec);continue;
          }
          const rot=!!g.rot,visW=rot?g.st.size:g.w;
          const rec={...g,rot,x:x+(colW-visW)/2,y,w:visW,h:adv,baselineY:y+g.st.size*0.82,lineIdx:colIdx,vertical:true};
          colRec.items.push(rec);glyphs.push(rec);
          y+=adv;
        }
        colRec.bottom=y;colRec.x=colRec.startX=x;
        lines.push(colRec);
        maxColW=Math.max(maxColW,colW);maxColHUsed=Math.max(maxColHUsed,useH);
        cursorX=x-Math.max(2,(m.leading??125)/100*maxSize-colW);
      }
      const totalW=Math.max(0,baseRight-Math.min(...lines.map(l=>l.x)));
      return {lines,glyphs,totalH:maxColHUsed+16,maxLineW:totalW,overflow,visibleLines:lines.length,vertical:true};
    }
    const rawLines=[];
    let curLine=[],curW=0,i=0,prevFace=null,widths=null;
    const pushRaw=()=>{rawLines.push(curLine);curLine=[];curW=0};
    while(i<text.length){
      const ch=clusterAt(i),chLen=ch.length;
      if(ch==="\r"){i+=chLen;continue}
      if(ch==="\n"){
        curLine.push({start:i,end:i+chLen,ch:"\n",w:0,st:styleAt(m,i)});
        pushRaw();i+=chLen;continue;
      }
      const st=styleAt(m,i);
      const glyph=st.caps?ch.toUpperCase():ch;
      const scale=(st.caps==="small"&&glyph!==ch?0.76:1)*(st.script?0.65:1);
      const face=scale===1?st:{...st,size:st.size*scale};
      if(prevFace!==face){ctx.font=fontString(face);prevFace=face;widths=new Map()}
      if(!widths.has(glyph))widths.set(glyph,ctx.measureText(glyph).width);
      const cw=widths.get(glyph)+(st.tracking||0);
      if(isPara&&curLine.length&&curW+cw>maxW){
        // 先移走上一行结尾处未排完的拉丁单词；超长单词和中文仍可逐字换行。
        const word=/^[\p{Script=Latin}\p{Number}_'’]/u;
        if(word.test(ch)){
          let at=curLine.length;
          while(at>0&&word.test(curLine[at-1].ch))at--;
          if(at>0&&at<curLine.length){
            const tail=curLine.splice(at);pushRaw();
            curLine=tail;curW=tail.reduce((sum,g)=>sum+g.w,0);
          }
        }
        if(curW+cw>maxW)pushRaw();
      }
      curLine.push({start:i,end:i+chLen,ch:glyph,w:Math.max(0.5,cw),st,face});
      curW+=Math.max(0.5,cw);
      i+=chLen;
    }
    rawLines.push(curLine);

    let y=m.y+4,maxLineW=0;
    rawLines.forEach((items,lineIdx)=>{
      const visible=items.filter(g=>g.ch!=="\n");
      const maxSize=visible.length?Math.max(...visible.map(g=>g.st.size)):(items[0]?.st.size||m.size);
      const lh=maxSize*(m.leading??125)/100;
      const ascent=maxSize*0.82;
      const lineW=visible.reduce((s,g)=>s+g.w,0);
      const last=lineIdx===rawLines.length-1||items.at(-1)?.ch==="\n";
      if(isPara&&String(m.align).startsWith("justify")&&(!last||m.align==="justifyAll")&&visible.length>1){
        const extra=Math.max(0,maxW-lineW)/(visible.length-1);
        for(const g of visible.slice(0,-1))g.w+=extra;
      }
      maxLineW=Math.max(maxLineW,lineW);
      const align=last&&m.align==="justifyCenter"?"center":last&&m.align==="justifyRight"?"right":m.align;
      const startX=align==="center"?m.x+Math.max(4,(m.w-lineW)/2):align==="right"?m.x+m.w-4-lineW:m.x+4;
      let gx=startX;
      const baselineY=y+ascent;
      const lineRec={lineIdx,y,h:lh,baselineY,startX,width:lineW,items:[],bottom:y+maxSize};
      for(const g of items){
        const rec={...g,x:gx,y,h:lh,baselineY,lineIdx};
        lineRec.items.push(rec);
        glyphs.push(rec);
        if(g.ch!=="\n")gx+=g.w;
      }
      lines.push(lineRec);
      y+=lh;
    });
    const totalH=y-m.y+4;
    const firstHidden=isPara&&lines.find(line=>line.bottom>m.y+m.h);
    return {lines,glyphs,totalH,maxLineW,overflow:!!firstHidden,visibleLines:firstHidden?firstHidden.lineIdx:lines.length};
  }
  function localTextPaint(layer){
    return (layerPixels.worthwhile(W,H)||!!layerPixels.read(layer))&&!layer.backing&&!layer.smart&&localStyle(layer);
  }
  // Determine the affected strip from the laid-out glyphs, including newly
  // wrapped lines, baselines and marks extending beyond the nominal line box.
  function changedTypeRows(prev,next,top,bottom){
    const a=prev.glyphs,b=next.glyphs;
    const same=(g,h)=>{
      if(g.ch!==h.ch||g.x!==h.x||g.y!==h.y||g.w!==h.w||g.baselineY!==h.baselineY||
        (g.lineIdx<prev.visibleLines)!==(h.lineIdx<next.visibleLines))return false;
      if(g.ch==="\n")return true;
      const p=g.face,q=h.face;
      return p.size===q.size&&p.font===q.font&&p.weight===q.weight&&p.italic===q.italic&&
        p.color===q.color&&p.underline===q.underline&&p.strike===q.strike&&p.script===q.script&&
        g.st.baseline===h.st.baseline&&g.st.size===h.st.size;
    };
    let i=0,j=a.length,k=b.length;
    while(i<j&&i<k&&same(a[i],b[i]))i++;
    while(j>i&&k>i&&same(a[j-1],b[k-1])){j--;k--}
    let y=bottom,end=top;
    const add=(g,layout)=>{
      if(g.lineIdx>=layout.visibleLines||g.ch==="\n")return;
      const pad=2*g.st.size+Math.abs(g.st.baseline||0)+4;
      y=Math.min(y,Math.floor(g.baselineY-pad));end=Math.max(end,Math.ceil(g.baselineY+pad));
    };
    for(let t=i;t<j;t++)add(a[t],prev);
    for(let t=i;t<k;t++)add(b[t],next);
    return {top:Math.max(top,y),bottom:Math.min(bottom,end)};
  }
  function textPaintContext(layer,m,layout,warped,live){
    if(!localTextPaint(layer)){
      alphaBoundsCache.delete(layer.canvas);
      const ctx=layer.ctx;ctx.clearRect(0,0,W,H);ctx.save();return ctx;
    }
    // Paragraph glyphs are clipped to the text frame. Point type can extend
    // beyond its nominal box, particularly in an imported PSD with mixed fonts.
    let x0=m.x,y0=m.y,x1=m.x+m.w,y1=m.y+m.h;
    if(warped){
      const extra=(m.h+20)*.35+12;
      x0-=12;x1+=12;y0-=extra;y1+=extra;
    }else if(m.mode==="point"){
      for(const g of layout.glyphs){
        if(g.ch==="\n"||g.lineIdx>=layout.visibleLines)continue;
        const pad=2*g.face.size+Math.abs(g.st.baseline||0)+2;
        x0=Math.min(x0,g.x-pad);x1=Math.max(x1,g.x+g.w+pad);
        y0=Math.min(y0,g.y-pad);y1=Math.max(y1,(g.baselineY??g.y)+pad);
      }
    }
    const b=textBoxBounds({x:x0,y:y0,w:x1-x0,h:y1-y0,matrix:m.matrix});
    const x=clamp(Math.floor(b.x)-2,0,W-1),y=clamp(Math.floor(b.y)-2,0,H-1);
    const w=clamp(Math.ceil(b.x+b.w)+2-x,1,W-x),h=clamp(Math.ceil(b.y+b.h)+2-y,1,H-y);
    const old=layerPixels.read(layer);
    const incremental=live&&!warped&&!layout.vertical&&!m.matrix&&m.mode==="paragraph"&&!hasAnyFX(layer.fx)&&
      !layer.clipped&&!document.fonts?.status?.startsWith("loading");
    const sameBox=incremental&&old?.editing&&old.x===x&&old.y===y&&old.canvas.width===w&&old.canvas.height===h&&
      old.editing.x===m.x&&old.editing.y===m.y&&old.editing.w===m.w&&old.editing.h===m.h;
    const canvas=sameBox?old.canvas:makeCanvas(w,h),ctx=canvas.getContext("2d");
    const region=layerPixels.patch(canvas,x,y,W,H);
    // Only the current input session owns this scratch surface. Any snapshot,
    // document switch or committed edit freezes it before it can be shared.
    if(incremental)region.editing={x:m.x,y:m.y,w:m.w,h:m.h,layout};
    layerPixels.attach(layer,region);
    ctx.save();ctx.translate(-x,-y);
    if(sameBox){
      const rows=changedTypeRows(old.editing.layout,layout,y,y+h);
      const height=Math.max(0,rows.bottom-rows.top);
      layout.repaint={x,y:rows.top,w,h:height};
      ctx.beginPath();ctx.rect(x,rows.top,w,height);ctx.clip();
      ctx.clearRect(x,rows.top,w,height);
    }
    return ctx;
  }
  function drawTextToLayer(layer,td,live=false){
    const m=migrateTextData(td);
    if(td&&!td.runs){Object.assign(td,m)}
    if(m.font&&builtinWebFontDef(m.font))ensureBuiltinFont(m.font,m.weight);
    for(const r of (m.runs||[]))if(r?.font&&builtinWebFontDef(r.font))ensureBuiltinFont(r.font,r.weight??m.weight);
    // 绘制、插入点和文字框共用 td 的坐标。输入法预编辑时上一帧可能完全透明，不能拿它定位。
    const layout=layoutRichText(measureCtx,m);
    if(m.mode==="point"&&!m.psdText&&!m.missingFonts?.length){
      // 先测量，再围绕原对齐点定框。绘制、命中测试和插入点必须用同一帧的坐标。
      const anchor=m.align==="center"?.5:m.align==="right"?1:0;
      const w=Math.max(60,Math.ceil(layout.maxLineW+12));
      const h=Math.max(m.size*1.4,Math.ceil(layout.totalH));
      const x=m.x+(m.w-w)*(layout.vertical?1:anchor);
      const y=m.y+(m.h-h)*(layout.vertical?anchor:0);
      if(!layout.vertical){
        for(const line of layout.lines){
          const next=x+(anchor===1?w-line.width-4:anchor===.5?(w-line.width)/2:4);
          const dx=next-line.startX;line.startX=next;
          for(const g of line.items)g.x+=dx;
        }
      }else{
        for(const col of layout.lines){
          const dy=y+4+anchor*(h-8-(col.bottom-col.y))-col.y;
          col.y+=dy;col.bottom+=dy;
          for(const g of col.items){g.y+=dy;g.baselineY+=dy}
        }
      }
      Object.assign(td,{x,y,w,h});Object.assign(m,{x,y,w,h});
    }
    const warped=m.warp&&m.warp!=="none"&&Number(m.warpBend)!==0;
    const ctx=textPaintContext(layer,m,layout,warped,live);
    if(m.matrix)ctx.transform(...m.matrix);
    if(!warped)clipParagraph(ctx,m);
    ctx.textBaseline="alphabetic";
    ctx.textAlign="left";
    let lastFace=null;
    const paintGlyph=(c,g,ox=0,oy=0)=>{
      const st=g.face;
      if(st!==lastFace){lastFace=st;c.font=fontString(st);c.fillStyle=st.color}
      if(g.rot){
        const cx=g.x+g.w/2+ox;
        const bx=cx-st.size*0.30-(g.st.baseline||0)*0.6;
        c.save();c.translate(bx,g.y+oy);c.rotate(Math.PI/2);
        c.fillText(g.ch,0,0);
        const lw=Math.max(1,st.size*0.06);
        if(st.underline)c.fillRect(0,Math.max(1,st.size*0.08),g.glyphW||g.h,lw);
        if(st.strike)c.fillRect(0,-st.size*0.28,g.glyphW||g.h,lw);
        c.restore();
        return;
      }
      const base=g.baselineY+(g.st.baseline||0)+g.st.size*(st.script==="super"?-0.29:st.script==="sub"?0.14:0)+oy;
      c.fillText(g.ch,g.x+ox,base);
      if(st.underline)c.fillRect(g.x+ox,base+Math.max(1,st.size*0.08),g.w,Math.max(1,st.size*0.06));
      if(st.strike)c.fillRect(g.x+ox,base-st.size*0.28,g.w,Math.max(1,st.size*0.06));
    };
    if(warped){
      // 文字变形：先把文字栅格化到临时画布，再按列切片做弧形/凸起/波浪/旗帜弯曲
      const boxX=Math.floor(m.x-10),boxY=Math.floor(m.y-10);
      const bw=Math.max(8,Math.ceil(m.w+20)),bh=Math.max(8,Math.ceil(m.h+20));
      const tmp=makeCanvas(bw,bh),tc=tmp.getContext("2d");
      tc.translate(-boxX,-boxY);clipParagraph(tc,m);tc.translate(boxX,boxY);
      tc.textBaseline="alphabetic";tc.textAlign="left";
      for(const g of layout.glyphs){
        if(g.lineIdx>=layout.visibleLines||g.ch==="\n")continue;
        paintGlyph(tc,g,-boxX,-boxY);
      }
      const bend=clamp((m.warpBend??50)/100,-1,1),amp=bh*0.24*bend;
      const warp=m.warp;
      for(let sx=0;sx<bw;sx++){
        const u=bw>1?sx/(bw-1):0,mid=1-Math.pow(2*u-1,2);
        let dy=0,dh=bh;
        if(warp==="arc")dy=-amp*Math.sin(Math.PI*u)*1.4;
        else if(warp==="rise"||warp==="bulge"){dh=bh*(1+0.32*bend*mid);dy=-(dh-bh)/2}
        else if(warp==="wave")dy=Math.sin(u*Math.PI*2)*amp*0.8;
        else if(warp==="flag")dy=Math.sin(u*Math.PI*3)*amp*0.8*(0.4+0.6*u);
        ctx.drawImage(tmp,sx,0,1,bh,boxX+sx,boxY+dy,1,dh);
      }
      ctx.restore();
      return layout;
    }
    for(const g of layout.glyphs){
      if(g.lineIdx>=layout.visibleLines)break;
      if(g.ch==="\n")continue;
      if(layout.repaint){
        const r=layout.repaint,pad=2*g.st.size+Math.abs(g.st.baseline||0)+4;
        if(!r.h||g.baselineY+pad<r.y||g.baselineY-pad>r.y+r.h)continue;
      }
      paintGlyph(ctx,g);
    }
    ctx.restore();
    return layout;
  }

  function caretCoords(layout,td,idx){
    const line=layout.lines.find(l=>l.items.some(g=>g.start===idx||g.start<idx&&idx<g.end))||layout.lines.at(-1);
    const next=line?.items.find(g=>g.start>=idx);
    if(layout.vertical){
      return {x:line?line.x+line.h/2:td.x+td.w-4,y:next?.y??line?.bottom??td.y+4,
        h:line?.h||td.size,vertical:true};
    }
    const last=line?.items.at(-1);
    const x=next?.x??(last?last.x+last.w:line?.startX??td.x+4);
    return {x,y:line?.y??td.y+4,h:line?.h||td.size,baselineY:line?.baselineY??td.y+td.size};
  }
  function hitTextLine(layout,pt){
    if(!layout?.lines?.length)return null;
    let line=layout.lines[0],best=Infinity;
    for(const l of layout.lines){
      if(!layout.vertical){if(pt.y>=l.y)line=l;continue}
      if(pt.x>=l.x&&pt.x<=l.x+l.h)return l;
      const d=Math.abs(pt.x-(l.x+l.h/2));
      if(d<best){best=d;line=l}
    }
    return line;
  }
  function hitTestTextIndex(layout,td,localPt){
    const line=hitTextLine(layout,localPt);
    if(!line)return 0;
    for(const g of line.items){
      if(g.ch==="\n"||(layout.vertical?localPt.y<g.y+g.h/2:localPt.x<g.x+g.w/2))return g.start;
    }
    const last=line.items.at(-1);
    return !last?td.text.length:last.ch==="\n"?last.start:last.end;
  }
  // PointerEvent.detail 在 Edge 的 pointerdown 上恒为 0，按同一位置的连续点击计数。
  function selectTypeAt(e,local){
    const te=textEdit,txt=te.td.text,layout=te.layout||layoutRichText(measureCtx,te.td);
    const idx=hitTestTextIndex(layout,te.td,local),prev=te.tap;
    const repeat=!e.shiftKey&&prev&&prev.kind===e.pointerType&&e.timeStamp-prev.time<460&&
      Math.hypot(e.clientX-prev.x,e.clientY-prev.y)<(e.pointerType==="touch"?14:5);
    const count=repeat?prev.count%5+1:1;
    te.tap=e.shiftKey?null:{time:e.timeStamp,x:e.clientX,y:e.clientY,kind:e.pointerType,count};
    if(count===1){
      if(!e.shiftKey)te.selStart=idx;
      te.selEnd=idx;
      action={type:"text-select",anchor:te.selStart};return;
    }
    if(count===5){te.selStart=0;te.selEnd=txt.length;return}
    const items=hitTextLine(layout,local)?.items||[];
    const hit=items.find(g=>layout.vertical?local.y<g.y+g.h:local.x<g.x+g.w)||items.at(-1);
    const pos=hit?.start??idx;
    if(count===4){
      te.selStart=pos?txt.lastIndexOf("\n",pos-1)+1:0;
      const end=txt.indexOf("\n",pos);te.selEnd=end<0?txt.length:end;return;
    }
    if(count===3){
      const last=items.at(-1);
      te.selStart=items[0]?.start??idx;
      te.selEnd=last?.ch==="\n"?last.start:last?.end??idx;return;
    }
    if(typeof Intl.Segmenter==="function"){
      const seg=new Intl.Segmenter(undefined,{granularity:"word"}).segment(txt).containing?.(pos);
      if(seg){te.selStart=seg.index;te.selEnd=seg.index+seg.segment.length;return}
    }
    let ws=pos,we=pos;
    while(ws>0&&/[\w\u4e00-\u9fa5]/.test(txt[ws-1]))ws--;
    while(we<txt.length&&/[\w\u4e00-\u9fa5]/.test(txt[we]))we++;
    te.selStart=ws;te.selEnd=ws===we?hit?.end??we:we;
  }
  function clipParagraph(ctx,td){
    if(td.mode==="point")return;
    ctx.beginPath();ctx.rect(td.x,td.y,td.w,td.h);ctx.clip();
  }
  function frameLayer(){
    if(tool!=="move"||!toolOpts.showTransform||selection?.mask)return null;
    const l=activeLayer();
    return !xform&&!editingMask&&l?.textData&&l.visible&&!l.lockPos&&targets().length===1?l:null;
  }
  function protectText(mask=editingMask,acceptSmart=false){
    const l=activeLayer();if(mask&&l?.mask)return false;
    if(l?.pixelLock){toast("图像像素已锁定，请先解锁");return true}
    if(l?.smart&&!acceptSmart){toast("请先编辑智能对象内容或栅格化智能对象");return true}
    if(l?.shapeData&&!l.smart){toast("请先在图层菜单中选择「栅格化形状」");return true}
    if(!l?.textData)return false;
    toast("请先在图层菜单中选择「栅格化文字」，再编辑像素");return true;
  }
  function getTextEditHandles(td,rotate=false){
    const x=td.x,y=td.y,w=td.w,h=td.h,m=new DOMMatrix(td.matrix);
    const pt=(lx,ly)=>{const p=m.transformPoint({x:lx,y:ly});return {x:p.x,y:p.y}};
    return [
      {id:"nw",...pt(x,y)},{id:"n",...pt(x+w/2,y)},{id:"ne",...pt(x+w,y)},
      {id:"e",...pt(x+w,y+h/2)},{id:"se",...pt(x+w,y+h)},{id:"s",...pt(x+w/2,y+h)},
      {id:"sw",...pt(x,y+h)},{id:"w",...pt(x,y+h/2)},
      ...(rotate?[{id:"rot",...pt(x+w/2,y-26/(zoom*(Math.hypot(m.c,m.d)||1)))}]:[])
    ];
  }
  function textHandleAt(pt,radius){
    const td=textEdit?.td||frameLayer()?.textData;
    if(!td||xform)return null;
    let best=null,d=radius/zoom;
    // 缩小时一行文字可能比触摸命中半径还窄，框内保留插入光标的区域。
    if(textEdit&&Math.min(td.w,td.h)<d*3){
      const p=new DOMMatrix(td.matrix).inverse().transformPoint(pt);
      const margin=Math.min(4/zoom,td.w*.2,td.h*.2);
      if(p.x>td.x+margin&&p.x<td.x+td.w-margin&&p.y>td.y+margin&&p.y<td.y+td.h-margin)return null;
    }
    for(const h of getTextEditHandles(td)){
      const dist=Math.hypot(h.x-pt.x,h.y-pt.y);
      if(dist<d){best=h;d=dist}
    }
    return best;
  }
  function cancelTextResize(){
    if(!action?.type.startsWith("text-resize-"))return false;
    const {layer,start}=action;action=null;
    if(layer){layer.textData=start;drawTextToLayer(layer,start);render()}
    else if(textEdit){textEdit.td=start;syncTextEditLive()}
    return true;
  }
  function drawTextEditOverlay(){
    if(!textEdit)return;
    const td=textEdit.td,layout=textEdit.layout||layoutRichText(measureCtx,td);
    octx.save();
    if(td.matrix)octx.transform(...td.matrix);
    // 选区高亮矩形
    octx.save();clipParagraph(octx,td);
    const s=Math.min(textEdit.selStart,textEdit.selEnd),e=Math.max(textEdit.selStart,textEdit.selEnd);
    if(e>s){
      octx.fillStyle="rgba(37,99,235,0.28)";
      for(const g of layout.glyphs){
        if(g.end>s&&g.start<e&&g.ch!=="\n"){
          octx.fillRect(g.x,g.y,g.w,g.h);
        }
      }
    }
    // 文本框虚线边框 + 溢出指示
    octx.restore();
    octx.strokeStyle="#2563eb";octx.lineWidth=Math.max(1,1.4/zoom);octx.setLineDash([5/zoom,4/zoom]);
    octx.strokeRect(td.x,td.y,td.w,td.h);octx.setLineDash([]);
    if(layout.overflow){
      const bx=td.x+td.w-20/zoom,by=td.y+td.h-20/zoom,bs=12/zoom;
      octx.fillStyle="#ef4444";octx.fillRect(bx,by,bs,bs);
      octx.strokeStyle="#fff";octx.lineWidth=1.5/zoom;
      octx.beginPath();octx.moveTo(bx+bs*0.2,by+bs*0.5);octx.lineTo(bx+bs*0.8,by+bs*0.5);
      octx.moveTo(bx+bs*0.5,by+bs*0.2);octx.lineTo(bx+bs*0.5,by+bs*0.8);octx.stroke();
    }
    // 插入光标（闪烁）
    if((s===e&&textEdit.caretOn)||textEdit.composing){
      clipParagraph(octx,td);
      const cp=caretCoords(layout,td,textEdit.selEnd);
      octx.strokeStyle=textEdit.composing?"#f59e0b":"#1c5bdc";
      octx.lineWidth=Math.max(1.5,2/zoom);
      octx.beginPath();
      if(cp.vertical){octx.moveTo(cp.x-cp.h/2,cp.y);octx.lineTo(cp.x+cp.h/2,cp.y)}
      else{octx.moveTo(cp.x,cp.y+2);octx.lineTo(cp.x,cp.y+cp.h-2)}
      octx.stroke();
    }
    octx.restore();
    // 8 个控制点（屏幕空间一致大小）
    const hs=getTextEditHandles(td),r=4.5/zoom;
    octx.save();
    for(const h of hs){
      octx.fillStyle="#fff";octx.strokeStyle="#2563eb";octx.lineWidth=1.5/zoom;
      octx.fillRect(h.x-r,h.y-r,r*2,r*2);octx.strokeRect(h.x-r,h.y-r,r*2,r*2);
    }
    octx.restore();
  }

  let caretBlinkTimer=0;
  function keepTextFocus(){if(!textEdit)return;const ta=textEdit.textarea;if(document.activeElement===ta||isCoarse())return;try{ta.focus({preventScroll:true})}catch{ta.focus()}}
  function focusTextInput(ta){
    if(!textEdit||textEdit.textarea!==ta)return false;
    try{ta.focus({preventScroll:true})}catch{ta.focus()}
    return document.activeElement===ta;
  }
  // 任务栏只在编辑文字或单独选中可编辑文字图层时出现。固定位置使用工作区相对坐标。
  const taskBarKey="ca.ps.textTaskBar";
  let textFloatHidden=false,textFloatPin=null,textFloatOffset=null,textFloatTarget=null;
  try{
    const pref=JSON.parse(localStorage.getItem(taskBarKey)||"{}");
    textFloatHidden=pref.hidden===true;
    if(Number.isFinite(pref.pin?.x)&&Number.isFinite(pref.pin?.y))textFloatPin=pref.pin;
  }catch{}
  function saveTextFloat(){
    try{localStorage.setItem(taskBarKey,JSON.stringify({hidden:textFloatHidden,pin:textFloatPin}))}catch{}
  }
  function setTextFloatHidden(hidden){
    textFloatHidden=hidden;saveTextFloat();syncProperties();
  }
  function floatTypeTarget(fromInspector=false){
    if(!docs.length||editingMask||xform)return null;
    if(textEdit)return textEdit.td;
    const l=activeLayer();
    return (fromInspector||tool==="move"||tool==="text")&&!multi.size&&(fromInspector||!selection)&&l?.textData&&l.visible&&!l.locked&&!hiddenParent(l)&&!ancestorMatches(l,g=>g.locked)?l.textData:null;
  }
  function positionTextFloat(){
    const td=textFloatHidden?null:floatTypeTarget();
    if(textFloatTarget!==td){
      textFloatOffset=null;textFloatTarget=td;
      if(textFloat.contains(textMoreAnchor))closeTextMorePop();
    }
    if(!td){textFloat.hidden=true;return}
    textFloat.hidden=false;
    const tb=textBoxBounds(td),vr=canvasArea.getBoundingClientRect(),vv=window.visualViewport;
    const ox=showRulers?24:6,oy=Math.max(ox,(vv?.offsetTop||0)-vr.top+6);
    const fw=textFloat.offsetWidth,fh=textFloat.offsetHeight;
    const maxY=Math.max(oy,Math.min(vr.height-12,(vv?.height||innerHeight)+(vv?.offsetTop||0)-vr.top-8)-fh);
    const pos=textFloatPin||textFloatOffset;
    const cx=panX+(tb.x+tb.w/2)*zoom;
    const below=panY+(tb.y+tb.h)*zoom+12,above=panY+tb.y*zoom-fh-12;
    const top=below<=maxY||above<oy&&below-maxY<oy-above?below:above;
    const left=clamp(pos?.x??cx-fw/2,ox,Math.max(ox,vr.width-fw-12));
    textFloat.style.setProperty("left",Math.round(left)+"px","important");
    textFloat.style.setProperty("top",Math.round(clamp(pos?.y??top,oy,maxY))+"px","important");
  }
  function syncFloatType(td,st){
    if(textFloat.hidden)return;
    const font=$("ps-tf-font"),size=$("ps-tf-size"),color=$("ps-tf-color");
    const family=st.font===MIXED?"混合":st.font;
    if(font.textContent!==family)font.textContent=family;
    if(document.activeElement!==size){
      size.value=st.size===MIXED?"":st.size;size.placeholder=st.size===MIXED?"混合":"";
    }
    if(st.color!==MIXED&&st.color!==color.value)color.value=st.color;
    color.classList.toggle("is-mixed",st.color===MIXED);
    for(const b of textFloat.querySelectorAll("[data-tf-align]"))b.setAttribute("aria-pressed",String(b.dataset.tfAlign===td.align));
  }
  function floatTypePatch(patch,preview=false,fromInspector=false){
    const td=floatTypeTarget(fromInspector);
    if(!td)return;
    if(textEdit){applyStyleToTextEdit(patch);return}
    const chars={...patch};
    for(const k of ["align","leading","verticalLatinRotate"]){
      if(k in chars){td[k]=chars[k];delete chars[k]}
    }
    if(Object.keys(chars).length)applyRunsPatch(td,0,td.text.length,chars);
    drawTextToLayer(activeLayer(),td);
    if(preview){render();syncProperties()}else changed("文字属性");
  }
  function positionTextEditor(){
    if(!textEdit)return;
    const td=textEdit.td;
    const origin=new DOMMatrix(td.matrix).transformPoint({x:td.x,y:td.y});
    const left=panX+origin.x*zoom,top=panY+origin.y*zoom;
    const w=Math.max(18,td.w*zoom),h=Math.max(24,td.h*zoom);
    Object.assign(textEdit.el.style,{left:left+"px",top:top+"px",width:w+"px",height:h+"px"});
    const m=td.matrix;
    textEdit.el.style.transform=m?`matrix(${m.slice(0,4).join(",")},0,0)`:"";
    positionTextFloat();
    drawOverlay();
  }
  function syncTextToolbars(){
    if(!textEdit)return;
    const step=textEdit.steps?.[textEdit.step];
    if(step&&!textEdit.composing){
      if(step.start!==textEdit.selStart||step.end!==textEdit.selEnd)step.reason="";
      step.start=textEdit.selStart;step.end=textEdit.selEnd;
    }
    syncProperties();
  }
  function syncTypeOptions(td,st){
    toolOpts.textLeading=td.leading;toolOpts.textAlign=td.align;
    for(const b of optsBar.querySelectorAll("[data-talign]"))b.setAttribute("aria-pressed",String(b.dataset.talign===toolOpts.textAlign));
    const setVal=(sel,v,isMix)=>{const el=optsBar.querySelector(sel);if(!el)return;if(isMix){el.value="";el.placeholder="混合"}else{el.value=v;el.placeholder=""}};
    if(st.font!==MIXED)toolOpts.textFont=st.font;
    if(st.weight!==MIXED)toolOpts.textWeight=normalizeTextWeight(st.font===MIXED?toolOpts.textFont:st.font,st.weight);
    if(st.size!==MIXED)toolOpts.textSize=st.size;
    if(st.color!==MIXED)toolOpts.textColor=st.color;
    if(st.italic!==MIXED)toolOpts.textItalic=st.italic;
    if(st.underline!==MIXED)toolOpts.textUnderline=st.underline;
    if(st.strike!==MIXED)toolOpts.textStrike=st.strike;
    if(st.tracking!==MIXED)toolOpts.textTracking=st.tracking;
    const fbl=$("ps-font-pick-label");if(fbl)fbl.textContent=st.font===MIXED?"混合字体":st.font;
    setVal('[data-opt="textSize"]',st.size,st.size===MIXED);
    setVal('[data-opt="textTracking"]',st.tracking,st.tracking===MIXED);
    setVal('[data-opt="textLeading"]',toolOpts.textLeading,false);
    const cInp=optsBar.querySelector('[data-opt="textColor"]');if(cInp&&st.color!==MIXED)cInp.value=st.color;
    const wSel=optsBar.querySelector('[data-opt="textWeight"]');
    if(wSel){
      fillWeightSelect(wSel,st.font===MIXED?toolOpts.textFont:st.font,st.weight===MIXED?toolOpts.textWeight:st.weight);
      if(st.weight===MIXED)wSel.value="";
    }
    const iChk=optsBar.querySelector('[data-opt="textItalic"]');if(iChk)iChk.checked=st.italic===true;
    const uChk=optsBar.querySelector('[data-opt="textUnderline"]');if(uChk)uChk.checked=st.underline===true;
    const sChk=optsBar.querySelector('[data-opt="textStrike"]');if(sChk)sChk.checked=st.strike===true;
  }
  function textEditSurface(){
    const canvas=makeCanvas(W,H);
    return {canvas,ctx:canvas.getContext("2d")};
  }
  function alignPsdTextEdit(layer,td){
    if(!td.psdText||layer.textPreviewRaster===false)return null;
    // 仅进入编辑时用原始像素校准副本。只比较真实墨迹，不把空层的占位框当锚点。
    const orig=layerPixels.read(layer);
    const anchor=orig?layerPixels.bounds(orig,findContentBounds,true):findContentBounds(layer.canvas,true);
    if(!anchor)return null;
    const preview=textEditSurface();
    drawTextToLayer(preview,td);
    const p=layerPixels.read(preview);
    const ink=p?layerPixels.bounds(p,findContentBounds,true):findContentBounds(preview.canvas,true);
    if(ink){
      const dx=anchor.x-ink.x,dy=anchor.y-ink.y;
      // 两个包围盒均在画布空间。已有矩阵时只调整平移，避免再次缩放或旋转差值。
      if(td.matrix){td.matrix[4]+=dx;td.matrix[5]+=dy}
      else{td.x+=dx;td.y+=dy}
    }
    return p?null:preview;
  }
  function restoreEditingLayer(te){
    const {region,...props}=te.original;
    Object.assign(te.layer,props);
    if(region)layerPixels.attach(te.layer,region);
  }
  function textPaintDamage(te,old){
    const next=layerPixels.read(te.layer);
    if(!old||!next)return null;
    return moveDamage([{region:old},{region:next}],0,0);
  }
  function textEditUnchanged(te){
    return te.original&&!("fx" in te.original)&&te.td.text===te.original.textData.text&&JSON.stringify(te.td)===te.startKey;
  }
  // 一次文字编辑拥有自己的撤销链，画布历史只保存最终确认的结果。
  // 浏览器原生 textarea 的历史只保存纯文本，无法恢复字符样式和段落框。
  function rememberTypeState(reason=""){
    const te=textEdit;
    if(!te||te.restoring||te.composing||fontHoverPrev||action?.type.startsWith("text-resize-"))return;
    const steps=te.steps,prev=steps[te.step],data=JSON.stringify(te.td);
    const fx=te.editFX?te.layer.fx:null;
    if(prev&&prev.data===data&&prev.fx===fx)return;
    const at=performance.now(),step={data,fx,at,reason,start:te.selStart,end:te.selEnd};
    const group=reason&&prev?.reason===reason&&at-prev.at<900&&
      (!te.beforeInput||te.beforeInput.start===te.beforeInput.end&&te.beforeInput.start===prev.end);
    steps.splice(group?te.step:te.step+1);
    steps.push(step);
    if(steps.length>60)steps.shift();
    te.step=steps.length-1;syncHistoryButtons();
  }
  function restoreTypeState(direction){
    const te=textEdit,step=te?.steps[te.step+direction];
    if(!step||te.composing)return;
    te.restoring=true;
    try{
      te.step+=direction;step.reason="";
      delete te.td.matrix;Object.assign(te.td,JSON.parse(step.data));
      te.pendingStyle=te.tap=te.beforeInput=null;te.caretOn=true;
      if(te.editFX||step.fx){
        te.layer.fx=step.fx||te.initialFX;te.editFX=!!step.fx;
        if(te.original){
          if(step.fx)te.original.fx=te.initialFX;
          else delete te.original.fx;
        }
      }
      te.textarea.value=te.td.text;
      te.textarea.setSelectionRange(te.selStart=step.start,te.selEnd=step.end);
      toolOpts.textWarp=te.td.warp;toolOpts.textWarpBend=te.td.warpBend;
      toolOpts.textDir=te.td.direction;toolOpts.textVerticalLatin=te.td.verticalLatinRotate;
      closeTextMorePop();syncTextEditLive();syncTextToolbars();
    }finally{te.restoring=false;syncHistoryButtons()}
  }
  function typeInputRange(ta,kind){
    return {start:ta.selectionStart,end:ta.selectionEnd,kind};
  }
  function syncTextEditLive(reason="",live=false){
    if(!textEdit)return;
    const te=textEdit,old=layerPixels.read(te.layer);
    if(textEditUnchanged(te)){
      restoreEditingLayer(te);
      te.layout=layoutRichText(measureCtx,te.td);
    }else{
      // 编辑预览不能覆盖原画布：缺失字体、取消输入时无法靠重新排字还原 PSD 字形。
      if(te.original&&!localTextPaint(te.layer))Object.assign(te.layer,te.preview??=textEditSurface());
      te.layout=drawTextToLayer(te.layer,te.td,live);
    }
    if(action?.type.startsWith("text-resize-"))syncProperties();
    else rememberTypeState(reason);
    if(te.layout.repaint?.h===0)drawOverlay();
    else render(te.layout.repaint||textPaintDamage(te,old));
    positionTextEditor();
  }
  function applyStyleToTextEdit(patch,commitPref=true){
    if(!textEdit)return;
    const need=[];
    if(patch.font&&builtinWebFontDef(patch.font)){
      const n=builtinFontNeedsDownload(patch.font,patch.weight??textEdit.td?.weight??toolOpts.textWeight);
      if(n)need.push(n);
    }
    if(patch.weight!==undefined){
      const f=patch.font??textEdit.td?.font??toolOpts.textFont;
      const n=builtinFontNeedsDownload(f,patch.weight);
      if(n&&!need.some(x=>x.family===n.family&&x.weight===n.weight))need.push(n);
    }
    const pending=need.filter(n=>n.family!==DEFAULT_TEXT_FONT);
    if(pending.length)need.forEach(n=>{if(n.family===DEFAULT_TEXT_FONT)preloadDefaultFont()});
    if(pending.length){
      const owner=textEdit,{selStart,selEnd}=owner;
      ensureBuiltinFont(pending[0].family,pending[0].weight,true).then(ok=>{
        if(textEdit!==owner||owner.selStart!==selStart||owner.selEnd!==selEnd)return;
        if(ok)applyStyleToTextEdit(patch,commitPref);
        else{try{syncTextToolbars()}catch{}}
      });
      return;
    }
    if(need.some(n=>n.family===DEFAULT_TEXT_FONT))preloadDefaultFont();
    if(patch.font&&builtinWebFontDef(patch.font))ensureBuiltinFont(patch.font,patch.weight??textEdit.td?.weight??toolOpts.textWeight,true);
    if(patch.weight!==undefined){
      const f=patch.font??textEdit.td?.font??toolOpts.textFont;
      if(builtinWebFontDef(f))ensureBuiltinFont(f,patch.weight,true);
    }
    const td=textEdit.td,s=textEdit.selStart,e=textEdit.selEnd;
    if(patch.align!==undefined)td.align=patch.align;
    if(patch.verticalLatinRotate!==undefined)td.verticalLatinRotate=patch.verticalLatinRotate;
    if(patch.leading!==undefined)td.leading=patch.leading;
    const charKeys=["font","weight","size","color","italic","underline","strike","tracking","caps","script","baseline"];
    if(patch.warp!==undefined)td.warp=patch.warp;
    if(patch.warpBend!==undefined)td.warpBend=patch.warpBend;
    const charPatch={};
    for(const k of charKeys)if(patch[k]!==undefined)charPatch[k]=patch[k];
    if(Object.keys(charPatch).length){
      if(e!==s){
        applyRunsPatch(td,s,e,charPatch);
      }else{
        textEdit.pendingStyle={...inspectRangeStyles(td,s,e,textEdit.pendingStyle),...charPatch};
        if(!td.text.length)Object.assign(td,charPatch);
      }
    }
    const field=Object.keys(patch).join(",");
    syncTextEditLive(["size","leading","tracking","color","warp,warpBend","baseline"].includes(field)?field:"");
    if(commitPref)syncTextToolbars();
  }
  const TEXT_STYLE_PRESETS={
    title:{label:"大标题",size:64,weight:"700",color:"#ffffff",tracking:0,leading:125,fx:null},
    sub:{label:"副标题",size:28,weight:"500",color:"#e5e7eb",tracking:2,leading:130,fx:null},
    caption:{label:"正文说明",size:16,weight:"400",color:"#cbd5e1",tracking:0,leading:150,fx:null},
    neon:{label:"霓虹标题",size:44,weight:"700",color:"#ffffff",tracking:4,leading:120,fx:{glow:{on:true,color:"#38bdf8",opacity:92,size:28},shadow:{on:true,color:"#0ea5e9",opacity:65,angle:0,dist:0,spread:0,size:16}}},
    outline:{label:"粗描边字",size:56,weight:"900",color:"#ffffff",tracking:1,leading:120,fx:{stroke:{on:true,color:"#111827",size:4,pos:"outside",opacity:100}}}
  };
  function applyTextLayerFX(l,fxDef){
    const fx=normalizeFX(l.fx);
    if(fxDef.glow){fx.outerGlow={...fx.outerGlow,...fxDef.glow}}
    if(fxDef.shadow){fx.dropShadows=[{on:true,color:"#0a1938",opacity:55,angle:120,dist:8,spread:0,size:14,...fxDef.shadow}];fx.dropShadow=fx.dropShadows[0]}
    if(fxDef.stroke){fx.strokes=[{on:false,size:4,pos:"outside",color:"#ffffff",opacity:100,...fxDef.stroke}];fx.stroke=fx.strokes[0]}
    l.fx=fx;
  }
  function applyTextStylePreset(key){
    const pr=TEXT_STYLE_PRESETS[key];if(!pr)return;
    if(textEdit)textEdit.pendingStyle=null;
    toolOpts.textSize=pr.size;toolOpts.textWeight=normalizeTextWeight(toolOpts.textFont,pr.weight);toolOpts.textColor=pr.color;toolOpts.textTracking=pr.tracking;toolOpts.textLeading=pr.leading;
    if(textEdit){
      const {td,selStart,selEnd}=textEdit;
      const partial=selStart!==selEnd&&(selStart>0||selEnd<td.text.length);
      if(partial)applyRunsPatch(td,selStart,selEnd,{size:pr.size,weight:pr.weight,color:pr.color,tracking:pr.tracking});
      else{
        td.size=pr.size;td.weight=normalizeTextWeight(td.font,pr.weight);td.color=pr.color;td.tracking=pr.tracking;td.leading=pr.leading;
        if(Array.isArray(td.runs))for(const r of td.runs){if(!r)continue;r.size=pr.size;r.weight=normalizeTextWeight(r.font||td.font,pr.weight);r.color=pr.color;r.tracking=pr.tracking}
      }
      if(pr.fx&&!partial){
        if(textEdit.original&&!("fx" in textEdit.original)){
          textEdit.original.fx=textEdit.layer.fx;
          textEdit.layer.fx=cloneFX(textEdit.layer.fx);
        }
        if(!textEdit.editFX)textEdit.initialFX=textEdit.original?.fx||textEdit.layer.fx;
        textEdit.editFX=true;textEdit.layer.fx=cloneFX(textEdit.layer.fx);
        applyTextLayerFX(textEdit.layer,pr.fx);
      }
      syncTextEditLive();syncTextToolbars();toast("已套用文字样式「"+pr.label+"」");return;
    }
    const l=activeLayer();
    if(!l?.textData){renderToolOpts();toast("请先选择文字图层或进入文字编辑，样式预设会应用到现有文字");return}
    const td=l.textData;
    td.size=pr.size;td.weight=normalizeTextWeight(td.font,pr.weight);td.color=pr.color;td.tracking=pr.tracking;td.leading=pr.leading;
    if(Array.isArray(td.runs))for(const r of td.runs){if(!r)continue;r.size=pr.size;r.weight=normalizeTextWeight(r.font||td.font,pr.weight);r.color=pr.color;r.tracking=pr.tracking;r.leading=pr.leading}
    if(pr.fx)applyTextLayerFX(l,pr.fx);
    drawTextToLayer(l,td);changed("套用文字样式 · "+pr.label);syncInspectorProps();
    toast("已套用文字样式「"+pr.label+"」");
  }
  let typePasteListeners=null;
  function closeTextMorePop(){
    typePasteListeners?.abort();typePasteListeners=null;
    if(textMorePop){textMorePop.remove();textMorePop=null;textMoreAnchor?.removeAttribute("aria-expanded")}
    textMoreKind="";textMoreAnchor=null;
  }
  function openTextMorePop(kind,anchor){
    if(textMorePop&&textMoreKind===kind&&textMoreAnchor===anchor){closeTextMorePop();return}
    closeTextMorePop();
    const pop=document.createElement("div");
    pop.className="ps-text-pop";
    pop.setAttribute("role","dialog");
    if(kind==="more"||kind==="sizes"){
      const td=floatTypeTarget();if(!td)return;
      const st=textEdit?inspectRangeStyles(td,textEdit.selStart,textEdit.selEnd,textEdit.pendingStyle):inspectRangeStyles(td,0,td.text.length);
      pop.classList.add("ps-tf-menu","ps-tf-"+kind);
      if(kind==="sizes"){
        for(const value of [6,8,9,10,11,12,14,16,18,20,22,24,26,28,30,32,36,40,48,54,60,64,72,96,120,144,180,216,288,360]){
          const b=document.createElement("button");b.type="button";b.textContent=value;
          b.setAttribute("aria-pressed",String(st.size===value));
          b.onclick=()=>{closeTextMorePop();toolOpts.textSize=value;floatTypePatch({size:value});keepTextFocus()};
          pop.appendChild(b);
        }
      }else{
        pop.innerHTML=`<div class="ps-tf-toggles">
          <button type="button" data-tf-style="weight" title="粗体" aria-label="粗体"><b>B</b></button>
          <button type="button" data-tf-style="italic" title="斜体" aria-label="斜体"><i>I</i></button>
          <button type="button" data-tf-style="underline" title="下划线" aria-label="下划线"><u>U</u></button>
          <button type="button" data-tf-style="strike" title="删除线" aria-label="删除线"><s>S</s></button>
        </div>
        ${textEdit&&isCoarse()?'<div class="ps-tf-toggles"><button type="button" data-tf-act="select-all">全选</button><button type="button" data-tf-act="paste">粘贴文字</button></div>':""}
        <button type="button" data-tf-act="warp">创建文字变形</button>
        <button type="button" data-tf-act="pin">${textFloatPin?"取消固定位置":"固定任务栏位置"}</button>
        <button type="button" data-tf-act="reset">重置任务栏位置</button>
        <button type="button" data-tf-act="hide">隐藏文字上下文任务栏</button>
        ${textEdit?'<div class="ps-tf-end"><button type="button" data-tf-act="cancel">取消编辑</button><button type="button" data-tf-act="ok">完成编辑</button></div>':""}`;
        for(const b of pop.querySelectorAll("[data-tf-style]")){
          const key=b.dataset.tfStyle;
          b.setAttribute("aria-pressed",st[key]===MIXED?"mixed":String(key==="weight"?Number(st[key])>=600:!!st[key]));
          b.onclick=()=>{
            const on=b.getAttribute("aria-pressed")!=="true";
            floatTypePatch({[key]:key==="weight"?(on?"700":"400"):on});
            b.setAttribute("aria-pressed",String(on));keepTextFocus();
          };
        }
        for(const b of pop.querySelectorAll("[data-tf-act]"))b.onclick=()=>{
          closeTextMorePop();
          switch(b.dataset.tfAct){
            case "select-all":
              if(textEdit){
                focusTextInput(textEdit.textarea);textEdit.textarea.select();
                textEdit.selStart=0;textEdit.selEnd=textEdit.td.text.length;textEdit.pendingStyle=null;
                syncTextToolbars();drawOverlay();
              }
              return;
            case "paste":return openTextMorePop("paste",anchor);
            case "warp":return openTextMorePop("warp",anchor);
            case "hide":setTextFloatHidden(true);break;
            case "reset":textFloatPin=null;textFloatOffset=null;break;
            case "pin":textFloatPin=textFloatPin?null:{x:textFloat.offsetLeft,y:textFloat.offsetTop};textFloatOffset=null;break;
            case "ok":return commitTextEdit();
            case "cancel":return cancelTextEdit();
          }
          saveTextFloat();positionTextFloat();keepTextFocus();
        };
      }
    }else if(kind==="paste"&&textEdit){
      // 让用户通过系统菜单粘贴，不申请读取剪贴板的权限。输入框失焦时保留原选区。
      const owner=textEdit,ta=owner.textarea,range=typeInputRange(ta,"insertFromPaste");
      pop.classList.add("ps-tf-menu");
      pop.style.width="min(300px,calc(100vw - 12px))";
      pop.innerHTML=`<label for="ps-tf-paste" class="ps-tp-title">长按输入框粘贴文字</label>
        <textarea id="ps-tf-paste" rows="3" spellcheck="false" style="width:100%;box-sizing:border-box;resize:none;border:1px solid #81818a;padding:7px;border-radius:4px;background:#85859317;color:inherit;font:16px/1.4 sans-serif;user-select:text;-webkit-user-select:text;touch-action:auto"></textarea>
        <div class="ps-tf-end"><button type="button" data-tf-act="back">取消</button><button type="button" data-tf-act="ok" disabled>插入</button></div>`;
      const field=pop.querySelector("textarea"),insert=pop.querySelector("[data-tf-act=ok]");
      field.oninput=()=>{insert.disabled=!field.value};
      pop.querySelector("[data-tf-act=back]").onclick=()=>{closeTextMorePop();focusTextInput(ta)};
      insert.onclick=()=>{
        const value=field.value;closeTextMorePop();
        if(textEdit!==owner||!value)return;
        owner.beforeInput=range;
        ta.setRangeText(value,range.start,range.end,"end");
        ta.dispatchEvent(new InputEvent("input",{inputType:"insertFromPaste",data:value,bubbles:true}));
        focusTextInput(ta);
      };
    }else if(kind==="style"){
      pop.innerHTML=`<div class="ps-tp-title">文字样式</div><div class="ps-tp-hint">选中部分文字时只应用字符样式，整层应用时包含行距和图层效果。</div><div class="ps-tp-presets">${Object.entries(TEXT_STYLE_PRESETS).map(([id,p])=>`<button type="button" data-tp-preset="${id}"><span class="ps-tp-swatch" style="color:${p.color};font-size:${Math.min(26,Math.max(15,p.size*0.34))}px;font-weight:${p.weight}">Aa</span><span class="ps-tp-meta"><b>${p.label}</b><small>${p.size} 点 · 字距 ${p.tracking} · 行距 ${p.leading}%${p.fx?" · 含图层样式":""}</small></span></button>`).join("")}</div>`;
    }else if(kind==="warp"){
      const td=textEdit?.td||activeLayer()?.textData;
      if(td){toolOpts.textWarp=td.warp||"none";toolOpts.textWarpBend=td.warpBend??50}
      const w=toolOpts.textWarp||"none";
      pop.innerHTML=`<div class="ps-tp-title">创建文字变形</div>
        <label class="ps-tp-row"><span>样式</span><select id="ps-tp-warp"><option value="none"${w==="none"?" selected":""}>无</option><option value="arc"${w==="arc"?" selected":""}>弧形</option><option value="rise"${w==="rise"?" selected":""}>凸起</option><option value="wave"${w==="wave"?" selected":""}>波浪</option><option value="flag"${w==="flag"?" selected":""}>旗帜</option></select></label>
        <label class="ps-tp-row"><span>弯曲</span><input type="range" id="ps-tp-bend" min="-100" max="100" value="${toolOpts.textWarpBend}"><span><input id="ps-tp-bend-val" type="number" min="-100" max="100" value="${toolOpts.textWarpBend}" aria-label="弯曲" style="width:58px">%</span></label>
        <div class="ps-tp-hint">选择「无」可取消变形；弯曲 50% 为默认强度。</div>`;
      pop.querySelector("#ps-tp-warp").onchange=e=>{
        toolOpts.textWarp=e.target.value;
        applyTextMoreWarp();
      };
      const bend=pop.querySelector("#ps-tp-bend"),number=pop.querySelector("#ps-tp-bend-val");
      for(const control of [bend,number]){
        control.oninput=()=>{
          if(control.value==="")return;
          const next=clamp(Math.round(Number(control.value)),-100,100);
          if(control===bend)number.value=next;else bend.value=next;
          if(next===toolOpts.textWarpBend)return;
          toolOpts.textWarpBend=next;
          applyTextMoreWarp(true);
        };
        control.onchange=()=>{
          number.value=bend.value=toolOpts.textWarpBend;
          applyTextMoreWarp();
        };
      }
    }else if(kind==="char"){
      const vertical=(textEdit?.td?.direction||activeLayer()?.textData?.direction||toolOpts.textDir)==="vertical";
      pop.innerHTML=`<div class="ps-tp-title">字符 / 段落</div>
        <div class="ps-tp-checks">
          <label><input type="checkbox" id="ps-tp-italic"${toolOpts.textItalic?" checked":""}><i>斜体</i></label>
          <label><input type="checkbox" id="ps-tp-underline"${toolOpts.textUnderline?" checked":""}><u>下划线</u></label>
          <label><input type="checkbox" id="ps-tp-strike"${toolOpts.textStrike?" checked":""}><s>删除线</s></label>
          <label id="ps-tp-vlatin-row"${vertical?"":" hidden"}><input type="checkbox" id="ps-tp-vlatin"${toolOpts.textVerticalLatin?" checked":""}> 直排旋转英文</label>
        </div>
        <label class="ps-tp-row"><span>行距</span><input type="number" id="ps-tp-leading" min="50" max="400" value="${toolOpts.textLeading}"><em>%</em></label>
        <label class="ps-tp-row"><span>字距</span><input type="number" id="ps-tp-tracking" min="-20" max="100" value="${toolOpts.textTracking}"><em>px</em></label>
        <div class="ps-tp-actions"><button type="button" id="ps-tp-import">导入本地字体…</button></div>
        <div class="ps-tp-hint">更多文字设置点击左侧字体区域可搜索/收藏字体。</div>`;
      const fields=[
        ["italic","italic","textItalic"],["underline","underline","textUnderline"],["strike","strike","textStrike"],
        ["vlatin","verticalLatinRotate","textVerticalLatin"],["leading","leading","textLeading"],["tracking","tracking","textTracking"]
      ];
      const td=textEdit?.td||activeLayer()?.textData;
      const st=!td?{}:textEdit?inspectRangeStyles(td,textEdit.selStart,textEdit.selEnd,textEdit.pendingStyle):inspectRangeStyles(td,0,td.text.length);
      for(const [suffix,k,option] of fields){
        const el=pop.querySelector("#ps-tp-"+suffix),v=st[k]??td?.[k]??toolOpts[option];
        if(el.type==="checkbox"){el.indeterminate=v===MIXED;el.checked=v===true}
        else{el.value=v===MIXED?"":v;el.placeholder=v===MIXED?"混合":""}
        const apply=preview=>{
          if(el.type==="number"&&(!el.value||!el.validity.valid))return;
          const value=el.type==="checkbox"?el.checked:Number(el.value);
          toolOpts[option]=value;
          if(textEdit||floatTypeTarget())floatTypePatch({[k]:value},preview);
          else if(td&&td===activeLayer()?.textData&&!activeLayer().locked)applyProperty(k,value);
        };
        if(el.type==="number")el.oninput=()=>apply(true);
        el.onchange=()=>apply(false);
      }
      pop.querySelector("#ps-tp-import").onclick=()=>{const fi=$("ps-font-input");if(fi)fi.click()};
    }else return;
    document.body.appendChild(pop);
    if(textFloat.contains(anchor)){
      anchor.setAttribute("aria-expanded","true");
      pop.addEventListener("mousedown",e=>{if(e.target.closest("button"))e.preventDefault()});
    }
    textMorePop=pop;textMoreKind=kind;textMoreAnchor=anchor;
    pop.addEventListener("pointerdown",e=>e.stopPropagation());
    if(kind==="style"){
      for(const b of pop.querySelectorAll("[data-tp-preset]"))b.onclick=()=>{
        const id=b.dataset.tpPreset;
        closeTextMorePop();
        applyTextStylePreset(id);
        if(!textEdit)renderToolOpts();else syncTextToolbars();
      };
    }
    const place=()=>{
      if(!textMorePop)return;
      const vv=window.visualViewport,topEdge=vv?.offsetTop||0,limit=topEdge+(vv?.height||innerHeight);
      pop.style.maxHeight=Math.max(50,Math.min(460,limit-topEdge-12))+"px";
      const r=anchor.getBoundingClientRect(),pw=pop.offsetWidth,ph=pop.offsetHeight;
      let left=clamp(r.left,6,Math.max(6,innerWidth-pw-6));
      let top=r.bottom+6;
      if(top+ph>limit-6)top=clamp(r.top-ph-6,topEdge+6,Math.max(topEdge+6,limit-ph-6));
      pop.style.left=left+"px";pop.style.top=top+"px";
    };
    if(kind==="paste"){
      typePasteListeners=new AbortController();
      window.visualViewport?.addEventListener("resize",place,{signal:typePasteListeners.signal});
      window.visualViewport?.addEventListener("scroll",place,{signal:typePasteListeners.signal});
      place();pop.querySelector("textarea").focus({preventScroll:true});
    }else requestAnimationFrame(place);
  }
  function applyTextMoreWarp(preview=false){
    if(textEdit)applyStyleToTextEdit({warp:toolOpts.textWarp,warpBend:toolOpts.textWarpBend},false);
    else{
      const tl=activeLayer();
      if(tl?.textData&&!tl.locked&&!ancestorMatches(tl,g=>g.locked)){
        tl.textData.warp=toolOpts.textWarp;tl.textData.warpBend=toolOpts.textWarpBend;
        drawTextToLayer(tl,tl.textData);
        if(preview)render();else changed("文字变形");
      }
    }
    const wb=$("ps-text-warp-btn");
    if(wb){
      wb.setAttribute("aria-pressed",String(toolOpts.textWarp!=="none"));
      wb.title=toolOpts.textWarp==="none"?"创建文字变形":"创建文字变形（已启用："+({arc:"弧形",rise:"凸起",wave:"波浪",flag:"旗帜"}[toolOpts.textWarp]||toolOpts.textWarp)+"）";
    }
  }
  document.addEventListener("pointerdown",e=>{
    if(textMorePop&&!e.target.closest?.(".ps-text-pop,.ps-text-float [data-tf-pop],#ps-text-style-btn,#ps-text-warp-btn,#ps-text-char-btn,#ps-font-pick-btn"))closeTextMorePop();
  },true);
  function textToOutline(){
    const l=activeLayer();if(!l?.textData){toast("请先选择要转轮廓的文字图层");return}
    commitTextEdit();l.textData=null;l.isTextOutline=true;l.name=(l.name||"文字")+" · 轮廓";render();renderLayerList();changed("文字转轮廓");
    toast("已转为轮廓图层：不再可编辑文字，可自由变换、加样式或继续绘制");
  }
  function pathTextAction(){
    let p=penPath?.points?.length>=2?penPath:(paths[activePathIdx]?.points?.length>=2?paths[activePathIdx]:null);
    if(!p){toast("请先用钢笔工具绘制一条路径（或选中路径面板中的路径），再沿路径排字");return}
    let txt=textEdit?.textarea?.value||activeLayer()?.textData?.text;
    if(txt==null)txt=prompt("输入要沿路径排列的文字","");
    if(!txt)return;
    const size=clamp(Number(toolOpts.textSize)||36,1,4000),tracking=Number(toolOpts.textTracking)||0;
    const font=toolOpts.textFont||DEFAULT_TEXT_FONT,weight=normalizeTextWeight(font,toolOpts.textWeight);
    if(builtinWebFontDef(font))ensureBuiltinFont(font,weight);
    const pts=p.points.map(q=>({x:q.x,y:q.y}));if(p.closed&&pts.length>1)pts.push({x:pts[0].x,y:pts[0].y});
    const segs=[];let total=0;
    for(let i=0;i<pts.length-1;i++){const a=pts[i],b=pts[i+1],len=Math.hypot(b.x-a.x,b.y-a.y);if(len<0.01)continue;segs.push({a,b,len,start:total,ang:Math.atan2(b.y-a.y,b.x-a.x)});total+=len}
    if(!segs.length){toast("路径太短，无法排字");return}
    const layer=createLayer("路径文字 · "+String(txt).trim().slice(0,8),"transparent");insertLayer(layer);
    const ctx=layer.ctx;ctx.save();ctx.textBaseline="alphabetic";ctx.textAlign="left";ctx.fillStyle=toolOpts.textColor||"#000000";
    const face={font,weight,size,italic:!!toolOpts.textItalic,underline:false,strike:false,color:toolOpts.textColor||"#000000"};ctx.font=fontString(face);
    let dist=0;let used=0;
    for(const ch of Array.from(String(txt))){if(ch==="\n"||ch==="\r")continue;const w=ctx.measureText(ch).width,adv=w+tracking;if(dist>total)break;
      let sg=segs.find(s=>dist>=s.start&&dist<=s.start+s.len)||segs[segs.length-1],t=clamp(dist-sg.start,0,sg.len);const x=sg.a.x+Math.cos(sg.ang)*t,y=sg.a.y+Math.sin(sg.ang)*t;
      ctx.save();ctx.translate(x,y);ctx.rotate(sg.ang);ctx.fillText(ch,0,0);ctx.restore();dist+=adv;used++;
    }
    ctx.restore();
    if(!used){const idx=layers.indexOf(layer);if(idx>=0)layers.splice(idx,1);toast("路径太短，没有字符能放下");return}
    activeIdx=layers.indexOf(layer);render();renderLayerList();changed("沿路径排字");toast("已沿路径创建文字图层（"+used+" 个字符）");
  }
  let textOpenEpoch=0;
  function openTextEditor(x,y,w,h,existingLayer,mode="paragraph",prechecked=false,selectAll=false,at=null){
    if(existingLayer&&(existingLayer.locked||ancestorMatches(existingLayer,g=>g.locked))){toast("图层已锁定");return}
    if(!prechecked){
      const epoch=++textOpenEpoch,doc=activeDocId,owner=activeLayer();
      const checkTd=existingLayer?.textData||{font:toolOpts.textFont,weight:normalizeTextWeight(toolOpts.textFont,toolOpts.textWeight),runs:[]};
      ensureBuiltinFontsForText(checkTd).then(ok=>{
        if(ok&&epoch===textOpenEpoch&&doc===activeDocId&&owner===activeLayer()&&tool==="text"&&(!existingLayer||layers.includes(existingLayer))){
          openTextEditor(x,y,w,h,existingLayer,mode,true,selectAll,at);
        }
      });
      return;
    }
    commitTextEdit();
    const previous=layers.filter(l=>multi.has(l.id));
    if(activeLayer())previous.push(activeLayer());
    let layer=existingLayer||null,original=null,td;
    if(layer?.textData){
      const region=layerPixels.read(layer);
      original=region?{region,textData:layer.textData}:{canvas:layer.canvas,ctx:layer.ctx,textData:layer.textData};
      td=cloneTextData(layer.textData);
      if(builtinWebFontDef(td.font))ensureBuiltinFont(td.font,td.weight,true);
      toolOpts.textFont=td.font;toolOpts.textWeight=td.weight;toolOpts.textItalic=!!td.italic;
      toolOpts.textUnderline=!!td.underline;toolOpts.textStrike=!!td.strike;
      toolOpts.textSize=td.size;toolOpts.textAlign=td.align;toolOpts.textColor=td.color;
      toolOpts.textLeading=td.leading??125;toolOpts.textTracking=td.tracking??0;
      toolOpts.textWarp=td.warp||"none";toolOpts.textWarpBend=td.warpBend??50;
      toolOpts.textDir=td.direction==="vertical"?"vertical":"horizontal";
      toolOpts.textVerticalLatin=!!td.verticalLatinRotate;
      renderToolOpts();
    }else{
      if(mode==="point"){
        const anchor=toolOpts.textAlign==="center"?.5:toolOpts.textAlign==="right"?1:0;
        if(toolOpts.textDir==="vertical"){x-=w-4;y-=h*anchor}else x-=w*anchor;
      }
      td=migrateTextData({
        mode,text:"",x,y,w:Math.max(18,w),h:Math.max(24,h),
        font:toolOpts.textFont,weight:normalizeTextWeight(toolOpts.textFont,toolOpts.textWeight),italic:toolOpts.textItalic,
        underline:toolOpts.textUnderline,strike:toolOpts.textStrike,
        size:toolOpts.textSize,align:toolOpts.textAlign,color:toolOpts.textColor,
        leading:toolOpts.textLeading,tracking:toolOpts.textTracking,
        warp:toolOpts.textWarp,warpBend:toolOpts.textWarpBend,
        direction:toolOpts.textDir||"horizontal",verticalLatinRotate:!!toolOpts.textVerticalLatin
      });
      layer=createLayer("文字图层 "+layerSeq,"transparent",{textData:td});
      insertLayer(layer);
    }
    const wrap=document.createElement("div");
    wrap.className="ps-text-editor";
    wrap.innerHTML=`<textarea aria-label="文字输入" spellcheck="false"></textarea>`;
    const ta=wrap.querySelector("textarea");
    ta.value=td.text;
    canvasArea.append(wrap);

    const preview=original?alignPsdTextEdit(layer,td):null;
    textEdit={
      el:wrap,textarea:ta,layer,original,preview,previous,td,startKey:original?JSON.stringify(td):null,
      selStart:selectAll?0:td.text.length,selEnd:td.text.length,pendingStyle:null,
      composing:null,caretOn:true,layout:null,steps:[],step:-1,initialFX:layer.fx
    };
    const syncSelFromTA=()=>{
      if(textEdit?.textarea!==ta||textEdit.composing)return;
      textEdit.caretOn=true;
      if(textEdit.selStart===ta.selectionStart&&textEdit.selEnd===ta.selectionEnd)return;
      textEdit.selStart=ta.selectionStart;textEdit.selEnd=ta.selectionEnd;
      textEdit.pendingStyle=null;
      syncTextToolbars();drawOverlay();
    };
    ta.addEventListener("beforeinput",e=>{
      if(textEdit?.textarea!==ta||textEdit.composing||e.isComposing)return;
      if(e.cancelable&&(e.inputType==="historyUndo"||e.inputType==="historyRedo")){
        e.preventDefault();restoreTypeState(e.inputType==="historyUndo"?-1:1);return;
      }
      textEdit.beforeInput=typeInputRange(ta,e.inputType);
    });
    ta.addEventListener("compositionstart",()=>{
      if(textEdit?.textarea!==ta)return;
      const {text,runs,fontDeps}=textEdit.td;
      textEdit.beforeInput=typeInputRange(ta,"composition");
      textEdit.composing={text,runs,fontDeps};
    });
    const syncInput=e=>{
      if(textEdit?.textarea!==ta)return;
      const te=textEdit;te.caretOn=true;
      const changed=readTextInput(te);
      if(e.type==="compositionend")te.composing=null;
      te.selStart=ta.selectionStart;te.selEnd=ta.selectionEnd;
      const kind=te.beforeInput?.kind;
      const group=["insertText","deleteContentBackward","deleteContentForward"].includes(kind)?kind:"";
      if(changed)syncTextEditLive(group,true);
      else{if(e.type==="compositionend")rememberTypeState();drawOverlay()}
      if(!te.composing){te.pendingStyle=null;te.beforeInput=null}
      syncTextToolbars();
    };
    ta.addEventListener("compositionend",syncInput);
    ta.addEventListener("input",syncInput);
    ta.addEventListener("keyup",syncSelFromTA);
    ta.addEventListener("select",syncSelFromTA);
    ta.addEventListener("selectionchange",syncSelFromTA);
    ta.addEventListener("pointerup",()=>setTimeout(syncSelFromTA,0));
    ta.addEventListener("touchend",()=>setTimeout(syncSelFromTA,40));
    ta.addEventListener("keydown",e=>{
      if(textEdit?.textarea!==ta||e.isComposing||textEdit.composing)return;
      if((e.ctrlKey||e.metaKey)&&!e.altKey&&/^[zy]$/i.test(e.key)){
        e.preventDefault();e.stopPropagation();
        restoreTypeState(e.shiftKey||e.key.toLowerCase()==="y"?1:-1);return;
      }
      if((e.ctrlKey||e.metaKey)&&e.key==="Enter"){e.preventDefault();commitTextEdit();return}
      if(e.key==="Escape"){e.preventDefault();cancelTextEdit();return}
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="a"){
        e.preventDefault();ta.select();textEdit.selStart=0;textEdit.selEnd=ta.value.length;syncTextToolbars();drawOverlay();return;
      }
    });
    clearInterval(caretBlinkTimer);
    caretBlinkTimer=setInterval(()=>{if(textEdit){textEdit.caretOn=!textEdit.caretOn;drawOverlay()}},540);
    syncTextEditLive();
    if(at&&!selectAll){
      const local=new DOMMatrix(td.matrix).inverse().transformPoint(at);
      textEdit.selStart=textEdit.selEnd=hitTestTextIndex(textEdit.layout,td,local);
      textEdit.tap=at.tap;
      drawOverlay();
    }
    syncTextToolbars();renderLayerList();
    const focusNow=()=>{if(!textEdit||textEdit.textarea!==ta)return;focusTextInput(ta);try{ta.setSelectionRange(textEdit.selStart,textEdit.selEnd)}catch{}};
    focusNow();
    if(isCoarse())setTimeout(()=>{if(textEdit&&textEdit.textarea===ta&&fontPop?.hidden&&!textMorePop&&document.activeElement!==ta)focusNow()},90);
  }
  function readTextInput(te){
    const value=te.textarea.value;
    if(value===te.td.text)return false;
    // 每次从预编辑前的分段重新计算，避免拼音中间态或撤销候选覆盖原字符样式。
    if(te.composing)Object.assign(te.td,te.composing);
    if(value!==te.td.text)spliceTextRuns(te.td,te.td.text,value,te.pendingStyle,te.beforeInput);
    return true;
  }
  function finishTextEdit(commit){
    if(!textEdit)return;
    skipResizeFit=performance.now()+400;
    clearInterval(caretBlinkTimer);closeFontPicker(true);
    if(textMorePop)closeTextMorePop();
    const te=textEdit;textEdit=null;syncHistoryButtons();
    if(commit)readTextInput(te);
    te.el.remove();if(textFloat)textFloat.hidden=true;
    const txt=te.td.text.trim(),old=layerPixels.read(te.layer);
    if(!commit||!txt||textEditUnchanged(te)){
      if(te.original)restoreEditingLayer(te);
      else{
        const idx=layers.indexOf(te.layer);if(idx>=0)layers.splice(idx,1);
        focusLayers(te.previous.filter(l=>layers.includes(l)));
      }
      render(textPaintDamage(te,old));renderLayerList();return;
    }
    te.layer.textData=cloneTextData(te.td);
    te.layer.textPreviewRaster=false;
    if(!te.original||te.layer.name===te.original.textData.text.trim().slice(0,14))te.layer.name=txt.slice(0,14);
    drawTextToLayer(te.layer,te.layer.textData);
    histChangedIds=new Set([te.layer.id]);
    changed(te.original?"编辑文字":"添加文字图层",textPaintDamage(te,old));
  }
  function commitTextEdit(){finishTextEdit(true)}
  function cancelTextEdit(){finishTextEdit(false)}
  // 文字上下文任务栏和顶部选项栏共用文字选区、字体选择器和字符弹窗。
  if(textFloat){
    textFloat.querySelector(".ps-tf-align").innerHTML=alignmentButtons("tf-align");
    const grip=textFloat.querySelector(".ps-tf-drag"),scrub=textFloat.querySelector(".ps-tf-scrub");
    const size=$("ps-tf-size"),color=$("ps-tf-color");
    let drag=null,adjust=null;
    grip.onpointerdown=e=>{
      if(e.button!==0)return;
      e.preventDefault();grip.setPointerCapture(e.pointerId);
      drag={id:e.pointerId,x:e.clientX-textFloat.offsetLeft,y:e.clientY-textFloat.offsetTop};
    };
    grip.onpointermove=e=>{
      if(drag?.id!==e.pointerId)return;
      const pos={x:e.clientX-drag.x,y:e.clientY-drag.y};
      if(textFloatPin)textFloatPin=pos;else textFloatOffset=pos;
      positionTextFloat();
    };
    grip.onlostpointercapture=()=>{drag=null;if(textFloatPin)saveTextFloat()};
    grip.ondblclick=()=>{textFloatPin=null;textFloatOffset=null;saveTextFloat();positionTextFloat()};
    textFloat.onmousedown=e=>{if(e.target.closest("button"))e.preventDefault()};
    $("ps-tf-font").onclick=e=>{closeTextMorePop();openFontPicker(e.currentTarget)};
    for(const b of textFloat.querySelectorAll("[data-tf-align]"))b.onclick=()=>{
      toolOpts.textAlign=b.dataset.tfAlign;floatTypePatch({align:b.dataset.tfAlign});keepTextFocus();
    };
    for(const b of textFloat.querySelectorAll("[data-tf-pop]"))b.onclick=()=>{
      openTextMorePop(b.dataset.tfPop,b);
    };
    const setSize=(v,preview)=>{
      if(!Number.isFinite(v))return;
      toolOpts.textSize=clamp(Math.round(v),1,4000);
      floatTypePatch({size:toolOpts.textSize},preview);
    };
    scrub.onpointerdown=e=>{
      if(e.button!==0)return;
      e.preventDefault();scrub.setPointerCapture(e.pointerId);
      adjust={id:e.pointerId,x:e.clientX,value:size.valueAsNumber||toolOpts.textSize};
    };
    scrub.onpointermove=e=>{
      if(adjust?.id!==e.pointerId)return;
      const dx=e.clientX-adjust.x;
      const value=clamp(adjust.value+Math.round(dx*(e.shiftKey?5:.5)),1,4000);
      if(size.valueAsNumber!==value){adjust.moved=true;setSize(value,true)}
    };
    scrub.onlostpointercapture=()=>{
      if(adjust?.moved&&!textEdit&&floatTypeTarget())changed("文字属性");
      adjust=null;keepTextFocus();
    };
    size.oninput=()=>{if(size.validity.valid)setSize(size.valueAsNumber,true)};
    size.onchange=()=>setSize(size.valueAsNumber,false);
    size.onblur=()=>{if(floatTypeTarget())syncProperties()};
    size.onkeydown=e=>{
      if(e.key==="Enter"){e.preventDefault();size.blur();keepTextFocus()}
    };
    color.oninput=()=>{toolOpts.textColor=color.value;floatTypePatch({color:color.value},true)};
    color.onchange=()=>{if(!textEdit&&floatTypeTarget())changed("文字属性");keepTextFocus()};
    document.addEventListener("keydown",e=>{
      if(e.key==="Escape"&&textMorePop){
        e.preventDefault();e.stopPropagation();closeTextMorePop();keepTextFocus();
      }
    },true);
    // 编辑完成后的短暂禁缩放期仍可能旋转屏幕，始终按实际工作区夹紧任务栏。
    const keepBarInView=()=>{if(!textFloat.hidden)positionTextFloat()};
    window.visualViewport?.addEventListener("scroll",keepBarInView);
    window.visualViewport?.addEventListener("resize",keepBarInView);
    if(typeof ResizeObserver==="function"){
      const observer=new ResizeObserver(keepBarInView);
      observer.observe(canvasArea);observer.observe(textFloat);
    }
  }

  /* ---------- 经典 PS 图层样式弹窗（多实例描边/投影 + 角度盘 + 嵌套渐变编辑器） ---------- */
  const styleDlg=$("ps-style-dialog"),styleList=$("ps-style-list"),styleBody=$("ps-style-body"),styleSample=$("ps-style-sample");
  let styleTab="blend",styleBackup=null,styleLayer=null;
  // 内部渲染用 canvas 角度（屏幕坐标系）；Photoshop 界面角度为逆时针：阴影 180-内部值、渐变 360-内部值，二者互为反函数
  const styleAngToPs=(key,canvasAng)=>((key.startsWith("gradOverlay")?360-Number(canvasAng||0):180-Number(canvasAng||0))%360+360)%360;
  const styleAngFromPs=(key,psAng)=>((key.startsWith("gradOverlay")?360-Number(psAng||0):180-Number(psAng||0))%360+360)%360;
  function paintStyleSample(fx,l){
    fx=normalizeFX(fx);
    const s=[];
    for(const st of fx.strokes)if(st.on)s.push(`${st.pos==="inside"?"inset ":""}0 0 0 ${Math.min(10,st.size)}px ${rgbaStr(st.color,st.opacity)}`);
    for(const ds of fx.dropShadows)if(ds.on){
      const rad=(ds.angle??120)*Math.PI/180,d=Math.min(14,ds.dist);
      s.push(`${Math.cos(rad)*d}px ${Math.sin(rad)*d}px ${ds.size}px ${Math.round((ds.spread||0)/12)}px ${rgbaStr(ds.color,ds.opacity)}`);
    }
    if(fx.outerGlow?.on)s.push(`0 0 ${fx.outerGlow.size}px ${rgbaStr(fx.outerGlow.color,fx.outerGlow.opacity)}`);
    if(fx.innerShadow?.on)s.push(`inset 2px 2px ${fx.innerShadow.size}px ${rgbaStr(fx.innerShadow.color,fx.innerShadow.opacity)}`);
    if(fx.innerGlow?.on)s.push(`inset 0 0 ${fx.innerGlow.size}px ${rgbaStr(fx.innerGlow.color,fx.innerGlow.opacity)}`);
    styleSample.style.boxShadow=s.join(",")||"none";
    styleSample.style.background=fx.gradOverlay?.on?gradCss(fx.gradOverlay.stops,fx.gradOverlay.reverse):
      fx.colorOverlay?.on?fx.colorOverlay.color:((fx.fillOpacity??100)===0?"transparent":"#5c6b82");
    styleSample.style.opacity=l.opacity/100;
  }
  function renderStyleList(){
    if(!styleLayer)return;
    const fx=normalizeFX(styleLayer.fx);styleLayer.fx=fx;
    const rows=[{tab:"blend",label:"混合选项",noCheck:true}];
    fx.strokes.forEach((st,i)=>rows.push({
      tab:"stroke:"+i,label:fx.strokes.length>1?`描边 ${i+1}`:"描边",
      checked:!!st.on,canAdd:i===0,addType:"stroke",canDel:fx.strokes.length>1,delType:"stroke",idx:i
    }));
    rows.push({tab:"innerShadow",label:"内阴影",checked:!!fx.innerShadow.on});
    rows.push({tab:"innerGlow",label:"内发光",checked:!!fx.innerGlow.on});
    rows.push({tab:"colorOverlay",label:"颜色叠加",checked:!!fx.colorOverlay.on});
    rows.push({tab:"gradOverlay",label:"渐变叠加",checked:!!fx.gradOverlay.on});
    rows.push({tab:"outerGlow",label:"外发光",checked:!!fx.outerGlow.on});
    fx.dropShadows.forEach((ds,i)=>rows.push({
      tab:"dropShadow:"+i,label:fx.dropShadows.length>1?`投影 ${i+1}`:"投影",
      checked:!!ds.on,canAdd:i===0,addType:"dropShadow",canDel:fx.dropShadows.length>1,delType:"dropShadow",idx:i
    }));
    styleList.innerHTML="";
    for(const r of rows){
      const el=document.createElement("div");
      el.className="ps-style-row"+(styleTab===r.tab?" is-active":"");
      el.dataset.styleTab=r.tab;
      if(!r.noCheck){
        const cb=document.createElement("input");cb.type="checkbox";cb.checked=r.checked;cb.dataset.styleEn=r.tab;
        el.append(cb);
      }
      const sp=document.createElement("span");sp.textContent=r.label;el.append(sp);
      if(r.canAdd){
        const add=document.createElement("button");add.type="button";add.className="st-add";add.textContent="+";add.title="添加新实例";
        add.dataset.styleAdd=r.addType;el.append(add);
      }
      if(r.canDel){
        const del=document.createElement("button");del.type="button";del.className="st-del";del.textContent="×";del.title="删除此实例";
        del.dataset.styleDel=r.delType+":"+r.idx;el.append(del);
      }
      styleList.append(el);
    }
  }
  function getStyleTarget(fx,tab){
    if(tab.startsWith("stroke:")){const i=Number(tab.split(":")[1])||0;return fx.strokes[i]||fx.strokes[0]}
    if(tab.startsWith("dropShadow:")){const i=Number(tab.split(":")[1])||0;return fx.dropShadows[i]||fx.dropShadows[0]}
    return fx[tab];
  }
  function renderStylePane(){
    if(!styleLayer)return;
    const l=styleLayer,fx=normalizeFX(l.fx);l.fx=fx;
    renderStyleList();
    const rng=(k,lbl,val,min,max,u="")=>`<div class="ps-field"><div class="ps-field-head"><span>${lbl}</span><output>${val}${u}</output></div><input type="range" data-sp="${k}" min="${min}" max="${max}" value="${val}"></div>`;
    const clr=(k,lbl,val)=>`<label class="ps-row-check"><span>${lbl}</span><input type="color" data-sp="${k}" value="${val}"></label>`;
    const ang=(k,lbl,val)=>`<div class="ps-field"><div class="ps-field-head"><span>${lbl}</span><output>${val}°</output></div><div class="ps-angle-wrap"><div class="ps-angle-dial" data-dial="${k}" title="拖动圆盘调节角度" style="--ang:${-Number(val)}deg"></div><input type="range" data-sp="${k}" min="0" max="360" value="${val}" style="flex:1"></div></div>`;
    let html="";
    if(styleTab==="blend"){
      html=`<div class="ps-section-title">常规混合</div>
        <div class="ps-field"><div class="ps-field-head"><span>混合模式</span></div><select data-sp="layer.blend">${blendSel.innerHTML}</select></div>
        ${rng("layer.opacity","不透明度",l.opacity,0,100,"%")}
        <div class="ps-section-title">高级混合</div>
        ${rng("fx.fillOpacity","填充不透明度",fx.fillOpacity??100,0,100,"%")}
        <label class="ps-row-check"><input type="checkbox" data-sp="fx.blendClipped"${fx.blendClipped!==false?" checked":""}> 将剪贴图层混合成组</label>`;
    }else if(styleTab.startsWith("stroke:")){
      const idx=Number(styleTab.split(":")[1])||0,st=fx.strokes[idx]||fx.strokes[0];
      html=`<div class="ps-section-title">描边${fx.strokes.length>1?" "+(idx+1):""}</div>
        ${rng(`stroke:${idx}.size`,"大小",st.size,1,60," px")}
        <div class="ps-field"><div class="ps-field-head"><span>位置</span></div><select data-sp="stroke:${idx}.pos"><option value="outside"${st.pos==="outside"?" selected":""}>外部</option><option value="center"${st.pos==="center"?" selected":""}>居中</option><option value="inside"${st.pos==="inside"?" selected":""}>内部</option></select></div>
        ${rng(`stroke:${idx}.opacity`,"不透明度",st.opacity,0,100,"%")}
        ${clr(`stroke:${idx}.color`,"颜色",st.color)}`;
    }else if(styleTab==="innerShadow"){
      html=`<div class="ps-section-title">内阴影</div>${clr("innerShadow.color","阴影颜色",fx.innerShadow.color)}${rng("innerShadow.opacity","不透明度",fx.innerShadow.opacity,0,100,"%")}${ang("innerShadow.angle","角度",styleAngToPs("innerShadow",fx.innerShadow.angle))}${rng("innerShadow.dist","距离",fx.innerShadow.dist,0,40," px")}${rng("innerShadow.spread","阻塞",fx.innerShadow.spread??0,0,100,"%")}${rng("innerShadow.size","大小",fx.innerShadow.size,0,60," px")}`;
    }else if(styleTab==="innerGlow"){
      html=`<div class="ps-section-title">内发光</div>${clr("innerGlow.color","发光颜色",fx.innerGlow.color)}${rng("innerGlow.opacity","不透明度",fx.innerGlow.opacity,0,100,"%")}${rng("innerGlow.spread","阻塞",fx.innerGlow.spread??0,0,100,"%")}${rng("innerGlow.size","大小",fx.innerGlow.size,0,60," px")}`;
    }else if(styleTab==="colorOverlay"){
      html=`<div class="ps-section-title">颜色叠加</div>${clr("colorOverlay.color","叠加颜色",fx.colorOverlay.color)}${rng("colorOverlay.opacity","不透明度",fx.colorOverlay.opacity,0,100,"%")}`;
    }else if(styleTab==="gradOverlay"){
      const go=fx.gradOverlay;
      html=`<div class="ps-section-title">渐变叠加</div>
        <div class="ps-field"><div class="ps-field-head"><span>渐变色带</span></div><div style="display:flex;gap:8px;align-items:center"><button type="button" id="ps-fx-grad-edit" class="ps-grad-preview" style="flex:1;height:28px;background:${gradCss(go.stops,go.reverse)}" title="点击打开多色标渐变编辑器"></button><button type="button" id="ps-fx-grad-edit-btn" class="ps-btn" style="height:28px">编辑渐变…</button></div></div>
        <label class="ps-row-check"><span>反向</span><input type="checkbox" data-sp="gradOverlay.reverse"${go.reverse?" checked":""}></label>
        <label class="ps-row-check"><span>与图层对齐</span><input type="checkbox" data-sp="gradOverlay.align"${go.align!==false?" checked":""}></label>
        ${ang("gradOverlay.angle","角度",styleAngToPs("gradOverlay",go.angle??135))}
        ${rng("gradOverlay.scale","缩放",go.scale??100,10,200,"%")}
        ${rng("gradOverlay.opacity","不透明度",go.opacity??100,0,100,"%")}`;
    }else if(styleTab==="outerGlow"){
      html=`<div class="ps-section-title">外发光</div>${clr("outerGlow.color","发光颜色",fx.outerGlow.color)}${rng("outerGlow.opacity","不透明度",fx.outerGlow.opacity,0,100,"%")}${rng("outerGlow.spread","扩展",fx.outerGlow.spread??0,0,100,"%")}${rng("outerGlow.size","大小",fx.outerGlow.size,0,60," px")}`;
    }else if(styleTab.startsWith("dropShadow:")){
      const idx=Number(styleTab.split(":")[1])||0,ds=fx.dropShadows[idx]||fx.dropShadows[0];
      html=`<div class="ps-section-title">投影${fx.dropShadows.length>1?" "+(idx+1):""}</div>
        ${clr(`dropShadow:${idx}.color`,"投影颜色",ds.color)}
        ${rng(`dropShadow:${idx}.opacity`,"不透明度",ds.opacity,0,100,"%")}
        ${ang(`dropShadow:${idx}.angle`,"角度",styleAngToPs("dropShadow",ds.angle??120))}
        ${rng(`dropShadow:${idx}.dist`,"距离",ds.dist??8,0,60," px")}
        ${rng(`dropShadow:${idx}.spread`,"扩展",ds.spread??0,0,100,"%")}
        ${rng(`dropShadow:${idx}.size`,"大小",ds.size??14,0,80," px")}`;
    }
    styleBody.innerHTML=html;
    const bSel=styleBody.querySelector('select[data-sp="layer.blend"]');
    if(bSel)bSel.value=l.blend;
    const openFxGrad=()=>{
      openGradDialog({
        stops:fx.gradOverlay.stops.map(s=>({...s})),
        onApply:(newStops)=>{
          fx.gradOverlay.stops=newStops.map(s=>({...s}));
          fx.gradOverlay.c1=newStops[0]?.color||fx.gradOverlay.c1;
          fx.gradOverlay.c2=newStops.at(-1)?.color||fx.gradOverlay.c2;
          fx.gradOverlay.on=true;
          renderStylePane();
          if($("ps-style-preview").checked)render();
        }
      });
    };
    if($("ps-fx-grad-edit"))$("ps-fx-grad-edit").onclick=openFxGrad;
    if($("ps-fx-grad-edit-btn"))$("ps-fx-grad-edit-btn").onclick=openFxGrad;

    const applySp=(spKey,val)=>{
      const dot=spKey.lastIndexOf("."),grp=spKey.slice(0,dot),prop=spKey.slice(dot+1);
      if(grp==="layer")l[prop]=val;
      else if(grp==="fx")fx[prop]=val;
      else{
        const target=getStyleTarget(fx,grp);
        if(target){target[prop]=val;target.on=true;renderStyleChecks()}
      }
      fx.stroke=fx.strokes[0];fx.dropShadow=fx.dropShadows[0];
      paintStyleSample(fx,l);
      if($("ps-style-preview").checked)render();
    };
    for(const inp of styleBody.querySelectorAll("[data-sp]")){
      inp.oninput=inp.onchange=()=>{
        const spKey=inp.dataset.sp;
        const prop=spKey.slice(spKey.lastIndexOf(".")+1);
        const val=inp.type==="checkbox"?inp.checked:inp.type==="range"?Number(inp.value):inp.value;
        if(inp.type==="range"){
          const field=inp.closest(".ps-field"),out=field?.querySelector("output");
          if(out)out.textContent=val+(prop==="opacity"||prop==="fillOpacity"||prop==="spread"||prop==="scale"?"%":prop==="angle"?"°":" px");
          const dial=field?.querySelector(".ps-angle-dial");
          if(dial)dial.style.setProperty("--ang",(-Number(val))+"deg");
        }
        const applyVal=prop==="angle"&&(spKey.startsWith("gradOverlay")||spKey.startsWith("dropShadow")||spKey.startsWith("innerShadow"))?styleAngFromPs(spKey,val):val;
        applySp(spKey,applyVal);
        if(spKey==="gradOverlay.reverse"){
          const pv=$("ps-fx-grad-edit");if(pv)pv.style.background=gradCss(fx.gradOverlay.stops,fx.gradOverlay.reverse);
        }
      };
    }
    for(const dial of styleBody.querySelectorAll(".ps-angle-dial")){
      const spKey=dial.dataset.dial;
      const upd=e=>{
        const r=dial.getBoundingClientRect();
        const screenDeg=Math.atan2(e.clientY-(r.top+r.height/2),e.clientX-(r.left+r.width/2))*180/Math.PI;
        const psDeg=Math.round(((-screenDeg)%360+360)%360);
        dial.style.setProperty("--ang",(-psDeg)+"deg");
        const field=dial.closest(".ps-field"),rngEl=field?.querySelector('input[type="range"]'),out=field?.querySelector("output");
        if(rngEl)rngEl.value=String(psDeg);
        if(out)out.textContent=psDeg+"°";
        applySp(spKey,styleAngFromPs(spKey,psDeg));
      };
      let dragging=false;
      dial.onpointerdown=e=>{dragging=true;dial.setPointerCapture(e.pointerId);upd(e)};
      dial.onpointermove=e=>{if(dragging)upd(e)};
      dial.onpointerup=dial.onpointercancel=()=>{dragging=false};
    }
    paintStyleSample(fx,l);
  }
  function renderStyleChecks(){
    if(!styleLayer)return;
    const fx=normalizeFX(styleLayer.fx);
    for(const cb of styleList.querySelectorAll("[data-style-en]")){
      const t=getStyleTarget(fx,cb.dataset.styleEn);
      cb.checked=!!t?.on;
    }
  }
  function openStyleDialog(layer,tab="blend"){
    if(!layer||layer.isFolder){toast("请选择普通图层或文字图层");return}
    styleLayer=layer;
    styleLayer.fx=normalizeFX(styleLayer.fx);
    styleBackup={blend:layer.blend,opacity:layer.opacity,fx:cloneFX(layer.fx)};
    $("ps-style-layer-name").textContent=layer.name;
    styleTab=tab==="backdropBlur"?"blend":tab;renderStylePane();
    styleDlg.showModal();
  }
  styleList.addEventListener("click",e=>{
    if(!styleLayer)return;
    const fx=normalizeFX(styleLayer.fx);styleLayer.fx=fx;
    const addBtn=e.target.closest("[data-style-add]");
    if(addBtn){
      e.stopPropagation();
      const kind=addBtn.dataset.styleAdd;
      if(kind==="stroke"){
        const next=defaultStroke();next.on=true;next.size=Math.min(60,(fx.strokes.at(-1)?.size||4)+4);next.color="#0f172a";
        fx.strokes.push(next);styleTab="stroke:"+(fx.strokes.length-1);
      }else if(kind==="dropShadow"){
        const next=defaultDropShadow();next.on=true;next.dist=16;next.size=22;
        fx.dropShadows.push(next);styleTab="dropShadow:"+(fx.dropShadows.length-1);
      }
      renderStylePane();if($("ps-style-preview").checked)render();return;
    }
    const delBtn=e.target.closest("[data-style-del]");
    if(delBtn){
      e.stopPropagation();
      const [kind,idxStr]=delBtn.dataset.styleDel.split(":"),idx=Number(idxStr);
      if(kind==="stroke"&&fx.strokes.length>1){fx.strokes.splice(idx,1);fx.stroke=fx.strokes[0];styleTab="stroke:0"}
      else if(kind==="dropShadow"&&fx.dropShadows.length>1){fx.dropShadows.splice(idx,1);fx.dropShadow=fx.dropShadows[0];styleTab="dropShadow:0"}
      renderStylePane();if($("ps-style-preview").checked)render();return;
    }
    const cb=e.target.closest("[data-style-en]");
    if(cb){
      const t=getStyleTarget(fx,cb.dataset.styleEn);
      if(t)t.on=cb.checked;
      styleTab=cb.dataset.styleEn;renderStylePane();
      if($("ps-style-preview").checked)render();
      return;
    }
    const row=e.target.closest(".ps-style-row");
    if(row){styleTab=row.dataset.styleTab;renderStylePane()}
  });
  $("ps-style-preview").onchange=()=>render();
  $("ps-style-clear").onclick=()=>{
    if(!styleLayer)return;
    styleLayer.fx=defaultFX();styleTab="blend";renderStylePane();render();
  };
  $("ps-style-ok").onclick=()=>{
    styleDlg.close();styleBackup=null;styleLayer=null;
    render();renderLayerList();syncFXQuickPane();pushHistory("图层样式");
  };
  for(const b of styleDlg.querySelectorAll("[data-close-style]"))b.onclick=()=>{
    if(styleLayer&&styleBackup){
      styleLayer.blend=styleBackup.blend;styleLayer.opacity=styleBackup.opacity;styleLayer.fx=styleBackup.fx;
      render();
    }
    styleBackup=null;styleLayer=null;styleDlg.close();
  };

  /* ---------- 右侧快捷 FX 面板同步 ---------- */
  function syncFXQuickPane(){
    const l=activeLayer();if(!l)return;
    const fx=l.fx||defaultFX();
    $("ps-fx-stroke-on").checked=!!fx.stroke.on;$("ps-fx-stroke-color").value=fx.stroke.color;$("ps-fx-stroke-size").value=fx.stroke.size;$("ps-fx-stroke-size-val").textContent=fx.stroke.size+" px";
    $("ps-fx-shadow-on").checked=!!fx.dropShadow.on;$("ps-fx-shadow-color").value=fx.dropShadow.color;$("ps-fx-shadow-blur").value=fx.dropShadow.size;$("ps-fx-shadow-blur-val").textContent=fx.dropShadow.size+" px";
    $("ps-fx-glow-on").checked=!!fx.outerGlow.on;$("ps-fx-glow-color").value=fx.outerGlow.color;$("ps-fx-glow-blur").value=fx.outerGlow.size;$("ps-fx-glow-blur-val").textContent=fx.outerGlow.size+" px";
  }
  function bindFXQuick(){
    const apply=(fn)=>{const l=activeLayer();if(!l||l.isFolder)return;fn(l.fx);render();renderLayerList()};
    $("ps-fx-stroke-on").onchange=e=>{apply(fx=>{fx.stroke.on=e.target.checked});pushHistory("描边开关")};
    $("ps-fx-stroke-color").oninput=e=>apply(fx=>{fx.stroke.color=e.target.value;fx.stroke.on=true;$("ps-fx-stroke-on").checked=true});
    $("ps-fx-stroke-size").oninput=e=>{$("ps-fx-stroke-size-val").textContent=e.target.value+" px";apply(fx=>{fx.stroke.size=Number(e.target.value);fx.stroke.on=true;$("ps-fx-stroke-on").checked=true})};
    $("ps-fx-shadow-on").onchange=e=>{apply(fx=>{fx.dropShadow.on=e.target.checked});pushHistory("投影开关")};
    $("ps-fx-shadow-color").oninput=e=>apply(fx=>{fx.dropShadow.color=e.target.value;fx.dropShadow.on=true;$("ps-fx-shadow-on").checked=true});
    $("ps-fx-shadow-blur").oninput=e=>{$("ps-fx-shadow-blur-val").textContent=e.target.value+" px";apply(fx=>{fx.dropShadow.size=Number(e.target.value);fx.dropShadow.on=true;$("ps-fx-shadow-on").checked=true})};
    $("ps-fx-shadow-x").oninput=$("ps-fx-shadow-y").oninput=()=>{
      const dx=Number($("ps-fx-shadow-x").value),dy=Number($("ps-fx-shadow-y").value);
      $("ps-fx-shadow-x-val").textContent=dx;$("ps-fx-shadow-y-val").textContent=dy;
      apply(fx=>{fx.dropShadow.dist=Math.round(Math.hypot(dx,dy));fx.dropShadow.angle=Math.round((Math.atan2(dy,dx)*180/Math.PI+360)%360);fx.dropShadow.on=true;$("ps-fx-shadow-on").checked=true});
    };
    $("ps-fx-glow-on").onchange=e=>{apply(fx=>{fx.outerGlow.on=e.target.checked});pushHistory("外发光开关")};
    $("ps-fx-glow-color").oninput=e=>apply(fx=>{fx.outerGlow.color=e.target.value;fx.outerGlow.on=true;$("ps-fx-glow-on").checked=true});
    $("ps-fx-glow-blur").oninput=e=>{$("ps-fx-glow-blur-val").textContent=e.target.value+" px";apply(fx=>{fx.outerGlow.size=Number(e.target.value);fx.outerGlow.on=true;$("ps-fx-glow-on").checked=true})};
  }
  bindFXQuick();

  /* ---------- 图层列表 UI（支持拖拽排序、蒙版、文件夹、fx 标记、双击编辑） ---------- */
  function updateActiveThumb(){
    const l=activeLayer();if(!l||l.isFolder)return;
    const item=layerListEl.querySelector(`.ps-layer-item[data-id="${l.id}"] .main-thumb canvas`);
    if(item&&!l.textData)paintLayerThumbnail(item,l);
    if(l.mask){
      const mitem=layerListEl.querySelector(`.ps-layer-item[data-id="${l.id}"] .mask-thumb canvas`);
      if(mitem)fitLayerThumb(mitem,l.mask);
    }
  }
  function paintLayerThumbnail(dest,l){
    const p=layerPixels.read(l);
    if(p)layerPixels.thumbnail(p,dest);else fitLayerThumb(dest,l.canvas);
  }
  function fitLayerThumb(dest,src){
    const c=dest.getContext("2d"),k=Math.min(dest.width/src.width,dest.height/src.height);
    const w=Math.max(1,Math.round(src.width*k)),h=Math.max(1,Math.round(src.height*k));
    c.clearRect(0,0,dest.width,dest.height);c.imageSmoothingQuality="high";
    c.drawImage(src,Math.floor((dest.width-w)/2),Math.floor((dest.height-h)/2),w,h);
  }
  function layerEffects(fx){
    const rows=[],add=(v,label,tab)=>{if(v?.on||v?._muted)rows.push({v,label,tab})};
    fx?.strokes?.forEach((v,i)=>add(v,"描边"+(i?" "+(i+1):""),"stroke:"+i));
    for(const [key,label] of Object.entries({innerShadow:"内阴影",innerGlow:"内发光",colorOverlay:"颜色叠加",gradOverlay:"渐变叠加",outerGlow:"外发光",backdropBlur:"背景模糊"}))add(fx?.[key],label,key);
    fx?.dropShadows?.forEach((v,i)=>add(v,"投影"+(i?" "+(i+1):""),"dropShadow:"+i));
    return rows;
  }
  const foldedEffects=new WeakSet();
  function effectPanel(l,el,eye){
    const effects=layerEffects(l.fx);
    if(!effects.length)return;
    const panel=document.createElement("div"),toggle=document.createElement("button");
    panel.className="ps-layer-effects";panel.dataset.owner=l.id;
    toggle.className="ps-effects-toggle";toggle.type="button";toggle.title="展开或收起图层效果";
    const fold=()=>{
      panel.hidden=foldedEffects.has(l);toggle.setAttribute("aria-expanded",String(!panel.hidden));
      toggle.innerHTML='<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m3 10 5-5 5 5"/></svg>';
    };
    fold();el.append(toggle);
    toggle.onclick=e=>{e.stopPropagation();if(panel.hidden)foldedEffects.delete(l);else foldedEffects.add(l);fold()};
    for(const entry of [null,...effects]){
      const row=document.createElement("div"),name=document.createElement("button"),switcher=eye.cloneNode(true);
      row.className="ps-fx-entry";name.type="button";name.textContent=entry?.label||"效果";
      const visible=entry?entry.v.on:effects.some(it=>it.v.on);
      switcher.classList.toggle("is-off",!visible);
      switcher.title=(visible?"隐藏":"显示")+name.textContent;switcher.setAttribute("aria-label",switcher.title);
      switcher.setAttribute("aria-pressed",String(!!visible));
      switcher.onclick=()=>{
        const restoreGroup=!entry&&!visible&&effects.some(it=>it.v._groupMute);
        for(const {v} of entry?[entry]:effects){
          if(!entry&&visible&&!v.on)continue;
          if(restoreGroup&&!v._groupMute)continue;
          v.on=!visible;v._muted=visible;v._groupMute=!entry&&visible;
        }
        changed((visible?"隐藏":"显示")+name.textContent);
      };
      name.onclick=()=>{selectRow(l,false);openStyleDialog(l,entry?.tab||"blend")};
      row.append(switcher,name);panel.append(row);
    }
    return panel;
  }
  // 使用指针捕获。原生 HTML 拖放会把文本传给 Edge 的拖动搜索，尤其是 Alt 和 fx。
  function installLayerDrag(){
    let drag=null,raf=0,suppress=false;
    const rows=()=>Array.from(layerListEl.querySelectorAll(".ps-layer-item"));
    let seam=null;
    function clipBoundary(e){
      if(!e.altKey||drag||e.pointerType==="touch"||e.target.closest("input,textarea,.ps-layer-fx-tag"))return null;
      const row=e.target.closest(".ps-layer-item");
      // 依据下方图层的顶部命中分界线，兼容上层展开的效果条目与图层间距。
      const y=e.clientY;
      if(row){const b=row.getBoundingClientRect();if(y>b.top+5&&y<b.bottom-5)return null}
      const list=rows();
      for(let i=1;i<list.length;i++){
        const upper=list[i-1],idx=+upper.dataset.idx,layer=layers[idx],under=layers[idx-1];
        if(+list[i].dataset.idx!==idx-1||!layer||!under||layer.isFolder||under.isFolder||under.folderId!==layer.folderId)continue;
        if(Math.abs(list[i].getBoundingClientRect().top-y)<=5)return list[i];
      }
      return null;
    }
    function markSeam(row){
      if(seam===row)return;
      seam?.classList.remove("is-clip-boundary");seam=row;
      seam?.classList.add("is-clip-boundary");
    }
    layerListEl.addEventListener("pointermove",e=>markSeam(clipBoundary(e)));
    layerListEl.addEventListener("pointerleave",()=>markSeam(null));
    window.addEventListener("keyup",e=>{if(e.key==="Alt")markSeam(null)});
    window.addEventListener("blur",()=>markSeam(null));
    layerListEl.addEventListener("pointerdown",e=>{
      if(e.button!==0||!e.isPrimary)return;
      const lower=clipBoundary(e);if(!lower)return;
      e.preventDefault();e.stopImmediatePropagation();markSeam(null);
      suppress=true;setTimeout(()=>{suppress=false},350);
      focusLayers([layers[Number(lower.dataset.idx)+1]]);toggleClip();
    },true);
    function clear(){
      if(!drag)return;
      cancelAnimationFrame(raf);
      if(drag.timer)clearTimeout(drag.timer);
      drag.mark?.removeAttribute("data-drop");drag.ghost?.remove();
      drag.row.classList.remove("is-source","is-longpress");
      layerListEl.classList.remove("is-layer-dragging");
      const id=drag.id;drag=null;
      if(layerListEl.hasPointerCapture(id))layerListEl.releasePointerCapture(id);
    }
    function update(){
      const d=drag;if(!d?.ghost)return;
      const rect=layerListEl.getBoundingClientRect(),x=d.x,y=d.y;
      let row=null,mode="",v=0;
      if(x>=rect.left-12&&x<=rect.right+12&&y>=rect.top-20&&y<=rect.bottom+22){
        const nodes=rows();
        const hit=document.elementFromPoint(clamp(x,rect.left+1,rect.right-1),clamp(y,rect.top+1,rect.bottom-1));
        const fxGroup=hit?.closest(".ps-layer-effects");
        row=hit?.closest(".ps-layer-item")||nodes.find(r=>r.dataset.id===fxGroup?.dataset.owner);
        if(!row||!layerListEl.contains(row)){
          let min=Infinity;
          for(const r of nodes){
            const b=r.getBoundingClientRect(),dist=Math.max(b.top-y,y-b.bottom,0);
            if(dist<min){min=dist;row=r}
          }
        }
        if(row){
          const b=row.getBoundingClientRect(),t=(y-b.top)/Math.max(1,b.height);
          mode=d.fx?"fx":t>.2&&t<.8&&row.classList.contains("is-folder")&&!d.src.isFolder?"into":t<.5?"above":"below";
          const other=layers[+row.dataset.idx];
          if(other?.background&&!d.fx)mode="above";
          if(row===d.row&&(!d.alt||d.fx)||d.fx&&row.classList.contains("is-folder")||!d.alt&&!d.fx&&chosen(d.src)&&other&&chosen(other))row=null;
        }
        const edge=Math.min(25,rect.height*.2);
        v=y<rect.top+edge?-Math.ceil((rect.top+edge-y)/3):y>rect.bottom-edge?Math.ceil((y-rect.bottom+edge)/3):0;
      }
      if(d.mark!==row||mode!==d.mode){
        d.mark?.removeAttribute("data-drop");d.mark=row;d.mode=mode;
        row?.setAttribute("data-drop",mode);
      }
      const label=d.fx?(d.alt?"复制效果":"移动效果"):(d.alt?"复制":"移动");
      d.ghost.textContent=(row?label:"取消")+"  ·  "+d.src.name;
      d.ghost.style.transform="translate("+clamp(x+13,4,innerWidth-d.ghost.offsetWidth-6)+"px,"+clamp(y+13,4,innerHeight-38)+"px)";
      cancelAnimationFrame(raf);
      if(v)raf=requestAnimationFrame(()=>{
        const before=layerListEl.scrollTop;layerListEl.scrollTop+=v;
        if(drag===d&&before!==layerListEl.scrollTop)update();
      });
    }
    function finish(e){
      const d=drag;
      if(!d||d.id!==e.pointerId)return;
      if(d.ghost){d.x=e.clientX;d.y=e.clientY;update()}
      const to=d.mark&&layers.find(l=>String(l.id)===d.mark.dataset.id);
      const moved=!!d.ghost||d.scrolling||d.long;
      clear();
      if(!moved)return;
      suppress=true;setTimeout(()=>{suppress=false},300);
      if(!d.ghost&&d.long){layerMenu({preventDefault(){},stopPropagation(){},clientX:d.x,clientY:d.y,target:d.row},d.src);return}
      if(!d.ghost||!to||!layers.includes(d.src))return;
      if(d.fx)copyLayerStyleTo(d.src,to,!d.alt);
      else if(d.alt)duplicateLayerForDrag(d.src,to,d.mode==="above",d.mode==="into");
      else reorder(d.src,to,d.mode==="above",d.mode==="into");
      const active=layerListEl.querySelector(".ps-layer-item.is-active");
      active?.scrollIntoView({block:"nearest",inline:"nearest"});
    }
    layerListEl.addEventListener("dragstart",e=>e.preventDefault());
    layerListEl.addEventListener("click",e=>{if(suppress){e.preventDefault();e.stopImmediatePropagation();suppress=false}},true);
    layerListEl.addEventListener("pointerdown",e=>{
      suppress=false;
      if(e.button!==0||!e.isPrimary||e.target.closest("button,input,select,textarea,[contenteditable]"))return;
      const row=e.target.closest(".ps-layer-item");if(!row)return;
      const src=layers[Number(row.dataset.idx)];if(!src)return;
      clear();
      if(document.activeElement?.matches("input,select")&&!layerListEl.contains(document.activeElement))document.activeElement.blur();
      const fx=!!e.target.closest(".ps-layer-fx-tag"),touch=e.pointerType==="touch";
      const d=drag={id:e.pointerId,row,src,fx,touch,x:e.clientX,y:e.clientY,ox:e.clientX,oy:e.clientY,alt:!!e.altKey||touch&&fx,scroll:layerListEl.scrollTop};
      if(touch&&!fx)d.timer=setTimeout(()=>{
        if(drag===d&&!d.scrolling){d.long=true;row.classList.add("is-longpress")}
      },430);
      if(!touch)e.preventDefault();
    });
    window.addEventListener("pointermove",e=>{
      const d=drag;if(!d||e.pointerId!==d.id)return;
      const dist=Math.hypot(e.clientX-d.ox,e.clientY-d.oy);
      if(!d.ghost&&!d.scrolling&&dist<(d.touch?7:4))return;
      e.preventDefault();d.x=e.clientX;d.y=e.clientY;
      if(!layerListEl.hasPointerCapture(d.id))layerListEl.setPointerCapture(d.id);
      if(d.touch&&!d.fx&&!d.long){
        clearTimeout(d.timer);d.scrolling=true;layerListEl.scrollTop=d.scroll-(d.y-d.oy);return;
      }
      if(!d.ghost){
        d.row.classList.add("is-source");layerListEl.classList.add("is-layer-dragging");
        d.ghost=document.createElement("div");d.ghost.className="ps-drop-ghost";app.append(d.ghost);
      }
      d.alt=d.alt||e.altKey;update();
    },{capture:true,passive:false});
    window.addEventListener("pointerup",finish,true);
    window.addEventListener("pointercancel",clear,true);
    window.addEventListener("blur",clear);
    layerListEl.addEventListener("lostpointercapture",e=>{if(drag?.id===e.pointerId)clear()});
    window.addEventListener("keydown",e=>{
      if(!drag)return;
      if(e.key==="Escape"){clear();suppress=true;e.preventDefault();e.stopPropagation()}
      if(e.key==="Alt"){drag.alt=true;update()}
    },true);
    layerListEl.addEventListener("contextmenu",e=>{if(drag?.touch||drag?.ghost||suppress){e.preventDefault();e.stopPropagation()}},true);
  }
  installLayerDrag();
  function copyLayerStyleTo(src,dst,move=false){
    if(!src||!dst||src===dst)return false;
    if(dst.isFolder){toast("不能把图层样式复制到图层组，请拖到组内图层上");return false}
    if(!layerEffects(src.fx).length)return false;
    const fill=dst.fx.fillOpacity;
    dst.fx=cloneFX(src.fx);dst.fx.fillOpacity=fill;
    if(move)src.fx={...defaultFX(),fillOpacity:src.fx.fillOpacity};
    focusLayers([dst]);changed(move?"移动图层样式":"复制图层样式（Alt 拖动 fx）");
    return true;
  }
  function duplicateLayerForDrag(src,to,above,into){
    if(!src||!to)return;
    if(src.isFolder&&(to===src||to.folderId===src.id)){toast("不能把图层组复制到它自己里面");return}
    if(src.isFolder&&to.id===src.id)return;
    const prev=activeLayer();
    if(!chosen(src))focusLayers([src]);
    else if(src!==activeLayer())focusLayers([...layers.filter(x=>x!==src&&chosen(x)),src]);
    copyLayers({linkedSmart:true});
    const copy=activeLayer();
    if(copy?.background){copy.background=false;copy.lockPos=false}
    if(copy&&copy!==to)reorder(copy,to,above,into,"复制图层（Alt 拖动）");
    else if(copy)changed("复制图层（Alt 拖动）");
    else if(prev)focusLayers([prev]);
  }
  const lockFields=[["ps-alpha","alphaLock","锁定透明像素"],["ps-lock-pixels","pixelLock","锁定图像像素"],["ps-lock-pos","lockPos","锁定位置"]];
  function pixelLayer(l){return !!l&&!l.isFolder&&!l.adjustment&&!l.smart&&!l.shapeData&&!l.textData}
  function lockable(l,key){return !!l&&!l.background&&(key==="lockPos"?!l.isFolder:pixelLayer(l))}
  for(const [id,key,label] of lockFields){
    $(id).onclick=()=>{
      const ls=targets().filter(l=>lockable(l,key));if(!ls.length)return;
      const on=!ls.every(l=>l[key]);for(const l of ls)l[key]=on;
      changed(on?label:"取消"+label);
    };
  }
  function closePercentPop(except=null){
    for(const el of document.querySelectorAll(".ps-percent"))if(el!==except){
      el.querySelector("button").setAttribute("aria-expanded","false");el.querySelector(".ps-percent-pop").hidden=true;
    }
  }
  document.addEventListener("pointerdown",e=>closePercentPop(e.target.closest(".ps-percent")),true);
  window.addEventListener("keydown",e=>{
    if(e.key==="Escape"&&document.querySelector(".ps-percent-pop:not([hidden])")){
      e.stopPropagation();e.preventDefault();closePercentPop();
    }
  },true);
  function bindLayerPercent(id,fill){
    const range=$(id),box=$(id+"-num"),panel=$(id+"-pop"),root=range.closest(".ps-percent"),b=root.querySelector("button");
    const out=fill?$("ps-fill-value"):layerOpVal;
    let altered=false;
    b.onclick=()=>{
      closePercentPop(root);panel.hidden=!panel.hidden;
      b.setAttribute("aria-expanded",String(!panel.hidden));
      if(!panel.hidden)range.focus({preventScroll:true});
    };
    root.addEventListener("focusout",e=>{if(e.relatedTarget&&!root.contains(e.relatedTarget))closePercentPop()});
    function preview(n){
      if(!Number.isFinite(n)||!activeLayer())return;
      const v=clamp(Math.round(n),0,100);
      for(const l of layers.filter(chosen)){
        if(fill&&l.isFolder)continue;
        if((fill?l.fx.fillOpacity:l.opacity)===v)continue;
        if(fill)l.fx.fillOpacity=v;else l.opacity=v;altered=true;
      }
      range.value=v;out.textContent=v+"%";if(box!==document.activeElement)box.value=v;
      if(altered)render();
    }
    function commit(){
      if(!activeLayer()){altered=false;return}
      box.value=range.value;
      if(!altered)return;
      altered=false;changed(fill?"图层填充":"图层不透明度");
    }
    range.oninput=()=>{box.value=range.value;preview(range.valueAsNumber)};
    range.onchange=commit;
    box.oninput=()=>preview(box.valueAsNumber);
    box.onchange=commit;
    box.onkeydown=e=>{if(e.key==="Enter")box.blur()};
    box.onblur=()=>{if(!box.value)box.value=range.value};
  }
  bindLayerPercent("ps-layer-opacity",false);bindLayerPercent("ps-fill",true);
  function syncLayerControls(){
    syncProperties();
    syncInspectorProps();
    const l=activeLayer();
    for(const el of [blendSel,layerOpRange,$("ps-fill"),$("ps-alpha"),$("ps-more"),$("ps-layer-fx-btn"),$("ps-layer-mask"),$("ps-layer-dup"),$("ps-layer-del"),$("ps-layer-merge")])el.disabled=!l;
    for(const el of layerListEl.children){
      const row=layers[Number(el.dataset.idx)];if(!row)continue;
      el.classList.toggle("is-active",chosen(row));
      el.querySelector(".main-thumb")?.classList.toggle("is-target",row===l&&!editingMask);
      el.querySelector(".mask-thumb")?.classList.toggle("is-target",row===l&&editingMask);
    }
    if(drawingMode?.on())drawingMode.sync();
    for(const [id,key] of lockFields){
      const lockedVector=key!=="lockPos"&&(l?.shapeData||l?.textData||l?.smart);
      $(id).disabled=!l||!targets().some(t=>lockable(t,key));
      $(id).setAttribute("aria-pressed",String(!!l?.[key]||!!lockedVector));
    }
    for(const id of ["ps-layer-opacity","ps-fill"]){
      const box=$(id+"-num"),b=box.closest(".ps-percent").querySelector("button");
      b.disabled=box.disabled=!l||id==="ps-fill"&&l.isFolder;
      if(box!==document.activeElement)box.value=!l?"":id==="ps-fill"?l.fx.fillOpacity??100:l.opacity;
      if(b.disabled&&b.getAttribute("aria-expanded")==="true")closePercentPop();
    }
    blendSel.querySelector('option[value="pass-through"]').hidden=!l?.isFolder;
    $("ps-layer-merge").title=isClipBase(l)?"合并剪贴蒙版":multi.size?"合并图层":"向下合并";
    if(!l){
      blendSel.value="";layerOpVal.textContent="—";$("ps-fill-value").textContent="—";
      $("ps-alpha").setAttribute("aria-pressed","false");updateDocTab();return;
    }
    blendSel.value=l.blend;layerOpRange.value=l.opacity;layerOpVal.textContent=l.opacity+"%";
    $("ps-fill").value=l.fx.fillOpacity??100;$("ps-fill-value").textContent=$("ps-fill").value+"%";
    $("ps-fill").disabled=l.isFolder;
    updateDocTab();
  }
  function changed(label,damage=null){
    for(let i=0;i<layers.length;i++){
      const l=layers[i],below=layers[i-1];
      if(l.clipped&&(!below||below.isFolder||below.folderId!==l.folderId||below.adjustment&&!below.clipped))l.clipped=false;
    }
    render(damage);renderLayerList();syncFXQuickPane();pushHistory(label);scheduleAutosave()}
  function rename(l){
    const el=layerListEl.querySelector('[data-id="'+l.id+'"] .ps-layer-meta b');if(!el)return;
    const inp=document.createElement("input");inp.value=l.name;inp.className="ps-rename";el.replaceWith(inp);
    inp.onclick=inp.ondblclick=e=>e.stopPropagation();
    inp.onkeydown=e=>{if(e.isComposing)return;if(e.key==="Escape")inp.value=l.name;if(["Enter","Escape"].includes(e.key))inp.blur()};
    inp.onblur=()=>{const name=inp.value.trim();if(name&&name!==l.name){l.name=name;pushHistory("重命名图层")}renderLayerList()};
    inp.focus();inp.select();
  }
  function convertBackgroundToNormal(l,label="转换为普通图层"){
    if(!l||!l.background)return;
    l.background=false;l.alphaLock=false;l.pixelLock=false;l.lockPos=false;
    if(l.name==="背景")l.name="图层 0";
    changed(label);
  }
  function reorder(l,to,above=false,into=false,label="调整图层顺序"){
    if(!l||!to)return;
    const copying=label==="复制图层（Alt 拖动）";
    const selected=chosen(l)?layers.filter(chosen):[l],set=new Set(selected);
    const picked=x=>set.has(x);
    const roots=selected.filter(x=>!ancestorMatches(x,picked));
    const block=layers.filter(x=>picked(x)||ancestorMatches(x,picked)),moving=new Set(block);
    const finishCopy=()=>{if(copying)changed(label)};
    if(moving.has(to)){finishCopy();return}
    if(block.some(x=>x.background)){toast("背景图层不能移动");return}
    const oldLinks=clipLinks();
    const hasGroup=roots.some(x=>x.isFolder);
    if(hasGroup)for(let n=0;n<layers.length&&parent(to)&&!moving.has(parent(to));n++)to=parent(to);
    if(to.background){above=true;into=false}
    const inside=into&&to.isFolder&&!hasGroup;
    const folder=inside?to.id:to.folderId||0;
    const next=layers.filter(x=>!moving.has(x));
    let pos=next.indexOf(to)+(above&&!inside?1:0);
    if(to.isFolder&&!above&&!inside)while(pos>0&&ancestorMatches(next[pos-1],g=>g===to))pos--;
    next.splice(pos,0,...block);
    if(next.every((x,i)=>x===layers[i])&&roots.every(x=>x.folderId===folder)){finishCopy();return}
    if(inside)to.folded=false;
    for(const x of roots)x.folderId=folder;
    layers=next;
    restoreClipLinks(oldLinks,moving);
    focusLayers([...selected.filter(x=>x!==l),l]);changed(label);
  }
  function toggleClip(){
    const l=activeLayer(),below=layers[activeIdx-1];
    if(!l)return;
    if(!l.clipped&&(!below||l.isFolder||below.isFolder||below.folderId!==l.folderId||below.adjustment&&!below.clipped)){
      toast("请在同组内的底图上方创建剪贴蒙版");return;
    }
    if(l.clipped)releaseClipsFrom(activeIdx);
    else l.clipped=true;
    changed(l.clipped?"创建剪贴蒙版":"释放剪贴蒙版");
  }

  /* ---------- 智能对象：原始像素源、链接副本、内容编辑与栅格化 ---------- */
  function convertToSmartObject(l=activeLayer(),opts={}){
    if(!l){toast("请先选择要转换的图层");return}
    if(l.isFolder){toast("图层组不能转换为智能对象");return}
    if(l.adjustment){toast("调整图层暂不支持转换为智能对象");return}
    if(l.smart){toast("该图层已经是智能对象");return}
    commitTransform();commitTextEdit();
    if(l.shapeData&&!l._shapeClipped){
      if(!storeSmartShape(l,l.shapeData))return;
      l.shapeData=null;
      if(!opts.noHistory)changed("转换为智能对象");
      if(!opts.silent)toast("已保留可编辑的形状属性");
      return;
    }
    const base=snapshot(l);
    const bounds=findContentBounds(base.src,true);
    if(!bounds||!hasOpaquePixels(base.src)){
      toast("当前图层没有可转换的像素内容");return;
    }
    const source=makeCanvas(bounds.w,bounds.h);
    source.getContext("2d").drawImage(base.src,bounds.x,bounds.y,bounds.w,bounds.h,0,0,bounds.w,bounds.h);
    const ox=(base.b?.x||0)+bounds.x,oy=(base.b?.y||0)+bounds.y;
    l.smart={
      sourceId:nextSmartId(),
      source,
      matrix:[1,0,0,1,ox,oy],
      sourceW:bounds.w,
      sourceH:bounds.h,
      version:1,
      filters:[]
    };
    l.textData=null;
    l.shapeData=null;
    renderSmartLayer(l);
    render();renderLayerList();
    if(!opts.noHistory)pushHistory("转换为智能对象");
    if(!opts.silent)toast("已转换为智能对象，缩放、旋转和翻转都会保留原始清晰度");
  }
  function rasterizeSmartLayers(list){
    const targets=(list||layers.filter(l=>chosen(l))).filter(l=>l?.smart&&!l.isFolder);
    if(!targets.length){toast("当前图层不是智能对象");return}
    commitTransform();
    for(const l of targets)l.smart=null;
    render();renderLayerList();
    pushHistory(targets.length>1?"栅格化多个智能对象":"栅格化智能对象");
    toast("已栅格化，当前变换结果已烘焙为普通像素图层");
  }
  let smartEdit=null;
  function closeSmartEditor(){
    const dlg=$("ps-smart-dialog");
    if(dlg?.open)dlg.close();
    smartEdit=null;
  }
  function openSmartEditor(l=activeLayer()){
    if(!l?.smart?.source){toast("请选择智能对象图层");return}
    commitTransform();commitTextEdit();
    const source=l.smart.source;
    const canvas=$("ps-smart-canvas");
    canvas.width=source.width;canvas.height=source.height;
    const ctx=canvas.getContext("2d");
    ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(source,0,0);
    smartEdit={
      layer:l,sourceId:l.smart.sourceId,
      original:cloneCanvas(source),canvas,ctx,
      drawing:false,last:null
    };
    $("ps-smart-title").textContent=`编辑智能对象内容 — ${l.name}`;
    $("ps-smart-color").value=fgColor||"#111111";
    $("ps-smart-size").value=Math.max(2,Math.min(48,Math.round(source.width/80)));
    $("ps-smart-size-val").textContent=$("ps-smart-size").value+" px";
    $("ps-smart-erase").checked=false;
    $("ps-smart-dialog").showModal();
  }
  function smartEditorPoint(e){
    const canvas=smartEdit.canvas,r=canvas.getBoundingClientRect();
    return {
      x:(e.clientX-r.left)*canvas.width/r.width,
      y:(e.clientY-r.top)*canvas.height/r.height
    };
  }
  function bindSmartEditor(){
    const canvas=$("ps-smart-canvas");
    canvas.addEventListener("pointerdown",e=>{
      if(!smartEdit||smartEdit.drawing||e.button!==0)return;
      if(e.pointerType!=="pen"&&brushes.penOnly()){e.preventDefault();return}
      e.preventDefault();canvas.setPointerCapture(e.pointerId);
      smartEdit.pointerId=e.pointerId;
      smartEdit.drawing=true;smartEdit.last=smartEditorPoint(e);
      const p=smartEdit.last,ctx=smartEdit.ctx;
      ctx.save();
      ctx.globalCompositeOperation=$("ps-smart-erase").checked?"destination-out":"source-over";
      ctx.strokeStyle=$("ps-smart-color").value;
      ctx.fillStyle=$("ps-smart-color").value;
      ctx.lineWidth=Number($("ps-smart-size").value)||4;
      ctx.lineCap="round";ctx.lineJoin="round";
      ctx.beginPath();ctx.arc(p.x,p.y,ctx.lineWidth/2,0,Math.PI*2);ctx.fill();
      ctx.restore();
    });
    canvas.addEventListener("pointermove",e=>{
      if(!smartEdit?.drawing||smartEdit.pointerId!==e.pointerId)return;
      const p=smartEditorPoint(e),ctx=smartEdit.ctx,last=smartEdit.last;
      ctx.save();
      ctx.globalCompositeOperation=$("ps-smart-erase").checked?"destination-out":"source-over";
      ctx.strokeStyle=$("ps-smart-color").value;
      ctx.lineWidth=Number($("ps-smart-size").value)||4;
      ctx.lineCap="round";ctx.lineJoin="round";
      ctx.beginPath();ctx.moveTo(last.x,last.y);ctx.lineTo(p.x,p.y);ctx.stroke();
      ctx.restore();
      smartEdit.last=p;
    });
    const stop=e=>{
      if(!smartEdit||smartEdit.pointerId!==e.pointerId)return;
      smartEdit.drawing=false;smartEdit.pointerId=null;
    };
    for(const k of ["pointerup","pointercancel","lostpointercapture"])canvas.addEventListener(k,stop);
    canvas.addEventListener("contextmenu",e=>e.preventDefault());
    $("ps-smart-size").addEventListener("input",e=>{$("ps-smart-size-val").textContent=e.target.value+" px"});
    $("ps-smart-reset").onclick=()=>{
      if(!smartEdit)return;
      smartEdit.ctx.clearRect(0,0,smartEdit.canvas.width,smartEdit.canvas.height);
      smartEdit.ctx.drawImage(smartEdit.original,0,0);
    };
    $("ps-smart-clear").onclick=()=>{
      if(!smartEdit)return;
      smartEdit.ctx.clearRect(0,0,smartEdit.canvas.width,smartEdit.canvas.height);
    };
    $("ps-smart-cancel").onclick=closeSmartEditor;
    $("ps-smart-dialog").addEventListener("cancel",e=>{e.preventDefault();closeSmartEditor()});
    $("ps-smart-dialog").addEventListener("close",()=>{smartEdit=null});
    $("ps-smart-apply").onclick=()=>{
      if(!smartEdit)return;
      const {layer,canvas,sourceId}=smartEdit;
      if(layer.smart?.shape&&!confirm("保存像素编辑会将此形状和链接副本转为像素智能对象，无法继续修改圆角等形状属性。继续吗？"))return;
      const edited=cloneCanvas(canvas);
      const target=layer.smart?.source;
      if(!target){closeSmartEditor();return}
      const tctx=target.getContext("2d");
      tctx.clearRect(0,0,target.width,target.height);
      tctx.drawImage(edited,0,0);
      const newVersion=(layer.smart.version||1)+1;
      for(const other of layers){
        if(other.smart?.sourceId===sourceId){
          other.smart.shape=null;
          other.smart.version=newVersion;
          renderSmartLayer(other);
        }
      }
      render();renderLayerList();
      pushHistory("编辑智能对象内容");
      closeSmartEditor();
      toast("智能对象内容已更新，所有链接副本已同步");
    };
  }
  bindSmartEditor();
  /* ---------- 图层编组 / 排序 / 相邻选择（PS 标准快捷键） ---------- */
  function rootLayerUnits(){
    const folders=new Map(layers.filter(l=>l.isFolder).map(l=>[l.id,[]])),root=[];
    for(const l of layers)(folders.get(l.folderId)||root).push(l);
    function collect(list){
      return list.map(l=>l.isFolder?{folder:l,children:collect(folders.get(l.id)),sel:chosen(l)}:{layer:l,sel:chosen(l)});
    }
    return collect(root);
  }
  function flattenUnits(units){return units.flatMap(u=>u.folder?[...flattenUnits(u.children),u.folder]:[u.layer])}
  function reorderUnits(units,dir){
    const order=units.slice();
    if(dir==="up"){for(let i=order.length-2;i>=0;i--)if(order[i].sel&&!order[i+1].sel)[order[i],order[i+1]]=[order[i+1],order[i]]}
    else if(dir==="down"){for(let i=1;i<order.length;i++)if(order[i].sel&&!order[i-1].sel)[order[i],order[i-1]]=[order[i-1],order[i]]}
    else if(dir==="top")return [...order.filter(u=>!u.sel),...order.filter(u=>u.sel)];
    else if(dir==="bottom")return [...order.filter(u=>u.sel),...order.filter(u=>!u.sel)];
    return order;
  }
  function applyRootUnits(units,label){
    const next=flattenUnits(units);
    const bg=layers.find(l=>l.background);
    if(next.length!==layers.length||new Set(next).size!==layers.length){toast("图层组结构无效，已取消移动");return false}
    if(bg&&next[0]!==bg){toast("背景图层必须位于最底部");return false}
    if(next.length===layers.length&&next.every((l,i)=>l===layers[i])){toast("已到达图层顺序边界");return false}
    const active=activeLayer(),links=clipLinks(),moved=new Set(layers.filter(x=>chosen(x)||ancestorMatches(x,chosen)));
    layers=next;restoreClipLinks(links,moved);
    activeIdx=active?layers.indexOf(active):-1;
    changed(label);return true;
  }
  function moveSelectedLayers(dir){
    if(!layers.length)return;
    if(layers.some(l=>l.background&&chosen(l))){toast("背景图层不能调整顺序");return}
    if(!layers.some(chosen)){toast("请先选择图层");return}
    const order=units=>{
      for(const u of units)if(u.folder&&!u.sel)u.children=order(u.children);
      const bg=units[0]?.layer?.background;
      return bg?[units[0],...reorderUnits(units.slice(1),dir)]:reorderUnits(units,dir);
    };
    const units=order(rootLayerUnits());
    const label=dir==="top"?"图层置顶":dir==="bottom"?"图层置底":dir==="up"?"上移一层":"下移一层";
    applyRootUnits(units,label);
  }
  function groupSelected(){
    const selected=layers.filter(l=>chosen(l)&&!ancestorMatches(l,chosen));
    if(!selected.length)return;
    if(selected.some(l=>l.background)){toast("请先解除背景图层的锁定");return}
    const folderId=selected[0].folderId;
    if(selected.some(l=>l.folderId!==folderId)){toast("请先选择同一组中的图层");return}
    const links=clipLinks(),set=new Set(selected);
    for(const [child,base] of links)if(set.has(base))set.add(child);
    const kids=layers.filter(l=>set.has(l)||ancestorMatches(l,g=>set.has(g)));
    const block=new Set(kids);
    const pos=layers.slice(0,layers.indexOf(kids.at(-1))+1).filter(l=>!block.has(l)).length;
    const f=createLayer("组 "+(layers.filter(l=>l.isFolder).length+1),"transparent",{isFolder:true,folderId});
    layers=layers.filter(l=>!block.has(l));
    for(const k of set)k.folderId=f.id;
    layers.splice(pos,0,...kids,f);
    restoreClipLinks(links,block);
    focusLayers([f]);changed("编组图层");
  }
  function ungroupSelected(){
    const grouped=new Set(layers.filter(l=>l.isFolder&&chosen(l)));
    if(!grouped.size)for(const l of layers.filter(chosen))if(parent(l))grouped.add(parent(l));
    if(!grouped.size){toast("请先选择要取消编组的图层组");return}
    const links=clipLinks(),children=[];
    for(const l of layers){
      if(grouped.has(l)||!grouped.has(parent(l)))continue;
      for(let n=0;n<grouped.size&&grouped.has(parent(l));n++)l.folderId=parent(l).folderId;
      children.push(l);
    }
    layers=layers.filter(l=>!grouped.has(l));
    if(!layers.length)layers.push(createLayer("图层 1","transparent"));
    restoreClipLinks(links,new Set(children));
    focusLayers(children.length?children:[layers.at(-1)]);changed("取消编组");
  }
  function selectAdjacentLayer(dir,extend){
    const rows=[];
    for(let i=layers.length-1;i>=0;i--){const l=layers[i];if(foldedParent(l))continue;rows.push(l)}
    if(!rows.length)return;
    const cur=activeLayer();let idx=rows.indexOf(cur);
    if(extend&&idx>=0){
      const next=rows[clamp(idx+dir,0,rows.length-1)];
      if(next&&next!==cur)selectRow(next,true);
      return;
    }
    if(idx<0)idx=dir>0?-1:0;
    const next=rows[clamp(idx+dir,0,rows.length-1)];
    if(next)selectRow(next,false);
  }
  const menu=document.createElement("div");menu.className="ps-pop";menu.hidden=true;app.append(menu);
  function popup(e,entries){
    menu.replaceChildren();
    for(const entry of entries.filter(Boolean)){
      if(entry==="---"){const hr=document.createElement("hr");hr.className="ps-pop-sep";menu.append(hr);continue}
      if(entry.kind==="colors"){
        const bar=document.createElement("div");bar.className="ps-pop-colors";
        const cols=[["","无颜色"],["#ef4444","红"],["#f97316","橙"],["#eab308","黄"],["#22c55e","绿"],["#3b82f6","蓝"],["#a855f7","紫"],["#64748b","灰"]];
        for(const [hex,nm] of cols){
          const d=document.createElement("button");d.type="button";d.title=nm;
          d.className=(hex?"":"is-none")+(entry.current===hex?" is-cur":"");
          if(hex)d.style.background=hex;else d.textContent="⊘";
          d.onclick=()=>{menu.hidden=true;entry.onPick(hex)};
          bar.append(d);
        }
        menu.append(bar);continue;
      }
      const b=document.createElement("button");b.type="button";
      if(Array.isArray(entry)){
        const [label,run]=entry;b.textContent=label;
        b.onclick=()=>{menu.hidden=true;run()};
      }else{
        b.disabled=!!entry.disabled;
        if(entry.title)b.title=entry.title;
        if(entry.kbd){
          const row=document.createElement("span");row.className="ps-pop-row";
          const s1=document.createElement("span");s1.textContent=entry.label;
          const s2=document.createElement("span");s2.className="ps-pop-kbd";s2.textContent=entry.kbd;
          row.append(s1,s2);b.append(row);
        }else b.textContent=entry.label;
        if(!entry.disabled)b.onclick=()=>{menu.hidden=true;entry.run()};
      }
      menu.append(b);
    }
    menu.hidden=false;
    const r=e.currentTarget?.getBoundingClientRect?.()||{left:e.clientX||40,top:e.clientY||40};
    const x=e.clientX||r.left,y=e.clientY||r.top;
    const mw=menu.offsetWidth||216,mh=menu.offsetHeight||280;
    menu.style.left=clamp(x+mw>innerWidth-6?x-mw:x,6,Math.max(6,innerWidth-mw-6))+"px";
    menu.style.top=clamp(y+mh>innerHeight-6?y-mh:y,6,Math.max(6,innerHeight-mh-6))+"px";
    menu.querySelector("button:not(:disabled)")?.focus();
  }
  document.addEventListener("pointerdown",e=>{if(!menu.contains(e.target))menu.hidden=true},true);
  function isClipBase(l){
    const above=layers[layers.indexOf(l)+1];
    return !!l&&!l.clipped&&!l.isFolder&&!!above?.clipped&&above.folderId===l.folderId;
  }
  function stampVisible(){
    if(!activeLayer()&&!layers.length)return;
    commitTransform();commitTextEdit();render();
    const l=createLayer("盖印可见图层","transparent");
    l.ctx.drawImage(display,0,0);
    let pos=activeIdx>=0?activeIdx+1:layers.length;
    l.folderId=activeLayer()?.folderId||0;
    while(layers[pos]?.clipped&&layers[pos].folderId===l.folderId)pos++;
    layers.splice(pos,0,l);focusLayers([l]);changed("盖印可见图层");
  }
  function mergeClippingMask(base){
    if(!isClipBase(base))return;
    if(!pixelLayer(base)||base.pixelLock){toast("请先将剪贴组的基底栅格化并解锁图像像素");return}
    const clips=[];
    for(let i=layers.indexOf(base)+1;i<layers.length&&layers[i].clipped&&layers[i].folderId===base.folderId;i++){
      if(layers[i].visible)clips.push(layers[i]);
    }
    if(!clips.length){toast("没有可合并的可见剪贴图层");return}
    const merged=createLayer(base.name,"transparent",{id:base.id,visible:base.visible,folderId:base.folderId,opacity:base.opacity,blend:base.blend,background:base.background,lockPos:base.lockPos,alphaLock:base.alphaLock,colorTag:base.colorTag});
    paintClipGroup(merged.ctx,{...base,blend:"source-over"},clips,1);
    layers[ layers.indexOf(base) ]=merged;layers=layers.filter(l=>!clips.includes(l));
    focusLayers([merged]);changed("合并剪贴蒙版");
  }
  function mergeVisibleLayers(){
    commitTransform();commitTextEdit();
    const hiddenFolders=new Set(layers.filter(l=>l.isFolder&&!l.visible).map(l=>l.id));
    const isVis=l=>!l.isFolder&&l.visible&&l.opacity>0&&!hiddenFolders.has(l.folderId)&&!hiddenParent(l);
    const visCount=layers.filter(isVis).length;
    if(visCount<2){toast("至少需要 2 个可见图层才能合并可见图层");return}
    const merged=createLayer("合并可见图层","transparent");
    merged.ctx.drawImage(display,0,0);
    const kept=layers.filter(l=>!isVis(l)&&!(l.isFolder&&l.visible&&!hiddenParent(l)&&!layers.some(x=>!x.isFolder&&ancestorMatches(x,g=>g===l)&&!isVis(x))));
    const links=clipLinks();
    for(const l of kept)if(l.clipped&&!kept.includes(links.get(l))){l.clipped=false;l._glassBlurOf=null}
    kept.push(merged);
    layers=kept;focusLayers([merged]);
    changed("合并可见图层");toast("已合并可见图层（隐藏图层已保留）");
  }
  function flattenImage(){
    commitTransform();commitTextEdit();
    if(layers.length<=1)return;
    const hasHidden=layers.some(l=>!l.isFolder&&(!l.visible||hiddenParent(l)));
    if(hasHidden&&!confirm("当前包含隐藏图层，拼合图像将扔掉隐藏图层，是否继续？"))return;
    const flat=createLayer("背景","transparent");flat.ctx.drawImage(display,0,0);
    layers=[flat];activeIdx=0;multi.clear();editingMask=false;soloBackup=null;
    render();renderLayerList();pushHistory("拼合图像");toast("已拼合图像");
  }
  function toggleSoloLayer(l){
    if(soloBackup&&soloBackup.id===l.id){
      for(const x of layers)if(soloBackup.map.has(x.id))x.visible=soloBackup.map.get(x.id);
      soloBackup=null;changed("恢复图层可见性");return;
    }
    const map=soloBackup?.map||new Map(layers.map(x=>[x.id,x.visible]));
    const base=l.clipped?clipBaseAt(layers.indexOf(l)):null;
    for(const x of layers){
      x.visible=x===l||x===base||ancestorMatches(l,g=>g===x)||l.isFolder&&ancestorMatches(x,g=>g===l)&&map.get(x.id)!==false;
    }
    soloBackup={id:l.id,map};
    changed("独显图层");
  }
  function layerMenu(e,l){
    if(!l)return;
    e.preventDefault();e.stopPropagation();
    if(!chosen(l))selectRow(l,false);
    const canFx=!l.isFolder&&!l.adjustment,hasFx=hasAnyFX(l.fx);
    const entries=[
      canFx&&{label:"混合选项…",run:()=>openStyleDialog(l)},
      l.textData&&{label:"编辑文字…",run:()=>{setTool("text");const t=l.textData;openTextEditor(t.x,t.y,t.w,t.h,l)}},
      l.shapeData&&{label:"栅格化形状",run:()=>{l.shapeData=null;l._shapeClipped=false;l._shapeDrawnBounds=null;changed("栅格化形状")}},
      l.textData&&{label:"栅格化文字",run:()=>{commitTextEdit();l.textData=null;changed("栅格化文字")}},
      {label:l.smart?"编辑智能对象内容…":"转换为智能对象",disabled:l.isFolder||!!l.adjustment,run:()=>l.smart?openSmartEditor(l):convertToSmartObject(l)},
      {label:"栅格化智能对象",disabled:!l.smart,run:()=>rasterizeSmartLayers([l])},
      l.adjustment&&{label:"编辑调整…",run:()=>toneDialog(l.adjustment.kind,l)},
      canFx&&{label:"拷贝图层样式",disabled:!hasFx,run:()=>{copiedFX=cloneFX(l.fx);toast("已拷贝图层样式")}},
      canFx&&{label:"粘贴图层样式",disabled:!copiedFX,run:()=>{for(const t of targets()){if(!t.adjustment)t.fx=cloneFX(copiedFX)}changed("粘贴图层样式");toast("已粘贴图层样式")}},
      canFx&&hasFx&&{label:"清除图层样式",run:()=>{l.fx=defaultFX();changed("清除图层样式")}},
      "---",
      {label:"新建图层",kbd:"Ctrl+Shift+N",run:()=>$("ps-layer-add").click()},
      {label:"从图层新建组",run:()=>$("ps-layer-folder").click()},
      {label:"编组图层",kbd:"Ctrl+G",run:groupSelected},
      {label:"取消编组",kbd:"Ctrl+Shift+G",disabled:!l.isFolder&&!parent(l),run:ungroupSelected},
      {label:"置顶",kbd:"Ctrl+Shift+]",run:()=>moveSelectedLayers("top")},
      {label:"上移一层",kbd:"Ctrl+]",run:()=>moveSelectedLayers("up")},
      {label:"下移一层",kbd:"Ctrl+[",run:()=>moveSelectedLayers("down")},
      {label:"置底",kbd:"Ctrl+Shift+[",run:()=>moveSelectedLayers("bottom")},
      {label:"复制图层",kbd:"Ctrl+J",run:()=>$("ps-layer-dup").click()},
      {label:"删除图层",run:()=>$("ps-layer-del").click()},
      "---",
      {label:"快速导出为 PNG",run:()=>quickExportPNG("layers")},
      {label:"导出为…",run:()=>openExportAsDialog("layers")},
      "---",
      {label:isClipBase(l)?"合并剪贴蒙版":multi.size?"合并图层":"向下合并",kbd:"Ctrl+E",disabled:!isClipBase(l)&&!multi.size&&activeIdx<=0,run:()=>$("ps-layer-merge").click()},
      {label:"合并可见图层",kbd:"Ctrl+Shift+E",run:mergeVisibleLayers},
      {label:"拼合图像",disabled:layers.length<=1,run:flattenImage},
      "---",
      {label:"重命名",run:()=>rename(l)},
      {label:l.visible?"隐藏图层":"显示图层",run:()=>{l.visible=!l.visible;changed("图层可见性")}},
      canFx&&{label:l.alphaLock?"取消锁定透明像素":"锁定透明像素",disabled:$("ps-alpha").disabled,run:()=>$("ps-alpha").click()},
      canFx&&{label:l.pixelLock?"取消锁定图像像素":"锁定图像像素",disabled:$("ps-lock-pixels").disabled,run:()=>$("ps-lock-pixels").click()},
      !l.isFolder&&{label:l.lockPos?"取消锁定位置":"锁定位置",disabled:$("ps-lock-pos").disabled,run:()=>$("ps-lock-pos").click()},
      !l.isFolder&&{label:l.clipped?"释放剪贴蒙版":"创建剪贴蒙版",kbd:"Ctrl+Alt+G",run:toggleClip},
      parent(l)&&{label:"移出组",run:()=>reorder(l,parent(l),true)},
      ...layers.filter(g=>g.isFolder&&!l.isFolder&&l.folderId!==g.id).map(g=>({label:"移入 "+g.name,run:()=>reorder(l,g,false,true)})),
      "---",
      {kind:"colors",current:l.colorTag||"",onPick:hex=>{for(const t of layers.filter(chosen))t.colorTag=hex;changed("图层颜色标记")}}
    ];
    popup(e,entries);
  }
  layerListEl.addEventListener("click",e=>{if(e.target===layerListEl)selectRow(null,false)});
  const layerSearchEl=$("ps-layer-search"),layerSearchClear=$("ps-layer-search-clear");
  if(layerSearchEl){
    layerSearchEl.addEventListener("input",()=>{
      layerSearchQuery=layerSearchEl.value;
      if(layerSearchClear)layerSearchClear.hidden=!layerSearchQuery;
      renderLayerList();
    });
    layerSearchEl.addEventListener("keydown",e=>{if(e.key==="Escape"){layerSearchEl.value="";layerSearchQuery="";if(layerSearchClear)layerSearchClear.hidden=true;renderLayerList();e.stopPropagation()}});
  }
  if(layerSearchClear)layerSearchClear.onclick=()=>{layerSearchEl.value="";layerSearchQuery="";layerSearchClear.hidden=true;renderLayerList();layerSearchEl.focus()};
  const LAYER_FILTER_LABELS={all:"全部图层",pixel:"像素图层",text:"文字图层",shape:"形状图层",smart:"智能对象",adjust:"调整图层",folder:"图层组",fx:"带图层样式",mask:"有蒙版",locked:"已锁定",clipped:"剪贴蒙版"};
  const layerFilterBtn=$("ps-layer-filter-btn");
  function layerMatchesFilter(l){
    const f=layerFilter;if(!f)return true;
    if(f.color)return (l.colorTag||"")===f.color;
    switch(f.kind){
      case "pixel":return !l.isFolder&&!l.textData&&!l.shapeData&&!l.smart&&!l.adjustment;
      case "text":return !!l.textData;
      case "shape":return !!editableShape(l);
      case "smart":return !!l.smart;
      case "adjust":return !!l.adjustment;
      case "folder":return !!l.isFolder;
      case "fx":return !l.isFolder&&hasAnyFX(l.fx);
      case "mask":return !!l.mask;
      case "locked":return !!(l.alphaLock||l.pixelLock||l.lockPos);
      case "clipped":return !!l.clipped;
      default:return true;
    }
  }
  function syncLayerFilterBtn(){
    if(!layerFilterBtn)return;
    const on=!!layerFilter;
    layerFilterBtn.classList.toggle("is-on",on);
    const label=on?"筛选图层（已启用）":"筛选图层";
    layerFilterBtn.title=label;layerFilterBtn.setAttribute("aria-label",label);
  }
  if(layerFilterBtn){
    layerFilterBtn.onclick=e=>{
      const cur=layerFilter,item=(key)=>({label:(cur?.kind===key?"✓ ":"　")+LAYER_FILTER_LABELS[key],run:()=>{layerFilter=key==="all"?null:{kind:key};syncLayerFilterBtn();renderLayerList()}});
      const entries=[item("all"),"---",...["pixel","text","shape","smart","adjust","folder"].map(item),item("fx"),item("mask"),item("locked"),item("clipped"),"---",{label:"按颜色标签",disabled:true},{kind:"colors",current:cur?.color||"",onPick:hex=>{layerFilter=hex?{color:hex}:null;syncLayerFilterBtn();renderLayerList()}}];
      popup(e,entries);
    };
    syncLayerFilterBtn();
  }
  $("ps-more").onclick=e=>layerMenu(e,activeLayer());

  function renderLayerList(){
    const frag=document.createDocumentFragment();
    const draw=drawingMode?.on();
    const q=layerSearchQuery.trim().toLowerCase(),filtering=!draw&&(!!q||!!layerFilter);
    let matched=null;
    if(filtering){
      matched=new Set();
      const byId=new Map(layers.map(l=>[l.id,l]));
      for(const l of layers){
        if((!q||l.name.toLowerCase().includes(q))&&layerMatchesFilter(l)){
          matched.add(l.id);
          let pid=l.folderId;
          while(pid&&!matched.has(pid)){matched.add(pid);pid=byId.get(pid)?.folderId||0}
        }
      }
    }
    const clipBase=new Map(),clipBaseIds=new Set();
    {let cb=null;for(const l of layers){if(!l.clipped)cb=null;if(l.isFolder)continue;if(l.clipped){if(cb&&cb.folderId===l.folderId){clipBase.set(l.id,cb.id);clipBaseIds.add(cb.id)}}else cb=l}}
    for(let i=layers.length-1;i>=0;i--){
      const l=layers[i];
      if(filtering){if(!matched.has(l.id))continue}
      else if(foldedParent(l))continue;
      const el=document.createElement("div");
      el.className="ps-layer-item"+(i===activeIdx?" is-active":"")+(l.visible?"":" is-hidden")+(l.isFolder?" is-folder":"")+(l.folderId?" in-folder":"")+(l.background?" is-background":"");
      el.dataset.id=l.id;el.dataset.idx=i;el.draggable=false;
      el.classList.toggle("is-clip-base",clipBaseIds.has(l.id));
      el.classList.toggle("is-clipped-layer",clipBase.has(l.id));
      el.oncontextmenu=e=>layerMenu(e,l);
      const eye=document.createElement("button");eye.type="button";eye.className="ps-layer-eye"+(l.visible?"":" is-off");
      eye.title=(l.visible?"隐藏图层":"显示图层")+"（Alt+点击 独显/恢复）";
      eye.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2.6" fill="currentColor" stroke="none"/></svg>';
      eye.setAttribute("aria-label",l.visible?"隐藏图层":"显示图层");
      eye.onclick=e=>{
        e.stopPropagation();
        if(e.altKey){toggleSoloLayer(l);return}
        soloBackup=null;l.visible=!l.visible;changed("图层可见性");
      };
      el.append(eye);
      if(l.colorTag){
        const dot=document.createElement("span");dot.className="ps-layer-color-dot";dot.style.background=l.colorTag;
        el.append(dot);
      }

      if(l.isFolder){
        const ic=document.createElement("button");ic.className="ps-btn";ic.textContent=(filtering?false:l.folded)?"▸":"▾";
        ic.title=l.folded?"展开组":"折叠组";ic.onclick=e=>{e.stopPropagation();l.folded=!l.folded;if(l.folded&&parent(activeLayer())===l)focusLayers([l]);renderLayerList();drawOverlay()};
        el.append(ic);
      }else{
        const thumbWrap=document.createElement("div");
        thumbWrap.className="ps-layer-thumb main-thumb"+(i===activeIdx&&!editingMask?" is-target":"");
        const tc=document.createElement("canvas");tc.width=76;tc.height=60;
        if(l.textData){/* The T badge replaces the bitmap. */}
        else if(prefs.lazyThumbs&&l._thumbCache&&i!==activeIdx){
          tc.getContext("2d").drawImage(l._thumbCache,0,0);
        }else{
          paintLayerThumbnail(tc,l);
          if(prefs.lazyThumbs){
            if(!l._thumbCache){l._thumbCache=makeCanvas(76,60)}
            l._thumbCache.getContext("2d").clearRect(0,0,76,60);
            l._thumbCache.getContext("2d").drawImage(tc,0,0);
          }
        }
        thumbWrap.append(tc);
        if(l.textData){const tb=document.createElement("span");tb.className="ps-layer-badge";tb.textContent="T";thumbWrap.title="文字图层 · 双击编辑文字";thumbWrap.replaceChildren(tb)}
        if(l.smart){
          thumbWrap.title="智能对象 · 双击缩略图编辑内容";
          const sb=document.createElement("button");
          sb.type="button";sb.className="ps-smart-badge";
          sb.title="智能对象 · 双击编辑内容";
          sb.setAttribute("aria-label","编辑智能对象内容");
          sb.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M9 9h6v6H9z"/></svg>';
          sb.onclick=e=>{e.stopPropagation();selectRow(l,false);openSmartEditor(l)};
          thumbWrap.append(sb);
        }
        if(l.adjustment)thumbWrap.append("◐");
        el.append(thumbWrap);

        if(l.mask){
          const mWrap=document.createElement("div");
          mWrap.className="ps-layer-thumb mask-thumb"+(i===activeIdx&&editingMask?" is-target":"");
          mWrap.title="点击编辑图层蒙版（黑画笔擦除 / 白画笔恢复）";
          const mc=document.createElement("canvas");mc.width=56;mc.height=60;
          fitLayerThumb(mc,l.mask);
          mWrap.append(mc);
          mWrap.onclick=e=>{e.stopPropagation();selectRow(l,false);editingMask=true;syncLayerControls()};
          el.append(mWrap);
        }
      }

      const meta=document.createElement("div");meta.className="ps-layer-meta";
      const b=document.createElement("b");b.textContent=l.name;
      const sm=document.createElement("small");
      const statusBits=[];
      if(l.clipped)statusBits.push("剪贴蒙版");
      if(!l.background){
        if(l.alphaLock)statusBits.push("锁透明");
        if(l.pixelLock)statusBits.push("锁像素");
        if(l.lockPos)statusBits.push("锁位置");
      }
      if(l.isFolder)statusBits.push("组");
      if(l.smart)statusBits.push("智能对象");
      if(l.adjustment)statusBits.push("调整");
      if(l.opacity!==100)statusBits.push(l.opacity+"%");
      if(l.blend&&l.blend!=="source-over"){
        const bo=blendSel?.querySelector(`option[value="${l.blend}"]`);
        statusBits.push(bo?bo.textContent:l.blend);
      }
      sm.textContent=statusBits.join(" · ");
      sm.hidden=!statusBits.length;
      const nameRow=document.createElement("div");nameRow.className="ps-layer-name-row";
      if(l.clipped||clipBaseIds.has(l.id)){
        const link=document.createElement("span");
        const isBase=clipBaseIds.has(l.id)&&!l.clipped;
        link.className="ps-layer-clip-link"+(isBase?" is-base":" is-clipped");
        const tip=isBase?"剪贴蒙版基底：上方剪贴图层以此为裁切基底":"剪贴蒙版：按下方基底图层的透明度裁切";
        link.title=tip;link.setAttribute("aria-label",tip);
        link.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M10 13a5 5 0 0 0 7.1 0l2-2a5 5 0 0 0-7.1-7.1l-1.1 1.1"/><path d="M14 11a5 5 0 0 0-7.1 0l-2 2a5 5 0 0 0 7.1 7.1l1.1-1.1"/></svg>';
        nameRow.append(link);
      }
      nameRow.append(b);
      meta.append(nameRow,sm);
      el.append(meta);

      let effectGroup;
      if(layerEffects(l.fx).length){
        const fxTag=document.createElement("span");fxTag.className="ps-layer-fx-tag";fxTag.setAttribute("role","button");fxTag.tabIndex=0;
        fxTag.textContent="fx";fxTag.title="点击编辑图层样式 · 拖动移动效果 · Alt 拖动复制效果";
        fxTag.onclick=e=>{e.stopPropagation();selectRow(l,false);openStyleDialog(l)};
        fxTag.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();e.stopPropagation();fxTag.click()}};
        el.append(fxTag);effectGroup=effectPanel(l,el,eye);
      }

      if(l.background||l.alphaLock||l.pixelLock||l.lockPos){
        const lock=document.createElement("button");
        lock.type="button";lock.className="ps-layer-lock";
        const lockTip=l.background?"背景图层已锁定 · 点击右侧锁图标转换":"图层已锁定 · 点击解除锁定";
        lock.title=lockTip;lock.setAttribute("aria-label",lockTip);
        lock.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/><circle cx="12" cy="15.5" r="1.3" fill="currentColor" stroke="none"/></svg>';
        lock.onclick=e=>{
          e.stopPropagation();
          if(l.background){convertBackgroundToNormal(l);toast("已转换为普通图层「图层 0」")}
          else{l.alphaLock=false;l.pixelLock=false;l.lockPos=false;changed("解除图层锁定")}
        };
        el.append(lock);
      }

      el.onclick=e=>{
        selectRow(l,e.shiftKey?"range":e.ctrlKey||e.metaKey);
      };
      el.ondblclick=e=>{
        if(e.target.closest("b"))return rename(l);
        if(e.target.closest("button,.mask-thumb"))return;
        if(l.adjustment)return toneDialog(l.adjustment.kind,l);
        if(l.smart&&e.target.closest(".main-thumb")){
          openSmartEditor(l);return;
        }
        if(l.textData&&e.target.closest(".main-thumb")){
          if(l.locked||parent(l)?.locked)return;
          setTool("text");const t=l.textData;openTextEditor(t.x,t.y,t.w,t.h,l,t.mode,false,true);
        }else if(!l.isFolder)openStyleDialog(l);
      };
      frag.append(el);
      if(draw)drawingMode.decorateLayer(l,el,eye,frag);
      if(effectGroup)frag.append(effectGroup);
    }
    layerListEl.replaceChildren(frag);
    if(drawingMode?.on())drawingMode.sync();
    if(filtering&&!layerListEl.childElementCount){
      const em=document.createElement("div");em.className="ps-layer-empty";
      em.textContent=q?"没有匹配「"+layerSearchQuery.trim()+"」的图层":"没有符合筛选条件的图层";
      layerListEl.append(em);
    }
    syncLayerControls();
  }

  /* ---------- 绘图核心：画笔 / 橡皮 / 仿制图章 / 局部打码 / 油漆桶 / 魔棒 ---------- */
  const brushKit=createPsBrushTips(),ink=createPsInk(brushKit.tips);
  const brushes=createPsBrushLibrary({
    kit:brushKit,ink,toolOpts,key:()=>tool==="eraser"?"eraser":"brush",
    colors:()=>({fg:fgColor,bg:bgColor}),setForeground:hex=>{fgColor=hex;pickBG=false;syncSwatches()},
    refresh:()=>{if(["brush","eraser"].includes(tool))renderToolOpts()},
    drawingPenOnly:()=>drawingMode?.on()?drawingMode.prefs.stylusOnly!==false:null,
    ensureTool:()=>{if(!["brush","eraser"].includes(tool))setTool("brush");else if(tool==="eraser"&&toolOpts.eraserType==="pencil"){toolOpts.eraserType="brush";renderToolOpts()}},
    selectionSource:()=>{
      const layer=activeLayer();
      if(!docs.length||!layer||layer.isFolder)throw new Error("请先选择带有图案的图层");
      const canvas=editingMask&&layer.maskCtx?layer.maskCtx.canvas:layer.ctx.canvas;
      if(!selection)return canvas;
      const mask=maskOf(selection),box=findContentBounds(mask,true);
      if(!box)throw new Error("选区为空");
      const c=makeCanvas(box.w,box.h),cx=c.getContext("2d");
      cx.drawImage(canvas,-box.x,-box.y);
      cx.globalCompositeOperation="destination-in";cx.drawImage(mask,-box.x,-box.y);
      return c;
    },toast
  });
  // ---------- 原生 Canvas 快速笔触 ----------
  // 不透明圆/方笔刷（含压感大小、工作室画笔等常用笔）直接用浏览器原生合成
  // 预着色笔尖图，避免每帧在上百万像素上跑 JS 逐像素覆盖率循环。
  const nativeMasks=new Map(),nativeTints=new Map();
  function nativeInkEligible(cfg,symmetry,act){
    return symmetry==="off"&&!act.locked&&!act.mask&&!act.editMask&&
      cfg.mode==="source-over"&&cfg.opacity===100&&cfg.flow===100&&
      (cfg.shape==="round"||cfg.shape==="square")&&cfg.roundness===100&&
      cfg.angle===0&&!cfg.dual&&!cfg.texture&&!cfg.noise&&!cfg.wet&&!cfg.build&&
      !cfg.colors&&!cfg.scattering&&cfg.count<=1&&!cfg.scatter&&
      !cfg.sizeJitter&&!cfg.angleJitter&&!cfg.roundJitter&&!cfg.opJitter&&!cfg.flowJitter&&
      !cfg.flipX&&!cfg.flipY&&!cfg.randomX&&!cfg.randomY&&
      cfg.angleControl==="off"&&cfg.roundControl==="off"&&cfg.opacityControl==="off"&&cfg.flowControl==="off"&&
      (cfg.sizeControl==="off"||cfg.sizeControl==="pressure")&&!cfg.overrideRotation;
  }
  function nativeBrushSprite(shape,hard,size,col){
    const hq=Math.round(clamp(hard,0,100)),h=hq/100;
    if(h>=1)return null;
    const q=size>=128?16:size>=48?8:4;
    const side=Math.max(16,Math.min(512,Math.ceil(size/q)*q));
    const mkey=shape+"|"+hq+"|"+side;
    let mask=nativeMasks.get(mkey);
    if(!mask){
      mask=makeCanvas(side,side);
      const m=mask.getContext("2d"),img=m.createImageData(side,side),d=img.data,r=side/2,fade=Math.max(.00001,1-h);
      for(let j=0;j<side;j++){
        const v=(j+.5)/r-1;
        for(let i=0;i<side;i++){
          const u=(i+.5)/r-1;
          const dist=shape==="square"?Math.max(Math.abs(u),Math.abs(v)):Math.sqrt(u*u+v*v);
          if(dist>=1)continue;
          const f=clamp((dist-h)/fade,0,1),a=1-f*f*(3-2*f),k=(j*side+i)*4;
          d[k]=255;d[k+1]=255;d[k+2]=255;d[k+3]=Math.round(a*255);
        }
      }
      m.putImageData(img,0,0);nativeMasks.set(mkey,mask);
      if(nativeMasks.size>24)nativeMasks.delete(nativeMasks.keys().next().value);
    }
    const tkey=mkey+"|"+(col[0]|0)+","+(col[1]|0)+","+(col[2]|0);
    let tint=nativeTints.get(tkey);
    if(!tint){
      tint=makeCanvas(side,side);
      const tc=tint.getContext("2d");tc.drawImage(mask,0,0);
      tc.globalCompositeOperation="source-in";tc.fillStyle="rgb("+(col[0]|0)+","+(col[1]|0)+","+(col[2]|0)+")";tc.fillRect(0,0,side,side);
      nativeTints.set(tkey,tint);
      if(nativeTints.size>40)nativeTints.delete(nativeTints.keys().next().value);
    }
    return tint;
  }
  // ---------- WebGL2 GPU 笔触 ----------
  // 圆/方实心笔、导入笔尖与大多数自定义纹理/散布/压感笔刷都在独立 WebGL2
  // 透明画布上合成；过程中只把新笔尖批量送到 GPU，显示时按图层不透明度、
  // 混合模式、蒙版与选区合成，收笔再一次性写回图层。橡皮擦走同一管线。
  let gpuInkSurface=null,gpuInkFailed=false,gpuInkActive=null,gpuCompCanvas=null;
  const GPU_QUAD=[-1,-1,1,-1,-1,1,1,-1,1,1,-1,1];
  function gpuInkRenderer(){
    if(gpuInkFailed||prefs.gpu===false)return null;
    if(gpuInkSurface)return gpuInkSurface.lost?null:gpuInkSurface;
    try{
      const attrs={alpha:true,premultipliedAlpha:true,antialias:false,depth:false,stencil:false,preserveDrawingBuffer:true};
      let canvas=makeCanvas(1,1);
      // 先争取硬件加速；部分 iPad/Safari 会把可用 GPU 标成性能警告，
      // 不能因此直接放弃 WebGL2（否则退回 Canvas2D 导致线条发虚、延迟高）。
      let gl=canvas.getContext("webgl2",{...attrs,failIfMajorPerformanceCaveat:true});
      if(!gl){canvas=makeCanvas(1,1);gl=canvas.getContext("webgl2",attrs)}
      if(!gl)throw Error("WebGL2 unavailable");
      const build=(vs,fs)=>{
        const program=gl.createProgram();
        const add=(kind,source)=>{
          const s=gl.createShader(kind);gl.shaderSource(s,source);gl.compileShader(s);
          if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
          gl.attachShader(program,s);gl.deleteShader(s);
        };
        add(gl.VERTEX_SHADER,vs);add(gl.FRAGMENT_SHADER,fs);
        gl.linkProgram(program);
        if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
        return program;
      };
      const program=build(`#version 300 es
        layout(location=0) in vec2 a_corner;
        layout(location=1) in vec2 a_center;
        layout(location=2) in float a_size;
        uniform vec2 u_res;
        out vec2 v_local;
        out vec2 v_doc;
        void main(){
          v_local=a_corner;
          vec2 p=a_center+a_corner*(a_size*.5);
          v_doc=p;
          gl_Position=vec4(p.x/u_res.x*2.-1.,1.-p.y/u_res.y*2.,0.,1.);
        }`,`#version 300 es
        precision highp float;
        in vec2 v_local;
        in vec2 v_doc;
        uniform vec3 u_color;
        uniform float u_hard;
        uniform float u_square;
        uniform sampler2D u_mask;
        uniform float u_has_mask;
        uniform vec2 u_res;
        out vec4 outColor;
        void main(){
          float dist=u_square>.5?max(abs(v_local.x),abs(v_local.y)):length(v_local);
          if(dist>=1.)discard;
          float fade=max(.00001,1.-u_hard);
          float f=clamp((dist-u_hard)/fade,0.,1.);
          float a=1.-f*f*(3.-2.*f);
          a*=clamp((1.-dist)/max(fwidth(dist),.0001),0.,1.);
          if(u_has_mask>.5)a*=texture(u_mask,v_doc/u_res).a;
          if(a<=0.)discard;
          outColor=vec4(u_color*a,a);
        }`);
      const programC=build(`#version 300 es
        layout(location=0) in vec2 a_corner;
        layout(location=1) in vec2 a_center;
        layout(location=2) in vec2 a_axisU;
        layout(location=3) in vec2 a_axisV;
        layout(location=4) in vec2 a_flip;
        layout(location=5) in vec3 a_color;
        layout(location=6) in float a_gain;
        layout(location=7) in float a_depth;
        uniform vec2 u_res;
        out vec2 v_local;
        out vec2 v_uv;
        out vec2 v_doc;
        out vec3 v_color;
        out float v_gain;
        out float v_depth;
        out vec2 v_texCoord;
        void main(){
          vec2 f=vec2(a_corner.x*a_flip.x,a_corner.y*a_flip.y);
          v_local=f;
          v_uv=f*.5+.5;
          vec2 p=a_center+a_corner.x*a_axisU+a_corner.y*a_axisV;
          v_doc=p;
          v_color=a_color;
          v_gain=a_gain;
          v_depth=a_depth;
          v_texCoord=vec2(f.x*length(a_axisU),f.y*length(a_axisV));
          gl_Position=vec4(p.x/u_res.x*2.-1.,1.-p.y/u_res.y*2.,0.,1.);
        }`,`#version 300 es
        precision highp float;
        precision highp int;
        in vec2 v_local;
        in vec2 v_uv;
        in vec2 v_doc;
        in vec3 v_color;
        in float v_gain;
        in float v_depth;
        in vec2 v_texCoord;
        uniform vec2 u_res;
        uniform int u_shape;
        uniform float u_hard;
        uniform vec2 u_tipDims;
        uniform sampler2D u_tip;
        uniform float u_hasTex;
        uniform int u_texType;
        uniform float u_texScaleInv;
        uniform float u_texInvert;
        uniform float u_texBright;
        uniform float u_texContrast;
        uniform int u_texMode;
        uniform float u_texEach;
        uniform sampler2D u_mask;
        uniform float u_hasMask;
        out vec4 outColor;
        uint ihash(ivec2 p,uint seed){
          uint h=(uint(p.x)*0x1f123bb5u)^(uint(p.y)*0x05491333u)^seed;
          h=(h^(h>>16u))*0x7feb352du;
          return h^(h>>15u);
        }
        float hashf(ivec2 p,uint seed){return float(ihash(p,seed))/4294967296.0;}
        float texTile(int t,ivec2 c){
          int x=((c.x%128)+128)%128,y=((c.y%128)+128)%128;
          float r=hashf(ivec2(x,y),36497u);
          if(t==0){float r2=hashf(ivec2(x>>1,y>>1),471u);return .23+.49*r+.28*r2;}
          if(t==1){float dx=float(x%8)-3.5;return .36+.21*cos(float(x)*1.57079632679)+.2*cos(float(y)*1.57079632679)+r*.22;}
          if(t==2){float dx=float(x%8)-3.5,dy=float(y%8)-3.5;return dx*dx+dy*dy<8.?.99:.12;}
          if(t==4){int sm=(x+y)%8;int df=(x-y)%8;if(df<0)df+=8;return (sm<2||df<2)?.18:.93;}
          return r;
        }
        float texVal(vec2 tc,float a,float depth){
          ivec2 c=ivec2(floor(tc*u_texScaleInv));
          float v=clamp(texTile(u_texType,c),0.,1.);
          if(u_texInvert>.5)v=1.-v;
          v=clamp((v-.5)*u_texContrast+.5+u_texBright,0.,1.);
          float mm;
          if(u_texMode==1)mm=max(0.,a+v-1.);
          else if(u_texMode==2)mm=min(a,v);
          else if(u_texMode==3)mm=v<.5?a*2.*v:a+a*(1.-a)*(2.*v-1.);
          else mm=a*v;
          return a+(mm-a)*depth;
        }
        void main(){
          float a=1.;
          if(u_shape==2){
            vec2 tuv=(v_local*.5+.5)*(u_tipDims-1.)/u_tipDims+.5/u_tipDims;
            a=texture(u_tip,tuv).r;
            if(u_hard<.999){
              float r=max(0.,1.-(v_local.x*v_local.x+v_local.y*v_local.y)*.84);
              a*=u_hard+(1.-u_hard)*r;
            }
          }else{
            float d=u_shape==1?max(abs(v_local.x),abs(v_local.y)):length(v_local);
            if(d>=1.)discard;
            float h=clamp(u_hard,0.,1.);
            if(h<.999){
              float f=clamp((d-h)/max(.00001,1.-h),0.,1.);
              a=1.-f*f*(3.-2.*f);
            }
            a*=clamp((1.-d)/max(fwidth(d),.0001),0.,1.);
          }
          if(u_hasTex>.5){
            vec2 tc=u_texEach>.5?v_texCoord:v_doc;
            a=texVal(tc,a,v_depth);
          }
          if(u_hasMask>.5)a*=texture(u_mask,v_doc/u_res).a;
          float alpha=clamp(a*v_gain,0.,1.);
          if(alpha<=.0002)discard;
          outColor=vec4(v_color*alpha,alpha);
        }`);
      const loc=(p,n)=>gl.getUniformLocation(p,n);
      const makeTex=()=>{
        const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
        return t;
      };
      const maskTex=makeTex(),tipTex=makeTex();
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([255,255,255,255]));
      gl.bindTexture(gl.TEXTURE_2D,tipTex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,1,1,0,gl.RED,gl.UNSIGNED_BYTE,new Uint8Array([255]));
      const surf={canvas,gl,program,programC,vertexBuffer:gl.createBuffer(),vertices:new Float32Array(4096),lost:false,
        maskTex,tipTex,maskSrc:null,tipSrc:null,tipW:1,tipH:1,hasMask:false,
        uRes:loc(program,"u_res"),uColor:loc(program,"u_color"),uHard:loc(program,"u_hard"),uSquare:loc(program,"u_square"),
        uMask:loc(program,"u_mask"),uHasMask:loc(program,"u_has_mask"),
        cRes:loc(programC,"u_res"),cShape:loc(programC,"u_shape"),cHard:loc(programC,"u_hard"),cTipDims:loc(programC,"u_tipDims"),
        cTip:loc(programC,"u_tip"),cHasTex:loc(programC,"u_hasTex"),cTexType:loc(programC,"u_texType"),
        cTexScaleInv:loc(programC,"u_texScaleInv"),cTexInvert:loc(programC,"u_texInvert"),cTexBright:loc(programC,"u_texBright"),
        cTexContrast:loc(programC,"u_texContrast"),cTexMode:loc(programC,"u_texMode"),cTexEach:loc(programC,"u_texEach"),
        cMask:loc(programC,"u_mask"),cHasMask:loc(programC,"u_hasMask")};
      gl.useProgram(program);gl.uniform1i(surf.uMask,0);
      gl.useProgram(programC);gl.uniform1i(surf.cMask,0);gl.uniform1i(surf.cTip,1);
      canvas.addEventListener("webglcontextlost",e=>{
        e.preventDefault();surf.lost=true;if(gpuInkActive?.surf===surf)gpuInkActive.lost=true;
      });
      canvas.addEventListener("webglcontextrestored",()=>{gpuInkFailed=true});
      gpuInkSurface=surf;return surf;
    }catch{gpuInkFailed=true;return null;}
  }
  function bindGpuMask(surf,mask){
    const gl=surf.gl;
    if(!mask){surf.hasMask=false;return}
    if(surf.hasMask&&surf.maskSrc===mask)return;
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,surf.maskTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,mask);
    surf.maskSrc=mask;surf.hasMask=true;
  }
  function bindGpuTip(surf,tipId){
    const nib=ink.nib(tipId);if(!nib)return false;
    const gl=surf.gl;
    if(surf.tipSrc!==tipId||surf.tipW!==nib.width||surf.tipH!==nib.height){
      gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,surf.tipTex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,nib.width,nib.height,0,gl.RED,gl.UNSIGNED_BYTE,nib.alpha);
      surf.tipSrc=tipId;surf.tipW=nib.width;surf.tipH=nib.height;
    }
    return true;
  }
  function gpuInkEligible(act,surf){
    const l=act.layer;
    return !!surf&&!surf.lost&&!prefs.lowMem&&!act.editMask&&!act.locked&&
      act.drawCtx===l?.ctx&&!l.isFolder&&!l.adjustment&&!l.clipped&&!l.smart&&
      !l.textData&&!l.shapeData&&!l.backing&&!hasAnyFX(l.fx)&&!layerPixels.read(l)&&
      !layers.some(x=>x.clipped&&x.folderId===l.folderId);
  }
  function gpuComplexEligible(norm){
    // 不透明度上限（压感不透明度 / 不透明度抖动）需要逐像素封顶语义，
    // GPU 逐笔尖源覆盖直接叠加会越画越实，暂由 Canvas2D 精确合成。
    return norm.mode==="source-over"&&!norm.dual&&!norm.noise&&!norm.wet&&
      !(norm.transfer&&(norm.opacityControl!=="off"||norm.opJitter>0))&&
      (norm.shape!=="sample"||!!ink.nib(norm.tip));
  }
  function clearGpuInkSurface(surf){
    if(!surf||surf.lost)return;
    const gl=surf.gl;if(gl.isContextLost())return;
    gl.viewport(0,0,W,H);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
  }
  function makeGpuInk(act,norm){
    const surf=gpuInkRenderer();if(!surf)return null;
    const gl=surf.gl,maxView=gl.getParameter(gl.MAX_VIEWPORT_DIMS);
    if(W>maxView[0]||H>maxView[1]||W*H>48e6)return null;
    if(surf.canvas.width!==W||surf.canvas.height!==H){surf.canvas.width=W;surf.canvas.height=H;}
    bindGpuMask(surf,act.mask);
    gl.useProgram(surf.program);
    clearGpuInkSurface(surf);
    gl.uniform2f(surf.uRes,W,H);
    gl.uniform1f(surf.uHard,clamp(norm.hard,0,100)/100);
    gl.uniform1f(surf.uSquare,norm.shape==="square"?1:0);
    gl.uniform1f(surf.uHasMask,surf.hasMask?1:0);
    gl.enable(gl.BLEND);gl.blendEquation(gl.FUNC_ADD);
    gl.blendFuncSeparate(gl.ONE,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.DEPTH_TEST);gl.disable(gl.CULL_FACE);
    const state={surf,canvas:surf.canvas,layer:act.layer,pending:[],color:[0,0,0],painted:false,lost:false,
      complex:false,erase:!!act.erase,opacity:clamp(act.cfg.opacity,1,100)/100};
    state.dab=(x,y,size,round,angle,col)=>{
      if(state.lost||surf.lost)return;
      const r=size/2+2,x0=Math.max(0,Math.floor(x-r)),y0=Math.max(0,Math.floor(y-r)),x1=Math.min(W,Math.ceil(x+r)),y1=Math.min(H,Math.ceil(y+r));
      if(x1<=x0||y1<=y0)return;
      const nb=act.nativeBox;
      act.nativeBox=nb?{x:Math.min(nb.x,x0),y:Math.min(nb.y,y0),w:Math.max(nb.x+nb.w,x1)-Math.min(nb.x,x0),h:Math.max(nb.y+nb.h,y1)-Math.min(nb.y,y0)}:{x:x0,y:y0,w:x1-x0,h:y1-y0};
      state.color=col;
      const p=state.pending;
      for(let i=0;i<12;i+=2)p.push(GPU_QUAD[i],GPU_QUAD[i+1],x,y,size);
    };
    return state;
  }
  function makeGpuComplexInk(act,norm){
    const surf=gpuInkRenderer();if(!surf)return null;
    if(norm.shape==="sample"&&!bindGpuTip(surf,norm.tip))return null;
    const gl=surf.gl,maxView=gl.getParameter(gl.MAX_VIEWPORT_DIMS);
    if(W>maxView[0]||H>maxView[1]||W*H>48e6)return null;
    if(surf.canvas.width!==W||surf.canvas.height!==H){surf.canvas.width=W;surf.canvas.height=H;}
    bindGpuMask(surf,act.mask);
    gl.useProgram(surf.programC);
    clearGpuInkSurface(surf);
    const texMap={paper:0,canvas:1,dots:2,grain:3,cross:4},modeMap={multiply:0,subtract:1,darken:2,overlay:3};
    gl.uniform2f(surf.cRes,W,H);
    gl.uniform1i(surf.cShape,norm.shape==="sample"?2:norm.shape==="square"?1:0);
    gl.uniform1f(surf.cHard,clamp(norm.hard,0,100)/100);
    gl.uniform2f(surf.cTipDims,surf.tipW,surf.tipH);
    gl.uniform1f(surf.cHasTex,norm.texture?1:0);
    if(norm.texture){
      gl.uniform1i(surf.cTexType,texMap[norm.textureType]??0);
      gl.uniform1f(surf.cTexScaleInv,100/Math.max(5,norm.textureScale));
      gl.uniform1f(surf.cTexInvert,norm.invert?1:0);
      gl.uniform1f(surf.cTexBright,norm.brightness/100);
      gl.uniform1f(surf.cTexContrast,Math.pow(2,norm.contrast/50));
      gl.uniform1i(surf.cTexMode,modeMap[norm.textureMode]??0);
      gl.uniform1f(surf.cTexEach,norm.texEach?1:0);
    }
    gl.uniform1f(surf.cHasMask,surf.hasMask?1:0);
    gl.enable(gl.BLEND);gl.blendEquation(gl.FUNC_ADD);
    gl.blendFuncSeparate(gl.ONE,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.DEPTH_TEST);gl.disable(gl.CULL_FACE);
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,surf.maskTex);
    gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,surf.tipTex);
    const state={surf,canvas:surf.canvas,layer:act.layer,pending:[],painted:false,lost:false,
      complex:true,erase:!!act.erase,opacity:clamp(act.cfg.opacity,1,100)/100};
    state.dab=d=>{
      if(state.lost||surf.lost)return;
      const r=clamp(d.col[0],0,255)/255,g=clamp(d.col[1],0,255)/255,b=clamp(d.col[2],0,255)/255,p=state.pending;
      for(let i=0;i<12;i+=2)p.push(GPU_QUAD[i],GPU_QUAD[i+1],d.x,d.y,d.ax,d.ay,d.bx,d.by,d.flipX,d.flipY,r,g,b,clamp(d.gain,0,1),clamp(d.depth,0,1));
    };
    return state;
  }
  function flushGpuInk(act){
    const state=act.gpuInk;if(!state||!state.pending.length)return;
    const surf=state.surf,gl=surf.gl,p=state.pending;
    if(state.lost||surf.lost||gl.isContextLost()){p.length=0;return;}
    if(state.complex){
      const count=p.length/15;
      if(surf.vertices.length<p.length)surf.vertices=new Float32Array(Math.max(p.length,8192));
      surf.vertices.set(p);
      gl.useProgram(surf.programC);
      gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,surf.maskTex);
      gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,surf.tipTex);
      gl.bindBuffer(gl.ARRAY_BUFFER,surf.vertexBuffer);
      gl.bufferData(gl.ARRAY_BUFFER,surf.vertices.subarray(0,p.length),gl.DYNAMIC_DRAW);
      const stride=60,attr=(l,n,o)=>{gl.enableVertexAttribArray(l);gl.vertexAttribPointer(l,n,gl.FLOAT,false,stride,o)};
      attr(0,2,0);attr(1,2,8);attr(2,2,16);attr(3,2,24);attr(4,2,32);attr(5,3,40);attr(6,1,52);attr(7,1,56);
      gl.drawArrays(gl.TRIANGLES,0,count);
      p.length=0;state.painted=true;return;
    }
    const count=p.length/5;
    if(surf.vertices.length<p.length)surf.vertices=new Float32Array(Math.max(p.length,4096));
    surf.vertices.set(p);
    gl.useProgram(surf.program);
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,surf.maskTex);
    gl.bindBuffer(gl.ARRAY_BUFFER,surf.vertexBuffer);
    gl.bufferData(gl.ARRAY_BUFFER,surf.vertices.subarray(0,p.length),gl.DYNAMIC_DRAW);
    const stride=20;
    gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,stride,0);
    gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,2,gl.FLOAT,false,stride,8);
    gl.enableVertexAttribArray(2);gl.vertexAttribPointer(2,1,gl.FLOAT,false,stride,16);
    const c=state.color;gl.uniform3f(surf.uColor,c[0]/255,c[1]/255,c[2]/255);
    gl.drawArrays(gl.TRIANGLES,0,count);
    p.length=0;state.painted=true;
  }
  function clearGpuInk(act){
    const state=act?.gpuInk;if(!state)return null;
    const box=act.nativeBox?{...act.nativeBox}:null;
    if(gpuInkActive===state)gpuInkActive=null;
    if(!state.lost&&!state.surf.lost)clearGpuInkSurface(state.surf);
    state.pending.length=0;act.gpuInk=null;act.nativeBox=null;
    return box;
  }
  function commitGpuInk(act){
    const state=act.gpuInk;if(!state)return;
    flushGpuInk(act);
    const box=act.nativeBox?{...act.nativeBox}:null,surf=state.surf,lost=state.lost||surf.lost||surf.gl.isContextLost();
    if(state.painted&&box&&!lost){
      const c=act.drawCtx,x=Math.max(0,Math.floor(box.x)),y=Math.max(0,Math.floor(box.y)),x1=Math.min(W,Math.ceil(box.x+box.w)),y1=Math.min(H,Math.ceil(box.y+box.h));
      if(x1>x&&y1>y){
        c.save();c.globalAlpha=state.opacity??1;c.globalCompositeOperation=state.erase?"destination-out":"source-over";
        c.drawImage(surf.canvas,x,y,x1-x,y1-y,x,y,x1-x,y1-y);
        c.restore();
      }
    }
    if(lost){gpuInkFailed=true;act.painted=false}
    // 显示画布已经画过「图层+笔触」；写回图层后只需移除 GPU 叠加层，
    // 像素完全一致，无需再整区重绘或让图层包围盒缓存失效。
    clearGpuInk(act);
    if(lost&&box)render(box);
  }
  function ensureGpuCompCanvas(w,h){
    if(!gpuCompCanvas)gpuCompCanvas=makeCanvas(1,1);
    if(gpuCompCanvas.width<w||gpuCompCanvas.height<h){
      gpuCompCanvas.width=Math.max(gpuCompCanvas.width,Math.min(W,Math.ceil(w/256)*256));
      gpuCompCanvas.height=Math.max(gpuCompCanvas.height,Math.min(H,Math.ceil(h/256)*256));
    }
    return gpuCompCanvas;
  }
  // 原生笔触直接画在主画布上，取消/修正时从上一帧历史快照恢复受影响的矩形，
// 不再在落笔过程中做任何 getImageData 回读或整幅克隆。
  function restoreNativeInk(act,box){
    const c=act.drawCtx,base=act.nativeBase;
    if(!c||!base||!box)return;
    const x=Math.max(0,Math.floor(box.x)),y=Math.max(0,Math.floor(box.y));
    const x1=Math.min(W,Math.ceil(box.x+box.w)),y1=Math.min(H,Math.ceil(box.y+box.h));
    if(x1<=x||y1<=y)return;
    c.save();c.globalAlpha=1;c.globalCompositeOperation="source-over";
    c.clearRect(x,y,x1-x,y1-y);c.drawImage(base,x,y,x1-x,y1-y,x,y,x1-x,y1-y);c.restore();
    act.nativeReady=false;
  }
  function makeNativeInk(act){
    const norm=act.norm,shape=norm.shape,hard=norm.hard,soft=hard<100;
    return (x,y,size,round,angle,col)=>{
      const c=act.drawCtx,[w,h]=ink.dims(size,round,null),rx=w/2+2,ry=h/2+2;
      const x0=Math.max(0,Math.floor(x-rx)),y0=Math.max(0,Math.floor(y-ry)),x1=Math.min(W,Math.ceil(x+rx)),y1=Math.min(H,Math.ceil(y+ry));
      if(x1<=x0||y1<=y0)return;
      const nb=act.nativeBox;
      act.nativeBox=nb?{x:Math.min(nb.x,x0),y:Math.min(nb.y,y0),w:Math.max(nb.x+nb.w,x1)-Math.min(nb.x,x0),h:Math.max(nb.y+nb.h,y1)-Math.min(nb.y,y0)}:{x:x0,y:y0,w:x1-x0,h:y1-y0};
      if(!act.nativeReady){
        c.globalAlpha=1;c.globalCompositeOperation=act.erase?"destination-out":"source-over";
        c.imageSmoothingEnabled=true;c.imageSmoothingQuality="low";act.nativeReady=true;
      }
      if(!soft||w<2.5){
        c.fillStyle="rgb("+(col[0]|0)+","+(col[1]|0)+","+(col[2]|0)+")";
        if(shape==="square"&&!soft){c.fillRect(x-w/2,y-h/2,w,h)}
        else{c.beginPath();c.arc(x,y,Math.max(.5,Math.min(w,h)/2),0,Math.PI*2);c.fill()}
      }else{
        const sprite=nativeBrushSprite(shape,hard,Math.min(norm.size,Math.max(8,w)),col);
        c.drawImage(sprite,x-w/2,y-h/2,w,h);
      }
    };
  }
  function penSample(e){
    return e.pointerType==="pen"?{pressure:clamp(e.pressure??1,0,1),tiltX:e.tiltX||0,tiltY:e.tiltY||0,twist:e.twist||0,t:Number.isFinite(e.timeStamp)?e.timeStamp:0}:null;
  }
  // Store independent pixel snapshots for each tile. Some tablet renderers
  // defer drawing an intermediate canvas until later in the same frame.
  // Reusing a single mutable 96px stamp for every destination can then repeat
  // the last partial dab across the entire stroke.
  function paintInkTile(act,t,data){
    const c=act.drawCtx,{x,y,w,h}=t;
    if(!t.base){
      t.base=c.getImageData(x,y,w,h);
      if(act.mask)t.selection=act.mask.getContext("2d").getImageData(x,y,w,h).data;
    }
    const original=t.base.data,mask=t.selection,opacity=act.cfg.opacity/100;
    if(!act.erase&&act.cfg.mode!=="source-over"){
      // Let the browser implement the less common blend modes. Resolve the
      // result into independent pixels before repainting the scratch surfaces.
      const scratch=act.scratch||(act.scratch=makeCanvas(96,96).getContext("2d",{willReadFrequently:true}));
      const stamp=act.stamp||(act.stamp=makeCanvas(96,96).getContext("2d",{willReadFrequently:true}));
      const pixels=mask?data.slice():data;
      if(mask)for(let i=3;i<pixels.length;i+=4)pixels[i]*=mask[i]/255;
      stamp.putImageData(new ImageData(pixels,w,h),0,0);
      scratch.putImageData(t.base,0,0);
      scratch.globalAlpha=opacity;scratch.globalCompositeOperation=act.cfg.mode;
      scratch.drawImage(stamp.canvas,0,0,w,h,0,0,w,h);
      const result=scratch.getImageData(0,0,w,h);
      if(act.locked)for(let i=3;i<original.length;i+=4)result.data[i]=original[i];
      c.putImageData(result,x,y);
      return;
    }
    const d=t.dirty;
    const dx0=d?Math.max(0,d.x0-x):0,dy0=d?Math.max(0,d.y0-y):0;
    const dx1=d?Math.min(w,d.x1-x):w,dy1=d?Math.min(h,d.y1-y):h;
    if(dx1<=dx0||dy1<=dy0)return;
    const out=t.out||(t.out=c.createImageData(w,h));
    const dst=out.data;
    // Only resolve the pixels this flush actually touched. Large brushes move
    // by a thin crescent per packet; recompositing the whole 96px tile made
    // every new circle show up as a noticeable stall.
    for(let j=dy0;j<dy1;j++){
      const start=(j*w+dx0)*4;
      dst.set(original.subarray(start,start+(dx1-dx0)*4),start);
    }
    for(let j=dy0;j<dy1;j++){
      let i=(j*w+dx0)*4+3;
      for(let x=dx0;x<dx1;x++,i+=4){
        if(!data[i]||mask&&!mask[i])continue;
        const coverage=data[i]*opacity/255*(mask?mask[i]/255:1),base=original[i]/255;
        if(act.erase){dst[i]=original[i]*(1-coverage);continue}
        if(act.locked&&!base)continue;
        const alpha=coverage+base*(1-coverage);
        if(!alpha)continue;
        const mix=act.locked?coverage:coverage/alpha;
        for(let k=i-3;k<i;k++)dst[k]=original[k]+(data[k]-original[k])*mix;
        if(!act.locked)dst[i]=alpha*255;
      }
    }
    c.putImageData(out,x,y,dx0,dy0,dx1-dx0,dy1-dy0);
  }
  // 零相位动作过滤需要少量前瞻采样。已结算的笔触直接进入真实图层，
  // 尚未结算的尾巴只在临时画布上低开销预览（类似 procraft 的 provisional），
  // 既能立即看到笔尖又不会把预测内容写进最终像素；每帧清空重画。
  let inkPreviewCanvas=null,inkPreviewCtx=null,inkPreviewBox=null;
  function inkPreviewLayer(){
    if(!viewCanvas?.parentNode)return null;
    if(!inkPreviewCanvas){
      inkPreviewCanvas=document.createElement("canvas");
      inkPreviewCanvas.id="ps-ink-preview";inkPreviewCanvas.setAttribute("aria-hidden","true");
      inkPreviewCanvas.style.cssText="position:absolute;left:0;top:0;z-index:1;display:block;pointer-events:none";
      viewCanvas.parentNode.insertBefore(inkPreviewCanvas,viewCanvas.nextSibling);
      inkPreviewCtx=inkPreviewCanvas.getContext("2d");
    }
    return inkPreviewCtx;
  }
  // 只在确实存在未结算尾巴时创建/清理覆盖层，并且只擦上一帧尾巴的包围盒，
  // 避免默认笔刷（动作过滤=无）每帧对整块高分屏视口做 clearRect 导致掉帧。
  function clearInkPreview(){
    if(!inkPreviewCanvas||!inkPreviewCtx||!inkPreviewBox)return;
    const b=inkPreviewBox;inkPreviewBox=null;
    inkPreviewCtx.setTransform(1,0,0,1,0,0);
    inkPreviewCtx.clearRect(b.x,b.y,b.w,b.h);
  }
  function drawInkPreview(act){
    const pts=act?.stroke?.preview?.(),norm=act?.norm;
    if(!pts||pts.length<2||act.erase||act.editMask||act.mask||norm.dual||(act.inkOpts?.symmetry||"off")!=="off"||norm.mode!=="source-over"||!viewCanvas){clearInkPreview();return}
    const ctx=inkPreviewLayer();if(!ctx)return;
    const vw=parseFloat(viewCanvas.style.width)||viewCanvas.width,vh=parseFloat(viewCanvas.style.height)||viewCanvas.height;
    const w=viewCanvas.width,h=viewCanvas.height;
    if(inkPreviewCanvas.width!==w||inkPreviewCanvas.height!==h){inkPreviewCanvas.width=w;inkPreviewCanvas.height=h;inkPreviewBox=null}
    clearInkPreview();
    inkPreviewCanvas.style.left=viewCanvas.style.left;inkPreviewCanvas.style.top=viewCanvas.style.top;
    inkPreviewCanvas.style.width=vw+"px";inkPreviewCanvas.style.height=vh+"px";
    const px=Math.round(panX),py=Math.round(panY),kx=w/vw,ky=h/vh;
    ctx.setTransform(kx*zoom,0,0,ky*zoom,px*kx,py*ky);
    ctx.lineCap="round";ctx.lineJoin="round";ctx.globalCompositeOperation="source-over";ctx.strokeStyle=fgColor;
    ctx.globalAlpha=clamp(norm.opacity/100,0,1);
    const pressureOn=norm.dynamics&&norm.sizeControl==="pressure"&&!(norm.pose&&norm.overridePressure);
    let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
    for(let i=1;i<pts.length;i++){
      const a=pts[i-1],b=pts[i];
      const pa=pressureOn?clamp(a.pen?.pressure??1,0,1):1,pb=pressureOn?clamp(b.pen?.pressure??1,0,1):1;
      const pr=(pa+pb)/2,lw=Math.max(.5,norm.size*(pressureOn?norm.minSize+(1-norm.minSize)*pr:1));
      x0=Math.min(x0,a.x,b.x);y0=Math.min(y0,a.y,b.y);x1=Math.max(x1,a.x,b.x);y1=Math.max(y1,a.y,b.y);
      ctx.lineWidth=lw;
      ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();
    }
    ctx.globalAlpha=1;
    const pad=norm.size*zoom*.75+4;
    const bx=Math.max(0,Math.floor(px+x0*zoom-pad)-1),by=Math.max(0,Math.floor(py+y0*zoom-pad)-1);
    const br=Math.min(w,Math.ceil(px+x1*zoom+pad)+1),bb=Math.min(h,Math.ceil(py+y1*zoom+pad)+1);
    if(br>bx&&bb>by)inkPreviewBox={x:bx,y:by,w:br-bx,h:bb-by};
  }
  function paintInk(act,extraDirty=null){
    const c=act.drawCtx;
    const dirty=act.stroke.flush((t,data)=>paintInkTile(act,t,data));
    if(act.gpuInk)flushGpuInk(act);
    if(!dirty){drawInkPreview(act);return}
    if(!act.painted&&!act.editMask)dropLayerSolid(act.layer);
    act.painted=true;alphaBoundsCache.delete(c.canvas);
    const rd=extraDirty?{x:Math.min(dirty.x,extraDirty.x),y:Math.min(dirty.y,extraDirty.y),w:Math.max(dirty.x+dirty.w,extraDirty.x+extraDirty.w)-Math.min(dirty.x,extraDirty.x),h:Math.max(dirty.y+dirty.h,extraDirty.y+extraDirty.h)-Math.min(dirty.y,extraDirty.y)}:dirty;
    if(act.nativeEligible||act.gpuInk){const nb=act.nativeBox;act.nativeBox=nb?{x:Math.min(nb.x,dirty.x),y:Math.min(nb.y,dirty.y),w:Math.max(nb.x+nb.w,dirty.x+dirty.w)-Math.min(nb.x,dirty.x),h:Math.max(nb.y+nb.h,dirty.y+dirty.h)-Math.min(nb.y,dirty.y)}:{x:dirty.x,y:dirty.y,w:dirty.w,h:dirty.h}}
    render(rd);
    drawInkPreview(act);
    // 普通上色只会扩大内容包围盒：由起笔时的已知边界和本次脏区直接给出，
    // 避免每次收笔都为图层属性面板整幅 getImageData 扫描 24MP 像素。
    if(act.boundsKnown&&!act.erase&&!act.editMask){
      const a=act.inkBox;
      act.inkBox=a?{x:Math.min(a.x,dirty.x),y:Math.min(a.y,dirty.y),w:Math.max(a.x+a.w,dirty.x+dirty.w)-Math.min(a.x,dirty.x),h:Math.max(a.y+a.h,dirty.y+dirty.h)-Math.min(a.y,dirty.y)}:{x:dirty.x,y:dirty.y,w:dirty.w,h:dirty.h};
      const b=act.boundsBase,ib=act.inkBox;
      const box=b?{x:Math.min(b.x,ib.x),y:Math.min(b.y,ib.y),w:Math.max(b.x+b.w,ib.x+ib.w)-Math.min(b.x,ib.x),h:Math.max(b.y+b.h,ib.y+ib.h)-Math.min(b.y,ib.y)}:ib;
      layerBoundsMemo.set(act.layer,{epoch:layerBoundsEpoch,box});
    }
  }
  function cancelInk(act){
    if(!act)return;
    brushCursor.style.display="none";
    clearInkPreview();
    clearInterval(act.airTimer);cancelAnimationFrame(act.previewFrame);
    if(act.stroke){
      if(act.gpuInk){
        const box=clearGpuInk(act);
        act.layer._solid=act.wasSolid;act.layer._solidBox=act.solidBox;
        alphaBoundsCache.delete(act.drawCtx.canvas);
        if(box)render(box);else render();
        return;
      }
      const c=act.drawCtx;
      c.save();c.globalAlpha=1;c.globalCompositeOperation="source-over";
      if(act.nativeEligible)restoreNativeInk(act,act.nativeBox);
      else for(const t of act.stroke.tiles.values())if(t.base)c.putImageData(t.base,t.x,t.y);
      c.restore();act.nativeReady=false;
      act.layer._solid=act.wasSolid;act.layer._solidBox=act.solidBox;
    }else if(act.base&&act.drawCtx&&["pencil","mixer","replaceColor"].includes(act.type)){
      act.drawCtx.clearRect(0,0,W,H);act.drawCtx.drawImage(act.base,0,0);
      if(act.layer){act.layer._solid=act.wasSolid;act.layer._solidBox=act.solidBox}
    }else return;
    alphaBoundsCache.delete(act.drawCtx.canvas);render();
  }
  let recentInkPen=null;
  // A digitizer may report a large default force on pointerdown before the
  // first real packet. A tap still needs a single stamp at the original point.
  // 触控笔落笔首帧常见高压力尖峰。先正常落墨保持零延迟，若随后几个真实采样
  // 明显回落，就用原始底图重放这段很短的起笔并把首点压力收敛到稳态，避免落笔圆斑。
  function noteEarlyInk(act,x,y,pen,straight){
    const e=act.early;if(!e||e.done)return;
    if(e.started){e.points.push({x,y,pen:pen?{...pen}:null,straight:!!straight});if(pen?.pressure>0)e.pressures.push(pen.pressure)}
    // 真实数位板压力回落可能持续上百毫秒（高采样率下早已超过 28 个点）。
    // 保留更长的起笔窗口，但用行程限制重放范围，避免长笔画反复回放。
    if(e.pressures.length>=6)correctInkStart(act);
    const e2=act.early;if(!e2||e2.done){act.early=null;return}
    const first=e2.points[0];
    if(e2.points.length>=160||first&&Math.hypot(x-first.x,y-first.y)>360){act.early=null;return}
  }
  function correctInkStart(act){
    const e=act.early;if(!e||e.done||!e.started)return;
    // 等最近 6 个真实压力采样稳定后再判断，否则压力缓慢回落时会过早
    // 按中途偏高的“稳态”重放，起点圆斑仍然残留。
    if(e.pressures.length<6)return;
    const win=e.pressures.slice(-6),lo=Math.min(...win),hi=Math.max(...win);
    if(hi-lo>.035)return;
    const tail=win.slice().sort((a,b)=>a-b),steady=tail[tail.length>>1];
    if(!(steady>0)||e.startPressure<=steady*1.12||e.startPressure-steady<=.03)return;
    e.done=true;act.early=null;
    const oldBox=act.nativeBox?{...act.nativeBox}:(act.inkBox?{...act.inkBox}:null);
    const c=act.drawCtx;
    if(act.gpuInk){
      const state=act.gpuInk;
      state.pending.length=0;state.painted=false;
      clearGpuInkSurface(state.surf);
    }else if(act.nativeEligible){
      restoreNativeInk(act,oldBox);
    }else{
      c.save();c.globalAlpha=1;c.globalCompositeOperation="source-over";
      for(const t of act.stroke.tiles.values())if(t.base)c.putImageData(t.base,t.x,t.y);
      c.restore();
    }
    const pts=e.points.map(p=>({x:p.x,y:p.y,straight:p.straight,pen:p.pen?{...p.pen}:null}));
    for(const p of pts)if(p.pen&&p.pen.pressure>steady*1.04)p.pen.pressure=steady*1.04;
    const fresh=ink.begin(act.cfg,inkBackendOpts(act));
    act.stroke=fresh;act.inkBox=null;act.nativeBox=null;
    for(const p of pts)fresh.point(p.x,p.y,p.pen,p.straight);
    paintInk(act,oldBox);
  }
  function primeInk(act,moving=null){
    const contact=act.contact;if(!contact)return;
    act.contact=null;
    const pen={...contact.pen};
    if(moving){
      pen.pressure=pen.pressure>0?Math.min(pen.pressure,moving.pressure):moving.pressure;
      pen.tiltX=moving.tiltX;pen.tiltY=moving.tiltY;pen.twist=moving.twist;
    }
    act.stroke.point(act.sx,act.sy,pen,true);
    if(act.early){act.early.startPressure=pen?.pressure||0;act.early.started=true;act.early.points=[{x:act.sx,y:act.sy,pen:pen?{...pen}:null,straight:true}]}
  }
  function notePen(act,pen){
    if(!pen||pen.pressure<=0)return;
    const history=act.forces??=[];
    // Keep a short, robust estimate for the next size adjustment. Ignore
    // lift-off and rare spikes without changing any actual stroke packets.
    history[(act.forceIndex=(act.forceIndex??-1)+1)%41]=pen;
  }
  function finishPenEstimate(act){
    const sorted=act.forces?.sort((a,b)=>a.pressure-b.pressure);
    const pen=sorted?.[sorted.length>>1]||act.stroke.end?.pen;
    if(pen?.pressure>0)recentInkPen={...pen};
  }
  // The side popover is independent of pen hover and cursor preferences.
  // Use the same tip renderer, softness and pressure
  // curve as the actual brush, in document pixels, before applying view zoom.
  function drawRailTip(canvas){
    const key=["brush","pencil","mixer","eraser"].includes(tool)?tool:"brush";
    const pencil=key==="pencil",mix=key==="mixer";
    const config=pencil||mix?ink.normalize({size:artSize(toolOpts[key+"Size"],pencil?128:200),hard:mix?toolOpts.mixerHard:100,
      shape:pencil?toolOpts.pencilShape:"round",opacity:mix?toolOpts.mixerFlow:toolOpts.pencilOpacity}):artInkConfig(key);
    const pen=recentInkPen||{pressure:.5,tiltX:0,tiltY:0,twist:0};
    const dynamic=config.dynamics&&(config.sizeControl==="pressure"||config.roundControl==="pressure");
    const pressure=dynamic?Math.round(config.pose&&config.overridePressure?config.pressure:pen.pressure*100):null;
    const [w,h]=ink.cursor(config,pen),side=Math.max(1,Math.ceil(Math.hypot(w,h))+2);
    const sample=ink.begin({...config,scattering:false,angleJitter:0,sizeJitter:0,roundJitter:0,
      randomX:false,randomY:false,build:false,colors:false,opacityControl:"off",flowControl:"off",flow:100,transfer:false},
      {width:side,height:side,seed:391,mono:true,fg:"#ffffff"});
    sample.point(side/2,side/2,pen,true);
    const {angle}=sample.footprint,a=Math.abs(Math.cos(angle*Math.PI/180)),b=Math.abs(Math.sin(angle*Math.PI/180));
    const width=Math.min(side,Math.ceil(a*w+b*h)),height=Math.min(side,Math.ceil(a*h+b*w));
    canvas.width=width;canvas.height=height;
    const ctx=canvas.getContext("2d");
    if(pencil)ctx.drawImage(pencilMask(config.shape,config.size),0,0);
    else sample.flush((t,d)=>ctx.putImageData(new ImageData(d,t.w,t.h),t.x-Math.floor((side-width)/2),t.y-Math.floor((side-height)/2)));
    ctx.globalCompositeOperation="source-in";
    ctx.fillStyle=getComputedStyle(canvas).color;ctx.fillRect(0,0,width,height);
    return {w:width*zoom,h:height*zoom,diameter:Math.max(w,h),pressure,opacity:config.opacity};
  }
  function moveInk(act,e,pt){
    // Mice, trackpads, styluses and touch screens can all expose several true
    // sensor samples between frames. Using only the latest integer position
    // produces visible polygonal kinks on fast curves; feed every sample.
    const events=e.getCoalescedEvents?.()||[];
    const last=events.at(-1);
    const add=sample=>{
      let x=pt.x+(sample.clientX-e.clientX)/zoom,y=pt.y+(sample.clientY-e.clientY)/zoom;
      if(e.shiftKey){
        act.axis??=Math.abs(x-act.sx)>Math.abs(y-act.sy)?"x":"y";
        if(act.axis==="x")y=act.sy;else x=act.sx;
      }else act.axis=null;
      const pen=penSample(sample)||penSample(e);
      if(act.contact){
        if(Math.hypot(x-act.sx,y-act.sy)*zoom<.45){
          if(pen?.pressure>0)act.contact.pen=pen;
          return;
        }
        primeInk(act,pen);
      }
      notePen(act,pen);
      act.stroke.point(x,y,pen,e.shiftKey);
      noteEarlyInk(act,x,y,pen,e.shiftKey);
    };
    for(const sample of events)add(sample);
    if(!last||last.clientX!==e.clientX||last.clientY!==e.clientY||last.pressure!==e.pressure)add(e);
    brushes.meter(e);
    updateBrushCursor(e);
    // Preserve every hardware sample. Flush overlapping tile updates together
    // when a high-frequency pen supplies several packets in one display frame.
    const now=performance.now();
    if(!act.lastPaint||now-act.lastPaint>=7){
      cancelAnimationFrame(act.previewFrame);act.previewFrame=0;
      act.lastPaint=now;paintInk(act);
    }else if(!act.previewFrame){
      act.previewFrame=requestAnimationFrame(()=>{
        act.previewFrame=0;
        if(action===act){act.lastPaint=performance.now();paintInk(act)}
      });
    }
  }
  function inkBackendOpts(act){
    const o={...act.inkOpts};
    if(act.gpuInk)return act.gpuInk.complex?{...o,gpu:act.gpuInk.dab}:{...o,native:act.gpuInk.dab};
    if(act.nativeEligible)return {...o,native:makeNativeInk(act)};
    return o;
  }
  function startInk(e,pt,layer,drawCtx,isE){
    const cfg=artInkConfig(isE?"eraser":"brush"),maskEdit=!!(editingMask&&layer.maskCtx);
    const erase=isE||!!(maskEdit&&hexToRgb(fgColor).reduce((a,b)=>a+b,0)<380);
    const locked=!!(layer.alphaLock&&drawCtx===layer.ctx);
    if(locked&&erase){toast("透明像素已锁定，请先解锁再擦除");return}
    if(maskEdit||isE)cfg.mode="source-over";
    const norm=ink.normalize(cfg);
    const act={type:isE?"eraser":"brush",pointerId:e.pointerId,pointerType:e.pointerType,layer,cfg,norm,drawCtx,erase,locked,
      mask:selection?maskOf(selection):null,editMask:maskEdit,sx:pt.x,sy:pt.y,wasSolid:layer._solid,solidBox:layer._solidBox};
    act.nativeEligible=nativeInkEligible(norm,symMode,act);
    if(!act.editMask&&prefs.gpu!==false&&!prefs.lowMem){
      const surf=gpuInkRenderer();
      if(gpuInkEligible(act,surf)){
        const solid=nativeInkEligible(norm,"off",{...act,mask:null,editMask:false,locked:false});
        const g=solid&&norm.shape!=="sample"?makeGpuInk(act,norm):(gpuComplexEligible(norm)?makeGpuComplexInk(act,norm):null);
        if(g){act.gpuInk=g;gpuInkActive=g;app.dataset.inkRenderer=g.complex?"webgl2-complex":"webgl2";}
      }
    }
    if(act.nativeEligible&&!act.gpuInk){
      app.dataset.inkRenderer="canvas2d";
      const frame=history[histIdx],sl=frame?.layers?.find(x=>x.id===layer.id),bc=sl?.canvas;
      if(bc&&bc!==layer.canvas&&!sl.region&&bc.width===W&&bc.height===H)act.nativeBase=bc;
      else act.nativeEligible=false;
    }else if(!act.gpuInk)app.dataset.inkRenderer="canvas2d";
    act.inkOpts={width:W,height:H,fg:maskEdit||isE?"#ffffff":fgColor,bg:bgColor,mono:maskEdit||isE,symmetry:symMode};
    if(!erase&&!maskEdit){
      if(layer._solid&&!layer.mask){const b=solidLayerBounds(layer);act.boundsKnown=true;act.boundsBase=b?{...b}:null}
      else{const memo=layerBoundsMemo.get(layer);if(memo&&memo.epoch===layerBoundsEpoch){act.boundsKnown=true;act.boundsBase=memo.box?{...memo.box}:null}}
    }
    const stroke=ink.begin(cfg,inkBackendOpts(act));
    act.stroke=stroke;
    action=act;
    if(e.shiftKey&&lastStroke?.ctx===drawCtx&&lastStroke.tool===act.type)stroke.point(lastStroke.x,lastStroke.y,penSample(e),true);
    const pressureSensitive=cfg.dynamics&&(cfg.sizeControl==="pressure"||cfg.roundControl==="pressure")||
      cfg.transfer&&(cfg.opacityControl==="pressure"||cfg.flowControl==="pressure");
    if(pressureSensitive&&!(norm.pose&&norm.overridePressure)&&!e.shiftKey&&!cfg.build)act.early={points:[],pressures:[],startPressure:0,started:false,done:false};
    if(drawingMode?.on()&&e.pointerType==="pen"&&pressureSensitive&&!(norm.pose&&norm.overridePressure)&&!e.shiftKey&&!norm.build){
      act.contact={pen:penSample(e)};
    }else{
      const startPen=penSample(e);
      stroke.point(pt.x,pt.y,startPen,true);paintInk(act);
      if(act.early){act.early.startPressure=startPen?.pressure||0;act.early.started=true;act.early.points=[{x:pt.x,y:pt.y,pen:startPen?{...startPen}:null,straight:true}]}
    }
    brushes.meter(e);updateBrushCursor(e);
    if(cfg.build)act.airTimer=setInterval(()=>{
      if(action!==act){clearInterval(act.airTimer);return}
      stroke.buildup();paintInk(act);if(brushCursor.style.display==="block")sizeInkCursor(stroke.footprint);
    },1000/cfg.buildRate);
  }
  /* ---------- 颜色替换 / 混合器画笔 ---------- */
  function rgbToHsl(r,g,b){
    r/=255;g/=255;b/=255;const mx=Math.max(r,g,b),mn=Math.min(r,g,b),l=(mx+mn)/2;let h=0,s=0;
    if(mx!==mn){const d=mx-mn;s=l>0.5?d/(2-mx-mn):d/(mx+mn);h=mx===r?(g-b)/d+(g<b?6:0):mx===g?(b-r)/d+2:(r-g)/d+4;h/=6}
    return [h,s,l];
  }
  function hslToRgb(h,s,l){
    if(s===0)return [l*255,l*255,l*255];
    const q=l<0.5?l*(1+s):l+s-l*s,p=2*l-q;
    const f=t=>{t=(t+1)%1;return t<1/6?p+(q-p)*6*t:t<1/2?q:t<2/3?p+(q-p)*(2/3-t)*6:p};
    return [f(h+1/3)*255,f(h)*255,f(h-1/3)*255];
  }
  function areaAvgColor(base,cx,cy,rad){
    const x0=clamp(Math.floor(cx-rad),0,W-1),y0=clamp(Math.floor(cy-rad),0,H-1),x1=clamp(Math.ceil(cx+rad),x0+1,W),y1=clamp(Math.ceil(cy+rad),y0+1,H);
    let r=0,g=0,b=0,n=0;
    try{
      const d=base.getContext("2d").getImageData(x0,y0,x1-x0,y1-y0).data;
      for(let i=0;i<d.length;i+=16){
        const a=d[i+3];r+=d[i]*a;g+=d[i+1]*a;b+=d[i+2]*a;n+=a;
      }
    }catch{}
    return n?[r/n,g/n,b/n]:hexToRgb(fgColor);
  }
  function colorToolStamp(act,x,y,size){
    const cctx=act.drawCtx,rad=Math.max(0.5,size/2);
    const x0=Math.max(0,Math.floor(x-rad)),y0=Math.max(0,Math.floor(y-rad)),x1=Math.min(W,Math.ceil(x+rad)),y1=Math.min(H,Math.ceil(y+rad));
    if(x1<=x0||y1<=y0)return;
    const bw=x1-x0,bh=y1-y0;
    let img,sel=null;
    // Read the current patch so the corners of a new dab cannot erase the
    // previous stroke. The unmodified source remains available for sampling.
    try{img=cctx.getImageData(x0,y0,bw,bh)}catch{return}
    if(act.coverage)sel=act.coverage.getImageData(x0,y0,bw,bh).data;
    let touched=false;
    const d=img.data,inner=clamp(act.hd/100,0,0.98);
    const [fh,fs,fl]=rgbToHsl(...act.fgRGB),tol=clamp(act.tol/100,0,1);
    let mr=act.mixCol?.[0]??act.fgRGB[0],mg=act.mixCol?.[1]??act.fgRGB[1],mb=act.mixCol?.[2]??act.fgRGB[2];
    for(let py=0;py<bh;py++){
      const dy=(y0+py+0.5-y)/rad;
      for(let px=0;px<bw;px++){
        const dx=(x0+px+0.5-x)/rad,dist=Math.hypot(dx,dy);if(dist>1)continue;
        const i=(py*bw+px)*4,under=d[i+3]/255;
        if(!under&&(act.type==="replaceColor"||act.locked))continue;
        let cov=dist<=inner?1:clamp((1-dist)/Math.max(0.001,1-inner),0,1);cov=cov*cov*(3-2*cov);
        if(sel)cov*=sel[i+3]/255;
        if(cov<=0)continue;
        const r=d[i],g=d[i+1],b=d[i+2];let tr=r,tg=g,tb=b,a=cov;
        if(act.type==="replaceColor"){
          const [h,s,l]=rgbToHsl(r,g,b);
          const dh=Math.min(Math.abs(h-fh),1-Math.abs(h-fh));
          const satGate=(s>0.08||fs>0.08)?1:0.25;
          const dcol=Math.sqrt(dh*dh*satGate*0.6+(s-fs)*(s-fs)*0.25+(l-fl)*(l-fl)*0.15);
          if(tol<=0.005){if(dcol>0.05)continue}
          else if(dcol>tol)continue;
          else if(dcol>tol*0.68)cov*=clamp(1-(dcol-tol*0.68)/(tol*0.32),0,1);
          const res=act.mode==="color"?hslToRgb(fh,fs,l):act.mode==="luminosity"?hslToRgb(h,s,fl):hslToRgb(fh,s,l);
          tr=res[0];tg=res[1];tb=res[2];a=cov*act.opacity;
        }else{
          a=cov*act.flow/100*act.pressure;tr=mr;tg=mg;tb=mb;
          if(act.maskEdit){
            if(act.maskErase){d[i+3]*=1-a;touched=true;continue}
            tr=tg=tb=255;
          }
          if(!act.locked){
            const out=a+under*(1-a);
            if(!out)continue;
            d[i+3]=out*255;a/=out;
          }
        }
        d[i]=Math.round(r+(tr-r)*a);d[i+1]=Math.round(g+(tg-g)*a);d[i+2]=Math.round(b+(tb-b)*a);touched=true;
      }
    }
    if(!touched)return;
    if(!act.painted&&!act.maskEdit)dropLayerSolid(act.layer);
    act.painted=true;alphaBoundsCache.delete(cctx.canvas);
    cctx.putImageData(img,x0,y0);
  }
  function colorToolLine(act,x0,y0,x1,y1,size,pressure=act.pressure){
    const lastPressure=act.pressure;
    const dist=Math.hypot(x1-x0,y1-y0),step=Math.max(2,size*0.18),n=Math.max(1,Math.min(140,Math.ceil(dist/step)));
    for(let i=1;i<=n;i++){
      const t=i/n,x=x0+(x1-x0)*t,y=y0+(y1-y0)*t;
      if(act.type==="mixer"){
        act.pressure=lastPressure+(pressure-lastPressure)*t;
        const samp=areaAvgColor(act.base,x,y,Math.max(3,size*0.28));
        const wet=act.wet/100,mix=act.mix/100*0.22;
        const tgt=[act.fgRGB[0]*(1-wet)+samp[0]*wet,act.fgRGB[1]*(1-wet)+samp[1]*wet,act.fgRGB[2]*(1-wet)+samp[2]*wet];
        act.mixCol=[act.mixCol[0]+(tgt[0]-act.mixCol[0])*mix,act.mixCol[1]+(tgt[1]-act.mixCol[1])*mix,act.mixCol[2]+(tgt[2]-act.mixCol[2])*mix];
      }
      for(const [sx,sy] of symmetryPoints(x,y))colorToolStamp(act,sx,sy,size);
    }
  }

  /* ---------- 铅笔工具（对齐 Photoshop 铅笔语义） ----------
     与画笔的区别：铅笔永远是硬边、无抗锯齿、像素网格对齐的像素笔；
     没有硬度 / 流量 / 平滑；支持“自动抹除”（起笔在包含前景色的像素上时改用背景色）。
     整条笔画先累积到覆盖率 Layer，再按不透明度一次性合成到图层，保证同一笔画重叠处不超过设定不透明度。 */
  const pencilMaskCache=new Map();
  function pencilMask(shape,size){
    const n=Math.max(1,Math.round(size)),key=(shape==="square"?"sq":"rd")+"|"+n;
    if(pencilMaskCache.has(key))return pencilMaskCache.get(key);
    const c=makeCanvas(n,n),cx=c.getContext("2d"),img=cx.createImageData(n,n),d=img.data;
    const rr=n<=2?1:Math.max(0.75,n/2-0.25);
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){
      let inside;
      if(shape==="square"||n<=2)inside=true;
      else{const dx=x+0.5-n/2,dy=y+0.5-n/2;inside=dx*dx+dy*dy<=rr*rr+0.0001}
      if(inside){const i=(y*n+x)*4;d[i]=255;d[i+1]=255;d[i+2]=255;d[i+3]=255}
    }
    cx.putImageData(img,0,0);
    if(pencilMaskCache.size>60)pencilMaskCache.clear();
    pencilMaskCache.set(key,c);return c;
  }
  let pencilTipCache={key:"",canvas:null};
  function pencilTip(color,shape,size){
    const n=Math.max(1,Math.round(size)),key=color+"|"+(shape==="square"?"sq":"rd")+"|"+n;
    if(pencilTipCache.key===key&&pencilTipCache.canvas)return pencilTipCache.canvas;
    const mask=pencilMask(shape,n),c=makeCanvas(n,n),cx=c.getContext("2d");
    cx.imageSmoothingEnabled=false;cx.drawImage(mask,0,0);
    cx.globalCompositeOperation="source-in";cx.fillStyle=color;cx.fillRect(0,0,n,n);
    pencilTipCache={key,canvas:c};return c;
  }
  function stampPencilCoverage(covCtx,x,y,size,color,erase,shape,tip){
    if(!covCtx)return;
    const n=Math.max(1,Math.round(size)),t=tip||pencilTip(erase?"#ffffff":color,shape,n);
    covCtx.save();covCtx.globalAlpha=1;covCtx.globalCompositeOperation="source-over";covCtx.imageSmoothingEnabled=false;
    for(const [sx,sy] of symmetryPoints(x,y)){
      const bx=Math.floor(sx),by=Math.floor(sy),ox=bx-Math.floor((n-1)/2),oy=by-Math.floor((n-1)/2);
      covCtx.drawImage(t,ox,oy);
    }
    covCtx.restore();
  }
  function pencilLineCoverage(covCtx,x0,y0,x1,y1,size,color,erase,shape,tip,skipStart){
    if(!covCtx)return;
    let ix=Math.floor(x0),iy=Math.floor(y0),ex=Math.floor(x1),ey=Math.floor(y1);
    const dx=Math.abs(ex-ix),dy=Math.abs(ey-iy),sx=ix<ex?1:-1,sy=iy<ey?1:-1;let err=dx-dy,first=true;
    while(true){
      if(!(first&&skipStart))stampPencilCoverage(covCtx,ix+0.5,iy+0.5,size,color,erase,shape,tip);
      first=false;
      if(ix===ex&&iy===ey)break;
      const e2=2*err;
      if(e2>-dy){err-=dy;ix+=sx}
      if(e2<dx){err+=dx;iy+=sy}
    }
  }
  // 把覆盖率 Layer 一次性合成到目标图层/蒙版（保留选区与透明锁；支持混合模式、不透明度、蒙版擦除）
  // Pixel pencil and mixer strokes only update the swept area. Include
  // mirrored copies and a one-pixel guard for the even-width pixel tip.
  function strokeRect(x,y,ex,ey,size){
    const r=Math.ceil(size*.5)+1;
    let l=Math.min(x,ex)-r,t=Math.min(y,ey)-r,right=Math.max(x,ex)+r,bottom=Math.max(y,ey)+r;
    if(symMode==="vertical"||symMode==="both")[l,right]=[Math.min(l,W-right),Math.max(right,W-l)];
    if(symMode==="horizontal"||symMode==="both")[t,bottom]=[Math.min(t,H-bottom),Math.max(bottom,H-t)];
    l=Math.max(0,Math.floor(l));t=Math.max(0,Math.floor(t));
    const w=Math.min(W,Math.ceil(right))-l,h=Math.min(H,Math.ceil(bottom))-t;
    return w>0&&h>0?{x:l,y:t,w,h}:null;
  }
  function applyPencilCoverage(act,rect){
    if(!act||!act.drawCtx||!act.base||!act.cov)return;
    const al=activeLayer();
    if(al&&act.drawCtx===al.ctx)dropLayerSolid(al);
    if(rect&&!selection&&!(al?.alphaLock&&act.drawCtx===al.ctx)){
      const c=act.drawCtx,{x,y,w,h}=rect;
      c.save();c.globalAlpha=1;c.globalCompositeOperation="source-over";c.imageSmoothingEnabled=false;
      c.clearRect(x,y,w,h);c.drawImage(act.base,x,y,w,h,x,y,w,h);
      c.globalCompositeOperation=act.erase?"destination-out":act.mode||"source-over";
      c.globalAlpha=clamp((act.op??100)/100,0,1);
      c.drawImage(act.cov,x,y,w,h,x,y,w,h);c.restore();
      alphaBoundsCache.delete(c.canvas);return;
    }
    withSelection(act.drawCtx,c=>{
      c.save();
      c.globalCompositeOperation="source-over";c.globalAlpha=1;
      c.clearRect(0,0,W,H);
      c.drawImage(act.base,0,0);
      const alpha=clamp((act.op??100)/100,0,1);
      if(alpha>0){
        c.imageSmoothingEnabled=false;
        if(act.erase){c.globalCompositeOperation="destination-out";c.globalAlpha=alpha;c.drawImage(act.cov,0,0)}
        else{c.globalCompositeOperation=act.mode||"source-over";c.globalAlpha=alpha;c.drawImage(act.cov,0,0)}
      }
      c.restore();
    });
    alphaBoundsCache.delete(act.drawCtx.canvas);
  }
  function stampClone(ctx,dx,dy,sx,sy,size){
    const r=size/2;
    withSelection(ctx,c=>{
      c.save();c.beginPath();c.arc(dx,dy,r,0,Math.PI*2);c.clip();
      c.drawImage(display,sx-r,sy-r,size,size,dx-r,dy-r,size,size);
      c.restore();
    });
  }
  function stampMosaic(ctx,cx,cy,size){
    const r=Math.round(size/2),x0=clamp(Math.floor(cx-r),0,W-1),y0=clamp(Math.floor(cy-r),0,H-1);
    const x1=clamp(Math.ceil(cx+r),1,W),y1=clamp(Math.ceil(cy+r),1,H);
    const bw=x1-x0,bh=y1-y0;if(bw<2||bh<2)return;
    if(toolOpts.mosaicMode==="blur"){
      const sig=Math.max(2,toolOpts.mosaicStrength/2);
      withSelection(ctx,c=>{
        c.save();c.beginPath();c.arc(cx,cy,r,0,Math.PI*2);c.clip();
        if(supportsCanvasFilter()){
          c.filter=`blur(${sig}px)`;
          c.drawImage(activeLayer().canvas,0,0);
          c.filter="none";
        }else{
          const padR=Math.ceil(sig*3),bx=Math.max(0,x0-padR),by=Math.max(0,y0-padR),bx1=Math.min(W,x1+padR),by1=Math.min(H,y1+padR);
          const crop=makeCanvas(Math.max(1,bx1-bx),Math.max(1,by1-by));
          crop.getContext("2d").drawImage(activeLayer().canvas,bx,by,crop.width,crop.height,0,0,crop.width,crop.height);
          c.drawImage(blurCanvasFallback(crop,sig),bx,by);
        }
        c.restore();
      });
    }else{
      const blk=Math.max(4,toolOpts.mosaicStrength);
      const img=ctx.getImageData(x0,y0,bw,bh),d=img.data;
      for(let y=0;y<bh;y+=blk)for(let x=0;x<bw;x+=blk){
        if(Math.hypot(x0+x-cx,y0+y-cy)>r)continue;
        const p=(y*bw+x)*4,rr=d[p],gg=d[p+1],bb=d[p+2],aa=d[p+3];
        for(let dy=0;dy<blk&&y+dy<bh;dy++)for(let dx=0;dx<blk&&x+dx<bw;dx++){
          const i=((y+dy)*bw+(x+dx))*4;d[i]=rr;d[i+1]=gg;d[i+2]=bb;d[i+3]=aa;
        }
      }
      withSelection(ctx,c=>c.putImageData(img,x0,y0));
    }
  }

  function floodAction(ctx,sx,sy,tolerance,mode,operation){
    const ix=Math.floor(sx),iy=Math.floor(sy);
    if(ix<0||iy<0||ix>=W||iy>=H)return false;
    lastSeed={x:ix,y:iy};
    const sampleCtx=(mode==="wand"&&toolOpts.wandAllLayers)?dctx:ctx;
    const img=sampleCtx.getImageData(0,0,W,H),data=img.data;
    const p0=(iy*W+ix)*4;
    const sr=data[p0],sg=data[p0+1],sb=data[p0+2],sa=data[p0+3];
    const fillRgb=mode==="wand"?[0,0,0,0]:[...hexToRgb(fgColor),255];
    if(mode==="fill"&&sr===fillRgb[0]&&sg===fillRgb[1]&&sb===fillRgb[2]&&sa===255)return false;
    const tol=tolerance*2.55,visited=new Uint8Array(W*H);
    const match=idx=>{const p=idx*4;return Math.abs(data[p]-sr)<=tol&&Math.abs(data[p+1]-sg)<=tol&&Math.abs(data[p+2]-sb)<=tol&&Math.abs(data[p+3]-sa)<=tol};
    if(mode==="wand"&&!toolOpts.wandContiguous){
      for(let i=0;i<visited.length;i++)if(match(i))visited[i]=1;
    }else{
      const stack=[ix,iy];
      while(stack.length){
        const y=stack.pop(),x=stack.pop();
        let lx=x;while(lx>=0&&!visited[y*W+lx]&&match(y*W+lx))lx--;lx++;
        let rx=x;while(rx<W&&!visited[y*W+rx]&&match(y*W+rx))rx++;rx--;
        let up=false,dn=false;
        for(let cx=lx;cx<=rx;cx++){
          const idx=y*W+cx;visited[idx]=1;
          if(mode==="fill"){const p=idx*4;data[p]=fillRgb[0];data[p+1]=fillRgb[1];data[p+2]=fillRgb[2];data[p+3]=fillRgb[3]}
          if(y>0){const u=(y-1)*W+cx,m=!visited[u]&&match(u);if(!up&&m){stack.push(cx,y-1);up=true}else if(up&&!m)up=false}
          if(y<H-1){const d=(y+1)*W+cx,m=!visited[d]&&match(d);if(!dn&&m){stack.push(cx,y+1);dn=true}else if(dn&&!m)dn=false}
        }
      }
    }
    if(mode==="wand"){
      const mask=makeCanvas(W,H),mImg=mask.getContext("2d").createImageData(W,H),md=mImg.data;
      for(let i=0;i<visited.length;i++)md[i*4+3]=visited[i]*255;
      mask.getContext("2d").putImageData(mImg,0,0);combineSelection({mask},selection,operation);
    }else withSelection(ctx,c=>c.putImageData(img,0,0));
    return true;
  }

  /* ---------- 污点修复 / 快速选择 / 内容识别填充 / 选择并遮住 / 钢笔路径 ---------- */
  function stampHeal(ctx,x,y,size,hard){
    if(!ctx)return;
    const r=Math.max(2,size/2),pad=Math.max(6,Math.ceil(r*0.5)+2);
    const x0=clamp(Math.floor(x-r-pad),0,W-1),y0=clamp(Math.floor(y-r-pad),0,H-1),x1=clamp(Math.ceil(x+r+pad),0,W-1),y1=clamp(Math.ceil(y+r+pad),0,H-1);
    const bw=x1-x0+1,bh=y1-y0+1;if(bw<=0||bh<=0)return;
    const dst=ctx.getImageData(x0,y0,bw,bh),dd=dst.data,n=bw*bh;
    // 取修复圆盘外一圈「干净区域」的加权平均（PS 污点修复的核心：用周围像素重建圆盘内容），
    // 透明通道一并参与，这样透明背景上的污点也能被彻底去掉。
    let sr=0,sg=0,sb=0,sa=0,sw=0;
    const ringOut=r+pad;
    for(let py=0;py<bh;py++)for(let px=0;px<bw;px++){
      const dx=x0+px+0.5-x,dy=y0+py+0.5-y,d=Math.hypot(dx,dy);
      if(d<=r*0.92||d>ringOut)continue;
      const di=(py*bw+px)*4,w=1/(0.35+Math.pow((d-r)/Math.max(1,pad),2));
      sr+=dd[di]*w;sg+=dd[di+1]*w;sb+=dd[di+2]*w;sa+=dd[di+3]*w;sw+=w;
    }
    if(sw<1e-4)return;
    const fill=[sr/sw,sg/sw,sb/sw,sa/sw];
    const edge=0.55+(clamp(hard==null?70:hard,0,100)/100)*0.6;
    for(let py=0;py<bh;py++)for(let px=0;px<bw;px++){
      const i=py*bw+px,di=i*4,dx=x0+px+0.5-x,dy=y0+py+0.5-y,dist=Math.hypot(dx,dy);
      if(dist>r)continue;
      const f=clamp((1-dist/r)*edge*1.7,0,1);
      for(let k=0;k<4;k++)dd[di+k]=clamp(Math.round(dd[di+k]*(1-f)+fill[k]*f),0,255);
    }
    ctx.putImageData(dst,x0,y0);
  }
  function quickFlood(data,acc,seedX,seedY,tol){
    const ix=clamp(Math.floor(seedX),0,W-1),iy=clamp(Math.floor(seedY),0,H-1),p0=(iy*W+ix)*4;
    const sr=data[p0],sg=data[p0+1],sb=data[p0+2],sa=data[p0+3],lim=tol*2.55;
    const match=idx=>{const p=idx*4;return Math.abs(data[p]-sr)<=lim&&Math.abs(data[p+1]-sg)<=lim&&Math.abs(data[p+2]-sb)<=lim&&Math.abs(data[p+3]-sa)<=lim};
    const stack=[ix,iy];
    while(stack.length){
      const y=stack.pop(),x=stack.pop();if(x<0||y<0||x>=W||y>=H)continue;
      const idx=y*W+x;if(acc[idx]||!match(idx))continue;
      let lx=x;while(lx>=0&&!acc[y*W+lx]&&match(y*W+lx))lx--;lx++;
      let rx=x;while(rx<W&&!acc[y*W+rx]&&match(y*W+rx))rx++;rx--;
      let up=false,dn=false;
      for(let cx=lx;cx<=rx;cx++){
        const c=y*W+cx;acc[c]=1;
        if(y>0){const u=c-W,m=!acc[u]&&match(u);if(!up&&m){stack.push(cx,y-1);up=true}else if(up&&!m)up=false}
        if(y<H-1){const d=c+W,m=!acc[d]&&match(d);if(!dn&&m){stack.push(cx,y+1);dn=true}else if(dn&&!m)dn=false}
      }
    }
  }
  function quickAccToMask(acc){
    const mask=makeCanvas(W,H),mc=mask.getContext("2d"),img=mc.createImageData(W,H),d=img.data;
    for(let i=0;i<acc.length;i++)if(acc[i])d[i*4+3]=255;
    mc.putImageData(img,0,0);return mask;
  }
  function contentAwareFill(){
    if(protectText(false))return;
    const l=activeLayer();if(!l||l.isFolder||l.adjustment){toast("请先选择像素图层");return}
    if(!selection?.mask){toast("请先建立选区，再执行内容识别填充");return}
    const img=l.ctx.getImageData(0,0,W,H),d=img.data;
    const md=maskOf(selection).getContext("2d").getImageData(0,0,W,H).data;
    const total=W*H,sel=new Uint8Array(total),known=new Uint8Array(total),dist=new Int16Array(total);
    for(let i=0;i<total;i++){const a=md[i*4+3]>127;sel[i]=a?1:0;known[i]=a?0:(d[i*4+3]<8?2:1);if(a)dist[i]=-1}
    const q=[];
    for(let i=0;i<total;i++){
      if(!sel[i])continue;
      const x=i%W,y=(i/W)|0;
      if((x>0&&known[i-1]===1)||(x<W-1&&known[i+1]===1)||(y>0&&known[i-W]===1)||(y<H-1&&known[i+W]===1)){dist[i]=0;q.push(i)}
    }
    let head=0;
    while(head<q.length){
      const i=q[head++],x=i%W,y=(i/W)|0;
      if(known[i])continue;
      let R=0,G=0,B=0,n=0;
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
        if(!dx&&!dy)continue;const nx=x+dx,ny=y+dy;if(nx<0||ny<0||nx>=W||ny>=H)continue;
        const j=ny*W+nx;if(known[j]!==1&&known[j]!==3)continue;
        const wj=known[j]===3?Math.max(1,6-dist[j]):3,p=j*4;
        R+=d[p]*wj;G+=d[p+1]*wj;B+=d[p+2]*wj;n+=wj;
      }
      if(n>0){const p=i*4;d[p]=R/n;d[p+1]=G/n;d[p+2]=B/n;d[p+3]=255}
      known[i]=3;
      const nd=dist[i]+1;
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
        const nx=x+dx,ny=y+dy;if(nx<0||ny<0||nx>=W||ny>=H)continue;
        const j=ny*W+nx;if(sel[j]&&!known[j]&&dist[j]<0){dist[j]=nd;q.push(j)}
      }
    }
    withSelection(l.ctx,c=>c.putImageData(img,0,0));
    render();pushHistory("内容识别填充");toast("已完成内容识别填充");
  }
  function growSelection(){
    if(!selection?.mask){toast("请先建立选区");return}
    const img=dctx.getImageData(0,0,W,H).data,m=maskOf(selection).getContext("2d").getImageData(0,0,W,H).data;
    const total=W*H,out=new Uint8Array(total),q=[];
    for(let i=0;i<total;i++)if(m[i*4+3]>127){out[i]=1;q.push(i)}
    const tol=toolOpts.tolerance*2.55;let head=0;
    while(head<q.length){
      const i=q[head++],x=i%W,y=(i/W)|0,p=i*4;
      for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
        const nx=x+dx,ny=y+dy;if(nx<0||ny<0||nx>=W||ny>=H)continue;const j=ny*W+nx;if(out[j])continue;
        const jp=j*4;
        if(Math.abs(img[jp]-img[p])<=tol&&Math.abs(img[jp+1]-img[p+1])<=tol&&Math.abs(img[jp+2]-img[p+2])<=tol&&Math.abs(img[jp+3]-img[p+3])<=tol){out[j]=1;q.push(j)}
      }
    }
    const mask=makeCanvas(W,H),mc=mask.getContext("2d"),im=mc.createImageData(W,H),dd=im.data;
    for(let i=0;i<total;i++)if(out[i])dd[i*4+3]=255;
    mc.putImageData(im,0,0);
    selection=maskSelection(mask);drawOverlay();updateSelFloat();pushHistory("扩大选取",null,true);toast("已按容差扩大选取");
  }
  function similarSelection(){
    const seed=lastSeed||{x:W>>1,y:H>>1};
    const ix=clamp(Math.floor(seed.x),0,W-1),iy=clamp(Math.floor(seed.y),0,H-1);
    const data=dctx.getImageData(0,0,W,H).data,p0=(iy*W+ix)*4,lim=toolOpts.tolerance*2.55;
    const mask=makeCanvas(W,H),mc=mask.getContext("2d"),im=mc.createImageData(W,H),dd=im.data;
    for(let i=0;i<W*H;i++){const p=i*4;if(Math.abs(data[p]-data[p0])<=lim&&Math.abs(data[p+1]-data[p0+1])<=lim&&Math.abs(data[p+2]-data[p0+2])<=lim&&Math.abs(data[p+3]-data[p0+3])<=lim)dd[p+3]=255}
    mc.putImageData(im,0,0);
    selection=maskSelection(mask);drawOverlay();updateSelFloat();pushHistory("选取相似",null,true);toast("已选取相似颜色区域");
  }
  let selMaskState=null;
  function applySelMaskPreview(){
    if(!selMaskState)return;
    const {orig,params}=selMaskState,rf=Math.max(0,Math.round(params.feather));
    const out=makeCanvas(W,H),oc=out.getContext("2d");
    if(rf>0){
      if(supportsCanvasFilter()){oc.filter=`blur(${rf}px)`;oc.drawImage(orig,0,0);oc.filter="none"}
      else oc.drawImage(blurCanvasFallback(orig,rf),0,0);
    }else oc.drawImage(orig,0,0);
    const id=oc.getImageData(0,0,W,H),dd=id.data,shift=params.shift*2.55,k=1+(params.contrast>0?params.contrast/100*1.6:params.contrast/100*0.7);
    for(let i=0;i<dd.length;i+=4){
      let a=dd[i+3]/255;
      if(params.shift!==0)a=clamp((a*255-shift)/Math.max(1,255-Math.abs(shift)),0,1);
      a=clamp((a-0.5)*k+0.5,0,1);
      if(params.invert)a=1-a;
      dd[i+3]=Math.round(a*255);
    }
    oc.putImageData(id,0,0);
    selection={mask:out,path:null};drawOverlay();updateSelFloat();
  }
  function openSelectMaskDialog(){
    if(!selection?.mask){toast("请先建立选区");return}
    const orig=maskOf(selection);
    selMaskState={orig,params:{feather:2,contrast:20,shift:0,invert:false},prev:selection};
    const wrap=$("ps-selmask-fields");wrap.innerHTML="";
    const add=(key,title,min,max,step,unit,val)=>{
      const lab=document.createElement("label");lab.innerHTML=`${title}<input type="range" min="${min}" max="${max}" step="${step}"><output></output>`;
      const inp=lab.querySelector("input"),out=lab.querySelector("output");
      inp.value=val;out.textContent=val+unit;
      inp.oninput=()=>{selMaskState.params[key]=+inp.value;out.textContent=inp.value+unit;applySelMaskPreview()};
      wrap.append(lab);
    };
    add("feather","羽化",0,60,0.5," px",2);
    add("shift","边缘收缩",-30,30,0.5," px",0);
    add("contrast","对比度",-100,100,1,"%",20);
    const chk=document.createElement("label");chk.className="ps-check-row";
    chk.innerHTML=`<input type="checkbox"><span>反相（反转选区）</span>`;
    chk.querySelector("input").onchange=e=>{selMaskState.params.invert=e.target.checked;applySelMaskPreview()};
    wrap.append(chk);
    const tip=document.createElement("small");tip.textContent="拖动滑杆实时预览选区边缘；确定后生成可撤销的选区步骤。";wrap.append(tip);
    applySelMaskPreview();selMaskDlg.showModal();
  }
  function closeSelMask(apply){
    if(!selMaskState)return;
    const st=selMaskState;selMaskState=null;if(selMaskDlg.open)selMaskDlg.close();
    if(apply){selection=maskSelection(st.orig);pushHistory("选择并遮住",null,true);drawOverlay();updateSelFloat();toast("已应用选择并遮住")}
    else{selection=st.prev;drawOverlay();updateSelFloat()}
  }
  $("ps-selmask-close").onclick=$("ps-selmask-cancel").onclick=()=>closeSelMask(false);
  $("ps-selmask-ok").onclick=()=>closeSelMask(true);
  $("ps-selmask-reset").onclick=()=>{if(selMaskState){selMaskState.params={feather:0,contrast:0,shift:0,invert:false};const rf=$("ps-selmask-fields");[...rf.querySelectorAll("input[type=range]")].forEach((inp,i)=>{inp.value=0;inp.nextElementSibling.textContent=i===1?"0 px":i===2?"0%":"0 px"});rf.querySelector("input[type=checkbox]").checked=false;applySelMaskPreview()}};
  selMaskDlg.addEventListener("cancel",e=>{e.preventDefault();closeSelMask(false)});
  function clonePen(points,closed){return {points:points.map(p=>({...p})),closed:!!closed}}
  function buildPenPath(points,closed,hover){
    const p=new Path2D();if(!points.length)return p;
    p.moveTo(points[0].x,points[0].y);
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i];
      p.bezierCurveTo(a.ox??a.x,a.oy??a.y,b.ix??b.x,b.iy??b.y,b.x,b.y);
    }
    if(closed&&points.length>2){
      const a=points.at(-1),b=points[0];
      p.bezierCurveTo(a.ox??a.x,a.oy??a.y,b.ix??b.x,b.iy??b.y,b.x,b.y);p.closePath();
    }else if(hover&&points.length){
      const a=points.at(-1);p.bezierCurveTo(a.ox??a.x,a.oy??a.y,hover.x,hover.y,hover.x,hover.y);
    }
    return p;
  }
  function penToSelection(){
    if(!penPath||penPath.points.length<2){toast("请先用钢笔工具绘制路径");return}
    const mask=makeCanvas(W,H);mask.getContext("2d").fill(buildPenPath(penPath.points,true));
    selection=maskSelection(mask);drawOverlay();updateSelFloat();pushHistory("路径转选区",null,true);toast("路径已转为选区");
  }
  function penFillPath(){
    if(!penPath||penPath.points.length<2){toast("请先用钢笔工具绘制路径");return}
    if(protectText())return;const l=activeLayer();if(!l||l.isFolder||l.adjustment){toast("请先选择像素图层");return}
    withSelection(l.ctx,c=>{c.save();c.fillStyle=fgColor;c.fill(buildPenPath(penPath.points,true));c.restore()});
    render();changed("填充路径");toast("已用前景色填充路径");
  }
  function penStrokePath(){
    if(!penPath||penPath.points.length<2){toast("请先用钢笔工具绘制路径");return}
    if(protectText())return;const l=activeLayer();if(!l||l.isFolder||l.adjustment){toast("请先选择像素图层");return}
    withSelection(l.ctx,c=>{c.save();c.strokeStyle=fgColor;c.lineWidth=Math.max(1,toolOpts.brushSize);c.lineCap="round";c.lineJoin="round";c.globalAlpha=toolOpts.brushOpacity/100;c.stroke(buildPenPath(penPath.points,false));c.restore()});
    render();changed("描边路径");toast("已描边路径");
  }
  function penSavePath(){
    if(!penPath||!penPath.points.length){toast("当前没有可保存的路径");return}
    paths.push({name:"路径 "+(paths.length+1),points:penPath.points.map(p=>({...p})),closed:!!penPath.closed});
    activePathIdx=paths.length-1;renderPathsUI();toast("已保存路径到「路径」面板");
  }
  function penDeletePath(){penPath=null;penHover=null;activePathIdx=-1;drawOverlay();renderPathsUI();toast("已删除当前路径")}
  $("ps-path-save").onclick=penSavePath;
  $("ps-path-sel").onclick=penToSelection;
  $("ps-path-fill").onclick=penFillPath;
  $("ps-path-stroke").onclick=penStrokePath;
  $("ps-path-del").onclick=penDeletePath;
  function stampHist(ctx,x,y,size,hard,src){
    const r=Math.max(2,size/2),d=Math.max(2,Math.ceil(r*2));
    const tmp=makeCanvas(d,d),tc=tmp.getContext("2d");
    tc.drawImage(src,x-r,y-r,d,d,0,0,d,d);
    tc.globalCompositeOperation="destination-in";
    const g=tc.createRadialGradient(d/2,d/2,Math.max(0,r*(hard/100)*0.9),d/2,d/2,r);
    g.addColorStop(0,"rgba(0,0,0,1)");g.addColorStop(1,"rgba(0,0,0,0)");
    tc.fillStyle=g;tc.fillRect(0,0,d,d);
    ctx.drawImage(tmp,x-r,y-r);
  }
  function snapToNewDoc(){
    const list=layers.filter(l=>!l.isFolder).map(l=>{
      const nl=createLayer(l.name,"transparent",{visible:l.visible,opacity:l.opacity,blend:l.blend,fx:cloneFX(l.fx),textData:l.textData?cloneTextData(l.textData):null});
      if(l.adjustment){nl.adjustment=structuredClone(l.adjustment)}
      else if(l.region)layerPixels.attach(nl,l.region);
      else nl.ctx.drawImage(l.canvas,0,0);
      if(l.mask){nl.mask=cloneCanvas(l.mask);nl.maskCtx=nl.mask.getContext("2d")}
      return nl;
    });
    if(!list.length){toast("没有可复制的图层");return}
    openNewDocTab({name:docName.replace(/\.[^.]+$/,"")+"-副本.png",w:W,h:H,initLayers:list});
    setTool("move");toast("已从当前状态新建文档");
  }
  /* ---------- 参数化滤镜：模糊 / 锐化 / 杂色 / 扭曲 + 实时预览 ---------- */
  const FILTER_CATEGORIES=[
    ["blur","模糊",["gaussian","motion","radial","spin","box"]],
    ["sharpen","锐化",["usm","smartSharpen","sharpen"]],
    ["noise","杂色",["noise","dust","median","reduceNoise"]],
    ["distort","扭曲",["ripple","pinch","spherize","twirl","wave"]],
    ["pixelate","像素化",["mosaicP","halftone","pointillize"]],
    ["stylize","风格化",["findEdges","emboss","solarize","wind"]],
    ["render","渲染",["clouds","diffClouds","lensFlare"]],
    ["other","其他",["highPass","maximum","minimum","offset"]]
  ];
  const FILTER_CENTER_FIELDS=[
    ["quality","品质",0,2,1,"",1,["草图","好","最好"]],
    ["x","中心 X",0,100,0.1,"%",50],["y","中心 Y",0,100,0.1,"%",50]
  ];
  const FILTER_EXTREMA_FIELDS=[["radius","半径",1,500,1," px",2],["preserve","保留",0,1,1,"",0,["方正度","圆度"]]];
  const FILTER_DEFS={
    camera:{name:"Camera Raw 滤镜",fields:psPhotoActionFields()},
    gaussian:{name:"高斯模糊",detail:true,fields:[["radius","半径",0,250,0.1," px",8]]},
    motion:{name:"动感模糊",detail:true,fields:[["angle","角度",-180,180,1,"°",0],["distance","距离",1,2000,1," px",30]]},
    radial:{name:"径向模糊",detail:true,fields:[["amount","数量",1,100,1,"",24],["method","模糊方法",0,1,1,"",1,["旋转","缩放"]],...FILTER_CENTER_FIELDS]},
    spin:{name:"径向模糊（旋转）",detail:true,fields:[["angle","角度",1,180,1,"°",30],...FILTER_CENTER_FIELDS]},
    box:{name:"方框模糊",detail:true,fields:[["radius","半径",1,250,1," px",6]]},
    usm:{name:"USM 锐化",detail:true,fields:[["amount","数量",1,500,1,"%",100],["radius","半径",0.1,1000,0.1," px",4],["threshold","阈值",0,255,1,"",0]]},
    smartSharpen:{name:"智能锐化",detail:true,fields:[
      ["amount","数量",1,500,1,"%",120],["radius","半径",0.1,64,0.1," px",4],["reduceNoise","减少杂色",0,100,1,"%",10],
      ["remove","移去",0,2,1,"",1,["高斯模糊","镜头模糊","动感模糊"]],["angle","角度",-180,180,1,"°",0],
      ["shadowFade","阴影渐隐量",0,100,1,"%",0],["shadowWidth","阴影色调宽度",0,100,1,"%",50],["shadowRadius","阴影半径",1,100,1," px",1],
      ["highlightFade","高光渐隐量",0,100,1,"%",0],["highlightWidth","高光色调宽度",0,100,1,"%",50],["highlightRadius","高光半径",1,100,1," px",1]
    ]},
    sharpen:{name:"锐化",detail:true,fields:[["amount","数量",1,300,1,"%",80],["radius","半径",0.1,10,0.1," px",2]]},
    noise:{name:"添加杂色",detail:true,fields:[
      ["amount","数量",0.1,400,0.01,"%",20],["distribution","分布",0,1,1,"",0,["平均分布","高斯分布"]],["monochromatic","单色",0,1,1,"",0,["关","开"]]
    ]},
    dust:{name:"蒙尘与划痕",detail:true,fields:[["radius","半径",1,100,1," px",2],["threshold","阈值",0,255,1,"",18]]},
    median:{name:"中间值",detail:true,fields:[["radius","半径",1,100,1," px",2]]},
    reduceNoise:{name:"减少杂色",detail:true,fields:[
      ["advanced","模式",0,1,1,"",0,["基本","高级"]],["strength","强度",0,10,1,"",6],["preserve","保留细节",0,100,1,"%",60],
      ["color","减少彩色杂色",0,100,1,"%",45],["sharpen","锐化细节",0,100,1,"%",20],
      ...["r","g","b"].flatMap(c=>[[c+"Strength","强度",0,10,1,"",0],[c+"Preserve","保留细节",0,100,1,"%",60]])
    ]},
    ripple:{name:"波纹",detail:true,fields:[["amount","数量",-999,999,1,"%",100],["size","大小",0,2,1,"",1,["小","中","大"]]]},
    pinch:{name:"挤压",detail:true,fields:[["amount","数量",-100,100,1,"%",40]]},
    spherize:{name:"球面化",detail:true,fields:[["amount","数量",-100,100,1,"%",50],["mode","模式",0,2,1,"",0,["正常","仅水平","仅垂直"]]]},
    twirl:{name:"旋转扭曲",detail:true,fields:[["angle","角度",-999,999,1,"°",90]]},
    wave:{name:"波浪",detail:true,fields:[
      ["generators","生成器数",1,999,1,"",5],["waveform","波形",0,2,1,"",0,["正弦","三角形","方形"]],
      ["minLength","最小波长",1,999,1," px",10],["maxLength","最大波长",1,999,1," px",120],
      ["minAmp","最小波幅",1,999,1," px",5],["maxAmp","最大波幅",1,999,1," px",35],
      ["horizontal","水平比例",0,100,1,"%",100],["vertical","垂直比例",0,100,1,"%",100],
      ["edge","未定义区域",0,1,1,"",0,["重复边缘像素","绕回"]]
    ]},
    mosaicP:{name:"马赛克",detail:true,fields:[["size","单元格大小",2,200,1," px",12]]},
    halftone:{name:"彩色半调",detail:true,fields:[
      ["size","最大半径",4,127,1," px",6],
      ["angle1","通道 1（青）",-360,360,1,"°",108],["angle2","通道 2（品红）",-360,360,1,"°",162],
      ["angle3","通道 3（黄）",-360,360,1,"°",90],["angle4","通道 4（黑）",-360,360,1,"°",45]
    ]},
    pointillize:{name:"点状化",detail:true,fields:[["size","单元格大小",2,300,1," px",6]]},
    findEdges:{name:"查找边缘",fields:[]},
    emboss:{name:"浮雕效果",detail:true,fields:[["angle","角度",0,360,1,"°",135],["height","高度",1,100,1," px",3],["amount","数量",1,500,1,"%",100]]},
    solarize:{name:"曝光过度",fields:[]},
    wind:{name:"风",detail:true,fields:[["amount","强度",1,100,1," px",18],["angle","方向",0,360,1,"°",0],["method","方法",0,2,1,"",0,["风","大风","飓风"]]]},
    clouds:{name:"云彩",detail:true,fields:[["scale","缩放",10,240,1," px",80]]},
    diffClouds:{name:"分层云彩",detail:true,fields:[["scale","缩放",10,240,1," px",80]]},
    lensFlare:{name:"镜头光晕",detail:true,fields:[
      ["x","光晕中心 X",0,100,0.1,"%",50],["y","光晕中心 Y",0,100,0.1,"%",50],["size","大小",10,300,1," px",140],["brightness","亮度",10,300,1,"%",120],
      ["lens","镜头类型",0,3,1,"",0,["50–300 毫米变焦","35 毫米定焦","105 毫米定焦","电影镜头定焦"]]
    ]},
    highPass:{name:"高反差保留",detail:true,fields:[["radius","半径",0.1,1000,0.1," px",4]]},
    maximum:{name:"最大值",detail:true,fields:FILTER_EXTREMA_FIELDS},
    minimum:{name:"最小值",detail:true,fields:FILTER_EXTREMA_FIELDS},
    offset:{name:"位移",detail:true,fields:[
      ["dx","水平",-32768,32768,1," px",60],["dy","垂直",-32768,32768,1," px",60],
      ["edge","未定义区域",0,3,1,"",1,["重复边缘像素","绕回","设为透明","设为背景色"]]
    ]}
  };
  let filterState=null;
  const FILTER_HEAVY=new Set(["clouds","diffClouds","wind","motion","radial","spin","ripple","twirl","wave","pinch","spherize","maximum","minimum","lensFlare"]);
  // 波浪保留原尺寸和固定种子，避免预览与确认时的短波、方波和边缘位置发生变化。
  const FILTER_PREVIEW_PX={noise:1500000,smartSharpen:420000,halftone:400000,median:95000,dust:95000,clouds:130000,diffClouds:130000,wind:130000,motion:520000,ripple:520000,pinch:520000,reduceNoise:1048576,wave:Infinity,radial:180000,spin:180000,lensFlare:180000};
  function filterPreviewMaxPx(kind){return FILTER_PREVIEW_PX[kind]||(FILTER_HEAVY.has(kind)?180000:520000)}
  function canvasBlurData(src,w,h,sigma){
    // 大半径对缩小后的副本卷积，避免额外创建数千像素宽的四周填充。
    const scale=Math.min(1,32/sigma),sw=Math.max(1,Math.round(w*scale)),sh=Math.max(1,Math.round(h*scale));
    const c=makeCanvas(w,h),ctx=c.getContext("2d",{willReadFrequently:true});
    ctx.putImageData(new ImageData(src instanceof Uint8ClampedArray?src:new Uint8ClampedArray(src),w,h),0,0);
    const reduced=scale<1?makeCanvas(sw,sh):c,small=reduced.getContext("2d");
    if(scale<1){small.imageSmoothingQuality="high";small.drawImage(c,0,0,sw,sh)}
    const pad=Math.max(2,Math.ceil(sigma*scale*2));
    const ext=makeCanvas(sw+pad*2,sh+pad*2),ec=ext.getContext("2d",{willReadFrequently:true});
    drawPaddedImage(ec,reduced,sw,sh,pad);
    small.clearRect(0,0,sw,sh);drawBlurCanvas(small,ext,-pad,-pad,Math.max(0.01,sigma*scale));
    if(scale<1){
      ctx.clearRect(0,0,w,h);ctx.imageSmoothingQuality="high";ctx.drawImage(reduced,0,0,w,h);
    }
    return ctx.getImageData(0,0,w,h).data;
  }
  function drawPaddedImage(ctx,src,w,h,pad){
    const ox=pad,oy=pad;
    ctx.drawImage(src,0,0,w,h,ox,oy,w,h);
    if(pad<=0)return;
    ctx.drawImage(src,0,0,1,1,0,0,pad,pad);
    ctx.drawImage(src,w-1,0,1,1,ox+w,0,pad,pad);
    ctx.drawImage(src,0,h-1,1,1,0,oy+h,pad,pad);
    ctx.drawImage(src,w-1,h-1,1,1,ox+w,oy+h,pad,pad);
    ctx.drawImage(src,0,0,1,h,0,oy,pad,h);
    ctx.drawImage(src,w-1,0,1,h,ox+w,oy,pad,h);
    ctx.drawImage(src,0,0,w,1,ox,0,w,pad);
    ctx.drawImage(src,0,h-1,w,1,ox,oy+h,w,pad);
  }
  function filterPreviewSize(kind){
    const maxPx=filterPreviewMaxPx(kind),total=Math.max(1,W*H);
    const scale=total<=maxPx?1:Math.sqrt(maxPx/total);
    return {scale,pw:Math.max(1,Math.round(W*scale)),ph:Math.max(1,Math.round(H*scale))};
  }
  function scaledFilterParams(kind,params,scale){
    const out={...params};
    if(scale>=0.999)return out;
    if(kind==="ripple")out._scale=scale;
    if(kind==="radial"&&params.method==null)out.amount*=scale;
    if(kind==="noise"&&params.distribution!=null)out.amount*=scale;
    for(const f of (FILTER_DEFS[kind]?.fields||[])){
      const val=Number(out[f[0]]);
      if(!Number.isFinite(val))continue;
      const unit=f[5]||"";
      if(unit.includes("px")&&f[0]!=="threshold")out[f[0]]=Math.max(f[2]>0?0.1:f[2],val*scale);
    }
    return out;
  }
  function makeFilterPreviewSource(srcCanvas,kind){
    const {scale,pw,ph}=filterPreviewSize(kind),c=makeCanvas(pw,ph),ctx=c.getContext("2d",{willReadFrequently:true});
    ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality="high";
    ctx.drawImage(srcCanvas,0,0,W,H,0,0,pw,ph);
    return {canvas:c,pw,ph,scale,data:ctx.getImageData(0,0,pw,ph).data};
  }
  function boxBlurData(src,w,h,r,out){
    r=Math.max(0,Math.round(r));if(r<=0)return out;
    // 一次只暂存一个通道，避免大画布额外分配 RGBA 四通道浮点缓冲。
    const tmp=new Float32Array(w*h),win=2*r+1;
    for(let c=0;c<4;c++){
      for(let y=0;y<h;y++){
        const row=y*w;
        let sum=0;for(let k=-r;k<=r;k++)sum+=src[(row+clamp(k,0,w-1))*4+c];
        for(let x=0;x<w;x++){
          tmp[row+x]=sum/win;
          sum+=src[(row+Math.min(w-1,x+r+1))*4+c]-src[(row+Math.max(0,x-r))*4+c];
        }
      }
      for(let x=0;x<w;x++){
        let sum=0;for(let k=-r;k<=r;k++)sum+=tmp[clamp(k,0,h-1)*w+x];
        for(let y=0;y<h;y++){
          out[(y*w+x)*4+c]=sum/win;
          sum+=tmp[Math.min(h-1,y+r+1)*w+x]-tmp[Math.max(0,y-r)*w+x];
        }
      }
    }
    return out;
  }
  // 扭曲在预乘颜色空间做双线性采样，绕回模式下四个邻点也需首尾相接。
  function filterSample(src,out,q,w,h,x,y,wrap=false){
    x=wrap?x-Math.floor(x/w)*w:clamp(x,0,w-1);
    y=wrap?y-Math.floor(y/h)*h:clamp(y,0,h-1);
    const i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j;
    const nx=i+1<w?i+1:wrap?0:i,ny=j+1<h?j+1:wrap?0:j;
    const a=(j*w+i)*4,b=(j*w+nx)*4,c=(ny*w+i)*4,d=(ny*w+nx)*4;
    const wa=(1-u)*(1-v)*src[a+3],wb=u*(1-v)*src[b+3],wc=(1-u)*v*src[c+3],wd=u*v*src[d+3],alpha=wa+wb+wc+wd;
    out[q+3]=alpha;
    for(let k=0;k<3;k++)out[q+k]=alpha?(src[a+k]*wa+src[b+k]*wb+src[c+k]*wc+src[d+k]*wd)/alpha:0;
  }
  function filterWaves(kind,p,w,h,src,out){
    const dx=new Float32Array(h),dy=new Float32Array(w);
    if(kind==="ripple"){
      if(!p.amount)return out;
      const period=[10,26,64][p.size??1]*(p._scale??1),freq=2*Math.PI/period,amp=period*p.amount/600;
      for(let y=0;y<h;y++)dx[y]=amp*(Math.sin(y*freq)+0.35*Math.sin(y*freq*1.73));
      for(let x=0;x<w;x++)dy[x]=amp*(Math.cos(x*freq)+0.35*Math.sin(x*freq*1.37));
    }else{
      if(p.horizontal===0&&p.vertical===0)return out;
      // 每次从同一个种子开始。预计算每行、每列的位移，避免逐像素循环生成器。
      let seed=Math.floor((p._seed||1)*1000000)>>>0;
      const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
      const count=clamp(p.generators,1,999),norm=Math.sqrt(count);
      const shape=t=>p.waveform===1?1-4*Math.abs(t-Math.floor(t)-0.5):p.waveform===2?(t-Math.floor(t)<0.5?1:-1):Math.sin(2*Math.PI*t);
      for(let g=0;g<count;g++){
        const freq=1/(p.minLength+(p.maxLength-p.minLength)*rand());
        const amp=(p.minAmp+(p.maxAmp-p.minAmp)*rand())/norm,a=rand(),b=rand();
        const ax=amp*p.horizontal/100,ay=amp*p.vertical/100;
        for(let y=0;y<h;y++)dx[y]+=ax*shape(y*freq+a);
        for(let x=0;x<w;x++)dy[x]+=ay*shape(x*freq+b);
      }
    }
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)filterSample(src,out,(y*w+x)*4,w,h,x+dx[y],y+dy[x],p.edge===1);
    return out;
  }
  // 固定种子并共用一个正态分布查找表。拖动数量不会改变纹理，也不必对每个通道求对数。
  let filterNormalTable=null;
  function filterAddNoise(p,src,out){
    let state=Math.imul(Math.round((p._seed||1)*1e6),1597334677)||1;
    const rand=()=>{state^=state<<13;state^=state>>>17;state^=state<<5;return state>>>0};
    if(p.distribution&&!filterNormalTable){
      const table=filterNormalTable=new Float32Array(16384),half=table.length/2;
      let x=0,area=0;
      for(let j=0;j<half;j++){
        while(area<(j+0.5)/table.length&&x<5){
          area+=Math.exp(-0.5*(x+0.00005)**2)*0.0001/Math.sqrt(2*Math.PI);x+=0.0001;
        }
        table[half+j]=x;table[half-1-j]=-x;
      }
    }
    const amp=p.amount*2.55,normal=p.distribution?filterNormalTable:null,mono=!!p.monochromatic;
    for(let i=0;i<src.length;i+=4){
      if(mono){
        const shift=(normal?normal[rand()>>>18]:rand()/2147483648-1)*amp;
        out[i]=src[i]+shift;out[i+1]=src[i+1]+shift;out[i+2]=src[i+2]+shift;
      }else for(let c=i;c<i+3;c++)out[c]=src[c]+(normal?normal[rand()>>>18]:rand()/2147483648-1)*amp;
    }
    return out;
  }
  function filterRadial(kind,p,w,h,src,out){
    const zooming=kind==="radial"&&p.method===1,quality=p.quality??1;
    const cx=(w-1)*(p.x??50)/100,cy=(h-1)*(p.y??50)/100;
    const amount=zooming?-p.amount/100:(kind==="spin"?p.angle:p.amount*0.6)*Math.PI/180;
    // 每轮将当前结果与偏移一段的自身求均值，旋转角相加、缩放比例相乘。
    // 只需 log2(N) 轮即可覆盖 N 个等距角度或等比缩放位置，避免大半径下出现放射状断层。
    const span=Math.abs(amount)*Math.hypot(Math.max(cx,w-cx),Math.max(cy,h-cy));
    const levels=clamp(Math.ceil(Math.log2(Math.max(1,span)))+quality-1,2+quality,[4,8,11][quality]);
    const tmp=new Uint8ClampedArray(src.length);
    let from=src;
    for(let j=levels-1;j>=0;j--){
      const part=amount*(1<<j)/((1<<levels)-1),cs=zooming?Math.exp(part):Math.cos(part),sn=zooming?0:Math.sin(part);
      const to=j%2?tmp:out,linear=quality===2||(quality===1&&j<2);
      for(let y=0;y<h;y++){
        let sx=cx*(1-cs)-(y-cy)*sn,sy=cy+(y-cy)*cs-cx*sn;
        for(let x=0,q=4*y*w;x<w;x++,q+=4,sx+=cs,sy+=sn){
          let index=q;
          if(linear)filterSample(from,to,q,w,h,sx,sy);
          else index=4*(clamp(Math.round(sy),0,h-1)*w+clamp(Math.round(sx),0,w-1));
          const sample=linear?to:from,a=from[q+3],b=sample[index+3],t=a+b;
          for(let k=0;k<3;k++)to[q+k]=t?(from[q+k]*a+sample[index+k]*b)/t:0;
          to[q+3]=t/2;
        }
      }
      from=to;
    }
    return out;
  }
  // 单通道滑动窗口计算局部明度，只在用户启用阴影/高光渐隐时分配。
  function filterLocalLight(src,w,h,radius){
    const r=Math.max(1,Math.round(radius)),sums=new Float64Array(w),light=new Uint8Array(w*h);
    function addRow(y,sign){
      if(y<0||y>=h)return;
      for(let x=0,q=y*w*4;x<w;x++,q+=4)sums[x]+=sign*(src[q]*0.2126+src[q+1]*0.7152+src[q+2]*0.0722);
    }
    for(let y=0;y<=Math.min(r,h-1);y++)addRow(y,1);
    for(let y=0;y<h;y++){
      const rows=Math.min(h-1,y+r)-Math.max(0,y-r)+1;
      let total=0;
      for(let x=0;x<=Math.min(r,w-1);x++)total+=sums[x];
      for(let x=0;x<w;x++){
        light[y*w+x]=Math.round(total/rows/(Math.min(w-1,x+r)-Math.max(0,x-r)+1));
        if(x>=r)total-=sums[x-r];
        if(x+r+1<w)total+=sums[x+r+1];
      }
      addRow(y-r,-1);addRow(y+r+1,1);
    }
    return light;
  }
  function filterSmartSharpen(p,w,h,src,out){
    const radius=p.radius,amount=p.amount/100,threshold=(p.reduceNoise*0.38)**2;
    const blur=p.remove===2?filterImageData("motion",{distance:radius*2,angle:p.angle||0},w,h,src)
      :canvasBlurData(src,w,h,Math.max(0.35,radius*0.58));
    const shadow=p.shadowFade?filterLocalLight(src,w,h,p.shadowRadius):null;
    const highlight=p.highlightFade?(shadow&&p.shadowRadius===p.highlightRadius?shadow:filterLocalLight(src,w,h,p.highlightRadius)):null;
    const shadowMax=Math.max(1,p.shadowWidth*2.55),highlightMax=Math.max(1,p.highlightWidth*2.55);
    for(let i=0,q=0;i<w*h;i++,q+=4){
      if(!src[q+3])continue;
      let gain=amount;
      if(shadow)gain*=1-p.shadowFade/100*Math.max(0,1-shadow[i]/shadowMax);
      if(highlight)gain*=1-p.highlightFade/100*Math.max(0,1-(255-highlight[i])/highlightMax);
      const dr=src[q]-blur[q],dg=src[q+1]-blur[q+1],db=src[q+2]-blur[q+2];
      const contrast=(dr*dr+2*dg*dg+db*db)*0.25;
      if(threshold)gain*=contrast/(contrast+threshold);
      if(p.remove===1){
        // 用局部边缘的斜率限定镜头锐化增益，抑制强边缘两侧的明暗光晕。
        const l=i%w?q-4:q,r=i%w<w-1?q+4:q,t=i>=w?q-4*w:q,b=i+w<w*h?q+4*w:q;
        for(let c=0;c<3;c++){
          const diff=src[q+c]-blur[q+c];
          const slope=Math.abs(src[l+c]-src[r+c])+Math.abs(src[t+c]-src[b+c]);
          const detail=(src[q+c]-(src[l+c]+src[r+c]+src[t+c]+src[b+c])/4);
          const limit=4+slope*0.32;
          out[q+c]=src[q+c]+gain*(diff*0.68+detail*0.65)/(1+Math.abs(diff)/limit);
        }
      }else{
        out[q]=src[q]+dr*gain;out[q+1]=src[q+1]+dg*gain;out[q+2]=src[q+2]+db*gain;
      }
    }
    return out;
  }
  function filterSmallMedian(kind,p,w,h,src,out){
    // 分段直方图沿每行来回平移，换行只增删最外行。边界处根据实际样本数取中值。
    const r=clamp(Math.round(p.radius),1,100),threshold=kind==="dust"?p.threshold:0;
    const hist=new Int32Array(3*272);
    function put(q,n){
      for(let c=0;c<3;c++){
        const base=c*272,v=src[q+c];hist[base+v]+=n;hist[base+256+(v>>4)]+=n;
      }
    }
    const initialW=Math.min(r+1,w),initialH=Math.min(r+1,h);
    for(let y=0;y<initialH;y++)for(let x=0;x<initialW;x++)put((y*w+x)*4,1);
    for(let y=0;y<h;y++){
      const top=Math.max(0,y-r),bottom=Math.min(h-1,y+r),dir=y%2?-1:1;
      let x=dir===1?0:w-1;
      for(let i=0;i<w;i++,x+=dir){
        const q=(y*w+x)*4,mid=((Math.min(w-1,x+r)-Math.max(0,x-r)+1)*(bottom-top+1))>>1;
        for(let c=0;c<3;c++){
          const base=c*272;let count=mid,b=0;
          while(count>=hist[base+256+b])count-=hist[base+256+b++];
          let v=b*16;while(count>=hist[base+v])count-=hist[base+v++];
          if(Math.abs(src[q+c]-v)>=threshold)out[q+c]=v;
        }
        if(i+1===w)break;
        const left=x-dir*r,right=x+dir*(r+1);
        if(left>=0&&left<w)for(let j=top;j<=bottom;j++)put((j*w+left)*4,-1);
        if(right>=0&&right<w)for(let j=top;j<=bottom;j++)put((j*w+right)*4,1);
      }
      for(let j=Math.max(0,x-r);j<=Math.min(w-1,x+r);j++){
        if(y>=r)put(((y-r)*w+j)*4,-1);
        if(y+r+1<h)put(((y+r+1)*w+j)*4,1);
      }
    }
    return out;
  }
  function filterMedian(kind,p,w,h,src,out){
    if(p.radius<=10)return filterSmallMedian(kind,p,w,h,src,out);
    // 列直方图沿 Y 滑动。先查找中值所在的 16 级分组，只更新该组的细分桶。
    // 201×201 窗口最多 40401 个样本，两个相邻计数可安全打包到同一个 32 位字。
    const r=clamp(Math.round(p.radius),1,100),threshold=kind==="dust"?p.threshold:0;
    const columns=new Uint32Array(w*136),hist=new Uint32Array(136),lastX=new Int32Array(16);
    function shiftRow(y,c,delta){
      if(y<0||y>=h)return;
      for(let i=0,q=y*w*4+c;i<columns.length;i+=136,q+=4){
        const value=src[q];
        columns[i+(value>>5)]+=value&16?65536*delta:delta;
        columns[i+8+(value>>1)]+=value&1?65536*delta:delta;
      }
    }
    function shiftBins(start,from,to,delta){
      for(let k=from*136;k<to*136;k+=136){
        for(let i=start;i<start+8;i++)hist[i]+=delta*columns[k+i];
      }
    }
    for(let c=0;c<3;c++){
      columns.fill(0);
      for(let y=0;y<Math.min(h,r);y++)shiftRow(y,c,1);
      for(let y=0;y<h;y++){
        shiftRow(y-r-1,c,-1);shiftRow(y+r,c,1);
        const rows=Math.min(h-1,y+r)-Math.max(0,y-r)+1;
        hist.fill(0);lastX.fill(-1);shiftBins(0,0,Math.min(w,r+1),1);
        for(let x=0,q=y*w*4+c;x<w;x++,q+=4){
          const left=Math.max(0,x-r),right=Math.min(w,x+r+1);
          let count=((right-left)*rows)>>1,b=0;
          for(;b<16;b++){
            const n=(hist[b>>1]>>>(b&1?16:0))&65535;
            if(count<n)break;
            count-=n;
          }
          const start=8+b*8,prev=lastX[b];
          if(prev<0||prev+r<left){
            hist.fill(0,start,start+8);shiftBins(start,left,right,1);
          }else{
            shiftBins(start,Math.max(0,prev-r),left,-1);
            shiftBins(start,Math.min(w,prev+r+1),right,1);
          }
          lastX[b]=x;
          let value=b*16;
          for(;value<b*16+15;value++){
            const n=(hist[8+(value>>1)]>>>(value&1?16:0))&65535;
            if(count<n)break;
            count-=n;
          }
          if(Math.abs(src[q]-value)>=threshold)out[q]=value;
          if(x>=r)shiftBins(0,x-r,x-r+1,-1);
          if(right<w)shiftBins(0,right,right+1,1);
        }
      }
    }
    return out;
  }
  function filterExtrema(kind,p,w,h,src,out){
    const radius=clamp(Math.round(p.radius||2),1,500),max=kind==="maximum";
    if(p.preserve&&radius<=4){
      const offsets=[];
      for(let j=-radius;j<=radius;j++)for(let i=-radius;i<=radius;i++)if(i*i+j*j<=radius*radius)offsets.push(i,j);
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const q=(y*w+x)*4;
        for(let k=0;k<offsets.length;k+=2){
          const a=(clamp(y+offsets[k+1],0,h-1)*w+clamp(x+offsets[k],0,w-1))*4;
          for(let c=0;c<3;c++)out[q+c]=max?Math.max(out[q+c],src[a+c]):Math.min(out[q+c],src[a+c]);
        }
      }
      return out;
    }
    // 单调队列滑动极值，大半径圆形由两组相差 45° 的方形近似，时间与半径无关。
    const tmp=new Uint8ClampedArray(src.length),queue=new Int32Array(Math.max(w,h));
    function line(from,to,start,stride,length,r){
      for(let c=0;c<3;c++){
        let head=0,tail=0,right=0;
        const first=start*4+c,step=stride*4;
        for(let i=0;i<length;i++){
          while(head<tail&&queue[head]<i-r)head++;
          while(right<length&&right<=i+r){
            const val=from[first+right*step];
            while(tail>head){
              const prev=from[first+queue[tail-1]*step];
              if(max?prev>val:prev<val)break;
              tail--;
            }
            queue[tail++]=right++;
          }
          to[first+i*step]=from[first+queue[head]*step];
        }
      }
    }
    const corner=p.preserve?Math.round(radius*(1-Math.SQRT1_2)):0,side=radius-2*corner;
    for(let y=0;y<h;y++)line(src,tmp,y*w,1,w,side);
    for(let x=0;x<w;x++)line(tmp,out,x,w,h,side);
    if(corner){
      for(let x=0;x<w;x++)line(out,tmp,x,w+1,Math.min(w-x,h),corner);
      for(let y=1;y<h;y++)line(out,tmp,y*w,w+1,Math.min(w,h-y),corner);
      for(let x=0;x<w;x++)line(tmp,out,x,w-1,Math.min(x+1,h),corner);
      for(let y=1;y<h;y++)line(tmp,out,y*w+w-1,w-1,Math.min(w,h-y),corner);
    }
    return out;
  }
  function filterHalftone(p,w,h,src,out){
    // RGB 转印刷四色，各色按独立网角累计单元格油墨量。网格按长边排布，窄长图也只占线性空间。
    const pitch=Math.max(1,p.size*Math.SQRT2),swap=w<h,W=swap?h:w,H=swap?w:h;
    for(let channel=0;channel<4;channel++){
      const angle=(((p["angle"+(channel+1)]%90)+135)%90-45)*(swap?-1:1)*Math.PI/180;
      const cs=Math.cos(angle)/pitch,sn=Math.sin(angle)/pitch;
      const cols=Math.ceil(W*cs+H*Math.abs(sn))+2,rows=Math.ceil(H/Math.cos(angle)/pitch)+3;
      const ink=new Float32Array(cols*rows),weight=new Float32Array(cols*rows);
      const startU=Math.max(-H*sn,0)+0.5,startV=Math.max(W*sn,0)+0.5;
      for(let pass=0;pass<2;pass++){
        for(let y=0;y<H;y++){
          let u=startU+y*sn,v=startV+y*cs;
          for(let x=0;x<W;x++,u+=cs,v-=sn){
            const q=(swap?x*w+y:y*w+x)*4;
            if(!src[q+3])continue;
            const col=Math.floor(u),row=Math.floor(v),id=col*rows+(row%rows);
            if(!pass){
              const m=Math.max(src[q],src[q+1],src[q+2]);
              const k=channel===3?1-m/255:m?1-src[q+channel]/m:0;
              ink[id]+=k*src[q+3];weight[id]+=src[q+3];
            }else{
              const du=u-col-0.5,dv=v-row-0.5;
              const t=clamp(0.5+(Math.sqrt(du*du+dv*dv)-ink[id])*pitch,0,1);
              if(channel===3){out[q]*=t;out[q+1]*=t;out[q+2]*=t}
              else out[q+channel]=255*t;
            }
          }
        }
        if(!pass)for(let i=0;i<ink.length;i++){
          const v=weight[i]?ink[i]/weight[i]:0;
          // 大网点重叠后圆弧受单元格裁切，逐渐补足四角，纯白和纯黑保持实色。
          ink[i]=v<=0?-1:v>=0.999999?1.5:Math.sqrt(v/Math.PI)+0.1433*Math.pow(Math.max(0,(v-0.785)/0.215),3);
        }
      }
    }
    return out;
  }
  function filterImageData(kind,p,w,h,src){
    if(kind==="camera")return psPhotoProcess(src,w,h,p);
    if(kind==="gaussian"){
      // 原生高斯模糊（Skia/GPU 加速）；sigma 约等于原三次盒式模糊的等效半径
      if(!(p.radius>0))return new Uint8ClampedArray(src);
      return canvasBlurData(src,w,h,Math.max(0.25,p.radius*0.55));
    }
    const n=w*h,out=new Uint8ClampedArray(src);
    if(kind==="motion"){
      // 沿角度主轴逐条扫描平行线，用预乘色前缀和求连续线段的均值，长距离也不稀疏采样。
      const a=p.angle*Math.PI/180,dx=Math.cos(a),dy=-Math.sin(a),vertical=Math.abs(dy)>Math.abs(dx);
      const length=vertical?h:w,side=vertical?w:h,stride=vertical?w:1,cross=vertical?1:w,flip=dx*dy<0;
      const major=Math.max(Math.abs(dx),Math.abs(dy)),slope=Math.min(Math.abs(dx),Math.abs(dy))/major;
      const radius=p.distance*major/2,r=Math.floor(radius),fraction=radius-r;
      const drift=new Int32Array(length),indices=new Int32Array(length),sums=new Float64Array((length+1)*4);
      for(let x=0;x<length;x++)drift[x]=Math.round(x*slope);
      let start=0,end=0;
      for(let b=side-1;b>=-drift[length-1];b--){
        while(start<length&&b+drift[start]<0)start++;
        while(end<length&&b+drift[end]<side)end++;
        sums.fill(0,start*4,start*4+4);
        for(let i=start;i<end;i++){
          const y=b+drift[i],q=(i*stride+(flip?side-1-y:y)*cross)*4,j=i*4,alpha=src[q+3];
          indices[i]=q;sums[j+7]=sums[j+3]+alpha;
          for(let c=0;c<3;c++)sums[j+4+c]=sums[j+c]+src[q+c]*alpha;
        }
        for(let i=start;i<end;i++){
          const lo=Math.max(start,i-r),hi=Math.min(end,i+r+1),q=indices[i];
          const left=lo>start?fraction:0,right=hi<end?fraction:0;
          const l=indices[Math.max(start,lo-1)],u=indices[Math.min(end-1,hi)],la=left*src[l+3],ua=right*src[u+3];
          const alpha=sums[hi*4+3]-sums[lo*4+3]+la+ua;
          out[q+3]=alpha/(hi-lo+left+right);
          for(let c=0;c<3;c++)out[q+c]=alpha?(sums[hi*4+c]-sums[lo*4+c]+la*src[l+c]+ua*src[u+c])/alpha:0;
        }
      }
      return out;
    }
    if(kind==="radial"){
      if(p.method!=null)return filterRadial(kind,p,w,h,src,out);
      const cx=w/2,cy=h/2,maxR=Math.hypot(w,h)/2,amt=Math.min(0.9,p.amount/maxR),steps=12;
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        let R=0,G=0,B=0,A=0;
        for(let s=0;s<steps;s++){
          const f=1-amt*(s/(steps-1)),sx=clamp(Math.round(cx+(x-cx)*f),0,w-1),sy=clamp(Math.round(cy+(y-cy)*f),0,h-1),q=(sy*w+sx)*4;
          R+=src[q];G+=src[q+1];B+=src[q+2];A+=src[q+3];
        }
        const q=(y*w+x)*4;out[q]=R/steps;out[q+1]=G/steps;out[q+2]=B/steps;out[q+3]=A/steps;
      }
      return out;
    }
    if(kind==="usm"){
      const blur=canvasBlurData(src,w,h,Math.max(0.35,p.radius*0.58)),amt=p.amount/100,thr=p.threshold;
      for(let i=0;i<src.length;i+=4){
        for(let c=0;c<3;c++){
          const diff=src[i+c]-blur[i+c];
          if(Math.abs(diff)>=thr)out[i+c]=clamp(src[i+c]+diff*amt,0,255);
        }
      }
      return out;
    }
    if(kind==="noise"){
      if(p.distribution!=null||p.monochromatic!=null)return filterAddNoise(p,src,out);
      // 旧项目的单色杂色沿用原有的随机序列。
      const amp=p.amount*2.55,seed=p._seed||1;
      for(let i=0;i<n;i++){
        const rnd=k=>{const v=Math.sin((i*4+k)*12.9898+seed)*43758.5453;return v-Math.floor(v)-0.5};
        const q=i*4,off=rnd(0)*2*amp;
        out[q]=clamp(src[q]+off,0,255);out[q+1]=clamp(src[q+1]+off,0,255);out[q+2]=clamp(src[q+2]+off,0,255);
      }
      return out;
    }
    if(kind==="ripple"){
      if(p.size!=null)return filterWaves(kind,p,w,h,src,out);
      // 未重调的旧工程仍按原有像素参数回放。
      const a=p.angle*Math.PI/180,ca=Math.cos(a),sa=Math.sin(a),scale=Math.max(2,p.scale),amp=p.amount;
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const u=x*ca+y*sa,off=Math.sin(u/scale*Math.PI*2)*amp;
        const sx=clamp(Math.round(x-off*sa),0,w-1),sy=clamp(Math.round(y+off*ca),0,h-1),q=(y*w+x)*4,s=(sy*w+sx)*4;
        out[q]=src[s];out[q+1]=src[s+1];out[q+2]=src[s+2];out[q+3]=src[s+3];
      }
      return out;
    }
    if(kind==="box")return boxBlurData(src,w,h,p.radius,out);
    if(kind==="spin"){
      if(p.quality!=null)return filterRadial(kind,p,w,h,src,out);
      const cx=w/2,cy=h/2,ang=(p.angle||30)*Math.PI/180,steps=10,maxR=Math.hypot(w,h)/2;
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const rx=x-cx,ry=y-cy,rr=Math.hypot(rx,ry)/maxR;let R=0,G=0,B=0,A=0;
        for(let s=0;s<steps;s++){
          const a=s/(steps-1)*ang*(1-rr*0.35),cs=Math.cos(a),sn=Math.sin(a);
          const sx=clamp(Math.round(cx+rx*cs-ry*sn),0,w-1),sy=clamp(Math.round(cy+rx*sn+ry*cs),0,h-1),q=(sy*w+sx)*4;
          R+=src[q];G+=src[q+1];B+=src[q+2];A+=src[q+3];
        }
        const q=(y*w+x)*4;out[q]=R/steps;out[q+1]=G/steps;out[q+2]=B/steps;out[q+3]=A/steps;
      }
      return out;
    }
    if(kind==="smartSharpen"&&p.remove!=null)return filterSmartSharpen(p,w,h,src,out);
    if(kind==="smartSharpen"||kind==="sharpen"){
      const blur=canvasBlurData(src,w,h,Math.max(0.35,p.radius*0.58)),amt=(p.amount||100)/100;
      for(let i=0;i<src.length;i+=4)for(let c=0;c<3;c++)out[i+c]=clamp(src[i+c]+(src[i+c]-blur[i+c])*amt,0,255);
      return out;
    }
    if(kind==="median"||kind==="dust")return filterMedian(kind,p,w,h,src,out);
    if(kind==="reduceNoise"){
      // 从亮度、色度残差分别去噪，保留细节控制跨边缘的平滑量。高级模式仅追加指定通道的修正。
      const blur=canvasBlurData(src,w,h,1.3),k=p.strength/(p.advanced==null?100:10),color=(p.color??0)/100;
      const threshold=4+96*(1-p.preserve/100)**2;
      const extra=["r","g","b"].map(c=>p.advanced?(p[c+"Strength"]||0)/10:0);
      const limit=["r","g","b"].map(c=>4+96*(1-(p[c+"Preserve"]??60)/100)**2);
      for(let q=0;q<src.length;q+=4){
        if(!src[q+3])continue;
        const dr=blur[q]-src[q],dg=blur[q+1]-src[q+1],db=blur[q+2]-src[q+2];
        const lum=0.2126*dr+0.7152*dg+0.0722*db,light=k*lum/(1+(lum/threshold)**2);
        const chroma=color/(1+(lum/40)**2+((dr-lum)**2+(db-lum)**2)/20000);
        for(let c=0;c<3;c++){
          const diff=blur[q+c]-src[q+c],combined=light+(diff-lum)*chroma;
          out[q+c]=src[q+c]+combined+extra[c]*(diff-combined)/(1+(diff/limit[c])**2);
        }
      }
      if(p.sharpen>0){
        const low=canvasBlurData(out,w,h,0.9);
        for(let q=0;q<src.length;q+=4){
          const detail=(out[q]-low[q])*0.2126+(out[q+1]-low[q+1])*0.7152+(out[q+2]-low[q+2])*0.0722;
          const boost=detail*p.sharpen/100;
          for(let c=0;c<3;c++)out[q+c]+=boost;
        }
      }
      return out;
    }
    if(kind==="pinch"){
      if(!p.amount)return out;
      const cx=(w-1)/2,cy=(h-1)/2,r=Math.min(w,h)/2,k=p.amount/100;
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const dx=x-cx,dy=y-cy,t=Math.hypot(dx,dy)/r;
        if(t>0&&t<1){
          // 逆向采样：正值从更远处取像素，图像向中心收缩；边缘位移和斜率都归零。
          const f=1+k*(1-t)*(1-t)*(k>0?1.75:0.95);
          filterSample(src,out,(y*w+x)*4,w,h,cx+dx*f,cy+dy*f);
        }
      }
      return out;
    }
    if(kind==="spherize"){
      if(p.mode!=null){
        if(!p.amount)return out;
        const cx=(w-1)/2,cy=(h-1)/2,amount=Math.abs(p.amount)/100;
        for(let y=0;y<h;y++)for(let x=0;x<w;x++){
          const dx=p.mode===2?0:x-cx,dy=p.mode===1?0:y-cy;
          const r=Math.sqrt((2*dx/w)**2+(2*dy/h)**2);
          if(r>0&&r<1){
            const curve=p.amount>0?Math.asin(r)*2/Math.PI:Math.sin(r*Math.PI/2);
            const k=amount*(curve/r-1);
            filterSample(src,out,(y*w+x)*4,w,h,x+k*dx,y+k*dy);
          }
        }
        return out;
      }
      const cx=w/2,cy=h/2,maxR=Math.min(w,h)/2,str=(p.amount||0)/100;
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        let dx=(x-cx)/maxR,dy=(y-cy)/maxR,rr=Math.hypot(dx,dy);let sx=x,sy=y;
        if(rr<1&&rr>0.0001){
          const nr=Math.pow(rr,1-Math.pow(Math.abs(rr),1.6)*str*0.85);
          const f=nr/rr;sx=clamp(Math.round(cx+dx*f*maxR),0,w-1);sy=clamp(Math.round(cy+dy*f*maxR),0,h-1);
        }
        const q=(y*w+x)*4,s0=(sy*w+sx)*4;out[q]=src[s0];out[q+1]=src[s0+1];out[q+2]=src[s0+2];out[q+3]=src[s0+3];
      }
      return out;
    }
    if(kind==="twirl"){
      const cx=w/2,cy=h/2,maxR=Math.max(w,h)/2,ang=(p.angle??90)*Math.PI/180;
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const dx=x-cx,dy=y-cy,rr=Math.hypot(dx,dy)/maxR,a=rr<1?ang*(1-rr)*(1-rr):0,cs=Math.cos(a),sn=Math.sin(a);
        const sx=clamp(Math.round(cx+dx*cs-dy*sn),0,w-1),sy=clamp(Math.round(cy+dx*sn+dy*cs),0,h-1),q=(y*w+x)*4,s0=(sy*w+sx)*4;
        out[q]=src[s0];out[q+1]=src[s0+1];out[q+2]=src[s0+2];out[q+3]=src[s0+3];
      }
      return out;
    }
    if(kind==="wave"){
      if(p.generators!=null)return filterWaves(kind,p,w,h,src,out);
      const amp=p.amount||12,len=Math.max(8,p.length||60);
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const ox=Math.sin(y/len*Math.PI*2)*amp*0.5,oy=Math.cos(x/len*Math.PI*2)*amp;
        const sx=clamp(Math.round(x+ox),0,w-1),sy=clamp(Math.round(y+oy),0,h-1),q=(y*w+x)*4,s0=(sy*w+sx)*4;
        out[q]=src[s0];out[q+1]=src[s0+1];out[q+2]=src[s0+2];out[q+3]=src[s0+3];
      }
      return out;
    }
    if(kind==="mosaicP"){
      const bs=Math.max(2,Math.round(p.size||12));
      for(let by=0;by<h;by+=bs)for(let bx=0;bx<w;bx+=bs){
        let R=0,G=0,B=0,A=0,n=0;
        for(let y=by;y<Math.min(h,by+bs);y++)for(let x=bx;x<Math.min(w,bx+bs);x++){const q=(y*w+x)*4;R+=src[q];G+=src[q+1];B+=src[q+2];A+=src[q+3];n++}
        R/=n;G/=n;B/=n;A/=n;for(let y=by;y<Math.min(h,by+bs);y++)for(let x=bx;x<Math.min(w,bx+bs);x++){const q=(y*w+x)*4;out[q]=R;out[q+1]=G;out[q+2]=B;out[q+3]=A}
      }
      return out;
    }
    if(kind==="halftone"){
      if(p.angle1!=null)return filterHalftone(p,w,h,src,out);
      const bs=Math.max(2,Math.round(p.size||6));
      for(let by=0;by<h;by+=bs)for(let bx=0;bx<w;bx+=bs){
        const q0=(by*w+bx)*4,rv=src[q0],gv=src[q0+1],bv=src[q0+2],av=src[q0+3];
        for(let y=by;y<Math.min(h,by+bs);y++)for(let x=bx;x<Math.min(w,bx+bs);x++){
          const cx=bx+bs/2,cy=by+bs/2,rr=Math.hypot(x-cx,y-cy),rad=Math.max(0.6,(1-rv/255)*bs*0.5),radG=Math.max(0.6,(1-gv/255)*bs*0.5),radB=Math.max(0.6,(1-bv/255)*bs*0.5);
          const q=(y*w+x)*4;
          out[q]=rr<=rad?0:255;out[q+1]=rr<=radG?0:255;out[q+2]=rr<=radB?0:255;out[q+3]=av;
        }
      }
      return out;
    }
    if(kind==="pointillize"){
      const bs=Math.max(2,Math.round(p.size||6));
      for(let by=0;by<h;by+=bs)for(let bx=0;bx<w;bx+=bs){
        const sx=Math.min(w-1,bx+(bs>>1)),sy=Math.min(h-1,by+(bs>>1)),s0=(sy*w+sx)*4,cx=bx+bs/2,cy=by+bs/2;
        for(let y=by;y<Math.min(h,by+bs);y++)for(let x=bx;x<Math.min(w,bx+bs);x++){
          const inside=Math.hypot(x-cx,y-cy)<=bs*0.46,q=(y*w+x)*4;
          out[q]=inside?src[s0]:245;out[q+1]=inside?src[s0+1]:245;out[q+2]=inside?src[s0+2]:245;out[q+3]=src[q+3];
        }
      }
      return out;
    }
    if(kind==="findEdges"){
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const q=(y*w+x)*4,sx=Math.min(w-1,x+1),sy=Math.min(h-1,y+1),q1=(y*w+sx)*4,q2=(sy*w+x)*4;
        const gx=(src[q]-src[q1])+(src[q+1]-src[q1+1])+(src[q+2]-src[q1+2]),gy=(src[q]-src[q2])+(src[q+1]-src[q2+1])+(src[q+2]-src[q2+2]);
        const v=clamp(255-Math.hypot(gx,gy)/3,0,255);out[q]=out[q+1]=out[q+2]=v;out[q+3]=src[q+3];
      }
      return out;
    }
    if(kind==="emboss"){
      const a=(p.angle??135)*Math.PI/180,dx=Math.round(Math.cos(a)*(p.height||3)),dy=Math.round(Math.sin(a)*(p.height||3)),k=(p.amount||100)/100;
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const q=(y*w+x)*4,q1=(clamp(y-dy,0,h-1)*w+clamp(x-dx,0,w-1))*4;
        for(let c=0;c<3;c++)out[q+c]=clamp(128+(src[q+c]-src[q1+c])*k,0,255);
        out[q+3]=src[q+3];
      }
      return out;
    }
    if(kind==="solarize"){
      for(let i=0;i<src.length;i+=4)for(let c=0;c<3;c++)if(src[i+c]>128)out[i+c]=255-src[i+c];
      return out;
    }
    if(kind==="wind"){
      if(p.method!=null){
        // 每条扫描线采用固定强度与长度。风和大风沿方向衰减，飓风直接错位相邻条纹。
        const angle=p.angle*Math.PI/180,dx=Math.cos(angle),dy=Math.sin(angle),len=p.amount;
        const vertical=Math.abs(dy)>Math.abs(dx),side=vertical?w:h,major=vertical?h:w,ratio=vertical?dx/dy:dy/dx;
        const reverse=(vertical?dy:dx)<0,stride=vertical?w:1,cross=vertical?1:w;
        let state=Math.round((p._seed||1)*1e6)>>>0;
        for(let b=-major;b<side+major;b++){
          state=(Math.imul(state,1664525)+1013904223)>>>0;
          const f=state/4294967296;
          if(f<0.18)continue;
          const shift=len*f*(p.method===1?1.8:1),decay=shift/(shift+1),opacity=p.method===1?0.85:0.56;
          let R=0,G=0,B=0,A=0,first=true;
          const lo=ratio?Math.max(0,Math.floor(Math.min((-0.5-b)/ratio,(side-0.5-b)/ratio))):0;
          const hi=ratio?Math.min(major,Math.ceil(Math.max((-0.5-b)/ratio,(side-0.5-b)/ratio))):major;
          if(!ratio&&(b<0||b>=side))continue;
          for(let j=lo;j<hi;j++){
            const i=reverse?hi+lo-1-j:j,u=b+Math.round(i*ratio);
            if(u<0||u>=side)continue;
            const q=4*(i*stride+u*cross);
            if(p.method===2){
              filterSample(src,out,q,w,h,(vertical?u:i)-dx*shift,(vertical?i:u)-dy*shift);continue;
            }
            const a=src[q+3],v=first?0:decay,weight=(1-v)*a;
            R=R*v+src[q]*weight;G=G*v+src[q+1]*weight;B=B*v+src[q+2]*weight;A=A*v+weight;first=false;
            const base=a*(1-opacity),alpha=base+A*opacity;
            if(!alpha)continue;
            out[q]=(src[q]*base+R*opacity)/alpha;out[q+1]=(src[q+1]*base+G*opacity)/alpha;
            out[q+2]=(src[q+2]*base+B*opacity)/alpha;out[q+3]=alpha;
          }
        }
        return out;
      }
      const a=(p.angle||0)*Math.PI/180,dx=Math.cos(a),dy=Math.sin(a),len=Math.max(2,Math.round(p.amount||18));
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const q=(y*w+x)*4;let R=src[q],G=src[q+1],B=src[q+2],A=src[q+3];
        for(let k=1;k<=len;k++){
          const sx=clamp(Math.round(x-dx*k),0,w-1),sy=clamp(Math.round(y-dy*k),0,h-1),q1=(sy*w+sx)*4,wgt=1-k/(len+1);
          R+=src[q1]*wgt;G+=src[q1+1]*wgt;B+=src[q1+2]*wgt;A+=src[q1+3]*wgt;
        }
        const div=1+len*0.5;out[q]=R/div;out[q+1]=G/div;out[q+2]=B/div;out[q+3]=A/div;
      }
      return out;
    }
    if(kind==="clouds"||kind==="diffClouds"){
      const sc=Math.max(4,p.scale||80),seed=p._seed||1;
      const hsh=(x,y)=>{const v=Math.sin(x*127.1+y*311.7+seed*13.37)*43758.5453;return v-Math.floor(v)};
      const sm=t=>t*t*(3-2*t);
      const noise=(x,y)=>{const xi=Math.floor(x),yi=Math.floor(y),xf=sm(x-xi),yf=sm(y-yi);const a=hsh(xi,yi),b=hsh(xi+1,yi),c=hsh(xi,yi+1),d=hsh(xi+1,yi+1);return a+(b-a)*xf+(c-a)*yf+(a-b-c+d)*xf*yf};
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        let v=0,amp=0.55,f=1/sc,sum=0;
        for(let o=0;o<4;o++){v+=amp*noise(x*f,y*f);sum+=amp;amp*=0.5;f*=2}
        v=v/sum*255;const q=(y*w+x)*4;
        if(kind==="diffClouds"){out[q]=Math.abs(src[q]-v);out[q+1]=Math.abs(src[q+1]-v);out[q+2]=Math.abs(src[q+2]-v)}
        else{out[q]=out[q+1]=out[q+2]=v}
        out[q+3]=Math.max(src[q+3],kind==="clouds"?Math.round(clamp(v*1.4,0,255)):src[q+3]);
      }
      return out;
    }
    if(kind==="lensFlare"){
      if(p.lens!=null){
        const cx=(w-1)*p.x/100,cy=(h-1)*p.y/100,sz=p.size,br=p.brightness/100;
        const [spread,ring,red,green,blue,streak]=[[1,1,1,0.84,0.55,0.15],[1.25,0.64,1,0.68,0.54,0.2],[0.73,0.45,0.78,0.9,1,0.08],[0.6,0.15,0.61,0.82,1,1.25]][p.lens];
        const gx=(w-1-2*cx)/sz,gy=(h-1-2*cy)/sz;
        for(let y=0;y<h;y++)for(let x=0;x<w;x++){
          const q=(y*w+x)*4,dx=(x-cx)/sz,dy=(y-cy)/sz,d2=dx*dx+dy*dy;
          const ghost=(dx-gx)**2+(dy-gy)**2;
          if(d2>25&&ghost>1)continue;
          const halo=br*(255*Math.exp(-d2/(0.16*spread*spread))+115*ring*Math.exp(-(((Math.sqrt(d2)-spread)/0.06)**2)));
          const shine=br*(140*streak*Math.exp(-dx*dx/3-dy*dy*1200)+120*Math.exp(-d2*135));
          const reflection=br*ring*55*Math.exp(-ghost*24);
          out[q]+=halo*red+shine*red+reflection*0.5;out[q+1]+=halo*green+shine+reflection;
          out[q+2]+=halo*blue+shine+reflection*0.85;out[q+3]=Math.max(src[q+3],(halo+shine+reflection)*0.9);
        }
        return out;
      }
      const cx=w*(p.x||50)/100,cy=h*(p.y||50)/100,sz=Math.max(10,p.size||140),br=(p.brightness||100)/100;
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const q=(y*w+x)*4,dx=x-cx,dy=y-cy,d=Math.hypot(dx,dy),g=Math.exp(-(d*d)/(2*sz*sz*0.08))*255*br;
        const ring=Math.exp(-Math.pow((d-sz)/(sz*0.06),2))*120*br;
        out[q]=clamp(src[q]+g+ring,0,255);out[q+1]=clamp(src[q+1]+g*0.86+ring*0.72,0,255);out[q+2]=clamp(src[q+2]+g*0.58+ring*0.35,0,255);out[q+3]=Math.max(src[q+3],Math.min(255,Math.round((g+ring)*0.9)));
      }
      return out;
    }
    if(kind==="highPass"){
      const blur=canvasBlurData(src,w,h,Math.max(0.35,(p.radius||4)*0.58));
      for(let i=0;i<src.length;i+=4)for(let c=0;c<3;c++)out[i+c]=clamp(128+(src[i+c]-blur[i+c]),0,255);
      return out;
    }
    if(kind==="maximum"||kind==="minimum")return filterExtrema(kind,p,w,h,src,out);
    if(kind==="offset"){
      const dx=Math.round(p.dx||0),dy=Math.round(p.dy||0),edge=p.edge??1;
      const color=p.fill??parseInt(bgColor.slice(1),16);
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const q=(y*w+x)*4;let sx=x-dx,sy=y-dy;
        if(sx<0||sy<0||sx>=w||sy>=h){
          if(edge===1){sx=((sx%w)+w)%w;sy=((sy%h)+h)%h}
          else if(edge===0){sx=clamp(sx,0,w-1);sy=clamp(sy,0,h-1)}
          else if(edge===3){out[q]=color>>16&255;out[q+1]=color>>8&255;out[q+2]=color&255;out[q+3]=255;continue}
          else{out[q]=out[q+1]=out[q+2]=out[q+3]=0;continue}
        }
        const s0=(sy*w+sx)*4;
        out[q]=src[s0];out[q+1]=src[s0+1];out[q+2]=src[s0+2];out[q+3]=src[s0+3];
      }
      return out;
    }
    return out;
  }
  let filterPreviewRaf=0;
  function cancelFilterPreview(){
    if(filterPreviewRaf){cancelAnimationFrame(filterPreviewRaf);filterPreviewRaf=0}
  }
  function buildSmartPreviewBase(l,kind,editing){
    const src=l.smart.source,sw=src.width,sh=src.height,total=Math.max(1,sw*sh);
    const maxPx=filterPreviewMaxPx(kind),scale=total<=maxPx?1:Math.sqrt(maxPx/total);
    const pw=Math.max(1,Math.round(sw*scale)),ph=Math.max(1,Math.round(sh*scale));
    const c=makeCanvas(pw,ph),ctx=c.getContext("2d",{willReadFrequently:true});
    ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality="high";
    ctx.drawImage(src,0,0,sw,sh,0,0,pw,ph);
    // 重调时只缓存目标之前的结果，预览替换原项，不叠加在滤镜栈末尾。
    const tail=[];let after=false,data=ctx.getImageData(0,0,pw,ph).data;
    for(const f of (Array.isArray(l.smart.filters)?l.smart.filters:[])){
      if(f===editing){after=true;continue}
      if(f.on===false||!FILTER_DEFS[f.kind])continue;
      if(after){tail.push(f);continue}
      const sp=scaledFilterParams(f.kind,f.params,scale);
      data=filterImageData(f.kind,{...sp,_seed:f.seed||1},pw,ph,data);
    }
    return {pw,ph,scale,width:sw,height:sh,data,tail};
  }
  function invalidateFilterPixels(layer,kind,p){
    alphaBoundsCache.delete(layer.canvas);
    if(!layer._solid||layer.alphaLock)return;
    if(kind==="offset"&&p.edge===2){dropLayerSolid(layer);return}
    const b=layer._solidBox;
    if(b&&b.x===0&&b.y===0&&b.w===W&&b.h===H)return;
    if(["gaussian","motion","radial","spin","box","ripple","pinch","spherize","twirl","wave","mosaicP","wind","clouds","lensFlare","offset"].includes(kind))dropLayerSolid(layer);
  }
  function pushFilterHistory(layer,label){
    histChangedIds=new Set([layer.id]);pushHistory(label);renderLayerList();
  }
  function filterIsIdentity(kind,p){
    return (["pinch","ripple","spherize"].includes(kind)&&p.amount===0)||
      (kind==="twirl"&&p.angle===0)||(kind==="gaussian"&&p.radius===0)||(kind==="offset"&&!p.dx&&!p.dy);
  }
  function previewFilter(){
    if(!filterState)return;
    const st=filterState,{kind,layer,isSmart}=st;
    if(!$("ps-filter-live").checked){
      if(isSmart){
        if(layer.smart.preview){delete layer.smart.preview;renderSmartLayer(layer)}
      }else{
        layer.ctx.putImageData(st.base,0,0);layer._solid=st.solid;layer._solidBox=st.solidBox;alphaBoundsCache.delete(layer.canvas);
      }
      st.previewFull=false;st.dirty=true;st.drawPreview?.();render();return;
    }
    // 未改参数的智能滤镜继续按项目中原始参数回放，包括旧版像素单位和杂色序列。
    const params=st.editSmart&&!st.edited?st.editSmart.params:st.params;
    if(isSmart){
      layer.smart.preview={kind,params:{...params},seed:st.params._seed||1};
      renderSmartLayer(layer);st.drawPreview?.();render();return;
    }
    const pv=st.previewBase;if(!pv)return;
    const zero=filterIsIdentity(kind,params);
    st.previewFull=zero||pv.pw===W&&pv.ph===H;
    if(zero){
      layer.ctx.putImageData(st.base,0,0);layer._solid=st.solid;layer._solidBox=st.solidBox;alphaBoundsCache.delete(layer.canvas);
    }else{
      const data=filterImageData(kind,scaledFilterParams(kind,params,pv.scale),pv.pw,pv.ph,pv.data);
      const image=new ImageData(data,pv.pw,pv.ph);
      if(selection||layer.alphaLock)layer.ctx.putImageData(st.base,0,0);
      withSelection(layer.ctx,ctx=>{
        if(st.previewFull){ctx.putImageData(image,0,0);return}
        pv.canvas.getContext("2d").putImageData(image,0,0);
        ctx.clearRect(0,0,W,H);ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality="high";
        ctx.drawImage(pv.canvas,0,0,W,H);
      });
      invalidateFilterPixels(layer,kind,params);
    }
    st.dirty=false;st.drawPreview?.();render();
  }
  function scheduleFilterPreview(){
    if(!filterState||filterPreviewRaf)return;
    filterPreviewRaf=requestAnimationFrame(()=>{
      filterPreviewRaf=0;
      if(filterState)previewFilter();
    });
  }
  function filterFieldValue(value,min,max,step){
    const factor=1/step;
    return clamp(Math.round(value*factor)/factor,min,max);
  }
  function detailFilterParams(def,source={}){
    const values={};
    for(const [key,,min,max,step,,fallback] of def.fields){
      const value=source[key];
      values[key]=Number.isFinite(value)?filterFieldValue(value,min,max,step):fallback;
    }
    if(def===FILTER_DEFS.offset)values.fill=Number.isInteger(source.fill)?source.fill:parseInt(bgColor.slice(1),16);
    return values;
  }
  function setupFilterPresets(st,controls,refresh){
    const key=st.kind==="smartSharpen"?"ps-smart-sharpen-presets-v1":"ps-reduce-noise-presets-v1",{def,params}=st;
    let presets=[];
    try{
      const saved=JSON.parse(localStorage.getItem(key)||"[]");
      if(Array.isArray(saved))presets=saved.filter(v=>typeof v?.name==="string"&&v.params&&typeof v.params==="object");
    }catch{}
    const panel=document.createElement("div");panel.className="ps-filt-presets";
    panel.innerHTML=`<label class="ps-filt-select"><span>预设</span><select><option value="default">默认</option><option value="custom" disabled>自定</option></select></label>
      <div><input type="text" maxlength="48" placeholder="预设名称" aria-label="预设名称"><button class="ps-btn" type="button">保存预设</button></div><small role="status"></small>`;
    controls.append(panel);
    const select=panel.querySelector("select"),name=panel.querySelector("input"),status=panel.querySelector("small");
    presets.forEach((v,i)=>select.add(new Option(v.name,String(i))));
    function syncPreset(){
      const matches=v=>def.fields.every(([k,,,,,,d])=>params[k]===(v?.[k]??d));
      const i=presets.findIndex(v=>matches(v.params));
      select.value=i>=0?String(i):matches()?"default":"custom";
      status.textContent="";
    }
    select.onchange=()=>{
      const entry=presets[select.value];
      Object.assign(params,detailFilterParams(def,entry?.params));name.value=entry?.name||"";
      status.textContent="";refresh();
    };
    panel.querySelector("button").onclick=()=>{
      const label=name.value.trim();
      if(!label){status.textContent="请输入预设名称";name.focus();return}
      const entry={name:label,params:detailFilterParams(def,params)},i=presets.findIndex(v=>v.name===label);
      const next=presets.slice(),index=i<0?next.length:i;next[index]=entry;
      try{localStorage.setItem(key,JSON.stringify(next))}catch{status.textContent="预设保存失败";return}
      presets=next;
      if(i<0)select.add(new Option(label,String(index)));
      select.value=String(index);status.textContent="预设已保存";
    };
    return syncPreset;
  }
  function setupMotionDial(controls,change){
    const dial=document.createElement("div");dial.className="ps-filt-dial";dial.tabIndex=0;
    dial.setAttribute("role","slider");dial.setAttribute("aria-label","角度盘");
    dial.setAttribute("aria-valuemin","-180");dial.setAttribute("aria-valuemax","180");
    controls.append(dial);
    function point(e){
      const b=dial.getBoundingClientRect(),x=e.clientX-b.left-b.width/2,y=b.top+b.height/2-e.clientY;
      if(Math.hypot(x,y)>2)change("angle",Math.round(Math.atan2(y,x)*180/Math.PI));
    }
    dial.onpointerdown=e=>{if(e.button!==0||!e.isPrimary)return;dial.setPointerCapture(e.pointerId);point(e)};
    dial.onpointermove=e=>{if(dial.hasPointerCapture(e.pointerId))point(e)};
    dial.onkeydown=e=>{
      const step=e.shiftKey?15:1,angle=Number(dial.getAttribute("aria-valuenow"));
      const value={ArrowLeft:angle-step,ArrowDown:angle-step,ArrowRight:angle+step,ArrowUp:angle+step,Home:-180,End:180}[e.key];
      if(Number.isFinite(value)){e.preventDefault();change("angle",clamp(value,-180,180))}
    };
    return angle=>{dial.style.setProperty("--angle",`${-angle}deg`);dial.setAttribute("aria-valuenow",angle)};
  }
  function setupFilterCenter(st,preview,refresh){
    const {params,layer}=st,source=layer.smart?.source,sw=source?.width||W,sh=source?.height||H;
    const matrix=matrixFromArray(layer.smart?.matrix),inverse=matrix.inverse();
    preview.className="ps-filt-center";preview.title="在预览图中单击或拖动以设置中心";
    function move(e){
      const rect=preview.getBoundingClientRect();
      const point=inverse.transformPoint({x:(e.clientX-rect.left)*W/rect.width,y:(e.clientY-rect.top)*H/rect.height});
      if(!Number.isFinite(point.x+point.y))return;
      params.x=filterFieldValue((point.x-0.5)*100/Math.max(1,sw-1),0,100,0.1);
      params.y=filterFieldValue((point.y-0.5)*100/Math.max(1,sh-1),0,100,0.1);
      refresh();
    }
    preview.onpointerdown=e=>{if(e.button===0&&e.isPrimary){preview.setPointerCapture(e.pointerId);move(e)}};
    preview.onpointermove=e=>{if(preview.hasPointerCapture(e.pointerId))move(e)};
    return ctx=>{
      const point=matrix.transformPoint({x:(sw-1)*params.x/100+0.5,y:(sh-1)*params.y/100+0.5});
      const x=point.x*preview.width/W,y=point.y*preview.height/H,r=clamp(Math.min(preview.width,preview.height)*0.065,5,15);
      ctx.save();ctx.beginPath();ctx.moveTo(x-r,y);ctx.lineTo(x+r,y);ctx.moveTo(x,y-r);ctx.lineTo(x,y+r);
      ctx.moveTo(x+r/2,y);ctx.arc(x,y,r/2,0,Math.PI*2);
      ctx.strokeStyle="#151515";ctx.lineWidth=4;ctx.stroke();
      ctx.strokeStyle="#fff";ctx.lineWidth=1.8;ctx.stroke();ctx.restore();
    };
  }
  function setupDetailFilter(st,wrap){
    const {kind,def,params}=st,controls=document.createElement("div"),fields=new Map();
    const s=Math.min(1,480/Math.max(W,H)),preview=makeCanvas(Math.max(1,Math.round(W*s)),Math.max(1,Math.round(H*s)));
    const tile=document.createElement("div");tile.className="ps-filt-preview";tile.append(preview);
    controls.className="ps-filt-controls";wrap.append(tile,controls);
    st.drawPreview=()=>{
      const c=preview.getContext("2d");c.clearRect(0,0,preview.width,preview.height);
      c.imageSmoothingQuality="high";c.drawImage(st.layer.canvas,0,0,preview.width,preview.height);
      drawCenter?.(c);
    };
    let syncPreset,syncDial,channelRow,channel,drawCenter,tonePanel;
    function sync(typing){
      for(const [key,{row,input,slider}] of fields){
        if(input.type==="checkbox")input.checked=!!params[key];
        else if(input!==typing)input.value=params[key];
        if(kind==="smartSharpen"&&key==="angle")row.hidden=params.remove!==2;
        if(slider)slider.value=params[key];
        if(channel&&/^[rgb](Strength|Preserve)$/.test(key))row.hidden=!params.advanced||channel.value!==key[0];
      }
      if(channelRow)channelRow.hidden=!params.advanced;
      syncDial?.(params.angle);
    }
    function refresh(typing){
      sync(typing);st.edited=st.dirty=true;
      if($("ps-filter-live").checked)scheduleFilterPreview();else st.drawPreview();
    }
    function change(key,value,typing){
      params[key]=value;
      if(kind==="wave"){
        for(const [lo,hi] of [["minLength","maxLength"],["minAmp","maxAmp"]]){
          // 键入多位数时，不能让首位临时越界永久挤掉另一端的值。
          if(key===lo)params[hi]=Math.max(value,typing?.rangePeer??params[hi]);
          if(key===hi)params[lo]=Math.min(value,typing?.rangePeer??params[lo]);
        }
      }
      syncPreset?.();refresh(typing);
    }
    if("x" in params&&"y" in params)drawCenter=setupFilterCenter(st,preview,refresh);
    if(kind==="reduceNoise"||kind==="smartSharpen")syncPreset=setupFilterPresets(st,controls,refresh);
    if(kind==="motion")syncDial=setupMotionDial(controls,change);
    for(const [key,title,lower,upper,step,unit,,choices] of def.fields){
      const extent=kind==="offset"&&key!=="edge"?Math.max(Math.abs(params[key]),2*(key==="dx"?st.layer.smart?.source?.width||W:st.layer.smart?.source?.height||H)):0;
      const min=extent?-extent:lower,max=extent||upper;
      if(key==="shadowFade"){
        tonePanel=document.createElement("details");tonePanel.className="ps-filt-tones";
        tonePanel.innerHTML="<summary>阴影和高光</summary>";tonePanel.open=!!(params.shadowFade||params.highlightFade);
        controls.append(tonePanel);
      }
      if(key==="rStrength"){
        channelRow=document.createElement("label");channelRow.className="ps-filt-select ps-filt-channel";
        channelRow.innerHTML=`<span>分通道</span><select><option value="r">红</option><option value="g">绿</option><option value="b">蓝</option></select>`;
        channel=channelRow.querySelector("select");channel.onchange=()=>sync();controls.append(channelRow);
      }
      const row=document.createElement(choices?"label":"div");row.className=choices?"ps-filt-select":"ps-filt-number";
      row.dataset.filterField=key;
      const caption=document.createElement("span");caption.textContent=title;row.append(caption);
      if(key==="monochromatic"){
        row.className="ps-filt-check";
        const input=document.createElement("input");input.type="checkbox";input.onchange=()=>change(key,+input.checked);
        row.prepend(input);fields.set(key,{row,input});
      }else if(choices){
        const input=document.createElement("select");choices.forEach((v,i)=>input.add(new Option(v,String(i))));
        input.onchange=()=>change(key,+input.value);row.append(input);fields.set(key,{row,input});
      }else{
        const slider=document.createElement("input"),input=document.createElement("input"),suffix=document.createElement("span");
        slider.type="range";input.type="number";suffix.textContent=unit;
        for(const el of [slider,input]){
          el.min=min;el.max=max;el.step=step;el.setAttribute("aria-label",title);
          el.oninput=()=>{if(Number.isFinite(el.valueAsNumber))change(key,filterFieldValue(el.valueAsNumber,min,max,step),el===input?input:null)};
        }
        if(kind==="wave"&&/^(min|max)(Amp|Length)$/.test(key)){
          const peer=(key.startsWith("min")?"max":"min")+key.slice(3);
          input.onfocus=()=>{input.rangePeer=params[peer]};
        }
        input.onblur=()=>{input.value=params[key];delete input.rangePeer};
        row.append(slider,input,suffix);fields.set(key,{row,input,slider});
      }
      (tonePanel||controls).append(row);
    }
    const randomize=["wave","noise","wind","clouds","diffClouds"].includes(kind);
    if(randomize||kind==="pinch"||drawCenter){
      const btn=document.createElement("button");btn.type="button";btn.className="ps-btn ps-filt-action";
      btn.textContent=randomize?"随机化":drawCenter?"居中":"归零";
      btn.onclick=()=>{
        if(randomize){params._seed=Math.random()*1000||1;refresh()}
        else if(drawCenter){params.x=params.y=50;refresh()}
        else change("amount",0);
      };
      if(drawCenter){
        const tip=document.createElement("small");tip.textContent=preview.title;
        const row=document.createElement("div");row.className="ps-filt-center-row";row.append(tip,btn);controls.append(row);
      }else controls.append(btn);
    }
    st.syncFields=()=>{syncPreset?.();sync()};st.syncFields();
  }
  function openFilterDialog(kind,editSmart=null){
    if(protectText(false,true))return;
    const dialogLayer=editSmart?.layer||activeLayer();
    const l=dialogLayer;if(!l||l.isFolder||l.adjustment){toast("请先选择像素图层或智能对象");return}
    if(adjBackup){adjBackup=null;resetAdjSliders()}
    commitTransform();commitTextEdit();
    const def=FILTER_DEFS[kind];if(!def){toast("未知滤镜");return}
    if(kind==="gaussian"&&needBlurFallbackNotice()){showBlurFallbackNotice(()=>openFilterDialog(kind,editSmart));return}
    const isSmart=!!l.smart;
    const base=isSmart?null:l.ctx.getImageData(0,0,W,H);
    const previous=lastFilterParams?.kind===kind?lastFilterParams:null;
    const source=editSmart?.params||previous?.params||{},params=detailFilterParams(def,source);
    if(kind==="offset"&&!editSmart)params.fill=parseInt(bgColor.slice(1),16);
    if(kind==="reduceNoise"&&source.strength!=null&&source.advanced==null){
      params.strength=clamp(Math.round(source.strength/10),0,10);params.color=0;params.sharpen=0;
    }
    if(kind==="wave"&&source.length!=null){
      params.generators=1;params.minLength=params.maxLength=source.length;params.minAmp=params.maxAmp=source.amount;
    }
    if(kind==="noise"&&source.amount!=null&&source.distribution==null)params.monochromatic=1;
    if(kind==="smartSharpen"&&source.amount!=null&&source.remove==null){params.remove=0;params.reduceNoise=0}
    if(kind==="radial"&&source.amount!=null&&source.method==null){
      const maxR=Math.hypot(l.smart?.source?.width||W,l.smart?.source?.height||H)/2;
      params.amount=clamp(Math.round(-100*Math.log(1-Math.min(0.9,source.amount/maxR))),1,100);
    }
    params._seed=editSmart?.seed||previous?.seed||Math.random()*1000||1;
    const full=W*H<=filterPreviewMaxPx(kind);
    const previewBase=isSmart?null:full?{pw:W,ph:H,scale:1,data:base.data}:makeFilterPreviewSource(l.canvas,kind);
    const smartPreviewBase=isSmart?buildSmartPreviewBase(l,kind,editSmart?.f):null;
    filterState={kind,def,params,layer:l,base,isSmart,editSmart,previewBase,smartPreviewBase,previewFull:false,dirty:true,
      initialSeed:params._seed,solid:l._solid,solidBox:l._solidBox};
    $("ps-filter-title").textContent=def.name;$("ps-filter-live").checked=true;
    const wrap=$("ps-filter-fields");wrap.innerHTML="";
    filterDlg.classList.toggle("ps-filt-detail",!!def.detail);
    if(def.detail)setupDetailFilter(filterState,wrap);
    $("ps-filter-reset").hidden=!def.fields.length;
    const hint=document.createElement("small");hint.textContent=isSmart?"拖动滑杆实时预览：滤镜会作为可开关、可重调的智能滤镜挂在智能对象上。":"拖动滑杆实时预览（仅作用于当前图层与选区范围）。确定后可 Ctrl+F 重复上次滤镜。";wrap.append(hint);
    if((previewBase||smartPreviewBase)?.scale<1){
      const sizeHint=document.createElement("small");sizeHint.textContent="大图使用缩小预览，确定后按原尺寸处理。";wrap.append(sizeHint);
    }
    previewFilter();filterDlg.showModal();
  }
  function closeFilterDialog(apply){
    if(!filterState)return;
    cancelFilterPreview();
    const st=filterState;filterState=null;if(filterDlg.open)filterDlg.close();
    $("ps-filter-fields").replaceChildren();
    if(!st.isSmart&&(!apply||filterIsIdentity(st.kind,st.params))){
      st.layer._solid=st.solid;st.layer._solidBox=st.solidBox;alphaBoundsCache.delete(st.layer.canvas);
      if(apply){st.layer.ctx.putImageData(st.base,0,0);render();return}
    }
    if(apply){
      const p={...(st.editSmart&&!st.edited?st.editSmart.params:st.params)};delete p._seed;
      lastFilterParams={kind:st.kind,params:p,seed:st.params._seed||1};lastFilter=st.kind;
      if(st.isSmart){
        const sl=st.layer;
        if(st.editSmart){
          const target=st.editSmart.f;
          target.params=p;target.on=true;target.seed=st.params._seed||1;
        }
        else(sl.smart.filters=sl.smart.filters||[]).push({id:"sf-"+(smartSourceSeq++)+"-"+Date.now(),kind:st.kind,params:p,on:true,seed:st.params._seed||1});
        delete sl.smart.preview;renderSmartLayer(sl);render();
        pushFilterHistory(sl,(st.editSmart?"重调智能滤镜 · ":"智能滤镜 · ")+st.def.name);toast("已应用智能滤镜："+st.def.name);
      }else{
        // 预览可能是降分辨率版本；确认时按文档原始分辨率重算一次，保证最终像素质量
        if(st.dirty||!st.previewFull){
          const out=filterImageData(st.kind,st.params,W,H,st.base.data);
          st.layer.ctx.putImageData(st.base,0,0);
          withSelection(st.layer.ctx,c=>c.putImageData(new ImageData(out,W,H),0,0));
        }
        invalidateFilterPixels(st.layer,st.kind,st.params);render();pushFilterHistory(st.layer,"滤镜 · "+st.def.name);toast("已应用 "+st.def.name);
      }
    }else{
      if(st.isSmart){delete st.layer.smart.preview;renderSmartLayer(st.layer);render()}
      else{st.layer.ctx.putImageData(st.base,0,0);render()}
    }
  }
  $("ps-filter-close").onclick=$("ps-filter-cancel").onclick=()=>closeFilterDialog(false);
  $("ps-filter-ok").onclick=()=>closeFilterDialog(true);
  $("ps-filter-live").onchange=()=>{cancelFilterPreview();previewFilter()};
  $("ps-filter-reset").onclick=()=>{
    if(!filterState)return;
    cancelFilterPreview();filterState.edited=true;
    Object.assign(filterState.params,detailFilterParams(filterState.def),{_seed:filterState.initialSeed});
    filterState.syncFields?.();filterState.dirty=true;previewFilter();
  };
  filterDlg.addEventListener("cancel",e=>{e.preventDefault();closeFilterDialog(false)});
  function repeatLastFilter(){
    if(lastFilterParams){
      if(protectText(false,true))return;
      const l=activeLayer();if(!l||l.isFolder||l.adjustment){toast("请先选择像素图层或智能对象");return}
      const {kind,params}=lastFilterParams;
      if(kind==="gaussian"&&needBlurFallbackNotice()){showBlurFallbackNotice(()=>repeatLastFilter());return}
      if(l.smart){
        if(!FILTER_DEFS[kind]){toast("该快捷滤镜不支持智能对象，请先栅格化");return}
        (l.smart.filters=l.smart.filters||[]).push({id:"sf-"+(smartSourceSeq++)+"-"+Date.now(),kind,params:{...params},on:true,seed:lastFilterParams.seed||Math.random()*1000});
        renderSmartLayer(l);render();pushFilterHistory(l,"上次智能滤镜 · "+(FILTER_DEFS[kind]?.name||kind));toast("已重复上次滤镜（智能滤镜）");return;
      }
      const base=l.ctx.getImageData(0,0,W,H);
      const out=filterImageData(kind,{...params,_seed:lastFilterParams.seed||Math.random()*1000},W,H,base.data);
      withSelection(l.ctx,c=>c.putImageData(new ImageData(out,W,H),0,0));
      invalidateFilterPixels(l,kind,params);render();pushFilterHistory(l,"上次滤镜 · "+(FILTER_DEFS[kind]?.name||kind));toast("已重复上次滤镜");
    }else if(lastFilter)applyFilter(lastFilter);
    else toast("暂无上次滤镜记录");
  }
  function toggleSmartFilter(l,f){
    if(!l?.smart||!f)return;
    f.on=f.on===false;renderSmartLayer(l);render();pushFilterHistory(l,(f.on?"开启":"关闭")+"智能滤镜 · "+(FILTER_DEFS[f.kind]?.name||f.kind));
  }
  function removeSmartFilter(l,f){
    if(!l?.smart||!f)return;
    const arr=l.smart.filters||[],i=arr.indexOf(f);if(i<0)return;
    arr.splice(i,1);renderSmartLayer(l);render();pushFilterHistory(l,"删除智能滤镜 · "+(FILTER_DEFS[f.kind]?.name||f.kind));
  }
  function editSmartFilter(l,f){
    if(!l?.smart||!f)return;
    if(f.kind==="camera")return openPhotoFilter(l,f);
    openFilterDialog(f.kind,{layer:l,kind:f.kind,params:{...f.params},seed:f.seed||1,f});
  }
  /* ---------- PSD 导入（8-bit RGB，raw / RLE 图层、图层组、蒙版、文字字体与多字体分段）与分层导出 ---------- */
  function unpackBitsPSD(src,start,end,out){
    let i=start,o=0;const len=out.length;
    while(i<end&&o<len){
      const n=(src[i++]<<24)>>24;
      if(n>=0){for(let k=0;k<n+1&&i<end&&o<len;k++)out[o++]=src[i++]}
      else if(n!==-128){const c=src[i++];for(let k=0;k<1-n&&o<len;k++)out[o++]=c}
    }
  }
  function psdReadEngineStr(u8,i){
    const len=u8.length;
    const escByte=nb=>nb===0x72?0x0d:nb===0x6e?0x0a:nb===0x74?0x09:nb;
    if(u8[i]===0xfe&&u8[i+1]===0xff){
      // UTF-16BE 的原始字节流：Photoshop 会对其中单个字节（如 0x5c，常见汉字“将”的高字节）做反斜杠转义，
      // 必须先还原为字节再按 UTF-16BE 解码，不能把转义后的单字节当字符插入，否则整段中文都会错位。
      i+=2;const bytes=[];
      while(i<len){
        const b=u8[i];
        if(b===0x5c){
          const nb=u8[i+1];
          if(nb>=0x30&&nb<=0x37){
            let v=nb-0x30,k=1;
            while(k<3&&u8[i+1+k]>=0x30&&u8[i+1+k]<=0x37){v=v*8+(u8[i+1+k]-0x30);k++}
            bytes.push(v&255);i+=1+k;continue;
          }
          bytes.push(escByte(nb));i+=2;continue;
        }
        if(b===0x29)break;
        bytes.push(b);i++;
      }
      let out="";for(let k=0;k+1<bytes.length;k+=2)out+=String.fromCharCode((bytes[k]<<8)|bytes[k+1]);
      return out;
    }
    let out="";
    while(i<len){
      const b=u8[i];if(b===0x29)break;
      if(b===0x5c){out+=String.fromCharCode(escByte(u8[i+1]));i+=2;continue}
      out+=String.fromCharCode(b);i++;
    }
    return out;
  }
  function psdFindAscii(u8,str,from=0){
    const pat=[];for(let i=0;i<str.length;i++)pat.push(str.charCodeAt(i));
    outer:for(let i=from;i<=u8.length-pat.length;i++){
      for(let j=0;j<pat.length;j++)if(u8[i+j]!==pat[j])continue outer;
      return i;
    }
    return -1;
  }
  function psdLatin(u8,from=0,to=u8.length){
    let out="";const end=Math.min(to,u8.length);
    for(let i=from;i<end;i+=8192)out+=String.fromCharCode.apply(null,u8.subarray(i,Math.min(end,i+8192)));
    return out;
  }
  function psdMatchBracket(u8,start,openChar,closeChar){
    let depth=0;
    for(let i=start;i<u8.length;i++){
      const c=u8[i];
      if(c===openChar)depth++;
      else if(c===closeChar){depth--;if(depth===0)return i+1}
    }
    return u8.length;
  }
  function psdMatchDouble(u8,start,openChar,closeChar){
    let depth=0;
    for(let i=start;i+1<u8.length;i++){
      if(u8[i]===openChar&&u8[i+1]===openChar){depth++;i++}
      else if(u8[i]===closeChar&&u8[i+1]===closeChar){depth--;i++;if(depth===0)return i+1}
    }
    return u8.length;
  }
  function psdParseTySh(ts,r){
    const tIdx=psdFindAscii(ts,"/Text (");if(tIdx<0)return null;
    let text=psdReadEngineStr(ts,tIdx+7).replace(/\r\n?/g,"\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,"").replace(/\n+$/,"");
    if(!text.trim())return null;
    const lat=psdLatin(ts);
    const fonts=[];
    const fsIdx=psdFindAscii(ts,"/FontSet");
    if(fsIdx>=0){
      const br=psdFindAscii(ts,"[",fsIdx);
      if(br>=0){
        const end=psdMatchBracket(ts,br,0x5b,0x5d);
        let i=br+1;
        while(i<end-4){
          const d=psdFindAscii(ts,"<<",i);
          if(d<0||d>=end)break;
          const de=psdMatchDouble(ts,d,0x3c,0x3e);
          const ni=psdFindAscii(ts,"/Name",d);
          if(ni>=0&&ni<de){
            const par=psdFindAscii(ts,"(",ni);
            if(par>=0&&par<de){const fn=psdReadEngineStr(ts,par+1).replace(/^\//,"").trim();if(fn&&fn.length<=120)fonts.push(fn)}
          }
          i=Math.max(i+1,de);
        }
      }
    }
    const segAfter=(key,nextKeys)=>{
      const at=psdFindAscii(ts,key);if(at<0)return "";
      let end=ts.length;
      for(const nk of nextKeys){const n=psdFindAscii(ts,nk,at+key.length);if(n>=0&&n<end)end=n}
      return psdLatin(ts,at,end);
    };
    const fmtNum=v=>{const n=parseFloat(v);return Number.isFinite(n)?n:0};
    function parseRunBlocks(sectionKey){
      const at=psdFindAscii(ts,sectionKey);if(at<0)return {blocks:[],lens:[]};
      let end=ts.length;
      for(const nk of ["/ParagraphRun","/StyleRun","/EngineDict","/ResourceDict"]){
        if(nk===sectionKey)continue;
        const n=psdFindAscii(ts,nk,at+sectionKey.length);if(n>=0&&n<end)end=n;
      }
      const blocks=[],lens=[];
      const ra=psdFindAscii(ts,"/RunArray",at);if(ra>=0&&ra<end){
        const br=psdFindAscii(ts,"[",ra);
        if(br>=0&&br<end){
          const be=psdMatchBracket(ts,br,0x5b,0x5d);
          let i=br+1;
          while(i<be-4){
            const d=psdFindAscii(ts,"<<",i);if(d<0||d>=be)break;
            const de=psdMatchDouble(ts,d,0x3c,0x3e);
            const seg=psdLatin(ts,d,de);
            const get=(k,def=0)=>{const m=seg.match(new RegExp("\\/"+k+"\\s+(-?[0-9.]+)"));return m?fmtNum(m[1]):def};
            const getFlag=(k,def=false)=>{const m=seg.match(new RegExp("\\/"+k+"\\s+(true|false|1|0)\\b"));return m?(m[1]==="true"||m[1]==="1"):def};
            const capCode=Math.round(get("FontCaps",0));
            blocks.push({font:Math.round(get("Font",0)),size:get("FontSize",0),tracking:get("Tracking",0),baseline:get("BaselineShift",0),leading:get("Leading",0),
              fauxBold:getFlag("FauxBold",false),fauxItalic:getFlag("FauxItalic",false),
              underline:getFlag("Underline",false),strike:getFlag("Strikethrough",false),
              caps:capCode===1?"small":capCode>=2?"all":"",script:""});
            i=Math.max(i+1,de);
          }
        }
      }
      const la=psdFindAscii(ts,"/RunLengthArray",at);if(la>=0&&la<end){
        const br=psdFindAscii(ts,"[",la);
        if(br>=0&&br<end){
          const be=psdMatchBracket(ts,br,0x5b,0x5d);
          const raw=psdLatin(ts,br+1,be-1).trim();
          for(const tok of raw.split(/\s+/)){const n=parseInt(tok,10);if(Number.isFinite(n)&&n>0)lens.push(n)}
        }
      }
      return {blocks,lens};
    }
    const sr=parseRunBlocks("/StyleRun");
    const paraSeg=segAfter("/ParagraphRun",["/StyleRun","/EngineDict","/ResourceDict"]);
    const jm=paraSeg.match(/\/Justification\s+(\d+)/);
    const jnum=jm?parseInt(jm[1],10):0;
    const align=jnum===1?"right":jnum===2?"center":jnum>=3?"justify":"left";
    // PSD 的 ShapeType 1 + BoxBounds 表示文本框（段落文字），必须在编辑时继续按框宽换行；
    // 之前一律当点文字导入，编辑后整段会被压成一行，调小字距时就跑到框外。
    const shapeTypeMatch=lat.match(/\/ShapeType\s+(\d+)/);
    const boxMatch=lat.match(/\/BoxBounds\s*\[\s*(-?[0-9.]+)\s+(-?[0-9.]+)\s+(-?[0-9.]+)\s+(-?[0-9.]+)\s*\]/);
    const boxText=shapeTypeMatch?parseInt(shapeTypeMatch[1],10)===1:false;
    const boxW=boxMatch?Math.max(16,parseFloat(boxMatch[3])-parseFloat(boxMatch[1])):0;
    const boxH=boxMatch?Math.max(16,parseFloat(boxMatch[4])-parseFloat(boxMatch[2])):0;
    const hasTextBox=boxText&&boxW>0&&boxH>0;
    let autoLeading=125;
    const alm=lat.match(/\/AutoLeading\s+([0-9.]+)/);
    if(alm&&alm[1]>30&&alm[1]<400)autoLeading=Math.round(alm[1]);
    // 多行文字保真：优先读取 StyleRun 里的绝对 Leading（px）并换算成字号百分比
    const leadB=sr.blocks.find(b=>(b.leading||0)>0&&(b.size||0)>0);
    if(leadB){const lp=Math.round(leadB.leading/leadB.size*1000)/10;if(lp>=55&&lp<=400)autoLeading=lp}
    const fallbackFontMatch=lat.match(/\/FontSet[\s\S]{0,4000}?\/Name\s*\(([^)]+)\)/);
    const fallbackFont=fallbackFontMatch?fallbackFontMatch[1].replace(/^\//,"").replace(/\u0000/g,"").replace(/^þÿ/,"").trim():"MicrosoftYaHei-Regular";
    const fontAt=idx=>fonts[idx]||fonts[0]||fallbackFont;
    // 图层像素尺寸与位置
    const bw=Math.max(0,r.right-r.left),bh=Math.max(0,r.bottom-r.top);
    let styleSize=sr.blocks.find(b=>b.size>0)?.size||0;
    const fm=lat.match(/\/FontSize\s+([0-9.]+)/);
    let size=styleSize||(fm?parseFloat(fm[1]):48);
    if(bh>4){
      const lines=text.split("\n").length;
      const est=lines===1?bh/0.86:bh/(lines*1.24);
      if(!size||Math.abs(est-size)>size*0.35)size=est;
    }
    size=clamp(Math.round(size*10)/10,6,4000);
    let left=r.left,top=r.top;
    if((r.right<=r.left||r.bottom<=r.top)&&ts.length>=50){
      try{const dv=new DataView(ts.buffer,ts.byteOffset,ts.byteLength),tx=dv.getFloat64(34),ty=dv.getFloat64(42);if(isFinite(tx)&&isFinite(ty)){left=tx;top=ty-0.82*size}}catch{}
    }
    // 采样原像素作为文字颜色
    let rs=0,gs=0,bs=0,cnt=0;
    const R=r.planes[0],G=r.planes[1],B=r.planes[2],A=r.planes[-1],n=R?R.length:0;
    if(R&&G&&B){const step=Math.max(1,Math.floor(n/4000));for(let k=0;k<n;k+=step){if(A&&A[k]<=32)continue;rs+=R[k];gs+=G[k];bs+=B[k];cnt++}}
    const color=cnt>0?rgbToHex(Math.round(rs/cnt),Math.round(gs/cnt),Math.round(bs/cnt)):"#000000";
    const blocks=sr.blocks.length?sr.blocks:[{font:0,size,tracking:0,baseline:0,fauxBold:false,fauxItalic:false,underline:false,strike:false,caps:"",script:""}];
    const lens=sr.lens.length?sr.lens:[text.length];
    const runs=[],used=new Map();
    let pos=0,ri=0;
    while(pos<text.length){
      const len=Math.max(1,lens[Math.min(ri,lens.length-1)]||text.length);
      const st=blocks[Math.min(ri,blocks.length-1)]||blocks[0];
      const end=Math.min(text.length,pos+len);
      const psName=fontAt(st.font);
      const resolved=resolveFontFamily(psName),fs=psdParseFontStyle(psName);
      const available=resolved.available;
      if(!used.has(psName))used.set(psName,{psName,family:resolved.family,available,layers:0});
      used.get(psName).layers++;
      const runSize=st.size>0?clamp(Math.round(st.size*10)/10,6,600):size;
      // PS 的 Tracking 单位是 1/1000 em，而网页端为像素：按当前字号换算，避免导入后一编辑就严重重叠
      const runTracking=Math.round((st.tracking||0)*runSize/1000*10)/10;
      runs.push({
        start:pos,end,font:available?resolved.family:psName,psFont:psName,
        weight:String(st.fauxBold&&Number(fs.weight)<600?700:fs.weight),size:runSize,color,
        italic:fs.italic||!!st.fauxItalic,underline:!!st.underline,strike:!!st.strike,tracking:runTracking,
        caps:st.caps||"",script:st.script||"",
        baseline:Math.round(st.baseline||0),missing:!available,resolvedFamily:resolved.family
      });
      pos=end;ri++;
    }
    const missing=[...used.values()].filter(f=>!f.available).map(f=>f.psName);
    const baseRun=runs[0]||{font:fallbackFont,weight:"400",size,color};
    return {
      migrated:true,mode:hasTextBox?"paragraph":"point",text,runs,fontDeps:[...new Set(runs.map(x=>x.font))],
      x:Math.round((left-4)*10)/10,y:Math.round((top-4)*10)/10,
      w:hasTextBox?Math.max(60,Math.round(boxW+8)):Math.max(60,Math.round(bw+16)),
      h:hasTextBox?Math.max(24,Math.round(boxH+8)):Math.max(24,Math.round(bh+12)),
      boxW:hasTextBox?boxW:undefined,boxH:hasTextBox?boxH:undefined,
      font:baseRun.font,weight:String(baseRun.weight||"400"),size:baseRun.size||size,align,color,leading:autoLeading,tracking:baseRun.tracking||0,
      warp:"none",warpBend:50,missingFonts:missing,fontUsage:[...used.values()]
    };
  }
  /* ---------- PSD 图层样式（lfx2 描述符 / lrFX 旧格式）读取 ---------- */
  function psdDescVal(raw,off,rawObject=false){
    let p=off;const dv=new DataView(raw.buffer,raw.byteOffset,raw.byteLength),u8=raw,td=new TextDecoder("utf-16be");
    const need=n=>{if(n<0||p+n>u8.length)throw Error("desc eof")};
    const u32=()=>{need(4);const v=dv.getUint32(p);p+=4;return v};
    const i32=()=>{need(4);const v=dv.getInt32(p);p+=4;return v};
    const f64=()=>{need(8);const v=dv.getFloat64(p);p+=8;return v};
    const ascii=n=>{need(n);let s="";for(let i=0;i<n;i++)s+=String.fromCharCode(u8[p+i]);p+=n;return s};
    const ustr=()=>{const n=u32();if(n>2000000)throw Error("desc str");need(n*2);const s=td.decode(u8.subarray(p,p+n*2));p+=n*2;return s};
    const key=()=>{const n=u32();if(n===0)return ascii(4).replace(/\0+$/,"").trimEnd();if(n>4096)throw Error("desc key at "+p+" n="+n);return ascii(n).replace(/\0+$/,"").trimEnd()};
    const val=()=>{
      const t=ascii(4);
      switch(t){
        case "Objc":case "GlbO":{
          ustr();const cls=key(),cnt=u32();if(cnt>200000)throw Error("desc cnt");
          const o={__class:cls};for(let i=0;i<cnt;i++){const k=key();o[k]=val()}return o;
        }
        case "VlLs":{const n=u32();if(n>200000)throw Error("desc list");const a=[];for(let i=0;i<n;i++)a.push(val());return a}
        case "doub":return f64();
        case "UntF":{ascii(4);return f64()}
        case "UnFl":{ascii(4);const n=u32();if(n>200000)throw Error("desc unfl");const a=[];for(let i=0;i<n;i++)a.push(f64());return a}
        case "TEXT":return ustr();
        case "enum":{key();return key()}
        case "long":return i32();
        case "comp":{const hi=i32(),lo=u32();return hi*4294967296+lo}
        case "bool":{need(1);const v=u8[p]!==0;p+=1;return v}
        case "tdta":case "alis":case "Pth ":{const n=u32();if(n>8000000)throw Error("desc raw");need(n);p+=n;return null}
        case "ObAr":{u32();ustr();key();const cnt=u32();const a=[];for(let i=0;i<cnt;i++)a.push(val());return a}
        case "type":case "GlbC":case "Clss":{ustr();return {__class:key()}}
        case "prop":{ustr();const cls=key(),k=key();return {__class:cls,key:k}}
        default:throw Error("desc type "+t);
      }
    };
    const rootVal=()=>{
      // lfx2 描述符块直接以对象的类名/类 ID/条目开始，不带外层 "Objc" 类型标记
      if(rawObject){
        ustr();const cls=key(),cnt=u32();if(cnt>200000)throw Error("desc cnt");
        const o={__class:cls};for(let i=0;i<cnt;i++){const k=key();o[k]=val()}return o;
      }
      return val();
    };
    return rootVal();
  }
  function psdFxHex(c){
    if(!c||typeof c!=="object")return null;
    const r=Number(c.Rd??c.R??0),g=Number(c.Grn??c.G??0),b=Number(c.Bl??c.B??0);
    if(![r,g,b].every(Number.isFinite))return null;
    const h=v=>Math.max(0,Math.round(v)).toString(16).padStart(2,"0");
    return "#"+h(r)+h(g)+h(b);
  }
  function psdFxGradient(g){
    if(!g||typeof g!=="object")return null;
    const cs=(Array.isArray(g.Clrs)?g.Clrs:[]).map(c=>({pos:clamp(Number(c?.Lctn??0)/4096*100,0,100),color:psdFxHex(c?.Clr)||"#000000"})).sort((a,b)=>a.pos-b.pos);
    const ts=(Array.isArray(g.Trns)?g.Trns:[]).map(t=>({pos:clamp(Number(t?.Lctn??0)/4096*100,0,100),op:clamp(Number(t?.Opct??100),0,100)})).sort((a,b)=>a.pos-b.pos);
    if(!cs.length)return null;
    const interp=(arr,pos,key,def)=>{if(!arr.length)return def;if(pos<=arr[0].pos)return arr[0][key];if(pos>=arr.at(-1).pos)return arr.at(-1)[key];let i=0;while(i<arr.length-1&&arr[i+1].pos<pos)i++;const a=arr[i],b=arr[i+1],t=b.pos===a.pos?0:(pos-a.pos)/(b.pos-a.pos);return a[key]+(b[key]-a[key])*t};
    const hexIn=(c1,c2,t)=>{const h=s=>[1,3,5].map(i=>parseInt(s.slice(i,i+2),16));const a=h(c1),b=h(c2);return "#"+a.map((v,i)=>Math.round(v+(b[i]-v)*t).toString(16).padStart(2,"0")).join("")};
    const stops=cs.map(s=>({pos:s.pos,color:s.color,op:Math.round(interp(ts,s.pos,"op",100))}));
    return {stops,c1:cs[0].color,c2:cs.at(-1).color};
  }
  const DEFAULT_PSD_LIGHT_ANGLE=120;
  // 最近打开的 PSD 图像资源段原始字节（含全局光 1037、分辨率 1005、VersionInfo 1057 等），导出时原样写回，避免 Photoshop 丢失全局光角度或提示更新文字图层
  let psdImageResourcesRaw=null;
  function psdMapFx(root,psdGlobalLightAngle){
    if(!root||typeof root!=="object")return null;
    if(root.masterFXSwitch===false)return null;
    const fx=defaultFX(),gs=ms=>ms.flatMap(m=>Array.isArray(m)?m:m?[m]:[]).filter(o=>o&&typeof o==="object"&&o.enab!==false&&o.present!==false);
    // 效果面板的「缩放」：缩放投影/发光的大小与距离（百分比）
    const fxScale=clamp(Number(root.Scl??root.scale??100),10,400)/100;
    // 「使用全局光」时真实角度来自图像资源 1037，描述符里的 lagl 只是占位值
    const psdShCanvasAng=d=>{
      const psAng=d.uglg===true?psdGlobalLightAngle:Number(d.lagl??d.Angl??120);
      return ((180-psAng)%360+360)%360;
    };
    // 阴影（支持单效果与 Multi 列表）
    const shadows=gs([root.dropShadowMulti,root.DrSh]);
    if(shadows.length){
      fx.dropShadows=shadows.map(d=>({...defaultDropShadow(),on:true,
        color:psdFxHex(d.Clr)||"#000000",
        opacity:clamp(Number(d.Opct??75),0,100),blendMode:psdFxBlend(d.Md,"multiply"),
        angle:psdShCanvasAng(d),
        dist:Math.max(0,Number(d.Dstn??5)*fxScale),spread:clamp(Number(d.Ckmt??0),0,100),
        size:Math.max(0,Number(d.blur??8)*fxScale)}));
      fx.dropShadow=fx.dropShadows[0];
    }
    const inners=gs([root.innerShadowMulti,root.IrSh]);
    if(inners.length){
      const d=inners[0];
      fx.innerShadow={...defaultFX().innerShadow,on:true,color:psdFxHex(d.Clr)||"#000000",opacity:clamp(Number(d.Opct??75),0,100),blendMode:psdFxBlend(d.Md,"multiply"),
        angle:psdShCanvasAng(d),dist:Math.max(0,Number(d.Dstn??5)*fxScale),spread:clamp(Number(d.Ckmt??0),0,100),size:Math.max(0,Number(d.blur??8)*fxScale)};
    }
    const outer=gs([root.OrGl])[0];
    if(outer){
      fx.outerGlow={...defaultFX().outerGlow,on:true,
        color:psdFxHex(outer.Clr)||psdFxGradient(outer.Grad)?.c1||"#ffffff",
        opacity:clamp(Number(outer.Opct??75),0,100),spread:clamp(Number(outer.Ckmt??0),0,100),size:Math.max(0,Number(outer.blur??8)*fxScale),blendMode:psdFxBlend(outer.Md,"screen")};
    }
    const inner=gs([root.IrGl])[0];
    if(inner){
      fx.innerGlow={...defaultFX().innerGlow,on:true,
        color:psdFxHex(inner.Clr)||psdFxGradient(inner.Grad)?.c1||"#ffffff",
        opacity:clamp(Number(inner.Opct??75),0,100),spread:clamp(Number(inner.Ckmt??0),0,100),size:Math.max(0,Number(inner.blur??8)*fxScale),blendMode:psdFxBlend(inner.Md,"screen")};
    }
    const solids=gs([root.solidFillMulti,root.SoFi]);
    if(solids.length){
      const s=solids[0];
      fx.colorOverlay={on:true,color:psdFxHex(s.Clr)||"#000000",opacity:clamp(Number(s.Opct??100),0,100)};
    }
    const grads=gs([root.gradientFillMulti,root.GrFl]);
    if(grads.length){
      const g=grads[0],pg=psdFxGradient(g.Grad);
      if(pg){
        const of=g.Ofst&&typeof g.Ofst==="object"?g.Ofst:{};
        fx.gradOverlay={...defaultFX().gradOverlay,on:true,stops:pg.stops,c1:pg.c1,c2:pg.c2,
          angle:((360-Number(g.Angl??90))%360+360)%360,reverse:!!g.Rvrs,
          align:g.Algn!==false,
          offsetX:clamp(Number(of.Hrzn??0),-100,100),offsetY:clamp(Number(of.Vrtc??0),-100,100),
          scale:clamp(Number(g.Scl??100)*fxScale,10,200),opacity:clamp(Number(g.Opct??100),0,100)};
      }
    }
    const strokes=gs([root.frameFXMulti,root.FrFX]);
    if(strokes.length){
      const s=strokes[0];
      const pos=({OutF:"outside",InsF:"inside",CtrF:"center"})[s.Styl]||"outside";
      let color=psdFxHex(s.Clr)||psdFxGradient(s.Grad)?.c1||"#ffffff";
      fx.strokes=[{...defaultStroke(),on:true,size:Math.max(0,Number(s.Sz??s.size??3)),pos,color,opacity:clamp(Number(s.Opct??100),0,100)}];
      fx.stroke=fx.strokes[0];
    }
    return hasAnyFX(fx)?fx:null;
  }
  function psdParseLfx2(raw,lightAngle=DEFAULT_PSD_LIGHT_ANGLE){
    if(!raw||raw.length<12)return null;
    const dv=new DataView(raw.buffer,raw.byteOffset,raw.byteLength);
    const ver=dv.getUint32(0),dv2=dv.getUint32(4);
    if(ver>1||dv2>16)return null;
    return psdMapFx(psdDescVal(raw,8,true),lightAngle);
  }
  function psdParseLrFx(raw){
    if(!raw||raw.length<4)return null;
    const dv=new DataView(raw.buffer,raw.byteOffset,raw.byteLength),u8=raw;
    const color=(p)=>{const id=dv.getUint16(p);let r=0,g=0,b=0;if(id===0){r=dv.getUint16(p+2)>>8;g=dv.getUint16(p+4)>>8;b=dv.getUint16(p+6)>>8}return {hex:"#"+[r,g,b].map(v=>Math.max(0,Math.min(255,v)).toString(16).padStart(2,"0")).join(""),next:p+10}};
    const fx=defaultFX();let p=4;const count=dv.getUint16(2);
    for(let i=0;i<count&&p+12<=raw.length;i++){
      const sig=String.fromCharCode(u8[p],u8[p+1],u8[p+2],u8[p+3]),typ=String.fromCharCode(u8[p+4],u8[p+5],u8[p+6],u8[p+7]),len=dv.getUint32(p+8);p+=12;
      const end=Math.min(raw.length,p+len);
      if(sig==="8BIM"){
        if((typ==="dsdw"||typ==="isdw")&&len>=50){
          const blur=dv.getUint32(p+4)/65536,intensity=dv.getUint32(p+8),angle=dv.getInt32(p+12)/65536,distance=dv.getUint32(p+16)/65536;
          const col=color(p+20),enabled=u8[p+38],opacity=u8[p+40];
          if(enabled&&opacity){
            const sh={...defaultDropShadow(),on:true,color:col.hex,opacity:clamp(opacity/255*100,0,100),angle:((180-angle)%360+360)%360,dist:distance,spread:clamp(intensity,0,100),size:blur};
            if(typ==="dsdw"){fx.dropShadows=[sh];fx.dropShadow=sh}else fx.innerShadow={...defaultFX().innerShadow,on:true,color:col.hex,opacity:sh.opacity,angle:sh.angle,dist:sh.dist,size:sh.size};
          }
        }else if((typ==="oglw"||typ==="iglw")&&len>=36){
          const blur=dv.getUint32(p+4)/65536,col=color(p+12),enabled=u8[p+30],opacity=u8[p+31];
          if(enabled&&opacity){const o={on:true,color:col.hex,opacity:clamp(opacity/255*100,0,100),size:blur};if(typ==="oglw")fx.outerGlow={...defaultFX().outerGlow,...o};else fx.innerGlow={...defaultFX().innerGlow,...o}}
        }else if(typ==="sofi"&&len>=22){
          const col=color(p+12),opacity=u8[p+22],enabled=u8[p+23];
          if(enabled&&opacity)fx.colorOverlay={on:true,color:col.hex,opacity:clamp(opacity/255*100,0,100)};
        }
      }
      p=end+(len%2?1:0);
    }
    return hasAnyFX(fx)?fx:null;
  }
  function psdBuildLfx2Payload(fx){
    if(!fx||!hasAnyFX(fx))return null;
    const U32=v=>{const b=new Uint8Array(4);new DataView(b.buffer).setUint32(0,v>>>0);return b};
    const F64=v=>{const b=new Uint8Array(8);new DataView(b.buffer).setFloat64(0,Number(v)||0);return b};
    const ASC=s=>{const b=new Uint8Array(s.length);for(let i=0;i<s.length;i++)b[i]=s.charCodeAt(i)&255;return b};
    const cat=(...arrs)=>{let n=0;for(const a of arrs)n+=a.length;const o=new Uint8Array(n);let p=0;for(const a of arrs){o.set(a,p);p+=a.length}return o};
    const key=k=>{const a=ASC(k);return k.length===4?cat(U32(0),a):cat(U32(a.length),a)};
    const ustr=s=>{const cp=[];for(const ch of String(s)){const c=ch.charCodeAt(0);cp.push(c>>8,c&255)}return cat(U32(String(s).length),new Uint8Array(cp))};
    const val=(t,b)=>cat(ASC(t),b);
    const dbl=v=>val("doub",F64(v)),unt=(u,v)=>val("UntF",cat(ASC(u),F64(v)));
    const bool=v=>val("bool",new Uint8Array([v?1:0])),long=v=>val("long",U32(v));
    const enm=(typ,v)=>val("enum",cat(key(typ),key(v)));
    const txt=v=>val("TEXT",ustr(v));
    const obj=(cls,items)=>val("Objc",cat(ustr(""),key(cls),U32(items.length),...items.map(([k,v])=>cat(key(k),v))));
    const list=vals=>val("VlLs",cat(U32(vals.length),...vals));
    const rgb=h=>{h=String(h||"#000000").replace("#","");if(h.length===3)h=h.split("").map(c=>c+c).join("");return [parseInt(h.slice(0,2),16)||0,parseInt(h.slice(2,4),16)||0,parseInt(h.slice(4,6),16)||0]};
    const colorObj=h=>{const [r,g,b]=rgb(h);return obj("RGBC",[["Rd  ",dbl(r)],["Grn ",dbl(g)],["Bl  ",dbl(b)]])};
    const gradObj=g=>{
      const stops=(Array.isArray(g.stops)&&g.stops.length>=2?g.stops:[{pos:0,color:g.c1||"#3074ef",op:100},{pos:100,color:g.c2||"#57d4ff",op:100}]).slice().sort((a,b)=>a.pos-b.pos);
      return obj("Grdn",[
        ["Nm  ",txt("Custom")],["GrdF",enm("GrdF","CstS")],["Intr",dbl(4096)],
        ["Clrs",list(stops.map(s=>obj("Clry",[["Clr ",colorObj(s.color)],["Type",enm("Clry","UsrS")],["Lctn",long(Math.round(clamp(s.pos,0,100)/100*4096))],["Mdpn",long(50)]])))],
        ["Trns",list(stops.map(s=>obj("TrnS",[["Nm  ",txt("")],["Opct",unt("#Prc",s.op??100)],["Lctn",long(Math.round(clamp(s.pos,0,100)/100*4096))],["Mdpn",long(50)]])))]
      ]);
    };
    const psAngShadow=a=>((180-Number(a)||0)%360+360)%360;
    const blnKey=m=>m==="multiply"?"Mltp":m==="screen"?"Scrn":m==="overlay"?"Ovrl":m==="darken"?"Drkn":m==="lighten"?"Lite":m==="color-dodge"?"Div ":"Nrml";
    const psAngGrad=a=>((360-Number(a)||0)%360+360)%360;
    const lineContour=()=>obj("ShpC",[["Nm  ",txt("线性")],["Crv ",list([obj("CrPt",[["Hrzn",dbl(0)],["Vrtc",dbl(0)]]),obj("CrPt",[["Hrzn",dbl(255)],["Vrtc",dbl(255)]])])]]);
    const items=[["Scl ",unt("#Prc",100)],["masterFXSwitch",bool(true)]];
    const strokes=(fx.strokes||[]).filter(s=>s&&s.on);
    if(strokes.length){
      const s=strokes[0],posMap={outside:"OutF",inside:"InsF",center:"CtrF"};
      const stObj=obj("FrFX",[
        ["enab",bool(true)],["present",bool(true)],["showInDialog",bool(true)],
        ["Styl",enm("FStl",posMap[s.pos]||"OutF")],["PntT",enm("FrFl","SClr")],["Md  ",enm("BlnM","Nrml")],
        ["Opct",unt("#Prc",clamp(Number(s.opacity??100),0,100))],
        ["Sz  ",unt("#Pxl",Math.max(0,Number(s.size)||0))],
        ["Clr ",colorObj(s.color)]
      ]);
      items.push(["FrFX",stObj]);
    }
    const shadows=(fx.dropShadows||[]).filter(d=>d&&d.on);
    if(shadows.length){
      const one=d=>obj("DrSh",[["enab",bool(true)],["present",bool(true)],["showInDialog",bool(true)],["Md  ",enm("BlnM",blnKey(d.blendMode))],
        ["Clr ",colorObj(d.color)],["Opct",unt("#Prc",clamp(Number(d.opacity??100),0,100))],["uglg",bool(false)],
        ["lagl",unt("#Ang",psAngShadow(d.angle))],["Dstn",unt("#Pxl",Number(d.dist)||0)],["Ckmt",unt("#Pxl",Math.max(0,Number(d.spread)||0))],["blur",unt("#Pxl",Math.max(0,Number(d.size)||0))],["Nose",unt("#Prc",0)],["AntA",bool(true)],["TrnS",lineContour()],["layerConceals",bool(true)]]);
      if(shadows.length===1)items.push(["DrSh",one(shadows[0])]);else items.push(["dropShadowMulti",list(shadows.map(one))]);
    }
    const pushFx=(k,cls,arr)=>items.push([k,obj(cls,arr)]);
    if(fx.innerShadow?.on){
      const d=fx.innerShadow;
      pushFx("IrSh","IrSh",[
        ["enab",bool(true)],["present",bool(true)],["showInDialog",bool(true)],["Md  ",enm("BlnM",blnKey(d.blendMode||"multiply"))],
        ["Clr ",colorObj(d.color)],["Opct",unt("#Prc",clamp(Number(d.opacity??100),0,100))],["uglg",bool(false)],
        ["lagl",unt("#Ang",psAngShadow(d.angle))],["Dstn",unt("#Pxl",Number(d.dist)||0)],["Ckmt",unt("#Pxl",Math.max(0,Number(d.spread)||0))],
        ["blur",unt("#Pxl",Math.max(0,Number(d.size)||0))],["Nose",unt("#Prc",0)]
      ]);
    }
    if(fx.outerGlow?.on){
      const g=fx.outerGlow;
      pushFx("OrGl","OrGl",[
        ["enab",bool(true)],["present",bool(true)],["showInDialog",bool(true)],["Md  ",enm("BlnM",blnKey(g.blendMode||"screen"))],
        ["Clr ",colorObj(g.color)],["Opct",unt("#Prc",clamp(Number(g.opacity??100),0,100))],["Ckmt",unt("#Pxl",Math.max(0,Number(g.spread)||0))],
        ["blur",unt("#Pxl",Math.max(0,Number(g.size)||0))],["Nose",unt("#Prc",0)]
      ]);
    }
    if(fx.innerGlow?.on){
      const g=fx.innerGlow;
      pushFx("IrGl","IrGl",[
        ["enab",bool(true)],["present",bool(true)],["showInDialog",bool(true)],["Md  ",enm("BlnM",blnKey(g.blendMode||"screen"))],
        ["Clr ",colorObj(g.color)],["Opct",unt("#Prc",clamp(Number(g.opacity??100),0,100))],["Ckmt",unt("#Pxl",Math.max(0,Number(g.spread)||0))],
        ["blur",unt("#Pxl",Math.max(0,Number(g.size)||0))],["Nose",unt("#Prc",0)],["glwS",enm("GlwS","SrcE")]
      ]);
    }
    if(fx.colorOverlay?.on){
      const o=fx.colorOverlay;
      pushFx("SoFi","SoFi",[
        ["enab",bool(true)],["present",bool(true)],["showInDialog",bool(true)],["Md  ",enm("BlnM","Nrml")],
        ["Opct",unt("#Prc",clamp(Number(o.opacity??100),0,100))],["Clr ",colorObj(o.color)]
      ]);
    }
    if(fx.gradOverlay?.on){
      const g=fx.gradOverlay;
      pushFx("GrFl","GrFl",[
        ["enab",bool(true)],["present",bool(true)],["showInDialog",bool(true)],["Md  ",enm("BlnM","Nrml")],
        ["Opct",unt("#Prc",clamp(Number(g.opacity??100),0,100))],["Grad",gradObj(g)],
        ["Angl",unt("#Ang",psAngGrad(g.angle))],["Type",enm("GrdT","Lnr ")],["Rvrs",bool(!!g.reverse)],
        ["Dthr",bool(false)],["Algn",bool(g.align!==false)],["Scl ",unt("#Prc",clamp(Number(g.scale??100),10,200))],
        ["Ofst",obj("Pnt ",[["Hrzn",unt("#Prc",clamp(Number(g.offsetX??0),-100,100))],["Vrtc",unt("#Prc",clamp(Number(g.offsetY??0),-100,100))]])]
      ]);
    }
    if(items.length<=2)return null;
    // lfx2 使用 Unicode 描述符：version + data_version(16) + classID "null" + items
    const body=cat(ustr(""),key("null"),U32(items.length),...items.map(([k,v])=>cat(key(k),v)));
    return cat(U32(0),U32(16),body);
  }
  function parsePSD(ab){
    const dv=new DataView(ab),u8b=new Uint8Array(ab);let p=0;
    const U8=()=>dv.getUint8(p++),U16=()=>{const v=dv.getUint16(p);p+=2;return v},
      I16=()=>{const v=dv.getInt16(p);p+=2;return v},U32=()=>{const v=dv.getUint32(p);p+=4;return v},
      I32=()=>{const v=dv.getInt32(p);p+=4;return v},
      readSig=()=>{const s=String.fromCharCode(u8b[p],u8b[p+1],u8b[p+2],u8b[p+3]);p+=4;return s};
    if(readSig()!=="8BPS")throw Error("不是有效的 PSD 文件");
    if(U16()!==1)throw Error("仅支持 PSD v1（PSB 暂不支持）");
    p+=6;const channels=U16(),h=U32(),w=U32(),depth=U16(),mode=U16();
    if(depth!==8)throw Error(depth===16?"暂不支持 16-bit PSD，请在 Photoshop 中另存为「8 位/通道」后重试":"仅支持 8-bit 色深");
    if(mode!==3)throw Error("仅支持 RGB 彩色模式（灰度 / CMYK 请在 Photoshop 中转换后打开）");
    if(w<1||h<1||w>16384||h>16384)throw Error("PSD 尺寸超出范围（最大 16384）");
    const cmLen=U32();p+=cmLen;
    if(p+4>ab.byteLength)throw Error("PSD 文件不完整");
    const irLen=U32();
    let psdGlobalLightAngle=DEFAULT_PSD_LIGHT_ANGLE,imageResourcesRaw=null;
    try{
      const irEnd=Math.min(ab.byteLength,p+irLen);let q=p;
      // 整段图像资源原样留存（1037 全局光 / 1005 分辨率 / 1049 高度 / 1057 VersionInfo 等），导出时写回以免 Photoshop 丢失或提示更新
      if(p<irEnd)imageResourcesRaw=u8b.slice(p,irEnd);
      while(q+12<=irEnd){
        const sg=String.fromCharCode(u8b[q],u8b[q+1],u8b[q+2],u8b[q+3]);q+=4;
        if(sg!=="8BIM"&&sg!=="MeSa")break;
        const rid=(u8b[q]<<8)|u8b[q+1];q+=2;
        const nl=u8b[q];q+=1+nl;if((1+nl)%2)q++;
        if(q+4>irEnd)break;
        const sz=((u8b[q]<<24)|(u8b[q+1]<<16)|(u8b[q+2]<<8)|u8b[q+3])>>>0;q+=4;
        // 图像资源 1037 = 全局光角度（使用全局光的投影/内阴影真实角度；4 字节大端整数）
        if(rid===1037&&sz>=4&&q+4<=irEnd)psdGlobalLightAngle=((u8b[q]<<24)|(u8b[q+1]<<16)|(u8b[q+2]<<8)|u8b[q+3])>>>0;
        q+=sz+(sz%2);
      }
    }catch{}
    p+=irLen;
    if(p+4>ab.byteLength)throw Error("PSD 文件不完整");
    const lmLen=U32(),lmEnd=Math.min(ab.byteLength,p+lmLen);
    let liPos=-1;
    if(lmLen>=4&&p+4<=lmEnd){const liLen=U32();if(liLen>0&&liLen<=lmLen-4)liPos=p;p+=Math.max(0,Math.min(liLen,lmEnd-p))}
    const records=[];
    if(liPos>=0){
      p=liPos;const count=Math.abs(I16());
      for(let i=0;i<count;i++){
        if(p+20>ab.byteLength)throw Error("PSD 图层数据不完整");
        const top=I32(),left=I32(),bottom=I32(),right=I32(),nch=U16(),chs=[];
        for(let c=0;c<nch;c++)chs.push({id:I16(),len:U32()});
        readSig();const blend=readSig();const opacity=U8(),clipping=U8(),flags=U8();U8();
        const extraLen=U32(),extraEnd=Math.min(lmEnd,ab.byteLength,p+extraLen);
        const blank=()=>({top,left,bottom,right,chs,blend,opacity,clipping,flags,name:"",section:0,tysh:null,mask:null,locks:0,fillOp:255,label:0,lfxRaw:null,lrFxRaw:null});
        if(p+4>extraEnd){p=extraEnd;records.push(blank());continue}
        const maskLen=U32(),maskStart=p;let mask=null;
        if(maskLen>=18&&maskStart+18<=extraEnd){
          const mTop=I32(),mLeft=I32(),mBottom=I32(),mRight=I32(),mDefault=U8(),mFlags=U8();
          mask={top:mTop,left:mLeft,bottom:mBottom,right:mRight,defaultColor:mDefault,flags:mFlags,w:Math.max(0,mRight-mLeft),h:Math.max(0,mBottom-mTop)};
        }
        p=maskStart+maskLen;
        if(p+4>extraEnd){p=extraEnd;records.push({...blank(),mask});continue}
        const brLen=U32();p+=brLen;
        if(p>=extraEnd){p=extraEnd;records.push({...blank(),mask});continue}
        const nmLen=U8();let name="";for(let k=0;k<nmLen&&p<extraEnd;k++)name+=String.fromCharCode(U8());
        p+=(4-((1+nmLen)%4))%4;
        let section=0,sectionBlend="",tysh=null,locks=0,fillOp=255,label=0,lfxRaw=null,lrFxRaw=null;const rawBlocks=[];
        while(p+12<=extraEnd){
          const bStart=p;
          const sg=readSig(),key=readSig(),len=U32(),start=p;
          if(sg!=="8BIM"&&sg!=="8B64")break;
          const bEnd=Math.min(extraEnd,start+len+(len%2));
          rawBlocks.push({key,sig:sg,bytes:u8b.slice(bStart,bEnd)});
          if(key==="luni"){const nc=Math.min(U32(),Math.max(0,(len-4)>>1));let s="";for(let k=0;k<nc&&p+2<=start+len;k++)s+=String.fromCharCode(U16());if(s)name=s}
          else if((key==="lsct"||key==="lsdk")&&len>=4&&start+len<=extraEnd){
            section=U32();
            // 旧文件只有分隔符类型。带 8BIM 的扩展块单独指定组的混合模式。
            if(len>=12&&readSig()==="8BIM")sectionBlend=readSig();
          }
          else if(key==="TySh"){tysh=u8b.slice(start,Math.min(ab.byteLength,start+len))}
          else if(key==="lfx2"||key==="lmfx"||key==="lfxs"){const b=u8b.slice(start,Math.min(ab.byteLength,start+len));if(!lfxRaw||key==="lfx2")lfxRaw=b}
          else if(key==="lrFX"){lrFxRaw=u8b.slice(start,Math.min(ab.byteLength,start+len))}
          else if(key==="lspf"&&len>=4){locks=new DataView(ab,start,4).getUint32(0)}
          else if(key==="iOpa"&&len>=1){fillOp=u8b[start]}
          else if(key==="lclr"&&len>=2){label=(u8b[start]<<8)|u8b[start+1]}
          p=start+len+(len%2);
        }
        p=extraEnd;
        records.push({top,left,bottom,right,chs,blend,opacity,clipping,flags,name,section,sectionBlend,tysh,mask,locks,fillOp,label,lfxRaw,lrFxRaw,rawBlocks});
      }
      for(const r of records){
        const lw=Math.max(1,r.right-r.left),lh=Math.max(1,r.bottom-r.top),planes={};
        let maskPlane=null;r.rawChs=[];
        for(const ch of r.chs){
          const startP=p,endP=Math.min(ab.byteLength,startP+ch.len);
          if(p<endP)r.rawChs.push({id:ch.id,data:u8b.slice(startP,endP)});
          if(ch.len<=0){p=startP+ch.len;continue}
          if(p+2>endP){p=endP;continue}
          const comp=U16();
          const wantPixel=r.right>r.left&&r.bottom>r.top&&(ch.id===-1||ch.id===0||ch.id===1||ch.id===2);
          const wantMask=ch.id===-2&&r.mask&&r.mask.w>0&&r.mask.h>0;
          if(wantPixel||wantMask){
            const mw=wantMask?r.mask.w:lw,mh=wantMask?r.mask.h:lh;
            const plane=wantPixel&&ch.id===-1?new Uint8Array(mw*mh).fill(255):new Uint8Array(mw*mh);
            if(comp===0){
              for(let k=0;k<plane.length&&p<endP;k++)plane[k]=u8b[p++];
            }else if(comp===1){
              if(p+2*mh>endP)throw Error("PSD 图层通道数据破损");
              const rowCounts=[];for(let y=0;y<mh;y++)rowCounts.push(U16());
              const rowBuf=new Uint8Array(mw);
              for(let y=0;y<mh;y++){
                const rs=Math.min(p,endP),re=Math.min(endP,rs+rowCounts[y]);rowBuf.fill(0);
                unpackBitsPSD(u8b,rs,re,rowBuf);p=Math.min(endP,rs+rowCounts[y]);
                plane.set(rowBuf,y*mw);
              }
            }else throw Error("暂不支持 ZIP 压缩的 PSD 图层，请另存为无压缩 / RLE");
            if(wantMask)maskPlane=plane;else planes[ch.id]=plane;
          }
          p=endP;
        }
        r.planes=planes;r.lw=lw;r.lh=lh;r.maskPlane=maskPlane;
      }
      for(const r of records){
        if(r.tysh){try{r.textData=psdParseTySh(r.tysh,r)}catch{r.textData=null}}
        if(r.lfxRaw){try{r.fx=psdParseLfx2(r.lfxRaw,psdGlobalLightAngle)}catch{r.fx=null}}
        if(!r.fx&&r.lrFxRaw){try{r.fx=psdParseLrFx(r.lrFxRaw)}catch{r.fx=null}}
      }
    }
    const blendMap={norm:"source-over",mul:"multiply",scrn:"screen",over:"overlay",dark:"darken",lite:"lighten",diff:"difference",sLit:"soft-light",hLit:"hard-light",lLit:"linear-light",vLit:"vivid-light",pLit:"pin-light",div:"color-dodge",idiv:"color-burn",lDd:"lighter",lddg:"lighter",smud:"color",fsub:"color",fdiv:"color",hue:"hue",sat:"saturation",colr:"color",lum:"luminosity"};
    const LABEL_COLORS={1:"#e5484d",2:"#f76b15",3:"#f5c518",4:"#30a46c",5:"#3e8bed",6:"#8e4ec6",7:"#8b8d98"};
    const outLayers=[];let folderSeq=100000,groupSeq=0;const stack=[];
    const usable=records.filter(r=>r.section||(r.planes&&r.right>r.left&&r.bottom>r.top));
    // PSD 图层记录按「自底向上」存储，直接正序遍历即可还原 Photoshop 图层顺序
    for(const r of usable){
      if(r.section===3){stack.push({id:++folderSeq});continue}
      if(r.section===1||r.section===2){
        const ctx=stack.length?stack.pop():{id:++folderSeq};
        const key=(r.sectionBlend||r.blend).trim(),blend=key==="pass"?"pass-through":blendMap[key]||"source-over";
        outLayers.push({isFolder:true,id:ctx.id,name:r.name||("组 "+(++groupSeq)),folded:r.section===2,folderId:stack.length?stack.at(-1).id:0,visible:!(r.flags&2),opacity:Math.round(r.opacity/255*100),rawOpacity:r.opacity,blend,colorLabel:LABEL_COLORS[r.label]||"",canvas:null});
        continue;
      }
      // Preserve the layer's local coordinates. A 27 × 30 label should not cost
      // a full poster's worth of pixel storage just because it lives near the bottom.
      const tight=layerPixels.worthwhile(w,h,usable.length)&&!r.maskPlane;
      const x=tight?Math.max(0,r.left):0,y=tight?Math.max(0,r.top):0;
      const cw=tight?Math.max(1,Math.min(w,r.right)-x):w,ch=tight?Math.max(1,Math.min(h,r.bottom)-y):h;
      const canvas=makeCanvas(cw,ch),c=canvas.getContext("2d"),img=c.createImageData(r.lw,r.lh),dd=img.data;
      const R=r.planes[0]||new Uint8Array(r.lw*r.lh),G=r.planes[1]||R,B=r.planes[2]||R,A=r.planes[-1]||new Uint8Array(r.lw*r.lh).fill(255);
      for(let k=0;k<r.lw*r.lh;k++){dd[k*4]=R[k];dd[k*4+1]=G[k];dd[k*4+2]=B[k];dd[k*4+3]=A[k]}
      c.putImageData(img,r.left-x,r.top-y);
      const patch=tight?layerPixels.patch(canvas,x,y,w,h):null;
      if(patch&&cw===r.lw&&ch===r.lh)layerPixels.measureAlpha(canvas,A);
      r.planes=null;
      let maskCanvas=null;
      if(r.maskPlane&&r.mask){
        maskCanvas=makeCanvas(w,h);const mc=maskCanvas.getContext("2d"),mi=mc.createImageData(r.mask.w,r.mask.h),md=mi.data;
        for(let k=0;k<r.mask.w*r.mask.h;k++){md[k*4]=255;md[k*4+1]=255;md[k*4+2]=255;md[k*4+3]=r.maskPlane[k]}
        try{mc.putImageData(mi,r.mask.left,r.mask.top)}catch{maskCanvas=null}
      }
      outLayers.push({
        name:r.name||("图层 "+(outLayers.length+1)),canvas,patch,
        opacity:Math.round(r.opacity/255*100),blend:blendMap[r.blend.trim()]||"source-over",visible:!(r.flags&2),
        clipped:!!r.clipping,folderId:stack.length?stack.at(-1).id:0,
        alphaLock:!!(r.locks&1),pixelLock:!!(r.locks&2),lockPos:!!(r.locks&4),
        colorLabel:LABEL_COLORS[r.label]||"",mask:maskCanvas,
        fillOpacity:Math.round(r.fillOp/255*100),
        textData:r.textData||null,fx:r.fx||null,
        rawTysh:r.tysh||null,rawLfx2:r.lfxRaw||null,rawLrFx:r.lrFxRaw||null,
        rawRect:{left:r.left,top:r.top,w:r.lw,h:r.lh},
        rawBlocks:r.rawBlocks||[],rawChs:r.rawChs||[],rawFlags:r.flags,rawLocks:r.locks||0,rawFillOp:r.fillOp,rawLabel:r.label
      });
    }
    if(!outLayers.length){
      p=lmEnd;if(p+2>ab.byteLength)throw Error("PSD 缺少合成图数据");
      const comp=U16(),total=w*h,planes=Array.from({length:Math.min(4,Math.max(3,channels))},()=>new Uint8Array(total));
      if(comp===0){
        if(p+channels*total>ab.byteLength)throw Error("PSD 合成图数据不完整");
        for(let c=0;c<channels&&c<planes.length;c++)for(let k=0;k<total;k++)planes[c][k]=u8b[p++];
      }else if(comp===1){
        if(p+2*channels*h>ab.byteLength)throw Error("PSD 合成图数据不完整");
        const counts=[];for(let c=0;c<channels;c++)for(let y=0;y<h;y++)counts.push(U16());
        let ci=0;
        for(let c=0;c<channels;c++){
          const rowBuf=new Uint8Array(w);
          for(let y=0;y<h;y++){
            const cnt=counts[ci++]||0,rs=p;unpackBitsPSD(u8b,rs,rs+cnt,rowBuf);p=rs+cnt;
            if(c<planes.length)planes[c].set(rowBuf,y*w);
          }
        }
      }else throw Error("暂不支持该 PSD 图像压缩方式");
      const canvas=makeCanvas(w,h),c=canvas.getContext("2d"),img=c.createImageData(w,h),dd=img.data;
      const alpha=channels>=4?planes[3]:null;
      for(let k=0;k<total;k++){dd[k*4]=planes[0][k];dd[k*4+1]=planes[1][k];dd[k*4+2]=planes[2][k];dd[k*4+3]=alpha?alpha[k]:255}
      c.putImageData(img,0,0);outLayers.push({name:"背景",canvas,opacity:100,blend:"source-over",visible:true});
    }
    return {w,h,layers:outLayers,imageResourcesRaw};
  }
  /* ---------- PSD 分层导出（自底向上顺序、图层组、蒙版、锁定、剪贴、填充不透明度与透明合成图） ---------- */
  function exportPSD(opts={}){
    if(!docs.length)return;
    commitTransform();commitTextEdit();render();
    // PSD 导出要求毛玻璃图层必须是普通样式：导出前自动把仍在用实时背景模糊的图层转换为「底图 + 矩形 + 剪贴的高斯模糊副本」
    const liveGlass=layers.filter(l=>!l.isFolder&&!l.adjustment&&l.fx?.backdropBlur?.on);
    let autoConverted=0;
    for(const g of liveGlass){if(materializeGlassLayer(g,{silent:true}))autoConverted++}
    if(autoConverted){commitTransform();commitTextEdit();render()}
    const w=W,h=H,total=w*h;
    const pixLayers=layers.filter(l=>!l.isFolder&&!l.adjustment);
    if(!pixLayers.length){toast("没有可导出的像素图层");return}
    const U16=v=>{const b=new Uint8Array(2);new DataView(b.buffer).setUint16(0,v);return b};
    const I16=v=>{const b=new Uint8Array(2);new DataView(b.buffer).setInt16(0,v);return b};
    const U32=v=>{const b=new Uint8Array(4);new DataView(b.buffer).setUint32(0,v);return b};
    const I32=v=>{const b=new Uint8Array(4);new DataView(b.buffer).setInt32(0,v);return b};
    const ASC=s=>{const b=new Uint8Array(s.length);for(let i=0;i<s.length;i++)b[i]=s.charCodeAt(i)&255;return b};
    const blendKey={"source-over":"norm","pass-through":"pass",multiply:"mul ",screen:"scrn",overlay:"over",darken:"dark",lighten:"lite",difference:"diff","soft-light":"sLit","hard-light":"hLit","linear-light":"lLit","vivid-light":"vLit","pin-light":"pLit","color-dodge":"div ","color-burn":"idiv",lighter:"lddg",hue:"hue ",saturation:"sat ",color:"colr",luminosity:"lum "};
    const labelIdx={"#e5484d":1,"#f76b15":2,"#f5c518":3,"#30a46c":4,"#3e8bed":5,"#8e4ec6":6,"#8b8d98":7};
    // 与 Photoshop/ag-psd 一致：Pascal 名称只用可打印 ASCII（非 ASCII 用 ? 占位），完整名称交给 luni（UTF-16BE 且块长按 4 字节补齐并计入长度）
    const pascalBlock=name=>{
      let nm="";for(const ch of String(name||"图层")){const c=ch.codePointAt(0);nm+=c>=32&&c<=126?ch:"?"}
      const nmB=ASC(nm.slice(0,255));
      return [new Uint8Array([nmB.length]),nmB,new Uint8Array((4-((1+nmB.length)%4))%4)];
    };
    const luniBlock=name=>{
      const nm=String(name||"图层"),raw=4+2*nm.length,aligned=(raw+3)&~3,b=new Uint8Array(aligned),v=new DataView(b.buffer);
      v.setUint32(0,nm.length);for(let i=0;i<nm.length;i++)v.setUint16(4+i*2,nm.charCodeAt(i));
      return [ASC("8BIM"),ASC("luni"),U32(aligned),b];
    };
    const recChunks=[],chanChunks=[];let layerRecCount=0;
    function nameExtra(name,section,groupKey){
      const ex=[];
      ex.push(U32(0));
      ex.push(U32(0));
      ex.push(...pascalBlock(name));
      ex.push(...luniBlock(name));
      if(section)ex.push(ASC("8BIM"),ASC("lsct"),U32(groupKey?12:4),U32(section));
      if(groupKey)ex.push(ASC("8BIM"),ASC(groupKey));
      return ex;
    }
    function pushMarker(section,name,folder=null){
      const mode=folder?.blend||"pass-through";
      const key=blendKey[mode]||"norm";
      const ex=nameExtra(name||"</Layer group>",section,folder?key:null);
      const raw=folder?._psdOpacity;
      const opacity=Number.isInteger(raw)&&Math.round(raw*100/255)===folder.opacity?raw:Math.round(clamp(folder?.opacity??100,0,100)*255/100);
      const flags=8|(folder?.visible===false?2:0);
      const label=labelIdx[folder?.colorTag||folder?.colorLabel];
      if(label)ex.push(ASC("8BIM"),ASC("lclr"),U32(8),U16(label),U16(0),U32(0));
      const exLen=ex.reduce((s,a)=>s+a.length,0);
      const rec=[I32(0),I32(0),I32(0),I32(0),U16(0),ASC("8BIM"),ASC(key),new Uint8Array([opacity,0,flags,0]),U32(exLen),...ex];
      recChunks.push(...rec);layerRecCount++;
    }
    function pushPixelLayer(l,srcCanvas){
      const region=!srcCanvas&&!l.mask?layerPixels.read(l):null;
      const cv=srcCanvas||region?.canvas||l.ctx.canvas;
      // 仅当文字内容/位置/变换与样式均未改动且无蒙版时，才原样写回原始 TySh 及原图层矩形
      let rawTysh=null,tr=null;
      if(l._psdRaw?.tysh&&l.textData&&l._psdSig?.text&&!l.mask){
        try{
          const rr=l._psdRaw.rect;
          // 移动、缩放、旋转会改 textData 里的 x/y/w/h/matrix，改字改样式也会改签名；缺字回退重绘像素不影响该签名
          if(JSON.stringify(l.textData)===l._psdSig.text&&rr&&rr.w>0&&rr.h>0&&rr.left>=0&&rr.top>=0&&rr.left+rr.w<=w&&rr.top+rr.h<=h){rawTysh=l._psdRaw.tysh;tr=rr;}
        }catch{}
      }
      const rawObj=l._psdRaw||null;
      const useRawChs=!!(rawTysh&&rawObj?.chs?.length);
      const rw=tr?.w??region?.canvas.width??w,rh=tr?.h??region?.canvas.height??h;
      const rl=tr?.left??region?.x??0,rt=tr?.top??region?.y??0,rtotal=rw*rh;
      let chans=[];
      if(useRawChs){
        // 未修改的导入文字层：连原始通道数据（含 RLE 压缩）一起原样写回，
        // 避免 Photoshop 因图层像素缓存与文字引擎不一致而提示「文本图层需要更新」
        chans=rawObj.chs.map(c=>({id:c.id,wire:c.data}));
      }else{
        const A=new Uint8Array(rtotal),R=new Uint8Array(rtotal),G=new Uint8Array(rtotal),B=new Uint8Array(rtotal);
        const img=cv.getContext("2d").getImageData(rl-(region?.x??0),rt-(region?.y??0),rw,rh).data;
        for(let i=0;i<rtotal;i++){const q=4*i;R[i]=img[q];G[i]=img[q+1];B[i]=img[q+2];A[i]=img[q+3]}
        if(l.mask)chans.push({id:-2,data:l.mask.getContext("2d").getImageData(0,0,w,h).data.filter((_,i)=>i%4===3)});
        chans.push({id:-1,data:A},{id:0,data:R},{id:1,data:G},{id:2,data:B});
      }
      const rec=[I32(rt),I32(rl),I32(rt+rh),I32(rl+rw),U16(chans.length)];
      for(const ch of chans)rec.push(I16(ch.id),U32(ch.wire?ch.wire.length:2+rtotal));
      // 保留源图层标志字节里的 Photoshop 内部位（文字层常带 0x20），仅按当前可见性/透明锁定更新对应位
      let layerFlags=l.visible?8:10;
      if(rawObj?.flags!=null)layerFlags=(rawObj.flags&~0x0b)|(l.visible?0x08:0x0a)|(l.alphaLock?1:0);
      rec.push(ASC("8BIM"),ASC(blendKey[l.blend]||"norm"),new Uint8Array([Math.round((l.opacity??100)/100*255),l.clipped?1:0,layerFlags,0]));
      const ex=[];
      if(l.mask){
        const md=U32(20);ex.push(md,I32(0),I32(0),I32(h),I32(w),new Uint8Array([0,0,0,0]));
      }else ex.push(U32(0));
      ex.push(U32(0));
      ex.push(...pascalBlock(l.name));
      const locks=(l.alphaLock?1:0)|(l.pixelLock?2:0)|(l.lockPos?4:0);
      const fill=Math.round((l.fx?.fillOpacity??100)/100*255);
      const lab=labelIdx[l.colorLabel]||0;
      let keepRawFx=false;
      if(l.fx){try{const curSig=JSON.stringify(normalizeFX(cloneFX(l.fx)));keepRawFx=!!(rawObj&&l._psdSig?.fx===curSig)}catch{}}
      // 先从源 PSD 的附加块按原顺序回写基础元数据（lnsr/lyid/clbl/infx/knko/shmd/fxrp 等）、原始 TySh 与样式块；
      // 这些块参与 Photoshop 对文字层/图层身份的识别，缺失时打开可能提示文本图层需更新。
      const rawBlocks=rawObj?.blocks||[];
      let emittedLuni=false,emittedLspf=false,emittedFx=false,emittedTysh=false,emittedFill=false,emittedLclr=false;
      for(const blk of rawBlocks){
        const key=blk.key;
        if(key==="luni"){if(rawObj.name===l.name){ex.push(blk.bytes);emittedLuni=true}continue}
        if(key==="TySh"){if(rawTysh){ex.push(blk.bytes);emittedTysh=true}continue}
        if(key==="lfx2"||key==="lmfx"||key==="lfxs"||key==="lrFX"){if(keepRawFx){ex.push(blk.bytes);emittedFx=true}continue}
        if(key==="lspf"){if(locks===Number(rawObj.locks||0)){ex.push(blk.bytes);emittedLspf=true}continue}
        if(key==="iOpa"){if(fill===Number(rawObj.fillOp??255)){ex.push(blk.bytes);emittedFill=true}continue}
        if(key==="lclr"){if(lab===Number(rawObj.label??0)){ex.push(blk.bytes);emittedLclr=true}continue}
        if(key==="lsct"||key==="lsdk"||key==="PlLd"||key==="SoLd")continue;
        ex.push(blk.bytes);
      }
      if(!emittedLuni)ex.push(...luniBlock(l.name));
      if(locks&&!emittedLspf){const b=new Uint8Array(16);b.set(ASC("8BIM"),0);b.set(ASC("lspf"),4);const v=new DataView(b.buffer);v.setUint32(8,4);v.setUint32(12,locks);ex.push(b)}
      if(fill!==255&&!emittedFill){const b=new Uint8Array(16);b.set(ASC("8BIM"),0);b.set(ASC("iOpa"),4);new DataView(b.buffer).setUint32(8,4);b[12]=fill;ex.push(b)}
      if(lab&&!emittedLclr){const b=new Uint8Array(20);b.set(ASC("8BIM"),0);b.set(ASC("lclr"),4);const v=new DataView(b.buffer);v.setUint32(8,8);v.setUint16(12,lab);ex.push(b)}
      // 原始 TySh 文本块原样写回（文字与像素都未编辑时），让 Photoshop 仍按原文字引擎渲染并保持可编辑
      if(rawTysh&&!emittedTysh){
        try{
          const tb=rawTysh;
          ex.push(ASC("8BIM"),ASC("TySh"),U32(tb.length),tb);if(tb.length%2)ex.push(new Uint8Array([0]));
        }catch{}
      }
      if(l.fx){
        try{
          // 样式未修改：保留 PSD 原始 lfx2/lrFX，完整带上未建模的斜面浮雕、光泽、图案叠加等效果；
          // 这样导出文件在 Photoshop 中重新打开时仍由原样式描述符渲染。
          if(keepRawFx&&!emittedFx){
            for(const [key,data] of [["lfx2",rawObj.lfx2],["lrFX",rawObj.lrFx]]){
              if(!data?.length)continue;
              ex.push(ASC("8BIM"),ASC(key),U32(data.length),data);if(data.length%2)ex.push(new Uint8Array([0]));
            }
          }else if(!keepRawFx){
            const fxp=psdBuildLfx2Payload(cloneFX(l.fx));
            if(fxp){ex.push(ASC("8BIM"),ASC("lfx2"),U32(fxp.length),fxp);if(fxp.length%2)ex.push(new Uint8Array([0]))}
          }
        }catch{}
      }
      const exLen=ex.reduce((s,a)=>s+a.length,0);
      rec.push(U32(exLen),...ex);recChunks.push(...rec);layerRecCount++;
      for(const ch of chans){
        if(ch.wire){chanChunks.push(ch.wire);continue}
        const cd=new Uint8Array(2+rtotal);cd.set(ch.data,2);chanChunks.push(cd);
      }
    }
    function glassBelowCanvas(idx){
      const c=makeCanvas(w,h),xc=c.getContext("2d");
      paintLayerStack(xc,idx);
      return c;
    }
    function pushLayerOrGlass(l){
      if(!l||l.isFolder||l.adjustment||!l.fx?.backdropBlur?.on){pushPixelLayer(l);return}
      const idx=layers.indexOf(l),below=glassBelowCanvas(idx);
      // Photoshop 的剪贴组在基底图层填充不透明度为 0 时不会显示上方剪贴内容（网页端不受此限），
      // 因此导出时与「转为普通样式」保持同一结构：基底恢复为不透明填充，模糊快照剪贴在基底上方。
      const prevFill=l._glassBase?.fillOpacity;
      const baseFx=normalizeFX(cloneFX(l.fx));baseFx.fillOpacity=(prevFill==null||prevFill===0)?100:prevFill;baseFx.backdropBlur={on:false,radius:0,tint:"#ffffff",tintOpacity:0};
      pushPixelLayer({...l,fx:baseFx});
      const snapCtx=makeCanvas(w,h);backdropBlurLayer(l,below,100,snapCtx.getContext("2d"));
      pushPixelLayer({name:"下方快照 · "+(l.name||"毛玻璃"),blend:l.blend||"source-over",opacity:l.opacity??100,clipped:true,visible:l.visible,fx:null,mask:null,colorLabel:null,alphaLock:false,lockPos:false},snapCtx);
    }
    // 每个组自底向上写入分隔符、成员和组头。保留已导入的多级结构和各组的可见性。
    const members=new Map(layers.filter(l=>l.isFolder).map(l=>[l.id,[]])),roots=[],written=new Set();
    for(const l of layers)(members.get(l.folderId)||roots).push(l);
    function pushUnit(l){
      if(written.has(l))return;
      written.add(l);
      if(!l.isFolder){pushLayerOrGlass(l);return}
      pushMarker(3,"</Layer group>");
      for(const child of members.get(l.id))pushUnit(child);
      pushMarker(l.folded?2:1,l.name,l);
    }
    for(const l of roots)pushUnit(l);
    if(written.size!==layers.length)for(const l of layers)pushUnit(l);
    const header=new Uint8Array(26),hv=new DataView(header.buffer);
    header.set([56,66,80,83]);hv.setUint16(4,1);hv.setUint16(12,4);hv.setUint32(14,h);hv.setUint32(18,w);hv.setUint16(22,8);hv.setUint16(24,3);
    const body=[I16(-layerRecCount),...recChunks,...chanChunks];
    // Photoshop 写出的 layer info 段长度必须是 4 的倍数；不足补 0（与真实 PSD / ag-psd 一致）
    const bodyLen=body.reduce((s,a)=>s+a.length,0),padLen=(4-(bodyLen%4))%4,pad=new Uint8Array(padLen),declLen=bodyLen+padLen;
    const lmChunks=[U32(declLen),...body,pad,U32(0)];
    const lmLen=lmChunks.reduce((s,a)=>s+a.length,0);
    const cr=new Uint8Array(total),cg=new Uint8Array(total),cb=new Uint8Array(total),ca=new Uint8Array(total),dim=dctx.getImageData(0,0,w,h).data;
    for(let i=0;i<total;i++){const q=i*4;cr[i]=dim[q];cg[i]=dim[q+1];cb[i]=dim[q+2];ca[i]=dim[q+3]}
    // 图像资源段：优先原样写回源 PSD 的全部资源（全局光 1037、高度 1049、分辨率 1005、VersionInfo 1057 等），
    // 避免 Photoshop 打开导出文件时把全局光角度重置为默认 30°，或提示「某些文本图层需要更新」。
    let resBytes=psdImageResourcesRaw;
    if(!resBytes||!resBytes.length){
      const u32raw=v=>{const b=new Uint8Array(4);new DataView(b.buffer).setUint32(0,v>>>0);return b};
      const irBlock=(id,data)=>{const b=new Uint8Array(12+data.length+(data.length%2));b.set(ASC("8BIM"),0);b[4]=(id>>8)&255;b[5]=id&255;new DataView(b.buffer).setUint32(8,data.length);b.set(data,12);return b};
      const rs=new Uint8Array(16),rv=new DataView(rs.buffer);
      rv.setUint32(0,72<<16);rv.setUint16(4,1);rv.setUint16(6,1);rv.setUint32(8,72<<16);rv.setUint16(12,1);rv.setUint16(14,1);
      const parts=[irBlock(1005,rs),irBlock(1037,u32raw(DEFAULT_PSD_LIGHT_ANGLE)),irBlock(1049,u32raw(30))];
      const rlen=parts.reduce((s,a)=>s+a.length,0);resBytes=new Uint8Array(rlen);let ro=0;for(const p of parts){resBytes.set(p,ro);ro+=p.length}
    }
    const blob=new Blob([header,new Uint8Array(4),U32(resBytes.length),resBytes,U32(lmLen),...lmChunks,new Uint8Array([0,0]),cr,cg,cb,ca],{type:"image/vnd.adobe.photoshop"});
    const base=String(opts.name||docName.replace(/\.[^.]+$/,"")||"未命名").replace(/\.(psd|psb)$/i,"")||"未命名";
    const fileName=base+".psd";
    if(opts.download!==false){
      const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=fileName;a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),5000);
    }
    if(opts.trackName){
      docName=fileName;dirty=false;renderDocTabs();
    }
    if(!opts.silent)toast(`已保存分层 PSD：${fileName}（${layerRecCount} 条记录）`);
    return blob;
  }
  const CUSTOM_SHAPE_DEFS={
    heart:{name:"心形",path:"M50 88 C20 66 6 45 6 28 C6 12 17 4 30 4 C40 4 47 10 50 18 C53 10 60 4 70 4 C83 4 94 12 94 28 C94 45 80 66 50 88 Z"},
    bolt:{name:"闪电",path:"M58 2 14 55 43 55 34 98 86 40 55 40 Z"},
    bubble:{name:"对话气泡",path:"M10 8 H90 Q96 8 96 14 V64 Q96 70 90 70 H54 L34 92 V70 H10 Q4 70 4 64 V14 Q4 8 10 8 Z"},
    cloud:{name:"云朵",path:"M26 78 Q6 78 6 58 Q6 40 24 38 Q30 16 54 16 Q74 16 82 34 Q96 36 96 54 Q96 78 74 78 Z"}
  };
  function cloneShapeData(sd){return sd?JSON.parse(JSON.stringify(sd)):null}
  const SHAPE_NAMES={rect:"矩形",roundrect:"圆角矩形",ellipse:"椭圆",triangle:"三角形",polygon:"多边形",star:"星形",line:"直线",arrow:"箭头",custom:"自定形状"};
  const isShapeLine=sd=>sd.type==="line"||sd.type==="arrow";
  const hasShapeCorners=sd=>sd.type==="rect"||sd.type==="roundrect";
  function editableShape(l){return l&&!l.isFolder?(l.smart?.shape||l.shapeData||null):null}
  function shapeScale(l){
    const [a,b,c,d]=l?.smart?.matrix||[1,0,0,1];
    return {w:Math.hypot(a,b)||1,h:Math.hypot(c,d)||1};
  }
  function shapeFrame(l){
    const sd=editableShape(l);if(!sd)return null;
    const m=matrixFromArray(l.smart?.matrix),c=m.transformPoint({x:sd.x+sd.w/2,y:sd.y+sd.h/2}),scale=shapeScale(l);
    const w=sd.w*scale.w,h=sd.h*scale.h;
    return {x:c.x-w/2,y:c.y-h/2,w,h};
  }
  function shapeRotation(l){
    const m=matrixFromArray(l?.smart?.matrix);
    return ((Math.atan2(m.b,m.a)*180/Math.PI+(+editableShape(l)?.angle||0)+540)%360)-180;
  }
  function shapeOptionsHtml(){
    const st=toolOpts.shapeType||"rect",target=shapeToolTarget(),sd=target||shapeDataFromTool(0,0,200,200);
    const sep='<i class="ps-tb-sep"></i>';
    const select=(attr,choices,key,title)=>'<select '+attr+' aria-label="'+title+'" title="'+title+'">'+Object.entries(choices).map(([k,n])=>'<option value="'+k+'"'+(key===k?' selected':'')+'>'+n+'</option>').join("")+'</select>';
    const field=(name,key,min,max,unit="")=>'<label class="ps-opt">'+name+'<span class="ps-unit-input"><input type="number" data-shape-field="'+key+'" aria-label="'+name+'" min="'+min+'" max="'+max+'" step="1">'+(unit?'<small>'+unit+'</small>':'')+'</span></label>';
    const color=(name,key)=>'<span class="ps-opt"><label for="ps-opt-'+key+'">'+name+'</label><span class="ps-shape-swatch ps-shape-'+key+'-swatch"><input id="ps-opt-'+key+'" data-shape-field="'+key+'" type="color" title="'+(key==="stroke"?"描边颜色":"填充颜色")+'"></span><button class="ps-paint-arrow" type="button" data-shape-paint="'+key+'" title="'+(key==="stroke"?"描边选项":"填充选项")+'" aria-label="'+(key==="stroke"?"描边选项":"填充选项")+'">⌄</button></span>';
    let html=sep+select('data-opt="shapeType"',SHAPE_NAMES,st,"形状工具")+select('data-opt="shapeMode"',{smart:"智能对象",vector:"形状"} ,toolOpts.shapeMode||"smart","新建图层类型")+sep;
    if(!isShapeLine(sd))html+=color("填充","fill");
    html+=color("描边","stroke")+'<span class="ps-unit-input"><input type="number" data-shape-field="strokeWidth" min="0" max="500" step="0.1" title="描边宽度" aria-label="描边宽度"><small>像素</small></span>'+
      select('data-shape-field="strokeStyle"',{solid:"━━━━",dash:"━ ━ ━",dot:"• • • • •"},sd.strokeStyle,"线型");
    if(!isShapeLine(sd)){
      html+=sep;
      const dim=k=>'<label class="ps-opt">'+k.toUpperCase()+'<span class="ps-unit-input"><input id="ps-shape-opt-'+k+'" type="number" min="1" max="16384" step="0.1" '+(target?'':'disabled placeholder="—"')+'><small>像素</small></span></label>';
      html+=dim("w")+linkRatioBtn("ps-shape-opt-link",toolOpts.shapeLockRatio!==false,"保持长宽比（按下等比，不按可变比例）")+dim("h");
    }
    if(hasShapeCorners(sd)){
      html+=sep+'<label class="ps-opt" title="同时设置四个圆角"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2 14v-3a9 9 0 0 1 9-9h3"/></svg><span class="ps-unit-input"><input type="number" aria-label="圆角" data-shape-field="radius" min="0" max="8192" step="1"><small>像素</small></span></label>';
    }
    if(st==="polygon")html+=field("边数","sides",3,12);
    if(st==="star")html+=field("角点数","points",3,16)+field("内径","inner",10,90,"%");
    if(st==="custom")html+=select('data-shape-field="custom"',{heart:"心形",bolt:"闪电",bubble:"对话气泡",cloud:"云朵"},sd.custom,"自定形状");
    html+=sep+'<label class="ps-opt"><input type="checkbox" data-opt="shapeEdges"'+(toolOpts.shapeEdges!==false?" checked":"")+'><span>对齐边缘</span></label>';
    html+=sep+select('data-shape-command=""',{0:"路径操作",merge:"合并形状",subtract:"减去顶层形状",intersect:"相交形状",exclude:"排除重叠形状"},"0","路径操作")+
      select('data-shape-position=""',{0:"对齐",left:"左对齐",hcenter:"水平居中",right:"右对齐",top:"顶对齐",vcenter:"垂直居中",bottom:"底对齐"},"0","对齐图层");
    return html;
  }
  function shapeToolTarget(){
    const l=activeLayer(),sd=editableShape(l);
    return sd&&sd.type===toolOpts.shapeType&&!editingMask&&!multi.size&&!l.locked?sd:null;
  }
  function syncShapeFields(sd,l){
    const side=$("ps-shape-props");
    function write(root,s,layer){
      const scale=shapeScale(layer),rr=s.radii||[0,0,0,0];
      const vals={...s,strokeStyle:s.strokeStyle||"solid",strokeJoin:s.strokeJoin||"round",strokeCap:s.strokeCap||"round",
        r0:rr[0],r1:rr[1],r2:rr[2],r3:rr[3],radius:rr.every(r=>r===rr[0])?rr[0]:""};
      for(const el of root.querySelectorAll("[data-shape-field]")){
        const k=el.dataset.shapeField,v=vals[k];
        if(el.type==="checkbox")el.checked=!!v;
        else if(document.activeElement!==el)el.value=typeof v==="number"?+v.toFixed(2):v??"";
        if(k==="radius")el.placeholder="—";
        if(el.type==="color"){
          const p=s[k+"Paint"],bg=s[k+"On"]===false?"linear-gradient(140deg,#fff 46%,#ef4444 47% 53%,#fff 54%)":
            p?.type==="gradient"?gradCss(p.stops):p?.type==="pattern"?'url("'+makePatternCanvas(p.index).toDataURL()+'")':v;
          el.parentElement.style.setProperty("--paint",bg);
        }
        el.disabled=!!layer&&(!!layer.locked||editingMask||multi.size>0||!!xform);
      }
      if(root===side){
        for(const el of side.querySelectorAll("button"))el.disabled=!!layer.locked||editingMask||!!xform||(!!multi.size&&!el.dataset.shapeOp);
        side.querySelector(".ps-shape-corners-row").hidden=!hasShapeCorners(s);
        side.querySelector('[data-shape-row="fill"]').hidden=isShapeLine(s);
        $("ps-shape-align").hidden=isShapeLine(s);
        side.querySelector(".ps-stroke-config label").hidden=isShapeLine(s);
        $("ps-shape-r-summary").textContent=[rr[0],rr[1],rr[3],rr[2]].map(v=>+Number(v).toFixed(1)+"像素").join(" ");
        for(const b of side.querySelectorAll("[data-shape-align]"))b.setAttribute("aria-pressed",String((s.strokeAlign||"center")===b.dataset.shapeAlign));
        $("ps-shape-link").setAttribute("aria-pressed",String(s.linked!==false));
      }else{
        for(const axis of ["w","h"]){
          const el=$("ps-shape-opt-"+axis);if(!el)continue;
          el.disabled=!layer||layer.lockPos;
          if(document.activeElement!==el)el.value=layer?+(s[axis]*scale[axis]).toFixed(2):"";
        }
      }
    }
    if(sd&&l)write(side,sd,l);
    if(tool==="shape"&&!xform){
      const target=shapeToolTarget();
      write(optsBar,target||shapeDataFromTool(0,0,16384,16384),target?activeLayer():null);
    }
  }
  function shapeSet(root,mutate,label){
    const toolbar=root===optsBar,target=toolbar?shapeToolTarget():editableShape(activeLayer());
    if(!toolbar&&!target)return;
    if(toolbar){
      const s=cloneShapeData(target)||shapeDataFromTool(0,0,16384,16384);
      mutate(s);
      const defaults={shapeWidth:s.strokeWidth,shapeDash:s.strokeStyle,shapeAlign:s.strokeAlign,shapeCap:s.strokeCap,shapeJoin:s.strokeJoin,
        shapeStroke:s.strokeOn,shapeStrokeColor:s.stroke,shapeStrokePaint:s.strokePaint,shapePoints:s.points,shapeSides:s.sides,shapeInner:s.inner,shapeCustom:s.custom};
      if(!isShapeLine(s))Object.assign(defaults,{shapeFill:s.fillOn,shapeFillColor:s.fill,shapeFillPaint:s.fillPaint});
      if(hasShapeCorners(s))defaults.shapeRadius=s.radii[0];
      Object.assign(toolOpts,defaults);
    }
    if(target)changeShape(mutate,label);
    else syncShapeFields(editableShape(activeLayer()),activeLayer());
  }
  function shapePaintDialog(root,k){
    const dlg=$("ps-shape-paint"),sd=(root===optsBar?shapeToolTarget():editableShape(activeLayer()))||shapeDataFromTool(0,0,200,200);
    const p=sd[k+"Paint"],color=$("ps-shape-solid"),hex=$("ps-shape-hex"),grad=$("ps-shape-grad"),grid=$("ps-shape-patterns");
    let type=sd[k+"On"]===false?"none":p?.type||"solid",index=p?.index||0,stops=(p?.stops||getActiveGradStops()).map(s=>({...s}));
    $("ps-shape-paint-title").textContent=k==="fill"?"填充":"描边";
    const choose=c=>{hex.value=color.value=c;dlg.style.setProperty("--paint",c)};
    choose(sd[k]);
    color.oninput=()=>choose(color.value);
    hex.oninput=()=>{const h=hex.value.replace(/^#/,"");if(/^[a-f0-9]{6}$/i.test(h))choose("#"+h)};
    const swatches=$("ps-shape-swatches");swatches.replaceChildren();
    for(const h of new Set([fgColor,bgColor,"#000000","#ffffff","#7f7f7f","#ba2436","#ed6143","#ffb330","#f3de54","#60ba5b","#28c3ac","#45bbe8","#2466e9","#663bcb","#d7449d"])){
      const b=document.createElement("button");b.type="button";b.style.background=h;b.title=h;b.onclick=()=>choose(h);swatches.append(b);
    }
    const showStops=()=>{grad.style.background=gradCss(stops)};
    $("ps-shape-grad-angle").value=p?.angle??0;$("ps-shape-pat-scale").value=p?.scale??100;
    grad.onclick=()=>openGradDialog({stops,onApply:list=>{stops=list;showStops()}});
    grid.replaceChildren();
    FILL_PATTERNS.forEach((item,i)=>{
      const b=document.createElement("button");b.type="button";b.style.background='url("'+makePatternCanvas(i).toDataURL()+'")';b.title=item.name;
      b.onclick=()=>{index=i;sync()};grid.append(b);
    });
    function sync(){
      for(const el of dlg.querySelectorAll("[data-paint-pane]"))el.hidden=el.dataset.paintPane!==type;
      for(const b of dlg.querySelectorAll("[data-paint]"))b.setAttribute("aria-pressed",String(b.dataset.paint===type));
      Array.from(grid.children).forEach((el,i)=>el.setAttribute("aria-pressed",String(i===index)));
      showStops();
    }
    for(const btn of dlg.querySelectorAll("[data-paint]"))btn.onclick=()=>{type=btn.dataset.paint;sync()};
    $("ps-shape-paint-ok").onclick=()=>{
      dlg.close();
      shapeSet(root,s=>{
        s[k+"On"]=type!=="none";
        if(type==="none")return;
        s[k]=color.value;
        if(k==="stroke"&&!s.strokeWidth)s.strokeWidth=1;
        s[k+"Paint"]=type==="gradient"?{type,stops,angle:Number($("ps-shape-grad-angle").value)||0}:
          type==="pattern"?{type,index,scale:clamp(Number($("ps-shape-pat-scale").value)||100,5,1000)}:null;
      },k==="fill"?"更改形状填充":"更改形状描边");
    };
    sync();dlg.showModal();
  }
  function bindShapeControls(root){
    const handle=e=>{
      const el=e.target,key=el.dataset.shapeField;
      if(!key||el.type==="number"&&el.value==="")return;
      const val=el.type==="number"?clamp(Number(el.value),el.min===""?-36000:+el.min,el.max===""?36000:+el.max):el.type==="checkbox"?el.checked:el.value;
      if(e.type==="input"&&el.type!=="number"&&el.type!=="color")return;
      shapeSet(root,s=>{
        if(key==="radius"||/^r[0-3]$/.test(key)){
          const r=clamp(val,0,Math.min(s.w,s.h)/2);
          if(!s.radii)s.radii=[0,0,0,0];
          if(s.linked!==false||key==="radius")s.radii.fill(r);
          else s.radii[+key[1]]=r;
        }else{
          s[key]=val;
          if(key==="fill"||key==="stroke"){s[key+"On"]=true;s[key+"Paint"]=null}
          if(key==="strokeWidth")s.strokeOn=val>0;
          if(key==="strokeStyle"||key==="strokeCap"||key==="strokeJoin")s.strokeOn=true;
          if(s.strokeOn&&!s.strokeWidth)s.strokeWidth=1;
        }
      },e.type==="change"?"修改形状属性":null);
      if(e.type==="change"&&el.type==="number"){
        const sd=root===optsBar?shapeToolTarget():editableShape(activeLayer());
        if(sd&&key.startsWith("r"))el.value=sd.radii[key==="radius"?0:+key[1]];
        else el.value=val;
      }
    };
    root.addEventListener("input",handle);
    root.addEventListener("change",e=>{
      handle(e);
      if(e.target.hasAttribute("data-shape-command")&&e.target.value!=="0"){pathfinderShapes(e.target.value);e.target.value="0"}
      if(e.target.hasAttribute("data-shape-position")&&e.target.value!=="0"){alignLayers(e.target.value);e.target.value="0"}
    });
    root.addEventListener("click",e=>{
      const btn=e.target.closest("[data-shape-paint]");if(btn)shapePaintDialog(root,btn.dataset.shapePaint);
    });
  }
  function shapeDataFromTool(x0,y0,x1,y1){
    const st=toolOpts.shapeType||"rect",x=Math.min(x0,x1),y=Math.min(y0,y1),w=Math.max(1,Math.abs(x1-x0)),h=Math.max(1,Math.abs(y1-y0));
    const r=Math.min(w/2,h/2,toolOpts.shapeRadius??(st==="roundrect"?20:0)),line=isShapeLine({type:st});
    return {type:st,x,y,w,h,angle:0,fillOn:!line&&!!toolOpts.shapeFill,fill:toolOpts.shapeFillColor||fgColor,
      strokeOn:line||!!toolOpts.shapeStroke,stroke:toolOpts.shapeStrokeColor||(line||!toolOpts.shapeFill?fgColor:bgColor),
      strokeWidth:Math.max(line?1:0,Number(toolOpts.shapeWidth)||0),strokeAlign:toolOpts.shapeAlign||"center",
      strokeStyle:toolOpts.shapeDash||"solid",strokeCap:toolOpts.shapeCap||"butt",strokeJoin:toolOpts.shapeJoin||"miter",
      fillPaint:cloneShapeData(toolOpts.shapeFillPaint),strokePaint:cloneShapeData(toolOpts.shapeStrokePaint),
      radii:[r,r,r,r],linked:true,sides:clamp(Math.round(toolOpts.shapeSides||5),3,12),points:clamp(Math.round(toolOpts.shapePoints||5),3,16),
      inner:clamp(Number(toolOpts.shapeInner||48),10,90),custom:toolOpts.shapeCustom||"heart",p0:{x:x0,y:y0},p1:{x:x1,y:y1}};
  }
  // 路径存储在原始内容坐标。描边、圆角、旋转可能改变位图边界，
  // 以每个实例原有的矩阵补偿原点变化，不会把链接副本拉回原处。
  function storeSmartShape(l,geometry){
    const sd=cloneShapeData(geometry),box=shapeBounds(sd,true);
    if(!box||box.w>32767||box.h>32767||box.w*box.h>67108864){toast("形状尺寸过大，请减小尺寸或描边宽度");return false}
    const {x,y,w,h}=box;
    sd.x-=x;sd.y-=y;
    for(const point of [sd.p0,sd.p1])if(point){point.x-=x;point.y-=y}
    const source=makeCanvas(w,h);
    drawShapeData(source.getContext("2d"),sd);
    const id=l.smart?.sourceId||nextSmartId(),version=(l.smart?.version||0)+1;
    const instances=l.smart?layers.filter(it=>it.smart?.sourceId===id):[l];
    for(const it of instances){
      const m=matrixFromArray(it.smart?.matrix).translate(x,y);
      it.smart={filters:[],...it.smart,shape:cloneShapeData(sd),source,sourceW:w,sourceH:h,sourceId:id,version,matrix:matrixToArray(m)};
      renderSmartLayer(it);
    }
    return true;
  }
  function changeShape(fn,label){
    const l=activeLayer(),current=editableShape(l);
    if(!current||l.locked||editingMask||xform||multi.size>0)return false;
    const sd=cloneShapeData(current);
    fn(sd);
    if(sd.radii)sd.radii=sd.radii.map(r=>clamp(+r||0,0,Math.min(sd.w,sd.h)/2));
    if(l.smart){if(!storeSmartShape(l,sd))return false}
    else{l.shapeData=sd;renderShapeLayer(l)}
    if(label){
      histChangedIds=new Set(layers.filter(it=>it===l||l.smart&&it.smart?.sourceId===l.smart.sourceId).map(it=>it.id));
      changed(label);
    }else{render();syncShapeFields(sd,l)}
    return true;
  }
  function createLiveShape(sd){
    const shape=createLayer(SHAPE_NAMES[sd.type]+" "+layerSeq,"transparent");
    if(toolOpts.shapeMode==="vector"){
      shape.shapeData=sd;renderShapeLayer(shape);
    }else if(!storeSmartShape(shape,sd))return;
    if(selection){shape.mask=cloneCanvas(maskOf(selection));shape.maskCtx=shape.mask.getContext("2d")}
    insertLayer(shape);
    showInspectorTab("props");
    $("ps-shape-props").querySelector("details").open=true;
    $("ps-inspector-props").scrollTop=0;
    changed(shape.smart?"新建形状图层（智能对象）":"新建形状图层");
    renderToolOpts();optsBar.scrollLeft=0;
  }
  function preciseShape(x,y){
    const dlg=$("ps-shape-new"),rect=["rect","roundrect"].includes(toolOpts.shapeType);
    $("ps-shape-new-name").textContent="创建"+SHAPE_NAMES[toolOpts.shapeType];
    $("ps-shape-new-r").parentElement.hidden=!rect;
    $("ps-shape-new-r").value=toolOpts.shapeRadius??(toolOpts.shapeType==="roundrect"?20:0);
    $("ps-shape-new-form").onsubmit=e=>{
      e.preventDefault();
      const w=$("ps-shape-new-w").valueAsNumber,h=$("ps-shape-new-h").valueAsNumber,center=$("ps-shape-new-center").checked;
      const x0=center?x-w/2:x,y0=center?y-h/2:y,sd=shapeDataFromTool(x0,y0,x0+w,y0+h);
      if(rect)sd.radii.fill(Math.min(w/2,h/2,$("ps-shape-new-r").valueAsNumber||0));
      dlg.close();createLiveShape(sd);
    };
    dlg.showModal();$("ps-shape-new-w").select();
  }
  function shapePaint(ctx,sd,key){
    const p=sd[key+"Paint"];
    if(p?.type==="gradient"&&p.stops?.length){
      const a=(p.angle||0)*Math.PI/180,co=Math.cos(a),si=Math.sin(a),k=(Math.abs(sd.w*co)+Math.abs(sd.h*si))/2;
      const cx=sd.x+sd.w/2,cy=sd.y+sd.h/2;
      const g=ctx.createLinearGradient(cx-k*co,cy-k*si,cx+k*co,cy+k*si);
      for(const s of p.stops)g.addColorStop(clamp(s.pos/100,0,1),rgbaStr(s.color,s.op??100));
      return g;
    }
    if(p?.type==="pattern"){
      const pat=ctx.createPattern(makePatternCanvas(p.index),"repeat");
      pat.setTransform(new DOMMatrix().translate(sd.x,sd.y).scale((p.scale||100)/100));return pat;
    }
    return sd[key]||"#000000";
  }
  function renderShapeLayer(l,useSelection=false){
    if(!l?.shapeData)return;
    // 只有确实存在选区并启用选区裁切时才算 _shapeClipped；没有选区时新建形状不能被标成“已裁切”，
    // 否则撤销后自动选择会绕开形状几何命中，甚至错误选中上方的剪贴模糊副本。
    l._shapeClipped=!!useSelection&&!!selection;
    const paint=c=>{c.save();drawShapeData(c,l.shapeData);c.restore()};
    const nb=shapeBounds(l.shapeData);
    if(useSelection){
      l.ctx.clearRect(0,0,W,H);
      withSelection(l.ctx,paint);
    }else{
      // 只清除旧形状/新形状包围盒的并集，移动矢量形状时不再每帧清空整幅 17MP 画布
      const ob=l._shapeDrawnBounds;
      if(ob&&nb){
        const x=Math.max(0,Math.floor(Math.min(ob.x,nb.x)-2)),y=Math.max(0,Math.floor(Math.min(ob.y,nb.y)-2));
        const x2=Math.min(W,Math.ceil(Math.max(ob.x+ob.w,nb.x+nb.w)+2)),y2=Math.min(H,Math.ceil(Math.max(ob.y+ob.h,nb.y+nb.h)+2));
        if(x2>x&&y2>y)l.ctx.clearRect(x,y,x2-x,y2-y);
      }else if(ob&&!nb){
        const x=Math.max(0,Math.floor(ob.x-2)),y=Math.max(0,Math.floor(ob.y-2)),x2=Math.min(W,Math.ceil(ob.x+ob.w+2)),y2=Math.min(H,Math.ceil(ob.y+ob.h+2));
        if(x2>x&&y2>y)l.ctx.clearRect(x,y,x2-x,y2-y);
      }else if(!ob&&nb){
        l.ctx.clearRect(0,0,W,H);
      }else l.ctx.clearRect(0,0,W,H);
      paint(l.ctx);
    }
    l._shapeDrawnBounds=nb?{x:nb.x,y:nb.y,w:nb.w,h:nb.h}:null;
    alphaBoundsCache.delete(l.canvas);
  }
  function setShapeSize(axis,v){
    const l=activeLayer(),sd=editableShape(l);
    if(!l||!sd||l.isFolder||l.adjustment||l.lockPos||!isFinite(v)||v<=0)return;
    v/=shapeScale(l)[axis];
    if(sd.type==="line"||sd.type==="arrow")return;
    const cw=Math.max(0.01,Number(sd.w)||1),ch=Math.max(0.01,Number(sd.h)||1),cx=sd.x+cw/2,cy=sd.y+ch/2;
    const lock=toolOpts.shapeLockRatio!==false;
    let nw=cw,nh=ch;
    if(axis==="w"){nw=clamp(v,1,16384);nh=lock?nw*ch/cw:ch}
    else{nh=clamp(v,1,16384);nw=lock?nh*cw/ch:cw}
    changeShape(s=>{s.x=cx-nw/2;s.y=cy-nh/2;s.w=nw;s.h=nh},"更改形状尺寸");
  }
  function drawShapeData(ctx,sd){
    const st=sd.type||"rect",x=sd.x,y=sd.y,w=Math.max(0.01,sd.w),h=Math.max(0.01,sd.h),cx=x+w/2,cy=y+h/2,rx=Math.max(0.01,w/2),ry=Math.max(0.01,h/2);
    ctx.save();
    if(sd.angle){ctx.translate(cx,cy);ctx.rotate(sd.angle*Math.PI/180);ctx.translate(-cx,-cy)}
    if(ctx.globalAlpha!==undefined)ctx.globalAlpha*=clamp((sd.opacity??100)/100,0,1);
    const unit=Math.max(1,sd.strokeWidth||1);
    ctx.lineCap=sd.strokeStyle==="dot"?"round":sd.strokeCap||"round";ctx.lineJoin=sd.strokeJoin||"round";ctx.miterLimit=3;
    ctx.setLineDash(sd.strokeStyle==="dash"?[unit*4,unit*2]:sd.strokeStyle==="dot"?[0,unit*2.2]:[]);
    if(st==="line"||st==="arrow"){
      if(sd.strokeOn===false||sd.strokeWidth===0){ctx.restore();return}
      const a=sd.p0||{x,y},b=sd.p1||{x:x+w,y:y+h};
      ctx.strokeStyle=shapePaint(ctx,sd,"stroke");ctx.lineWidth=Math.max(0.1,sd.strokeWidth||1);
      ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();
      if(st==="arrow"){
        ctx.setLineDash([]);const ang=Math.atan2(b.y-a.y,b.x-a.x),hl=Math.max(12,ctx.lineWidth*3.5);
        ctx.beginPath();ctx.moveTo(b.x,b.y);ctx.lineTo(b.x-hl*Math.cos(ang-0.45),b.y-hl*Math.sin(ang-0.45));
        ctx.moveTo(b.x,b.y);ctx.lineTo(b.x-hl*Math.cos(ang+0.45),b.y-hl*Math.sin(ang+0.45));ctx.stroke();
      }
      ctx.restore();return;
    }
    const p=new Path2D();
    const r=sd.radii||[0,0,0,0],lim=Math.min(w,h)/2,rr=r.map(v=>clamp(Number(v)||0,0,lim));
    if(st==="rect"||st==="roundrect"){
      const [tl,tr,br,bl]=rr;
      p.moveTo(x+tl,y);p.lineTo(x+w-tr,y);p.arcTo(x+w,y,x+w,y+tr,tr);p.lineTo(x+w,y+h-br);p.arcTo(x+w,y+h,x+w-br,y+h,br);
      p.lineTo(x+bl,y+h);p.arcTo(x,y+h,x,y+h-bl,bl);p.lineTo(x,y+tl);p.arcTo(x,y,x+tl,y,tl);p.closePath();
    }else if(st==="ellipse"){
      p.ellipse(cx,cy,rx,ry,0,0,Math.PI*2);
    }else if(st==="triangle"){
      p.moveTo(cx,y);p.lineTo(x+w,y+h);p.lineTo(x,y+h);p.closePath();
    }else if(st==="polygon"||st==="star"){
      const n=st==="star"?clamp(Math.round(sd.points||5),3,16):clamp(Math.round(sd.sides||5),3,12),ratio=st==="star"?clamp(Number(sd.inner||48),10,90)/100:0;
      const total=ratio?n*2:n;
      for(let i=0;i<total;i++){
        const ang=-Math.PI/2+i*Math.PI*2/total,rad=ratio&&i%2?ratio:1,px=cx+Math.cos(ang)*rx*rad,py=cy+Math.sin(ang)*ry*rad;
        if(i===0)p.moveTo(px,py);else p.lineTo(px,py);
      }
      p.closePath();
    }else if(st==="custom"){
      const def=CUSTOM_SHAPE_DEFS[sd.custom]||CUSTOM_SHAPE_DEFS.heart;
      const base=new Path2D(def.path);p.addPath(base,new DOMMatrix().translate(x,y).scale(Math.max(0.0001,w/100),Math.max(0.0001,h/100)));
    }else{
      p.rect(x,y,w,h);
    }
    if(sd.fillOn!==false){ctx.fillStyle=shapePaint(ctx,sd,"fill");ctx.fill(p)}
    const sw=Math.max(0,Number(sd.strokeWidth)||0);
    if(sd.strokeOn&&sw>0){
      const align=sd.strokeAlign||"center";ctx.strokeStyle=shapePaint(ctx,sd,"stroke");
      if(align==="inside"){
        ctx.save();ctx.clip(p);ctx.lineWidth=sw*2;ctx.stroke(p);ctx.restore();
      }else if(align==="outside"){
        ctx.save();const outer=new Path2D();outer.rect(x-4*sw-2,y-4*sw-2,w+8*sw+4,h+8*sw+4);outer.addPath(p);ctx.clip(outer,"evenodd");ctx.lineWidth=sw*2;ctx.stroke(p);ctx.restore();
      }else{ctx.lineWidth=sw;ctx.stroke(p)}
    }
    ctx.restore();
  }
  function drawShape(ctx,x0,y0,x1,y1){
    ctx.save();drawShapeData(ctx,shapeDataFromTool(x0,y0,x1,y1));ctx.restore();
  }
  function drawGradient(ctx,x0,y0,x1,y1){
    const raw=getActiveGradStops().slice().sort((a,b)=>a.pos-b.pos);
    if(!raw.length)return;
    const ss=raw.map(s=>({p:clamp(s.pos,0,100)/100,r:hexToRgb(s.color)[0],g:hexToRgb(s.color)[1],b:hexToRgb(s.color)[2],a:clamp(s.op??100,0,100)/100}));
    const rampN=512,ramp=new Uint8Array(rampN*4);
    for(let i=0;i<rampN;i++){
      const pos=i/(rampN-1);let a=ss[0],b=ss[ss.length-1];
      if(pos<=a.p)b=a;
      else if(pos>=b.p)a=b;
      else for(let k=0;k<ss.length-1;k++){if(pos>=ss[k].p&&pos<=ss[k+1].p){a=ss[k];b=ss[k+1];break}}
      const t=b.p===a.p?0:(pos-a.p)/(b.p-a.p);
      ramp[i*4]=Math.round(a.r+(b.r-a.r)*t);ramp[i*4+1]=Math.round(a.g+(b.g-a.g)*t);ramp[i*4+2]=Math.round(a.b+(b.b-a.b)*t);ramp[i*4+3]=Math.round((a.a+(b.a-a.a)*t)*255);
    }
    const off=makeCanvas(W,H),oc=off.getContext("2d"),img=oc.createImageData(W,H),d=img.data;
    const dx=x1-x0,dy=y1-y0,L2=dx*dx+dy*dy||0.0001,len=Math.max(0.0001,Math.sqrt(L2)),type=toolOpts.gradType,rev=!!toolOpts.gradReverse,dither=!!toolOpts.gradDither;
    const ang0=Math.atan2(dy,dx),ux=dx/len,uy=dy/len;
    for(let y=0;y<H;y++){
      const py=y+0.5-y0;
      for(let x=0;x<W;x++){
        const px=x+0.5-x0;let t;
        if(type==="radial")t=Math.hypot(px,py)/len;
        else if(type==="reflected")t=Math.abs((px*dx+py*dy)/L2);
        else if(type==="angle"){t=(Math.atan2(py,px)-ang0)/(Math.PI*2);t-=Math.floor(t)}
        else if(type==="diamond"){const u=(px*dx+py*dy)/L2,v=(px*(-uy)+py*ux);t=Math.abs(u)+Math.abs(v)/len}
        else t=(px*dx+py*dy)/L2;
        if(t<0)t=0;else if(t>1)t=1;
        if(rev)t=1-t;
        if(dither)t=clamp(t+(Math.random()-0.5)/rampN,0,1);
        const ri=Math.min(rampN-1,Math.round(t*(rampN-1)))*4,di=(y*W+x)*4;
        d[di]=ramp[ri];d[di+1]=ramp[ri+1];d[di+2]=ramp[ri+2];d[di+3]=ramp[ri+3];
      }
    }
    oc.putImageData(img,0,0);
    withSelection(ctx,c=>c.drawImage(off,0,0));
  }

  /* ---------- 动态工具选项栏（1:1 仿 PS 文字栏 & 裁剪栏 & 变换栏） ---------- */
  function alignmentButtons(attr){
    const modes=[
      ["left","左对齐",0],["center","居中对齐",0.5],["right","右对齐",1],
      ["justify","两端对齐，末行左对齐",0],["justifyCenter","两端对齐，末行居中",0.5],
      ["justifyRight","两端对齐，末行右对齐",1],["justifyAll","两端对齐，全部撑满",0]
    ];
    return modes.slice(0,attr==="para"?7:3).map(([id,label,anchor],index)=>{
      const widths=index<3?[18,12,18,14,18,10]:[18,18,18,18,18,index===6?18:12];
      const path=widths.map((w,i)=>"M"+(3+(18-w)*anchor)+" "+(4+i*3.2)+"h"+w).join("");
      return `<button type="button" data-${attr}="${id}" title="${label}" aria-label="${label}" aria-pressed="${toolOpts.textAlign===id}"><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="${path}" stroke="currentColor" stroke-width="1.6"/></svg></button>`;
    }).join("");
  }
  function layerAlignButtons(){
    return `
          <button type="button" data-lalign="left" title="左对齐到画布/选区边缘" aria-label="左对齐到画布/选区边缘"><svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor"><rect x="1.5" y="1.5" width="1.6" height="13"/><rect x="4.5" y="3.5" width="9" height="3.2" rx=".7"/><rect x="4.5" y="9" width="6" height="3.2" rx=".7"/></svg></button>
          <button type="button" data-lalign="hcenter" title="水平居中对齐" aria-label="水平居中对齐"><svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor"><rect x="7.2" y="1.5" width="1.6" height="13"/><rect x="3" y="3.5" width="10" height="3.2" rx=".7"/><rect x="4.8" y="9" width="6.4" height="3.2" rx=".7"/></svg></button>
          <button type="button" data-lalign="right" title="右对齐到画布/选区边缘" aria-label="右对齐到画布/选区边缘"><svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor"><rect x="12.9" y="1.5" width="1.6" height="13"/><rect x="2.5" y="3.5" width="9" height="3.2" rx=".7"/><rect x="5.5" y="9" width="6" height="3.2" rx=".7"/></svg></button>
          <button type="button" data-lalign="top" title="顶对齐到画布/选区边缘" aria-label="顶对齐到画布/选区边缘"><svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor"><rect x="1.5" y="1.5" width="13" height="1.6"/><rect x="3.5" y="4.5" width="3.2" height="9" rx=".7"/><rect x="9" y="4.5" width="3.2" height="6" rx=".7"/></svg></button>
          <button type="button" data-lalign="vcenter" title="垂直居中对齐" aria-label="垂直居中对齐"><svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor"><rect x="1.5" y="7.2" width="13" height="1.6"/><rect x="3.5" y="3" width="3.2" height="10" rx=".7"/><rect x="9" y="4.8" width="3.2" height="6.4" rx=".7"/></svg></button>
          <button type="button" data-lalign="bottom" title="底对齐到画布/选区边缘" aria-label="底对齐到画布/选区边缘"><svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor"><rect x="1.5" y="12.9" width="13" height="1.6"/><rect x="3.5" y="2.5" width="3.2" height="9" rx=".7"/><rect x="9" y="5.5" width="3.2" height="6" rx=".7"/></svg></button>`;
  }
  function renderToolOpts(){
    syncHistoryButtons();
    // 切换到变换工具时保持画布原点，避免选项栏高度变化带动控制点漂移。
    optsBar.classList.toggle("is-xform",!!xform);
    optsBar.classList.toggle("is-text",!xform&&tool==="text");
    optsBar.classList.toggle("is-shape",!xform&&tool==="shape");
    if(tool!=="text")closeTextMorePop();
    if(!xform)optsBar.style.minHeight="";
    else if(!optsBar.style.minHeight)optsBar.style.minHeight=optsBar.getBoundingClientRect().height+"px";
    if(xform){
      // 1:1 仿 PS 自由变换选项栏：九宫格参考点 → X/Y → W/H(百分比+锁链) → 角度 → 水平/垂直斜切 → 插值 → 取消/确认
      const fmt2=v=>(Math.round(v*100)/100).toFixed(2);
      const deg=Math.round(((xform.rot*180/Math.PI+540)%360-180)*100)/100;
      const shDeg=Math.round((xform.skewH||0)*180/Math.PI*100)/100,svDeg=Math.round((xform.skewV||0)*180/Math.PI*100)/100;
      const anchorP=xformAnchorWorld(xform);
      const locked=xform.lockRatio!==false;
      const refNames={"-1,-1":"左上角","0,-1":"上边中点","1,-1":"右上角","-1,0":"左边中点","0,0":"中心","1,0":"右边中点","-1,1":"左下角","0,1":"下边中点","1,1":"右下角"};
      const refCells=[-1,0,1].flatMap(ry=>[-1,0,1].map(rx=>`<button type="button" data-xf-rx="${rx}" data-xf-ry="${ry}" class="${(xform.refX||0)===rx&&(xform.refY||0)===ry?"is-on":""}" aria-pressed="${(xform.refX||0)===rx&&(xform.refY||0)===ry}" title="参考点：${refNames[rx+","+ry]}" aria-label="${refNames[rx+","+ry]}"></button>`)).join("");
      const interpOpts=[["nearest","邻近"],["bilinear","两次线性"],["bicubic","两次立方"],["bicubicSmooth","两次立方（较平滑）"],["bicubicSharper","两次立方（较锐利）"]];
      const curInterp=xform.interp||defaultXformInterp();
      const warpMode=xform.deform==="warp";
      const xfFields=`<span class="ps-xf-ref" role="group" aria-label="参考点（九宫格）">${refCells}</span>
        <span class="ps-opt ps-xf-field"><label for="ps-xf-x">X:</label><input type="number" id="ps-xf-x" step="0.01" value="${fmt2(anchorP.x)}" title="参考点 X 坐标（像素）"><small class="ps-xf-unit">像素</small></span>
        <span class="ps-opt ps-xf-field"><label for="ps-xf-y">Y:</label><input type="number" id="ps-xf-y" step="0.01" value="${fmt2(anchorP.y)}" title="参考点 Y 坐标（像素）"><small class="ps-xf-unit">像素</small></span>
        <span class="ps-opt ps-xf-field"><label for="ps-xf-w">W:</label><input type="number" id="ps-xf-w" min="1" max="2000" step="0.01" value="${fmt2(xform.sx*100)}" title="${locked?"宽度百分比（等比联动高度）":"宽度百分比（独立调整）"}"><small class="ps-xf-unit">%</small></span>
        ${linkRatioBtn("ps-xf-link",locked,"保持长宽比（按下等比，不按可变比例）")}
        <span class="ps-opt ps-xf-field"><label for="ps-xf-h">H:</label><input type="number" id="ps-xf-h" min="1" max="2000" step="0.01" value="${fmt2(xform.sy*100)}" title="${locked?"高度百分比（等比联动宽度）":"高度百分比（独立调整）"}"><small class="ps-xf-unit">%</small></span>
        <span class="ps-opt ps-xf-field"><label for="ps-xf-a" class="ps-xf-angle-ico" title="旋转角度">∠</label><input type="number" id="ps-xf-a" min="-360" max="360" step="0.01" value="${fmt2(deg)}" title="旋转角度"><small class="ps-xf-unit">度</small></span>
        <span class="ps-opt ps-xf-field"><label for="ps-xf-sh">H:</label><input type="number" id="ps-xf-sh" min="-85" max="85" step="0.01" value="${fmt2(shDeg)}" title="水平斜切角度"><small class="ps-xf-unit">度</small></span>
        <span class="ps-opt ps-xf-field"><label for="ps-xf-sv">V:</label><input type="number" id="ps-xf-sv" min="-85" max="85" step="0.01" value="${fmt2(svDeg)}" title="垂直斜切角度"><small class="ps-xf-unit">度</small></span>
        <span class="ps-opt"><label for="ps-xf-interp">插值:</label><select id="ps-xf-interp" aria-label="插值">${interpOpts.map(([v,n])=>`<option value="${v}"${curInterp===v?" selected":""}>${n}</option>`).join("")}</select></span>`;
      const resetBtn=xform.deform?`<button type="button" class="ps-btn icon-only ps-xf-act" id="ps-warp-reset" title="重置变形" aria-label="重置变形"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 4v6h6M4.6 10A8 8 0 1 1 5 16"/></svg></button>`:"";
      optsBar.innerHTML=`${xform.deform?warpControls(xform):""}${warpMode?"":xfFields}
        <span class="ps-xf-actions" role="group" aria-label="变换操作">${resetBtn}${warpToolIcon()}
        <button type="button" class="ps-btn icon-only ps-xf-act" id="ps-xf-cancel" title="取消变换 (Esc)" aria-label="取消变换"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8.4"/><path d="M6.2 17.8l11.6-11.6"/></svg></button>
        <button type="button" class="ps-btn primary icon-only ps-xf-act" id="ps-xf-ok" title="确认变换 (Enter)" aria-label="确认变换"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 12.5l5 5L19.5 7"/></svg></button></span>`;
      $("ps-xf-ok").onclick=commitTransform;$("ps-xf-cancel").onclick=cancelTransform;
      if(!warpMode){
        for(const b of optsBar.querySelectorAll("[data-xf-rx]"))b.onclick=()=>{if(!xform)return;xform.refX=Number(b.dataset.xfRx);xform.refY=Number(b.dataset.xfRy);renderToolOpts();drawOverlay()};
        $("ps-xf-link").onclick=()=>{if(!xform)return;xform.lockRatio=!locked;renderToolOpts();drawOverlay()};
        $("ps-xf-x").onchange=e=>{const v=e.target.valueAsNumber;if(isFinite(v))setXformPosition("x",v);else renderToolOpts()};
        $("ps-xf-y").onchange=e=>{const v=e.target.valueAsNumber;if(isFinite(v))setXformPosition("y",v);else renderToolOpts()};
        $("ps-xf-w").onchange=e=>{const v=e.target.valueAsNumber;if(isFinite(v)&&v>0)setXformWidth(v);else renderToolOpts()};
        $("ps-xf-h").onchange=e=>{const v=e.target.valueAsNumber;if(isFinite(v)&&v>0)setXformHeight(v);else renderToolOpts()};
        $("ps-xf-a").onchange=e=>{const v=e.target.valueAsNumber;if(isFinite(v))setXformAngle(v);else renderToolOpts()};
        $("ps-xf-sh").onchange=e=>{const v=e.target.valueAsNumber;if(isFinite(v))setXformSkew("h",v);else renderToolOpts()};
        $("ps-xf-sv").onchange=e=>{const v=e.target.valueAsNumber;if(isFinite(v))setXformSkew("v",v);else renderToolOpts()};
        $("ps-xf-interp").onchange=e=>{if(!xform)return;saveWarpStep(xform);xform.interp=e.target.value;paintTransform();drawOverlay()};
      }
      bindWarpTools(xform);
      return;
    }
    const names={move:"移动",select:"选框",lasso:"套索",wand:"魔棒",quick:"快速选择",crop:"裁剪",brush:"画笔",pencil:"铅笔",replaceColor:"颜色替换",mixer:"混合器画笔",eraser:"橡皮擦",clone:"仿制图章",heal:"污点修复画笔",patch:"修补工具",histbrush:"历史记录画笔",fill:"油漆桶",gradient:"渐变",shape:"形状",pen:"钢笔",text:"文字",eyedropper:"吸管",hand:"抓手",zoom:"缩放"};
    let html=tool==="text"?"":`<span class="ps-opt-tag">${names[tool]||tool}</span>`;
    if(tool==="text"){
      // 1:1 仿 PS 文字工具选项栏：方向 → 字体 → 字体样式 → 字号 → 对齐 → 颜色 → 样式/变形/字符面板 → 取消/确认
      const fontOpts=allFonts().map(f=>`<option value="${f.family}"${toolOpts.textFont===f.family?" selected":""}>${f.family}</option>`).join("");
      const vertical=toolOpts.textDir==="vertical";
      const chev='<svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 4l4 4 4-4"/></svg>';
      const dirIco='<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="square" aria-hidden="true"><path d="M8 5h10M13 5v11M10.3 16h5.4M8 5v2.2M18 5v2.2"/><path d="M5 8v9M2.8 14.8L5 17l2.2-2.2"/><path d="M8.5 19.6h10.5M16.8 17.4l2.2 2.2-2.2 2.2"/></svg>';
      const sizeIco='<svg viewBox="0 0 30 24" width="30" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="square" aria-hidden="true"><path d="M13 4.5h12M19 4.5v11M15.5 15.5h7M13 4.5v2.2M25 4.5v2.2"/><path d="M3 11.5h6M6 11.5v9M4 20.5h4M3 11.5v1.6M9 11.5v1.6"/></svg>';
      const boltIco='<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="square" aria-hidden="true"><path d="M4.5 5h10M9.5 5v10.5M6.5 15.5h6M4.5 5v2M14.5 5v2"/><path d="M18.2 10.5l-3.4 5.2h3.3l-1.8 4.8 4.4-6.2h-3.2l1.6-3.8z" fill="currentColor" stroke="none"/></svg>';
      const warpIco='<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M6 4.5h11M11.5 4.5v9M8.5 13.5h6M6 4.5v2M17 4.5v2"/><path d="M4.5 21c4.4-4.8 11.6-4.8 16 0"/></svg>';
      const pageIco='<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 3.5h10l4 4v13H5z"/><path d="M15 3.5v4h4M8 11h4M8 14h8M8 17h8M8 20h6"/></svg>';
      const cancelIco='<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M6.2 17.8l11.6-11.6"/></svg>';
      const checkIco='<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 12.5l5 5L19.5 6.5"/></svg>';
      html+=`<span class="ps-opt ps-tb-dir"><button type="button" class="ps-tb-ico" id="ps-text-dir-btn" title="${vertical?"直排 → 横排":"横排 → 直排"}" aria-label="切换文字方向" aria-pressed="${vertical}">${dirIco}</button></span>
        <span class="ps-tb-sep" aria-hidden="true"></span>
        <span class="ps-opt"><button type="button" class="ps-tb-font-btn" id="ps-font-pick-btn" aria-haspopup="dialog" aria-controls="ps-font-pop" aria-expanded="false" title="打开字体选择器（支持搜索/收藏/本地导入）"><span id="ps-font-pick-label">${toolOpts.textFont}</span>${chev}</button><select data-opt="textFont" aria-label="字体" hidden>${fontOpts}</select></span>
        <span class="ps-opt"><select class="ps-tb-style" data-opt="textWeight" aria-label="字体样式"></select></span>
        <span class="ps-opt ps-tb-size"><span class="ps-tb-size-ico" aria-hidden="true">${sizeIco}</span><input type="number" data-opt="textSize" min="1" max="4000" value="${toolOpts.textSize}" aria-label="字体大小" title="字号（1–4000 点）"><span class="ps-tb-unit">点</span>${chev}</span>
        <span class="ps-tb-sep" aria-hidden="true"></span>
        <span class="ps-align-grp ps-tb-align" role="group" aria-label="对齐方式">${alignmentButtons("talign")}</span>
        <span class="ps-tb-sep" aria-hidden="true"></span>
        <span class="ps-opt ps-tb-color"><input type="color" data-opt="textColor" value="${toolOpts.textColor}" aria-label="文字颜色" title="文字颜色"></span>
        <span class="ps-tb-sep" aria-hidden="true"></span>
        <button type="button" class="ps-tb-ico" id="ps-text-style-btn" title="文字样式预设" aria-label="文字样式预设">${boltIco}</button>
        <button type="button" class="ps-tb-ico" id="ps-text-warp-btn" title="创建文字变形${toolOpts.textWarp!=="none"?"（已启用："+({arc:"弧形",rise:"凸起",wave:"波浪",flag:"旗帜"}[toolOpts.textWarp]||toolOpts.textWarp)+"）":""}" aria-label="创建文字变形" aria-pressed="${toolOpts.textWarp!=="none"}">${warpIco}</button>
        <span class="ps-tb-sep" aria-hidden="true"></span>
        <button type="button" class="ps-tb-ico" id="ps-text-char-btn" title="字符与段落选项（斜体/下划线/行距/字距/导入字体）" aria-label="字符与段落选项">${pageIco}</button>
        <span class="ps-tb-sep" aria-hidden="true"></span>
        <button type="button" class="ps-tb-ico" id="ps-text-cancel" title="取消 (Esc)" aria-label="取消">${cancelIco}</button>
        <button type="button" class="ps-tb-ico" id="ps-text-ok" title="确认文字 (Ctrl+Enter)" aria-label="确认文字">${checkIco}</button>
        <span class="ps-tb-sep" aria-hidden="true"></span>`;
    }else if(tool==="crop"){
      // 1:1 仿 PS 裁剪顶部栏：预设下拉（比例 / 宽 x 高 x 分辨率 / 原始比例 / 常用比例 / 前面的图像 / 尺寸 preset / 新建与删除预设）
      const cw=cropRect?Math.round(cropRect.w):W,ch=cropRect?Math.round(cropRect.h):H;
      const preset=cropPresetValue(),[fieldW,fieldH]=cropFieldValues();
      const isDimPreset=preset==="dimensions"||!!CROP_SIZE_PRESETS[preset];
      const blankFields=preset==="custom"||preset==="dimensions";
      const placeholderW=preset==="dimensions"?"宽度":preset==="custom"?"比例宽":"";
      const placeholderH=preset==="dimensions"?"高度":preset==="custom"?"比例高":"";
      const opt=(v,label)=>`<option value="${v}"${preset===v?" selected":""}>${label}</option>`;
      const savedOpts=cropCustomPresets.map(p=>opt("custom:"+p.id,p.name)).join("");
      html+=`<span class="ps-opt"><select data-opt="cropPreset" aria-label="裁剪预设" title="裁剪预设（仿 Photoshop：比例、宽×高×分辨率、原始比例、常用比例、前面的图像、新建/删除预设）" style="max-width:210px">
          ${opt("custom","比例")}${opt("dimensions","宽 x 高 x 分辨率")}
          <optgroup label="常用比例">${opt("original","原始比例")}${opt("1:1","1 : 1（方形）")}${opt("4:5","4 : 5（8 : 10）")}${opt("5:7","5 : 7")}${opt("2:3","2 : 3（4 : 6）")}${opt("16:9","16 : 9")}</optgroup>
          <optgroup label="前面的图像">${opt("4x5in300","4 x 5 英寸 300 ppi")}${opt("8.5x11in300","8.5 x 11 英寸 300 ppi")}${opt("1024x768px92","1024 x 768 像素 92 ppi")}${opt("1280x800px113","1280 x 800 像素 113 ppi")}${opt("1366x768px135","1366 x 768 像素 135 ppi")}</optgroup>
          ${savedOpts?`<optgroup label="自定义裁剪预设">${savedOpts}</optgroup>`:""}
          ${opt("__new","新建裁剪预设…")}${opt("__delete","删除裁剪预设…")}
        </select></span>
        <span class="ps-opt"><input type="number" id="ps-crop-w" value="${fieldW}" placeholder="${placeholderW}" aria-label="${placeholderW||"裁剪宽度"}" min="1" max="16384" style="width:66px" title="${isDimPreset?"裁剪宽度（像素，可大于画布以扩展）":"比例宽度"}"><button type="button" class="ps-btn icon-only" id="ps-crop-swap" title="交换宽高" style="height:26px;width:26px">⇄</button><input type="number" id="ps-crop-h" value="${fieldH}" placeholder="${placeholderH}" aria-label="${placeholderH||"裁剪高度"}" min="1" max="16384" style="width:66px" title="${isDimPreset?"裁剪高度（像素，可大于画布以扩展）":"比例高度"}"></span>
        ${isDimPreset?`<span class="ps-opt"><label>分辨率</label><input type="number" id="ps-crop-ppi" value="${cropFieldPpiValue()}" placeholder="分辨率" aria-label="分辨率" min="36" max="1200" style="width:58px"><small style="color:var(--muted)">ppi</small></span>`:""}
        <button type="button" class="ps-btn" id="ps-crop-clear" title="清除裁剪预设与比例，恢复整幅画布">清除</button>
        <span class="ps-opt"><label><input type="checkbox" data-opt="cropDelete"${toolOpts.cropDelete?" checked":""}> 删除裁剪的像素</label></span>
        <label class="ps-opt">拉直 <input type="number" id="ps-angle" min="-180" max="180" step="0.1" value="${cropAngle}">°</label>
        ${layers.some(l=>l.backing)?'<button class="ps-btn" id="ps-reveal">显示全部</button>':""}
        <span class="ps-opt"><label>填充</label><select data-opt="cropFill"><option value="transparent"${toolOpts.cropFill==="transparent"?" selected":""}>透明</option><option value="bg"${toolOpts.cropFill==="bg"?" selected":""}>背景色</option></select></span>
        <button type="button" class="ps-btn icon-only" id="ps-crop-reset" title="重置裁剪框">↺</button>
        <button type="button" class="ps-btn icon-only" id="ps-crop-cancel" title="取消">⊘</button>
        <button type="button" class="ps-btn primary icon-only" id="ps-crop-apply" title="确认裁剪 (Enter)">✓</button>
        <span class="ps-opt" style="color:var(--muted);font-size:11.5px">拖动手柄可拉出画布外扩展画布</span>`;
    }else if(tool==="brush"||tool==="eraser"){
      const p=tool==="brush"?"brush":"eraser",isBrush=tool==="brush";
      const eraserPencil=!isBrush&&toolOpts.eraserType==="pencil";
      if(!isBrush)html+=`<span class="ps-opt"><label>类型</label><select data-opt="eraserType"><option value="brush"${!eraserPencil?" selected":""}>画笔</option><option value="pencil"${eraserPencil?" selected":""}>铅笔</option></select></span>`;
      if(!eraserPencil)html+=brushes.toolbar(p,symMode,SYM_LABELS[symMode]);
      else html+='<span class="ps-opt"><label>大小</label><input type="number" data-opt="eraserSize" min="1" max="500" value="'+toolOpts.eraserSize+'">px</span>'+
        '<span class="ps-opt"><label>不透明度</label><input type="range" data-opt="eraserOpacity" min="1" max="100" value="'+toolOpts.eraserOpacity+'"><output>'+toolOpts.eraserOpacity+'%</output></span>'+
        `<span class="ps-opt"><label>笔尖</label><select data-opt="eraserShape"><option value="round">像素圆</option><option value="square"${toolOpts.eraserShape==="square"?" selected":""}>像素方</option></select></span>`+
        '<button type="button" class="ps-btn" id="ps-sym-btn">'+SYM_LABELS[symMode]+'</button>';
    }else if(tool==="pencil"){
      const modes=[["source-over","正常"],["multiply","正片叠底"],["screen","滤色"],["overlay","叠加"],["darken","变暗"],["lighten","变亮"],["difference","差值"]];
      html+=`<span class="ps-opt"><label>大小</label><input type="range" data-opt="pencilSize" min="1" max="128" value="${toolOpts.pencilSize}"><output>${toolOpts.pencilSize}px</output></span>
        <span class="ps-opt"><label>模式</label><select data-opt="pencilMode">${modes.map(([v,n])=>`<option value="${v}"${(toolOpts.pencilMode||"source-over")===v?" selected":""}>${n}</option>`).join("")}</select></span>
        <span class="ps-opt"><label>不透明度</label><input type="range" data-opt="pencilOpacity" min="1" max="100" value="${toolOpts.pencilOpacity}"><output>${toolOpts.pencilOpacity}%</output></span>
        <span class="ps-opt"><label>笔尖</label><select data-opt="pencilShape"><option value="round"${toolOpts.pencilShape!=="square"?" selected":""}>像素圆</option><option value="square"${toolOpts.pencilShape==="square"?" selected":""}>像素方</option></select></span>
        <span class="ps-opt"><label title="起笔在包含前景色的区域时，改用背景色绘制（Photoshop 铅笔工具特有）"><input type="checkbox" data-opt="pencilAutoErase"${toolOpts.pencilAutoErase?" checked":""}> 自动抹除</label></span>
        <span class="ps-opt" title="铅笔没有硬度、流量、平滑；与画笔不同，始终无抗锯齿">硬边像素笔 · 无抗锯齿 · 无流量/硬度/平滑</span>
        <button type="button" class="ps-btn${symMode!=="off"?" is-on":""}" id="ps-sym-btn" title="镜像对称绘制：关 / 左右 / 上下 / 四向（围绕画布中心轴）">${SYM_LABELS[symMode]}</button>`;
    }else if(tool==="replaceColor"){
      const modes=[["hue","色相"],["color","颜色"],["luminosity","明度"]];
      html+=`<span class="ps-opt"><label>大小</label><input type="range" data-opt="replaceSize" min="4" max="180" value="${toolOpts.replaceSize}"><output>${toolOpts.replaceSize}px</output></span>
        <span class="ps-opt"><label>硬度</label><input type="range" data-opt="replaceHard" min="0" max="100" value="${toolOpts.replaceHard}"><output>${toolOpts.replaceHard}%</output></span>
        <span class="ps-opt"><label>容差</label><input type="range" data-opt="replaceTol" min="0" max="100" value="${toolOpts.replaceTol}"><output>${toolOpts.replaceTol}%</output></span>
        <span class="ps-opt"><label>模式</label><select data-opt="replaceMode">${modes.map(([v,n])=>`<option value="${v}"${toolOpts.replaceMode===v?" selected":""}>${n}</option>`).join("")}</select></span>
        <span class="ps-opt"><label>不透明度</label><input type="range" data-opt="replaceOpacity" min="1" max="100" value="${toolOpts.replaceOpacity}"><output>${toolOpts.replaceOpacity}%</output></span>
        <button type="button" class="ps-btn${symMode!=="off"?" is-on":""}" id="ps-sym-btn" title="镜像对称绘制">${SYM_LABELS[symMode]}</button>
        <span class="ps-opt">只替换与前景色相近的区域并保留明暗层次</span>`;
    }else if(tool==="mixer"){
      html+=`<span class="ps-opt"><label>大小</label><input type="range" data-opt="mixerSize" min="4" max="200" value="${toolOpts.mixerSize}"><output>${toolOpts.mixerSize}px</output></span>
        <span class="ps-opt"><label>混合</label><input type="range" data-opt="mixerMix" min="0" max="100" value="${toolOpts.mixerMix}"><output>${toolOpts.mixerMix}%</output></span>
        <span class="ps-opt"><label>潮湿</label><input type="range" data-opt="mixerWet" min="0" max="100" value="${toolOpts.mixerWet}"><output>${toolOpts.mixerWet}%</output></span>
        <span class="ps-opt"><label>流量</label><input type="range" data-opt="mixerFlow" min="1" max="100" value="${toolOpts.mixerFlow}"><output>${toolOpts.mixerFlow}%</output></span>
        <span class="ps-opt"><label>硬度</label><input type="range" data-opt="mixerHard" min="0" max="100" value="${toolOpts.mixerHard}"><output>${toolOpts.mixerHard}%</output></span>
        <button type="button" class="ps-btn${symMode!=="off"?" is-on":""}" id="ps-sym-btn" title="镜像对称绘制">${SYM_LABELS[symMode]}</button>
        <span class="ps-opt">起笔处取样画布颜色并与前景色混合后涂抹</span>`;
    }else if(tool==="heal"){
      html+=`<span class="ps-opt"><label>大小</label><input type="range" data-opt="healSize" min="4" max="160" value="${toolOpts.healSize}"><output>${toolOpts.healSize}px</output></span>
        <span class="ps-opt"><label>融合</label><input type="range" data-opt="healHard" min="0" max="100" value="${toolOpts.healHard}"><output>${toolOpts.healHard}%</output></span>
        <span class="ps-opt">在瑕疵上涂抹，自动采样周边像素融合修复</span>`;
    }else if(tool==="patch"){
      html+=`<span class="ps-opt">① 用选框/套索圈出瑕疵 → ② 在选区内按住拖动到干净区域松手取样修补</span>`;
    }else if(tool==="quick"){
      html+=`<span class="ps-sel-modes" role="group" aria-label="选区组合模式">
        <button type="button" data-selmode="replace" aria-pressed="${(toolOpts.selMode||"replace")==="replace"}" aria-label="新建选区" title="新建选区">▢</button>
        <button type="button" data-selmode="add" aria-pressed="${toolOpts.selMode==="add"}" aria-label="添加到选区 (Shift)" title="添加到选区 (Shift)">＋</button>
        <button type="button" data-selmode="subtract" aria-pressed="${toolOpts.selMode==="subtract"}" aria-label="从选区减去 (Alt)" title="从选区减去 (Alt)">－</button>
      </span>
        <label class="ps-opt">容差 <input type="range" data-opt="quickTol" min="0" max="100" value="${toolOpts.quickTol}"><output>${toolOpts.quickTol}</output></label>
        <span class="ps-opt">在目标对象上涂抹自动识别相似颜色区域 · Shift 加选 · Alt 减选</span>
        <button type="button" class="ps-btn" id="ps-opt-grow" style="height:26px">扩大选取</button>
        <button type="button" class="ps-btn" id="ps-opt-similar" style="height:26px">选取相似</button>
        <button type="button" class="ps-btn" id="ps-opt-refine" style="height:26px">选择并遮住…</button>`;
    }else if(tool==="histbrush"){
      html+=`<span class="ps-opt"><label>大小</label><input type="range" data-opt="histSize" min="4" max="160" value="${toolOpts.histSize}"><output>${toolOpts.histSize}px</output></span>
        <span class="ps-opt">当前源：<b>${history[histSourceIdx]?.label||"初始状态"}</b>（在右侧「历史」面板点 ◎ 更换源）</span>`;
    }else if(tool==="pen"){
      html+=`<button type="button" class="ps-btn" id="ps-pen-undo" style="height:26px" title="删除上一个锚点">撤销锚点</button>
        <button type="button" class="ps-btn" id="ps-pen-close" style="height:26px" title="闭合当前路径">闭合路径</button>
        <button type="button" class="ps-btn primary" id="ps-pen-sel" style="height:26px" title="将路径转换为选区 (Ctrl+Enter)">路径转选区</button>
        <button type="button" class="ps-btn" id="ps-pen-fill" style="height:26px">填充路径</button>
        <button type="button" class="ps-btn" id="ps-pen-stroke" style="height:26px">描边路径</button>
        <button type="button" class="ps-btn" id="ps-pen-save" style="height:26px">保存路径</button>
        <button type="button" class="ps-btn" id="ps-pen-del" style="height:26px">删除路径</button>
        <span class="ps-opt">点击添加锚点 · 按住拖动拉出贝塞尔手柄 · 点击起点闭合 · Enter/双击结束</span>`;
    }else if(tool==="clone"){
      html+=`<span class="ps-opt"><label>大小</label><input type="range" data-opt="cloneSize" min="4" max="160" value="${toolOpts.cloneSize}"><output>${toolOpts.cloneSize}px</output></span>
        <span class="ps-opt" style="color:var(--muted)">按住 Alt 点击画布取样，再涂抹目标区域去水印</span>`;
    }else if(["select","lasso","wand"].includes(tool)){
      const sm=toolOpts.selMode||"replace";
      const modeBtns=`<span class="ps-sel-modes" role="group" aria-label="选区组合模式">
        <button type="button" data-selmode="replace" aria-pressed="${sm==="replace"}" aria-label="新建选区" title="新建选区"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="10" height="10" fill="currentColor" fill-opacity=".22"/></svg></button>
        <button type="button" data-selmode="add" aria-pressed="${sm==="add"}" aria-label="添加到选区 (Shift)" title="添加到选区 (Shift)"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="2" y="2" width="8" height="8" fill="currentColor" fill-opacity=".35"/><rect x="6" y="6" width="8" height="8" fill="currentColor" fill-opacity=".35"/></svg></button>
        <button type="button" data-selmode="subtract" aria-pressed="${sm==="subtract"}" aria-label="从选区减去 (Alt)" title="从选区减去 (Alt)"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="2" y="2" width="8" height="8" fill="currentColor" fill-opacity=".35"/><rect x="6" y="6" width="8" height="8" stroke-dasharray="2 1.5"/></svg></button>
        <button type="button" data-selmode="intersect" aria-pressed="${sm==="intersect"}" aria-label="与选区交叉 (Shift+Alt)" title="与选区交叉 (Shift+Alt)"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3"><rect x="2" y="2" width="8" height="8" stroke-dasharray="2 1.5"/><rect x="6" y="6" width="8" height="8" stroke-dasharray="2 1.5"/><rect x="6" y="6" width="4" height="4" fill="currentColor"/></svg></button>
      </span>`;
      html+=modeBtns+`<label class="ps-opt">羽化 <input type="number" data-opt="feather" min="0" max="100" value="${toolOpts.feather}"> px</label>`;
      if(tool==="select")html+=`<span class="ps-opt"><select data-opt="selShape" aria-label="选框形状"><option value="rect"${toolOpts.selShape==="rect"?" selected":""}>矩形选框</option><option value="ellipse"${toolOpts.selShape==="ellipse"?" selected":""}>椭圆选框</option></select></span>`;
      if(tool==="wand")html+=`<label class="ps-opt">容差 <input type="range" data-opt="tolerance" min="0" max="100" value="${toolOpts.tolerance}"><output>${toolOpts.tolerance}</output></label>
        <label class="ps-opt"><input type="checkbox" data-opt="wandContiguous"${toolOpts.wandContiguous?" checked":""}> 连续</label>
        <label class="ps-opt"><input type="checkbox" data-opt="wandAllLayers"${toolOpts.wandAllLayers?" checked":""}> 取样所有图层</label>`;
      if(tool==="lasso")html+=`<select aria-label="套索类型" data-opt="lassoMode"><option value="free">自由套索</option><option value="polygon" ${toolOpts.lassoMode==="polygon"?"selected":""}>多边形套索</option></select><button class="ps-btn" id="ps-close-poly" ${toolOpts.lassoMode==="polygon"?"":"hidden"}>闭合</button>`;
      html+=`<button type="button" class="ps-btn" id="ps-opt-inv" style="height:26px">反选</button>
         <button type="button" class="ps-btn" id="ps-opt-desel" style="height:26px">取消选区</button>
         <button type="button" class="ps-btn" id="ps-opt-del-sel" style="height:26px">删除选区内容</button>
         <button type="button" class="ps-btn primary" id="ps-opt-cut-layer" style="height:26px">拷贝到新图层</button>`;
    }else if(tool==="fill"){
      html+=`<span class="ps-opt"><label>容差</label><input type="range" data-opt="tolerance" min="0" max="120" value="${toolOpts.tolerance}"><output>${toolOpts.tolerance}</output></span>
        <span class="ps-opt">点击区域按前景色填充</span>`;
    }else if(tool==="gradient"){
      const curStops=getActiveGradStops();
      const presets=allGradPresets();
      const chips=presets.slice(0,8).map((p,idx)=>`<button type="button" class="ps-grad-chip${!activeGradStops&&toolOpts.gradPresetIdx===idx?" is-active":""}" data-gpreset="${idx}" title="${p.name}" style="background:${gradCss(resolveGradStops(p),false)}"></button>`).join("");
      html+=`<span class="ps-opt"><select data-opt="gradType"><option value="linear"${toolOpts.gradType==="linear"?" selected":""}>线性渐变</option><option value="radial"${toolOpts.gradType==="radial"?" selected":""}>径向渐变</option><option value="angle"${toolOpts.gradType==="angle"?" selected":""}>角度渐变</option><option value="reflected"${toolOpts.gradType==="reflected"?" selected":""}>对称渐变</option><option value="diamond"${toolOpts.gradType==="diamond"?" selected":""}>菱形渐变</option></select></span>
        <button type="button" class="ps-grad-preview" id="ps-grad-edit-btn" title="点击打开渐变编辑器 / 自定义渐变" style="background:${gradCss(curStops,toolOpts.gradReverse)}"></button>
        <span class="ps-grad-presets-bar">${chips}</span>
        <button type="button" class="ps-btn" id="ps-grad-add-btn" style="height:26px">+ 自定义渐变</button>
        <span class="ps-opt"><label><input type="checkbox" data-opt="gradReverse"${toolOpts.gradReverse?" checked":""}> 反向</label></span>
        <span class="ps-opt"><label><input type="checkbox" data-opt="gradDither"${toolOpts.gradDither?" checked":""}> 仿色</label></span>`;
    }else if(tool==="shape"){
      html+=shapeOptionsHtml();
    }else if(tool==="move"){
      html+=`<span class="ps-opt"><label><input type="checkbox" data-opt="autoSelect"${toolOpts.autoSelect?" checked":""}> 自动选择</label></span>
        <span class="ps-opt"><label><input type="checkbox" data-opt="showTransform"${toolOpts.showTransform?" checked":""}> 显示变换控件</label></span>
        <span class="ps-align-grp" role="group" aria-label="对齐图层到画布或选区">
          ${layerAlignButtons()}
        </span>
        <span class="ps-opt"><select data-opt="alignTo" aria-label="对齐基准"><option value="canvas"${toolOpts.alignTo!=="selection"?" selected":""}>对齐画布</option><option value="selection"${toolOpts.alignTo==="selection"?" selected":""}>对齐选区</option></select></span>
        <button type="button" class="ps-btn primary" id="ps-opt-xform" style="height:26px" title="自由变换当前图层 (Ctrl+T / F2)">自由变换 (Ctrl+T)</button>
        <span class="ps-opt">Alt 拖动复制 · Ctrl / Shift 多选</span>`;
    }else if(tool==="eyedropper"){
      html+=`<span class="ps-opt" style="color:var(--muted)">点击画布吸取颜色到前景色</span>`;
    }else if(tool==="hand"){
      html+=`<span class="ps-opt" style="color:var(--muted)">拖动画布平移；滚轮上下 / Ctrl+滚轮左右 / Ctrl+±缩放</span>`;
    }
    if(["select","lasso","wand"].includes(tool))html+='<span class="ps-opt">Shift 加选 · Alt 减选 · 拖动选区内部可移动</span>';
    if(tool==="zoom")html+='<span class="ps-opt">单击放大 · Alt 单击缩小 · 左右拖动连续缩放</span>';
    if(tool==="brush"||tool==="eraser")html+='<span class="ps-opt">Alt 取色 · Shift 连线或沿轴绘制</span>';
    if(tool==="pencil")html+='<span class="ps-opt">Alt 取色 · Shift 像素直线</span>';
    optsBar.innerHTML=html;
    if(tool==="text")fillWeightSelect(optsBar.querySelector('[data-opt="textWeight"]'),toolOpts.textFont,toolOpts.textWeight);
    if($("ps-close-poly"))$("ps-close-poly").onclick=finishPolygon;
    for(const inp of optsBar.querySelectorAll("[data-opt]")){
      const k=inp.dataset.opt;
      inp.oninput=inp.onchange=event=>{
        if(k==="textSize"&&!inp.value)return;
        if(inp.type==="number"&&/^(brush|eraser)/.test(k)&&(inp.value===""||inp.validity.badInput)){
          if(event.type==="change")inp.value=toolOpts[k];
          return;
        }
        if(inp.type==="checkbox")toolOpts[k]=inp.checked;
        else if(inp.type==="range"||inp.type==="number"){
          toolOpts[k]=clamp(Number(inp.value),Number(inp.min),Number(inp.max));
          if(inp.nextElementSibling?.tagName==="OUTPUT")inp.nextElementSibling.textContent=inp.value+(k.includes("Size")||k==="shapeWidth"?"px":k.includes("Hard")||k.includes("Opacity")||k.includes("Bend")?"%":"");
        }else toolOpts[k]=inp.value;
        if(k==="lassoMode"){polygon=null;dragPreview=null;$("ps-close-poly").hidden=inp.value!=="polygon";drawOverlay()}
        if(k==="cropPreset"){applyCropPreset(toolOpts.cropPreset);return}
        if(k==="cropRatio"){cropRect=fitCropRatio(toolOpts.cropRatio);renderToolOpts();drawOverlay();return}
        if(k==="showTransform"){drawOverlay();return}
        if(k==="gradReverse"){renderToolOpts();return}
        if(k==="eraserType"){closeBrushPop();renderToolOpts();return}
        if(k==="shapeType"||k==="shapeCustom"){toolOpts.shapeRadius=null;renderToolOpts();syncToolGroups();drawOverlay();return}
        if(k==="pencilAutoErase")return;
        if(/^(brush|eraser)/.test(k)){brushes.readBar(k);if(event.type==="change"&&inp.type==="number")inp.value=toolOpts[k];return}
        if(k==="textWarp"||k==="textWarpBend"){
          if(textEdit)applyStyleToTextEdit({warp:toolOpts.textWarp,warpBend:toolOpts.textWarpBend},false);
          else{const tl=activeLayer();if(tl?.textData){tl.textData.warp=toolOpts.textWarp;tl.textData.warpBend=toolOpts.textWarpBend;drawTextToLayer(tl,tl.textData);changed("文字变形")}}
          return;
        }
        if(k==="textDir"){
          const dir=toolOpts.textDir==="vertical"?"vertical":"horizontal";
          if(textEdit){textEdit.td.direction=dir;syncTextEditLive();drawOverlay()}
          else{const tl=activeLayer();if(tl?.textData){tl.textData.direction=dir;drawTextToLayer(tl,tl.textData);changed("文字方向")}}
          syncToolGroups();renderToolOpts();
          return;
        }
        if(k==="textVerticalLatin"){
          if(textEdit){textEdit.td.verticalLatinRotate=!!toolOpts.textVerticalLatin;syncTextEditLive();drawOverlay()}
          else{const tl=activeLayer();if(tl?.textData){tl.textData.verticalLatinRotate=!!toolOpts.textVerticalLatin;drawTextToLayer(tl,tl.textData);changed("竖排英文方向")}}
          return;
        }
        if(tool==="text"&&floatTypeTarget()){
          const mapOpt={textFont:"font",textWeight:"weight",textSize:"size",textColor:"color",textItalic:"italic",textUnderline:"underline",textStrike:"strike",textLeading:"leading",textTracking:"tracking"};
          if(k==="textStylePreset"){
            if(inp.value)applyTextStylePreset(inp.value);else renderToolOpts();
            return;
          }
          if(mapOpt[k])floatTypePatch({[mapOpt[k]]:toolOpts[k]},event?.type==="input");
          else positionTextEditor();
        }
      };
    }
    for(const b of optsBar.querySelectorAll("[data-gpreset]"))b.onclick=()=>{
      toolOpts.gradPresetIdx=Number(b.dataset.gpreset);activeGradStops=null;renderToolOpts();
    };
    if($("ps-grad-edit-btn"))$("ps-grad-edit-btn").onclick=openGradDialog;
    if($("ps-grad-add-btn"))$("ps-grad-add-btn").onclick=openGradDialog;
    if($("ps-font-pick-btn")){
      $("ps-font-pick-btn").onmousedown=e=>e.preventDefault();
      $("ps-font-pick-btn").onclick=e=>{closeTextMorePop();openFontPicker(e.currentTarget)};
    }
    if($("ps-top-font-import")){
      $("ps-top-font-import").onmousedown=e=>e.preventDefault();
      $("ps-top-font-import").onclick=()=>$("ps-font-input").click();
    }
    if($("ps-text-dir-btn")){
      $("ps-text-dir-btn").onmousedown=e=>e.preventDefault();
      $("ps-text-dir-btn").onclick=()=>{
        const dir=toolOpts.textDir==="vertical"?"horizontal":"vertical";
        if(textEdit){textEdit.td.direction=dir;syncTextEditLive();drawOverlay()}
        else{const tl=activeLayer();if(tl?.textData){tl.textData.direction=dir;drawTextToLayer(tl,tl.textData);changed("文字方向")}}
        selectTextTool(dir);
      };
    }
    if($("ps-text-style-btn")){
      $("ps-text-style-btn").onmousedown=e=>e.preventDefault();
      $("ps-text-style-btn").onclick=e=>{e.stopPropagation();openTextMorePop("style",e.currentTarget)};
    }
    if($("ps-text-warp-btn")){
      $("ps-text-warp-btn").onmousedown=e=>e.preventDefault();
      $("ps-text-warp-btn").onclick=e=>{e.stopPropagation();openTextMorePop("warp",e.currentTarget)};
    }
    if($("ps-text-char-btn")){
      $("ps-text-char-btn").onmousedown=e=>e.preventDefault();
      $("ps-text-char-btn").onclick=e=>{e.stopPropagation();openTextMorePop("char",e.currentTarget)};
    }
    for(const b of optsBar.querySelectorAll("[data-talign]")){
      b.onmousedown=e=>e.preventDefault();
      b.onclick=()=>{
        toolOpts.textAlign=b.dataset.talign;
        for(const x of optsBar.querySelectorAll("[data-talign]"))x.setAttribute("aria-pressed",String(x===b));
        if(floatTypeTarget())floatTypePatch({align:toolOpts.textAlign});
      };
    }
    if($("ps-brush-pop-btn"))brushes.bindBar(optsBar);
    if($("ps-sym-btn"))$("ps-sym-btn").onclick=()=>{
      symMode=SYM_MODES[(SYM_MODES.indexOf(symMode)+1)%SYM_MODES.length];
      renderToolOpts();drawOverlay();
      toast(symMode==="off"?"已关闭对称绘制":SYM_LABELS[symMode].replace("："," ") + "（围绕画布中心轴镜像）");
    };
    if($("ps-text-ok")){$("ps-text-ok").onmousedown=e=>e.preventDefault();$("ps-text-ok").onclick=commitTextEdit}
    if($("ps-text-cancel")){$("ps-text-cancel").onmousedown=e=>e.preventDefault();$("ps-text-cancel").onclick=cancelTextEdit}
    if($("ps-crop-apply"))$("ps-crop-apply").onclick=applyCrop;
    if($("ps-angle"))$("ps-angle").oninput=e=>rotateCrop(+e.target.value);
    if($("ps-reveal"))$("ps-reveal").onclick=revealAll;
    if($("ps-crop-cancel"))$("ps-crop-cancel").onclick=()=>{cropRect=null;setTool("move")};
    if($("ps-crop-reset"))$("ps-crop-reset").onclick=()=>{rotateCrop(0);toolOpts.cropPreset="custom";toolOpts.cropRatio="free";cropRect={x:0,y:0,w:W,h:H};renderToolOpts();drawOverlay()};
    if($("ps-crop-clear"))$("ps-crop-clear").onclick=()=>{toolOpts.cropPreset="custom";toolOpts.cropRatio="free";renderToolOpts();drawOverlay()};
    if($("ps-crop-swap"))$("ps-crop-swap").onclick=()=>{
      if(!cropRect)return;
      const t=cropRect.w,cx=cropRect.x+cropRect.w/2,cy=cropRect.y+cropRect.h/2;
      cropRect={x:Math.round(cx-cropRect.h/2),y:Math.round(cy-cropRect.w/2),w:cropRect.h,h:t};
      toolOpts.cropRatio=String(cropRect.w/Math.max(1,cropRect.h));
      if(!["dimensions","custom"].includes(toolOpts.cropPreset))toolOpts.cropPreset="custom";
      renderToolOpts();drawOverlay();
    };
    if($("ps-crop-w")){
      $("ps-crop-w").onchange=$("ps-crop-h").onchange=updateCropFromFields;
      if($("ps-crop-ppi"))$("ps-crop-ppi").onchange=()=>{const raw=$("ps-crop-ppi").value.trim();if(toolOpts.cropPreset==="dimensions")toolOpts.cropInputPpi=raw;toolOpts.cropPpi=clamp(Number(raw)||300,36,1200);drawOverlay()};
    }
    if(tool==="shape")syncShapeFields(editableShape(activeLayer()),activeLayer());
    if($("ps-shape-opt-link")){
      $("ps-shape-opt-link").onclick=toggleShapeRatio;
      $("ps-shape-opt-w").onchange=e=>{const v=e.target.valueAsNumber;if(isFinite(v)&&v>0)setShapeSize("w",v);else renderToolOpts()};
      $("ps-shape-opt-h").onchange=e=>{const v=e.target.valueAsNumber;if(isFinite(v)&&v>0)setShapeSize("h",v);else renderToolOpts()};
    }
    for(const b of optsBar.querySelectorAll("[data-selmode]"))b.onclick=()=>{
      toolOpts.selMode=b.dataset.selmode;
      for(const x of optsBar.querySelectorAll("[data-selmode]"))x.setAttribute("aria-pressed",String(x===b));
    };
    if($("ps-opt-inv"))$("ps-opt-inv").onclick=invertSelection;
    if($("ps-opt-desel"))$("ps-opt-desel").onclick=()=>clearSelection(true);
    if($("ps-opt-del-sel"))$("ps-opt-del-sel").onclick=clearSelectionPixels;
    if($("ps-opt-cut-layer"))$("ps-opt-cut-layer").onclick=layerViaCopy;
    if($("ps-opt-xform"))$("ps-opt-xform").onclick=startTransform;
    if($("ps-opt-grow"))$("ps-opt-grow").onclick=growSelection;
    if($("ps-opt-similar"))$("ps-opt-similar").onclick=similarSelection;
    if($("ps-opt-refine"))$("ps-opt-refine").onclick=openSelectMaskDialog;
    if($("ps-pen-undo"))$("ps-pen-undo").onclick=()=>{if(penPath?.points.length){penPath.points.pop();if(!penPath.points.length)penPath=null;drawOverlay();renderPathsUI()}};
    if($("ps-pen-close"))$("ps-pen-close").onclick=()=>{if(penPath&&penPath.points.length>2){penPath.closed=true;drawOverlay();renderPathsUI()}else toast("至少需要 3 个锚点才能闭合")};
    if($("ps-pen-sel"))$("ps-pen-sel").onclick=penToSelection;
    if($("ps-pen-fill"))$("ps-pen-fill").onclick=penFillPath;
    if($("ps-pen-stroke"))$("ps-pen-stroke").onclick=penStrokePath;
    if($("ps-pen-save"))$("ps-pen-save").onclick=penSavePath;
    if($("ps-pen-del"))$("ps-pen-del").onclick=penDeletePath;
    for(const b of optsBar.querySelectorAll("[data-lalign]"))b.onclick=()=>alignLayers(b.dataset.lalign);
  }

  function closeBrushPop(){brushes.close()}
  function toggleBrushPop(){brushes.toggle("settings")}
  function selectTextTool(dir){
    toolOpts.textDir=dir==="vertical"?"vertical":"horizontal";
    if(tool==="text"){syncToolGroups();renderToolOpts();drawOverlay();}
    else setTool(dir==="vertical"?"vtext":"text");
  }
  function setTool(t,explicitShape=false){
    // Editing a type layer from its thumbnail needs the full options bar.
    if(drawingMode?.on()&&!["brush","eraser","pencil","mixer","eyedropper","lasso","select","wand","move"].includes(t))drawingMode.exit();
    commitSelFloat();
    if(t==="shape"&&!explicitShape&&tool!=="shape"){
      const sd=editableShape(activeLayer());
      if(sd&&SHAPE_CYCLE.includes(sd.type))toolOpts.shapeType=sd.type;
    }
    let forcedDir="";
    if(t==="vtext"){forcedDir="vertical";t="text"}
    if(tool==="text"&&t!=="text")commitTextEdit();
    if(xform)commitTransform();
    if(brushes.opened())closeBrushPop();
    brushCursor.style.display="none";polygon=null;dragPreview=null;cropAngle=0;display.style.transform="";
    if(t!=="pen")penHover=null;
    if(forcedDir)toolOpts.textDir=forcedDir;
    tool=t;
    if(BRUSH_GROUP.includes(t))lastBrushTool=t;
    for(const b of $("ps-tools").querySelectorAll(".ps-tool")){
      let on=b.dataset.tool===t;
      if(t==="text")on=b.dataset.tool==="vtext"?toolOpts.textDir==="vertical":b.dataset.tool==="text"?toolOpts.textDir!=="vertical":false;
      b.setAttribute("aria-pressed",String(on));
    }
    syncToolGroups();
    canvasArea.style.cursor=t==="hand"?"grab":t==="move"?"move":t==="text"?"text":t==="eyedropper"?"copy":"crosshair";
    if(t==="crop"){cropRect=fitCropRatio(toolOpts.cropRatio);resetCropFieldInputs();}
    if(t!=="crop")cropRect=null;
    renderToolOpts();drawOverlay();
    if(t==="text"||t==="move")syncProperties();else positionTextFloat();
    if(drawingMode?.on())drawingMode.sync();
  }

  /* ---------- 指针交互（桌面鼠标 + 移动端双指缩放平移 + 自由变换 + 拉框文字） ---------- */
  const pointers=new Map();
  let pinchState=null,action=null;
  const ring=document.createElement("div");
  ring.className="ps-sample-ring";document.body.append(ring);
  function sample(e,pt){
    const px=dctx.getImageData(clamp(Math.floor(pt.x),0,W-1),clamp(Math.floor(pt.y),0,H-1),1,1).data;
    fgColor=rgbToHex(px[0],px[1],px[2]);syncSwatches();
    Object.assign(ring.style,{display:"block",left:e.clientX+"px",top:e.clientY+"px",
      borderTopColor:fgColor,borderBottomColor:action.old,borderLeftColor:action.old,borderRightColor:fgColor});
  }
  const rotateCursor='url("data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28"><path d="M5 20Q3 3 21 8L17 3M21 8L15 12M5 20L1 14M5 20L10 15" stroke="white" stroke-width="4" fill="none"/><path d="M5 20Q3 3 21 8L17 3M21 8L15 12M5 20L1 14M5 20L10 15" stroke="black" stroke-width="2" fill="none"/></svg>')+'") 12 12, crosshair';
  function canvasDoubleClick(e){
    if(e.target.closest(".ps-text-float,.ps-font-pop,.ps-text-editor,.ps-sel-float,.ps-scroll-x,.ps-scroll-y"))return;
    const pt=clientToCanvas(e.clientX,e.clientY);
    if(tool==="move"&&!xform&&!selection&&!editingMask&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey){
      const l=pickLayerAt(pt.x,pt.y),td=l?.textData;
      if(td&&!l.locked&&parent(l)?.locked!==true){
        e.preventDefault();focusLayers([l]);setTool("text");renderLayerList();
        openTextEditor(td.x,td.y,td.w,td.h,l,td.mode||"paragraph");return;
      }
    }
    if(xform&&!outsideTransform(pt))commitTransform();else if(polygon)finishPolygon();
    else if(tool==="pen"&&penPath){
      const pts=penPath.points;
      if(pts.length>1&&Math.hypot(pts.at(-1).x-pts.at(-2).x,pts.at(-1).y-pts.at(-2).y)*zoom<4)pts.pop();
      penHover=null;drawOverlay();renderPathsUI();
    }
  }
  canvasArea.addEventListener("dblclick",e=>{
    if(!e.sourceCapabilities?.firesTouchEvents)canvasDoubleClick(e);
  });
  function inBox(pt,b){return pt.x>=b.x&&pt.y>=b.y&&pt.x<=b.x+b.w&&pt.y<=b.y+b.h}
  function marquee(a){
    const box={x:Math.min(a.sx,a.ex),y:Math.min(a.sy,a.ey),w:Math.abs(a.sx-a.ex),h:Math.abs(a.sy-a.ey)};
    if(Math.max(box.w,box.h)*zoom<3){if(!a.extend)selectRow(null,false);drawOverlay();return}
    const list=layers.filter(l=>{
      if(a.extend&&chosen(l))return true;
      if(l.isFolder||!l.visible||hiddenParent(l))return false;
      const b=layerContentBounds(l);
      return b&&!(b.w===W&&b.h===H)&&b.x<box.x+box.w&&b.y<box.y+box.h&&b.x+b.w>box.x&&b.y+b.h>box.y;
    });
    focusLayers(list);renderLayerList();syncFXQuickPane();
    drawOverlay();
  }

  let inkCursorKey="",cursorPenColor="",cursorDrawColor=null,cursorSquare=null;
  function sizeInkCursor({w,h,angle}){
    const width=w*zoom,height=h*zoom,key=width.toFixed(2)+"|"+height.toFixed(2)+"|"+angle;
    if(key===inkCursorKey)return;
    inkCursorKey=key;
    brushCursor.style.transform="translate(-50%,-50%) rotate("+angle+"deg)";
    brushCursor.style.width=(w*zoom)+"px";brushCursor.style.height=(h*zoom)+"px";
  }
  function showBrushCursor(on){
    const next=on?"block":"none";
    if(brushCursor.style.display!==next)brushCursor.style.display=next;
  }
  function updateBrushCursor(e){
    const isCircle=["brush","pencil","eraser","clone","heal","histbrush","quick","replaceColor","mixer"].includes(tool)&&!e.altKey&&!spaceDown&&!xform;
    const drawing=inDrawing(),pen=e.pointerType==="pen",pressed=!!(e.buttons||action?.pointerType==="pen"||drawingMode?.contact());
    const cursor=drawing?drawingMode.prefs.cursor:"both";
    if(!isCircle||e.pointerType==="touch"||drawing&&((e.pointerType!=="pen"&&brushes.penOnly())||!["brush","eraser","pencil","mixer"].includes(tool)||
      cursor==="off"||cursor==="hover"&&pressed||cursor==="paint"&&!pressed)){
      showBrushCursor(false);return;
    }
    const drawColor=!!(drawing&&drawingMode.prefs.outline==="color");
    if(cursorDrawColor!==drawColor){cursorDrawColor=drawColor;brushCursor.classList.toggle("is-draw-color",drawColor)}
    if(cursorPenColor!==fgColor){cursorPenColor=fgColor;brushCursor.style.setProperty("--pen-color",fgColor)}
    const cfg=action?.cfg||(["brush","eraser"].includes(tool)&&!(tool==="eraser"&&toolOpts.eraserType==="pencil")?artInkConfig(tool):null);
    const shape=cfg?.shape||(tool==="pencil"?toolOpts.pencilShape:tool==="eraser"?toolOpts.eraserShape:"round");
    const point=drawing&&!pressed&&drawingMode.prefs.marker==="point";
    const square=!point&&shape==="square";
    if(cursorSquare!==square){cursorSquare=square;brushCursor.classList.toggle("is-square",square)}
    showBrushCursor(true);
    const left=e.clientX+"px",top=e.clientY+"px";
    if(brushCursor.style.left!==left)brushCursor.style.left=left;
    if(brushCursor.style.top!==top)brushCursor.style.top=top;
    if(point){sizeInkCursor({w:9/zoom,h:9/zoom,angle:0});return}
    const tip=action?.stroke?.footprint;
    if(tip?.w){sizeInkCursor(tip);return}
    if(cfg){
      // Pen hover and some WebKit pen samples have buttons === 0 even when
      // they carry pressure. Never turn such a sample into full mouse force.
      const pen=penSample(e);
      if(drawing&&!pressed&&pen&&!(pen.pressure>0))pen.pressure=recentInkPen?.pressure??.5;
      let [w,h]=ink.cursor(cfg,pen);
      if(drawing&&!pressed){w=Math.max(w,4/zoom);h=Math.max(h,4/zoom)}
      const roll=cfg.twistRoll&&pen&&Number.isFinite(pen.twist)?pen.twist:0;
      sizeInkCursor({w,h,angle:(cfg.angle||0)+roll});return;
    }
    const sz=tool==="pencil"?toolOpts.pencilSize:tool==="eraser"?toolOpts.eraserSize:tool==="clone"?toolOpts.cloneSize:tool==="replaceColor"?toolOpts.replaceSize:tool==="mixer"?toolOpts.mixerSize:tool==="heal"?toolOpts.healSize:tool==="histbrush"?toolOpts.histSize:toolOpts.quickSize;
    const d=drawing?artSize(sz,tool==="pencil"?128:200):sz;
    sizeInkCursor({w:d,h:d,angle:0});
  }
  canvasArea.addEventListener("pointerenter",e=>{if(inDrawing()&&e.pointerType==="pen"&&!e.buttons)updateBrushCursor(e)});
  canvasArea.addEventListener("pointerleave",()=>{brushCursor.style.display="none"});
  // Some tablet browsers end a hover stream without delivering a final move.
  canvasArea.addEventListener("pointerout",e=>{
    if(e.pointerType==="pen"&&!canvasArea.contains(e.relatedTarget))brushCursor.style.display="none";
  });
  canvasArea.addEventListener("pointercancel",()=>{brushCursor.style.display="none"});
  document.addEventListener("visibilitychange",()=>{if(document.hidden)brushCursor.style.display="none"});

  let longPressTimer=0,longPressOrigin=null,suppressMenuClickUntil=0,longPressConsumed=false;
  function cancelLongPress(){clearTimeout(longPressTimer);longPressTimer=0;longPressOrigin=null}
  // 长按菜单弹出后，手指抬起会产生一次合成 click，可能误点到刚好位于手指下方的菜单项，统一拦截一次
  document.addEventListener("click",e=>{
    if(performance.now()<suppressMenuClickUntil&&canvasArea.contains(e.target)){suppressMenuClickUntil=0;e.preventDefault();e.stopPropagation();e.stopImmediatePropagation()}
  },true);
  const LONGPRESS_BLOCK_TOOLS=new Set(["brush","pencil","eraser","clone","heal","histbrush","quick","replaceColor","mixer","fill","wand","gradient","shape","text","pen","crop","patch"]);
  function openCanvasContextMenu(x,y){
    if(!docs.length)return;
    if(xform){openTransformMenu(x,y);return}
    if((tool==="brush"||tool==="eraser"&&toolOpts.eraserType==="brush")&&!action){brushes.open("library",x,y);return}
    if(selection?.mask){openSelectionMenu(x,y);return}
  }
  function isPointInSelection(pt){
    if(!selection?.mask)return false;
    const ix=Math.floor(pt.x),iy=Math.floor(pt.y);
    if(ix<0||iy<0||ix>=W||iy>=H)return false;
    return maskOf(selection).getContext("2d").getImageData(ix,iy,1,1).data[3]>0;
  }
  function fullPhotoLayer(l){
    const r=layerPixels.read(l);
    if(r&&(r.x!==0||r.y!==0||r.canvas.width!==W||r.canvas.height!==H))return false;
    if(!l||l.mask||l.backing||!(r||l.canvas))return false;
    if(l._solid&&l._solidBox?.w===W&&l._solidBox?.h===H)return true;
    const c=makeCanvas(32,32),ctx=c.getContext("2d",{willReadFrequently:true});
    ctx.imageSmoothingQuality="medium";ctx.drawImage(r?.canvas||l.canvas,0,0,32,32);
    const data=ctx.getImageData(0,0,32,32).data;
    for(let i=3;i<data.length;i+=4)if(data[i]!==255)return false;
    return true;
  }
  function isFullOpaqueBase(l){
    return !!l&&l===layers[0]&&!l.isFolder&&!l.adjustment&&fullPhotoLayer(l);
  }

  // 移动端只接管绘画表面。文字输入、浮动控件仍可正常选字、粘贴和滚动。
  const nativeSurface=".ps-text-editor,.ps-text-bar,.ps-text-float,.ps-font-pop,.ps-sel-float,.ps-scroll-x,.ps-scroll-y,.ps-empty-home,textarea,input,select,button,a,[contenteditable=true]";
  const drawingSurface=e=>docs.length&&!e.target.closest(nativeSurface);
  let touchTap=null,previousTap=null,recentCanvasTouch=0;
  for(const eventName of ["touchstart","touchmove"]){
    canvasArea.addEventListener(eventName,e=>{
      if(!drawingSurface(e))return;
      recentCanvasTouch=performance.now();
      if(e.cancelable)e.preventDefault();
    },{capture:true,passive:false});
  }
  for(const eventName of ["dragstart","selectstart"]){
    canvasArea.addEventListener(eventName,e=>{if(drawingSurface(e))e.preventDefault()},{capture:true});
  }
  canvasArea.addEventListener("contextmenu",e=>{
    if(!drawingSurface(e))return;
    e.preventDefault();e.stopPropagation();
    // 触屏只允许应用自己的定时器打开一次菜单，避免原生长按与画笔、捏合竞争。
    if(e.pointerType==="touch"||e.sourceCapabilities?.firesTouchEvents||
       (recentCanvasTouch&&performance.now()-recentCanvasTouch<800&&!e.button))return;
    openCanvasContextMenu(e.clientX,e.clientY);
  },true);
  canvasArea.addEventListener("pointerdown",e=>{
    if(!drawingSurface(e)||e.pointerType!=="touch")return;
    recentCanvasTouch=performance.now();
    touchTap=e.isPrimary?{id:e.pointerId,x:e.clientX,y:e.clientY,at:recentCanvasTouch,tool}:null;
    if(!touchTap)previousTap=null;
  },true);
  canvasArea.addEventListener("pointermove",e=>{
    if(touchTap&&e.pointerId===touchTap.id&&Math.hypot(e.clientX-touchTap.x,e.clientY-touchTap.y)>8)touchTap=null;
    if(longPressOrigin&&Math.hypot(e.clientX-longPressOrigin.x,e.clientY-longPressOrigin.y)>8)cancelLongPress();
  },true);
  function finishCanvasTouch(e){
    if(e.pointerType!=="touch")return;
    const now=performance.now(),tap=touchTap;
    touchTap=null;
    if(!tap||tap.id!==e.pointerId||now-tap.at>325||pointers.size||tool!==tap.tool||!docs.length){previousTap=null;return}
    if(previousTap&&previousTap.tool===tool&&now-previousTap.at<355&&Math.hypot(previousTap.x-tap.x,previousTap.y-tap.y)<18){
      previousTap=null;canvasDoubleClick(e);
    }else previousTap=tap;
  }

  canvasArea.addEventListener("pointerdown",e=>{
    if(!docs.length)return;
    if(e.target.closest(".ps-text-editor,.ps-text-bar,.ps-text-float,.ps-font-pop,.ps-sel-float,.ps-scroll-x,.ps-scroll-y,.ps-empty-home"))return;
    if(inDrawing())brushCursor.style.display="none";
    const penRubber=e.pointerType==="pen"&&(e.button===5||!!(e.buttons&32))&&["brush","pencil","eraser","mixer"].includes(tool);
    if(e.button>1&&!penRubber)return;
    const drawing=["brush","eraser","pencil","mixer","replaceColor"].includes(tool);
    const penOnlyTouch=drawingMode?.on()&&e.pointerType!=="pen"&&!drawingMode.geometry()&&brushes.penOnly();
    if(drawing&&action?.pointerType==="pen"&&action.pointerId!==e.pointerId)return;
    if(drawing&&e.pointerType==="pen"&&pointers.size){
      cancelLongPress();cancelInk(action);pointers.clear();pinchState=null;action=null;
    }
    refreshViewRect();
    const pt0=clientToCanvas(e.clientX,e.clientY);
    if(penOnlyTouch){
      // 仅笔可画时，手指仍必须能双指缩放/平移：只登记触点用于捏合，不落笔。
      touchTap=null;previousTap=null;
      canvasArea.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
      if(pointers.size===2){
        cancelLongPress();cancelFloatDrag();cancelTextResize();cancelInk(action);
        disposeMovePreview(action);ring.style.display="none";action=null;dragPreview=null;drawOverlay();
        const [a,b]=[...pointers.values()];
        pinchState={dist:Math.hypot(b.x-a.x,b.y-a.y)||1,cx:(a.x+b.x)/2,cy:(a.y+b.y)/2,zoom,panX,panY};
      }
      return;
    }
    if(fillPickMode){
      const ix=clamp(Math.floor(pt0.x),0,W-1),iy=clamp(Math.floor(pt0.y),0,H-1);
      const px=dctx.getImageData(ix,iy,1,1).data;
      $("ps-fill-custom-color").value=rgbToHex(px[0],px[1],px[2]);
      fillPickMode=false;canvasArea.style.cursor="";
      fillDlg.showModal();toast("已吸取颜色 "+$("ps-fill-custom-color").value.toUpperCase());return;
    }
    canvasArea.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pointers.size===2){
      cancelLongPress();
      cancelFloatDrag();
      cancelTextResize();cancelInk(action);
      disposeMovePreview(action);ring.style.display="none";action=null;dragPreview=null;drawOverlay();
      const [a,b]=[...pointers.values()];
      pinchState={dist:Math.hypot(b.x-a.x,b.y-a.y)||1,cx:(a.x+b.x)/2,cy:(a.y+b.y)/2,zoom,panX,panY};
      return;
    }
    if(pointers.size>2)return;

    const pt=pt0;
    updateHud(pt.x,pt.y,true);

    // 触屏长按 = 右键：静止 520ms 触发（拖动超过 8px 自动取消）；绘图类工具不触发，避免和落笔按住冲突
    if(!inDrawing()&&e.pointerType==="touch"&&!spaceDown&&tool!=="hand"&&(xform||(selection?.mask&&!LONGPRESS_BLOCK_TOOLS.has(tool)))){
      cancelLongPress();longPressConsumed=false;
      const org={x:e.clientX,y:e.clientY};
      longPressOrigin=org;
      longPressTimer=setTimeout(()=>{
        longPressTimer=0;longPressOrigin=null;
        if(!pointers.has(e.pointerId)||pointers.size!==1||!docs.length||(!xform&&!selection?.mask))return;
        longPressConsumed=true;touchTap=null;previousTap=null;disposeMovePreview(action);
        if(selection?.mask&&!xform){
          if(action?.type==="move-sel-pixels"){cancelFloatDrag();action=null}
          else if(action&&(action.type==="select"||action.type==="lasso")){
            if(action.previous!==undefined)selection=action.previous;
            action=null;dragPreview=null;smartLines=[];drawOverlay();updateSelFloat();
          }else{action=null;dragPreview=null;smartLines=[];drawOverlay()}
        }else{action=null;dragPreview=null;smartLines=[];drawOverlay()}
        suppressMenuClickUntil=performance.now()+420;
        openCanvasContextMenu(org.x,org.y);
      },520);
    }

    if((spaceDown&&(e.ctrlKey||e.metaKey))||(!spaceDown&&tool==="zoom"&&e.button===0)){
      action={type:"zoom",z:zoom,x:e.clientX,y:e.clientY,out:e.altKey};return;
    }
    if(spaceDown||tool==="hand"||e.button===1||drawing&&e.pointerType!=="pen"&&brushes.penOnly()){
      action={type:"pan",sx:e.clientX,sy:e.clientY,panX,panY};
      canvasArea.style.cursor="grabbing";return;
    }

    // 自由变换手柄命中检测
    if(xform){
      if(xform.deform){startWarpDrag(xform,pt,e);return}
      const hs=getXformHandles(),hitR=14/zoom;
      const hit=hs.find(h=>Math.hypot(pt.x-h.x,pt.y-h.y)<=hitR);
      if(hit){
        action={type:"xform-"+hit.id,sx:pt.x,sy:pt.y,start:{...xform},snapTargets:collectSnapTargets(xform.layerId)};
        return;
      }
      action={type:outsideTransform(pt)?"xform-rot":"xform-move",sx:pt.x,sy:pt.y,start:{...xform},snapTargets:collectSnapTargets(xform.layerId)};
      return;
    }

    // 标尺拖出参考线
    if(e.target===rulerX||e.target===rulerY){
      const axis=e.target===rulerX?"h":"v";
      const g={axis,pos:axis==="h"?pt.y:pt.x};
      guides.push(g);showGuides=true;
      action={type:"guide",guide:g,snapTargets:guideSnapTargets(g)};
      drawOverlay();return;
    }

    const handle=textHandleAt(pt,e.pointerType==="touch"?18:10);
    if(handle){
      const layer=textEdit?null:activeLayer();
      action={type:"text-resize-"+handle.id,sx:pt.x,sy:pt.y,layer,start:cloneTextData(textEdit?.td||layer.textData)};
      e.preventDefault();return;
    }
    // 移动工具下点击已有参考线直接拖动调整（拖回标尺删除）
    if(tool==="move"&&showGuides&&guides.length){
      const gThr=7/zoom;
      const hitG=guides.find(g=>g.axis==="h"?Math.abs(pt.y-g.pos)<=gThr:Math.abs(pt.x-g.pos)<=gThr);
      if(hitG){action={type:"guide",guide:hitG,snapTargets:guideSnapTargets(hitG)};return}
    }

    if(!activeLayer()&&layers.length===1&&["select","lasso"].includes(tool))selectRow(layers[0],false);
    if(!activeLayer()&&["clone","brush","pencil","replaceColor","mixer","eraser","fill","gradient","wand","heal","patch","histbrush","quick"].includes(tool)&&!(e.altKey&&["brush","pencil","eraser"].includes(tool))){
      if(layers.length!==1){toast("请先选择要编辑的图层");return}
      selectRow(layers[0],false);
    }
    const layer=activeLayer();
    // Avoid acquiring a writable full bitmap for hit testing, moving or text input.
    const drawCtx=editingMask&&layer?.maskCtx?layer.maskCtx:["move","text","shape","select","lasso","eyedropper","pen","crop","hand","zoom"].includes(tool)?null:layer?.ctx;
    if(tool==="eyedropper"||(e.altKey&&["brush","pencil","eraser"].includes(tool))){
      action={type:"sample",old:fgColor};sample(e,pt);return;
    }
    if((!layer||layer.isFolder||layer.adjustment&&!editingMask)&&["clone","brush","pencil","replaceColor","mixer","eraser","gradient","fill","wand","heal","patch","histbrush","quick"].includes(tool)){
      toast("请先选择像素图层或蒙版");return;
    }
    if(["clone","brush","pencil","replaceColor","mixer","eraser","gradient","fill","heal","patch","histbrush","mosaic"].includes(tool)){
      if(drawing&&layer){
        if(!layer.visible||hiddenParent(layer)){toast("图层已隐藏，请先打开图层可见性");return}
        if(layer.locked||ancestorMatches(layer,g=>g.locked||g.pixelLock)){toast("图层已锁定");return}
        if(layer.alphaLock&&drawCtx===layer.ctx&&(tool==="eraser"||penRubber)){
          toast("透明像素已锁定，请先解锁再擦除");return;
        }
      }
      if(protectText())return;
    }
    const operation=(e.shiftKey&&e.altKey)?"intersect":e.shiftKey?"add":e.altKey?"subtract":(toolOpts.selMode||"replace");
    if(["select","lasso","wand"].includes(tool)){
      if(!polygon&&operation==="replace"&&selection&&isPointInSelection(pt)){
        const original=maskSelection(maskOf(selection));
        action={type:"move-selection",sx:pt.x,sy:pt.y,original,snapBounds:findContentBounds(original.mask,true),snapTargets:collectSnapTargets(null,{allLayers:true})};updateSelFloat();return;
      }
      if(tool==="lasso"&&toolOpts.lassoMode==="polygon"){
        if(!polygon)polygon={points:[],mode:operation};
        const p=polygon.points;
        if(p.length>2&&Math.hypot(pt.x-p[0].x,pt.y-p[0].y)<8/zoom){finishPolygon();return}
        p.push(pt);drawOverlay();return;
      }
    }
    if(tool==="heal"){
      healSrc=cloneCanvas(drawCtx.canvas);
      stampHeal(drawCtx,pt.x,pt.y,toolOpts.healSize,toolOpts.healHard);render();
      action={type:"heal",lx:pt.x,ly:pt.y,drawCtx};return;
    }
    if(tool==="patch"){
      if(selection?.mask&&isPointInSelection(pt)){
        action={type:"patch",sx:pt.x,sy:pt.y,base:cloneCanvas(drawCtx.canvas),mask:cloneCanvas(maskOf(selection)),drawCtx,lx:pt.x,ly:pt.y,moved:false};return;
      }
      toast("请先用选框或套索圈出要修补的区域，再在选区内按住拖动到干净区域");return;
    }
    if(tool==="quick"){
      quickAcc=new Uint8Array(W*H);
      action={type:"quick",sx:pt.x,sy:pt.y,lx:pt.x,ly:pt.y,previous:selection,operation,data:dctx.getImageData(0,0,W,H).data};
      quickFlood(action.data,quickAcc,pt.x,pt.y,toolOpts.quickTol);
      combineSelection({mask:quickAccToMask(quickAcc)},selection,operation);updateSelFloat();
      return;
    }
    if(tool==="histbrush"){
      if(layer.textData){layer.textData=null;renderLayerList()}
      const hs=history[histSourceIdx];let sl=hs?.layers.find(x=>x.id===layer.id);
      if(!sl?.canvas){for(let i=histSourceIdx+1;i<history.length;i++){const cd=history[i].layers.find(x=>x.id===layer.id);if(cd?.canvas){sl=cd;break}}}
      if(!sl?.canvas){toast("历史源中找不到当前图层，请先在「历史」面板点 ◎ 指定源");return}
      const source=sl.region?layerPixels.full(sl.region):sl.canvas;
      stampHist(drawCtx,pt.x,pt.y,toolOpts.histSize,60,source);render();
      action={type:"histbrush",lx:pt.x,ly:pt.y,drawCtx,src:source};return;
    }
    if(tool==="pen"){
      if(!penPath||penPath.closed)penPath={points:[],closed:false};
      const pts=penPath.points;
      if(pts.length>2&&Math.hypot(pt.x-pts[0].x,pt.y-pts[0].y)<9/zoom){penPath.closed=true;penHover=null;drawOverlay();renderPathsUI();return}
      pts.push({x:pt.x,y:pt.y,ix:pt.x,iy:pt.y,ox:pt.x,oy:pt.y});
      action={type:"pen-handle",idx:pts.length-1};drawOverlay();renderPathsUI();return;
    }
    if(tool==="clone"){
      if(e.altKey){
        cloneSrc={x:pt.x,y:pt.y,ox:0,oy:0};drawOverlay();toast("已取样图章源点，松开 Alt 后涂抹");return;
      }
      if(!cloneSrc){toast("请先按住 Alt 点击画布取样源点");return}
      cloneSrc.ox=cloneSrc.x-pt.x;cloneSrc.oy=cloneSrc.y-pt.y;
      stampClone(drawCtx,pt.x,pt.y,pt.x+cloneSrc.ox,pt.y+cloneSrc.oy,toolOpts.cloneSize);
      render();action={type:"clone",lx:pt.x,ly:pt.y};return;
    }
        if(tool==="fill"||tool==="wand"){
      if(tool==="wand"&&inDrawing()){
        action={type:"art-auto",drawCtx,sx:pt.x,sy:pt.y,x0:e.clientX,tolerance:toolOpts.tolerance,operation};
        return;
      }
      if(floodAction(drawCtx,pt.x,pt.y,toolOpts.tolerance,tool,operation)&&tool==="fill"){render();pushHistory("油漆桶填充")}
      return;
    }
    if(tool==="text"){
      // 防止浏览器的 mousedown 在 pointerdown 之后又把焦点从新建的输入框抢走。
      e.preventDefault();
      if(textEdit){
        // 2. 点击当前编辑框内部：原地定位光标 / 拖选文字 / 连按选词、行、段落或全部
        const local=new DOMMatrix(textEdit.td.matrix).inverse().transformPoint(pt);
        if(inBox(local,textEdit.td)){
          selectTypeAt(e,local);
          textEdit.pendingStyle=null;textEdit.caretOn=true;
          focusTextInput(textEdit.textarea);
          try{textEdit.textarea.setSelectionRange(Math.min(textEdit.selStart,textEdit.selEnd),Math.max(textEdit.selStart,textEdit.selEnd))}catch{}
          syncTextToolbars();drawOverlay();return;
        }
        commitTextEdit();
      }
      // 检查是否点击了画布上任意已有文字图层（支持旋转后逆变换命中）
      const hitTextLayer=layers.slice().reverse().find(l=>{
        const td=l.textData;
        if(!l.visible||!td||hiddenParent(l))return false;
        if(inBox(new DOMMatrix(td.matrix).inverse().transformPoint(pt),td))return true;
        // 初次编辑前，PSD 原字形可能落在估算框外。只读点击的像素，不扫描每个文字层。
        if(!td.psdText||l.textPreviewRaster===false)return false;
        const r=layerPixels.read(l);
        return r?layerPixels.at(r,Math.floor(pt.x),Math.floor(pt.y)):l.ctx.getImageData(Math.floor(pt.x),Math.floor(pt.y),1,1).data[3]>6;
      });
      if(hitTextLayer){
        focusLayers([hitTextLayer]);renderLayerList();
        openTextEditor(hitTextLayer.textData.x,hitTextLayer.textData.y,hitTextLayer.textData.w,hitTextLayer.textData.h,hitTextLayer,hitTextLayer.textData.mode||"paragraph",false,false,{
          x:pt.x,y:pt.y,tap:{time:e.timeStamp,x:e.clientX,y:e.clientY,kind:e.pointerType,count:1}
        });
        return;
      }
      const snapT=collectSnapTargets(null,{allLayers:true}),sp=snapPoint(pt.x,pt.y,snapT,e.ctrlKey||e.metaKey);
      action={type:"text-box",sx:sp.x,sy:sp.y,ex:sp.x,ey:sp.y,snapTargets:snapT};
      return;
    }
    if(!penRubber&&(tool==="replaceColor"||tool==="mixer")){
      const base=cloneCanvas(drawCtx.canvas),isMix=tool==="mixer";
      const maskEdit=!!(editingMask&&layer.maskCtx);
      const sz=isMix?artSize(toolOpts.mixerSize,200):toolOpts.replaceSize;
      const fh2=hexToRgb(fgColor);
      const act={type:tool,pointerId:e.pointerId,pointerType:e.pointerType,drawCtx,base,sz,
        layer,maskEdit,maskErase:maskEdit&&fh2[0]+fh2[1]+fh2[2]<380,locked:!!(layer.alphaLock&&!maskEdit),
        coverage:selection?maskOf(selection).getContext("2d"):null,wasSolid:layer._solid,solidBox:layer._solidBox,
        pressure:e.pointerType==="pen"?clamp(e.pressure,.04,1):1,hd:isMix?toolOpts.mixerHard:toolOpts.replaceHard,
        opacity:clamp(toolOpts.replaceOpacity/100,0,1),tol:toolOpts.replaceTol,mode:toolOpts.replaceMode||"hue",
        fgRGB:[fh2[0],fh2[1],fh2[2]],flow:toolOpts.mixerFlow,mix:toolOpts.mixerMix,wet:toolOpts.mixerWet,
        lx:pt.x,ly:pt.y,sx:pt.x,sy:pt.y};
      if(isMix){
        const samp=areaAvgColor(base,pt.x,pt.y,Math.max(3,sz*0.28)),wet=act.wet/100;
        act.mixCol=[act.fgRGB[0]*(1-wet)+samp[0]*wet,act.fgRGB[1]*(1-wet)+samp[1]*wet,act.fgRGB[2]*(1-wet)+samp[2]*wet];
      }
      if(e.shiftKey&&lastStroke?.ctx===drawCtx&&lastStroke.tool===tool)colorToolLine(act,lastStroke.x,lastStroke.y,pt.x,pt.y,sz);
      else for(const [sx,sy] of symmetryPoints(pt.x,pt.y))colorToolStamp(act,sx,sy,sz);
      const dr=e.shiftKey?null:strokeRect(pt.x,pt.y,pt.x,pt.y,sz);
      action=act;if(act.painted)render(dr);return;
    }
    if(penRubber||tool==="brush"||(tool==="eraser"&&toolOpts.eraserType!=="pencil")){
      startInk(e,pt,layer,drawCtx,penRubber||tool==="eraser");return;
    }
    if(tool==="pencil"||(tool==="eraser"&&toolOpts.eraserType==="pencil")){
      const isEP=tool==="eraser",toolKey=isEP?"eraser-pencil":"pencil";
      let col,erase,sz,op,shape,mode;
      if(isEP){
        col=editingMask?"#ffffff":fgColor;
        erase=editingMask?!!layer.maskCtx:true;
        sz=Math.max(1,Math.round(toolOpts.eraserSize));op=toolOpts.eraserOpacity;
        shape=toolOpts.eraserShape==="square"?"square":"round";mode="source-over";
      }else{
        const maskErase=editingMask&&layer.maskCtx&&hexToRgb(fgColor).reduce((a,b)=>a+b,0)<380;
        col=editingMask?"#ffffff":fgColor;
        erase=editingMask?maskErase:false;
        // Photoshop 铅笔特有的“自动抹除”：起笔像素已是前景色时，这一笔改用背景色绘制
        if(!editingMask&&toolOpts.pencilAutoErase){
          const ix=Math.floor(pt.x),iy=Math.floor(pt.y);
          if(ix>=0&&iy>=0&&ix<W&&iy<H){
            const d=drawCtx.getImageData(ix,iy,1,1).data,fr=hexToRgb(fgColor);
            if(d[3]>128&&Math.abs(d[0]-fr[0])+Math.abs(d[1]-fr[1])+Math.abs(d[2]-fr[2])<=36)col=bgColor;
          }
        }
        sz=artSize(Math.max(1,Math.round(toolOpts.pencilSize)),128);op=toolOpts.pencilOpacity;
        shape=toolOpts.pencilShape==="square"?"square":"round";mode=toolOpts.pencilMode||"source-over";
      }
      const px=Math.floor(pt.x),py=Math.floor(pt.y);
      const cov=makeCanvas(W,H),covCtx=cov.getContext("2d");
      const base=cloneCanvas(drawCtx.canvas);
      const tip=pencilTip(erase?"#ffffff":col,shape,sz);
      const act={type:"pencil",pointerId:e.pointerId,pointerType:e.pointerType,toolKey,layer,wasSolid:layer._solid,solidBox:layer._solidBox,sx:pt.x,sy:pt.y,lx:pt.x,ly:pt.y,lastPx:px,lastPy:py,sz,op,col,erase,shape,mode,drawCtx,cov,covCtx,base,tip};
      if(e.shiftKey&&lastStroke?.ctx===drawCtx&&lastStroke.tool===toolKey)
        pencilLineCoverage(covCtx,lastStroke.x,lastStroke.y,pt.x,pt.y,sz,col,erase,shape,tip,false);
      else stampPencilCoverage(covCtx,px+0.5,py+0.5,sz,col,erase,shape,tip);
      const dr=e.shiftKey?null:strokeRect(pt.x,pt.y,pt.x,pt.y,sz);
      action=act;applyPencilCoverage(act,dr);render(dr);
      return;
    }
    if(tool==="move"){
      // 0. 若存在活动选区且落在选区内，移动/复制该图层选区内的像素（保持浮动，停顿后再拖不破坏中途底层像素！）
      if(layer&&selection?.mask&&isPointInSelection(pt)&&!layer.isFolder&&!(layer.adjustment&&!editingMask)){
        if(protectText())return;
        const isMask=!!(editingMask&&layer.mask);
        if(selFloatBuf&&selFloatBuf.layer===layer&&selFloatBuf.editingMask===isMask&&!e.altKey){
          const fb=selFloatBuf.floatBounds||(selFloatBuf.floatBounds=findContentBounds(selFloatBuf.floatCanvas,true));
          action={type:"move-sel-pixels",sx:pt.x,sy:pt.y,startDx:selFloatBuf.dx,startDy:selFloatBuf.dy,lastDx:selFloatBuf.dx,lastDy:selFloatBuf.dy,
            snapBounds:fb?{x:selFloatBuf.bx+fb.x,y:selFloatBuf.by+fb.y,w:fb.w,h:fb.h}:null,snapTargets:collectSnapTargets(layer.id,{allLayers:true})};
          updateSelFloat();return;
        }
        commitSelFloat();
        const m=maskOf(selection);
        const sb=selectionBounds(selection);
        if(sb){
          const targetCanvas=isMask?layer.mask:layer.canvas;
          const tightFloat=makeCanvas(sb.w,sb.h),tc=tightFloat.getContext("2d");
          tc.drawImage(targetCanvas,-sb.x,-sb.y);
          tc.globalCompositeOperation="destination-in";tc.drawImage(m,-sb.x,-sb.y);
          if(hasOpaquePixels(tightFloat)){
            const base=cloneCanvas(targetCanvas);
            if(!e.altKey){dropLayerSolid(layer);const bc=base.getContext("2d");bc.globalCompositeOperation="destination-out";bc.drawImage(m,0,0)}
            const origPath=selection.path||maskSelection(m).path;
            const fb=findContentBounds(tightFloat,true);
            selFloatBuf={
              layer,editingMask:isMask,copy:e.altKey,
              baseCanvas:base,floatCanvas:tightFloat,origMask:m,origPath,liveMask:null,
              bx:sb.x,by:sb.y,bw:sb.w,bh:sb.h,dx:0,dy:0,moved:false,floatBounds:fb
            };
            action={type:"move-sel-pixels",sx:pt.x,sy:pt.y,startDx:0,startDy:0,lastDx:0,lastDy:0,
              snapBounds:fb?{x:sb.x+fb.x,y:sb.y+fb.y,w:fb.w,h:fb.h}:null,snapTargets:collectSnapTargets(layer.id,{allLayers:true})};
            updateSelFloat();return;
          }
        }
      }
      // 1. 若勾选了「显示变换控件」，点击角点/边点/旋转柄直接进入自由变换缩放旋转
      const extend=e.ctrlKey||e.shiftKey||e.metaKey;
      const live=frameLayer()?{handles:getTextEditHandles(layer.textData,true)}:getLiveMoveHandles();
      if(live&&!e.ctrlKey&&!e.metaKey){
        const hit=live.handles.find(h=>Math.hypot(pt.x-h.x,pt.y-h.y)<=9/zoom);
        if(hit){
          startTransform();
          if(xform){action={type:"xform-"+hit.id,sx:pt.x,sy:pt.y,start:{...xform},snapTargets:collectSnapTargets()};return}
        }
      }
      const picked=toolOpts.autoSelect||extend||!layer?pickLayerAt(pt.x,pt.y):layer;
      if(!picked||(!inBox(pt,{x:0,y:0,w:W,h:H}))||((toolOpts.autoSelect||extend)&&layers.length>1&&isFullOpaqueBase(picked)&&!e.altKey)){
        const snapT=collectSnapTargets(null,{allLayers:true});
        const sp=snapPoint(pt.x,pt.y,snapT,e.ctrlKey||e.metaKey);
        action={type:"marquee",sx:sp.x,sy:sp.y,ex:sp.x,ey:sp.y,extend,snapTargets:snapT};return;
      }
      if(extend||(!chosen(picked)&&!targets().includes(picked)))selectRow(picked,extend);
      if(extend&&!chosen(picked))return;
      action={type:"move",sx:pt.x,sy:pt.y,copy:e.altKey};return;
    }
    const previous=selection;
    if(tool==="select"){
      const snapT=collectSnapTargets(null,{allLayers:true});
      const sp=snapPoint(pt.x,pt.y,snapT,e.ctrlKey||e.metaKey);
      smartLines=[];pushSmartLine("v",sp.lineX);pushSmartLine("h",sp.lineY);
      selection={kind:toolOpts.selShape,x:sp.x,y:sp.y,w:0,h:0,inverted:false};
      action={previous,operation,type:"select",sx:sp.x,sy:sp.y,lx:pt.x,ly:pt.y,initShift:e.shiftKey,initAlt:e.altKey,
        snapTargets:snapT,startLineX:sp.lineX,startLineY:sp.lineY};
      drawOverlay();updateSelFloat();return;
    }
    if(tool==="lasso"){
      selection={kind:"lasso",x:pt.x,y:pt.y,w:1,h:1,points:[{x:pt.x,y:pt.y}],inverted:false};
      action={previous,operation,type:"lasso"};updateSelFloat();return;
    }
    if(tool==="crop"){
      const snapT=collectSnapTargets(null,{allLayers:true});
      const bypass=e.ctrlKey||e.metaKey||!snapEnabled;
      if(cropRect){
        const chs=getCropHandles(cropRect),hitR=18/zoom;
        const hit=chs.find(h=>Math.hypot(pt.x-h.x,pt.y-h.y)<=hitR);
        if(hit){action={type:"crop-"+hit.id,sx:pt.x,sy:pt.y,start:{...cropRect},snapTargets:snapT};return}
        if(pt.x>=cropRect.x&&pt.x<=cropRect.x+cropRect.w&&pt.y>=cropRect.y&&pt.y<=cropRect.y+cropRect.h){
          action={type:"crop-move",sx:pt.x,sy:pt.y,start:{...cropRect},snapTargets:snapT};return;
        }
        if(e.altKey){action={type:"crop-rotate",sx:pt.x,sy:pt.y,startAngle:cropAngle};return}
        // 框外普通点击/拖动改为重新拉出裁剪框，只有按住 Alt 拖动框外才会旋转（避免误旋转画面）
        const sp=snapPoint(pt.x,pt.y,snapT,bypass);
        cropSnapX=sp.lineX;cropSnapY=sp.lineY;
        cropRect={x:Math.round(sp.x),y:Math.round(sp.y),w:0,h:0};
        action={type:"crop-new",sx:sp.x,sy:sp.y,snapTargets:snapT,startLineX:sp.lineX,startLineY:sp.lineY};drawOverlay();return;
      }
      const sp=snapPoint(pt.x,pt.y,snapT,bypass);
      cropSnapX=sp.lineX;cropSnapY=sp.lineY;
      cropRect={x:Math.round(sp.x),y:Math.round(sp.y),w:0,h:0};
      action={type:"crop-new",sx:sp.x,sy:sp.y,snapTargets:snapT,startLineX:sp.lineX,startLineY:sp.lineY};drawOverlay();return;
    }
    if(tool==="shape"||tool==="gradient"){
      let snapT={xs:[],ys:[]},sp={x:pt.x,y:pt.y,lineX:null,lineY:null};
      if(tool==="shape"){
        snapT=collectSnapTargets(null,{allLayers:true});
        sp=snapPoint(pt.x,pt.y,snapT,e.ctrlKey||e.metaKey);
        if(toolOpts.shapeEdges!==false){sp.x=Math.round(sp.x);sp.y=Math.round(sp.y)}
        smartLines=[];pushSmartLine("v",sp.lineX);pushSmartLine("h",sp.lineY);drawOverlay();
      }
      action={type:tool,sx:sp.x,sy:sp.y,ex:sp.x,ey:sp.y,snapTargets:snapT,startLineX:sp.lineX,startLineY:sp.lineY};return;
    }
  });

  canvasArea.addEventListener("pointermove",e=>{
    if(action?.pointerId!=null&&action.pointerId!==e.pointerId)return;
    // 手形/空格平移：跳过笔刷光标、坐标换算与状态栏文本更新，避免每帧触发多次布局读取
    if(action?.type==="pan"&&pointers.size<2){
      if(!pointers.has(e.pointerId))return;
      pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
      brushCursor.style.display="none";
      panX=action.panX+(e.clientX-action.sx);panY=action.panY+(e.clientY-action.sy);viewManual=true;applyView();return;
    }
    if(!action?.stroke)updateBrushCursor(e);
    const pt=clientToCanvas(e.clientX,e.clientY);
    updateHud(pt.x,pt.y);
    if(!action){
      if(xform?.deform){
        if(xform.split){xform.splitPoint=warpPoint(xform,pt);drawOverlay()}
        canvasArea.style.cursor=xform.split||e.ctrlKey||e.metaKey?"crosshair":warpHit(xform,pt,9)?"grab":"move";
      }else if(xform)canvasArea.style.cursor=outsideTransform(pt)?rotateCursor:"move";
      else if(tool==="crop"&&cropRect)canvasArea.style.cursor=inBox(pt,cropRect)?"move":(e.altKey?rotateCursor:"crosshair");
      else if(tool==="zoom"||spaceDown&&e.ctrlKey)canvasArea.style.cursor=e.altKey?"zoom-out":"zoom-in";
      else if((tool==="move"||tool==="text")&&!spaceDown){
        const h=textHandleAt(pt,10);
        canvasArea.style.cursor=h?h.id+"-resize":tool==="text"?"text":"move";
      }
      if(polygon){dragPreview=c=>{
        c.save();c.strokeStyle="#187fff";c.lineWidth=2/zoom;c.beginPath();
        for(const p of polygon.points)c.lineTo(p.x,p.y);c.lineTo(pt.x,pt.y);c.stroke();c.restore();
      };drawOverlay()}
      if(tool==="pen"){penHover=pt;if(penPath)drawOverlay()}
    }
    if(!pointers.has(e.pointerId))return;
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});

    if(pointers.size===2&&pinchState){
      const [a,b]=[...pointers.values()];
      const dist=Math.hypot(b.x-a.x,b.y-a.y)||1,cx=(a.x+b.x)/2,cy=(a.y+b.y)/2;
      const vr=viewBox();
      const nextZoom=clamp(pinchState.zoom*(dist/pinchState.dist),0.08,64),scale=nextZoom/pinchState.zoom;
      zoom=nextZoom;
      panX=(cx-vr.left)-(pinchState.cx-vr.left-pinchState.panX)*scale;
      panY=(cy-vr.top)-(pinchState.cy-vr.top-pinchState.panY)*scale;viewManual=true;
      applyView();return;
    }
    if(!action)return;
    if(action.type==="art-auto"){
      const tol=clamp(action.tolerance+Math.round((e.clientX-action.x0)*.27),0,100);
      drawingMode.autoTolerance(tol);return;
    }
    if(action.type==="sample"){sample(e,pt);return}
    if(action.type==="heal"){
      const dist=Math.hypot(pt.x-action.lx,pt.y-action.ly),step=Math.max(2,toolOpts.healSize*0.22),n=Math.min(60,Math.max(1,Math.ceil(dist/step)));
      for(let i=1;i<=n;i++){const t=i/n;stampHeal(action.drawCtx,action.lx+(pt.x-action.lx)*t,action.ly+(pt.y-action.ly)*t,toolOpts.healSize,toolOpts.healHard)}
      action.lx=pt.x;action.ly=pt.y;render();return;
    }
    if(action.type==="patch"){
      const dx=Math.round(pt.x-action.sx),dy=Math.round(pt.y-action.sy);
      if(dx===action.dx&&dy===action.dy)return;
      action.dx=dx;action.dy=dy;action.moved=dx!==0||dy!==0;
      action.drawCtx.clearRect(0,0,W,H);action.drawCtx.drawImage(action.base,0,0);
      const tmp=cloneCanvas(action.base),tc=tmp.getContext("2d");
      tc.globalCompositeOperation="destination-in";tc.drawImage(action.mask,0,0);
      action.drawCtx.drawImage(tmp,dx,dy);render();return;
    }
    if(action.type==="quick"){
      if(Math.hypot(pt.x-action.lx,pt.y-action.ly)<Math.max(4,toolOpts.quickSize*0.3))return;
      action.lx=pt.x;action.ly=pt.y;
      quickFlood(action.data,quickAcc,pt.x,pt.y,toolOpts.quickTol);
      combineSelection({mask:quickAccToMask(quickAcc)},action.previous,action.operation);updateSelFloat();return;
    }
    if(action.type==="histbrush"){
      const dist=Math.hypot(pt.x-action.lx,pt.y-action.ly),step=Math.max(2,toolOpts.histSize*0.22),n=Math.min(80,Math.max(1,Math.ceil(dist/step)));
      for(let i=1;i<=n;i++){const t=i/n;stampHist(action.drawCtx,action.lx+(pt.x-action.lx)*t,action.ly+(pt.y-action.ly)*t,toolOpts.histSize,60,action.src)}
      action.lx=pt.x;action.ly=pt.y;render();return;
    }
    if(action.type==="pen-handle"){
      const p=penPath?.points[action.idx];if(!p)return;
      const dx=pt.x-p.x,dy=pt.y-p.y;
      if(Math.hypot(dx,dy)*zoom>3){p.ox=pt.x;p.oy=pt.y;p.ix=p.x-dx;p.iy=p.y-dy}
      drawOverlay();return;
    }
    if(action.type==="zoom"){
      const delta=e.clientX-action.x;
      if(Math.abs(delta)>2||action.drag){action.drag=true;setZoom(action.z*2**(delta/160),action.x,action.y)}
      return;
    }
    if(action.type==="text-select"&&textEdit){
      const local=new DOMMatrix(textEdit.td.matrix).inverse().transformPoint(pt);
      const idx=hitTestTextIndex(textEdit.layout||layoutRichText(measureCtx,textEdit.td),textEdit.td,local);
      textEdit.selStart=action.anchor;textEdit.selEnd=idx;
      textEdit.textarea.setSelectionRange(Math.min(action.anchor,idx),Math.max(action.anchor,idx));
      syncTextToolbars();drawOverlay();return;
    }
    if(action.type.startsWith("text-resize-")){
      const td=action.layer?.textData||textEdit?.td;
      if(!td)return;
      const mode=action.type.slice(12),st=action.start;
      const inv=new DOMMatrix(st.matrix).inverse();
      const p0=inv.transformPoint({x:action.sx,y:action.sy}),p1=inv.transformPoint(pt);
      const dx=p1.x-p0.x,dy=p1.y-p0.y;
      let x1=st.x,y1=st.y,x2=st.x+st.w,y2=st.y+st.h;
      if(mode.includes("w"))x1=Math.min(x2-32,st.x+dx);
      if(mode.includes("e"))x2=Math.max(x1+32,st.x+st.w+dx);
      if(mode.includes("n"))y1=Math.min(y2-28,st.y+dy);
      if(mode.includes("s"))y2=Math.max(y1+28,st.y+st.h+dy);
      const box={x:Math.round(x1),y:Math.round(y1),w:Math.round(x2-x1),h:Math.round(y2-y1)};
      action.dirty=Object.keys(box).some(k=>box[k]!==st[k]);
      Object.assign(td,box,{mode:action.dirty?"paragraph":st.mode});
      if(action.layer){drawTextToLayer(action.layer,td);render()}else syncTextEditLive();
      return;
    }
    if(action.type==="move-sel-pixels"&&selFloatBuf){
      let dx=Math.round(action.startDx+pt.x-action.sx),dy=Math.round(action.startDy+pt.y-action.sy);
      if(action.snapBounds){
        const sn=snapBox(action.snapBounds.x+dx,action.snapBounds.y+dy,action.snapBounds.w,action.snapBounds.h,action.snapTargets,e.ctrlKey||e.metaKey);
        dx=Math.round(dx+sn.dx);dy=Math.round(dy+sn.dy);
      }
      if(dx===action.lastDx&&dy===action.lastDy)return;
      action.lastDx=dx;action.lastDy=dy;
      selFloatBuf.dx=dx;selFloatBuf.dy=dy;selFloatBuf.moved=true;
      if(!floatFrame)floatFrame=requestAnimationFrame(()=>{
        floatFrame=0;
        if(action?.type==="move-sel-pixels"&&selFloatBuf){paintSelFloat();render()}
      });
      return;
    }
    if(action.type==="move-selection"){
      let dx=Math.round(pt.x-action.sx),dy=Math.round(pt.y-action.sy);
      if(action.snapBounds){
        const sn=snapBox(action.snapBounds.x+dx,action.snapBounds.y+dy,action.snapBounds.w,action.snapBounds.h,action.snapTargets,e.ctrlKey||e.metaKey);
        dx=Math.round(dx+sn.dx);dy=Math.round(dy+sn.dy);
      }
      const mask=makeCanvas(W,H);mask.getContext("2d").drawImage(action.original.mask,dx,dy);
      const path=new Path2D();path.addPath(action.original.path,new DOMMatrix().translate(dx,dy));
      selection={mask,path};drawOverlay();return;
    }
    if(action.type==="pan"){panX=action.panX+(e.clientX-action.sx);panY=action.panY+(e.clientY-action.sy);viewManual=true;applyView();return}
    if(action.type==="guide"){
      let pos=action.guide.axis==="h"?pt.y:pt.x,hit=null;
      if(snapEnabled&&!e.ctrlKey&&!e.metaKey&&action.snapTargets){
        const r=cropSnapEdge(pos,action.guide.axis==="h"?"h":"v",Math.max(4,8/zoom),action.snapTargets);
        if(r.hit!=null){pos=r.val;hit=r.hit}
      }
      action.guide.pos=Math.round(pos);
      smartLines=[];if(hit!=null)pushSmartLine(action.guide.axis,hit);
      updateHud(pt.x,pt.y);drawOverlay();return;
    }

    if(action.type.startsWith("xform-")&&xform){
      const mode=action.type.slice(6),st=action.start;
      if(mode==="grid"){dragWarp(xform,action,pt);return}
      if(mode==="move"){
        const dx=pt.x-action.sx,dy=pt.y-action.sy;
        let ncx=st.cx+dx,ncy=st.cy+dy;
        if(inDrawing()&&drawingMode.prefs.magnet){
          const d=Math.hypot(dx,dy),step=Math.PI/12,angle=Math.round(Math.atan2(dy,dx)/step)*step;
          ncx=st.cx+Math.cos(angle)*d;ncy=st.cy+Math.sin(angle)*d;
        }
        const bw=xform.bw*xform.sx,bh=xform.bh*xform.sy;
        const sn=snapBox(ncx-bw/2,ncy-bh/2,bw,bh,action.snapTargets,e.ctrlKey||e.metaKey);
        xform.cx=ncx+sn.dx;xform.cy=ncy+sn.dy;
      }
      else if(mode==="rot"){
        const a0=Math.atan2(action.sy-st.cy,action.sx-st.cx),a1=Math.atan2(pt.y-st.cy,pt.x-st.cx);
        xform.rot=st.rot+(a1-a0);
        if(e.shiftKey)xform.rot=Math.round(xform.rot/(Math.PI/12))*(Math.PI/12);
      }else{
        smartLines=[];
        const c=Math.cos(st.rot),s=Math.sin(st.rot),dx=pt.x-action.sx,dy=pt.y-action.sy;
        const hx=mode.includes("w")?-1:mode.includes("e")?1:0,hy=mode.includes("n")?-1:mode.includes("s")?1:0;
        const skewOn=Math.abs(st.skewH||0)>1e-8||Math.abs(st.skewV||0)>1e-8;
        if(skewOn&&(hx||hy)){
          // 斜切状态下拖动手柄：先逆旋转、再逆斜切，换算到缩放前的局部轴向，避免手柄与指针方向错位/跳变
          const sh=Math.tan(st.skewH||0),sv=Math.tan(st.skewV||0),k=e.altKey?2:1;
          const fx=st.flipX?-1:1,fy=st.flipY?-1:1;
          const d1x=dx*c+dy*s,d1y=dy*c-dx*s;
          const d2x=d1x-sh*d1y,d2y=d1y-sv*d2x;
          let nsx=hx?clamp(st.sx+d2x/(fx*hx*st.bw*k/2),0.01,20):st.sx;
          let nsy=hy?clamp(st.sy+d2y/(fy*hy*st.bh*k/2),0.01,20):st.sy;
          const corner=!!(hx&&hy),locked=st.lockRatio!==false,uniform=(corner||inDrawing())?(e.shiftKey?!locked:locked):false;
          if(uniform){
            const w=st.bw*st.sx,h=st.bh*st.sy;
            const r=hx&&hy?((nsx/st.sx)*w*w+(nsy/st.sy)*h*h)/(w*w+h*h):hx?nsx/st.sx:nsy/st.sy;
            nsx=clamp(st.sx*r,0.01,20);nsy=clamp(st.sy*r,0.01,20);
          }
          xform.sx=nsx;xform.sy=nsy;
          if(!e.altKey){
            const ox=hx*(xform.sx-st.sx)*fx*st.bw/2,oy=hy*(xform.sy-st.sy)*fy*st.bh/2;
            const ky=sv*ox+oy,kx=ox+sh*ky;
            xform.cx=st.cx+kx*c-ky*s;xform.cy=st.cy+kx*s+ky*c;
          }
          smartLines=[];paintTransform();renderToolOpts();return;
        }
        const k=e.altKey?2:1,w=st.bw*st.sx,h=st.bh*st.sy;
        let rx=1+k*hx*(dx*c+dy*s)/w,ry=1+k*hy*(dy*c-dx*s)/h;
        const corner=!!(hx&&hy),locked=st.lockRatio!==false;
        const uniform=(corner||inDrawing())?(e.shiftKey?!locked:locked):false;
        if(uniform)rx=ry=hx&&hy?(rx*w*w+ry*h*h)/(w*w+h*h):hx?rx:ry;
        // 用对侧锚点到拖动手柄的向量计算比例，吸附时保持锚点不动。
        const vx=(hx*w*c-hy*h*s)/k,vy=(hx*w*s+hy*h*c)/k;
        const ax=st.cx-(e.altKey?0:vx/2),ay=st.cy-(e.altKey?0:vy/2);
        const hits=[];
        if(snapEnabled&&!e.ctrlKey&&!e.metaKey&&action.snapTargets&&(uniform||Math.abs(st.rot)<1e-6)){
          function near(axis,origin,span,ratio,lines){
            if(Math.abs(span)<1e-6)return;
            for(const pos of lines){
              const r=(pos-origin)/span,dist=Math.abs(r-ratio)*(uniform?Math.hypot(vx,vy):Math.abs(span));
              if(r>0&&dist*zoom<=(inDrawing()?drawingMode.prefs.distance:9))hits.push({axis,pos,r,dist});
            }
          }
          near("v",ax,vx,rx,action.snapTargets.xs);near("h",ay,vy,ry,action.snapTargets.ys);
          hits.sort((a,b)=>a.dist-b.dist);
          if(uniform&&hits.length)rx=ry=hits[0].r;
          else if(!uniform){rx=hits.find(p=>p.axis==="v")?.r??rx;ry=hits.find(p=>p.axis==="h")?.r??ry}
        }
        if(uniform)rx=ry=clamp(rx,0.01/Math.min(st.sx,st.sy),20/Math.max(st.sx,st.sy));
        xform.sx=clamp(rx*st.sx,0.01,20);xform.sy=clamp(ry*st.sy,0.01,20);
        const ox=e.altKey?0:hx*(xform.sx*st.bw-w)/2,oy=e.altKey?0:hy*(xform.sy*st.bh-h)/2;
        xform.cx=st.cx+ox*c-oy*s;xform.cy=st.cy+ox*s+oy*c;
        smartLines=hits.filter(p=>Math.abs(p.r-(p.axis==="v"?xform.sx/st.sx:xform.sy/st.sy))<1e-7);
      }
      paintTransform();renderToolOpts();return;
    }

    const layer=activeLayer();
    if(action.type==="replaceColor"||action.type==="mixer"){
      const dr=strokeRect(action.lx,action.ly,pt.x,pt.y,action.sz);
      if(dr)colorToolLine(action,action.lx,action.ly,pt.x,pt.y,action.sz,e.pointerType==="pen"?clamp(e.pressure,.04,1):1);
      action.lx=pt.x;action.ly=pt.y;if(dr&&action.painted)render(dr);return;
    }
    if(action.stroke){
      moveInk(action,e,pt);
    }else if(action.type==="pencil"){
      let tx=pt.x,ty=pt.y;
      if(e.shiftKey){
        action.axis??=Math.abs(tx-action.sx)>Math.abs(ty-action.sy)?"x":"y";
        if(action.axis==="x")ty=action.sy;else tx=action.sx;
      }else action.axis=null;
      const px=Math.floor(tx),py=Math.floor(ty);
      if(px===action.lastPx&&py===action.lastPy)return;
      const dr=strokeRect(action.lx,action.ly,tx,ty,action.sz);
      if(dr)pencilLineCoverage(action.covCtx,action.lx,action.ly,tx,ty,action.sz,action.col,action.erase,action.shape,action.tip,true);
      action.lastPx=px;action.lastPy=py;action.lx=tx;action.ly=ty;
      if(dr){applyPencilCoverage(action,dr);render(dr)}
    }else if(action.type==="clone"){
      const cctx=editingMask&&layer.maskCtx||layer.ctx,dist=Math.hypot(pt.x-action.lx,pt.y-action.ly),step=Math.max(2,toolOpts.cloneSize*0.22),n=Math.min(80,Math.max(1,Math.ceil(dist/step)));
      for(let i=1;i<=n;i++){const t=i/n,x=action.lx+(pt.x-action.lx)*t,y=action.ly+(pt.y-action.ly)*t;stampClone(cctx,x,y,x+cloneSrc.ox,y+cloneSrc.oy,toolOpts.cloneSize)}
      action.lx=pt.x;action.ly=pt.y;render();
    }else if(action.type==="move"){
      if(!action.items){
        if(Math.hypot(pt.x-action.sx,pt.y-action.sy)*zoom<2)return;
        const movable=targets().filter(l=>!l.lockPos);
        if(!movable.length){action=null;toast("所选图层已锁定位置");return}
        if(action.copy)copyLayers({linkedSmart:true});
        const moveList=targets().filter(l=>!l.lockPos);
        action.items=moveList.map(moveSnapshot);action.bounds=unionBounds(moveList);action.snapTargets=collectSnapTargets();
        action.preview=prepareMovePreview(action.items);
      }
      let dx=Math.round(pt.x-action.sx),dy=Math.round(pt.y-action.sy);
      if(action.bounds){
        const sn=snapBox(action.bounds.x+dx,action.bounds.y+dy,action.bounds.w,action.bounds.h,action.snapTargets,e.ctrlKey||e.metaKey);
        dx=Math.round(dx+sn.dx);dy=Math.round(dy+sn.dy);
      }
      if(dx===action.lastDx&&dy===action.lastDy)return;
      action.lastDx=dx;action.lastDy=dy;
      // 每帧最多重绘一次：高采样率鼠标 / 触屏一次拖动会连发多个 pointermove，合并到 rAF 后只重算最后一帧
      if(!action.raf){
        const current=action;
        action.raf=requestAnimationFrame(()=>{
          if(action!==current)return;
          action.raf=0;
          const ndx=action.lastDx||0,ndy=action.lastDy||0;
          const pdx=action.renderedDx||0,pdy=action.renderedDy||0;
          if(!action.preview&&ndx===pdx&&ndy===pdy)return;
          if(action.preview){
            app.dataset.moveRenderer=action.preview.draw(ndx/W,ndy/H);
            // The preview lives outside the full-resolution composite until release.
            drawOverlay();return;
          }
          app.dataset.moveRenderer="full";
          moveItems(action.items,ndx,ndy,false);
          // 只重绘旧位置到新位置覆盖的脏矩形；大图拖动小形状/毛玻璃矩形时不再整幅 17MP 重合成
          let dirty=null;
          if(action.bounds&&action.bounds.w>0&&action.bounds.h>0){
            const pad=moveDirtyPadding(action.items),b=action.bounds;
            const x0=Math.min(b.x+pdx,b.x+ndx)-pad,y0=Math.min(b.y+pdy,b.y+ndy)-pad;
            const x1=Math.max(b.x+b.w+pdx,b.x+b.w+ndx)+pad,y1=Math.max(b.y+b.h+pdy,b.y+b.h+ndy)+pad;
            dirty={x:x0,y:y0,w:x1-x0,h:y1-y0};
          }
          render(moveDamage(action.items,ndx,ndy,pdx,pdy)||dirty);
          action.renderedDx=ndx;action.renderedDy=ndy;
        });
      }
    }else if(action.type==="select"){
      // 区分按键时序：拖动前按下的 Shift/Alt 用于加减交叉；开始拉框后再按 Shift/Alt 才约束正方/从中心绘制
      if(!e.shiftKey)action.initShift=false;
      if(!e.altKey)action.initAlt=false;
      if(spaceDown){
        action.sx+=pt.x-action.lx;action.sy+=pt.y-action.ly;
      }
      action.lx=pt.x;action.ly=pt.y;
      let px=pt.x,py=pt.y,hitX=null,hitY=null;
      const freeSnap=e.shiftKey||e.altKey?false:snapEnabled&&!e.ctrlKey&&!e.metaKey&&!!action.snapTargets&&!spaceDown;
      if(freeSnap){
        const sp=snapPoint(px,py,action.snapTargets,false);
        if(sp.lineX!=null){px=sp.x;hitX=sp.lineX}
        if(sp.lineY!=null){py=sp.y;hitY=sp.lineY}
      }
      smartLines=[];
      if(freeSnap){pushSmartLine("v",action.startLineX);pushSmartLine("h",action.startLineY)}
      pushSmartLine("v",hitX);pushSmartLine("h",hitY);
      let dx=px-action.sx,dy=py-action.sy;
      if(e.shiftKey&&!action.initShift){const s=Math.max(Math.abs(dx),Math.abs(dy));dx=dx<0?-s:s;dy=dy<0?-s:s}
      let x0,y0,x1,y1;
      if(e.altKey&&!action.initAlt){x0=action.sx-Math.abs(dx);x1=action.sx+Math.abs(dx);y0=action.sy-Math.abs(dy);y1=action.sy+Math.abs(dy)}
      else{x0=Math.min(action.sx,action.sx+dx);x1=Math.max(action.sx,action.sx+dx);y0=Math.min(action.sy,action.sy+dy);y1=Math.max(action.sy,action.sy+dy)}
      const x=clamp(x0,0,W),y=clamp(y0,0,H),ex=clamp(x1,0,W),ey=clamp(y1,0,H);
      selection={kind:toolOpts.selShape,x,y,w:ex-x,h:ey-y,inverted:false};
      const rw=Math.round(ex-x),rh=Math.round(ey-y);
      dragPreview=ctx=>{
        ctx.save();
        const fs=Math.max(10,12/zoom);
        ctx.font=`600 ${fs}px system-ui,sans-serif`;
        const txt=`W: ${rw} px  H: ${rh} px`;
        const tw=ctx.measureText(txt).width+12/zoom,th=fs+8/zoom;
        const bx=clamp(ex+6/zoom,4/zoom,W-tw-4/zoom),by=clamp(ey+6/zoom,4/zoom,H-th-4/zoom);
        ctx.fillStyle="rgba(16,32,60,.86)";ctx.fillRect(bx,by,tw,th);
        ctx.fillStyle="#fff";ctx.textBaseline="top";ctx.fillText(txt,bx+6/zoom,by+4/zoom);
        ctx.restore();
      };
      drawOverlay();
    }else if(action.type==="lasso"){
      selection.points.push({x:clamp(pt.x,0,W),y:clamp(pt.y,0,H)});drawOverlay();
    }else if(action.type==="text-box"||action.type==="marquee"){
      let ex=pt.x,ey=pt.y;
      if(snapEnabled&&!e.ctrlKey&&!e.metaKey&&action.snapTargets){
        const sp=snapPoint(ex,ey,action.snapTargets,false);
        smartLines=[];pushSmartLine("v",sp.lineX);pushSmartLine("h",sp.lineY);
        ex=sp.x;ey=sp.y;
      }else smartLines=[];
      action.ex=ex;action.ey=ey;
      dragPreview=(ctx,lw)=>{
        ctx.save();ctx.strokeStyle="#2563eb";ctx.lineWidth=lw*1.4;ctx.setLineDash([5/zoom,4/zoom]);
        ctx.strokeRect(Math.min(action.sx,action.ex),Math.min(action.sy,action.ey),Math.abs(action.ex-action.sx),Math.abs(action.ey-action.sy));
        ctx.restore();
      };
      drawOverlay();
    }else if(action.type.startsWith("crop-")){
      const mode=action.type.slice(5),tg=action.snapTargets||{xs:[],ys:[]};
      const canSnap=snapEnabled&&!e.ctrlKey&&!e.metaKey&&!!action.snapTargets;
      const thr=Math.max(4,8/zoom);
      if(mode==="rotate"){
        const a=Math.atan2(pt.y-H/2,pt.x-W/2)-Math.atan2(action.sy-H/2,action.sx-W/2);
        rotateCrop(action.startAngle+Math.atan2(Math.sin(a),Math.cos(a))*180/Math.PI);
        $("ps-angle").value=cropAngle;
      }else if(mode==="move"){
        const st=action.start;
        const nx=st.x+pt.x-action.sx,ny=st.y+pt.y-action.sy;
        let bx=clamp(nx,-st.w+16,W-16),by=clamp(ny,-st.h+16,H-16),lineX=null,lineY=null;
        if(canSnap){
          let bd=thr+0.001;
          for(const g of tg.xs)for(const off of [0,st.w/2,st.w]){
            const cand=g-off,d=Math.abs(nx-cand);if(d<=thr&&d<bd){bd=d;bx=cand;lineX=g}
          }
          bd=thr+0.001;
          for(const g of tg.ys)for(const off of [0,st.h/2,st.h]){
            const cand=g-off,d=Math.abs(ny-cand);if(d<=thr&&d<bd){bd=d;by=cand;lineY=g}
          }
        }
        bx=clamp(bx,-st.w+16,W-16);by=clamp(by,-st.h+16,H-16);
        cropSnapX=lineX;cropSnapY=lineY;
        cropRect={x:Math.round(bx),y:Math.round(by),w:st.w,h:st.h};
      }else if(mode==="new"){
        const sx0=action.sx,sy0=action.sy;
        let dx=pt.x-sx0,dy=pt.y-sy0;
        let lineX=canSnap?action.startLineX:null,lineY=canSnap?action.startLineY:null;
        if(toolOpts.cropRatio!=="free"){
          const r=Number(toolOpts.cropRatio);dy=(Math.abs(dx)/r)*(dy<0?-1:1);
          if(canSnap){
            const hx=cropSnapEdge(sx0+dx,"v",thr,tg),hy=cropSnapEdge(sy0+dy,"h",thr,tg);
            const ddx=hx.hit!=null?Math.abs(hx.val-(sx0+dx)):Infinity,ddy=hy.hit!=null?Math.abs(hy.val-(sy0+dy)):Infinity;
            const dirX=Math.sign(dx)||1,dirY=Math.sign(dy)||1;
            if(ddx<=ddy&&hx.hit!=null){const ndx=hx.val-sx0;dx=ndx;dy=dirY*Math.abs(ndx)/r;lineX=hx.hit}
            else if(hy.hit!=null){const ndy=hy.val-sy0;dy=ndy;dx=dirX*Math.abs(ndy)*r;lineY=hy.hit}
          }
        }else if(canSnap){
          const hx=cropSnapEdge(sx0+dx,"v",thr,tg),hy=cropSnapEdge(sy0+dy,"h",thr,tg);
          if(hx.hit!=null){dx=hx.val-sx0;lineX=hx.hit}
          if(hy.hit!=null){dy=hy.val-sy0;lineY=hy.hit}
        }
        cropSnapX=lineX;cropSnapY=lineY;
        const px=sx0+dx,py=sy0+dy;
        // 允许拉出画布外：裁剪框坐标不再限制在 0..W / 0..H，应用时直接扩展画布
        const x=Math.min(sx0,px),y=Math.min(sy0,py);
        const ex=Math.max(sx0,px),ey=Math.max(sy0,py);
        cropRect={x:Math.round(x),y:Math.round(y),w:clamp(Math.round(ex-x),8,16384),h:clamp(Math.round(ey-y),8,16384)};
      }else if(e.altKey){
        const st=action.start,cx=st.x+st.w/2,cy=st.y+st.h/2;
        let w=/w|e/.test(mode)?Math.abs(pt.x-cx)*2:st.w,h=/s|n/.test(mode)?Math.abs(pt.y-cy)*2:st.h;
        w=clamp(w,8,16384);h=clamp(h,8,16384);
        if(toolOpts.cropRatio!=="free"){
          const r=+toolOpts.cropRatio;w=Math.min(16384,16384*r,/w|e/.test(mode)?w:h*r);h=w/r;
          if(h>16384){h=16384;w=h*r}
        }
        cropSnapX=null;cropSnapY=null;
        cropRect={x:Math.round(cx-w/2),y:Math.round(cy-h/2),w:Math.round(w),h:Math.round(h)};
      }else{
        const st=action.start;
        let x1=st.x,y1=st.y,x2=st.x+st.w,y2=st.y+st.h;
        if(mode.includes("w"))x1=Math.min(Math.round(pt.x),x2-8);
        if(mode.includes("e"))x2=Math.max(Math.round(pt.x),x1+8);
        if(mode.includes("n"))y1=Math.min(Math.round(pt.y),y2-8);
        if(mode.includes("s"))y2=Math.max(Math.round(pt.y),y1+8);
        if(x2-x1>16384)x2=x1+16384;if(y2-y1>16384)y2=y1+16384;
        cropSnapX=null;cropSnapY=null;
        if(toolOpts.cropRatio==="free"){
          if(canSnap){
            if(mode.includes("w")){const r=cropSnapEdge(x1,"v",thr,tg);if(r.hit!=null&&r.val<=x2-8&&x2-r.val<=16384){x1=r.val;cropSnapX=r.hit}}
            if(mode.includes("e")){const r=cropSnapEdge(x2,"v",thr,tg);if(r.hit!=null&&r.val>=x1+8&&r.val-x1<=16384){x2=r.val;cropSnapX=r.hit}}
            if(mode.includes("n")){const r=cropSnapEdge(y1,"h",thr,tg);if(r.hit!=null&&r.val<=y2-8&&y2-r.val<=16384){y1=r.val;cropSnapY=r.hit}}
            if(mode.includes("s")){const r=cropSnapEdge(y2,"h",thr,tg);if(r.hit!=null&&r.val>=y1+8&&r.val-y1<=16384){y2=r.val;cropSnapY=r.hit}}
          }
        }else{
          const r=Number(toolOpts.cropRatio);
          if(mode==="n"||mode==="s"){const nw=Math.round((y2-y1)*r),cx=(x1+x2)/2;x1=Math.round(cx-nw/2);x2=x1+nw}
          else{const nh=Math.round((x2-x1)/r);if(mode.includes("n"))y1=y2-nh;else y2=y1+nh}
          if(x2-x1>16384){const cx=(x1+x2)/2;x1=Math.round(cx-8192);x2=x1+16384}
          if(y2-y1>16384){const cy=(y1+y2)/2;y1=Math.round(cy-8192);y2=y1+16384}
          if(canSnap){
            const hx=(mode.includes("w")||mode.includes("e"))?cropSnapEdge(mode.includes("w")?x1:x2,"v",thr,tg):{val:0,hit:null};
            const hy=(mode.includes("n")||mode.includes("s"))?cropSnapEdge(mode.includes("n")?y1:y2,"h",thr,tg):{val:0,hit:null};
            const dx=hx.hit!=null?Math.abs(hx.val-(mode.includes("w")?x1:x2)):Infinity;
            const dy=hy.hit!=null?Math.abs(hy.val-(mode.includes("n")?y1:y2)):Infinity;
            const cx=(x1+x2)/2,cy=(y1+y2)/2;
            if(dx<=dy&&hx.hit!=null){
              const nx=hx.val,nw=mode.includes("w")?x2-nx:nx-x1,nh=nw/r;
              if(nw>=8&&nh>=8&&nw<=16384&&nh<=16384){
                if(mode.includes("w"))x1=nx;else x2=nx;
                if(mode.includes("n"))y1=y2-nh;else if(mode.includes("s"))y2=y1+nh;else{y1=cy-nh/2;y2=cy+nh/2}
                cropSnapX=hx.hit;
              }
            }else if(hy.hit!=null){
              const ny=hy.val,nh=mode.includes("n")?y2-ny:ny-y1,nw=nh*r;
              if(nw>=8&&nh>=8&&nw<=16384&&nh<=16384){
                if(mode.includes("n"))y1=ny;else y2=ny;
                if(mode.includes("w"))x1=x2-nw;else if(mode.includes("e"))x2=x1+nw;else{x1=cx-nw/2;x2=cx+nw/2}
                cropSnapY=hy.hit;
              }
            }
          }
        }
        cropRect={x:Math.round(x1),y:Math.round(y1),w:Math.max(8,Math.round(x2-x1)),h:Math.max(8,Math.round(y2-y1))};
      }
      syncCropFieldInputs();
      drawOverlay();
    }else if(action.type==="shape"){
      let ex=pt.x,ey=pt.y,hitX=null,hitY=null;
      if(!e.shiftKey&&snapEnabled&&!e.ctrlKey&&!e.metaKey&&action.snapTargets){
        const sp=snapPoint(ex,ey,action.snapTargets,false);
        if(sp.lineX!=null){ex=sp.x;hitX=sp.lineX}
        if(sp.lineY!=null){ey=sp.y;hitY=sp.lineY}
      }
      smartLines=[];
      pushSmartLine("v",action.startLineX);pushSmartLine("h",action.startLineY);
      pushSmartLine("v",hitX);pushSmartLine("h",hitY);
      if(e.shiftKey){
        const dx=ex-action.sx,dy=ey-action.sy;
        if(toolOpts.shapeType==="line"||toolOpts.shapeType==="arrow"){
          const a=Math.round(Math.atan2(dy,dx)/(Math.PI/4))*(Math.PI/4),len=Math.hypot(dx,dy);
          ex=action.sx+Math.cos(a)*len;ey=action.sy+Math.sin(a)*len;
        }else{
          const s=Math.max(Math.abs(dx),Math.abs(dy));
          ex=action.sx+(dx<0?-s:s);ey=action.sy+(dy<0?-s:s);
        }
      }
      if(toolOpts.shapeEdges!==false){ex=Math.round(ex);ey=Math.round(ey)}
      action.ex=ex;action.ey=ey;
      action.x0=e.altKey?2*action.sx-ex:action.sx;action.y0=e.altKey?2*action.sy-ey:action.sy;
      dragPreview=ctx=>drawShape(ctx,action.x0,action.y0,action.ex,action.ey);drawOverlay();
    }else if(action.type==="gradient"){
      let ex=pt.x,ey=pt.y;
      if(e.shiftKey){
        const a=Math.round(Math.atan2(ey-action.sy,ex-action.sx)/(Math.PI/4))*(Math.PI/4),len=Math.hypot(ex-action.sx,ey-action.sy);
        ex=action.sx+Math.cos(a)*len;ey=action.sy+Math.sin(a)*len;
      }
      action.ex=ex;action.ey=ey;
      dragPreview=(ctx,lw)=>{ctx.save();ctx.strokeStyle="#38bdf8";ctx.lineWidth=lw*1.5;ctx.beginPath();ctx.moveTo(action.sx,action.sy);ctx.lineTo(action.ex,action.ey);ctx.stroke();ctx.restore()};
      drawOverlay();
    }
  });

  function finishPointer(e){
    if(!pointers.has(e.pointerId)||action?.pointerId!=null&&action.pointerId!==e.pointerId)return;
    cancelLongPress();
    if(longPressConsumed){longPressConsumed=false;suppressMenuClickUntil=performance.now()+360}
    pointers.delete(e.pointerId);
    if(pointers.size<2)pinchState=null;
    if(!action)return;
    if(e.type==="pointercancel"&&cancelTextResize())return;
    const act=action;action=null;dragPreview=null;smartLines=[];cropSnapX=null;cropSnapY=null;
    if(e.pointerType==="pen"||act.pointerType==="pen"||e.type==="pointercancel")brushCursor.style.display="none";
    if(e.type==="pointercancel"&&act.pointerId!=null){cancelInk(act);return}
    if(inDrawing()&&e.type==="pointercancel"){
      if(act.type==="select"||act.type==="lasso")selection=act.previous;
      if(act.type==="move-selection")selection=act.original;
      if(act.type.startsWith("xform-")&&act.start&&xform){
        Object.assign(xform,warpSnapshot(act.start));paintTransform();
      }
      drawOverlay();updateSelFloat();return;
    }
    if(act.type==="art-auto"){
      toolOpts.tolerance=drawingMode.autoTolerance();
      floodAction(act.drawCtx,act.sx,act.sy,toolOpts.tolerance,"wand",act.operation);
      return;
    }
    if(act.type==="mixer"||act.type==="replaceColor"||act.type==="pencil"){
      if(act.type!=="pencil"&&!act.painted)return;
      histChangedIds=new Set([act.layer.id]);renderLayerList();
    }
    if(act.stroke){
      clearInterval(act.airTimer);cancelAnimationFrame(act.previewFrame);
      const end=clientToCanvas(e.clientX,e.clientY);
      if(act.axis==="x")end.y=act.sy;if(act.axis==="y")end.x=act.sx;
      primeInk(act);
      const prev=act.stroke.end;
      if(Math.hypot(prev.x-end.x,prev.y-end.y)>.5)act.stroke.point(end.x,end.y,prev.pen,e.shiftKey);
      act.stroke.finish();paintInk(act);
      if(act.nativeEligible&&act.drawCtx){act.drawCtx.globalAlpha=1;act.drawCtx.globalCompositeOperation="source-over";act.nativeReady=false}
      if(act.gpuInk)commitGpuInk(act);
      if(act.pointerType==="pen"&&act.painted)finishPenEstimate(act);
      if(!act.painted)return;
      act.lx=act.stroke.end.x;act.ly=act.stroke.end.y;histChangedIds=new Set([act.layer.id]);
      brushes.used(act.type);renderLayerList();
    }
    if(act.type.startsWith("text-resize-")&&act.layer){if(act.dirty)changed("调整文本框");return}
    if(act.type==="text-select"||act.type.startsWith("text-resize-")){
      if(act.dirty)rememberTypeState();
      keepTextFocus();return;
    }
    if(act.type==="sample"){ring.style.display="none";return}
    if(act.type==="zoom"){if(!act.drag)setZoom(act.z*(act.out?0.8:1.25),act.x,act.y);return}
    if(act.type==="marquee"){marquee(act);return}
    if(act.type==="move-sel-pixels"){
      if(selFloatBuf&&(act.lastDx!==act.startDx||act.lastDy!==act.startDy))saveFloatStep();
      else if(selFloatBuf?.moved){paintSelFloat(true);render()}
      else commitSelFloat();
      updateSelFloat();drawOverlay();return;
    }
    if(act.type==="move-selection"){
      if(selection.mask!==act.original.mask){
        selection=maskSelection(selection.mask);pushHistory("移动选区边界",null,true);
      }
      updateSelFloat();drawOverlay();return;
    }
    if(act.type==="pan"){canvasArea.style.cursor=tool==="hand"?"grab":"crosshair";return}
    if(act.type==="guide"){
      const g=act.guide,vr=canvasArea.getBoundingClientRect();
      const out=(g.axis==="h"?(e.clientY-vr.top<22||g.pos<0||g.pos>H):(e.clientX-vr.left<22||g.pos<0||g.pos>W));
      if(out){guides=guides.filter(x=>x!==g);toast("已删除参考线")}
      else toast(`已放置${g.axis==="h"?"水平":"垂直"}参考线 (${g.pos}px)`);
      drawOverlay();return;
    }
    if(act.type.startsWith("xform-")){
      if(xform&&act.type==="xform-grid"){
        xform.box=null;
        if(act.moved&&!xform.items?.some(it=>it.src.width*it.src.height>4000000))paintTransform();
      }else if(xform&&act.start)rememberAffine(xform,warpSnapshot(act.start));
      drawOverlay();return;
    }
    const layer=activeLayer();
    if(act.type==="heal"){pushHistory("污点修复画笔");return}
    if(act.type==="patch"){
      if(act.moved){pushHistory("修补工具");toast("已修补选区内像素")}
      else toast("按住选区内部拖动到干净区域后松手完成修补");
      return;
    }
    if(act.type==="quick"){
      if(quickAcc&&quickAcc.some(v=>v)){pushHistory("快速选择",null,true);toast("快速选择完成，可继续涂抹加选")}
      return;
    }
    if(act.type==="histbrush"){pushHistory("历史记录画笔");return}
    if(act.type==="pen-handle"){drawOverlay();renderPathsUI();return}
    if(act.pointerId!=null&&layerPanelTab==="channels"&&!$("ps-pane-channels")?.hidden)scheduleChannelUpdate();
    if(["brush","eraser","pencil","replaceColor","mixer"].includes(act.type))lastStroke={ctx:act.drawCtx,x:act.lx,y:act.ly,tool:act.toolKey||act.type};
    if(["brush","eraser","pencil","replaceColor","mixer"].includes(act.type))pushHistory(editingMask?"编辑蒙版":act.type==="eraser"?"橡皮擦":act.type==="pencil"?(act.toolKey==="eraser-pencil"?"橡皮擦":"铅笔"):act.type==="replaceColor"?"颜色替换":act.type==="mixer"?"混合器画笔":"画笔");
    else if(act.type==="clone")pushHistory("仿制图章");
    else if(act.type==="move"){
      disposeMovePreview(act,true);
      if(act.items){
        moveItems(act.items,act.lastDx,act.lastDy,true);
        histChangedIds=new Set(act.items.map(i=>i.l.id));
        render(moveDamage(act.items,act.lastDx,act.lastDy,act.renderedDx||0,act.renderedDy||0));
        renderLayerList();pushHistory(act.copy?"复制并移动":"移动图层");scheduleAutosave();
      }
      drawOverlay();
    }else if(act.type==="select"||act.type==="lasso"){
      const valid=selection&&(act.type==="select"?selection.w>=1&&selection.h>=1:selection.points.length>=3);
      if(!valid&&inDrawing()){selection=act.previous;drawOverlay();updateSelFloat()}
      else combineSelection(valid?selection:null,act.previous,act.operation);
    }
    else if(act.type==="text-box"){
      const x=Math.min(act.sx,act.ex),y=Math.min(act.sy,act.ey);
      const bw=Math.abs(act.ex-act.sx),bh=Math.abs(act.ey-act.sy);
      const isPoint=Math.max(bw,bh)*zoom<5,vertical=toolOpts.textDir==="vertical";
      drawOverlay();
      openTextEditor(x,y,isPoint?(vertical?Math.max(24,toolOpts.textSize+8):220):bw,isPoint?toolOpts.textSize*1.6:bh,null,isPoint?"point":"paragraph");
    }else if(act.type==="shape"){
      if(Math.hypot(act.ex-act.sx,act.ey-act.sy)>2){
        createLiveShape(shapeDataFromTool(act.x0??act.sx,act.y0??act.sy,act.ex,act.ey));
      }else if(e.type!=="pointercancel"){drawOverlay();preciseShape(act.sx,act.sy)}
    }else if(act.type==="gradient"){
      if(Math.hypot(act.ex-act.sx,act.ey-act.sy)>2){drawGradient(editingMask&&layer.maskCtx||layer.ctx,act.sx,act.sy,act.ex,act.ey);render();pushHistory("渐变填充")}else drawOverlay();
    }
  }
  canvasArea.addEventListener("pointerup",finishPointer);
  canvasArea.addEventListener("pointerup",finishCanvasTouch);
  function cancelCanvasPointer(e){
    if(!pointers.has(e.pointerId))return;
    touchTap=previousTap=null;cancelLongPress();cancelFloatDrag();
    finishPointer({type:"pointercancel",pointerId:e.pointerId,clientX:e.clientX,clientY:e.clientY});
  }
  canvasArea.addEventListener("pointercancel",cancelCanvasPointer);
  canvasArea.addEventListener("lostpointercapture",cancelCanvasPointer);
  window.addEventListener("blur",()=>{
    for(const [pointerId,pos] of pointers)cancelCanvasPointer({pointerId,clientX:pos.x,clientY:pos.y});
    pinchState=null;touchTap=previousTap=null;
  });
  canvasArea.addEventListener("wheel",e=>{
    // 字体浮窗和上下文栏也挂在画布内，滚动到尽头仍应由它们自己处理。
    if(!docs.length||e.defaultPrevented||e.target.closest(".ps-font-pop,.ps-text-float,.ps-text-bar,.ps-sel-float,.ps-text-pop,.ps-pop,input,textarea,select"))return;
    e.preventDefault();
    if(action?.pointerType==="pen")return;
    if(e.altKey){
      setZoom(zoom*(e.deltaY>0?0.9:1.11),e.clientX,e.clientY);
    }else if(e.ctrlKey||e.metaKey||e.shiftKey){
      panX-=(e.deltaY||e.deltaX);viewManual=true;applyView();
    }else{
      panY-=e.deltaY;panX-=e.deltaX;viewManual=true;applyView();
    }
  },{passive:false});

  /* ---------- 裁剪 / 选区操作 / 调色 / 滤镜 / 变换 ---------- */
  function rotateCrop(angle){
    cropAngle=clamp(Math.round(angle*10)/10,-180,180);
    display.style.transform=cropAngle?"rotate("+cropAngle+"deg)":"";
  }
  function reframe(w,h,m,keep,label,fill=false){
    const items=layers.filter(l=>!l.isFolder).map(snapshot);
    W=w;H=h;
    for(const item of items)mapLayer(item,m,keep);
    if(fill&&items.length){
      const c=items[0].l.ctx;c.save();c.globalCompositeOperation="destination-over";c.fillStyle=bgColor;c.fillRect(0,0,W,H);c.restore();
    }
    rotateCrop(0);selection=null;cropRect=null;
    syncCanvasSize();fitView();if(tool==="crop")setTool("move");changed(label);
  }
  function applyCrop(){
    if($("ps-crop-w")&&$("ps-crop-h"))updateCropFromFields();
    if(!cropRect||cropRect.w<4||cropRect.h<4){toast("请先拖动选择裁剪区域");return}
    const {x,y,w,h}=cropRect;
    const nw=Math.round(w),nh=Math.round(h);
    if(nw>16384||nh>16384){toast("裁剪后的画布不能超过 16384 像素");return}
    const m=new DOMMatrix().translate(W/2-x,H/2-y).rotate(cropAngle).translate(-W/2,-H/2);
    reframe(nw,nh,m,!toolOpts.cropDelete,"裁剪画布",toolOpts.cropFill==="bg");
    toast((nw>W||nh>H||x<0||y<0?"已扩展画布为 ":"已裁剪为 ")+W+" × "+H);
  }
  function revealAll(){
    const b=layers.map(l=>l.backing).filter(Boolean);
    const x=Math.min(0,...b.map(a=>a.x)),y=Math.min(0,...b.map(a=>a.y));
    const w=Math.max(W,...b.map(a=>a.x+a.canvas.width))-x,h=Math.max(H,...b.map(a=>a.y+a.canvas.height))-y;
    reframe(w,h,new DOMMatrix().translate(-x,-y),true,"显示全部");
  }
  function resizeDocument(nw,nh,scaleContent){
    nw=clamp(Math.round(nw)||W,16,8192);nh=clamp(Math.round(nh)||H,16,8192);
    const m=scaleContent?new DOMMatrix().scale(nw/W,nh/H):new DOMMatrix().translate(Math.round((nw-W)/2),Math.round((nh-H)/2));
    reframe(nw,nh,m,true,scaleContent?"缩放图像":"修改画布尺寸");
  }
  function clearSelectionPixels(){
    if(protectText())return;
    const l=activeLayer();if(!l||l.isFolder||!selection||l.adjustment&&!editingMask)return;
    withSelection(editingMask&&l.maskCtx||l.ctx,c=>c.clearRect(0,0,W,H));
    render();pushHistory("清除选区内容");
  }
  function layerViaCopy(){
    if(!selection?.mask){copyLayers();changed("复制图层");return}
    const l=activeLayer();
    if(!l||l.isFolder||l.adjustment){toast("请选择像素图层进行选区拷贝");return}
    const m=maskOf(selection),patch=extractMasked(l.canvas,m);
    if(!hasOpaquePixels(patch)){toast("当前图层选区为空，可使用 Ctrl+Shift+C 合并复制");return}
    const nl=createLayer(l.name+" 拷贝","transparent");
    nl.ctx.drawImage(patch,0,0);
    insertLayer(nl);
    clearSelection(true,false);
    changed("通过拷贝的图层");
    toast("已通过拷贝新建图层");
  }
  function layerViaCut(){
    if(protectText(false))return;
    if(!selection?.mask){toast("请先框选区域");return}
    const l=activeLayer();
    if(!l||l.isFolder||l.adjustment){toast("请选择像素图层进行选区剪切");return}
    const m=maskOf(selection),patch=extractMasked(l.canvas,m);
    if(!hasOpaquePixels(patch)){toast("当前图层选区为空");return}
    const nl=createLayer(l.name+" 剪切","transparent");
    nl.ctx.drawImage(patch,0,0);
    dropLayerSolid(l);
    l.ctx.save();l.ctx.globalCompositeOperation="destination-out";l.ctx.drawImage(m,0,0);l.ctx.restore();
    if(l.backing?.canvas){
      const bc=l.backing.canvas.getContext("2d");
      bc.save();bc.globalCompositeOperation="destination-out";bc.drawImage(m,-l.backing.x,-l.backing.y);bc.restore();
    }
    insertLayer(nl);
    clearSelection(true,false);
    changed("通过剪切的图层");
    toast("已通过剪切新建图层");
  }
  function copySelectionToLayer(){layerViaCopy()}
  function copySelectionToClip(merged=false){
    const l=activeLayer();
    if(!merged&&(!l||l.isFolder||l.adjustment)){toast("请选择像素图层");return}
    const src=merged?display:l.canvas;
    const out=selection?.mask?extractMasked(src,maskOf(selection)):cloneCanvas(src);
    if(!hasOpaquePixels(out)){toast(merged?"可见区域为空":"当前图层选区为空，可尝试 Ctrl+Shift+C 合并复制");return}
    appClip={canvas:out,w:W,h:H};
    out.toBlob(async blob=>{try{if(blob)await navigator.clipboard.write([new ClipboardItem({"image/png":blob})])}catch{}},"image/png");
    toast(merged?"已合并复制可见内容":"已复制选区内容");
  }
  function cutSelectionToClip(){
    if(protectText(false))return;
    const l=activeLayer();
    if(!l||l.isFolder||l.adjustment){toast("请选择像素图层");return}
    const m=selection?.mask?maskOf(selection):null;
    const out=m?extractMasked(l.canvas,m):cloneCanvas(l.canvas);
    if(!hasOpaquePixels(out)){toast("当前图层选区为空");return}
    appClip={canvas:out,w:W,h:H};
    dropLayerSolid(l);
    if(m){l.ctx.save();l.ctx.globalCompositeOperation="destination-out";l.ctx.drawImage(m,0,0);l.ctx.restore()}
    else l.ctx.clearRect(0,0,W,H);
    changed("剪切选区");toast("已剪切到剪贴板");
  }
  function pasteFromAppClip(){
    if(!appClip?.canvas){toast("剪贴板为空");return}
    const nl=createLayer("粘贴图层 "+layerSeq,"transparent");
    nl.ctx.drawImage(appClip.canvas,0,0);
    insertLayer(nl);changed("粘贴为新图层");toast("已粘贴为新图层");
  }

  /* ---------- 画布选区右键菜单 / 羽化 / 存储选区 / 填充 / 描边 ---------- */
  function featherSelectionPrompt(){
    if(!selection?.mask){toast("请先创建选区");return}
    const val=prompt("羽化半径（像素，0–100）：",String(toolOpts.feather||5));
    if(val===null)return;
    const r=clamp(Number(val)||0,0,100);
    if(r<=0)return;
    const out=makeCanvas(W,H),c=out.getContext("2d");
    if(supportsCanvasFilter()){c.filter=`blur(${r}px)`;c.drawImage(maskOf(selection),0,0);c.filter="none"}
    else c.drawImage(blurCanvasFallback(maskOf(selection),r),0,0);
    selection=maskSelection(out);
    if(selection?.mask)lastSelection=selection.mask;
    drawOverlay();updateSelFloat();pushHistory("羽化选区");toast(`已羽化 ${r} px`);
  }
  function modifySelectionPrompt(mode){
    if(!selection?.mask){toast("请先创建选区");return}
    const label={expand:"扩展",contract:"收缩",border:"边界"}[mode];
    const val=prompt(label+"选区半径（像素，1–100）：","10");
    if(val===null)return;
    const r=clamp(Math.round(Number(val)||0),1,100);
    const base=maskOf(selection),INF=1e9,S=1.41421356;
    const distOf=m=>{
      const img=m.getContext("2d").getImageData(0,0,W,H).data,n=W*H,d=new Float32Array(n);
      for(let i=0;i<n;i++)d[i]=img[i*4+3]>=128?0:INF;
      for(let y=0;y<H;y++)for(let x=0;x<W;x++){
        const i=y*W+x;let v=d[i];if(!v)continue;
        if(x>0&&d[i-1]+1<v)v=d[i-1]+1;
        if(y>0){
          if(d[i-W]+1<v)v=d[i-W]+1;
          if(x>0&&d[i-W-1]+S<v)v=d[i-W-1]+S;
          if(x<W-1&&d[i-W+1]+S<v)v=d[i-W+1]+S;
        }
        d[i]=v;
      }
      for(let y=H-1;y>=0;y--)for(let x=W-1;x>=0;x--){
        const i=y*W+x;let v=d[i];if(!v)continue;
        if(x<W-1&&d[i+1]+1<v)v=d[i+1]+1;
        if(y<H-1){
          if(d[i+W]+1<v)v=d[i+W]+1;
          if(x<W-1&&d[i+W+1]+S<v)v=d[i+W+1]+S;
          if(x>0&&d[i+W-1]+S<v)v=d[i+W-1]+S;
        }
        d[i]=v;
      }
      return d;
    };
    const inverted=()=>{const c=makeCanvas(W,H),x=c.getContext("2d");x.fillStyle="#fff";x.fillRect(0,0,W,H);x.globalCompositeOperation="destination-out";x.drawImage(base,0,0);return c};
    const build=keep=>{
      const out=makeCanvas(W,H),c=out.getContext("2d"),img=c.createImageData(W,H),dd=img.data;
      for(let i=0;i<W*H;i++)if(keep(i))dd[i*4+3]=255;
      c.putImageData(img,0,0);return out;
    };
    let mask;
    if(mode==="expand"){const d=distOf(base);mask=build(i=>d[i]<=r)}
    else{
      const dInv=distOf(inverted());
      mask=build(mode==="contract"?(i=>dInv[i]>r):(i=>dInv[i]>0&&dInv[i]<=r));
    }
    selection=maskSelection(mask);
    if(selection?.mask)lastSelection=selection.mask;
    drawOverlay();updateSelFloat();pushHistory(label+"选区");toast(`已${label}选区 ${r} px`);
  }
  function saveSelectionPrompt(){
    if(!selection?.mask){toast("请先创建选区");return}
    const name=prompt("存储选区名称：","选区 "+(savedSelections.size+1));
    if(!name||!name.trim())return;
    savedSelections.set(name.trim(),cloneCanvas(maskOf(selection)));
    toast("已存储选区："+name.trim());
  }
  function loadSelectionPrompt(){
    if(!savedSelections.size){toast("尚未存储任何选区");return}
    const names=[...savedSelections.keys()];
    const name=prompt("输入要载入的选区名称（已有："+names.join("、")+"）：",names[0]);
    if(!name||!savedSelections.has(name.trim()))return;
    const m=savedSelections.get(name.trim());
    if(m.width!==W||m.height!==H){toast("已存储选区尺寸与当前画布不同");return}
    selection=maskSelection(cloneCanvas(m));drawOverlay();updateSelFloat();toast("已载入选区："+name.trim());
    pushHistory("载入选区",null,true);
  }

  // 内置 6 种自定填充图案（零外部依赖）
  const FILL_PATTERNS=[
    {id:"diag",name:"斜纹",draw(c,s){c.fillStyle="#f1f5f9";c.fillRect(0,0,s,s);c.strokeStyle="#64748b";c.lineWidth=2;c.beginPath();c.moveTo(0,s);c.lineTo(s,0);c.moveTo(-s/2,s/2);c.lineTo(s/2,-s/2);c.moveTo(s/2,s*1.5);c.lineTo(s*1.5,s/2);c.stroke()}},
    {id:"check",name:"棋盘格",draw(c,s){c.fillStyle="#ffffff";c.fillRect(0,0,s,s);c.fillStyle="#94a3b8";c.fillRect(0,0,s/2,s/2);c.fillRect(s/2,s/2,s/2,s/2)}},
    {id:"dots",name:"圆点",draw(c,s){c.fillStyle="#eff6ff";c.fillRect(0,0,s,s);c.fillStyle="#2563eb";c.beginPath();c.arc(s/2,s/2,s*0.22,0,Math.PI*2);c.fill()}},
    {id:"grid",name:"网格",draw(c,s){c.fillStyle="#ffffff";c.fillRect(0,0,s,s);c.strokeStyle="#cbd5e1";c.lineWidth=1;c.strokeRect(0.5,0.5,s-1,s-1)}},
    {id:"stripe",name:"横条纹",draw(c,s){c.fillStyle="#f8fafc";c.fillRect(0,0,s,s);c.fillStyle="#38bdf8";c.fillRect(0,0,s,s/2)}},
    {id:"noise",name:"颗粒",draw(c,s){const img=c.createImageData(s,s),d=img.data;for(let i=0;i<d.length;i+=4){const v=((i*2654435761)>>>24)&255;d[i]=d[i+1]=d[i+2]=v;d[i+3]=255}c.putImageData(img,0,0)}}
  ];
  let selectedPatternIdx=0;
  function makePatternCanvas(idx){
    const p=FILL_PATTERNS[idx]||FILL_PATTERNS[0],c=makeCanvas(16,16);
    p.draw(c.getContext("2d"),16);return c;
  }
  function renderFillPatternGrid(){
    const grid=$("ps-fill-pat-grid");if(!grid)return;
    grid.innerHTML="";
    FILL_PATTERNS.forEach((p,idx)=>{
      const btn=document.createElement("button");btn.type="button";btn.className="ps-pat-tile"+(idx===selectedPatternIdx?" is-active":"");
      btn.title=p.name;const pc=makePatternCanvas(idx);btn.append(pc);
      btn.onclick=()=>{selectedPatternIdx=idx;renderFillPatternGrid()};
      grid.append(btn);
    });
  }
  function syncFillDialogUI(){
    const mode=$("ps-fill-content").value;
    $("ps-fill-color-box").hidden=mode!=="color";
    $("ps-fill-pattern-box").hidden=mode!=="pattern";
    $("ps-fill-history-box").hidden=mode!=="history";
    if(mode==="pattern")renderFillPatternGrid();
    if(mode==="history"){
      const sel=$("ps-fill-history-src"),note=$("ps-fill-history-note");
      sel.innerHTML="";
      const valid=history.map((h,i)=>({h,i})).filter(({h})=>h.W===W&&h.H===H);
      if(!valid.length){note.textContent="当前没有尺寸匹配的历史快照可用。"}
      else{
        for(const {h,i} of valid){const o=document.createElement("option");o.value=String(i);o.textContent=`${i+1}. ${h.label}`;sel.append(o)}
        sel.value=String(valid[0].i);
        note.textContent="将从所选历史快照的对应图层取像素填充到选区。";
      }
    }
  }
  function openFillDialog(){
    if(protectText())return;
    const l=activeLayer();
    if(!l||l.isFolder||l.adjustment&&!editingMask){toast("请先选择可编辑的像素图层或蒙版");return}
    $("ps-fill-preserve").checked=!!l.alphaLock;
    syncFillDialogUI();
    fillDlg.showModal();
  }
  function applyFillDialog(){
    const l=activeLayer();
    if(!l||l.isFolder||l.adjustment&&!editingMask){fillDlg.close();return}
    const mode=$("ps-fill-content").value;
    const blend=$("ps-fill-blend").value;
    const op=clamp(Number($("ps-fill-opacity").value)||100,0,100)/100;
    const preserve=$("ps-fill-preserve").checked;
    const targetCtx=editingMask&&l.maskCtx?l.maskCtx:l.ctx;
    const prevAlphaLock=l.alphaLock;
    if(preserve&&!editingMask)l.alphaLock=true;
    let ok=true;
    withSelection(targetCtx,c=>{
      c.save();c.globalAlpha=op;c.globalCompositeOperation=blend;
      if(mode==="fg"||mode==="bg"||mode==="color"||mode==="black"||mode==="gray50"||mode==="white"){
        c.fillStyle=mode==="fg"?fgColor:mode==="bg"?bgColor:mode==="color"?$("ps-fill-custom-color").value:mode==="black"?"#000000":mode==="white"?"#ffffff":"#808080";
        c.fillRect(0,0,W,H);
      }else if(mode==="pattern"){
        const pat=c.createPattern(makePatternCanvas(selectedPatternIdx),"repeat");
        if(pat){c.fillStyle=pat;c.fillRect(0,0,W,H)}
      }else if(mode==="history"){
        const hi=Number($("ps-fill-history-src").value),snap=history[hi];
        const sl=snap?.layers?.find(x=>x.id===l.id)||snap?.layers?.[Math.min(activeIdx,(snap?.layers?.length||1)-1)];
        if(sl?.canvas&&snap.W===W&&snap.H===H){
          const f=snap.floating;
          if(f&&f.layerId===sl.id&&!f.editingMask){
            const merged=cloneCanvas(sl.canvas);
            merged.getContext("2d").drawImage(f.floatCanvas,f.bx+f.dx,f.by+f.dy);
            c.drawImage(merged,0,0);
          }else c.drawImage(sl.canvas,0,0);
        }
        else{ok=false;toast("所选历史快照不可用")}
      }
      c.restore();
    });
    l.alphaLock=prevAlphaLock;
    fillDlg.close();
    if(ok){render();renderLayerList();pushHistory("填充");toast("已完成填充")}
  }

  function openStrokeDialog(){
    if(protectText())return;
    const l=activeLayer();
    if(!l||l.isFolder||l.adjustment&&!editingMask){toast("请先选择可编辑的像素图层或蒙版");return}
    if(!selection?.mask){toast("请先创建选区");return}
    $("ps-stroke-color").value=fgColor;
    $("ps-stroke-preserve").checked=!!l.alphaLock;
    strokeDlg.showModal();
  }
  function applyStrokeDialog(){
    const l=activeLayer();
    if(!l||l.isFolder||!selection?.mask){strokeDlg.close();return}
    const w=clamp(Number($("ps-stroke-width").value)||4,1,120);
    const col=$("ps-stroke-color").value,pos=$("ps-stroke-pos").value;
    const blend=$("ps-stroke-blend").value,op=clamp(Number($("ps-stroke-opacity").value)||100,0,100)/100;
    const preserve=$("ps-stroke-preserve").checked;
    const targetCtx=editingMask&&l.maskCtx?l.maskCtx:l.ctx;
    const strokeLayer=makeCanvas(W,H),sc=strokeLayer.getContext("2d");
    sc.strokeStyle=col;sc.lineWidth=pos==="center"?w:w*2;sc.lineJoin="round";sc.lineCap="round";
    if(selection.path)sc.stroke(selection.path);
    if(pos==="inside"){sc.globalCompositeOperation="destination-in";sc.drawImage(maskOf(selection),0,0)}
    else if(pos==="outside"){sc.globalCompositeOperation="destination-out";sc.drawImage(maskOf(selection),0,0)}
    const prevAlphaLock=l.alphaLock;
    if(preserve&&!editingMask)l.alphaLock=true;
    const before=l.alphaLock?targetCtx.getImageData(0,0,W,H):null;
    targetCtx.save();targetCtx.globalAlpha=op;targetCtx.globalCompositeOperation=blend;targetCtx.drawImage(strokeLayer,0,0);targetCtx.restore();
    if(before){
      const after=targetCtx.getImageData(0,0,W,H),d=after.data;
      for(let i=3;i<d.length;i+=4)d[i]=before.data[i];
      targetCtx.putImageData(after,0,0);
    }
    l.alphaLock=prevAlphaLock;
    strokeDlg.close();render();renderLayerList();pushHistory("描边选区");toast("已完成选区描边");
  }

  function openSelectionMenu(clientX,clientY){
    const l=activeLayer(),canEdit=!!(l&&!l.isFolder&&!(l.adjustment&&!editingMask));
    const fakeEvt={clientX,clientY,currentTarget:canvasArea};
    popup(fakeEvt,[
      {label:"取消选择",kbd:"Ctrl+D",run:()=>clearSelection(true)},
      {label:"选择反向",kbd:"Ctrl+Shift+I",run:invertSelection},
      {label:"羽化…",run:featherSelectionPrompt},
      {label:"扩展选区…",run:()=>modifySelectionPrompt("expand")},
      {label:"收缩选区…",run:()=>modifySelectionPrompt("contract")},
      {label:"边界选区…",run:()=>modifySelectionPrompt("border")},
      "---",
      {label:"存储选区…",run:saveSelectionPrompt},
      savedSelections.size?{label:"载入选区…",run:loadSelectionPrompt}:null,
      "---",
      {label:"通过拷贝的图层",kbd:"Ctrl+J",disabled:!canEdit,run:layerViaCopy},
      {label:"通过剪切的图层",kbd:"Ctrl+Shift+J",disabled:!canEdit,run:layerViaCut},
      {label:"新建图层…",run:()=>$("ps-layer-add").click()},
      "---",
      {label:"自由变换",kbd:"Ctrl+T",disabled:!canEdit,run:startTransform},
      {label:"变换选区",run:startTransformSelection},
      "---",
      {label:"填充…",kbd:"Shift+F5",disabled:!canEdit,run:openFillDialog},
      {label:"描边…",disabled:!canEdit,run:openStrokeDialog},
      {label:"生成式填充…",disabled:true,title:"离线版不内置在线生成模型"},
      {label:"删除和填充选区",disabled:true,title:"内容识别填充暂未内置"},
      "---",
      {label:lastFilter?`上次滤镜 (${lastFilter})`:"上次滤镜操作",disabled:!lastFilter||!canEdit,run:()=>lastFilter&&applyFilter(lastFilter)}
    ]);
  }
  if(selFloat){
    selFloat.addEventListener("click",e=>{
      const b=e.target.closest("button[data-sf]");if(!b)return;
      const act=b.dataset.sf;
      if(act==="cut")layerViaCut();
      else if(act==="copy")layerViaCopy();
      else if(act==="fill")openFillDialog();
      else if(act==="invert")invertSelection();
      else if(act==="desel")clearSelection(true);
      else if(act==="more"){const r=b.getBoundingClientRect();openSelectionMenu(r.left,r.bottom+4)}
    });
  }
  if(fillDlg){
    $("ps-fill-content").onchange=syncFillDialogUI;
    $("ps-fill-opacity").oninput=e=>{$("ps-fill-opacity-val").textContent=e.target.value+"%"};
    $("ps-fill-ok").onclick=applyFillDialog;
    for(const b of fillDlg.querySelectorAll("[data-close-fill]"))b.onclick=()=>fillDlg.close();
    $("ps-fill-pick-btn").onclick=()=>{fillPickMode=true;fillDlg.close();canvasArea.style.cursor="copy";toast("点击画布任意位置吸取填充颜色")};
  }
  if(strokeDlg){
    $("ps-stroke-opacity").oninput=e=>{$("ps-stroke-opacity-val").textContent=e.target.value+"%"};
    $("ps-stroke-ok").onclick=applyStrokeDialog;
  }

  // 实时调色（含色温）
  const adjIds=["ps-adj-bri","ps-adj-con","ps-adj-sat","ps-adj-hue","ps-adj-temp","ps-adj-blur"];
  function resetAdjSliders(){
    for(const id of adjIds)$(id).value=0;
    $("ps-adj-bri-val").textContent="0";$("ps-adj-con-val").textContent="0";$("ps-adj-sat-val").textContent="0";
    $("ps-adj-hue-val").textContent="0°";$("ps-adj-temp-val").textContent="0";$("ps-adj-blur-val").textContent="0 px";
  }
  function previewAdjust(){
    if(protectText(false))return;
    const l=activeLayer();if(!l||l.isFolder||l.adjustment)return;
    if(!adjBackup)adjBackup=cloneCanvas(l.canvas);
    const bri=100+Number($("ps-adj-bri").value),con=100+Number($("ps-adj-con").value),sat=100+Number($("ps-adj-sat").value);
    const hue=Number($("ps-adj-hue").value),temp=Number($("ps-adj-temp").value),blur=Number($("ps-adj-blur").value);
    $("ps-adj-bri-val").textContent=$("ps-adj-bri").value;$("ps-adj-con-val").textContent=$("ps-adj-con").value;
    $("ps-adj-sat-val").textContent=$("ps-adj-sat").value;$("ps-adj-hue-val").textContent=hue+"°";
    $("ps-adj-temp-val").textContent=temp;$("ps-adj-blur-val").textContent=blur+" px";
    l.ctx.clearRect(0,0,W,H);l.ctx.drawImage(adjBackup,0,0);
    withSelection(l.ctx,c=>{
      c.clearRect(0,0,W,H);
      if(supportsCanvasFilter()){
        c.filter=`brightness(${bri}%) contrast(${con}%) saturate(${sat}%) hue-rotate(${hue}deg) blur(${blur}px)`;
        c.drawImage(adjBackup,0,0);c.filter="none";
      }else{
        // 不支持 canvas filter 的环境：至少保证模糊滑杆生效，避免出现「怎么拖都没反应」
        if(blur>0)c.drawImage(blurCanvasFallback(adjBackup,blur),0,0);
        else c.drawImage(adjBackup,0,0);
      }
      if(temp!==0){
        c.globalCompositeOperation="source-atop";
        c.fillStyle=temp>0?`rgba(255,150,40,${temp/220})`:`rgba(40,140,255,${-temp/220})`;
        c.fillRect(0,0,W,H);c.globalCompositeOperation="source-over";
      }
    });
    render();
  }
  for(const id of adjIds)$(id).addEventListener("input",previewAdjust);
  $("ps-adj-reset").onclick=()=>{if(adjBackup){const l=activeLayer();l.ctx.clearRect(0,0,W,H);l.ctx.drawImage(adjBackup,0,0);adjBackup=null;render()}resetAdjSliders()};
  $("ps-adj-apply").onclick=()=>{if(!adjBackup){toast("请先拖动调色滑条");return}adjBackup=null;resetAdjSliders();pushHistory("色彩调整");toast("已应用调色")};

  function applyFilter(kind){
    if(protectText(false))return;
    const l=activeLayer();if(!l||l.isFolder||l.adjustment)return;
    if(adjBackup){adjBackup=null;resetAdjSliders()}
    if(kind==="clearlayer"){withSelection(l.ctx,c=>c.clearRect(0,0,W,H));render();pushHistory("清空图层");return}
    const img=l.ctx.getImageData(0,0,W,H),d=img.data;
    if(["grayscale","invert","sepia","autowhite"].includes(kind)){
      for(let i=0;i<d.length;i+=4){
        if(d[i+3]===0)continue;
        const r=d[i],g=d[i+1],b=d[i+2];
        if(kind==="grayscale"){const v=0.299*r+0.587*g+0.114*b;d[i]=d[i+1]=d[i+2]=v}
        else if(kind==="invert"){d[i]=255-r;d[i+1]=255-g;d[i+2]=255-b}
        else if(kind==="sepia"){d[i]=Math.min(255,r*0.393+g*0.769+b*0.189);d[i+1]=Math.min(255,r*0.349+g*0.686+b*0.168);d[i+2]=Math.min(255,r*0.272+g*0.534+b*0.131)}
        else if(kind==="autowhite"&&r>236&&g>236&&b>236)d[i+3]=0;
      }
      withSelection(l.ctx,c=>c.putImageData(img,0,0));
    }else if(kind==="sharpen"){
      const src=new Uint8ClampedArray(d);
      for(let y=1;y<H-1;y++)for(let x=1;x<W-1;x++){
        const i=(y*W+x)*4;if(src[i+3]===0)continue;
        for(let c=0;c<3;c++)d[i+c]=clamp(5*src[i+c]-src[((y-1)*W+x)*4+c]-src[((y+1)*W+x)*4+c]-src[(y*W+x-1)*4+c]-src[(y*W+x+1)*4+c],0,255);
      }
      withSelection(l.ctx,c=>c.putImageData(img,0,0));
    }else if(kind==="pixelate"){
      const blk=Math.max(6,Math.round(Math.min(W,H)/60));
      for(let y=0;y<H;y+=blk)for(let x=0;x<W;x+=blk){
        const p=(y*W+x)*4,r=d[p],g=d[p+1],b=d[p+2],a=d[p+3];
        for(let dy=0;dy<blk&&y+dy<H;dy++)for(let dx=0;dx<blk&&x+dx<W;dx++){const i=((y+dy)*W+(x+dx))*4;d[i]=r;d[i+1]=g;d[i+2]=b;d[i+3]=a}
      }
      withSelection(l.ctx,c=>c.putImageData(img,0,0));
    }else if(kind==="vignette"){
      withSelection(l.ctx,c=>{const g=c.createRadialGradient(W/2,H/2,Math.min(W,H)*0.28,W/2,H/2,Math.hypot(W,H)*0.55);g.addColorStop(0,"rgba(0,0,0,0)");g.addColorStop(1,"rgba(0,0,0,0.58)");c.fillStyle=g;c.fillRect(0,0,W,H)});
    }
    lastFilter=kind;
    render();pushHistory("滤镜 "+kind);toast("已应用滤镜");
  }

  function alignLayers(dir){
    if(!docs.length)return;
    commitTransform();commitTextEdit();
    const movable=targets().filter(l=>!l.lockPos);
    if(!movable.length){toast("所选图层已锁定位置或无内容");return}
    const ref=(toolOpts.alignTo==="selection"&&selection?.mask&&selectionBounds(selection))||{x:0,y:0,w:W,h:H};
    let moved=false;
    for(const l of movable){
      const b=layerContentBounds(l);if(!b)continue;
      let dx=0,dy=0;
      if(dir==="left")dx=Math.round(ref.x-b.x);
      else if(dir==="right")dx=Math.round(ref.x+ref.w-(b.x+b.w));
      else if(dir==="hcenter")dx=Math.round(ref.x+(ref.w-b.w)/2-b.x);
      else if(dir==="top")dy=Math.round(ref.y-b.y);
      else if(dir==="bottom")dy=Math.round(ref.y+ref.h-(b.y+b.h));
      else if(dir==="vcenter")dy=Math.round(ref.y+(ref.h-b.h)/2-b.y);
      if(dx||dy){mapLayer(snapshot(l),new DOMMatrix().translate(dx,dy),true);moved=true}
    }
    if(moved)changed("对齐图层");
    else toast("图层已对齐");
  }
  function transformLayer(op){
    commitTransform();commitTextEdit();
    const list=targets(),b=unionBounds(list);if(!b)return;
    let m=new DOMMatrix();
    if(op==="flipH")m=m.translate(W,0).scale(-1,1);
    else if(op==="flipV")m=m.translate(0,H).scale(1,-1);
    else if(op==="rot180")m=m.translate(2*b.x+b.w,2*b.y+b.h).scale(-1,-1);
    else if(op==="rotR"||op==="rotL")m=m.translate(W/2,H/2).rotate(op==="rotR"?90:-90).translate(-W/2,-H/2);
    else{
      const s=op==="center"?1:Math.min(W/b.w,H/b.h);
      m=m.translate(Math.round((W-b.w*s)/2),Math.round((H-b.h*s)/2)).scale(s).translate(-b.x,-b.y);
    }
    for(const item of list.map(snapshot))mapLayer(item,m,!!item.b);
    changed("图层变换");
  }

  /* ---------- PSD 缺失字体：导入 / 替换 / 暂用原像素预览 ---------- */
  const missingFontDlg=$("ps-missing-font-dialog"),missingFontList=$("ps-missing-list");
  let missingFocusLayer=null,missingPendingFont="";
  if(missingFontDlg)makeDraggableDialog(missingFontDlg);
  function missingFontsInDoc(){
    const set=new Set();
    for(const l of layers){
      if(l?.textData?.missingFonts?.length)for(const f of l.textData.missingFonts)set.add(f);
    }
    return [...set];
  }
  function openMissingFontDialog(focusLayer){
    if(!missingFontDlg)return;
    missingFocusLayer=focusLayer||null;
    if(!missingFontDlg.open)missingFontDlg.showModal();
    renderMissingFontRows();
  }
  function renderMissingFontRows(){
    if(!missingFontList)return;
    const miss=missingFontsInDoc();
    const affected=layers.filter(l=>l?.textData?.missingFonts?.length);
    $("ps-missing-summary").textContent=miss.length
      ? `这个 PSD 里有 ${miss.length} 种本机缺失的字体，影响 ${affected.length} 个文字图层。可以导入字体文件、映射到已有字体，或先保留 PSD 原始像素预览。`
      : `所有缺失字体都已处理，文字图层可以使用原字体编辑了。`;
    missingFontList.innerHTML="";
    if(!miss.length){
      missingFontList.innerHTML=`<div class="ps-grad-hint" style="padding:10px 4px">当前文档没有缺失字体。</div>`;
      return;
    }
    for(const psFont of miss){
      const sources=affected.filter(l=>l.textData.missingFonts.includes(psFont));
      const sample=(sources[0]?.textData?.text||"").replace(/\s+/g," ").slice(0,28)||"文字图层";
      const row=document.createElement("div");row.className="ps-missing-row";row.dataset.font=psFont;
      const info=document.createElement("div");
      info.innerHTML=`<b title="${psFont}">${psFont}</b><small>影响 ${sources.length} 个文字图层 · 例：${sample}</small>`;
      const acts=document.createElement("div");acts.className="ps-missing-actions";
      const sel=document.createElement("select");sel.setAttribute("aria-label","替换字体");
      sel.innerHTML='<option value="">替换为已有字体…</option>'+allFonts().filter(f=>f.loaded!==false).map(f=>`<option value="${f.family}">${f.family}</option>`).join("");
      sel.onchange=()=>{
        if(!sel.value)return;
        applyMissingFontMapping(psFont,sel.value);
        renderMissingFontRows();syncInspectorProps();
      };
      const imp=document.createElement("button");imp.type="button";imp.textContent="导入字体文件";
      imp.onclick=()=>{
        missingPendingFont=psFont;
        const inp=$("ps-missing-font-input");inp.value="";inp.click();
      };
      acts.append(sel,imp);
      const dl=findOptionalFont(psdFontCandidates(psFont));
      if(dl?.downloadUrl){
        const get=document.createElement("button");get.type="button";get.textContent="下载字体";
        get.title="打开官方下载页，下载 TTF/OTF 后点「导入字体文件」";
        get.onclick=()=>openFontDownload(dl.downloadUrl,dl.label||dl.family);
        acts.append(get);
      }
      row.append(info,acts);missingFontList.append(row);
    }
  }
  function applyMissingFontMapping(psFont,family){
    if(!psFont||!family)return;
    let touched=false;
    for(const l of layers){
      const td=l?.textData;
      if(!td?.missingFonts?.includes(psFont))continue;
      let changed=false;
      for(const r of (td.runs||[])){
        if(r.font===psFont||(r.missing&&r.psFont===psFont)){r.font=family;r.missing=false;changed=true}
      }
      if(changed){
        td.fontDeps=[...new Set(td.runs.map(r=>r.font))];
        if(td.font===psFont||!(td.fontDeps.includes(td.font)))td.font=td.runs[0]?.font||family;
        td.missingFonts=td.missingFonts.filter(f=>f!==psFont);
        l.textPreviewRaster=td.missingFonts.length>0;
        touched=true;
        if(!td.missingFonts.length&&!editingMask){
          try{drawTextToLayer(l,td)}catch{}
        }
      }
    }
    if(touched){render();renderLayerList();toast(`${psFont} → ${family}，已应用`)}
  }
  if($("ps-missing-font-input")){
    $("ps-missing-font-input").onchange=async e=>{
      const files=[...(e.target.files||[])];if(!files.length)return;
      const requested=missingPendingFont;
      const imported=await importFontFiles(files,{silent:true,applyChoice:false,requested});
      e.target.value="";
      if(imported.length){
        let matched=imported.find(x=>{
          const hay=[x.family,...(x.aliases||[])].map(s=>s.toLowerCase());
          return psdFontCandidates(requested).some(c=>hay.includes(c.toLowerCase()))||hay.includes(String(requested).toLowerCase());
        })||imported[0];
        if(matched&&requested){
          // 直接匹配请求字体：强制用导入字体映射
          applyMissingFontMapping(requested,matched.family);
        }
      }
      renderMissingFontRows();syncInspectorProps();
    };
  }
  if($("ps-missing-skip"))$("ps-missing-skip").onclick=()=>{if(missingFontDlg?.open)missingFontDlg.close();toast("已保留 PSD 原像素预览，之后可随时双击文字图层补字体")};
  if($("ps-missing-apply"))$("ps-missing-apply").onclick=()=>{
    if(missingFontDlg?.open)missingFontDlg.close();
    const left=missingFontsInDoc();
    toast(left.length?`仍有 ${left.length} 种缺失字体，图层已保留原像素预览`:"缺失字体已全部处理");
  };

  /* ---------- 文件导入 / 拖放 / 剪贴板粘贴 / 导出 ---------- */
  const camera=createPsCamera();
  function photoTarget(l=activeLayer()){
    const target=l||(layers.length===1?layers[0]:null);
    return docs.length&&target&&!target.isFolder&&!target.adjustment&&!target.textData&&
      (!target.shapeData||target.smart)&&!target.locked&&!target.pixelLock&&
      !ancestorMatches(target,g=>g.locked||g.pixelLock)?target:null;
  }
  async function openPhotoFilter(layer=activeLayer(),filter=null){
    commitTransform();commitTextEdit();commitSelFloat();
    const l=photoTarget(layer);
    if(!l||editingMask||multi.size){toast("请选择一个可编辑的照片图层或智能对象");return}
    const doc=activeDocId;
    if(adjBackup){adjBackup=null;resetAdjSliders()}
    try{
      const smart=l.smart,filters=smart?.filters||[],index=filter?filters.indexOf(filter):filters.length;
      if(index<0)return;
      let source;
      if(smart){
        source=smartRenderedSource({smart:{...smart,preview:null,filters:filters.slice(0,index)}});
      }else{
        const region=layerPixels.read(l);
        source=region?layerPixels.full(region):l.canvas;
      }
      const result=await camera.open({source,name:l.photoMeta?docName:l.name,meta:l.photoMeta,params:filter?.params});
      if(!result||doc!==activeDocId||!layers.includes(l))return;
      const {image,params}=result;
      if(!image&&!filter)return;
      if(!activeLayer())focusLayers([l]);
      if(smart){
        const before=smart.filters;
        const next=filters.slice();
        if(!image)next.splice(index,1);
        else next[index]={id:filter?.id||("sf-"+smartSourceSeq+++"-"+Date.now()),kind:"camera",params,on:true,seed:1};
        smart.filters=next;
        try{
          if(image&&!next.slice(index+1).some(f=>f.on!==false)){
            const canvas=makeCanvas(image.width,image.height);
            canvas.getContext("2d").putImageData(image,0,0);
            rememberSmartRaster(smart,canvas);paintSmartPixels(l,canvas);
          }else renderSmartLayer(l);
        }catch(error){smart.filters=before;throw error}
      }else{
        const opaque=l.background&&l.alphaLock;
        if(selection||l.alphaLock&&!opaque)withSelection(l.ctx,c=>c.putImageData(image,0,0));
        else l.ctx.putImageData(image,0,0);
        if(!opaque)dropLayerSolid(l);
        alphaBoundsCache.delete(l.canvas);layerBoundsMemo.delete(l);
      }
      render();pushFilterHistory(l,smart?"智能滤镜 · Camera Raw":"滤镜 · Camera Raw");
      syncFXQuickPane();scheduleAutosave();
    }catch(error){toast("照片调整失败："+error.message)}
  }
  let rawQueue=Promise.resolve();
  async function openRawPhoto(file,asNewDoc){
    const result=await camera.open({file});
    if(!result)return;
    let source=result.source;
    if(result.image){
      source=makeCanvas(result.image.width,result.image.height);
      source.getContext("2d").putImageData(result.image,0,0);
    }
    importBitmap(file,source,asNewDoc,result.meta,true);
  }
  function loadImageFile(file,asNewDoc,sourceHandle){
    if(/\.(abr|pugua-brushes\.json)$/i.test(file.name||""))return brushes.importFiles([file]);
    commitTransform();commitTextEdit();
    if(PS_RAW_FILES.test(file.name||"")){
      rawQueue=rawQueue.then(()=>openRawPhoto(file,asNewDoc)).catch(error=>toast("打开失败："+error.message));
      return rawQueue;
    }
    if(/\.psd$/i.test(file.name||"")){
      file.arrayBuffer().then(ab=>{
        const psd=parsePSD(ab);
        const docResRaw=psd.imageResourcesRaw;
        const folderMap=new Map();
        const ls=psd.layers.map((L,idx)=>{
          if(L.isFolder){
            const f=createLayer(L.name||("组 "+(idx+1)),"transparent",{canvas:makeCanvas(psd.w,psd.h),isFolder:true,opacity:L.opacity,_psdOpacity:L.rawOpacity,visible:L.visible,blend:L.blend});
            f.folded=!!L.folded;if(L.colorLabel)f.colorTag=L.colorLabel;
            folderMap.set(L.id,f.id);return f;
          }
          return null;
        });
        for(let idx=0;idx<psd.layers.length;idx++){
          const L=psd.layers[idx];if(!L)continue;
          if(L.isFolder){ls[idx].folderId=folderMap.get(L.folderId)||0;continue}
          const l=createLayer(L.name||("图层 "+(idx+1)),"transparent",{canvas:L.canvas,opacity:L.opacity,blend:L.blend,visible:L.visible});
          if(L.patch)layerPixels.attach(l,L.patch);
          if(L.fx)l.fx=normalizeFX(cloneFX(L.fx));
          if(L.fillOpacity!=null)l.fx.fillOpacity=L.fillOpacity;
          l.clipped=!!L.clipped;l.alphaLock=!!L.alphaLock;l.pixelLock=!!L.pixelLock;l.lockPos=!!L.lockPos;
          if(L.colorLabel)l.colorLabel=L.colorLabel;
          if(L.folderId&&folderMap.has(L.folderId))l.folderId=folderMap.get(L.folderId);
          if(L.mask){l.mask=cloneCanvas(L.mask);l.maskCtx=l.mask.getContext("2d")}
          if(L.textData){
            try{
              const td=migrateTextData(L.textData);
              td.missingFonts=Array.isArray(L.textData.missingFonts)?L.textData.missingFonts:[];
              td.fontUsage=Array.isArray(L.textData.fontUsage)?L.textData.fontUsage:[];
              td.psdText=true;td.missingFonts=Array.isArray(L.textData.missingFonts)?[...L.textData.missingFonts]:[];l.textData=td;l.textPreviewRaster=true;
            }catch{l.textData=null}
          }
          // 保存原始 PSD 的 TySh 文本块与 lfx2 图层样式原始描述符：内容未改时导出原样写回，
          // 这样 Photoshop 能继续按原始文字引擎/全部样式（含暂未建模的斜面浮雕、光泽、图案叠加）渲染。
          const raw={};
          if(L.rawTysh&&l.textData)raw.tysh=L.rawTysh.slice();
          if(L.rawLfx2)raw.lfx2=L.rawLfx2.slice();
          if(L.rawLrFx)raw.lrFx=L.rawLrFx.slice();
          if(L.rawBlocks?.length)raw.blocks=L.rawBlocks;
          if(L.rawFlags!=null)raw.flags=L.rawFlags;
          if(L.rawLocks!=null)raw.locks=L.rawLocks;
          if(L.rawFillOp!=null)raw.fillOp=L.rawFillOp;
          if(L.rawLabel!=null)raw.label=L.rawLabel;
          raw.name=L.name;
          if(L.rawTysh&&l.textData&&L.rawChs?.length)raw.chs=L.rawChs;
          if(Object.keys(raw).length){
            l._psdRaw=raw;
            l._psdSig={text:l.textData?JSON.stringify(l.textData):null,fx:l.fx?JSON.stringify(normalizeFX(cloneFX(l.fx))):null};
            if(L.rawTysh&&L.rawRect)raw.rect=L.rawRect;
          }
          ls[idx]=l;
        }
        const doc=openNewDocTab({name:file.name,w:psd.w,h:psd.h,initLayers:ls,useOpenZoom:true});
        if(doc){doc.psdResRaw=docResRaw||null;psdImageResourcesRaw=doc.psdResRaw;doc.fileHandle=sourceHandle||null;doc.sourceName=file.name||""}
        updateChannelsPanel();
        recordRecentFile(file.name);
        saveRecentSnapshot(file.name);
        renderDocTabs();
        setTool("move");
        const groupCount=ls.filter(l=>l?.isFolder).length;
        toast(`已导入 PSD：${psd.w}×${psd.h}，${ls.filter(Boolean).length-groupCount} 个图层${groupCount?" · "+groupCount+" 个组":""}${missingFontsInDoc().length?" · 有缺失字体":""}`);
        if(missingFontsInDoc().length)setTimeout(()=>openMissingFontDialog(),260);
      }).catch(err=>toast("PSD 打开失败："+err.message));
      return;
    }
    if(file.name?.endsWith(".json")){
      file.text().then(async txt=>{await loadProjectObject(JSON.parse(txt),file.name)}).catch(err=>toast("打开失败："+err.message));
      return;
    }
    const url=URL.createObjectURL(file),img=new Image();
    const meta=/\.(?:jpe?g|png)$/i.test(file.name||"")||/^image\/(jpeg|png)$/.test(file.type)?psReadPhotoMeta(file):null;
    img.onload=async()=>{
      URL.revokeObjectURL(url);
      try{importBitmap(file,img,asNewDoc,await meta)}
      catch(error){toast("打开失败："+error.message)}
    };
    img.onerror=()=>{URL.revokeObjectURL(url);toast("无法读取该图片")};
    img.src=url;
  }
  function importBitmap(file,img,asNewDoc,meta,raw=false){
    const nm=(file.name||"粘贴图片").replace(/\.[^.]+$/,"");
    const opaqueFile=raw||file.type==="image/jpeg"||/\.jpe?g$/i.test(file.name||"");
    const iw=img.naturalWidth||img.width,ih=img.naturalHeight||img.height;
    if(!iw||!ih)throw Error("无效的图片尺寸");
    let resized=false;
    if(asNewDoc||!docs.length){
      // Larger and very narrow originals must retain their aspect ratio.
      const scale=Math.min(1,16384/iw,16384/ih,Math.sqrt(64000000/(iw*ih)));
      const nw=Math.max(1,Math.floor(iw*scale)),nh=Math.max(1,Math.floor(ih*scale));
      resized=nw!==iw||nh!==ih;
      const direct=raw&&!resized;
      const l=createLayer(nm,"transparent",{canvas:direct?img:makeCanvas(nw,nh)});
      if(!direct)l.ctx.drawImage(img,0,0,nw,nh);
      if(meta)l.photoMeta=meta;
      let opaque=opaqueFile;
      if(!opaque){
        try{
          opaque=true;
          for(let y=0;y<nh&&opaque;y+=256){
            const px=l.ctx.getImageData(0,y,nw,Math.min(256,nh-y)).data;
            for(let k=3;k<px.length;k+=4)if(px[k]!==255){opaque=false;break}
          }
        }catch{opaque=false}
      }
      if(opaque){
        l.name="背景";l.background=true;l.lockPos=true;l.alphaLock=true;
        l._solid=true;l._solidBox={x:0,y:0,w:nw,h:nh};
      }
      const name=file.name||"图片.png";
      recordRecentFile(name);
      openNewDocTab({name,w:nw,h:nh,initLayers:[l],useOpenZoom:true});
      setTool("move");saveRecentSnapshot(name);
    }else{
      if(xform)commitTransform();
      const l=createLayer(nm,"transparent");
      const s=Math.min(1,W/iw,H/ih),dw=Math.max(1,Math.round(iw*s)),dh=Math.max(1,Math.round(ih*s));
      const dx=Math.round((W-dw)/2),dy=Math.round((H-dh)/2);
      l.ctx.drawImage(img,dx,dy,dw,dh);
      if(meta)l.photoMeta=meta;
      if(opaqueFile){l._solid=true;l._solidBox={x:dx,y:dy,w:dw,h:dh}}
      insertLayer(l);render();renderLayerList();syncFXQuickPane();pushHistory("置入图层");
      if(!prefs.skipTransform){if(inDrawing())drawingMode.startPlaced();else startTransform()}
    }
    toast(resized?"图片已等比缩小至 "+W+" × "+H:"已载入 "+nm);
  }

  async function loadProjectObject(proj,fileName="自动保存工程"){
    if(!proj?.W||!proj?.H||!Array.isArray(proj.layers))throw Error("无效工程");
    if(![proj.W,proj.H].every(n=>Number.isInteger(n)&&n>0&&n<=16384)||!proj.layers.length)throw Error("无效工程尺寸或图层");
    const large=layerPixels.worthwhile(proj.W,proj.H,proj.layers.length);
    async function decode(url,compact=false){
      if(!url)return null;
      const blob=url instanceof Blob;
      if(blob?url.type!=="image/png":typeof url!=="string"||!/^data:image\/png;base64,/.test(url))throw Error("仅支持内嵌 PNG 图层");
      let img;
      try{
        if((blob||compact)&&typeof createImageBitmap==="function"){
          img=await createImageBitmap(blob?url:await (await fetch(url)).blob());
        }else{
          img=new Image();img.src=blob?URL.createObjectURL(url):url;await img.decode();
        }
        if(compact){
          if(img.width!==proj.W||img.height!==proj.H)throw Error("图层尺寸无效");
          return layerPixels.trim(img);
        }
        const c=makeCanvas(img.width,img.height);c.getContext("2d").drawImage(img,0,0);return c;
      }finally{
        if(img?.close)img.close();
        else if(img){if(blob)URL.revokeObjectURL(img.src);img.removeAttribute("src")}
      }
    }
    const smartSourceMap=new Map();
    for(const source of Array.isArray(proj.smartSources)?proj.smartSources:[]){
      if(!source?.id||!source.data)continue;
      const canvas=await decode(source.data);
      smartSourceMap.set(source.id,{...source,canvas});
    }
    const list=[];
    // Older snapshots may contain dozens of full-document PNGs. Decode, trim
    // and release each full-sized bitmap before decoding the next one.
    for(const item of proj.layers){
      const b=item.backing,rect=item.pixelRect;
      const backing=b?{x:b.x,y:b.y,canvas:await decode(b.canvas),mask:await decode(b.mask)}:null;
      const mask=await decode(item.mask);
      if(rect&&![rect.x,rect.y].every(n=>Number.isSafeInteger(n)&&Math.abs(n)<=2147483647))throw Error("图层位置无效");
      const trim=large&&!rect&&!mask&&!b&&!item.isFolder&&!item.smart&&!item.shapeData&&!item.adjustment;
      const img=await decode(item.data,trim);
      const region=trim?img:rect&&img?layerPixels.patch(img,rect.x,rect.y,proj.W,proj.H):null;
      const canvas=region?.canvas||img;
      if(!item.isFolder&&(!canvas||!region&&(canvas.width!==proj.W||canvas.height!==proj.H)))throw Error("图层尺寸无效");
      if(item.adjustment)toneTable(item.adjustment);
      list.push({item,canvas,mask,backing,region});
    }
    const loadedLayers=[];
    const ids=new Map(list.map(({item})=>[item.id,layerSeq++]));
    for(const {item,canvas,mask,backing,region} of list){
      const l=createLayer(item.name,"transparent",{...extraState(item),canvas:canvas||makeCanvas(proj.W,proj.H),backing,isFolder:!!item.isFolder,
        folderId:item.folderId?ids.get(item.folderId)||0:0,folded:!!item.folded,
        visible:item.visible!==false,opacity:item.opacity??100,blend:item.blend||(item.isFolder?"pass-through":"source-over"),fx:cloneFX(item.fx),textData:item.textData?migrateTextData(item.textData):null});
      if(region){
        layerPixels.attach(l,region);
        if(item.data instanceof Blob)patchPNGs.set(canvas,Promise.resolve(item.data));
      }
      if(l.textData)l.textPreviewRaster=item.textPreviewRaster??!!l.textData.psdText;
      if(item.id)l.id=ids.get(item.id);
      if(l._glassBlurOf)l._glassBlurOf=ids.get(l._glassBlurOf)||null;
      if(l.smart){
        const source=smartSourceMap.get(l.smart.sourceId);
        if(source?.canvas)l.smart={...l.smart,source:source.canvas,version:source.version||l.smart.version||1,filters:Array.isArray(l.smart.filters)?l.smart.filters:[]};
        else l.smart=null;
      }
      l.mask=mask;l.maskCtx=mask?.getContext("2d");loadedLayers.push(l);
    }
    recordRecentFile(fileName);
    openNewDocTab({name:fileName,w:proj.W,h:proj.H,initLayers:loadedLayers,useOpenZoom:true});
    saveRecentSnapshot(fileName);
    const loadedSet=new Set(allFonts().map(f=>f.family));
    const missing=[...new Set(layers.flatMap(l=>l.textData?.fontDeps||[]).filter(f=>f&&!loadedSet.has(f)))];
    setTool("move");
    if(missing.length)toast(`缺少字体：${missing.join("、")}，可点击「+字体」导入本地字体恢复`);
  }

  // Ctrl+V 系统剪贴板直接粘贴图片为新图层！
  document.addEventListener("paste",e=>{
    if(e.target.closest("input,textarea"))return;
    const items=e.clipboardData?.items||[];
    for(const it of items){
      if(it.type.startsWith("image/")){
        const f=it.getAsFile();
        if(f){e.preventDefault();loadImageFile(f,false);return}
      }
    }
  });

  /* ---------- UI 事件绑定 ---------- */
  $("ps-tools").addEventListener("click",e=>{const b=e.target.closest(".ps-tool");if(b)setTool(b.dataset.tool)});
  $("ps-tools").addEventListener("dblclick",e=>{
    const b=e.target.closest(".ps-tool");if(!b)return;
    if(b.dataset.tool==="hand")fitView();
    else if(b.dataset.tool==="zoom")setZoom(1);
  });
  function syncSwatches(){$("ps-fg-swatch").style.background=fgColor;$("ps-fg-color").value=fgColor;$("ps-bg-swatch").style.background=bgColor;$("ps-bg-color").value=bgColor;syncPalette();if(drawingMode?.on())drawingMode.sync()}
  $("ps-fg-color").oninput=e=>{fgColor=e.target.value;pickBG=false;syncSwatches()};
  $("ps-bg-color").oninput=e=>{bgColor=e.target.value;pickBG=true;syncSwatches()};
  $("ps-swap-colors").onclick=()=>{[fgColor,bgColor]=[bgColor,fgColor];syncSwatches()};

  function localStep(redo){
    if(xform){undoWarp(xform,redo);return true}
    if(!textEdit)return false;
    closeFontPicker(true);restoreTypeState(redo?1:-1);
    if(!textEdit.composing)focusTextInput(textEdit.textarea);
    return true;
  }
  function redoStep(){
    if(!localStep(true))restoreHistory(histIdx+1);
  }
  function undoStep(){
    if(localStep(false))return;
    if(action?.type==="move-sel-pixels"){cancelFloatDrag();return}
    restoreHistory(histIdx-1);
  }
  $("ps-undo-btn").onclick=undoStep;
  $("ps-redo-btn").onclick=redoStep;
  for(const id of ["ps-undo-btn","ps-redo-btn"])$(id).onmousedown=e=>{if(textEdit)e.preventDefault()};
  $("ps-xform-btn").onclick=startTransform;
  $("ps-zoom-in").onclick=()=>setZoom(zoom*1.25);
  $("ps-zoom-out").onclick=()=>setZoom(zoom/1.25);
  $("ps-zoom-fit").onclick=fitView;
  $("ps-zoom-read").onclick=()=>{
    const raw=prompt("输入缩放百分比（8 – 6400）",String(Math.round(zoom*100)));
    if(raw==null)return;
    const n=parseFloat(String(raw).replace("%","").trim());
    if(Number.isFinite(n)&&n>0)setZoom(clamp(n/100,.08,64));
  };
  $("ps-snap-btn").onclick=()=>{snapEnabled=!snapEnabled;$("ps-snap-btn").classList.toggle("is-on",snapEnabled);toast(snapEnabled?"已开启智能吸附与参考线对齐":"已关闭吸附")};
  $("ps-ruler-btn").onclick=()=>{showRulers=!showRulers;$("ps-ruler-btn").classList.toggle("is-on",showRulers);canvasArea.classList.toggle("no-rulers",!showRulers);drawRulers()};
  $("ps-clear-guides-btn").onclick=()=>{guides=[];drawOverlay();toast("已清除所有手动参考线")};
  $("ps-grid-btn").onclick=()=>{
    showPixelGrid=!showPixelGrid;$("ps-grid-btn").classList.toggle("is-on",showPixelGrid);
    drawOverlay();paintView(true);
    toast(showPixelGrid?(zoom>=4?"已开启像素网格":"已开启像素网格（放大到 400% 以上显示 1px 网格）"):"已关闭像素网格");
  };
  let gridDlg=null;
  function openGridDialog(){
    if(!gridDlg){
      gridDlg=document.createElement("dialog");gridDlg.className="ps-dialog";gridDlg.id="ps-grid-dialog";
      gridDlg.innerHTML='<div class="ps-dialog-head"><h3>网格与吸附设置</h3><button type="button" data-gd-close title="关闭">×</button></div><div class="ps-dialog-body" id="ps-grid-fields"></div><div class="ps-dialog-foot"><button type="button" class="ps-btn" data-gd-reset>恢复默认</button><span style="flex:1"></span><button type="button" class="ps-btn primary" data-gd-close>完成</button></div>';
      document.body.appendChild(gridDlg);
      gridDlg.addEventListener("click",e=>{if(e.target.closest("[data-gd-close]"))gridDlg.close();if(e.target.closest("[data-gd-reset]")){Object.assign(gridConfig,{show:true,type:"square",size:64,columns:12,gutter:20,margin:40,baseline:24,color:"#38bdf8",opacity:28});renderGridFields();$("ps-layout-grid-btn")?.classList.add("is-on");drawOverlay()}});
      gridDlg.addEventListener("cancel",e=>{e.preventDefault();gridDlg.close()});
    }
    renderGridFields();gridDlg.showModal();
  }
  function renderGridFields(){
    const wrap=$("ps-grid-fields");if(!wrap||!gridDlg)return;wrap.innerHTML="";
    const row=(label,node)=>{const l=document.createElement("label");l.className="ps-grid-field";l.innerHTML="<span>"+label+"</span>";l.append(node);wrap.append(l);return node};
    const cb=document.createElement("input");cb.type="checkbox";cb.checked=gridConfig.show;cb.onchange=()=>{gridConfig.show=cb.checked;$("ps-layout-grid-btn").classList.toggle("is-on",gridConfig.show);drawOverlay()};row("显示网格",cb);
    const sel=document.createElement("select");sel.innerHTML='<option value="square">方形网格</option><option value="columns">列网格</option><option value="baseline">基线网格</option>';sel.value=gridConfig.type;sel.onchange=()=>{gridConfig.type=sel.value;renderGridFields();drawOverlay()};row("网格类型",sel);
    const num=(key,label,min,max,step=1)=>{const inp=document.createElement("input");inp.type="number";inp.min=min;inp.max=max;inp.step=step;inp.value=gridConfig[key];inp.oninput=()=>{const v=Number(inp.value);if(isFinite(v)){gridConfig[key]=clamp(v,min,max);drawOverlay()}};row(label,inp)};
    const rng=(key,label,min,max,step=1,unit="")=>{const box=document.createElement("span");box.className="ps-grid-range";const inp=document.createElement("input");inp.type="range";inp.min=min;inp.max=max;inp.step=step;inp.value=gridConfig[key];const out=document.createElement("output");out.textContent=gridConfig[key]+unit;inp.oninput=()=>{gridConfig[key]=Number(inp.value);out.textContent=inp.value+unit;drawOverlay()};box.append(inp,out);row(label,box)};
    if(gridConfig.type==="square")num("size","网格间距 (px)",8,512);
    if(gridConfig.type==="baseline")num("baseline","基线间距 (px)",4,200);
    if(gridConfig.type==="columns"){num("columns","列数",1,48);num("gutter","列间距 (px)",0,300);num("margin","页边距 (px)",0,600)}
    const col=document.createElement("input");col.type="color";col.value=gridConfig.color;col.oninput=()=>{gridConfig.color=col.value;drawOverlay()};row("网格颜色",col);
    rng("opacity","不透明度",5,80,1,"%");
    const tip=document.createElement("small");tip.textContent="列网格用于海报/封面排版；网格只会显示在画布覆盖层、吸附时生效，不会导出到图片。";wrap.append(tip);
  }
  $("ps-layout-grid-btn").onclick=openGridDialog;
  let snapPop=null;
  function openSnapPopup(e){
    if(!snapPop){
      snapPop=document.createElement("div");snapPop.className="ps-snap-pop";snapPop.hidden=true;
      document.body.appendChild(snapPop);
      snapPop.addEventListener("change",ev=>{
        const cb=ev.target.closest("[data-snapto]");if(!cb)return;snapTo[cb.dataset.snapto]=cb.checked;
        if(!snapTo.canvas&&!snapTo.guides&&!snapTo.layers&&!snapTo.grid)snapEnabled=false;
        else if(cb.checked)snapEnabled=true;
        $("ps-snap-btn").classList.toggle("is-on",snapEnabled);
        drawOverlay();
      });
      document.addEventListener("pointerdown",ev=>{if(!snapPop.hidden&&!ev.target.closest("#ps-snap-pop,#ps-snap-menu-btn"))snapPop.hidden=true});
    }
    const labels={canvas:"画布（边缘与中心）",guides:"参考线与标尺",layers:"图层边缘与孔洞",grid:"布局网格"};
    snapPop.innerHTML='<b>吸附到</b>'+Object.entries(labels).map(([k,t])=>'<label><input type="checkbox" data-snapto="'+k+'"'+(snapTo[k]?" checked":"")+'> '+t+'</label>').join("");
    snapPop.hidden=false;
    const r=e.currentTarget.getBoundingClientRect();snapPop.style.left=Math.max(8,Math.min(innerWidth-230,r.left))+"px";snapPop.style.top=(r.bottom+4)+"px";
  }
  $("ps-snap-menu-btn").onclick=openSnapPopup;
  $("ps-open-btn").onclick=()=>openFileDialog();
  $("ps-place-btn").onclick=()=>$("ps-file-place").click();
  $("ps-file-open").onchange=e=>{if(e.target.files[0])loadImageFile(e.target.files[0],true);e.target.value=""};
  $("ps-file-place").onchange=e=>{for(const f of e.target.files)loadImageFile(f,false);e.target.value=""};

  canvasArea.addEventListener("dragover",e=>{e.preventDefault();canvasArea.parentElement.classList.add("is-dragover")});
  canvasArea.addEventListener("dragleave",()=>canvasArea.parentElement.classList.remove("is-dragover"));
  canvasArea.addEventListener("drop",e=>{
    e.preventDefault();canvasArea.parentElement.classList.remove("is-dragover");
    const fontFiles=[...e.dataTransfer.files].filter(f=>/\.(ttf|otf|woff2?)$/i.test(f.name||""));
    if(fontFiles.length)importFontFiles(fontFiles);
    const drops=Array.from(e.dataTransfer.files),packs=drops.filter(f=>/\.(abr|pugua-brushes\.json)$/i.test(f.name||""));
    if(packs.length)brushes.importFiles(packs);
    for(const f of drops)if(!packs.includes(f)&&(f.type.startsWith("image/")||/\.(json|psd)$/i.test(f.name)||PS_RAW_FILES.test(f.name)))loadImageFile(f,docs.length===0);
  });

  $("ps-copy-btn").onclick=()=>{
    display.toBlob(async blob=>{
      try{await navigator.clipboard.write([new ClipboardItem({"image/png":blob})]);toast("已复制画布 PNG 到剪贴板")}
      catch{toast("当前浏览器限制剪贴板写入，请用「导出」保存")}
    },"image/png");
  };

  const newDlg=$("ps-new-dialog"),expDlg=$("ps-export-dialog"),gradDlg=$("ps-grad-dialog"),expAsDlg=$("ps-export-as-dialog");
  // 所有弹窗支持拖动标题栏移动，不遮挡画布实时预览
  function makeDraggableDialog(dlg){
    if(!dlg)return;
    const head=dlg.querySelector(".ps-modal-head");if(!head)return;
    let tx=0,ty=0,drag=null;
    head.addEventListener("pointerdown",e=>{
      if(e.target.closest("button,input,select"))return;
      head.setPointerCapture(e.pointerId);
      drag={sx:e.clientX,sy:e.clientY,tx,ty};
    });
    head.addEventListener("pointermove",e=>{
      if(!drag)return;
      tx=drag.tx+(e.clientX-drag.sx);ty=drag.ty+(e.clientY-drag.sy);
      dlg.style.transform=`translate3d(${Math.round(tx)}px,${Math.round(ty)}px,0)`;
    });
    head.addEventListener("pointerup",()=>{drag=null});
    head.addEventListener("pointercancel",()=>{drag=null});
  }
  [styleDlg,newDlg,expDlg,gradDlg,fillDlg,strokeDlg,expAsDlg,$("ps-camera-dialog")].forEach(makeDraggableDialog);

  // 渐变编辑器逻辑（支持从渐变工具打开 & 从图层样式「渐变叠加」嵌套打开）
  let editGradStops=[],gradApplyCallback=null,gradSelIdx=0,gradDrag=null;
  function gradSampleAt(stops,pos){
    const ss=stops.slice().sort((a,b)=>a.pos-b.pos);if(!ss.length)return {color:"#000000",op:100};
    if(pos<=ss[0].pos)return {color:ss[0].color,op:ss[0].op};
    const last=ss[ss.length-1];if(pos>=last.pos)return {color:last.color,op:last.op};
    for(let i=0;i<ss.length-1;i++){const a=ss[i],b=ss[i+1];if(pos>=a.pos&&pos<=b.pos){const t=b.pos===a.pos?0:(pos-a.pos)/(b.pos-a.pos),ca=hexToRgb(a.color),cb=hexToRgb(b.color);return {color:rgbToHex(Math.round(ca[0]+(cb[0]-ca[0])*t),Math.round(ca[1]+(cb[1]-ca[1])*t),Math.round(ca[2]+(cb[2]-ca[2])*t)),op:Math.round(a.op+(b.op-a.op)*t)}}}
    return {color:last.color,op:last.op};
  }
  function gradDlgRev(){return gradApplyCallback?false:!!toolOpts.gradReverse}
  function gradAddStopAt(pos){
    const sm=gradSampleAt(editGradStops,pos);
    editGradStops.push({pos:Math.round(clamp(pos,0,100)),color:sm.color,op:sm.op});
    editGradStops.sort((a,b)=>a.pos-b.pos);
    gradSelIdx=editGradStops.findIndex(s=>s.pos===Math.round(clamp(pos,0,100))&&s.color===sm.color);
    if(gradSelIdx<0)gradSelIdx=editGradStops.length-1;
    renderGradDialog();
  }
  function updateGradLive(){
    const css=gradCss(editGradStops,gradDlgRev());
    const p=$("ps-grad-preview-lg");if(p)p.style.background=css;
    const tf=$("ps-grad-track-fill");if(tf)tf.style.backgroundImage=css;
    const opK=$("ps-grad-op-knobs"),colK=$("ps-grad-color-knobs");
    if(opK)for(let i=0;i<opK.children.length;i++){const k=opK.children[i],s=editGradStops[i];if(!s)continue;k.style.left=clamp(s.pos,0,100)+"%";k.classList.toggle("is-sel",i===gradSelIdx)}
    if(colK)for(let i=0;i<colK.children.length;i++){const k=colK.children[i],s=editGradStops[i];if(!s)continue;k.style.left=clamp(s.pos,0,100)+"%";k.style.background=s.color;k.classList.toggle("is-sel",i===gradSelIdx)}
  }
  function renderGradDialog(){
    const grid=$("ps-grad-grid"),prev=$("ps-grad-preview-lg"),list=$("ps-grad-stops"),trackFill=$("ps-grad-track-fill");
    const presets=allGradPresets();
    grid.innerHTML="";
    presets.forEach((p,idx)=>{
      const tile=document.createElement("div");
      tile.className="ps-grad-tile"+(!gradApplyCallback&&!activeGradStops&&toolOpts.gradPresetIdx===idx?" is-active":"");
      tile.title=p.name;
      tile.style.background=gradCss(resolveGradStops(p),false);
      tile.onclick=()=>{
        if(!gradApplyCallback){toolOpts.gradPresetIdx=idx;activeGradStops=null}
        editGradStops=resolveGradStops(p);gradSelIdx=0;
        renderGradDialog();
      };
      if(idx>=BUILTIN_GRADS.length){
        const del=document.createElement("button");del.type="button";del.className="del";del.textContent="×";del.title="删除自定义预设";
        del.onclick=e=>{
          e.stopPropagation();
          customGrads.splice(idx-BUILTIN_GRADS.length,1);
          try{localStorage.setItem(GRAD_KEY,JSON.stringify(customGrads))}catch{}
          if(toolOpts.gradPresetIdx>=allGradPresets().length)toolOpts.gradPresetIdx=0;
          renderGradDialog();renderToolOpts();
        };
        tile.append(del);
      }
      grid.append(tile);
    });
    const css=gradCss(editGradStops,gradDlgRev());
    prev.style.background=css;if(trackFill)trackFill.style.backgroundImage=css;
    // 类型 / 反向 / 仿色
    if($("ps-grad-type"))$("ps-grad-type").value=gradApplyCallback?"linear":toolOpts.gradType;
    if($("ps-grad-dialog-reverse"))$("ps-grad-dialog-reverse").checked=!gradApplyCallback&&!!toolOpts.gradReverse;
    if($("ps-grad-dialog-dither"))$("ps-grad-dialog-dither").checked=!gradApplyCallback&&!!toolOpts.gradDither;
    // 双排拖拽色标
    const opK=$("ps-grad-op-knobs"),colK=$("ps-grad-color-knobs");
    if(opK)opK.innerHTML="";if(colK)colK.innerHTML="";
    editGradStops.forEach((s,i)=>{
      const k=document.createElement("button");k.type="button";
      k.className="ps-grad-knob op"+(i===gradSelIdx?" is-sel":"");
      k.style.left=clamp(s.pos,0,100)+"%";k.title=`不透明度色标：${s.op}% @ ${s.pos}%`;
      k.onpointerdown=e=>{e.preventDefault();e.stopPropagation();gradSelIdx=i;gradDrag={idx:i};renderGradDialog()};
      if(opK)opK.append(k);
      const c=document.createElement("button");c.type="button";
      c.className="ps-grad-knob color"+(i===gradSelIdx?" is-sel":"");
      c.style.left=clamp(s.pos,0,100)+"%";c.style.background=s.color;c.title=`颜色色标：${s.color} @ ${s.pos}%`;
      c.onpointerdown=e=>{e.preventDefault();e.stopPropagation();gradSelIdx=i;gradDrag={idx:i};renderGradDialog()};
      if(colK)colK.append(c);
    });
    // 选中色标控件
    const sel=editGradStops[clamp(gradSelIdx,0,editGradStops.length-1)]||editGradStops[0];
    if(sel){
      $("ps-grad-sel-color").value=/^#[0-9a-f]{6}$/i.test(sel.color)?sel.color:"#000000";
      $("ps-grad-sel-pos").value=sel.pos;$("ps-grad-sel-op").value=sel.op;
      $("ps-grad-del-stop").disabled=editGradStops.length<=2;
    }
    list.innerHTML="";
    editGradStops.forEach((s,i)=>{
      const row=document.createElement("div");row.className="ps-grad-stop-row"+(i===gradSelIdx?" is-sel":"");
      row.innerHTML=`<input type="color" value="${s.color}" aria-label="色标颜色">
        <input type="range" min="0" max="100" value="${s.pos}" title="位置"><output>${s.pos}%</output>
        <input type="range" min="0" max="100" value="${s.op}" title="不透明度"><output>${s.op}%</output>
        <button type="button" class="ps-btn icon-only" style="width:24px;height:24px;font-size:11px" title="删除色标"${editGradStops.length<=2?" disabled":""}>✕</button>`;
      row.onpointerdown=()=>{if(gradSelIdx!==i){gradSelIdx=i;}};
      const [cInp,pInp,oInp]=row.querySelectorAll("input");
      const [pOut,oOut]=row.querySelectorAll("output");
      cInp.oninput=()=>{s.color=cInp.value;updateGradLive()};
      cInp.onchange=()=>{gradSelIdx=i;renderGradDialog()};
      pInp.oninput=()=>{s.pos=Number(pInp.value);pOut.textContent=s.pos+"%";gradSelIdx=i;updateGradLive()};
      pInp.onchange=()=>{editGradStops.sort((a,b)=>a.pos-b.pos);gradSelIdx=editGradStops.indexOf(s);renderGradDialog()};
      oInp.oninput=()=>{s.op=Number(oInp.value);oOut.textContent=s.op+"%";gradSelIdx=i;updateGradLive()};
      oInp.onchange=()=>{gradSelIdx=i;renderGradDialog()};
      row.querySelector("button").onclick=()=>{if(editGradStops.length>2){editGradStops.splice(i,1);if(i<gradSelIdx)gradSelIdx--;gradSelIdx=clamp(gradSelIdx,0,editGradStops.length-1);renderGradDialog()}};
      row.onclick=e=>{if(e.target.closest("input,button"))return;if(gradSelIdx!==i){gradSelIdx=i;renderGradDialog()}};
      list.append(row);
    });
  }
  function openGradDialog(opts){
    if(opts&&typeof opts.onApply==="function"){
      gradApplyCallback=opts.onApply;
      editGradStops=(opts.stops||getActiveGradStops()).map(s=>({...s})).sort((a,b)=>a.pos-b.pos);
    }else{
      gradApplyCallback=null;
      editGradStops=getActiveGradStops().map(s=>({...s})).sort((a,b)=>a.pos-b.pos);
    }
    gradSelIdx=0;gradDrag=null;
    $("ps-grad-preset-name").value="";
    renderGradDialog();
    gradDlg.showModal();
  }
  gradDlg.addEventListener("close",()=>{gradApplyCallback=null;gradDrag=null});
  // 单击色带添加色标
  $("ps-grad-track").addEventListener("pointerdown",e=>{
    if(e.target.closest(".ps-grad-knob"))return;
    const r=$("ps-grad-track").getBoundingClientRect();
    gradAddStopAt(clamp((e.clientX-r.left)/r.width*100,0,100));
  });
  window.addEventListener("pointermove",e=>{
    if(!gradDrag||!gradDlg.open)return;
    const s=editGradStops[gradDrag.idx];if(!s)return;
    const r=$("ps-grad-track").getBoundingClientRect();
    s.pos=clamp(Math.round((e.clientX-r.left)/r.width*100),0,100);
    editGradStops.sort((a,b)=>a.pos-b.pos);gradDrag.idx=editGradStops.indexOf(s);gradSelIdx=gradDrag.idx;
    renderGradDialog();
  });
  window.addEventListener("pointerup",()=>{if(gradDrag){gradDrag=null;gradSelIdx=clamp(gradSelIdx,0,editGradStops.length-1);renderGradDialog()}});
  $("ps-grad-type").onchange=e=>{if(!gradApplyCallback){toolOpts.gradType=e.target.value;renderToolOpts()}};
  $("ps-grad-dialog-reverse").onchange=e=>{if(!gradApplyCallback){toolOpts.gradReverse=e.target.checked;renderToolOpts();renderGradDialog()}};
  $("ps-grad-dialog-dither").onchange=e=>{if(!gradApplyCallback){toolOpts.gradDither=e.target.checked;renderToolOpts()}};
  $("ps-grad-sel-color").oninput=e=>{const s=editGradStops[gradSelIdx];if(s){s.color=e.target.value;updateGradLive()}};
  $("ps-grad-sel-color").onchange=()=>renderGradDialog();
  $("ps-grad-sel-pos").oninput=e=>{const s=editGradStops[gradSelIdx];if(s){s.pos=clamp(Math.round(Number(e.target.value)||0),0,100);updateGradLive()}};
  $("ps-grad-sel-pos").onchange=()=>{const s=editGradStops[gradSelIdx];if(s){editGradStops.sort((a,b)=>a.pos-b.pos);gradSelIdx=editGradStops.indexOf(s)}renderGradDialog()};
  $("ps-grad-sel-op").oninput=e=>{const s=editGradStops[gradSelIdx];if(s){s.op=clamp(Math.round(Number(e.target.value)||0),0,100);updateGradLive()}};
  $("ps-grad-sel-op").onchange=()=>renderGradDialog();
  $("ps-grad-del-stop").onclick=()=>{if(editGradStops.length>2){editGradStops.splice(clamp(gradSelIdx,0,editGradStops.length-1),1);gradSelIdx=clamp(gradSelIdx,0,editGradStops.length-1);renderGradDialog()}};
  $("ps-grad-add-stop").onclick=()=>{
    let pos=50;const ss=editGradStops.slice().sort((a,b)=>a.pos-b.pos);
    for(let i=0;i<ss.length-1;i++){const gap=ss[i+1].pos-ss[i].pos;if(gap>1&&Math.abs((ss[i].pos+ss[i+1].pos)/2-50)<Math.abs(pos-50))pos=Math.round((ss[i].pos+ss[i+1].pos)/2)}
    gradAddStopAt(pos);
  };
  $("ps-grad-save-preset").onclick=()=>{
    const name=($("ps-grad-preset-name").value||"自定义渐变 "+(customGrads.length+1)).trim();
    customGrads.push({name,stops:editGradStops.map(s=>({...s}))});
    try{localStorage.setItem(GRAD_KEY,JSON.stringify(customGrads))}catch{}
    if(!gradApplyCallback){toolOpts.gradPresetIdx=allGradPresets().length-1;activeGradStops=null}
    renderGradDialog();renderToolOpts();toast("已保存预设："+name);
  };
  $("ps-grad-ok").onclick=()=>{
    const stops=editGradStops.map(s=>({...s})).sort((a,b)=>a.pos-b.pos);
    const cb=gradApplyCallback;
    gradApplyCallback=null;
    gradDlg.close();
    if(cb)cb(stops);
    else{activeGradStops=stops;renderToolOpts()}
  };

  /* ---------- 首选项（常规页） / 图像与画布大小 / 自动调色 ---------- */
  const prefDlg=$("ps-pref-dialog"),sizeDlg=$("ps-size-dialog");
  let sizeDlgKind="image";
  if(prefDlg)makeDraggableDialog(prefDlg);
  if(sizeDlg)makeDraggableDialog(sizeDlg);
  const PREF_CHECK_MAP={autoUpdate:"ps-pref-autoupdate",sound:"ps-pref-sound",showHome:"ps-pref-home",exportClipboard:"ps-pref-clipboard",legacyNew:"ps-pref-legacynew",resizeOnPlace:"ps-pref-resize-place",skipTransform:"ps-pref-skip-transform",smartObject:"ps-pref-smart-place",legacyXform:"ps-pref-legacy-xform",newLayerOnSmear:"ps-pref-newlayer-smear",
    dynamicColors:"ps-pref-dynamic-colors",menuColors:"ps-pref-menu-colors",simpleMenus:"ps-pref-simple-menus",showTooltips:"ps-pref-show-tooltips",
    shiftTools:"ps-pref-shift-tools",springTools:"ps-pref-spring-tools",wheelZoom:"ps-pref-wheel-zoom",animZoom:"ps-pref-anim-zoom",hudSize:"ps-pref-hud-size",hudHard:"ps-pref-hud-hard",hudOp:"ps-pref-hud-op",mouseWheelPan:"ps-pref-mouse-wheel-pan",
    quickTrans:"ps-pref-quick-trans",quickSmall:"ps-pref-quick-small",quickSrgb:"ps-pref-quick-srgb",quickLegacy:"ps-pref-quick-legacy",
    gpu:"ps-pref-gpu",reduceMotion:"ps-pref-reduce-motion",lowMem:"ps-pref-low-mem",fastGrid:"ps-pref-fast-grid",lazyThumbs:"ps-pref-lazy-thumbs"};
  const PREF_SELECT_MAP={picker:"ps-pref-picker",hud:"ps-pref-hud",interpolation:"ps-pref-interp",highlight:"ps-pref-highlight",neutral:"ps-pref-neutral",uiFont:"ps-pref-uifont",uiDensity:"ps-pref-density",xformValues:"ps-pref-xform-values",quickFmt:"ps-pref-quick-fmt",quickMeta:"ps-pref-quick-meta",histSteps:"ps-pref-hist"};
  const PREF_PAGES=["general","interface","tools","export","perf"];
  let prefPage="general",prefBackup=null,prefBound=false;
  function applyPrefsUI(save){
    applyPsTheme(prefs.uiScheme==="light"?"light":"dark",false);
    const root=document.documentElement;
    root.dataset.psUiFont=prefs.uiFont||"default";
    root.dataset.psDensity=prefs.uiDensity||"comfortable";
    root.dataset.psHighlight=prefs.highlight||"blue";
    root.dataset.psNeutral=prefs.neutral||"normal";
    root.dataset.psReduceMotion=String(!!prefs.reduceMotion);
    app.classList.toggle("is-low-mem",!!prefs.lowMem);
    app.classList.toggle("ps-dynamic-colors",!!prefs.dynamicColors);
    app.classList.toggle("ps-menu-colors",!!prefs.menuColors);
    app.classList.toggle("ps-simple-menus",!!prefs.simpleMenus);
    app.classList.toggle("ps-no-tooltips",prefs.showTooltips===false);
    MAX_HIST=clamp(Number(prefs.histSteps)||50,10,200);
    if(history.length>MAX_HIST+1){
      const drop=history.length-MAX_HIST;
      history.splice(0,Math.max(0,drop-1));histIdx=Math.max(0,histIdx-drop);
    }
    if(save)savePrefs();
  }
  function showPrefPage(name){
    if(!prefDlg)return;
    if(!PREF_PAGES.includes(name))name="general";
    prefPage=name;
    for(const b of prefDlg.querySelectorAll("[data-pref-cat]"))b.classList.toggle("is-active",b.dataset.prefCat===name);
    for(const p of prefDlg.querySelectorAll("[data-pref-page]"))p.hidden=p.dataset.prefPage!==name;
    const main=prefDlg.querySelector(".ps-pref-main");if(main)main.scrollTop=0;
  }
  function syncPrefsUI(){
    if(!prefDlg)return;
    for(const [k,id] of Object.entries(PREF_SELECT_MAP)){const el=$(id);if(el)el.value=String(prefs[k]??DEFAULT_PREFS[k])}
    for(const [k,id] of Object.entries(PREF_CHECK_MAP)){const el=$(id);if(el)el.checked=!!prefs[k]}
    if($("ps-pref-spring-delay"))$("ps-pref-spring-delay").value=Number(prefs.springDelay)||300;
    for(const b of prefDlg.querySelectorAll("[data-ui-scheme]"))b.setAttribute("aria-pressed",String((prefs.uiScheme==="light"?"light":"dark")===b.dataset.uiScheme));
    const search=$("ps-pref-search");if(search)search.value="";
    filterPrefSearch();
    showPrefPage(prefPage);
  }
  function readPrefsUI(){
    if(!prefDlg)return;
    for(const [k,id] of Object.entries(PREF_SELECT_MAP)){
      const el=$(id);if(!el)continue;
      prefs[k]=k==="histSteps"?Number(el.value):el.value;
    }
    for(const [k,id] of Object.entries(PREF_CHECK_MAP)){const el=$(id);if(el)prefs[k]=!!el.checked}
    if($("ps-pref-spring-delay"))prefs.springDelay=clamp(Number($("ps-pref-spring-delay").value)||0,0,2000);
    prefs.uiScheme=prefs.uiScheme==="light"?"light":"dark";
    for(const b of prefDlg.querySelectorAll("[data-ui-scheme]"))b.setAttribute("aria-pressed",String(prefs.uiScheme===b.dataset.uiScheme));
    applyPrefsUI(true);
  }
  function filterPrefSearch(){
    if(!prefDlg)return;
    const q=($("ps-pref-search")?.value||"").trim().toLowerCase();
    for(const page of prefDlg.querySelectorAll(".ps-pref-page")){
      let any=false;
      for(const el of page.querySelectorAll(".ps-pref-row,.ps-pref-checks label,.ps-pref-notes,.ps-grad-hint")){
        const hit=!q||el.textContent.toLowerCase().includes(q)||!!el.querySelector("input,select")?.id.toLowerCase().includes(q);
        el.hidden=!hit;if(hit)any=true;
      }
      page.dataset.hasMatch=any?"1":"0";
    }
    if(q){
      const cur=prefDlg.querySelector(`[data-pref-page="${prefPage}"]`);
      if(cur?.dataset.hasMatch!=="1"){const first=[...prefDlg.querySelectorAll(".ps-pref-page")].find(p=>p.dataset.hasMatch==="1");if(first)showPrefPage(first.dataset.prefPage)}
    }
  }
  function quickExportByPrefs(){
    if(!docs.length){toast("请先新建或打开文档");return}
    commitTransform();commitTextEdit();render();
    const fmt=prefs.quickFmt||"image/png",base=String(docName||"未命名").replace(/\.[^.]+$/,"")||"未命名";
    if(fmt==="psd"){const b=exportPSD({name:base,trackName:false,silent:true});if(b)toast("已按首选项快速导出 PSD");return}
    const out=makeCanvas(W,H),o=out.getContext("2d");
    if(fmt==="image/jpeg"||!prefs.quickTrans){o.fillStyle="#ffffff";o.fillRect(0,0,W,H)}
    o.drawImage(display,0,0);
    const q=prefs.quickSmall?0.78:0.94,ext=fmt==="image/jpeg"?"jpg":fmt==="image/webp"?"webp":"png";
    out.toBlob(blob=>{if(!blob)return;const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=`${base}.${ext}`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),4000);toast(`已按首选项快速导出 ${base}.${ext}`)},fmt,q);
  }
  function openPrefDialog(){
    if(!prefDlg)return;
    prefBackup={...prefs};
    const status=$("ps-gpu-status");
    if(status)status.textContent=getDragRenderer()?.available()?"WebGL 2 可用":"当前设备使用 Canvas 2D 回退";
    syncPrefsUI();prefDlg.showModal();
  }
  if(prefDlg){
    if(!prefBound){
      prefBound=true;
      for(const el of prefDlg.querySelectorAll(".ps-pref-main select,.ps-pref-main input[type=checkbox]"))el.addEventListener("change",readPrefsUI);
      $("ps-pref-spring-delay")?.addEventListener("change",readPrefsUI);
      prefDlg.addEventListener("click",e=>{
        const cat=e.target.closest("[data-pref-cat]");if(cat&&!cat.disabled){showPrefPage(cat.dataset.prefCat);return}
        const scheme=e.target.closest("[data-ui-scheme]");if(scheme){prefs.uiScheme=scheme.dataset.uiScheme;applyPsTheme(prefs.uiScheme,false);for(const b of prefDlg.querySelectorAll("[data-ui-scheme]"))b.setAttribute("aria-pressed",String(b===scheme));readPrefsUI();return}
        const closeBtn=e.target.closest("[data-close-modal]");
        if(closeBtn&&prefBackup){prefs={...prefBackup};applyPrefsUI(true);prefBackup=null}
      });
      prefDlg.addEventListener("cancel",()=>{if(prefBackup){prefs={...prefBackup};applyPrefsUI(true);prefBackup=null}});
      $("ps-pref-search")?.addEventListener("input",filterPrefSearch);
      $("ps-pref-prev")?.addEventListener("click",()=>{const i=PREF_PAGES.indexOf(prefPage);showPrefPage(PREF_PAGES[(i-1+PREF_PAGES.length)%PREF_PAGES.length])});
      $("ps-pref-next")?.addEventListener("click",()=>{const i=PREF_PAGES.indexOf(prefPage);showPrefPage(PREF_PAGES[(i+1)%PREF_PAGES.length])});
      $("ps-pref-reset")?.addEventListener("click",()=>{
        const keepPage=prefPage;prefs={...DEFAULT_PREFS};applyPrefsUI(true);syncPrefsUI();showPrefPage(keepPage);toast("已恢复默认首选项");
      });
      $("ps-pref-clear-hist")?.addEventListener("click",()=>{
        const keep=history.slice(Math.max(0,histIdx-4),histIdx+1);
        history=keep;histIdx=Math.max(0,keep.length-1);snapshots=[];
        updateHistoryUI();pushHistory("清理旧历史记录");toast(`已清理旧历史记录，仅保留最近 ${history.length} 步`);
      });
      $("ps-pref-quick-run")?.addEventListener("click",()=>{readPrefsUI();prefDlg.close();prefBackup=null;quickExportByPrefs()});
      $("ps-pref-ok").onclick=()=>{readPrefsUI();prefBackup=null;prefDlg.close();toast("首选项已保存")};
      $("ps-pref-reset-warn").onclick=()=>toast("已复位所有警告对话框");
      $("ps-pref-reset-quit").onclick=()=>{prefs={...DEFAULT_PREFS};applyPrefsUI(true);syncPrefsUI();toast("已恢复默认首选项")};
    }
    applyPrefsUI(false);
  }
  function openSizeDialog(kind){
    if(!docs.length){toast("请先新建或打开文档");return}
    sizeDlgKind=kind==="canvas"?"canvas":"image";
    $("ps-size-title").textContent=sizeDlgKind==="canvas"?"画布大小":"图像大小";
    $("ps-size-w").value=W;$("ps-size-h").value=H;
    $("ps-size-resample-row").hidden=sizeDlgKind==="canvas";
    $("ps-size-resample").checked=true;
    $("ps-size-note").textContent=sizeDlgKind==="canvas"?"以画布中心为基准扩展或裁剪画布，不缩放像素内容。":"缩放全部图层像素内容；重采样方式由「首选项 → 常规 → 图像插值」决定（默认两次立方较平滑，选「邻近」可保住像素画硬边）。";
    sizeDlg.showModal();
  }
  if(sizeDlg){
    $("ps-size-ok").onclick=()=>{
      const nw=clamp(Math.round(Number($("ps-size-w").value)||W),16,8192),nh=clamp(Math.round(Number($("ps-size-h").value)||H),16,8192);
      const kind=sizeDlgKind;sizeDlg.close();
      if(kind==="canvas")resizeDocument(nw,nh,false);
      else resizeDocument(nw,nh,$("ps-size-resample").checked);
    };
  }
  function trimToContent(){
    const boxes=layers.filter(l=>l.visible&&!l.isFolder&&!l.adjustment).map(layerContentBounds).filter(Boolean);
    if(!boxes.length){toast("当前没有可裁切的内容");return}
    const x=Math.min(...boxes.map(b=>b.x)),y=Math.min(...boxes.map(b=>b.y));
    const x2=Math.max(...boxes.map(b=>b.x+b.w)),y2=Math.max(...boxes.map(b=>b.y+b.h));
    const w=Math.max(1,Math.round(x2-x)),h=Math.max(1,Math.round(y2-y));
    if(w===W&&h===H&&x===0&&y===0){toast("画布边缘已贴合内容");return}
    reframe(w,h,new DOMMatrix().translate(-Math.round(x),-Math.round(y)),true,"裁切");
    toast(`已按内容边界裁切为 ${w} × ${h}`);
  }
  function autoTone(kind){
    const l=activeLayer();if(protectText())return;
    if(!l||l.isFolder||l.adjustment&&!editingMask){toast("请先选择像素图层");return}
    const ctx=editingMask&&l.maskCtx||l.ctx;
    withSelection(ctx,c=>{
      const img=c.getImageData(0,0,W,H),d=img.data,hists=[new Uint32Array(256),new Uint32Array(256),new Uint32Array(256)];
      let total=0;
      for(let i=0;i<d.length;i+=4){if(d[i+3]<8)continue;hists[0][d[i]]++;hists[1][d[i+1]]++;hists[2][d[i+2]]++;total++}
      if(!total)return;
      if(kind==="autoColor"){
        let sr=0,sg=0,sb=0,cnt=0;
        for(let i=0;i<d.length;i+=4){if(d[i+3]<8)continue;sr+=d[i];sg+=d[i+1];sb+=d[i+2];cnt++}
        const avg=(sr+sg+sb)/(3*cnt)||128,sc=[avg/(sr/cnt||1),avg/(sg/cnt||1),avg/(sb/cnt||1)];
        for(let i=0;i<d.length;i+=4){if(d[i+3]<8)continue;d[i]=clamp(Math.round(d[i]*sc[0]),0,255);d[i+1]=clamp(Math.round(d[i+1]*sc[1]),0,255);d[i+2]=clamp(Math.round(d[i+2]*sc[2]),0,255)}
        c.putImageData(img,0,0);return;
      }
      const lut=[];
      for(let ch=0;ch<3;ch++){
        const h=hists[ch];let acc=0,min=0,max=255;
        for(let v=0;v<256;v++){acc+=h[v];if(acc>=total*0.004){min=v;break}}
        acc=0;for(let v=255;v>=0;v--){acc+=h[v];if(acc>=total*0.004){max=v;break}}
        if(max<=min){min=0;max=255}
        const arr=new Uint8Array(256);for(let v=0;v<256;v++)arr[v]=clamp(Math.round((v-min)/(max-min||255)*255),0,255);
        lut.push(arr);
      }
      for(let i=0;i<d.length;i+=4){if(d[i+3]<8)continue;d[i]=lut[0][d[i]];d[i+1]=lut[1][d[i+1]];d[i+2]=lut[2][d[i+2]]}
      c.putImageData(img,0,0);
    });
    render();pushHistory(kind==="autoColor"?"自动颜色":kind==="autoContrast"?"自动对比度":"自动色调");
  }

  /* ---------- 专业分类新建文档弹窗（仿 PS a354cb82） ---------- */
  const NEW_SAVED_KEY="ps-new-presets-v1",NEW_RECENT_KEY="ps-new-recent-v1";
  // 预设数量与桌面版 Photoshop 新建文档面板保持一致，方便直接挑常用尺寸。
  const NEW_PRESETS={
    photo:[
      {name:"默认 Photoshop 大小",w:16,h:12,unit:"cm",ppi:300},
      {name:"横向，3 × 2 英寸",w:3,h:2,unit:"in",ppi:300},
      {name:"横向，6 × 4 英寸",w:6,h:4,unit:"in",ppi:300},
      {name:"横向，7 × 5 英寸",w:7,h:5,unit:"in",ppi:300},
      {name:"横向，8 × 6 英寸",w:8,h:6,unit:"in",ppi:300},
      {name:"横向，10 × 8 英寸",w:10,h:8,unit:"in",ppi:300},
      {name:"纵向，2 × 3 英寸",w:2,h:3,unit:"in",ppi:300},
      {name:"纵向，4 × 6 英寸",w:4,h:6,unit:"in",ppi:300},
      {name:"纵向，5 × 7 英寸",w:5,h:7,unit:"in",ppi:300},
      {name:"纵向，8 × 10 英寸",w:8,h:10,unit:"in",ppi:300}
    ],
    print:[
      {name:"A4",w:210,h:297,unit:"mm",ppi:300},
      {name:"A5",w:148,h:210,unit:"mm",ppi:300},
      {name:"A3",w:297,h:420,unit:"mm",ppi:300},
      {name:"A6",w:105,h:148,unit:"mm",ppi:300},
      {name:"B5",w:176,h:250,unit:"mm",ppi:300},
      {name:"Letter 信纸",w:8.5,h:11,unit:"in",ppi:300},
      {name:"Legal 法律文书",w:8.5,h:14,unit:"in",ppi:300},
      {name:"Tabloid 小报",w:11,h:17,unit:"in",ppi:300},
      {name:"4 × 6 英寸照片",w:4,h:6,unit:"in",ppi:300},
      {name:"5 × 7 英寸照片",w:5,h:7,unit:"in",ppi:300}
    ],
    art:[
      {name:"1000 像素网格",w:1000,h:1000,unit:"px",ppi:300},
      {name:"方形插画 2048 × 2048",w:2048,h:2048,unit:"px",ppi:300},
      {name:"高清壁纸 2560 × 1440",w:2560,h:1440,unit:"px",ppi:72},
      {name:"4K 壁纸 3840 × 2160",w:3840,h:2160,unit:"px",ppi:72},
      {name:"社交方图 1080 × 1080",w:1080,h:1080,unit:"px",ppi:72},
      {name:"立绘海报 1350 × 1890",w:1350,h:1890,unit:"px",ppi:300},
      {name:"明信片 10 × 15 厘米",w:10,h:15,unit:"cm",ppi:300},
      {name:"书签 5 × 15 厘米",w:5,h:15,unit:"cm",ppi:300},
      {name:"小红书封面 1242 × 1660",w:1242,h:1660,unit:"px",ppi:72},
      {name:"Banner 1920 × 600",w:1920,h:600,unit:"px",ppi:72}
    ],
    web:[
      {name:"网页 - 最常见尺寸",w:1366,h:768,unit:"px",ppi:72},
      {name:"网页 - 大尺寸",w:1920,h:1080,unit:"px",ppi:72},
      {name:"网页 - 中尺寸",w:1440,h:900,unit:"px",ppi:72},
      {name:"网页 - 最小尺寸",w:1024,h:768,unit:"px",ppi:72},
      {name:"网页 - 小尺寸",w:1280,h:800,unit:"px",ppi:72},
      {name:"MacBook Pro 13 (Retina)",w:2560,h:1600,unit:"px",ppi:72},
      {name:"MacBook Pro 15 (Retina)",w:2880,h:1800,unit:"px",ppi:72},
      {name:"iMac 27",w:2560,h:1440,unit:"px",ppi:72},
      {name:"台式机高清设计",w:1440,h:1024,unit:"px",ppi:72}
    ],
    mobile:[
      {name:"iPhone X",w:1125,h:2436,unit:"px",ppi:72},
      {name:"iPhone 8/7/6 Plus",w:1242,h:2208,unit:"px",ppi:72},
      {name:"iPhone 8/7/6",w:750,h:1334,unit:"px",ppi:72},
      {name:"iPad Pro 12.9 英寸",w:2048,h:2732,unit:"px",ppi:72},
      {name:"iPad Pro 10.5 英寸",w:1668,h:2226,unit:"px",ppi:72},
      {name:"iPad Retina",w:1536,h:2048,unit:"px",ppi:72},
      {name:"Android 1080p",w:1080,h:1920,unit:"px",ppi:72},
      {name:"Microsoft Surface Pro 4",w:2736,h:1824,unit:"px",ppi:72},
      {name:"Microsoft Surface Pro 3",w:2160,h:1440,unit:"px",ppi:72},
      {name:"iPhone 5",w:640,h:1136,unit:"px",ppi:72},
      {name:"iPad Mini",w:768,h:1024,unit:"px",ppi:72},
      {name:"Apple Watch 42mm",w:312,h:390,unit:"px",ppi:72},
      {name:"iPhone 15 Pro Max",w:1290,h:2796,unit:"px",ppi:72},
      {name:"iPhone 14 Pro",w:1179,h:2556,unit:"px",ppi:72},
      {name:"iPhone 14",w:1170,h:2532,unit:"px",ppi:72},
      {name:"iPhone 13 mini",w:1080,h:2340,unit:"px",ppi:72},
      {name:"iPad Pro 11 英寸",w:1668,h:2388,unit:"px",ppi:72},
      {name:"iPad Air",w:1640,h:2360,unit:"px",ppi:72},
      {name:"iPad",w:1620,h:2160,unit:"px",ppi:72},
      {name:"iPad Mini 5",w:1536,h:2048,unit:"px",ppi:72},
      {name:"Android 720p",w:720,h:1280,unit:"px",ppi:72},
      {name:"Android 1440p",w:1440,h:2560,unit:"px",ppi:72},
      {name:"Samsung Galaxy S8",w:1440,h:2960,unit:"px",ppi:72},
      {name:"Google Pixel 7",w:1080,h:2400,unit:"px",ppi:72},
      {name:"Google Pixel 7 Pro",w:1440,h:3120,unit:"px",ppi:72},
      {name:"Apple Watch 38mm",w:272,h:340,unit:"px",ppi:72},
      {name:"Apple Watch 44mm",w:368,h:448,unit:"px",ppi:72},
      {name:"iPhone 4/4S",w:640,h:960,unit:"px",ppi:72}
    ],
    video:[
      {name:"HDTV 1080p",w:1920,h:1080,unit:"px",ppi:72},
      {name:"HDV / HDTV 720p",w:1280,h:720,unit:"px",ppi:72},
      {name:"HDV 1080p",w:1440,h:1080,unit:"px",ppi:72},
      {name:"DVCPRO HD 720p",w:960,h:720,unit:"px",ppi:72},
      {name:"DVCPRO HD 1080p",w:1280,h:1080,unit:"px",ppi:72},
      {name:"DCI 2K 1080p",w:2048,h:1080,unit:"px",ppi:72},
      {name:"UHDTV/4K 2160p",w:3840,h:2160,unit:"px",ppi:72},
      {name:"DCI 4K 2160p",w:4096,h:2160,unit:"px",ppi:72},
      {name:"FUHDTV/8K 4320p",w:7680,h:4320,unit:"px",ppi:72},
      {name:"DCI 8K 4320p",w:8192,h:4320,unit:"px",ppi:72},
      {name:"NTSC DV",w:720,h:480,unit:"px",ppi:72},
      {name:"NTSC DV 宽银幕",w:720,h:480,unit:"px",ppi:72},
      {name:"PAL DV",w:720,h:576,unit:"px",ppi:72},
      {name:"PAL DV 宽银幕",w:720,h:576,unit:"px",ppi:72},
      {name:"DVD NTSC",w:720,h:480,unit:"px",ppi:72},
      {name:"DVD PAL",w:720,h:576,unit:"px",ppi:72},
      {name:"DVCPRO50",w:720,h:480,unit:"px",ppi:72},
      {name:"XDCAM EX 1080p",w:1920,h:1080,unit:"px",ppi:72},
      {name:"RED ONE 2K",w:2048,h:1152,unit:"px",ppi:72},
      {name:"RED ONE 4K",w:4096,h:2304,unit:"px",ppi:72},
      {name:"宽银幕 2.39:1",w:4096,h:1716,unit:"px",ppi:72},
      {name:"竖屏短视频 9:16",w:1080,h:1920,unit:"px",ppi:72},
      {name:"竖屏 4K 9:16",w:2160,h:3840,unit:"px",ppi:72},
      {name:"方形视频 1:1",w:1080,h:1080,unit:"px",ppi:72},
      {name:"经典 SD 4:3",w:640,h:480,unit:"px",ppi:72}
    ]
  };
  let savedNewPresets=[],recentNewPresets=[];
  try{savedNewPresets=JSON.parse(localStorage.getItem(NEW_SAVED_KEY)||"[]")}catch{}
  try{recentNewPresets=JSON.parse(localStorage.getItem(NEW_RECENT_KEY)||"[]")}catch{}
  let newCat="recent";
  function unitToPx(val,unit,ppi){
    const n=Number(val)||1,r=clamp(Number(ppi)||72,1,1200);
    if(unit==="in")return Math.round(n*r);
    if(unit==="cm")return Math.round(n/2.54*r);
    if(unit==="mm")return Math.round(n/25.4*r);
    return Math.round(n);
  }
  let newAspectLock=false,newAspectRatio=1280/720;
  function newRawRatio(){const w=Number($("ps-new-w").value),h=Number($("ps-new-h").value);return w>0&&h>0?w/h:newAspectRatio}
  function fmtNewDim(v){const u=$("ps-new-unit").value;return u==="px"?Math.max(1,Math.round(v)):Math.round(Math.max(0.1,v)*100)/100}
  function updateNewPxRead(){
    const u=$("ps-new-unit").value,ppi=$("ps-new-ppi").value;
    const pw=clamp(unitToPx($("ps-new-w").value,u,ppi),16,8192);
    const ph=clamp(unitToPx($("ps-new-h").value,u,ppi),16,8192);
    $("ps-new-px-read").textContent=`${pw} × ${ph} px`;
    $("ps-new-orient-v").setAttribute("aria-pressed",String(ph>pw));
    $("ps-new-orient-h").setAttribute("aria-pressed",String(pw>=ph));
  }
  function fillNewDetail(p){
    $("ps-new-name").value=p.name||("未命名-"+(docSeq+1));
    $("ps-new-w").value=p.w;$("ps-new-h").value=p.h;
    $("ps-new-unit").value=p.unit||"px";$("ps-new-ppi").value=p.ppi||72;
    if(newAspectLock)newAspectRatio=newRawRatio();
    updateNewPxRead();
  }
  function renderNewPresets(){
    const box=$("ps-new-presets");if(!box)return;
    const list=newCat==="recent"?(recentNewPresets.length?recentNewPresets:NEW_PRESETS.web):newCat==="saved"?savedNewPresets:(NEW_PRESETS[newCat]||[]);
    box.innerHTML="";
    if(!list.length){
      box.innerHTML=`<div style="grid-column:1/-1;padding:28px;text-align:center;color:var(--muted);font-size:12.5px">暂无已保存预设，可在右侧设置尺寸后点击「保存为自定义预设」</div>`;
      return;
    }
    const head=document.createElement("div");head.className="ps-new-presets-head";head.textContent=`空白文档预设 (${list.length})`;box.append(head);
    list.forEach((p,idx)=>{
      const card=document.createElement("div");card.className="ps-preset-card";
      const pw=unitToPx(p.w,p.unit||"px",p.ppi||72),ph=unitToPx(p.h,p.unit||"px",p.ppi||72);
      const ratio=pw/Math.max(1,ph);
      const tw=ratio>=1?46:Math.max(18,Math.round(42*ratio)),th=ratio>=1?Math.max(18,Math.round(46/ratio)):42;
      card.innerHTML=`<div class="ps-preset-thumb"><span style="width:${tw}px;height:${th}px"></span></div><b>${p.name}</b><small>${p.w} × ${p.h} ${p.unit||"px"}</small><small>${p.ppi||72} PPI</small>`;
      if(newCat==="saved"){
        const del=document.createElement("button");del.type="button";del.className="del";del.textContent="✕";del.title="删除预设";
        del.onclick=e=>{e.stopPropagation();savedNewPresets.splice(idx,1);try{localStorage.setItem(NEW_SAVED_KEY,JSON.stringify(savedNewPresets))}catch{};renderNewPresets()};
        card.append(del);
      }
      card.onclick=()=>{for(const x of box.children)x.classList.remove("is-cur");card.classList.add("is-cur");fillNewDetail(p)};
      box.append(card);
    });
  }
  function openNewDialog(){
    $("ps-new-name").value="未命名-"+(docSeq+1);
    $("ps-new-chain").setAttribute("aria-pressed",String(newAspectLock));
    if(newAspectLock)newAspectRatio=newRawRatio();
    renderNewPresets();updateNewPxRead();
    newDlg.showModal();
  }
  $("ps-new-btn").onclick=openNewDialog;
  for(const b of document.querySelectorAll("[data-close-modal]"))b.onclick=()=>b.closest("dialog")?.close();
  $("ps-new-cats").onclick=e=>{
    const b=e.target.closest("button[data-ncat]");if(!b)return;
    newCat=b.dataset.ncat;
    for(const x of $("ps-new-cats").querySelectorAll("button"))x.setAttribute("aria-selected",String(x===b));
    renderNewPresets();
  };
  function linkNewSize(src){
    if(!newAspectLock)return;
    const value=Number($(src).value);if(!(value>0))return;
    if(src==="ps-new-w")$("ps-new-h").value=fmtNewDim(value/newAspectRatio);
    else $("ps-new-w").value=fmtNewDim(value*newAspectRatio);
  }
  $("ps-new-w").addEventListener("input",()=>{linkNewSize("ps-new-w");updateNewPxRead()});
  $("ps-new-h").addEventListener("input",()=>{linkNewSize("ps-new-h");updateNewPxRead()});
  $("ps-new-chain").onclick=()=>{
    newAspectLock=!newAspectLock;
    $("ps-new-chain").setAttribute("aria-pressed",String(newAspectLock));
    if(newAspectLock)newAspectRatio=newRawRatio();
  };
  $("ps-new-unit").oninput=$("ps-new-unit").onchange=updateNewPxRead;
  $("ps-new-ppi").oninput=$("ps-new-ppi").onchange=updateNewPxRead;
  $("ps-new-bg").onchange=()=>{$("ps-new-bg-color").hidden=$("ps-new-bg").value!=="custom"};
  $("ps-new-orient-v").onclick=()=>{const w=Number($("ps-new-w").value),h=Number($("ps-new-h").value);if(w>h){$("ps-new-w").value=h;$("ps-new-h").value=w;if(newAspectLock)newAspectRatio=newRawRatio();updateNewPxRead()}};
  $("ps-new-orient-h").onclick=()=>{const w=Number($("ps-new-w").value),h=Number($("ps-new-h").value);if(h>w){$("ps-new-w").value=h;$("ps-new-h").value=w;if(newAspectLock)newAspectRatio=newRawRatio();updateNewPxRead()}};
  $("ps-new-save-preset").onclick=()=>{
    const rec={name:($("ps-new-name").value||"自定义预设").trim(),w:Number($("ps-new-w").value)||1280,h:Number($("ps-new-h").value)||720,unit:$("ps-new-unit").value,ppi:Number($("ps-new-ppi").value)||72};
    savedNewPresets.unshift(rec);
    try{localStorage.setItem(NEW_SAVED_KEY,JSON.stringify(savedNewPresets.slice(0,24)))}catch{}
    newCat="saved";
    for(const x of $("ps-new-cats").querySelectorAll("button"))x.setAttribute("aria-selected",String(x.dataset.ncat==="saved"));
    renderNewPresets();toast("已保存预设："+rec.name);
  };
  $("ps-new-confirm").onclick=()=>{
    const u=$("ps-new-unit").value,ppi=Number($("ps-new-ppi").value)||72;
    const nw=clamp(unitToPx($("ps-new-w").value,u,ppi),16,8192),nh=clamp(unitToPx($("ps-new-h").value,u,ppi),16,8192);
    const bg=$("ps-new-bg").value,bgC=$("ps-new-bg-color").value;
    const rawName=($("ps-new-name").value||("未命名-"+(docSeq+1))).trim();
    const rec={name:rawName,w:Number($("ps-new-w").value)||nw,h:Number($("ps-new-h").value)||nh,unit:u,ppi};
    recentNewPresets=[rec,...recentNewPresets.filter(r=>!(r.w===rec.w&&r.h===rec.h&&r.unit===rec.unit))].slice(0,12);
    try{localStorage.setItem(NEW_RECENT_KEY,JSON.stringify(recentNewPresets))}catch{}
    openNewDocTab({name:rawName.endsWith(".png")?rawName:rawName+".png",w:nw,h:nh,bg,bgColor:bgC});
    newDlg.close();
  };

  /* ---------- 图 1 三栏「导出为…」专业弹窗 + 快速导出 PNG + 单层裁剪导出 ---------- */
  function renderLayerOnlyCanvas(l){
    const fx=normalizeFX(l.fx);
    const maxStroke=Math.max(0,...fx.strokes.filter(s=>s.on).map(s=>s.size||0));
    const maxShadow=Math.max(0,...fx.dropShadows.filter(d=>d.on).map(d=>(d.size||0)+(d.dist||0)));
    const pad=Math.max(maxStroke,maxShadow,fx.outerGlow?.on?(fx.outerGlow.size||0):0);
    const full=makeCanvas(W,H),fc=full.getContext("2d");
    drawLayerWithFX(fc,l,l.opacity/100,null);
    const b=findContentBounds(full,true);
    if(!b)return full;
    const x=Math.max(0,b.x-pad),y=Math.max(0,b.y-pad),x2=Math.min(W,b.x+b.w+pad),y2=Math.min(H,b.y+b.h+pad);
    const out=makeCanvas(Math.max(1,x2-x),Math.max(1,y2-y));
    out.getContext("2d").drawImage(full,x,y,out.width,out.height,0,0,out.width,out.height);
    return out;
  }
  function quickExportPNG(scope="doc"){
    if(!docs.length){toast("请先新建或打开文档");return}
    commitSelFloat();commitTransform();commitTextEdit();
    const list=scope==="layers"?targets().map(l=>({name:l.name,canvas:renderLayerOnlyCanvas(l)})):[{name:docName.replace(/\.[^.]+$/,""),canvas:cloneCanvas(display)}];
    if(!list.length){toast("没有可导出的图层");return}
    for(const it of list){
      it.canvas.toBlob(blob=>{
        if(!blob)return;
        const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=it.name+".png";a.click();
        setTimeout(()=>URL.revokeObjectURL(a.href),4000);
      },"image/png");
    }
    toast(`已快速导出 ${list.length} 个 PNG`);
  }

  let expAsState=null;
  function fmtBytes(n){return n<1024?n+" B":n<1048576?(n/1024).toFixed(1)+" KB":(n/1048576).toFixed(2)+" MB"}
  function renderExportAsset(item,scale,st){
    const iw=Math.max(1,Math.round(st.iw*scale)),ih=Math.max(1,Math.round(st.ih*scale));
    const cw=Math.max(1,Math.round(st.cw*scale)),ch=Math.max(1,Math.round(st.ch*scale));
    const c=makeCanvas(cw,ch),ctx=c.getContext("2d");
    if(st.fmt==="image/jpeg"||(st.fmt==="image/png"&&!st.trans)){ctx.fillStyle="#ffffff";ctx.fillRect(0,0,cw,ch)}
    ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality="high";
    ctx.drawImage(item.canvas,Math.round((cw-iw)/2),Math.round((ch-ih)/2),iw,ih);
    return c;
  }
  function extOfFmt(fmt){return fmt==="image/jpeg"?"jpg":fmt==="image/webp"?"webp":"png"}
  function refreshExpAsPreview(){
    if(!expAsState)return;
    const st=expAsState,it=st.items[st.activeIdx]||st.items[0];if(!it)return;
    const sc=st.scales[0]?.scale||1;
    const outA=renderExportAsset(it,sc,st);
    const cvA=$("ps-expas-cv-a"),cvB=$("ps-expas-cv-b");
    cvA.width=outA.width;cvA.height=outA.height;cvA.getContext("2d").drawImage(outA,0,0);
    const stage=$("ps-expas-stage"),paneA=$("ps-expas-pane-a"),paneB=$("ps-expas-pane-b");
    paneB.hidden=!st.twoUp;
    const pw=paneA.clientWidth||420,ph=paneA.clientHeight||320;
    const z=st.zoomMode==="fit"?Math.min((pw-16)/outA.width,(ph-16)/outA.height,1):Number(st.zoomMode)||1;
    const tf=`translate3d(${Math.round(st.panX)}px,${Math.round(st.panY)}px,0) scale(${z}) translate(-50%,-50%)`;
    cvA.style.transform=tf;cvB.style.transform=tf;
    const fmtName=extOfFmt(st.fmt).toUpperCase();
    outA.toBlob(b=>{
      $("ps-expas-meta-a").textContent=`${fmtName} · ${outA.width}×${outA.height} · ${b?fmtBytes(b.size):"—"} (预览 ${Math.round(z*100)}%)`;
    },st.fmt,st.qual/100);
    if(st.twoUp){
      const altFmt=st.fmt==="image/png"?"image/jpeg":"image/png";
      const outB=renderExportAsset(it,sc,{...st,fmt:altFmt,trans:true});
      cvB.width=outB.width;cvB.height=outB.height;cvB.getContext("2d").drawImage(outB,0,0);
      outB.toBlob(b=>{
        $("ps-expas-meta-b").textContent=`对比 ${extOfFmt(altFmt).toUpperCase()} · ${outB.width}×${outB.height} · ${b?fmtBytes(b.size):"—"}`;
      },altFmt,0.8);
    }
  }
  function renderExpAsLeft(){
    if(!expAsState)return;
    const st=expAsState;
    const scEl=$("ps-expas-scales");scEl.innerHTML="";
    st.scales.forEach((s,i)=>{
      const row=document.createElement("div");row.className="ps-expas-scale-row";
      row.innerHTML=`<select data-sc-idx="${i}">${[0.5,1,1.5,2,3].map(v=>`<option value="${v}"${s.scale===v?" selected":""}>${v}x</option>`).join("")}</select><input type="text" value="${s.suffix}" placeholder="后缀如 @2x" maxlength="16"><button type="button" class="ps-btn icon-only" style="width:24px;height:24px;font-size:11px"${st.scales.length<=1?" disabled":""}>✕</button>`;
      const [sel,inp,del]=row.children;
      sel.onchange=()=>{s.scale=Number(sel.value);if(s.scale!==1&&!s.suffix)s.suffix=`@${s.scale}x`;renderExpAsLeft();refreshExpAsPreview()};
      inp.oninput=()=>{s.suffix=inp.value;renderExpAsItems()};
      del.onclick=()=>{if(st.scales.length>1){st.scales.splice(i,1);renderExpAsLeft();refreshExpAsPreview()}};
      scEl.append(row);
    });
    renderExpAsItems();
  }
  function renderExpAsItems(){
    if(!expAsState)return;
    const st=expAsState,listEl=$("ps-expas-items");listEl.innerHTML="";
    const names=new Set();let conflict=false;
    const ext=extOfFmt(st.fmt);
    st.items.forEach((it,idx)=>{
      const row=document.createElement("div");row.className="ps-expas-item"+(idx===st.activeIdx?" is-cur":"");
      const cb=document.createElement("input");cb.type="checkbox";cb.checked=it.checked;
      cb.onclick=e=>{e.stopPropagation();it.checked=cb.checked;$("ps-expas-check-all").checked=st.items.every(x=>x.checked)};
      const th=document.createElement("div");th.className="thumb";
      const tc=document.createElement("canvas");tc.width=68;tc.height=56;tc.getContext("2d").drawImage(it.canvas,0,0,68,56);th.append(tc);
      const info=document.createElement("div");info.className="info";
      const dims=st.scales.map(s=>`${Math.round(st.cw*s.scale)}×${Math.round(st.ch*s.scale)}`).join(" / ");
      const sizeSpan=document.createElement("small");sizeSpan.textContent=`${ext.toUpperCase()} · ${dims}`;
      for(const s of st.scales){const fn=`${it.name}${s.suffix}.${ext}`;if(names.has(fn))conflict=true;names.add(fn)}
      info.innerHTML=`<b>${it.name}.${ext}</b>`;info.append(sizeSpan);
      row.append(cb,th,info);
      row.onclick=()=>{st.activeIdx=idx;renderExpAsItems();refreshExpAsPreview()};
      listEl.append(row);
      const out0=renderExportAsset(it,st.scales[0]?.scale||1,st);
      out0.toBlob(b=>{if(b)sizeSpan.textContent=`${ext.toUpperCase()} · ${dims} · ${fmtBytes(b.size)}`},st.fmt,st.qual/100);
    });
    $("ps-expas-conflict").textContent=conflict?"存在同名冲突":"";
  }
  function openExportAsDialog(scope="doc"){
    if(!docs.length){toast("请先新建或打开文档");return}
    commitSelFloat();commitTransform();commitTextEdit();
    const rawItems=scope==="layers"
      ?targets().map(l=>({name:l.name,canvas:renderLayerOnlyCanvas(l),checked:true}))
      :[{name:docName.replace(/\.[^.]+$/,""),canvas:cloneCanvas(display),checked:true}];
    if(!rawItems.length){toast("没有可导出的内容");return}
    const base=rawItems[0].canvas;
    expAsState={
      scope,items:rawItems,activeIdx:0,
      scales:[{scale:1,suffix:""}],
      fmt:"image/png",trans:true,qual:85,
      origW:base.width,origH:base.height,iw:base.width,ih:base.height,cw:base.width,ch:base.height,
      twoUp:false,zoomMode:"fit",panX:0,panY:0
    };
    $("ps-expas-scope").textContent=scope==="layers"?`所选图层 (${rawItems.length} 项)`:"当前文档";
    $("ps-expas-fmt").value="image/png";$("ps-expas-trans").checked=true;$("ps-expas-trans-wrap").hidden=false;
    $("ps-expas-qual").value=85;$("ps-expas-qual-val").textContent="85%";$("ps-expas-qual-wrap").hidden=true;
    $("ps-expas-iw").value=base.width;$("ps-expas-ih").value=base.height;
    $("ps-expas-cw").value=base.width;$("ps-expas-ch").value=base.height;
    $("ps-expas-pct").value=100;$("ps-expas-pct-val").textContent="100%";
    $("ps-expas-zoom").value="fit";
    $("ps-expas-1up").setAttribute("aria-pressed","true");$("ps-expas-2up").setAttribute("aria-pressed","false");
    $("ps-expas-check-all").checked=true;
    expAsDlg.showModal();
    renderExpAsLeft();
    requestAnimationFrame(refreshExpAsPreview);
  }
  if(expAsDlg){
    for(const b of expAsDlg.querySelectorAll("[data-close-expas]"))b.onclick=()=>{expAsDlg.close();expAsState=null};
    $("ps-expas-add-scale").onclick=()=>{
      if(!expAsState)return;
      const nextScale=expAsState.scales.some(s=>s.scale===2)?0.5:2;
      expAsState.scales.push({scale:nextScale,suffix:`@${nextScale}x`});
      renderExpAsLeft();refreshExpAsPreview();
    };
    $("ps-expas-check-all").onchange=e=>{if(!expAsState)return;for(const it of expAsState.items)it.checked=e.target.checked;renderExpAsItems()};
    $("ps-expas-1up").onclick=()=>{if(!expAsState)return;expAsState.twoUp=false;$("ps-expas-1up").setAttribute("aria-pressed","true");$("ps-expas-2up").setAttribute("aria-pressed","false");refreshExpAsPreview()};
    $("ps-expas-2up").onclick=()=>{if(!expAsState)return;expAsState.twoUp=true;$("ps-expas-1up").setAttribute("aria-pressed","false");$("ps-expas-2up").setAttribute("aria-pressed","true");refreshExpAsPreview()};
    $("ps-expas-zoom").onchange=e=>{if(!expAsState)return;expAsState.zoomMode=e.target.value;expAsState.panX=0;expAsState.panY=0;refreshExpAsPreview()};
    $("ps-expas-zin").onclick=()=>{if(!expAsState)return;const cur=expAsState.zoomMode==="fit"?1:Number(expAsState.zoomMode);expAsState.zoomMode=String(clamp(cur*1.25,0.1,4));refreshExpAsPreview()};
    $("ps-expas-zout").onclick=()=>{if(!expAsState)return;const cur=expAsState.zoomMode==="fit"?1:Number(expAsState.zoomMode);expAsState.zoomMode=String(clamp(cur/1.25,0.1,4));refreshExpAsPreview()};
    // 预览画布拖拽平移
    let epDrag=null;
    $("ps-expas-stage").addEventListener("pointerdown",e=>{if(!expAsState)return;$("ps-expas-stage").setPointerCapture(e.pointerId);epDrag={sx:e.clientX,sy:e.clientY,px:expAsState.panX,py:expAsState.panY}});
    $("ps-expas-stage").addEventListener("pointermove",e=>{if(!epDrag||!expAsState)return;expAsState.panX=epDrag.px+(e.clientX-epDrag.sx);expAsState.panY=epDrag.py+(e.clientY-epDrag.sy);refreshExpAsPreview()});
    $("ps-expas-stage").addEventListener("pointerup",()=>{epDrag=null});
    $("ps-expas-fmt").onchange=e=>{
      if(!expAsState)return;expAsState.fmt=e.target.value;
      $("ps-expas-trans-wrap").hidden=expAsState.fmt!=="image/png";
      $("ps-expas-qual-wrap").hidden=expAsState.fmt==="image/png";
      renderExpAsItems();refreshExpAsPreview();
    };
    $("ps-expas-trans").onchange=e=>{if(!expAsState)return;expAsState.trans=e.target.checked;renderExpAsItems();refreshExpAsPreview()};
    $("ps-expas-qual").oninput=e=>{if(!expAsState)return;expAsState.qual=Number(e.target.value);$("ps-expas-qual-val").textContent=expAsState.qual+"%";renderExpAsItems();refreshExpAsPreview()};
    $("ps-expas-iw").onchange=e=>{
      if(!expAsState)return;const w=clamp(Number(e.target.value)||1,1,16384),r=expAsState.origH/Math.max(1,expAsState.origW);
      expAsState.iw=w;expAsState.ih=Math.max(1,Math.round(w*r));expAsState.cw=expAsState.iw;expAsState.ch=expAsState.ih;
      $("ps-expas-ih").value=expAsState.ih;$("ps-expas-cw").value=expAsState.cw;$("ps-expas-ch").value=expAsState.ch;
      $("ps-expas-pct").value=clamp(Math.round(w/expAsState.origW*100),10,400);$("ps-expas-pct-val").textContent=$("ps-expas-pct").value+"%";
      renderExpAsItems();refreshExpAsPreview();
    };
    $("ps-expas-ih").onchange=e=>{
      if(!expAsState)return;const h=clamp(Number(e.target.value)||1,1,16384),r=expAsState.origW/Math.max(1,expAsState.origH);
      expAsState.ih=h;expAsState.iw=Math.max(1,Math.round(h*r));expAsState.cw=expAsState.iw;expAsState.ch=expAsState.ih;
      $("ps-expas-iw").value=expAsState.iw;$("ps-expas-cw").value=expAsState.cw;$("ps-expas-ch").value=expAsState.ch;
      renderExpAsItems();refreshExpAsPreview();
    };
    $("ps-expas-pct").oninput=e=>{
      if(!expAsState)return;const p=Number(e.target.value);$("ps-expas-pct-val").textContent=p+"%";
      expAsState.iw=Math.max(1,Math.round(expAsState.origW*p/100));expAsState.ih=Math.max(1,Math.round(expAsState.origH*p/100));
      expAsState.cw=expAsState.iw;expAsState.ch=expAsState.ih;
      $("ps-expas-iw").value=expAsState.iw;$("ps-expas-ih").value=expAsState.ih;$("ps-expas-cw").value=expAsState.cw;$("ps-expas-ch").value=expAsState.ch;
      renderExpAsItems();refreshExpAsPreview();
    };
    $("ps-expas-cw").onchange=e=>{if(!expAsState)return;expAsState.cw=clamp(Number(e.target.value)||1,1,16384);renderExpAsItems();refreshExpAsPreview()};
    $("ps-expas-ch").onchange=e=>{if(!expAsState)return;expAsState.ch=clamp(Number(e.target.value)||1,1,16384);renderExpAsItems();refreshExpAsPreview()};
    $("ps-expas-reset").onclick=()=>{
      if(!expAsState)return;
      expAsState.iw=expAsState.cw=expAsState.origW;expAsState.ih=expAsState.ch=expAsState.origH;
      $("ps-expas-iw").value=expAsState.origW;$("ps-expas-ih").value=expAsState.origH;$("ps-expas-cw").value=expAsState.origW;$("ps-expas-ch").value=expAsState.origH;
      $("ps-expas-pct").value=100;$("ps-expas-pct-val").textContent="100%";
      renderExpAsItems();refreshExpAsPreview();
    };
    $("ps-expas-proj-btn").onclick=()=>{expAsDlg.close();$("ps-export-fmt").value="project";$("ps-export-qual-wrap").hidden=true;expDlg.showModal()};
    $("ps-expas-go").onclick=()=>{
      if(!expAsState)return;
      const st=expAsState,ext=extOfFmt(st.fmt),chosenItems=st.items.filter(x=>x.checked);
      if(!chosenItems.length){toast("请至少勾选一个导出项目");return}
      let count=0;
      for(const it of chosenItems){
        for(const s of st.scales){
          const out=renderExportAsset(it,s.scale,st),fname=`${it.name}${s.suffix}.${ext}`;
          out.toBlob(blob=>{
            if(!blob)return;
            const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=fname;a.click();
            setTimeout(()=>URL.revokeObjectURL(a.href),4000);
          },st.fmt,st.qual/100);
          count++;
        }
      }
      expAsDlg.close();expAsState=null;toast(`已导出 ${count} 个文件`);
    };
  }

  /* ---------- 顶部 PS 菜单栏（单击展开后横移切换 + 级联子菜单 + 沉浸模式） ---------- */
  const menubarEl=$("ps-menubar");
  const menuDrop=document.createElement("div");menuDrop.className="ps-menu-drop";menuDrop.hidden=true;app.append(menuDrop);
  const subDrop=document.createElement("div");subDrop.className="ps-submenu-drop";subDrop.hidden=true;app.append(subDrop);
  let openMenuKey=null;
  function closeMenus(){
    openMenuKey=null;menuDrop.hidden=true;subDrop.hidden=true;
    $("ps-mode-btn").setAttribute("aria-expanded","false");
    if(menubarEl)for(const b of menubarEl.querySelectorAll("button[data-menu]"))b.classList.remove("is-open");
  }
  function openBatch(mode="batch"){
    commitTransform();commitTextEdit();snapshotCurrentDoc();
    // 只在同步合成期间使用目标文档的坐标系，不切换标签、选区、历史或当前图层。
    function compose(width,height,stack){
      const old={W,H,layers};
      try{
        W=width;H=height;layers=stack;
        const out=makeCanvas(W,H);paintLayerStack(out.getContext("2d"));return out;
      }finally{W=old.W;H=old.H;layers=old.layers}
    }
    const detail={
      mode,activeId:activeDocId,toast,fgColor,filters:FILTER_DEFS,filterImageData,scaledFilterParams,
      normalizeFilter:(kind,p)=>detailFilterParams(FILTER_DEFS[kind],p),
      docs:docs.map(d=>({id:d.id,name:d.docName,canvas:()=>compose(d.W,d.H,d.layers)})),
      decodePSD:async file=>{
        const psd=parsePSD(await file.arrayBuffer());
        const stack=psd.layers.map((l,i)=>{
          const fx=cloneFX(l.fx);if(l.fillOpacity!=null)fx.fillOpacity=l.fillOpacity;
          const item={...l,id:l.id??-i-1,folderId:l.folderId||0,opacity:l.opacity??100,visible:l.visible!==false,fx,
            ctx:l.canvas?.getContext("2d"),maskCtx:l.mask?.getContext("2d")};
          return l.patch?layerPixels.attach(item,l.patch):item;
        });
        return compose(psd.w,psd.h,stack);
      }
    };
    document.dispatchEvent(new CustomEvent("ps:batch",{detail}));
  }
  function getMenuSpec(key){
    const l=activeLayer(),hasSel=!!selection?.mask,canEdit=!!(l&&!l.isFolder&&!(l.adjustment&&!editingMask));
    if(key==="mode")return [
      {label:"普通模式",checked:!drawingMode?.on(),radio:true,run:()=>drawingMode.exit()},
      {label:"绘画模式",checked:!!drawingMode?.on(),radio:true,run:()=>drawingMode.enter()},
      {label:"摄影模式",checked:false,radio:true,run:()=>openStudio()}
    ];
    if(key==="file")return [
      {label:"新建…",kbd:"Ctrl+N",run:openNewDialog},
      {label:"打开…",kbd:"Ctrl+O",run:()=>openFileDialog()},
      {label:"在 Bridge 中浏览…",kbd:"Alt+Ctrl+O",disabled:true},
      {label:"打开为…",kbd:"Alt+Shift+Ctrl+O",disabled:true},
      {label:"打开为智能对象…",disabled:true},
      {label:"最近打开文件",children:recentFiles.length?recentFiles.map(n=>({label:n,run:()=>{toast(`浏览器安全限制无法自动读取路径，请重新选择「${n}」`);openFileDialog()}})):[{label:"(暂无记录)",disabled:true}]},
      "---",
      {label:"关闭",kbd:"Ctrl+W",disabled:!docs.length,run:()=>closeDoc(activeDocId)},
      {label:"关闭全部",kbd:"Ctrl+Shift+W",disabled:!docs.length,run:()=>{closeAllDocs()}},
      {label:"关闭并转到 Bridge…",disabled:true},
      "---",
      {label:"存储",kbd:"Ctrl+S",disabled:!docs.length,run:()=>savePSD(false)},
      {label:"存储为…",kbd:"Ctrl+Shift+S",disabled:!docs.length,run:()=>savePSD(true)},
      {label:"存储副本…",disabled:!docs.length,run:()=>savePSD(true,true)},
      {label:"恢复",disabled:true},
      {label:"自动保存",checked:autoSaveEnabled,run:()=>setAutoSaveEnabled(!autoSaveEnabled)},
      "---",
      {label:"导出",children:[
        {label:"快速导出为 PNG",run:()=>quickExportPNG("doc")},
        {label:"导出为…",kbd:"Alt+Ctrl+E",run:()=>openExportAsDialog("doc")},
        "---",
        {label:"保存可编辑工程 (.json)",run:()=>{$("ps-export-fmt").value="project";$("ps-export-qual-wrap").hidden=true;expDlg.showModal()}},
        {label:"导出分层 PSD (.psd)",run:()=>{const blob=exportPSD({trackName:false});if(blob)toast("已导出分层 PSD")}}
      ]},
      "---",
      {label:"搜索 Adobe Stock…",disabled:true},
      {label:"搜索 Adobe Express 模板…",disabled:true},
      {label:"置入嵌入对象…",run:()=>$("ps-file-place").click()},
      {label:"置入链接的智能对象…",disabled:true},
      {label:"置入免费的 Adobe Stock 图像…",disabled:true},
      {label:"打包…",disabled:true},
      "---",
      {label:"自动",children:[{label:"批处理…",run:()=>openBatch()},{label:"创建快捷批处理…",disabled:true},{label:"图像处理器…",run:()=>openBatch("processor")}]},
      {label:"脚本",children:[{label:"浏览…",disabled:true},{label:"图像处理器…",run:()=>openBatch("processor")}]},
      {label:"导入",children:[{label:"变量数据组…",disabled:true},{label:"置入图片为图层…",run:()=>$("ps-file-place").click()}]},
      "---",
      {label:"文件简介…",kbd:"Alt+Shift+Ctrl+I",disabled:true},
      {label:"打印…",kbd:"Ctrl+P",disabled:true},
      {label:"打印一份",kbd:"Alt+Shift+Ctrl+P",disabled:true},
      {label:"退出",kbd:"Ctrl+Q",run:()=>toast("请直接关闭浏览器标签页退出")}
    ];
    if(key==="edit")return [
      {label:"还原",kbd:"Ctrl+Z",disabled:!canStep(false),run:undoStep},
      {label:"重做",kbd:"Ctrl+Y",disabled:!canStep(true),run:redoStep},
      {label:"切换最终状态",kbd:"Alt+Ctrl+Z",disabled:history.length<2,run:()=>restoreHistory(history.length-1)},
      "---",
      {label:"渐隐…",kbd:"Shift+Ctrl+F",disabled:true},
      "---",
      {label:"剪切",kbd:"Ctrl+X",disabled:!canEdit,run:cutSelectionToClip},
      {label:"拷贝",kbd:"Ctrl+C",disabled:!canEdit,run:()=>copySelectionToClip(false)},
      {label:"合并拷贝",kbd:"Ctrl+Shift+C",run:()=>copySelectionToClip(true)},
      {label:"粘贴",kbd:"Ctrl+V",disabled:!appClip,run:pasteFromAppClip},
      {label:"选择性粘贴",disabled:true,children:[{label:"原位粘贴…",disabled:true},{label:"粘贴到…",disabled:true}]},
      {label:"清除",kbd:"Delete",disabled:!canEdit,run:clearSelectionPixels},
      "---",
      {label:"搜索",kbd:"Ctrl+F",disabled:true},
      {label:"拼写检查…",disabled:true},
      {label:"查找和替换文本…",disabled:true},
      "---",
      {label:"填充…",kbd:"Shift+F5",disabled:!canEdit,run:openFillDialog},
      {label:"描边…",disabled:!canEdit||!hasSel,run:openStrokeDialog},
      {label:"内容识别填充…",disabled:!canEdit||!hasSel,run:()=>{if(protectText())return;contentAwareFill()}},
      {label:"生成式填充…",disabled:true},
      {label:"生成图像…",disabled:true},
      {label:"移除反射…",disabled:true},
      "---",
      {label:"内容识别缩放",kbd:"Alt+Shift+Ctrl+C",disabled:true},
      {label:"操控变形",disabled:true},
      {label:"透视变形",disabled:true},
      {label:"自由变换",kbd:"Ctrl+T",disabled:!canEdit,run:startTransform},
      {label:"变换",disabled:!canEdit,children:[
        {label:"缩放",run:()=>focusTransformField("ps-xf-w")},
        {label:"旋转",run:()=>focusTransformField("ps-xf-a")},
        {label:"斜切",run:()=>focusTransformField("ps-xf-sh")},
        {label:"扭曲",run:()=>changeWarpMode("distort")},
        {label:"透视",run:()=>changeWarpMode("perspective")},
        {label:"变形",run:()=>changeWarpMode("warp")},
        "---",
        {label:"水平翻转",run:()=>transformLayer("flipH")},
        {label:"垂直翻转",run:()=>transformLayer("flipV")},
        {label:"顺时针 90°",run:()=>transformLayer("rotR")},
        {label:"逆时针 90°",run:()=>transformLayer("rotL")}
      ]},
      {label:"旋转对象",children:[
        {label:"顺时针 90°",run:()=>transformLayer("rotR")},
        {label:"逆时针 90°",run:()=>transformLayer("rotL")},
        {label:"180°",run:()=>transformLayer("rot180")}
      ]},
      {label:"自动对齐图层",disabled:true},
      {label:"自动混合图层…",disabled:true},
      {label:"天空替换…",disabled:true},
      "---",
      {label:"定义画笔预设…",disabled:!canEdit,run:()=>brushes.defineTip()},
      {label:"定义图案…",disabled:true},
      {label:"定义自定形状…",disabled:true},
      "---",
      {label:"清理",disabled:true},
      {label:"Adobe PDF 预设…",disabled:true},
      {label:"预设",disabled:true},
      {label:"远程连接…",disabled:true},
      "---",
      {label:"颜色设置…",kbd:"Shift+Ctrl+K",disabled:true},
      {label:"OpenColorIO 设置",disabled:true},
      {label:"指定配置文件",disabled:true},
      {label:"转换为配置文件",disabled:true},
      "---",
      {label:"键盘快捷键…",kbd:"Ctrl+Alt+Shift+K",run:()=>window.openPsGuide?.("keys")},
      {label:"菜单…",disabled:true},
      {label:"工具栏…",disabled:true},
      {label:"首选项",children:[
        {label:"常规…",kbd:"Ctrl+K",run:openPrefDialog},
        {label:"界面…",disabled:true},
        {label:"工作区…",disabled:true},
        {label:"工具…",disabled:true},
        {label:"性能…",disabled:true},
        {label:"单位与标尺…",disabled:true},
        {label:"参考线、网格和切片…",disabled:true},
        {label:"增效工具…",disabled:true},
        {label:"文字…",disabled:true}
      ]}
    ];
    if(key==="image")return [
      {label:"模式",children:[
        {label:"RGB 颜色",checked:true,run:()=>{}},
        {label:"灰度",disabled:true},{label:"位图",disabled:true},{label:"CMYK 颜色",disabled:true},{label:"索引颜色",disabled:true},{label:"Lab 颜色",disabled:true},
        "---",{label:"8 位/通道",checked:true,run:()=>{}},{label:"16 位/通道",disabled:true},{label:"32 位/通道",disabled:true}
      ]},
      {label:"调整",children:[
        {label:"亮度/对比度…",run:()=>toneDialog("bright")},
        {label:"色阶…",kbd:"Ctrl+L",run:()=>toneDialog("levels")},
        {label:"曲线…",kbd:"Ctrl+M",run:()=>toneDialog("curves")},
        {label:"曝光度…",run:()=>toneDialog("exposure")},
        "---",
        {label:"色相/饱和度…",kbd:"Ctrl+U",run:()=>toneDialog("hsl")},
        {label:"去色",kbd:"Ctrl+Shift+U",run:()=>applyFilter("grayscale")},
        {label:"反相",kbd:"Ctrl+I",run:()=>applyFilter("invert")},
        "---",
        {label:"色彩平衡…",run:()=>toneDialog("colorBalance")},
        {label:"黑白…",disabled:true},
        {label:"照片滤镜…",run:()=>toneDialog("photoFilter")},
        {label:"通道混合器…",disabled:true},
        {label:"颜色查找…",disabled:true},
        {label:"渐变映射…",run:()=>toneDialog("gradientMap")},
        {label:"可选颜色…",disabled:true},
        {label:"阴影/高光…",disabled:true},
        {label:"HDR 色调…",disabled:true},
        {label:"变化…",disabled:true},
        {label:"匹配颜色…",disabled:true},
        {label:"替换颜色…",disabled:true},
        "---",
        {label:"阈值…",run:()=>toneDialog("threshold")},
        {label:"海报化…",run:()=>toneDialog("posterize")}
      ]},
      {label:"自动色调",kbd:"Ctrl+Shift+L",run:()=>autoTone("autoTone")},
      {label:"自动对比度",kbd:"Alt+Shift+Ctrl+L",run:()=>autoTone("autoContrast")},
      {label:"自动颜色",kbd:"Ctrl+Shift+B",run:()=>autoTone("autoColor")},
      "---",
      {label:"图像大小…",kbd:"Alt+Ctrl+I",run:()=>openSizeDialog("image")},
      {label:"画布大小…",kbd:"Alt+Ctrl+C",run:()=>openSizeDialog("canvas")},
      {label:"图像旋转",disabled:!layers.length,children:[
        {label:"180°",run:()=>reframe(W,H,new DOMMatrix().translate(W,H).rotate(180),true,"旋转画布 180°")},
        {label:"顺时针 90°",run:()=>reframe(H,W,new DOMMatrix().translate(H,0).rotate(90),true,"顺时针旋转画布 90°")},
        {label:"逆时针 90°",run:()=>reframe(H,W,new DOMMatrix().translate(0,W).rotate(-90),true,"逆时针旋转画布 90°")},
        "---",
        {label:"水平翻转画布",run:()=>reframe(W,H,new DOMMatrix().translate(W,0).scale(-1,1),true,"水平翻转画布")},
        {label:"垂直翻转画布",run:()=>reframe(W,H,new DOMMatrix().translate(0,H).scale(1,-1),true,"垂直翻转画布")},
        "---",
        {label:"任意角度…",disabled:true}
      ]},
      {label:"裁剪",kbd:"C",disabled:!layers.length,run:()=>setTool("crop")},
      {label:"裁切…",disabled:!layers.length,run:trimToContent},
      {label:"显示全部",disabled:!layers.some(x=>x.backing),run:revealAll},
      "---",
      {label:"复制…",disabled:true},
      {label:"应用图像…",disabled:true},
      {label:"计算…",disabled:true},
      "---",
      {label:"变量",disabled:true,children:[{label:"定义…",disabled:true}]},
      {label:"应用数据组…",disabled:true},
      {label:"陷印…",disabled:true},
      "---",
      {label:"分析",disabled:true,children:[{label:"设置测量比例…",disabled:true}]}
    ];
    if(key==="layer")return [
      {label:"新建图层",kbd:"Ctrl+Shift+N",run:()=>$("ps-layer-add").click()},
      {label:"新建图层组",run:()=>$("ps-layer-folder").click()},
      {label:"编组图层",kbd:"Ctrl+G",run:groupSelected},
      {label:"取消编组",kbd:"Ctrl+Shift+G",disabled:!l?.isFolder&&!parent(l),run:ungroupSelected},
      {label:"排列",children:[
        {label:"置顶",kbd:"Ctrl+Shift+]",run:()=>moveSelectedLayers("top")},
        {label:"上移一层",kbd:"Ctrl+]",run:()=>moveSelectedLayers("up")},
        {label:"下移一层",kbd:"Ctrl+[",run:()=>moveSelectedLayers("down")},
        "---",
        {label:"置底",kbd:"Ctrl+Shift+[",run:()=>moveSelectedLayers("bottom")}
      ]},
      {label:"通过拷贝的图层",kbd:"Ctrl+J",run:layerViaCopy},
      {label:"通过剪切的图层",kbd:"Ctrl+Shift+J",disabled:!hasSel||!canEdit,run:layerViaCut},
      "---",
      {label:"图层样式…",disabled:!canEdit,run:()=>openStyleDialog(l)},
      {label:"新建调整图层",children:[
        {label:"亮度/对比度…",run:()=>toneDialog("bright")},
        {label:"色阶…",run:()=>toneDialog("levels")},
        {label:"曲线…",run:()=>toneDialog("curves")},
        {label:"曝光度…",run:()=>toneDialog("exposure")},
        {label:"色相/饱和度…",run:()=>toneDialog("hsl")},
        {label:"色彩平衡…",run:()=>toneDialog("colorBalance")},
        {label:"照片滤镜…",run:()=>toneDialog("photoFilter")},
        {label:"渐变映射…",run:()=>toneDialog("gradientMap")},
        {label:"阈值…",run:()=>toneDialog("threshold")},
        {label:"海报化…",run:()=>toneDialog("posterize")},
        "---",
        {label:"去色",run:()=>toneDialog("desat")},
        {label:"反相",run:()=>toneDialog("invert")}
      ]},
      {label:l?.clipped?"释放剪贴蒙版":"创建剪贴蒙版",kbd:"Ctrl+Alt+G",disabled:!l||l.isFolder,run:toggleClip},
      {label:l?.smart?"编辑智能对象内容…":"转换为智能对象",disabled:!l||l.isFolder||!!l.adjustment,run:()=>l?.smart?openSmartEditor(l):convertToSmartObject(l)},
      {label:"栅格化智能对象",disabled:!l?.smart,run:()=>rasterizeSmartLayers([l])},
      "---",
      {label:"对齐图层到画布",children:[
        {label:"左对齐",run:()=>alignLayers("left")},
        {label:"水平居中",run:()=>alignLayers("hcenter")},
        {label:"右对齐",run:()=>alignLayers("right")},
        "---",
        {label:"顶对齐",run:()=>alignLayers("top")},
        {label:"垂直居中",run:()=>alignLayers("vcenter")},
        {label:"底对齐",run:()=>alignLayers("bottom")}
      ]},
      "---",
      {label:isClipBase(activeLayer())?"合并剪贴蒙版":multi.size?"合并图层":"向下合并",kbd:"Ctrl+E",run:()=>$("ps-layer-merge").click()},
      {label:"盖印可见图层",kbd:"Ctrl+Alt+Shift+E",run:stampVisible},
      {label:"合并可见图层",kbd:"Ctrl+Shift+E",run:mergeVisibleLayers},
      {label:"拼合图像",run:flattenImage}
    ];
    if(key==="type")return [
      {label:"横排文字工具",kbd:"T",run:()=>setTool("text")},
      {label:"直排文字工具",run:()=>setTool("vtext")},
      {label:"文字样式预设",children:Object.entries(TEXT_STYLE_PRESETS).map(([id,p])=>({label:p.label,run:()=>applyTextStylePreset(id)}))},
      {label:"沿路径排字",run:pathTextAction},
      {label:"文字转轮廓",disabled:!activeLayer()?.textData,run:textToOutline},
      "---",
      {label:"导入本地字体…",run:()=>$("ps-font-input").click()},
      {label:"打开字体选择器",run:()=>{setTool("text");openFontPicker($("ps-font-pick-btn"))}}
    ];
    if(key==="select")return [
      {label:"全部",kbd:"Ctrl+A",run:()=>combineSelection({kind:"rect",x:0,y:0,w:W,h:H},null,"replace")},
      {label:"取消选择",kbd:"Ctrl+D",disabled:!hasSel,run:()=>clearSelection(true)},
      {label:"重新选择",kbd:"Ctrl+Shift+D",disabled:!lastSelection,run:reselectLast},
      {label:"反向",kbd:"Ctrl+Shift+I",disabled:!hasSel,run:invertSelection},
      "---",
      {label:"羽化…",disabled:!hasSel,run:featherSelectionPrompt},
      {label:"修改",disabled:!hasSel,children:[
        {label:"扩展…",run:()=>modifySelectionPrompt("expand")},
        {label:"收缩…",run:()=>modifySelectionPrompt("contract")},
        {label:"边界…",run:()=>modifySelectionPrompt("border")}
      ]},
      {label:"变换选区",disabled:!hasSel,run:startTransformSelection},
      "---",
      {label:"扩大选取",disabled:!hasSel,run:growSelection},
      {label:"选取相似",run:similarSelection},
      {label:"选择并遮住…",kbd:"Ctrl+Alt+R",disabled:!hasSel,run:openSelectMaskDialog},
      "---",
      {label:"存储选区…",disabled:!hasSel,run:saveSelectionPrompt},
      {label:"载入选区…",disabled:!savedSelections.size,run:loadSelectionPrompt}
    ];
    if(key==="filter"){
      const smartItems=(l?.smart?.filters||[]).map(f=>({label:`${f.on===false?"□":"☑"} ${FILTER_DEFS[f.kind]?.name||f.kind}`,children:[
        {label:"重新调整参数…",run:()=>editSmartFilter(l,f)},
        {label:f.on===false?"启用":"停用",run:()=>toggleSmartFilter(l,f)},
        {label:"删除此智能滤镜",run:()=>removeSmartFilter(l,f)}
      ]}));
      return [
        {label:"Camera Raw 滤镜…",kbd:"Ctrl+Shift+A",disabled:!photoTarget(l)||editingMask||!!multi.size,run:()=>openPhotoFilter()},
        "---",
        {label:lastFilterParams?`上次滤镜 (${FILTER_DEFS[lastFilterParams.kind]?.name||lastFilterParams.kind})`:lastFilter?`上次滤镜 (${lastFilter})`:"上次滤镜操作",kbd:"Ctrl+F",disabled:!(lastFilter||lastFilterParams)||!canEdit,run:repeatLastFilter},
        "---",
        l?.smart?{label:"智能滤镜",children:smartItems.length?smartItems:[{label:"(尚无智能滤镜，选择下方滤镜应用到智能对象)",disabled:true}]}:{label:"转换为智能滤镜（先转成智能对象）",disabled:!canEdit,run:()=>convertToSmartObject(l)},
        "---",
        ...FILTER_CATEGORIES.map(([id,label,kinds])=>({label,children:kinds.map(k=>({label:FILTER_DEFS[k].name+"…",disabled:!canEdit||(l?.smart&&false),run:()=>openFilterDialog(k)}))})),
        "---",
        {label:"快捷滤镜",children:[
          {label:"清晰锐化",disabled:!canEdit,run:()=>applyFilter("sharpen")},
          {label:"全层马赛克",disabled:!canEdit,run:()=>applyFilter("pixelate")},
          {label:"暗角氛围",disabled:!canEdit,run:()=>applyFilter("vignette")},
          {label:"复古怀旧",disabled:!canEdit,run:()=>applyFilter("sepia")},
          {label:"一键去白底",disabled:!canEdit,run:()=>applyFilter("autowhite")}
        ]}
      ];
    }
    if(key==="view")return [
      {label:"放大",kbd:"Ctrl++",run:()=>setZoom(zoom*1.25)},
      {label:"缩小",kbd:"Ctrl+-",run:()=>setZoom(zoom/1.25)},
      {label:"按屏幕大小缩放",kbd:"Ctrl+0",run:fitView},
      {label:"100% 实际像素",kbd:"Ctrl+1",run:()=>setZoom(1)},
      "---",
      {label:"标尺",kbd:"Ctrl+R",checked:showRulers,run:()=>$("ps-ruler-btn").click()},
      {label:"对齐吸附",checked:snapEnabled,run:()=>$("ps-snap-btn").click()},
      {label:"吸附到",children:[
        {label:"画布边缘与中心",checked:snapTo.canvas,run:()=>{snapTo.canvas=!snapTo.canvas;$("ps-snap-btn").classList.toggle("is-on",snapEnabled)}},
        {label:"参考线与标尺",checked:snapTo.guides,run:()=>{snapTo.guides=!snapTo.guides}},
        {label:"图层边缘与孔洞",checked:snapTo.layers,run:()=>{snapTo.layers=!snapTo.layers}},
        {label:"布局网格",checked:snapTo.grid,run:()=>{snapTo.grid=!snapTo.grid}}
      ]},
      {label:"显示参考线",kbd:"Ctrl+;",checked:showGuides,run:()=>{showGuides=!showGuides;drawOverlay()}},
      {label:"像素网格",checked:showPixelGrid,run:()=>$("ps-grid-btn").click()},
      {label:"布局网格设置…",checked:gridConfig.show,run:openGridDialog},
      {label:"对称绘制",checked:symMode!=="off",run:()=>{const i=SYM_MODES.indexOf(symMode);symMode=SYM_MODES[(i+1)%SYM_MODES.length];renderToolOpts();drawOverlay();toast(symMode==="off"?"已关闭对称绘制":SYM_LABELS[symMode].replace("："," "))}},
      {label:"清除参考线",disabled:!guides.length,run:()=>$("ps-clear-guides-btn").click()},
      "---",
      {label:"深色专业界面",checked:psTheme==="dark",run:()=>{if(psTheme!=="dark")$("ps-theme-btn").click()}},
      {label:"浅色界面",checked:psTheme==="light",run:()=>{if(psTheme!=="light")$("ps-theme-btn").click()}},
      {label:"全屏",kbd:"F11",checked:!!document.fullscreenElement,run:toggleFullscreen}
    ];
    if(key==="window")return [
      {label:"文字上下文任务栏",checked:!textFloatHidden,run:()=>setTextFloatHidden(!textFloatHidden)},
      {label:"颜色",checked:!$("ps-palette-body")?.hidden&&!app.classList.contains("is-immersive"),run:()=>{app.classList.remove("is-immersive");toggleDock("palette")}},
      {label:"属性",checked:inspectorPanelTab==="props"&&!$("ps-inspector-body")?.hidden&&!app.classList.contains("is-immersive"),run:()=>{app.classList.remove("is-immersive");if(inspectorPanelTab==="props")toggleDock("inspector");else showInspectorTab("props")}},
      {label:"调整",checked:inspectorPanelTab==="adjust"&&!$("ps-inspector-body")?.hidden&&!app.classList.contains("is-immersive"),run:()=>{app.classList.remove("is-immersive");if(inspectorPanelTab==="adjust")toggleDock("inspector");else showInspectorTab("adjust")}},
      {label:"库",checked:inspectorPanelTab==="library"&&!$("ps-inspector-body")?.hidden&&!app.classList.contains("is-immersive"),run:()=>{app.classList.remove("is-immersive");if(inspectorPanelTab==="library")toggleDock("inspector");else showInspectorTab("library")}},
      "---",
      {label:"图层",checked:layerPanelTab==="layers"&&!$("ps-bottom-body")?.hidden&&!app.classList.contains("is-immersive"),run:()=>{app.classList.remove("is-immersive");if(layerPanelTab==="layers")toggleDock("layers");else showLayerTab("layers")}},
      {label:"通道",checked:layerPanelTab==="channels"&&!$("ps-bottom-body")?.hidden&&!app.classList.contains("is-immersive"),run:()=>{app.classList.remove("is-immersive");if(layerPanelTab==="channels")toggleDock("layers");else showLayerTab("channels")}},
      {label:"路径",checked:layerPanelTab==="paths"&&!$("ps-bottom-body")?.hidden&&!app.classList.contains("is-immersive"),run:()=>{app.classList.remove("is-immersive");if(layerPanelTab==="paths")toggleDock("layers");else showLayerTab("paths")}},
      {label:"历史记录",run:()=>openHistoryPanel()},
      "---",
      {label:"画笔设置",kbd:"F5",checked:brushes.opened(),run:()=>{app.classList.remove("is-immersive");toggleBrushPop()}},
      {label:"颜色（快捷切换）",kbd:"F6",run:()=>{app.classList.remove("is-immersive");toggleDock("palette")}},
      {label:"图层（快捷切换）",kbd:"F7",run:()=>{app.classList.remove("is-immersive");toggleDock("layers")}},
      {label:"信息",kbd:"F8",run:()=>toast(docs.length?`${docName} · ${W}×${H} px · ${layers.length} 个图层 · 缩放 ${Math.round(zoom*100)}%`:"没有打开的文档")},
      "---",
      {label:"排列",children:[
        {label:"平铺所有面板",run:()=>{app.classList.remove("is-immersive");toggleDock("palette",true);toggleDock("inspector",true);toggleDock("layers",true)}},
        {label:"全部折叠",run:()=>{app.classList.remove("is-immersive");toggleDock("palette",false);toggleDock("inspector",false);toggleDock("layers",false)}},
        {label:"重置面板布局",run:()=>{app.classList.remove("is-immersive");for(const id of ["ps-palette","ps-block-inspector"]){const el=$(id);if(el){el.style.flex="";el.style.height=""}}toggleDock("palette",true);toggleDock("inspector",true);toggleDock("layers",true);showInspectorTab("props");showLayerTab("layers");toast("面板布局已复位")}}
      ]},
      {label:"工作区",children:[
        {label:"复位「基本功能」",checked:true,run:()=>{app.classList.remove("is-immersive");for(const id of ["ps-palette","ps-block-inspector"]){const el=$(id);if(el){el.style.flex="";el.style.height=""}}toggleDock("palette",true);toggleDock("inspector",true);toggleDock("layers",true);showInspectorTab("props");showLayerTab("layers")}},
        {label:"展开工具栏",checked:toolsExpanded,run:()=>{if(!toolsExpanded)$("ps-tools-toggle").click()}},
        {label:"收起工具栏",checked:!toolsExpanded,run:()=>{if(toolsExpanded)$("ps-tools-toggle").click()}},
        "---",
        {label:"深色界面",checked:psTheme==="dark",run:()=>{if(psTheme!=="dark")$("ps-theme-btn").click()}},
        {label:"浅色界面",checked:psTheme==="light",run:()=>{if(psTheme!=="light")$("ps-theme-btn").click()}},
        "---",
        {label:"隐藏/显示面板（沉浸）",kbd:"Tab",checked:app.classList.contains("is-immersive"),run:toggleImmersive}
      ]},
      "---",
      ...(docs.length?docs.map(d=>({label:(d.id===activeDocId?"✓ ":"　")+String(d.docName||"未命名"),checked:d.id===activeDocId,run:()=>switchDoc(d.id)})):[{label:"(没有打开的文档)",disabled:true}])
    ];
    return [
      {label:"使用教程与功能亮点",run:()=>window.openPsGuide&&window.openPsGuide()},
      "---",
      {label:"命令搜索…",kbd:"Ctrl+Alt+P",run:openCommandPalette},
      "---",
      {label:"常用快捷键提示",run:()=>window.openPsGuide?.("keys")},
    ];
  }
  function renderMenuItems(container,items,isSub=false){
    container.innerHTML="";
    for(const it of items.filter(Boolean)){
      if(it==="---"){const hr=document.createElement("hr");hr.className="ps-menu-sep";container.append(hr);continue}
      const b=document.createElement("button");b.type="button";b.className="ps-menu-item";
      b.disabled=!!it.disabled;
      b.setAttribute("role",it.radio?"menuitemradio":"menuitem");
      if(it.radio)b.setAttribute("aria-checked",String(it.checked));
      if(it.children)b.setAttribute("aria-haspopup","menu");
      b.onkeydown=e=>{
        if(e.key==="ArrowRight"&&it.children){b.onmouseenter?.();subDrop.querySelector("button:enabled")?.focus()}
        else if(e.key==="ArrowLeft"&&isSub){subDrop.hidden=true;menuDrop.querySelector("[aria-expanded=true]")?.focus()}
        else if(e.key==="ArrowUp"||e.key==="ArrowDown"){
          const buttons=Array.from(container.querySelectorAll("button:enabled"));
          buttons[(buttons.indexOf(b)+(e.key==="ArrowUp"?-1:1)+buttons.length)%buttons.length]?.focus();
        }else return;
        e.preventDefault();e.stopPropagation();
      };
      b.innerHTML='<span class="m-left"><span class="m-chk"></span><span></span></span><span class="m-kbd"></span>';
      b.firstElementChild.firstElementChild.textContent=it.checked?"✓":"";
      b.firstElementChild.lastElementChild.textContent=it.label;
      b.lastElementChild.textContent=it.children?"▸":(it.kbd||"");
      if(!isSub){
        b.onmouseenter=e=>{
          // 触摸设备会在 click 之前合成 mouseenter。若此时新菜单盖住落点，原来的单击会穿透执行子项。
          if(e&&(e.sourceCapabilities?.firesTouchEvents||matchMedia("(hover: none)").matches))return;
          for(const sib of container.querySelectorAll("[aria-expanded=true]"))sib.setAttribute("aria-expanded","false");
          if(it.children&&!it.disabled){
            b.setAttribute("aria-expanded","true");
            renderMenuItems(subDrop,it.children,true);
            if(innerWidth<=900){
              const back=document.createElement("button");
              back.type="button";back.className="ps-menu-item ps-sub-back";back.textContent="‹  "+it.label;
              back.onclick=()=>{subDrop.hidden=true;b.setAttribute("aria-expanded","false");b.focus({preventScroll:true})};
              subDrop.prepend(back);
            }
            subDrop.scrollTop=0;subDrop.hidden=false;
            const br=b.getBoundingClientRect(),sw=subDrop.offsetWidth||200,sh=subDrop.offsetHeight||160;
            subDrop.style.left=clamp(br.right+2+sw>innerWidth?br.left-sw-2:br.right+2,6,Math.max(6,innerWidth-sw-6))+"px";
            subDrop.style.top=clamp(br.top+sh>innerHeight?innerHeight-sh-6:br.top,6,Math.max(6,innerHeight-sh-6))+"px";
          }else subDrop.hidden=true;
        };
      }
      b.onclick=()=>{
        if(it.disabled)return;
        if(it.children){b.onmouseenter?.();return}
        closeMenus();it.run();
      };
      container.append(b);
    }
  }
  function openTopMenu(key,btn){
    openMenuKey=key;subDrop.hidden=true;
    menuDrop.dataset.activeMenu=key;
    $("ps-mode-btn").setAttribute("aria-expanded",String(key==="mode"));
    if(key==="mode")setMobileMenu(false);
    for(const b of menubarEl.querySelectorAll("button[data-menu]"))b.classList.toggle("is-open",b.dataset.menu===key);
    renderMenuItems(menuDrop,getMenuSpec(key),false);
    menuDrop.hidden=false;
    const r=btn.getBoundingClientRect(),mw=menuDrop.offsetWidth||214;
    menuDrop.style.left=clamp(r.left+mw>innerWidth?innerWidth-mw-6:r.left,6,Math.max(6,innerWidth-mw-6))+"px";
    const top=menubarEl.contains(btn)&&(menubarEl.classList.contains("is-mobile-menu-open")||innerWidth<=900)?menubarEl.getBoundingClientRect().bottom:r.bottom;
    menuDrop.style.top=Math.round(top+2)+"px";
    menuDrop.style.maxHeight=Math.max(80,innerHeight-top-9)+"px";
  }
  function toggleImmersive(){
    const on=app.classList.toggle("is-immersive");
    requestAnimationFrame(()=>{drawRulers();syncScrollbars();updateSelFloat()});
  }
  async function toggleFullscreen(){
    try{
      if(document.fullscreenElement){await document.exitFullscreen()}
      else if(document.documentElement.requestFullscreen){
        await document.documentElement.requestFullscreen();
        // 仅在用户主动进入网页全屏时申请编辑快捷键。Esc 和系统切换键始终交给浏览器。
        if(!navigator.keyboard?.lock)toast("当前浏览器无法接管快捷键，按 F2 自由变换");
        else if(document.fullscreenElement){
          try{
            await navigator.keyboard.lock(["KeyT","KeyJ","KeyN","KeyO","KeyR","KeyW","KeyU","KeyI","KeyD","KeyL","KeyM","KeyB","KeyC","KeyK","F5"]);
            if(!document.fullscreenElement)navigator.keyboard.unlock();
          }catch{toast("浏览器未授权全屏快捷键，按 F2 自由变换")}
        }
      }
      else{toast("当前浏览器不支持网页全屏，请按 F11")}
    }catch{toast("浏览器阻止了全屏请求，请再点一次或按 F11")}
  }
  function syncFullscreenButton(){
    const on=!!document.fullscreenElement,btn=$("ps-immerse-btn");
    if(!on)navigator.keyboard?.unlock?.();
    if(btn){
      btn.classList.toggle("is-on",on);
      btn.setAttribute("aria-pressed",String(on));
      btn.title=on?"退出全屏 (Esc)":"全屏 (F11)";
      btn.setAttribute("aria-label",on?"退出全屏":"切换全屏");
    }
    requestAnimationFrame(()=>{drawRulers();syncScrollbars();updateSelFloat()});
  }
  document.addEventListener("fullscreenchange",syncFullscreenButton);
  if(menubarEl){
    $("ps-immerse-btn").onclick=toggleFullscreen;
    $("ps-theme-btn").onclick=()=>{
      applyPsTheme(psTheme==="dark"?"light":"dark",true);
      prefs.uiScheme=psTheme;savePrefs();
      if(prefDlg?.open){syncPrefsUI();}
      toast(psTheme==="dark"?"已切换到深色专业界面":"已切换到浅色界面");
    };
    menubarEl.addEventListener("click",e=>{
      const b=e.target.closest("button[data-menu]");if(!b)return;
      if(openMenuKey===b.dataset.menu)closeMenus();else openTopMenu(b.dataset.menu,b);
    });
    menubarEl.addEventListener("pointerover",e=>{
      if(!openMenuKey||e.pointerType==="touch")return;
      const b=e.target.closest("button[data-menu]");
      if(b&&b.dataset.menu!==openMenuKey)openTopMenu(b.dataset.menu,b);
    });
    document.addEventListener("pointerdown",e=>{
      if(openMenuKey&&!menubarEl.contains(e.target)&&!menuDrop.contains(e.target)&&!subDrop.contains(e.target)&&!e.target.closest("#ps-draw-bar [data-paint=adjust]"))closeMenus();
    },true);
  }

  function serializeProject(source={W,H,layers},encode=c=>c.toDataURL("image/png")){
    const {W,H,layers}=source;
    const smartSourceMap=new Map();
    for(const l of layers){
      if(l.smart?.source&&!smartSourceMap.has(l.smart.sourceId)){
        const c=l.smart.source;
        smartSourceMap.set(l.smart.sourceId,{id:l.smart.sourceId,version:l.smart.version||1,width:c.width,height:c.height,data:encode(c)});
      }
    }
    const entries=layers.map(l=>{
      const r=layerPixels.freeze(l)||l.region,b=l.backing;
      return {...extraState(l),id:l.id,folded:l.folded,folderId:l.folderId,
        backing:b?{x:b.x,y:b.y,canvas:encode(b.canvas),mask:b.mask?encode(b.mask):null}:null,
        name:l.name,isFolder:l.isFolder,visible:l.visible,opacity:l.opacity,blend:l.blend,
        fx:l.fx,textData:l.textData,textPreviewRaster:l.textPreviewRaster,
        ...(r?{pixelRect:{x:r.x,y:r.y}}:{}),
        data:l.isFolder?"":encode(r?.canvas||l.canvas,!!r),mask:l.mask?encode(l.mask):""};
    });
    return {format:"pugua-ps-project",version:entries.some(l=>l.pixelRect)?3:2,W,H,smartSources:[...smartSourceMap.values()],layers:entries};
  }
  // IndexedDB accepts binary PNGs. Avoid blocking the editor with synchronous
  // base64 conversions. Reuse an encoded patch when only its position changes.
  const patchPNGs=new WeakMap();
  async function serializeLocal(source,frozen=false){
    if(!layerPixels.worthwhile(source.W,source.H,source.layers.length))return serializeProject(source);
    const work=[];
    const project=structuredClone(serializeProject(source,(c,immutable)=>{
      const slot=work.length;
      work.push({c:immutable||frozen?c:cloneCanvas(c),immutable});
      return {slot};
    }));
    const encode=async owner=>{
      if(!owner)return;
      for(const key of ["data","canvas","mask"]){
        if(owner[key]?.slot==null)continue;
        const w=work[owner[key].slot];
        let job=w.immutable&&patchPNGs.get(w.c);
        if(!job){
          job=new Promise((resolve,reject)=>w.c.toBlob(b=>b?resolve(b):reject(new Error("PNG 编码失败")),"image/png"));
          if(w.immutable){
            patchPNGs.set(w.c,job);
            job.catch(()=>patchPNGs.delete(w.c));
          }
        }
        owner[key]=await job;
        w.c=null;
      }
    };
    for(const s of project.smartSources)await encode(s);
    for(const l of project.layers){await encode(l);await encode(l.backing)}
    return project;
  }
  /* ---------- 自动保存与崩溃恢复（IndexedDB） ---------- */
  const AUTOSAVE_DB="pugua-ps-autosave-v1",AUTOSAVE_DIRTY_KEY="pugua.ps.autosave.dirty",AUTOSAVE_ENABLED_KEY="pugua.ps.autosave.enabled";
  let autosaveTimer=0,autosaveBusy=false,lastAutosaveAt=0,autoSaveEnabled=true;
  try{autoSaveEnabled=localStorage.getItem(AUTOSAVE_ENABLED_KEY)!=="0"}catch{}
  async function setAutoSaveEnabled(on){
    autoSaveEnabled=!!on;
    try{localStorage.setItem(AUTOSAVE_ENABLED_KEY,autoSaveEnabled?"1":"0")}catch{}
    if(!autoSaveEnabled){
      clearTimeout(autosaveTimer);autosaveTimer=0;
      try{localStorage.setItem(AUTOSAVE_DIRTY_KEY,"0")}catch{}
      try{await autosaveStore("readwrite",st=>st.delete("latest"))}catch{}
      toast("已关闭自动保存，不再写入恢复快照");
    }else{
      toast("已开启自动保存");
      if(docs.length&&dirty)scheduleAutosave(1200);
    }
  }
  function autosaveDB(){
    return new Promise((res,rej)=>{
      if(!window.indexedDB){rej(new Error("no indexedDB"));return}
      const r=indexedDB.open(AUTOSAVE_DB,1);
      r.onupgradeneeded=()=>{const db=r.result;if(!db.objectStoreNames.contains("kv"))db.createObjectStore("kv")};
      r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error||new Error("idb"));
    });
  }
  async function autosaveStore(mode,fn){
    const db=await autosaveDB();
    return await new Promise((res,rej)=>{
      const tx=db.transaction("kv",mode),st=tx.objectStore("kv"),req=fn(st);
      tx.oncomplete=()=>{db.close();res(req?.result)};tx.onerror=()=>{db.close();rej(tx.error)};tx.onabort=()=>{db.close();rej(tx.error)};
    });
  }
  async function autosaveNow(id=activeDocId){
    if(!autoSaveEnabled||!docs.length)return;
    if(autosaveBusy){if(id===activeDocId)scheduleAutosave(1000);return}
    const source=id===activeDocId?{W,H,layers,docName}:docs.find(d=>d.id===id);
    if(!source)return;
    autosaveBusy=true;
    try{
      const name=source.docName,proj=await serializeLocal(source);
      if(!autoSaveEnabled||!docs.some(d=>d.id===id))return;
      await autosaveStore("readwrite",st=>st.put({proj,docName:name,savedAt:Date.now()}, "latest"));
      lastAutosaveAt=Date.now();
      try{localStorage.setItem(AUTOSAVE_DIRTY_KEY,"1")}catch{}
    }catch(err){/* 存储空间不足时静默跳过，不打断编辑 */}
    finally{autosaveBusy=false}
  }
  function scheduleAutosave(delay=2800){
    if(!autoSaveEnabled||!docs.length)return;
    const owner=activeDocId;clearTimeout(autosaveTimer);autosaveTimer=setTimeout(()=>autosaveNow(owner),delay);
  }
  async function checkAutosaveRecovery(){
    if(!autoSaveEnabled)return;
    let dirtyFlag=null;try{dirtyFlag=localStorage.getItem(AUTOSAVE_DIRTY_KEY)}catch{}
    if(dirtyFlag!=="1"||docs.length)return;
    let rec=null;try{rec=await autosaveStore("readonly",st=>st.get("latest"))}catch{}
    if(!rec?.proj||Date.now()-(rec.savedAt||0)>7*86400e3){try{localStorage.setItem(AUTOSAVE_DIRTY_KEY,"0")}catch{};return}
    const dlg=document.createElement("dialog");dlg.className="ps-dialog";dlg.id="ps-recover-dialog";
    const when=new Date(rec.savedAt).toLocaleString();
    dlg.innerHTML='<div class="ps-dialog-head"><h3>发现未正常关闭的自动保存</h3></div><div class="ps-dialog-body"><p style="margin:0;font-size:12px;line-height:1.6">上次自动保存：'+when+'<br>文档：'+(rec.docName||"未命名")+' · '+(rec.proj.W||"?")+'×'+(rec.proj.H||"?")+'</p><small style="color:var(--muted)">意外关闭或崩溃后会自动留下最近的工程快照。</small></div><div class="ps-dialog-foot"><button type="button" class="ps-btn" data-rec="discard">丢弃</button><span style="flex:1"></span><button type="button" class="ps-btn primary" data-rec="restore">恢复自动保存</button></div>';
    document.body.append(dlg);
    dlg.addEventListener("click",async e=>{
      const b=e.target.closest("[data-rec]");if(!b)return;const act=b.dataset.rec;dlg.close();dlg.remove();
      if(act==="restore"){
        try{await loadProjectObject(rec.proj,(rec.docName||"未命名").replace(/\.[^.]*$/,"")+"（已恢复）");try{localStorage.setItem(AUTOSAVE_DIRTY_KEY,"0")}catch{};toast("已恢复自动保存的工程")}
        catch(err){toast("恢复失败："+err.message)}
      }else{try{localStorage.setItem(AUTOSAVE_DIRTY_KEY,"0");await autosaveStore("readwrite",st=>st.delete("latest"))}catch{};toast("已丢弃自动保存")}
    });
    dlg.showModal();
  }
  setInterval(()=>{if(autoSaveEnabled&&docs.length&&dirty&&Date.now()-lastAutosaveAt>18000)autosaveNow()},18000);
  window.addEventListener("pagehide",()=>{
    const owner=dirty?activeDocId:docs.findLast(d=>d.id!==activeDocId&&d.dirty)?.id;
    if(owner)autosaveNow(owner);
    else try{localStorage.setItem(AUTOSAVE_DIRTY_KEY,"0")}catch{}
  });
  setTimeout(()=>checkAutosaveRecovery(),1200);
  /* ---------- 命令搜索（Ctrl+Alt+P） ---------- */
  let cmdDlg=null,cmdItems=[],cmdSel=0;
  function collectCommands(){
    const out=[];const menukey=["file","edit","image","layer","type","select","filter","view","window","help"];
    const walk=(items,path)=>{for(const it of items){if(!it||it==="---")continue;const full=[...path,it.label].filter(Boolean).join(" › ");if(it.children)walk(it.children,[...path,it.label]);else if(!it.disabled&&typeof it.run==="function")out.push({label:it.label,path:full,kbd:it.kbd||"",run:it.run})}};
    for(const k of menukey){try{walk(getMenuSpec(k),[])}catch{}}
    for(const b of document.querySelectorAll("#ps-tools [data-tool],#ps-tools [data-subtool]")){
      const label=(b.getAttribute("title")||b.textContent||"").trim();if(!label)continue;
      if(!out.some(c=>c.label===label))out.push({label,path:"工具",kbd:"",run:()=>b.click()});
    }
    return out;
  }
  function openCommandPalette(){
    if(!cmdDlg){
      cmdDlg=document.createElement("dialog");cmdDlg.className="ps-dialog";cmdDlg.id="ps-cmd-dialog";
      cmdDlg.innerHTML='<div class="ps-dialog-head"><h3>命令搜索</h3><button type="button" data-cmd-close title="关闭">×</button></div><div class="ps-dialog-body" style="padding-top:8px"><input type="search" id="ps-cmd-input" placeholder="输入命令、工具或滤镜名称，例如：高斯模糊 / 直排 / 导出 PSD" autocomplete="off" spellcheck="false" style="width:100%;box-sizing:border-box;padding:8px 10px;border:1px solid var(--line,#3a4050);border-radius:6px;background:var(--input,#171a21);color:inherit;font-size:13px"><div id="ps-cmd-list" class="ps-cmd-list" role="listbox"></div><small style="color:var(--muted);font-size:11px">↑↓ 选择 · Enter 执行 · Esc 关闭。命令搜索不占用 Ctrl+F（上次滤镜）。</small></div>';
      document.body.append(cmdDlg);
      const inp=cmdDlg.querySelector("#ps-cmd-input");
      inp.addEventListener("input",()=>{cmdSel=0;renderCommandList(inp.value)});
      inp.addEventListener("keydown",e=>{
        if(e.key==="ArrowDown"){e.preventDefault();cmdSel=Math.min(cmdItems.length-1,cmdSel+1);renderCommandList(inp.value,true)}
        else if(e.key==="ArrowUp"){e.preventDefault();cmdSel=Math.max(0,cmdSel-1);renderCommandList(inp.value,true)}
        else if(e.key==="Enter"){e.preventDefault();const it=cmdItems[cmdSel];if(it){cmdDlg.close();setTimeout(()=>it.run(),20)}}
        else if(e.key==="Escape"){e.preventDefault();cmdDlg.close()}
      });
      cmdDlg.addEventListener("click",e=>{
        if(e.target.closest("[data-cmd-close]")){cmdDlg.close();return}
        const row=e.target.closest("[data-cmd-idx]");if(row){cmdDlg.close();setTimeout(()=>cmdItems[Number(row.dataset.cmdIdx)]?.run(),20)}
      });
      cmdDlg.addEventListener("close",()=>{try{inp.value=""}catch{}});
    }
    const all=collectCommands();cmdDlg._all=all;cmdSel=0;
    const inp=cmdDlg.querySelector("#ps-cmd-input");inp.value="";
    cmdDlg.showModal();setTimeout(()=>inp.focus(),30);
    renderCommandList("");
  }
  function renderCommandList(q,keepScroll){
    if(!cmdDlg)return;const list=cmdDlg.querySelector("#ps-cmd-list");if(!list)return;
    const raw=String(q||"").trim().toLowerCase().split(/s+/).filter(Boolean);
    cmdItems=(cmdDlg._all||[]).filter(c=>{const hay=(c.label+" "+c.path+" "+c.kbd).toLowerCase();return raw.every(t=>hay.includes(t))}).slice(0,80);
    if(cmdSel>=cmdItems.length)cmdSel=Math.max(0,cmdItems.length-1);
    list.innerHTML=cmdItems.length?cmdItems.map((c,i)=>'<button type="button" role="option" data-cmd-idx="'+i+'" class="ps-cmd-row'+(i===cmdSel?' is-sel':'')+'"><span>'+c.label.replace(/&/g,"&amp;").replace(/</g,"&lt;")+'</span><small>'+c.path.replace(/&/g,"&amp;").replace(/</g,"&lt;")+(c.kbd?' · '+c.kbd:'')+'</small></button>').join(""):'<div class="ps-cmd-empty">没有匹配的命令</div>';
    const sel=list.querySelector(".ps-cmd-row.is-sel");if(sel)sel.scrollIntoView({block:"nearest"});
  }
  /* ---------- 导出前兼容性预检 ---------- */
  function collectPreflight(fmt){
    const issues=[];const pix=layers.filter(l=>!l.isFolder&&!l.adjustment);
    if(!pix.length)issues.push({level:"error",text:"没有可导出的像素图层"});
    if(W*H>16000000)issues.push({level:"warn",text:"画布像素超过 1600 万，导出与浏览器渲染可能较慢或内存不足"});
    const glass=layers.filter(l=>l?.fx?.backdropBlur?.on&&!l.isFolder);
    if(glass.length){
      if(fmt==="psd")issues.push({level:"warn",text:"检测到 "+glass.length+" 个背景模糊（毛玻璃）图层：导出 PSD 前会自动转为普通样式（底图 + 矩形 + 剪贴的高斯模糊副本），与手动点「转为普通样式」结果相同"});
      else issues.push({level:"info",text:"背景模糊效果已实时渲染并会烘焙进导出图像"});
    }
    const miss=missingFontsInDoc?missingFontsInDoc():[];
    if(miss.length)issues.push({level:"warn",text:"文档有缺少字体的文字图层："+miss.join("、")+"；文字将按替代字体或原 PSD 像素导出"});
    if(fmt==="psd"){
      const smart=layers.filter(l=>l.smart).length;
      if(smart)issues.push({level:"info",text:smart+" 个智能对象的当前画面会以像素写入 PSD（PSD 内不保留可编辑智能对象与智能滤镜）"});
      const tx=layers.filter(l=>l.textData).length;
      if(tx)issues.push({level:"info",text:tx+" 个文字图层在 PSD 中以像素外观保存，不保留文字可编辑性"});
      if(layers.some(l=>l.adjustment))issues.push({level:"info",text:"调整图层会按当前合成结果影响像素，PSD 中不单独保留调整参数"});
    }
    if(fmt==="image/jpeg")issues.push({level:"info",text:"JPEG 不支持透明，透明区域会填充为白色"});
    if(!issues.length)issues.push({level:"ok",text:"未发现兼容性问题"});
    return issues;
  }
  let preflightDlg=null,preflightNext=null;
  /* ---------- 毛玻璃预设首次提示 ---------- */
  let glassHintDlg=null,glassHintNext=null;
  const GLASS_HINT_KEY="ps-glass-hint-off";
  function glassHintOff(){try{return localStorage.getItem(GLASS_HINT_KEY)==="1"}catch{return false}}
  function showGlassHint(next){
    if(!glassHintDlg){
      glassHintDlg=document.createElement("dialog");glassHintDlg.className="ps-dialog";glassHintDlg.id="ps-glass-hint-dialog";
      glassHintDlg.innerHTML='<div class="ps-dialog-head"><h3>毛玻璃预设说明</h3><button type="button" data-gh-cancel title="关闭">×</button></div>'+
        '<div class="ps-dialog-body"><div class="ps-glass-hint">'+
        '<p>预设只是实时效果：毛玻璃预设（仅模糊、轻磨砂、毛玻璃白等）是在形状上启用实时背景模糊并设置不同的模糊半径与染色，不改变图层结构；移动形状时模糊区域会自动跟随。</p>'+
        '<p>「转为普通样式」不是另一个预设，而是把当前预设的效果固化成 Photoshop 式的普通图层结构：最底下是底图，上面是矩形，最上面是剪贴的高斯模糊副本。转换后外观与当前预设一致，但不再实时跟随下方内容，可以像普通图层一样移动和导出。</p>'+
        '<p>导出或存储为 PSD 时必须使用这种普通样式，所以会自动转换；平时也可以随时手动点「转为普通样式」，或点「关闭」取消背景模糊。大画布上实时模糊可能较慢，调好后可以转为普通样式或点「关闭」取消。</p>'+
        '<label><input type="checkbox" id="ps-glass-hint-off"> 不再提示</label>'+
        '</div></div>'+
        '<div class="ps-dialog-foot"><button type="button" class="ps-btn" data-gh-cancel>取消</button><span style="flex:1"></span><button type="button" class="ps-btn primary" data-gh-ok>了解并应用</button></div>';
      document.body.append(glassHintDlg);
      glassHintDlg.addEventListener("click",e=>{
        if(e.target.closest("[data-gh-cancel]")){glassHintDlg.close();glassHintNext=null}
        else if(e.target.closest("[data-gh-ok]")){const fn=glassHintNext;glassHintDlg.close();glassHintNext=null;if(fn)setTimeout(fn,20)}
      });
      glassHintDlg.addEventListener("change",e=>{
        if(e.target.id!=="ps-glass-hint-off")return;
        try{if(e.target.checked)localStorage.setItem(GLASS_HINT_KEY,"1");else localStorage.removeItem(GLASS_HINT_KEY)}catch{}
      });
    }
    const off=glassHintDlg.querySelector("#ps-glass-hint-off");if(off)off.checked=glassHintOff();
    glassHintNext=next;glassHintDlg.showModal();
  }
  /* ---------- 不支持原生高斯滤镜（如 iOS Safari）时的一次性提示 ---------- */
  let blurFallbackDlg=null,blurFallbackNext=null,blurFallbackShown=false;
  const BLUR_FALLBACK_KEY="ps-blur-fallback-notice-off";
  function blurFallbackNoticeOff(){try{return localStorage.getItem(BLUR_FALLBACK_KEY)==="1"}catch{return false}}
  function needBlurFallbackNotice(){return !supportsCanvasFilter()&&!blurFallbackShown&&!blurFallbackNoticeOff()}
  function showBlurFallbackNotice(next){
    blurFallbackShown=true;
    if(!blurFallbackDlg){
      blurFallbackDlg=document.createElement("dialog");blurFallbackDlg.className="ps-dialog";blurFallbackDlg.id="ps-blur-fallback-dialog";
      blurFallbackDlg.innerHTML='<div class="ps-dialog-head"><h3>高斯模糊兼容提示</h3><button type="button" data-bf-cancel title="关闭">×</button></div>'+
        '<div class="ps-dialog-body"><div class="ps-glass-hint">'+
        '<p>当前浏览器不支持 Canvas 原生高斯滤镜（常见于 iOS Safari），网页已自动改用近似的降采样模糊。效果接近高斯模糊，但边缘细节和速度可能与桌面版略有差异。</p>'+
        '<p>生成后仍可像普通图层一样移动、调整或撤销；需要与 Photoshop 完全一致时，建议导出后在桌面版 PS 中处理。</p>'+
        '<label><input type="checkbox" id="ps-blur-fallback-off"> 不再提示</label>'+
        '</div></div>'+
        '<div class="ps-dialog-foot"><span style="flex:1"></span><button type="button" class="ps-btn primary" data-bf-ok>知道了，继续</button></div>';
      document.body.append(blurFallbackDlg);
      const finish=run=>{const fn=blurFallbackNext;blurFallbackDlg.close();blurFallbackNext=null;if(run&&fn)setTimeout(fn,20)};
      blurFallbackDlg.addEventListener("click",e=>{
        if(e.target.closest("[data-bf-cancel]"))finish(false);
        else if(e.target.closest("[data-bf-ok]"))finish(true);
      });
      blurFallbackDlg.addEventListener("cancel",e=>{e.preventDefault();finish(false)});
      blurFallbackDlg.addEventListener("change",e=>{
        if(e.target.id!=="ps-blur-fallback-off")return;
        try{if(e.target.checked)localStorage.setItem(BLUR_FALLBACK_KEY,"1");else localStorage.removeItem(BLUR_FALLBACK_KEY)}catch{}
      });
    }
    const off=blurFallbackDlg.querySelector("#ps-blur-fallback-off");if(off)off.checked=blurFallbackNoticeOff();
    blurFallbackNext=next;if(blurFallbackDlg.open)blurFallbackDlg.close();blurFallbackDlg.showModal();
  }
  function showPreflight(fmt,next){
    const issues=collectPreflight(fmt);const blocking=issues.some(x=>x.level==="error");
    if(!preflightDlg){
      preflightDlg=document.createElement("dialog");preflightDlg.className="ps-dialog";preflightDlg.id="ps-preflight-dialog";
      document.body.append(preflightDlg);
      preflightDlg.addEventListener("click",e=>{
        if(e.target.closest("[data-pf-close]")){preflightDlg.close();preflightNext=null}
        else if(e.target.closest("[data-pf-go]")){const fn=preflightNext;preflightDlg.close();preflightNext=null;if(fn)setTimeout(fn,20)}
      });
    }
    preflightNext=next;
    const icon={error:"✕",warn:"!",info:"i",ok:"✓"};
    preflightDlg.innerHTML='<div class="ps-dialog-head"><h3>导出前兼容性预检</h3><button type="button" data-pf-close title="关闭">×</button></div><div class="ps-dialog-body"><div class="ps-preflight-list">'+issues.map(x=>'<div class="ps-pf-row is-'+x.level+'"><b>'+icon[x.level]+'</b><span>'+x.text.replace(/</g,"&lt;")+'</span></div>').join("")+'</div></div><div class="ps-dialog-foot"><button type="button" class="ps-btn" data-pf-close>返回修改</button><span style="flex:1"></span><button type="button" class="ps-btn primary" data-pf-go'+(blocking?' disabled':'')+'>'+(blocking?'无法继续':'继续导出')+'</button></div>';
    preflightDlg.showModal();
  }
  async function savePSD(askName,copy){
    if(!docs.length){toast("请先新建或打开文档");return}
    commitTransform();commitTextEdit();render();
    let base=String(docName||"未命名").replace(/\.(psd|psb)$/i,"");
    const curDoc=docs.find(d=>d.id===activeDocId);
    // 直接覆盖原 PSD：通过文件选择器打开且保留文件句柄时，「存储 / Ctrl+S」写回原文件（与 Photoshop 一致）；
    // 「存储为」「存储副本」始终另存/下载，不覆盖原文件。
    if(!askName&&!copy&&curDoc?.fileHandle){
      try{
        const fh=curDoc.fileHandle,initial=history[histIdx];
        const changed=()=>activeDocId!==curDoc.id||curDoc.fileHandle!==fh||history[histIdx]!==initial;
        const cancel=()=>toast("文档已切换或更改，已取消写回原文件。");
        // 先处理写入权限（必须在用户点击/按键的激活期内），再生成 PSD，避免大文件导出后激活过期
        const p=fh.queryPermission?await fh.queryPermission({mode:"readwrite"}):"prompt";
        if(changed())return cancel();
        if(p!=="granted"){
          const req=fh.requestPermission?await fh.requestPermission({mode:"readwrite"}):"granted";
          if(req!=="granted"){toast("无原 PSD 写入权限，请用「存储为」");return}
        }
        if(changed())return cancel();
        const blob=exportPSD({name:base,trackName:false,silent:true,download:false});
        if(!blob)return;
        const savedFrame=history[histIdx],source=captureRecentSnapshot(),name=fh.name||docName;
        const writable=await fh.createWritable();
        try{await writable.write(blob);await writable.close()}
        catch(err){try{await writable.abort()}catch{}throw err}
        // 写入期间可切换标签或继续编辑，只清除实际写入版本的未保存标记。
        const active=activeDocId===curDoc.id;
        if((active?history[histIdx]:curDoc.history[curDoc.histIdx])===savedFrame){
          curDoc.dirty=false;curDoc.docName=name;
          if(active){dirty=false;docName=name}
        }
        renderDocTabs();toast(`已保存到原 PSD：${name}`);saveRecentSnapshot(name,source);
        return;
      }catch(err){
        console.error(err);
        toast("写回原 PSD 失败："+(err?.message||err));
        return;
      }
    }
    if(askName||!/\.psd$/i.test(String(docName||""))){
      const v=prompt(copy?"存储副本文件名（.psd）":"存储为 PSD 文件名（.psd）",base+".psd");
      if(v===null)return;
      if(!v.trim()){toast("文件名不能为空");return}
      base=v.trim().replace(/\.(psd|psb)$/i,"");
    }
    try{
      const blob=exportPSD({name:base,trackName:!copy,silent:true});
      if(blob){
        if(!askName&&!copy&&curDoc&&!curDoc.fileHandle&&/\.psd$/i.test(String(docName||""))){
          toast(`已下载 ${base}.psd`);
        }else{
          toast(copy?`已存储副本：${base}.psd`:`已存储分层 PSD：${base}.psd`);
        }
        saveRecentSnapshot(base+".psd");
      }
    }catch(err){
      console.error(err);
      toast("PSD 导出失败："+(err?.message||err));
    }
  }
  async function openFileDialog(){
    if(typeof window.showOpenFilePicker==="function"){
      try{
        const handles=await window.showOpenFilePicker({multiple:false});
        const handle=handles&&handles[0];
        if(!handle)return;
        const file=await handle.getFile();
        loadImageFile(file,true,handle);
        return;
      }catch(err){
        if(err&&err.name==="AbortError")return;
        console.warn("showOpenFilePicker 不可用",err);
      }
    }
    $("ps-file-open").click();
  }
  $("ps-export-btn").onclick=()=>{commitTransform();commitTextEdit();expDlg.showModal()};
  $("ps-export-fmt").onchange=e=>{$("ps-export-qual-wrap").hidden=["image/png","project","psd"].includes(e.target.value)};
  $("ps-export-qual").oninput=e=>{$("ps-export-qual-val").textContent=e.target.value+"%"};
  $("ps-export-confirm").onclick=()=>{
    const name=($("ps-export-name").value||"pugua-ps-artwork").trim(),fmt=$("ps-export-fmt").value;
    showPreflight(fmt,()=>doExportConfirmed(name,fmt));
  };
  function doExportConfirmed(name,fmt){
    if(fmt==="psd"){
      const base=name.replace(/\.psd$/i,"")||"pugua-ps-artwork";
      try{
        const blob=exportPSD({name:base,trackName:false,silent:true});
        if(blob){expDlg.close();toast(`已导出分层 PSD：${base}.psd`)}
      }catch(err){
        console.error(err);
        toast("PSD 导出失败："+(err?.message||err));
      }
      return;
    }
    if(fmt==="project"){
      const proj=serializeProject();
      const blob=new Blob([JSON.stringify(proj)],{type:"application/json"}),a=document.createElement("a");
      a.href=URL.createObjectURL(blob);a.download=name+".pugua-ps.json";a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),4000);expDlg.close();toast("已导出多层工程");return;
    }
    const out=makeCanvas(W,H),o=out.getContext("2d");
    if(fmt==="image/jpeg"){o.fillStyle="#ffffff";o.fillRect(0,0,W,H)}
    o.drawImage(display,0,0);
    const q=Number($("ps-export-qual").value)/100,ext=fmt==="image/jpeg"?"jpg":fmt==="image/webp"?"webp":"png";
    out.toBlob(blob=>{const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=`${name}.${ext}`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),4000);expDlg.close();toast(`已导出 ${name}.${ext}`)},fmt,q);
  };

  // 经典 PS 图层底部栏事件
  blendSel.onchange=()=>{if(!activeLayer())return;for(const l of layers.filter(chosen))if(l.isFolder||blendSel.value!=="pass-through")l.blend=blendSel.value;changed("混合模式")};

  $("ps-layer-fx-btn").onclick=()=>openStyleDialog(activeLayer());
  $("ps-layer-mask").onclick=()=>{
    const l=activeLayer();if(!l||l.isFolder)return;
    if(!l.mask){
      l.mask=makeCanvas(W,H);l.maskCtx=l.mask.getContext("2d");
      if(selection)l.maskCtx.drawImage(maskOf(selection),0,0);else{      l.maskCtx.fillStyle="#ffffff";l.maskCtx.fillRect(0,0,W,H);}
      editingMask=true;renderLayerList();pushHistory("添加图层蒙版");toast("已添加蒙版：黑画笔擦除，白画笔恢复");
    }else{
      editingMask=!editingMask;renderLayerList();toast(editingMask?"已切到蒙版编辑":"已切回图层绘制");
    }
  };
  const ADJ_DEFS={
    levels:{name:"色阶",initial:{kind:"levels",black:0,white:255,gamma:1,low:0,high:255}},
    curves:{name:"曲线",initial:{kind:"curves",points:[[0,0],[255,255]]}},
    bright:{name:"亮度/对比度",initial:{kind:"bright",bright:0,contrast:0},fields:[["bright","亮度",-150,150,1,""],["contrast","对比度",-100,100,1,""]]},
    exposure:{name:"曝光度",initial:{kind:"exposure",exp:0,offset:0,gamma:1},fields:[["exp","曝光度",-5,5,0.05," EV"],["offset","位移",-0.5,0.5,0.01,""],["gamma","灰度系数",0.1,10,0.01,""]]},
    hsl:{name:"色相/饱和度",initial:{kind:"hsl",hue:0,sat:0,light:0},fields:[["hue","色相",-180,180,1,"°"],["sat","饱和度",-100,100,1,""],["light","明度",-100,100,1,""]]},
    colorBalance:{name:"色彩平衡",initial:{kind:"colorBalance",s0:0,s1:0,s2:0,m0:0,m1:0,m2:0,h0:0,h1:0,h2:0},fields:[
      ["s0","阴影 青↔红",-100,100,1,""],["s1","阴影 洋红↔绿",-100,100,1,""],["s2","阴影 黄↔蓝",-100,100,1,""],
      ["m0","中间调 青↔红",-100,100,1,""],["m1","中间调 洋红↔绿",-100,100,1,""],["m2","中间调 黄↔蓝",-100,100,1,""],
      ["h0","高光 青↔红",-100,100,1,""],["h1","高光 洋红↔绿",-100,100,1,""],["h2","高光 黄↔蓝",-100,100,1,""]
    ]},
    photoFilter:{name:"照片滤镜",initial:{kind:"photoFilter",color:"#ec8a00",density:35},fields:[["density","浓度",1,100,1,"%"]]},
    gradientMap:{name:"渐变映射",initial:{kind:"gradientMap",from:"#000000",to:"#ffffff"},fields:[]},
    threshold:{name:"阈值",initial:{kind:"threshold",level:128},fields:[["level","阈值色阶",1,255,1,""]]},
    posterize:{name:"海报化",initial:{kind:"posterize",levels:4},fields:[["levels","色阶数",2,64,1,""]]},
    desat:{name:"去色",initial:{kind:"desat"},fields:[]},
    invert:{name:"反相",initial:{kind:"invert"},fields:[]}
  };
  const adjName=k=>(ADJ_DEFS[k]||{name:"调整"}).name;
  function rgbToHsl(r,g,b){
    r/=255;g/=255;b/=255;
    const mx=Math.max(r,g,b),mn=Math.min(r,g,b);let h=0,s=0;const l=(mx+mn)/2;
    if(mx!==mn){const d=mx-mn;s=l>0.5?d/(2-mx-mn):d/(mx+mn);h=mx===r?((g-b)/d+(g<b?6:0)):mx===g?(b-r)/d+2:(r-g)/d+4;h/=6}
    return [h,s,l];
  }
  function hslToRgb(h,s,l){
    if(!s)return [l*255,l*255,l*255];
    const q=l<0.5?l*(1+s):l+s-l*s,p=2*l-q;
    const f=t=>{t=(t+1)%1;return t<1/6?p+(q-p)*6*t:t<1/2?q:t<2/3?p+(q-p)*(2/3-t)*6:p};
    return [f(h+1/3)*255,f(h)*255,f(h-1/3)*255];
  }
  // 调整层只处理下方已合成的 RGB，保留原始像素与透明度。
  function toneTable(a){
    const lut=new Uint8ClampedArray(256),kind=a?.kind;
    if(kind==="levels"){
      for(let n=0;n<256;n++){
        const f=clamp((n-a.black)/(a.white-a.black),0,1)**(1/a.gamma);
        lut[n]=a.low+(a.high-a.low)*f;
      }
    }else if(kind==="curves"){
      const points=a.points;
      if(!Array.isArray(points)||points.length<2||points.length>256||
        points.some((p,i)=>!Array.isArray(p)||p.length!==2||p.some(v=>!Number.isInteger(v)||v<0||v>255)||i&&points[i-1][0]>=p[0])||
        points[0][0]!==0||points.at(-1)[0]!==255)throw Error("无效曲线");
      for(let i=1;i<points.length;i++){
        const [x0,y0]=points[i-1],[x,y]=points[i];
        for(let n=x0;n<=x;n++)lut[n]=y0+(y-y0)*(n-x0)/(x-x0);
      }
    }else if(kind==="bright"){
      const b=clamp(Number(a.bright)||0,-150,150),c=clamp(Number(a.contrast)||0,-100,100)/100;
      for(let n=0;n<256;n++)lut[n]=clamp((n-128)*(1+c)+128+b,0,255);
    }else if(kind==="exposure"){
      const ex=clamp(Number(a.exp)||0,-5,5),off=clamp(Number(a.offset)||0,-0.5,0.5),gm=clamp(Number(a.gamma)||1,0.1,10),mul=2**ex;
      for(let n=0;n<256;n++)lut[n]=clamp(255*clamp((n/255)*mul+off,0,1)**(1/gm),0,255);
    }else if(kind==="threshold"){
      const t=clamp(Number(a.level)||128,1,255);
      for(let n=0;n<256;n++)lut[n]=n>=t?255:0;
    }else if(kind==="posterize"){
      const lv=clamp(Math.round(Number(a.levels)||4),2,64);
      for(let n=0;n<256;n++)lut[n]=Math.round(Math.round(n/255*(lv-1))/(lv-1)*255);
    }else if(kind==="invert"){
      for(let n=0;n<256;n++)lut[n]=255-n;
    }else if(kind==="desat"||kind==="hsl"||kind==="colorBalance"||kind==="photoFilter"||kind==="gradientMap"){
      for(let n=0;n<256;n++)lut[n]=n;
    }else throw Error("无效调整");
    return lut;
  }
  function applyTone(l,opacity,base,target=dctx){
    const dctx=target;
    const raw=l.adjustment,adj=raw.kind==="desat"?{kind:"hsl",hue:0,sat:-100,light:0}:raw;
    const image=dctx.getImageData(0,0,W,H),d=image.data;
    const masks=[l.maskCtx,base?.ctx,base?.maskCtx].filter(Boolean).map(ctx=>ctx.getImageData(0,0,W,H).data);
    const amount=opacity*(l.fx.fillOpacity??100)/100;
    if(adj.kind==="hsl"){
      const dh=clamp(Number(adj.hue)||0,-180,180)/360,sf=1+clamp(Number(adj.sat)||0,-100,100)/100,dl=clamp(Number(adj.light)||0,-100,100)/100;
      for(let i=0;i<d.length;i+=4){
        if(!d[i+3])continue;
        let k=amount;for(const mask of masks)k*=mask[i+3]/255;
        if(k<=0)continue;
        let [h,s,lg]=rgbToHsl(d[i],d[i+1],d[i+2]);
        h=(h+dh+1)%1;s=clamp(s*sf,0,1);lg=dl>=0?lg+(1-lg)*dl:lg*(1+dl);
        const [r,g,b]=hslToRgb(h,s,clamp(lg,0,1));
        d[i]+=(r-d[i])*k;d[i+1]+=(g-d[i+1])*k;d[i+2]+=(b-d[i+2])*k;
      }
      dctx.putImageData(image,0,0);return;
    }
    if(adj.kind==="colorBalance"){
      const v=k=>clamp(Number(adj[k])||0,-100,100),sh=[v("s0"),v("s1"),v("s2")],md=[v("m0"),v("m1"),v("m2")],hi=[v("h0"),v("h1"),v("h2")];
      for(let i=0;i<d.length;i+=4){
        if(!d[i+3])continue;
        let k=amount;for(const mask of masks)k*=mask[i+3]/255;
        if(k<=0)continue;
        const L=(d[i]*.299+d[i+1]*.587+d[i+2]*.114)/255,ws=(1-L)*(1-L),wh=L*L,wm=Math.max(0,1-ws-wh);
        for(let c=0;c<3;c++)d[i+c]=clamp(d[i+c]+(ws*sh[c]+wm*md[c]+wh*hi[c])*.55*k,0,255);
      }
      dctx.putImageData(image,0,0);return;
    }
    const toneRGB=(v,fb)=>{const m=/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(v||""));return m?[parseInt(m[1],16),parseInt(m[2],16),parseInt(m[3],16)]:fb};
    if(adj.kind==="photoFilter"){
      const fc=toneRGB(adj.color,[236,138,0]),dens=clamp(Number(adj.density)||0,0,100)/100*.75;
      for(let i=0;i<d.length;i+=4){
        if(!d[i+3])continue;
        let k=amount;for(const mask of masks)k*=mask[i+3]/255;
        if(k<=0)continue;
        for(let c=0;c<3;c++)d[i+c]+=(fc[c]-d[i+c])*dens*k;
      }
      dctx.putImageData(image,0,0);return;
    }
    if(adj.kind==="gradientMap"){
      const lo=toneRGB(adj.from,[0,0,0]),up=toneRGB(adj.to,[255,255,255]);
      for(let i=0;i<d.length;i+=4){
        if(!d[i+3])continue;
        let k=amount;for(const mask of masks)k*=mask[i+3]/255;
        if(k<=0)continue;
        const L=clamp((d[i]*.299+d[i+1]*.587+d[i+2]*.114)/255,0,1);
        for(let c=0;c<3;c++)d[i+c]+=(lo[c]+(up[c]-lo[c])*L-d[i+c])*k;
      }
      dctx.putImageData(image,0,0);return;
    }
    const lut=toneTable(raw);
    for(let i=0;i<d.length;i+=4){
      if(!d[i+3])continue;
      let k=amount;
      for(const mask of masks)k*=mask[i+3]/255;
      for(let j=i;j<i+3;j++)d[j]+=(lut[d[j]]-d[j])*k;
    }
    dctx.putImageData(image,0,0);
  }
  const tone=$("ps-tone"),fields=$("ps-tone-fields");
  makeDraggableDialog(tone);
  function toneDialog(kind,existing){
    commitTransform();commitTextEdit();
    if(!ADJ_DEFS[kind]){toast("暂不支持该调整类型");return}
    const def=ADJ_DEFS[kind];
    const old=layers.filter(chosen),prev=existing?.adjustment,wasMask=editingMask,oldActive=activeLayer();
    if(oldActive){old.splice(old.indexOf(oldActive),1);old.push(oldActive)}
    const name=def.name,l=existing||createLayer(name,"transparent");
    if(!existing){
      insertLayer(l);
      if(selection){l.mask=cloneCanvas(maskOf(selection));l.maskCtx=l.mask.getContext("2d")}
    }
    const initial=()=>structuredClone(def.initial);
    let a=prev?structuredClone(prev):initial();
    $("ps-tone-title").textContent=name+" · RGB";
    function preview(){l.adjustment=a;render()}
    function controls(){
      fields.replaceChildren();
      if(kind==="levels"){
        for(const [key,title,min,max,step] of [["black","输入黑场",0,254,1],["gamma","中间调",0.1,5,.01],["white","输入白场",1,255,1],["low","输出黑场",0,255,1],["high","输出白场",0,255,1]]){
          const label=document.createElement("label");
          label.innerHTML=`${title}<input id="ps-level-${key}" type="range" min="${min}" max="${max}" step="${step}"><output></output>`;
          const input=label.querySelector("input"),out=label.querySelector("output");
          input.value=a[key];out.textContent=input.value;
          input.oninput=()=>{
            if(key==="black")input.value=Math.min(+input.value,a.white-1);
            if(key==="white")input.value=Math.max(+input.value,a.black+1);
            a[key]=+input.value;out.textContent=input.value;preview();
          };
          fields.append(label);
        }
      }else if(kind==="curves"){
        const graph=makeCanvas(512,512),ctx=graph.getContext("2d"),hint=document.createElement("small");
        fields.append(graph,hint);hint.textContent="单击添加控制点，拖动调整，右键删除中间点";
        const p=a.points;
        function draw(){
          ctx.clearRect(0,0,512,512);ctx.strokeStyle="#91a8cf80";ctx.lineWidth=2;
          ctx.beginPath();
          for(let i=0;i<=512;i+=64){ctx.moveTo(i,0);ctx.lineTo(i,512);ctx.moveTo(0,i);ctx.lineTo(512,i)}
          ctx.moveTo(0,512);ctx.lineTo(512,0);ctx.stroke();
          ctx.strokeStyle=ctx.fillStyle="#347dff";ctx.lineWidth=4;ctx.beginPath();
          for(const [x,y] of p)ctx.lineTo(x*2,510-y*2);
          ctx.stroke();
          for(const [x,y] of p){ctx.beginPath();ctx.arc(x*2,510-y*2,9,0,Math.PI*2);ctx.fill()}
          preview();
        }
        let index=-1;
        const coord=e=>{const r=graph.getBoundingClientRect();return [clamp(Math.round((e.clientX-r.left)*255/r.width),0,255),clamp(255-Math.round((e.clientY-r.top)*255/r.height),0,255)]};
        graph.onpointerdown=e=>{
          const [x,y]=coord(e);index=p.findIndex(pt=>Math.abs(pt[0]-x)<=6);
          if(e.button===2){if(index>0&&index<p.length-1)p.splice(index,1);index=-1;draw();return}
          if(index<0){index=p.findIndex(pt=>pt[0]>x);p.splice(index,0,[x,y])}
          graph.setPointerCapture(e.pointerId);graph.onpointermove(e);
        };
        graph.oncontextmenu=e=>e.preventDefault();
        graph.onpointermove=e=>{
          if(index<0)return;
          const [x,y]=coord(e),u=index===0?0:index===p.length-1?255:clamp(x,p[index-1][0]+1,p[index+1][0]-1);
          p[index]=[u,y];hint.textContent="输入 "+u+"   →   输出 "+y;draw();
        };
        graph.onpointerup=graph.onpointercancel=()=>{index=-1};draw();
      }else{
        const defs=def.fields||[];
        const colorRow=(key,title)=>{
          const label=document.createElement("label");label.className="ps-tone-color-row";
          const cap=document.createElement("span");cap.textContent=title;
          const input=document.createElement("input");input.type="color";input.id="ps-adjf-"+key;input.value=a[key]||"#000000";
          const out=document.createElement("output");out.textContent=input.value;
          input.oninput=()=>{a[key]=input.value;out.textContent=input.value;preview()};
          label.append(cap,input,out);fields.append(label);
        };
        if(kind==="photoFilter")colorRow("color","滤镜颜色");
        if(kind==="gradientMap"){colorRow("from","阴影颜色");colorRow("to","高光颜色")}
        if(!defs.length&&kind!=="gradientMap"){const note=document.createElement("small");note.textContent="该调整没有可调参数，点击「确定」即可应用到下方图层。";fields.append(note)}
        for(const [key,title,min,max,step,unit] of defs){
          const label=document.createElement("label");
          label.innerHTML=`${title}<input id="ps-adjf-${key}" type="range" min="${min}" max="${max}" step="${step}"><output></output>`;
          const input=label.querySelector("input"),out=label.querySelector("output"),dec=step<1?2:0;
          input.value=a[key]??def.initial[key];out.textContent=(+input.value).toFixed(dec)+(unit||"");
          input.oninput=()=>{a[key]=+input.value;out.textContent=(+input.value).toFixed(dec)+(unit||"");preview()};
          fields.append(label);
        }
      }
      preview();
    }
    function cancel(){
      if(existing)l.adjustment=prev;else layers.splice(layers.indexOf(l),1);
      focusLayers(old);editingMask=wasMask;tone.close();render();renderLayerList();
    }
    tone.oncancel=e=>{e.preventDefault();cancel()};
    $("ps-tone-close").onclick=$("ps-tone-cancel").onclick=cancel;
    $("ps-tone-reset").onclick=()=>{a=initial();controls()};
    $("ps-tone-ok").onclick=()=>{tone.close();changed(name+"调整")};
    controls();tone.showModal();
  }
  $("ps-layer-adj-btn").onclick=e=>popup(e,[
    ["纯色填充 · 前景色",()=>{
      const l=createLayer("纯色填充",fgColor);insertLayer(l);
      if(selection){l.mask=cloneCanvas(maskOf(selection));l.maskCtx=l.mask.getContext("2d")}
      changed("纯色填充");
    }],
    ["色阶…    Ctrl+L",()=>toneDialog("levels")],["曲线…    Ctrl+M",()=>toneDialog("curves")],
    ["亮度/对比度…",()=>toneDialog("bright")],["曝光度…",()=>toneDialog("exposure")],
    ["色相/饱和度…    Ctrl+U",()=>toneDialog("hsl")],["色彩平衡…",()=>toneDialog("colorBalance")],
    ["照片滤镜…",()=>toneDialog("photoFilter")],["渐变映射…",()=>toneDialog("gradientMap")],
    ["阈值…",()=>toneDialog("threshold")],["海报化…",()=>toneDialog("posterize")],"---",
    ["去色",()=>toneDialog("desat")],["反相",()=>toneDialog("invert")]
  ]);
  $("ps-layer-folder").onclick=()=>{
    if(multi.size){groupSelected();return}
    const cur=activeLayer(),f=createLayer("组 "+(layers.filter(l=>l.isFolder).length+1),"transparent",{isFolder:true,folderId:cur?.folderId||0});
    let pos=cur?activeIdx+1:layers.length;
    while(pos<layers.length&&layers[pos].clipped&&layers[pos].folderId===f.folderId)pos++;
    layers.splice(pos,0,f);focusLayers([f]);changed("新建图层组");
  };
  $("ps-layer-add").onclick=()=>{
    const l=createLayer("图层 "+(layers.length+1),"transparent");
    insertLayer(l);changed("新建图层");
  };
  function openDuplicateDialog(){
    const l=activeLayer();if(!l){toast("请先选择图层");return}
    const dlg=$("ps-dup-dialog");
    $("ps-dup-source").textContent=l.name;
    $("ps-dup-name").value=l.name+" 副本";
    const sel=$("ps-dup-doc");sel.innerHTML="";
    for(const d of docs){
      const opt=document.createElement("option");opt.value=String(d.id);opt.textContent=d.id===activeDocId?docName:d.docName;sel.append(opt);
    }
    sel.value=String(activeDocId);
    dlg.dataset.layerId=String(l.id);
    dlg.showModal();
    const inp=$("ps-dup-name");inp.focus();inp.select();
  }
  function duplicateLayerToDoc(src,target,newName){
    // 目标标签未激活。插入点、图层编号和画布尺寸全部来自目标文档。
    const dest=target.layers,byId=new Map(dest.map(l=>[l.id,l]));
    let anchor=dest[target.activeIdx];
    for(let n=0;anchor?.folderId&&n<dest.length;n++)anchor=byId.get(anchor.folderId);
    let at=anchor?dest.indexOf(anchor)+1:dest.length;
    while(dest[at]?.clipped)at++;
    const originals=src.isFolder?layers.filter(l=>l===src||ancestorMatches(l,g=>g===src)):[src];
    let next=dest.reduce((n,l)=>Math.max(n,l.id+1),target.layerSeq||1);
    const ids=new Map(originals.map(l=>[l.id,next++]));
    const linked=new Map(),usedSources=new Set(dest.map(l=>l.smart?.sourceId));
    function copySmart(l){
      if(!l.smart?.source)return null;
      if(!linked.has(l.smart.sourceId)){
        let sourceId;do{sourceId=nextSmartId()}while(usedSources.has(sourceId));
        usedSources.add(sourceId);
        linked.set(l.smart.sourceId,{sourceId,source:cloneCanvas(l.smart.source)});
      }
      return {...smartStateMeta(l),...linked.get(l.smart.sourceId)};
    }
    function fit(canvas,x,y){
      const out=makeCanvas(target.W,target.H);
      if(canvas)out.getContext("2d").drawImage(canvas,x,y);
      return out;
    }
    const copies=originals.map(l=>{
      const {src:image,ms,b}=snapshot(l),x=b?.x||0,y=b?.y||0;
      const canvas=fit(image,x,y),mask=ms?fit(ms,x,y):null;
      const overflow=!l.isFolder&&image&&(x<0||y<0||x+image.width>target.W||y+image.height>target.H);
      const backing=overflow?{x,y,canvas:cloneCanvas(image),mask:cloneCanvas(ms)}:null;
      return {...l,id:ids.get(l.id),name:l===src?newName:l.name,folderId:ids.get(l.folderId)||0,
        clipped:l!==src&&!!l.clipped,_glassBlurOf:ids.get(l._glassBlurOf)||null,
        canvas,ctx:canvas.getContext("2d"),mask,maskCtx:mask?.getContext("2d"),backing,_thumbCache:null,
        fx:cloneFX(l.fx),textData:l.textData?cloneTextData(l.textData):null,shapeData:cloneShapeData(l.shapeData),
        adjustment:l.adjustment?JSON.parse(JSON.stringify(l.adjustment)):null,smart:copySmart(l),
        _solidBox:l._solidBox?{...l._solidBox}:null,background:false,...(l.background?{lockPos:false,alphaLock:false}:{})};
    });
    // 先完成整个组再一次性插入。组头在成员上方，组内的剪贴链保持原顺序。
    dest.splice(at,0,...copies);
    const copy=copies[originals.indexOf(src)];
    target.activeIdx=dest.indexOf(copy);target.layerSeq=next;target.dirty=true;
    target.multi=new Set();target.editingMask=false;target.selFloatBuf=null;
    // 不调用只针对当前标签的 pushHistory。未修改的目标图层复用上一个历史快照。
    const prev=target.history?.[target.histIdx];
    if(prev){
      const shared=new Map(prev.layers.map(l=>[l.id,l]));
      const states=dest.map(l=>{
        if(shared.has(l.id)&&prev.floating?.layerId!==l.id)return shared.get(l.id);
        return {id:l.id,name:l.name,visible:l.visible,opacity:l.opacity,blend:l.blend,...extraState(l),
          solid:!!l._solid,solidBox:l._solidBox?{...l._solidBox}:null,shapeClipped:!!l._shapeClipped,
          fx:cloneFX(l.fx),isFolder:l.isFolder,folded:l.folded,folderId:l.folderId,
          textData:l.textData?cloneTextData(l.textData):null,...historySource(l),canvas:l.isFolder||l.adjustment?null:layerPixels.read(l)?.canvas||cloneCanvas(l.canvas),
          mask:cloneCanvas(l.mask),backing:l.backing?{...l.backing,canvas:cloneCanvas(l.backing.canvas),mask:cloneCanvas(l.backing.mask)}:null};
      });
      target.history=target.history.slice(0,target.histIdx+1);
      target.history.push({...prev,label:"复制图层",dirty:true,activeIdx:target.activeIdx,multi:[],editingMask:false,
        floating:null,selMask:cloneCanvas(target.selection?.mask),layers:states,smartSources:collectSmartSources(dest,prev)});
      if(target.history.length>MAX_HIST)target.history.shift();
      target.histIdx=target.history.length-1;
    }
    return copy;
  }
  $("ps-dup-confirm").onclick=()=>{
    const dlg=$("ps-dup-dialog"),src=layers.find(l=>l.id===Number(dlg.dataset.layerId))||activeLayer();
    if(!src){dlg.close();return}
    const name=($("ps-dup-name").value||"").trim()||src.name+" 副本";
    const targetId=Number($("ps-dup-doc").value)||activeDocId;
    dlg.close();
    if(targetId===activeDocId){
      const hadSmart=layers.some(l=>chosen(l)&&l.smart);
      copyLayers({name});
      changed("复制图层");
      if(hadSmart)toast("已创建独立像素副本；按住 Alt 拖动智能对象可创建链接副本");
    }else{
      const target=docs.find(d=>d.id===targetId);if(!target)return;
      duplicateLayerToDoc(src,target,name);
      renderDocTabs();toast("已复制图层");
    }
  };
  $("ps-dup-name").addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();$("ps-dup-confirm").click()}});
  $("ps-layer-dup").onclick=openDuplicateDialog;
  $("ps-layer-merge").onclick=()=>{
    const active=activeLayer();if(!active)return;
    if(isClipBase(active)){mergeClippingMask(active);return}
    const picked=multi.size?layers.filter(chosen):layers.slice(Math.max(0,activeIdx-1),activeIdx+1);
    if(picked.length<2){toast("已是最底层，无法向下合并");return}
    const bot=picked[0];
    if(picked.some(l=>l.isFolder||l.folderId!==bot.folderId||l.clipped||isClipBase(l)||l.adjustment)){
      toast("请先解除剪贴或选择同组普通图层");return;
    }
    if(!pixelLayer(bot)||bot.pixelLock){toast("请先将下方图层栅格化并解锁图像像素");return}
    if(picked.some(l=>!l.visible)){toast("请先显示要合并的图层");return}
    const merged=createLayer(bot.name,"transparent",{folderId:bot.folderId,background:bot.background,lockPos:bot.lockPos,alphaLock:bot.alphaLock});
    paintSiblingLayers(merged.ctx,picked);
    layers[layers.indexOf(bot)]=merged;layers=layers.filter(l=>!picked.includes(l));focusLayers([merged]);
    changed(picked.length>2?"合并图层":"向下合并");
  };
  $("ps-layer-del").onclick=()=>{
    if(!activeLayer())return;
    const remove=new Set(layers.filter(x=>chosen(x)||ancestorMatches(x,chosen)));
    if(remove.size===layers.length){toast("至少保留一个图层");return}
    for(const l of remove)if(!l.clipped)releaseClipsFrom(layers.indexOf(l)+1);
    layers=layers.filter(l=>!remove.has(l));focusLayers([layers[Math.min(activeIdx,layers.length-1)]]);changed("删除图层");
  };

  for(const b of app.querySelectorAll("[data-filter]"))b.onclick=()=>applyFilter(b.dataset.filter);
  for(const b of app.querySelectorAll("[data-xform]"))b.onclick=()=>transformLayer(b.dataset.xform);
  brushes.bind();
  $("ps-resize-canvas").onclick=()=>resizeDocument($("ps-resize-w").value,$("ps-resize-h").value,false);
  $("ps-resize-image").onclick=()=>resizeDocument($("ps-resize-w").value,$("ps-resize-h").value,true);
  $("ps-sel-all").onclick=()=>{combineSelection({kind:"rect",x:0,y:0,w:W,h:H},null,"replace")};
  $("ps-sel-invert").onclick=invertSelection;
  $("ps-sel-clear").onclick=()=>clearSelection(true);
  $("ps-flatten-btn").onclick=flattenImage;

  let historyModal=null;
  function openHistoryPanel(){
    if(!historyModal){
      historyModal=document.createElement("dialog");historyModal.className="ps-modal ps-history-modal";
      historyModal.innerHTML=`<div class="ps-modal-head"><h3>历史记录与画布变换</h3><button type="button" class="ps-btn icon-only" data-close-history>✕</button></div><div class="ps-history-modal-body" id="ps-history-modal-body"></div>`;
      historyModal.querySelector("[data-close-history]").onclick=()=>historyModal.close();
      const pane=$("ps-pane-history");if(pane){pane.hidden=false;historyModal.querySelector("#ps-history-modal-body").append(pane)}
      document.body.append(historyModal);
    }
    const pane=$("ps-pane-history");if(pane)pane.hidden=false;
    if(!historyModal.open)historyModal.showModal();
    $("ps-side")?.classList.remove("is-open");
  }
  function showSidePane(name){
    app.classList.remove("is-immersive");
    if(name==="layers"){sideEl.classList.add("is-open");showLayerTab("layers");setMobileSideTab("layers");toggleDock("palette",false);toggleDock("inspector",false)}
    else if(name==="adjust"){sideEl.classList.add("is-open");showInspectorTab("adjust");setMobileSideTab("props");toggleDock("palette",false);toggleDock("layers",false)}
    else if(name==="fx"){if(activeLayer())openStyleDialog(activeLayer())}
    else if(name==="history"){openHistoryPanel()}
  }
  if(sideEl.querySelector(".ps-side-tabs"))sideEl.querySelector(".ps-side-tabs").addEventListener("click",e=>{const b=e.target.closest("button[data-pane]");if(b)showSidePane(b.dataset.pane)});
  const sideTab=$("ps-side-tab");
  function setMobileSideTab(name){
    sideEl.dataset.mobileTab=name;
    for(const b of sideEl.querySelectorAll("[data-mobile-panel]"))b.setAttribute("aria-selected",String(b.dataset.mobilePanel===name));
  }
  function setMobileLayers(open){
    sideEl.classList.toggle("is-open",!!open);
    if(sideTab)sideTab.setAttribute("aria-expanded",String(!!open));
    if(open){
      showLayerTab("layers");
      setMobileSideTab("layers");
      toggleDock("palette",false);toggleDock("inspector",false);toggleDock("layers",true);
      sideEl.scrollTop=0;
    }else{
      toggleDock("palette",true);toggleDock("inspector",true);toggleDock("layers",true);
    }
  }
  sideTab?.addEventListener("click",()=>setMobileLayers(!sideEl.classList.contains("is-open")));
  // V4.6.9 移动端：底部常用工具坞 + 全部工具面板、抽屉分页、☰ 主菜单与视图浮层
  for(const sel of ['[data-tool="move"]','[data-tool="select"]','[data-tool-group="brush"]','[data-tool="eraser"]','[data-tool-group="shape"]','[data-tool-group="text"]','[data-tool="hand"]']){
    app.querySelector(`.ps-tools ${sel}`)?.classList.add("is-mobile-dock");
  }
  sideEl.querySelector(".ps-side-mobile-tabs")?.addEventListener("click",e=>{const b=e.target.closest("[data-mobile-panel]");if(b)setMobileSideTab(b.dataset.mobilePanel)});
  $("ps-side-mobile-close")?.addEventListener("click",()=>setMobileLayers(false));
  const menubarNode=$("ps-menubar"),mobileMenuBtn=$("ps-mobile-menu-btn");
  const setMobileMenu=open=>{menubarNode?.classList.toggle("is-mobile-menu-open",!!open);mobileMenuBtn?.setAttribute("aria-expanded",String(!!open))};
  mobileMenuBtn?.addEventListener("click",e=>{e.stopPropagation();setMobileMenu(!menubarNode.classList.contains("is-mobile-menu-open"))});
  menubarNode?.querySelectorAll(".ps-menu-list button[data-menu]").forEach(b=>b.addEventListener("click",()=>setMobileMenu(false)));
  const toolsNode=$("ps-tools"),mobileToolsBtn=$("ps-mobile-tools-btn");
  const setMobileToolsOpen=open=>{
    if(open)closeToolFlyouts();
    toolsNode?.classList.toggle("is-mobile-open",!!open);
    mobileToolsBtn?.setAttribute("aria-expanded",String(!!open));
    const lb=mobileToolsBtn?.querySelector("span");if(lb)lb.textContent=open?"收起":"全部";
  };
  mobileToolsBtn?.addEventListener("click",e=>{e.stopPropagation();setMobileToolsOpen(!toolsNode.classList.contains("is-mobile-open"))});
  toolsNode?.addEventListener("click",e=>{
    if(!toolsNode.classList.contains("is-mobile-open")||e.target.closest("#ps-mobile-tools-btn"))return;
    const t=e.target.closest(".ps-tool");if(t)setTimeout(()=>setMobileToolsOpen(false),0);
  });
  toolsNode?.querySelectorAll(".ps-tool-flyout [role=menuitem]").forEach(b=>b.addEventListener("click",()=>setMobileToolsOpen(false)));
  const statusbarNode=$("ps-statusbar"),mobileViewBtn=$("ps-mobile-view-btn");
  const setMobileView=open=>{statusbarNode?.classList.toggle("is-view-open",!!open);mobileViewBtn?.setAttribute("aria-expanded",String(!!open))};
  mobileViewBtn?.addEventListener("click",e=>{e.stopPropagation();setMobileView(!statusbarNode.classList.contains("is-view-open"))});
  // 手机端选项栏整条支持横向拖动：起手在按钮/下拉框/滑杆上也优先按滑动处理，避免误触控件后滑不动。
  (()=>{
    if(!optsBar)return;
    let drag=null,clickGuard=0;
    const ptOf=e=>e.touches?.[0]||e.changedTouches?.[0]||null;
    const start=e=>{
      if(optsBar.scrollWidth<=optsBar.clientWidth+1)return;
      const t=ptOf(e);if(!t)return;
      drag={x:t.clientX,y:t.clientY,sl:optsBar.scrollLeft,active:false,moved:false};
    };
    const move=e=>{
      if(!drag)return;
      const t=ptOf(e);if(!t)return;
      const dx=t.clientX-drag.x,dy=t.clientY-drag.y;
      if(!drag.active){
        if(Math.abs(dx)>7&&Math.abs(dx)>Math.abs(dy)*1.15){
          drag.active=true;drag.moved=true;optsBar.classList.add("is-touch-dragging");
        }else if(Math.abs(dy)>10){drag=null;return}
      }
      if(drag?.active){
        if(e.cancelable)e.preventDefault();
        optsBar.scrollLeft=drag.sl-dx;
      }
    };
    const end=()=>{
      if(!drag)return;
      const wasActive=drag.active;drag=null;optsBar.classList.remove("is-touch-dragging");
      if(wasActive)clickGuard=performance.now()+350;
    };
    optsBar.addEventListener("click",e=>{if(performance.now()<clickGuard){e.preventDefault();e.stopPropagation()}},true);
    optsBar.addEventListener("touchstart",start,{passive:true,capture:true});
    optsBar.addEventListener("touchmove",move,{passive:false,capture:true});
    optsBar.addEventListener("touchend",end,{passive:true,capture:true});
    optsBar.addEventListener("touchcancel",end,{passive:true,capture:true});
  })();
  // 横向工具条均提供可点击的端点提示，随滚动位置更新。
  const hscrollDefs=[];let hscrollRaf=0;
  function updateHScrollCues(){
    hscrollRaf=0;
    const mobile=innerWidth<=900;
    for(const d of hscrollDefs){
      const el=d.el,c=d.cues;
      const r=el.getBoundingClientRect(),cs=getComputedStyle(el);
      const visible=(!d.mobileOnly||mobile)&&(!d.desktopOnly||!mobile)&&el.getClientRects().length>0&&cs.display!=="none"&&cs.visibility!=="hidden"&&r.width>40&&r.height>10&&r.bottom>0&&r.top<innerHeight;
      const set=(node,on,x,y)=>{
        if(!on){node.style.display="none";return}
        node.style.left=Math.round(x-12)+"px";
        node.style.top=Math.round(Math.max(16,Math.min(innerHeight-16,y)))+"px";
        node.style.display="flex";
      };
      if(!visible){set(c.left,false);set(c.right,false);continue}
      const max=el.scrollWidth-el.clientWidth;
      if(max<=6){set(c.left,false);set(c.right,false);continue}
      const y=r.top+r.height/2;
      set(c.left,el.scrollLeft>4,Math.max(12,r.left+(d.leftOffset??14)),y);
      set(c.right,el.scrollLeft<max-4,Math.min(innerWidth-12,r.right-(d.rightOffset??14)-(el===optsBar?(el.querySelector(".ps-xf-actions")?.offsetWidth||0):0)),y);
    }
  }
  function scheduleHScrollCues(){
    if(hscrollRaf)return;
    hscrollRaf=requestAnimationFrame(updateHScrollCues);
  }
  (()=>{
    const defs=[
      {el:optsBar,rightOffset:16,leftOffset:14},
      {el:menubarNode?.querySelector(".ps-menu-list"),desktopOnly:true},
      {el:docTabsEl},
      {el:$("ps-tools"),mobileOnly:true,rightOffset:54,leftOffset:14},
      {el:textFloat,rightOffset:16,leftOffset:14}
    ].filter(d=>d.el);
    for(const d of defs){
      d.cues={};
      for(const side of ["left","right"]){
        const c=document.createElement("button");c.type="button";
        c.className="ps-hscroll-cue is-"+side;
        c.title=side==="right"?"向右滚动":"向左滚动";
        c.setAttribute("aria-label",c.title);c.dataset.bar=d.el.id||"ps-menu-list";
        c.addEventListener("pointerdown",e=>e.preventDefault());
        c.onclick=()=>d.el.scrollBy({left:(side==="right"?1:-1)*Math.max(90,d.el.clientWidth*.65),behavior:matchMedia("(prefers-reduced-motion:reduce)").matches?"instant":"smooth"});
        c.innerHTML=side==="right"
          ?'<svg viewBox="0 0 14 14" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 2.5L8.5 7 4 11.5M8 2.5L12.5 7 8 11.5"/></svg>'
          :'<svg viewBox="0 0 14 14" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2.5L5.5 7 10 11.5M6 2.5L1.5 7 6 11.5"/></svg>';
        app.appendChild(c);
        d.cues[side]=c;
      }
      d.el.addEventListener("scroll",scheduleHScrollCues,{passive:true});
      d.el.addEventListener("wheel",e=>{
        if(e.defaultPrevented||e.ctrlKey||e.altKey||e.deltaX||!e.deltaY||d.el.scrollWidth<=d.el.clientWidth+5||d.mobileOnly&&innerWidth>900||d.desktopOnly&&innerWidth<=900)return;
        if(e.target.closest("input:focus,select:focus"))return;
        e.preventDefault();d.el.scrollLeft+=e.deltaY*(e.deltaMode===1?18:1);
      },{passive:false});
      try{new ResizeObserver(scheduleHScrollCues).observe(d.el)}catch{}
      try{new MutationObserver(scheduleHScrollCues).observe(d.el,{childList:true,subtree:true,attributes:true,attributeFilter:["class","style","hidden"]})}catch{}
      hscrollDefs.push(d);
    }
    window.addEventListener("resize",scheduleHScrollCues,{passive:true});
    scheduleHScrollCues();
  })();
  document.addEventListener("pointerdown",e=>{
    const t=e.target instanceof Element?e.target:null;if(!t)return;
    if(menubarNode?.classList.contains("is-mobile-menu-open")&&!t.closest("#ps-menubar"))setMobileMenu(false);
    if(toolsNode?.classList.contains("is-mobile-open")&&!t.closest("#ps-tools")&&!t.closest(".ps-tool-flyout"))setMobileToolsOpen(false);
    if(statusbarNode?.classList.contains("is-view-open")&&!t.closest("#ps-statusbar")&&!t.closest(".ps-pop"))setMobileView(false);
  },true);

  // 修饰键实时高亮顶部选区 4 模式图标
  function syncSelModeTemp(e){
    if(!["select","lasso","wand"].includes(tool)||action)return;
    const temp=(e.shiftKey&&e.altKey)?"intersect":e.shiftKey?"add":e.altKey?"subtract":null;
    for(const b of optsBar.querySelectorAll("[data-selmode]"))b.classList.toggle("is-temp",!!temp&&b.dataset.selmode===temp);
  }
  function clearSelModeTemp(){
    for(const b of optsBar.querySelectorAll("[data-selmode]"))b.classList.remove("is-temp");
  }
  // 编辑器内避免单独的 Alt 弹出浏览器菜单，保留 Alt 拖动的复制手势。
  function suppressMenuAlt(e){
    if(e.key==="Alt"&&!e.ctrlKey&&!e.metaKey&&!e.isComposing&&docs.length&&!document.querySelector("dialog[open]"))e.preventDefault();
  }
  window.addEventListener("keydown",suppressMenuAlt,true);
  window.addEventListener("keyup",suppressMenuAlt,true);
  let layerPaneHot=false;
  const markLayerPaneHot=e=>{layerPaneHot=!!(e.target instanceof Element&&e.target.closest("#ps-pane-layers"))};
  document.addEventListener("pointerdown",markLayerPaneHot,true);
  document.addEventListener("focusin",markLayerPaneHot,true);
  document.addEventListener("keydown",e=>{
    syncSelModeTemp(e);
    if(e.key==="Escape"&&textMorePop){e.preventDefault();e.stopPropagation();closeTextMorePop();return}
    if(e.key==="Escape"&&warpPopup){e.preventDefault();e.stopPropagation();closeWarpPopup();return}
    if(warpPopup?.contains(e.target))return;
    if(e.key==="Escape"&&cancelTextResize()){e.preventDefault();return}
    if(e.key==="Escape"&&$("ps-brush-pop")&&!$("ps-brush-pop").hidden){closeBrushPop();return}
    if(fillPickMode&&e.key==="Escape"){fillPickMode=false;canvasArea.style.cursor="";fillDlg.showModal();return}
    if(e.isComposing||document.querySelector("dialog[open]"))return;
    if(openMenuKey&&e.key==="Escape"){e.preventDefault();closeMenus();return}
    if(drawingMode?.on()&&e.key==="Tab")return;
    if(drawingMode?.hotkey(e)){e.preventDefault();return}
    if(action?.pointerId!=null){
      if(e.key==="Escape")cancelCanvasPointer({pointerId:action.pointerId});
      e.preventDefault();return;
    }
    if(!e.ctrlKey&&!e.altKey&&!e.shiftKey&&["F5","F6","F7","F8"].includes(e.key)){
      e.preventDefault();
      if(e.key==="F5"){if(!docs.length){toast("请先新建或打开文档");return}toggleBrushPop()}
      else if(e.key==="F6"){app.classList.remove("is-immersive");toggleDock("palette")}
      else if(e.key==="F7"){app.classList.remove("is-immersive");toggleDock("layers")}
      else toast(docs.length?`${docName} · ${W}×${H} px · ${layers.length} 个图层 · 缩放 ${Math.round(zoom*100)}%`:"没有打开的文档");
      return;
    }
    const k=e.key.toLowerCase();
    if(!menu.hidden&&k==="escape"){menu.hidden=true;return}
    const tgt=e.target instanceof Element?e.target:null;
    const inText=!!tgt?.closest("textarea,input[type=text],input[type=search],input[type=email],input[type=url],input[type=password],input:not([type]),[contenteditable='true']");
    if(inText)return;
    const ctrl=e.ctrlKey||e.metaKey;
    if(e.shiftKey&&!ctrl&&!e.altKey&&e.key==="F5"){e.preventDefault();if(docs.length)openFillDialog();return}
    const inField=!!tgt?.closest("input,select");
    if(xform&&!warpPopup){
      if(k==="escape"&&xform.split){e.preventDefault();clearWarpSelection(xform);renderToolOpts();drawOverlay();return}
      if(k==="escape"){e.preventDefault();cancelTransform();return}
      if(k==="enter"&&!tgt?.closest("button,select")){e.preventDefault();tgt?.blur();commitTransform();return}
      if(ctrl&&(k==="z"||k==="y")){
        e.preventDefault();undoWarp(xform,k==="y"||e.shiftKey);return;
      }
      if(!inField&&!ctrl&&!e.altKey&&["arrowup","arrowdown","arrowleft","arrowright"].includes(k)){
        e.preventDefault();const n=e.shiftKey?10:1;
        nudgeTransform(xform,k==="arrowleft"?-n:k==="arrowright"?n:0,k==="arrowup"?-n:k==="arrowdown"?n:0,e.repeat);return;
      }
      if(xform.deform==="warp"&&ctrl&&k==="h"){e.preventDefault();xform.extrasHidden=!xform.extrasHidden;drawOverlay();return}
      if(!inField&&(k==="delete"||k==="backspace")){
        e.preventDefault();if(xform.deform==="warp")eraseWarpSelection(xform);return;
      }
    }
    if(inField&&!ctrl&&!e.altKey)return;
    if(ctrl&&e.shiftKey&&e.altKey&&k==="k"){e.preventDefault();window.openPsGuide?.("keys");return}
    if(ctrl&&!e.altKey&&!e.shiftKey&&k==="q"){e.preventDefault();toast("请直接关闭浏览器标签页退出");return}
    if(e.key==="Tab"&&!textEdit){e.preventDefault();toggleImmersive();return}
    // 采用桌面快捷键，同时兼容已习惯的网页组合键。
    if(ctrl&&!e.shiftKey&&k==="n"){e.preventDefault();openNewDialog();return}
    if(ctrl&&!e.shiftKey&&k==="o"){e.preventDefault();openFileDialog();return}
    if(ctrl&&!e.shiftKey&&!e.altKey&&k==="k"){e.preventDefault();openPrefDialog();return}
    if(ctrl&&!e.shiftKey&&!e.altKey&&k==="p"){e.preventDefault();toast("网页版暂不支持直接打印，请用「文件 > 导出」保存 PNG 或 PSD 后打印");return}
    if(!docs.length)return;
    if(ctrl&&e.shiftKey&&!e.altKey&&k==="a"){e.preventDefault();openPhotoFilter();return}
    if(ctrl&&!e.shiftKey&&k==="w"){e.preventDefault();closeDoc(activeDocId);return}
    if(ctrl&&e.shiftKey&&k==="w"){e.preventDefault();closeAllDocs();return}
    if(ctrl&&e.altKey&&!e.shiftKey&&k==="i"){e.preventDefault();openSizeDialog("image");return}
    if(ctrl&&e.altKey&&!e.shiftKey&&k==="c"){e.preventDefault();openSizeDialog("canvas");return}
    if(ctrl&&e.altKey&&!e.shiftKey&&k==="z"){e.preventDefault();restoreHistory(history.length-1);return}
    if(!e.shiftKey&&(ctrl&&(k==="t"||e.code==="KeyT")||!ctrl&&!e.altKey&&k==="f2")){
      e.preventDefault();if(!e.repeat&&!xform&&!action)startTransform();return;
    }
    if(ctrl&&e.altKey&&!e.shiftKey&&k==="e"){e.preventDefault();openExportAsDialog("doc");return}
    if(ctrl&&e.shiftKey&&k==="n"){e.preventDefault();$("ps-layer-add").click();return}
    if(ctrl&&!e.shiftKey&&k==="j"){e.preventDefault();layerViaCopy();return}
    if(ctrl&&e.shiftKey&&k==="j"){e.preventDefault();layerViaCut();return}
    if(ctrl&&e.shiftKey&&k==="c"){e.preventDefault();copySelectionToClip(true);return}
    if(ctrl&&((e.altKey&&e.shiftKey)||(!e.altKey&&!e.shiftKey))&&k==="r"){e.preventDefault();$("ps-ruler-btn").click();return}
    if(ctrl&&e.altKey&&!e.shiftKey&&k==="r"){e.preventDefault();openSelectMaskDialog();return}
    if(ctrl&&e.altKey!==e.shiftKey&&k==="l"){e.preventDefault();autoTone("autoTone");return}
    if(ctrl&&e.altKey&&e.shiftKey&&k==="l"){e.preventDefault();autoTone("autoContrast");return}
    if(ctrl&&e.altKey!==e.shiftKey&&k==="b"){e.preventDefault();autoTone("autoColor");return}
    if(ctrl&&!e.shiftKey&&k==="u"){e.preventDefault();toneDialog("hsl");return}
    if(ctrl&&!e.altKey&&e.shiftKey&&k==="s"){e.preventDefault();savePSD(true);return}
    if(ctrl&&e.altKey&&!e.shiftKey&&k==="s"){e.preventDefault();savePSD(false);return}
    if(ctrl&&!e.altKey&&k==="s"){e.preventDefault();savePSD(false);return}
    if(ctrl&&e.shiftKey&&k==="d"){e.preventDefault();reselectLast();return}
    if(ctrl&&e.shiftKey&&k==="i"){e.preventDefault();invertSelection();return}
    if(e.altKey&&!ctrl&&e.key==="F5"){e.preventDefault();openFillDialog();return}
    if(ctrl&&e.altKey&&!e.shiftKey&&k==="f"){e.preventDefault();repeatLastFilter();return}
    if(ctrl&&e.altKey&&!e.shiftKey&&k==="p"){e.preventDefault();openCommandPalette();return}
    if(ctrl&&!e.shiftKey&&k==="e"){e.preventDefault();$("ps-layer-merge").click();return}
    if(ctrl&&e.shiftKey&&k==="e"){e.preventDefault();if(e.altKey)stampVisible();else mergeVisibleLayers();return}
    if(ctrl&&e.altKey&&k==="g"){e.preventDefault();toggleClip();return}
    if(ctrl&&!e.altKey&&k==="g"){e.preventDefault();if(e.shiftKey)ungroupSelected();else groupSelected();return}
    if(ctrl&&!e.altKey&&(e.code==="BracketLeft"||e.code==="BracketRight")){e.preventDefault();const up=e.code==="BracketRight";if(e.shiftKey)moveSelectedLayers(up?"top":"bottom");else moveSelectedLayers(up?"up":"down");return}
    if(e.altKey&&!ctrl&&(e.code==="BracketLeft"||e.code==="BracketRight")){e.preventDefault();selectAdjacentLayer(e.code==="BracketRight"?-1:1,e.shiftKey);return}
    if(ctrl&&!e.altKey&&["l","m"].includes(k)&&!e.shiftKey){e.preventDefault();toneDialog(k==="l"?"levels":"curves");return}
    if(ctrl&&e.shiftKey&&!e.altKey&&k==="u"){e.preventDefault();applyFilter("grayscale");return}
    if(ctrl&&!e.shiftKey&&!e.altKey&&k==="i"){e.preventDefault();applyFilter("invert");return}
    if((ctrl||e.altKey)&&["delete","backspace"].includes(k)){e.preventDefault();clearSelModeTemp();fillColor(e.altKey?fgColor:bgColor);return}
    if(ctrl&&!e.shiftKey&&!e.altKey&&k==="f"){e.preventDefault();repeatLastFilter();return}
    if(ctrl&&e.altKey&&!e.shiftKey&&k==="enter"){e.preventDefault();if(penPath)penToSelection();return}
    if((ctrl||e.altKey)&&k==="enter"&&tool==="pen"&&penPath){e.preventDefault();penToSelection();return}
    if(polygon&&k==="enter"){e.preventDefault();finishPolygon();return}
    if(polygon&&k==="escape"){polygon=null;dragPreview=null;drawOverlay();return}
    if(tool==="pen"&&e.key==="Enter"){e.preventDefault();penHover=null;drawOverlay();renderPathsUI();return}
    if(tool==="pen"&&e.key==="Escape"){e.preventDefault();penDeletePath();return}
    if(tool==="crop"&&k==="escape"){setTool("move");return}
    if(k==="escape"&&$("ps-brush-pop")&&!$("ps-brush-pop").hidden){closeBrushPop();return}
    if(e.code==="Space"){spaceDown=true;if(!action)canvasArea.style.cursor=ctrl?(e.altKey?"zoom-out":"zoom-in"):"grab";e.preventDefault();return}
    if(ctrl&&(e.key==="="||e.key==="+"||e.code==="NumpadAdd")){e.preventDefault();setZoom(zoom*1.25);return}
    if(ctrl&&(e.key==="-"||e.key==="_"||e.code==="NumpadSubtract")){e.preventDefault();setZoom(zoom/1.25);return}
    if(ctrl&&e.key==="0"){e.preventDefault();fitView();return}
    if(ctrl&&e.key==="1"){e.preventDefault();setZoom(1);return}
    if(ctrl&&e.key===";"){e.preventDefault();showGuides=!showGuides;drawOverlay();toast(showGuides?"已显示参考线":"已隐藏参考线");return}
    if(ctrl&&!e.altKey&&k==="c"){e.preventDefault();copySelectionToClip(false);return}
    if(ctrl&&k==="x"){e.preventDefault();cutSelectionToClip();return}
    if(ctrl&&k==="v"&&appClip){e.preventDefault();pasteFromAppClip();return}
    if(ctrl&&k==="z"){e.preventDefault();if(e.shiftKey)redoStep();else undoStep();return}
    if(ctrl&&k==="y"){e.preventDefault();redoStep();return}
    if(ctrl&&k==="a"){e.preventDefault();combineSelection({kind:"rect",x:0,y:0,w:W,h:H},null,"replace");return}
    if(ctrl&&k==="d"){e.preventDefault();clearSelection(true);return}
    if(e.key==="Delete"||e.key==="Backspace"){
      if(layerPaneHot&&!ctrl&&!e.altKey){e.preventDefault();$("ps-layer-del").click();return}
      if(selection){e.preventDefault();clearSelectionPixels()}
      return;
    }
    if(e.key==="Enter"){if(xform){e.preventDefault();commitTransform();return}if(tool==="crop"&&cropRect){e.preventDefault();applyCrop();return}}
    if(e.key==="Escape"){if(xform){cancelTransform();return}if(textEdit){cancelTextEdit();return}if(cropRect){cropRect=null;drawOverlay();return}if(tool==="move"&&!action)selectRow(null,false);return}
    if(tool==="move"&&!xform&&["arrowup","arrowdown","arrowleft","arrowright"].includes(k)){
      e.preventDefault();const step=e.shiftKey?10:1;
      const dx=k==="arrowleft"?-step:k==="arrowright"?step:0,dy=k==="arrowup"?-step:k==="arrowdown"?step:0;
      if(selFloatBuf){
        selFloatBuf.dx+=dx;selFloatBuf.dy+=dy;selFloatBuf.moved=true;
        saveFloatStep();return;
      }
      const moved=targets().map(moveSnapshot);
      moveItems(moved,dx,dy,true);histChangedIds=new Set(moved.map(i=>i.l.id));changed("微调位置",moveDamage(moved,dx,dy));
      return;
    }
    if(e.shiftKey&&!ctrl&&!e.altKey&&k==="w"){
      e.preventDefault();setTool("quick");return;
    }
    if(e.shiftKey&&!ctrl&&!e.altKey&&k==="m"){
      e.preventDefault();toolOpts.selShape=toolOpts.selShape==="rect"?"ellipse":"rect";setTool("select");return;
    }
    if(e.shiftKey&&!ctrl&&!e.altKey&&k==="b"){
      e.preventDefault();
      const i=BRUSH_GROUP.indexOf(tool),next=BRUSH_GROUP[(i+1)%BRUSH_GROUP.length];
      setTool(next);
      toast("工具组："+({brush:"画笔",pencil:"铅笔",replaceColor:"颜色替换",mixer:"混合器画笔"})[next]);
      return;
    }
    if(ctrl||e.altKey)return;
    const map={v:"move",m:"select",l:"lasso",w:"wand",c:"crop",b:"brush",n:"pencil",e:"eraser",s:"clone",g:"fill",k:"gradient",u:"shape",t:"text",p:"pen",j:"heal",y:"histbrush",i:"eyedropper",h:"hand",z:"zoom"};
    if(map[k]){
      e.preventDefault();
      if(k==="t"){if(e.shiftKey)selectTextTool(toolOpts.textDir==="vertical"?"horizontal":"vertical");else selectTextTool(toolOpts.textDir==="vertical"?"vertical":"horizontal");return}
      if(k==="u"&&e.shiftKey){
        const cur=SHAPE_CYCLE.includes(toolOpts.shapeType)?toolOpts.shapeType:"rect";
        toolOpts.shapeType=SHAPE_CYCLE[(SHAPE_CYCLE.indexOf(cur)+1)%SHAPE_CYCLE.length];
        setTool("shape",true);renderToolOpts();
        toast("形状工具："+({rect:"矩形",roundrect:"圆角矩形",ellipse:"椭圆",triangle:"三角形",polygon:"多边形",star:"星形",line:"直线",arrow:"箭头",custom:"自定形状"})[toolOpts.shapeType]);
        return;
      }
      setTool(map[k]);return;
    }
    if(k==="x"){[fgColor,bgColor]=[bgColor,fgColor];syncSwatches()}
    else if(k==="d"){fgColor="#000000";bgColor="#ffffff";syncSwatches()}
    else if(k==="0")fitView();
    else if(k==="="||k==="+")setZoom(zoom*1.25);
    else if(k==="-")setZoom(zoom/1.25);
    else if((k==="["||k==="]")&&["brush","pencil","eraser","clone","heal","histbrush","replaceColor","mixer"].includes(tool)){
      const dir=k==="]"?1:-1;
      if(e.shiftKey&&(tool==="brush"||tool==="eraser")){
        const p=tool==="brush"?"brushHard":"eraserHard";
        toolOpts[p]=clamp(toolOpts[p]+dir*10,0,100);brushes.readBar(p);toast((tool==="brush"?"画笔":"橡皮擦")+"硬度 "+toolOpts[p]+"%");renderToolOpts();
      }else{
        const p=tool==="pencil"?"pencilSize":tool==="brush"?"brushSize":tool==="eraser"?"eraserSize":tool==="clone"?"cloneSize":tool==="replaceColor"?"replaceSize":tool==="mixer"?"mixerSize":tool==="heal"?"healSize":"histSize";
        const step=tool==="pencil"?(toolOpts[p]<=4?1:4):(tool==="clone"||tool==="heal"||tool==="histbrush"?8:4);
        toolOpts[p]=clamp(toolOpts[p]+dir*step,1,tool==="pencil"?128:tool==="replaceColor"?180:tool==="mixer"?200:["brush","eraser"].includes(tool)?500:300);if(/^(brush|eraser)/.test(p))brushes.readBar(p);renderToolOpts();
      }
    }
  });
  document.addEventListener("keyup",e=>{
    syncSelModeTemp(e);
    if(e.code==="Space"){spaceDown=false;canvasArea.style.cursor=tool==="hand"?"grab":tool==="move"?"move":tool==="text"?"text":tool==="eyedropper"?"copy":"crosshair"}
  });
  window.addEventListener("blur",()=>{spaceDown=false;cancelLongPress();ring.style.display="none";for(const b of optsBar.querySelectorAll("[data-selmode]"))b.classList.remove("is-temp")});

  // 点击其他操作前先结束悬挂的编辑，防止后续切层写回错误的目标。
  app.addEventListener("click",e=>{
    if(e.target.closest(".ps-layer-bar,#ps-more,#ps-alpha,.ps-pop")){
      commitTextEdit();commitTransform();
    }
  },true);
  // 颜色面板。保留灰阶时的色相，避免拖到白色后丢失原来的色相。
  let pickBG=false,hue=220,sat=1,valueV=1,customColors=[];
  const sv=$("ps-pick-sv"),hueBar=$("ps-pick-h"),hexField=$("ps-pick-hex");
  const chipKey="ps-user-swatches-v1";
  try{customColors=JSON.parse(localStorage.getItem(chipKey)||"[]").filter(x=>/^#[0-9a-f]{6}$/i.test(x)).slice(0,70)}catch{}
  function syncPalette(){
    const hex=pickBG?bgColor:fgColor;
    const [r,g,b]=hex.slice(1).match(/../g).map(c=>parseInt(c,16)/255);
    valueV=Math.max(r,g,b);
    const d=valueV-Math.min(r,g,b);
    if(valueV)sat=d/valueV;
    if(d)hue=(360+60*(valueV===r?(g-b)/d:valueV===g?2+(b-r)/d:4+(r-g)/d))%360;
    paintPicker();
  }
  function paintPicker(){
    sv.style.setProperty("--pure","hsl("+hue+",100%,50%)");
    sv.firstChild.style.left=sat*100+"%";sv.firstChild.style.top=(1-valueV)*100+"%";
    hueBar.firstChild.style.top=(1-hue/360)*100+"%";
    hexField.value=pickBG?bgColor:fgColor;
    for(const bg of [true,false]){
      const btn=$(bg?"ps-pick-bg":"ps-pick-fg");btn.style.background=bg?bgColor:fgColor;
      btn.setAttribute("aria-pressed",String(bg===pickBG));
    }
  }
  function useColor(hex){if(pickBG)bgColor=hex;else fgColor=hex;syncSwatches()}
  function sendHSV(){
    const channel=n=>{const k=(n+hue/60)%6;return 255*valueV*(1-sat*Math.max(0,Math.min(k,4-k,1)))};
    const old=[hue,sat,valueV];
    useColor(rgbToHex(channel(5),channel(3),channel(1)));
    [hue,sat,valueV]=old;paintPicker();
  }
  for(const box of [sv,hueBar]){
    const update=e=>{
      const r=box.getBoundingClientRect(),y=clamp(1-(e.clientY-r.top)/r.height,0,1);
      if(box===sv){sat=clamp((e.clientX-r.left)/r.width,0,1);valueV=y}else hue=y*360;
      sendHSV();
    };
    box.onpointerdown=e=>{box.setPointerCapture(e.pointerId);update(e)};
    box.onpointermove=e=>{if(box.hasPointerCapture(e.pointerId))update(e)};
    box.onkeydown=e=>{
      if(!e.key.startsWith("Arrow"))return;
      e.preventDefault();e.stopPropagation();
      const n=(["ArrowRight","ArrowUp"].includes(e.key)?1:-1)*(e.shiftKey?10:1);
      if(box===hueBar)hue=clamp(hue+n,0,360);
      else if(["ArrowRight","ArrowLeft"].includes(e.key))sat=clamp(sat+n/100,0,1);
      else valueV=clamp(valueV+n/100,0,1);
      sendHSV();
    };
  }
  $("ps-pick-fg").onclick=()=>{pickBG=false;syncPalette()};
  $("ps-pick-bg").onclick=()=>{pickBG=true;syncPalette()};
  $("ps-pick-swap").onclick=()=>$("ps-swap-colors").click();
  hexField.onchange=()=>{
    const v=hexField.value.trim().replace(/^#/,"");
    if(/^[0-9a-f]{6}$/i.test(v))useColor("#"+v);else syncPalette();
  };
  hexField.onkeydown=e=>{if(e.key==="Enter")hexField.blur()};
  const PANEL_BLOCKS={
    palette:{body:"ps-palette-body",toggle:"ps-palette-toggle",block:"ps-palette"},
    inspector:{body:"ps-inspector-body",toggle:null,block:"ps-block-inspector"},
    layers:{body:"ps-bottom-body",toggle:null,block:"ps-block-layers"}
  };
  function toggleDock(id,open){
    if(id==="prop"){
      const body=$("ps-prop-body");if(!body)return;
      body.hidden=open===undefined?!body.hidden:!open;
      $("ps-prop-toggle").setAttribute("aria-expanded",String(!body.hidden));
      $("ps-prop-toggle").textContent=body.hidden?"▸ 展开属性":"▾ 文字属性";
      return;
    }
    const cfg=PANEL_BLOCKS[id];if(!cfg)return;
    const body=$(cfg.body),block=$(cfg.block);if(!body)return;
    const want=open===undefined?body.hidden:!!open;
    body.hidden=!want;
    block?.classList.toggle("is-collapsed",!want);
    const btn=cfg.toggle?$(cfg.toggle):block?.querySelector(`[data-block-toggle="${id}"]`);
    if(btn){btn.setAttribute("aria-expanded",String(want));btn.setAttribute("aria-label",(want?"收起":"展开")+(id==="palette"?"颜色":id==="inspector"?"属性":"图层")+"面板")}
    if(want&&id==="inspector"&&inspectorPanelTab==="library")renderLibraryTab();
    if(want&&id==="layers"&&layerPanelTab==="channels")updateChannelsPanel();
  }
  function showInspectorTab(name){
    if(!["props","adjust","library"].includes(name))name="props";
    inspectorPanelTab=name;
    for(const b of sideEl.querySelectorAll("[data-inspector-tab]"))b.setAttribute("aria-selected",String(b.dataset.inspectorTab===name));
    for(const p of ["props","adjust","library"]){const el=$("ps-inspector-"+p);if(el)el.hidden=p!==name}
    toggleDock("inspector",true);
    if(name==="library")renderLibraryTab();
  }
  function showLayerTab(name){
    if(!["layers","channels","paths","history"].includes(name))name="layers";
    layerPanelTab=name;
    for(const b of sideEl.querySelectorAll("[data-layer-tab]"))b.setAttribute("aria-selected",String(b.dataset.layerTab===name));
    for(const p of ["layers","channels","paths","history"]){const el=$("ps-pane-"+p);if(el)el.hidden=p!==name}
    toggleDock("layers",true);
    if(name==="channels")updateChannelsPanel();
    if(name==="paths"&&typeof renderPathsUI==="function")renderPathsUI();
  }
  function renderLibraryTab(){
    if(libraryTabBuilt)return;const host=$("ps-inspector-library");if(!host)return;libraryTabBuilt=true;
    host.innerHTML=`<div class="ps-lib-grid">
      <button type="button" class="ps-lib-card" data-lib="bgfill"><i style="background:var(--ps-accent,#1c5bdc)"></i><b>纯色填充图层</b><small>用前景色填充当前图层</small></button>
      <button type="button" class="ps-lib-card" data-lib="white"><i style="background:#fff"></i><b>白色背景</b><small>新建白色底层并置底</small></button>
      <button type="button" class="ps-lib-card" data-lib="grad"><i style="background:linear-gradient(135deg,#1c5bdc,#23bf7d)"></i><b>渐变背景</b><small>打开渐变工具并套用当前预设</small></button>
      <button type="button" class="ps-lib-card" data-lib="swatch"><i style="background:conic-gradient(#ed3345,#ffcf31,#23bf7d,#1c5bdc,#a052dc,#ed3345)"></i><b>文档色板</b><small>回到颜色面板查看最近色板</small></button>
      <button type="button" class="ps-lib-card" data-lib="pattern"><i style="background:repeating-conic-gradient(#666 0 25%,#333 0 50%) 50%/10px 10px"></i><b>图案样式</b><small>切换到图案标签</small></button>
      <button type="button" class="ps-lib-card" data-lib="fx"><i style="background:linear-gradient(135deg,#38bdf8,#a052dc);border-radius:6px 6px 10px 10px"></i><b>图层样式预设</b><small>打开当前层的图层样式</small></button>
    </div>`;
    host.onclick=e=>{
      const b=e.target.closest("[data-lib]");if(!b)return;const k=b.dataset.lib;
      if(!docs.length&&k!=="swatch"&&k!=="pattern"){toast("请先新建或打开文档");return}
      if(k==="bgfill"){if(activeLayer()){fillColor(bgColor);toast("已用背景色填充当前图层")}}
      else if(k==="white"){
        const l=createLayer("白色背景","#ffffff");insertLayer(l);focusLayers([l]);moveSelectedLayers("bottom");
        changed("新建白色背景");toast("已新建白色背景");
      }else if(k==="grad"){setTool("gradient");paletteTab("grad");toast("已切换到渐变工具")}
      else if(k==="swatch"){paletteTab("swatches");toggleDock("palette",true)}
      else if(k==="pattern"){paletteTab("pattern");toggleDock("palette",true)}
      else if(k==="fx"){if(activeLayer())openStyleDialog(activeLayer())}
    };
  }
  // 把旧调整面板搬到属性区「调整」标签下
  if($("ps-pane-adjust")&&$("ps-inspector-adjust"))$("ps-inspector-adjust").append($("ps-pane-adjust"));
  $("ps-palette-toggle").onclick=()=>toggleDock("palette");
  toggleDock("palette",true);toggleDock("inspector",true);toggleDock("layers",true);
  for(const b of sideEl.querySelectorAll("[data-block-toggle]"))b.onclick=()=>toggleDock(b.dataset.blockToggle);
  for(const b of sideEl.querySelectorAll("[data-inspector-tab]"))b.onclick=()=>showInspectorTab(b.dataset.inspectorTab);
  for(const b of sideEl.querySelectorAll("[data-layer-tab]"))b.onclick=()=>showLayerTab(b.dataset.layerTab);
  $("ps-prop-toggle").onclick=()=>toggleDock("prop");
  $("ps-prop-align").innerHTML=layerAlignButtons();
  // 拖动时给下一块面板和图层操作栏留出空间，防止调整后找不到图层列表。
  for(const rz of sideEl.querySelectorAll(".ps-panel-resizer")){
    const color=rz.dataset.resize==="color",block=$(color?"ps-palette":"ps-block-inspector");
    if(!block)continue;
    const palette=$("ps-palette"),props=$("ps-block-inspector"),layerPanel=$("ps-block-layers");
    const minimum=n=>n.classList.contains("is-collapsed")?n.getBoundingClientRect().height:Math.max(90,parseFloat(getComputedStyle(n).minHeight)||0);
    const maxHeight=()=>{
      const other=color?props:palette;
      const reserve=other.style.height||!color?other.getBoundingClientRect().height:minimum(other);
      return Math.max(minimum(block),sideEl.clientHeight-reserve-minimum(layerPanel)-16);
    };
    function syncHandle(){
      if(!rz.offsetHeight)return;
      const h=Math.round(block.getBoundingClientRect().height);
      rz.setAttribute("aria-valuemin",Math.min(h,Math.round(minimum(block))));
      rz.setAttribute("aria-valuemax",Math.max(h,Math.round(maxHeight())));
      rz.setAttribute("aria-valuenow",h);
    }
    function resize(height){
      const h=Math.round(clamp(height,minimum(block),maxHeight()));
      block.style.height=h+"px";block.style.flex="0 1 "+h+"px";syncHandle();
    }
    function reset(){block.style.flex="";block.style.height="";syncHandle()}
    rz.tabIndex=0;rz.setAttribute("aria-label",rz.title);rz.setAttribute("aria-controls",block.id);
    rz.addEventListener("keydown",e=>{
      if(e.key==="Enter"||e.key==="Home")reset();
      else if(e.key==="ArrowUp"||e.key==="ArrowDown")resize(block.getBoundingClientRect().height+(e.key==="ArrowUp"?-1:1)*(e.shiftKey?32:8));
      else return;
      e.stopPropagation();e.preventDefault();
    });
    if(typeof ResizeObserver!=="undefined")new ResizeObserver(syncHandle).observe(block);
    rz.addEventListener("pointerdown",e=>{
      if(e.button!==0||block.classList.contains("is-collapsed"))return;
      e.preventDefault();rz.setPointerCapture(e.pointerId);rz.classList.add("is-resizing");
      const startY=e.clientY,startH=block.getBoundingClientRect().height;
      const move=ev=>{if(ev.pointerId===e.pointerId)resize(startH+ev.clientY-startY)};
      const up=ev=>{
        if(ev.pointerId!==e.pointerId)return;
        rz.classList.remove("is-resizing");rz.removeEventListener("pointermove",move);
        for(const type of ["pointerup","pointercancel","lostpointercapture"])rz.removeEventListener(type,up);
        if(rz.hasPointerCapture(e.pointerId))rz.releasePointerCapture(e.pointerId);
        drawOverlay();
      };
      rz.addEventListener("pointermove",move);
      for(const type of ["pointerup","pointercancel","lostpointercapture"])rz.addEventListener(type,up);
    });
    rz.addEventListener("dblclick",reset);
  }
  let inspectorBound=false,channelBound=false;
  function toggleShapeRatio(){
    toolOpts.shapeLockRatio=toolOpts.shapeLockRatio===false;
    $("ps-frame-link").setAttribute("aria-pressed",String(toolOpts.shapeLockRatio));
    if(tool==="shape")renderToolOpts();
  }
  function syncInspectorProps(){
    const l=activeLayer(),hasDoc=docs.length>0;
    const nameEl=$("ps-prop-layer-name"),metaEl=$("ps-prop-layer-meta"),icoEl=$("ps-prop-layer-icon");
    if(!nameEl||!metaEl)return;
    let box=null;
    try{box=l&&!l.isFolder?layerContentBounds(l):null}catch{}
    if(!hasDoc||!l){
      nameEl.textContent=hasDoc?"未选择图层":"没有打开的文档";
      metaEl.textContent="";if(icoEl)icoEl.textContent="▣";
    }else{
      nameEl.textContent=l.name||"图层";
      const typ=editingMask?"蒙版":l.isFolder?"组":l.adjustment?"调整图层":l.textData?"文字图层":editableShape(l)?(l.smart?"形状 · 智能对象":"形状图层"):l.smart?"智能对象":"像素图层";
      metaEl.textContent=box?`${typ} · ${Math.round(box.x)},${Math.round(box.y)} · ${Math.round(box.w)}×${Math.round(box.h)}`:`${typ} · ${W}×${H}`;
      if(editableShape(l))metaEl.textContent=typ;
      if(icoEl)icoEl.textContent=l.isFolder?"📁":l.adjustment?"◐":l.textData?"T":editableShape(l)?"⬚":"▣";
      if(l.textData&&!l.isFolder){/* 文字属性由下方专用面板接管 */}
    }
    const sd=editableShape(l),hasSize=!!sd&&!isShapeLine(sd);
    if(sd)box=shapeFrame(l);
    const angleEl=$("ps-shape-angle");angleEl.parentElement.hidden=!sd;
    angleEl.disabled=!!(l?.lockPos||editingMask||xform||multi.size);
    if(sd&&angleEl!==document.activeElement)angleEl.value=+shapeRotation(l).toFixed(2);
    const boxEl=$("ps-layer-transform");
    $("ps-frame-link").hidden=!hasSize;
    const frameLocked=!l||l.isFolder||l.lockPos||!!xform||editingMask||multi.size>0;
    for(const btn of boxEl.querySelectorAll("button"))btn.disabled=!!frameLocked;
    $("ps-frame-link").setAttribute("aria-pressed",String(toolOpts.shapeLockRatio!==false));
    boxEl.classList.toggle("with-ratio",hasSize);
    if(boxEl){
      for(const inp of boxEl.querySelectorAll("input[data-lframe]")){
        const k=inp.dataset.lframe,disabled=!l||l.isFolder||l.lockPos||!!xform||editingMask||multi.size>0;
        inp.disabled=!!disabled;
        if(!l||l.isFolder)inp.value="";
        else{
          const v=k==="w"?(box?box.w:W):k==="h"?(box?box.h:H):k==="x"?(box?box.x:0):(box?box.y:0);
          if(document.activeElement!==inp)inp.value=hasSize&&(k==="w"||k==="h")?+(sd[k]*shapeScale(l)[k]).toFixed(2):+v.toFixed(2);
        }
      }
    }
    let sfEl=$("ps-smart-filters");
    if(!sfEl&&$("ps-inspector-props")){
      sfEl=document.createElement("details");sfEl.id="ps-smart-filters";sfEl.open=true;
      sfEl.innerHTML='<summary>智能滤镜</summary><div id="ps-smart-filter-list"></div>';
      $("ps-shape-props").after(sfEl);
      sfEl.addEventListener("click",e=>{
        const l2=activeLayer();if(!l2?.smart)return;
        const row=e.target.closest("[data-sf-row]");if(!row)return;
        const idx=Number(row.dataset.sfRow),f=l2.smart.filters?.[idx];if(!f)return;
        if(e.target.closest("[data-sf-on]")!==null&&e.target.matches("[data-sf-on]")){toggleSmartFilter(l2,f);syncInspectorProps();renderLayerList()}
        else if(e.target.closest("[data-sf-edit]")){editSmartFilter(l2,f)}
        else if(e.target.closest("[data-sf-del]")){removeSmartFilter(l2,f);syncInspectorProps();renderLayerList()}
      });
    }
    if(sfEl){
      const isSmart=l?.smart&&!l.isFolder;sfEl.hidden=!isSmart;
      if(isSmart){
        const list=$("ps-smart-filter-list");list.innerHTML="";
        const fs=Array.isArray(l.smart.filters)?l.smart.filters:[];
        if(!fs.length){const em=document.createElement("small");em.textContent="尚未添加智能滤镜。打开「滤镜」菜单并选择任意滤镜即可无损叠加。";list.append(em)}
        fs.forEach((f,i)=>{
          const row=document.createElement("div");row.className="ps-sf-row";row.dataset.sfRow=String(i);
          row.innerHTML='<input type="checkbox" data-sf-on'+(f.on!==false?" checked":"")+'><button type="button" data-sf-edit title="双击或点击重新调整参数">'+(FILTER_DEFS[f.kind]?.name||f.kind)+'</button><button type="button" data-sf-del title="删除此智能滤镜">×</button>';
          row.querySelector("[data-sf-on]").checked=f.on!==false;list.append(row);
        });
      }
    }
    const shapePropsEl=$("ps-shape-props");
    shapePropsEl.hidden=!hasDoc||!sd;
    syncShapeFields(sd,l);
    const glassBox=$("ps-glass-box");
    if(glassBox){
      const canGlass=hasDoc&&!!l&&!l.isFolder&&!l.adjustment&&!l.locked&&!l._glassBlurOf&&(!!editableShape(l)||!!l.fx?.backdropBlur?.on);
      glassBox.hidden=!canGlass;
      if(canGlass){
        const on=!!l.fx?.backdropBlur?.on;
        const btn=$("ps-glass-blur-btn");
        if(btn){
          btn.classList.toggle("is-on",on);
          btn.title=on
            ?"当前图层还是旧版实时背景模糊：点击转为普通剪贴模糊层（沿用当前半径）"
            :"仅形状图层可用：在当前形状上方生成剪贴的高斯模糊副本，只模糊下方画面，不添加染色、描边或投影";
        }
      }
    }
    for(const b of $("ps-prop-align")?.querySelectorAll("button")||[])b.disabled=!l||l.isFolder||(l.lockPos&&!multi.size);
    for(const b of $("ps-prop-quick")?.querySelectorAll("button")||[])b.disabled=!l;
    if(!inspectorBound){
      $("ps-glass-presets")?.addEventListener("click",e=>{
        if(!e.target.closest("#ps-glass-blur-btn"))return;
        const l=activeLayer();
        if(!l||l.isFolder||l.adjustment){toast("请先选择形状图层");return}
        if(!editableShape(l)&&!l.fx?.backdropBlur?.on){toast("高斯模糊快捷按钮仅支持形状图层");return}
        const run=()=>{const l2=activeLayer();if(!l2||l2.isFolder||l2.adjustment)return;if(l2.fx?.backdropBlur?.on)materializeGlassLayer(l2);else applyGlassShortcut(l2)};
        if(needBlurFallbackNotice()){showBlurFallbackNotice(run);return}
        run();
      });
      inspectorBound=true;
      boxEl?.addEventListener("change",e=>{
        const inp=e.target.closest("input[data-lframe]");if(!inp)return;
        const l=activeLayer();if(!l||l.isFolder)return;
        if(l.lockPos){toast("图层位置已锁定");syncInspectorProps();return}
        const b=shapeFrame(l)||layerContentBounds(l)||{x:0,y:0,w:W,h:H},v=inp.valueAsNumber;
        if(!isFinite(v)){syncInspectorProps();return}
        const k=inp.dataset.lframe;let m=new DOMMatrix(),msg="变换图层";
        if((k==="w"||k==="h")&&editableShape(l)&&!isShapeLine(editableShape(l))){setShapeSize(k,v);return}
        if(l.shapeData){
          const sd=l.shapeData;
          if(k==="w"&&v>=1&&b.w>0){const sx=clamp(v/b.w,0.01,20);sd.x=b.x+(sd.x-b.x)*sx;sd.w=Math.max(1,sd.w*sx);
            if(sd.p0&&sd.p1){sd.p0={x:b.x+(sd.p0.x-b.x)*sx,y:sd.p0.y};sd.p1={x:b.x+(sd.p1.x-b.x)*sx,y:sd.p1.y}}
            msg="调整形状宽度";
          }else if(k==="h"&&v>=1&&b.h>0){const sy=clamp(v/b.h,0.01,20);sd.y=b.y+(sd.y-b.y)*sy;sd.h=Math.max(1,sd.h*sy);
            if(sd.p0&&sd.p1){sd.p0={x:sd.p0.x,y:b.y+(sd.p0.y-b.y)*sy};sd.p1={x:sd.p1.x,y:b.y+(sd.p1.y-b.y)*sy}}
            msg="调整形状高度";
          }else if(k==="x"){const dx=v-b.x;sd.x+=dx;if(sd.p0){sd.p0.x+=dx;sd.p1.x+=dx}msg="移动形状 X";
          }else if(k==="y"){const dy=v-b.y;sd.y+=dy;if(sd.p0){sd.p0.y+=dy;sd.p1.y+=dy}msg="移动形状 Y";
          }else{msg="";}
          if(!msg){syncInspectorProps();return}
          renderShapeLayer(l);changed(msg);return;
        }
        if(k==="w"&&v>=1&&b.w>0){const sx=clamp(v/b.w,0.01,20);m=m.translate(b.x,b.y).scale(sx,1).translate(-b.x,-b.y);msg="调整图层宽度"}
        else if(k==="h"&&v>=1&&b.h>0){const sy=clamp(v/b.h,0.01,20);m=m.translate(b.x,b.y).scale(1,sy).translate(-b.x,-b.y);msg="调整图层高度"}
        else if(k==="x"){m=m.translate(v-b.x,0);msg="移动图层 X"}
        else if(k==="y"){m=m.translate(0,v-b.y);msg="移动图层 Y"}
        if(msg!=="变换图层"||k==="x"||k==="y"||k==="w"||k==="h"){
          if(k==="w"&&v<1||k==="h"&&v<1){syncInspectorProps();return}
          mapLayer(snapshot(l),m,true);changed(msg);
        }
      });
      boxEl?.addEventListener("click",e=>{
        const btn=e.target.closest("[data-lframe='flipX'],[data-lframe='flipY']");if(!btn)return;
        const l=activeLayer();if(!l||l.isFolder||l.lockPos)return;const b=shapeFrame(l)||layerContentBounds(l);if(!b)return;
        const cx=b.x+b.w/2,cy=b.y+b.h/2;
        if(l.shapeData){
          const sd=l.shapeData;
          if(sd.radii){const [tl,tr,br,bl]=sd.radii;sd.radii=btn.dataset.lframe==="flipX"?[tr,tl,bl,br]:[bl,br,tr,tl]}
          if(btn.dataset.lframe==="flipX"){sd.x=2*cx-(sd.x+sd.w);if(sd.p0){sd.p0.x=2*cx-sd.p0.x;sd.p1.x=2*cx-sd.p1.x}sd.angle=-sd.angle}
          else{sd.y=2*cy-(sd.y+sd.h);if(sd.p0){sd.p0.y=2*cy-sd.p0.y;sd.p1.y=2*cy-sd.p1.y}sd.angle=-sd.angle}
          renderShapeLayer(l);changed(btn.dataset.lframe==="flipX"?"水平翻转形状":"垂直翻转形状");return;
        }
        const m=btn.dataset.lframe==="flipX"?new DOMMatrix().translate(cx,0).scale(-1,1).translate(-cx,0):new DOMMatrix().translate(0,cy).scale(1,-1).translate(0,-cy);
        mapLayer(snapshot(l),m,true);changed(btn.dataset.lframe==="flipX"?"水平翻转图层":"垂直翻转图层");
      });
      $("ps-prop-align")?.addEventListener("click",e=>{
        const btn=e.target.closest("[data-lalign]");if(!btn)return;
        alignLayers(btn.dataset.lalign);
      });
      $("ps-prop-quick")?.addEventListener("click",e=>{
        const btn=e.target.closest("[data-quick]");if(!btn)return;const l=activeLayer();if(!l)return;const k=btn.dataset.quick;
        if(k==="center"){
          if(l.isFolder){toast("文件夹请展开后对齐内部图层");return}
          const b=layerContentBounds(l);if(!b)return;
          mapLayer(snapshot(l),new DOMMatrix().translate(Math.round((W-b.w)/2-b.x),Math.round((H-b.h)/2-b.y)),true);changed("居中到画布");
        }else if(k==="camera"){openPhotoFilter()}
        else if(k==="fit"){transformLayer("fit")}
        else if(k==="clear"){
          if(l.isFolder||l.textData){toast("文字图层和文件夹不能直接清空像素");return}
          l.ctx.clearRect(0,0,W,H);l.backing=null;dropLayerSolid(l);changed("清空当前层");
        }else if(k==="dup"){openDuplicateDialog()}
      });
      // 形状属性面板交互
      bindShapeControls($("ps-shape-props"));
      bindShapeControls(optsBar);
      $("ps-frame-link").onclick=toggleShapeRatio;
      $("ps-shape-angle").onchange=e=>{
        const l=activeLayer(),sd=editableShape(l),v=e.target.valueAsNumber;if(!sd||l.lockPos||!isFinite(v))return;
        if(l.smart){
          const p=shapeFrame(l),cx=p.x+p.w/2,cy=p.y+p.h/2;
          mapLayer(snapshot(l),new DOMMatrix().translate(cx,cy).rotate(v-shapeRotation(l)).translate(-cx,-cy),true);
          changed("旋转形状");
        }else changeShape(s=>s.angle=v%360,"旋转形状");
      };
      $("ps-shape-link").onclick=()=>changeShape(sd=>{
        sd.linked=sd.linked===false;
        if(sd.linked)sd.radii.fill(sd.radii[0]);
      },"切换圆角联动");
      $("ps-shape-align").addEventListener("click",e=>{
        const btn=e.target.closest("[data-shape-align]");
        if(btn)changeShape(sd=>{sd.strokeAlign=btn.dataset.shapeAlign},"修改描边对齐");
      });
      $("ps-shape-pathfinder")?.addEventListener("click",e=>{const btn=e.target.closest("[data-shape-op]");if(btn)pathfinderShapes(btn.dataset.shapeOp)});
    }
  }
  function pathfinderShapes(op){
    const picked=layers.filter(l=>chosen(l)&&editableShape(l)&&!l.isFolder);
    if(picked.length<2){toast("请按住 Ctrl 多选两个以上形状图层，再使用路径查找器");return}
    const base=picked[0],out=createLayer({merge:"合并形状",subtract:"减去顶层形状",intersect:"相交形状",exclude:"排除重叠形状"}[op]||"形状","transparent");
    const oc=out.ctx;oc.drawImage(base.canvas,0,0);
    for(const other of picked.slice(1)){
      if(op==="merge"){oc.globalCompositeOperation="source-over";oc.drawImage(other.canvas,0,0)}
      else if(op==="subtract"){oc.globalCompositeOperation="destination-out";oc.drawImage(other.canvas,0,0)}
      else if(op==="intersect"){oc.globalCompositeOperation="destination-in";oc.drawImage(other.canvas,0,0)}
      else{oc.globalCompositeOperation="xor";oc.drawImage(other.canvas,0,0)}
    }
    oc.globalCompositeOperation="source-over";
    const firstIdx=layers.indexOf(base);
    insertLayer(out);
    layers=layers.filter(l=>!picked.includes(l));
    focusLayers([out]);
    changed("路径查找器："+out.name);
  }
  let channelRaf=0;
  function scheduleChannelUpdate(){if(channelRaf)return;channelRaf=requestAnimationFrame(()=>{channelRaf=0;updateChannelsPanel()})}
  function updateChannelsPanel(){
    if(!docs.length||!$("ps-ch-rgb"))return;
    try{
      const tw=52,th=36;
      const makeThumb=(mode)=>{const c=makeCanvas(tw,th),x=c.getContext("2d");x.imageSmoothingEnabled=true;x.drawImage(display,0,0,tw,th);if(mode!=="rgb"){const d=x.getImageData(0,0,tw,th),p=d.data;const off=mode==="r"?0:mode==="g"?1:2;for(let i=0;i<p.length;i+=4){const v=p[i+off];p[i]=p[i+1]=p[i+2]=v} x.putImageData(d,0,0)}return c.toDataURL("image/png")};
      for(const mode of ["rgb","r","g","b"]){const el=$("ps-ch-"+mode);if(el)el.style.backgroundImage=`url("${makeThumb(mode)}")`}
    }catch{}
    if(!channelBound){
      channelBound=true;
      $("ps-channel-list")?.addEventListener("click",e=>{const row=e.target.closest(".ps-channel-row");if(!row)return;for(const r of $("ps-channel-list").querySelectorAll(".ps-channel-row"))r.classList.toggle("is-active",r===row)});
    }
  }

  const paletteTabs=sideEl.querySelectorAll("[data-palette]");
  function paletteTab(name){
    toggleDock("palette",true);
    for(const b of paletteTabs)b.setAttribute("aria-pressed",String(b.dataset.palette===name));
    $("ps-color-picker").hidden=name!=="color";
    const grid=$("ps-chip-grid");grid.hidden=name==="color";grid.replaceChildren();
    function chip(title,bg,run){
      const b=document.createElement("button");b.type="button";b.title=title;b.setAttribute("aria-label",title);
      if(bg)b.style.background=bg;else{b.textContent=title;b.className="wide"}
      b.onclick=run;grid.append(b);
    }
    if(name==="swatches"){
      for(const c of new Set([...customColors,"#000000","#343841","#838995","#cbd2df","#ffffff","#ed3345","#ff802b","#ffcf31","#23bf7d","#00cbde","#1c5bdc","#504adb","#a052dc","#f568a2"])){
        chip(c,c,()=>{useColor(c);paletteTab("color")});
      }
      if(customColors.length)chip("移除最近保存的色板颜色",null,()=>{customColors.shift();saveChips()});
    }else if(name==="grad"){
      allGradPresets().forEach((p,i)=>chip(p.name,gradCss(resolveGradStops(p),false),()=>{
        toolOpts.gradPresetIdx=i;activeGradStops=null;setTool("gradient");toast("已选择渐变，拖动画布绘制");
      }));
      chip("编辑渐变…",null,()=>{setTool("gradient");openGradDialog()});
    }else if(name==="pattern"){
      FILL_PATTERNS.forEach((p,i)=>chip(p.name,'url("'+makePatternCanvas(i).toDataURL()+'")',()=>{
        if(!docs.length)return;
        commitTextEdit();commitTransform();selectedPatternIdx=i;$("ps-fill-content").value="pattern";openFillDialog();
      }));
    }
  }
  for(const b of paletteTabs)b.onclick=()=>paletteTab(b.dataset.palette);
  function saveChips(){
    try{localStorage.setItem(chipKey,JSON.stringify(customColors))}catch{toast("色板仅在本次使用中保存")}
    paletteTab("swatches");
  }
  $("ps-save-chip").onclick=()=>{customColors=[...new Set([hexField.value,...customColors])].slice(0,70);saveChips()};
  $("ps-ink").onclick=()=>applyProperty("color",pickBG?bgColor:fgColor);
  syncSwatches();
  const properties=$("ps-properties"),propBody=$("ps-prop-body");
  $("ps-paragraph-icons").innerHTML=alignmentButtons("para");
  let inspectedLayer=null,wasEditing=false;
  function syncProperties(){
    const l=activeLayer(),t=textEdit?.td||l?.textData;
    positionTextFloat();
    properties.hidden=!docs.length||!t||editingMask||(!l&&!textEdit);
    $("ps-ink").hidden=properties.hidden;
    if(properties.hidden){inspectedLayer=null;wasEditing=false;return}
    if(inspectedLayer!==l||(!wasEditing&&textEdit)){
      toggleDock("prop",true);
      if(matchMedia("(max-width:900px)").matches)toggleDock("palette",false);
      propBody.scrollTop=0;sideEl.scrollTop=0;
    }
    inspectedLayer=l;wasEditing=!!textEdit;
    const fontButton=$("ps-prop-font");
    const st=textEdit?inspectRangeStyles(t,textEdit.selStart,textEdit.selEnd,textEdit.pendingStyle):inspectRangeStyles(t,0,t.text.length);
    syncFloatType(t,st);
    if(textEdit||tool==="text"&&floatTypeTarget())syncTypeOptions(t,st);
    const label=st.font===MIXED?"混合字体":st.font;
    if(fontButton.textContent!==label)fontButton.textContent=label;
    fontButton.title=label;
    fontButton.disabled=!floatTypeTarget(true);
    fillWeightSelect(propBody.querySelector("select[data-char=weight]"),st.font===MIXED?t.font:st.font,st.weight===MIXED?t.weight:st.weight);
    const m=new DOMMatrix(t.matrix),p=m.transformPoint(t);
    const box={w:t.w,h:t.h,x:p.x,y:p.y,angle:Math.atan2(m.b,m.a)*180/Math.PI};
    for(const el of propBody.querySelectorAll("[data-frame]")){
      el.disabled=!!l?.lockPos||!!xform;
      if(el.tagName==="INPUT")el.value=+box[el.dataset.frame].toFixed(2);
    }
    for(const el of propBody.querySelectorAll("[data-char]")){
      const k=el.dataset.char,v=k==="leading"?t.leading:st[k];
      if(el.tagName==="BUTTON")el.setAttribute("aria-pressed",String(el.dataset.choice?v===el.dataset.choice:k==="weight"?Number(v===MIXED?0:v)>=700:v===true));
      else if(v===MIXED){
        el.value=el.type==="color"?t.color:"";el.placeholder="混合";el.title="混合样式";
      }else{el.value=v;el.title=""}
    }
    for(const b of propBody.querySelectorAll("[data-para]"))b.setAttribute("aria-pressed",String(b.dataset.para===t.align));
    $("ps-edit-type").textContent=textEdit?"完成编辑":"编辑文字";
    syncInspectorProps();
  }
  function applyProperty(k,v){
    if(xform)commitTransform();
    const l=activeLayer(),t=textEdit?.td||l?.textData;
    if(!t||editingMask)return;
    if(textEdit){applyStyleToTextEdit({[k]:v});return}
    if(k==="leading"||k==="align"||k==="warp"||k==="warpBend")t[k]=v;
    else applyRunsPatch(t,0,t.text.length,{[k]:v});
    drawTextToLayer(l,t);if(scrubbing)render();else changed("文字属性");
  }
  function editFrame(k,v){
    const l=activeLayer(),t=textEdit?.td||l?.textData;
    if(!t||l.lockPos||xform)return;
    if(k==="w"||k==="h"){
      t.mode="paragraph";t[k]=v;
    }else{
      const m=new DOMMatrix(t.matrix),p=m.transformPoint(t);
      const mid=m.transformPoint({x:t.x+t.w/2,y:t.y+t.h/2});
      let a=new DOMMatrix();
      if(k==="x"||k==="y")a=a.translate(k==="x"?v-p.x:0,k==="y"?v-p.y:0);
      else{
        a=a.translate(mid.x,mid.y);
        if(k==="angle")a=a.rotate(v-Math.atan2(m.b,m.a)*180/Math.PI);
        else a=a.scale(k==="flipX"?-1:1,k==="flipY"?-1:1);
        a=a.translate(-mid.x,-mid.y);
      }
      const b=a.multiply(m);t.matrix=[b.a,b.b,b.c,b.d,b.e,b.f];
    }
    if(textEdit){syncTextEditLive();syncProperties()}
    else{drawTextToLayer(l,t);if(scrubbing)render();else changed("调整文本框")}
  }
  function listText(kind){
    if(xform)commitTransform();
    const l=activeLayer(),t=textEdit?.td||l?.textData;
    if(!t)return;
    const lines=t.text.split("\n"),bullet=kind==="bullet";
    const clear=lines.every(x=>bullet?/^• /.test(x):/^\d+\. /.test(x));
    let pos=t.text.length;
    for(let i=lines.length-1;i>=0;i--){
      const start=pos-lines[i].length;
      const next=(clear?"":bullet?"• ":(i+1)+". ")+lines[i].replace(/^(?:•|\d+\.) /,"");
      spliceTextRuns(t,t.text,t.text.slice(0,start)+next+t.text.slice(pos),styleAt(t,start));
      pos=start-1;
    }
    if(textEdit){
      textEdit.textarea.value=t.text;textEdit.selStart=textEdit.selEnd=t.text.length;
      syncTextEditLive();syncTextToolbars();
    }else{drawTextToLayer(l,t);changed("项目符号和编号")}
  }
  let scrubbing=false;
  // 保留单击输入和数字微调按钮，横拖超过阈值才接管指针。
  document.addEventListener("pointerdown",e=>{
    const input=e.target.closest('.ps-app input[type="number"],.ps-modal input[type="number"]');
    if(!input||input.disabled||input.readOnly||e.button!==0||!e.isPrimary)return;
    if(e.pointerType==="mouse"&&input.getBoundingClientRect().right-e.clientX<15)return;
    const start=input.valueAsNumber||0,step=Number(input.step)||1;
    const min=input.min===""?-Infinity:Number(input.min),max=input.max===""?Infinity:Number(input.max);
    const controller=new AbortController(),opts={capture:true,signal:controller.signal};
    let moved=false;
    function move(ev){
      if(ev.pointerId!==e.pointerId)return;
      const dx=ev.clientX-e.clientX;
      if(!moved){
        if(Math.abs(dx)<4)return;
        if(!input.isConnected){controller.abort();return}
        moved=true;input.setPointerCapture(e.pointerId);input.classList.add("ps-scrubbing");
      }
      ev.preventDefault();
      const speed=e.shiftKey?10:e.altKey?0.2:1;
      const v=clamp(+(start+Math.round(dx*speed/3)*step).toFixed(6),min,max);
      if(v===input.valueAsNumber)return;
      input.value=v;
      input.dispatchEvent(new Event("input",{bubbles:true}));
      if(propBody.contains(input)){
        scrubbing=true;
        try{properties.onchange({target:input})}finally{scrubbing=false}
      }
    }
    function done(ev){
      if(ev.pointerId!=null&&ev.pointerId!==e.pointerId)return;
      controller.abort();
      if(!moved)return;
      input.classList.remove("ps-scrubbing");
      if(input.valueAsNumber!==start)input.dispatchEvent(new Event("change",{bubbles:true}));
      if(textEdit)textEdit.textarea.focus({preventScroll:true});
    }
    window.addEventListener("pointermove",move,opts);
    for(const name of ["pointerup","pointercancel","blur"])window.addEventListener(name,done,{...opts,capture:name!=="blur"});
  },true);
  properties.onchange=e=>{
    const el=e.target,{char,frame}=el.dataset;
    if(!char&&!frame)return;
    if(!el.value||!el.checkValidity()){syncProperties();return}
    const v=el.type==="number"?el.valueAsNumber:el.value;
    if(frame)editFrame(frame,v);else applyProperty(char,v);
  };
  properties.onkeydown=e=>{if(e.key==="Enter"&&e.target.type==="number")e.target.blur()};
  properties.onclick=e=>{
    const b=e.target.closest("button");if(!b)return;
    const {char,frame,para,list}=b.dataset,on=b.getAttribute("aria-pressed")==="true";
    if(b.dataset.jump){
      toggleDock("prop",true);
      const section=propBody.children[Number(b.dataset.jump)];section.open=true;
      propBody.scrollTop+=section.getBoundingClientRect().top-propBody.getBoundingClientRect().top;
    }
    if(char)applyProperty(char,b.dataset.choice?(on?"":b.dataset.choice):char==="weight"?(on?"400":"700"):!on);
    if(frame)editFrame(frame);
    if(para)applyProperty("align",para);
    if(list)listText(list);
    if(b.id==="ps-edit-type"){
      if(textEdit)commitTextEdit();
      else{const l=activeLayer();setTool("text");openTextEditor(0,0,0,0,l)}
    }
  };
  for(const panel of [properties,$("ps-palette")])panel.addEventListener("mousedown",e=>{
    if(textEdit&&e.target.closest("button"))e.preventDefault();
  });

  // The drawing workspace only changes the chrome and input routing.
  // Drawing workspace: keep a single document, selection, warp and history.
  // The floating bars call the same engine as the normal editor. Only their
  // input defaults and presentation differ.
  function inDrawing(){return !!drawingMode?.on()}
  function artInkConfig(key){
    const cfg={...brushes.current(key)};
    if(inDrawing()){
      cfg.size=artSize(cfg.size);
      const pref=drawingMode.prefs;
      if(pref.smooth>=0){cfg.smooth=pref.smooth;cfg.smoothing=!!cfg.smooth}
      cfg.motionFilter=Math.max(0,Math.min(100,Number(pref.filter)||0));
      cfg.motionExpr=Math.max(0,Math.min(100,Number(pref.filterExpr)||0));
      if(pref.curve!=="preset")cfg.curve=pref.curve;
      if(pref.pencilRoll!==false)cfg.twistRoll=true;
    }
    return cfg;
  }
  function artSize(n,max=500){
    return inDrawing()&&drawingMode.prefs.scale==="screen"?clamp(Math.round(n/zoom),1,max):n;
  }
  function artPick(kind,op="add",tolerance=24){
    if(xform)commitTransform();
    if(xform)return;
    toolOpts.selMode=op;
    toolOpts.feather=0;toolOpts.lassoMode="free";toolOpts.wandContiguous=true;toolOpts.wandAllLayers=false;
    toolOpts.tolerance=tolerance;
    if(kind==="ellipse"||kind==="rect")toolOpts.selShape=kind;
    setTool(kind==="auto"?"wand":kind==="freehand"?"lasso":"select");
  }
  function artTransform(mode="free",interp="bilinear",align=true){
    if(!xform){
      // A photograph opens as a locked background. Unlock position for
      // target collection only. Convert the background only on commit.
      if(!activeLayer()&&layers.length===1)selectRow(layers[0],false);
      const l=activeLayer(),background=l?.background&&l.lockPos&&!l.locked?l:null;
      if(background)background.lockPos=false;
      try{startTransform(true)}finally{if(background)background.lockPos=true}
      if(!xform)return false;
      xform.drawingBackground=background;
      xform.interp=interp;
      snapEnabled=align;
    }
    const deform=mode==="distort"||mode==="warp"?mode:"";
    if((xform.deform||"")!==deform)changeWarpMode(deform);
    if(!xform||(xform.deform||"")!==deform)return false;
    xform.lockRatio=mode==="uniform";
    drawOverlay();return true;
  }
  function artFitTransform(){
    if(!xform)return;
    const t=xform,box=getXformHandles().slice(0,8);
    if(warpChanged(t)){
      const map=warpMapping(t);box.length=0;
      for(let i=0;i<=48;i++){const r=i/48;box.push(map(r,0),map(r,1),map(0,r),map(1,r))}
    }
    const x=box.map(p=>p.x),y=box.map(p=>p.y);
    const a=Math.min(...x),b=Math.min(...y),w=Math.max(...x)-a,h=Math.max(...y)-b;
    if(!(w>0&&h>0))return;
    const k=clamp(Math.min(W/w,H/h),.01/Math.min(t.sx,t.sy),20/Math.max(t.sx,t.sy));
    saveWarpStep(t);
    t.cx=W/2+(t.cx-a-w/2)*k;t.cy=H/2+(t.cy-b-h/2)*k;
    t.sx*=k;t.sy*=k;smartLines=[];paintTransform();drawOverlay();
  }
  let artFeatherBase=null;
  function artFeather(amount,apply=false){
    if(!artFeatherBase){
      if(!selection?.mask)return;
      artFeatherBase={source:selection,doc:activeDocId};
    }
    if(artFeatherBase.doc!==activeDocId){artFeatherBase=null;return}
    const before=artFeatherBase.source,r=clamp(Math.round(amount)||0,0,100);
    if(!r)selection=before;
    else{
      const m=makeCanvas(W,H),ctx=m.getContext("2d");
      if(supportsCanvasFilter()){ctx.filter="blur("+r+"px)";ctx.drawImage(before.mask,0,0)}
      else ctx.drawImage(blurCanvasFallback(before.mask,r),0,0);
      selection=maskSelection(m)||before;
    }
    if(apply||amount==null){
      artFeatherBase=null;
      if(r&&selection!==before){lastSelection=selection.mask;pushHistory("羽化选区",null,true)}
    }
    drawOverlay();updateSelFloat();
  }
  function artFill(){
    const l=activeLayer();
    if(!selection?.mask||!l||l.isFolder||l.adjustment&&!editingMask)return false;
    if(l.locked||ancestorMatches(l,g=>g.locked||g.pixelLock)){toast("图层已锁定");return false}
    if(protectText())return false;
    const ctx=editingMask&&l.maskCtx||l.ctx;
    dropLayerSolid(l);
    const patch=makeCanvas(W,H),c=patch.getContext("2d");
    c.fillStyle=fgColor;c.fillRect(0,0,W,H);c.globalCompositeOperation="destination-in";c.drawImage(selection.mask,0,0);
    ctx.save();ctx.globalCompositeOperation=l.alphaLock&&!editingMask?"source-atop":"source-over";ctx.drawImage(patch,0,0);ctx.restore();
    patch.width=patch.height=1;render();renderLayerList();return true;
  }
  function artGeometry(key,value){
    if(action)return;
    if(key==="commit")commitTransform();
    if(key==="cancel")cancelTransform();
    if(key==="flipH"||key==="flipV")flipTransform(key==="flipH"?"h":"v");
    if(key==="rotate")rotateTransform(45);
    if(key==="fit")artFitTransform();
    if(key==="reset")resetTransform();
    if(key==="align"){snapEnabled=value;smartLines=[];drawOverlay()}
    if(key==="interpolation"&&xform){saveWarpStep(xform);xform.interp=value;paintTransform()}
    if(key==="invert")invertSelection();
    if(key==="copyLayer"&&selection?.mask)layerViaCopy();
    if(key==="clear")clearSelection();
    if(key==="fill"&&artFill())pushHistory("填充颜色");
    if(key==="save"&&selection?.mask){
      let n=1;const prefix=document.documentElement.lang==="en"?"Selection ":"选区 ";
      while(savedSelections.has(prefix+n))n++;
      savedSelections.set(prefix+n,cloneCanvas(selection.mask));
    }
    if(key==="deleteMask")savedSelections.delete(value);
    if(key==="load"){
      const c=savedSelections.get(value);if(!c)return;
      if(c.width!==W||c.height!==H){toast("选区尺寸与当前画布不匹配");return}
      commitSelFloat();selection=maskSelection(cloneCanvas(c));lastSelection=cloneCanvas(c);
      pushHistory("载入选区",null,true);drawOverlay();updateSelFloat();
    }
  }
  let artShade=null,artHatch=null;
  function shadeOutsideSelection(c){
    if(!selection?.mask||!inDrawing()){artShade=null;return}
    if(xform||!drawingMode.prefs.mask)return;
    const ratio=Math.min(1,1800/Math.max(W,H)),mw=Math.max(1,Math.round(W*ratio)),mh=Math.max(1,Math.round(H*ratio));
    const step=Math.max(4,Math.round(10*ratio/Math.max(.25,zoom)));
    if(!artHatch||artHatch.w!==mw||artHatch.h!==mh||artHatch.step!==step){
      const hatch=makeCanvas(mw,mh),ctx=hatch.getContext("2d");
      ctx.fillStyle="rgba(0,0,0,.38)";ctx.fillRect(0,0,mw,mh);
      ctx.beginPath();ctx.strokeStyle="#121212";ctx.lineWidth=Math.max(1,step/3);
      for(let x=-mh;x<mw;x+=step){ctx.moveTo(x,mh);ctx.lineTo(x+mh,0)}
      ctx.stroke();
      artHatch={w:mw,h:mh,step,canvas:hatch};
    }
    if(artShade?.mask!==selection.mask||artShade?.hatch!==artHatch){
      const mask=makeCanvas(mw,mh),ctx=mask.getContext("2d");
      ctx.drawImage(artHatch.canvas,0,0);
      ctx.globalCompositeOperation="destination-out";ctx.drawImage(selection.mask,0,0,mw,mh);
      artShade={mask:selection.mask,hatch:artHatch,canvas:mask};
    }
    c.save();c.globalAlpha=drawingMode.prefs.mask/100;c.drawImage(artShade.canvas,0,0,W,H);c.restore();
  }
  function artText(text,size,color){
    const w=Math.max(16,Math.round(W*.8)),h=Math.max(24,Math.round(H*.8));
    const td=migrateTextData({mode:"paragraph",text,x:Math.round(W*.1),y:Math.round(H*.1),w,h,
      font:toolOpts.textFont,weight:normalizeTextWeight(toolOpts.textFont,toolOpts.textWeight),italic:toolOpts.textItalic,
      size,align:"center",color,leading:toolOpts.textLeading,tracking:toolOpts.textTracking,direction:"horizontal"});
    const layer=createLayer(text.trim().slice(0,14),"transparent",{textData:td});
    insertLayer(layer);drawTextToLayer(layer,layer.textData);changed("添加文字图层");
  }
  // Draw a single page at document coordinates, including effects and mask.
  // Canvas visibility and layer metadata are never rewritten during playback.
  function artFrame(id,background=false){
    const c=makeCanvas(W,H),ctx=c.getContext("2d");
    const row=layers.find(l=>l.id===id);
    if(!row)throw Error("图层不存在");
    const paint=l=>{ctx.save();drawLayerWithFX(ctx,l,l.opacity/100,null);ctx.restore()};
    if(background&&layers[0]?.background&&layers[0].visible&&layers[0]!==row)paint(layers[0]);
    paint(row);return c;
  }
  function artView(){
    const l=activeLayer();
    return {
      id:activeDocId,width:W,height:H,history:histIdx,name:docName,fg:fgColor,light:psTheme==="light",
      layerId:l?.id,grid:gridConfig.show,canPaste:!!appClip?.canvas,selection:!!selection?.mask,
      transform:xform?(xform.deform||(xform.lockRatio?"uniform":"free")):"",interp:xform?.interp,
      align:snapEnabled,fonts:toolOpts.textFont,fontSize:toolOpts.textSize,
      tool,zoom,layerCount:layers.length,saved:savedSelections.size
    };
  }
  const artBridge={
    state:artView,revision:()=>history[histIdx],pick:artPick,transform:artTransform,command:artGeometry,feather:artFeather,
    saved:()=>[...savedSelections],toast,canvas:()=>display,frame:artFrame,redraw:()=>{paintView(true);drawOverlay()},
    frames:()=>layers.filter(l=>!l.isFolder&&!l.adjustment).map(l=>({id:l.id,name:l.name,visible:l.visible&&!hiddenParent(l),background:!!l.background})),
    selectFrame:id=>{const l=layers.find(l=>l.id===id);if(l)selectRow(l,false)},
    addFrame:()=>$("ps-layer-add").click(),
    copyFrame:()=>{copyLayers();changed("复制图层")},
    text:artText,insert:f=>loadImageFile(f,false),
    showGuide:()=>openGridDialog(),grid:v=>{gridConfig.show=v;drawOverlay()},
    toggleTheme:()=> $("ps-theme-btn").click(),
    size:k=>openSizeDialog(k),
    crop:(x,y,w,h)=>reframe(w,h,new DOMMatrix().translate(-x,-y),true,"裁剪画布"),
    flip:horizontal=>reframe(W,H,horizontal?new DOMMatrix([-1,0,0,1,W,0]):new DOMMatrix([1,0,0,-1,0,H]),true,horizontal?"水平翻转画布":"垂直翻转画布"),
    copy:all=>{
      if(!all)return copySelectionToClip();
      const prev=selection;selection=null;try{copySelectionToClip(true)}finally{selection=prev}
    },
    cut:()=>{
      if(activeLayer()?.locked||activeLayer()?.alphaLock||ancestorMatches(activeLayer()||{},l=>l.locked)){toast("图层已锁定");return}
      cutSelectionToClip();
    },
    paste:pasteFromAppClip,project:()=>serializeProject(),
    psd:()=>exportPSD({name:docName.replace(/\.[^.]*$/,""),trackName:false,silent:true}),
    openExport:()=>$("ps-export-btn").click(),focus:()=>canvasArea.focus({preventScroll:true}),
    update:()=>{drawOverlay();updateSelFloat();syncHistoryButtons()},
    brushBackup:()=>brushes.backup(),
    drawPen:()=>{brushCursor.style.display="none"}
  };
  drawingMode=createPsDrawingMode({
    art:artBridge,
    brushes,toast,drawRailTip,create:openNewDialog,hideCursor:()=>{brushCursor.style.display="none"},
    readOption:key=>toolOpts[key],
    writeOption:(key,value)=>{
      if(/^(pencil(Mode|AutoErase|Shape)|mixer(Hard|Mix|Wet))$/.test(key)){
        toolOpts[key]=value;
        const el=optsBar.querySelector('[data-opt="'+key+'"]');
        if(el){
          if(el.type==="checkbox")el.checked=value;
          else el.value=value;
          if(el.nextElementSibling?.tagName==="OUTPUT")el.nextElementSibling.textContent=value+"%";
        }
      }
    },
    get:()=>{
      const paintKey=["brush","eraser","pencil","mixer"].includes(tool)?tool:"brush";
      const layer=activeLayer();
      return {tool,docs:docs.length,name:docName,layer:layer?.name,layerId:layer?.id,zoom,canUndo:canStep(false),canRedo:canStep(true),
        size:toolOpts[paintKey+"Size"],opacity:toolOpts[paintKey+(paintKey==="mixer"?"Flow":"Opacity")],
        min:paintKey==="mixer"?4:1,max:paintKey==="pencil"?128:paintKey==="mixer"?200:500,view:{zoom,panX,panY},
        fg:fgColor,hue,sat,value:valueV,chips:customColors,mirror:SYM_LABELS[symMode]};
    },
    prepare:()=>{
      if(action||xform||textEdit||polygon?.points?.length||penPath?.points?.length){
        toast("请先完成或取消当前编辑，再进入绘画模式");return null;
      }
      closeMenus();closeToolFlyouts();brushes.close();
      const prev={tool,showRulers,lastBrushTool,pickBG,layerPanelTab,side:sideEl.classList.contains("is-open"),
        tab:sideEl.dataset.mobileTab,collapsed:$("ps-bottom-body").hidden,imm:app.classList.contains("is-immersive"),
        oldWidth:canvasArea.clientWidth,oldHeight:canvasArea.clientHeight,panX,panY,zoom,viewManual,id:activeDocId,eraserType:toolOpts.eraserType,
        snapEnabled,select:Object.fromEntries(["selMode","feather","selShape","lassoMode","wandContiguous","wandAllLayers","tolerance"].map(k=>[k,toolOpts[k]])),
        crop:cropRect?{...cropRect}:null,angle:cropAngle};
      app.classList.remove("is-immersive");sideEl.classList.remove("is-open");
      setMobileMenu(false);showRulers=false;spaceDown=false;
      return prev;
    },
    layout:prev=>{
      if(prev.viewManual){
        panX=prev.panX+(canvasArea.clientWidth-prev.oldWidth)/2;panY=prev.panY+(canvasArea.clientHeight-prev.oldHeight)/2;
        applyView();
      }else fitView();
    },
    restore:prev=>{
      app.classList.toggle("is-immersive",prev.imm);
      showRulers=prev.showRulers;pickBG=prev.pickBG;spaceDown=false;
      showLayerTab(prev.layerPanelTab);toggleDock("layers",!prev.collapsed);
      setMobileSideTab(prev.tab);sideEl.classList.toggle("is-open",prev.side);
      toolOpts.eraserType=prev.eraserType;Object.assign(toolOpts,prev.select);snapEnabled=prev.snapEnabled;artShade=null;artFeatherBase=null;
      if(docs.length){
        setTool(prev.tool);lastBrushTool=prev.lastBrushTool;syncToolGroups();
        if(prev.id===activeDocId){
          if(prev.tool==="crop"&&prev.crop){cropRect=prev.crop;cropAngle=prev.angle;renderToolOpts()}
          viewManual=prev.viewManual;zoom=prev.zoom;panX=prev.panX;panY=prev.panY;
          if(viewManual){
            panX+=(canvasArea.clientWidth-prev.oldWidth)/2;panY+=(canvasArea.clientHeight-prev.oldHeight)/2;
            applyView();
          }else fitView();
        }else fitView();
      }
      renderLayerList();syncSwatches();scheduleHScrollCues();
    },
    tool:k=>{if(k==="eraser")toolOpts.eraserType="brush";setTool(k)},
    change:(k,n)=>{
      const which=["pencil","mixer","eraser"].includes(tool)?tool:"brush",field=k==="size"?"Size":which==="mixer"?"Flow":"Opacity";
      if(which==="mixer"&&k==="size")n=Math.max(4,n);
      toolOpts[which+field]=n;
      if(["brush","eraser"].includes(which))brushes.readBar(which+field);
    },
    foreground:()=>{pickBG=false;syncPalette()},
    setColor:hex=>{pickBG=false;useColor(hex)},
    hsv:(h,s,v)=>{pickBG=false;hue=h;sat=s;valueV=v;sendHSV()},
    keep:()=>{$("ps-save-chip").click()},
    swap:()=>{$("ps-swap-colors").click()},
    step:redo=>{if(canStep(redo)){if(redo)redoStep();else undoStep()}},
    add:()=>$("ps-layer-add").click(),
    export:()=>$("ps-export-btn").click(),
    layers:()=>{showLayerTab("layers");setMobileSideTab("layers");renderLayerList()},
    selectLayer:l=>{if(layers.includes(l))selectRow(l,false)},
    openFilters:btn=>openMenuKey==="filter"?closeMenus():openTopMenu("filter",btn),
    gallery:()=>({
      open:docs.map(d=>({id:d.id,name:d.id===activeDocId?docName:d.docName,w:d.W,h:d.H,active:d.id===activeDocId})),
      recent:recentItems.map(({id,name,w,h,thumb})=>({id,name,w,h,thumb}))
    }),
    chooseDoc:async(id,recent)=>{
      if(recent)await openRecentItem(id);else switchDoc(id);
      if(docs.length&&!drawingMode.on())drawingMode.enter();
    },
    fit:fitView,refit:()=>{if(!viewManual)fitView()},one:()=>setZoom(1),
    mirror:()=>{symMode=SYM_MODES[(SYM_MODES.indexOf(symMode)+1)%SYM_MODES.length];renderToolOpts();drawOverlay()},
    pan:(anchor,cx,cy,dist)=>{
      const vr=canvasArea.getBoundingClientRect(),start=anchor.view;
      zoom=clamp(start.zoom*dist/anchor.d,.005,64);viewManual=true;
      panX=cx-vr.left-(anchor.x-vr.left-start.panX)*zoom/start.zoom;
      panY=cy-vr.top-(anchor.y-vr.top-start.panY)*zoom/start.zoom;applyView();
    },
    cancel:()=>{for(const [id,pos] of pointers)cancelCanvasPointer({pointerId:id,clientX:pos.x,clientY:pos.y})}
  });
  drawingMode.bind();
  let photoStudio=null;
  function openStudio(demo=false){
    closeMenus();
    if(drawingMode.on())drawingMode.exit();
    if(xform)commitTransform();
    commitTextEdit();
    commitSelFloat();
    if(!photoStudio)photoStudio=createPsStudio({
      draw:()=>drawingMode.enter(),
      hasDoc:()=>!!docs.length,
      snapshot:()=>{
        if(!docs.length)return null;
        const canvas=makeCanvas(W,H);
        paintLayerStack(canvas.getContext("2d"));
        return {canvas,name:docName.replace(/\.[^.]+$/,"")+".png"};
      },
      retouch:(canvas,item)=>importBitmap({name:item.name.replace(/\.[^.]+$/,"")+"-edit.png",type:"image/png"},canvas,true,item.meta)
    });
    photoStudio.open(demo);
  }
  $("ps-home-studio").onclick=()=>openStudio();
  if(location.hash==="#photo"||location.hash==="#photo-demo"||$("ps-app").dataset.openStudio)
    requestAnimationFrame(()=>openStudio(location.hash==="#photo-demo"||$("ps-app").dataset.openStudio==="demo"));
  // 默认进入空启动屏（仅提供新建与打开，不默认创建空白项目）
  $("ps-snap-new").onclick=()=>{if(!docs.length)return;snapshots.push(snapCapture("快照 "+(snapshots.length+1)));updateHistoryUI();toast("已新建快照，可在「历史」面板点击恢复")};
  $("ps-snap-doc").onclick=snapToNewDoc;
  $("ps-tools-toggle").onclick=()=>applyToolsExpanded(!toolsExpanded,true);
  applyToolsExpanded(toolsExpanded,false);
  setupToolGroups();
  syncEmptyState();
  setTool("brush");
  if(toolOpts.textFont===DEFAULT_TEXT_FONT)scheduleDefaultFontPreload(350);
  window.addEventListener("online",()=>{if(toolOpts.textFont===DEFAULT_TEXT_FONT&&builtinFontNeedsDownload(DEFAULT_TEXT_FONT,"400"))preloadDefaultFont()});
  renderDocTabs();
  renderLayerList();
  let viewportResizeTimer=0,skipResizeFit=0;
  function syncVisibleViewport(){
    const vv=window.visualViewport;
    if(!vv)return;
    refreshViewRect();
    if(!isCoarse())return;
    // 键盘弹出时保持整页高度，否则输入区域会被压扁、失焦。
    if(textEdit||document.activeElement?.matches?.("textarea,input,select"))return;
    document.documentElement.style.setProperty("--ps-vv-height",vv.height+"px");
    document.documentElement.style.setProperty("--ps-vv-top",Math.max(0,vv.offsetTop)+"px");
  }
  syncVisibleViewport();
  window.visualViewport?.addEventListener("resize",syncVisibleViewport);
  window.visualViewport?.addEventListener("scroll",syncVisibleViewport);
  function handleViewportResize(){
    refreshViewRect();
    if(!docs.length)return;
    if(performance.now()<skipResizeFit){
      clearTimeout(viewportResizeTimer);viewportResizeTimer=setTimeout(handleViewportResize,skipResizeFit-performance.now()+20);return;
    }
    // 软键盘弹出/收起只影响可视区域，不应重算缩放，否则输入框会失焦、画面会跳。
    if(textEdit||document.activeElement?.matches?.("textarea,input,select")){
      clearTimeout(viewportResizeTimer);
      positionTextFloat();if(textEdit)positionTextEditor();return;
    }
    clearTimeout(viewportResizeTimer);
    viewportResizeTimer=setTimeout(()=>{
      if(!docs.length)return;
      const vr=canvasArea.getBoundingClientRect();if(!vr.width||!vr.height)return;
      if(viewManual){
        // 旋转/窗口变化时保留用户当前缩放比例，只把画布重新居中。
        panX=(vr.width-W*zoom)/2;panY=(vr.height-H*zoom)/2;applyView();
      }else fitView();
      if(textEdit)positionTextEditor();positionTextFloat();
    },isCoarse()?120:60);
  }
  window.addEventListener("resize",handleViewportResize);
  window.addEventListener("orientationchange",handleViewportResize);
  window.visualViewport?.addEventListener("resize",()=>{if(textEdit){positionTextEditor();positionTextFloat()}});
  if(typeof ResizeObserver!=="undefined"){try{
    new ResizeObserver(()=>{refreshViewRect();if(docs.length)paintView(true)}).observe(canvasArea);
  }catch{}}
})();


