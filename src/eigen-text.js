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
    if(realIndex>0&&!f.poly.some(tooLarge)&&typeof spectralDisplay==="function"){
      const equation=spectralDisplay({coeffs:f.poly,title:"f(λ)"},true).replace(/^f\(λ\) = /,"")+" = 0";
      return {value:"方程的第 "+realIndex+" 小实根",note:equation};
    }
    return null;
  }
