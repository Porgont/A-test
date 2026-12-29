// Local batch processing and Image Processor. Keep this module independent of the live document.
let createPsStudioArchive,createPsActionPanel;
(function(){
  "use strict";
  const STORAGE="conium.ps.batch.actions.v1", MAX_SIDE=16384, MAX_AREA=64000000;
  const formats={png:"PNG",jpg:"JPEG",webp:"WebP",psd:"PSD",tif:"TIFF"};
  const positions=["左上","上方居中","右上","左侧居中","居中","右侧居中","左下","下方居中","右下"];
  const yesNo=["关","开"];
  const choice=(key,label,values,initial=0)=>[key,label,0,values.length-1,1,"",initial,values];
  const dimension=(key,label,initial)=>[key,label,1,MAX_SIDE,1," px",initial];
  const personal={
    resize:{name:"调整图像大小",fields:[
      choice("mode","缩放方式",["适合范围（保持比例）","按宽度","按高度","指定宽高（拉伸）","按百分比"]),
      dimension("width","宽度",1920),dimension("height","高度",1920),
      ["percent","缩放",1,1000,1,"%",50],choice("shrink","仅缩小",yesNo,1)
    ]},
    crop:{name:"裁剪",fields:[
      choice("mode","裁剪方式",["按宽高比","固定像素"]),["width","宽度",1,MAX_SIDE,1,"",1],
      ["height","高度",1,MAX_SIDE,1,"",1],choice("anchor","定位",positions,4)
    ]},
    rotate:{name:"旋转画布",fields:[["angle","顺时针角度",-360,360,.1,"°",90]]},
    flip:{name:"翻转画布",fields:[choice("axis","方向",["水平翻转","垂直翻转"])]},
    tone:{name:"亮度 / 对比度 / 饱和度",fields:[
      ["brightness","亮度",-100,100,1,"",0],["contrast","对比度",-100,100,1,"",0],["saturation","饱和度",-100,100,1,"",0]
    ]},
    gray:{name:"黑白",fields:[]},
    invert:{name:"反相",fields:[]},
    threshold:{name:"阈值",fields:[["level","阈值",0,255,1,"",128]]},
    watermark:{name:"文字水印",fields:[
      ["text","水印文字",0,0,0,"","© {name}","text"],choice("anchor","定位",positions,8),
      choice("font","字体",["Sans-serif","Serif","Monospace"]),
      choice("relative","字号单位",["短边百分比","像素"]),
      ["size","字号",1,4000,1," px",32],["percent","字号",.1,100,.1,"%",5],
      ["margin","边距",0,45,.5,"%",4],["opacity","不透明度",1,100,1,"%",80],
      ["color","文字颜色",0,0,0,"","#ffffff","color"],choice("shadow","投影",yesNo,1)
    ]}
  };
  const has=(obj,key)=>Object.prototype.hasOwnProperty.call(obj,key);
  const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
  const bounded=(value,min,max,step,fallback)=>{
    const n=Number(value);
    if(value===""||!Number.isFinite(n))return fallback;
    return +clamp(Math.round(n/step)*step,min,max).toFixed(4);
  };
  const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
  const canceled=Symbol("canceled");
  const errorOf=error=>String(error?.message||error||"处理失败");
  const translate=word=>document.documentElement.lang==="en"?globalThis.CALanguage?.translate(word)||word:word;
  const text=(el,value)=>{el.textContent=value};
  const esc=value=>String(value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
  const pad=(n,digits=2)=>String(n).padStart(digits,"0");
  const datePart=d=>d.getFullYear()+pad(d.getMonth()+1)+pad(d.getDate());
  const stamp=d=>datePart(d)+"-"+pad(d.getHours())+pad(d.getMinutes())+pad(d.getSeconds());
  function letters(index){
    let result="";
    do{result=String.fromCharCode(65+index%26)+result;index=Math.floor(index/26)-1}while(index>=0);
    return result;
  }
  // ZIP paths consist only of sanitised segments. Never interpret the name template as a path.
  function segment(value){
    let name=String(value).normalize("NFC").replace(/[\x00-\x1f\x7f\\/:*?"<>|]/g,"_").trim();
    name=Array.from(name).slice(0,80).join("").replace(/[. ]+$/,"");
    if(/^(?:con|aux|prn|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name))name="_"+name;
    while(new TextEncoder().encode(name).length>220)name=Array.from(name).slice(0,-1).join("");
    return name.replace(/[. ]+$/,"")||"image";
  }
  function substitute(template,item,index,options,w,h){
    const tokens={
      name:item.name.replace(/\.[^.]+$/,"")||item.name,
      folder:item.path.at(-1)||"",date:datePart(options.date),letter:letters(index),
      n:pad(options.start+index,options.digits),w,h
    };
    return template.replace(/\{(name|folder|date|letter|n|w|h)\}/gi,(_,token)=>tokens[token.toLowerCase()]);
  }
  function outputPath(item,index,options,format,w,h){
    const parts=options.paths?item.path.map(segment):[];
    if(options.formats.length>1)parts.unshift(formats[format]);
    const base=segment(substitute(options.pattern||"{name}",item,index,options,w,h));
    return [...parts,base+"."+format].join("/");
  }
  function reserve(path,used){
    const at=path.lastIndexOf("."),base=path.slice(0,at),ext=path.slice(at);
    const key=path.toLowerCase();
    let result=path,i=used.get(key)||1;
    while(used.has(result.toLowerCase()))result=base+"_"+(++i)+ext;
    used.set(key,i);used.set(result.toLowerCase(),1);
    return result;
  }
  // Allocate only working surfaces. A document-provided canvas is always read-only here.
  function checkSize(w,h){
    if(!(w>0&&h>0))throw Error("图像尺寸无效");
    if(w>MAX_SIDE||h>MAX_SIDE||w*h>MAX_AREA)throw Error("图像过大，请将缩小步骤移到最前面");
  }
  function surface(w,h){
    checkSize(w,h);
    const canvas=document.createElement("canvas");
    canvas.width=w;canvas.height=h;
    const ctx=canvas.getContext("2d",{willReadFrequently:true});
    if(!ctx||ctx.isContextLost?.())throw Error("画布内存不足");
    ctx.imageSmoothingQuality="high";
    return canvas;
  }
  function release(canvas){if(canvas)canvas.width=canvas.height=1}
  async function decode(item,api){
    if(item.doc)return await item.doc.canvas();
    if(/\.ps[db]$/i.test(item.name)){
      if(!api.decodePSD)throw Error("请先打开 PSD，再添加已打开的文档");
      return await api.decodePSD(item.file);
    }
    if(typeof createImageBitmap==="function"){
      try{return await createImageBitmap(item.file)}catch{}
    }
    const img=new Image(),url=URL.createObjectURL(item.file);
    try{
      img.src=url;
      await img.decode();
      return img;
    }catch{throw Error("无法解码图像，请检查文件格式和内容")}
    finally{URL.revokeObjectURL(url)}
  }
  function targetSize(w,h,p){
    if(p.mode===3)return [p.width,p.height];
    let k=p.mode===4?p.percent/100:p.mode===1?p.width/w:p.mode===2?p.height/h:Math.min(p.width/w,p.height/h);
    if(p.shrink&&p.mode!==4)k=Math.min(k,1);
    return [Math.max(1,Math.round(w*k)),Math.max(1,Math.round(h*k))];
  }
  function cropBox(w,h,p){
    const ratio=p.width/p.height;
    const cw=p.mode?Math.min(w,p.width):Math.max(1,Math.min(w,Math.round(h*ratio)));
    const ch=p.mode?Math.min(h,p.height):Math.max(1,Math.min(h,Math.round(w/ratio)));
    return [Math.round((w-cw)*(p.anchor%3)/2),Math.round((h-ch)*Math.floor(p.anchor/3)/2),cw,ch];
  }
  function watermark(ctx,p,caption,w,h){
    const {width:sw,height:sh}=ctx.canvas;
    const margin=Math.min(sw,sh)*p.margin/100,available=Math.max(1,sw-2*margin);
    const size=p.relative?p.size*Math.min(sw/w,sh/h):Math.min(sw,sh)*p.percent/100;
    const x=p.anchor%3,y=Math.floor(p.anchor/3);
    ctx.save();
    ctx.font="600 "+Math.min(sh-2*margin,Math.max(.1,size))+"px "+["sans-serif","serif","monospace"][p.font];
    ctx.fillStyle=p.color;ctx.globalAlpha=p.opacity/100;
    ctx.textAlign=["left","center","right"][x];ctx.textBaseline=["top","middle","bottom"][y];
    if(p.shadow){ctx.shadowColor="rgba(0,0,0,.65)";ctx.shadowBlur=Math.max(1,size/10);ctx.shadowOffsetY=size/18}
    ctx.fillText(caption,[margin,sw/2,sw-margin][x],[margin,sh/2,sh-margin][y],available);
    ctx.restore();
  }
  async function adjust(ctx,kind,p,guard){
    const {width:w,height:h}=ctx.canvas;
    const chunk=Math.max(1,Math.floor(1000000/w));
    const gain=1+(p.contrast||0)/100,offset=(1-gain)*127.5+(p.brightness||0)*2.55;
    const sat=1+(p.saturation||0)/100;
    for(let row=0;row<h;row+=chunk){
      if(row){await tick();guard()}
      const pixels=ctx.getImageData(0,row,w,Math.min(chunk,h-row)),d=pixels.data;
      for(let q=0;q<d.length;q+=4){
        if(!d[q+3])continue;
        const lum=.2126*d[q]+.7152*d[q+1]+.0722*d[q+2];
        if(kind==="tone"){
          for(let k=q;k<q+3;k++)d[k]=(lum+(d[k]-lum)*sat)*gain+offset;
        }else if(kind==="invert"){
          for(let k=q;k<q+3;k++)d[k]=255-d[k];
        }else d[q]=d[q+1]=d[q+2]=kind==="gray"?lum:lum>=p.level?255:0;
      }
      ctx.putImageData(pixels,0,row);
    }
  }
  // Keep logical dimensions at full resolution so percentage crops, anchors and names
  // are identical in the small preview. Defer the first raster copy until it is needed.
  async function render(item,index,job,api,preview,guard){
    let source=await decode(item,api),working=null;
    let w=source.width,h=source.height;
    const original=[w,h];
    function disposeSource(){
      source?.close?.();
      if(!item.doc&&source instanceof HTMLCanvasElement)release(source);
      source=null;
    }
    function redraw(nw,nh,paint){
      checkSize(nw,nh);
      const k=preview?Math.min(1,768/Math.max(nw,nh),Math.sqrt(260000/(nw*nh))):1;
      const dest=surface(Math.max(1,Math.round(nw*k)),Math.max(1,Math.round(nh*k)));
      const ctx=dest.getContext("2d"),src=working||source;
      try{
        ctx.save();ctx.scale(dest.width/nw,dest.height/nh);
        if(paint)paint(ctx,src);
        else ctx.drawImage(src,0,0,nw,nh);
        ctx.restore();
        if(ctx.isContextLost?.())throw Error("画布内存不足");
      }catch(error){release(dest);throw error}
      release(working);disposeSource();
      working=dest;w=nw;h=nh;
    }
    // A thumbnail made before a tight crop can blend away the desired pixels.
    // Compose lossless geometry first, then sample only the final viewport.
    let pending=null;
    function geometry(nw,nh,matrix){
      checkSize(nw,nh);
      if(!pending)pending={w,h,matrix:new DOMMatrix()};
      pending.matrix=matrix.multiply(pending.matrix);
      w=nw;h=nh;
    }
    function flushGeometry(){
      if(!pending)return;
      const {w:sw,h:sh,matrix:m}=pending;
      redraw(w,h,(ctx,src)=>{
        ctx.transform(m.a,m.b,m.c,m.d,m.e,m.f);
        ctx.drawImage(src,0,0,sw,sh);
      });
      pending=null;
    }
    try{
      guard();
      if(!w||!h)throw Error("图像尺寸无效");
      for(const {kind,p,enabled,seed} of job.steps){
        if(!enabled)continue;
        await tick();guard();
        if(preview&&kind==="crop"){
          const [x,y,cw,ch]=cropBox(w,h,p);
          geometry(cw,ch,new DOMMatrix().translate(-x,-y));continue;
        }
        if(preview&&kind==="flip"){
          geometry(w,h,new DOMMatrix().translate(p.axis?0:w,p.axis?h:0).scale(p.axis?1:-1,p.axis?-1:1));continue;
        }
        if(preview&&kind==="rotate"&&p.angle%90===0){
          const [nw,nh]=p.angle%180?[h,w]:[w,h];
          geometry(nw,nh,new DOMMatrix().translate(nw/2,nh/2).rotate(p.angle).translate(-w/2,-h/2));continue;
        }
        flushGeometry();
        if(kind==="resize"){
          const [nw,nh]=targetSize(w,h,p);
          if(nw!==w||nh!==h)redraw(nw,nh);
        }else if(kind==="crop"){
          const [x,y,cw,ch]=cropBox(w,h,p);
          redraw(cw,ch,(ctx,src)=>ctx.drawImage(src,x*src.width/w,y*src.height/h,cw*src.width/w,ch*src.height/h,0,0,cw,ch));
        }else if(kind==="rotate"){
          const angle=p.angle*Math.PI/180,c=Math.abs(Math.cos(angle)),s=Math.abs(Math.sin(angle));
          const nw=Math.ceil(c*w+s*h-1e-8),nh=Math.ceil(c*h+s*w-1e-8);
          redraw(nw,nh,(ctx,src)=>{ctx.translate(nw/2,nh/2);ctx.rotate(angle);ctx.drawImage(src,-w/2,-h/2,w,h)});
        }else if(kind==="flip"){
          redraw(w,h,(ctx,src)=>{
            ctx.translate(p.axis?0:w,p.axis?h:0);ctx.scale(p.axis?1:-1,p.axis?-1:1);
            ctx.drawImage(src,0,0,w,h);
          });
        }else{
          if(!working)redraw(w,h);
          const ctx=working.getContext("2d"),sw=working.width,sh=working.height;
          if(kind==="watermark"){
            if(!p.text.trim())throw Error("请填写水印文字");
            watermark(ctx,p,substitute(p.text,item,index,job,w,h),w,h);
          }else if(has(personal,kind))await adjust(ctx,kind,p,guard);
          else{
            const params=api.normalizeFilter?.(kind,p)||{...p};
            const scaled=preview&&api.scaledFilterParams?api.scaledFilterParams(kind,params,Math.min(sw/w,sh/h)):params;
            const data=ctx.getImageData(0,0,sw,sh).data;
            if(kind==="camera"){
              // A lens transform samples across strips. Read the original once
              // but write small strips, yielding for cancellation between them.
              const strip=Math.max(1,Math.floor(72000/sw));
              for(let y=0;y<sh;y+=strip){
                if(y){await tick();guard()}
                const h=Math.min(strip,sh-y);
                const out=psPhotoProcess(data,sw,sh,scaled,{x:0,y,w:sw,h});
                ctx.putImageData(new ImageData(out,sw,h),0,y);
              }
            }else{
              const filtered=api.filterImageData(kind,{...scaled,_seed:seed},sw,sh,data);
              ctx.putImageData(new ImageData(filtered,sw,sh),0,0);
            }
          }
        }
      }
      guard();
      flushGeometry();
      if(!working)redraw(w,h);
      checkSize(w,h);
      if(working.getContext("2d").isContextLost?.())throw Error("画布内存不足");
      return {canvas:working,w,h,original};
    }catch(error){release(working);throw error}
    finally{disposeSource()}
  }

  // Uncompressed 8-bit RGB composite (PSD) or RGBA strip (TIFF). No source metadata
  // or editable layer data is copied. Use strips to avoid a second full-size RGBA buffer.
  async function encodePixels(canvas,format,guard){
    const {width:w,height:h}=canvas,ctx=canvas.getContext("2d");
    const psd=format==="psd",step=Math.max(1,Math.floor(1000000/w)),planes=[[],[],[],[]];
    let header;
    if(psd){
      header=new DataView(new ArrayBuffer(40));
      header.setUint32(0,0x38425053);header.setUint16(4,1);
      header.setUint16(12,4);header.setUint32(14,h);header.setUint32(18,w);
      header.setUint16(22,8);header.setUint16(24,3);
    }else{
      const tags=[
        [256,4,1,w],[257,4,1,h],[258,3,4,0],[259,3,1,1],[262,3,1,2],[273,4,1,0],
        [277,3,1,4],[278,4,1,h],[279,4,1,w*h*4],[282,5,1,0],[283,5,1,0],
        [284,3,1,1],[296,3,1,2],[338,3,1,2]
      ];
      const bits=8+2+tags.length*12+4;
      header=new DataView(new ArrayBuffer(bits+16));
      const u16=(i,n)=>header.setUint16(i,n,true),u32=(i,n)=>header.setUint32(i,n,true);
      u16(0,0x4949);u16(2,42);u32(4,8);u16(8,tags.length);
      for(const [i,[tag,type,count,value]] of tags.entries()){
        const at=10+i*12;
        u16(at,tag);u16(at+2,type);u32(at+4,count);
        u32(at+8,tag===258?bits:tag===273?header.byteLength:tag===282||tag===283?bits+8:value);
      }
      for(let i=0;i<4;i++)u16(bits+2*i,8);
      u32(bits+8,96);u32(bits+12,1);
    }
    for(let y=0;y<h;y+=step){
      if(y){await tick();guard()}
      const data=ctx.getImageData(0,y,w,Math.min(h-y,step)).data;
      if(psd){
        for(let c=0;c<4;c++){
          const channel=new Uint8Array(data.length/4);
          for(let i=0;i<channel.length;i++)channel[i]=data[4*i+c];
          planes[c].push(new Blob([channel]));
        }
      }else planes[0].push(new Blob([data]));
    }
    return new Blob([header,...planes.flat()],{type:psd?"image/vnd.adobe.photoshop":"image/tiff"});
  }
  function matte(canvas,color){
    const ctx=canvas.getContext("2d");
    ctx.save();ctx.globalCompositeOperation="destination-over";ctx.fillStyle=color;
    ctx.fillRect(0,0,canvas.width,canvas.height);ctx.restore();
  }
  async function encode(canvas,format,options,guard){
    if(format==="psd"||format==="tif")return encodePixels(canvas,format,guard);
    const jpg=format==="jpg",type=jpg?"image/jpeg":"image/"+format;
    // JPEG is emitted last so its matte never flattens any other output.
    if(jpg)matte(canvas,options.matte);
    const quality=jpg?Math.max(.01,options.jpg/12):options.webp/100;
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,type,quality));
    if(!blob||blob.type!==type)throw Error("浏览器不支持此导出格式或图像过大");
    return blob;
  }

  // ZIP store mode: the browser already compressed JPEG/PNG/WebP. Retain each encoded
  // Blob once and compute CRC in chunks rather than loading the archive into memory.
  const crcTable=Uint32Array.from({length:256},(_,k)=>{
    let n=k;for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0);return n;
  });
  async function checksum(blob,guard){
    let n=0xffffffff;
    const chunk=2**20;
    for(let i=0;i<blob.size;i+=chunk){
      const bytes=new Uint8Array(await blob.slice(i,i+chunk).arrayBuffer());
      guard();
      for(let j=0;j<bytes.length;j++)n=crcTable[(n^bytes[j])&255]^(n>>>8);
    }
    return (n^0xffffffff)>>>0;
  }
  function archive(date){
    const time=date.getHours()<<11|date.getMinutes()<<5|date.getSeconds()>>1;
    const day=(date.getFullYear()-1980)<<9|(date.getMonth()+1)<<5|date.getDate();
    const bodies=[],directory=[];
    let offset=0,dirSize=0;
    return {
      async add(path,blob,guard){
        const name=new TextEncoder().encode(path);
        if(name.length>65535||directory.length>=65534||offset+dirSize+blob.size+name.length*2+98>=0xffffffff)
          throw Error("ZIP 容量不足，请分批处理或输出到文件夹");
        const crc=await checksum(blob,guard);
        guard();
        const local=new DataView(new ArrayBuffer(30+name.length)),central=new DataView(new ArrayBuffer(46+name.length));
        local.setUint32(0,0x04034b50,true);local.setUint16(4,20,true);local.setUint16(6,0x800,true);
        local.setUint16(10,time,true);local.setUint16(12,day,true);
        local.setUint32(14,crc,true);local.setUint32(18,blob.size,true);local.setUint32(22,blob.size,true);
        local.setUint16(26,name.length,true);new Uint8Array(local.buffer,30).set(name);
        central.setUint32(0,0x02014b50,true);central.setUint16(4,20,true);
        new Uint8Array(central.buffer,6,26).set(new Uint8Array(local.buffer,4,26));
        central.setUint32(42,offset,true);new Uint8Array(central.buffer,46).set(name);
        bodies.push(local,blob);directory.push(central);
        offset+=local.byteLength+blob.size;dirSize+=central.byteLength;
      },
      finish(){
        const end=new DataView(new ArrayBuffer(22));
        end.setUint32(0,0x06054b50,true);
        end.setUint16(8,directory.length,true);end.setUint16(10,directory.length,true);
        end.setUint32(12,dirSize,true);end.setUint32(16,offset,true);
        return new Blob([...bodies,...directory,end],{type:"application/zip"});
      }
    };
  }
  function download(blob,filename){
    const a=document.createElement("a"),url=URL.createObjectURL(blob);
    a.href=url;a.download=filename;a.click();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
  }
  async function exists(dir,name){
    try{await dir.getFileHandle(name);return true}
    catch(error){
      if(error.name==="NotFoundError")return false;
      if(error.name==="TypeMismatchError")return true;
      throw error;
    }
  }
  async function createOutput(parent,base){
    let name=base,i=1;
    while(await exists(parent,name))name=base+"_"+(++i);
    return await parent.getDirectoryHandle(name,{create:true});
  }
  async function writeOutput(root,path,guard){
    const parts=path.split("/"),name=parts.pop();
    let parent=root;
    for(const part of parts)parent=await parent.getDirectoryHandle(part,{create:true});
    if(await exists(parent,name))throw Error("目标已存在，已跳过以免覆盖");
    guard();
    const file=await parent.getFileHandle(name,{create:true});
    if((await file.getFile()).size)throw Error("目标已存在，已跳过以免覆盖");
    return file.createWritable();
  }

  function installStyle(){
    if(document.getElementById("ps-batch-style"))return;
    const style=document.createElement("style");
    style.id="ps-batch-style";
    style.textContent=`
      #ps-batch-dialog{width:min(1110px,97vw);height:min(704px,94dvh);max-height:96dvh;max-width:98vw;overflow:hidden;border-color:var(--ps-border);line-height:1.45}
      #ps-batch-dialog[open]{display:flex;flex-direction:column}
      #ps-batch-dialog [hidden]{display:none!important}
      #ps-batch-dialog .ps-modal-head{flex:none;cursor:default;background:var(--ps-head)}
      #ps-batch-dialog .ps-modal-head h3{flex:none}
      #ps-batch-dialog .ps-btn{min-height:0!important;height:30px;font-size:12px;flex:none;padding:0 10px}
      #ps-batch-dialog .ps-btn:not(.primary):not(.ps-batch-link):not(.ps-batch-icon){border:1px solid var(--ps-border);background:var(--ps-panel-2)}
      #ps-batch-dialog .ps-btn:not(.primary):not(.ps-batch-link):not(.ps-batch-icon):enabled:hover{border-color:var(--ps-accent);background:var(--ps-accent-soft)}
      #ps-batch-dialog .ps-btn:focus-visible{outline:2px solid var(--ps-accent);outline-offset:-2px}
      #ps-batch-dialog .ps-btn:disabled{cursor:default;pointer-events:auto}
      #ps-batch-dialog .ps-btn.ps-batch-icon{background:none;border-color:transparent;height:27px;width:27px;padding:0;font-size:16px}
      #ps-batch-dialog .ps-btn.ps-batch-icon:enabled:hover{background:var(--ps-accent-soft)}
      #ps-batch-dialog :is(input[type=number],input[type=text],input[type=color],select){height:30px;padding:0 8px;min-width:0;min-height:0!important;width:100%;font-size:12px}
      #ps-batch-dialog input[type=color]{padding:2px}
      #ps-batch-dialog input[type=checkbox]{height:15px;width:15px;min-width:15px;margin:0}
      #ps-batch-dialog input[type=range]{min-width:40px;flex:1;margin:0}
      #ps-batch-dialog :is(label,button){line-height:1.3}
      #ps-batch-dialog label{font-size:12px}
      #ps-batch-dialog small,.ps-batch-note{color:var(--ps-dim);font-size:11.5px;line-height:1.45}
      .ps-batch-row,.ps-batch-check{display:flex;align-items:center;gap:7px;min-width:0}
      .ps-batch-row>*{min-width:0}
      .ps-batch-check{cursor:pointer}
      .ps-batch-grow{flex:1}
      .ps-batch-wrap{flex-wrap:wrap}
      .ps-batch-space{justify-content:space-between}
      .ps-batch-main{flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.17fr) minmax(0,1fr)}
      .ps-batch-section{min-width:0;min-height:0;padding:16px;display:flex;flex-direction:column;gap:12px;overflow:auto;scrollbar-width:thin;overscroll-behavior:contain}
      .ps-batch-section+.ps-batch-section{border-left:1px solid var(--ps-border)}
      .ps-batch-section>*{flex:none}
      .ps-batch-title{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:600}
      .ps-batch-title i{display:grid;place-content:center;background:var(--ps-accent-soft);color:var(--ps-accent);border-radius:5px;width:20px;height:20px;font-weight:650;font-style:normal;font-size:11px}
      #ps-batch-dialog .ps-batch-source-actions .ps-btn{flex:1 1 auto;min-width:max-content;padding:0 6px}
      #ps-batch-dialog #ps-batch-files{height:120px;background-image:none;padding:3px!important;overflow:auto;scrollbar-width:thin}
      #ps-batch-files option{background:transparent;padding:4px 6px;border-radius:3px}
      #ps-batch-files option:checked{background:var(--ps-accent-soft);color:var(--ps-text)}
      #ps-batch-dialog .ps-batch-link{height:auto;border:0;background:none;padding:0;color:var(--ps-dim);font-size:12px}
      #ps-batch-dialog .ps-batch-link:hover{color:var(--ps-accent)}
      .ps-batch-rule{height:1px;background:var(--ps-border);width:100%}
      .ps-batch-preview{position:relative;display:grid;place-items:center;overflow:hidden;min-height:135px;flex:1;background:var(--ps-stage);border-radius:5px;outline:1px solid var(--ps-border-soft);outline-offset:-1px}
      .ps-batch-preview canvas{position:absolute;max-width:100%;max-height:100%;height:auto;width:auto;inset:0;margin:auto;background:repeating-conic-gradient(var(--ps-check-a) 0 25%,var(--ps-check-b) 0 50%) 0/16px 16px}
      .ps-batch-preview>span{z-index:1;color:var(--ps-dim);max-width:90%;text-align:center;white-space:pre-line;line-height:1.65;overflow-wrap:anywhere}
      #ps-batch-dialog #ps-batch-drop{position:absolute;inset:10px;display:flex;gap:10px;align-items:center;justify-content:center;flex-direction:column;color:var(--ps-dim);border:1px dashed var(--ps-border);border-radius:5px;font-size:12px}
      #ps-batch-dialog #ps-batch-drop:hover{background:var(--ps-accent-soft);color:var(--ps-text);border-color:var(--ps-accent)}
      #ps-batch-dialog.ps-batch-drag .ps-batch-preview{outline:2px dashed var(--ps-accent);background:var(--ps-accent-soft)}
      #ps-batch-dimensions{text-align:center;min-height:17px;font-variant-numeric:tabular-nums}
      .ps-batch-stack,.ps-batch-fields{display:flex;flex-direction:column;gap:8px}
      .ps-batch-step{background:var(--ps-inset);border:1px solid var(--ps-border);border-radius:6px;overflow:hidden}
      .ps-batch-step:focus-within{border-color:var(--ps-accent)}
      .ps-batch-step-head{display:flex;align-items:center;padding:5px 6px 5px 10px;gap:1px}
      .ps-batch-step-head>button[data-op=toggle]{text-align:left;flex:1;min-width:0;display:flex;align-items:center;gap:6px;font-size:12.5px;padding:6px;font-weight:550}
      .ps-batch-step-head>button[data-op=toggle] span{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
      .ps-batch-step-head>button[data-op=toggle]:hover{color:var(--ps-accent)}
      .ps-batch-step-head>button[data-op=toggle]:before{content:"";width:5px;height:5px;flex:none;border:solid currentColor;border-width:0 1px 1px 0;transform:rotate(-45deg)}
      .ps-batch-step-head>button[data-op=toggle][aria-expanded=true]:before{transform:rotate(45deg)}
      .ps-batch-step-head>button[data-op=toggle][aria-disabled=true]:before{visibility:hidden}
      .ps-batch-step-head input:not(:checked)+button{opacity:.56}
      .ps-batch-fields{padding:10px 12px 12px;border-top:1px solid var(--ps-border)}
      .ps-batch-field{display:grid;grid-template-columns:minmax(0,1fr) minmax(96px,54%);align-items:center;gap:8px}
      .ps-batch-field>span{color:var(--ps-dim);overflow-wrap:anywhere}
      .ps-batch-field>span small{margin-left:3px}
      .ps-batch-field.ps-batch-wide{grid-template-columns:auto;gap:5px}
      .ps-batch-empty{padding:16px;color:var(--ps-dim);border:1px dashed var(--ps-border);border-radius:6px;text-align:center}
      .ps-batch-formats{display:flex;justify-content:flex-start;gap:9px 13px;flex-wrap:wrap}
      #ps-batch-dialog .ps-batch-range input[type=number]{width:65px}
      .ps-batch-pair{display:grid;gap:8px;grid-template-columns:1fr 1fr}
      #ps-batch-example{overflow-wrap:anywhere;user-select:text;color:var(--ps-text);background:var(--ps-inset);padding:7px 9px;border-radius:4px;font-size:12px}
      #ps-batch-dialog .ps-batch-foot{display:flex;flex-direction:column;flex:none;gap:6px;padding:10px 16px 12px;border-top:1px solid var(--ps-border);background:var(--ps-head)}
      #ps-batch-dialog .ps-batch-foot .ps-btn{min-width:68px}
      #ps-batch-dialog .ps-batch-foot .primary{min-width:100px}
      #ps-batch-progress{width:100%;height:6px;accent-color:var(--ps-accent)}
      #ps-batch-status{min-width:0;overflow-wrap:anywhere;max-height:62px;overflow:auto;font-size:12px}
      #ps-batch-status.ps-batch-error{color:var(--ps-danger)}
      #ps-batch-nav{display:none}
      #ps-batch-log{white-space:pre-wrap;overflow:auto;max-height:100px;user-select:text;background:var(--ps-inset);color:var(--ps-text);padding:8px;margin:0;font-size:12px;overflow-wrap:anywhere}
      @media(max-width:1040px){
        .ps-batch-section{padding:12px;gap:10px}
        #ps-batch-dialog .ps-btn{padding:0 7px}
      }
      @media(max-width:880px){
        #ps-batch-dialog{width:min(600px,98vw);height:96dvh}
        #ps-batch-nav{display:flex;background:var(--ps-head);border-bottom:1px solid var(--ps-border);padding:4px 8px;gap:4px}
        #ps-batch-dialog #ps-batch-nav .ps-btn{flex:1;border:0;background:transparent}
        #ps-batch-dialog #ps-batch-nav .ps-btn[aria-pressed=true]{color:var(--ps-accent);background:var(--ps-accent-soft)}
        .ps-batch-main{display:flex;flex-direction:column;overflow-y:auto;scrollbar-width:thin;overscroll-behavior:contain}
        .ps-batch-section{overflow:visible;flex:none;padding:14px 16px;gap:12px}
        .ps-batch-section+.ps-batch-section{border-left:0;border-top:1px solid var(--ps-border)}
        #ps-batch-dialog .ps-batch-preview{flex:none;height:clamp(160px,30dvh,340px)}
        #ps-batch-dialog .ps-batch-foot{padding:8px 12px max(10px,env(safe-area-inset-bottom))}
        #ps-batch-status{flex-basis:100%;max-height:44px}
        .ps-batch-dialog-actions{justify-content:flex-end;flex-wrap:wrap}
        #ps-batch-dialog .ps-batch-dialog-actions .ps-btn{min-width:0;padding:0 10px}
        #ps-batch-dialog .ps-btn,#ps-batch-dialog :is(input[type=number],input[type=text],input[type=color],select){height:36px}
        #ps-batch-dialog .ps-btn.ps-batch-icon{width:32px;height:32px}
        #ps-batch-dialog input[type=checkbox]{height:17px;width:17px}
        #ps-batch-dialog .ps-batch-fields{padding:10px}
        #ps-batch-dialog .ps-modal-head small{font-size:11px}
      }
      @media(max-width:480px){
        #ps-batch-dialog{height:100dvh;width:100vw;max-height:100dvh;max-width:100vw;box-sizing:border-box;border:0;border-radius:0}
        #ps-batch-dialog .ps-modal-head{padding-top:env(safe-area-inset-top);height:calc(44px + env(safe-area-inset-top))}
        #ps-batch-dialog .ps-modal-head small{display:none}
        #ps-batch-dialog .ps-batch-section{padding:12px}
        #ps-batch-dialog .ps-batch-dialog-actions .ps-btn{flex:auto}
        #ps-batch-dialog .ps-batch-step-head{padding-right:4px}
      }
      @media(max-height:480px) and (max-width:880px){
        #ps-batch-dialog{height:100dvh;max-height:100dvh}
        #ps-batch-dialog .ps-modal-head{height:34px}
        #ps-batch-dialog .ps-batch-foot #ps-batch-status{flex-basis:95px}
        #ps-batch-log{max-height:48px}
      }
    `;
    document.head.append(style);
  }

  // The dialog and docked player share one catalog. A loaded action is always
  // a copy, so temporarily muting a step cannot change the saved preset.
  function actionCatalog(filters){
    const defs={...personal,...filters};
    function stepFor(kind,values={},enabled=true,seed=1){
      if(!has(defs,kind))throw Error("未知动作步骤");
      const p={};
      for(const [key,,min,max,step,,fallback,choices] of defs[kind].fields){
        const value=values?.[key];
        if(choices==="text")p[key]=typeof value==="string"?value.slice(0,180):fallback;
        else if(choices==="color")p[key]=/^#[0-9a-f]{6}$/i.test(value)?value:fallback;
        else p[key]=bounded(value,min,max,step,fallback);
      }
      return {kind,p,enabled:enabled!==false,seed:Number.isFinite(seed)?seed:1};
    }
    const builtin=[
      {name:"仅转换格式",steps:[]},
      {name:"长边不超过 1920 像素",steps:[stepFor("resize")]},
      {name:"方形缩略图",steps:[stepFor("crop"),stepFor("resize",{width:640,height:640,shrink:0})]},
      {name:"高对比度黑白",steps:[stepFor("gray"),stepFor("tone",{contrast:20})]},
      {name:"网页水印",steps:[stepFor("resize"),stepFor("watermark")]}
    ];
    const restore=step=>stepFor(step.kind,step.p,step.enabled,step.seed);
    let saved=[];
    function read(){
      saved=[];
      try{
        const data=JSON.parse(localStorage.getItem(STORAGE)||"[]");
        if(Array.isArray(data))for(const value of data){
          if(typeof value?.name!=="string"||!Array.isArray(value.steps))continue;
          try{saved.push({name:value.name.slice(0,64),steps:value.steps.map(restore)})}catch{}
        }
      }catch{}
    }
    function save(next){
      localStorage.setItem(STORAGE,JSON.stringify(next));saved=next;
    }
    const entries=()=>[...builtin,...saved];
    function load(index){
      const action=entries()[index]||builtin[0];
      return {name:action.name,steps:action.steps.map(restore)};
    }
    read();
    return {defs,builtin,stepFor,restore,read,save,entries,load,get saved(){return saved}};
  }
  function isRelevant(kind,p,key){
    if(kind==="resize"){
      if(key==="width")return ![2,4].includes(p.mode);
      if(key==="height")return ![1,4].includes(p.mode);
      if(key==="percent")return p.mode===4;
      if(key==="shrink")return p.mode<3;
    }
    if(kind==="watermark"&&["size","percent"].includes(key))return key===(p.relative?"size":"percent");
    if(kind==="reduceNoise"&&/^[rgb](Strength|Preserve)$/.test(key))return !!p.advanced;
    if(kind==="smartSharpen"&&key==="angle")return p.remove===2;
    return true;
  }
  createPsActionPanel=function(api){
    const {filters,filterImageData,scaledFilterParams,normalizeFilter}=api;
    const catalog=actionCatalog(filters),{defs,builtin}=catalog;
    let root,picker,target,steps,count,hint,play,edit,add,revert;
    let selected=builtin.findIndex(a=>a.steps.some(s=>s.kind==="gray")),current=catalog.load(selected);
    let running=null,preferred="layer",changed=false,result="";
    const node=(tag,cls,value="")=>{
      const el=document.createElement(tag);el.className=cls;
      if(value)text(el,value);return el;
    };
    function controls(name,label){
      const b=node("button","",label);b.dataset.actionCmd=name;b.type="button";return b;
    }
    function fillPicker(){
      const groups=["内置动作","我的动作"].map(title=>{
        const group=node("optgroup","");group.label=translate(title);return group;
      });
      catalog.entries().forEach((a,i)=>{
        const custom=i>=builtin.length,opt=new Option(custom?a.name:translate(a.name),String(i));
        if(custom)opt.translate=false;
        groups[Number(custom)].append(opt);
      });
      picker.replaceChildren(...groups.filter(g=>g.childElementCount));picker.value=String(selected);
    }
    function select(index){
      selected=catalog.entries()[index]?index:0;
      current=catalog.load(selected);changed=false;result="";
      if(!root)return;
      picker.value=String(selected);steps.replaceChildren();
      for(const [pos,s] of current.steps.entries()){
        const def=defs[s.kind],row=node("li","ps-act-step"),check=node("input","");
        row.dataset.actionStep=s.kind;check.type="checkbox";check.checked=s.enabled;
        check.setAttribute("aria-label",translate("启用步骤")+" "+(pos+1)+" · "+translate(def.name));
        row.append(check);
        const fields=def.fields.filter(([key])=>isRelevant(s.kind,s.p,key));
        if(fields.length){
          const details=node("details",""),summary=node("summary","",def.name),params=node("dl","");
          for(const [key,label,,,,unit,,choices] of fields){
            const v=s.p[key],suffix=s.kind==="crop"&&s.p.mode&&["width","height"].includes(key)?" px":unit;
            const value=Array.isArray(choices)?choices[v]:String(v)+(suffix||"");
            const dd=node("dd","",value);
            if(choices==="text")dd.translate=false;
            params.append(node("dt","",label),dd);
          }
          details.append(summary,params);row.append(details);
        }else row.append(node("span","",def.name));
        check.onchange=()=>{
          s.enabled=check.checked;result="";
          const original=catalog.entries()[selected];
          changed=current.steps.some((v,i)=>v.enabled!==original.steps[i]?.enabled);
          refresh();
        };
        steps.append(row);
      }
      if(!current.steps.length)steps.append(node("li","ps-act-empty","此动作没有处理步骤。可在批处理中添加步骤。"));
      steps.scrollTop=0;refresh();
    }
    function mount(k,pane){
      if(root)return;
      root=node("div","ps-actions-panel");pane.append(root);
      picker=node("select","ps-act-pick");picker.setAttribute("aria-label","动作");
      add=controls("add","新建…");edit=controls("edit","编辑步骤…");revert=controls("reset","还原步骤");
      const manage=node("div","ps-act-row");manage.append(add,edit,revert);
      const title=node("div","ps-act-title","已启用步骤");
      count=node("span","ps-act-count");title.append(count);
      steps=node("ol","ps-act-list");
      target=node("select","ps-act-target");target.setAttribute("aria-label","执行位置");
      target.add(new Option("当前图层","layer"));target.add(new Option("新文档","document"));
      hint=node("div","ps-act-tip");hint.setAttribute("role","status");
      play=controls("play","播放动作");play.className="ps-act-play";
      const footer=node("div","ps-act-row");footer.append(target,play);
      root.append(picker,manage,title,steps,hint,footer);
      picker.onchange=()=>select(+picker.value);
      revert.onclick=()=>select(selected);
      target.onchange=()=>{preferred=target.value;result="";refresh()};
      add.onclick=()=>api.edit({index:0,create:true});
      edit.onclick=()=>api.edit({index:selected,steps:current.steps.map(catalog.restore),changed});
      play.onclick=()=>{if(running){running.cancel=true;refresh()}else run()};
      fillPicker();select(selected);
    }
    function refresh(){
      if(!root)return;
      const state=api.read(),active=current.steps.filter(step=>step.enabled);
      const geometric=active.some(s=>["crop","resize","rotate"].includes(s.kind));
      const useLayer=state.writable&&!geometric;
      target.options[0].disabled=!useLayer;
      target.value=useLayer?preferred:"document";
      picker.disabled=edit.disabled=add.disabled=target.disabled=!!running;
      revert.disabled=!!running||!changed;
      steps.inert=!!running;
      text(count,active.length+" / "+current.steps.length);
      play.disabled=running?running.cancel:!active.length||!state.available;
      play.classList.toggle("is-playing",!!running);
      text(play,running?"停止":"播放动作");
      const info=!state.available?"请先新建或打开文档":!active.length?"请启用至少一个步骤":
        geometric?"尺寸或旋转操作会用合成图像新建文档。":
        !state.writable?"当前目标不可写，将用合成图像新建文档。":
        preferred==="document"?"用合成图像新建文档，保留原稿。":
        state.selection?"仅处理选区内的可编辑通道。":"对当前图层的可编辑通道执行，可一次撤销。";
      text(hint,running?"正在执行动作…":result||info);
    }
    async function run(){
      const task=running={cancel:false},newDoc=target.value==="document";
      let source,output;
      const job={steps:current.steps.map(catalog.restore),start:1,digits:2,date:new Date()};
      const name=current.name;
      refresh();
      try{
        source=api.capture(newDoc);
        if(!source)throw Error("当前目标不可用");
        const guard=()=>{
          if(task.cancel)throw canceled;
          if(!source.valid())throw Error("文档或编辑目标已更改，已停止动作。");
        };
        const item={name:source.name,path:[],doc:{canvas:()=>source.canvas}};
        output=await render(item,0,job,api,false,guard);
        guard();
        source.commit(output,name);
        if(newDoc)output=null; // ownership transferred to the new layer
        result="";
      }catch(error){result=error===canceled?"已停止动作":errorOf(error)}
      finally{
        release(output?.canvas);source?.dispose();
        running=null;refresh();
      }
    }
    function updated(index){
      if(root)fillPicker();
      select(index);
    }
    window.addEventListener("storage",e=>{
      if(e.key!==STORAGE||document.getElementById("ps-batch-dialog"))return;
      const name=current.name;catalog.read();
      const i=selected<builtin.length?selected:catalog.entries().findIndex((a,j)=>j>=builtin.length&&a.name===name);
      updated(i);
    });
    function batch(seed){
      return {filters,filterImageData,scaledFilterParams,normalizeFilter,catalog,actionSeed:seed,onActionChanged:updated};
    }
    return {mount,refresh,batch};
  };
  function open(api){
    if(document.getElementById("ps-batch-dialog"))return;
    installStyle();
    const processor=api.mode==="processor",docs=api.docs||[];
    const catalog=api.catalog||actionCatalog(api.filters);
    const {defs,builtin,stepFor,restore}=catalog;
    const dlg=document.createElement("dialog");
    dlg.className="ps-modal";dlg.id="ps-batch-dialog";
    dlg.setAttribute("aria-labelledby","ps-batch-title");
    const $=id=>dlg.querySelector("#ps-batch-"+id);
    const all=selector=>Array.from(dlg.querySelectorAll(selector));
    const button=(id,label,cls="")=>`<button class="ps-btn ${cls}" type="button" id="ps-batch-${id}">${label}</button>`;
    const opt=(key,name)=>`<option value="${esc(key)}">${esc(name)}</option>`;
    const group=(label,map)=>`<optgroup label="${translate(label)}">${Object.entries(map).map(([key,value])=>opt(key,value.name)).join("")}</optgroup>`;
    const check=(id,label,checked=false)=>`<label class="ps-batch-check"><input type="checkbox" id="ps-batch-${id}" ${checked?"checked":""}><span>${label}</span></label>`;
    const quality=(key,label,min,max,value)=>`<div id="ps-batch-${key}-row" class="ps-batch-row ps-batch-range">
      <label for="ps-batch-${key}"><span>${label}</span> <small>(${min}–${max})</small></label>
      <input type="range" id="ps-batch-${key}-range" min="${min}" max="${max}" value="${value}" aria-label="${label}">
      <input type="number" id="ps-batch-${key}" min="${min}" max="${max}" value="${value}"></div>`;
    const title=processor?"图像处理器":"批处理";
    dlg.innerHTML=`
      <div class="ps-modal-head">
        <h3 id="ps-batch-title">${title}</h3><small class="ps-batch-grow"><span>${processor?"转换格式，可选调整大小和运行动作":"按顺序为每张图像运行动作"}</span> · <span>本地处理，保留原件</span></small>
        <button class="ps-btn ps-batch-icon" id="ps-batch-x" type="button" aria-label="关闭">×</button>
      </div>
      <nav id="ps-batch-nav">
        ${button("go-source","源与预览")}${button("go-actions","动作")}${button("go-output","输出")}
      </nav>
      <div id="ps-batch-main" class="ps-batch-main">
        <section id="ps-batch-source" class="ps-batch-section">
          <div class="ps-batch-title"><i>1</i><span>源</span><small class="ps-batch-grow" id="ps-batch-count"></small>
            ${button("clear","清空","ps-batch-link")}</div>
          <div class="ps-batch-row ps-batch-wrap ps-batch-source-actions">
            ${button("choose","添加文件…")}${button("folder","文件夹…")}${button("docs","已打开的文档")}
          </div>
          <input hidden type="file" multiple accept="image/*,.psd,.psb" id="ps-batch-input">
          <input hidden type="file" multiple webkitdirectory id="ps-batch-directory">
          <div class="ps-batch-row ps-batch-space ps-batch-wrap">
            ${check("recursive","包含所有子文件夹",true)}
            ${button("remove","移除当前项","ps-batch-link")}
          </div>
          <select id="ps-batch-files" size="5" translate="no" aria-label="${translate("待处理的文件")}"></select>
          <div class="ps-batch-row ps-batch-space">
            <b>预览</b>${check("before","查看原图")}
          </div>
          <div class="ps-batch-preview">
            <canvas hidden id="ps-batch-canvas"></canvas><span id="ps-batch-hint"></span>
            <button type="button" id="ps-batch-drop">
              <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
                <path d="M15 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7M3 17l5-5 4 4 3-3 6 6M20 2v6m-3-3h6"/><circle cx="11.5" cy="9" r="1.5"/>
              </svg>
              <span>选择文件或将图像拖到这里</span>
            </button>
          </div>
          <small id="ps-batch-dimensions"></small>
        </section>
        <section id="ps-batch-actions" class="ps-batch-section">
          <div class="ps-batch-title"><i>2</i><span>动作</span><small id="ps-batch-step-count" class="ps-batch-grow"></small>
            ${button("reset","清空步骤","ps-batch-link")}
          </div>
          <div class="ps-batch-row">
            <select id="ps-batch-action" aria-label="选择动作"></select>
            ${button("delete","删除动作","danger")}
          </div>
          <div class="ps-batch-row">
            <input type="text" id="ps-batch-name" maxlength="64" placeholder="动作名称" aria-label="动作名称">
            ${button("save","保存动作")}
          </div>
          <div class="ps-batch-rule"></div>
          <div class="ps-batch-row">
            <select id="ps-batch-kind" aria-label="选择步骤">
              ${group("图像与调整",personal)}${group("滤镜",api.filters||{})}
            </select>
            ${button("add","添加步骤")}
          </div>
          <div id="ps-batch-steps" class="ps-batch-stack"></div>
        </section>
        <section id="ps-batch-output" class="ps-batch-section">
          <div class="ps-batch-title"><i>3</i><span>输出</span></div>
          <select id="ps-batch-destination" aria-label="目标">
            <option value="zip">下载 ZIP 压缩包</option>
            ${typeof window.showDirectoryPicker==="function"?opt("folder","选择文件夹并新建子文件夹…"):""}
          </select>
          ${check("paths","保留源文件夹结构",true)}
          <div class="ps-batch-rule"></div>
          <div class="ps-batch-row ps-batch-wrap"><b>文件类型</b><small>可多选，按格式分目录</small></div>
          <div class="ps-batch-formats">
            ${Object.entries(formats).map(([key,label])=>check("format-"+key,label,key===(processor?"jpg":"png"))).join("")}
          </div>
          ${quality("jpg","JPEG 品质",0,12,10)}
          ${quality("webp","WebP 品质",1,100,90)}
          <label class="ps-batch-field" id="ps-batch-matte-row"><span>JPEG 背景色</span><input id="ps-batch-matte" type="color" value="#ffffff"></label>
          <small id="ps-batch-raster">PSD 仅含合成图，TIFF 不压缩。</small>
          <div class="ps-batch-rule"></div>
          <label for="ps-batch-pattern"><b>文件命名</b></label>
          <div class="ps-batch-row">
            <input id="ps-batch-pattern" type="text" value="{name}_{n}" placeholder="{name}" maxlength="180">
            <select id="ps-batch-token" aria-label="插入变量" style="width:40%;flex:none">
              <option value="">插入变量</option>
              <option value="name">文档名</option><option value="n">序列号</option>
              <option value="letter">序列字母</option><option value="date">日期</option>
              <option value="folder">源文件夹</option><option value="w">宽度</option><option value="h">高度</option>
            </select>
          </div>
          <div class="ps-batch-pair">
            <label class="ps-batch-field ps-batch-wide"><span>起始序列号</span><input id="ps-batch-start" type="number" value="1" min="0" max="999999999"></label>
            <label class="ps-batch-field ps-batch-wide"><span>序列号位数</span><input id="ps-batch-digits" type="number" value="3" min="1" max="9"></label>
          </div>
          <div id="ps-batch-example" translate="no"></div>
          <small>扩展名自动添加，重名时追加编号。</small>
          <div class="ps-batch-rule"></div>
          <label class="ps-batch-field"><span>错误处理</span><select id="ps-batch-errors">
            <option value="continue">记录错误并继续</option><option value="stop">出错时暂停</option>
          </select></label>
        </section>
      </div>
      <div class="ps-batch-foot">
        <progress hidden id="ps-batch-progress" value="0" max="1" aria-label="批处理进度"></progress>
        <pre hidden id="ps-batch-log"></pre>
        <div class="ps-batch-row ps-batch-dialog-actions">
          <div id="ps-batch-status" role="status" class="ps-batch-grow"></div>
          ${button("report","错误日志")}${button("download","下载 ZIP")}${button("resume","跳过并继续")}
          ${button("cancel","取消处理","danger")}${button("close","关闭")}${button("run","运行","primary")}
        </div>
      </div>`;
    document.body.append(dlg);
    let sources=[],items=[],steps=[],selected=-1,expanded=-1;
    let busy=false,stop=false,resume=null,lastZip=null,lastLog=null,dimensions=null;
    let stampPreview=0,delay=0,pending=Promise.resolve();
    const status=(message,error=false)=>{
      text($("status"),message);
      $("status").classList.toggle("ps-batch-error",error);
    };
    const initial=()=>status("添加文件或拖入图像即可开始。");
    const hideButtons=(...keys)=>{for(const key of keys)$(key).hidden=true};
    hideButtons("report","download","resume","cancel");
    $("docs").disabled=!docs.length;
    $("folder").hidden=!("webkitdirectory" in $("directory"));
    function readNumber(key,save=false){
      const el=$(key);
      const number=bounded(el.value,+el.min,+el.max,1,+el.defaultValue);
      if(save)el.value=number;
      return number;
    }
    function settings(){
      return {
        date:new Date(),formats:Object.keys(formats).filter(key=>$("format-"+key).checked),
        jpg:readNumber("jpg"),webp:readNumber("webp"),matte:$("matte").value,
        destination:$("destination").value,paths:$("paths").checked,
        start:readNumber("start"),digits:readNumber("digits"),pattern:$("pattern").value.trim(),
        pause:$("errors").value==="stop",steps:steps.map(step=>({...step,p:{...step.p}}))
      };
    }
    function sample(){
      const opts=settings(),item=items[selected]||{name:"Image.png",path:[]};
      const ext=opts.formats[0];
      let example="—";
      if(ext){
        const names=new Map();
        // Earlier images may have different dimensions. Only predict their suffixes
        // when the naming pattern is independent of image size.
        const end=Math.max(0,selected);
        const start=/\{[wh]\}/i.test(opts.pattern)?end:0;
        for(let i=start;i<=end;i++){
          const path=outputPath(items[i]||item,i,opts,ext,...(dimensions||["W","H"]));
          example=reserve(path,names);
        }
      }
      text($("example"),example);
      for(const key of ["jpg","webp"])$(key+"-row").hidden=!opts.formats.includes(key);
      $("matte-row").hidden=!opts.formats.includes("jpg");
      $("raster").hidden=!opts.formats.some(f=>f==="psd"||f==="tif");
      $("run").disabled=!items.length||!ext||busy;
      $("run").title=!ext?"请至少选择一种格式。":"";
    }
    function showHint(message){
      $("canvas").hidden=true;
      text($("hint"),message);$("hint").hidden=false;
      text($("dimensions"),"");
    }
    function preview(){
      const seq=++stampPreview;
      clearTimeout(delay);dimensions=null;
      sample();
      const item=items[selected];
      $("drop").hidden=!!item;
      if(!item){showHint("");return}
      const guard=()=>{if(!dlg.open||seq!==stampPreview||busy)throw canceled};
      const job=settings(),before=$("before").checked,index=selected;
      if(before)job.steps=[];
      delay=setTimeout(()=>{
        pending=pending.then(async()=>{
          let result;
          try{
            guard();
            result=await render(item,index,job,api,true,guard);
            guard();
            const {canvas,w,h,original}=result;
            if(!before&&job.formats[0]==="jpg")matte(canvas,job.matte);
            const view=$("canvas");
            view.width=canvas.width;view.height=canvas.height;view.getContext("2d").drawImage(canvas,0,0);
            view.hidden=false;$("hint").hidden=true;
            if(!before)dimensions=[w,h];
            text($("dimensions"),original.join(" × ")+(before?"":" → "+w+" × "+h)+" px");
            sample();
          }catch(error){if(error!==canceled&&seq===stampPreview)showHint(errorOf(error))}
          finally{release(result?.canvas)}
        });
      },125);
    }

    function refreshSources(focus){
      items=sources.filter(item=>$("recursive").checked||item.path.length<=1);
      selected=items.indexOf(focus);
      if(selected<0&&items.length)selected=0;
      const list=$("files"),nodes=document.createDocumentFragment();
      for(const [i,item] of items.entries()){
        const path=[...item.path,item.name].join("/");
        const option=new Option(path,String(i));option.title=path;nodes.append(option);
      }
      list.replaceChildren(nodes);list.selectedIndex=selected;
      $("remove").disabled=!items.length;
      $("clear").disabled=!sources.length;
      $("before").disabled=!items.length;
      text($("count"),items.length+(sources.length!==items.length?" / "+sources.length:""));
      if(!items.length)initial();
      else{showHint("准备处理…");status("可在列表中切换预览，逐张处理原图副本。")}
      preview();
    }
    function addFiles(files){
      const added=[];
      for(const {file,path} of files){
        if(!file||!(/^image\//.test(file.type)||/\.(png|jpe?g|jfif|bmp|gif|webp|avif|ico|svg|tiff?|heic|ps[db])$/i.test(file.name)))continue;
        added.push({file,name:file.name,path:path||file.webkitRelativePath.split("/").slice(0,-1)});
      }
      if(busy||!dlg.open)return;
      sources=sources.concat(added);
      refreshSources(added[0]||items[selected]);
      if(files.length>added.length)status(`已跳过 ${files.length-added.length} 个非图像文件`);
    }
    $("drop").onclick=$("choose").onclick=()=>$("input").click();
    $("folder").onclick=()=>$("directory").click();
    $("docs").onclick=()=>{
      const current=new Set(sources.map(item=>item.doc));
      for(const doc of docs)if(!current.has(doc))sources.push({doc,name:doc.name,path:[]});
      refreshSources(sources.find(item=>item.doc&&item.doc.id===api.activeId)||sources.find(item=>item.doc));
    };
    for(const key of ["input","directory"])$(key).onchange=e=>{
      const files=Array.from(e.target.files,file=>({file}));
      if(key==="directory")files.sort((a,b)=>a.file.webkitRelativePath.localeCompare(b.file.webkitRelativePath,undefined,{numeric:true}));
      if(files.length)addFiles(files);
      e.target.value="";
    };
    $("files").onchange=e=>{selected=e.target.selectedIndex;showHint("准备处理…");preview()};
    $("recursive").onchange=()=>refreshSources(items[selected]);
    $("remove").onclick=()=>{
      const current=items[selected],next=items[selected+1]||items[selected-1];
      sources=sources.filter(item=>item!==current);refreshSources(next);
    };
    $("clear").onclick=()=>{sources=[];refreshSources()};
    $("before").onchange=preview;
    dlg.onpaste=e=>{
      e.stopPropagation();
      if(busy||e.target.closest("input,textarea"))return;
      const files=Array.from(e.clipboardData?.files||[],file=>({file}));
      if(files.length){e.preventDefault();addFiles(files)}
    };
    dlg.ondragover=e=>{
      e.preventDefault();
      if(!busy)dlg.classList.add("ps-batch-drag");
    };
    dlg.ondragleave=e=>{if(!dlg.contains(e.relatedTarget))dlg.classList.remove("ps-batch-drag")};
    dlg.ondrop=async e=>{
      e.preventDefault();e.stopPropagation();dlg.classList.remove("ps-batch-drag");
      if(busy)return;
      const entries=Array.from(e.dataTransfer.items||[],item=>item.webkitGetAsEntry?.()).filter(Boolean);
      if(!entries.some(entry=>entry.isDirectory)){
        addFiles(Array.from(e.dataTransfer.files,file=>({file})));return;
      }
      const found=[];
      async function walk(entry,path){
        if(!dlg.open||busy)return;
        if(entry.isFile){
          const file=await new Promise((ok,no)=>entry.file(ok,no));
          found.push({file,path});
        }else{
          const reader=entry.createReader();
          while(true){
            const group=await new Promise((ok,no)=>reader.readEntries(ok,no));
            if(!group.length)break;
            for(const child of group)await walk(child,[...path,entry.name]);
          }
        }
      }
      try{for(const entry of entries)await walk(entry,[]);addFiles(found)}
      catch(error){status(errorOf(error),true)}
    };

    function saveList(next,index){
      try{catalog.save(next)}
      catch{status("无法保存到浏览器，请检查本地存储权限和空间。",true);return false}
      api.onActionChanged?.(index);return true;
    }
    function listActions(index){
      const select=$("action");
      select.replaceChildren();
      for(const [i,act] of catalog.entries().entries()){
        const node=new Option(act.name,String(i));
        if(i>=builtin.length)node.translate=false;
        select.add(node);
      }
      select.add(new Option("自定","custom"));
      select.lastElementChild.disabled=true;
      select.value=String(index);$("delete").disabled=!(index>=builtin.length);
    }
    function loadAction(index){
      const action=catalog.load(index);
      steps=action.steps;expanded=steps.length-1;
      $("name").value=index>=builtin.length?action.name:"";
      listActions(index);showSteps();
    }
    function dirty(){
      $("action").value="custom";$("delete").disabled=true;
      text($("step-count"),steps.filter(s=>s.enabled).length+" / "+steps.length);
    }
    $("action").onchange=e=>loadAction(+e.target.value);
    $("save").onclick=()=>{
      const name=$("name").value.trim();
      if(!name){$("name").focus();status("请输入动作名称。",true);return}
      const next=catalog.saved.slice(),existing=next.findIndex(a=>a.name===name);
      if(existing!==-1&&!window.confirm(translate("已有同名动作，是否替换？")))return;
      const i=existing<0?next.length:existing;
      next[i]={name,steps:steps.map(restore)};
      if(saveList(next,builtin.length+i)){listActions(builtin.length+i);status("动作已保存在此浏览器。")}
    };
    $("name").onkeydown=e=>{if(e.key==="Enter"&&!e.isComposing){e.preventDefault();$("save").click()}};
    $("delete").onclick=()=>{
      const index=+$("action").value-builtin.length;
      if(!catalog.saved[index]||!window.confirm(translate("删除此浏览器中保存的动作？")))return;
      if(saveList(catalog.saved.filter((_,i)=>i!==index),0)){loadAction(0);status("已删除动作。")}
    };
    $("reset").onclick=()=>{steps=[];expanded=-1;dirty();showSteps()};
    $("add").onclick=()=>{
      steps.push(stepFor($("kind").value,{},true,Math.floor(Math.random()*1000000)+1));
      expanded=steps.length-1;dirty();showSteps(true);
    };
    function field(step,def){
      const [key,label,min,max,increment,unit,,choices]=def,{p,kind}=step;
      const prefix=kind==="reduceNoise"&&/^[rgb](Strength|Preserve)$/.test(key)?key[0].toUpperCase()+" ":"";
      const attr=`data-param="${key}"`;
      const suffix=kind==="crop"&&key!=="mode"&&key!=="anchor"&&p.mode?" px":unit;
      const caption=`<span>${prefix?`<small>${prefix}</small>`:""}<span>${esc(label)}</span><small>${esc(suffix)}</small></span>`;
      let control;
      if(Array.isArray(choices)){
        control=`<select ${attr}>${choices.map((v,i)=>`<option value="${i}" ${i===p[key]?"selected":""}>${esc(v)}</option>`).join("")}</select>`;
      }else if(choices==="color"||choices==="text"){
        control=`<input type="${choices}" ${attr} value="${esc(p[key])}" maxlength="180">`;
      }else{
        control=`<input type="number" ${attr} min="${min}" max="${max}" step="${increment}" value="${p[key]}">`;
      }
      return `<label class="ps-batch-field ${choices==="text"?"ps-batch-wide":""}">${caption}${control}</label>`;
    }
    function showSteps(focus=false,renderPreview=true){
      text($("step-count"),steps.filter(s=>s.enabled).length+" / "+steps.length);
      $("reset").disabled=!steps.length;
      const icon=(op,title,symbol,disabled=false)=>`<button type="button" class="ps-btn ps-batch-icon" data-op="${op}" title="${title}" aria-label="${title}" ${disabled?"disabled":""}>${symbol}</button>`;
      $("steps").innerHTML=steps.map((step,i)=>{
        const def=defs[step.kind],visible=i===expanded&&def.fields.length>0;
        const fields=visible?def.fields.filter(([key])=>isRelevant(step.kind,step.p,key)).map(f=>field(step,f)).join(""):"";
        return `<div class="ps-batch-step" data-index="${i}" data-kind="${step.kind}">
          <div class="ps-batch-step-head">
            <input type="checkbox" data-op="enable" aria-label="启用步骤" ${step.enabled?"checked":""}>
            <button type="button" data-op="toggle" title="${esc(def.name)}" aria-expanded="${visible}" aria-disabled="${!def.fields.length}"><small>${i+1}</small><span>${esc(def.name)}</span></button>
            ${icon("up","上移步骤","↑",i===0)}${icon("down","下移步骤","↓",i===steps.length-1)}${icon("remove","删除步骤","×")}
          </div>
          ${visible?`<div class="ps-batch-fields">${fields}${step.kind==="watermark"?"<small>可使用 {name}、{n} 和 {date}。</small>":""}</div>`:""}
        </div>`;
      }).join("")||'<div class="ps-batch-empty">可直接转换格式，也可添加动作步骤。</div>';
      if(focus){
        const rows=all(".ps-batch-step");
        rows[expanded]?.querySelector(".ps-batch-step-head")?.scrollIntoView({block:"nearest"});
      }
      if(renderPreview)preview();
    }

    $("steps").onclick=e=>{
      const btn=e.target.closest("button[data-op]");
      if(!btn)return;
      const i=+btn.closest("[data-index]").dataset.index,op=btn.dataset.op;
      if(op==="toggle"){
        if(!defs[steps[i].kind].fields.length)return;
        expanded=expanded===i?-1:i;showSteps(true,false);return;
      }
      if(op==="remove"){
        steps.splice(i,1);
        if(i===expanded)expanded=Math.min(i,steps.length-1);
        else if(i<expanded)expanded--;
      }else{
        const j=i+(op==="up"?-1:1);
        if(!steps[j])return;
        [steps[i],steps[j]]=[steps[j],steps[i]];
        expanded=j;
      }
      dirty();showSteps(true);
    };
    $("steps").oninput=e=>{
      const el=e.target,row=el.closest("[data-index]"),step=steps[row.dataset.index],key=el.dataset.param;
      if(el.dataset.op==="enable")step.enabled=el.checked;
      else if(key){
        const def=defs[step.kind].fields.find(f=>f[0]===key);
        const value=el.value;
        if(el.type==="number"&&value==="")return;
        step.p[key]=["color","text"].includes(el.type)?value:bounded(value,def[2],def[3],def[4],def[6]);
      }
      dirty();preview();
    };
    $("steps").onchange=e=>{
      const el=e.target,key=el.dataset.param;
      if(!key)return;
      const step=steps[el.closest("[data-index]").dataset.index];
      if(el.type==="number")el.value=step.p[key];
      if(el.tagName==="SELECT"&&["mode","relative","advanced","remove"].includes(key)){
        if(step.kind==="crop"&&key==="mode"){
          if(step.p.mode&&step.p.width===1&&step.p.height===1)step.p.width=step.p.height=512;
          else if(!step.p.mode&&step.p.width===512&&step.p.height===512)step.p.width=step.p.height=1;
        }
        showSteps();
        $("steps").querySelector('[data-param="'+key+'"]')?.focus({preventScroll:true});
      }
    };
    for(const key of ["jpg","webp"]){
      $(key+"-range").oninput=e=>{$(key).value=e.target.value};
      $(key).oninput=()=>{$(key+"-range").value=readNumber(key)};
    }
    for(const key of ["start","digits","jpg","webp"])$(key).onchange=()=>{readNumber(key,true);sample()};
    $("output").oninput=e=>{
      if(e.target.id==="ps-batch-token")return;
      if(e.target.type==="checkbox"||e.target.id==="ps-batch-matte")preview();
      else if(["ps-batch-start","ps-batch-digits"].includes(e.target.id)&&steps.some(s=>s.kind==="watermark"))preview();
      else sample();
    };
    $("token").onchange=e=>{
      if(!e.target.value)return;
      const el=$("pattern");
      el.setRangeText("{"+e.target.value+"}",el.selectionStart,el.selectionEnd,"end");
      e.target.value="";el.focus();sample();
    };
    const areas=["source","actions","output"];
    function showArea(index){
      for(const [i,area] of areas.entries())$("go-"+area).setAttribute("aria-pressed",String(i===index));
    }
    for(const [i,id] of areas.entries())$("go-"+id).onclick=()=>{
      $(id).scrollIntoView({block:"start"});showArea(i);
    };
    $("main").onscroll=()=>{
      const top=$("main").getBoundingClientRect().top;
      const target=areas.findLastIndex(id=>$(id).getBoundingClientRect().top<=top+48);
      showArea($("main").scrollHeight-$("main").scrollTop-$("main").clientHeight<2?2:Math.max(0,target));
    };
    function running(value){
      busy=value;$("main").inert=value;$("nav").inert=value;
      $("run").hidden=$("close").hidden=value;$("x").disabled=value;
      $("progress").hidden=$("cancel").hidden=!value;
      $("cancel").disabled=false;
      if(value){
        ++stampPreview;clearTimeout(delay);
        $("progress").max=items.length;$("progress").value=0;
        $("cancel").focus({preventScroll:true});
      }else sample();
    }
    function cancel(){
      if(!busy||stop)return;
      stop=true;$("cancel").disabled=true;status("正在停止…");
      if(resume)resume();
    }
    $("cancel").onclick=cancel;
    $("resume").onclick=()=>resume?.();
    $("report").onclick=()=>{if(lastLog)download(lastLog.blob,lastLog.name)};
    $("download").onclick=()=>{if(lastZip)download(lastZip.blob,lastZip.name)};
    $("close").onclick=$("x").onclick=()=>dlg.close();
    dlg.oncancel=e=>{if(busy){e.preventDefault();cancel()}};
    dlg.onclose=()=>{
      cancel();++stampPreview;clearTimeout(delay);
      lastZip=lastLog=null;release($("canvas"));dlg.remove();
    };
    $("run").onclick=async()=>{
      if(busy||!items.length)return;
      const job=settings(),base="PS-"+stamp(job.date),files=items.slice();
      if(!job.formats.length){status("请至少选择一种格式。",true);return}
      if(steps.some(s=>s.enabled&&s.kind==="watermark"&&!s.p.text.trim())){
        status("请填写水印文字",true);return;
      }
      stop=false;running(true);
      const guard=()=>{if(stop||!dlg.open)throw canceled};
      const errors=[],used=new Map(),zip=job.destination==="zip"?archive(job.date):null;
      let root=null,count=0,failed=0,started=false;
      const log=(name,error)=>{
        const msg=translate(errorOf(error));
        errors.push(name+" — "+msg);
        text($("log"),errors.slice(-4).join("\n"));$("log").hidden=false;
        $("log").scrollTop=$("log").scrollHeight;
      };
      const problem=async(name,error)=>{
        if(error===canceled)throw error;
        log(name,error);
        if(job.pause){
          guard();status("处理已暂停，请查看错误信息。",true);
          $("resume").hidden=false;
          await new Promise(resolve=>{resume=resolve});
          resume=null;$("resume").hidden=true;guard();
        }
      };
      try{
        if(!zip){
          const dir=await window.showDirectoryPicker({mode:"readwrite"});
          guard();root=await createOutput(dir,base);
        }
        started=true;lastZip=lastLog=null;
        hideButtons("download","report","log");
        status("准备处理…");
        await pending;guard();
        // Only one source is decoded at a time. JPEG is last because it adds a background.
        const order=[...job.formats.filter(f=>f!=="jpg"),...job.formats.filter(f=>f==="jpg")];
        for(const [i,item] of files.entries()){
          guard();
          const path=[...item.path,item.name].join("/");
          status((i+1)+" / "+files.length+"  ·  "+item.name);
          let result,hadError=false;
          try{
            await tick();guard();
            result=await render(item,i,job,api,false,guard);
            for(const format of order){
              guard();
              try{
                const filename=reserve(outputPath(item,i,job,format,result.w,result.h),used);
                const blob=await encode(result.canvas,format,job,guard);guard();
                if(zip)await zip.add(filename,blob,guard);
                else{
                  const stream=await writeOutput(root,filename,guard);
                  try{await stream.write(blob);await stream.close()}
                  catch(error){try{await stream.abort()}catch{}throw error}
                }
                count++;
              }catch(error){hadError=true;await problem(path+" ("+formats[format]+")",error)}
            }
          }catch(error){hadError=true;await problem(path,error)}
          finally{release(result?.canvas)}
          if(hadError)failed++;
          $("progress").value=i+1;
        }
      }catch(error){
        if(error!==canceled&&!(error.name==="AbortError"&&!started))log(base,error);
        else stop=true;
      }finally{
        try{
          if(errors.length){
            lastLog={blob:new Blob(["\ufeff",errors.join("\r\n")],{type:"text/plain;charset=utf-8"}),name:base+"-errors.txt"};
            $("report").hidden=false;
          }
          if(zip&&count){
            lastZip={blob:zip.finish(),name:base+".zip"};
            $("download").hidden=false;
            if(!stop)download(lastZip.blob,lastZip.name);
          }
          if(stop)status(`已取消，已输出 ${count} 个文件`);
          else if(errors.length)status(`已输出 ${count} 个文件，${failed||errors.length} 项出错`,true);
          else if(root)status(`已输出 ${count} 个文件到 ${root.name}`);
          else status(`已输出 ${count} 个文件，可重新下载 ZIP`);
        }catch(error){status(errorOf(error),true)}
        finally{
          resume=null;$("resume").hidden=true;running(false);
          if(dlg.open&&$("canvas").hidden)preview();
        }
      }
    };
    const seed=api.actionSeed;
    if(seed){
      const doc=docs.find(d=>d.id===api.activeId);
      if(doc)sources.push({doc,name:doc.name,path:[]});
    }
    dlg.showModal();showArea(0);refreshSources();loadAction(seed?.index??(processor?0:1));
    if(seed){
      if(seed.changed){steps=seed.steps.map(restore);expanded=steps.length-1;dirty();showSteps()}
      if(seed.create){$("reset").click();$("name").value=""}
      $("go-actions").click();
      $(seed.create?"name":"action").focus({preventScroll:true});
    }else $("choose").focus({preventScroll:true});
  }
  createPsStudioArchive=archive;
  document.addEventListener("ps:batch",e=>open(e.detail||{}));
})();
