/* Input profiles are separate from artwork. One setting per physical trigger
   makes simultaneous assignments unambiguous and keeps the two editors in sync. */
const psDrawCommands={
  eyedropper:"吸管",eraser:"橡皮擦",brush:"画笔",mixer:"涂抹",pencil:"铅笔",pick:"图层选择",
  switchEraser:"画笔与橡皮擦切换",quickTools:"快捷工具",quick:"速选菜单",plus:"新建图层",undo:"撤销",redo:"重做",swap:"交换颜色",layers:"图层",color:"颜色",
  flipV:"垂直翻转",flipH:"水平翻转",clearLayer:"清除图层",merge:"向下合并",copy:"拷贝",copyAll:"拷贝画布",paste:"粘贴",cut:"剪切",
  assist:"辅助绘图",shape:"速创形状",fullscreen:"全屏",clipboard:"拷贝并粘贴",
  library:"画笔库",settings:"画笔设置",fit:"适合屏幕",mirror:"对称绘画",lasso:"选区工具",move:"变换工具",none:"无"
};
const psQuickPresets=[
  ["plus","flipH","copy","merge","clearLayer","flipV"],
  ["brush","eraser","redo","mixer","undo","eyedropper"],
  ["layers","color","paste","pick","copy","plus"]
];
const psDrawShortcuts={
  modifyTap:"eyedropper",modifyHold:"quick",modifyDouble:"switchEraser",modifyTouch:"eyedropper",modifyPen:"eyedropper",
  touch:"none",pen:"none",touchHold:"eyedropper",penHold:"quickTools",squeeze:"quick",doubleTap:"switchEraser",
  swipe3:"clipboard",tap4:"fullscreen",scrub3:"clearLayer"
};
const psModifyTouch=["eyedropper","eraser","brush","mixer","pencil","pick","assist","quick","clipboard","none"];
const psGestureFlags={taps:true,pinch:true,pencilRoll:true,rotate:true,drawHold:true,autoFull:false,hoverAdjust:false};
const psGestureDelays={eyedropper:.4,shape:.65,quick:.4,fullscreen:.66,clearLayer:.4,clipboard:.4,pick:.4,pen:.52};
function psReadGesturePrefs(prefs,stored){
  const valid=(v,list)=>typeof v==="string"&&Object.hasOwn(psDrawCommands,v)&&(!list||list.includes(v));
  const limits={modifyTouch:psModifyTouch,modifyPen:psModifyTouch,pen:["mixer","eraser","assist","none"],
    touch:["mixer","eraser","assist","eyedropper","shape","quick","fullscreen","clipboard","pick","none"],
    touchHold:["eyedropper","quick","clearLayer","clipboard","pick","none"],scrub3:["clearLayer","none"]};
  for(const [k,v] of Object.entries(psDrawShortcuts))prefs[k]=valid(stored[k],limits[k])?stored[k]:v;
  for(const [k,v] of Object.entries(psGestureFlags))prefs[k]=typeof stored[k]==="boolean"?stored[k]:v;
  prefs.delays={};
  for(const [k,v] of Object.entries(psGestureDelays)){
    const d=stored.delays?.[k];prefs.delays[k]=Number.isFinite(d)?Math.max(.1,Math.min(1.5,d)):v;
  }
  prefs.quickIndex=[0,1,2].includes(stored.quickIndex)?stored.quickIndex:0;
  prefs.quickSets=psQuickPresets.map((row,i)=>row.map((v,j)=>{
    const k=stored.quickSets?.[i]?.[j]??(!i?stored["quick"+j]:null);
    return valid(k)&&k!=="quick"?k:v;
  }));
  prefs.follow=stored.follow!==false;
  const p=stored.pressurePoints;
  prefs.pressurePoints=Array.isArray(p)&&p.length>=2&&p.length<=12&&p[0]?.[0]===0&&p.at(-1)?.[0]===1&&
    p.every((a,i)=>Array.isArray(a)&&a.length===2&&a.every(n=>Number.isFinite(n)&&n>=0&&n<=1)&&(!i||a[0]>=p[i-1][0]+.009))?p:[[0,0],[1,1]];
}

// Shape-preserving cubic Hermite segments, sampled once on edits. The brush
// and the graph use the same values, including non-linear or inverted profiles.
function psPressureLookup(points){
  const n=points.length,slopes=[],m=[],out=new Float32Array(257);
  for(let i=0;i<n-1;i++)slopes.push((points[i+1][1]-points[i][1])/(points[i+1][0]-points[i][0]));
  m[0]=slopes[0];m[n-1]=slopes.at(-1);
  for(let i=1;i<n-1;i++){
    const a=slopes[i-1],b=slopes[i];
    m[i]=a*b<=0?0:2*a*b/(a+b);
  }
  let j=0;
  for(let i=0;i<=256;i++){
    const x=i/256;while(j<n-2&&x>points[j+1][0])j++;
    const [x0,y0]=points[j],[x1,y1]=points[j+1],h=x1-x0,t=(x-x0)/h;
    out[i]=Math.max(0,Math.min(1,y0+(y1-y0)*t*t*(3-2*t)+h*t*(1-t)*((1-t)*m[j]-t*m[j+1])));
  }
  return out;
}
function psPressureEditor(prefs,save){
  let table,points;
  const clamp=(v,l=0,h=1)=>Math.min(h,Math.max(l,v));
  function refresh(){
    points=prefs.pressurePoints;table=psPressureLookup(points);
  }
  refresh();
  function sample(p){
    if(points!==prefs.pressurePoints)refresh();
    if(!p)return 0;
    const x=clamp(p)*256,i=x|0;
    return i===256?table[i]:table[i]+(x-i)*(table[i+1]-table[i]);
  }
  function mount(host){
    let active=-1,drag=null;
    const line=host.querySelector("path"),controls=host.querySelector(".draw-curve-controls");
    const status=host.parentNode.querySelector(".draw-curve-value"),remove=host.parentNode.querySelector("[data-curve-remove]");
    function paint(){
      refresh();let path="M0 "+(256*(1-table[0]));
      for(let i=1;i<=256;i++)path+=" L"+i+" "+(256*(1-table[i])).toFixed(2);
      line.setAttribute("d",path);
      while(controls.children.length>points.length)controls.lastChild.remove();
      points.forEach(([x,y],i)=>{
        let b=controls.children[i];
        if(!b){
          b=document.createElement("button");b.type="button";b.dataset.curveNode=i;
          b.setAttribute("role","slider");b.setAttribute("aria-valuemin","0");b.setAttribute("aria-valuemax","100");
          controls.append(b);
        }
        b.style.left=x*100+"%";b.style.top=(1-y)*100+"%";b.classList.toggle("current",i===active);
        b.setAttribute("aria-label","压力控制点 "+(i+1));b.setAttribute("aria-valuenow",Math.round(y*100));
        b.setAttribute("aria-valuetext",Math.round(x*100)+"% → "+Math.round(y*100)+"%");
      });
      remove.disabled=active<=0||active>=points.length-1;
      status.textContent=active<0?"":Math.round(points[active][0]*100)+"% → "+Math.round(points[active][1]*100)+"%";
    }
    function pos(e){
      const b=host.getBoundingClientRect();return [clamp((e.clientX-b.left)/b.width),clamp(1-(e.clientY-b.top)/b.height)];
    }
    function apply(x,y){
      const i=active;if(!points[i])return;
      points[i]=[i===0?0:i===points.length-1?1:clamp(x,points[i-1][0]+.01,points[i+1][0]-.01),clamp(y)];
      paint();
    }
    function erase(){
      if(active>0&&active<points.length-1){points.splice(active,1);active=-1;paint();save()}
    }
    host.onpointerdown=e=>{
      if(e.button||drag)return;
      e.preventDefault();e.stopPropagation();
      const [x,y]=pos(e),b=host.getBoundingClientRect(),target=e.target.closest("[data-curve-node]");
      let i=target?Number(target.dataset.curveNode):points.findIndex(([a,c])=>Math.hypot(x-a,y-c)*b.width<12);
      const old=points.map(p=>[...p]);
      if(i<0){
        i=points.findIndex(([a])=>a>x);if(i<0)i=points.length-1;
        if(!i||x-points[i-1][0]<.01)i=Math.max(0,i-1);
        else if(points[i][0]-x>=.01&&points.length<12)points.splice(i,0,[x,y]);
        else if(points.length>=12)return;
      }
      active=i;drag={id:e.pointerId,old};host.setPointerCapture(e.pointerId);paint();
    };
    host.onpointermove=e=>{if(e.pointerId===drag?.id){e.preventDefault();apply(...pos(e))}};
    host.onpointerup=e=>{if(e.pointerId===drag?.id){drag=null;save()}};
    host.onpointercancel=host.onlostpointercapture=e=>{
      if(e.pointerId!==drag?.id)return;prefs.pressurePoints=drag.old;drag=null;active=-1;paint();
    };
    host.oncontextmenu=e=>{
      e.preventDefault();const b=e.target.closest("[data-curve-node]");if(b){active=+b.dataset.curveNode;erase()}
    };
    host.onkeydown=e=>{
      const b=e.target.closest("[data-curve-node]");if(!b)return;
      active=+b.dataset.curveNode;
      if(["Backspace","Delete"].includes(e.key)){erase();e.preventDefault();e.stopPropagation();return}
      if(!e.key.startsWith("Arrow"))return;
      e.stopPropagation();e.preventDefault();
      const [x,y]=points[active],step=e.shiftKey?.05:.01;
      apply(x+(e.key==="ArrowLeft"?-step:e.key==="ArrowRight"?step:0),y+(e.key==="ArrowDown"?-step:e.key==="ArrowUp"?step:0));save();
    };
    remove.onclick=erase;paint();
  }
  return {mount,sample};
}

// Rows are generated from the same trigger keys that the pointer router uses.
function createPsGestureEditor(ui,api,prefs,edit){
  const custom={
    assist:"M12 2 22 8v9l-10 5-10-5V8ZM2 8l10 5 10-5M12 13v9",
    shape:"M7 20a9 9 0 1 1 10 0M9 21l3-5 3 5z",
    quick:"M2 10h6m-6 4h6M16 10h6m-6 4h6M9 7h6M9 17h6",
    fullscreen:"M3 4h18v16H3ZM6 8h12M7 11v6",clearLayer:"M2 5h20v14H2zM7 12l3 3 7-7",
    clipboard:"M9 5V3h6v2M7 6V5h12v14h-2M4 8h11v13H4z",pick:"M2 5h20v3H2zM6 11h16v3H6zM6 17h16v3H6z",
    hover:"M9 2h6l-2 13h-2zM9 18q3 2 6 0M6 20q6 4 12 0",
    general:"M12 4v-2m0 20v-2M4 12H2m20 0h-2M6 6 5 5m14 14-1-1M6 18l-1 1M19 5l-1 1M12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8"
  };
  const icon=k=>custom[k]?'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+custom[k]+'"/></svg>':ui.svg(k);
  const tabs={
    mixer:["涂抹","touch pen modifyTouch modifyPen"],eraser:["擦除","touch pen modifyTouch modifyPen"],
    assist:["辅助绘图","modifyTap touch pen modifyTouch modifyPen doubleTap"],
    eyedropper:["吸管","modifyTap touch modifyTouch modifyPen doubleTap squeeze touchHold"],
    shape:["速创形状","modifyTap touch swipe3 tap4 doubleTap squeeze drawHold"],
    quick:["速选菜单","modifyTap touch modifyTouch modifyPen swipe3 tap4 doubleTap squeeze touchHold"],
    fullscreen:["全屏","touch swipe3 tap4 doubleTap autoFull"],
    clearLayer:["清除图层","scrub3 swipe3 tap4 doubleTap touchHold"],
    clipboard:["拷贝并粘贴","modifyTap touch modifyTouch modifyPen swipe3 tap4 doubleTap squeeze touchHold"],
    pick:["图层选择","touch modifyTouch modifyPen squeeze touchHold"],
    hover:["悬停","hoverAdjust"],general:["常规","inputPrefs taps rotate model pencilRoll"]
  };
  const triggers={modifyTap:"轻点 ▢",touch:"触摸",pen:"Apple Pencil",modifyTouch:"▢ + 触摸",modifyPen:"▢ + Apple Pencil",
    doubleTap:"Apple Pencil 轻点两下",squeeze:"Apple Pencil 轻捏",touchHold:"触摸并按住",swipe3:"三指滑动",
    tap4:"四指轻点",drawHold:"绘制并按住",autoFull:"自动全屏",scrub3:"三指前后擦触",hoverAdjust:"触摸",
    taps:"禁用撤销并重做",rotate:"捏合缩放旋转",model:"启用 3D 手指绘画",pencilRoll:"使用 Apple Pencil Pro 侧旋笔刷"};
  const notes={taps:"双指和三指轻点将不会撤销或重做",
    rotate:"捏合缩放手势也可以旋转画布",model:"仅适用于 3D 模型，当前编辑器使用平面画布",
    pencilRoll:"在支持侧旋的设备上，转动笔杆即可旋转笔尖",drawHold:"画出线条或闭合轮廓后停笔，将笔画转成形状",
    autoFull:"连续绘画时隐藏界面，停笔后恢复",hoverAdjust:"将 Apple Pencil 悬停，用一根手指上下滑动调整不透明度，用双指捏合调整笔刷尺寸",
    scrub3:"三个手指在画布上来回擦动，清除当前图层"};
  const actions={mixer:"涂抹",eraser:"擦除",assist:"启用辅助绘图",eyedropper:"调用吸管",shape:"将上一笔转成形状",
    quick:"打开速选菜单",fullscreen:"切换全屏",clearLayer:"清除当前图层",clipboard:"打开拷贝并粘贴菜单",pick:"选择触点下的图层"};
  const intro={modifyTap:"轻点 ▢ 即可",touch:"用一根手指触摸即可",pen:"用 Apple Pencil 即可",modifyTouch:"按住 ▢ 并用一根手指触摸即可",
    modifyPen:"按住 ▢ 并用 Apple Pencil 触碰即可",doubleTap:"轻点两下兼容的 Apple Pencil 即可",squeeze:"轻捏兼容的 Apple Pencil 即可",
    touchHold:"将一根手指按在画布上即可",swipe3:"三个手指向下划动即可",tap4:"四个手指轻点即可"};
  let current="mixer",dialog,detail,live,hideNotice;
  const flag=k=>Object.hasOwn(psGestureFlags,k);
  function enabled(k){return flag(k)?k==="taps"?!prefs[k]:prefs[k]:prefs[k]===current}
  const delayRow=()=>`<label class="dg-delay"><span>延迟</span><input type="range" min=".1" max="1.5" step=".01" aria-label="延迟" value="${prefs.delays[current]}"><output></output></label>`;
  function showDelay(){
    const slider=detail.querySelector("input[type=range]");if(!slider)return;
    const update=()=>{
      const value=+slider.value;
      slider.nextElementSibling.textContent=value.toFixed(2)+"s";
      slider.style.setProperty("--amount",100*(value-.1)/1.4+"%");
      prefs.delays[current]=value;
    };
    slider.oninput=update;slider.onchange=ui.save;update();
  }
  function row(k){
    if(k==="inputPrefs"){
      // Painting input is a preference, not a second, inverted gesture switch.
      const mode=prefs.stylusOnly?"默认平移画布":"默认使用当前工具绘画";
      const assigned=prefs.touch==="none"?"":'<small><span>单指触摸已分配给</span> '+psDrawCommands[prefs.touch]+'</small>';
      return '<div class="dg-row"><button type="button" data-input-prefs><span><b>手指与鼠标</b><small>'+mode+'</small>'+assigned+
        '</span><span class="dg-link"><span>偏好设置</span><span aria-hidden="true">›</span></span></button></div>';
    }
    const on=enabled(k),hasDelay=["drawHold","autoFull","touchHold"].includes(k);
    let desc=notes[k]||intro[k]+actions[current];
    if(current==="assist"&&["modifyTap","doubleTap"].includes(k))desc=intro[k]+"在当前图层切换绘图辅助";
    if(k==="modifyTap"&&current==="eyedropper")desc="轻点 ▢ 调用或退出吸管";
    if(k==="pick"||current==="pick"&&k==="squeeze")desc="轻捏选择笔尖下的图层，无悬停位置时再轻点画布";
    return '<div class="dg-row"><button type="button" role="switch" data-gesture="'+k+'" aria-checked="'+!!on+'"'+
      (k==="model"?" disabled":"")+'><span><b>'+triggers[k]+'</b><small>'+desc+'</small></span><i aria-hidden="true"></i></button>'+
      (hasDelay&&on?delayRow():"")+'</div>';
  }
  function render(focusKey){
    const [name,options]=tabs[current];
    const old=detail.scrollTop;
    for(const b of dialog.querySelectorAll("[data-category]"))b.setAttribute("aria-selected",String(b.dataset.category===current));
    dialog.querySelector("h2").textContent=current==="general"?name:"自定义"+name;
    detail.innerHTML='<div class="dg-card">'+options.split(" ").map(row).join("")+'</div>'+
      (current==="general"?'<button type="button" class="dg-reset" data-reset>重置为默认设置</button>':"");
    detail.scrollTop=focusKey?old:0;
    if(focusKey)detail.querySelector('[data-gesture="'+focusKey+'"]')?.focus({preventScroll:true});
    showDelay();
  }
  function notice(msg){
    live.textContent=msg;live.hidden=false;clearTimeout(hideNotice);hideNotice=setTimeout(()=>live.hidden=true,2400);
  }
  function select(k){
    current=k;dialog.classList.add("dg-detail-open");render();
  }
  function open(){
    if(!dialog){
      dialog=document.createElement("dialog");dialog.id="ps-gesture-controls";dialog.setAttribute("aria-label","手势控制");
      dialog.innerHTML='<div class="dg-layout"><aside><h1>手势控制</h1><nav role="tablist" aria-label="手势控制">'+
        Object.entries(tabs).map(([k,[name]])=>'<button type="button" role="tab" data-category="'+k+'">'+icon(k)+'<span>'+name+'</span></button>').join("")+
        '</nav><button type="button" class="dg-shortcuts" data-shortcuts>'+icon("settings")+'<span>侧栏与笔杆快捷键</span><span>›</span></button></aside>'+
        '<main><header><button type="button" data-list aria-label="返回">‹</button><h2></h2></header><div class="dg-detail" role="tabpanel"></div></main>'+
        '<button type="button" class="dg-done" aria-label="完成"><svg viewBox="0 0 24 24" width="24" height="24"><path d="m5 12 5 5 9-10" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" fill="none"/></svg></button>'+
        '<output role="status" hidden></output></div>';
      document.body.append(dialog);
      detail=dialog.querySelector(".dg-detail");live=dialog.querySelector("output[role=status]");
      dialog.onclose=()=>{ui.save();ui.sync()};
      dialog.onclick=e=>{
        const b=e.target.closest("button");if(!b||b.disabled)return;
        if(b.classList.contains("dg-done")){dialog.close();return}
        if(b.hasAttribute("data-input-prefs")){dialog.close();ui.showInputPrefs();return}
        if(b.hasAttribute("data-shortcuts")){dialog.close();ui.showShortcuts();return}
        if(b.hasAttribute("data-list")){dialog.classList.remove("dg-detail-open");return}
        if(b.dataset.category){select(b.dataset.category);return}
        if(b.hasAttribute("data-reset")){
          Object.assign(prefs,psGestureFlags,psDrawShortcuts,{delay:.85,delays:{...psGestureDelays},quickIndex:0,quickSets:psQuickPresets.map(a=>a.slice())});
          ui.save();ui.sync();render();notice("已恢复默认手势");return;
        }
        const k=b.dataset.gesture;if(!k)return;
        const was=prefs[k];
        if(flag(k))edit(k,!was);
        else{
          const val=enabled(k)?"none":current;
          if(val!=="none"&&was!=="none")notice(triggers[k]+" · "+psDrawCommands[was]+" → "+tabs[current][0]);
          edit(k,val);
        }
        if(k==="rotate"&&prefs.rotate)edit("pinch",true);
        ui.sync();render(k);
      };
    }
    dialog.classList.remove("dg-detail-open");live.hidden=true;render();dialog.showModal();
    dialog.querySelector('[data-category="'+current+'"]')?.focus({preventScroll:true});
  }
  return {open};
}

// Fit simple gestures to their geometry in document coordinates. Reject very
// short marks and scribbles instead of snapping every pause in a brush stroke.
function psInkShape(trace,scale=1){
  const p=[];
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity,total=0;
  const distance=(a,b)=>Math.hypot(b.x-a.x,b.y-a.y);
  for(const point of trace||[]){
    if(!point)continue;
    const {x,y,pen}=point,d=p.length?distance(p.at(-1),point):0;
    if(p.length&&d*scale<.25)continue;
    total+=d;p.push({x,y,pen,t:total});
    x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);
  }
  const a=p[0],b=p.at(-1),w=x1-x0,h=y1-y0,span=Math.max(w,h);
  if(p.length<2||span*scale<10||total>span*5.6)return null;
  function path(vertices,kind){
    const out=[],lengths=[0];
    for(let i=1;i<vertices.length;i++)lengths.push(lengths[i-1]+distance(vertices[i-1],vertices[i]));
    let j=1;
    function sample(k,u){
      const l=vertices[k-1],r=vertices[k],t=(lengths[k-1]*(1-u)+lengths[k]*u)*total/lengths.at(-1);
      while(j<p.length-1&&p[j].t<t)j++;
      const pen=p[t-p[j-1].t<=p[j].t-t?j-1:j].pen;
      out.push({x:l.x+(r.x-l.x)*u,y:l.y+(r.y-l.y)*u,pen});
    }
    sample(1,0);
    for(let k=1;k<vertices.length;k++){
      const n=Math.min(300,Math.max(1,Math.ceil(distance(vertices[k-1],vertices[k])*scale/5)));
      for(let i=1;i<=n;i++)sample(k,i/n);
    }
    return {kind,points:out};
  }
  const chord=distance(a,b);
  if(chord>span*.34){
    if(total>chord*1.65)return null;
    const dx=b.x-a.x,dy=b.y-a.y;
    const deviations=p.map(q=>((q.y-a.y)*dx-(q.x-a.x)*dy)/chord);
    let max=0;
    for(const v of deviations)if(Math.abs(v)>Math.abs(max))max=v;
    if(Math.abs(max)<chord*.12)return path([a,b],"直线");
    // Fit a quadratic with fixed endpoints by least squares.
    let nx=0,ny=0,den=0;
    for(const q of p){
      const t=q.t/total,u=1-t,k=2*u*t;
      nx+=k*(q.x-u*u*a.x-t*t*b.x);ny+=k*(q.y-u*u*a.y-t*t*b.y);den+=k*k;
    }
    if(!den)return null;
    const arc=t=>({x:(1-t)**2*a.x+2*t*(1-t)*nx/den+t*t*b.x,y:(1-t)**2*a.y+2*t*(1-t)*ny/den+t*t*b.y});
    if(p.reduce((sum,q)=>sum+distance(q,arc(q.t/total)),0)>p.length*span*.09)return null;
    return path(Array.from({length:49},(_,i)=>arc(i/48)),"弧线");
  }
  if(p.length<4||Math.min(w,h)<span*.1||total<span*1.7)return null;
  // Split a closed stroke at opposite points so starting midway along an
  // edge doesn't create an extra corner.
  const n=p.length,far=i=>p.reduce((j,q,k)=>distance(p[i],q)>distance(p[i],p[j])?k:j,0);
  const first=far(0),opposite=far(first),stop=opposite>first?opposite:opposite+n,corners=[];
  function simplify(i,j,depth=0){
    const l=p[i%n],r=p[j%n],length=distance(l,r)||1;
    let split=-1,err=.052*span;
    if(depth<5)for(let k=i+1;k<j;k++){
      const q=p[k%n],d=Math.abs((q.y-l.y)*(r.x-l.x)-(q.x-l.x)*(r.y-l.y))/length;
      if(d>err){split=k;err=d}
    }
    if(split<0){corners.push(l);return}
    simplify(i,split,depth+1);simplify(split,j,depth+1);
  }
  simplify(first,stop);simplify(stop,first+n);
  if(corners.length===3)return path([...corners,corners[0]],"三角形");
  if(corners.length===4){
    const [l,r,z,t]=corners;
    const angle=Math.atan2(r.y-l.y+z.y-t.y,r.x-l.x+z.x-t.x);
    const c=Math.cos(angle),s=Math.sin(angle);
    const center={x:(l.x+r.x+z.x+t.x)/4,y:(l.y+r.y+z.y+t.y)/4};
    const u=((r.x-l.x+z.x-t.x)*c+(r.y-l.y+z.y-t.y)*s)/4;
    const v=((t.y-l.y+z.y-r.y)*c-(t.x-l.x+z.x-r.x)*s)/4;
    const box=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>({x:center.x+c*u*x-s*v*y,y:center.y+s*u*x+c*v*y}));
    const pts=box.every((q,i)=>distance(q,corners[i])<span*.1)?box:corners;
    return path([...pts,pts[0]],pts===box?"矩形":"四边形");
  }
  const rx=w/2,ry=h/2,cx=x0+rx,cy=y0+ry;
  const error=p.reduce((sum,q)=>sum+Math.abs(Math.hypot((q.x-cx)/rx,(q.y-cy)/ry)-1),0)/n;
  if(error>.16)return null;
  const start=Math.atan2((a.y-cy)/ry,(a.x-cx)/rx);
  const direction=Math.sign(p.reduce((sum,q,i)=>sum+(q.x-cx)*(p[(i+1)%n].y-cy)-(q.y-cy)*(p[(i+1)%n].x-cx),0))||1;
  return path(Array.from({length:129},(_,i)=>{
    const t=start+direction*2*Math.PI*i/128;return {x:cx+rx*Math.cos(t),y:cy+ry*Math.sin(t)};
  }),"椭圆");
}
