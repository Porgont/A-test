import {icon} from './icons.mjs';
import {transformBar,transformActions} from './transform.mjs';
import {art,slotArt,mediaURL} from './stage.mjs';
import {imageLabels,sceneTemplates,maxCustomScenes} from './core.mjs';
import {customScenes,sceneShortcuts} from './scenes.mjs';
import {layerRows,layerName,canvasRatio,canvasAppearance} from './layers.mjs';
import {sceneOverrides} from './stylemodel.mjs';
import {scenes,sceneName,skins,canvases,geometry,resolution,titleOf,esc,fmt,providers,widgetOn,isHidden} from './core.mjs';
import {btn,tool,chevron,value,label,tip,line,input,field,textInput,number,select,toggle,range,row,segments,group} from './controls.mjs';
// 直播工具独立版本线：网页版冻结在 V4.3，本地版统一从独立 GitHub 仓库 Releases 下载。
export const LIVE_VERSION='4.3';
export const LIVE_RELEASES_URL='https://github.com/Porgont/PuguaLive/releases/latest';
export const LIVE_DOWNLOAD_URL='https://github.com/Porgont/PuguaLive/releases/download/v4.3/PuguaLive-4.3.zip';
export const tabs={design:['layout','场景编辑'],danmu:['chat','弹幕连接'],music:['note','音乐同步'],media:['images','素材管理']};
function layoutThumb(name){
  const blocks=name==='game'?[[5,5,46,3],[5,11,46,21],[5,35,26,5],[33,35,18,5],[54,5,17,16],[54,23,17,7],[54,32,17,8]]:
    name==='sing'?[[5,8,15,15],[23,8,29,32],[5,25,15,15],[55,5,16,3],[55,12,16,3],[55,17,16,22]]:
    [[5,12,15,3],[23,8,29,32],[5,17,15,18],[55,5,16,3]];
  return `<svg viewBox="0 0 76 45" class="layout-thumb" aria-hidden="true"><rect x="1" y="1" width="74" height="43" rx="3" fill="none" stroke="currentColor" stroke-width="2"/>
    ${blocks.map(([x,y,w,h],i)=>`<rect opacity="${i===1?.26:i%2?.62:.9}" x="${x}" y="${y}" width="${w}" height="${h}" rx="1" fill="currentColor"/>`).join('')}</svg>`;
}
function layoutSection(c){
  const g=geometry(c);
  return `<div class="field">${label('预设')}
   <div class="layout-choices scene-templates ca-scene-presets">${Object.entries(sceneTemplates).map(([id,name])=>`<button type="button" data-act="applyTemplate" data-tab="${id}">${layoutThumb(id)}<span>${name}</span></button>`).join('')}</div>
   <p class="note">点击套用 1920 × 1080 预设，替换当前场景的组件和背景，保留昵称与标题。可撤销。要保留各自的修改，请用预览下方的「场景切换」。</p></div>
   <div class="scene-layout">${icon('layers',18)}<span ${c.currentScene?.startsWith('scene-')?'translate="no"':''} title="${esc(sceneName(c))}">${esc(sceneName(c))}</span>${btn('copyScene','copy','复制其他场景','linklike')}</div>
   ${row(select('canvas','外框比例',canvases,c.canvas),canvasRatio(c))}
   ${c.canvas==='custom'?row(number('customW','外框宽度 (px)',c,320,7680),number('customH','外框高度 (px)',c,320,7680)):`<div class="field">${label('输出分辨率',`<small class="dim mono">${g.w} × ${g.h}</small>`)}
   ${segments('height',[720,1080,1440,2160].map(v=>[v,v+'p']),c.height,false,'density')}</div>`}
   ${canvasAppearance(c)}
   ${line}
   ${textInput(scenes[c.scene].field,c.scene==='game'?'直播标题':'场景文案',c)}
   ${textInput('streamer','主播昵称',c,32)}
   ${c.scene==='away'?`<div class="field">${label('离开倒计时') }
   ${segments('breakMinutes',[[0,'关闭'],[3,'3 分钟'],[5,'5 分钟'],[10,'10 分钟']],c.breakMinutes)}
   ${c.breakMinutes?btn('count','undo','重新开始计时','linklike'):''}</div>`:''}
   ${line}${range('padding','边框间距',c,8,40,' px')}
   ${g.hasSide&&!g.portrait?range('sideSize','侧栏宽度',c,17,32,'%'):''}
   ${g.portrait?tip('竖向或方形画布会将弹幕移到画面下方。'):''}`;
}
function backgroundSection(c){
  const file=c.imageSlots.frame,mode=c.frameMode==='none'?'none':file&&c.frameMode!=='default'?'auto':'default';
  return `<div class="field">${label('直播底图','<small class="dim">当前场景</small>')}
    <div class="bg-choice">
      <button type="button" ${value('frameMode','default')} aria-pressed="${mode==='default'}"><span class="background-tile bg-original" style="--bg-tone:${skins[c.skin].bg}"></span>默认背景</button>
      <button type="button" ${value('frameMode','none')} aria-pressed="${mode==='none'}"><span class="background-tile bg-none"></span>无背景</button>
      <button type="button" ${file?value('frameMode','auto'):'data-act="uploadSlot" data-slot="frame"'} aria-pressed="${mode==='auto'}">
        <span class="background-tile">${file?slotArt(c,'frame'):icon('upload',22)}</span>${file?'我的背景':'上传背景'}</button>
    </div>
    ${file?`<div class="bg-ops">${btn('uploadSlot','upload','换图','linklike','更换背景','data-slot="frame"')}${btn('cropSlot','scan','裁剪','linklike','裁剪背景','data-slot="frame"')}${btn('resetSlot','trash','移除','linklike','移除背景','data-slot="frame"')}</div>`:''}
    <p class="note">${mode==='none'?'不铺底图，整个画面背景完全透明。适合直接叠加在直播软件画面上方。':'底图铺在所有组件下方。透明画布区域会露出直播软件里的下层画面。'}</p>
  </div>`;
}
function skinSection(c){
  const overridden=sceneOverrides(c);
  const presets=[
    ['ice','晴空蓝','ice',''],['night','星夜蓝','night',''],['mint','薄荷绿','mint',''],
    ['rose','樱花粉','rose',''],['neon','暗夜霓虹','night','#7df9ff'],['mono','极简黑白','ice','#2d3440']
  ];
  const activePreset=presets.find(([, ,skin,accent])=>c.skin===skin&&(c.accent||'')===accent)?.[0]||'';
  return `<div class="field">${label('整体风格预设','<small class="dim">一键换色</small>')}<div class="skin-presets">${presets.map(([id,name,skin,accent])=>
    `<button type="button" data-act="stylePreset" data-skin="${skin}" data-accent="${accent}" aria-pressed="${activePreset===id}" style="--sw:${accent||skins[skin].accent};--sh:${skins[skin].bg}"><i></i><span>${name}</span>${activePreset===id?icon('check',13):''}</button>`).join('')}</div></div>
    <div class="field">${label('边框主题')}<div class="skins">${Object.entries(skins).map(([id,s])=>
    `<button ${value('skin',id)} aria-label="${s.name}" title="${s.name}" aria-pressed="${id===c.skin}">
      <i style="--sw:${s.accent};--sh:${s.bg}">${id===c.skin?icon('check'):''}</i><span>${s.name}</span></button>`).join('')}</div></div>
    ${backgroundSection(c)}
    <div class="toggle-line"><span>自定义强调色</span><div class="flex">
      <label class="color-pick"><input aria-label="强调色" type="color" data-setting="accent" value="${c.accent||skins[c.skin].accent}"><code>${(c.accent||skins[c.skin].accent).toUpperCase()}</code></label>
      ${tool('resetColor','undo','恢复主题色')}</div></div>
    ${line}${range('glass','默认底板不透明度',c,20,100,'%')}
    ${range('blur','默认背景模糊',c,0,45,' px')}
    <p class="note">适用于弹幕列表、歌曲卡片和移出顶栏的直播标题。其他图层可在「文字与图层效果」中单独设置。</p>
    ${overridden.length?`<div class="override-banner"><em class="override-badge">已覆盖</em><div><span>以下图层已单独设置不透明度或背景模糊：</span> ${overridden.map(id=>`<span${c.layerState[id]?.name?' translate="no"':''}>${esc(layerName(c,id))}</span>`).join(c.language==='en'?', ':'、')} ${btn('resetGlobalOverrides','undo','恢复跟随场景','linklike')}</div></div>`:''}
    ${toggle('decor','星形发夹与蝴蝶结装饰',c)}
    ${toggle('effects','图集过渡、音波与时钟动效',c)}
    ${line}<button type="button" class="btn secondary full css-entry" data-act="openCSS">${icon('pen',16)}<span>自定义 CSS</span>${c.customCSS?'<small>已设置</small>':''}</button>
    <p class="note">直接用 CSS 微调当前场景的任意组件。仅作用于直播画面，支持导出与独立 HTML。</p>
    ${line}${tip('模糊作用于网页内部的玻璃面板。直播软件里的下层画面会保持清晰。')}
  `;
}
export function layersDockPane(c,dockTab='layers'){
  return `<div class="panel-body">${layerRows(c,dockTab)}</div>`;
}
export function designPane(c,sub){
  const quickIds=['chat','cards','rolling'].filter(id=>widgetOn(c,id));
  const quickBar=quickIds.length?`<div class="part-empty-quick"><span>快速编辑</span><div>${quickIds.map(id=>`<button type="button" class="btn secondary" data-act="pickWidget" data-item="${id}">${esc(layerName(c,id))}</button>`).join('')}</div></div>`:'';
  const partBody=`<div id="partFields" hidden></div><div id="partEmptyHint" class="part-empty-hint">${icon('layers',28)}<strong>未选中图层</strong><p>在左侧「组件管理」或预览画面中点击任意图层，即可在此调整文字排版、图层效果与参数。</p>${quickBar}<button type="button" class="btn linklike" data-act="globalLook">${icon('adjust',15)}全局设置（批量修改多图层）</button></div>`;
  return segments('designSub',[['layout','布局'],['style','样式'],['parts','属性']],sub,true,'inner-tabs')+
   `<div class="panel-body">${sub==='layout'?layoutSection(c):sub==='style'?skinSection(c):partBody}</div>`;
}

function layerShortcut(c,kind,id){
  const added=widgetOn(c,id);
  return btn('manageLayer',added?'layers':'plus',added?'组件管理':'前往组件库','linklike',
    added?'在组件管理中定位图层':'在组件库中找到此组件','data-tab="'+kind+'"');
}
const sourceNotes={
  public:['房间号','填房间号就能用，免登录、免装扩展。可接收实时弹幕、B 站头像和平台推送的礼物等互动。','访客昵称可能打码，弹幕可能不全。近期记录有延迟，也可能为空。'],
  relay:['网页转发','想看完整昵称和表情图，优先选这个。扩展 1.3.4 可同时读取当前直播页新弹幕的公开头像，无须 Cookie。','要装扩展并保持直播页打开。仅覆盖开启转发后新到达的消息头像，礼物、上舰等不转发。'],
  supplement:['网页补收','从网页聊天区补上房间号漏收的弹幕，保留实时头像和礼物等互动。扩展 1.3.4 还可读取当前页新弹幕的公开头像并按编号合并。','要装扩展并保持直播页打开。两边都没收到的消息无法补回。'],
  open:['开放平台','适合主播本人。授权后可直接收弹幕、礼物、上舰和醒目留言，无需打开直播页。','需要项目、开发密钥和主播身份码。昵称、头像和表情以授权结果为准。'],
  recent:['近期记录（自动补收）','房间号模式自动查询近期弹幕，补充实时连接漏掉的消息。','有延迟，只能补到列表里还有的弹幕。部分房间的列表为空。'],
  page:['独立浏览器（备用）','实时连接失败时，临时用 Edge 或 Chrome 读取公开聊天，无需扩展。','只能读到访客可见的弹幕。不会使用你的登录状态，昵称可能打码。']
};
function sourceHelp(mode,heading=false){
  const [title,pros,limits]=sourceNotes[mode]||sourceNotes.public;
  const advice=mode==='public'?'<p class="source-advice"><b>建议：</b><span>搭配房间号+网页补收是目前最好用的弹幕接收方案，因为目前房间号获取弹幕在大流量的情况下会漏非常多弹幕</span></p>':'';
  return `<div class="source-help">${heading?`<strong>${title}</strong>`:''}${advice}<dl><dt>优势</dt><dd>${pros}</dd><dt>局限</dt><dd>${limits}</dd></dl></div>`;
}
function supplementSteps(local){
  return `<ol class="supplement-steps">
    <li><span>在本地版「房间号」输入号码或链接，点「连接直播间」，留在当前页。</span></li>
    <li><span>首次使用时，在看直播的 Edge 或 Chrome 中加载新版解压目录里的 app/browser-bridge 扩展。</span>
      ${local?btn('supplement','link','查看安装图解','linklike'):''}</li>
    <li><span>连接成功后，点「开启补收并复制转发码」。转发码只给自己的扩展使用。</span>
      ${local?`<div class="actions">${btn('activateSupplement','copy','开启补收并复制转发码','primary full','开启补收并复制转发码','disabled aria-describedby="supplementNote"')}${btn('stopSupplement','','停止补收','linklike','停止补收','hidden')}</div>`:''}</li>
    <li><span>用装好扩展的浏览器打开同一直播间，展开聊天区。想看完整昵称可先登录 B 站。点地址栏旁的拼图图标，选择「蒲瓜 · B 站弹幕转发」，粘贴转发码，点「转发此房间」。</span>
      ${local?'<a id="supplementRoom" target="_blank" rel="noopener noreferrer" hidden><span>打开直播间</span> <b translate="no"></b> ↗</a>':''}</li>
  </ol>
  <p class="note">看到「网页补收中」就接通了。只统计额外收到的新弹幕，补收 0 条也可能正常。刷新直播页后，再点一次「转发此房间」。</p>`;
}
function supplementSection(local){
  if(!local)return `<details class="source-options supplement-intro"><summary>网页补收 · 减少漏弹幕</summary><p class="note">房间号漏收时，可从同一直播间的网页聊天区补充弹幕，同时保留礼物等互动。</p>${supplementSteps(false)}</details>`;
  return `<section id="chatSupplement" tabindex="-1" aria-labelledby="supplementTitle">
    <div class="supplement-heading"><h3 id="supplementTitle">${icon('signal',18)}<span>网页补收 · 减少漏弹幕</span></h3>
      <span id="supplementState"></span></div>
    <p id="supplementNote" role="status"></p>
    ${sourceHelp('supplement')}
    ${supplementSteps(true)}
  </section>`;
}
export function connectPane(c,area,mode,bili,conn,voice=''){
  let body='';
  if(area==='speech')body=voice;
  else if(conn.draft){
    body=`${group('弹幕测试',`<div class="inline-form">${input('testText','','输入一条测试弹幕','text','maxlength="160" aria-label="测试弹幕"')}${btn('sendTest','','发送','primary')}</div>
        <div class="inline-form queue-actions">${btn('burstTest','play','连发 5 条','secondary')}${btn('stopBurst','stop','停止连发','linklike')}<small class="dim">按 1.2 秒间隔模拟队列</small></div>
        <p class="note">仅在预览里显示。请到「场景编辑 → 组件」选择图层，调整头像、头衔和显示方式。</p>`,btn('clearChat','trash','清屏','linklike'))}
      ${line}
      <div class="live-callout"><strong>连接 B 站直播间</strong><p>本地版支持房间号、网页转发和直播开放平台，可把新消息同步到 OBS/B站直播姬。</p>
      <details class="source-options"><summary>本地版怎么选弹幕来源？</summary>${Object.keys(sourceNotes).map(id=>sourceHelp(id,true)).join('')}</details>
      ${supplementSection(false)}
      ${btn('obs','signal','下载本地版','secondary full')}</div>`;
  }else{
    const open=mode==='open',relay=mode==='relay';
    body=`<div class="status-box"><div class="status-line" id="connectionState"></div><p id="connectionNote" role="status"></p><p id="reception" hidden></p><p id="portraitStats" translate="no" hidden></p></div>
      ${segments('biliMode',[['public','房间号'],['relay','网页转发'],['open','开放平台']],mode,true)}
      ${sourceHelp(mode)}
      ${open?`${conn.hasCredentials?'':`${field('appId','项目 ID','','App ID') }
        ${field('bkey','开发密钥 ID','','Access Key ID','password')}
        ${field('secret','开发密钥','','Access Key Secret','password')}`}
        <label class="field">${label('主播身份码','<a href="https://play-live.bilibili.com/" rel="noreferrer" target="_blank">去获取 ↗</a>') }
        ${input('code','','在直播互动应用中心获取','password')}</label>
        ${tip('使用直播开放平台的项目和开发密钥。只在本机或 HTTPS 站点输入，网页不会把密钥写入配置文件。')}`:
        `${relay?field('room','限定房间号（可留空）',bili.mode===mode?bili.room||'':'','留空时跟随你选择的第一个房间'):
         `<div class="field">${label('<label for="room">B 站直播间</label>',conn.relay?btn('jumpSupplement','signal','漏弹幕？试试网页补收','linklike supplement-jump','漏弹幕？试试网页补收','aria-controls="chatSupplement"'):'')}
         ${input('room',bili.mode===mode?bili.room||'':'','房间号或 live.bilibili.com 链接')}</div>`}
         ${relay?`${tip('想看完整昵称，可先在浏览器中登录 B 站。刷新直播页后请重新点「转发此房间」。')}
          ${conn.publicMode?btn('devices','link','管理直播电脑','secondary full'):conn.relay?btn('showRelay','link','安装步骤和转发码','secondary full'):tip('请在直播电脑上打开本地控制台获取转发码。')}`:
           `<label class="checkline"><input type="checkbox" id="history" checked>连接时显示最近的弹幕</label>
            ${conn.roomBrowser?`<label class="checkline"><input type="checkbox" id="roomPage" checked>实时连接不可用时启用独立浏览器</label>
              ${tip('自动用临时、静音的 Edge 或 Chrome 读取该房间的公开聊天。无需扩展，不使用你的登录信息，断开后关闭。')}`:
              tip('优先连接实时弹幕。若平台未提供实时连接，每 5 秒检查一次近期记录，部分房间可能返回空列表。')}`}`}
      <div class="pair actions">${btn('connect','signal',relay?(conn.relay?'接收并复制转发码':'接收转发'):'连接直播间','primary') }${btn('disconnect','','断开','secondary')}</div>
      ${mode==='public'?supplementSection(!!conn.relay):''}
      ${mode==='public'?btn('useRelay','link','改用网页转发','secondary full','改用网页转发','hidden'):''}
      ${mode==='public'?`<details class="source-options source-extra"><summary>房间号还有哪些补收方式？</summary>
        ${sourceHelp('recent',true)}${conn.roomBrowser?sourceHelp('page',true):''}
      </details>`:''}
      <details class="source-options"><summary>昵称、表情或弹幕不全怎么办？</summary>
        <p class="note">昵称｜在「场景编辑 → 组件」里选中弹幕图层，检查是否显示昵称。若仍有星号，确认登录后的直播网页能看到全名，再用网页转发或网页补收。</p>
        <p class="note">头像｜用「房间号」接收实时头像，网页补收可按弹幕编号合并资料。主播发言可用本房间的公开头像。未提供头像时，默认不显示备用图标。</p>
        <p class="note">表情｜收到可用的图片就显示原图，缺图或加载失败时显示带「表情」标记的名称。</p>
        <p class="note">漏收｜先看「新弹幕」计数。计数增加却没显示时，先看「场景编辑 → 组件」里是否有可见的弹幕图层，再检查过滤词、自动淡出、条数和组件高度。计数也偏少时，可对照直播网页尝试补收。</p>
      </details>
      ${line}
      ${group('弹幕测试',`<div class="inline-form">${input('testText','','发一条测试弹幕','text','maxlength="160" aria-label="测试弹幕"') }${btn('sendTest','','发送','secondary')}</div><p class="note">${conn.draft?'只在当前浏览器预览，不会发送到 B 站。':'会显示在 OBS/B站直播姬 画面里，不会发送到 B 站。'}</p>`,btn('clearChat','trash','清屏','linklike'))}
    `;
  }
  if(area!=='speech')body+=line+`<label class="field">${label('过滤关键词')}<textarea data-setting="blocked" maxlength="600" placeholder="用逗号或换行分隔，匹配昵称和内容">${esc(c.blocked)}</textarea></label>`+tip('关键词过滤对所有弹幕、互动提醒和朗读同时生效。');
  return segments('chatSub',[['connect','数据来源'],['speech','弹幕朗读']],area,true,'inner-tabs chat-tabs')+`<div class="panel-body">${body}</div>`;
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
export function mediaPane(c,sub){
  let body='';
  if(sub!=='background'){
    body=`${toggle('useArt','显示内置 AI 插画',c)}
      <p class="note">点击图片或上传按钮更换，裁剪会保留原图。若想固定使用默认专辑封面，请在「歌曲卡片」或「旋转唱片」组件管理中开启。</p>
      <div class="media-list">${Object.entries(imageLabels).filter(([id])=>!['thumbChat','thumbAway','thumbEnd','chat','away','end','chatIcon','frame','wallpaper'].includes(id)||id===c.scene).map(([id,name])=>`<div class="media-row slot-row">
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
      ${tip('底图和封面随场景保存。透明画布区域会露出直播软件里的下层画面。')}`;
  }
  return segments('mediaSub',[['images','图片'],['background','背景']],sub==='background'?'background':'images',true,'inner-tabs')+`<div class="panel-body">${body}</div>`;
}

export function sceneButtons(c){
  const custom=customScenes(c);
  const scene=(id,glyph,bg,name=sceneTemplates[id])=>`<button type="button" class="scene" ${id==='custom'?'data-act="saveScene"':value('scene',id)}
    title="${esc(name)}${sceneShortcuts[id]!=null?' · '+sceneShortcuts[id]:''}" ${id===c.currentScene?'aria-current="true"':''}>
    <div class="scene-art">${bg}</div><span class="scene-copy">${icon(glyph,21)}<span>${esc(name)}</span></span></button>`;
  const strip=custom.map(({id,name},index)=>{
    const on=id===c.currentScene,n=index<7?index+3:null;
    return `<button type="button" class="scene-tab" ${value('scene',id)} title="${esc(name)}" translate="no"
      ${n?'aria-keyshortcuts="'+n+'"':''} ${on?'aria-current="true"':''}>
      ${n?'<kbd aria-hidden="true">'+n+'</kbd>':icon('layers',14)}<span>${esc(name)}</span>${on?icon('check',15):''}</button>`;
  }).join('');
  return scene('game','game',slotArt(c,'thumbGame'))+scene('sing','note',art('art:1'))+scene('chat','chat',art('art:2'))+
    scene('custom','plus',art('art:3'),'新建场景')+(custom.length?`<div class="scene-shelf">
      <span class="scene-total"><span>自定义</span> <b>${custom.length} / ${maxCustomScenes}</b></span>
      ${tool('moveScenes','v','向前浏览场景','data-step="-1" hidden')}
      <div class="scene-track" role="group" aria-label="切换自定义场景">${strip}</div>
      ${tool('moveScenes','v','向后浏览场景','data-step="1" hidden')}</div>`:'');
}
export function shell(conn) {
 return `<header class="mast"><div class="bar">
   <div class="tool-heading">
     ${conn.draft||conn.publicMode?`<a class="toolbox-back" href="${esc(globalThis.document?.documentElement?.dataset.home||'https://cal.pugua.net/')}" aria-label="返回首页" title="返回 Conium Acid 的工具箱首页">${icon('homeArrow',18)}返回首页</a>`:''}
     <div class="brand"><img src="${mediaURL('/art/pugua.png')}" alt=""><h1>蒲瓜牌直播工具</h1><span class="edition-name">${conn.draft?'网页版 · 已冻结':conn.publicMode?'自建服务':'本地版'}</span></div>
   </div>
   <nav aria-label="控制台">${Object.entries(tabs).map(([k,[ic,l]])=>`<button data-act="nav" data-tab="${k}">${icon(ic,19)}<span>${l}</span></button>`).join('')}</nav>
   <div class="mast-actions">
    ${conn.device?'<button class="device-state" type="button" id="deviceIndicator" hidden data-act="devices"></button>':''}
    <div class="saved" id="saved" role="status">${icon(conn.draft?'check':'cloud',18)}<span>同步中</span></div>
    <span class="bar-sep"></span><button type="button" class="tool lang-toggle" title="Switch to English" aria-label="Switch to English" lang="en">EN</button>${tool('theme','moon','切换深浅外观') }${tool('help','help','OBS/B站直播姬 接入指南')}
    ${conn.draft?`<div class="copy-group"><a class="btn primary" href="${LIVE_DOWNLOAD_URL}" target="_blank" rel="noopener noreferrer" title="下载本地版（GitHub Releases 直链）" aria-label="下载本地版（GitHub Releases 直链）" style="text-decoration:none">${icon('monitor',17)}<span>下载本地版</span></a><button type="button" data-act="more" class="drop" title="导入与导出" aria-label="导入与导出">${chevron()}</button></div>`:
    `<div class="copy-group"><button type="button" data-act="copy" aria-label="复制 OBS/B站直播姬 链接" title="复制 OBS/B站直播姬 链接" class="btn primary">${icon('copy',17)}<span>复制<span class="obs-name"> OBS/B站直播姬 </span> 链接</span></button><button type="button" data-act="outputs" class="drop" title="分离输出与接入指南" aria-label="分离输出与接入指南">${chevron()}</button></div>`}
   </div></div></header>
  <div class="mobile-view-tabs" role="tablist" aria-label="移动端视图切换">
    <button type="button" data-act="mobileView" data-item="preview" aria-pressed="true">${icon('monitor',16)}<span>预览</span></button>
    <button type="button" data-act="mobileView" data-item="layers" aria-pressed="false">${icon('layers',16)}<span>组件</span></button>
    <button type="button" data-act="mobileView" data-item="inspector" aria-pressed="false">${icon('adjust',16)}<span>设置</span></button>
  </div>
  <main class="desk" data-mobile-view="preview">
   <section class="workspace">
     <section id="preview" class="preview glass">
      <div class="panel-title preview-title">
        <h2>${icon('monitor',21)}实时预览</h2><small class="dimensions mono" id="viewSize"></small>
        <div class="preview-actions">
          <span class="edit-history" role="group" aria-label="编辑历史">${tool('undo','back','撤销 (Ctrl + Z)')}${tool('redo','forward','重做 (Ctrl + Shift + Z)')}${tool('historyPanel','logbook','历史记录 (H)')}</span>
          ${btn('togglePreview','pause','暂停预览','linklike preview-pause-btn','暂停控制台预览以降低直播占用（不影响 OBS/直播姬输出）','aria-pressed="false"')}
          ${btn('arrange','scan','编辑布局','linklike arrange-btn','编辑布局 · 也可直接点击或拖动组件','aria-pressed="false"')}
          ${transformActions()}
          <label class="demo-label"><span>示例画面</span><span class="switch small"><input type="checkbox" role="switch" id="demo" checked><i></i></span></label>
          <span class="bar-sep"></span>${tool('pop','pop',conn.draft?'在新窗口查看无示例画面':'打开正式画面') }${tool('expand','expand','全屏预览')}
        </div>
      </div>
      <div class="view-wrap"><div id="stage" class="stage-host"></div><div id="previewPaused" class="preview-paused-card" hidden><strong>控制台预览已暂停</strong><p>直播画面、弹幕接收、歌曲识别、歌词、朗读和排行榜照常运行。</p>${btn('togglePreview','play','恢复预览','primary')}</div></div>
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
       <div class="panel-title"><h2>${icon('layers',21)}场景切换</h2><span class="ca-scene-current" aria-live="polite"></span><div class="scene-actions">
         ${btn('manageScenes','adjust','管理','linklike','管理自定义场景')}
         ${btn('importScene','upload','导入','linklike','导入场景 JSON 或独立 HTML')}
         ${btn('exportScene','download','导出','linklike','导出当前场景和素材')}
       </div></div>
       <div class="scene-options ca-scene-switcher" id="sceneOptions"></div>
     </section>
     ${conn.draft?`<section class="edition-note glass">${icon('monitor',18)}<div class="edition-note-copy"><b>网页版 · 已冻结（V4.3）</b><span>网页版仅保留在线排版、试弹幕与预览；后续功能更新只随本地版独立版本线发布。下载本地版请前往 GitHub Releases，也可以在接入指南里生成带当前场景与素材的定制 ZIP。</span><div class="edition-note-actions" style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-top:8px"><a class="btn primary" href="${LIVE_DOWNLOAD_URL}" target="_blank" rel="noopener noreferrer" style="text-decoration:none">${icon('download',16)}<span>下载本地版 V4.3</span></a><a class="btn linklike" href="${LIVE_RELEASES_URL}" target="_blank" rel="noopener noreferrer">GitHub Releases 页面 ↗</a>${btn('obs','download','生成带当前场景的定制 ZIP','linklike')}</div></div></section>`:''}
   </section>
   <aside class="layers-dock glass" aria-label="组件管理">
    <div class="panel-title"><h2>${icon('layers',20)}<span>组件管理</span></h2><div class="tools">${btn('globalLook','adjust','全局','linklike dock-global-btn','全局设置：同时修改多个图层的颜色、圆角、模糊和投影')}${tool('toggleLayersDock','left','收起/展开组件管理 (L)')}${tool('toPreview','monitor','回到预览')}</div></div>
    <button type="button" class="dock-rail-btn" data-act="toggleLayersDock" title="展开组件管理 (L)" aria-label="展开组件管理">${icon('right',16)}<span>组件管理</span></button>
    <div id="layersDock"></div>
   </aside>
   <aside class="inspector glass">
    <div class="panel-title"><h2 id="panelTitle"></h2><div class="tools">
      <button type="button" class="btn tool" id="stopSpectrum" data-act="spectrumSource" data-item="stop" title="断开声音" aria-label="断开声音" hidden>${icon('mixer',18)}</button>
      <button type="button" class="btn tool" data-say="stop" title="停止弹幕朗读" aria-label="停止弹幕朗读" hidden>${icon('voice',18)}</button>
      ${tool('toPreview','monitor','回到预览') }${tool('more','more','导入、导出与重置配置')}</div>
    </div>
    <div id="controls"></div>
   </aside>
  </main>
  <div class="live-status-bar" id="liveStatusBar" role="status" aria-live="polite">
    <span class="sb-item" id="sbConn"><i></i><b>未连接</b></span>
    <span class="sb-sep"></span>
    <span class="sb-item" id="sbCount">新弹幕 0 条</span>
    <span class="sb-item" id="sbSup" hidden>补收 0 条</span>
    <span class="sb-sep"></span>
    <button type="button" class="sb-item sb-demo" id="sbDemo" data-act="toggleDemo" title="点击切换示例画面（开播前建议关闭）"><i></i><b>示例画面已开启</b></button>
    <span class="sb-item sb-canvas mono" id="sbCanvas"></span>
    <span class="sb-item sb-right" id="sbPreview">预览运行中</span>
  </div>`;
}
