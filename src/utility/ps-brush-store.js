/* 画笔库的数据层。内置笔尖由调用方提供，导出时嵌入，持久化时按 ID 引用。
   本地库和画笔包均只保留预设实际引用的笔尖。alpha 按行存储，每像素一个字节。 */
function createPsBrushStore({normalize=p=>p,builtinTips={},defaultGroup="自定义"}={}){
  const Mi=1024*1024;
  const limits=Object.freeze({maxPresets:512,maxGroups:256,maxPixels:32*Mi,maxSide:1024,
    maxPackBytes:48*Mi,maxImageBytes:32*Mi,maxImagePixels:32*Mi,maxImageSide:16384,maxAbrBytes:128*Mi});
  const msg={
    unavailable:"当前环境无法使用画笔本地存储",storage:"画笔库读写失败，请检查浏览器存储权限",
    quota:"本地存储空间不足，画笔尚未保存",stale:"画笔库已在其他窗口更新，请重新载入后再保存",
    limit:"画笔库超出上限（512 支画笔、256 个组、共 32M 像素）",pack:"画笔包损坏或版本不受支持",
    preset:"画笔预设数据无效",tip:"画笔缺少有效笔尖",bytes:"画笔文件超过导入上限",
    format:"仅支持 ABR、画笔包、PNG、JPG 和 WebP",abr:"ABR 文件损坏或版本不受支持",
    empty:"未找到可用的画笔",image:"图片无效或无法解码",size:"图片像素过大，请先缩小后再导入",
    blank:"未找到有效笔尖，请选择非空图像或选区",read:"无法读取画笔文件"
  };
  class BrushError extends Error{
    constructor(code){super(msg[code]);this.code=code}
  }
  function fail(code){throw new BrushError(code)}
  const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  const dict=o=>o!==null&&typeof o==="object"&&!Array.isArray(o);
  const clean=s=>typeof s==="string"?s.replace(/[\0-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,"").trim().slice(0,200):"";
  const validId=s=>typeof s==="string"&&s.length>0&&s.length<=200&&s===clean(s)&&!["__proto__","prototype","constructor"].includes(s);
  const size=n=>Math.max(1,Math.min(500,Number.isFinite(n)?n:18));
  const empty=()=>({presets:[],tips:{},groups:[]});
  let counter=0;
  function uid(prefix="custom-"){
    const id=globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+"-"+Math.random().toString(36).slice(2);
    return prefix+id+"-"+(++counter).toString(36);
  }
  function scalars(raw){
    if(!dict(raw))fail("preset");
    const out={};let count=0;
    for(const k of Object.keys(raw)){
      if(++count>128)fail("preset");
      const v=raw[k];
      if(!validId(k)||v===undefined||v===null)continue;
      if(typeof v==="string"&&v.length<=1024||typeof v==="boolean"||Number.isFinite(v))out[k]=v;
      else fail("preset");
    }
    return out;
  }
  function preset(raw,id){
    const data=scalars(raw);
    if(id)data.id=id;
    const p=scalars(normalize(data));
    p.id=id||p.id;p.name=clean(p.name);p.group=clean(p.group)||defaultGroup;
    if(!validId(p.id)||!p.name||!["sample","round","square"].includes(p.shape))fail("preset");
    if(p.size!==undefined)p.size=size(p.size);
    if(p.shape==="sample"&&!validId(p.tip)||p.dualTip&&!validId(p.dualTip))fail("tip");
    return p;
  }
  function refs(p){
    const keys=[];
    if(p.shape==="sample")keys.push("tip");
    if(p.dualTip&&p.dualTip!=="round"&&p.dualTip!=="square")keys.push("dualTip");
    return keys;
  }
  function groups(list=[]){
    if(!Array.isArray(list))fail("pack");
    if(list.length>limits.maxGroups)fail("limit");
    return [...new Set(list.map(clean).filter(Boolean))];
  }
  function addGroup(list,g){
    if(!list.includes(g)){
      if(list.length>=limits.maxGroups)fail("limit");
      list.push(g);
    }
  }
  function area(t){
    if(!dict(t)||![t.width,t.height].every(v=>Number.isInteger(v)&&v>0&&v<=limits.maxSide))fail("tip");
    return t.width*t.height;
  }
  function hasInk(a){for(let i=0;i<a.length;i++)if(a[i])return true;return false}
  function checkedTip(t){
    const n=area(t),a=t.alpha;
    if(!(a instanceof Uint8Array)||a.length!==n||!hasInk(a))fail("tip");
    // 子数组不能把整块原文件的缓冲区一并交给 IndexedDB。
    return {width:t.width,height:t.height,alpha:n===a.buffer.byteLength?a:new Uint8Array(a)};
  }
  function validate(state,local){
    if(!Array.isArray(state?.presets))fail("preset");
    if(state.presets.length>limits.maxPresets)fail("limit");
    const out=empty(),ids=new Set(),src=state.tips||{};
    out.groups=groups(state.groups);
    let pixels=0,metadata=1;
    for(const raw of state.presets){
      const p=preset(raw);
      if(ids.has(p.id))fail("preset");
      if((metadata+=JSON.stringify(p).length+1)>Mi)fail("limit");
      ids.add(p.id);addGroup(out.groups,p.group);
      for(const key of refs(p)){
        const id=p[key];
        if(own(out.tips,id)||local&&own(builtinTips,id))continue;
        const t=checkedTip(own(src,id)?src[id]:own(builtinTips,id)?builtinTips[id]:null);
        if((pixels+=t.alpha.length)>limits.maxPixels)fail("limit");
        out.tips[id]=t;
      }
      out.presets.push(p);
    }
    return out;
  }
  // 画笔包使用 base64。切片大小取 3 的倍数，每段都能直接追加到 Blob。
  function exportPack(state){
    const {presets,tips,groups}=validate(state,false);
    if(!presets.length)fail("empty");
    const head=JSON.stringify({format:"pugua-brushes",version:1,presets,groups});
    const parts=[head.slice(0,-1),',"tips":{'];
    for(const [id,t] of Object.entries(tips)){
      if(parts.length>2)parts.push(",");
      parts.push(JSON.stringify(id),':{"width":'+t.width+',"height":'+t.height+',"alpha":"');
      for(let i=0;i<t.alpha.length;i+=24576){
        parts.push(btoa(String.fromCharCode(...t.alpha.subarray(i,i+24576))));
      }
      parts.push('"}');
    }
    parts.push("}}");
    const blob=new Blob(parts,{type:"application/json"});
    if(blob.size>limits.maxPackBytes)fail("limit");
    return blob;
  }
  function decodeTip(t){
    const n=area(t);
    if(typeof t.alpha!=="string"||t.alpha.length!==4*Math.ceil(n/3))fail("tip");
    const raw=atob(t.alpha);
    if(raw.length!==n)fail("tip");
    const alpha=new Uint8Array(n);
    let any=0;
    for(let i=0;i<n;i++)any|=alpha[i]=raw.charCodeAt(i);
    if(!any)fail("tip");
    return {width:t.width,height:t.height,alpha};
  }
  // 先限制结构再做 JSON.parse，防止短小的嵌套数组或大量空对象膨胀内存。
  function unpack(text){
    const tokens=/["\\{},[\]]/g;
    let depth=0,entries=0,string=false,match;
    while((match=tokens.exec(text))){
      const t=match[0];
      if(t==='"')string=!string;
      else if(string){if(t==="\\")tokens.lastIndex++}
      else if(t==="{"||t==="["){
        if(++depth>8||++entries>100000)fail("pack");
      }else if(t==="}"||t==="]")depth--;
      else if(t===","&&++entries>100000)fail("pack");
    }
    let pack;
    try{pack=JSON.parse(text)}catch{fail("pack")}
    if(pack?.format!=="pugua-brushes"||pack.version!==1||!Array.isArray(pack.presets)||!dict(pack.tips))fail("pack");
    if(pack.presets.length>limits.maxPresets)fail("limit");
    const out={...empty(),groups:groups(pack.groups),skipped:0},mapped=new Map();
    let pixels=0;
    for(const raw of pack.presets){
      try{
        const p=preset(raw,uid());
        for(const key of refs(p)){
          const id=p[key];
          if(!own(pack.tips,id))fail("tip");
          if(!mapped.has(id)){
            const source=pack.tips[id];
            mapped.set(id,null);
            if((pixels+=area(source))>limits.maxPixels)fail("limit");
            const tip=decodeTip(source);
            mapped.set(id,{id:uid("custom-tip-"),tip});
          }
          const entry=mapped.get(id);
          if(!entry)fail("tip");
          p[key]=entry.id;
        }
        addGroup(out.groups,p.group);out.presets.push(p);
      }catch(e){if(e.code==="limit")throw e;out.skipped++}
    }
    if(!out.presets.length)fail("empty");
    for(const entry of mapped.values())if(entry)out.tips[entry.id]=entry.tip;
    const cleanPack=validate(out,false);
    return {...cleanPack,skipped:out.skipped};
  }
  // 以面积平均降采样，宽高保持原始比例。ABR 的原始透明边距参与盖印，不裁剪。
  function scaleTip(src,stride,x,y,w,h){
    const scale=Math.min(1,limits.maxSide/Math.max(w,h));
    const width=Math.max(1,Math.round(w*scale)),height=Math.max(1,Math.round(h*scale));
    if(scale===1&&!x&&!y&&w===stride&&src.length===w*h)return {width,height,alpha:src};
    const alpha=new Uint8Array(width*height);
    for(let j=0;j<height;j++){
      const top=y+Math.floor(j*h/height),bottom=y+Math.floor((j+1)*h/height);
      if(scale===1){alpha.set(src.subarray(top*stride+x,top*stride+x+w),j*w);continue}
      for(let i=0;i<width;i++){
        const left=x+Math.floor(i*w/width),right=x+Math.floor((i+1)*w/width);
        let total=0;
        for(let v=top;v<bottom;v++)for(let u=left;u<right;u++)total+=src[v*stride+u];
        if(total)alpha[j*width+i]=Math.max(1,Math.round(total/((right-left)*(bottom-top))));
      }
    }
    return {width,height,alpha};
  }
  function attach(out,tip,name,group,params){
    const id=uid("custom-tip-");
    const p=preset({shape:"sample",name,group,tip:id,size:size(Math.max(tip.width,tip.height)),hard:100,...params},uid());
    out.tips[id]=tip;out.presets.push(p);addGroup(out.groups,p.group);
  }
  function readAbr(buf,fileName){
    let abr;
    try{abr=parsePsAbr(buf,{name:fileName,maxBrushes:limits.maxPresets})}catch{fail("abr")}
    const out={...empty(),skipped:abr.skipped};
    let pixels=0;
    for(const b of abr.brushes){
      if(!hasInk(b.alpha)){out.skipped++;continue}
      // Analytic ABR tips already include hardness in the preview mask. Keep
      // them editable as circles so softness is applied exactly once.
      if(b.computed){
        const p=preset({shape:"round",name:b.name,group:fileName,size:size(b.diameter),hard:b.hardness??100,
          angle:b.angle??0,roundness:b.roundness??100,spacing:b.spacing??25},uid());
        out.presets.push(p);addGroup(out.groups,p.group);continue;
      }
      const tip=scaleTip(b.alpha,b.width,0,0,b.width,b.height);
      if((pixels+=tip.alpha.length)>limits.maxPixels)fail("limit");
      attach(out,tip,b.name,fileName,{
        size:size(b.diameter||Math.max(b.width,b.height)),hard:b.hardness??100,
        angle:b.angle??0,roundness:b.roundness??100,spacing:b.spacing??25
      });
    }
    if(!out.presets.length)fail("empty");
    return out;
  }
  function dimensions(w,h){
    if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1)fail("image");
    if(w>limits.maxImageSide||h>limits.maxImageSide||w*h>limits.maxImagePixels)fail("size");
    return [w,h];
  }
  // 先检查图片头，禁止在检查尺寸前调用浏览器解码器。
  function imageHeader(buffer){
    const a=new Uint8Array(buffer),v=new DataView(buffer);
    const word=(i,n=4)=>String.fromCharCode(...a.subarray(i,i+n));
    const le24=i=>a[i]+256*a[i+1]+65536*a[i+2];
    if(a.length>=33&&word(0,8)==="\x89PNG\r\n\x1a\n"&&v.getUint32(8)===13&&word(12)==="IHDR")
      return dimensions(v.getUint32(16),v.getUint32(20));
    if(a[0]===255&&a[1]===216){
      let i=2;
      while(i+4<=a.length){
        if(a[i++]!==255)break;
        while(a[i]===255)i++;
        const tag=a[i++];
        if(tag===217||tag===218||i+2>a.length)break;
        if(tag===1||tag>=208&&tag<=216)continue;
        const n=v.getUint16(i);
        if(n<2||i+n>a.length)break;
        if(tag>=192&&tag<=207&&![196,200,204].includes(tag)&&n>=8)
          return dimensions(v.getUint16(i+5),v.getUint16(i+3));
        i+=n;
      }
    }
    if(a.length>=25&&word(0)==="RIFF"&&word(8)==="WEBP"){
      const type=word(12);
      if(type==="VP8X"&&a.length>=30)return dimensions(le24(24)+1,le24(27)+1);
      if(type==="VP8L"&&a[20]===47){
        const bits=v.getUint32(21,true);
        return dimensions((bits&16383)+1,((bits>>>14)&16383)+1);
      }
      if(type==="VP8 "&&a.length>=30&&word(23,3)==="\x9d\x01\x2a")
        return dimensions(v.getUint16(26,true)&16383,v.getUint16(28,true)&16383);
    }
    fail("image");
  }
  // 分条读取，一次只保留一张灰度蒙版。发现透明像素后，之前的不透明区域补回 255。
  function sampleImage(source,name,isCanvas){
    const [w,h]=dimensions(source.naturalWidth||source.width,source.naturalHeight||source.height);
    const rowCount=Math.min(h,Math.max(1,Math.floor(262144/w))),mask=new Uint8Array(w*h);
    const c=isCanvas?source:document.createElement("canvas");
    if(!isCanvas){c.width=w;c.height=rowCount}
    let transparent=false;
    try{
      const ctx=c.getContext("2d",{willReadFrequently:true});
      for(let y=0;y<h;y+=rowCount){
        const rows=Math.min(rowCount,h-y);
        if(!isCanvas){
          ctx.clearRect(0,0,w,rows);
          ctx.drawImage(source,0,y,w,rows,0,0,w,rows);
        }
        const rgba=ctx.getImageData(0,isCanvas?y:0,w,rows).data;
        for(let i=0,k=y*w;i<rgba.length;i+=4,k++){
          if(!transparent&&rgba[i+3]<255){transparent=true;mask.fill(255,0,k)}
          if(transparent)mask[k]=rgba[i+3];
          else{
            const ink=255-((54*rgba[i]+183*rgba[i+1]+19*rgba[i+2]+128)>>8);
            mask[k]=ink<=2?0:ink;
          }
        }
      }
    }catch{fail("image")}
    finally{if(!isCanvas)c.width=c.height=1}
    let x0=w,y0=h,x1=-1,y1=-1;
    for(let y=0;y<h;y++){
      const start=y*w;
      let left=0,right=w-1;
      while(left<w&&!mask[start+left])left++;
      if(left===w)continue;
      while(right>left&&!mask[start+right])right--;
      x0=Math.min(x0,left);x1=Math.max(x1,right);y0=Math.min(y0,y);y1=y;
    }
    if(x1<0)fail("blank");
    const tip=scaleTip(mask,w,x0,y0,x1-x0+1,y1-y0+1);
    const out={...empty(),skipped:0};
    attach(out,tip,clean(name)||"自定义画笔",defaultGroup);
    return out;
  }
  function fromCanvas(canvas,name){
    if(!canvas?.width||!canvas?.height)fail("blank");
    return sampleImage(canvas,name,true);
  }
  async function readImage(file,name){
    const prefix=await file.slice(0,Mi).arrayBuffer();
    let dimensionsFromFile;
    try{dimensionsFromFile=imageHeader(prefix)}
    catch(e){
      // 包含大型 EXIF / ICC 数据的 JPEG 可能在第一个 MiB 之后才出现帧头。
      if(e.code!=="image"||file.size<=Mi||new DataView(prefix).getUint16(0)!==0xffd8)throw e;
      dimensionsFromFile=imageHeader(await file.arrayBuffer());
    }
    const [w,h]=dimensionsFromFile;
    let image,url;
    try{
      if(typeof createImageBitmap==="function")image=await createImageBitmap(file);
      else{
        image=new Image();url=URL.createObjectURL(file);
        await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=reject;image.src=url});
      }
      const dw=image.naturalWidth||image.width,dh=image.naturalHeight||image.height;
      if(!(dw===w&&dh===h||dw===h&&dh===w))fail("image"); // EXIF 可能将图片旋转 90°
      return sampleImage(image,name,false);
    }catch(e){if(e instanceof BrushError)throw e;fail("image")}
    finally{image?.close?.();if(url)URL.revokeObjectURL(url)}
  }
  async function importFile(file){
    const fileName=String(file?.name||"");
    const ext=fileName?fileName.split(".").pop().toLowerCase():
      ({"application/json":"json","image/png":"png","image/jpeg":"jpg","image/webp":"webp"})[file?.type];
    const name=clean(fileName.replace(/\.pugua-brushes\.json$|\.[^.]+$/i,""))||defaultGroup;
    const image=["png","jpg","jpeg","webp"].includes(ext);
    const cap=image?limits.maxImageBytes:ext==="abr"?limits.maxAbrBytes:ext==="json"?limits.maxPackBytes:0;
    if(!cap)fail("format");
    if(file.size>cap)fail("bytes");
    try{
      if(image)return await readImage(file,name);
      if(ext==="abr")return readAbr(await file.arrayBuffer(),name);
      return unpack(await file.text());
    }catch(e){if(e instanceof BrushError)throw e;fail("read")}
  }
  // 元数据和各个笔尖放在同一个事务中。画笔参数变化不必重写未变的像素。
  // 已登记的 alpha 作为只读资源，编辑笔尖像素时应替换为新的 Uint8Array。
  const dbName="pugua-ps-brushes-v1",bucket="library";
  let revision,known=new WeakMap();
  function open(){
    return new Promise((resolve,reject)=>{
      let req,blocked=false;
      try{req=indexedDB.open(dbName,1)}catch{reject(new BrushError("unavailable"));return}
      req.onupgradeneeded=()=>req.result.createObjectStore(bucket);
      req.onsuccess=()=>{
        const db=req.result;
        if(blocked){db.close();return}
        db.onversionchange=()=>db.close();
        resolve(db);
      };
      req.onerror=()=>reject(req.error);
      req.onblocked=()=>{blocked=true;reject(new BrushError("storage"))};
    });
  }
  const tipKey=id=>"tip:"+id;
  const tag=(id,t)=>id+"/"+t.width+"/"+t.height;
  async function transact(data){
    let db;
    try{
      db=await open();
      const result=await new Promise((resolve,reject)=>{
        const tx=db.transaction(bucket,data?"readwrite":"readonly"),store=tx.objectStore(bucket);
        let result,reason;
        tx.oncomplete=()=>resolve(result);
        tx.onerror=e=>{reason=reason||e.target?.error};
        tx.onabort=()=>reject(reason||tx.error);
        const req=store.get("index");
        req.onsuccess=()=>{
          try{
            const previous=req.result,rev=previous?.revision||null,ids=previous?.tipIds||[];
            if(!Array.isArray(ids)||ids.length>limits.maxPresets*2||!ids.every(validId))fail("pack");
            if(data){
              // 另一标签更新过库时，不允许旧快照静默覆盖。
              if(rev!==(revision??null))fail("stale");
              const next=uid("rev-"),tipIds=Object.keys(data.tips);
              for(const id of ids)if(!own(data.tips,id))store.delete(tipKey(id));
              for(const id of tipIds){
                const t=data.tips[id];
                if(known.get(t.alpha)!==tag(id,t))store.put(t,tipKey(id));
              }
              store.put({revision:next,tipIds,presets:data.presets,groups:data.groups},"index");
              result={revision:next,state:data};
            }else{
              const state=previous?{presets:previous.presets,groups:previous.groups,tips:{}}:empty();
              for(const id of ids){
                const read=store.get(tipKey(id));
                read.onsuccess=()=>{state.tips[id]=read.result};
              }
              result={revision:rev,state};
            }
          }catch(e){reason=e;tx.abort()}
        };
      });
      const state=data||validate(result.state,true);
      revision=result.revision;known=new WeakMap();
      for(const [id,t] of Object.entries(state.tips))known.set(t.alpha,tag(id,t));
      return state;
    }catch(e){
      if(e instanceof BrushError)throw e;
      fail(e?.name==="QuotaExceededError"?"quota":"storage");
    }finally{db?.close()}
  }
  // 同一实例串行读写，等候中的多次保存只保留最后的状态。一次失败不阻塞后续操作。
  let tail=Promise.resolve(),waiting=null;
  function enqueue(job){
    const result=tail.then(job);
    tail=result.catch(()=>{});
    return result;
  }
  function load(){
    waiting=null;
    return enqueue(()=>transact(null));
  }
  async function save(state){
    const data=validate(state,true);
    if(waiting){waiting.data=data;return waiting.promise}
    const slot=waiting={data};
    slot.promise=enqueue(async()=>{
      if(waiting===slot)waiting=null;
      await transact(slot.data);
    });
    return slot.promise;
  }
  return {load,save,importFile,exportPack,fromCanvas,limits};
}
