/* The album owns read-only copies. Originals are never opened for writing.
 * Keep the small catalog and the large Blobs in separate object stores so
 * scrolling, rating and changing a slider do not read/write the source files. */
function psStudioLibrary(onError){
  const stores=["originals","photos","presets"],openName="conium.ps.photo.library.v1";
  let database=null;
  function transact(names,mode,job){
    return new Promise((resolve,reject)=>{
      if(!database){reject(Error("storage"));return}
      const t=database.transaction(names,mode);
      let req;
      t.oncomplete=()=>resolve(req?.result);
      t.onabort=()=>reject(t.error||Error("storage"));
      try{req=job(t)}catch(error){t.abort();reject(error)}
    });
  }
  const all=store=>transact(store,"readonly",t=>t.objectStore(store).getAll());
  async function start(){
    try{
      database=await new Promise((resolve,reject)=>{
        const r=indexedDB.open(openName,1);
        r.onupgradeneeded=()=>{for(const s of stores)if(!r.result.objectStoreNames.contains(s))r.result.createObjectStore(s)};
        r.onsuccess=()=>resolve(r.result);
        r.onblocked=r.onerror=()=>reject(r.error||Error("storage"));
      });
      database.onversionchange=()=>{database.close();database=null;onError()};
      const [photos,presets]=await Promise.all([all("photos"),all("presets")]);
      return {photos,presets};
    }catch{onError();return {photos:[],presets:[]}}
  }
  return {
    start,
    async original(item){
      if(item.blob)return item.blob;
      const blob=await transact("originals","readonly",t=>t.objectStore("originals").get(item.id));
      if(!(blob instanceof Blob))throw Error("找不到本机原片，请重新导入");
      return blob;
    },
    async add(item,blob){
      try{
        await transact(["originals","photos"],"readwrite",t=>{
          t.objectStore("originals").add(blob,item.id);
          t.objectStore("photos").add(item,item.id);
        });
      }catch{item.blob=blob;onError()}
    },
    save(items){
      const list=items.filter(i=>!i.blob);
      if(!list.length)return;
      // A removal in another window must never be undone by a late slider edit.
      return transact("photos","readwrite",t=>{
        const store=t.objectStore("photos");
        for(const item of list){
          const rec=store.getKey(item.id);
          rec.onsuccess=()=>{if(rec.result)store.put(item,item.id)};
        }
      }).catch(onError);
    },
    async remove(items){
      const ids=items.filter(i=>!i.blob).map(i=>i.id);
      if(ids.length)await transact(["originals","photos"],"readwrite",t=>{
        for(const id of ids){t.objectStore("photos").delete(id);t.objectStore("originals").delete(id)}
      });
    },
    preset(item,remove=false){
      return transact("presets","readwrite",t=>remove?t.objectStore("presets").delete(item.id):t.objectStore("presets").put(item,item.id)).catch(onError);
    }
  };
}
const PS_STUDIO_DEMOS=[
  ["whitewall","白墙黛瓦","White walls and tiles"],
  ["redwall","红墙秋色","Red wall in autumn"],
  ["canal","水巷垂柳","Canal willows"],
  ["street","梧桐街景","Plane-tree street"]
];
async function psStudioExamples(){
  const files=[];
  for(const [name,cn,en] of PS_STUDIO_DEMOS){
    const path="assets/vendor/ps-examples/"+name+".jpg";
    let src;
    if(ToolAssets.local){await ToolAssets.prepare(path);src=ToolAssets.bytes(path)}
    else{const response=await fetch(path);if(!response.ok)throw Error("无法载入示例");src=await response.blob()}
    const label=document.documentElement.lang==="en"?en:cn;
    files.push({file:new File([src],label+".jpg",{type:"image/jpeg"}),demo:name});
  }
  return files;
}
function psStudioCanvas(w,h){
  const canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;return canvas;
}
function psStudioRelease(c){if(c){c.width=1;c.height=1}}
function psStudioEncode(canvas,mime="image/jpeg",quality=.92){
  return new Promise((resolve,reject)=>canvas.toBlob(b=>b&&b.type===mime?resolve(b):reject(Error("当前浏览器无法导出此格式")),mime,quality));
}
function psStudioCheck(signal){
  if(signal?.aborted)throw new DOMException("Canceled","AbortError");
}
async function psStudioDecode(blob,name,max,signal,stage=()=>{},small=false){
  psStudioCheck(signal);
  const raw=PS_RAW_FILES.test(name);
  let original,meta=null,close=null,width,height;
  try{
    if(raw){
      const half=small||!!max;
      // Use half resolution for browsing. Full decode always starts at the
      // untouched original. A reduced export requires an explicit choice.
      const data=await psReadRaw(blob,signal,stage,half);
      psStudioCheck(signal);
      original=psStudioCanvas(data.image.width,data.image.height);
      close=()=>psStudioRelease(original);
      original.getContext("2d").putImageData(data.image,0,0);
      meta=data.meta;width=original.width*(half?2:1);height=original.height*(half?2:1);
    }else{
      if(/\.(?:jpeg|jpg|png)$/i.test(name))meta=await psReadPhotoMeta(blob);
      psStudioCheck(signal);
      try{
        original=await createImageBitmap(blob,{imageOrientation:"from-image"});
        close=()=>original.close();
      }catch{
        const url=URL.createObjectURL(blob);
        close=()=>URL.revokeObjectURL(url);
        original=new Image();original.src=url;await original.decode();
      }
      width=original.width;height=original.height;
    }
    psStudioCheck(signal);
    const w=original.width,h=original.height;
    if(!w||!h)throw Error("无法读取图片");
    if(!max&&(w*h>64e6||Math.max(w,h)>16384))throw Error("照片尺寸超过上限，请先缩小原图");
    const s=max?Math.min(1,max/Math.max(w,h)):1;
    if(s===1&&raw){close=null;return {canvas:original,width,height,meta:meta||{},raw}}
    const canvas=psStudioCanvas(Math.max(1,Math.round(w*s)),Math.max(1,Math.round(h*s)));
    const ctx=canvas.getContext("2d",{willReadFrequently:true});ctx.imageSmoothingQuality="high";
    ctx.drawImage(original,0,0,canvas.width,canvas.height);
    return {canvas,width,height,meta:meta||{},raw};
  }finally{close?.()}
}
function psStudioId(){return crypto.randomUUID?.()||Date.now()+"-"+Math.random().toString(36).slice(2)}
// Separate the preferred file format from the lossless pixels used by the editor bridge.
function psStudioPhotoFormat(name){
  const ext=String(name).match(/\.(jpe?g|webp|png)$/i)?.[1];
  const format=ext?/^jpe?g$/i.test(ext)?"jpg":ext.toLowerCase():"png";
  return {supported:!!ext,ext:ext||"png",format,mime:format==="jpg"?"image/jpeg":"image/"+format};
}
function psStudioSupported(file){
  return file.size>0&&(PS_RAW_FILES.test(file.name)||/\.(png|webp|gif|avif|bmp|jpe?g|jfif|heic|heif|tiff?)$/i.test(file.name)||/^image\/(jpeg|png|webp|bmp|gif|avif)$/.test(file.type));
}
async function psStudioDropped(transfer){
  const files=[],jobs=Array.from(transfer.items||[]).filter(i=>i.kind==="file").map(i=>({entry:i.webkitGetAsEntry?.(),file:i.getAsFile()}));
  async function visit(entry){
    if(entry.isDirectory){
      const reader=entry.createReader();
      // Chromium may return only the first 100 entries in each call.
      for(;;){
        const list=await new Promise((resolve,reject)=>reader.readEntries(resolve,reject));
        if(!list.length)break;
        for(const child of list)await visit(child);
      }
    }else if(entry.isFile){
      const file=await new Promise((resolve,reject)=>entry.file(resolve,reject));
      files.push({file,folder:entry.fullPath.split("/").slice(1,-1).join("/")});
    }
  }
  if(!jobs.length)return Array.from(transfer.files||[],file=>({file}));
  for(const j of jobs){
    if(j.entry?.isDirectory)await visit(j.entry);
    else if(j.file)files.push({file:j.file});
  }
  return files;
}
