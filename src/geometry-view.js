// 正交投影。显示坐标网格、选中的直线和平面，以及推导里的垂足和法向量。
function createSpaceView(canvas,pick){
  const g=canvas.getContext("2d");
  const {plus,minus,scale,len,unit,dot,cross}=SpaceMath;
  let scene=null,az=-.515,el=.50,zoom=1,axes=true,frame=0,hit=[],tap=null;
  const touches=new Map();
  const drawSoon=()=>{if(!frame)frame=requestAnimationFrame(()=>{frame=0;draw();});};
  function draw(){
    const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(2.5,window.devicePixelRatio||1);
    if(!w||!h)return;
    if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){
      canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    }
    g.setTransform(dpr,0,0,dpr,0,0);
    g.clearRect(0,0,w,h);hit=[];
    const dark=["glass","mono","neon"].includes(document.documentElement.dataset.skin);
    const ink=dark?"#e8f2ff":"#10294f",blue=dark?"#70ceff":"#135be6",orange=dark?"#ffb460":"#c85314",purple=dark?"#e69cff":"#7c3add";
    const muted=dark?"#b0c7ea":"#536e94",ground=dark?"#6681b4":"#6f99d0";
    if(!scene||!scene.nodes.length){
      g.font='15px "Microsoft YaHei",sans-serif';g.textAlign="center";g.fillStyle=muted;
      g.fillText("添加坐标点，或选择一个示例",w/2,h/2);return;
    }
    const {nodes,edges,faces,lines,planes,selected,result,kind}=scene;
    const origin=[0,0,0],all=nodes.map(n=>n.p);
    if(kind==="sphere"&&result){
      for(const s of [-1,1])all.push(plus(scene.ordered[0],Array(3).fill(s*result.radius)));
    }
    const middle=origin.map((_,i)=>(Math.min(...all.map(v=>v[i]))+Math.max(...all.map(v=>v[i])))/2);
    const radius=Math.max(...all.map(p=>len(minus(p,middle))))||1;
    const ratio=zoom*Math.min(w*.386,h*.381)/radius;
    const sin=Math.sin(az),cos=Math.cos(az),a=Math.sin(el),b=Math.cos(el);
    function project(p){
      const [x,y,z]=minus(p,middle),eye=x*sin+y*cos;
      return [w/2+ratio*(x*cos-y*sin),h/2+ratio*(eye*a-z*b),eye*b+z*a];
    }
    function line(p,q,color,width=1,dash=[],opacity=1,arrow=false){
      const [x,y]=project(p),[u,v]=project(q);
      if(![x,y,u,v].every(Number.isFinite))return;
      g.save();g.globalAlpha=opacity;g.lineWidth=width;g.strokeStyle=g.fillStyle=color;
      g.setLineDash(dash);g.lineCap="round";g.beginPath();g.moveTo(x,y);g.lineTo(u,v);g.stroke();
      if(arrow&&Math.hypot(x-u,y-v)>9){
        const t=Math.atan2(v-y,u-x);
        g.beginPath();g.moveTo(u,v);g.lineTo(u-10*Math.cos(t+.33),v-10*Math.sin(t+.33));
        g.lineTo(u-10*Math.cos(t-.33),v-10*Math.sin(t-.33));g.closePath();g.fill();
      }
      g.restore();
    }
    function poly(points,color,alpha=.12,stroke=0){
      if(points.length<3)return;
      g.save();g.fillStyle=g.strokeStyle=color;g.beginPath();
      points.map(project).forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));
      g.closePath();g.globalAlpha=alpha;g.fill();
      if(stroke){g.lineWidth=stroke;g.globalAlpha=.8;g.stroke();}
      g.restore();
    }
    const labels=[];
    function label(p,name,color,weight=600,prefer=[9,-10]){
      const [x,y]=project(p);
      if(x<-24||x>w+24||y<-24||y>h+24)return;
      g.save();
      g.font=weight+' 14px "Segoe UI","Microsoft YaHei",sans-serif';g.textBaseline="middle";g.textAlign="center";
      const ww=g.measureText(name).width;
      let xx=x+prefer[0],yy=y+prefer[1];
      for(const [dx,dy] of [prefer,[-13,12],[13,12],[0,-17],[0,18],[-16,-10],[21,1]]){
        xx=Math.min(w-ww/2-4,Math.max(ww/2+4,x+dx));yy=Math.max(11,Math.min(h-11,y+dy));
        if(!labels.some(([i,j,k])=>Math.abs(xx-i)<(ww+k)/2+3&&Math.abs(yy-j)<15))break;
      }
      labels.push([xx,yy,ww]);g.fillStyle=color;g.strokeStyle=dark?"#0d192e":"#f5faff";
      g.lineWidth=3;g.lineJoin="round";g.strokeText(name,xx,yy);g.fillText(name,xx,yy);g.restore();
    }
    function point(p,name,colour,rad){
      const [x,y]=project(p);
      g.beginPath();g.arc(x,y,rad,0,Math.PI*2);g.fillStyle=colour;g.fill();
      g.strokeStyle=dark?"#0e1930":"#fff";g.lineWidth=1.4;g.stroke();
      label(p,name,colour,650,[x>w/2?12:-12,y>h/2?12:-12]);
    }
    if(axes){
      const power=10**Math.floor(Math.log10(radius/3)),q=radius/3/power;
      const step=(q<=1?1:q<=2?2:q<=5?5:10)*power;
      const ext=radius*3.3,baseX=Math.round(middle[0]/step)*step,baseY=Math.round(middle[1]/step)*step;
      for(let t=-10;t<=10;t++){
        const x=baseX+t*step,y=baseY+t*step;
        line([x,baseY-ext,0],[x,baseY+ext,0],ground,.8,[],.26);
        line([baseX-ext,y,0],[baseX+ext,y,0],ground,.8,[],.26);
      }
      for(let i=0;i<3;i++){
        const start=origin.slice(),end=origin.slice();
        start[i]=Math.min(0,middle[i]-radius*1.14);end[i]=Math.max(0,middle[i]+radius*1.19);
        line(start,end,muted,1.1,[],.84,true);
        label(end,"xyz"[i],muted,500,[9,-9]);
        if(ratio*step>16){
          for(let t=-4;t<=4;t++){
            const pos=(Math.round(middle[i]/step)+t)*step;
            if(!pos||pos<start[i]||pos>end[i])continue;
            const p=origin.slice();p[i]=pos;
            const [x,y]=project(p);
            g.fillStyle=muted;g.fillRect(x-1.2,y-1.2,2.4,2.4);
          }
        }
      }
      if(!nodes.some(n=>len(n.p)<1e-10))label(origin,"O",muted,500,[-9,11]);
      g.font='12px "Microsoft YaHei",sans-serif';g.fillStyle=muted;g.textAlign="left";g.fillText("每格 "+SpaceMath.fmt(step),12,h-13);
    }
    const depth=poly=>poly.reduce((n,p)=>n+project(p)[2],0)/poly.length;
    faces.slice().sort((a,b)=>depth(a)-depth(b)).forEach(face=>poly(face,blue,.047,.65));
    edges.forEach(([u,v])=>line(u,v,muted,1.45,[],.77));
    planes.forEach((p,i)=>poly(p,i?purple:blue,.20,2.05));
    function ring(c,n,r,col,fill){
      const u=unit(cross(n,Math.abs(unit(n)[0])>.88?[0,1,0]:[1,0,0])),v=unit(cross(n,u));
      const pts=Array.from({length:96},(_,i)=>plus(c,plus(scale(u,r*Math.cos(i*Math.PI/48)),scale(v,r*Math.sin(i*Math.PI/48)))));
      poly(pts,col,fill,1.5);
    }
    if(kind==="sphere"&&result){
      const [x,y]=project(scene.ordered[0]);g.beginPath();g.arc(x,y,ratio*result.radius,0,Math.PI*2);
      g.strokeStyle=blue;g.lineWidth=1.6;g.stroke();g.save();g.fillStyle=blue;g.globalAlpha=.09;g.fill();g.restore();
      ring(scene.ordered[0],[0,0,1],result.radius,blue,0);
      if(result.section>0)ring(result.center,result.normal,result.section,orange,.27);
    }
    lines.forEach(([u,v],i)=>{
      const colour=[orange,purple,blue,muted][i%4],dir=minus(v,u);
      if(len(dir)&&["ll","pl","lp","dihedral"].includes(kind)){
        const pad=scale(unit(dir),radius*.18);
        line(minus(u,pad),plus(v,pad),colour,1.2,[4,4],.8);
      }
      line(u,v,colour,3.1,[],1,["vectors","basis","pair"].includes(kind));
    });
    if(result){
      result.segments.forEach(s=>line(s.p,s.q,s.type==="intersection"?orange:s.type==="normal"?blue:purple,2.1,s.type==="dash"?[5,4]:[],.95,s.type==="normal"));
      if(["plane","pf","lp","pp"].includes(kind)){
        planes.forEach((plane,i)=>{
          const offset=kind==="lp"?2:kind==="pf"?1:i*3;
          const [p,q,t]=scene.ordered.slice(offset,offset+3),n=SpaceMath.normal(p,q,t);
          if(!len(n))return;
          const c=scale(plane.reduce(plus,origin),1/plane.length);
          const end=plus(c,scale(unit(n),radius*.55));
          line(c,end,i?purple:blue,2,[4,3],1,true);label(end,planes.length>1?"n"+(i+1):"n",i?purple:blue);
        });
      }
      // 在原空间画弧后再投影。图上的角随视角改变，读数取自三维向量。
      function markAngle(vertex,u,v){
        if(!len(u)||!len(v)||!result.angle||!Number.isFinite(result.angle))return;
        const a=unit(u),b=unit(v),z=cross(a,b);
        if(len(z)<1e-10)return;
        const axis=unit(cross(z,a)),r=radius*.225,theta=result.angle*Math.PI/180;
        const at=t=>plus(vertex,scale(plus(scale(a,Math.cos(t)),scale(axis,Math.sin(t))),r));
        if(Math.abs(result.angle-90)<1e-7){
          const corner=plus(vertex,scale(plus(a,b),r*.7));
          line(plus(vertex,scale(a,r*.7)),corner,orange,1.9);
          line(corner,plus(vertex,scale(b,r*.7)),orange,1.9);
        }else{
          const list=Array.from({length:33},(_,i)=>at(theta*i/32));
          poly([vertex,...list],orange,.17);
          list.slice(1).forEach((q,i)=>line(list[i],q,orange,2));
        }
        label(plus(vertex,scale(minus(at(theta/2),vertex),1.5)),"θ",orange,700,[0,0]);
      }
      const [A,B,C,D,E,F]=scene.ordered;
      if(kind==="lp"&&result.intersection){
        const p=result.intersection,n=SpaceMath.normal(C,D,E);
        const end=len(minus(A,p))>len(minus(B,p))?A:B;
        const foot=SpaceMath.footPlane(end,C,n);
        const base=result.perp?minus(D,C):minus(foot,p);
        line(end,foot,purple,1.65,[5,4]);line(p,plus(p,base),orange,1.7,[5,4]);
        markAngle(p,minus(end,p),base);
      }
      if(kind==="dihedral"){
        const [x,y]=result.segments;
        markAngle(x.p,minus(x.q,x.p),minus(y.q,y.p));
      }
      if(kind==="vectors")markAngle(origin,A,B);
      if(kind==="ll"&&!result.parallel){
        const p=result.intersection||result.segments[0].p;
        const ray=(a,b)=>len(minus(b,p))>len(minus(a,p))?minus(b,a):minus(a,b);
        const u=unit(ray(A,B)),w=unit(ray(C,D)),v=dot(u,w)<0?scale(w,-1):w;
        line(p,plus(p,scale(u,radius*.48)),orange,1.8,[4,3]);
        line(p,plus(p,scale(v,radius*.48)),purple,1.8,[4,3]);
        markAngle(p,u,v);
      }
      if(kind==="pp"&&result.intersection){
        const center=scale(scene.ordered.reduce(plus,origin),1/6);
        const p=SpaceMath.footLine(center,result.intersection,result.direction);
        const u=unit(cross(SpaceMath.normal(A,B,C),result.direction));
        const w=unit(cross(SpaceMath.normal(D,E,F),result.direction));
        const r=dot(u,minus(center,p))<0?scale(u,-1):u,v=dot(r,w)<0?scale(w,-1):w;
        line(p,plus(p,scale(r,radius*.58)),blue,2,[5,3]);
        line(p,plus(p,scale(v,radius*.58)),purple,2,[5,3]);
        markAngle(p,r,v);
      }
      result.marks.forEach(m=>{
        if(!nodes.some(n=>len(minus(n.p,m.p))<1e-9*radius))point(m.p,m.name,purple,3.8);
      });
    }
    nodes.slice().sort((a,b)=>project(a.p)[2]-project(b.p)[2]).forEach(n=>{
      const active=selected.includes(n.name),[x,y]=project(n.p);
      if(active){g.save();g.fillStyle=blue;g.globalAlpha=.16;g.beginPath();g.arc(x,y,11,0,Math.PI*2);g.fill();g.restore();}
      point(n.p,n.name,active?blue:ink,active?5.5:4.5);hit.push({x,y,name:n.name});
    });
  }
  function pinch(){const [p,q]=[...touches.values()];return Math.hypot(p.x-q.x,p.y-q.y);}
  function enlarge(s){zoom=Math.max(.32,Math.min(5,zoom*s));drawSoon();}
  function rotate(x,y){az+=x;el=Math.min(1.5,Math.max(-1.5,el+y));drawSoon();}
  canvas.addEventListener("pointerdown",e=>{
    if(e.button!==0)return;
    canvas.setPointerCapture(e.pointerId);
    touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
    tap=touches.size===1?[e.clientX,e.clientY]:null;canvas.classList.add("drag");
  });
  canvas.addEventListener("pointermove",e=>{
    const old=touches.get(e.pointerId);if(!old)return;
    const before=touches.size===2?pinch():0;
    touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(tap&&Math.hypot(e.clientX-tap[0],e.clientY-tap[1])>5)tap=null;
    if(before)enlarge(pinch()/before);
    else if(touches.size===1&&!tap)rotate((e.clientX-old.x)*.011,(e.clientY-old.y)*.009);
  });
  function up(e){
    if(!touches.has(e.pointerId))return;
    if(tap&&e.type==="pointerup"){
      const box=canvas.getBoundingClientRect(),x=e.clientX-box.left,y=e.clientY-box.top;
      let best=null,dist=21;
      hit.forEach(p=>{const d=Math.hypot(x-p.x,y-p.y);if(d<=dist){best=p.name;dist=d;}});
      if(best)pick(best);
    }
    touches.delete(e.pointerId);tap=null;
    if(!touches.size)canvas.classList.remove("drag");
  }
  for(const event of ["pointerup","pointercancel","lostpointercapture"])canvas.addEventListener(event,up);
  canvas.addEventListener("wheel",e=>{e.preventDefault();enlarge(Math.exp(-e.deltaY*.0012));},{passive:false});
  canvas.addEventListener("keydown",e=>{
    const map={ArrowLeft:[-.12,0],ArrowRight:[.12,0],ArrowDown:[0,.12],ArrowUp:[0,-.12]};
    if(map[e.key]){e.preventDefault();rotate(...map[e.key]);}
    else if(["+","=","-"].includes(e.key)){e.preventDefault();enlarge(e.key==="-"?.9:1.11);}
  });
  new ResizeObserver(drawSoon).observe(canvas);
  new MutationObserver(drawSoon).observe(document.documentElement,{attributes:true,attributeFilter:["data-skin"]});
  return {set(s){scene=s;drawSoon();},reset(){az=-.515;el=.50;zoom=1;drawSoon();},axes(v){axes=v;drawSoon();},zoom:enlarge};
}
