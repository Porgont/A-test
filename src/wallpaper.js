// 只处理工具箱底图。保存一张已解码并缩放的静态副本，不保留文件名或原图元数据。
function createWallpaperControl(){
  const root=document.documentElement,preference="conium.wallpaper.v1",backupKey=preference+".small";
  const button=document.createElement("button");
  button.type="button";
  button.className="wallpaper-toggle";
  button.title="更换背景";
  button.setAttribute("aria-label",button.title);
  button.setAttribute("aria-haspopup","dialog");
  button.setAttribute("aria-controls","ice-background");
  button.innerHTML='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" aria-hidden="true"><rect x="2.5" y="4" width="19" height="16" rx="2"/><circle cx="8" cy="9.5" r="1.65"/><path d="m3 18 4.5-4.5 3.3 3.2 5.7-6 5 5"/></svg>';
  const dialog=document.createElement("dialog");
  dialog.id="ice-background";
  dialog.setAttribute("aria-labelledby","ice-title");
  dialog.innerHTML=`<div class="ice-heading"><h2 id="ice-title">网站背景</h2><button class="ice-close" type="button" aria-label="关闭背景设置"><svg aria-hidden="true" viewBox="0 0 20 20" width="20" height="20" stroke="currentColor" stroke-linecap="round" stroke-width="1.7"><path d="m5 5 10 10M15 5 5 15"/></svg></button></div>
    <div class="ice-choices">
      <button class="ice-choice" type="button" data-bg="ice"><span class="ice-preview" aria-hidden="true"></span><span>ICE</span></button>
      <button class="ice-choice" type="button" data-bg="image"><span class="ice-preview" aria-hidden="true"><svg width="27" height="27" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></span><span class="ice-label">上传图片</span></button>
    </div>
    <input type="file" id="ice-upload" hidden accept="image/jpeg,image/png,image/webp,image/avif,image/gif,image/bmp">
    <div class="ice-file-actions" hidden><button type="button" class="ice-change">更换图片</button><button type="button" class="ice-delete">移除图片</button></div>
    <p class="ice-info" role="status">图片仅保存在当前浏览器。选择 ICE 可恢复动态背景。</p>`;
  document.body.append(dialog);
  const one=sel=>dialog.querySelector(sel),file=one("#ice-upload"),info=one(".ice-info"),hint=info.textContent;
  const ice=one('[data-bg="ice"]'),image=one('[data-bg="image"]');
  let photo="",custom=false,sequence=0,revision="",outside=false,sessionOnly=false;
  function read(key){try{return localStorage.getItem(key)||""}catch(e){return ""}}
  function save(key,value){try{if(value)localStorage.setItem(key,value);else localStorage.removeItem(key);return true}catch(e){return false}}
  function store(op,blob){
    return new Promise((resolve,reject)=>{
      const request=indexedDB.open("conium-toolbox-background",1);
      request.onupgradeneeded=()=>request.result.createObjectStore("images");
      request.onblocked=request.onerror=()=>reject(new Error("storage unavailable"));
      request.onsuccess=()=>{
        const db=request.result;
        try{
          const tx=db.transaction("images",op==="get"?"readonly":"readwrite");
          const items=tx.objectStore("images");
          const task=op==="put"?items.put(blob,"current"):items[op]("current");
          tx.oncomplete=()=>resolve(task.result);
          tx.onabort=tx.onerror=()=>reject(tx.error);
        }catch(e){reject(e)}
        finally{db.close()}
      };
    });
  }
  function notify(text,error=false){
    info.textContent=text||hint;
    info.classList.toggle("ice-error",error);
  }
  function paint(active){
    custom=Boolean(active&&photo);
    root.dataset.wallpaper=custom?"custom":"ice";
    if(photo)root.style.setProperty("--user-wallpaper",'url("'+photo+'")');
    else root.style.removeProperty("--user-wallpaper");
    ice.setAttribute("aria-pressed",String(!custom));
    image.setAttribute("aria-pressed",String(custom));
    image.classList.toggle("has-image",!!photo);
    one(".ice-label").textContent=photo?"我的图片":"上传图片";
    one(".ice-file-actions").hidden=!photo;
  }
  function usePhoto(url,active){
    const old=photo;
    photo=url;
    paint(active);
    if(old&&old!==photo&&old.startsWith("blob:"))URL.revokeObjectURL(old);
  }
  function choose(active){
    paint(active);
    if(sessionOnly&&custom){notify("浏览器存储不可用，这张图片仅在本页生效。",true);return}
    revision=(custom?"image:":"ice:")+Date.now();
    const saved=save(preference,revision);
    notify(!saved||sessionOnly?"当前浏览器未能保存偏好，设置仅在此页有效。":hint,!saved||sessionOnly);
  }
  async function restore(){
    const token=++sequence,choice=read(preference);
    revision=choice;
    if(!choice){usePhoto("",false);return}
    const small=read(backupKey);
    const blob=small?null:await store("get").catch(()=>null);
    if(token!==sequence)return;
    const url=blob instanceof Blob?URL.createObjectURL(blob):(/^data:image\/(?:webp|jpeg|png);base64,[a-zA-Z0-9+/=]+$/.test(small)?small:"");
    const wanted=revision.startsWith("image:");
    usePhoto(url,wanted);
    if(!url&&wanted)notify("未找到保存的图片，已恢复 ICE。可以重新选择图片。",true);
  }
  function busy(value){
    for(const b of dialog.querySelectorAll("button:not(.ice-close)"))b.disabled=value;
  }
  async function prepare(source){
    const url=URL.createObjectURL(source);
    try{
      const img=new Image();
      img.src=url;
      await img.decode();
      const w=img.naturalWidth,h=img.naturalHeight;
      if(!w||!h)throw Error("empty");
      const scale=Math.min(1,3840/Math.max(w,h),Math.sqrt(9000000/(w*h)));
      const canvas=document.createElement("canvas");
      canvas.width=Math.max(1,Math.round(w*scale));
      canvas.height=Math.max(1,Math.round(h*scale));
      const ctx=canvas.getContext("2d");
      ctx.imageSmoothingQuality="high";
      ctx.drawImage(img,0,0,canvas.width,canvas.height);
      return await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error("encoding")),"image/webp",.93));
    }finally{URL.revokeObjectURL(url)}
  }
  file.addEventListener("change",async()=>{
    const src=file.files[0];file.value="";
    if(!src)return;
    if(!/^image\/(?:png|jpeg|gif|webp|avif|bmp)$/i.test(src.type)){
      notify("不支持这个格式，请选择 JPG、PNG、WebP 等图片。",true);return;
    }
    busy(true);notify("正在处理图片…");
    try{
      const blob=await prepare(src);
      ++sequence;
      sessionOnly=false;
      try{await store("put",blob);save(backupKey,"")}
      catch(e){
        const small=blob.size<=2400000?await new Promise(resolve=>{
          const reader=new FileReader();
          reader.onload=()=>resolve(reader.result);reader.onerror=()=>resolve("");
          reader.readAsDataURL(blob);
        }):"";
        sessionOnly=!small||!save(backupKey,small);
      }
      usePhoto(URL.createObjectURL(blob),true);
      if(sessionOnly)notify("图片仅在本页生效，浏览器存储空间不足或不可用。",true);
      else choose(true);
    }catch(e){
      notify("无法读取这张图片，原背景已保留。请尝试较小的 JPG 或 PNG 图片。",true);
    }finally{busy(false)}
  });
  one(".ice-delete").addEventListener("click",async()=>{
    ++sequence;busy(true);
    const removed=await store("delete").then(()=>true,()=>false);
    const backup=read(backupKey),cleared=save(backupKey,"");
    if((!removed&&!backup&&!sessionOnly)||(backup&&!cleared)){
      busy(false);notify("未能移除本地副本，请检查浏览器存储权限后重试。",true);return;
    }
    sessionOnly=false;usePhoto("",false);revision="";save(preference,"");busy(false);notify(hint);ice.focus();
  });
  button.addEventListener("click",()=>dialog.showModal());
  ice.addEventListener("click",()=>choose(false));
  image.addEventListener("click",()=>photo?choose(true):file.click());
  one(".ice-change").addEventListener("click",()=>file.click());
  one(".ice-close").addEventListener("click",()=>dialog.close());
  dialog.addEventListener("keydown",e=>e.stopPropagation());
  dialog.addEventListener("close",()=>button.focus({preventScroll:true}));
  function onBackdrop(e){
    const r=dialog.getBoundingClientRect();
    return e.target===dialog&&(e.clientX<r.left||e.clientY<r.top||e.clientX>r.right||e.clientY>r.bottom);
  }
  dialog.addEventListener("pointerdown",e=>{outside=onBackdrop(e)});
  dialog.addEventListener("click",e=>{
    e.stopPropagation();
    if(outside&&onBackdrop(e))dialog.close();
    outside=false;
  });
  window.addEventListener("storage",e=>{if(e.key===preference||e.key===null)restore()});
  window.addEventListener("pageshow",e=>{if(e.persisted&&read(preference)!==revision)restore()});
  restore();
  return button;
}
