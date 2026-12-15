(function(){
  "use strict";
  const {$,el,button,status,list,flash,reveal,task,palette}=StudyUI;
  const E=EquationMath,box=$("equationRows"),canvas=$("equationPlot"),job=task("equationEngine","EquationMath.solve",E.solve);
  const examples=[
    ["system","二元二次",["x² + y² = 25","x - y = 1"]],
    ["polynomial","一元四次",["x^4 - 5x² + 4 = 0"]],
    ["cubic","三元三次",["x + y + z = 6","xy + yz + xz = 11","xyz = 6"]],
    ["linear","三元一次",["x + 2y - z = 2","2x - y + 3z = 9","3x + y + z = 7"]],
    ["free","自由变量",["x + y + z = 4","2x - y + z = 1"]],
    ["multiple","重根",["(x - 2)^3 (x + 1)² = 0"]],
    ["complex","复数根",["x² + 2x + 5 = 0"]]
  ];
  let current=null,result=null,serial=0;
  const inputs=()=>[...box.querySelectorAll("input")];
  function clear(title="输入已更改，请重新求解。"){
    result=null;
    $("equationResults").removeAttribute("aria-busy");
    $("equationType").textContent=$("equationNote").textContent=$("equationDefinitions").textContent="";
    $("equationPoints").replaceChildren();$("complexList").replaceChildren();
    for(const id of ["otherRoots","equationGraph","equationSteps"])$(id).hidden=true;
    $("equationMain").textContent=title;
  }
  function invalidate(){
    job.cancel();clear();status($("equationInfo"),"");
    for(const input of inputs())input.removeAttribute("aria-invalid");
  }
  function renumber(){
    [...box.children].forEach((row,i)=>{
      const handle=row.querySelector(".eq-number");
      handle.textContent=i+1;handle.setAttribute("aria-label","移动第 "+(i+1)+" 条方程");
      row.querySelector(".eq-remove").setAttribute("aria-label","移除第 "+(i+1)+" 条方程");
      row.querySelector("input").setAttribute("aria-label","第 "+(i+1)+" 条方程");
    });
    $("addEquation").disabled=box.childElementCount>=E.maxRows;
  }
  function append(value="",after=null){
    if(box.childElementCount>=E.maxRows)return;
    const row=el("div","eq-row"),input=el("input","math-input");
    row.dataset.sortId="row-"+(++serial);
    const handle=button("",()=>input.focus(),"eq-number");
    handle.dataset.grip="";handle.title="长按拖动，或按 Alt + 方向键调整顺序";
    input.value=value;input.placeholder="例如 x² + y² = 25";
    input.autocomplete="off";input.autocapitalize="off";input.spellcheck=false;
    input.addEventListener("input",invalidate);
    input.onfocus=()=>current=input;
    input.onkeydown=e=>{
      if(e.key!=="Enter"||e.isComposing)return;
      e.preventDefault();
      if(e.shiftKey){const next=append("",row);next?.focus();invalidate();}
      else run(true);
    };
    input.onpaste=e=>{
      const data=e.clipboardData?.getData("text");
      if(!data||!/[;,\r\n；，]/.test(data))return;
      e.preventDefault();
      const lines=E.split(data);
      if(!lines.length)return;
      const others=inputs().filter(i=>i!==input&&i.value.trim());
      if(lines.length+others.length>E.maxRows){
        status($("equationInfo"),"一次最多输入 12 条。可以先清空，再粘贴整组。",true);return;
      }
      for(const other of inputs())if(other!==input&&!other.value.trim())other.parentElement.remove();
      input.value=lines.shift();let last=input;
      for(const text of lines)last=append(text,last.parentElement);
      renumber();last.focus();invalidate();
    };
    const remove=button("×",()=>{
      if(box.childElementCount===1){input.value="";input.focus();}
      else{const next=row.nextElementSibling||row.previousElementSibling;row.remove();current=next.querySelector("input");}
      invalidate();renumber();
    },"eq-remove");
    row.append(handle,input,remove);if(after)after.after(row);else box.append(row);
    renumber();return input;
  }
  box.addEventListener("sortchange",()=>{renumber();invalidate();});
  function addRoot(container,text,tag,rounded=false,decimal=""){
    const row=el("div","eq-root"+(rounded?" rounded":""));
    row.append(el("span","math-value",text));if(tag)row.append(el("span","subdued",tag));
    if(decimal)row.append(el("small","decimal",decimal));
    container.append(row);
  }
  function show(r){
    result=r;$("equationMain").textContent=r.header;
    const labels=["常数式","一元","二元","三元","四元","五元","六元","七元","八元"];
    $("equationType").textContent=labels[r.vars.length]+(r.max?" · "+r.max+" 次":"")+" · "+r.equations.length+" 式";
    for(const p of r.points){
      const detail=[p.mult>1?p.mult+" 重根":"",p.exact?"精确值":"数值近似"].filter(Boolean).join(" · ");
      addRoot($("equationPoints"),p.labels.join("，  "),detail,!p.exact,p.decimal);
    }
    for(const family of r.family)addRoot($("equationPoints"),family,"");
    $("equationDefinitions").textContent=r.definitions.join("\n\n");
    $("equationNote").textContent=r.note;
    $("otherRoots").hidden=!r.complex.length;
    $("otherRoots").open=!!r.complex.length&&!r.points.length;
    $("complexTitle").textContent="非实复根（"+r.complex.length+" 个不同的根）";
    for(const z of r.complex)addRoot($("complexList"),z.label,z.mult>1?z.mult+" 重根":"",z.label.includes("≈"));
    $("equationSteps").hidden=!r.steps.length;list($("equationProof"),r.steps);
    const plotable=r.vars.length>0&&r.graph.some(p=>p.length)&&r.graph.flat().every(t=>Number.isFinite(t[0])&&t[0]!==0);
    if(plotable){
      $("equationGraph").hidden=false;
      $("plotTitle").textContent=r.vars.length===1?"多项式与实根":"方程与交点";
      $("graphInfo").textContent=(r.vars.length===1?"纵轴表示左式减右式，实根位于横轴上。":"金色标记是代回检验过的解。")+
        "图像按像素采样，重合、相切或细小分支可能看不清，以计算结果为准。";
      resetPlot();
    }
    flash($("equationPoints"));
  }
  function run(scroll){
    invalidate();const lines=inputs().map(i=>i.value);
    $("equationMain").textContent="正在消元与验算…";
    $("equationResults").setAttribute("aria-busy","true");
    job.run(lines,(r,error)=>{
      clear();
      if(error){
        status($("equationInfo"),error,true);$("equationMain").textContent="请检查输入或简化方程。";
        const match=/第 (\d+) 条/.exec(error);
        if(match)inputs().filter(i=>i.value.trim())[+match[1]-1]?.setAttribute("aria-invalid","true");
        return;
      }
      show(r);if(scroll)reveal($("equationResults"));
    });
  }
  function apply(row,scroll=false){
    box.replaceChildren();for(const s of row[2])append(s);current=inputs()[0];run(scroll);
  }
  $("addEquation").onclick=()=>{const i=append();if(i){i.focus();invalidate();}};
  $("clearEquations").onclick=()=>{
    box.replaceChildren();append().focus();invalidate();$("equationMain").textContent="输入方程或选择下方示例。";
  };
  $("runEquation").onclick=()=>run(true);
  for(const row of examples){
    const b=button(row[1],()=>apply(row,true));b.dataset.sortId=row[0];$("equationExamples").append(b);
  }
  const colors=c=>[c.blue,c.violet,c.red,c.sky,c.muted];
  const coordinates=p=>p.values.length===1?[p.values[0],0]:p.values;
  function resetPlot(){
    if(!result)return;
    const pts=result.points.map(coordinates);
    $("plotCoordinate").textContent="拖动平移 · 滚轮或双指缩放";
    if(!pts.length){plot.fit();return;}
    const single=result.vars.length===1;
    const far=Math.max(0,...pts.flat().map(Math.abs));
    if(far>1e10){plot.fit();$("plotCoordinate").textContent="部分解超出绘图区。";return;}
    if(single){
      const size=Math.max(2.7,far*1.23);
      plot.fit([[-size,-size*.7],[size,size*.7]],4);
    }else{
      if(far<=10)pts.push([-5,-5],[5,5]);
      plot.fit(pts,10);
    }
  }
  function draw(v){
    if(!result)return;
    const {ctx,c,world,w,h,screen,dot,label}=v,single=result.vars.length===1;
    const legend=$("plotLegend");legend.replaceChildren();
    function legendItem(s,color){
      const item=el("span"),swatch=el("i");swatch.style.color=color;
      item.append(swatch,s);legend.append(item);
    }
    const complexity=result.graph.reduce((total,p)=>total+p.length,0);
    const step=Math.min(22,Math.max(3,Math.ceil(Math.sqrt(w*h*Math.max(8,complexity)/350000))));
    result.graph.forEach((poly,index)=>{
      if(!poly.length)return;
      const color=colors(c)[index%5];
      legendItem("方程 "+(index+1),color);
      function value(x,y){
        let s=0;for(const [k,a,b] of poly)s+=k*(a?x**a:1)*(b?y**b:1);
        return s;
      }
      ctx.beginPath();ctx.lineWidth=2.25;ctx.strokeStyle=color;ctx.lineCap="round";ctx.lineJoin="round";
      if(single){
        let last=null;
        for(let j=0;j<=w*2;j++){
          const x=world([j/2,0])[0],y=value(x,0),p=screen([x,y]);
          if(!Number.isFinite(p[1])){last=null;continue;}
          if(last&&Math.max(last[1],p[1])>=-3&&Math.min(last[1],p[1])<=h+3){ctx.moveTo(...last);ctx.lineTo(...p);}
          last=p;
        }
      }else{
        traceLevel(ctx,v,value,step);
      }
      ctx.stroke();
    });
    if(result.points.length)legendItem(single?"实根":"公共解",c.gold);
    for(const p of result.points){
      const point=coordinates(p);
      if(!point.every(Number.isFinite))continue;
      dot(point,5.6,c.gold);
      if(result.points.length<=5)label(point,single?StudyMath.fmt(point[0],5):"("+point.map(x=>StudyMath.fmt(x,5)).join(", ")+")");
    }
  }
  const plot=createAxisPlot(canvas,draw,{
    axes:()=>result?.vars.length===2?result.vars:[result?.vars[0]||"x","f"],
    hover(pixel,world){$("plotCoordinate").textContent="("+world.map(x=>StudyMath.fmt(x,5)).join(", ")+")";},
    leave(){$("plotCoordinate").textContent="拖动平移 · 滚轮或双指缩放";}
  });
  $("resetPlot").onclick=resetPlot;
  $("equationIn").onclick=()=>plot.zoom(1.35);$("equationOut").onclick=()=>plot.zoom(1/1.35);
  function route(){apply(examples.find(row=>row[0]===location.hash.slice(1))||examples[0]);}
  window.addEventListener("hashchange",route);route();
})();
