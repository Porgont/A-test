(function(){
  "use strict";
  const {$,el,button,active,list,stats,status,flash,redrawOnChange,palette,nice,reveal,task}=StudyUI;
  const S=SeriesMath,formula=$("seriesFormula"),initial=$("initialTerms"),n=$("termNumber"),canvas=$("sequencePlot");
  const job=task("seriesEngine","SeriesMath.compute",S.compute);
  const drafts={explicit:{formula:"3n - 1",n:10},recurrence:{formula:"a(n-1) + a(n-2)",initial:"1, 1",n:12}};
  const fields=["terms","sums","products"],names=["第 k 项","前 k 项和","前 k 项积"],pageSize=10;
  let mode="explicit",result=null,tab=0,cursor=1,currentPage=1,dataset={},frame=0;
  function read(){return {mode,formula:formula.value,initial:initial.value,n:n.value};}
  function updatePrefix(){$("seriesPrefix").hidden=/[=＝]/.test(formula.value);}
  function configure(row){
    const recur=row.mode==="recurrence";
    mode=row.mode;
    formula.value=row.formula;n.value=row.n;
    if(recur)initial.value=row.initial;
    active($("formulaModes"),"data-mode",mode);
    $("initialBox").hidden=!recur;
    $("formulaLabel").textContent=recur?"递推公式":"通项公式";
    $("syntax").textContent=recur?"a(n-1) 是上一项，a(n-2) 是上上项。可直接填右式。":"n 从 1 开始。可写 2n + 1、n² 或 (1/2)^(n-1)。";
    updatePrefix();run(false);
  }
  function markWait(text){
    result=null;$("seriesCount").textContent="";
    for(const id of ["seriesSteps","seriesMetrics","seriesChart","seriesTable"])$(id).hidden=true;
    status($("seriesWait"),text);
  }
  function invalidate(){
    job.cancel();updatePrefix();status($("seriesInfo"),"");
    markWait("输入已更改，按 Enter 或点击「计算」更新结果。");
  }
  function run(scroll=true){
    const row=read();drafts[mode]=row;
    status($("seriesInfo"),"");
    const light=Number(row.n)<=150;
    if(!light)markWait("正在逐项计算…");
    job.run(row,(value,error)=>{
      if(error){markWait("请检查公式与项号。");status($("seriesInfo"),error,true);return;}
      result=S.revive(value);cursor=result.n;
      render();flash($("seriesMetrics"));
      if(scroll)reveal($("seriesResults"));
    },light);
  }
  function render(){
    const r=result,k=r.n,values=S.record(r,k);
    $("seriesCount").textContent="n = "+k;
    for(const id of ["seriesSteps","seriesMetrics","seriesChart","seriesTable"])$(id).hidden=false;
    status($("seriesWait"),"");
    stats($("seriesMetrics"),[["第 "+k+" 项",values[0]],["前 "+k+" 项和",values[1]],["前 "+k+" 项积",values[2]]]);
    const metrics=$("seriesMetrics");
    metrics.classList.toggle("has-long",values.some(x=>x.length>9));
    fields.forEach((name,i)=>{
      const q=r[name][k-1];
      if(!values[i].includes("≈")||!(q instanceof StudyMath.Q||q instanceof StudyMath.Exact))return;
      const full=StudyMath.display(q,5500);
      if(full.startsWith("≈"))return;
      const box=metrics.children[i],details=el("details","series-exact");
      const count=q instanceof StudyMath.Q&&q.d===1n?" · "+StudyMath.abs(q.n).toString().length+" 位":"";
      details.append(el("summary","","精确值"+count),el("div","math-value",full));
      box.insertBefore(details,box.lastChild);
    });
    const steps=[],term=i=>S.record(r,i)[0];
    const shown=Math.min(k,5),first=Array.from({length:shown},(_,i)=>term(i+1));
    if(mode==="recurrence"){
      steps.push(["从初始项出发",r.seed.map((x,i)=>"a("+(i+1)+") "+equals(StudyMath.display(x,55))).join("，")+"。"]);
      if(k>r.seed.length){
        const firstComputed=r.seed.length+1,at=firstComputed-r.shift;
        steps.push(["按项号递推","取 n = "+at+"，a("+firstComputed+") 使用 "+r.rhs+"，算得 "+term(firstComputed)+"。每一步只使用已知项。"]);
      }
    }else steps.push(["将项号代入通项","在 "+r.rhs+" 中取 n = "+k+"，得 a("+k+") "+equals(values[0])+"。"]);
    steps.push(["列出"+(k>shown?"开头几项":"各项"),first.join("，")+(k>shown?"，…，"+values[0]:"")+"。"]);
    if(k===1)steps.push(["首项","只有一项时，和与积都等于首项。"]);
    else{
      const prev=S.record(r,k-1);
      steps.push(["累加求和","Sₙ = Sₙ₋₁ + aₙ。前 "+(k-1)+" 项和为 "+prev[1]+"，再加第 "+k+" 项，得到 "+values[1]+"。"]);
      steps.push(["累乘求积","Pₙ = Pₙ₋₁ × aₙ。前 "+(k-1)+" 项积为 "+prev[2]+"，再乘第 "+k+" 项，得到 "+values[2]+"。"]);
    }
    list($("seriesProof"),steps);
    $("seriesCursor").max=k;$("seriesCursor").value=cursor;
    renderTable(1);changeTab(tab);inspect(cursor);
  }
  const equals=s=>s.startsWith("≈")?s:"= "+s;
  function renderTable(page){
    if(!result)return;
    const maxPages=Math.ceil(result.n/pageSize);
    currentPage=Math.max(1,Math.min(maxPages,Math.round(Number(page))||1));
    const first=(currentPage-1)*pageSize+1,last=Math.min(result.n,first+pageSize-1);
    const body=$("seriesRows");body.replaceChildren();
    for(let i=first;i<=last;i++){
      const tr=el("tr");tr.dataset.k=i;
      tr.setAttribute("aria-current",String(i===cursor));
      for(const s of [String(i),...S.record(result,i)])tr.append(el("td","",s));
      tr.onclick=()=>inspect(i);body.append(tr);
    }
    $("seriesRange").textContent="第 "+first+" – "+last+" 项";
    $("seriesPage").value=currentPage;$("seriesPage").max=maxPages;
    $("pageTotal").textContent="/ "+maxPages+" 页";
    $("seriesPages").hidden=maxPages<2;
    $("prevTerms").disabled=currentPage===1;$("nextTerms").disabled=currentPage===maxPages;
  }
  function inspect(k){
    if(!result)return;
    cursor=Math.max(1,Math.min(result.n,Math.round(k)));
    $("seriesCursor").value=cursor;
    const caption=names[tab].replace("k",cursor)+"　"+S.record(result,cursor)[tab];
    $("inspectSeries").textContent=caption;$("seriesCursor").setAttribute("aria-valuetext",caption);
    $("useTerm").disabled=cursor===result.n;
    for(const row of $("seriesRows").children)row.setAttribute("aria-current",String(+row.dataset.k===cursor));
    redraw();
  }
  function changeTab(next){
    tab=next;active($("seriesTabs"),"data-plot",tab);
    if(!result)return;
    dataset=S.scaleData(result[fields[tab]]);
    const info=[];
    if(dataset.exp)info.push("纵轴读数需乘以 10^"+dataset.exp+"。");
    if(dataset.values.includes(null))info.push("超出范围的值已跳过。");
    if(result.n>500)info.push("密集区间保留高低值，拖动可查看每项的数值。");
    $("plotNote").textContent=info.join("");inspect(cursor);
  }
  const left=54,right=22;
  function redraw(){if(!frame)frame=requestAnimationFrame(paint);}
  function paint(){
    frame=0;if(!result||!canvas.clientWidth)return;
    const c=palette(),ctx=canvas.getContext("2d"),w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(devicePixelRatio||1,2.5);
    if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){
      canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    }
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
    const {values}=dataset,top=21,bottom=h-30,N=values.length,width=w-left-right;
    const xs=i=>N===1?left+width/2:left+i*width/(N-1);
    let lo=0,hi=0;
    for(const v of values)if(v!=null){lo=Math.min(lo,v);hi=Math.max(hi,v);}
    if(lo===hi)hi=1;
    const pad=(hi-lo)*.05,ys=y=>bottom-(bottom-top)*(y-lo+pad)/(hi-lo+2*pad);
    const step=nice((hi-lo)/Math.max(3,(bottom-top)/44));
    const color=[c.blue,c.violet,c.gold][tab];
    function line(x,y,x2,y2,col,size=1,a=1,dash=[]){
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x2,y2);ctx.strokeStyle=col;
      ctx.lineWidth=size;ctx.setLineDash(dash);ctx.globalAlpha=a;ctx.stroke();ctx.globalAlpha=1;
    }
    ctx.font='12px "Segoe UI",system-ui';ctx.fillStyle=c.muted;ctx.textAlign="right";ctx.textBaseline="middle";
    for(let i=Math.ceil(lo/step);i<=hi/step+1e-12;i++){
      const y=ys(i*step);
      line(left-6,y,w-right+6,y,c.grid,1,i===0?.65:.27);
      ctx.fillText(StudyMath.fmt(i*step,5),left-12,y,39);
    }
    ctx.textAlign="center";
    const dx=nice(Math.max(1,(N-1)*40/width));
    for(let i=0;i<N;i+=dx)if(N-1-i>=dx*.7||i===0)ctx.fillText(String(i+1),xs(i),h-13);
    if(N>1)ctx.fillText(String(N),xs(N-1),h-13);
    const base=ys(0),thin=N>width/3,indices=[];
    if(thin){
      // 每个像素列保留最小值和最大值，交错数列不会因等间隔抽样消失。
      for(let i=0,j=0;i<N;i=j){
        let min=i,max=i;
        for(j=i+1;j<N&&Math.floor(xs(j))===Math.floor(xs(i));j++){
          if(values[j]<values[min])min=j;
          if(values[j]>values[max])max=j;
        }
        indices.push(Math.min(min,max));if(min!==max)indices.push(Math.max(min,max));
      }
    }else for(let i=0;i<N;i++)indices.push(i);
    let prev=null;
    for(const i of indices){
      const v=values[i];if(v==null){prev=null;continue;}
      const x=xs(i),y=ys(v);
      if(!thin)line(x,base,x,y,color,N>40?1:2,.28);
      if(prev)line(...prev,x,y,color,thin?1.25:2,thin?.8:.94);
      if(N<=width/8){
        ctx.beginPath();ctx.arc(x,y,N<25?4.2:2.6,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();
        ctx.strokeStyle=c.paper;ctx.lineWidth=1.5;ctx.stroke();
      }
      prev=[x,y];
    }
    const x=xs(cursor-1),v=values[cursor-1];
    line(x,top-8,x,bottom+3,color,1.3,.72,[4,4]);ctx.setLineDash([]);
    if(v!=null){
      const y=ys(v);
      ctx.beginPath();ctx.arc(x,y,11,0,Math.PI*2);ctx.fillStyle=color;ctx.globalAlpha=.16;ctx.fill();ctx.globalAlpha=1;
      ctx.beginPath();ctx.arc(x,y,5.6,0,Math.PI*2);ctx.fillStyle=c.paper;ctx.fill();ctx.strokeStyle=color;ctx.lineWidth=2.7;ctx.stroke();
    }
  }
  function inspectAt(e){
    if(!result)return;
    const r=canvas.getBoundingClientRect(),x=(e.clientX-r.left)*canvas.clientWidth/r.width;
    inspect(1+(x-left)/(canvas.clientWidth-left-right)*(result.n-1));
  }
  canvas.onpointerdown=e=>{if(e.button!==0)return;canvas.setPointerCapture(e.pointerId);inspectAt(e);};
  canvas.onpointermove=e=>{if(canvas.hasPointerCapture(e.pointerId)||e.pointerType==="mouse")inspectAt(e);};
  canvas.onkeydown=e=>{
    if(e.key==="ArrowRight"||e.key==="ArrowLeft"){
      inspect(cursor+(e.key==="ArrowRight"?1:-1));e.preventDefault();
    }
  };
  $("seriesCursor").oninput=e=>inspect(e.target.valueAsNumber);
  $("useTerm").onclick=()=>{n.value=cursor;run(true);};
  $("seriesPage").onchange=e=>renderTable(e.target.value);
  $("seriesPage").onkeydown=e=>{if(e.key==="Enter")renderTable(e.target.value);};
  $("prevTerms").onclick=()=>renderTable(currentPage-1);$("nextTerms").onclick=()=>renderTable(currentPage+1);
  function shift(d){
    n.value=Math.max(1,Math.min(S.maxN,(n.valueAsNumber||1)+d));run(false);
  }
  $("lessTerm").onclick=()=>shift(-1);$("moreTerm").onclick=()=>shift(1);
  $("runSeries").onclick=()=>run(true);
  $("randomSeries").onclick=()=>{
    let row=S.random(mode);
    for(let i=0;i<5&&row.formula===formula.value;i++)row=S.random(mode);
    configure(row);flash(formula);
  };
  for(const input of [formula,initial,n]){
    input.addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.isComposing){e.preventDefault();run(true);}});
    input.addEventListener("input",invalidate);
  }
  document.querySelectorAll("[data-mode]").forEach(b=>b.onclick=()=>{
    drafts[mode]=read();const target=b.dataset.mode;
    if(target!==mode)configure({...drafts[target],mode:target});
  });
  document.querySelectorAll("[data-plot]").forEach(b=>b.onclick=()=>changeTab(+b.dataset.plot));
  S.examples.forEach((row,i)=>{
    const b=button(row.name,()=>{configure(row);reveal($("seriesResults"));});
    b.dataset.sortId="seq-"+i;$("seriesExamples").append(b);
  });
  redrawOnChange(canvas,redraw);
  function route(){
    const key=location.hash==="#recurrence"?"recurrence":"explicit";
    configure({...drafts[key],mode:key});
  }
  window.addEventListener("hashchange",route);route();
})();
