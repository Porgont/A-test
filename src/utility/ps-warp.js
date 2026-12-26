/* 以归一化坐标保存三次 Bézier 曲面的偏移量。分割只细分控制网，不重采样位图。 */
function createPsWarpGrid(){
  const limit=12;
  const even=n=>Array.from({length:n+1},(_,i)=>i/n);
  function freshWarp(n=3,m=n){
    return {style:"custom",bend:0,h:0,v:0,vertical:false,n,m,xs:even(n),ys:even(m),
      links:{},delta:new Float64Array(2*(3*n+1)*(3*m+1))};
  }
  function copy(w){
    return w&&{...w,xs:w.xs.slice(),ys:w.ys.slice(),links:{...w.links},delta:Array.from(w.delta)};
  }
  function read(w){
    const valid=(v,n)=>Array.isArray(v)&&Number.isInteger(n)&&n>=1&&n<=limit&&v.length===n+1&&v[0]===0&&v[n]===1&&v.every((p,i)=>Number.isFinite(p)&&(!i||p-v[i-1]>=.001));
    if(!w||!valid(w.xs,w.n)||!valid(w.ys,w.m)||w.delta?.length!==2*(3*w.n+1)*(3*w.m+1)||
        !Array.isArray(w.delta)||!w.delta.every(d=>Number.isFinite(d)&&Math.abs(d)<1000))return null;
    if(![w.bend,w.h,w.v].every(d=>Number.isFinite(d)&&Math.abs(d)<=100))return null;
    return {...copy(w),delta:Float64Array.from(w.delta)};
  }
  function segment(x,t){
    let i=0;while(i<x.length-2&&x[i+1]<=t)i++;
    return i;
  }
  function basis(x,t){
    const i=segment(x,t),a=Math.min(1,Math.max(0,(t-x[i])/(x[i+1]-x[i]))),b=1-a;
    return [3*i,b*b*b,3*a*b*b,3*b*a*a,a*a*a];
  }
  function warpDelta(w,u,v){
    const a=basis(w.xs,u),b=basis(w.ys,v),stride=3*w.n+1;
    let x=0,y=0;
    for(let j=0;j<4;j++){
      let k=2*((b[0]+j)*stride+a[0]);
      for(let i=1;i<=4;i++,k+=2){const f=a[i]*b[j+1];x+=f*w.delta[k];y+=f*w.delta[k+1]}
    }
    return {x,y};
  }
  // 每条控制线上做 de Casteljau 分割。删除时由端点的一阶导数恢复切线。
  function editLine(w,axis,t,remove=false,max=limit){
    const vertical=axis==="x",xs=vertical?w.xs:w.ys;
    const at=remove?xs.findIndex(x=>Math.abs(x-t)<1e-7):segment(xs,t)+1;
    if(remove?(at<=0||at>=xs.length-1):(xs.length>max||t-xs[at-1]<.002||xs[at]-t<.002))return false;
    const z=(t-xs[at-1])/(xs[at+(remove?1:0)]-xs[at-1]),start=3*(at-1);
    const oldStride=3*w.n+1,newStride=oldStride+(vertical?(remove?-3:3):0);
    const count=vertical?3*w.m+1:oldStride,span=3*(xs.length-1)+1;
    const out=new Float64Array(w.delta.length+count*(remove?-6:6));
    const mix=(a,b)=>a+(b-a)*z;
    for(let line=0;line<count;line++){
      for(let c=0;c<2;c++){
        const idx=(i,s)=>2*(vertical?line*s+i:i*s+line)+c;
        const get=i=>w.delta[idx(i,oldStride)];
        let j=0;
        const put=x=>{out[idx(j++,newStride)]=x};
        for(let i=0;i<=start;i++)put(get(i));
        const a=get(start),b=get(start+1);
        if(remove){
          const d=get(start+6);
          put(a+(b-a)/z);put(d+(get(start+5)-d)/(1-z));
        }else{
          const c2=get(start+2),d=get(start+3),ab=mix(a,b),bc=mix(b,c2),cd=mix(c2,d),abc=mix(ab,bc),bcd=mix(bc,cd);
          put(ab);put(abc);put(mix(abc,bcd));put(bcd);put(cd);
        }
        for(let i=start+(remove?6:3);i<span;i++)put(get(i));
      }
    }
    if(remove)xs.splice(at,1);else xs.splice(at,0,t);
    w.n=w.xs.length-1;w.m=w.ys.length-1;w.delta=out;
    return true;
  }
  function resizeWarpGrid(w,n,m=n){
    for(const [axis,values] of [["x",even(n)],["y",even(m)]]){
      const current=axis==="x"?w.xs:w.ys;
      for(const x of values.slice(1,-1))editLine(w,axis,x,false,limit*2);
      for(const x of current.slice(1,-1))if(!values.some(v=>Math.abs(x-v)<1e-7))editLine(w,axis,x,true);
      for(const x of values.slice(1,-1))editLine(w,axis,x);
    }
    w.links={};
  }
  const indices=(w,i)=>[i%(w.n+1),Math.floor(i/(w.n+1))];
  function control(w,x,y){return 2*((3*w.n+1)*y+x)}
  function linkKey(w,i){const [x,y]=indices(w,i);return w.xs[x]+","+w.ys[y]}
  function linked(w,i){
    const [x,y]=indices(w,i);
    return w.links[linkKey(w,i)]??((x>0&&x<w.n)||(y>0&&y<w.m));
  }
  function toggle(w,i){w.links[linkKey(w,i)]=!linked(w,i)}
  function handles(w,i){
    const [x,y]=indices(w,i),out=[];
    for(const [a,b] of [[-1,0],[1,0],[0,-1],[0,1]]){
      const du=w.xs[x+a]-w.xs[x],dv=w.ys[y+b]-w.ys[y];
      if(!Number.isFinite(du+dv))continue;
      const k=control(w,3*x+a,3*y+b);
      out.push({i,a,b,u:w.xs[x],v:w.ys[y],du:du/3,dv:dv/3,dx:w.delta[k],dy:w.delta[k+1]});
    }
    return out;
  }
  function pullHandle(w,from,h,dx,dy){
    const {i,a,b}=h,[x,y]=indices(w,i);
    function move(dir,mul){
      for(let j=-1;j<=1;j++){
        const col=3*x+dir*a+j*b,row=3*y+dir*b+j*a;if(col<0||col>3*w.n||row<0||row>3*w.m)continue;
        const k=control(w,col,row);
        w.delta[k]=from[k]+dx*mul;w.delta[k+1]=from[k+1]+dy*mul;
      }
    }
    move(1,1);
    if(linked(w,i)){
      const du=w.xs[x-a]-w.xs[x],dv=w.ys[y-b]-w.ys[y];
      if(Number.isFinite(du+dv))move(-1,(du+dv)/(3*(h.du+h.dv)));
    }
  }
  function weightNet(w,weights){
    const xCount=3*w.n+1,net=new Float64Array(w.delta.length);
    for(let j=0;j<=3*w.m;j++)for(let i=0;i<xCount;i++)net[2*(j*xCount+i)]=weights[Math.round(j/3)*(w.n+1)+Math.round(i/3)]||0;
    return net;
  }
  function weightsAt(w,u,v){
    const weights=[],ix=segment(w.xs,u),iy=segment(w.ys,v),width=w.xs[ix+1]-w.xs[ix],height=w.ys[iy+1]-w.ys[iy];
    for(const y of w.ys)for(const x of w.xs)weights.push(Math.exp(-1.1*(((u-x)/width)**2+((v-y)/height)**2)));
    const delta=weightNet(w,weights),scale=Math.max(.25,warpDelta({...w,delta},u,v).x);
    return delta.map(k=>k/scale);
  }
  return {limit,freshWarp,copy,read,warpDelta,editLine,resizeWarpGrid,indices,linked,toggle,handles,pullHandle,weightNet,weightsAt};
}
