/* 图形采样用浮点坐标，数值结果从原始表达式另算。不从绘图小数猜测分数或根式。 */
const GeoValues=(()=>{
  "use strict";
  const M=StudyMath,{Q,ZERO,ONE,PI,val,binary,display,exactFn,parse,evaluate}=M;
  const literal=x=>{
    if(typeof x!=="number")return x;
    if(!Number.isFinite(x))throw Error("几何数据需要是有限实数。");
    const q=Q.read(String(Math.abs(x)));
    return x<0?q.neg():q;
  };
  function assign(env,key,x,source){
    env[key]=x;
    const saved={...env._exact};
    if(source===undefined)delete saved[key];else saved[key]=source;
    if(Object.keys(saved).length)env._exact=saved;else delete env._exact;
  }
  const envValues=env=>Object.fromEntries(Object.entries(env||{}).filter(([k])=>k!=="_exact").map(([k,v])=>{
    if(typeof v!=="number")return [k,v];
    if(Object.hasOwn(env._exact||{},k)){
      if(env._exact[k])try{
        const q=evaluate(parse(env._exact[k],{constants:true}).tree);
        if(Math.abs(val(q)-v)<=1e-12*Math.max(1,Math.abs(v)))return [k,q];
      }catch(_){}
      return [k,v];
    }
    // 滑条上的整数与有限小数是直接输入。
    const q=literal(v);
    return [k,q.d<=10000n?q:v];
  }));
  function fromSource(source,numeric,env={}){
    if(source==null)return Number.isSafeInteger(numeric)?new Q(numeric):numeric;
    try{
      const t=parse(String(source)),q=evaluate(t.tree,envValues(env));
      if(Math.abs(val(q)-numeric)<=2e-13*Math.max(1,Math.abs(numeric)))return q;
    }catch(_){}
    return numeric;
  }
  const neg=a=>typeof a==="number"?-a:a.neg(),abs=a=>val(a)<0?neg(a):a;
  const add=(a,b)=>binary("+",a,b),sub=(a,b)=>binary("-",a,b),mul=(a,b)=>binary("*",a,b),div=(a,b)=>binary("/",a,b);
  const times=(x,k)=>mul(x,new Q(k)),half=x=>div(x,new Q(2)),sq=x=>mul(x,x);
  const sum=items=>items.reduce(add,ZERO),root=x=>exactFn("sqrt",x)??Math.sqrt(Math.max(0,val(x)));
  const plus=(a,b)=>a.map((x,i)=>add(x,b[i])),minus=(a,b)=>a.map((x,i)=>sub(x,b[i])),scale=(a,k)=>a.map(x=>mul(x,k));
  const dot=(a,b)=>sum(a.map((x,i)=>mul(x,b[i]))),norm2=u=>dot(u,u),norm=u=>root(norm2(u));
  const det=(a,b)=>sub(mul(a[0],b[1]),mul(a[1],b[0]));
  const cross=(a,b)=>[0,1,2].map(i=>{const j=(i+1)%3,k=(i+2)%3;return sub(mul(a[j],b[k]),mul(a[k],b[j]));});
  const isZero=q=>q instanceof Q&&q.zero;
  const approx=x=>"≈ "+M.fmt(val(x),9);
  const text=x=>typeof x==="number"?approx(x):display(x);
  const eq=x=>{const s=text(x);return (s.startsWith("≈")?"":"= ")+s;};
  const compare=x=>{
    const s=text(x);
    return !s.startsWith("≈")&&x instanceof M.Exact?s+" "+approx(x):s;
  };
  const raw=x=>text(x).replace(/^≈ /,"");
  const coord=a=>{
    const values=a.map(text),rounded=values.some(s=>s.startsWith("≈"));
    return (rounded?"≈ ":"")+"("+values.map(s=>s.replace(/^≈ /,"")).join(", ")+")";
  };
  function paramLabel(name,x){
    return x instanceof Q&&x.d===1n?name:name+" "+eq(x);
  }
  function component(name,x){
    if(val(x)===0)return name;
    const mag=raw(abs(x));
    return "("+name+(val(x)<0?" + ":" − ")+bracket(mag)+")";
  }
  const bracket=s=>/ [−+] /.test(s)?"("+s+")":s;
  const denominator=x=>{const s=raw(x);return /[ /]/.test(s)?"("+s+")":s;};
  function formula(items,s){
    return items.some(x=>text(x).startsWith("≈"))?"近似式　"+s.replace(" = "," ≈ "):s;
  }
  function line(n,point,letters="xyz"){
    let left="";
    n.forEach((x,i)=>{
      const v=val(x);if(!v)return;
      const a=raw(abs(x));
      left+=(v<0?left?" − ":"−":left?" + ":"")+(a==="1"?"":bracket(a))+letters[i];
    });
    const rhs=dot(n,point);
    return formula([...n,rhs],left+" = "+raw(rhs));
  }
  function circle(center,r2){
    const a=center.map((t,i)=>component("xyz"[i],t)+"²");
    return formula([...center,r2],a.join(" + ")+" = "+raw(r2));
  }
  function angle(cos,sin){
    if(typeof cos==="number"||typeof sin==="number")return approx(Math.atan2(val(sin),val(cos))*180/Math.PI)+"°";
    const cc=sq(cos);
    const list=[[0,1,1],[30,3,4],[45,1,2],[60,1,4],[90,0,1]];
    for(const [deg,n,d] of list)if(cc instanceof Q&&cc.eq(new Q(n,d)))return (val(cos)<0?180-deg:deg)+"°";
    const s=text(cos),v=approx(Math.atan2(val(sin),val(cos))*180/Math.PI)+"°";
    return s.startsWith("≈")?v:"arccos("+s+") "+v;
  }
  // 对坐标里的同一棵表达式求多项式系数。含参数的分母、非常数函数由坐标解析器先拒绝。
  function polyTrim(p){while(p.length>1&&val(p.at(-1))===0)p.pop();return p;}
  const polyAdd=(p,q)=>polyTrim(Array.from({length:Math.max(p.length,q.length)},(_,i)=>add(p[i]??ZERO,q[i]??ZERO)));
  const polyScale=(p,k)=>polyTrim(p.map(x=>mul(x,k)));
  const polySub=(p,q)=>polyAdd(p,q.map(neg));
  function polyMul(p,q){
    if(p.length+q.length>34)throw Error("方程超过 32 次，请简化坐标或改用滑条观察。");
    const r=Array(p.length+q.length-1).fill(ZERO);
    p.forEach((a,i)=>q.forEach((b,j)=>r[i+j]=add(r[i+j],mul(a,b))));
    return polyTrim(r);
  }
  function polynomial(expr,env,key){
    const numeric=expr.polynomial(env,key);
    if(!expr.text)return numeric;
    try{
      const {tree}=parse(expr.text),vars=envValues(env);
      const uses=t=>t&&(t.op==="var"&&t.name===key||uses(t.a)||uses(t.b));
      function expand(t){
        if(!uses(t))return [evaluate(t,vars)];
        if(t.op==="var")return [ZERO,ONE];
        const a=expand(t.a);
        if(t.op==="neg")return a.map(neg);
        const b=expand(t.b);
        if(t.op==="+")return polyAdd(a,b);
        if(t.op==="-")return polySub(a,b);
        if(t.op==="*")return polyMul(a,b);
        if(t.op==="/"&&b.length===1)return polyScale(a,div(ONE,b[0]));
        if(t.op==="^"&&b.length===1){
          const n=val(b[0]);
          if(Number.isInteger(n)&&n>=0&&n<=32){
            let p=[ONE];for(let i=0;i<n;i++)p=polyMul(p,a);
            return p;
          }
        }
        throw Error("坐标无法展开为精确多项式。");
      }
      const exact=expand(tree);
      for(let j=0;j<Math.max(numeric.length,exact.length);j++){
        const x=val(exact[j]??ZERO),y=numeric[j]??0;
        if(Math.abs(x-y)>1e-11*Math.max(1,Math.abs(y)))return numeric;
      }
      return exact;
    }catch(_){return numeric;}
  }
  function parameterRoots(constraints,variable,lo,hi,accept,numericRoots){
    const R=AlgebraRoots,entries=[],candidates=constraints.filter(p=>p.some(x=>val(x)!==0)).sort((p,q)=>p.length-q.length);
    if(!candidates.length)return {values:[],entries,identity:true};
    let poly=candidates[0];
    const rational=p=>p.every(x=>x instanceof Q);
    let exact=false;
    function save(x,label,source){
      if(!Number.isFinite(x)||x<lo||x>hi||!accept(x))return;
      entries.push({value:x,label:variable+(label.startsWith("≈")?" ":" = ")+label,source});
    }
    let definitions=[];
    if(poly.length>1&&poly.every(x=>typeof x!=="number")){
      try{
        R.reset();
        const normal=p=>rational(p)?p:p.map(x=>div(x,p.at(-1)));
        const all=candidates.map(normal);
        if(all.every(rational)){
          const common=all.reduce(R.pgcd);
          if(all.length>1&&common.length>1)poly=common;
          const roots=R.roots(common).real;
          for(const {x} of roots)save(R.num(x),R.text(x),R.source(x));
          definitions=R.definitions();exact=true;
        }else if(poly.length<=3){
          const [c,b,a]=poly;
          const h=div(neg(b??ZERO),times(a??ONE,2));
          const d=a?sub(sq(h),div(c,a)):ZERO;
          const x=root(d);
          const values=!a?[div(neg(c),b)]:val(d)<0?[]:isZero(d)?[h]:[sub(h,x),add(h,x)];
          for(const q of values)save(val(q),text(q),asInput(q));
          exact=true;
        }
      }catch(_){entries.length=0;}
    }
    if(!exact)for(const x of numericRoots(poly.map(val),lo,hi))save(x,approx(x),"");
    const terms=[];
    let rounded=false;
    for(let i=poly.length-1;i>=0;i--){
      const c=poly[i],x=val(c);if(!x)continue;
      const label=text(abs(c));if(label.startsWith("≈"))rounded=true;
      const factor=i&&Math.abs(x)===1?"":bracket(raw(abs(c)));
      const power=i===0?"":variable+(i===1?"":String(i).replace(/\d/g,k=>"⁰¹²³⁴⁵⁶⁷⁸⁹"[k]));
      terms.push((x<0?"− ":terms.length?"+ ":"")+factor+power);
    }
    return {entries,values:entries.map(e=>e.value),identity:false,definitions,
      poly:(rounded?"系数取近似值　":"")+terms.join(" ")+" = 0",multiple:constraints.length>1};
  }
  const asInput=M.asInput;
  // 表达式保留在结果与过程，只有送往画布的几何数据需要转换为浮点数。
  function plotValue(x){
    if(!x||typeof x!=="object")return x;
    if(x instanceof Q||x instanceof StudyMath.Exact)return val(x);
    if(Array.isArray(x))return x.map(plotValue);
    return Object.fromEntries(Object.entries(x).map(([k,v])=>[k,plotValue(v)]));
  }
  return {paramLabel,plotValue,polyAdd,polySub,polyMul,polyScale,polynomial,parameterRoots,asInput,Q,ZERO,ONE,PI,val,literal,assign,envValues,fromSource,neg,abs,add,sub,mul,div,times,half,sq,sum,root,
    plus,minus,scale,dot,norm2,norm,det,cross,isZero,text,raw,eq,compare,coord,component,bracket,denominator,formula,line,circle,angle};
})();
