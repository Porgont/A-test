/* 先编译公式，再顺次生成各项。上标、下标和 a(n+1) 写法先归一到同一套下标规则。 */
const SeriesMath=(()=>{
  "use strict";
  const {Q,Exact,ZERO,ONE,parse,normalize,evaluate,binary,display,fmt,val}=StudyMath;
  const maxN=10000;
  function clean(raw){
    if(/\d\s+\d/.test(String(raw)))throw Error("两个数之间需要运算符。初始项请用逗号分隔。");
    return normalize(String(raw).replace(/aₙ([₊₋][₀-₉]+)/gi,"a(n$1)")).replace(/\s/g,"")
      .replace(/a_\{([^{}]+)\}|a\[([^\[\]]+)\]|a_\(([^()]+)\)/gi,(_,a,b,c)=>"a("+(a||b||c)+")")
      .replace(/a_?n\b/gi,"a(n)").replaceAll("A(","a(").replace(/N/g,"n");
  }
  function compile(raw,recurrence){
    const parts=clean(raw).split("=");
    let shift=0;
    if(parts.length>2)throw Error("每次只输入一条数列公式。");
    if(parts.length===2){
      const lhs=parts[0].replace(/^a\(n\)([+-]\d+)$/,"a(n$1)");
      const m=/^a\(n(?:\+(\d+))?\)$/.exec(lhs);
      if(!m||Number(m[1]||0)>8)throw Error("等号左边可写 a(n) 或 a(n+1)，也可以只填右边的式子。");
      shift=Number(m[1]||0);
      if(!recurrence&&shift)throw Error("通项公式请以 a(n) 为左边，或只填右边。");
    }
    const expr=parse(parts.at(-1),{sequence:true,constants:true});
    if(expr.names.some(x=>x!=="n"))throw Error("公式中的项号用 n 表示，引用已有项请写 a(n-1) 或 a(n-2)。");
    let lag=shift;
    function inspect(t,inSubscript=false){
      if(t.op==="at"){
        if(!recurrence)throw Error("通项公式不能引用其他项，请切换到递推公式。");
        if(inSubscript)throw Error("下标内不能再嵌套数列项。");
        if(t.a.op==="var")lag=Math.max(lag,shift);
        else if(t.a.a?.op==="var"&&t.a.b?.op==="num"&&["-","+"].includes(t.a.op))
          lag=Math.max(lag,shift+val(t.a.b.v)*(t.a.op==="-"?1:-1));
      }
      if(t.a)inspect(t.a,inSubscript||t.op==="at");
      if(t.b)inspect(t.b,inSubscript);
    }
    inspect(expr.tree);
    return {expr,shift,lag,rhs:parts.at(-1)};
  }
  function seeds(raw){
    const tokens=normalize(raw).replace(/[;、\n]/g,",").split(",");
    if(!tokens[0]||tokens.length>8)throw Error("请按顺序给出 1 至 8 个初始项，用逗号分隔。");
    return tokens.map((s,i)=>{
      try{
        const text=clean(s);
        const values=text.split("=");
        if(values.length>1&&(!["a"+(i+1),"a("+(i+1)+")","a_"+(i+1)].includes(values[0])||values.length!==2))
          throw Error("初始项请从 a(1) 开始按顺序填写。");
        const e=parse(values.at(-1),{constants:true});
        if(e.names.length)throw Error("初始项需要是常数。");
        return evaluate(e.tree);
      }catch(err){throw Error("第 "+(i+1)+" 个初始项有误。"+err.message);}
    });
  }
  function toSci(x){
    if(x instanceof Q){
      const a=StudyMath.abs(x.n).toString(),b=x.d.toString();
      const h=s=>Number(s.slice(0,15))/10**(Math.min(s.length,15)-1);
      return {m:x.sign*h(a)/h(b),e:a.length-b.length};
    }
    if(x instanceof Exact)x=val(x);
    if(!Number.isFinite(x))throw Error("数值超出可表示的范围。");
    const [m,e]=x.toExponential(15).split("e");
    return {m:Number(m),e:Number(e)};
  }
  function timesProduct(p,x){
    const typed=p instanceof Q||p instanceof Exact;
    if((typed?p.zero:p.m===0)||(x instanceof Q?x.zero:x===0))return ZERO;
    if(p instanceof Q&&x instanceof Q){
      try{return p.mul(x);}catch(e){if(!(e instanceof StudyMath.Capacity))throw e;}
    }
    if(typed&&typeof x!=="number"&&(p instanceof Exact||x instanceof Exact)){
      try{const v=binary("*",p,x);if(typeof v!=="number")return v;}catch(e){if(!(e instanceof StudyMath.Capacity)&&!e.message.includes("范围"))throw e;}
    }
    const a=typed?toSci(p):p,b=toSci(x);
    if(!a.m||!b.m)return {m:0,e:0};
    let m=a.m*b.m,e=a.e+b.e;
    while(Math.abs(m)>=10){m/=10;e++;}
    while(Math.abs(m)<1){m*=10;e--;}
    return {m,e};
  }
  function prodText(x){
    if(x instanceof Exact||x instanceof Q&&x.toString().length<=55)return display(x,55);
    let {m,e}=x instanceof Q?toSci(x):x;
    if(Math.abs(m)<1){m*=10;e--;}
    if(Math.abs(Number(m.toPrecision(10)))>=10){m/=10;e++;}
    if(e>=-5&&e<=10)return "≈ "+fmt(m*10**e,10);
    return "≈ "+fmt(m,10)+" × 10^"+e;
  }
  function chartValue(x){
    if(x instanceof Q||x instanceof Exact||typeof x==="number")return val(x);
    return x.m*10**x.e;
  }
  function scaleData(series){
    const data=series.map(x=>x==null?null:x instanceof Q||x instanceof Exact||typeof x==="number"?toSci(x):x);
    let max=-Infinity;
    for(const x of data)if(x&&x.m)max=Math.max(max,x.e+Math.floor(Math.log10(Math.abs(x.m))));
    const exp=!Number.isFinite(max)||Math.abs(max)<6?0:max;
    return {exp,values:data.map(x=>x?x.m===0?0:x.m*10**(x.e-exp):null)};
  }
  function revive(r){
    function restore(q){if(q&&typeof q.n==="bigint"&&!(q instanceof Q))Object.setPrototypeOf(q,Q.prototype);}
    for(const field of ["seed","terms","sums","products"])for(const x of r[field]){
      if(x?.terms){Object.setPrototypeOf(x,Exact.prototype);x.terms.forEach(t=>restore(t.q));}
      else restore(x);
    }
    return r;
  }
  function compute({mode,formula,initial="",n}){
    const recur=mode==="recurrence";
    n=Number(n);
    if(!Number.isInteger(n)||n<1||n>maxN)throw Error("项号 n 需要是 1 到 "+maxN+" 的整数。");
    const {expr,shift,rhs,lag}=compile(formula,recur);
    const seed=recur?seeds(initial):[];
    if(recur&&seed.length<lag)throw Error("递推式需要先给出至少 "+lag+" 项，请补全初始项。");
    const terms=[],sums=[],products=[];
    let sum=ZERO,product=ONE,carry=0;
    for(let k=1;k<=n;k++){
      try{
        const x=k<=seed.length?seed[k-1]:evaluate(expr.tree,{n:new Q(k-shift)},index=>{
          if(!Number.isInteger(index)||index<1)throw Error("下标 "+index+" 不是正整数，请补充初始项或检查下标。");
          if(index>=k)throw Error("a("+k+") 只能引用已经得到的项，不能引用 a("+index+")。");
          return terms[index-1];
        });
        if(typeof x==="number"&&!Number.isFinite(x))throw Error("该项不在可计算范围内。");
        terms.push(x);
        if(sum!==null){
          try{
            if(typeof sum!=="number"&&typeof x!=="number")sum=binary("+",sum,x);
            else{
              const y=val(x)-carry,prior=val(sum);
              sum=prior+y;carry=(sum-prior)-y;
              if(!Number.isFinite(sum))sum=null;
            }
          }catch(_){sum=null;}
        }
        sums.push(sum);
        product=timesProduct(product,x);
        products.push(product);
      }catch(err){throw Error("第 "+k+" 项计算失败。"+err.message);}
    }
    return {mode,n,seed,shift,rhs,terms,sums,products};
  }
  function record(r,k){
    const i=k-1;
    let product=prodText(r.products[i]);
    if(product.startsWith("≈")&&r.mode!=="recurrence"&&/^n(?:\^[1-9]\d?)?$/.test(r.rhs)){
      const power=r.rhs.slice(2);
      product=(!power||power==="1"?k+"!":"("+k+"!)^"+power)+" "+product;
    }
    return [display(r.terms[i],55),r.sums[i]===null?"超出数值范围":display(r.sums[i],55),product];
  }
  const examples=[
    {name:"等差数列",mode:"explicit",formula:"3n - 1",n:10},
    {name:"等比数列",mode:"explicit",formula:"2 * (1/2)^(n-1)",n:8},
    {name:"平方和",mode:"explicit",formula:"n²",n:10},
    {name:"交错数列",mode:"explicit",formula:"(-1)^(n-1) / n",n:12},
    {name:"斐波那契",mode:"recurrence",formula:"a(n-1) + a(n-2)",initial:"1, 1",n:12},
    {name:"一阶递推",mode:"recurrence",formula:"2a(n-1) + 1",initial:"1",n:8}
  ];
  function random(mode,rng=Math.random){
    const int=(a,b)=>a+Math.floor(rng()*(b-a+1));
    const a=int(1,8),d=int(2,6),n=int(6,14);
    const formulas=mode==="recurrence"?
      [["a(n-1) + "+d,String(a)],["2a(n-1) - 1",String(a+1)],["a(n-1) + a(n-2)",a+", "+d],["a(n-1) + "+d+"n",String(a)],["(a(n-1) + "+(a+d)+") / 2",String(a)]]:
      [[a+" + "+d+"(n-1)"],[a+" * "+int(2,4)+"^(n-1)"],[d+"n² + "+a],["(-1)^n * "+a+" / (n+"+d+")"],["("+a+"n+1) / (n+"+d+")"]];
    const [formula,initial]=formulas[int(0,formulas.length-1)];
    return {mode,formula,initial:initial||"",n};
  }
  return {compute,revive,scaleData,record,examples,random,chartValue,prodText,maxN};
})();
