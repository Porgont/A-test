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
// The browser has already rendered the final sRGB pixels. Refilter only its
// own 8-bit PNG, never an uploaded file. Working on those samples avoids an
// additional round of alpha premultiplication at translucent edges.
async function psStudioRepackPng(file){
  const {pngSignature,chunk,paeth}=psPngParts();
  // Some WebKit builds cannot read blobs in a worker. In that case have
  // the page read one slice at a time, keeping all pixel work off the UI.
  const blockSize=262144;
  let remote=false;
  async function read(part){
    if(!remote){
      try{return await part.arrayBuffer()}
      catch(error){if(error.name!=="NotReadableError")throw error;remote=true}
    }
    return new Promise((resolve,reject)=>{
      const {port1,port2}=new MessageChannel();
      port1.onmessage=({data})=>{port1.close();data?resolve(data):reject(Error("PNG"))};
      port1.onmessageerror=()=>{port1.close();reject(Error("PNG"))};
      postMessage(part,[port2]);
    });
  }
  const head=new Uint8Array(await read(file.slice(0,33)));
  if(head.length!==33||!pngSignature.every((n,i)=>head[i]===n))return;
  const dv=new DataView(head.buffer),w=dv.getUint32(16),h=dv.getUint32(20);
  if(dv.getUint32(8)!==13||dv.getUint32(12)!==0x49484452||!w||!h||w>16384||h>16384||w*h>64e6||
     head[24]!==8||![2,6].includes(head[25])||head[26]||head[27]||head[28])return;
  const channels=head[25]===6?4:3;
  // Index compressed slices, without loading a whole full-size PNG into JS.
  // Retain resolution and colour tags verbatim. Leave other encodings alone.
  const data=[],tags=[],supported=["sRGB","gAMA","cHRM","pHYs","iCCP","eXIf","cICP","tEXt","zTXt","iTXt"];
  let at=33,start=-1,view,ended=false,bitsIndex=-1;
  while(at+12<=file.size){
    if(!view||at+8>start+view.byteLength){
      start=at;view=new DataView(await read(file.slice(start,start+blockSize)));
    }
    const off=at-start,n=view.getUint32(off),kind=String.fromCharCode(...new Uint8Array(view.buffer,off+4,4));
    if(at+12+n>file.size)return;
    if(kind==="IEND"){ended=true;break}
    if(kind==="IDAT")data.push(file.slice(at+8,at+8+n));
    else if(kind==="sBIT"&&!data.length&&n===channels&&bitsIndex<0){
      bitsIndex=tags.length;tags.push(file.slice(at,at+12+n));
    }else if(supported.includes(kind)&&!data.length)tags.push(file.slice(at,at+12+n));
    else return;
    at+=12+n;
  }
  if(!ended||!data.length)return;
  const compressed=new Blob(data);
  async function* rows(alphaOnly=false){
    let pos=0;
    const stream=remote?new ReadableStream({async pull(controller){
      if(pos>=compressed.size){controller.close();return}
      const block=await read(compressed.slice(pos,pos+blockSize));pos+=block.byteLength;
      controller.enqueue(new Uint8Array(block));
    }}):compressed.stream();
    const bytes=w*channels,reader=stream.pipeThrough(new DecompressionStream("deflate")).getReader();
    let row=new Uint8Array(bytes),above=new Uint8Array(bytes),filter=0,x=-1,y=0;
    try{
      for(;;){
        const {done,value}=await reader.read();if(done)break;
        for(let i=0;i<value.length;){
          if(x<0){filter=value[i++];x=0;if(filter>4||y>=h)throw Error("PNG")}
          const n=Math.min(bytes-x,value.length-i);
          row.set(value.subarray(i,i+n),x);i+=n;x+=n;
          if(x!==bytes)continue;
          // Each filter predicts a component using that same component only.
          // For the opacity check skip reconstruction of the three colour bytes.
          if(filter){
            const stride=alphaOnly?4:1,first=alphaOnly?3:0;
            if(filter===2){
              for(let j=first;j<bytes;j+=stride)row[j]+=above[j];
            }else for(let j=first;j<bytes;j+=stride){
              const left=j>=channels?row[j-channels]:0,up=above[j],corner=j>=channels?above[j-channels]:0;
              row[j]+=filter===1?left:filter===3?(left+up)>>1:paeth(left,up,corner);
            }
          }
          yield row;
          [row,above]=[above,row];x=-1;y++;
        }
      }
      if(y!==h||x!==-1)throw Error("PNG");
    }finally{await reader.cancel().catch(()=>{})}
  }
  let stride=3;
  if(channels===4){
    scan:for await(const row of rows(true)){
      for(let x=3;x<row.length;x+=4)if(row[x]!==255){stride=4;break scan}
    }
  }
  // WebKit records significant bits per component, including alpha. Keep
  // the RGB entries in their original order if we remove opaque alpha.
  if(bitsIndex>=0&&stride!==channels){
    const bits=new Uint8Array(await read(tags[bitsIndex].slice(8,11)));
    tags[bitsIndex]=new Blob([chunk("sBIT",bits)]);
  }
  const size=w*stride,lines=Math.max(1,Math.floor(blockSize/(size+1)));
  async function* blocks(){
    // Choose the filter with the smallest sum of absolute signed residuals
    // per scanline. Keep the last unfiltered line across deflate blocks.
    const candidates=Array.from({length:5},()=>new Uint8Array(size));
    const cost=v=>Math.abs(((v+128)&255)-128);
    let previous=new Uint8Array(size),row=new Uint8Array(size);
    let block,offset=0,y=0;
    for await(const src of rows()){
      if(!offset)block=new Uint8Array(Math.min(lines,h-y)*(size+1));
      if(stride===channels)row.set(src);
      else for(let j=0,k=0;j<src.length;j+=4){
        row[k++]=src[j];row[k++]=src[j+1];row[k++]=src[j+2];
      }
      let none=0,sub=0,up=0,avg=0,predict=0;
      for(let j=0;j<size;j++){
        const v=row[j],a=j>=stride?row[j-stride]:0,b=previous[j],c=j>=stride?previous[j-stride]:0;
        none+=cost(v);
        sub+=cost(candidates[1][j]=v-a);
        up+=cost(candidates[2][j]=v-b);
        avg+=cost(candidates[3][j]=v-((a+b)>>1));
        predict+=cost(candidates[4][j]=v-paeth(a,b,c));
      }
      const filter=[none,sub,up,avg,predict].indexOf(Math.min(none,sub,up,avg,predict));
      block[offset++]=filter;block.set(filter?candidates[filter]:row,offset);offset+=size;
      [row,previous]=[previous,row];y++;
      if(offset===block.length){yield block;offset=0}
    }
  }
  const source=blocks();
  const reader=new ReadableStream({
    async pull(controller){
      const {done,value}=await source.next();
      if(done)controller.close();else controller.enqueue(value);
    },cancel(){return source.return()}
  }).pipeThrough(new CompressionStream("deflate")).getReader();
  head[25]=stride===4?6:2;
  const parts=[pngSignature,chunk("IHDR",head.subarray(16,29)),...tags];
  let total=45+tags.reduce((sum,t)=>sum+t.size,0),buffered=0;
  const pending=[];
  try{
    for(;;){
      const {done,value}=await reader.read();if(done)break;
      if(!value.length)continue;
      total+=value.length+12;if(total>=file.size)return;
      pending.push(chunk("IDAT",value));buffered+=value.length+12;
      // Hand large blocks to the browser as we go instead of keeping a
      // second complete copy of the compressed file on the worker heap.
      if(buffered>=1048576){parts.push(new Blob(pending));pending.length=buffered=0}
    }
  }finally{await reader.cancel().catch(()=>{})}
  parts.push(...pending,chunk("IEND",new Uint8Array()));
  return new Blob(parts,{type:"image/png"});
}
// Unsupported browsers and worker failures keep the native export. An
// explicit cancellation must never download a fallback or finish a ZIP.
async function psStudioCompactPng(file,signal){
  psStudioCheck(signal);
  if(file.size<256||!globalThis.Worker||!globalThis.CompressionStream||!globalThis.DecompressionStream)return file;
  let worker,url,abort;
  try{
    const code=[psPngParts.toString(),"\n",psStudioRepackPng.toString(),
      "\nonmessage=async e=>{try{postMessage(await psStudioRepackPng(e.data))}catch{postMessage(null)}}"];
    url=URL.createObjectURL(new Blob(code,{type:"text/javascript"}));
    worker=new Worker(url);
    const result=await new Promise(resolve=>{
      abort=()=>resolve(null);
      signal?.addEventListener("abort",abort,{once:true});
      worker.onmessage=async e=>{
        const port=e.ports?.[0];
        if(!port){resolve(e.data);return}
        try{
          const block=await e.data.arrayBuffer();
          port.postMessage(block,[block]);
        }catch{resolve(null)}
        finally{port.close()}
      };
      worker.onerror=e=>{e.preventDefault();resolve(null)};
      worker.onmessageerror=abort;worker.postMessage(file);
    });
    return result?.type==="image/png"&&result.size>0&&result.size<file.size?result:file;
  }catch{return file}
  finally{
    if(abort)signal?.removeEventListener("abort",abort);
    worker?.terminate();if(url)URL.revokeObjectURL(url);
    psStudioCheck(signal);
  }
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
