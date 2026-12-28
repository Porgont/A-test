// Sample full-width bands of adjacent rows. This keeps both phases of fine
// stripes, without averaging their colors or reading back an entire large view.
function psPhotoHistogramBands(w,h){
  const limit=Math.floor(262144/w);
  if(h<=limit)return [[0,h]];
  const count=Math.min(32,Math.max(2,Math.floor(limit/2)));
  const rows=2*Math.max(1,Math.floor(limit/(count*2)));
  return Array.from({length:count},(_,i)=>[Math.round(i*(h-rows)/(count-1)),rows]);
}

/* Camera adjustments work on sRGB/RGBA. This same pure kernel also runs in the
   preview worker, on a 1:1 crop and when a smart object is re-rendered. */
// Preserve exposure headroom for later tone adjustments. Both workers copy
// this function verbatim, so preview and full-resolution output share it.
function psPhotoContrast(x,ct){
  if(ct===1||x<=0||x>=255)return x;
  const v=x/255,d=ct-1,base=Math.max(-.75,Math.min(.45,d));
  const y=v+base*4*v*(1-v)*(v-.5);
  if(base===d)return y*255;
  // Extend the original curve with a second monotone S-curve. Even at
  // maximum contrast and dehaze, its strength stays below the .5 limit.
  const extra=(d-base)*.5;
  return (y+extra*4*y*(1-y)*(y-.5))*255;
}
function psPhotoProcess(src,w,h,p,r=null,progress=null){
  const x0=r?.x||0,y0=r?.y||0,cw=r?.w||w,ch=r?.h||h;
  const out=new Uint8ClampedArray(cw*ch*4);
  function num(key,min=-100,max=100,fallback=0){
    const v=Number(p[key]);return Number.isFinite(v)?Math.max(min,Math.min(max,v)):fallback;
  }
  const ev=Math.pow(2,num("exposure",-5,5)/2.2);
  const temperature=num("temperature")*.003,tint=num("tint")*.002;
  const red=ev*Math.exp(temperature+tint*.5),green=ev*Math.exp(-tint),blue=ev*Math.exp(-temperature+tint*.5);
  const contrast=1+num("contrast")*.008,sat=1+num("saturation")*.01;
  const light=num("luminance",0)*.01,chroma=num("colorNoise",0)*.01,detail=num("detail",0,100,50)*.01;
  const sharpen=num("sharpen",0,150)*.012,removeCA=p.removeCA===true||p.removeCA===1;
  const smooth=light||chroma||sharpen||removeCA;
  const dist=num("distortion")*.002,vignette=num("vignette")*.01,mid=num("midpoint",0,100,50);
  const manualR=num("redCyan")*.00005,manualB=num("blueYellow")*.00005;
  const profile=p.enabled===true?PS_LENS_DATA.find(d=>d.model===p.lens):null;
  const focal=num("focal",1,2400,profile?.distortion[0][0]||35);
  function coefficients(series){
    const next=series.findIndex(row=>row[0]>=focal);
    if(next<=0)return series[next<0?series.length-1:next].slice(1);
    const low=series[next-1],high=series[next],f=(focal-low[0])/(high[0]-low[0]);
    return high.slice(1).map((v,i)=>low[i+1]*(1-f)+v*f);
  }
  const [a,b,c]=profile?coefficients(profile.distortion):[0,0,0];
  const [vr,br,cr,vb,bb,cb]=removeCA&&profile?.tca?coefficients(profile.tca):[1,0,0,1,0,0];
  const amount=num("profileStrength",0,200,100)*.01;
  // Lensfun PA data is aperture dependent. Choose the closest measured f-stop.
  const aperture=num("aperture",0,128);
  const metric=row=>Math.abs(Math.log(row[0]/focal))+Math.abs(Math.log(row[1]/aperture));
  const shade=aperture&&profile?.shade?.reduce((v,q)=>metric(q)<metric(v)?q:v)?.slice(1);
  const shadeAmount=shade?num("shadeStrength",0,200,100)*.01:0;
  const cx=(w-1)*.5,cy=(h-1)*.5,diag2=Math.max(1,(w*w+h*h)*.25),rad=2/Math.min(w,h);
  // A photographic effect can follow the crop. Optical corrections and the
  // manual Camera Raw lens vignette always use the full sensor coordinates.
  const frame=p.effectFrame;
  const scale=num("scale",100,180,100)*.01;
  const tca=vr!==1||vb!==1||br||bb||cr||cb||manualR||manualB;
  const geometric=dist||profile&&amount||scale!==1||tca;
  const geometry=(d2,rr)=>1+dist*d2+amount*(((a*rr+b)*rr+c)*rr-a-b-c);
  // Find a common scale for RGB. Sampling the perimeter avoids empty slivers
  // even when the cubic fit is not monotonic between the edge and corner.
  let zoom=scale;
  if(geometric){
    for(let n=0;n<=40;n++)for(let i=0;i<2;i++){
      const x=i?cx:cx*n/40,y=i?cy*n/40:cy,s=x*x+y*y,D=s/diag2,R=Math.min(1.86,Math.sqrt(s)*rad);
      const chromatic=Math.max(1,vr+br*R*R+cr*R+manualR*D,vb+bb*R*R+cb*R+manualB*D);
      zoom=Math.max(zoom,scale*geometry(D,R)*chromatic);
    }
  }
  // Premultiplied interpolation keeps transparent PNG edges free of dark fringes.
  function sample(x,y,k){
    x=Math.max(0,Math.min(w-1,x));y=Math.max(0,Math.min(h-1,y));
    const u=x|0,v=y|0,fx=x-u,fy=y-v,i=4*(v*w+u),j=u===w-1?i:i+4,step=v===h-1?0:w*4;
    const A=(1-fx)*(1-fy)*src[i+3],B=fx*(1-fy)*src[j+3],C=(1-fx)*fy*src[i+step+3],D=fx*fy*src[j+step+3];
    const alpha=A+B+C+D;
    if(k===3||!alpha)return alpha;
    return (src[i+k]*A+src[j+k]*B+src[i+step+k]*C+src[j+step+k]*D)/alpha;
  }
  const luma=(i)=>(54*src[i]+183*src[i+1]+19*src[i+2])/256;
  const threshold=4+light*35+(1-detail)*18,colorThresh=17+chroma*45;
  const lumWeight=new Float32Array(256),colorWeight=new Float32Array(256);
  for(let i=0;i<256;i++){
    lumWeight[i]=Math.exp(-i*i/(threshold*threshold));
    colorWeight[i]=Math.exp(-i*i/(colorThresh*colorThresh));
  }
  // A wider kernel for colour preserves fine luminance detail.
  const radius=chroma>.25||light>.45?2:1;
  for(let yy=0;yy<ch;yy++){
    const y=y0+yy,dy=y-cy;
    if(progress&&yy%96===0)progress(yy/ch);
    for(let xx=0;xx<cw;xx++){
      const x=x0+xx,dx=x-cx,j=(yy*cw+xx)*4;
      let sx=x,sy=y,i=4*(y*w+x),rr=src[i],gg=src[i+1],bbv=src[i+2],alpha=src[i+3];
      const d2=(dx*dx+dy*dy)/diag2;
      if(geometric){
        const D=d2/(zoom*zoom),R=Math.min(1.86,Math.sqrt(D*diag2)*rad),factor=geometry(D,R)/zoom;
        const fr=factor*(vr+br*R*R+cr*R+manualR*D),fb=factor*(vb+bb*R*R+cb*R+manualB*D);
        sx=cx+dx*factor;sy=cy+dy*factor;
        rr=sample(cx+dx*fr,cy+dy*fr,0);gg=sample(sx,sy,1);bbv=sample(cx+dx*fb,cy+dy*fb,2);alpha=sample(sx,sy,3);
        sx=Math.max(0,Math.min(w-1,Math.round(sx)));sy=Math.max(0,Math.min(h-1,Math.round(sy)));i=4*(sy*w+sx);
      }
      out[j+3]=alpha;
      if(!alpha)continue;
      if(smooth){
        const center=(54*rr+183*gg+19*bbv)/256;
        let lum=0,wl=0,rc=0,bc=0,wc=0,blur=0,wb=0,lo=center,hi=center;
        const x1=Math.max(0,sx-radius),x2=Math.min(w-1,sx+radius),y1=Math.max(0,sy-radius),y2=Math.min(h-1,sy+radius);
        for(let v=y1;v<=y2;v++){
          let ptr=(v*w+x1)*4;
          for(let u=x1;u<=x2;u++,ptr+=4){
            const ds=(u-sx)*(u-sx)+(v-sy)*(v-sy);
            if(ds>5||!src[ptr+3])continue;
            const d=luma(ptr),error=Math.abs(d-center)|0,wt=src[ptr+3]/(1+ds);
            const a=wt*lumWeight[error],b=wt*colorWeight[error];
            lum+=a*d;wl+=a;rc+=b*(src[ptr]-d);bc+=b*(src[ptr+2]-d);wc+=b;
            if(ds<=2){blur+=d*wt;wb+=wt;lo=Math.min(lo,d);hi=Math.max(hi,d)}
          }
        }
        let diff=wl?light*(lum/wl-center):0;
        if(wb&&sharpen)diff+=sharpen*Math.max(-48,Math.min(48,center-blur/wb))*(1-light*.75);
        let dr=0,db=0;
        if(wc){
          const edge=removeCA?Math.min(1,Math.max(0,(hi-lo-35)/100)):0;
          const mix=chroma+(1-chroma)*edge*.78;
          dr=mix*(rc/wc-rr+center);db=mix*(bc/wc-bbv+center);
          // Residual magenta fringing on high-contrast edges.
          if(edge>0){const fringe=Math.max(0,Math.min(rr,bbv)-gg-8)*edge*.65;dr-=fringe;db-=fringe}
        }
        rr+=diff+dr;gg+=diff-(54*dr+19*db)/183;bbv+=diff+db;
      }
      let gain=1;
      if(vignette){
        const radius2=frame?Math.min(1,((x-frame[0])**2+(y-frame[1])**2)/frame[2]):d2;
        gain=Math.pow(2,vignette*Math.pow(radius2,.45+mid*.025)*1.3);
      }
      if(shadeAmount){
        const t=d2/(zoom*zoom),falloff=Math.max(.18,1+t*(shade[1]+t*(shade[2]+t*shade[3])));
        gain*=Math.pow(1/falloff,shadeAmount*.65);
      }
      rr*=gain*red;gg*=gain*green;bbv*=gain*blue;
      const l=(54*rr+183*gg+19*bbv)/256;
      out[j]=psPhotoContrast((rr-l)*sat+l,contrast);
      out[j+1]=psPhotoContrast((gg-l)*sat+l,contrast);
      out[j+2]=psPhotoContrast((bbv-l)*sat+l,contrast);
    }
  }
  return out;
}

const PS_RAW_FILES=/\.(arw|sr2|srf|dng|cr2|cr3|crw|nef|nrw|raf|rw2|orf|pef|srw|iiq|3fr|fff|rwl|dcr|erf|mos|mrw|kdc|x3f)$/i;

// Only collect optical metadata, never the GPS, owner or serial-number tags.
function psPhotoMeta(o={}){
  const text=s=>typeof s==="string"?s.replace(/[\x00-\x1f<>]/g,"").trim().slice(0,100):"";
  const n=x=>Number.isFinite(+x)&&+x>0&&+x<1e7?+x:0;
  return {make:text(o.make),model:text(o.model),lens:text(o.lens),aperture:n(o.aperture),focal:n(o.focal),iso:n(o.iso)};
}
function psMatchLens(meta){
  const key=s=>(s||"").toLowerCase().replace(/^sony(\s+corporation)?\s*/,"").replace(/\s*\(sel.*$/,"").replace(/[\s/.-]/g,"");
  const name=key(meta?.lens);
  if(!name||meta?.make&&!/^sony\b/i.test(meta.make))return null;
  const lens=PS_LENS_DATA.find(p=>key(p.model)===name||key(p.model.match(/\((SEL\w+)\)/i)?.[1])===name);
  return lens&&(!meta.focal||meta.focal>=lens.distortion[0][0]-1&&meta.focal<=lens.distortion.at(-1)[0]+1)?lens:null;
}
async function psReadPhotoMeta(file){
  try{
    const d=new DataView(await file.slice(0,524288).arrayBuffer()),end=d.byteLength;
    let base=-1,limit=end;
    if(d.getUint16(0)===0xffd8){
      for(let off=2;off+10<end&&d.getUint8(off)===255;){
        const tag=d.getUint8(off+1),len=d.getUint16(off+2);
        if(tag===0xda||len<2)break;
        if(tag===0xe1&&len>=16&&d.getUint32(off+4)===0x45786966&&d.getUint16(off+8)===0){base=off+10;limit=Math.min(end,off+2+len);break}
        off+=len+2;
      }
    }else if(d.getUint32(0)===0x89504e47){
      for(let off=8;off+12<end;){
        const len=d.getUint32(off);
        if(d.getUint32(off+4)===0x65584966){base=off+8;limit=Math.min(end,base+len);break}
        off+=len+12;
      }
    }
    if(base<0||base+8>limit)return null;
    const le=d.getUint16(base)===0x4949,u16=k=>d.getUint16(k,le),u32=k=>d.getUint32(k,le);
    if(u16(base+2)!==42)return null;
    const o={};
    function readIFD(offset,sub=false){
      if(offset<8||base+offset+2>limit)return;
      const n=Math.min(u16(base+offset),1024);
      for(let i=0,pos=base+offset+2;i<n&&pos+12<=limit;i++,pos+=12){
        const tag=u16(pos),type=u16(pos+2),count=u32(pos+4),ptr=pos+8;
        if(!sub&&tag===0x8769&&type===4&&count===1){readIFD(u32(ptr),true);continue}
        const k=({271:"make",272:"model",0xa434:"lens",0x829d:"aperture",0x920a:"focal",0x8827:"iso"})[tag];
        if(!k||!count||count>256)continue;
        if(type===2){
          const start=count<=4?ptr:base+u32(ptr);
          if(start+count<=limit)o[k]=new TextDecoder().decode(new Uint8Array(d.buffer,start,count));
        }else if(type===5&&count===1){
          const q=base+u32(ptr);
          if(q+8<=limit&&u32(q+4))o[k]=u32(q)/u32(q+4);
        }else if(type===3&&count===1)o[k]=u16(ptr);
      }
    }
    readIFD(u32(base+4));return psPhotoMeta(o);
  }catch{return null}
}

// The distributed module worker contains the Emscripten glue. Use Blob URLs
// for file: so the offline single-page copy never fetches any dependencies.
async function psReadRaw(file,signal,stage,half=false){
  const max=256*1024*1024;
  if(!file.size||file.size>max)throw Error("RAW 文件需小于 256 MB");
  const cancel=()=>new DOMException("Canceled","AbortError");
  const dir="assets/vendor/libraw/",js=dir+"ps-raw-worker.js",wasm=dir+"libraw.wasm";
  let worker,url=js,abort;
  try{
    stage("正在载入本地 RAW 解码器");
    if(ToolAssets.local){
      await Promise.all([ToolAssets.prepare(js),ToolAssets.prepare(wasm)]);
      // file: pages have an opaque origin. Module workers and a second fetch
      // of a Blob URL can both be blocked there. Bootstrap the pinned worker
      // as a classic worker and pass the binary in its first message.
      const code=new TextDecoder().decode(ToolAssets.bytes(js))
        .replace('new URL("libraw.wasm",import.meta.url).href','"libraw.wasm"')
        .replaceAll("import.meta.url","self.location.href")
        .replace("await Kt()","await Kt({wasmBinary:rawBinary})");
      if(!code.includes("wasmBinary:rawBinary"))throw Error("此浏览器未能启动 RAW 解码器");
      url=URL.createObjectURL(new Blob(["self.onmessage=({data:rawBinary})=>{\n",code,"\n};"],{type:"text/javascript"}));
    }
    if(signal.aborted)throw cancel();
    const bytes=new Uint8Array(await file.arrayBuffer());
    if(signal.aborted)throw cancel();
    worker=ToolAssets.local?new Worker(url):new Worker(url,{type:"module"});
    if(ToolAssets.local)worker.postMessage(ToolAssets.bytes(wasm));
    let id=0,rejectCall;
    abort=()=>{worker.terminate();rejectCall?.(cancel())};
    signal.addEventListener("abort",abort,{once:true});
    function call(fn,args,transfer=[]){
      return new Promise((resolve,reject)=>{
        if(signal.aborted){reject(cancel());return}
        rejectCall=reject;
        worker.onerror=e=>{e.preventDefault();reject(Error("此浏览器未能启动 RAW 解码器"))};
        worker.onmessageerror=()=>reject(Error("RAW 像素读取失败"));
        worker.onmessage=({data})=>{
          if(data?.id!==id)return;
          if(Object.prototype.hasOwnProperty.call(data,"error"))reject(Error("无法解码该 RAW，请检查相机型号、压缩方式或文件完整性"));
          else resolve(data.out);
        };
        worker.postMessage({id:++id,fn,args},transfer);
      });
    }
    stage("正在读取相机和镜头信息");
    await call("open",[bytes,{useCameraWb:true,outputColor:1,outputBps:8,userQual:3,halfSize:!!half}],[bytes.buffer]);
    const m=await call("metadata",[true]);
    if(!m?.width||!m.height)throw Error("RAW 像素读取失败");
    if(m.width*m.height>(half?240:60)*1e6||Math.max(m.width,m.height)>(half?32768:16384))throw Error("照片尺寸过大，请尝试半尺寸解码");
    const meta=psPhotoMeta({make:m.camera_make,model:m.camera_model,lens:m.lens?.Lens||m.lens?.makernotes?.Lens||m.lens?.Makernotes?.Lens,aperture:m.aperture,focal:m.focal_len,iso:m.iso_speed});
    stage("正在显影原始像素");
    const {width:w,height:h,colors:n,bits,data}=await call("imageData",[]);
    if(bits!==8||![1,3,4].includes(n)||!w||!h||w*h>60e6||Math.max(w,h)>16384||data?.length!==w*h*n)throw Error("RAW 像素读取失败");
    worker.terminate();
    const rgba=new Uint8ClampedArray(w*h*4);
    for(let j=0,k=0;j<rgba.length;j+=4,k+=n){
      rgba[j]=data[k];rgba[j+1]=data[n===1?k:k+1];rgba[j+2]=data[n===1?k:k+2];rgba[j+3]=255;
    }
    return {meta,image:new ImageData(rgba,w,h)};
  }finally{
    if(abort)signal.removeEventListener("abort",abort);
    worker?.terminate();if(url!==js)URL.revokeObjectURL(url);
  }
}
