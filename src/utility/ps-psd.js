// Big-endian Photoshop file structure. Parsing is independent of the live
// document: validate lengths and decode pixels before switching tabs.
// https://www.adobe.com/devnet-apps/photoshop/fileformatashtml/
function createPsPsdCodec(){
  const longKeys=new Set(["LMsk","Lr16","Lr32","Layr","Mt16","Mt32","Mtrn","Alph","FMsk","lnk2","FEid","FXid","PxSD"]);
  const limit=1024**3;
  const damaged="PSD 文件不完整",badLayer="PSD 图层数据不完整",badPixels="PSD 图层通道数据破损";
  const check=(ok,why=damaged)=>{if(!ok)throw Error(why)};
  const fits=(w,h)=>w>0&&h>0&&w<=16384&&h<=16384&&w*h<=64000000;
  class CapacityError extends Error{}
  function checkSize(w,h){
    if(!fits(w,h))throw new CapacityError("PSD 解压尺寸超过限制（单边 16384 像素，最多 6400 万像素）");
  }
  function lengthAt(view,p,wide){
    check(p+(wide?8:4)<=view.byteLength);
    if(!wide)return view.getUint32(p);
    const hi=view.getUint32(p),lo=view.getUint32(p+4);
    check(hi<=0x1fffff,"PSB 数据长度超出范围");
    return hi*4294967296+lo;
  }
  function header(ab){
    check(ab.byteLength>=26);
    const dv=new DataView(ab),version=dv.getUint16(4),large=version===2;
    check(dv.getUint32(0)===0x38425053,"不是有效的 PSD / PSB 文件");
    check(version===1||large,"不支持该 Photoshop 文件版本");
    const channels=dv.getUint16(12),h=dv.getUint32(14),w=dv.getUint32(18),depth=dv.getUint16(22);
    check(depth===8||depth===16,"仅支持 8 位和 16 位 RGB PSD / PSB");
    check(dv.getUint16(24)===3,"仅支持 RGB 彩色模式（灰度 / CMYK 请在 Photoshop 中转换后打开）");
    check(channels>=3&&channels<=56,"PSD 通道数超出范围");
    const side=large?300000:30000;
    check(w&&h&&w<=side&&h<=side,"PSD / PSB 图像尺寸无效");
    return {w,h,depth,channels,large,format:large?"PSB":"PSD"};
  }
  // PackBits stores bytes (including both bytes of every 16-bit sample).
  // A bad run must never read the next row or silently leave zeroes behind.
  function unpackRow(src,start,end,out){
    let i=start,o=0;
    while(i<end&&o<out.length){
      const n=src[i++];
      if(n===128)continue;
      const len=n<128?n+1:257-n;
      check(len<=out.length-o&&i+(n<128?len:1)<=end,badPixels);
      if(n<128){out.set(src.subarray(i,i+len),o);i+=len}
      else out.fill(src[i++],o,o+len);
      o+=len;
    }
    check(o===out.length,badPixels);
  }
  // Convert the byte order once, without a second plane allocation. ZIP
  // prediction restarts at every row and adds *samples*, modulo 2^depth.
  function samples(bytes,width,depth,predict){
    let vals=bytes;
    if(depth===16){
      const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
      vals=new Uint16Array(bytes.buffer,bytes.byteOffset,bytes.length/2);
      for(let i=0;i<vals.length;i++)vals[i]=view.getUint16(i*2);
    }
    if(predict)for(let row=0;row<vals.length;row+=width){
      for(let i=row+1;i<row+width;i++)vals[i]+=vals[i-1];
    }
    return vals;
  }
  function inflate(input){
    try{return input.pipeThrough(new DecompressionStream("deflate")).getReader()}
    catch{throw Error("当前浏览器不支持 PSD ZIP 解压，请升级浏览器")}
  }
  async function unzip(bytes,size,count,retain){
    let pos=0,written=0;
    const expected=size*count,planes=[];
    const reader=inflate(new ReadableStream({pull(controller){
      if(pos===bytes.length){controller.close();return}
      const next=Math.min(pos+8192,bytes.length);
      controller.enqueue(bytes.subarray(pos,next));pos=next;
    }}));
    try{
      for(;;){
        const {done,value}=await reader.read();
        if(done)break;
        check(value.length<=expected-written);
        for(let at=0;at<value.length;){
          const c=Math.floor(written/size),off=written%size,n=Math.min(size-off,value.length-at);
          if(c<retain){
            planes[c]??=new Uint8Array(size);
            planes[c].set(value.subarray(at,at+n),off);
          }
          at+=n;written+=n;
        }
      }
      check(written===expected);
    }catch{
      await reader.cancel().catch(()=>{});
      throw Error("PSD ZIP 数据损坏或长度不符");
    }finally{reader.releaseLock()}
    return planes;
  }
  function open(ab){
    const info=header(ab),{w,h,large,depth,channels}=info;
    checkSize(w,h);
    const bytes=new Uint8Array(ab),dv=new DataView(ab),end=bytes.length,wide=large?8:4;
    let p=26,budget=limit;
    const take=(n,bound=end,reason=damaged)=>{
      check(n>=0&&n<=bound-p,reason);
      const start=p;p+=n;return start;
    };
    const u8=()=>bytes[take(1)],u16=()=>dv.getUint16(take(2)),i16=()=>dv.getInt16(take(2));
    const u32=()=>dv.getUint32(take(4)),i32=()=>dv.getInt32(take(4));
    const len=(big=large)=>lengthAt(dv,take(big?8:4),big);
    const tag=()=>{const q=take(4);return String.fromCharCode(bytes[q],bytes[q+1],bytes[q+2],bytes[q+3])};
    take(u32());
    const irSize=u32(),irStart=take(irSize),resources=bytes.subarray(irStart,p);
    const lmLen=len(),lmStart=take(lmLen),merged=p;
    let layers=0,layersEnd=0,negative=false;
    if(lmLen){
      p=lmStart;
      check(lmLen>=wide,badLayer);
      const n=len();check(n!==1,badLayer);
      if(n){layers=take(n,merged,badLayer);layersEnd=p}
      // The 16-bit layer data normally lives in a global Lr16 block, after
      // a zero-length main layer section and the global layer mask.
      if(p+4<=merged&&dv.getUint32(p)!==0x3842494d&&dv.getUint32(p)!==0x38423634){
        const maskSize=u32();take(maskSize,merged,badLayer);
      }
      while(p+12<=merged){
        const sg=tag(),key=tag();
        if(sg!=="8BIM"&&sg!=="8B64")break;
        const size=len(large&&longKeys.has(key)),start=take(size,merged,badLayer);
        if(key===(depth===16?"Lr16":"Layr")&&size>=2){
          layers=start;layersEnd=p;break;
        }
        p+=Math.min(merged-p,(4-size%4)%4);
      }
    }
    const records=[];
    if(layers){
      p=layers;
      const signed=i16();negative=signed<0;
      const count=Math.abs(signed);
      check(count<=Math.floor((layersEnd-p)/34),badLayer);
      for(let index=0;index<count;index++){
        check(p+18<=layersEnd,badLayer);
        const top=i32(),left=i32(),bottom=i32(),right=i32(),nch=u16(),chs=[];
        check(nch<=56&&p+(2+wide)*nch+16<=layersEnd,badLayer);
        for(let c=0;c<nch;c++)chs.push({id:i16(),len:len()});
        check(tag()==="8BIM",badLayer);
        const blend=tag(),opacity=u8(),clipping=u8(),flags=u8();u8();
        const extra=u32(),start=take(extra,layersEnd,badLayer),extraEnd=p;
        const r={top,left,bottom,right,chs,blend,opacity,clipping,flags,name:"",section:0,mask:null,
          locks:0,fillOp:255,label:0,rawBlocks:[],lw:Math.max(0,right-left),lh:Math.max(0,bottom-top)};
        records.push(r);
        if(extra<4)continue;
        p=start;
        const maskLen=u32(),q=take(maskLen,extraEnd,badLayer);
        if(maskLen>=18){
          const t=dv.getInt32(q),l=dv.getInt32(q+4);
          r.mask={top:t,left:l,h:Math.max(0,dv.getInt32(q+8)-t),w:Math.max(0,dv.getInt32(q+12)-l),
            defaultColor:bytes[q+16],flags:bytes[q+17]};
        }
        if(p+4>extraEnd){p=extraEnd;continue}
        take(u32(),extraEnd,badLayer);
        if(p>=extraEnd)continue;
        const nm=u8();
        for(let i=0;i<nm&&p<extraEnd;i++)r.name+=String.fromCharCode(u8());
        p+=(4-(1+nm)%4)%4;
        while(p+12<=extraEnd){
          const blockStart=p,sg=tag(),key=tag();
          if(sg!=="8BIM"&&sg!=="8B64")break;
          const long=large&&longKeys.has(key),size=len(long),dataStart=take(size,extraEnd,badLayer);
          p+=Math.min(extraEnd-p,size%2);
          const raw=bytes.slice(blockStart,p),data=raw.subarray(dataStart-blockStart,dataStart-blockStart+size);
          r.rawBlocks.push({key,sig:sg,bytes:raw,long});
          if(key==="luni"&&size>=4){
            const nc=Math.min(dv.getUint32(dataStart),Math.floor((size-4)/2));
            let s="";for(let k=0;k<nc;k++)s+=String.fromCharCode(dv.getUint16(dataStart+4+k*2));
            if(s)r.name=s.replace(/\0+$/,"");
          }else if((key==="lsct"||key==="lsdk")&&size>=4){
            r.section=dv.getUint32(dataStart);
            if(size>=12&&dv.getUint32(dataStart+4)===0x3842494d)r.sectionBlend=String.fromCharCode(...data.subarray(8,12));
          }else if(key==="TySh")r.tysh=data;
          else if(["lfx2","lmfx","lfxs"].includes(key)){if(!r.lfxRaw||key==="lfx2")r.lfxRaw=data}
          else if(key==="lrFX")r.lrFxRaw=data;
          else if(key==="lspf"&&size>=4)r.locks=dv.getUint32(dataStart);
          else if(key==="iOpa"&&size)r.fillOp=data[0];
          else if(key==="lclr"&&size>=2)r.label=dv.getUint16(dataStart);
        }
        p=extraEnd;
      }
      for(const r of records)for(const ch of r.chs)ch.start=take(ch.len,layersEnd,badPixels);
    }
    async function read(start,stop,width,height,count){
      checkSize(width,height);
      check(start+2<=stop,badPixels);
      const comp=dv.getUint16(start),row=width*depth/8,size=row*height;
      const retain=Math.min(count,4),planes=[];
      let off=start+2;
      const cost=size*(comp>=2?count:retain);
      if(cost>budget)throw new CapacityError("PSD 解压数据量过大");
      budget-=cost;
      if(comp===0){
        check(size*count<=stop-off,badPixels);
        for(let c=0;c<retain;c++){
          const offset=off+c*size;
          planes.push(depth===8?bytes.subarray(offset,offset+size):bytes.slice(offset,offset+size));
        }
      }else if(comp===1){
        const step=large?4:2,table=off;
        off+=step*count*height;
        check(off<=stop,badPixels);
        for(let c=0;c<count;c++){
          const target=c<retain?new Uint8Array(size):null;
          for(let y=0;y<height;y++){
            const pos=table+(c*height+y)*step,n=large?dv.getUint32(pos):dv.getUint16(pos);
            check(n<=stop-off,badPixels);
            if(target)unpackRow(bytes,off,off+n,target.subarray(y*row,(y+1)*row));
            off+=n;
          }
          if(target)planes.push(target);
        }
      }else if(comp===2||comp===3){
        planes.push(...await unzip(bytes.subarray(off,stop),size,count,retain));
      }else throw Error("暂不支持该 PSD 图像压缩方式");
      return planes.map(v=>samples(v,width,depth,comp===3));
    }
    // Decode just the layer being composed. Only an editable type layer needs
    // its original encoded channel cache when saving to the same file format.
    async function layer(r,keep=true){
      const planes={},rawChs=[];
      if(r.lw&&r.lh)checkSize(r.lw,r.lh);
      for(const ch of r.chs){
        const {id,start,len}=ch,stop=start+len;
        if(keep&&r.tysh&&len)rawChs.push({id,data:bytes.slice(start,stop)});
        const mask=id===-2&&r.mask?.w&&r.mask?.h;
        if(!mask&&!(id>=-1&&id<=2&&r.lw&&r.lh))continue;
        const {w,h}=mask?r.mask:{w:r.lw,h:r.lh};
        [planes[id]]=await read(start,stop,w,h,1);
      }
      return {planes,rawChs};
    }
    return {...info,resources,records,negative,layer,hasComposite:merged+2<=end,
      composite:()=>read(merged,end,w,h,channels)};
  }
  function wireBlock(blk,large){
    const needsWide=large&&longKeys.has(blk.key);
    if(needsWide===!!blk.long)return blk.bytes;
    // Data blocks with a wide length in PSB have a normal length in PSD.
    const old=blk.bytes,out=new Uint8Array(old.length+(needsWide?4:-4));
    out.set(old.subarray(0,8));out.set(old.subarray(needsWide?8:12),needsWide?12:8);
    return out;
  }
  // Immutable sample buffers can follow exact pixel transforms without
  // another copy. The axes map source pixel indices to document indices.
  const unit=[1,0,0,1];
  const orthogonal=axis=>Array.isArray(axis)&&axis.length===4&&axis.every(Number.isInteger)&&
    axis[0]**2+axis[1]**2===1&&axis[2]**2+axis[3]**2===1&&axis[0]*axis[2]+axis[1]*axis[3]===0;
  function place(src,m){
    if(!src||src.disabled||m.isIdentity)return src;
    const values=[m.a,m.b,m.c,m.d,m.e,m.f],rounded=values.map(Math.round);
    if(values.some((v,i)=>!Number.isFinite(v)||Math.abs(v-rounded[i])>1e-7)||!orthogonal(rounded.slice(0,4)))return null;
    const [a,b,c,d,e,f]=rounded,[p,q,r,s]=src.axis||unit;
    const ox=src.x||0,oy=src.y||0;
    // Canvas matrices transform the edges, while samples are at pixel centers.
    const x=a*ox+c*oy+e+(a+c-1)/2,y=b*ox+d*oy+f+(b+d-1)/2;
    const axis=[a*p+c*q,b*p+d*q,a*r+c*s,b*r+d*s];
    // The original PNG bitstream has its old dimensions and orientation.
    // Serialize the same underlying words with their new placement instead.
    const {bytes,encoded,...rest}=src;
    return {...rest,x,y,axis};
  }
  // Project files store high-precision samples once, even when the only
  // layer is also the composite. IndexedDB can use binary Blobs directly.
  const little=new Uint8Array(Uint16Array.of(1).buffer)[0]===1;
  const binarySamples=new WeakMap();
  function swap(bytes){
    for(let i=0;i<bytes.length;i+=2){
      const b=bytes[i];bytes[i]=bytes[i+1];bytes[i+1]=b;
    }
    return bytes;
  }
  function projectWriter(binary){
    const ids=new Map(),sources=[];
    function add(src){
      if(!src)return undefined;
      if(ids.has(src))return ids.get(src);
      const {x=0,y=0,w,h,data}=src;
      const view=new Uint8Array(data.buffer,data.byteOffset,data.byteLength);
      const bytes=little||src.corrections?view:swap(view.slice());
      let payload;
      if(binary){
        if(!binarySamples.has(data))binarySamples.set(data,new Blob([bytes]));
        payload=binarySamples.get(data);
      }
      else{
        const pieces=[];
        for(let i=0;i<bytes.length;i+=24576)pieces.push(btoa(String.fromCharCode(...bytes.subarray(i,i+24576))));
        payload=pieces.join("");
      }
      const id=sources.length;
      sources.push({x,y,w,h,axis:src.axis,hiddenRGB:src.hiddenRGB,components:src.corrections?0:data.length/(w*h),wordsLE:payload,
        ...(src.corrections?{corrections:src.packed?w*h:data.length/11,packed:src.packed}:{}),
        ...(src.disabled?{disabled:true,defaultColor:src.defaultColor}:{}),partial:!!src.preview});
      ids.set(src,id);
      return id;
    }
    return {add,sources};
  }
  function projectReader(sources){
    let remaining=limit;
    const loaded=new Map(),why="工程的高位深图像无效";
    return async(id,components)=>{
      if(id==null)return null;
      check(Array.isArray(sources)&&Number.isInteger(id)&&id>=0&&id<sources.length,why);
      const {x,y,w,h,wordsLE,components:n}=sources[id]||{};
      check(n===components&&[x,y,w,h].every(Number.isInteger)&&Math.abs(x)<=2147483648&&Math.abs(y)<=2147483648&&fits(w,h),why);
      if(loaded.has(id))return loaded.get(id);
      const count=sources[id].corrections,packed=!n&&sources[id].packed===true;
      if(!n)check(Number.isSafeInteger(count)&&count>0&&count<=w*h,why);
      if(packed)check(count===w*h,why);
      const len=n?w*h*n*2:count*(packed?7:11);
      const cost=len+(sources[id].partial&&n===4?len/2:0);
      check(cost<=remaining,why);remaining-=cost;
      let bytes;
      if(wordsLE instanceof Blob){
        check(wordsLE.size===len,why);bytes=new Uint8Array(await wordsLE.arrayBuffer());
      }else if(wordsLE instanceof ArrayBuffer){
        check(wordsLE.byteLength===len,why);bytes=new Uint8Array(wordsLE);
      }else{
        check(typeof wordsLE==="string"&&wordsLE.length===Math.ceil(len/3)*4,why);
        bytes=new Uint8Array(len);
        let off=0;
        for(let i=0;i<wordsLE.length;i+=32768){
          const chunk=atob(wordsLE.slice(i,i+32768));
          for(let j=0;j<chunk.length;j++)bytes[off++]=chunk.charCodeAt(j);
        }
        check(off===len,why);
      }
      const src=n?{x,y,w,h,data:new Uint16Array((little?bytes:swap(bytes)).buffer)}:{x,y,w,h,data:bytes,corrections:true};
      if(packed)src.packed=true;
      if(n===4&&sources[id].hiddenRGB===true)src.hiddenRGB=true;
      if(sources[id].axis!=null){
        check(orthogonal(sources[id].axis),why);
        src.axis=sources[id].axis;
      }
      if(sources[id].disabled&&n===1){
        src.disabled=true;src.defaultColor=sources[id].defaultColor===255?255:0;
      }
      if(sources[id].partial&&n===4){
        // Recreate the browser's premultiplied-alpha rounding, not the
        // possibly edited 8-bit image that accompanies this source.
        const tmp=document.createElement("canvas");
        tmp.width=w;tmp.height=Math.min(h,rowsPerStrip(w));
        const c=tmp.getContext("2d",{willReadFrequently:true});
        src.preview=new Uint8ClampedArray(len/2);
        for(let y=0;y<h;y+=tmp.height){
          const rows=Math.min(tmp.height,h-y),img=c.createImageData(w,rows),start=y*w*4;
          for(let i=0;i<img.data.length;i++)img.data[i]=src.data[start+i]/257;
          c.putImageData(img,0,0);
          src.preview.set(c.getImageData(0,0,w,rows).data,start);
        }
        tmp.width=tmp.height=1;
      }
      loaded.set(id,src);return src;
    };
  }
  // Rows are split into small strips for both directions. A single 8k
  // layer must not allocate another full-size RGBA readback just to save.
  const rowsPerStrip=w=>Math.max(1,Math.floor(262144/w));
  // Canvas stores premultiplied color. Keep only pixels whose original RGB
  // would be lost on the round trip, including hidden color at alpha zero.
  // Sparse entries hold an index, RGBA and the three resulting RGB bytes.
  // Dense corrections use the array position as the index (7 vs 11 bytes).
  function rememberRGB(ctx,planes,w,h,dx,dy,reserve=()=>{}){
    const a=planes[-1],r=planes[0],g=planes[1]||r,b=planes[2]||r;
    if(!a||!r)return null;
    const size=w*h;
    let candidates=0;
    for(let i=0;i<size;i++)if(a[i]!==255&&(r[i]||g[i]||b[i]))candidates++;
    if(!candidates)return null;
    const packed=candidates*11>size*7,cap=packed?size*7:candidates*11;
    let bytes=new Uint8Array(0),pos=0;
    const rows=rowsPerStrip(w);
    for(let y=0;y<h;y+=rows){
      const n=Math.min(rows,h-y),from=y*w,end=(y+n)*w;
      let k=from;while(k<end&&(a[k]===255||!(r[k]||g[k]||b[k])))k++;
      if(k===end)continue;
      const p=ctx.getImageData(dx,dy+y,w,n).data;
      for(;k<end;k++){
        if(a[k]===255||!(r[k]||g[k]||b[k]))continue;
        const i=(k-from)*4;
        if(p[i+3]!==a[k]||p[i]===r[k]&&p[i+1]===g[k]&&p[i+2]===b[k])continue;
        if(packed){
          if(!bytes.length){reserve(cap);bytes=new Uint8Array(cap)}
          pos=k*7;
        }else if(pos+11>bytes.length){
          const length=Math.min(cap,Math.max(1024,bytes.length*2));
          reserve(length-bytes.length);
          const next=new Uint8Array(length);
          next.set(bytes);bytes=next;
        }
        if(!packed){bytes[pos++]=k>>>24;bytes[pos++]=k>>>16;bytes[pos++]=k>>>8;bytes[pos++]=k}
        bytes[pos++]=r[k];bytes[pos++]=g[k];bytes[pos++]=b[k];bytes[pos++]=a[k];
        bytes[pos++]=p[i];bytes[pos++]=p[i+1];bytes[pos++]=p[i+2];
      }
    }
    if(!pos)return null;
    const data=packed||pos===bytes.length?bytes:bytes.subarray(0,pos);
    return {w,h,data,corrections:true,packed};
  }
  function restoreRGB(channels,source,x,y,w,h){
    const d=source.data,[a,b,c,f]=source.axis||unit;
    for(let i=0;i<d.length;i+=source.packed?7:11){
      const k=source.packed?i/7:(d[i]<<24)|(d[i+1]<<16)|(d[i+2]<<8)|d[i+3];
      const offset=source.packed?i:i+4;
      if(source.packed&&!(d[offset]||d[offset+1]||d[offset+2]))continue;
      if(k<0||k>=source.w*source.h)continue;
      const sx=k%source.w,sy=Math.floor(k/source.w);
      const u=(source.x||0)+a*sx+c*sy-x,v=(source.y||0)+b*sx+f*sy-y;
      if(u<0||u>=w||v<0||v>=h)continue;
      const j=u+v*w;
      if(channels[3][j]!==d[offset+3])continue;
      for(let c=0;c<3;c++)if(channels[c][j]===d[offset+4+c])channels[c][j]=d[offset+c];
    }
  }
  function unpackPixels(canvas,planes,w,h,dx,dy,depth,keep,mask=false,reserve=()=>{}){
    const c=canvas?.getContext("2d");
    const hi=depth===16&&keep,words=hi?new Uint16Array(w*h*(mask?1:4)):null;
    const r=planes[0],g=planes[1]||r,b=planes[2]||r,a=planes[-1];
    const regular=rowsPerStrip(w);
    let partial=false;
    for(let top=0;top<h;top+=regular){
      const n=Math.min(regular,h-top),img=c?.createImageData(w,n),d=img?.data;
      for(let i=top*w,k=0;i<(top+n)*w;i++,k+=4){
        if(depth===8){
          if(d){
            d[k]=mask?255:r?.[i]??0;d[k+1]=mask?255:g?.[i]??0;d[k+2]=mask?255:b?.[i]??0;
            d[k+3]=a?.[i]??255;
          }
        }else{
          const R=mask?65535:r?.[i]??0,G=mask?65535:g?.[i]??0,B=mask?65535:b?.[i]??0,A=a?.[i]??65535;
          if(d){d[k]=R/257;d[k+1]=G/257;d[k+2]=B/257;d[k+3]=A/257}
          if(words){
            if(mask)words[i]=A;
            else{
              const j=i*4;words[j]=R;words[j+1]=G;words[j+2]=B;words[j+3]=A;
              if(A>128&&A<65407)partial=true;
            }
          }
        }
      }
      if(d)c.putImageData(img,dx,dy+top);
    }
    if(!hi)return null;
    const src={w,h,data:words};
    // Only the image that populated this exact canvas can supply hidden
    // color. A layered file's optional merged preview can be out of date.
    if(c&&a&&!mask)src.hiddenRGB=true;
    if(partial&&c&&dx>=0&&dy>=0&&dx+w<=canvas.width&&dy+h<=canvas.height){
      reserve(w*h*4);
      src.preview=c.getImageData(dx,dy,w,h).data;
    }
    return src;
  }
  function planar(canvas,rect,depth,original,onlyMask=false){
    const {w,h,x=0,y=0,ox=0,oy=0}=rect;
    const c=canvas.getContext("2d"),num=onlyMask?1:4,step=depth/8;
    const channels=Array.from({length:num},()=>new Uint8Array(w*h*step));
    const high=step===2?original:null;
    const [a,b,d,e]=high?.axis||unit;
    for(let top=0,stride=rowsPerStrip(w);top<h;top+=stride){
      const n=Math.min(stride,h-top),p=c.getImageData(x-ox,y+top-oy,w,n).data;
      for(let j=0,i=0;j<n;j++)for(let k=0;k<w;k++,i+=4){
        const dest=((top+j)*w+k)*step;
        if(step===1){
          if(onlyMask)channels[0][dest]=p[i+3];
          else for(let channel=0;channel<4;channel++)channels[channel][dest]=p[i+channel];
          continue;
        }
        const tx=x+k-(high?.x||0),ty=y+top+j-(high?.y||0);
        const u=a*tx+b*ty,v=d*tx+e*ty;
        const same=high&&u>=0&&u<high.w&&v>=0&&v<high.h;
        const src=same?(v*high.w+u)*num:-1;
        const alphaMatches=same&&(onlyMask||Math.round(high.data[src+3]/257)===p[i+3]);
        for(let channel=0;channel<num;channel++){
          const dst=channels[channel],value=p[i+(onlyMask?3:channel)],at=src+channel;
          const exact=alphaMatches&&(high.hiddenRGB&&p[i+3]===0||(high.preview?.[at]??Math.round(high.data[at]/257))===value);
          const word=exact?high.data[at]:value*257;
          dst[dest]=word>>>8;dst[dest+1]=word;
        }
      }
    }
    if(step===1&&!onlyMask&&original?.corrections)restoreRGB(channels,original,x,y,w,h);
    return channels;
  }
  // Large documents may be several gigabytes long. Seek past the layer
  // section using Blob.slice, then read just the rows needed for a composite
  // copy. Never materialize the original file or create its full canvas.
  async function readSlice(file,offset,n){
    check(n>=0&&offset>=0&&n<=file.size-offset);
    const buf=await file.slice(offset,offset+n).arrayBuffer();
    check(buf.byteLength===n);
    return new Uint8Array(buf);
  }
  async function readCopy(file,info,rect,signal){
    const {w,h,channels,depth,large}=info,{x,y,width,height,outW,outH}=rect;
    check([x,y,width,height,outW,outH].every(Number.isSafeInteger)&&x>=0&&y>=0&&width>0&&height>0&&
      width+x<=w&&height+y<=h&&fits(outW,outH)&&outW<=width&&outH<=height&&outW*outH<=16000000,"合成副本尺寸无效");
    const alive=()=>{if(signal?.aborted)throw new DOMException("已取消","AbortError")};
    alive();
    let p=26;
    for(let i=0;i<3;i++){
      const wide=large&&i===2,step=wide?8:4;
      const n=lengthAt(new DataView((await readSlice(file,p,step)).buffer),0,wide);
      p+=step;check(n<=file.size-p);p+=n;
    }
    const missing="文件中没有可用的合成图，请先在 Photoshop 中启用最大兼容性并另存";
    check(p+2<=file.size,missing);
    const comp=new DataView((await readSlice(file,p,2)).buffer).getUint16(0);p+=2;
    const count=Math.min(channels,4),rowBytes=w*depth/8;
    const result=Array.from({length:count},()=>depth===16?new Uint16Array(outW*outH):new Uint8Array(outW*outH));
    const xs=Uint32Array.from({length:outW},(_,i)=>Math.min(width-1,Math.floor((i+.5)*width/outW))+x);
    const rowAt=j=>Math.min(height-1,Math.floor((j+.5)*height/outH))+y;
    const save=(c,j,line)=>{
      const plane=result[c],dest=j*outW;
      for(let i=0;i<outW;i++)plane[dest+i]=line[xs[i]];
    };
    if(comp<2){
      const step=large?4:2;
      let table;
      if(comp===1){
        table=new DataView((await readSlice(file,p,h*count*step)).buffer);
        p+=h*channels*step;
      }else check(rowBytes*h*channels<=file.size-p,missing);
      // Coalesce adjacent ranges. A panorama with thousands of short rows
      // should require only a handful of Blob reads, not one read per line.
      const row=new Uint8Array(rowBytes);
      let block=null,start=-1;
      for(let c=0;c<count;c++){
        for(let j=0,k=0;j<h;j++){
          const idx=(c*h+j)*step;
          const n=comp===0?rowBytes:large?table.getUint32(idx):table.getUint16(idx);
          check(n<=file.size-p&&n<=4*rowBytes+512,badPixels);
          if(k<outH&&j===rowAt(k)){
            alive();
            if(!block||p+n>start+block.length){
              start=p;block=await readSlice(file,p,Math.min(file.size-p,Math.max(n,1024*1024)));
            }
            if(comp===1)unpackRow(block,p-start,p-start+n,row);
            else row.set(block.subarray(p-start,p-start+n));
            save(c,k++,samples(row,w,depth,false));
          }
          p+=n;
        }
      }
    }else if(comp===2||comp===3){
      check(channels*h*rowBytes<=limit,"PSD ZIP 合成图解压超过 1 GiB，请先转换为 RLE 压缩");
      const stream=inflate(new ReadableStream({async pull(controller){
        if(p===file.size){controller.close();return}
        const n=Math.min(file.size-p,16384);
        controller.enqueue(await readSlice(file,p,n));p+=n;
      }}));
      let offset=0,index=0,k=0;
      const row=new Uint8Array(rowBytes);
      try{
        for(;;){
          alive();
          const {done,value}=await stream.read();if(done)break;
          for(let i=0;i<value.length;){
            const c=Math.floor(index/h),j=index%h,n=Math.min(rowBytes-offset,value.length-i);
            check(c<channels,damaged);
            const keep=c<count&&k<outH&&rowAt(k)===j;
            if(keep)row.set(value.subarray(i,i+n),offset);
            offset+=n;i+=n;
            if(offset===rowBytes){
              if(keep)save(c,k++,samples(row,w,depth,comp===3));
              index++;offset=0;if(j+1===h)k=0;
            }
          }
        }
        check(index===h*channels&&!offset,missing);
      }finally{await stream.cancel().catch(()=>{});stream.releaseLock()}
    }else throw Error("暂不支持该 PSD 图像压缩方式");
    alive();
    if(count===4)result[-1]=result[3];
    return result;
  }
  return {header,open,readCopy,fits,limit,CapacityError,wireBlock,projectWriter,projectReader,unpackPixels,rememberRGB,planar,place};
}
