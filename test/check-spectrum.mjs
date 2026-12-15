// 特征值、特征空间、对角化及相似判断的独立回归验证。
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
let passed=0,failed=0;
function test(name,fn){
  try{fn();passed++;}
  catch(error){failed++;console.error("FAIL",name,error.message);}
}
const approx=(a,b,eps=1e-8)=>assert(Math.abs(a-b)<=eps*Math.max(1,Math.abs(b)),a+" ≠ "+b);
function closeArray(actual,expected){
  assert.equal(actual.length,expected.length);
  actual.forEach((x,i)=>approx(x,expected[i]));
}
function finish(){
  console.log(passed+" passed, "+failed+" failed");
  process.exitCode=failed?1:0;
}

const html=read("algebra.html");
const source=html.split("/* ==== ENGINE START ==== */")[1].split("/* ==== ENGINE END ==== */")[0];
const L=new Function(source+"\nreturn LinAlg;")();
const M=rows=>rows.map(r=>r.map(x=>L.F(x)));
const arr=(n,f)=>Array.from({length:n},(_,i)=>f(i));
const mat=(n,f)=>M(arr(n,i=>arr(n,j=>f(i,j))));
const diag=values=>mat(values.length,(i,j)=>i===j?values[i]:0);
const jordan=(n,eig,hops)=>mat(n,(i,j)=>i===j?eig:j===i+1&&hops.includes(i)?1:0);
function sameMat(A,B){assert.deepEqual(A.map(r=>r.map(String)),B.map(r=>r.map(String)));}
const vals=s=>s.roots.map(r=>[r.exact?.toString()||null,r.alg,r.geo]);
test("注入的是当前引擎和结果视图",()=>{
  assert(html.includes(read("src/spectrum.js").trimEnd()));assert(html.includes(read("src/eigen-text.js").trimEnd()));assert(html.includes(read("src/spectrum-ui.js").trimEnd()));
  for(const op of ["eig","evec","diag","sim"])assert(html.includes('data-op="'+op+'"'));
});
test("一阶分数",()=>assert.deepEqual(vals(L.spectrum(M([["-3/5"]]))),[["-3/5",1,1]]));
test("零阵六重根",()=>assert.deepEqual(vals(L.spectrum(diag([0,0,0,0,0,0]))),[["0",6,6]]));
test("三重根有足够特征向量",()=>{
  const s=L.spectrum(diag([2,2,2,-1,-1,7]));
  assert.deepEqual(vals(s),[["-1",2,2],["2",3,3],["7",1,1]]);
  assert(s.diagonalReal&&s.diagonalComplex);
});
test("三阶若尔当块",()=>{
  const s=L.spectrum(jordan(3,1,[0,1]));
  assert.deepEqual(vals(s),[["1",3,1]]);assert(!s.diagonalComplex&&!s.diagonalReal&&!s.decomposition);
  assert.deepEqual(s.minimal.map(String),["-1","3","-3","1"]);
});
test("几何重数不同的同阶重根",()=>{
  const s=L.spectrum(M([[2,1,0,0],[0,2,0,0],[0,0,3,0],[0,0,0,3]]));
  assert.deepEqual(vals(s),[["2",2,1],["3",2,2]]);
});
test("有理根精确回代",()=>{
  const r=L.spectrum(diag(["1/3","-4/7","1/9999",5,12,"3/5"]));
  assert.deepEqual(r.roots.map(a=>String(a.exact)),["-4/7","1/9999","1/3","3/5","5","12"]);
});
test("相近的特征值不能合并",()=>{
  const s=L.spectrum(diag(["0.0001","0.00010001",1]));
  assert.equal(s.roots.length,3);assert(s.diagonalReal);assert(s.roots[0].re!==s.roots[1].re);
});
test("旋转块",()=>{
  const s=L.spectrum(M([[0,-1],[1,0]]));
  assert(!s.diagonalReal&&s.diagonalComplex);closeArray(s.roots.map(r=>r.im),[-1,1]);
});
test("重根复数域",()=>{
  const s=L.spectrum(M([[0,-1,0,0],[1,0,0,0],[0,0,0,-1],[0,0,1,0]]));
  assert(!s.diagonalReal&&s.diagonalComplex);assert(s.roots.every(x=>x.alg===2&&x.geo===2));
});
test("复重根缺少特征向量",()=>{
  const s=L.spectrum(M([[0,-1,1,0],[1,0,0,1],[0,0,0,-1],[0,0,1,0]]));
  assert(!s.diagonalComplex);assert(s.roots.every(x=>x.alg===2&&x.geo===1));
});
test("无理实根",()=>{
  const s=L.spectrum(M([[1,1],[1,0]]));assert(s.diagonalReal);
  closeArray(s.roots.map(x=>x.re),[(1-Math.sqrt(5))/2,(1+Math.sqrt(5))/2]);
  assert(s.roots.every(r=>!r.exact));
});
test("三次根有实有虚",()=>{
  const s=L.spectrum(M([[0,1,0],[0,0,1],[1,0,0]]));
  assert.equal(s.roots.length,3);closeArray(s.roots.map(x=>x.im),[-Math.sqrt(3)/2,Math.sqrt(3)/2,0]);
});
test("不同阶方阵不相似",()=>assert.equal(L.similarity(diag([3]),diag([3,3])).reason,"order"));
test("两个矩阵的特征多项式不同",()=>{
  const r=L.similarity(diag([1,2]),diag([1,3]));assert(!r.similar&&!r.sameChar);
});
test("同一特征多项式但不同最小多项式",()=>{
  const r=L.similarity(diag([1,1]),jordan(2,1,[0]));assert(!r.similar&&r.sameChar);
});
test("同秩、同特征与最小多项式、不同若尔当块",()=>{
  const A=jordan(6,1,[0,1,3]),B=jordan(6,1,[0,1,3,4]);
  const r=L.similarity(A,B);assert(!r.similar&&r.sameChar);
  assert.deepEqual(r.a.minimal.map(String),r.b.minimal.map(String));assert.equal(L.rank(A),L.rank(B));
});
test("非方阵",()=>assert.throws(()=>L.spectrum(M([[1,2]])),/方阵/));
test("超出六阶",()=>assert.throws(()=>L.spectrum(L.eyeFrac(7)),/6/));
test("符号主元有中文提示",()=>assert.throws(()=>L.spectrum([[L.val("x")]]),/符号|字母/));
const m=x=>x instanceof L.Frac?[x.toNumber(),0]:[x.re,x.im];
const plus=([a,b],[c,d])=>[a+c,b+d],times=([a,b],[c,d])=>[a*c-b*d,a*d+b*c];
function product(A,B,i,j){return A[i].reduce((acc,x,k)=>plus(acc,times(m(x),m(B[k][j]))),[0,0]);}
function inspect(A){
  const s=L.spectrum(A);
  assert(!s.warning,s.warning);
  assert.equal(s.roots.reduce((a,r)=>a+r.alg,0),A.length);
  approx(s.roots.reduce((a,r)=>a+r.re*r.alg,0),L.trace(A).toNumber());
  for(const r of s.roots){
    assert.equal(r.basis.length,r.geo);
    for(const v of r.basis){
      assert(v.some(x=>Math.hypot(...m(x))>1e-9));
      v.forEach((x,i)=>closeArray(product(A,v.map(y=>[y]),i,0),times(m(x),[r.re,r.im])));
    }
  }
  if(!s.diagonalComplex)return;
  const {P,D,Pinv,exact}=s.decomposition;
  if(exact){sameMat(L.matMul(A,P),L.matMul(P,D));sameMat(L.matMul(P,Pinv),L.eyeFrac(A.length));}
  else for(let i=0;i<A.length;i++)for(let j=0;j<A.length;j++){
    closeArray(product(A,P,i,j),product(P,D,i,j));
    closeArray(product(P,Pinv,i,j),[+(i===j),0]);
  }
}
let seed=36023;
const dice=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)%9)-4;
for(let n=1;n<=6;n++){
  for(let k=0;k<7;k++)test(n+" 阶 AP=PD 与逆矩阵回代 "+k,()=>inspect(mat(n,()=>dice())));
  test(n+" 阶相似变换证明",()=>{
    const A=mat(n,()=>dice()),X=mat(n,(i,j)=>i===j?1:i<j?dice():0),B=L.matMul(L.inverse(X),L.matMul(A,X));
    const r=L.similarity(A,B);assert(r.similar&&r.P&&!L.det(r.P).isZero());sameMat(L.matMul(A,r.P),L.matMul(r.P,B));
  });
}
const eigenLabel=new Function("L","S","SUBS",read("src/eigen-text.js")+"\n"+read("src/spectrum-ui.js")+"\nreturn exactEigenText;")(L,{dec:false},"₀₁₂₃₄₅₆");
test("三实根的精确角度、相位和近似值一一对应",()=>{
  const s=L.spectrum(M([[0,0,-140],[1,0,11],[0,1,9]]));
  const theta=Math.acos(-159/76*Math.sqrt(3/38))/3;
  assert.deepEqual(s.characteristic.map(String),["140","-11","-9","1"]);
  assert.deepEqual(s.roots.map(r=>r.symbolic.turn),[1,-1,0]);
  s.roots.forEach((r,i)=>{
    const label=eigenLabel(r),phase=[" + 2π/3"," − 2π/3",""][i];
    assert.equal(label.note,"θ = ⅓ arccos((−159/76)√(3/38))");
    assert.equal(label.value,"3 + 2√(38/3) cos(θ"+phase+")");
    const x=3+2*Math.sqrt(38/3)*Math.cos(theta+r.symbolic.turn*2*Math.PI/3);
    approx(r.re,x,1e-12);approx(x**3-9*x**2-11*x+140,0,1e-10);
  });
});
test("二次根的根式和共轭方向",()=>{
  for(const [m,labels] of [[2,["−√2","√2"]],[-1,["−i","i"]]]){
    assert.deepEqual(L.spectrum(M([[0,m],[1,0]])).roots.map(r=>eigenLabel(r).value),labels);
  }
});
test("一实两虚的三次根显示实立方根及共轭分支",()=>{
  const {roots}=L.spectrum(M([[0,0,2],[1,0,0],[0,1,0]]));
  for(const r of roots){
    const label=eigenLabel(r);
    assert.match(label.note,/∛/);assert.equal(r.symbolic.sign,Math.sign(r.im));
    assert.equal(label.value.endsWith("i"),!!r.im);
  }
});
finish();
