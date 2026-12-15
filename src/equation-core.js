/* 稀疏多元多项式。单项式按未知数顺序作字典序比较。消元只保留有理数或可精确计算的常数。 */
const EquationMath=(()=>{
  "use strict";
  const {Q,ZERO,ONE,fmt,parse,normalize,display}=StudyMath;
  const R=AlgebraRoots;
  // 不允许浮点中间值进入符号消元。回代中无法继续精确计算的分支单独作数值检验。
  const symbolic=x=>x instanceof StudyMath.Exact;
  function coefficient(op,x,y){
    if(!symbolic(x)&&!symbolic(y))return op==="+"?x.add(y):op==="-"?x.sub(y):op==="*"?x.mul(y):x.div(y);
    const r=StudyMath.binary(op,x,y);
    if(typeof r==="number"||symbolic(r)&&!r.number())throw Error("系数不能继续精确化简，请先合并根式或简化分母。");
    return r;
  }
  const times=(x,y)=>coefficient("*",x,y),divide=(x,y)=>coefficient("/",x,y);
  const maxRows=12,maxVariables=8,maxDegree=32;
  const supers=n=>String(n).replace(/\d/g,d=>"⁰¹²³⁴⁵⁶⁷⁸⁹"[d]);
  const rel=(name,s)=>name+(s.startsWith("≈")?" ":" = ")+s;
  function split(input){
    return (Array.isArray(input)?input:[input]).flatMap(s=>String(s).split(/[\n\r;,，；]+/))
      .map(s=>s.trim()).filter(Boolean);
  }
  function solve(input){
    R.reset();
    const lines=split(input),letters=new Set(),steps=[];
    const step=(title,body)=>steps.push([title,body]);
    if(!lines.length)throw Error("请至少输入一条方程，例如 x² + y² = 25。");
    if(lines.length>maxRows)throw Error("一次最多输入 "+maxRows+" 条方程。");
    function at(i,fn){try{return fn();}catch(e){throw Error("第 "+(i+1)+" 条方程有误。"+e.message);}}
    const trees=lines.map((line,i)=>at(i,()=>{
      const parts=normalize(line).split("=");
      if(parts.length>2||parts.some(p=>!p.trim()))throw Error("等号两侧都要有式子，每行只写一个等号。");
      return parts.map(src=>{const a=parse(src);a.names.forEach(k=>letters.add(k));return a.tree;});
    }));
    const vars=[...letters].sort((a,b)=>a.localeCompare(b,"en",{numeric:true})),n=vars.length;
    if(n>maxVariables)throw Error("最多支持 "+maxVariables+" 个未知数。请检查字母或分步消元。");
    const base="0".repeat(n),keys=vars.map((_,i)=>base.slice(0,i)+"1"+base.slice(i+1));
    const deg=(key,i)=>key.charCodeAt(i)-48;
    const keyFor=f=>keys.map((_,i)=>String.fromCharCode(48+f(i))).join("");
    const total=key=>{let m=0;for(let j=0;j<n;j++)m+=deg(key,j);return m;};
    const mon=(key,q)=>q.zero?new Map():new Map([[key,q]]);
    const constant=q=>mon(base,q);
    const coeff=(p,key)=>p.get(key)||ZERO;
    const lead=p=>{let h;for(const k of p.keys())if(h===undefined||k>h)h=k;return h;};
    const onlyNum=p=>!p.size||p.size===1&&p.has(base);
    const makeKey=(k,h)=>keyFor(i=>deg(k,i)+deg(h,i));
    const divides=(a,b)=>{for(let j=0;j<n;j++)if(a[j]>b[j])return false;return true;};
    const difference=(a,b)=>keyFor(i=>deg(a,i)-deg(b,i));
    function addTerm(p,k,q){
      if(q.zero)return;
      if(p.has(k))q=coefficient("+",q,p.get(k));
      if(q.zero)p.delete(k);else p.set(k,q);
      if(p.size>1200)throw Error("展开后的项数过多，请先合并或简化多项式。");
    }
    function accumulate(p,q,k=base,c=ONE){
      R.tick(q.size*4);
      for(const [h,v] of q){
        const key=k===base?h:makeKey(k,h);
        if(total(key)>2*maxDegree)throw Error("中间多项式的次数过高，请先减少未知数。");
        addTerm(p,key,times(c,v));
      }
      return p;
    }
    function product(p,q){
      const result=new Map();
      for(const [k,c] of p)accumulate(result,q,k,c);
      return result;
    }
    function compile(t){
      if(t.op==="num")return constant(t.v);
      if(t.op==="var")return mon(keys[vars.indexOf(t.name)],ONE);
      if(t.op==="fn"||t.op==="!"||t.op==="const"){
        let x;
        try{x=StudyMath.evaluate(t);}catch(_){}
        if(x instanceof Q||symbolic(x))return constant(x);
        throw Error("请使用可精确计算常数的多项式。含未知数的根号、三角函数或对数可在函数图像中查看。");
      }
      const a=compile(t.a);
      if(t.op==="neg")return accumulate(new Map(),a,base,ONE.neg());
      const b=compile(t.b);
      if(t.op==="+"||t.op==="-")return accumulate(a,b,base,t.op==="+"?ONE:ONE.neg());
      if(t.op==="*")return product(a,b);
      if(t.op==="/"){
        if(!onlyNum(b))throw Error("分母中不能含未知数。请先记录非零条件，再通分求解。");
        return accumulate(new Map(),a,base,divide(ONE,coeff(b,base)));
      }
      const power=coeff(b,base);
      if(!onlyNum(b)||power.d!==1n||power.n<0n||power.n>BigInt(maxDegree))
        throw Error("多项式的指数需要是 0 到 "+maxDegree+" 的整数。");
      let result=constant(ONE),f=a,k=Number(power.n);
      while(k){if(k%2)result=product(result,f);k=Math.floor(k/2);if(k)f=product(f,f);}
      return result;
    }
    const raw=trees.map(([lhs,rhs],i)=>at(i,()=>{
      const p=compile(lhs);if(rhs)accumulate(p,compile(rhs),base,ONE.neg());
      if([...p.keys()].some(k=>total(k)>maxDegree))throw Error("展开后的总次数不能超过 "+maxDegree+"。");
      if([...p.values()].some(q=>!Number.isFinite(q.number())||q.number()===0))
        throw Error("系数超出图形和数值复核的范围，请等比例缩小或放大。");
      return p;
    }));
    const max=Math.max(0,...raw.flatMap(p=>[...p.keys()].map(total)));
    function describe(p,equal=false){
      const sorted=[...p.keys()].sort().reverse();
      let approx=false;
      const s=sorted.slice(0,35).map((k,j)=>{
        const v=p.get(k),sign=v.sign<0?j?" − ":"−":j?" + ":"";
        const power=vars.map((name,i)=>{const e=deg(k,i);return e?name+(e===1?"":supers(e)):"";}).join("");
        let factor=power&&v instanceof Q&&v.abs().eq(ONE)?"":display(v.abs(),38);
        if(symbolic(v)&&v.terms.length>1&&!factor.startsWith("≈"))factor="("+factor+")";
        if(factor.startsWith("≈")){approx=true;factor=factor.slice(2);}
        return sign+factor+power;
      }).join("")||"0";
      if(sorted.length>35)return s+" …";
      return (approx?"系数取近似值　":"")+s+(equal?" = 0":"");
    }
    const graph=n>2?[]:raw.map(p=>[...p].map(([k,v])=>[v.number(),deg(k,0)||0,deg(k,1)||0]));
    const result={vars,max,steps,graph,equations:raw.map(p=>describe(p,true)),points:[],complex:[],family:[],note:""};
    function finish(kind,header,note=""){
      result.definitions=R.definitions();
      if(result.definitions.length){
        const i=steps.findIndex(([title])=>title.includes("回代")||title.includes("代回检验"));
        steps.splice(i<0?steps.length:i,0,["确定精确实根",result.definitions.join("\n\n")]);
      }
      return Object.assign(result,{kind,header,note});
    }
    const active=raw.filter(p=>p.size);
    step("移项并合并同类项",result.equations.join("\n"));
    if(!active.length)return finish("family",n?"任意实数都满足":"恒等式",n?vars.join("、")+" 可独立取任意实数。":"左右两边相等。");
    if(active.some(onlyNum)){
      step("检查矛盾",describe(active.find(onlyNum),true)+" 不成立。");
      return finish("none","无解","移项后出现非零常数等于零。");
    }
    function check(row){
      let residual=0,precise=true;
      for(const p of active){
        let value=ZERO,scale=0;
        for(const [k,c] of p){
          let item=c;
          for(let i=0;i<n;i++)if(deg(k,i))item=R.mul(item,R.pow(row[i],deg(k,i)));
          value=R.add(value,item);scale+=Math.abs(R.num(item));
        }
        if(R.exact(value)){if(!R.isZero(value))return null;}
        else{
          precise=false;
          const ratio=Math.abs(value)/(scale||1);
          if(!Number.isFinite(ratio)||ratio>2e-8)return null;
          residual=Math.max(residual,ratio);
        }
      }
      return {precise,residual};
    }
    function save(row,mult){
      const values=row.map(R.num);
      if(!values.every(Number.isFinite))throw Error("解的数值过大，无法复核。请缩小系数。");
      const proof=check(row);
      if(!proof)return false;
      const labels=row.map((x,j)=>rel(vars[j],R.text(x)));
      const exact=proof.precise&&!labels.some(s=>s.includes("≈"));
      const decimal=labels.some(t=>/[α√∛∜π]|cos\(/.test(t))?values.map((v,i)=>vars[i]+" ≈ "+fmt(v)).join("，"):"";
      result.points.push({labels,values,sources:row.map(R.source),decimal,exact,mult:mult||1,residual:proof.residual});
      if(result.points.length>256)throw Error("实数解超过 256 组，请拆开方程组计算。");
      return true;
    }
    function linear(){
      const m=active.map(p=>[...keys.map(k=>coeff(p,k)),coeff(p,base).neg()]);
      const pivots=[],ops=[];
      let r=0;
      for(let col=0;col<n&&r<m.length;col++){
        const k=m.findIndex((row,i)=>i>=r&&!row[col].zero);
        if(k<0)continue;
        if(k!==r){[m[r],m[k]]=[m[k],m[r]];ops.push("交换第 "+(k+1)+"、"+(r+1)+" 行");}
        const d=m[r][col];
        if(!(d instanceof Q&&d.eq(ONE))){m[r]=m[r].map(x=>divide(x,d));ops.push("第 "+(r+1)+" 行除以 "+display(d));}
        for(let j=0;j<m.length;j++){
          if(j===r||m[j][col].zero)continue;
          const v=m[j][col];
          m[j]=m[j].map((x,i)=>coefficient("-",x,times(v,m[r][i])));
          ops.push("R"+(j+1)+" ← R"+(j+1)+" − ("+display(v)+") R"+(r+1));
        }
        pivots.push(col);r++;
      }
      step("按列消元","未知数顺序为 "+vars.join("、")+"。"+(ops.length?"\n"+ops.join("\n"):"各主元列已经化简。"));
      step("得到行最简形",m.map(row=>"[ "+row.slice(0,-1).map(x=>display(x)).join("　")+"  │  "+display(row[n])+" ]").join("\n"));
      if(m.some(row=>row.slice(0,n).every(x=>x.zero)&&!row[n].zero))
        return finish("none","无解","出现形如 0 = 非零常数的行，各条件矛盾。");
      if(r<n){
        const free=vars.filter((_,i)=>!pivots.includes(i));
        result.family=pivots.map((j,i)=>{
          const rhs=constant(m[i][n]);
          for(let k=0;k<n;k++)if(!pivots.includes(k))addTerm(rhs,keys[k],m[i][k].neg());
          return vars[j]+" = "+describe(rhs);
        });
        step("写出通解",result.family.join("\n"));
        return finish("family","无穷多组解",free.join("、")+" 是自由变量，可独立取任意实数。");
      }
      if(!save(m.map(row=>row[n]).slice(0,n)))throw Error("线性方程组回代未通过，请检查输入。");
      step("代回原方程",result.points[0].labels.join("，")+"。对未舍入的结果，所有等式左右两边相等。");
      return finish("finite","唯一解");
    }
    if(max<=1)return linear();
    const makeMonic=p=>!p.size?p:accumulate(new Map(),p,base,divide(ONE,p.get(lead(p))));
    // 若一条二次约束为若干同号平方之和，用实数非负性先降次。
    function squares(p){
      if([...p.keys()].some(k=>total(k)>2))return [];
      let q=new Map(p),sign=0;const constraints=[];
      for(let j=0;j<n;j++){
        const pivot=coeff(q,makeKey(keys[j],keys[j]));
        if(pivot.zero)continue;
        if(sign&&sign!==pivot.sign)return [];
        sign=pivot.sign;
        const block=mon(keys[j],ONE),twice=times(pivot,new Q(2));
        for(const [k,v] of q)if(deg(k,j)===1)addTerm(block,difference(k,keys[j]),divide(v,twice));
        constraints.push(block);
        accumulate(q,product(block,block),base,pivot.neg());
      }
      if(!sign||!onlyNum(q)||coeff(q,base).sign*sign<0)return [];
      if(q.size)return [constant(ONE)];
      return constraints;
    }
    function reduce(poly,basis){
      const p=new Map(poly),out=new Map(),tops=basis.map(lead);
      while(p.size){
        R.tick(p.size+tops.length);
        const h=lead(p),c=p.get(h);
        const i=tops.findIndex(k=>divides(k,h));
        if(i<0){out.set(h,c);p.delete(h);}
        else accumulate(p,basis[i],difference(h,tops[i]),c.neg());
      }
      return out;
    }
    // Buchberger 消元，互素首项的 S 多项式可直接跳过。
    function basisOf(list){
      const basis=[],pairs=[],tops=[];
      function incorporate(poly){
        const r=makeMonic(reduce(poly,basis));
        if(!r.size)return false;
        if(onlyNum(r))return true;
        const h=lead(r);
        if(basis.length>=70||pairs.length>2200)throw Error("中间方程过多，请改换未知数名称调整消元顺序，或分步求解。");
        tops.forEach((k,i)=>{
          if(!keys.some((_,j)=>deg(h,j)&&deg(k,j)))return;
          const lcm=keyFor(j=>Math.max(deg(h,j),deg(k,j)));
          pairs.push({i,k:basis.length,lcm,degree:total(lcm)});
        });
        tops.push(h);basis.push(r);
        return false;
      }
      for(const p of list)if(incorporate(p))return [constant(ONE)];
      while(pairs.length){
        let best=0;
        for(let j=1;j<pairs.length;j++)if(pairs[j].degree<pairs[best].degree)best=j;
        const {i,k,lcm}=pairs.splice(best,1)[0];
        const s=accumulate(new Map(),basis[i],difference(lcm,tops[i]));
        accumulate(s,basis[k],difference(lcm,tops[k]),ONE.neg());
        if(incorporate(s))return [constant(ONE)];
      }
      const minimal=basis.filter((_,i)=>!tops.some((h,j)=>i!==j&&divides(h,tops[i])));
      return minimal.map((p,i)=>makeMonic(reduce(p,minimal.filter((_,j)=>j!==i))))
        .sort((a,b)=>lead(a)<lead(b)?1:-1);
    }
    function univariate(p,j,assigned){
      const a=[];
      for(const [key,c] of p){
        for(let k=0;k<j;k++)if(deg(key,k))return null;
        let q=c;
        for(let k=j+1;k<n;k++)if(deg(key,k))q=R.mul(q,R.pow(assigned[k],deg(key,k)));
        const i=deg(key,j);
        while(a.length<=i)a.push(ZERO);
        a[i]=R.add(a[i],q);
      }
      return R.trim(a);
    }
    function complexLabel(re,im){
      if(R.exact(re)&&R.exact(im)){
        const first=R.isZero(re)?"":R.text(re),negative=R.num(im)<0;
        const mag=R.text(negative?R.neg(im):im);
        const coefficient=mag==="1"?"":/ [−+] /.test(mag)&&!mag.startsWith("√(")?"("+mag+")":mag;
        if(!first.includes("≈")&&!mag.includes("≈"))return first+(first?negative?" − ":" + ":negative?"−":"")+coefficient+"i";
      }
      return "≈ "+fmt(R.num(re))+(R.num(im)<0?" − ":" + ")+fmt(Math.abs(R.num(im)))+"i";
    }
    if(n===1&&active.some(p=>[...p.values()].some(symbolic))){
      const normalized=active.map(p=>univariate(makeMonic(p),0,[])).sort((a,b)=>a.length-b.length);
      if(normalized.some(p=>p.some(symbolic))){
        const p=normalized[0],variable=vars[0];
        let values,numeric=false;
        if(p.length===2){
          values=[p[0].neg()];
          step("移项并除以一次项系数",rel(variable,R.text(values[0])));
        }else if(p.length===3){
          const [c,b]=p,h=divide(b.neg(),new Q(2)),d=coefficient("-",times(h,h),c);
          step("配方求解","("+variable+" − ("+R.text(h)+"))² "+rel("",R.text(d)).trim());
          values=R.backQuadratic(p);
        }else{
          numeric=true;
          values=R.numericRoots(p);
          step("分区间求实根","系数含不能约去的根式或常数。根据导数零点分段，在单调区间内二分求根。");
        }
        for(const x of values)save([x],p.length===3&&values.length===1?2:1);
        const count=result.points.length;
        step("代回原式检验","逐一检查全部 "+active.length+" 条方程，保留 "+count+" 个实根。");
        return finish(count?"finite":numeric?"uncertain":"none",count?count+" 个实根":numeric?"未确认实根":"无实根",
          numeric?"仅列出数值复核通过的近似实根，可能遗漏重根或间距很小的根。":"");
      }
      // 整式约去了公共的无理因子，仍按有理系数方程处理。
      for(let i=0;i<active.length;i++)active[i]=makeMonic(active[i]);
    }
    if(n===1){
      const polynomials=active.map(p=>univariate(p,0,[]));
      const p=polynomials.reduce(R.pgcd);
      const deg=p.length-1;
      if(polynomials.length>1){
        const common=new Map();
        p.forEach((x,i)=>addTerm(common,String.fromCharCode(48+i),x));
        step("求公共因式","同一个实数要让每一式都等于零。用多项式辗转相除，得到首一公因式 "+describe(makeMonic(common))+"。");
      }
      if(deg===0)return finish("none","无公共解","这些多项式没有非常数公因式。");
      if(deg===1)step("解一次因式","令公因式为 0，移项后除以一次项系数。");
      else if(deg===2){
        const [c,b,a]=p,d=b.mul(b).sub(new Q(4).mul(a).mul(c));
        step("计算判别式","a = "+display(a)+"，b = "+display(b)+"，c = "+display(c)+"。\nΔ = b² − 4ac "+(display(d).startsWith("≈")?"":"= ")+display(d)+"，"+
          (d.sign>0?"有两个不同实根。":d.zero?"有一个二重实根。":"有两个非实共轭根。"));
        step("代入求根公式",vars[0]+" = (−b ± √Δ) / (2a)");
      }else step("分离各个实根","先求多项式与导数的最大公因式，分出重根。对高次无重因子，用余式序列在各区间的符号变化数之差计根，二分缩小区间。");
      const {real,imag}=R.roots(p,true);
      for(const root of real){
        if(!save([root.x],root.mult))throw Error("分离出的实根未通过原式复核，可能有过于接近的根。请尝试简化系数。");
      }
      result.complex=imag.map(z=>({label:rel(vars[0],complexLabel(z.re,z.im)),mult:z.mult}));
      const complete=real.concat(imag).reduce((s,t)=>s+t.mult,0)===deg;
      if(real.length)step("代回检验",real.length+" 个不同实根均通过原式复核，重数按"+(polynomials.length>1?"公共因式":"原多项式")+"计算。");
      const info=complete?"":"部分非实根未通过数值复核，仅列出已确认的根。";
      return finish(real.length?"finite":"none",real.length?real.length+" 个实根":"无实根",info);
    }
    const extra=active.flatMap(squares);
    if(extra.length)step("利用平方非负性",extra.some(onlyNum)?"配方后，同号平方项与同号非零常数之和不可能等于 0。":
      "配方后，同号平方项之和为 0，每一项都必须为 0。\n"+extra.map(p=>describe(p,true)).join("\n"));
    const basis=basisOf([...extra,...active]);
    if(basis.some(onlyNum)){
      step("消元得到矛盾","把条件合并化简后得到 1 = 0。");
      return finish("none","无实数解","这些条件不能同时成立。");
    }
    step("逐个消去未知数","按 "+vars.join("、")+" 的顺序消元。用各式的首项相消，再用已有等式约去重复项，得到等价的多项式组。\n"+basis.map(p=>describe(p,true)).join("\n"));
    const isolated=keys.every((v,j)=>basis.some(p=>{const h=lead(p);return deg(h,j)===total(h)&&deg(h,j)>0;}));
    if(!isolated){
      // 可由其余量直接表示的未知数，与仍需满足的隐式约束分开呈现。
      for(const p of basis){
        if(p.size===1){
          const k=lead(p);
          if(total(k)>0){
            if(basis.length===1){
              result.family=[vars.filter((_,i)=>deg(k,i)>0).map(x=>x+" = 0").join(" 或 ")];
              return finish("family","无穷多组解","乘积为零时至少有一个因子为零，其余变量可自由取值。");
            }
          }
        }
      }
      const taken=new Set(),expressions=[];
      for(const p of basis){
        const candidate=keys.findIndex((v,j)=>!taken.has(j)&&p.has(v)&&[...p.keys()].every(h=>h===v||!deg(h,j)));
        if(candidate<0)break;
        const rhs=new Map(p),v=keys[candidate];rhs.delete(v);
        taken.add(candidate);
        expressions.push({candidate,rhs:accumulate(new Map(),rhs,base,divide(ONE.neg(),p.get(v)))});
      }
      if(expressions.length===basis.length&&expressions.every(e=>[...e.rhs.keys()].every(k=>![...taken].some(i=>deg(k,i))))){
        result.family=expressions.map(e=>vars[e.candidate]+" = "+describe(e.rhs));
        return finish("family","无穷多组解",vars.filter((_,i)=>!taken.has(i)).join("、")+" 可独立取任意实数。");
      }
      result.family=basis.map(p=>describe(p,true));
      return finish("implicit","得到隐式约束","消元后仍有变量未被确定，暂时不能枚举实数解。可补充独立条件或在下方图中观察。");
    }
    let branches=0,numeric=false,discard=false;
    const backSteps=[];
    function back(j,assigned){
      if(j<0){if(!save(assigned))discard=true;return;}
      if(++branches>1050)throw Error("回代分支过多，请增加限制条件或拆分方程组。");
      const possible=basis.map(p=>univariate(p,j,assigned)).filter(p=>p?.length);
      if(possible.some(p=>p.length===1&&R.exact(p[0])&&!R.isZero(p[0])))return;
      const candidates=possible.filter(p=>p.length>1).sort((p,q)=>p.length-q.length);
      if(!candidates.length){discard=true;return;}
      const rational=candidates.filter(p=>p.every(x=>x instanceof Q));
      let answers;
      if(rational.length){
        const common=rational.reduce(R.pgcd);
        answers=R.roots(common).real.map(r=>r.x);
      }else if(candidates[0].length===2){
        const [a,b]=candidates[0];answers=[R.div(R.neg(a),b)];
      }else if(candidates[0].length===3){
        answers=R.backQuadratic(candidates[0]);
      }else{
        numeric=true;answers=R.numericRoots(candidates[0]);
      }
      if(answers.some(x=>!R.exact(x)))numeric=true;
      if(backSteps.length<15){
        const given=assigned.slice(j+1).map((x,k)=>rel(vars[j+1+k],R.text(x))).join("，");
        const line=answers.length?answers.map(x=>rel(vars[j],R.text(x))).join(" 或 "):vars[j]+" 没有可用的实根";
        backSteps.push((given?"当 "+given+" 时，":"")+line+"。");
      }
      for(const x of answers){const row=assigned.slice();row[j]=x;back(j-1,row);}
    }
    back(n-1,Array(n));
    if(backSteps.length)step("从最后一个未知数开始回代",backSteps.join("\n")+(branches>backSteps.length?"\n其余分支按相同步骤回代。":""));
    result.points.sort((p,q)=>{for(let i=0;i<n;i++)if(p.values[i]!==q.values[i])return p.values[i]-q.values[i];return 0;});
    const count=result.points.length;
    if(!count&&(discard||numeric))return finish("uncertain","未确认实数解","数值回代没有找到通过复核的解，不能由此断言无解。");
    if(!count)return finish("none","无实数解","消元或逐项回代后，没有能同时满足这些方程的实数解。");
    step("逐式复核","将每组候选代回 "+raw.length+" 条原式。保留 "+count+" 组解。"+(numeric?"数值分支检查代入后的相对残差。":"按有理数、二次根式或代数数进行精确检验。"));
    return finish("finite",count+" 组实数解",numeric||discard?"含数值回代或未通过复核的分支，只显示已验证的解。":"");
  }
  return {solve,split,maxRows,maxVariables,maxDegree};
})();
