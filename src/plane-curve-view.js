/* 曲线图层只缓存当前视口的路径。移动已有点或悬停时不重复采样。 */
const PlaneCurveView=(()=>{
  "use strict";
  function color(index,c){
    return [c.blue,c.violet,c.gold,c.red,c.sky,c.ink][index%6];
  }
  function make(view,item,dense){
    const {w,h,unit,screen,world}=view,{curve,info,env}=item;
    const path=new Path2D(),{kind}=curve;
    function plotFunction(vertical,fn){
      const count=vertical?h:w;
      const point=t=>{
        const p=world(vertical?[0,t]:[t,0]);
        const u=vertical?p[1]:p[0],v=fn(u);
        return screen(vertical?[v,u]:[u,v]);
      };
      let prev=null;
      for(let i=0;i<=count;i++){
        const p=point(i);
        if(!p.every(Number.isFinite)){prev=null;continue;}
        if(prev){
          const j=vertical?0:1;
          if(Math.max(prev[j],p[j])>=-5&&Math.min(prev[j],p[j])<=(vertical?w:h)+5){
            let valid=true;
            if(Math.abs(prev[j]-p[j])>6){
              const middle=point(i-.5)[j];
              valid=Number.isFinite(middle)&&Math.abs(middle-(p[j]+prev[j])/2)<=Math.abs(prev[j]-p[j])*.36+1;
            }
            if(valid){path.moveTo(...prev);path.lineTo(...p);}
          }
        }
        prev=p;
      }
    }
    if(kind==="formula"){
      if(curve.dependent)plotFunction(curve.dependent==="x",info.value);
      else{
        const step=Math.max(2.7,Math.min(10,Math.sqrt(w*h*(1+dense*.32)/51000)));
        traceLevel(path,view,(x,y)=>curve.f(x,y,env),step);
      }
    }else if(kind==="ellipse"||kind==="circle"){
      const {center,a,b,vertical}=info;
      if(Math.max(a,b)*unit>2e6)traceLevel(path,view,(x,y)=>curve.f(x,y,env),3);
      else path.ellipse(...screen(center),unit*(vertical?b:a),unit*(vertical?a:b),0,0,2*Math.PI);
    }else if(kind==="parabola"){
      const {center:[h,k],a,vertical}=info;
      plotFunction(!vertical,t=>(vertical?k:h)+(t-(vertical?h:k))**2/(4*a));
    }else{
      // 分别用两支上的横坐标或纵坐标采样，保留顶点处的连续性。
      const {center:[h,k],a,b,vertical}=info;
      for(const sign of [-1,1])plotFunction(!vertical,t=>(vertical?k:h)+sign*a*Math.hypot(1,(t-(vertical?h:k))/b));
    }
    return path;
  }
  const cache=new Map();
  function render(view,items,chosen,aux,intersections){
    const {ctx,w,h,unit,c,stroke,dot,label,screen,world}=view;
    const frame=[w,h,unit,...world([0,0])].join("/");
    const seen=new Set();
    const dense=items.filter(o=>!o.curve.dependent&&o.curve.kind==="formula").length;
    for(const item of items){
      const {id,curve,info,env,index}=item;
      if(!info||item.hidden)continue;
      seen.add(id);
      const tag=[frame,curve.title,...curve.params.map(k=>env[k]),dense].join("|");
      let path=cache.get(id);
      if(!path||path.tag!==tag){path={tag,data:make(view,item,dense)};cache.set(id,path);}
      const ink=color(index,c);
      ctx.save();ctx.lineJoin="round";ctx.lineCap="round";ctx.strokeStyle=ink;
      if(chosen===id){ctx.lineWidth=7;ctx.globalAlpha=.095;ctx.stroke(path.data);}
      ctx.globalAlpha=1;ctx.lineWidth=chosen===id?2.6:2.1;ctx.stroke(path.data);
      ctx.restore();
    }
    for(const id of cache.keys())if(!seen.has(id))cache.delete(id);
    if(aux){
      const active=items.find(it=>chosen===it.id);
      if(active?.info&&!active.hidden){
        const ink=color(active.index,c);
        for(const [p,q] of active.info.lines){
          const a=screen(p),b=screen(q),delta=PlaneMath.sub(b,a);
          if(!PlaneMath.norm(delta))continue;
          const extent=PlaneMath.scale(delta,(Math.hypot(...a)+w+h)/PlaneMath.norm(delta));
          stroke(PlaneMath.sub(a,extent),PlaneMath.add(a,extent),ink,1.4,[6,5],.7);
        }
        for(const [p,s] of active.info.marks){dot(p,4.5,ink,c.paper,2);label(p,s,ink);}
      }
    }
    intersections.forEach((p,i)=>{
      dot(p,5.3,c.gold,c.paper,2.1);
      if(intersections.length<=16)label(p,"P"+(i+1),c.gold);
    });
  }
  return {color,render};
})();
