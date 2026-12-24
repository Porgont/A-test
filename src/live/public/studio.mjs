import {createDraft,downloadStudio} from './draft.mjs';
import {manualEntry,checkLyricsTarget} from './playback.mjs';
import {devicesPanel,deviceAction,drawDevice} from './devices.mjs';
import {spectrumControl} from './capture.mjs';
import {combineGroup,createFolder,removeFromFolder,clockLookFor,changeTimer,saveGroup,addGroup,defaults,scenes,normalize,applySettings,sceneName,sceneTemplates,maxCustomScenes,geometry,esc,fmt,parseTime,parseLrc,progress,providers,clamp,slideIndex,slideSize,rollPresets,widgetOn,layerStack,outputLink,outputFamilies,includesOutput,instanceConfig,instancePatch,isInstance,isLocked,isHidden,layerKind,cleanLook,applyLook,saveLook,useLook,widgetRect,widgetValue} from './core.mjs';
import {icon} from './icons.mjs';
import {Stage,listen,slotArt,mediaURL} from './stage.mjs';
import {imageLabels} from './core.mjs';
import {layerName,filterLibrary,starComponent,markLayerSeen,toggleFolder,filterLayers,filterInspector,setFoldersOpen,inspectorUi} from './layers.mjs';
import {editBulkAppearance,copyStyle,pasteStyle} from './appearance.mjs';
import {EditHistory,showHistory} from './timeline.mjs';
import {openKeys} from './shortcuts.mjs';
import {editLayerStyle} from './layerstyle.mjs';
import {inheritSceneGlass} from './stylemodel.mjs';
import {voiceControl} from './speech.mjs';
import {cropImage} from './crop.mjs';
import {plateAction,addPlateFiles} from './plateeditor.mjs';
import {createLayoutEditor} from './layout.mjs';
import {btn,tool,tip} from './controls.mjs';
import {shell,sceneButtons,designPane,layersDockPane,connectPane,musicPane,mediaPane,LIVE_VERSION,LIVE_RELEASES_URL,LIVE_DOWNLOAD_URL} from './ui.mjs';
import {openStudio,sceneForKey,customScenes,addScene,renameScene,removeScene,sceneById,suggestName,switchScene,applyTemplate,copySceneDesign} from './scenes.mjs';
import {backup,restore,importScene,upload,uploadClip,decodeFile,standalone,mediaRefs} from './files.mjs';
import {moveCustomScene} from './scenes.mjs';

const appZipBase='PuguaLive'+(globalThis.document?.documentElement?.dataset.release?'-'+globalThis.document.documentElement.dataset.release:'');

const $=q=>document.querySelector(q),all=q=>Array.from(document.querySelectorAll(q));
const val=id=>document.getElementById(id)?.value?.trim()??'';
const html=(sel,value)=>{const el=$(sel);if(el)el.innerHTML=value};
const put=(sel,value)=>{const el=$(sel);if(el&&el.textContent!==value)el.textContent=value};
const modal=$('#modal');
const browserMode=document.documentElement.dataset.edition==='browser';
let draft,output;
function popDraft(parts=null){
  const existing=output?.container.ownerDocument.defaultView;
  if(existing&&!existing.closed){
    if(JSON.stringify(output.parts)===JSON.stringify(parts)){existing.focus();return}
    output.destroy();output=null;existing.close();
  }
  const win=window.open('','_blank');
  if(!win)throw Error('请允许弹窗，或使用全屏预览。');
  win.opener=null;
  const doc=win.document;
  doc.title='蒲瓜牌直播工具 · 无示例预览';
  doc.documentElement.lang='zh-CN';
  const css=document.getElementById('stageStyle');
  doc.head.append(css.cloneNode(true));
  for(const prop of ['--scene-coast','--scene-seasons']){
    const url=document.documentElement.style.getPropertyValue(prop);
    if(url)doc.documentElement.style.setProperty(prop,url);
  }
  doc.body.className='obs';
  const host=doc.createElement('main');host.className='stage-host';doc.body.replaceChildren(host);
  const view=output=new Stage(host,{parts});
  view.set(c,false);view.receive('snapshot',{...stage.state,config:c,now:Date.now()});
  win.addEventListener('pagehide',()=>{view.destroy();if(output===view)output=null},{once:true});
}
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const moving=new Set();
reduced.addEventListener('change',()=>{
  if(reduced.matches){for(const animation of moving)animation.cancel();moving.clear()}
});
const motion=(node,frames,duration=220,options={})=>{
  if(!node||reduced.matches||!node.animate)return;
  for(const animation of moving){
    const target=animation.effect.target;
    if(!target?.isConnected||target===node||(options.pseudoElement&&animation.effect.pseudoElement===options.pseudoElement)){
      animation.cancel();moving.delete(animation);
    }
  }
  const a=node.animate(frames,{duration,easing:'cubic-bezier(.2,.8,.24,1)',...options});
  moving.add(a);
  a.onfinish=a.oncancel=()=>moving.delete(a);
};
function marker(node,pseudo){
  if(!node||reduced.matches)return;
  const {left,width}=node.getBoundingClientRect();
  const shift=new DOMMatrixReadOnly(getComputedStyle(node,pseudo).transform.replace('none',''));
  return {left:left+shift.e+(1-shift.a)*width/2,width:width*shift.a};
}
// Animate the selected background independently of the label, even across a panel redraw.
function glide(old,active,pseudoElement){
  if(!old||!active||reduced.matches)return;
  const next=active.getBoundingClientRect();
  if(!next.width)return;
  const dx=old.left+old.width/2-next.left-next.width/2;
  if(Math.abs(dx)<1)return;
  motion(active,[{transform:`translateX(${dx}px) scaleX(${old.width/next.width})`},{transform:'none'}],260,{pseudoElement});
}
let toastTimer;
function toast(text,error=false){
  const e=$('.toast');e.classList.toggle('error',error);e.hidden=false;
  e.innerHTML=icon(error?'info':'check',18)+`<span>${esc(text)}</span>`;
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>e.hidden=true,error?4400:2600);
}
const voice=voiceControl(toast);
const spectrum=spectrumControl(async(id,bands)=>{
  if(!draft)return api('spectrum',{id,bands});
  stage?.receive('spectrum',bands);output?.receive('spectrum',bands);
},toast);
const report=e=>{
  const msg=e.message||'操作未完成，请重试';
  if(modal.open&&$('#dialogError')){put('#dialogError',msg);$('#dialogError').classList.remove('ok');$('#dialogError').hidden=false}
  else toast(msg,true);
};
function dialog(title,body,cls=''){
  modal.className='glass '+cls;
  modal.innerHTML=`<div class="dialog-title"><h2 id="dialogTitle">${title}</h2>${tool('close','close','关闭')}</div>
    <div class="dialog-body">${body}<div class="error-text" id="dialogError" role="alert" hidden></div></div>`;
  if(!modal.open)modal.showModal();
}
modal.addEventListener('click',e=>{if(e.target===modal){const box=modal.getBoundingClientRect();if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)modal.close()}});
async function api(path,body,raw=false){
  if(draft)return draft.api(path,body);
  const options=body===undefined?{}:raw?{method:'POST',body}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),keepalive:path==='config'};
  if(options?.keepalive&&new Blob([options.body]).size>=60000)options.keepalive=false;
  const res=await fetch('./api/'+path,options);
  let data;
  try{data=await res.json()}catch{throw Error('服务未响应，请检查本机服务是否正在运行')}
  if(!res.ok)throw Object.assign(Error(data.error||'请求失败'),{status:res.status});
  return data;
}
const localGet=(k,fallback)=>{try{return localStorage.getItem(k)??fallback}catch{return fallback}};
const localSet=(k,value)=>{try{localStorage.setItem(k,value)}catch{}};
const isDark=()=>document.documentElement.dataset.theme==='dark';
function editorMode(){
  const fallback=localGet('hoshi-theme','light');
  return (browserMode?localGet('la-skin-v3',fallback):fallback)==='dark'?'dark':'light';
}
function showEditorMode(mode){
  document.documentElement.dataset.theme=mode;
  const btn=document.querySelector('[data-act="theme"]');
  if(btn)btn.innerHTML=icon(isDark()?'sun':'moon',19);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content',isDark()?'#07152c':'#eaf2ff');
}
showEditorMode(editorMode());
if(browserMode){
  window.addEventListener('storage',event=>{if(event.key==='la-skin-v3')showEditorMode(editorMode())});
  window.addEventListener('pageshow',event=>{if(event.persisted)showEditorMode(editorMode())});
}
let c,serverConfig,version=0,conn,stage,bili,music,demo=localGet('hoshi-demo','yes')==='yes',previewPaused=localGet('hoshi-preview-paused','no')==='yes',connected=false;
let tab='design',designSub='layout',dockTab='layers',dockCollapsed=localGet('pugua.dockCollapsed')==='yes',chatSub='connect',biliMode='public',musicSub='auto',platform='both',mediaSub='images';
const roomDrafts={public:null,relay:null};
let alertKind='message',trialRank=3;
let replayRecent=true,useRoomPage=true;
let pending={},sending=null,syncTimer,onlineStream,tries=0,saveJob,syncError='';
let designer;
let pendingSlot=null,replaceLayer='',pendingGallery=null,decorKey='';
const edits=new EditHistory();
let copiedLook=null,songs=[],searchId=0,finishDialog=null,dragged=null,importedLyrics='',lyricsOwner=null,importOwner=null;
const titleFor={design:['adjust','场景设置'],danmu:['chat','弹幕连接'],music:['note','音乐同步'],media:['images','素材管理']};
const changed=(a,b)=>Object.keys(b).filter(k=>JSON.stringify(a?.[k])!==JSON.stringify(b[k]));
const pick=(obj,keys)=>Object.fromEntries(keys.map(k=>[k,obj[k]]));
function status(){
  const busy=sending||Object.keys(pending).length;
  const state=draft?(!conn?.canSave?'临时草稿':busy?'正在保存':'草稿已保存'):tries?'同步失败，重试中':!connected?'重新连接中':busy?'正在同步':'已同步';
  if(!$('#saved'))return;
  const el=$('#saved');el.classList.toggle('warn',!connected||!!tries||!!draft&&!conn?.canSave);el.classList.toggle('busy',!!busy);
  put('#saved span',state);
  el.title=draft?(conn?.canSave?'草稿已保存在此浏览器':'当前浏览器无法完整保存草稿，离开前请导出 JSON。'):state==='已同步'?'配置已保存，已连接的浏览器源会自动更新':syncError||state;
}
function sync(){
  if(sending)return saveJob;
  clearTimeout(syncTimer);
  if(Object.keys(pending).length)saveJob=savePending();
  return saveJob;
}
async function savePending(){
  sending=pending;pending={};status();
  try{
    const previouslySaved=conn?.canSave;
    const res=await api('config',{patch:sending});
    if(draft&&previouslySaved&&!conn.canSave)toast('草稿未完整保存，离开前请先导出 JSON。',true);
    if(res.version>=version){serverConfig=res.config;version=res.version}
    sending=null;tries=0;syncError='';reconcile();
    if(Object.keys(pending).length)syncTimer=setTimeout(sync,40);
  }catch(e){
    pending={...sending,...pending};sending=null;tries++;
    if(e.status===401){connected=false;pair();return}
    const reason=e.status===503||e.status===507?e.message:'配置暂未同步，正在重试。';
    if(tries===1||reason!==syncError)toast(reason,true);
    syncError=reason;
    syncTimer=setTimeout(sync,Math.min(12000,1000*tries));
  }finally{status()}
}
function reconcile(){
  const n=normalize({...serverConfig,...sending,...pending});
  if(changed(c,n).length){c=n;paint(true)}
}
function setConfig(patch,{render=true,merge='',history=true,label=''}={}){
  if(!('galleryEpoch' in patch)&&('galleryItems' in patch||'galleryPause' in patch||'seconds' in patch)){
    const idx=slideIndex(c,stage.now());
    const kept=patch.galleryItems?.indexOf(c.galleryItems[idx]);
    patch.galleryIndex=patch.galleryIndex??(kept>=0?kept:idx);
    patch.galleryEpoch=stage.now();
  }
  if(!('breakUntil'in patch)&&('scene'in patch||'breakMinutes'in patch)){
    const minutes=patch.breakMinutes??c.breakMinutes;
    patch.breakUntil=(patch.scene??c.scene)==='away'&&minutes?stage.now()+minutes*60000:0;
  }
  const next=applySettings(c,patch),keys=changed(c,next);
  if(!keys.length)return;
  if(!merge){
    const encoded=JSON.stringify(next);
    if(encoded.length>648000&&new Blob([encoded]).size>1900*1024)throw Error('场景数据已满，请先导出并删除不用的场景或预设。');
  }
  if(history)edits.push(c,next,keys,{label,merge});
  c=next;Object.assign(pending,pick(c,keys));
  paint(render);status();clearTimeout(syncTimer);syncTimer=setTimeout(sync,merge?140:15);
  scheduleSnapshot();
}
function restoreStep(index){
  const next=edits.jump(index,c);if(!next)return;
  if(next.currentScene!==c.currentScene)designer.finish();
  setConfig(next,{history:false});
  paintHistory();
}
function step(back){restoreStep(edits.at+(back?-1:1))}
function paintHistory(){
  for(const b of all('[data-act="undo"]'))b.disabled=!edits.canUndo;
  for(const b of all('[data-act="redo"]'))b.disabled=!edits.canRedo;
}
function styleAction(copy){
  if(copy){
    copiedLook=copyStyle(c,designer.selected);
    $('#studio').classList.add('has-copied-style');
    paintStyleActions();toast('样式已复制，请选择其他图层粘贴。');return;
  }
  const ids=designer.marked.length?designer.marked:[designer.selected];
  const {patch,count}=pasteStyle(c,ids,copiedLook);
  setConfig(patch,{label:'粘贴样式'});
  toast(count===ids.length?'已粘贴图层样式。':'已粘贴可共用的样式，跳过不兼容的图层。');
}
function paintStyleActions(){
  for(const b of all('[data-act="pasteStyle"]'))b.disabled=!copiedLook;
}
// Reveal the active scene within this strip only. A global scrollIntoView
// would also move the preview and interrupt work in the inspector.
let sceneObserver;
function drawSceneShelf(){
  const previous=$('.scene-track')?.scrollLeft||0;
  sceneObserver?.disconnect();
  html('#sceneOptions',sceneButtons(c));
  const rail=$('.scene-track');
  if(!rail)return;
  const active=rail.querySelector('[aria-current=true]');
  const buttons=all('.scene-shelf [data-step]');
  const update=()=>{
    const end=rail.scrollWidth-rail.clientWidth;
    buttons[0].disabled=rail.scrollLeft<1;
    buttons[1].disabled=rail.scrollLeft>=end-1;
  };
  const fit=(restore=false)=>{
    const space=rail.parentElement.getBoundingClientRect().width-$('.scene-total').getBoundingClientRect().width-8;
    const overflow=rail.scrollWidth>space+1;
    for(const b of buttons)b.hidden=!overflow;
    if(restore===true)rail.scrollLeft=previous;
    if(active){
      const box=rail.getBoundingClientRect(),chip=active.getBoundingClientRect();
      if(chip.left<box.left)rail.scrollLeft+=chip.left-box.left;
      else if(chip.right>box.right)rail.scrollLeft+=chip.right-box.right;
    }
    update();
  };
  rail.addEventListener('scroll',update,{passive:true});
  sceneObserver=new ResizeObserver(fit);
  sceneObserver.observe(rail.parentElement);sceneObserver.observe($('.scene-total'));
  fit(true);
}
function scenePick(id){
  if(id&&id!==c.currentScene){designer?.finish();setConfig(switchScene(c,id))}
}
function sourceLayers(kind){
  return [kind,...Object.keys(c.layers).filter(id=>layerKind(c,id)===kind)]
    .filter(id=>widgetOn(c,id)&&!isHidden(c,id));
}
function showGameMeasures(){
  const id=sourceLayers('game')[0];
  const el=$('#gameMeasures');
  el.dataset.id=id||'';
  if(!id){
    const detail=c.showGame?'透明画布已隐藏':'透明画布已移除';
    html('#gameMeasures',`${icon('layers',16)}<span>${esc(sceneName(c))}</span><i></i><span>${detail}</span>`);
    return;
  }
  const r=widgetRect(c,id,stage.g)||stage.g.game;
  html('#gameMeasures',`${icon('scan',17)}<span>${esc(layerName(c,id))}</span><strong class="mono">${r.w} × ${r.h}</strong><i></i><span class="coord">X <b>${r.x}</b></span><span class="coord">Y <b>${r.y}</b></span>${tool('copyRect','copy','复制透明画布位置和大小')}`);
}
function applyPreviewPause(){
  const box=$('#previewPaused'),preview=$('#preview'),toggleBtn=$('.preview-pause-btn');
  if(!box||!preview)return;
  preview.classList.toggle('preview-paused',previewPaused);
  box.hidden=!previewPaused;
  stage?.suspend(previewPaused||document.hidden);
  if(toggleBtn){
    toggleBtn.setAttribute('aria-pressed',String(previewPaused));
    toggleBtn.innerHTML=icon(previewPaused?'play':'pause',16)+'<span>'+(previewPaused?'恢复预览':'暂停预览')+'</span>';
    toggleBtn.title=previewPaused?'恢复控制台预览':'暂停控制台预览以降低直播占用（不影响 OBS/直播姬输出）';
  }
  const sb=$('#sbPreview');
  if(sb){sb.textContent=previewPaused?'预览已暂停':'预览运行中';sb.classList.toggle('is-paused',previewPaused)}
}
function paint(render=false){
  const g=geometry(c);
  const changeScene=!previewPaused&&stage.c&&stage.c.currentScene!==c.currentScene;
  $('#stage').style.aspectRatio=g.w+'/'+g.h;
  $('#stage').style.setProperty('--ratio',String(g.w/g.h));
  $('#stage').classList.toggle('checker',!demo);
  $('#preview').classList.toggle('vertical-output',g.w/g.h<1.28);
  $('#demo').checked=demo;
  $('#demo').title=demo?'开启后演示示例画面和消息。空卡片仅用于定位，不会出现在直播中':'棋盘格表示透明。空卡片只在控制台显示，点新窗口图标查看实际输出';
  const sbDemo=$('#sbDemo');
  if(sbDemo){sbDemo.dataset.demo=demo?'on':'off';const b=sbDemo.querySelector('b');if(b)b.textContent=demo?'示例画面已开启':'正式画面'}
  const sbCanvas=$('#sbCanvas');
  if(sbCanvas)sbCanvas.textContent=g.w+' × '+g.h;
  $('.desk')?.classList.toggle('dock-collapsed',dockCollapsed);
  if(voice.reader.blocked!==c.blocked)voice.reader.filter(c.blocked);
  stage.set(c,demo);output?.set(c,false);
  if(changeScene){
    motion($('#stage .wait-scene, #stage .sample-video'),[{opacity:.58,scale:'1.012'},{opacity:1,scale:'1'}],255);
    motion($('#stage .wait-copy'),[{opacity:0,translate:'0 7%'},{opacity:1,translate:'0 0'}],310);
  }
  const key=JSON.stringify([c.imageSlots,c.imageCrops,c.useArt,c.customBg,c.currentScene,c.sceneBook.map(e=>[e.id,e.name])]);
  if(key!==decorKey){
    decorKey=key;
    html('.ambient',slotArt(c,'wallpaper'));
    $('link[rel="icon"]').href=mediaURL(c.imageSlots.logo?'/media/'+c.imageSlots.logo:'/art/pugua.png');
    $('.brand').firstElementChild.outerHTML=c.imageSlots.logo?`<span class="brand-custom">${slotArt(c,'logo')}</span>`:`<img src="${mediaURL('/art/pugua.png')}" alt="">`;
    drawSceneShelf();
    const active=$('.ca-scene-current');
    active.translate=!c.currentScene.startsWith('scene-');
    active.title=active.textContent=sceneName(c);
  }
  put('#viewSize',g.w+' × '+g.h);

  for(const e of all('nav button'))e.setAttribute('aria-current',e.dataset.tab===tab?'page':'false');
  paintHistory();
  if(render)drawControls();else designer?.refresh();
}
// The active layer is scoped to this control panel. Outputs only receive
// actual rendering settings, never transient editor selection.
const targets={};
function ownerFor(kind){
  if(!kind)return '';
  const id=targets[kind];
  if(id&&widgetOn(c,id)&&layerKind(c,id)===kind)return id;
  return widgetOn(c,kind)?kind:layerStack(c).find(key=>layerKind(c,key)===kind)||kind;
}
function activeKind(){
  return '';
}
function controlOwner(el){
  return el?.closest('#partFields')?.dataset.id||ownerFor(activeKind());
}
function chooseTarget(el,kind){
  if(!kind)return;
  const options=layerStack(c).filter(key=>layerKind(c,key)===kind);
  if(options.length<2)return;
  const current=ownerFor(kind);
  el.querySelector('.panel-body')?.insertAdjacentHTML('afterbegin',`<label class="owner-picker">
    <span>正在设置</span><div class="select-box"><select aria-label="正在设置的图层" id="layerTarget">
    ${options.map(id=>`<option value="${id}" ${current===id?'selected':''}>${esc(layerName(c,id))}${isHidden(c,id)?' · 已隐藏':''}</option>`).join('')}
    </select>${icon('v',15)}</div></label>`);
}
function editOwner(id,patch,opts={}){
  if(!id||!isInstance(c,id))return setConfig(patch,opts);
  const view=instanceConfig(c,id),kind=layerKind(c,id);
  if(kind==='title'&&scenes[c.scene].field in patch)patch={title:patch[scenes[c.scene].field]};
  if(kind==='gallery'&&!('galleryEpoch' in patch)&&('galleryItems' in patch||'galleryPause' in patch||'seconds' in patch)){
    const idx=slideIndex(view,stage.now()),kept=patch.galleryItems?.indexOf(view.galleryItems[idx]);
    patch.galleryIndex??=kept>=0?kept:idx;patch.galleryEpoch=stage.now();
  }
  const update=instancePatch(c,id,patch);
  return setConfig(update,{...opts,merge:opts.merge?id+'-'+opts.merge:''});
}
function setField(el,key,value,opts){
  const id=controlOwner(el);
  if(key==='blocked'||key==='pinCover')return setConfig({[key]:value},opts);
  if(id&&key==='streamer'&&!value.trim())return;
  editOwner(id,{[key]:value},opts);
}
let nameRequest;
function nameDialog(act,id){
  const ids=designer.marked,group=c.groups.find(g=>g.id===id);
  if((act==='makeGroup'||act==='saveGroup')&&ids.length<2)throw Error('请至少选择两个图层。');
  if(act==='renameGroup'&&!group)throw Error('该组合已移除。');
  const initial=act==='renameLayer'?c.layerState[id]?.name||'':group?.name||'';
  const title={renameLayer:'重命名图层',renameGroup:'重命名组合',makeGroup:'将所选图层编组',saveGroup:'保存为组合预设'}[act];
  const hint={renameLayer:'留空可恢复默认名称。名称只显示在控制台里。',renameGroup:'组合名称显示在图层列表上方。',
    makeGroup:'拖动任一成员即可一起移动。仍可以点图层列表，单独编辑某个组件。已在其他组的成员会移到新组。',
    saveGroup:'保存选中图层的内容、位置和外观，所有场景都可使用。重新添加时，计时从头开始。'}[act];
  nameRequest={act,id,ids,scene:c.currentScene};
  dialog(title,`<p class="note">${hint}</p><div class="inline-form">
    <input id="componentName" type="text" maxlength="28" value="${esc(initial)}" aria-label="名称" placeholder="输入名称" autocomplete="off">
    ${btn('acceptName','check','保存','primary')}</div>`);
  $('#componentName').select();
}
function acceptName(){
  const {act,id,ids,scene}=nameRequest,name=val('componentName');
  if(scene!==c.currentScene)throw Error('场景已切换，请重新选择。');
  if(act!=='renameLayer'&&!name)throw Error('请填写名称。');
  if(act==='renameLayer'){
    if(!widgetOn(c,id))throw Error('该图层已移除。');
    setConfig({layerState:{...c.layerState,[id]:{...c.layerState[id],name}}});
  }else if(act==='renameGroup')setConfig({groups:c.groups.map(g=>g.id===id?{...g,name}:g)});
  else if(act==='makeGroup')setConfig(combineGroup(c,ids,name));
  else if(act==='saveGroup')setConfig(saveGroup(c,ids,name,designer.bounds(true)));
  modal.close();
  if(act==='saveGroup')toast('已保存组合预设「'+name+'」');
}
function groupShelf(){
  const row=(p,i)=>`<div class="look-row"><span class="layer-icon">${icon('group',18)}</span>
    <strong>${esc(p.name)} · ${p.items.length} 层</strong>
    ${btn('insertGroup','plus','添加','linklike','添加到当前场景','data-i="'+i+'"')}
    ${tool('deleteGroupPreset','trash','删除组合预设','data-i="'+i+'"')}</div>`;
  dialog('组合预设',`<div class="looks-editor"><p class="note">多选图层后点「存为预设」。每次添加都是独立的一组，可以自由调整。</p>
    <div class="look-list">${c.groupPresets.map(row).join('')||'<p class="note">还没有保存过组合预设。</p>'}</div></div>`);
  modal.dataset.shelf=JSON.stringify(c.groupPresets.map(p=>p.name));
}

function panelLook(id){
  const kind=layerKind(c,id),items=c.appearancePresets.map((item,i)=>({item,i})).filter(row=>clockLookFor(row.item,kind));
  const card=({item,i})=>{
    const fill=item.style.fill||item.values.tone||item.values.cardStyles?.message?.fill||item.values.lyricsStyle?.bgColor||'#f5fbff';
    const accent=item.style.subColor||item.values.accent||item.values.color||item.values.lyricsStyle?.activeColor||item.style.color||'var(--blue)';
    const border=item.style.borderColor||accent;
    return `<div class="look-card">
      <button type="button" class="look-card-apply" data-act="useLook" data-i="${i}" data-item="${id}" title="应用此预设">
        <span class="look-card-thumb" style="--lk-fill:${esc(fill)};--lk-accent:${esc(accent)};--lk-border:${esc(border)}"><i></i><em></em></span>
        <strong translate="no">${esc(item.name)}</strong>
      </button>
      ${tool('deleteLook','trash','删除预设','data-i="'+i+'" data-item="'+id+'"')}
    </div>`;
  };
  const defaultCard=`<div class="look-card">
    <button type="button" class="look-card-apply" data-act="defaultLook" data-item="${id}" title="恢复此组件的默认外观（保留文字、素材、计时进度和位置）">
      <span class="look-card-thumb" style="--lk-fill:#f4f9ff;--lk-accent:#2565ea;--lk-border:#c9dcf7"><i></i><em></em></span>
      <strong>默认外观</strong>
    </button>
  </div>`;
  dialog('外观预设 · '+esc(layerName(c,id)),`<div class="looks-editor">
    <p class="note">仅保存外观，可在所有场景中用于同类组件。文字、素材、计时进度和位置保持原样。</p>
    <div class="inline-form"><input type="text" id="lookName" aria-label="新预设名称" maxlength="32" autocomplete="off" placeholder="给这个外观起个名字">
    ${btn('saveLook','plus','保存','primary','保存当前外观','data-item="'+id+'"')}</div>
    <div class="look-grid">${defaultCard}${items.map(card).join('')}</div></div>`);
  modal.dataset.lookScene=c.currentScene;
}
let lastDockMarkup='';
function drawControls(reset=false){
  const el=$('#controls'),top=el.scrollTop,entry=titleFor[tab];
  const dock=$('#layersDock'),dockTop=dock?dock.scrollTop:0;
  const list=!reset&&el.querySelector('.gallery-editor .media-list');
  const gallery=list&&{owner:controlOwner(list),top:list.scrollTop};
  const selected='.inner-tabs button[aria-pressed="true"]';
  const old=reset&&marker(el.querySelector(selected),'::before');
  const changedTab=el.dataset.page!==tab;
  el.dataset.page=tab;
  const kind=activeKind(),id=ownerFor(kind),view=instanceConfig(c,id);
  html('#panelTitle',icon(entry[0],21)+entry[1]);
  if(dock){
    const nextDock=layersDockPane(c,dockTab);
    if(nextDock!==lastDockMarkup){dock.innerHTML=nextDock;lastDockMarkup=nextDock}
  }
  if(el&&!el.dataset.tocSpy){
    el.dataset.tocSpy='1';
    let raf=0;
    el.addEventListener('scroll',()=>{
      if(raf)return;
      raf=requestAnimationFrame(()=>{
        raf=0;
        const fields=$('#partFields'),toc=fields?.querySelector('.part-toc');
        if(!fields||fields.hidden||!toc)return;
        const chips=[...toc.querySelectorAll('button[data-item]')];
        if(!chips.length)return;
        const topLine=el.getBoundingClientRect().top+toc.offsetHeight+24;
        let best=chips[0];
        for(const chip of chips){
          const raw=chip.dataset.item||'';
          const node=raw.startsWith('fold:')?[...fields.querySelectorAll('details.inspector-group')].find(d=>d.dataset.fold===raw.slice(5)):
            raw.startsWith('sec:')?fields.querySelector(`[data-toc-sec="${raw.slice(4)}"]`):null;
          if(node&&node.getBoundingClientRect().top<=topLine)best=chip;
        }
        for(const chip of chips)chip.setAttribute('aria-current',chip===best?'true':'false');
      });
    },{passive:true});
  }
  if(tab==='design')el.innerHTML=designPane(c,designSub);
  if(tab==='danmu'){
    el.innerHTML=connectPane(view,chatSub,biliMode,bili,conn,chatSub==='speech'?voice.markup(!!draft):'');
    if(chatSub==='speech')voice.refresh();
    if($('#room')&&roomDrafts[biliMode]!=null)$('#room').value=roomDrafts[biliMode];
    if($('#history'))$('#history').checked=replayRecent;
    if($('#roomPage'))$('#roomPage').checked=useRoomPage;
  }
  if(tab==='music')el.innerHTML=musicPane(c,musicSub,platform,music,conn);
  if(tab==='media')el.innerHTML=mediaPane(c,mediaSub);
  chooseTarget(el,kind);
  if(tab==='music')showTrack();
  if(tab==='danmu')showConnection();
  filterLayers();
  designer?.refresh();
  filterInspector();
  if(gallery&&gallery.owner===designer?.selected){
    const current=el.querySelector('.gallery-editor .media-list');
    if(current)current.scrollTop=gallery.top;
  }
  // Restore after the inspector is inserted. Before that, scrollHeight is too short.
  el.scrollTop=reset?0:top;
  if(dock)dock.scrollTop=dockTop;
  if(reset){
    const active=el.querySelector(selected);
    if(!changedTab)glide(old,active,'::before');
    const sign=old&&active&&old.left>active.getBoundingClientRect().left?-1:1;
    if(changedTab)motion($('#panelTitle'),[{opacity:.4,translate:'0 4px'},{opacity:1,translate:'0 0'}]);
    const body=el.querySelector('.panel-body');
    // The music tabs live inside the panel, so keep their hit areas stationary.
    const targets=tab==='music'?[...el.querySelectorAll('.inner-tabs ~ *')].slice(0,6):[body];
    for(const target of targets)motion(target,[{opacity:.28,translate:changedTab?'0 8px':sign*10+'px 0'},{opacity:1,translate:'0 0'}],200);
  }
}
function navigate(name){
  if(name!==tab)designer?.finish();
  const sel='nav [aria-current="page"]',old=marker($(sel),'::after');
  tab=name;paint();drawControls(true);
  glide(old,$(sel),'::after');
  if(matchMedia('(max-width: 930px)').matches) $('.inspector').scrollIntoView({behavior:reduced.matches?'instant':'smooth',block:'start'});
}
function supplementRoom(){
  return bili.mode==='public'&&bili.canSupplement&&/^[1-9]\d{0,15}$/.test(bili.room)?String(bili.room):'';
}
function showPortraitStats(){
  const el=$('#portraitStats');if(!el)return;
  const rows=(stage?.state?.messages||[]).filter(row=>row.type==='chat');
  el.hidden=bili.mode==='idle'||!rows.length;
  if(el.hidden)return;
  const n=rows.length,faces=rows.filter(row=>row.profile?.face).length,en=c.language==='en';
  const detail=faces||bili.mode==='open'?'':bili.mode==='public'&&bili.supplement==='online'
    ?en?' · No matching avatars yet':' · 还没有匹配到头像'
    :en?' · Try Room ID + browser supplement':' · 可试试房间号 + 网页补收';
  const value=(en?`Avatars supplied with ${faces} of the last ${n} messages`:`最近 ${n} 条弹幕中，${faces} 条带有头像`)+detail;
  if(el.textContent!==value)el.textContent=value;
}
function showConnection(){
  showPortraitStats();
  const el=$('#connectionState');if(!el)return;
  const names={online:'已连接',idle:'未连接',waiting:'等待消息',pending:bili.mode==='relay'?'等待扩展':'连接中',error:'连接失败',retry:'正在重试'};
  const method={socket:'实时',history:'近期记录',page:'独立浏览器',relay:'网页转发',open:'开放平台'};
  const stateKey=bili.state+':'+bili.room;
  el.dataset.state=bili.state;
  if(el.dataset.key!==stateKey){
    el.dataset.key=stateKey;
    el.innerHTML=`<i></i>${names[bili.state]||'等待连接'} ${bili.room?'<span>房间 '+esc(bili.room)+'</span>':''}`;
  }
  put('#connectionNote',bili.note);
  const counter=$('#reception'),source=method[bili.source]||method[bili.mode];
  counter.hidden=!source;
  counter.textContent=source?source+' · 新弹幕 '+(bili.received||0)+' 条'+(bili.eventCount?' · 互动 '+bili.eventCount+' 次':'')+(bili.historyCount?' · 历史 '+bili.historyCount+' 条':''):'';
  const alternative=$('[data-act="useRelay"]');
  if(alternative)alternative.hidden=!(bili.state==='error'||bili.mode==='public'&&(bili.canSupplement||['waiting','retry'].includes(bili.state)||bili.source==='history'));
  const panel=$('#chatSupplement');
  if(panel){
    const room=supplementRoom(),state=room?bili.supplement||'off':'unavailable';
    panel.dataset.state=state;
    const enable=panel.querySelector('[data-act="activateSupplement"]'),link=$('#supplementRoom');
    enable.disabled=!room;
    const copyLabel=room&&bili.supplement?'复制转发码':'开启补收并复制转发码';
    put('[data-act="activateSupplement"] span',copyLabel);
    if(enable.dataset.label!==copyLabel){
      enable.dataset.label=copyLabel;enable.title=copyLabel;enable.setAttribute('aria-label',copyLabel);
    }
    $('[data-act="stopSupplement"]').hidden=!room||!bili.supplement;
    link.hidden=!room;
    if(room){link.href='https://live.bilibili.com/'+room;link.querySelector('b').textContent=room}
    else link.removeAttribute('href');
    put('#supplementState',({unavailable:'待连接',off:'未开启',pending:'待转发',online:'补收中',missing:'未找到聊天区',paused:'已暂停'})[state]);
    const note={unavailable:'先连接正在直播的房间。连接前也可以查看安装图解。',off:'房间已连接，可以开启网页补收。',
      pending:'等待转发。请在同一直播间打开蒲瓜扩展，粘贴转发码。',
      online:'网页补收中',missing:'扩展未找到聊天区，请展开直播间聊天列表。',
      paused:'网页补收已暂停。请回到直播间，重新点「转发此房间」。'}[state];
    put('#supplementNote',note+(room&&bili.supplement?' · 补收 '+(bili.supplementCount||0)+' 条':''));
  }
  $('[data-act="disconnect"]').disabled=bili.mode==='idle';
  const sbConn=$('#sbConn');
  if(sbConn){
    sbConn.dataset.state=bili.state||'idle';
    const b=sbConn.querySelector('b');
    if(b)b.textContent=(names[bili.state]||'未连接')+(bili.room?' · '+bili.room:'');
  }
  put('#sbCount','新弹幕 '+(bili.received||0)+' 条');
  const sbSup=$('#sbSup');
  if(sbSup){sbSup.hidden=!bili.supplement;if(bili.supplement)sbSup.textContent='补收 '+(bili.supplementCount||0)+' 条'}
}
function showTrack(){
  if(music.track)importedLyrics='';
  if(!$('#trackName'))return;
  const t=music.track;
  put('#trackName',t?.title||'暂无播放');
  put('#trackArtist',t?[t.artist,providers[t.source]].filter(Boolean).join(' · '):'等待载入歌曲');
  put('#musicState',music.status);
  const auto=$('[data-act=autoMusic]');
  if(auto){
    const label=music.mode==='manual'?'开启识别':'重新识别';
    auto.querySelector('span').textContent=label;
    auto.title=label;auto.setAttribute('aria-label',label);
  }
  const disc=$('.disc');
  const cover=t?.cover&&!c.pinCover?t.cover:'';
  const key=JSON.stringify([cover,c.imageSlots.cover,c.imageCrops.cover]);
  if(disc.dataset.key!==key){
    disc.innerHTML=cover?'':slotArt(c,'cover');
    disc.style.backgroundImage=cover?'url("'+cover+'")':'';
    disc.dataset.key=key;
  }
  const start=$('[data-act="play"]');
  const smtc=music.mode!=='manual'&&t?.timing==='smtc';
  start.disabled=!t||smtc;
  $('#progress').disabled=!t||smtc;
  start.title=smtc?'进度由桌面播放器控制':music.mode!=='manual'?'切换到手动计时并播放或暂停':'开始或暂停计时';
  start.setAttribute('aria-label',start.title);
  if(music.mode!=='manual'&&t?.timing==='timer')put('#musicState',music.status+' · 无系统进度，按切歌时间估算');
  put('#musicKind',smtc?'系统进度':t?'计时器':'');
  put('#duration',fmt(t?.duration||0));
  $('#progress').max=t?.duration||Math.max(360,progress(t,stage.now())+60);
  renderProgress();
}
function renderProgress(){
  if(document.hidden)return;
  designer?.updateCountdownButton();
  const editor=$('#partFields .gallery-editor');
  if(editor){
    const view=instanceConfig(c,controlOwner(editor)),index=slideIndex(view,stage.now());
    const row=editor.querySelector('.media-thumb[aria-current="true"]');
    if(row?.dataset.i!==String(index)){
      row?.setAttribute('aria-current','false');
      editor.querySelector('[data-act="showImage"][data-i="'+index+'"]')?.setAttribute('aria-current','true');
    }
    const size=slideSize(view);
    put('.gallery-size',size.w+' × '+size.h+' px');
  }
  if(tab!=='music'||!$('#progress'))return;
  const t=music.track, pos=progress(t,stage.now()), range=$('#progress');
  if(range.matches(':active'))return;
  range.value=String(pos);rangeFill(range);
  put('#pos',fmt(pos));
  const isPlaying=t?.playing&&(!t.duration||pos<t.duration),btn=$('[data-act="play"]');
  if(btn.dataset.playing!==String(!!isPlaying)){btn.dataset.playing=String(!!isPlaying);btn.innerHTML=icon(isPlaying?'pause':'play',18)}
}
function onEvent(k,v){
  if(k==='device'){
    conn.device=v;drawDevice(conn);return;
  }
  if(k==='snapshot'||k==='config'){
    if(k==='snapshot'){
      if(conn.device)api('connections').then(latest=>{Object.assign(conn,latest);drawDevice(conn)}).catch(()=>{});
      bili=v.bili;music=v.music;showConnection();showTrack();
    }
    if(k==='snapshot'||v.version>=version){
      serverConfig=v.config;version=v.version;reconcile();
    }
  }
  if(k==='snapshot')voice.reader.receive(v.messages||[],true);
  if(k==='messages')voice.reader.receive(v);
  if(k==='bili'&&bili&&(bili.mode!==v.mode||bili.room!==v.room))voice.reader.clear();
  stage.receive(k,v);output?.receive(k,v);
  if(k==='messages'||k==='snapshot')showPortraitStats();
  if(k==='bili'){bili=v;showConnection()}
  if(k==='music'){music=v;showTrack()}
}
async function pair(){
  onlineStream?.close();$('#studio').hidden=true;$('#boot').hidden=false;
  html('#boot',`<img src="./art/pugua.png" width="55" alt=""><h1>连接蒲瓜牌直播工具</h1>
    <p>在主机上打开「OBS/B站直播姬 接入指南」查看局域网配对码。自建站点请使用管理密码。</p>
    <form id="pairForm"><input aria-label="配对码或管理密码" name="pin" type="password" placeholder="配对码或管理密码" required autocomplete="current-password"><button class="btn primary full" type="submit">进入控制台</button></form><a class="gate-home" href="https://cal.pugua.net/">← 返回首页</a>`);
  $('#pairForm').onsubmit=async e=>{
    e.preventDefault();
    try{await api('pair',{pin:e.target.elements.pin.value});location.reload()}catch(err){report(err)}
  };
}
// Finish debounced edits before an ordinary same-tab return. Keep native new-tab shortcuts.
async function returnHome(e){
  if(e.ctrlKey||e.shiftKey||e.metaKey||e.altKey||e.button!==0)return;
  if(!sending&&!Object.keys(pending).length&&(!draft||conn.canSave))return;
  e.preventDefault();
  const home=e.currentTarget.href;
  const go=()=>location.assign(home);
  const done=async()=>{
    await sync();
    if(!tries&&Object.keys(pending).length)await sync();
  };
  let timer;
  await Promise.race([done(),new Promise(resolve=>{timer=setTimeout(resolve,2500)})]);
  clearTimeout(timer);
  if(sending||Object.keys(pending).length||draft&&!conn.canSave){
    return confirmAction('仍有未保存的更改','离开后可能丢失刚才的设置或素材。可以取消返回，在「…」中导出 JSON 备份。','仍然返回',go);
  }
  go();
}
async function boot(){
  try{
    if(browserMode)draft=await createDraft();
    const init=await api('state?role=editor');
    conn=await api('connections');
    c=serverConfig=normalize(init.config);edits.reset(c);version=init.version;music=init.music;bili=init.bili;
    if(bili.mode!=='idle')biliMode=bili.mode;
    if(music.mode!=='manual')platform=music.mode;
    if(conn.draft)musicSub='manual';
    else if(!conn.publicMode&&(!conn.local||!init.desktop))musicSub='search';
    $('#boot').hidden=true;$('#studio').hidden=false;
    const language=globalThis.CALanguage;
    if(language&&!language.preferred)language.set(c.language,false);
    html('#studio',shell(conn));drawDevice(conn);language?.buttons();applyDensity();
    lastSnap=JSON.stringify(c);
    const partFields=$('#partFields');
    if(partFields&&globalThis.MutationObserver)new MutationObserver(()=>{if(inspectorUi.query)filterInspector()}).observe(partFields,{childList:true,subtree:true});
    document.addEventListener('pugua:fields',()=>filterInspector());
    $('.toolbox-back')?.addEventListener('click',returnHome);
    html('[data-act="theme"]',icon(isDark()?'sun':'moon',19));
    stage=new Stage($('#stage'));
    designer=createLayoutEditor(stage,()=>c,setConfig,()=>{
      if(tab==='design'&&designSub==='parts')return false;
      const old=tab!=='design'?marker($('nav [aria-current="page"]'),'::after'):null;
      if(['#danmu','#music','#media'].includes(location.hash))try{history.replaceState(null,'','#design')}catch{}
      tab='design';designSub='parts';paint();drawControls(true);
      if(old)glide(old,$('nav [aria-current="page"]'),'::after');
      return true;
    },showGameMeasures,spectrum.refresh,{dialog,report,getKind:()=>alertKind,getRank:()=>trialRank});
    voice.reader.receive(init.messages||[],true);
    stage.receive('snapshot',init);
    applyPreviewPause();
    paint(true);
    if(language){
      const syncLanguage=()=>setConfig({language:language.current},{history:false,render:false});
      document.addEventListener('ca-language',syncLanguage);
      syncLanguage();
    }
    const onConnection=on=>{
      const rejoining=on&&!connected;
      connected=on;if(!on)voice.reader.clear();status();if(rejoining&&Object.keys(pending).length)sync();
      if(!on)setTimeout(async()=>{
        if(connected||onlineStream.readyState===2&&$('#studio').hidden)return;
        try{conn=await api('connections');if(onlineStream.readyState===2)location.reload()}catch(e){if(e.status===401)pair()}
      },2500);
    };
    onlineStream=draft?draft.listen(onEvent,onConnection):listen('editor',onEvent,onConnection);
    if(conn.missing)toast('有 '+conn.missing+' 张图片已被浏览器清除，请重新上传或导入备份。',true);
    else if(draft&&!conn.canSave)toast('当前浏览器无法保存草稿，离开前请先导出 JSON。',true);
    setInterval(()=>{if(!document.hidden)renderProgress()},300);
    document.addEventListener('visibilitychange',()=>{
      stage?.suspend(previewPaused||document.hidden);
      if(!document.hidden)renderProgress();
    });
    function routeToTab(){
      const target=location.hash.slice(1);
      if(target==='update'&&draft)browserGuide(true);
      else if(target==='obs')guide().catch(report);
      else if(target==='shortcuts')openKeys(dialog);
      else if(['design','music','danmu','media'].includes(target))navigate(target);
    }
    routeToTab();window.addEventListener('hashchange',routeToTab);
  }catch(e){
    if(e.status===401||e.status===403){pair();return}
    html('#bootStatus',(browserMode?'编辑器启动失败，请重新加载页面。':'无法连接服务，请检查是否已启动。')+btn('reload','undo','重试','secondary full'));
    console.error(e);
  }
}



async function copy(text,success='已复制'){
  let ok=false;
  try{await navigator.clipboard.writeText(text);ok=true}catch{}
  if(!ok){
    const el=document.createElement('textarea');
    el.className='copy-fallback';el.value=text;
    (modal.open?modal:document.body).append(el);el.focus();el.select();
    try{ok=document.execCommand('copy')}catch{}
    el.remove();
  }
  if(ok){
    if(modal.open&&$('#relayCopied')){put('#relayCopied',success);$('#relayCopied').hidden=false;return}
    if(modal.open){put('#dialogError',success);$('#dialogError').classList.add('ok');$('#dialogError').hidden=false}
    else toast(success);
  }else{
    dialog('复制内容',`<textarea id="manualCopy" readonly>${esc(text)}</textarea><p>浏览器未授权自动复制，请选择文字后复制。</p>`);
    $('#manualCopy').select();
  }
}
function params(label,r){
 return `<div class="reading"><span>${esc(label)}</span><b>${r.w} × ${r.h}</b><span> X ${r.x}　 Y ${r.y}</span></div>`;
}
function softwareHelp(g){
  return `<div class="source-options">
      <p><b>OBS</b><span>「来源」点 ＋，选「浏览器」。取消勾选「本地文件」，把链接粘贴到 URL。</span></p>
      <p><b>B站直播姬</b><span>在直播场景添加「网页」或「浏览器」素材，把链接粘贴到网址栏。</span></p>
    </div>
    <p>两种软件都把网页宽度填 <b>${g.w}</b>、高度填 <b>${g.h}</b>。把网页放在游戏或摄像头画面的上方。</p>`;
}
function guideStep(index,title,content){
  return `<section class="guide-step"><div class="step-number">${index}</div><div><h3>${title}</h3>${content}</div></section>`;
}
let bundleJob=null;
function showBundleProgress(){
  const button=$('#modal [data-act=bundle]'),box=$('#carryDraft');
  if(!button||!box)return;
  button.disabled=box.disabled=!!bundleJob;
  if(bundleJob)box.checked=bundleJob.include;
  const label=bundleJob?.label||'下载本地版';
  button.querySelector('span').textContent=label;
  button.setAttribute('aria-label',label);
  button.setAttribute('aria-busy',String(!!bundleJob));
}
function consoleOptions(){
  if(!conn?.portable)return '';
  return `<details class="guide-extra"><summary>如何重新打开控制台或结束直播？</summary>
      <p>关闭浏览器后服务会继续运行，音频频谱和弹幕朗读会停止。用鼠标左键单击任务栏右下角的蒲瓜图标即可重新打开控制台。右击图标可选择「退出直播工具并停止服务」，也可设置开机启动、检查更新或允许局域网配对。</p></details>`;
}
const outputModes=[
  ['full','完整画面','monitor',null],['foreground','隐藏背景','eyeOff',['foreground']],
  ['rolling','全屏弹幕','fly',['rolling']],['chat','弹幕列表','chat',['chat']],['cards','互动卡片','gift',['cards']],
  ['ranking','排行榜','gift',['ranking']],['music','音乐与歌词','note',['music','songtitle','lyrics','vinyl','spectrum']],
  ['songtitle','当前播放的歌名','note',['songtitle']],['time','时钟与计时','timer',['clock','timer','countdown','pomodoro']],
  ['custom','自选组件','layers',[]]
];
function outputSelected(){
  const preset=outputModes.find(([key])=>key===modal.dataset.output);
  if(preset?.[0]==='custom')return all('#outputChecks input:checked').map(el=>el.value);
  const ids=preset?.[3];
  if(!ids)return null;
  return [...new Set([...ids.filter(key=>!['ranking','vinyl','spectrum','pomodoro'].includes(key)),
    ...Object.keys(c.layers).filter(id=>ids.includes(layerKind(c,id))&&!outputFamilies.includes(layerKind(c,id)))])];
}
function refreshOutput(key){
  modal.dataset.output=key;
  for(const b of all('.output-mode'))b.setAttribute('aria-pressed',String(b.dataset.tab===key));
  $('#outputChecks').hidden=key!=='custom';
  const ids=outputSelected();
  const ok=ids===null||ids?.length;
  for(const b of all('[data-act="viewPart"],[data-act="copyPart"]'))b.disabled=!ok;
  const active=layerStack(c).filter(id=>!isHidden(c,id)&&includesOutput(c,ids,id));
  const note=$('#partNote');
  note.classList.toggle('inactive',key!=='foreground'&&!!ids&&!active.length);
  note.textContent=!ok?'勾选一个或多个组件来组合画面。':!ids?'沿用原来的链接，显示当前场景的完整画面。':
    key==='foreground'?'透明底图，输出当前场景中所有可见的组件。新增组件和切换场景后，链接仍然有效。':
    !active.length?'当前场景没有启用所选组件。链接可提前使用，启用前画面为透明。':
    '透明背景 · '+active.map(id=>layerName(c,id)).join('、')+(active.some(id=>['rolling','cards'].includes(layerKind(c,id)))?'。等待新消息时此区域为空。':'');
  $('#dialogError').hidden=true;
}
function outputDialog(mode='full',owner=''){
  const {w,h}=geometry(c);
  const custom=layerStack(c,true);
  dialog('分离输出',`<div class="part-header"><b>${esc(sceneName(c))}</b><span class="mono">${w} × ${h}</span></div>
    <div class="output-modes">${outputModes.map(([id,name,glyph])=>`<button class="output-mode" type="button" data-act="outputMode" data-tab="${id}">${icon(glyph,20)}<span>${name}</span></button>`).join('')}</div>
    <div id="outputChecks" hidden>${custom.map(id=>`<label><input type="checkbox" value="${id}"><span>${esc(layerName(c,id))}${isHidden(c,id)?' · 已隐藏':widgetOn(c,id)?'':' · 未添加'}</span></label>`).join('')}</div>
    <p id="partNote" role="status"></p>
    ${!draft&&conn.lanUrl?'<label class="checkline"><input type="checkbox" id="partLan">用于同一局域网的另一台电脑</label>':''}
    <div class="part-actions">${btn('viewPart','pop',draft?'预览所选画面':'预览','secondary')}
    ${draft?btn('obs','download','下载本地版','primary'):btn('copyPart','copy','复制所选链接','primary')}</div>
    ${tip(draft?'网页版只预览，不提供直播链接。可到「弹幕连接」发送测试弹幕。试播提醒只在编辑器显示。':'复制后，在 OBS 或 B站直播姬里为每个链接添加一个网页来源。宽高都用上面的尺寸，位置设为左上角。链接请勿公开。')}
    <p class="note">分类按钮会选中现有的同类图层。只想输出其中一份？点「自选组件」勾选对应编号。切换场景后按类型和编号匹配，请避免在多个来源里重复勾选同一层。</p>
    ${btn('obs','help','查看 OBS/B站直播姬 接入指南','linklike')}`,'wide output-dialog');
  if(owner&&custom.includes(owner)&&custom.some(id=>id!==owner&&layerKind(c,id)===mode&&widgetOn(c,id))){
    for(const el of all('#outputChecks input'))el.checked=el.value===owner;
    return refreshOutput('custom');
  }
  refreshOutput(outputModes.some(v=>v[0]===mode)?mode:'full');
}
function chooseSceneLayout(){
  dialog('复制其他场景的布局',`<p>选择要复制到「${esc(sceneName(c))}」的布局。只替换组件、位置、大小和顺序，保留标题与背景。</p>
   <div class="scene-picks">${c.sceneBook.filter(e=>e.id!==c.currentScene).map(e=>
     btn('applyScene',e.id==='game'?'game':e.id==='sing'?'note':e.id==='chat'?'chat':'layers',e.name+' · '+layerStack(e.config).length+' 个组件','secondary full','从'+e.name+'复制',`data-tab="${e.id}"`)
   ).join('')}</div>`);
}
function manageScenes(){
  const custom=customScenes(c);
  const thumb=entry=>{
    const cfg=entry.config||sceneById(c,entry.id),g=geometry(cfg),ids=layerStack(cfg).filter(id=>!isHidden(cfg,id)).slice(0,14);
    const blocks=ids.map(id=>{
      const r=widgetRect(cfg,id,g);if(!r)return '';
      const x=Math.max(0,Math.min(100,r.x/g.w*100)),y=Math.max(0,Math.min(100,r.y/g.h*100));
      const w=Math.max(2,Math.min(100-x,r.w/g.w*100)),h=Math.max(2,Math.min(100-y,r.h/g.h*100));
      return `<i style="left:${x.toFixed(1)}%;top:${y.toFixed(1)}%;width:${w.toFixed(1)}%;height:${h.toFixed(1)}%"></i>`;
    }).join('');
    return `<span class="scene-mini"><em style="aspect-ratio:${g.w}/${g.h}">${blocks}</em></span>`;
  };
  const rows=custom.map((entry,index)=>{
    const {id,name}=entry,cfg=entry.config||sceneById(c,id),g=geometry(cfg),attr=`data-item="${id}"`;
    return `<div class="saved-scene scene-row${id===c.currentScene?' is-current':''}">
      <button type="button" class="scene-thumb-btn" data-act="chooseScene" ${attr} title="切换到 ${esc(name)}" aria-pressed="${id===c.currentScene}">${thumb(entry)}</button>
      <div class="scene-row-main"><button type="button" class="scene-row-name" data-act="chooseScene" ${attr} translate="no">${esc(name)}${id===c.currentScene?' <small>当前</small>':''}</button>
        <small>${g.w} × ${g.h} · ${layerStack(cfg).length} 个图层</small></div>
      <div class="scene-row-actions">
        ${tool('moveSceneUp','v','向上移动','data-step="-1" '+attr+(index===0?' disabled':''))}
        ${tool('moveSceneDown','v','向下移动','data-step="1" '+attr+(index===custom.length-1?' disabled':''))}
        ${tool('duplicateScene','copy','复制场景',attr)}
        ${tool('renameScene','pen','重命名',attr)}
        ${tool('exportScene','download','导出场景',attr)}
        ${tool('removeScene','trash','删除场景',attr)}
      </div></div>`;
  });
  const legacy=Object.keys(c.sceneLayouts).filter(k=>k!=='game'&&k!==c.scene);
  dialog('自定义场景',`<div class="part-header"><b><span>已保存</span> ${rows.length} / ${maxCustomScenes}</b>
      ${btn('export','download','备份全部场景','linklike')}</div>
    <div class="dialog-actions">${btn('saveScene','plus','新建场景','primary')}${btn('importScene','upload','导入场景','secondary')}</div>
    <p class="note">切换前会自动保存。按 1 切换游戏，2 切换唱歌，0 切换聊天。按 3 至 9 切换前七个自定义场景。可用箭头调整场景顺序。</p>
    <div class="scene-picks">${rows.join('')||'<p class="note">还没有自定义场景。将当前画面另存一份，或导入已有的场景文件。</p>'}</div>
    <p class="note">可从场景 JSON、全量备份或独立 HTML 导入一份画面。导入会新建场景，不会覆盖已有场景。</p>
    <p class="note">要恢复全部场景，请在「配置管理」中导入完整备份。</p>
    ${legacy.length?`<details><summary>找回旧版布局</summary><div class="scene-picks">${legacy.map(id=>btn('legacyScene',scenes[id].icon,scenes[id].name,'secondary',scenes[id].name,`data-tab="${id}"`)).join('')}</div></details>`:''}`);
}
let sceneRequest=null;
function editSceneName(id='',incoming=null){
  const rename=!!id,entry=c.sceneBook.find(e=>e.id===id);
  if(!rename&&customScenes(c).length>=maxCustomScenes){
    manageScenes();throw Error('已保存 24 个自定义场景，请先导出并移除不用的场景。');
  }
  const value=entry?.name||suggestName(c,incoming?.name||(c.language==='en'?'Custom':'自定义'));
  sceneRequest={id,incoming,source:c.currentScene};
  dialog(rename?'重命名场景':incoming?'导入为自定义场景':'新建自定义场景',
    `<label class="field">场景名称<input id="sceneName" maxlength="32" type="text" value="${esc(value)}" autocomplete="off"></label>
     ${rename||incoming?'':`<label class="field"><span>从哪里开始</span><div class="select-box"><select id="sceneFrom">
       <option value="current">复制当前画面</option>${Object.entries(sceneTemplates).map(([key,label])=>`<option value="${key}">${label}</option>`).join('')}
     </select>${icon('v',16)}</div></label>`}
     <p class="note">${rename?'只修改场景名称，画面和图层保持不变。':incoming?'只导入画面和素材，原有场景与连接设置保持不变。':'新场景会单独保存。改动只影响当前场景，切换前会自动保存。'}</p>
     <div class="dialog-actions end">${btn('close','','取消','secondary')}${btn('confirmScene','check',rename?'保存名称':incoming?'导入并切换':'保存并切换','primary')}</div>`);
  $('#sceneName').focus();$('#sceneName').select();
}
modal.addEventListener('close',()=>{if(!modal.open)sceneRequest=null});
async function acceptScene(button){
  const req=sceneRequest,name=val('sceneName');
  if(!req||req.source!==c.currentScene)throw Error('场景已切换，请重新选择。');
  const from=val('sceneFrom');
  const patch=()=>req.id?renameScene(c,req.id,name):addScene(c,name,
    req.incoming?.config||(Object.hasOwn(sceneTemplates,from)?applyTemplate(c,from):c));
  button.disabled=true;
  try{
    if(req.incoming?.install){
      patch();
      await req.incoming.install(api);
      if(req!==sceneRequest||!modal.open)return;
      if(req.source!==c.currentScene)throw Error('场景已切换，请重新选择。');
    }
    const next=patch();designer.finish();setConfig(next);
    modal.close();toast(req.id?'已更新场景名称':'已切换到「'+name+'」');
  }finally{button.disabled=false}
}
function browserGuide(upgrade=false){
  const g=geometry(c);
  dialog(upgrade?'更新本地版':'从网页编辑到开播',`
    ${upgrade?'<div class="live-callout"><strong>保留原有场景</strong><p>请先退出旧版。下载后解压到新文件夹，复制旧版的整个 data 文件夹到新 exe 旁边，再双击启动。原文件夹可以保留作备份。</p></div>':''}
    <div class="edition-compare">
      <div>${icon('layout',20)}<b>网页版 · 当前</b><p>排版、换图、试发弹幕。草稿存在这个浏览器，不能直接连接直播间或桌面播放器。</p></div>
      <div>${icon('monitor',20)}<b>本地版 · 开播用</b><p>在直播电脑上运行，接收真实弹幕、同步歌词，给 OBS/B站直播姬提供实时画面。</p></div>
    </div>
    ${guideStep(1,upgrade?'下载更新包':'下载本地版（V4.3 冻结版）',`
      <div class="live-callout"><strong>网页版已冻结在 V4.3</strong><p>网页版仅保留在线排版、试弹幕与预览，后续功能更新只随本地版独立版本线发布。标准独立包从 GitHub Releases 下载；带当前场景和素材的定制包由本页基于随网页冻结的 PuguaLive-${LIVE_VERSION}.zip 在本机生成。</p></div>
      <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin:10px 0">
        <a class="btn primary full" href="${LIVE_DOWNLOAD_URL}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;flex:1 1 240px">${icon('download',17)}<span>下载标准独立包 PuguaLive-${LIVE_VERSION}.zip</span></a>
        <a class="btn linklike" href="${LIVE_RELEASES_URL}" target="_blank" rel="noopener noreferrer">查看 GitHub Releases 全部版本 ↗</a>
      </div>
      <label class="checkline" ${upgrade?'hidden':''}><input type="checkbox" id="carryDraft" ${upgrade?'':'checked'}>带上所有场景、预设和素材，生成定制 ZIP（PuguaLive-${LIVE_VERSION}-我的场景.zip），下载后请自己保管</label>
      ${btn('bundle','download','生成带当前场景的定制 ZIP','primary full')}
      <p class="note">勾选后，浏览器会把当前草稿的场景、预设和素材注入随网页冻结的 PuguaLive-${LIVE_VERSION}.zip，生成带图定制包；不勾选则下载未含个人素材的标准包。定制包只在本机生成，不会上传素材。Windows x64 免安装，另加图片、GIF 和视频。网页和本地版各自保存，之后的修改不会自动互传。</p>`)}
    ${guideStep(2,'解压，双击「蒲瓜牌直播工具.exe」',`
      <p>完整解压 ZIP，打开 <code>PuguaLive</code> 文件夹。运行环境已随包附带，无需安装 Node.js。</p>
      <p>启动后会自动用系统默认浏览器打开本地控制台。使用音频频谱或弹幕朗读时，请保持控制台打开。</p>
      <a class="quick-open" href="http://127.0.0.1:17860/" target="_blank" rel="noopener noreferrer">已启动，用浏览器打开控制台 ↗</a>`)}
    ${guideStep(3,'在本地版复制链接，粘贴到直播软件',`
      <p>点本地版右上角「复制链接」。请使用复制出的画面链接，别复制本页地址。</p>
      ${btn('outputs','layers','预览分离输出','linklike')}
      ${softwareHelp(g)}`)}
    <details class="guide-extra"><summary>怎么接收弹幕？转发扩展在哪个文件夹？</summary>
      <p>打开本地控制台，点「弹幕连接 → 房间号」，输入正在直播的 B 站房间号或链接，点「连接直播间」。看到「新弹幕」计数增加，就能在预览中核对消息。这个方式不用装扩展。</p>
      <p>想同时保留礼物等互动和网页可见的昵称，在「房间号」页连接直播间，点「开启补收并复制转发码」。单独使用「网页转发」只同步所选网页聊天区的弹幕。</p>
      <p>如果直播间有新消息却收不到，点「网页转发 → 安装步骤和转发码」。扩展在刚解压的 <code>PuguaLive/app/browser-bridge</code> 里。从「蒲瓜牌直播工具.exe」旁的 <b>app</b> 文件夹进去，选择整个 <b>browser-bridge</b> 文件夹。</p></details>
    <details class="guide-extra"><summary>关闭浏览器后怎样重新打开？</summary>
      <p>服务会留在系统托盘。左键单击右下角的蒲瓜图标即可重新打开控制台。直播结束后，右击图标选择「退出直播工具并停止服务」。</p></details>
    <details class="guide-extra"><summary>已经有本地版，怎样更新布局？</summary>
      <p>在这里导出 JSON，再到本地版「场景设置 → … → 从 JSON 恢复配置」。备份内含原始素材，请妥善保管。</p>
      ${btn('export','download','导出配置与素材','linklike')}</details>
    <details class="guide-extra"><summary>只想使用固定画面，不需要实时弹幕？</summary>
      <p>导出 HTML 后，在 OBS 添加「浏览器」，勾选「本地文件」并选择它。会保留当前图层、GIF、静音视频和计时。新弹幕、榜单数据、声音频谱和歌曲不会同步。</p>
      ${btn('standalone','download','导出独立 HTML','linklike')}</details>`,'wide start-guide');
  showBundleProgress();
}
async function guide(){
  if(draft)return browserGuide();
  conn=await api('connections');
  const g=geometry(c),games=sourceLayers('game');
  dialog('接入 OBS/B站直播姬',`
    ${guideStep(1,'复制实时画面链接',`
      <div class="inline-form url-box"><input id="obsUrl" aria-label="实时画面链接" readonly type="password" autocomplete="off" value="${esc(conn.url)}">${btn('copy','copy','复制链接','primary')}</div>
      ${btn('outputs','layers','只需要弹幕、提醒或歌词？选择分离输出','linklike')}
      <p>链接只显示画面，请勿公开。${conn.portable?'关掉控制台后画面仍会同步，弹幕朗读会停止。直播时请让直播工具留在系统托盘。':conn.publicMode?'直播时请保持服务运行。':'直播时请保留启动窗口。'}</p>`)}
    ${guideStep(2,'选择你使用的直播软件',softwareHelp(g))}
    ${guideStep(3,'对齐画面，检查预览',`
      <p>选左上角对齐。X 表示离左边的距离，Y 表示离顶部的距离，单位都是像素。</p>
      <div class="stat-cell">${params('网页',{x:0,y:0,w:g.w,h:g.h})}
      ${games.map(id=>params(layerName(c,id),widgetRect(c,id,g)||g.game)).join('')}</div>
      <p>改标题、切场景会实时更新。修改分辨率后，请同步调整直播软件里的网页宽高。</p>
      <p>${games.length?'关闭「示例画面」查看透明画布。棋盘格区域会露出下层画面。可在预览下方复制位置和大小。':'当前场景没有可见的透明画布。可在「场景编辑 → 组件」中显示或添加透明画布。'}</p>
      <div class="dialog-actions">${btn('pop','pop','预览正式画面','secondary') }<span class="note">已连接 ${conn.viewers} 个画面</span></div>`)}
    ${consoleOptions()}
    ${conn.local||conn.publicMode?`<details class="guide-extra"><summary>${conn.publicMode?'直播电脑':'连接自建服务（可选）'}</summary><p class="device-state" data-device></p>${btn('devices','link',conn.publicMode?'管理直播电脑':'连接自建服务','secondary full')}</details>`:''}
    ${conn.lan?`<details class="guide-extra lan"><summary>在同一局域网的其他设备上使用</summary>
      <div class="lan-url"><code>${esc(conn.lan)}/</code>${tool('copyLan','copy','复制控制台地址')}</div>
      ${conn.pin?`<p>其他设备首次访问的配对码　<b class="mono">${esc(conn.pin)}</b></p>`:''}
      <p>仅在可信局域网使用，重启后需重新配对。请检查网络隔离和防火墙设置。</p>
      ${btn('copyRemote','link','复制另一台电脑的直播链接','linklike')}<p>跨设备链接含只读密钥，请勿公开。</p>
    </details>`:''}`,'wide start-guide');
  drawDevice(conn);
}
function cssDialog(id=''){
  const global=!id,kind=global?'':layerKind(c,id);
  const current=global?(c.customCSS||''):(c.widgetCSS?.[id]||'');
  const limit=global?8000:2000;
  const globalChips=[
    ['.chat','.chat {\n  border-radius: 24px;\n}'],
    ['.event-card','.event-card {\n  border-width: 1px;\n}'],
    ['.now-playing','.now-playing {\n  border-radius: 20px;\n}'],
    ['.lyric-row.is-active','.lyric-row.is-active {\n  letter-spacing: 0.04em;\n}'],
    ['.rank-item','.rank-item {\n  border-radius: 12px;\n}'],
    ['.show-clock','.show-clock b {\n  letter-spacing: 0.08em;\n}'],
    ['.live-flag','.live-flag {\n  border-radius: 999px;\n}']
  ];
  const widgetChips={
    cards:[
      ['圆角卡片','.event-card {\n  border-radius: 20px;\n}'],
      ['流光扫过','@keyframes pgSheen {\n  0% { background-position: -180% 0; }\n  100% { background-position: 180% 0; }\n}\n.event-card {\n  background-image: linear-gradient(110deg, transparent 35%, rgba(255,255,255,.32) 50%, transparent 65%);\n  background-size: 200% 100%;\n  animation: pgSheen 4s linear infinite;\n}'],
      ['隐藏进度条','.ev-rail {\n  display: none;\n}'],
      ['大字昵称','.ev-user b {\n  letter-spacing: 0.04em;\n  text-shadow: 0 2px 6px rgba(12,37,76,.18);\n}']
    ],
    chat:[
      ['渐变气泡','.chat-row {\n  padding: 6px 10px;\n  border-radius: 14px;\n  background: linear-gradient(90deg, rgba(255,255,255,.78), rgba(226,240,255,.55));\n  margin-bottom: 6px;\n}'],
      ['隐藏粉丝牌','.dm-tag {\n  display: none;\n}'],
      ['发光昵称','.chat-row b {\n  text-shadow: 0 0 8px rgba(56,120,255,.35);\n}'],
      ['标题栏实线','.chat-head {\n  border-bottom: 2px solid rgba(255,255,255,.7);\n}']
    ],
    board:[
      ['渐变标题','.board-head b {\n  background: linear-gradient(90deg, #2565ea, #ff7ea9);\n  -webkit-background-clip: text;\n  color: transparent;\n}'],
      ['隐藏分割线','.board-head {\n  border-bottom: none;\n}'],
      ['内边距加宽','.board-stage {\n  padding: 28px 34px;\n}']
    ],
    ranking:[
      ['圆角行','.rank-item {\n  border-radius: 12px;\n}'],
      ['第 1 名突出','.rank-item:first-child {\n  transform: scale(1.02);\n  box-shadow: 0 4px 14px rgba(37,101,234,.18);\n}'],
      ['圆角方形头像','.rank-face {\n  border-radius: 25%;\n}']
    ],
    music:[
      ['圆角封面','.album-art {\n  border-radius: 14px;\n}'],
      ['歌名字距','.song {\n  letter-spacing: 0.04em;\n}'],
      ['胶囊进度条','.timeline > div {\n  border-radius: 99px;\n}']
    ],
    lyrics:[
      ['当前行发光','.lyric-row.is-active {\n  text-shadow: 0 0 18px rgba(255,255,255,.65);\n}'],
      ['歌词字距','.lyric-row {\n  letter-spacing: 0.04em;\n}']
    ],
    sticker:[
      ['柔和光晕','filter: drop-shadow(0 0 12px rgba(255,114,153,.45));'],
      ['边框加粗','border: 2px solid rgba(255,255,255,.9);']
    ],
    pomodoro:[
      ['进度条圆角','.focus-track {\n  border-radius: 99px;\n}'],
      ['数字字距','strong {\n  letter-spacing: 0.05em;\n}']
    ],
    clock:[['字距加宽','b {\n  letter-spacing: 0.08em;\n}']],
    timer:[['字距加宽','b {\n  letter-spacing: 0.08em;\n}']],
    liveBadge:[['字距加宽','span {\n  letter-spacing: 0.14em;\n}'],['圆点发光','i {\n  box-shadow: 0 0 10px currentColor;\n}']]
  };
  const selectors={
    cards:'.event-card 卡片 · .ev-icon 头像框 · .ev-user b 昵称 · .ev-caption 正文 · .ev-rail 进度条 · .ev-progress 进度 · .ev-badge 标签',
    chat:'.chat-head 标题栏 · .chat-row 单条弹幕 · .dm-face 头像 · .dm-tag 头衔/粉丝牌 · .dm-text 正文',
    board:'.board-stage 内容区 · .board-head 标题栏 · .board-head b 标题 · .board-body 正文 · .board-bg 背景图',
    ranking:'.rank-stage 榜单 · .rank-item 单行 · .rank-face 头像 · header 标题栏 · .rank-empty 空提示',
    music:'.album-art 封面 · .track-meta 歌名行 · .lyric 歌词 · .timeline 进度条 · .waveform 音浪',
    lyrics:'.lyric-row 歌词行 · .lyric-row.is-active 当前行',
    sticker:'.sticker-stage 容器 · .sticker-icons 图标组 · .stk-ico 单个图标 · b 文字',
    pomodoro:'.focus-line 标题行 · strong 倒计时数字 · .focus-track 进度条 · .focus-day 今日统计'
  };
  const fallbackChips=[['半透明','opacity: 0.92;'],['鲜艳度','filter: saturate(1.18);'],['描边','border: 2px solid rgba(255,255,255,.85);']];
  const chips=global?globalChips:(widgetChips[kind]||fallbackChips);
  const title=global?'自定义 CSS':'CSS 模式 · '+layerName(c,id);
  const hint=global?'直接叠加在现有样式上（只覆盖你写到的属性，不用重写整个组件；清空即恢复）。自动限定在直播画面内，已过滤 @import 和外部 url()，并随场景保存。':
    `直接叠加在现有样式上（只覆盖你写到的属性，不用重写整个组件；清空即恢复）。自动限定在「${esc(layerName(c,id))}」内，兼容直播姬（Chromium 105），请用 rgba() 而非 color-mix()。`;
  const refText=global?'常用组件类名：.chat 弹幕列表 · .event-card 互动卡片 · .layer-board 公告板 · .now-playing 歌曲卡片 · .lyric-row 歌词 · .rank-item 排行榜 · .show-clock 时钟 · .live-flag 直播状态':(selectors[kind]||'');
  dialog(title,`<div class="css-editor" data-target="${esc(id)}">
    <p class="note">${hint}</p>
    <div class="css-chips" role="group" aria-label="插入示例">${chips.map(([label,code])=>`<button type="button" class="btn secondary" data-act="insertCSSSnippet" data-code="${esc(code)}">+ ${esc(label)}</button>`).join('')}</div>
    ${refText?`<details class="css-ref"><summary>常用选择器速查</summary><p>${esc(refText)}</p></details>`:''}
    <textarea id="customCSSText" class="css-code" rows="12" maxlength="${limit}" spellcheck="false" aria-label="${esc(title)}" placeholder="${global?'/* 点击上方按钮可直接插入示例，例如：\n.chat { border-radius: 24px; }\n.event-card { border-width: 1px; }\n*/':'/* 点击上方按钮可直接插入示例，例如：\nopacity: 0.95;\nfilter: saturate(1.15);\n*/'}">${esc(current)}</textarea>
    <div class="dialog-actions end">
      ${current?btn('clearCSS','trash','清空','secondary'):''}
      ${btn('close','','取消','secondary')}
      ${btn('saveCSS','check','应用 CSS','primary')}
    </div></div>`,'wide');
  $('#customCSSText')?.focus({preventScroll:true});
}
const stylePresets=[
  {id:'ice',name:'晴空蓝',skin:'ice',accent:''},
  {id:'night',name:'星夜蓝',skin:'night',accent:''},
  {id:'mint',name:'薄荷绿',skin:'mint',accent:''},
  {id:'rose',name:'樱花粉',skin:'rose',accent:''},
  {id:'neon',name:'暗夜霓虹',skin:'night',accent:'#7df9ff'},
  {id:'mono',name:'极简黑白',skin:'ice',accent:'#2d3440'}
];
function preflightDialog(){
  const hidden=layerStack(c).filter(id=>isHidden(c,id)),locked=layerStack(c).filter(id=>isLocked(c,id));
  const media=mediaRefs(c),missingMedia=draft?Math.max(0,conn?.missing||0):(globalThis.__puguaResources&&media.some(id=>!globalThis.__puguaResources['/media/'+id])?media.filter(id=>!globalThis.__puguaResources['/media/'+id]).length:0);
  const checks=[];
  checks.push({
    state:draft?(conn?.canSave===false?'warn':'ok'):connected?'ok':'warn',
    title:draft?'草稿保存状态':'配置同步状态',
    detail:draft?(conn?.canSave===false?'有素材或配置未能完整保存到此浏览器，开播前请导出备份或下载本地版。':'当前草稿已保存在此浏览器。'):connected?'控制台与输出页已同步。':'与直播电脑的连接已断开，正在重试。',
    act:draft?'export':'more',label:draft?'导出备份':'打开配置管理'
  });
  checks.push({
    state:bili.state==='online'||bili.state==='waiting'?'ok':bili.mode==='idle'?'info':'warn',
    title:'弹幕与互动连接',
    detail:bili.mode==='idle'?'尚未连接直播间，观众弹幕和礼物不会进入画面。':bili.state==='online'?'已连接直播间'+(bili.room?' · 房间 '+bili.room:'')+(bili.note?' · '+bili.note:''):(bili.note||'连接中或连接异常，请检查房间号和弹幕来源。'),
    tab:'danmu',label:'查看弹幕连接'
  });
  checks.push({
    state:missingMedia?'warn':'ok',title:'图片 / 视频素材',
    detail:missingMedia?`有 ${missingMedia} 个媒体引用在当前环境缺失，对应图层可能无法显示。`:(media.length?`共 ${media.length} 个媒体引用，未发现缺失。`:'当前配置未引用自定义图片或视频。'),
    tab:media.length?'media':undefined,label:media.length?'打开素材管理':undefined
  });
  checks.push({
    state:hidden.length?'warn':'ok',title:'隐藏图层',
    detail:hidden.length?`有 ${hidden.length} 个图层处于隐藏状态：${hidden.slice(0,4).map(id=>layerName(c,id)).join('、')}${hidden.length>4?' 等':''}。如果是有意保留可忽略。`:'所有当前场景图层都处于显示状态。',
    item:hidden[0],label:hidden.length?'定位隐藏图层':undefined
  });
  checks.push({
    state:'info',title:'当前场景信息',
    detail:`${sceneName(c)} · ${geometry(c).w} × ${geometry(c).h} · ${layerStack(c).length} 个图层${locked.length?'，其中 '+locked.length+' 个已锁定':''}${customScenes(c).length?'；共保存 '+customScenes(c).length+' 个自定义场景':''}。`
  });
  const fontOk=!globalThis.document?.fonts||document.fonts.status==='loaded';
  checks.push({state:fontOk?'ok':'info',title:'字体加载',detail:fontOk?'网页字体已就绪。':'字体仍在加载，建议等加载完成后再开播。'});
  const rows=checks.map(x=>`<div class="preflight-row is-${x.state}">
    <span class="preflight-dot" aria-hidden="true"></span>
    <div><b>${esc(x.title)}</b><p>${esc(x.detail)}</p></div>
    ${x.act?btn(x.act,'right',x.label||'处理','linklike','',`data-tab="${x.tab||''}"`):x.tab?btn('preflightJump','right',x.label,'linklike','',`data-tab="${x.tab}"`):x.item?btn('preflightJump','right',x.label,'linklike','',`data-item="${x.item}" data-tab="design"`):''}
  </div>`).join('');
  const bad=checks.filter(x=>x.state==='warn').length;
  dialog('开播前检查',`<div class="part-header"><b>${bad?bad+' 项需要留意':'检查通过'}</b><span class="mono">${checks.length} 项</span></div>
    <div class="preflight-list">${rows}</div>
    <p class="note">检查在本机完成，不会上传配置或素材。</p>
    <div class="dialog-actions end">${btn('close','','关闭','secondary')}${btn('openSnapshots','logbook','本地快照','secondary')}</div>`);
}
const snapKey='pugua.live.snapshots';let snapshotTimer=0,lastSnap='';
function readSnapshots(){try{const v=JSON.parse(localStorage.getItem(snapKey)||'[]');return Array.isArray(v)?v:[]}catch{return []}}
function saveSnapshot(force=false,label='自动快照'){
  const encoded=JSON.stringify(c);if(!force&&encoded===lastSnap)return;
  const list=readSnapshots(),now=Date.now();
  if(!force&&list[0]&&now-list[0].ts<20000)return;
  list.unshift({ts:now,label,data:encoded});
  try{localStorage.setItem(snapKey,JSON.stringify(list.slice(0,8)));lastSnap=encoded}catch{}
}
function scheduleSnapshot(){
  clearTimeout(snapshotTimer);
  snapshotTimer=setTimeout(()=>saveSnapshot(false),1400);
}
function snapshotsDialog(){
  const list=readSnapshots(),time=ts=>{const d=new Date(ts);return d.toLocaleString([], {month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'})};
  const rows=list.map((s,i)=>`<div class="saved-scene"><div><b>${esc(s.label||'快照')}</b><small>${time(s.ts)} · ${(s.data.length/1024).toFixed(1)} KB</small></div>
    ${btn('restoreSnapshot','undo','恢复','secondary','恢复此快照','data-i="'+i+'"')}</div>`).join('');
  dialog('本地快照',`<p class="note">每次改动后会在这台设备上自动保留最近 8 个版本，可随时恢复；恢复后仍可用 Ctrl + Z 撤销。</p>
    <div class="dialog-actions">${btn('saveSnapshotNow','plus','立即保存快照','primary')}</div>
    <div class="scene-picks">${rows||'<p class="note">还没有本地快照，先修改一次配置或点上方按钮立即保存。</p>'}</div>`);
}
let burstTimer=0,burstCount=0;
function stopBurst(){
  clearTimeout(burstTimer);burstTimer=0;
  if(burstCount){toast('已停止测试队列');burstCount=0}
}
async function runBurst(){
  stopBurst();
  const samples=[['薄荷汽水','晚上好！这个画面好清爽'],['小葵','新歌单好听，求歌名'],['路过的猫','主播今天状态不错呀'],['泡芙','哈哈哈哈这个弹幕卡片好可爱'],['星星糖','关注了，下次还来']];
  burstCount=0;
  const sendNext=async()=>{
    if(burstCount>=samples.length){burstCount=0;toast('测试弹幕队列已发送完 5 条');return}
    const [user,text]=samples[burstCount++];
    try{await api('chat/send',{text,user})}catch{}
    burstTimer=setTimeout(sendNext,1200);
  };
  sendNext();
  toast('正在按 1.2 秒间隔发送 5 条测试弹幕');
}
function applyDensity(){
  let value='comfortable';try{value=localStorage.getItem('pugua.live.density')||'comfortable'}catch{}
  document.documentElement.dataset.density=value;
}
function configDialog(){
  dialog('配置管理',`<div class="dialog-menu">
    ${draft?btn('obs','download','下载本地版或生成定制 ZIP','secondary full'):''}
    ${btn('preflight','check','开播前检查','secondary full')}
    ${btn('openSnapshots','logbook','本地快照与恢复','secondary full')}
    ${btn('toggleDensity','monitor',document.documentElement.dataset.density==='compact'?'界面密度：紧凑（点击切换舒适）':'界面密度：舒适（点击切换紧凑）','secondary full')}
    ${btn('outputs','layers',draft?'预览分离输出':'分离输出','secondary full')}
    ${btn('shortcuts','keymap','快捷键与手势','secondary full')}
    ${btn('export','download','导出配置与自定义素材','secondary full')}
    ${btn('import','upload','从 JSON 恢复配置','secondary full')}
    ${btn('standalone','monitor','导出当前场景为独立 HTML','secondary full')}
    ${conn.local||conn.publicMode?btn('devices','link',conn.publicMode?'管理直播电脑':'连接自建服务','secondary full'):''}
    ${btn('reset','undo','恢复默认布局和组件','secondary full')}
  </div>${tip('JSON 备份可重新导入。独立 HTML 可重新导入为自定义场景，也可用作 OBS 本地文件，保留当前场景、计时、图片、GIF 和静音视频，不接收实时弹幕、榜单数据、频谱、播放器和控制台更新。两种文件都不保存密钥或聊天记录。')}`);
}
function confirmAction(title,detail,label,fn){
  finishDialog=fn;
  dialog(title,`<p>${esc(detail)}</p><div class="dialog-actions end">${btn('close','','取消','secondary') }${btn('accept','check',label,'primary')}</div>`);
}
function relayDialog(start=false,forRoom=''){
  if(!conn.relay)return toast('请在直播电脑的本地版打开这个教程',true);
  const tabs=`<div class="relay-tabs" data-supplement-room="${esc(forRoom)}" role="group" aria-label="网页转发步骤">
    ${btn('relayInstall','','安装扩展','','安装扩展','aria-pressed="'+!start+'"')}
    ${btn('relayStart','','复制转发码与开播','','复制转发码与开播','aria-pressed="'+start+'"')}
  </div>`;
  const install=`
    ${guideStep(1,'找到解压后的本地版',`
      <p>在「下载」里找到 <b>${appZipBase}.zip</b> 或 <b>${appZipBase}-我的场景.zip</b>。右击压缩包，选「全部解压缩」，再点「提取」。已解压可以直接打开原来的文件夹。</p>
      <p>打开 <b>PuguaLive</b>，直到看到「蒲瓜牌直播工具.exe」。它旁边的 <b>app</b> 文件夹里就有 <b>browser-bridge</b>。</p>
      <div class="relay-tree" aria-label="解压后的 PuguaLive 文件夹，打开 app 后选择 browser-bridge">
        <div class="folder">PuguaLive</div>
        <div class="child program">蒲瓜牌直播工具.exe</div>
        <div class="child folder">app</div>
        <div class="child folder selected">browser-bridge <strong>选这个文件夹</strong></div>
      </div>`)}
    ${guideStep(2,'打开看直播用的浏览器',`
      <p>按下面对应的「复制地址」。在浏览器按 <kbd>Ctrl + T</kbd> 新开标签页，点顶部地址栏，按 <kbd>Ctrl + V</kbd> 粘贴后按回车。</p>
      <div class="relay-browsers">
        <div><b>Edge</b><code>edge://extensions/</code>${btn('copyEdge','copy','复制地址','linklike','复制 Edge 扩展管理地址')}</div>
        <div><b>Chrome</b><code>chrome://extensions/</code>${btn('copyChrome','copy','复制地址','linklike','复制 Chrome 扩展管理地址')}</div>
      </div>
      <p>用 <b>Edge</b>，打开「开发人员模式」，点「加载解压缩的扩展」。<br>用 <b>Chrome</b>，打开「开发者模式」，点「加载已解压的扩展程序」。</p>
      <figure class="relay-shot single"><img src="${mediaURL('/art/relay-devmode.png')}" alt="Edge 扩展管理页左下角的开发人员模式开关已开启" loading="lazy"><figcaption>Edge 示例：打开左下角的「开发人员模式」开关</figcaption></figure>`)}
    ${guideStep(3,'选择 browser-bridge 文件夹',`
      <p>在弹出的窗口里，回到第 1 步找到的 <b>PuguaLive</b> 文件夹。双击 <b>app</b>，单击选中 <b>browser-bridge</b>，点右下角「选择文件夹」。</p>
      <p>如果提示找不到清单文件，请核对路径 <code>PuguaLive/app/browser-bridge</code>。在文件资源管理器中打开它，应能看到 <code>manifest.json</code>。浏览器要选整个文件夹。</p>
      <p class="relay-done">看到「蒲瓜 · B 站弹幕转发」1.3.4 且开关已打开，就装好了。刷新已打开的直播间，保留这个文件夹。</p>
      <p class="note">已经装过旧版，请先停用旧扩展，再加载新版解压目录里的文件夹。</p>`)}
    ${forRoom===null?btn('returnRoom','','已装好，返回房间号','primary full'):btn('relayStart','','已装好，去复制转发码','primary full')}`;
  if(forRoom===null)return dialog('安装网页补收扩展',install,'wide start-guide relay-guide');
  const forward=`
    ${guideStep(1,'在本地版开启接收',`
      ${forRoom?`<p>保留当前连接，只补收同一房间的弹幕。请用浏览器打开房间 <b>${esc(forRoom)}</b>，确认聊天区有新消息。想显示全名，可先在网页上登录 B 站。</p>`:
        '<p>保持「蒲瓜牌直播工具.exe」运行。在「弹幕连接 → 网页转发」里，房间号可以留空。点下方按钮，等待复制成功的提示。</p>'}
      <div class="inline-form url-box"><input readonly type="password" autocomplete="off" aria-label="转发码" value="${esc(conn.port+':'+conn.relay)}">${btn('relayCopy','copy',forRoom?'开启补收并复制转发码':bili.mode==='relay'?'复制转发码':'接收并复制转发码','primary')}</div>
      <p id="relayCopied" role="status" hidden></p>
      <p class="note">转发码只粘贴到下方的蒲瓜扩展。不要发到直播间，也不要给其他人。</p>`)}
    ${guideStep(2,'在直播间打开蒲瓜扩展',`
      <p>在安装扩展的浏览器里打开 B 站直播间，确认右侧聊天列表能看到弹幕。点地址栏旁的拼图图标，在扩展列表中点「蒲瓜 · B 站弹幕转发」。</p>
      <p>如果你在控制台标签页里打开了扩展，点「选择直播间」，按提示允许访问 B 站直播页，再从列表选中正确的房间号。</p>
      <div class="relay-shots">
        <figure class="relay-shot"><img src="${mediaURL('/art/relay-puzzle.png')}" alt="点击 Edge 地址栏旁的拼图形状扩展图标" loading="lazy"><figcaption>1. 点地址栏旁的拼图图标</figcaption></figure>
        <figure class="relay-shot"><img src="${mediaURL('/art/relay-menu.png')}" alt="在扩展列表中点击蒲瓜 · B 站弹幕转发" loading="lazy"><figcaption>2. 点「蒲瓜 · B 站弹幕转发」</figcaption></figure>
      </div>`)}
    ${guideStep(3,'粘贴转发码，检查直播画面',`
      <p>点扩展里的「本机转发码」输入框，按 <kbd>Ctrl + V</kbd>。第一次试用可以勾选「同时转发当前列表里最近的 10 条弹幕」，再点「转发此房间」。</p>
      <p class="relay-done">在直播间看到一条新消息后，回到本地版。确认「新弹幕」计数增加，预览中的「直播弹幕」显示同一条消息。</p>
      ${forRoom?'<p>网页补收仅统计额外收到的新弹幕。两边已收到同一条时，即使补上了昵称或表情图，计数也不会增加。</p>':''}
      <p>只有「历史」增加，说明导入了旧消息。请保持直播间和本地版开启。刷新或更换房间后，重新点「转发此房间」。</p>`)}
    <details class="guide-extra"><summary>找不到直播间或一直是 0 条？</summary>
      ${forRoom?'<p>如果正在补收，请核对网页与控制台是否为同一直播间。未连接时先回到「房间号」重新连接。</p>':
        '<p>检查直播间和扩展是否在同一浏览器的同一用户窗口里。展开聊天列表，必要时在 B 站网页登录。若填了限定房间号，先清空，再复制新转发码并重试。</p>'}
      <p>计数增加但画面里没有弹幕时，请在「场景编辑 → 组件」检查弹幕图层是否已添加、眼睛图标是否开启，再检查过滤关键词。</p>
    </details>
    <p class="note">${forRoom?'补收只统计新增的弹幕。点「停止补收」可以保留房间号连接。':'结束时，在扩展点「停止转发」，回到本地版点「断开」。扩展只转发所选直播间的消息及聊天列表中可见的身份信息。'}</p>`;
  dialog(forRoom?'网页补收':'网页转发',tabs+(start?forward:install),'wide start-guide relay-guide');
  $('.relay-guide .dialog-body').scrollTop=0;
  $('.relay-tabs [aria-pressed=true]').focus({preventScroll:true});
}
async function searchSongs(){
  const id=++searchId, q=val('query');
  if(!q)throw Error('请输入歌名或歌手');
  html('#results','<p class="note">正在搜索…</p>');
  try{
    const list=(await api('music/search',{source:platform==='qq'?'qq':'netease',query:q})).list;
    if(id!==searchId||!$('#results'))return;
    songs=list;
    html('#results',list.length?list.map((t,i)=>`<button class="song-choice" data-act="loadSong" data-i="${i}">
        <div translate="no"><b>${esc(t.title)}</b><span>${esc(t.artist)} · ${esc(t.album)}</span></div><small>${fmt(t.duration)}</small>${icon('plus',16)}
      </button>`).join(''):'<p class="note">没有匹配的歌曲，请换一个关键词。</p>');
  }catch(e){html('#results','');throw e}
}
async function loadSong(idx){
  const t=songs[idx];if(!t)return;
  const serial=++searchId;
  html('#results','<p class="note">正在读取封面和歌词…</p>');
  let details={};
  try{details=await api('music/lyrics',t)}catch{}
  if(serial!==searchId||!$('#results'))return;
  await api('music/manual',{...t,...details,position:0,playing:false});
  importedLyrics='';html('#results','');
  toast(details.lyrics?'歌词已载入，点击播放键开始计时':'已载入歌曲，暂无歌词，可导入 LRC');
}
function editLyrics(value,owner=music.track?.playId??null){
  lyricsOwner=owner;
  dialog('同步歌词',`<p class="note">使用 LRC 时间标签，如 [00:12.35] 海风吹过车窗。支持多个时间标签和毫秒偏移。</p>
    <textarea id="lyricsEditor" rows="12" maxlength="60000" aria-label="LRC 歌词" spellcheck="false">${esc(value)}</textarea>
    <div class="dialog-actions"><small id="lyricCount">识别到 ${parseLrc(value).length} 行</small>${btn('saveLyrics','check','保存歌词','primary')}</div>`);
}
async function applyLyrics(value){
  if(value&&!parseLrc(value).length)throw Error('未找到时间标签，请检查 LRC 格式');
  const target=lyricsOwner;
  checkLyricsTarget(music.track,target);
  if(target!==null)await api('music/control',{action:'lyrics',value,expectedTrack:target});
  else importedLyrics=value;
  modal.close();toast(target!==null?'歌词已更新':'歌词已暂存，手动计时时生效');
}
let pendingPlate,pendingChime,pendingBoardBg='';
const plateTools={
  get:()=>c,edit:editOwner,save:file=>upload(file,api),
  choose:target=>{pendingPlate=target;selectFile('selectPlate')}
};
async function uploadFiles(id,files){
  if(id==='selectAudio'){
    const target=pendingChime;pendingChime=null;
    if(!target||!files[0])return;
    if(draft)throw Error('自定义提示音上传仅在本地版可用。');
    if(files[0].size>2*1024*1024)throw Error('音频文件不能超过 2 MB。');
    const res=await api('upload-audio',files[0],true);
    const options=instanceConfig(c,target.owner).cardOptions;
    editOwner(target.owner,{cardOptions:{...options,[target.kind]:{...options[target.kind],sound:'custom',chimeFile:res.id}}});
    toast('已上传自定义提示音');return;
  }
  if(id==='selectPlate'){
    const target=pendingPlate;pendingPlate=null;
    return addPlateFiles(target,files,plateTools);
  }
  if(!files.length)return;
  if(id==='selectLrc'){
    const target=importOwner;
    editLyrics(await decodeFile(files[0]),target);
  }
  else if(id==='selectPreset')return editSceneName('',await importScene(files[0]));
  else if(id==='selectConfig')return restore(files[0],api,confirmAction,project=>{designer.finish();setConfig({...project,language:c.language})});
  else if(id==='selectVideo'||id==='selectGif'){
    const kind=id==='selectVideo'?'video':'gif',existing=replaceLayer,scene=c.currentScene;
    replaceLayer='';
    const data=await uploadClip(files[0],kind,api);
    if(scene!==c.currentScene||existing&&c.layers[existing]?.kind!==kind)throw Error('场景已切换或原图层已移除，请重新选择文件。');
    if(existing)designer.update(existing,{...data,epoch:stage.now(),playing:true,offset:0});
    else designer.add(kind,{...data,epoch:stage.now()});
  }else if(id==='selectLayer'){
    const existing=replaceLayer,boardTarget=pendingBoardBg;replaceLayer='';pendingBoardBg='';
    let aspect=1;
    const file=await upload(files[0],api,(w,h)=>{aspect=w/h});
    if(boardTarget){
      if(c.layers[boardTarget]?.kind!=='board')throw Error('公告板已移除，请重新选择。');
      designer.update(boardTarget,{file,builtin:''});
      toast('已更新公告板背景');
    }else if(existing)designer.update(existing,{file,aspect});
    else designer.add('image',{file,aspect});
  }else if(id==='selectScene'){
    setConfig({customBg:await upload(files[0],api)});
  }else if(id==='selectSlot'){
    const target=pendingSlot;pendingSlot=null;
    if(!target)return;
    const {slot,owner}=target;slotConfig(target);
    if(!Object.hasOwn(imageLabels,slot))return;
    const clip=await cropImage(c,files[0],slot,'调整'+imageLabels[slot]);
    if(!clip)return;
    const file=await upload(files[0],api);
    const view=slotConfig(target);
    editOwner(owner,{...(slot==='frame'?{frameMode:'auto'}:{}),imageSlots:{...view.imageSlots,[slot]:file},imageCrops:{...view.imageCrops,[slot]:clip}});
  }else if(id==='selectImages'){
    const target=pendingGallery;
    pendingGallery=null;
    const view=currentGallery(target),{owner,index:at}=target;
    if(at<0&&files.length+view.galleryItems.length>24)throw Error('图集最多 24 张，请先移除部分图片');
    const clips=[];
    for(const [i,file] of files.entries()){
      const clip=await cropImage(view,file,'gallery','裁剪图集图片'+(files.length>1?` · ${i+1} / ${files.length}`:''));
      if(!clip)return;
      clips.push(clip);
    }
    const ids=[];
    for(const file of files)ids.push(await upload(file,api));
    const next=[...view.galleryItems],crops={...currentGallery(target).imageCrops};
    for(const [i,media] of ids.entries()){
      crops[media]=clips[i];
      if(at>=0){
        if(next[at]!==media&&next.includes(media))throw Error('这张图片已在图集中，请选择其他图片。');
        next[at]=media;
      }
      else if(!next.includes(media))next.push(media);
    }
    editOwner(owner,{galleryItems:next,imageCrops:crops,fit:'cover',galleryIndex:next.indexOf(ids[0])});
  }
}
// Keep the originating layer across the file picker and crop dialogs. A
// stale upload must never fall back to the primary gallery or another scene.
function galleryTarget(el,index){
  const owner=controlOwner(el);
  return {owner,index,scene:c.currentScene,items:instanceConfig(c,owner).galleryItems};
}
function slotTarget(el){
  const slot=el.dataset.slot;
  return {slot,owner:slot==='chatIcon'?controlOwner(el):'',scene:c.currentScene};
}
function slotConfig({slot,owner,scene}){
  if(scene!==c.currentScene)throw Error('场景已切换，请重新选择。');
  if(slot!=='chatIcon')return c;
  if(!owner||!widgetOn(c,owner)||layerKind(c,owner)!=='chat')throw Error('图层已切换，请重新选择组件。');
  return instanceConfig(c,owner);
}
function currentGallery(target){
  const owner=target?.owner;
  if(!owner||target.scene!==c.currentScene||!widgetOn(c,owner)||layerKind(c,owner)!=='gallery'){
    throw Error('图层已切换，请重新选择组件。');
  }
  const view=instanceConfig(c,owner);
  if(view.galleryItems.join()!==target.items.join())throw Error('图集内容已改变，请重新选择图片。');
  return view;
}
function moveImage(owner,a,b){
  const list=[...instanceConfig(c,owner).galleryItems];
  if(a===b||a<0||b<0||a>=list.length||b>=list.length)return;
  list.splice(b,0,list.splice(a,1)[0]);editOwner(owner,{galleryItems:list});
}
function rangeFill(el){el.style.setProperty('--fill',((el.value-el.min)/(el.max-el.min))*100+'%')}
function readSetting(el){
  const k=el.dataset.setting;
  if(el.type==='checkbox')return el.checked;
  if(typeof defaults[k]==='number')return Number(el.value);
  return el.value;
}
function expand(){
  const p=$('#preview'),active=!p.classList.contains('expanded');
  p.classList.toggle('expanded',active);document.body.classList.toggle('zoomed',active);
  const b=$('[data-act="expand"]');b.innerHTML=icon(active?'shrink':'expand');b.title=active?'退出全屏预览 (Esc)':'全屏预览';
  b.setAttribute('aria-label',b.title);
  if(active)p.requestFullscreen?.().catch(()=>{});
  else if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});
}
document.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement&&$('#preview')?.classList.contains('expanded'))expand()});


const timing=(action,value)=>api('music/control',{action,value});
const selectFile=id=>{const file=$('#'+id);file.value='';file.click()};
async function buttonAction(b){
  const {act,tab:next,key,val:option}=b.dataset,i=Number(b.dataset.i);
  if(act==='plate')return plateAction(b,controlOwner(b),plateTools);
  if(key){
    if(key==='scene')return scenePick(option);
    const chosen=typeof defaults[key]==='number'?Number(option):option;
    if(key==='skin')return setConfig({skin:chosen,accent:''});
    return editOwner(controlOwner(b),{[key]:chosen});
  }
  switch(act){
    case 'freeTransform':case 'rulers':case 'guideMenu':case 'guideToggle':return designer.action(act);
    case 'globalLook':{
      const ids=designer.marked.length?designer.marked:designer.selected?[designer.selected]:[];
      return editBulkAppearance(c,ids,{get:()=>c,dialog,commit:patch=>{
        setConfig(patch,{label:'批量修改外观'});toast('已批量修改外观，可撤销');
      }});
    }
    case 'stylePreset':{
      setConfig({skin:b.dataset.skin||'ice',accent:b.dataset.accent||''});
      toast('已切换整体风格：'+(b.textContent||'').trim(),false);return;
    }
    case 'expandFolders':case 'collapseFolders':{
      setFoldersOpen(act==='expandFolders');
      lastDockMarkup='';drawControls();return;
    }
    case 'moveSceneUp':case 'moveSceneDown':{
      const patch=moveCustomScene(c,b.dataset.item,act==='moveSceneUp'?-1:1);
      if(patch.sceneBook){setConfig(patch,{label:'调整场景顺序'});manageScenes()}
      return;
    }
    case 'duplicateScene':{
      const entry=c.sceneBook.find(e=>e.id===b.dataset.item);
      if(!entry)throw Error('找不到这个场景。');
      const name=suggestName(c,entry.name),patch=addScene(c,name,sceneById(c,entry.id));
      designer.finish();setConfig(patch,{label:'复制场景'});modal.close();toast('已复制并切换到「'+name+'」');return;
    }
    case 'preflight':return preflightDialog();
    case 'preflightJump':{
      const id=b.dataset.item,target=b.dataset.tab;
      modal.close();
      if(target)navigate(target);
      if(id){
        if(tab!=='design'){tab='design';designSub='parts';drawControls(true)}
        else if(designSub!=='parts'){designSub='parts';drawControls(true)}
        designer.action('pickWidget',id);
        toast('已定位到图层：'+layerName(c,id));
      }
      return;
    }
    case 'openSnapshots':return snapshotsDialog();
    case 'saveSnapshotNow':saveSnapshot(true,'手动快照');snapshotsDialog();toast('已保存本地快照');return;
    case 'restoreSnapshot':{
      const snap=readSnapshots()[i];
      if(!snap)throw Error('快照已不存在。');
      const next=normalize(JSON.parse(snap.data));
      designer.finish();setConfig(next,{label:'恢复本地快照'});
      modal.close();toast('已恢复到 '+(snap.label||'本地快照')+'，可撤销');return;
    }
    case 'toggleDensity':{
      const next=document.documentElement.dataset.density==='compact'?'comfortable':'compact';
      document.documentElement.dataset.density=next;
      try{localStorage.setItem('pugua.live.density',next)}catch{}
      configDialog();toast(next==='compact'?'已切换为紧凑界面':'已切换为舒适界面');return;
    }
    case 'burstTest':return runBurst();
    case 'stopBurst':return stopBurst();
    case 'layerEffects':{
      const id=b.dataset.item||designer.selected;
      return editLayerStyle(c,id,{get:()=>c,dialog,alert:alertKind,rank:trialRank,saveMedia:file=>upload(file,api),commit:(patch,type,rank)=>{
        if(layerKind(c,id)==='cards'){alertKind=type;trialRank=rank}
        const previous=c;
        setConfig(patch,{label:'文字与图层效果'});
        if(previous===c)drawControls();
        else toast('已应用文字与图层效果，可撤销');
      }});
    }
    case 'starLayer':return starComponent(c,b.dataset.item);
    case 'renameLayer':case 'makeGroup':case 'renameGroup':case 'saveGroup':return nameDialog(act,b.dataset.item);
    case 'acceptName':return acceptName();
    case 'groupShelf':return groupShelf();
    case 'insertGroup':case 'deleteGroupPreset':{
      const preset=c.groupPresets[i];
      if(!preset||modal.dataset.shelf!==JSON.stringify(c.groupPresets.map(p=>p.name)))throw Error('组合预设已变化，请重新打开。');
      if(act==='deleteGroupPreset')return confirmAction('删除组合预设？','已添加的「'+preset.name+'」图层不会被删除。','删除',()=>{
        setConfig({groupPresets:c.groupPresets.filter(p=>p.name!==preset.name)});groupShelf();
      });
      const group=addGroup(c,i,stage.now());
      modal.close();setConfig(group.patch);designer.mark(group.ids);toast('已添加 '+group.ids.length+' 个图层，可一起拖动');return;
    }
    case 'ungroup':{
      setConfig({groups:c.groups.filter(g=>g.id!==b.dataset.item)});designer.mark([],false);return;
    }
    case 'removeFromFolder':{
      const ids=b.dataset.item?[b.dataset.item]:(designer.marked.length?designer.marked:designer.selected?[designer.selected]:[]);
      const patch=removeFromFolder(c,ids);
      if(!patch.groups){toast('所选图层不在文件夹中');return}
      setConfig(patch,{label:'移出文件夹'});return;
    }
    case 'expandInspector':case 'collapseInspector':{
      for(const group of document.querySelectorAll('#partFields details.inspector-group'))group.open=act==='expandInspector';
      return;
    }
    case 'newFolder':{
      setConfig(createFolder(c),'新建文件夹');
      toast('已新建文件夹，可直接把图层拖进去');return;
    }
    case 'toggleFolder':{
      toggleFolder(b.dataset.item);
      drawControls();return;
    }
    case 'multiLayer':case 'multiDone':case 'markLayer':case 'selectGroup':
    case 'fitTarget':case 'clipAction':case 'tomatoAction':return designer.action(act,b.dataset.item);
    case 'batchAlign':return designer.action(act,b.dataset.edge);
    case 'spectrumSource':return spectrum.start(b.dataset.item);
    case 'clearRanking':return confirmAction('清空本场排行榜？','所有弹幕榜和礼物榜将从下一条新消息重新统计，已收到的聊天记录会保留。','清空',async()=>{
      await api('ranking/reset',{});toast('已清空本场排行榜');
    });
    case 'dockTab':
      dockTab=b.dataset.tab==='library'?'library':'layers';
      drawControls();return;
    case 'toggleLayersDock':
      dockCollapsed=!dockCollapsed;
      localSet('pugua.dockCollapsed',dockCollapsed?'yes':'no');
      $('.desk')?.classList.toggle('dock-collapsed',dockCollapsed);
      return;
    case 'toggleDemo':
      demo=!demo;localSet('hoshi-demo',demo?'yes':'no');paint();return;
    case 'showLibrary':{
      dockCollapsed=false;localSet('pugua.dockCollapsed','no');$('.desk')?.classList.remove('dock-collapsed');
      if(dockTab!=='library'){dockTab='library';drawControls()}
      const library=$('#layerLibrary');if(!library)return;
      if(matchMedia('(pointer:fine)').matches)library.querySelector('input')?.focus({preventScroll:true});
      return;
    }
    case 'smartArrange':{
      const n=designer.action(act);
      toast(n?'已移动 '+n+' 个图层，可撤销':'当前图层无需移动或没有更多空位');return;
    }
    case 'alignWidget':return designer.action(act,b.dataset.edge);
    case 'hideWidget':case 'lockWidget':case 'copyWidget':return designer.action(act,b.dataset.item);
    case 'lookManager':return panelLook(b.dataset.item);
    case 'defaultLook':{
      const id=b.dataset.item;
      if(modal.dataset.lookScene!==c.currentScene||!widgetOn(c,id))throw Error('图层已切换，请重新选择组件。');
      const fresh=cleanLook({kind:layerKind(c,id),name:'默认外观'});
      setConfig(applyLook(c,id,fresh),{label:'恢复默认外观'});
      modal.close();toast('已恢复默认外观，可撤销');return;
    }
    case 'saveLook':case 'useLook':case 'deleteLook':{
      const id=b.dataset.item;
      if(modal.dataset.lookScene!==c.currentScene||!widgetOn(c,id))throw Error('图层已切换，请重新选择组件。');
      if(act==='saveLook'){
        setConfig(saveLook(c,id,val('lookName')));panelLook(id);toast('已保存外观预设');return;
      }
      const look=c.appearancePresets[i];
      if(!clockLookFor(look,layerKind(c,id)))throw Error('这个预设已移除');
      if(act==='deleteLook')return confirmAction('删除外观预设？','将删除「'+look.name+'」。已使用这个外观的组件不受影响。','删除',()=>{
        setConfig({appearancePresets:c.appearancePresets.filter(v=>v.kind!==look.kind||v.name!==look.name)});
        toast('已删除预设，可撤销');
      });
      setConfig(useLook(c,id,i));modal.close();toast('已应用「'+look.name+'」');return;
    }
    case 'outputs':return outputDialog(next,next?controlOwner(b):'');
    case 'outputMode':return refreshOutput(next);
    case 'copyPart':{
      const ids=outputSelected(),base=$('#partLan')?.checked?conn.lanUrl:conn.url;
      const label=outputModes.find(row=>row[0]===modal.dataset.output)[1];
      return copy(outputLink(base,ids),'已复制「'+label+'」链接');
    }
    case 'viewPart':{
      const ids=outputSelected();
      if(draft)return popDraft(ids);
      window.open(outputLink(conn.url,ids),'_blank','noopener,noreferrer');return;
    }
    case 'moveScenes':{
      const rail=$('.scene-track');
      rail.scrollBy({left:Number(b.dataset.step)*rail.clientWidth*.86,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});return;
    }
    case 'saveScene':return editSceneName();
    case 'confirmScene':return acceptScene(b);
    case 'manageScenes':return manageScenes();
    case 'chooseScene':scenePick(b.dataset.item);modal.close();return;
    case 'renameScene':return editSceneName(b.dataset.item);
    case 'legacyScene':return editSceneName('',{name:scenes[next].name,config:{...c,...c.sceneLayouts[next],scene:next}});
    case 'removeScene':{
      const entry=c.sceneBook.find(e=>e.id===b.dataset.item);
      return confirmAction('删除场景？','将删除「'+entry.name+'」。删除后可撤销。','删除',()=>{
        designer.finish();setConfig(removeScene(c,entry.id));toast('已删除场景，可撤销');
      });
    }
    case 'exportScene':{
      const id=b.dataset.item||c.currentScene,entry=c.sceneBook.find(e=>e.id===id);
      b.disabled=true;
      try{await backup(sceneById(c,id),entry.name);toast('已导出场景和素材')}finally{b.disabled=false}
      return;
    }
    case 'importScene':return selectFile('selectPreset');
    case 'applyTemplate':{
      designer.finish();
      const before=c;
      setConfig(applyTemplate(c,next),{label:'画面预设 · '+sceneTemplates[next]});
      toast(before===c?'当前画面已与预设一致':'已应用画面预设，可撤销');return;
    }
    case 'copyScene':return chooseSceneLayout();
    case 'applyScene':{
      const target=c.currentScene,entry=c.sceneBook.find(e=>e.id===next);
      return confirmAction('替换「'+esc(sceneName(c))+'」的布局？','将使用「'+entry.name+'」的布局和自定义图层。原场景保持不变，本次操作可撤销。','复制布局',()=>{
        if(c.currentScene!==target)throw Error('场景已切换，请重新选择。');
        designer.finish();setConfig(copySceneDesign(c,next));toast('已复制布局，可撤销');
      });
    }
    case 'alertKind':alertKind=next;drawControls();return;
    case 'trialRank':trialRank=Number(next);drawControls();return;
    case 'previewAlert':stage.feedFor(controlOwner(b))?.preview(alertKind,trialRank);return;
    case 'previewRoll':stage.effectsFor(controlOwner(b))?.fly({user:'薄荷汽水',text:'这是一条试播弹幕 ✨',profile:{guard:3,medal:'蒲瓜',level:7},color:'#fff3aa'},.25);return;
    case 'rollPreset':{
      const id=controlOwner(b);
      if(!widgetOn(c,id)||!Object.hasOwn(rollPresets,next))return;
      return editOwner(id,rollPresets[next]);
    }
    case 'rollReset':{
      const id=controlOwner(b);
      if(!widgetOn(c,id)||isLocked(c,id))return;
      const widgets={...c.widgets};delete widgets[id];
      return setConfig({widgets});
    }
    case 'manageLayer':{
      const id=ownerFor(next);
      dockCollapsed=false;localSet('pugua.dockCollapsed','no');$('.desk')?.classList.remove('dock-collapsed');
      designer.finish();designSub='parts';navigate('design');
      if(widgetOn(c,id)){dockTab='layers';drawControls();return designer.action('pickWidget',id)}
      dockTab='library';drawControls();
      // Guide the user to the library without adding or revealing a layer.
      const search=$('#searchLayers');
      if(search?.value){search.value='';filterLibrary('')}
      const target=$('#layerLibrary [data-act="addLayer"][data-item="'+next+'"]');
      if(!target)return;
      const group=target.closest('details');
      if(group)group.open=true;
      target.focus({preventScroll:true});
      target.scrollIntoView({block:'center',behavior:reduced.matches?'instant':'smooth'});return;
    }
    case 'mobileView':{
      const desk=$('.desk'),mode=['preview','layers','inspector'].includes(b.dataset.item)?b.dataset.item:'preview';
      if(!desk)return;
      desk.dataset.mobileView=mode;
      for(const btnEl of all('.mobile-view-tabs button'))btnEl.setAttribute('aria-pressed',String(btnEl.dataset.item===mode));
      return;
    }
    case 'uploadChime':{
      if(draft)throw Error('自定义提示音上传仅在本地版可用。');
      pendingChime={owner:controlOwner(b),kind:alertKind};
      return selectFile('selectAudio');
    }
    case 'clearChime':{
      const id=controlOwner(b),options=instanceConfig(c,id).cardOptions;
      editOwner(id,{cardOptions:{...options,[alertKind]:{...options[alertKind],sound:'off',chimeFile:''}}});
      toast('已清除自定义提示音');return;
    }
    case 'setBoardArt':
      designer.update(controlOwner(b),{builtin:b.dataset.item||'',file:''});
      return;
    case 'jumpPartSec':{
      const raw=b.dataset.item||'',fields=$('#partFields');
      if(!fields||!raw)return;
      let target=null;
      if(raw.startsWith('fold:')){
        const key=raw.slice(5);
        target=[...fields.querySelectorAll('details.inspector-group')].find(d=>d.dataset.fold===key)||null;
        if(target&&!target.open)target.open=true;
      }else if(raw.startsWith('sec:')){
        target=fields.querySelector(`[data-toc-sec="${raw.slice(4)}"]`);
      }
      if(!target)return;
      for(const chip of fields.querySelectorAll('.part-toc button'))chip.setAttribute('aria-current',chip===b?'true':'false');
      const scroller=$('#controls'),toc=fields.querySelector('.part-toc');
      const pad=(toc?toc.offsetHeight:0)+12;
      if(scroller&&getComputedStyle(scroller).overflowY!=='visible'){
        const delta=target.getBoundingClientRect().top-scroller.getBoundingClientRect().top-pad;
        scroller.scrollBy({top:delta,behavior:reduced.matches?'instant':'smooth'});
      }else target.scrollIntoView({block:'start',behavior:reduced.matches?'instant':'smooth'});
      target.classList.remove('toc-flash');void target.offsetWidth;target.classList.add('toc-flash');
      return;
    }
    case 'uploadBoardBg':
      pendingBoardBg=b.dataset.item||controlOwner(b);replaceLayer='';
      return selectFile('selectLayer');
    case 'clearBoardBg':
      designer.update(b.dataset.item||controlOwner(b),{file:'',builtin:''});
      toast('已清除公告板背景');return;
    case 'addLayer':case 'replaceLayer':{
      const kind=act==='addLayer'?b.dataset.item:c.layers[b.dataset.item]?.kind;
      if(act==='addLayer')markLayerSeen(kind);
      const field={image:'selectLayer',video:'selectVideo',gif:'selectGif'}[kind];
      if(!field)return designer.add(kind);
      replaceLayer=act==='addLayer'?'':b.dataset.item;
      return selectFile(field);
    }
    case 'resetCountdown':case 'runCountdown':case 'upWidget':case 'downWidget':
    case 'arrange':case 'doneWidget':case 'pickWidget':case 'toggleWidget':
    case 'resetWidgets':case 'removeWidget':case 'raiseWidget':case 'lowerWidget':case 'resetWidget':
      if(previewPaused&&(act==='arrange'||act==='pickWidget')){previewPaused=false;localSet('hoshi-preview-paused','no');applyPreviewPause()}
      return designer.action(act,b.dataset.item);
    case 'togglePreview':
      if(!previewPaused&&designer?.editing)designer.finish();
      previewPaused=!previewPaused;
      localSet('hoshi-preview-paused',previewPaused?'yes':'no');
      applyPreviewPause();
      return;
    case 'toggleTimer':case 'zeroTimer':
      return setConfig(changeTimer(c,controlOwner(b),stage.now(),act==='zeroTimer'),{label:'调整计时'});
    case 'reload':return location.reload();
    case 'nav':
      searchId++;
      try{history.replaceState(null,'','#'+next)}catch{}
      return navigate(next);
    case 'devices':return devicesPanel({api,conn,dialog,copy});
    case 'device':return deviceAction(b);
    case 'bundle':{
      if(bundleJob)return;
      const include=$('#carryDraft').checked;
      bundleJob={include,label:'正在打包…'};showBundleProgress();
      try{
        await downloadStudio(c,include,percent=>{
          bundleJob.label=percent===100?'正在检查文件…':'正在下载 · '+percent+'%';
          showBundleProgress();
        });
        toast(include?'本地版压缩包已包含所有场景，请解压到新文件夹。':'已生成本地版压缩包。');
      }finally{bundleJob=null;showBundleProgress()}
      return;
    }
    case 'designSub':if(next!=='parts')designer.finish();designSub=next;break;
    case 'chatSub':chatSub=next==='speech'?'speech':'connect';break;
    case 'biliMode':biliMode=next;break;
    case 'mediaSub':mediaSub=next;break;
    case 'musicSub':musicSub=next;searchId++;break;
    case 'platform':{
      const q=val('query');platform=next;searchId++;drawControls();if($('#query'))$('#query').value=q;return;
    }
    case 'gotoMedia':if(next){mediaSub=next;targets[next]=designer.selected}return navigate('media');
    case 'toPreview':return $('#preview').scrollIntoView({behavior:'smooth',block:'start'});
    case 'shortcuts':return openKeys(dialog);
    case 'historyPanel':return showHistory(edits,dialog,restoreStep);
    case 'copyStyle':case 'pasteStyle':return styleAction(act==='copyStyle');
    case 'undo':return step(true);
    case 'redo':return step(false);
    case 'resetColor':return setConfig({accent:''});
    case 'resetGlobalOverrides':{
      setConfig(inheritSceneGlass(c),{label:'恢复跟随场景'});
      toast('底板不透明度和背景模糊已恢复跟随场景');return;
    }
    case 'count':return setConfig({breakUntil:stage.now()+60000*c.breakMinutes});
    case 'more':return configDialog();
    case 'import':return selectFile('selectConfig');
    case 'export':await backup(c);modal.close();toast('已导出场景配置');return;
    case 'standalone':
      b.disabled=true;
      try{await standalone(c);modal.close();toast('已保存独立 HTML，可用作 OBS 本地文件')}finally{b.disabled=false}
      return;
    case 'reset':return confirmAction('恢复默认配置','将移除所有自定义场景并重置全局设置。建议先导出配置。你仍然可以撤销这次更改。','恢复默认',()=>{designer.finish();setConfig({...openStudio(),language:c.language})});
    case 'accept':if(finishDialog){await finishDialog();finishDialog=null}modal.close();return;
    case 'close':modal.close();return;
    case 'theme':{
      showEditorMode(isDark()?'light':'dark');
      localSet(browserMode?'la-skin-v3':'hoshi-theme',document.documentElement.dataset.theme);
      motion(b.firstElementChild,[{rotate:'-65deg',scale:'.6'},{rotate:'0deg',scale:'1'}],300);return;
    }
    case 'copy':case 'copyRemote':{
      const {w,h}=geometry(c);
      return copy(act==='copy'?conn.url:conn.lanUrl,`已复制 OBS/B站直播姬 链接　${w} × ${h}`);
    }
    case 'copyLan':return copy(conn.lan+'/','已复制局域网地址');
    case 'copyRect':{
      const {x,y,w,h}=widgetRect(c,$('#gameMeasures').dataset.id,stage.g)||stage.g.game;
      return copy(`X ${x}   Y ${y}   ${w} × ${h}`,'已复制透明画布位置和尺寸');
    }
    case 'obs':case 'help':return guide();
    case 'pop':if(draft)return popDraft();window.open(conn.url,'_blank','noopener,noreferrer');return;
    case 'expand':return expand();
    case 'showRelay':return relayDialog();
    case 'jumpSupplement':{
      const panel=$('#chatSupplement');
      panel.focus({preventScroll:true});
      panel.scrollIntoView({block:'start',behavior:reduced.matches?'instant':'smooth'});return;
    }
    case 'supplement':return relayDialog(false,supplementRoom()||null);
    case 'returnRoom':{
      modal.close();
      const field=$('#room');
      field?.focus({preventScroll:true});field?.scrollIntoView({block:'center',behavior:'instant'});return;
    }
    case 'activateSupplement':{
      const room=supplementRoom();
      if(!room)throw Error('请先连接要补收的直播间。');
      b.disabled=true;
      try{
        if(!bili.supplement)await api('bili/supplement',{room,enabled:true});
        if(room!==supplementRoom())throw Error('请先连接要补收的直播间。');
        return await copy(conn.port+':'+conn.relay,'转发码已复制。现在切换到 B 站直播间，打开蒲瓜扩展。');
      }finally{b.disabled=!supplementRoom()}
    }
    case 'stopSupplement':return api('bili/supplement',{room:bili.room,enabled:false});
    case 'relayInstall':case 'relayStart':return relayDialog(b.dataset.act==='relayStart',$('.relay-tabs')?.dataset.supplementRoom);
    case 'copyEdge':case 'copyChrome':{
      const url=b.dataset.act==='copyEdge'?'edge://extensions/':'chrome://extensions/';
      await copy(url,'地址已复制，请在新标签页的地址栏粘贴');
      if(b.isConnected){const label=b.querySelector('span');label.textContent='已复制';setTimeout(()=>{label.textContent='复制地址'},2200)}
      return;
    }
    case 'useRelay':biliMode='relay';drawControls(true);return;
    case 'relayCopy':
      if($('.relay-tabs')?.dataset.supplementRoom){
        await api('bili/supplement',{room:$('.relay-tabs').dataset.supplementRoom,enabled:true});
      }else if(bili.mode!=='relay'){
        await api('bili',{mode:'relay',room:val('room')});
      }
      return copy(conn.port+':'+conn.relay,'转发码已复制。现在切换到 B 站直播间，打开蒲瓜扩展。');
    case 'connect':{
      if(biliMode==='public'&&!val('room'))throw Error('请填写 B 站房间号');
      const body={mode:biliMode,room:val('room'),history:$('#history')?.checked,useRoomPage:$('#roomPage')?.checked,appId:val('appId'),key:val('bkey'),secret:val('secret'),code:val('code')};
      b.disabled=true;
      try{
        await api('bili',body);
        for(const el of all('#controls input[type="password"]'))el.value='';
        if(body.mode==='relay'&&conn.relay)await copy(conn.port+':'+conn.relay,'已开启接收，去直播间扩展粘贴转发码');
      }finally{b.disabled=false}
      return;
    }
    case 'disconnect':voice.reader.clear();return api('bili',{mode:'idle'});
    case 'sendTest':await api('chat/send',{text:val('testText'),user:c.streamer||'主播'});$('#testText').value='';toast(draft?'已发送到预览':'已发送到出画页');return;
    case 'clearChat':await api('chat/clear',{});toast(demo&&bili.mode==='idle'?'已清屏。控制台示例可用预览开关关闭':'已清空弹幕');return;
    case 'autoMusic':await api('music/auto',{mode:platform,lookup:$('#lookup').checked});return;
    case 'clearMusic':searchId++;importedLyrics='';await api('music/clear',{});return;
    case 'manualMusic':{
      const duration=parseTime(val('manualDuration')||'0'),position=parseTime(val('manualPos')||'0'),title=val('manualTitle');
      if(!Number.isFinite(duration+position)||duration>86400||position>86400||duration&&position>duration)throw Error('请使用 03:45 或秒数，起始位置不能大于时长');
      await api('music/manual',manualEntry({duration,position,title,artist:val('manualArtist')},music.track,importedLyrics));
      importedLyrics='';return;
    }
    case 'play':return timing(b.dataset.playing==='true'?'pause':'play');
    case 'calibrate':{
      const pos=parseTime(val('calibrate'));
      if(!Number.isFinite(pos))throw Error('请输入播放器当前时间，例如 01:23');
      await timing('seek',pos);toast('计时器已校准');return;
    }
    case 'search':return searchSongs();
    case 'loadSong':return loadSong(i);
    case 'importLrc':importOwner=music.track?.playId??null;return selectFile('selectLrc');
    case 'editLrc':return editLyrics(music.track?.lyrics||importedLyrics);
    case 'saveLyrics':return applyLyrics(val('lyricsEditor'));
    case 'increase':case 'decrease':case 'zero':{
      const offset=act==='zero'?0:c.offset+(act==='increase'?.5:-.5);
      setConfig({offset},{render:false,merge:'offset'});
      put('#offsetValue',c.offset.toFixed(1)+' s');return;
    }
    case 'uploadImages':case 'replaceGallery':{
      const add=act==='uploadImages';
      pendingGallery=galleryTarget(b,add?-1:i);
      $('#selectImages').multiple=add;return selectFile('selectImages');
    }
    case 'cropGallery':{
      const target=galleryTarget(b,i),view=currentGallery(target),item=view.galleryItems[i];
      const clip=await cropImage(view,item,'gallery','调整图集裁剪',view.imageCrops[item]);
      if(clip)editOwner(target.owner,{imageCrops:{...currentGallery(target).imageCrops,[item]:clip},galleryIndex:i,galleryEpoch:stage.now(),fit:'cover'});
      return;
    }
    case 'coverPanel':mediaSub='images';return navigate('media');
    case 'uploadSlot':pendingSlot=slotTarget(b);return selectFile('selectSlot');
    case 'cropSlot':{
      const target=slotTarget(b),view=slotConfig(target);
      const slot=b.dataset.slot;
      const clip=await cropImage(view,view.imageSlots[slot],slot,'调整'+imageLabels[slot],view.imageCrops[slot]);
      if(clip)editOwner(target.owner,{imageCrops:{...slotConfig(target).imageCrops,[slot]:clip}});
      return;
    }
    case 'resetSlot':{
      const target=slotTarget(b),view=slotConfig(target);
      const slot=target.slot,imageSlots={...view.imageSlots},imageCrops={...view.imageCrops};
      delete imageSlots[slot];delete imageCrops[slot];
      return editOwner(target.owner,{imageSlots,imageCrops});
    }
    case 'showImage':return editOwner(controlOwner(b),{galleryIndex:i,galleryEpoch:stage.now()});
    case 'uploadScene':return selectFile('selectScene');
    case 'openCSS':return cssDialog('');
    case 'widgetCSS':return cssDialog(b.dataset.item||controlOwner(b));
    case 'insertCSSSnippet':{
      const box=$('#customCSSText');if(!box)return;
      const snippet=b.dataset.code||'';
      const prefix=box.value&&!box.value.endsWith('\n')?'\n':'';
      box.value=(box.value+prefix+snippet).slice(0,Number(box.maxLength)||8000);
      box.focus();box.selectionStart=box.selectionEnd=box.value.length;return;
    }
    case 'saveCSS':{
      const box=$('#customCSSText'),target=box?.closest('.css-editor')?.dataset.target||'';
      if(!box)return;
      const raw=box.value.trim();
      if(!target)setConfig({customCSS:raw},{label:'自定义 CSS'});
      else{
        const widgetCSS={...c.widgetCSS};
        if(raw)widgetCSS[target]=raw;else delete widgetCSS[target];
        setConfig({widgetCSS},{label:'CSS 模式'});
      }
      modal.close();toast(raw?'CSS 已应用，可撤销':'已清空 CSS');return;
    }
    case 'clearCSS':{
      const box=$('#customCSSText'),target=box?.closest('.css-editor')?.dataset.target||'';
      if(!target)setConfig({customCSS:''},{label:'清空 CSS'});
      else{
        const widgetCSS={...c.widgetCSS};delete widgetCSS[target];
        setConfig({widgetCSS},{label:'清空 CSS'});
      }
      modal.close();toast('已清空 CSS');return;
    }
    case 'resetChatRowBg':editOwner(controlOwner(b),{chatRowBg:''});drawControls();return;
    case 'resetChatRowBorder':editOwner(controlOwner(b),{chatRowBorderColor:''});drawControls();return;
    case 'resetBadgeDot':editOwner(controlOwner(b),{badgeDotColor:''});drawControls();return;
    case 'resetBg':return setConfig({customBg:''});
    case 'previousImage':return moveImage(controlOwner(b),i,i-1);
    case 'nextImage':return moveImage(controlOwner(b),i,i+1);
    case 'removeImage':{
      const id=controlOwner(b),items=instanceConfig(c,id).galleryItems;
      if(items.length===1)throw Error('请先添加另一张图片，或在组件中移除此图集。');
      return editOwner(id,{galleryItems:items.filter((_,j)=>i!==j)});
    }
    case 'resetGallery':{
      const id=controlOwner(b),imageCrops={...instanceConfig(c,id).imageCrops};
      for(const item of defaults.galleryItems)delete imageCrops[item];
      return editOwner(id,{galleryItems:defaults.galleryItems,imageCrops,galleryIndex:0,galleryPause:false});
    }
    default:return;
  }
  drawControls(true);
}
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-act],[data-key]');
  if(!b||b.disabled)return;
  if(designer?.transforming&&!modal.open&&b.dataset.act!=='shortcuts'&&b.dataset.act!=='expand'){
    toast('请先应用或取消自由变换。');return;
  }
  if(b.dataset.act==='pickWidget'&&(e.ctrlKey||e.metaKey))return designer.action('markLayer',b.dataset.item);
  buttonAction(b).catch(report);
});
let liveInputTimer=0,pendingLiveInput=null;
function flushLiveInput(){
  if(!pendingLiveInput)return;
  clearTimeout(liveInputTimer);liveInputTimer=0;
  const {el,k,val}=pendingLiveInput;pendingLiveInput=null;
  setField(el,k,val,{render:false,merge:k});
}
document.addEventListener('input',e=>{
  const el=e.target, k=el.dataset.setting;
  if(el.id==='searchLayers')return filterLibrary(el.value);
  if(el.id==='layerFilter'){filterLayers(el.value);return}
  if(el.id==='inspectorSearch'){filterInspector(el.value);return}
  if(el.id==='room'){roomDrafts[biliMode]=el.value;return}
  if(el.id==='history'){replayRecent=el.checked;return}
  if(el.id==='roomPage'){useRoomPage=el.checked;return}
  if(el.id==='lyricsEditor')return put('#lyricCount','识别到 '+parseLrc(el.value).length+' 行');
  if(el.id==='progress'){rangeFill(el);put('#pos',fmt(+el.value));return}
  if(!k||el.matches('select,[type="checkbox"],[type="number"]')||e.isComposing)return;
  if(el.type==='range'){
    rangeFill(el);put('#'+k+'-val',el.value+el.dataset.unit);
    pendingLiveInput={el,k,val:readSetting(el)};
    if(!liveInputTimer)liveInputTimer=setTimeout(flushLiveInput,50);
    return;
  }
  if(el.type==='color'){
    const code=el.closest('.color-pick')?.querySelector('code');
    if(code)code.textContent=el.value.toUpperCase();
    pendingLiveInput={el,k,val:readSetting(el)};
    if(!liveInputTimer)liveInputTimer=setTimeout(flushLiveInput,55);
    return;
  }
  setField(el,k,readSetting(el),{render:false,merge:k});
});
document.addEventListener('compositionend',e=>{
  if(e.target.dataset.setting)e.target.dispatchEvent(new Event('input',{bubbles:true}));
});
document.addEventListener('change',e=>{
  const el=e.target,k=el.dataset.setting;
  if(el.closest('#outputChecks'))return refreshOutput('custom');
  if(el.id==='layerTarget'){targets[activeKind()]=el.value;drawControls();return}
  if(el.dataset.cardOn){
    const type=el.dataset.cardOn,id=controlOwner(el),options=instanceConfig(c,id).cardOptions;
    editOwner(id,{cardOptions:{...options,[type]:{...options[type],on:el.checked}}});
    return;
  }
  if(el.dataset.cardOption){
    const field=el.dataset.cardOption,value=el.type==='checkbox'?el.checked:el.type==='number'?Number(el.value):el.value;
    const id=controlOwner(el),options=instanceConfig(c,id).cardOptions;
    if(el.type==='number'&&!el.value){el.value=options[alertKind][field];return}
    editOwner(id,{cardOptions:{...options,[alertKind]:{...options[alertKind],[field]:value}}});
    if(el.type==='number')el.value=instanceConfig(c,id).cardOptions[alertKind][field];
    return;
  }
  if(el.type==='file')return uploadFiles(el.id,[...el.files]).catch(report);
  if(el.id==='demo'){
    demo=el.checked;localSet('hoshi-demo',demo?'yes':'no');paint();return;
  }
  if(el.id==='progress')return timing('seek',Number(el.value)).catch(report);
  if(k){
    if(el.type==='color'||el.type==='range'){clearTimeout(liveInputTimer);liveInputTimer=0;pendingLiveInput=null}
    const owner=controlOwner(el),view=instanceConfig(c,owner);
    if(el.type==='number'&&!el.value||k==='streamer'&&owner&&!el.value.trim()){el.value=view[k];return}
    const rebuild=el.matches('select,[type="number"]')||['rolling','rollSafe','album','chatHeader','chatStar','showFaces','showIcons','showMedals','badgeDot'].includes(k);
    setField(el,k,readSetting(el),{render:rebuild,merge:rebuild?'':k});
    if(el.type==='number')el.value=instanceConfig(c,owner)[k];
    if(['rollSize','rollArea','rollSpeed','rollDensity'].includes(k))drawControls();
    if(k==='gameRatio'||k==='canvas'||k==='useArt')drawControls();
  }
});
document.addEventListener('keydown',e=>{
  if(e.isComposing||e.defaultPrevented||$('#cropbox').open||!c||document.querySelector('dialog[open]:not(#modal)'))return;
  if(modal.open){
    if(e.key==='Enter'&&e.target.id==='sceneName'){e.preventDefault();$('#modal [data-act=confirmScene]')?.click()}
    if(e.key==='Enter'&&e.target.id==='componentName'){e.preventDefault();$('#modal [data-act=acceptName]')?.click()}
    if(e.key==='Enter'&&e.target.id==='lookName'){e.preventDefault();$('#modal [data-act=saveLook]')?.click()}
    return;
  }
  try{
    if(designer?.key(e)){e.preventDefault();return}
  }catch(err){e.preventDefault();report(err);return}
  if(e.key==='Escape'&&$('#preview').classList.contains('expanded')){expand();return}
  const field=e.target.closest('input,textarea,select,[contenteditable]');
  const nonText=!!field?.matches('input[type=range],input[type=checkbox],input[type=radio],input[type=color],select');
  if(field&&!nonText){
    const act={query:'search',testText:'sendTest',room:'connect',calibrate:'calibrate'}[field.id];
    if(e.key==='Enter'&&act){e.preventDefault();$('[data-act="'+act+'"]')?.click()}
    return;
  }
  const key=e.metaKey&&e.altKey&&/^Key[CV]$/.test(e.code)?e.code.slice(-1).toLowerCase():e.key.toLowerCase();
  if(e.metaKey||e.ctrlKey){
    if(!e.altKey&&(key==='z'||key==='y')){e.preventDefault();step(key==='z'&&!e.shiftKey)}
    else if(designer?.editing&&e.altKey&&!e.shiftKey&&['c','v'].includes(key)){
      e.preventDefault();if(!e.repeat)try{styleAction(key==='c')}catch(err){report(err)}
    }
  }else if(!e.altKey&&!field){
    const act=(key==='?'||key==='？'||e.shiftKey&&e.code==='Slash')?'shortcuts':!e.shiftKey&&({t:'freeTransform',r:'rulers',g:'guideToggle',h:'historyPanel',l:'toggleLayersDock'})[key];
    if(act){
      e.preventDefault();
      if(!e.repeat)buttonAction({dataset:{act}}).catch(report);
    }else if(!e.repeat&&!e.shiftKey&&/^[0-9]$/.test(e.key))scenePick(sceneForKey(c,e.key));
  }
});
document.addEventListener('dragstart',e=>{
  const row=e.target.closest('.gallery-editor [data-index]');
  if(!row)return;
  dragged=row;
  e.dataTransfer.setData('text/plain',row.dataset.index);
  e.dataTransfer.effectAllowed='move';
});
function galleryDropRow(e){
  const row=e.target.closest('.gallery-editor [data-index]');
  return row&&dragged?.parentElement===row.parentElement?row:null;
}
document.addEventListener('dragover',e=>{if(galleryDropRow(e))e.preventDefault()});
document.addEventListener('drop',e=>{
  const row=galleryDropRow(e);
  if(row){e.preventDefault();moveImage(controlOwner(row),+dragged.dataset.index,+row.dataset.index)}
  dragged=null;
});
document.addEventListener('dragend',()=>{dragged=null});
window.addEventListener('pagehide',()=>{if(Object.keys(pending).length)sync()});
boot();
