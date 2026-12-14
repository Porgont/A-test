  function exactEigenText(root) {
    if(!root.symbolic||S.dec)return null;
    const {factor:f,sign,realIndex,turn}=root.symbolic;
    const tooLarge=x=>x.d>10000n;
    const fraction=x=>x.toString().replace(/^-/,"−");
    const part=x=>x.d===1n?fraction(x):"("+fraction(x)+")";
    const offset=(h,s)=>h.isZero()?(s<0?"−":""):fraction(h)+(s<0?" − ":" + ");
    function splitSquare(n){
      if(!n)return [0n,1n];
      let factor=1n,rest=n;
      for(let i=2n;i*i<=rest&&i<=10000n;i++){
        while(rest%(i*i)===0n){rest/=i*i;factor*=i;}
      }
      return [factor,rest];
    }
    function radical(q,imaginary=false){
      const [a,n]=splitSquare(q.n*q.d),mult=new L.Frac(a,q.d);
      if(tooLarge(mult))return null;
      const tail=(n===1n?"":"√"+n)+(imaginary?"i":"");
      return {top:(mult.n===1n&&tail?"":String(mult.n))+tail,d:mult.d};
    }
    function showRoot(a){return a.top+(a.d===1n?"":"/"+a.d);}
    const h=f.h,idx=f.index>1?SUBS[f.index]:"";
    if(f.kind==="quadratic"&&!tooLarge(h)){
      const r=radical(f.disc.sign()<0?f.disc.neg():f.disc,f.disc.sign()<0);
      if(!r)return null;
      if(r.d===h.d&&h.d!==1n){
        return {value:"("+String(h.n).replace(/^-/,"−")+(sign<0?" − ":" + ")+r.top+")/"+r.d};
      }
      return {value:offset(h,sign)+showRoot(r)};
    }
    if(f.kind==="trigonometric"&&![h,f.radiusSquared,f.coefficient,f.radicand].some(tooLarge)){
      const theta="θ"+idx;
      const argument=theta+(turn===1?" + 2π/3":turn===-1?" − 2π/3":"");
      const formula=theta+" = ⅓ arccos("+part(f.coefficient)+"√("+fraction(f.radicand)+"))";
      const lead=offset(h,1)+"2√("+fraction(f.radiusSquared)+")";
      return {value:lead+" cos("+argument+")",note:formula};
    }
    if(f.kind==="cardano"&&!tooLarge(h)&&!tooLarge(f.q.div(2))){
      const r=radical(f.delta);if(!r)return null;
      const base=f.q.neg().div(2),u="u"+idx,v="v"+idx;
      const note=u+" = ∛("+offset(base,1)+showRoot(r)+")，"+v+" = ∛("+offset(base,-1)+showRoot(r)+")";
      const value=!sign?offset(h,1)+u+" + "+v:offset(h,-1)+"("+u+" + "+v+")/2"+(sign>0?" + ":" − ")+"(√3/2)("+u+" − "+v+")i";
      return {value,note};
    }
    if(realIndex>0&&!f.poly.some(tooLarge)){
      const equation=spectralDisplay({coeffs:f.poly,title:"f(λ)"},true).replace(/^f\(λ\) = /,"")+" = 0";
      return {value:"方程的第 "+realIndex+" 小实根",note:equation};
    }
    return null;
  }
  function spectralAnswer(op,A,B){
    const blocks=[];
    const line=(text,style="")=>blocks.push({type:"spectral",text,style});
    const table=(title,matrix)=>blocks.push({type:"spectral",title,matrix});
    const poly=(title,coeffs)=>blocks.push({type:"spectral",title,coeffs});
    if(op==="sim"){
      const r=L.similarity(A,B);
      line(r.similar?"A 与 B 相似":"A 与 B 不相似","verdict");
      if(r.reason==="order"){
        line("A 为 "+A.length+" 阶，B 为 "+B.length+" 阶。相似矩阵的阶数必须相等。");
        return {label:OPS[op].label,blocks};
      }
      poly("χA(λ)",r.a.characteristic);poly("χB(λ)",r.b.characteristic);
      if(!r.sameChar)line("特征多项式不同，因此不相似。");
      else{
        line("两个特征多项式相同。继续比较 λI − A 和 λI − B 的首一不变因子。");
        line("将全部 k 阶子式的首一最大公因式记为 Δₖ，取 Δ₀ = 1。第 k 个不变因子 dₖ = Δₖ / Δₖ₋₁。");
        for(let i=0;i<A.length;i++){
          if(r.similar)poly("共同的 d"+SUBS[i+1],r.a.factors[i]);
          else if(i===r.index){
            poly("A 的 d"+SUBS[i+1],r.a.factors[i]);poly("B 的 d"+SUBS[i+1],r.b.factors[i]);
            line("第 "+(i+1)+" 个不变因子不同，所以两矩阵不相似。");
          }
        }
        if(r.similar)line("各阶不变因子完全相同，所以两矩阵相似。");
        if(r.P){
          line("由 AP = PB 求出一组可逆的 P，已验证 P⁻¹AP = B。");
          table("过渡矩阵 P",r.P);table("P⁻¹",L.inverse(r.P));
        }
      }
    }else{
      const r=L.spectrum(A),diag=op==="diag";
      if(diag){
        line(r.diagonalReal?"在实数域和复数域均可对角化":r.diagonalComplex?"仅在复数域可对角化":"在实数域和复数域均不可对角化","verdict");
      }
      poly("χA(λ) = det(λI − A)",r.characteristic);
      if(diag)poly("最小多项式 mA(λ)",r.minimal);
      if(r.warning)line(r.warning,"notice");
      if(r.roots){
        line(op==="eig"?"特征方程 χA(λ) = 0 的根是特征值。根的重数是代数重数，特征空间的维数是几何重数。":
          "对每个特征值 λ 求解 (A − λI)v = 0。下面列出一组基，基向量的任意非零线性组合都是对应的特征向量。");
        const introduced=new Set();
        r.roots.forEach((root,i)=>{
          const factor=root.symbolic?.factor;
          if(factor&&!introduced.has(factor)){
            introduced.add(factor);
            blocks.push({type:"spectral",formulaFor:root});
          }
          blocks.push({type:"spectral",index:i+1,root});
          if(op==="eig"||!root.basis)return;
          if(op==="evec"&&root.exact){
            const R=L.rref(L.matSub(A,L.scaleMat(L.eyeFrac(A.length),root.exact))).R;
            table("A − λ"+SUBS[i+1]+"I 的行最简形",R);
          }
          blocks.push({type:"spectral",basis:root.basis});
        });
      }
      if(diag){
        if(!r.diagonalComplex){
          const failed=r.roots?.find(x=>x.geo<x.alg);
          if(failed)line("第 "+(r.roots.indexOf(failed)+1)+" 个特征值的几何重数 "+failed.geo+" 小于代数重数 "+failed.alg+"，凑不齐 "+r.n+" 个线性无关的特征向量。");
          else line("最小多项式含重因子，故不可对角化。");
        }else{
          line(r.diagonalReal?"最小多项式有互异的实根，能找到 "+r.n+" 个线性无关的实特征向量。":"最小多项式无重根，但含非实根，因此只能使用复数进行对角化。");
          if(r.decomposition){
            const {P,D,Pinv,exact}=r.decomposition;
            line("按列将特征向量排成 P，把对应的特征值依次填入 D 的对角线。"+(exact?"已精确验证 AP = PD。":"已检验数值残差，以下为近似结果。"));
            line("P⁻¹AP = D，A = PDP⁻¹","equation");
            table("P",P);table("D",D);table("P⁻¹",Pinv);
          }
        }
      }
    }
    return {label:OPS[op].label,blocks};
  }
  function spectralDisplay(b,plain=false){
    const decimal=x=>String(Number(x.toPrecision(10))).replace(/^-/, "−");
    const approximate=x=>!(x instanceof L.Frac)||x.d>10000n||(S.dec&&x.d!==1n);
    function number(x){
      if(x instanceof L.Frac)return approximate(x)?decimal(x.toNumber()):x.toString().replace(/^-/,"−");
      if(!x.im)return decimal(x.re);
      const imaginary=(Math.abs(x.im)===1?"":decimal(Math.abs(x.im)))+"i";
      return !x.re?(x.im<0?"−":"")+imaginary:decimal(x.re)+(x.im<0?" − ":" + ")+imaginary;
    }
    const eq=flag=>flag?" ≈ ":" = ";
    const block=(t,c="")=>plain?t:'<div class="spectral '+c+'">'+t+'</div>';
    if(b.formulaFor){
      const repr=exactEigenText(b.formulaFor);
      if(!repr?.note)return "";
      return block(repr.note,"equation spec-definition");
    }
    if(b.root){
      const r=b.root,v=r.exact||r;
      const expression=exactEigenText(r),lhs="λ"+SUBS[b.index];
      const value=lhs+(expression?" = "+expression.value:eq(approximate(v))+number(v));
      const approx=expression?"≈ "+number(v):"";
      const dims="代数重数 "+r.alg+"　几何重数 "+r.geo;
      return plain?[value,approx,dims].filter(Boolean).join("  "):block("<b>"+value+"</b>"+(approx?'<em>'+approx+'</em>':"")+"<span>"+dims+"</span>","spec-root");
    }
    if(b.coeffs){
      const terms=[];
      for(let i=b.coeffs.length-1;i>=0;i--){
        const x=b.coeffs[i];if(x.isZero())continue;
        const sign=x.sign()<0?terms.length?" − ":"−":terms.length?" + ":"";
        const a=x.sign()<0?x.neg():x;
        const symbol=!i?"":i===1?"λ":"λ"+(plain?"^"+i:"<sup>"+i+"</sup>");
        terms.push(sign+(i&&a.eq(L.ONE)?"":number(a))+symbol);
      }
      return block(b.title+eq(b.coeffs.some(approximate))+(terms.join("")||"0"),"equation");
    }
    if(b.basis){
      const rows=b.basis.map((v,i)=>"v"+SUBS[i+1]+eq(v.some(approximate))+"("+v.map(number).join(", ")+")ᵀ");
      return plain?rows.join("\n"):block(rows.join("<br>"),"equation vectors");
    }
    if(b.matrix){
      const title=b.title+(b.matrix.flat().some(approximate)?"（近似）":"");
      if(plain)return title+"\n"+b.matrix.map(r=>"[ "+r.map(number).join(", ")+" ]").join("\n");
      return block('<b>'+title+'</b><div class="spec-scroll"><table aria-label="'+title+'"><tbody>'+
        b.matrix.map(row=>"<tr>"+row.map(x=>"<td>"+number(x)+"</td>").join("")+"</tr>").join("")+'</tbody></table></div>',"spec-matrix");
    }
    return block(b.text,b.style);
  }
