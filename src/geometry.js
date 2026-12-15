// 每个模型独立保留编辑状态。连接记录引用点名，计算直接引用坐标，补画辅助线不会改变题目。
(function(){
  "use strict";
  const $=id=>document.getElementById(id);
  const {parse,analyze,solve,normal,minus,len,dot,fmt}=SpaceMath;
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
  const entries=(obj,selected)=>Object.entries(obj).map(([k,s])=>'<option value="'+esc(k)+'"'+(k===selected?" selected":"")+'>'+esc(s)+'</option>').join("");
  const base={A:[0,0,0],B:[4,0,0],C:[4,4,0],D:[0,4,0]};
  const cubeFaces="ABCD EFGH ABFE BCGF CDHG DAHE";
  function model(coords,polygons,top,initialLine){
    const rows=Object.entries(coords).map(([name,p])=>({name,p:p.map(String)}));
    const faces=polygons?polygons.split(" ").map(s=>s.split("")):[];
    const edges=[];
    for(const face of faces)face.forEach((u,i)=>{
      const v=face[(i+1)%face.length];
      if(!edges.some(e=>e.includes(u)&&e.includes(v)))edges.push([u,v]);
    });
    const aliases=Object.fromEntries(rows.map(({name})=>[name,name]));
    return {rows,edges,faces,top,initialLine,aliases,values:{t:3},answers:{},connect:[]};
  }
  const models={
    pyramid:model({...base,P:[2,2,"t"]},"ABCD ABP BCP CDP DAP","P","PA"),
    cube:model({...base,E:[0,0,4],F:[4,0,4],G:[4,4,4],H:[0,4,4]},cubeFaces,"E","AG"),
    cuboid:model({A:[0,0,0],B:[6,0,0],C:[6,4,0],D:[0,4,0],E:[0,0,"t"],F:[6,0,"t"],G:[6,4,"t"],H:[0,4,"t"]},cubeFaces,"E","AG"),
    tetra:model({A:[0,0,0],B:[2,0,0],C:[1,"√(3)",0],P:[1,"√(3)/3","2√(6)/3"]},"ABC ABP BCP CAP","P","PA"),
    prism:model({A:[0,0,0],B:[4,0,0],C:[1,3,0],D:[0,0,"t"],E:[4,0,"t"],F:[1,3,"t"]},"ABC DEF ABED BCEF CAFD","D","AE"),
    custom:model({A:[0,0,0],B:[3,0,0]},"","D","AB"),
    vector:model({u:[1,0,0],v:[0,1,"t"],w:[0,0,1],p:[2,3,4]},"")
  };
  const groups={
    lp:[["直线",2],["平面",3]],pp:[["平面 1",3],["平面 2",3]],ll:[["直线 1",2],["直线 2",2]],
    dihedral:[["一侧的点",1],["公共棱",2],["另一侧",1]],pl:[["点",1],["直线",2]],pf:[["点",1],["平面",3]],
    pair:[["两点",2]],plane:[["平面",3]],tetra:[["顶点",1],["底面",3]],sphere:[["球心",1],["球面点",1],["平面",3]],
    vectors:[],basis:[]
  };
  const hints={
    lp:"角度取 0° 至 90°。方向与平面平行时，另检验直线是否在平面内。",
    pp:"取两法向量的锐角或直角。若题目指定了棱和两侧的点，请选“指定二面角”。",
    ll:"比较两条直线的方向，再用两条直线间的距离判定是否相交。",
    dihedral:"例如 P–AB–C。棱外的 P、C 分别指定两个半平面，角度范围为 0° 至 180°。",
    vectors:"按顺序计算 u × v。调换两个向量，叉积方向相反。",
    basis:"判断 u、v、w 是否构成基底，并将 p 用它们表示。",
    pair:"k = 0.5 时取中点，k 在 [0, 1] 外时取延长线上的点。",
    plane:"设法向量与平面内两个不共线向量都垂直。法向量的非零倍数也满足条件。",
    pl:"求垂足、距离和关于直线的对称点。",
    pf:"求垂足、距离和关于平面的对称点。",
    tetra:"用底面和顶点确定三棱锥，同时检查四点是否共面。",
    sphere:"指定球心和球面上的一点，再选三个不共线的点确定截面所在平面。"
  };
  const goals={
    lp:"angle sin cos parallel perp",pp:"angle sin cos parallel perp",ll:"angle sin cos parallel perp coplanar",
    dihedral:"angle sin cos",vectors:"angle sin cos dot length area parallel perp",basis:"volume coplanar",
    pair:"length",plane:"area",pl:"distance on",pf:"distance on",tetra:"volume coplanar",sphere:"distance"
  };
  const goalNames={angle:"角度 (°)",sin:"角的正弦",cos:"角的余弦",dot:"数量积",area:"面积",perp:"垂直",parallel:"平行",on:"点在其上",coplanar:"共面",length:"两点距离",distance:"距离",volume:"体积"};
  const noTarget=["parallel","perp","coplanar","on"];
  let mode="lp",shape="pyramid",state=models[shape],pool={},params=[],pointData={},currentNames=[],activePick=null;
  const view=createSpaceView($("spacePlot"),pick);
  const scales={vectors:"2",pair:"0.5"};
  const vectorMode=()=>mode==="vectors"||mode==="basis";
  const rows=()=>vectorMode()?state.rows.slice(0,mode==="vectors"?2:4):state.rows;
  const names=()=>rows().map(row=>row.name);
  function fill(source,count){
    const list=names(),chosen=source.slice(0,count).map(v=>list.includes(v)?v:"");
    for(let i=0;i<count;i++)if(!chosen[i])chosen[i]=list.find(v=>!chosen.includes(v))||"";
    return chosen;
  }
  function initial(){
    const t=state.top;
    const preset={
      lp:[state.initialLine,"ABC"],pp:[t+"AB","ABC"],ll:["AB",t+"C"],dihedral:[t,"AB","C"],
      pair:["AB"],plane:["ABC"],pl:[t,"AB"],pf:[t,"ABC"],tetra:[t,"ABC"],sphere:[t,"B","ABC"]
    };
    return (preset[mode]||[]).map(s=>s.split("").map(name=>state.aliases[name]??name));
  }
  function chooseFields(values,label){
    return values.map((v,i)=>'<select aria-label="'+label+' 第 '+(i+1)+' 点">'+(!v?'<option value="">选点</option>':'')+
      entries(Object.fromEntries(names().map(n=>[n,n])),v)+'</select>').join("");
  }
  function renderRows(){
    const vectors=vectorMode(),list=rows();
    $("preset").hidden=$("pointAdd").hidden=$("connectBox").hidden=vectors;
    $("inputHeading").textContent=vectors?"输入向量":"坐标点";
    $("rowName").textContent=vectors?"向量":"点";
    $("modelHint").textContent=(vectors?"每行一个向量。":"点名可改，坐标可用 ")+(vectors?"分量可用 ":"")+"分数、√(2) 或 2t。字母会自动生成滑条。";
    $("pointRows").innerHTML=list.map(({name,p},i)=>'<div class="coord-row" data-row="'+i+'">'+
      (vectors?'<b>'+name+'</b>':'<input class="coord-name" value="'+name+'" spellcheck="false" aria-label="点名 '+name+'" maxlength="4" autocomplete="off">')+
      p.map((s,j)=>'<input class="coord" data-axis="'+j+'" aria-label="'+name+' 的 '+"xyz"[j]+'" maxlength="110" spellcheck="false" autocomplete="off" value="'+esc(s)+'">').join("")+
      (vectors?"":'<button type="button" class="remove-point" aria-label="删除点 '+name+'">×</button>')+'</div>').join("");
  }
  function renderShape(){
    if(vectorMode())return;
    const {faces,edges}=state;
    $("shapeCount").textContent="已建 "+edges.length+" 条线、"+faces.length+" 个面";
    function items(list,type,label){
      return list.map((item,i)=>'<button type="button" data-remove="'+type+'" data-index="'+i+'" title="移除'+label+item.join("")+'">'+label+" "+item.join("")+" ×</button>").join("");
    }
    $("shapeItems").innerHTML=items(edges,"edges","线")+items(faces,"faces","面");
  }
  function renderConnector(){
    if(vectorMode())return;
    const count=Number($("buildKind").value);
    state.connect=fill(state.connect,count);
    $("connect").innerHTML=chooseFields(state.connect,"连接");
    $("connectAdd").textContent=count===2?"添加连线":"添加平面";
    $("modelMessage").textContent="";
    renderShape();
  }
  function renderSelectors(){
    const seed=state.answers[mode]||initial();
    state.answers[mode]=groups[mode].map(([,n],i)=>fill(seed[i]||[],n));
    $("selectors").innerHTML=groups[mode].map(([label,n],i)=>{
      const arr=state.answers[mode][i],items=n===3?state.faces:n===2?state.edges:[];
      const shortcut=items.length?'<select class="quick-pick" aria-label="'+label+' 已建对象"><option value="">已建'+(n===3?"面":"线")+'</option>'+
        items.map((item,k)=>'<option value="'+k+'">'+item.join("")+'</option>').join("")+'</select>':"";
      return '<div class="select-field" data-group="'+i+'"><span>'+label+'</span><div class="point-select">'+chooseFields(arr,label)+'</div>'+
        '<button class="pick-plot" aria-label="在图上选择'+label+'" title="在图上选择'+label+'" type="button" aria-pressed="false">图选</button></div>'+
        (shortcut?'<div class="quick-field" data-group="'+i+'">'+shortcut+'</div>':"");
    }).join("");
    $("relationHint").textContent=hints[mode];
    $("scaleRow").hidden=!(mode in scales);
    if(mode in scales){
      $("scalar").value=scales[mode];
      $("scaleLabel").textContent=mode==="pair"?"分点系数 k":"数乘系数 k";
    }
  }
  function picking(group,points=[]){
    activePick=group==null?null:{group,points};
    document.querySelectorAll(".pick-plot").forEach((b,i)=>b.setAttribute("aria-pressed",String(group===i)));
    const tag=group===-1?"连接顶点":group==null?"":groups[mode][group][0];
    const n=group===-1?state.connect.length:group==null?0:groups[mode][group][1];
    $("pickStatus").hidden=group==null;
    if(activePick)$("pickStatus").textContent=tag+" · 已选 "+(points.join("、")||"0 点")+"，还需 "+(n-points.length)+" 点。点此取消";
    $("pickHint").textContent=group===-1?"已选 "+points.join("、")+"，请继续点选。":"在上方选择，或依次点选图中的顶点。";
  }
  function pick(name){
    if(vectorMode())return;
    const {group,points}=activePick||{group:-1,points:[]};
    if(points.includes(name))return;
    const chosen=points.concat(name);
    const n=group===-1?state.connect.length:groups[mode][group][1];
    if(group===-1){
      state.connect=fill(chosen,n);renderConnector();
      if(chosen.length===n)$("modelMessage").textContent="已选 "+chosen.join("")+"，可点击下方按钮添加。";
    }
    if(chosen.length===n){
      if(group!==-1){state.answers[mode][group]=chosen;renderSelectors();}
      picking(null);
    }else picking(group,chosen);
    update();
  }
  function goalMenu(){
    const labels={...goalNames};
    if(mode==="vectors")Object.assign(labels,{length:"模 |u|",area:"平行四边形面积",parallel:"共线"});
    if(mode==="sphere")labels.distance="球心到平面";
    if(mode==="plane")labels.area="三角形面积";
    $("solveGoal").innerHTML=entries(Object.fromEntries(goals[mode].split(" ").map(v=>[v,labels[v]])));
    targetField();
  }
  function targetField(){
    const goal=$("solveGoal").value;
    $("targetLabel").hidden=noTarget.includes(goal);
    $("solveValue").value=({angle:"45",sin:"1/2",cos:"1/2",volume:"2",dot:"0"})[goal]||"2";
    $("solveReport").textContent="";
  }
  function render(){
    picking(null);
    renderRows();renderConnector();renderSelectors();goalMenu();view.reset();update();
  }
  function showParams(keys){
    if(params.join("")===keys.join(""))return;
    params=keys;
    $("paramCard").hidden=!keys.length;
    const v=$("solveName").value;
    $("solveName").innerHTML=entries(Object.fromEntries(keys.map(k=>[k,k])),v);
    $("paramSliders").innerHTML=keys.map(k=>{
      const n=state.values[k]??=1;
      const bound=Math.max(10,Math.ceil(Math.abs(n)));
      return '<div class="parameter-row" data-param="'+k+'"><span>'+k+'</span>'+
        '<input type="range" step=".01" aria-label="拖动参数 '+k+'" min="-'+bound+'" max="'+bound+'" value="'+n+'">'+
        '<input type="number" aria-label="参数 '+k+' 的值" step="any" min="-100000000" max="100000000" value="'+n+'"></div>';
    }).join("");
  }
  function setParam(k,value,source=null,retain=false,exact){
    if(!Number.isFinite(value)||Math.abs(value)>1e8)return;
    GeoValues.assign(state.values,k,value,exact);
    const row=$("paramSliders").querySelector('[data-param="'+k+'"]');
    const [slider,input]=row.querySelectorAll("input");
    const bound=Math.max(10,Number(slider.max),Math.ceil(Math.abs(value)));
    slider.min=-bound;slider.max=bound;
    if(source!==slider)slider.value=value;
    if(source!==input)input.value=value;
    input.removeAttribute("aria-invalid");
    update(retain);
  }
  function draw(result){
    const nodes=Object.entries(pointData).map(([name,p])=>({name,p}));
    const scene={kind:mode,result,nodes,edges:[],faces:[],lines:[],planes:[],selected:activePick?activePick.points:currentNames,ordered:currentNames.map(n=>pointData[n])};
    const keys=[],colors=["#c85314","#7c3add","#135be6","#536e94"];
    const pts=names=>names.map(n=>pointData[n]);
    function validFace(face){
      if(!face.every(Boolean))return false;
      try{
        const n=normal(...face);
        return face.slice(3).every(p=>Math.abs(dot(minus(p,face[0]),n))<=1e-9*len(minus(p,face[0]))*len(n));
      }catch(_){return false;}
    }
    function line(names){
      const points=pts(names);
      if(!points.every(Boolean))return;
      keys.push([false,colors[scene.lines.length],(mode==="pair"?"向量 ":"直线 ")+names.join("")]);
      scene.lines.push(points);
    }
    function face(names,expand=true){
      let points=pts(names);
      if(!validFace(points))return;
      if(expand){
        const full=state.faces.find(f=>f.length>3&&names.every(n=>f.includes(n))&&validFace(pts(f)));
        if(full)points=pts(full);
      }
      keys.push([true,scene.planes.length?"#7c3add":"#135be6","平面 "+names.join("")]);
      scene.planes.push(points);
    }
    const [a,b,c]=state.answers[mode];
    if(vectorMode()){
      nodes.unshift({name:"O",p:[0,0,0]});
      for(const item of nodes.slice(1)){
        keys.push([false,colors[scene.lines.length],"向量 "+item.name]);
        scene.lines.push([[0,0,0],item.p]);
      }
      if(mode==="vectors"&&result&&len(result.cross))keys.push([false,colors[2],"u × v 的方向"]);
    }else{
      scene.edges=state.edges.map(pts).filter(e=>e.every(Boolean));
      scene.faces=state.faces.map(pts).filter(validFace);
      if(mode==="lp"){line(a);face(b);}
      if(mode==="ll"){line(a);line(b);}
      if(mode==="pl")line(b);
      if(mode==="pp"){face(a);face(b);}
      if(mode==="dihedral"){line(b);face(a.concat(b),false);face(c.concat(b),false);}
      if(mode==="pair")line(a);
      if(mode==="plane")face(a,false);
      if(mode==="pf"||mode==="tetra")face(b,mode!=="tetra");
      if(mode==="sphere")face(c);
    }
    $("spaceLegend").innerHTML=keys.map(([isPlane,color,s])=>'<span class="'+(isPlane?"surface":"")+'"><i style="background:'+color+'"></i>'+esc(s)+'</span>').join("");
    view.set(scene);
  }
  function show(result,problem){
    $("spaceSteps").hidden=!result;
    $("precisionNote").hidden=!result;
    if(!result){
      $("spaceAnswer").innerHTML='<div class="geo-warning">'+esc(problem)+'</div>';
      $("stepList").textContent="";
      return;
    }
    const {title,detail,stats,steps}=result;
    $("spaceAnswer").innerHTML='<strong>'+esc(title)+'</strong><p>'+esc(detail)+'</p>'+
      (stats.length?'<dl class="space-stats">'+stats.map(([k,v])=>'<div'+(v.length>13||k.length>9?' class="wide"':"")+'><dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd></div>').join("")+'</dl>':"");
    $("stepList").innerHTML=steps.map(([a,b])=>'<li><b>'+esc(a)+'</b>'+esc(b)+'</li>').join("");
  }
  function problemRows(){
    if(currentNames.some(n=>!n))throw Error("可用点数不足。请添加坐标点，或换一个示例。");
    if(currentNames.some(n=>!pool[n]?.every(Boolean)))throw Error("请先填全所选点的坐标。");
    return currentNames.map(n=>pool[n]);
  }
  function update(retain=false){
    if(!retain)$("solveReport").textContent="";
    pool={};pointData={};
    const vars=new Set(),fields=$("pointRows").querySelectorAll(".coord");
    let problem="";
    function invalid(name,i,message){
      const input=fields[3*names().indexOf(name)+i];
      input.setAttribute("aria-invalid","true");input.title=message;
      problem=problem||name+" 的 "+"xyz"[i]+" 坐标有误。"+message;
    }
    fields.forEach(f=>{f.removeAttribute("aria-invalid");f.title=f.value;});
    for(const {name,p} of rows()){
      pool[name]=p.map((raw,i)=>{
        try{
          const expr=parse(raw);expr.names.forEach(k=>vars.add(k));return expr;
        }catch(e){invalid(name,i,e.message);return null;}
      });
    }
    showParams([...vars].sort());
    const typed=GeoValues.envValues(state.values);
    for(const row of $("paramSliders").children){
      const k=row.dataset.param;
      row.firstElementChild.textContent=GeoValues.paramLabel(k,typed[k]);
    }
    for(const name of names()){
      const coords=pool[name].map((expr,i)=>{
        try{return expr?.number(state.values);}
        catch(e){invalid(name,i,e.message);return null;}
      });
      if(coords.every(Number.isFinite))pointData[name]=coords;
    }
    currentNames=vectorMode()?names():state.answers[mode].flat();
    let result=null;
    try{
      if(problem)throw Error(problem);
      problemRows();
      let k=1;
      if(mode in scales){
        const scalar=parse(scales[mode]);
        if(scalar.names.some(n=>!vars.has(n)))throw Error("系数可填数字、分数或已出现的参数。");
        k=scalar.number(state.values);
      }
      result=analyze(mode,currentNames.map(n=>pointData[n]),currentNames,k,problemRows(),state.values,scales[mode]);
    }catch(err){problem=err.message;}
    show(result,problem);draw(result);
  }
  function solveParameter(){
    const k=$("solveName").value,goal=$("solveGoal").value;
    const report=$("solveReport");
    const lo=$("solveMin").valueAsNumber,hi=$("solveMax").valueAsNumber;
    try{
      if(!(lo<hi)||Math.max(Math.abs(lo),Math.abs(hi))>1e8)throw Error("请给出从小到大的区间，端点绝对值不超过 10⁸。");
      const expr=parse(noTarget.includes(goal)?"0":$("solveValue").value);
      if(expr.names.length)throw Error("请用常数表示目标值，例如 1/2 或 √(2)/2。");
      const target=expr.number();
      const r=solve(mode,problemRows(),state.values,k,goal,target,lo,hi,expr.text);
      const intro='<p>代入条件 '+esc(r.formula)+'。'+(r.poly?'<br>'+(r.multiple?"取非零分量方程":"整理得")+" "+esc(r.poly)+"。":"")+'</p>';
      report.innerHTML=intro;
      if(r.identity){
        report.append("列出的等式恒成立，无法由它单独确定参数。仍需排除退化、方向符号不符、重合或包含等不满足原条件的取值。");
        return;
      }
      if(!r.values.length){report.append("区间内未找到符合原条件的实数解。已回代检查候选值。");return;}
      for(const definition of r.definitions){const p=document.createElement("p");p.textContent=definition;p.style.whiteSpace="pre-wrap";report.append(p);}
      report.append("已代回原条件检验。点击结果查看对应图形。");
      const buttons=document.createElement("div");
      for(const {value:x,label,source} of r.entries){
        const b=document.createElement("button");
        b.type="button";b.textContent=label;
        b.addEventListener("click",()=>{
          setParam(k,x,null,true,source);
          for(const button of buttons.children)button.setAttribute("aria-pressed",String(button===b));
        });
        buttons.append(b);
      }
      report.append(buttons);
    }catch(err){report.innerHTML='<p class="geo-warning">'+esc(err.message)+'</p>';}
  }
  $("relation").addEventListener("change",()=>{
    mode=$("relation").value;
    state=vectorMode()?models.vector:models[shape];
    params=[];$("paramCard").hidden=true;render();
  });
  $("preset").addEventListener("change",()=>{
    shape=$("preset").value;state=models[shape];
    if(shape==="custom"&&state.rows.length===2)mode=$("relation").value="pair";
    params=[];$("paramCard").hidden=true;render();
  });
  $("pointRows").addEventListener("input",e=>{
    const field=e.target;
    if(!field.classList.contains("coord"))return;
    rows()[field.closest(".coord-row").dataset.row].p[field.dataset.axis]=field.value;
    $("modelMessage").textContent="";update();
  });
  function relabel(old,fresh){
    const swap=n=>n===old?fresh:n;
    const changed=arr=>arr.map(swap);
    if(!fresh)for(const key of ["edges","faces"])state[key]=state[key].filter(item=>!item.includes(old));
    state.edges=state.edges.map(changed);state.faces=state.faces.map(changed);
    state.connect=changed(state.connect);
    Object.keys(state.answers).forEach(key=>state.answers[key]=state.answers[key].map(changed));
    for(const name of Object.keys(state.aliases))state.aliases[name]=swap(state.aliases[name]);
    picking(null);
  }
  $("pointRows").addEventListener("change",e=>{
    const field=e.target;
    if(!field.classList.contains("coord-name"))return;
    const row=state.rows[field.closest(".coord-row").dataset.row];
    const val=field.value.trim().normalize("NFKC").toUpperCase().replaceAll("′","'");
    if(val===row.name){field.value=val;return;}
    if(!/^[A-Z](?:[0-9]{1,2}|'{1,2})?$/.test(val)||names().includes(val)){
      field.value=row.name;$("modelMessage").textContent="点名不能重复。可用大写字母、数字下标或撇号，如 A、B1、C′。";return;
    }
    relabel(row.name,val);row.name=val;renderRows();renderConnector();renderSelectors();update();
  });
  $("pointRows").addEventListener("click",e=>{
    const b=e.target.closest(".remove-point");if(!b)return;
    const [old]=state.rows.splice(Number(b.closest(".coord-row").dataset.row),1);
    relabel(old.name,"");renderRows();renderConnector();renderSelectors();update();
  });
  $("pointAdd").addEventListener("click",()=>{
    const list=names();
    let name;
    for(let i=0;i<260;i++){
      name=String.fromCharCode(65+i%26)+(i>=26?String(Math.floor(i/26)):"");
      if(!list.includes(name))break;
    }
    if(list.includes(name)){$("modelMessage").textContent="当前模型已达 260 个点。";return;}
    state.rows.push({name,p:["0","0","0"]});
    renderRows();renderConnector();renderSelectors();update();
    const field=$("pointRows").querySelector(".coord-row:last-child .coord");field.focus();field.select();
  });
  $("buildKind").addEventListener("change",()=>{picking(null);renderConnector();update();});
  $("connect").addEventListener("change",()=>{
    state.connect=Array.from($("connect").querySelectorAll("select"),s=>s.value);
    picking(null);$("modelMessage").textContent="";update();
  });
  $("connectAdd").addEventListener("click",()=>{
    const points=state.connect.slice(),values=points.map(n=>pointData[n]);
    const group=points.length===2?"edges":"faces";
    try{
      if(!values.every(Boolean))throw Error("请先添加足够的有效坐标点。");
      if(points.length===2&&!len(minus(...values)))throw Error("两个点重合，请选择不同的位置。");
      if(points.length===3)normal(...values);
      if(state[group].some(item=>item.length===points.length&&item.every(n=>points.includes(n))))throw Error("该对象已经建好，可在右侧选择它。");
      state[group].push(points);
      picking(null);renderShape();renderSelectors();update();
      $("modelMessage").textContent="已添加 "+points.join("")+"。";
    }catch(err){$("modelMessage").textContent=err.message;}
  });
  $("shapeItems").addEventListener("click",e=>{
    const b=e.target.closest("button");if(!b)return;
    state[b.dataset.remove].splice(Number(b.dataset.index),1);
    renderShape();renderSelectors();update();
  });
  $("selectors").addEventListener("change",e=>{
    const select=e.target,field=select.closest("[data-group]"),i=Number(field.dataset.group);
    if(select.classList.contains("quick-pick")){
      if(select.value==="")return;
      const n=groups[mode][i][1];
      const item=(n===3?state.faces:state.edges)[Number(select.value)];
      state.answers[mode][i]=item.slice(0,n);
      renderSelectors();
    }else state.answers[mode][i]=Array.from(field.querySelectorAll("select"),s=>s.value);
    picking(null);update();
  });
  $("selectors").addEventListener("click",e=>{
    const b=e.target.closest(".pick-plot");if(!b)return;
    const group=Number(b.closest("[data-group]").dataset.group);
    picking(activePick?.group===group?null:group);update();
    if(activePick&&matchMedia("(max-width:1100px)").matches)$("spacePlot").scrollIntoView({block:"center"});
  });
  $("pickStatus").addEventListener("click",()=>{picking(null);update();});
  $("scalar").addEventListener("input",()=>{scales[mode]=$("scalar").value;update();});
  $("paramSliders").addEventListener("input",e=>{
    const field=e.target,k=field.closest(".parameter-row").dataset.param;
    if(!field.validity.valid||!Number.isFinite(field.valueAsNumber)){
      field.setAttribute("aria-invalid","true");return;
    }
    setParam(k,field.valueAsNumber,field);
  });
  $("paramSliders").addEventListener("focusout",e=>{
    const input=e.target;
    if(input.getAttribute("aria-invalid")==="true"){
      input.value=state.values[input.closest(".parameter-row").dataset.param];
      input.removeAttribute("aria-invalid");
    }
  });
  $("solveGoal").addEventListener("change",targetField);
  $("solvePanel").addEventListener("input",()=>$("solveReport").textContent="");
  $("solveButton").addEventListener("click",solveParameter);
  $("solvePanel").addEventListener("keydown",e=>{if(e.key==="Enter"&&e.target.matches("input"))solveParameter();});
  $("gridToggle").addEventListener("click",()=>{
    const flag=$("gridToggle").getAttribute("aria-pressed")!=="true";
    $("gridToggle").setAttribute("aria-pressed",flag);view.axes(flag);
  });
  $("viewReset").addEventListener("click",view.reset);
  $("zoomIn").addEventListener("click",()=>view.zoom(1.2));
  $("zoomOut").addEventListener("click",()=>view.zoom(1/1.2));
  function fromShortcut(){
    const key=location.hash.slice(1);
    if(!Object.hasOwn(groups,key))return;
    $("relation").value=key;
    $("relation").dispatchEvent(new Event("change"));
    if(matchMedia("(max-width:850px)").matches)requestAnimationFrame(()=>$("geoCompute").scrollIntoView({block:"start"}));
  }
  render();
  window.addEventListener("hashchange",fromShortcut);
  fromShortcut();
})();
