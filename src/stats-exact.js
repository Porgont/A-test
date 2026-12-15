/* 分布参数与矩使用输入表达式的精确值。概率表用整数权重或精确递推，不对浮点概率反猜分数。 */
const StatValues=(()=>{
  "use strict";
  const {Q,ZERO,ONE,parse,evaluate,binary,display,val,exactFn,Capacity}=StudyMath;
  const mul=(a,b)=>binary("*",a,b),sub=(a,b)=>binary("-",a,b),div=(a,b)=>binary("/",a,b);
  const sq=x=>mul(x,x),label=q=>display(q,64);
  function relation(q,bold=false){
    const s=label(q),approx=s.startsWith("≈");
    const value=s.replace(/^≈ /,"");
    return (approx?" ≈ ":" = ")+(bold?"<b>"+value+"</b>":value);
  }
  function read(value){
    const t=parse(value,{constants:true});
    if(t.names.length)throw Error("分布参数请填写常数，例如 1/3 或 √(2)。");
    const q=evaluate(t.tree);
    if(!Number.isFinite(val(q))||(!val(q)&&q instanceof Q&&!q.zero))throw Error("参数超出可计算的数值范围。");
    return q;
  }
  function moments(d,v){
    const {n,p,N,K,lam,mu,sig}=v;
    let mean,variance,sd;
    if(d==="bin"){mean=mul(n,p);variance=mul(mean,sub(ONE,p));}
    if(d==="hyp"){
      const prob=div(K,N);
      mean=mul(n,prob);variance=val(N)===1?ZERO:mul(mul(mean,sub(ONE,prob)),div(sub(N,n),sub(N,ONE)));
    }
    if(d==="poi")mean=variance=lam;
    if(d==="geo"){mean=div(ONE,p);variance=div(sub(ONE,p),sq(p));}
    if(d==="nor"){mean=mu;variance=sq(sig);sd=sig;}
    const line=label(variance);
    if(sd==null)sd=exactFn("sqrt",variance);
    const deviation=sd!=null?relation(sd,true):line.startsWith("≈")?"":" = <b>√("+line+")</b>";
    return {mean,variance,deviation};
  }
  function choose(n,k){
    let v=1n;
    for(let i=1;i<=Math.min(k,n-k);i++)v=v*BigInt(n-i+1)/BigInt(i);
    return v;
  }
  // 每个正余数都是最大公因数的倍数。余数一旦小于 den / 10000，
  // 即可证明最简分母超限，无需算完数千位整数的最大公因数。
  function fraction(num,den){
    if(!num)return "0";
    const bound=(den+9999n)/10000n;
    let a=den,b=num;
    while(b){
      if(b<bound)return;
      const r=a%b;a=b;b=r;
    }
    return String(num/a)+(den===a?"":"/"+den/a);
  }
  function annotate(rows,d,v){
    const n=val(v.n),p=v.p,N=val(v.N),K=val(v.K);
    const mark=(row,a,b)=>{
      const s=label(a),t=label(b);
      if(!s.startsWith("≈"))row.mass=s;
      if(!t.startsWith("≈"))row.cumulative=t;
    };
    try{
      if(d==="hyp"){
        const den=choose(N,n);
        let mass=choose(K,rows[0].k)*choose(N-K,n-rows[0].k),acc=0n;
        for(const r of rows){
          const k=r.k;
          acc+=mass;
          r.mass=fraction(mass,den);
          r.cumulative=fraction(acc,den);
          mass=mass*BigInt((K-k)*(n-k))/BigInt((k+1)*(N-K-n+k+1));
        }
      }else if(d==="bin"&&p instanceof Q){
        if(p.zero||p.eq(ONE)){
          for(const r of rows){
            const target=p.zero?0:n;
            mark(r,r.k===target?ONE:ZERO,r.k>=target?ONE:ZERO);
          }
        }else if(n*(p.d.toString(2).length-1)<=16384){
          const den=p.d**BigInt(n),other=p.d-p.n;
          let mass=other**BigInt(n),acc=0n;
          for(const r of rows){
            const k=r.k;
            acc+=mass;
            r.mass=fraction(mass,den);
            r.cumulative=fraction(acc,den);
            mass=mass*BigInt(n-k)*p.n/(BigInt(k+1)*other);
          }
        }
      }else if(d==="geo"&&p instanceof Q){
        let q=p,acc=ZERO;
        for(const r of rows){
          acc=acc.add(q);mark(r,q,acc);
          if(acc.d>10000n&&q.d>10000n)break;
          q=q.mul(ONE.sub(p));
        }
      }else if(d==="poi"&&v.lam instanceof Q){
        let q=exactFn("exp",v.lam.neg()),acc=ZERO;
        if(q!=null)for(const r of rows){
          if(typeof q==="number")break;
          acc=binary("+",acc,q);
          mark(r,q,acc);
          q=div(mul(q,v.lam),new Q(r.k+1));
        }
      }
    }catch(e){if(!(e instanceof Capacity))throw e;}
    if((d==="bin"||d==="hyp")&&rows.length)rows.at(-1).cumulative="1";
  }
  return {read,label,relation,moments,annotate};
})();
