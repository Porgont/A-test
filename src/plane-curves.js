/* 同一棵数学表达式树用于采样、代入已知条件和复验。曲线与点共用字母数值。 */
const PlaneCurves=(()=>{
  "use strict";
  const {parse,normalize,Q,val,evaluate}=StudyMath;
  const fmt=x=>StudyMath.fmt(x,9),coord=p=>"("+p.map(fmt).join(", ")+")";
  const limits={curves:20,equations:12,expression:230};
  const forms={
    formula:{name:"解析式"},
    circle:{name:"圆",fields:[["h","圆心 x",0],["k","圆心 y",0],["r","半径 r",3]]},
    ellipse:{name:"椭圆",fields:[["h","中心 x",0],["k","中心 y",0],["L","长轴长 2a",8],["S","短轴长 2b",4]]},
    parabola:{name:"抛物线",fields:[["h","顶点 x",0],["k","顶点 y",0],["f","顶点到焦点的距离",1]]},
    hyperbola:{name:"双曲线",fields:[["h","中心 x",0],["k","中心 y",0],["L","实轴长 2a",6],["S","虚轴长 2b",4]]}
  };
  const names={sin:Math.sin,cos:Math.cos,tan:Math.tan,csc:x=>1/Math.sin(x),sec:x=>1/Math.cos(x),cot:x=>1/Math.tan(x),asin:Math.asin,acos:Math.acos,atan:Math.atan,
    sqrt:Math.sqrt,ln:Math.log,log:Math.log10,abs:Math.abs,exp:Math.exp,ceil:Math.ceil,floor:Math.floor,round:Math.round};
  const scalar=s=>parse(s,{constants:true});
  function constant(text){
    const t=scalar(text);
    if(t.names.length)throw Error("已知数据应为常数，可输入分数或根式。");
    const q=evaluate(t.tree),v=val(q);
    if(!Number.isFinite(v)||Math.abs(v)>1e8)throw Error("已知值过大，请等比例缩小。");
    return q;
  }
  function evaluator(t){
    if(t.op==="num"||t.op==="const"){
      const q=val(t.v);
      if(!Number.isFinite(q)||q===0&&t.v instanceof Q&&!t.v.zero)throw Error("常数超出可绘制的数值范围。");
      return ()=>q;
    }
    if(t.op==="var")return t.name==="x"?x=>x:t.name==="y"?(_,y)=>y:(_x,_y,p)=>p[t.name];
    const a=evaluator(t.a);
    if(t.op==="neg")return (x,y,p)=>-a(x,y,p);
    if(t.op==="!")throw Error("曲线暂不支持阶乘，请先计算常数或改写公式。");
    if(t.op==="fn"){
      const f=names[t.name];
      return (x,y,p)=>f(a(x,y,p));
    }
    const b=evaluator(t.b);
    if(t.op==="+")return (x,y,p)=>a(x,y,p)+b(x,y,p);
    if(t.op==="-")return (x,y,p)=>a(x,y,p)-b(x,y,p);
    if(t.op==="*")return (x,y,p)=>a(x,y,p)*b(x,y,p);
    if(t.op==="/")return (x,y,p)=>a(x,y,p)/b(x,y,p);
    return (x,y,p)=>a(x,y,p)**b(x,y,p);
  }
  function pretty(s){
    return s.replaceAll("*","·").replaceAll("-","−").replaceAll("sqrt","√").replaceAll("pi","π")
      .replace(/\^([234])(?![\d.])/g,(_,t)=>"⁰¹²³⁴"[+t]);
  }
  function build(source){
    const {kind,fields={},axis="x"}=source,shape=forms[kind];
    if(!shape)throw Error("请选择曲线类型。");
    let left,right,title,exprs={},suggested={};
    if(kind==="formula"){
      let s=normalize(source.text||"").replace(/[XY]/g,t=>t.toLowerCase()).trim();
      if(!s)throw Error("请填写函数或含 x、y 的曲线方程。");
      if(s.length>limits.expression)throw Error("单条解析式最多 "+limits.expression+" 个字符，请适当化简。");
      s=s.replace(/^[fg]\s*\(\s*x\s*\)\s*=/i,"y =");
      const parts=s.split("=").map(x=>x.trim());
      if(parts.length>2||parts.some(x=>!x))throw Error("等号两侧都需要有式子，每条曲线最多一个等号。");
      if(parts.length===1){
        if(scalar(s).names.includes("y")){left=s;right="0";}
        else{left="y";right=s;}
      }else [left,right]=parts;
      title=pretty(left)+" = "+pretty(right);
    }else{
      for(const [key,label,fallback] of shape.fields){
        try{
          const s=String(fields[key]??fallback).trim(),t=scalar(s);
          if(t.names.some(x=>x==="x"||x==="y"))throw Error("请用 x、y 之外的字母表示参数。");
          for(const n of t.names)suggested[n]??=Number(fallback)||1;
          exprs[key]={s,t};
        }catch(e){throw Error(label+" 有误。"+e.message);}
      }
      const part=(x,s)=>s==="0"?x:"("+x+"-("+s+"))";
      const dx=part("x",exprs.h.s),dy=part("y",exprs.k.s);
      const vertical=["y","up","down"].includes(axis),sign=["down","left"].includes(axis)?"-":"";
      const [u,v]=vertical?[dy,dx]:[dx,dy];
      if(kind==="circle"){
        left=dx+"^2+"+dy+"^2";right="("+exprs.r.s+")^2";
      }else if(kind==="parabola"){
        left=v+"^2";right=sign+"4*("+exprs.f.s+")*"+u;
      }else{
        const L="("+exprs.L.s+")",S="("+exprs.S.s+")",op=kind==="ellipse"?"+":"-";
        left="("+u+"*"+S+")^2"+op+"("+v+"*"+L+")^2";
        right="("+L+"*"+S+"/2)^2";
      }
    }
    const lhs=scalar(left),rhs=scalar(right),letters=new Set([...lhs.names,...rhs.names]);
    if(!letters.has("x")&&!letters.has("y"))throw Error("曲线方程至少要含 x 或 y，函数可直接输入右侧表达式。");
    const params=[...letters].filter(k=>k!=="x"&&k!=="y").sort();
    if(params.length>8)throw Error("每条曲线最多支持 8 个参数。");
    const a=evaluator(lhs.tree),b=evaluator(rhs.tree);
    const f=(x,y,p)=>a(x,y,p)-b(x,y,p);
    const accepts=(x,y,p)=>{
      const l=a(x,y,p),r=b(x,y,p);
      return Number.isFinite(l)&&Number.isFinite(r)&&Math.abs(l-r)<=1e-7*Math.max(1,Math.abs(l),Math.abs(r));
    };
    let dependent="",direct;
    for(const [one,other,func] of [[lhs,rhs,b],[rhs,lhs,a]]){
      if(one.tree.op==="var"&&["x","y"].includes(one.tree.name)&&!other.names.includes(one.tree.name)){
        dependent=one.tree.name;direct=func;break;
      }
    }
    const cleanTitle=title||pretty(left)+" = "+pretty(right);
    return {kind,axis,source,params,suggested,exprs,dependent,direct,left:lhs.tree,right:rhs.tree,f,accepts,title:cleanTitle};
  }
  function defaults(curves,env){
    const values={...env};
    for(const c of curves)for(const key of c.params)values[key]??=c.suggested[key]??1;
    return values;
  }
  // 只对确认是二次多项式的隐式方程估计视口。系数仅用于画布取景。
  // 旋转后的椭圆也要包含最左、最右、最高及最低点。
  function implicitBounds(c,env){
    function degree(t){
      if(!hasFree(t,"x")&&!hasFree(t,"y"))return 0;
      if(t.op==="var")return 1;
      if(t.op==="neg")return degree(t.a);
      if(!t.b)return Infinity;
      const a=degree(t.a),b=degree(t.b);
      if(t.op==="+"||t.op==="-")return Math.max(a,b);
      if(t.op==="*")return a+b;
      if(t.op==="/"&&b===0)return a;
      if(t.op==="^"&&b===0){
        const n=val(evaluate(t.b,env));
        if(Number.isInteger(n)&&n>=0)return a*n;
      }
      return Infinity;
    }
    if(Math.max(degree(c.left),degree(c.right))!==2)return [];
    const f=(x,y)=>c.f(x,y,env),u=f(1,0),v=f(0,1),s=f(0,0),w=f(-1,0),t=f(0,-1);
    const a=(u+w)/2-s,b=(f(1,1)-u-v+s)/2,d=(u-w)/2,g=(v+t)/2-s,e=(v-t)/2;
    const det=a*g-b*b;
    if(!(det>0))return [];
    const h=(b*e-g*d)/(2*det),k=(b*d-a*e)/(2*det);
    const r=-f(h,k)/det,dx=Math.sqrt(r*g),dy=Math.sqrt(r*a);
    if(![h,k,dx,dy].every(x=>Number.isFinite(x)&&Math.abs(x)<=1e8))return [];
    return [[h-dx,k-dy],[h+dx,k+dy]];
  }
  function inspect(curve,env){
    const {kind,axis,exprs}=curve;
    const p={kind,axis,info:[],fit:[],marks:[],lines:[],equation:curve.title};
    const item=(name,value)=>p.info.push([name,value]);
    if(kind==="formula"){
      const type=curve.dependent;
      if(type){
        p.value=t=>type==="y"?curve.direct(t,0,env):curve.direct(0,t,env);
        if(curve.params.length||!Number.isFinite(p.value(0))){
          const pts=[-3,-2,-1,0,1,2,3].map(t=>p.value(t));
          if(pts.every(x=>!Number.isFinite(x))&&![curve.left,curve.right].some(t=>hasFree(t,type==="y"?"x":"y")))
            throw Error("当前参数使函数无定义，请检查分母、根号和对数。");
        }
      }else{
        try{p.fit=implicitBounds(curve,env);}catch(_){/* 无法估计时保留默认视口。 */}
      }
      return p;
    }
    const X=GeoValues,params=X.envValues(env);
    const data=Object.fromEntries(Object.entries(exprs).map(([key,{t}])=>[key,evaluate(t.tree,params)]));
    const nums=Object.fromEntries(Object.entries(data).map(([key,q])=>[key,val(q)]));
    if(Object.values(nums).some(x=>!Number.isFinite(x)||Math.abs(x)>1e8))throw Error("几何数据超出范围，请等比例缩小。");
    const {h,k,r,L,S,f}=nums;
    const vertical=["y","up","down"].includes(axis),sign=["down","left"].includes(axis)?-1:1;
    const map=(u,v)=>vertical?[h+v,k+u]:[h+u,k+v];
    const dx=X.component("x",data.h),dy=X.component("y",data.k),[u,v]=vertical?[dy,dx]:[dx,dy];
    const center=[data.h,data.k],along=t=>vertical?[data.h,X.add(data.k,t)]:[X.add(data.h,t),data.k];
    p.center=[h,k];p.vertical=vertical;p.map=map;p.sign=sign;
    item(kind==="parabola"?"顶点":kind==="circle"?"圆心":"中心",X.coord(center));
    if(kind==="circle"){
      if(!(r>0))throw Error("圆的半径必须为正数。");
      p.a=p.b=r;p.fit.push([h-r,k-r],[h+r,k+r]);p.marks.push([p.center,"O"]);
      const r2=X.sq(data.r);
      p.equation=X.circle(center,r2);
      item("半径",X.text(data.r));item("周长",X.compare(X.mul(X.times(data.r,2),X.PI)));item("面积",X.compare(X.mul(r2,X.PI)));
    }else if(kind==="parabola"){
      if(!(f>0))throw Error("顶点到焦点的距离必须为正数。");
      p.f=f;p.a=sign*f;
      const focus=map(sign*f,0);
      p.fit.push(map(-1.5*p.a,0),map(3*p.a,3.5*f),map(3*p.a,-3.5*f));
      p.marks.push([p.center,"V"],[focus,"F"]);p.lines.push([map(-p.a,-1),map(-p.a,1)]);
      const offset=X.times(data.f,sign),scale=X.times(offset,4);
      p.equation=X.formula([...center,scale],v+"² = "+X.bracket(X.raw(scale))+" "+u);
      item("焦点 F",X.coord(along(offset)));item("准线",(vertical?"y":"x")+" "+X.eq(X.sub(vertical?data.k:data.h,offset)));item("离心率","1");
    }else{
      if(!(L>0&&S>0))throw Error("两条轴的全长都必须大于零。");
      if(kind==="ellipse"&&L<=S)throw Error(L===S?"两轴等长时请使用圆预设。":"椭圆的长轴长应大于短轴长。");
      const a=L/2,b=S/2,oval=kind==="ellipse",c=oval?Math.sqrt((a-b)*(a+b)):Math.hypot(a,b);
      p.a=a;p.b=b;p.c=c;p.eccentricity=c/a;
      const focus=[map(-c,0),map(c,0)];
      p.marks.push([focus[0],"F₁"],[focus[1],"F₂"]);
      if(oval)p.fit.push(map(a,b),map(-a,-b));
      else{
        p.fit.push(map(Math.max(a*1.9,c),b*1.7),map(-Math.max(a*1.9,c),-b*1.7));
        for(const s of [-1,1])p.lines.push([map(-a,-s*b),map(a,s*b)]);
      }
      const A=X.half(data.L),B=X.half(data.S),A2=X.sq(A),B2=X.sq(B);
      const C=X.root(oval?X.sub(A2,B2):X.add(A2,B2));
      p.equation=X.formula([...center,A2,B2],u+"² / "+X.denominator(A2)+(oval?" + ":" − ")+v+"² / "+X.denominator(B2)+" = 1");
      item("离心率 e",X.compare(X.div(C,A)));
      item("焦点 F₁、F₂",[X.neg(C),C].map(t=>X.coord(along(t))).join("，"));item("焦距 2c",X.compare(X.times(C,2)));
      if(oval)item("面积",X.compare(X.mul(X.PI,X.mul(A,B))));
      else{
        const slope=X.div(B,A);
        item("渐近线",X.formula([...center,slope],v+" = ±"+X.bracket(X.raw(slope))+" "+u));
      }
    }
    return p;
  }
  function hasFree(tree,key){
    return !!(tree&&(tree.name===key||hasFree(tree.a,key)||hasFree(tree.b,key)));
  }
  function fromText(text){
    const lines=String(text).split(/[;；\r\n]+/).map(s=>s.trim()).filter(Boolean);
    if(!lines.length)throw Error("请先输入解析式，例如 y = x² - 2。");
    if(lines.length>limits.curves)throw Error("一次最多绘制 "+limits.curves+" 条曲线。");
    return lines.map((s,i)=>{
      try{return build({kind:"formula",text:s});}
      catch(e){throw Error("第 "+(i+1)+" 条曲线有误。"+e.message);}
    });
  }
  function knownPoints(text){
    const rows=String(text).trim().split(/[;；\r\n]+/).map(s=>s.trim()).filter(Boolean);
    if(!rows.length||rows.length>limits.equations)throw Error("请填写 1 至 12 个已知点，每行一个。");
    return rows.map((s,i)=>{
      try{
        const cleaned=s.replaceAll("（","(").replaceAll("）",")");
        let depth=0,outer=cleaned.startsWith("(")&&cleaned.endsWith(")");
        for(let j=0;outer&&j<cleaned.length-1;j++){
          if(cleaned[j]==="(")depth++;
          if(cleaned[j]===")"&&!--depth)outer=false;
        }
        const parts=(outer?cleaned.slice(1,-1):cleaned).split(/[,，]/);
        if(parts.length!==2)throw Error("坐标之间用逗号分隔，例如 2, 5。");
        return parts.map(t=>t.trim().startsWith("≈")?val(constant(t.trim().slice(1))):constant(t));
      }catch(e){throw Error("第 "+(i+1)+" 个已知点有误。"+e.message);}
    });
  }
  // 只将含待求字母的分支保留下来。参数在分母中时通分，候选值再代回原式排除零分母。
  function substitution(curve,fixed,free,rounded=false){
    const wrap=x=>"("+x+")",mul=(a,b)=>a==="1"?b:b==="1"?a:wrap(a)+"*"+wrap(b);
    const sum=(a,b,op)=>wrap(a)+op+wrap(b);
    let approximate=false;
    function expand(t){
      if(!free.some(k=>hasFree(t,k))){
        const q=evaluate(t,fixed);
        if(q instanceof Q)return [q.toString(),"1"];
        const source=StudyMath.asInput(q);
        if(source&&!rounded)return [wrap(source),"1"];
        approximate=true;return [String(val(q)),"1"];
      }
      if(t.op==="var")return [t.name,"1"];
      if(t.op==="fn"||t.op==="!")throw Error("条件中含非多项式函数。");
      const [a,b]=expand(t.a);
      if(t.op==="neg")return ["-"+wrap(a),b];
      if(t.op==="^"){
        const k=val(evaluate(t.b,fixed));
        if(!Number.isInteger(k)||Math.abs(k)>32)throw Error("指数不在整数范围内。");
        const pow=s=>s==="1"?"1":wrap(s)+"^"+Math.abs(k);
        return k<0?[pow(b),pow(a)]:[pow(a),pow(b)];
      }
      const [c,d]=expand(t.b);
      if(a.length+b.length+c.length+d.length>640)throw Error("条件展开后过长。");
      if(t.op==="*")return [mul(a,c),mul(b,d)];
      if(t.op==="/")return [mul(a,d),mul(b,c)];
      return [sum(mul(a,d),mul(c,b),t.op),mul(b,d)];
    }
    const [a,b]=expand(curve.left),[c,d]=expand(curve.right);
    return {line:mul(a,d)+" = "+mul(c,b),approximate};
  }
  // 非多项式的一维问题在指定区间数值搜索，同时检查变号区间和偶重零点。
  function scan(test,lo,hi,verify){
    if(!Number.isFinite(lo)||!Number.isFinite(hi)||lo>=hi)throw Error("查找范围的下限要小于上限。");
    const N=2400,values=[],f=t=>{try{return test(t);}catch(_){return NaN;}};
    const accept=x=>{
      if(!Number.isFinite(x)||!verify(x)||values.some(v=>Math.abs(x-v)<2e-7*Math.max(1,Math.abs(v))))return;
      if(values.length>=80)throw Error("候选值过多，请缩小查找范围或补充一个条件。");
      values.push(x);
    };
    const samples=Array.from({length:N+1},(_,i)=>{const x=lo+(hi-lo)*i/N;return [x,f(x)];});
    if(samples.every(p=>!Number.isFinite(p[1])||p[1]===0))return [];
    for(let i=0;i<=N;i++){
      const [x,y]=samples[i];if(!Number.isFinite(y))continue;
      if(y===0)accept(x);
      if(!i)continue;
      const [u,v]=samples[i-1];if(!Number.isFinite(v))continue;
      if(Math.sign(y)*Math.sign(v)<0){
        let a=u,b=x;
        for(let j=0;j<70;j++){
          const m=(a+b)/2,w=f(m);
          if(!Number.isFinite(w))break;
          if(w===0){a=b=m;break;}
          if(Math.sign(w)===Math.sign(v))a=m;else b=m;
        }
        accept((a+b)/2);
      }
      if(!y||i===N||Math.abs(y)>=Math.abs(v)||Math.abs(y)>=Math.abs(samples[i+1][1]))continue;
      let a=u,b=samples[i+1][0];
      for(let j=0;j<70;j++){
        const l=(2*a+b)/3,r=(a+2*b)/3;
        if(Math.abs(f(l))<Math.abs(f(r)))b=r;else a=l;
      }
      const t=(a+b)/2;
      if(Math.abs(f(t))<1e-9)accept(t);
    }
    return values.sort((a,b)=>a-b);
  }
  function query({source,other,values={},key="*",points="",lo=-10,hi=10}){
    const curve=build(source),second=other&&build(other),both=Boolean(second);
    const curves=both?[curve,second]:[curve],env=defaults(curves,values);
    const free=both?["x","y"]:key==="*"?curve.params:[key];
    if(!free.length||!both&&free.some(x=>!curve.params.includes(x)))throw Error("请用字母表示需要求出的量，例如 y = ax + 1。");
    const fixed={},exactEnv=GeoValues.envValues(env);
    for(const k of curves.flatMap(c=>c.params))if(!free.includes(k)){
      if(!Number.isFinite(env[k]))throw Error("请先给参数 "+k+" 填写数值。");
      fixed[k]=exactEnv[k];
    }
    const known=both?[]:knownPoints(points);
    const checks=known.map(p=>p.map(val));
    const problem=both?"联立两条曲线的解析式":"把 "+known.length+" 个已知点分别代入原式";
    const answer={kind:both?"intersection":"parameter",answers:[],definitions:[],steps:[],message:"",numeric:false};
    function verify(result){
      if(free.some(k=>!Number.isFinite(result[k])))return false;
      const p={...env,...result};
      try{
        for(const c of curves)inspect(c,p);
        if(both)return curves.every(c=>c.accepts(result.x,result.y,p));
        return checks.every(([x,y])=>curve.accepts(x,y,p));
      }catch(_){return false;}
    }
    function add(solution,labels,decimal="",sources={}){
      if(!verify(solution))return;
      const text=labels?.join("，")||free.map(k=>k+" ≈ "+fmt(solution[k])).join("，");
      answer.answers.push({values:solution,label:text,decimal,sources});
    }
    let solved,approximate=false,reason="";
    try{
      const conditions=both?curves.map(c=>[c,fixed]):known.map(([x,y])=>[curve,{...fixed,x,y}]);
      const rows=conditions.map(([c,data])=>substitution(c,data,free));
      approximate=rows.some(row=>row.approximate);
      if(!approximate)solved=EquationMath.solve(rows.map(row=>row.line));
      else{
        const numeric=conditions.map(([c,data])=>substitution(c,data,free,true).line);
        solved=EquationMath.solve(numeric);
      }
      if(approximate)answer.steps.push([problem,"部分常数使用近似值。求出候选值后，代回原始条件进行数值检验。"]);
      else answer.steps.push([problem,solved.equations.join("\n")],...solved.steps.slice(1,5));
    }catch(e){reason=e.message;}
    if(solved){
      if(solved.kind==="finite"&&free.every(k=>solved.vars.includes(k))){
        for(const p of solved.points){
          const v=Object.fromEntries(solved.vars.map((k,i)=>[k,p.values[i]]));
          const sources=approximate?{}:Object.fromEntries(solved.vars.map((k,i)=>[k,p.sources[i]]));
          add(v,approximate?null:p.labels,approximate?"":p.decimal,sources);
        }
      }else if(solved.kind!=="none"){
        answer.message=both?"两式未确定有限个交点，可能有公共分支。":"这些数据未能确定所有参数，请补充独立的已知点，或只求其中一个字母。";
        return answer;
      }
      if(!approximate&&answer.answers.length)answer.definitions=solved.definitions;
      answer.numeric=approximate||solved.points.some(p=>!p.exact);
      answer.message=answer.answers.length?"已代回原式，保留 "+answer.answers.length+(both?" 个交点。":" 组参数。"):
        (both?"没有找到通过检验的实数交点。":"没有找到满足全部条件的参数。请检查给定点与几何数据。");
      if(approximate)answer.message+=" 部分已知量采用数值近似。";
      return answer;
    }
    let candidate,probe;
    if(!both&&free.length===1){
      const [k]=free;
      const testRows=checks.map(([x,y])=>t=>curve.f(x,y,{...env,[k]:t}));
      probe=testRows.find(f=>[lo,lo*.38+hi*.62,(lo+hi)/2,hi].some(t=>Number.isFinite(f(t))&&f(t)!==0));
      candidate=t=>({[k]:t});
    }else if(both){
      const single=curves.find(c=>c.dependent);
      if(single){
        const other=curves.find(c=>c!==single),axis=single.dependent;
        candidate=t=>axis==="y"?{x:t,y:single.direct(t,0,env)}:{x:single.direct(0,t,env),y:t};
        probe=t=>{const {x,y}=candidate(t);return other.f(x,y,env);};
      }
    }
    if(!probe)throw Error(both?"此组合暂不能自动求交。可将一条曲线改写为 y = f(x) 或 x = g(y)。":
      "暂时无法消元。可选一个参数求解，或把已知条件化成多项式。"+reason);
    const roots=scan(probe,lo,hi,t=>verify(candidate(t)));
    roots.forEach(x=>add(candidate(x)));
    answer.numeric=true;
    answer.steps.push([problem,"无法直接化成有理系数多项式，在给定范围分段搜索零点，再代入全部原式核验。"]);
    answer.message="在 ["+fmt(lo)+", "+fmt(hi)+"] 中"+(roots.length?"找到 "+roots.length+" 组近似值":"未找到符合条件的数值")+"。区间搜索可能漏掉解。";
    return answer;
  }
  return {limits,forms,build,fromText,inspect,defaults,query,knownPoints,constant,fmt,coord};
})();
