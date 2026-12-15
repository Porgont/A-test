/* 与微积分共用按键表。公式、初始项、点坐标均保持自己的光标。 */
(function(){
  "use strict";
__MATH_SYMBOLS__
  const targets={
    curve:"#expressions",conic:"#curveFields input",known:"#knownXY",plane:"#pointRows input,#draftX,#draftY",
    desired:"#desired",space:"#pointRows .coord",scalar:"#scalar",goal:"#solveValue",
    equation:"#equationRows input",series:"#seriesFormula,#initialTerms",stats:"#paramArea input",
    matrixA:"#gridA input",matrixB:"#gridB input",matrixScale:"#kval",transformA:"#gridA input",transformX:"#gridX input"
  };
  const key=(t,v=t)=>({t,v});
  function keys(mode){
    if(mode.startsWith("matrix")||mode.startsWith("transform")){
      const arithmetic=[...SYMS.slice(1,9),key("x³","^3")];
      if(mode.startsWith("matrix"))return [...["a","b","c","x","y","z"].map(s=>key(s)),...arithmetic,key("√","sqrt("),key("."),key("⌫")];
      return [...arithmetic,key("√","sqrt("),key("."),key("⌫")];
    }
    if(mode==="equation")return [
      ...["x","y","z","a","b","="].map(t=>key(t)),
      ...SYMS.slice(1,6),SYMS[8],SYMS[6],SYMS[7],SYMS[9],key("e","exp(1)"),key("x³","^3"),key("⌫"),
      ...SYMS.slice(12)
    ];
    const main=SYMS.slice();
    let extra;
    if(mode==="series"){
      main[0]=key("n");extra=[key("aₙ₋₁","a(n-1)"),key("aₙ₋₂","a(n-2)"),key("="),key(","),key("!"),key("⌫")];
    }else if(mode==="curve"){
      extra=[key("y"),key("a"),key("b"),key("t"),key("="),key("⌫")];
    }else{
      const numeric=["known","desired","goal","stats"].includes(mode);
      main[0]=key(numeric?"⌫":"t");
      extra=numeric?[]:[key("a"),key("b"),key("c"),key("k"),key("m"),key("⌫")];
      if(mode==="known"){
        main[0]=key(",");extra=[key("换行","\n"),key("⌫")];
      }
      if(["plane","space","scalar","desired","goal"].includes(mode)){
        main[10]=key("e","exp(1)");main[11]=key("e^x","exp(");
      }
    }
    // 三角、反三角和对数保留积分页的分组和次序。
    if(extra.length===6)return [
      main[0],...extra.slice(0,5),...main.slice(1,6),main[8],main[6],main[7],
      ...main.slice(9,12),extra[5],...main.slice(12)
    ];
    return [...main,...extra];
  }
  document.querySelectorAll("details[data-keys]").forEach(panel=>{
    const mode=panel.dataset.keys,selector=targets[mode];
    const pad=document.createElement("div");
    pad.className="syms";pad.setAttribute("role","group");pad.setAttribute("aria-label","插入数学符号");
    if(panel.id==="keyPanel")pad.id="syms";
    panel.append(pad);
    let current=null;
    document.addEventListener("focusin",e=>{if(e.target.matches?.(selector))current=e.target;});
    function write(item){
      const inputs=[...document.querySelectorAll(selector)].filter(input=>!input.closest("[hidden]"));
      const field=inputs.includes(current)?current:mode==="series"?document.getElementById("seriesFormula"):inputs[0];
      insertMathKey(field,item.v);
    }
    for(const item of keys(mode)){
      const b=document.createElement("button");b.type="button";b.textContent=item.t;
      if(item.fn)b.className="fn";
      if(mode==="series"&&["a(n-1)","a(n-2)",","].includes(item.v))b.classList.add("recurrence-key");
      if(mode==="matrixScale"&&/^[abcxyz]$/.test(item.v))b.classList.add("symbol-key");
      if(item.t==="⌫")b.setAttribute("aria-label","退格");
      b.addEventListener("mousedown",e=>e.preventDefault());
      b.addEventListener("click",()=>write(item));
      pad.append(b);
    }
    if(["series","curve"].includes(mode)&&matchMedia("(min-width:1051px)").matches)panel.open=true;
  });
})();
