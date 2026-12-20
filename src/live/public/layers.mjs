import {esc,fmt,widgetTypes,widgetInfo,layerTypes,layerStack,remainingMs,widgetOn,widgetBlur,cardFonts,skins,defaultWidgetStyle,widgetLooks,instanceConfig,isInstance,layerKind,isHidden,isLocked,scenes} from './core.mjs';
import {mediaURL} from './stage.mjs';
import {icon} from './icons.mjs';
const grip=icon('grip',18);
export function layerName(c,id){
  const layer=c.layers[id],label=widgetInfo(c,id).label;
  return layer?label+' '+id.split('-')[1]:label;
}
export function layerInfo(c,id){
  const v=c.layers[id];
  if(isInstance(c,id))return v.kind==='avatar'&&v.options.avatar==='obs'?'外部占位':'独立图层';
  if(id==='game')return (c.widgets.game?'自由摆放':'自动布局')+' · 等比缩放';
  if(id==='lyrics')return (c.lyricsStyle?.bgOpacity?'颜色底 '+c.lyricsStyle.bgOpacity+'%':'无底')+(c.widgets.lyrics?' · 自由摆放':'');
  if(!v)return id==='avatar'&&c.avatar==='obs'?'外部占位':c.widgets[id]?'自由摆放':'自动布局';
  if(v.kind==='text')return v.text.trim().replace(/\s+/g,' ')||'空白文字';
  if(v.kind==='countdown')return fmt(v.duration);
  if(v.kind==='glass')return v.blur+' px · '+v.opacity+'%';
  return v.lock?'等比缩放':'自由缩放';
}
export function layerRows(c){
  const active=layerStack(c),items=[...Object.keys(layerTypes),...Object.keys(widgetTypes)];
  const list=active.map(id=>{
    const name=layerName(c,id),v=c.layers[id],hidden=isHidden(c,id),locked=isLocked(c,id);
    const preview=v?.kind==='image'?`<img alt="" src="${mediaURL('/media/'+v.file)}">`:icon(widgetInfo(c,id).icon,19);
    const hint=[hidden?'已隐藏':'',locked?'已锁定':''].filter(Boolean).join(' · ')||layerInfo(c,id);
    const action=(act,ic,txt,attrs='')=>`<button type="button" class="btn tool" data-act="${act}" data-item="${id}" title="${txt}" aria-label="${txt}${name}" ${attrs}>${icon(ic,16)}</button>`;
    return `<div class="part-card in-use" data-card="${id}" role="listitem" data-locked="${locked}" data-hidden="${hidden}">
      <button type="button" class="choose-part" data-act="pickWidget" data-item="${id}" aria-label="选择${name}" aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown" title="${locked?'已锁定位置和顺序':name+' · 长按拖动调整顺序'}">
        <span class="sort-grip">${grip}</span><span class="layer-icon">${preview}</span>
        <span class="part-caption"><b>${name}</b><small>${esc(hint)}</small></span>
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
    <p class="note part-tip">长按调整前后顺序。锁定后可改外观，位置和大小保持不变。</p>
    <div class="layer-list" role="list" aria-label="从上到下的图层">${list||'<p class="note">请从组件库添加一个组件。</p>'}</div>
    <div id="partFields" hidden></div>
    <div class="parts-heading layer-prefs"><label class="layer-check" title="拖动时按住 Alt 暂停吸附"><input type="checkbox" id="snapLayers" checked>吸附辅助线</label>
      <button type="button" class="btn linklike" data-act="resetWidgets" title="仅复位未锁定的图层">${icon('undo',15)}恢复自动布局</button></div>
    <div class="component-library" id="layerLibrary">
      <div class="parts-heading"><b>组件库</b><small>点击添加，可重复使用</small></div>
      ${items.map(id=>{
        const v=layerTypes[id],type=v||widgetTypes[id];
        const count=active.filter(key=>layerKind(c,key)===id).length;
        return `<button type="button" class="add-layer" data-act="addLayer" data-item="${id}" aria-label="添加${type.label}" title="${v?.hint||'加入一个独立的'+type.label}">
          <span class="layer-icon">${icon(type.icon,18)}</span><b>${type.label}</b>${count?`<small>×${count}</small>`:''}${icon('plus',15)}
        </button>`;
      }).join('')}
    </div>`;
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
function detail(v,id,now,c,styleTab){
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
  if(id==='clock')return `<div class="segments inner-tabs ws-tabs"><button type="button" data-key="clockMode" data-val="wall" aria-pressed="${c.clockMode==='wall'}">本地时钟</button><button type="button" data-key="clockMode" data-val="elapsed" aria-pressed="${c.clockMode==='elapsed'}">正计时</button></div>
    ${c.clockMode==='elapsed'?`<div class="pair"><button type="button" class="btn secondary" data-act="toggleTimer">${icon(c.timerStart?'pause':'play',16)}<span>${c.timerStart?'暂停计时':'开始计时'}</span></button><button type="button" class="btn secondary" data-act="zeroTimer">${icon('undo',16)}<span>归零</span></button></div>`:''}`+widgetStylePanel(c,id,styleTab);
  if(id==='music')return `<div class="parts-heading"><label class="layer-check"><input type="checkbox" data-setting="album" ${c.album?'checked':''}>专辑封面</label><label class="layer-check"><input type="checkbox" data-setting="lyric" ${c.lyric?'checked':''}>显示单行歌词</label></div>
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
  const knob=(prop,label,n,max)=>`<label class="layer-slide">${label}<input type="range" min="0" max="${max}" value="${n}" data-effect="${prop}" data-owner="${id}" aria-label="${layerName(c,id)}${label}" style="--fill:${n*100/max}%"><output>${n} px</output></label>`;
  return `<div class="widget-filter"><div class="parts-heading"><b>高斯模糊</b><button type="button" class="btn linklike" data-act="clearFX" data-item="${id}">${icon('undo',15)}恢复默认</button></div>
    ${c.layers[id]?.kind==='glass'?'':knob('blur','背景',widgetBlur(c,id),80)}
    ${knob('soften','内容',effect.soften||0,48)}
    <p class="note">${layerKind(c,id)==='rolling'?'背景模糊只跟随每条文字移动。':layerKind(c,id)==='alerts'?'按卡片模糊。单独设过模糊的卡片优先使用自己的值。':''}背景仅作用于网页内的下层画面。内容模糊会柔化组件本身。</p></div>`;
}
const alignItems=[['left','靠左'],['center','水平居中'],['right','靠右'],['top','靠上'],['middle','垂直居中'],['bottom','靠下']];
function alignment(c,id){
  const targets=layerStack(c).filter(key=>key!==id&&!isHidden(c,key));
  return `<div class="align-tools">
    <label class="align-base"><span>对齐到</span><div class="select-box"><select id="alignBase" aria-label="对齐参考">
    <option value="canvas">整个画布</option>${targets.map(key=>`<option value="${key}">${layerName(c,key)}</option>`).join('')}</select>${icon('v',14)}</div></label>
    <div class="align-actions">${alignItems.map(([edge,name])=>`<button type="button" data-act="alignWidget" data-edge="${edge}" title="${name}" aria-label="${name}">${icon('align'+edge[0].toUpperCase()+edge.slice(1),18)}</button>`).join('')}</div>
    <p class="note overlap-note" hidden></p></div>`;
}
export function layerInspector(c,id,now,styleTab='words'){
  const kind=layerKind(c,id),copy=isInstance(c,id),view=instanceConfig(c,id);
  const locked=isLocked(c,id),hidden=isHidden(c,id);
  const content=detail(copy?null:c.layers[id],copy?kind:id,now,view,styleTab);
  return `<div class="parts-heading"><b>${layerName(c,id)}</b>
    <button type="button" class="btn linklike" data-act="lookManager" data-item="${id}">${icon('palette',15)}外观预设</button>
    <button type="button" class="btn linklike" data-act="doneWidget">${icon('check',15)}完成</button></div>
    ${hidden||locked?`<p class="note">${hidden?'已隐藏，点击眼睛图标重新显示。':''}${locked?'解锁后可移动、缩放或调整图层顺序。':''}</p>`:alignment(c,id)}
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
    if(!card||!e.altKey||!['ArrowUp','ArrowDown'].includes(e.key))return;
    e.preventDefault();e.stopImmediatePropagation();
    const items=rows(),to=items.indexOf(card)+(e.key==='ArrowUp'?-1:1);
    if(to>=0&&to<items.length)reorder(card.dataset.card,to,true);
  },true);
  window.addEventListener('blur',()=>end(false));
  window.addEventListener('resize',()=>end(false));
}
