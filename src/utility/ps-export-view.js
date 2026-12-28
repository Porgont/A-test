// The export raster, the cached proof and the compositor transform have
// separate lifetimes. Pointer events never call drawImage or encode a file.
function createPsExportView({$,state,asset,extent,format,measure,bytes}){
  const stage=$("ps-expas-stage"),zoom=$("ps-expas-zoom");
  const panes=["a","b"].map(k=>({box:$("ps-expas-pane-"+k),canvas:$("ps-expas-cv-"+k),meta:$("ps-expas-meta-"+k)}));
  const custom=new Option("100%","custom");custom.disabled=true;custom.hidden=true;zoom.add(custom);
  const contacts=new Map(),clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  let gesture=null,frame=0,timer=0,resize=0,idle=0;
  function dropProof(p){
    p.bitmap?.close();p.bitmap=null;p.proof=null;
  }
  // A JPEG comparison may finish decoding mid-gesture. Do not upload it on
  // the interaction frame, or let an old proof overwrite newer settings.
  function presentDecoded(){
    idle=0;
    if(contacts.size)return;
    for(const p of panes){
      if(!p.bitmap)continue;
      const cv=p.canvas,ctx=cv.getContext("2d");
      ctx.clearRect(0,0,cv.width,cv.height);ctx.drawImage(p.bitmap,0,0);
      p.bitmap.close();p.bitmap=null;
    }
  }
  function transform(){
    frame=0;
    const st=state();if(!st||!st.geom)return;
    const {w,h,pw,ph,fit}=st.geom;
    const z=st.zoomMode==="fit"?fit:+st.zoomMode;
    const rw=w*z,rh=h*z,dx=Math.max(0,(pw+rw)/2-32),dy=Math.max(0,(ph+rh)/2-32);
    st.panX=clamp(st.panX,-dx,dx);st.panY=clamp(st.panY,-dy,dy);
    const x=st.panX-rw/2,y=st.panY-rh/2;
    for(const {canvas,box} of panes){
      if(box.hidden)continue;
      canvas.style.imageRendering=z>=1&&(st.pixelPreview||st.interp==="nearest")?"pixelated":"auto";
      canvas.style.transform="translate3d("+x+"px,"+y+"px,0) scale("+rw/canvas.width+","+rh/canvas.height+")";
    }
    if(st.lastZoom!==z||st.lastChoice!==st.zoomMode){
      st.lastZoom=z;st.lastChoice=st.zoomMode;
      const name=+(z*100).toFixed(z<.1?1:0)+"%";
      zoom.value=st.zoomMode;
      if(!zoom.value){custom.textContent=name;zoom.value="custom"}
      zoom.title="预览缩放 "+name;
      for(const p of panes)if(!p.box.hidden&&p.label)p.meta.textContent=p.label+" · "+name;
    }
  }
  function schedule(){if(!frame)frame=requestAnimationFrame(transform)}
  function prove(p,it,sc,st,other,ratio){
    const config=other?{...st,fmt:st.fmt==="image/png"?"image/jpeg":"image/png",trans:true,qual:80,jpegExt:false}:st;
    const {w,h}=st.geom,cv=p.canvas;
    const raster=asset(it,sc*ratio,config);
    cv.width=raster.width;cv.height=raster.height;
    cv.getContext("2d").drawImage(raster,0,0);
    dropProof(p);
    const key=p.proof={},prefix=(other?"对比 ":"")+format(config).toUpperCase()+" · "+w+"×"+h;
    const native=measure(config,w,h);
    p.label=prefix+(native?" · 未压缩 "+bytes(native):"");
    if(native)return;
    // A small proof gives an estimate for very large exports. Full-size
    // encoding happens only on explicit export, never on a pointer move.
    const s=Math.min(1,Math.sqrt(1300000/(cv.width*cv.height)));
    let sample=cv;
    if(s<1){
      sample=document.createElement("canvas");sample.width=Math.max(1,Math.round(cv.width*s));sample.height=Math.max(1,Math.round(cv.height*s));
      sample.getContext("2d").drawImage(cv,0,0,sample.width,sample.height);
    }
    const approx=sample.width!==w||sample.height!==h;
    sample.toBlob(async b=>{
      if(!b||state()!==st||p.proof!==key||b.type!==config.fmt)return;
      p.label=prefix+" · "+(approx?"≈ ":"")+bytes(Math.round(b.size*w*h/(sample.width*sample.height)));
      p.meta.textContent=p.label+" · "+ +(st.lastZoom*100).toFixed(st.lastZoom<.1?1:0)+"%";
      if(sample===cv&&config.fmt!=="image/png"&&globalThis.createImageBitmap){
        try{
          const bitmap=await createImageBitmap(b);
          if(state()!==st||p.proof!==key){bitmap.close();return}
          p.bitmap=bitmap;
          if(!contacts.size&&!idle)presentDecoded();
        }catch{}
      }
    },config.fmt,config.qual/100);
  }
  function refresh(){
    const st=state();if(!st||!stage.isConnected)return;
    const it=st.items[st.activeIdx]||st.items[0];if(!it)return;
    const sc=st.scales[0]?.scale||1,size=extent(sc,st);
    panes[1].box.hidden=!st.twoUp;
    if(!size){
      st.geom=null;st.proofKey=null;
      for(const p of panes){p.canvas.hidden=true;dropProof(p);p.meta.textContent="导出尺寸超过限制，请减小缩放比例或画布尺寸"}
      return;
    }
    const {w,h}=size,pw=panes[0].box.clientWidth||420,ph=panes[0].box.clientHeight||320;
    const fit=Math.max(.001,Math.min((pw-16)/w,(ph-16)/h,1));
    st.geom={w,h,pw,ph,fit};
    const z=st.zoomMode==="fit"?fit:+st.zoomMode;
    const need=Math.max(.015625,z*Math.min(devicePixelRatio||1,3)*1.15);
    const max=Math.min(1,8192/w,8192/h,Math.sqrt((st.twoUp?14000000:28000000)/(w*h)));
    const ratio=Math.min(max,2**Math.ceil(Math.log2(need)));
    const key=[st.activeIdx,sc,st.iw,st.ih,w,h,st.interp,st.fmt,st.trans,st.qual,st.twoUp].join("/");
    if(st.proofKey!==key||st.proofScale<ratio||st.proofScale>ratio*4){
      st.proofKey=key;st.proofScale=ratio;
      for(const [i,p] of panes.entries()){
        p.canvas.hidden=false;
        if(!p.box.hidden)prove(p,it,sc,st,i===1,ratio);
        else{dropProof(p);p.canvas.width=p.canvas.height=1}
      }
      st.lastZoom=0;
    }
    transform();
  }
  function resetGesture(){
    const st=state(),[a,b]=contacts.values();
    if(!a||!st||!st.geom){gesture=null;stage.classList.remove("is-panning");return}
    const pane=a.box.getBoundingClientRect(),x=b?(a.x+b.x)/2:a.x,y=b?(a.y+b.y)/2:a.y;
    gesture={x,y,dx:x-(pane.left+pane.width/2)-st.panX,dy:y-(pane.top+pane.height/2)-st.panY,
      panX:st.panX,panY:st.panY,z:st.zoomMode==="fit"?st.geom.fit:+st.zoomMode,d:b?Math.max(1,Math.hypot(b.x-a.x,b.y-a.y)):0};
    stage.classList.add("is-panning");
  }
  function magnify(factor,dx=0,dy=0){
    const st=state();if(!st?.geom)return;
    const cur=st.zoomMode==="fit"?st.geom.fit:+st.zoomMode;
    const z=clamp(cur*factor,Math.min(.01,st.geom.fit/2),8);
    st.zoomMode=String(z);st.panX=dx-(dx-st.panX)*z/cur;st.panY=dy-(dy-st.panY)*z/cur;
    schedule();clearTimeout(timer);timer=setTimeout(refresh,180);
  }
  zoom.onchange=()=>{
    const st=state();if(!st||zoom.value==="custom")return;
    st.zoomMode=zoom.value;st.panX=st.panY=0;refresh();
  };
  $("ps-expas-zin").onclick=()=>magnify(1.25);
  $("ps-expas-zout").onclick=()=>magnify(.8);
  stage.addEventListener("wheel",e=>{
    const box=e.target.closest(".ps-expas-pane");if(!state()||!box)return;
    e.preventDefault();
    const r=box.getBoundingClientRect();
    magnify(Math.exp(-clamp(e.deltaY,-180,180)*.0025),e.clientX-r.left-r.width/2,e.clientY-r.top-r.height/2);
  },{passive:false});
  stage.ondblclick=()=>{if(state()){zoom.value="fit";zoom.onchange()}};
  stage.onpointerdown=e=>{
    const box=e.target.closest(".ps-expas-pane");if(!box||!state()?.geom||e.button>1||contacts.size>=2)return;
    e.preventDefault();stage.setPointerCapture(e.pointerId);
    contacts.set(e.pointerId,{x:e.clientX,y:e.clientY,box});
    clearTimeout(timer);clearTimeout(idle);resetGesture();
  };
  stage.onpointermove=e=>{
    const st=state(),p=contacts.get(e.pointerId),g=gesture;
    if(!st||!g||!p)return;
    p.x=e.clientX;p.y=e.clientY;
    const [a,b]=contacts.values(),x=b?(a.x+b.x)/2:a.x,y=b?(a.y+b.y)/2:a.y;
    let f=1;
    if(b&&g.d){
      const z=clamp(g.z*Math.hypot(a.x-b.x,a.y-b.y)/g.d,Math.min(.01,st.geom.fit/2),8);
      f=z/g.z;st.zoomMode=String(z);
    }
    st.panX=g.panX+x-g.x+g.dx*(1-f);st.panY=g.panY+y-g.y+g.dy*(1-f);schedule();
  };
  stage.onpointerup=stage.onpointercancel=stage.onlostpointercapture=e=>{
    if(!contacts.delete(e.pointerId))return;
    if(!contacts.size){clearTimeout(timer);timer=setTimeout(refresh,170)}
    resetGesture();
    if(!contacts.size)idle=setTimeout(presentDecoded,165);
  };
  if(typeof ResizeObserver!=="undefined")new ResizeObserver(()=>{
    if(!state())return;
    cancelAnimationFrame(resize);resize=requestAnimationFrame(refresh);
  }).observe(stage);
  function dispose(){
    cancelAnimationFrame(frame);cancelAnimationFrame(resize);clearTimeout(timer);frame=resize=0;
    clearTimeout(idle);contacts.clear();resetGesture();
    for(const p of panes){p.label="";dropProof(p);p.canvas.width=p.canvas.height=1}
  }
  return {refresh,dispose};
}
