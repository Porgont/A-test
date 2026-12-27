// A smart filter keeps its write mask in source coordinates. The filter stack
// can then be re-rendered, moved and copied without referring to the current
// document selection. A missing mask means the entire source is writable.
const psFilterScopes=(()=>{
  const refs=new WeakMap();
  let nextId=0,recent=null;
  function id(scope){
    if(!scope)return 0;
    if(!refs.has(scope))refs.set(scope,++nextId);
    return refs.get(scope);
  }
  function create(mask,channel,lock){
    channel=[0,1,2].includes(channel)?channel:-1;
    if(!mask&&channel<0&&!lock)return;
    return Object.freeze({mask:mask||undefined,channel,lock:!!lock});
  }
  // Map a document-space selection to an immutable source-space canvas.
  // For an existing mesh, sample at the very same UV positions used to draw it.
  function mapMask(mask,w,h,matrix,map){
    const canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;
    const ctx=canvas.getContext("2d",{willReadFrequently:true});
    if(!map){
      const inverse=matrix.inverse();
      if(!Number.isFinite(inverse.a))return canvas;
      ctx.setTransform(inverse);ctx.drawImage(mask,0,0);ctx.resetTransform();
      return canvas;
    }
    const mw=mask.width,mh=mask.height,src=mask.getContext("2d").getImageData(0,0,mw,mh).data;
    const read=(x,y)=>x<0||x>=mw||y<0||y>=mh?0:src[(y*mw+x)*4+3];
    for(let top=0;top<h;top+=128){
      const rows=Math.min(h-top,128),img=ctx.createImageData(w,rows);
      for(let y=0,k=3;y<rows;y++)for(let x=0;x<w;x++,k+=4){
        const p=map((x+.5)/w,(top+y+.5)/h),u=p.x-.5,v=p.y-.5;
        const a=Math.floor(u),b=Math.floor(v),dx=u-a,dy=v-b;
        img.data[k]=(read(a,b)*(1-dx)+read(a+1,b)*dx)*(1-dy)+(read(a,b+1)*(1-dx)+read(a+1,b+1)*dx)*dy;
      }
      ctx.putImageData(img,0,top);
    }
    return canvas;
  }
  function prepare(scope,w,h){
    if(!scope)return;
    const {channel,lock,mask}=scope;
    if(!mask)return {channel,lock};
    if(recent?.ref.deref()===mask&&recent.w===w&&recent.h===h)return {channel,lock,alpha:recent.alpha};
    let c=mask;
    if(w!==c.width||h!==c.height){
      c=document.createElement("canvas");c.width=w;c.height=h;
      const cx=c.getContext("2d",{willReadFrequently:true});
      cx.imageSmoothingQuality="high";cx.drawImage(mask,0,0,w,h);
    }
    const alpha=new Uint8Array(w*h),ctx=c.getContext("2d");
    for(let y=0,j=0;y<h;y+=160){
      const data=ctx.getImageData(0,y,w,Math.min(160,h-y)).data;
      for(let i=3;i<data.length;i+=4)alpha[j++]=data[i];
    }
    if(c!==mask)c.width=c.height=1;
    // Only cache preview coverage. Never pin an original mask or a large scan.
    if(w*h<=1600000&&typeof WeakRef==="function")recent={ref:new WeakRef(mask),w,h,alpha};
    return {channel,lock,alpha};
  }
  function blend(scope,src,out){
    if(!scope)return out;
    const {channel,lock,alpha}=scope;
    for(let i=0,j=0;i<out.length;i+=4,j++){
      const m=alpha?alpha[j]:255;
      if(channel>=0){
        const k=i+channel,value=out[k];
        for(let z=0;z<4;z++)out[i+z]=src[i+z];
        if(m&&src[i+3])out[k]=src[k]+(value-src[k])*m/255;
      }else if(!m){
        for(let z=0;z<4;z++)out[i+z]=src[i+z];
      }else if(m!==255){
        const a=out[i+3]*m,b=src[i+3]*(255-m),sum=a+b;
        for(let z=0;z<3;z++)out[i+z]=sum?(a*out[i+z]+b*src[i+z])/sum:0;
        out[i+3]=lock?src[i+3]:sum/255;
      }else if(lock){
        if(!out[i+3])for(let z=0;z<3;z++)out[i+z]=src[i+z];
        out[i+3]=src[i+3];
      }
    }
    return out;
  }
  return {id,create,mapMask,prepare,blend};
})();
