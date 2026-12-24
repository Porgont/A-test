import {rollPresets,cardNames,esc,fmt,slideSize,slideIndex,ratios,widgetTypes,widgetInfo,layerTypes,layerStack,remainingMs,widgetOn,instanceConfig,isInstance,layerKind,isHidden,isLocked,scenes} from './core.mjs';
import {btn,tool,chevron,label,tip,line,number,select,toggle,range,row,segments,group} from './controls.mjs';
import {art,slotArt,mediaURL} from './stage.mjs';
import {icon} from './icons.mjs';
import {isClip,extraTypes,boardArts} from './widgets.mjs';
import {typeInspector} from './typography.mjs';
import {hasEffects} from './stylemodel.mjs';
const grip=icon('grip',18);
export const inspectorUi={query:''};
let layerFilter='';
export function layerName(c,id){
  const layer=c.layers[id],label=widgetInfo(c,id).label;
  return c.layerState?.[id]?.name||(layer?label+' '+id.split('-')[1]:label);
}
export function layerInfo(c,id){
  const v=c.layers[id];
  if(isInstance(c,id))return '独立图层';
  if(id==='game')return '等比缩放';
  if(id==='lyrics')return c.lyricsStyle?.bgOpacity?'颜色底 '+c.lyricsStyle.bgOpacity+'%':'';
  if(!v)return '';
  if(v.kind==='spectrum')return {bars:'柱状',wave:'波形',ring:'环形'}[v.shape]+' · '+v.bars+' 个频段';
  if(v.kind==='songtitle')return '跟随音乐同步';
  if(v.kind==='vinyl')return v.always?'始终旋转':'跟随播放';
  if(v.kind==='pomodoro')return (v.started?'进行中':'待机')+' · '+v.focus+' / '+v.rest+' 分';
  if(v.kind==='border')return {flow:'流光',breathe:'呼吸灯',solid:'纯色',gradient:'渐变'}[v.style]+' · '+v.thickness+' px';
  if(v.kind==='board')return '自定义公告'+(v.file?' · 自定义底图':'');
  if(v.kind==='sticker')return {triple:'一键三连',follow:'关注',like:'点赞',coin:'投币',fav:'收藏',charge:'充电',guard:'上舰',share:'分享',welcome:'欢迎'}[v.preset]||'徽章';
  if(v.kind==='ranking')return (v.metric==='chat'?'弹幕榜':'礼物榜')+' · 前 '+v.limit+' 名';
  if(isClip(v.kind))return (v.playing?'播放':'暂停')+' · '+v.speed+'%'+(v.loop?' · 循环':'');
  if(v.kind==='text')return v.text.trim().replace(/\s+/g,' ')||'空白文字';
  if(v.kind==='countdown')return fmt(v.duration);
  if(v.kind==='glass')return v.blur+' px · '+v.opacity+'%';
  return v.lock?'等比缩放':'自由缩放';
}
const sections=[
  ['直播互动',['chat','cards','rolling','ranking']],
  ['图片与视频',['image','gif','video','gallery','game']],
  ['音乐',['music','songtitle','lyrics','spectrum','vinyl']],
  ['时间',['clock','timer','countdown','pomodoro']],
  ['文字与装饰',['text','sticker','board','border','glass','title','nameTag','liveBadge']]
];
const stars=new Set();
try{for(const id of JSON.parse(localStorage.getItem('pugua.favoriteLayers')||'[]'))stars.add(id)}catch{}
const newItems=new Set(['sticker','board','cards','ranking']);
const seenNew=new Set();
try{for(const id of JSON.parse(localStorage.getItem('pugua.seenNew')||'[]'))seenNew.add(id)}catch{}
export function markLayerSeen(id){
  if(!newItems.has(id)||seenNew.has(id))return;
  seenNew.add(id);
  try{localStorage.setItem('pugua.seenNew',JSON.stringify([...seenNew]))}catch{}
}
function libThumb(id){
  const map={
    chat:'<rect x="6" y="7" width="36" height="6" rx="3" fill="currentColor" opacity=".8"/><rect x="6" y="17" width="28" height="6" rx="3" fill="currentColor" opacity=".5"/><rect x="6" y="27" width="34" height="6" rx="3" fill="currentColor" opacity=".32"/>',
    cards:'<rect x="6" y="8" width="36" height="10" rx="5" fill="currentColor" opacity=".75"/><rect x="6" y="22" width="30" height="10" rx="5" fill="currentColor" opacity=".42"/>',
    rolling:'<rect x="4" y="9" width="22" height="4" rx="2" fill="currentColor" opacity=".75"/><rect x="18" y="18" width="24" height="4" rx="2" fill="currentColor" opacity=".5"/><rect x="8" y="27" width="20" height="4" rx="2" fill="currentColor" opacity=".75"/>',
    ranking:'<rect x="6" y="20" width="9" height="12" rx="2" fill="currentColor" opacity=".45"/><rect x="19" y="10" width="10" height="22" rx="2" fill="currentColor" opacity=".85"/><rect x="33" y="16" width="9" height="16" rx="2" fill="currentColor" opacity=".6"/>',
    border:'<rect x="6" y="8" width="36" height="24" rx="5" fill="none" stroke="currentColor" stroke-width="3" opacity=".85"/>',
    spectrum:'<rect x="8" y="18" width="4" height="12" rx="2" fill="currentColor"/><rect x="15" y="10" width="4" height="20" rx="2" fill="currentColor" opacity=".85"/><rect x="22" y="14" width="4" height="16" rx="2" fill="currentColor" opacity=".7"/><rect x="29" y="8" width="4" height="22" rx="2" fill="currentColor"/><rect x="36" y="17" width="4" height="13" rx="2" fill="currentColor" opacity=".75"/>',
    vinyl:'<circle cx="24" cy="20" r="13" fill="none" stroke="currentColor" stroke-width="5" opacity=".7"/><circle cx="24" cy="20" r="4" fill="currentColor"/>',
    lyrics:'<rect x="10" y="9" width="28" height="4" rx="2" fill="currentColor" opacity=".32"/><rect x="6" y="17" width="36" height="6" rx="3" fill="currentColor" opacity=".9"/><rect x="10" y="27" width="26" height="4" rx="2" fill="currentColor" opacity=".32"/>',
    music:'<rect x="6" y="10" width="14" height="20" rx="4" fill="currentColor" opacity=".75"/><rect x="24" y="12" width="18" height="5" rx="2.5" fill="currentColor" opacity=".85"/><rect x="24" y="22" width="14" height="4" rx="2" fill="currentColor" opacity=".4"/>',
    pomodoro:'<circle cx="24" cy="20" r="12" fill="none" stroke="currentColor" stroke-width="3" opacity=".35"/><path d="M24 8a12 12 0 0 1 11 16" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
    clock:'<rect x="6" y="13" width="36" height="14" rx="5" fill="currentColor" opacity=".18" stroke="currentColor" stroke-width="1.5"/><circle cx="17" cy="20" r="2.2" fill="currentColor"/><circle cx="31" cy="20" r="2.2" fill="currentColor"/>',
    gallery:'<rect x="6" y="8" width="36" height="20" rx="4" fill="currentColor" opacity=".25" stroke="currentColor" stroke-width="1.5"/><circle cx="19" cy="32" r="2" fill="currentColor"/><circle cx="25" cy="32" r="2" fill="currentColor" opacity=".4"/><circle cx="31" cy="32" r="2" fill="currentColor" opacity=".4"/>',
    sticker:'<rect x="4" y="12" width="40" height="16" rx="8" fill="currentColor" opacity=".2" stroke="currentColor" stroke-width="1.5"/><circle cx="15" cy="20" r="3" fill="currentColor"/><circle cx="24" cy="20" r="3" fill="currentColor" opacity=".65"/><circle cx="33" cy="20" r="3" fill="currentColor" opacity=".4"/>',
    board:'<rect x="6" y="6" width="36" height="28" rx="4" fill="currentColor" opacity=".18" stroke="currentColor" stroke-width="1.5"/><rect x="11" y="11" width="16" height="4" rx="2" fill="currentColor" opacity=".8"/><rect x="11" y="19" width="26" height="3" rx="1.5" fill="currentColor" opacity=".5"/><rect x="11" y="25" width="20" height="3" rx="1.5" fill="currentColor" opacity=".4"/>'
  };
  return `<svg class="lib-thumb-svg" viewBox="0 0 48 40" aria-hidden="true">${map[id]||'<rect x="8" y="10" width="32" height="20" rx="5" fill="currentColor" opacity=".2" stroke="currentColor" stroke-width="1.5"/>'}</svg>`;
}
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
export function filterLayers(value=layerFilter){
  layerFilter=String(value||'').slice(0,36);
  const list=document.querySelector('.layer-list');if(!list)return;
  const term=layerFilter.trim().toLowerCase();
  let matches=0;
  for(const block of list.children){
    if(block.matches('.folder-block')){
      const title=(block.querySelector('.folder-title')?.textContent||'').toLowerCase();
      const folderMatch=!!term&&title.includes(term);
      let shown=0;
      for(const row of block.querySelectorAll('.part-card')){
        const text=(row.textContent+' '+(row.dataset.card||'')).toLowerCase();
        const ok=!term||folderMatch||text.includes(term);
        row.hidden=!ok;if(ok)shown++;
      }
      block.hidden=!!term&&!shown&&!folderMatch;
      if(!block.hidden)matches+=shown||1;
    }else if(block.matches('.part-card')){
      const text=(block.textContent+' '+(block.dataset.card||'')).toLowerCase();
      const ok=!term||text.includes(term);
      block.hidden=!ok;if(ok)matches++;
    }
  }
  const none=document.querySelector('.no-layer-matches');
  if(none)none.hidden=!term||matches>0;
}
export function filterInspector(value=inspectorUi.query){
  inspectorUi.query=String(value||'').slice(0,36);
  const fields=document.getElementById('partFields');if(!fields)return;
  const term=inspectorUi.query.trim().toLowerCase();
  const groups=[...fields.querySelectorAll('details.inspector-group')];
  let matches=0;
  for(const d of groups){
    const hay=(d.textContent+' '+[...d.querySelectorAll('input,select,textarea')].map(el=>el.getAttribute('aria-label')||'').join(' ')).toLowerCase();
    const ok=!term||hay.includes(term);
    d.hidden=!ok;
    if(term&&ok){d.open=true;d.dataset.searchOpen='1'}
    else if(!term&&d.dataset.searchOpen){delete d.dataset.searchOpen;d.open=openFolds.get(d.dataset.fold||d.querySelector('summary b')?.textContent)??d.open}
    if(ok)matches++;
  }
  const none=fields.querySelector('.inspector-no-match');
  if(none)none.hidden=!term||matches>0;
  if(term&&!groups.length){
    for(const sec of fields.querySelectorAll('.part-sec[data-toc-sec="detail"]')){
      const hay=(sec.textContent+' '+[...sec.querySelectorAll('input,select,textarea')].map(el=>el.getAttribute('aria-label')||'').join(' ')).toLowerCase();
      sec.hidden=!hay.includes(term);if(!sec.hidden)matches++;
    }
    if(none)none.hidden=matches>0;
  }
  if(!term){for(const sec of fields.querySelectorAll('.part-sec[data-toc-sec="detail"]'))sec.hidden=false}
}
export function setFoldersOpen(open){
  if(open)collapsedFolders.clear();
  for(const g of document.querySelectorAll('.folder-block[data-folder-block]')){
    const id=g.dataset.folderBlock;
    if(open)collapsedFolders.delete(id);else collapsedFolders.add(id);
  }
  try{globalThis.localStorage?.setItem('pugua.foldedFolders',JSON.stringify([...collapsedFolders]))}catch{}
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
      const existing=id==='game'&&count;
      const hint=existing?(isHidden(c,id)?'显示透明画布':'定位到已有的透明画布'):type.hint||'加入一个独立的'+type.label;
      const tag=(sections.find(([,ids])=>ids.includes(id))?.[0]||'')+' '+k;
      const badge=newItems.has(id)&&!seenNew.has(id)?'<em class="new-badge">新</em>':'';
      return `<div class="lib-option" data-terms="${(tag+' '+id+' '+type.label+' '+hint).toLowerCase()}">
        <button type="button" class="add-layer" data-act="addLayer" data-item="${id}" aria-label="${existing?hint:'添加'+type.label}" title="${hint}">
          <span class="layer-icon">${icon(type.icon,18)}</span><b>${type.label}</b>${badge}${count?`<small>${existing?(isHidden(c,id)?'显示':'定位'):'×'+count}</small>`:''}
        </button>
        <button type="button" class="lib-star" data-act="starLayer" data-item="${id}" aria-pressed="${pinned}" title="${pinned?'取消收藏':'收藏到常用'}" aria-label="${pinned?'取消收藏':'收藏'}${type.label}">${icon('star',15)}</button>
        <div class="lib-preview" aria-hidden="true">${libThumb(id)}<span>${type.label}</span></div>
      </div>`;
    }).join('')}</div></details>`:'').join('');
}
function groupPanel(c){
  return `<div class="group-panel">
    <div class="group-heading">
      <button class="btn linklike" type="button" data-act="newFolder" title="新建图层文件夹">${icon('plus',15)}新建文件夹</button>
      <button class="btn linklike" type="button" data-act="multiLayer" aria-pressed="false" title="多选图层以对齐、编组或自由变换">${icon('group',15)}多选</button>
      <button class="btn linklike" type="button" data-act="groupShelf" title="组合预设">${icon('layers',15)}预设 · ${c.groupPresets.length}</button>
      <button class="btn linklike" type="button" data-act="smartArrange" title="移动未锁定的浮动组件，尽量避免重叠">${icon('scan',15)}智能排列</button>
      ${c.groups.length?`<button class="btn linklike" type="button" data-act="expandFolders" title="展开全部图层文件夹">${icon('v',15)}展开文件夹</button>
      <button class="btn linklike" type="button" data-act="collapseFolders" title="收起全部图层文件夹">${icon('right',15)}收起文件夹</button>`:''}
    </div>
    <div class="batch-fields" hidden>
      <button type="button" class="btn secondary full" data-act="pasteStyle">${icon('paste',16)}粘贴样式</button>
      <div class="group-heading"><b id="batchCount"></b>
        <button class="btn linklike" type="button" data-act="freeTransform">自由变换</button>
        <button class="btn linklike" type="button" data-act="makeGroup">编组</button>
        <button class="btn linklike" type="button" data-act="removeFromFolder" data-item="">移出文件夹</button>
        <button class="btn linklike" type="button" data-act="saveGroup">存为预设</button>
        <button class="btn linklike" type="button" data-act="multiDone">完成</button>
      </div>
      <div class="align-actions">${alignItems.map(([edge,name])=>`<button type="button" data-act="batchAlign" data-edge="${edge}" title="${name}" aria-label="多选${name}">${icon('align'+edge[0].toUpperCase()+edge.slice(1),18)}</button>`).join('')}</div>
      <p class="note">按第一个选中的图层对齐。拖动画面里的选中项可一起移动，锁定或隐藏的图层留在原位。</p>
    </div></div>`;
}

export function layerRows(c,dockTab='layers'){
  const active=layerStack(c);
  const renderRow=(id,inFolder=false,stackIdx=active.indexOf(id))=>{
    const name=esc(layerName(c,id)),v=c.layers[id],hidden=isHidden(c,id),locked=isLocked(c,id);
    const preview=(v?.kind==='image'||v?.kind==='gif')?`<img alt="" src="${mediaURL('/media/'+v.file)}">`:
      v?.kind==='video'?`<video muted playsinline preload="metadata" src="${mediaURL('/media/'+v.file)}#t=0.1"></video>`:
      icon(widgetInfo(c,id).icon,19);
    const group=c.groups.find(g=>g.items.includes(id));
    const hint=[inFolder?'':group?.name,hidden?'已隐藏':'',locked?'已锁定':''].filter(Boolean).join(' · ')||layerInfo(c,id);
    const action=(act,ic,txt,attrs='')=>`<button type="button" class="btn tool" data-act="${act}" data-item="${id}" title="${txt}" aria-label="${attrs==='disabled'&&act==='copyWidget'?txt:txt+name}" ${attrs}>${icon(ic,16)}</button>`;
    return `<div class="part-card in-use${inFolder?' in-folder':''}" data-card="${id}" data-stack="${stackIdx}"${inFolder&&group?' data-parent-folder="'+esc(group.id)+'"':''} role="listitem" data-locked="${locked}" data-hidden="${hidden}">
      <button type="button" class="mark-part" data-act="markLayer" data-item="${id}" aria-label="多选${name}" aria-pressed="false">${icon('check',14)}</button>
      <button type="button" class="choose-part" data-act="pickWidget" data-item="${id}" aria-label="选择${name}" aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown" title="${locked?'已锁定位置和顺序':name+' · 长按拖动调整顺序'}">
        <span class="sort-grip">${grip}</span><span class="layer-icon">${preview}</span>
        <span class="part-caption"><b ${c.layerState?.[id]?.name?'translate="no"':''}>${name}</b>${hint?`<small ${v?.kind==='text'?'translate="no"':''}>${esc(hint)}</small>`:''}</span>
      </button>
      ${action('hideWidget',hidden?'eyeOff':'eye',hidden?'显示':'隐藏','aria-pressed="'+hidden+'"')}
      ${action('lockWidget',locked?'lock':'unlock',locked?'解锁':'锁定','aria-pressed="'+locked+'"')}
      ${id==='game'?action('copyWidget','copy','每个布局只能放一个透明画布。','disabled'):action('copyWidget','copy','复制')}
      ${action('toggleWidget','trash','移除',locked?'disabled':'')}
    </div>`;
  };
  const renderFolder=g=>{
    const members=active.filter(id=>g.items.includes(id));
    const idxs=members.map(id=>active.indexOf(id));
    const start=idxs.length?Math.min(...idxs):-1,end=idxs.length?Math.max(...idxs):-1;
    const folded=collapsedFolders.has(g.id),empty=!members.length;
    return `<section class="folder-block${folded?' is-folded':''}${empty?' is-empty':''}" data-folder-block="${g.id}" role="listitem">
      <div class="folder-card${folded?' is-folded':''}" data-folder="${g.id}" data-members="${esc(members.join(','))}" data-stack="${start}" data-stack-end="${end}">
        <button class="btn tool folder-fold" type="button" data-act="toggleFolder" data-item="${g.id}" aria-expanded="${!folded}" title="${folded?'展开文件夹':'收起文件夹'}" aria-label="${folded?'展开文件夹':'收起文件夹'}">${icon(folded?'right':'v',14)}</button>
        <div class="folder-title" title="${empty?'空文件夹：把图层拖到这里':folded?'长按拖动整个文件夹；展开后可单独拖动图层':'长按拖动整个文件夹'}">${icon('group',16)}<b translate="no">${esc(g.name)}</b><small>${members.length} 层</small></div>
        <button class="btn linklike" type="button" data-act="selectGroup" data-item="${g.id}" title="选中文件夹内全部图层" ${members.length?'':'disabled'}>全选</button>
        <button class="btn linklike" type="button" data-act="renameGroup" data-item="${g.id}" title="重命名文件夹" aria-label="重命名文件夹">${icon('pen',15)}重命名</button>
        <button class="btn linklike" type="button" data-act="ungroup" data-item="${g.id}" title="${empty?'删除空文件夹':'解散文件夹，保留其中图层'}">${empty?'删除':'解组'}</button>
      </div>
      ${folded||empty?'':`<div class="folder-members" role="group" aria-label="${esc(g.name)}">${members.map(id=>renderRow(id,true,active.indexOf(id))).join('')}</div>`}
    </section>`;
  };
  const shownFolders=new Set();
  const blocks=[];
  for(const g of c.groups)if(!active.some(id=>g.items.includes(id))){shownFolders.add(g.id);blocks.push(renderFolder(g))}
  for(const id of active){
    const g=c.groups.find(group=>group.items.includes(id));
    if(g){
      if(!shownFolders.has(g.id)){shownFolders.add(g.id);blocks.push(renderFolder(g))}
    }else blocks.push(renderRow(id,false));
  }
  const list=blocks.join('');
  const onLayers=dockTab!=='library';
  return `<div class="segments inner-tabs dock-tabs" role="tablist" aria-label="组件管理视图">
      <button type="button" data-act="dockTab" data-tab="layers" aria-pressed="${onLayers}">当前图层 <small>${active.length}</small></button>
      <button type="button" data-act="dockTab" data-tab="library" aria-pressed="${!onLayers}">组件库</button>
    </div>
    <div class="dock-pane" data-dock-pane="layers"${onLayers?'':' hidden'}>
      ${groupPanel(c)}
      <label class="library-search layer-search">${icon('search',16)}<input type="search" id="layerFilter" maxlength="36" value="${esc(layerFilter)}" placeholder="筛选当前图层，如 标题、弹幕" aria-label="筛选当前图层"></label>
      <div class="layer-list" role="list" aria-label="从上到下的图层">${list||'<p class="note">请切换到「组件库」添加一个组件。</p>'}</div>
      <p class="note no-layer-matches" hidden>没有匹配的图层，请换个关键词。</p>
      <div class="parts-heading layer-prefs"><label class="layer-check" title="移动时按住 Shift 暂停吸附"><input type="checkbox" id="snapLayers" checked>吸附辅助线</label>
        <button type="button" class="btn linklike" data-act="resetWidgets" title="仅复位未锁定的图层">${icon('undo',15)}恢复自动布局</button></div>
    </div>
    <div class="component-library" id="layerLibrary"${onLayers?' hidden':''}>
      <label class="library-search">${icon('search',17)}<input type="search" id="searchLayers" maxlength="48" value="${esc(query)}" placeholder="搜索组件，如 音乐、GIF" aria-label="搜索组件"></label>
      <div class="library-items">${libraryItems(c,active)}</div>
      <p class="note no-matches" hidden>没有匹配的组件，请试试其他关键词。</p>
    </div>`;
}
function slider(prop,label,v,low,high,unit=' px'){
  return `<label class="layer-slide">${label}<input type="range" min="${low}" max="${high}" value="${v[prop]}" data-layer-prop="${prop}" data-unit="${unit}"
    style="--fill:${(v[prop]-low)*100/(high-low)}%" aria-label="${label}"><output>${v[prop]}${unit}</output></label>`;
}
function check(prop,label,v,disabled=false){
  return `<label class="layer-check"><input type="checkbox" data-layer-prop="${prop}" ${v[prop]?'checked':''} ${disabled?'disabled':''}>${label}</label>`;
}
function extraInspector(v,id,c){
  const select=(prop,label,opts)=>`<label class="ws-select"><span>${label}</span><div class="select-box"><select data-layer-prop="${prop}" aria-label="${label}">${Object.entries(opts).map(([k,name])=>`<option value="${k}" ${v[prop]===k?'selected':''}>${name}</option>`).join('')}</select>${icon('v',15)}</div></label>`;
  const row=body=>`<div class="parts-heading extra-row">${body}</div>`;
  const button=(act,key,label,shape)=>`<button type="button" class="btn secondary" data-act="${act}" data-item="${key}">${icon(shape,16)}<span>${label}</span></button>`;
  const clip=isClip(v.kind);
  const text=(prop,label,max,placeholder='')=>`<label class="ws-input"><span>${label}</span><input type="text" maxlength="${max}" data-layer-prop="${prop}" aria-label="${label}" value="${esc(v[prop]||'')}" placeholder="${placeholder}"></label>`;
  if(clip){
    const video=v.kind==='video',can=video||!!globalThis.ImageDecoder;
    const thumb=video?`<div class="media-thumb-card checker"><video muted playsinline preload="metadata" src="${mediaURL('/media/'+v.file)}#t=0.1"></video></div>`:
      `<div class="media-thumb-card checker"><img alt="" src="${mediaURL('/media/'+v.file)}"></div>`;
    return thumb+`<div class="extra-buttons">
      ${button('replaceLayer',id,video?'更换视频':'更换 GIF','upload')}
      ${can?button('clipAction','toggle',v.playing?'暂停':'播放',v.playing?'pause':'play')+button('clipAction','restart','从头播放','undo'):''}</div>`+
      (can?row(check('loop','循环播放',v)+check('lock','等比缩放',v))+slider('speed','播放速度',v,25,300,'%'):
        check('lock','等比缩放',v)+'<p class="note">当前浏览器使用原生 GIF 播放，暂停、循环和调速需要支持逐帧解码的浏览器。</p>')+
      (video?slider('volume','输出音量',v,0,100,'%')+'<p class="note">预览默认静音。音量用于本地版直播输出，透明视频建议使用 WebM。</p>':'')+
      select('fit','填充方式',{contain:'完整显示',cover:'铺满并裁剪',fill:'拉伸填满'});
  }
  if(v.kind==='border')return button('fitTarget',id,'贴合上方选定的参考区域','scan')+
    select('style','边框样式',{flow:'流光',gradient:'渐变',breathe:'呼吸灯',solid:'纯色'})+
    slider('speed','动画周期',v,1,30,' 秒');
  if(v.kind==='vinyl')return row(check('always','始终旋转',v)+check('arm','显示唱臂',v))+
    toggle('pinCover','固定封面，不跟随歌曲切换',c)+
    '<p class="note">默认跟随正在播放的歌曲和封面。开启固定封面后，使用「素材管理」中的默认专辑封面。</p>'+
    slider('speed','每圈用时',v,3,60,' 秒')+slider('labelSize','封面直径',v,20,96,'%');
  if(v.kind==='spectrum')return `<div class="sound-picker"><b>声音来源</b><div class="extra-buttons">
    ${button('spectrumSource','system','共享声音','monitor')}${button('spectrumSource','mic','麦克风','voice')}
    ${button('spectrumSource','stop','断开','close')}</div><p class="note" data-audio-status></p>
    <p class="note">共享时勾选「共享音频」。声音只在浏览器分析，所有频谱共用同一音源。直播时保持控制台打开。</p></div>`+
    select('shape','频谱形状',{bars:'柱状',wave:'波形',ring:'环形'})+row(check('mirror','镜像显示',v))+
    slider('bars','频段数',v,8,64,'')+slider('gain','灵敏度',v,20,300,'%');
  if(v.kind==='ranking')return select('metric','排名依据',{chat:'弹幕条数',gift:'礼物件数'})+
    slider('limit','显示人数',v,1,10,' 人')+
    row(check('bars','显示占比条',v)+check('showFace','显示头像',v))+
    row(check('showRank','显示名次',v)+check('showUnit','显示单位',v))+
    row(check('podium','前三名配色',v)+check('squareFace','方形头像',v))+
    row(check('showHeader','显示顶部标题栏',v))+
    (v.showHeader!==false?text('heading','榜单标题',24,v.metric==='chat'?'弹幕榜':'礼物榜')+text('subtitle','右上角文字',16,'本场'):'')+
    text('emptyText','空榜提示文字',40,'等待本场第一条弹幕 / 礼物')+
    '<p class="note">按昵称统计连接后收到的新消息。醒目留言计入弹幕，礼物按件数累计。重新发起连接或重启服务后清零。</p>'+
    button('clearRanking',id,'清空本场两个榜单','undo');
  if(v.kind==='sticker')return select('preset','徽章样式',{triple:'一键三连',follow:'+ 关注',like:'点赞',coin:'投币',fav:'收藏',charge:'充电',guard:'上舰',share:'分享',welcome:'欢迎光临'})+
    select('frame','外观风格',{pill:'胶囊底板',card:'卡片底板',bare:'纯图标文字'})+
    select('motion','微动效',{wave:'依次点亮',pulse:'轻呼吸',float:'轻摇摆',none:'无动画'})+
    slider('speed','动效周期',v,1,12,' 秒')+
    row(check('showText','显示文字',v))+
    (v.showText?text('label','自定义文字',20,'留空使用默认文案'):'')+
    '<p class="note">配色、圆角、不透明度与发光请在「文字与图层效果 → 图层」中调整。</p>';
  if(v.kind==='board'){
    const hasBg=!!(v.file||v.builtin);
    const active=v.file?'':v.builtin||'';
    const artBtns=`<button type="button" class="board-art-btn" data-act="setBoardArt" data-item="" aria-pressed="${!hasBg}"><span class="board-art-none">无</span></button>`+
      boardArts.map(a=>`<button type="button" class="board-art-btn" data-act="setBoardArt" data-item="${a.id}" aria-pressed="${active===a.id}" title="${a.name}"><img src="${globalThis.__puguaResources?.['/art/board-'+a.id+'.png']||'./art/board-'+a.id+'.png'}" alt="${a.name}"><span>${a.name}</span></button>`).join('');
    return row(check('showHeader','显示顶部标题栏',v)+check('showIcon','显示左侧图标',v))+
      (v.showHeader!==false?text('heading','公告标题',32,'直播公告'):'')+
      `<label class="layer-wording">公告内容<textarea rows="4" data-layer-prop="content" maxlength="600" placeholder="输入直播公告，支持换行">${esc(v.content||'')}</textarea></label>`+
      `<div class="board-art-field"><span>内置背景</span><div class="board-art-grid">${artBtns}</div></div>`+
      `<div class="extra-buttons">${button('uploadBoardBg',id,v.file?'更换背景图':'上传背景图','upload')}${hasBg?button('clearBoardBg',id,'清除背景','undo'):''}</div>`+
      (hasBg?select('fit','背景填充',{cover:'铺满裁剪',contain:'完整显示',fill:'拉伸填满'})+
        slider('bgAlpha','背景图不透明度',v,0,100,'%')+
        slider('scrim','文字蒙层',v,0,85,'%'):'')+
      '<p class="note">字体、字号、颜色与描边在下方「文字排版」调整；底板预设、圆角、边框、模糊与投影在「文字与图层效果 → 底板」调整。上传的背景图会随 JSON 备份与独立 HTML 一并保存。</p>';
  }
  if(v.kind==='pomodoro'){
    const num=(key,label,lo,hi)=>`<label>${label}<input type="number" min="${lo}" max="${hi}" step="1" data-layer-prop="${key}" aria-label="${label}" value="${v[key]}"></label>`;
    return `<div class="extra-buttons">${button('tomatoAction','toggle',v.started?'暂停':v.elapsed?'继续':'开始',v.started?'pause':'play')}
    ${button('tomatoAction','skip','下一阶段','next')}${button('tomatoAction','reset','复位','undo')}</div>
    <div class="focus-settings">${num('focus','专注（分）',1,180)}${num('rest','短休（分）',1,90)}
    ${num('longRest','长休（分）',1,120)}${num('every','每几轮长休',2,12)}</div>
    <p class="note">专注和休息自动交替。修改时长会重新开始当前阶段，复位保留今天已经专注的时间。</p>`+
    row(check('showRound','显示轮次',v)+check('showDaily','今日专注',v))+
    row(check('progress','进度条',v))+
    text('focusLabel','专注阶段名称',16,'专注')+
    text('restLabel','短休阶段名称',16,'短休息')+
    text('longLabel','长休阶段名称',16,'长休息');
  }
  return '';
}

// Each inspector is attached to the selected instance, including copies.
function identities(c,keys,titled=true){
  const labels=['显示昵称','显示 B 站头像','显示房管、大航海等头衔','显示粉丝牌和等级'];
  return (titled?'<div class="parts-heading"><b>观众信息</b></div>':'')+keys.map((k,i)=>toggle(k,labels[i],c)).join('');
}
const openFolds=new Map();
const collapsedFolders=new Set();
try{for(const id of JSON.parse(globalThis.localStorage?.getItem('pugua.foldedFolders')||'[]'))collapsedFolders.add(id)}catch{}
try{for(const [key,open] of JSON.parse(globalThis.localStorage?.getItem('pugua.inspectorFolds')||'[]'))openFolds.set(key,!!open)}catch{}
export function toggleFolder(id){
  if(collapsedFolders.has(id))collapsedFolders.delete(id);
  else collapsedFolders.add(id);
  try{globalThis.localStorage?.setItem('pugua.foldedFolders',JSON.stringify([...collapsedFolders]))}catch{}
}
if(globalThis.document)document.addEventListener('toggle',e=>{
  const d=e.target;
  if(d?.matches?.('details.inspector-group')){
    const key=d.dataset.fold||d.querySelector('summary b')?.textContent;
    if(key){
      openFolds.set(key,d.open);
      try{globalThis.localStorage?.setItem('pugua.inspectorFolds',JSON.stringify([...openFolds]))}catch{}
    }
  }
},true);
function fold(title,body,open=false,scope=''){
  const key=scope?scope+':'+title:title;
  const isOpen=openFolds.has(key)?openFolds.get(key):open;
  return `<details class="inspector-group" data-fold="${esc(key)}"${isOpen?' open':''}><summary>${icon('v',15)}<b>${title}</b></summary><div class="inspector-group-body">${body}</div></details>`;
}
function chatSection(c){
  const viewers=identities(c,['showUser','showFaces','showTitles','showMedals'],false)+
    (c.showFaces?toggle('showIcons','缺少头像时显示备用图标',c):'')+
    (c.showFaces&&c.showIcons?`<div class="media-row slot-row chat-fallback">
      <button type="button" class="media-thumb" data-act="uploadSlot" data-slot="chatIcon" title="更换备用头像">${slotArt(c,'chatIcon')||icon('picture')}</button>
      <span>${c.imageSlots.chatIcon?'自定义备用头像':'默认动物头像'}</span>
      ${c.imageSlots.chatIcon?tool('cropSlot','scan','调整裁剪','data-slot="chatIcon"'):''}
      ${tool('uploadSlot','upload','更换备用头像','data-slot="chatIcon"')}
      ${tool('resetSlot','undo','重置备用头像','data-slot="chatIcon" '+(c.imageSlots.chatIcon?'':'disabled'))}
    </div>`:'')+
    (c.showFaces?'<p class="note">没有头像或图片加载失败时，默认只显示文字。打开备用图标后可上传自己的图片。</p>':'');
  const look=select('chatFaceShape','头像形状',[['circle','圆形'],['rounded','圆角方形'],['square','方形']],c.chatFaceShape)+
    toggle('chatTagPill','胶囊形头衔与粉丝牌',c)+
    select('chatRowStyle','消息样式',[['flat','普通列表'],['bubble','独立气泡']],c.chatRowStyle)+
    (c.chatRowStyle==='bubble'?`<div class="chat-bubble-fields">
      <div class="parts-heading"><span>气泡底色</span><div class="extra-buttons"><input type="color" data-setting="chatRowBg" aria-label="气泡底色" value="${c.chatRowBg||(c.skin==='night'?'#1a2f56':'#ffffff')}"><button type="button" class="btn linklike" data-act="resetChatRowBg" ${c.chatRowBg?'':'disabled'}>默认</button></div></div>
      ${range('chatRowAlpha','气泡不透明度',c,0,100,'%')}
      ${range('chatRowRadius','气泡圆角',c,0,120,' px')}
      ${range('chatRowGap','气泡间距',c,0,48,' px')}
      ${range('chatRowPadY','上下内边距',c,0,28,' px')}
      ${range('chatRowPadX','左右内边距',c,0,40,' px')}
      ${range('chatRowBlur','气泡高斯模糊',c,0,40,' px')}
      <div class="ws-pair"><label class="layer-check"><input type="checkbox" data-setting="chatRowBorder" ${c.chatRowBorder?'checked':''}>气泡描边</label><label class="layer-check"><input type="checkbox" data-setting="chatRowShadow" ${c.chatRowShadow?'checked':''}>气泡阴影</label></div>
      ${c.chatRowBorder?range('chatRowBorderW','描边宽度',c,1,12,' px')+`<div class="parts-heading"><span>描边颜色</span><div class="extra-buttons"><input type="color" data-setting="chatRowBorderColor" aria-label="气泡描边颜色" value="${c.chatRowBorderColor||(c.skin==='night'?'#8cb9ff':'#ffffff')}"><button type="button" class="btn linklike" data-act="resetChatRowBorder" ${c.chatRowBorderColor?'':'disabled'}>默认</button></div></div>`:''}
    </div>`:'');
  const rules=(c.showMedals?range('chatMinMedal','粉丝牌最低等级',c,0,999,' 级'):'')+
    toggle('showGift','列表显示礼物、上舰和关注',c)+
    select('chatOrder','消息排序',[['bottom','最新在底部'],['top','最新在顶部']],c.chatOrder)+
    range('maxLines','最多显示',c,1,16,' 条')+
    select('expire','自动淡出',[[0,'保持显示'],[15,'15 秒'],[30,'30 秒'],[60,'1 分钟'],[180,'3 分钟']],c.expire);
  return fold('观众信息',viewers,true,'chat')+fold('气泡与头像外观',look,false,'chat')+fold('排序与过滤',rules,false,'chat');
}
function rollSection(c,id){
  const manual=!!c.widgets[id];
  const preset=Object.keys(rollPresets).find(k=>Object.entries(rollPresets[k]).every(([key,v])=>(manual&&key==='rollArea')||c[key]===v));
  return group('快捷预设',segments('rollPreset',[['quiet','安静'],['normal','标准'],['lively','热闹']],preset,true)+
    '<p class="note">预设调整速度、行数和自动范围，不改变图层显隐或手动位置。</p>',
    btn('previewRoll','play','试播一条','linklike','仅在编辑器中试播',isHidden(c,id)?'disabled':''))+
    range('rollSpeed','移动速度',c,60,480,' px/s',5)+range('rollDensity','最多同时显示',c,1,10,' 行')+
    (manual?btn('rollReset','undo','恢复跟随主画面','secondary full','恢复跟随主画面',isLocked(c,id)?'disabled':''):range('rollArea','主画面顶部范围',c,10,100,'%'))+
    line+
    identities(c,['rollNames','rollFaces','rollTitles','rollMedals'])+
    toggle('rollGifts','同时滚动礼物等互动消息',c)+
    '<p class="note">请在「文字排版」中调整字体、字号、描边和弹幕原色。不透明度和高斯模糊在「文字与图层效果」中。</p>'+line+
    toggle('rollSafe','留出不显示弹幕的区域',c)+
    (c.rollSafe?`<p class="note">用虚线框避开小地图、准星或人物。各数值相对于全屏弹幕区域，虚线只在编辑时可见。</p>`+
    row(number('safeX','左边距 (%)',c,0,95),number('safeY','上边距 (%)',c,0,95))+
    row(number('safeW','宽度 (%)',c,5,100-c.safeX),number('safeH','高度 (%)',c,5,100-c.safeY)):'');
}
function cardSection(c,kind,rank,id){
  const active=Object.hasOwn(cardNames,kind)?kind:'message';
  const opt=c.cardOptions[active],name=cardNames[active];
  const choices=(prop,txt,values)=>`<label class="field">${label(txt)}<div class="select-box"><select data-card-option="${prop}">${values.map(([v,txt])=>`<option value="${v}" ${opt[prop]===v?'selected':''}>${txt}</option>`).join('')}</select>${chevron()}</div></label>`;
  const filters=Object.entries(cardNames).map(([type,text])=>
    `<label class="layer-check"><input type="checkbox" data-card-on="${type}" ${c.cardOptions[type].on?'checked':''}>${text}</label>`).join('');
  const main=`<div class="parts-heading"><b>显示的消息类型</b></div>
    <div class="ws-pair card-filters">${filters}</div>
    <p class="note">可同时勾选多类消息，切换下方标签分别调整每种消息的停留时间、动画、提示音和外观。</p>`+
    segments('alertKind',Object.entries(cardNames),active,true,'event-tabs')+
    `<label class="toggle-line"><span>显示${name}</span><span class="switch"><input type="checkbox" role="switch" data-card-option="on" ${opt.on?'checked':''}><i></i></span></label>`+
    row(`<label class="field">${label('停留时间 (秒)')}<input type="number" min="0" max="120" step="1" data-card-option="seconds" value="${opt.seconds}"></label>`,
    choices('motion','入场动画',[['slide','滑入'],['pop','弹出'],['fade','淡入'],['none','无动画']]))+
    (active==='guard'?group('试播等级',segments('trialRank',[['3','舰长'],['2','提督'],['1','总督']],String(rank),true)):'')+
    btn('previewAlert','play','试播'+name,'secondary full','仅在编辑器内试播',!isHidden(c,id)&&opt.on?'':'disabled')+
    `<p class="note">停留时间设为 0 可一直保留，空间不足时挤掉最早的消息。${!isHidden(c,id)&&opt.on?'试播仅在控制台显示，不会发到直播画面。':'试播前请显示此图层，并勾选当前消息类型。'}${active==='gift'?'连续收到同一观众的相同礼物时，数量会累加。':active==='sc'?'最新一条醒目留言会置顶并显示倒计时。':''}</p>`;
  const stackAndSound=choices('sound','提示音',[['off','静音'],['light','轻响'],['bell','风铃'],['rise','上行音阶'],['custom','自定义音频']])+
    (opt.sound==='custom'?`<div class="extra-buttons">${btn('uploadChime','upload',opt.chimeFile?'更换音频':'上传音频','secondary','上传本地 MP3/WAV/OGG/WebM（≤2 MB）')}${opt.chimeFile?btn('clearChime','trash','清除音频','linklike'):''}</div><p class="note">${opt.chimeFile?'已绑定自定义提示音（'+esc(opt.chimeFile.slice(0,8))+'…）。':'请上传不超过 2 MB 的音频文件（仅本地版生效）。'}</p>`:'')+
    range('cardVolume','提示音音量',c,0,100,'%')+
    select('cardAnchor','堆叠位置',[['tl','左上方'],['tr','右上方'],['bl','左下方'],['br','右下方']],c.cardAnchor)+
    range('cardLimit','最多同时显示',c,1,16,' 张')+
    range('cardHeight','单张卡片高度',c,56,360,' px')+
    range('cardGap','卡片间距',c,0,36,' px');
  const filtersAndText=row(number('cardMinPrice','SC 最低金额 (¥)',c,0,10000),number('cardMinGift','礼物最少数量',c,1,10000))+
    `<label class="ws-input"><span>礼物动词</span><input type="text" maxlength="16" data-setting="giftVerb" value="${esc(c.giftVerb||'')}" placeholder="送出"></label>`+
    `<label class="ws-input"><span>上舰动词</span><input type="text" maxlength="16" data-setting="guardVerb" value="${esc(c.guardVerb||'')}" placeholder="开通了"></label>`+
    `<label class="ws-input"><span>关注提示语</span><input type="text" maxlength="32" data-setting="followText" value="${esc(c.followText||'')}" placeholder="关注了直播间"></label>`+
    '<p class="note">卡片过多时优先保留醒目留言。下方可调整所选消息类型的排版、图标和显示信息。</p>'+
    tip('实时连接或开放平台收到互动事件时才会显示礼物、上舰等互动。网页转发和独立浏览器仅提供弹幕。提示音默认关闭，开启后请在直播软件里检查网页音量。');
  return fold('消息类型与规则',main,true,'cards')+fold('堆叠与提示音',stackAndSound,false,'cards')+fold('门槛与文案',filtersAndText,false,'cards');
}
// Both locations edit the same scene settings. Only one inspector is mounted at a time.
export function canvasRatio(c){
  return `<label class="field"><span class="field-label">透明画布比例</span><div class="select-box">
    <select id="gameRatio" data-setting="gameRatio" ${isLocked(c,'game')?'disabled':''}>${ratios.map(k=>`<option value="${k}" ${c.gameRatio===k?'selected':''}>${k==='custom'?'自定义':k}</option>`).join('')}</select>${icon('v',16)}</div></label>`;
}
export function canvasAppearance(c){
  const dim=(key,name)=>`<label class="field"><span class="field-label">${name}</span><input type="number" id="${key}" data-setting="${key}" min="1" max="10000" step="1" value="${c[key]}" ${isLocked(c,'game')?'disabled':''}></label>`;
  return `${c.gameRatio==='custom'?`<div class="pair">${dim('gameW','画面宽比')}${dim('gameH','画面高比')}</div>`:''}
    <label class="toggle-line"><span>透明画布边框</span><span class="switch"><input type="checkbox" role="switch" data-setting="gameBorder" ${c.gameBorder?'checked':''}><i></i></span></label>
    <label class="range field"><span class="field-label"><span>透明画布圆角</span><output id="gameRadius-val">${c.gameRadius} px</output></span>
      <input type="range" min="0" max="540" data-setting="gameRadius" data-unit=" px" value="${c.gameRadius}" style="--fill:${c.gameRadius/540*100}%"></label>`;
}
function galleryInspector(c,now){
  const size=slideSize(c),index=slideIndex(c,now),last=c.galleryItems.length-1;
  const tool=(act,glyph,title,attrs)=>`<button type="button" class="btn tool" data-act="${act}" title="${title}" aria-label="${title}" ${attrs}>${icon(glyph,16)}</button>`;
  return `<section class="gallery-editor">
    <div class="pair"><button type="button" class="btn primary" data-act="uploadImages">${icon("plus",16)}<span>添加图片</span></button>
      <button type="button" class="btn secondary" data-act="resetGallery">${icon("undo",16)}<span>内置图集</span></button></div>
    <label class="layer-check"><input type="checkbox" data-setting="galleryPause" ${c.galleryPause?'checked':''}>暂停轮播，保留当前图片</label>
    <label class="layer-slide">切换间隔<input type="range" aria-label="切换间隔" data-setting="seconds" min="2" max="240" value="${c.seconds}" data-unit=" 秒" style="--fill:${(c.seconds-2)/238*100}%"><output id="seconds-val">${c.seconds} 秒</output></label>
    <div class="segments inner-tabs ws-tabs">${[['cover','填充裁切'],['contain','完整显示']].map(([v,name])=>`<button type="button" data-key="fit" data-val="${v}" aria-pressed="${c.fit===v}">${name}</button>`).join('')}</div>
    <div class="parts-heading"><span><span>当前图集窗口</span> <span class="gallery-size">${size.w} × ${size.h} px</span></span><small>${last+1} / 24</small></div>
     <div class="media-list">${c.galleryItems.map((m,i)=>`<div class="media-row" draggable="true" data-index="${i}"><button type="button" data-act="showImage" data-i="${i}" class="media-thumb" aria-current="${index===i}" title="立即展示这张图片" aria-label="展示第 ${i+1} 张">${art(m,c.fit,c)}</button>
      <span>${String(i+1).padStart(2,'0')}</span>
      ${tool('cropGallery','scan','调整裁剪',`data-i="${i}"`)}
      ${tool('replaceGallery','upload','替换图片',`data-i="${i}"`)}
      ${tool('previousImage','left','向前移动',`data-i="${i}" ${i===0?'disabled':''}`)}
      ${tool('nextImage','right','向后移动',`data-i="${i}" ${i===last?'disabled':''}`)}
      ${tool('removeImage','trash',last?'从图集中移除':'请先添加另一张图片，或在组件中移除此图集。',`data-i="${i}" ${last?'':'disabled'}`)}</div>`).join('')}</div>
      <p class="note">点击缩略图立即展示，拖动行可排序。最多 24 张，每张不超过 12 MB。</p>
  </section>`;
}
function detail(v,id,now,c,owner,type,rank){
  if(id==='cards')return cardSection(c,type,rank,owner);
  if(v&&Object.hasOwn(extraTypes,v.kind))return extraInspector(v,id,c);
  if(id==='rolling')return rollSection(c,owner);
  if(id==='lyrics')return select('lyricsMode','显示内容',[['both','双语 / 全部'],['main','仅主歌词'],['sub','仅副歌词 / 翻译']],c.lyricsMode)+
    toggle('lyricsHideIdle','无歌词时隐藏',c)+
    range('lyricsFade','上下渐隐范围',c,0,35,'%')+
    range('lyricsActiveScale','当前行放大',c,100,145,'%')+
    range('lyricsDimOpacity','非当前行透明度',c,10,90,'%');
  if(id==='liveBadge')return `<label class="ws-input"><span>状态文字</span><input type="text" maxlength="20" data-setting="badgeText" value="${esc(c.badgeText||'')}" placeholder="${c.scene==='end'?'END':'LIVE'}"></label>`+
    toggle('badgeDot','显示圆点',c)+
    (c.badgeDot?`<div class="parts-heading"><span>圆点颜色</span><div class="extra-buttons"><input type="color" data-setting="badgeDotColor" aria-label="圆点颜色" value="${c.badgeDotColor||'#ffffff'}"><button type="button" class="btn linklike" data-act="resetBadgeDot" ${c.badgeDotColor?'':'disabled'}>默认</button></div></div>`:'');
  if(id==='game')return canvasRatio(c)+canvasAppearance(c)+'<p class="note">每个布局只能放一个透明画布。拖动可移动，拉动边框可等比缩放。请同步调整 OBS/B站直播姬中下层画面的位置和大小。</p>';
  if(id==='clock')return `<div class="ws-pair"><label class="layer-check"><input type="checkbox" data-setting="clockIcon" ${c.clockIcon?'checked':''}>显示时钟图标</label><label class="layer-check"><input type="checkbox" data-setting="clock24" ${c.clock24?'checked':''}>24 小时制</label></div>`+
    `<div class="ws-pair"><label class="layer-check"><input type="checkbox" data-setting="clockSeconds" ${c.clockSeconds?'checked':''}>显示秒</label><label class="layer-check"><input type="checkbox" data-setting="clockDate" ${c.clockDate?'checked':''}>显示日期</label></div>`;
  if(id==='timer')return `<label class="layer-check"><input type="checkbox" data-setting="timerIcon" ${c.timerIcon?'checked':''}>显示计时器图标</label>
    <div class="pair"><button type="button" class="btn secondary" data-act="toggleTimer">${icon(c.timerStart?'pause':'play',16)}<span>${c.timerStart?'暂停计时':c.timerHeld?'继续计时':'开始计时'}</span></button><button type="button" class="btn secondary" data-act="zeroTimer">${icon('undo',16)}<span>归零</span></button></div>`;
  if(id==='music')return `<div class="ws-pair"><label class="layer-check"><input type="checkbox" data-setting="album" ${c.album?'checked':''}>专辑封面</label><label class="layer-check"><input type="checkbox" data-setting="lyric" ${c.lyric?'checked':''}>显示单行歌词</label></div>
    <div class="ws-pair"><label class="layer-check"><input type="checkbox" data-setting="musicArtist" ${c.musicArtist?'checked':''}>显示歌手</label><label class="layer-check"><input type="checkbox" data-setting="musicWave" ${c.musicWave?'checked':''}>显示音浪</label></div>
    <div class="ws-pair"><label class="layer-check"><input type="checkbox" data-setting="musicProgress" ${c.musicProgress?'checked':''}>显示进度条</label><label class="layer-check"><input type="checkbox" data-setting="musicHideIdle" ${c.musicHideIdle?'checked':''}>无播放时隐藏</label></div>
    ${c.album?`<div class="segments inner-tabs ws-tabs"><button type="button" data-key="albumStyle" data-val="square" aria-pressed="${c.albumStyle==='square'}">方形封面</button><button type="button" data-key="albumStyle" data-val="vinyl" aria-pressed="${c.albumStyle==='vinyl'}">旋转唱片</button></div>
      ${c.albumStyle==='vinyl'?`<label class="layer-slide">每圈时长<input type="range" min="3" max="60" data-setting="albumPeriod" data-unit=" 秒" value="${c.albumPeriod}" style="--fill:${(c.albumPeriod-3)/57*100}%"><output id="albumPeriod-val">${c.albumPeriod} 秒</output></label>`:''}
      ${toggle('pinCover','固定封面，不跟随歌曲切换',c)}`:''}
    <label class="ws-input"><span>无播放时的文案</span><input type="text" maxlength="42" data-setting="idleText" value="${esc(c.idleText)}" placeholder="暂无播放"></label>`;
  if(id==='title'||id==='nameTag'){
    const field=id==='title'?scenes[c.scene].field:'streamer';
    return `<label class="ws-input"><span>${id==='title'?'标题文字':'名牌文字'}</span><input type="text" maxlength="${id==='title'?80:32}" data-setting="${field}" value="${esc(c[field])}"></label>`+
      (id==='title'?toggle('titleIcon','显示场景图标',c):toggle('nameDecor','显示装饰丝带与星星',c));
  }
  if(id==='gallery')return galleryInspector(c,now);
  if(id==='chat'){
    const check=(k,label)=>`<label class="layer-check"><input type="checkbox" data-setting="${k}" ${c[k]?'checked':''}>${label}</label>`;
    const field=(k,label,limit)=>`<label class="ws-input"><span>${label}</span><input type="text" maxlength="${limit}" data-setting="${k}" value="${esc(c[k])}" placeholder="留空不显示"></label>`;
    return check('chatHeader','显示顶部标题栏')+(c.chatHeader?
      fold('标题栏设置',`<div class="chat-header-fields">${field('chatHeading','主标题',40)}${field('chatSubtitle','副标题',20)}
        <div class="ws-pair">${check('chatBubble','左侧气泡图标')}${check('chatStar','右侧星星装饰')}</div>
        ${!c.decor&&c.chatStar?'<p class="note">场景已关闭装饰，右侧星星会跟随隐藏。</p>':''}</div>`,false,'chat'):'')+
      chatSection(c);
  }
  if(!v)return '';
  if(v.kind==='image')return `<div class="media-thumb-card checker"><img alt="" src="${mediaURL('/media/'+v.file)}"></div>`+
    `<div class="parts-heading">${check('lock','等比缩放',v,isLocked(c,id))}<button type="button" class="btn linklike" ${isLocked(c,id)?'disabled':''} data-act="replaceLayer" data-item="${id}">${icon('upload',16)}替换图片</button></div>
    <p class="note">图片保留透明通道。取消等比缩放后，可分别调整宽和高。</p>`;
  if(v.kind==='glass')return `<p class="note">可模糊下方的网页图片、文字和组件。直播软件里的下层画面不受影响。</p>`;
  if(v.kind==='songtitle')return `<p class="note">歌名来自「音乐同步」，可单独使用。切换歌曲后自动更新。</p>
    <label class="ws-select"><span>歌名过长时</span><div class="select-box"><select data-layer-prop="overflow" aria-label="歌名过长时">${Object.entries({marquee:'滚动显示',shrink:'缩小以适应',ellipsis:'末尾省略'}).map(([key,label])=>`<option value="${key}" ${v.overflow===key?'selected':''}>${label}</option>`).join('')}</select>${icon('v',15)}</div></label>
    <label class="ws-input"><span>无播放时的文案</span><input type="text" maxlength="60" data-layer-prop="idleText" value="${esc(v.idleText)}" placeholder="留空则隐藏整个图层"></label>
    ${check('hidePaused','暂停或播放结束时隐藏',v)}`;
  const running=v.deadline>now;
  const main=v.kind==='text'?`<label class="layer-wording">文字内容<textarea rows="2" data-layer-prop="text" maxlength="600" placeholder="输入要显示的文字">${esc(v.text)}</textarea></label>`:
    `<div class="layer-time"><label>倒计时长<input type="text" inputmode="text" data-duration value="${fmt(v.duration)}" maxlength="10" aria-label="倒计时长"></label>
    <button type="button" class="btn primary" data-act="runCountdown">${running?'暂停':remainingMs(v,now)===0?'重新开始':remainingMs(v,now)<v.duration*1000?'继续':'开始'}</button>
    <button type="button" class="btn secondary" data-act="resetCountdown">重置</button></div>
    <p class="note">输入分:秒或时:分:秒，也可直接填秒数。计时结束后停在 00:00。</p>`;
  return main;
}

function editorEntry(c,id,canTransform=true){
  const customized=hasEffects(c,id),hasCSS=!!c.widgetCSS?.[id];
  return `<button type="button" class="btn primary full projection-open" data-act="layerEffects" data-item="${id}">
    ${icon('palette',21)}<span>文字与图层效果</span>${customized?'<small>已设置</small>':''}${icon('right',17)}
    </button>
    <div class="part-quick-bar">
      <button type="button" class="btn secondary" data-act="freeTransform" title="自由变换 (T)" ${canTransform?'':'disabled'}>${icon('xform',15)}<span>变换</span></button>
      <button type="button" class="btn secondary" data-act="copyStyle" title="复制样式 (Ctrl + Alt + C)">${icon('copy',15)}<span>复制样式</span></button>
      <button type="button" class="btn secondary" data-act="pasteStyle" title="粘贴样式 (Ctrl + Alt + V)">${icon('paste',15)}<span>粘贴样式</span></button>
      <button type="button" class="btn secondary${hasCSS?' is-set':''}" data-act="widgetCSS" data-item="${id}" title="自定义 CSS 模式">${icon('pen',15)}<span>CSS</span></button>
    </div>`;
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
export function layerInspector(c,id,now,type='message',rank=3){
  const kind=layerKind(c,id),copy=isInstance(c,id),view=instanceConfig(c,id);
  const locked=isLocked(c,id),hidden=isHidden(c,id);
  const content=detail(copy?null:c.layers[id],copy?kind:id,now,view,id,type,rank);
  const typo=typeInspector(c,id,kind,type);
  const toc=[['sec:fx','外观效果']];
  const folds=[...content.matchAll(/<details class="inspector-group" data-fold="([^"]+)"[^>]*><summary>[\s\S]*?<b>([^<]+)<\/b>/g)];
  if(folds.length)for(const [,key,title] of folds)toc.push(['fold:'+key,title]);
  else if(content.trim())toc.push(['sec:detail','参数设置']);
  if(typo.trim())toc.push(['sec:typo','文字排版']);
  toc.push(['sec:coords','位置与层级']);
  const tocBar=`<div class="part-toc" role="navigation" aria-label="组件目录">${toc.map(([target,name])=>`<button type="button" data-act="jumpPartSec" data-item="${esc(target)}">${name}</button>`).join('')}</div>`;
  const parentFolder=c.groups.find(g=>g.folder&&g.items.includes(id));
  const foldTools=content.includes('details class="inspector-group"')?`<div class="inspector-fold-tools">
    <span>参数分组</span>
    <button type="button" class="btn linklike" data-act="expandInspector">全部展开</button>
    <button type="button" class="btn linklike" data-act="collapseInspector">全部收起</button></div>`:'';
  return `<div class="parts-heading"><b ${c.layerState?.[id]?.name?'translate="no"':''}>${esc(layerName(c,id))}</b>
    ${parentFolder?`<button type="button" class="btn linklike" data-act="removeFromFolder" data-item="${id}" title="移出文件夹「${esc(parentFolder.name)}」，保留图层顺序">${icon('group',15)}移出文件夹</button>`:''}
    <button type="button" class="btn linklike" data-act="renameLayer" data-item="${id}" aria-label="重命名图层" title="重命名图层">${icon('pen',15)}重命名</button>
    <button type="button" class="btn linklike" data-act="lookManager" data-item="${id}">${icon('palette',15)}外观预设</button>
    <button type="button" class="btn linklike" data-act="doneWidget">${icon('check',15)}完成</button></div>
    <label class="library-search inspector-search">${icon('search',15)}<input type="search" id="inspectorSearch" maxlength="36" value="${esc(inspectorUi.query)}" placeholder="搜索属性，如 描边、圆角、字体" aria-label="搜索属性"></label>
    ${tocBar}${foldTools}
    <p class="note inspector-no-match" hidden>没有匹配的属性，请换个关键词。</p>
    ${hidden||locked?`<p class="note">${hidden?'已隐藏，点击眼睛图标重新显示。':''}${locked?'解锁后可移动、缩放或调整图层顺序。':''}</p>`:alignment(c,id)}
    <div class="part-sec" data-toc-sec="fx">
      ${editorEntry(c,id,!hidden&&!locked)}
    </div>
    ${content.trim()?`<div class="part-sec" data-toc-sec="detail">${content}</div>`:''}
    ${['chat','rolling','cards'].includes(kind)?btn('outputs','layers','分离输出','linklike','单独预览或复制链接','data-tab="'+kind+'"'):''}
    ${typo.trim()?`<div class="part-sec" data-toc-sec="typo">${typo}</div>`:''}
    <div class="part-sec" data-toc-sec="coords">
      <div class="part-coords">${Object.entries({x:'X',y:'Y',w:'宽',h:'高'}).map(([k,l])=>
        `<label>${l} <small>px</small><input type="number" aria-label="组件${l}" data-dim="${k}" min="${k==='w'||k==='h'?1:0}" step="1" ${locked||hidden?'disabled':''}></label>`).join('')}</div>
      <div class="part-ops">${[['lowerWidget','置底'],['downWidget','下移'],['upWidget','上移'],['raiseWidget','置顶'],['resetWidget','复位']].map(([name,label])=>`<button type="button" data-act="${name}" ${locked?'disabled':''}>${label}</button>`).join('')}</div>
    </div>`;
}

// Delay the drag so an ordinary tap still opens the inspector, and short swipes scroll.
// The real list remains in place until release. Only the floating row and neighbours animate.
export function installLayerSorting(reorder,onDropFolder=null){
  let hold=null,drag=null,suppress=0,animation=0,hoverFolder=null,dropLine=null,menu=null;
  const closeMenu=()=>{menu?.remove();menu=null};
  function menuItem(act,id,label,danger=false,extra=''){
    return `<button type="button" role="menuitem" data-act="${act}" data-item="${id}" ${extra} class="${danger?'danger':''}">${label}</button>`;
  }
  const folderBlocks=()=>Array.from(document.querySelectorAll('.layer-list .folder-block[data-folder-block]'));
  const scrollerOf=()=>document.getElementById('layersDock')||document.getElementById('controls');
  function rowUnit(el,listTop){
    const idx=Number(el.dataset.stack),r=el.getBoundingClientRect();
    return {nodes:[el],cardId:el.dataset.card,start:idx,end:idx,top:r.top-listTop,height:r.height,mid:(r.top+r.bottom)/2-listTop};
  }
  function folderUnit(block,listTop,headerOnly=false){
    const card=block.querySelector('.folder-card'),r=(headerOnly?card:block).getBoundingClientRect();
    return {nodes:[headerOnly?card:block],cardId:null,folderId:card?.dataset.folder,
      start:Number(card?.dataset.stack),end:Number(card?.dataset.stackEnd),
      top:r.top-listTop,height:r.height,mid:(r.top+r.bottom)/2-listTop};
  }
  // Expanded folders that contain a dragged layer are flattened into rows so children
  // can be reordered or dragged out. Other folders stay one drop-target block.
  function buildUnits(list,isFolder,movingCards){
    const listTop=list.getBoundingClientRect().top,out=[];
    for(const el of Array.from(list.children)){
      if(el.matches('.folder-block')){
        const card=el.querySelector('.folder-card'),start=Number(card?.dataset.stack);
        if(start<0||!card)continue;
        if(isFolder||el.classList.contains('is-folded')||el.classList.contains('is-empty')){
          out.push(folderUnit(el,listTop));continue;
        }
        const members=Array.from(el.querySelectorAll('.folder-members > .part-card'));
        if(members.some(row=>movingCards.has(row.dataset.card))){
          out.push(folderUnit(el,listTop,true));
          for(const row of members)out.push(rowUnit(row,listTop));
        }else out.push(folderUnit(el,listTop));
      }else if(el.matches('.part-card')){
        out.push(rowUnit(el,listTop));
      }
    }
    return out;
  }
  function paint(){
    if(!drag)return;
    const d=drag,listTop=d.list.getBoundingClientRect().top;
    const top=d.y-d.grab;
    d.ghost.style.top=top+'px';
    const nextHover=onDropFolder&&!d.folderId?folderBlocks().find(block=>{
      const fid=block.dataset.folderBlock;
      if(fid===d.currentFolder)return false;
      const r=block.getBoundingClientRect();
      return d.y>=r.top&&d.y<=r.bottom;
    })||null:null;
    if(hoverFolder!==nextHover){
      hoverFolder?.classList.remove('drop-target');
      hoverFolder?.querySelector('.folder-card')?.classList.remove('drop-target');
      hoverFolder=nextHover;
      hoverFolder?.classList.add('drop-target');
      hoverFolder?.querySelector('.folder-card')?.classList.add('drop-target');
    }
    if(hoverFolder){
      if(dropLine)dropLine.hidden=true;
      for(const u of d.units)for(const node of u.nodes)node.style.transform='';
      return;
    }
    const ghostMid=top+d.rowH/2-listTop;
    let insertAt=0;
    for(const u of d.restUnits)if(ghostMid>u.mid)insertAt++;
    d.insertAt=insertAt;
    const next=d.restUnits.slice();
    next.splice(insertAt,0,...d.movingUnits);
    let cursor=d.firstTop,lineLocal=null;
    for(let i=0;i<next.length;i++){
      const u=next[i];
      if(i===insertAt)lineLocal=cursor-d.gap/2;
      const shift=cursor-u.top;
      for(const node of u.nodes)node.style.transform=Math.abs(shift)>0.5?'translateY('+Math.round(shift)+'px)':'';
      cursor+=u.height+d.gap;
    }
    if(lineLocal==null)lineLocal=d.firstTop+d.rowH;
    if(!dropLine){
      dropLine=document.createElement('div');dropLine.className='layer-drop-line';dropLine.setAttribute('aria-hidden','true');
      document.body.append(dropLine);
    }
    const lr=d.list.getBoundingClientRect();
    dropLine.hidden=false;
    dropLine.style.left=(lr.left+8)+'px';dropLine.style.width=Math.max(40,lr.width-16)+'px';
    dropLine.style.top=Math.max(lr.top+1,lr.top+lineLocal)+'px';
  }
  function autoScroll(){
    if(!drag)return;
    if(!drag.list.isConnected)return end(false);
    const scroller=scrollerOf();
    const nested=scroller&&scroller.scrollHeight>scroller.clientHeight+1&&getComputedStyle(scroller).overflowY!=='visible';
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
    const isFolder=!!d.folderId,list=isFolder?d.row.closest('.layer-list'):d.row.parentElement;
    let movingCards=new Set();
    if(!isFolder){
      const marked=list.classList.contains('multi-mode')&&d.row.querySelector('.mark-part')?.getAttribute('aria-pressed')==='true';
      if(marked){
        for(const row of list.querySelectorAll('.part-card.in-use')){
          if(row.dataset.locked!=='true'&&row.querySelector('.mark-part')?.getAttribute('aria-pressed')==='true')movingCards.add(row.dataset.card);
        }
      }else movingCards.add(d.row.dataset.card);
    }
    if(!movingCards.size&&!isFolder)return;
    const before=d.row.getBoundingClientRect(),scroller=scrollerOf();
    list.classList.add('order-active');
    const jump=d.row.getBoundingClientRect().top-before.top;
    if(jump&&scroller)(scroller.scrollHeight>scroller.clientHeight+1?scroller:window).scrollBy({top:jump,behavior:'instant'});
    const units=buildUnits(list,isFolder,movingCards);
    const movingUnits=isFolder?units.filter(u=>u.folderId===d.folderId):
      units.filter(u=>u.cardId&&movingCards.has(u.cardId));
    if(units.length<2||!movingUnits.length||movingUnits.length>=units.length){
      list.classList.remove('order-active');return;
    }
    const movingSet=new Set(movingUnits);
    const restUnits=units.filter(u=>!movingSet.has(u));
    const firstIndex=units.indexOf(movingUnits[0]);
    const origInsertAt=units.slice(0,firstIndex).filter(u=>!movingSet.has(u)).length;
    const gap=units.length>1?Math.max(0,units[1].top-(units[0].top+units[0].height)):4;
    const rect=d.row.getBoundingClientRect();
    const ghost=d.row.cloneNode(true);
    ghost.removeAttribute('data-card');ghost.removeAttribute('data-folder');
    ghost.classList.add('layer-ghost');ghost.setAttribute('aria-hidden','true');
    const count=isFolder?d.memberIds.length:movingUnits.length;
    if(count>1){
      const badge=document.createElement('span');
      badge.className='ghost-count';badge.textContent='× '+count;
      ghost.append(badge);
    }
    ghost.inert=true;
    Object.assign(ghost.style,{top:rect.top+'px',left:rect.left+'px',width:rect.width+'px',height:rect.height+'px'});
    document.body.append(ghost);
    d.row.classList.add('sort-origin');
    for(const u of movingUnits)for(const n of u.nodes)n.classList.add('sort-origin');
    drag={...d,list,ghost,units,movingUnits,restUnits,origInsertAt,insertAt:origInsertAt,firstTop:units[0].top,gap,
      grab:d.y-rect.top,rowH:rect.height,currentFolder:d.row.dataset.parentFolder||''};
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
    const droppedFolder=hoverFolder?.dataset.folderBlock||'';
    hoverFolder?.classList.remove('drop-target');
    hoverFolder?.querySelector('.folder-card')?.classList.remove('drop-target');
    hoverFolder=null;
    d.ghost.remove();
    if(dropLine){dropLine.remove();dropLine=null}
    d.row.classList.remove('sort-origin');
    for(const u of d.units)for(const node of u.nodes){node.classList.remove('sort-origin');node.style.transform=''}
    d.list.classList.remove('order-active');
    if(d.list.hasPointerCapture(d.pointer))d.list.releasePointerCapture(d.pointer);
    suppress=performance.now()+300;
    if(save&&droppedFolder&&droppedFolder!==d.folderId&&onDropFolder&&d.list.isConnected){
      const ids=d.folderId?d.memberIds:d.movingUnits.map(u=>u.cardId).filter(Boolean);
      if(ids.length)onDropFolder(droppedFolder,ids);
      return;
    }
    let leaveFolder=false;
    if(save&&d.currentFolder&&!d.folderId){
      const own=d.list.querySelector('.folder-block[data-folder-block="'+d.currentFolder+'"]');
      const r=own?.getBoundingClientRect();
      if(r)leaveFolder=d.y<r.top||d.y>r.bottom;
    }
    if(save&&(d.insertAt!==d.origInsertAt||leaveFolder)&&d.list.isConnected){
      let targetStack=0;
      if(d.insertAt===0)targetStack=0;
      else if(d.insertAt>=d.restUnits.length)targetStack=d.restUnits[d.restUnits.length-1].end;
      else targetStack=d.insertAt>d.origInsertAt?d.restUnits[d.insertAt-1].end:d.restUnits[d.insertAt].start;
      if(d.folderId&&d.memberIds?.length)reorder(d.memberIds[0],targetStack,false,d.memberIds);
      else if(leaveFolder)reorder(d.row.dataset.card,targetStack,false,null,true);
      else reorder(d.row.dataset.card,targetStack);
    }
  }
  document.addEventListener('pointerdown',e=>{
    if(e.button!==0||!e.isPrimary||drag)return;
    const folderHead=e.target.closest('.folder-card .folder-title');
    if(folderHead){
      const card=folderHead.closest('[data-folder]');
      if(!card)return;
      const memberIds=(card.dataset.members||'').split(',').filter(Boolean);
      if(!memberIds.length){
        card.animate([{transform:'translateX(-3px)'},{transform:'translateX(3px)'},{transform:'none'}],{duration:180});
        return;
      }
      end(false);
      hold={row:card,folderId:card.dataset.folder,memberIds,pointer:e.pointerId,x:e.clientX,y:e.clientY,touch:e.pointerType==='touch',timer:setTimeout(activate,260)};
      return;
    }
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
  document.addEventListener('contextmenu',e=>{
    const card=e.target.closest('.layer-list [data-card]'),folder=e.target.closest('.layer-list [data-folder]');
    if(!card&&!folder)return;
    e.preventDefault();closeMenu();
    const items=[];
    if(card){
      const id=card.dataset.card,hidden=card.dataset.hidden==='true',locked=card.dataset.locked==='true';
      items.push(menuItem('pickWidget',id,'打开设置'));
      items.push(menuItem('renameLayer',id,'重命名…'));
      items.push(menuItem('copyWidget',id,'复制图层'));
      items.push(menuItem('hideWidget',id,hidden?'显示图层':'隐藏图层'));
      items.push(menuItem('lockWidget',id,locked?'解锁图层':'锁定图层'));
      if(card.dataset.parentFolder)items.push(menuItem('removeFromFolder',id,'移出文件夹'));
      items.push('<span class="menu-sep"></span>');
      items.push(menuItem('toggleWidget',id,'删除图层',true,locked?'disabled':''));
    }else{
      const id=folder.dataset.folder,folded=folder.classList.contains('is-folded'),members=(folder.dataset.members||'').split(',').filter(Boolean);
      items.push(menuItem('selectGroup',id,'选中文件夹内图层','',members.length?'':'disabled'));
      items.push(menuItem('toggleFolder',id,folded?'展开文件夹':'收起文件夹'));
      items.push(menuItem('renameGroup',id,'重命名文件夹…'));
      items.push('<span class="menu-sep"></span>');
      items.push(menuItem('ungroup',id,members.length?'解散文件夹':'删除空文件夹',true));
    }
    menu=document.createElement('div');menu.className='layer-menu';menu.setAttribute('role','menu');
    menu.innerHTML=items.join('');document.body.append(menu);
    const r=menu.getBoundingClientRect();
    menu.style.left=Math.max(8,Math.min(e.clientX,innerWidth-r.width-8))+'px';
    menu.style.top=Math.max(8,Math.min(e.clientY,innerHeight-r.height-8))+'px';
  });
  document.addEventListener('pointerdown',e=>{if(menu&&!e.target.closest('.layer-menu'))closeMenu()},true);
  document.addEventListener('click',e=>{if(menu&&e.target.closest('.layer-menu'))setTimeout(closeMenu,0)},true);
  document.addEventListener('scroll',closeMenu,true);
  document.addEventListener('dblclick',e=>{
    const folderTitle=e.target.closest('.layer-list .folder-title');
    if(folderTitle){
      const id=folderTitle.closest('[data-folder]')?.dataset.folder;
      const trigger=document.createElement('button');trigger.type='button';trigger.hidden=true;
      trigger.dataset.act='renameGroup';trigger.dataset.item=id;document.body.append(trigger);trigger.click();trigger.remove();
      return;
    }
    const caption=e.target.closest('.layer-list .part-caption');
    if(caption){
      const card=caption.closest('[data-card]');if(!card||card.dataset.locked==='true')return;
      const trigger=document.createElement('button');trigger.type='button';trigger.hidden=true;
      trigger.dataset.act='renameLayer';trigger.dataset.item=card.dataset.card;document.body.append(trigger);trigger.click();trigger.remove();
    }
  });
  for(const type of ['pointerup','pointercancel','lostpointercapture'])document.addEventListener(type,e=>{
    if(drag?.pointer===e.pointerId&&e.type==='pointerup')drag.y=e.clientY;
    if(hold?.pointer===e.pointerId||drag?.pointer===e.pointerId)end(type==='pointerup');
  });
  document.addEventListener('click',e=>{
    if(e.detail&&performance.now()<suppress&&e.target.closest('.layer-list')){
      e.preventDefault();e.stopImmediatePropagation();suppress=0;
    }
  },true);
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&menu){closeMenu();e.stopImmediatePropagation();e.preventDefault();return}
    if(e.key==='Escape'&&drag){end(false);e.stopImmediatePropagation();e.preventDefault();return}
    const card=e.target.closest('.layer-list [data-card]');
    if(!card||!e.altKey||e.metaKey||e.ctrlKey||e.isComposing||e.target.closest('input,textarea,select,[contenteditable]')||!['ArrowUp','ArrowDown'].includes(e.key))return;
    e.preventDefault();e.stopImmediatePropagation();
    const cur=Number(card.dataset.stack),dir=e.key==='ArrowUp'?-1:1;
    if(Number.isFinite(cur))reorder(card.dataset.card,cur+dir,true);
  },true);
  window.addEventListener('blur',()=>end(false));
  window.addEventListener('resize',()=>end(false));
}
