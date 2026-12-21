// Image reduction for the control preview, OBS and exported HTML.
// Use premultiplied RGBA throughout the separable filter to avoid dark alpha fringes.
function sampleSurface(w,h,read=false){
  const surface=typeof OffscreenCanvas!=='undefined'?new OffscreenCanvas(w,h):document.createElement('canvas');
  if(surface.width!==w)surface.width=w;
  if(surface.height!==h)surface.height=h;
  return surface.getContext('2d',{willReadFrequently:read});
}
function lanczosWeights(input,output){
  const step=input/output,radius=Math.max(1,step),table=[];
  const sinc=t=>Math.abs(t)<1e-7?1:Math.sin(Math.PI*t)/(Math.PI*t);
  for(let i=0;i<output;i++){
    const center=(i+.5)*step-.5;
    const first=Math.max(0,Math.ceil(center-3*radius)),last=Math.min(input-1,Math.floor(center+3*radius));
    const weights=new Float32Array(last-first+1);
    let total=0;
    for(let j=first;j<=last;j++){
      const u=(j-center)/radius;
      total+=weights[j-first]=sinc(u)*sinc(u/3);
    }
    for(let j=0;j<weights.length;j++)weights[j]/=total;
    table.push({first,weights});
  }
  return table;
}
function filterArtwork(source,w,h){
  let image=source,iw=source.naturalWidth||source.width,ih=source.naturalHeight||source.height;
  // In a 2:1 pass each destination sample averages a square of four source pixels.
  // Reuse two scratch surfaces across halving passes to cut GC churn.
  let poolA=null,poolB=null,step=0;
  while(iw>3.25*w&&ih>3.25*h){
    const nw=Math.ceil(iw/2),nh=Math.ceil(ih/2);
    const slot=step++&1?(poolB??=sampleSurface(nw,nh,true)):(poolA??=sampleSurface(nw,nh,true));
    if(slot.canvas.width!==nw)slot.canvas.width=nw;
    if(slot.canvas.height!==nh)slot.canvas.height=nh;
    slot.imageSmoothingEnabled=true;
    slot.clearRect(0,0,nw,nh);
    slot.drawImage(image,0,0,nw,nh);
    image=slot.canvas;iw=nw;ih=nh;
  }
  const dst=sampleSurface(w,h);
  if(w*h>2500000||iw*ih>12500000){
    dst.imageSmoothingEnabled=true;dst.imageSmoothingQuality='high';
    dst.drawImage(image,0,0,w,h);
    return dst.canvas;
  }
  const input=image===source?sampleSurface(iw,ih,true):image.getContext('2d');
  if(image===source)input.drawImage(source,0,0);
  const data=input.getImageData(0,0,iw,ih).data;
  const xs=lanczosWeights(iw,w),ys=lanczosWeights(ih,h);
  const out=dst.createImageData(w,h),pixels=out.data;
  // Keep only the horizontal rows that overlap the vertical kernel.
  const rows=new Map(),pool=[],sum=new Float32Array(w*4);
  for(let y=0;y<h;y++){
    const band=ys[y];sum.fill(0);
    for(const [k,row] of rows)if(k<band.first){pool.push(row);rows.delete(k)}
    for(let j=0;j<band.weights.length;j++){
      const sy=band.first+j;
      let row=rows.get(sy);
      if(!row){
        row=pool.pop()||new Float32Array(w*4);
        for(let x=0;x<w;x++){
          const tap=xs[x],weights=tap.weights;
          let r=0,g=0,b=0,a=0,p=(sy*iw+tap.first)*4;
          for(let k=0;k<weights.length;k++,p+=4){
            const mul=data[p+3]*weights[k];
            r+=data[p]*mul;g+=data[p+1]*mul;b+=data[p+2]*mul;a+=mul;
          }
          row[4*x]=r;row[4*x+1]=g;row[4*x+2]=b;row[4*x+3]=a;
        }
        rows.set(sy,row);
      }
      const weight=band.weights[j];
      for(let p=0;p<sum.length;p++)sum[p]+=row[p]*weight;
    }
    for(let x=0,p=y*w*4;x<w*4;x+=4,p+=4){
      const a=sum[x+3];
      if(a<.5)continue;
      pixels[p]=sum[x]/a;pixels[p+1]=sum[x+1]/a;pixels[p+2]=sum[x+2]/a;pixels[p+3]=a;
    }
  }
  dst.putImageData(out,0,0);
  return dst.canvas;
}

if(typeof WorkerGlobalScope!=='undefined'&&globalThis instanceof WorkerGlobalScope){
  globalThis.onmessage=({data:{id,bitmap,w,h}})=>{
    try{
      const result=filterArtwork(bitmap,w,h).transferToImageBitmap();
      globalThis.postMessage({id,result},[result]);
    }catch{globalThis.postMessage({id})}
    finally{bitmap.close()}
  };
}

let imageWorker,workerSerial=0;
const workerTasks=new Map(),scaledAssets=new Map(),inFlight=new Map(),stillFiles=new Map(),localImages=new WeakMap();
let scaledPixels=0;
function endWorker(){
  imageWorker?.terminate();imageWorker=null;
  for(const resolve of workerTasks.values())resolve(null);
  workerTasks.clear();
}
async function reduceArtwork(img,w,h){
  // Standalone HTML never needs to connect to a server to load a worker.
  if(!globalThis.__hoshiFiles&&location.protocol!=='file:'&&typeof Worker!=='undefined'&&typeof OffscreenCanvas!=='undefined'&&typeof createImageBitmap==='function'&&imageWorker!==null){
    try{
      if(!imageWorker){
        imageWorker=new Worker(new URL('./resample.mjs',import.meta.url),{type:'module'});
        imageWorker.onmessage=({data:{id,result}})=>{
          workerTasks.get(id)?.(result);workerTasks.delete(id);
        };
        imageWorker.onerror=endWorker;
      }
      const bitmap=await createImageBitmap(img),id=++workerSerial;
      if(imageWorker){
        const result=await new Promise(resolve=>{
          workerTasks.set(id,resolve);
          try{imageWorker.postMessage({id,bitmap,w,h},[bitmap])}
          catch{bitmap.close();workerTasks.delete(id);resolve(null)}
        });
        if(result)return result;
      }else bitmap.close();
    }catch{endWorker()}
  }
  return filterArtwork(img,w,h);
}
export function localArtwork(img,file){
  localImages.set(img,file);
  img.dataset.artwork=img.src+'.'+file.type.slice(6).replace('jpeg','jpg');
}
function stillArtwork(img){
  const id=img.dataset.artwork;
  if(id.endsWith('.gif'))return false;
  if(id.endsWith('.jpg'))return true;
  if(!stillFiles.has(id)){
    // APNG and animated WebP keep their native animation.
    const check=async()=>{
      let header;
      const file=localImages.get(img);
      if(file)header=await file.slice(0,65536).text();
      else if(img.src.startsWith('data:')){
        const start=img.src.indexOf(',')+1;
        header=atob(img.src.slice(start,start+87384));
      }else{
        const res=await fetch(img.src,{cache:'force-cache',headers:{Range:'bytes=0-65535'}});
        if(!res.ok)return false;
        header=await (await res.blob()).slice(0,65536).text();
      }
      return !header.includes('acTL')&&!header.includes('ANIM')&&!header.includes('ANMF');
    };
    if(stillFiles.size>=128)stillFiles.delete(stillFiles.keys().next().value);
    stillFiles.set(id,check().catch(()=>false));
  }
  return stillFiles.get(id);
}
function reducedAsset(img,w,h){
  const key=img.dataset.artwork+'-'+w+'x'+h;
  const cached=scaledAssets.get(key);
  if(cached){scaledAssets.delete(key);scaledAssets.set(key,cached);return cached}
  if(!inFlight.has(key)){
    const job=reduceArtwork(img,w,h).then(asset=>{
      scaledAssets.set(key,asset);scaledPixels+=w*h;
      while(scaledPixels>9000000&&scaledAssets.size>1){
        const [first,old]=scaledAssets.entries().next().value;
        scaledAssets.delete(first);scaledPixels-=old.width*old.height;old.close?.();
      }
      return asset;
    }).finally(()=>inFlight.delete(key));
    inFlight.set(key,job);
  }
  return inFlight.get(key);
}

function pixelTarget(img){
  const r=img.getBoundingClientRect(),iw=img.naturalWidth,ih=img.naturalHeight;
  if(!r.width||!r.height||!iw||!ih)return;
  const style=getComputedStyle(img),fit=style.objectFit;
  const scale=(fit==='contain'?Math.min:Math.max)(r.width/iw,r.height/ih)*(globalThis.devicePixelRatio||1);
  if(scale>=.95)return;
  const w=Math.max(1,Math.round(iw*scale)),h=Math.max(1,Math.round(ih*scale));
  if(w*h>8400000||Math.max(w,h)>8192)return;
  return {w,h,style};
}
const artRequests=new WeakMap();
export function resetArtwork(img){
  const prior=artRequests.get(img);
  if(prior){clearTimeout(prior.delay);prior.layer?.remove();artRequests.delete(img)}
  img.classList.remove('raster-ready');
}
function alignArtwork(img,layer,css=getComputedStyle(img)){
  Object.assign(layer.style,{objectFit:css.objectFit,objectPosition:css.objectPosition,
    transform:img.style.transform,transformOrigin:img.style.transformOrigin});
}
export function refineArtwork(img,delay=0){
  if(!img?.isConnected||!img.complete||!img.dataset.artwork||img.dataset.artwork.endsWith('.gif'))return;
  const size=pixelTarget(img),prior=artRequests.get(img);
  if(size&&prior?.w===size.w&&prior.h===size.h){
    if(prior.layer)alignArtwork(img,prior.layer,size.style);
    return;
  }
  resetArtwork(img);
  if(!size)return;
  const request={...size};artRequests.set(img,request);
  const current=()=>img.isConnected&&artRequests.get(img)===request;
  request.delay=setTimeout(async()=>{
    if(!current())return;
    try{
      if(!(await stillArtwork(img))||!current())return;
      const asset=await reducedAsset(img,size.w,size.h);
      if(!current())return;
      const layer=document.createElement('canvas');
      layer.width=size.w;layer.height=size.h;layer.className='art-raster';
      layer.setAttribute('aria-hidden','true');
      alignArtwork(img,layer);
      layer.getContext('2d').drawImage(asset,0,0);
      request.layer=layer;
      img.after(layer);img.classList.add('raster-ready');
    }catch{if(current())resetArtwork(img)}
  },delay);
}
