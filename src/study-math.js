/* 三个工作区共用有理数和白名单表达式树。输入只作为数学记号处理。 */
const StudyMath=(()=>{
  "use strict";
  const abs=x=>x<0n?-x:x;
  function gcd(x,y){x=abs(x);y=abs(y);while(y){const t=x%y;x=y;y=t;}return x;}
  // 长递推常见大整数和二进分数。分母含奇因子时限制更紧，避免级数通分膨胀。
  const max=1n<<4096n,maxDyadic=1n<<16384n;
  const dyadic=d=>(d&(d-1n))===0n;
  class Capacity extends Error{}
  class Q{
    constructor(n,d=1n){
      n=BigInt(n);d=BigInt(d);
      if(!d)throw Error("分母不能为零。");
      if(d<0n){n=-n;d=-d;}
      const g=d===1n?1n:gcd(n,d);
      this.n=n/g;this.d=d/g;
      if((abs(this.n)>=max||this.d>=max)&&(!dyadic(this.d)||abs(this.n)>=maxDyadic||this.d>=maxDyadic))throw new Capacity("中间数值过大，请减小系数或次数。");
    }
    static read(token){
      const [m,e="0"]=String(token).toLowerCase().split("e");
      const [a,b=""]=m.split(".");
      const shift=Number(e)-b.length;
      if(!Number.isInteger(shift)||Math.abs(shift)>1000||m.length>320)throw new Capacity("这个数过长，请缩小数值范围。");
      const n=BigInt((a||"0")+b);
      return shift>=0?new Q(n*10n**BigInt(shift)):new Q(n,10n**BigInt(-shift));
    }
    add(x){return new Q(this.n*x.d+x.n*this.d,this.d*x.d);}
    sub(x){return new Q(this.n*x.d-x.n*this.d,this.d*x.d);}
    mul(x){return new Q(this.n*x.n,this.d*x.d);}
    div(x){return new Q(this.n*x.d,this.d*x.n);}
    neg(){return new Q(-this.n,this.d);}
    abs(){return this.n<0n?this.neg():this;}
    eq(x){return this.n===x.n&&this.d===x.d;}
    get zero(){return this.n===0n;}
    get sign(){return this.n<0n?-1:this.n>0n?1:0;}
    pow(k){
      if(!Number.isSafeInteger(k))throw Error("这里的指数需要是整数。");
      if(!k)return ONE;
      if(k<0)return new Q(this.d,this.n).pow(-k);
      if(this.n===0n||this.eq(ONE))return this;
      if(this.n===-1n&&this.d===1n)return k%2?this:ONE;
      const bits=dyadic(this.d)?16384:4096;
      if(k>bits||Math.max(abs(this.n).toString(2).length-1,this.d.toString(2).length-1)*k>bits)
        throw new Capacity("幂的数值过大。");
      return new Q(this.n**BigInt(k),this.d**BigInt(k));
    }
    number(){
      const n=Number(this.n),d=Number(this.d);
      if(Number.isFinite(n)&&Number.isFinite(d))return n/d;
      const a=abs(this.n).toString(),b=this.d.toString();
      const head=t=>Number(t.slice(0,16))/10**(Math.min(16,t.length)-1);
      const e=a.length-b.length;
      return this.sign*head(a)/head(b)*10**(e>308?e-1:e)*(e>308?10:1);
    }
    toString(){return String(this.n)+(this.d===1n?"":"/"+this.d);}
  }
  const ZERO=new Q(0),ONE=new Q(1);
  function isqrt(n){
    if(n<0n)throw Error("负数没有实平方根。");
    if(n<2n)return n;
    let x=1n<<BigInt(Math.ceil(n.toString(2).length/2));
    for(;;){const y=(x+n/x)>>1n;if(y>=x)return x;x=y;}
  }
  function sqrtQ(q){
    if(q.sign<0)return null;
    const a=isqrt(q.n),b=isqrt(q.d);
    return a*a===q.n&&b*b===q.d?new Q(a,b):null;
  }
  // 有限和 Σ q√r πᵖ eᵏ。只有从原始常数和恒等式确切得到的项才能进入这里。
  // 遇到项数过多、无法化简的函数或原本就是浮点数时，沿用数值运算并标注近似。
  const symbolTerms=16;
  const signedExponent=n=>n===1?"":String(n).replace(/[-\d]/g,s=>s==="-"?"⁻":"⁰¹²³⁴⁵⁶⁷⁸⁹"[s]);
  class Exact{
    constructor(terms){this.terms=terms;}
    number(){
      let x=0;
      for(const {q,r,p,k} of this.terms)x+=q.number()*Math.sqrt(Number(r))*Math.PI**p*Math.E**k;
      return x;
    }
    // compact 会把相消后的零还原为 Q。
    get zero(){return false;}
    get sign(){return Math.sign(this.number());}
    abs(){return this.sign<0?this.neg():this;}
    neg(){return new Exact(this.terms.map(t=>({...t,q:t.q.neg()})));}
    label(limit){
      let text="";
      for(const {q,r,p,k} of this.terms){
        if(q.d>10000n)return null;
        const base=(r===1n?"":"√"+r)+(p?"π"+signedExponent(p):"")+(k?"e"+signedExponent(k):"");
        const coeff=base&&abs(q.n)===1n?"":String(abs(q.n));
        const sign=q.sign<0?text?" − ":"−":text?" + ":"";
        text+=sign+coeff+base+(q.d===1n?"":"/"+q.d);
        if(text.length>limit)return null;
      }
      return text;
    }
  }
  function asInput(x){
    if(x instanceof Q)return x.toString();
    if(!(x instanceof Exact))return "";
    const s=x.terms.map(({q,r,p,k})=>{
      const parts=[];
      if(r!==1n)parts.push("sqrt("+r+")");
      if(p)parts.push(p===1?"pi":"pi^"+p);
      if(k)parts.push("exp("+k+")");
      if(!parts.length||!q.abs().eq(ONE))parts.unshift(q.toString());
      return (parts.length&&q.eq(ONE.neg())&&(r!==1n||p||k)?"-":"")+parts.join("*");
    }).join("+").replaceAll("+-","-");
    return s.length>320?"":s;
  }
  const terms=x=>x instanceof Q?[{q:x,r:1n,p:0,k:0}]:x.terms;
  const PI=new Exact([{q:ONE,r:1n,p:1,k:0}]),E=new Exact([{q:ONE,r:1n,p:0,k:1}]);
  function compact(rows){
    const out=new Map();
    for(const t of rows){
      if(t.q.zero)continue;
      if(abs(t.q.n)>(1n<<500n)||t.q.d>(1n<<500n)||t.r>(1n<<400n)||Math.abs(t.p)>120||Math.abs(t.k)>120)return null;
      const key=t.r+"|"+t.p+"|"+t.k;
      const q=out.has(key)?out.get(key).q.add(t.q):t.q;
      if(q.zero)out.delete(key);else out.set(key,{...t,q});
      if(out.size>symbolTerms)return null;
    }
    if(!out.size)return ZERO;
    const items=[...out.values()];
    if(items.length===1&&items[0].r===1n&&!items[0].p&&!items[0].k)return items[0].q;
    return new Exact(items.sort((a,b)=>a.p-b.p||a.k-b.k||(a.r<b.r?-1:1)));
  }
  function simplifyRoot(q){
    if(!(q instanceof Q)||q.sign<0)return null;
    const perfect=sqrtQ(q);
    if(perfect)return perfect;
    let r=q.n*q.d,f=1n;
    if(r>(1n<<240n))return null;
    for(let k=2n;k*k<=r&&k<=1000n;k++)while(r%(k*k)===0n){r/=k*k;f*=k;}
    const tail=isqrt(r);
    if(tail*tail===r)return new Q(f*tail,q.d);
    return compact([{q:new Q(f,q.d),r,p:0,k:0}]);
  }
  function product(a,b){
    if(a==null||b==null)return null;
    if(a instanceof Q&&b instanceof Q)return a.mul(b);
    const rows=[];
    for(const x of terms(a))for(const y of terms(b)){
      const g=gcd(x.r,y.r);
      rows.push({q:x.q.mul(y.q).mul(new Q(g)),r:x.r/g*(y.r/g),p:x.p+y.p,k:x.k+y.k});
      if(rows.length>64)return null;
    }
    return compact(rows);
  }
  function reciprocal(x,depth=0){
    if(x instanceof Q)return ONE.div(x);
    const [a,...rest]=x.terms;
    if(!rest.length)return compact([{r:a.r,q:ONE.div(a.q.mul(new Q(a.r))),p:-a.p,k:-a.k}]);
    if(depth>=3||rest.length>2||rest.some(b=>a.p!==b.p||a.k!==b.k))return null;
    const conj=compact([a,...rest.map(t=>({...t,q:t.q.neg()}))]);
    const norm=product(x,conj);
    if(!norm||norm.zero)return null;
    return product(conj,reciprocal(norm,depth+1));
  }
  function exactOp(op,a,b){
    if(a==null||b==null||typeof a==="number"||typeof b==="number")return null;
    if(op==="+"||op==="-")return compact([...terms(a),...terms(op==="+"?b:b.neg())]);
    if(op==="*")return product(a,b);
    if(op==="/")return product(a,reciprocal(b));
    if(op==="^"&&b instanceof Q){
      if(b.d===2n&&a instanceof Q&&abs(b.n)<=64n){
        const v=simplifyRoot(a);
        return v==null?null:exactOp("^",v,new Q(b.n));
      }
      if(b.d!==1n||abs(b.n)>4096n)return null;
      let result=ONE,x=b.sign<0?reciprocal(a):a,n=Number(abs(b.n));
      while(n&&x&&result){if(n%2)result=product(result,x);n>>=1;if(n)x=product(x,x);}
      return n?null:result;
    }
    return null;
  }
  function exactFn(name,x){
    if(typeof x==="number")return null;
    if(name==="abs")return x instanceof Q?x.abs():x.terms.length===1?(x.terms[0].q.sign<0?x.neg():x):null;
    if(name==="sqrt"){
      if(x instanceof Q)return simplifyRoot(x);
      if(x.terms.length===2){
        // √(a + b√r) = √((a + c)/2) ± √((a − c)/2)，c² = a² − b²r。
        const [u,v]=x.terms;
        if(u.r===1n&&!u.p&&!u.k&&!v.p&&!v.k&&u.q.sign>0){
          const z=sqrtQ(u.q.mul(u.q).sub(v.q.mul(v.q).mul(new Q(v.r))));
          if(z){
            const l=simplifyRoot(u.q.add(z).div(new Q(2))),r=simplifyRoot(u.q.sub(z).div(new Q(2)));
            if(l&&r)return exactOp(v.q.sign<0?"-":"+",l,r);
          }
        }
      }
      if(x.terms.length!==1)return null;
      const {q,r,p,k}=x.terms[0];
      if(r!==1n||p%2||k%2)return null;
      return product(simplifyRoot(q),compact([{q:ONE,r:1n,p:p/2,k:k/2}]));
    }
    if(x instanceof Q){
      if(name==="exp"&&x.d===1n)return exactOp("^",E,x);
      if((name==="ln"||name==="log")&&x.eq(ONE))return ZERO;
      if(["floor","ceil","round"].includes(name)){
        const y=name==="round"?x.add(new Q(1,2)):x;
        const whole=y.n/y.d;
        return new Q(whole+(y.n%y.d?(name==="ceil"?y.sign>0?1n:0n:y.sign<0?-1n:0n):0n));
      }
      if(name==="asin"||name==="acos"||name==="atan"){
        const h=new Q(1,2);
        const ratio=x.zero?ZERO:x.abs().eq(ONE)?new Q(x.sign,name==="atan"?4:2):
          name!=="atan"&&x.abs().eq(h)?new Q(x.sign,6):null;
        return ratio?product(PI,name==="acos"?h.sub(ratio):ratio):null;
      }
    }
    if(x instanceof Exact&&x.terms.length===1&&name==="ln"){
      const {q,r,p,k}=x.terms[0];
      if(r===1n&&!p&&q.eq(ONE))return new Q(k);
    }
    if(!["sin","cos","tan","csc","sec","cot"].includes(name))return null;
    const t=x instanceof Exact&&x.terms.length===1?x.terms[0]:null;
    const f=x instanceof Q&&x.zero?ZERO:t&&t.p===1&&t.r===1n&&!t.k?t.q:null;
    if(!f||12n%f.d)return null;
    const i=Number((f.n*(12n/f.d)%24n+24n)%24n);
    function sine(index){
      const j=index%12,k=j>6?12-j:j;
      const factor=new Q(index%24>=12?-1:1);
      if(k===0)return ZERO;
      if(k===6)return factor;
      if(k===2)return factor.div(new Q(2));
      if(k===3||k===4)return product(factor.div(new Q(2)),simplifyRoot(new Q(k-1)));
      const x=exactOp(k===1?"-":"+",simplifyRoot(new Q(6)),simplifyRoot(new Q(2)));
      return product(factor.div(new Q(4)),x);
    }
    const s=sine(i),c=sine(i+6);
    if(name==="sin"||name==="cos")return name==="sin"?s:c;
    const den=name==="tan"||name==="sec"?c:s;
    if(den instanceof Q&&den.zero)throw Error(name+" 在该角度无定义，请检查角度和分母。");
    return exactOp("/",name==="tan"?s:name==="cot"?c:ONE,den);
  }
  const val=x=>x instanceof Q||x instanceof Exact?x.number():x;
  function fmt(x,digits=11){
    if(!Number.isFinite(x))throw Error("这个值超出了可表示的范围。");
    const y=Number(x.toPrecision(digits));
    return (Number.isFinite(y)?String(y):x.toExponential(digits-1)).replace(/^-/, "−");
  }
  function display(q,limit=85){
    if(q instanceof Exact){const t=q.label(limit);if(t)return t;}
    if(q instanceof Q&&q.d<=10000n&&q.toString().length<=limit)return q.toString().replace(/^-/,"−");
    const x=val(q);
    if(q instanceof Q&&(!Number.isFinite(x)||(x===0&&!q.zero))){
      const a=abs(q.n).toString(),b=q.d.toString();
      const m=t=>Number(t.slice(0,15))/10**(Math.min(15,t.length)-1);
      let ratio=m(a)/m(b),e=a.length-b.length;
      if(ratio<1){ratio*=10;e--;}
      return "≈ "+fmt(q.sign*ratio)+" × 10^"+e;
    }
    return "≈ "+fmt(x);
  }
  const supers="⁰¹²³⁴⁵⁶⁷⁸⁹";
  function normalize(text){
    return String(text).trim().replace(/[⁻⁺]?[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g,t=>"^"+t.normalize("NFKC"))
      .replace(/[₀-₉]+/g,t=>t.normalize("NFKC")).normalize("NFKC")
      .replace(/[−–—]/g,"-").replace(/[×·⋅]/g,"*").replaceAll("÷","/")
      .replace(/√\s*(\d+(?:\.\d*)?|\.\d+|pi|[a-zA-Zπ](?![a-zA-Z]))/g,"sqrt($1)")
      .replaceAll("π","pi").replaceAll("√","sqrt").replaceAll("**","^");
  }
  const mathFn={sin:Math.sin,cos:Math.cos,tan:Math.tan,csc:x=>1/Math.sin(x),sec:x=>1/Math.cos(x),cot:x=>1/Math.tan(x),asin:Math.asin,acos:Math.acos,atan:Math.atan,
    ln:Math.log,log:Math.log10,exp:Math.exp,abs:Math.abs,sqrt:Math.sqrt,floor:Math.floor,ceil:Math.ceil,round:Math.round};
  function parse(src,{sequence=false,constants=false}={}){
    const text=normalize(src);
    if(!text)throw Error("请填写表达式。");
    if(text.length>320)throw Error("表达式太长，每个表达式最多 320 个字符。");
    const letters=new Set(),toks=[];
    const reg=/\s*(\d+(?:\.\d*)?(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?|sqrt|floor|ceil|round|asin|acos|atan|sin|cos|tan|csc|sec|cot|abs|ln|log|exp|pi|[a-zA-Z](?:_?\d+)?|[-+*/^!()])/y;
    for(let i=0;i<text.length;){
      reg.lastIndex=i;
      const m=reg.exec(text);
      if(!m)throw Error("无法识别“"+text[i]+"”，请检查括号和运算符。");
      if(/^[\d.]/.test(m[1])&&/^[\d.]/.test(toks.at(-1)||""))throw Error("两个数之间需要运算符，请检查小数点。");
      toks.push(m[1]);i=reg.lastIndex;
    }
    let i=0;
    const eat=t=>toks[i]===t&&!!(++i);
    function atom(){
      const t=toks[i++];
      if(t==="("){
        const x=sum();if(!eat(")"))throw Error("缺少右括号。");return x;
      }
      if(!t||/^[-+*/^!)]$/.test(t))throw Error("缺少数字或字母，请检查运算符和括号。");
      if(/^[\d.]/.test(t))return {op:"num",v:Q.read(t)};
      if(Object.hasOwn(mathFn,t)||sequence&&t==="a"&&toks[i]==="("){
        if(!eat("("))throw Error(t+" 后请加括号，例如 "+t+"(2)。");
        const a=sum();if(!eat(")"))throw Error("请补全 "+t+" 的右括号。");
        return {op:t==="a"?"at":"fn",name:t,a};
      }
      if(sequence&&/^a_?\d+$/.test(t))return {op:"at",a:{op:"num",v:Q.read(t.replace(/^a_?/,""))}};
      if(t==="pi"||t==="e"&&constants)return {op:"const",v:t==="pi"?PI:E};
      const name=t.replace("_","");
      letters.add(name);return {op:"var",name};
    }
    function unary(){
      if(eat("-"))return {op:"neg",a:unary()};
      if(eat("+"))return unary();
      let a=atom();
      if(eat("!"))a={op:"!",a};
      return eat("^")?{op:"^",a,b:unary()}:a;
    }
    function product(){
      let a=unary();
      while(i<toks.length&&!["+","-",")"].includes(toks[i])){
        const op=eat("/")?"/":"*";if(op==="*")eat("*");
        a={op,a,b:unary()};
      }
      return a;
    }
    function sum(){
      let a=product();
      while(toks[i]==="+"||toks[i]==="-"){const op=toks[i++];a={op,a,b:product()};}
      return a;
    }
    const tree=sum();
    if(i!==toks.length)throw Error("括号不匹配。");
    return {tree,names:[...letters],text};
  }
  function checked(x){
    if(typeof x==="number"&&!Number.isFinite(x))throw Error("结果超出实数范围，请检查分母、根号、对数或幂。");
    return x;
  }
  function binary(op,a,b){
    if(a instanceof Q&&b instanceof Q){
      try{
        if(op==="+")return a.add(b);
        if(op==="-")return a.sub(b);
        if(op==="*")return a.mul(b);
        if(op==="/")return a.div(b);
        if(op==="^"&&b.d===1n&&abs(b.n)<=9007199254740991n)return a.pow(Number(b.n));
      }catch(e){if(!(e instanceof Capacity))throw e;}
    }
    if(a instanceof Exact||b instanceof Exact||op==="^"&&b instanceof Q&&b.d===2n){
      try{const r=exactOp(op,a,b);if(r!=null)return r;}
      catch(e){if(!(e instanceof Capacity))throw e;}
    }
    const x=val(a),y=val(b);
    if(op==="/"&&y===0)throw Error("分母不能为零。");
    const out=checked(op==="+"?x+y:op==="-"?x-y:op==="*"?x*y:op==="/"?x/y:x**y);
    if(out===0&&x!==0&&(op==="^"||op==="/"||op==="*"&&y!==0))throw Error("结果过小，已超出数值精度。");
    return out;
  }
  function evaluate(t,env={},getTerm=null){
    if(t.op==="num"||t.op==="const")return t.v;
    if(t.op==="var"){
      if(!Object.hasOwn(env,t.name))throw Error("未知字母 "+t.name+"，请检查公式。");
      return env[t.name];
    }
    const a=evaluate(t.a,env,getTerm);
    if(t.op==="neg")return typeof a==="number"?-a:a.neg();
    if(t.op==="at"){
      if(!getTerm)throw Error("通项公式不能引用其他项，请切换到递推公式。");
      return getTerm(val(a));
    }
    if(t.op==="fn"){
      const x=exactFn(t.name,a);
      if(x!=null)return x;
      return checked(mathFn[t.name](val(a)));
    }
    if(t.op==="!"){
      const v=val(a);
      if(!Number.isInteger(v)||v<0||v>500)throw Error("阶乘只支持 0 到 500 的整数。");
      let p=1n;for(let j=2n;j<=v;j++)p*=j;
      return new Q(p);
    }
    return binary(t.op,a,evaluate(t.b,env,getTerm));
  }
  return {Q,ZERO,ONE,Exact,PI,asInput,exactFn,simplifyRoot,Capacity,gcd,abs,isqrt,sqrtQ,val,fmt,display,normalize,parse,evaluate,binary};
})();
