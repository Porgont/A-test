// Geometry uses normalized image coordinates. The preview and final render
// replay the same lens parameters and constraints at their own resolution.
(function(){
  "use strict";
  const common=()=>[
    ["vertical","垂直透视",-100,100,1,"",0],
    ["horizontal","水平透视",-100,100,1,"",0],
    ["angle","旋转角度",-180,180,.1,"°",0],
    ["scale","缩放",20,300,.1,"%",100],
    ["offsetX","水平位移",-100,100,.1,"%",0],
    ["offsetY","垂直位移",-100,100,.1,"%",0],
    ["edge","边缘",0,2,1,"",0,["透明","边缘像素扩展","镜像延伸"]],
    ["grid","网格",0,3,1,"",1,["关闭","稀疏","中等","密集"]]
  ];
  const defs={
    adaptiveWide:{name:"自适应广角",fields:[
      ["projection","校正方式",0,4,1,"",0,["自动","鱼眼","透视","全景","完整球面"]],
      ["focal","焦距",4,300,.1," mm",24],
      ["crop","裁剪系数",.5,4,.01,"×",1],
      ["amount","校正强度",0,100,1,"%",100],
      ["influence","约束范围",10,200,1,"%",100],
      ...common()
    ]},
    lensCorrection:{name:"镜头校正",fields:[
      ["distortion","移去扭曲",-100,100,.1,"",0],
      ["red","修复红色／青色色差",-100,100,.1,"",0],
      ["green","修复绿色／洋红色差",-100,100,.1,"",0],
      ["blue","修复蓝色／黄色色差",-100,100,.1,"",0],
      ["vignette","晕影数量",-100,100,1,"",0],
      ["midpoint","晕影中点",0,100,1,"",50],
      ...common()
    ]}
  };
  const wideTools=[
    ["constraint","约束工具","沿弯曲边缘拖线，再拖中点贴合弧度。按 Shift 吸附水平或垂直，按 Alt 点击删除。"],
    ["level","水平约束","沿地平线或横边拖动，使其变为水平。"],
    ["upright","垂直约束","沿建筑竖边拖动，使其变为垂直。"],
    ["edit","调整约束","拖动端点或中点调整曲线，拖动线段移动整条约束。"],
    ["delete","删除约束","点击要移除的约束线。"]
  ];
  const lensTools=[
    ["straighten","拉直工具","沿地平线或建筑竖边拖动，按最接近的水平或垂直方向拉直。"],
    ["distort","移去扭曲工具","从图像内侧向外拖动校正桶形畸变，反向拖动校正枕形畸变。"]
  ];
  const move=["move","移动图像","拖动图像调整水平和垂直位移。"];
  function tools(kind){
    return [...(kind==="adaptiveWide"?wideTools:lensTools),move].map(a=>a.slice());
  }
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const value=(n,min,max,def)=>Number.isFinite(n)?clamp(n,min,max):def;
  const unit=n=>value(n,0,1,0);
  function checked(kind,raw){
    if(!Object.hasOwn(defs,kind))throw new RangeError("Unknown optics filter");
    const p={};
    for(const [name,,min,max,step,,def,choices] of defs[kind].fields){
      const n=value(raw?.[name],min,max,def);p[name]=choices?Math.round(n):n;
    }
    return p;
  }
  function constraints(p){
    const out=[];
    if(Array.isArray(p?.constraints))for(const s of p.constraints.slice(0,48)){
      if(!s||![s.x1,s.y1,s.x2,s.y2].every(Number.isFinite))continue;
      const x1=unit(s.x1),y1=unit(s.y1),x2=unit(s.x2),y2=unit(s.y2);
      if(Math.hypot(x1-x2,y1-y2)<.00001)continue;
      const mx=value(s.mx,0,1,(x1+x2)/2),my=value(s.my,0,1,(y1+y2)/2);
      out.push({x1,y1,x2,y2,mx,my,axis:["level","upright"].includes(s.axis)?s.axis:"free"});
    }
    return out;
  }
  // Lines are fitted in isotropic, image-relative coordinates. A point on
  // the desired straight edge samples the corresponding point on the original
  // quadratic through (start, dragged midpoint, end).
  function describe(s,w,h,influence=1){
    const {x1,y1,x2,y2,mx,my,axis}=s;
    const ax=x1*w,ay=y1*h,bx=x2*w,by=y2*h,cx=(ax+bx)*.5,cy=(ay+by)*.5;
    const dx=bx-ax,dy=by-ay,len=Math.hypot(dx,dy);
    const vx=axis==="level"?(dx<0?-len:len):axis==="upright"?0:dx;
    const vy=axis==="upright"?(dy<0?-len:len):axis==="level"?0:dy;
    const radius=Math.max(Math.min(w,h)*.14,len*.72)*influence;
    return {ax,ay,bx,by,cx,cy,vx,vy,dx,dy,tx:cx-vx*.5,ty:cy-vy*.5,
      hx:mx*w-cx,hy:my*h-cy,inv:1/Math.max(1e-15,len*len),falloff:1/(radius*radius)};
  }

  // Fit the inverse map on a bounded grid. Resolution does not depend on the
  // working zoom, and rendering cost per pixel stays constant with many lines.
  function inverseGrid(lines,w,h,p){
    const ratio=Math.max(w,h),nx=Math.max(16,Math.round(288*w/ratio)),ny=Math.max(16,Math.round(288*h/ratio));
    const data=new Float32Array((nx+1)*(ny+1)*2);
    const desc=lines.map(s=>describe(s,w,h,p.influence/100));
    let i=0;
    for(let j=0;j<=ny;j++){
      const y=h*j/ny;
      for(let m=0;m<=nx;m++){
        const x=w*m/nx;
        let sx=0,sy=0,weight=0,cover=0;
        for(const a of desc){
          const t=clamp(((x-a.tx)*a.vx+(y-a.ty)*a.vy)*a.inv,0,1);
          const dx=x-a.tx-a.vx*t,dy=y-a.ty-a.vy*t,d=(dx*dx+dy*dy)*a.falloff;
          if(d>=1)continue;
          const f=(1-d)*(1-d)*(1-d),v=f/(d+.0001),u=4*t*(1-t);
          sx+=v*((a.dx-a.vx)*(t-.5)+u*a.hx);
          sy+=v*((a.dy-a.vy)*(t-.5)+u*a.hy);
          weight+=v;cover=Math.max(cover,f);
        }
        const gain=weight?cover/weight:0;
        data[i++]=sx*gain/w;data[i++]=sy*gain/h;
      }
    }
    return {data,nx,ny};
  }
  function reflect(x,n){
    if(n<1)return 0;
    x%=2*n;if(x<0)x+=2*n;
    return x>n?2*n-x:x;
  }
  // Interpolate in premultiplied alpha. RGB values hidden by a transparent
  // pixel must never produce a colored fringe in a transformed image.
  function sample(src,out,i,w,h,x,y,edge,gain,channel){
    let coverage=1;
    if(x<0||x>w-1||y<0||y>h-1){
      if(edge===2){x=reflect(x,w-1);y=reflect(y,h-1)}
      else{
        if(!edge){
          coverage=Math.min(x+1,w-x,1)*Math.min(y+1,h-y,1);
          if(x<=-1||x>=w||y<=-1||y>=h){
            if(channel>=0)out[i+channel]=0;
            return;
          }
        }
        x=clamp(x,0,w-1);y=clamp(y,0,h-1);
      }
    }
    const x0=Math.floor(x),y0=Math.floor(y),fx=x-x0,fy=y-y0;
    const a=(y0*w+x0)*4,b=x0+1<w?a+4:a,c=y0+1<h?a+w*4:a,d=c+(b-a);
    const wa=(1-fx)*(1-fy)*src[a+3],wb=fx*(1-fy)*src[b+3],wc=(1-fx)*fy*src[c+3],wd=fx*fy*src[d+3];
    const alpha=wa+wb+wc+wd;
    if(channel<0)out[i+3]=alpha*coverage;
    const k=alpha>0?gain/alpha:0;
    for(let j=channel<0?0:channel;j<=(channel<0?2:channel);j++)
      out[i+j]=(src[a+j]*wa+src[b+j]*wb+src[c+j]*wc+src[d+j]*wd)*k;
  }
  function apply(kind,raw,w,h,src){
    if(!Number.isInteger(w)||!Number.isInteger(h)||w<=0||h<=0||w*h>0x1fffffff||src?.length!==w*h*4)
      throw new RangeError("Invalid optics source dimensions");
    const p=checked(kind,raw),wide=kind==="adaptiveWide",lines=wide?constraints(raw):[];
    const grid=lines.length?inverseGrid(lines,w,h,p):null;
    const aspectX=w/Math.hypot(w,h),aspectY=h/Math.hypot(w,h),angle=p.angle*Math.PI/180;
    const c=Math.cos(angle),s=Math.sin(angle),zoom=100/p.scale;
    const px=p.horizontal*.007,py=p.vertical*.007,ox=p.offsetX*.01+.5,oy=p.offsetY*.01+.5;
    const red=p.red||0,green=p.green||0,blue=p.blue||0,dist=p.distortion||0;
    const strength=wide?p.amount/100:0,projection=wide?p.projection:2;
    const lens=wide?clamp(21.6333/(p.focal*p.crop),.01,6):0;
    const vg=(p.vignette||0)/70,start=(p.midpoint||0)*.0085;
    const warp=wide?projection!==2&&strength!==0:!!(dist||red||green||blue||vg);
    if(!grid&&!warp&&!angle&&!px&&!py&&p.scale===100&&!p.offsetX&&!p.offsetY)
      return new Uint8ClampedArray(src);
    const out=new Uint8ClampedArray(src.length);
    const nx=grid?.nx||0,ny=grid?.ny||0,stride=(nx+1)*2,D=grid?.data;
    const halfX=w*.5/aspectX,halfY=h*.5/aspectY,midX=(w-1)*.5,midY=(h-1)*.5;
    let i=0;
    for(let row=0;row<h;row++){
      const sy=(row+.5)/h,gy=sy*ny,j=Math.floor(gy),fy=gy-j;
      for(let col=0;col<w;col++,i+=4){
        let u=(col+.5)/w,v=sy;
        if(grid){
          const gx=u*nx,m=Math.floor(gx),fx=gx-m,a=j*stride+m*2,b=a+stride;
          u+=(D[a]*(1-fx)+D[a+2]*fx)*(1-fy)+(D[b]*(1-fx)+D[b+2]*fx)*fy;
          v+=(D[a+1]*(1-fx)+D[a+3]*fx)*(1-fy)+(D[b+1]*(1-fx)+D[b+3]*fx)*fy;
        }
        const dx=(u-ox)*aspectX*2*zoom,dy=(v-oy)*aspectY*2*zoom;
        const persp=1/Math.max(.12,1+px*dx+py*dy);
        let x=(c*dx+s*dy)*persp,y=(c*dy-s*dx)*persp;
        const r2=x*x+y*y;
        if(wide){
          if(projection<2&&r2>1e-14){
            // Equidistant fisheye. Automatic correction uses a gentler
            // equisolid-angle estimate when no camera profile is available.
            const r=lens*Math.sqrt(r2),theta=Math.atan(r);
            const fac=projection===1?theta/r:Math.sin(theta*.5)*2/r;
            const f=Math.max(.08,1+Math.min(1,strength)*(fac-1)*(projection===1?1:.64));
            x*=f;y*=f;
          }else if(projection>2){
            const horizontal=x*lens,k=Math.sqrt(1+horizontal*horizontal),amount=Math.min(1,strength);
            x+=(Math.atan(horizontal)/lens-x)*amount;
            const by=projection===3?y/k:Math.atan(y*lens/k)/lens;
            y+=(by-y)*amount;
          }
        }else if(dist){
          const factor=1/Math.max(.3,1+dist*.005*Math.min(1.4,r2));x*=factor;y*=factor;
        }
        const rx=x*halfX,ry=y*halfY;
        let gain=1;
        if(vg){
          const f=clamp((r2-start)/(1-start),0,1);gain=2**(vg*f*f*(3-2*f));
        }
        sample(src,out,i,w,h,midX+rx,midY+ry,p.edge,gain,-1);
        if((red||green||blue)&&out[i+3]){
          const amount=.00025*Math.min(2,r2);
          if(red)sample(src,out,i,w,h,midX+rx*(1+red*amount),midY+ry*(1+red*amount),p.edge,gain,0);
          if(green)sample(src,out,i,w,h,midX+rx*(1+green*amount),midY+ry*(1+green*amount),p.edge,gain,1);
          if(blue)sample(src,out,i,w,h,midX+rx*(1+blue*amount),midY+ry*(1+blue*amount),p.edge,gain,2);
        }
      }
    }
    return out;
  }
  const guides=new WeakMap();
  function locate(lines,x,y,w,h,r,handlesOnly){
    let best=null,limit=r;
    for(let i=lines.length-1;i>=0;i--){
      const a=lines[i];
      for(const [k,u,v] of [["start",a.x1,a.y1],["end",a.x2,a.y2],["mid",a.mx,a.my]]){
        const d=Math.hypot((x-u)*w,(y-v)*h);
        if(d<limit){best={k,i};limit=d}
      }
    }
    if(best||handlesOnly)return best;
    for(let i=lines.length-1;i>=0;i--){
      const a=describe(lines[i],w,h);
      for(let m=0;m<=32;m++){
        const t=m/32-.5,offset=1-4*t*t;
        const u=t*a.dx+offset*a.hx,v=t*a.dy+offset*a.hy;
        const d=Math.min(Math.hypot(x*w-a.cx-u,y*h-a.cy-v),
          Math.hypot(x*w-a.cx-t*a.vx,y*h-a.cy-t*a.vy));
        if(d<limit){best={k:"body",i};limit=d}
      }
    }
    return best;
  }
  function gesture(kind,p,tool,e){
    if(!p||!e||!["down","move","up"].includes(e.phase)||!Object.hasOwn(defs,kind))return false;
    const {w,h}=e;if(![w,h,e.x,e.y].every(Number.isFinite)||w<=0||h<=0)return false;
    const x=unit(e.x),y=unit(e.y),sx=value(e.sx,0,1,x),sy=value(e.sy,0,1,y);
    const dx=(x-sx)*w,dy=(y-sy)*h,px=value(e.px,.00001,500,1);
    const start=e.start||p,base=checked(kind,start),down=e.phase==="down";
    const set=(name,v,min,max)=>{
      const n=clamp(Math.round(v*10)/10,min,max);
      if(p[name]===n||p[name]==null&&base[name]===n)return false;
      p[name]=n;return true;
    };
    if(down)guides.delete(p);
    if(tool==="move"){
      const a=set("offsetX",base.offsetX+(x-sx)*100,-100,100);
      const b=set("offsetY",base.offsetY+(y-sy)*100,-100,100);
      return a||b;
    }
    if(kind==="lensCorrection"){
      if(tool==="distort"){
        const r0=Math.hypot((sx-.5)*w,(sy-.5)*h),r=Math.hypot((x-.5)*w,(y-.5)*h);
        return set("distortion",base.distortion+(r-r0)*220/Math.hypot(w,h),-100,100);
      }
      if(tool!=="straighten")return false;
      if(e.phase==="up")guides.delete(p);else guides.set(p,{sx,sy,x,y});
      if(Math.hypot(dx,dy)<2*px)return false;
      const a=Math.atan2(dy,dx)*180/Math.PI;
      const correction=Math.round(a/90)*90-a;
      const angle=base.angle+correction;
      return set("angle",angle>180?angle-360:angle< -180?angle+360:angle,-180,180);
    }
    const lines=constraints(start),erase=tool==="delete"||e.alt;
    const hit=locate(lines,sx,sy,w,h,10*px,!erase&&tool!=="edit");
    if(erase){
      if(!down||!hit)return false;
      lines.splice(hit.i,1);p.constraints=lines;return true;
    }
    if(down)return false;
    if(hit){
      const a=lines[hit.i],u=x-sx,v=y-sy;
      if(hit.k==="mid"){a.mx=x;a.my=y}
      else if(hit.k==="body"){
        const ox=clamp(u,-Math.min(a.x1,a.x2,a.mx),1-Math.max(a.x1,a.x2,a.mx));
        const oy=clamp(v,-Math.min(a.y1,a.y2,a.my),1-Math.max(a.y1,a.y2,a.my));
        a.x1+=ox;a.x2+=ox;a.mx+=ox;a.y1+=oy;a.y2+=oy;a.my+=oy;
      }else{
        const id=hit.k==="start"?"1":"2";
        a.mx=unit(a.mx+(x-a["x"+id])*.5);a.my=unit(a.my+(y-a["y"+id])*.5);
        a["x"+id]=x;a["y"+id]=y;
      }
      if(Math.hypot((a.x1-a.x2)*w,(a.y1-a.y2)*h)<3*px)return false;
    }else{
      if(tool==="edit"||lines.length>=48||!["constraint","level","upright"].includes(tool))return false;
      if(Math.hypot(dx,dy)<3*px){
        if((p.constraints?.length||0)<=lines.length)return false;
        p.constraints=lines;return true;
      }
      const axis=tool==="constraint"?e.shift?(Math.abs(dx)>=Math.abs(dy)?"level":"upright"):"free":tool;
      lines.push({x1:sx,y1:sy,x2:x,y2:y,mx:(x+sx)*.5,my:(y+sy)*.5,axis});
    }
    if(JSON.stringify(p.constraints)===JSON.stringify(lines))return false;
    p.constraints=lines;return true;
  }
  function draw(kind,p,c,w,h,tool,px=1){
    const opts=checked(kind,p),unit=value(px,.00001,500,1);
    c.save();c.beginPath();c.rect(0,0,w,h);c.clip();c.lineJoin=c.lineCap="round";
    const path=(x,y,u,v)=>{c.beginPath();c.moveTo(x,y);c.lineTo(u,v)};
    const line=(color,width=1.45)=>{
      c.lineWidth=(width+1.8)*unit;c.strokeStyle="rgba(10,22,31,.68)";c.stroke();
      c.lineWidth=width*unit;c.strokeStyle=color;c.stroke();
    };
    const dot=(x,y,color,r=4)=>{
      c.beginPath();c.arc(x,y,r*unit,0,2*Math.PI);
      c.fillStyle=color;c.fill();c.strokeStyle="#132533";c.lineWidth=1.25*unit;c.stroke();
    };
    if(opts.grid){
      const step=Math.max(17*unit,Math.min(w,h)/[1,4,8,16][opts.grid]);
      c.beginPath();
      for(let x=w/2%step;x<w;x+=step){c.moveTo(x,0);c.lineTo(x,h)}
      for(let y=h/2%step;y<h;y+=step){c.moveTo(0,y);c.lineTo(w,y)}
      c.lineWidth=1.5*unit;c.strokeStyle="rgba(0,0,0,.24)";c.stroke();
      c.lineWidth=.7*unit;c.strokeStyle="rgba(255,255,255,.5)";c.stroke();
    }
    if(kind==="adaptiveWide")for(const l of constraints(p)){
      const a=describe(l,w,h);
      const color=tool==="delete"?"#ff7460":l.axis==="level"?"#56df9b":l.axis==="upright"?"#ed8fff":"#69ceff";
      path(a.tx,a.ty,a.tx+a.vx,a.ty+a.vy);line(color);
      c.beginPath();c.moveTo(a.ax,a.ay);c.quadraticCurveTo(a.cx+2*a.hx,a.cy+2*a.hy,a.bx,a.by);
      c.setLineDash([4*unit,4*unit]);line("#fff",1);c.setLineDash([]);
      dot(a.ax,a.ay,color);dot(a.bx,a.by,color);
      dot(l.mx*w,l.my*h,"#fff",4.5);
    }
    if(kind==="lensCorrection"&&tool==="straighten"&&guides.has(p)){
      const a=guides.get(p);path(a.sx*w,a.sy*h,a.x*w,a.y*h);line("#78e7ff");
      dot(a.sx*w,a.sy*h,"white");dot(a.x*w,a.y*h,"white");
    }
    c.restore();
  }
  window.PsOptics={defs,apply,tools,draw,gesture};
})();
