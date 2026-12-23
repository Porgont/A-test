// Conium Acid 的工具箱 · Photoshop 专业网页修图引擎（100% 本地处理，仿 PS 交互，适配桌面与移动端）
(function(){
  "use strict";
  const app=document.getElementById("ps-app");
  if(!app)return;

  const $=id=>document.getElementById(id);
  const display=$("ps-display"),dctx=display.getContext("2d");
  const overlay=$("ps-overlay"),octx=overlay.getContext("2d");
  const canvasArea=$("ps-canvas-area"),stageWrap=$("ps-stage-wrap"),checker=$("ps-checker");
  const optsBar=$("ps-opts"),layerListEl=$("ps-layer-list"),hud=$("ps-hud"),toastEl=$("ps-toast");
  const sideEl=$("ps-side"),zoomRead=$("ps-zoom-read"),brushCursor=$("ps-brush-cursor");
  const blendSel=$("ps-blend-mode"),layerOpRange=$("ps-layer-opacity"),layerOpVal=$("ps-layer-opacity-val");
  const docNameEl=$("ps-doc-name"),docMetaEl=$("ps-doc-meta"),histListEl=$("ps-hist-list");

  let W=1280,H=720,docName="未命名-1.png",dirty=false;
  let zoom=1,panX=40,panY=30;
  let tool="brush",fgColor="#1c5bdc",bgColor="#ffffff";
  let layers=[],activeIdx=0,layerSeq=1,editingMask=false;
  let history=[],histIdx=-1,MAX_HIST=50;
  let selection=null,lastSelection=null; // 已确认选区使用 alpha 蒙版。
  let selFloatBuf=null; // 选区像素浮动层（支持多次停顿续拖不破坏中途经过的底层像素）
  const savedSelections=new Map();
  let appClip=null,lastFilter=null,fillPickMode=false;
  let cropRect=null;
  let xform=null; // {items?, selectionOnly?, origMask?, bx,by,bw,bh, cx,cy, sx,sy, rot}
  let textEdit=null; // {el, textarea, x,y,w,h, editingLayerId}
  let cloneSrc=null; // {x,y,offsetX,offsetY,active}
  let spaceDown=false,toastTimer=0,antsOffset=0,adjBackup=null;
  let showRulers=true,showGuides=true,snapEnabled=true;
  let guides=[]; // {axis:'h'|'v', pos:number}
  let smartLines=[]; // {axis:'h'|'v', pos:number}
  const rulerX=$("ps-ruler-x"),rulerY=$("ps-ruler-y");
  const selFloat=$("ps-sel-float"),scrollXEl=$("ps-scroll-x"),scrollYEl=$("ps-scroll-y");
  const scrollXThumb=$("ps-scroll-x-thumb"),scrollYThumb=$("ps-scroll-y-thumb");
  const fillDlg=$("ps-fill-dialog"),strokeDlg=$("ps-stroke-dialog");

  const toolOpts={
    feather:0,lassoMode:"free",textLeading:125,textTracking:0,
    autoSelect:true,showTransform:true,alignTo:"canvas",
    selShape:"rect",selMode:"replace",wandContiguous:true,wandAllLayers:false,
    brushSize:18,brushHard:75,brushOpacity:100,
    eraserSize:28,eraserHard:80,eraserOpacity:100,
    cloneSize:30,cloneHard:65,
    mosaicSize:32,mosaicMode:"mosaic",mosaicStrength:12,
    tolerance:32,
    gradType:"linear",gradPresetIdx:0,gradReverse:false,
    shapeType:"rect",shapeFill:true,shapeStroke:true,shapeWidth:4,
    textFont:"Microsoft YaHei",textWeight:"700",textItalic:false,textUnderline:false,textStrike:false,textSize:48,textAlign:"left",textColor:"#1c5bdc",
    cropRatio:"free",cropDelete:true,cropFill:"transparent"
  };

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

  function defaultStroke(){return {on:false,size:4,pos:"outside",color:"#ffffff",opacity:100}}
  function defaultDropShadow(){return {on:false,color:"#0a1938",opacity:55,angle:120,dist:8,spread:0,size:14}}
  function defaultFX(){
    const s0=defaultStroke(),d0=defaultDropShadow();
    return {
      fillOpacity:100,
      strokes:[s0],stroke:s0,
      innerShadow:{on:false,color:"#000000",opacity:55,angle:120,dist:6,size:10},
      innerGlow:{on:false,color:"#ffffff",opacity:60,size:12},
      colorOverlay:{on:false,color:"#1c5bdc",opacity:100},
      gradOverlay:{on:false,c1:"#3074ef",c2:"#57d4ff",stops:[{pos:0,color:"#3074ef",op:100},{pos:100,color:"#57d4ff",op:100}],angle:135,reverse:false,scale:100,opacity:100},
      outerGlow:{on:false,color:"#38bdf8",opacity:80,size:18},
      dropShadows:[d0],dropShadow:d0
    };
  }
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
    raw.innerShadow=Object.assign(def.innerShadow,raw.innerShadow||{});
    raw.innerGlow=Object.assign(def.innerGlow,raw.innerGlow||{});
    raw.colorOverlay=Object.assign(def.colorOverlay,raw.colorOverlay||{});
    const go=Object.assign(def.gradOverlay,raw.gradOverlay||{});
    if(!Array.isArray(go.stops)||go.stops.length<2){
      go.stops=[{pos:0,color:go.c1||"#3074ef",op:100},{pos:100,color:go.c2||"#57d4ff",op:100}];
    }else{
      go.stops=go.stops.map(s=>({pos:clamp(Number(s.pos)||0,0,100),color:s.color||"#3074ef",op:clamp(Number(s.op??100),0,100)}));
    }
    go.scale=clamp(Number(go.scale??100),10,200);
    go.reverse=!!go.reverse;
    raw.gradOverlay=go;
    raw.outerGlow=Object.assign(def.outerGlow,raw.outerGlow||{});
    return raw;
  }
  function cloneFX(fx){return normalizeFX(JSON.parse(JSON.stringify(fx||defaultFX())))}
  function hasAnyFX(fx){
    if(!fx)return false;
    const strokes=Array.isArray(fx.strokes)?fx.strokes:(fx.stroke?[fx.stroke]:[]);
    const shadows=Array.isArray(fx.dropShadows)?fx.dropShadows:(fx.dropShadow?[fx.dropShadow]:[]);
    return !!(strokes.some(s=>s?.on)||shadows.some(d=>d?.on)||fx.innerShadow?.on||fx.innerGlow?.on||fx.colorOverlay?.on||fx.gradOverlay?.on||fx.outerGlow?.on);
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
  function hexToRgb(hex){const h=(hex||"#000000").replace("#","");return [parseInt(h.slice(0,2),16)||0,parseInt(h.slice(2,4),16)||0,parseInt(h.slice(4,6),16)||0]}
  function rgbToHex(r,g,b){return "#"+[r,g,b].map(x=>clamp(Math.round(x),0,255).toString(16).padStart(2,"0")).join("")}
  function rgbaStr(hex,op){const [r,g,b]=hexToRgb(hex);return `rgba(${r},${g},${b},${clamp(op,0,100)/100})`}

  /* ---------- 图层模型 ---------- */
  function createLayer(name,fill,opts){
    const canvas=makeCanvas(W,H),ctx=canvas.getContext("2d");
    if(fill&&fill!=="transparent"){ctx.fillStyle=fill;ctx.fillRect(0,0,W,H)}
    return Object.assign({
      id:layerSeq++,name:name||("图层 "+layerSeq),canvas,ctx,mask:null,maskCtx:null,
      visible:true,opacity:100,blend:"source-over",fx:defaultFX(),
      isFolder:false,folded:false,folderId:0,textData:null
    },opts||{});
  }
  function activeLayer(){return layers[activeIdx]||layers[0]}
  let multi=new Set(),lastStroke=null,polygon=null,cropAngle=0;
  const chosen=l=>l===activeLayer()||multi.has(l.id);
  const parent=l=>layers.find(g=>g.isFolder&&g.id===l.folderId);
  const targets=()=>layers.filter(l=>!l.isFolder&&(chosen(l)||parent(l)&&chosen(parent(l))));
  function focusLayers(list){
    if(!list.length)return;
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
    if(!list.includes(l))list.push(l);else if(list.length>1)list.splice(list.indexOf(l),1);
    focusLayers(list);syncLayerControls();syncFXQuickPane();drawOverlay();
  }
  function insertLayer(l){
    const cur=activeLayer();
    l.folderId=cur.isFolder?cur.id:cur.folderId;
    if(cur.isFolder)cur.folded=false;
    layers.splice(activeIdx+(cur.isFolder?0:1),0,l);focusLayers([l]);
  }
  function copyLayers(){
    const originals=layers.filter(chosen),members=targets(),copies=new Map();
    for(const l of layers.filter(l=>chosen(l)||members.includes(l))){
      const canvas=cloneCanvas(l.canvas),mask=cloneCanvas(l.mask);
      copies.set(l,{...l,id:layerSeq++,name:l.name+" 副本",canvas,ctx:canvas.getContext("2d"),mask,maskCtx:mask?.getContext("2d"),fx:cloneFX(l.fx),textData:l.textData&&{...l.textData}});
    }
    for(const [l,c] of copies){
      if(copies.has(parent(l))){c.folderId=copies.get(parent(l)).id;continue}
      const kids=l.isFolder?[...copies.values()].filter(x=>x.folderId===c.id):[];
      layers.splice(layers.indexOf(l)+1,0,...kids,c);
    }
    focusLayers(originals.map(l=>copies.get(l)));renderLayerList();
  }
  function extraState(l){
    return {alphaLock:!!l.alphaLock,lockPos:!!l.lockPos,colorTag:l.colorTag||"",clipped:!!l.clipped,adjustment:l.adjustment,backing:l.backing};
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
  if($("ps-home-open"))$("ps-home-open").onclick=()=>$("ps-file-open").click();
  const RECENT_FILES_KEY="ps-recent-files-v1";
  let recentFiles=[];
  try{recentFiles=JSON.parse(localStorage.getItem(RECENT_FILES_KEY)||"[]")}catch{}
  function recordRecentFile(name){
    if(!name)return;
    recentFiles=[name,...recentFiles.filter(x=>x!==name)].slice(0,8);
    try{localStorage.setItem(RECENT_FILES_KEY,JSON.stringify(recentFiles))}catch{}
  }
  function snapshotCurrentDoc(){
    const d=docs.find(x=>x.id===activeDocId);if(!d)return;
    Object.assign(d,{
      W,H,docName,dirty,layers,activeIdx,multi:new Set(multi),editingMask,
      history,histIdx,selection,lastSelection,selFloatBuf,savedSelections:new Map(savedSelections),
      guides:[...guides],zoom,panX,panY,layerSeq
    });
  }
  function applyDocState(d){
    activeDocId=d.id;
    W=d.W;H=d.H;docName=d.docName;dirty=d.dirty;layers=d.layers;activeIdx=d.activeIdx;
    multi=new Set(d.multi);editingMask=d.editingMask;history=d.history;histIdx=d.histIdx;
    selection=d.selection;lastSelection=d.lastSelection;selFloatBuf=d.selFloatBuf||null;
    savedSelections.clear();for(const [k,v] of d.savedSelections)savedSelections.set(k,v);
    guides=[...d.guides];zoom=d.zoom;panX=d.panX;panY=d.panY;layerSeq=d.layerSeq;
    cropRect=null;cropAngle=0;polygon=null;display.style.transform="";adjBackup=null;resetAdjSliders();
    syncCanvasSize();applyView();render();renderLayerList();syncFXQuickPane();updateHistoryUI();updateSelFloat();renderDocTabs();
  }
  function openNewDocTab({name,w,h,bg,bgColor:bgC,initLayers}){
    if(activeDocId){commitTransform();commitTextEdit();snapshotCurrentDoc()}
    const id=docSeq++;
    W=w;H=h;docName=name||("未命名-"+id+".png");dirty=false;
    layers=initLayers||[createLayer("背景",bg==="white"?"#ffffff":bg==="black"?"#000000":bg==="custom"?(bgC||"#ffffff"):"transparent"),createLayer("图层 1","transparent")];
    activeIdx=layers.length-1;multi=new Set();editingMask=false;
    history=[];histIdx=-1;selection=null;lastSelection=null;selFloatBuf=null;savedSelections.clear();guides=[];
    const doc={id,W,H,docName,dirty,layers,activeIdx,multi,editingMask,history,histIdx,selection,lastSelection,savedSelections:new Map(),guides:[],zoom:1,panX:40,panY:30,layerSeq};
    docs.push(doc);activeDocId=id;
    syncEmptyState();
    syncCanvasSize();fitView();render();renderLayerList();syncFXQuickPane();pushHistory("新建文档");dirty=false;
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
      const curL=isAct?activeLayer():(d.layers[d.activeIdx]||d.layers[0]);
      const zPct=Math.round((isAct?zoom:d.zoom)*100);
      const isDirty=isAct?dirty:d.dirty;
      mt.textContent=`@ ${zPct}% (${curL?curL.name:"无图层"}, RGB/8)${isDirty?" *":""}`;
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
    if(mt)mt.textContent=`@ ${Math.round(zoom*100)}% (${l?l.name:"无图层"}, RGB/8)${dirty?" *":""}`;
  }

  /* ---------- 历史记录 ---------- */
  function pushHistory(label,f=null,selectionOnly=false){
    if(!f)commitSelFloat();
    if(adjBackup){adjBackup=null;resetAdjSliders()}
    if(!selectionOnly)dirty=true;
    const previous=history[histIdx];
    const reuse=selectionOnly||!!f;
    const prior=new Map(reuse&&previous?previous.layers.map(l=>[l.id,l]):[]);
    // 不保存活动图层引用或可写预览缓冲。浮动步骤仅记录偏移与不可变素材。
    const floating=f?{...f,layerId:f.layer.id,layer:null,liveMask:null}:null;
    const snap={
      floating,lastSelection,dirty,
      W,H,activeIdx,editingMask,label:label||"编辑",multi:[...multi],
      selMask:f?null:selection?cloneCanvas(maskOf(selection)):null,
      layers:layers.map(l=>({
        id:l.id,name:l.name,visible:l.visible,opacity:l.opacity,blend:l.blend,...extraState(l),
        fx:cloneFX(l.fx),isFolder:l.isFolder,folded:l.folded,folderId:l.folderId,
        textData:l.textData?cloneTextData(l.textData):null,
        canvas:(l.isFolder||l.adjustment)?null:f?.layer===l&&!f.editingMask?f.baseCanvas:
          (prior.get(l.id)?.canvas&&previous.floating?.layerId!==l.id?prior.get(l.id).canvas:cloneCanvas(l.canvas)),
        mask:f?.layer===l&&f.editingMask?f.baseCanvas:
          (prior.get(l.id)?.mask&&previous.floating?.layerId!==l.id?prior.get(l.id).mask:cloneCanvas(l.mask)),
        backing:l.backing?(prior.get(l.id)?.backing||{x:l.backing.x,y:l.backing.y,canvas:cloneCanvas(l.backing.canvas),mask:cloneCanvas(l.backing.mask)}):null
      }))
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
    layers=snap.layers.map(l=>{
      const canvas=l.canvas?cloneCanvas(l.canvas):makeCanvas(W,H),mask=cloneCanvas(l.mask);
      return {
        id:l.id,name:l.name,visible:l.visible,opacity:l.opacity,blend:l.blend,...extraState(l),
        backing:l.backing?{x:l.backing.x,y:l.backing.y,canvas:cloneCanvas(l.backing.canvas),mask:cloneCanvas(l.backing.mask)}:null,
        fx:cloneFX(l.fx),isFolder:l.isFolder,folded:l.folded,folderId:l.folderId,
        textData:l.textData?cloneTextData(l.textData):null,
        canvas,ctx:canvas.getContext("2d"),mask,maskCtx:mask?mask.getContext("2d"):null
      };
    });
    activeIdx=clamp(snap.activeIdx,0,layers.length-1);
    histIdx=idx;
    if(snap.floating){
      const layer=layers.find(l=>l.id===snap.floating.layerId);
      selFloatBuf={...snap.floating,layer};paintSelFloat(true);
    }
    syncCanvasSize();render();renderLayerList();syncFXQuickPane();updateHistoryUI();updateDocTab();updateSelFloat();
  }
  function updateHistoryUI(){
    $("ps-undo-btn").disabled=histIdx<=0;
    $("ps-redo-btn").disabled=histIdx>=history.length-1;
    histListEl.innerHTML="";
    for(let i=history.length-1;i>=0;i--){
      const b=document.createElement("button");
      b.type="button";
      b.className="ps-hist-item"+(i===histIdx?" is-cur":i>histIdx?" is-future":"");
      b.innerHTML=`<span>${i+1}. ${history[i].label}</span><small>${history[i].W}×${history[i].H}</small>`;
      b.onclick=()=>restoreHistory(i);
      histListEl.append(b);
    }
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
    const isDark=document.documentElement.dataset.skin==="dark";
    const tickCol=isDark?"rgba(190,215,255,0.45)":"rgba(30,60,114,0.42)";
    const textCol=isDark?"rgba(210,228,255,0.75)":"rgba(30,60,114,0.72)";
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
  function sizePreview(){
    checker.style.width=W*zoom+"px";checker.style.height=H*zoom+"px";
    display.style.imageRendering=zoom>=1?"pixelated":"auto";
  }
  function applyView(){
    const b=viewBounds();
    panX=clamp(panX,b.minX,b.maxX);
    panY=clamp(panY,b.minY,b.maxY);
    sizePreview();
    stageWrap.style.transform=`translate3d(${Math.round(panX)}px,${Math.round(panY)}px,0)`;
    zoomRead.textContent=Math.round(zoom*100)+"%";
    updateDocTab();
    drawRulers();
    syncScrollbars();
    updateSelFloat();
    if(textEdit)positionTextEditor();
  }
  function fitView(){
    const vr=canvasArea.getBoundingClientRect();
    if(!vr.width||!vr.height)return;
    const pad=vr.width<600?16:36;
    const fit=Math.min((vr.width-pad*2)/W,(vr.height-pad*2)/H);
    zoom=clamp(Math.max(W,H)<=256&&fit>=1?Math.floor(fit):Math.min(fit,1.5),0.08,64);
    panX=(vr.width-W*zoom)/2;panY=(vr.height-H*zoom)/2;
    applyView();
  }
  function setZoom(next,cx,cy){
    const vr=canvasArea.getBoundingClientRect();
    const mx=cx!==undefined?cx-vr.left:vr.width/2,my=cy!==undefined?cy-vr.top:vr.height/2;
    const prev=zoom;zoom=clamp(next,0.08,64);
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

  let scratchA=makeCanvas(1,1),scratchB=makeCanvas(1,1);
  function ensureScratch(){
    if(scratchA.width!==W||scratchA.height!==H){scratchA.width=W;scratchA.height=H;scratchB.width=W;scratchB.height=H}
  }

  function renderLayerComposite(l){
    ensureScratch();
    const sctx=scratchA.getContext("2d"),bctx=scratchB.getContext("2d");
    sctx.clearRect(0,0,W,H);
    // 1. 绘制原图（或应用颜色/渐变叠加）
    const fx=l.fx||defaultFX();
    const fillAlpha=clamp(fx.fillOpacity??100,0,100)/100;
    sctx.save();
    sctx.globalAlpha=fillAlpha;
    sctx.drawImage(l.canvas,0,0);
    sctx.restore();

    if(fx.colorOverlay?.on){
      bctx.clearRect(0,0,W,H);
      bctx.drawImage(l.canvas,0,0);
      bctx.globalCompositeOperation="source-in";
      bctx.fillStyle=rgbaStr(fx.colorOverlay.color,fx.colorOverlay.opacity);
      bctx.fillRect(0,0,W,H);
      bctx.globalCompositeOperation="source-over";
      sctx.drawImage(scratchB,0,0);
    }
    if(fx.gradOverlay?.on){
      bctx.clearRect(0,0,W,H);
      bctx.drawImage(l.canvas,0,0);
      bctx.globalCompositeOperation="source-in";
      const go=fx.gradOverlay,rad=(go.angle??135)*Math.PI/180,sc=clamp(go.scale??100,10,200)/100;
      const dx=Math.cos(rad)*(W/2)*sc,dy=Math.sin(rad)*(H/2)*sc;
      const gr=bctx.createLinearGradient(W/2-dx,H/2-dy,W/2+dx,H/2+dy);
      const stops=(go.stops&&go.stops.length>=2?go.stops:[{pos:0,color:go.c1||"#3074ef",op:100},{pos:100,color:go.c2||"#57d4ff",op:100}]).slice().sort((a,b)=>a.pos-b.pos);
      for(const s of stops){
        const p=clamp(go.reverse?1-s.pos/100:s.pos/100,0,1);
        gr.addColorStop(p,rgbaStr(s.color,(s.op??100)*(go.opacity??100)/100));
      }
      bctx.fillStyle=gr;bctx.fillRect(0,0,W,H);
      bctx.globalCompositeOperation="source-over";
      sctx.drawImage(scratchB,0,0);
    }
    if(fx.innerGlow?.on){
      bctx.clearRect(0,0,W,H);
      bctx.drawImage(l.canvas,0,0);
      bctx.globalCompositeOperation="source-atop";
      bctx.shadowColor=rgbaStr(fx.innerGlow.color,fx.innerGlow.opacity);
      bctx.shadowBlur=fx.innerGlow.size||12;
      bctx.strokeStyle=rgbaStr(fx.innerGlow.color,fx.innerGlow.opacity);
      bctx.lineWidth=2;bctx.strokeRect(-4,-4,W+8,H+8);
      bctx.shadowBlur=0;bctx.globalCompositeOperation="source-over";
      sctx.drawImage(scratchB,0,0);
    }
    if(fx.innerShadow?.on){
      const rad=(fx.innerShadow.angle||120)*Math.PI/180,dist=fx.innerShadow.dist||6;
      bctx.clearRect(0,0,W,H);
      bctx.save();
      bctx.drawImage(l.canvas,0,0);
      bctx.globalCompositeOperation="source-atop";
      bctx.shadowColor=rgbaStr(fx.innerShadow.color,fx.innerShadow.opacity);
      bctx.shadowBlur=fx.innerShadow.size||10;
      bctx.shadowOffsetX=Math.cos(rad)*dist;bctx.shadowOffsetY=Math.sin(rad)*dist;
      bctx.globalCompositeOperation="source-in";
      bctx.drawImage(l.canvas,0,0);
      bctx.restore();
      sctx.drawImage(scratchB,0,0);
    }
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
    const spreadPx=sp>0?Math.max(1,Math.round((sp/100)*Math.max(2,sz)*0.65)):0;
    const blurPx=Math.max(0,sz*(1-sp/140));
    const caster=spreadPx>0?dilateMask(silhouette,spreadPx,rgbaStr(ds.color,ds.opacity)):silhouette;
    const buf=makeCanvas(W,H),bc=buf.getContext("2d");
    bc.shadowColor=rgbaStr(ds.color,ds.opacity);
    bc.shadowBlur=blurPx;
    bc.shadowOffsetX=Math.cos(rad)*dist;bc.shadowOffsetY=Math.sin(rad)*dist;
    bc.drawImage(caster,0,0);
    bc.shadowColor="transparent";bc.shadowBlur=0;
    bc.globalCompositeOperation="destination-out";bc.drawImage(silhouette,0,0);
    destCtx.drawImage(buf,0,0);
  }
  function drawLayerWithFX(targetCtx,l,opacity,base){
    const fx=(l.fx&&Array.isArray(l.fx.strokes)&&Array.isArray(l.fx.dropShadows))?l.fx:(l.fx=normalizeFX(l.fx));
    let src=(l.mask||hasAnyFX(fx)||(fx.fillOpacity??100)<100)?renderLayerComposite(l):l.canvas;
    if(l.clipped&&base){
      const c=makeCanvas(W,H),ctx=c.getContext("2d");
      ctx.drawImage(src,0,0);ctx.globalCompositeOperation="destination-in";
      ctx.globalAlpha=base.opacity/100;ctx.drawImage(base.canvas,0,0);
      ctx.globalAlpha=1;if(base.mask)ctx.drawImage(base.mask,0,0);src=c;
    }
    let silhouette=src;
    const hasExtFX=fx.dropShadows.some(d=>d.on)||fx.outerGlow?.on||fx.strokes.some(s=>s.on);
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
      const buf=makeCanvas(W,H),bc=buf.getContext("2d");
      bc.shadowColor=rgbaStr(fx.outerGlow.color,fx.outerGlow.opacity);
      bc.shadowBlur=fx.outerGlow.size||18;
      bc.drawImage(silhouette,0,0);bc.shadowColor="transparent";bc.shadowBlur=0;
      bc.globalCompositeOperation="destination-out";bc.drawImage(silhouette,0,0);
      targetCtx.drawImage(buf,0,0);
    }
    // 3. 外部描边（多实例从底到顶绘制）
    for(let i=fx.strokes.length-1;i>=0;i--)if(fx.strokes[i].on&&fx.strokes[i].pos==="outside")drawStrokeInstance(targetCtx,silhouette,fx.strokes[i]);
    // 4. 图层主体（fillOpacity=0 时主体完全透明）
    targetCtx.drawImage(src,0,0);
    // 5. 居中 / 内部描边绘制在主体之上
    for(let i=fx.strokes.length-1;i>=0;i--)if(fx.strokes[i].on&&fx.strokes[i].pos!=="outside")drawStrokeInstance(targetCtx,silhouette,fx.strokes[i]);
    targetCtx.restore();
  }

  function render(){
    if(!docs.length)return;
    dctx.clearRect(0,0,W,H);
    const hiddenFolders=new Set(layers.filter(l=>l.isFolder&&!l.visible).map(l=>l.id));
    let base=null;
    for(const l of layers){
      if(!l.clipped)base=null;
      if(l.isFolder||!l.visible||l.opacity<=0||hiddenFolders.has(l.folderId))continue;
      if(l.clipped&&(!base||base.folderId!==l.folderId))continue;
      const opacity=l.opacity*(parent(l)?.opacity??100)/10000;
      if(l.adjustment){applyTone(l,opacity,l.clipped?base:null);continue}
      if(!l.clipped)base=l;
      drawLayerWithFX(dctx,l,opacity,l.clipped?base:null);
    }
    if(action?.type!=="move-sel-pixels")updateActiveThumb();
    drawOverlay();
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
    if(toolOpts.feather)c.filter=`blur(${toolOpts.feather}px)`;
    if(shape)c.drawImage(maskOf(shape),0,0);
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
    const locked=activeLayer()?.alphaLock&&ctx===activeLayer().ctx;
    if(!selection&&!locked){ctx.save();fn(ctx);ctx.restore();return}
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
  function getXformHandles(){
    if(!xform)return [];
    return getBoxHandles(xform.cx,xform.cy,xform.bw*xform.sx,xform.bh*xform.sy,xform.rot);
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

  function drawOverlay(){
    octx.clearRect(0,0,W,H);
    const lw=Math.max(1,1.5/zoom);
    if(selection){
      octx.save();
      octx.lineWidth=lw;octx.strokeStyle="#000";
      if(selection.path)octx.stroke(selection.path);else{traceSelectionPath(octx,selection);octx.stroke()}
      octx.strokeStyle="#fff";octx.setLineDash([6/zoom,6/zoom]);octx.lineDashOffset=-antsOffset/zoom;
      if(selection.path)octx.stroke(selection.path);else{traceSelectionPath(octx,selection);octx.stroke()}
      octx.restore();
    }
    if(tool==="crop"&&cropRect&&cropRect.w>0&&cropRect.h>0){
      octx.save();
      octx.fillStyle="rgba(6,16,36,0.52)";octx.fillRect(0,0,W,H);
      octx.clearRect(cropRect.x,cropRect.y,cropRect.w,cropRect.h);
      octx.strokeStyle="#ffffff";octx.lineWidth=Math.max(1.5,2/zoom);
      octx.strokeRect(cropRect.x,cropRect.y,cropRect.w,cropRect.h);
      octx.strokeStyle="rgba(255,255,255,0.45)";octx.lineWidth=Math.max(0.8,1/zoom);
      for(let i=1;i<=2;i++){
        const gx=cropRect.x+cropRect.w*i/3,gy=cropRect.y+cropRect.h*i/3;
        octx.beginPath();octx.moveTo(gx,cropRect.y);octx.lineTo(gx,cropRect.y+cropRect.h);
        octx.moveTo(cropRect.x,gy);octx.lineTo(cropRect.x+cropRect.w,gy);octx.stroke();
      }
      // 经典 PS 裁剪 8 手柄（角点 L 型加粗 + 边中点横竖杠）
      const hl=Math.min(18/zoom,cropRect.w/4,cropRect.h/4),ht=Math.max(3,4.2/zoom);
      octx.strokeStyle="#38bdf8";octx.lineWidth=ht;octx.lineCap="square";
      const x1=cropRect.x,y1=cropRect.y,x2=cropRect.x+cropRect.w,y2=cropRect.y+cropRect.h,mx=(x1+x2)/2,my=(y1+y2)/2;
      octx.beginPath();
      octx.moveTo(x1,y1+hl);octx.lineTo(x1,y1);octx.lineTo(x1+hl,y1);
      octx.moveTo(x2-hl,y1);octx.lineTo(x2,y1);octx.lineTo(x2,y1+hl);
      octx.moveTo(x1,y2-hl);octx.lineTo(x1,y2);octx.lineTo(x1+hl,y2);
      octx.moveTo(x2-hl,y2);octx.lineTo(x2,y2);octx.lineTo(x2,y2-hl);
      octx.moveTo(mx-hl*0.7,y1);octx.lineTo(mx+hl*0.7,y1);
      octx.moveTo(mx-hl*0.7,y2);octx.lineTo(mx+hl*0.7,y2);
      octx.moveTo(x1,my-hl*0.7);octx.lineTo(x1,my+hl*0.7);
      octx.moveTo(x2,my-hl*0.7);octx.lineTo(x2,my+hl*0.7);
      octx.stroke();
      octx.restore();
    }
    if(xform){
      drawTransformBox(getXformHandles());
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
    if(dragPreview)dragPreview(octx,lw);
  }
  let lastAnts=0;
  function tickAnts(time){
    if(selection&&!action&&time-lastAnts>65){lastAnts=time;antsOffset=(antsOffset+1)%24;drawOverlay()}
    requestAnimationFrame(tickAnts);
  }
  requestAnimationFrame(tickAnts);

  /* ---------- 智能参考线吸附引擎（对齐画布边缘/中心、自定义参考线、其他图层） ---------- */
  function collectSnapTargets(excludeLayerId){
    const xs=[0,W/2,W],ys=[0,H/2,H];
    if(showGuides){
      for(const g of guides){if(g.axis==="v")xs.push(g.pos);else ys.push(g.pos)}
    }
    const hiddenFolders=new Set(layers.filter(l=>l.isFolder&&!l.visible).map(l=>l.id));
    for(const l of layers){
      if(targets().includes(l)||l.id===excludeLayerId||l.isFolder||!l.visible||l.opacity<=0)continue;
      if(l.folderId&&hiddenFolders.has(l.folderId))continue;
      const b=layerContentBounds(l);
      if(!b||(b.x===0&&b.y===0&&b.w>=W-2&&b.h>=H-2))continue;
      xs.push(b.x,b.x+b.w/2,b.x+b.w);
      ys.push(b.y,b.y+b.h/2,b.y+b.h);
    }
    return {xs,ys};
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
  function findContentBounds(canvas,strict){
    const cw=canvas.width,ch=canvas.height;
    const d=canvas.getContext("2d").getImageData(0,0,cw,ch).data;
    let minX=cw,minY=ch,maxX=-1,maxY=-1;
    for(let y=0;y<ch;y++)for(let x=0;x<cw;x++)if(d[(y*cw+x)*4+3]>6){
      if(x<minX)minX=x;if(x>maxX)maxX=x;if(y<minY)minY=y;if(y>maxY)maxY=y;
    }
    if(maxX<minX)return strict?null:{x:Math.round(cw*0.2),y:Math.round(ch*0.2),w:Math.round(cw*0.6),h:Math.round(ch*0.6)};
    return {x:minX,y:minY,w:maxX-minX+1,h:maxY-minY+1};
  }
  function layerContentBounds(l){
    if(l.textData)return textBoxBounds(l.textData);
    if(l.backing?.canvas){
      const b=findContentBounds(l.backing.canvas,true);
      if(b)return {x:b.x+l.backing.x,y:b.y+l.backing.y,w:b.w,h:b.h};
    }
    return findContentBounds(l.canvas,true);
  }
  function textBoxBounds(td){
    if(!td)return null;
    const m=new DOMMatrix(td.matrix),x=td.x||0,y=td.y||0,w=Math.max(16,td.w||80),h=Math.max(16,td.h||40);
    const pts=[[x,y],[x+w,y],[x+w,y+h],[x,y+h]].map(([px,py])=>m.transformPoint({x:px,y:py}));
    const minX=Math.min(...pts.map(p=>p.x)),minY=Math.min(...pts.map(p=>p.y));
    const maxX=Math.max(...pts.map(p=>p.x)),maxY=Math.max(...pts.map(p=>p.y));
    return {x:minX,y:minY,w:Math.max(8,maxX-minX),h:Math.max(8,maxY-minY)};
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
    return {l,b,canvas:l.canvas,mask:l.mask,td:l.textData,src:combine(l.canvas,b?.canvas),ms:combine(l.mask,b?.mask)};
  }
  function mapLayer(item,m,keep=false){
    const {l,b,src,ms,td}=item,sx=b?.x||0,sy=b?.y||0;
    const pts=[sx,sx+src.width].flatMap(x=>[sy,sy+src.height].map(y=>m.transformPoint({x,y})));
    const x=Math.floor(Math.min(0,...pts.map(p=>p.x))),y=Math.floor(Math.min(0,...pts.map(p=>p.y)));
    const w=Math.ceil(Math.max(W,...pts.map(p=>p.x)))-x,h=Math.ceil(Math.max(H,...pts.map(p=>p.y)))-y;
    function draw(image,dx=0,dy=0,width=W,height=H){
      if(!image)return null;
      const c=makeCanvas(width,height),ctx=c.getContext("2d");
      ctx.save();ctx.translate(-dx,-dy);ctx.transform(m.a,m.b,m.c,m.d,m.e,m.f);
      if(Math.hypot(m.a,m.b)>1||Math.hypot(m.c,m.d)>1)ctx.imageSmoothingEnabled=false;
      ctx.drawImage(image,sx,sy);ctx.restore();return c;
    }
    l.canvas=draw(src);l.ctx=l.canvas.getContext("2d");l.mask=draw(ms);l.maskCtx=l.mask?.getContext("2d");
    let needBack=false;
    if(keep&&(w>W||h>H)){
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
  }
  function moveItems(items,dx,dy,commit){
    for(const item of items)mapLayer(item,new DOMMatrix().translate(dx,dy),!!commit);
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
        bx:b.x,by:b.y,bw:b.w,bh:b.h,cx:b.x+b.w/2,cy:b.y+b.h/2,sx:1,sy:1,rot:0
      };
      $("ps-xform-btn").classList.add("is-on");renderToolOpts();updateSelFloat();drawOverlay();return;
    }
    const movable=targets().filter(l=>!l.lockPos);
    if(!movable.length){toast("所选图层已锁定位置");return}
    const b=unionBounds(movable);
    if(!b){toast("请选择有内容的图层");return}
    xform={items:movable.map(snapshot),bx:b.x,by:b.y,bw:b.w,bh:b.h,cx:b.x+b.w/2,cy:b.y+b.h/2,sx:1,sy:1,rot:0};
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
      bx:b.x,by:b.y,bw:b.w,bh:b.h,cx:b.x+b.w/2,cy:b.y+b.h/2,sx:1,sy:1,rot:0
    };
    $("ps-xform-btn").classList.add("is-on");renderToolOpts();updateSelFloat();drawOverlay();
  }
  function outsideTransform(pt){
    const t=xform,x=pt.x-t.cx,y=pt.y-t.cy,c=Math.cos(t.rot),s=Math.sin(t.rot);
    return Math.abs(x*c+y*s)>t.bw*t.sx/2||Math.abs(y*c-x*s)>t.bh*t.sy/2;
  }
  function freeTextTransform(t){
    return t.items?.length===1&&!!t.items[0].td&&!t.selectionOnly&&!t.selTransform;
  }
  function paintTransform(commit=false){
    const t=xform,m=new DOMMatrix().translate(t.cx,t.cy).rotate(t.rot*180/Math.PI).scale(t.sx,t.sy).translate(-t.bx-t.bw/2,-t.by-t.bh/2);
    if(t.selectionOnly){
      const nm=makeCanvas(W,H),nc=nm.getContext("2d");
      nc.transform(m.a,m.b,m.c,m.d,m.e,m.f);nc.drawImage(t.origMask,0,0);
      selection=maskSelection(nm);drawOverlay();return;
    }
    if(t.selTransform){
      const targetCtx=t.editingMask?t.layer.maskCtx:t.layer.ctx;
      targetCtx.clearRect(0,0,W,H);targetCtx.drawImage(t.baseCanvas,0,0);
      targetCtx.save();targetCtx.transform(m.a,m.b,m.c,m.d,m.e,m.f);
      if(t.sx>1||t.sy>1)targetCtx.imageSmoothingEnabled=false;
      targetCtx.drawImage(t.floatCanvas,0,0);targetCtx.restore();
      const nm=makeCanvas(W,H),nc=nm.getContext("2d");
      nc.transform(m.a,m.b,m.c,m.d,m.e,m.f);nc.drawImage(t.origMask,0,0);
      selection=maskSelection(nm);render();return;
    }
    for(const item of t.items)mapLayer(item,m,!!commit);
    render();
  }
  function finishTransform(){
    xform=null;smartLines=[];$("ps-xform-btn").classList.remove("is-on");
    renderToolOpts();render();renderLayerList();updateSelFloat();
  }
  function commitTransform(){
    if(!xform)return;
    const label=xform.selectionOnly?"变换选区":xform.selTransform?"自由变换选区内容":"自由变换";
    paintTransform(true);finishTransform();pushHistory(label);
  }
  function cancelTransform(){
    if(!xform)return;
    if(xform.selectionOnly){
      selection=maskSelection(cloneCanvas(xform.origMask));
    }else if(xform.selTransform){
      const targetCtx=xform.editingMask?xform.layer.maskCtx:xform.layer.ctx;
      targetCtx.clearRect(0,0,W,H);targetCtx.drawImage(xform.origCanvas,0,0);
      selection=maskSelection(cloneCanvas(xform.origMask));
    }else{
      for(const {l,canvas,mask,td,b} of xform.items)
        Object.assign(l,{canvas,ctx:canvas.getContext("2d"),mask,maskCtx:mask?.getContext("2d"),textData:td,backing:b});
    }
    finishTransform();
  }

  /* ---------- 本地字体管理（TTF/OTF/WOFF/WOFF2 + IndexedDB & localStorage 双重持久化） ---------- */
  const BUILTIN_FONTS=["Microsoft YaHei","PingFang SC","SimHei","KaiTi","FangSong","Arial","Georgia","Impact"];
  const FONT_FAV_KEY="ps-font-fav-v1",FONT_REC_KEY="ps-font-rec-v1",FONT_META_KEY="ps-font-meta-v1",FONT_BIN_PRE="ps-font-bin-v1:",FONT_DB="pugua-ps-fonts-v1";
  let importedFonts=[]; // {family, fileName, addedAt, loaded}
  let favFonts=new Set(),recentFonts=[];
  try{favFonts=new Set(JSON.parse(localStorage.getItem(FONT_FAV_KEY)||"[]"))}catch{}
  try{recentFonts=JSON.parse(localStorage.getItem(FONT_REC_KEY)||"[]")}catch{}
  try{
    const savedMeta=JSON.parse(localStorage.getItem(FONT_META_KEY)||"[]");
    if(Array.isArray(savedMeta))importedFonts=savedMeta.filter(x=>x?.family).map(x=>({family:x.family,fileName:x.fileName||x.family,addedAt:x.addedAt||0,loaded:false}));
  }catch{}
  function saveFontMeta(){
    try{localStorage.setItem(FONT_META_KEY,JSON.stringify(importedFonts.map(({family,fileName,addedAt})=>({family,fileName,addedAt}))))}catch{}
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
    for(const f of importedFonts){if(!seen.has(f.family)){seen.add(f.family);out.push({family:f.family,custom:true,fileName:f.fileName,loaded:f.loaded!==false})}}
    for(const f of BUILTIN_FONTS){if(!seen.has(f)){seen.add(f);out.push({family:f,custom:false,loaded:true})}}
    return out;
  }
  function openFontDB(){
    return new Promise((res,rej)=>{
      if(typeof indexedDB==="undefined")return rej(new Error("no-idb"));
      const req=indexedDB.open(FONT_DB,1);
      req.onupgradeneeded=()=>{const db=req.result;if(!db.objectStoreNames.contains("fonts"))db.createObjectStore("fonts",{keyPath:"family"})};
      req.onsuccess=()=>res(req.result);
      req.onerror=()=>rej(req.error);
    });
  }
  async function registerLoadedFont(family,fileName,buf,addedAt){
    const face=new FontFace(family,buf);await face.load();document.fonts.add(face);
    const existing=importedFonts.find(x=>x.family===family);
    if(existing){existing.loaded=true;existing.fileName=fileName||existing.fileName}
    else importedFonts.unshift({family,fileName:fileName||family,addedAt:addedAt||Date.now(),loaded:true});
  }
  async function loadSavedFontsFromIDB(){
    let anyLoaded=false;
    try{
      const db=await openFontDB();
      const tx=db.transaction("fonts","readonly"),st=tx.objectStore("fonts");
      const items=await new Promise((res,rej)=>{const r=st.getAll();r.onsuccess=()=>res(r.result||[]);r.onerror=()=>rej(r.error)});
      for(const it of items){
        if(!it?.family||!it?.buffer)continue;
        try{await registerLoadedFont(it.family,it.fileName,it.buffer,it.addedAt);anyLoaded=true}catch{}
      }
    }catch{}
    // file:// 等 IndexedDB 不可用时自动从 localStorage 恢复字体文件
    for(const it of importedFonts){
      if(it.loaded)continue;
      try{
        const b64=localStorage.getItem(FONT_BIN_PRE+it.family);
        if(b64){await registerLoadedFont(it.family,it.fileName,b64ToBuf(b64),it.addedAt);anyLoaded=true}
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
    for(const l of layers){if(l.textData){drawTextToLayer(l,l.textData);any=true}}
    if(textEdit){syncTextEditLive()}
    if(any){render();renderLayerList()}
  }
  async function importFontFiles(files){
    const valid=[...files].filter(f=>/\.(ttf|otf|woff2?)$/i.test(f.name||""));
    if(!valid.length){toast("请选择 TTF / OTF / WOFF / WOFF2 字体文件");return}
    let loaded=0,saved=true,lastFamily="";
    for(const f of valid){
      const family=f.name.replace(/\.(ttf|otf|woff2?)$/i,"").replace(/[^\w\u4e00-\u9fa5\- ]+/g,"").trim()||("CustomFont_"+Date.now());
      try{
        const buf=await f.arrayBuffer();
        await registerLoadedFont(family,f.name,buf,Date.now());
        const ok=await saveFontBinary({family,fileName:f.name,buffer:buf,addedAt:Date.now()});
        if(!ok)saved=false;
        loaded++;lastFamily=family;
      }catch{toast("字体文件无效或无法解析："+f.name)}
    }
    if(loaded){
      saveFontMeta();
      markRecentFont(lastFamily);
      applyFontChoice(lastFamily,true);
      rerenderAllTextLayers();
      renderFontPicker();
      toast(saved?`已永久记住本地字体：${lastFamily}`:`已导入 ${lastFamily}（列表已保留记录，大字体在本地文件页刷新后点一下即可重新载入）`);
    }
  }
  loadSavedFontsFromIDB();

  // 字体选择器浮层
  const fontPop=$("ps-font-pop"),fontListEl=$("ps-font-list"),fontSearchEl=$("ps-font-search"),textFloat=$("ps-text-float");
  let fontTab="all",fontHoverPrev=null,fontHiIdx=-1;
  function applyFontChoice(family,commit=true){
    toolOpts.textFont=family;
    if(textEdit){
      applyStyleToTextEdit({font:family},commit);
    }else if(commit){
      markRecentFont(family);renderToolOpts();
    }
    if($("ps-tf-font"))$("ps-tf-font").textContent=family;
    const topBtn=$("ps-font-pick-btn");if(topBtn)topBtn.textContent=family;
  }
  function filteredFonts(){
    const q=(fontSearchEl?.value||"").trim().toLowerCase();
    let list=allFonts();
    if(fontTab==="mine")list=list.filter(f=>f.custom);
    else if(fontTab==="fav")list=list.filter(f=>favFonts.has(f.family));
    else if(fontTab==="recent")list=recentFonts.map(n=>list.find(x=>x.family===n)||{family:n,custom:false});
    if(q)list=list.filter(f=>f.family.toLowerCase().includes(q));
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
      row.className="ps-font-item"+(toolOpts.textFont===f.family?" is-cur":"")+(idx===fontHiIdx?" is-hi":"");
      row.dataset.family=f.family;
      const tagHtml=f.custom?(f.loaded?'<span class="tag">本地</span>':'<span class="tag" title="点击重新选择该字体文件载入">待载入</span>'):"";
      row.innerHTML=`<span class="name" style="font-family:'${f.family}','Microsoft YaHei',sans-serif">${f.family}</span>${tagHtml}<button type="button" class="fav" title="收藏/取消收藏">${favFonts.has(f.family)?"★":"☆"}</button>${f.custom?'<button type="button" class="del" title="移除本地字体">✕</button>':""}`;
      row.onmouseenter=()=>{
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
      if(e.key==="Escape"){e.preventDefault();closeFontPicker(true);return}
      if(e.key==="ArrowDown"){e.preventDefault();fontHiIdx=(fontHiIdx+1)%Math.max(1,list.length);renderFontPicker();if(list[fontHiIdx]&&textEdit)applyStyleToTextEdit({font:list[fontHiIdx].family},false)}
      if(e.key==="ArrowUp"){e.preventDefault();fontHiIdx=(fontHiIdx-1+list.length)%Math.max(1,list.length);renderFontPicker();if(list[fontHiIdx]&&textEdit)applyStyleToTextEdit({font:list[fontHiIdx].family},false)}
      if(e.key==="Enter"&&list[Math.max(0,fontHiIdx)]){
        e.preventDefault();const f=list[Math.max(0,fontHiIdx)];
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
      weight:String(s.weight??s.textWeight??"700"),
      size:Number(s.size??s.textSize??48),
      color:s.color??s.textColor??"#1c5bdc",
      italic:!!(s.italic??s.textItalic),
      underline:!!(s.underline??s.textUnderline),
      strike:!!(s.strike??s.textStrike),
      caps:s.caps||"",script:s.script||"",
      tracking:Number(s.tracking??s.textTracking??0)
    };
  }
  function sameCharStyle(a,b){
    return a.font===b.font&&a.weight===b.weight&&a.size===b.size&&a.color===b.color&&
      a.italic===b.italic&&a.underline===b.underline&&a.strike===b.strike&&a.tracking===b.tracking&&a.caps===b.caps&&a.script===b.script;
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
      matrix:td.matrix?[...td.matrix]:undefined,
      ...base
    };
  }
  function cloneTextData(td){
    const m=migrateTextData(td);
    return m?{...m,runs:m.runs.map(r=>({...r})),fontDeps:[...m.fontDeps],matrix:m.matrix?[...m.matrix]:undefined}:null;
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
    const keys=["font","weight","size","color","italic","underline","strike","tracking","caps","script"];
    const res={};
    for(const k of keys){
      const first=hits[0][k];
      res[k]=hits.every(h=>h[k]===first)?first:MIXED;
    }
    return res;
  }

  let measureCanvas=makeCanvas(1,1),measureCtx=measureCanvas.getContext("2d");
  function fontString(st){
    return `${st.italic?"italic":"normal"} ${st.weight||"700"} ${st.size}px "${st.font}","Pugua Sans","Microsoft YaHei",sans-serif`;
  }
  function layoutRichText(ctx,td){
    const m=migrateTextData(td),text=m.text,isPara=m.mode!=="point",maxW=Math.max(16,m.w-8);
    const lines=[],glyphs=[];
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
    layer.ctx.clearRect(0,0,W,H);
    const layout=layoutRichText(layer.ctx,m);
    if(m.mode==="point"){
      td.w=Math.max(60,Math.ceil(layout.maxLineW+12));
      td.h=Math.max(m.size*1.4,Math.ceil(layout.totalH));
    }
    layer.ctx.save();
    if(m.matrix)layer.ctx.transform(...m.matrix);
    clipParagraph(layer.ctx,m);
    layer.ctx.textBaseline="alphabetic";
    layer.ctx.textAlign="left";
    for(const g of layout.glyphs){
      if(g.lineIdx>=layout.visibleLines)break;
      if(g.ch==="\n")continue;
      const st=g.face;
      const baseline=g.baselineY+g.st.size*(st.script==="super"?-0.29:st.script==="sub"?0.14:0);
      layer.ctx.font=fontString(st);
      layer.ctx.fillStyle=st.color;
      layer.ctx.fillText(g.ch,g.x,baseline);
      if(st.underline){
        layer.ctx.fillRect(g.x,baseline+Math.max(1,st.size*0.08),g.w,Math.max(1,st.size*0.06));
      }
      if(st.strike){
        layer.ctx.fillRect(g.x,baseline-st.size*0.28,g.w,Math.max(1,st.size*0.06));
      }
    }
    layer.ctx.restore();
    return layout;
  }

  function caretCoords(layout,td,idx){
    const glyphs=layout.glyphs;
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
    if(tool!=="text"&&!(tool==="move"&&toolOpts.showTransform&&!selection?.mask))return null;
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
    if(st.weight!==MIXED)toolOpts.textWeight=st.weight;
    if(st.size!==MIXED)toolOpts.textSize=st.size;
    if(st.color!==MIXED)toolOpts.textColor=st.color;
    if(st.italic!==MIXED)toolOpts.textItalic=st.italic;
    if(st.underline!==MIXED)toolOpts.textUnderline=st.underline;
    if(st.strike!==MIXED)toolOpts.textStrike=st.strike;
    if(st.tracking!==MIXED)toolOpts.textTracking=st.tracking;
    const fb=$("ps-font-pick-btn");if(fb)fb.textContent=st.font===MIXED?"混合字体":st.font;
    setVal('[data-opt="textSize"]',st.size,st.size===MIXED);
    setVal('[data-opt="textTracking"]',st.tracking,st.tracking===MIXED);
    setVal('[data-opt="textLeading"]',toolOpts.textLeading,false);
    const cInp=optsBar.querySelector('[data-opt="textColor"]');if(cInp&&st.color!==MIXED)cInp.value=st.color;
    const wSel=optsBar.querySelector('[data-opt="textWeight"]');if(wSel&&st.weight!==MIXED)wSel.value=st.weight;
    const iChk=optsBar.querySelector('[data-opt="textItalic"]');if(iChk)iChk.checked=st.italic===true;
    const uChk=optsBar.querySelector('[data-opt="textUnderline"]');if(uChk)uChk.checked=st.underline===true;
    const sChk=optsBar.querySelector('[data-opt="textStrike"]');if(sChk)sChk.checked=st.strike===true;
    // 同步文字浮动栏
    if(textFloat){
      $("ps-tf-font").textContent=st.font===MIXED?"混合":st.font;
      const ts=$("ps-tf-size");if(st.size===MIXED){ts.value="";ts.placeholder="混合"}else{ts.value=st.size;ts.placeholder=""}
      if(st.color!==MIXED)$("ps-tf-color").value=st.color;
      textFloat.querySelector('[data-tf-style="bold"]').classList.toggle("is-on",st.weight==="700"||st.weight==="900");
      textFloat.querySelector('[data-tf-style="italic"]').classList.toggle("is-on",st.italic===true);
      textFloat.querySelector('[data-tf-style="underline"]').classList.toggle("is-on",st.underline===true);
      textFloat.querySelector('[data-tf-style="strike"]').classList.toggle("is-on",st.strike===true);
    }
  }
  function syncTextEditLive(){
    if(!textEdit)return;
    textEdit.layout=drawTextToLayer(textEdit.layer,textEdit.td);
    if(action?.type.startsWith("text-resize-"))syncProperties();
    render();
    positionTextEditor();
  }
  function applyStyleToTextEdit(patch,commitPref=true){
    if(!textEdit)return;
    const td=textEdit.td,s=textEdit.selStart,e=textEdit.selEnd;
    if(patch.align!==undefined)td.align=patch.align;
    if(patch.leading!==undefined)td.leading=patch.leading;
    const charKeys=["font","weight","size","color","italic","underline","strike","tracking","caps","script"];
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
  function openTextEditor(x,y,w,h,existingLayer,mode="paragraph"){
    commitTextEdit();
    let layer=existingLayer||null,origTd=null,td;
    if(layer?.textData){
      origTd=cloneTextData(layer.textData);
      td=cloneTextData(layer.textData);
      toolOpts.textFont=td.font;toolOpts.textWeight=td.weight;toolOpts.textItalic=!!td.italic;
      toolOpts.textUnderline=!!td.underline;toolOpts.textStrike=!!td.strike;
      toolOpts.textSize=td.size;toolOpts.textAlign=td.align;toolOpts.textColor=td.color;
      toolOpts.textLeading=td.leading??125;toolOpts.textTracking=td.tracking??0;
      renderToolOpts();
    }else{
      td=migrateTextData({
        mode,text:"",x,y,w:Math.max(18,w),h:Math.max(24,h),
        font:toolOpts.textFont,weight:toolOpts.textWeight,italic:toolOpts.textItalic,
        underline:toolOpts.textUnderline,strike:toolOpts.textStrike,
        size:toolOpts.textSize,align:toolOpts.textAlign,color:toolOpts.textColor,
        leading:toolOpts.textLeading,tracking:toolOpts.textTracking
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

    textEdit={
      el:wrap,textarea:ta,layer,origLayer:existingLayer||null,origTd,td,
      selStart:td.text.length,selEnd:td.text.length,pendingStyle:null,
      composing:false,caretOn:true,layout:null,floatOff:{x:0,y:0}
    };
    const syncSelFromTA=()=>{
      if(!textEdit||textEdit.composing)return;
      textEdit.selStart=ta.selectionStart;textEdit.selEnd=ta.selectionEnd;
      textEdit.pendingStyle=null;
      syncTextToolbars();drawOverlay();
    };
    ta.addEventListener("compositionstart",()=>{if(textEdit)textEdit.composing=true});
    ta.addEventListener("compositionend",()=>{
      if(!textEdit)return;
      textEdit.composing=false;
      spliceTextRuns(textEdit.td,textEdit.td.text,ta.value,textEdit.pendingStyle);
      textEdit.selStart=ta.selectionStart;textEdit.selEnd=ta.selectionEnd;
      textEdit.pendingStyle=null;
      syncTextEditLive();syncTextToolbars();
    });
    ta.addEventListener("input",()=>{
      if(!textEdit)return;
      spliceTextRuns(textEdit.td,textEdit.td.text,ta.value,textEdit.pendingStyle);
      textEdit.selStart=ta.selectionStart;textEdit.selEnd=ta.selectionEnd;
      if(!textEdit.composing)textEdit.pendingStyle=null;
      syncTextEditLive();syncTextToolbars();
    });
    ta.addEventListener("keyup",syncSelFromTA);
    ta.addEventListener("select",syncSelFromTA);
    ta.addEventListener("keydown",e=>{
      if(e.isComposing||textEdit?.composing)return;
      if((e.ctrlKey||e.metaKey)&&e.key==="Enter"){e.preventDefault();commitTextEdit();return}
      if(e.key==="Escape"){e.preventDefault();cancelTextEdit();return}
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="a"){
        e.preventDefault();ta.select();textEdit.selStart=0;textEdit.selEnd=ta.value.length;syncTextToolbars();drawOverlay();return;
      }
    });
    clearInterval(caretBlinkTimer);
    caretBlinkTimer=setInterval(()=>{if(textEdit){textEdit.caretOn=!textEdit.caretOn;drawOverlay()}},540);
    syncTextEditLive();syncTextToolbars();renderLayerList();
    ta.focus();ta.setSelectionRange(td.text.length,td.text.length);
  }
  function commitTextEdit(){
    if(!textEdit)return;
    clearInterval(caretBlinkTimer);closeFontPicker(false);
    const te=textEdit;textEdit=null;
    if(te.textarea.value!==te.td.text)spliceTextRuns(te.td,te.td.text,te.textarea.value,te.pendingStyle);
    te.el.remove();if(textFloat)textFloat.hidden=true;
    const txt=te.td.text;
    if(!txt.trim()){
      if(te.origLayer&&te.origTd){
        te.origLayer.textData=te.origTd;drawTextToLayer(te.origLayer,te.origTd);
      }else{
        const idx=layers.indexOf(te.layer);if(idx>=0)layers.splice(idx,1);
        activeIdx=clamp(activeIdx,0,layers.length-1);
      }
      render();renderLayerList();return;
    }
    te.layer.textData=cloneTextData(te.td);
    te.layer.name=txt.trim().slice(0,14);
    drawTextToLayer(te.layer,te.layer.textData);
    render();renderLayerList();pushHistory(te.origLayer?"编辑文字":"添加文字图层");
  }
  function cancelTextEdit(){
    if(!textEdit)return;
    clearInterval(caretBlinkTimer);closeFontPicker(false);
    const te=textEdit;textEdit=null;
    te.el.remove();if(textFloat)textFloat.hidden=true;
    if(te.origLayer&&te.origTd){
      te.origLayer.textData=te.origTd;drawTextToLayer(te.origLayer,te.origTd);
    }else{
      const idx=layers.indexOf(te.layer);if(idx>=0)layers.splice(idx,1);
      activeIdx=clamp(activeIdx,0,layers.length-1);
    }
    render();renderLayerList();
  }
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
    for(const b of textFloat.querySelectorAll("button"))b.onmousedown=e=>e.preventDefault();
    $("ps-tf-font").onclick=e=>openFontPicker(e.currentTarget);
    $("ps-tf-size").oninput=e=>{const v=clamp(Number(e.target.value)||8,8,400);toolOpts.textSize=v;applyStyleToTextEdit({size:v},true)};
    $("ps-tf-color").oninput=e=>{toolOpts.textColor=e.target.value;applyStyleToTextEdit({color:e.target.value},true)};
    for(const b of textFloat.querySelectorAll("[data-tf-style]"))b.onclick=()=>{
      if(!textEdit)return;
      const st=b.dataset.tfStyle;
      if(st==="bold"){const on=!b.classList.contains("is-on");applyStyleToTextEdit({weight:on?"700":"400"},true)}
      else if(st==="italic")applyStyleToTextEdit({italic:!b.classList.contains("is-on")},true);
      else if(st==="underline")applyStyleToTextEdit({underline:!b.classList.contains("is-on")},true);
      else if(st==="strike")applyStyleToTextEdit({strike:!b.classList.contains("is-on")},true);
      textEdit.textarea.focus();
    };
    for(const b of textFloat.querySelectorAll("[data-tf-act]"))b.onclick=()=>{
      if(b.dataset.tfAct==="ok")commitTextEdit();else cancelTextEdit();
    };
    window.visualViewport?.addEventListener("resize",positionTextFloat);
  }

  /* ---------- 经典 PS 图层样式弹窗（多实例描边/投影 + 角度盘 + 嵌套渐变编辑器） ---------- */
  const styleDlg=$("ps-style-dialog"),styleList=$("ps-style-list"),styleBody=$("ps-style-body"),styleSample=$("ps-style-sample");
  let styleTab="blend",styleBackup=null,styleLayer=null;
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
    const ang=(k,lbl,val)=>`<div class="ps-field"><div class="ps-field-head"><span>${lbl}</span><output>${val}°</output></div><div class="ps-angle-wrap"><div class="ps-angle-dial" data-dial="${k}" title="拖动圆盘调节角度" style="--ang:${val}deg"></div><input type="range" data-sp="${k}" min="0" max="360" value="${val}" style="flex:1"></div></div>`;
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
      html=`<div class="ps-section-title">内阴影</div>${clr("innerShadow.color","阴影颜色",fx.innerShadow.color)}${rng("innerShadow.opacity","不透明度",fx.innerShadow.opacity,0,100,"%")}${ang("innerShadow.angle","角度",fx.innerShadow.angle)}${rng("innerShadow.dist","距离",fx.innerShadow.dist,0,40," px")}${rng("innerShadow.size","大小",fx.innerShadow.size,0,60," px")}`;
    }else if(styleTab==="innerGlow"){
      html=`<div class="ps-section-title">内发光</div>${clr("innerGlow.color","发光颜色",fx.innerGlow.color)}${rng("innerGlow.opacity","不透明度",fx.innerGlow.opacity,0,100,"%")}${rng("innerGlow.size","大小",fx.innerGlow.size,0,60," px")}`;
    }else if(styleTab==="colorOverlay"){
      html=`<div class="ps-section-title">颜色叠加</div>${clr("colorOverlay.color","叠加颜色",fx.colorOverlay.color)}${rng("colorOverlay.opacity","不透明度",fx.colorOverlay.opacity,0,100,"%")}`;
    }else if(styleTab==="gradOverlay"){
      const go=fx.gradOverlay;
      html=`<div class="ps-section-title">渐变叠加</div>
        <div class="ps-field"><div class="ps-field-head"><span>渐变色带</span></div><div style="display:flex;gap:8px;align-items:center"><button type="button" id="ps-fx-grad-edit" class="ps-grad-preview" style="flex:1;height:28px;background:${gradCss(go.stops,go.reverse)}" title="点击打开多色标渐变编辑器"></button><button type="button" id="ps-fx-grad-edit-btn" class="ps-btn" style="height:28px">编辑渐变…</button></div></div>
        <label class="ps-row-check"><span>反向</span><input type="checkbox" data-sp="gradOverlay.reverse"${go.reverse?" checked":""}></label>
        ${ang("gradOverlay.angle","角度",go.angle??135)}
        ${rng("gradOverlay.scale","缩放",go.scale??100,10,200,"%")}
        ${rng("gradOverlay.opacity","不透明度",go.opacity??100,0,100,"%")}`;
    }else if(styleTab==="outerGlow"){
      html=`<div class="ps-section-title">外发光</div>${clr("outerGlow.color","发光颜色",fx.outerGlow.color)}${rng("outerGlow.opacity","不透明度",fx.outerGlow.opacity,0,100,"%")}${rng("outerGlow.size","大小",fx.outerGlow.size,0,60," px")}`;
    }else if(styleTab.startsWith("dropShadow:")){
      const idx=Number(styleTab.split(":")[1])||0,ds=fx.dropShadows[idx]||fx.dropShadows[0];
      html=`<div class="ps-section-title">投影${fx.dropShadows.length>1?" "+(idx+1):""}</div>
        ${clr(`dropShadow:${idx}.color`,"投影颜色",ds.color)}
        ${rng(`dropShadow:${idx}.opacity`,"不透明度",ds.opacity,0,100,"%")}
        ${ang(`dropShadow:${idx}.angle`,"角度",ds.angle??120)}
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
          if(dial)dial.style.setProperty("--ang",val+"deg");
        }
        applySp(spKey,val);
        if(spKey==="gradOverlay.reverse"){
          const pv=$("ps-fx-grad-edit");if(pv)pv.style.background=gradCss(fx.gradOverlay.stops,fx.gradOverlay.reverse);
        }
      };
    }
    for(const dial of styleBody.querySelectorAll(".ps-angle-dial")){
      const spKey=dial.dataset.dial;
      const upd=e=>{
        const r=dial.getBoundingClientRect();
        const deg=Math.round((Math.atan2(e.clientY-(r.top+r.height/2),e.clientX-(r.left+r.width/2))*180/Math.PI+360)%360);
        dial.style.setProperty("--ang",deg+"deg");
        const field=dial.closest(".ps-field"),rngEl=field?.querySelector('input[type="range"]'),out=field?.querySelector("output");
        if(rngEl)rngEl.value=String(deg);
        if(out)out.textContent=deg+"°";
        applySp(spKey,deg);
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
  let dragLayerIdx=-1;
  function syncLayerControls(){
    syncProperties();
    const l=activeLayer();if(!l)return;
    for(const el of layerListEl.children){
      const row=layers[Number(el.dataset.idx)];if(!row)continue;
      el.classList.toggle("is-active",chosen(row));
      el.querySelector(".main-thumb")?.classList.toggle("is-target",row===l&&!editingMask);
      el.querySelector(".mask-thumb")?.classList.toggle("is-target",row===l&&editingMask);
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
    render();renderLayerList();syncFXQuickPane();pushHistory(label)}
  function rename(l){
    const el=layerListEl.querySelector('[data-id="'+l.id+'"] .ps-layer-meta b');if(!el)return;
    const inp=document.createElement("input");inp.value=l.name;inp.className="ps-rename";el.replaceWith(inp);
    inp.onclick=inp.ondblclick=e=>e.stopPropagation();
    inp.onkeydown=e=>{if(e.isComposing)return;if(e.key==="Escape")inp.value=l.name;if(["Enter","Escape"].includes(e.key))inp.blur()};
    inp.onblur=()=>{const name=inp.value.trim();if(name&&name!==l.name){l.name=name;pushHistory("重命名图层")}renderLayerList()};
    inp.focus();inp.select();
  }
  function reorder(l,to,above=false,into=false){
    if(!l||l===to||l.isFolder&&to.folderId===l.id)return;
    const block=l.isFolder?layers.filter(a=>a===l||a.folderId===l.id):[l];
    layers=layers.filter(a=>!block.includes(a));
    if(l.isFolder&&parent(to))to=parent(to);
    const inside=into&&to.isFolder&&!l.isFolder;
    l.folderId=inside?to.id:to.folderId||0;
    if(inside)to.folded=false;
    let pos=layers.indexOf(to)+(above&&!inside?1:0);
    if(to.isFolder&&!above&&!inside)while(pos>0&&layers[pos-1].folderId===to.id)pos--;
    layers.splice(pos,0,...block);focusLayers([l]);changed("调整图层顺序");
  }
  function toggleClip(){
    const l=activeLayer(),below=layers[activeIdx-1];
    if(!l.clipped&&(!below||l.isFolder||below.isFolder||below.folderId!==l.folderId||below.adjustment&&!below.clipped)){
      toast("请在同组内的底图上方创建剪贴蒙版");return;
    }
    l.clipped=!l.clipped;changed(l.clipped?"创建剪贴蒙版":"释放剪贴蒙版");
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
      l.adjustment&&{label:"编辑调整…",run:()=>toneDialog(l.adjustment.kind,l)},
      canFx&&{label:"拷贝图层样式",disabled:!hasFx,run:()=>{copiedFX=cloneFX(l.fx);toast("已拷贝图层样式")}},
      canFx&&{label:"粘贴图层样式",disabled:!copiedFX,run:()=>{for(const t of targets()){if(!t.adjustment)t.fx=cloneFX(copiedFX)}changed("粘贴图层样式");toast("已粘贴图层样式")}},
      canFx&&hasFx&&{label:"清除图层样式",run:()=>{l.fx=defaultFX();changed("清除图层样式")}},
      "---",
      {label:"新建图层",kbd:"Ctrl+Shift+N",run:()=>$("ps-layer-add").click()},
      {label:"从图层新建组",run:()=>$("ps-layer-folder").click()},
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
  $("ps-more").onclick=e=>layerMenu(e,activeLayer());
  $("ps-alpha").onclick=()=>{const l=activeLayer();l.alphaLock=!l.alphaLock;changed("锁定透明像素")};
  $("ps-fill").oninput=e=>{activeLayer().fx.fillOpacity=+e.target.value;syncLayerControls();render()};
  $("ps-fill").onchange=()=>pushHistory("图层填充");
  function renderLayerList(){
    layerListEl.innerHTML="";
    for(let i=layers.length-1;i>=0;i--){
      const l=layers[i];
      if(parent(l)?.folded)continue;
      const el=document.createElement("div");
      el.className="ps-layer-item"+(i===activeIdx?" is-active":"")+(l.visible?"":" is-hidden")+(l.isFolder?" is-folder":"")+(l.folderId?" in-folder":"");
      el.dataset.id=l.id;el.dataset.idx=i;el.draggable=true;

      el.ondragstart=e=>{dragLayerIdx=i;e.dataTransfer.setData("text/plain",String(l.id));e.dataTransfer.effectAllowed="move"};
      el.ondragover=e=>{e.preventDefault();el.classList.add("is-dragover")};
      el.ondragleave=()=>el.classList.remove("is-dragover");
      el.ondragend=()=>{dragLayerIdx=-1};
      el.ondrop=e=>{
        e.preventDefault();el.classList.remove("is-dragover");
        const r=el.getBoundingClientRect(),pos=(e.clientY-r.top)/r.height;
        reorder(layers[dragLayerIdx],l,pos<.5,pos>.2&&pos<.8);dragLayerIdx=-1;
      };

      const eye=document.createElement("button");eye.type="button";eye.className="ps-layer-eye";
      eye.title=(l.visible?"隐藏图层":"显示图层")+"（Alt+点击 独显/恢复）";eye.textContent=l.visible?"👁":"⊘";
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
        const ic=document.createElement("button");ic.className="ps-btn";ic.textContent=l.folded?"▸":"▾";
        ic.title=l.folded?"展开组":"折叠组";ic.onclick=e=>{e.stopPropagation();l.folded=!l.folded;if(l.folded&&parent(activeLayer())===l)focusLayers([l]);renderLayerList();drawOverlay()};
        el.append(ic);
      }else{
        const thumbWrap=document.createElement("div");
        thumbWrap.className="ps-layer-thumb main-thumb"+(i===activeIdx&&!editingMask?" is-target":"");
        const tc=document.createElement("canvas");tc.width=76;tc.height=60;
        tc.getContext("2d").drawImage(l.canvas,0,0,76,60);
        thumbWrap.append(tc);
        if(l.textData){const tb=document.createElement("span");tb.className="ps-layer-badge";tb.textContent="T";thumbWrap.title="文字图层 · 双击编辑文字";thumbWrap.replaceChildren(tb)}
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
      sm.textContent=[l.clipped?"↳ 剪贴":"",l.alphaLock?"锁透明":"",l.lockPos?"锁位置":"",l.isFolder?"组":l.adjustment?"调整":l.opacity+"%"].filter(Boolean).join(" · ");
      meta.append(b,sm);
      el.append(meta);

      if(hasAnyFX(l.fx)){
        const fxTag=document.createElement("button");fxTag.type="button";fxTag.className="ps-layer-fx-tag";
        fxTag.textContent="fx";fxTag.title="编辑图层样式";
        fxTag.onclick=e=>{e.stopPropagation();activeIdx=i;openStyleDialog(l)};
        el.append(fxTag);
      }

      el.onclick=e=>selectRow(l,e.ctrlKey||e.metaKey||e.shiftKey);
      el.oncontextmenu=e=>layerMenu(e,l);
      el.ondblclick=e=>{
        if(e.target.closest("b"))return rename(l);
        if(e.target.closest("button,.mask-thumb"))return;
        if(l.adjustment)return toneDialog(l.adjustment.kind,l);
        if(l.textData&&e.target.closest(".main-thumb")){
          setTool("text");const t=l.textData;openTextEditor(t.x,t.y,t.w,t.h,l);
        }else if(!l.isFolder)openStyleDialog(l);
      };
      layerListEl.append(el);
    }
    syncLayerControls();
  }

  /* ---------- 绘图核心：画笔 / 橡皮 / 仿制图章 / 局部打码 / 油漆桶 / 魔棒 ---------- */
  function stampBrush(ctx,x,y,size,hardness,opacity,color,erase){
    const r=Math.max(0.5,size/2);
    ctx.save();
    ctx.globalAlpha=opacity/100;
    ctx.globalCompositeOperation=erase?"destination-out":"source-over";
    if(hardness>=96||r<1.5){
      ctx.fillStyle=erase?"#000":color;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();
    }else{
      const inner=r*(hardness/100)*0.9,grad=ctx.createRadialGradient(x,y,inner,x,y,r);
      const rgb=erase?[0,0,0]:hexToRgb(color);
      grad.addColorStop(0,`rgba(${rgb[0]},${rgb[1]},${rgb[2]},1)`);grad.addColorStop(1,`rgba(${rgb[0]},${rgb[1]},${rgb[2]},0)`);
      ctx.fillStyle=grad;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();
    }
    ctx.restore();
  }
  function strokeLine(ctx,x0,y0,x1,y1,size,hardness,opacity,color,erase){
    const dist=Math.hypot(x1-x0,y1-y0),step=Math.max(1,size*0.18),n=Math.max(1,Math.ceil(dist/step));
    withSelection(ctx,c=>{for(let i=0;i<=n;i++){const t=i/n;stampBrush(c,x0+(x1-x0)*t,y0+(y1-y0)*t,size,hardness,opacity,color,erase)}});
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
      withSelection(ctx,c=>{
        c.save();c.beginPath();c.arc(cx,cy,r,0,Math.PI*2);c.clip();
        c.filter=`blur(${Math.max(2,toolOpts.mosaicStrength/2)}px)`;
        c.drawImage(activeLayer().canvas,0,0);
        c.filter="none";c.restore();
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

  function drawShape(ctx,x0,y0,x1,y1){
    const x=Math.min(x0,x1),y=Math.min(y0,y1),w=Math.abs(x1-x0),h=Math.abs(y1-y0);
    ctx.save();ctx.fillStyle=fgColor;ctx.strokeStyle=toolOpts.shapeFill?bgColor:fgColor;
    ctx.lineWidth=toolOpts.shapeWidth;ctx.lineCap="round";ctx.lineJoin="round";
    if(toolOpts.shapeType==="rect"){if(toolOpts.shapeFill)ctx.fillRect(x,y,w,h);if(toolOpts.shapeStroke)ctx.strokeRect(x,y,w,h)}
    else if(toolOpts.shapeType==="roundrect"){const r=Math.min(20,w/4,h/4);ctx.beginPath();ctx.roundRect?ctx.roundRect(x,y,w,h,r):ctx.rect(x,y,w,h);if(toolOpts.shapeFill)ctx.fill();if(toolOpts.shapeStroke)ctx.stroke()}
    else if(toolOpts.shapeType==="ellipse"){ctx.beginPath();ctx.ellipse(x+w/2,y+h/2,Math.max(0.5,w/2),Math.max(0.5,h/2),0,0,Math.PI*2);if(toolOpts.shapeFill)ctx.fill();if(toolOpts.shapeStroke)ctx.stroke()}
    else if(toolOpts.shapeType==="line"||toolOpts.shapeType==="arrow"){
      ctx.strokeStyle=fgColor;ctx.beginPath();ctx.moveTo(x0,y0);ctx.lineTo(x1,y1);ctx.stroke();
      if(toolOpts.shapeType==="arrow"){const ang=Math.atan2(y1-y0,x1-x0),hl=Math.max(12,toolOpts.shapeWidth*3.5);ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x1-hl*Math.cos(ang-0.45),y1-hl*Math.sin(ang-0.45));ctx.moveTo(x1,y1);ctx.lineTo(x1-hl*Math.cos(ang+0.45),y1-hl*Math.sin(ang+0.45));ctx.stroke()}
    }
    ctx.restore();
  }
  function drawGradient(ctx,x0,y0,x1,y1){
    const grad=toolOpts.gradType==="radial"?ctx.createRadialGradient(x0,y0,0,x0,y0,Math.max(1,Math.hypot(x1-x0,y1-y0))):ctx.createLinearGradient(x0,y0,x1,y1);
    const stops=getActiveGradStops().sort((a,b)=>a.pos-b.pos);
    for(const s of stops){
      const p=clamp(toolOpts.gradReverse?1-s.pos/100:s.pos/100,0,1);
      grad.addColorStop(p,rgbaStr(s.color,s.op));
    }
    withSelection(ctx,c=>{c.fillStyle=grad;c.fillRect(0,0,W,H)});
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
    if(!xform)optsBar.style.minHeight="";
    else if(!optsBar.style.minHeight)optsBar.style.minHeight=optsBar.getBoundingClientRect().height+"px";
    if(xform){
      const deg=Math.round((xform.rot*180/Math.PI+360)%360);
      optsBar.innerHTML=`<span class="ps-opt-tag">自由变换</span>
        <span class="ps-opt"><label>宽</label><output>${Math.round(xform.bw*xform.sx)}px</output></span>
        <span class="ps-opt"><label>高</label><output>${Math.round(xform.bh*xform.sy)}px</output></span>
        <span class="ps-opt"><label>角度</label><output>${deg}°</output></span>
        <button type="button" class="ps-btn" id="ps-xf-cancel" style="height:28px">⊘ 取消</button>
        <button type="button" class="ps-btn primary" id="ps-xf-ok" style="height:28px">✓ 确认变换</button><span class="ps-opt">${freeTextTransform(xform)?"自由缩放 · Shift 等比":"等比缩放 · Shift 自由"} · Alt 从中心 · Ctrl 关闭吸附 · 双击确认</span>`;
      $("ps-xf-ok").onclick=commitTransform;$("ps-xf-cancel").onclick=cancelTransform;
      return;
    }
    const names={move:"移动",select:"选框",lasso:"套索",wand:"魔棒",crop:"裁剪",brush:"画笔",eraser:"橡皮擦",clone:"仿制图章",mosaic:"打码/模糊",fill:"油漆桶",gradient:"渐变",shape:"形状",text:"文字",eyedropper:"吸管",hand:"抓手",zoom:"缩放"};
    let html=`<span class="ps-opt-tag">${names[tool]||tool}</span>`;
    if(tool==="text"){
      // 1:1 仿 PS 文字顶部栏（含本地字体选择器、下划线/删除线、分段样式同步）
      const fontOpts=allFonts().map(f=>`<option value="${f.family}"${toolOpts.textFont===f.family?" selected":""}>${f.family}</option>`).join("");
      html+=`<span class="ps-opt"><button type="button" class="ps-btn" id="ps-font-pick-btn" style="height:26px;max-width:140px;overflow:hidden;text-overflow:ellipsis" title="打开字体选择器（支持搜索/收藏/本地导入）">${toolOpts.textFont}</button><select data-opt="textFont" aria-label="字体" hidden>${fontOpts}</select><button type="button" class="ps-btn" id="ps-top-font-import" style="height:26px" title="导入本地 TTF/OTF/WOFF/WOFF2 字体">+字体</button></span>
        <span class="ps-opt"><select data-opt="textWeight" aria-label="字重"><option value="400"${toolOpts.textWeight==="400"?" selected":""}>常规</option><option value="700"${toolOpts.textWeight==="700"?" selected":""}>粗体</option><option value="900"${toolOpts.textWeight==="900"?" selected":""}>特粗</option></select></span>
        <span class="ps-opt"><label>T</label><input type="number" data-opt="textSize" min="8" max="400" value="${toolOpts.textSize}" style="width:62px"><small style="color:var(--muted)">点</small></span>
        <label class="ps-opt"><input type="checkbox" data-opt="textItalic" ${toolOpts.textItalic?"checked":""}><i>斜体</i></label>
        <label class="ps-opt"><input type="checkbox" data-opt="textUnderline" ${toolOpts.textUnderline?"checked":""}><u>下划线</u></label>
        <label class="ps-opt"><input type="checkbox" data-opt="textStrike" ${toolOpts.textStrike?"checked":""}><s>删除线</s></label>
        <label class="ps-opt">行距 <input type="number" data-opt="textLeading" min="50" max="400" value="${toolOpts.textLeading}">%</label>
        <label class="ps-opt">字距 <input type="number" data-opt="textTracking" min="-20" max="100" value="${toolOpts.textTracking}">px</label>
        <span class="ps-align-grp" role="group" aria-label="对齐方式">
          ${alignmentButtons("talign")}
        </span>
        <span class="ps-opt"><input type="color" data-opt="textColor" value="${toolOpts.textColor}" aria-label="文字颜色" style="width:30px;height:26px;padding:1px;border:1px solid var(--ps-border);border-radius:5px;cursor:pointer"></span>
        <button type="button" class="ps-btn icon-only" id="ps-text-cancel" title="取消 (Esc)">⊘</button>
        <button type="button" class="ps-btn primary icon-only" id="ps-text-ok" title="确认文字 (Ctrl+Enter)">✓</button>
        <span class="ps-opt" style="color:var(--muted);font-size:11.5px">单击创建点文字 · 拖动拉段落框</span>`;
    }else if(tool==="crop"){
      // 1:1 仿 PS 裁剪顶部栏
      const cw=cropRect?Math.round(cropRect.w):W,ch=cropRect?Math.round(cropRect.h):H;
      html+=`<span class="ps-opt"><select data-opt="cropRatio"><option value="free"${toolOpts.cropRatio==="free"?" selected":""}>宽 × 高</option><option value="1"${toolOpts.cropRatio==="1"?" selected":""}>1:1 方形</option><option value="1.7778"${toolOpts.cropRatio==="1.7778"?" selected":""}>16:9 宽屏</option><option value="1.3333"${toolOpts.cropRatio==="1.3333"?" selected":""}>4:3</option><option value="0.5625"${toolOpts.cropRatio==="0.5625"?" selected":""}>9:16 竖屏</option></select></span>
        <span class="ps-opt"><input type="number" id="ps-crop-w" value="${cw}" min="4" max="8192" style="width:66px"><button type="button" class="ps-btn icon-only" id="ps-crop-swap" title="交换宽高" style="height:26px;width:26px">⇄</button><input type="number" id="ps-crop-h" value="${ch}" min="4" max="8192" style="width:66px"></span>
        <span class="ps-opt"><label><input type="checkbox" data-opt="cropDelete"${toolOpts.cropDelete?" checked":""}> 删除裁剪的像素</label></span>
        <label class="ps-opt">拉直 <input type="number" id="ps-angle" min="-180" max="180" step="0.1" value="${cropAngle}">°</label>
        ${layers.some(l=>l.backing)?'<button class="ps-btn" id="ps-reveal">显示全部</button>':""}
        <span class="ps-opt"><label>填充</label><select data-opt="cropFill"><option value="transparent"${toolOpts.cropFill==="transparent"?" selected":""}>透明</option><option value="bg"${toolOpts.cropFill==="bg"?" selected":""}>背景色</option></select></span>
        <button type="button" class="ps-btn icon-only" id="ps-crop-reset" title="重置裁剪框">↺</button>
        <button type="button" class="ps-btn icon-only" id="ps-crop-cancel" title="取消">⊘</button>
        <button type="button" class="ps-btn primary icon-only" id="ps-crop-apply" title="确认裁剪 (Enter)">✓</button>`;
    }else if(tool==="brush"||tool==="eraser"){
      const p=tool==="brush"?"brush":"eraser";
      html+=`<span class="ps-opt"><label>大小</label><input type="range" data-opt="${p}Size" min="1" max="200" value="${toolOpts[p+'Size']}"><output>${toolOpts[p+'Size']}px</output></span>
        <span class="ps-opt"><label>硬度</label><input type="range" data-opt="${p}Hard" min="0" max="100" value="${toolOpts[p+'Hard']}"><output>${toolOpts[p+'Hard']}%</output></span>
        <span class="ps-opt"><label>不透明度</label><input type="range" data-opt="${p}Opacity" min="5" max="100" value="${toolOpts[p+'Opacity']}"><output>${toolOpts[p+'Opacity']}%</output></span>`;
    }else if(tool==="clone"){
      html+=`<span class="ps-opt"><label>大小</label><input type="range" data-opt="cloneSize" min="4" max="160" value="${toolOpts.cloneSize}"><output>${toolOpts.cloneSize}px</output></span>
        <span class="ps-opt" style="color:var(--muted)">按住 Alt 点击画布取样，再涂抹目标区域去水印</span>`;
    }else if(tool==="mosaic"){
      html+=`<span class="ps-opt"><select data-opt="mosaicMode"><option value="mosaic"${toolOpts.mosaicMode==="mosaic"?" selected":""}>局部马赛克</option><option value="blur"${toolOpts.mosaicMode==="blur"?" selected":""}>局部模糊</option></select></span>
        <span class="ps-opt"><label>笔刷大小</label><input type="range" data-opt="mosaicSize" min="8" max="160" value="${toolOpts.mosaicSize}"><output>${toolOpts.mosaicSize}px</output></span>
        <span class="ps-opt"><label>强度</label><input type="range" data-opt="mosaicStrength" min="4" max="36" value="${toolOpts.mosaicStrength}"><output>${toolOpts.mosaicStrength}</output></span>`;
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
      html+=`<span class="ps-opt"><select data-opt="gradType"><option value="linear"${toolOpts.gradType==="linear"?" selected":""}>线性渐变</option><option value="radial"${toolOpts.gradType==="radial"?" selected":""}>径向渐变</option></select></span>
        <button type="button" class="ps-grad-preview" id="ps-grad-edit-btn" title="点击打开渐变编辑器 / 自定义渐变" style="background:${gradCss(curStops,toolOpts.gradReverse)}"></button>
        <span class="ps-grad-presets-bar">${chips}</span>
        <button type="button" class="ps-btn" id="ps-grad-add-btn" style="height:26px">+ 自定义渐变</button>
        <span class="ps-opt"><label><input type="checkbox" data-opt="gradReverse"${toolOpts.gradReverse?" checked":""}> 反向</label></span>`;
    }else if(tool==="shape"){
      html+=`<span class="ps-opt"><select data-opt="shapeType"><option value="rect"${toolOpts.shapeType==="rect"?" selected":""}>矩形</option><option value="roundrect"${toolOpts.shapeType==="roundrect"?" selected":""}>圆角矩形</option><option value="ellipse"${toolOpts.shapeType==="ellipse"?" selected":""}>椭圆/圆</option><option value="line"${toolOpts.shapeType==="line"?" selected":""}>直线</option><option value="arrow"${toolOpts.shapeType==="arrow"?" selected":""}>箭头</option></select></span>
        <span class="ps-opt"><label><input type="checkbox" data-opt="shapeFill"${toolOpts.shapeFill?" checked":""}> 填充</label></span>
        <span class="ps-opt"><label><input type="checkbox" data-opt="shapeStroke"${toolOpts.shapeStroke?" checked":""}> 描边</label></span>
        <span class="ps-opt"><label>线宽</label><input type="range" data-opt="shapeWidth" min="1" max="40" value="${toolOpts.shapeWidth}"><output>${toolOpts.shapeWidth}px</output></span>`;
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
        <button type="button" class="ps-btn primary" id="ps-opt-xform" style="height:26px">自由变换 (Ctrl+T)</button>
        <span class="ps-opt">Alt 拖动复制 · Ctrl / Shift 多选</span>`;
    }else if(tool==="eyedropper"){
      html+=`<span class="ps-opt" style="color:var(--muted)">点击画布吸取颜色到前景色</span>`;
    }else if(tool==="hand"){
      html+=`<span class="ps-opt" style="color:var(--muted)">拖动画布平移；滚轮上下 / Ctrl+滚轮左右 / Ctrl+±缩放</span>`;
    }
    if(["select","lasso","wand"].includes(tool))html+='<span class="ps-opt">Shift 加选 · Alt 减选 · 拖动选区内部可移动</span>';
    if(tool==="zoom")html+='<span class="ps-opt">单击放大 · Alt 单击缩小 · 左右拖动连续缩放</span>';
    if(tool==="brush"||tool==="eraser")html+='<span class="ps-opt">Alt 取色 · Shift 连线或沿轴绘制</span>';
    optsBar.innerHTML=html;
    if($("ps-close-poly"))$("ps-close-poly").onclick=finishPolygon;
    for(const inp of optsBar.querySelectorAll("[data-opt]")){
      const k=inp.dataset.opt;
      inp.oninput=inp.onchange=()=>{
        if(inp.type==="checkbox")toolOpts[k]=inp.checked;
        else if(inp.type==="range"||inp.type==="number"){
          toolOpts[k]=clamp(Number(inp.value),Number(inp.min),Number(inp.max));
          if(inp.nextElementSibling?.tagName==="OUTPUT")inp.nextElementSibling.textContent=inp.value+(k.includes("Size")||k==="shapeWidth"?"px":k.includes("Hard")||k.includes("Opacity")?"%":"");
        }else toolOpts[k]=inp.value;
        if(k==="lassoMode"){polygon=null;dragPreview=null;$("ps-close-poly").hidden=inp.value!=="polygon";drawOverlay()}
        if(k==="cropRatio"){cropRect=fitCropRatio(toolOpts.cropRatio);renderToolOpts();drawOverlay();return}
        if(k==="showTransform"){drawOverlay();return}
        if(k==="gradReverse"){renderToolOpts();return}
        if(textEdit){
          const mapOpt={textFont:"font",textWeight:"weight",textSize:"size",textColor:"color",textItalic:"italic",textUnderline:"underline",textStrike:"strike",textLeading:"leading",textTracking:"tracking"};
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
      $("ps-font-pick-btn").onclick=e=>openFontPicker(e.currentTarget);
    }
    if($("ps-top-font-import")){
      $("ps-top-font-import").onmousedown=e=>e.preventDefault();
      $("ps-top-font-import").onclick=()=>$("ps-font-input").click();
    }
    for(const b of optsBar.querySelectorAll("[data-talign]")){
      b.onmousedown=e=>e.preventDefault();
      b.onclick=()=>{
        toolOpts.textAlign=b.dataset.talign;
        for(const x of optsBar.querySelectorAll("[data-talign]"))x.setAttribute("aria-pressed",String(x===b));
        if(textEdit)applyStyleToTextEdit({align:toolOpts.textAlign},true);
      };
    }
    if($("ps-text-ok")){$("ps-text-ok").onmousedown=e=>e.preventDefault();$("ps-text-ok").onclick=commitTextEdit}
    if($("ps-text-cancel")){$("ps-text-cancel").onmousedown=e=>e.preventDefault();$("ps-text-cancel").onclick=cancelTextEdit}
    if($("ps-crop-apply"))$("ps-crop-apply").onclick=applyCrop;
    if($("ps-angle"))$("ps-angle").oninput=e=>rotateCrop(+e.target.value);
    if($("ps-reveal"))$("ps-reveal").onclick=revealAll;
    if($("ps-crop-cancel"))$("ps-crop-cancel").onclick=()=>{cropRect=null;setTool("move")};
    if($("ps-crop-reset"))$("ps-crop-reset").onclick=()=>{rotateCrop(0);toolOpts.cropRatio="free";cropRect={x:0,y:0,w:W,h:H};renderToolOpts();drawOverlay()};
    if($("ps-crop-swap"))$("ps-crop-swap").onclick=()=>{if(cropRect){const t=cropRect.w;cropRect.w=clamp(cropRect.h,8,W);cropRect.h=clamp(t,8,H);cropRect.x=clamp(Math.round((W-cropRect.w)/2),0,W-cropRect.w);cropRect.y=clamp(Math.round((H-cropRect.h)/2),0,H-cropRect.h);renderToolOpts();drawOverlay()}};
    if($("ps-crop-w"))$("ps-crop-w").onchange=$("ps-crop-h").onchange=()=>{if(cropRect){cropRect.w=clamp(Number($("ps-crop-w").value)||100,8,W);cropRect.h=clamp(Number($("ps-crop-h").value)||100,8,H);cropRect.x=clamp(cropRect.x,0,W-cropRect.w);cropRect.y=clamp(cropRect.y,0,H-cropRect.h);drawOverlay()}};
    for(const b of optsBar.querySelectorAll("[data-selmode]"))b.onclick=()=>{
      toolOpts.selMode=b.dataset.selmode;
      for(const x of optsBar.querySelectorAll("[data-selmode]"))x.setAttribute("aria-pressed",String(x===b));
    };
    if($("ps-opt-inv"))$("ps-opt-inv").onclick=invertSelection;
    if($("ps-opt-desel"))$("ps-opt-desel").onclick=()=>clearSelection(true);
    if($("ps-opt-del-sel"))$("ps-opt-del-sel").onclick=clearSelectionPixels;
    if($("ps-opt-cut-layer"))$("ps-opt-cut-layer").onclick=layerViaCopy;
    if($("ps-opt-xform"))$("ps-opt-xform").onclick=startTransform;
    for(const b of optsBar.querySelectorAll("[data-lalign]"))b.onclick=()=>alignLayers(b.dataset.lalign);
  }

  function setTool(t){
    commitSelFloat();
    if(tool==="text"&&t!=="text")commitTextEdit();
    if(xform)commitTransform();
    brushCursor.style.display="none";polygon=null;dragPreview=null;cropAngle=0;display.style.transform="";
    tool=t;
    for(const b of $("ps-tools").querySelectorAll(".ps-tool"))b.setAttribute("aria-pressed",String(b.dataset.tool===t));
    canvasArea.style.cursor=t==="hand"?"grab":t==="move"?"move":t==="text"?"text":t==="eyedropper"?"copy":"crosshair";
    if(t==="crop")cropRect=fitCropRatio(toolOpts.cropRatio);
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
  });
  function inBox(pt,b){return pt.x>=b.x&&pt.y>=b.y&&pt.x<=b.x+b.w&&pt.y<=b.y+b.h}
  function marquee(a){
    const box={x:Math.min(a.sx,a.ex),y:Math.min(a.sy,a.ey),w:Math.abs(a.sx-a.ex),h:Math.abs(a.sy-a.ey)};
    const list=layers.filter(l=>{
      if(a.extend&&chosen(l))return true;
      if(l.isFolder||!l.visible||parent(l)?.visible===false)return false;
      const b=layerContentBounds(l);
      return b&&!(b.w===W&&b.h===H)&&b.x<box.x+box.w&&b.y<box.y+box.h&&b.x+b.w>box.x&&b.y+b.h>box.y;
    });
    if(list.length){focusLayers(list);renderLayerList();syncFXQuickPane()}
    drawOverlay();
  }

  function updateBrushCursor(e){
    const isCircle=["brush","eraser","clone","mosaic"].includes(tool)&&!e.altKey&&!spaceDown&&!xform;
    if(!isCircle||e.pointerType==="touch"){brushCursor.style.display="none";return}
    const sz=(tool==="brush"?toolOpts.brushSize:tool==="eraser"?toolOpts.eraserSize:tool==="clone"?toolOpts.cloneSize:toolOpts.mosaicSize)*zoom;
    brushCursor.style.display="block";
    brushCursor.style.left=e.clientX+"px";brushCursor.style.top=e.clientY+"px";
    brushCursor.style.width=Math.max(4,sz)+"px";brushCursor.style.height=Math.max(4,sz)+"px";
  }
  canvasArea.addEventListener("pointerleave",()=>{brushCursor.style.display="none"});

  let longPressTimer=0,longPressOrigin=null;
  function cancelLongPress(){clearTimeout(longPressTimer);longPressTimer=0;longPressOrigin=null}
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
    if(e.target.closest(".ps-text-editor,.ps-sel-float,.ps-empty-home"))return;
    e.preventDefault();
    if(selection?.mask){
      openSelectionMenu(e.clientX,e.clientY);
    }
  });

  canvasArea.addEventListener("pointerdown",e=>{
    if(!docs.length)return;
    if(e.target.closest(".ps-text-bar,.ps-text-float,.ps-font-pop,.ps-sel-float,.ps-scroll-x,.ps-scroll-y,.ps-empty-home"))return;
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

    // 触屏：在已有选区内长按弹出选区菜单（拖动超过 8px 自动取消）
    if(e.pointerType==="touch"&&selection?.mask&&isPointInSelection(pt)){
      longPressOrigin={x:e.clientX,y:e.clientY};
      longPressTimer=setTimeout(()=>{
        longPressTimer=0;action=null;dragPreview=null;
        openSelectionMenu(e.clientX,e.clientY);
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
      action={type:"guide",guide:g};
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
      if(hitG){action={type:"guide",guide:hitG};return}
    }

    const layer=activeLayer();
    if(!layer)return;
    const drawCtx=editingMask&&layer.maskCtx?layer.maskCtx:layer.ctx;
    if(tool==="eyedropper"||(e.altKey&&["brush","eraser"].includes(tool))){
      action={type:"sample",old:fgColor};sample(e,pt);return;
    }
    if((layer.isFolder||layer.adjustment&&!editingMask)&&["clone","brush","eraser","mosaic","gradient","fill","wand"].includes(tool)){
      toast("请先选择像素图层或蒙版");return;
    }
    if(["clone","brush","eraser","mosaic","gradient","fill"].includes(tool)&&protectText())return;
    const operation=(e.shiftKey&&e.altKey)?"intersect":e.shiftKey?"add":e.altKey?"subtract":(toolOpts.selMode||"replace");
    if(["select","lasso","wand"].includes(tool)){
      if(!polygon&&operation==="replace"&&selection&&isPointInSelection(pt)){
        action={type:"move-selection",sx:pt.x,sy:pt.y,original:maskSelection(maskOf(selection))};updateSelFloat();return;
      }
      if(tool==="lasso"&&toolOpts.lassoMode==="polygon"){
        if(!polygon)polygon={points:[],mode:operation};
        const p=polygon.points;
        if(p.length>2&&Math.hypot(pt.x-p[0].x,pt.y-p[0].y)<8/zoom){finishPolygon();return}
        p.push(pt);drawOverlay();return;
      }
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
    if(tool==="mosaic"){
      stampMosaic(drawCtx,pt.x,pt.y,toolOpts.mosaicSize);render();
      action={type:"mosaic",lx:pt.x,ly:pt.y};return;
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
          textEdit.textarea.focus();
          textEdit.textarea.setSelectionRange(Math.min(textEdit.selStart,textEdit.selEnd),Math.max(textEdit.selStart,textEdit.selEnd));
          syncTextToolbars();drawOverlay();return;
        }
        commitTextEdit();
      }
      // 检查是否点击了画布上任意已有文字图层（支持旋转后逆变换命中）
      const hitTextLayer=layers.slice().reverse().find(l=>l.visible&&l.textData&&inBox(new DOMMatrix(l.textData.matrix).inverse().transformPoint(pt),l.textData));
      if(hitTextLayer){
        focusLayers([hitTextLayer]);renderLayerList();
        openTextEditor(hitTextLayer.textData.x,hitTextLayer.textData.y,hitTextLayer.textData.w,hitTextLayer.textData.h,hitTextLayer,hitTextLayer.textData.mode||"paragraph");
        return;
      }
      action={type:"text-box",sx:pt.x,sy:pt.y,ex:pt.x,ey:pt.y};
      return;
    }
    if(tool==="brush"||tool==="eraser"){
      const isE=tool==="eraser";
      const sz=isE?toolOpts.eraserSize:toolOpts.brushSize;
      const hd=isE?toolOpts.eraserHard:toolOpts.brushHard;
      const op=isE?toolOpts.eraserOpacity:toolOpts.brushOpacity;
      // 蒙版模式下：黑色擦除(destination-out)，白色恢复(source-over #fff)
      const maskErase=editingMask&&layer.maskCtx&&(isE||hexToRgb(fgColor).reduce((a,b)=>a+b,0)<380);
      const col=editingMask?"#ffffff":fgColor;
      const erase=editingMask?maskErase:isE;
      if(e.shiftKey&&lastStroke?.ctx===drawCtx&&lastStroke.tool===tool)
        strokeLine(drawCtx,lastStroke.x,lastStroke.y,pt.x,pt.y,sz,hd,op,col,erase);
      else withSelection(drawCtx,c=>stampBrush(c,pt.x,pt.y,sz,hd,op,col,erase));
      render();action={type:tool,sx:pt.x,sy:pt.y,lx:pt.x,ly:pt.y,sz,hd,op,col,erase,drawCtx};return;
    }
    if(tool==="move"){
      // 0. 若存在活动选区且落在选区内，移动/复制该图层选区内的像素（保持浮动，停顿后再拖不破坏中途底层像素！）
      if(selection?.mask&&isPointInSelection(pt)&&!layer.isFolder&&!(layer.adjustment&&!editingMask)){
        if(protectText())return;
        const isMask=!!(editingMask&&layer.mask);
        if(selFloatBuf&&selFloatBuf.layer===layer&&selFloatBuf.editingMask===isMask&&!e.altKey){
          action={type:"move-sel-pixels",sx:pt.x,sy:pt.y,startDx:selFloatBuf.dx,startDy:selFloatBuf.dy,lastDx:selFloatBuf.dx,lastDy:selFloatBuf.dy};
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
            if(!e.altKey){const bc=base.getContext("2d");bc.globalCompositeOperation="destination-out";bc.drawImage(m,0,0)}
            const origPath=selection.path||maskSelection(m).path;
            selFloatBuf={
              layer,editingMask:isMask,copy:e.altKey,
              baseCanvas:base,floatCanvas:tightFloat,origMask:m,origPath,liveMask:null,
              bx:sb.x,by:sb.y,bw:sb.w,bh:sb.h,dx:0,dy:0,moved:false
            };
            action={type:"move-sel-pixels",sx:pt.x,sy:pt.y,startDx:0,startDy:0,lastDx:0,lastDy:0};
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
      const picked=toolOpts.autoSelect||extend?pickLayerAt(pt.x,pt.y):layer;
      if(!picked||((toolOpts.autoSelect||extend)&&isFullOpaqueBase(picked)&&!e.altKey)){
        action={type:"marquee",sx:pt.x,sy:pt.y,ex:pt.x,ey:pt.y,extend};return;
      }
      if(extend||(!chosen(picked)&&!targets().includes(picked)))selectRow(picked,extend);
      if(extend&&!chosen(picked))return;
      action={type:"move",sx:pt.x,sy:pt.y,copy:e.altKey};return;
    }
    const previous=selection;
    if(tool==="select"){
      selection={kind:toolOpts.selShape,x:pt.x,y:pt.y,w:0,h:0,inverted:false};
      action={previous,operation,type:"select",sx:pt.x,sy:pt.y,lx:pt.x,ly:pt.y,initShift:e.shiftKey,initAlt:e.altKey};updateSelFloat();return;
    }
    if(tool==="lasso"){
      selection={kind:"lasso",x:pt.x,y:pt.y,w:1,h:1,points:[{x:pt.x,y:pt.y}],inverted:false};
      action={previous,operation,type:"lasso"};updateSelFloat();return;
    }
    if(tool==="crop"){
      if(cropRect){
        const chs=getCropHandles(cropRect),hitR=18/zoom;
        const hit=chs.find(h=>Math.hypot(pt.x-h.x,pt.y-h.y)<=hitR);
        if(hit){action={type:"crop-"+hit.id,sx:pt.x,sy:pt.y,start:{...cropRect}};return}
        if(pt.x>=cropRect.x&&pt.x<=cropRect.x+cropRect.w&&pt.y>=cropRect.y&&pt.y<=cropRect.y+cropRect.h){
          action={type:"crop-move",sx:pt.x,sy:pt.y,start:{...cropRect}};return;
        }
        action={type:"crop-rotate",sx:pt.x,sy:pt.y,startAngle:cropAngle};return;
      }
      cropRect={x:clamp(Math.round(pt.x),0,W),y:clamp(Math.round(pt.y),0,H),w:0,h:0};
      action={type:"crop-new",sx:pt.x,sy:pt.y};return;
    }
    if(tool==="shape"||tool==="gradient"){
      action={type:tool,sx:pt.x,sy:pt.y,ex:pt.x,ey:pt.y};return;
    }
  });

  canvasArea.addEventListener("pointermove",e=>{
    updateBrushCursor(e);
    const pt=clientToCanvas(e.clientX,e.clientY);
    updateHud(pt.x,pt.y);
    if(!action){
      if(xform)canvasArea.style.cursor=outsideTransform(pt)?rotateCursor:"move";
      else if(tool==="crop"&&cropRect)canvasArea.style.cursor=inBox(pt,cropRect)?"move":rotateCursor;
      else if(tool==="zoom"||spaceDown&&e.ctrlKey)canvasArea.style.cursor=e.altKey?"zoom-out":"zoom-in";
      else if((tool==="move"||tool==="text")&&!spaceDown){
        const h=textHandleAt(pt,10);
        canvasArea.style.cursor=h?h.id+"-resize":tool==="text"?"text":"move";
      }
      if(polygon){dragPreview=c=>{
        c.save();c.strokeStyle="#187fff";c.lineWidth=2/zoom;c.beginPath();
        for(const p of polygon.points)c.lineTo(p.x,p.y);c.lineTo(pt.x,pt.y);c.stroke();c.restore();
      };drawOverlay()}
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
      panY=(cy-vr.top)-(pinchState.cy-vr.top-pinchState.panY)*scale;
      applyView();return;
    }
    if(!action)return;
    if(action.type==="sample"){sample(e,pt);return}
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
      const dx=Math.round(action.startDx+pt.x-action.sx),dy=Math.round(action.startDy+pt.y-action.sy);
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
      const dx=Math.round(pt.x-action.sx),dy=Math.round(pt.y-action.sy);
      const mask=makeCanvas(W,H);mask.getContext("2d").drawImage(action.original.mask,dx,dy);
      const path=new Path2D();path.addPath(action.original.path,new DOMMatrix().translate(dx,dy));
      selection={mask,path};drawOverlay();return;
    }
    if(action.type==="pan"){panX=action.panX+(e.clientX-action.sx);panY=action.panY+(e.clientY-action.sy);applyView();return}
    if(action.type==="guide"){
      action.guide.pos=Math.round(action.guide.axis==="h"?pt.y:pt.x);
      updateHud(pt.x,pt.y);drawOverlay();return;
    }

    if(action.type.startsWith("xform-")&&xform){
      const mode=action.type.slice(6),st=action.start;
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
        const k=e.altKey?2:1,w=st.bw*st.sx,h=st.bh*st.sy;
        let rx=1+k*hx*(dx*c+dy*s)/w,ry=1+k*hy*(dy*c-dx*s)/h;
        const uniform=freeTextTransform(st)?e.shiftKey:!e.shiftKey;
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
    if(action.type==="brush"||action.type==="eraser"){
      if(e.shiftKey){
        action.axis??=Math.abs(pt.x-action.sx)>Math.abs(pt.y-action.sy)?"x":"y";
        if(action.axis==="x")pt.y=action.sy;else pt.x=action.sx;
      }
      strokeLine(action.drawCtx,action.lx,action.ly,pt.x,pt.y,action.sz,action.hd,action.op,action.col,action.erase);
      action.lx=pt.x;action.ly=pt.y;render();
    }else if(action.type==="clone"){
      stampClone(editingMask&&layer.maskCtx||layer.ctx,pt.x,pt.y,pt.x+cloneSrc.ox,pt.y+cloneSrc.oy,toolOpts.cloneSize);
      action.lx=pt.x;action.ly=pt.y;render();
    }else if(action.type==="mosaic"){
      stampMosaic(editingMask&&layer.maskCtx||layer.ctx,pt.x,pt.y,toolOpts.mosaicSize);action.lx=pt.x;action.ly=pt.y;render();
    }else if(action.type==="move"){
      if(!action.items){
        if(Math.hypot(pt.x-action.sx,pt.y-action.sy)*zoom<2)return;
        const movable=targets().filter(l=>!l.lockPos);
        if(!movable.length){action=null;toast("所选图层已锁定位置");return}
        if(action.copy)copyLayers();
        const moveList=targets().filter(l=>!l.lockPos);
        action.items=moveList.map(snapshot);action.bounds=unionBounds(moveList);action.snapTargets=collectSnapTargets();
      }
      let dx=Math.round(pt.x-action.sx),dy=Math.round(pt.y-action.sy);
      if(action.bounds){
        const sn=snapBox(action.bounds.x+dx,action.bounds.y+dy,action.bounds.w,action.bounds.h,action.snapTargets,e.ctrlKey||e.metaKey);
        dx=Math.round(dx+sn.dx);dy=Math.round(dy+sn.dy);
      }
      action.lastDx=dx;action.lastDy=dy;
      moveItems(action.items,dx,dy,false);
      render();
    }else if(action.type==="select"){
      // 区分按键时序：拖动前按下的 Shift/Alt 用于加减交叉；开始拉框后再按 Shift/Alt 才约束正方/从中心绘制
      if(!e.shiftKey)action.initShift=false;
      if(!e.altKey)action.initAlt=false;
      if(spaceDown){
        action.sx+=pt.x-action.lx;action.sy+=pt.y-action.ly;
      }
      action.lx=pt.x;action.ly=pt.y;
      let dx=pt.x-action.sx,dy=pt.y-action.sy;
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
      action.ex=pt.x;action.ey=pt.y;
      dragPreview=(ctx,lw)=>{
        ctx.save();ctx.strokeStyle="#2563eb";ctx.lineWidth=lw*1.4;ctx.setLineDash([5/zoom,4/zoom]);
        ctx.strokeRect(Math.min(action.sx,action.ex),Math.min(action.sy,action.ey),Math.abs(action.ex-action.sx),Math.abs(action.ey-action.sy));
        ctx.restore();
      };
      drawOverlay();
    }else if(action.type.startsWith("crop-")){
      const mode=action.type.slice(5);
      if(mode==="rotate"){
        const a=Math.atan2(pt.y-H/2,pt.x-W/2)-Math.atan2(action.sy-H/2,action.sx-W/2);
        rotateCrop(action.startAngle+Math.atan2(Math.sin(a),Math.cos(a))*180/Math.PI);
        $("ps-angle").value=cropAngle;
      }else       if(mode==="move"){
        const st=action.start;
        cropRect={x:clamp(Math.round(st.x+pt.x-action.sx),0,W-st.w),y:clamp(Math.round(st.y+pt.y-action.sy),0,H-st.h),w:st.w,h:st.h};
      }else if(mode==="new"){
        let dx=pt.x-action.sx,dy=pt.y-action.sy;
        if(toolOpts.cropRatio!=="free"){const r=Number(toolOpts.cropRatio);dy=(Math.abs(dx)/r)*(dy<0?-1:1)}
        const x=clamp(Math.min(action.sx,action.sx+dx),0,W),y=clamp(Math.min(action.sy,action.sy+dy),0,H);
        const ex=clamp(Math.max(action.sx,action.sx+dx),0,W),ey=clamp(Math.max(action.sy,action.sy+dy),0,H);
        cropRect={x:Math.round(x),y:Math.round(y),w:Math.max(8,Math.round(ex-x)),h:Math.max(8,Math.round(ey-y))};
      }else if(e.altKey){
        const st=action.start,cx=st.x+st.w/2,cy=st.y+st.h/2;
        let w=/w|e/.test(mode)?Math.abs(pt.x-cx)*2:st.w,h=/s|n/.test(mode)?Math.abs(pt.y-cy)*2:st.h;
        const maxW=2*Math.min(cx,W-cx),maxH=2*Math.min(cy,H-cy);
        w=clamp(w,8,maxW);h=clamp(h,8,maxH);
        if(toolOpts.cropRatio!=="free"){
          const r=+toolOpts.cropRatio;w=Math.min(maxW,maxH*r,/w|e/.test(mode)?w:h*r);h=w/r;
        }
        cropRect={x:Math.round(cx-w/2),y:Math.round(cy-h/2),w:Math.round(w),h:Math.round(h)};
      }else{
        const st=action.start;
        let x1=st.x,y1=st.y,x2=st.x+st.w,y2=st.y+st.h;
        if(mode.includes("w"))x1=clamp(Math.round(pt.x),0,x2-8);
        if(mode.includes("e"))x2=clamp(Math.round(pt.x),x1+8,W);
        if(mode.includes("n"))y1=clamp(Math.round(pt.y),0,y2-8);
        if(mode.includes("s"))y2=clamp(Math.round(pt.y),y1+8,H);
        if(toolOpts.cropRatio!=="free"){
          const r=Number(toolOpts.cropRatio);
          if(mode==="n"||mode==="s"){const nw=Math.round((y2-y1)*r),cx=(x1+x2)/2;x1=clamp(Math.round(cx-nw/2),0,W-8);x2=clamp(x1+nw,x1+8,W)}
          else{const nh=Math.round((x2-x1)/r);if(mode.includes("n"))y1=clamp(y2-nh,0,y2-8);else y2=clamp(y1+nh,y1+8,H)}
        }
        cropRect={x:x1,y:y1,w:Math.max(8,x2-x1),h:Math.max(8,y2-y1)};
      }
      if($("ps-crop-w")){$("ps-crop-w").value=cropRect.w;$("ps-crop-h").value=cropRect.h}
      drawOverlay();
    }else if(action.type==="shape"){
      action.ex=pt.x;action.ey=pt.y;
      dragPreview=ctx=>drawShape(ctx,action.sx,action.sy,action.ex,action.ey);drawOverlay();
    }else if(action.type==="gradient"){
      action.ex=pt.x;action.ey=pt.y;
      dragPreview=(ctx,lw)=>{ctx.save();ctx.strokeStyle="#38bdf8";ctx.lineWidth=lw*1.5;ctx.beginPath();ctx.moveTo(action.sx,action.sy);ctx.lineTo(action.ex,action.ey);ctx.stroke();ctx.restore()};
      drawOverlay();
    }
  });

  function finishPointer(e){
    cancelLongPress();
    pointers.delete(e.pointerId);
    if(pointers.size<2)pinchState=null;
    if(!action)return;
    if(e.type==="pointercancel"&&cancelTextResize())return;
    const act=action;action=null;dragPreview=null;smartLines=[];
    if(act.type.startsWith("text-resize-")&&act.layer){if(act.dirty)changed("调整文本框");return}
    if(act.type==="text-select"||act.type.startsWith("text-resize-")){if(textEdit)textEdit.textarea.focus();return}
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
    if(["brush","eraser"].includes(act.type))lastStroke={ctx:act.drawCtx,x:act.lx,y:act.ly,tool:act.type};
    if(act.type==="brush"||act.type==="eraser")pushHistory(editingMask?"编辑蒙版":act.type==="eraser"?"橡皮擦":"画笔");
    else if(act.type==="clone")pushHistory("仿制图章");
    else if(act.type==="mosaic")pushHistory(toolOpts.mosaicMode==="blur"?"局部模糊":"局部马赛克");
    else if(act.type==="move"){
      if(act.items){
        moveItems(act.items,act.lastDx,act.lastDy,true);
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
      const isPoint=bw<14&&bh<14;
      drawOverlay();
      openTextEditor(x,y,isPoint?220:bw,isPoint?toolOpts.textSize*1.6:bh,null,isPoint?"point":"paragraph");
    }else if(act.type==="shape"){
      if(Math.hypot(act.ex-act.sx,act.ey-act.sy)>2){
        const shape=createLayer("形状 "+layerSeq,"transparent");
        withSelection(shape.ctx,c=>drawShape(c,act.sx,act.sy,act.ex,act.ey));
        insertLayer(shape);changed("新建形状图层");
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
      panX-=(e.deltaY||e.deltaX);applyView();
    }else{
      panY-=e.deltaY;panX-=e.deltaX;applyView();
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
    if(!cropRect||cropRect.w<4||cropRect.h<4){toast("请先拖动选择裁剪区域");return}
    const {x,y,w,h}=cropRect;
    const m=new DOMMatrix().translate(W/2-x,H/2-y).rotate(cropAngle).translate(-W/2,-H/2);
    reframe(Math.round(w),Math.round(h),m,!toolOpts.cropDelete,"裁剪画布",toolOpts.cropFill==="bg");
    toast("已裁剪为 "+W+" × "+H);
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
    c.filter=`blur(${r}px)`;c.drawImage(maskOf(selection),0,0);
    selection=maskSelection(out);
    if(selection?.mask)lastSelection=cloneCanvas(selection.mask);
    drawOverlay();updateSelFloat();pushHistory("羽化选区");toast(`已羽化 ${r} px`);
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
      c.filter=`brightness(${bri}%) contrast(${con}%) saturate(${sat}%) hue-rotate(${hue}deg) blur(${blur}px)`;
      c.drawImage(adjBackup,0,0);c.filter="none";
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
    else if(op==="rotR"||op==="rotL")m=m.translate(W/2,H/2).rotate(op==="rotR"?90:-90).translate(-W/2,-H/2);
    else{
      const s=op==="center"?1:Math.min(W/b.w,H/b.h);
      m=m.translate(Math.round((W-b.w*s)/2),Math.round((H-b.h*s)/2)).scale(s).translate(-b.x,-b.y);
    }
    for(const item of list.map(snapshot))mapLayer(item,m,!!item.b);
    changed("图层变换");
  }

  /* ---------- 文件导入 / 拖放 / 剪贴板粘贴 / 导出 ---------- */
  function loadImageFile(file,asNewDoc){
    commitTransform();commitTextEdit();
    if(file.name?.endsWith(".json")){
      file.text().then(txt=>{
        const proj=JSON.parse(txt);
        if(!proj?.W||!proj?.H||!Array.isArray(proj.layers))throw Error("无效工程");
        if(![proj.W,proj.H].every(n=>Number.isInteger(n)&&n>0&&n<=16384)||!proj.layers.length)throw Error("无效工程尺寸或图层");
        async function decode(url){
          if(!url)return null;
          if(!/^data:image\/png;base64,/.test(url))throw Error("仅支持内嵌 PNG 图层");
          const img=new Image();img.src=url;await img.decode();
          const c=makeCanvas(img.width,img.height);c.getContext("2d").drawImage(img,0,0);return c;
        }
        return Promise.all(proj.layers.map(async item=>{
          const b=item.backing;
          const backing=b?{x:b.x,y:b.y,canvas:await decode(b.canvas),mask:await decode(b.mask)}:null;
          const canvas=await decode(item.data),mask=await decode(item.mask);
          if(!item.isFolder&&(!canvas||canvas.width!==proj.W||canvas.height!==proj.H))throw Error("图层尺寸无效");
          if(item.adjustment)toneTable(item.adjustment);
          return {item,canvas,mask,backing};
        })).then(list=>{
          const loadedLayers=[];
          W=proj.W;H=proj.H;
          const ids=new Map(list.map(({item})=>[item.id,layerSeq++]));
          for(const {item,canvas,mask,backing} of list){
            const l=createLayer(item.name,"transparent",{...extraState(item),backing,isFolder:!!item.isFolder,
              folderId:item.folderId?ids.get(item.folderId)||0:0,folded:!!item.folded,
              visible:item.visible!==false,opacity:item.opacity??100,blend:item.blend||"source-over",fx:cloneFX(item.fx),textData:item.textData?migrateTextData(item.textData):null});
            if(item.id)l.id=ids.get(item.id);
            if(canvas){l.canvas=canvas;l.ctx=canvas.getContext("2d")}
            l.mask=mask;l.maskCtx=mask?.getContext("2d");loadedLayers.push(l);
          }
          recordRecentFile(file.name);
          openNewDocTab({name:file.name,w:proj.W,h:proj.H,initLayers:loadedLayers});
          const loadedSet=new Set(allFonts().map(f=>f.family));
          const missing=[...new Set(layers.flatMap(l=>l.textData?.fontDeps||[]).filter(f=>f&&!loadedSet.has(f)))];
          setTool("move");
          if(missing.length)toast(`缺少字体：${missing.join("、")}，可点击「+字体」导入本地字体恢复`);
        });
      }).catch(err=>toast("打开失败："+err.message));
      return;
    }
    const url=URL.createObjectURL(file),img=new Image();
    img.onload=()=>{
      URL.revokeObjectURL(url);
      const nm=(file.name||"粘贴图片").replace(/\.[^.]+$/,"");
      if(asNewDoc||!docs.length){
        const nw=clamp(img.naturalWidth,16,8192),nh=clamp(img.naturalHeight,16,8192);
        W=nw;H=nh;
        const l=createLayer(nm,"transparent");l.ctx.drawImage(img,0,0,nw,nh);
        recordRecentFile(file.name||"图片.png");
        openNewDocTab({name:file.name||"图片.png",w:nw,h:nh,initLayers:[l]});
        setTool("move");
      }else{
        const l=createLayer(nm,"transparent");
        const s=Math.min(1,W/img.naturalWidth,H/img.naturalHeight),dw=Math.round(img.naturalWidth*s),dh=Math.round(img.naturalHeight*s);
        l.ctx.drawImage(img,Math.round((W-dw)/2),Math.round((H-dh)/2),dw,dh);
        insertLayer(l);
        render();renderLayerList();syncFXQuickPane();pushHistory("置入图层");
      }
      toast("已载入 "+nm);
    };
    img.onerror=()=>{URL.revokeObjectURL(url);toast("无法读取该图片")};
    img.src=url;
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
  $("ps-snap-btn").onclick=()=>{snapEnabled=!snapEnabled;$("ps-snap-btn").classList.toggle("is-on",snapEnabled);toast(snapEnabled?"已开启智能吸附与参考线对齐":"已关闭吸附")};
  $("ps-ruler-btn").onclick=()=>{showRulers=!showRulers;$("ps-ruler-btn").classList.toggle("is-on",showRulers);canvasArea.classList.toggle("no-rulers",!showRulers);drawRulers()};
  $("ps-clear-guides-btn").onclick=()=>{guides=[];drawOverlay();toast("已清除所有手动参考线")};
  $("ps-open-btn").onclick=()=>$("ps-file-open").click();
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
  let editGradStops=[],gradApplyCallback=null;
  function renderGradDialog(){
    const grid=$("ps-grad-grid"),prev=$("ps-grad-preview-lg"),list=$("ps-grad-stops");
    const presets=allGradPresets();
    grid.innerHTML="";
    presets.forEach((p,idx)=>{
      const tile=document.createElement("div");
      tile.className="ps-grad-tile"+(!gradApplyCallback&&!activeGradStops&&toolOpts.gradPresetIdx===idx?" is-active":"");
      tile.title=p.name;
      tile.style.background=gradCss(resolveGradStops(p),false);
      tile.onclick=()=>{
        if(!gradApplyCallback){toolOpts.gradPresetIdx=idx;activeGradStops=null}
        editGradStops=resolveGradStops(p);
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
    prev.style.background=gradCss(editGradStops,gradApplyCallback?false:toolOpts.gradReverse);
    list.innerHTML="";
    editGradStops.forEach((s,i)=>{
      const row=document.createElement("div");row.className="ps-grad-stop-row";
      row.innerHTML=`<input type="color" value="${s.color}" aria-label="色标颜色">
        <input type="range" min="0" max="100" value="${s.pos}" title="位置"><output>${s.pos}%</output>
        <input type="range" min="0" max="100" value="${s.op}" title="不透明度"><output>${s.op}%</output>
        <button type="button" class="ps-btn icon-only" style="width:24px;height:24px;font-size:11px" title="删除色标"${editGradStops.length<=2?" disabled":""}>✕</button>`;
      const [cInp,pInp,oInp]=row.querySelectorAll("input");
      const [pOut,oOut]=row.querySelectorAll("output");
      const updPrev=()=>{prev.style.background=gradCss(editGradStops,gradApplyCallback?false:toolOpts.gradReverse)};
      cInp.oninput=()=>{s.color=cInp.value;updPrev()};
      pInp.oninput=()=>{s.pos=Number(pInp.value);pOut.textContent=s.pos+"%";updPrev()};
      oInp.oninput=()=>{s.op=Number(oInp.value);oOut.textContent=s.op+"%";updPrev()};
      row.querySelector("button").onclick=()=>{if(editGradStops.length>2){editGradStops.splice(i,1);renderGradDialog()}};
      list.append(row);
    });
  }
  function openGradDialog(opts){
    if(opts&&typeof opts.onApply==="function"){
      gradApplyCallback=opts.onApply;
      editGradStops=(opts.stops||getActiveGradStops()).map(s=>({...s}));
    }else{
      gradApplyCallback=null;
      editGradStops=getActiveGradStops().map(s=>({...s}));
    }
    $("ps-grad-preset-name").value="";
    renderGradDialog();
    gradDlg.showModal();
  }
  gradDlg.addEventListener("close",()=>{gradApplyCallback=null});
  $("ps-grad-add-stop").onclick=()=>{
    editGradStops.push({pos:50,color:fgColor,op:100});
    editGradStops.sort((a,b)=>a.pos-b.pos);
    renderGradDialog();
  };
  $("ps-grad-save-preset").onclick=()=>{
    const name=($("ps-grad-preset-name").value||"自定义渐变 "+(customGrads.length+1)).trim();
    customGrads.push({name,stops:editGradStops.map(s=>({...s}))});
    try{localStorage.setItem(GRAD_KEY,JSON.stringify(customGrads))}catch{}
    if(!gradApplyCallback){toolOpts.gradPresetIdx=allGradPresets().length-1;activeGradStops=null}
    renderGradDialog();renderToolOpts();toast("已保存预设："+name);
  };
  $("ps-grad-ok").onclick=()=>{
    const stops=editGradStops.map(s=>({...s}));
    const cb=gradApplyCallback;
    gradApplyCallback=null;
    gradDlg.close();
    if(cb)cb(stops);
    else{activeGradStops=stops;renderToolOpts()}
  };

  /* ---------- 专业分类新建文档弹窗（仿 PS a354cb82） ---------- */
  const NEW_SAVED_KEY="ps-new-presets-v1",NEW_RECENT_KEY="ps-new-recent-v1";
  const NEW_PRESETS={
    photo:[
      {name:"默认 Photoshop 大小",w:1600,h:1200,unit:"px",ppi:300},
      {name:"横向 7 × 5 英寸",w:7,h:5,unit:"in",ppi:300},
      {name:"纵向 4 × 6 英寸",w:4,h:6,unit:"in",ppi:300},
      {name:"立绘海报 1350 × 1890",w:1350,h:1890,unit:"px",ppi:300}
    ],
    print:[
      {name:"A4",w:210,h:297,unit:"mm",ppi:300},
      {name:"A5",w:148,h:210,unit:"mm",ppi:300},
      {name:"A3",w:297,h:420,unit:"mm",ppi:300},
      {name:"Letter 信纸",w:8.5,h:11,unit:"in",ppi:300}
    ],
    art:[
      {name:"1000 像素网格",w:1000,h:1000,unit:"px",ppi:300},
      {name:"2048 方形插画",w:2048,h:2048,unit:"px",ppi:300},
      {name:"2560 × 1440 壁纸",w:2560,h:1440,unit:"px",ppi:300},
      {name:"明信片 10 × 15 cm",w:10,h:15,unit:"cm",ppi:300}
    ],
    web:[
      {name:"Web 常规 1366 × 768",w:1366,h:768,unit:"px",ppi:72},
      {name:"Web 大 1920 × 1080",w:1920,h:1080,unit:"px",ppi:72},
      {name:"1280 × 720 封面",w:1280,h:720,unit:"px",ppi:72},
      {name:"1080 × 1080 社交方图",w:1080,h:1080,unit:"px",ppi:72}
    ],
    mobile:[
      {name:"iPhone 竖屏",w:1170,h:2532,unit:"px",ppi:326},
      {name:"手机壁纸 1080 × 1920",w:1080,h:1920,unit:"px",ppi:300},
      {name:"iPad Pro 11\"",w:1668,h:2388,unit:"px",ppi:264},
      {name:"小红书 3:4",w:1242,h:1660,unit:"px",ppi:72}
    ],
    video:[
      {name:"HDTV 1080p",w:1920,h:1080,unit:"px",ppi:72},
      {name:"HDV / HDTV 720p",w:1280,h:720,unit:"px",ppi:72},
      {name:"4K UHD 2160p",w:3840,h:2160,unit:"px",ppi:72},
      {name:"短视频 9:16",w:1080,h:1920,unit:"px",ppi:72}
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
  for(const id of ["ps-new-w","ps-new-h","ps-new-unit","ps-new-ppi"])$(id).oninput=$(id).onchange=updateNewPxRead;
  $("ps-new-bg").onchange=()=>{$("ps-new-bg-color").hidden=$("ps-new-bg").value!=="custom"};
  $("ps-new-orient-v").onclick=()=>{const w=Number($("ps-new-w").value),h=Number($("ps-new-h").value);if(w>h){$("ps-new-w").value=h;$("ps-new-h").value=w;updateNewPxRead()}};
  $("ps-new-orient-h").onclick=()=>{const w=Number($("ps-new-w").value),h=Number($("ps-new-h").value);if(h>w){$("ps-new-w").value=h;$("ps-new-h").value=w;updateNewPxRead()}};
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
    const z=st.zoomMode==="fit"?Math.min((pw-24)/outA.width,(ph-24)/outA.height,1):Number(st.zoomMode)||1;
    const tf=`translate3d(${Math.round(st.panX)}px,${Math.round(st.panY)}px,0) scale(${z})`;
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
      {label:"新建…",kbd:"Ctrl+N",run:openNewDialog},
      {label:"打开…",kbd:"Ctrl+O",run:()=>$("ps-file-open").click()},
      {label:"最近打开文件",children:recentFiles.length?recentFiles.map(n=>({label:n,run:()=>{toast(`浏览器安全限制无法自动读取路径，请重新选择「${n}」`);$("ps-file-open").click()}})):[{label:"(暂无记录)",disabled:true}]},
      "---",
      {label:"置入嵌入对象…",run:()=>$("ps-file-place").click()},
      {label:"关闭文档",run:()=>closeDoc(activeDocId)},
      "---",
      {label:"导出",children:[
        {label:"快速导出为 PNG",run:()=>quickExportPNG("doc")},
        {label:"导出为…",kbd:"Ctrl+Shift+Alt+W",run:()=>openExportAsDialog("doc")},
        "---",
        {label:"保存可编辑工程 (.json)",run:()=>{$("ps-export-fmt").value="project";$("ps-export-qual-wrap").hidden=true;expDlg.showModal()}}
      ]}
    ];
    if(key==="edit")return [
      {label:"撤销",kbd:"Ctrl+Z",disabled:histIdx<=0,run:undoStep},
      {label:"重做",kbd:"Ctrl+Y",disabled:histIdx>=history.length-1,run:()=>restoreHistory(histIdx+1)},
      "---",
      {label:"剪切",kbd:"Ctrl+X",disabled:!canEdit,run:cutSelectionToClip},
      {label:"拷贝",kbd:"Ctrl+C",disabled:!canEdit,run:()=>copySelectionToClip(false)},
      {label:"合并拷贝",kbd:"Ctrl+Shift+C",run:()=>copySelectionToClip(true)},
      {label:"粘贴",kbd:"Ctrl+V",disabled:!appClip,run:pasteFromAppClip},
      "---",
      {label:"填充…",kbd:"Shift+F5",disabled:!canEdit,run:openFillDialog},
      {label:"描边…",disabled:!canEdit||!hasSel,run:openStrokeDialog},
      {label:"自由变换",kbd:"Ctrl+T",disabled:!canEdit,run:startTransform},
      {label:"变换",children:[
        {label:"水平翻转",run:()=>transformLayer("flipH")},
        {label:"垂直翻转",run:()=>transformLayer("flipV")},
        {label:"顺时针 90°",run:()=>transformLayer("rotR")},
        {label:"逆时针 90°",run:()=>transformLayer("rotL")}
      ]}
    ];
    if(key==="image")return [
      {label:"调整",children:[
        {label:"色阶…",kbd:"Ctrl+L",run:()=>toneDialog("levels")},
        {label:"曲线…",kbd:"Ctrl+M",run:()=>toneDialog("curves")},
        {label:"黑白去色",run:()=>applyFilter("grayscale")},
        {label:"反相",run:()=>applyFilter("invert")}
      ]},
      "---",
      {label:"图像大小 / 画布大小…",run:()=>showSidePane("history")},
      {label:"裁剪",disabled:!cropRect,run:applyCrop},
      {label:"显示全部",disabled:!layers.some(x=>x.backing),run:revealAll}
    ];
    if(key==="layer")return [
      {label:"新建图层",kbd:"Ctrl+Shift+N",run:()=>$("ps-layer-add").click()},
      {label:"新建图层组",run:()=>$("ps-layer-folder").click()},
      {label:"通过拷贝的图层",kbd:"Ctrl+J",run:layerViaCopy},
      {label:"通过剪切的图层",kbd:"Ctrl+Shift+J",disabled:!hasSel||!canEdit,run:layerViaCut},
      "---",
      {label:"图层样式…",disabled:!canEdit,run:()=>openStyleDialog(l)},
      {label:"新建调整图层",children:[
        {label:"色阶…",run:()=>toneDialog("levels")},
        {label:"曲线…",run:()=>toneDialog("curves")}
      ]},
      {label:l?.clipped?"释放剪贴蒙版":"创建剪贴蒙版",kbd:"Ctrl+Alt+G",disabled:!l||l.isFolder,run:toggleClip},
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
      {label:"变换选区",disabled:!hasSel,run:startTransformSelection},
      "---",
      {label:"存储选区…",disabled:!hasSel,run:saveSelectionPrompt},
      {label:"载入选区…",disabled:!savedSelections.size,run:loadSelectionPrompt}
    ];
    if(key==="filter")return [
      {label:lastFilter?`上次滤镜 (${lastFilter})`:"上次滤镜操作",disabled:!lastFilter||!canEdit,run:()=>lastFilter&&applyFilter(lastFilter)},
      "---",
      {label:"清晰锐化",disabled:!canEdit,run:()=>applyFilter("sharpen")},
      {label:"全层马赛克",disabled:!canEdit,run:()=>applyFilter("pixelate")},
      {label:"暗角氛围",disabled:!canEdit,run:()=>applyFilter("vignette")},
      {label:"复古怀旧",disabled:!canEdit,run:()=>applyFilter("sepia")},
      {label:"一键去白底",disabled:!canEdit,run:()=>applyFilter("autowhite")}
    ];
    if(key==="view")return [
      {label:"放大",kbd:"Ctrl++",run:()=>setZoom(zoom*1.25)},
      {label:"缩小",kbd:"Ctrl+-",run:()=>setZoom(zoom/1.25)},
      {label:"按屏幕大小缩放",kbd:"Ctrl+0",run:fitView},
      {label:"100% 实际像素",kbd:"Ctrl+1",run:()=>setZoom(1)},
      "---",
      {label:"标尺",kbd:"Ctrl+R",checked:showRulers,run:()=>$("ps-ruler-btn").click()},
      {label:"对齐吸附",checked:snapEnabled,run:()=>$("ps-snap-btn").click()},
      {label:"显示参考线",kbd:"Ctrl+;",checked:showGuides,run:()=>{showGuides=!showGuides;drawOverlay()}},
      {label:"清除参考线",disabled:!guides.length,run:()=>$("ps-clear-guides-btn").click()}
    ];
    if(key==="window")return [
      {label:"图层面板",run:()=>{app.classList.remove("is-immersive");showSidePane("layers")}},
      {label:"样式 FX 面板",run:()=>{app.classList.remove("is-immersive");showSidePane("fx")}},
      {label:"调色与滤镜面板",run:()=>{app.classList.remove("is-immersive");showSidePane("adjust")}},
      {label:"历史与画布面板",run:()=>{app.classList.remove("is-immersive");showSidePane("history")}},
      "---",
      {label:"隐藏/显示面板（沉浸）",kbd:"Tab",checked:app.classList.contains("is-immersive"),run:toggleImmersive}
    ];
    return [
      {label:"常用快捷键提示",run:()=>toast("V移动 · M选框 · C裁剪 · B画笔 · T文字 · Ctrl+T变换 · Shift+F5填充 · Tab沉浸")}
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
    $("ps-immerse-btn")?.classList.toggle("is-on",on);
    requestAnimationFrame(()=>{drawRulers();syncScrollbars();updateSelFloat()});
  }
  if(menubarEl){
    $("ps-immerse-btn").onclick=toggleImmersive;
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

  $("ps-export-btn").onclick=()=>{commitTransform();commitTextEdit();expDlg.showModal()};
  $("ps-export-fmt").onchange=e=>{$("ps-export-qual-wrap").hidden=e.target.value==="image/png"||e.target.value==="project"};
  $("ps-export-qual").oninput=e=>{$("ps-export-qual-val").textContent=e.target.value+"%"};
  $("ps-export-confirm").onclick=()=>{
    const name=($("ps-export-name").value||"pugua-ps-artwork").trim(),fmt=$("ps-export-fmt").value;
    if(fmt==="project"){
      const proj={W,H,layers:layers.map(l=>({...extraState(l),id:l.id,folded:l.folded,folderId:l.folderId,backing:l.backing?{x:l.backing.x,y:l.backing.y,canvas:l.backing.canvas.toDataURL(),mask:l.backing.mask?.toDataURL()}:null,name:l.name,isFolder:l.isFolder,visible:l.visible,opacity:l.opacity,blend:l.blend,fx:l.fx,textData:l.textData,data:l.isFolder?"":l.canvas.toDataURL("image/png"),mask:l.mask?l.mask.toDataURL("image/png"):""}))};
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
  // 调整层只处理下方已合成的 RGB，保留原始像素与透明度。
  function toneTable(a){
    const lut=new Uint8ClampedArray(256);
    if(a.kind==="levels"){
      for(let n=0;n<256;n++){
        const f=clamp((n-a.black)/(a.white-a.black),0,1)**(1/a.gamma);
        lut[n]=a.low+(a.high-a.low)*f;
      }
    }else{
      const points=a.points;
      if(a.kind!=="curves"||!Array.isArray(points)||points.length<2||points.length>256||
        points.some((p,i)=>!Array.isArray(p)||p.length!==2||p.some(v=>!Number.isInteger(v)||v<0||v>255)||i&&points[i-1][0]>=p[0])||
        points[0][0]!==0||points.at(-1)[0]!==255)throw Error("无效曲线");
      for(let i=1;i<points.length;i++){
        const [x0,y0]=points[i-1],[x,y]=points[i];
        for(let n=x0;n<=x;n++)lut[n]=y0+(y-y0)*(n-x0)/(x-x0);
      }
    }
    return lut;
  }
  function applyTone(l,opacity,base){
    const lut=toneTable(l.adjustment),image=dctx.getImageData(0,0,W,H),d=image.data;
    const masks=[l.maskCtx,base?.ctx,base?.maskCtx].filter(Boolean).map(ctx=>ctx.getImageData(0,0,W,H).data);
    const amount=opacity*(l.fx.fillOpacity??100)/100;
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
    const old=layers.filter(chosen),prev=existing?.adjustment,wasMask=editingMask,oldActive=activeLayer();
    old.splice(old.indexOf(oldActive),1);old.push(oldActive);
    const name=kind==="levels"?"色阶":"曲线",l=existing||createLayer(name,"transparent");
    if(!existing){
      insertLayer(l);
      if(selection){l.mask=cloneCanvas(maskOf(selection));l.maskCtx=l.mask.getContext("2d")}
    }
    const initial=()=>kind==="levels"?{kind,black:0,white:255,gamma:1,low:0,high:255}:{kind,points:[[0,0],[255,255]]};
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
      }else{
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
    ["色阶…    Ctrl+L",()=>toneDialog("levels")],["曲线…    Ctrl+M",()=>toneDialog("curves")]
  ]);
  $("ps-layer-folder").onclick=()=>{
    const f=createLayer("组 "+layers.length,"transparent",{isFolder:true});
    const list=multi.size?layers.filter(l=>chosen(l)&&!l.isFolder):[];
    const anchor=parent(activeLayer())||activeLayer();
    const index=layers.slice(0,layers.indexOf(anchor)+1).filter(l=>!list.includes(l)).length;
    layers=layers.filter(l=>!list.includes(l));
    for(const l of list)l.folderId=f.id;
    layers.splice(index,0,...list,f);focusLayers([f]);changed("新建图层组");
  };
  $("ps-layer-add").onclick=()=>{
    const l=createLayer("图层 "+(layers.length+1),"transparent");
    insertLayer(l);changed("新建图层");
  };
  $("ps-layer-dup").onclick=()=>{copyLayers();changed("复制图层")};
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
    const remove=new Set([...layers.filter(chosen),...targets()]);
    if(remove.size===layers.length){toast("至少保留一个图层");return}
    layers=layers.filter(l=>!remove.has(l));focusLayers([layers[Math.min(activeIdx,layers.length-1)]]);changed("删除图层");
  };

  for(const b of app.querySelectorAll("[data-filter]"))b.onclick=()=>applyFilter(b.dataset.filter);
  for(const b of app.querySelectorAll("[data-xform]"))b.onclick=()=>transformLayer(b.dataset.xform);
  $("ps-resize-canvas").onclick=()=>resizeDocument($("ps-resize-w").value,$("ps-resize-h").value,false);
  $("ps-resize-image").onclick=()=>resizeDocument($("ps-resize-w").value,$("ps-resize-h").value,true);
  $("ps-sel-all").onclick=()=>{combineSelection({kind:"rect",x:0,y:0,w:W,h:H},null,"replace")};
  $("ps-sel-invert").onclick=invertSelection;
  $("ps-sel-clear").onclick=()=>clearSelection(true);
  $("ps-flatten-btn").onclick=flattenImage;

  function showSidePane(name){
    for(const t of sideEl.querySelectorAll(".ps-side-tabs button"))t.setAttribute("aria-selected",String(t.dataset.pane===name));
    for(const p of sideEl.querySelectorAll(".ps-side-pane"))p.hidden=p.id!=="ps-pane-"+name;
  }
  sideEl.querySelector(".ps-side-tabs").addEventListener("click",e=>{const b=e.target.closest("button[data-pane]");if(b)showSidePane(b.dataset.pane)});
  $("ps-mobile-nav").addEventListener("click",e=>{
    const b=e.target.closest("button[data-mpane]");if(!b)return;
    const mp=b.dataset.mpane;
    for(const btn of $("ps-mobile-nav").querySelectorAll("button"))btn.setAttribute("aria-pressed",String(btn===b));
    if(mp==="canvas-only")sideEl.classList.remove("is-open");
    else{
      showSidePane(mp);sideEl.classList.add("is-open");
      toggleDock("palette",false);toggleDock("prop",mp==="layers"&&!properties.hidden);sideEl.scrollTop=0;
    }
  });

  // 修饰键实时高亮顶部选区 4 模式图标
  function syncSelModeTemp(e){
    if(!["select","lasso","wand"].includes(tool)||action)return;
    const temp=(e.shiftKey&&e.altKey)?"intersect":e.shiftKey?"add":e.altKey?"subtract":null;
    for(const b of optsBar.querySelectorAll("[data-selmode]"))b.classList.toggle("is-temp",!!temp&&b.dataset.selmode===temp);
  }
  function clearSelModeTemp(){
    for(const b of optsBar.querySelectorAll("[data-selmode]"))b.classList.remove("is-temp");
  }
  // 键盘快捷键（完整 PS 键位：Ctrl+±缩放，Ctrl+0适合，Ctrl+T/Alt+T自由变换，Shift+F5填充）
  document.addEventListener("keydown",e=>{
    syncSelModeTemp(e);
    if(e.key==="Escape"&&cancelTextResize()){e.preventDefault();return}
    if(fillPickMode&&e.key==="Escape"){fillPickMode=false;canvasArea.style.cursor="";fillDlg.showModal();return}
    if($("ps-tone").open||e.target.closest("input,textarea,select")||newDlg.open||expDlg.open||expAsDlg.open||styleDlg.open||gradDlg.open||fillDlg.open||strokeDlg.open)return;
    const k=e.key.toLowerCase();
    if(openMenuKey&&k==="escape"){closeMenus();return}
    if(!menu.hidden&&k==="escape"){menu.hidden=true;return}
    if(e.key==="Tab"&&!textEdit){e.preventDefault();toggleImmersive();return}
    const ctrl=e.ctrlKey||e.metaKey;
    if(ctrl&&!e.shiftKey&&k==="n"){e.preventDefault();openNewDialog();return}
    if(ctrl&&!e.shiftKey&&k==="o"){e.preventDefault();$("ps-file-open").click();return}
    if(!docs.length)return;
    if(ctrl&&e.shiftKey&&e.altKey&&k==="w"){e.preventDefault();openExportAsDialog("doc");return}
    if(ctrl&&e.shiftKey&&k==="n"){e.preventDefault();$("ps-layer-add").click();return}
    if(ctrl&&e.shiftKey&&k==="e"){e.preventDefault();mergeVisibleLayers();return}
    if(ctrl&&k==="e"){e.preventDefault();$("ps-layer-merge").click();return}
    if(e.shiftKey&&e.key==="F5"){e.preventDefault();openFillDialog();return}
    if(ctrl&&e.altKey&&k==="g"){e.preventDefault();toggleClip();return}
    if(ctrl&&["l","m"].includes(k)){e.preventDefault();toneDialog(k==="l"?"levels":"curves");return}
    if((ctrl||e.altKey)&&["delete","backspace"].includes(k)){e.preventDefault();clearSelModeTemp();fillColor(e.altKey?fgColor:bgColor);return}
    if(polygon&&k==="enter"){e.preventDefault();finishPolygon();return}
    if(polygon&&k==="escape"){polygon=null;dragPreview=null;drawOverlay();return}
    if(tool==="crop"&&k==="escape"){setTool("move");return}
    if(e.code==="Space"){spaceDown=true;if(!action)canvasArea.style.cursor=ctrl?(e.altKey?"zoom-out":"zoom-in"):"grab";e.preventDefault();return}
    if(ctrl&&(e.key==="="||e.key==="+"||e.code==="NumpadAdd")){e.preventDefault();setZoom(zoom*1.25);return}
    if(ctrl&&(e.key==="-"||e.key==="_"||e.code==="NumpadSubtract")){e.preventDefault();setZoom(zoom/1.25);return}
    if(ctrl&&e.key==="0"){e.preventDefault();fitView();return}
    if(ctrl&&e.key==="1"){e.preventDefault();setZoom(1);return}
    if(ctrl&&k==="r"){e.preventDefault();$("ps-ruler-btn").click();return}
    if(ctrl&&e.key===";"){e.preventDefault();showGuides=!showGuides;drawOverlay();toast(showGuides?"已显示参考线":"已隐藏参考线");return}
    if((ctrl||e.altKey)&&k==="t"){e.preventDefault();startTransform();return}
    if(ctrl&&e.shiftKey&&k==="j"){e.preventDefault();layerViaCut();return}
    if(ctrl&&k==="j"){e.preventDefault();layerViaCopy();return}
    if(ctrl&&e.shiftKey&&k==="c"){e.preventDefault();copySelectionToClip(true);return}
    if(ctrl&&k==="c"){e.preventDefault();copySelectionToClip(false);return}
    if(ctrl&&k==="x"){e.preventDefault();cutSelectionToClip();return}
    if(ctrl&&k==="v"&&appClip){e.preventDefault();pasteFromAppClip();return}
    if(ctrl&&k==="z"){e.preventDefault();if(e.shiftKey)restoreHistory(histIdx+1);else undoStep();return}
    if(ctrl&&k==="y"){e.preventDefault();restoreHistory(histIdx+1);return}
    if(ctrl&&k==="a"){e.preventDefault();combineSelection({kind:"rect",x:0,y:0,w:W,h:H},null,"replace");return}
    if(ctrl&&e.shiftKey&&k==="d"){e.preventDefault();reselectLast();return}
    if(ctrl&&k==="d"){e.preventDefault();clearSelection(true);return}
    if(ctrl&&e.shiftKey&&k==="i"){e.preventDefault();invertSelection();return}
    if(e.key==="Delete"||e.key==="Backspace"){if(selection){e.preventDefault();clearSelectionPixels()}return}
    if(e.key==="Enter"){if(xform){e.preventDefault();commitTransform();return}if(tool==="crop"&&cropRect){e.preventDefault();applyCrop();return}}
    if(e.key==="Escape"){if(xform){cancelTransform();return}if(textEdit){cancelTextEdit();return}if(cropRect){cropRect=null;drawOverlay();return}return}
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
    if(e.shiftKey&&!ctrl&&!e.altKey&&k==="m"){
      e.preventDefault();toolOpts.selShape=toolOpts.selShape==="rect"?"ellipse":"rect";setTool("select");return;
    }
    if(ctrl||e.altKey)return;
    const map={v:"move",m:"select",l:"lasso",w:"wand",c:"crop",b:"brush",e:"eraser",s:"clone",r:"mosaic",g:"fill",k:"gradient",u:"shape",t:"text",i:"eyedropper",h:"hand",z:"zoom"};
    if(map[k]){e.preventDefault();setTool(map[k]);return}
    if(k==="x"){[fgColor,bgColor]=[bgColor,fgColor];syncSwatches()}
    else if(k==="d"){fgColor="#000000";bgColor="#ffffff";syncSwatches()}
    else if(k==="0")fitView();
    else if(k==="="||k==="+")setZoom(zoom*1.25);
    else if(k==="-")setZoom(zoom/1.25);
    else if(k==="["&&(tool==="brush"||tool==="eraser")){const p=tool==="brush"?"brushSize":"eraserSize";toolOpts[p]=clamp(toolOpts[p]-4,1,200);renderToolOpts()}
    else if(k==="]"&&(tool==="brush"||tool==="eraser")){const p=tool==="brush"?"brushSize":"eraserSize";toolOpts[p]=clamp(toolOpts[p]+4,1,200);renderToolOpts()}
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
  function toggleDock(id,open){
    const body=$("ps-"+id+"-body");body.hidden=open===undefined?!body.hidden:!open;
    $("ps-"+id+"-toggle").setAttribute("aria-expanded",String(!body.hidden));
    if(id==="prop")$("ps-prop-toggle").textContent=body.hidden?"▸ 展开属性":"▾ 文字属性";
  }
  $("ps-palette-toggle").onclick=()=>toggleDock("palette");
  $("ps-prop-toggle").onclick=()=>{
    toggleDock("prop");
    if(matchMedia("(max-width:900px)").matches)toggleDock("palette",false);
  };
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
    properties.hidden=!docs.length||!t||editingMask;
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
      el.disabled=!!l.lockPos||!!xform;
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
  }
  function applyProperty(k,v){
    if(xform)commitTransform();
    const l=activeLayer(),t=textEdit?.td||l?.textData;
    if(!t||editingMask)return;
    if(textEdit){applyStyleToTextEdit({[k]:v});return}
    if(k==="leading"||k==="align")t[k]=v;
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
  syncEmptyState();
  setTool("brush");
  renderDocTabs();
  renderLayerList();
  window.addEventListener("resize",()=>{if(docs.length)fitView()});
})();
