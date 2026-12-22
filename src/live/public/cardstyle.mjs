// Card-specific fields share the same draft, preview and Apply button as the
// other effects. The selected card type and guard rank are editor state only.
import {esc,cardNames,avatarFrames,instanceConfig,layerKind,widgetTypes} from './core.mjs';
import {trialEvent,createEventCard,cardPalette} from './stream.mjs';
import {icon} from './icons.mjs';
import {plateAt,plateDefaults,plateGeometry,plateSource} from './plates.mjs';
import {plateControls} from './plateeditor.mjs';

const segments=(rows,selected,key)=>`<div class="segments inner-tabs ev-${key}">${Object.entries(rows).map(([id,label])=>
  `<button type="button" data-${key}="${id}" aria-pressed="${id===String(selected)}">${label}</button>`).join('')}</div>`;
// Only the layout editor calls this. A placeholder never becomes a chat row
// or participates in the card queue, its sounds, or expiry timers.
export function emptyCard(c,id){
  const kind=layerKind(c,id),view=instanceConfig(c,id),en=c.language==='en';
  const type=Object.keys(cardNames).find(k=>view.cardOptions?.[k]?.on)||'message';
  const style=view.cardStyles[type];
  const plate=plateAt(view.cardStyles?.[type]?.plates||view.cardPlates);
  const label=en?'Interactive cards':widgetTypes[kind].label;
  const name=c.layerState?.[id]?.name||(c.layers[id]?label+' '+id.split('-')[1]:label);
  const tip=en?'Editor only. Hidden when a card appears.':'空卡片只在控制台显示，有消息时自动隐藏';
  return `<div class="empty-card${plate?' has-plate'+(plate.frame?' has-frame':''):type==='follow'?' compact':''}" title="${tip}"
    style="--slot-radius:${style.radius}em;--slot-tint:${style.tint||'var(--a)'};--card-h:${view.cardHeight||98}em${plate?.frame?';--plate-frame:'+plate.frame:''}">
    ${plate?`<img class="plate-paper" draggable="false" style="${plateGeometry(plate)}" alt="" src="${esc(plateSource(plate.file,c.skin==='night'))}">`:''}
    <span class="slot-icon"${style.pictureSide==='right'?' style="order:1"':''}>${icon(widgetTypes[kind].icon)}</span>
    <span class="slot-body"><b dir="auto">${esc(name)}</b><i></i></span>
    <span class="slot-note">${icon('eye')}${en?'Preview only':'仅预览'}</span>
  </div>`;
}

export function cardExample(type,rank,night){
  return `<div class="ev-view">
    ${segments(cardNames,type,'kind')}
    <div class="event-examples${night?' dark-view':''}">
      <div class="ev-scene-label"><span>${cardNames[type]}</span><button type="button" class="btn tool" data-sky title="切换预览底色" aria-label="切换预览底色">${icon(night?'sun':'moon',16)}</button></div>
      <div class="event-cards"></div>
    </div>
    ${type==='guard'?segments({1:'总督',2:'提督',3:'舰长'},rank,'rank'):''}
    <button type="button" class="btn secondary" data-duplicate>${icon('copy',15)}将效果应用到全部类型</button>
    <p class="note">第一张是正在编辑的卡片。可分别调整五类消息的外观，保存后一起生效。</p>
  </div>`;
}
export function renderCardExample(host,view,type,rank,night){
  const en=view.language==='en';
  const fx=view.widgetFX.cards;
  const config={...view,widgetFX:{cards:fx}};
  const bg=host.querySelector('.event-examples'),stack=bg.querySelector('.event-cards');
  // The sample is laid out in 540 design units like the on-air card. Keep
  // pixel-based projections and glow in step with its responsive type scale.
  config.cardUnit=stack.clientWidth/540||1;
  bg.classList.toggle('dark-view',night);
  bg.style.setProperty('--content-filter',fx?.soften?'blur('+fx.soften+'em)':'none');
  bg.querySelector('[data-sky]').innerHTML=icon(night?'sun':'moon',16);
  stack.replaceChildren();
  const others=Object.keys(cardNames).filter(id=>id!==type);
  for(const id of [type,...others.slice(0,2)]){
    const row=trialEvent(id,rank,view.language);
    if(id==='message'&&stack.childElementCount===0)row.profile={medal:en?'Pugua':'蒲瓜',level:12};
    if(id==='sc')row.text=en?'What a great stream!':'今晚直播好开心！';
    const card=createEventCard(config,row,false,row.count||1,stack.childElementCount);
    const secs=view.cardOptions?.[id]?.seconds||0;
    if(id==='sc'){
      const digits=card.querySelector('.ev-seconds');
      if(secs>0)digits.textContent=secs+'s';else digits.hidden=true;
    }
    const bar=card.querySelector('.ev-progress');
    if(secs>0)bar.style.transform='scaleX('+({message:.65,gift:.58,sc:.82,guard:.96,follow:.4}[id])+')';
    else bar.hidden=true;
    stack.append(card);
  }
}
export function cardFields(ctx,section,ui){
  const {c,card,type,rank}=ctx;
  const palette=cardPalette({...c,cardStyles:{[type]:card}},type,rank);
  const swatch=(prop,label)=>{
    const auto=palette[prop]||palette.tint;
    return ui.color('card.'+prop,label,/^#[0-9a-f]{6}$/i.test(auto)?auto:palette.tint,true);
  };
  const n=(key,label,min,max,unit=' px')=>ui.range('card.'+key,label,min,max,unit);
  const pick=(key,label,opts)=>ui.select('card.'+key,label,opts);
  const check=(key,label)=>ui.check('card.'+key,label);
  const hasValue=type==='gift'||type==='sc';
  if(section==='surface'){
    const plates=card.plates||plateDefaults;
    const controls=plateControls(plates,c.skin==='night',type);
    if(plates.mode==='image')return controls+
      '<p class="note">仅对当前消息类型生效。图片底板保留原图轮廓，切回简单模式可调整底色、边框和圆角。</p>'+
      swatch(type==='guard'?'rank'+rank:'tint',type==='guard'?['','总督','提督','舰长'][rank]+'强调色':'强调色');
    return controls+ui.presets()+
      swatch('fill','底板颜色')+swatch(type==='guard'?'rank'+rank:'tint',type==='guard'?['','总督','提督','舰长'][rank]+'强调色':'强调色')+
      n('alpha','底板不透明度',0,100,'%')+n('radius','圆角',0,120)+n('border','边框宽度',0,24)+swatch('edge','边框颜色')+
      `<div class="ws-pair">${check('washed','渐变底色')}${check('ornament','装饰圆环')}</div>`;
  }
  if(section==='stroke')return n('outline','文字描边',0,20)+swatch('outlineInk','描边颜色');
  if(section==='words'){
    return ui.font('card','昵称字重')+swatch('nameInk','昵称颜色')+swatch('textInk','正文颜色')+
      `<div class="ws-pair">${pick('align','水平对齐',{left:'左对齐',center:'居中',right:'右对齐'})}${pick('valign','垂直对齐',{top:'靠上',center:'居中',bottom:'靠下'})}</div>`+
      n('nameSize','昵称字号',12,120)+n('textSize','正文字号',12,120)+
      ui.range('card.letterSpacing','字间距',-10,60,' px',0,.5)+n('rowGap','昵称与正文间距',0,80)+
      (hasValue?swatch('valueInk',type==='gift'?'数量颜色':'金额颜色')+n('valueSize',type==='gift'?'数量字号':'金额字号',12,120):'');
  }
  const frameGrid=card.picture!=='off'?`<div class="frame-pick-field"><span>头像框</span><div class="frame-pick-grid" role="group" aria-label="头像框">${avatarFrames.map(([id,label])=>
    `<button type="button" class="frame-pick-btn" data-avatar-frame="${id}" aria-pressed="${(card.avatarFrame||'')===id}" title="${label}"><span class="frame-mini ev-icon"${id?` data-frame="${id}"`:''}><i></i></span><span>${label}</span></button>`).join('')}</div></div>`:'';
  return pick('picture',type==='message'?'头像与图标':'图案内容',{auto:'优先显示 B 站头像',icon:'互动图标',off:'隐藏'})+
    (type==='message'&&card.picture==='auto'?check('fallbackIcon','缺少头像时显示备用图标'):'')+
    frameGrid+
    pick('pictureSide','图案位置',{left:'左侧',right:'右侧'})+n('iconSize','图案大小',20,160)+
    check('square','方形图案')+check('showName','显示昵称')+
    check('showTitles','显示房管、大航海等头衔')+check('showMedals','显示粉丝牌和等级')+
    (type==='sc'?check('showBadge','显示醒目留言标签')+check('showSeconds','显示剩余秒数'):'')+
    (hasValue?check('showValue',type==='gift'?'显示连击数量':'显示留言金额'):'')+
    check('showProgress','显示倒计时进度条')+n('progressSize','进度条高度',1,24)+
    (type==='message'?'':'<p class="note">选择「优先显示 B 站头像」后，缺少头像或加载失败时会使用互动图标。</p>');
}
