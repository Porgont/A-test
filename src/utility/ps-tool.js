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
  let textMorePop=null,textMoreKind="",textMoreAnchor=null;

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
    brushSize:18,brushHard:75,brushOpacity:100,brushFlow:100,brushSmooth:0,brushSpacing:18,brushShape:"round",brushMode:"source-over",brushPreset:"soft-round",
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
          toolOpts.shapeType=st;setTool("shape");renderToolOpts();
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
    histSteps:50,reduceMotion:false,lowMem:false,fastGrid:true,lazyThumbs:false};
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
    if(!l.shapeData){toast("高斯模糊快捷按钮仅支持形状图层");return false}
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
    let nl=layers[idx+1];
    if(nl&&nl.clipped&&nl._glassBlurOf===l.id){
      nl.ctx.clearRect(0,0,W,H);nl.ctx.drawImage(copy,0,0);
      focusLayers([l]);histChangedIds=new Set([nl.id]);changed("更新高斯模糊副本");
      toast("已更新剪贴的高斯模糊副本");return nl;
    }
    nl=createLayer("高斯模糊副本","transparent");
    nl._glassBlurOf=l.id;
    nl.ctx.clearRect(0,0,W,H);nl.ctx.drawImage(copy,0,0);
    nl.clipped=true;nl.folderId=l.folderId||0;nl.opacity=l.opacity??100;
    let pos=idx+1;
    while(pos<layers.length&&layers[pos].clipped&&(layers[pos].folderId||0)===(l.folderId||0))pos++;
    layers.splice(pos,0,nl);
    focusLayers([l]);histChangedIds=new Set([nl.id]);changed("高斯模糊 · 剪贴副本");
    toast("已生成剪贴的高斯模糊副本（不加染色/描边/投影，移动形状即可带动毛玻璃区域）");
    return nl;
  }
  function glassBelowSnapshot(idx){
    const c=makeCanvas(W,H),xc=c.getContext("2d");
    const hidden=new Set(layers.filter(l=>l.isFolder&&!l.visible).map(l=>l.id));
    let base=null;
    for(let i=0;i<idx;i++){
      const l=layers[i];
      if(!l.clipped)base=null;
      if(l.isFolder||!l.visible||l.opacity<=0||hidden.has(l.folderId))continue;
      if(l.clipped&&(!base||base.folderId!==l.folderId))continue;
      if(l.adjustment)continue;
      const op=l.opacity*(parent(l)?.opacity??100)/10000;
      if(!l.clipped&&l.fx?.backdropBlur?.on){const b=cloneCanvas(xc.canvas);backdropBlurLayer(l,b,op,xc)}
      if(!l.clipped)base=l;
      drawLayerWithFX(xc,l,op,l.clipped?base:null);
    }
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
    nl.clipped=true;nl.folderId=l.folderId||0;nl.opacity=l.opacity??100;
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
  function matrixToArray(m){return [m.a,m.b,m.c,m.d,m.e,m.f]}
  function matrixFromArray(a){return new DOMMatrix(Array.isArray(a)&&a.length===6?a:[1,0,0,1,0,0])}
  function smartStateMeta(l){
    if(!l?.smart)return null;
    return {
      sourceId:l.smart.sourceId,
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
    let c=cloneCanvas(base),img=c.getContext("2d").getImageData(0,0,c.width,c.height);
    for(const f of filters){
      if(!FILTER_DEFS[f.kind])continue;
      const out=filterImageData(f.kind,{...f.params,_seed:(f.seed||1)+(f.preview?Math.random()*1000:0)},c.width,c.height,img.data);
      img=new ImageData(out,c.width,c.height);
      if(f.preview)break;
    }
    c.getContext("2d").putImageData(img,0,0);
    return c;
  }
  function renderSmartLayer(l){
    if(!l?.smart?.source)return;
    const source=smartRenderedSource(l),m=matrixFromArray(l.smart.matrix);
    const sw=source._targetW||source.width,sh=source._targetH||source.height;
    const c=makeCanvas(W,H),ctx=c.getContext("2d");
    ctx.setTransform(m.a,m.b,m.c,m.d,m.e,m.f);
    applyInterp(ctx);
    ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality="high";
    ctx.drawImage(source,0,0,sw,sh);
    l.canvas=c;l.ctx=ctx;
    if(l.backing?.canvas){
      const bc=l.backing.canvas.getContext("2d");
      bc.clearRect(0,0,l.backing.canvas.width,l.backing.canvas.height);
      bc.save();bc.translate(-l.backing.x,-l.backing.y);
      bc.setTransform(m.a,m.b,m.c,m.d,m.e,m.f);applyInterp(bc);
      bc.imageSmoothingEnabled=true;bc.imageSmoothingQuality="high";
      bc.drawImage(source,0,0,sw,sh);bc.restore();
    }
  }
  function hexToRgb(hex){const h=(hex||"#000000").replace("#","");return [parseInt(h.slice(0,2),16)||0,parseInt(h.slice(2,4),16)||0,parseInt(h.slice(4,6),16)||0]}
  function rgbToHex(r,g,b){return "#"+[r,g,b].map(x=>clamp(Math.round(x),0,255).toString(16).padStart(2,"0")).join("")}
  function rgbaStr(hex,op){const [r,g,b]=hexToRgb(hex);return `rgba(${r},${g},${b},${clamp(op,0,100)/100})`}

  /* ---------- 图层模型 ---------- */
  function createLayer(name,fill,opts){
    const canvas=makeCanvas(W,H),ctx=canvas.getContext("2d");
    const solid=!!fill&&fill!=="transparent";
    if(solid){ctx.fillStyle=fill;ctx.fillRect(0,0,W,H)}
    return Object.assign({
      id:layerSeq++,name:name||("图层 "+layerSeq),canvas,ctx,mask:null,maskCtx:null,
      visible:true,opacity:100,blend:"source-over",fx:defaultFX(),
      isFolder:false,folded:false,folderId:0,textData:null,background:false,
      _solid:solid,_solidBox:solid?{x:0,y:0,w:W,h:H}:null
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
  const parent=l=>l&&layers.find(g=>g.isFolder&&g.id===l.folderId);
  const targets=()=>layers.filter(l=>!l.isFolder&&(chosen(l)||parent(l)&&chosen(parent(l))));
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
    const list=extend?layers.filter(chosen):[];
    if(l&&!list.includes(l))list.push(l);else if(l)list.splice(list.indexOf(l),1);
    focusLayers(list);syncLayerControls();syncFXQuickPane();drawOverlay();renderToolOpts();
  }
  function insertLayer(l){
    const cur=activeLayer();
    if(!cur){layers.push(l);focusLayers([l]);return}
    l.folderId=cur.isFolder?cur.id:cur.folderId;
    if(cur.isFolder)cur.folded=false;
    layers.splice(activeIdx+(cur.isFolder?0:1),0,l);focusLayers([l]);
  }
  function copyLayers(opts={}){
    const linkedSmart=opts.linkedSmart===true;
    const customName=(opts.name||"").trim(),active=activeLayer();
    const originals=layers.filter(chosen),members=targets(),copies=new Map();
    for(const l of layers.filter(l=>chosen(l)||members.includes(l))){
      const canvas=cloneCanvas(l.canvas),mask=cloneCanvas(l.mask);
      const smart=l.smart?(linkedSmart?{
        ...l.smart,
        matrix:[...l.smart.matrix],
        source:l.smart.source,
        version:l.smart.version||1
      }:null):null;
      const copy={...l,id:layerSeq++,name:customName&&l===active?customName:(l.name+" 副本"),canvas,ctx:canvas.getContext("2d"),mask,maskCtx:mask?.getContext("2d"),fx:cloneFX(l.fx),textData:l.textData&&{...l.textData},shapeData:cloneShapeData(l.shapeData),smart,background:false,...(l.background?{lockPos:false,alphaLock:false}:{})};
      if(smart)renderSmartLayer(copy);
      copies.set(l,copy);
    }
    for(const [l,c] of copies){
      if(copies.has(parent(l))){c.folderId=copies.get(parent(l)).id;continue}
      const kids=l.isFolder?[...copies.values()].filter(x=>x.folderId===c.id):[];
      layers.splice(layers.indexOf(l)+1,0,...kids,c);
    }
    focusLayers(originals.map(l=>copies.get(l)));renderLayerList();
    return [...copies.values()];
  }
  function extraState(l){
    return {alphaLock:!!l.alphaLock,lockPos:!!l.lockPos,background:!!l.background,colorTag:l.colorTag||"",clipped:!!l.clipped,adjustment:l.adjustment,backing:l.backing,shapeData:l.shapeData?cloneShapeData(l.shapeData):null,smart:smartStateMeta(l),_glassBlurOf:l._glassBlurOf||null};
  }
  /* ---------- 空启动屏 & 多文档标签隔离管理 ---------- */
  const docTabsEl=$("ps-doc-tabs"),emptyHomeEl=$("ps-empty-home");
  let docs=[],activeDocId=0,docSeq=1;
  function syncEmptyState(){
    syncProperties();
    const empty=docs.length===0;
    app.classList.toggle("is-empty",empty);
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
  async function saveRecentSnapshot(name){
    if(!name||!docs.length)return;
    try{commitTransform();commitTextEdit()}catch{}
    const old=recentItems.find(x=>x.name===name);
    const id=old?.id||("r"+Date.now().toString(36)+Math.random().toString(36).slice(2,6));
    let thumb="";
    try{
      const c=document.createElement("canvas");c.width=240;c.height=180;const x=c.getContext("2d");
      const aw=display.width||W,ah=display.height||H,s=Math.min(240/aw,180/ah);
      if(aw>0&&ah>0){x.imageSmoothingEnabled=true;x.imageSmoothingQuality="high";x.drawImage(display,(240-aw*s)/2,(180-ah*s)/2,aw*s,ah*s);thumb=c.toDataURL("image/png")}
    }catch{}
    const ext=(String(name).match(/\.([^.]+)$/)||[])[1]||"";
    const meta={id,name:String(name),w:W,h:H,time:Date.now(),kind:ext?ext.toUpperCase():"工程",thumb};
    recentItems=[meta,...recentItems.filter(x=>x.name!==name&&x.id!==id)].slice(0,8);
    for(let n=recentItems.length;n>=1;n--){
      try{localStorage.setItem(RECENT_ITEMS_KEY,JSON.stringify(recentItems.slice(0,n)));if(n<recentItems.length)recentItems=recentItems.slice(0,n);break}catch{}
    }
    renderRecentHome();
    try{
      const proj=serializeProject();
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
    activeIdx=initLayers?-1:layers.length-1;multi=new Set();editingMask=false;layerFilter=null;
    {const fb=$("ps-layer-filter-btn");if(fb){fb.classList.remove("is-on");fb.title="筛选图层";fb.setAttribute("aria-label","筛选图层")}}
    history=[];histIdx=-1;selection=null;lastSelection=null;selFloatBuf=null;savedSelections.clear();guides=[];
    snapshots=[];paths=[];activePathIdx=-1;penPath=null;histSourceIdx=0;
    const doc={id,W,H,docName,dirty,layers,activeIdx,multi,editingMask,history,histIdx,selection,lastSelection,savedSelections:new Map(),guides:[],zoom:1,panX:40,panY:30,layerSeq,snapshots,paths:[],psdResRaw:null};
    psdImageResourcesRaw=null;
    docs.push(doc);activeDocId=id;
    syncEmptyState();
    syncCanvasSize();if(useOpenZoom)applyOpenZoom();else fitView();render();renderLayerList();syncFXQuickPane();pushHistory("新建文档");dirty=false;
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
      selMask:f?null:selection?cloneCanvas(maskOf(selection)):null,
      layers:layers.map(l=>({
        id:l.id,name:l.name,visible:l.visible,opacity:l.opacity,blend:l.blend,...extraState(l),
        solid:!!l._solid,solidBox:l._solidBox?{...l._solidBox}:null,shapeClipped:!!l._shapeClipped,
        fx:cloneFX(l.fx),isFolder:l.isFolder,folded:l.folded,folderId:l.folderId,
        textData:l.textData?cloneTextData(l.textData):null,
        canvas:(l.isFolder||l.adjustment)?null:f?.layer===l&&!f.editingMask?f.baseCanvas:
          (prior.get(l.id)?.canvas&&previous.floating?.layerId!==l.id?prior.get(l.id).canvas:
            (shared.has(l.id)&&!changedIds.has(l.id)&&!previous.floating?shared.get(l.id).canvas:cloneCanvas(l.canvas))),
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
      const canvas=l.canvas?cloneCanvas(l.canvas):makeCanvas(W,H),mask=cloneCanvas(l.mask);
      const restored={
        id:l.id,name:l.name,visible:l.visible,opacity:l.opacity,blend:l.blend,...extraState(l),
        _solid:!!l.solid,_solidBox:l.solidBox?{...l.solidBox}:null,_shapeClipped:!!l.shapeClipped,
        backing:l.backing?{x:l.backing.x,y:l.backing.y,canvas:cloneCanvas(l.backing.canvas),mask:cloneCanvas(l.backing.mask)}:null,
        fx:cloneFX(l.fx),isFolder:l.isFolder,folded:l.folded,folderId:l.folderId,
        textData:l.textData?cloneTextData(l.textData):null,
        canvas,ctx:canvas.getContext("2d"),mask,maskCtx:mask?mask.getContext("2d"):null
      };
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
    syncCanvasSize();render();renderLayerList();syncFXQuickPane();updateHistoryUI();updateDocTab();updateSelFloat();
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
        canvas:(l.isFolder||l.adjustment)?null:cloneCanvas(l.canvas),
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
      const canvas=l.canvas?cloneCanvas(l.canvas):makeCanvas(W,H),mask=cloneCanvas(l.mask);
      const restored={id:l.id,name:l.name,visible:l.visible,opacity:l.opacity,blend:l.blend,...extraState(l),
        _solid:!!l.solid,_solidBox:l.solidBox?{...l.solidBox}:null,_shapeClipped:!!l.shapeClipped,
        backing:l.backing?{x:l.backing.x,y:l.backing.y,canvas:cloneCanvas(l.backing.canvas),mask:cloneCanvas(l.backing.mask)}:null,
        fx:cloneFX(l.fx),isFolder:l.isFolder,folded:l.folded,folderId:l.folderId,
        textData:l.textData?cloneTextData(l.textData):null,canvas,ctx:canvas.getContext("2d"),mask,maskCtx:mask?mask.getContext("2d"):null};
      if(restored.smart){
        const source=smartSourceMap.get(restored.smart.sourceId);
        if(source)restored.smart={...restored.smart,source};
        else restored.smart=null;
      }
      return restored;
    });
    activeIdx=clamp(snap.activeIdx,-1,layers.length-1);
    syncCanvasSize();render();renderLayerList();syncFXQuickPane();updateHistoryUI();updateDocTab();updateSelFloat();
  }
  function updateHistoryUI(){
    $("ps-undo-btn").disabled=histIdx<=0;
    $("ps-redo-btn").disabled=histIdx>=history.length-1;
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
    display.width=W;display.height=H;overlay.width=W;overlay.height=H;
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
    const vr=canvasArea.getBoundingClientRect();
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
      if(zoom>=1){viewCtx.imageSmoothingEnabled=false}
      else{viewCtx.imageSmoothingEnabled=true;viewCtx.imageSmoothingQuality="high"}
      const sx=(dx0-px)/zoom,sy=(dy0-py)/zoom,sw=(dx1-dx0)/zoom,sh=(dy1-dy0)/zoom;
      const kx=outW/vw,ky=outH/vh;
      viewCtx.drawImage(display,sx,sy,sw,sh,dx0*kx,dy0*ky,(dx1-dx0)*kx,(dy1-dy0)*ky);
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
    const vr=canvasArea.getBoundingClientRect();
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
    if(zoom>=1)viewCtx.imageSmoothingEnabled=false;else{viewCtx.imageSmoothingEnabled=true;viewCtx.imageSmoothingQuality="high"}
    viewCtx.drawImage(display,docX0,docY0,docW,docH,sx0,sy0,sx1-sx0,sy1-sy0);
  }
  function applyView(){
    const b=viewBounds();
    panX=clamp(panX,b.minX,b.maxX);
    panY=clamp(panY,b.minY,b.maxY);
    sizePreview();
    paintView();
    stageWrap.style.transform=`translate3d(${Math.round(panX)}px,${Math.round(panY)}px,0)`;
    if(shownZoom!==zoom){shownZoom=zoom;zoomRead.textContent=Math.round(zoom*100)+"%";updateDocTab()}
    drawRulers();
    syncScrollbars();
    updateSelFloat();
    if(textEdit)positionTextEditor();
    drawOverlay();
  }
  const isCoarse=()=>matchMedia("(pointer:coarse)").matches;
  if(isCoarse()){const vpMeta=document.querySelector('meta[name=viewport]');if(vpMeta)vpMeta.content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover"}
  function fitView(){
    const vr=canvasArea.getBoundingClientRect();
    if(!vr.width||!vr.height)return;
    const pad=vr.width<600?12:36;
    const fit=Math.min((vr.width-pad*2)/W,(vr.height-pad*2)/H);
    zoom=clamp(Math.max(W,H)<=256&&fit>=1?Math.floor(fit):Math.min(fit,isCoarse()?2:1.5),0.08,64);
    panX=(vr.width-W*zoom)/2;panY=(vr.height-H*zoom)/2;
    viewManual=false;
    applyView();
  }
  let viewManual=false,shownZoom=-1;
  function setZoom(next,cx,cy){
    const vr=canvasArea.getBoundingClientRect();
    const mx=cx!==undefined?cx-vr.left:vr.width/2,my=cy!==undefined?cy-vr.top:vr.height/2;
    const prev=zoom;zoom=clamp(next,0.08,64);viewManual=true;
    panX=mx-(mx-panX)*(zoom/prev);panY=my-(my-panY)*(zoom/prev);
    applyView();
  }
  function clientToCanvas(cx,cy){
    const vr=canvasArea.getBoundingClientRect();
    return {x:(cx-vr.left-panX)/zoom,y:(cy-vr.top-panY)/zoom};
  }
  function updateHud(x,y){
    const selTxt=selection?` · 选区${selection.inverted?"(反选)":""}`:"";
    const maskTxt=editingMask?" · [编辑蒙版]":"";
    hud.textContent=`${W} × ${H} · X ${Math.round(x)}, Y ${Math.round(y)}${selTxt}${maskTxt}`;
  }

  let scratchA=makeCanvas(1,1),scratchB=makeCanvas(1,1),scratchC=makeCanvas(1,1),clipScratch=makeCanvas(1,1);
  function ensureClipScratch(w,h){
    w=Math.max(1,Math.ceil(w));h=Math.max(1,Math.ceil(h));
    if(clipScratch.width<w||clipScratch.height<h){clipScratch.width=Math.max(w,clipScratch.width);clipScratch.height=Math.max(h,clipScratch.height)}
    return clipScratch;
  }
  function clippedBaseBounds(base){
    if(!base)return null;
    if(base.textData)return textBoxBounds(base.textData);
    if(base.shapeData)return shapeBounds(base.shapeData);
    if(base._solid&&!base.mask)return solidLayerBounds(base);
    return cachedAlphaBounds(base.canvas);
  }
  function ensureScratch(){
    if(scratchA.width!==W||scratchA.height!==H){scratchA.width=W;scratchA.height=H;scratchB.width=W;scratchB.height=H;scratchC.width=W;scratchC.height=H}
  }

  function renderLayerComposite(l){
    ensureScratch();
    const sctx=scratchA.getContext("2d"),bctx=scratchB.getContext("2d"),cctx=scratchC.getContext("2d");
    sctx.clearRect(0,0,W,H);
    // 1. 绘制原图（颜色叠加/渐变叠加在 Photoshop 中会“替换”图层填充颜色，而不是叠在原图上）：
    // 直接叠在原图上会让抗锯齿边缘 alpha 叠加成 a+a(1-a) 并透出底图原色，看起来像凭空多了一圈描边（如青色文字底的渐变叠加）。
    const fx=l.fx||defaultFX();
    const fillAlpha=clamp(fx.fillOpacity??100,0,100)/100;
    const hasCO=!!fx.colorOverlay?.on,hasGO=!!fx.gradOverlay?.on;
    if(hasCO||hasGO){
      bctx.clearRect(0,0,W,H);
      bctx.drawImage(l.canvas,0,0);
      if(hasCO){
        bctx.globalCompositeOperation="source-in";
        bctx.fillStyle=rgbaStr(fx.colorOverlay.color,fx.colorOverlay.opacity);
        bctx.fillRect(0,0,W,H);
        bctx.globalCompositeOperation="source-over";
      }
      if(hasGO){
        cctx.clearRect(0,0,W,H);
        cctx.drawImage(l.canvas,0,0);
        cctx.globalCompositeOperation="source-in";
        const go=fx.gradOverlay,rad=(go.angle??135)*Math.PI/180,sc=clamp(go.scale??100,10,200)/100;
        // 与 Photoshop 一致：勾选「与图层对齐」时渐变按图层内容范围铺满，而不是按整幅画布；支持偏移与缩放
        let gx=W/2,gy=H/2,ghw=W/2,ghh=H/2;
        if(go.align!==false){
          const bb=cachedAlphaBounds(l.canvas);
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
        cctx.fillStyle=gr;cctx.fillRect(0,0,W,H);
        cctx.globalCompositeOperation="source-over";
        bctx.drawImage(scratchC,0,0);
        // 渐变半透明时叠加会抬高抗锯齿边缘 alpha，这里按原图层 alpha 重新裁一次，保证边缘透明度与 Photoshop 一致
        bctx.globalCompositeOperation="destination-in";bctx.drawImage(l.canvas,0,0);
        bctx.globalCompositeOperation="source-over";
      }
      sctx.save();sctx.globalAlpha=fillAlpha;sctx.drawImage(scratchB,0,0);sctx.restore();
    }else{
      sctx.save();sctx.globalAlpha=fillAlpha;sctx.drawImage(l.canvas,0,0);sctx.restore();
    }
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
          if(l.mask||hasAnyFX(l.fx)||(l.fx?.fillOpacity??100)<100||!l.canvas||l.canvas.width!==W||l.canvas.height!==H){safe=false;break}
          base=l;
        }
      }
      if(!safe)dr=null;
    }
    if(dr)dctx.clearRect(dr.x,dr.y,dr.w,dr.h);
    else dctx.clearRect(0,0,W,H);
    let base=null;
    for(const l of layers){
      if(!l.clipped)base=null;
      if(l.isFolder||!l.visible||l.opacity<=0||hiddenFolders.has(l.folderId))continue;
      if(l.clipped&&(!base||base.folderId!==l.folderId))continue;
      const opacity=l.opacity*(parent(l)?.opacity??100)/10000;
      if(l.adjustment){applyTone(l,opacity,l.clipped?base:null);continue}
      if(!l.clipped&&l.fx?.backdropBlur?.on){
        const below=cloneCanvas(dctx.canvas);backdropBlurLayer(l,below,opacity,dctx);
      }
      if(!l.clipped)base=l;
      // 无样式、无蒙版、非剪贴的普通图层：增量重绘时只拷贝脏区，避免整幅 17MP 位图重复搬运；
      // 直接画子矩形即可，无需在整幅画布上 save/clip/restore（那会触发昂贵的整幅同步）。
      if(dr&&!l.clipped&&!l.mask&&!hasAnyFX(l.fx)&&(l.fx?.fillOpacity??100)>=100&&l.canvas?.width===W&&l.canvas?.height===H){
        const blend=l.blend||"source-over";
        if(opacity===1&&(blend==="source-over"||blend==="normal"))dctx.drawImage(l.canvas,dr.x,dr.y,dr.w,dr.h,dr.x,dr.y,dr.w,dr.h);
        else{
          dctx.save();dctx.globalAlpha=opacity;dctx.globalCompositeOperation=blend;
          dctx.drawImage(l.canvas,dr.x,dr.y,dr.w,dr.h,dr.x,dr.y,dr.w,dr.h);
          dctx.restore();
        }
        continue;
      }
      drawLayerWithFX(dctx,l,opacity,l.clipped?base:null);
    }
    if(action?.type!=="move"&&action?.type!=="move-sel-pixels")updateActiveThumb();
    if(layerPanelTab==="channels"&&!$("ps-pane-channels")?.hidden)scheduleChannelUpdate();
    drawOverlay();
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
  function maskSelection(mask){
    const pixels=mask.getContext("2d").getImageData(0,0,W,H).data;
    let peak=0;
    for(let i=3;i<pixels.length;i+=4)peak=Math.max(peak,pixels[i]);
    if(!peak)return null;
    const path=new Path2D(),edge=Math.min(128,peak);
    function scan(horizontal,width,height){
      const step=horizontal?4:4*W,stride=horizontal?4*W:4;
      for(let y=0;y<=height;y++){
        let start=-1;
        for(let x=0,p=y*stride+3;x<=width;x++,p+=step){
          const hit=x<width&&((y<height&&pixels[p]>=edge)!==(y>0&&pixels[p-stride]>=edge));
          if(hit&&start<0)start=x;
          if(!hit&&start>=0){
            if(horizontal){path.moveTo(start,y);path.lineTo(x,y)}
            else{path.moveTo(y,start);path.lineTo(y,x)}
            start=-1;
          }
        }
      }
    }
    scan(true,W,H);scan(false,H,W);return {mask,path};
  }
  function selectionBounds(sel){
    if(!sel)return null;
    if(sel.mask)return sel.bounds??(sel.bounds=findContentBounds(sel.mask,true));
    if(sel.w>0&&sel.h>0)return {x:sel.x,y:sel.y,w:sel.w,h:sel.h};
    return null;
  }
  function updateSelFloat(){
    if(!selFloat)return;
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
    if(save&&selection?.mask)lastSelection=cloneCanvas(selection.mask);
    selection=null;drawOverlay();updateHud(0,0);updateSelFloat();
    if(had&&record)pushHistory("取消选择",null,true);
  }
  function combineSelection(shape,previous,mode){
    commitSelFloat();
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
    if(previous?.mask)lastSelection=cloneCanvas(previous.mask);
    selection=maskSelection(out);
    if(selection?.mask)lastSelection=cloneCanvas(selection.mask);
    if(selection||previous)pushHistory("建立选区",null,true);
    drawOverlay();updateHud(0,0);updateSelFloat();
  }
  function invertSelection(){
    if(!selection)return;
    const m=makeCanvas(W,H),c=m.getContext("2d");
    c.fillRect(0,0,W,H);c.globalCompositeOperation="destination-out";c.drawImage(maskOf(selection),0,0);
    selection=maskSelection(m);
    if(selection?.mask)lastSelection=cloneCanvas(selection.mask);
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
      for(let i=3;i<d.length;i+=4){
        if(!d[i]&&before.data[i])d.set(before.data.subarray(i-3,i),i-3);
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
    const r=5/zoom;
    octx.save();
    octx.strokeStyle="#2563eb";octx.lineWidth=Math.max(1.5,1.8/zoom);
    octx.beginPath();octx.moveTo(hs[0].x,hs[0].y);octx.lineTo(hs[2].x,hs[2].y);octx.lineTo(hs[4].x,hs[4].y);octx.lineTo(hs[6].x,hs[6].y);octx.closePath();octx.stroke();
    if(hs[8]){octx.beginPath();octx.moveTo(hs[1].x,hs[1].y);octx.lineTo(hs[8].x,hs[8].y);octx.stroke()}
    for(const h of hs){
      octx.fillStyle=h.id==="rot"?"#2563eb":"#ffffff";
      octx.strokeStyle="#2563eb";octx.lineWidth=1.5/zoom;
      octx.beginPath();
      if(h.id==="rot")octx.arc(h.x,h.y,r*1.15,0,Math.PI*2);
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
  function drawOverlay(){
    octx.clearRect(0,0,W,H);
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
    if(symMode!=="off"&&["brush","pencil","eraser"].includes(tool)){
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
        if(l.folderId&&hiddenFolders.has(l.folderId))continue;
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
    const thr=Math.max(4,8/zoom);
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
      if(l.folderId&&hiddenFolders.has(l.folderId))continue;
      // 高斯模糊快捷层：剪贴副本只是一张覆盖整幅画布的模糊快照，不能当普通像素层命中；
      // 点它要落到下方真正可移动的形状底图上，否则自动选择会整幅拖拽巨图并留下错位的形状。
      if(l.clipped&&l._glassBlurOf){
        const base=layers.find(x=>x.id===l._glassBlurOf);
        if(base&&base.visible){
          if(base.shapeData){
            const b=shapeBounds(base.shapeData);
            if(b&&ix>=b.x-r&&ix<b.x+b.w+r&&iy>=b.y-r&&iy<b.y+b.h+r)return base;
          }else if(base.textData){
            const local=new DOMMatrix(base.textData.matrix||[1,0,0,1,0,0]).inverse().transformPoint({x:ix+0.5,y:iy+0.5});
            if(inBox(local,base.textData))return base;
          }
        }
        continue;
      }
      // 文字 / 形状 / 实心矩形图层直接按几何边界或包围盒命中，避免在超大画布上读取整张像素
      if(l.textData){
        const local=new DOMMatrix(l.textData.matrix||[1,0,0,1,0,0]).inverse().transformPoint({x:ix+0.5,y:iy+0.5});
        if(inBox(local,l.textData))return l;
        continue;
      }
      if(l.shapeData&&!l._shapeClipped){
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
  function shapeBounds(sd){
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
      const pad=!sw?0:align==="inside"?(st==="rect"||st==="roundrect"||st==="ellipse"?0:sw/2):align==="outside"?sw:sw/2;
      ax0=sd.x-pad;ay0=sd.y-pad;ax1=sd.x+sd.w+pad;ay1=sd.y+sd.h+pad;
    }
    let x0=ax0,y0=ay0,x1=ax1,y1=ay1;
    if(sd.angle){
      const cx=sd.x+sd.w/2,cy=sd.y+sd.h/2,rad=sd.angle*Math.PI/180,co=Math.cos(rad),si=Math.sin(rad);
      const pts=[[ax0,ay0],[ax1,ay0],[ax1,ay1],[ax0,ay1]].map(([x,y])=>{const dx=x-cx,dy=y-cy;return [cx+dx*co-dy*si,cy+dx*si+dy*co]});
      x0=Math.min(...pts.map(p=>p[0]));x1=Math.max(...pts.map(p=>p[0]));y0=Math.min(...pts.map(p=>p[1]));y1=Math.max(...pts.map(p=>p[1]));
    }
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
    if(l.clipped&&l._glassBlurOf){
      const base=layers.find(x=>x.id===l._glassBlurOf);
      if(base){const bb=layerContentBounds(base);if(bb)return bb}
      return null;
    }
    if(l.textData)return textBoxBounds(l.textData);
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
  function layerSnapProfile(l){
    if(l.clipped&&l._glassBlurOf){
      const base=layers.find(x=>x.id===l._glassBlurOf);
      const b=base?layerContentBounds(base):null;
      return b?{bounds:b,holes:[]}:null;
    }
    if(l.textData){const b=textBoxBounds(l.textData);return b?{bounds:b,holes:[]}:null}
    if(l.shapeData&&!l._shapeClipped){const b=shapeBounds(l.shapeData);return b?{bounds:b,holes:[]}:null}
    if(l._solid&&!l.mask){const b=solidLayerBounds(l);return b?{bounds:b,holes:[]}:null}
    const raw=layerContentBounds(l);
    if(!raw)return null;
    const src=l.backing?.canvas?{canvas:l.backing.canvas,mask:l.backing.mask,x:l.backing.x,y:l.backing.y}
      :l.canvas?{canvas:l.canvas,mask:l.mask,x:0,y:0}:null;
    if(!src)return null;
    const cw=src.canvas.width,ch=src.canvas.height;
    const rx0=clamp(Math.floor(raw.x-src.x),0,cw),ry0=clamp(Math.floor(raw.y-src.y),0,ch);
    const rx1=clamp(Math.ceil(raw.x+raw.w-src.x),0,cw),ry1=clamp(Math.ceil(raw.y+raw.h-src.y),0,ch);
    const bw=rx1-rx0,bh=ry1-ry0;
    if(bw<=0||bh<=0)return null;
    let img,mimg=null;
    try{img=src.canvas.getContext("2d").getImageData(rx0,ry0,bw,bh)}catch{return {bounds:raw,holes:[]}}
    if(src.mask&&src.mask.width===cw&&src.mask.height===ch){
      try{mimg=src.mask.getContext("2d").getImageData(rx0,ry0,bw,bh)}catch{mimg=null}
    }
    const stride=Math.max(1,Math.ceil(Math.sqrt(bw*bh/2500000)));
    const gw=Math.ceil(bw/stride),gh=Math.ceil(bh/stride),n=gw*gh;
    const opaque=new Uint8Array(n);
    let minX=gw,minY=gh,maxX=-1,maxY=-1;
    for(let gy=0;gy<gh;gy++){
      const sy=gy*stride;
      for(let gx=0;gx<gw;gx++){
        const sx=gx*stride,di=((sy*bw+sx)<<2)+3;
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
    return {bounds,holes};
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
      smartSource:l.smart?.source||null,smartMatrix:l.smart?.matrix?[...l.smart.matrix]:null,smartVersion:l.smart?.version||1};
  }
  function mapLayer(item,m,keep=false,interp=null){
    const {l,b,src,ms,td}=item,sx=b?.x||0,sy=b?.y||0;
    if(l.smart&&item.smartSource){
      const initial=matrixFromArray(item.smartMatrix);
      const next=m.multiply(initial);
      const sw=item.smartSource.width,sh=item.smartSource.height;
      const pts=[[0,0],[sw,0],[sw,sh],[0,sh]].map(([x,y])=>next.transformPoint({x,y}));
      const x=Math.floor(Math.min(0,...pts.map(p=>p.x))),y=Math.floor(Math.min(0,...pts.map(p=>p.y)));
      const w=Math.ceil(Math.max(W,...pts.map(p=>p.x)))-x,h=Math.ceil(Math.max(H,...pts.map(p=>p.y)))-y;
      const paint=(image,matrix,dx,dy,width,height,ix=0,iy=0)=>{
        if(!image)return null;
        const c=makeCanvas(width,height),ctx=c.getContext("2d");
        ctx.translate(-dx,-dy);ctx.transform(matrix.a,matrix.b,matrix.c,matrix.d,matrix.e,matrix.f);
        applyInterp(ctx,interp);ctx.drawImage(image,ix,iy);return c;
      };
      l.canvas=paint(item.smartSource,next,0,0,W,H);l.ctx=l.canvas.getContext("2d");
      if(ms){
        const maskCanvas=paint(ms,m,0,0,W,H,sx,sy);
        l.mask=maskCanvas;l.maskCtx=maskCanvas.getContext("2d");
      }else{
        l.mask=null;l.maskCtx=null;
      }
      const overflow=keep&&(w>W||h>H||pts.some(p=>p.x<0||p.y<0||p.x>W||p.y>H));
      l.backing=overflow?{
        x,y,
        canvas:paint(item.smartSource,next,x,y,w,h),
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
      if(sub&&sub.w>0&&sub.h>0&&(sub.w<image.width||sub.h<image.height))ctx.drawImage(image,sx+sub.x,sy+sub.y,sub.w,sub.h,sx+sub.x,sy+sub.y,sub.w,sub.h);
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
  function moveItems(items,dx,dy,commit){
    for(const item of items)mapLayer(item,new DOMMatrix().translate(dx,dy),!!commit);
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
  function startTransform(){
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
    const t=xform,before=xformAnchorWorld(t);
    fn(t);
    const after=xformAnchorWorld(t);
    t.cx+=before.x-after.x;t.cy+=before.y-after.y;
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
  function freshWarp(n=3){
    return {style:"custom",bend:0,h:0,v:0,vertical:false,n,delta:new Float64Array(2*(n+1)**2)};
  }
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
  // 通过每个控制点的张量积 Catmull-Rom 曲面。重分格仅重采样偏移，不重采样底图。
  function warpWeights(t,n){
    const z=clamp(t,0,1)*n,i=Math.min(n-1,Math.floor(z)),s=z-i,a=s*s,b=a*s;
    return [i,(-s+2*a-b)/2,1-2.5*a+1.5*b,(s+4*a-3*b)/2,(b-a)/2];
  }
  function warpDelta(w,u,v){
    const n=w.n,wx=warpWeights(u,n),wy=warpWeights(v,n);let x=0,y=0;
    for(let j=1;j<=4;j++)for(let i=1;i<=4;i++){
      const k=2*(clamp(wy[0]+j-2,0,n)*(n+1)+clamp(wx[0]+i-2,0,n)),f=wx[i]*wy[j];
      x+=f*w.delta[k];y+=f*w.delta[k+1];
    }
    return {x,y};
  }
  function resizeWarpGrid(w,n){
    const delta=new Float64Array(2*(n+1)**2);
    for(let j=0,k=0;j<=n;j++)for(let i=0;i<=n;i++){
      const p=warpDelta(w,i/n,j/n);delta[k++]=p.x;delta[k++]=p.y;
    }
    w.delta=delta;w.n=n;
  }
  const unitQuad=()=>[{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:0,y:1}];
  function convexQuad(q){
    return q.every((a,i)=>{
      const b=q[(i+1)%4],c=q[(i+2)%4];return (b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x)>.003;
    });
  }
  function warpMapping(t,frame=false){
    const m=xformMatrix(t),w=frame?null:t.warp,custom=w?.delta.some(v=>v!==0);
    // 单位矩形到四角的投影变换，直线在透视变换后仍为直线。
    const [a,b,c,d]=t.quad||unitQuad();
    const dx=b.x-c.x,dy=b.y-c.y,ex=d.x-c.x,ey=d.y-c.y;
    const rx=a.x-b.x+c.x-d.x,ry=a.y-b.y+c.y-d.y,det=dx*ey-ex*dy;
    const g=(rx*ey-ex*ry)/det,h=(dx*ry-rx*dy)/det;
    return (u,v)=>{
      let x=u,y=v;
      if(w){const p=warpPreset(w,u,v);x=p.x;y=p.y}
      if(t.quad){
        const f=Math.max(.04,1+g*x+h*y);
        const s=x*(1+g)/f,r=y*(1+h)/f;
        x=a.x+(b.x-a.x)*s+(d.x-a.x)*r;y=a.y+(b.y-a.y)*s+(d.y-a.y)*r;
      }
      if(custom){const p=warpDelta(w,u,v);x+=p.x;y+=p.y}
      x=t.bx+x*t.bw;y=t.by+y*t.bh;
      return {x:m.a*x+m.c*y+m.e,y:m.b*x+m.d*y+m.f,u,v};
    };
  }
  function makeWarpMesh(t,fast){
    const map=warpMapping(t),n=t.warp?.n||3;
    const size=Math.max(t.bw*t.sx,t.bh*t.sy);
    const div=n*clamp(Math.ceil(Math.sqrt(size)*(fast?1.4:3.3)/n),8,fast?20:52);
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
    const {points,div}=mesh,{x,y,w,h}=rect;
    const factor=fast?Math.min(1,Math.sqrt(650000/(w*h))):1;
    const rw=Math.ceil(w*factor),rh=Math.ceil(h*factor),fx=rw/w,fy=rh/h;
    const out=makeCanvas(rw,rh),ctx=out.getContext('2d'),img=ctx.createImageData(rw,rh),dst=img.data;
    const ox=Math.floor(t.bx),oy=Math.floor(t.by),sw=Math.ceil(t.bx+t.bw)-ox,sh=Math.ceil(t.by+t.bh)-oy;
    t.warpSources??=new WeakMap();
    let data=t.warpSources.get(src);
    if(!data){data=src.getContext('2d').getImageData(ox-sx,oy-sy,sw,sh).data;t.warpSources.set(src,data)}
    const near=t.interp==='nearest',cubic=!fast&&t.interp.startsWith('bicubic');
    const alpha=t.interp==='bicubicSharper'?-.8:t.interp==='bicubicSmooth'?-.25:-.5;
    const table=cubic?Array.from({length:257},(_,i)=>warpCubic(i/256,alpha)):null;
    function sample(px,py,k){
      const u=clamp(t.bx-ox+px*t.bw-.5,0,sw-1),v=clamp(t.by-oy+py*t.bh-.5,0,sh-1);
      if(near){const i=(Math.round(v)*sw+Math.round(u))*4;for(let c=0;c<4;c++)dst[k+c]=data[i+c];return}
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
    }
    function triangle(a,b,c){
      const ax=(a.x-x)*fx,ay=(a.y-y)*fy,bx=(b.x-x)*fx,by=(b.y-y)*fy,cx=(c.x-x)*fx,cy=(c.y-y)*fy;
      const det=(bx-ax)*(cy-ay)-(cx-ax)*(by-ay);if(Math.abs(det)<1e-10)return;
      const x0=Math.max(0,Math.ceil(Math.min(ax,bx,cx)-.500001)),x1=Math.min(rw-1,Math.floor(Math.max(ax,bx,cx)-.499999));
      const y0=Math.max(0,Math.ceil(Math.min(ay,by,cy)-.500001)),y1=Math.min(rh-1,Math.floor(Math.max(ay,by,cy)-.499999));
      const ds=(cy-ay)/det,dt=(ay-by)/det;
      for(let j=y0;j<=y1;j++){
        let s=(x0+.5-ax)*ds-(j+.5-ay)*(cx-ax)/det,r=(x0+.5-ax)*dt+(j+.5-ay)*(bx-ax)/det;
        for(let i=x0;i<=x1;i++,s+=ds,r+=dt){
          if(s< -1e-7||r< -1e-7||s+r>1.0000001)continue;
          sample(a.u+s*(b.u-a.u)+r*(c.u-a.u),a.v+s*(b.v-a.v)+r*(c.v-a.v),(j*rw+i)*4);
        }
      }
    }
    for(let j=0;j<div;j++)for(let i=0;i<div;i++){
      const k=j*(div+1)+i,a=points[k],b=points[k+1],c=points[k+div+2],d=points[k+div+1];
      triangle(a,b,c);triangle(a,c,d);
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
      if(l.smart&&smartMatrix)l.smart.matrix=[...smartMatrix];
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
    function raster(src,sx=0,sy=0,base=null){
      const dst=makeCanvas(overflow?width:W,overflow?height:H),ctx=dst.getContext('2d');
      if(base)ctx.drawImage(base,0,0);
      if(w>0&&h>0){
        const patch=warpRaster(t,mesh,src,sx,sy,{x,y,w,h},fast);
        ctx.drawImage(patch,x-left,y-top,w,h);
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
        const image=raster(src,b?.x||0,b?.y||0),mask=ms?raster(ms,b?.x||0,b?.y||0):null;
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
    if(t.warp&&m.isIdentity){restoreTransformSource(t);render();return}
    if(t.selectionOnly){
      const nm=makeCanvas(W,H),nc=nm.getContext("2d");
      nc.transform(m.a,m.b,m.c,m.d,m.e,m.f);nc.drawImage(t.origMask,0,0);
      selection=maskSelection(nm);drawOverlay();return;
    }
    if(t.selTransform){
      const targetCtx=t.editingMask?t.layer.maskCtx:t.layer.ctx;
      targetCtx.clearRect(0,0,W,H);targetCtx.drawImage(t.baseCanvas,0,0);
      targetCtx.save();targetCtx.transform(m.a,m.b,m.c,m.d,m.e,m.f);
      if(t.sx>1||t.sy>1)targetCtx.imageSmoothingEnabled=false;else applyInterp(targetCtx,t.interp);
      targetCtx.drawImage(t.floatCanvas,0,0);targetCtx.restore();
      const nm=makeCanvas(W,H),nc=nm.getContext("2d");
      nc.transform(m.a,m.b,m.c,m.d,m.e,m.f);nc.drawImage(t.origMask,0,0);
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
    if(t.warp&&!warped&&xformMatrix(t).isIdentity){cancelTransform();return}
    const label=t.selectionOnly?"变换选区":t.selTransform?"自由变换选区内容":warped?"变形":"自由变换";
    if(paintTransform(true)===false){cancelTransform();return}
    finishTransform();pushHistory(label,null,!!t.selectionOnly);
  }
  function cancelTransform(){
    if(!xform)return;
    restoreTransformSource(xform);finishTransform();
  }
  function flipTransform(axis){
    if(!xform)return;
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
    t.sx=1;t.sy=1;t.rot=0;t.skewH=0;t.skewV=0;t.flipX=false;t.flipY=false;t.refX=0;t.refY=0;
    t.cx=t.ocx??t.cx;t.cy=t.ocy??t.cy;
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
    const t=xform,cur=xformAnchorWorld(t);
    if(axis==="x")t.cx+=v-cur.x;else t.cy+=v-cur.y;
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
      if(list.some(l=>l.textData||l.shapeData||l.smart)){
        if(!confirm("所选内容包含文字、形状或智能对象。应用变形后这些图层将转为像素，取消将保留原件。继续吗？")){
          if(!existing)cancelTransform();return;
        }
        t.allowRaster=true;
      }
    }
    const prev=t.deform||"";
    if(prev!==mode){
      if(!mode){t.quad=null;t.warp=null}
      else if(mode==="warp"){t.quad=null;if(!t.warp)t.warp=freshWarp()}
      else{t.warp=null;t.quad=null}
    }
    if(mode==="warp"&&!t.warp){
      t.warp=freshWarp();
      // 选区可能比其中的像素大，不能截断透明区域上的选区边缘。
      if(t.selTransform){
        const b=findContentBounds(t.origMask,true);
        if(b){
          const m=xformMatrix(t),p=m.transformPoint({x:b.x+b.w/2,y:b.y+b.h/2});
          Object.assign(t,{bx:b.x,by:b.y,bw:b.w,bh:b.h,cx:p.x,cy:p.y,ocx:b.x+b.w/2,ocy:b.y+b.h/2});
        }
      }
    }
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
      pop.innerHTML=`<label><input type="checkbox" ${t.hideGrid?'':'checked'}>显示网格</label><label>网格颜色<input type="color" value="${t.gridColor||'#408bff'}"></label>`;
      pop.querySelector('[type=checkbox]').onchange=e=>{t.hideGrid=!e.target.checked;drawOverlay()};
      pop.querySelector('[type=color]').oninput=e=>{t.gridColor=e.target.value;drawOverlay()};
    }else{
      pop.setAttribute('role','menu');
      pop.innerHTML=warpStyles.map(([id,name],i)=>`${[1,4,8,12,16].includes(i)?'<hr>':''}<button type="button" role="menuitemradio" aria-checked="${w.style===id}" data-warp-style="${id}">${warpIcon(id)}<span>${name}</span></button>`).join('');
      pop.onclick=e=>{
        const id=e.target.closest('[data-warp-style]')?.dataset.warpStyle;if(!id||t!==xform)return;
        if(id!==w.style){
          if(id==='custom'){w.base=w.style;w.style=id}
          else{
            t.warp={...freshWarp(w.n),style:id,vertical:w.vertical,bend:w.style==='custom'&&!w.base?50:w.bend,h:w.h,v:w.v};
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
  function warpControls(t){
    if(t.deform!=='warp')return `<span class="ps-opt-tag">${t.deform==='distort'?'扭曲':'透视'}</span>`;
    const w=t.warp,custom=w.style==='custom',name=warpStyles.find(([k])=>k===w.style)[1];
    const field=(k,label,title)=>`<span class="ps-opt ps-xf-field"><label for="ps-warp-${k}">${label}</label><input id="ps-warp-${k}" data-warp-field="${k}" type="number" min="-100" max="100" step="0.1" value="${w[k].toFixed(1)}" title="${title}" ${custom?'disabled':''}><small class="ps-xf-unit">%</small></span>`;
    return `<label class="ps-opt">网格<select id="ps-warp-grid" ${custom?'':'disabled'}>${[3,4,5].map(n=>`<option value="${n}" ${n===w.n?'selected':''}>${n} × ${n}</option>`).join('')}</select></label>
      <span class="ps-opt">变形<button id="ps-warp-style" type="button" aria-haspopup="menu" aria-expanded="false">${warpIcon(w.style)}<span>${name}</span><i></i></button></span>
      <button type="button" class="ps-btn icon-only ps-xf-act" id="ps-warp-settings" title="网格选项" aria-label="网格选项" aria-expanded="false"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path stroke-width="3" d="M12 1v4m0 14v4M1 12h4m14 0h4M4 4l3 3m10 10 3 3M4 20l3-3M17 7l3-3"/></svg></button>
      <button type="button" class="ps-btn icon-only ps-xf-act" id="ps-warp-axis" title="切换变形方向" aria-label="切换变形方向" aria-pressed="${w.vertical}" ${custom?'disabled':''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 2v14m-3-3 3 3 3-3M7 20h15m-3-3 3 3-3 3M8 5Q15 0 22 5L19 13Q15 10 11 13ZM15 3v9M10 9Q15 5 20 9"/></svg></button>
      ${field('bend','弯曲','弯曲')}${field('h','H:','水平扭曲')}${field('v','V:','垂直扭曲')}`;
  }
  function bindWarpTools(t){
    $('ps-xf-warp').onclick=()=>changeWarpMode(t.deform?'':'warp');
    if(!t.deform)return;
    $('ps-warp-reset').onclick=()=>{
      if(t.deform==='warp')t.warp=freshWarp(t.warp.n);else t.quad=null;
      renderToolOpts();paintTransform();
    };
    if(t.deform!=='warp')return;
    const w=t.warp;
    $('ps-warp-style').onclick=e=>openWarpPopup(e.currentTarget,false);
    $('ps-warp-settings').onclick=e=>openWarpPopup(e.currentTarget,true);
    $('ps-warp-grid').onchange=e=>{resizeWarpGrid(w,+e.target.value);paintTransform()};
    $('ps-warp-axis').onclick=e=>{w.vertical=!w.vertical;e.currentTarget.setAttribute('aria-pressed',w.vertical);paintTransform()};
    for(const el of optsBar.querySelectorAll('[data-warp-field]')){
      const key=el.dataset.warpField;
      el.oninput=()=>{if(Number.isFinite(el.valueAsNumber)){w[key]=clamp(el.valueAsNumber,-100,100);queueWarp(t)}};
      el.onchange=()=>{el.value=w[key].toFixed(1);paintTransform()};
    }
  }
  function warpHandles(t){
    const w=t.warp,project=t.deform!=='warp',map=warpMapping(t,project);
    if(project)return unitQuad().map(({x,y},i)=>({...map(x,y),i}));
    const hs=[],n=w.n;
    for(let j=0;j<=n;j++)for(let i=0;i<=n;i++)hs.push({...map(i/n,j/n),i:j*(n+1)+i});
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
  function warpHit(t,pt,radius){
    let dist=radius/zoom,hit=null;
    for(const h of warpHandles(t)){
      const d=Math.hypot(pt.x-h.x,pt.y-h.y);if(d<=dist){dist=d;hit=h}
    }
    return hit;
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
    const project=t.deform!=='warp',map=warpMapping(t,project),w=t.warp,color=t.gridColor||'#408bff';
    const path=warpOutline(t,map),grid=new Path2D();
    if(!t.hideGrid&&!project){
      for(let dir=0;dir<2;dir++)for(let j=1;j<w.n;j++)for(let i=0;i<=60;i++){
        const p=dir?map(j/w.n,i/60):map(i/60,j/w.n);
        if(i===0)grid.moveTo(p.x,p.y);else grid.lineTo(p.x,p.y);
      }
    }
    c.save();c.lineJoin='round';c.strokeStyle='rgba(0,0,0,.52)';c.lineWidth=2.8/zoom;c.stroke(path);
    c.strokeStyle=color;c.lineWidth=1.5/zoom;c.stroke(path);
    c.globalAlpha=.85;c.lineWidth=1/zoom;c.stroke(grid);c.globalAlpha=1;
    for(const p of warpHandles(t)){
      const active=action?.type==='xform-grid'&&action.hit?.i===p.i,primary=p.i===-1;
      const r=(primary?5.6:project?4.4:3.4)/zoom;
      c.beginPath();if(primary)c.arc(p.x,p.y,r,0,2*Math.PI);else c.rect(p.x-r,p.y-r,2*r,2*r);
      c.fillStyle=primary||active?color:'#fff';c.fill();c.strokeStyle=primary||active?'#fff':color;c.lineWidth=1.5/zoom;c.stroke();
    }
    c.restore();
  }
  function startWarpDrag(t,pt,e){
    const hit=warpHit(t,pt,e.pointerType==='touch'?17:10);
    const inverse=xformMatrix(t).inverse(),w=t.warp||freshWarp();
    if(!hit&&t.deform!=='warp'){
      action={type:'xform-move',sx:pt.x,sy:pt.y,start:{...t},snapTargets:collectSnapTargets()};return;
    }
    const act={type:'xform-grid',hit,sx:pt.x,sy:pt.y,inverse,quad:t.quad||unitQuad(),delta:w.delta.slice(),bend:w.bend};
    if(!hit){
      if(outsideTransform(pt))return;
      // 拖动网格内部时，以离指针最近的曲面参数为中心，平滑地带动周围的交点。
      const map=warpMapping(t);let best=Infinity,u=0,v=0;
      for(let i=0;i<=32;i++)for(let j=0;j<=32;j++){
        const p=map(i/32,j/32),d=(pt.x-p.x)**2+(pt.y-p.y)**2;
        if(d<best){best=d;u=p.u;v=p.v}
      }
      act.weights=warpHandles(t).map(p=>Math.exp(-((p.u-u)**2+(p.v-v)**2)*w.n*w.n*1.1));
      const response=warpDelta({n:w.n,delta:act.weights.flatMap(k=>[k,0])},u,v).x;
      act.weights=act.weights.map(k=>k/Math.max(.25,response));
    }
    action=act;canvasArea.style.cursor='grabbing';
  }
  function dragWarp(t,act,pt){
    const w=t.warp,m=act.inverse,x=pt.x-act.sx,y=pt.y-act.sy;
    const dx=(m.a*x+m.c*y)/t.bw,dy=(m.b*x+m.d*y)/t.bh,i=act.hit?.i;
    if(!act.moved&&Math.hypot(x,y)*zoom<1)return;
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
      for(let k=0;k<w.delta.length;k+=2){
        const weight=act.weights?act.weights[k/2]:+(k===i*2);
        w.delta[k]=act.delta[k]+weight*dx;w.delta[k+1]=act.delta[k+1]+weight*dy;
      }
    }
    queueWarp(t);
  }
  function openTransformMenu(x,y){
    if(!xform)return;
    popup({clientX:x,clientY:y},[
      ["自由变换",()=>changeWarpMode('')],
      ["扭曲",()=>changeWarpMode('distort')],
      ["透视",()=>changeWarpMode('perspective')],
      ["变形",()=>changeWarpMode('warp')],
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
  const BUILTIN_FONTS=["Microsoft YaHei","PingFang SC","SimHei","KaiTi","FangSong","Arial","Georgia","Impact"];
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
    const p=(async()=>{
      try{
        let buf=await readBuiltinFontFromCache(key);
        if(!buf){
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
        settleBuiltinDownload(key,def,w,"done",!!opts.quietError);
        try{rerenderAllTextLayers()}catch{}
        try{if($("ps-font-pop")&&!$("ps-font-pop").hidden)renderFontPicker()}catch{}
        return true;
      }catch{
        builtinFontFailedAt.set(key,Date.now());
        builtinFontPromises.delete(key);
        settleBuiltinDownload(key,def,w,"error",!!opts.quietError);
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
    // 默认字体在后台静默准备：不弹确认框；完成/失败用顶部进度卡片提示，失败时画布继续使用系统回退字体。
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
  try{favFonts=new Set(JSON.parse(localStorage.getItem(FONT_FAV_KEY)||"[]"))}catch{}
  try{recentFonts=JSON.parse(localStorage.getItem(FONT_REC_KEY)||"[]")}catch{}
  try{
    const savedMeta=JSON.parse(localStorage.getItem(FONT_META_KEY)||"[]");
    if(Array.isArray(savedMeta))importedFonts=savedMeta.filter(x=>x?.family).map(x=>({family:x.family,fileName:x.fileName||x.family,addedAt:x.addedAt||0,aliases:Array.isArray(x.aliases)?x.aliases:[],loaded:false}));
  }catch{}
  // 记住用户上次选用的字体；首次使用或记录无效时回到默认的 HarmonyOS Sans SC
  try{
    const last=localStorage.getItem(FONT_LAST_KEY)||"";
    if(last&&(BUILTIN_FONTS.includes(last)||builtinWebFontDef(last)||importedFonts.some(f=>f.family===last)||findOptionalFont([last])))toolOpts.textFont=last;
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
      if(opts.applyChoice!==false){applyFontChoice(lastFamily,true)}
      rerenderAllTextLayers();
      if(fontPop&&!fontPop.hidden)renderFontPicker();
      if(opts.silent!==true)toast(saved?`已永久记住本地字体：${lastFamily}`:`已导入 ${lastFamily}（本地文件页刷新后点一次即可重新载入）`);
    }
    return results;
  }
  loadSavedFontsFromIDB();

  // 字体选择器浮层
  const fontPop=$("ps-font-pop"),fontListEl=$("ps-font-list"),fontSearchEl=$("ps-font-search"),textFloat=$("ps-text-float");
  let fontTab="all",fontHoverPrev=null,fontHiIdx=-1;
  function applyFontChoice(family,commit=true){
    const importedLoaded=importedFonts.some(f=>f.family===family&&f.loaded!==false);
    const def=!importedLoaded?builtinWebFontDef(family):null;
    const applyNow=()=>{
      toolOpts.textFont=family;
      toolOpts.textWeight=normalizeTextWeight(family,toolOpts.textWeight);
      if(commit){try{localStorage.setItem(FONT_LAST_KEY,family)}catch{}}
      if(textEdit){
        applyStyleToTextEdit({font:family,weight:toolOpts.textWeight},commit);
      }else if(commit){
        markRecentFont(family);renderToolOpts();
      }
      if($("ps-tf-font"))$("ps-tf-font").textContent=family;
      const topLbl=$("ps-font-pick-label");if(topLbl)topLbl.textContent=family;
    };
    if(!def){applyNow();return Promise.resolve(true)}
    const weight=normalizeTextWeight(family,toolOpts.textWeight);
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
  function renderFontPicker(){
    if(!fontListEl)return;
    const list=filteredFonts();
    fontListEl.innerHTML="";
    if(!list.length){
      fontListEl.innerHTML=`<div style="padding:18px;text-align:center;color:var(--muted);font-size:12px">暂无匹配字体，可点击右上角「+ 导入本地字体」</div>`;
      return;
    }
    list.forEach((f,idx)=>{
      const row=document.createElement("div");
      const rowName=f.name||f.family;
      row.className="ps-font-item"+(toolOpts.textFont===f.family?" is-cur":"")+(idx===fontHiIdx?" is-hi":"")+(f.downloadOnly?" is-download":"");
      row.dataset.family=f.family;
      row.dataset.download=f.downloadOnly?"1":"";
      const recTag=f.recommended?`<span class="tag tag-rec" title="默认推荐字体：现代中文字形，免费商用">推荐</span>`:"";
      const freeTag=f.free?`<span class="tag tag-free" title="${f.freeNote||"可免费商用，具体范围以官方许可为准"}">免费商用</span>`:"";
      const tagHtml=(f.downloadOnly?"":recTag)+freeTag+(f.downloadOnly?'<span class="tag tag-get" title="点击打开字体下载页">下载</span>':f.builtin?'<span class="tag tag-builtin" title="免费商用字体，首次选用按需下载并缓存">内置</span>':f.custom?(f.loaded?'<span class="tag">本地</span>':'<span class="tag" title="点击重新选择该字体文件载入">待载入</span>'):f.optional?'<span class="tag" title="检测到本机已安装">本机</span>':"");
      const dlBtn=f.downloadUrl&&!f.downloadOnly?`<button type="button" class="dl" title="打开官方下载页">⤓</button>`:"";
      row.innerHTML=`<span class="name" style="font-family:'${f.family}','Microsoft YaHei',sans-serif">${rowName}</span>${tagHtml}${dlBtn}<button type="button" class="fav" title="收藏/取消收藏">${favFonts.has(f.family)?"★":"☆"}</button>${f.custom?'<button type="button" class="del" title="移除本地字体">✕</button>':""}`;
      row.onmouseenter=()=>{
        if(f.downloadOnly)return;
        if(f.builtin&&!builtinFontLoadedKeys.has(builtinFontKey(f.family,normalizeTextWeight(f.family,toolOpts.textWeight))))return; // 未缓存的内置字体不在悬停时下载
        if(textEdit&&fontHoverPrev===null)fontHoverPrev=cloneTextData(textEdit.td);
        if(textEdit)applyStyleToTextEdit({font:f.family},false);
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
        fontHoverPrev=null;
        markRecentFont(f.family);
        applyFontChoice(f.family,true);
        fontPop.hidden=true;
        if(textEdit)textEdit.textarea.focus();
      };
      fontListEl.append(row);
    });
  }
  function closeFontPicker(restore=false){
    if(!fontPop||fontPop.hidden)return;
    if(restore&&fontHoverPrev&&textEdit){
      textEdit.td=fontHoverPrev;syncTextEditLive();syncTextToolbars();
    }
    fontHoverPrev=null;fontPop.hidden=true;
    if(textEdit)textEdit.textarea.focus();
  }
  function openFontPicker(anchorEl){
    if(!fontPop)return;
    if(!fontPop.hidden){closeFontPicker(true);return}
    fontHoverPrev=textEdit?cloneTextData(textEdit.td):null;
    fontHiIdx=-1;
    renderFontPicker();
    fontPop.hidden=false;
    const r=anchorEl?.getBoundingClientRect?.()||{left:40,bottom:120};
    const pw=fontPop.offsetWidth||300,ph=fontPop.offsetHeight||360;
    fontPop.style.left=clamp(r.left,6,Math.max(6,innerWidth-pw-6))+"px";
    fontPop.style.top=clamp(r.bottom+4+ph>innerHeight?r.top-ph-4:r.bottom+4,6,Math.max(6,innerHeight-ph-6))+"px";
    fontSearchEl.focus();
  }
  if(fontPop){
    fontPop.addEventListener("pointerdown",e=>e.stopPropagation());
    fontPop.addEventListener("mousedown",e=>e.stopPropagation());
    $("ps-font-import-btn").onclick=()=>$("ps-font-input").click();
    $("ps-font-input").onchange=e=>{if(e.target.files?.length)importFontFiles(e.target.files);e.target.value=""};
    fontSearchEl.oninput=()=>{fontHiIdx=-1;renderFontPicker()};
    fontSearchEl.onkeydown=e=>{
      const list=filteredFonts();
      const previewable=f=>!!f&&!f.downloadOnly&&!(f.builtin&&!builtinFontLoadedKeys.has(builtinFontKey(f.family,normalizeTextWeight(f.family,toolOpts.textWeight))));
      if(e.key==="Escape"){e.preventDefault();e.stopPropagation();closeFontPicker(true);return}
      if(e.key==="ArrowDown"||e.key==="ArrowUp"){
        e.preventDefault();
        fontHiIdx=e.key==="ArrowDown"?(fontHiIdx+1)%Math.max(1,list.length):(fontHiIdx-1+list.length)%Math.max(1,list.length);
        renderFontPicker();const f=list[fontHiIdx];
        if(previewable(f)&&textEdit)applyStyleToTextEdit({font:f.family},false);
        return;
      }
      if(e.key==="Enter"&&list[Math.max(0,fontHiIdx)]){
        e.preventDefault();const f=list[Math.max(0,fontHiIdx)];
        if(f.downloadOnly){openFontDownload(f.downloadUrl,f.name||f.family);return;}
        if(f.custom&&!f.loaded){
          toast(`请重新选择 ${f.fileName||f.family} 以恢复字体文件`);
          $("ps-font-input").click();return;
        }
        fontHoverPrev=null;markRecentFont(f.family);applyFontChoice(f.family,true);fontPop.hidden=true;
        if(textEdit)textEdit.textarea.focus();
      }
    };
    $("ps-font-tabs").onclick=e=>{
      const b=e.target.closest("button[data-ftab]");if(!b)return;
      fontTab=b.dataset.ftab;fontHiIdx=-1;
      for(const x of $("ps-font-tabs").querySelectorAll("button"))x.setAttribute("aria-selected",String(x===b));
      renderFontPicker();
    };
    fontListEl.onmouseleave=()=>{
      if(fontHoverPrev&&textEdit){textEdit.td=cloneTextData(fontHoverPrev);syncTextEditLive()}
    };
    document.addEventListener("pointerdown",e=>{
      if(!fontPop.hidden&&!fontPop.contains(e.target)&&!e.target.closest("#ps-font-pick-btn,#ps-tf-font"))closeFontPicker(true);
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
  function spliceTextRuns(td,oldText,newText,fallbackStyle){
    // 计算最小公共前后缀，精确保留未改字符的独立分段样式！
    let pre=0;
    while(pre<oldText.length&&pre<newText.length&&oldText[pre]===newText[pre])pre++;
    let suf=0;
    while(suf<oldText.length-pre&&suf<newText.length-pre&&oldText[oldText.length-1-suf]===newText[newText.length-1-suf])suf++;
    const delEnd=oldText.length-suf,insLen=newText.length-pre-suf;
    const insStyle=defaultCharStyle(fallbackStyle||(pre>0?styleAt(td,pre-1):td.runs[0]||td));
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
    return `${st.italic?"italic":"normal"} ${st.weight||"400"} ${st.size}px "${st.font}","Pugua Sans","Microsoft YaHei",sans-serif`;
  }
  function layoutRichText(ctx,td){
    const m=migrateTextData(td),text=m.text,isPara=m.mode!=="point",maxW=Math.max(16,m.w-8);
    const lines=[],glyphs=[];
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
        const cp=text.codePointAt(i),chLen=cp>0xffff?2:1,ch=text.slice(i,i+chLen);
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
        const adv=rot?Math.max(1,cw+tracking):st.size*(m.leading??125)/100+tracking;
        // 段落直排：当前列放不下就另起一列（向左流动）；点文字不自动换列，由回车换列
        if(isPara&&colH+adv>maxColH+0.01&&col.some(g=>g.ch!=="\n"))startCol();
        col.push({start:i,end:i+chLen,ch:glyph,w:cw,adv,st,face,rot});
        colH+=adv;
        i+=chLen;
      }
      if(rawCols[rawCols.length-1].length===0&&rawCols.length>1)rawCols.pop();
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
        let y=m.y+4;
        const colRec={lineIdx:colIdx,y:m.y+4,h:colW,startX:x,width:colW,items:[],bottom:0,vertical:true};
        for(const g of items){
          const adv=g.adv||g.st.size*(m.leading??125)/100;
          if(g.ch==="\n"){
            const rec={...g,x,y,h:Math.max(1,adv),w:colW,baselineY:y+g.st.size*0.82,lineIdx:colIdx,vertical:true};
            colRec.items.push(rec);y+=adv;continue;
          }
          const rot=!!g.rot,visW=rot?g.st.size:g.w;
          const rec={...g,rot,x:x+(colW-visW)/2,y,w:visW,h:adv,baselineY:y+g.st.size*0.82,lineIdx:colIdx,vertical:true};
          colRec.items.push(rec);glyphs.push(rec);
          y+=adv;
        }
        colRec.bottom=y;colRec.x=colRec.startX=x;
        lines.push(colRec);
        maxColW=Math.max(maxColW,colW);maxColHUsed=Math.max(maxColHUsed,y-m.y-4);
        cursorX=x-Math.max(2,(m.leading??125)/100*maxSize-colW);
      }
      const totalW=Math.max(0,baseRight-Math.min(...lines.map(l=>l.x)));
      return {lines,glyphs,totalH:maxColHUsed+16,maxLineW:totalW,overflow,visibleLines:lines.length,vertical:true};
    }
    const rawLines=[];
    let curLine=[],curW=0,i=0;
    const pushRaw=()=>{rawLines.push(curLine);curLine=[];curW=0};
    while(i<text.length){
      const cp=text.codePointAt(i),chLen=cp>0xffff?2:1,ch=text.slice(i,i+chLen);
      if(ch==="\r"){i+=chLen;continue}
      if(ch==="\n"){
        curLine.push({start:i,end:i+chLen,ch:"\n",w:0,st:styleAt(m,i)});
        pushRaw();i+=chLen;continue;
      }
      const st=styleAt(m,i);
      const glyph=st.caps?ch.toUpperCase():ch;
      const scale=(st.caps==="small"&&glyph!==ch?0.76:1)*(st.script?0.65:1);
      const face=scale===1?st:{...st,size:st.size*scale};
      ctx.font=fontString(face);
      const cw=ctx.measureText(glyph).width+(st.tracking||0);
      if(isPara&&curLine.length&&curW+cw>maxW){pushRaw()}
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
  function drawTextToLayer(layer,td){
    const m=migrateTextData(td);
    if(td&&!td.runs){Object.assign(td,m)}
    if(m.font&&builtinWebFontDef(m.font))ensureBuiltinFont(m.font,m.weight);
    for(const r of (m.runs||[]))if(r?.font&&builtinWebFontDef(r.font))ensureBuiltinFont(r.font,r.weight??m.weight);
    // 绘制、插入点和文字框共用 td 的坐标。输入法预编辑时上一帧可能完全透明，不能拿它定位。
    alphaBoundsCache.delete(layer.canvas);
    layer.ctx.clearRect(0,0,W,H);
    const layout=layoutRichText(layer.ctx,m);
    if(m.mode==="point"&&!m.psdText&&!(m.missingFonts&&m.missingFonts.length)){
      const prevRight=td.x+td.w;
      td.w=Math.max(60,Math.ceil(layout.maxLineW+12));
      td.h=Math.max(m.size*1.4,Math.ceil(layout.totalH));
      // 直排点文字保持右边缘（第一列起点）不动，新增列向左延伸
      if(m.direction==="vertical")td.x=Math.max(0,prevRight-td.w);
    }
    layer.ctx.save();
    if(m.matrix)layer.ctx.transform(...m.matrix);
    clipParagraph(layer.ctx,m);
    layer.ctx.textBaseline="alphabetic";
    layer.ctx.textAlign="left";
    const paintGlyph=(c,g,ox=0,oy=0)=>{
      const st=g.face;
      c.font=fontString(st);c.fillStyle=st.color;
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
    if(m.warp&&m.warp!=="none"){
      // 文字变形：先把文字栅格化到临时画布，再按列切片做弧形/凸起/波浪/旗帜弯曲
      const boxX=Math.floor(m.x-10),boxY=Math.floor(m.y-10);
      const bw=Math.max(8,Math.ceil(Math.max(layout.maxLineW+20,m.mode==="point"?layout.maxLineW+24:m.w-8+20)));
      const bh=Math.max(8,Math.ceil(layout.totalH+20));
      const tmp=makeCanvas(bw,bh),tc=tmp.getContext("2d");
      tc.textBaseline="alphabetic";tc.textAlign="left";
      for(const g of layout.glyphs){
        if(g.lineIdx>=layout.visibleLines||g.ch==="\n")continue;
        paintGlyph(tc,g,-boxX,-boxY);
      }
      const bend=(m.warpBend??50)/100,amp=bh*0.24*bend;
      const warp=m.warp;
      for(let sx=0;sx<bw;sx++){
        const u=bw>1?sx/(bw-1):0,mid=1-Math.pow(2*u-1,2);
        let dy=0,dh=bh;
        if(warp==="arc")dy=-amp*Math.sin(Math.PI*u)*1.4;
        else if(warp==="rise"||warp==="bulge"){dh=bh*(1+0.32*bend*mid);dy=-(dh-bh)/2}
        else if(warp==="wave")dy=Math.sin(u*Math.PI*2)*amp*0.8;
        else if(warp==="flag")dy=Math.sin(u*Math.PI*3)*amp*0.8*(0.4+0.6*u);
        layer.ctx.drawImage(tmp,sx,0,1,bh,boxX+sx,boxY+dy,1.4,dh);
      }
      layer.ctx.restore();
      return layout;
    }
    for(const g of layout.glyphs){
      if(g.lineIdx>=layout.visibleLines)break;
      if(g.ch==="\n")continue;
      paintGlyph(layer.ctx,g);
    }
    layer.ctx.restore();
    return layout;
  }

  function caretCoords(layout,td,idx){
    const glyphs=layout.glyphs,vert=!!layout.vertical;
    if(vert){
      for(const g of glyphs){
        if(g.start===idx)return {x:g.x+g.w/2,y:g.y,h:g.h,baselineY:g.baselineY,vertical:true};
      }
      if(glyphs.length){
        const prev=glyphs.filter(g=>g.end<=idx).at(-1);
        if(prev){
          if(prev.ch==="\n"){const nextLine=layout.lines[prev.lineIdx+1];if(nextLine)return {x:nextLine.x+nextLine.h/2,y:nextLine.y+4,h:nextLine.h,baselineY:nextLine.y+4,vertical:true}}
          return {x:prev.x+prev.w/2,y:prev.y+prev.h,h:prev.h,baselineY:prev.baselineY,vertical:true};
        }
      }
      const c0=layout.lines[0];
      return {x:c0?c0.x+c0.h/2:td.x+td.w-8,y:c0?c0.y+4:td.y+4,h:c0?c0.h:td.size*1.25,baselineY:c0?c0.y+4:td.y+4,vertical:true};
    }
    for(const g of glyphs){
      if(g.start===idx)return {x:g.x,y:g.y,h:g.h,baselineY:g.baselineY};
    }
    if(glyphs.length){
      const prev=glyphs.filter(g=>g.end<=idx).at(-1);
      if(prev){
        if(prev.ch==="\n"){
          const nextLine=layout.lines[prev.lineIdx+1];
          if(nextLine)return {x:nextLine.startX,y:nextLine.y,h:nextLine.h,baselineY:nextLine.baselineY};
        }
        return {x:prev.x+prev.w,y:prev.y,h:prev.h,baselineY:prev.baselineY};
      }
    }
    const l0=layout.lines[0];
    return {x:l0?l0.startX:td.x+4,y:l0?l0.y:td.y+4,h:l0?l0.h:td.size*1.25,baselineY:l0?l0.baselineY:td.y+4+td.size*0.82};
  }
  function hitTestTextIndex(layout,td,localPt){
    if(!layout?.lines?.length)return 0;
    if(layout.vertical){
      let col=layout.lines[0],best=Infinity;
      for(const l of layout.lines){
        const d=Math.abs(localPt.x-(l.x+l.h/2));
        if(localPt.x>=l.x&&localPt.x<=l.x+l.h){col=l;best=-1;break}
        if(d<best){best=d;col=l}
      }
      for(const g of col.items){
        if(g.ch==="\n")return g.start;
        if(localPt.y<g.y+g.h/2)return g.start;
      }
      const last=col.items.at(-1);if(!last)return 0;
      return last.ch==="\n"?last.start:last.end;
    }
    let line=layout.lines[0];
    for(const l of layout.lines){
      if(localPt.y>=l.y)line=l;
    }
    for(const g of line.items){
      if(g.ch==="\n")return g.start;
      if(localPt.x<g.x+g.w/2)return g.start;
    }
    const last=line.items.at(-1);
    if(!last)return 0;
    return last.ch==="\n"?last.start:last.end;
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
  function protectText(mask=editingMask){
    if(mask||!activeLayer()?.textData)return false;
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
    if(textEdit.caretOn||e===s){
      clipParagraph(octx,td);
      const cp=caretCoords(layout,td,textEdit.selEnd);
      octx.strokeStyle=textEdit.composing?"#f59e0b":"#1c5bdc";
      octx.lineWidth=Math.max(1.5,2/zoom);
      octx.beginPath();octx.moveTo(cp.x,cp.y+2);octx.lineTo(cp.x,cp.y+cp.h-2);octx.stroke();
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
  function positionTextFloat(){
    if(!textFloat||!textEdit){if(textFloat)textFloat.hidden=true;return}
    textFloat.hidden=false;
    const tb=textBoxBounds(textEdit.td);
    const vr=canvasArea.getBoundingClientRect();
    const ox=showRulers?24:8,oy=showRulers?24:8;
    const fw=textFloat.offsetWidth||360,fh=textFloat.offsetHeight||36;
    const cx=panX+(tb.x+tb.w/2)*zoom+(textEdit.floatOff?.x||0);
    const topPref=panY+tb.y*zoom-fh-12+(textEdit.floatOff?.y||0);
    const botPref=panY+(tb.y+tb.h)*zoom+12+(textEdit.floatOff?.y||0);
    const maxBottom=(window.visualViewport?window.visualViewport.height-vr.top:vr.height)-fh-12;
    const left=clamp(cx-fw/2,ox,Math.max(ox,vr.width-fw-12));
    const top=topPref>=oy?clamp(topPref,oy,Math.max(oy,maxBottom)):clamp(botPref,oy,Math.max(oy,maxBottom));
    textFloat.style.left=Math.round(left)+"px";
    textFloat.style.top=Math.round(top)+"px";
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
    syncProperties();
    toolOpts.textLeading=textEdit.td.leading;toolOpts.textAlign=textEdit.td.align;
    for(const b of optsBar.querySelectorAll("[data-talign]"))b.setAttribute("aria-pressed",String(b.dataset.talign===toolOpts.textAlign));
    const st=inspectRangeStyles(textEdit.td,textEdit.selStart,textEdit.selEnd,textEdit.pendingStyle);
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
    // 同步文字浮动栏
    if(textFloat){
      $("ps-tf-font").textContent=st.font===MIXED?"混合":st.font;
      const ts=$("ps-tf-size");if(st.size===MIXED){ts.value="";ts.placeholder="混合"}else{ts.value=st.size;ts.placeholder=""}
      if(st.color!==MIXED)$("ps-tf-color").value=st.color;
      textFloat.querySelector('[data-tf-style="bold"]').classList.toggle("is-on",st.weight!==MIXED&&Number(st.weight)>=600);
      textFloat.querySelector('[data-tf-style="italic"]').classList.toggle("is-on",st.italic===true);
      textFloat.querySelector('[data-tf-style="underline"]').classList.toggle("is-on",st.underline===true);
      textFloat.querySelector('[data-tf-style="strike"]').classList.toggle("is-on",st.strike===true);
    }
  }
  function textEditSurface(){
    const canvas=makeCanvas(W,H);
    return {canvas,ctx:canvas.getContext("2d")};
  }
  function alignPsdTextEdit(layer,td){
    if(!td.psdText||layer.textPreviewRaster===false)return null;
    // 仅进入编辑时用原始像素校准副本。只比较真实墨迹，不把空层的占位框当锚点。
    const anchor=findContentBounds(layer.canvas,true);
    if(!anchor)return null;
    const preview=textEditSurface();
    drawTextToLayer(preview,td);
    const ink=findContentBounds(preview.canvas,true);
    if(ink){
      const dx=anchor.x-ink.x,dy=anchor.y-ink.y;
      // 两个包围盒均在画布空间。已有矩阵时只调整平移，避免再次缩放或旋转差值。
      if(td.matrix){td.matrix[4]+=dx;td.matrix[5]+=dy}
      else{td.x+=dx;td.y+=dy}
    }
    return preview;
  }
  function textEditUnchanged(te){
    return te.original&&!("fx" in te.original)&&te.td.text===te.original.textData.text&&JSON.stringify(te.td)===te.startKey;
  }
  function syncTextEditLive(){
    if(!textEdit)return;
    const te=textEdit;
    if(textEditUnchanged(te)){
      Object.assign(te.layer,te.original);
      te.layout=layoutRichText(measureCtx,te.td);
    }else{
      // 编辑预览不能覆盖原画布：缺失字体、取消输入时无法靠重新排字还原 PSD 字形。
      if(te.original)Object.assign(te.layer,te.preview??=textEditSurface());
      te.layout=drawTextToLayer(te.layer,te.td);
    }
    if(action?.type.startsWith("text-resize-"))syncProperties();
    render();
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
      ensureBuiltinFont(pending[0].family,pending[0].weight,true).then(ok=>{
        if(!textEdit)return;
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
        textEdit.pendingStyle={...defaultCharStyle(textEdit.pendingStyle||td),...charPatch};
        if(!td.text.length)Object.assign(td,charPatch);
      }
    }
    syncTextEditLive();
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
    toolOpts.textSize=pr.size;toolOpts.textWeight=normalizeTextWeight(toolOpts.textFont,pr.weight);toolOpts.textColor=pr.color;toolOpts.textTracking=pr.tracking;toolOpts.textLeading=pr.leading;
    if(textEdit){
      const td=textEdit.td;
      td.size=pr.size;td.weight=normalizeTextWeight(td.font,pr.weight);td.color=pr.color;td.tracking=pr.tracking;td.leading=pr.leading;
      if(Array.isArray(td.runs))for(const r of td.runs){if(!r)continue;r.size=pr.size;r.weight=normalizeTextWeight(r.font||td.font,pr.weight);r.color=pr.color;r.tracking=pr.tracking}
      if(pr.fx){
        if(textEdit.original&&!("fx" in textEdit.original)){
          textEdit.original.fx=textEdit.layer.fx;
          textEdit.layer.fx=cloneFX(textEdit.layer.fx);
        }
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
  function closeTextMorePop(){
    if(textMorePop){textMorePop.remove();textMorePop=null}
    textMoreKind="";textMoreAnchor=null;
  }
  function openTextMorePop(kind,anchor){
    if(textMorePop&&textMoreKind===kind){closeTextMorePop();return}
    closeTextMorePop();
    const pop=document.createElement("div");
    pop.className="ps-text-pop";
    pop.setAttribute("role","dialog");
    if(kind==="style"){
      pop.innerHTML=`<div class="ps-tp-title">文字样式</div><div class="ps-tp-hint">点击预设应用到当前文字（文字层已选或正在编辑时）</div><div class="ps-tp-presets">${Object.entries(TEXT_STYLE_PRESETS).map(([id,p])=>`<button type="button" data-tp-preset="${id}"><span class="ps-tp-swatch" style="color:${p.color};font-size:${Math.min(26,Math.max(15,p.size*0.34))}px;font-weight:${p.weight}">Aa</span><span class="ps-tp-meta"><b>${p.label}</b><small>${p.size} 点 · 字距 ${p.tracking} · 行距 ${p.leading}%${p.fx?" · 含图层样式":""}</small></span></button>`).join("")}</div>`;
    }else if(kind==="warp"){
      const w=toolOpts.textWarp||"none";
      pop.innerHTML=`<div class="ps-tp-title">创建文字变形</div>
        <label class="ps-tp-row"><span>样式</span><select id="ps-tp-warp"><option value="none"${w==="none"?" selected":""}>无</option><option value="arc"${w==="arc"?" selected":""}>弧形</option><option value="rise"${w==="rise"?" selected":""}>凸起</option><option value="wave"${w==="wave"?" selected":""}>波浪</option><option value="flag"${w==="flag"?" selected":""}>旗帜</option></select></label>
        <label class="ps-tp-row"><span>弯曲</span><input type="range" id="ps-tp-bend" min="0" max="100" value="${toolOpts.textWarpBend}"><output id="ps-tp-bend-val">${toolOpts.textWarpBend}%</output></label>
        <div class="ps-tp-hint">选择「无」可取消变形；弯曲 50% 为默认强度。</div>`;
      pop.querySelector("#ps-tp-warp").onchange=e=>{
        toolOpts.textWarp=e.target.value;
        applyTextMoreWarp();
      };
      const bend=pop.querySelector("#ps-tp-bend");
      bend.oninput=bend.onchange=()=>{
        toolOpts.textWarpBend=clamp(Number(bend.value)||0,0,100);
        pop.querySelector("#ps-tp-bend-val").textContent=toolOpts.textWarpBend+"%";
        applyTextMoreWarp();
      };
    }else if(kind==="char"){
      const vertical=toolOpts.textDir==="vertical";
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
      const applyChar=()=>{
        toolOpts.textItalic=pop.querySelector("#ps-tp-italic").checked;
        toolOpts.textUnderline=pop.querySelector("#ps-tp-underline").checked;
        toolOpts.textStrike=pop.querySelector("#ps-tp-strike").checked;
        toolOpts.textVerticalLatin=pop.querySelector("#ps-tp-vlatin").checked;
        toolOpts.textLeading=clamp(Number(pop.querySelector("#ps-tp-leading").value)||125,50,400);
        toolOpts.textTracking=clamp(Number(pop.querySelector("#ps-tp-tracking").value)||0,-20,100);
        if(textEdit){
          applyStyleToTextEdit({italic:toolOpts.textItalic,underline:toolOpts.textUnderline,strike:toolOpts.textStrike,tracking:toolOpts.textTracking,leading:toolOpts.textLeading},false);
          textEdit.td.verticalLatinRotate=!!toolOpts.textVerticalLatin;
          syncTextEditLive();drawOverlay();
        }else{
          const tl=activeLayer();
          if(tl?.textData){
            Object.assign(tl.textData,{italic:toolOpts.textItalic,underline:toolOpts.textUnderline,strike:toolOpts.textStrike,tracking:toolOpts.textTracking,leading:toolOpts.textLeading,verticalLatinRotate:!!toolOpts.textVerticalLatin});
            if(Array.isArray(tl.textData.runs))for(const r of tl.textData.runs){if(!r)continue;r.italic=toolOpts.textItalic;r.underline=toolOpts.textUnderline;r.strike=toolOpts.textStrike;r.tracking=toolOpts.textTracking}
            drawTextToLayer(tl,tl.textData);changed("字符设置");
          }
        }
      };
      for(const id of ["ps-tp-italic","ps-tp-underline","ps-tp-strike","ps-tp-vlatin"])pop.querySelector("#"+id).onchange=applyChar;
      for(const id of ["ps-tp-leading","ps-tp-tracking"]){const el=pop.querySelector("#"+id);el.oninput=el.onchange=applyChar}
      pop.querySelector("#ps-tp-import").onclick=()=>{const fi=$("ps-font-input");if(fi)fi.click()};
    }else return;
    document.body.appendChild(pop);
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
      const r=anchor.getBoundingClientRect(),pw=pop.offsetWidth,ph=pop.offsetHeight;
      let left=clamp(r.left,6,Math.max(6,innerWidth-pw-6));
      let top=r.bottom+6;
      if(top+ph>innerHeight-6)top=Math.max(6,r.top-ph-6);
      pop.style.left=left+"px";pop.style.top=top+"px";
    };
    requestAnimationFrame(place);
  }
  function applyTextMoreWarp(){
    if(textEdit)applyStyleToTextEdit({warp:toolOpts.textWarp,warpBend:toolOpts.textWarpBend},false);
    else{
      const tl=activeLayer();
      if(tl?.textData){tl.textData.warp=toolOpts.textWarp;tl.textData.warpBend=toolOpts.textWarpBend;drawTextToLayer(tl,tl.textData);changed("文字变形")}
    }
    const wb=$("ps-text-warp-btn");
    if(wb){
      wb.setAttribute("aria-pressed",String(toolOpts.textWarp!=="none"));
      wb.title=toolOpts.textWarp==="none"?"创建文字变形":"创建文字变形（已启用："+({arc:"弧形",rise:"凸起",wave:"波浪",flag:"旗帜"}[toolOpts.textWarp]||toolOpts.textWarp)+"）";
    }
  }
  document.addEventListener("pointerdown",e=>{
    if(textMorePop&&!e.target.closest?.(".ps-text-pop,#ps-text-style-btn,#ps-text-warp-btn,#ps-text-char-btn,#ps-font-pick-btn"))closeTextMorePop();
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
  function openTextEditor(x,y,w,h,existingLayer,mode="paragraph",prechecked=false){
    if(!prechecked){
      const checkTd=existingLayer?.textData||{font:toolOpts.textFont,weight:normalizeTextWeight(toolOpts.textFont,toolOpts.textWeight),runs:[]};
      ensureBuiltinFontsForText(checkTd).then(ok=>{
        if(ok)openTextEditor(x,y,w,h,existingLayer,mode,true);
      });
      return;
    }
    commitTextEdit();
    let layer=existingLayer||null,original=null,td;
    if(layer?.textData){
      original={canvas:layer.canvas,ctx:layer.ctx,textData:layer.textData};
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
      el:wrap,textarea:ta,layer,original,preview,td,startKey:original?JSON.stringify(td):null,
      selStart:td.text.length,selEnd:td.text.length,pendingStyle:null,
      composing:null,caretOn:true,layout:null,floatOff:{x:0,y:0}
    };
    const syncSelFromTA=()=>{
      if(textEdit?.textarea!==ta||textEdit.composing)return;
      textEdit.selStart=ta.selectionStart;textEdit.selEnd=ta.selectionEnd;
      textEdit.pendingStyle=null;
      syncTextToolbars();drawOverlay();
    };
    ta.addEventListener("compositionstart",()=>{
      if(textEdit?.textarea!==ta)return;
      const {text,runs,fontDeps}=textEdit.td;
      textEdit.composing={text,runs,fontDeps};
    });
    const syncInput=e=>{
      if(textEdit?.textarea!==ta)return;
      const changed=readTextInput(textEdit);
      if(e.type==="compositionend")textEdit.composing=null;
      textEdit.selStart=ta.selectionStart;textEdit.selEnd=ta.selectionEnd;
      if(!textEdit.composing)textEdit.pendingStyle=null;
      if(changed)syncTextEditLive();else drawOverlay();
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
      if((e.ctrlKey||e.metaKey)&&e.key==="Enter"){e.preventDefault();commitTextEdit();return}
      if(e.key==="Escape"){e.preventDefault();cancelTextEdit();return}
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="a"){
        e.preventDefault();ta.select();textEdit.selStart=0;textEdit.selEnd=ta.value.length;syncTextToolbars();drawOverlay();return;
      }
    });
    clearInterval(caretBlinkTimer);
    caretBlinkTimer=setInterval(()=>{if(textEdit){textEdit.caretOn=!textEdit.caretOn;drawOverlay()}},540);
    syncTextEditLive();
    syncTextToolbars();renderLayerList();
    const caretPos=td.text.length;
    const focusNow=()=>{if(!textEdit||textEdit.textarea!==ta)return;focusTextInput(ta);try{ta.setSelectionRange(caretPos,caretPos)}catch{}};
    focusNow();
    if(isCoarse())setTimeout(()=>{if(textEdit&&textEdit.textarea===ta&&document.activeElement!==ta)focusNow()},90);
  }
  function readTextInput(te){
    const value=te.textarea.value;
    if(value===te.td.text)return false;
    // 每次从预编辑前的分段重新计算，避免拼音中间态或撤销候选覆盖原字符样式。
    if(te.composing)Object.assign(te.td,te.composing);
    if(value!==te.td.text)spliceTextRuns(te.td,te.td.text,value,te.pendingStyle);
    return true;
  }
  function finishTextEdit(commit){
    if(!textEdit)return;
    skipResizeFit=performance.now()+400;
    clearInterval(caretBlinkTimer);closeFontPicker(false);
    const te=textEdit;textEdit=null;
    if(commit)readTextInput(te);
    te.el.remove();if(textFloat)textFloat.hidden=true;
    const txt=te.td.text.trim();
    if(!commit||!txt||textEditUnchanged(te)){
      if(te.original)Object.assign(te.layer,te.original);
      else{
        const idx=layers.indexOf(te.layer);if(idx>=0)layers.splice(idx,1);
        activeIdx=clamp(activeIdx,0,layers.length-1);
      }
      render();renderLayerList();return;
    }
    te.layer.textData=cloneTextData(te.td);
    te.layer.textPreviewRaster=false;
    te.layer.name=txt.slice(0,14);
    drawTextToLayer(te.layer,te.layer.textData);
    render();renderLayerList();pushHistory(te.original?"编辑文字":"添加文字图层");
  }
  function commitTextEdit(){finishTextEdit(true)}
  function cancelTextEdit(){finishTextEdit(false)}
  // 文字浮动栏交互（保持选区不丢失 + 支持拖动 + visualViewport 避让软键盘）
  if(textFloat){
    const dragH=textFloat.querySelector(".ps-tf-drag");
    let fDrag=null;
    dragH.addEventListener("pointerdown",e=>{
      e.preventDefault();dragH.setPointerCapture(e.pointerId);
      fDrag={sx:e.clientX,sy:e.clientY,ox:textEdit?.floatOff?.x||0,oy:textEdit?.floatOff?.y||0};
    });
    dragH.addEventListener("pointermove",e=>{
      if(!fDrag||!textEdit)return;
      textEdit.floatOff={x:fDrag.ox+(e.clientX-fDrag.sx),y:fDrag.oy+(e.clientY-fDrag.sy)};
      positionTextFloat();
    });
    dragH.addEventListener("pointerup",()=>{fDrag=null});
    for(const b of textFloat.querySelectorAll("button")){
      b.onmousedown=e=>e.preventDefault();
      b.addEventListener("pointerdown",e=>{if(isCoarse())e.preventDefault()},{passive:false});
    }
    $("ps-tf-font").onclick=e=>openFontPicker(e.currentTarget);
    $("ps-tf-size").oninput=e=>{const v=clamp(Number(e.target.value)||1,1,4000);toolOpts.textSize=v;applyStyleToTextEdit({size:v},true)};
    $("ps-tf-color").oninput=e=>{toolOpts.textColor=e.target.value;applyStyleToTextEdit({color:e.target.value},true)};
    for(const b of textFloat.querySelectorAll("[data-tf-style]"))b.onclick=()=>{
      if(!textEdit)return;
      const st=b.dataset.tfStyle;
      if(st==="bold"){const on=!b.classList.contains("is-on");applyStyleToTextEdit({weight:on?"700":"400"},true)}
      else if(st==="italic")applyStyleToTextEdit({italic:!b.classList.contains("is-on")},true);
      else if(st==="underline")applyStyleToTextEdit({underline:!b.classList.contains("is-on")},true);
      else if(st==="strike")applyStyleToTextEdit({strike:!b.classList.contains("is-on")},true);
      keepTextFocus();
    };
    for(const b of textFloat.querySelectorAll("[data-tf-act]"))b.onclick=()=>{
      if(b.dataset.tfAct==="ok")commitTextEdit();else cancelTextEdit();
    };
    window.visualViewport?.addEventListener("resize",()=>{positionTextFloat();if(textEdit)positionTextEditor()});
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
        ${rng("fx.fillOpacity","填充不透明度",fx.fillOpacity??100,0,100,"%")}`;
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
  function openStyleDialog(layer){
    if(!layer||layer.isFolder){toast("请选择普通图层或文字图层");return}
    styleLayer=layer;
    styleLayer.fx=normalizeFX(styleLayer.fx);
    styleBackup={blend:layer.blend,opacity:layer.opacity,fx:cloneFX(layer.fx)};
    $("ps-style-layer-name").textContent=layer.name;
    styleTab="blend";renderStylePane();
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
    if(item){const tctx=item.getContext("2d");tctx.clearRect(0,0,item.width,item.height);tctx.drawImage(l.canvas,0,0,item.width,item.height)}
    if(l.mask){
      const mitem=layerListEl.querySelector(`.ps-layer-item[data-id="${l.id}"] .mask-thumb canvas`);
      if(mitem){const tctx=mitem.getContext("2d");tctx.clearRect(0,0,mitem.width,mitem.height);tctx.drawImage(l.mask,0,0,mitem.width,mitem.height)}
    }
  }
  let dragLayerIdx=-1,dragDupAlt=false,dragFxLayer=null;
  function copyLayerStyleTo(src,dst){
    if(!src||!dst||src===dst)return false;
    if(dst.isFolder){toast("不能把图层样式复制到图层组，请拖到组内图层上");return false}
    if(!hasAnyFX(src.fx)){toast("源图层没有已启用的图层样式");return false}
    dst.fx=cloneFX(src.fx);
    focusLayers([dst]);
    changed("复制图层样式（Alt 拖动 fx）");
    toast("已把「"+src.name+"」的 fx 图层样式复制到「"+dst.name+"」");
    return true;
  }
  function duplicateLayerForDrag(src,to,above,into){
    if(!src||!to)return;
    if(src.isFolder&&(to===src||to.folderId===src.id)){toast("不能把图层组复制到它自己里面");return}
    if(src.isFolder&&to.id===src.id)return;
    const prev=activeLayer();
    focusLayers([src]);copyLayers({linkedSmart:true});
    const copy=activeLayer();
    if(copy?.smart){
      copy.smart.matrix[4]+=12;
      copy.smart.matrix[5]+=12;
      renderSmartLayer(copy);
    }
    if(copy&&copy!==to)reorder(copy,to,above,into,"复制图层（Alt 拖动）");
    else if(copy)changed("复制图层（Alt 拖动）");
    else if(prev)focusLayers([prev]);
  }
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
    if(!l){
      blendSel.value="";layerOpVal.textContent="—";$("ps-fill-value").textContent="—";
      $("ps-alpha").setAttribute("aria-pressed","false");updateDocTab();return;
    }
    blendSel.value=l.blend;layerOpRange.value=l.opacity;layerOpVal.textContent=l.opacity+"%";
    $("ps-fill").value=l.fx.fillOpacity??100;$("ps-fill-value").textContent=$("ps-fill").value+"%";
    $("ps-alpha").setAttribute("aria-pressed",String(!!l.alphaLock));
    $("ps-alpha").disabled=l.isFolder||!!l.adjustment;$("ps-fill").disabled=l.isFolder;
    updateDocTab();
  }
  function changed(label){
    for(let i=0;i<layers.length;i++){
      const l=layers[i],below=layers[i-1];
      if(l.clipped&&(!below||below.isFolder||below.folderId!==l.folderId||below.adjustment&&!below.clipped))l.clipped=false;
    }
    render();renderLayerList();syncFXQuickPane();pushHistory(label);scheduleAutosave()}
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
    l.background=false;l.alphaLock=false;l.lockPos=false;
    if(l.name==="背景")l.name="图层 0";
    changed(label);
  }
  function reorder(l,to,above=false,into=false,label="调整图层顺序"){
    if(!l||l===to||l.isFolder&&to.folderId===l.id)return;
    if(l.background){toast("背景图层不能移动");return}
    if(to.background){toast("不能把图层移到背景图层下方");return}
    const block=l.isFolder?layers.filter(a=>a===l||a.folderId===l.id):[l];
    layers=layers.filter(a=>!block.includes(a));
    if(l.isFolder&&parent(to))to=parent(to);
    const inside=into&&to.isFolder&&!l.isFolder;
    l.folderId=inside?to.id:to.folderId||0;
    if(inside)to.folded=false;
    let pos=layers.indexOf(to)+(above&&!inside?1:0);
    if(to.isFolder&&!above&&!inside)while(pos>0&&layers[pos-1].folderId===to.id)pos--;
    layers.splice(pos,0,...block);focusLayers([l]);changed(label);
  }
  function toggleClip(){
    const l=activeLayer(),below=layers[activeIdx-1];
    if(!l)return;
    if(!l.clipped&&(!below||l.isFolder||below.isFolder||below.folderId!==l.folderId||below.adjustment&&!below.clipped)){
      toast("请在同组内的底图上方创建剪贴蒙版");return;
    }
    l.clipped=!l.clipped;changed(l.clipped?"创建剪贴蒙版":"释放剪贴蒙版");
  }

  /* ---------- 智能对象：原始像素源、链接副本、内容编辑与栅格化 ---------- */
  function convertToSmartObject(l=activeLayer(),opts={}){
    if(!l){toast("请先选择要转换的图层");return}
    if(l.isFolder){toast("图层组不能转换为智能对象");return}
    if(l.adjustment){toast("调整图层暂不支持转换为智能对象");return}
    if(l.smart){toast("该图层已经是智能对象");return}
    commitTransform();commitTextEdit();
    const base=snapshot(l);
    const bounds=findContentBounds(base.src,true);
    if(!bounds||!hasOpaquePixels(base.src)){
      toast("当前图层没有可转换的像素内容");return;
    }
    const source=makeCanvas(bounds.w,bounds.h);
    source.getContext("2d").drawImage(base.src,bounds.x,bounds.y,bounds.w,bounds.h,0,0,bounds.w,bounds.h);
    const ox=(base.b?.x||0)+bounds.x,oy=(base.b?.y||0)+bounds.y;
    l.smart={
      sourceId:`ps-smart-${smartSourceSeq++}`,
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
      if(!smartEdit)return;
      e.preventDefault();canvas.setPointerCapture(e.pointerId);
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
      if(!smartEdit?.drawing)return;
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
    const stop=()=>{if(smartEdit)smartEdit.drawing=false};
    canvas.addEventListener("pointerup",stop);
    canvas.addEventListener("pointercancel",stop);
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
      const edited=cloneCanvas(canvas);
      const target=layer.smart?.source;
      if(!target){closeSmartEditor();return}
      const tctx=target.getContext("2d");
      tctx.clearRect(0,0,target.width,target.height);
      tctx.drawImage(edited,0,0);
      const newVersion=(layer.smart.version||1)+1;
      for(const other of layers){
        if(other.smart?.sourceId===sourceId){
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
    const folderIds=new Set(layers.filter(l=>l.isFolder).map(l=>l.id));
    const units=[];
    for(const l of layers){
      if(l.isFolder){
        const kids=layers.filter(x=>!x.isFolder&&x.folderId===l.id);
        units.push({folder:l,list:[...kids,l]});
      }else if(!l.folderId||!folderIds.has(l.folderId))units.push({folder:null,list:[l]});
    }
    return units;
  }
  function flattenUnits(units){
    const out=[];
    for(const u of units){if(u.folder)out.push(...u.list.slice(0,-1),u.folder);else out.push(u.list[0])}
    return out;
  }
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
    if(bg&&next[0]!==bg){toast("背景图层必须位于最底部");return false}
    if(next.length===layers.length&&next.every((l,i)=>l===layers[i])){toast("已到达图层顺序边界");return false}
    const active=activeLayer();
    layers=next;
    activeIdx=active?layers.indexOf(active):-1;
    changed(label);return true;
  }
  function moveSelectedLayers(dir){
    if(!layers.length)return;
    if(layers.some(l=>l.background&&chosen(l))){toast("背景图层不能调整顺序");return}
    if(!layers.some(chosen)){toast("请先选择图层");return}
    const units=rootLayerUnits().map(u=>{
      if(!u.folder)return {folder:null,list:u.list,sel:chosen(u.list[0])};
      const folderSel=chosen(u.folder),kids=u.list.slice(0,-1);
      const kidUnits=kids.map(k=>({list:[k],sel:!folderSel&&chosen(k)}));
      const ordered=reorderUnits(kidUnits,dir);
      return {folder:u.folder,list:[...ordered.map(x=>x.list[0]),u.folder],sel:folderSel};
    });
    const label=dir==="top"?"图层置顶":dir==="bottom"?"图层置底":dir==="up"?"上移一层":"下移一层";
    applyRootUnits(reorderUnits(units,dir),label);
  }
  function groupSelected(){
    if(!layers.length)return;
    const units=rootLayerUnits();
    const picked=units.filter(u=>!u.folder&&chosen(u.list[0]));
    if(!picked.length){toast("请选择要编组的普通图层（暂不支持嵌套编组）");return}
    const f=createLayer("组 "+(layers.filter(l=>l.isFolder).length+1),"transparent",{isFolder:true});
    const kids=picked.flatMap(u=>u.list),top=picked.at(-1);
    const pos=units.slice(0,units.indexOf(top)).filter(u=>!picked.includes(u)).length;
    const remain=units.filter(u=>!picked.includes(u));
    for(const k of kids)k.folderId=f.id;
    remain.splice(pos,0,{folder:f,list:[...kids,f]});
    layers=flattenUnits(remain);focusLayers([f]);changed("编组图层");
  }
  function ungroupSelected(){
    const units=rootLayerUnits();
    const picked=units.filter(u=>u.folder&&(chosen(u.folder)||u.list.some(k=>k!==u.folder&&chosen(k))));
    if(!picked.length){toast("请先选择要取消编组的图层组");return}
    const out=[];
    for(const u of units){
      if(!picked.includes(u)){out.push(u);continue}
      for(const k of u.list){if(k===u.folder)continue;k.folderId=0;out.push({folder:null,list:[k]})}
    }
    const anchor=picked[0].list.find(k=>k!==picked[0].folder);
    layers=flattenUnits(out);
    activeIdx=anchor?layers.indexOf(anchor):Math.max(0,Math.min(layers.length-1,layers.length-1));
    multi.clear();editingMask=false;
    changed("取消编组");
  }
  function selectAdjacentLayer(dir,extend){
    const rows=[];
    for(let i=layers.length-1;i>=0;i--){const l=layers[i];if(parent(l)?.folded)continue;rows.push(l)}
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
  function mergeVisibleLayers(){
    commitTransform();commitTextEdit();
    const hiddenFolders=new Set(layers.filter(l=>l.isFolder&&!l.visible).map(l=>l.id));
    const isVis=l=>!l.isFolder&&l.visible&&l.opacity>0&&!hiddenFolders.has(l.folderId);
    const visCount=layers.filter(isVis).length;
    if(visCount<2){toast("至少需要 2 个可见图层才能合并可见图层");return}
    const merged=createLayer("合并可见图层","transparent");
    merged.ctx.drawImage(display,0,0);
    const kept=layers.filter(l=>!isVis(l)&&!(l.isFolder&&l.visible));
    kept.push(merged);
    layers=kept;focusLayers([merged]);
    changed("合并可见图层");toast("已合并可见图层（隐藏图层已保留）");
  }
  function flattenImage(){
    commitTransform();commitTextEdit();
    if(layers.length<=1)return;
    const hasHidden=layers.some(l=>!l.isFolder&&!l.visible);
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
    const map=new Map(layers.map(x=>[x.id,x.visible]));
    for(const x of layers){
      if(x===l)x.visible=true;
      else if(l.folderId&&x.id===l.folderId)x.visible=true;
      else if(l.isFolder&&x.folderId===l.id)x.visible=true;
      else x.visible=false;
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
      l.textData&&{label:"栅格化文字",run:()=>{commitTextEdit();l.textData=null;changed("栅格化文字")}},
      {label:l.smart?"编辑智能对象内容…":"转换为智能对象",disabled:l.isFolder||!!l.adjustment,run:()=>l.smart?openSmartEditor(l):convertToSmartObject(l)},
      {label:"栅格化智能对象",disabled:!l.smart,run:()=>rasterizeSmartLayers([l])},
      l.adjustment&&{label:"编辑调整…",run:()=>toneDialog(l.adjustment.kind,l)},
      canFx&&{label:"拷贝图层样式",disabled:!hasFx,run:()=>{copiedFX=cloneFX(l.fx);toast("已拷贝图层样式")}},
      canFx&&{label:"粘贴图层样式",disabled:!copiedFX,run:()=>{for(const t of targets()){if(!t.adjustment)t.fx=cloneFX(copiedFX)}changed("粘贴图层样式");toast("已粘贴图层样式")}},
      canFx&&hasFx&&{label:"清除图层样式",run:()=>{l.fx=defaultFX();changed("清除图层样式")}},
      "---",
      {label:"新建图层",kbd:"Alt+Shift+Ctrl+N",run:()=>$("ps-layer-add").click()},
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
      {label:"向下合并",kbd:"Ctrl+E",disabled:activeIdx<=0,run:()=>$("ps-layer-merge").click()},
      {label:"合并可见图层",kbd:"Ctrl+Shift+E",run:mergeVisibleLayers},
      {label:"拼合图像",disabled:layers.length<=1,run:flattenImage},
      "---",
      {label:"重命名",run:()=>rename(l)},
      {label:l.visible?"隐藏图层":"显示图层",run:()=>{l.visible=!l.visible;changed("图层可见性")}},
      canFx&&{label:l.alphaLock?"取消锁定透明像素":"锁定透明像素",run:()=>{l.alphaLock=!l.alphaLock;changed("锁定透明像素")}},
      !l.isFolder&&{label:l.lockPos?"取消锁定位置":"锁定位置",run:()=>{l.lockPos=!l.lockPos;changed("锁定位置")}},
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
      case "shape":return !!l.shapeData;
      case "smart":return !!l.smart;
      case "adjust":return !!l.adjustment;
      case "folder":return !!l.isFolder;
      case "fx":return !l.isFolder&&hasAnyFX(l.fx);
      case "mask":return !!l.mask;
      case "locked":return !!(l.alphaLock||l.lockPos);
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
  $("ps-alpha").onclick=()=>{const l=activeLayer();l.alphaLock=!l.alphaLock;changed("锁定透明像素")};
  $("ps-fill").oninput=e=>{activeLayer().fx.fillOpacity=+e.target.value;syncLayerControls();render()};
  $("ps-fill").onchange=()=>pushHistory("图层填充");
  function renderLayerList(){
    const frag=document.createDocumentFragment();
    const q=layerSearchQuery.trim().toLowerCase(),filtering=!!q||!!layerFilter;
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
      else if(parent(l)?.folded)continue;
      const el=document.createElement("div");
      el.className="ps-layer-item"+(i===activeIdx?" is-active":"")+(l.visible?"":" is-hidden")+(l.isFolder?" is-folder":"")+(l.folderId?" in-folder":"")+(l.background?" is-background":"");
      el.dataset.id=l.id;el.dataset.idx=i;el.draggable=!matchMedia("(pointer:coarse)").matches;

      el.ondragstart=e=>{dragLayerIdx=i;dragDupAlt=!!e.altKey;dragFxLayer=null;try{e.dataTransfer.setData("text/plain",String(l.id));e.dataTransfer.effectAllowed="copyMove"}catch{}};
      el.ondragover=e=>{e.preventDefault();try{e.dataTransfer.dropEffect=(dragFxLayer||dragDupAlt||e.altKey)?"copy":"move"}catch{}el.classList.add("is-dragover")};
      el.ondragleave=()=>el.classList.remove("is-dragover");
      el.ondragend=()=>{dragLayerIdx=-1;dragDupAlt=false;dragFxLayer=null;el.classList.remove("is-dragover")};
      el.ondrop=e=>{
        e.preventDefault();el.classList.remove("is-dragover");
        const r=el.getBoundingClientRect(),pos=(e.clientY-r.top)/r.height,above=pos<.5,into=pos>.2&&pos<.8;
        const alt=!!e.altKey||dragDupAlt;
        if(dragFxLayer){
          const src=dragFxLayer;dragFxLayer=null;dragDupAlt=false;
          if(!alt){if(src!==l)toast("按住 Alt 拖动 fx 可把图层样式复制到该图层");return}
          copyLayerStyleTo(src,l);return;
        }
        const src=layers[dragLayerIdx];dragLayerIdx=-1;dragDupAlt=false;
        if(!src)return;
        if(alt){duplicateLayerForDrag(src,l,above,into);return}
        reorder(src,l,above,into);
      };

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
        if(prefs.lazyThumbs&&l._thumbCache&&i!==activeIdx){
          tc.getContext("2d").drawImage(l._thumbCache,0,0);
        }else{
          tc.getContext("2d").drawImage(l.canvas,0,0,76,60);
          if(prefs.lazyThumbs){
            if(!l._thumbCache){l._thumbCache=makeCanvas(76,60)}
            const tcx=l._thumbCache.getContext("2d");tcx.clearRect(0,0,76,60);tcx.drawImage(l.canvas,0,0,76,60);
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
          mc.getContext("2d").drawImage(l.mask,0,0,56,60);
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

      if(hasAnyFX(l.fx)){
        const fxTag=document.createElement("span");fxTag.className="ps-layer-fx-tag";fxTag.draggable=true;fxTag.setAttribute("role","button");fxTag.tabIndex=0;
        fxTag.textContent="fx";fxTag.title="点击编辑图层样式 · 按住 Alt 拖动到其他图层可复制图层样式";
        fxTag.onclick=e=>{e.stopPropagation();activeIdx=i;openStyleDialog(l)};
        fxTag.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();e.stopPropagation();activeIdx=i;openStyleDialog(l)}};
        fxTag.ondragstart=e=>{
          e.stopPropagation();dragFxLayer=l;dragLayerIdx=-1;dragDupAlt=!!e.altKey;
          try{e.dataTransfer.effectAllowed="copy";e.dataTransfer.setData("text/plain","fx:"+l.id)}catch{}
          el.classList.add("is-fx-dragging");
        };
        fxTag.ondragend=e=>{e.stopPropagation();dragFxLayer=null;dragLayerIdx=-1;dragDupAlt=false;el.classList.remove("is-fx-dragging")};
        el.append(fxTag);
      }

      if(l.background||l.alphaLock||l.lockPos){
        const lock=document.createElement("button");
        lock.type="button";lock.className="ps-layer-lock";
        const lockTip=l.background?"背景图层已锁定 · 点击右侧锁图标转换":"图层已锁定 · 点击解除锁定";
        lock.title=lockTip;lock.setAttribute("aria-label",lockTip);
        lock.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/><circle cx="12" cy="15.5" r="1.3" fill="currentColor" stroke="none"/></svg>';
        lock.onclick=e=>{
          e.stopPropagation();
          if(l.background){convertBackgroundToNormal(l);toast("已转换为普通图层「图层 0」")}
          else{l.alphaLock=false;l.lockPos=false;changed("解除图层锁定")}
        };
        el.append(lock);
      }

      el.onclick=e=>{
        if(el._lpFired){el._lpFired=false;e.preventDefault();e.stopPropagation();return}
        selectRow(l,e.ctrlKey||e.metaKey||e.shiftKey);
      };
      // 触屏图层：长按后拖动 = 排序；长按后原地松手 = 右键菜单；未长按直接滑动 = 正常滚动
      let lpT=0,lp0=null,lpId=null,lpFired=false,lpActive=false,lpDragging=false,lpScrolling=false,lpScrollEl=null,lpScrollStart=0,lpGuard=false,lpGuardTimer=0,lpGhost=null,lpTargetEl=null,lpLast=null,lpAutoScroll=0;
      const removeGhost=()=>{if(lpGhost){lpGhost.remove();lpGhost=null}};
      const clearDropMark=()=>{if(lpTargetEl){lpTargetEl.classList.remove("is-dragover");lpTargetEl=null}};
      const endPressVisual=()=>{
        clearTimeout(lpT);lpT=0;
        clearInterval(lpAutoScroll);lpAutoScroll=0;
        removeGhost();clearDropMark();
        el.classList.remove("is-longpress","is-touch-dragging");
        try{el.style.touchAction=""}catch{}
      };
      const releaseGuard=()=>{clearTimeout(lpGuardTimer);lpGuardTimer=setTimeout(()=>{lpGuard=false},700)};
      const abortPress=()=>{endPressVisual();lp0=null;lpId=null;lpActive=false;lpDragging=false;lpScrolling=false;lpScrollEl=null;lpLast=null;releaseGuard()};
      const findLayerScroller=()=>{
        let n=el.parentElement;
        while(n&&n!==document.body){
          const cs=getComputedStyle(n);
          if(/(auto|scroll)/.test(cs.overflowY)&&n.scrollHeight>n.clientHeight+1)return n;
          n=n.parentElement;
        }
        return null;
      };
      const rowAtPoint=(x,y)=>{
        const t=document.elementFromPoint(x,y)?.closest?.(".ps-layer-item");
        return t&&layerListEl.contains(t)&&t!==el?t:null;
      };
      const markDrop=(x,y)=>{
        const t=rowAtPoint(x,y);
        if(t===lpTargetEl)return;
        clearDropMark();
        if(t){lpTargetEl=t;t.classList.add("is-dragover")}
      };
      const moveGhost=()=>{
        if(!lpGhost||!lpLast)return;
        lpGhost.style.top=(lpLast.y-(lpGhost._hh||lpGhost.offsetHeight||40)/2)+"px";
      };
      el.oncontextmenu=e=>{
        if(lpGuard){e.preventDefault();return}
        layerMenu(e,l);
      };
      el.addEventListener("pointerdown",e=>{
        if(e.pointerType!=="touch"||e.button>0)return;
        if(e.target.closest("button,input,select,textarea,.ps-layer-fx-tag"))return;
        endPressVisual();
        lpFired=false;el._lpFired=false;lpActive=false;lpDragging=false;lpScrolling=false;lpScrollEl=null;lpLast=null;lp0={x:e.clientX,y:e.clientY};lpId=e.pointerId;lpGuard=true;clearTimeout(lpGuardTimer);
        try{el.setPointerCapture(e.pointerId)}catch{}
        lpT=setTimeout(()=>{
          lpT=0;if(!lp0||e.pointerId!==lpId)return;
          lpActive=true;el.classList.add("is-longpress");
          try{navigator.vibrate?.(8)}catch{}
        },460);
      },{passive:false});
      el.addEventListener("pointermove",e=>{
        if(e.pointerId!==lpId||!lp0)return;
        const dist=Math.hypot(e.clientX-lp0.x,e.clientY-lp0.y);
        if(!lpActive){
          if(dist<=8)return;
          // 未长按直接滑动：手动滚动图层列表（触屏图层行 touch-action:none 以让长按拖动不被浏览器滚动手势取消）
          if(!lpScrolling){lpScrolling=true;clearTimeout(lpT);lpT=0;lpScrollEl=findLayerScroller();lpScrollStart=lpScrollEl?lpScrollEl.scrollTop:0;el._lpFired=true;suppressMenuClickUntil=performance.now()+360;setTimeout(()=>{el._lpFired=false},380)}
          try{e.preventDefault()}catch{}
          if(lpScrollEl)lpScrollEl.scrollTop=lpScrollStart-(e.clientY-lp0.y);
          return;
        }
        // 已进入长按：阻止页面滚动/合成右键，可开始拖动排序
        try{e.preventDefault()}catch{}
        lpLast={x:e.clientX,y:e.clientY};
        if(!lpDragging&&dist>6){
          lpDragging=true;el.classList.add("is-touch-dragging");
          const r=el.getBoundingClientRect(),g=el.cloneNode(true);
          g.classList.add("ps-layer-drag-ghost");g.classList.remove("is-active","is-dragover","is-longpress","is-touch-dragging","in-folder");
          g.style.width=r.width+"px";g.style.left=r.left+"px";g.style.top=(e.clientY-r.height/2)+"px";
          document.body.append(g);lpGhost=g;lpGhost._hh=r.height;
          const sc=el.closest("#ps-block-layers")||layerListEl;
          if(sc&&sc.scrollHeight>sc.clientHeight+1){
            lpAutoScroll=setInterval(()=>{
              if(!lpDragging||!lpLast||!sc.isConnected)return;
              const sr=sc.getBoundingClientRect();
              if(lpLast.y<sr.top+54)sc.scrollTop-=14;
              else if(lpLast.y>sr.bottom-54)sc.scrollTop+=14;
              markDrop(lpLast.x,lpLast.y);
            },16);
          }
        }
        if(lpDragging){moveGhost();markDrop(e.clientX,e.clientY)}
      },{passive:false});
      el.addEventListener("pointerup",e=>{
        if(e.pointerId!==lpId)return;
        const wasActive=lpActive,wasDragging=lpDragging,wasScrolling=lpScrolling,start=lp0,last=lpLast,targetEl=lpTargetEl;
        endPressVisual();lp0=null;lpId=null;lpActive=false;lpDragging=false;lpScrolling=false;lpScrollEl=null;lpLast=null;
        try{el.releasePointerCapture(e.pointerId)}catch{}
        if(wasScrolling){
          el._lpFired=true;suppressMenuClickUntil=performance.now()+360;setTimeout(()=>{el._lpFired=false},380);
        }else if(wasDragging){
          el._lpFired=true;suppressMenuClickUntil=performance.now()+420;setTimeout(()=>{el._lpFired=false},380);
          if(targetEl&&layerListEl.contains(targetEl)&&targetEl!==el){
            const tgt=layers[Number(targetEl.dataset.idx)];
            if(tgt){
              const r=targetEl.getBoundingClientRect(),pos=((last?last.y:e.clientY)-r.top)/Math.max(1,r.height),above=pos<.5,into=pos>.2&&pos<.8;
              reorder(l,tgt,above,into);
            }
          }
        }else if(wasActive){
          el._lpFired=true;suppressMenuClickUntil=performance.now()+420;setTimeout(()=>{el._lpFired=false},380);
          layerMenu({preventDefault(){},stopPropagation(){},clientX:start?start.x:e.clientX,clientY:start?start.y:e.clientY,target:el},l);
        }
        releaseGuard();
      },{passive:false});
      el.addEventListener("pointercancel",abortPress,{passive:false});
      el.addEventListener("pointerleave",e=>{if(e.pointerId===lpId&&!lpActive)abortPress()},{passive:false});
      el.ondblclick=e=>{
        if(e.target.closest("b"))return rename(l);
        if(e.target.closest("button,.mask-thumb"))return;
        if(l.adjustment)return toneDialog(l.adjustment.kind,l);
        if(l.smart&&e.target.closest(".main-thumb")){
          openSmartEditor(l);return;
        }
        if(l.textData&&e.target.closest(".main-thumb")){
          setTool("text");const t=l.textData;openTextEditor(t.x,t.y,t.w,t.h,l);
        }else if(!l.isFolder)openStyleDialog(l);
      };
      frag.append(el);
    }
    layerListEl.replaceChildren(frag);
    if(filtering&&!layerListEl.childElementCount){
      const em=document.createElement("div");em.className="ps-layer-empty";
      em.textContent=q?"没有匹配「"+layerSearchQuery.trim()+"」的图层":"没有符合筛选条件的图层";
      layerListEl.append(em);
    }
    syncLayerControls();
  }

  /* ---------- 绘图核心：画笔 / 橡皮 / 仿制图章 / 局部打码 / 油漆桶 / 魔棒 ---------- */
  const BRUSH_PRESETS=[
    {id:"soft-round",name:"柔边圆",shape:"round",hard:0},
    {id:"hard-round",name:"硬边圆",shape:"round",hard:100},
    {id:"soft-square",name:"柔边方",shape:"square",hard:0},
    {id:"hard-square",name:"硬边方（正方形）",shape:"square",hard:100},
    {id:"hard-round-pressure",name:"硬边圆 压力大小",shape:"round",hard:100,pressureSize:true},
    {id:"soft-round-pressure",name:"柔边圆 压力不透明度",shape:"round",hard:0,pressureOp:true},
    {id:"hard-square-pressure",name:"硬边方 压力不透明度",shape:"square",hard:100,pressureOp:true}
  ];
  function findBrushPreset(id){return BRUSH_PRESETS.find(p=>p.id===id)||BRUSH_PRESETS[0]}
  const brushMaskCache=new Map();
  function brushMask(shape,size,hard){
    const key=(shape==="square"?"sq":"rd")+"|"+Number(size).toFixed(2)+"|"+Math.round(clamp(hard,0,100));
    if(brushMaskCache.has(key))return brushMaskCache.get(key);
    // 1px 笔尖：严格只占一个像素，不再用 2×2 蒙版或抗锯齿扩散成好几个像素
    if(size<=1.5){
      const c1=makeCanvas(1,1),x1=c1.getContext("2d"),im1=x1.createImageData(1,1);
      im1.data[0]=255;im1.data[1]=255;im1.data[2]=255;im1.data[3]=255;x1.putImageData(im1,0,0);
      if(brushMaskCache.size>70)brushMaskCache.clear();
      brushMaskCache.set(key,c1);return c1;
    }
    const dim=Math.max(1,Math.ceil(size)+1),c=makeCanvas(dim,dim),cx=c.getContext("2d"),img=cx.createImageData(dim,dim),d=img.data;
    const r=Math.max(0.5,size/2),c0=dim/2,hr=clamp(hard/100,0,1);
    for(let y=0;y<dim;y++)for(let x=0;x<dim;x++){
      const dx=x+0.5-c0,dy=y+0.5-c0;
      const dist=shape==="square"?Math.max(Math.abs(dx),Math.abs(dy)):Math.hypot(dx,dy);
      let a=0;
      if(dist<=r){
        if(hr>=0.995){
          a=shape==="square"?clamp(Math.min(r-Math.abs(dx),r-Math.abs(dy))+0.5,0,1):clamp(r-dist+0.5,0,1);
        }else{
          const inner=r*hr;
          if(dist<=inner)a=1;
          else{const t=clamp((dist-inner)/Math.max(0.001,r-inner),0,1);a=1-t*t*(3-2*t)}
        }
      }
      const i=(y*dim+x)*4;d[i]=255;d[i+1]=255;d[i+2]=255;d[i+3]=Math.round(clamp(a,0,1)*255);
    }
    cx.putImageData(img,0,0);
    if(brushMaskCache.size>70)brushMaskCache.clear();
    brushMaskCache.set(key,c);return c;
  }
  let brushTint=null;
  function stampBrush(ctx,x,y,size,hardness,opacity,color,erase,shape,flow,mode,extraAlpha){
    const shapeSafe=shape==="square"?"square":"round";
    const mask=brushMask(shapeSafe,size,hardness),dim=mask.width;
    const alpha=clamp((opacity/100)*((flow??100)/100)*(extraAlpha??1),0,1);
    if(alpha<=0)return;
    ctx.save();
    ctx.globalAlpha=alpha;
    const single=size<=1.5;
    if(single)ctx.imageSmoothingEnabled=false;
    const dx=single?Math.floor(x):Math.round((x-dim/2)*100)/100,dy=single?Math.floor(y):Math.round((y-dim/2)*100)/100;
    if(erase){
      ctx.globalCompositeOperation="destination-out";ctx.drawImage(mask,dx,dy);
    }else{
      if(!brushTint)brushTint=document.createElement("canvas");
      if(brushTint.width!==dim||brushTint.height!==dim){brushTint.width=dim;brushTint.height=dim}
      const tc=brushTint.getContext("2d");
      tc.globalCompositeOperation="source-over";tc.clearRect(0,0,dim,dim);
      tc.drawImage(mask,0,0);
      tc.globalCompositeOperation="source-in";tc.fillStyle=color;tc.fillRect(0,0,dim,dim);
      ctx.globalCompositeOperation=mode||"source-over";
      ctx.drawImage(brushTint,dx,dy);
    }
    ctx.restore();
  }
  function strokeLine(ctx,x0,y0,x1,y1,size,hardness,opacity,color,erase,shape,flow,mode,spacing,extraAlpha){
    const dist=Math.hypot(x1-x0,y1-y0),step=Math.max(0.75,size*clamp((spacing??18)/100,0.02,2)),n=Math.max(1,Math.ceil(dist/step));
    withSelection(ctx,c=>{for(let i=0;i<=n;i++){const t=i/n;stampBrush(c,x0+(x1-x0)*t,y0+(y1-y0)*t,size,hardness,opacity,color,erase,shape,flow,mode,extraAlpha)}});
  }
  /* 画笔/橡皮擦的“单笔不透明度封顶”笔画引擎（Photoshop 语义）：
     同一笔内先按流量累积覆盖率，再整笔按不透明度一次性合成；同一笔来回涂不会超过设定不透明度，流量只负责笔内累积。 */
  function brushCoverageStamp(act,x,y,size,mul){
    const pad=Math.ceil(size*0.5)+3;
    for(const [sx,sy] of symmetryPoints(x,y)){
      stampBrush(act.covCtx,sx,sy,size,act.hd,100,act.erase?"#ffffff":act.col,false,act.shape,act.flow,"source-over",mul);
      if(act.dirty){
        if(sx-pad<act.dirty.x0)act.dirty.x0=sx-pad;if(sx+pad>act.dirty.x1)act.dirty.x1=sx+pad;
        if(sy-pad<act.dirty.y0)act.dirty.y0=sy-pad;if(sy+pad>act.dirty.y1)act.dirty.y1=sy+pad;
      }else act.dirty={x0:sx-pad,y0:sy-pad,x1:sx+pad,y1:sy+pad};
    }
  }
  function brushCoverageLine(act,x0,y0,x1,y1,size,mul){
    const dist=Math.hypot(x1-x0,y1-y0),step=Math.max(0.75,size*clamp((act.spacing??18)/100,0.02,2)),n=Math.max(1,Math.ceil(dist/step));
    for(let i=0;i<=n;i++){const t=i/n;brushCoverageStamp(act,x0+(x1-x0)*t,y0+(y1-y0)*t,size,mul)}
  }
  function applyBrushCoverage(act){
    if(!act||!act.drawCtx||!act.base||!act.cov)return;
    const al=activeLayer();
    if(act.erase&&al&&act.drawCtx===al.ctx)dropLayerSolid(al);
    const locked=!!al?.alphaLock&&act.drawCtx===al.ctx;
    const dirty=act.dirty;act.dirty=null;
    if(!selection&&!locked&&dirty){
      // 只重绘本帧新增笔触覆盖的小块区域，大画布画笔不再每帧整幅复制底图和覆盖率画布
      const x0=clamp(Math.floor(dirty.x0),0,W),y0=clamp(Math.floor(dirty.y0),0,H),x1=clamp(Math.ceil(dirty.x1),0,W),y1=clamp(Math.ceil(dirty.y1),0,H);
      if(x1>x0&&y1>y0){
        const c=act.drawCtx,sw=x1-x0,sh=y1-y0,alpha=clamp((act.op??100)/100,0,1);
        c.save();
        c.globalCompositeOperation="source-over";c.globalAlpha=1;c.imageSmoothingEnabled=false;
        c.clearRect(x0,y0,sw,sh);
        c.drawImage(act.base,x0,y0,sw,sh,x0,y0,sw,sh);
        if(alpha>0){
          if(act.erase){c.globalCompositeOperation="destination-out";c.globalAlpha=alpha;c.drawImage(act.cov,x0,y0,sw,sh,x0,y0,sw,sh)}
          else{c.globalCompositeOperation=act.mode||"source-over";c.globalAlpha=alpha;c.drawImage(act.cov,x0,y0,sw,sh,x0,y0,sw,sh)}
        }
        c.restore();
      }
      alphaBoundsCache.delete(act.drawCtx.canvas);
      return;
    }
    withSelection(act.drawCtx,c=>{
      c.save();
      c.globalCompositeOperation="source-over";c.globalAlpha=1;c.imageSmoothingEnabled=false;
      c.clearRect(0,0,W,H);
      c.drawImage(act.base,0,0);
      const alpha=clamp((act.op??100)/100,0,1);
      if(alpha>0){
        if(act.erase){c.globalCompositeOperation="destination-out";c.globalAlpha=alpha;c.drawImage(act.cov,0,0)}
        else{c.globalCompositeOperation=act.mode||"source-over";c.globalAlpha=alpha;c.drawImage(act.cov,0,0)}
      }
      c.restore();
    });
    alphaBoundsCache.delete(act.drawCtx.canvas);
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
    let r=0,g=0,b=0,n=0;try{const d=base.getContext("2d").getImageData(x0,y0,x1-x0,y1-y0).data;for(let i=0;i<d.length;i+=16){r+=d[i];g+=d[i+1];b+=d[i+2];n++}}catch{}
    return n?[r/n,g/n,b/n]:hexToRgb(fgColor);
  }
  function colorToolStamp(act,x,y,size){
    const cctx=act.drawCtx,rad=Math.max(0.5,size/2);
    const x0=Math.max(0,Math.floor(x-rad)),y0=Math.max(0,Math.floor(y-rad)),x1=Math.min(W,Math.ceil(x+rad)),y1=Math.min(H,Math.ceil(y+rad));
    if(x1<=x0||y1<=y0)return;
    const bw=x1-x0,bh=y1-y0;
    let img,sel=null;
    try{img=act.base.getContext("2d").getImageData(x0,y0,bw,bh)}catch{return}
    if(selection?.mask){try{sel=selection.mask.getContext("2d").getImageData(x0,y0,bw,bh).data}catch{}}
    const d=img.data,inner=act.type==="replaceColor"?clamp(act.hd/100,0,0.98):clamp(act.hd/100,0,0.98);
    const [fh,fs,fl]=rgbToHsl(...act.fgRGB),tol=clamp(act.tol/100,0,1);
    let mr=act.mixCol?.[0]??act.fgRGB[0],mg=act.mixCol?.[1]??act.fgRGB[1],mb=act.mixCol?.[2]??act.fgRGB[2];
    for(let py=0;py<bh;py++){
      const dy=(y0+py+0.5-y)/rad;
      for(let px=0;px<bw;px++){
        const dx=(x0+px+0.5-x)/rad,dist=Math.hypot(dx,dy);if(dist>1)continue;
        const i=(py*bw+px)*4;if(d[i+3]<8)continue;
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
          tr=res[0];tg=res[1];tb=res[2];a*=act.opacity;
        }else{
          const flw=act.flow/100;a*=cov*flw;tr=mr;tg=mg;tb=mb;
        }
        d[i]=Math.round(r+(tr-r)*a);d[i+1]=Math.round(g+(tg-g)*a);d[i+2]=Math.round(b+(tb-b)*a);d[i+3]=255;
      }
    }
    cctx.putImageData(img,x0,y0);
  }
  function colorToolLine(act,x0,y0,x1,y1,size){
    const dist=Math.hypot(x1-x0,y1-y0),step=Math.max(2,size*0.18),n=Math.max(1,Math.min(140,Math.ceil(dist/step)));
    for(let i=1;i<=n;i++){
      const t=i/n,x=x0+(x1-x0)*t,y=y0+(y1-y0)*t;
      if(act.type==="mixer"){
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
  function applyPencilCoverage(act){
    if(!act||!act.drawCtx||!act.base||!act.cov)return;
    const al=activeLayer();
    if(act.erase&&al&&act.drawCtx===al.ctx)dropLayerSolid(al);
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
    if(protectText(false))return;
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
      if(l.adjustment){nl.adjustment=structuredClone(l.adjustment)}else nl.ctx.drawImage(l.canvas,0,0);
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
  const FILTER_DEFS={
    gaussian:{name:"高斯模糊",fields:[["radius","半径",0,80,1," px",8]]},
    motion:{name:"动感模糊",detail:true,fields:[["angle","角度",-180,180,1,"°",0],["distance","距离",1,2000,1," px",30]]},
    radial:{name:"径向模糊",fields:[["amount","数量",1,120,1," px",24]]},
    spin:{name:"径向模糊（旋转）",fields:[["angle","角度",1,180,1,"°",30]]},
    box:{name:"方框模糊",fields:[["radius","半径",1,60,1," px",6]]},
    usm:{name:"USM 锐化",fields:[["amount","数量",1,300,1,"%",100],["radius","半径",1,40,1," px",4],["threshold","阈值",0,100,1,"",0]]},
    smartSharpen:{name:"智能锐化",fields:[["amount","数量",1,300,1,"%",120],["radius","半径",1,30,1," px",4],["reduceNoise","减少杂色",0,100,1,"%",10]]},
    sharpen:{name:"锐化",fields:[["amount","数量",1,300,1,"%",80],["radius","半径",1,10,1," px",2]]},
    noise:{name:"添加杂色",fields:[["amount","数量",1,100,1,"%",20]]},
    dust:{name:"蒙尘与划痕",fields:[["radius","半径",1,6,1," px",2],["threshold","阈值",0,120,1,"",18]]},
    median:{name:"中间值",fields:[["radius","半径",1,6,1," px",2]]},
    reduceNoise:{name:"减少杂色",detail:true,fields:[
      ["advanced","模式",0,1,1,"",0,["基本","高级"]],["strength","强度",0,10,1,"",6],["preserve","保留细节",0,100,1,"%",60],
      ["color","减少彩色杂色",0,100,1,"%",45],["sharpen","锐化细节",0,100,1,"%",20],
      ...["r","g","b"].flatMap(c=>[[c+"Strength","强度",0,10,1,"",0],[c+"Preserve","保留细节",0,100,1,"%",60]])
    ]},
    ripple:{name:"波纹",detail:true,fields:[["amount","数量",-999,999,1,"%",100],["size","大小",0,2,1,"",1,["小","中","大"]]]},
    pinch:{name:"挤压",detail:true,fields:[["amount","数量",-100,100,1,"%",40]]},
    spherize:{name:"球面化",fields:[["amount","数量",-100,100,1,"%",50]]},
    twirl:{name:"旋转扭曲",fields:[["angle","角度",-360,360,1,"°",90]]},
    wave:{name:"波浪",detail:true,fields:[
      ["generators","生成器数",1,999,1,"",5],["waveform","波形",0,2,1,"",0,["正弦","三角形","方形"]],
      ["minLength","最小波长",1,999,1," px",10],["maxLength","最大波长",1,999,1," px",120],
      ["minAmp","最小波幅",1,999,1," px",5],["maxAmp","最大波幅",1,999,1," px",35],
      ["horizontal","水平比例",0,100,1,"%",100],["vertical","垂直比例",0,100,1,"%",100],
      ["edge","未定义区域",0,1,1,"",0,["重复边缘像素","绕回"]]
    ]},
    mosaicP:{name:"马赛克",fields:[["size","单元格大小",2,100,1," px",12]]},
    halftone:{name:"彩色半调",fields:[["size","最大半径",2,24,1," px",6]]},
    pointillize:{name:"点状化",fields:[["size","单元格大小",2,30,1," px",6]]},
    findEdges:{name:"查找边缘",fields:[]},
    emboss:{name:"浮雕效果",fields:[["angle","角度",0,360,1,"°",135],["height","高度",1,10,1," px",3],["amount","数量",1,300,1,"%",100]]},
    solarize:{name:"曝光过度",fields:[]},
    wind:{name:"风",fields:[["amount","强度",1,100,1," px",18],["angle","方向",0,360,1,"°",0]]},
    clouds:{name:"云彩",fields:[["scale","缩放",10,240,1," px",80]]},
    diffClouds:{name:"分层云彩",fields:[["scale","缩放",10,240,1," px",80]]},
    lensFlare:{name:"镜头光晕",fields:[["x","光晕中心 X",0,100,1,"%",50],["y","光晕中心 Y",0,100,1,"%",50],["size","大小",10,300,1," px",140],["brightness","亮度",10,200,1,"%",120]]},
    highPass:{name:"高反差保留",fields:[["radius","半径",1,40,1," px",4]]},
    maximum:{name:"最大值",fields:[["radius","半径",1,20,1," px",2]]},
    minimum:{name:"最小值",fields:[["radius","半径",1,20,1," px",2]]},
    offset:{name:"位移",fields:[["dx","水平",-500,500,1," px",60],["dy","垂直",-500,500,1," px",60]]}
  };
  let filterState=null;
  const FILTER_HEAVY=new Set(["clouds","diffClouds","wind","motion","radial","spin","ripple","twirl","wave","pinch","spherize","maximum","minimum","lensFlare"]);
  // 波浪保留原尺寸和固定种子，避免预览与确认时的短波、方波和边缘位置发生变化。
  const FILTER_PREVIEW_PX={median:70000,dust:70000,clouds:130000,diffClouds:130000,wind:130000,motion:520000,ripple:520000,pinch:520000,reduceNoise:1048576,wave:Infinity,radial:180000,spin:180000,lensFlare:180000};
  function filterPreviewMaxPx(kind){return FILTER_PREVIEW_PX[kind]||(FILTER_HEAVY.has(kind)?180000:520000)}
  function canvasBlurData(src,w,h,sigma){
    const c=makeCanvas(w,h),ctx=c.getContext("2d",{willReadFrequently:true});
    ctx.putImageData(new ImageData(new Uint8ClampedArray(src),w,h),0,0);
    const pad=Math.max(2,Math.ceil(sigma*2));
    const ext=makeCanvas(w+pad*2,h+pad*2),ec=ext.getContext("2d",{willReadFrequently:true});
    drawPaddedImage(ec,c,w,h,pad);
    const out=makeCanvas(w,h),oc=out.getContext("2d",{willReadFrequently:true});
    drawBlurCanvas(oc,ext,-pad,-pad,Math.max(0.01,sigma));
    return oc.getImageData(0,0,w,h).data;
  }
  // 把边缘像素向外拉伸补齐，避免气泡/模糊采样到透明区域出现黑边；只需 1 次整图 + 8 条薄边，性能比 3x3 整图复制好很多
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
    for(const f of (FILTER_DEFS[kind]?.fields||[])){
      const val=Number(out[f[0]]);
      if(!Number.isFinite(val))continue;
      const unit=f[5]||"";
      if(unit.includes("px")&&f[0]!=="threshold")out[f[0]]=Math.max(f[2],val*scale);
    }
    return out;
  }
  function makeFilterPreviewSource(srcCanvas,kind){
    const {scale,pw,ph}=filterPreviewSize(kind),c=makeCanvas(pw,ph),ctx=c.getContext("2d",{willReadFrequently:true});
    ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality="high";
    ctx.drawImage(srcCanvas,0,0,W,H,0,0,pw,ph);
    return {canvas:c,pw,ph,scale,data:ctx.getImageData(0,0,pw,ph).data};
  }
  function boxBlurData(src,w,h,r){
    r=Math.max(0,Math.round(r));if(r<=0)return new Uint8ClampedArray(src);
    const tmp=new Float32Array(src.length),out=new Uint8ClampedArray(src.length),win=2*r+1;
    for(let y=0;y<h;y++){
      const row=y*w;
      for(let c=0;c<4;c++){
        let sum=0;for(let k=-r;k<=r;k++)sum+=src[(row+clamp(k,0,w-1))*4+c];
        for(let x=0;x<w;x++){
          tmp[(row+x)*4+c]=sum/win;
          sum+=src[(row+Math.min(w-1,x+r+1))*4+c]-src[(row+Math.max(0,x-r))*4+c];
        }
      }
    }
    for(let x=0;x<w;x++){
      for(let c=0;c<4;c++){
        let sum=0;for(let k=-r;k<=r;k++)sum+=tmp[(clamp(k,0,h-1)*w+x)*4+c];
        for(let y=0;y<h;y++){
          out[(y*w+x)*4+c]=sum/win;
          sum+=tmp[(Math.min(h-1,y+r+1)*w+x)*4+c]-tmp[(Math.max(0,y-r)*w+x)*4+c];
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
  function filterImageData(kind,p,w,h,src){
    const n=w*h,out=new Uint8ClampedArray(src);
    if(kind==="gaussian"){
      // 原生高斯模糊（Skia/GPU 加速）；sigma 约等于原三次盒式模糊的等效半径
      if(!(p.radius>0))return out;
      return new Uint8ClampedArray(canvasBlurData(src,w,h,Math.max(0.25,p.radius*0.55)));
    }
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
    if(kind==="box")return boxBlurData(src,w,h,p.radius);
    if(kind==="spin"){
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
    if(kind==="smartSharpen"||kind==="sharpen"){
      const blur=canvasBlurData(src,w,h,Math.max(0.35,p.radius*0.58)),amt=(p.amount||100)/100;
      for(let i=0;i<src.length;i+=4)for(let c=0;c<3;c++)out[i+c]=clamp(src[i+c]+(src[i+c]-blur[i+c])*amt,0,255);
      return out;
    }
    if(kind==="median"||kind==="dust"){
      const rr=Math.max(1,Math.min(6,Math.round(p.radius))),thr=kind==="dust"?p.threshold:0,count=(rr*2+1)**2,mid=count>>1;
      // 直方图中位数：比每像素排序 (2r+1)^2 个数快一个数量级，拖动滑杆时不再卡顿
      const hr=new Uint16Array(256),hg=new Uint16Array(256),hb=new Uint16Array(256);
      const median=h=>{let sum=0;for(let v=0;v<256;v++){sum+=h[v];if(sum>mid)return v}return 255};
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        hr.fill(0);hg.fill(0);hb.fill(0);
        const y0=Math.max(0,y-rr),y1=Math.min(h-1,y+rr),x0=Math.max(0,x-rr),x1=Math.min(w-1,x+rr);
        for(let yy=y0;yy<=y1;yy++){
          const row=yy*w;
          for(let xx=x0;xx<=x1;xx++){const q=(row+xx)*4;hr[src[q]]++;hg[src[q+1]]++;hb[src[q+2]]++}
        }
        const q=(y*w+x)*4,mr=median(hr),mg=median(hg),mb=median(hb);
        if(kind==="dust"){
          out[q]=Math.abs(src[q]-mr)>=thr?mr:src[q];
          out[q+1]=Math.abs(src[q+1]-mg)>=thr?mg:src[q+1];
          out[q+2]=Math.abs(src[q+2]-mb)>=thr?mb:src[q+2];
        }else{out[q]=mr;out[q+1]=mg;out[q+2]=mb}
        out[q+3]=src[q+3];
      }
      return out;
    }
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
      const cx=w/2,cy=h/2,maxR=Math.max(w,h)/2,ang=(p.angle||90)*Math.PI/180;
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
      const a=(p.angle||135)*Math.PI/180,dx=Math.round(Math.cos(a)*(p.height||3)),dy=Math.round(Math.sin(a)*(p.height||3)),k=(p.amount||100)/100;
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
    if(kind==="maximum"||kind==="minimum"){
      const rr=Math.max(1,Math.round(p.radius||2)),isMax=kind==="maximum";
      const tmp=new Uint8ClampedArray(src);
      for(let y=0;y<h;y++)for(let x=0;x<w;x++)for(let c=0;c<3;c++){
        let best=src[(y*w+x)*4+c];
        for(let k=-rr;k<=rr;k++){const v=src[(y*w+clamp(x+k,0,w-1))*4+c];best=isMax?Math.max(best,v):Math.min(best,v)}
        tmp[(y*w+x)*4+c]=best;
      }
      for(let y=0;y<h;y++)for(let x=0;x<w;x++)for(let c=0;c<3;c++){
        let best=tmp[(y*w+x)*4+c];
        for(let k=-rr;k<=rr;k++){const v=tmp[(clamp(y+k,0,h-1)*w+x)*4+c];best=isMax?Math.max(best,v):Math.min(best,v)}
        out[(y*w+x)*4+c]=best;
      }
      return out;
    }
    if(kind==="offset"){
      const dx=Math.round(p.dx||0),dy=Math.round(p.dy||0);
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const sx=((x-dx)%w+w)%w,sy=((y-dy)%h+h)%h,q=(y*w+x)*4,s0=(sy*w+sx)*4;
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
  function applyFilterPreviewToLayer(st,smallCanvas){
    const l=st.layer;
    if(selection?.mask){
      l.ctx.putImageData(st.base,0,0);
      const tmp=makeCanvas(W,H),tc=tmp.getContext("2d");
      tc.imageSmoothingEnabled=true;tc.imageSmoothingQuality="high";
      tc.drawImage(smallCanvas,0,0,W,H);
      tc.globalCompositeOperation="destination-in";tc.drawImage(maskOf(selection),0,0);
      l.ctx.drawImage(tmp,0,0);
    }else{
      l.ctx.clearRect(0,0,W,H);
      l.ctx.imageSmoothingEnabled=true;l.ctx.imageSmoothingQuality="high";
      l.ctx.drawImage(smallCanvas,0,0,W,H);
    }
  }
  function previewFilter(){
    if(!filterState)return;
    const st=filterState,{kind,params,layer,isSmart}=st;
    if(isSmart){
      layer.smart.preview={kind,params:{...params},seed:params._seed||1};
      renderSmartLayer(layer);st.drawPreview?.();render();return;
    }
    const pv=st.previewBase;if(!pv)return;
    if(st.def.detail){
      const zero=(kind==="pinch"||kind==="ripple")&&params.amount===0;
      st.previewFull=zero||pv.pw===W&&pv.ph===H;
      if(zero)layer.ctx.putImageData(st.base,0,0);
      else{
        const data=filterImageData(kind,scaledFilterParams(kind,params,pv.scale),pv.pw,pv.ph,pv.data);
        const image=new ImageData(data,pv.pw,pv.ph);
        if(selection||layer.alphaLock)layer.ctx.putImageData(st.base,0,0);
        withSelection(layer.ctx,ctx=>{
          if(st.previewFull){ctx.putImageData(image,0,0);return}
          pv.canvas.getContext("2d").putImageData(image,0,0);
          ctx.clearRect(0,0,W,H);ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality="high";
          ctx.drawImage(pv.canvas,0,0,W,H);
        });
      }
      st.dirty=false;st.drawPreview();render();return;
    }
    // 拖动滑杆时在降低后的分辨率上计算，避免大画布每个 input 事件都全量跑卷积；确定时再按原始分辨率应用一次。
    const out=filterImageData(kind,params,pv.pw,pv.ph,pv.data);
    const small=makeCanvas(pv.pw,pv.ph);
    small.getContext("2d").putImageData(new ImageData(out,pv.pw,pv.ph),0,0);
    applyFilterPreviewToLayer(st,small);
    st.previewFull=pv.pw===W&&pv.ph===H;st.dirty=false;
    render();
  }
  function scheduleFilterPreview(){
    if(!filterState||filterPreviewRaf)return;
    filterPreviewRaf=requestAnimationFrame(()=>{
      filterPreviewRaf=0;
      if(filterState)previewFilter();
    });
  }
  function detailFilterParams(def,source={}){
    const values={};
    for(const [key,,min,max,,,fallback] of def.fields){
      const value=source[key];
      values[key]=Number.isFinite(value)?clamp(Math.round(value),min,max):fallback;
    }
    return values;
  }
  function setupNoisePresets(st,controls,refresh){
    const key="ps-reduce-noise-presets-v1",{def,params}=st;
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
  function setupDetailFilter(st,wrap){
    const {kind,def,params}=st,controls=document.createElement("div"),fields=new Map();
    const s=Math.min(1,480/Math.max(W,H)),preview=makeCanvas(Math.max(1,Math.round(W*s)),Math.max(1,Math.round(H*s)));
    const tile=document.createElement("div");tile.className="ps-filt-preview";tile.append(preview);
    controls.className="ps-filt-controls";wrap.append(tile,controls);
    st.drawPreview=()=>{
      const c=preview.getContext("2d");c.clearRect(0,0,preview.width,preview.height);
      c.imageSmoothingQuality="high";c.drawImage(st.layer.canvas,0,0,preview.width,preview.height);
    };
    let syncPreset,syncDial,channelRow,channel;
    function sync(typing){
      for(const [key,{row,input,slider}] of fields){
        if(input!==typing)input.value=params[key];
        if(slider)slider.value=params[key];
        if(channel&&/^[rgb](Strength|Preserve)$/.test(key))row.hidden=!params.advanced||channel.value!==key[0];
      }
      if(channelRow)channelRow.hidden=!params.advanced;
      syncDial?.(params.angle);
    }
    function refresh(typing){sync(typing);st.dirty=true;scheduleFilterPreview()}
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
    if(kind==="reduceNoise")syncPreset=setupNoisePresets(st,controls,refresh);
    if(kind==="motion")syncDial=setupMotionDial(controls,change);
    for(const [key,title,min,max,step,unit,,choices] of def.fields){
      if(key==="rStrength"){
        channelRow=document.createElement("label");channelRow.className="ps-filt-select ps-filt-channel";
        channelRow.innerHTML=`<span>分通道</span><select><option value="r">红</option><option value="g">绿</option><option value="b">蓝</option></select>`;
        channel=channelRow.querySelector("select");channel.onchange=()=>sync();controls.append(channelRow);
      }
      const row=document.createElement(choices?"label":"div");row.className=choices?"ps-filt-select":"ps-filt-number";
      row.dataset.filterField=key;
      const caption=document.createElement("span");caption.textContent=title;row.append(caption);
      if(choices){
        const input=document.createElement("select");choices.forEach((v,i)=>input.add(new Option(v,String(i))));
        input.onchange=()=>change(key,+input.value);row.append(input);fields.set(key,{row,input});
      }else{
        const slider=document.createElement("input"),input=document.createElement("input"),suffix=document.createElement("span");
        slider.type="range";input.type="number";suffix.textContent=unit;
        for(const el of [slider,input]){
          el.min=min;el.max=max;el.step=step;el.setAttribute("aria-label",title);
          el.oninput=()=>{if(Number.isFinite(el.valueAsNumber))change(key,clamp(Math.round(el.valueAsNumber),min,max),el===input?input:null)};
        }
        if(kind==="wave"&&/^(min|max)(Amp|Length)$/.test(key)){
          const peer=(key.startsWith("min")?"max":"min")+key.slice(3);
          input.onfocus=()=>{input.rangePeer=params[peer]};
        }
        input.onblur=()=>{input.value=params[key];delete input.rangePeer};
        row.append(slider,input,suffix);fields.set(key,{row,input,slider});
      }
      controls.append(row);
    }
    if(kind==="wave"||kind==="pinch"){
      const btn=document.createElement("button");btn.type="button";btn.className="ps-btn ps-filt-action";
      btn.textContent=kind==="wave"?"随机化":"归零";
      btn.onclick=()=>{if(kind==="wave"){params._seed=Math.random()*1000||1;refresh()}else change("amount",0)};
      controls.append(btn);
    }
    st.syncFields=()=>{syncPreset?.();sync()};st.syncFields();
  }
  function openFilterDialog(kind,editSmart=null){
    if(protectText(false))return;
    const dialogLayer=editSmart?.layer||activeLayer();
    const l=dialogLayer;if(!l||l.isFolder||l.adjustment){toast("请先选择像素图层或智能对象");return}
    if(adjBackup){adjBackup=null;resetAdjSliders()}
    commitTransform();commitTextEdit();
    const def=FILTER_DEFS[kind];if(!def){toast("未知滤镜");return}
    if(kind==="gaussian"&&needBlurFallbackNotice()){showBlurFallbackNotice(()=>openFilterDialog(kind,editSmart));return}
    const isSmart=!!l.smart;
    const base=isSmart?null:l.ctx.getImageData(0,0,W,H);
    const previous=lastFilterParams?.kind===kind?lastFilterParams:null;
    const source=editSmart?.params||previous?.params||{},params=def.detail?detailFilterParams(def,source):{};
    if(!def.detail)for(const f of def.fields)params[f[0]]=editSmart?.params?.[f[0]]??previous?.params[f[0]]??f[6];
    if(kind==="reduceNoise"&&source.strength!=null&&source.advanced==null){
      params.strength=clamp(Math.round(source.strength/10),0,10);params.color=0;params.sharpen=0;
    }
    if(kind==="wave"&&source.length!=null){
      params.generators=1;params.minLength=params.maxLength=source.length;params.minAmp=params.maxAmp=source.amount;
    }
    params._seed=editSmart?.seed||(kind==="wave"&&previous?.seed)||Math.random()*1000||1;
    const full=def.detail&&W*H<=filterPreviewMaxPx(kind);
    const previewBase=isSmart?null:full?{pw:W,ph:H,scale:1,data:base.data}:makeFilterPreviewSource(l.canvas,kind);
    const smartPreviewBase=isSmart?buildSmartPreviewBase(l,kind,def.detail?editSmart?.f:null):null;
    filterState={kind,def,params,layer:l,base,isSmart,editSmart,previewBase,smartPreviewBase,previewFull:false,dirty:true,
      initialSeed:params._seed,solid:l._solid,solidBox:l._solidBox};
    $("ps-filter-title").textContent=def.name;
    const wrap=$("ps-filter-fields");wrap.innerHTML="";
    filterDlg.classList.toggle("ps-filt-detail",!!def.detail);
    if(def.detail)setupDetailFilter(filterState,wrap);
    else for(const [key,title,min,max,step,unit] of def.fields){
      const lab=document.createElement("label");lab.innerHTML=`${title}<input type="range" min="${min}" max="${max}" step="${step}"><output></output>`;
      const inp=lab.querySelector("input"),out=lab.querySelector("output");
      inp.value=params[key];out.textContent=params[key]+unit;
      inp.oninput=()=>{params[key]=+inp.value;out.textContent=inp.value+unit;if(filterState){filterState.dirty=true;scheduleFilterPreview()}};
      wrap.append(lab);
    }
    const hint=document.createElement("small");hint.textContent=isSmart?"拖动滑杆实时预览：滤镜会作为可开关、可重调的智能滤镜挂在智能对象上。":"拖动滑杆实时预览（仅作用于当前图层与选区范围）。确定后可 Ctrl+F 重复上次滤镜。";wrap.append(hint);
    previewFilter();filterDlg.showModal();
  }
  function closeFilterDialog(apply){
    if(!filterState)return;
    cancelFilterPreview();
    const st=filterState;filterState=null;if(filterDlg.open)filterDlg.close();
    if(st.def.detail){
      $("ps-filter-fields").replaceChildren();
      if(!st.isSmart&&(!apply||((st.kind==="pinch"||st.kind==="ripple")&&st.params.amount===0))){
        st.layer._solid=st.solid;st.layer._solidBox=st.solidBox;
        if(apply){st.layer.ctx.putImageData(st.base,0,0);render();return}
      }
    }
    if(apply){
      const p={...st.params};delete p._seed;
      lastFilterParams={kind:st.kind,params:p};lastFilter=st.kind;
      if(st.kind==="wave")lastFilterParams.seed=st.params._seed||1;
      if(st.isSmart){
        const sl=st.layer;
        if(st.editSmart){
          const target=st.def.detail?st.editSmart.f:st.editSmart;
          target.params=p;target.on=true;
          if(st.def.detail)target.seed=st.params._seed||1;
        }
        else(sl.smart.filters=sl.smart.filters||[]).push({id:"sf-"+(smartSourceSeq++)+"-"+Date.now(),kind:st.kind,params:p,on:true,seed:st.params._seed||1});
        delete sl.smart.preview;renderSmartLayer(sl);render();
        pushHistory((st.editSmart?"重调智能滤镜 · ":"智能滤镜 · ")+st.def.name);toast("已应用智能滤镜："+st.def.name);
      }else{
        // 预览可能是降分辨率版本；确认时按文档原始分辨率重算一次，保证最终像素质量
        if(st.dirty||!st.previewFull){
          const out=filterImageData(st.kind,st.params,W,H,st.base.data);
          st.layer.ctx.putImageData(st.base,0,0);
          withSelection(st.layer.ctx,c=>c.putImageData(new ImageData(out,W,H),0,0));
        }
        render();pushHistory("滤镜 · "+st.def.name);toast("已应用 "+st.def.name);
      }
    }else{
      if(st.isSmart){delete st.layer.smart.preview;renderSmartLayer(st.layer);render()}
      else{st.layer.ctx.putImageData(st.base,0,0);render()}
    }
  }
  $("ps-filter-close").onclick=$("ps-filter-cancel").onclick=()=>closeFilterDialog(false);
  $("ps-filter-ok").onclick=()=>closeFilterDialog(true);
  $("ps-filter-reset").onclick=()=>{
    if(!filterState)return;
    cancelFilterPreview();
    if(filterState.def.detail){
      Object.assign(filterState.params,detailFilterParams(filterState.def),{_seed:filterState.initialSeed});
      filterState.syncFields();filterState.dirty=true;previewFilter();return;
    }
    const wrap=$("ps-filter-fields");filterState.def.fields.forEach((f,i)=>{
      filterState.params[f[0]]=f[6];
      const inp=wrap.querySelectorAll("input[type=range]")[i];if(inp){inp.value=f[6];inp.nextElementSibling.textContent=f[6]+f[5]}
    });
    filterState.dirty=true;previewFilter();
  };
  filterDlg.addEventListener("cancel",e=>{e.preventDefault();closeFilterDialog(false)});
  function repeatLastFilter(){
    if(lastFilterParams){
      if(protectText(false))return;
      const l=activeLayer();if(!l||l.isFolder||l.adjustment){toast("请先选择像素图层或智能对象");return}
      const {kind,params}=lastFilterParams;
      if(kind==="gaussian"&&needBlurFallbackNotice()){showBlurFallbackNotice(()=>repeatLastFilter());return}
      if(l.smart){
        if(!FILTER_DEFS[kind]){toast("该快捷滤镜不支持智能对象，请先栅格化");return}
        (l.smart.filters=l.smart.filters||[]).push({id:"sf-"+(smartSourceSeq++)+"-"+Date.now(),kind,params:{...params},on:true,seed:lastFilterParams.seed||Math.random()*1000});
        renderSmartLayer(l);render();pushHistory("上次智能滤镜 · "+(FILTER_DEFS[kind]?.name||kind));toast("已重复上次滤镜（智能滤镜）");return;
      }
      const base=l.ctx.getImageData(0,0,W,H);
      const out=filterImageData(kind,{...params,_seed:lastFilterParams.seed||Math.random()*1000},W,H,base.data);
      withSelection(l.ctx,c=>c.putImageData(new ImageData(out,W,H),0,0));
      render();pushHistory("上次滤镜 · "+(FILTER_DEFS[kind]?.name||kind));toast("已重复上次滤镜");
    }else if(lastFilter)applyFilter(lastFilter);
    else toast("暂无上次滤镜记录");
  }
  function toggleSmartFilter(l,f){
    if(!l?.smart||!f)return;
    f.on=f.on===false;renderSmartLayer(l);render();pushHistory((f.on?"开启":"关闭")+"智能滤镜 · "+(FILTER_DEFS[f.kind]?.name||f.kind));
  }
  function removeSmartFilter(l,f){
    if(!l?.smart||!f)return;
    const arr=l.smart.filters||[],i=arr.indexOf(f);if(i<0)return;
    arr.splice(i,1);renderSmartLayer(l);render();pushHistory("删除智能滤镜 · "+(FILTER_DEFS[f.kind]?.name||f.kind));
  }
  function editSmartFilter(l,f){
    if(!l?.smart||!f)return;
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
  let psdGlobalLightAngle=120;
  // 最近打开的 PSD 图像资源段原始字节（含全局光 1037、分辨率 1005、VersionInfo 1057 等），导出时原样写回，避免 Photoshop 丢失全局光角度或提示更新文字图层
  let psdImageResourcesRaw=null;
  function psdMapFx(root){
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
  function psdParseLfx2(raw){
    if(!raw||raw.length<12)return null;
    const dv=new DataView(raw.buffer,raw.byteOffset,raw.byteLength);
    const ver=dv.getUint32(0),dv2=dv.getUint32(4);
    if(ver>1||dv2>16)return null;
    return psdMapFx(psdDescVal(raw,8,true));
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
    psdGlobalLightAngle=120;let imageResourcesRaw=null;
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
        let section=0,tysh=null,locks=0,fillOp=255,label=0,lfxRaw=null,lrFxRaw=null;const rawBlocks=[];
        while(p+12<=extraEnd){
          const bStart=p;
          const sg=readSig(),key=readSig(),len=U32(),start=p;
          if(sg!=="8BIM"&&sg!=="8B64")break;
          const bEnd=Math.min(extraEnd,start+len+(len%2));
          rawBlocks.push({key,sig:sg,bytes:u8b.slice(bStart,bEnd)});
          if(key==="luni"){const nc=Math.min(U32(),Math.max(0,(len-4)>>1));let s="";for(let k=0;k<nc&&p+2<=start+len;k++)s+=String.fromCharCode(U16());if(s)name=s}
          else if(key==="lsct"||key==="lsdk"){if(len>=4)section=new DataView(ab,start,4).getUint32(0)}
          else if(key==="TySh"){tysh=u8b.slice(start,Math.min(ab.byteLength,start+len))}
          else if(key==="lfx2"||key==="lmfx"||key==="lfxs"){const b=u8b.slice(start,Math.min(ab.byteLength,start+len));if(!lfxRaw||key==="lfx2")lfxRaw=b}
          else if(key==="lrFX"){lrFxRaw=u8b.slice(start,Math.min(ab.byteLength,start+len))}
          else if(key==="lspf"&&len>=4){locks=new DataView(ab,start,4).getUint32(0)}
          else if(key==="iOpa"&&len>=1){fillOp=u8b[start]}
          else if(key==="lclr"&&len>=2){label=(u8b[start]<<8)|u8b[start+1]}
          p=start+len+(len%2);
        }
        p=extraEnd;
        records.push({top,left,bottom,right,chs,blend,opacity,clipping,flags,name,section,tysh,mask,locks,fillOp,label,lfxRaw,lrFxRaw,rawBlocks});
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
        if(r.lfxRaw){try{r.fx=psdParseLfx2(r.lfxRaw)}catch{r.fx=null}}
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
        outLayers.push({isFolder:true,id:ctx.id,name:r.name||("组 "+(++groupSeq)),folded:r.section===2,folderId:stack.length?stack.at(-1).id:0,visible:!(r.flags&2),opacity:Math.round(r.opacity/255*100),blend:"source-over",colorLabel:LABEL_COLORS[r.label]||"",canvas:null});
        continue;
      }
      const canvas=makeCanvas(w,h),c=canvas.getContext("2d"),img=c.createImageData(r.lw,r.lh),dd=img.data;
      const R=r.planes[0]||new Uint8Array(r.lw*r.lh),G=r.planes[1]||R,B=r.planes[2]||R,A=r.planes[-1]||new Uint8Array(r.lw*r.lh).fill(255);
      for(let k=0;k<r.lw*r.lh;k++){dd[k*4]=R[k];dd[k*4+1]=G[k];dd[k*4+2]=B[k];dd[k*4+3]=A[k]}
      c.putImageData(img,r.left,r.top);
      let maskCanvas=null;
      if(r.maskPlane&&r.mask){
        maskCanvas=makeCanvas(w,h);const mc=maskCanvas.getContext("2d"),mi=mc.createImageData(r.mask.w,r.mask.h),md=mi.data;
        for(let k=0;k<r.mask.w*r.mask.h;k++){md[k*4]=255;md[k*4+1]=255;md[k*4+2]=255;md[k*4+3]=r.maskPlane[k]}
        try{mc.putImageData(mi,r.mask.left,r.mask.top)}catch{maskCanvas=null}
      }
      outLayers.push({
        name:r.name||("图层 "+(outLayers.length+1)),canvas,
        opacity:Math.round(r.opacity/255*100),blend:blendMap[r.blend]||"source-over",visible:!(r.flags&2),
        clipped:!!r.clipping,folderId:stack.length?stack.at(-1).id:0,
        alphaLock:!!(r.locks&1),lockPos:!!(r.locks&4||r.locks&2),
        colorLabel:LABEL_COLORS[r.label]||"",mask:maskCanvas,
        fillOpacity:Math.round(r.fillOp/255*100),
        textData:r.textData||null,fx:r.fx||null,
        rawTysh:r.tysh||null,rawLfx2:r.lfxRaw||null,rawLrFx:r.lrFxRaw||null,
        rawRect:r.planes?{left:r.left,top:r.top,w:r.lw,h:r.lh}:null,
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
    const blendKey={"source-over":"norm",multiply:"mul ",screen:"scrn",overlay:"over",darken:"dark",lighten:"lite",difference:"diff","soft-light":"sLit","hard-light":"hLit","linear-light":"lLit","vivid-light":"vLit","pin-light":"pLit","color-dodge":"div ","color-burn":"idiv",lighter:"lDd",hue:"hue",saturation:"sat",color:"colr",luminosity:"lum"};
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
    const recChunks=[],chanChunks=[];
    function nameExtra(name,section){
      const ex=[];
      ex.push(U32(0));
      ex.push(U32(0));
      ex.push(...pascalBlock(name));
      ex.push(...luniBlock(name));
      if(section){const b=new Uint8Array(16);const v=new DataView(b.buffer);b.set(ASC("8BIM"),0);b.set(ASC("lsct"),4);v.setUint32(8,4);v.setUint32(12,section);ex.push(b)}
      return ex;
    }
    function pushMarker(section,name){
      const ex=nameExtra(name||"</Layer group>",section);
      const exLen=ex.reduce((s,a)=>s+a.length,0);
      const rec=[I32(0),I32(0),I32(0),I32(0),U16(0),ASC("8BIM"),ASC("pass"),new Uint8Array([255,0,8,0]),U32(exLen),...ex];
      recChunks.push(...rec);
    }
    function pushPixelLayer(l,srcCanvas){
      const cv=srcCanvas||l.ctx.canvas;
      const img=cv.getContext("2d").getImageData(0,0,w,h).data;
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
      const rw=tr?tr.w:w,rh=tr?tr.h:h,rl=tr?tr.left:0,rt=tr?tr.top:0,rtotal=rw*rh;
      let chans=[];
      if(useRawChs){
        // 未修改的导入文字层：连原始通道数据（含 RLE 压缩）一起原样写回，
        // 避免 Photoshop 因图层像素缓存与文字引擎不一致而提示「文本图层需要更新」
        chans=rawObj.chs.map(c=>({id:c.id,wire:c.data}));
      }else{
        const A=new Uint8Array(rtotal),R=new Uint8Array(rtotal),G=new Uint8Array(rtotal),B=new Uint8Array(rtotal);
        for(let yy=0;yy<rh;yy++)for(let xx=0;xx<rw;xx++){const q=((rt+yy)*w+rl+xx)*4,i=yy*rw+xx;R[i]=img[q];G[i]=img[q+1];B[i]=img[q+2];A[i]=img[q+3]}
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
      const locks=(l.alphaLock?1:0)|(l.lockPos?4:0);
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
      rec.push(U32(exLen),...ex);recChunks.push(...rec);
      for(const ch of chans){
        if(ch.wire){chanChunks.push(ch.wire);continue}
        const cd=new Uint8Array(2+rtotal);cd.set(ch.data,2);chanChunks.push(cd);
      }
    }
    function glassBelowCanvas(idx){
      const c=makeCanvas(w,h),xc=c.getContext("2d");
      const hidden=new Set(layers.filter(l=>l.isFolder&&!l.visible).map(l=>l.id));
      let base=null;
      for(let i=0;i<idx;i++){
        const l=layers[i];
        if(!l.clipped)base=null;
        if(l.isFolder||!l.visible||l.opacity<=0||hidden.has(l.folderId))continue;
        if(l.clipped&&(!base||base.folderId!==l.folderId))continue;
        if(l.adjustment)continue;
        if(!l.clipped&&l.fx?.backdropBlur?.on){const b=cloneCanvas(xc.canvas);backdropBlurLayer(l,b,l.opacity,xc)}
        if(!l.clipped)base=l;
        drawLayerWithFX(xc,l,l.opacity,l.clipped?base:null);
      }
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
    // 自底向上写入：与内部 layers 数组一致，不再 reverse()
    function pushUnit(u){
      if(u.folder){
        pushMarker(3,"</Layer group>");
        for(const k of u.list.slice(0,-1)){if(k.isFolder)continue;pushLayerOrGlass(k)}
        pushMarker(u.folder.folded?2:1,u.folder.name);
      }else pushLayerOrGlass(u.list[0]);
    }
    const units=rootLayerUnits();
    for(const u of units)pushUnit(u);
    const psdCount=l=>(!l||l.isFolder||l.adjustment||!l.fx?.backdropBlur?.on)?1:2;
    let layerRecCount=0;
    for(const u of units){
      if(u.folder){
        layerRecCount+=2;
        for(const k of u.list.slice(0,-1)){if(!k.isFolder)layerRecCount+=psdCount(k)}
      }else layerRecCount+=psdCount(u.list[0]);
    }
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
      const parts=[irBlock(1005,rs),irBlock(1037,u32raw(psdGlobalLightAngle||120)),irBlock(1049,u32raw(30))];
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
  function shapeDataFromTool(x0,y0,x1,y1){
    const st=toolOpts.shapeType||"rect",x=Math.min(x0,x1),y=Math.min(y0,y1),w=Math.max(1,Math.abs(x1-x0)),h=Math.max(1,Math.abs(y1-y0));
    const r=st==="roundrect"?Math.min(20,w/4,h/4):0;
    return {type:st,x,y,w,h,angle:0,fillOn:!!toolOpts.shapeFill,fill:fgColor,strokeOn:!!toolOpts.shapeStroke,stroke:toolOpts.shapeFill?bgColor:fgColor,strokeWidth:Math.max(0,Number(toolOpts.shapeWidth)||1),strokeAlign:"center",radii:[r,r,r,r],linked:true,sides:clamp(Math.round(toolOpts.shapeSides||5),3,12),points:clamp(Math.round(toolOpts.shapePoints||5),3,16),inner:clamp(Number(toolOpts.shapeInner||48),10,90),custom:toolOpts.shapeCustom||"heart",p0:{x:x0,y:y0},p1:{x:x1,y:y1}};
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
    const l=activeLayer(),sd=l?.shapeData;
    if(!l||!sd||l.isFolder||l.adjustment||l.lockPos||!isFinite(v)||v<=0)return;
    if(sd.type==="line"||sd.type==="arrow")return;
    const cw=Math.max(0.01,Number(sd.w)||1),ch=Math.max(0.01,Number(sd.h)||1),cx=sd.x+cw/2,cy=sd.y+ch/2;
    const lock=toolOpts.shapeLockRatio!==false;
    let nw=cw,nh=ch;
    if(axis==="w"){nw=clamp(v,1,16384);nh=lock?nw*ch/cw:ch}
    else{nh=clamp(v,1,16384);nw=lock?nh*cw/ch:cw}
    sd.x=cx-nw/2;sd.y=cy-nh/2;sd.w=nw;sd.h=nh;
    renderShapeLayer(l);render();syncInspectorProps();renderToolOpts();pushHistory("更改形状尺寸");
  }
  function drawShapeData(ctx,sd){
    const st=sd.type||"rect",x=sd.x,y=sd.y,w=Math.max(0.01,sd.w),h=Math.max(0.01,sd.h),cx=x+w/2,cy=y+h/2,rx=Math.max(0.01,w/2),ry=Math.max(0.01,h/2);
    ctx.save();
    if(sd.angle){ctx.translate(cx,cy);ctx.rotate(sd.angle*Math.PI/180);ctx.translate(-cx,-cy)}
    if(ctx.globalAlpha!==undefined)ctx.globalAlpha*=clamp((sd.opacity??100)/100,0,1);
    ctx.lineCap="round";ctx.lineJoin="round";
    if(st==="line"||st==="arrow"){
      const a=sd.p0||{x,y},b=sd.p1||{x:x+w,y:y+h};
      ctx.strokeStyle=sd.stroke||sd.fill||"#000";ctx.lineWidth=Math.max(0.1,sd.strokeWidth||1);
      ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();
      if(st==="arrow"){
        const ang=Math.atan2(b.y-a.y,b.x-a.x),hl=Math.max(12,ctx.lineWidth*3.5);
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
    if(sd.fillOn!==false){ctx.fillStyle=sd.fill||"#000";ctx.fill(p)}
    const sw=Math.max(0,Number(sd.strokeWidth)||0);
    if(sd.strokeOn&&sw>0){
      const align=sd.strokeAlign||"center";ctx.strokeStyle=sd.stroke||"#000";
      if(align==="inside"){
        ctx.save();ctx.clip(p);ctx.lineWidth=sw*2;ctx.stroke(p);ctx.restore();
      }else if(align==="outside"){
        ctx.save();const outer=new Path2D();outer.rect(0,0,W,H);outer.addPath(p);ctx.clip(outer,"evenodd");ctx.lineWidth=sw*2;ctx.stroke(p);ctx.restore();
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
  function renderToolOpts(){
    // 切换到变换工具时保持画布原点，避免选项栏高度变化带动控制点漂移。
    optsBar.classList.toggle("is-xform",!!xform);
    optsBar.classList.toggle("is-text",!xform&&tool==="text");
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
        <span class="ps-xf-spacer" aria-hidden="true"></span>${resetBtn}${warpToolIcon()}
        <button type="button" class="ps-btn icon-only ps-xf-act" id="ps-xf-cancel" title="取消变换 (Esc)" aria-label="取消变换"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8.4"/><path d="M6.2 17.8l11.6-11.6"/></svg></button>
        <button type="button" class="ps-btn primary icon-only ps-xf-act" id="ps-xf-ok" title="确认变换 (Enter)" aria-label="确认变换"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 12.5l5 5L19.5 7"/></svg></button>`;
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
        $("ps-xf-interp").onchange=e=>{if(!xform)return;xform.interp=e.target.value;paintTransform();drawOverlay()};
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
        <span class="ps-opt"><button type="button" class="ps-tb-font-btn" id="ps-font-pick-btn" title="打开字体选择器（支持搜索/收藏/本地导入）"><span id="ps-font-pick-label">${toolOpts.textFont}</span>${chev}</button><select data-opt="textFont" aria-label="字体" hidden>${fontOpts}</select></span>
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
      const preset=findBrushPreset(toolOpts.brushPreset);
      const modes=[["source-over","正常"],["multiply","正片叠底"],["screen","滤色"],["overlay","叠加"],["darken","变暗"],["lighten","变亮"],["difference","差值"]];
      const curMode=isBrush?toolOpts.brushMode:toolOpts.eraserMode;
      if(!isBrush)html+=`<span class="ps-opt"><label title="橡皮擦的笔型：画笔为柔边抗锯齿，铅笔为硬边无抗锯齿像素擦除（对齐 Photoshop）">类型</label><select data-opt="eraserType"><option value="brush"${!eraserPencil?" selected":""}>画笔</option><option value="pencil"${eraserPencil?" selected":""}>铅笔</option></select></span>`;
      if(!eraserPencil)html+=`<button type="button" class="ps-brush-chip" id="ps-brush-pop-btn" title="打开画笔预设面板（大小 / 硬度 / 笔尖形状）"><canvas id="ps-brush-chip" width="26" height="26"></canvas><span>${isBrush?preset.name:"橡皮擦"}</span><i>▾</i></button>`;
      html+=`<span class="ps-opt"><label>大小</label><input type="range" data-opt="${p}Size" min="1" max="300" value="${toolOpts[p+'Size']}"><output>${toolOpts[p+'Size']}px</output></span>`;
      if(!eraserPencil)html+=`<span class="ps-opt"><label>硬度</label><input type="range" data-opt="${p}Hard" min="0" max="100" value="${toolOpts[p+'Hard']}"><output>${toolOpts[p+'Hard']}%</output></span>`;
      html+=`<span class="ps-opt"><label>模式</label><select data-opt="${p}Mode">${modes.map(([v,n])=>`<option value="${v}"${curMode===v?" selected":""}>${n}</option>`).join("")}</select></span>
        <span class="ps-opt"><label>不透明度</label><input type="range" data-opt="${p}Opacity" min="1" max="100" value="${toolOpts[p+'Opacity']}"><output>${toolOpts[p+'Opacity']}%</output></span>`;
      if(!eraserPencil)html+=`<span class="ps-opt"><label>流量</label><input type="range" data-opt="${p}Flow" min="1" max="100" value="${toolOpts[p+'Flow']}"><output>${toolOpts[p+'Flow']}%</output></span>`;
      if(isBrush)html+=`<span class="ps-opt"><label>平滑</label><input type="range" data-opt="brushSmooth" min="0" max="100" value="${toolOpts.brushSmooth}" style="width:54px"><output>${toolOpts.brushSmooth}%</output></span>`;
      html+=`<span class="ps-opt"><label>笔尖</label><select data-opt="${p}Shape"><option value="round"${toolOpts[p+"Shape"]!=="square"?" selected":""}>${eraserPencil?"像素圆":"圆形"}</option><option value="square"${toolOpts[p+"Shape"]==="square"?" selected":""}>${eraserPencil?"像素方":"正方形"}</option></select></span>`;
      if(eraserPencil)html+=`<span class="ps-opt" title="铅笔模式橡皮擦与铅笔工具相同：无抗锯齿、像素对齐、无硬度/流量">硬边像素擦除 · 无抗锯齿 · 无硬度/流量</span>`;
      html+=`<button type="button" class="ps-btn${symMode!=="off"?" is-on":""}" id="ps-sym-btn" title="镜像对称绘制：关 / 左右 / 上下 / 四向（围绕画布中心轴）">${SYM_LABELS[symMode]}</button>`;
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
      const st=toolOpts.shapeType||"rect";
      const shapeOpts=[["rect","矩形"],["roundrect","圆角矩形"],["ellipse","椭圆"],["triangle","三角形"],["polygon","多边形"],["star","星形"],["line","直线"],["arrow","箭头"],["custom","自定形状"]];
      html+=`<span class="ps-opt"><label>工具</label><select data-opt="shapeType">${shapeOpts.map(([v,n])=>`<option value="${v}"${st===v?" selected":""}>${n}</option>`).join("")}</select></span>`;
      if(st==="polygon")html+=`<span class="ps-opt"><label>边数</label><input type="number" data-opt="shapeSides" min="3" max="12" value="${toolOpts.shapeSides||5}" style="width:54px"></span>`;
      if(st==="star"){
        html+=`<span class="ps-opt"><label>角点数</label><input type="number" data-opt="shapePoints" min="3" max="16" value="${toolOpts.shapePoints||5}" style="width:52px"></span>
          <span class="ps-opt"><label>内径</label><input type="range" data-opt="shapeInner" min="10" max="90" value="${toolOpts.shapeInner||48}"><output>${toolOpts.shapeInner||48}%</output></span>`;
      }
      if(st==="custom")html+=`<span class="ps-opt"><label>形状</label><select data-opt="shapeCustom"><option value="heart"${toolOpts.shapeCustom==="heart"?" selected":""}>心形</option><option value="bolt"${toolOpts.shapeCustom==="bolt"?" selected":""}>闪电</option><option value="bubble"${toolOpts.shapeCustom==="bubble"?" selected":""}>对话气泡</option><option value="cloud"${toolOpts.shapeCustom==="cloud"?" selected":""}>云朵</option></select></span>`;
      if(st!=="line"&&st!=="arrow"){
        html+=`<span class="ps-opt"><label><input type="checkbox" data-opt="shapeFill"${toolOpts.shapeFill?" checked":""}> 填充</label></span>
          <span class="ps-opt"><label><input type="checkbox" data-opt="shapeStroke"${toolOpts.shapeStroke?" checked":""}> 描边</label></span>`;
      }
      html+=`<span class="ps-opt"><label>线宽</label><input type="range" data-opt="shapeWidth" min="1" max="40" value="${toolOpts.shapeWidth}"><output>${toolOpts.shapeWidth}px</output></span>`;
      const activeShape=activeLayer(),sdShape=activeShape?.shapeData&&!activeShape.isFolder&&!["line","arrow"].includes(activeShape.shapeData.type)?activeShape.shapeData:null;
      if(sdShape){
        const slock=toolOpts.shapeLockRatio!==false;
        html+=`<span class="ps-opt"><label>W</label><input type="number" id="ps-shape-opt-w" min="1" max="16384" step="1" value="${Math.round(sdShape.w)}" style="width:72px" title="${slock?"宽度（等比联动高度）":"宽度（独立调整）"}"><small>px</small></span>
          ${linkRatioBtn("ps-shape-opt-link",slock,"保持长宽比（按下等比，不按可变比例）")}
          <span class="ps-opt"><label>H</label><input type="number" id="ps-shape-opt-h" min="1" max="16384" step="1" value="${Math.round(sdShape.h)}" style="width:72px" title="${slock?"高度（等比联动宽度）":"高度（独立调整）"}"><small>px</small></span>`;
      }
    }else if(tool==="move"){
      html+=`<span class="ps-opt"><label><input type="checkbox" data-opt="autoSelect"${toolOpts.autoSelect?" checked":""}> 自动选择</label></span>
        <span class="ps-opt"><label><input type="checkbox" data-opt="showTransform"${toolOpts.showTransform?" checked":""}> 显示变换控件</label></span>
        <span class="ps-align-grp" role="group" aria-label="对齐图层到画布或选区">
          <button type="button" data-lalign="left" title="左对齐到画布/选区边缘"><svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor"><rect x="1.5" y="1.5" width="1.6" height="13"/><rect x="4.5" y="3.5" width="9" height="3.2" rx=".7"/><rect x="4.5" y="9" width="6" height="3.2" rx=".7"/></svg></button>
          <button type="button" data-lalign="hcenter" title="水平居中对齐"><svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor"><rect x="7.2" y="1.5" width="1.6" height="13"/><rect x="3" y="3.5" width="10" height="3.2" rx=".7"/><rect x="4.8" y="9" width="6.4" height="3.2" rx=".7"/></svg></button>
          <button type="button" data-lalign="right" title="右对齐到画布/选区边缘"><svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor"><rect x="12.9" y="1.5" width="1.6" height="13"/><rect x="2.5" y="3.5" width="9" height="3.2" rx=".7"/><rect x="5.5" y="9" width="6" height="3.2" rx=".7"/></svg></button>
          <button type="button" data-lalign="top" title="顶对齐到画布/选区边缘"><svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor"><rect x="1.5" y="1.5" width="13" height="1.6"/><rect x="3.5" y="4.5" width="3.2" height="9" rx=".7"/><rect x="9" y="4.5" width="3.2" height="6" rx=".7"/></svg></button>
          <button type="button" data-lalign="vcenter" title="垂直居中对齐"><svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor"><rect x="1.5" y="7.2" width="13" height="1.6"/><rect x="3.5" y="3" width="3.2" height="10" rx=".7"/><rect x="9" y="4.8" width="3.2" height="6.4" rx=".7"/></svg></button>
          <button type="button" data-lalign="bottom" title="底对齐到画布/选区边缘"><svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor"><rect x="1.5" y="12.9" width="13" height="1.6"/><rect x="3.5" y="2.5" width="3.2" height="9" rx=".7"/><rect x="9" y="5.5" width="3.2" height="6" rx=".7"/></svg></button>
        </span>
        <span class="ps-opt"><select data-opt="alignTo" aria-label="对齐基准"><option value="canvas"${toolOpts.alignTo!=="selection"?" selected":""}>对齐画布</option><option value="selection"${toolOpts.alignTo==="selection"?" selected":""}>对齐选区</option></select></span>
        <button type="button" class="ps-btn primary" id="ps-opt-xform" style="height:26px">自由变换 (Ctrl+Alt+T)</button>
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
      inp.oninput=inp.onchange=()=>{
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
        if(k==="shapeType"||k==="shapeCustom"){renderToolOpts();syncToolGroups();drawOverlay();return}
        if(k==="brushMode"||k==="eraserMode"||k==="pencilAutoErase")return;
        if(tool==="brush"&&["brushSize","brushHard","brushShape"].includes(k)){
          if(k==="brushSize"||k==="brushHard"){
            const preset=BRUSH_PRESETS.find(p=>p.shape===toolOpts.brushShape&&Math.abs(p.hard-toolOpts.brushHard)<30&&!p.pressureSize&&!p.pressureOp);
            if(preset)toolOpts.brushPreset=preset.id;
          }
          if(k==="brushShape"){renderToolOpts();return}
          if($("ps-brush-chip"))paintBrushChip($("ps-brush-chip"),toolOpts.brushShape,toolOpts.brushHard);
          if($("ps-brush-pop")&&!$("ps-brush-pop").hidden)syncBrushPop();
          return;
        }
        if(tool==="eraser"&&["eraserSize","eraserHard","eraserShape"].includes(k)){
          if(k==="eraserShape"){renderToolOpts();return}
          if($("ps-brush-chip"))paintBrushChip($("ps-brush-chip"),toolOpts.eraserShape,toolOpts.eraserHard);
          if($("ps-brush-pop")&&!$("ps-brush-pop").hidden)syncBrushPop();
          return;
        }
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
        if(textEdit){
          const mapOpt={textFont:"font",textWeight:"weight",textSize:"size",textColor:"color",textItalic:"italic",textUnderline:"underline",textStrike:"strike",textLeading:"leading",textTracking:"tracking"};
          if(k==="textStylePreset"){
            if(inp.value)applyTextStylePreset(inp.value);else renderToolOpts();
            return;
          }
          if(mapOpt[k])applyStyleToTextEdit({[mapOpt[k]]:toolOpts[k]},true);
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
        if(textEdit)applyStyleToTextEdit({align:toolOpts.textAlign},true);
      };
    }
    if($("ps-brush-pop-btn")){
      $("ps-brush-pop-btn").onclick=e=>{e.stopPropagation();toggleBrushPop()};
      if($("ps-brush-chip"))paintBrushChip($("ps-brush-chip"),tool==="eraser"?toolOpts.eraserShape:toolOpts.brushShape,tool==="eraser"?toolOpts.eraserHard:toolOpts.brushHard);
      if($("ps-brush-pop")&&!$("ps-brush-pop").hidden)syncBrushPop();
    }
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
    if($("ps-shape-opt-link")){
      $("ps-shape-opt-link").onclick=()=>{toolOpts.shapeLockRatio=toolOpts.shapeLockRatio===false;renderToolOpts()};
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

  /* ---------- 画笔预设面板（仿 PS 画笔设置：实时笔尖预览 / 大小硬度间距 / 预设列表含正方形笔刷） ---------- */
  let brushPopOpen=false;
  function brushPopKey(){return tool==="eraser"?"eraser":"brush"}
  function paintBrushChip(cv,shape,hard){
    if(!cv)return;
    const c=cv.getContext("2d");c.clearRect(0,0,cv.width,cv.height);
    const mask=brushMask(shape==="square"?"square":"round",Math.min(18,cv.width-2),hard);
    c.drawImage(mask,Math.round((cv.width-mask.width)/2),Math.round((cv.height-mask.height)/2));
  }
  function paintBrushPreview(){
    const cv=$("ps-brush-preview");if(!cv)return;
    const c=cv.getContext("2d"),key=brushPopKey();
    const shape=key==="eraser"?toolOpts.eraserShape:toolOpts.brushShape;
    const hard=key==="eraser"?toolOpts.eraserHard:toolOpts.brushHard;
    c.clearRect(0,0,cv.width,cv.height);
    const mask=brushMask(shape==="square"?"square":"round",44,hard);
    c.drawImage(mask,Math.round((cv.width-mask.width)/2),Math.round((cv.height-mask.height)/2));
  }
  function renderBrushPresetList(){
    const list=$("ps-brush-list");if(!list)return;
    const key=brushPopKey();
    list.innerHTML="";
    const active=key==="eraser"?("eraser-"+toolOpts.eraserShape+(toolOpts.eraserHard>=50?"-hard":"-soft")):toolOpts.brushPreset;
    for(const p of BRUSH_PRESETS){
      const b=document.createElement("button");b.type="button";b.className="ps-brush-row"+(active===p.id?" is-active":"");
      const cv=document.createElement("canvas");cv.width=64;cv.height=26;
      const cc=cv.getContext("2d");const mask=brushMask(p.shape,20,p.hard);
      cc.drawImage(mask,Math.round((cv.width-mask.width)/2),3);
      const nm=document.createElement("span");nm.textContent=p.name;
      b.append(cv,nm);
      b.onclick=()=>{
        if(key==="eraser"){toolOpts.eraserShape=p.shape;toolOpts.eraserHard=p.hard}
        else{toolOpts.brushPreset=p.id;toolOpts.brushShape=p.shape;toolOpts.brushHard=p.hard}
        renderToolOpts();renderBrushPresetList();paintBrushPreview();syncBrushPop();
      };
      list.append(b);
    }
  }
  function syncBrushPop(){
    const pop=$("ps-brush-pop");if(!pop)return;
    const key=brushPopKey(),p=key==="eraser"?"eraser":"brush";
    const size=toolOpts[p+"Size"],hard=toolOpts[p+"Hard"],spacing=toolOpts[p+"Spacing"];
    const si=$("ps-brush-pop-size"),sr=$("ps-brush-pop-size-r"),hi=$("ps-brush-pop-hard"),hr=$("ps-brush-pop-hard-r"),sp=$("ps-brush-pop-spacing");
    if(si)si.value=size;if(sr)sr.value=size;if(hi)hi.value=hard;if(hr)hr.value=hard;if(sp)sp.value=spacing;
    const title=$("ps-brush-pop-title");
    if(title)title.textContent=key==="eraser"?"橡皮擦笔尖":"画笔预设";
    paintBrushPreview();
  }
  function openBrushPop(){
    const pop=$("ps-brush-pop"),btn=$("ps-brush-pop-btn");if(!pop||!btn||!["brush","eraser"].includes(tool))return;
    brushPopOpen=true;pop.hidden=false;
    renderBrushPresetList();syncBrushPop();
    const r=btn.getBoundingClientRect();
    pop.style.left=clamp(r.left,6,Math.max(6,innerWidth-286))+"px";
    pop.style.top=Math.round(r.bottom+4)+"px";
  }
  function closeBrushPop(){const pop=$("ps-brush-pop");if(pop)pop.hidden=true;brushPopOpen=false}
  function toggleBrushPop(){if(brushPopOpen)closeBrushPop();else openBrushPop()}
  function bindBrushPop(){
    const pop=$("ps-brush-pop");if(!pop)return;
    const key=()=>brushPopKey(),p=()=>key()==="eraser"?"eraser":"brush";
    const bindPair=(numId,rangeId,opt)=>{
      const n=$(numId),rg=$(rangeId);
      const set=v=>{
        const key2=p();toolOpts[key2+opt]=clamp(Math.round(Number(v)||1),opt==="Hard"?0:1,opt==="Hard"?100:300);
        if(opt==="Hard"||opt==="Size"){
          if(key2==="brush"){
            const pr=BRUSH_PRESETS.find(x=>x.shape===toolOpts.brushShape&&Math.abs(x.hard-toolOpts.brushHard)<30&&!x.pressureSize&&!x.pressureOp);
            if(pr)toolOpts.brushPreset=pr.id;
          }
        }
        syncBrushPop();
        const pkey=p(),nameSpan=$("ps-brush-pop-btn")?.querySelector("span");
        if(nameSpan)nameSpan.textContent=key2==="eraser"?"橡皮擦":findBrushPreset(toolOpts.brushPreset).name;
        if($("ps-brush-chip"))paintBrushChip($("ps-brush-chip"),key2==="eraser"?toolOpts.eraserShape:toolOpts.brushShape,key2==="eraser"?toolOpts.eraserHard:toolOpts.brushHard);
        // 同步顶部栏滑杆与数值
        const topIn=document.querySelector(`#ps-opts [data-opt="${pkey+opt}"]`);
        if(topIn){topIn.value=toolOpts[pkey+opt];if(topIn.nextElementSibling?.tagName==="OUTPUT")topIn.nextElementSibling.textContent=toolOpts[pkey+opt]+(opt==="Size"?"px":"%")}
      };
      if(n)n.oninput=n.onchange=()=>{if(rg)rg.value=n.value;set(n.value)};
      if(rg)rg.oninput=rg.onchange=()=>{if(n)n.value=rg.value;set(rg.value)};
    };
    bindPair("ps-brush-pop-size","ps-brush-pop-size-r","Size");
    bindPair("ps-brush-pop-hard","ps-brush-pop-hard-r","Hard");
    const sp=$("ps-brush-pop-spacing");
    if(sp)sp.oninput=sp.onchange=()=>{toolOpts[p()+"Spacing"]=clamp(Number(sp.value)||1,1,200)};
    document.addEventListener("pointerdown",e=>{
      if(!brushPopOpen)return;
      if(e.target.closest("#ps-brush-pop,#ps-brush-pop-btn"))return;
      closeBrushPop();
    },true);
  }
  function selectTextTool(dir){
    toolOpts.textDir=dir==="vertical"?"vertical":"horizontal";
    if(tool==="text"){syncToolGroups();renderToolOpts();drawOverlay();}
    else setTool(dir==="vertical"?"vtext":"text");
  }
  function setTool(t){
    commitSelFloat();
    let forcedDir="";
    if(t==="vtext"){forcedDir="vertical";t="text"}
    if(tool==="text"&&t!=="text")commitTextEdit();
    if(xform)commitTransform();
    if(brushPopOpen)closeBrushPop();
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
  canvasArea.addEventListener("dblclick",e=>{
    const pt=clientToCanvas(e.clientX,e.clientY);
    if(xform&&!outsideTransform(pt))commitTransform();else if(polygon)finishPolygon();
    else if(tool==="pen"&&penPath){
      const pts=penPath.points;
      if(pts.length>1&&Math.hypot(pts.at(-1).x-pts.at(-2).x,pts.at(-1).y-pts.at(-2).y)*zoom<4)pts.pop();
      penHover=null;drawOverlay();renderPathsUI();
    }
  });
  function inBox(pt,b){return pt.x>=b.x&&pt.y>=b.y&&pt.x<=b.x+b.w&&pt.y<=b.y+b.h}
  function marquee(a){
    const box={x:Math.min(a.sx,a.ex),y:Math.min(a.sy,a.ey),w:Math.abs(a.sx-a.ex),h:Math.abs(a.sy-a.ey)};
    if(Math.max(box.w,box.h)*zoom<3){if(!a.extend)selectRow(null,false);drawOverlay();return}
    const list=layers.filter(l=>{
      if(a.extend&&chosen(l))return true;
      if(l.isFolder||!l.visible||parent(l)?.visible===false)return false;
      const b=layerContentBounds(l);
      return b&&!(b.w===W&&b.h===H)&&b.x<box.x+box.w&&b.y<box.y+box.h&&b.x+b.w>box.x&&b.y+b.h>box.y;
    });
    focusLayers(list);renderLayerList();syncFXQuickPane();
    drawOverlay();
  }

  function updateBrushCursor(e){
    const isCircle=["brush","pencil","eraser","clone","heal","histbrush","quick","replaceColor","mixer"].includes(tool)&&!e.altKey&&!spaceDown&&!xform;
    if(!isCircle||e.pointerType==="touch"){brushCursor.style.display="none";return}
    const shape=tool==="pencil"?toolOpts.pencilShape:["brush","eraser"].includes(tool)?(tool==="eraser"?toolOpts.eraserShape:toolOpts.brushShape):"round";
    brushCursor.classList.toggle("is-square",shape==="square");
    const sz=(tool==="pencil"?toolOpts.pencilSize:tool==="brush"?toolOpts.brushSize:tool==="eraser"?toolOpts.eraserSize:tool==="clone"?toolOpts.cloneSize:tool==="replaceColor"?toolOpts.replaceSize:tool==="mixer"?toolOpts.mixerSize:tool==="heal"?toolOpts.healSize:tool==="histbrush"?toolOpts.histSize:toolOpts.quickSize)*zoom;
    brushCursor.style.display="block";
    brushCursor.style.left=e.clientX+"px";brushCursor.style.top=e.clientY+"px";
    brushCursor.style.width=Math.max(4,sz)+"px";brushCursor.style.height=Math.max(4,sz)+"px";
  }
  canvasArea.addEventListener("pointerleave",()=>{brushCursor.style.display="none"});

  let longPressTimer=0,longPressOrigin=null,suppressMenuClickUntil=0,longPressConsumed=false;
  function cancelLongPress(){clearTimeout(longPressTimer);longPressTimer=0;longPressOrigin=null}
  // 长按菜单弹出后，手指抬起会产生一次合成 click，可能误点到刚好位于手指下方的菜单项，统一拦截一次
  document.addEventListener("click",e=>{
    if(performance.now()<suppressMenuClickUntil){suppressMenuClickUntil=0;e.preventDefault();e.stopPropagation();e.stopImmediatePropagation()}
  },true);
  const LONGPRESS_BLOCK_TOOLS=new Set(["brush","pencil","eraser","clone","heal","histbrush","quick","replaceColor","mixer","fill","wand","gradient","shape","text","pen","crop","patch"]);
  function openCanvasContextMenu(x,y){
    if(!docs.length)return;
    if(xform){openTransformMenu(x,y);return}
    if(selection?.mask){openSelectionMenu(x,y);return}
  }
  function isPointInSelection(pt){
    if(!selection?.mask)return false;
    const ix=Math.floor(pt.x),iy=Math.floor(pt.y);
    if(ix<0||iy<0||ix>=W||iy>=H)return false;
    return maskOf(selection).getContext("2d").getImageData(ix,iy,1,1).data[3]>0;
  }
  function isFullOpaqueBase(l){
    if(!l||l!==layers[0]||l.isFolder||l.adjustment)return false;
    const d=l.ctx.getImageData(0,0,W,H).data;
    const pts=[0,(W-1)*4,((H-1)*W)*4,((H-1)*W+(W-1))*4,(Math.floor(H/2)*W+Math.floor(W/2))*4];
    return pts.every(p=>d[p+3]===255);
  }

  canvasArea.addEventListener("contextmenu",e=>{
    if(!docs.length)return;
    if(e.target.closest(".ps-text-editor,.ps-text-bar,.ps-text-float,.ps-font-pop,.ps-sel-float,.ps-scroll-x,.ps-scroll-y,.ps-empty-home"))return;
    e.preventDefault();
    openCanvasContextMenu(e.clientX,e.clientY);
  });

  canvasArea.addEventListener("pointerdown",e=>{
    if(!docs.length)return;
    if(e.target.closest(".ps-text-editor,.ps-text-bar,.ps-text-float,.ps-font-pop,.ps-sel-float,.ps-scroll-x,.ps-scroll-y,.ps-empty-home"))return;
    if(e.button>1)return;
    const pt0=clientToCanvas(e.clientX,e.clientY);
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
      cancelTextResize();
      ring.style.display="none";action=null;dragPreview=null;drawOverlay();
      const [a,b]=[...pointers.values()];
      pinchState={dist:Math.hypot(b.x-a.x,b.y-a.y)||1,cx:(a.x+b.x)/2,cy:(a.y+b.y)/2,zoom,panX,panY};
      return;
    }
    if(pointers.size>2)return;

    const pt=pt0;
    updateHud(pt.x,pt.y);

    // 触屏长按 = 右键：静止 520ms 触发（拖动超过 8px 自动取消）；绘图类工具不触发，避免和落笔按住冲突
    if(e.pointerType==="touch"&&(xform||(selection?.mask&&!LONGPRESS_BLOCK_TOOLS.has(tool)))){
      cancelLongPress();longPressConsumed=false;
      const org={x:e.clientX,y:e.clientY};
      longPressOrigin=org;
      longPressTimer=setTimeout(()=>{
        longPressTimer=0;longPressOrigin=null;longPressConsumed=true;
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
    if(spaceDown||tool==="hand"||e.button===1){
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
    const drawCtx=editingMask&&layer?.maskCtx?layer.maskCtx:layer?.ctx;
    if(tool==="eyedropper"||(e.altKey&&["brush","pencil","eraser"].includes(tool))){
      action={type:"sample",old:fgColor};sample(e,pt);return;
    }
    if((!layer||layer.isFolder||layer.adjustment&&!editingMask)&&["clone","brush","pencil","replaceColor","mixer","eraser","gradient","fill","wand","heal","patch","histbrush","quick"].includes(tool)){
      toast("请先选择像素图层或蒙版");return;
    }
    if(["clone","brush","pencil","replaceColor","mixer","eraser","gradient","fill","heal","patch"].includes(tool)&&protectText())return;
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
      stampHist(drawCtx,pt.x,pt.y,toolOpts.histSize,60,sl.canvas);render();
      action={type:"histbrush",lx:pt.x,ly:pt.y,drawCtx,src:sl.canvas};return;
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
      if(floodAction(drawCtx,pt.x,pt.y,toolOpts.tolerance,tool,operation)&&tool==="fill"){render();pushHistory("油漆桶填充")}
      return;
    }
    if(tool==="text"){
      if(textEdit){
        // 2. 点击当前编辑框内部：原地定位光标 / 拖选文字 / 双击选词 / 三击选段
        const local=new DOMMatrix(textEdit.td.matrix).inverse().transformPoint(pt);
        if(inBox(local,textEdit.td)){
          const idx=hitTestTextIndex(textEdit.layout||layoutRichText(measureCtx,textEdit.td),textEdit.td,local);
          const txt=textEdit.td.text;
          if(e.detail>=3){
            let ps=txt.lastIndexOf("\n",Math.max(0,idx-1))+1,pe=txt.indexOf("\n",idx);
            if(pe<0)pe=txt.length;
            textEdit.selStart=ps;textEdit.selEnd=pe;
          }else if(e.detail===2){
            let ws=idx,we=idx;
            while(ws>0&&/[\w\u4e00-\u9fa5]/.test(txt[ws-1]))ws--;
            while(we<txt.length&&/[\w\u4e00-\u9fa5]/.test(txt[we]))we++;
            if(ws===we&&idx<txt.length)we=idx+1;
            textEdit.selStart=ws;textEdit.selEnd=we;
          }else{
            if(e.shiftKey)textEdit.selEnd=idx;else{textEdit.selStart=idx;textEdit.selEnd=idx}
            action={type:"text-select",anchor:textEdit.selStart};
          }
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
        if(!l.visible||!td)return false;
        if(inBox(new DOMMatrix(td.matrix).inverse().transformPoint(pt),td))return true;
        // 初次编辑前，PSD 原字形可能落在估算框外。只读点击的像素，不扫描每个文字层。
        if(!td.psdText||l.textPreviewRaster===false)return false;
        return l.ctx.getImageData(Math.floor(pt.x),Math.floor(pt.y),1,1).data[3]>6;
      });
      if(hitTextLayer){
        focusLayers([hitTextLayer]);renderLayerList();
        openTextEditor(hitTextLayer.textData.x,hitTextLayer.textData.y,hitTextLayer.textData.w,hitTextLayer.textData.h,hitTextLayer,hitTextLayer.textData.mode||"paragraph");
        return;
      }
      const snapT=collectSnapTargets(null,{allLayers:true}),sp=snapPoint(pt.x,pt.y,snapT,e.ctrlKey||e.metaKey);
      action={type:"text-box",sx:sp.x,sy:sp.y,ex:sp.x,ey:sp.y,snapTargets:snapT};
      return;
    }
    if(tool==="replaceColor"||tool==="mixer"){
      const base=cloneCanvas(drawCtx.canvas),isMix=tool==="mixer";
      const sz=isMix?toolOpts.mixerSize:toolOpts.replaceSize;
      const fh2=hexToRgb(fgColor);
      const act={type:tool,drawCtx,base,sz,hd:isMix?toolOpts.mixerHard:toolOpts.replaceHard,
        opacity:clamp(toolOpts.replaceOpacity/100,0,1),tol:toolOpts.replaceTol,mode:toolOpts.replaceMode||"hue",
        fgRGB:[fh2[0],fh2[1],fh2[2]],flow:toolOpts.mixerFlow,mix:toolOpts.mixerMix,wet:toolOpts.mixerWet,
        lx:pt.x,ly:pt.y,sx:pt.x,sy:pt.y};
      if(isMix){
        const samp=areaAvgColor(base,pt.x,pt.y,Math.max(3,sz*0.28)),wet=act.wet/100;
        act.mixCol=[act.fgRGB[0]*(1-wet)+samp[0]*wet,act.fgRGB[1]*(1-wet)+samp[1]*wet,act.fgRGB[2]*(1-wet)+samp[2]*wet];
      }
      if(e.shiftKey&&lastStroke?.ctx===drawCtx&&lastStroke.tool===tool)colorToolLine(act,lastStroke.x,lastStroke.y,pt.x,pt.y,sz);
      else for(const [sx,sy] of symmetryPoints(pt.x,pt.y))colorToolStamp(act,sx,sy,sz);
      act.cov=null;render();action=act;return;
    }
    if(tool==="brush"||(tool==="eraser"&&toolOpts.eraserType!=="pencil")){
      const isE=tool==="eraser";
      const sz=isE?toolOpts.eraserSize:toolOpts.brushSize;
      const hd=isE?toolOpts.eraserHard:toolOpts.brushHard;
      const op=isE?toolOpts.eraserOpacity:toolOpts.brushOpacity;
      const shape=isE?toolOpts.eraserShape:toolOpts.brushShape;
      const flow=isE?toolOpts.eraserFlow:toolOpts.brushFlow;
      const mode=isE?(toolOpts.eraserMode||"source-over"):(toolOpts.brushMode||"source-over");
      const spacing=isE?toolOpts.eraserSpacing:toolOpts.brushSpacing;
      const preset=isE?null:findBrushPreset(toolOpts.brushPreset);
      const pen=e.pointerType==="pen";
      const pMul=pen&&preset?.pressureSize?clamp(e.pressure||0.5,0.08,1.4):1;
      const pAlpha=pen&&preset?.pressureOp?clamp(e.pressure||0.5,0.08,1):1;
      // 蒙版模式下：黑色擦除(destination-out)，白色恢复(source-over #fff)
      const maskErase=editingMask&&layer.maskCtx&&(isE||hexToRgb(fgColor).reduce((a,b)=>a+b,0)<380);
      const col=editingMask?"#ffffff":fgColor;
      const erase=editingMask?maskErase:isE;
      const useSz=Math.max(1,sz*pMul);
      const cov=makeCanvas(W,H),covCtx=cov.getContext("2d"),base=cloneCanvas(drawCtx.canvas);
      const act={type:tool,sx:pt.x,sy:pt.y,lx:pt.x,ly:pt.y,smx:pt.x,smy:pt.y,sz:useSz,hd,op,col,erase,shape,flow,mode,spacing,pAlpha,smooth:isE?0:toolOpts.brushSmooth,drawCtx,cov,covCtx,base};
      if(e.shiftKey&&lastStroke?.ctx===drawCtx&&lastStroke.tool===tool)
        brushCoverageLine(act,lastStroke.x,lastStroke.y,pt.x,pt.y,useSz,pAlpha);
      else brushCoverageStamp(act,pt.x,pt.y,useSz,pAlpha);
      applyBrushCoverage(act);
      render();
      action=act;
      return;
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
        sz=Math.max(1,Math.round(toolOpts.pencilSize));op=toolOpts.pencilOpacity;
        shape=toolOpts.pencilShape==="square"?"square":"round";mode=toolOpts.pencilMode||"source-over";
      }
      const px=Math.floor(pt.x),py=Math.floor(pt.y);
      const cov=makeCanvas(W,H),covCtx=cov.getContext("2d");
      const base=cloneCanvas(drawCtx.canvas);
      const tip=pencilTip(erase?"#ffffff":col,shape,sz);
      const act={type:"pencil",toolKey,sx:pt.x,sy:pt.y,lx:pt.x,ly:pt.y,lastPx:px,lastPy:py,sz,op,col,erase,shape,mode,drawCtx,cov,covCtx,base,tip};
      if(e.shiftKey&&lastStroke?.ctx===drawCtx&&lastStroke.tool===toolKey)
        pencilLineCoverage(covCtx,lastStroke.x,lastStroke.y,pt.x,pt.y,sz,col,erase,shape,tip,false);
      else stampPencilCoverage(covCtx,px+0.5,py+0.5,sz,col,erase,shape,tip);
      applyPencilCoverage(act);
      render();
      action=act;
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
        smartLines=[];pushSmartLine("v",sp.lineX);pushSmartLine("h",sp.lineY);drawOverlay();
      }
      action={type:tool,sx:sp.x,sy:sp.y,ex:sp.x,ey:sp.y,snapTargets:snapT,startLineX:sp.lineX,startLineY:sp.lineY};return;
    }
  });

  canvasArea.addEventListener("pointermove",e=>{
    // 手形/空格平移：跳过笔刷光标、坐标换算与状态栏文本更新，避免每帧触发多次布局读取
    if(action?.type==="pan"&&pointers.size<2){
      if(!pointers.has(e.pointerId))return;
      pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
      brushCursor.style.display="none";
      panX=action.panX+(e.clientX-action.sx);panY=action.panY+(e.clientY-action.sy);viewManual=true;applyView();return;
    }
    updateBrushCursor(e);
    const pt=clientToCanvas(e.clientX,e.clientY);
    updateHud(pt.x,pt.y);
    if(!action){
      if(xform)canvasArea.style.cursor=outsideTransform(pt)?rotateCursor:"move";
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
    if(longPressOrigin&&Math.hypot(e.clientX-longPressOrigin.x,e.clientY-longPressOrigin.y)>8)cancelLongPress();
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});

    if(pointers.size===2&&pinchState){
      const [a,b]=[...pointers.values()];
      const dist=Math.hypot(b.x-a.x,b.y-a.y)||1,cx=(a.x+b.x)/2,cy=(a.y+b.y)/2;
      const vr=canvasArea.getBoundingClientRect();
      const nextZoom=clamp(pinchState.zoom*(dist/pinchState.dist),0.08,64),scale=nextZoom/pinchState.zoom;
      zoom=nextZoom;
      panX=(cx-vr.left)-(pinchState.cx-vr.left-pinchState.panX)*scale;
      panY=(cy-vr.top)-(pinchState.cy-vr.top-pinchState.panY)*scale;viewManual=true;
      applyView();return;
    }
    if(!action)return;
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
        let ncx=st.cx+(pt.x-action.sx),ncy=st.cy+(pt.y-action.sy);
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
          const corner=!!(hx&&hy),locked=st.lockRatio!==false,uniform=corner?(e.shiftKey?!locked:locked):false;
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
        const uniform=corner?(e.shiftKey?!locked:locked):false;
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
              if(r>0&&dist*zoom<=9)hits.push({axis,pos,r,dist});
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
      colorToolLine(action,action.lx,action.ly,pt.x,pt.y,action.sz);
      action.lx=pt.x;action.ly=pt.y;render();return;
    }
    if(action.type==="brush"||action.type==="eraser"){
      if(action.smooth>0&&!e.shiftKey){
        const k=1-clamp(action.smooth,0,100)/100*0.85;
        action.smx+=(pt.x-action.smx)*k;action.smy+=(pt.y-action.smy)*k;
        pt.x=action.smx;pt.y=action.smy;
      }
      if(e.shiftKey){
        action.axis??=Math.abs(pt.x-action.sx)>Math.abs(pt.y-action.sy)?"x":"y";
        if(action.axis==="x")pt.y=action.sy;else pt.x=action.sx;
      }
      let mul=1;
      if(e.pointerType==="pen"&&action.type==="brush"){
        const preset=findBrushPreset(toolOpts.brushPreset);
        if(preset.pressureSize)mul=clamp(e.pressure||0.5,0.08,1.4);
      }
      brushCoverageLine(action,action.lx,action.ly,pt.x,pt.y,Math.max(1,action.sz*mul),action.pAlpha);
      action.lx=pt.x;action.ly=pt.y;applyBrushCoverage(action);render();
    }else if(action.type==="pencil"){
      let tx=pt.x,ty=pt.y;
      if(e.shiftKey){
        action.axis??=Math.abs(tx-action.sx)>Math.abs(ty-action.sy)?"x":"y";
        if(action.axis==="x")ty=action.sy;else tx=action.sx;
      }else action.axis=null;
      const px=Math.floor(tx),py=Math.floor(ty);
      if(px===action.lastPx&&py===action.lastPy)return;
      pencilLineCoverage(action.covCtx,action.lx,action.ly,tx,ty,action.sz,action.col,action.erase,action.shape,action.tip,true);
      action.lastPx=px;action.lastPy=py;action.lx=tx;action.ly=ty;
      applyPencilCoverage(action);render();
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
        action.items=moveList.map(snapshot);action.bounds=unionBounds(moveList);action.snapTargets=collectSnapTargets();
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
        action.raf=requestAnimationFrame(()=>{
          action.raf=0;
          if(!action||action.type!=="move"||!action.items)return;
          const ndx=action.lastDx||0,ndy=action.lastDy||0;
          const pdx=action.renderedDx||0,pdy=action.renderedDy||0;
          if(ndx===pdx&&ndy===pdy)return;
          moveItems(action.items,ndx,ndy,false);
          // 只重绘旧位置到新位置覆盖的脏矩形；大图拖动小形状/毛玻璃矩形时不再整幅 17MP 重合成
          let dirty=null;
          if(action.bounds&&action.bounds.w>0&&action.bounds.h>0){
            const pad=moveDirtyPadding(action.items),b=action.bounds;
            const x0=Math.min(b.x+pdx,b.x+ndx)-pad,y0=Math.min(b.y+pdy,b.y+ndy)-pad;
            const x1=Math.max(b.x+b.w+pdx,b.x+b.w+ndx)+pad,y1=Math.max(b.y+b.h+pdy,b.y+b.h+ndy)+pad;
            dirty={x:x0,y:y0,w:x1-x0,h:y1-y0};
          }
          render(dirty);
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
      action.ex=ex;action.ey=ey;
      dragPreview=ctx=>drawShape(ctx,action.sx,action.sy,action.ex,action.ey);drawOverlay();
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
    cancelLongPress();
    if(longPressConsumed){longPressConsumed=false;suppressMenuClickUntil=performance.now()+360}
    pointers.delete(e.pointerId);
    if(pointers.size<2)pinchState=null;
    if(!action)return;
    if(e.type==="pointercancel"&&cancelTextResize())return;
    const act=action;action=null;dragPreview=null;smartLines=[];cropSnapX=null;cropSnapY=null;
    if(act.type.startsWith("text-resize-")&&act.layer){if(act.dirty)changed("调整文本框");return}
    if(act.type==="text-select"||act.type.startsWith("text-resize-")){keepTextFocus();return}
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
    if(act.type.startsWith("xform-")){drawOverlay();return}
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
    if(["brush","eraser","pencil","replaceColor","mixer"].includes(act.type))lastStroke={ctx:act.drawCtx,x:act.lx,y:act.ly,tool:act.toolKey||act.type};
    if(["brush","eraser","pencil","replaceColor","mixer"].includes(act.type))pushHistory(editingMask?"编辑蒙版":act.type==="eraser"?"橡皮擦":act.type==="pencil"?(act.toolKey==="eraser-pencil"?"橡皮擦":"铅笔"):act.type==="replaceColor"?"颜色替换":act.type==="mixer"?"混合器画笔":"画笔");
    else if(act.type==="clone")pushHistory("仿制图章");
        else if(act.type==="move"){
      if(act.items){
        moveItems(act.items,act.lastDx,act.lastDy,true);
        histChangedIds=new Set(act.items.map(i=>i.l.id));
        render();renderLayerList();pushHistory(act.copy?"复制并移动":"移动图层");
      }
      drawOverlay();
    }else if(act.type==="select"||act.type==="lasso"){
      const valid=selection&&(act.type==="select"?selection.w>=1&&selection.h>=1:selection.points.length>=3);
      combineSelection(valid?selection:null,act.previous,act.operation);
    }
    else if(act.type==="text-box"){
      const x=Math.min(act.sx,act.ex),y=Math.min(act.sy,act.ey);
      const bw=Math.abs(act.ex-act.sx),bh=Math.abs(act.ey-act.sy);
      const isPoint=bw<14&&bh<14,vertical=toolOpts.textDir==="vertical";
      drawOverlay();
      openTextEditor(x,y,isPoint?(vertical?Math.max(24,toolOpts.textSize+8):220):bw,isPoint?toolOpts.textSize*1.6:bh,null,isPoint?"point":"paragraph");
    }else if(act.type==="shape"){
      if(Math.hypot(act.ex-act.sx,act.ey-act.sy)>2){
        const shape=createLayer("形状 "+layerSeq,"transparent");
        shape.shapeData=shapeDataFromTool(act.sx,act.sy,act.ex,act.ey);
        renderShapeLayer(shape,true);
        insertLayer(shape);
        // 与 Photoshop 一致：形状创建后默认作为智能对象（可无损缩放/旋转/加智能滤镜）
        convertToSmartObject(shape,{noHistory:true,silent:true});
        changed("新建形状图层（智能对象）");renderToolOpts();
      }else drawOverlay();
    }else if(act.type==="gradient"){
      if(Math.hypot(act.ex-act.sx,act.ey-act.sy)>2){drawGradient(editingMask&&layer.maskCtx||layer.ctx,act.sx,act.sy,act.ex,act.ey);render();pushHistory("渐变填充")}else drawOverlay();
    }
  }
  canvasArea.addEventListener("pointerup",finishPointer);
  canvasArea.addEventListener("pointercancel",e=>{cancelFloatDrag();finishPointer(e)});
  canvasArea.addEventListener("wheel",e=>{
    if(!docs.length)return;
    e.preventDefault();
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
    if(!hasOpaquePixels(patch)){toast("当前图层选区为空，可使用 Ctrl+Alt+Shift+C 合并复制");return}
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
    if(!hasOpaquePixels(out)){toast(merged?"可见区域为空":"当前图层选区为空，可尝试 Ctrl+Alt+Shift+C 合并复制");return}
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
    if(selection?.mask)lastSelection=cloneCanvas(selection.mask);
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
    if(selection?.mask)lastSelection=cloneCanvas(selection.mask);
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
      {label:"选择反向",kbd:"Alt+Shift+Ctrl+I",run:invertSelection},
      {label:"羽化…",run:featherSelectionPrompt},
      {label:"扩展选区…",run:()=>modifySelectionPrompt("expand")},
      {label:"收缩选区…",run:()=>modifySelectionPrompt("contract")},
      {label:"边界选区…",run:()=>modifySelectionPrompt("border")},
      "---",
      {label:"存储选区…",run:saveSelectionPrompt},
      savedSelections.size?{label:"载入选区…",run:loadSelectionPrompt}:null,
      "---",
      {label:"通过拷贝的图层",kbd:"Alt+Ctrl+J",disabled:!canEdit,run:layerViaCopy},
      {label:"通过剪切的图层",kbd:"Alt+Shift+Ctrl+J",disabled:!canEdit,run:layerViaCut},
      {label:"新建图层…",run:()=>$("ps-layer-add").click()},
      "---",
      {label:"自由变换",kbd:"Alt+Ctrl+T",disabled:!canEdit,run:startTransform},
      {label:"变换选区",run:startTransformSelection},
      "---",
      {label:"填充…",kbd:"Alt+F5",disabled:!canEdit,run:openFillDialog},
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
  function loadImageFile(file,asNewDoc,sourceHandle){
    commitTransform();commitTextEdit();
    if(/\.psd$/i.test(file.name||"")){
      file.arrayBuffer().then(ab=>{
        const psd=parsePSD(ab);
        const docResRaw=psd.imageResourcesRaw;
        W=psd.w;H=psd.h;
        const folderMap=new Map(),folderLayers=new Map();
        const ls=psd.layers.map((L,idx)=>{
          if(L.isFolder){
            const f=createLayer(L.name||("组 "+(idx+1)),"transparent",{isFolder:true,opacity:L.opacity,visible:L.visible});
            f.folded=!!L.folded;if(L.colorLabel)f.colorLabel=L.colorLabel;
            folderMap.set(L.id,f.id);folderLayers.set(L.id,f);return f;
          }
          return null;
        });
        for(let idx=0;idx<psd.layers.length;idx++){
          const L=psd.layers[idx];if(!L||L.isFolder)continue;
          const l=createLayer(L.name||("图层 "+(idx+1)),"transparent",{opacity:L.opacity,blend:L.blend,visible:L.visible});
          l.canvas=L.canvas;l.ctx=L.canvas.getContext("2d");
          if(L.fx)l.fx=normalizeFX(cloneFX(L.fx));
          if(L.fillOpacity!=null)l.fx.fillOpacity=L.fillOpacity;
          l.clipped=!!L.clipped;l.alphaLock=!!L.alphaLock;l.lockPos=!!L.lockPos;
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
        // PSD 默认选中最顶层图层（与 Photoshop 一致）
        const topIdx=ls.map((l,i)=>({l,i})).filter(x=>!x.l.isFolder).at(-1)?.i??-1;
        if(doc){doc.activeIdx=topIdx;activeIdx=topIdx;multi.clear()}
        renderLayerList();render();syncLayerControls();updateChannelsPanel();
        recordRecentFile(file.name);
        setTimeout(()=>saveRecentSnapshot(file.name),260);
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
    img.onload=()=>{
      URL.revokeObjectURL(url);
      const nm=(file.name||"粘贴图片").replace(/\.[^.]+$/,"");
      const isJpeg=file.type==="image/jpeg"||/\.jpe?g$/i.test(file.name||"");
      if(asNewDoc||!docs.length){
        const nw=clamp(img.naturalWidth,16,8192),nh=clamp(img.naturalHeight,16,8192);
        W=nw;H=nh;
        const l=createLayer(nm,"transparent");l.ctx.drawImage(img,0,0,nw,nh);
        // 与 Photoshop 一致：直接打开“无透明像素”的图片（JPEG、不含透明通道的 PNG 等）才创建锁定的「背景」图层；
        // 含透明像素的 PNG/WebP/GIF 以普通图层打开，不锁位置/透明像素。
        let opaque=isJpeg;
        if(!opaque){
          try{
            const px=l.ctx.getImageData(0,0,nw,nh).data;opaque=true;
            for(let k=3;k<px.length;k+=4){if(px[k]!==255){opaque=false;break}}
          }catch{opaque=false}
        }
        if(opaque){l.name="背景";l.background=true;l.lockPos=true;l.alphaLock=true}
        if(isJpeg){l._solid=true;l._solidBox={x:0,y:0,w:nw,h:nh}}
        recordRecentFile(file.name||"图片.png");
        const doc=openNewDocTab({name:file.name||"图片.png",w:nw,h:nh,initLayers:[l],useOpenZoom:true});
        if(doc){doc.activeIdx=0;activeIdx=0;multi.clear();renderLayerList();syncLayerControls();updateDocTab()}
        setTool("move");
        setTimeout(()=>saveRecentSnapshot(file.name||"图片.png"),260);
      }else{
        if(xform)commitTransform();
        const l=createLayer(nm,"transparent");
        const s=Math.min(1,W/img.naturalWidth,H/img.naturalHeight),dw=Math.round(img.naturalWidth*s),dh=Math.round(img.naturalHeight*s);
        const dx=Math.round((W-dw)/2),dy=Math.round((H-dh)/2);
        l.ctx.drawImage(img,dx,dy,dw,dh);
        if(isJpeg){l._solid=true;l._solidBox={x:dx,y:dy,w:dw,h:dh}}
        insertLayer(l);
        render();renderLayerList();syncFXQuickPane();pushHistory("置入图层");
        if(!prefs.skipTransform)startTransform();
      }
      toast("已载入 "+nm);
    };
    img.onerror=()=>{URL.revokeObjectURL(url);toast("无法读取该图片")};
    img.src=url;
  }

  async function loadProjectObject(proj,fileName="自动保存工程"){
    if(!proj?.W||!proj?.H||!Array.isArray(proj.layers))throw Error("无效工程");
    if(![proj.W,proj.H].every(n=>Number.isInteger(n)&&n>0&&n<=16384)||!proj.layers.length)throw Error("无效工程尺寸或图层");
    async function decode(url){
      if(!url)return null;
      if(!/^data:image\/png;base64,/.test(url))throw Error("仅支持内嵌 PNG 图层");
      const img=new Image();img.src=url;await img.decode();
      const c=makeCanvas(img.width,img.height);c.getContext("2d").drawImage(img,0,0);return c;
    }
    const smartSourceMap=new Map();
    await Promise.all((Array.isArray(proj.smartSources)?proj.smartSources:[]).map(async source=>{
      if(!source?.id||!source.data)return;
      const canvas=await decode(source.data);
      smartSourceMap.set(source.id,{...source,canvas});
    }));
    const list=await Promise.all(proj.layers.map(async item=>{
      const b=item.backing;
      const backing=b?{x:b.x,y:b.y,canvas:await decode(b.canvas),mask:await decode(b.mask)}:null;
      const canvas=await decode(item.data),mask=await decode(item.mask);
      if(!item.isFolder&&(!canvas||canvas.width!==proj.W||canvas.height!==proj.H))throw Error("图层尺寸无效");
      if(item.adjustment)toneTable(item.adjustment);
      return {item,canvas,mask,backing};
    }));
    const loadedLayers=[];
    W=proj.W;H=proj.H;
    const ids=new Map(list.map(({item})=>[item.id,layerSeq++]));
    for(const {item,canvas,mask,backing} of list){
      const l=createLayer(item.name,"transparent",{...extraState(item),backing,isFolder:!!item.isFolder,
        folderId:item.folderId?ids.get(item.folderId)||0:0,folded:!!item.folded,
        visible:item.visible!==false,opacity:item.opacity??100,blend:item.blend||"source-over",fx:cloneFX(item.fx),textData:item.textData?migrateTextData(item.textData):null});
      if(item.id)l.id=ids.get(item.id);
      if(l._glassBlurOf)l._glassBlurOf=ids.get(l._glassBlurOf)||null;
      if(canvas){l.canvas=canvas;l.ctx=canvas.getContext("2d")}
      if(l.smart){
        const source=smartSourceMap.get(l.smart.sourceId);
        if(source?.canvas)l.smart={...l.smart,source:source.canvas,version:source.version||l.smart.version||1,filters:Array.isArray(l.smart.filters)?l.smart.filters:[]};
        else l.smart=null;
      }
      l.mask=mask;l.maskCtx=mask?.getContext("2d");loadedLayers.push(l);
    }
    recordRecentFile(fileName);
    openNewDocTab({name:fileName,w:proj.W,h:proj.H,initLayers:loadedLayers,useOpenZoom:true});
    setTimeout(()=>saveRecentSnapshot(fileName),320);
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
  function syncSwatches(){$("ps-fg-swatch").style.background=fgColor;$("ps-fg-color").value=fgColor;$("ps-bg-swatch").style.background=bgColor;$("ps-bg-color").value=bgColor;syncPalette()}
  $("ps-fg-color").oninput=e=>{fgColor=e.target.value;pickBG=false;syncSwatches()};
  $("ps-bg-color").oninput=e=>{bgColor=e.target.value;pickBG=true;syncSwatches()};
  $("ps-swap-colors").onclick=()=>{[fgColor,bgColor]=[bgColor,fgColor];syncSwatches()};

  function undoStep(){
    if(action?.type==="move-sel-pixels"){cancelFloatDrag();return}
    restoreHistory(histIdx-1);
  }
  $("ps-undo-btn").onclick=undoStep;
  $("ps-redo-btn").onclick=()=>restoreHistory(histIdx+1);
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
    for(const f of e.dataTransfer.files)if(f.type.startsWith("image/")||f.name.endsWith(".json"))loadImageFile(f,docs.length===0);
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
  [styleDlg,newDlg,expDlg,gradDlg,fillDlg,strokeDlg,expAsDlg].forEach(makeDraggableDialog);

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
    reduceMotion:"ps-pref-reduce-motion",lowMem:"ps-pref-low-mem",fastGrid:"ps-pref-fast-grid",lazyThumbs:"ps-pref-lazy-thumbs"};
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
  let newAspectLock=true,newAspectRatio=1280/720;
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
    if(menubarEl)for(const b of menubarEl.querySelectorAll("button[data-menu]"))b.classList.remove("is-open");
  }
  function getMenuSpec(key){
    const l=activeLayer(),hasSel=!!selection?.mask,canEdit=!!(l&&!l.isFolder&&!(l.adjustment&&!editingMask));
    if(key==="file")return [
      {label:"新建…",kbd:"Ctrl+Alt+N",run:openNewDialog},
      {label:"打开…",kbd:"Ctrl+Alt+O",run:()=>openFileDialog()},
      {label:"在 Bridge 中浏览…",kbd:"Alt+Ctrl+O",disabled:true},
      {label:"打开为…",kbd:"Alt+Shift+Ctrl+O",disabled:true},
      {label:"打开为智能对象…",disabled:true},
      {label:"最近打开文件",children:recentFiles.length?recentFiles.map(n=>({label:n,run:()=>{toast(`浏览器安全限制无法自动读取路径，请重新选择「${n}」`);openFileDialog()}})):[{label:"(暂无记录)",disabled:true}]},
      "---",
      {label:"关闭",kbd:"Ctrl+Alt+W",disabled:!docs.length,run:()=>closeDoc(activeDocId)},
      {label:"关闭全部",kbd:"Alt+Shift+Ctrl+W",disabled:!docs.length,run:()=>{while(docs.length)closeDoc(docs[docs.length-1].id)}},
      {label:"关闭并转到 Bridge…",disabled:true},
      "---",
      {label:"存储",kbd:"Ctrl+S",disabled:!docs.length,run:()=>savePSD(false)},
      {label:"存储为…",kbd:"Alt+Ctrl+S",disabled:!docs.length,run:()=>savePSD(true)},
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
      {label:"自动",children:[{label:"批处理…",disabled:true},{label:"创建快捷批处理…",disabled:true},{label:"图像处理器…",disabled:true}]},
      {label:"脚本",children:[{label:"浏览…",disabled:true},{label:"图像处理器…",disabled:true}]},
      {label:"导入",children:[{label:"变量数据组…",disabled:true},{label:"置入图片为图层…",run:()=>$("ps-file-place").click()}]},
      "---",
      {label:"文件简介…",kbd:"Alt+Shift+Ctrl+I",disabled:true},
      {label:"打印…",kbd:"Ctrl+P",disabled:true},
      {label:"打印一份",kbd:"Alt+Shift+Ctrl+P",disabled:true},
      {label:"退出",kbd:"Ctrl+Q",run:()=>toast("请直接关闭浏览器标签页退出")}
    ];
    if(key==="edit")return [
      {label:"还原",kbd:"Ctrl+Z",disabled:histIdx<=0,run:undoStep},
      {label:"重做",kbd:"Ctrl+Y",disabled:histIdx>=history.length-1,run:()=>restoreHistory(histIdx+1)},
      {label:"切换最终状态",kbd:"Alt+Ctrl+Z",disabled:history.length<2,run:()=>restoreHistory(history.length-1)},
      "---",
      {label:"渐隐…",kbd:"Shift+Ctrl+F",disabled:true},
      "---",
      {label:"剪切",kbd:"Ctrl+X",disabled:!canEdit,run:cutSelectionToClip},
      {label:"拷贝",kbd:"Ctrl+C",disabled:!canEdit,run:()=>copySelectionToClip(false)},
      {label:"合并拷贝",kbd:"Alt+Shift+Ctrl+C",run:()=>copySelectionToClip(true)},
      {label:"粘贴",kbd:"Ctrl+V",disabled:!appClip,run:pasteFromAppClip},
      {label:"选择性粘贴",disabled:true,children:[{label:"原位粘贴…",disabled:true},{label:"粘贴到…",disabled:true}]},
      {label:"清除",kbd:"Delete",disabled:!canEdit,run:clearSelectionPixels},
      "---",
      {label:"搜索",kbd:"Ctrl+F",disabled:true},
      {label:"拼写检查…",disabled:true},
      {label:"查找和替换文本…",disabled:true},
      "---",
      {label:"填充…",kbd:"Alt+F5",disabled:!canEdit,run:openFillDialog},
      {label:"描边…",disabled:!canEdit||!hasSel,run:openStrokeDialog},
      {label:"内容识别填充…",disabled:!canEdit||!hasSel,run:()=>{if(protectText())return;contentAwareFill()}},
      {label:"生成式填充…",disabled:true},
      {label:"生成图像…",disabled:true},
      {label:"移除反射…",disabled:true},
      "---",
      {label:"内容识别缩放",kbd:"Alt+Shift+Ctrl+C",disabled:true},
      {label:"操控变形",disabled:true},
      {label:"透视变形",disabled:true},
      {label:"自由变换",kbd:"Alt+Ctrl+T",disabled:!canEdit,run:startTransform},
      {label:"变换",disabled:!canEdit,children:[
        {label:"缩放",disabled:true},
        {label:"旋转",disabled:true},
        {label:"斜切",disabled:true},
        {label:"扭曲",disabled:true},
        {label:"透视",disabled:true},
        {label:"变形",disabled:true},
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
      {label:"定义画笔预设…",disabled:true},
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
      {label:"键盘快捷键…",kbd:"Alt+Shift+Ctrl+K",run:()=>toast("常用快捷键：V移动 M选框 B画笔 T文字 · 变换 Ctrl+Alt+T · 色阶 Ctrl+L · 曲线 Ctrl+M · 首选项 Ctrl+K（浏览器保留的组合键已改用 Ctrl+Alt）")},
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
        {label:"色相/饱和度…",kbd:"Alt+Ctrl+U",run:()=>toneDialog("hsl")},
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
      {label:"自动色调",kbd:"Alt+Ctrl+L",run:()=>autoTone("autoTone")},
      {label:"自动对比度",kbd:"Alt+Shift+Ctrl+L",run:()=>autoTone("autoContrast")},
      {label:"自动颜色",kbd:"Alt+Ctrl+B",run:()=>autoTone("autoColor")},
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
      {label:"新建图层",kbd:"Alt+Shift+Ctrl+N",run:()=>$("ps-layer-add").click()},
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
      {label:"通过拷贝的图层",kbd:"Alt+Ctrl+J",run:layerViaCopy},
      {label:"通过剪切的图层",kbd:"Alt+Shift+Ctrl+J",disabled:!hasSel||!canEdit,run:layerViaCut},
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
      {label:"向下合并",kbd:"Ctrl+E",run:()=>$("ps-layer-merge").click()},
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
      {label:"重新选择",kbd:"Alt+Shift+Ctrl+D",disabled:!lastSelection,run:reselectLast},
      {label:"反向",kbd:"Alt+Shift+Ctrl+I",disabled:!hasSel,run:invertSelection},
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
      {label:"标尺",kbd:"Alt+Shift+Ctrl+R",checked:showRulers,run:()=>$("ps-ruler-btn").click()},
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
      {label:"画笔设置",kbd:"F5",checked:brushPopOpen,run:()=>{app.classList.remove("is-immersive");toggleBrushPop()}},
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
      {label:"常用快捷键提示",run:()=>toast("V移动 · M选框 · C裁剪 · B画笔 · T文字 · 命令搜索 Ctrl+Alt+P · 变换 Ctrl+Alt+T · 编组 Ctrl+G · 排序 Ctrl+[ ] · 切层 Alt+[ ] · Tab沉浸 · 浏览器会拦 Ctrl+T/N/W，统一用 Ctrl+Alt+…")}
    ];
  }
  function renderMenuItems(container,items,isSub=false){
    container.innerHTML="";
    for(const it of items.filter(Boolean)){
      if(it==="---"){const hr=document.createElement("hr");hr.className="ps-menu-sep";container.append(hr);continue}
      const b=document.createElement("button");b.type="button";b.className="ps-menu-item";
      b.disabled=!!it.disabled;
      b.innerHTML=`<span class="m-left"><span class="m-chk">${it.checked?"✓":""}</span><span>${it.label}</span></span><span class="m-kbd">${it.children?"▸":(it.kbd||"")}</span>`;
      if(!isSub){
        b.onmouseenter=()=>{
          if(it.children&&!it.disabled){
            renderMenuItems(subDrop,it.children,true);
            subDrop.hidden=false;
            const br=b.getBoundingClientRect(),sw=subDrop.offsetWidth||200,sh=subDrop.offsetHeight||160;
            subDrop.style.left=clamp(br.right+2+sw>innerWidth?br.left-sw-2:br.right+2,6,Math.max(6,innerWidth-sw-6))+"px";
            subDrop.style.top=clamp(br.top+sh>innerHeight?innerHeight-sh-6:br.top,6,Math.max(6,innerHeight-sh-6))+"px";
          }else subDrop.hidden=true;
        };
      }
      b.onclick=()=>{
        if(it.disabled||it.children)return;
        closeMenus();it.run();
      };
      container.append(b);
    }
  }
  function openTopMenu(key,btn){
    openMenuKey=key;subDrop.hidden=true;
    for(const b of menubarEl.querySelectorAll("button[data-menu]"))b.classList.toggle("is-open",b.dataset.menu===key);
    renderMenuItems(menuDrop,getMenuSpec(key),false);
    menuDrop.hidden=false;
    const r=btn.getBoundingClientRect(),mw=menuDrop.offsetWidth||214;
    menuDrop.style.left=clamp(r.left+mw>innerWidth?innerWidth-mw-6:r.left,6,Math.max(6,innerWidth-mw-6))+"px";
    menuDrop.style.top=Math.round(r.bottom+2)+"px";
  }
  function toggleImmersive(){
    const on=app.classList.toggle("is-immersive");
    requestAnimationFrame(()=>{drawRulers();syncScrollbars();updateSelFloat()});
  }
  async function toggleFullscreen(){
    try{
      if(document.fullscreenElement){await document.exitFullscreen()}
      else if(document.documentElement.requestFullscreen){await document.documentElement.requestFullscreen()}
      else{toast("当前浏览器不支持网页全屏，请按 F11")}
    }catch{toast("浏览器阻止了全屏请求，请再点一次或按 F11")}
  }
  function syncFullscreenButton(){
    const on=!!document.fullscreenElement,btn=$("ps-immerse-btn");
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
      if(!openMenuKey)return;
      const b=e.target.closest("button[data-menu]");
      if(b&&b.dataset.menu!==openMenuKey)openTopMenu(b.dataset.menu,b);
    });
    document.addEventListener("pointerdown",e=>{
      if(openMenuKey&&!menubarEl.contains(e.target)&&!menuDrop.contains(e.target)&&!subDrop.contains(e.target))closeMenus();
    },true);
  }

  function serializeProject(){
    const smartSourceMap=new Map();
    for(const l of layers){
      if(l.smart?.source&&!smartSourceMap.has(l.smart.sourceId)){
        smartSourceMap.set(l.smart.sourceId,{id:l.smart.sourceId,version:l.smart.version||1,width:l.smart.source.width,height:l.smart.source.height,data:l.smart.source.toDataURL("image/png")});
      }
    }
    return {format:"pugua-ps-project",version:2,W,H,smartSources:[...smartSourceMap.values()],layers:layers.map(l=>({...extraState(l),id:l.id,folded:l.folded,folderId:l.folderId,backing:l.backing?{x:l.backing.x,y:l.backing.y,canvas:l.backing.canvas.toDataURL(),mask:l.backing.mask?.toDataURL()}:null,name:l.name,isFolder:l.isFolder,visible:l.visible,opacity:l.opacity,blend:l.blend,fx:l.fx,textData:l.textData,data:l.isFolder?"":l.canvas.toDataURL("image/png"),mask:l.mask?l.mask.toDataURL("image/png"):""}))};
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
      if(docs.length&&dirty){clearTimeout(autosaveTimer);autosaveTimer=setTimeout(autosaveNow,1200)}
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
  async function autosaveNow(){
    if(!autoSaveEnabled||!docs.length||autosaveBusy)return;
    autosaveBusy=true;
    try{
      const proj=serializeProject();
      await autosaveStore("readwrite",st=>st.put({proj,docName,savedAt:Date.now()}, "latest"));
      lastAutosaveAt=Date.now();
      try{localStorage.setItem(AUTOSAVE_DIRTY_KEY,"1")}catch{}
    }catch(err){/* 存储空间不足时静默跳过，不打断编辑 */}
    autosaveBusy=false;
  }
  function scheduleAutosave(){if(!autoSaveEnabled||!docs.length)return;clearTimeout(autosaveTimer);autosaveTimer=setTimeout(autosaveNow,2800)}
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
  window.addEventListener("pagehide",()=>{if(autoSaveEnabled&&docs.length)autosaveNow();if(!dirty){try{localStorage.setItem(AUTOSAVE_DIRTY_KEY,"0")}catch{}}});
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
        const fh=curDoc.fileHandle;
        // 先处理写入权限（必须在用户点击/按键的激活期内），再生成 PSD，避免大文件导出后激活过期
        const p=fh.queryPermission?await fh.queryPermission({mode:"readwrite"}):"prompt";
        if(p!=="granted"){
          const req=fh.requestPermission?await fh.requestPermission({mode:"readwrite"}):"granted";
          if(req!=="granted"){toast("无原 PSD 写入权限，请用「存储为」");return}
        }
        const blob=exportPSD({name:base,trackName:false,silent:true,download:false});
        if(!blob)return;
        const writable=await fh.createWritable();
        await writable.write(blob);await writable.close();
        docName=fh.name||docName;dirty=false;if(curDoc){curDoc.dirty=false;curDoc.docName=docName}
        renderDocTabs();toast(`已保存到原 PSD：${docName}`);setTimeout(()=>saveRecentSnapshot(docName),260);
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
        setTimeout(()=>saveRecentSnapshot(base+".psd"),260);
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
  blendSel.onchange=()=>{const l=activeLayer();if(!l)return;l.blend=blendSel.value;render();pushHistory("混合模式")};
  layerOpRange.oninput=()=>{const l=activeLayer();if(!l)return;l.opacity=Number(layerOpRange.value);layerOpVal.textContent=l.opacity+"%";render()};
  layerOpRange.onchange=()=>{renderLayerList();pushHistory("图层不透明度")};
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
  function applyTone(l,opacity,base){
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
    ["色相/饱和度…    Ctrl+Alt+U",()=>toneDialog("hsl")],["色彩平衡…",()=>toneDialog("colorBalance")],
    ["照片滤镜…",()=>toneDialog("photoFilter")],["渐变映射…",()=>toneDialog("gradientMap")],
    ["阈值…",()=>toneDialog("threshold")],["海报化…",()=>toneDialog("posterize")],"---",
    ["去色",()=>toneDialog("desat")],["反相",()=>toneDialog("invert")]
  ]);
  $("ps-layer-folder").onclick=()=>{
    const f=createLayer("组 "+layers.length,"transparent",{isFolder:true});
    const list=multi.size?layers.filter(l=>chosen(l)&&!l.isFolder):[];
    const anchor=parent(activeLayer())||activeLayer()||layers.at(-1);
    const index=layers.slice(0,layers.indexOf(anchor)+1).filter(l=>!list.includes(l)).length;
    layers=layers.filter(l=>!list.includes(l));
    for(const l of list)l.folderId=f.id;
    layers.splice(index,0,...list,f);focusLayers([f]);changed("新建图层组");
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
    const canvas=cloneCanvas(src.canvas),mask=cloneCanvas(src.mask);
    const copy={...src,id:++target.layerSeq,name:newName,canvas,ctx:canvas.getContext("2d"),mask,maskCtx:mask?.getContext("2d"),fx:cloneFX(src.fx),textData:src.textData&&{...src.textData},shapeData:cloneShapeData(src.shapeData),smart:null,folderId:0,clipped:false,_thumbCache:null,background:false,...(src.background?{lockPos:false,alphaLock:false}:{})};
    const at=clamp((target.activeIdx??-1)+1,0,target.layers.length);
    target.layers.splice(at,0,copy);target.activeIdx=at;target.dirty=true;
    if(src.isFolder){
      let add=at+1;
      for(const k of layers.filter(x=>x.folderId===src.id)){
        const kc=cloneCanvas(k.canvas),km=cloneCanvas(k.mask);
        const kcopy={...k,id:++target.layerSeq,name:k.name+" 副本",canvas:kc,ctx:kc.getContext("2d"),mask:km,maskCtx:km?.getContext("2d"),fx:cloneFX(k.fx),textData:k.textData&&{...k.textData},shapeData:cloneShapeData(k.shapeData),smart:null,folderId:copy.id,clipped:false,_thumbCache:null};
        target.layers.splice(add++,0,kcopy);
      }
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
    if(activeIdx<=0){toast("已是最底层，无法向下合并");return}
    const top=layers[activeIdx],bot=layers[activeIdx-1];
    if(top.isFolder||bot.isFolder){toast("文件夹不能直接合并");return}
    if(top.adjustment||bot.adjustment||top.clipped||top.folderId!==bot.folderId){toast("请先解除剪贴或选择同组普通图层");return}
    const src=(top.mask||hasAnyFX(top.fx))?renderLayerComposite(top):top.canvas;
    bot.ctx.save();bot.ctx.globalAlpha=top.opacity/100;bot.ctx.globalCompositeOperation=top.blend;
    bot.ctx.drawImage(src,0,0);bot.ctx.restore();
    bot.textData=null;multi.clear();    layers.splice(activeIdx,1);activeIdx--;editingMask=false;render();renderLayerList();pushHistory("向下合并");
  };
  $("ps-layer-del").onclick=()=>{
    if(!activeLayer())return;
    const remove=new Set([...layers.filter(chosen),...targets()]);
    if(remove.size===layers.length){toast("至少保留一个图层");return}
    layers=layers.filter(l=>!remove.has(l));focusLayers([layers[Math.min(activeIdx,layers.length-1)]]);changed("删除图层");
  };

  for(const b of app.querySelectorAll("[data-filter]"))b.onclick=()=>applyFilter(b.dataset.filter);
  for(const b of app.querySelectorAll("[data-xform]"))b.onclick=()=>transformLayer(b.dataset.xform);
  bindBrushPop();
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
  // 移动端横向滑动提示：在可滑动区域（顶部选项栏/底部工具栏/文字浮动栏）边缘显示呼吸箭头，滑到尽头自动消失。
  const hscrollDefs=[];let hscrollRaf=0;
  function updateHScrollCues(){
    hscrollRaf=0;
    const mobile=innerWidth<=900;
    for(const d of hscrollDefs){
      const el=d.el,c=d.cues;
      const r=el.getBoundingClientRect(),cs=getComputedStyle(el);
      const visible=mobile&&el.offsetParent!==null&&cs.display!=="none"&&cs.visibility!=="hidden"&&r.width>40&&r.height>10&&r.bottom>0&&r.top<innerHeight;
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
      set(c.right,el.scrollLeft<max-4,Math.min(innerWidth-12,r.right-(d.rightOffset??14)),y);
    }
  }
  function scheduleHScrollCues(){
    if(hscrollRaf)return;
    hscrollRaf=requestAnimationFrame(updateHScrollCues);
  }
  (()=>{
    const defs=[
      {el:optsBar,rightOffset:16,leftOffset:14},
      {el:$("ps-tools"),rightOffset:54,leftOffset:14},
      {el:textFloat,rightOffset:16,leftOffset:14}
    ].filter(d=>d.el);
    for(const d of defs){
      d.cues={};
      for(const side of ["left","right"]){
        const c=document.createElement("div");
        c.className="ps-hscroll-cue is-"+side;
        c.setAttribute("aria-hidden","true");
        c.innerHTML=side==="right"
          ?'<svg viewBox="0 0 14 14" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 2.5L8.5 7 4 11.5M8 2.5L12.5 7 8 11.5"/></svg>'
          :'<svg viewBox="0 0 14 14" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2.5L5.5 7 10 11.5M6 2.5L1.5 7 6 11.5"/></svg>';
        document.body.appendChild(c);
        d.cues[side]=c;
      }
      d.el.addEventListener("scroll",scheduleHScrollCues,{passive:true});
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
  // 键盘快捷键（避开浏览器保留键：Ctrl+T/N/W、Ctrl+Shift+N/C/J/I 等统一改用 Ctrl+Alt+…）
  let layerPaneHot=false;
  const markLayerPaneHot=e=>{layerPaneHot=!!(e.target instanceof Element&&e.target.closest("#ps-pane-layers"))};
  document.addEventListener("pointerdown",markLayerPaneHot,true);
  document.addEventListener("focusin",markLayerPaneHot,true);
  document.addEventListener("keydown",e=>{
    syncSelModeTemp(e);
    if(e.key==="Escape"&&textMorePop){e.preventDefault();e.stopPropagation();closeTextMorePop();return}
    if(e.key==="Escape"&&warpPopup){e.preventDefault();e.stopPropagation();closeWarpPopup();return}
    if(e.key==="Escape"&&cancelTextResize()){e.preventDefault();return}
    if(e.key==="Escape"&&$("ps-brush-pop")&&!$("ps-brush-pop").hidden){closeBrushPop();return}
    if(fillPickMode&&e.key==="Escape"){fillPickMode=false;canvasArea.style.cursor="";fillDlg.showModal();return}
    if($("ps-tone").open||filterDlg.open||selMaskDlg.open||prefDlg?.open||sizeDlg?.open||newDlg.open||expDlg.open||expAsDlg.open||styleDlg.open||gradDlg.open||fillDlg.open||strokeDlg.open)return;
    if(!e.ctrlKey&&!e.altKey&&!e.shiftKey&&["F5","F6","F7","F8"].includes(e.key)){
      e.preventDefault();
      if(e.key==="F5"){if(!docs.length){toast("请先新建或打开文档");return}toggleBrushPop()}
      else if(e.key==="F6"){app.classList.remove("is-immersive");toggleDock("palette")}
      else if(e.key==="F7"){app.classList.remove("is-immersive");toggleDock("layers")}
      else toast(docs.length?`${docName} · ${W}×${H} px · ${layers.length} 个图层 · 缩放 ${Math.round(zoom*100)}%`:"没有打开的文档");
      return;
    }
    const k=e.key.toLowerCase();
    if(openMenuKey&&k==="escape"){closeMenus();return}
    if(!menu.hidden&&k==="escape"){menu.hidden=true;return}
    const tgt=e.target instanceof Element?e.target:null;
    const inText=!!tgt?.closest("textarea,input[type=text],input[type=search],input[type=email],input[type=url],input[type=password],input:not([type]),[contenteditable='true']");
    if(inText)return;
    const ctrl=e.ctrlKey||e.metaKey;
    if(e.shiftKey&&!ctrl&&!e.altKey&&e.key==="F5"){e.preventDefault();toast("填充已改用 Alt+F5（Shift+F5 会刷新页面）");return}
    const inField=!!tgt?.closest("input,select");
    if(inField&&!ctrl&&!e.altKey)return;
    // 旧版 PS 键位在浏览器里会被 Edge / Windows 抢占：尽量拦住并提示新的安全组合键
    if(ctrl&&!e.altKey&&!e.shiftKey){
      const hint={w:"关闭文档改用 Ctrl+Alt+W",n:"新建改用 Ctrl+Alt+N",o:"打开改用 Ctrl+Alt+O",t:"自由变换改用 Ctrl+Alt+T",u:"色相/饱和度改用 Ctrl+Alt+U",r:"标尺改用 Ctrl+Alt+Shift+R",j:"拷贝图层改用 Ctrl+Alt+J",p:""}[k];
      if(hint!==undefined){e.preventDefault();if(hint)toast("浏览器快捷键冲突："+hint);return}
    }
    if(ctrl&&e.shiftKey&&!e.altKey){
      const hint={n:"新建图层改用 Ctrl+Alt+Shift+N",c:"合并拷贝改用 Ctrl+Alt+Shift+C",j:"剪切图层改用 Ctrl+Alt+Shift+J",i:"反选/内部命令改用 Ctrl+Alt+Shift+I",b:"自动颜色改用 Ctrl+Alt+B",d:"重新选择改用 Ctrl+Alt+Shift+D",l:"自动色调改用 Ctrl+Alt+L",w:"关闭全部改用 Ctrl+Alt+Shift+W"}[k];
      if(hint){e.preventDefault();toast("浏览器快捷键冲突："+hint);return}
    }
    if(ctrl&&!e.altKey&&!e.shiftKey&&k==="q"){e.preventDefault();toast("请直接关闭浏览器标签页退出");return}
    if(e.key==="Tab"&&!textEdit){e.preventDefault();toggleImmersive();return}
    // 只注册不会被 Edge / Windows 抢占的组合键，浏览器保留键避开
    if(ctrl&&e.altKey&&!e.shiftKey&&k==="n"){e.preventDefault();openNewDialog();return}
    if(ctrl&&e.altKey&&!e.shiftKey&&k==="o"){e.preventDefault();openFileDialog();return}
    if(ctrl&&!e.shiftKey&&!e.altKey&&k==="k"){e.preventDefault();openPrefDialog();return}
    if(ctrl&&!e.shiftKey&&!e.altKey&&k==="p"){e.preventDefault();toast("网页版暂不支持直接打印，请用「文件 > 导出」保存 PNG 或 PSD 后打印");return}
    if(!docs.length)return;
    if(ctrl&&e.altKey&&!e.shiftKey&&k==="w"){e.preventDefault();closeDoc(activeDocId);return}
    if(ctrl&&e.altKey&&e.shiftKey&&k==="w"){e.preventDefault();while(docs.length)closeDoc(docs[docs.length-1].id);return}
    if(ctrl&&e.altKey&&!e.shiftKey&&k==="i"){e.preventDefault();openSizeDialog("image");return}
    if(ctrl&&e.altKey&&!e.shiftKey&&k==="c"){e.preventDefault();openSizeDialog("canvas");return}
    if(ctrl&&e.altKey&&!e.shiftKey&&k==="z"){e.preventDefault();restoreHistory(history.length-1);return}
    if(ctrl&&e.altKey&&!e.shiftKey&&k==="t"){e.preventDefault();startTransform();return}
    if(ctrl&&e.altKey&&!e.shiftKey&&k==="e"){e.preventDefault();openExportAsDialog("doc");return}
    if(ctrl&&e.altKey&&e.shiftKey&&k==="n"){e.preventDefault();$("ps-layer-add").click();return}
    if(ctrl&&e.altKey&&!e.shiftKey&&k==="j"){e.preventDefault();layerViaCopy();return}
    if(ctrl&&e.altKey&&e.shiftKey&&k==="j"){e.preventDefault();layerViaCut();return}
    if(ctrl&&e.altKey&&e.shiftKey&&k==="c"){e.preventDefault();copySelectionToClip(true);return}
    if(ctrl&&e.altKey&&e.shiftKey&&k==="r"){e.preventDefault();$("ps-ruler-btn").click();return}
    if(ctrl&&e.altKey&&!e.shiftKey&&k==="r"){e.preventDefault();openSelectMaskDialog();return}
    if(ctrl&&e.altKey&&!e.shiftKey&&k==="l"){e.preventDefault();autoTone("autoTone");return}
    if(ctrl&&e.altKey&&e.shiftKey&&k==="l"){e.preventDefault();autoTone("autoContrast");return}
    if(ctrl&&e.altKey&&!e.shiftKey&&k==="b"){e.preventDefault();autoTone("autoColor");return}
    if(ctrl&&e.altKey&&!e.shiftKey&&k==="u"){e.preventDefault();toneDialog("hsl");return}
    if(ctrl&&e.altKey&&!e.shiftKey&&k==="s"){e.preventDefault();savePSD(false);return}
    if(ctrl&&!e.altKey&&k==="s"){e.preventDefault();savePSD(false);return}
    if(ctrl&&e.altKey&&e.shiftKey&&k==="d"){e.preventDefault();reselectLast();return}
    if(ctrl&&e.altKey&&e.shiftKey&&k==="i"){e.preventDefault();invertSelection();return}
    if(e.altKey&&!ctrl&&e.key==="F5"){e.preventDefault();openFillDialog();return}
    if(ctrl&&e.altKey&&!e.shiftKey&&k==="f"){e.preventDefault();repeatLastFilter();return}
    if(ctrl&&e.altKey&&!e.shiftKey&&k==="p"){e.preventDefault();openCommandPalette();return}
    if(ctrl&&!e.shiftKey&&k==="e"){e.preventDefault();$("ps-layer-merge").click();return}
    if(ctrl&&e.shiftKey&&k==="e"){e.preventDefault();mergeVisibleLayers();return}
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
    if(ctrl&&k==="z"){e.preventDefault();if(e.shiftKey)restoreHistory(histIdx+1);else undoStep();return}
    if(ctrl&&k==="y"){e.preventDefault();restoreHistory(histIdx+1);return}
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
      moveItems(targets().map(snapshot),dx,dy,true);changed("微调位置");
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
      if(k==="u"&&tool==="shape"){
        const cur=SHAPE_CYCLE.includes(toolOpts.shapeType)?toolOpts.shapeType:"rect";
        toolOpts.shapeType=SHAPE_CYCLE[(SHAPE_CYCLE.indexOf(cur)+1)%SHAPE_CYCLE.length];
        setTool("shape");renderToolOpts();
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
        toolOpts[p]=clamp(toolOpts[p]+dir*10,0,100);toast((tool==="brush"?"画笔":"橡皮擦")+"硬度 "+toolOpts[p]+"%");renderToolOpts();
      }else{
        const p=tool==="pencil"?"pencilSize":tool==="brush"?"brushSize":tool==="eraser"?"eraserSize":tool==="clone"?"cloneSize":tool==="replaceColor"?"replaceSize":tool==="mixer"?"mixerSize":tool==="heal"?"healSize":"histSize";
        const step=tool==="pencil"?(toolOpts[p]<=4?1:4):(tool==="clone"||tool==="heal"||tool==="histbrush"?8:4);
        toolOpts[p]=clamp(toolOpts[p]+dir*step,1,tool==="pencil"?128:tool==="replaceColor"?180:tool==="mixer"?200:300);renderToolOpts();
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
  // 三块面板之间可拖拽调整高度
  for(const rz of sideEl.querySelectorAll(".ps-panel-resizer")){
    rz.addEventListener("pointerdown",e=>{
      e.preventDefault();rz.setPointerCapture(e.pointerId);
      const which=rz.dataset.resize,block=which==="color"?$("ps-palette"):$("ps-block-inspector");if(!block)return;
      const startY=e.clientY,startH=block.getBoundingClientRect().height,minH=which==="color"?90:90;
      const maxH=Math.max(minH,sideEl.clientHeight-120);
      const move=ev=>{const h=clamp(startH+ev.clientY-startY,minH,maxH);block.style.flex="0 0 "+h+"px";block.style.height=h+"px"};
      const up=()=>{rz.removeEventListener("pointermove",move);rz.removeEventListener("pointerup",up);rz.removeEventListener("pointercancel",up);try{rz.releasePointerCapture(e.pointerId)}catch{};drawOverlay?.()};
      rz.addEventListener("pointermove",move);rz.addEventListener("pointerup",up);rz.addEventListener("pointercancel",up);
    });
    rz.addEventListener("dblclick",()=>{const which=rz.dataset.resize,block=which==="color"?$("ps-palette"):$("ps-block-inspector");if(block){block.style.flex="";block.style.height=""}});
  }
  let inspectorBound=false,channelBound=false;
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
      const typ=l.isFolder?"组":l.adjustment?"调整图层":l.textData?"文字图层":l.shapeData?"形状图层":editingMask?"蒙版":"像素图层";
      metaEl.textContent=box?`${typ} · ${Math.round(box.x)},${Math.round(box.y)} · ${Math.round(box.w)}×${Math.round(box.h)}`:`${typ} · ${W}×${H}`;
      if(icoEl)icoEl.textContent=l.isFolder?"📁":l.adjustment?"◐":l.textData?"T":l.shapeData?"⬚":"▣";
      if(l.textData&&!l.isFolder){/* 文字属性由下方专用面板接管 */}
    }
    const boxEl=$("ps-layer-transform");
    if(boxEl){
      for(const inp of boxEl.querySelectorAll("input[data-lframe]")){
        const k=inp.dataset.lframe,disabled=!l||l.isFolder;
        inp.disabled=disabled;
        if(!disabled){
          const v=k==="w"?(box?box.w:W):k==="h"?(box?box.h:H):k==="x"?(box?box.x:0):(box?box.y:0);
          if(document.activeElement!==inp)inp.value=Math.round(v);
        }
      }
    }
    let sfEl=$("ps-smart-filters");
    if(!sfEl&&$("ps-inspector-props")){
      sfEl=document.createElement("details");sfEl.id="ps-smart-filters";sfEl.open=true;
      sfEl.innerHTML='<summary>智能滤镜</summary><div id="ps-smart-filter-list"></div>';
      $("ps-inspector-props").insertBefore(sfEl,$("ps-shape-props"));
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
    const sd=l?.shapeData&&!l.isFolder?l.shapeData:null;
    const shapePropsEl=$("ps-shape-props");
    if(shapePropsEl){
      shapePropsEl.hidden=!hasDoc||!sd;
      if(sd){
        const setVal=(id,v)=>{const el=$(id);if(el&&document.activeElement!==el)el.value=v};
        const f=$("ps-shape-fill");if(f&&document.activeElement!==f)f.value=sd.fill||"#000000";
        const sc=$("ps-shape-stroke");if(sc&&document.activeElement!==sc)sc.value=sd.stroke||"#000000";
        $("ps-shape-fill-on").checked=sd.fillOn!==false;
        $("ps-shape-stroke-on").checked=!!sd.strokeOn;
        setVal("ps-shape-stroke-w",Math.round(Number(sd.strokeWidth)||0));
        setVal("ps-shape-angle",Math.round((Number(sd.angle)||0)*10)/10);
        const rr=sd.radii||[0,0,0,0],map={r0:0,r1:1,r2:3,r3:2};
        for(const [id,idx] of Object.entries(map))setVal("ps-shape-"+id,Math.round(Number(rr[idx])||0));
        const rsum=$("ps-shape-r-summary");if(rsum)rsum.textContent=[rr[0],rr[1],rr[3],rr[2]].map(v=>Math.round(Number(v)||0)+"像素").join(" ");
        for(const b of $("ps-shape-align")?.querySelectorAll("[data-shape-align]")||[])b.setAttribute("aria-pressed",String((sd.strokeAlign||"center")===b.dataset.shapeAlign));
        $("ps-shape-link")?.setAttribute("aria-pressed",String(sd.linked!==false));
      }
    }
    const glassBox=$("ps-glass-box");
    if(glassBox){
      const canGlass=hasDoc&&!!l&&!l.isFolder&&!l.adjustment&&!l.locked&&!l._glassBlurOf&&(!!l.shapeData||!!l.fx?.backdropBlur?.on);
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
    for(const b of $("ps-prop-align")?.querySelectorAll("button")||[])b.disabled=!l||l.isFolder;
    for(const b of $("ps-prop-quick")?.querySelectorAll("button")||[])b.disabled=!l;
    if(!inspectorBound){
      $("ps-glass-presets")?.addEventListener("click",e=>{
        if(!e.target.closest("#ps-glass-blur-btn"))return;
        const l=activeLayer();
        if(!l||l.isFolder||l.adjustment){toast("请先选择形状图层");return}
        if(!l.shapeData&&!l.fx?.backdropBlur?.on){toast("高斯模糊快捷按钮仅支持形状图层");return}
        const run=()=>{const l2=activeLayer();if(!l2||l2.isFolder||l2.adjustment)return;if(l2.fx?.backdropBlur?.on)materializeGlassLayer(l2);else applyGlassShortcut(l2)};
        if(needBlurFallbackNotice()){showBlurFallbackNotice(run);return}
        run();
      });
      inspectorBound=true;
      boxEl?.addEventListener("change",e=>{
        const inp=e.target.closest("input[data-lframe]");if(!inp)return;
        const l=activeLayer();if(!l||l.isFolder)return;
        if(l.lockPos&&["x","y"].includes(inp.dataset.lframe)){toast("图层位置已锁定");syncInspectorProps();return}
        const b=layerContentBounds(l)||{x:0,y:0,w:W,h:H},v=Number(inp.value);
        if(!isFinite(v)){syncInspectorProps();return}
        const k=inp.dataset.lframe;let m=new DOMMatrix(),msg="变换图层";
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
        const l=activeLayer();if(!l||l.isFolder)return;const b=layerContentBounds(l);if(!b)return;
        const cx=b.x+b.w/2,cy=b.y+b.h/2;
        if(l.shapeData){
          const sd=l.shapeData;
          if(btn.dataset.lframe==="flipX"){sd.x=2*cx-(sd.x+sd.w);if(sd.p0){sd.p0.x=2*cx-sd.p0.x;sd.p1.x=2*cx-sd.p1.x}sd.angle=-sd.angle}
          else{sd.y=2*cy-(sd.y+sd.h);if(sd.p0){sd.p0.y=2*cy-sd.p0.y;sd.p1.y=2*cy-sd.p1.y}sd.angle=-sd.angle}
          renderShapeLayer(l);changed(btn.dataset.lframe==="flipX"?"水平翻转形状":"垂直翻转形状");return;
        }
        const m=btn.dataset.lframe==="flipX"?new DOMMatrix().translate(cx,0).scale(-1,1).translate(-cx,0):new DOMMatrix().translate(0,cy).scale(1,-1).translate(0,-cy);
        mapLayer(snapshot(l),m,true);changed(btn.dataset.lframe==="flipX"?"水平翻转图层":"垂直翻转图层");
      });
      $("ps-prop-align")?.addEventListener("click",e=>{
        const btn=e.target.closest("[data-lalign]");if(!btn)return;
        const l=activeLayer();if(!l||l.isFolder)return;const b=layerContentBounds(l);if(!b)return;
        let dx=0,dy=0;const k=btn.dataset.lalign;
        if(k==="left")dx=-b.x;else if(k==="hcenter")dx=(W-b.w)/2-b.x;else if(k==="right")dx=W-b.w-b.x;
        else if(k==="top")dy=-b.y;else if(k==="vcenter")dy=(H-b.h)/2-b.y;else if(k==="bottom")dy=H-b.h-b.y;
        if(!dx&&!dy)return;
        mapLayer(snapshot(l),new DOMMatrix().translate(Math.round(dx),Math.round(dy)),true);changed("对齐图层");
      });
      $("ps-prop-quick")?.addEventListener("click",e=>{
        const btn=e.target.closest("[data-quick]");if(!btn)return;const l=activeLayer();if(!l)return;const k=btn.dataset.quick;
        if(k==="center"){
          if(l.isFolder){toast("文件夹请展开后对齐内部图层");return}
          const b=layerContentBounds(l);if(!b)return;
          mapLayer(snapshot(l),new DOMMatrix().translate(Math.round((W-b.w)/2-b.x),Math.round((H-b.h)/2-b.y)),true);changed("居中到画布");
        }else if(k==="fit"){transformLayer("fit")}
        else if(k==="clear"){
          if(l.isFolder||l.textData){toast("文字图层和文件夹不能直接清空像素");return}
          l.ctx.clearRect(0,0,W,H);l.backing=null;dropLayerSolid(l);changed("清空当前层");
        }else if(k==="dup"){openDuplicateDialog()}
      });
      // 形状属性面板交互
      const withShape=(fn)=>{const l=activeLayer();if(!l?.shapeData)return false;fn(l.shapeData);renderShapeLayer(l);render();return true};
      const commitShape=(label)=>{const l=activeLayer();if(!l?.shapeData)return;renderLayerList();syncInspectorProps();changed(label)};
      const bindLive=(id,evName,mutate,label)=>{const el=$(id);if(!el)return;el.addEventListener("input",e=>{withShape(sd=>mutate(sd,e.target.value,e.target))});el.addEventListener("change",e=>{if(withShape(sd=>mutate(sd,e.target.value,e.target)))commitShape(label)})};
      bindLive("ps-shape-fill","input",(sd,v)=>{sd.fill=v;sd.fillOn=true},"修改形状填充颜色");
      bindLive("ps-shape-stroke","input",(sd,v)=>{sd.stroke=v;sd.strokeOn=true},"修改形状描边颜色");
      bindLive("ps-shape-stroke-w","input",(sd,v)=>{sd.strokeWidth=clamp(Number(v)||0,0,500)},"调整形状描边宽度");
      bindLive("ps-shape-angle","input",(sd,v)=>{sd.angle=Number(v)||0},"旋转形状");
      $("ps-shape-fill-on")?.addEventListener("change",e=>{if(withShape(sd=>{sd.fillOn=e.target.checked}))commitShape("切换形状填充")});
      $("ps-shape-stroke-on")?.addEventListener("change",e=>{if(withShape(sd=>{sd.strokeOn=e.target.checked}))commitShape("切换形状描边")});
      const rMap={r0:0,r1:1,r2:3,r3:2};
      for(const [rid,idx] of Object.entries(rMap)){
        const el=$("ps-shape-"+rid);if(!el)continue;
        const mut=(sd,v)=>{const lim=Math.min(sd.w,sd.h)/2,num=clamp(Number(v)||0,0,Math.max(0,lim));if(!sd.radii)sd.radii=[0,0,0,0];if(sd.linked!==false)sd.radii=[num,num,num,num];else sd.radii[idx]=num};
        el.addEventListener("input",e=>withShape(sd=>mut(sd,e.target.value)));
        el.addEventListener("change",e=>{if(withShape(sd=>mut(sd,e.target.value)))commitShape("调整形状圆角")});
      }
      $("ps-shape-link")?.addEventListener("click",()=>{const l=activeLayer();if(!l?.shapeData)return;const sd=l.shapeData;sd.linked=sd.linked===false;if(sd.linked){const r=Math.max(...(sd.radii||[0,0,0,0]));sd.radii=[r,r,r,r]}renderShapeLayer(l);render();renderLayerList();syncInspectorProps()});
      $("ps-shape-align")?.addEventListener("click",e=>{const btn=e.target.closest("[data-shape-align]");if(!btn)return;if(withShape(sd=>{sd.strokeAlign=btn.dataset.shapeAlign}))commitShape("修改描边对齐")});
      $("ps-shape-pathfinder")?.addEventListener("click",e=>{const btn=e.target.closest("[data-shape-op]");if(btn)pathfinderShapes(btn.dataset.shapeOp)});
    }
  }
  function pathfinderShapes(op){
    const picked=layers.filter(l=>chosen(l)&&l.shapeData&&!l.isFolder);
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
  let fontSignature="",inspectedLayer=null,wasEditing=false;
  function syncProperties(){
    const l=activeLayer(),t=textEdit?.td||l?.textData;
    properties.hidden=!docs.length||!t||editingMask||(!l&&!textEdit);
    $("ps-ink").hidden=properties.hidden;
    if(properties.hidden){inspectedLayer=null;wasEditing=false;return}
    if(inspectedLayer!==l||(!wasEditing&&textEdit)){
      toggleDock("prop",true);
      if(matchMedia("(max-width:900px)").matches)toggleDock("palette",false);
      propBody.scrollTop=0;sideEl.scrollTop=0;
    }
    inspectedLayer=l;wasEditing=!!textEdit;
    const fontSelect=propBody.querySelector("select[data-char=font]");
    const fonts=allFonts().filter(f=>f.loaded).map(f=>f.family);
    const st=textEdit?inspectRangeStyles(t,textEdit.selStart,textEdit.selEnd,textEdit.pendingStyle):inspectRangeStyles(t,0,t.text.length);
    if(st.font!==MIXED&&!fonts.includes(st.font))fonts.unshift(st.font);
    const sig=fonts.join("|");
    if(sig!==fontSignature){
      fontSignature=sig;fontSelect.replaceChildren(...fonts.map(f=>new Option(f,f)));
    }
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
    if(!vv||!isCoarse())return;
    // 键盘弹出时保持整页高度，否则输入区域会被压扁、失焦。
    if(textEdit||document.activeElement?.matches?.("textarea,input,select"))return;
    document.documentElement.style.setProperty("--ps-vv-height",vv.height+"px");
    document.documentElement.style.setProperty("--ps-vv-top",Math.max(0,vv.offsetTop)+"px");
  }
  syncVisibleViewport();
  window.visualViewport?.addEventListener("resize",syncVisibleViewport);
  window.visualViewport?.addEventListener("scroll",syncVisibleViewport);
  function handleViewportResize(){
    if(!docs.length)return;
    if(performance.now()<skipResizeFit)return;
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
})();


