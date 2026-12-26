/* Layer playback, reference window and local time-lapse for pen mode.
   These never change the visibility flags in the document. */
function createPsDrawAssist(ui,api,prefs,out){
  const {app,root,svg}=ui;
  const makePanel=(id,markup)=>{
    const panel=document.createElement("section");panel.id=id;panel.hidden=true;
    panel.innerHTML=markup;root.append(panel);return panel;
  };
  const b=(id,icon,label)=>'<button type="button" data-step="'+id+'" title="'+label+'" aria-label="'+label+'">'+icon+'</button>';
  const strip=makePanel("ps-draw-timeline",
    b("prev","‹","上一帧")+'<div class="draw-frames"></div>'+b("next","›","下一帧")+
    '<div class="draw-frame-controls">'+b("play",svg("video"),"播放")+
    '<label><input type="range" min="1" max="30" aria-label="帧率"><output></output></label>'+
    b("onion","洋葱皮","上一帧半透明参考")+b("new",svg("plus"),"新建图层")+b("copy",svg("layers"),"复制图层")+b("exit",svg("close"),"关闭辅助")+'</div>');
  const frames=strip.querySelector(".draw-frames"),step=k=>strip.querySelector('[data-step="'+k+'"]');
  const ref=makePanel("ps-draw-reference",'<div class="draw-ref-grip"><strong>参考</strong>'+b("current","画布","参考当前画布")+b("load","图像","导入参考图像")+b("close",svg("close"),"关闭参考")+'</div><canvas width="360" height="240"></canvas>');
  const refCanvas=ref.lastElementChild,refHead=ref.firstElementChild;
  const get=k=>strip.querySelector(k);
  const tr=(cn,en)=>document.documentElement.lang==="en"?en:cn;
  let kind="",lastDoc=null,rows=[],index=0,playing=false,timer=0,cache=null,dirty=true,chosen="",listKey="",raf=0;
  let source=null,projection=null,refFrame=0,refLoad=0;
  const fps=get("input");
  function updateRate(){fps.value=prefs.fps;get("output").textContent=prefs.fps+" fps"}
  updateRate();
  fps.oninput=()=>{prefs.fps=fps.valueAsNumber;updateRate();ui.save()};
  function invalidate(){dirty=true}
  function free(){out.dispose(cache);cache=null;invalidate()}
  function viewSource(){
    if(!kind||!rows.length||contextBusy())return null;
    if(!dirty)return cache;
    const id=playing?rows[index]?.id:api.state().layerId;
    if(!rows.some(r=>r.id===id))return null;
    free();
    if(kind==="animation"&&!playing&&prefs.onion&&index>0){
      // Composite the previous frame between the background and current ink.
      const bg=api.frames().find(l=>l.visible&&l.background);
      const s=api.state();
      cache=bg?api.frame(bg.id):out.make(s.width,s.height);
      const ctx=cache.getContext("2d");
      for(const [key,opacity] of [[rows[index-1].id,.22],[id,1]]){
        const frame=api.frame(key);ctx.globalAlpha=opacity;ctx.drawImage(frame,0,0);out.dispose(frame);
      }
    }else cache=api.frame(id,true);
    dirty=false;return cache;
  }
  function contextBusy(){return !!api.state().transform}
  function reposition(){
    const target=frames.children[index];
    if(!target)return;
    for(const child of frames.children)child.setAttribute("aria-pressed",String(child===target));
    if(target.offsetLeft<frames.scrollLeft||target.offsetLeft+target.offsetWidth>frames.scrollLeft+frames.clientWidth)
      frames.scrollLeft=target.offsetLeft-(frames.clientWidth-target.offsetWidth)/2;
    step("prev").disabled=index<=0;step("next").disabled=index===rows.length-1;
  }
  function refreshFrames(){
    if(!kind)return;
    const s=api.state();rows=out.pages();
    const key=JSON.stringify(rows);
    if(key!==listKey){
      listKey=key;frames.replaceChildren();invalidate();
      rows.forEach((l,i)=>{
        const el=document.createElement("button");el.type="button";el.dataset.index=i;el.title=l.name;
        el.textContent=(kind==="animation"?tr("帧 ","Frame "):tr("页 ","Page "))+(i+1);frames.append(el);
      });
    }
    if(chosen!==s.layerId){chosen=s.layerId;invalidate()}
    if(!playing)index=Math.max(0,rows.findIndex(r=>r.id===chosen));
    index=Math.max(0,Math.min(index,rows.length-1));
    step("play").disabled=rows.length<2;
    step("onion").setAttribute("aria-pressed",String(prefs.onion));reposition();
  }
  function stop(redraw=true){
    clearTimeout(timer);playing=false;step("play").innerHTML=svg("video");step("play").setAttribute("aria-pressed","false");
    invalidate();
    if(redraw){refreshFrames();api.redraw()}
  }
  function play(){
    if(playing){stop();return}
    if(rows.length<2)return;
    playing=true;step("play").textContent="Ⅱ";step("play").setAttribute("aria-pressed","true");
    const show=()=>{
      if(!playing||!rows.length||!ui.on()||contextBusy()){stop();return}
      index=(index+1)%rows.length;invalidate();reposition();api.redraw();
      timer=setTimeout(show,1000/prefs.fps);
    };show();
  }
  function setMode(next,redraw=true){
    stop(false);kind=next;free();listKey="";rows=[];strip.hidden=!kind;
    app.classList.toggle("has-draw-frames",!!kind);strip.dataset.kind=kind;
    if(kind){
      for(const el of [step("play"),step("onion"),fps.parentElement])el.hidden=kind!=="animation";
      refreshFrames();
    }
    if(redraw){ui.refit();api.redraw()}
  }
  strip.addEventListener("click",e=>{
    const btn=e.target.closest("button");if(!btn||ui.busy())return;
    const k=btn.dataset.step;
    if(k==="play"){play();return}
    stop(false);
    if(k==="exit"){setMode("");return}
    if(k==="onion"){prefs.onion=!prefs.onion;ui.save()}
    else if(k==="new")api.addFrame();
    else if(k==="copy")api.copyFrame();
    else{
      const n=k==="prev"?index-1:k==="next"?index+1:Number(btn.dataset.index);
      if(rows[n])api.selectFrame(rows[n].id);
    }
    refreshFrames();api.redraw();api.focus();
  });
  function referenceFrame(){
    refFrame=0;
    if(ref.hidden||!ui.on())return;
    const c=source||viewSource()||api.canvas(),f=Math.min(630/c.width,520/c.height,2);
    refCanvas.width=Math.max(1,Math.round(c.width*f));refCanvas.height=Math.max(1,Math.round(c.height*f));
    refCanvas.getContext("2d").drawImage(c,0,0,refCanvas.width,refCanvas.height);
    refHead.querySelector('[data-step="current"]').setAttribute("aria-pressed",String(!source));
    refHead.querySelector('[data-step="load"]').setAttribute("aria-pressed",String(!!source));
  }
  function dropSource(){refLoad++;source?.close?.();source=null}
  function reference(visible){
    ref.hidden=!visible;
    if(!visible){dropSource();out.dispose(refCanvas)}else referenceFrame();
  }
  const picker=document.createElement("input");
  picker.type="file";picker.accept="image/*";
  picker.onchange=async()=>{
    const f=picker.files[0],gen=++refLoad;if(!f)return;
    try{
      const next=await out.bitmap(f);
      if(gen!==refLoad){next.close?.();return}
      dropSource();source=next;referenceFrame();
    }catch{api.toast("参考图像无法打开")}
  };
  refHead.addEventListener("click",e=>{
    const k=e.target.closest("button")?.dataset.step;
    if(k==="close"){reference(false);ui.sync()}
    if(k==="current"){dropSource();referenceFrame()}
    if(k==="load"){picker.value="";picker.click()}
  });
  let drag=null;
  function constrain(x,y){
    const b=app.getBoundingClientRect(),h=document.getElementById("ps-draw-bar").getBoundingClientRect().bottom;
    ref.style.left=Math.max(3,Math.min(x-b.left,b.width-ref.offsetWidth-3))+"px";
    ref.style.right="auto";ref.style.top=Math.max(h+2,Math.min(y,b.bottom-ref.offsetHeight-3))-b.top+"px";
  }
  function contain(){if(!ref.hidden){const r=ref.getBoundingClientRect();constrain(r.x,r.y)}}
  const resize=new ResizeObserver(contain);resize.observe(ref);resize.observe(app);
  refHead.onpointerdown=e=>{
    if(e.target.closest("button"))return;
    const r=ref.getBoundingClientRect();drag={x:e.clientX-r.left,y:e.clientY-r.top};refHead.setPointerCapture(e.pointerId);
  };
  refHead.onpointermove=e=>{if(drag&&refHead.hasPointerCapture(e.pointerId))constrain(e.clientX-drag.x,e.clientY-drag.y)};
  refHead.onlostpointercapture=()=>{drag=null};
  function project(){
    if(projection&&!projection.closed){projection.close();projection=null;return}
    projection=window.open("","_blank","popup,width=1024,height=768");
    if(!projection){api.toast("浏览器阻止了投射窗口，请允许弹出窗口后重试");return}
    const d=projection.document;d.title=api.state().name;
    d.body.style.cssText="margin:0;background:#161617;display:grid;place-items:center;height:100vh";
    const canvas=d.createElement("canvas");canvas.style.cssText="width:100%;height:100vh;object-fit:contain";d.body.append(canvas);
    projection.addEventListener("pagehide",()=>{projection=null;if(ui.on())ui.sync()},{once:true});
    present();
  }
  function present(){
    raf=0;
    if(!ui.on()||!projection||projection.closed)return;
    try{
      const dest=projection.document.querySelector("canvas"),src=viewSource()||api.canvas();
      if(!dest)return;
      const scale=Math.min(1,2560/Math.max(src.width,src.height));
      dest.width=Math.max(1,Math.round(src.width*scale));dest.height=Math.max(1,Math.round(src.height*scale));
      dest.getContext("2d").drawImage(src,0,0,dest.width,dest.height);
    }catch{projection=null}
  }
  // Capture only finished history states, never the full screen or pointer
  // stream. Keep a bounded sequence of local JPEGs for this drawing session.
  const viewer=makePanel("ps-draw-replay",'<div><strong>延时回放</strong>'+b("close",svg("close"),"关闭回放")+'</div><canvas></canvas><div>'+b("play",svg("video"),"播放")+'<input type="range" value="0" min="0" max="1" aria-label="时间"><output></output></div>');
  const replayCanvas=viewer.querySelector("canvas"),seek=viewer.querySelector("input"),clips=[];
  let recording=false,revision=null,runId=0,pending=0,readBusy=false,again=false,total=0;
  let replayId=0,playTimer=0,playingBack=false,sequence=0;
  async function recordFrame(gen){
    pending=0;if(!recording||gen!==runId||!ui.on())return;
    if(readBusy){again=true;return}
    const src=api.canvas(),f=Math.min(1,1080/Math.max(src.width,src.height));
    const c=out.make(Math.max(1,Math.round(src.width*f)),Math.max(1,Math.round(src.height*f)));
    const ctx=c.getContext("2d");
    ctx.fillStyle="#fff";ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(src,0,0,c.width,c.height);
    readBusy=true;
    try{
      const data=await out.encode(c,"image/jpeg",.88);
      if(gen!==runId)return;
      clips.push(data);total+=data.size;
      // Keep the beginning and the latest stroke. Decimate older images
      // so a long painting session stays within a small memory budget.
      if(clips.length>300||total>42*1024*1024){
        for(let i=clips.length-2;i>0;i-=2)total-=clips.splice(i,1)[0].size;
      }
    }catch{if(gen===runId){recording=false;api.toast("此浏览器无法录制画布")}}
    finally{
      out.dispose(c);readBusy=false;
      if(again&&recording){again=false;requestCapture()}
      if(ui.on()&&!ui.tools.hidden)ui.sync();
    }
  }
  function requestCapture(){
    if(!recording||pending)return;
    const gen=runId;pending=requestAnimationFrame(()=>recordFrame(gen));
  }
  function setRecord(on){
    recording=on;revision=api.revision();
    if(on)requestCapture();
    else if(pending){cancelAnimationFrame(pending);pending=0}
  }
  function clear(){
    setRecord(false);again=false;runId++;clips.length=0;total=0;revision=null;stopReplay();
  }
  function stopReplay(close=true){
    replayId++;playingBack=false;clearTimeout(playTimer);
    viewer.querySelector('[data-step="play"]').innerHTML=svg("video");
    if(close){out.dispose(replayCanvas);viewer.hidden=true}
  }
  async function preview(n){
    const gen=++replayId,frame=clips[n];if(!frame)return;
    const image=await out.bitmap(frame);
    if(gen!==replayId||viewer.hidden){image.close?.();return}
    replayCanvas.width=image.width;replayCanvas.height=image.height;
    replayCanvas.getContext("2d").drawImage(image,0,0);image.close?.();
    seek.value=n;viewer.querySelector("output").textContent=(n+1)+" / "+clips.length;
    if(playingBack)playTimer=setTimeout(()=>preview((n+1)%clips.length),1000/prefs.fps);
  }
  function playReplay(){
    playingBack=true;viewer.querySelector('[data-step="play"]').textContent="Ⅱ";
    preview(seek.valueAsNumber);
  }
  function replay(){
    if(!clips.length)return;
    if(playing)stop();
    viewer.hidden=false;seek.max=clips.length-1;seek.value=0;
    stopReplay(false);playReplay();
  }
  seek.oninput=()=>{stopReplay(false);preview(seek.valueAsNumber)};
  viewer.onclick=e=>{
    const k=e.target.closest("button")?.dataset.step;
    if(k==="close")stopReplay();
    if(k==="play")playingBack?stopReplay(false):playReplay();
  };
  function painted(){
    if(!ui.on())return;
    if(kind)invalidate();
    if(!ref.hidden&&!source&&!refFrame)refFrame=requestAnimationFrame(referenceFrame);
    if(projection&&!raf)raf=requestAnimationFrame(present);
  }
  function reset(){
    clear();setMode("",false);reference(false);lastDoc=null;
    if(projection&&!projection.closed)projection.close();
    projection=null;
  }
  function sync(){
    const s=api.state();
    if(Number(fps.value)!==prefs.fps)updateRate();
    if(lastDoc!=null&&lastDoc!==s.id)reset();
    lastDoc=s.id;
    if(recording&&revision!==api.revision()){revision=api.revision();requestCapture()}
    if(kind){
      if(playing&&(s.transform||s.layerId!==chosen))stop(false);
      const prev=chosen;refreshFrames();
      if(prev!==chosen){
        const n=++sequence;
        requestAnimationFrame(()=>{if(ui.on()&&kind&&n===sequence)api.redraw()});
      }
    }
  }
  function beforeDown(){
    if(playing){stop();return true}
    if(!viewer.hidden){stopReplay();return true}
    return false;
  }
  return {viewSource,painted,sync,exit:reset,beforeDown,setMode,reference,project,record:setRecord,clear,replay,clips,
    state:()=>({kind,recording,reference:!ref.hidden,projection:!!projection&&!projection.closed})};
}
