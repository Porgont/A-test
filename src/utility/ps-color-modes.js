// Native output channels are generated in strips. The editor's compositing
// surface remains sRGB Canvas 2D. Intact 16-bit PNG, PSD and PSB samples bypass that proxy.
function createPsColorModes(){
  const spaces={rgb:"RGB 颜色",gray:"灰度",bitmap:"位图",cmyk:"CMYK 颜色",indexed:"索引颜色",lab:"Lab 颜色"};
  const labels={rgb:"RGB",gray:"灰度",bitmap:"位图",cmyk:"CMYK",indexed:"索引",lab:"Lab"};
  const depths={rgb:[8,16,32],gray:[8,16,32],bitmap:[1],cmyk:[8,16],indexed:[8],lab:[8,16]};
  const names={rgb:["红","绿","蓝"],gray:["灰度"],bitmap:["位图"],cmyk:["青色","洋红","黄色","黑色"],lab:["明度","a","b"],indexed:["索引"]};
  const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
  const byte=n=>clamp(Math.round(n),0,255);
  const limited=m=>m.space==="indexed"||m.space==="bitmap";
  function normalize(o={}){
    o=o||{};
    const space=Object.hasOwn(spaces,o.space)?o.space:"rgb",list=depths[space];
    const depth=list.includes(+o.depth)?+o.depth:+o.depth>list.at(-1)?list.at(-1):list[0];
    const m={space,depth};
    if(space==="bitmap")m.threshold=byte(o.threshold??128);
    if(space==="indexed"){
      m.colors=clamp(Math.round(+o.colors||256),2,256);
      m.transparent=o.transparent!==false;
      if(Array.isArray(o.palette)){
        const palette=o.palette.slice(0,m.colors-Number(m.transparent)).filter(c=>Array.isArray(c)&&c.length===3&&c.every(Number.isFinite)).map(c=>c.map(byte));
        if(palette.length)m.palette=palette;
      }
    }
    if(limited(m))m.method=["ordered","diffusion"].includes(o.method)?o.method:"none";
    if(depth>8){
      m.exposure=clamp(+o.exposure||0,-8,8);
      if(o.source?.data instanceof Uint16Array)m.source=o.source;
    }
    return m;
  }
  const label=m=>labels[m.space]+"/"+m.depth;
  const nativePng=m=>limited(m)||m.depth===16&&["rgb","gray"].includes(m.space)||m.space==="gray"&&m.depth===8;
  const linear=v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4;
  const srgb=v=>v<=.0031308?v*12.92:1.055*v**(1/2.4)-.055;
  const lin=Float64Array.from({length:256},(_,i)=>linear(i/255));
  const gamma=Uint8Array.from({length:65536},(_,i)=>byte(srgb(i/65535)*255));
  const luma=(r,g,b)=>.2126729*r+.7151522*g+.072175*b;
  // sRGB primaries adapted to D50. L* is 0..100, a* and b* are signed.
  function lab(r,g,b,out){
    const f=v=>v>216/24389?Math.cbrt(v):(24389/27*v+16)/116;
    const x=f((.4360747*r+.3850649*g+.1430804*b)/.96422);
    const y=f(.2225045*r+.7168786*g+.0606169*b);
    const z=f((.0139322*r+.0971045*g+.7141733*b)/.82521);
    out[0]=116*y-16;out[1]=500*(x-y);out[2]=200*(y-z);
  }
  function cmyk(r,g,b,out){
    const m=Math.max(r,g,b);
    out[0]=m?1-r/m:0;out[1]=m?1-g/m:0;out[2]=m?1-b/m:0;out[3]=1-m;
  }
  function components(m,r,g,b,out){
    if(m.space==="cmyk")cmyk(r/255,g/255,b/255,out);
    else if(m.space==="lab"){
      lab(lin[r],lin[g],lin[b],out);
      out[0]/=100;out[1]=(out[1]+128)/255;out[2]=(out[2]+128)/255;
    }else{out[0]=r/255;out[1]=g/255;out[2]=b/255}
    return out;
  }
  // A bounded RGB histogram followed by weighted median cut. Exact colors
  // are preserved when the source already fits in the requested palette.
  function paletteFor(p,n){
    const exact=new Set(),bins=new Map();
    for(let i=0;i<p.length;i+=4){
      if(p[i+3]<128)continue;
      const r=p[i],g=p[i+1],b=p[i+2],k=(r>>3)*1024+(g>>3)*32+(b>>3);
      if(exact.size<=n)exact.add((r<<16)|(g<<8)|b);
      let v=bins.get(k);
      if(!v){v=[0,0,0,0];bins.set(k,v)}
      v[0]+=r;v[1]+=g;v[2]+=b;v[3]++;
    }
    if(!exact.size)return [[0,0,0]];
    if(exact.size<=n)return Array.from(exact,c=>[c>>>16,(c>>>8)&255,c&255]);
    function pack(items){
      const lo=[255,255,255],hi=[0,0,0];let weight=0;
      for(const a of items){
        weight+=a[3];for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],a[k]);hi[k]=Math.max(hi[k],a[k])}
      }
      const span=hi.map((v,i)=>v-lo[i]),width=Math.max(...span);
      return {items,weight,axis:span.indexOf(width),score:width*Math.sqrt(weight)};
    }
    const boxes=[pack(Array.from(bins.values(),v=>v.map((n,i)=>i===3?n:n/v[3])))];
    while(boxes.length<n){
      let idx=0;for(let j=1;j<boxes.length;j++)if(boxes[j].score>boxes[idx].score)idx=j;
      const {items,weight,axis,score}=boxes[idx];if(!score||items.length<2)break;
      items.sort((a,b)=>a[axis]-b[axis]);
      let mid=0,sum=0;
      while(mid<items.length-1&&sum<weight*.5)sum+=items[mid++][3];
      boxes[idx]=pack(items.slice(0,mid));boxes.push(pack(items.slice(mid)));
    }
    return boxes.map(box=>[0,1,2].map(k=>byte(box.items.reduce((sum,v)=>sum+v[k]*v[3],0)/box.weight)));
  }
  const nearestCache=new WeakMap();
  function closest(palette,r,g,b){
    let cache=nearestCache.get(palette);
    if(!cache){
      const exact=new Map(palette.map(([r,g,b],i)=>[(r<<16)|(g<<8)|b,i]));
      cache={exact,lut:new Int16Array(32768).fill(-1)};nearestCache.set(palette,cache);
    }
    const hit=cache.exact.get((r<<16)|(g<<8)|b);
    if(hit!==undefined)return hit;
    const key=(r>>3)*1024+(g>>3)*32+(b>>3);
    if(cache.lut[key]>=0)return cache.lut[key];
    r=(r&248)+4;g=(g&248)+4;b=(b&248)+4;
    let best=0,min=Infinity;
    for(let i=0;i<palette.length;i++){
      const p=palette[i],d=2*(r-p[0])**2+4*(g-p[1])**2+(b-p[2])**2;
      if(d<min){best=i;min=d}
    }
    cache.lut[key]=best;return best;
  }
  const bayer=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
  function gray8(r,g,b){return gamma[clamp(Math.round(luma(lin[r],lin[g],lin[b])*65535),0,65535)]}
  function reduce(data,w,h,m,initial=false,ox=0,oy=0){
    const indexed=m.space==="indexed",diffuse=initial&&m.method==="diffusion";
    const palette=m.palette||[[0,0,0],[255,255,255]];
    const stride=(w+2)*3;
    let line=diffuse?new Float32Array(stride):null,next=diffuse?new Float32Array(stride):null;
    for(let y=0,p=0;y<h;y++){
      for(let x=0;x<w;x++,p+=4){
        const a=data[p+3]/255,idx=(x+1)*3;
        if(indexed&&m.transparent&&a<.5){data.fill(0,p,p+4);continue}
        const factor=indexed&&m.transparent?1:a;
        let r=data[p]*factor+255*(1-factor),g=data[p+1]*factor+255*(1-factor),b=data[p+2]*factor+255*(1-factor);
        if(!indexed)r=g=b=gray8(byte(r),byte(g),byte(b));
        if(diffuse){r+=line[idx];g+=line[idx+1];b+=line[idx+2]}
        const d=initial&&m.method==="ordered"?(bayer[((y+oy)&3)*4+((x+ox)&3)]-7.5)*(indexed?6:16):0;
        const color=indexed?palette[closest(palette,byte(r+d),byte(g+d),byte(b+d))]:palette[+(r+d>=m.threshold)];
        if(diffuse)for(let k=0;k<(indexed?3:1);k++){
          const e=((k===0?r:k===1?g:b)-color[k])/16;
          line[idx+k+3]+=7*e;next[idx+k-3]+=3*e;next[idx+k]+=5*e;next[idx+k+3]+=e;
        }
        data[p]=color[0];data[p+1]=color[1];data[p+2]=color[2];data[p+3]=255;
      }
      if(diffuse){[line,next]=[next,line];next.fill(0)}
    }
  }
  function makePalette(canvas,m){
    const c=document.createElement("canvas"),k=Math.min(1,Math.sqrt(900000/(canvas.width*canvas.height)));
    c.width=Math.max(1,Math.round(k*canvas.width));c.height=Math.max(1,Math.round(k*canvas.height));
    const x=c.getContext("2d",{willReadFrequently:true});x.imageSmoothingEnabled=false;
    if(!m.transparent){x.fillStyle="#fff";x.fillRect(0,0,c.width,c.height)}
    x.drawImage(canvas,0,0,c.width,c.height);
    return paletteFor(x.getImageData(0,0,c.width,c.height).data,m.colors-(m.transparent?1:0));
  }
  function needsPreview(m){return !!(m.space==="gray"||limited(m)||m.exposure)}
  function apply(ctx,m,dirty=null,initial=false){
    if(!needsPreview(m))return;
    const {width,height}=ctx.canvas;
    const {x,y,w,h}=dirty||{x:0,y:0,w:width,h:height};
    if(!w||!h)return;
    const gain=2**(m.exposure||0),gray=m.space==="gray";
    const rows=initial&&m.method==="diffusion"?h:Math.max(1,Math.floor(1048576/w));
    for(let top=0;top<h;top+=rows){
      const n=Math.min(rows,h-top),img=ctx.getImageData(x,y+top,w,n),p=img.data;
      if(limited(m))reduce(p,w,n,m,initial,x,y+top);
      else for(let k=0;k<p.length;k+=4){
        if(gray){
          const v=gamma[clamp(Math.round(luma(lin[p[k]],lin[p[k+1]],lin[p[k+2]])*gain*65535),0,65535)];
          p[k]=p[k+1]=p[k+2]=v;
        }else for(let c=0;c<3;c++)p[k+c]=gamma[clamp(Math.round(lin[p[k+c]]*gain*65535),0,65535)];
      }
      ctx.putImageData(img,x,y+top);
    }
  }
  function outputChannels(m){return {rgb:3,cmyk:4,lab:3,gray:1,bitmap:1,indexed:1}[m.space]}
  function spec(m,alpha=true){
    const bits=m.depth,n=outputChannels(m);
    const extra=alpha&&!limited(m);
    return {bits,n,extra,count:n+Number(extra),row:w=>Math.ceil(w*(n+Number(extra))*bits/8)};
  }
  // Generate native RGB, luminance, process-color or CIE channels directly
  // from the unadjusted composite. Float RGB and gray are linear-light.
  function encodeRows(p,w,h,m,alpha,top=0,bigEndian=false){
    const {bits,n,extra,count,row}=spec(m,alpha),stride=row(w),bytes=new Uint8Array(h*stride);
    const u16=bits===16?new DataView(bytes.buffer):null,f32=bits===32?new DataView(bytes.buffer):null;
    const values=[0,0,0,0,0],gain=2**(m.exposure||0);
    const origin=m.source?.axis||m.source?.w===w?m.source:null;
    const axis=origin?.axis;
    for(let j=0,i=0;j<h;j++)for(let x=0;x<w;x++,i+=4){
      const pos=j*stride;
      if(m.space==="bitmap"){
        if(p[i]>=128)bytes[pos+(x>>3)]|=128>>(x&7);
        continue;
      }
      if(m.space==="indexed"){
        bytes[pos+x]=m.transparent&&p[i+3]<128?m.palette.length:closest(m.palette,p[i],p[i+1],p[i+2]);continue;
      }
      let off=((top+j)*w+x)*4;
      if(axis){
        const tx=x-origin.x,ty=top+j-origin.y;
        const u=axis[0]*tx+axis[1]*ty,v=axis[2]*tx+axis[3]*ty;
        off=u>=0&&v>=0&&u<origin.w&&v<origin.h?(v*origin.w+u)*4:-1;
      }
      // PSD sources with fully opaque pixels don't need another full-sized
      // preview buffer. Preserve unchanged channels, including when a single
      // channel has been painted or adjusted.
      const raw=origin?.preview,words=origin?.data;
      const matched=words&&off>=0&&off+3<words.length&&Math.round(words[off+3]/257)===p[i+3];
      const hidden=matched&&origin.hiddenRGB&&p[i+3]===0;
      let r=hidden||matched&&(raw?.[off]??Math.round(words[off]/257))===p[i]?words[off]/65535:p[i]/255;
      let g=hidden||matched&&(raw?.[off+1]??Math.round(words[off+1]/257))===p[i+1]?words[off+1]/65535:p[i+1]/255;
      let b=hidden||matched&&(raw?.[off+2]??Math.round(words[off+2]/257))===p[i+2]?words[off+2]/65535:p[i+2]/255;
      const a=matched?words[off+3]/65535:p[i+3]/255;
      if(!extra&&a<1){r=r*a+1-a;g=g*a+1-a;b=b*a+1-a}
      if(gain!==1||bits===32||m.space==="gray"||m.space==="lab"){
        r=linear(r)*gain;g=linear(g)*gain;b=linear(b)*gain;
        if(bits!==32){r=clamp(r);g=clamp(g);b=clamp(b)}
        if(m.space==="gray"){
          const v=luma(r,g,b);values[0]=bits===32?v:srgb(v);
        }else if(m.space==="lab"){
          lab(r,g,b,values);values[0]/=100;
          // TIFF CIELAB uses signed chroma bytes, or signed 8.8 samples.
          values[1]=clamp(values[1],-128,127.996);values[2]=clamp(values[2],-128,127.996);
        }else if(m.space==="cmyk")cmyk(srgb(r),srgb(g),srgb(b),values);
        else if(bits===32){values[0]=r;values[1]=g;values[2]=b}
        else{values[0]=srgb(r);values[1]=srgb(g);values[2]=srgb(b)}
      }else if(m.space==="cmyk")cmyk(r,g,b,values);
      else{values[0]=r;values[1]=g;values[2]=b}
      if(extra)values[n]=a;
      for(let ch=0;ch<count;ch++){
        const v=values[ch],signed=m.space==="lab"&&(ch===1||ch===2);
        if(bits===8)bytes[pos+x*count+ch]=signed?Math.round(clamp(v,-128,127)):byte(255*v);
        else if(bits===16)u16.setUint16(pos+(x*count+ch)*2,signed?Math.round(v*256):Math.round(clamp(v)*65535),!bigEndian);
        else f32.setFloat32(pos+(x*count+ch)*4,v,true);
      }
    }
    return bytes;
  }
  function tiffHeader(w,h,m,alpha){
    const {bits,extra,count,row}=spec(m,alpha),photometric={bitmap:1,gray:1,rgb:2,indexed:3,cmyk:5,lab:8}[m.space];
    const tags=[
      [256,4,[w]],[257,4,[h]],[258,3,Array(count).fill(bits)],[259,3,[1]],[262,3,[photometric]],
      [273,4,[0]],[277,3,[count]],[278,4,[h]],[279,4,[row(w)*h]],
      [282,5,[72,1]],[283,5,[72,1]],[284,3,[1]],[296,3,[2]]
    ];
    if(photometric===3){
      const palette=Array.from({length:768},(_,k)=>(m.palette[k%256]?.[k>>8]??255)*257);
      tags.push([320,3,palette]);
    }
    if(photometric===5)tags.push([332,3,[1]]);
    if(extra)tags.push([338,3,[2]]);
    if(bits===32)tags.push([339,3,Array(count).fill(3)]);
    const end=8+2+tags.length*12+4;
    const header=new Uint8Array(end+tags.reduce((n,[,t,v])=>{const len=v.length*(t===3?2:4);return n+(len>4?len:0)},0));
    const dv=new DataView(header.buffer),u16=(p,v)=>dv.setUint16(p,v,true),u32=(p,v)=>dv.setUint32(p,v,true);
    header.set([73,73,42,0]);u32(4,8);u16(8,tags.length);let ptr=end;
    for(let i=0;i<tags.length;i++){
      const [tag,type,values]=tags[i],k=10+i*12,len=values.length*(type===3?2:4);
      u16(k,tag);u16(k+2,type);u32(k+4,type===5?1:values.length);
      let offset=k+8;
      if(len>4){u32(offset,ptr);offset=ptr;ptr+=len}
      values.forEach((v,j)=>type===3?u16(offset+j*2,v):u32(offset+j*4,tag===273?header.length:v));
    }
    return header;
  }
  function tiff(canvas,m,alpha=true){
    const {width:w,height:h}=canvas,cx=canvas.getContext("2d");
    if(m.space==="indexed"&&m.transparent){
      // TIFF palette images have no portable transparent-index convention.
      m={...m,palette:[...m.palette,[255,255,255]],transparent:false};
    }
    const parts=[tiffHeader(w,h,m,alpha)];
    for(let y=0;y<h;y+=128){
      const n=Math.min(128,h-y),p=cx.getImageData(0,y,w,n).data;
      if(m.space==="indexed"&&!m.transparent)for(let i=0;i<p.length;i+=4)if(!p[i+3])p[i]=p[i+1]=p[i+2]=255;
      parts.push(encodeRows(p,w,n,m,alpha,y));
    }
    return new Blob(parts,{type:"image/tiff"});
  }
  const {pngSignature,chunk,paeth,checksum}=psPngParts();
  async function png(canvas,m,alpha=true){
    if(m.depth===32||!["rgb","gray","bitmap","indexed"].includes(m.space))throw Error("此模式请使用 TIFF 输出");
    const {width:w,height:h}=canvas,ctx=canvas.getContext("2d"),specs=spec(m,alpha);
    const header=new Uint8Array(13),dv=new DataView(header.buffer);
    dv.setUint32(0,w);dv.setUint32(4,h);
    header[8]=m.depth;header[9]=m.space==="indexed"?3:m.space==="rgb"?(alpha?6:2):specs.extra?4:0;
    const chunks=[pngSignature,chunk("IHDR",header),chunk("sRGB",Uint8Array.of(0))];
    if(m.space==="indexed"){
      const transparent=m.transparent&&alpha,colors=m.palette.flat();
      if(m.transparent)colors.push(255,255,255);
      chunks.push(chunk("PLTE",new Uint8Array(colors)));
      if(transparent)chunks.push(chunk("tRNS",new Uint8Array(m.palette.length+1).fill(255,0,m.palette.length)));
    }
    const stream=new CompressionStream("deflate"),writer=stream.writable.getWriter();
    const output=new Response(stream.readable).arrayBuffer();
    const row=specs.row(w);
    try{
      for(let y=0;y<h;y+=128){
        const n=Math.min(h-y,128),p=ctx.getImageData(0,y,w,n).data;
        const raw=encodeRows(p,w,n,m,alpha,y,true),block=new Uint8Array((row+1)*n);
        for(let j=0;j<n;j++)block.set(raw.subarray(j*row,(j+1)*row),j*(row+1)+1);
        await writer.write(block);
      }
      await writer.close();
      chunks.push(chunk("IDAT",new Uint8Array(await output)),chunk("IEND",new Uint8Array()));
      return new Blob(chunks,{type:"image/png"});
    }catch(error){output.catch(()=>{});await writer.abort().catch(()=>{});throw error}
  }
  // Share a bounded scanline decoder. Profiled, animated and interlaced images
  // stay on the browser's color-managed import path.
  async function pngInput(blob,depth,w,h){
    if(!blob||!globalThis.DecompressionStream||blob.size>(depth===16?192:260)*1024*1024)return null;
    const head=new Uint8Array(await blob.slice(0,33).arrayBuffer());
    if(head.length!==33||head[24]!==depth||head[26]||head[27]||head[28]||!pngSignature.every((v,i)=>head[i]===v))return null;
    const view=new DataView(head.buffer);
    if(view.getUint32(8)!==13||view.getUint32(12)!==0x49484452)return null;
    const width=view.getUint32(16),height=view.getUint32(20),type=head[25],n={0:1,2:3,4:2,6:4}[type];
    if(!width||!height||!n)return null;
    if(depth===16){
      if(width!==w||height!==h||w*h>24000000)return null;
    }else if(type!==6||width>16384||height>16384||width*height>64000000)return null;
    const bytes=new Uint8Array(await blob.arrayBuffer()),dv=new DataView(bytes.buffer);
    const chunks=[];
    let at=8,ended=false,batch=[],size=0;
    // Coalesce small adjacent IDATs, so a valid PNG split into many pieces
    // neither hits an arbitrary chunk limit nor queues one stream call per byte.
    function flush(){
      if(!size)return;
      if(batch.length===1)chunks.push(batch[0]);
      else{
        const flat=new Uint8Array(size);let offset=0;
        for(const part of batch){flat.set(part,offset);offset+=part.length}
        chunks.push(flat);
      }
      batch=[];size=0;
    }
    while(at+12<=bytes.length){
      const len=dv.getUint32(at),name=dv.getUint32(at+4),end=at+len+8;
      if(end+4>bytes.length)return null;
      if(depth===8){
        if(checksum(bytes,at+4,end)!==dv.getUint32(end))return null;
        // Only bypass native color management for Studio's sRGB images.
        if(name===0x63494350||name===0x6348524d||name===0x67414d41&&(len!==4||dv.getUint32(at+8)!==45455))return null;
      }
      if(name===0x49444154&&len){
        const part=bytes.subarray(at+8,end);
        if(len>=32768){flush();chunks.push(part)}
        else{batch.push(part);size+=len;if(size>=65536||batch.length===1024)flush()}
      }
      if(name===0x74524e53||name===0x69434350||name===0x6163544c)return null;
      if(name===0x49454e44){ended=len===0;break}
      at=end+4;
    }
    flush();
    return ended&&chunks.length?{w:width,h:height,step:n*(depth/8),type,bytes,chunks}:null;
  }
  async function pngRows({w,h,step,chunks},write){
    const row=w*step;
    let part=0;
    const stream=new ReadableStream({pull(out){
      if(part===chunks.length)out.close();else out.enqueue(chunks[part++]);
    }});
    const reader=stream.pipeThrough(new DecompressionStream("deflate")).getReader();
    let prior=new Uint8Array(row),line=new Uint8Array(row),x=-1,y=0,filter=0;
    try{
      for(;;){
        const {done,value}=await reader.read();if(done)break;
        for(let i=0;i<value.length;i++){
          if(y>=h)return false;
          if(x<0){filter=value[i];if(filter>4)return false;x=0;continue}
          const a=x>=step?line[x-step]:0,b=prior[x],c=x>=step?prior[x-step]:0;
          line[x]=value[i]+(filter===0?0:filter===1?a:filter===2?b:filter===3?(a+b)>>1:paeth(a,b,c));
          if(++x===row){
            write(line,y);
            [line,prior]=[prior,line];y++;x=-1;
          }
        }
      }
    }finally{await reader.cancel().catch(()=>{})}
    return y===h&&x===-1;
  }
  async function read16(blob,w,h){
    const input=await pngInput(blob,16,w,h);if(!input)return null;
    const {type,bytes,step}=input,gray=type===0||type===4,data=new Uint16Array(w*h*4);
    let p=0;
    const ok=await pngRows(input,line=>{
      for(let q=0;q<line.length;q+=step){
        const r=(line[q]<<8)|line[q+1];
        data[p++]=r;data[p++]=gray?r:(line[q+2]<<8)|line[q+3];data[p++]=gray?r:(line[q+4]<<8)|line[q+5];
        data[p++]=type===4||type===6?(line[q+step-2]<<8)|line[q+step-1]:65535;
      }
    });
    return ok?{w,h,data,gray,bytes}:null;
  }
  // Some decoders round down when premultiplying alpha. For Studio's own
  // RGBA snapshots write straight samples to the canvas in <= 1 MiB bands.
  async function readProjectPNG(blob,makeCanvas){
    const input=await pngInput(blob,8);if(!input)return null;
    const {w,h}=input,canvas=makeCanvas(w,h);
    let ok=false;
    try{
      const ctx=canvas.getContext("2d"),rows=Math.min(h,Math.floor(262144/w));
      const band=ctx.createImageData(w,rows);
      ok=await pngRows(input,(line,y)=>{
        const i=y%rows;
        band.data.set(line,i*line.length);
        if(i+1===rows||y+1===h)ctx.putImageData(band,0,y-i,0,0,w,i+1);
      });
      return ok?canvas:null;
    }finally{if(!ok)canvas.width=1}
  }
  function attachPreview(src,ctx,write){
    if(write){
      const img=ctx.createImageData(src.w,src.h);
      for(let i=0;i<src.data.length;i++)img.data[i]=src.data[i]/257;
      ctx.putImageData(img,0,0);
    }
    src.preview=ctx.getImageData(0,0,src.w,src.h).data;
  }
  function pack(m){
    const {source,...meta}=m;
    if(source?.bytes){
      if(!source.encoded){
        const pieces=[];
        for(let i=0;i<source.bytes.length;i+=24576)pieces.push(btoa(String.fromCharCode(...source.bytes.subarray(i,i+24576))));
        source.encoded=pieces.join("");
      }
      meta.png16=source.encoded;
    }
    return meta;
  }
  async function unpack(o,w,h){
    const m=normalize(o);
    if(m.space==="indexed"&&!m.palette)throw Error("工程缺少索引色表");
    if(m.depth>8&&typeof o?.png16==="string"){
      const binary=atob(o.png16),bytes=new Uint8Array(binary.length);
      for(let i=0;i<bytes.length;i++)bytes[i]=binary.charCodeAt(i);
      const src=await read16(new Blob([bytes]),w,h);
      if(!src)throw Error("工程的高位深图像无效");
      const tmp=document.createElement("canvas");tmp.width=w;tmp.height=h;
      attachPreview(src,tmp.getContext("2d",{willReadFrequently:true}),true);
      tmp.width=tmp.height=1;m.source=src;
    }
    return m;
  }
  return {spaces,labels,names,depths,normalize,label,limited,nativePng,apply,needsPreview,makePalette,
    components,encodeRows,spec,tiff,png,read16,readProjectPNG,attachPreview,pack,unpack,paletteFor,reduce};
}

// Shared by channel export and the lossless photo export worker.
function psPngParts(){
  const pngSignature=Uint8Array.of(137,80,78,71,13,10,26,10);
  const crc=Uint32Array.from({length:256},(_,i)=>{
    let n=i;for(let b=0;b<8;b++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;
  });
  function checksum(bytes,start,end){
    let c=0xffffffff;
    for(let i=start;i<end;i++)c=crc[(c^bytes[i])&255]^(c>>>8);
    return (c^0xffffffff)>>>0;
  }
  function chunk(type,data){
    const out=new Uint8Array(12+data.length),dv=new DataView(out.buffer);
    dv.setUint32(0,data.length);out.set(new TextEncoder().encode(type),4);out.set(data,8);
    dv.setUint32(out.length-4,checksum(out,4,out.length-4));return out;
  }
  function paeth(a,b,c){
    const p=a+b-c,da=Math.abs(p-a),db=Math.abs(p-b),dc=Math.abs(p-c);
    return da<=db&&da<=dc?a:db<=dc?b:c;
  }
  return {pngSignature,chunk,paeth,checksum};
}
