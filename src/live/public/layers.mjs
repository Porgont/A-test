import {esc,fmt,widgetTypes,widgetInfo,layerTypes,layerStack,remainingMs,widgetOn,widgetBlur,cardFonts,skins,defaultWidgetStyle,widgetLooks,instanceConfig,isInstance,layerKind,isHidden,isLocked,scenes} from './core.mjs';
import {mediaURL} from './stage.mjs';
import {icon} from './icons.mjs';
import {isClip,extraTypes} from './widgets.mjs';
const grip=icon('grip',18);
export function layerName(c,id){
  const layer=c.layers[id],label=widgetInfo(c,id).label;
  return c.layerState?.[id]?.name||(layer?label+' '+id.split('-')[1]:label);
}
export function layerInfo(c,id){
  const v=c.layers[id];
  if(isInstance(c,id))return v.kind==='avatar'&&v.options.avatar==='obs'?'外部占位':'独立图层';
  if(id==='game')return (c.widgets.game?'自由摆放':'自动布局')+' · 等比缩放';
  if(id==='lyrics')return (c.lyricsStyle?.bgOpacity?'颜色底 '+c.lyricsStyle.bgOpacity+'%':'无底')+(c.widgets.lyrics?' · 自由摆放':'');
  if(!v)return id==='avatar'&&c.avatar==='obs'?'外部占位':c.widgets[id]?'自由摆放':'自动布局';
  if(v.kind==='spectrum')return {bars:'柱状',wave:'波形',ring:'环形'}[v.shape]+' · '+v.bars+' 个频段';
  if(v.kind==='vinyl')return v.always?'始终旋转':'跟随播放';
  if(v.kind==='pomodoro')return (v.started?'进行中':'待机')+' · '+v.focus+' / '+v.rest+' 分';
  if(v.kind==='border')return {flow:'流光',breathe:'呼吸灯',solid:'纯色',gradient:'渐变'}[v.style]+' · '+v.thickness+' px';
  if(v.kind==='ranking')return (v.metric==='chat'?'弹幕榜':'礼物榜')+' · 前 '+v.limit+' 名';
  if(isClip(v.kind))return (v.playing?'播放':'暂停')+' · '+v.speed+'%'+(v.loop?' · 循环':'');
  if(v.kind==='text')return v.text.trim().replace(/\s+/g,' ')||'空白文字';
  if(v.kind==='countdown')return fmt(v.duration);
  if(v.kind==='glass')return v.blur+' px · '+v.opacity+'%';
  return v.lock?'等比缩放':'自由缩放';
}
const sections=[
  ['直播互动',['chat','cards','rolling','alerts','ranking']],
  ['图片与视频',['image','gif','video','gallery','avatar','game']],
  ['音乐',['music','lyrics','spectrum','vinyl']],
  ['时间',['clock','countdown','pomodoro']],
  ['文字与装饰',['text','border','glass','title','nameTag','liveBadge']]
];
const stars=new Set();
try{for(const id of JSON.parse(localStorage.getItem('pugua.favoriteLayers')||'[]'))stars.add(id)}catch{}
let query='';
export function filterLibrary(value){
  const lib=document.getElementById('layerLibrary');if(!lib)return;
  query=value.slice(0,48);
  const term=query.trim().toLowerCase();
  let matches=0;
  for(const group of lib.querySelectorAll('details')){
    let has=false;
    for(const item of group.querySelectorAll('.lib-option')){
      item.hidden=!(item.dataset.terms+' '+item.textContent.toLowerCase()).includes(term);
      if(!item.hidden){has=true;matches++}
    }
    if(term&&group.dataset.open===undefined)group.dataset.open=String(group.open);
    if(term)group.open=has;
    else if(group.dataset.open!==undefined){group.open=group.dataset.open==='true';delete group.dataset.open}
    group.hidden=!has;
  }
  lib.querySelector('.no-matches').hidden=!!matches;
}
export function starComponent(c,id){
  if(stars.has(id))stars.delete(id);else stars.add(id);
  try{localStorage.setItem('pugua.favoriteLayers',JSON.stringify([...stars]))}catch{}
  const lib=document.getElementById('layerLibrary');
  if(!lib)return;
  lib.querySelector('.library-items').innerHTML=libraryItems(c,layerStack(c));
  filterLibrary(query);
  const b=lib.querySelector(`[data-act=starLayer][data-item="${id}"]`);
  b?.focus({preventScroll:true});b?.scrollIntoView({block:'nearest'});
}
function libraryItems(c,active){
  const favorite=sections.flatMap(([,ids])=>ids).filter(id=>stars.has(id));
  return [['常用',favorite],...sections.map(([k,ids])=>[k,ids.filter(id=>!stars.has(id))])].map(([k,ids])=>ids.length?`<details open>
    <summary>${icon('v',15)}${k}<small>${ids.length}</small></summary>
    <div class="lib-grid">${ids.map(id=>{
      const v=layerTypes[id],type=v||widgetTypes[id],pinned=stars.has(id);
      const count=active.filter(key=>layerKind(c,key)===id).length;
      const hint=v?.hint||'加入一个独立的'+type.label;
      const tag=(sections.find(([,ids])=>ids.includes(id))?.[0]||'')+' '+k;
      return `<div class="lib-option" data-terms="${(tag+' '+id+' '+type.label+' '+hint).toLowerCase()}">
        <button type="button" class="add-layer" data-act="addLayer" data-item="${id}" aria-label="添加${type.label}" title="${hint}">
          <span class="layer-icon">${icon(type.icon,18)}</span><b>${type.label}</b>${count?`<small>×${count}</small>`:''}
        </button>
        <button type="button" class="lib-star" data-act="starLayer" data-item="${id}" aria-pressed="${pinned}" title="${pinned?'取消收藏':'收藏到常用'}" aria-label="${pinned?'取消收藏':'收藏'}${type.label}">${icon('star',15)}</button>
      </div>`;
    }).join('')}</div></details>`:'').join('');
}
function groupPanel(c){
  return `<div class="group-panel">
    <div class="group-heading">
      <button class="btn linklike" type="button" data-act="multiLayer" aria-pressed="false">${icon('group',16)}多选</button>
      <button class="btn linklike" type="button" data-act="groupShelf">${icon('layers',16)}组合预设 · ${c.groupPresets.length}</button>
    </div>
    ${c.groups.map(g=>`<div class="group-tag">
      <button class="btn linklike" type="button" data-act="selectGroup" data-item="${g.id}">${icon('group',15)}<span translate="no">${esc(g.name)}</span><small>${g.items.length} 层</small></button>
      <button class="btn tool" type="button" data-act="renameGroup" data-item="${g.id}" title="重命名组" aria-label="重命名组">${icon('pen',15)}</button>
      <button class="btn linklike" type="button" data-act="ungroup" data-item="${g.id}">解组</button>
    </div>`).join('')}
    <div class="batch-fields" hidden>
      <button type="button" class="btn secondary full" data-act="pasteStyle">${icon('paste',16)}粘贴样式</button>
      <div class="group-heading"><b id="batchCount"></b>
        <button class="btn linklike" type="button" data-act="makeGroup">编组</button>
        <button class="btn linklike" type="button" data-act="saveGroup">存为预设</button>
        <button class="btn linklike" type="button" data-act="multiDone">完成</button>
      </div>
      <div class="align-actions">${alignItems.map(([edge,name])=>`<button type="button" data-act="batchAlign" data-edge="${edge}" title="${name}" aria-label="多选${name}">${icon('align'+edge[0].toUpperCase()+edge.slice(1),18)}</button>`).join('')}</div>
      <p class="note">按第一个选中的图层对齐。拖动画面里的选中项可一起移动，锁定或隐藏的图层留在原位。</p>
    </div></div>`;
}

export function layerRows(c){
  const active=layerStack(c);
  const list=active.map(id=>{
    const name=esc(layerName(c,id)),v=c.layers[id],hidden=isHidden(c,id),locked=isLocked(c,id);
    const preview=v?.kind==='image'?`<img alt="" src="${mediaURL('/media/'+v.file)}">`:icon(widgetInfo(c,id).icon,19);
    const group=c.groups.find(g=>g.items.includes(id));
    const hint=[group?.name,hidden?'已隐藏':'',locked?'已锁定':''].filter(Boolean).join(' · ')||layerInfo(c,id);
    const action=(act,ic,txt,attrs='')=>`<button type="button" class="btn tool" data-act="${act}" data-item="${id}" title="${txt}" aria-label="${txt}${name}" ${attrs}>${icon(ic,16)}</button>`;
    return `<div class="part-card in-use" data-card="${id}" role="listitem" data-locked="${locked}" data-hidden="${hidden}">
      <button type="button" class="mark-part" data-act="markLayer" data-item="${id}" aria-label="多选${name}" aria-pressed="false">${icon('check',14)}</button>
      <button type="button" class="choose-part" data-act="pickWidget" data-item="${id}" aria-label="选择${name}" aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown" title="${locked?'已锁定位置和顺序':name+' · 长按拖动调整顺序'}">
        <span class="sort-grip">${grip}</span><span class="layer-icon">${preview}</span>
        <span class="part-caption"><b ${c.layerState?.[id]?.name?'translate="no"':''}>${name}</b><small ${v?.kind==='text'?'translate="no"':''}>${esc(hint)}</small></span>
      </button>
      ${action('hideWidget',hidden?'eyeOff':'eye',hidden?'显示':'隐藏','aria-pressed="'+hidden+'"')}
      ${action('lockWidget',locked?'lock':'unlock',locked?'解锁':'锁定','aria-pressed="'+locked+'"')}
      ${action('copyWidget','copy','复制')}
      ${action('toggleWidget','trash','移除',locked?'disabled':'')}
    </div>`;
  }).join('');
  return `<div class="parts-heading layer-head"><b>当前图层 <small>${active.length}</small></b>
    <button class="btn linklike" type="button" data-act="smartArrange" title="移动未锁定的浮动组件，尽量避免重叠">${icon('scan',16)}智能排列</button>
    <button class="btn linklike" type="button" data-act="showLibrary">${icon('plus',16)}组件库</button></div>
    <p class="note part-tip">长按调整顺序，多选后可编组。锁定位置后仍可改外观。</p>
    ${groupPanel(c)}
    <div class="layer-list" role="list" aria-label="从上到下的图层">${list||'<p class="note">请从组件库添加一个组件。</p>'}</div>
    <div id="partFields" hidden></div>
    <div class="parts-heading layer-prefs"><label class="layer-check" title="移动时按住 Shift 暂停吸附"><input type="checkbox" id="snapLayers" checked>吸附辅助线</label>
      <button type="button" class="btn linklike" data-act="resetWidgets" title="仅复位未锁定的图层">${icon('undo',15)}恢复自动布局</button></div>
    <div class="component-library" id="layerLibrary">
      <div class="parts-heading"><b>组件库</b><small>点组件添加，点星标收藏</small></div>
      <label class="library-search">${icon('search',17)}<input type="search" id="searchLayers" maxlength="48" value="${esc(query)}" placeholder="搜索组件，如 音乐、GIF" aria-label="搜索组件"></label>
      <div class="library-items">${libraryItems(c,active)}</div>
      <p class="note no-matches" hidden>没有匹配的组件，请试试其他关键词。</p>
    </div>
    <button type="button" class="btn secondary full global-look" data-act="globalLook">${icon('adjust',18)}全局设置</button>
    <p class="note">勾选多个图层，统一修改颜色、圆角、模糊和投影。</p>`;
}
function color(prop,label,v){
  return `<label class="layer-color">${label}<input type="color" data-layer-prop="${prop}" value="${v[prop]}" aria-label="${label}"></label>`;
}
function slider(prop,label,v,low,high,unit=' px'){
  return `<label class="layer-slide">${label}<input type="range" min="${low}" max="${high}" value="${v[prop]}" data-layer-prop="${prop}" data-unit="${unit}"
    style="--fill:${(v[prop]-low)*100/(high-low)}%" aria-label="${label}"><output>${v[prop]}${unit}</output></label>`;
}
function check(prop,label,v,disabled=false){
  return `<label class="layer-check"><input type="checkbox" data-layer-prop="${prop}" ${v[prop]?'checked':''} ${disabled?'disabled':''}>${label}</label>`;
}
const wsMeta={
  chat:{words:true,surface:true,fs:c=>c.chatSize,lh:1.4,ls:0,gap:8,cLabel:'正文色',sLabel:'昵称/标色'},
  nameTag:{words:true,surface:true,fs:()=>26,lh:1.3,ls:.5,cLabel:'文字色',sLabel:'图标色'},
  clock:{words:true,surface:true,fs:()=>33,lh:1.2,ls:1.5,cLabel:'数字色',sLabel:'图标色'},
  title:{words:true,surface:true,fs:()=>35,lh:1.45,ls:1,cLabel:'标题色',sLabel:'图标色'},
  music:{words:true,surface:true,fs:()=>31,lh:1.36,ls:0,cLabel:'歌名/歌词',sLabel:'歌手/进度'},
  liveBadge:{words:true,surface:true,fs:()=>27,lh:1.2,ls:2.5,cLabel:'文字色',sLabel:'点缀色'},
  rolling:{words:true,surface:false,fs:c=>c.rollSize,lh:1.28,ls:.5,noSize:true,noColors:true},
  gallery:{words:false,surface:true}
};
const wsLookNames={auto:'跟随主题',frost:'冰蓝玻璃',midnight:'午夜',clean:'素白',bare:'无底板'};
const wsWeights=[[0,'默认'],[400,'常规'],[500,'中等'],[600,'半粗'],[700,'粗体'],[750,'加粗'],[900,'特粗']];
function wsRange(prop,label,val,min,max,step=1,unit=' px',digits=0){
  const pct=Math.max(0,Math.min(100,(val-min)*100/(max-min)));
  const shown=digits?val.toFixed(digits):String(val);
  return `<label class="layer-slide"><span>${label}</span><input type="range" min="${min}" max="${max}" step="${step}" value="${val}" data-ws-prop="${prop}" data-unit="${unit}" data-digits="${digits}" style="--fill:${pct}%" aria-label="${label}"><output>${shown}${unit}</output></label>`;
}
function wsColor(prop,label,val,fallback,hasCustom){
  const hex=(val||fallback||'#183660').toUpperCase();
  return `<div class="ws-color"><span>${label}</span><div><input type="color" data-ws-prop="${prop}" value="${hex}" aria-label="${label}"><input type="text" maxlength="7" spellcheck="false" data-ws-hex="${prop}" value="${hex}" aria-label="${label}色值">${hasCustom?`<button type="button" class="btn tool" data-act="wsAuto" data-prop="${prop}" title="恢复${label}默认" aria-label="恢复${label}默认">${icon('undo',14)}</button>`:''}</div></div>`;
}
function wsTypography(c,id,meta){
  const s={...defaultWidgetStyle,...(c.widgetStyles?.[id]||{})},skin=skins[c.skin];
  const fs=s.fontSize>0?s.fontSize:meta.fs(c);
  const lh=s.lineHeight>0?s.lineHeight:meta.lh;
  const ls=s.letterSpacing>-90?s.letterSpacing:meta.ls;
  const gap=s.rowGap>=0?s.rowGap:meta.gap;
  const outline=s.outline>=0?s.outline:0;
  const tshadow=s.textShadow>=0?s.textShadow:0;
  const fontOpts=Object.entries(cardFonts).map(([k,v])=>`<option value="${k}" ${s.font===k?'selected':''}>${v[0]}</option>`).join('');
  const weightOpts=wsWeights.map(([k,v])=>`<option value="${k}" ${s.weight===k?'selected':''}>${v}</option>`).join('');
  const rollingExtras=id==='rolling'?`<label class="layer-slide"><span>文字大小</span><input type="range" min="18" max="64" step="1" value="${c.rollSize}" data-setting="rollSize" data-unit=" px" style="--fill:${(c.rollSize-18)*100/46}%" aria-label="文字大小"><output id="rollSize-val">${c.rollSize} px</output></label>
    <label class="layer-slide"><span>文字描边</span><input type="range" min="0" max="8" step="1" value="${c.rollStroke}" data-setting="rollStroke" data-unit=" px" style="--fill:${c.rollStroke*100/8}%" aria-label="文字描边"><output id="rollStroke-val">${c.rollStroke} px</output></label>
    <label class="layer-slide"><span>不透明度</span><input type="range" min="15" max="100" step="1" value="${c.rollAlpha}" data-setting="rollAlpha" data-unit="%" style="--fill:${(c.rollAlpha-15)*100/85}%" aria-label="不透明度"><output id="rollAlpha-val">${c.rollAlpha}%</output></label>`:'';
  return `<div class="ws-pair"><label class="ws-select"><span>字体</span><div class="select-box"><select data-ws-prop="font" aria-label="字体">${fontOpts}</select>${icon('v',15)}</div></label>
    <label class="ws-select"><span>字重</span><div class="select-box"><select data-ws-prop="weight" aria-label="字重">${weightOpts}</select>${icon('v',15)}</div></label></div>
    ${s.font==='local'?`<label class="ws-input"><span>本地字体名</span><input type="text" maxlength="60" data-ws-prop="fontName" value="${esc(s.fontName)}" placeholder="例如 Microsoft YaHei"></label>`:''}
    ${rollingExtras}
    ${meta.noSize?'':wsRange('fontSize','字号',fs,12,96,1,' px')}
    ${wsRange('lineHeight','行间距',lh,1,2.4,.05,'',2)}
    ${wsRange('letterSpacing','字间距',ls,-4,24,.5,' px',1)}
    ${meta.gap!==undefined?wsRange('rowGap',id==='chat'?'消息间距':'行块间距',gap,0,32,1,' px'):''}
    ${meta.noColors?'':`<div class="ws-colors">${wsColor('color',meta.cLabel||'文字色',s.color,skin.ink,!!s.color)}${wsColor('subColor',meta.sLabel||'副色',s.subColor,c.accent||skin.accent,!!s.subColor)}</div>`}
    ${meta.noColors?'':`${wsRange('outline','文字描边',outline,0,8,1,' px')}<div class="ws-colors">${wsColor('outlineColor','描边色',s.outlineColor,'#0d1e34',s.outlineColor!=='#0d1e34')}${wsColor('textShadowColor','阴影色',s.textShadowColor,'#07224e',s.textShadowColor!=='#07224e')}</div>`}
    ${wsRange('textShadow','文字阴影',tshadow,0,24,1,' px')}`;
}
function wsSurface(c,id,withPresets=true){
  const s={...defaultWidgetStyle,...(c.widgetStyles?.[id]||{})},skin=skins[c.skin];
  const alpha=s.alpha>=0?s.alpha:(['music','chat'].includes(id)?c.glass:id==='nameTag'?90:0);
  const radius=s.radius>=0?s.radius:0;
  const border=s.border>=0?s.border:(['music','chat','nameTag','gallery'].includes(id)?2:0);
  const shadow=s.shadow>=0?s.shadow:(['music','chat','nameTag','gallery'].includes(id)?12:0);
  const presets=withPresets?`<div class="ws-presets">${Object.entries(wsLookNames).map(([k,label])=>`<button type="button" data-act="wsLook" data-look="${k}">${label}</button>`).join('')}</div>`:'';
  return `${presets}
    <div class="ws-colors">${wsColor('fill','底板颜色',s.fill,skin.paper,!!s.fill)}${wsColor('borderColor','边框颜色',s.borderColor,'#ffffff',!!s.borderColor)}</div>
    ${wsRange('alpha','底板不透明度',alpha,0,100,1,'%')}
    ${wsRange('radius','圆角',radius,0,48,1,' px')}
    ${wsRange('border','边框宽度',border,0,8,1,' px')}
    ${wsRange('shadow','卡片阴影',shadow,0,48,1,' px')}
    <div class="ws-colors single">${wsColor('shadowColor','阴影颜色',s.shadowColor,'#07224e',s.shadowColor!=='#07224e')}</div>`;
}
function clockEffects(c){
  const f=c.clockFace,base=c.widgetStyles.clock?.color||skins[c.skin].ink;
  const slider=(key,label,max,unit)=>`<label class="layer-slide"><span>${label}</span><input type="range" data-clock-face="${key}" min="0" max="${max}" value="${f[key]}" style="--fill:${f[key]*100/max}%" data-unit="${unit}" aria-label="${label}"><output>${f[key]}${unit}</output></label>`;
  const toggle=(key,label)=>`<label class="layer-check"><input type="checkbox" data-clock-face="${key}" ${f[key]?'checked':''}>${label}</label>`;
  const color=(key,label,value)=>`<label class="time-swatch">${label}<input type="color" ${key==='color'?'data-ws-prop="color"':'data-clock-face="'+key+'"'} value="${value}" aria-label="${label}"></label>`;
  return `<section class="clock-effects"><div class="parts-heading"><b>数字效果</b><button type="button" class="btn linklike" data-act="clockShadow">${icon('palette',15)}文字投影</button></div>
    <div class="clock-swatches">${[['plain','原色'],['ice','冰川'],['dusk','晚霞'],['neon','霓虹']].map(([k,label])=>`<button type="button" data-act="clockTheme" data-tab="${k}"><i aria-hidden="true">08</i>${label}</button>`).join('')}</div>
    <div class="clock-row">${toggle('gradient','渐变文字')}${toggle('blink','冒号闪烁')}</div>
    <div class="clock-row">${color('color','数字色',base)}${f.gradient?color('end','渐变终点',f.end):''}${color('glow','发光色',f.glow)}</div>
    ${f.gradient?slider('angle','渐变角度',360,'°'):''}${slider('power','外发光强度',100,'%')}${slider('blur','发光范围',48,' px')}
    ${f.blink&&!c.effects?'<p class="note">打开场景动效后冒号才会闪烁。</p>':''}</section>`;
}
function widgetStylePanel(c,id,styleTab='words'){
  const meta=wsMeta[id],layer=c.layers?.[id];
  if(!meta&&(!layer||!['text','countdown'].includes(layer.kind)))return '';
  const hasCustom=!!c.widgetStyles?.[id]&&Object.keys(c.widgetStyles[id]).length>0;
  if(layer){
    return `<div class="ws-block"><div class="parts-heading"><b>底板外观</b><button type="button" class="btn linklike" data-act="wsReset" data-item="${id}"${hasCustom?'':' hidden'}>${icon('undo',14)}清除底板</button></div>${wsSurface(c,id,true)}</div>`;
  }
  const activeTab=!meta.words?'surface':!meta.surface?'words':styleTab==='surface'?'surface':'words';
  const tabs=meta.words&&meta.surface?`<div class="segments inner-tabs ws-tabs"><button type="button" data-act="wsTab" data-tab="words" aria-pressed="${activeTab==='words'}">文字排版</button><button type="button" data-act="wsTab" data-tab="surface" aria-pressed="${activeTab==='surface'}">底板外观</button></div>`:'';
  const body=activeTab==='words'?wsTypography(c,id,meta):wsSurface(c,id,true);
  return `<div class="ws-block"><div class="parts-heading"><b>外观与排版</b><button type="button" class="btn linklike" data-act="wsReset" data-item="${id}"${hasCustom?'':' hidden'}>${icon('undo',14)}恢复默认</button></div>${tabs}${body}</div>`;
}
function extraInspector(v,id){
  const select=(prop,label,opts)=>`<label class="ws-select"><span>${label}</span><div class="select-box"><select data-layer-prop="${prop}" aria-label="${label}">${Object.entries(opts).map(([k,name])=>`<option value="${k}" ${v[prop]===k?'selected':''}>${name}</option>`).join('')}</select>${icon('v',15)}</div></label>`;
  const row=body=>`<div class="parts-heading extra-row">${body}</div>`;
  const button=(act,key,label,shape)=>`<button type="button" class="btn secondary" data-act="${act}" data-item="${key}">${icon(shape,16)}<span>${label}</span></button>`;
  const clip=isClip(v.kind),card=['ranking','pomodoro'].includes(v.kind);
  const opacity=slider('opacity',card?'底板不透明度':'不透明度',v,0,100,'%');
  const hues=row(color('tone',card?'底色':'主色',v)+color('accent',card?'强调色':'辅色',v)+(card?color('ink','文字',v):''));
  const round=slider('radius','圆角',v,0,card?80:160);
  const glow=slider('glow','光晕',v,0,56);
  const num=(key,label,lo,hi)=>`<label>${label}<input type="number" min="${lo}" max="${hi}" step="1" data-layer-prop="${key}" aria-label="${label}" value="${v[key]}"></label>`;
  if(clip){
    const video=v.kind==='video',can=video||!!globalThis.ImageDecoder;
    return `<div class="extra-buttons">
      ${button('replaceLayer',id,video?'更换视频':'更换 GIF','upload')}
      ${can?button('clipAction','toggle',v.playing?'暂停':'播放',v.playing?'pause':'play')+button('clipAction','restart','从头播放','undo'):''}</div>`+
      (can?row(check('loop','循环播放',v)+check('lock','等比缩放',v))+slider('speed','播放速度',v,25,300,'%'):
        check('lock','等比缩放',v)+'<p class="note">当前浏览器使用原生 GIF 播放，暂停、循环和调速需要支持逐帧解码的浏览器。</p>')+
      (video?slider('volume','输出音量',v,0,100,'%')+'<p class="note">预览默认静音。音量用于本地版直播输出，透明视频建议使用 WebM。</p>':'')+
      select('fit','填充方式',{contain:'完整显示',cover:'铺满并裁剪',fill:'拉伸填满'})+round+opacity;
  }
  if(v.kind==='border')return button('fitTarget',id,'贴合上方选定的参考区域','scan')+
    select('style','边框样式',{flow:'流光',gradient:'渐变',breathe:'呼吸灯',solid:'纯色'})+hues+
    slider('thickness','线宽',v,1,80)+round+glow+slider('speed','动画周期',v,1,30,' 秒')+opacity;
  if(v.kind==='vinyl')return row(check('always','始终旋转',v)+check('arm','显示唱臂',v))+
    '<p class="note">默认跟随正在播放的歌曲和封面。也可在「素材」里指定封面。</p>'+
    slider('speed','每圈用时',v,3,60,' 秒')+slider('labelSize','封面直径',v,20,96,'%')+hues+glow+opacity;
  if(v.kind==='spectrum')return `<div class="sound-picker"><b>声音来源</b><div class="extra-buttons">
    ${button('spectrumSource','system','共享声音','monitor')}${button('spectrumSource','mic','麦克风','voice')}
    ${button('spectrumSource','stop','断开','close')}</div><p class="note" data-audio-status></p>
    <p class="note">共享时勾选「共享音频」。声音只在浏览器分析，所有频谱共用同一音源。直播时保持控制台打开。</p></div>`+
    select('shape','频谱形状',{bars:'柱状',wave:'波形',ring:'环形'})+row(check('mirror','镜像显示',v))+
    slider('bars','频段数',v,8,64,'')+slider('gain','灵敏度',v,20,300,'%')+hues+glow+opacity;
  if(v.kind==='ranking')return select('metric','排名依据',{chat:'弹幕条数',gift:'礼物件数'})+
    slider('limit','显示人数',v,1,10,' 人')+row(check('bars','显示占比条',v)+check('showFace','显示装饰头像',v))+
    hues+round+opacity+
    '<p class="note">按昵称统计连接后收到的新消息。醒目留言计入弹幕，礼物按件数累计。重新发起连接或重启服务后清零。</p>'+
    button('clearRanking',id,'清空本场两个榜单','undo');
  if(v.kind==='pomodoro')return `<div class="extra-buttons">${button('tomatoAction','toggle',v.started?'暂停':v.elapsed?'继续':'开始',v.started?'pause':'play')}
    ${button('tomatoAction','skip','下一阶段','next')}${button('tomatoAction','reset','复位','undo')}</div>
    <div class="focus-settings">${num('focus','专注（分）',1,180)}${num('rest','短休（分）',1,90)}
    ${num('longRest','长休（分）',1,120)}${num('every','每几轮长休',2,12)}</div>
    <p class="note">专注和休息自动交替。修改时长会重新开始当前阶段，复位保留今天已经专注的时间。</p>`+
    row(check('showDaily','今日专注',v)+check('progress','进度条',v))+hues+row(color('restColor','休息强调色',v))+round+opacity;
  return '';
}

function cardControls(c){
  const pick=(k,label,choices)=>`<label class="ws-select"><span>${label}</span><div class="select-box"><select data-setting="${k}">${choices.map(([value,name])=>`<option value="${value}" ${value===c[k]?'selected':''}>${esc(name)}</option>`).join('')}</select>${icon('v',14)}</div></label>`;
  const alerts=['alerts',...Object.keys(c.layers).filter(id=>c.layers[id].kind==='alerts')];
  const flags={cardGift:'礼物',cardGuard:'上舰',cardSc:'醒目留言',cardFollow:'关注'};
  return `<button type="button" class="btn secondary full" data-act="cardStyle">${icon('palette',17)}自定义卡片外观</button>
    ${pick('cardInteractions','互动消息',[['off','只显示普通弹幕'],['same','与普通弹幕同款'],['alerts','跟随互动提醒外观']])}
    ${c.cardInteractions==='alerts'?pick('cardSource','跟随的组件',alerts.map(id=>[id,layerName(c,id)])):''}
    ${c.cardInteractions==='off'?'':`<div class="ws-pair">${Object.entries(flags).map(([k,name])=>`<label class="layer-check"><input type="checkbox" data-setting="${k}" ${c[k]?'checked':''}>${name}</label>`).join('')}</div>
      <p class="note">可独立接收互动消息。跟随外观时使用对应提醒的卡片样式，不会重复播放提示音。</p>`}
    <div class="ws-pair">${pick('cardAnchor','堆叠位置',[['tl','左上方'],['tr','右上方'],['bl','左下方'],['br','右下方']])}
    ${pick('cardMotion','入场动画',[['slide','滑入'],['fade','淡入'],['pop','弹出'],['none','无动画']])}</div>
    ${[['cardLimit','最多显示',1,16,' 张'],['cardDuration','停留时间',0,120,' 秒'],['cardGap','卡片间距',0,36,' px']].map(([k,label,min,max,unit])=>`<label class="layer-slide">${label}<input aria-label="${label}" type="range" min="${min}" max="${max}" value="${c[k]}" data-setting="${k}" data-unit="${unit}" style="--fill:${(c[k]-min)*100/(max-min)}%"><output id="${k}-val">${c[k]}${unit}</output></label>`).join('')}
    <p class="note">停留时间设为 0 可一直保留，空间不足时挤掉最早的消息。</p>`;
}
function detail(v,id,now,c,styleTab){
  if(id==='cards')return cardControls(c);
  if(v&&Object.hasOwn(extraTypes,v.kind))return extraInspector(v,id);
  if(id==='rolling'||id==='alerts')return '<button type="button" class="btn secondary full" data-act="effectSettings" data-tab="'+id+'">'+icon('adjust',17)+'设置'+widgetTypes[id].label+'</button>'+widgetStylePanel(c,id,styleTab);
  if(id==='lyrics'){
    const s=c.lyricsStyle,hasBg=s.bgOpacity>0,ws={...defaultWidgetStyle,...(c.widgetStyles?.lyrics||{})};
    const lh=ws.lineHeight>0?ws.lineHeight:1.26,ls=ws.letterSpacing>-90?ws.letterSpacing:0,gap=ws.rowGap>=0?ws.rowGap:18;
    const outline=ws.outline>=0?ws.outline:0,border=ws.border>=0?ws.border:0,shadow=ws.shadow>=0?ws.shadow:0;
    const fontOpts=Object.entries(cardFonts).map(([k,val])=>`<option value="${k}" ${ws.font===k?'selected':''}>${val[0]}</option>`).join('');
    const weightOpts=wsWeights.map(([k,val])=>`<option value="${k}" ${ws.weight===k?'selected':''}>${val}</option>`).join('');
    return `<div class="parts-heading"><label class="layer-check"><input type="checkbox" data-lyrics-bg ${hasBg?'checked':''}>显示颜色底</label><label class="layer-color">底色<input type="color" data-lyrics-prop="bgColor" value="${s.bgColor}" aria-label="底板颜色"></label></div>
      <label class="layer-slide">底色不透明度<input type="range" min="0" max="100" value="${s.bgOpacity}" data-lyrics-prop="bgOpacity" data-unit="%" style="--fill:${s.bgOpacity}%" aria-label="底色不透明度"><output>${s.bgOpacity}%</output></label>
      <label class="layer-slide">底板圆角<input type="range" min="0" max="48" value="${s.radius}" data-lyrics-prop="radius" data-unit=" px" style="--fill:${s.radius*100/48}%" aria-label="底板圆角"><output>${s.radius} px</output></label>
      <div class="parts-heading"><label class="layer-color">高亮色<input type="color" data-lyrics-prop="activeColor" value="${s.activeColor}" aria-label="高亮歌词颜色"></label><label class="layer-color">普通色<input type="color" data-lyrics-prop="color" value="${s.color}" aria-label="普通歌词颜色"></label></div>
      <label class="layer-slide">字号<input type="range" min="18" max="72" value="${s.fontSize}" data-lyrics-prop="fontSize" data-unit=" px" style="--fill:${(s.fontSize-18)*100/54}%" aria-label="歌词字号"><output>${s.fontSize} px</output></label>
      <div class="layer-align">${['左对齐','居中','右对齐'].map((name,i)=>`<button type="button" data-act="alignLyrics" data-align="${['left','center','right'][i]}" aria-pressed="${s.align===['left','center','right'][i]}">${name}</button>`).join('')}</div>
      <label class="layer-slide">文字阴影<input type="range" min="0" max="36" value="${s.shadow}" data-lyrics-prop="shadow" data-unit=" px" style="--fill:${s.shadow*100/36}%" aria-label="文字阴影"><output>${s.shadow} px</output></label>
      <div class="ws-block"><div class="parts-heading"><b>更多排版与边框</b><button type="button" class="btn linklike" data-act="wsReset" data-item="lyrics"${c.widgetStyles?.lyrics?'':' hidden'}>${icon('undo',14)}恢复默认</button></div>
        <div class="ws-pair"><label class="ws-select"><span>字体</span><div class="select-box"><select data-ws-prop="font" aria-label="字体">${fontOpts}</select>${icon('v',15)}</div></label>
        <label class="ws-select"><span>字重</span><div class="select-box"><select data-ws-prop="weight" aria-label="字重">${weightOpts}</select>${icon('v',15)}</div></label></div>
        ${ws.font==='local'?`<label class="ws-input"><span>本地字体名</span><input type="text" maxlength="60" data-ws-prop="fontName" value="${esc(ws.fontName)}" placeholder="例如 Microsoft YaHei"></label>`:''}
        ${wsRange('lineHeight','行间距',lh,1,2.4,.05,'',2)}${wsRange('letterSpacing','字间距',ls,-4,24,.5,' px',1)}${wsRange('rowGap','句间距',gap,0,32,1,' px')}
        ${wsRange('outline','文字描边',outline,0,8,1,' px')}${wsRange('border','边框宽度',border,0,8,1,' px')}${wsRange('shadow','底板阴影',shadow,0,48,1,' px')}
      </div>
      <p class="note">默认无底。勾选颜色底或调高下方「背景」高斯模糊可加上底板与磨砂效果。</p>`;
  }
  if(id==='game')return '<p class="note">拖动画面可移动，拉动边框或修改宽、高会等比缩放。比例可在「布局」里更改。请同步调整 OBS/B站直播姬的游戏源。</p>';
  if(id==='clock')return `<label class="layer-check"><input type="checkbox" data-setting="clockIcon" ${c.clockIcon?'checked':''}>显示时钟图标</label><div class="segments inner-tabs ws-tabs"><button type="button" data-key="clockMode" data-val="wall" aria-pressed="${c.clockMode==='wall'}">本地时钟</button><button type="button" data-key="clockMode" data-val="elapsed" aria-pressed="${c.clockMode==='elapsed'}">正计时</button></div>
    ${c.clockMode==='elapsed'?`<div class="pair"><button type="button" class="btn secondary" data-act="toggleTimer">${icon(c.timerStart?'pause':'play',16)}<span>${c.timerStart?'暂停计时':'开始计时'}</span></button><button type="button" class="btn secondary" data-act="zeroTimer">${icon('undo',16)}<span>归零</span></button></div>`:''}`+clockEffects(c)+widgetStylePanel(c,id,styleTab);
  if(id==='music')return `<div class="parts-heading"><label class="layer-check"><input type="checkbox" data-setting="album" ${c.album?'checked':''}>专辑封面</label><label class="layer-check"><input type="checkbox" data-setting="lyric" ${c.lyric?'checked':''}>显示单行歌词</label></div>
    ${c.album?`<div class="segments inner-tabs ws-tabs"><button type="button" data-key="albumStyle" data-val="square" aria-pressed="${c.albumStyle==='square'}">方形封面</button><button type="button" data-key="albumStyle" data-val="vinyl" aria-pressed="${c.albumStyle==='vinyl'}">旋转唱片</button></div>
      ${c.albumStyle==='vinyl'?`<label class="layer-slide">每圈时长<input type="range" min="3" max="60" data-setting="albumPeriod" data-unit=" 秒" value="${c.albumPeriod}" style="--fill:${(c.albumPeriod-3)/57*100}%"><output id="albumPeriod-val">${c.albumPeriod} 秒</output></label>`:''}`:''}
    <label class="ws-input"><span>无播放时的文案</span><input type="text" maxlength="42" data-setting="idleText" value="${esc(c.idleText)}" placeholder="暂无播放"></label>`+widgetStylePanel(c,id,styleTab);
  if(id==='title'||id==='nameTag'){
    const field=id==='title'?scenes[c.scene].field:'streamer';
    return `<label class="ws-input"><span>${id==='title'?'标题文字':'名牌文字'}</span><input type="text" maxlength="${id==='title'?80:32}" data-setting="${field}" value="${esc(c[field])}"></label>`+widgetStylePanel(c,id,styleTab);
  }
  if(id==='gallery')return '<button type="button" class="btn secondary full" data-act="gotoMedia" data-tab="gallery">'+icon('images',16)+'编辑此图集</button>'+widgetStylePanel(c,id,styleTab);
  if(id==='chat')return '<button type="button" class="btn secondary full" data-act="effectSettings" data-tab="style">'+icon('chat',16)+'弹幕显示设置</button>'+widgetStylePanel(c,id,styleTab);
  if(id==='avatar'){
    const opts=[...(document.documentElement.classList.contains('has-portrait')?[['default','使用原始立绘']]:[]),...(c.avatarFile?[['file','自定义立绘']]:[]),['obs','外部形象占位（保留背景）']];
    return `<label class="ws-select"><span>形象来源</span><div class="select-box"><select data-setting="avatar" aria-label="虚拟形象">${opts.map(([k,name])=>`<option value="${k}" ${c.avatar===k?'selected':''}>${name}</option>`).join('')}</select>${icon('v',15)}</div></label>
      <button type="button" class="btn secondary full" data-act="gotoMedia" data-tab="avatar">${icon('images',16)}<span>上传形象或调整缩放</span></button>`;
  }
  if(!v)return widgetStylePanel(c,id,styleTab);
  if(v.kind==='image')return `<div class="parts-heading">${check('lock','等比缩放',v,isLocked(c,id))}<button type="button" class="btn linklike" ${isLocked(c,id)?'disabled':''} data-act="replaceLayer" data-item="${id}">${icon('upload',16)}替换图片</button></div>
    ${slider('opacity','不透明度',v,0,100,'%')}<p class="note">图片保留透明通道。取消等比缩放后，可分别调整宽和高。</p>`;
  if(v.kind==='glass')return `${color('color','填充颜色',v)}${slider('opacity','不透明度',v,0,100,'%')}${slider('blur','高斯模糊',v,0,80)}
    <p class="note">可模糊下方的网页图片、文字和组件。直播软件里单独添加的游戏画面不受影响。</p>`;
  const running=v.deadline>now;
  const main=v.kind==='text'?`<label class="layer-wording">文字内容<textarea rows="2" data-layer-prop="text" maxlength="600" placeholder="输入要显示的文字">${esc(v.text)}</textarea></label>`:
    `<div class="layer-time"><label>倒计时长<input type="text" inputmode="text" data-duration value="${fmt(v.duration)}" maxlength="10" aria-label="倒计时长"></label>
    <button type="button" class="btn primary" data-act="runCountdown">${running?'暂停':remainingMs(v,now)===0?'重新开始':remainingMs(v,now)<v.duration*1000?'继续':'开始'}</button>
    <button type="button" class="btn secondary" data-act="resetCountdown">重置</button></div>
    <p class="note">输入分:秒或时:分:秒，也可直接填秒数。计时结束后停在 00:00。</p>`;
  const lh=v.lineHeight||(v.kind==='text'?1.22:1.10),ls=v.letterSpacing||0;
  const fontOpts=Object.entries(cardFonts).map(([k,val])=>`<option value="${k}" ${(v.font||'system')===k?'selected':''}>${val[0]}</option>`).join('');
  return `${main}
    <div class="parts-heading">${color('color','文字颜色',v)}${check('bold','粗体',v)}</div>
    <label class="ws-select"><span>字体</span><div class="select-box"><select data-layer-prop="font" aria-label="字体">${fontOpts}</select>${icon('v',15)}</div></label>
    ${v.font==='local'?`<label class="ws-input"><span>本地字体名</span><input type="text" maxlength="60" data-layer-prop="fontName" value="${esc(v.fontName||'')}" placeholder="例如 Microsoft YaHei"></label>`:''}
    ${slider('fontSize','字号',v,8,360)}
    <label class="layer-slide">行间距<input type="range" min="1" max="2.4" step="0.05" value="${lh}" data-layer-prop="lineHeight" data-unit="" style="--fill:${(lh-1)*100/1.4}%" aria-label="行间距"><output>${lh.toFixed(2)}</output></label>
    <label class="layer-slide">字间距<input type="range" min="-4" max="24" step="0.5" value="${ls}" data-layer-prop="letterSpacing" data-unit=" px" style="--fill:${(ls+4)*100/28}%" aria-label="字间距"><output>${ls.toFixed(1)} px</output></label>
    <div class="layer-align">${['左对齐','居中','右对齐'].map((name,i)=>`<button type="button" data-act="alignLayer" data-align="${['left','center','right'][i]}" aria-pressed="${v.align===['left','center','right'][i]}">${name}</button>`).join('')}</div>
    <div class="layer-style">${color('strokeColor','描边',v)}${slider('stroke','宽度',v,0,16)}</div>
    <div class="layer-style">${color('shadowColor','阴影',v)}${slider('shadow','模糊',v,0,48)}</div>
    ${widgetStylePanel(c,id,styleTab)}`;
}
export function effectSliders(c,id){
  const effect=c.widgetFX[id]||{};
  const knob=(prop,label,n,max)=>`<label class="layer-slide">${label}<input type="range" min="0" max="${max}" value="${n}" data-effect="${prop}" data-owner="${id}" aria-label="${esc(layerName(c,id))}${label}" style="--fill:${n*100/max}%"><output>${n} px</output></label>`;
  return `<div class="widget-filter"><div class="parts-heading"><b>高斯模糊</b><button type="button" class="btn linklike" data-act="clearFX" data-item="${id}">${icon('undo',15)}恢复默认</button></div>
    ${c.layers[id]?.kind==='glass'?'':knob('blur','背景',widgetBlur(c,id),80)}
    ${knob('soften','内容',effect.soften||0,48)}
    <p class="note">${layerKind(c,id)==='rolling'?'背景模糊只跟随每条文字移动。':['cards','alerts'].includes(layerKind(c,id))?'按卡片模糊。单独设过模糊的卡片优先使用自己的值。':''}背景仅作用于网页内的下层画面。内容模糊会柔化组件本身。</p></div>`;
}
const alignItems=[['left','靠左'],['center','水平居中'],['right','靠右'],['top','靠上'],['middle','垂直居中'],['bottom','靠下']];
function alignment(c,id){
  const targets=layerStack(c).filter(key=>key!==id&&!isHidden(c,key));
  return `<div class="align-tools">
    <label class="align-base"><span>对齐到</span><div class="select-box"><select id="alignBase" aria-label="对齐参考">
    <option value="canvas">整个画布</option>${targets.map(key=>`<option value="${key}">${esc(layerName(c,key))}</option>`).join('')}</select>${icon('v',14)}</div></label>
    <div class="align-actions">${alignItems.map(([edge,name])=>`<button type="button" data-act="alignWidget" data-edge="${edge}" title="${name}" aria-label="${name}">${icon('align'+edge[0].toUpperCase()+edge.slice(1),18)}</button>`).join('')}</div>
    <p class="note overlap-note" hidden></p></div>`;
}
export function layerInspector(c,id,now,styleTab='words'){
  const kind=layerKind(c,id),copy=isInstance(c,id),view=instanceConfig(c,id);
  const locked=isLocked(c,id),hidden=isHidden(c,id);
  const content=detail(copy?null:c.layers[id],copy?kind:id,now,view,styleTab);
  return `<div class="parts-heading"><b ${c.layerState?.[id]?.name?'translate="no"':''}>${esc(layerName(c,id))}</b>
    <button type="button" class="btn linklike" data-act="renameLayer" data-item="${id}" aria-label="重命名图层" title="重命名图层">${icon('pen',15)}</button>
    <button type="button" class="btn linklike" data-act="lookManager" data-item="${id}">${icon('palette',15)}外观预设</button>
    <button type="button" class="btn linklike" data-act="doneWidget">${icon('check',15)}完成</button></div>
    ${hidden||locked?`<p class="note">${hidden?'已隐藏，点击眼睛图标重新显示。':''}${locked?'解锁后可移动、缩放或调整图层顺序。':''}</p>`:alignment(c,id)}
    ${hidden||locked?'':`<button type="button" class="btn secondary full free-transform" data-act="freeTransform" title="自由变换 (T)">${icon('xform',16)}自由变换<kbd>T</kbd></button>`}
    <button type="button" class="btn secondary full projection-open" data-act="layerEffects" data-item="${id}">${icon('palette',16)}图层样式与投影${c.widgetFX[id]?.typeShadow||c.widgetFX[id]?.dropShadow?' · 已设置':''}</button>
    ${c.widgetFX[id]?.typeShadow||c.widgetFX[id]?.dropShadow?'<p class="note">精细投影优先。要启用下方的基础阴影，请在「图层样式与投影」中将对应投影恢复默认。</p>':''}
    <div class="style-transfer">
      <button type="button" class="btn secondary" data-act="copyStyle" title="复制样式 (Ctrl + Alt + C)">${icon('copy',15)}复制样式</button>
      <button type="button" class="btn secondary" data-act="pasteStyle" title="粘贴样式 (Ctrl + Alt + V)">${icon('paste',15)}粘贴样式</button>
    </div>
    ${content}
    ${kind==='alerts'?'<button type="button" class="btn secondary full" data-act="cardStyle">'+icon('palette',17)+'自定义卡片外观</button>':''}

    ${effectSliders(c,id)}
    <div class="part-coords">${Object.entries({x:'X',y:'Y',w:'宽',h:'高'}).map(([k,l])=>
      `<label>${l} <small>px</small><input type="number" aria-label="组件${l}" data-dim="${k}" min="${k==='w'||k==='h'?1:0}" step="1" ${locked||hidden?'disabled':''}></label>`).join('')}</div>
    <div class="part-ops">${[['lowerWidget','置底'],['downWidget','下移'],['upWidget','上移'],['raiseWidget','置顶'],['resetWidget','复位']].map(([name,label])=>`<button type="button" data-act="${name}" ${locked?'disabled':''}>${label}</button>`).join('')}</div>`;
}

// Delay the drag so an ordinary tap still opens the inspector, and short swipes scroll.
// The real list remains in place until release. Only the floating row and neighbours animate.
export function installLayerSorting(reorder){
  let hold,drag,animation,suppress;
  const rows=()=>Array.from(document.querySelectorAll('.layer-list [data-card]'));
  const controls=()=>document.getElementById('controls');
  function paint(){
    if(!drag)return;
    const d=drag,offset=d.startTop-d.list.getBoundingClientRect().top;
    const top=d.y-d.grab;
    d.ghost.style.top=top+'px';
    d.to=Math.max(0,Math.min(d.rows.length-1,Math.round((top-d.origin+offset)/d.step)));
    d.rows.forEach((node,i)=>{
      const shift=i===d.from?d.to-i:i>d.from&&i<=d.to?-1:i<d.from&&i>=d.to?1:0;
      node.style.transform=shift?'translateY('+(shift*d.step)+'px)':'';
    });
  }
  function autoScroll(){
    if(!drag)return;
    if(!drag.list.isConnected)return end(false);
    const scroller=controls();
    const nested=scroller.scrollHeight>scroller.clientHeight+1&&getComputedStyle(scroller).overflowY!=='visible';
    const view=nested?scroller.getBoundingClientRect():{top:document.querySelector('.mast').offsetHeight,bottom:innerHeight};
    const dy=drag.y<view.top+42?-1:drag.y>view.bottom-42?1:0;
    if(dy){
      (nested?scroller:window).scrollBy({top:dy*7,behavior:'instant'});
      paint();
    }
    animation=requestAnimationFrame(autoScroll);
  }
  function activate(){
    const d=hold;hold=null;
    if(!d?.row.isConnected)return;
    const list=d.row.parentElement,items=rows();
    if(items.length<2)return;
    const before=d.row.getBoundingClientRect(),scroller=controls();
    list.classList.add('order-active');
    const jump=d.row.getBoundingClientRect().top-before.top;
    if(jump)(scroller.scrollHeight>scroller.clientHeight+1?scroller:window).scrollBy({top:jump,behavior:'instant'});
    const rect=d.row.getBoundingClientRect();
    const ghost=d.row.cloneNode(true);
    ghost.removeAttribute('data-card');ghost.classList.add('layer-ghost');ghost.setAttribute('aria-hidden','true');
    ghost.inert=true;
    Object.assign(ghost.style,{top:rect.top+'px',left:rect.left+'px',width:rect.width+'px',height:rect.height+'px'});
    document.body.append(ghost);d.row.classList.add('sort-origin');
    const from=items.indexOf(d.row),origin=items[0].getBoundingClientRect().top;
    drag={...d,list,ghost,rows:items,from,to:from,grab:d.y-rect.top,origin,startTop:list.getBoundingClientRect().top,
      step:items[1].getBoundingClientRect().top-origin};
    try{list.setPointerCapture(d.pointer)}catch{}
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
      ghost.animate([{scale:'.98'},{scale:'1.025'},{scale:'1'}],{duration:195});
      if(d.touch)navigator.vibrate?.(10);
    }
    autoScroll();
  }
  function end(save){
    if(hold){clearTimeout(hold.timer);hold=null}
    if(!drag)return;
    const d=drag;drag=null;cancelAnimationFrame(animation);
    d.ghost.remove();d.row.classList.remove('sort-origin');d.list.classList.remove('order-active');
    for(const node of d.rows)node.style.transform='';
    if(d.list.hasPointerCapture(d.pointer))d.list.releasePointerCapture(d.pointer);
    suppress=performance.now()+300;
    if(save&&d.to!==d.from&&d.list.isConnected)reorder(d.row.dataset.card,d.to);
  }
  document.addEventListener('pointerdown',e=>{
    if(e.button!==0||!e.isPrimary||drag)return;
    const row=e.target.closest('.layer-list .choose-part')?.closest('[data-card]');
    if(!row||row.dataset.locked==='true')return;
    end(false);
    hold={row,pointer:e.pointerId,x:e.clientX,y:e.clientY,touch:e.pointerType==='touch',timer:setTimeout(activate,315)};
  });
  document.addEventListener('pointermove',e=>{
    if(hold?.pointer===e.pointerId&&Math.hypot(e.clientX-hold.x,e.clientY-hold.y)>7)end(false);
    if(drag?.pointer===e.pointerId){drag.y=e.clientY;paint();if(e.cancelable)e.preventDefault()}
  });
  document.addEventListener('touchmove',e=>{if(drag&&e.cancelable)e.preventDefault()},{passive:false});
  document.addEventListener('contextmenu',e=>{if(e.target.closest('.layer-list [data-card]'))e.preventDefault()});
  for(const type of ['pointerup','pointercancel','lostpointercapture'])document.addEventListener(type,e=>{
    if(hold?.pointer===e.pointerId||drag?.pointer===e.pointerId)end(type==='pointerup');
  });
  document.addEventListener('click',e=>{
    if(e.detail&&performance.now()<suppress&&e.target.closest('.layer-list')){
      e.preventDefault();e.stopImmediatePropagation();suppress=0;
    }
  },true);
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&drag){end(false);e.stopImmediatePropagation();e.preventDefault();return}
    const card=e.target.closest('.layer-list [data-card]');
    if(!card||!e.altKey||e.metaKey||e.ctrlKey||e.isComposing||e.target.closest('input,textarea,select,[contenteditable]')||!['ArrowUp','ArrowDown'].includes(e.key))return;
    e.preventDefault();e.stopImmediatePropagation();
    const items=rows(),to=items.indexOf(card)+(e.key==='ArrowUp'?-1:1);
    if(to>=0&&to<items.length)reorder(card.dataset.card,to,true);
  },true);
  window.addEventListener('blur',()=>end(false));
  window.addEventListener('resize',()=>end(false));
}
