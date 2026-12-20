import {icon} from './icons.mjs';
import {transformBar} from './transform.mjs';
import {art,slotArt,mediaURL} from './stage.mjs';
import {imageLabels,slideSize} from './core.mjs';
import {layerRows,layerName} from './layers.mjs';
import {scenes,sceneName,skins,canvases,ratios,geometry,resolution,titleOf,esc,fmt,providers,rollPresets,eventNames} from './core.mjs';
export const tabs={design:['layout','场景编辑'],danmu:['chat','弹幕连接'],music:['note','音乐同步'],media:['images','形象与图集']};
export const btn=(act,ic,label='',cls='',title=label,attrs='')=>`<button type="button" class="btn ${cls}" data-act="${act}" title="${esc(title)}" aria-label="${esc(title)}" ${attrs}>${ic?icon(ic):''}${label?'<span>'+esc(label)+'</span>':''}</button>`;
export const tool=(act,ic,title,attrs='')=>btn(act,ic,'','tool',title,attrs);
const chevron=()=>icon('v',16);
const value=(key,v)=>`data-key="${key}" data-val="${esc(v)}"`;
const label=(s,aside='')=>`<div class="field-label"><span>${s}</span>${aside}</div>`;
export const tip=(s,iconName='info')=>`<p class="tip">${icon(iconName,16)}<span>${s}</span></p>`;
const line='<hr>';
const input=(key,v,placeholder='',type='text',extra='')=>`<input id="${key}" type="${type}" value="${esc(v)}" placeholder="${esc(placeholder)}" autocomplete="off" ${extra}>`;
const field=(key,labelText,v,placeholder='',type='text',extra='')=>`<label class="field">${label(labelText)}${input(key,v,placeholder,type,extra)}</label>`;
export function textInput(key,l,c,n=80){
  return `<label class="field">${label(l)}<div class="text-wrap">${input(key,c[key],l,'text',`data-setting="${key}" maxlength="${n}"`)}${icon(key==='streamer'?'person':'pen',16)}</div></label>`;
}
const number=(key,txt,c,min,max)=>`<label class="field">${label(txt)}${input(key,c[key],'','number',`data-setting="${key}" min="${min}" max="${max}" step="1"`)}</label>`;
const select=(key,txt,options,cur,extra='')=>`<label class="field">${label(txt,extra)}<div class="select-box"><select id="${key}" data-setting="${key}">${options.map(k=>{
  const [id,name]=Array.isArray(k)?k:[k,k==='custom'?'自定义':k];
  return `<option value="${esc(id)}" ${String(id)===String(cur)?'selected':''}>${esc(name)}</option>`;
}).join('')}</select>${chevron()}</div></label>`;
const toggle=(key,txt,c)=>`<label class="toggle-line"><span>${txt}</span><span class="switch"><input type="checkbox" role="switch" data-setting="${key}" ${c[key]?'checked':''}><i></i></span></label>`;
const range=(key,txt,c,min,max,unit='',step=1)=>`<label class="range field">
   ${label(txt,`<output id="${key}-val">${c[key]}${unit}</output>`)}
   <input type="range" data-unit="${unit}" data-setting="${key}" min="${min}" max="${max}" step="${step}" value="${c[key]}" style="--fill:${(c[key]-min)*100/(max-min)}%">
 </label>`;
const row=(...cols)=>`<div class="pair">${cols.join('')}</div>`;
function segments(key,items,cur,action=false,cls=''){
  return `<div class="segments ${cls}">${items.map(([val,name,ic])=>`<button type="button" ${action?`data-act="${key}" data-tab="${val}"`:value(key,val)} aria-pressed="${cur===val}">${ic?icon(ic,17):''}<span>${name}</span></button>`).join('')}</div>`;
}
function group(title,content,extra=''){
  return `<section class="group"><div class="group-title"><h3>${title}</h3>${extra}</div>${content}</section>`;
}
function layoutThumb(name){
  if(name==='game'||name==='sing'){
    const blocks=name==='game'?[[5,5,46,3],[5,11,46,21],[5,35,26,5],[33,35,18,5],[54,5,17,16],[54,23,17,7],[54,32,17,8]]:
      [[5,5,16,35],[24,5,26,35],[53,5,18,5],[53,12,18,15],[53,29,18,11]];
    return `<svg viewBox="0 0 76 45" class="layout-thumb" aria-hidden="true"><rect x="1" y="1" width="74" height="43" rx="3" fill="none" stroke="currentColor" stroke-width="2"/>
    ${blocks.map(([x,y,w,h],i)=>`<rect opacity="${i===1?.26:i%2?.62:.9}" x="${x}" y="${y}" width="${w}" height="${h}" rx="1" fill="currentColor"/>`).join('')}</svg>`;
  }
  const left=name==='left',w=name==='solo'?65:47;
  return `<svg viewBox="0 0 76 45" class="layout-thumb" aria-hidden="true">
    <rect x="1" y="1" width="74" height="43" rx="2" fill="none" stroke="currentColor" stroke-width="2"/>
    <rect opacity=".8" x="${left?23:5}" y="5" width="${w}" height="3" rx="1" fill="currentColor"/>
    <rect opacity=".32" x="${left?23:5}" y="11" width="${w}" height="22" rx="1" fill="currentColor"/>
    <rect opacity=".72" x="${left?23:5}" y="36" width="${w}" height="4" rx="1" fill="currentColor"/>
    ${name==='solo'?'':`<rect x="${left?5:55}" y="5" width="15" height="20" fill="currentColor" rx="1"/><rect opacity=".62" x="${left?5:55}" y="28" width="15" height="12" fill="currentColor" rx="1"/>`}
  </svg>`;
}
function layoutSection(c){
  const g=geometry(c);
  return `<div class="field">${label('预设')}
   <div class="layout-choices scene-templates">${[['game','游戏直播 · 默认'],['sing','唱歌直播']].map(([id,name])=>`<button data-act="applyTemplate" data-tab="${id}" aria-pressed="${c.currentScene===id&&c.layout==='right'&&c.lyrics&&!!c.widgets.lyrics}">${layoutThumb(id)}<span>${name}</span></button>`).join('')}</div>
   <p class="note">应用预设会重置当前场景的画面和组件。用预览下方的「场景切换」可以保留各自的修改。</p>
   <div class="layout-choices">${[['right','右侧栏'],['left','左侧栏'],['solo','纯画面']].map(([v,name])=>`<button ${value('layout',v)} aria-pressed="${v===c.layout&&!c.widgets.chat&&!c.widgets.lyrics}">${layoutThumb(v)}<span>${name}</span></button>`).join('')}</div>
   <p class="note">侧栏和纯画面只调整内置组件，保留自定义图层。每个场景独立保存尺寸和背景。</p></div>
   <div class="scene-layout">${icon('layers',18)}<span title="${esc(sceneName(c))}">${esc(sceneName(c))}</span>${btn('copyScene','copy','复制其他场景','linklike')}</div>
   ${row(select('canvas','外框比例',canvases,c.canvas),select('gameRatio','游戏画面比例',ratios,c.gameRatio))}
   ${c.canvas==='custom'?row(number('customW','外框宽度 (px)',c,320,7680),number('customH','外框高度 (px)',c,320,7680)):`<div class="field">${label('输出分辨率',`<small class="dim mono">${g.w} × ${g.h}</small>`)}
   ${segments('height',[720,1080,1440,2160].map(v=>[v,v+'p']),c.height,false,'density')}</div>`}
   ${c.gameRatio==='custom'?row(number('gameW','画面宽比',c,1,10000),number('gameH','画面高比',c,1,10000)):''}
   ${line}
   ${textInput(scenes[c.scene].field,c.scene==='game'?'直播标题':'场景文案',c)}
   ${textInput('streamer','主播昵称',c,32)}
   ${c.scene==='away'?`<div class="field">${label('离开倒计时') }
   ${segments('breakMinutes',[[0,'关闭'],[3,'3 分钟'],[5,'5 分钟'],[10,'10 分钟']],c.breakMinutes)}
   ${c.breakMinutes?btn('count','undo','重新开始计时','linklike'):''}</div>`:''}
   ${line}${range('padding','边框间距',c,8,40,' px')}
   ${g.hasSide&&!g.portrait?range('sideSize','侧栏宽度',c,17,32,'%'):''}
   ${g.portrait?tip('竖向或方形画布会将弹幕和形象移到画面下方。'):''}`;
}
function backgroundSection(c){
  const file=c.imageSlots.frame,active=file&&c.frameMode!=='default';
  return `<div class="field">${label('直播底图','<small class="dim">当前场景</small>')}
    <div class="bg-choice">
      <button type="button" ${value('frameMode','default')} aria-pressed="${!active}"><span class="background-tile bg-original" style="--bg-tone:${skins[c.skin].bg}"></span>默认背景</button>
      <button type="button" ${file?value('frameMode','auto'):'data-act="uploadSlot" data-slot="frame"'} aria-pressed="${!!active}">
        <span class="background-tile">${file?slotArt(c,'frame'):icon('upload',22)}</span>${file?'我的背景':'上传背景'}</button>
    </div>
    ${file?`<div class="bg-ops">${btn('uploadSlot','upload','换图','linklike','更换背景','data-slot="frame"')}${btn('cropSlot','scan','裁剪','linklike','裁剪背景','data-slot="frame"')}${btn('resetSlot','trash','移除','linklike','移除背景','data-slot="frame"')}</div>`:''}
    <p class="note">底图铺在所有组件下方。游戏场景会留出透明窗口，供直播软件显示游戏。</p>
  </div>`;
}
function skinSection(c){
  const overridden=Object.keys({...c.widgetFX,...c.widgetStyles}).filter(id=>{
    const fx=c.widgetFX?.[id],ws=c.widgetStyles?.[id];
    const hasBlur=fx&&Number.isFinite(fx.blur);
    const hasSurface=ws&&Boolean(ws.fill||ws.borderColor||Number.isFinite(ws.alpha)&&ws.alpha>=0||Number.isFinite(ws.radius)&&ws.radius>=0||Number.isFinite(ws.border)&&ws.border>=0||Number.isFinite(ws.shadow)&&ws.shadow>=0);
    return hasBlur||hasSurface;
  });
  return `<div class="field">${label('边框主题')}<div class="skins">${Object.entries(skins).map(([id,s])=>
    `<button ${value('skin',id)} aria-label="${s.name}" title="${s.name}" aria-pressed="${id===c.skin}">
      <i style="--sw:${s.accent};--sh:${s.bg}">${id===c.skin?icon('check'):''}</i><span>${s.name}</span></button>`).join('')}</div></div>
    ${backgroundSection(c)}
    <div class="toggle-line"><span>自定义强调色</span><div class="flex">
      <label class="color-pick"><input aria-label="强调色" type="color" data-setting="accent" value="${c.accent||skins[c.skin].accent}"><code>${(c.accent||skins[c.skin].accent).toUpperCase()}</code></label>
      ${tool('resetColor','undo','恢复主题色')}</div></div>
    ${line}${range('glass','卡片不透明度',c,20,100,'%') }
    ${range('blur','高斯模糊',c,0,45,' px')}
    ${overridden.length?`<div class="note">以下组件已单独设置底板或模糊，优先使用各自设置：${esc(overridden.map(id=>layerName(c,id)).join('、'))}。 ${btn('resetGlobalOverrides','undo','全部恢复跟随全局','linklike')}</div>`:''}
    ${toggle('decor','星形发夹与蝴蝶结装饰',c)}
    ${toggle('effects','图集过渡、音波与时钟动效',c)}
    ${line}${tip('模糊作用于网页内部的玻璃面板。直播软件里单独添加的游戏画面会保持清晰。')}
  `;
}
function partsSection(c) {
  return `${layerRows(c)}
    ${c.layout==='solo'?tip('纯画面默认收起侧栏。可以在组件库中单独加入弹幕和形象。'):''}`;
}
export function designPane(c,sub){
  return segments('designSub',[['layout','布局'],['style','样式'],['parts','组件']],sub,true,'inner-tabs')+
   `<div class="panel-body">${sub==='layout'?layoutSection(c):sub==='style'?skinSection(c):partsSection(c)}</div>`;
}

function effectHead(id,name,c){
  return `<div class="effect-head"><div>${icon(id==='rolling'?'fly':'gift',20)}<b>${name}</b></div>
    ${toggle(id,'在'+esc(sceneName(c))+'中显示',c)}
    <div class="effect-actions">${btn('placeEffect','scan','调整位置','linklike','在画面上移动和缩放',`data-tab="${id}" ${c[id]?'':'disabled'}`)}
    ${btn('outputs','layers','分离输出','linklike','单独预览或复制链接',`data-tab="${id}"`)}</div></div>`;
}
function rollSection(c){
  const preset=Object.keys(rollPresets).find(k=>!c.widgets.rolling&&Object.entries(rollPresets[k]).every(([key,v])=>c[key]===v));
  return effectHead('rolling','全屏弹幕',c)+
    group('快捷预设',segments('rollPreset',[['quiet','安静'],['normal','标准'],['lively','热闹']],preset,true)+
    '<p class="note">选择预设会开启全屏弹幕，恢复自动位置。弹幕列表可在「数据来源」单独关闭。</p>',
    btn('previewRoll','play','试播一条','linklike','仅在编辑器中试播',c.rolling?'':'disabled'))+
    range('rollSpeed','移动速度',c,60,480,' px/s',5)+range('rollDensity','最多同时显示',c,1,10,' 行')+
    (c.widgets.rolling?btn('rollReset','undo','恢复跟随主画面','secondary full'):range('rollArea','主画面顶部范围',c,10,100,'%'))+
    line+toggle('rollColor','保留弹幕原色',c)+
    toggle('rollNames','显示昵称',c)+toggle('rollFaces','显示头像',c)+toggle('rollMedals','显示粉丝牌',c)+
    (!c.showUser||!c.showFaces||!c.showMedals?tip('已在「显示设置」隐藏的身份信息也会在这里隐藏。'):'')+
    toggle('rollGifts','同时滚动礼物等互动消息',c)+
    '<p class="note">文字大小、字体、描边、不透明度和高斯模糊请在「场景编辑 → 组件 → 全屏弹幕」中调节。</p>'+line+
    toggle('rollSafe','留出不显示弹幕的区域',c)+
    (c.rollSafe?`<p class="note">用虚线框避开小地图、准星或人物。各数值相对于全屏弹幕区域，虚线只在编辑时可见。</p>`+
    row(number('safeX','左边距 (%)',c,0,95),number('safeY','上边距 (%)',c,0,95))+
    row(number('safeW','宽度 (%)',c,5,100-c.safeX),number('safeH','高度 (%)',c,5,100-c.safeY)):'');
}
function alertSection(c,kind,rank){
  const opt=c.alertOptions[kind],name=eventNames[kind];
  const choices=(prop,txt,values)=>`<label class="field">${label(txt)}<div class="select-box"><select data-event-option="${prop}">${values.map(([v,txt])=>`<option value="${v}" ${opt[prop]===v?'selected':''}>${txt}</option>`).join('')}</select>${chevron()}</div></label>`;
  return effectHead('alerts','互动提醒',c)+
    segments('alertKind',Object.entries(eventNames),kind,true,'event-tabs')+
    btn('cardStyle','palette','自定义卡片外观','secondary full card-style-entry')+
    `<label class="toggle-line"><span>接收${name}提醒</span><span class="switch"><input type="checkbox" role="switch" data-event-option="on" ${opt.on?'checked':''}><i></i></span></label>`+
    row(`<label class="field">${label('停留时间 (秒)')}<input type="number" min="2" max="30" step="1" data-event-option="seconds" value="${opt.seconds}"></label>`,
    choices('motion','入场动画',[['slide','滑入'],['pop','弹出'],['fade','淡入'],['none','无动画']]))+
    choices('sound','提示音',[['off','静音'],['light','轻响'],['bell','风铃'],['rise','上行音阶']])+
    (kind==='guard'?group('试播等级',segments('trialRank',[['3','舰长'],['2','提督'],['1','总督']],String(rank),true)):'')+
    btn('previewAlert','play','试播'+name+'提醒','secondary full','仅在编辑器内试播',c.alerts&&opt.on?'':'disabled')+
    `<p class="note">${c.alerts&&opt.on?'试播仅在控制台显示，不会发到直播画面。':'请先开启本场景的互动提醒和当前类型，才能试播。'}${kind==='gift'?'连续收到同一观众的相同礼物时，数量会累加。':kind==='sc'?'最新一条醒目留言会置顶并显示倒计时。':''}</p>`+
    line+range('alertVolume','各类提醒音量',c,0,100,'%')+
    select('alertAnchor','提醒位置',[['tl','左上方'],['tr','右上方'],['bl','左下方'],['br','右下方']],c.alertAnchor)+
    range('alertLimit','最多同时显示',c,1,5,' 张')+range('alertGap','卡片间距',c,0,36,' px')+
    '<p class="note">卡片过多时优先显示醒目留言。拖高组件可容纳更多卡片，高斯模糊请在「场景编辑 → 组件 → 互动提醒」或上方「自定义卡片外观」里调节。</p>'+
    tip('实时连接或开放平台收到互动事件时才会提醒。网页转发、独立浏览器和近期记录只提供弹幕。提示音默认关闭，开启后请在直播软件里检查网页音量。');
}
export function connectPane(c,area,mode,bili,conn,kind='gift',rank=3,voice=''){
  let body='';
  if(area==='speech')body=voice;
  else if(area==='rolling')body=rollSection(c);
  else if(area==='alerts')body=alertSection(c,kind,rank);
  else if(area==='style'){
    body=range('maxLines','最多显示',c,1,16,' 条')+
      select('expire','自动淡出',[[0,'保持显示'],[15,'15 秒'],[30,'30 秒'],[60,'1 分钟'],[180,'3 分钟']],c.expire)+
      line+toggle('showUser','显示昵称和身份信息',c)+toggle('showFaces','显示 B 站头像',c)+
      toggle('showTitles','显示房管、大航海等头衔',c)+toggle('showMedals','显示粉丝牌和等级',c)+
      toggle('showIcons','缺少头像时显示备用图标',c)+
      tip('头像和头衔取决于弹幕来源。网页转发只能获取聊天列表提供的信息。备用图标使用自选图片或按昵称生成的动物头像。')+
      line+toggle('showGift','列表显示礼物、上舰和关注',c)+
      `<label class="field">${label('过滤关键词')}<textarea data-setting="blocked" maxlength="600" placeholder="用逗号或换行分隔，匹配昵称和内容">${esc(c.blocked)}</textarea></label>`+tip('关键词过滤对所有弹幕、互动提醒和朗读同时生效。');
  }else if(conn.draft){
    body=`${group('弹幕测试',`<div class="inline-form">${input('testText','','输入一条测试弹幕','text','maxlength="160" aria-label="测试弹幕"')}${btn('sendTest','','发送','primary')}</div><p class="note">仅在预览里显示。可在「显示设置」调整条数、停留时间和过滤词，字号与样式请在「场景编辑 → 组件」调整。</p>`,btn('clearChat','trash','清屏','linklike'))}
      ${toggle('chat','显示弹幕列表',c)}${line}
      <div class="live-callout"><strong>连接 B 站直播间</strong><p>本地版支持房间号、网页转发和直播开放平台，可把新消息同步到 OBS/B站直播姬。</p>
      ${btn('obs','signal','下载本地版','secondary full')}</div>`;
  }else{
    const open=mode==='open',relay=mode==='relay';
    body=`<div class="status-box"><div class="status-line" id="connectionState"></div><p id="connectionNote" role="status"></p><p id="reception" hidden></p></div>
      ${segments('biliMode',[['public','房间号'],['relay','网页转发'],['open','开放平台']],mode,true)}
      ${open?`${conn.hasCredentials?'':`${field('appId','项目 ID','','App ID') }
        ${field('bkey','开发密钥 ID','','Access Key ID','password')}
        ${field('secret','开发密钥','','Access Key Secret','password')}`}
        <label class="field">${label('主播身份码','<a href="https://play-live.bilibili.com/" rel="noreferrer" target="_blank">去获取 ↗</a>') }
        ${input('code','','在直播互动应用中心获取','password')}</label>
        ${tip('使用直播开放平台的项目和开发密钥。只在本机或 HTTPS 站点输入，网页不会把密钥写入配置文件。')}`:
        `${field('room',relay?'限定房间号（可留空）':'B 站直播间',bili.mode===mode?bili.room||'':'',relay?'留空时跟随你选择的第一个房间':'房间号或 live.bilibili.com 链接')}
         ${relay?`${tip('在直播间网页启用随包扩展。只转发聊天列表中的弹幕，刷新后请重新启用。')}
          ${conn.publicMode?btn('devices','link','管理直播电脑','secondary full'):conn.relay?btn('showRelay','link','安装步骤和转发码','secondary full'):tip('请在直播电脑上打开本地控制台获取转发码。')}`:
           `<label class="checkline"><input type="checkbox" id="history" checked>连接时显示最近的弹幕</label>
            ${conn.roomBrowser?`<label class="checkline"><input type="checkbox" id="roomPage" checked>实时连接不可用时启用独立浏览器</label>
              ${tip('自动用临时、静音的 Edge 或 Chrome 读取该房间的公开聊天。无需扩展，不使用你的登录信息，断开后关闭。')}`:
              tip('优先连接实时弹幕。若平台未提供实时连接，每 5 秒检查一次近期记录，部分房间可能返回空列表。')}`}`}
      <div class="pair actions">${btn('connect','signal',relay?(conn.relay?'接收并复制转发码':'接收转发'):'连接直播间','primary') }${btn('disconnect','','断开','secondary')}</div>
      ${mode==='public'?btn('useRelay','link','改用网页转发','secondary full','改用网页转发','hidden'):''}
      ${line}
      ${group('弹幕测试',`<div class="inline-form">${input('testText','','发一条测试弹幕','text','maxlength="160" aria-label="测试弹幕"') }${btn('sendTest','','发送','secondary')}</div><p class="note">${conn.draft?'只在当前浏览器预览，不会发送到 B 站。':'会显示在 OBS/B站直播姬 画面里，不会发送到 B 站。'}</p>`,btn('clearChat','trash','清屏','linklike'))}
      ${toggle('chat','显示弹幕列表',c)}
      ${c.layout==='solo'?tip('纯画面模式已收起侧栏，可在场景编辑中选择左右侧栏。'):''}`;
  }
  return segments('chatSub',[['connect','数据来源'],['style','显示设置'],['rolling','全屏弹幕'],['alerts','互动提醒'],['speech','弹幕朗读']],area,true,'inner-tabs chat-tabs')+`<div class="panel-body">${body}</div>`;
}

function playerHeader(){
  return `<section class="playbox"><div class="transport"><div class="disc">${icon('note',23)}</div>
   <div class="playing-copy"><b id="trackName">暂无播放</b><p id="trackArtist"></p></div>
   ${tool('play','play','开始计时')}</div>
   <input type="range" min="0" max="100" value="0" step=".1" id="progress" aria-label="计时进度">
   <div class="time-labels"><span id="pos">00:00</span><span id="musicKind"></span><span id="duration">00:00</span></div></section>
   <p class="note" id="musicState" role="status"></p>`;
}
export function musicPane(c,sub,platform,m,conn){
  const t=m.track||{};
  const platforms=[['netease','网易云音乐'],['qq','QQ 音乐']];
  let source='';
  if(conn.draft&&sub!=='manual'){
    source=`<div class="live-callout"><strong>${sub==='auto'?'跟随桌面播放器':'按曲名查找歌词'}</strong><p>${sub==='auto'?'在本地版开启识别后，歌词和封面会跟随网易云音乐或 QQ 音乐更新。':'在本地版选择网易云音乐或 QQ 音乐，搜索曲名后载入歌词和封面。'}网页可直接导入 LRC 或手动计时。</p>
      ${btn('obs','monitor','下载本地版','secondary full')}</div>`;
  }else if(sub==='auto'){
    source=`<div class="field">${label('桌面播放器')}${segments('platform',[['both','自动'],...platforms],platform,true)}</div>
      <label class="checkline"><input type="checkbox" id="lookup" ${m.lookup?'checked':''}>在对应平台匹配封面和歌词</label>
      ${!conn.local&&!conn.publicMode?tip('请在播放音乐的 Windows 本地控制台开启自动识别，或使用手动计时。'):`<div class="pair actions">${btn('autoMusic','mixer','开启识别','primary')}${btn('clearMusic','','停止','secondary')}</div>`}
      ${tip('开启一次即可跟随切歌。匹配时会将歌名和歌手发送给对应平台，暂时查不到会自动重试。未提供进度时从切歌开始计时。')}
      ${conn.publicMode?btn('devices','link','管理直播电脑','linklike'):''}
      <div class="inline-form">${input('calibrate','','例如 01:23','text','aria-label="计时器校准时间"')}${btn('calibrate','','校准计时','secondary')}</div>`;
  }else if(sub==='search'){
    source=`${segments('platform',platforms,platform==='both'?'netease':platform,true)}
      <div class="inline-form">${input('query','','歌名或歌手','search','maxlength="96" aria-label="搜索歌曲"') }${btn('search','search','搜索','primary')}</div>
      <div id="results"></div>
      <p class="note">点击结果载入歌词和封面，再按播放键开始计时。这里不会播放音频或操作播放器。</p>`;
  }else{
    source=`${field('manualTitle','歌名',t.title||'','输入歌名')}${field('manualArtist','歌手',t.artist||'','可选')}
      ${row(field('manualDuration','歌曲时长',t.duration?fmt(t.duration):'','分:秒'),field('manualPos','起始位置','','00:00'))}
      <div class="pair actions">${btn('manualMusic','play','开始计时','primary')}${btn('clearMusic','','清空','secondary')}</div>`;
  }
  return `<div class="panel-body music-pane">${playerHeader()}
    ${segments('musicSub',[['auto','自动识别'],['search','搜歌配词'],['manual','手动计时']],sub,true,'inner-tabs')}
    ${source}
    ${line}
    ${group('歌词与校时',`<div class="btns two">${btn('importLrc','upload','导入 LRC','secondary')}${btn('editLrc','pen','编辑歌词','secondary')}</div>
      <div class="sync-row"><span>歌词偏移</span><div class="flex">${tool('decrease','minus','延后 0.5 秒')}<button type="button" data-act="zero" title="重置偏移" id="offsetValue">${Number(c.offset).toFixed(1)} s</button>${tool('increase','plus','提前 0.5 秒')}</div></div>
      <p class="note">正数提前，负数延后。点击数值回到 0 秒。</p>`)}
    ${btn('coverPanel','picture','更换默认专辑封面','secondary full')}
    ${m.mode==='manual'&&sub==='search'?btn('clearMusic','close','清空当前歌曲','linklike'):''}
  </div>`;
}
export function mediaPane(c,sub,g,portrait){
  let body='';
  if(sub==='avatar'){
    const normal=c.avatar==='default'||c.avatar==='file';
    body=`<div class="avatar-chooser${portrait?'':' personal'}">
      ${portrait?`<button class="avatar-choice" ${value('avatar','default')} aria-pressed="${c.avatar==='default'}"><span class="avatar-preview"></span><span>角色立绘</span></button>`:''}
      <button class="avatar-choice" ${value('avatar','obs')} aria-pressed="${c.avatar==='obs'}"><span class="obs-sample">${icon('person',46)}</span><span>外部形象占位</span></button>
      <button class="avatar-choice" data-act="uploadAvatar" aria-pressed="${c.avatar==='file'}"><span>${c.avatarFile?art(c.avatarFile,'contain'):icon('upload',24)}</span><span>上传立绘</span></button>
    </div>
    ${c.avatarFile&&c.avatar!=='file'?btn('useFile','picture','使用上次上传的立绘','secondary full'):''}
    ${c.layout==='solo'?tip('当前为纯画面布局，启用侧栏后才能显示形象。'):''}
    ${c.avatar==='obs'&&(g.hasSide||c.widgets.avatar)?`<p class="slot-dim">X ${g.avatar.x}　Y ${g.avatar.y}　 ${g.avatar.w} × ${g.avatar.h}</p>${tip('此处保留边框底色。把 VTube Studio 或摄像机源放在浏览器源上方即可。')}`:''}
    ${normal?`<p class="note">在预览里拖动立绘可调整位置，双击恢复居中。</p>${range('zoom','形象缩放',c,30,220,'%') }${range('dx','水平位置',c,-90,90,'%') }${range('dy','垂直位置',c,-90,90,'%')}
    ${toggle('mirrored','水平翻转',c)}`:''}
    <div class="btns two">${btn('centerAvatar','undo','恢复位置','secondary')}${btn('hideAvatar','eye',c.avatar==='none'?'显示形象':'隐藏形象','secondary')}</div>
    <p class="note">支持 PNG、JPEG、WebP 和 GIF，每张最多 12 MB。透明立绘效果最佳。</p>`;
  }else if(sub==='gallery'){
    body=`${toggle('gallery','显示滚动图集',c)}
     <div class="inline-form">${btn('uploadImages','plus','添加图片','primary') }${btn('resetGallery','undo','内置图集','secondary')}</div>
     <p class="note">当前图集窗口　${slideSize(c).w} × ${slideSize(c).h} px</p>
     <div class="media-list">${c.galleryItems.map((m,i)=>`<div class="media-row" draggable="true" data-index="${i}"><button type="button" data-act="showImage" data-i="${i}" class="media-thumb" title="立即展示这张图片" aria-label="展示第 ${i+1} 张">${art(m,'cover',c)}</button>
      <span>${String(i+1).padStart(2,'0')}</span>
      ${tool('cropGallery','scan','调整裁剪',`data-i="${i}"`)}
      ${tool('replaceGallery','upload','替换图片',`data-i="${i}"`)}
      ${tool('previousImage','left','向前移动',`data-i="${i}" ${i===0?'disabled':''}`)}
      ${tool('nextImage','right','向后移动',`data-i="${i}" ${i===c.galleryItems.length-1?'disabled':''}`)}
      ${tool('removeImage','trash','从图集中移除',`data-i="${i}"`)}</div>`).join('')}</div>
      <p class="note">点击缩略图立即展示，拖动行可排序。最多 24 张，每张不超过 12 MB。</p>
      ${toggle('galleryPause','暂停轮播，保留当前图片',c)}
      ${range('seconds','切换间隔',c,2,120,' 秒')}
      ${segments('fit',[['cover','填充裁切'],['contain','完整显示']],c.fit)}`;
  }else if(sub==='images'){
    body=`${toggle('useArt','显示内置 AI 插画',c)}
      ${toggle('pinCover','固定封面，不跟随歌曲切换',c)}
      <p class="note">点击图片或上传按钮更换，裁剪会保留原图。若播放时也想显示自己的图片，请开启固定封面。</p>
      <div class="media-list">${Object.entries(imageLabels).filter(([id])=>!['thumbChat','thumbAway','thumbEnd','chat','away','end'].includes(id)||id===c.scene).map(([id,name])=>`<div class="media-row slot-row">
        <button class="media-thumb" data-act="uploadSlot" data-slot="${id}" title="更换${name}">${slotArt(c,id)||(id==='logo'?`<img src="${mediaURL('/art/pugua.png')}" alt="">`:icon('picture'))}</button>
        <span>${name}</span>
        ${c.imageSlots?.[id]?tool('cropSlot','scan','调整裁剪',`data-slot="${id}"`):''}
        ${tool('uploadSlot','upload','更换'+name,`data-slot="${id}"`)}
        ${tool('resetSlot','undo','重置'+name,`data-slot="${id}" ${c.imageSlots?.[id]?'':'disabled'}`)}</div>`).join('')}</div>`;
  }else{
    body=`<div class="field">${label('控制台壁纸','<small class="dim">仅自己可见</small>')}
      <div class="bg-ops">${btn('uploadSlot','upload','上传壁纸','linklike','上传控制台壁纸','data-slot="wallpaper"')}
      ${c.imageSlots.wallpaper?btn('resetSlot','trash','恢复默认','linklike','移除控制台壁纸','data-slot="wallpaper"'):''}</div></div>
      ${line}${label('直播底图')}
      <div class="background-tile">${slotArt(c,c.scene==='game'?'frame':c.scene)}</div>
      ${c.scene==='game'?btn('uploadSlot','upload','更换直播底图','primary full','更换直播底图','data-slot="frame"'):btn('uploadScene','upload','上传场景背景','primary full')}
      ${btn('coverPanel','images','管理封面与底图','secondary full')}
      ${c.scene==='game'?btn('resetSlot','undo','恢复默认背景','secondary full','恢复默认背景','data-slot="frame"'):btn('resetBg','undo','恢复内置背景','secondary full')}
      ${tip('底图和封面随场景保存。游戏窗口会保持透明，方便在直播软件中叠加游戏画面。')}`;
  }
  return segments('mediaSub',[['avatar','形象'],['gallery','图集'],['images','图片'],['background','背景']],sub,true,'inner-tabs')+`<div class="panel-body">${body}</div>`;
}

export function sceneButtons(c){
  const custom=c.sceneBook.slice(2),selected=custom.find(e=>e.id===c.currentScene);
  const scene=(id,name,glyph,bg,n,action='')=>`<button type="button" class="scene" ${action?`data-act="${action}"`:value('scene',id)} title="${esc(name)}${n?' · '+n:''}" aria-pressed="${c.currentScene===id}">
    <div class="scene-art">${bg}</div><span class="scene-copy">${icon(glyph,21)}<span>${esc(name)}</span></span><i>${icon('check',14)}</i></button>`;
  return scene('game','游戏直播','game',slotArt(c,'thumbGame'),1)+scene('sing','唱歌直播','note',art('art:1'),2)+
    (custom.length?`<label class="scene custom-scene" data-active="${!!selected}"><div class="scene-art">${art('art:2')}</div>
      <span class="scene-copy">${icon('layers',21)}<span ${selected?'translate="no"':''}>${selected?esc(selected.name):'自定义'}</span>${chevron()}</span>
      <select id="quickScene" aria-label="切换自定义场景"><option disabled ${selected?'':'selected'}>自定义</option>
      ${custom.map((e,i)=>`<option translate="no" value="${e.id}" ${e===selected?'selected':''}>${esc(e.name)}${i<7?' · '+(i+3):''}</option>`).join('')}
      <option value="new">＋ 另存为新场景</option><option value="manage">管理自定义场景</option></select><i>${icon('check',14)}</i></label>`:
    scene('custom','自定义','plus',art('art:2'),'','saveScene'));
}
export function shell(conn) {
 return `<header class="mast"><div class="bar">
   <div class="tool-heading">
     ${conn.draft||conn.publicMode?`<a class="toolbox-back" href="${esc(document.documentElement.dataset.home||'https://cal.pugua.net/')}" aria-label="返回首页" title="返回 Conium Acid 的工具箱首页">${icon('homeArrow',18)}返回首页</a>`:''}
     <div class="brand"><img src="${mediaURL('/art/pugua.png')}" alt=""><h1>蒲瓜弹幕姬</h1><span class="edition-name">${conn.draft?'网页版':conn.publicMode?'自建服务':'本地版'}</span></div>
   </div>
   <nav aria-label="控制台">${Object.entries(tabs).map(([k,[ic,l]])=>`<button data-act="nav" data-tab="${k}">${icon(ic,19)}<span>${l}</span></button>`).join('')}</nav>
   <div class="mast-actions">
    ${conn.device?'<button class="device-state" type="button" id="deviceIndicator" hidden data-act="devices"></button>':''}
    <div class="saved" id="saved" role="status">${icon(conn.draft?'check':'cloud',18)}<span>同步中</span></div>
    <span class="bar-sep"></span><button type="button" class="tool lang-toggle" title="Switch to English" aria-label="Switch to English" lang="en">EN</button>${tool('theme','moon','切换深浅外观') }${tool('help','help','OBS/B站直播姬 接入指南')}
    ${conn.draft?`<div class="copy-group">${btn('obs','monitor','下载本地版','primary')}<button type="button" data-act="more" class="drop" title="导入与导出" aria-label="导入与导出">${chevron()}</button></div>`:
    `<div class="copy-group"><button type="button" data-act="copy" aria-label="复制 OBS/B站直播姬 链接" title="复制 OBS/B站直播姬 链接" class="btn primary">${icon('copy',17)}<span>复制<span class="obs-name"> OBS/B站直播姬 </span> 链接</span></button><button type="button" data-act="outputs" class="drop" title="分离输出与接入指南" aria-label="分离输出与接入指南">${chevron()}</button></div>`}
   </div></div></header>
  <main class="desk">
   <section class="workspace">
     <section id="preview" class="preview glass">
      <div class="panel-title preview-title">
        <h2>${icon('monitor',21)}实时预览</h2><small class="dimensions mono" id="viewSize"></small>
        <div class="preview-actions">
          <span class="edit-history" role="group" aria-label="编辑历史">${tool('undo','back','撤销 (Ctrl + Z)')}${tool('redo','forward','重做 (Ctrl + Shift + Z)')}${tool('historyPanel','logbook','历史记录 (H)')}</span>
          ${btn('arrange','scan','编辑布局','linklike arrange-btn','编辑布局 · 也可直接点击或拖动组件','aria-pressed="false"')}
          <label class="demo-label"><span>示例画面</span><span class="switch small"><input type="checkbox" role="switch" id="demo" checked><i></i></span></label>
          <span class="bar-sep"></span>${tool('pop','pop',conn.draft?'在新窗口查看无示例画面':'打开正式画面') }${tool('expand','expand','全屏预览')}
        </div>
      </div>
      <div class="view-wrap"><div id="stage" class="stage-host"></div></div>
      ${transformBar()}
      <div class="measure"><div class="measure-info" id="gameMeasures"></div>
        <div class="editing-buttons">
          ${tool('freeTransform','xform','自由变换 (T)')}
          ${tool('rulers','rulers','显示或隐藏标尺 (R)')}
          ${tool('guideMenu','guides','标尺与参考线')}
        </div>
        <div class="measure-actions">${btn('shortcuts','keymap','快捷键','linklike','快捷键 (?)')}${conn.draft?btn('standalone','download','导出 HTML','linklike','导出当前场景为独立 HTML'):btn('help','help','接入指南','linklike','OBS/B站直播姬 接入指南')}</div></div>
     </section>
     <section class="quick glass">
       <div class="panel-title"><h2>${icon('layers',21)}场景切换</h2><div class="scene-actions">
         ${btn('saveScene','plus','另存为','linklike','将当前画面另存为新场景')}
         ${btn('importScene','upload','导入','linklike','导入场景 JSON 或独立 HTML')}
         ${btn('exportScene','download','导出','linklike','导出当前场景和素材')}
         ${tool('manageScenes','adjust','管理自定义场景')}</div></div>
       <div class="scene-options" id="sceneOptions"></div>
     </section>
     ${conn.draft?`<section class="edition-note glass">${icon('monitor',18)}<div><b>网页版</b><span>在这里排版、试效果。接收真实弹幕、同步桌面音乐，请在直播电脑上运行本地版。</span></div>${btn('obs','','接入 OBS/B站直播姬','linklike')}</section>`:''}
   </section>
   <aside class="inspector glass">
    <div class="panel-title"><h2 id="panelTitle"></h2><div class="tools">
      <button type="button" class="btn tool" id="stopSpectrum" data-act="spectrumSource" data-item="stop" title="断开声音" aria-label="断开声音" hidden>${icon('mixer',18)}</button>
      <button type="button" class="btn tool" data-say="stop" title="停止弹幕朗读" aria-label="停止弹幕朗读" hidden>${icon('voice',18)}</button>
      ${tool('toPreview','monitor','回到预览') }${tool('undo','back','撤销 (Ctrl + Z)') }${tool('redo','forward','重做 (Ctrl + Y)') }${tool('historyPanel','logbook','历史记录 (H)')}<span class="bar-sep"></span>${tool('more','more','导入、导出与重置配置')}</div>
    </div>
    <div id="controls"></div>
   </aside>
  </main>`;
}
