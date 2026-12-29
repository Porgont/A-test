function psDrawPreferences(){
  const key="pugua.draw.input.v2";
  let stored={};
  try{stored=JSON.parse(localStorage.getItem(key))||{}}catch{}
  const prefs={rail:true,taps:true,pinch:true,onion:true,magnet:false,align:true,stylusOnly:true,tabletMouse:false,pencilRoll:true};
  for(const k of Object.keys(prefs))if(typeof stored[k]==="boolean")prefs[k]=stored[k];
  psReadGesturePrefs(prefs,stored);
  const options={
    cursor:["hover","both","paint","off"],previousCursor:["hover","both","paint"],outline:["contrast","color"],
    marker:["tip","point"],scale:["canvas","screen"],curve:["preset","linear","soft","firm"],
    selection:["rect","freehand","auto","ellipse"],transform:["free","uniform","distort","warp"],
    interpolation:["bilinear","nearest","bicubic"]
  };
  for(const [k,list] of Object.entries(options))prefs[k]=list.includes(stored[k])?stored[k]:list[0];
  for(const [k,[v,l,h]] of Object.entries({mask:[25,0,100],smooth:[-1,-1,100],filter:[0,0,100],filterExpr:[0,0,100],tolerance:[24,0,100],
    delay:[.85,.2,2],distance:[8,1,50],fps:[12,1,30]})){
    prefs[k]=Number.isFinite(stored[k])?Math.min(h,Math.max(l,k==="delay"?stored[k]:Math.round(stored[k]*10)/10)):v;
  }
  return {prefs,save(){try{localStorage.setItem(key,JSON.stringify(prefs))}catch{}}};
}

function createPsDrawActions(ui,api,prefs,context){
  const {tools,svg,save}=ui,out=createPsDrawOutput(api);
  const assist=createPsDrawAssist(ui,api,prefs,out);
  const gestures=createPsGestureEditor(ui,api,prefs,edit),pressure=psPressureEditor(prefs,save);
  const tabs=[["add","plus","添加"],["canvas","canvas","画布"],["share","export","分享"],["video","video","视频"],["prefs","prefs","偏好设置"],["help","help","帮助"]];
  const t=(a,b)=>document.documentElement.lang==="en"?b:a;
  const q=s=>tools.querySelector(s);
  const button=(k,label,tail="")=>'<button type="button" data-do="'+k+'"><span>'+label+'</span>'+tail+'</button>';
  const group=(...rows)=>'<div class="draw-action-group">'+rows.join("")+'</div>';
  const sub=(k,label)=>button(k,label,'<i aria-hidden="true">›</i>');
  const text=s=>'<p>'+s+'</p>';
  const title=s=>'<h4>'+s+'</h4>';
  const call=(k,label)=>'<button type="button" data-paint="'+k+'"><span>'+label+'</span></button>';
  const toggle=(k,label)=>'<button type="button" role="switch" '+(k==="side"?'data-paint':'data-do')+'="'+k+'" data-switch="'+k+'"><span>'+label+'</span><i></i></button>';
  const range=(k,label,low,high,step=1)=>'<label class="draw-pref-range"><span>'+label+'</span><output></output><input type="range" aria-label="'+label+'" data-number="'+k+'" min="'+low+'" max="'+high+'" step="'+step+'"></label>';
  const option=(k,name,values)=>'<label><span>'+name+'</span><select aria-label="'+name+'" data-pref="'+k+'">'+values.map(([key,txt])=>'<option value="'+key+'">'+txt+'</option>').join("")+'</select></label>';
  const share=(k,label,extra="")=>{
    const unavailable=["mp4","webm","hevc"].includes(k)&&!out.codec(k);
    return '<button type="button" data-share="'+k+'"'+(unavailable?" disabled":"")+'><span>'+label+'</span><small>'+(unavailable?"浏览器不支持":extra)+'</small></button>';
  };
  const menuPages={
    add:()=>group(button("file","插入文件"),button("photo","插入照片"),button("camera","拍照"),sub("text","添加文本"))+
      group(button("cut","剪切"),button("copy","拷贝"),button("copyAll","拷贝画布"),button("paste","粘贴")),
    canvas:()=>group(sub("resize","裁剪并调整大小"))+
      group(toggle("animation","动画协助"),toggle("pages","页面辅助"),toggle("guide","绘图指引"),sub("grid","编辑绘图指引"))+
      group(toggle("reference","参考"))+group(button("flipH","水平翻转"),button("flipV","垂直翻转"))+group(sub("info","画布信息")),
    share:()=>title("分享图像")+group(share("project","可编辑工程",".pugua-ps.json"),share("psd","PSD"),share("pdf","PDF"),share("jpg","JPEG"),share("png","PNG"),share("tiff","TIFF"))+
      title("分享图层")+group(share("pages","PDF","每层一页"),share("pngs","PNG 文件","ZIP"),share("gif","动画 GIF"),share("apng","动画 PNG"),share("mp4","动画 MP4"),share("hevc","动画 HEVC"),share("webm","动画 WebM"))+
      group(range("fps","帧率",1,30),button("export","更多导出选项"))+
      text("按图层从下到上导出可见内容。动画使用背景层作为底色，视频长边最多 1920 像素。"),
    video:()=>group(toggle("recording","延时录像"),button("replay","延时回放",'<small data-count></small>'),button("movie","导出延时视频"),button("gif","导出延时 GIF"))+
      group(range("fps","帧率",1,30),button("discard","清除录像"))+
      text("只在本机记录每次操作完成后的画布，长边最多 1080 像素。切换文档或退出绘画模式会清空录像，请提前导出。"),
    prefs:()=>group(toggle("stylusOnly","仅数位板/触控笔可绘制")+toggle("tabletMouse","数位板兼容模式"))+text("仅用笔时，单指和鼠标默认平移画布。笔只能拖动画布？开启兼容模式后，鼠标信号也能绘画，手指仍可平移。若笔压不变，请检查驱动的 Windows Ink 设置。")+
      group(toggle("light","浅色界面"),toggle("side","右侧界面"),option("scale","画笔缩放",[["canvas","画布"],["screen","屏幕"]]),toggle("project","投射画布"),toggle("cursor","画笔光标"),sub("cursorPage","高级光标设置"))+
      group(sub("brushes","画笔存储与备份"))+group(sub("pressure","压力与平滑度"),sub("gestures","手势控制"),sub("shortcuts","侧栏与笔杆快捷键"))+
      group(range("delay","快速撤销延迟",.2,2,.05),range("mask","选区蒙版可见度",0,100))+
      group(toggle("rail","画笔尺寸与不透明度侧栏")),
    help:()=>group(button("drawingGuide","绘画模式教程"))+group(call("fit","适合屏幕"),call("original","实际像素"),call("library","画笔库"),call("settings","画笔设置"),call("mirror","切换对称绘画"))+
      title("用笔绘画")+text("笔尖靠近画布可预览落点。只有支持悬停的设备会发送落笔前的位置。再点一次画笔或橡皮擦可选择笔刷。")+
      title("手势与选区")+text("默认用单指或鼠标平移，用双指缩放。双指轻点撤销，三指轻点重做。选区与变换也能用手指操作。")+
      text("自动选区时左右拖动可调阈值。点箭头变换选区，点勾确认。")+
      title("动画与页面")+text("打开辅助后，每个可见图层对应一帧或一页。背景可共用，关闭辅助后恢复合成视图。"),
    cursorPage:()=>group(option("cursor","显示时机",[["hover","仅悬停时"],["paint","仅绘画时"],["both","悬停与绘画时"],["off","关闭"]]),
      option("marker","悬停指示",[["tip","笔尖轮廓"],["point","定位小圆圈"]]),option("outline","轮廓样式",[["contrast","高对比度"],["color","当前颜色"]]))+
      text("悬停需要笔和浏览器支持。压感画笔按最近的笔压预估大小，实际粗细会随落笔力度改变。"),
    pressure:()=>group(range("smooth","稳定性",-1,100,.1),range("filter","动作过滤",0,100,.1),range("filterExpr","动作过滤表达",0,100,.1))+
      group(toggle("follow","笔尖跟随"))+title("应用压力敏感度")+
      '<div class="draw-curve-wrap"><div class="draw-curve"><svg viewBox="0 0 256 256" preserveAspectRatio="none" aria-hidden="true"><path/></svg><div class="draw-curve-controls"></div></div>'+
      '<div class="draw-curve-tools"><output class="draw-curve-value"></output><button type="button" data-curve-remove disabled>删除控制点</button></div></div>'+
      group(button("defaults","全部重置"))+
      group(option("curve","笔刷压力响应",[["preset","跟随笔刷"],["linear","线性"],["soft","轻柔"],["firm","用力"]]))+
      text("轻点曲线区域添加控制点，拖动可调整压感。笔尖跟随会在收笔时让平滑线条追上笔尖。"),
    shortcuts:()=>title("侧栏快捷键")+group(
      option("modifyTap","轻点 ▢",Object.entries(psDrawCommands)),
      option("modifyDouble","轻点两下 ▢",Object.entries(psDrawCommands)),
      option("modifyHold","长按 ▢",Object.entries(psDrawCommands)),
      option("modifyTouch","▢ + 触摸",psModifyTouch.map(k=>[k,psDrawCommands[k]])),
      option("modifyPen","▢ + Apple Pencil",psModifyTouch.map(k=>[k,psDrawCommands[k]])))+
      text("按住两条滑杆之间的方键，同时用笔或手指触碰画布。临时工具会在松开后还原。")+
      title("Apple Pencil")+group(option("doubleTap","轻点两下笔杆",Object.entries(psDrawCommands)),
      option("squeeze","轻捏笔杆",Object.entries(psDrawCommands)),
      option("penHold","笔尖长按",Object.entries(psDrawCommands)),range("penDelay","长按延迟",.1,1.5,.01),
      toggle("pencilRoll","Apple Pencil Pro 侧旋笔刷"))+
      text(window.__psPencilNative==="pro"?"笔杆手势需要兼容的 Apple Pencil，并在系统设置中启用。":
      window.__psPencilNative==="tap"?"当前系统支持笔杆轻点两下。轻捏需要兼容的 iPad 和更新的系统。":
      "浏览器可能无法接收笔杆手势。双击侧栏方键可切换画笔和橡皮擦，长按方键可打开速选菜单。")+
      text("笔尖长按画布，滑到工具上抬笔就能切换。也可以直接抬笔，再轻点工具。")+
      title("多指手势")+group(toggle("taps","双指撤销与三指重做"),toggle("pinch","双指缩放"),toggle("rotate","捏合缩放旋转"),range("delay","快速撤销延迟",.2,2,.05))+
      group(sub("quickPage","自定义速选菜单"),sub("gestures","手势控制"),button("resetShortcuts","恢复快捷键默认值")),
    quickPage:()=>group(option("quickIndex","当前菜单",psQuickPresets.map((_,i)=>[i,"速选菜单 "+(i+1)])))+
      group(...["上","右上","右下","下","左下","左上"].map((name,i)=>option("quick"+i,name,Object.entries(psDrawCommands).filter(([k])=>k!=="quick"))))+
      group(button("resetQuick","重置当前菜单"))+
      text("轻点速选菜单的中央按钮，可切换菜单并编辑六个操作。"),
    brushes:()=>group(call("library","管理与导入画笔"),button("backup","备份自定义画笔"))+
      text("自定义画笔保存在这个浏览器中。备份时可以在系统文件选择器里保存到 iCloud 云盘或其他位置。"),
    resize:()=>group(button("canvasSize","画布大小"),button("imageSize","图像大小"))+
      title("裁剪画布")+group('<div class="draw-action-fields">'+[["x","X"],["y","Y"],["w","宽度"],["h","高度"]].map(([k,l])=>'<label>'+l+'<input type="number" data-crop="'+k+'" min="'+(k==="x"||k==="y"?"0":"1")+'" step="1"></label>').join("")+'</div>',button("crop","应用裁剪"))+
      text("从画布左上角起算，单位为像素。裁剪时保留画布外的内容。"),
    text:()=>group('<textarea data-words rows="4" maxlength="8000" placeholder="输入文字" aria-label="输入文字"></textarea>',
      '<label><span>字号</span><input data-font-size type="number" min="1" max="2048"></label><label><span>颜色</span><input type="color" data-font-color></label>',
      button("newText","创建文字图层"))+text("在普通模式下可继续编辑字体和段落。"),
    info:()=>group(...["名称","尺寸","图层","当前缩放"].map((k,i)=>'<div class="draw-doc-detail"><span>'+k+'</span><b data-doc="'+i+'"></b></div>')),
    discard:()=>text("清除后无法恢复，画布内容会保留。")+group(button("clearRecording","清除录像"),button("back","取消"))
  };
  let active="add",page="",job=0,exporting=false;
  const pageTitle={cursorPage:"高级光标设置",pressure:"压力与平滑度",shortcuts:"侧栏与笔杆快捷键",quickPage:"自定义速选菜单",brushes:"画笔存储与备份",
    resize:"裁剪并调整大小",text:"添加文本",info:"画布信息",discard:"清除录像"};
  tools.innerHTML='<div class="draw-action-head"><b>操作</b>'+ui.btn("close","关闭")+'</div>'+
    '<div class="draw-action-tabs" role="tablist">'+tabs.map(([key,icon,name])=>'<button type="button" role="tab" data-draw-tab="'+key+'">'+svg(icon)+'<span>'+name+'</span></button>').join("")+
    '</div><div class="draw-action-body" role="tabpanel"></div><div class="draw-action-progress" hidden><output></output>'+button("abort","取消")+'</div>';
  const body=q(".draw-action-body"),progress=q(".draw-action-progress");
  function render(k=active){
    if(tabs.some(([id])=>id===k))active=k;
    page=k;tools.dataset.page=k;
    for(const el of tools.querySelectorAll("[data-draw-tab]"))el.setAttribute("aria-selected",String(el.dataset.drawTab===active));
    body.innerHTML=(k===active?"":'<button type="button" data-do="back" class="draw-action-back"><i>‹</i><strong>'+pageTitle[k]+'</strong></button>')+menuPages[k]();
    body.scrollTop=0;
    if(k==="pressure")pressure.mount(q(".draw-curve"));
    const s=api.state();
    if(k==="text"){
      q("[data-font-size]").value=s.fontSize;q("[data-font-color]").value=s.fg;q("[data-words]").focus();
    }
    if(k==="resize"){
      for(const el of body.querySelectorAll("[data-crop]")){
        const name=el.dataset.crop;el.value=({x:0,y:0,w:s.width,h:s.height})[name];el.max=name==="x"||name==="w"?s.width:s.height;
      }
    }
    if(k==="info"){
      const fields=[s.name,s.width+" × "+s.height+" px",s.layerCount,Math.round(s.zoom*100)+"%"];
      for(const el of body.querySelectorAll("[data-doc]"))el.textContent=fields[el.dataset.doc];
    }
    syncMenu(s);
  }
  function syncMenu(s){
    const a=assist.state();
    const checked={light:s.light,side:ui.right(),guide:s.grid,animation:a.kind==="animation",pages:a.kind==="pages",reference:a.reference,
      recording:a.recording,project:a.projection,cursor:prefs.cursor!=="off",rail:prefs.rail,taps:prefs.taps,pinch:prefs.pinch,stylusOnly:prefs.stylusOnly,tabletMouse:prefs.tabletMouse,pencilRoll:prefs.pencilRoll,follow:prefs.follow,rotate:prefs.rotate};
    for(const b of body.querySelectorAll("[data-switch]"))b.setAttribute("aria-checked",String(!!checked[b.dataset.switch]));
    for(const el of body.querySelectorAll("[data-pref]")){
      const k=el.dataset.pref;el.value=/^quick[0-5]$/.test(k)?prefs.quickSets[prefs.quickIndex][+k[5]]:prefs[k];
    }
    for(const el of body.querySelectorAll("[data-number]")){
      const k=el.dataset.number,n=k==="penDelay"?prefs.delays.pen:prefs[k];el.value=n;
      el.style.setProperty("--amount",100*(n-Number(el.min))/(Number(el.max)-Number(el.min))+"%");
      el.previousElementSibling.textContent=k==="delay"||k==="penDelay"?n.toFixed(2)+" s":k==="fps"?n+" fps":
        (k==="filter"||k==="filterExpr")?(n<=0?t("无","None"):n>=100?t("最大","Max"):n+"%"):
        n<0?t("跟随笔刷","Brush default"):n+"%";
      if(k==="filterExpr"){
        el.disabled=!(prefs.filter>0);
        el.closest("label")?.classList.toggle("is-disabled",el.disabled);
      }
    }
    if(page==="canvas")q('[data-do="grid"]').disabled=!s.grid;
    if(page==="video"){
      const n=assist.clips.length;
      q("[data-count]").textContent=n+t(" 帧"," frames");
      q('[data-do="replay"]').disabled=!n;
      q('[data-do="movie"]').disabled=n<2||!(out.codec("mp4")||out.codec("webm"));
      q('[data-do="gif"]').disabled=n<2;q('[data-do="discard"]').disabled=!n;
    }
    if(page==="add")q('[data-do="paste"]').disabled=!s.canPaste&&!navigator.clipboard?.read;
  }
  function sync(){
    assist.sync();
    if(!tools.hidden)syncMenu(api.state());
  }
  function abort(){
    job++;exporting=false;progress.hidden=true;body.inert=false;
    tools.querySelector(".draw-action-tabs").inert=false;
  }
  async function publish(k,record=false){
    if(exporting||!context.finish())return;
    const id=++job;exporting=true;progress.hidden=false;body.inert=true;
    tools.querySelector(".draw-action-tabs").inert=true;
    progress.querySelector("output").textContent=t("正在导出…","Exporting…");
    try{
      await out.share(k,prefs.fps,record?assist.clips.slice():[],(i,count)=>{
        if(id!==job)throw new DOMException("Cancelled","AbortError");
        progress.querySelector("output").textContent=t("正在导出 ","Exporting ")+Math.min(count,i+1)+" / "+count;
      });
    }catch(err){if(err.name!=="AbortError")api.toast(err.message||"导出失败")}
    finally{if(id===job)abort()}
  }
  function choose(k){
    const el=document.createElement("input"),doc=api.state().id;
    el.type="file";el.accept=k==="file"?"image/*,.psd,.psb,.avif,.webp,.svg,.arw,.dng,.nef,.cr2,.cr3,.raf,.rw2,.orf":"image/*";
    if(k==="camera")el.setAttribute("capture","environment");
    el.onchange=async()=>{
      if(!el.files.length||api.state().id!==doc||!ui.on())return;
      ui.closeAll();
      try{await api.insert(el.files[0])}catch(err){api.toast(err.message||"插入失败")}
    };
    el.click();
  }
  async function paste(){
    const s=api.state();
    if(s.canPaste){api.paste();return}
    try{
      for(const item of await navigator.clipboard.read()){
        const type=item.types.find(x=>x.startsWith("image/"));
        if(!type)continue;
        const blob=await item.getType(type);
        if(api.state().id===s.id&&ui.on())await api.insert(new File([blob],"Clipboard."+type.slice(6),{type}));
        return;
      }
    }catch{api.toast("无法读取剪贴板，可以改用插入照片");return}
    api.toast("剪贴板中没有图片");
  }
  function edit(key,value){
    if(/^quick[0-5]$/.test(key))prefs.quickSets[prefs.quickIndex][+key[5]]=value;
    else if(key==="penDelay")prefs.delays.pen=value;
    else prefs[key]=key==="quickIndex"?+value:value;
    if(key==="rotate"&&value)prefs.pinch=true;
    if(key==="cursor"&&value!=="off")prefs.previousCursor=value;
    if(["cursor","marker","scale","outline"].includes(key))api.drawPen();
    if(key==="stylusOnly"||key==="tabletMouse"){
      const hint=prefs.stylusOnly?(prefs.tabletMouse?"数位板兼容模式":"仅限笔输入"):"手指 / 鼠标可绘制";
      const meter=document.getElementById("ps-draw-input");
      if(meter){meter.dataset.input=hint;meter.querySelector("b").textContent=hint;meter.style.setProperty("--pressure","0%");meter.classList.remove("has-pen")}
      const penOnly=document.getElementById("ps-ink-pen-only");if(penOnly)penOnly.checked=prefs.stylusOnly;
      api.drawPen();
    }
    if(key==="mask")api.update();
    save();syncMenu(api.state());
    if(Object.hasOwn(psDrawShortcuts,key))ui.sync();
  }
  tools.addEventListener("input",e=>{
    const el=e.target;
    if(el.dataset.pref)edit(el.dataset.pref,el.value);
    if(el.dataset.number)edit(el.dataset.number,el.valueAsNumber);
  });
  function crop(s){
    const v={};
    for(const el of body.querySelectorAll("[data-crop]"))v[el.dataset.crop]=el.valueAsNumber;
    const {x,y,w,h}=v;
    if(!Object.values(v).every(Number.isInteger)||w<1||h<1||x<0||y<0||x+w>s.width||y+h>s.height){api.toast("裁剪范围超出画布");return}
    ui.closeAll();if(x||y||w!==s.width||h!==s.height)api.crop(x,y,w,h);
  }
  function newText(){
    const txt=q("[data-words]").value.trim(),size=q("[data-font-size]").valueAsNumber,color=q("[data-font-color]").value;
    if(!txt||!(size>=1&&size<=2048)){api.toast("请输入文字并检查字号");return}
    ui.closeAll();api.text(txt,size,color);
  }
  async function handle(k){
    if(k==="abort"){abort();return}
    if(exporting)return;
    if(k==="back"){render(page==="quickPage"?"shortcuts":active);return}
    if(k==="drawingGuide"){ui.closeAll();window.openPsGuide?.("drawing");return}
    if(k==="gestures"){ui.closeAll();gestures.open();return}
    if(k==="resetQuick"){prefs.quickSets[prefs.quickIndex]=psQuickPresets[prefs.quickIndex].slice();save();syncMenu(api.state());return}
    if(k==="resetShortcuts"){Object.assign(prefs,psDrawShortcuts,{delays:{...psGestureDelays}});save();syncMenu(api.state());return}
    if(Object.hasOwn(pageTitle,k)){render(k);return}
    const s=api.state(),a=assist.state();
    if(k==="cursor"){edit("cursor",prefs.cursor==="off"?prefs.previousCursor:"off");return}
    if(k==="defaults"){Object.assign(prefs,{filter:0,filterExpr:0,smooth:-1,curve:"preset",follow:true,pressurePoints:[[0,0],[1,1]]});save();render("pressure");return}
    if(["taps","rail","pinch","stylusOnly","tabletMouse","pencilRoll","follow","rotate"].includes(k)){edit(k,!prefs[k]);if(k==="rail")requestAnimationFrame(ui.refit);return}
    if(k==="light"){api.toggleTheme();return}
    if(k==="project"){assist.project();return}
    if(k==="reference"){assist.reference(!a.reference);ui.closeAll();return}
    if(k==="guide"){api.grid(!s.grid);return}
    if(k==="grid"){ui.closeAll();api.showGuide();return}
    if(k==="backup"){api.brushBackup();return}
    if(k==="recording"){assist.record(!a.recording);return}
    if(k==="replay"){ui.closeAll();assist.replay();return}
    if(k==="clearRecording"){assist.clear();render("video");return}
    if(k==="movie"||k==="gif"){await publish(k==="gif"?"gif":out.codec("mp4")?"mp4":"webm",true);return}
    if(!context.finish())return;
    if(["animation","pages"].includes(k)){ui.closeAll();assist.setMode(a.kind===k?"":k);return}
    if(["file","photo","camera"].includes(k)){choose(k);return}
    if(k==="crop"){crop(s);return}
    if(k==="newText"){newText();return}
    ui.closeAll();
    if(k==="flipH"||k==="flipV")api.flip(k==="flipH");
    if(k==="copy"||k==="copyAll")api.copy(k==="copyAll");
    if(k==="cut")api.cut();
    if(k==="paste")await paste();
    if(k==="imageSize"||k==="canvasSize")api.size(k==="canvasSize"?"canvas":"image");
    if(k==="export")api.openExport();
  }
  tools.addEventListener("click",async e=>{
    const b=e.target.closest("button");if(!b||b.disabled||ui.busy()||b.hasAttribute("data-paint")||b.closest(".draw-curve-wrap"))return;
    e.stopPropagation();
    try{
      if(b.dataset.drawTab)render(b.dataset.drawTab);
      else if(b.dataset.share)await publish(b.dataset.share);
      else await handle(b.dataset.do);
    }catch(err){api.toast(err.message||"操作失败")}
    if(ui.on())ui.sync();
  });
  return {sync,pressure:pressure.sample,paste,menu:k=>{if(!exporting)render(k)},shortcuts:(quick=false)=>{if(!exporting){active="prefs";render(quick?"quickPage":"shortcuts")}},painted:assist.painted,viewSource:assist.viewSource,
    beforeDown:()=>exporting||assist.beforeDown(),exit:()=>{abort();assist.exit()}};
}
