/* 平面几何。计算只用世界坐标，绘图的缩放、平移和吸附不改变结果。 */
const PlaneMath=(()=>{
  "use strict";
  const {parse,fmt}=SpaceMath;
  const add=(a,b)=>[a[0]+b[0],a[1]+b[1]],sub=(a,b)=>[a[0]-b[0],a[1]-b[1]];
  const scale=(v,k)=>[v[0]*k,v[1]*k],dot=(a,b)=>a[0]*b[0]+a[1]*b[1],det=(a,b)=>a[0]*b[1]-a[1]*b[0];
  const norm=v=>Math.hypot(...v),sq=v=>dot(v,v),dist=(a,b)=>norm(sub(a,b)),mid=(a,b)=>scale(add(a,b),.5);
  const near=(x,size=1)=>Math.abs(x)<=1e-10*Math.abs(size);
  const coord=p=>"("+p.map(fmt).join(", ")+")";
  function measure(kind,coords,names=[],source,env={}){
    if(!coords.length||coords.some(p=>!p||p.length!==2||p.some(x=>!Number.isFinite(x))))throw Error("请先选择有效的平面点。");
    const required={pair:2,angle:3,lines:4,distance:3,polygon:3,triangle:3,circum:3,circle:2,circleLine:4,circles:4};
    if(!Object.hasOwn(required,kind))throw Error("请选择计算类型。");
    if(coords.length<required[kind])throw Error("请先选择至少 "+required[kind]+" 个点。");
    const X=GeoValues;
    const {Q,ZERO,ONE,PI,val,neg,abs,add,sub,mul,div,times,half,sq,sum,root,plus,minus,scale,
      dot,norm2,norm,det,text,coord,eq,circle:circleEq}=X;
    const points=coords.map((row,i)=>row.map((v,j)=>source?X.fromSource(source[i]?.[j],v,env):X.literal(v)));
    const tags=points.map((p,i)=>names[i]||String.fromCharCode(65+i));
    const [A,B,C,D]=tags,[a,b,c,d]=points;
    const out={title:"",detail:"",stats:[],steps:[],guides:[],marks:[],circles:[],arcs:[],lines:[],fill:[]};
    const stat=(k,v)=>out.stats.push([k,v]),step=(k,v)=>out.steps.push([k,v]);
    const mark=(p,t)=>out.marks.push([p,t]),guide=(p,q)=>out.guides.push([p,q]);
    const twin=v=>scale(v,new Q(2)),mid=(p,q)=>scale(plus(p,q),new Q(1,2)),dist=(p,q)=>norm(minus(q,p));
    const isSmall=(x,size=1)=>x instanceof Q?x.zero:near(val(x),size);
    const perp=v=>[neg(v[1]),v[0]];
    function direction(p,q){
      const v=minus(q,p);
      if(!val(norm2(v)))throw Error("两点重合，不能确定方向。请调整顶点或重新选点。");
      return v;
    }
    function line(p,q){const [x,y]=direction(p,q);return X.line([y,neg(x)],p);}
    function radius(p,q){
      const r=dist(p,q);
      if(!val(r))throw Error("圆心与圆上一点重合，半径必须大于 0。");
      return r;
    }
    function foot(p,q,v){
      const t=div(dot(minus(p,q),v),norm2(v));
      return {t,h:plus(q,scale(v,t))};
    }
    function angle(u,v,directed=false,save=false){
      const den=root(mul(norm2(u),norm2(v)));
      if(!val(den))throw Error("角的边长不能为零，请选择不同的点。");
      const dp=dot(u,v),num=directed?dp:abs(dp),cross=abs(det(u,v));
      const cos=div(num,den),sin=div(cross,den),label=X.angle(cos,sin);
      if(save){
        out.angle=Math.atan2(val(cross),val(num))*180/Math.PI;
        stat("sin θ",text(sin));stat("cos θ",text(cos));
        stat("tan θ",isSmall(num,val(den))?"不存在":text(div(cross,num)));
      }
      return {label,cos};
    }
    function within(p,a,b){
      const u=minus(p,a),v=minus(b,a);
      return isSmall(det(u,v),val(norm(u))*val(norm(v)))&&val(dot(u,minus(p,b)))<=0;
    }
    function intersects(a,b,c,d){
      if(within(a,c,d)||within(b,c,d)||within(c,a,b)||within(d,a,b))return true;
      const side=(a,b,c)=>Math.sign(val(det(minus(b,a),minus(c,a))));
      return side(a,b,c)*side(a,b,d)<0&&side(c,d,a)*side(c,d,b)<0;
    }
    if(kind==="pair"){
      const u=minus(b,a),len=norm(u);
      out.distance=len;out.mid=mid(a,b);
      out.title=A+B+" 长度 "+text(len);out.detail=val(len)?line(a,b):"两点重合";
      stat("中点 M",coord(out.mid));stat("向量 "+A+B,coord(u));
      stat("斜率",val(u[0])?text(div(u[1],u[0])):"不存在");
      if(val(len)){
        const v=val(u[1])<0||(!val(u[1])&&val(u[0])<0)?u.map(neg):u;
        stat("倾斜角",angle([ONE,ZERO],v,true).label);
      }
      guide(a,b);mark(out.mid,"M");
      step("由坐标求距离",A+B+" 的坐标差为 "+coord(u)+"。由勾股定理，距离为 √(Δx² + Δy²) "+eq(len)+"。");
      step("求中点","横、纵坐标分别取平均值，得到 M"+coord(out.mid)+"。");
      if(val(len))step("直线方程","直线平行于方向向量 "+coord(u)+"，所以 Δy(x − x₁) = Δx(y − y₁)。整理得 "+out.detail+"。");
    }else if(kind==="angle"){
      const u=direction(b,a),v=direction(b,c),theta=angle(u,v,true,true);
      out.title="∠"+A+B+C+(theta.label.startsWith("≈")?" ":" = ")+theta.label;
      out.detail=B+A+" · "+B+C+" "+eq(dot(u,v));
      guide(b,a);guide(b,c);out.arcs.push([b,u,v]);
      step("找两条射线","取 "+B+A+" = "+coord(u)+"、"+B+C+" = "+coord(v)+"，顶点是 "+B+"。");
      step("计算数量积","cos θ = ("+B+A+" · "+B+C+") / (|"+B+A+"||"+B+C+"|) "+eq(theta.cos)+"。角度取 0° 到 180°，得 "+theta.label+"。");
    }else if(kind==="lines"){
      const u=direction(a,b),v=direction(c,d),w=minus(c,a),den=det(u,v),prod=dot(u,v);
      const size=val(norm(u))*val(norm(v));
      out.parallel=isSmall(den,size);out.perp=isSmall(prod,size);
      out.lines.push([a,b],[c,d]);
      stat("直线 "+A+B,line(a,b));stat("直线 "+C+D,line(c,d));
      step("比较方向向量","u = "+coord(u)+"，v = "+coord(v)+"。uₓvᵧ − uᵧvₓ "+eq(den)+"，u · v "+eq(prod)+"。");
      if(out.parallel){
        out.coincident=isSmall(det(w,u),val(norm(w))*val(norm(u)));
        out.title=out.coincident?"两直线重合":"两直线平行";
        out.distance=out.coincident?ZERO:div(abs(det(w,u)),norm(u));stat("两线距离",text(out.distance));
        step("检查是否重合","两方向向量共线。将 "+C+" 的坐标代入第一条直线方程，"+(out.coincident?"满足等式，因此重合。":"不满足等式，因此平行且不重合。"));
      }else{
        const k=div(det(w,v),den),t=div(det(w,u),den);
        out.intersection=plus(a,scale(u,k));out.segments=[k,t].every(x=>val(x)>=-1e-10&&val(x)<=1+1e-10);
        out.title=out.perp?"两直线垂直":"两直线相交";stat("交点 I",coord(out.intersection));
        stat("两线段",out.segments?"相交":"不相交");mark(out.intersection,"I");
        out.arcs.push([out.intersection,u,val(prod)<0?v.map(neg):v]);
        step("联立直线方程","设 I = "+A+" + s u = "+C+" + t v，按坐标消元得到 s "+eq(k)+"，t "+eq(t)+"。交点为 "+coord(out.intersection)+"。");
        step("检查线段","仅当 s、t 均在 [0, 1] 中，交点才同时位于两条线段上。");
      }
      out.detail="所成角 "+angle(u,v,false,true).label;
      step("求所成角","cos θ = |u · v| / (|u||v|)，取不超过 90° 的角。"+(out.perp?"数量积为零，故两直线垂直。":out.detail+"。"));
    }else if(kind==="distance"){
      const u=direction(b,c),{t,h}=foot(a,b,u),mirror=minus(twin(h),a);
      out.distance=dist(h,a);out.foot=h;out.reflected=mirror;
      out.title="点线距离 "+text(out.distance);out.detail=line(b,c);
      out.lines.push([b,c]);mark(h,"H");mark(mirror,A+"′");guide(a,mirror);
      stat("垂足 H",coord(h));stat("对称点 "+A+"′",coord(mirror));
      stat("到线段的距离",text(dist(a,val(t)<0?b:val(t)>1?c:h)));
      step("求投影","设 H = "+B+" + t · "+B+C+"。因 "+A+"H ⊥ "+B+C+"，t = ("+B+A+" · "+B+C+") / |"+B+C+"|² "+eq(t)+"。");
      step("求距离与对称点","垂足 H"+coord(h)+"，距离 |"+A+"H| "+eq(out.distance)+"。H 是 "+A+" 与 "+A+"′ 的中点，对称点为 2H − "+A+" = "+coord(mirror)+"。");
    }else if(kind==="polygon"){
      const N=points.length,local=points.map(p=>minus(p,a)),turns=new Set();
      let twice=ZERO,perimeter=ZERO,center=[ZERO,ZERO],size=0;
      for(let i=0;i<N;i++){
        const j=(i+1)%N,p=local[i],q=local[j],t=local[(i+2)%N];
        const u=direction(p,q),v=direction(q,t),cross=det(p,q);
        for(let k=i+1;k<N;k++)if(k!==j&&(k+1)%N!==i&&intersects(p,q,local[k],local[(k+1)%N]))
          throw Error("边 "+tags[i]+tags[j]+" 和 "+tags[k]+tags[(k+1)%N]+" 相交。请沿边界顺序选点，避免自交。");
        if(isSmall(det(u,v),val(norm(u))*val(norm(v)))){
          if(val(dot(u,v))<0)throw Error("相邻两条边发生重叠。请检查选点顺序。");
        }else turns.add(Math.sign(val(det(u,v))));
        perimeter=add(perimeter,norm(u));twice=add(twice,cross);size+=Math.abs(val(cross));center=plus(center,scale(plus(p,q),cross));
      }
      if(isSmall(twice,size))throw Error("这些点不能围成非零面积的多边形。");
      out.area=half(abs(twice));out.perimeter=perimeter;out.fill=points;
      out.center=plus(a,scale(center,div(ONE,times(twice,3))));out.title="面积 "+text(out.area);
      out.detail=(turns.size===1?"凸":"凹")+"多边形 · "+(val(twice)>0?"逆时针":"顺时针");
      stat("周长",text(perimeter));stat("形心 G",coord(out.center));stat("顶点数",String(N));stat("内角和",(N-2)*180+"°");
      mark(out.center,"G");
      step("依次取顶点",tags.join(" → ")+" → "+A+"。相邻点的距离相加得到周长 "+text(perimeter)+"。");
      step("鞋带公式","将末点与首点相接。S = |Σ(xᵢyᵢ₊₁ − yᵢxᵢ₊₁)| / 2 "+eq(out.area)+"。");
      step("形心","用每条边与原点所成三角形的有向面积加权其重心，得到 G"+coord(out.center)+"。");
    }else if(kind==="triangle"||kind==="circum"){
      const u=direction(a,b),v=direction(a,c),m=det(u,v);
      if(isSmall(m,val(norm(u))*val(norm(v))))throw Error("三点共线，无法构成三角形或确定唯一圆。");
      const lengths=[dist(b,c),norm(v),norm(u)],perimeter=sum(lengths),area=half(abs(m));
      const center=plus(a,scale(minus(scale(perp(u),norm2(v)),scale(perp(v),norm2(u))),div(ONE,times(m,2))));
      const r2=norm2(minus(a,center)),radius=root(r2);
      out.center=center;out.radius=radius;
      if(kind==="triangle"){
        const [x,y,z]=lengths.slice().sort((l,r)=>val(l)-val(r)),gap=sub(sq(z),add(sq(x),sq(y)));
        const centerG=scale(plus(plus(a,b),c),new Q(1,3));
        const weighted=points.slice(0,3).map((p,i)=>scale(p,lengths[i])).reduce(plus);
        const centerI=weighted.map(t=>div(t,perimeter)),centerH=minus(plus(plus(a,b),c),twin(center));
        const inner=div(times(area,2),perimeter);
        const regular=isSmall(sub(z,x),val(z)),iso=isSmall(sub(x,y),val(y))||isSmall(sub(z,y),val(z));
        const type=isSmall(gap,val(sq(z)))?"直角":val(gap)<0?"锐角":"钝角";
        out.area=area;out.perimeter=perimeter;out.fill=points;out.centroid=centerG;out.incenter=centerI;out.orthocenter=centerH;
        out.title=regular?"等边三角形":(iso?"等腰":"")+type+"三角形";
        out.detail="面积 "+text(area)+"　周长 "+text(perimeter);
        const angles=points.map((p,i)=>angle(minus(points[(i+1)%3],p),minus(points[(i+2)%3],p),true).label);
        stat(A+B+" · "+B+C+" · "+C+A,[lengths[2],lengths[0],lengths[1]].map(text).join("，"));
        stat("∠"+A+" · ∠"+B+" · ∠"+C,angles.join("，"));
        stat("重心 G",coord(centerG));stat("垂心 H",coord(centerH));stat("内心 I",coord(centerI));stat("外心 O",coord(center));
        stat("内切圆半径",text(inner));stat("外接圆半径",text(radius));
        out.constructions={
          centroid:{marks:[[centerG,"G"]],guides:points.map((p,i)=>[p,mid(points[(i+1)%3],points[(i+2)%3])])},
          orthocenter:{marks:[[centerH,"H"]],guides:points.flatMap((p,i)=>{
            const s=points[(i+1)%3],t=points[(i+2)%3],h=foot(p,s,minus(t,s)).h;
            return [[p,h],[p,centerH],[s,h]];
          })},
          incenter:{marks:[[centerI,"I"]],circles:[[centerI,inner]],guides:points.map(p=>[p,centerI])},
          circumcenter:{marks:[[center,"O"]],circles:[[center,radius]],guides:points.map(p=>[center,p])}
        };
        step("分类与面积","最长边的平方减去另两边的平方和，得到 "+text(gap)+"。用底乘高的一半，S = |Δx₁Δy₂ − Δy₁Δx₂| / 2 "+eq(area)+"。");
        step("求内角","在每个顶点取两边方向向量 u、v，用 cos θ = (u · v) / (|u||v|) 求出三个角，和为 180°。");
        step("重心、内心与垂心","G 是三顶点的坐标平均值。按各点所对边长加权平均得到 I，内切圆半径等于 2S 除以周长。垂心满足 H = 3G − 2O。");
      }else{
        out.title="外接圆半径 "+text(radius);out.detail=circleEq(center,r2);
        out.circles.push([center,radius]);mark(center,"O");
        stat("圆心 O",coord(center));stat("圆周长",text(mul(PI,times(radius,2))));stat("圆面积",text(mul(PI,r2)));
      }
      step("求外接圆","由 |O"+A+"|² = |O"+B+"|² = |O"+C+"|²，展开、相减消去二次项。解两条中垂线方程得 O"+coord(center)+"，半径为 "+text(radius)+"。");
    }else{
      const r=radius(a,b),r2=norm2(minus(a,b));
      out.radius=r;out.center=a;out.circles.push([a,r]);
      out.detail=circleEq(a,r2);out.title="半径 "+text(r);
      step("由圆心和圆上点求圆","半径为 |"+A+B+"| "+eq(r)+"。动点到 "+A+" 的距离为定值，所以 "+out.detail+"。");
      if(kind==="circle"){
        stat("圆心 "+A,coord(a));stat("直径",text(times(r,2)));stat("周长",text(mul(PI,times(r,2))));stat("面积",text(mul(PI,r2)));
        stat(B+" 处切线",X.line(minus(b,a),b));
        guide(a,b);
        step("求周长与切线","C = 2πr，S = πr²。圆在 "+B+" 点的切线经过 "+B+"，并且垂直于半径 "+A+B+"。");
      }else{
        let footPoint,baseDir,h2,cut;
        const intersections=[];
        if(kind==="circleLine"){
          const dir=direction(c,d),{h}=foot(a,c,dir),distance=dist(a,h);
          out.lines.push([c,d]);out.distance=distance;guide(a,h);
          h2=sub(r2,norm2(minus(a,h)));
          cut=isSmall(h2,val(r2))?1:val(h2)<0?0:2;
          out.title="直线与圆"+["相离","相切","相交"][cut];
          stat("圆心到直线",text(distance));stat("垂足 H",coord(h));mark(h,"H");
          step("比较距离与半径","过圆心作直线 "+C+D+" 的垂线，垂足为 H"+coord(h)+"，圆心到直线距离为 "+text(distance)+"。距离与半径比较，得"+out.title+"。");
          footPoint=h;baseDir=dir;
        }else{
          const s=radius(c,d),s2=norm2(minus(c,d)),length=dist(a,c),diff=abs(sub(r,s)),total=add(r,s);
          out.circles.push([c,s]);out.distance=length;guide(a,c);
          const same=val(length)===0&&isSmall(sub(r,s),val(total));
          const type=same?"重合":isSmall(sub(length,total),val(total))?"外切":val(length)>val(total)?"外离":
            isSmall(sub(length,diff),val(total))?"内切":val(length)<val(diff)?"内含":"相交";
          out.title="两圆"+type;cut=type==="相交"?2:type.includes("切")?1:0;
          stat("两半径",text(r)+"，"+text(s));stat("圆心距",text(length));stat("第二个圆",circleEq(c,s2));
          step("比较圆心距","d "+eq(length)+"，R + r "+eq(total)+"，|R − r| "+eq(diff)+"。由圆心距与两半径的关系可知"+out.title+"。");
          if(same){out.coincident=true;stat("交点","无穷多个");}
          if(cut&&val(length)){
            const delta=minus(c,a),d2=norm2(delta),t=div(add(sub(r2,s2),d2),times(d2,2));
            footPoint=plus(a,scale(delta,t));baseDir=perp(delta);h2=sub(r2,mul(sq(t),d2));
            step("确定公共弦的位置","两圆方程相减得到公共弦所在的直线。弦中点沿第一圆心到第二圆心方向的有向距离为 (R² − r² + d²)/(2d) "+eq(mul(t,length))+"。");
          }
        }
        if(cut&&footPoint){
          const h=cut===1?ZERO:root(h2);
          const delta=scale(baseDir,cut===1?ZERO:root(div(h2,norm2(baseDir))));
          intersections.push(plus(footPoint,delta));
          if(cut===2){
            intersections.push(minus(footPoint,delta));guide(...intersections);
            stat("弦长",text(times(h,2)));step("求两个交点","用勾股定理求得半弦长为 "+text(h)+"。从弦中点沿弦的两个方向各取该距离，得到两个交点。");
          }else step("求切点","相切时半弦长为 0，两交点合并为切点。");
          intersections.forEach((p,i)=>{const name=i?"V":"U";mark(p,name);stat((cut===1?"切点 ":"交点 ")+name,coord(p));});
        }
        out.intersections=intersections;
      }
    }
    return X.plotValue(out);
  }
  const goals={
    pair:[["length","两点距离"]],triangle:[["area","三角形面积"]],circum:[["area","三角形面积"]],
    angle:[["angle","内角 (°)"],["cos","余弦"],["sin","正弦"]],
    lines:[["angle","两线夹角 (°)"],["parallel","平行"],["perp","垂直"]],
    distance:[["distance","点线距离"],["on","点在线上"]],
    circle:[["length","半径"]],circleLine:[["distance","圆心到直线距离"]],circles:[["length","圆心距"]]
  };
  function solve(kind,source,values,key,goal,target,lo,hi,rawTarget){
    const point=p=>[parse(p[0]),parse(p[1]),parse("0")];
    const vector=(a,b)=>point(a.map((s,i)=>"("+s+")-("+b[i]+")"));
    let rows=source.map(point),mode="pair";
    if(kind==="triangle"||kind==="circum")mode="plane";
    if(kind==="angle"){mode="vectors";rows=[vector(source[0],source[1]),vector(source[2],source[1])];}
    if(kind==="lines")mode="ll";
    if(kind==="distance")mode="pl";
    if(kind==="circleLine"){rows=[rows[0],rows[2],rows[3]];mode="pl";}
    if(kind==="circles")rows=[rows[0],rows[2]];
    const result=SpaceMath.solve(mode,rows,values,key,goal,target,lo,hi,rawTarget);
    result.entries=result.entries.filter(({value:x})=>{
      try{measure(kind,source.map(p=>p.map(s=>parse(s).number({...values,[key]:x}))));return true;}
      catch(_){return false;}
    });
    result.values=result.entries.map(e=>e.value);
    return result;
  }
  return {measure,goals,solve,add,sub,dist,norm,scale,mid,coord,parse,fmt};
})();
