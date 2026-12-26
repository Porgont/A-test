/* Pen workspace. Tool state is read back from the editor after every
   operation so keyboard shortcuts, undo, and gestures stay in sync. */
function createPsDrawTools(ui,api,prefs){
  const {root,app,on,save}=ui;
  const icons={
    auto:"M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2M12 6a6 6 0 1 1 0 12 6 6 0 1 1 0-12Z",
    freehand:"M4 15 16 3l4 4L8 19l-6 2zM12 18q5 0 6-4t2 0q-1 6-6 7",
    rect:"M3 5h18v14H3Z",ellipse:"M21 12a9 7 0 1 1-18 0 9 7 0 1 1 18 0Z",
    add:"M3 4h18v16H3zM8 12h8m-4-4v8",subtract:"M3 4h18v16H3zM8 12h8",
    invert:"M4 4h16v16H4zM4 20 20 4M5 13l8-8M5 9l4-4",
    copyLayer:"M3 9h12v12H3zM9 6V3h12v12h-3",
    feather:"M12 2v1m0 18v1M2 12h1m18 0h1M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
    masks:"M12 21 3 12C-2 5 7 0 12 6c5-6 14-1 9 6Z",
    fill:"M4 2l7 7M9 4l8 8-7 7a2 2 0 0 1-3 0l-5-5a2 2 0 0 1 0-3zM3 12h13m4 2c-2 3-3 6 0 6s2-3 0-6Z",
    clear:"m20 3-8 8 2 2 8-8zM10 10l5 5-6 6H2l4-7zM6 20l3-4",
    free:"M3 4h18v16H3zM4 16 15 5m-6 0h6v6",
    uniform:"M3 4h18v16H3zM7 8h10v8H7z",
    distort:"m3 4 16 2 2 14L3 18zM8 5l1 14M14 6l2 13",
    warp:"M3 5q4-3 9 0t9 0v14q-4 3-9 0t-9 0zM3 12q4-3 9 0t9 0M12 5v14",
    align:"m13 2-9 12h7l-1 8 10-13h-8z",
    flipH:"M12 2v20M9 7 2 17h7zm6 0 7 10h-7z",
    flipV:"M2 12h20M7 9l10-7v7zm0 6 10 7v-7z",
    rotate:"M4 8a9 9 0 0 1 15 0M4 3v5h5m0 7 6-6 6 6-6 6z",
    fit:"M3 8V3h5m8 0h5v5m0 8v5h-5m-8 0H3v-5m4-9h10v10H7z",
    interpolation:"M3 3h18v18H3zM3 9h18M3 15h18M9 3v18M15 3v18M4 6h4m2 6h4m2 6h4",
    reset:"M4 10a8 8 0 1 1 1 7M4 4v6h6",cancel:"M5 5l14 14M5 19 19 5",done:"m4 12 5 5 11-11",
    trash:"M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15m-8 3v9m4-9v9",
    plus:"M4 12h16M12 4v16"
  };
  const pic=k=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+icons[k]+'"/></svg>';
  const dock=document.createElement("div");
  dock.id="ps-draw-ops";dock.hidden=true;root.append(dock);
  const tabs={selection:[["auto","自动"],["freehand","手绘"],["rect","矩形"],["ellipse","椭圆"]],
    transform:[["free","自由变换"],["uniform","等比"],["distort","扭曲"],["warp","弯曲"]]};
  const commands={selection:[["add","添加"],["subtract","移除"],["invert","反转"],["copyLayer","拷贝并粘贴"],["feather","羽化"],["masks","存储并加载"],["fill","颜色填充"],["clear","清除"]],
    transform:[["align","对齐"],["flipH","水平翻转"],["flipV","垂直翻转"],["rotate","旋转 45°"],["fit","符合画布"],["interpolation","双线性"],["reset","重置"]]};
  const button=([k,label])=>'<button type="button" data-op="'+k+'" title="'+label+'" aria-label="'+label+'">'+pic(k)+'<span>'+label+'</span></button>';
  const bars={};
  dock.innerHTML='<div class="draw-tool-pop" hidden></div>'+Object.keys(tabs).map(key=>
    '<div role="toolbar" class="draw-op-bar" data-ops="'+key+'"><div class="draw-op-top">'+
    (key==="transform"?button(["cancel","取消变换"]):"")+
    '<div class="draw-op-tabs">'+tabs[key].map(button).join("")+'</div>'+
    (key==="transform"?button(["done","确认变换"]):"")+'</div>'+
    '<div class="draw-op-actions">'+commands[key].map(button).join("")+'</div></div>').join("");
  for(const k of Object.keys(tabs))bars[k]=dock.querySelector('[data-ops="'+k+'"]');
  const op=k=>dock.querySelector('[data-op="'+k+'"]'),pop=dock.firstElementChild;
  const selectTool=s=>["wand","select","lasso"].includes(s.tool);
  const geometry=()=>on()&&(!!api.state().transform||selectTool(api.state()));
  const t=(a,b)=>document.documentElement.lang==="en"?b:a;
  // These canvas controls share Chinese labels with unrelated menu entries.
  function tabNames(){
    const names={auto:"Auto",free:"Freeform",warp:"Warp",rect:"Rectangle",ellipse:"Ellipse",uniform:"Uniform",freehand:"Freehand",distort:"Distort"};
    for(const [k,cn] of Object.values(tabs).flat()){
      const el=op(k),name=t(cn,names[k]);
      el.setAttribute("translate","no");el.title=name;el.setAttribute("aria-label",name);
      el.lastElementChild.textContent=name;
    }
  }
  tabNames();document.addEventListener("ca-language",tabNames);
  const interpolations=[["nearest","邻近","Nearest"],["bilinear","双线性","Bilinear"],["bicubic","两次立方","Bicubic"]];
  let opMode="add",fill=false,feather=0,frame=0,lastTool="";
  function closePop(commit=false){
    if(pop.hidden)return;
    cancelAnimationFrame(frame);
    const previous=pop.dataset.panel;
    pop.dataset.panel="";pop.hidden=true;pop.replaceChildren();
    if(previous==="feather")api.feather(commit?feather:null,commit);
  }
  function read(){
    const s=api.state(),tool=on()&&s.transform?"transform":on()&&selectTool(s)?"selection":"";
    if(lastTool!==tool){
      lastTool=tool;if(tool!=="selection")fill=false;
      requestAnimationFrame(()=>{if(on()&&!ui.busy())ui.refit()});
      closePop();
    }
    dock.hidden=!tool;app.classList.toggle("has-draw-ops",!!tool);
    if(!tool)return;
    for(const k in bars)bars[k].hidden=k!==tool;
    const active=tool==="selection"?prefs.selection:s.transform;
    const pressed=(k,yes)=>op(k).setAttribute("aria-pressed",String(yes));
    for(const [k] of tabs[tool])pressed(k,active===k);
    if(tool==="selection"){
      pressed("add",opMode==="add");pressed("subtract",opMode==="subtract");
      pressed("fill",fill);
      for(const k of ["invert","copyLayer","feather","clear"])op(k).disabled=!s.selection;
      op("subtract").disabled=!s.selection;
      op("masks").disabled=!s.selection&&!s.saved;
      for(const k of ["feather","masks"])pressed(k,pop.dataset.panel===k);
      if(!s.selection&&opMode==="subtract"&&!ui.busy()){
        opMode="add";api.pick(prefs.selection,opMode,prefs.tolerance);
      }
    }else{
      pressed("align",s.align||prefs.magnet);
      const label=interpolations.find(a=>a[0]===s.interp)||interpolations[1];
      const name=t(label[1],label[2]),b=op("interpolation");
      if(b.lastElementChild.textContent!==name)b.lastElementChild.textContent=name;
      b.title=name;
    }
  }
  function select(kind=prefs.selection){
    closePop();prefs.selection=kind;save();
    api.pick(kind,opMode,prefs.tolerance);read();
  }
  function transform(mode=prefs.transform){
    closePop();
    if(api.transform(mode,prefs.interpolation,prefs.align)){
      prefs.transform=mode;save();read();return true;
    }
    read();return false;
  }
  function finish(commit=true){
    closePop(commit);
    if(api.state().transform)api.command(commit?"commit":"cancel");
    if(api.state().transform)return false;
    fill=false;return true;
  }
  function toggle(k){
    const s=api.state();
    if(k==="move"&&s.transform||k==="lasso"&&selectTool(s)){
      if(!finish())return;
      if(k==="lasso"&&s.selection)api.command("clear");
      ui.resume();read();return;
    }
    if(!finish())return;
    if(k==="move")transform();else{opMode="add";select()}
    read();
  }
  function autoTolerance(v){
    if(v==null)return prefs.tolerance;
    prefs.tolerance=v;save();api.toast(t("自动选区阈值 ","Selection threshold ")+v+"%");
  }
  function checkRow(key,txt,checked){
    return '<label>'+txt+'<input type="checkbox" data-adjust="'+key+'"'+(checked?" checked":"")+'></label>';
  }
  function rangeRow(key,label,min,max,v){
    return '<label>'+label+'<output>'+v+' px</output></label><input type="range" aria-label="'+label+'" data-adjust="'+key+
      '" min="'+min+'" max="'+max+'" value="'+v+'">';
  }
  function maskList(){
    const rows=api.saved(),saved=api.state().selection;
    pop.innerHTML='<div class="draw-pop-header"><strong>存储并加载</strong><button type="button" data-op="save" aria-label="存储选区"'+(saved?"":" disabled")+'>'+pic("plus")+'</button></div><div class="draw-saved-list"></div>';
    const list=pop.lastElementChild;
    if(!rows.length)list.textContent=t("点右上角的加号，保存当前选区。","Tap + to save this selection.");
    for(const [name,mask] of rows){
      const row=document.createElement("div");
      row.innerHTML='<button type="button" data-op="load"><canvas width="56" height="38"></canvas><span></span></button><button type="button" data-op="deleteMask" aria-label="删除选区">'+pic("trash")+'</button>';
      row.querySelector("span").textContent=name;row.dataset.maskName=name;
      const ctx=row.querySelector("canvas").getContext("2d");
      ctx.fillStyle="#292b30";ctx.fillRect(0,0,56,38);
      const s=Math.min(54/mask.width,36/mask.height);
      const tile=document.createElement("canvas");tile.width=56;tile.height=38;
      const tc=tile.getContext("2d");
      tc.drawImage(mask,(56-s*mask.width)/2,(38-s*mask.height)/2,s*mask.width,s*mask.height);
      tc.globalCompositeOperation="source-in";tc.fillStyle="#fff";tc.fillRect(0,0,56,38);ctx.drawImage(tile,0,0);
      list.append(row);
    }
    list.scrollTop=list.scrollHeight;
  }
  function popup(k){
    const visible=pop.dataset.panel;
    closePop(visible==="feather");
    if(k===visible)return;
    pop.dataset.panel=k;pop.hidden=false;
    if(k==="align"){
      pop.innerHTML=checkRow("magnet","磁力",prefs.magnet)+checkRow("align","吸附",prefs.align)+rangeRow("distance","吸附距离",1,50,prefs.distance);
    }else if(k==="interpolation"){
      pop.innerHTML=interpolations.map(([key,cn,en])=>'<button type="button" data-interp="'+key+'" aria-pressed="'+(api.state().interp===key)+'">'+t(cn,en)+'</button>').join("");
    }else if(k==="masks")maskList();
    else if(k==="feather"){
      feather=0;pop.innerHTML=rangeRow("feather","羽化半径",0,100,0)+
        '<div class="draw-feather-footer"><button type="button" data-op="noFeather">取消</button><button type="button" data-op="applyFeather">应用</button></div>';
    }
  }
  pop.addEventListener("input",e=>{
    const key=e.target.dataset.adjust;if(!key)return;
    const value=e.target.type==="checkbox"?e.target.checked:e.target.valueAsNumber;
    if(e.target.type==="range")pop.querySelector("output").textContent=value+" px";
    if(key==="feather"){
      feather=value;cancelAnimationFrame(frame);
      frame=requestAnimationFrame(()=>{if(pop.dataset.panel==="feather")api.feather(feather)});
    }else{
      prefs[key]=value;if(key==="align")api.command("align",value);
      save();read();
    }
  });
  dock.addEventListener("click",e=>{
    const btn=e.target.closest("button");if(!btn||ui.busy())return;
    const k=btn.dataset.op,interp=btn.dataset.interp;
    e.stopPropagation();
    if(interp){prefs.interpolation=interp;save();api.command("interpolation",interp);closePop()}
    else if(k==="done"||k==="cancel"){if(finish(k==="done"))ui.resume()}
    else if(k==="applyFeather"||k==="noFeather")closePop(k==="applyFeather");
    else if(["save","load","deleteMask"].includes(k)){
      api.command(k,btn.closest("[data-mask-name]")?.dataset.maskName);
      if(k==="load")closePop();else maskList();
    }else if(["feather","masks","align","interpolation"].includes(k))popup(k);
    else if(tabs.selection.some(a=>a[0]===k))select(k);
    else if(tabs.transform.some(a=>a[0]===k))transform(k);
    else if(k==="add"||k==="subtract"){opMode=k;select()}
    else{
      closePop(true);
      if(k==="fill"){fill=!fill;if(fill&&api.state().selection)api.command("fill")}
      else{if(k==="clear"||k==="copyLayer")fill=false;api.command(k)}
    }
    read();ui.sync();
  });
  function outside(e){
    if(!on()||dock.contains(e.target)||pop.hidden)return;
    closePop(true);read();
  }
  document.addEventListener("pointerdown",outside,true);
  function key(k){
    if(!pop.hidden){
      if(k==="escape"||k==="enter"){closePop(k==="enter");read();return true}
    }
    if(!geometry())return false;
    if(k==="enter"||k==="escape"){
      const wasTransform=!!api.state().transform;
      if(!finish(k==="enter"))return true;
      if(!wasTransform&&k==="escape")api.command("clear");
      ui.resume();read();return true;
    }
    return false;
  }
  return {read,select,transform,toggle,finish,geometry,key,autoTolerance,fillActive:()=>fill};
}
