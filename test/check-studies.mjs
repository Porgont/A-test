// 数学工作区回归。直接执行仓库里的计算引擎，独立对照分式、消元、根的隔离区间及几何恒等式。
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import Calc from "../src/calc-core.mjs";
import {math,registry,route} from "./registry.mjs";
const read=name=>readFileSync(new URL("../"+name,import.meta.url),"utf8");
const code="study-math equation-roots equation-core geo-values geometry-core plane-core plane-curves sequence-core stats-exact".split(" ")
  .map(id=>read("src/"+id+".js")).join("\n");
const {M,E,S,P,G,C,X,A}=new Function(code+"\nreturn {M:StudyMath,E:EquationMath,S:SeriesMath,P:PlaneMath,G:SpaceMath,C:PlaneCurves,X:GeoValues,A:StatValues};")();
const {Q,ONE,ZERO}=M;
let pass=0,fail=0;
function test(name,fn){
  try{fn();pass++;}
  catch(e){console.error(name,e.stack);fail++;}
}
const eq=assert.deepEqual;
const near=(x,y,epsilon=1e-10)=>assert.ok(Math.abs(x-y)<epsilon*Math.max(1,Math.abs(y)),x+" 与 "+y+" 的误差超限");
const numeric=text=>M.evaluate(M.parse(text,{constants:true}).tree);
const labels=s=>E.solve(s).points.map(p=>p.labels);
const formula=text=>({kind:"formula",text});
const intersect=(a,b)=>C.query({source:formula(a),other:formula(b)});
const solve=(s,p,options={})=>C.query({source:formula(s),points:p,...options});
const stats=r=>Object.fromEntries(r.stats||r.info);
const plane=(type,points,src)=>P.measure(type,points,"ABCDEFGHIJKLMNOPQRSTUVWXYZ".slice(0,points.length).split(""),src);
const readSeries=options=>S.record(S.compute(options),options.n);

for(const [s,t] of [
  ["0.1+0.2","3/10"],["1/10000","1/10000"],["2/20000","1/10000"],["3e-2","3/100"],
  ["(sqrt(2)+1)(sqrt(2)-1)","1"],["sqrt(3+2sqrt(2))","1 + √2"],["sqrt(18)/3","√2"],
  ["√2·√3","√6"],["−√2+√3","−√2 + √3"],["√2/2","√2/2"],["√(2)π","√2π"],["sqrt(5/8)","√10/4"],["(3/2)⁻²","4/9"],["(-2)^3","−8"],["-2²","−4"],
  ["sqrt(2)*sqrt(3)","√6"],["1/(1+sqrt(2))","−1 + √2"],["sin(pi/6)","1/2"],
  ["cos(π/4)","√2/2"],["tan(π/3)","√3"],["csc(π/2)","1"],["cot(pi/4)","1"],
  ["sec(pi/3)","2"],["asin(1/2)","π/6"],["acos(-1)","π"],["atan(1)","π/4"],
  ["ln(e)","1"],["sqrt(pi²)","π"],["exp(2)*exp(-2)","1"],["5!","120"]
])test("精确值 "+s,()=>{
  const q=numeric(s);eq(M.display(q),t);eq(M.display(numeric(M.asInput(q))),t);
});
for(const s of ["1/10001","√(2)/10001","sin(1)","ln(2)","1e-500"])test("保留近似标记 "+s,()=>assert.match(M.display(numeric(s)),/^≈ /));
for(const s of ["sin(","sqrt(-1)","1/0","ln(0)","tan(π/2)","csc(π)","1.2.3","3 2","1;alert(1)","x.constructor","(2+3","1e9999"])test("非法表达式 "+s,()=>assert.throws(()=>numeric(s),/[\u4e00-\u9fa5]/));
test("手动调整参数后清除原来的精确解",()=>{
  const a={},n=Math.sqrt(2);
  X.assign(a,"t",n,"sqrt(2)");eq(X.text(X.envValues(a).t),"√2");
  X.assign(a,"t",.25);eq(X.text(X.envValues(a).t),"1/4");
  X.assign(a,"t",n,"");assert.match(X.text(X.envValues(a).t),/^≈/);
});

for(const [s,t] of [
  ["x²=2",[["x = −√2"],["x = √2"]]],
  ["x²+x-1=0",[["x = (−1 − √5)/2"],["x = (−1 + √5)/2"]]],
  ["x^3-2",[["x = ∛2"]]],["(x²-2)(x²-3)=0",[["x = −√3"],["x = −√2"],["x = √2"],["x = √3"]]],
  ["3x + 2y=2; x-y=1",[["x = 4/5","y = −1/5"]]],
  ["x²+y²=0",[["x = 0","y = 0"]]],["x²+y²=2;x=y",[["x = −1","y = −1"],["x = 1","y = 1"]]],
  ["x²=1;x²+x=0",[["x = −1"]]],["3x₁+x₂=1；x₁-x₂=2",[["x1 = 3/4","x2 = −5/4"]]],
  ["x²=π",[["x = −√(π)"],["x = √(π)"]]],["√(2)x=1",[["x = √2/2"]]],
  ["x+y=π;x-y=π/2",[["x = 3π/4","y = π/4"]]],
  ["y=√(2)x;x²+y²=9",[["x = −√3","y = −√6"],["x = √3","y = √6"]]],
  ["sin(π/6)x=1",[["x = 2"]]],["x²+√(2)x=0",[["x = −√2"],["x = 0"]]],
  ["√(2)x³=2√(2)",[["x = ∛2"]]]
])test("精确求解 "+s,()=>{eq(labels(s),t);assert.ok(E.solve(s).points.every(p=>p.exact));});
for(const [s,k] of [
  ["x+y=1;x+y=2","none"],["x²+y²+1=0","none"],["x²=-1","none"],["1=2","none"],
  ["1=1","family"],["2x+3y=1","family"],["y=x²","family"],["xy=0","family"],["x²+y²=1","implicit"]
])test("区分解集 "+s,()=>eq(E.solve(s).kind,k));
test("重根",()=>eq(E.solve("(x-2)^2*(x+1)^3").points.map(p=>p.mult),[3,2]));
test("实系数的共轭复根",()=>eq(E.solve("x^2+2=0").complex.map(p=>p.label),["x = −√2i","x = √2i"]));
test("双二次方程的非实根可用整数表示",()=>{
  eq(E.solve("x⁴+4").complex.map(q=>q.label),["x = −1 − i","x = −1 + i","x = 1 − i","x = 1 + i"]);
});
test("双二次方程的非实根可用根式表示",()=>{
  const r=E.solve("x⁴+1");eq(r.complex.length,4);
  for(const q of r.complex){assert.match(q.label,/√2\/2/);assert.doesNotMatch(q.label,/≈/);}
});
test("三次方程的共轭复根保留精确表达式",()=>{
  const r=E.solve("x³−2");eq(r.complex.length,2);
  assert.match(r.definitions.join(""),/α₁ = ∛2/);
  for(const q of r.complex){assert.match(q.label,/α₁/);assert.doesNotMatch(q.label,/≈/);}
});
test("三元三次全部排列",()=>{
  const r=E.solve("x+y+z=6;xy+yz+zx=11;xyz=6");
  eq(r.points.map(p=>p.values.join("")),["123","132","213","231","312","321"]);
  assert.ok(r.points.every(p=>p.exact));
});
test("三次三实根的三角表示",()=>{
  const r=E.solve("x^3-3x+1");eq(r.points.length,3);
  for(const p of r.points){assert.match(p.labels[0],/arccos/);near(p.values[0]**3-3*p.values[0]+1,0);}
});
test("五次实根以整系数多项式和隔离区间定义",()=>{
  const r=E.solve("x^5-x-1");eq(r.points.length,1);eq(r.points[0].labels,["x = α₁"]);
  assert.match(r.definitions.join(""),/T⁵ − T − 1 = 0[^]*\(1, 2\)/);
});
test("回代中的嵌套根号",()=>{
  const r=E.solve("y=x²+1;x²+y²=9");
  eq(r.points[1].labels,["x = √((−3 + √41)/2)","y = (−1 + √41)/2"]);
  assert.ok(r.points.every(p=>p.exact));
});
test("解的分母大于一万必须标明近似",()=>assert.match(labels("10001x=1")[0][0],/x ≈/));
for(const s of ["","x==2","x=1=","x^-1=0","3/x=5","sqrt(x)=1","sin(x)=0","x^33=2","x^y=2","a+b+c+d+e+f+g+h+i=1",Array(13).fill("x=0").join(";")])
  test("不支持的方程 "+s,()=>assert.throws(()=>E.solve(s),/[\u4e00-\u9fa5]/));

const parabola="y = 0.78x² + x + 1",circle="x² + y² = 9";
for(const order of [[parabola,circle],[circle,parabola]])test("二次曲线与圆的精确交点 "+order[0],()=>{
  const r=intersect(...order),s=r.definitions.join("\n");
  eq(r.answers.length,2);eq(r.numeric,false);
  assert.match(s,/1521T⁴ \+ 3900T³ − 26278T² − 40100T \+ 138301 = 0/);
  assert.match(s,/\(2\.2, 2\.3\)[^]*\(2\.8, 2\.9\)/);
  assert.match(s,/∛\(223775291155616\/27 \+ √\(319988488985750000000000\/3\)\)/);
  const p=223775291155616/27,q=Math.sqrt(319988488985750000000000/3);
  const u=Math.sqrt(Math.cbrt(p+q)+Math.cbrt(p-q)+60056/3);
  for(const [i,item] of r.answers.entries()){
    const {x,y}=item.values,a="α"+"₁₂"[i];
    eq(item.label,"x = (39"+a+"² + 50"+a+" − 401)/50，y = "+a);
    near(y,(u+(2*i-1)*Math.sqrt(60056-u*u+250000/u)-50)/78);
    near(y,.78*x*x+x+1);near(x*x+y*y,9);near(x,(39*y*y+50*y-401)/50);
    assert.match(item.decimal,/x ≈ .*y ≈/);
  }
  const back=r.steps.find(([t])=>t.includes("回代"))[1];
  assert.match(back,/y = α₁/);assert.doesNotMatch(back,/≈/);
});

for(const [s,p,labels] of [
  ["y=ax","(sqrt(2), (1))",["a = √2/2"]],
  ["y=ax+b","(sqrt(2)),(1);-sqrt(2),2",["a = −√2/4，b = 3/2"]],
  ["y=ax²+bx+c","-1,2\n0,1;2,5",["a = 1，b = 0，c = 1"]],
  ["y=a*sin(x)","π/4,1",["a = √2"]],
  ["y=x/a","3,2",["a = 3/2"]],
  ["y=a²x","2,4",["a = −√2","a = √2"]]
])test("代入已知点 "+s,()=>eq(solve(s,p).answers.map(r=>r.label),labels));
test("固定其他参数",()=>eq(solve("y=ax+b","1,5",{key:"a",values:{b:2}}).answers[0].label,"a = 3"));
test("通分后排除零分母",()=>eq(solve("y=(a^2-1)/(a-1)","0,2").answers,[]));
test("参数条件不足",()=>assert.match(solve("y=ax+b","1,3").message,/独立/));
test("数值输入不改写成精确分数",()=>{
  const r=solve("y=ax","≈1.41421356,1");eq(r.numeric,true);assert.match(r.answers[0].label,/≈/);
  assert.doesNotMatch(JSON.stringify(r.steps),/141421356/);
});
test("一元三角参数数值搜索",()=>{
  const r=solve("y=sin(ax)","1,1/2",{lo:-10,hi:10});
  eq(r.answers.length,7);eq(r.numeric,true);assert.match(r.message,/可能漏/);
  for(const item of r.answers)near(Math.sin(item.values.a),.5);
});
test("多曲线批量输入",()=>eq(C.fromText("x²; x=y²；sin(x)\nf(x)=ax+b").map(c=>c.dependent),["y","x","y","y"]));
test("显式与隐式曲线相切只产生一个交点",()=>eq(intersect("y=3",circle).answers.map(t=>t.label),["x = 0，y = 3"]));
test("非相交曲线",()=>eq(intersect("x²+y²=1","x²+y²=4").answers,[]));
test("互相重合的曲线",()=>assert.match(intersect("x²","y=x²").message,/公共/));
test("旋转椭圆取景范围",()=>{
  const r=C.inspect(C.fromText("x²+y²+xy=4")[0],{});
  near(r.fit[0][0],-4/Math.sqrt(3));near(r.fit[1][1],4/Math.sqrt(3));
});
test("圆的完整边界",()=>eq(C.inspect(C.fromText(circle)[0],{}).fit,[[-3,-3],[3,3]]));
test("移动圆心与根式半径",()=>{
  const c=C.build({kind:"circle",fields:{h:"1/3",k:-1,r:"sqrt(2)"}}),r=C.inspect(c,{});
  eq(r.equation,"(x − 1/3)² + (y + 1)² = 2");assert.match(stats(r).面积,/^2π/);
  assert.ok(c.accepts(1/3+Math.SQRT2,-1,{}));
});
for(const axis of ["x","y"])test("椭圆全轴长与焦点方向 "+axis,()=>{
  const c=C.build({kind:"ellipse",axis,fields:{L:8,S:4}}),r=C.inspect(c,{});
  eq([r.a,r.b],[4,2]);near(r.c,Math.sqrt(12));eq(r.vertical,axis==="y");
  assert.match(stats(r)["焦距 2c"],/^4√3/);assert.match(stats(r)["离心率 e"],/^√3\/2/);
  assert.match(stats(r).面积,/^8π/);
  assert.ok(c.accepts(...r.map(4,0),{}));assert.ok(c.accepts(...r.map(0,2),{}));
});
test("椭圆反求轴长，舍去负根",()=>{
  const r=C.query({source:{kind:"ellipse",fields:{L:"a",S:4}},points:"4,0"});
  eq(r.answers.map(p=>p.label),["a = 8"]);
});
for(const axis of ["left","right","up","down"])test("抛物线开口 "+axis,()=>{
  const c=C.build({kind:"parabola",axis,fields:{h:1,k:2,f:3}}),r=C.inspect(c,{});
  assert.ok(c.accepts(...r.map(r.a,6),{}));near(Math.abs(r.a),3);
  eq(Math.sign(r.a),["left","down"].includes(axis)?-1:1);eq(r.lines.length,1);
});
test("双曲线的渐近线",()=>{
  const c=C.build({kind:"hyperbola",axis:"y",fields:{L:6,S:4}}),r=C.inspect(c,{});
  assert.match(stats(r)["渐近线"],/x = ±2\/3 y/);eq(r.lines.length,2);near(r.c,Math.sqrt(13));
});
for(const [s,re] of [["",/解析式/],["z=1",/x 或 y/],["x==1",/等号/],["x²\nsin(",/第 2 条/],[Array(21).fill("x=2").join(";"),/20/]])
  test("无效曲线 "+s,()=>assert.throws(()=>C.fromText(s),re));
for(const [kind,fields] of [["circle",{r:-1}],["parabola",{f:0}],["ellipse",{L:2,S:4}],["ellipse",{L:4,S:4}],["hyperbola",{L:-1}]])
  test("不合法的预设 "+kind+JSON.stringify(fields),()=>assert.throws(()=>C.inspect(C.build({kind,fields}),{})));

test("点距与中点",()=>{
  const r=plane("pair",[[0,0],[1,1]]);eq(r.title,"AB 长度 √2");eq(stats(r)["中点 M"],"(1/2, 1/2)");
});
test("角与三角函数",()=>{
  const r=plane("angle",[[1,0],[0,0],[1,1]]);assert.match(r.title,/45°/);eq(stats(r)["sin θ"],"√2/2");
});
test("垂直与交点",()=>{
  const r=plane("lines",[[0,0],[2,1],[0,2],[1,0]]);assert.match(r.title,/垂直/);eq(stats(r)["交点 I"],"(4/5, 2/5)");
});
test("点线距离",()=>eq(plane("distance",[[1,0],[0,0],[1,1]]).title,"点线距离 √2/2"));
test("等边三角形四心重合",()=>{
  const r=plane("triangle",[[0,0],[2,0],[1,Math.sqrt(3)]],[[0,0],[2,0],[1,"sqrt(3)"]]);
  assert.match(r.detail,/面积 √3/);
  for(const key of ["重心 G","外心 O","内心 I","垂心 H"])eq(stats(r)[key],"(1, √3/3)");
});
test("多边形面积及形心",()=>{
  const r=plane("polygon",[[0,0],[3,0],[3,2],[0,2]]);eq(r.title,"面积 6");eq(stats(r)["形心 G"],"(3/2, 1)");
});
test("不允许自交多边形",()=>assert.throws(()=>plane("polygon",[[0,0],[3,2],[3,0],[0,2]])));
test("不允许共线三角形",()=>assert.throws(()=>plane("triangle",[[0,0],[1,1],[2,2]])));
test("两点作圆",()=>eq(stats(plane("circle",[[0,0],[1,1]])).面积,"2π"));
test("三点作圆",()=>eq(stats(plane("circum",[[0,0],[1,0],[0,1]]))["圆心 O"],"(1/2, 1/2)"));
test("圆与直线的弦长",()=>eq(stats(plane("circleLine",[[0,0],[0,2],[-1,1],[1,1]])).弦长,"2√3"));
test("圆与圆的交点",()=>eq(stats(plane("circles",[[0,0],[0,2],[2,0],[2,2]]))["交点 U"],"(1, √3)"));
test("平面距离反求参数",()=>{
  const r=P.solve("pair",[["0","0"],["t","1"]],{t:1},"t","length",2,-10,10,"2");
  eq(r.entries.map(p=>p.label),["t = −√3","t = √3"]);
  for(const p of r.entries)near(M.val(numeric(p.source))**2+1,4);
});
test("空间距离反求参数",()=>{
  const r=G.solve("pair",[[0,0,0],["t",1,0]].map(row=>row.map(x=>G.parse(x))),{t:1},"t","length",3,-5,5,"3");
  eq(r.entries.map(p=>p.label),["t = −2√2","t = 2√2"]);
});
test("空间面面角及距离",()=>{
  const r=G.analyze("pp",[[0,0,0],[1,0,0],[0,1,0],[0,0,1],[1,0,1],[1,1,0]],[..."ABCDEF"]);
  eq(stats(r)["sin θ"],"√2/2");eq(stats(r)["cos θ"],"√2/2");assert.doesNotMatch(JSON.stringify(r.steps),/叉乘/);
});
test("三棱锥与外接球",()=>{
  const r=G.analyze("tetra",[[0,0,0],[1,0,0],[0,1,0],[0,0,1]],[..."ABCD"]);
  eq(stats(r).体积,"1/6");eq(stats(r).外接球半径,"√3/2");
});

for(const [formula,n,initial,t] of [
  ["3n-1",6,"",["17","57","209440"]],["1/n",4,"",["1/4","25/12","1/24"]],
  ["n²",5,"",["25","55","14400"]],["(n-1)!",4,"",["6","10","12"]],
  ["sqrt(2)*n",3,"",["3√2","6√2","12√2"]],["sin(nπ/6)",7,"",["−1/2","3/2 + √3","0"]],
  ["a(n+1)=2a(n)+n",5,"1",["42","73","19152"]],
  ["aₙ=aₙ₋₁+aₙ₋₂",8,"1, 1",["21","54","65520"]],
  ["a_{n-1}+a_{n-2}",8,"a₁=1; a₂=1",["21","54","65520"]],
  ["a(n-1)+2",1,"1/3",["1/3","1/3","1/3"]]
])test("数列 "+formula,()=>{
  const r=S.compute({mode:initial?"recurrence":"explicit",n,formula,initial});eq(S.record(r,n),t);
  eq(S.record(S.revive(structuredClone(r)),n),t);
});
for(const [formula,n,initial] of [["1/(n-3)",8],["a(n-1)",5],["a(n)",3,"1"],["a(n-2)",5,"1"],["a(n+1)",6,"1"],["1/n",0],["n",10001],["a(n)+b",2,"1"],["n",2.3]])
  test("无效的项号、通项或递推 "+formula+" "+n,()=>assert.throws(()=>readSeries({mode:initial?"recurrence":"explicit",n,formula,initial}),/[\u4e00-\u9fa5]/));
test("大项号与阶乘",()=>{
  const r=readSeries({formula:"n",n:10000});
  eq(r.slice(0,2),["10000","50005000"]);assert.match(r[2],/^10000! ≈ 2\.846.*10\^35659/);
});
test("长整数递推保留精确值",()=>{
  const r=S.compute({mode:"recurrence",initial:"1,1",formula:"a(n-1)+a(n-2)",n:10000});
  let x=0n,y=1n;
  for(let j=0;j<10000;j++)[x,y]=[y,x+y];
  eq(r.terms.at(-1).n,x);eq(r.sums.at(-1).n,x+y-1n);eq(String(x).length,2090);
  assert.ok(S.scaleData(r.terms).values.every(Number.isFinite));
});
test("大数连乘遇到零",()=>eq(readSeries({formula:"(n-3000)",n:3100})[2],"0"));
for(const mode of ["explicit","recurrence"]){
  for(let i=0;i<5;i++)test("随机生成 "+mode+" "+i,()=>{
    const row=S.random(mode,()=>(i+.25)/5);eq(row.mode,mode);
    const items=readSeries(row);eq(items.length,3);assert.doesNotMatch(items.join(""),/NaN|Infinity|超出/);
  });
}

test("分布参数读取完整表达式",()=>{
  eq(A.label(A.read("1/3")),"1/3");eq(A.label(A.read("sqrt(2)")),"√2");assert.throws(()=>A.read("3abc"));
  const m=A.moments("bin",{n:A.read("10"),p:A.read("1/2")});
  eq(A.label(m.mean),"5");eq(A.label(m.variance),"5/2");assert.match(m.deviation,/√10\/2/);
});
test("超几何分布的概率与累计量",()=>{
  const r=[0,1,2].map(k=>({k}));A.annotate(r,"hyp",{n:new Q(2),N:new Q(5),K:new Q(2)});
  eq(r.map(t=>t.mass),["3/10","3/5","1/10"]);eq(r.map(t=>t.cumulative),["3/10","9/10","1"]);
});
for(const p of [ZERO,ONE,new Q(1,2),new Q(1,3),new Q(7,10)])test("二项概率精确标签与完整约分对照 "+p,()=>{
  for(const n of [0,1,2,4,9,15,22,60]){
    const rows=Array.from({length:n+1},(_,k)=>({k}));A.annotate(rows,"bin",{p,n:new Q(n)});
    let acc=ZERO,c=1n;
    const label=q=>q.d<=10000n?q.toString():undefined;
    for(const {k,mass,cumulative} of rows){
      const q=new Q(c).mul(p.pow(k)).mul(ONE.sub(p).pow(n-k));acc=acc.add(q);
      eq(mass,label(q));eq(cumulative,label(acc));c=c*BigInt(n-k)/BigInt(k+1);
    }
  }
});
test("长表累计的精确端点和对称中心",()=>{
  const r=Array.from({length:4000},(_,k)=>({k}));A.annotate(r,"bin",{p:new Q(1,2),n:new Q(3999)});
  eq(r[1999].cumulative,"1/2");eq(r.at(-1).cumulative,"1");eq(r[0].mass,undefined);
});

const fn=s=>Calc.simplify(Calc.parse(s));
for(const [f,x,expected] of [["sin(x)","pi/4","sqrt(2)/2"],["sin(x)","5*pi/6","1/2"],["sin(x)","-7*pi/6","1/2"],["sin(x)","pi","0"],
  ["exp(x)",1,"e"],["x^2","1/3","1/9"],["x","-1.25","-5/4"],["x","1/10001",null],["x","0.3333333333333333",null]]){
  test("代入计算点 "+f+" "+x,()=>{
    eq(Calc.valueAt(fn(f),x).exact,expected);
    const result=Calc.limit(fn(f),x);
    eq(result.exact,expected);eq(result.left.exact,expected);eq(result.right.exact,expected);
  });
}
test("多页直接输入根号和上标",()=>{
  near(Calc.evalAt(fn("√2+x²"),3),Math.SQRT2+9);near(G.parse("√2+t²").number({t:3}),Math.SQRT2+9);
  eq(solve("y=ax","√2,1").answers[0].label,"a = √2/2");
});
test("计算点的切线斜率保留根式",()=>eq(Calc.valueAt(Calc.deriv(fn("sin(x)")),"pi/4").exact,"sqrt(2)/2"));
test("三角函数极点不显示浮点伪值",()=>{
  const r=Calc.limit(fn("tan(x)"),"pi/2");eq(r.exists,false);
  eq(r.left.value,Infinity);eq(r.right.value,-Infinity);
});
test("泰勒展开的原始展开点与精确系数",()=>{
  const t=Calc.taylor(fn("sin(x)"),"pi/4",3);
  eq(t.terms.map(x=>x.coefText),["sqrt(2)/2","sqrt(2)/2","-sqrt(2)/4","-sqrt(2)/12"]);
  assert.match(t.text,/x - pi\/4/);assert.doesNotMatch(t.text,/- -/);
  eq(t.approximate,false);
});
test("超限的泰勒系数给出近似标记",()=>{
  const t=Calc.taylor(fn("exp(x)"),0,10);eq(t.approximate,true);eq(t.terms.at(-1).approximate,true);
});
test("负无穷处的分式符号",()=>eq(Calc.limit(fn("x^2/(x+1)"),"-inf").value,-Infinity));
test("指数衰减独立于浮点猜测",()=>eq(Calc.limit(fn("x^3*exp(-x)"),"inf").exact,"0"));
test("纯数值外推不宣称精确",()=>eq(Calc.limit(fn("x*sin(1/x)"),"inf").exact,null));

const keymap={plane:["plane","curve","conic","known","desired"],space:["space","scalar","goal"],sequence:["series"],equation:["equation"],
  stats:["stats"],algebra:["matrixA","matrixB","matrixScale"],transform:["transformA","transformX"],integral:[],deriv:[],limits:[],graph:[]};
for(const [id,modes] of Object.entries(keymap))test("统一数学键盘 "+id,()=>{
  const html=read(route(id));
  eq(html.split("function insertMathKey(").length-1,1);
  assert.ok(html.includes(read("src/math-symbols.js").trim()));
  for(const mode of modes)eq(html.split('data-keys="'+mode+'"').length-1,1);
  assert.doesNotMatch(html,/__MATH_SYMBOLS__|__STATS_FIELDS__/);
});
for(const id of math.slice(1))test("折叠数学工具 "+id,()=>{
  const page=read(route(id));
  const tag=page.match(/<details\b[^>]*id="mathTools"[^>]*>/g);
  eq(tag?.length,1);assert.doesNotMatch(tag[0],/\bopen\b/);
  for(const other of math.slice(2))assert.ok(page.includes('href="'+route(other)+'"'),route(other));
});
for(const id of ["equation","sequence","plane"])test("独立页面 "+id,()=>{
  const page=read(route(id));assert.ok(registry[id]);assert.match(page,/id="keyPanel"/);
  const body=page.replace(/<script\b[^>]*>[^]*?<\/script>/gi,"");
  const ids=[...body.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1]);eq(ids.length,new Set(ids).size);
  assert.doesNotMatch(body,/<(?:script|link)\b[^>]+(?:src|href)="https?:\/\/[^"]+\.(?:js|css)"/);
  assert.ok(page.includes("prefers-reduced-motion"));
});
console.log(pass+" passed, "+fail+" failed");
if(fail)process.exitCode=1;
