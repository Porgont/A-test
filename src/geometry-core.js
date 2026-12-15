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
  const functions={sqrt:Math.sqrt,sin:Math.sin,cos:Math.cos,tan:Math.tan,csc:x=>1/Math.sin(x),sec:x=>1/Math.cos(x),cot:x=>1/Math.tan(x),asin:Math.asin,acos:Math.acos,atan:Math.atan,ln:Math.log,exp:Math.exp,abs:Math.abs};
  function parse(source){
    const text=StudyMath.normalize(source);
    if(!text||text.length>110)throw Error("请填写坐标，每项最多 110 个字符。");
    const names=new Set(),tokens=[];
    const re=/\s*(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?|sqrt|asin|acos|atan|sin|cos|tan|csc|sec|cot|abs|ln|exp|pi|[A-Za-z]|[-+*/^()])/y;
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
    return {text,names:[...names],polynomial,number(env){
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
  function analyze(mode,coords,labels=[],scalar=1,sources,env={},scalarText){
    if(!coords.every(v=>v.length===3&&v.every(Number.isFinite)))throw Error("请填入三维实数坐标。");
    const {Q,ZERO,ONE,PI,add,sub,mul,div,times,sq,root,neg,abs,val,plus,minus,dot,cross,scale,
      norm2,norm,coord:V,text,eq,fromSource,line:equation}=X;
    const zero=[ZERO,ZERO,ZERO],k=fromSource(scalarText,scalar,env);
    const points=coords.map((p,i)=>p.map((v,j)=>fromSource(sources?.[i]?.[j]?.text,v,env)));
    const [a,b,c,d,e,f]=points;
    const [A,B,C,D,E,F]=points.map((p,i)=>labels[i]||"ABCDEF"[i]);
    const r={stats:[],steps:[],segments:[],marks:[],title:"",detail:""};
    const stat=(key,value)=>r.stats.push([key,value]);
    const step=(title,value)=>r.steps.push([title,value]);
    const seg=(p,q,type="dash")=>r.segments.push({p,q,type});
    const mark=(p,name)=>r.marks.push({p,name});
    const size=v=>val(norm(v)),tiny=(x,n)=>x instanceof Q?x.zero:near(val(x),n);
    const parallel=(p,q)=>tiny(norm(cross(p,q)),size(p)*size(q));
    const perpendicular=(p,q)=>tiny(dot(p,q),size(p)*size(q));
    const nonzero=v=>{if(!size(v))throw Error("两点重合，无法确定方向。请换一个点或调整参数。");return v;};
    const unit=v=>scale(nonzero(v),div(ONE,norm(v)));
    const footLine=(p,a,v)=>plus(a,scale(v,div(dot(minus(p,a),v),norm2(v))));
    const footPlane=(p,a,n)=>minus(p,scale(n,div(dot(minus(p,a),n),norm2(n))));
    const planeDistance=(w,n)=>div(abs(dot(w,n)),norm(n));
    const notation=x=>x.startsWith("≈")?x:"= "+x;
    function project(p,h){
      r.foot=h;r.distance=norm(minus(p,h));seg(p,h);mark(h,"H");
      const mirror=minus(scale(h,new Q(2)),p);
      stat("垂足 H",V(h));stat("对称点",V(mirror));
      step("求垂足与对称点","H "+notation(V(h))+"，关于所选对象的对称点为 2H − "+V(p)+" "+notation(V(mirror))+"。");
    }
    function angle(cos,sin,signed=false){
      r.cos=tiny(cos,1)?0:Math.min(1,Math.max(-1,val(cos)));
      r.sin=tiny(sin,1)?0:Math.min(1,Math.max(0,val(sin)));
      r.angle=Math.atan2(r.sin,r.cos)*180/Math.PI;
      r.cosText=text(cos);r.sinText=text(sin);
      const label=X.angle(cos,sin);
      r.detail=(signed?"夹角 ":"所成角 ")+label;
      stat("角度",label);
      stat("sin θ",r.sinText);stat("cos θ",r.cosText);stat("tan θ",!r.cos?"无定义":text(div(sin,cos)));
      return label;
    }
    function directions(u,v,signed=false){
      const den=root(mul(norm2(u),norm2(v))),prod=dot(u,v);
      if(!val(den))throw Error("零向量没有方向，无法确定夹角。");
      const cos=div(signed?prod:abs(prod),den),sin=div(norm(cross(u,v)),den);
      const label=angle(cos,sin,signed);
      step("用数量积求角度",(signed?"cos θ = (u · v)":"cos θ = |u · v|")+" / (|u||v|)，u · v "+eq(prod)+"，|u||v| "+eq(den)+"。代入得 cos θ "+eq(cos)+"，sin θ = √(1 − cos² θ)，所以 θ "+notation(label)+"。");
    }
    // 数值主元只决定消元次序和自由分量，三个分量本身由两个数量积方程精确回代。
    function planeInfo(a,b,c,tag,variable="n"){
      const u=minus(b,a),v=minus(c,a),pivot=orthogonal(u.map(val),v.map(val)),{i,j,k}=pivot;
      const row=minus(scale(v,u[i]),scale(u,v[i])),n=zero.slice();
      row[i]=ZERO;
      n[k]=new Q(pivot.n[k]);n[j]=div(neg(mul(row[k],n[k])),row[j]);
      n[i]=div(neg(add(mul(u[j],n[j]),mul(u[k],n[k]))),u[i]);
      const x="xyz"[i],y="xyz"[j],z="xyz"[k];
      step("设平面 "+tag+" 的法向量","平面内取两个不共线的向量 "+V(u)+"、"+V(v)+"。设 "+variable+" = (x, y, z) ≠ (0, 0, 0)，它与两个向量的数量积都为 0。");
      const reduce=val(v[i])===0?(val(u[i])===1?"由第二式得 ":"第二式不含 "+x+"，将它乘 ("+text(u[i])+") 得 "):"用第二式乘 ("+text(u[i])+")，减去第一式乘 ("+text(v[i])+")，消去 "+x+"，得 ";
      step("列方程并消元","① "+equation(u,zero)+"，② "+equation(v,zero)+"。"+reduce+equation(row,zero)+"。");
      const err=[u,v].map(w=>text(dot(w,n)));
      step("取一个非零解并检验","取 "+z+" "+eq(n[k])+"，解得 "+y+" "+eq(n[j])+"。代回①得 "+x+" "+eq(n[i])+
        "，所以可取 "+variable+" "+notation(V(n))+"。代入①、②，左边分别为 "+err[0]+"、"+err[1]+"。");
      stat(tag+" 的法向量",V(n));
      return n;
    }
    if(mode==="vectors"){
      const x=cross(a,b),dp=dot(a,b),hasAngle=!!(size(a)*size(b));
      Object.assign(r,{dot:dp,cross:x,length:norm(a),area:norm(x),perp:hasAngle&&perpendicular(a,b),parallel:hasAngle&&parallel(a,b)});
      r.title="u × v "+notation(V(x));
      step("按分量计算","u + v "+notation(V(plus(a,b)))+"，u − v "+notation(V(minus(a,b)))+"，("+text(k)+")u "+notation(V(scale(a,k)))+"。");
      step("计算数量积","u · v = "+a.map((s,i)=>"("+text(s)+")×("+text(b[i])+")").join(" + ")+" "+eq(dp)+"。");
      step("用右手定则确定叉积","u × v = (u₂v₃ − u₃v₂, u₃v₁ − u₁v₃, u₁v₂ − u₂v₁) "+notation(V(x))+"。其长度等于两向量张成的平行四边形面积。");
      stat("数量积",text(dp));stat("模 |u|",text(norm(a)));stat("模 |v|",text(norm(b)));
      if(hasAngle){
        directions(a,b,true);
        const proj=scale(b,div(dp,norm2(b)));
        stat("单位向量 û",V(unit(a)));stat("单位向量 v̂",V(unit(b)));stat("u 在 v 上的投影",V(proj));
        step("求投影向量","projᵥ u = (u · v / |v|²) v "+notation(V(proj))+"。");
        seg(a,proj);
        if(r.perp||r.parallel)r.detail+=r.perp?" · 两向量垂直":" · 两向量共线";
      }else r.detail="含零向量，夹角无定义";
      if(size(x))seg(zero,scale(unit(x),Math.max(size(a),size(b))*.65),"normal");
    }else if(mode==="basis"){
      const det=dot(a,cross(b,c));r.volume=abs(det);r.coplanar=tiny(det,size(a)*size(b)*size(c));
      if(parallel(a,b)){
        step("检验共面","u 与 v 不能给出两个独立方向，因此任意第三个向量与它们共面。");
      }else{
        const n=planeInfo(zero,a,b,"Ouv");
        step("检验第三个向量","w · n "+eq(dot(c,n))+"。数量积为 0 时，w 在前两个向量确定的平面内。");
      }
      if(r.coplanar){r.title="三个向量不能构成空间基底";r.detail="向量共面，无法唯一分解。";return X.plotValue(r);}
      const coeff=[dot(d,cross(b,c)),dot(d,cross(c,a)),dot(d,cross(a,b))].map(x=>div(x,det));
      r.coordinates=coeff;r.title="基底坐标 "+V(coeff);r.detail="三个向量不共面";
      stat("平行六面体体积",text(r.volume));
      step("按基底分解","设 p = αu + βv + γw。按三个坐标列方程，逐次消元。"+a.map((x,i)=>equation([x,b[i],c[i]],zero,"αβγ").replace(" = 0"," "+eq(d[i]))).join("，")+"。");
      step("写出结果","(α, β, γ) "+notation(V(coeff))+"。将三个系数代入可得 p "+notation(V(d))+"。");
    }else if(mode==="pair"){
      const u=minus(b,a),mid=scale(plus(a,b),new Q(1,2)),point=plus(a,scale(u,k));
      r.length=r.distance=norm(u);r.title=A+B+" "+eq(r.length);r.detail="两点距离";
      stat("向量 "+A+B,V(u));stat("中点",V(mid));stat("分点 M",V(point));
      step("由终点减去起点",A+B+" 的方向向量为 "+V(b)+" − "+V(a)+" "+notation(V(u))+"。");
      step("求距离与分点","距离 = √("+text(norm2(u))+") "+eq(r.length)+"，中点 = ("+A+" + "+B+")/2 "+notation(V(mid))+"。分点 M = "+A+" + ("+text(k)+")("+B+" − "+A+")。");
      if(size(u)){
        stat("单位方向",V(unit(u)));step("写出直线","X = "+V(a)+" + s "+V(u)+"，s 取实数。");
      }else r.detail="两点重合，不能确定直线";
      mark(point,"M");
    }else if(mode==="plane"){
      const n=planeInfo(a,b,c,A+B+C),u=minus(b,a),v=minus(c,a);
      const twiceArea=norm(cross(u,v)),area=X.half(twiceArea);
      r.normal=n;r.area=area;r.title="法向量 "+V(n);r.detail=equation(n,a);
      stat("三角形面积",text(area));stat("重心",V(scale(plus(plus(a,b),c),new Q(1,3))));
      stat("单位法向量",V(unit(n)));stat("周长",text(X.sum([norm(u),norm(minus(b,c)),norm(v)])));
      step("求平面方程","动点 X 满足 n · (X − "+A+") = 0。整理得 "+r.detail+"。");
      step("求三角形面积","以 "+A+B+" 为底，向量 "+A+C+" 沿底边方向的投影长度为 |"+A+C+" · "+A+B+"| / |"+A+B+"|。由勾股定理得高 h "+eq(div(twiceArea,norm(u)))+"，S = |"+A+B+"|h / 2 "+eq(area)+"。");
    }else if(mode==="pl"||mode==="pf"){
      const dir=nonzero(minus(c,b)),w=minus(a,b),plane=mode==="pf";
      let h;
      if(plane){
        const n=planeInfo(b,c,d,B+C+D);
        h=footPlane(a,b,n);
        step("用法向量作投影","d = |"+B+A+" · n| / |n| "+eq(planeDistance(w,n))+"。H = "+A+" − ("+B+A+" · n / |n|²)n。");
      }else{
        h=footLine(a,b,dir);
        step("确定直线方向","u = "+B+C+" "+notation(V(dir))+"，w = "+B+A+" "+notation(V(w))+"。");
        step("求垂足","设 H = "+B+" + s u。由 "+A+"H · u = 0 得 s = (w · u)/|u|² "+eq(div(dot(w,dir),norm2(dir)))+"。代回求 H，距离为 |"+A+"H|。");
      }
      project(a,h);
      r.distanceText=text(r.distance);
      r.title=(plane?"点面距离 ":"点线距离 ")+r.distanceText;r.on=tiny(r.distance,size(w));
      r.detail=r.on?"点在"+(plane?"平面内":"直线上"):"点在"+(plane?"平面外":"直线外");
    }else if(mode==="ll"){
      const u=nonzero(minus(b,a)),v=nonzero(minus(d,c)),w=minus(c,a),n=cross(u,v),dp=dot(u,v);
      r.parallel=parallel(u,v);r.perp=perpendicular(u,v);
      r.coplanar=r.parallel||perpendicular(w,n);
      step("写出两条直线的方向","u = "+A+B+" "+notation(V(u))+"，v = "+C+D+" "+notation(V(v))+"。");
      step("比较方向向量","由坐标可知"+(r.parallel?" v = ("+text(div(dp,norm2(u)))+")u，方向平行。":"两个向量不成比例。")+"又有 u · v "+eq(dp)+"，因此两个方向"+(r.perp?"垂直。":"不垂直。"));
      if(r.parallel){
        r.coincident=parallel(w,u);r.title=r.coincident?"两直线重合":"两直线平行";
        const h=footLine(c,a,u);r.distance=norm(minus(c,h));seg(c,h);
        step("区分平行与重合","把 "+C+" 投影到直线 "+A+B+"，垂足 H "+notation(V(h))+"。距离 |"+C+"H| "+eq(r.distance)+"，"+(r.coincident?"两条直线有公共点，所以重合。":"两条直线没有公共点，故平行。"));
      }else{
        r.title="两直线"+(r.coplanar?"相交":"异面")+(r.perp?"且垂直":"");
        const t=div(dot(cross(w,v),n),norm2(n)),s=div(dot(cross(w,u),n),norm2(n));
        const h=plus(a,scale(u,t)),j=plus(c,scale(v,s));
        r.distance=planeDistance(w,n);
        step("求公垂线或交点","在两直线上分别取 H = "+A+" + t u 和 K = "+C+" + s v。由 HK · u = HK · v = 0，解得 t "+eq(t)+"，s "+eq(s)+"。");
        step("判断是否共面","算得 H "+notation(V(h))+"，K "+notation(V(j))+"，|HK| "+eq(r.distance)+"。"+(r.coplanar?"两点重合，直线相交。":"两点不同，且两直线不平行，所以异面。"));
        if(r.coplanar){r.intersection=h;stat("交点",V(h));mark(h,"I");}
        else{seg(h,j);stat("最近点 H",V(h));stat("最近点 K",V(j));}
      }
      r.strictParallel=r.parallel&&!r.coincident;
      directions(u,v);stat("线线距离",text(r.distance));
    }else if(mode==="lp"){
      const u=nonzero(minus(b,a)),w=minus(a,c);
      step("取直线方向向量","u = "+A+B+" "+notation(V(u))+"。");
      const n=planeInfo(c,d,e,C+D+E),prod=dot(u,n),side=dot(w,n);
      r.parallel=perpendicular(u,n);r.contained=r.parallel&&perpendicular(w,n);
      r.strictParallel=r.parallel&&!r.contained;r.perp=parallel(u,n);
      r.title=r.contained?"直线在平面内":r.parallel?"直线平行于平面":r.perp?"直线垂直于平面":"直线与平面斜交";
      step("判断位置关系","u · n "+eq(prod)+"。"+(r.parallel?"方向平行于平面。再算 "+C+A+" · n "+eq(side)+"，"+(r.contained?"因此直线在平面内。":"因此直线和平面没有公共点。"):r.perp?"又有 u = ("+text(div(prod,norm2(n)))+")n，方向向量与法向量平行，因此直线垂直于平面。":"数量积非零，两个向量的坐标不成比例，因此斜交。"));
      const den=root(mul(norm2(u),norm2(n))),sin=div(abs(prod),den);
      const label=angle(div(norm(cross(u,n)),den),sin);
      step("求线面角","线面角是直线与法向量锐夹角的余角。sin θ = |u · n| / (|u||n|) "+eq(sin)+"，所以 θ "+notation(label)+"。");
      r.distance=r.parallel?div(abs(side),norm(n)):ZERO;
      stat("线面距离",text(r.distance));
      const h=footPlane(a,c,n);seg(a,h);
      if(!r.parallel){
        const t=div(neg(side),prod),p=plus(a,scale(u,t));r.intersection=p;stat("交点",V(p));mark(p,"I");
        step("求交点","将 X = "+A+" + s u 代入 n · (X − "+C+") = 0，得 s "+eq(t)+"，交点为 "+V(p)+"。");
      }else step("求线面距离","取直线上任一点，向平面作垂线。d = |"+C+A+" · n| / |n| "+eq(r.distance)+"。");
    }else if(mode==="pp"){
      const u=planeInfo(a,b,c,A+B+C,"u"),v=planeInfo(d,e,f,D+E+F,"v"),w=minus(d,a),m=cross(u,v);
      r.parallel=parallel(u,v);r.perp=perpendicular(u,v);
      r.coincident=r.parallel&&perpendicular(u,w);r.strictParallel=r.parallel&&!r.coincident;
      r.title=r.coincident?"两平面重合":r.parallel?"两平面平行":r.perp?"两平面垂直":"两平面相交";
      step("比较两个法向量","u · v "+eq(dot(u,v))+"。"+(r.parallel?"v = ("+text(div(dot(u,v),norm2(u)))+")u，两个法向量共线。再算 "+A+D+" · u "+eq(dot(w,u))+"，故"+r.title+"。":r.perp?"数量积为零，两个平面互相垂直。":"两个法向量不成比例，两个平面相交。"));
      r.distance=r.parallel?planeDistance(w,u):ZERO;
      directions(u,v);stat("面面距离",text(r.distance));
      if(r.parallel){
        const h=footPlane(d,a,u);seg(d,h);
        step("求距离","取第二个平面上的一点到第一个平面的距离，d = |"+A+D+" · u| / |u| "+eq(r.distance)+"。");
      }else{
        const p=scale(plus(scale(cross(v,m),dot(u,a)),scale(cross(m,u),dot(v,d))),div(ONE,norm2(m)));
        r.intersection=p;r.direction=m;step("求交线","设交线方向为 d。由 d · u = d · v = 0，取 d "+notation(V(m))+"。联立两个平面方程找一个公共点，得到 X = "+V(p)+" + s "+V(m)+"。");
        const t=scale(unit(m),Math.max(size(minus(b,a)),size(minus(e,d))));
        seg(minus(p,t),plus(p,t),"intersection");
      }
      step("区分两种角","这里取不超过 90° 的两平面夹角。指定了棱和两侧的点时，使用“二面角”求相应的平面角。");
    }else if(mode==="dihedral"){
      const edge=nonzero(minus(c,b)),u=minus(a,footLine(a,b,edge)),v=minus(d,footLine(d,b,edge));
      if(tiny(norm(u),size(minus(a,b)))||tiny(norm(v),size(minus(d,b))))throw Error("确定半平面的点不能在棱上。");
      r.title="二面角 "+A+"–"+B+C+"–"+D;
      step("明确两个半平面","以 "+B+C+" 为公共棱，分别取指向 "+A+" 和 "+D+" 所在一侧的方向。");
      step("去掉沿棱的分量","设棱方向为 w "+notation(V(edge))+"。将 "+B+A+" 与 "+B+D+" 分别减去它们在 w 上的投影，得 u "+notation(V(u))+"，v "+notation(V(v))+"。");
      directions(u,v,true);
      step("保留余弦的正负","指定半平面时不对数量积取绝对值，所得角度范围为 0° 至 180°。");
      const mid=scale(plus(b,c),new Q(1,2));seg(mid,plus(mid,u),"angle");seg(mid,plus(mid,v),"angle");
    }else if(mode==="tetra"){
      const u=minus(c,b),v=minus(d,b),w=minus(a,b),n=cross(u,v),mix=dot(w,n);
      r.coplanar=tiny(mix,size(w)*size(u)*size(v));r.volume=div(abs(mix),new Q(6));
      r.title=r.coplanar?"四点共面":"四点不共面";r.detail="三棱锥体积 "+text(r.volume);
      const area=X.half(norm(n));
      stat("底面积",text(area));stat("体积",text(r.volume));stat("重心",V(scale(plus(plus(a,b),plus(c,d)),new Q(1,4))));
      if(!parallel(u,v)){
        const baseNormal=planeInfo(b,c,d,B+C+D);
        step("判断四点共面","算得 "+B+A+" · n "+eq(dot(w,baseNormal))+"。"+(r.coplanar?"顶点在底面内，故四点共面。":"顶点在底面外，故四点不共面。"));
        const h=footPlane(a,b,n),height=planeDistance(w,n);seg(a,h);mark(h,"H");stat("高",text(height));
        step("求高与体积","由底边和对应高得底面积 S "+eq(area)+"，顶点到底面的距离 h = |"+B+A+" · n| / |n| "+eq(height)+"。所以 V = Sh / 3 "+eq(r.volume)+"。");
      }else step("底面退化","底面三点不能确定平面，体积为零。");
      if(!r.coplanar){
        const center=plus(b,scale(plus(plus(scale(cross(v,w),norm2(u)),scale(cross(w,u),norm2(v))),scale(n,norm2(w))),div(ONE,times(mix,2))));
        r.center=center;stat("外接球心",V(center));stat("外接球半径",text(norm(minus(b,center))));
        step("确定外接球","令球心到四个点的距离相等，三组距离平方相减，得到三个线性方程。解出球心 O "+notation(V(center))+"。");
      }
    }else if(mode==="sphere"){
      const n=planeInfo(c,d,e,C+D+E),radius2=norm2(nonzero(minus(b,a))),h=footPlane(a,c,n),distance2=norm2(minus(a,h));
      const radius=root(radius2),distance=root(distance2),delta=sub(radius2,distance2);
      r.radius=radius;r.distance=distance;r.volume=mul(mul(mul(PI,radius2),radius),new Q(4,3));
      r.title=tiny(delta,val(radius2))?"平面与球相切":val(delta)>0?"平面与球相交":"平面与球相离";
      r.detail="球心 "+A+" · 半径 "+text(radius);
      stat("球心到平面",text(distance));stat("球表面积",text(times(mul(PI,radius2),4)));stat("球体积",text(r.volume));
      step("由球心和球面上一点确定球","球心为 "+V(a)+"，半径 R = |"+A+B+"| "+eq(radius)+"。球面方程为 |X − "+A+"|² "+eq(radius2)+"。");
      step("求球心到平面的距离","d = |"+C+A+" · n| / |n| "+eq(distance)+"。比较 d 与 R，可知"+r.title+"。");
      seg(a,h);mark(h,"H");
      if(val(delta)>0||tiny(delta,val(radius2))){
        const section2=tiny(delta,val(radius2))?ZERO:delta;
        r.section=root(section2);r.center=h;r.normal=n;
        stat("截面半径",text(r.section));stat("截面面积",text(mul(PI,section2)));
        step("求截面","截面圆心为垂足 H "+notation(V(h))+"，勾股定理给出 r² = R² − d² "+eq(section2)+"，截面面积为 πr²。");
      }
    }else throw Error("请选择要计算的对象。");
    return X.plotValue(r);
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
  const X=GeoValues;
  const vs=(a,b)=>a.map((x,i)=>X.polySub(x,b[i]));
  const vd=(a,b)=>a.map((x,i)=>X.polyMul(x,b[i])).reduce(X.polyAdd);
  const vc=(a,b)=>[0,1,2].map(i=>{
    const j=(i+1)%3,k=(i+2)%3;
    return X.polySub(X.polyMul(a[j],b[k]),X.polyMul(a[k],b[j]));
  });
  const vsq=a=>vd(a,a), vm=(a,k)=>a.map(x=>X.polyMul(x,k));
  const vn=(a,b,c)=>vc(vs(b,a),vs(c,a));
  function solve(mode,compiled,env,variable,goal,target,lo=-10,hi=10,rawTarget){
    if(!Number.isFinite(target))throw Error("请填写目标值。");
    if(!Number.isFinite(lo)||!Number.isFinite(hi)||!(lo<hi))throw Error("查找范围的下限必须小于上限。");
    const signed=mode==="dihedral"||mode==="vectors";
    if(goal==="angle"&&(target<0||target>(signed?180:90)))throw Error("角度范围为 0° 到 "+(signed?180:90)+"°。");
    if(["sin","cos"].includes(goal)&&(target>1||target<(signed&&goal==="cos"?-1:0)))throw Error("目标三角函数值超出范围。");
    if(["area","length","distance","volume"].includes(goal)&&target<0)throw Error("距离、面积或体积不能为负。");
    const {polySub:sub,polyMul:mul,polyScale:times,sq,val}=X;
    const T=rawTarget!=null?X.fromSource(rawTarget,target):X.envValues({target}).target;
    const [a,b,c,d,e,f]=compiled.map(row=>row.map(expr=>X.polynomial(expr,env,variable)));
    let constraints,formula;
    if(mode==="pair"||goal==="length"){
      const u=mode==="vectors"?a:vs(b,a);
      constraints=[sub(vsq(u),[sq(T)])];formula="|u|² "+X.eq(sq(T));
    }else if(mode==="pl"){
      const v=vs(c,b);constraints=[sub(vsq(vc(vs(a,b),v)),times(vsq(v),sq(T)))];formula="|w|²|u|² − (w · u)² = d² |u|²";
    }else if(mode==="pf"||mode==="sphere"){
      const n=mode==="pf"?vn(b,c,d):vn(c,d,e);
      const prod=vd(vs(a,mode==="pf"?b:c),n);
      constraints=goal==="on"||!target?[prod]:[sub(mul(prod,prod),times(vsq(n),sq(T)))];formula="(w · n)² = d² |n|²";
    }else if(mode==="plane"||goal==="area"){
      const n=mode==="plane"?vn(a,b,c):vc(a,b);
      const twice=sq(mode==="plane"?X.times(T,2):T);
      constraints=[sub(vsq(n),[twice])];formula="|u|²|v|² − (u · v)² "+X.eq(twice);
    }else if(mode==="tetra"||mode==="basis"){
      const t=mode==="tetra"?vd(vn(b,c,d),vs(a,b)):vd(a,vc(b,c));
      const h=mode==="tetra"?X.times(T,6):T;
      constraints=goal==="coplanar"||!val(h)?[t]:[sub(mul(t,t),[sq(h)])];formula="底面积与高的乘积"+(mode==="tetra"?"的 2 倍":"")+" "+X.eq(goal==="coplanar"?X.ZERO:h);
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
      if(goal==="dot"){constraints=[sub(dp,[T])];formula="u · v "+X.eq(T);}
      else if(goal==="coplanar"){constraints=[vd(vs(c,a),n)];formula="两个方向向量与连接向量共面，联立坐标方程消元";}
      else if(goal==="parallel"||goal==="perp"){
        const dotZero=(goal==="parallel")===(mode==="lp");
        constraints=dotZero?[dp]:n;formula=dotZero?"u · v = 0":"u 与 v 的对应分量成比例";
      }else{
        const rad=X.mul(X.div(T,new X.Q(180)),X.PI);
        const cosine=StudyMath.exactFn("cos",rad)??Math.cos(target*Math.PI/180);
        const cos2=goal==="sin"?X.sub(X.ONE,sq(T)):goal==="cos"?sq(T):sq(cosine);
        const ratio=mode==="lp"?X.sub(X.ONE,cos2):cos2;
        if(val(ratio)===0){constraints=[dp];formula="u · v = 0";}
        else if(val(ratio)===1){constraints=n;formula="u 与 v 的对应分量成比例";}
        else{constraints=[sub(mul(dp,dp),times(mul(vsq(u),vsq(v)),ratio))];formula="(u · v)² "+X.eq(ratio)+" |u|² |v|²";}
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
    return {formula,...X.parameterRoots(constraints,variable,lo,hi,accept,roots)};
  }
  return {parse,analyze,solve,roots,fmt,V,dot,cross,plus,minus,scale,len,unit,normal,footPlane,footLine};
})();
