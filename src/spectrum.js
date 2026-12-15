  // 在 Q[λ] 中计算行列式因子。重根、可对角化性和相似性不依赖浮点求根。
  var Spectral = (function(){
    "use strict";
    const list=(n,f)=>Array.from({length:n},(_,i)=>f(i));
    const matrix=(n,fn)=>list(n,i=>list(n,j=>fn(i,j)));
    const equal=(A,B)=>A.every((r,i)=>r.every((x,j)=>x.eq(B[i][j])));
    function check(M){
      const [r,c]=shape(M);
      if(r!==c)throw Error("该运算要求方阵，请将行数和列数调成相同。");
      if(r>6)throw Error("支持 1 至 6 阶方阵。");
      guardNumOnly(M);
      if(M.some(row=>row.some(x=>String(x.n).length+String(x.d).length>180)))throw Error("输入数值位数过多，请先约分或缩放矩阵。");
    }
    // 系数按升幂保存，零多项式用 [] 表示。
    function trim(p){while(p.length&&p.at(-1).isZero())p.pop();return p;}
    function multiply(p,q){
      if(!p.length||!q.length)return [];
      const out=list(p.length+q.length-1,()=>ZERO);
      p.forEach((a,i)=>{if(!a.isZero())q.forEach((b,j)=>{if(!b.isZero())out[i+j]=out[i+j].add(a.mul(b));});});
      return trim(out);
    }
    function addTo(p,q,negative){
      q.forEach((c,i)=>p[i]=(p[i]||ZERO).add(negative?c.neg():c));
      return trim(p);
    }
    function divide(p,q){
      if(!q.length)throw Error("多项式除数不能为零。");
      const r=p.slice(),quot=list(Math.max(0,p.length-q.length+1),()=>ZERO);
      while(r.length>=q.length){
        const j=r.length-q.length,a=r.at(-1).div(q.at(-1));
        quot[j]=a;
        q.forEach((v,i)=>r[j+i]=r[j+i].sub(v.mul(a)));
        trim(r);
      }
      return [quot,r];
    }
    function quotient(p,q){
      const [v,r]=divide(p,q);
      if(r.length)throw Error("行列式因子未能整除，请检查输入。");
      return v;
    }
    const monic=p=>p.length?p.map(c=>c.div(p.at(-1))):[];
    function gcd(p,q){
      while(q.length){
        if(q.length===1)return [ONE];
        [p,q]=[q,divide(p,q)[1]];
      }
      return monic(p);
    }
    const derivative=p=>p.slice(1).map((c,i)=>c.mul(i+1));
    const squareFree=p=>quotient(p,gcd(p,derivative(p)));
    function invariants(A){
      check(A);
      const n=A.length,mask=(1<<n)-1,memo=new Map(),subsets=list(n+1,()=>[]);
      const mat=matrix(n,(i,j)=>trim(i===j?[A[i][j].neg(),ONE]:[A[i][j].neg()]));
      for(let bits=1;bits<=mask;bits++){
        let count=0;
        for(let b=bits;b;b&=b-1)count++;
        subsets[count].push(bits);
      }
      function minor(rows,cols){
        if(!rows)return [ONE];
        const key=rows*(mask+1)+cols;
        if(memo.has(key))return memo.get(key);
        const bit=rows&-rows,i=31-Math.clz32(bit);
        let negative=false;
        const out=[];
        for(let c=cols;c;c&=c-1){
          const flag=c&-c,j=31-Math.clz32(flag);
          if(mat[i][j].length)addTo(out,multiply(mat[i][j],minor(rows^bit,cols^flag)),negative);
          negative=!negative;
        }
        memo.set(key,out);
        return out;
      }
      const divisors=[[ONE]],factors=[];
      for(let k=1;k<=n;k++){
        let d=[];
        outer:for(const i of subsets[k])for(const j of subsets[k]){
          const p=minor(i,j);
          if(p.length)d=gcd(d,p);
          if(d.length===1)break outer;
        }
        factors.push(quotient(d,divisors[k-1]));divisors.push(d);
      }
      return {n,divisors,factors,characteristic:divisors.at(-1),minimal:factors.at(-1)};
    }
    // 对特征多项式逐层去重。某根出现于几个不变因子，就有几维特征空间。
    function groups({characteristic,factors}){
      const blocks=[];
      let p=characteristic;
      for(let alg=1;p.length>1;alg++){
        const level=squareFree(p);
        p=quotient(p,level);
        let remaining=quotient(level,squareFree(p));
        for(let geo=1;remaining.length>1&&geo<=factors.length;geo++){
          const more=geo<factors.length?gcd(remaining,factors[factors.length-geo-1]):[ONE];
          const part=quotient(remaining,more);
          if(part.length>1)blocks.push({part,alg,geo});
          remaining=more;
        }
      }
      return blocks;
    }
    // Sturm 链按整数系数在二进有理点上判号，避免靠虚部的阈值判断实根个数。
    function integerPolynomial(p){
      const d=p.reduce((a,x)=>a/bigGcd(a,x.d)*x.d,1n);
      return p.map(x=>x.n*(d/x.d));
    }
    function signAt(p,n,d){
      let acc=p.at(-1),power=d;
      for(let k=p.length-2;k>=0;k--){acc=acc*n+p[k]*power;power*=d;}
      return acc>0n?1:acc<0n?-1:0;
    }
    function sturm(poly){
      let p=poly,q=derivative(p);
      const chain=[integerPolynomial(p)];
      while(q.length){
        chain.push(integerPolynomial(q));
        [p,q]=[q,divide(p,q)[1].map(x=>x.neg())];
      }
      function changes(sign){
        let prev=0,count=0;
        for(const r of chain){
          const s=sign(r);if(!s)continue;
          if(prev&&prev!==s)count++;
          prev=s;
        }
        return count;
      }
      const left=changes(r=>(r.at(-1)<0n?-1:1)*(r.length%2?1:-1)),right=changes(r=>r.at(-1)<0n?-1:1);
      return {left,right,at:(n,d)=>changes(r=>signAt(r,n,d)),coeff:chain[0]};
    }
    const numericError="数值过大或特征根过于接近，无法可靠地分离。请尝试等比例缩放矩阵后复核。";
    const exRoot=exact=>({exact,re:exact.toNumber(),im:0});
    function isolated(poly,seq){
      if(poly.length===2)return [exRoot(poly[0].neg().div(poly[1]))];
      if(poly.length===3){
        const disc=poly[1].mul(poly[1]).sub(poly[0].mul(4));
        const num=perfectSqrt(disc.n),den=perfectSqrt(disc.d);
        if(num!==null&&den!==null){
          const s=new Frac(num,den);
          return [exRoot(poly[1].neg().sub(s).div(TWO)),exRoot(poly[1].neg().add(s).div(TWO))];
        }
      }
      const out=[];
      let bound=1n;
      for(let i=0;i<poly.length-1;i++){
        const a=Math.abs(poly[i].toNumber())**(1/(poly.length-1-i));
        if(!Number.isFinite(a))throw Error(numericError);
        while(Number(bound)<=2*a)bound*=2n;
      }
      function visit(l,r,d,L,R,depth){
        if(L===R)return;
        if(depth>560)throw Error(numericError);
        if(L-R===1){
          if(signAt(seq.coeff,r,d)===0){out.push(exRoot(new Frac(r,d)));return;}
          const mid=(Number(l)+Number(r))/(2*Number(d));
          if(depth>40&&Number(r-l)/Number(d)<Math.max(Math.abs(mid),1e-120)*2e-16){
            // 从区间中点的连分数寻找有理根，须在隔离区间内且精确回代为零。
            let u=l+r,v=d*2n,s=1n;
            if(u<0n){u=-u;s=-1n;}
            let a=0n,b=1n,c=1n,e=0n;
            while(v){
              const h=u/v;
              [u,v]=[v,u%v];[a,c]=[c,a+h*c];[b,e]=[e,b+h*e];
              if(e>10000n)break;
              const x=c*s;
              if(x*d>l*e&&x*d<=r*e&&signAt(seq.coeff,x,e)===0){out.push(exRoot(new Frac(x,e)));return;}
            }
            out.push({re:mid,im:0});return;
          }
        }
        const m=l+r,den=d*2n,M=seq.at(m,den);
        visit(l*2n,m,den,L,M,depth+1);visit(m,r*2n,den,M,R,depth+1);
      }
      visit(-bound,bound,1n,seq.left,seq.right,0);
      return out;
    }
    const z=(re=0,im=0)=>({re,im});
    const abs=a=>Math.hypot(a.re,a.im);
    const add=(a,b)=>z(a.re+b.re,a.im+b.im);
    const sub=(a,b)=>z(a.re-b.re,a.im-b.im);
    const mul=(a,b)=>z(a.re*b.re-a.im*b.im,a.re*b.im+a.im*b.re);
    const div=(a,b)=>{
      const s=abs(b),u=b.re/s,v=b.im/s;
      return z((a.re*u+a.im*v)/s,(a.im*u-a.re*v)/s);
    };
    function valueAt(coef,x){
      let y=z(coef.at(-1)),der=z();
      for(let j=coef.length-2;j>=0;j--){
        der=add(mul(der,x),y);y=add(mul(y,x),z(coef[j]));
      }
      return [y,der];
    }
    function residual(coef,x){
      const scale=coef.reduceRight((s,a)=>s*abs(x)+Math.abs(a),0);
      return abs(valueAt(coef,x)[0])/Math.max(Number.MIN_VALUE,scale);
    }
    function nonReal(poly,real){
      if(real.length===poly.length-1)return [];
      for(const root of real)if(root.exact)poly=quotient(poly,[root.exact.neg(),ONE]);
      const approx=real.filter(r=>!r.exact);
      if(poly.length===3){
        const [c,b]=poly,h=b.neg().div(TWO),disc=c.sub(h.mul(h)).toNumber();
        if(!(disc>0&&Number.isFinite(disc)))throw Error(numericError);
        return [z(h.toNumber(),-Math.sqrt(disc)),z(h.toNumber(),Math.sqrt(disc))];
      }
      // Aberth–Ehrlich 迭代只求剩余的非实根，实根保持固定。按共轭对和残差校验。
      const n=poly.length-1,count=n-approx.length,half=count/2,coef=poly.map(c=>c.toNumber());
      const scale=Math.max(...coef.slice(0,-1).map((x,i)=>Math.abs(x)**(1/(n-i))));
      if(!scale||!Number.isFinite(scale))throw Error(numericError);
      const normalized=coef.map((x,i)=>x/(scale**(n-i)));
      const pinned=approx.map(a=>z(a.re/scale));
      for(let retry=0;retry<5;retry++){
        let roots=list(count,i=>{
          const theta=2*Math.PI*(i+.32+.131*retry)/count;
          const len=1.21+.16*Math.sin(1.3+i*2+retry);
          return z(len*Math.cos(theta),len*Math.sin(theta));
        });
        for(let round=0;round<140;round++){
          let correction=0;
          const all=roots.concat(pinned);
          roots=roots.map((x,i)=>{
            const [p,dp]=valueAt(normalized,x);
            if(!abs(p))return x;
            let s=z();
            all.forEach((w,j)=>{if(i!==j)s=add(s,div(z(1),sub(x,w)));});
            const step=div(p,sub(dp,mul(p,s)));
            correction=Math.max(correction,abs(step));
            return sub(x,step);
          });
          if(!(correction>5e-16))break;
        }
        const pos=roots.filter(x=>x.im>0),neg=roots.filter(x=>x.im<0);
        if(pos.length!==half||neg.length!==half)continue;
        const result=[];
        for(const x of pos){
          const k=neg.findIndex(y=>abs(sub(z(x.re,-x.im),y))<1e-7*Math.max(1,abs(x)));
          if(k<0)break;
          const [y]=neg.splice(k,1);
          const a=(x.re+y.re)*scale/2,b=(x.im-y.im)*scale/2;
          const u=z(a,b);
          if(!(residual(coef,u)<2e-9)||result.some(t=>abs(sub(t,u))<2e-13*scale))break;
          result.push(z(a,-b),u);
        }
        if(result.length===count)return result;
      }
      throw Error(numericError);
    }
    // 短因式只在有理系数长除法余数严格为零时采用。数值根只用于提出候选。
    function candidate(x){
      if(!Number.isFinite(x))return null;
      const sign=x<0?-1:1;
      let t=Math.abs(x),p=0,q=1,r=1,s=0;
      for(let i=0;i<35;i++){
        const a=Math.floor(t);[p,r]=[r,p+a*r];[q,s]=[s,q+a*s];
        if(!Number.isSafeInteger(r)||s>10000)return null;
        if(Math.abs(sign*r/s-x)<1e-10*Math.max(1,Math.abs(x)))return new Frac(sign*r,s);
        if(t===a)return null;
        t=1/(t-a);
      }
      return null;
    }
    function splitPolys(poly,roots){
      const n=roots.length;
      if(n<4)return [{poly,roots}];
      for(let m=2;m<=Math.floor(n/2);m++){
        for(let bits=1;bits<(1<<n);bits++){
          const selected=roots.filter((_,i)=>(bits>>i)&1);
          if(selected.length!==m)continue;
          let coeff=[z(1)];
          for(const x of selected){
            const next=list(coeff.length+1,()=>z());
            coeff.forEach((a,i)=>{next[i]=sub(next[i],mul(a,x));next[i+1]=add(next[i+1],a);});
            coeff=next;
          }
          if(coeff.some(x=>Math.abs(x.im)>1e-9))continue;
          const part=coeff.map(x=>candidate(x.re));
          if(part.includes(null))continue;
          const [rest,rem]=divide(poly,part);
          if(rem.length)continue;
          // 用共轭配对与两个因式的残差共同检查，避免给相近根配错因式。
          const other=roots.filter(x=>!selected.includes(x));
          const belongs=(set,p,q)=>set.every(x=>{
            const a=residual(p.map(t=>t.toNumber()),x),b=residual(q.map(t=>t.toNumber()),x);
            return a<1e-9&&a<b*1e-4;
          });
          if(!belongs(selected,part,rest)||!belongs(other,rest,part))continue;
          return [...splitPolys(part,selected),...splitPolys(rest,other)];
        }
      }
      return [{poly,roots}];
    }
    function descriptions(poly,roots,counter){
      const real=roots.filter(x=>!x.im).sort((a,b)=>a.re-b.re);
      const factor={poly,kind:"algebraic",count:real.length};
      for(const x of roots){
        x.symbolic={factor,realIndex:real.indexOf(x)+1};
      }
      if(roots.length===2){
        const h=poly[1].neg().div(TWO),disc=h.mul(h).sub(poly[0]);
        Object.assign(factor,{kind:"quadratic",h,disc});
        const sorted=roots.slice().sort((x,y)=>x.re-y.re||x.im-y.im);
        sorted.forEach((x,i)=>x.symbolic.sign=i?1:-1);
      }else if(roots.length===3){
        const [c,b,a]=poly,h=a.neg().div(3);
        const p=b.sub(h.mul(h).mul(3)),q=c.add(b.mul(h)).sub(h.mul(h).mul(h).mul(2));
        const delta=q.mul(q).div(4).add(p.mul(p).mul(p).div(27));
        if(delta.sign()<0&&real.length===3){
          Object.assign(factor,{kind:"trigonometric",h,p,q,delta,index:++counter.trig,
            radiusSquared:p.neg().div(3),coefficient:q.mul(3).div(p.mul(2)),radicand:F(-3).div(p)});
          // θ∈(0,π/3)，从小到大分别取 θ+2π/3、θ−2π/3、θ。
          real.forEach((x,i)=>x.symbolic.turn=[1,-1,0][i]);
        }else if(delta.sign()>0&&real.length===1){
          Object.assign(factor,{kind:"cardano",h,p,q,delta,index:++counter.cube});
          roots.forEach(x=>x.symbolic.sign=Math.sign(x.im));
        }
      }
    }
    function eigenRoots(info){
      const out=[],counter={trig:0,cube:0};
      for(const {part,alg,geo} of groups(info)){
        const real=isolated(part,sturm(part)),all=real.concat(nonReal(part,real));
        let rest=part;
        for(const x of real)if(x.exact)rest=quotient(rest,[x.exact.neg(),ONE]);
        const other=all.filter(x=>!x.exact);
        if(other.length){
          for(const {poly,roots} of splitPolys(rest,other))descriptions(poly,roots,counter);
        }
        for(const x of all){
          if(!Number.isFinite(abs(x)))throw Error(numericError);
          out.push({...x,alg,geo});
        }
      }
      return out.sort((a,b)=>a.re-b.re||a.im-b.im);
    }
    function complexBasis(A,lambda){
      const n=A.length,rank=n-lambda.geo;
      const S=matrix(n,(i,j)=>sub(z(A[i][j].toNumber()),i===j?lambda:z()));
      const T=S.map(r=>r.slice()),order=list(n,i=>i);
      for(let k=0;k<rank;k++){
        let p=k,q=k;
        for(let i=k;i<n;i++)for(let j=k;j<n;j++)if(abs(T[i][j])>abs(T[p][q])){p=i;q=j;}
        if(!abs(T[p][q]))throw Error(numericError);
        [T[k],T[p]]=[T[p],T[k]];
        for(const row of T)[row[k],row[q]]=[row[q],row[k]];
        [order[k],order[q]]=[order[q],order[k]];
        const pivot=T[k][k];
        T[k]=T[k].map(x=>div(x,pivot));
        T.forEach((row,i)=>{if(i!==k)T[i]=row.map((x,j)=>sub(x,mul(row[k],T[k][j])));});
      }
      const bound=Math.max(...S.flat().map(abs),Number.MIN_VALUE);
      return list(lambda.geo,f=>{
        const vec=list(n,()=>z());
        vec[order[rank+f]]=z(1);
        for(let j=0;j<rank;j++)vec[order[j]]=sub(z(),T[j][rank+f]);
        const norm=Math.max(...vec.map(abs));
        for(const row of S){
          const dot=row.reduce((s,v,i)=>add(s,mul(v,vec[i])),z());
          if(!(abs(dot)<=2e-8*bound*norm))throw Error(numericError);
        }
        return vec;
      });
    }
    function complexInverse(P){
      const n=P.length,M=P.map((r,i)=>r.concat(list(n,j=>z(i===j?1:0))));
      for(let k=0;k<n;k++){
        let p=k;for(let i=k+1;i<n;i++)if(abs(M[i][k])>abs(M[p][k]))p=i;
        if(!(abs(M[p][k])>1e-14))throw Error(numericError);
        [M[k],M[p]]=[M[p],M[k]];
        const pivot=M[k][k];M[k]=M[k].map(x=>div(x,pivot));
        M.forEach((r,i)=>{if(i!==k)M[i]=r.map((x,j)=>sub(x,mul(r[k],M[k][j])));});
      }
      const inv=M.map(row=>row.slice(n));
      for(let i=0;i<n;i++)for(let j=0;j<n;j++){
        const dot=P[i].reduce((s,x,k)=>add(s,mul(x,inv[k][j])),z());
        if(!(abs(sub(dot,z(i===j?1:0)))<1e-7))throw Error(numericError);
      }
      return inv;
    }
    function spectrum(A){
      const info=invariants(A),n=A.length;
      const chain=sturm(squareFree(info.minimal));
      info.diagonalComplex=gcd(info.minimal,derivative(info.minimal)).length===1;
      info.diagonalReal=info.diagonalComplex&&chain.left-chain.right===info.minimal.length-1;
      try{
        const roots=eigenRoots(info);info.roots=roots;
        for(const root of roots){
          if(root.exact)root.basis=nullspaceBasis(matSub(A,scaleMat(eyeFrac(n),root.exact))).basis;
          else root.basis=complexBasis(A,root);
          if(root.basis.length!==root.geo)throw Error(numericError);
        }
        if(info.diagonalComplex){
          const exact=roots.every(x=>x.exact);
          const cols=[],values=[];
          for(const x of roots)for(const vector of x.basis){
            cols.push(exact||!x.exact?vector:vector.map(c=>z(c.toNumber())));
            values.push(exact?x.exact:z(x.re,x.im));
          }
          const P=matrix(n,(i,j)=>cols[j][i]);
          const D=matrix(n,(i,j)=>i===j?values[i]:exact?ZERO:z());
          if(exact&&!equal(matMul(A,P),matMul(P,D)))throw Error(numericError);
          info.decomposition={P,D,Pinv:exact?inverse(P):complexInverse(P),exact};
        }
      }catch(err){
        if(err.message!==numericError)throw err;
        info.warning=err.message;
      }
      return info;
    }
    function eigen(A){
      return eigenRoots(invariants(A)).flatMap(x=>list(x.alg,()=>({re:x.re,im:x.im,exact:x.exact,symbolic:x.symbolic})));
    }
    function witness(A,B){
      const n=A.length;
      if(equal(A,B))return eyeFrac(n);
      // AP = PB 是关于 P 的 n² 个线性方程。只显示已精确验证可逆且满足等式的解。
      const system=matrix(n*n,(r,s)=>{
        const i=Math.floor(r/n),j=r%n,u=Math.floor(s/n),v=s%n;
        return (v===j?A[i][u]:ZERO).sub(u===i?B[v][j]:ZERO);
      });
      const basis=nullspaceBasis(system).basis;
      for(let trial=0;trial<basis.length+24;trial++){
        const weights=basis.map((_,i)=>trial<basis.length?+(i===trial):trial===basis.length?1:
          ((Math.imul((i+13)*(i+31),Math.imul(trial+17,2654435761))>>>17)%7)-3);
        const P=matrix(n,(i,j)=>basis.reduce((val,v,k)=>weights[k]?val.add(v[i*n+j].mul(weights[k])):val,ZERO));
        if(!det(P).isZero()&&equal(matMul(A,P),matMul(P,B)))return P;
      }
      return null;
    }
    function similarity(A,B){
      check(A);check(B);
      if(A.length!==B.length)return {similar:false,reason:"order"};
      const a=invariants(A),b=invariants(B);
      const index=a.factors.findIndex((p,i)=>p.length!==b.factors[i].length||!p.every((x,k)=>x.eq(b.factors[i][k])));
      const sameChar=a.characteristic.every((x,i)=>x.eq(b.characteristic[i]));
      return {a,b,similar:index<0,index,sameChar,P:index<0?witness(A,B):null};
    }
    return {spectrum,similarity,eigen,invariants};
  })();
  function eigen(A){return Spectral.eigen(A);}
