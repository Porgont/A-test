// The preview is isolated from layer pixels. One drag is one local undo step.
// Only confirmation writes a full-resolution result into the document history.
function openPsSpatialEditor({kind,source,initial,defaults,rgb,allowGPU,tail,scope,apply}){
  const op=psSpatialFilters,def=op.defs[kind]||window.PsOptics.defs[kind];
  const {pw:w,ph:h,width,height,data}=source,tools=op.tools(kind);
  const liquify=kind==="liquify",vanish=kind==="vanishing",optical=!liquify&&!vanish;
  const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
  const el=(tag,cls="",text="")=>{
    const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n;
  };
  const dialog=el("dialog","ps-modal");dialog.id="ps-spatial";
  dialog.dataset.filter=kind;dialog.setAttribute("aria-labelledby","ps-sp-title");
  dialog.innerHTML=`<header>
      <h3 id="ps-sp-title"></h3>
      <div class="ps-sp-steps"></div>
      <div class="ps-sp-view"></div>
      <label><input type="checkbox" data-sp="original">原图</label>
    </header>
    <div class="ps-sp-body">
      <section class="ps-sp-stage" tabindex="0" aria-label="滤镜预览">
        <div class="ps-sp-stack"><canvas class="ps-sp-image"></canvas><canvas class="ps-sp-lines"></canvas></div>
        <i class="ps-sp-cursor" hidden></i>
      </section>
      <aside><div class="ps-sp-tools"></div>
        <p class="ps-sp-help"></p>
        <div class="ps-sp-settings"></div>
      </aside>
    </div>
    <footer><span role="status"></span>
      <button type="button" data-sp="reset" class="ps-btn">重置</button>
      <button type="button" data-sp="cancel" class="ps-btn">取消</button>
      <button type="button" data-sp="apply" class="ps-btn primary">确定</button>
    </footer>`;
  const get=q=>dialog.querySelector(q),cmd=id=>get('[data-sp="'+id+'"]');
  const stage=get(".ps-sp-stage"),stack=get(".ps-sp-stack"),lines=get(".ps-sp-lines"),cursor=get(".ps-sp-cursor");
  const toolbar=get(".ps-sp-tools"),settings=get(".ps-sp-settings"),help=get(".ps-sp-help");
  const status=get('[role=status]'),before=cmd("original"),ok=cmd("apply");
  const image=get(".ps-sp-image"),out=image.getContext("2d"),ink=lines.getContext("2d");
  const raw=new ImageData(data,w,h);
  for(const c of [image,lines]){c.width=w;c.height=h}
  Object.assign(stack.style,{width:w+"px",height:h+"px"});
  get("h3").textContent=def.name;
  const paths={
    undo:"M9 5 4 10l5 5M4 10h10a5 5 0 1 1 0 10h-4",
    redo:"m15 5 5 5-5 5m5-5H10a5 5 0 1 0 0 10h4",
    plus:"M5 12h14M12 5v14",minus:"M5 12h14",close:"M6 6l12 12M6 18 18 6",
    push:"M3 4c11 3 11 13 0 16M9 12h12m-5-5 5 5-5 5",
    restore:"M3 5v6h6M3 11a9 9 0 1 1 2 7M12 8v5l3 1",
    twirl:"M13 12c0 2-4 2-4-1 0-5 8-5 8 1 0 8-13 8-13-1C4 1 21-1 21 12a10 10 0 0 1-7 10",
    pinch:"M3 3l6 6H4m5 0V4m12-1-6 6h5m-5 0V4M3 21l6-6H4m5 0v5m12 1-6-6h5m-5 0v5",
    bloat:"M9 9 3 3h5M3 3v5m12 1 6-6h-5m5 0v5M9 15l-6 6h5m-5 0v-5m12-1 6 6h-5m5 0v-5",
    freeze:"M12 2v20M3 7l18 10M3 17 21 7M9 4l3 3 3-3m-6 16 3-3 3 3M3 11l4-2-1-4m-3 8 4 2-1 4m15-8-4-2 1-4m3 8-4 2 1 4",
    thaw:"M12 2C9 7 5 11 5 15a7 7 0 0 0 14 0c0-4-4-8-7-13Zm-3 13q0 3 3 3",
    plane:"m3 5 18-2v18L3 17ZM3 11l18 1M11 4v15",
    source:"M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0M12 2v6m0 8v6M2 12h6m8 0h6",
    stamp:"M4 17v-2c0-3 5-1 6-4 1-2-2-3-2-5a4 4 0 0 1 8 0c0 2-3 3-2 5 1 3 6 1 6 4v2ZM5 21h14",
    paint:"M10 14 19 3q4-2 2 2l-9 11M3 21c5-4 0-5 5-7 5-1 7 8-5 7Z",
    level:"M3 12h18M3 8v8m18-8v8",upright:"M12 3v18M8 3h8m-8 18h8",
    constraint:"M3 16Q10 2 21 14M3 16h18M10 6h4v4h-4Z",
    edit:"m5 15 12-12 4 4-12 12-5 1ZM14 6l4 4",
    delete:"M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7",
    straighten:"M3 18h18M3 15l16-10m-9 6 2 3m2-6 2 3",
    distort:"M3 3q6 9 0 18M21 3q-6 9 0 18M3 3q9 6 18 0M3 21q9-6 18 0M12 5v14",
    move:"M3 12h18M12 3v18M8 7l4-4 4 4M8 17l4 4 4-4M7 8l-4 4 4 4m10-8 4 4-4 4",
    hand:"M7 13V6a1.6 1.6 0 0 1 3 0v5-7a1.6 1.6 0 0 1 3 0v7-6a1.6 1.6 0 0 1 3 0v7-4a1.6 1.6 0 0 1 3 0v7q0 7-6 7c-4 0-6-3-10-9q-1-3 4 0Z"
  };
  function add(parent,id,title,caption="",attr="sp"){
    const b=el("button");b.type="button";b.title=title;b.dataset[attr]=id;b.setAttribute("aria-label",title);
    if(paths[id])b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+paths[id]+'"/></svg>';
    if(caption)b.append(el("span","",caption));
    parent.append(b);return b;
  }
  const undo=add(get(".ps-sp-steps"),"undo","撤销"),redo=add(get(".ps-sp-steps"),"redo","重做");
  const view=get(".ps-sp-view");
  const hand=add(view,"hand","抓手"),minus=add(view,"minus","缩小"),level=add(view,"zoom","实际大小","100%");
  const plus=add(view,"plus","放大"),fit=add(view,"fit","适合窗口","适合");
  const close=add(get("header"),"close","关闭");
  const controls=[],buttons=new Map(),past=[],future=[];
  let tool=tools[0][0],p=structuredClone(initial),drag=null,space=false,panning=false,edit=null;
  let zoom=1,ox=0,oy=0,auto=true,frame=0,timer=0,closed=false,busy=false,dirty=true;
  let gpu=null,gpuCanvas=null,output=null;
  if(allowGPU&&liquify&&!source.tail?.length){
    gpuCanvas=el("canvas","ps-sp-gpu");gpuCanvas.width=w;gpuCanvas.height=h;
    gpu=op.previewWarp(gpuCanvas,w,h,data,()=>{
      if(closed)return;
      gpu=null;gpuCanvas.remove();refresh(true);
    },scope);
    if(gpu)stack.insertBefore(gpuCanvas,lines);
  }
  function showImage(){
    frame=0;if(closed)return;
    const gpuLive=!before.checked&&gpu&&(!dirty||gpu.paint(p));
    if(gpuCanvas)gpuCanvas.hidden=!gpuLive;
    image.hidden=!!gpuLive;
    if(!gpuLive){
      if(before.checked)out.putImageData(raw,0,0);
      else{
        if(!output||dirty){
          const bytes=psFilterScopes.blend(scope,data,op.apply(kind,p,w,h,data));
          output=new ImageData(tail?tail(bytes):bytes,w,h);
        }
        out.putImageData(output,0,0);
      }
    }
    if(!before.checked)dirty=false;
    dialog.dataset.backend=gpuLive?"webgl2":"2d";
    ink.clearRect(0,0,w,h);
    if(!before.checked)op.draw(kind,p,ink,w,h,tool,1/zoom);
    cursor.hidden=cursor.hidden||before.checked;
  }
  function refresh(pixels=false){
    dirty||=pixels;
    if(!frame&&!closed)frame=requestAnimationFrame(showImage);
  }
  function sync(){
    for(const fn of controls)fn();
    const ready=op.ready(kind,p);
    undo.disabled=!past.length;redo.disabled=!future.length;
    ok.disabled=busy||!ready;
    let msg=width+" × "+height+" px";
    if(vanish){
      const hasPlane=!!op.planeOf(p),placed=p.plane?.length||0;
      msg=hasPlane?(p.source?"已设置仿制源":"透视平面已就绪"):placed===4?"平面无效，请调整角点":"平面角点 "+placed+" / 4";
      for(const [key,b] of buttons)b.disabled=key!=="plane"&&!hasPlane;
      if(!hasPlane&&tool!=="plane")select("plane");
    }
    if(scope?.alpha)msg+=" · 选区";
    if(scope?.channel>=0)msg+=" · "+"RGB"[scope.channel];
    if(!busy)status.textContent=msg;
  }
  function record(start){
    if(!start)return;
    past.push(start);if(past.length>60)past.shift();
    future.length=0;sync();
  }
  function finishEdit(){
    if(!edit)return;
    const {key,start}=edit;edit=null;
    if(start[key]!==p[key])record(start);
    sync();
  }
  function travel(from,to){
    if(drag||busy)return;
    finishEdit();if(!from.length)return;
    to.push(p);p=from.pop();op.reset();before.checked=false;sync();refresh(true);
  }
  function select(next){
    if(drag)return;
    tool=next;panning=false;before.checked=false;
    for(const [key,b] of buttons)b.setAttribute("aria-pressed",String(key===tool));
    help.textContent=tools.find(t=>t[0]===tool)[2];pointerStyle();refresh();
  }
  for(const [id,label,info] of tools){
    const b=add(toolbar,id,info,label,"spTool");b.setAttribute("aria-label",label);
    b.onclick=()=>select(id);buttons.set(id,b);
  }
  // History retains completed strokes by reference. Only the active stroke
  // is mutable. A long session of pushes never clones every old brush point.
  function snapshot(){
    const s={...p};
    if(p.strokes)s.strokes=p.strokes.slice();
    if(p.plane)s.plane=p.plane.slice();
    if(p.constraints)s.constraints=p.constraints.map(v=>({...v}));
    return s;
  }
  function change(key,value,commit){
    if(busy||drag)return;
    if(edit?.key!==key){finishEdit();edit={key,start:snapshot()}}
    p[key]=value;before.checked=false;sync();refresh(optical&&key!=="grid");
    if(commit)finishEdit();
  }
  for(const [key,label,min,max,step,unit,,choices] of def.fields){
    const row=el("div","ps-sp-param"),id="ps-sp-"+key,title=el("label","",label);
    row.dataset.param=key;title.htmlFor=id;row.append(title);settings.append(row);
    if(choices){
      const s=el("select");s.id=id;
      choices.forEach((name,i)=>s.add(new Option(name,i+min)));
      s.onchange=()=>change(key,Number(s.value),true);
      controls.push(()=>{s.value=String(p[key])});row.append(s);
    }else{
      const r=el("input"),n=el("input");
      r.type="range";n.type="number";n.id=id;
      for(const input of [r,n]){Object.assign(input,{min,max,step});input.setAttribute("aria-label",label)}
      const fields=el("div","ps-sp-value");fields.append(n,el("span","",unit.trim()));
      r.oninput=()=>change(key,Number(r.value),false);
      r.onchange=()=>change(key,Number(r.value),true);
      r.onblur=finishEdit;
      n.onchange=()=>{
        const x=n.valueAsNumber,prec=String(step).split(".")[1]?.length||0;
        change(key,Number.isFinite(x)?+clamp(Math.round(x/step)*step,min,max).toFixed(prec):p[key],true);
      };
      n.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();n.blur()}};
      controls.push(()=>{r.value=p[key];n.value=p[key]});
      row.append(fields,r);
    }
  }
  function pointerStyle(){
    hand.setAttribute("aria-pressed",String(panning||space));
    stage.style.cursor=drag?.pan?"grabbing":space||panning?"grab":before.checked?"default":"crosshair";
    if(space||panning||before.checked)cursor.hidden=true;
  }
  function limit(){
    ox=clamp(ox,Math.min(stage.clientWidth/2,40)-w*zoom,stage.clientWidth-Math.min(stage.clientWidth/2,40));
    oy=clamp(oy,Math.min(stage.clientHeight/2,40)-h*zoom,stage.clientHeight-Math.min(stage.clientHeight/2,40));
    stack.style.transform="translate3d("+ox+"px,"+oy+"px,0) scale("+zoom+")";
    level.querySelector("span").textContent=(zoom*w/width*100).toLocaleString("en-US",{maximumFractionDigits:1})+"%";
    cursor.hidden=true;
  }
  function fitRatio(){return Math.max(.001,Math.min((stage.clientWidth-32)/w,(stage.clientHeight-32)/h))}
  function fitView(){
    zoom=fitRatio();ox=(stage.clientWidth-w*zoom)/2;oy=(stage.clientHeight-h*zoom)/2;
    auto=true;limit();refresh();
  }
  function zoomTo(z,x=stage.clientWidth/2,y=stage.clientHeight/2){
    if(drag&&!drag.pan)return;
    const next=clamp(z,fitRatio()*.2,Math.max(width/w*16,fitRatio()*4)),r=next/zoom;
    ox=x-(x-ox)*r;oy=y-(y-oy)*r;zoom=next;auto=false;limit();refresh();
  }
  function local(e){
    const box=stage.getBoundingClientRect();
    const u=e.clientX-box.left,v=e.clientY-box.top;
    return {u,v,x:(u-ox)/zoom/w,y:(v-oy)/zoom/h};
  }
  function hover(e){
    const {x,y,u,v}=local(e);
    const brush=liquify||vanish&&(tool==="paint"||tool==="stamp");
    cursor.hidden=!brush||before.checked||panning||space||drag?.pan||x<0||x>1||y<0||y>1;
    if(cursor.hidden)return;
    const d=Math.max(3,p.size*zoom*w/width);
    cursor.style.cssText="left:"+u+"px;top:"+v+"px;width:"+d+"px;height:"+d+"px";
  }
  function gesture(phase,q){
    const d=drag;
    const x=clamp(q.x),y=clamp(q.y);
    const changed=op.gesture(kind,p,tool,{phase,x,y,sx:d.sx,sy:d.sy,dx:x-d.x,dy:y-d.y,w,h,width,height,
      px:1/zoom,alt:d.alt,shift:d.shift,start:d.start,rgb});
    d.x=x;d.y=y;
    if(changed){
      d.changed=true;sync();refresh(!liquify||!["freeze","thaw"].includes(tool));
    }else if(optical)refresh();
  }
  function stop(e,cancel=false){
    if(!drag||e&&e.pointerId!==drag.id)return;
    const d=drag;clearInterval(timer);timer=0;
    if(!d.pan){
      if(cancel){p=d.start;op.reset();refresh(true)}
      else{
        const q=local(e);
        if(Math.hypot((q.x-d.x)*w,(q.y-d.y)*h)*zoom>.15)gesture("move",q);
        gesture("up",q);
        const emptyPush=liquify&&tool==="push"&&p.strokes.at(-1)?.points.length===1;
        if(emptyPush){p=d.start;op.reset();refresh(true)}
        else if(d.changed)record(d.start);
      }
    }
    drag=null;
    if(stage.hasPointerCapture(d.id))stage.releasePointerCapture(d.id);
    pointerStyle();sync();
  }
  stage.onpointerdown=e=>{
    if(busy||drag||e.button>1)return;
    const q=local(e),pan=space||panning||e.button===1||before.checked;
    if(!pan&&(q.x<0||q.x>1||q.y<0||q.y>1))return;
    e.preventDefault();stage.focus({preventScroll:true});finishEdit();stage.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,pan,sx:q.x,sy:q.y,...q,ox,oy,start:pan?null:snapshot(),alt:e.altKey,shift:e.shiftKey};
    pointerStyle();if(pan)return;
    gesture("down",q);hover(e);
    if(liquify&&["twirl","bloat","pinch"].includes(tool)){
      timer=setInterval(()=>{if(drag&&!closed)gesture("move",drag)},40);
    }
  };
  stage.onpointermove=e=>{
    if(!drag){hover(e);return}
    if(e.pointerId!==drag.id)return;
    const q=local(e);
    if(drag.pan){
      ox=drag.ox+q.u-drag.u;oy=drag.oy+q.v-drag.v;auto=false;limit();
    }else{
      if(optical)drag.shift=e.shiftKey;
      if(q.x!==drag.x||q.y!==drag.y)gesture("move",q);
      hover(e);
    }
  };
  stage.onpointerup=e=>stop(e);
  stage.onlostpointercapture=stage.onpointercancel=e=>stop(e,true);
  stage.onpointerleave=()=>{cursor.hidden=true};
  stage.addEventListener("wheel",e=>{
    e.preventDefault();const q=local(e);
    zoomTo(zoom*Math.exp(clamp(-e.deltaY*(e.deltaMode ? .09 : .002),-.55,.55)),q.u,q.v);
  },{passive:false});
  hand.onclick=()=>{panning=!panning;pointerStyle()};
  level.onclick=()=>zoomTo(width/w);fit.onclick=fitView;
  minus.onclick=()=>zoomTo(zoom/1.3);plus.onclick=()=>zoomTo(zoom*1.3);
  before.onchange=()=>{pointerStyle();refresh()};
  undo.onclick=()=>travel(past,future);redo.onclick=()=>travel(future,past);
  cmd("reset").onclick=()=>{
    if(busy||drag)return;
    finishEdit();const prior=p;p=structuredClone(defaults);op.reset();record(prior);
    select(tools[0][0]);refresh(true);
  };
  function dismiss(){
    if(closed||busy)return;
    closed=true;
    clearInterval(timer);cancelAnimationFrame(frame);
    observer.disconnect();window.removeEventListener("blur",blur);
    gpu?.dispose();op.reset();dialog.close();dialog.remove();
  }
  function blur(){
    space=false;stop(null,true);pointerStyle();
  }
  cmd("cancel").onclick=close.onclick=dismiss;
  dialog.oncancel=e=>{e.preventDefault();if(drag)stop(null,true);else dismiss()};
  ok.onclick=()=>{
    if(busy||drag||!op.ready(kind,p))return;
    finishEdit();busy=true;ok.disabled=true;dialog.setAttribute("aria-busy","true");
    status.textContent="正在应用滤镜…";
    requestAnimationFrame(()=>setTimeout(()=>{
      try{
        apply(structuredClone(p));
        busy=false;dismiss();
      }catch(error){
        console.error(error);busy=false;ok.disabled=false;dialog.removeAttribute("aria-busy");status.textContent="应用失败，请重试";
      }
    },0));
  };
  dialog.onkeydown=e=>{
    const key=e.key.toLowerCase(),meta=e.ctrlKey||e.metaKey;
    if(e.target.matches("input[type=number],select")||e.isComposing)return;
    if(meta&&(key==="z"||key==="y")){
      e.preventDefault();(key==="y"||e.shiftKey?redo:undo).click();
    }else if(e.code==="Space"&&!e.target.matches("input,button")){
      e.preventDefault();space=true;pointerStyle();
    }else if(key==="enter"&&e.target===stage){e.preventDefault();ok.click()}
    else if(meta&&["=","+","-","0","1"].includes(key)){
      e.preventDefault();(key==="0"?fit:key==="1"?level:key==="-"?minus:plus).click();
    }else if((key==="["||key==="]")&&p.size){
      e.preventDefault();
      const max=def.fields.find(v=>v[0]==="size")[3];
      change("size",clamp(Math.round(p.size*(key==="]"?1.2:.82)),2,max),true);
    }
  };
  dialog.onkeyup=e=>{if(e.code==="Space"){space=false;pointerStyle()}};
  const observer=new ResizeObserver(()=>{if(!closed){if(auto)fitView();else limit()}});
  document.body.append(dialog);dialog.showModal();
  select(tool);sync();fitView();observer.observe(stage);stage.focus({preventScroll:true});
  window.addEventListener("blur",blur);
}
