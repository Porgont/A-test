// Pixel storage for large layered documents. The document stays at native resolution.
// Each attached patch is immutable. A pixel-writing tool gets a private, full canvas
// on first access. Changes to position and document history can share the source.
function createPsLayerPixels(makeCanvas){
  const placed=new WeakMap(),localBounds=new WeakMap(),thumbs=new WeakMap();
  function worthwhile(w,h,count=1){
    return w*h>=4000000||w*h*count>=48000000;
  }
  function patch(canvas,x,y,width,height){
    return {canvas,x,y,width,height};
  }
  function read(l){return placed.get(l)}
  function freeze(l){
    const r=read(l);
    if(r?.editing)delete r.editing;
    return r;
  }
  // The alpha plane is already available when decoding a PSD. Measure it here
  // rather than reading back a canvas for every snap target on the first drag.
  const solid=new WeakSet();
  function measureAlpha(c,a){
    const w=c.width,h=c.height;
    let x0=w,y0=h,x1=-1,y1=-1,hasGaps=false;
    for(let y=0;y<h;y++){
      const row=y*w;
      let x=0;while(x<w&&a[row+x]<=6)x++;
      if(x===w){hasGaps=true;continue}
      let end=w-1;while(end>x&&a[row+end]<=6)end--;
      if(!hasGaps){
        if(x||end!==w-1)hasGaps=true;
        else for(let i=row;i<row+w;i++)if(a[i]<=6){hasGaps=true;break}
      }
      x0=Math.min(x0,x);x1=Math.max(x1,end);y0=Math.min(y0,y);y1=y;
    }
    if(!hasGaps)solid.add(c);
    localBounds.set(c,x1<0?null:{x:x0,y:y0,w:x1-x0+1,h:y1-y0+1});
  }
  function clip(r,dirty=null){
    const x=Math.max(0,r.x,dirty?dirty.x:0),y=Math.max(0,r.y,dirty?dirty.y:0);
    const right=Math.min(r.width,r.x+r.canvas.width,dirty?dirty.x+dirty.w:r.width);
    const bottom=Math.min(r.height,r.y+r.canvas.height,dirty?dirty.y+dirty.h:r.height);
    return right>x&&bottom>y?{x,y,w:right-x,h:bottom-y}:null;
  }
  function draw(ctx,r,dirty=null){
    const b=clip(r,dirty);
    if(b)ctx.drawImage(r.canvas,b.x-r.x,b.y-r.y,b.w,b.h,b.x,b.y,b.w,b.h);
  }
  function full(r){
    const canvas=makeCanvas(r.width,r.height);
    draw(canvas.getContext("2d"),r);
    return canvas;
  }
  function own(l,canvas,ctx){
    placed.delete(l);
    Object.defineProperties(l,{
      canvas:{value:canvas,writable:true,configurable:true,enumerable:true},
      ctx:{value:ctx,writable:true,configurable:true,enumerable:true}
    });
  }
  function expand(l){
    const r=read(l);
    const canvas=full(r);
    if(!l.backing&&(r.x<0||r.y<0||r.x+r.canvas.width>r.width||r.y+r.canvas.height>r.height)){
      // Keep any off-canvas portion when a translated layer is painted on.
      const x=Math.min(0,r.x),y=Math.min(0,r.y);
      const w=Math.max(r.width,r.x+r.canvas.width)-x,h=Math.max(r.height,r.y+r.canvas.height)-y;
      if(w<=32767&&h<=32767&&w*h<=Math.max(64000000,r.width*r.height*2)){
        const c=makeCanvas(w,h);c.getContext("2d").drawImage(r.canvas,r.x-x,r.y-y);
        l.backing={x,y,canvas:c,mask:null};
      }
    }
    own(l,canvas,canvas.getContext("2d"));
    return canvas;
  }
  const props={
    canvas:{configurable:true,enumerable:true,get(){return expand(this)},set(canvas){own(this,canvas,canvas?.getContext("2d"))}},
    ctx:{configurable:true,enumerable:true,get(){return expand(this).getContext("2d")},set(ctx){own(this,ctx?.canvas,ctx)}}
  };
  function attach(l,r){
    if(!placed.has(l))Object.defineProperties(l,props);
    placed.set(l,r);
    l._thumbCache=null;
    return l;
  }
  function copyProps(l){
    if(!read(l))return {...l};
    const out={};
    for(const k of Object.keys(l))if(k!=="canvas"&&k!=="ctx")out[k]=l[k];
    return out;
  }
  function bounds(r,measure,visible=false){
    const c=r.canvas;
    if(!localBounds.has(c))localBounds.set(c,measure(c,true));
    const b=localBounds.get(c);
    if(!b)return null;
    const box={x:r.x+b.x,y:r.y+b.y,w:b.w,h:b.h};
    return visible?clip(r,box):box;
  }
  function at(r,x,y,w=1,h=1,minAlpha=6){
    const b=clip(r,{x,y,w,h});
    if(!b)return false;
    const a=r.canvas.getContext("2d").getImageData(b.x-r.x,b.y-r.y,b.w,b.h).data;
    for(let i=3;i<a.length;i+=4)if(a[i]>minAlpha)return true;
    return false;
  }
  function thumbnail(r,dest){
    const c=dest.getContext("2d");
    c.clearRect(0,0,dest.width,dest.height);
    let t=thumbs.get(r);
    if(!t||t.width!==dest.width||t.height!==dest.height){
      t=makeCanvas(dest.width,dest.height);
      const g=t.getContext("2d"),k=Math.min(dest.width/r.width,dest.height/r.height);
      const w=Math.max(1,Math.round(r.width*k)),h=Math.max(1,Math.round(r.height*k));
      g.imageSmoothingQuality="high";
      g.translate(Math.floor((dest.width-w)/2),Math.floor((dest.height-h)/2));g.scale(w/r.width,h/r.height);
      draw(g,r);thumbs.set(r,t);
    }
    c.drawImage(t,0,0);
  }
  // Older local snapshots contain full-sized transparent PNGs even for tiny
  // labels. Scan in bounded strips, preserving all alpha levels including 1/255.
  function trim(src){
    const w=src.width,h=src.height,step=Math.max(1,Math.min(h,Math.floor(524288/w)));
    const band=makeCanvas(w,step),c=band.getContext("2d",{willReadFrequently:true});
    let x0=w,y0=h,x1=0,y1=0;
    for(let y=0;y<h;y+=step){
      const rows=Math.min(step,h-y);
      c.clearRect(0,0,w,step);c.drawImage(src,0,y,w,rows,0,0,w,rows);
      const a=c.getImageData(0,0,w,rows).data;
      for(let j=0;j<rows;j++){
        const start=j*w*4+3;
        let x=0;while(x<w&&!a[start+x*4])x++;
        if(x===w)continue;
        if(x<x0)x0=x;
        let right=w;while(right>x1&&right>x&&!a[start+(right-1)*4])right--;
        x1=Math.max(x1,right);y0=Math.min(y0,y+j);y1=y+j+1;
      }
      if(x0===0&&x1===w&&y0===0&&y1>h*.8){y1=h;break}
    }
    band.width=1;
    if(x1<=x0||y1<=y0)return patch(makeCanvas(1,1),0,0,w,h);
    const out=makeCanvas(x1-x0,y1-y0);
    out.getContext("2d").drawImage(src,x0,y0,out.width,out.height,0,0,out.width,out.height);
    return patch(out,x0,y0,w,h);
  }
  return {read,freeze,measureAlpha,solid:c=>solid.has(c),patch,attach,copyProps,draw,at,clip,full,bounds,thumbnail,trim,worthwhile};
}
