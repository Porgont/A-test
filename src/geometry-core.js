/* 向量与空间几何。坐标表达式只经白名单语法解析，不执行用户代码。 */
const SpaceMath = (function(){
  "use strict";
  const sq=x=>x*x, dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
  const plus=(a,b)=>a.map((x,i)=>x+b[i]), minus=(a,b)=>a.map((x,i)=>x-b[i]), scale=(a,k)=>a.map(x=>x*k);
  const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a], len=a=>Math.hypot(...a);
  const zero=[0,0,0],eps=1e-10, near=(x,size)=>Math.abs(x)<=eps*Math.abs(size);
  const trim=p=>{while(p.length>1&&p[p.length-1]===0)p.pop();return p;};
  const sum=(p,q)=>trim(Array.from({length:Math.max(p.length,q.length)},(_,i)=>(p[i]||0)+(q[i]||0)));
  const times=(p,k)=>trim(p.map(x=>x*k));
  const sub=(p,q)=>sum(p,times(q,-1));
  function mul(p,q){
    if(p.length+q.length>34)throw Error("方程超过 32 次，请简化坐标或改用滑条观察。");
    const v=Array(p.length+q.length-1).fill(0);
    p.forEach((x,i)=>q.forEach((y,j)=>v[i+j]+=x*y));
    return trim(v);
  }
  const valueAt=(p,x)=>p.reduceRight((s,v)=>s*x+v,0);
  const functions={sqrt:Math.sqrt,sin:Math.sin,cos:Math.cos,tan:Math.tan,abs:Math.abs};
  function parse(source){
    const text=String(source).trim().replace(/[−–]/g,"-").replace(/[×·]/g,"*").replaceAll("÷","/").replaceAll("π","pi").replaceAll("√","sqrt").replaceAll("²","^2").replaceAll("³","^3").replaceAll("（","(").replaceAll("）",")");
    if(!text||text.length>110)throw Error("请填写坐标，每项最多 110 个字符。");
    const names=new Set(),tokens=[];
    const re=/\s*(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?|sqrt|sin|cos|tan|abs|pi|[A-Za-z]|[-+*/^()])/y;
    let i=0;
    while(i<text.length){
      re.lastIndex=i;const t=re.exec(text);
      if(!t)throw Error("无法识别“"+text[i]+"”。请用数字、字母和四则运算。");
      if(/^[\d.]/.test(t[1])&&/^[\d.]/.test(tokens.at(-1)||""))throw Error("两个数之间需要运算符，请检查小数点。");
      tokens.push(t[1]);i=re.lastIndex;
    }
    let pos=0;
    const eat=s=>tokens[pos]===s&&!!(++pos);
    function primary(){
      if(eat("(")){const r=add();if(!eat(")"))throw Error("请补全右括号。");return r;}
      const t=tokens[pos++];
      if(!t)throw Error("表达式还没写完。");
      if(t in functions){
        if(!eat("("))throw Error(t+" 的参数需要括号，例如 "+t+"(2)。");
        const child=add();if(!eat(")"))throw Error("请补全函数的右括号。");
        return (env,v)=>{
          const a=child(env,v);
          if(a.length>1)throw Error("待求参数出现在 "+t+" 内。此时可用滑条观察，或改写为多项式。");
          return [functions[t](a[0])];
        };
      }
      if(t==="pi")return ()=>[Math.PI];
      if(/^[a-zA-Z]$/.test(t)){
        names.add(t);return (env,v)=>t===v?[0,1]:[env[t]];
      }
      if(!Number.isFinite(Number(t)))throw Error("请检查“"+t+"”附近的表达式。");
      return ()=>[Number(t)];
    }
    function unary(){
      if(eat("-")){const child=unary();return (env,v)=>times(child(env,v),-1);}
      if(eat("+"))return unary();
      const left=primary();
      if(!eat("^"))return left;
      const right=unary();
      return (env,v)=>{
        const a=left(env,v),b=right(env,v);
        if(a.length===1&&b.length===1)return [a[0]**b[0]];
        if(b.length>1||!Number.isInteger(b[0])||b[0]<0||b[0]>32)throw Error("含参数的幂需使用 0 至 32 的整数指数。");
        let y=[1];for(let k=0;k<b[0];k++)y=mul(y,a);return y;
      };
    }
    function product(){
      let f=unary();
      while(pos<tokens.length&&!["+", "-", ")"].includes(tokens[pos])){
        const divide=eat("/");if(!divide)eat("*");
        const a=f,b=unary();
        f=(env,v)=>{
          const p=a(env,v),q=b(env,v);
          if(!divide)return mul(p,q);
          if(q.length>1)throw Error("待求参数在分母中，请改写为多项式或拖动滑条。");
          if(q[0]===0)throw Error("分母不能为零，请调整参数。");
          return times(p,1/q[0]);
        };
      }
      return f;
    }
    function add(){
      let f=product();
      while(tokens[pos]==="+"||tokens[pos]==="-"){
        const operation=tokens[pos++]==="+"?sum:sub,a=f,b=product();
        f=(env,v)=>operation(a(env,v),b(env,v));
      }
      return f;
    }
    const tree=add();
    if(pos!==tokens.length)throw Error("括号不匹配。");
    function polynomial(env={},variable){
      const p=tree(env,variable);
      if(!p.every(Number.isFinite))throw Error("结果不在实数范围，请检查根号、分母和参数。");
      return p;
    }
    return {names:[...names],polynomial,number(env){
      const x=polynomial(env)[0];
      if(Math.abs(x)>1e8)throw Error("坐标绝对值不能超过 10⁸，请等比例缩小。");
      return x;
    }};
  }

  const fmt=x=>{
    if(!Number.isFinite(x))return "无定义";
    return String(Number(x.toPrecision(9))).replace(/^-/, "−");
  };
  const V=a=>"("+a.map(fmt).join(", ")+")";
  const normSq=a=>dot(a,a);
  function gcd(a,b){while(b){const k=a%b;a=b;b=k;}return a;}
  function radical(num,den=1,sign=1){
    if(num===0)return "0";
    const approx=()=>"≈ "+fmt(sign*Math.sqrt(num/den));
    if(!Number.isSafeInteger(num)||!Number.isSafeInteger(den)||num<0||den<=0)return approx();
    const d=gcd(num,den);num/=d;den/=d;
    if(den>10000||num*den>1e10)return approx();
    let inside=num*den,out=1;
    for(let k=2;k*k<=inside;k++){while(inside%(k*k)===0){inside/=k*k;out*=k;}}
    const g=gcd(out,den);out/=g;den/=g;
    const n=inside===1?String(out):(out===1?"":out)+"√"+inside;
    return (sign<0?"−":"")+n+(den===1?"":"/"+den);
  }
  function nonzero(v){if(!len(v))throw Error("两点重合，无法确定方向。请换一个点或调整参数。");return v;}
  // 用两个垂直条件做消元。先选绝对值较大的系数为主元，自动找一个能自由赋值的未知数。
  function orthogonal(u,v){
    const scaleU=len(u),scaleV=len(v);
    const problem="所选三点重合或共线，无法确定平面。请换一个点或调整参数。";
    if(!scaleU||!scaleV)throw Error(problem);
    const largest=a=>a.reduce((idx,x,i)=>Math.abs(x)>Math.abs(a[idx])?i:idx,0);
    const i=largest(u);
    const row=minus(scale(v,u[i]),scale(u,v[i]));
    row[i]=0;
    const j=largest(row);
    if(near(len(cross(u,v)),scaleU*scaleV)||!row[j])throw Error(problem);
    const k=3-i-j,n=[0,0,0];
    n[k]=row[j];n[j]=-row[k];
    n[i]=-(u[j]*n[j]+u[k]*n[k])/u[i];
    // 整数坐标优先取互素整数解。其余坐标把自由未知数取成 1。
    const ints=n.map(Math.round);
    if([...u,...v,...ints].every(Number.isSafeInteger)&&len(ints)>0&&
      [u,v].every(vec=>vec.every((x,h)=>Number.isSafeInteger(x*ints[h]))&&dot(vec,ints)===0)){
      const common=gcd(gcd(Math.abs(ints[0]),Math.abs(ints[1])),Math.abs(ints[2]));
      const sign=ints.find(x=>x!==0)<0?-1:1;
      ints.forEach((value,h)=>n[h]=(value/common*sign)||0);
    }else{
      const factor=n[k];n.forEach((value,h)=>n[h]=(value/factor)||0);
    }
    if(!n.every(Number.isFinite)||!len(n))throw Error(problem);
    return {n,row,i,j,k};
  }
  function normal(a,b,c){return orthogonal(minus(b,a),minus(c,a)).n;}
  function unit(a){return scale(nonzero(a),1/len(a));}
  function footLine(p,a,d){return plus(a,scale(d,dot(minus(p,a),d)/normSq(d)));}
  function footPlane(p,a,n){return minus(p,scale(n,dot(minus(p,a),n)/normSq(n)));}
  function equation(n,p){
    const rhs=dot(n,p);
    let s="";
    n.forEach((c,i)=>{
      if(c===0)return;
      const sign=c<0?"−":s?"+":"";
      s+=(s?" ":"")+sign+(s?" ":"")+(Math.abs(c)===1?"":fmt(Math.abs(c)))+"xyz"[i];
    });
    return s+" = "+fmt(rhs);
  }
  function analyze(mode,points,labels=[],k=1){
    if(!points.every(v=>v.length===3&&v.every(Number.isFinite))) throw Error("请填入三维实数坐标。");
    const [a,b,c,d,e,f]=points;
    const [A,B,C,D,E,F]=points.map((p,i)=>labels[i]||"ABCDEF"[i]);
    const r={stats:[],steps:[],segments:[],marks:[],title:"",detail:""};
    const stat=(key,value)=>r.stats.push([key,value]);
    const step=(title,value)=>r.steps.push([title,value]);
    const seg=(p,q,type="dash")=>r.segments.push({p,q,type});
    const mark=(p,name)=>r.marks.push({p,name});
    function project(p,h){
      r.foot=h;r.distance=len(minus(p,h));seg(p,h);mark(h,"H");
      stat("垂足 H",V(h));stat("对称点",V(minus(scale(h,2),p)));
      step("求垂足与对称点","H = "+V(h)+"，关于所选对象的对称点为 2H − "+V(p)+" = "+V(minus(scale(h,2),p))+"。");
    }
    function angle(cos,sin,signed=false){
      if(near(cos,1))cos=0;if(near(sin,1))sin=0;
      cos=Math.min(1,Math.max(-1,cos));sin=Math.min(1,Math.max(0,sin));
      r.cos=cos;r.sin=sin;r.angle=Math.atan2(sin,cos)*180/Math.PI;
      r.detail=(signed?"夹角 ":"所成角 ")+fmt(r.angle)+"°";
      stat("角度",fmt(r.angle)+"°");
      stat("sin θ",r.sinText||fmt(sin));stat("cos θ",r.cosText||fmt(cos));stat("tan θ",!cos?"无定义":fmt(sin/cos));
    }
    function directions(u,v,signed=false){
      const len2=normSq(u)*normSq(v),prod=dot(u,v),cr=cross(u,v);
      if(!len(u)||!len(v))throw Error("零向量没有方向，无法确定夹角。");
      r.cosText=radical(sq(prod),len2,signed&&prod<0?-1:1);
      r.sinText=radical(normSq(cr),len2);
      angle((signed?prod:Math.abs(prod))/Math.sqrt(len2),len(cr)/Math.sqrt(len2),signed);
      step("用数量积求角度",(signed?"cos θ = (u · v)":"cos θ = |u · v|")+" / (|u||v|)，u · v = "+fmt(prod)+"，|u||v| ≈ "+fmt(Math.sqrt(len2))+"。代入得 cos θ "+(r.cosText.startsWith("≈")?"":"= ")+r.cosText+"，sin θ = √(1 − cos² θ)，所以 θ ≈ "+fmt(r.angle)+"°。");
    }
    function planeInfo(a,b,c,n,tag,variable="n"){
      const u=minus(b,a),v=minus(c,a),{row,i,j,k}=orthogonal(u,v);
      const x="xyz"[i],y="xyz"[j],z="xyz"[k];
      step("设平面 "+tag+" 的法向量","平面内取两个不共线的向量 "+V(u)+"、"+V(v)+"。设 "+variable+" = (x, y, z) ≠ (0, 0, 0)，它与两个向量的数量积都为 0。");
      const reduce=v[i]===0?(u[i]===1?"由第二式得 ":"第二式不含 "+x+"，将它乘 ("+fmt(u[i])+") 得 "):"用第二式乘 ("+fmt(u[i])+")，减去第一式乘 ("+fmt(v[i])+")，消去 "+x+"，得 ";
      step("列方程并消元","① "+equation(u,zero)+"，② "+equation(v,zero)+"。"+reduce+equation(row,zero)+"。");
      const err=[u,v].map(d=>near(dot(d,n),len(d)*len(n))?0:dot(d,n));
      step("取一个非零解并检验","取 "+z+" = "+fmt(n[k])+"，解得 "+y+" = "+fmt(n[j])+"。代回①得 "+x+" = "+fmt(n[i])+
        "，所以可取 "+variable+" = "+V(n)+"。代入①、②，左边分别为 "+fmt(err[0])+"、"+fmt(err[1])+"。");
      stat(tag+" 的法向量",V(n));
    }
    if(mode==="vectors"){
      const x=cross(a,b),dp=dot(a,b);
      Object.assign(r,{dot:dp,cross:x,length:len(a),area:len(x),perp:near(dp,len(a)*len(b))&&!!(len(a)*len(b)),parallel:near(len(x),len(a)*len(b))&&!!(len(a)*len(b))});
      r.title="u × v = "+V(x);
      step("按分量计算","u + v = "+V(plus(a,b))+"，u − v = "+V(minus(a,b))+"，"+fmt(k)+"u = "+V(scale(a,k))+"。");
      step("计算数量积","u · v = "+a.map((s,i)=>"("+fmt(s)+")×("+fmt(b[i])+")").join(" + ")+" = "+fmt(dp)+"。");
      step("用右手定则确定叉积","u × v = (u₂v₃ − u₃v₂, u₃v₁ − u₁v₃, u₁v₂ − u₂v₁) = "+V(x)+"。其长度等于两向量张成的平行四边形面积。");
      stat("数量积",fmt(dp));stat("模 |u|",radical(normSq(a)));stat("模 |v|",radical(normSq(b)));
      if(len(a)&&len(b)){
        directions(a,b,true);
        const proj=scale(b,dp/normSq(b));
        stat("单位向量 û",V(unit(a)));stat("单位向量 v̂",V(unit(b)));stat("u 在 v 上的投影",V(proj));
        step("求投影向量","projᵥ u = (u · v / |v|²) v = "+V(proj)+"。");
        seg(a,proj);
        if(r.perp||r.parallel)r.detail+=r.perp?" · 两向量垂直":" · 两向量共线";
      }else r.detail="含零向量，夹角无定义";
      if(len(x))seg(zero,scale(unit(x),Math.max(len(a),len(b))*.65),"normal");
    }else if(mode==="basis"){
      const det=dot(a,cross(b,c));r.volume=Math.abs(det);r.coplanar=near(det,len(a)*len(b)*len(c));
      if(near(len(cross(a,b)),len(a)*len(b))){
        step("检验共面","u 与 v 不能给出两个独立方向，因此任意第三个向量与它们共面。");
      }else{
        const n=normal(zero,a,b);
        planeInfo(zero,a,b,n,"Ouv");
        step("检验第三个向量","w · n = "+fmt(dot(c,n))+"。数量积为 0 时，w 在前两个向量确定的平面内。");
      }
      if(r.coplanar){r.title="三个向量不能构成空间基底";r.detail="向量共面，无法唯一分解。";return r;}
      const coeff=[dot(d,cross(b,c)),dot(d,cross(c,a)),dot(d,cross(a,b))].map(x=>x/det);
      r.coordinates=coeff;r.title="基底坐标 "+V(coeff);r.detail="三个向量不共面";
      stat("平行六面体体积",fmt(r.volume));
      step("按基底分解","设 p = αu + βv + γw。按三个坐标列方程，逐次消元。"+a.map((x,i)=>equation([x,b[i],c[i]],zero).replace(" = 0"," = "+fmt(d[i])).replace("x","α").replace("y","β").replace("z","γ")).join("，")+"。");
      step("写出结果","(α, β, γ) = "+V(coeff)+"。将三个系数代入可得 p = "+V(d)+"。");
    }else if(mode==="pair"){
      const u=minus(b,a),mid=scale(plus(a,b),.5);
      const distance=radical(normSq(u));
      r.length=r.distance=len(u);r.title=A+B+(distance.startsWith("≈")?" ":" = ")+distance;r.detail="两点距离";
      stat("向量 "+A+B,V(u));stat("中点",V(mid));stat("分点 M",V(plus(a,scale(u,k))));
      step("由终点减去起点",A+B+" 的方向向量为 "+V(b)+" − "+V(a)+" = "+V(u)+"。");
      step("求距离与分点","距离 = √("+fmt(normSq(u))+")，中点 = ("+A+" + "+B+")/2 = "+V(mid)+"。分点 M = "+A+" + ("+fmt(k)+")("+B+" − "+A+")。");
      if(len(u)){
        stat("单位方向",V(unit(u)));step("写出直线","X = "+V(a)+" + s "+V(u)+"，s 取实数。");
      }else r.detail="两点重合，不能确定直线";
      mark(plus(a,scale(u,k)),"M");
    }else if(mode==="plane"){
      const n=normal(a,b,c),u=minus(b,a),v=minus(c,a),area2=normSq(cross(u,v)),area=Math.sqrt(area2)/2;
      r.normal=n;r.area=area;r.title="法向量 "+V(n);r.detail=equation(n,a);
      planeInfo(a,b,c,n,A+B+C);
      stat("三角形面积",radical(area2,4));stat("重心",V(scale(plus(plus(a,b),c),1/3)));
      stat("单位法向量",V(unit(n)));stat("周长",fmt(len(minus(a,b))+len(minus(b,c))+len(minus(c,a))));
      step("求平面方程","动点 X 满足 n · (X − "+A+") = 0。整理得 "+r.detail+"。");
      step("求三角形面积","以 "+A+B+" 为底，向量 "+A+C+" 沿底边方向的投影长度为 |"+A+C+" · "+A+B+"| / |"+A+B+"|。由勾股定理得高 h ≈ "+fmt(2*area/len(u))+"，S = |"+A+B+"|h / 2 ≈ "+fmt(area)+"。");
    }else if(mode==="pl"||mode==="pf"){
      const dir=nonzero(minus(c,b)),w=minus(a,b),plane=mode==="pf";
      let h;
      if(plane){
        const n=normal(b,c,d);
        planeInfo(b,c,d,n,B+C+D);h=footPlane(a,b,n);
        step("用法向量作投影","d = |"+B+A+" · n| / |n| = "+fmt(Math.abs(dot(w,n)))+" / "+fmt(len(n))+"。H = "+A+" − ("+B+A+" · n / |n|²)n。");
        r.distanceText=radical(sq(dot(w,n)),normSq(n));
      }else{
        h=footLine(a,b,dir);
        step("确定直线方向","u = "+B+C+" = "+V(dir)+"，w = "+B+A+" = "+V(w)+"。");
        step("求垂足","设 H = "+B+" + s u。由 "+A+"H · u = 0 得 s = (w · u)/|u|² ≈ "+fmt(dot(w,dir)/normSq(dir))+"。代回求 H，距离为 |"+A+"H|。");
        r.distanceText=radical(normSq(cross(w,dir)),normSq(dir));
      }
      project(a,h);
      r.title=(plane?"点面距离 ":"点线距离 ")+r.distanceText;r.on=near(r.distance,len(w));
      r.detail=r.on?"点在"+(plane?"平面内":"直线上"):"点在"+(plane?"平面外":"直线外");
    }else if(mode==="ll"){
      const u=nonzero(minus(b,a)),v=nonzero(minus(d,c)),w=minus(c,a),n=cross(u,v),nn=len(n),dp=dot(u,v);
      r.parallel=near(nn,len(u)*len(v));r.perp=near(dp,len(u)*len(v));
      r.coplanar=r.parallel||near(dot(w,n),nn*len(w));
      step("写出两条直线的方向","u = "+A+B+" = "+V(u)+"，v = "+C+D+" = "+V(v)+"。");
      step("比较方向向量","由坐标可知"+(r.parallel?" v = ("+fmt(dot(u,v)/normSq(u))+")u，方向平行。":"两个向量不成比例。")+"又有 u · v = "+fmt(dp)+"，因此两个方向"+(r.perp?"垂直。":"不垂直。"));
      if(r.parallel){
        r.coincident=near(len(cross(w,u)),len(w)*len(u));r.title=r.coincident?"两直线重合":"两直线平行";
        const h=footLine(c,a,u);r.distance=len(minus(c,h));seg(c,h);
        step("区分平行与重合","把 "+C+" 投影到直线 "+A+B+"，垂足 H = "+V(h)+"。距离 |"+C+"H| ≈ "+fmt(r.distance)+"，"+(r.coincident?"两条直线有公共点，所以重合。":"两条直线没有公共点，故平行。"));
      }else{
        r.title="两直线"+(r.coplanar?"相交":"异面")+(r.perp?"且垂直":"");
        const t=dot(cross(w,v),n)/normSq(n),s=dot(cross(w,u),n)/normSq(n);
        const h=plus(a,scale(u,t)),j=plus(c,scale(v,s));
        r.distance=Math.abs(dot(w,n))/nn;
        step("求公垂线或交点","在两直线上分别取 H = "+A+" + t u 和 K = "+C+" + s v。由 HK · u = HK · v = 0，解得 t ≈ "+fmt(t)+"，s ≈ "+fmt(s)+"。");
        step("判断是否共面","算得 H = "+V(h)+"，K = "+V(j)+"，|HK| ≈ "+fmt(r.distance)+"。"+(r.coplanar?"两点重合，直线相交。":"两点不同，且两直线不平行，所以异面。"));
        if(r.coplanar){r.intersection=h;stat("交点",V(h));mark(h,"I");}
        else{seg(h,j);stat("最近点 H",V(h));stat("最近点 K",V(j));}
      }
      r.strictParallel=r.parallel&&!r.coincident;
      directions(u,v);stat("线线距离",fmt(r.distance));
    }else if(mode==="lp"){
      const u=nonzero(minus(b,a)),n=normal(c,d,e),w=minus(a,c),prod=dot(u,n),side=dot(w,n);
      r.parallel=near(prod,len(u)*len(n));r.contained=r.parallel&&near(side,len(w)*len(n));
      r.strictParallel=r.parallel&&!r.contained;r.perp=near(len(cross(u,n)),len(u)*len(n));
      r.title=r.contained?"直线在平面内":r.parallel?"直线平行于平面":r.perp?"直线垂直于平面":"直线与平面斜交";
      step("取直线方向向量","u = "+A+B+" = "+V(u)+"。");
      planeInfo(c,d,e,n,C+D+E);
      step("判断位置关系","u · n = "+fmt(prod)+"。"+(r.parallel?"方向平行于平面。再算 "+C+A+" · n = "+fmt(side)+"，"+(r.contained?"因此直线在平面内。":"因此直线和平面没有公共点。"):r.perp?"又有 u = ("+fmt(prod/normSq(n))+")n，方向向量与法向量平行，因此直线垂直于平面。":"数量积非零，两个向量的坐标不成比例，因此斜交。"));
      const den=normSq(u)*normSq(n);
      r.sinText=radical(sq(prod),den);r.cosText=radical(normSq(cross(u,n)),den);
      angle(len(cross(u,n))/Math.sqrt(den),Math.abs(prod)/Math.sqrt(den));
      step("求线面角","线面角是直线与法向量锐夹角的余角。sin θ = |u · n| / (|u||n|) = "+fmt(Math.abs(prod))+" / "+fmt(Math.sqrt(den))+"，所以 θ ≈ "+fmt(r.angle)+"°。");
      r.distance=r.parallel?Math.abs(side)/len(n):0;
      stat("线面距离",fmt(r.distance));
      const h=footPlane(a,c,n);seg(a,h);
      if(!r.parallel){
        const p=plus(a,scale(u,-side/prod));r.intersection=p;stat("交点",V(p));mark(p,"I");
        step("求交点","将 X = "+A+" + s u 代入 n · (X − "+C+") = 0，得 s = "+fmt(-side/prod)+"，交点为 "+V(p)+"。");
      }else step("求线面距离","取直线上任一点，向平面作垂线。d = |"+C+A+" · n| / |n| ≈ "+fmt(r.distance)+"。");
    }else if(mode==="pp"){
      const u=normal(a,b,c),v=normal(d,e,f),w=minus(d,a),m=cross(u,v);
      r.parallel=near(len(m),len(u)*len(v));r.perp=near(dot(u,v),len(u)*len(v));
      r.coincident=r.parallel&&near(dot(u,w),len(u)*len(w));r.strictParallel=r.parallel&&!r.coincident;
      r.title=r.coincident?"两平面重合":r.parallel?"两平面平行":r.perp?"两平面垂直":"两平面相交";
      planeInfo(a,b,c,u,A+B+C,"u");planeInfo(d,e,f,v,D+E+F,"v");
      step("比较两个法向量","u · v = "+fmt(dot(u,v))+"。"+(r.parallel?"v = ("+fmt(dot(u,v)/normSq(u))+")u，两个法向量共线。再算 "+A+D+" · u = "+fmt(dot(w,u))+"，故"+r.title+"。":r.perp?"数量积为零，两个平面互相垂直。":"两个法向量不成比例，两个平面相交。"));
      r.distance=r.parallel?Math.abs(dot(w,u))/len(u):0;
      directions(u,v);stat("面面距离",fmt(r.distance));
      if(r.parallel){
        const h=footPlane(d,a,u);seg(d,h);
        step("求距离","取第二个平面上的一点到第一个平面的距离，d = |"+A+D+" · u| / |u| ≈ "+fmt(r.distance)+"。");
      }else{
        const p=scale(plus(scale(cross(v,m),dot(u,a)),scale(cross(m,u),dot(v,d))),1/normSq(m));
        r.intersection=p;r.direction=m;step("求交线","设交线方向为 d。由 d · u = d · v = 0，取 d = "+V(m)+"。联立两个平面方程找一个公共点，得到 X = "+V(p)+" + s "+V(m)+"。");
        const t=scale(unit(m),Math.max(len(minus(b,a)),len(minus(e,d))));
        seg(minus(p,t),plus(p,t),"intersection");
      }
      step("区分两种角","这里取不超过 90° 的两平面夹角。指定了棱和两侧的点时，使用“二面角”求相应的平面角。");
    }else if(mode==="dihedral"){
      const edge=nonzero(minus(c,b)),u=minus(a,footLine(a,b,edge)),v=minus(d,footLine(d,b,edge));
      if(near(len(u),len(minus(a,b)))||near(len(v),len(minus(d,b))))throw Error("确定半平面的点不能在棱上。");
      r.title="二面角 "+A+"–"+B+C+"–"+D;
      step("明确两个半平面","以 "+B+C+" 为公共棱，分别取指向 "+A+" 和 "+D+" 所在一侧的方向。");
      step("去掉沿棱的分量","设棱方向为 w = "+V(edge)+"。将 "+B+A+" 与 "+B+D+" 分别减去它们在 w 上的投影，得 u = "+V(u)+"，v = "+V(v)+"。");
      directions(u,v,true);
      step("保留余弦的正负","指定半平面时不对数量积取绝对值，所得角度范围为 0° 至 180°。");
      const mid=scale(plus(b,c),.5);seg(mid,plus(mid,u),"angle");seg(mid,plus(mid,v),"angle");
    }else if(mode==="tetra"){
      const u=minus(c,b),v=minus(d,b),w=minus(a,b),n=cross(u,v),mix=dot(w,n);
      r.coplanar=near(mix,len(w)*len(u)*len(v));r.volume=Math.abs(mix)/6;
      r.title=r.coplanar?"四点共面":"四点不共面";r.detail="三棱锥体积 "+fmt(r.volume);
      stat("底面积",radical(normSq(n),4));stat("体积",fmt(r.volume));stat("重心",V(scale(plus(plus(a,b),plus(c,d)),.25)));
      if(!near(len(n),len(u)*len(v))){
        const baseNormal=normal(b,c,d);
        planeInfo(b,c,d,baseNormal,B+C+D);
        step("判断四点共面","算得 "+B+A+" · n = "+fmt(dot(w,baseNormal))+"。"+(r.coplanar?"顶点在底面内，故四点共面。":"顶点在底面外，故四点不共面。"));
        const h=footPlane(a,b,n);seg(a,h);mark(h,"H");stat("高",fmt(Math.abs(mix)/len(n)));
        step("求高与体积","由底边和对应高得底面积 S ≈ "+fmt(len(n)/2)+"，顶点到底面的距离 h = |"+B+A+" · n| / |n| ≈ "+fmt(Math.abs(mix)/len(n))+"。所以 V = Sh / 3 ≈ "+fmt(r.volume)+"。");
      }else step("底面退化","底面三点不能确定平面，体积为零。");
      if(!r.coplanar){
        const center=plus(b,scale(plus(plus(scale(cross(v,w),normSq(u)),scale(cross(w,u),normSq(v))),scale(n,normSq(w))),1/(2*mix)));
        r.center=center;stat("外接球心",V(center));stat("外接球半径",fmt(len(minus(b,center))));
        step("确定外接球","令球心到四个点的距离相等，三组距离平方相减，得到三个线性方程。解出球心 O = "+V(center)+"。");
      }
    }else if(mode==="sphere"){
      const n=normal(c,d,e),radius=len(nonzero(minus(b,a))),h=footPlane(a,c,n),distance=len(minus(a,h));
      planeInfo(c,d,e,n,C+D+E);
      r.radius=radius;r.distance=distance;r.volume=4*Math.PI*radius**3/3;
      r.title=near(distance-radius,radius)?"平面与球相切":distance<radius?"平面与球相交":"平面与球相离";
      r.detail="球心 "+A+" · 半径 "+fmt(radius);
      stat("球心到平面",fmt(distance));stat("球表面积",fmt(4*Math.PI*radius**2));stat("球体积",fmt(r.volume));
      step("由球心和球面上一点确定球","球心为 "+V(a)+"，半径 R = |"+A+B+"| ≈ "+fmt(radius)+"。球面方程为 |X − "+A+"|² = "+fmt(radius*radius)+"。");
      step("求球心到平面的距离","d = |"+C+A+" · n| / |n| ≈ "+fmt(distance)+"。比较 d 与 R，可知"+r.title+"。");
      seg(a,h);mark(h,"H");
      if(distance<=radius+eps*radius){
        r.section=Math.sqrt(Math.max(0,radius**2-distance**2));r.center=h;r.normal=n;
        stat("截面半径",fmt(r.section));stat("截面面积",fmt(Math.PI*sq(r.section)));
        step("求截面","截面圆心为垂足 H = "+V(h)+"，勾股定理给出 r² = R² − d²，截面面积为 πr²。");
      }
    }else throw Error("请选择要计算的对象。");
    return r;
  }
  // 用导数的实根切成单调区间，再用二分法求根。驻点单独检查，避免漏掉偶重根。
  function roots(raw,lo,hi){
    if(!Number.isFinite(lo)||!Number.isFinite(hi)||!(lo<hi))throw Error("查找范围的下限必须小于上限。");
    const c=trim(raw.slice()),size=Math.max(...c.map(Math.abs));
    if(!Number.isFinite(size))throw Error("系数太大，请等比例缩小坐标。");
    if(!size||c.length<2)return [];
    const p=c.map(x=>x/size);
    if(p.length===2){
      const x=-p[0]/p[1],gap=Number.EPSILON*8*Math.abs(x);
      return Number.isFinite(x)&&x>=lo-gap&&x<=hi+gap?[Math.max(lo,Math.min(hi,x))]:[];
    }
    const d=p.slice(1).map((x,i)=>x*(i+1)),cuts=[lo,...roots(d,lo,hi),hi],out=[];
    function append(x){
      if(!out.length||Math.abs(x-out.at(-1))>1e-10*Math.abs(x))out.push(x);
    }
    const magnitudes=p.map(Math.abs);
    function tiny(x){
      const bound=valueAt(magnitudes,Math.abs(x));
      return Math.abs(valueAt(p,x))<=Number.EPSILON*8*p.length*bound;
    }
    for(let i=0;i<cuts.length;i++){
      let a=cuts[i],b=cuts[i+1];
      if(tiny(a)){append(a);continue;}
      if(i===cuts.length-1||tiny(b))continue;
      const sign=Math.sign(valueAt(p,a));
      if(sign===Math.sign(valueAt(p,b)))continue;
      for(let j=0;j<128;j++){
        const x=(a+b)/2,y=valueAt(p,x);
        if(y===0||x===a||x===b){a=b=x;break;}
        if(Math.sign(y)===sign)a=x;else b=x;
      }
      append((a+b)/2);
    }
    return out;
  }
  const vs=(a,b)=>a.map((x,i)=>sub(x,b[i]));
  const vd=(a,b)=>a.map((x,i)=>mul(x,b[i])).reduce(sum);
  const vc=(a,b)=>[0,1,2].map(i=>{
    const j=(i+1)%3,k=(i+2)%3;
    return sub(mul(a[j],b[k]),mul(a[k],b[j]));
  });
  const vsq=a=>vd(a,a), vm=(a,k)=>a.map(x=>mul(x,k));
  const vn=(a,b,c)=>vc(vs(b,a),vs(c,a));
  function solve(mode,compiled,env,variable,goal,target,lo=-10,hi=10){
    if(!Number.isFinite(target))throw Error("请填写目标值。");
    if(!Number.isFinite(lo)||!Number.isFinite(hi)||!(lo<hi))throw Error("查找范围的下限必须小于上限。");
    const signed=mode==="dihedral"||mode==="vectors";
    if(goal==="angle"&&(target<0||target>(signed?180:90)))throw Error("角度范围为 0° 到 "+(signed?180:90)+"°。");
    if(["sin","cos"].includes(goal)&&(target>1||target<(signed&&goal==="cos"?-1:0)))throw Error("目标三角函数值超出范围。");
    if(["area","length","distance","volume"].includes(goal)&&target<0)throw Error("距离、面积或体积不能为负。");
    const [a,b,c,d,e,f]=compiled.map(row=>row.map(expr=>expr.polynomial(env,variable)));
    let constraints,formula;
    if(mode==="pair"||goal==="length"){
      const u=mode==="vectors"?a:vs(b,a);
      constraints=[sub(vsq(u),[target*target])];formula="|u|² = "+fmt(target*target);
    }else if(mode==="pl"){
      const v=vs(c,b);constraints=[sub(vsq(vc(vs(a,b),v)),times(vsq(v),sq(target)))];formula="|w|²|u|² − (w · u)² = d² |u|²";
    }else if(mode==="pf"||mode==="sphere"){
      const n=mode==="pf"?vn(b,c,d):vn(c,d,e);
      const prod=vd(vs(a,mode==="pf"?b:c),n);
      constraints=goal==="on"||!target?[prod]:[sub(mul(prod,prod),times(vsq(n),sq(target)))];formula="(w · n)² = d² |n|²";
    }else if(mode==="plane"||goal==="area"){
      const n=mode==="plane"?vn(a,b,c):vc(a,b);
      constraints=[sub(vsq(n),[sq(target*(mode==="plane"?2:1))])];formula="|u|²|v|² − (u · v)² = "+fmt(sq(target*(mode==="plane"?2:1)));
    }else if(mode==="tetra"||mode==="basis"){
      const t=mode==="tetra"?vd(vn(b,c,d),vs(a,b)):vd(a,vc(b,c));
      const h=mode==="tetra"?6*target:target;
      constraints=goal==="coplanar"||!h?[t]:[sub(mul(t,t),[sq(h)])];formula="底面积与高的乘积"+(mode==="tetra"?"的 2 倍":"")+" = "+fmt(goal==="coplanar"?0:h);
    }else{
      let u,v;
      if(mode==="ll"){u=vs(b,a);v=vs(d,c);}
      if(mode==="lp"){u=vs(b,a);v=vn(c,d,e);}
      if(mode==="pp"){u=vn(a,b,c);v=vn(d,e,f);}
      if(mode==="vectors"){u=a;v=b;}
      if(mode==="dihedral"){
        const edge=vs(c,b);
        const projected=p=>vs(vm(p,vsq(edge)),vm(edge,vd(edge,p)));
        u=projected(vs(a,b));v=projected(vs(d,b));
      }
      if(!u||!v)throw Error("请选择可用于求参的几何条件。");
      const dp=vd(u,v),n=vc(u,v);
      if(goal==="dot"){constraints=[sub(dp,[target])];formula="u · v = "+fmt(target);}
      else if(goal==="coplanar"){constraints=[vd(vs(c,a),n)];formula="两个方向向量与连接向量共面，联立坐标方程消元";}
      else if(goal==="parallel"||goal==="perp"){
        const dotZero=(goal==="parallel")===(mode==="lp");
        constraints=dotZero?[dp]:n;formula=dotZero?"u · v = 0":"u 与 v 的对应分量成比例";
      }else{
        const t=target*Math.PI/180;
        const standard={0:1,30:.75,45:.5,60:.25,90:0,120:.25,135:.5,150:.75,180:1};
        const cos2=goal==="sin"?1-sq(target):goal==="cos"?sq(target):(standard[target]??sq(Math.cos(t)));
        const ratio=mode==="lp"?1-cos2:cos2;
        if(Math.abs(ratio)<1e-15){constraints=[dp];formula="u · v = 0";}
        else if(Math.abs(1-ratio)<1e-15){constraints=n;formula="u 与 v 的对应分量成比例";}
        else{constraints=[sub(mul(dp,dp),times(mul(vsq(u),vsq(v)),ratio))];formula="(u · v)² = "+fmt(ratio)+" |u|² |v|²";}
      }
    }
    function accept(x){
      try{
        const val={...env,[variable]:x};
        const r=analyze(mode,compiled.map(p=>p.map(c=>c.number(val))));
        if(goal==="parallel")return mode==="vectors"?r.parallel:r.strictParallel;
        if(["perp","coplanar","on"].includes(goal))return !!r[goal];
        const y=r[goal];
        return Number.isFinite(y)&&Math.abs(y-target)<=2e-7*Math.max(1,Math.abs(target));
      }catch(_){return false;}
    }
    const candidates=constraints.filter(p=>p.some(x=>x!==0)).sort((p,q)=>p.length-q.length);
    if(!candidates.length)return {values:[],identity:true,formula};
    const poly=candidates[0];
    const values=roots(poly,lo,hi).filter(accept);
    const terms=[];
    for(let i=poly.length-1;i>=0;i--){
      const c=poly[i];if(!c)continue;
      const factor=i&&Math.abs(c)===1?"":fmt(Math.abs(c));
      terms.push((c<0?"− ":terms.length?"+ ":"")+factor+(i===0?"":i===1?variable:variable+"^"+i));
    }
    return {values,formula,identity:false,poly:terms.join(" ")+" = 0",multiple:constraints.length>1};
  }
  return {parse,analyze,solve,roots,fmt,V,dot,cross,plus,minus,scale,len,unit,normal,footPlane,footLine};
})();
