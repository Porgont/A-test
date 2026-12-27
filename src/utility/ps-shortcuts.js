// Customizations refer to command IDs, never to a document's captured layer
// or a stale menu closure. Resolve a fresh menu before invoking an action.
function createPsShortcuts(api){
  "use strict";
  const storageKey="pugua.ps.shortcuts.v1";
  const groups={file:"文件",edit:"编辑",image:"图像",layer:"图层",type:"文字",select:"选择",filter:"滤镜",view:"视图",window:"窗口",help:"帮助"};
  const names={...groups,tools:"工具",actions:"其他操作",channels:"通道"};
  const colors=["无","红色","橙色","黄色","绿色","蓝色","紫色","灰色"];
  const tr=s=>document.documentElement.lang==="en"?globalThis.CALanguage?.translate(s)||s:s;
  const bases=[..."ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789",...Array.from({length:12},(_,i)=>"F"+(i+1)),"[","]",";","'","-","+",",",".","/","\\","\u0060"];
  const special={BracketLeft:"[",BracketRight:"]",Semicolon:";",Quote:"'",Minus:"-",Equal:"+",Comma:",",Period:".",Slash:"/",Backslash:"\\",Backquote:"\u0060",NumpadAdd:"+",NumpadSubtract:"-"};
  const combo=(base,ctrl,alt,shift)=>(ctrl?"Ctrl+":"")+(alt?"Alt+":"")+(shift?"Shift+":"")+base;
  function normalize(s){
    if(typeof s!=="string")return "";
    const base=s.endsWith("++")?"+":s.slice(s.lastIndexOf("+")+1)||s;
    if(!bases.includes(base))return "";
    return combo(base,s.includes("Ctrl+"),s.includes("Alt+"),s.includes("Shift+")&&base!=="+"&&base!=="-");
  }
  function eventKey(e){
    if(e.isComposing||e.getModifierState?.("AltGraph"))return "";
    const base=special[e.code]||(/^(Key[A-Z]|Digit[0-9])$/.test(e.code)?e.code.at(-1):e.key.toUpperCase());
    return bases.includes(base)?combo(base,e.ctrlKey||e.metaKey,e.altKey,e.shiftKey&&base!=="+"&&base!=="-"):"";
  }
  const aliases={
    "Ctrl+Y":["Ctrl+Shift+Z"],"Ctrl+S":["Ctrl+Alt+S"],"Ctrl+T":["F2","Ctrl+Alt+T"],
    "Ctrl+Alt+F":["Ctrl+F"],"Shift+F5":["Alt+F5"],"Ctrl+Shift+B":["Ctrl+Alt+B"],
    "Ctrl+Shift+L":["Ctrl+Alt+L"],"Ctrl+R":["Ctrl+Alt+Shift+R"],
    "Ctrl++":["+"],"Ctrl+-":["-"],"Ctrl+0":["0"]
  };
  const tools=[
    ["move","移动工具","V"],["select","选框工具","M"],["lasso","套索工具","L"],["wand","魔棒工具","W"],
    ["quick","快速选择","Shift+W"],["crop","裁剪工具","C"],["brush","画笔工具","B"],["pencil","铅笔工具","N"],
    ["replaceColor","颜色替换工具"],["mixer","混合器画笔"],["eraser","橡皮擦工具","E"],["clone","仿制图章","S"],
    ["heal","污点修复画笔","J"],["patch","修补工具"],["histbrush","历史记录画笔","Y"],["fill","油漆桶工具","G"],
    ["gradient","渐变工具","K"],["shape","形状工具","U"],["pen","钢笔工具组","P"],["pathSelect","路径选择工具组","A"],
    ["text","文字工具","T"],["eyedropper","吸管工具","I"],["hand","抓手工具","H"],["zoom","缩放工具","Z"],
    ["cycleSelect","切换选框形状","Shift+M"],["cycleBrush","切换画笔工具","Shift+B"],["cycleShape","切换形状工具","Shift+U"],
    ["cyclePen","切换钢笔工具","Shift+P"],["cyclePath","切换路径选择工具","Shift+A"],["cycleText","切换文字方向","Shift+T"]
  ];
  const extras=[
    ["交换前景色和背景色","X"],["默认前景色和背景色","D"],["减小画笔","["],["增大画笔","]"],
    ["减小画笔硬度","Shift+["],["增大画笔硬度","Shift+]"],
    ["选择上一图层","Alt+["],["选择下一图层","Alt+]"],["扩展选择到上一图层","Alt+Shift+["],["扩展选择到下一图层","Alt+Shift+]"]
  ];
  function read(value){
    const keys={},hidden=[],tints={};
    for(const [id,list] of Object.entries(value?.keys||{})){
      if(!id.includes("/")||!Array.isArray(list)||list.length>8)continue;
      const valid=list.filter(k=>k&&normalize(k)===k&&k!=="F11");
      if(valid.length===list.length)keys[id]=[...new Set(valid)];
    }
    if(Array.isArray(value?.hidden))for(const id of value.hidden)if(typeof id==="string"&&id.includes("/"))hidden.push(id);
    for(const [id,v] of Object.entries(value?.tints||{}))if(id.includes("/")&&Number.isInteger(v)&&v>0&&v<colors.length)tints[id]=v;
    return {keys,hidden,tints};
  }
  let saved=read(),draft,all,dialog,active="keys",pending;
  const custom=new Map(),removed=new Set();
  try{saved=read(JSON.parse(localStorage.getItem(storageKey)))}catch{}
  const keys=(it,data=saved)=>data.keys[it.id]||it.defaults;
  const channelKey=(i,base)=>(saved.keys["channels/"+i]||[base])[0]||"";
  function describe(group,item,parent){
    const label=item.label,base=normalize(item.kbd);
    // Never store recent filenames, open document names or user workspace names.
    if(group==="window"&&(item.radio||label==="(没有打开的文档)"))return null;
    const command=item.commandId||label;
    const path=parent?parent.path.concat(label):[label];
    const id=(parent?.id||group)+"/"+command;
    const defaults=base?[base,...aliases[base]||[]]:[];
    const action=typeof item.run==="function"&&!item.children;
    const pinned=(group==="window"&&label==="工作区")||(group==="edit"&&label==="键盘快捷键和菜单…");
    const toolAlias=group==="image"&&base==="C"?"tool/crop":group==="type"&&base==="T"?"tool/text":"";
    return {id,group,label,path,base,defaults,action,pinned,toolAlias,
      fixed:["Delete","Tab","F11"].includes(item.kbd),hint:item.kbd||"",
      disabled:!!(parent?.disabled||item.disabled),
      opaque:(group==="file"&&label==="最近打开文件")||(group==="filter"&&label==="智能滤镜")||(group==="window"&&label==="工作区"),
      run:item.run};
  }
  function menu(group,items,palette=false,collect=null,parent=null){
    if(!groups[group]||!collect&&!custom.size&&!removed.size&&!saved.hidden.length&&!Object.keys(saved.tints).length)return items;
    const result=[];
    let hidden=false;
    for(const item of items){
      if(!item)continue;
      if(item==="---"){if(result.length&&result.at(-1)!=="---")result.push(item);continue}
      const it=describe(group,item,parent);
      if(!it){result.push(item);continue}
      collect?.push(it);
      if(!palette&&!it.pinned&&saved.hidden.includes(it.id)){hidden=true;continue}
      const next={...item};
      const changes=saved.keys[it.toolAlias||it.id];
      if(changes&&it.action&&!it.fixed)next.kbd=changes[0]||"";
      next.menuTint=saved.tints[it.id]||0;
      if(item.children&&!it.opaque)next.children=menu(group,item.children,palette,collect,it);
      result.push(next);
    }
    if(result.at(-1)==="---")result.pop();
    if(hidden&&!palette){
      if(result.length)result.push("---");
      result.push({label:"管理隐藏菜单项…",run:()=>open("menus",group,true)});
    }
    return result;
  }
  function catalog(only=""){
    const list=[];
    for(const group of Object.keys(groups)){
      if(!only||only===group)menu(group,api.menus(group),true,list);
    }
    if(only&&groups[only])return list;
    const add=(group,id,label,base,run)=>list.push({group,id,label,path:[label],action:true,run,defaults:base?[base]:[]});
    for(const [id,label,base] of tools)add("tools","tool/"+id,label,base,()=>api.tool(id,base));
    for(const [label,base] of extras)add("actions","action/"+base,label,base,()=>api.extra(base));
    ["复合通道","第 1 通道（红）","第 2 通道（绿）","第 3 通道（蓝）","第 4 通道（黑版）"].forEach((label,i)=>{
      add("channels","channels/"+i,label,"Ctrl+"+(2+i),()=>api.channel(i));
    });
    return list;
  }
  const editable=it=>it.action&&!it.fixed&&!it.toolAlias;
  function sync(){
    custom.clear();removed.clear();
    if(Object.keys(saved.keys).length){
      for(const it of catalog()){
        if(!editable(it)||!saved.keys[it.id])continue;
        for(const k of it.defaults)if(!keys(it).includes(k))removed.add(k);
        for(const k of keys(it))if(!it.defaults.includes(k))custom.set(k,{id:it.id,group:it.group});
      }
    }
    const hints=Object.keys(saved.keys).some(id=>id.startsWith("tool/"));
    hintsChanged=hintsChanged||hints;
    refreshTools();hintsChanged=hints;
  }
  function handle(e){
    if((!custom.size&&!removed.size)||e.defaultPrevented||e.isComposing)return false;
    const k=eventKey(e),ref=custom.get(k);
    if(!ref&&!removed.has(k))return false;
    e.preventDefault();
    if(!ref||e.repeat)return true;
    const it=catalog(ref.group).find(item=>item.id===ref.id);
    if(!it||!editable(it)||it.disabled||(!api.hasDoc()&&!canUseWithoutDoc(it))){
      api.toast("当前无法执行此命令");return true;
    }
    api.closeMenus();it.run();return true;
  }
  function canUseWithoutDoc(it){
    const {group,label,path}=it;
    if(group==="help"||group==="window"&&label!=="画笔设置")return true;
    if(group==="file")return ["新建…","打开…","自动保存","退出"].includes(label)||["自动","脚本"].includes(path[0]);
    if(group==="edit")return it.pinned||label==="菜单…"||path[0]==="首选项";
    return group==="view"&&["深色专业界面","浅色界面","全屏"].includes(label);
  }
  const originalHints=new WeakMap();
  let hintsChanged=false;
  function refreshTools(){
    if(!hintsChanged)return;
    for(const btn of document.querySelectorAll("#ps-tools [data-tool],#ps-tools [data-subtool]")){
      const chip=btn.querySelector("kbd");if(!chip)continue;
      if(!originalHints.has(btn))originalHints.set(btn,{key:chip.textContent,title:btn.title});
      const {key,title}=originalHints.get(btn),group=btn.dataset.groupMain;
      const id=group==="path"?"pathSelect":group||btn.dataset.subtool||btn.dataset.tool;
      // The toolbar shows shared key hints for flyout groups.
      const shared={freePen:"pen",curvePen:"pen",directSelect:"pathSelect",vtext:"cycleText",mixer:"cycleBrush"};
      const owned=saved.keys["tool/"+id]||saved.keys["tool/"+shared[id]];
      const text=owned?owned[0]||"":key;
      if(chip.textContent!==text)chip.textContent=text;
      if(title.includes("(")){
        const next=owned?title.split("(")[0].trimEnd()+(text?" ("+text+")":""):title;
        if(btn.title!==next)btn.title=next;
      }
    }
  }
  function restore(config){
    saved=read(config);sync();api.channelLabels();
    try{localStorage.setItem(storageKey,JSON.stringify(saved))}
    catch{api.toast("设置仅在本次使用中有效")}
  }

  function el(tag,cls,text){
    const node=document.createElement(tag);
    if(cls)node.className=cls;
    if(text)node.textContent=text;
    return node;
  }
  function button(label,cls,tap,title){
    const b=el("button",cls,label);
    b.type="button";b.onclick=tap;
    if(title){b.title=title;b.setAttribute("aria-label",title)}
    return b;
  }
  const get=id=>dialog.querySelector("#ps-ks-"+id);
  const equal=(a,b)=>a.join(" ")===b.join(" ");
  const modified=it=>active==="keys"?!!draft.keys[it.id]:draft.hidden.includes(it.id)||!!draft.tints[it.id];
  const displayKey=it=>it.fixed?[it.hint]:keys(it,draft);
  function writeKeys(it,next){
    if(equal(next,it.defaults))delete draft.keys[it.id];
    else draft.keys[it.id]=next;
  }
  function finishEdit(){
    pending=null;get("editor").hidden=true;
    get("apply").disabled=false;get("list").querySelector(".is-editing")?.classList.remove("is-editing");
  }
  function conflicts(entry,value){
    return all.filter(other=>editable(other)&&other.id!==entry.id&&keys(other,draft).some(k=>value.includes(k)));
  }
  function applyEdit(){
    if(!pending?.value.length)return;
    const {entry,value}=pending;
    for(const other of conflicts(entry,value)){
      writeKeys(other,keys(other,draft).filter(k=>!value.includes(k)));
    }
    writeKeys(entry,value);finishEdit();render();
  }
  function candidate(value){
    const {entry}=pending;
    pending.value=value;
    const conflict=conflicts(entry,value),warn=get("message");
    const records=value.map(k=>k.endsWith("+")?"+":k.split("+").at(-1));
    const base=records[0]||"";
    get("base").value=base;
    for(const mod of ["Ctrl","Alt","Shift"])get(mod).setAttribute("aria-pressed",String(!!value[0]?.includes(mod+"+")));
    get("record").textContent=value.length?value.join(" / "):"按下快捷键";
    warn.classList.toggle("is-warning",!!conflict.length);
    const assign=get("assign");assign.disabled=!value.length;
    assign.textContent=conflict.length?"替换冲突快捷键":pending.reset?"恢复默认":"指定";
    warn.textContent=conflict.length?"已用于「"+conflict.map(it=>tr(it.label)).join("、")+"」，替换后将从原命令移除":
      value.some(k=>/^Ctrl\+(?:Shift\+)?[WTN]$/.test(k))?"浏览器可能优先使用此快捷键":
      value.length?"确认后将替换原快捷键":"直接按键，或在下方选择组合";
  }
  function record(e){
    if(!pending||e.isComposing||e.key==="Tab")return;
    e.stopPropagation();e.preventDefault();
    if(e.key==="Escape"){finishEdit();return}
    if(e.key==="Enter"){applyEdit();return}
    if(["Alt","Control","Shift","Meta"].includes(e.key))return;
    const key=eventKey(e);
    if(!key||key==="F11"){candidate([]);get("message").textContent="此按键保留给系统或编辑操作";return}
    pending.reset=false;candidate([key]);
  }
  function chooseKey(){
    if(!pending)return;
    const on=mod=>get(mod).getAttribute("aria-pressed")==="true",base=get("base").value;
    if(!base)return;
    pending.reset=false;candidate([normalize(combo(base,on("Ctrl"),on("Alt"),on("Shift")))]);
  }
  function beginEdit(entry,node,reset=false){
    finishEdit();
    if(reset&&!conflicts(entry,entry.defaults).length){writeKeys(entry,entry.defaults);render();return}
    pending={entry,reset,value:[]};
    node.classList.add("is-editing");
    get("editor").hidden=false;get("apply").disabled=true;
    get("action").textContent=tr(names[entry.group])+" › "+entry.path.map(tr).join(" › ");
    candidate(reset?entry.defaults:[]);
    node.scrollIntoView({block:"nearest"});get("record").focus({preventScroll:true});
  }
  function render(){
    const host=get("list"),top=host.scrollTop,frag=document.createDocumentFragment(),opts=get("group").value;
    const term=get("search").value.trim().toLowerCase().replace(/\s/g,"");
    let previous="",count=0;
    for(const it of all){
      if(opts&&it.group!==opts)continue;
      if(active==="keys"?!it.action||it.toolAlias:!groups[it.group])continue;
      if(get("changed").checked&&!modified(it))continue;
      if(term){
        const aliases={"还原":"撤销","存储":"保存","存储为…":"另存为","拷贝":"复制","反向":"反选"};
        const words=[names[it.group],...it.path,...it.defaults,...displayKey(it),aliases[it.label]||""];
        if(!words.concat(words.map(tr)).join("").toLowerCase().replace(/\s/g,"").includes(term))continue;
      }
      if(previous!==it.group){
        previous=it.group;
        frag.append(el("h4","ps-ks-heading",names[it.group]));
      }
      count++;
      const node=el("div","ps-ks-item");node.dataset.command=it.id;
      if(modified(it))node.classList.add("is-custom");
      const path=it.path.slice(0,-1).map(tr).join(" › ");
      const title=el("div","ps-ks-title");
      if(path)title.append(el("small","",path));
      title.append(el("span","",it.label));node.append(title);
      if(active==="keys"){
        const values=displayKey(it);
        const edit=button(values.join(" / ")||"未设置","ps-ks-edit",()=>beginEdit(it,node),
          it.fixed?"保留快捷键":"设置快捷键 "+tr(it.label));
        edit.disabled=!!it.fixed;
        if(!values.length)edit.classList.add("is-unset");
        const clear=button("×","ps-ks-clear",()=>{finishEdit();writeKeys(it,[]);render()},"移除快捷键");
        clear.disabled=it.fixed||!values.length;
        const reset=button("↶","ps-ks-revert",()=>beginEdit(it,node,true),"恢复默认");
        reset.disabled=!modified(it);
        node.append(edit,clear,reset);
      }else{
        const visible=!draft.hidden.includes(it.id)||it.pinned;
        const eye=button("","ps-ks-eye",()=>{
          draft.hidden=draft.hidden.filter(id=>id!==it.id);
          if(visible)draft.hidden.push(it.id);render();
        },it.pinned?"始终显示此菜单项":visible?"隐藏菜单项":"显示菜单项");
        eye.disabled=it.pinned;eye.setAttribute("aria-pressed",String(visible));
        eye.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M2 12Q12 -2 22 12Q12 26 2 12Z"/><circle cx="12" cy="12" r="3"/>'+(visible?"":'<path d="M3 3L21 21"/>')+'</svg>';
        const tint=el("select","ps-ks-tint");
        tint.setAttribute("aria-label","菜单项颜色");
        for(const [index,color] of colors.entries())tint.add(new Option(color,index));
        tint.value=draft.tints[it.id]||0;
        tint.onchange=()=>{
          if(+tint.value)draft.tints[it.id]=+tint.value;else delete draft.tints[it.id];
          render();
        };
        node.dataset.menuTint=tint.value;
        node.classList.toggle("is-muted",!visible);
        node.append(eye,tint);
      }
      frag.append(node);
    }
    if(!count)frag.append(el("div","ps-ks-empty","没有匹配的命令"));
    host.replaceChildren(frag);host.scrollTop=top;
    get("count").textContent=count;
  }
  function filter(){
    finishEdit();get("list").scrollTop=0;render();
  }
  function showTab(tab,group="",changed=false){
    active=tab==="menus"?"menus":"keys";
    for(const t of ["keys","menus"])get(t).setAttribute("aria-pressed",String(t===active));
    dialog.dataset.page=active;
    const choice=get("group");choice.replaceChildren(new Option("全部类别",""));
    for(const [id,label] of Object.entries(active==="keys"?names:groups))choice.add(new Option(label,id));
    choice.value=group;
    get("changed").checked=changed;get("search").value="";
    get("columns").textContent=active==="menus"?"显示 / 颜色":"快捷键";
    get("reset").textContent=active==="menus"?"还原全部菜单":"还原全部快捷键";
    filter();
  }
  function mount(){
    dialog=el("dialog","ps-modal");dialog.id="ps-shortcuts-dialog";
    dialog.setAttribute("aria-labelledby","ps-ks-heading");
    dialog.innerHTML='<header><h2 id="ps-ks-heading">键盘快捷键和菜单</h2><button id="ps-ks-close" aria-label="关闭" type="button">×</button></header>'+
      '<nav><button id="ps-ks-keys" type="button">键盘快捷键</button><button id="ps-ks-menus" type="button">菜单</button></nav>'+
      '<div class="ps-ks-searchbar"><input type="search" id="ps-ks-search" placeholder="搜索命令或快捷键" aria-label="搜索命令或快捷键" autocomplete="off" spellcheck="false">'+
        '<select id="ps-ks-group" aria-label="命令类别"></select><label><input type="checkbox" id="ps-ks-changed">仅已修改</label></div>'+
      '<div class="ps-ks-columns"><span>命令</span><b id="ps-ks-count"></b><span id="ps-ks-columns"></span></div>'+
      '<div id="ps-ks-list"></div>'+
      '<section id="ps-ks-editor" hidden><div class="ps-ks-capture"><b id="ps-ks-action"></b><button id="ps-ks-record" type="button"></button></div>'+
        '<div class="ps-ks-components"><button id="ps-ks-Ctrl" type="button">Ctrl</button><button id="ps-ks-Alt" type="button">Alt</button><button id="ps-ks-Shift" type="button">Shift</button>'+
        '<select id="ps-ks-base" aria-label="按键"></select><button id="ps-ks-abort" type="button">取消</button><button class="is-primary" id="ps-ks-assign" type="button">指定</button></div>'+
        '<span role="status" id="ps-ks-message"></span></section>'+
      '<footer><button type="button" id="ps-ks-reset"></button><button type="button" id="ps-ks-cancel">取消</button><button type="button" id="ps-ks-apply" class="is-primary">确定</button></footer>';
    document.body.append(dialog);
    get("base").add(new Option("按键",""));
    for(const k of bases)if(k!=="F11")get("base").add(new Option(k,k));
    get("base").onchange=chooseKey;
    for(const mod of ["Ctrl","Alt","Shift"])get(mod).onclick=()=>{
      const b=get(mod);b.setAttribute("aria-pressed",String(b.getAttribute("aria-pressed")!=="true"));chooseKey();
    };
    get("keys").onclick=()=>showTab("keys");get("menus").onclick=()=>showTab("menus");
    get("record").onkeydown=record;
    get("abort").onclick=finishEdit;
    get("assign").onclick=applyEdit;
    get("search").oninput=filter;get("group").onchange=filter;get("changed").onchange=filter;
    get("close").onclick=get("cancel").onclick=()=>dialog.close();
    get("reset").onclick=()=>{
      if(active==="keys")draft.keys={};else{draft.hidden=[];draft.tints={}}
      filter();
    };
    get("apply").onclick=()=>{restore(draft);dialog.close()};
    dialog.oncancel=e=>{if(pending){e.preventDefault();finishEdit()}};
    dialog.onclose=()=>{pending=null;all=[];draft=null;get("list").replaceChildren()};
  }
  function open(tab="keys",group="",changed=false){
    if(!dialog)mount();
    api.closeMenus();all=catalog();draft=read(saved);
    showTab(tab,group,changed);
    if(!dialog.open)dialog.showModal();
    if(!matchMedia("(pointer:coarse)").matches)get("search").focus();
  }
  // The menus reference the panel manager, which is mounted later in this task.
  queueMicrotask(sync);
  return {open,menu,handle,channelKey,refreshTools,snapshot:()=>read(saved),restore};
}
