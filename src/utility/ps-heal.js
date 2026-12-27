// Heal a complete painted area, never a chain of stamps sampled from earlier repairs.
// The stroke and its halo are split into bounded tiles. A full-resolution photo need
// not be cloned to remove a speck, and a long diagonal only visits crossed tiles.
function psHealStroke({ctx,composite,sourceMode,points,path,size,hard,selection,alphaLock,makeCanvas,channel=-1}){
  const W=ctx.canvas.width,H=ctx.canvas.height,r=size/2,chunk=Math.max(384,Math.ceil(r*2)),
    pad=Math.max(24,Math.ceil(2.5*r)+5);
  const cells=new Map(),cols=Math.ceil(W/chunk);
  function add(x,y){
    const x0=Math.max(0,Math.floor(x-r-2)),y0=Math.max(0,Math.floor(y-r-2));
    const x1=Math.min(W,Math.ceil(x+r+2)),y1=Math.min(H,Math.ceil(y+r+2));
    for(let by=Math.floor(y0/chunk);by*chunk<y1;by++)for(let bx=Math.floor(x0/chunk);bx*chunk<x1;bx++){
      const id=by*cols+bx,a=Math.max(bx*chunk,x0),b=Math.max(by*chunk,y0);
      const c=Math.min(x1,(bx+1)*chunk),d=Math.min(y1,(by+1)*chunk);
      const old=cells.get(id);
      if(old){old.x=Math.min(old.x,a);old.y=Math.min(old.y,b);old.right=Math.max(old.right,c);old.bottom=Math.max(old.bottom,d)}
      else cells.set(id,{x:a,y:b,right:c,bottom:d});
    }
  }
  for(let j=0;j<points.length;j++){
    const p=points[j],a=points[j-1]||p;
    const n=Math.max(1,Math.ceil(Math.hypot(p.x-a.x,p.y-a.y)/Math.max(1,r*.7)));
    for(let k=1;k<=n;k++)add(a.x+(p.x-a.x)*k/n,a.y+(p.y-a.y)*k/n);
  }
  const patches=[],canvas=makeCanvas(1,1),c=canvas.getContext("2d",{willReadFrequently:true});
  let sampled=false,hit=false;
  for(const tile of cells.values()){
    const x=Math.max(0,tile.x-pad),y=Math.max(0,tile.y-pad);
    const w=Math.min(W,tile.right+pad)-x,h=Math.min(H,tile.bottom+pad)-y;
    canvas.width=w;canvas.height=h;c.translate(-x,-y);
    c.lineCap="round";c.lineJoin="round";c.lineWidth=size;
    c.stroke(path);
    const mask=c.getImageData(0,0,w,h).data;
    const base=ctx.getImageData(x,y,w,h).data;
    const sel=selection?.getImageData(x,y,w,h).data;
    let hasGaps=false,paintable=false;
    for(let i=3;i<mask.length;i+=4)if(mask[i]&&(!sel||sel[i])){
      paintable=true;
      if(base[i]<255){hasGaps=true;break}
    }
    if(!paintable)continue;
    hit=true;
    const merged=composite&&(sourceMode==="all"||sourceMode==="auto"&&hasGaps);
    const src=merged?composite.getImageData(x,y,w,h).data:base;
    const out=ctx.createImageData(tile.right-tile.x,tile.bottom-tile.y);
    const mark=isolateMark(src,mask,x,y,w,h);
    const result=healTile(src,base,mask,sel,w,h,tile.x-x,tile.y-y,out,merged,mark,x,y);
    sampled=sampled||result.sampled;
    if(result.changed)patches.push({x:tile.x,y:tile.y,w:out.width,h:out.height,image:out});
  }
  // Delay all writes until every tile has sampled exactly the same source.
  canvas.width=canvas.height=1;
  for(const p of patches)ctx.putImageData(p.image,p.x,p.y);
  return {patches,sampled,hit};

  // A wide brush around a small speck should not replace all of the healthy
  // texture under its footprint. Follow a coherent, contrasting mark from
  // the centreline. If it has no distinct colour or fills most of the brush,
  // retain the full painted area (including alpha and broad repairs).
  function isolateMark(src,mask,x,y,w,h){
    if(size<10)return 0;
    c.clearRect(x,y,w,h);c.lineWidth=Math.min(28,Math.max(4,r*.60));c.stroke(path);
    const guide=c.getImageData(0,0,w,h).data,near=new Uint32Array(4096),far=new Uint32Array(4096);
    const bin=k=>((src[k]>>4)<<8)|(src[k+1]&240)|(src[k+2]>>4);
    let covered=0,count=0,best=0,peak=0;
    for(let k=0;k<mask.length;k+=4)if(mask[k+3]){
      covered++;
      if(src[k+3]!==255)continue;
      if(guide[k+3]>=32){near[bin(k)]++;count++}
      else far[bin(k)]++;
    }
    if(!count||count>=covered)return 0;
    // Compare colour frequencies in a band around the pointer and in the
    // rest of the footprint. This also catches a scratch missed by a few px.
    const ratio=count/(covered-count);
    for(let i=0;i<near.length;i++)if(near[i]){
      const inside=near[i],outside=far[i]*ratio;
      const score=inside*(inside-outside)/(inside+6*outside);
      if(score>peak){best=i;peak=score}
    }
    if(peak<Math.max(2,count*.025))return 0;
    let red=0,green=0,blue=0;
    for(let k=0;k<guide.length;k+=4)if(guide[k+3]>=32&&mask[k+3]&&src[k+3]===255&&bin(k)===best){
      red+=src[k];green+=src[k+1];blue+=src[k+2];
    }
    red/=near[best];green/=near[best];blue/=near[best];
    const delta=k=>Math.max(Math.abs(src[k]-red),Math.abs(src[k+1]-green),Math.abs(src[k+2]-blue));
    // The unused red component of the stroke mask serves as the visited flag.
    const queue=new Int32Array(covered);
    let tail=0,rim=0,similar=0;
    const stride=w*4;
    for(let k=0;k<guide.length;k+=4)if(mask[k+3]){
      if(guide[k+3]>=32&&src[k+3]===255&&delta(k)<=16){
        queue[tail++]=k;mask[k]=1;
      }
      // A second, wider stroke can start on an already repaired centre.
      // If that colour also surrounds the brush, it isn't a reliable seed.
      if(k%stride===0||k%stride===stride-4||!mask[k-1]||!mask[k+7]||!mask[k-stride+3]||!mask[k+stride+3]){
        rim++;if(delta(k)<=16)similar++;
      }
    }
    if(tail<count*.075||similar>rim*.18)return 0;
    const grow=(k,expand)=>{
      if(!mask[k+3]||mask[k]||src[k+3]!==255||(!expand&&delta(k)>16))return;
      mask[k]=1;queue[tail++]=k;
    };
    function visit(k,expand){
      if(k%stride)grow(k-4,expand);
      if(k%stride<stride-4)grow(k+4,expand);
      if(k>=stride)grow(k-stride,expand);
      if(k<mask.length-stride)grow(k+stride,expand);
    }
    let head=0;
    while(head<tail){
      if(tail>covered*.65)return 0;
      visit(queue[head++],false);
    }
    // Keep enough room for antialiased edges, JPEG ringing and feathering.
    const core=tail,margin=Math.max(2,Math.min(5,Math.round(r*.08)));
    let ring=0,contrast=0;
    for(let step=0;step<margin;step++){
      const stop=tail;
      for(let k=ring;k<stop;k++)visit(queue[k],true);
      ring=stop;
    }
    if(tail>covered*.86||tail===ring)return 0;
    for(let t=ring;t<tail;t++)if(delta(queue[t])>28)contrast++;
    if(contrast<(tail-ring)*.68)return 0;
    // A translucent mark can still contain the original texture. When the
    // surrounding variation is much stronger than the colour shift, restore
    // that signal instead of replacing it with unrelated nearby pixels.
    function stats(first,end){
      const avg=[0,0,0];
      let sum=0,sq=0;
      for(let t=first;t<end;t++){
        const k=queue[t];
        for(let z=0;z<3;z++)avg[z]+=src[k+z];
        const v=(src[k]+2*src[k+1]+src[k+2])*.25;
        sum+=v;sq+=v*v;
      }
      const n=end-first;
      return {mean:avg.map(v=>v/n),sigma:Math.sqrt(Math.max(0,sq/n-(sum/n)**2))};
    }
    const inner=stats(0,core),outer=stats(ring,tail);
    const shift=Math.max(...inner.mean.map((v,i)=>Math.abs(v-outer.mean[i])));
    const ratioSignal=outer.sigma/Math.max(inner.sigma,1);
    const recover=core>=20&&inner.sigma>1.5&&ratioSignal>2&&ratioSignal<10&&shift<outer.sigma;
    const gain=recover?Math.min(7,ratioSignal):0;
    for(let k=0;k<mask.length;k+=4)if(!mask[k])mask[k+3]=0;
    if(recover)for(let t=core;t<tail;t++)mask[queue[t]+3]=0;
    return {margin,gain,inner:inner.mean,outer:outer.mean};
  }

  // Matching neighbouring patches avoids repeating a single boundary pixel
  // along a ray on grass, brick or foliage. Work on a sparse, image-aligned
  // grid. Every donor is wholly outside the stroke, even across tile seams.
  function textureFill(src,mask,w,h,left,top,out,weights,sums,distances,ox,oy){
    if(size<12)return;
    const ow=out.width,oh=out.height,step=Math.min(12,Math.max(4,Math.round(r*.18)));
    let strong=0,count=0;
    for(let y=1;y<h-1;y++)for(let x=1,i=y*w+1;x<w-1;x++,i++){
      const a=i*4+3;
      if(!mask[a]||src[a]!==255)continue;
      const d=!mask[a-4]?-4:!mask[a+4]?4:!mask[a-4*w]?-4*w:!mask[a+4*w]?4*w:0;
      if(!d||src[a+d]!==255)continue;
      // Measure texture along the unpainted edge, not across the blemish.
      const k=a+d,b=Math.abs(d)===4?4*w:4;
      if(mask[k+b]||mask[k-b])continue;
      if(Math.abs(src[k+b-2]-src[k-b-2])>12)strong++;
      count++;
    }
    if(strong<8||strong<count*.10)return;
    const pitch=w+1,invalid=new Uint32Array(pitch*(h+1));
    for(let y=0;y<h;y++){
      let line=0;
      for(let x=0,k=(y*w)*4+3;x<w;x++,k+=4){
        if(mask[k]||src[k]!==255)line++;
        invalid[(y+1)*pitch+x+1]=invalid[y*pitch+x+1]+line;
      }
    }
    const pixels=ow*oh,votes=new Float32Array(pixels*4);
    const coords=[],range=Math.floor((pad-step-1)*.92);
    const sampleSize=Math.max(2,Math.floor(step/2));
    for(let v=-step;v<=step;v+=sampleSize)for(let u=-step;u<=step;u+=sampleSize)coords.push([u,v]);
    const offsets=[];
    for(let i=0;i<96;i++){
      const angle=i*2.39996323,radius=step+2+(Math.max(0,range-step-2))*(i/95);
      offsets.push([Math.round(Math.cos(angle)*radius),Math.round(Math.sin(angle)*radius)]);
    }
    const refs=new Float32Array(coords.length*5);
    const beginX=left-(ox+left)%step,beginY=top-(oy+top)%step;
    for(let y=beginY;y<top+oh+step;y+=step)for(let x=beginX;x<left+ow+step;x+=step){
      if(x<step||y<step||x+step>=w||y+step>=h)continue;
      let used=0,den=0,avg=0,energy=0,holes=0;
      for(const [u,v] of coords){
        const i=(y+v)*w+x+u,k=i*4;
        let red=src[k],green=src[k+1],blue=src[k+2],weight=3;
        if(mask[k+3]){
          const tx=x+u-left,ty=y+v-top,j=ty*ow+tx;
          if(tx<0||ty<0||tx>=ow||ty>=oh||!weights[j])continue;
          const a=j*4;
          if(sums[a+3]/weights[j]<254.5)continue;
          red=sums[a]/weights[j];green=sums[a+1]/weights[j];blue=sums[a+2]/weights[j];
          weight=1;holes++;
        }
        refs[used++]=4*(v*w+u);refs[used++]=red;refs[used++]=green;refs[used++]=blue;refs[used++]=weight;
        avg+=weight*green;energy+=weight*green*green;den+=weight;
      }
      if(!holes||den<8)continue;
      const contrast=Math.sqrt(Math.max(0,energy/den-(avg/den)**2));
      let best=Infinity,offset=0;
      for(const [dx,dy] of offsets){
        const cx=x+dx,cy=y+dy;
        if(cx<step||cy<step||cx+step>=w||cy+step>=h)continue;
        const a=(cy-step)*pitch+cx-step,b=(cy+step+1)*pitch+cx-step,len=2*step+1;
        if(invalid[b+len]-invalid[b]-invalid[a+len]+invalid[a])continue;
        let cost=0,mean=0,sq=0;
        const origin=4*(cy*w+cx);
        for(let t=0;t<used;t+=5){
          const k=origin+refs[t],g=src[k+1],m=refs[t+4];
          cost+=m*(Math.abs(src[k]-refs[t+1])+Math.abs(g-refs[t+2])+Math.abs(src[k+2]-refs[t+3]));
          if(cost>=best)break;
          mean+=m*g;sq+=m*g*g;
        }
        if(cost>=best)continue;
        cost+=den*2*Math.abs(contrast-Math.sqrt(Math.max(0,sq/den-(mean/den)**2)));
        if(cost<best){best=cost;offset=dy*w+dx}
      }
      if(!offset)continue;
      for(let v=1-step;v<step;v++)for(let u=1-step;u<step;u++){
        const tx=x+u-left,ty=y+v-top;
        if(tx<0||ty<0||tx>=ow||ty>=oh)continue;
        const j=ty*ow+tx;
        if(!weights[j])continue;
        const dst=j*4,k=4*((y+v)*w+x+u+offset);
        const mix=((step-Math.abs(v))*(step-Math.abs(u)))**2;
        for(let z=0;z<3;z++)votes[dst+z]+=mix*src[k+z];
        votes[dst+3]+=mix;
      }
    }
    for(let j=0;j<pixels;j++){
      const k=j*4;
      if(!votes[k+3]||sums[k+3]<254.5*weights[j])continue;
      const mix=Math.max(0,Math.min(.9,(distances[j]-5)*.24));
      for(let z=0;z<3;z++)sums[k+z]+=mix*(weights[j]*votes[k+z]/votes[k+3]-sums[k+z]);
    }
  }

  // Interpolate across opposite banks of the stroke. Prefer short crossings
  // with matching colour, so an intersecting edge continues through it.
  function healTile(src,base,mask,sel,w,h,left,top,out,merged,mark,ox,oy){
    const ow=out.width,oh=out.height,n=ow*oh,target=out.data;
    const sums=new Float32Array(n*4),weights=new Float32Array(n);
    const distances=new Float32Array(n).fill(1e6);
    const donors=new Int32Array(n).fill(-1),confidence=new Float32Array(n);
    const cut=i=>mask[i*4+3]>0;
    const diff=(a,b)=>{
      const i=a*4,j=b*4;
      return Math.abs(src[i]-src[j])+Math.abs(src[i+1]-src[j+1])+Math.abs(src[i+2]-src[j+2])+Math.abs(src[i+3]-src[j+3]);
    };
    function scan(first,step,count,unit){
      let k=0;
      while(k<count){
        if(!cut(first+k*step)){k++;continue}
        const begin=k++;
        while(k<count&&cut(first+k*step))k++;
        if(begin===0&&k===count)continue;
        const len=k-begin;
        let a=begin?begin-1:k,b=k<count?k:a;
        const oneSide=a===b;
        // The brush can be narrower than a flat blemish. Search outward only
        // when BOTH banks are still the blemish and clean samples agree.
        let extended=false;
        if(!oneSide&&len*unit>=r*.7&&len*unit<=size*2.3){
          const mid=first+(begin+(len>>1))*step;
          if(diff(first+a*step,mid)<18&&diff(first+b*step,mid)<18){
            const reach=Math.floor((pad-2)/unit);
            let u=a,v=b;
            while(u>0&&a-u<reach&&!cut(first+(u-1)*step)&&diff(first+u*step,mid)<80)u--;
            while(v<count-1&&v-b<reach&&!cut(first+(v+1)*step)&&diff(first+v*step,mid)<80)v++;
            const ua=first+u*step,vb=first+v*step;
            if(diff(ua,mid)>=80&&diff(vb,mid)>=80&&diff(ua,vb)<54&&Math.abs((a-u)-(v-b))*unit<size){
              a=u;b=v;extended=true;
            }
          }
        }
        const p=first+a*step,q=first+b*step;
        const error=diff(p,q)/42;
        const factor=(oneSide ? .25 : extended ? 32 : 1)/((1+error*error)*(3+len*unit));
        for(let t=begin;t<k;t++){
          const i=first+t*step,ix=i%w-left,iy=((i/w)|0)-top;
          if(ix<0||iy<0||ix>=ow||iy>=oh)continue;
          const j=iy*ow+ix,off=j*4;
          const edge=Math.min(begin?t-begin+1:Infinity,k<count?k-t:Infinity)*unit;
          distances[j]=Math.min(distances[j],edge);
          const frac=oneSide?0:(t-a)/(b-a),wa=factor*(1-frac),wb=factor*frac;
          weights[j]+=factor;
          for(let z=0;z<4;z++)sums[off+z]+=wa*src[p*4+z]+wb*src[q*4+z];
          if(factor>confidence[j]){
            confidence[j]=factor;
            const pos=t-a<b-t?a-(t-a):b+(b-t);
            donors[j]=pos>=0&&pos<count&&!cut(first+pos*step)?first+pos*step:-1;
          }
        }
      }
    }
    for(let y=0;y<h;y++)scan(y*w,1,w,1);
    for(let x=0;x<w;x++)scan(x,w,h,1);
    for(let x=0;x<w;x++){
      scan(x,w+1,Math.min(h,w-x),Math.SQRT2);
      scan(x,w-1,Math.min(h,x+1),Math.SQRT2);
    }
    for(let y=1;y<h;y++){
      scan(y*w,w+1,Math.min(h-y,w),Math.SQRT2);
      scan(y*w+w-1,w-1,Math.min(h-y,w),Math.SQRT2);
    }
    // Small scratches carry more reliable information across the gap than
    // neighbouring patches. Limit texture transfer to the interior of wider fills.
    if(!mark?.gain&&distances.some(d=>d>6&&d<1e6))textureFill(src,mask,w,h,left,top,out,weights,sums,distances,ox,oy);
    const feather=Math.min(mark?mark.margin-1:Infinity,Math.max(1,r*(.35-.003*hard)));
    let changed=false,sampled=false;
    for(let y=0;y<oh;y++)for(let x=0;x<ow;x++){
      const i=(top+y)*w+left+x,si=i*4,j=y*ow+x,di=j*4;
      for(let z=0;z<4;z++)target[di+z]=base[si+z];
      if(!weights[j]||!mask[si+3]||sel&&!sel[si+3]||alphaLock&&!base[si+3])continue;
      // Ease both ends of the feather so subpixel variations in the path
      // rasterizer don't leave a dark one-pixel outline inside a full repair.
      const t=Math.min(1,distances[j]/feather);
      const opacity=mask[si+3]/255*(sel?sel[si+3]/255:1)*t*t*(3-2*t);
      if(!opacity)continue;
      if(src[si+3]||sums[di+3]>0)sampled=true;
      const donor=donors[j],d=donor*4;
      const grain=donor>w&&donor<w*(h-1)-1&&donor%w>0&&donor%w<w-1&&src[d+3]===255&&
        !cut(donor-1)&&!cut(donor+1)&&!cut(donor-w)&&!cut(donor+w);
      // ImageData stores straight colours. Interpolate premultiplied values,
      // then unpremultiply exactly once so a translucent repair has no dark rim.
      const fillAlpha=sums[di+3]/weights[j];
      const alpha=alphaLock?base[si+3]:base[si+3]*(1-opacity)+fillAlpha*opacity;
      const blend=alphaLock?opacity:alpha>0?opacity*fillAlpha/alpha:0;
      target[di+3]=alpha;
      let same=Math.round(fillAlpha)===src[si+3];
      for(let z=0;z<3;z++){
        if(channel>=0&&channel!==z)continue;
        let v=sums[di+z]/weights[j];
        if(mark&&mark.gain)v=Math.max(0,Math.min(255,mark.outer[z]+(src[si+z]-mark.inner[z])*mark.gain));
        else if(grain){
          const residual=src[d+z]-(src[d+z-4]+src[d+z+4]+src[d+z-w*4]+src[d+z+w*4])*.25;
          if(Math.abs(residual)<24)v+=residual*.72;
        }
        if(Math.round(v)!==src[si+z])same=false;
        target[di+z]=base[si+z]+(v-base[si+z])*blend;
      }
      // A transparent retouch layer must not accumulate a copy of an
      // unchanged image, including the blank space between two blemishes.
      if(merged&&same)for(let z=0;z<4;z++)target[di+z]=base[si+z];
      else for(let z=0;z<4;z++)if(target[di+z]!==base[si+z])changed=true;
    }
    return {changed,sampled};
  }
}
