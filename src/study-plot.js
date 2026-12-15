// 隐式曲线用相邻两行采样值判断穿越的边。插值前检查中点，避免跨过极点连线。
function traceLevel(path,view,fn,step=3){
  const {world,w,h}=view,cols=Math.ceil(w/step)+1;
  const row=y=>Float64Array.from({length:cols},(_,j)=>fn(...world([j*step,y])));
  function intercept(x,y,dx,dy,a,b){
    let lo=0,hi=1;
    const cap=Math.max(Math.abs(a),Math.abs(b));
    for(let i=0;i<3;i++){
      const m=(lo+hi)/2,s=fn(...world([x+m*dx,y+m*dy]));
      if(!Number.isFinite(s)||Math.abs(s)>cap*1.1)return null;
      if(!s)return [x+m*dx,y+m*dy];
      if((s>=0)===(a>=0)){lo=m;a=s;}else{hi=m;b=s;}
    }
    const ratio=lo+(hi-lo)*a/(a-b);
    const p=[x+ratio*dx,y+ratio*dy];
    const residual=fn(...world(p));
    return Number.isFinite(residual)&&Math.abs(residual)<=cap*.4+1e-12?p:null;
  }
  let above=row(0);
  for(let y=0;y<h;y+=step){
    const below=row(y+step);
    for(let j=0;j<cols-1;j++){
      const x=j*step,a=above[j],b=above[j+1],d=below[j],e=below[j+1];
      const flags=(a>=0?1:0)+(b>=0?2:0)+(e>=0?4:0)+(d>=0?8:0);
      if(!flags||flags===15||![a,b,d,e].every(Number.isFinite))continue;
      const cross=[];
      if((a>=0)!==(b>=0))cross.push(intercept(x,y,step,0,a,b));
      if((b>=0)!==(e>=0))cross.push(intercept(x+step,y,0,step,b,e));
      if((d>=0)!==(e>=0))cross.push(intercept(x,y+step,step,0,d,e));
      if((a>=0)!==(d>=0))cross.push(intercept(x,y,0,step,a,d));
      if(cross.length===4&&(fn(...world([x+step/2,y+step/2]))>=0)!==(a>=0))cross.push(cross.shift());
      for(let k=0;k<cross.length;k+=2)if(cross[k]&&cross[k+1]){path.moveTo(...cross[k]);path.lineTo(...cross[k+1]);}
    }
    above=below;
  }
}
/* 保持 x、y 等比例的坐标纸。屏幕像素仅在本模块转换，外部的点和距离都用数学坐标。 */
function createAxisPlot(canvas,draw,actions){
  "use strict";
  actions=actions||{};
  const {palette,redrawOnChange,nice}=StudyUI;
  const ctx=canvas.getContext("2d"),down=new Map();
  let view=null,frame=0,center=[0,0],units=12,axes=true,gesture=null,hold=false;
  const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
  function request(){
    if(!frame)frame=requestAnimationFrame(()=>{frame=0;paint();});
  }
  function paint(){
    const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(2.5,devicePixelRatio||1);
    if(!w||!h)return;
    if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){
      canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    }
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
    const c=palette(),unit=Math.min(w,h)/units,step=nice(43/unit),origin=center.slice();
    const screen=p=>[w/2+(p[0]-origin[0])*unit,h/2-(p[1]-origin[1])*unit];
    const world=p=>[origin[0]+(p[0]-w/2)/unit,origin[1]-(p[1]-h/2)/unit];
    function stroke(p,q,color,width=1,dash=[],alpha=1){
      if(![...p,...q].every(Number.isFinite))return;
      ctx.save();ctx.beginPath();ctx.moveTo(...p);ctx.lineTo(...q);
      ctx.lineCap="round";ctx.strokeStyle=color;ctx.lineWidth=width;
      ctx.globalAlpha=alpha;ctx.setLineDash(dash);ctx.stroke();ctx.restore();
    }
    function segment(p,q,...args){stroke(screen(p),screen(q),...args);}
    function dot(p,r,color,edge=c.paper,bw=2){
      const [x,y]=screen(p);
      ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);ctx.fillStyle=color;ctx.fill();
      if(bw){ctx.strokeStyle=edge;ctx.lineWidth=bw;ctx.stroke();}
    }
    const occupied=[];
    function label(p,name,color=c.ink,dx=9,dy=-9){
      const [x,y]=screen(p);
      if(x<-5||x>w+5||y<-5||y>h+5)return;
      ctx.save();ctx.font="600 13px 'Segoe UI','Microsoft YaHei',sans-serif";ctx.textAlign="left";ctx.textBaseline="middle";
      const textWidth=ctx.measureText(name).width;
      let tx,ty;
      for(const [u,v] of [[dx,dy],[dx,16],[-textWidth-10,-12],[-textWidth-10,15],[0,-25],[0,28]]){
        tx=clamp(x+u,4,w-textWidth-4);ty=clamp(y+v,10,h-10);
        if(occupied.every(([a,b,r])=>ty<b-15||ty>b+15||tx+textWidth<a-3||tx>a+r+3))break;
      }
      occupied.push([tx,ty,textWidth]);
      ctx.lineWidth=3;ctx.strokeStyle=c.paper;ctx.strokeText(name,tx,ty);
      ctx.fillStyle=color;ctx.fillText(name,tx,ty);ctx.restore();
    }
    view={ctx,w,h,c,step,unit,screen,world,stroke,segment,dot,label};
    if(axes){
      const [ox,oy]=screen([0,0]),[x0,y0]=world([0,h]),[x1,y1]=world([w,0]);
      const display=x=>String(Number(x.toPrecision(7))).replace(/^-/,"−");
      ctx.save();ctx.font="11px 'Segoe UI',sans-serif";ctx.fillStyle=c.muted;
      ctx.textAlign="center";ctx.textBaseline="middle";
      const lx=clamp(ox-9,30,w-8),ly=clamp(oy+15,11,h-10);
      for(let i=Math.ceil(x0/step),j=0;i<=x1/step&&j<70;i++,j++){
        const x=screen([i*step,0])[0];
        stroke([x,0],[x,h],i===0?c.muted:c.grid,i===0?1.2:1,[],i===0?.64:.22);
        if(i&&x<w-19&&x>13&&Math.abs(x-lx)>16)ctx.fillText(display(i*step),x,ly);
      }
      ctx.textAlign="right";
      for(let i=Math.ceil(y0/step),j=0;i<=y1/step&&j<70;i++,j++){
        const y=screen([0,i*step])[1];
        stroke([0,y],[w,y],i===0?c.muted:c.grid,i===0?1.2:1,[],i===0?.64:.22);
        if(i&&y>=21&&y<=h-9&&Math.abs(y-ly)>11)ctx.fillText(display(i*step),lx,y);
      }
      const labels=actions.axes?.()||["x","y"];
      ctx.font="italic 14px Cambria,serif";
      if(oy>=0&&oy<=h)ctx.fillText(labels[0],w-6,clamp(oy-12,9,h-10));
      if(ox>=0&&ox<=w)ctx.fillText(labels[1],clamp(ox+18,15,w-5),11);
      if(ox>20&&ox<w-10&&oy>12&&oy<h-18)ctx.fillText("O",ox-7,oy+13);
      ctx.restore();
    }
    ctx.save();draw(view);ctx.restore();
  }
  function fit(points=[],minimum=4){
    const data=points.filter(p=>p&&p.every(Number.isFinite));
    if(!data.length){center=[0,0];units=12;request();return;}
    const lo=[0,1].map(i=>Math.min(...data.map(p=>p[i]))),hi=[0,1].map(i=>Math.max(...data.map(p=>p[i])));
    center=lo.map((x,i)=>(x+hi[i])/2);
    const w=canvas.clientWidth||500,h=canvas.clientHeight||350,dim=Math.min(w,h);
    units=clamp(Math.max(minimum,(hi[0]-lo[0])*dim/w*1.43,(hi[1]-lo[1])*dim/h*1.48),1e-6,1e12);
    request();
  }
  function zoom(ratio,at){
    const old=units;units=clamp(units/ratio,1e-6,1e12);
    if(at)center=center.map((x,j)=>at[j]+(x-at[j])*units/old);
    request();
  }
  function pos(e){
    const rect=canvas.getBoundingClientRect();
    return [(e.clientX-rect.left)*canvas.clientWidth/rect.width,(e.clientY-rect.top)*canvas.clientHeight/rect.height];
  }
  const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  function cancel(){
    if(gesture&&gesture.item)actions.cancel?.(gesture.item);
    gesture=null;canvas.classList.remove("is-panning");
  }
  canvas.addEventListener("pointerdown",e=>{
    if(e.button!==0||!view)return;
    canvas.focus({preventScroll:true});
    canvas.setPointerCapture(e.pointerId);
    const start=pos(e);down.set(e.pointerId,start);
    if(down.size>1){hold=true;cancel();return;}
    const world=view.world(start),item=actions.start?.(start,world,view,e);
    gesture={start,world,item,center:center.slice(),unit:view.unit,moved:false};
    if(!item)canvas.classList.add("is-panning");
  });
  canvas.addEventListener("pointermove",e=>{
    if(!view)return;
    const p=pos(e),old=down.get(e.pointerId);
    if(!old){if(!down.size)actions.hover?.(p,view.world(p),view,e);return;}
    down.set(e.pointerId,p);
    if(down.size>1){
      const other=[...down].find(([id])=>id!==e.pointerId)[1];
      const before=distance(other,old),after=distance(other,p);
      if(before>4&&after>4)zoom(after/before,view.world([(other[0]+p[0])/2,(other[1]+p[1])/2]));
      return;
    }
    if(hold||!gesture)return;
    const {start,item,unit}=gesture;
    if(!gesture.moved&&distance(start,p)<(e.pointerType==="touch"?6:3))return;
    gesture.moved=true;
    if(item){actions.drag?.(item,p,view.world(p),view,e);return;}
    center=[gesture.center[0]-(p[0]-start[0])/unit,gesture.center[1]+(p[1]-start[1])/unit];request();
  });
  function release(e){
    if(!down.has(e.pointerId))return;
    down.delete(e.pointerId);
    if(e.type==="pointerup"&&gesture&&!hold){
      const p=pos(e),last=gesture;gesture=null;
      if(!last.moved)actions.tap?.(last.item,p,view.world(p),view,e);
      else if(last.item)actions.end?.(last.item,p,view.world(p),view,e);
    }
    cancel();if(!down.size)hold=false;request();
  }
  for(const name of ["pointerup","lostpointercapture","pointercancel"])canvas.addEventListener(name,release);
  canvas.addEventListener("pointerleave",()=>{if(!gesture)actions.leave?.();});
  canvas.addEventListener("wheel",e=>{
    if(!view)return;e.preventDefault();zoom(Math.exp(clamp(-e.deltaY*.0015,-.8,.8)),view.world(pos(e)));
  },{passive:false});
  canvas.addEventListener("keydown",e=>{
    if(actions.key?.(e))return;
    const delta={ArrowUp:[0,1],ArrowDown:[0,-1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key];
    if(delta){center=center.map((v,i)=>v+delta[i]*units/12);request();}
    else if(e.key==="+"||e.key==="=")zoom(1.25);
    else if(e.key==="-")zoom(.8);
    else if(e.key==="Escape"){cancel();hold=!!down.size;actions.escape?.();}
    else return;
    e.preventDefault();
  });
  redrawOnChange(canvas,request);request();
  return {request,fit,zoom,get view(){return view;},axes(flag){axes=flag;request();}};
}
