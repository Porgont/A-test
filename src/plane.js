/* 以点名连接对象。图、坐标表和几何计算共享同一份原始表达式。 */
(function(){
  "use strict";
  const {$,el,button,options,active,stats,status,list,flash,reduce}=StudyUI,P=PlaneMath;
  const {parse,fmt,dist,add,sub,scale,norm}=P,canvas=$("paper"),maxPoints=52;
  const roles={
    pair:["起点","终点"],angle:["端点","顶点","端点"],lines:["直线 1","经过","直线 2","经过"],
    distance:["点","直线起点","直线终点"],triangle:["顶点 1","顶点 2","顶点 3"],polygon:[],
    circle:["圆心","圆上点"],circum:["点 1","点 2","点 3"],circleLine:["圆心","圆上点","直线起点","直线终点"],
    circles:["圆心 1","圆上点","圆心 2","圆上点"]
  };
  const models={
    triangle:{pts:[[0,0],[6,0],[2,"t"]],edges:"AB BC CA",kind:"triangle"},
    rectangle:{pts:[[-3,-2],[3,-2],[3,2],[-3,2]],edges:"AB BC CD DA AC BD",kind:"lines",ids:"ACBD"},
    polygon:{pts:[[-3,-2],[4,-2],[4,2],[1,0],[-1,3],[-3,2]],edges:"AB BC CD DE EF FA",kind:"polygon"},
    circleLine:{pts:[[0,0],[0,3],[-4,"t-3"],[4,"t-3"]],edges:"CD",rings:"AB",kind:"circleLine"},
    circles:{pts:[[-2,0],[-2,3],[2,0],[2,3]],rings:"AB CD",kind:"circles"},
    blank:{pts:[],kind:"pair"}
  };
  const past=[],future=[],name=i=>String.fromCharCode(65+i%26)+(i>=26?"1":"");
  let state,coords={},expressions={},variables=[],result,construction,picking=null,chain=[],hover=null,tool="move",focusPoint="",editBefore="",varBefore="";
  const get=id=>state.rows.find(r=>r.id===id);
  const next=()=>Array.from({length:maxPoints},(_,i)=>name(i)).find(id=>!get(id));
  const labels=()=>state.rows.map(r=>r.id);
  const choices=()=>state.rows.map(r=>[r.id,r.id]);
  const serialize=()=>JSON.stringify(state);
  function save(before){
    if(before&&before!==serialize()&&past.at(-1)!==before){
      past.push(before);if(past.length>75)past.shift();future.length=0;
    }
    $("undoPlane").disabled=!past.length;$("redoPlane").disabled=!future.length;
  }
  function jump(id){
    document.activeElement?.blur();
    $(id).scrollIntoView({block:"start",behavior:reduce()?"instant":"smooth"});
  }
  function undo(redo){
    const from=redo?future:past,to=redo?past:future;
    if(!from.length)return;
    to.push(serialize());const old=state;state=JSON.parse(from.pop());
    setTool("move");render();
    const v=plot.view;
    if(old.model!==state.model||JSON.stringify(old.values)!==JSON.stringify(state.values)||v&&Object.values(coords).some(p=>{
      const [x,y]=v.screen(p);return x<7||y<7||x>v.w-7||y>v.h-7;
    }))fit();
  }
  function loadModel(key){
    const template=models[key]||models.triangle,old=state&&serialize();
    const pairs=s=>s?s.split(" ").map(str=>str.split("")):[];
    state={model:key,rows:template.pts.map((p,i)=>({id:name(i),xy:p.map(String)})),
      edges:pairs(template.edges),rings:pairs(template.rings),kind:template.kind,
      ids:template.ids?template.ids.split(""):template.pts.map((_,i)=>name(i)),aid:"centroid",curves:state?.curves||[],values:state?.curves.length?{...state.values}:{t:4}};
    $("draftX").value=$("draftY").value="";
    setTool(key==="blank"?"line":"move");render();save(old);fit();
  }
  function clearSolve(){
    status($("conditionInfo"),"");$("conditionRoots").replaceChildren();
  }
  function refreshGoal(reset=false){
    const goal=$("goal").value;
    $("targetLabel").hidden=["parallel","perp","on"].includes(goal);
    if(reset)$("desired").value=({area:12,angle:60,distance:2,length:5,cos:"1/2",sin:"1/2"})[goal]||"0";
    clearSolve();
  }
  function constraints(){
    const goals=P.goals[state.kind],used=new Set();
    for(const id of state.ids)for(const expr of expressions[id]||[])for(const v of expr?.names||[])used.add(v);
    const keys=[...used].sort(),signature=[state.kind,...keys].join("|"),panel=$("constraint");
    panel.hidden=!keys.length||!goals;
    if(panel.hidden||panel.dataset.current===signature)return;
    panel.dataset.current=signature;
    options($("unknown"),keys.map(x=>[x,x]),$("unknown").value);options($("goal"),goals);
    refreshGoal(true);
  }
  function findParameter(){
    const key=$("unknown").value,goal=$("goal").value,box=$("conditionInfo");
    clearSolve();
    try{
      if(state.ids.some(id=>!get(id)))throw Error("请先选择计算所需的点。");
      const source=state.ids.map(id=>get(id).xy);
      const target=parse($("targetLabel").hidden?"0":$("desired").value);
      if(target.names.length)throw Error("目标值只支持常数，例如 1/2 或 √(2)/2。");
      const lo=$("lower").valueAsNumber,hi=$("upper").valueAsNumber;
      const r=P.solve(state.kind,source,state.values,key,goal,target.number(),lo,hi,target.text);
      if(r.identity){status(box,"化简后条件恒等，不能唯一确定 "+key+"。仍须排除图形退化及不满足原条件的值。");return;}
      const explanation=[r.formula,r.poly,...r.definitions].join("\n")+"\n";
      if(!r.values.length){status(box,explanation+"这个区间内没有找到符合条件的值。可调整范围再试。");return;}
      status(box,explanation+"找到 "+r.values.length+" 个候选值并已代回检验。点击数值可更新图形。");
      for(const {value:x,label,source} of r.entries){
        const b=button(label,()=>{
          const old=serialize();GeoValues.assign(state.values,key,x,source);update(false);save(old);fit();
          if(innerWidth<=850)jump("drawing");
        });
        $("conditionRoots").append(b);
      }
    }catch(e){status(box,e.message,true);}
  }
  function sliders(){
    const box=$("planeVars"),signature=variables.join("|");box.hidden=!variables.length;
    if(box.dataset.keys!==signature){
      box.dataset.keys=signature;box.replaceChildren();
      for(const key of variables){
        const row=el("div","plane-var"),range=el("input"),value=el("input");
        range.type="range";range.step="0.01";value.type="number";value.step="any";
        range.setAttribute("aria-label","参数 "+key);value.setAttribute("aria-label",key+" 的数值");
        const reset=()=>{if(varBefore)save(varBefore);varBefore="";};
        for(const input of [range,value]){
          input.addEventListener("input",()=>{
            if(!varBefore)varBefore=serialize();
            if(!Number.isFinite(input.valueAsNumber)){input.setAttribute("aria-invalid","true");return;}
            input.removeAttribute("aria-invalid");GeoValues.assign(state.values,key,input.valueAsNumber);update();
          });
          input.addEventListener("change",reset);
          input.addEventListener("blur",()=>{input.removeAttribute("aria-invalid");input.value=state.values[key];reset();});
        }
        row.append(el("b","",key),range,value);box.append(row);
      }
    }
    const typed=GeoValues.envValues(state.values);
    for(const [i,key] of variables.entries()){
      const v=state.values[key],row=box.children[i],[label,range,value]=row.children;
      label.textContent=GeoValues.paramLabel(key,typed[key]);
      const bound=Math.max(10,Math.ceil(Math.abs(v)/5)*5);
      range.min=-bound;range.max=bound;range.value=v;
      if(document.activeElement!==value)value.value=Number(v.toPrecision(11));
    }
  }
  function update(invalidate=true){
    if(invalidate)clearSolve();
    const names=new Set(),issues=[];
    coords={};expressions={};
    for(const {id,xy} of state.rows){
      expressions[id]=xy.map((s,i)=>{
        const input=$("coord"+id+i);input?.removeAttribute("aria-invalid");
        try{
          const expr=parse(s);
          for(const x of expr.names){names.add(x);if(!Object.hasOwn(state.values,x))state.values[x]=2;}
          return expr;
        }catch(e){issues.push(id+" 的 "+(i?"y":"x")+" 坐标："+e.message);input?.setAttribute("aria-invalid","true");return null;}
      });
    }
    for(const {id} of state.rows){
      const point=expressions[id].map((expr,i)=>{
        if(!expr)return NaN;
        try{return expr.number(state.values);}
        catch(e){issues.push(id+" 的 "+(i?"y":"x")+" 坐标："+e.message);$("coord"+id+i)?.setAttribute("aria-invalid","true");return NaN;}
      });
      if(point.every(Number.isFinite))coords[id]=point;
    }
    status($("pointInfo"),issues[0]||"",!!issues.length);
    layers.collect(names);
    variables=[...names].sort();sliders();constraints();layers.refresh(invalidate);
    result=null;construction=null;
    try{
      if(state.ids.length<(roles[state.kind].length||3)||state.ids.some(id=>!id))
        throw Error("请先在图上或坐标表中添加点。此项计算至少需要 "+(roles[state.kind].length||3)+" 个选点。");
      if(state.ids.some(id=>!coords[id]))throw Error(issues[0]||"点的坐标无效，请检查输入。");
      result=P.measure(state.kind,state.ids.map(id=>coords[id]),state.ids,state.ids.map(id=>get(id).xy),state.values);
      construction=result.constructions?.[state.aid];
      $("planeMain").textContent=result.title;$("planeDetail").textContent=result.detail;
      $("aids").hidden=!result.constructions;active($("aids"),"data-aid",state.aid);
      stats($("planeStats"),result.stats);list($("planeProof"),result.steps);
      $("planeAnswer").hidden=false;status($("planeError"),"");
    }catch(e){
      $("planeAnswer").hidden=true;status($("planeError"),e.message,!!state.rows.length&&state.ids.every(Boolean));
    }
    plot.request();
  }
  function configure(kind,ids=[]){
    const previous=state.kind;state.kind=kind;
    const options=labels();
    if(!ids.length){
      const first=state.rings[0],edges=state.edges;
      if(kind==="circles"&&first)ids=state.rings.slice(0,2).flat();
      else if(kind==="circleLine"&&first)ids=first.concat(edges[0]||[]);
      else if(kind==="circle"&&first)ids=first.slice();
      else if(kind==="lines"&&edges.length>=2)ids=edges.slice(0,2).flat();
      else if(kind==="polygon")ids=options;
      else ids=previous==="polygon"?state.ids.slice():[...new Set(state.ids.filter(Boolean))];
    }
    state.ids=ids.filter(id=>get(id));
    if(kind!=="polygon"){
      const count=roles[kind].length;
      state.ids=state.ids.slice(0,count);
      while(state.ids.length<count)state.ids.push(options.find(id=>!state.ids.includes(id))||"");
    }
    $("planeKind").value=kind;
  }
  function argumentsUI(){
    $("planeKind").value=state.kind;
    const wrap=$("planeArguments");wrap.replaceChildren();
    if(state.kind==="polygon"){
      const label=el("label","","顶点顺序（沿边界依次填写）"),input=el("input");
      input.id="polygonIds";input.value=state.ids.join(" ");input.maxLength=200;input.placeholder="A B C D";
      function setOrder(){
        const s=input.value.toUpperCase().replace(/[\s,，、→-]/g,"");
        const ids=s.match(/[A-Z]\d*/g)||[];
        if(ids.length>1&&ids[0]===ids.at(-1))ids.pop();
        if(ids.length<3||ids.some(id=>!get(id))||/^[^A-Z]|[^0-9A-Z]/.test(s)||ids.length>maxPoints){
          status($("planeError"),"按顺序输入已有点名，例如 A B C D。",true);input.setAttribute("aria-invalid","true");$("planeAnswer").hidden=true;
          result=null;plot.request();return;
        }
        state.ids=ids;input.removeAttribute("aria-invalid");update();
      }
      input.addEventListener("input",setOrder);
      label.append(input);wrap.append(label);return;
    }
    roles[state.kind].forEach((text,i)=>{
      const label=el("label",picking?.length===i?"next":"",text),select=el("select");
      select.setAttribute("aria-label",text+" "+(i+1));
      options(select,[["","选点"],...choices()],state.ids[i]||"");
      select.addEventListener("change",()=>{state.ids[i]=select.value;picking=null;help();update();});
      label.append(select);wrap.append(label);
    });
  }
  function pointsUI(){
    const box=$("pointRows");box.replaceChildren();
    for(const row of state.rows){
      const line=el("div","point-grid");line.append(el("span","",row.id));
      row.xy.forEach((s,i)=>{
        const input=el("input","math-input");
        input.id="coord"+row.id+i;input.setAttribute("aria-label",row.id+" 的 "+(i?"纵":"横")+"坐标");
        input.maxLength=80;input.value=s;input.autocomplete="off";input.spellcheck=false;
        input.addEventListener("focus",()=>{focusPoint=row.id;editBefore=serialize();plot.request();});
        input.addEventListener("input",()=>{row.xy[i]=input.value;update();});
        input.addEventListener("blur",()=>{save(editBefore);editBefore="";focusPoint="";plot.request();});
        input.addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.isComposing){input.blur();fit();}});
        line.append(input);
      });
      const remove=button("×",()=>{
        const old=serialize();state.rows=state.rows.filter(r=>r.id!==row.id);
        for(const list of ["edges","rings"])state[list]=state[list].filter(pair=>!pair.includes(row.id));
        state.ids=state.ids.filter(id=>id!==row.id);chain=[];picking=null;render();save(old);
      },"subtle");
      remove.setAttribute("aria-label","删除点 "+row.id);line.append(remove);box.append(line);
    }
    $("draftName").textContent=next()||"—";$("appendPoint").disabled=!next();
    $("objectCount").textContent=state.rows.length+" 点 · "+state.edges.length+" 线段 · "+state.rings.length+" 圆";
  }
  function linksUI(){
    const box=$("objectList"),ids=labels();box.replaceChildren();
    for(const [key,fallback] of [["edgeStart",ids[0]],["edgeEnd",ids[1]]]){
      const field=$(key);options(field,choices(),ids.includes(field.value)?field.value:fallback);
    }
    $("appendEdge").disabled=ids.length<2;
    for(const list of ["edges","rings"])state[list].forEach(([a,b],i)=>{
      const label=list==="edges"?a+"–"+b:"⊙"+a+" 过 "+b;
      const remove=button(label,()=>{
        const old=serialize();state[list].splice(i,1);chain=[];render();save(old);
      },"subtle");
      remove.append(el("span","","×"));remove.setAttribute("aria-label","移除"+label);box.append(remove);
    });
  }
  function render(){
    $("model").value=state.model;
    configure(state.kind,state.ids);pointsUI();linksUI();argumentsUI();
    help();update();save();status($("edgeInfo"),"");
  }
  function addPoint(xy){
    const id=next();if(!id)throw Error("画布最多容纳 "+maxPoints+" 个点，请先移除不用的点。");
    state.rows.push({id,xy:xy.map(String)});return id;
  }
  function connect(a,b,circle=false){
    if(!a||!b||a===b)throw Error("请选两个不同的点。");
    const list=circle?state.rings:state.edges;
    if(list.some(([x,y])=>x===a&&y===b||!circle&&x===b&&y===a))return false;
    list.push([a,b]);return true;
  }
  function appendPoint(){
    const xy=[$("draftX").value.trim(),$("draftY").value.trim()],old=serialize();
    try{
      for(const s of xy)parse(s);
      const id=addPoint(xy);$("draftX").value=$("draftY").value="";
      $("edgeStart").value=labels().at(-2)||id;
      setTool("move");render();$("edgeEnd").value=id;save(old);fit();$("draftX").focus({preventScroll:true});
    }catch(e){status($("pointInfo"),e.message,true);}
  }
  function appendEdge(){
    const a=$("edgeStart").value,b=$("edgeEnd").value,ring=$("objectKind").value==="circle",old=serialize();
    try{
      const cycle=ring?[]:pathTo(b,a);
      if(!connect(a,b,ring))throw Error("该对象已存在，选择其他点即可继续。");
      if(ring)configure("circle",[a,b]);
      else if(cycle.length>=3)chooseShape(cycle);
      else if(!result||state.kind==="pair")configure("pair",[a,b]);
      setTool("move");render();save(old);fit();$("edgeStart").value=b;
      const remaining=labels().filter(x=>x!==b);
      $("edgeEnd").value=remaining.find(x=>!state.edges.some(p=>p.includes(b)&&p.includes(x)))||remaining[0];
    }catch(e){status($("edgeInfo"),e.message,true);}
  }
  // 连接已有的点时，选取新闭合的最短简单回路，避免将辅助点当作顶点。
  function pathTo(a,b){
    const seen=new Set([a]),paths=[[a]];
    for(const path of paths){
      const last=path.at(-1);
      for(const pair of state.edges){
        if(!pair.includes(last))continue;
        const other=pair.find(x=>x!==last);
        if(other===b)return [...path,b];
        if(!seen.has(other)){seen.add(other);paths.push([...path,other]);}
      }
    }
    return [];
  }
  function chooseShape(ids){
    configure(ids.length===3?"triangle":"polygon",ids);
    if(ids.length===3)state.aid="none";
  }
  function help(message="",error=false){
    if(layers.analytic()){
      canvas.dataset.tool="move";$("chainActions").hidden=true;
      status($("drawHelp"),message||"拖动画布平移，滚轮或双指缩放。相同字母共用一个滑条。",error);
      return;
    }
    const selecting=!!picking,polygon=state.kind==="polygon";
    canvas.dataset.tool=selecting?"pick":tool;
    active($("drawModes"),"data-draw",selecting?"":tool);
    $("pickPoints").setAttribute("aria-pressed",String(selecting));
    $("pickPoints").textContent=selecting?"取消选点":"在图上选点";
    $("chainActions").hidden=!selecting&&!chain.length;
    $("closeChain").hidden=selecting?!polygon||picking.length<3:tool!=="line"||chain.length<3;
    $("closeChain").textContent=selecting?"确认选点":"闭合";
    $("stopChain").textContent=selecting?"取消":"结束";
    const hints={
      move:"拖动点可改坐标，拖动空白处平移。滚轮或双指缩放。",
      point:"点击空白处添加点。切换到「连线」后，依次点击这些点。",
      line:chain.length?"已连接 "+chain.join(" → ")+"。"+(chain.length>=3?"点首点或「闭合」可测面积。":"继续点下一个顶点，完成后点「结束」。"):"依次点选顶点，或从起点拖到终点。点回首点闭合图形。",
      circle:chain.length?"圆心 "+chain[0]+"。再点一下确定半径。":"先点圆心，再点圆上一点。也可以从圆心向外拖动。"
    };
    const tip=selecting?(polygon?"依次点选多边形顶点，点回首点完成。":"请点选"+roles[state.kind][picking.length]+"。")+(picking.length?" 已选 "+picking.join(" → "):""):hints[tool];
    status($("drawHelp"),message||tip,error);
  }
  function setTool(mode){
    picking=null;chain=[];hover=null;tool=mode;
    $("pointerXY").textContent="";
    help();plot.request();
  }
  function finishPick(){
    if(!picking)return;
    if(state.kind==="polygon"&&picking.length<3){help("至少需要三个顶点。",true);return;}
    state.ids=picking.slice();setTool("move");argumentsUI();update();flash($("planeAnswer"));
  }
  function pick(id){
    if(!id){help("请点选画布上已有的点。",true);return;}
    if(state.kind==="polygon"){
      if(picking[0]===id){finishPick();return;}
      if(picking.includes(id)){help("顶点不能重复，请选择其他点。",true);return;}
    }
    picking.push(id);
    if(roles[state.kind].length===picking.length)finishPick();
    else{argumentsUI();help();plot.request();}
  }
  function drawAt(id,world){
    if(tool==="move")return;
    if(tool==="point"&&id){help("这里已有点 "+id+"，可在坐标表中编辑。");return;}
    const key=id||addPoint(snap(world));
    if(tool==="point"){
      if(state.rows.length===2)configure("pair",labels());
      return;
    }
    const last=chain.at(-1);
    if(!last){chain.push(key);return;}
    if(key===last){help("这里已有点 "+key+"，请点其他位置。",true);return;}
    if(tool==="circle"){
      connect(last,key,true);configure("circle",[last,key]);setTool("move");return;
    }
    const start=chain.indexOf(key),path=start>=0?chain.slice(start):pathTo(key,last);
    connect(last,key);
    if(path.length>=3){chooseShape(path);setTool("move");return;}
    configure("pair",[last,key]);
    chain=start===-1?[...chain,key]:[key];
  }
  function drawGesture(points){
    const old=serialize(),previous=chain.slice();
    try{
      for(const [id,world] of points)drawAt(id,world);
      render();save(old);flash($("planeMain"));
    }catch(e){state=JSON.parse(old);chain=previous;render();help(e.message,true);}
  }
  function fit(){
    const points=layers.showPoints()?Object.values(coords).slice():[];
    const curves=layers.fitPoints();
    const addCircle=([p,r])=>{if(p&&Number.isFinite(r)&&r<1e10)points.push(add(p,[r,r]),sub(p,[r,r]));};
    if(layers.showPoints())for(const [a,b] of state.rings)if(coords[a]&&coords[b])addCircle([coords[a],dist(coords[a],coords[b])]);
    if(layers.showPoints())for(const circle of [...result?.circles||[],...construction?.circles||[]])addCircle(circle);
    points.push(...curves);
    plot.fit(points,layers.analytic()?(curves.length>1?6:12):points.length>1?2.5:12);
  }
  function snap(world){
    const step=Number($("snap").value);
    return world.map(v=>{
      const x=step?Math.round(v/step)*step:v;
      if(!Number.isFinite(x)||Math.abs(x)>1e8)throw Error("坐标超出范围。请点击「适应」重新定位。");
      return Number(x.toPrecision(step?12:7));
    });
  }
  function nearest(pixel,v,e){
    let radius=e.pointerType==="touch"?21:13,id="";
    for(const [key,pt] of Object.entries(coords)){
      const gap=dist(pixel,v.screen(pt));
      if(gap<radius){radius=gap;id=key;}
    }
    return id;
  }
  function pointLabel(id){
    const row=get(id);
    return id+" "+GeoValues.coord(coords[id].map((x,i)=>GeoValues.fromSource(row.xy[i],x,state.values)));
  }
  function preview(pixel,world,v,e){
    if(layers.analytic()){
      $("pointerXY").textContent="≈ "+P.coord(world.map(x=>Number(x.toPrecision(5))));return;
    }
    const id=nearest(pixel,v,e);
    try{
      hover={id,point:id?coords[id]:snap(world)};
      canvas.classList.toggle("over-point",!!id);
      $("pointerXY").textContent=id?pointLabel(id):($("snap").value==="0"?"≈ ":"")+P.coord(hover.point);
    }catch(_){hover=null;}
    plot.request();
  }
  function begin(pixel,world,v,e){
    if(layers.analytic())return null;
    const id=nearest(pixel,v,e);
    if(picking)return {op:"pick",id};
    if(tool==="line"||tool==="circle")return {op:"sketch",id,world};
    if(!id)return null;
    const before=serialize(),point=coords[id],row=get(id);
    return {op:"move",id,before,world,point,xy:row.xy.slice(),axes:expressions[id].map((expr,i)=>{
      if(!expr.names.length)return true;
      if(expr.names.length===1&&row.xy[i].trim()===expr.names[0])return expr.names[0];
      return false;
    })};
  }
  function drag(item,pixel,world,v,e){
    if(item.op==="pick")return;
    if(item.op==="sketch"){
      preview(pixel,world,v,e);
      if(hover&&!chain.length)hover.from=coords[item.id]||item.world;
      return;
    }
    let xy;
    try{xy=snap(add(item.point,sub(world,item.world)));}catch(err){help(err.message,true);return;}
    const row=get(item.id);
    if(!row)return;
    const moved=[];
    for(let i=0;i<2;i++){
      const axis=item.axes[i];
      if(axis===true){
        if(Math.abs(world[i]-item.world[i])*v.unit<1.5)row.xy[i]=item.xy[i];
        else row.xy[i]=String(xy[i]);
        $("coord"+row.id+i).value=row.xy[i];
      }else if(axis){
        if(!moved.includes(axis)){GeoValues.assign(state.values,axis,xy[i]);moved.push(axis);}
      }
    }
    focusPoint=item.id;update();
    if(coords[row.id])$("pointerXY").textContent=pointLabel(row.id);
    help(item.axes.includes(false)?"含公式的坐标已锁定，可用滑条修改参数。":moved.length?"同步调整参数 "+moved.join("、"):"");
  }
  function end(item,pixel,world,v,e){
    if(item.op==="sketch"){
      const id=nearest(pixel,v,e),points=chain.length?[]:[[item.id,item.world]];
      if(!chain.length&&id&&item.id===id){hover=null;return;}
      points.push([id,world]);drawGesture(points);
    }else if(item.op==="move"){
      drag(item,pixel,world,v,e);focusPoint="";save(item.before);help();
    }
    hover=null;plot.request();
  }
  function cancel(item){
    focusPoint="";hover=null;
    if(item?.before){state=JSON.parse(item.before);render();}
    plot.request();
  }
  function tap(item,pixel,world,v,e){
    if(layers.analytic()){preview(pixel,world,v,e);return;}
    if(picking){pick(item?.id);return;}
    if(tool==="move"){
      if(item?.id){
        const row=get(item.id);
        $("pointerXY").textContent=pointLabel(row.id);
        help(row.id+" ("+row.xy.join(", ")+") · 拖动顶点，或在下方坐标表里修改。");
      }else help();
      return;
    }
    drawGesture([[item?.id||nearest(pixel,v,e),world]]);
  }
  function paint(v){
    layers.paint(v);if(!layers.showPoints())return;
    const {c,ctx,w,h,screen,unit,stroke,segment,dot,label}=v,show=$("showTags").checked;
    const tint=(color,opacity)=>{ctx.save();ctx.fillStyle=color;ctx.globalAlpha=opacity;ctx.fill();ctx.restore();};
    function circle(p,r,color,fill=false,dash=[]){
      if(!p||!(r>0)||r*unit>2e7)return;
      ctx.save();ctx.beginPath();ctx.arc(...screen(p),unit*r,0,2*Math.PI);
      if(fill)tint(color,.075);
      ctx.lineWidth=2.1;ctx.strokeStyle=color;ctx.setLineDash(dash);ctx.stroke();ctx.restore();
    }
    function shape(points){
      if(!points?.length)return;
      ctx.beginPath();points.forEach((p,i)=>i?ctx.lineTo(...screen(p)):ctx.moveTo(...screen(p)));
      ctx.closePath();tint(c.blue,.115);
      for(let i=0;i<points.length;i++)segment(points[i],points[(i+1)%points.length],c.blue,2.2);
    }
    function infinite([a,b],i){
      const color=i?c.violet:c.blue,p=screen(a),q=screen(b),u=sub(q,p);
      if(!norm(u))return;
      const delta=scale(u,(dist(p,[w/2,h/2])+w+h)/norm(u));
      stroke(sub(p,delta),add(p,delta),color,1.6,[7,5],.74);segment(a,b,color,2.4);
    }
    function mark([p,s]){
      if(!p.every(Number.isFinite))return;
      const same=Object.entries(coords).find(([,q])=>dist(p,q)*unit<2);
      dot(p,same?8:4.6,c.gold,c.paper,1.5);
      if(show)label(p,s,c.gold,9,same?17:-10);
    }
    function angle([o,u,t]){
      const start=-Math.atan2(u[1],u[0]),end=-Math.atan2(t[1],t[0]);
      const sweep=Math.atan2(Math.sin(end-start),Math.cos(end-start));
      const r=Math.min(34,Math.min(norm(u),norm(t))*unit*.34);
      if(r<5)return;
      const p=screen(o);
      ctx.save();ctx.beginPath();ctx.moveTo(...p);
      if(Math.abs(Math.abs(sweep)-Math.PI/2)<1e-8){
        const a=scale([Math.cos(start),Math.sin(start)],r*.57),b=scale([Math.cos(end),Math.sin(end)],r*.57);
        ctx.lineTo(...add(p,a));ctx.lineTo(...add(add(p,a),b));ctx.lineTo(...add(p,b));
      }else ctx.arc(...p,r,start,start+sweep,sweep<0);
      ctx.closePath();tint(c.gold,.13);ctx.strokeStyle=c.gold;ctx.lineWidth=1.6;ctx.stroke();ctx.restore();
    }
    const visible=result&&!picking&&!(chain.length&&tool==="line");
    for(const [x,y] of state.rings)if(coords[x]&&coords[y])circle(coords[x],dist(coords[x],coords[y]),c.blue,true);
    if(visible)shape(result.fill);
    for(const [a,b] of state.edges)if(coords[a]&&coords[b])segment(coords[a],coords[b],c.blue,2.3);
    if(visible){
      result.lines.forEach(infinite);
      result.circles.forEach(([p,r],i)=>circle(p,r,i?c.violet:c.blue));
      for(const part of [result,construction])if(part){
        if(part===construction)for(const [p,r] of part.circles||[])circle(p,r,c.gold,false,[6,4]);
        for(const [a,b] of part.guides){
          const solid=part===result&&["angle","pair"].includes(state.kind);
          segment(a,b,solid?c.blue:c.gold,solid?2.5:1.65,solid?[]:[6,4]);
        }
      }
      result.arcs.forEach(angle);
      [...result.marks,...construction?.marks||[]].forEach(mark);
    }
    const selected=picking||chain;
    if(selected.length&&(picking?state.kind==="polygon":tool==="line")){
      for(let i=1;i<selected.length;i++)if(coords[selected[i-1]]&&coords[selected[i]])segment(coords[selected[i-1]],coords[selected[i]],c.gold,2.5);
    }
    const origin=coords[chain.at(-1)]||hover?.from;
    if(hover&&origin&&!picking){
      segment(origin,hover.point,c.gold,1.7,[6,4]);
      if(tool==="circle")circle(origin,dist(origin,hover.point),c.gold,false,[5,5]);
    }
    if(hover&&!hover.id&&(tool!=="move"&&!picking))dot(hover.point,4,c.gold);
    for(const [id,p] of Object.entries(coords)){
      const chosen=selected.includes(id)||id===focusPoint,over=hover?.id===id,color=chosen?c.gold:c.blue;
      if(over||chosen){ctx.save();ctx.globalAlpha=.16;dot(p,12,color,c.paper,0);ctx.restore();}
      dot(p,over?6:4.7,c.paper,color,2.5);
      if(show)label(p,id,chosen?c.gold:c.ink);
    }
  }
  const plot=createAxisPlot(canvas,paint,{
    start:begin,drag,end,tap,cancel,hover:preview,
    leave(){hover=null;$("pointerXY").textContent="";canvas.classList.remove("over-point");plot.request();},
    escape(){setTool("move");argumentsUI();}
  });
  // 当右侧过程较长时，让左栏滚到末尾后停住。较矮屏幕仍能先完整浏览左栏。
  const board=$("drawing").parentElement;
  new ResizeObserver(([entry])=>{
    if(entry.contentRect.height>0)board.style.setProperty("--board-height",Math.ceil(entry.contentRect.height)+"px");
  }).observe(board);
  const layers=createCurvePanel({state:()=>state,points:()=>coords,hasEdits:()=>past.length>0||state.model!=="triangle",
    snapshot:serialize,save,update,fit,jump,plot,resetTool:()=>setTool("move")});
  $("model").onchange=e=>loadModel(e.target.value);
  $("newPlane").onclick=()=>loadModel("blank");
  $("undoPlane").onclick=()=>undo(false);$("redoPlane").onclick=()=>undo(true);
  $("fitPlane").onclick=fit;$("zoomIn").onclick=()=>plot.zoom(1.35);$("zoomOut").onclick=()=>plot.zoom(1/1.35);
  $("showAxes").onchange=e=>plot.axes(e.target.checked);$("showTags").onchange=plot.request;
  document.querySelectorAll("[data-draw]").forEach(b=>b.onclick=()=>{setTool(b.dataset.draw);argumentsUI();});
  document.querySelectorAll("[data-jump]").forEach(b=>b.onclick=()=>jump(b.dataset.jump));
  document.querySelectorAll("[data-aid]").forEach(b=>b.onclick=()=>{state.aid=b.dataset.aid;update(false);});
  $("pickPoints").onclick=()=>{
    if(picking){setTool("move");argumentsUI();return;}
    if(!state.rows.length){status($("planeError"),"先在坐标系中画点，再选择计算对象。",true);return;}
    setTool("move");picking=[];argumentsUI();help();plot.request();
    if(innerWidth<=850||canvas.getBoundingClientRect().top<0)jump("drawing");
  };
  $("stopChain").onclick=()=>{setTool("move");argumentsUI();};
  $("closeChain").onclick=()=>picking?finishPick():drawGesture([[chain[0],coords[chain[0]]]]);
  $("planeKind").onchange=e=>{setTool("move");if(state.kind!==e.target.value)configure(e.target.value);argumentsUI();update();flash($("planeAnswer"));};
  $("objectKind").onchange=e=>$("edgeRelation").textContent=e.target.value==="circle"?"过":"至";
  $("appendPoint").onclick=appendPoint;$("appendEdge").onclick=appendEdge;
  for(const id of ["draftX","draftY"])$(id).onkeydown=e=>{
    if(e.key==="Enter"&&!e.isComposing){if(id==="draftX"&&!$("draftY").value)$("draftY").focus();else appendPoint();}
  };
  $("findParameter").onclick=findParameter;
  $("goal").onchange=()=>refreshGoal(true);
  for(const id of ["unknown","desired","lower","upper"]){
    $(id).oninput=clearSolve;$(id).onkeydown=e=>{if(e.key==="Enter"&&!e.isComposing)findParameter();};
  }
  window.addEventListener("keydown",e=>{
    if(e.defaultPrevented||e.target.matches?.("input,select,textarea")||e.isComposing)return;
    if(e.key==="Escape"){setTool("move");argumentsUI();return;}
    if(!(e.ctrlKey||e.metaKey))return;
    const key=e.key.toLowerCase();
    if(key==="z"||key==="y"){e.preventDefault();undo(e.shiftKey||key==="y");}
  });
  function route(){
    const key=location.hash.slice(1);
    if(!state)loadModel(Object.hasOwn(models,key)?key:"triangle");
    else if(Object.hasOwn(models,key)){layers.route("classic");loadModel(key);return;}
    layers.route(key);
  }
  window.addEventListener("hashchange",route);route();
})();
