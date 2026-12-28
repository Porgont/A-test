/* Shared photo workspace for a camera file and for the current image layer.
   Only the final acceptance mutates the editor. */
const PS_PHOTO_FIELDS={
    light:[["temperature","色温",-100],["tint","色调",-100],["exposure","曝光",-5,5,.05],["contrast","对比度",-100],["saturation","饱和度",-100]],
    noise:[["luminance","明亮度"],["detail","保留细节",0,100,1,50],["colorNoise","颜色降噪"],["sharpen","锐化",0,150]],
    strength:[["focal","焦距 (mm)",1,2400,1,35],["aperture","光圈 (f/)",.7,64,.1,4],["profileStrength","扭曲度",0,200,1,100],["shadeStrength","暗角",0,200,1,100]],
    manualBox:[["distortion","扭曲度",-100],["vignette","暗角",-100],["midpoint","中点",0,100,1,50],["redCyan","红色 / 青色",-100],["blueYellow","蓝色 / 黄色",-100],["scale","缩放 (%)",100,180,1,100]]
  };
function psPhotoActionFields(){
  const {light,noise,manualBox}=PS_PHOTO_FIELDS;
  return [...light,...noise,...manualBox].map(([name,label,min=0,max=100,step=1,initial=0])=>[name,label,min,max,step,"",initial])
    .concat([["removeCA","移除色差",0,1,1,"",0,["关","开"]]]);
}
function createPsCamera(){
  const dlg=document.getElementById("ps-camera-dialog");
  const ui=Object.fromEntries(Array.from(dlg.querySelectorAll("[data-photo]"),el=>[el.dataset.photo,el]));
  const title=document.getElementById("ps-photo-title"),rows=new Map();
  const fields=PS_PHOTO_FIELDS;
  let state=null;
  const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
  const makeCanvas=(w,h)=>{const c=document.createElement("canvas");c.width=w;c.height=h;return c};
  const pressed=(el,on)=>el.setAttribute("aria-pressed",on?"true":"false");
  for(const [group,items] of Object.entries(fields))for(const [key,label,min=0,max=100,step=1,value=0] of items){
    const line=document.createElement("div");line.className="ps-photo-row";line.dataset.param=key;
    const name=document.createElement("label"),range=document.createElement("input"),number=document.createElement("input");
    range.type="range";number.type="number";name.htmlFor=range.id="ps-photo-"+key;name.textContent=label;
    for(const el of [range,number]){
      el.min=min;el.max=max;el.step=step;el.value=value;el.setAttribute("aria-label",label);
      el.addEventListener("input",()=>{
        if(!state||!Number.isFinite(el.valueAsNumber))return;
        const v=clamp(el.valueAsNumber,+el.min,+el.max);
        state.params[key]=v;range.value=v;if(el===range)number.value=v;
        if(key==="luminance"||key==="vignette")syncDependent();
        queuePreview();
      });
      el.addEventListener("change",()=>{if(state)number.value=range.value=state.params[key]});
    }
    name.ondblclick=range.ondblclick=()=>{if(state){set(key,state.initial[key]);syncDependent();queuePreview()}};
    line.append(name,range,number);ui[group].append(line);
    rows.set(key,{line,range,number,value});
  }
  function set(key,value){
    const line=rows.get(key);if(!line)return;
    const v=clamp(Number.isFinite(+value)?+value:line.value,+line.range.min,+line.range.max);
    state.params[key]=v;line.number.value=v;line.range.value=v;
  }
  const initial=Object.fromEntries(Array.from(rows,([k,v])=>[k,v.value]));
  ui.lens.add(new Option("选择镜头配置文件",""));
  for(const type of ["FE","E"]){
    const group=document.createElement("optgroup");group.label="Sony "+type;
    for(const profile of PS_LENS_DATA)if(profile.model.startsWith(type+" "))group.append(new Option(profile.model,profile.model));
    ui.lens.append(group);
  }
  function syncDependent(){
    const p=state.params,lens=PS_LENS_DATA.find(x=>x.model===p.lens);
    for(const [key,off] of [["midpoint",!p.vignette],["detail",!p.luminance]]){
      const {range,number}=rows.get(key);range.disabled=number.disabled=off;
    }
    ui.enabled.disabled=!lens;ui.enabled.checked=p.enabled&&!!lens;
    ui.removeCA.checked=p.removeCA;ui.lens.value=p.lens||"";
    ui.strength.hidden=!lens;
    if(!lens){ui.note.textContent="未匹配到镜头。可手动选择，或使用手动校正。";return}
    const lo=lens.distortion[0][0],hi=lens.distortion.at(-1)[0];
    const lensZoom=rows.get("focal");
    lensZoom.line.hidden=lo===hi;
    for(const el of [lensZoom.range,lensZoom.number]){el.min=lo;el.max=hi;el.step=.1}
    set("focal",p.focal);
    for(const key of ["shadeStrength","aperture"])rows.get(key).line.hidden=!lens.shade;
    for(const [key] of fields.strength){
      const {range,number}=rows.get(key);range.disabled=number.disabled=!p.enabled;
    }
    ui.note.textContent=lens.shade?"Lensfun · 按焦距和光圈匹配校正数据":"Lensfun · 此镜头没有暗角数据，可在手动面板调整";
  }
  function tab(profiles){
    ui.profileBox.hidden=!profiles;ui.manualBox.hidden=profiles;
    pressed(ui.profiles,profiles);pressed(ui.manual,!profiles);
  }
  ui.manual.onclick=()=>tab(false);ui.profiles.onclick=()=>tab(true);
  ui.enabled.onchange=()=>{state.params.enabled=ui.enabled.checked;syncDependent();queuePreview()};
  ui.removeCA.onchange=()=>{state.params.removeCA=ui.removeCA.checked;queuePreview()};
  ui.lens.onchange=()=>{
    const p=state.params,lens=PS_LENS_DATA.find(x=>x.model===ui.lens.value);
    p.enabled=!!lens;p.lens=ui.lens.value;
    if(lens){
      p.focal=state.meta.focal||lens.distortion[0][0];
      set("aperture",state.meta.aperture||lens.shade?.[0][1]||4);
    }
    syncDependent();queuePreview();
  };
  function reset(params={}){
    const s=state,base=s.initial;
    s.params={...base,lens:params.lens||base.lens,enabled:!!params.enabled,removeCA:!!params.removeCA};
    for(const el of [rows.get("focal").range,rows.get("focal").number]){el.min=1;el.max=2400}
    for(const key of rows.keys())set(key,params[key]??base[key]);
    syncDependent();tab(!!s.params.lens);
    original(false);queuePreview();
  }
  ui.reset.onclick=()=>reset();
  // Robust high-pass estimates on relatively flat patches, in the original pixels.
  ui.auto.onclick=()=>{
    const s=state,w=s.source.width,h=s.source.height,tw=Math.min(192,w),th=Math.min(144,h);
    const ys=[],cs=[],c=s.source.getContext("2d");
    for(const pos of [.18,.5,.82]){
      const src=c.getImageData(Math.round((w-tw)*pos),Math.round((h-th)*pos),tw,th).data;
      for(let y=1;y<th-1;y+=2)for(let x=1;x<tw-1;x+=2){
        const j=4*(y*tw+x),stride=tw*4;
        if(src[j+3]<230||src[j+7]<230||src[j-1]<230)continue;
        const diff=k=>src[k]-(src[k-4]+src[k+4]+src[k-stride]+src[k+stride])*.25;
        const R=diff(j),G=diff(j+1),B=diff(j+2),Y=(R+2*G+B)*.25;
        if(Math.abs(Y)>40)continue;
        ys.push(Math.abs(Y));cs.push((Math.abs(R-G)+Math.abs(B-G))*.5);
      }
    }
    const median=a=>a.length?a.sort((a,b)=>a-b)[a.length>>1]:0;
    set("luminance",Math.min(90,Math.round(7*median(ys))));
    set("colorNoise",Math.min(95,Math.round(6*median(cs))));
    syncDependent();queuePreview();
  };
  function histogram(pixels,width,height){
    const c=ui.hist.getContext("2d"),w=ui.hist.width,h=ui.hist.height;
    c.clearRect(0,0,w,h);
    const data=Array.from({length:3},()=>new Uint32Array(256));
    for(const [y,rows] of psPhotoHistogramBands(width,height)){
      const end=(y+rows)*width*4;
      for(let k=y*width*4;k<end;k+=4)if(pixels[k+3]){
        data[0][pixels[k]]++;data[1][pixels[k+1]]++;data[2][pixels[k+2]]++;
      }
    }
    const top=Math.max(1,...data.map(row=>Math.max(...row)));
    c.save();c.globalCompositeOperation="screen";
    for(let v=0;v<3;v++){
      c.fillStyle=["#ed5549ba","#50be80bc","#478ff5bf"][v];c.beginPath();c.moveTo(0,h);
      for(let x=0;x<256;x++)c.lineTo(2*x,h-(h-3)*Math.sqrt(data[v][x]/top));
      c.lineTo(w,h);c.closePath();c.fill();
    }
    c.restore();
  }
  function installWorker(s){
    const source="const PS_LENS_DATA="+JSON.stringify(PS_LENS_DATA)+";\n"+psPhotoContrast.toString()+"\n"+psPhotoProcess.toString()+
      "\nlet full,fit; onmessage=({data:m})=>{try{if(m.buffer){if(m.fit)fit=m.buffer;else full=m.buffer}"+
      "const src=m.fit?fit:full;const out=psPhotoProcess(src,m.w,m.h,m.p,m.r,m.apply?v=>postMessage({id:m.id,v}):null);"+
      "postMessage({id:m.id,out},[out.buffer]);}catch(e){postMessage({id:m.id,error:true})}}";
    const url=URL.createObjectURL(new Blob([source],{type:"text/javascript"}));
    try{
      s.worker=new Worker(url);
      s.worker.onmessage=({data:m})=>{
        if(state!==s||m.id!==s.running?.id)return;
        if(m.v!=null){ui.status.textContent=Math.round(100*m.v)+"%";return}
        if(m.error){failure(s);return}
        finish(s,m.out);
      };
      s.worker.onerror=e=>{e.preventDefault();fallback(s)};
    }catch{s.worker=null}
    finally{URL.revokeObjectURL(url)}
  }
  function fallback(s){
    if(state!==s)return;
    s.worker?.terminate();s.worker=null;
    if(s.running){s.waiting=s.waiting||s.running;s.running=null;pump(s)}
  }
  function failure(s){
    if(state!==s)return;
    s.running=null;s.waiting=null;busy(false);
    ui.status.textContent="调整失败，请缩小照片尺寸后重试";
  }
  function pump(s){
    if(state!==s||s.running||!s.waiting)return;
    const m=s.running=s.waiting;s.waiting=null;
    const surface=m.fit?s.fit:s.source,key=m.fit?"sentFit":"sentFull";
    try{
      if(s.worker){
        if(s[key]===surface)s.worker.postMessage(m);
        else{
          const data=surface.getContext("2d").getImageData(0,0,m.w,m.h).data;
          s.worker.postMessage({...m,buffer:data},[data.buffer]);s[key]=surface;
        }
      }else{
        const src=surface.getContext("2d").getImageData(0,0,m.w,m.h).data;
        // Some embedded browsers disallow Blob workers. Yield between strips.
        const area=m.r||{x:0,y:0,w:m.w,h:m.h},out=new Uint8ClampedArray(area.w*area.h*4);
        let y=0;
        function run(){
          if(state!==s)return;
          if(m.id!==s.id){s.running=null;pump(s);return}
          try{
            const rows=Math.min(area.h-y,Math.max(1,Math.floor(70000/area.w)));
            out.set(psPhotoProcess(src,m.w,m.h,m.p,{x:area.x,y:area.y+y,w:area.w,h:rows}),y*area.w*4);
            y+=rows;
            if(y<area.h){if(m.apply)ui.status.textContent=Math.round(y*100/area.h)+"%";setTimeout(run,0)}
            else finish(s,out);
          }catch{failure(s)}
        }
        setTimeout(run,0);
      }
    }catch{failure(s)}
  }
  function finish(s,data){
    if(state!==s)return;
    const m=s.running;s.running=null;
    if(m.id===s.id){
      if(m.apply){submit(s,new ImageData(data,m.w,m.h));return}
      const w=m.r?.w||m.w,h=m.r?.h||m.h;
      ui.preview.getContext("2d").putImageData(new ImageData(data,w,h),0,0);
      histogram(data,w,h);ui.status.textContent="";dlg.removeAttribute("aria-busy");
    }
    pump(s);
  }
  function queuePreview(delay=40){
    const s=state;if(!s?.source||s.applying)return;
    clearTimeout(s.timer);
    s.id++;s.waiting=null;original(false);dlg.setAttribute("aria-busy","true");
    s.timer=setTimeout(()=>{
      if(state!==s||s.applying)return;
      const surface=s.zoom?s.source:s.fit;
      s.waiting={id:s.id,p:{...s.params},w:surface.width,h:surface.height,r:s.zoom?s.rect:null,fit:!s.zoom};
      pump(s);
    },delay);
  }
  function showView(rebuild=true){
    const s=state;if(!s?.source||s.applying)return;
    const W=s.source.width,H=s.source.height;
    const w=Math.max(1,ui.stageView.clientWidth-24),h=Math.max(1,ui.stageView.clientHeight-24);
    const fit=Math.min(w/W,h/H,1),cw=Math.min(w,W),ch=Math.min(h,H);
    if(rebuild){
      const k=Math.min(fit,Math.sqrt(740000/(W*H))),fw=Math.max(1,Math.round(W*k)),fh=Math.max(1,Math.round(H*k));
      s.fit=makeCanvas(fw,fh);
      const c=s.fit.getContext("2d");c.imageSmoothingQuality="high";c.drawImage(s.source,0,0,fw,fh);
    }
    s.rect={x:clamp(Math.round(s.center.x-cw/2),0,W-cw),y:clamp(Math.round(s.center.y-ch/2),0,H-ch),w:cw,h:ch};
    const view=s.zoom?s.rect:{x:0,y:0,w:s.fit.width,h:s.fit.height};
    ui.frame.style.width=(s.zoom?cw:Math.max(1,Math.round(W*fit)))+"px";
    ui.frame.style.height=(s.zoom?ch:Math.max(1,Math.round(H*fit)))+"px";
    for(const canvas of [ui.before,ui.preview]){
      canvas.width=view.w;canvas.height=view.h;
      canvas.getContext("2d").drawImage(s.zoom?s.source:s.fit,view.x,view.y,view.w,view.h,0,0,view.w,view.h);
    }
    pressed(ui.fit,!s.zoom);pressed(ui.zoom,s.zoom);
    ui.frame.classList.toggle("can-pan",s.zoom);
    queuePreview(0);
  }
  function original(on){
    if(!state)return;
    state.original=on;pressed(ui.original,on);
    ui.before.hidden=!on&&!state.compare;ui.divider.hidden=on||!state.compare;
    ui.before.style.clipPath=on?"none":"inset(0 "+(100-Number(ui.split.value))+"% 0 0)";
    ui.preview.style.clipPath=on?"inset(0 0 0 100%)":state.compare?"inset(0 0 0 "+ui.split.value+"%)":"none";
    ui.divider.style.left=ui.split.value+"%";
  }
  ui.original.onclick=()=>original(!state.original);
  ui.compare.onclick=()=>{state.compare=!state.compare;pressed(ui.compare,state.compare);ui.split.hidden=!state.compare;original(false)};
  ui.split.oninput=()=>original(false);
  ui.zoom.onclick=()=>{state.zoom=true;showView(false)};
  ui.fit.onclick=()=>{state.zoom=false;showView(false)};
  ui.frame.onpointerdown=e=>{
    const s=state;if(!s||s.applying||e.button!==0)return;
    const b=ui.frame.getBoundingClientRect();
    const split=s.compare&&!s.original&&(!s.zoom||Math.abs(e.clientX-b.left-b.width*ui.split.value/100)<20);
    if(!s.zoom&&!split){
      s.center={x:(e.clientX-b.left)*s.source.width/b.width,y:(e.clientY-b.top)*s.source.height/b.height};
      s.zoom=true;showView(false);return;
    }
    e.preventDefault();ui.frame.setPointerCapture(e.pointerId);
    s.drag={id:e.pointerId,x:e.clientX,y:e.clientY,rect:s.rect,split,b};
    if(split)ui.frame.onpointermove(e);
  };
  ui.frame.onpointermove=e=>{
    const s=state,d=s?.drag;if(!d||d.id!==e.pointerId)return;
    if(d.split){ui.split.value=clamp((e.clientX-d.b.left)/d.b.width*100,0,100);original(false);return}
    s.center.x=d.rect.x+d.rect.w/2+d.x-e.clientX;s.center.y=d.rect.y+d.rect.h/2+d.y-e.clientY;
    if(!s.frame)s.frame=requestAnimationFrame(()=>{s.frame=0;if(state===s)showView(false)});
  };
  ui.frame.onlostpointercapture=()=>{if(state)state.drag=null};
  const observer=new ResizeObserver(()=>{if(state?.fit&&dlg.open&&!ui.layout.hidden)showView()});
  function busy(yes){
    state.applying=yes;
    ui.controls.inert=yes;ui.accept.disabled=ui.reset.disabled=yes;
    if(yes){dlg.setAttribute("aria-busy","true");ui.status.textContent="正在处理原图"}
    else dlg.removeAttribute("aria-busy");
  }
  function cleanup(s){
    if(!s)return;
    clearTimeout(s.timer);cancelAnimationFrame(s.frame||0);observer.disconnect();
    s.controller?.abort();s.worker?.terminate();
    for(const canvas of [ui.before,ui.preview]){canvas.width=1;canvas.height=1}
    s.worker=s.fit=s.source=s.sentFit=s.sentFull=null;
    dlg.removeAttribute("aria-busy");
    if(dlg.open)dlg.close();
    if(state===s)state=null;
  }
  function submit(s,image){
    try{
      const result={params:{...s.params},image,meta:s.meta,half:s.half};
      if(s.file&&!image)result.source=s.source;
      cleanup(s);s.resolve(result);
    }catch(err){s.reject(err)}
  }
  function cancel(){
    const s=state;if(!s)return;
    cleanup(s);s.resolve(null);
  }
  dlg.addEventListener("cancel",e=>{e.preventDefault();cancel()});
  dlg.addEventListener("close",()=>{if(!dlg.open)cancel()});
  ui.close.onclick=ui.cancel.onclick=cancel;
  ui.accept.onclick=()=>{
    const s=state;if(!s?.source||s.applying)return;
    const p=s.params;
    if(!p.temperature&&!p.tint&&!p.exposure&&!p.contrast&&!p.saturation&&!p.luminance&&!p.colorNoise&&!p.sharpen&&!p.distortion&&!p.vignette&&!p.redCyan&&!p.blueYellow&&p.scale===100&&!p.removeCA&&!p.enabled){
      submit(s,null);return;
    }
    clearTimeout(s.timer);busy(true);
    s.waiting={id:++s.id,p:{...p},w:s.source.width,h:s.source.height,fit:false,apply:true};
    pump(s);
  };
  function show(s,source,meta,params){
    if(state!==s)return;
    s.source=source;s.meta=psPhotoMeta(meta||{});s.zoom=false;s.compare=false;
    s.center={x:source.width/2,y:source.height/2};
    const m=s.meta,lens=psMatchLens(m);
    s.initial={...initial,lens:lens?.model||"",aperture:m.aperture||4,focal:m.focal||lens?.distortion[0][0]||35};
    ui.meta.textContent=[[m.make,m.model].filter(Boolean).join(" "),m.lens,m.focal?m.focal+" mm":"",m.aperture?"ƒ/"+Math.round(m.aperture*10)/10:"",m.iso?"ISO "+m.iso:""].filter(Boolean).join(" · ");
    ui.meta.hidden=!ui.meta.textContent;
    ui.meta.title=ui.meta.textContent;
    ui.dimensions.textContent=source.width+" × "+source.height+(s.file?" · sRGB 8 bit":"")+(s.half?" · ½":"");
    ui.wait.hidden=true;ui.layout.hidden=false;ui.accept.hidden=ui.reset.hidden=false;
    ui.controls.scrollTop=0;
    ui.split.hidden=true;ui.split.value=50;pressed(ui.compare,false);
    busy(false);installWorker(s);
    reset(params);
    showView();observer.observe(ui.stageView);
  }
  async function decode(s,half){
    s.controller?.abort();
    const signal=(s.controller=new AbortController()).signal;
    ui.half.hidden=half;ui.wait.classList.remove("is-error");s.half=half;
    try{
      const {image,meta}=await psReadRaw(s.file,signal,text=>{ui.stage.textContent=text},half);
      if(state!==s||signal.aborted)return;
      const canvas=makeCanvas(image.width,image.height);
      canvas.getContext("2d").putImageData(image,0,0);
      show(s,canvas,meta,{});
    }catch(error){
      if(state!==s||signal.aborted)return;
      ui.wait.classList.add("is-error");
      ui.stage.textContent=error.message||"RAW 像素读取失败";
    }
  }
  ui.half.onclick=()=>{if(state?.file)decode(state,true)};
  function open({source,file,name,meta,params}){
    if(state)return Promise.resolve(null);
    return new Promise((resolve,reject)=>{
      const s=state={resolve,reject,file,id:0,half:false};
      try{
        ui.file.textContent=name||file?.name||"";ui.file.title=ui.file.textContent;
        title.textContent=file?"RAW 显影":"Camera Raw 滤镜";
        ui.accept.textContent=file?"打开图像":"确定";
        ui.status.textContent="";
        ui.wait.hidden=!file;ui.layout.hidden=ui.accept.hidden=ui.reset.hidden=!!file;
        dlg.classList.toggle("is-raw",!!file);
        dlg.showModal();
        if(file)decode(s,false);else show(s,source,meta,params);
      }catch(error){cleanup(s);reject(error)}
    });
  }
  return {open};
}
