/* Quick picker and Brush Settings share a live copy per tool. Presets are
   immutable snapshots until explicitly saved; no document data in preferences. */
function createPsBrushLibrary({kit,ink,toolOpts,key,colors,setForeground,refresh,ensureTool,selectionSource,toast,drawingPenOnly,tabletMouse}){
  const $=id=>document.getElementById(id),pop=$("ps-brush-pop"),panel=$("ps-ink-settings"),library=$("ps-ink-library"),fields=$("ps-ink-fields");
  const menu=$("ps-ink-menu"),prompt=$("ps-ink-prompt"),rangePop=$("ps-ink-range"),pad=$("ps-brush-preview");
  const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v)),esc=v=>String(v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
  const activePenOnly=()=>{const mode=drawingPenOnly?drawingPenOnly():null;return mode===null?options.penOnly:mode};
  const paths={
    pin:"M8 3h8m-7 0v6l-4 5h14l-4-5V3m-3 11v7",menu:"M4 6h16M4 12h16M4 18h16",close:"M6 6l12 12M6 18 18 6",
    new:"M4 4h16v16H4zM8 12h8m-4-4v8",group:"M2 6h8l2 3h10v11H2zM9 14h6m-3-3v6",
    import:"M12 2v13m-5-5 5 5 5-5M4 15v5h16v-5",favorites:"M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z",
    settings:"M4 3h16v18H4zM8 8h8M8 12h8M8 16h8M10 6v4m4 0v4m-4 0v4",
    pen:"M5 15 16 4l4 4L9 19l-6 2zM14 6l4 4M5 15l4 4",opacity:"M12 3a9 9 0 1 0 9 9M9 15l2-6 7-7 4 4-7 7-6 2M17 4l3 3M5 14l5 5",
    size:"M3 19c5-9 12 7 18-5M8 13l2-5 7-7 4 4-7 7-6 1m8-10 3 3",
    flow:"M12 3c0 3-7 9-7 12a7 7 0 0 0 14 0c0-3-7-9-7-12M8 15q0 3 3 3",
    air:"M11 10 20 2l2 2-8 10-6 1zM12 14q5 1 4 5t-7 0M5 11h.1M3 15h.1M6 18h.1M2 9h.1",
    symmetry:"M12 2v20M9 10C-3-7 0 12 8 13c-7 1-6 13 1 3m6-6c12-17 9 2 1 3 7 1 6 13-1 3",
    down:"M6 9l6 6 6-6",folder:"M2 5h8l2 3h10v12H2z",lock:"M5 11h14v10H5zM8 11V8a4 4 0 0 1 8 0v3M12 15v2",
    unlock:"M5 11h14v10H5zM8 11V8a4 4 0 0 1 8-2M12 15v2",angle:"M21 18H3L18 4M11 18a8 8 0 0 0-2-6",
    slider:"M4 6h16M4 12h16M4 18h16M9 4v4m6 2v4m-6 2v4",check:"M4 12l5 5L20 6"
  };
  const icon=name=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="'+paths[name]+'"/></svg>';
  const labels={tip:"画笔笔尖形状",dynamics:"形状动态",scattering:"散布",texture:"纹理",dual:"双重画笔",colors:"颜色动态",transfer:"传递",pose:"画笔笔势",noise:"杂色",wet:"湿边",build:"建立",smoothing:"平滑",protect:"保护纹理"};
  const captions={size:"大小",hard:"硬度",spacing:"间距",angle:"角度",roundness:"圆度",flipX:"翻转 X",flipY:"翻转 Y",opacity:"不透明度",flow:"流量",smooth:"平滑",minSize:"最小直径",minOp:"最小不透明度",minFlow:"最小流量",minRound:"最小圆度",sizeJitter:"大小抖动",roundJitter:"圆度抖动",angleJitter:"角度抖动",randomX:"翻转 X 抖动",randomY:"翻转 Y 抖动",scatter:"散布",scatterBoth:"两轴",count:"数量",countJitter:"数量抖动",textureScale:"缩放",invert:"反相",brightness:"亮度",contrast:"对比度",depth:"深度",depthJitter:"深度抖动",minDepth:"最小深度",texEach:"为每个笔尖设置纹理",dualSize:"大小",dualSpacing:"间距",dualScatter:"散布",dualCount:"数量",dualFlip:"翻转",dualBoth:"两轴",perTip:"应用每笔尖",colorJitter:"前景/背景抖动",hueJitter:"色相抖动",satJitter:"饱和度抖动",brightJitter:"亮度抖动",purity:"纯度",opJitter:"不透明度抖动",flowJitter:"流量抖动",tiltX:"倾斜 X",tiltY:"倾斜 Y",rotation:"旋转",pressure:"压力",overrideX:"覆盖倾斜 X",overrideY:"覆盖倾斜 Y",overrideRotation:"覆盖旋转",overridePressure:"覆盖压力",noiseAmount:"杂色强度",wetAmount:"边缘浓度",buildRate:"喷绘频率",catchUp:"描边结束时补齐",fade:"渐隐步数",spacingOn:"启用间距",curve:"压感曲线",pressureSmooth:"笔压平滑",taperStart:"起笔渐细",speedSize:"速度影响大小",speedFlow:"速度影响流量",textureType:"图案",textureMode:"模式",dualMode:"模式",mode:"模式"};
  const names={off:"关",pressure:"钢笔压力",tilt:"钢笔斜度",twist:"旋转",initial:"初始方向",direction:"方向",fade:"渐隐",soft:"轻柔",firm:"用力",linear:"线性",paper:"纸纹",dots:"网点",canvas:"画布",cross:"交叉排线",grain:"颗粒",subtract:"减去",burn:"颜色加深","source-over":"正常",multiply:"正片叠底",screen:"滤色",overlay:"叠加",darken:"变暗",lighten:"变亮","color-dodge":"颜色减淡","color-burn":"颜色加深","hard-light":"强光","soft-light":"柔光",difference:"差值",exclusion:"排除",hue:"色相",saturation:"饱和度",color:"颜色",luminosity:"明度"};
  const store=createPsBrushStore({normalize:ink.normalize,builtinTips:Object.defineProperties(Object.create(null),Object.getOwnPropertyDescriptors(kit.tips))});
  const defaults=kit.presets.map(ink.normalize),stockGroups=[...new Set(defaults.map(p=>p.group))];
  let own={presets:[],groups:[],tips:Object.create(null)},selected=new Set(),ready=Promise.resolve(),hasLoaded=false;
  const prefKey="pugua-ps-ink-v1",options={recent:true,search:true,tip:false,stroke:true,name:true,info:true,scale:56,penOnly:false};
  let favoriteIds=[],recent=[],locked=[],collapsed=new Set(stockGroups.slice(1)),onlyFav=false,tab="library",section="tip",pinned=false,manualPos=false,menuMode="",writeTimer=0,previewFrame=0,importing=false;
  let saved;
  try{saved=JSON.parse(localStorage.getItem(prefKey)||"null")}catch{}
  const safeList=v=>Array.isArray(v)?v.filter(x=>typeof x==="string"&&x.length<=128).slice(0,600):[];
  for(const name of Object.keys(options))if(typeof saved?.options?.[name]===typeof options[name])options[name]=saved.options[name];
  options.scale=clamp(options.scale,36,106);
  favoriteIds=safeList(saved?.favorites);locked=safeList(saved?.locked).filter(x=>Object.hasOwn(ink.groups,x));
  if(Array.isArray(saved?.collapsed))collapsed=new Set(safeList(saved.collapsed));
  recent=safeList(saved?.recent).slice(0,12);
  const byId=id=>defaults.find(p=>p.id===id)||own.presets.find(p=>p.id===id);
  const live={brush:{...byId("studio-pen")},eraser:ink.normalize({id:"hard-round",name:"硬边圆",group:stockGroups[0],size:28,hard:80,spacing:18})};
  const current=(which=key())=>({...live[which]});
  const props=["size","hard","shape","smooth","spacing","opacity","flow","mode","angle"];
  const uc=k=>k[0].toUpperCase()+k.slice(1);
  function updateOpts(which){
    const p=live[which];
    for(const k of props)toolOpts[which+uc(k)]=p[k];
    toolOpts[which+"Preset"]=p.id;
  }
  for(const which of ["brush","eraser"]){
    if(byId(saved?.live?.[which]?.id)&&saved.live[which].shape!=="sample")live[which]=ink.normalize(saved.live[which]);
    updateOpts(which);
  }
  function remember(){
    clearTimeout(writeTimer);
    if(!hasLoaded)return;
    try{localStorage.setItem(prefKey,JSON.stringify({options,favorites:favoriteIds,recent,locked,collapsed:[...collapsed],live}))}catch{}
  }
  const later=()=>{clearTimeout(writeTimer);writeTimer=setTimeout(remember,180)};
  function used(which){
    const id=live[which].id;
    if(id&&recent[0]!==id){recent=[id,...recent.filter(i=>i!==id)].slice(0,12);later();if(!pop.hidden&&tab==="library")renderRecent()}
  }
  function apply(which,p,{reset=false}={}){
    const prev=live[which],cfg={...p};
    if(!reset){
      if(!p.captureSize)cfg.size=prev.size;
      if(!p.captureTool)for(const k of ["opacity","flow","mode","smooth","smoothing","build","buildRate"])cfg[k]=prev[k];
      for(const group of [...locked,...(prev.protect?["texture","protect"]:[])]){
        if(group!=="tip")cfg[group]=prev[group];
        for(const k of ink.groups[group]||[])cfg[k]=prev[k];
      }
    }
    if(p.captureColor&&which==="brush")setForeground(p.color);
    live[which]=ink.normalize(cfg);updateOpts(which);used(which);remember();
    refresh();if(!pop.hidden)renderContent();
  }
  function mutate(changes,redraw=false){
    const which=key();live[which]=ink.normalize({...live[which],...changes});
    updateOpts(which);later();syncBar();
    if(!pop.hidden){if(redraw)renderContent();else{syncFields();scheduleDemo()}}
  }
  function readBar(k){
    const which=key(),field=props.find(x=>k===which+uc(x));
    if(!field)return;
    const v=toolOpts[k];mutate({[field]:v,...(field==="smooth"?{smoothing:v>0}:{})});
  }
  function thumbnail(canvas,p,style="tip",color="#ffffff"){
    if(!canvas)return;
    const width=canvas.width,height=canvas.height,ctx=canvas.getContext("2d"),isTip=style==="tip";
    const target=isTip?Math.min(width,height)*.82:style==="test"?clamp(p.size,3,height*.57):clamp(p.size,9,height*.69);
    const cfg=isTip?{shape:p.shape,tip:p.tip,size:target,hard:p.hard,angle:p.angle,roundness:p.roundness,flipX:p.flipX,flipY:p.flipY}:
      {...p,size:target,dualSize:Math.min(100,p.dualSize*target/p.size),smooth:0};
    const stroke=ink.begin(cfg,{width,height,fg:color,bg:colors().bg,seed:17623});
    if(isTip)stroke.point(width/2,height/2);
    else{
      const margin=target*.55+4;
      for(let j=0;j<=50;j++){
        const t=j/50;
        stroke.point(margin+(width-margin*2)*t,height*(.5-.145*Math.sin(2*Math.PI*t)),{pressure:.09+.91*Math.sin(Math.PI*t)**.65,tiltX:40*t,tiltY:15,twist:t*150});
      }
    }
    stroke.finish();ctx.clearRect(0,0,width,height);
    stroke.flush((t,data)=>{if(!isTip&&p.opacity!==100)for(let k=3;k<data.length;k+=4)data[k]*=p.opacity/100;ctx.putImageData(new ImageData(data,t.w,t.h),t.x,t.y)});
  }
  const topPressure={opacityControl:["transfer","opacity","使用压力控制不透明度"],flowControl:["transfer","flow","使用压力控制流量"],sizeControl:["dynamics","size","使用压力控制大小"]};
  function optHTML(k,p){
    return ink.options[k].map(v=>'<option value="'+v+'"'+(p[k]===v?" selected":"")+'>'+names[v]+'</option>').join("");
  }
  function toolbar(which,sym,symLabel){
    const p=live[which],b=which==="brush";
    function push(id,title,art,on){return '<button type="button" class="ps-btn ink-toggle" id="ps-ink-bar-'+id+'" title="'+title+'" aria-label="'+title+'" aria-pressed="'+!!on+'">'+icon(art)+'</button>'}
    const pressure=k=>{const [group,art,title]=topPressure[k];return push(k,title,art,p[group]&&p[k]==="pressure")};
    const field=k=>{
      const [lo,hi]=ink.ranges[k],label=captions[k];
      return '<span class="ps-opt ink-bar-field"><label for="ps-ink-bar-val-'+k+'">'+(k==="angle"?icon("angle"):label)+'</label><span><input id="ps-ink-bar-val-'+k+'" type="number" min="'+lo+'" max="'+hi+'" data-opt="'+which+uc(k)+'" aria-label="'+label+'" value="'+p[k]+'"><i>'+(k==="angle"?"°":"%")+'</i><button type="button" data-ink-drop="'+k+'" aria-label="'+label+'">'+icon("down")+'</button></span></span>';
    };
    return '<button type="button" id="ps-brush-pop-btn" class="ps-brush-chip" aria-haspopup="dialog" title="画笔预设"><canvas width="44" height="44" id="ps-brush-chip"></canvas><span>'+p.size+'</span>'+icon("down")+'</button>'+
      push("settings","画笔设置 (F5)","settings",!pop.hidden&&tab==="settings")+'<i class="ps-sep"></i>'+
      (b?'<span class="ps-opt"><label>模式</label><select data-opt="brushMode" aria-label="画笔混合模式">'+optHTML("mode",p)+'</select></span><i class="ps-sep"></i>':"")+
      field("opacity")+pressure("opacityControl")+'<i class="ps-sep"></i>'+field("flow")+pressure("flowControl")+push("build","喷枪模式","air",p.build)+
      '<i class="ps-sep"></i>'+field("smooth")+field("angle")+pressure("sizeControl")+
      '<button type="button" id="ps-sym-btn" class="ps-btn ink-toggle" title="'+symLabel+'" aria-label="对称绘制" aria-pressed="'+(sym!=="off")+'">'+icon("symmetry")+'</button>'+
      '<span id="ps-ink-readout" title="使用手绘笔轻重试画，查看实际笔压" hidden></span>';
  }
  function syncBar(){
    const chip=$("ps-brush-pop-btn");if(!chip)return;
    if($("ps-app").classList.contains("is-drawing"))$("ps-app").dispatchEvent(new Event("psbrushchange"));
    const p=live[key()];
    thumbnail($("ps-brush-chip"),p);
    chip.title=p.name+" · "+p.size+" px";chip.querySelector("span").textContent=p.size;
    for(const k of ["opacity","flow","smooth","angle"]){
      const el=$("ps-ink-bar-val-"+k);if(el&&el!==document.activeElement)el.value=p[k];
    }
    for(const [k,[group]] of Object.entries(topPressure))$("ps-ink-bar-"+k)?.setAttribute("aria-pressed",String(p[group]&&p[k]==="pressure"));
    $("ps-ink-bar-build")?.setAttribute("aria-pressed",String(p.build));
    $("ps-ink-bar-settings")?.setAttribute("aria-pressed",String(!pop.hidden&&tab==="settings"));
    chip.setAttribute("aria-expanded",String(!pop.hidden&&tab==="library"));
  }
  function bindBar(bar){
    rangePop.hidden=true;
    $("ps-brush-pop-btn").onclick=()=>toggle("library");
    $("ps-ink-bar-settings").onclick=()=>toggle("settings");
    for(const [k,[group]] of Object.entries(topPressure))$("ps-ink-bar-"+k).onclick=()=>{
      const p=live[key()];mutate({[k]:p[group]&&p[k]==="pressure"?"off":"pressure",[group]:true},true);
    };
    $("ps-ink-bar-build").onclick=()=>mutate({build:!live[key()].build},true);
    for(const b of bar.querySelectorAll("[data-ink-drop]"))b.onclick=()=>{
      const k=b.dataset.inkDrop;
      if(!rangePop.hidden&&rangePop.dataset.active===k){rangePop.hidden=true;return}
      const rg=rangePop.firstElementChild,[lo,hi]=ink.ranges[k],r=b.parentNode.getBoundingClientRect();
      rg.min=lo;rg.max=hi;rg.value=live[key()][k];rangePop.hidden=false;rangePop.dataset.active=k;
      rangePop.style.left=clamp(r.right-rangePop.offsetWidth,6,innerWidth-rangePop.offsetWidth-6)+"px";
      rangePop.style.top=(r.bottom+3)+"px";
      rg.oninput=()=>mutate({[k]:+rg.value,...(k==="smooth"?{smoothing:+rg.value>0}:{})});
    };
    syncBar();
  }
  const unit=k=>["size","dualSize"].includes(k)?"px":["angle","angleJitter","rotation"].includes(k)?"°":k==="buildRate"?"/s":["fade","count","dualCount"].includes(k)?"":"%";
  function numeric(k,quick=false,plain=false){
    const [lo,hi]=ink.ranges[k],p=live[key()],id=quick?"ps-brush-pop-"+k:k==="spacing"?"ps-brush-pop-spacing":"ps-ink-"+k;
    return '<div class="ink-numeric'+(plain?' is-plain':'')+'"><label for="'+id+'">'+captions[k]+'</label><span><input type="number" data-ink-val="'+k+'" id="'+id+'" min="'+lo+'" max="'+hi+'" value="'+p[k]+'"><i>'+unit(k)+'</i></span>'+
      (plain?"":'<input type="range" min="'+lo+'" max="'+hi+'" value="'+p[k]+'" data-ink-val="'+k+'" aria-label="'+captions[k]+'" id="'+id+'-r">')+'</div>';
  }
  function check(k){
    return '<label class="ink-check"><input type="checkbox" data-ink-val="'+k+'"'+(live[key()][k]?" checked":"")+'>'+captions[k]+'</label>';
  }
  function choose(k){
    return '<label class="ink-choice">'+(captions[k]||"控制")+'<select data-ink-val="'+k+'" aria-label="'+(captions[k]||"控制")+'">'+optHTML(k,live[key()])+'</select></label>';
  }
  const hint=v=>'<div class="ink-hint">'+v+'</div>';
  function grid(dual){
    const p=live[key()],list=[byId("hard-round"),byId("soft-round"),byId("hard-square"),...defaults.filter(x=>x.shape==="sample"),...own.presets.filter(x=>x.shape==="sample")];
    const chosen=dual?p.dualTip:p.shape==="sample"?p.tip:p.shape==="round"&&p.hard<50?"soft-round":p.shape;
    const el=document.createElement("div");el.className="ink-tip-grid";
    const seen=new Set();
    for(const item of list){
      if(dual&&item.id==="soft-round")continue;
      const id=item.id==="soft-round"?item.id:item.shape==="sample"?item.tip:item.shape;
      if(seen.has(id))continue;
      seen.add(id);
      const btn=document.createElement("button");btn.type="button";btn.title=item.name;btn.dataset.tip=id;
      btn.setAttribute("aria-pressed",String(id===chosen));btn.setAttribute("aria-label",item.name);
      const cv=document.createElement("canvas");cv.width=cv.height=52;
      btn.append(cv,document.createTextNode(item.size));el.append(btn);
      btn.onclick=()=>{
        if(dual)mutate({dual:true,dualTip:id,dualSize:item.size});
        else mutate({shape:item.shape,tip:item.tip||"",hard:item.hard,size:item.size,angle:item.angle,roundness:item.roundness});
        for(const b of el.children)b.setAttribute("aria-pressed",String(b===btn));
        syncSections();
      };
      lazyThumb(cv,item,"tip");
    }
    return el;
  }
  function renderSections(){
    const sidebar=$("ps-ink-sections");
    sidebar.innerHTML=Object.entries(labels).map(([k,label])=>
      '<div class="ink-section" data-section="'+k+'">'+(k==="tip"?"":'<input type="checkbox" data-ink-enable="'+k+'" aria-label="'+label+'">')+
      '<button type="button" data-ink-section="'+k+'">'+label+'</button>'+
      (k==="tip"?"":'<button type="button" data-ink-lock="'+k+'" title="锁定设置，切换画笔时保留"></button>')+'</div>').join("");
    syncSections();
  }
  function syncSections(){
    const p=live[key()];
    for(const row of $("ps-ink-sections").children){
      const k=row.dataset.section;row.classList.toggle("is-active",section===k);
      row.querySelector("[data-ink-section]").setAttribute("aria-pressed",String(k===section));
      if(k==="tip")continue;
      row.querySelector("input").checked=!!p[k];
      const btn=row.lastElementChild,on=locked.includes(k);
      btn.setAttribute("aria-pressed",String(on));btn.innerHTML=icon(on?"lock":"unlock");
    }
  }
  function sectionContent(reset=true){
    const p=live[key()],old=fields.scrollTop,n=k=>numeric(k),ch=check,sel=choose;
    const pair=(a,b)=>'<div class="ink-pair">'+ch(a)+ch(b)+'</div>';
    let fadeShown=false;
    const block=(a,b,c)=>{
      const addFade=p[b]==="fade"&&!fadeShown;
      if(addFade)fadeShown=true;
      return '<div class="ink-block">'+n(a)+sel(b)+(addFade?n("fade"):"")+(c?n(c):"")+'</div>';
    };
    let html="";
    switch(section){
      case "tip":
        html=n("size")+pair("flipX","flipY")+'<div class="ink-angle"><div>'+numeric("angle",false,true)+numeric("roundness",false,true)+'</div><canvas class="ink-wheel" width="160" height="160" aria-label="拖动调整角度与圆度"></canvas></div>'+n("hard")+ch("spacingOn")+n("spacing");
        break;
      case "dynamics":
        html=sel("curve")+block("sizeJitter","sizeControl","minSize")+block("angleJitter","angleControl")+block("roundJitter","roundControl","minRound")+pair("randomX","randomY")+n("taperStart")+n("speedSize");break;
      case "scattering":
        html=ch("scatterBoth")+block("scatter","scatterControl")+n("count")+n("countJitter");break;
      case "texture":
        html=sel("textureType")+ch("invert")+n("textureScale")+n("brightness")+n("contrast")+ch("texEach")+sel("textureMode")+n("depth")+
          '<div data-ink-requires="texEach">'+n("minDepth")+n("depthJitter")+sel("depthControl")+(p.depthControl==="fade"?n("fade"):"")+'</div>';break;
      case "dual":
        html=sel("dualMode")+pair("dualFlip","dualBoth")+n("dualSize")+n("dualSpacing")+n("dualScatter")+n("dualCount");break;
      case "colors":
        html=ch("perTip")+block("colorJitter","colorControl")+n("hueJitter")+n("satJitter")+n("brightJitter")+n("purity")+hint("关闭「应用每笔尖」后，每次落笔只取一种动态颜色。");break;
      case "transfer":
        html=sel("curve")+n("opacity")+block("opJitter","opacityControl","minOp")+n("flow")+block("flowJitter","flowControl","minFlow")+n("speedFlow");break;
      case "pose":
        html=n("tiltX")+ch("overrideX")+n("tiltY")+ch("overrideY")+n("rotation")+ch("overrideRotation")+n("pressure")+ch("overridePressure")+
          hint("勾选覆盖后以固定值替代笔输入。请在形状动态或传递里选择对应的控制方式。");break;
      case "noise":html=n("noiseAmount")+hint("为笔触增加细小的颗粒。");break;
      case "wet":html=n("wetAmount")+hint("减淡笔触内部，让边缘保留更多颜色。");break;
      case "build":html=n("buildRate")+n("flow")+hint("按住不动时持续喷绘。降低流量能看出逐渐积累的效果。");break;
      case "smoothing":html=n("smooth")+n("pressureSmooth")+ch("catchUp")+hint("数值越大，笔触越平滑。松笔时可自动补齐到笔尖位置。");break;
      case "protect":html=hint("切换画笔时保留当前纹理、缩放和深度。")+sel("textureType")+n("textureScale")+n("depth");break;
    }
    fields.innerHTML='<div class="ink-section-heading">'+labels[section]+'</div>'+html;
    if(section==="tip"||section==="dual")fields.firstElementChild.after(grid(section==="dual"));
    const dial=fields.querySelector(".ink-wheel");if(dial)bindWheel(dial);
    fields.scrollTop=reset?0:old;syncFields();
  }
  function paintWheel(c,p){
    const ctx=c.getContext("2d"),m=c.width/2,r=m*.73;
    ctx.clearRect(0,0,c.width,c.height);ctx.save();ctx.translate(m,m);ctx.rotate(p.angle*Math.PI/180);
    ctx.strokeStyle="#72747d";ctx.fillStyle="#e8e9ed";ctx.lineWidth=2;
    ctx.beginPath();ctx.moveTo(-r,0);ctx.lineTo(r,0);ctx.moveTo(0,-r);ctx.lineTo(0,r);ctx.stroke();
    ctx.strokeStyle="#c7ccd8";ctx.beginPath();ctx.ellipse(0,0,r,r*p.roundness/100,0,0,Math.PI*2);ctx.stroke();
    ctx.beginPath();ctx.moveTo(r+12,0);ctx.lineTo(r+1,-8);ctx.lineTo(r+1,8);ctx.closePath();ctx.fill();
    for(const dir of [-1,1]){ctx.beginPath();ctx.arc(0,dir*r*p.roundness/100,6,0,Math.PI*2);ctx.fill()}
    ctx.restore();
  }
  function bindWheel(c){
    let drag=null;
    const point=e=>{const r=c.getBoundingClientRect();return [(e.clientX-r.left)/r.width*2-1,(e.clientY-r.top)/r.height*2-1]};
    const change=e=>{
      if(!drag||e.pointerId!==drag.id)return;
      const [x,y]=point(e);
      if(drag.round)mutate({roundness:Math.abs(y*Math.cos(drag.a)-x*Math.sin(drag.a))/.73*100});
      else{let v=Math.atan2(y,x)*180/Math.PI;if(e.shiftKey)v=Math.round(v/15)*15;mutate({angle:v})}
    };
    c.onpointerdown=e=>{
      if(e.button)return;
      const p=live[key()],[x,y]=point(e),a=p.angle*Math.PI/180;
      const near=Math.hypot(x*Math.cos(a)+y*Math.sin(a),Math.abs(y*Math.cos(a)-x*Math.sin(a))-.73*p.roundness/100);
      drag={id:e.pointerId,a,round:near<.23};c.setPointerCapture(e.pointerId);change(e);e.preventDefault();
    };
    c.onpointermove=change;c.onlostpointercapture=()=>{drag=null};c.ondblclick=()=>mutate({angle:0,roundness:100});
  }
  function syncFields(){
    const p=live[key()];
    for(const el of pop.querySelectorAll("[data-ink-val]")){
      const k=el.dataset.inkVal;
      if(el.type==="checkbox")el.checked=!!p[k];
      else if(el!==document.activeElement||el.type!=="number")el.value=p[k];
      if(k==="spacing")el.disabled=!p.spacingOn;
      if(el.closest("[data-ink-requires]"))el.disabled=!p.texEach;
    }
    for(const c of pop.querySelectorAll(".ink-wheel"))if(c.offsetWidth)paintWheel(c,p);
  }
  const lazy=typeof IntersectionObserver==="function"?new IntersectionObserver(entries=>{
    for(const entry of entries)if(entry.isIntersecting){
      const c=entry.target;if(c.isConnected&&c._ink)thumbnail(c,...c._ink);
      lazy.unobserve(c);delete c._ink;
    }
  },{root:pop,rootMargin:"100px"}):null;
  function lazyThumb(c,p,kind){
    if(lazy){c._ink=[p,kind];lazy.observe(c)}else thumbnail(c,p,kind);
  }
  function recentThumb(p){
    const b=document.createElement("button"),cv=document.createElement("canvas");b.type="button";
    if(!defaults.includes(p))b.translate=false;
    b.title=p.name;b.dataset.id=p.id;b.className="ink-recent";b.ariaLabel=p.name;
    b.setAttribute("aria-pressed",String(p.id===live[key()].id));cv.width=54;cv.height=54;b.append(cv);thumbnail(cv,p);
    b.onclick=()=>{selected.clear();apply(key(),p)};
    return b;
  }
  function renderRecent(){
    const row=$("ps-ink-recent");row.hidden=!options.recent;
    if(!row.hidden){
      const ids=[...new Set([...recent,live[key()].id])];
      row.replaceChildren(...ids.map(byId).filter(Boolean).slice(0,12).map(recentThumb));
    }
  }
  function listRow(p){
    const row=document.createElement("div"),b=document.createElement("button"),fav=document.createElement("button");
    row.className="ink-preset";b.type=fav.type="button";b.className="ink-pick";if(!defaults.includes(p))b.translate=false;b.title=p.name;b.dataset.id=p.id;b.ariaLabel=p.name;
    b.setAttribute("aria-pressed",String(selected.size?selected.has(p.id):live[key()].id===p.id));
    const preview=kind=>{
      const cv=document.createElement("canvas");cv.className="ink-"+kind;cv.height=64;cv.width=kind==="tip"?64:320;
      lazyThumb(cv,p,kind);return cv;
    };
    if(options.tip)b.append(preview("tip"));
    const body=document.createElement("span");body.className="ink-preview-body";b.append(body);
    if(options.stroke)body.append(preview("stroke"));
    if(options.name||!options.stroke&&!options.tip){const caption=document.createElement("span");caption.textContent=p.name;body.append(caption)}
    if(options.info){
      const info=document.createElement("small");info.append(p.size+" px");
      if(p.dynamics&&p.sizeControl==="pressure"||p.transfer&&(p.opacityControl==="pressure"||p.flowControl==="pressure"))info.insertAdjacentHTML("beforeend",icon("pen"));
      if(p.captureColor){const chip=document.createElement("i");chip.style.backgroundColor=p.color;info.append(chip)}
      b.append(info);
    }
    b.onclick=e=>{
      if(e.ctrlKey||e.metaKey||e.shiftKey){
        if(!selected.size)selected.add(live[key()].id);
        if(selected.has(p.id))selected.delete(p.id);else selected.add(p.id);
        for(const button of $("ps-brush-list").querySelectorAll(".ink-pick"))button.setAttribute("aria-pressed",String(selected.size?selected.has(button.dataset.id):live[key()].id===button.dataset.id));
        return;
      }
      selected.clear();apply(key(),p);if(e.detail>=2&&!pinned)close();
    };
    fav.className="ink-fav";fav.title="收藏画笔";fav.ariaLabel=fav.title;fav.innerHTML=icon("favorites");
    fav.setAttribute("aria-pressed",String(favoriteIds.includes(p.id)));
    fav.onclick=()=>{
      favoriteIds=favoriteIds.includes(p.id)?favoriteIds.filter(id=>id!==p.id):[...favoriteIds,p.id];
      fav.setAttribute("aria-pressed",String(favoriteIds.includes(p.id)));remember();if(onlyFav)renderList();
    };
    row.append(b,fav);return row;
  }
  function renderList(){
    lazy?.disconnect();
    const normalizeSearch=s=>s.toLowerCase().replace(/[\s_-]+/g,"");
    const list=$("ps-brush-list"),scroll=list.scrollTop,q=normalizeSearch($("ps-ink-search").value);
    const translations=globalThis.caEnglish||{};
    const groups=new Map([...new Set([...stockGroups,...own.groups])].map(k=>[k,[]]));
    for(const p of [...defaults,...own.presets]){
      if(onlyFav&&!favoriteIds.includes(p.id))continue;
      if(q){
        const tokens=[p.name,p.group];
        if(defaults.includes(p))tokens.push(p.id,translations[p.name],translations[p.group]);
        if(!tokens.some(word=>typeof word==="string"&&normalizeSearch(word).includes(q)))continue;
      }
      if(!groups.has(p.group))groups.set(p.group,[]);
      groups.get(p.group).push(p);
    }
    const frag=document.createDocumentFragment();
    for(const [name,items] of groups){
      if(!items.length&&(q||onlyFav))continue;
      const head=document.createElement("div"),btn=document.createElement("button");head.className="ink-group";btn.type="button";
      btn.dataset.group=name;
      const active=!!(q||onlyFav||!collapsed.has(name));
      btn.setAttribute("aria-expanded",String(active));btn.innerHTML=icon("down")+icon("folder");
      const text=document.createElement("span");if(!stockGroups.includes(name)&&name!=="自定义")text.translate=false;text.textContent=name;btn.append(text);head.append(btn);
      btn.onclick=()=>{
        if(q||onlyFav){const next=btn.getAttribute("aria-expanded")!=="true";btn.setAttribute("aria-expanded",String(next));head.nextElementSibling.hidden=!next;return}
        if(active)collapsed.add(name);else collapsed.delete(name);remember();renderList();
      };
      const total=document.createElement("small");total.textContent=items.length;head.append(total);
      if(!stockGroups.includes(name)){
        const edit=document.createElement("button");edit.title="管理画笔组";edit.innerHTML=icon("menu");edit.className="ink-edit-group";edit.type="button";
        edit.onclick=()=>showGroup(name);head.append(edit);
      }
      frag.append(head);
      if(active){
        const box=document.createElement("div");box.className="ink-items";
        if(!items.length)box.innerHTML=hint("此组还没有画笔。新建预设时可以把画笔存到这里。");
        for(const p of items)box.append(listRow(p));
        frag.append(box);
      }
    }
    list.replaceChildren(frag);
    if(!list.children.length)list.innerHTML=hint(onlyFav?"还没有符合条件的收藏画笔。":"未找到匹配的画笔。");
    list.scrollTop=scroll;
  }
  function closeMenu(){
    menu.hidden=true;pop.querySelector('[data-ink-action="menu"]').setAttribute("aria-expanded","false");
  }
  function openMenu(){
    if(!menu.hidden){closeMenu();return}
    menu.hidden=false;pop.querySelector('[data-ink-action="menu"]').setAttribute("aria-expanded","true");
    const custom=own.presets.some(p=>p.id===live[key()].id);
    const button=(cmd,label,disabled=false)=>'<button type="button" data-menu-cmd="'+cmd+'"'+(disabled?" disabled":"")+'>'+label+'</button>';
    const view=(k,label)=>'<label><input type="checkbox" data-pref="'+k+'"'+(options[k]?" checked":"")+'>'+label+'</label>';
    menu.innerHTML=button("new","新建画笔预设…")+button("group","新建画笔组…")+button("define","从图层或选区定义笔尖…")+"<hr>"+
      button("rename","重命名或移动画笔…",!custom)+button("delete","删除画笔…",!custom)+button("reset","还原当前画笔")+"<hr>"+
      view("name","画笔名称")+view("stroke","画笔描边")+view("tip","画笔笔尖")+view("info","显示其他预设信息")+view("search","显示搜索栏")+view("recent","显示最近画笔")+"<hr>"+
      button("import","导入画笔…")+button("export","导出选中的画笔…")+button("export-all","导出所有自定义画笔…",!own.presets.length)+button("help","画笔与手绘板帮助");
  }
  function dismiss(){
    prompt.hidden=true;prompt.replaceChildren();prompt.onsubmit=null;
  }
  function ask(title,body,save,submit="确定",after=null){
    closeMenu();prompt.hidden=false;
    prompt.innerHTML='<form role="dialog" aria-modal="true"><h3>'+title+'</h3>'+body+'<div class="ink-form-error" role="alert"></div><div class="ink-buttons"><button type="button" data-dismiss>取消</button><button type="submit">'+submit+'</button></div></form>';
    const form=prompt.firstElementChild;
    form.querySelector("[data-dismiss]").onclick=dismiss;
    form.onsubmit=async e=>{
      e.preventDefault();
      const btn=form.querySelector("button[type=submit]");if(btn.disabled)return;
      btn.disabled=true;
      try{await save(new FormData(form));dismiss()}catch(err){form.querySelector(".ink-form-error").textContent=err.message;btn.disabled=false}
    };
    if(after)after(form);
    const input=form.querySelector('input[type="text"]');
    if(input){input.focus({preventScroll:true});input.select()}
  }
  function groupOptions(chosen){
    return [...new Set(["自定义",...own.groups,chosen])].filter(Boolean).map(v=>'<option'+(chosen===v?" selected":"")+' value="'+esc(v)+'">'+esc(v)+'</option>').join("");
  }
  function nameField(name){
    return '<label>名称<input type="text" name="name" autocomplete="off" required maxlength="64" value="'+esc(name)+'"></label>';
  }
  function getName(form){
    const v=String(form.get("name")||"").trim();
    if(!v)throw new Error("请输入名称");
    return v;
  }
  function uid(){return "custom-"+(globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+"-"+Math.random().toString(36).slice(2))}
  let transient=false;
  function trackTips(state){
    for(const id of Object.keys(own.tips))if(!Object.hasOwn(state.tips,id))delete kit.tips[id];
    Object.assign(kit.tips,state.tips);
    own=state;
    for(const which of Object.keys(live)){
      if(!byId(live[which].id))live[which]={...byId("studio-pen")};
      if(live[which].dualTip&&!["round","square"].includes(live[which].dualTip)&&!ink.nib(live[which].dualTip))live[which].dualTip="round";
      if(live[which].shape==="sample"&&!ink.nib(live[which].tip))live[which]={...byId(live[which].id)};
      updateOpts(which);
    }
  }
  async function saveData(next){
    await ready;
    next.groups=[...new Set([...next.groups,...next.presets.map(p=>p.group)])];
    const refs=new Set(next.presets.flatMap(p=>[p.shape==="sample"?p.tip:"",p.dualTip]));
    next.tips=Object.fromEntries(Object.entries(next.tips).filter(([k])=>refs.has(k)));
    try{
      if(!transient)await store.save(next);
      else if(next.presets.length)store.exportPack(next);
    }catch(err){
      if(!["unavailable","quota","storage"].includes(err.code))throw err;
      transient=true;
    }
    trackTips(next);remember();
    if(transient)toast("当前只能在本次使用，请导出画笔备份");
  }
  function reveal(p){
    tab="library";onlyFav=false;selected.clear();$("ps-ink-search").value="";collapsed.delete(p.group);
    apply(key(),p);
    const b=[...$("ps-brush-list").querySelectorAll(".ink-pick")].find(x=>x.dataset.id===p.id);
    if(b)b.scrollIntoView({block:"nearest"});
  }
  async function append(bundle){
    await ready;
    const next={presets:[...own.presets,...bundle.presets],tips:{...own.tips,...bundle.tips},groups:[...own.groups,...bundle.groups]};
    await saveData(next);reveal(bundle.presets[0]);
  }
  async function showNew(bundle=null){
    await ready;
    const p=bundle?bundle.presets[0]:current(),which=key(),fromSource=!!bundle;
    const group=own.groups.includes(p.group)?p.group:"自定义";
    const html='<div class="ink-save-row"><canvas width="80" height="80"></canvas>'+nameField(p.name+(fromSource?"":" "+p.size))+'</div>'+
      '<label>画笔组<select name="group">'+groupOptions(group)+'</select></label>'+
      '<label><input type="checkbox" name="size" checked>捕获预设中的画笔大小</label>'+
      '<label><input type="checkbox" name="tool" checked>包含工具设置</label>'+
      '<label><input type="checkbox" name="color">包含颜色<i class="ink-color"></i></label>';
    ask(fromSource?"定义画笔预设":"新建画笔预设",html,async f=>{
      let cfg=ink.normalize({...p,id:uid(),name:getName(f),group:String(f.get("group")),captureSize:f.has("size"),captureTool:f.has("tool"),captureColor:f.has("color"),color:f.has("color")?colors().fg:"#000000"});
      if(!cfg.captureTool)Object.assign(cfg,{opacity:100,flow:100,mode:"source-over",build:false,smoothing:false,smooth:0});
      if(!cfg.captureSize)cfg.size=18;
      await append({presets:[cfg],tips:bundle?.tips||{},groups:[cfg.group]});
    },"确定",form=>{
      const c=form.querySelector("canvas");
      if(bundle){
        const temp=bundle.tips[p.tip],cx=c.getContext("2d"),tmp=document.createElement("canvas");tmp.width=temp.width;tmp.height=temp.height;
        const tc=tmp.getContext("2d"),im=tc.createImageData(tmp.width,tmp.height);
        for(let i=0;i<temp.alpha.length;i++){im.data.fill(255,i*4,i*4+3);im.data[i*4+3]=temp.alpha[i]}
        tc.putImageData(im,0,0);const k=66/Math.max(tmp.width,tmp.height);cx.drawImage(tmp,(80-tmp.width*k)/2,(80-tmp.height*k)/2,tmp.width*k,tmp.height*k);
      }else thumbnail(c,p);
      form.querySelector(".ink-color").style.backgroundColor=colors().fg;
      const sync=()=>{form.elements.color.disabled=!form.elements.tool.checked||which==="eraser";if(form.elements.color.disabled)form.elements.color.checked=false};
      form.elements.tool.onchange=sync;sync();
    });
  }
  function defineTip(){
    try{
      const bundle=store.fromCanvas(selectionSource(),"自定笔尖");
      if(pop.hidden)open("library");showNew(bundle);
    }catch(err){toast(err.message)}
  }
  function showGroup(old){
    const count=own.presets.filter(p=>p.group===old).length;
    ask(old?"管理画笔组":"新建画笔组",nameField(old||"")+(old?'<label><input type="checkbox" name="remove">删除组并将画笔移至「自定义」</label>':""),async f=>{
      const remove=old&&f.has("remove"),name=remove?"自定义":getName(f);
      if(!remove&&name!==old&&[...own.groups,...stockGroups].includes(name))throw new Error("已有同名画笔组");
      if(remove&&old==="自定义"&&count)throw new Error("请先移走自定义组中的画笔");
      const groups=own.groups.filter(g=>g!==old);if(!remove)groups.push(name);
      const presets=own.presets.map(p=>p.group===old?{...p,group:name}:p);
      await saveData({...own,presets,groups});
      for(const state of Object.values(live))if(state.group===old)state.group=name;
      collapsed.delete(name);remember();tab="library";renderContent();
      const target=[...$("ps-brush-list").querySelectorAll("[data-group]")].find(b=>b.dataset.group===name);
      if(target&&!remove)target.scrollIntoView({block:"nearest"});
    });
  }
  function editPreset(remove){
    const p=own.presets.find(x=>x.id===live[key()].id);if(!p)return;
    const html=remove?'<p>删除「'+esc(p.name)+'」？</p>':nameField(p.name)+'<label>画笔组<select name="group">'+groupOptions(p.group)+'</select></label>';
    ask(remove?"删除画笔":"重命名或移动画笔",html,async f=>{
      const next=remove?null:{...p,name:getName(f),group:f.get("group")};
      await saveData({...own,presets:remove?own.presets.filter(x=>x!==p):own.presets.map(x=>x===p?next:x)});
      if(remove){
        recent=recent.filter(x=>x!==p.id);favoriteIds=favoriteIds.filter(x=>x!==p.id);selected.clear();refresh();remember();renderContent();
      }else{
        for(const state of Object.values(live))if(state.id===p.id){state.name=next.name;state.group=next.group}
        reveal(next);
      }
    },remove?"删除":"确定");
  }
  async function importFiles(files){
    if(!files?.length||importing)return;
    importing=true;
    try{
      await ready;
      const bundle={presets:[],tips:{},groups:[]};
      let skipped=0,abr=false;const errors=[];
      for(const file of files){
        try{
          const res=await store.importFile(file);
          const bytes=Object.values(bundle.tips).reduce((n,t)=>n+t.alpha.length,0)+Object.values(res.tips).reduce((n,t)=>n+t.alpha.length,0);
          if(bytes>store.limits.maxPixels||bundle.presets.length+own.presets.length+res.presets.length>store.limits.maxPresets)throw new Error("画笔库空间不足，请分批导入或删除不用的画笔");
          if(/\.abr$/i.test(file.name))abr=true;
          bundle.presets.push(...res.presets);Object.assign(bundle.tips,res.tips);bundle.groups.push(...res.groups);skipped+=res.skipped||0;
        }catch(err){errors.push(file.name+" · "+err.message)}
      }
      if(bundle.presets.length){
        ensureTool();if(pop.hidden)open("library");
        await append(bundle);
      }
      const status=bundle.presets.length?"已导入 "+bundle.presets.length+" 支画笔"+(skipped?"，跳过 "+skipped+" 项":""):"";
      const note=abr?"ABR 以笔尖和基础参数为主，复杂动态可能有差异。":"";
      const warning=transient?"当前只能在本次使用，请导出画笔备份":"";
      const en=document.documentElement.lang.startsWith("en"),dict=globalThis.caEnglish||{};
      const count=en&&status?"Imported "+bundle.presets.length+" brush"+(bundle.presets.length===1?"":"es")+(skipped?", skipped "+skipped:""):status;
      toast([count,note,errors[0],warning].filter(Boolean).map(s=>en&&dict[s]||s).join(" · "));
    }catch(err){toast(err.message)}finally{importing=false}
  }
  function download(all){
    try{
      const presets=all?own.presets:(selected.size?[...selected].map(byId).filter(Boolean):[byId(live[key()].id)]);
      const blob=store.exportPack({presets,tips:own.tips,groups:all?own.groups:[]});
      const link=document.createElement("a");link.href=URL.createObjectURL(blob);
      link.download=(presets.length>1?"蒲瓜画笔":presets[0].name.replace(/[\\/:*?"<>|]/g,"-"))+".pugua-brushes.json";
      link.click();setTimeout(()=>URL.revokeObjectURL(link.href),15000);
    }catch(err){toast(err.message)}
  }
  function help(){
    ask("画笔与手绘板帮助",'<p>按 B 选画笔，右键或点上方笔尖快速换笔。F5 切换画笔设置。用 [ ] 调大小，按住 Shift 连直线，按住 Alt 临时取色。</p>'+
      '<p>在下方试笔区由轻到重画一笔。笔压始终不变时，请检查手绘板驱动和 Windows Ink。开启「仅用笔绘制」后，手指和鼠标拖动只会平移视图。绘画模式可在「偏好设置 → 仅数位板/触控笔可绘制」中更改。</p>'+
      '<p>可导入 ABR、画笔包和 PNG、JPG、WebP。透明图按透明度取样，白底图使用深色区域。ABR 主要还原笔尖和基础参数。</p>'+
      '<p>按 Ctrl 点选多支画笔后可一起导出。用「新建预设」保存对当前画笔的修改。画笔保存在此浏览器，清除数据前请导出备份。</p>',()=>{},"知道了",form=>form.querySelector("[data-dismiss]").hidden=true);
  }
  let scratch=null,inked=false,reading=null;
  let meterAt=0;
  function meter(e){
    const pen=psPenInput.is(e),raw=clamp(psPenInput.force(e),0,1);
    if(!reading||reading.id!==e.pointerId||e.type==="pointerdown")reading={id:e.pointerId,min:raw,max:raw};
    reading.min=Math.min(reading.min,raw);reading.max=Math.max(reading.max,raw);
    if(pen)for(const pt of psPenInput.packets(e)){
      if(!Number.isFinite(pt.pressure)||!pt.pressure)continue;
      reading.min=Math.min(reading.min,pt.pressure);reading.max=Math.max(reading.max,pt.pressure);
    }
    // 笔压读数不需要每个硬件采样都改一次 DOM；高频改字会触发布局重算并拖慢笔触。
    const now=performance.now();
    if(e.type!=="pointerdown"&&e.type!=="pointerup"&&now-meterAt<80)return;
    meterAt=now;
    const status=pen?"笔压 "+Math.round(raw*100)+"%":e.pointerType==="touch"?"触控 · 固定力度":"鼠标 · 固定力度";
    const val=pen?raw*100:0;
    if(!panel.hidden&&!pop.hidden){
      const textEl=$("ps-ink-meter-text"),rangeEl=$("ps-ink-meter");
      if(textEl.textContent!==status)textEl.textContent=status;
      if(Number(rangeEl.value)!==val)rangeEl.value=val;
    }
    const readout=$("ps-ink-readout");
    if(readout){
      if(readout.hidden!==!pen)readout.hidden=!pen;
      if(pen&&readout.textContent!==status)readout.textContent=status;
    }
  }
  function padReset(demo=false){
    if(scratch)return;
    const r=pad.getBoundingClientRect();
    pad.width=clamp(Math.round(r.width)||440,60,1024);pad.height=clamp(Math.round(r.height)||110,36,400);
    inked=false;cancelAnimationFrame(previewFrame);
    $("ps-ink-meter").value=0;
    $("ps-ink-meter-text").textContent=demo?"模拟笔触 · 在下方试笔":"从轻到重试画";
    if(demo){
      const p=live[key()];
      thumbnail(pad,p,"test",p.colors||p.captureColor?colors().fg:"#ffffff");
    }
  }
  function scheduleDemo(){
    if(pop.hidden||panel.hidden||scratch)return;
    cancelAnimationFrame(previewFrame);previewFrame=requestAnimationFrame(()=>padReset(true));
  }
  function bindPad(){
    psPenInput.bind(pad);
    function paint(){
      const {stroke,base,p}=scratch,ctx=pad.getContext("2d");
      stroke.flush((t,data)=>{
        const c=document.createElement("canvas");c.width=t.w;c.height=t.h;c.getContext("2d").putImageData(new ImageData(data,t.w,t.h),0,0);
        ctx.clearRect(t.x,t.y,t.w,t.h);ctx.drawImage(base,t.x,t.y,t.w,t.h,t.x,t.y,t.w,t.h);
        ctx.save();ctx.globalAlpha=p.opacity/100;ctx.drawImage(c,t.x,t.y);ctx.restore();
      });
    }
    let candidate=null;
    function move(e){
      if(!scratch&&candidate?.pointerId===e.pointerId&&psPenInput.is(e)&&e.buttons&1){
        const first=candidate;candidate=null;
        psPenInput.recognize(first);begin(first);
      }
      if(!scratch||e.pointerId!==scratch.id)return;
      const r=pad.getBoundingClientRect(),events=psPenInput.packets(e);
      for(const pt of events.length?events:[e]){
        scratch.stroke.point((pt.clientX-r.left)*pad.width/r.width,(pt.clientY-r.top)*pad.height/r.height,psPenInput.is(e)&&Number.isFinite(pt.pressure)?pt:psPenInput.is(e)?e:null);
      }
      meter(e);paint();e.preventDefault();
    }
    pad.onpointerdown=e=>{
      if(e.button||scratch)return;
      candidate=null;
      const mouse=e.pointerType!=="touch"&&!e.sourceCapabilities?.firesTouchEvents;
      if(!psPenInput.is(e)&&activePenOnly()&&!(mouse&&tabletMouse?.())){
        if(mouse){candidate=e;pad.setPointerCapture(e.pointerId)}
        $("ps-ink-meter-text").textContent="请使用数位笔试画";return;
      }
      pad.setPointerCapture(e.pointerId);begin(e);
    };
    function begin(e){
      if(!inked)padReset(false);inked=true;
      const p=current(),base=document.createElement("canvas");base.width=pad.width;base.height=pad.height;
      base.getContext("2d").drawImage(pad,0,0);
      const stroke=ink.begin(p,{width:pad.width,height:pad.height,...colors()});
      scratch={id:e.pointerId,p,base,stroke};move(e);
      if(p.build)scratch.timer=setInterval(()=>{if(scratch?.stroke===stroke){stroke.buildup();paint()}},1000/p.buildRate);
    }
    pad.onpointermove=move;
    pad.onpointerup=pad.onpointercancel=pad.onlostpointercapture=e=>{
      if(candidate?.pointerId===e.pointerId)candidate=null;
      if(!scratch||scratch.id!==e.pointerId)return;
      clearInterval(scratch.timer);scratch.stroke.finish();paint();scratch=null;
      if(psPenInput.is(e)&&reading){
        $("ps-ink-meter-text").textContent=reading.min===.5&&reading.max===.5?"笔压固定 50% · 检查驱动":"笔压 "+Math.round(reading.min*100)+"–"+Math.round(reading.max*100)+"%";
      }
    };
  }
  function renderContent(){
    if(pop.hidden)return;
    lazy?.disconnect();
    library.hidden=tab!=="library";panel.hidden=tab!=="settings";
    for(const btn of pop.querySelectorAll("[data-ink-tab]"))btn.setAttribute("aria-pressed",String(btn.dataset.inkTab===tab));
    pop.dataset.tab=tab;
    if(!library.hidden){
      library.querySelector(".ink-search").hidden=!options.search&&!onlyFav;
      library.querySelector('[data-ink-action="favorites"]').setAttribute("aria-pressed",String(onlyFav));
      pop.style.setProperty("--ink-scale",options.scale+"px");$("ps-ink-scale").value=options.scale;
      renderRecent();renderList();
    }else{
      renderSections();sectionContent(false);
      const penOnly=$("ps-ink-pen-only");
      const mode=drawingPenOnly?drawingPenOnly():null;
      penOnly.disabled=mode!==null;
      penOnly.checked=mode!==null?mode:options.penOnly;
      scheduleDemo();
    }
    syncFields();syncBar();fit();
  }
  function fit(x=pop.offsetLeft,y=pop.offsetTop){
    if(pop.hidden)return;
    pop.style.left=clamp(Math.round(x),5,Math.max(5,innerWidth-pop.offsetWidth-5))+"px";
    pop.style.top=clamp(Math.round(y),5,Math.max(5,innerHeight-pop.offsetHeight-5))+"px";
  }
  function close(){
    rangePop.hidden=true;
    if(pop.hidden)return;
    closeMenu();dismiss();pop.hidden=true;lazy?.disconnect();
    if(scratch){clearInterval(scratch.timer);scratch=null}
    if(pop.contains(document.activeElement))document.activeElement.blur();
    cancelAnimationFrame(previewFrame);syncBar();remember();
  }
  function open(target="settings",x,y){
    ensureTool();const first=pop.hidden;
    rangePop.hidden=true;closeMenu();dismiss();tab=target;pop.hidden=false;renderContent();
    const drawing=$("ps-app").classList.contains("is-drawing");
    const r=(drawing?$("ps-draw-bar"):$("ps-brush-pop-btn"))?.getBoundingClientRect();
    if(x!=null||first&&!manualPos){
      const top=y??(r?r.bottom+5:60);
      if(y==null)pop.style.setProperty("--ink-available",Math.max(240,innerHeight-top-7)+"px");
      else pop.style.removeProperty("--ink-available");
      fit(x??(drawing?innerWidth-pop.offsetWidth-10:r?.left??10),top);
    }
  }
  function toggle(target){
    if(!pop.hidden&&tab===target)close();else open(target);
  }
  function command(which){
    if(which!=="menu")closeMenu();
    switch(which){
      case "pin":pinned=!pinned;pop.querySelector('[data-ink-action="pin"]').setAttribute("aria-pressed",String(pinned));break;
      case "menu":openMenu();break;
      case "close":close();break;
      case "new":showNew();break;
      case "group":showGroup();break;
      case "delete":case "rename":editPreset(which==="delete");break;
      case "define":defineTip();break;
      case "import":$("ps-ink-import").click();break;
      case "export":case "export-all":download(which==="export-all");break;
      case "favorites":onlyFav=!onlyFav;renderContent();break;
      case "help":help();break;
      case "clear":case "demo":padReset(which==="demo");break;
      case "reset":apply(key(),byId(live[key()].id)||defaults[0],{reset:true});break;
    }
  }
  function enable(k,v){
    const init={scattering:{scatter:45},colors:{colorJitter:35},dynamics:{sizeControl:"pressure"},transfer:{opacityControl:"pressure"},smoothing:{smooth:20},pose:{}};
    const p=live[key()],changes={[k]:v};
    if(v&&init[k]&&Object.keys(init[k]).every(n=>!p[n]||p[n]==="off")){
      if(k!=="dynamics"||!p.sizeJitter&&!p.angleJitter&&!p.roundJitter)Object.assign(changes,init[k]);
    }
    if(k==="protect"&&v)changes.texture=true;
    mutate(changes);syncSections();
  }
  function bind(){
    for(const btn of pop.querySelectorAll("[data-ink-action]")){
      const cmd=btn.dataset.inkAction;
      if(!btn.textContent.trim()){btn.innerHTML=icon(cmd);btn.ariaLabel=btn.title}
    }
    $("ps-ink-quick-fields").innerHTML=numeric("size",true)+numeric("hard",true);
    bindWheel(library.querySelector(".ink-wheel"));bindPad();
    $("ps-ink-import").onchange=e=>{const files=Array.from(e.target.files);e.target.value="";importFiles(files)};
    $("ps-ink-pen-only").onchange=e=>{options.penOnly=e.target.checked;remember()};
    $("ps-ink-search").oninput=()=>{selected.clear();renderList()};
    $("ps-ink-scale").oninput=e=>{options.scale=+e.target.value;pop.style.setProperty("--ink-scale",options.scale+"px");later()};
    pop.addEventListener("dragover",e=>{if(e.dataTransfer?.types.includes("Files")){e.preventDefault();e.dataTransfer.dropEffect="copy";pop.classList.add("ink-drag")}});
    pop.addEventListener("dragleave",e=>{if(!pop.contains(e.relatedTarget))pop.classList.remove("ink-drag")});
    pop.addEventListener("drop",e=>{e.preventDefault();e.stopPropagation();pop.classList.remove("ink-drag");importFiles(Array.from(e.dataTransfer.files))});
    pop.addEventListener("contextmenu",e=>{if(!e.target.closest("input"))e.preventDefault()});
    pop.addEventListener("click",e=>{
      const b=e.target.closest("button");
      if(!b||b.disabled)return;
      const data=b.dataset;
      if(data.inkTab){tab=data.inkTab;renderContent();return}
      if(data.inkAction||data.menuCmd){command(data.inkAction||data.menuCmd);return}
      if(data.inkSection){
        section=data.inkSection;
        if(section!=="tip"&&!live[key()][section])enable(section,true);
        syncSections();lazy?.disconnect();sectionContent();return;
      }
      if(data.inkLock){
        const k=data.inkLock;locked=locked.includes(k)?locked.filter(x=>x!==k):[...locked,k];syncSections();remember();
      }
    });
    pop.addEventListener("input",e=>{
      const el=e.target,k=el.dataset.inkVal;
      if(!k)return;
      if(el.type==="number"&&(el.value===""||el.validity.badInput))return;
      const value=el.type==="checkbox"?el.checked:el.tagName==="SELECT"?el.value:Number(el.value);
      const changes={[k]:value};
      if(fields.contains(el)&&section!=="tip"){
        changes[section]=true;
        if(section==="protect")changes.texture=true;
      }
      mutate(changes);if(!panel.hidden)syncSections();
      if(k.endsWith("Control"))sectionContent(false);
    });
    pop.addEventListener("change",e=>{
      const el=e.target,{inkEnable:k,pref}=el.dataset;
      if(el.dataset.inkVal&&el.type==="number")el.value=live[key()][el.dataset.inkVal];
      if(k){section=k;enable(k,el.checked);lazy?.disconnect();sectionContent()}
      if(pref){
        options[pref]=el.checked;
        if(!options.name&&!options.stroke&&!options.tip)options.name=true;
        if(!options.search){$("ps-ink-search").value="";onlyFav=false}
        renderContent();remember();
        menu.querySelector('[data-pref="name"]').checked=options.name;
      }
    });
    pop.addEventListener("keydown",e=>{
      if(e.isComposing)return;
      if(e.key==="Escape"){
        e.preventDefault();e.stopPropagation();
        if(!prompt.hidden)dismiss();else if(!menu.hidden)closeMenu();else close();
      }else if(e.key!=="F5"&&(e.target.closest("input,select")||!prompt.hidden))e.stopPropagation();
    });
    document.addEventListener("pointerdown",e=>{
      if(!rangePop.contains(e.target)&&!e.target.closest("[data-ink-drop]"))rangePop.hidden=true;
      if(pop.hidden)return;
      if(!menu.hidden&&!menu.contains(e.target)&&!e.target.closest('[data-ink-action="menu"]'))closeMenu();
      if(pop.contains(e.target)||e.target.closest("#ps-brush-pop-btn,#ps-ink-bar-settings,#ps-draw-bar"))return;
      if(!prompt.hidden){e.preventDefault();e.stopPropagation();dismiss();return}
      if(!pinned)close();
    },true);
    const header=$("ps-ink-title");
    header.onpointerdown=e=>{
      if(e.button||e.target.closest("button"))return;
      const r=pop.getBoundingClientRect(),dx=e.clientX-r.left,dy=e.clientY-r.top;
      header.setPointerCapture(e.pointerId);e.preventDefault();manualPos=true;
      header.onpointermove=ev=>{if(ev.pointerId===e.pointerId)fit(ev.clientX-dx,ev.clientY-dy)};
      header.onlostpointercapture=()=>{header.onpointermove=null};
    };
    window.addEventListener("resize",()=>{rangePop.hidden=true;pop.style.removeProperty("--ink-available");fit();if(!pop.hidden&&!panel.hidden&&!inked)scheduleDemo()});
    window.addEventListener("pagehide",remember);
    ready=store.load().then(data=>{
      trackTips(data);
      for(const which of ["brush","eraser"]){
        const cfg=saved?.live?.[which];
        if(byId(cfg?.id)&&(!cfg.tip||ink.nib(cfg.tip))){live[which]=ink.normalize(cfg);updateOpts(which)}
      }
    }).catch(()=>{transient=true}).finally(()=>{
      hasLoaded=true;if(!pop.hidden)renderContent();if($("ps-brush-pop-btn"))refresh();
    });
  }
  // Expose immutable names and resolve the original preset on selection.
  // This keeps imported tips, protected settings and recent brushes shared.
  const palette={
    rows:()=>[...defaults,...own.presets].map(p=>({id:p.id,name:p.name,group:p.group,size:p.size,
      recent:recent.indexOf(p.id),favorite:favoriteIds.includes(p.id)})),
    sample(canvas,id,color){const p=byId(id);if(p)thumbnail(canvas,p,"stroke",color)},
    select(id){const p=byId(id);if(!p)return false;selected.clear();apply(key(),p);return true},
    restore(which,snapshot){
      const p=ink.normalize(snapshot);
      if(p.shape==="sample"&&!ink.nib(p.tip))return false;
      if(p.dual&&!["round","square"].includes(p.dualTip)&&!ink.nib(p.dualTip))return false;
      selected.clear();apply(which,p,{reset:true});return true;
    },
    update:patch=>mutate(patch)
  };
  return {palette,bind,toolbar,bindBar,readBar,current,open,close,toggle,opened:()=>!pop.hidden,used,meter,penOnly:()=>activePenOnly(),importFiles,defineTip,backup:()=>own.presets.length?download(true):toast("尚未保存自定义画笔")};
}
