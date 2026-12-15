/* 实根隔离使用有理数的多项式余式序列。无重因子后再按区间分离，偶重根也能找到。 */
const AlgebraRoots=(()=>{
  "use strict";
  const {Q,Exact,ZERO,ONE,abs,sqrtQ,gcd,display,fmt,val}=StudyMath;
  const num=x=>typeof x==="number"?x:x.number();
  const isZero=x=>typeof x==="number"?x===0:x.zero;
  const exact=x=>typeof x!=="number";
  const text=x=>x instanceof Q||x instanceof Exact||typeof x==="number"?display(x):x.label();
  // 供“应用到图形”使用的精确输入串。数值滑条另存浮点读数。
  function source(x){
    if(x instanceof Q||x instanceof Exact)return StudyMath.asInput(x);
    if(x instanceof Surd)return "("+x.a+")+("+x.b+")*sqrt("+x.d+")";
    if(x instanceof Nested){
      const [a,b,d]=[x.a,x.b,x.field.d].map(source);
      const expr="("+a+")+("+b+")*sqrt("+d+")";
      if(a&&b&&d&&expr.length<=320)return expr;
    }
    return "";
  }
  const two=new Q(2);
  let remaining=0;
  function reset(){remaining=1500000;fields.clear();usedFields.clear();}
  function tick(n=1){
    remaining-=n;
    if(remaining<0)throw Error("消元或分离实根的计算量过大。请先消去部分未知数，或降低多项式次数。");
  }
  class Surd{
    constructor(a,b,d){this.a=a;this.b=b;this.d=d;}
    get zero(){return this.b.zero&&this.a.zero;}
    neg(){return new Surd(this.a.neg(),this.b.neg(),this.d);}
    number(){
      const a=this.a.number(),b=this.b.number()*Math.sqrt(Number(this.d));
      if(a*b<0)return this.a.mul(this.a).sub(this.b.mul(this.b).mul(new Q(this.d))).number()/(a-b);
      return a+b;
    }
    label(){
      if(this.a.d>10000n||this.b.d>10000n)return display(this.number());
      const lead=this.a.zero?(this.b.sign<0?"−":""):display(this.a)+(this.b.sign<0?" − ":" + ");
      const r=(abs(this.b.n)===1n?"":String(abs(this.b.n)))+"√"+this.d;
      if(!this.a.zero&&this.a.d===this.b.d&&this.b.d!==1n){
        return "("+display(new Q(this.a.n))+(this.b.sign<0?" − ":" + ")+r+")/"+this.b.d;
      }
      return lead+r+(this.b.d===1n?"":"/"+this.b.d);
    }
  }
  // θ 是有理系数多项式在隔离区间内唯一的实根。回代使用 Q[θ]，
  // 乘法结果对定义多项式取余，故坐标与代入检验都不依赖屏幕上的小数。
  const fields=new Map(),usedFields=new Set();
  const subscript=n=>String(n).replace(/\d/g,d=>"₀₁₂₃₄₅₆₇₈₉"[d]);
  const superscript=n=>String(n).replace(/\d/g,d=>"⁰¹²³⁴⁵⁶⁷⁸⁹"[d]);
  function integerText(c,symbol){
    let s="";
    for(let i=c.length-1;i>=0;i--){
      const a=c[i];if(!a)continue;
      s+=(a<0n?s?" − ":"−":s?" + ":"")+(i&&abs(a)===1n?"":String(abs(a)))+
        (i===0?"":symbol+(i===1?"":superscript(i)));
    }
    return s||"0";
  }
  function qSum(p,q,subtract=false){
    return trim(Array.from({length:Math.max(p.length,q.length)},(_,i)=>{
      const x=p[i]||ZERO,y=q[i]||ZERO;return subtract?x.sub(y):x.add(y);
    }));
  }
  function qMul(p,q){
    if(!p.length||!q.length)return [];
    tick(p.length*q.length);
    const r=Array(p.length+q.length-1).fill(ZERO);
    for(let i=0;i<p.length;i++)if(!p[i].zero)
      for(let j=0;j<q.length;j++)if(!q[j].zero)r[i+j]=r[i+j].add(p[i].mul(q[j]));
    return trim(r);
  }
  function residue(field,p){
    let r=trim(p);
    if(r.length>=field.poly.length)r=divide(r,field.poly)[1];
    if(r.length<=1)return r[0]||ZERO;
    return new Element(field,r);
  }
  class Element{
    constructor(field,coef){this.field=field;this.coef=coef;}
    get zero(){
      if(!this.coef.length)return true;
      if(this.zeroTest!==undefined)return this.zeroTest;
      const g=pgcd(this.field.poly,this.coef);
      if(g.length<=1)return this.zeroTest=false;
      const v=sturm(g);
      return this.zeroTest=v(this.field.l)>v(this.field.r);
    }
    neg(){return new Element(this.field,this.coef.map(q=>q.neg()));}
    number(){
      const x=this.field.x;
      return this.coef.reduceRight((v,q)=>x*v+q.number(),0);
    }
    inverse(){
      let a=this.field.poly,b=this.coef,u=[],v=[ONE];
      while(b.length){
        const [q,r]=divide(a,b);
        [a,b]=[b,r];[u,v]=[v,qSum(u,qMul(q,v),true)];
      }
      if(a.length!==1)return 1/this.number();
      return residue(this.field,u.map(q=>q.div(a[0])));
    }
    label(){
      const f=this.field,c=this.coef;
      if(c.length===2&&c[0].zero&&c[1].eq(ONE)&&f.inline)return f.inline;
      let d=1n;
      for(const q of c)d=d/gcd(d,q.d)*q.d;
      if(d>10000n)return display(this.number());
      usedFields.add(f);
      const t=integerText(c.map(q=>q.n*(d/q.d)),f.symbol);
      return d===1n?t:"("+t+")/"+d;
    }
  }
  function combine(x,y,times){
    const f=x instanceof Element?x.field:y.field;
    const parts=v=>v instanceof Q?[v]:v instanceof Element&&v.field===f?v.coef:null;
    const a=parts(x),b=parts(y);
    if(!a||!b)return times?num(x)*num(y):num(x)+num(y);
    return residue(f,times?qMul(a,b):qSum(a,b));
  }
  function decimal(n,k){
    const s=String(abs(n)).padStart(k+1,"0");
    return (n<0n?"−":"")+(k?s.slice(0,-k)+"."+s.slice(-k):s);
  }
  function interval(p,t){
    const v=sturm(p),c=integers(p);
    for(let k=0,d=1n;k<150;k++,d*=10n){
      const a=t.m.n*d;
      const i=a/t.m.d-(a<0n&&a%t.m.d!==0n?1n:0n),lo=new Q(i,d),hi=new Q(i+1n,d);
      if(signAt(c,lo)&&signAt(c,hi)&&v(lo)-v(hi)===1&&lo.sub(t.l).sign<=0&&hi.sub(t.r).sign>=0)
        return "("+decimal(i,k)+", "+decimal(i+1n,k)+")";
    }
    return null;
  }
  // 用有理数配方。三次取实立方根或三角形式，四次由预解三次式分成两个二次因子。
  // 根的身份由余式序列确定，根式只在各分支的顺序能明确对应隔离区间时展示。
  function radicals(poly,entries){
    const n=poly.length-1;
    if(!entries.length)return null;
    const q=x=>new Q(x),m=(x,k)=>x.mul(q(k)),d=(x,k)=>x.div(q(k));
    const show=x=>{
      if(x.d>10000n||x.toString().length>82)throw Error("常数过长");
      return x.toString().replace(/^-/,"−");
    };
    const plus=x=>x.zero?"":(x.sign<0?" − ":" + ")+show(x.abs());
    const root=x=>{
      const a=sqrtQ(x);
      return a?show(a):"√("+show(x)+")";
    };
    const cbrt=x=>"∛("+x+")";
    const wrap=(x,h,k)=>k===1&&!h?"("+x+")":"("+x+plus(q(h))+")"+(k===1?"":"/"+k);
    if(poly.slice(1,-1).every(x=>x.zero)){
      const v=poly[0].abs();
      const s=[null,null,"√","∛","∜"][n]||superscript(n)+"√";
      const body=s+(v.d===1n?show(v):"("+show(v)+")");
      return {labels:entries.map(t=>(t.m.sign<0?"−":"")+body)};
    }
    if(n!==3&&n!==4)return null;
    // x=(z+h)/k，消去次高项并尽量将其余系数化为整数。
    const offset=d(poly[n-1].neg(),n);
    const shifted=Array(n+1).fill(ZERO);
    for(let i=0;i<=n;i++){
      let bin=1;
      for(let j=0;j<=i;j++){
        shifted[j]=shifted[j].add(m(poly[i],bin).mul(offset.pow(i-j)));
        bin=bin*(i-j)/(j+1);
      }
    }
    const step=Number(offset.d);
    let k=step;
    if(!Number.isSafeInteger(k)||k>10000)return null;
    for(;k<=10000;k+=step)if(shifted.every((x,j)=>BigInt(k)**BigInt(n-j)%x.d===0n))break;
    if(k>10000)return null;
    const h=Number(m(offset,k).n);
    if(!Number.isSafeInteger(h))return null;
    const a=shifted.map((x,j)=>x.mul(q(k).pow(n-j)));
    function depressed(p,r){
      // Z³ + pZ + r = 0
      const half=d(r.neg(),2),third=d(p,3),disc=half.pow(2).add(third.pow(3));
      const v=half.number(),w=third.number();
      if(disc.sign>=0){
        if(p.zero)return [{value:Math.cbrt(2*v),label:cbrt(show(r.neg()))}];
        if(disc.zero){
          const u=Math.cbrt(v);
          return [{value:2*u,label:"2"+cbrt(show(half))},{value:-u,label:"−"+cbrt(show(half))}].sort((x,y)=>y.value-x.value);
        }
        const u=Math.cbrt(v+Math.sign(v||1)*Math.sqrt(disc.number()));
        const value=u-w/u,perfect=sqrtQ(disc);
        const left=perfect?show(half.add(perfect)):show(half)+" + "+root(disc);
        const right=perfect?show(half.sub(perfect)):show(half)+" − "+root(disc);
        return [{value,label:cbrt(left)+" + "+cbrt(right)}];
      }
      const t=third.neg(),amp=root(m(t,4)),den=sqrtQ(t.pow(3));
      const ratio=den?show(half.div(den)):show(half)+" / "+root(t.pow(3));
      const angle=Math.acos(Math.max(-1,Math.min(1,v/(-w)**1.5)));
      return [0,1,2].map(j=>({value:2*Math.sqrt(-w)*Math.cos((angle+2*j*Math.PI)/3),
        label:amp+" cos((arccos("+ratio+")"+(j?" + "+(2*j)+"π":"")+")/3)"})).sort((x,y)=>y.value-x.value);
    }
    let forms=[],common="";
    if(n===3){
      forms=depressed(a[1],a[0]).map(({value,label})=>({value:(value+h)/k,label:!h&&k===1?label:wrap(label,h,k)}));
    }else{
      const [C,B,A]=a; // z⁴ + Az² + Bz + C
      if(B.zero){
        const H=d(A.neg(),2),D=H.pow(2).sub(C);
        if(D.sign<=0)return null;
        for(const sign of [-1,1]){
          const square=H.number()+sign*Math.sqrt(D.number());
          if(!(square>0))continue;
          const inner=show(H)+(sign<0?" − ":" + ")+root(D);
          for(const side of [-1,1]){
            const label=(side<0?"−":"")+"√("+inner+")";
            forms.push({value:(side*Math.sqrt(square)+h)/k,label:!h&&k===1?label:wrap(label,h,k)});
          }
        }
      }else{
        // 设 u² 为 W³ + 2AW² + (A²−4C)W − B² 的最大实根。
        const b=m(A,2),c=A.pow(2).sub(m(C,4)),shift=d(b.neg(),3);
        const p=c.sub(d(b.pow(2),3)),r=d(m(b.pow(3),2),27).add(shift.mul(c)).sub(B.pow(2));
        const largest=depressed(p,r)[0];
        const W=largest.value+shift.number(),u=Math.sqrt(W);
        if(!Number.isFinite(u)||!u||2*k>10000)return null;
        const ref=fields.size?"u"+subscript(fields.size+1):"u";
        common=ref+" = √("+largest.label+plus(shift)+")";
        for(const sign of [-1,1]){
          const delta=-2*A.number()-W-2*sign*B.number()/u;
          if(!(delta>0))continue;
          const t=m(B,-2*sign);
          const rad=show(m(A,-2))+" − "+ref+"²"+plus(t)+" / "+ref;
          const first=(sign<0?"−":"")+ref;
          for(const side of [-1,1]){
            const label=wrap(first+(side<0?" − ":" + ")+"√("+rad+")",2*h,2*k);
            forms.push({value:((sign*u+side*Math.sqrt(delta))/2+h)/k,label});
          }
        }
      }
    }
    if(forms.length!==entries.length)return null;
    forms.sort((a,b)=>a.value-b.value);
    for(let i=0;i<forms.length;i++){
      const val=forms[i].value,reference=entries[i].m.number();
      if(!Number.isFinite(val)||Math.abs(val-reference)>1e-9*Math.max(1,Math.abs(reference)))return null;
      if(i&&val-forms[i-1].value<1e-8*Math.max(1,Math.abs(val)))return null;
    }
    return {common,labels:forms.map(row=>row.label)};
  }
  function algebraic(p,entries){
    const ints=integers(p),polyText=integerText(ints,"T");
    let forms;
    try{forms=radicals(p,entries);}catch(_){forms=null;}
    const shared=forms?.common||"";
    return entries.map((t,i)=>{
      const id=polyText+"#"+i;
      if(!fields.has(id)){
        const symbol="α"+subscript(fields.size+1);
        const expression=forms?.labels?.[i]||"";
        const box=interval(p,t);
        const line=box?symbol+" 是区间 "+box+" 内唯一的实根":symbol+" 是从小到大第 "+(i+1)+" 个不同实根";
        fields.set(id,{poly:p,symbol,polyText,common:shared,line,expression,
          inline:!shared&&expression.length<=52?expression:"",x:t.m.number(),l:t.l,r:t.r});
      }
      return new Element(fields.get(id),[ZERO,ONE]);
    });
  }
  function definitions(){
    const groups=new Map();
    for(const f of usedFields){
      if(!groups.has(f.polyText))groups.set(f.polyText,[]);
      groups.get(f.polyText).push(f);
    }
    const lines=[];
    for(const [poly,rows] of groups){
      const body=[poly+" = 0",...rows.map(f=>f.line+"。")];
      if(rows[0].common)body.push(rows[0].common);
      for(const f of rows)if(f.expression)body.push(f.symbol+" = "+f.expression);
      lines.push(body.join("\n"));
    }
    return lines;
  }
  // 有些交点需在已求得的无理数上再开平方。以 a+b√D 保留上一层的精确系数，
  // 乘法用 (√D)²=D 化简，除法乘共轭。不同分支的元素不混在一起。
  class Nested{
    constructor(a,b,field){this.a=a;this.b=b;this.field=field;}
    neg(){return new Nested(neg(this.a),neg(this.b),this.field);}
    norm(){return sub(mul(this.a,this.a),mul(mul(this.b,this.b),this.field.d));}
    get zero(){
      if(isZero(this.b))return isZero(this.a);
      if(isZero(this.a)||Math.sign(num(this.a))===Math.sign(num(this.b)))return false;
      const n=this.norm();
      return exact(n)&&isZero(n);
    }
    number(){
      const a=num(this.a),b=num(this.b)*Math.sqrt(num(this.field.d));
      return a*b<0?num(this.norm())/(a-b):a+b;
    }
    inverse(){
      const n=this.norm();
      if(!exact(n)||isZero(n))return 1/this.number();
      return nested(div(this.a,n),div(neg(this.b),n),this.field);
    }
    label(){
      const a=text(this.a),b=text(this.b),d=text(this.field.d);
      if([a,b,d].some(s=>s.includes("≈")))return display(this.number());
      const root="√("+d+")",sign=b.startsWith("−")?"−":"+",factor=b.replace(/^−/,"");
      if(factor==="1")return (isZero(this.a)?sign==="−"?"−":"":a+" "+sign+" ")+root;
      return (isZero(this.a)?"":a+" + ")+"("+b+")"+root;
    }
  }
  function nested(a,b,f){
    if(!exact(a)||!exact(b))return num(a)+num(b)*Math.sqrt(num(f.d));
    return isZero(b)?a:new Nested(a,b,f);
  }
  function compose(x,y,times){
    tick();
    if(!(x instanceof Nested)||y instanceof Nested&&y.field.depth>x.field.depth)[x,y]=[y,x];
    const f=x.field;
    if(y instanceof Nested&&y.field===f){
      return times?nested(add(mul(x.a,y.a),mul(mul(x.b,y.b),f.d)),add(mul(x.a,y.b),mul(x.b,y.a)),f):
        nested(add(x.a,y.a),add(x.b,y.b),f);
    }
    if(y instanceof Nested&&y.field.depth===f.depth)return times?num(x)*num(y):num(x)+num(y);
    return times?nested(mul(x.a,y),mul(x.b,y),f):nested(add(x.a,y),x.b,f);
  }
  function backQuadratic([c,b,a]){
    const h=div(neg(b),mul(two,a)),d=sub(mul(h,h),div(c,a));
    if(!exact(d)||!exact(h))return numericRoots([c,b,a]);
    if(isZero(d))return [h];
    const v=num(d);
    if(!Number.isFinite(v)||v===0)throw Error("回代时判别式过于接近零或超出范围，请先简化方程。");
    if(v<0)return [];
    if(d instanceof Exact||h instanceof Exact){
      const root=StudyMath.exactFn("sqrt",d);
      if(root!=null)return [sub(h,root),add(h,root)];
    }
    if(d instanceof Q){
      const root=surd(d);
      if(h instanceof Q||h instanceof Surd&&root instanceof Surd&&h.d===root.d||root instanceof Q)
        return [sub(h,root),add(h,root)];
    }
    const depth=x=>x instanceof Nested?x.field.depth:0;
    const f={d,depth:1+Math.max(depth(d),depth(h))};
    return [nested(h,ONE.neg(),f),nested(h,ONE,f)];
  }
  // 同时出现单个二次根式与常数的根式和时，用同一种表示继续运算。
  function expression(x){
    if(!(x instanceof Surd))return x;
    return StudyMath.binary("+",x.a,new Exact([{q:x.b,r:x.d,p:0,k:0}]));
  }
  function add(x,y){
    if(x instanceof Nested||y instanceof Nested)return compose(x,y,false);
    if(x instanceof Element||y instanceof Element)return combine(x,y,false);
    if(x instanceof Q&&y instanceof Q)return x.add(y);
    if(x instanceof Exact||y instanceof Exact)return StudyMath.binary("+",expression(x),expression(y));
    if(exact(x)&&exact(y)){
      if(x instanceof Q)return new Surd(y.a.add(x),y.b,y.d);
      if(y instanceof Q)return new Surd(x.a.add(y),x.b,x.d);
      if(x.d===y.d){
        const a=x.a.add(y.a),b=x.b.add(y.b);
        return b.zero?a:new Surd(a,b,x.d);
      }
    }
    return num(x)+num(y);
  }
  const neg=x=>exact(x)?x.neg():-x;
  const sub=(x,y)=>add(x,neg(y));
  function mul(x,y){
    if(x instanceof Nested||y instanceof Nested)return compose(x,y,true);
    if(x instanceof Element||y instanceof Element)return combine(x,y,true);
    if(x instanceof Q&&y instanceof Q)return x.mul(y);
    if(x instanceof Exact||y instanceof Exact)return StudyMath.binary("*",expression(x),expression(y));
    if(exact(x)&&exact(y)){
      if(isZero(x)||isZero(y))return ZERO;
      if(x instanceof Q)return new Surd(y.a.mul(x),y.b.mul(x),y.d);
      if(y instanceof Q)return new Surd(x.a.mul(y),x.b.mul(y),x.d);
      if(x.d===y.d){
        const a=x.a.mul(y.a).add(x.b.mul(y.b).mul(new Q(x.d))),b=x.a.mul(y.b).add(y.a.mul(x.b));
        return b.zero?a:new Surd(a,b,x.d);
      }
    }
    return num(x)*num(y);
  }
  function div(x,y){
    if(isZero(y))throw Error("回代时遇到零分母。");
    if(y instanceof Element||y instanceof Nested)return mul(x,y.inverse());
    if(y instanceof Q)return mul(x,ONE.div(y));
    if(y instanceof Exact)return mul(x,StudyMath.binary("/",ONE,y));
    if(y instanceof Surd){
      const den=y.a.mul(y.a).sub(y.b.mul(y.b).mul(new Q(y.d)));
      return mul(x,new Surd(y.a.div(den),y.b.neg().div(den),y.d));
    }
    return num(x)/num(y);
  }
  function pow(x,e){
    if(x instanceof Q)return x.pow(e);
    if(typeof x==="number")return x**e;
    let y=ONE;
    while(e){if(e%2)y=mul(y,x);e=Math.floor(e/2);if(e)x=mul(x,x);}
    return y;
  }
  function surd(q){
    const exactRoot=sqrtQ(q);
    if(exactRoot)return exactRoot;
    let inside=q.n*q.d,outside=1n;
    if(inside.toString().length>85)return Math.sqrt(q.number());
    for(let i=2n;i*i<=inside&&i<=10000n;i++){
      while(inside%(i*i)===0n){inside/=i*i;outside*=i;}
    }
    return new Surd(ZERO,new Q(outside,q.d),inside);
  }
  const trim=p=>{while(p.length&&isZero(p.at(-1)))p.pop();return p;};
  const monic=p=>!p.length?[]:p.map(x=>x.div(p.at(-1)));
  function divide(p,q){
    if(!q.length)throw Error("不能除以零多项式。");
    const r=p.slice(),s=Array(Math.max(0,p.length-q.length+1)).fill(ZERO);
    while(r.length>=q.length){
      tick(q.length);
      const offset=r.length-q.length,c=r.at(-1).div(q.at(-1));
      s[offset]=c;
      for(let j=0;j<q.length;j++)r[j+offset]=r[j+offset].sub(q[j].mul(c));
      trim(r);
    }
    return [s,r];
  }
  const derivative=p=>p.slice(1).map((c,i)=>c.mul(new Q(i+1)));
  function pgcd(p,q){
    while(q.length){const r=divide(p,q)[1];p=q;q=monic(r);}
    return monic(p);
  }
  function squareFree(p){
    let g=pgcd(p,derivative(p)),w=divide(p,g)[0],out=[];
    for(let mult=1;w.length>1;mult++){
      const y=pgcd(w,g),z=divide(w,y)[0];
      if(z.length>1)out.push({p:monic(z),mult});
      w=y;g=divide(g,y)[0];
    }
    return out;
  }
  function integers(p){
    let l=1n;
    for(const x of p)l=l/gcd(l,x.d)*x.d;
    if(l.toString(2).length>12000)throw Error("系数的公分母过大，请先约分。");
    return p.map(x=>x.n*(l/x.d));
  }
  function signAt(p,x){
    let y=p.at(-1),d=x.d;
    for(let i=p.length-2;i>=0;i--){y=y*x.n+p[i]*d;d*=x.d;}
    return y>0n?1:y<0n?-1:0;
  }
  function sturm(p){
    let a=p,b=derivative(p);
    const chain=[integers(a),integers(b)];
    while(b.length>1){
      const r=divide(a,b)[1];if(!r.length)break;
      const f=r.at(-1).abs().neg();
      a=b;b=r.map(v=>v.div(f));chain.push(integers(b));
    }
    return x=>{
      tick(chain.length*chain.length/2);
      let prior=0,n=0;
      for(const c of chain){const s=signAt(c,x);if(!s)continue;if(prior*s<0)n++;prior=s;}
      return n;
    };
  }
  function rationalCandidate(c,x){
    // 连分数只提出候选，必须用原整数多项式精确验证。
    let u=abs(x.n),v=x.d,h0=0n,h1=1n,k0=1n,k1=0n;
    while(v){
      const t=u/v,h=t*h1+h0,k=t*k1+k0;
      if(k>1000000000n)break;
      const q=new Q(x.n<0n?-h:h,k);
      if(signAt(c,q)===0)return q;
      [u,v]=[v,u%v];[h0,h1]=[h1,h];[k0,k1]=[k1,k];
    }
    return null;
  }
  function isolate(p){
    const c=integers(p),variations=sturm(p);
    const denom=abs(c.at(-1)),bound=new Q(c.slice(0,-1).reduce((m,v)=>abs(v)>m?abs(v):m,0n)/denom+2n);
    const lo=bound.neg(),hi=bound;
    const stack=[[lo,hi,variations(lo),variations(hi),0]],result=[];
    while(stack.length){
      const [l,r,left,right,depth]=stack.pop(),count=left-right;
      if(count<1)continue;
      if(depth>450)throw Error("存在过于接近或尺度极大的根，请缩小系数范围后再试。");
      if(count===1&&signAt(c,r)===0){result.push(r);continue;}
      const m=l.add(r).div(two);
      if(count===1&&depth>62&&abs(r.n*l.d-l.n*r.d)*(1n<<54n)<abs(m.n)*r.d*l.d/m.d){
        const candidate=rationalCandidate(c,m);
        if(candidate&&candidate.sub(l).sign>0&&candidate.sub(r).sign<=0)result.push(candidate);
        else result.push({l,r,m});
        continue;
      }
      const v=variations(m);
      if(v>right)stack.push([m,r,v,right,depth+1]);
      if(left>v)stack.push([l,m,left,v,depth+1]);
    }
    return result;
  }
  function quadratic(p,imaginary){
    const [c,b,a]=p,h=b.neg().div(two.mul(a)),d=h.mul(h).sub(c.div(a));
    if(d.sign<0){
      if(imaginary){
        const m=surd(d.neg());
        imaginary.push({re:h,im:neg(m)},{re:h,im:m});
      }
      return [];
    }
    const root=surd(d);
    if(d.zero)return [h];
    if(typeof root==="number"){
      const mid=h.number(),x=mid+(mid<0?-root:root);
      return [x,c.div(a).number()/x].sort((u,v)=>u-v);
    }
    return [sub(h,root),add(h,root)];
  }
  function positiveRoot(v){
    if(v instanceof Q)return surd(v);
    if(typeof v==="number")return Math.sqrt(v);
    if(v instanceof Surd||v instanceof Exact){
      const simplified=StudyMath.exactFn("sqrt",expression(v));
      if(simplified!=null)return simplified;
    }
    const f={d:v,depth:1+(v instanceof Nested?v.field.depth:0)};
    return nested(ZERO,ONE,f);
  }
  function distinct(p,imaginary){
    if(p.length<=1)return [];
    if(p.length===2)return [p[0].neg().div(p[1])];
    if(p.length===3)return quadratic(p,imaginary);
    if(p.length===5&&p[1].zero&&p[3].zero){
      // 先解 z=x²。若 z 为非实数，共轭对的平方根可由实部和模分别求出。
      const values=quadratic([p[0],p[2],p[4]]);
      if(!values.length){
        if(imaginary){
          const h=p[2].neg().div(two.mul(p[4])),radius=surd(p[0].div(p[4]));
          const a=positiveRoot(div(add(radius,h),two)),b=positiveRoot(div(sub(radius,h),two));
          if(num(a)>0&&num(b)>0)for(const re of [neg(a),a])imaginary.push({re,im:neg(b)},{re,im:b});
        }
        return [];
      }
      if(values.every(v=>exact(v)&&Number.isFinite(num(v))&&(num(v)!==0||isZero(v)))){
        const roots=[];
        for(const v of values){
          if(isZero(v)){roots.push(ZERO);continue;}
          const negative=num(v)<0,r=positiveRoot(negative?neg(v):v);
          if(negative){if(imaginary)imaginary.push({re:ZERO,im:neg(r)},{re:ZERO,im:r});}
          else roots.push(neg(r),r);
        }
        return roots;
      }
    }
    const isolated=isolate(p),rational=isolated.filter(x=>x instanceof Q);
    for(const q of rational)p=divide(p,[q.neg(),ONE])[0];
    if(p.length<=3||rational.length)return rational.concat(distinct(p,imaginary));
    const roots=algebraic(p,isolated);
    if(imaginary&&p.length===4&&roots.length===1){
      // 三次方程有一个实根 α 时，用 (x−α) 约去一次因子，再解二次式。
      const a=add(p[2],roots[0]),b=add(p[1],mul(a,roots[0]));
      const re=div(neg(a),two),d=sub(b,mul(re,re));
      if(num(d)>0){
        const im=positiveRoot(d);
        imaginary.push({re,im:neg(im)},{re,im});
      }
    }
    return roots;
  }
  function roots(poly,complex=false){
    const p=trim(poly.slice()),real=[],imag=[];
    if(p.length<2)return {real,imag};
    for(const {p:factor,mult} of squareFree(monic(p))){
      const extra=[];
      const list=distinct(factor,complex?extra:null);
      for(const x of list)real.push({x,mult});
      if(complex){
        if(extra.length+list.length<factor.length-1){
          // 以同一个无重因子为单位回退，避免重复列出已单独求得的共轭对。
          const additional=nonreal(factor,factor.length-1-list.length);
          if(additional.length>extra.length)extra.splice(0,extra.length,...additional);
        }
        for(const pair of extra)imag.push({...pair,mult});
      }
    }
    real.sort((a,b)=>num(a.x)-num(b.x));
    return {real,imag};
  }
  // 非实根仅作补充。对无重因子的多项式同时迭代，核对数量、共轭配对、分离度和残差。
  function nonreal(p,expected){
    if(expected<2||expected%2)return [];
    const n=p.length-1;
    const coefficients=p.map(q=>q.number());
    let radius=Math.max(...coefficients.slice(0,n).map((c,i)=>Math.abs(c)**(1/(n-i))));
    if(!Number.isFinite(radius)||!radius)return [];
    const c=coefficients.map((a,i)=>a/radius**(n-i));
    if(c.some(v=>!Number.isFinite(v)))return [];
    const h=Math.hypot;
    function calc(x,y){
      let u=c[n],v=0,rx=0,ry=0,norm=1;
      for(let k=n-1;k>=0;k--){
        [rx,ry]=[rx*x-ry*y+u,rx*y+ry*x+v];
        [u,v]=[u*x-v*y+c[k],u*y+v*x];
        norm=norm*h(x,y)+Math.abs(c[k]);
      }
      return {u,v,rx,ry,norm};
    }
    const z=Array.from({length:n},(_,i)=>{
      const theta=2*Math.PI*(i+.317)/n;
      return [1.2*Math.cos(theta),1.2*Math.sin(theta)];
    });
    let done=false;
    for(let round=0;round<150&&!done;round++){
      tick(n*n);
      done=true;
      for(let j=0;j<n;j++){
        const [x,y]=z[j],{u,v,rx,ry}=calc(x,y);
        let sr=0,si=0;
        for(let k=0;k<n;k++)if(j!==k){
          const a=x-z[k][0],b=y-z[k][1],d=a*a+b*b;
          if(!d)return [];
          sr+=a/d;si-=b/d;
        }
        const a=rx-u*sr+v*si,b=ry-u*si-v*sr,d=a*a+b*b;
        if(!d||!Number.isFinite(d))return [];
        const dx=(u*a+v*b)/d,dy=(v*a-u*b)/d;
        z[j]=[x-dx,y-dy];
        if(h(dx,dy)>2e-14*Math.max(1,h(x,y)))done=false;
      }
    }
    if(!done)return [];
    const out=[];
    for(const [i,[x,y]] of z.entries()){
      const r=calc(x,y);
      if(h(r.u,r.v)>1e-10*r.norm||!Number.isFinite(r.norm))return [];
      if(z.some(([a,b],j)=>i!==j&&h(x-a,y-b)<1e-9*Math.max(1,h(x,y))))return [];
      if(y>1e-11){
        const pair=z.find(([a,b])=>b<0&&h(a-x,b+y)<1e-9*h(x,y));
        if(!pair)return [];
        const re=radius*((x+pair[0])/2),im=radius*((y-pair[1])/2);
        if(!Number.isFinite(re)||!Number.isFinite(im))return [];
        out.push({re,im:-im},{re,im});
      }
    }
    return out.length===expected?out.sort((a,b)=>a.re-b.re||a.im-b.im):[];
  }
  // 已代入其他无理根时，按导数的实根分段。所有候选都要重新代回原方程组。
  function numericRoots(raw){
    const a=raw.map(num);
    if(!a.every(Number.isFinite))throw Error("回代结果过大，请缩小系数范围。");
    const max=Math.max(...a.map(Math.abs));
    if(!max||a.length<2)return [];
    const c=a.map(x=>x/max);
    while(c.length&&c.at(-1)===0)c.pop();
    if(c.length<2)return [];
    if(c.length===2)return [-c[0]/c[1]];
    const b=1+Math.max(...c.slice(0,-1).map(x=>Math.abs(x/c.at(-1))));
    if(!Number.isFinite(b)||b>1e38)throw Error("实根跨度太大，请缩小系数范围。");
    const cuts=[-b,...numericRoots(c.slice(1).map((v,i)=>v*(i+1))).filter(x=>x>-b&&x<b),b];
    const result=[];
    function at(x,scale=false){
      tick();
      let y=0;
      for(let i=c.length-1;i>=0;i--)y=scale?y*Math.abs(x)+Math.abs(c[i]):y*x+c[i];
      if(!Number.isFinite(y))throw Error("求根范围过大，请缩小系数。");
      return y;
    }
    const tiny=x=>Math.abs(at(x))<=Number.EPSILON*16*c.length*at(x,true);
    for(let i=0;i<cuts.length;i++){
      let lo=cuts[i],hi=cuts[i+1];
      if(tiny(lo)){result.push(lo);continue;}
      if(hi===undefined||tiny(hi))continue;
      const s=Math.sign(at(lo));
      if(s===Math.sign(at(hi)))continue;
      for(let j=0;j<166;j++){
        const m=(lo+hi)/2,w=at(m);
        if(m===lo||m===hi||w===0){lo=hi=m;break;}
        if(Math.sign(w)===s)lo=m;else hi=m;
      }
      result.push((lo+hi)/2);
    }
    return result;
  }
  return {definitions,source,Element,reset,tick,roots,pgcd,num,isZero,exact,add,neg,mul,div,pow,text,trim,backQuadratic,numericRoots,Surd};
})();
