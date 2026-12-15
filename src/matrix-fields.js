/* 格子、系数和幂次读取完整输入。矩阵引擎只接收精确有理数或本来支持的符号。 */
function readMatrixValue(input,allowSymbols=false){
  const s=String(input).trim().replaceAll("／","/");
  if(!s)return L.F(0);
  if(s==="+"||s==="-")throw Error("请补全数字，或将该格留空。");
  if(/\d\s+\d/.test(s))throw Error("两个数之间缺少运算符。");
  if(!/[a-zA-Zπ√!^()*/+−×÷²³-]/.test(s))return L.F(s);
  const M=StudyMath;
  if(allowSymbols&&/[a-zA-Z]/.test(s)&&!/(?:sqrt|asin|acos|atan|sin|cos|tan|exp|ln|abs)\s*\(/.test(s)){
    try{return L.F(s);}catch(_){}
    return L.val(s);
  }
  const parsed=M.parse(s,{constants:true});
  if(parsed.names.length){
    if(allowSymbols)return L.val(s);
    throw Error("这里需要一个有理数，可输入 1/2 或 (1+2)/3。");
  }
  const q=M.evaluate(parsed.tree);
  if(!(q instanceof M.Q))throw Error("这个式子不能化为精确有理数。请填写整数、分数或可化为有理数的式子。");
  return L.F(q.toString());
}
function matrixDecimal(f){
  return StudyMath.display(new StudyMath.Q(f.n,f.d));
}
