// Document windows share one editor, one composite and one history per
// document. Only a camera and a bounded display cache belong to a view.
function createPsDocumentViews(api){
  const {area,display}=api,viewport=area.parentElement,strip=viewport.querySelector("#ps-doc-tabs");
  const el=(tag,cls)=>{const e=document.createElement(tag);e.className=cls;return e};
  const host=el("div","ps-dv-host");
  host.id="ps-document-views";host.hidden=true;
  area.after(host);
  const narrow=matchMedia("(max-width:760px), (max-height:460px)");
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
  const defaults=()=>({x:.5,y:.5,z:1,a:0,manual:false});
  const arrangements=[
    ["columns","全部垂直拼贴",2],["rows","全部水平拼贴",2],
    ["twoRows","双联水平",2,2],["twoCols","双联垂直",2,2],
    ["threeRows","三联水平",3,3],["threeCols","三联垂直",3,3],
    ["stack","三联堆积",3,3],["four","四联",4,4],["six","六联",6,6],
    ["tabs","将所有内容合并到选项卡中",1],
    null,["cascade","层叠",2],["tile","平铺",2],
    ["float","在窗口中浮动",1],["floatAll","使所有内容在窗口中浮动",1]
  ];
  // Each glyph is a tiny map of the document area. Keep the dividers consistent
  // with the orientation of the panes, including the two short panes of Stack.
  const frame="M1.5 1.5H18.5V15.5H1.5Z";
  const layoutGlyph={
    columns:frame+"M5.5 2V15M10 2V15M14.5 2V15",rows:frame+"M2 5H18M2 8.5H18M2 12H18",
    twoRows:frame+"M2 8.5H18",twoCols:frame+"M10 2V15",
    threeRows:frame+"M2 6H18M2 11H18",threeCols:frame+"M7 2V15M13 2V15",
    stack:frame+"M10 2V15M10 8.5H18",four:frame+"M10 2V15M2 8.5H18",
    six:frame+"M7 2V15M13 2V15M2 8.5H18",tabs:frame+"M2 5H18M8 2V5",
    cascade:"M4 11H1.5V1.5H14V4M6 13H4V4H16.5V6M6.5 6.5H18.5V15.5H6.5Z",
    tile:"M1.5 1.5H8.5V7H1.5ZM11.5 1.5H18.5V7H11.5ZM1.5 10H8.5V15.5H1.5ZM11.5 10H18.5V15.5H11.5Z",
    float:"M15 6V15.5H1.5V4H11M10 10L18.5 1.5M12.5 1.5H18.5V7.5",
    floatAll:"M1.5 1.5H13.5V10H1.5ZM7 12V15.5H18.5V7H16"
  };
  let mode="tabs",selected=null,wanted=null,views=[],nextId=1,slots=[],order=[];
  let paused=false,active=false,drag=null,rasterFrame=0,sizeFrame=0,layoutFrame=0,epoch=0;
  let lastWidth=0,lastHeight=0,xCuts=[],yCuts=[];
  const cache=new WeakMap(),bars=[];
  const linked=()=>views.some(v=>v!==selected&&v.id===selected?.id&&v.shown);
  const live=v=>v.id===api.id();
  const name=v=>live(v)?api.name():v.doc.docName;
  const info=v=>live(v)?api.info():{w:v.doc.W,h:v.doc.H,dirty:v.doc.dirty};
  function title(v){
    const siblings=views.filter(t=>t.id===v.id);
    return (name(v)||"未命名")+(siblings.length>1?" : "+(siblings.indexOf(v)+1):"");
  }
  function makeView(d,copy=null){
    const v={uid:nextId++,doc:d,id:d.id,pose:copy?{...copy}:null,win:null,shown:false,box:null,rect:null};
    views.push(v);return v;
  }
  function sync(){
    const docs=api.docs(),prior=views.length;
    for(const v of views)if(!docs.includes(v.doc))retire(v);
    views=views.filter(v=>docs.includes(v.doc));
    for(const d of docs)if(!views.some(v=>v.id===d.id))makeView(d);
    if(!views.includes(selected)||!live(selected))selected=views.find(live)||null;
    if(!views.length){mode="tabs";slots=[];order=[];wanted=null}
    if(views.length<2&&!views.some(v=>v.box))mode="tabs";
    return prior!==views.length;
  }
  function retire(v){
    if(v.win){v.image.width=v.image.height=1;v.win.remove();v.win=null}
    slots=slots.filter(a=>a!==v);order=order.filter(a=>a!==v);
  }
  function remember(){
    if(!paused&&selected&&live(selected))selected.pose=api.pose();
  }
  function capture(doc){
    if(!doc||doc.id!==api.id()||!display.width||!display.height)return;
    remember();
    cachedDisplay(doc);
  }
  function previewScale(w,h){
    const max=views.length>8?520000:1350000;
    return Math.min(1,2048/Math.max(w,h),Math.sqrt(max/(w*h)));
  }
  // The composite is always the export source. A channel projection belongs
  // to this document's preview, including its inactive and linked views.
  function cachedDisplay(doc){
    let entry=cache.get(doc);
    if(entry&&entry.epoch===epoch)return entry.canvas;
    if(!entry){entry={canvas:document.createElement("canvas")};cache.set(doc,entry)}
    const scale=previewScale(display.width,display.height);
    const c=entry.canvas,w=Math.max(1,Math.round(display.width*scale)),h=Math.max(1,Math.round(display.height*scale));
    if(c.width!==w)c.width=w;if(c.height!==h)c.height=h;
    const ctx=c.getContext("2d");ctx.clearRect(0,0,w,h);
    if(api.projected())api.preview(ctx,w,h);else ctx.drawImage(display,0,0,w,h);
    entry.epoch=epoch;return c;
  }
  function pose(v){
    const p=v.pose||defaults();
    if(p.manual||!v.rect||v===selected)return p;
    const {w,h}=info(v),gap=v.rect.w<600?24:72,fit=Math.min((v.rect.w-gap)/w,(v.rect.h-gap)/h);
    const z=Math.max(w,h)<=256&&fit>=1?Math.floor(fit):Math.min(fit,matchMedia("(pointer:coarse)").matches?2:1.5);
    return {...defaults(),z:clamp(z,.01,64)};
  }
  function refreshLabel(v){
    if(!v.win)return;
    const p=pose(v),label=title(v)+(info(v).dirty?" *":"");
    if(v.name.textContent!==label){v.name.textContent=label;v.name.title=label}
    const text=api.zoomPercent(p.z)+"%";
    if(v.scale.textContent!==text)v.scale.textContent=text;
    if(v.zoom!==p.z){v.zoom=p.z;v.win.dataset.zoom=String(+p.z.toFixed(5))}
    if(v.angle!==p.a){
      v.angle=p.a;v.win.dataset.angle=String(+p.a.toFixed(5));
      v.rotate.title="旋转视图 · "+Math.round(p.a*180/Math.PI)+"°";
    }
  }
  // At high zoom the full-document thumbnail would merge adjacent pixels.
  // Project just the visible document pixels, also for rotated linked views.
  function drawChannelDetail(ctx,p,w,h,rect){
    const cos=Math.abs(Math.cos(p.a)),sin=Math.abs(Math.sin(p.a));
    const rx=(rect.w*cos+rect.h*sin)/(2*p.z)+1,ry=(rect.h*cos+rect.w*sin)/(2*p.z)+1;
    const x=Math.max(0,Math.floor(w*p.x-rx)),y=Math.max(0,Math.floor(h*p.y-ry));
    const dw=Math.min(w,Math.ceil(w*p.x+rx))-x,dh=Math.min(h,Math.ceil(h*p.y+ry))-y;
    if(dw<=0||dh<=0)return;
    const tile=document.createElement("canvas");
    tile.width=Math.min(1536,dw);tile.height=Math.min(1536,dh);
    const pixels=tile.getContext("2d");
    for(let j=0;j<dh;j+=tile.height)for(let i=0;i<dw;i+=tile.width){
      const tw=Math.min(tile.width,dw-i),th=Math.min(tile.height,dh-j);
      pixels.clearRect(0,0,tw,th);
      api.preview(pixels,tw,th,x+i,y+j,tw,th);
      ctx.drawImage(tile,0,0,tw,th,x+i,y+j,tw,th);
    }
    tile.width=tile.height=1;
  }
  function paint(v){
    if(!active||v===selected||!v.shown||!v.rect)return;
    const p=pose(v),{w,h}=info(v),rect=v.rect;
    const smooth=api.smoothView(p.z),projected=live(v)&&api.projected();
    const detail=projected&&!smooth&&previewScale(w,h)<1;
    const src=live(v)?(projected&&!detail?cachedDisplay(v.doc):display):cache.get(v.doc)?.canvas;
    if(!src)return;
    const dpr=Math.min(window.devicePixelRatio||1,1.5,Math.sqrt(2000000/(rect.w*rect.h)));
    const cw=Math.max(1,Math.round(rect.w*dpr)),ch=Math.max(1,Math.round(rect.h*dpr));
    const c=v.image,key=[live(v)?epoch:cache.get(v.doc).epoch,p.x,p.y,p.a,p.z,w,h,rect.w,rect.h,smooth].join("/");
    if(v.paintKey===key&&c.width===cw&&c.height===ch)return;
    v.paintKey=key;
    if(c.width!==cw)c.width=cw;if(c.height!==ch)c.height=ch;
    const ctx=c.getContext("2d");
    ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,cw,ch);
    ctx.translate(cw*.5,ch*.5);ctx.rotate(p.a);ctx.scale(p.z*dpr,p.z*dpr);
    ctx.translate(-w*p.x,-h*p.y);
    c.style.imageRendering=smooth?"auto":"pixelated";
    ctx.imageSmoothingEnabled=smooth;
    if(smooth)ctx.imageSmoothingQuality="high";
    if(detail)drawChannelDetail(ctx,p,w,h,rect);
    else ctx.drawImage(src,0,0,w,h);
    const bg=v.paper.style;bg.width=w+"px";bg.height=h+"px";
    bg.transform="translate("+rect.w*.5+"px,"+rect.h*.5+"px) rotate("+p.a+"rad) scale("+p.z+") translate("+(-100*p.x)+"%,"+(-100*p.y)+"%)";
    bg.backgroundSize=16/p.z+"px "+16/p.z+"px";
  }
  function painted(){
    epoch++;
    if(!active||rasterFrame||!linked())return;
    rasterFrame=requestAnimationFrame(()=>{
      rasterFrame=0;if(!active)return;
      for(const v of views)if(live(v)&&v!==selected&&v.shown)paint(v);
    });
  }
  function view(){
    if(!selected||!live(selected)||paused)return;
    selected.pose=api.pose();
    if(active)refreshLabel(selected);
  }
  function update(){
    if(!selected||!live(selected))return;
    const titleDirty=api.info().dirty;
    for(const v of views)if(live(v)){
      if(v.shown)refreshLabel(v);
      if(v===selected||!strip||!v.tab)continue;
      const n=title(v);
      if(v.tab.firstChild.textContent!==n)v.tab.firstChild.textContent=n;
      const m=v.tab.children[1];
      if(m.textContent.endsWith(" *")!==titleDirty)m.textContent=m.textContent.replace(/ \*$/,"")+(titleDirty?" *":"");
    }
  }
  function focus(v){
    if(!v||api.busy())return false;
    if(paused){api.switchDoc(v.id);return v===selected}
    if(v===selected){if(v.box&&order.at(-1)!==v){raise(v);layout(false)}return true}
    remember();
    if(!live(v)){
      wanted=v;api.switchDoc(v.id);
      return v===selected;
    }
    selected=v;raise(v);layout(false);apply();api.tabs();return true;
  }
  function opened(id,fresh=false){
    sync();
    selected=wanted&&wanted.id===id&&views.includes(wanted)?wanted:views.find(v=>v.id===id);
    wanted=null;
    if(selected)raise(selected);
    layout(false);
    if(fresh||!selected||paused||!selected.pose)return false;
    apply();return true;
  }
  function pickDocument(id){
    const v=id===selected?.id?selected:views.find(a=>a.id===id);
    if(paused||!v){api.switchDoc(id);return}
    focus(v);
  }
  function apply(){
    if(!selected||!live(selected)||paused)return;
    const p=selected.pose;
    if(!p||!p.manual)api.fit();else api.setPose(p);
  }
  function tabs(){
    if(sync())layout(true);
    return views.map(v=>({doc:v.doc,uid:v.uid,name:title(v),active:v===selected,
      zoom:v===selected?api.pose().z:pose(v).z,pick:()=>focus(v),close:()=>close(v),bind:tab=>{v.tab=tab}}));
  }
  function documents(){
    return views.map(v=>({label:title(v),checked:v===selected,radio:true,run:()=>focus(v)}));
  }
  function close(v){
    if(!v||api.busy())return;
    const sibling=views.find(t=>t!==v&&t.id===v.id);
    if(!sibling){api.close(v.id);return}
    if(v===selected)selected=sibling;
    retire(v);views=views.filter(t=>t!==v);
    sync();layout(true);api.tabs();
  }
  function closeDuplicate(id){
    if(views.filter(v=>v.id===id).length<2)return false;
    close(selected?.id===id?selected:views.find(t=>t.id===id));return true;
  }
  function newWindow(){
    if(!selected||api.busy())return;
    remember();const previous=selected;
    selected=makeView(previous.doc,previous.pose);
    if(mode==="tabs"||!active){
      if(narrow.matches){apply();api.tabs()}
      else{arrange("twoCols",[previous,selected])}
    }else if(order.length){float(selected);layout(true);api.tabs()}
    else{
      const keep=slots.filter(v=>v!==previous);
      if(keep.length)keep.pop();
      slots=[previous,selected,...keep];layout(true);api.tabs();
    }
  }
  function match(field){
    if(!selected)return;
    remember();const src=pose(selected);
    for(const v of views){
      if(v===selected)continue;
      const p={...pose(v),manual:true};
      if(field==="all"||field==="zoom")p.z=src.z;
      if(field==="all"||field==="position"){p.x=src.x;p.y=src.y}
      if(field==="all"||field==="rotation")p.a=src.a;
      v.pose=p;refreshLabel(v);paint(v);
    }
    api.tabs();
  }
  function items(){
    const n=views.length;
    const result=arrangements.map(a=>a?{label:a[1],layoutGlyph:layoutGlyph[a[0]],currentLayout:mode===a[0],disabled:n<a[2]||(a[0]!=="tabs"&&narrow.matches),
      run:()=>arrange(a[0])}:"---");
    result.push("---");
    for(const [k,label] of [["zoom","匹配缩放"],["position","匹配位置"],["rotation","匹配旋转"],["all","全部匹配"]])
      result.push({label,disabled:n<2,run:()=>match(k)});
    result.push("---",{label:selected?"为“"+name(selected)+"”新建窗口":"新建窗口",disabled:!n,run:newWindow});
    return result;
  }

  function raise(v){
    if(v.box){order=order.filter(a=>a!==v);order.push(v)}
    else if(!slots.includes(v)){
      const n=arrangements.find(a=>a?.[0]===mode)?.[3]||(mode==="float"?1:Infinity);
      if(slots.length>=n)slots.pop();
      slots.push(v);
    }
  }
  function constrain(box,w,h){
    const width=clamp(box.w,Math.min(228,w),w),height=clamp(box.h,Math.min(156,h),h);
    return {x:clamp(box.x,0,w-width),y:clamp(box.y,0,h-height),w:width,h:height};
  }
  function float(v,box=null){
    const w=host.clientWidth||area.clientWidth,h=host.clientHeight||area.clientHeight;
    const offset=order.length%6;
    v.box=constrain(box||{x:w*.08+offset*25,y:h*.07+offset*27,w:w*.70,h:h*.70},w,h);
    slots=slots.filter(t=>t!==v);
    if(mode==="tabs")mode="float";
    raise(v);
  }
  function dock(v){
    v.box=null;order=order.filter(a=>a!==v);raise(v);
    if(!order.length&&["cascade","float","floatAll"].includes(mode))mode="tabs";
  }
  function arrange(kind,preferred=[]){
    const spec=arrangements.find(a=>a?.[0]===kind);
    if(!spec||views.length<spec[2]||api.busy()||paused)return;
    if(!preferred.length)remember();
    if(kind==="float")float(selected);
    else{
      for(const v of views)v.box=null;
      order=[];slots=[...new Set([...preferred,...views])];
      xCuts=[];yCuts=[];mode=kind;
      if(kind==="cascade"||kind==="floatAll"){
        const w=host.clientWidth||area.clientWidth,h=host.clientHeight||area.clientHeight;
        const list=[...views.filter(v=>v!==selected),selected];
        const step=Math.min(30,w*.31/(list.length-1||1),h*.36/(list.length-1||1));
        list.forEach((v,i)=>float(v,kind==="cascade"?{x:i*step+4,y:i*step+4,
          w:w-step*(list.length-1)-8,h:h-step*(list.length-1)-8}:null));
      }
    }
    layout(true);api.tabs();
  }
  const header=29,edge=3;
  function mount(v){
    const win=el("section","ps-dv-window"),head=el("div","ps-dv-head"),stage=el("div","ps-dv-stage");
    win.dataset.viewId=String(v.uid);win.dataset.viewDoc=String(v.id);
    const label=el("b","ps-dv-title");
    head.append(label);
    function button(id,text,tip){
      const b=el("button","ps-dv-"+id);
      b.type="button";b.dataset.viewAct=id;b.title=tip;b.setAttribute("aria-label",tip);b.textContent=text;
      head.append(b);return b;
    }
    button("minus","−","缩小视图");
    const scale=button("fit","100%","适合窗口");
    button("plus","+","放大视图");
    const rotate=button("rotate","↻","旋转视图");
    const toggle=button("float","⧉","在窗口中浮动");
    button("close","×","关闭窗口");
    const paper=el("div","ps-dv-paper"),image=el("canvas","ps-dv-image"),grip=el("div","ps-dv-grip");
    image.width=image.height=1;image.setAttribute("aria-hidden","true");
    stage.append(paper,image);win.append(head,stage,grip);host.append(win);
    Object.assign(v,{win,head,name:label,scale,rotate,toggle,paper,image});
    head.addEventListener("dblclick",e=>{if(!e.target.closest("button")&&focus(v)){v.box?dock(v):float(v);layout(true);api.tabs()}});
    head.addEventListener("click",e=>{
      const which=e.target.closest("button")?.dataset.viewAct;
      if(!which)return;
      if(which==="close"){close(v);return}
      if(!focus(v))return;
      const p=api.pose();
      if(which==="fit")api.fit();
      if(which==="plus"||which==="minus")api.zoom(p.z*(which==="plus"?1.25:.8));
      if(which==="rotate")api.setPose({...p,a:(p.a+(e.shiftKey?-1:1)*Math.PI/2)%(2*Math.PI)});
      if(which==="float"){v.box?dock(v):float(v);layout(true);api.tabs()}
    });
    head.addEventListener("pointerdown",e=>{if(!e.target.closest("button"))begin(e,"move",v)});
    grip.addEventListener("pointerdown",e=>begin(e,"resize",v));
    stage.addEventListener("pointerdown",e=>begin(e,"pan",v));
    stage.addEventListener("wheel",e=>{
      e.preventDefault();
      if(!focus(v))return;
      const p=api.pose();
      const {factor,dx,dy}=api.wheelAction(e);
      if(factor){api.zoom(p.z*factor,e.clientX,e.clientY,false);return}
      const c=Math.cos(p.a),s=Math.sin(p.a),{w,h}=info(v);
      api.setPose({...p,x:p.x+(dx*c+dy*s)/(p.z*w),y:p.y+(-dx*s+dy*c)/(p.z*h)});
    },{passive:false});
  }
  function show(v,box,z){
    if(!v.win)mount(v);
    const {win}=v;
    const x=Math.round(box.x),y=Math.round(box.y),w=Math.round(box.w+box.x)-x,h=Math.round(box.h+box.y)-y;
    v.outer={x,y,w,h};v.shown=true;win.hidden=false;
    const r=v.rect={x:x+edge,y:y+header,w:Math.max(1,w-2*edge),h:Math.max(1,h-header-edge)};
    Object.assign(win.style,{left:x+"px",top:y+"px",width:w+"px",height:h+"px",zIndex:z});
    win.classList.toggle("is-floating",!!v.box);win.classList.toggle("is-active",v===selected);
    win.classList.toggle("is-small",w<272);win.classList.toggle("is-tiny",w<176);
    v.toggle.textContent=v.box?"▣":"⧉";
    v.toggle.title=v.box?"停靠窗口":"在窗口中浮动";v.toggle.setAttribute("aria-label",v.toggle.title);
    refreshLabel(v);
    if(v!==selected){paint(v);return}
    area.style.setProperty("--dv-clip",v.box?"polygon(0 0,100% 0,100% calc(100% - 12px),calc(100% - 12px) 100%,0 100%)":"none");
    for(const [prop,value] of Object.entries({x:r.x+host.offsetLeft,y:r.y+host.offsetTop,w:r.w,h:r.h,z:z+1}))
      area.style.setProperty("--dv-"+prop,value+(prop==="z"?"":"px"));
  }
  function cuts(old,count){
    return old.length===count+1?old:Array.from({length:count+1},(_,i)=>i/count);
  }
  function shiftCut(axis,index,fraction){
    const a=axis==="x"?xCuts:yCuts;
    const gap=Math.min(.82/(a.length-1),axis==="x"?168/lastWidth:132/lastHeight);
    a[index]=clamp(fraction,a[index-1]+gap,a[index+1]-gap);
    schedule();
  }
  function divider(n,axis,index,at,start,end){
    let bar=bars[n];
    if(!bar){
      bar=el("div","ps-dv-divider");bar.tabIndex=0;bar.setAttribute("role","separator");
      bar.setAttribute("aria-label","调整窗口大小");
      bar.addEventListener("pointerdown",e=>begin(e,"cut",null,bar));
      bar.addEventListener("keydown",e=>{
        const dir=({ArrowLeft:-1,ArrowUp:-1,ArrowRight:1,ArrowDown:1})[e.key];if(!dir)return;
        e.preventDefault();e.stopPropagation();
        shiftCut(bar.axis,bar.index,bar.at+.025*dir);
      });
      bars[n]=bar;host.append(bar);
    }
    const vertical=axis==="x";
    Object.assign(bar,{axis,index,at});bar.hidden=false;
    bar.setAttribute("aria-orientation",vertical?"vertical":"horizontal");
    bar.setAttribute("aria-valuenow",Math.round(at*100));
    bar.classList.toggle("is-horizontal",!vertical);
    const pct=f=>f*100+"%";
    Object.assign(bar.style,vertical?
      {top:pct(start),height:pct(end-start),left:pct(at),width:"6px"}:
      {left:pct(start),width:pct(end-start),top:pct(at),height:"6px"});
  }
  function layout(reapply=true){
    const was=active;
    active=!!(selected&&!narrow.matches&&mode!=="tabs"&&!paused);
    host.hidden=!active;
    viewport.classList.toggle("ps-dv-active",active);
    const width=lastWidth=host.clientWidth,height=lastHeight=host.clientHeight;
    let n=0;
    for(const v of views)v.shown=false;
    if(active&&width&&height){
      const cap=arrangements.find(a=>a?.[0]===mode)?.[3]||(mode==="float"?1:Infinity);
      slots=[...new Set([...slots,...views])].filter(v=>!v.box).slice(0,cap);
      if(!selected.box)raise(selected);
      const count=slots.length;
      const stack=mode==="stack"&&count===3;
      const cols=Math.min(count,({columns:count,rows:1,twoCols:2,twoRows:1,threeCols:3,threeRows:1,six:3})[mode]||Math.ceil(Math.sqrt(count)));
      const rows=stack?2:count?Math.ceil(count/cols):0;
      if(count){
        xCuts=cuts(xCuts,cols);yCuts=cuts(yCuts,rows);
        for(let i=0;i<count;i++){
          const x=stack?Math.min(i,1):i%cols,y=stack?Math.max(0,i-1):Math.floor(i/cols);
          const xe=i===count-1?1:xCuts[x+1],ye=stack&&!i?1:yCuts[y+1];
          show(slots[i],{x:xCuts[x]*width,y:yCuts[y]*height,w:(xe-xCuts[x])*width,h:(ye-yCuts[y])*height},2);
        }
        for(let i=1;i<cols;i++)divider(n++,"x",i,xCuts[i],0,
          !stack&&count%cols&&i>=count%cols?yCuts[rows-1]:1);
        for(let i=1;i<rows;i++)divider(n++,"y",i,yCuts[i],stack?xCuts[1]:0,1);
      }
      order.forEach((v,i)=>{
        v.box=constrain(v.box,width,height);
        show(v,v.box,6+i*2);
      });
    }
    for(const v of views)if(!v.shown&&v.win){
      v.win.hidden=true;v.rect=null;
      if(v.image.width!==1)v.image.width=v.image.height=1;
    }
    for(let i=n;i<bars.length;i++)bars[i].hidden=true;
    if(reapply&&(active||was||selected))apply();
  }

  function schedule(){
    if(!layoutFrame)layoutFrame=requestAnimationFrame(()=>{layoutFrame=0;layout()});
  }
  function begin(e,kind,v,bar){
    if(!active||drag||(e.button!==0&&e.type!=="pointermove")||api.busy())return;
    e.preventDefault();e.stopPropagation();
    if(v&&!focus(v))return;
    const p=api.pose();
    drag={kind,v,bar,p,id:e.pointerId,x:e.clientX,y:e.clientY,initial:v?{...v.outer}:null,at:bar?.at};
    host.setPointerCapture?.(e.pointerId);
    host.classList.add("is-dragging");
  }
  function move(e){
    if(!drag||drag.id!==e.pointerId)return;
    e.preventDefault();
    const {kind,v,initial:b,bar,p}=drag,dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(kind==="cut"){
      shiftCut(bar.axis,bar.index,drag.at+(bar.axis==="x"?dx/lastWidth:dy/lastHeight));return;
    }
    if(kind==="pan"){
      const c=Math.cos(p.a),s=Math.sin(p.a),{w,h}=info(v);
      api.setPose({...p,x:p.x-(dx*c+dy*s)/(p.z*w),y:p.y-(-dx*s+dy*c)/(p.z*h)});
      return;
    }
    if(kind==="move"){
      if(!v.box){
        if(Math.hypot(dx,dy)<5)return;
        b.w=Math.min(b.w,lastWidth*.78);b.h=Math.min(b.h,lastHeight*.8);
        float(v,b);
      }
      v.box={...b,x:b.x+dx,y:b.y+dy};
      strip?.classList.toggle("is-dv-dock",overStrip(e));
    }else v.box={...b,w:Math.min(lastWidth-b.x,b.w+dx),h:Math.min(lastHeight-b.y,b.h+dy)};
    schedule();
  }
  function end(e){
    if(!drag||e.pointerId!==drag.id)return;
    const drop=e.type==="pointerup"&&drag.kind==="move"&&drag.v.box&&overStrip(e);
    if(drop)dock(drag.v);
    drag=null;host.classList.remove("is-dragging");strip?.classList.remove("is-dv-dock");
    if(layoutFrame){cancelAnimationFrame(layoutFrame);layoutFrame=0}
    if(active){layout();api.tabs()}
    if(host.hasPointerCapture?.(e.pointerId))host.releasePointerCapture(e.pointerId);
  }
  function overStrip(e){
    const r=strip?.getBoundingClientRect();
    return !!r&&e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom;
  }
  // Delay detaching until the pointer has clearly left the tab strip.
  // A normal tab click and horizontal touch scrolling retain their defaults.
  strip?.addEventListener("pointerdown",e=>{
    if(drag||paused||narrow.matches||e.button!==0||e.target.closest("button")||api.busy())return;
    const id=Number(e.target.closest(".ps-doc-tab")?.dataset.viewId);
    const v=views.find(t=>t.uid===id);if(!v)return;
    const stop=()=>{
      window.removeEventListener("pointermove",detach,true);
      window.removeEventListener("pointerup",stop,true);
      window.removeEventListener("pointercancel",stop,true);
    };
    const detach=ev=>{
      if(ev.pointerId!==e.pointerId||ev.clientY<strip.getBoundingClientRect().bottom+10)return;
      stop();if(!ev.buttons||!views.includes(v)||!focus(v))return;
      const r=(active?host:area).getBoundingClientRect();
      const w=r.width*.68,h=r.height*.7;
      float(v,{x:ev.clientX-r.left-w*.45,y:ev.clientY-r.top-14,w,h});
      layout(true);api.tabs();begin(ev,"move",v);
    };
    window.addEventListener("pointermove",detach,true);
    window.addEventListener("pointerup",stop,true);
    window.addEventListener("pointercancel",stop,true);
  });
  host.addEventListener("pointermove",move);
  for(const k of ["pointerup","lostpointercapture","pointercancel"])host.addEventListener(k,end);
  function resize(){
    if(mode==="tabs"||paused)return false;
    if(!sizeFrame)sizeFrame=requestAnimationFrame(()=>{
      sizeFrame=0;
      if(paused||mode==="tabs")return;
      if(active===narrow.matches||host.clientWidth!==lastWidth||host.clientHeight!==lastHeight||
         active&&area.offsetTop!==host.offsetTop+selected.rect?.y)layout();
    });
    return active&&!narrow.matches;
  }
  if(typeof ResizeObserver!=="undefined")new ResizeObserver(resize).observe(host);
  narrow.addEventListener("change",resize);
  function setPaused(next){
    if(paused===next)return;
    if(next)remember();
    paused=next;layout(false);
  }
  return {items,documents,tabs,mode:setPaused,update,closeDuplicate,capture,opened,pickDocument,
    view,painted,resize,activeTitle:()=>selected&&title(selected)};
}
