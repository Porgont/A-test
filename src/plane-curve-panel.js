function createCurvePanel(host){
  "use strict";
  const {$,button,el,active,options,status,stats,list,flash,task,palette}=StudyUI;
  const M=PlaneCurves,V=PlaneCurveView,S=host.state;
  const expr=$("expressions"),job=task("curveEngine","PlaneCurves.query",M.query);
  const cache=new Map(),drafts={};
  let mode="classic",kind="formula",editing=0,selected=0,counter=0,items=[],queryMode="parameter",intersections=[];
  let previousList="",previousQuery="",querySerial=0,previousInputs="";
  const analytic=()=>mode==="analytic",showPoints=()=>!analytic()||$("drawClassic").checked;
  const showCurves=()=>$("showCurves").checked;
  const choice=()=>items.find(o=>o.id===selected);
  const lookup=id=>items.find(o=>o.id===Number(id));
  const name=o=>"C"+o.id;
  const title=o=>name(o)+" · "+(o.curve.kind==="formula"?o.curve.title:M.forms[o.curve.kind].name);
  const tips={
    circle:"输入圆心和正半径。",
    ellipse:"输入两条轴的全长。长轴长应大于短轴长，半轴会自动折半。",
    hyperbola:"实轴和虚轴都填全长，焦点位于实轴上。两个长度都必须为正数。",
    parabola:"输入顶点和焦点之间的距离。开口向右时，方程为 (y − k)² = 4f(x − h)。"
  };
  function clearQuery(){
    querySerial++;job.cancel();intersections=[];
    status($("queryResult"),"");$("curveAnswers").replaceChildren();$("curveDefinitions").textContent="";$("querySteps").hidden=true;
    host.plot.request();
  }
  function knownData(id){
    const pt=host.points()[id],row=S().rows.find(o=>o.id===id);
    if(!pt||!row)return;
    return pt.map((x,i)=>GeoValues.fromSource(row.xy[i],x,S().values));
  }
  function controls(){
    const entry=choice(),both=queryMode==="intersection";
    $("curveOperations").hidden=!analytic()||!items.length;
    if(!entry)return;
    active($("curveQueries"),"data-query",queryMode);
    $("secondPick").hidden=!both;$("parameterData").hidden=both;
    $("variablePick").hidden=both||!entry.curve.params.length;
    const available=both?items.length>1:entry.curve.params.length>0;
    $("queryCurve").disabled=!available;$("queryCurve").textContent=both?"求交点":"求参数";
    $("curveInterval").hidden=!available;
    if(both)$("queryHelp").textContent=available?"交点会同时标在图上。点击结果可以定位到该点。":"请再添加一条曲线。";
    else if(!available)$("queryHelp").textContent="这条曲线没有待求参数。可点击「编辑」，用字母替换一个数。";
    else $("queryHelp").textContent=entry.curve.params.length===1?"代入已知点求 "+entry.curve.params[0]+"。点击一组解可更新滑条与图形。":"可联立多个点求解。只求一个字母时，其他参数使用当前值。";
    $("parameterData").hidden=both||!available;
    const signature=[selected,queryMode,...items.map(it=>it.id+":"+it.curve.title)].join("|");
    if(previousQuery!==signature){
      previousQuery=signature;
      const pairs=items.map(it=>[String(it.id),title(it)]);
      options($("firstCurve"),pairs,String(selected));
      options($("secondCurve"),pairs.filter(([s])=>Number(s)!==selected),$("secondCurve").value);
      const letters=entry.curve.params.map(k=>[k,k]);
      if(letters.length>1)letters.unshift(["*","全部参数"]);
      options($("curveParameter"),letters);
    }
    const pts=Object.entries(host.points());
    const inputSignature=JSON.stringify([pts,S().rows,S().values._exact]);
    if(previousInputs!==inputSignature){
      previousInputs=inputSignature;
      $("knownFromPlot").hidden=!pts.length;
      options($("useClassicPoint"),pts.map(([id])=>[id,id+" "+GeoValues.coord(knownData(id))]),$("useClassicPoint").value);
    }
  }
  function solve(){
    clearQuery();
    const both=queryMode==="intersection",one=choice(),other=both?lookup($("secondCurve").value):null;
    if(!one||both&&!other)return;
    const request={source:one.curve.source,other:other?.curve.source,values:S().values,key:$("curveParameter").value,
      points:$("knownXY").value,lo:$("searchLo").valueAsNumber,hi:$("searchHi").valueAsNumber};
    if(!Number.isFinite(request.lo)||!Number.isFinite(request.hi)||request.hi<=request.lo){
      $("curveInterval").open=true;
      status($("queryResult"),"请填写有效的搜索区间，下限必须小于上限。",true);return;
    }
    status($("queryResult"),"正在计算并代回检验…");
    const serial=querySerial;
    job.run(request,(r,error)=>{
      if(serial!==querySerial)return;
      if(error){status($("queryResult"),error,true);return;}
      status($("queryResult"),r.message);
      $("curveDefinitions").textContent=r.definitions.join("\n\n");
      $("querySteps").hidden=!r.steps.length;list($("curveProof"),r.steps);
      if(both&&r.answers.length){
        intersections=r.answers.map(({values:v})=>[v.x,v.y]);
        one.raw.hidden=other.raw.hidden=false;$("showCurves").checked=true;
        host.fit();refresh(false);
      }
      for(const [i,answer] of r.answers.entries()){
        const b=button("",()=>{
          if(both)host.plot.fit([intersections[i]],Math.max(5,Math.min(22,Math.abs(intersections[i][0]))));
          else{
            const old=host.snapshot();
            for(const [k,x] of Object.entries(answer.values))GeoValues.assign(S().values,k,x,answer.sources[k]||"");
            one.raw.hidden=false;$("showCurves").checked=true;
            host.update(false);host.save(old);host.fit();
          }
          if(innerWidth<=850||$("paper").getBoundingClientRect().bottom<165)host.jump("drawing");
        });
        const value=el("span","",both?"P"+(i+1)+"　":"");
        answer.label.split("，").forEach((s,j)=>{
          if(j)value.append("，");
          value.append(el("span","coordinate",s.trim()));
        });
        if(answer.decimal)value.append(el("small","decimal",answer.decimal));
        b.append(value,el("span","",both?"定位":"应用"));
        $("curveAnswers").append(b);
      }
      flash($("curveAnswers"));host.plot.request();
    });
  }
  function rawInput(){
    if(kind==="formula")return {kind,text:expr.value.trim()};
    const fields={};for(const [key] of M.forms[kind].fields)fields[key]=$("curveField"+key).value.trim();
    return {kind,fields,axis:$("curveAxis").value||"x"};
  }
  function preview(){
    if(kind==="formula")return;
    try{
      const c=M.build(rawInput()),env=M.defaults([c],S().values),info=M.inspect(c,env);
      const typed=GeoValues.envValues(env);
      const extra=c.params.length?"　"+c.params.map(k=>k+" "+GeoValues.eq(typed[k])).join("，"):"";
      status($("curvePreview"),info.equation+extra);
    }catch(e){status($("curvePreview"),e.message,true);}
  }
  function showForm(next,data){
    status($("curveNotice"),"");kind=next;active($("curveKinds"),"data-curve",kind);
    const formula=kind==="formula";
    $("expressionForm").hidden=!formula;$("conicForm").hidden=formula;
    $("curveEditTitle").textContent=editing?"编辑 C"+editing:"添加曲线";
    $("forgetEdit").hidden=!editing;
    $("commitCurve").textContent=editing?"保存修改":"添加到画布";
    if(formula){expr.value=data?.text||"";return;}
    const parabola=kind==="parabola";
    $("axisPrompt").hidden=kind==="circle";
    $("axisText").textContent=parabola?"开口方向":"焦点所在轴";
    options($("curveAxis"),parabola?[["right","向右  +x"],["left","向左  −x"],["up","向上  +y"],["down","向下  −y"]]:
      [["x","x 轴方向（水平）"],["y","y 轴方向（竖直）"]],data?.axis);
    const fields=$("curveFields");fields.replaceChildren();
    for(const [key,title,fallback] of M.forms[kind].fields){
      const label=el("label","",title),input=el("input","math-input");
      input.id="curveField"+key;input.value=data?.fields?.[key]??fallback;
      input.maxLength=45;input.autocomplete="off";input.autocapitalize="off";input.spellcheck=false;
      input.oninput=()=>{status($("curveNotice"),"");preview();};
      input.onkeydown=e=>{if(e.key==="Enter"&&!e.isComposing)commit();};
      label.append(input);fields.append(label);
    }
    $("curveTip").textContent=tips[kind]+" 数据中可以用字母表示未知量。";
    preview();
  }
  function edit(item){
    if(!editing)drafts[kind]=rawInput();
    editing=item.id;selected=item.id;
    showForm(item.curve.kind,item.curve.source);clearQuery();refresh(false);
    if(innerWidth<=850||$("curveEditor").getBoundingClientRect().top<0)host.jump("curveEditor");
    flash($("curveEditor"));
  }
  function cancelEdit(){
    editing=0;showForm(kind,drafts[kind]);
  }
  function commit(){
    try{
      const raw=rawInput(),batch=kind==="formula"?M.fromText(raw.text):[M.build(raw)];
      if(editing&&batch.length!==1)throw Error("编辑时请保留一条解析式。要批量添加，请先取消编辑。");
      if(S().curves.length+batch.length-(editing?1:0)>M.limits.curves)throw Error("同一画布最多显示 "+M.limits.curves+" 条曲线，请先移除不用的曲线。");
      const env=M.defaults(batch,S().values);
      for(const c of batch)M.inspect(c,env);
      const old=host.snapshot(),before=editing;
      if(editing){
        const it=S().curves.find(o=>o.id===editing);
        if(!it)throw Error("原曲线已被移除，请取消编辑后重新添加。");
        it.source=batch[0].source;it.hidden=false;selected=editing;
      }else{
        for(const c of batch){
          selected=++counter;S().curves.push({id:selected,source:c.source,hidden:false});
        }
      }
      S().values=env;$("showCurves").checked=true;
      if(before)cancelEdit();
      else if(kind==="formula")expr.value="";
      if(!batch.at(-1).params.length&&S().curves.length>=2)queryMode="intersection";
      else queryMode="parameter";
      host.update();host.save(old);host.fit();flash($("curveListPanel"));
      if(!batch.at(-1).params.length&&S().curves.length>1){
        const other=S().curves.at(-2);if(other.id!==selected)$("secondCurve").value=other.id;
      }
      status($("curveNotice"),before?"已更新 C"+before+"。":"已添加 "+batch.length+" 条曲线，可在曲线列表里编辑。");
      if(innerWidth<=850)host.jump("drawing");
    }catch(e){status($("curveNotice"),e.message,true);}
  }
  function choose(id){
    selected=id;clearQuery();refresh(false);host.plot.request();
  }
  function renderList(){
    const wrap=$("curves"),colors=palette();
    $("curveTotal").textContent=items.filter(o=>!o.hidden).length+" / "+items.length+" 可见";
    $("curveEmpty").hidden=!!items.length;
    const warnings=items.filter(o=>o.problem).map(o=>name(o)+"　"+o.problem);
    status($("curveWarnings"),warnings.join("　"),!!warnings.length);
    const signature=[selected,...items.map(o=>[o.id,o.curve.title,o.hidden].join(":"))].join("|");
    if(previousList!==signature){
      wrap.replaceChildren();previousList=signature;
      items.forEach(o=>{
        const entry=el("div","curve-entry"+(o.id===selected?" selected":"")+(o.hidden?" muted":""));
        const pick=button("",()=>choose(o.id),"curve-name");
        pick.append(el("i","",name(o)),el("span","",o.curve.title));
        pick.title="选择这条曲线参与计算";pick.setAttribute("aria-current",String(o.id===selected));
        const on=button(o.hidden?"显示":"隐藏",()=>{
          const old=host.snapshot(),it=lookup(o.id);it.raw.hidden=!it.raw.hidden;
          if(!it.raw.hidden)$("showCurves").checked=true;
          host.update();host.save(old);
        },"subtle");
        const change=button("编辑",()=>edit(lookup(o.id)),"subtle");
        const remove=button("移除",()=>{
          const old=host.snapshot();S().curves=S().curves.filter(x=>x.id!==o.id);
          if(editing===o.id)cancelEdit();
          status($("curveNotice"),"已移除 "+name(o)+"。可在画布上方撤销。");
          host.update();host.save(old);
        },"subtle");
        for(const b of [on,change,remove])b.setAttribute("aria-label",b.textContent+"曲线 "+name(o));
        entry.append(pick,on,change,remove);wrap.append(entry);
      });
    }
    for(const [i,row] of [...wrap.children].entries()){
      const it=items[i];
      row.querySelector("i").style.color=V.color(it.index,colors);
      row.querySelector(".curve-name span").textContent=it.info?.equation||it.curve.title;
    }
    const selectedItem=choice();
    $("curveFeatures").hidden=!selectedItem?.info?.info.length;
    if(!$("curveFeatures").hidden){
      $("curveEquation").textContent=selectedItem.info.equation;
      stats($("curveStats"),selectedItem.info.info);
    }
  }
  function collect(names){
    const raws=S().curves;
    if(analytic()&&!showPoints())names.clear();
    if(!raws.some(o=>o.id===selected))selected=raws.at(-1)?.id||0;
    if(editing&&!raws.some(o=>o.id===editing))cancelEdit();
    for(const id of cache.keys())if(!raws.some(o=>o.id===id))cache.delete(id);
    items=raws.map(raw=>{
      const signature=JSON.stringify(raw.source);
      if(cache.get(raw.id)?.signature!==signature)cache.set(raw.id,{curve:M.build(raw.source),signature});
      const curve=cache.get(raw.id).curve;
      for(const k of curve.params){
        if(analytic()||!raw.hidden&&showCurves())names.add(k);
        S().values[k]??=curve.suggested[k]??1;
      }
      const entry={curve,id:raw.id,raw,env:S().values,index:raw.id-1,hidden:raw.hidden};
      try{entry.info=M.inspect(curve,S().values);}catch(e){entry.problem=e.message;}
      return entry;
    });
  }
  function refresh(invalidate=true){
    if(invalidate)clearQuery();
    $("curveToggle").hidden=!items.length;
    if(analytic()){
      preview();renderList();controls();
      $("constraint").hidden=true;
    }else $("curveOperations").hidden=true;
  }
  function fitPoints(){
    if(!showCurves())return [];
    const pts=items.filter(o=>!o.hidden&&o.info).flatMap(it=>it.info.fit);
    for(const o of items){
      if(o.hidden||!o.info?.value)continue;
      const t=o.info.value(0);
      if(Number.isFinite(t)&&Math.abs(t)<1e7)pts.push(o.curve.dependent==="y"?[0,t]:[t,0]);
    }
    return pts.concat(intersections);
  }
  function paint(v){
    if(showCurves())V.render(v,items,analytic()?selected:0,analytic()&&$("curveAux").checked,intersections);
  }
  function switchTo(next){
    if(mode!==next&&next==="analytic"&&!items.length)$("drawClassic").checked=host.hasEdits();
    mode=next;
    const using=analytic();
    active($("planeModes"),"data-workspace",next);
    for(const id of ["classicSetup","drawModes","coordinates","planeResults","classicJumps","snapLabel"])$(id).hidden=using;
    for(const id of ["curveEditor","curveListPanel","analyticTools","analyticJumps"])$(id).hidden=!using;
    host.resetTool();host.update();host.fit();flash($(using?"curveEditor":"planeResults"));
    if(using)$("constraint").hidden=true;
  }
  function preset(next){
    if(!editing)drafts[kind]=rawInput();
    showForm(next,editing?null:drafts[next]);flash($(next==="formula"?"expressionForm":"conicForm"));
  }
  $("curveAxis").onchange=preview;
  $("commitCurve").onclick=commit;$("forgetEdit").onclick=cancelEdit;
  $("curveAux").onchange=()=>host.plot.request();
  $("showCurves").onchange=()=>{host.update();host.fit();};
  $("drawClassic").onchange=()=>{host.update();host.fit();};
  $("firstCurve").onchange=e=>choose(+e.target.value);
  for(const id of ["knownXY","curveParameter","secondCurve","searchLo","searchHi"])$(id).oninput=clearQuery;
  $("queryCurve").onclick=solve;
  $("addKnown").onclick=()=>{
    const pt=knownData($("useClassicPoint").value);if(!pt)return;
    const input=pt.map(v=>GeoValues.asInput(v)||"≈"+GeoValues.val(v));
    $("knownXY").value=[$("knownXY").value.trim(),input.join(", ")].filter(Boolean).join("\n");clearQuery();
  };
  for(const b of document.querySelectorAll("[data-workspace]"))b.onclick=()=>switchTo(b.dataset.workspace);
  for(const b of document.querySelectorAll("[data-curve]"))b.onclick=()=>preset(b.dataset.curve);
  for(const b of document.querySelectorAll("[data-query]"))b.onclick=()=>{
    queryMode=b.dataset.query;clearQuery();controls();
  };
  for(const b of document.querySelectorAll("[data-formula]"))b.onclick=()=>{
    expr.value=b.dataset.formula;expr.focus({preventScroll:true});status($("curveNotice"),"");
  };
  expr.oninput=()=>status($("curveNotice"),"");
  expr.onkeydown=e=>{if(e.key==="Enter"&&(e.ctrlKey||e.metaKey)){e.preventDefault();commit();}};
  new MutationObserver(()=>{if(analytic())renderList();}).observe(document.documentElement,{attributes:true,attributeFilter:["data-skin"]});
  function route(key){
    if(key==="curves"||Object.hasOwn(M.forms,key)){
      switchTo("analytic");preset(key==="curves"?"formula":key);return true;
    }
    if(analytic())switchTo("classic");return false;
  }
  return {analytic,showPoints,collect,refresh,fitPoints,paint,route};
}
