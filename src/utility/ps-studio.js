/* Offline photo workspace. Its catalog stores original files and plain data
 * recipes separately. Only a rendered copy crosses the boundary to the editor. */
function createPsStudio(bridge){
  "use strict";
  const root=psStudioShell(),$=s=>root.querySelector(s),all=s=>Array.from(root.querySelectorAll(s));
  const t=(zh,en)=>document.documentElement.lang==="en"?en:zh;
  const icon=psStudioIcon,btn=psStudioButton,byAction=key=>$('[data-action="'+key+'"]');
  const sheet=$(".st-sheet"),menu=$(".st-floating"),message=$(".st-message"),stage=$(".st-stage");
  const film=$("[data-film]"),grid=$("[data-grid]"),search=$("[data-search]");
  const presetGroups=Object.keys(PS_STUDIO_GROUPS).filter(k=>k!=="optics"&&k!=="frame");
  const defaults=[
    ["原始色调","Original tones",{}],
    ["山野清晨","Alpine air",{shadows:27,highlights:-32,contrast:16,temperature:-7,dehaze:13,vibrance:24,clarity:21,whites:9}],
    ["暖调胶片","Warm film",{temperature:24,contrast:6,blacks:19,highlights:-24,saturation:-11,grading:[[202,16,-3],[33,8,0],[42,20,1]],curves:[[[0,18],[76,67],[180,186],[255,243]]]}],
    ["海岸微风","Coastal breeze",{exposure:.18,temperature:-18,tint:-5,shadows:16,blacks:14,highlights:-22,vibrance:22,hsl:[[0,0,0],[-6,4,6],[3,-10,8],[18,-18,0],[12,12,0],[-27,5,7]]}],
    ["都市夜色","City lights",{contrast:17,shadows:23,highlights:-34,blacks:-9,temperature:-18,dehaze:8,grading:[[218,25,0],[235,6,0],[31,23,0]],vignette:-16}],
    ["银盐黑白","Silver monochrome",{saturation:-100,contrast:22,shadows:18,highlights:-18,clarity:24,blacks:-12,vignette:-20}],
    ["柔光人像","Soft portrait",{exposure:.24,contrast:-10,texture:-18,clarity:-14,temperature:8,tint:5,highlights:-18,blacks:6,vibrance:6}]
  ].map(([zh,en,p],i)=>({id:"look-"+i,zh,en,p:psStudioRecipe(p),builtin:true}));
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const library=psStudioLibrary(storageError),renderer=psStudioRenderer(),output=psStudioRenderer();
  const undo=[],redo=[],photos=[],looks=[],selected=new Set(),tiles=new Map(),thumbVersion=new WeakMap();
  const empty=$(".st-empty"),wait=$(".st-wait"),transfer=$(".st-transfer");
  let active=null,visible=[],anchor=null,filter="all",tagFolder="",isGrid=false,demos=false;
  let loading=null,loaded=null,adjusted=null,pending=null,thumbSource=null;
  let job=null,clipboard=null,managed=null,ready=null,storageOK=true,lastTick=0,toastID,previewID,renderID=0;
  const draftRenderer=psStudioRenderer();
  let draft=null,draftFrame=0;
  let remember=true,syncKeys=presetGroups.slice();
  const prefsKey="conium.ps.studio.preferences.v1";
  try{
    const prefs=JSON.parse(localStorage.getItem(prefsKey)||"{}");
    remember=prefs.remember!==false;
    if(Array.isArray(prefs.sync)){
      const saved=Object.keys(PS_STUDIO_GROUPS).filter(k=>prefs.sync.includes(k));
      if(saved.length)syncKeys=saved;
    }
  }catch{}
  function persistPrefs(){
    try{localStorage.setItem(prefsKey,JSON.stringify({remember,sync:syncKeys}))}catch{storageError()}
  }
  function toast(text,delay=2600){
    clearTimeout(toastID);message.textContent=text;message.hidden=false;
    toastID=setTimeout(()=>message.hidden=true,delay);
  }
  function storageError(){
    if(storageOK)toast(t("本机图库不可写，请及时导出。新照片暂留在当前页面。","Storage unavailable. New photos stay in this tab. Export before closing."),6000);
    storageOK=false;updateStorage();
  }
  function updateStorage(){
    const el=$("[data-storage]");
    el.textContent=demos?t("示例图不保存","Samples • temporary"):!storageOK||!remember?t("仅当前页面","Session only"):t("保存在此浏览器","Stored in this browser");
    el.parentElement.classList.toggle("is-temp",demos||!storageOK||!remember);
  }
  function notify(error){
    if(error?.name!=="AbortError")toast(error?.message||t("操作失败，请重试","Operation failed. Please retry."),5000);
  }
  function running(text){
    wait.hidden=!text;
    if(text)$("[data-progress]").textContent=text;
  }
  function on(key,yes){
    for(const el of all('[data-action="'+key+'"]'))el.setAttribute("aria-pressed",String(!!yes));
  }
  function enable(keys,yes){
    for(const key of keys.split(" "))for(const el of all('[data-action="'+key+'"]'))el.disabled=!yes;
  }
  function make(tag,cls="",text=""){
    const el=document.createElement(tag);
    if(cls)el.className=cls;
    if(text!=="")el.textContent=text;return el;
  }
  function literal(el,text){el.translate=false;el.textContent=text;return el}
  const controls=psStudioControls($(".st-groups"),{
    current:()=>active?.p,meta:()=>active?.meta||{},change,finish,restoreGroup,cropping:()=>viewer.cropping(),
    ratio:index=>{if(!viewer.cropping())toggleCrop();viewer.constrain(index)}
  });
  const viewer=psStudioViewer(root,{t,histogram:controls.histogram,refresh:()=>{present();bar()}});
  function modified(item){return !eq(item.p,psStudioRecipe({},item.meta))}
  function present(){
    if(loaded&&active) viewer.present(loaded.canvas,adjusted||loaded.canvas,active.p);
  }
  function clearPreview(){
    loading?.abort();loading=null;renderer.clear();stopDraft();clearTimeout(previewID);renderID++;
    psStudioRelease(loaded?.canvas);psStudioRelease(adjusted);psStudioRelease(thumbSource);
    loaded=adjusted=thumbSource=null;viewer.clear();running("");
    controls.resetPoint();
  }
  // Never restart a debounce timer on every slider event. Render one small
  // frame at a time and coalesce input into the most recent pending settings.
  function queuePreview(){
    if(!draft)draft=thumbnailSource(loaded.canvas,matchMedia("(max-width: 700px)").matches?590:820);
    if(draftFrame)return;
    draftFrame=requestAnimationFrame(async()=>{
      const item=active,src=draft,id=renderID;
      const recipe=psStudioRecipe(item.p,item.meta);
      let result=null;
      try{
        result=await draftRenderer.render(src,recipe,src.width/item.width);
        if(src===draft&&pending?.item===item&&active===item)
          viewer.present(src,result,recipe);
      }catch(error){
        if(id===renderID&&error.name!=="AbortError")notify(error);
      }finally{
        psStudioRelease(result);
        if(src===draft){
          draftFrame=0;
          if(id!==renderID&&pending?.item===item&&active===item)queuePreview();
        }
      }
    });
  }
  function stopDraft(){
    cancelAnimationFrame(draftFrame);draftFrame=0;draftRenderer.clear();
    psStudioRelease(draft);draft=null;
  }
  function renderPreview(interactive=false){
    if(!loaded||!active)return;
    clearTimeout(previewID);
    if(interactive){
      if(!draft){renderer.cancel();running("")}
      renderID++;queuePreview();return;
    }
    stopDraft();
    const item=active,id=++renderID,source=loaded.canvas,p=psStudioRecipe(item.p,item.meta);
    const fresh=()=>active===item&&id===renderID;
    const run=async()=>{
      clearTimeout(previewID);
      previewID=setTimeout(()=>{if(fresh())running(t("正在显影","Developing"))},350);
      try{
        // Frame-only changes need no pixel pass.
        const base=psStudioRecipe({},item.meta);
        const changed=Object.keys(PS_STUDIO_GROUPS).some(g=>g!=="frame"&&PS_STUDIO_GROUPS[g].some(k=>!eq(p[k],base[k])));
        if(!changed)renderer.cancel();
        const result=changed?await renderer.render(source,p,source.width/item.width):null;
        if(!fresh()){psStudioRelease(result);return}
        psStudioRelease(adjusted);adjusted=result;
        present();
      }catch(error){if(fresh())notify(error)}
      finally{if(fresh()){clearTimeout(previewID);running("")}}
    };
    run();
  }
  function showEmpty(kind,err=""){
    empty.hidden=!kind;
    for(const el of all("[data-empty]"))el.hidden=el.dataset.empty!==kind;
    $("[data-error]").textContent=err;
  }
  async function loadPreview(){
    clearPreview();bar();
    if(!active||!root.open){showEmpty(photos.some(a=>!!a.demo===demos)?"filtered":"start");return}
    showEmpty("");
    const item=active,ac=loading=new AbortController(),signal=ac.signal;
    running(t("正在读取照片","Loading photo"));
    try{
      const file=await library.original(item);psStudioCheck(signal);
      const max=matchMedia("(max-width: 700px)").matches?1450:2048;
      const decoded=await psStudioDecode(file,item.name,max,signal,
        ()=>{if(!signal.aborted)running(t("正在显影 RAW","Developing RAW"))});
      if(signal.aborted){psStudioRelease(decoded.canvas);return}
      loaded=decoded;
      thumbSource=thumbnailSource(decoded.canvas,116);
      previewLooks();bar();controls.refresh();
      renderPreview();
    }catch(error){
      if(!signal.aborted){
        running("");showEmpty("error",error.message||t("照片读取失败","Unable to load this photo"));bar();
      }
    }finally{if(loading===ac)loading=null}
  }
  function thumbnailSource(src,max){
    const s=Math.min(1,max/Math.max(src.width,src.height));
    const canvas=psStudioCanvas(Math.max(1,Math.round(src.width*s)),Math.max(1,Math.round(src.height*s)));
    const c=canvas.getContext("2d",{willReadFrequently:true});
    c.imageSmoothingQuality="high";c.drawImage(src,0,0,canvas.width,canvas.height);return canvas;
  }
  function smallRender(src,p){
    const w=src.width,h=src.height,c=psStudioCanvas(w,h);
    const raw=src.getContext("2d").getImageData(0,0,w,h).data;
    c.getContext("2d").putImageData(new ImageData(psStudioProcess(raw,w,h,p),w,h),0,0);
    const out=psStudioFrame(c,p);if(out!==c)psStudioRelease(c);return out;
  }
  const thumbQueue=new Set();
  let processing=false;
  function enqueue(item){
    thumbVersion.set(item,(thumbVersion.get(item)||0)+1);thumbQueue.add(item);
    if(!processing){processing=true;setTimeout(handleThumbnails,20)}
  }
  async function handleThumbnails(){
    while(thumbQueue.size){
      const item=thumbQueue.values().next().value;
      const id=thumbVersion.get(item);
      thumbQueue.delete(item);
      try{
        let next="";
        if(modified(item)){
          const img=new Image();img.src=item.sourceThumb;await img.decode();
          const src=thumbnailSource(img,336),c=smallRender(src,item.p);
          next=c.toDataURL("image/webp",.83);psStudioRelease(src);psStudioRelease(c);
        }
        if(id===thumbVersion.get(item)&&photos.includes(item)){
          item.thumb=next;updateTile(item);library.save([item]);
        }
      }catch{/* Keep the last valid thumbnail; the original is independent. */}
      if(thumbQueue.size)await new Promise(r=>setTimeout(r,5));
    }
    processing=false;
  }
  function looksList(){
    const host=$("[data-looks]");host.replaceChildren();
    for(const look of [...looks,...defaults]){
      const row=make("div","st-look"),button=make("button");
      button.type="button";button.dataset.look=look.id;
      const name=look.builtin?t(look.zh,look.en):look.name;
      button.title=name;button.append(psStudioCanvas(96,62),literal(make("span"),name));
      button.disabled=!loaded;row.append(button);
      if(!look.builtin){
        row.insertAdjacentHTML("beforeend",btn("presetManage","more","","管理预设"));
        row.lastElementChild.dataset.manage=look.id;
      }
      host.append(row);
    }
    previewLooks();
  }
  function previewLooks(){
    if(!thumbSource)return;
    const items=[...looks,...defaults];
    for(const [i,dest] of all("[data-look] canvas").entries()){
      const c=smallRender(thumbSource,items[i].p),s=Math.max(dest.width/c.width,dest.height/c.height);
      const ctx=dest.getContext("2d");ctx.clearRect(0,0,dest.width,dest.height);
      ctx.drawImage(c,(dest.width-c.width*s)/2,(dest.height-c.height*s)/2,c.width*s,c.height*s);
      psStudioRelease(c);
    }
  }
  function catalog(){
    const mine=photos.filter(x=>!x.demo),samples=photos.filter(x=>x.demo),scope=demos?samples:mine;
    const list=$("[data-filters]"),folders=$("[data-folders]");
    list.replaceChildren();folders.replaceChildren();
    function entry(parent,id,key,name,count,isActive,folder=""){
      const el=make("button","st-filter");
      el.type="button";el.dataset.filter=id;
      if(folder)el.dataset.folder=folder;
      el.setAttribute("aria-pressed",String(isActive));
      el.innerHTML=icon(key);el.title=name;
      const title=make("span","",name);if(folder)title.translate=false;
      el.append(title,make("small","",String(count)));parent.append(el);
    }
    entry(list,"all","library",t("全部照片","All photos"),mine.length,!demos&&filter==="all");
    if(samples.length||!mine.length)entry(list,"demo","spark",t("示例照片","Sample photos"),samples.length||PS_STUDIO_DEMOS.length,demos&&filter==="all");
    entry(list,"pick","flag",t("留用","Picked"),scope.filter(a=>a.flag===1).length,filter==="pick");
    entry(list,"reject","reject",t("已淘汰","Rejected"),scope.filter(a=>a.flag===-1).length,filter==="reject");
    entry(list,"edited","edit",t("已调整","Edited"),scope.filter(a=>a.edited).length,filter==="edited");
    const counts=new Map();
    for(const a of mine)counts.set(a.folder,(counts.get(a.folder)||0)+1);
    for(const [key,n] of counts)entry(folders,"folder","folder",key,n,filter==="folder"&&tagFolder===key,key);
    if(!mine.length){
      const add=make("button","st-add-folder");add.dataset.action="folder";add.type="button";
      add.innerHTML=icon("folder");add.append(make("span","",t("导入文件夹","Import folder")));folders.append(add);
    }
    updateStorage();
  }
  function filtered(){
    const q=search.value.trim().toLowerCase(),min=+$("[data-min-stars]").value;
    const order=$("[data-sort]").value;
    const matches=a=>filter==="all"||filter==="pick"&&a.flag===1||filter==="reject"&&a.flag===-1||
      filter==="edited"&&a.edited||filter==="folder"&&a.folder===tagFolder;
    const sort={name:(a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true}),rating:(a,b)=>b.rating-a.rating,date:(a,b)=>b.modified-a.modified};
    return photos.filter(a=>!!a.demo===demos&&matches(a)&&a.rating>=min&&
      (!q||[a.name,a.folder,a.meta.model,a.meta.lens].join(" ").toLowerCase().includes(q)))
      .sort((a,b)=>sort[order]?.(a,b)||a.added-b.added);
  }
  function tile(item,large){
    const el=make("div","st-tile");el.dataset.id=item.id;el.setAttribute("role","button");el.tabIndex=0;
    el.innerHTML='<div class="st-mat"><img loading="lazy" alt="" draggable="false"><button type="button" class="st-checkmark" title="加入或移出多选">'+icon("check")+'</button><span class="st-mark"></span><span class="st-edited">'+icon("edit")+'</span></div><div class="st-caption"><span translate="no"></span><small translate="no"></small></div>';
    el.title=item.name;el.querySelector(".st-caption span").textContent=item.name;
    return el;
  }
  function updateTile(item){
    const pair=tiles.get(item.id);if(!pair)return;
    const chosen=selected.has(item);
    for(const el of pair){
      const img=el.querySelector("img"),src=item.thumb||item.sourceThumb;
      if(img.getAttribute("src")!==src)img.src=src;
      el.classList.toggle("is-current",active===item);el.classList.toggle("is-selected",chosen);
      el.classList.toggle("is-rejected",item.flag===-1);
      el.setAttribute("aria-pressed",String(chosen));el.querySelector("button").setAttribute("aria-pressed",String(chosen));
      const mark=el.querySelector(".st-mark");
      if(mark.dataset.flag!==String(item.flag)){
        mark.dataset.flag=item.flag;mark.hidden=!item.flag;mark.innerHTML=item.flag?icon(item.flag>0?"flag":"reject"):"";
      }
      el.querySelector(".st-edited").hidden=!item.edited;
      el.querySelector("small").textContent="★".repeat(item.rating);
    }
  }
  function drawList(reveal=false){
    const f=document.createDocumentFragment(),g=document.createDocumentFragment();
    const beforeX=film.scrollLeft,beforeY=grid.scrollTop,shown=new Set(visible.map(a=>a.id));
    for(const id of tiles.keys())if(!shown.has(id))tiles.delete(id);
    for(const item of visible){
      if(!tiles.has(item.id))tiles.set(item.id,[tile(item,false),tile(item,true)]);
      const [a,b]=tiles.get(item.id);f.append(a);g.append(b);updateTile(item);
    }
    film.replaceChildren(f);grid.replaceChildren(g);film.scrollLeft=beforeX;grid.scrollTop=beforeY;
    if(reveal)revealPhoto();
  }
  function revealPhoto(){
    if(!active)return;
    for(const el of tiles.get(active.id)||[]){
      if(!el.offsetWidth)continue;
      const r=el.getBoundingClientRect(),parent=el.parentElement,outer=parent.getBoundingClientRect();
      if(parent===film){
        if(r.left<outer.left+4)parent.scrollLeft-=outer.left-r.left+8;
        if(r.right>outer.right-4)parent.scrollLeft+=r.right-outer.right+8;
      }else{
        if(r.top<outer.top+4)parent.scrollTop-=outer.top-r.top+8;
        if(r.bottom>outer.bottom-4)parent.scrollTop+=r.bottom-outer.bottom+8;
      }
    }
  }
  function photoBounds(item){
    return psStudioCropBounds(item.width,item.height,item.p);
  }
  function bar(){
    const index=visible.indexOf(active),valid=!!active,n=selected.size,live=valid&&!!loaded;
    const f=$("[data-file-name]"),label=$("[data-type]");
    f.textContent=f.title=active?.name||t("照片库","Photo library");
    label.textContent=valid?(active.raw?"RAW":active.name.split(".").pop().toUpperCase().slice(0,6)):"";
    label.hidden=!valid;
    const meta=active?.meta||{},bounds=valid&&photoBounds(active);
    const info=valid?[bounds.ow+" × "+bounds.oh,meta.focal&&meta.focal+" mm",meta.aperture&&"ƒ/"+meta.aperture,meta.iso&&"ISO "+meta.iso].filter(Boolean).join("   ·   "):"";
    const exif=$("[data-meta]");exif.textContent=info;exif.title=[meta.model,meta.lens,info].filter(Boolean).join("\n");
    $("[data-position]").textContent=valid?(index+1)+" / "+visible.length:"0 / 0";
    $("[data-count]").textContent=t(visible.length+" 张 · 已选 "+n,visible.length+" photos · "+n+" selected");
    for(const el of all("[data-look]"))el.disabled=!live;
    $(".st-groups").inert=!live;$(".st-hist").classList.toggle("is-empty",!info);
    root.classList.toggle("is-grid",isGrid&&valid);grid.hidden=!isGrid||!valid;
    $("[data-viewport]").hidden=isGrid&&valid;
    enable("undo",!!undo.length||!!pending);enable("redo",!!redo.length&&!pending);
    enable("copy remove export selectAll selectNone pick reject",valid);
    enable("crop original compare zoom auto reset retouch presetSave",live);
    enable("prev",index>0);enable("next",index>=0&&index<visible.length-1);
    enable("sync",n>1);enable("paste",valid&&!!clipboard);
    for(let j=1;j<=5;j++){enable("rate"+j,valid);on("rate"+j,active?.rating>=j)}
    on("grid",isGrid);on("toggleView",isGrid);on("detail",!isGrid);
    on("pick",active?.flag===1);on("reject",active?.flag===-1);
    on("original",viewer.mode()==="original");on("compare",viewer.mode()==="compare");
    on("crop",viewer.cropping());on("film",!root.classList.contains("hide-film"));
    on("focus",root.classList.contains("is-focus"));
    const narrow=window.matchMedia("(max-width: 1000px)").matches;
    for(const dir of ["left","right"])on(dir,narrow?root.classList.contains("show-"+dir):!root.classList.contains("hide-"+dir)&&!root.classList.contains("is-focus"));
    viewer.layout();
  }
  function recalc(preferred=active,reset=false,reveal=false){
    const old=active,idx=visible.indexOf(active),list=filtered();
    const diff=list.length!==visible.length||list.some((a,i)=>visible[i]!==a);
    visible=list;
    if(reset)selected.clear();
    const scope=new Set(visible);
    for(const item of selected)if(!scope.has(item))selected.delete(item);
    active=scope.has(preferred)?preferred:[...selected][0]||visible[clamp(idx,0,visible.length-1)]||null;
    if(active)selected.add(active);
    if(!scope.has(anchor)||reset)anchor=active;
    if(!active)isGrid=false;
    catalog();
    if(diff||reset)drawList(reveal);
    else{for(const item of visible)updateTile(item);if(reveal)revealPhoto()}
    if(active!==old||!active||!loaded&&!loading)loadPreview();
    else{bar();controls.refresh()}
  }
  function resetFilter(id="all",folder=""){
    search.value="";$("[data-min-stars]").value="0";
    tagFolder=folder;filter=id;
  }
  function choose(item,e={},force=false){
    if(!item||!visible.includes(item))return;
    finish();if(viewer.cropping())doneCrop(false);
    const old=active,prev=new Set(selected);
    if(e.shiftKey&&anchor&&visible.includes(anchor)){
      const i=visible.indexOf(item),j=visible.indexOf(anchor);
      if(!e.ctrlKey&&!e.metaKey)selected.clear();
      visible.slice(Math.min(i,j),Math.max(i,j)+1).forEach(a=>selected.add(a));
      active=item;
    }else if(e.ctrlKey||e.metaKey||force){
      if(selected.has(item)){
        if(selected.size>1)selected.delete(item);
        if(!selected.has(active))active=[...selected][0];
      }else selected.add(item);
      // Multi-selection keeps the reference photo for Sync.
    }else{
      if(!selected.has(item)||!isGrid)selected.clear();
      selected.add(item);active=anchor=item;
    }
    for(const a of new Set([...prev,...selected]))updateTile(a);
    if(old!==active)loadPreview();else bar();
    revealPhoto();
  }
  function setView(next){
    if(next&&viewer.cropping())doneCrop(false);
    isGrid=next&&!!active;bar();revealPhoto();
  }
  function selectMany(all){
    selected.clear();
    if(active)for(const a of all?visible:[active])selected.add(a);
    visible.forEach(updateTile);bar();
  }
  function resetPhotoFilter(){
    resetFilter();if(!photos.some(a=>!!a.demo===demos))demos=!demos&&photos.some(a=>a.demo);
    recalc(active,true,true);
  }
  function snapshot(a){return {p:structuredClone(a.p),flag:a.flag,rating:a.rating}}
  function record(changes){
    const items=changes.map(({item,before})=>({item,before,after:snapshot(item)})).filter(x=>!eq(x.before,x.after));
    if(!items.length){
      if(draft)renderPreview();
      controls.refresh();bar();return;
    }
    redo.length=0;undo.push(items);
    while(undo.length>60||undo.length>1&&undo.reduce((n,a)=>n+a.length,0)>2500)undo.shift();
    committed(items);
  }
  function committed(entries){
    const items=entries.map(x=>x.item);
    let render=false;
    for(const {item,before,after} of entries){
      item.modified=Date.now();
      if(!eq(before.p,after.p)){
        if(item===active)render=true;
        item.edited=modified(item);item.thumb="";enqueue(item);
      }
    }
    library.save(items);
    const old=active;
    recalc();
    if(render&&old===active)renderPreview();
  }
  function change(update,input){
    if(!active||!loaded||job)return;
    if(!pending)pending={item:active,before:snapshot(active)};
    if(viewer.mode()==="original")viewer.setMode("");
    update(active.p);
    if(active.p.vignette!==pending.before.p.vignette||active.p.midpoint!==pending.before.p.midpoint)active.p.postCropVignette=true;
    controls.refresh(input);renderPreview(true);
    enable("undo",true);enable("redo",false);
  }
  function finish(){
    if(!pending)return;
    const entry=pending;pending=null;record([entry]);
  }
  function applyTo(list,fn){
    finish();
    if(job||!list.length)return;
    const changes=list.map(item=>({item,before:snapshot(item)}));
    for(const item of list)fn(item);
    record(changes);
  }
  function stepHistory(back){
    if(viewer.cropping())doneCrop(false);
    finish();
    const source=back?undo:redo,dest=back?redo:undo;
    if(!source.length)return;
    const entries=source.pop();dest.push(entries);
    for(const entry of entries)Object.assign(entry.item,structuredClone(back?entry.before:entry.after));
    controls.resetPoint();
    committed(entries);
    toast(back?t("已撤销","Undone"):t("已重做","Redone"),1100);
  }
  function restoreGroup(key){
    if(!active)return;
    if(key==="frame"&&viewer.cropping())doneCrop(false);
    applyTo([active],a=>a.p=psStudioCopy(a.p,psStudioRecipe({},a.meta),[key],a.meta));
  }
  function autoLight(){
    if(!thumbSource)return;
    const data=thumbSource.getContext("2d").getImageData(0,0,thumbSource.width,thumbSource.height).data;
    const buckets=new Uint32Array(256);let n=0;
    for(let i=0;i<data.length;i+=4)if(data[i+3]>80){
      const l=(data[i]*54+data[i+1]*183+data[i+2]*19)>>8;buckets[l]++;n++;
    }
    if(!n)return;
    function percentile(a){let r=0;for(let j=0;j<256;j++){r+=buckets[j];if(r>=a*n)return j}return 255}
    const lo=percentile(.015),mid=percentile(.5),hi=percentile(.985),span=hi-lo;
    const ev=clamp(2.2*Math.log2(120/Math.max(mid,8)),-1.6,1.6);
    const d={exposure:Math.round(ev*11)/20,highlights:Math.round(clamp((222-hi)*.84-Math.max(ev,0)*18,-56,22)),
      shadows:Math.round(clamp((46-lo)*.65+Math.max(ev,0)*8,-20,50)),contrast:Math.round(clamp((195-span)*.16,-10,30)),
      whites:Math.round(clamp((244-hi)*.34,-10,30)),blacks:Math.round(clamp((8-lo)*.37,-27,6))};
    applyTo([active],a=>Object.assign(a.p,d));
  }
  function toggleCrop(){
    if(!loaded||!active)return;
    if(viewer.cropping()){doneCrop(true);return}
    finish();setView(false);dismissPanels();
    viewer.beginCrop(photoBounds(active));controls.refresh();
  }
  function doneCrop(ok){
    const crop=viewer.endCrop();
    if(!crop)return;
    if(ok&&active)applyTo([active],a=>a.p=psStudioRecipe({...a.p,crop},a.meta));
    present();bar();controls.refresh();
  }
  function orient(rotate){
    if(viewer.cropping())doneCrop(true);
    viewer.fit();
    applyTo([active],item=>{
      const {p}=item;
      if(p.crop){
        const {w,h,ox,oy,ow,oh}=photoBounds(item);
        p.crop=rotate?[(h-oy-oh)/h,ox/w,oh/h,ow/w]:[(w-ox-ow)/w,oy/h,ow/w,oh/h];
      }
      if(rotate)p.rotate=(p.rotate+(p.mirror?3:1))%4;else p.mirror=!p.mirror;
    });
    present();
  }
  function applyStyle(preset){
    if(!active||!loaded||!preset)return;
    if(viewer.mode()==="original")viewer.setMode("");
    controls.resetPoint();applyTo([active],a=>a.p=psStudioCopy(a.p,preset.p,presetGroups,a.meta));
    dismissPanels();
  }
  function synchronize(sync){
    if(!active||!sync&&!clipboard)return;
    const src=sync?active.p:clipboard;
    const dest=[...selected].filter(a=>!sync||a!==active);
    if(!dest.length){toast(t("先勾选其他照片","Select at least one other photo"));return}
    controls.resetPoint();
    applyTo(dest,a=>a.p=psStudioCopy(a.p,src,syncKeys,a.meta));
    toast(t("已应用到 "+dest.length+" 张照片","Applied to "+dest.length+" photos"));
  }
  function setPanel(dir){
    const narrow=matchMedia("(max-width: 1000px)").matches;
    if(narrow){
      if(dir==="right"&&isGrid)setView(false);
      const was=root.classList.contains("show-"+dir);dismissPanels();
      if(!was){root.classList.add("show-"+dir);$(".st-shield").hidden=false}
    }else{
      if(root.classList.contains("is-focus")){
        root.classList.remove("is-focus","hide-"+dir);root.classList.add("hide-"+(dir==="left"?"right":"left"));
      }else root.classList.toggle("hide-"+dir);
    }
    bar();
  }
  function dismissPanels(){
    root.classList.remove("show-left","show-right");$(".st-shield").hidden=true;
    if(root.open)bar();
  }
  function jobStatus(s){$("[data-status]").textContent=s}
  function lock(yes){
    for(const el of all(".st-bar,.st-body,.st-foot"))el.inert=yes;
    transfer.hidden=!yes;
    if(yes)byAction("cancelJob").focus();
  }
  async function runJob(start,work){
    if(job)return;
    finish();hideMenu();dismissPanels();
    const ac=job=new AbortController(),problems=[];
    lock(true);jobStatus(start);
    try{await work(ac.signal,problems)}
    catch(error){
      if(ac.signal.aborted||error.name==="AbortError")toast(t("已取消任务","Canceled"));
      else notify(error);
    }finally{
      job=null;lock(false);
      if(problems.length&&root.open){
        $("[data-failures]").replaceChildren(...problems.map(s=>literal(make("li"),s)));
        showSheet("errors");
      }
    }
  }
  function cancelJob(){
    if(job){job.abort();output.clear();jobStatus(t("正在取消…","Canceling…"))}
  }
  function problem(file,error){return file.name+" · "+(error.message||t("无法读取此格式","Unreadable format"))}
  async function importFiles(list,example=false){
    if(viewer.cropping())doneCrop(false);
    await runJob(t("正在读取照片","Loading photos"),async(signal,problems)=>{
      const records=typeof list==="function"?await list():list;
      psStudioCheck(signal);
      const files=records.filter(({file})=>psStudioSupported(file));
      if(!files.length){toast(t("没有可读取的照片，请选择图像或相机 RAW 文件","Select an image or supported camera RAW file"));return}
      const added=[],existing=new Map(photos.filter(a=>!a.demo).map(a=>[a.key,a]));
      let skipped=0;
      try{
        for(const [i,{file,folder,demo,displayName,photoMeta}] of files.entries()){
          psStudioCheck(signal);
          jobStatus(t("正在导入 ","Importing ")+(i+1)+" / "+files.length+"   "+file.name);
          const path=folder||file.webkitRelativePath?.split("/").slice(0,-1).join("/")||t("单独导入","Individual files");
          const key=JSON.stringify([path,file.name,file.size,file.lastModified]);
          const match=demo?photos.find(a=>a.demo===demo):existing.get(key);
          if(match){added.push(match);skipped++;continue}
          let data;
          try{
            data=await psStudioDecode(file,file.name,336,signal);
            psStudioCheck(signal);
            const {canvas,width,height,raw}=data,meta=photoMeta?psPhotoMeta(photoMeta):data.meta;
            const item={id:psStudioId(),key,name:displayName||file.name,folder:path,added:lastTick=Math.max(lastTick+1,Date.now()),
              modified:file.lastModified||Date.now(),size:file.size,width,height,meta,raw,flag:0,rating:0,
              sourceThumb:canvas.toDataURL("image/webp",.86),thumb:"",p:psStudioRecipe({},meta),edited:false,demo:demo||""};
            if(remember&&storageOK&&!demo)await library.add(item,file);
            else item.blob=file;
            added.push(item);photos.push(item);
            if(!demo)existing.set(key,item);
          }catch(error){psStudioCheck(signal);problems.push(problem(file,error))}
          finally{psStudioRelease(data?.canvas)}
        }
      }finally{
        if(added.length){
          demos=example;resetFilter();isGrid=false;recalc(added[0],true,true);
          if(skipped&&!demos)toast(t("跳过 "+skipped+" 张已导入的照片","Skipped "+skipped+" duplicates"));
        }
      }
    });
  }
  async function examples(){
    if(photos.filter(a=>a.demo).length===PS_STUDIO_DEMOS.length){
      demos=true;resetFilter();isGrid=false;recalc(photos.find(a=>a.demo),true,true);
    }else await importFiles(psStudioExamples,true);
  }
  async function fromEditor(){
    if(!bridge.hasDoc())return;
    await importFiles(async()=>{
      const {name,canvas,file,meta,converted}=bridge.snapshot(),folder=t("来自普通模式","From standard mode");
      if(file)return [{file,folder}];
      try{
        // Transport edited pixels losslessly. Keep the source format for the library and export.
        const blob=await psStudioEncode(canvas,"image/png");
        if(converted)toast(t("已发送 PNG 合成副本，原文档保留在普通模式","A PNG composite was sent. The original document stays in standard mode."));
        return [{file:new File([blob],name.replace(/\.[^.]+$/,"")+".png",{type:"image/png"}),folder,displayName:name,photoMeta:meta}];
      }finally{psStudioRelease(canvas)}
    });
  }
  function safeName(s){
    let n=String(s).replace(/[\0-\x1f\\/:*?"<>|]/g,"_").replace(/^[. ]+|[. ]+$/g,"").slice(0,125);
    if(/^(con|nul|prn|aux|com\d|lpt\d)(?:\.|$)/i.test(n))n="_"+n;
    return n||"Photo";
  }
  function download(blob,name){
    const link=document.createElement("a"),url=URL.createObjectURL(blob);
    link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
  }
  async function outputPhotos(retouch=false){
    if(!active)return;
    if(viewer.cropping())doneCrop(true);
    const items=retouch?[active]:visible.filter(a=>selected.has(a));
    const ext=$("[data-format]").value,format={jpg:"image/jpeg",webp:"image/webp",png:"image/png"}[ext];
    const quality=clamp(+$("[data-quality]").value||100,1,100)/100;
    const longSide=retouch?0:+$("[data-size]").value,half=!retouch&&$("[data-small-raw]").checked;
    const suffix=$("[data-suffix]").value;
    const used=new Set(),zip=items.length>1?createPsStudioArchive(new Date()):null;
    await runJob(t("准备显影","Preparing"),async(signal,problems)=>{
      let count=0;
      for(const [idx,item] of items.entries()){
        const check=()=>psStudioCheck(signal);
        const progress=t("显影 ","Developing ")+(idx+1)+" / "+items.length+"   "+item.name;
        check();jobStatus(progress);
        let source,result,final;
        try{
          const blob=await library.original(item);check();
          const decoded=await psStudioDecode(blob,item.name,0,signal,()=>jobStatus(progress+"  RAW"),half);
          source=decoded.canvas;check();
          const neutral=psStudioRecipe({},item.meta);
          result=Object.keys(PS_STUDIO_GROUPS).some(k=>k!=="frame"&&PS_STUDIO_GROUPS[k].some(n=>!eq(neutral[n],item.p[n])))?
             await output.render(source,item.p,source.width/item.width,r=>jobStatus(progress+"  "+Math.round(100*r)+"%")):source;
          output.clear();check();
          if(source!==result){psStudioRelease(source);source=null}
          const originalType=(blob.type||"").toLowerCase();
          const resized=longSide>0&&longSide<Math.max(result.width,result.height);
          const untouched=!retouch&&result===source&&!item.p.crop&&!item.p.rotate&&!item.p.mirror&&
            !resized&&!(item.raw&&half)&&(ext==="png"||quality===1)&&
            ((ext==="jpg"&&(originalType==="image/jpeg"||originalType==="image/jpg"))||
             (ext==="png"&&originalType==="image/png")||(ext==="webp"&&originalType==="image/webp"));
          if(retouch){
            final=psStudioFrame(result,item.p,false,longSide,!retouch&&ext==="jpg");
            if(result!==final){psStudioRelease(result);result=null}
            bridge.retouch(final,item);close();return;
          }
          const base=safeName(item.name.replace(/\.[^.]+$/,"")+suffix);
          const preferred=psStudioPhotoFormat(item.name);
          const suffixExt=preferred.format===ext?preferred.ext:ext;
          let name=base+"."+suffixExt,n=1;
          while(used.has(name.toLowerCase()))name=base+"-"+(++n)+"."+suffixExt;
          let data;
          if(untouched){
            // No edits and the requested format matches the original: keep the
            // original bytes instead of compressing/requantizing an identical image.
            data=blob;check();
          }else{
            final=psStudioFrame(result,item.p,false,longSide,!retouch&&ext==="jpg");
            if(result!==final){psStudioRelease(result);result=null}
            data=await psStudioEncode(final,format,quality);check();
            if(format==="image/png"){
              // The lossless pass only needs the encoded file. Release the full
              // resolution canvases before allocating the worker's buffers.
              for(const c of new Set([source,result,final]))psStudioRelease(c);
              source=result=final=null;
              jobStatus(progress+"  "+t("无损压缩","Lossless compression"));
              data=await psStudioCompactPng(data,signal);check();
            }
          }
          if(zip)await zip.add(name,data,check);else download(data,name);
          used.add(name.toLowerCase());count++;
        }catch(error){check();problems.push(problem(item,error))}
        finally{
          output.clear();for(const c of new Set([final,result,source]))psStudioRelease(c);
        }
      }
      psStudioCheck(signal);
      if(zip&&count)download(zip.finish(),"Photos-"+new Date().toISOString().slice(0,10)+".zip");
      if(count)toast(t("已生成 "+count+" 张照片",count+" photos exported"));
    });
  }
  function asPreset(name,p){
    return {id:psStudioId(),name:name.trim().slice(0,52),time:Date.now(),p:psStudioCopy(psStudioRecipe(),p,presetGroups,{})};
  }
  async function savePreset(name){
    const preset=asPreset(name,active.p);looks.unshift(preset);looksList();
    await library.preset(preset);
    toast(t("已添加调色预设","Preset added"));
  }
  async function importPreset(file){
    if(!file)return;
    try{
      if(file.size>1048576)throw Error();
      const data=psStudioPresetImport(await file.text(),file.name,t("导入预设","Imported preset"));
      if(!data)throw Error();
      const preset=asPreset(data.name,data.settings);
      looks.unshift(preset);looksList();await library.preset(preset);
      toast(t("调色预设已导入","Preset imported"));
    }catch{toast(t("无法读取此预设，请选择摄影模式导出的 JSON 或 Lightroom XMP/XML 预设","Choose a preset JSON exported from Photo mode or a Lightroom XMP/XML preset."),4200)}
  }
  function exportPreset(){
    if(!managed)return;
    const data={type:"conium.photo.preset",version:1,name:managed.name,settings:managed.p};
    download(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}),safeName(managed.name)+".photo.json");
  }
  function sheetClose(){
    if(sheet.open)sheet.close();
  }
  function showSheet(name){
    hideMenu();finish();
    const titles={
      syncPrefs:t("选择同步设置","Sync settings"),presetSave:t("新建调色预设","New preset"),presetManage:t("管理调色预设","Manage preset"),
      settings:t("图库设置","Library settings"),remove:t("从图库移除","Remove from library"),
      export:t("导出照片","Export photos"),help:t("摄影快捷键","Photo shortcuts"),errors:t("部分文件未完成","Some files were skipped")
    };
    sheet.dataset.pageName=name;
    $("[data-sheet-title]").textContent=titles[name];
    for(const p of all("[data-page]"))p.hidden=p.dataset.page!==name;
    const apply=byAction("applySheet"),cancel=$(".st-sheet-buttons [data-action=sheetClose]");
    apply.textContent=name==="export"?t("导出","Export"):name==="remove"?t("移除","Remove"):name.startsWith("preset")?t("保存","Save"):t("确定","OK");
    apply.setAttribute("aria-label",apply.textContent);apply.title=apply.textContent;
    apply.classList.toggle("st-danger",name==="remove");apply.disabled=false;
    cancel.hidden=["help","errors"].includes(name);
    if(name==="syncPrefs")for(const c of all(".st-select-groups input"))c.checked=syncKeys.includes(c.value);
    if(name==="presetSave")$("[data-preset-name]").value="";
    if(name==="presetManage"){
      $("[data-rename-preset]").value=managed.name;
      byAction("presetRemove").dataset.armed="";
      byAction("presetRemove").querySelector("span").textContent=t("删除预设","Delete preset");
    }
    if(name==="export"){
      if(selected.size===1&&psStudioPhotoFormat(active.name).supported)$("[data-format]").value=psStudioPhotoFormat(active.name).format;
      $("[data-export-count]").textContent=selected.size===1?active.name:t("已选 "+selected.size+" 张照片 · ZIP",selected.size+" photos · ZIP");
      $("[data-quality]").closest("label").hidden=$("[data-format]").value==="png";
      $("[data-small-raw]").closest("label").hidden=![...selected].some(x=>x.raw);
      $("[data-small-raw]").checked=false;
    }
    if(name==="settings"){
      $("[data-remember]").checked=remember;$("[data-remember]").disabled=!storageOK;
      const saved=photos.filter(a=>!a.blob),size=(saved.reduce((v,a)=>v+a.size,0)/1048576).toFixed(1);
      $("[data-space]").textContent=storageOK?t("图库已保存 "+saved.length+" 张原片，合计 "+size+" MB。",saved.length+" stored originals, "+size+" MB."):
        t("浏览器存储不可用，新照片将在关闭页面后清除。","Browser storage unavailable. New photos are temporary.");
      enable("settingsRemove",!!active);
    }
    if(name==="remove")$("[data-remove-count]").textContent=t("从图库移除选中的 "+selected.size+" 张照片？","Remove "+selected.size+" selected photos?");
    if(!sheet.open)sheet.showModal();
    if(name==="presetSave")$("[data-preset-name]").focus();
    else if(name==="presetManage")$("[data-rename-preset]").select();
    else if(name!=="remove")apply.focus();else cancel.focus();
  }
  async function applySheet(){
    const name=sheet.dataset.pageName;
    if(name==="syncPrefs"){
      const keys=all(".st-select-groups input:checked").map(c=>c.value);
      if(!keys.length){$(".st-select-groups input").focus();return}
      syncKeys=keys;persistPrefs();
    }
    if(name.startsWith("preset")){
      const input=name==="presetSave"?$("[data-preset-name]"):$("[data-rename-preset]");
      if(!input.value.trim()){input.focus();return}
      if(name==="presetSave")await savePreset(input.value);
      else{managed.name=input.value.trim();looksList();await library.preset(managed)}
    }
    if(name==="settings"&&storageOK){remember=$("[data-remember]").checked;persistPrefs();updateStorage()}
    if(name==="export"&&$("[data-format]").value!=="png"&&!$("[data-quality]").reportValidity())return;
    sheetClose();
    if(name==="export")await outputPhotos();
    if(name==="remove"){
      const list=[...selected];
      await runJob(t("正在移除","Removing"),async()=>{
        await library.remove(list);
        for(const a of list){
          const i=photos.indexOf(a);if(i>=0)photos.splice(i,1);
          thumbQueue.delete(a);tiles.delete(a.id);
        }
        for(const stack of [undo,redo]){
          for(let i=stack.length-1;i>=0;i--){
            stack[i]=stack[i].filter(e=>!list.includes(e.item));
            if(!stack[i].length)stack.splice(i,1);
          }
        }
        if(!photos.some(a=>!!a.demo===demos)){demos=false;resetFilter()}
        if(filter==="folder"&&!photos.some(a=>a.folder===tagFolder))resetFilter();
        recalc(null,true,true);
      });
    }
  }
  function hideMenu(){
    menu.hidden=true;byAction("mode").setAttribute("aria-expanded","false");menu.dataset.owner="";
  }
  function popover(key,el){
    const was=menu.dataset.owner;hideMenu();if(was===key)return;
    const mode=key==="mode";
    menu.dataset.owner=key;
    const entries=mode?[["leave","layers",t("普通模式","Normal mode")],["draw","edit",t("绘画模式","Drawing mode")],
      ["current","aperture",t("摄影模式","Photo mode")]]:
      [["folder","folder",t("导入文件夹","Import folder")],["snapshot","layers",t("从当前 PS 文档导入","Import current PS document"),!bridge.hasDoc()],
       ["example","spark",t("试用四张示例图","Try sample photos")],null,
       ["undo","undo",t("撤销","Undo"),!undo.length],["redo","redo",t("重做","Redo"),!redo.length],
       ["selectAll","check",t("全选可见照片","Select all visible"),!active],["copy","copy",t("复制设置","Copy settings"),!active],
       ["paste","paste",t("粘贴设置","Paste settings"),!active||!clipboard],["syncPrefs","sync",t("选择同步设置","Sync settings")],
       ["remove","trash",t("从图库移除","Remove from library"),!active],null,
       ["settings","library",t("图库设置","Library settings")],["photoGuide","help",t("摄影模式教程","Photo tutorial")],["help","help",t("摄影快捷键","Shortcuts")]];
    menu.replaceChildren();
    for(const entry of entries){
      if(!entry){menu.append(make("hr"));continue}
      const [action,i,label,disabled]=entry;
      menu.insertAdjacentHTML("beforeend",btn(action,i,label));const option=menu.lastElementChild;
      option.disabled=!!disabled;
      if(mode){
        option.setAttribute("role","menuitemradio");option.setAttribute("aria-checked",String(action==="current"));
        if(action==="current")option.insertAdjacentHTML("beforeend",icon("check"));
      }
    }
    menu.hidden=false;const r=el.getBoundingClientRect();
    menu.style.left=clamp(mode?r.left:r.right-menu.offsetWidth,6,innerWidth-menu.offsetWidth-6)+"px";
    menu.style.top=(r.bottom+6)+"px";
    if(mode)el.setAttribute("aria-expanded","true");
    menu.querySelector("button:not(:disabled)")?.focus();
  }
  const actions={
    leave:()=>close(),draw:()=>{close();bridge.draw()},current:()=>hideMenu(),mode:el=>popover("mode",el),more:el=>popover("more",el),
    add:()=>$("[data-files]").click(),folder:()=>$("[data-directory]").click(),snapshot:fromEditor,
    example:()=>{sheetClose();return examples()},
    left:()=>setPanel("left"),right:()=>setPanel("right"),grid:()=>setView(true),detail:()=>setView(false),toggleView:()=>setView(!isGrid),
    undo:()=>stepHistory(true),redo:()=>stepHistory(false),retouch:()=>outputPhotos(true),
    next:()=>choose(visible[visible.indexOf(active)+1]),prev:()=>choose(visible[visible.indexOf(active)-1]),
    resetFilter:resetPhotoFilter,retry:loadPreview,auto:autoLight,
    reset:()=>{
      if(viewer.cropping())doneCrop(false);
      controls.resetPoint();applyTo([active],a=>a.p=psStudioRecipe({},a.meta));
    },
    pick:()=>{const flag=active.flag===1?0:1;applyTo([...selected],a=>a.flag=flag)},
    reject:()=>{const flag=active.flag===-1?0:-1;applyTo([...selected],a=>a.flag=flag)},
    unflag:()=>applyTo([...selected],a=>a.flag=0),
    compare:()=>{setView(false);if(viewer.cropping())doneCrop(true);viewer.setMode("compare")},
    original:()=>{setView(false);if(viewer.cropping())doneCrop(true);viewer.setMode("original")},
    zoom:()=>{setView(false);viewer.zoom()},crop:toggleCrop,abortCrop:()=>doneCrop(false),rotate:()=>orient(true),mirror:()=>orient(false),
    focus:()=>{dismissPanels();setView(false);root.classList.toggle("is-focus");bar()},
    film:()=>{root.classList.toggle("hide-film");bar();revealPhoto()},
    selectAll:()=>selectMany(true),selectNone:()=>selectMany(false),
    copy:()=>{clipboard=structuredClone(active.p);bar();toast(t("已复制调整设置","Settings copied"))},
    paste:()=>synchronize(false),sync:()=>synchronize(true),cancelJob,
    presetImport:()=>$("[data-import-preset]").click(),
    presetManage:el=>{managed=looks.find(a=>a.id===el.dataset.manage);if(managed)showSheet("presetManage")},
    presetRemove:async el=>{
      if(!el.dataset.armed){el.dataset.armed="1";el.querySelector("span").textContent=t("确认删除","Confirm deletion");return}
      const index=looks.indexOf(managed);if(index>=0)looks.splice(index,1);
      sheetClose();looksList();await library.preset(managed,true);
    },
    presetExport:exportPreset,settingsRemove:()=>showSheet("remove"),applySheet,sheetClose
  };
  actions.photoGuide=()=>window.openPsGuide?.("photo");
  for(const name of ["settings","help","remove","export","syncPrefs","presetSave"])actions[name]=()=>{
    if(viewer.cropping()&&name==="export")doneCrop(true);
    showSheet(name);
  };
  for(let n=0;n<=5;n++)actions["rate"+n]=()=>applyTo([...selected],a=>a.rating=n);
  function act(key,el=byAction(key)){
    if(job&&key!=="cancelJob"||!Object.hasOwn(actions,key)||el?.disabled)return;
    if(!active&&!["mode","more","leave","draw","current","undo","redo","sheetClose","applySheet","settings","add","folder","snapshot","example","left","right","cancelJob","help","photoGuide","resetFilter","film","syncPrefs","presetImport","presetManage","presetRemove","presetExport"].includes(key))return;
    if(key!=="mode"&&key!=="more")hideMenu();
    try{Promise.resolve(actions[key](el)).catch(notify)}catch(error){notify(error)}
  }
  root.addEventListener("click",e=>{
    const el=e.target.closest("button");
    if(!el||el.disabled)return;
    if(el.dataset.action){act(el.dataset.action,el);return}
    if(el.dataset.look){applyStyle([...looks,...defaults].find(a=>a.id===el.dataset.look));return}
    if(el.dataset.filter){
      finish();dismissPanels();
      if(el.dataset.filter==="demo"){examples().catch(notify);return}
      if(["all","folder"].includes(el.dataset.filter))demos=false;
      resetFilter(el.dataset.filter,el.dataset.folder||"");recalc(active,true,true);
    }
  });
  root.addEventListener("pointerdown",e=>{
    if(!e.target.closest(".st-floating,[data-action=mode],[data-action=more]"))hideMenu();
  });
  $(".st-shield").onclick=dismissPanels;
  for(const list of [film,grid]){
    const itemOf=e=>visible.find(a=>a.id===e.target.closest(".st-tile")?.dataset.id);
    list.addEventListener("click",e=>{
      const item=itemOf(e);if(!item)return;
      const multi=!!e.target.closest(".st-checkmark");
      const same=item===active;
      choose(item,e,multi);
      if(!multi&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&(list===film||same&&matchMedia("(pointer: coarse)").matches))setView(false);
    });
    list.addEventListener("dblclick",e=>{if(itemOf(e)&&!e.target.closest(".st-checkmark"))setView(false)});
  }
  film.addEventListener("wheel",e=>{
    if(film.scrollWidth<=film.clientWidth||Math.abs(e.deltaX)>Math.abs(e.deltaY))return;
    e.preventDefault();film.scrollLeft+=e.deltaY*(e.deltaMode===1?24:1);
  },{passive:false});
  root.addEventListener("keydown",e=>{
    e.stopPropagation();
    if(e.isComposing)return;
    const k=e.key.toLowerCase(),ctrl=e.ctrlKey||e.metaKey;
    const consume=()=>{e.preventDefault();e.stopPropagation()};
    if(job){if(k==="escape"){consume();cancelJob()}return}
    if(sheet.open){
      if(k==="enter"&&e.target.matches("input:not([type=checkbox])")){consume();act("applySheet")}
      return;
    }
    if(!menu.hidden){
      if(k==="escape"){consume();const owner=byAction(menu.dataset.owner);hideMenu();owner?.focus();return}
      if(k==="arrowup"||k==="arrowdown"){
        consume();const items=[...menu.querySelectorAll("button:not(:disabled)")];
        items[(items.indexOf(document.activeElement)+(k==="arrowup"?-1:1)+items.length)%items.length].focus();
      }
      return;
    }
    if(e.target.matches("input:not([type=range]):not([type=checkbox]),textarea,[contenteditable=true]")){
      if(k==="escape"){consume();e.target.blur()}
      return;
    }
    if(!ctrl&&e.target.matches("select,input[type=range],.st-curve")&&
       (k.startsWith("arrow")||k==="home"||k==="end"||k==="delete"||k===" "))return;
    if(k==="escape"){
      consume();
      if(viewer.cropping())doneCrop(false);
      else if(root.matches(".show-left,.show-right"))dismissPanels();
      else if(viewer.mode())viewer.setMode("");
      else if(viewer.scaled())viewer.fit();
      else if(root.classList.contains("is-focus"))act("focus");
      else if(isGrid)setView(false);else close();
      return;
    }
    if(k==="enter"&&viewer.cropping()){consume();doneCrop(true);return}
    if(e.target.classList.contains("st-tile")&&["enter"," "].includes(k)){
      consume();e.target.click();if(k==="enter")setView(false);return;
    }
    if(e.altKey)return;
    const cmd=ctrl?({o:"add",a:"selectAll",z:e.shiftKey?"redo":"undo",y:"redo",c:"copy",v:"paste",
        s:e.shiftKey?"sync":null,e:e.shiftKey?"export":null})[k]:
      /^[0-5]$/.test(k)?"rate"+k:({arrowright:"next",arrowleft:"prev",p:"pick",x:"reject",u:"unflag",
        g:"grid",d:"detail",f:"focus",y:"compare","\\":"original",r:"crop","?":"help",delete:"remove"})[k];
    if(cmd){consume();if(!e.repeat||cmd==="next"||cmd==="prev")act(cmd)}
  });
  root.addEventListener("cancel",e=>{
    if(e.target!==root)return;
    e.preventDefault();if(job)cancelJob();else if(viewer.cropping())doneCrop(false);else close();
  });
  root.onpaste=e=>e.stopPropagation();
  root.oncontextmenu=e=>{if(!e.target.closest("input"))e.preventDefault()};
  for(const pick of all("[data-files],[data-directory]"))pick.onchange=()=>{
    const a=Array.from(pick.files||[],file=>({file}));pick.value="";
    if(a.length)importFiles(a).catch(notify);
  };
  $("[data-import-preset]").onchange=e=>{
    const file=e.target.files[0];e.target.value="";importPreset(file);
  };
  $("[data-format]").onchange=e=>$("[data-quality]").closest("label").hidden=e.target.value==="png";
  $("[data-quality]").required=true;
  $(".st-select-groups").onchange=()=>byAction("applySheet").disabled=!$(".st-select-groups input:checked");
  search.oninput=()=>recalc(active,false,true);
  $("[data-min-stars]").onchange=$("[data-sort]").onchange=()=>recalc(active,false,true);
  let dropTimer;
  root.ondragover=e=>{
    e.preventDefault();e.stopPropagation();
    if(job||sheet.open||!e.dataTransfer?.types.includes("Files"))return;
    clearTimeout(dropTimer);$(".st-drag").hidden=false;
    dropTimer=setTimeout(()=>$(".st-drag").hidden=true,180);
  };
  root.ondrop=e=>{
    e.preventDefault();e.stopPropagation();$(".st-drag").hidden=true;
    if(!job&&!sheet.open)importFiles(()=>psStudioDropped(e.dataTransfer)).catch(notify);
  };
  const compact=matchMedia("(max-width: 1000px)");
  compact.addEventListener("change",()=>{if(root.open)dismissPanels()});
  window.addEventListener("resize",()=>{if(root.open)hideMenu()});
  function close(){
    finish();clearPreview();hideMenu();sheetClose();
    root.classList.remove("is-focus","show-right","show-left");
    $(".st-shield").hidden=true;message.hidden=true;root.close();
  }
  async function initialize(){
    const saved=await library.start();
    for(const item of saved.photos){
      if(!item||!item.id||!item.sourceThumb||typeof item.name!=="string")continue;
      item.meta=item.meta||{};item.p=psStudioRecipe(item.p||{},item.meta,true);item.edited=modified(item);
      photos.push(item);lastTick=Math.max(lastTick,item.added||0);
      if(item.edited&&!item.thumb)enqueue(item);
    }
    for(const look of saved.presets)if(look&&typeof look.name==="string"&&look.p)looks.push({...look,p:psStudioRecipe(look.p)});
    looks.sort((a,b)=>b.time-a.time);
  }
  async function open(demo=false,withEditor=false){
    if(root.open)return;
    root.showModal();root.scrollTop=0;running(t("打开图库","Opening library"));
    try{
      await (ready??=initialize());if(!root.open)return;
      looksList();running("");recalc(active,false,true);
      if(demo)await examples();
      else if(withEditor&&bridge.hasDoc())await fromEditor();
      if(!photos.length)showEmpty("start");
    }catch(error){running("");notify(error)}
  }
  return {open};
}
