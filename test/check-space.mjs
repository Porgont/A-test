// 空间几何回归。直接加载站点实际使用的同一份纯函数。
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

const modules=["study-math","equation-roots","geo-values","geometry-core"];
const code=modules.map(n=>read("src/"+n+".js")).join("\n"),page=read("space.html");
const M=new Function(code+"\nreturn SpaceMath;")();
const {analyze:calc,parse,solve}=M;
const O=[0,0,0],X=[1,0,0],Y=[0,1,0],Z=[0,0,1],XY=[1,1,0],XZ=[1,0,1],YZ=[0,1,1],Q=[1,1,1];
const T=[1,0,"t"],H=[0,0,"t"];
function parameter(mode,rows,goal,x,lo=-10,hi=10){
  return solve(mode,rows.map(p=>p.map(parse)),{t:3,k:2},"t",goal,x,lo,hi);
}
test("页面内联计算、图形和交互代码",()=>{
  for(const file of [...modules,"geometry-view","geometry"])assert(page.includes(read("src/"+file+".js").trimEnd()));
  for(const tag of ["spacePlot","pointRows","buildKind","spaceSteps","paramSliders","solveButton"])assert(page.includes('id="'+tag+'"'));
  new Function(page.split("<script>")[1].split("</script>")[0]);
});
for(const [s,expected] of [["1/2",.5],["2t",6],["−t²",-9],["t^-2",1/9],["√(3)×√(3)",3],["(k+t)(k-t)",-5],["2π",2*Math.PI],["cos(π/3)",.5],["sin(π/2)",1],["abs(-t)",3],["2e-3",.002],["2^3^2",512]]){
  test("坐标表达式 "+s,()=>approx(parse(s).number({k:2,t:3}),expected));
}
for(const expr of ["","sqrt(-1)","1/0","<svg>","t+","x!","3(2","2)","sin()","2..3","1 3","x.y","1e80"]){
  test("拒绝 "+expr,()=>assert.throws(()=>parse(expr).number({x:1,y:2})));
}
test("变量顺序和多项式",()=>{
  const a=parse("(a+2b)^2+1");assert.deepEqual(a.names,["a","b"]);closeArray(a.polynomial({a:2},"b"),[5,8,4]);
});
test("两点距离与分点",()=>{
  const a=calc("pair",[O,[2,3,6]],["P","Q"],.25);
  assert.equal(a.length,7);assert(a.steps[1][1].includes("(P + Q)"));closeArray(a.marks[0].p,[.5,.75,1.5]);
});
test("方向为零",()=>assert(calc("pair",[X,X]).detail.includes("重合")));
test("叉积正向",()=>closeArray(calc("vectors",[X,Y]).cross,Z));
test("叉积反向",()=>closeArray(calc("vectors",[Y,X]).cross,[0,0,-1]));
test("向量数量积",()=>assert.equal(calc("vectors",[[1,2,3],[4,-1,2]]).dot,8));
test("向量钝角保留符号",()=>approx(calc("vectors",[X,[-1,0,1]]).angle,135));
test("向量反向",()=>approx(calc("vectors",[Y,[0,-2,0]]).angle,180));
test("零向量无角",()=>assert.equal(calc("vectors",[O,X]).angle,undefined));
test("标准基分解",()=>closeArray(calc("basis",[X,Y,Z,[2,3,4]]).coordinates,[2,3,4]));
test("斜基分解",()=>closeArray(calc("basis",[X,XY,Z,[2,3,4]]).coordinates,[-1,3,4]));
test("三个向量共面",()=>assert(calc("basis",[X,Y,XY,Q]).coplanar));
test("平面法向量和面积",()=>{const p=calc("plane",[X,Y,Z]);closeArray(p.normal,Q);approx(p.area,Math.sqrt(3)/2);assert.equal(p.detail,"x + y + z = 1");});
test("点线垂足",()=>{const p=calc("pl",[Q,O,X]);closeArray(p.foot,X);approx(p.distance,Math.SQRT2);});
test("点线相属",()=>assert(calc("pl",[XY,O,XY]).on));
test("点面垂足",()=>{const p=calc("pf",[O,X,Y,Z]);closeArray(p.foot,[1/3,1/3,1/3]);approx(p.distance,1/Math.sqrt(3));});
test("点面相属",()=>assert(calc("pf",[XY,O,X,Y]).on));
test("直线重合",()=>{const a=calc("ll",[O,X,[2,0,0],X]);assert(a.coincident&&!a.strictParallel);});
test("直线平行",()=>{const a=calc("ll",[O,X,Y,XY]);assert(a.strictParallel);approx(a.distance,1);});
test("直线相交",()=>{const a=calc("ll",[O,XY,Y,X]);assert(a.perp);closeArray(a.intersection,[.5,.5,0]);});
test("异面垂直及公垂线",()=>{const a=calc("ll",[O,X,Z,YZ]);assert(!a.coplanar&&a.perp);closeArray(a.segments[0].p,O);closeArray(a.segments[0].q,Z);approx(a.distance,1);});
test("线线角取锐角",()=>approx(calc("ll",[O,X,Q,Z]).angle,45));
test("线在面内",()=>{const p=calc("lp",[X,Y,O,X,Y]);assert(p.contained&&!p.strictParallel);});
test("线面平行",()=>{const p=calc("lp",[Z,XZ,O,X,Y]);assert(p.strictParallel);approx(p.distance,1);});
test("线面垂直",()=>{const p=calc("lp",[Q,XY,O,X,Y]);assert(p.perp);closeArray(p.intersection,XY);approx(p.angle,90);});
test("线面夹角",()=>{const p=calc("lp",[O,XZ,O,X,Y]);approx(p.angle,45);approx(p.sin,Math.SQRT1_2);approx(p.cos,Math.SQRT1_2);assert.equal(p.sinText,"√2/2");});
test("面面重合",()=>{const p=calc("pp",[X,Y,XY,O,Y,X]);assert(p.coincident&&!p.strictParallel);});
test("面面平行",()=>{const p=calc("pp",[O,X,Y,Z,YZ,XZ]);assert(p.strictParallel);approx(p.distance,1);});
test("两面垂直",()=>assert(calc("pp",[O,X,Y,O,X,Z]).perp));
test("面面交线和夹角",()=>{
  const p=calc("pp",[X,Y,Z,O,X,Y]);approx(p.cos,1/Math.sqrt(3));approx(p.sin,Math.sqrt(2/3));
  approx(M.dot(p.intersection,Q),1);approx(M.dot(p.intersection,Z),0);approx(M.dot(p.direction,Q),0);approx(M.dot(p.direction,Z),0);
});
test("二面角可取钝角",()=>{const p=calc("dihedral",[Y,O,X,[0,-1,1]]);approx(p.angle,135);approx(p.cos,-Math.SQRT1_2);});
test("二面角与沿棱位置无关",()=>approx(calc("dihedral",[XY,O,X,[-80,1,1]]).angle,45));
test("四点共面",()=>assert(calc("tetra",[XY,O,X,Y]).coplanar));
test("三棱锥体积和外接球",()=>{const p=calc("tetra",[Z,O,X,Y]);approx(p.volume,1/6);closeArray(p.center,[.5,.5,.5]);});
test("正四面体二面角余弦",()=>approx(calc("dihedral",[[1,Math.sqrt(3)/3,2*Math.sqrt(6)/3],O,[2,0,0],[1,Math.sqrt(3),0]]).cos,1/3));
test("球与平面相切",()=>assert(calc("sphere",[Z,O,O,X,Y]).title.includes("相切")));
test("球与平面相交",()=>{const r=calc("sphere",[Z,X,O,X,Y]);approx(r.section,1);closeArray(r.center,O);});
test("球与平面相离",()=>assert(calc("sphere",[[0,0,2],Z,O,X,Y]).title.includes("相离")));
for(const [key,rows] of [["lp",[O,O,O,X,Y]],["plane",[O,X,[2,0,0]]],["pf",[Z,O,O,Y]],["ll",[O,O,X,Y]],["dihedral",[X,O,X,Y]],["sphere",[X,X,O,X,Z]]]){
  test("退化 "+key,()=>assert.throws(()=>calc(key,rows)));
}
for(const [mode,coords,goal,goalValue,expected] of [
  ["lp",[O,T,O,X,Y],"angle",45,[-1,1]],["lp",[O,T,O,X,Y],"sin",Math.SQRT1_2,[-1,1]],
  ["lp",[O,T,O,X,Y],"cos",Math.SQRT1_2,[-1,1]],["lp",[O,T,O,X,Y],"parallel",0,[]],
  ["lp",[Z,T,O,X,Y],"parallel",0,[1]],["lp",[O,["t",0,1],O,X,Y],"perp",0,[0]],
  ["ll",[O,X,H,YZ],"coplanar",0,[0]],["ll",[O,X,Y,["t",1,0]],"perp",0,[]],
  ["ll",[O,X,Y,["t",2,0]],"perp",0,[0]],["pp",[O,X,[0,"t",1],O,X,Y],"angle",90,[0]],
  ["pp",[O,X,[0,1,"t"],O,X,Y],"angle",45,[-1,1]],["dihedral",[Y,O,X,[0,"t",1]],"angle",135,[-1]],
  ["pair",[O,H],"length",2,[-2,2]],["pair",[O,[0,0,"t^2-1"]],"length",0,[-1,1]],
  ["pair",[O,[0,0,"t^2"]],"length",0,[0]],["pair",[O,["k*t",0,0]],"length",6,[-3,3]],
  ["pl",[H,O,X],"distance",3,[-3,3]],["pf",[H,O,X,Y],"on",0,[0]],["pf",[H,O,X,Y],"distance",3,[-3,3]],
  ["sphere",[H,X,O,X,Y],"distance",2,[-2,2]],["tetra",[H,O,X,Y],"volume",.5,[-3,3]],
  ["tetra",[H,O,X,Y],"coplanar",0,[0]],["basis",[X,Y,H,Q],"volume",2,[-2,2]],
  ["vectors",[X,["t",1,0]],"cos",-Math.SQRT1_2,[-1]],["vectors",[Q,T],"dot",4,[3]],
  ["vectors",[T,X],"area",3,[-3,3]],["vectors",[T,X],"parallel",0,[0]],
  ["plane",[O,X,H],"area",1,[-2,2]]
])test("反求 "+mode+" "+goal+" "+goalValue+" → "+expected,()=>{
  const r=parameter(mode,coords,goal,goalValue);assert(!r.identity);closeArray(r.values,expected);
  assert(r.formula&&r.poly);
});
test("根在区间端点",()=>closeArray(parameter("pair",[O,H],"length",3,-3,3).values,[-3,3]));
test("区间筛选",()=>closeArray(parameter("lp",[O,T,O,X,Y],"angle",45,0,3).values,[1]));
test("等式恒成立需另作说明",()=>assert(parameter("vectors",[H,X],"perp",0).identity));
test("拒绝负距离",()=>assert.throws(()=>parameter("pair",[O,H],"length",-2)));
test("拒绝角度越界",()=>assert.throws(()=>parameter("lp",[O,T,O,X,Y],"angle",135)));
test("拒绝带参分母与超次",()=>{
  for(const s of ["1/t","cos(t)","t^33","t^17"])assert.throws(()=>parameter("pair",[O,[s,0,0]],"length",2));
});
test("两个数量积方程消元得到互素法向量，包含负主元",()=>{
  for(const u of [[4,0,0],[-4,0,0],[1,-3,4],[0,0,6]])for(const v of [[2,2,3],[0,2,5],[0,0,2]]){
    if(!M.len(M.cross(u,v)))continue;
    const p=calc("plane",[O,u,v]),steps=p.steps.flat().join(" ");
    assert.match(steps,/列方程并消元/);assert.match(steps,/代入①、②/);assert.doesNotMatch(steps,/叉乘|叉积|混合积/);
    assert.equal(M.dot(p.normal,u),0);assert.equal(M.dot(p.normal,v),0);assert(M.len(p.normal)>0);
  }
});
test("分点距离不会并列等号和约等号",()=>{
  const p=calc("pair",[O,[.3,.5,.7]]);
  assert.match(p.title,/AB ≈ /);assert(!p.title.includes("="));
});
test("原点附近的两个小根不会被驻点 0 替代",()=>{
  const r=parameter("pair",[O,H],"length",1e-9);
  assert.equal(r.values.length,2);approx(r.values[0],-1e-9,1e-18);approx(r.values[1],1e-9,1e-18);
  assert.deepEqual(M.roots([1e-16,0,1],-1,1),[]);
});
test("45 度约束恒成立时不返回退化点作为唯一解",()=>{
  assert(parameter("lp",[O,["t",0,"t"],O,X,Y],"angle",45).identity);
});
finish();
