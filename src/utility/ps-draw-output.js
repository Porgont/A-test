/* Export from the drawing workspace. All canvases stay in this tab.
   Static formats use document pixels. A movie uses a bounded, even-sized
   capture canvas to accommodate hardware encoders on tablets. */
function createPsDrawOutput(api){
  const make=(w,h)=>{const c=document.createElement("canvas");c.width=w;c.height=h;return c};
  const dispose=c=>{if(c)c.width=c.height=1};
  const safe=s=>String(s||"Drawing").replace(/[<>:"/\\|?*\x00-\x1f]/g,"_").trim().slice(0,100)||"Drawing";
  const encode=(c,type="image/png",quality=.96)=>new Promise((ok,no)=>c.toBlob(blob=>blob&&blob.type===type?ok(blob):no(Error("浏览器无法编码此图像")),type,quality));
  const download=(blob,name)=>{
    const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=name;
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
  };
  const white=c=>{
    const out=make(c.width,c.height),ctx=out.getContext("2d");
    ctx.fillStyle="#fff";ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(c,0,0);return out;
  };
  function tiff(c){
    const w=c.width,h=c.height,bytes=w*h*4,entries=14,offset=8+2+entries*12+4;
    const header=new DataView(new ArrayBuffer(offset+24)),le=true;
    const u16=(p,v)=>header.setUint16(p,v,le),u32=(p,v)=>header.setUint32(p,v,le);
    u16(0,0x4949);u16(2,42);u32(4,8);u16(8,entries);
    let i=10;
    const tag=(key,val,type=3,count=1)=>{
      u16(i,key);u16(i+2,type);u32(i+4,count);u32(i+8,val);i+=12;
    };
    tag(256,w,4);tag(257,h,4);tag(258,offset,3,4);tag(259,1);tag(262,2);tag(273,offset+24,4);
    tag(277,4);tag(278,h,4);tag(279,bytes,4);tag(282,offset+8,5);tag(283,offset+16,5);
    tag(284,1);tag(296,2);tag(338,2); // chunky, inches, straight alpha
    for(let j=0;j<4;j++)u16(offset+j*2,8);
    u32(offset+8,72);u32(offset+12,1);u32(offset+16,72);u32(offset+20,1);
    return new Blob([header,c.getContext("2d").getImageData(0,0,w,h).data],{type:"image/tiff"});
  }
  function pdf(count){
    const chunks=[],offsets=[0];let size=0;
    function write(s){chunks.push(s);size+=typeof s==="string"?s.length:s.size}
    function obj(n,s){offsets[n]=size;write(n+" 0 obj\n"+s+"\nendobj\n")}
    write("%PDF-1.4\n");obj(1,"<< /Type /Catalog /Pages 2 0 R >>");
    obj(2,"<< /Type /Pages /Count "+count+" /Kids ["+Array.from({length:count},(_,i)=>3+i*3+" 0 R").join(" ")+"] >>");
    return {
      async add(c,i){
        const n=3+i*3,w=c.width,h=c.height,fit=Math.min(1,14400/Math.max(w,h)),pw=+(fit*w).toFixed(3),ph=+(fit*h).toFixed(3);
        const opaque=white(c),blob=await encode(opaque,"image/jpeg",.985);dispose(opaque);
        const stream="q\n"+pw+" 0 0 "+ph+" 0 0 cm\n/Im Do\nQ\n";
        obj(n,"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 "+pw+" "+ph+"] /Resources << /XObject << /Im "+(n+2)+" 0 R >> >> /Contents "+(n+1)+" 0 R >>");
        obj(n+1,"<< /Length "+stream.length+" >>\nstream\n"+stream+"endstream");
        offsets[n+2]=size;
        write((n+2)+" 0 obj\n<< /Type /XObject /Subtype /Image /Width "+w+" /Height "+h+" /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length "+blob.size+" >>\nstream\n");
        write(blob);write("\nendstream\nendobj\n");
      },
      finish(){
        const xref=size;
        write("xref\n0 "+offsets.length+"\n0000000000 65535 f \n");
        for(const n of offsets.slice(1))write(String(n).padStart(10,"0")+" 00000 n \n");
        write("trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n");
        return new Blob(chunks,{type:"application/pdf"});
      }
    };
  }
  function apng(count,fps){
    const chunks=[],codes=new Uint32Array(256);
    let seq=0,width=0,height=0;
    for(let i=0;i<256;i++){let c=i;for(let j=0;j<8;j++)c=(c&1?0xedb88320:0)^(c>>>1);codes[i]=c}
    const be=n=>new Uint8Array([n>>>24,n>>>16,n>>>8,n]);
    function push(type,...parts){
      const code=Uint8Array.from(type,c=>c.charCodeAt(0));
      let crc=0xffffffff,len=0;
      for(const part of [code,...parts]){
        len+=part.length;
        for(let i=0;i<part.length;i++)crc=codes[(crc^part[i])&255]^(crc>>>8);
      }
      chunks.push(be(len-4),code,...parts,be(crc^0xffffffff));
    }
    return {
      async add(c,i){
        const bytes=new Uint8Array(await (await encode(c)).arrayBuffer()),view=new DataView(bytes.buffer);
        if(!i){
          width=c.width;height=c.height;chunks.push(bytes.subarray(0,33));push("acTL",be(count),be(0));
        }
        if(width!==c.width||height!==c.height||bytes[24]!==8||bytes[25]!==6)throw Error("此浏览器不能编码 RGBA 动画 PNG");
        push("fcTL",be(seq++),be(width),be(height),be(0),be(0),new Uint8Array([0,1,0,fps,0,0]));
        for(let p=33;p+12<=bytes.length;){
          const len=view.getUint32(p);
          if(view.getUint32(p+4)===0x49444154){
            const data=bytes.subarray(p+8,p+8+len);
            if(i)push("fdAT",be(seq++),data);else push("IDAT",data);
          }
          p+=len+12;
        }
      },
      finish(){push("IEND");return new Blob(chunks,{type:"image/png"})}
    };
  }
  // GIF reserves index 0 for transparency. Preserve every flat color for
  // line art and use weighted median cuts for frames with over 255 colors.
  function paletteFor(data){
    const palette=new Uint8Array(768),exact=new Map();
    const rgb=p=>data[p]<<16|data[p+1]<<8|data[p+2];
    for(let p=0;p<data.length;p+=4){
      if(data[p+3]<128)continue;
      const v=rgb(p);
      if(exact.has(v))continue;
      if(exact.size===255){exact.clear();break}
      const id=exact.size+1;exact.set(v,id);
      palette[id*3]=v>>16;palette[id*3+1]=v>>8;palette[id*3+2]=v;
    }
    if(exact.size)return {palette,color:p=>exact.get(rgb(p))};
    const bins=new Array(32768),entries=[],idx=new Uint8Array(32768);
    const key=p=>(data[p]>>3)<<10|(data[p+1]>>3)<<5|(data[p+2]>>3);
    for(let p=0;p<data.length;p+=4){
      if(data[p+3]<128)continue;
      const k=key(p);
      if(!bins[k]){bins[k]={k,n:0,v:[0,0,0]};entries.push(bins[k])}
      const b=bins[k];b.n++;
      for(let i=0;i<3;i++)b.v[i]+=data[p+i];
    }
    for(const b of entries)for(let i=0;i<3;i++)b.v[i]/=b.n;
    function box(group){
      const lo=[255,255,255],hi=[0,0,0];let size=0;
      for(const b of group){
        size+=b.n;
        for(let i=0;i<3;i++){lo[i]=Math.min(lo[i],b.v[i]);hi[i]=Math.max(hi[i],b.v[i])}
      }
      const span=hi.map((v,i)=>(v-lo[i])*[.9,1,.8][i]),width=Math.max(...span);
      return {group,size,key:span.indexOf(width),score:group.length<=1?0:width*Math.sqrt(size)};
    }
    const boxes=entries.length?[box(entries)]:[];
    while(boxes.length&&boxes.length<255){
      let at=0;
      for(let i=1;i<boxes.length;i++)if(boxes[i].score>boxes[at].score)at=i;
      const {group,size,key,score}=boxes[at];if(!score)break;
      group.sort((a,b)=>a.v[key]-b.v[key]);
      let n=0,cut=0;
      while(cut<group.length-1&&n<size/2)n+=group[cut++].n;
      boxes[at]=box(group.slice(0,cut));boxes.push(box(group.slice(cut)));
    }
    boxes.forEach(({group,size},i)=>{
      const avg=[0,0,0];
      for(const b of group){
        idx[b.k]=i+1;
        for(let j=0;j<3;j++)avg[j]+=b.v[j]*b.n;
      }
      for(let j=0;j<3;j++)palette[(i+1)*3+j]=Math.round(avg[j]/size);
    });
    return {palette,color:p=>idx[key(p)]};
  }
  function gif(fps){
    const chunks=[],delay=Math.max(2,Math.round(100/fps)),u16=n=>[n&255,n>>8];
    let size=null;
    const push=arr=>chunks.push(new Uint8Array(arr));
    return {
      add(c,i){
        size??=[c.width,c.height];
        const [w,h]=size;
        let src=c;
        if(w!==c.width||h!==c.height){src=make(w,h);letterbox(src,c)}
        const data=src.getContext("2d").getImageData(0,0,w,h).data;
        if(src!==c)dispose(src);
        const {palette,color}=paletteFor(data);
        if(!i){
          chunks.push("GIF89a");push([...u16(w),...u16(h),247,0,0]);
          chunks.push(palette);push([33,255,11]);chunks.push("NETSCAPE2.0");push([3,1,0,0,0]);
        }
        push([33,249,4,9,...u16(delay),0,0,44,0,0,0,0,...u16(w),...u16(h),i?135:0]);
        if(i)chunks.push(palette);
        push([8]);
        const dict=new Map();
        // GIF LZW writes least significant bits first, in 255-byte blocks.
        let at=0,out=new Uint8Array(65536),bits=0,buf=0,next=258,codeSize=9;
        function byte(v){if(at===out.length){chunks.push(out);at=0;out=new Uint8Array(65536)}out[at++]=v}
        const block=new Uint8Array(255);let length=0;
        function flush(){if(!length)return;byte(length);for(let j=0;j<length;j++)byte(block[j]);length=0}
        function code(n){
          buf|=n<<bits;bits+=codeSize;
          while(bits>=8){block[length++]=buf&255;if(length===255)flush();buf>>>=8;bits-=8}
          if(next===(1<<codeSize)&&codeSize<12)codeSize++;
        }
        let prefix=-1;code(256);
        for(let p=0;p<data.length;p+=4){
          const symbol=data[p+3]<128?0:color(p);
          if(prefix<0){prefix=symbol;continue}
          const key=prefix*256+symbol,v=dict.get(key);
          if(v!==undefined){prefix=v;continue}
          code(prefix);
          if(next<4096)dict.set(key,next++);
          else{code(256);dict.clear();next=258;codeSize=9}
          prefix=symbol;
        }
        if(prefix>=0)code(prefix);
        code(257);if(bits)block[length++]=buf&255;flush();byte(0);
        chunks.push(out.slice(0,at));
      },
      finish(){push([59]);return new Blob(chunks,{type:"image/gif"})}
    };
  }
  const formats={
    mp4:["video/mp4;codecs=avc1.420028","video/mp4;codecs=avc1.42E01E","video/mp4;codecs=avc1"],
    hevc:["video/mp4;codecs=hvc1.1.6.L120.90","video/mp4;codecs=hev1.1.6.L120.90","video/mp4;codecs=hvc1","video/mp4;codecs=hev1"],
    webm:["video/webm;codecs=vp8","video/webm"]
  };
  function codec(k){
    if(!globalThis.MediaRecorder?.isTypeSupported||!HTMLCanvasElement.prototype.captureStream)return "";
    return formats[k]?.find(m=>{try{return MediaRecorder.isTypeSupported(m)}catch{return false}})||"";
  }
  const sleep=ms=>new Promise(ok=>setTimeout(ok,ms));
  function letterbox(c,src){
    const ctx=c.getContext("2d"),scale=Math.min(c.width/src.width,c.height/src.height);
    const w=src.width*scale,h=src.height*scale;
    ctx.fillStyle="#fff";ctx.fillRect(0,0,c.width,c.height);
    ctx.drawImage(src,(c.width-w)/2,(c.height-h)/2,w,h);
  }
  async function video(k,fps,read,count,guard){
    const mimeType=codec(k);
    if(!mimeType)throw Error("当前浏览器不支持此视频格式");
    const first=await read(0),scale=Math.min(1,1920/Math.max(first.width,first.height));
    const even=n=>Math.max(2,2*Math.round(n*scale/2));
    const c=make(even(first.width),even(first.height)),ctx=c.getContext("2d",{alpha:false});
    let stream;
    try{
      guard(0);letterbox(c,first);dispose(first);
      stream=c.captureStream(30);
      const track=stream.getVideoTracks()[0],interval=1000/fps;
      const repeat=()=>{ctx.drawImage(c,0,0);track.requestFrame?.()};
      // A cold encoder may need several frames before it starts. Keep the
      // first frame available and discard a slow warm-up once, so startup
      // latency does not lengthen short movies or consume their first frames.
      for(let pass=0;pass<2;pass++){
        const writer=new MediaRecorder(stream,{mimeType,videoBitsPerSecond:7000000}),chunks=[];
        let ready=false,finished=false,failed=false;
        const start=new Promise(ok=>{writer.onstart=()=>{ready=true;ok()}});
        const done=new Promise(ok=>{
          writer.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
          writer.onstop=()=>{finished=true;ok()};
          writer.onerror=()=>{failed=true;ok()};
        });
        const check=i=>{
          guard(i);
          if(failed||finished||track.readyState==="ended")throw Error("视频编码失败");
        };
        try{
          const began=performance.now();
          writer.start();
          do{
            repeat();
            await Promise.race([start,done,sleep(100)]);check(0);
            if(performance.now()-began>5000)throw Error("视频编码失败");
          }while(!ready);
          const warmup=!pass&&performance.now()-began>interval;
          if(!warmup){
            await sleep(interval);
            for(let i=1;i<count;i++){
              check(i);
              const item=await read(i);
              try{letterbox(c,item)}finally{dispose(item)}
              track.requestFrame?.();
              await sleep(interval);
            }
            // Supply a final timestamp even for a two-frame video.
            repeat();await sleep(55);check(count-1);
          }
          writer.stop();
          const end=performance.now()+5000;
          while(!finished&&!failed&&performance.now()<end){
            await Promise.race([done,sleep(100)]);guard(warmup?0:count-1);
          }
          if(!finished||failed)throw Error("视频编码失败");
          if(warmup)continue;
          if(!chunks.length)throw Error("视频编码失败");
          return new Blob(chunks,{type:mimeType.split(";")[0]});
        }finally{if(writer.state!=="inactive")writer.stop()}
      }
    }finally{stream?.getTracks().forEach(t=>t.stop());dispose(first);dispose(c)}
  }
  async function bitmap(blob){
    if(typeof createImageBitmap==="function")return createImageBitmap(blob);
    const image=new Image(),url=URL.createObjectURL(blob);
    try{image.src=url;await image.decode();return image}finally{URL.revokeObjectURL(url)}
  }
  async function recordedFrame(blob){
    const image=await bitmap(blob),c=make(image.width,image.height);
    c.getContext("2d").drawImage(image,0,0);image.close?.();return c;
  }
  function pages(){
    const rows=api.frames().filter(l=>l.visible);
    return rows.length>1?rows.filter(l=>!l.background):rows;
  }
  async function share(k,fps,recording=[],progress=()=>{}){
    const s=api.state(),rev=api.revision(),base=safe(s.name.replace(/\.[^.]*$/,""));
    if(k==="psd"){await api.psd();return}
    if(k==="project"){download(new Blob([JSON.stringify(api.project())],{type:"application/json"}),base+".pugua-ps.json");return}
    const layerExport=k==="pages"||k==="pngs",anim=!!formats[k]||k==="gif"||k==="apng";
    const rows=layerExport?api.frames().filter(l=>l.visible):anim?pages():[{}];
    const count=recording.length||rows.length;
    if(!count)throw Error("请先显示要导出的图层");
    if(anim&&count<2)throw Error("动画至少需要两帧");
    const guard=(i=0)=>{
      const now=api.state();
      if(now.id!==s.id||api.revision()!==rev||now.width!==s.width||now.height!==s.height)throw Error("画布已更改，请重新导出");
      progress(i,count);
    };
    const read=async i=>recording.length?recordedFrame(recording[i]):api.frame(rows[i].id,anim);
    let file,ext=k;
    // Cap the total output kept in memory. Process a single layer at a time.
    const batch=k==="pngs"?createPsStudioArchive(new Date()):k==="pages"||k==="pdf"?pdf(count):k==="gif"?gif(fps):k==="apng"?apng(count,fps):null;
    if(formats[k]){
      file=await video(k,fps,read,count,guard);ext=k==="webm"?"webm":"mp4";
    }else{
      const bytes=recording.length?recording.reduce((t,b)=>t+b.size,0)*10:s.width*s.height*count*4;
      if(bytes>1500*1024*1024)throw Error("画布过大，请缩小尺寸或减少图层");
      for(let i=0;i<count;i++){
        guard(i);await sleep(0);guard(i);
        const owned=layerExport||anim,src=owned?await read(i):api.canvas();
        try{
          if(k==="pngs"){
            await batch.add(String(i+1).padStart(3,"0")+"-"+safe(rows[i].name)+".png",await encode(src),()=>guard(i));
          }else if(batch)await batch.add(src,i);
          else if(k==="tiff")file=tiff(src);
          else if(k==="jpg"){
            const opaque=white(src);
            try{file=await encode(opaque,"image/jpeg")}finally{dispose(opaque)}
          }else if(k==="png")file=await encode(src);
          else throw Error("不支持的导出类型");
        }finally{if(owned)dispose(src)}
      }
      if(batch){file=batch.finish();ext=({pngs:"zip",pages:"pdf",apng:"png"})[k]||k}
    }
    guard(count);
    download(file,base+(recording.length?"-timelapse":layerExport?"-layers":anim?"-animation":"")+"."+ext);
  }
  return {make,dispose,encode,share,download,codec,pages,bitmap};
}
