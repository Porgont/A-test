import {stageColor,textLines,defaults,scenes,timerSeconds,geometry,skins,mediaId,builtin,titleOf,fmt,esc,progress,parseLrc,lyricAt,lyricIndexAt,lyricLines,widgetBlur,widgetFontFamily,clamp,slideIndex,widgetTypes,widgetRect,layerStack,remainingMs,chatProfile,liveRect,outputParts,includesOutput,songTitleText,isPlayingTrack,rect,instanceConfig,isInstance,layerKind,isHidden,buildUserCSS} from './core.mjs';
import {applyProjection} from './shadows.mjs';
import {icon,userFace,pinStar,ribbon} from './icons.mjs';
import {refineArtwork} from './resample.mjs';
import {CardFeed,LiveEffects,chatContent,authorBadges,bindChatImages} from './stream.mjs';
import {extraTypes} from './widgets.mjs';
import {ExtraPlayback,extraMarkup,styleExtra} from './extras.mjs';

const examples=[
  ['薄荷汽水','这枪法好喵',0,{admin:true}],
  ['云层小岛','主啵我要点歌',1,{medal:'蒲瓜',level:12}],
  ['春日来信','给阿姨倒上一杯卡布奇诺',2],
  ['小熊软糖','何意味',4,{guard:3}],
  ['蓝莓气泡','乌鸦嘴又发力了',3],
  ['时雨','都得死！',0],
  ['小鱼干','梅开二度',1],
  ['白桃乌龙','AUV~您吉祥~',2]
];
const examplesEN=[
  ['Mint Soda','Good evening everyone!',0,{admin:true}],
  ['Cloud Island','What a beautiful coast!',1,{medal:'Pugua',level:12}],
  ['Spring Letter','Another great day!',2],
  ['Honey Bear','I want to take that train.',4,{guard:3}],
  ['Blueberry','I love this song ♡',3],['Rain','Next stop, summer!',0],
  ['Little Fish','This scene is so peaceful.',1],['Peach Tea','Let’s go together!',2]
];
const lyricsEN=['Never gonna give you up','Never gonna let you down','Never gonna run around and desert you','Never gonna make you cry','Never gonna say goodbye','Never gonna tell a lie and hurt you'];
const demoLines=['Never gonna give you up','Never gonna let you down','Never gonna run around and desert you','Never gonna make you cry'];
const demoLyricLines=[
  {at:0,word:'Never gonna give you up',sub:'永远不会放弃你'},
  {at:4,word:'Never gonna let you down',sub:'永远不会让你失望'},
  {at:8,word:'Never gonna run around and desert you',sub:'永远不会丢下你不管'},
  {at:12,word:'Never gonna make you cry',sub:'永远不会让你哭泣'},
  {at:16,word:'Never gonna say goodbye',sub:'永远不会说再见'},
  {at:20,word:'Never gonna tell a lie and hurt you',sub:'永远不会用谎言伤害你'}
];
const lyricLinesEN=lyricsEN.map((word,i)=>({at:i*4,word,sub:''}));
import {sceneMediaURL} from './plates.mjs';
const demoTrack={title:'Never Gonna Give You Up',artist:'Rick Astley',source:'example',duration:213,playing:true,position:0,stamp:0};
// Shared with card plates, including when rendering an offline export.
export function mediaURL(path){return sceneMediaURL(path)}
const box=({x,y,w,h})=>`left:${x}px;top:${y}px;width:${w}px;height:${h}px`;
function path(box){
  return `M${box.x} ${box.y}h${box.w}v${box.h}h-${box.w}Z`;
}
export function cropStyle(clip){
  const {x=.5,y=.5,z=1}=clip||{};
  return `object-position:${x*100}% ${y*100}%;transform-origin:${x*100}% ${y*100}%;transform:scale(${z});`;
}
export function art(item,fit='cover',c={},slot=item){
  const clip=fit==='cover'?c.imageCrops?.[slot]:null;
  if(builtin.test(item)){
    const kind=c.useArt?'atlas':'silk';
    return `<div class="${kind} art-${item.slice(-1)}${fit==='contain'?' art-fit':''}" style="${cropStyle(clip)}"></div>`;
  }
  return typeof item==='string'&&mediaId.test(item)?`<img data-artwork="${item}" decoding="async" src="${mediaURL('/media/'+item)}" style="object-fit:${fit};${cropStyle(clip)}" alt="">`:'';
}
export function slotArt(c,slot){
  const file=c.imageSlots?.[slot];
  if(file)return art(file,'cover',c,slot);
  if(slot==='cover')return `<div class="vinyl">${icon('note',40)}</div>`;
  if(slot.startsWith('thumb')){
    const name=slot.slice(5).toLowerCase();
    if(name==='game'&&!c.imageSlots?.preview)return art('art:0','cover',c,'thumbGame');
    return slotArt(c,name==='game'?'preview':name);
  }
  if(slot==='preview')return c.useArt?'<div class="train-art"></div>':'<div class="silk art-0 sky-sample"></div>';
  if(['chat','away','end'].includes(slot))return art(c.customBg||'art:'+scenes[slot].art,'cover',c,slot);
  return '';
}
function waveform() {
  return '<div class="waveform">'+[9,18,27,13,23,36,17,28,13,20,9,15,28,17,10].map((v,i)=>`<i style="height:${v}em;animation-delay:-${(i%7)*.21}s"></i>`).join('')+'</div>';
}
function chatAuthor(c,r,style){
  const {profile:p={}}=chatProfile(r.profile);
  const fallback=c.showFaces&&c.showIcons?(c.imageSlots?.chatIcon?`<span class="user-face custom-icon">${slotArt(c,'chatIcon')}</span>`:userFace(style)):'';
  const portrait=c.showFaces&&p.face?
    `<span class="user-face dm-face">${fallback}<img referrerpolicy="no-referrer" alt="" decoding="async" src="${esc(p.face)}"></span>`:fallback;
  const labels=authorBadges(c,p),name=c.showUser?'<b>'+esc(r.user)+'</b>':'';
  const author=name||labels?'<div class="dm-author">'+name+labels+'</div>':'';
  return portrait+'<div>'+author+'<span class="dm-text">'+chatContent(r,c.language)+'</span></div>';
}
function chatHead(c){
  if(!c.chatHeader)return '';
  const en=c.language==='en';
  const main=en&&c.chatHeading===defaults.chatHeading?'Live chat':c.chatHeading.trim();
  const sub=en&&c.chatSubtitle===defaults.chatSubtitle?'':c.chatSubtitle.trim();
  const star=c.decor&&c.chatStar;
  if(!main&&!sub&&!c.chatBubble&&!star)return '';
  return `<div class="chat-head">${c.chatBubble?`<div class="bubble-mark">${icon('chat',38)}</div>`:''}
    ${main?`<b>${esc(main)}</b>`:''}${sub?`<small>${esc(sub)}</small>`:''}${star?pinStar:''}</div>`;
}
function chat(c,g){
  if((!g.hasSide&&!c.widgets?.chat)||!c.chat)return '';
  const unit=clamp(g.chat.w/(g.u*430),.76,1.12);
  const bubble=c.chatRowStyle==='bubble';
  const cls=['chat','glass-stage',bubble?'has-row-bubbles':'',c.chatTagPill?'has-pill-tags':'',
    c.chatFaceShape==='rounded'?'face-rounded':c.chatFaceShape==='square'?'face-square':''].filter(Boolean).join(' ');
  const base=c.chatRowBg||(c.skin==='night'?'#1a2f56':'#ffffff');
  const alpha=Number.isFinite(c.chatRowAlpha)?c.chatRowAlpha:64;
  const vars=[
    `--cu:${unit}`,
    `--chat-font:${c.chatSize*unit*g.u}px`,
    ...(bubble?[
      `--row-bg:${stageColor(base,alpha)}`,
      `--row-radius:${(Number.isFinite(c.chatRowRadius)?c.chatRowRadius:14)*unit*g.u}px`,
      `--row-gap:${(Number.isFinite(c.chatRowGap)?c.chatRowGap:8)*unit*g.u}px`,
      `--row-py:${(Number.isFinite(c.chatRowPadY)?c.chatRowPadY:6)*unit*g.u}px`,
      `--row-px:${(Number.isFinite(c.chatRowPadX)?c.chatRowPadX:10)*unit*g.u}px`,
      `--row-blur:${c.chatRowBlur>0?`blur(${(c.chatRowBlur*unit*g.u).toFixed(2)}px)`:'none'}`,
      `--row-border:${c.chatRowBorder!==false?`${Math.max(1,c.chatRowBorderW||1)*unit*g.u}px solid ${c.chatRowBorderColor||(c.skin==='night'?'rgba(200,224,255,.22)':'rgba(255,255,255,.88)')}`:'none'}`,
      `--row-shadow:${c.chatRowShadow!==false?'0 4em 12em rgba(20,62,130,.10)':'none'}`
    ]:[])
  ].join(';');
  return `<section class="${cls}" style="${box(g.chat)};${vars}">
    ${chatHead(c)}
    <div class="stream-messages"></div>
  </section>`;
}
function streamTitle(c){
  const title=titleOf(c);
  return c.language==='en'&&title===defaults.title?'Summer Train · Along the Coast':title;
}
function header(c,g,show=null){
  const want=id=>!show||show(id);
  const flag=c.liveBadge!==false&&want('liveBadge'),title=c.showTitle!==false&&want('title');
  const tag=c.nameTag&&c.streamer&&want('nameTag'),timer=c.timer&&want('timer'),clock=c.clock&&want('clock');
  const mini=g.top.w/g.u<1120;
  if(!flag&&!title&&!tag&&!timer&&!clock)return '';
  return `<header class="show-header ${mini?'narrow':''}" style="${box(g.top)}">
    ${flag?`<div class="live-flag">${c.badgeDot!==false?`<i${c.badgeDotColor?` style="background:${c.badgeDotColor}"`:''}></i>`:''}<span>${esc(c.badgeText?.trim()||(c.scene==='end'?'END':'LIVE'))}</span></div>`:''}
    ${title?`<div class="show-title">${c.titleIcon!==false?icon(scenes[c.scene].icon,38):''}<strong>${esc(streamTitle(c))}</strong></div>`:''}
    ${tag?`<div class="header-name">${c.decor&&c.nameDecor!==false?ribbon:''}<b>${esc(c.streamer)}</b>${c.decor&&c.nameDecor!==false?icon('stars',24):''}</div>`:''}
    ${show?'':c.decor?`<div class="skyline"><i class="diamond"></i><em></em><em></em><em></em></div>`:'<div style="flex:1"></div>'}
    ${timer?`<div class="show-clock show-timer">${c.timerIcon===false?'':icon('timer',31)}<b>00:00:00</b></div>`:''}
    ${clock?`<div class="show-clock">${c.clockIcon===false?'':icon('clock',31)}<b>00:00:00</b></div>`:''}
  </header>`;
}
function footer(c,g,show=null){
  const want=id=>!show||show(id);
  const music=c.music&&want('music'),gallery=c.gallery&&c.galleryItems.length&&want('gallery');
  if(!music&&!gallery)return '';
  return `<footer class="show-footer ${g.foot.w/g.u<1160?'compact-foot':''}" style="${box(g.foot)}">
    ${music?`<div class="now-playing glass-stage${c.musicHideIdle?' is-idle-hidden':''}">
       ${c.album?`<div class="album-art${c.albumStyle==='vinyl'?' spinning-cover':''}" style="--period:${c.albumPeriod}s">${slotArt(c,'cover')}<img alt="" class="cover" hidden></div>`:''}
       <div class="music-detail">
         <div class="track-meta">${icon('note',29)}<strong class="song"></strong>${c.musicArtist!==false?'<span class="by"></span>':''}${c.musicWave!==false?`<div class="equal">${waveform()}</div>`:''}</div>
         ${c.lyric?'<div class="lyric"></div>':''}
         ${c.musicProgress!==false?'<div class="timeline"><div><i></i></div><small></small></div>':''}
       </div>
    </div>`:''}
    ${gallery?`<div class="photo-strip ${music?'':'only-photo'}"><div class="slides"></div><div class="paging"></div></div>`:''}
  </footer>`;
}
function sceneContent(c,g){
  if(c.scene==='game')return '';
  const s=scenes[c.scene];
  return `<div class="wait-scene wait-${c.scene}" style="${box(g.space)};--wu:${Math.min(g.space.w/1400,g.space.h/800)}px">
    ${slotArt(c,c.scene)}
    <div class="wait-copy"><div class="wait-kicker">${icon('stars',36)}${s.en}</div>
      <div class="wait-title">${esc(streamTitle(c))}</div>
      ${c.scene==='away'&&c.breakUntil?'<b class="countdown"></b>':''}
      <span class="wait-sig">${esc(c.streamer)}</span>
    </div>
  </div>`;
}
const corner=index=>`<i class="frame-corner f${index}"><i class="diamond"></i></i>`;
// Custom layers are rendered identically in the editor, browser source and exported file.
function layerMarkup(id,v){
  let body='';
  if(Object.hasOwn(extraTypes,v.kind))body=extraMarkup(v);
  else if(v.kind==='image'){
    body=`<img data-artwork="${v.file}" src="${mediaURL('/media/'+v.file)}" alt="" style="object-fit:${v.lock?'contain':'fill'}">`;
  }else if(v.kind==='songtitle'){
    body='<span><b class="song-line"></b></span>';
  }else if(v.kind!=='glass'){
    body=`<span>${v.kind==='text'?esc(v.text):''}</span>`;
  }
  return `<div class="user-layer layer-${v.kind}" data-widget="${id}">${body}</div>`;
}
// Measure in canvas coordinates, independent of the editor's zoom. Never
// restart a marquee on a progress-only, lyric or cover update.
function fitSongTitle(el,v,u){
  const box=el.firstElementChild,line=box.firstElementChild;
  line.getAnimations().forEach(animation=>animation.cancel());
  line.removeAttribute('style');
  box.style.textAlign=v.align;
  if(!line.textContent||!box.clientWidth)return;
  const width=line.offsetWidth,available=box.clientWidth,travel=width-available;
  if(travel<1)return;
  box.style.textAlign='left';
  if(v.overflow==='ellipsis'){
    Object.assign(line.style,{maxWidth:'100%',textOverflow:'ellipsis',overflow:'hidden'});
  }else if(v.overflow==='marquee'&&el.closest('.live-stage')?.classList.contains('animate')&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
    const start='translateX(0)',end='translateX(-'+travel+'px)';
    line.animate([{transform:start},{transform:start,offset:.12},{transform:end,offset:.88},{transform:end}],
      {duration:clamp(travel/u*23,4600,65000),iterations:Infinity,direction:'alternate',easing:'linear'});
  }else{
    line.style.transform='scale('+(available/width)+')';
  }
}
function styleLayer(el,v,g,r,style){
  if(Object.hasOwn(extraTypes,v.kind))return styleExtra(el,v,g,r,style);
  if(v.kind==='glass'){
    const blur='blur('+(v.blur*g.u)+'px)';
    Object.assign(el.style,{background:stageColor(v.color,v.opacity),backdropFilter:blur,webkitBackdropFilter:blur});
    return;
  }
  if(v.kind==='image'){el.style.opacity=String(v.opacity/100);return}
  const node=el.querySelector('span');
  const max=v.fontSize*g.u;
  const lineHeight=v.lineHeight||(v.kind==='text'?1.22:1.10);
  // Number glyphs remain the same size as the clock ticks.
  const columns=v.duration>=3600?4.96:3.1;
  const size=Math.min(max,r.h/lineHeight,v.kind==='countdown'?r.w/columns:max);
  const scale=size/v.fontSize;
  Object.assign(node.style,{color:v.color,fontSize:size+'px',fontWeight:v.bold?'700':'400',
    fontFamily:v.font&&v.font!=='system'?widgetFontFamily(v.font,v.fontName):'',
    lineHeight:String(lineHeight),letterSpacing:v.letterSpacing?(v.letterSpacing*scale)+'px':'normal',
    textAlign:v.align,webkitTextStroke:(v.stroke*scale*2)+'px '+v.strokeColor,
    textShadow:v.shadow?'0 '+(v.shadow*scale*.3)+'px '+(v.shadow*scale)+'px '+v.shadowColor:'none'});
  if(v.kind==='songtitle'){
    el.style.paddingInline=Math.min((v.stroke+9)*scale,r.w*.12)+'px';
    fitSongTitle(el,v,g.u);
  }
}
function styleLyricWall(el,c,g){
  const s=c.lyricsStyle,u=g.u,hasBg=s.bgOpacity>0,blur=widgetBlur(c,'lyrics');
  el.classList.toggle('has-bg',hasBg);
  el.classList.toggle('has-blur',blur>0);
  el.dataset.align=s.align;
  el.style.setProperty('--lyric-fill',stageColor(s.bgColor,s.bgOpacity));
  el.style.setProperty('--lyric-shade',stageColor(s.bgColor,28));
  el.style.setProperty('--lw-radius',(hasBg||blur>0?s.radius:0)*u+'px');
  el.style.setProperty('--lw-ink',s.color);
  el.style.setProperty('--lw-active',s.activeColor);
  el.style.setProperty('--lw-fs',s.fontSize*u+'px');
  el.style.setProperty('--lw-shadow',s.shadow?`0 ${(s.shadow*u*.24).toFixed(2)}px ${(s.shadow*u).toFixed(2)}px rgba(6,16,36,.52)`:'none');
  el.style.setProperty('--lw-glow',s.shadow?`0 ${(s.shadow*u*.18).toFixed(2)}px ${(s.shadow*u*1.15).toFixed(2)}px ${stageColor(stageColor(s.activeColor,60,'#061024'),69.84)}`:'none');
  const fade=clamp(Number.isFinite(c.lyricsFade)?c.lyricsFade:16,0,35);
  el.style.setProperty('--lw-fade',fade+'%');
  el.style.setProperty('--lw-fade-end',(100-fade)+'%');
  el.classList.toggle('is-idle-hidden',!!c.lyricsHideIdle);
}
function stageMarkup(c,g,example,partial,visible) {
  const transparent=c.showGame!==false&&visible('game');
  const aperture=transparent?g.game:g.space;
  const showCorners=c.decor&&(!transparent||c.gameBorder!==false&&!c.gameRadius);
  const hasFrame=c.frameMode==='auto'&&c.imageSlots?.frame;
  const background=partial?'':`${c.frameMode==='none'?'':`<div class="stage-back">${hasFrame?slotArt(c,'frame'):''}${!hasFrame&&c.decor?'<div class="rays"></div><div class="paper-orbit"></div>':''}</div>`}
    ${sceneContent(c,g)}
    ${example&&transparent?`<div class="sample-video" data-preview="game" style="${box(g.game)}">${slotArt(c,'preview')}</div>`:''}`;
  const frame=partial?transparent:c.scene!=='game'||transparent;
  return `${background}
    ${frame?`<div class="view-port${transparent?' game-window':''}" style="${box(aperture)}">${showCorners?[0,1,2,3].map(corner).join(''):''}</div>`:''}
    ${['clock','timer','title','nameTag','liveBadge'].some(visible)?header(c,g,partial?visible:null):''}
    ${visible('chat')?chat(c,g):''}
    ${visible('music')||visible('gallery')?footer(c,g,partial?visible:null):''}
    ${c.rolling&&visible('rolling')?'<section class="roll-region"><div class="roll-hole" hidden></div></section>':''}
    ${c.cards&&visible('cards')?'<section class="message-stack"></section>':''}
    ${c.lyrics&&visible('lyrics')?'<section class="lyric-wall"><div class="lyric-viewport"><div class="lyric-track"></div></div></section>':''}
    ${Object.entries(c.layers||{}).filter(([id])=>visible(id)&&!isInstance(c,id)).map(([id,v])=>layerMarkup(id,v)).join('')}`;
}
function instanceElement(id,kind,c,g,example){
  // Build just the requested widget. Strip the auto-layout row before
  // attaching it so a copy cannot affect the primary header or footer.
  const host=document.createElement('template');
  const source={...c,widgets:{...c.widgets,[kind]:true}};
  const area=widgetRect(c,id,g);
  const size={...g,chat:area};
  const builders={
    chat:()=>chat(source,size),
    music:()=>footer({...source,gallery:false},g),gallery:()=>footer({...source,music:false},g),
    lyrics:()=>'<section class="lyric-wall"><div class="lyric-viewport"><div class="lyric-track"></div></div></section>',
    rolling:()=>'<section class="roll-region"><div class="roll-hole" hidden></div></section>',
    cards:()=>'<section class="message-stack"></section>',
  };
  host.innerHTML=builders[kind]?builders[kind]():header(source,g);
  const node=host.content.querySelector(widgetTypes[kind].selector);
  if(node){node.dataset.widget=id;node.dataset.instance=kind}
  return node;
}
// Use the same rounded rectangle for the physical opening, sample image
// and optional frame. A drag updates all three without rebuilding the stage.
export function aperturePath(bounds,hole,radius=0){
  const outer=path(rect(0,0,bounds.w,bounds.h));
  if(!hole)return outer;
  const b=rect(hole.x-bounds.x,hole.y-bounds.y,hole.w,hole.h);
  const r=clamp(radius,0,Math.min(b.w,b.h)/2);
  if(!r)return outer+path(b);
  const {x,y}=b,right=x+b.w,bottom=y+b.h,arc='A'+r+' '+r+' 0 0 1 ';
  return outer+'M'+(x+r)+' '+y+'H'+(right-r)+arc+right+' '+(y+r)+
    'V'+(bottom-r)+arc+(right-r)+' '+bottom+'H'+(x+r)+arc+x+' '+(bottom-r)+
    'V'+(y+r)+arc+(x+r)+' '+y+'Z';
}
function refreshAperture(root,g,c){
  const node=root.querySelector('.game-window[data-widget="game"]:not([data-muted])');
  if(!node)return;
  const b=rect(parseFloat(node.style.left),parseFloat(node.style.top),parseFloat(node.style.width),parseFloat(node.style.height));
  const r=Math.min((c.gameRadius||0)*g.u,b.w/2,b.h/2);
  node.style.borderRadius=r+'px';
  if(c.gameBorder===false)node.style.boxShadow='none';
  const preview=root.querySelector('[data-preview="game"]');
  if(preview)preview.style.cssText=box(b)+';border-radius:'+r+'px';
  for(const [key,area] of [['.stage-back',rect(0,0,g.w,g.h)],['.wait-scene',g.space]]){
    const back=root.querySelector(key);
    if(back)back.style.clipPath=`path(evenodd,'${aperturePath(area,b,r)}')`;
  }
}
// Keep the stroke, directional shadow and independent glow on separate
// paint layers. Colons keep their advance when fading, even in local fonts.
function styleClock(b,f,g,blink,customGlow){
  if(!b)return;
  if(!f?.gradient&&!f?.power&&!f?.blink)return;
  b.classList.toggle('clock-gradient',f.gradient);
  if(f.gradient)b.style.setProperty('--clock-ramp',`linear-gradient(${f.angle}deg, ${f.start||'var(--ws-color,var(--ink))'}, ${f.end})`);
  if(f.power&&!customGlow)b.style.setProperty('--clock-halo',`drop-shadow(0 0 ${f.blur*g.u}px ${f.glow}${Math.round(f.power*2.55).toString(16).padStart(2,'0')})`);
  if(f.blink&&blink)b.classList.add('pulse-colons');
}
function setClockDigits(b,text){
  if(!b.classList.contains('pulse-colons')&&!b.classList.contains('clock-gradient')&&!b.style.getPropertyValue('--clock-halo')){
    if(b.textContent!==text)b.textContent=text;
    return;
  }
  const parts=b.classList.contains('pulse-colons')?text.split(/(:)/):[text];
  if(b.childElementCount!==parts.length){
    b.replaceChildren(...parts.map(()=>b.ownerDocument.createElement('span')));
  }
  parts.forEach((part,i)=>{
    const span=b.children[i];if(span.dataset.digits===part)return;
    span.dataset.digits=span.textContent=part;
  });
}
// Move the real widget out of its automatic row. OBS and the editor use this same routine.
export function positionWidget(el,id,r,g,c,z=10){
  const turn=c.layerState?.[id]?.turn;
  el.style.rotate=turn?turn+'deg':'';
  if(isInstance(c,id)){c=instanceConfig(c,id);id=layerKind(c,id)}
  const root=el.closest('.live-stage');
  if(el.parentElement!==root){
    if(el.parentElement.classList.contains('show-footer')){
      const space=document.createElement('div');
      space.style.flex=id==='music'?'1 1 0':'0 0 25.5%';
      el.before(space);
    }else if(el.parentElement.classList.contains('show-header')){
      const space=document.createElement('div');
      const margin=parseFloat(getComputedStyle(el).marginLeft)||0;
      space.style.flex='0 1 '+(el.offsetWidth+margin)+'px';
      el.before(space);
    }
    root.append(el);
  }
  el.classList.add('placed');
  const {x,y,w,h}=r;
  const s=el.style;
  Object.assign(s,{left:x+'px',top:y+'px',width:w+'px',height:h+'px',zIndex:String(z)});
  if(id==='game'){
    refreshAperture(root,g,c);
    return;
  }
  if(c.layers?.[id]){styleLayer(el,c.layers[id],g,r,c.widgetStyles[id]);return}
  if(id==='lyrics'){styleLyricWall(el,c,g);el._layoutLyrics?.(true);return}
  const size={
    music:Math.min(h/144,w/(c.album?465:330)),title:Math.min(h/48,w/164),
    nameTag:Math.min(h/52,w/178),clock:Math.min(h/45,w/203),timer:Math.min(h/45,w/203),liveBadge:Math.min(h/1.85,w/5.7)
  }[id];
  if(size)s.fontSize=id==='liveBadge'?'var(--ws-fs,'+size+'px)':size+'px';
  if(id==='music')el.classList.toggle('short-player',w/h<5.7);
  if(id==='title'||id==='clock'||id==='timer')el.classList.toggle('on-picture',y+h>g.top.h+2*g.u);
  if(id==='chat'){
    const unit=clamp(Math.min(w/400,h/230),.46*g.u,1.45*g.u);
    s.fontSize=unit+'px';s.setProperty('--cu','1');s.setProperty('--chat-font',c.chatSize*unit+'px');
  }
}
function applyWidgetFX(item,id,c,g){
  const fx=c.widgetFX?.[id];
  if(!fx)return;
  if(id==='liveBadge'&&fx.dropShadow)item.style.clipPath='none';
  const blur=fx.blur?'blur('+fx.blur*g.u+'px)':'none';
  const soften=fx.soften?'blur('+fx.soften*g.u+'px)':'none';
  // Apply to the moving text / notification itself. Never frost a whole
  // transparent track or an empty notification area.
  if(id==='rolling'||id==='cards'){
    if(id==='rolling'){
      item.classList.toggle('has-glass',!!fx.blur);
      item.classList.toggle('has-soften',!!fx.soften);
      if(fx.blur)item.style.setProperty('--fly-glass',blur);
      else item.style.removeProperty('--fly-glass');
    }
    if(fx.soften)item.style.setProperty('--content-filter',soften);
    else item.style.removeProperty('--content-filter');
    return;
  }
  if(Number.isFinite(fx.blur)){
    item.style.backdropFilter=blur;item.style.webkitBackdropFilter=blur;
  }
  if(fx.soften)item.style.filter=soften;
}
function applyWidgetStyle(item,id,c,g){
  if(id==='game')return; // Generic fills must not cover the transparent opening.
  const s=c.widgetStyles?.[id];
  if(!s)return;
  const u=g.u,st=item.style;
  if(s.font&&s.font!=='system'){
    const fam=widgetFontFamily(s.font,s.fontName);
    st.setProperty('--ws-font',fam);
    if(id!=='rolling')st.fontFamily=fam;
  }
  if(s.fontSize>0)st.setProperty('--ws-fs',(s.fontSize*u)+'px');
  if(s.lineHeight>0)st.setProperty('--ws-lh',String(s.lineHeight));
  if(Number.isFinite(s.letterSpacing)&&s.letterSpacing>-90)st.setProperty('--ws-ls',(s.letterSpacing*u)+'px');
  if(s.weight>0){item.classList.add('type-weight');st.setProperty('--ws-weight',String(s.weight))}
  if(s.overline)item.classList.add('type-overline');
  if(s.italic)st.setProperty('--ws-slant','italic');
  if(s.underline||s.strike||s.overline)st.setProperty('--ws-lines',textLines(s));
  if(Number.isFinite(s.rowGap)&&s.rowGap>=0)st.setProperty('--ws-gap',(s.rowGap*u)+'px');
  if(s.color)st.setProperty('--ws-color',s.color);
  if(s.subColor)st.setProperty('--ws-sub',s.subColor);
  if(s.subColor||s.color)st.setProperty('--chat-faint',stageColor(s.subColor||s.color,32));
  if(s.subColor){
    st.setProperty('--chat-rule',stageColor(s.subColor,65));
    st.setProperty('--music-line',stageColor(s.subColor,38));
  }
  if(s.align)st.setProperty('--ws-align',s.align);
  if(Number.isFinite(s.outline)&&s.outline>=0){
    st.setProperty('--ws-outline',s.outline>0?`${(s.outline*u*1.6).toFixed(2)}px ${s.outlineColor||'#0d1e34'}`:'0 transparent');
  }
  if(Number.isFinite(s.textShadow)&&s.textShadow>=0){
    const sh=s.textShadow;
    st.setProperty('--ws-tshadow',sh>0?`0 ${(sh*u*.24).toFixed(2)}px ${(sh*u).toFixed(2)}px ${s.textShadowColor||'#07224e'}`:'none');
  }
  if(id==='lyrics'){
    if(Number.isFinite(s.border)&&s.border>=0||s.borderColor){
      const bw=Number.isFinite(s.border)&&s.border>=0?s.border:1.5;
      st.border=bw>0?`${bw*u}px solid ${s.borderColor||'rgba(255,255,255,.32)'}`:'none';
    }
    if(Number.isFinite(s.shadow)&&s.shadow>=0){
      const sh=s.shadow;
      st.boxShadow=sh>0?`0 ${(sh*u*.3).toFixed(2)}px ${(sh*u*1.2).toFixed(2)}px ${stageColor(s.shadowColor||'#07224e',38)}`:'none';
    }
    return;
  }
  if(id==='rolling'){
    if(s.outlineColor)st.setProperty('--fly-edge',s.outlineColor);
    return;
  }
  const hasSurface=Boolean(s.fill||s.borderColor||Number.isFinite(s.alpha)&&s.alpha>=0||Number.isFinite(s.radius)&&s.radius>=0||Number.isFinite(s.border)&&s.border>=0||Number.isFinite(s.shadow)&&s.shadow>=0);
  if(!hasSurface)return;
  item.classList.add('ws-surface');
  const bare=s.alpha===0;
  item.classList.toggle('ws-bare',bare);
  if(bare){
    st.background='transparent';
    if(!(Number.isFinite(s.border)&&s.border>0)&&!s.borderColor){st.border='none';st.outline='none'}
    if(!(Number.isFinite(s.shadow)&&s.shadow>0))st.boxShadow='none';
  }else if(s.fill||Number.isFinite(s.alpha)&&s.alpha>0){
    const bg=s.fill||skins[c.skin].paper;
    const alpha=Number.isFinite(s.alpha)&&s.alpha>=0?s.alpha:c.glass;
    st.background=stageColor(bg,alpha);
    if(['clock','timer','title','nameTag'].includes(id))item.classList.add('ws-padded');
  }
  if(Number.isFinite(s.radius)&&s.radius>=0)st.borderRadius=(s.radius*u)+'px';
  if(Number.isFinite(s.border)&&s.border>=0||s.borderColor){
    const bw=Number.isFinite(s.border)&&s.border>=0?s.border:2;
    st.border=bw>0?`${bw*u}px solid ${s.borderColor||'rgba(255,255,255,.72)'}`:'none';
    st.outline='none';
  }
  if(Number.isFinite(s.shadow)&&s.shadow>=0){
    const sh=s.shadow;
    st.boxShadow=sh>0?`0 ${(sh*u*.32).toFixed(2)}px ${(sh*u*1.25).toFixed(2)}px ${stageColor(s.shadowColor||'#07224e',38)}`:'none';
  }
}
export class Stage {
  constructor(container,{parts=null,audio=false}={}) {
    this.parts=outputParts(parts);
    this.players=new Map();this.sound={audio,lastTone:-Infinity};
    this.container=container;
    this.extras=new ExtraPlayback(this,mediaURL,audio);
    this.el=document.createElement('div');this.el.className='live-stage';
    container.replaceChildren(this.el);
    this.el.addEventListener('load',e=>{if(e.target.dataset?.artwork)refineArtwork(e.target)},true);
    this.state={messages:[],music:{track:null},bili:{mode:'idle'}};
    this.rowTime=Date.now();this.delta=0;this.demoStart=Date.now()-72000;
    this.suspended=false;this.hidden=false;
    this.isEditor=!parts&&typeof document!=='undefined'&&!document.body?.classList.contains('obs');
    this.observer=new ResizeObserver(()=>{if(!this.suspended)this.fit()});this.observer.observe(container);
    this.ticker=0;
    if(this.isEditor&&typeof document!=='undefined'){
      this.onVis=()=>{
        this.hidden=document.hidden;
        if(this.hidden){this.extras.pause();this.syncTicker()}
        else if(!this.suspended){this.syncTicker();this.tick();this.extras.wake()}
      };
      document.addEventListener('visibilitychange',this.onVis);
    }
  }
  suspend(paused){
    paused=!!paused;
    if(this.suspended===paused)return;
    this.suspended=paused;
    if(paused){
      if(this.ticker){clearInterval(this.ticker);this.ticker=0}
      this.extras.destroy();
      for(const p of this.players.values()){p.effects.destroy();p.feed.destroy()}
      this.players.clear();
      this.el.replaceChildren();
      this.key='';this.lastChat='';this.lastSlide=-1;
      this.clockDisplay=this.timerDisplay=null;this.songTitles=[];this.countdowns=[];
      this.el.hidden=true;
    }else{
      this.el.hidden=false;
      if(this.c){this.set(this.c,this.example);this.syncTicker();this.tick();this.extras.wake()}
    }
  }
  get(q){return this.el.querySelector(q)}
  visible(id){
    if(isHidden(this.c,id))return false;
    return includesOutput(this.c,this.parts,id);
  }
  now(){return Date.now()+this.delta}
  fit(){
    if(!this.g)return;
    const w=this.container.clientWidth,h=this.container.clientHeight,{w:sw,h:sh,u}=this.g;
    let scale=Math.min(w/sw,h/sh),dx=0,dy=0;
    // Only the style preview sets focusPart. Offset geometry is independent
    // of the previous zoom and works with a parent group or an automatic layout.
    const focus=this.focusPart&&this.get(`[data-widget="${this.focusPart}"]`);
    if(focus&&focus.offsetWidth&&focus.offsetHeight&&getComputedStyle(focus).visibility!=='hidden'){
      const box=focus.getBoundingClientRect(),stage=this.el.getBoundingClientRect();
      const k=stage.width/sw||1,margin=64*u;
      const closer=Math.min(w/(box.width/k+2*margin),h/(box.height/k+2*margin));
      if(closer>scale){
        scale=closer;
        const maxX=Math.max(0,(sw-w/scale)/2),maxY=Math.max(0,(sh-h/scale)/2);
        dx=clamp(sw/2-(box.left+box.width/2-stage.left)/k,-maxX,maxX);
        dy=clamp(sh/2-(box.top+box.height/2-stage.top)/k,-maxY,maxY);
      }
    }
    this.el.style.transform=`translate(-50%,-50%) scale(${scale}) translate(${dx}px,${dy}px)`;
    for(const img of this.el.querySelectorAll('img[data-artwork]'))refineArtwork(img,55);
  }
  set(c,example=false){
    if(this.suspended){this.c=c;this.example=example;return}
    // Editor-only metadata never affects the live canvas; skip serializing large scene/preset libraries.
    const {layoutGuides,sceneBook,appearancePresets,groupPresets,...visibleState}=c;
    const key=JSON.stringify([visibleState,example]);if(key===this.key){this.c=c;return}
    this.key=key;
    this.c=c;this.el.lang=c.language==='en'?'en':'zh-CN';this.example=example;
    const g=this.g=geometry(c), skin=skins[c.skin];
    this.el.className='live-stage'+(c.effects?' animate':'')+(c.skin==='night'?' night':'')+(g.portrait?' vertical':'')+(c.decor?' decorated':'');
    this.el.style.cssText=`width:${g.w}px;height:${g.h}px;font-size:${g.u}px;--u:${g.u}px;--ink:${skin.ink};--back:${skin.bg};--paper:${skin.paper};--a:${c.accent||skin.accent};--b:${skin.accent2};--m:${skin.soft};--glass:${c.glass}%;--blur:${c.blur*g.u}px;`;
    const {paper,accent2:b}=skin;
    const paint={
      'sky-edge':stageColor(b,68),'sky-top':stageColor(paper,94),'sky-mid':stageColor(paper,82,skin.bg),
      'panel-start':stageColor(paper,c.glass),'panel-end':stageColor(paper,c.glass*.8),
      'game-edge':stageColor(b,80,'#ffffff'),'flag-end':stageColor(c.accent||skin.accent,72,b),
      'chat-rule':stageColor(b,65),'face-wash':stageColor(b,12),'gift-wash':stageColor(skin.soft,30),
      'name-end':stageColor(paper,86),'hint-bg':stageColor(paper,72),'name-fill':stageColor(paper,90),'music-line':stageColor(b,38)
    };
    for(const [name,color] of Object.entries(paint))this.el.style.setProperty('--'+name,color);
    this.el.innerHTML=stageMarkup(c,g,example,this.parts,id=>this.visible(id));
    const userCSS=buildUserCSS(c,this.parts);
    if(userCSS){
      const styleEl=document.createElement('style');
      styleEl.dataset.userCss='';styleEl.textContent=userCSS;
      this.el.append(styleEl);
    }
    const order=layerStack(c,true),next=new Map();
    const bind=(key,kind,el,view)=>{
      let player=this.players.get(key);
      if(!player)player=new WidgetPlayback(this,kind);
      next.set(key,player);
      player.mount(el,view,g);
    };
    // Resolve original slots before appending copies with the same CSS class.
    for(const [i,id] of order.entries()){
      if(isInstance(c,id))continue;
      const item=this.get(widgetTypes[id]?.selector||`[data-widget="${id}"]`);
      if(!item)continue;
      item.dataset.widget=id;
      const z=10+order.length-i,r=['rolling','lyrics','cards'].includes(id)?liveRect(c,id,g):widgetRect(c,id,g);
      if(r)positionWidget(item,id,r,g,c,z);
      else {item.style.zIndex=String(z);if(c.layerState?.[id]?.turn)item.style.rotate=c.layerState[id].turn+'deg'}
      if(!this.visible(id)){item.dataset.muted='';item.style.visibility='hidden'}
      applyWidgetFX(item,id,c,g);
      applyWidgetStyle(item,id,c,g);
      applyProjection(item,layerKind(c,id),c.widgetFX?.[id],g.u);
    }
    if(this.parts){
      for(const child of this.el.children)child.style.visibility='hidden';
      for(const widget of this.el.querySelectorAll('[data-widget]')){
        widget.style.visibility=this.visible(widget.dataset.widget)?'visible':'hidden';
      }
    }
    for(const [i,id] of order.entries()){
      if(!isInstance(c,id)||!this.visible(id))continue;
      const kind=layerKind(c,id),view=instanceConfig(c,id);
      const item=instanceElement(id,kind,view,g,example);
      if(!item)continue;
      this.el.append(item);
      positionWidget(item,id,widgetRect(c,id,g),g,c,10+order.length-i);
      applyWidgetFX(item,kind,view,g);applyWidgetStyle(item,kind,view,g);
      applyProjection(item,kind,view.widgetFX?.[kind],g.u);
      if(['cards','rolling','lyrics','clock','timer','chat','gallery','music','title','nameTag'].includes(kind))bind(id,kind,item,view);
    }
    refreshAperture(this.el,g,c);
    bind('main','',this.el,c);
    for(const [id,player] of this.players)if(!next.has(id)){player.effects.destroy();player.feed.destroy()}
    this.players=next;this.effects=next.get('main').effects;
    this.extras.mount();
    this.syncTicker();
    this.fit();
  }
  needsTick(){
    if(this.suspended||this.hidden||!this.c)return false;
    if(this.extras.items.some(e=>['pomodoro','video','vinyl'].includes(e.v.kind)))return true;
    for(const p of this.players.values()){
      if(p.clockDisplay||p.timerDisplay||p.countdowns?.length||p.songTitles?.some(([,v])=>v.hidePaused)||
        p.hasMusic||p.hasGallery||p.feed.node||p.effects.track||
        (p.hasChat&&(this.example||this.c.expire))||(this.c.scene==='away'&&this.c.breakUntil&&this.get('.countdown')))return true;
    }
    return false;
  }
  syncTicker(){
    const need=this.needsTick();
    if(need&&!this.ticker)this.ticker=setInterval(()=>this.tick(),250);
    else if(!need&&this.ticker){clearInterval(this.ticker);this.ticker=0}
  }
  effectsFor(id){return this.players.get(isInstance(this.c,id)?id:'main')?.effects}
  feedFor(id){return this.players.get(isInstance(this.c,id)?id:'main')?.feed}
  tick(){for(const player of this.players.values())player.tick();this.extras.tick()}
  receive(event,value){
    if(event==='spectrum')return this.extras.receive(event,value);
    if(event==='snapshot'){
      this.state=value;this.delta=value.now-Date.now();this.rowTime=Date.now();
    }else if(event==='clock'){this.delta=value-Date.now()}
    else this.state[event]=value;
    this.extras.receive(event,value);
    for(const player of this.players.values()){
      if((event==='messages'||event==='snapshot')&&player.effects.track)
        player.effects.receive(this.state.messages||[],event==='snapshot');
      if((event==='messages'||event==='snapshot')&&player.feed.node)
        player.feed.receive(this.state.messages||[],event==='snapshot');
      if(['messages','snapshot','bili'].includes(event)&&(player.hasChat||player.feed.node))
        player.renderMessages();
      if(['music','snapshot'].includes(event)&&player.hasMusic)
        player.renderMusic();
    }
  }
  destroy(){
    for(const player of this.players.values()){player.effects.destroy();player.feed.destroy()}
    this.extras.destroy();this.players.clear();this.sound.ctx?.close().catch(()=>{});
    this.observer.disconnect();clearInterval(this.ticker);
    if(this.onVis)document.removeEventListener('visibilitychange',this.onVis);
  }
}
// All players share one clock, event stream and sound gate. Marquees,
// lyric indexes, active cards and slide transitions are scoped to a widget.
class WidgetPlayback{
  constructor(stage,kind){
    this.stage=stage;this.kind=kind;
    this.feed=new CardFeed(stage.sound.audio);
    this.feed.soundOwner=stage.sound;
    this.feed.receive(stage.state.messages||[],true);
    this.effects=new LiveEffects(stage.sound.audio);
    this.effects.soundOwner=stage.sound;
    this.effects.receive(stage.state.messages||[],true);
  }
  get state(){return this.stage.state}
  get example(){return this.stage.example}
  get demoStart(){return this.stage.demoStart}
  get rowTime(){return this.stage.rowTime}
  now(){return this.stage.now()}
  visible(id){return this.kind?this.kind===id:this.stage.visible(id)}
  get(selector){
    if(this.kind)return this.el.matches(selector)?this.el:this.el.querySelector(selector);
    return this.el.querySelector(selector+':not([data-instance],[data-instance] *)');
  }
  mount(el,c,g){
    this.el=el;this.c=c;this.g=g;this.examples=c.language==='en'?examplesEN:examples;
    this.feed.mount(this.visible('cards')&&c.cards&&this.get('.message-stack'),c,g);
    this.effects.mount(this,c,g,id=>this.visible(id)&&c[id]);
    this.countdowns=this.kind?[]:Array.from(el.querySelectorAll('.layer-countdown'),item=>[item.firstElementChild,c.layers[item.dataset.widget]]);
    this.songTitles=this.kind?[]:Array.from(el.querySelectorAll('.layer-songtitle'),item=>[item,c.layers[item.dataset.widget]]);
    this.clockDisplay=this.get('.show-clock:not(.show-timer) b');
    this.timerDisplay=this.get('.show-timer b');
    this.hasChat=!!(this.visible('chat')&&this.get('.chat .messages'));
    this.hasMusic=!!((c.music&&this.visible('music'))||(c.lyrics&&this.visible('lyrics'))||this.songTitles.length);
    this.hasGallery=!!(this.visible('gallery')&&this.get('.slides'));
    styleClock(this.clockDisplay,c.clockFace,g,c.effects,c.widgetFX.clock?.typeGlow);
    styleClock(this.timerDisplay,c.timerFace,g,c.effects&&c.timerStart,c.widgetFX.timer?.typeGlow);
    this.lastChat='';this.lastSong=null;this.lastSlide=-1;this.second=-1;this.lyricKey='';this.lyricIdx=-2;this.wallLines=[];this.currentPos=0;
    this.renderMessages();this.renderMusic();this.tick();
    this.scrollOverflow(this.get('.show-title strong'));
    this.scrollOverflow(this.get('.header-name b'));
  }
  querySelector(q){return this.get(q)}
  scrollOverflow(el,speed=1){
    if(!el||!this.c.effects||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const travel=el.scrollWidth-el.clientWidth;
    if(travel<=3)return;
    const span=document.createElement('span');
    span.textContent=el.textContent;span.style.display='inline-block';el.replaceChildren(span);
    el.style.textOverflow='clip';
    span.animate([{transform:'translateX(0)',offset:0},{transform:'translateX(0)',offset:.16},
      {transform:'translateX(-'+travel+'px)',offset:.84},{transform:'translateX(-'+travel+'px)',offset:1}],
      {duration:clamp(travel/this.g.u*13,4200,18000)/speed,easing:'linear',direction:'alternate',iterations:Infinity});
  }
  // Scope every query to the currently rendered instance.
  renderMessages(){
    const examples=this.examples;
    this.feed.draw(this.state.messages||[],this.now(),this.example&&(!this.state.bili||this.state.bili.mode==='idle'),examples);
    if(!this.visible('chat'))return;
    const panel=this.get('.stream-messages');if(!panel)return;
    const c=this.c,now=this.now();
    let rows=(this.state.messages||[]).filter(r=>(!c.expire||now-r.ts<c.expire*1000)&&(c.showGift||!['gift','guard','follow'].includes(r.type)));
    if(this.example&&(!this.state.bili||this.state.bili.mode==='idle')){
      const n=Math.floor((Date.now()-this.rowTime)/7200);
      const demo=Array.from({length:5},(_,j)=>{
        const i=(j+n)%examples.length, [user,text,style,profile]=examples[i];
        return {id:'ex'+i,user,text,style,profile};
      });
      rows=[...demo,...rows];
    }
    rows=rows.slice(-c.maxLines);
    const topFirst=c.chatOrder==='top';
    if(topFirst)rows=[...rows].reverse();
    const key=(topFirst?'T|':'B|')+rows.map(r=>r.id+':'+(r.revision||0)).join();
    if(key===this.lastChat&&panel.childElementCount>0)return;
    this.lastChat=key;
    if(!rows.length){
      panel.innerHTML='<div class="empty-chat">'+icon('bubbles',78)+'</div>';return;
    }
    const prev=new Map([...panel.children].map(x=>[x.dataset.id,x]));
    const keep=new Set(rows.map(r=>String(r.id)));
    for(const [id,node] of prev)if(!keep.has(id))node.remove();
    let changed=false,cursor=panel.firstElementChild;
    for(const r of rows){
      const id=String(r.id),previous=prev.get(id);
      if(previous&&previous.chatRevision===(r.revision||0)){
        if(previous!==cursor)panel.insertBefore(previous,cursor);
        else cursor=cursor.nextElementSibling;
        continue;
      }
      changed=true;
      const item=document.createElement('div'),style=r.style??[...r.user].reduce((n,x)=>n+x.codePointAt(0),0)%6;
      item.className='chat-row clr'+style+(['gift','guard','sc'].includes(r.type)?' gift':'')+(prev.size&&!previous?' fresh':'');
      item.chatRevision=r.revision||0;
      item.dataset.id=id;
      item.innerHTML=chatAuthor(c,r,style);
      bindChatImages(item);
      const photo=item.querySelector('.dm-face > img');
      if(photo){
        photo.onload=()=>photo.parentElement?.classList.add('loaded');
        photo.onerror=()=>{const frame=photo.parentElement;photo.remove();if(!frame?.childElementCount)frame?.remove()};
        if(photo.complete)(photo.naturalWidth?photo.onload:photo.onerror)();
      }
      if(previous){previous.replaceWith(item);if(previous===cursor)cursor=item.nextElementSibling}
      else panel.insertBefore(item,cursor);
    }
    if(changed){
      while(panel.scrollHeight>panel.clientHeight+1&&panel.childElementCount>1)(topFirst?panel.lastChild:panel.firstChild).remove();
    }
  }
  renderSongTitles(now){
    for(const [item,layer] of this.songTitles){
      const line=item.querySelector('.song-line'),text=songTitleText(layer,this.track,now);
      item.classList.toggle('track-idle',!text);
      if(line.textContent===text)continue;
      line.textContent=text;
      fitSongTitle(item,layer,this.g.u);
    }
  }
  renderMusic(){
    const showBar=this.c.music&&this.visible('music'),showWall=this.c.lyrics&&this.visible('lyrics');
    if(!showBar&&!showWall&&!this.songTitles.length)return;
    const en=this.c.language==='en';
    const t=this.state.music?.track||(this.example?en?{...demoTrack,title:'Summer Letters',artist:'Pugua Radio'}:demoTrack:null);
    this.track=t;
    if(this.songTitles.length)this.renderSongTitles(this.now());
    if(!showBar&&!showWall)return;
    this.lines=t?parseLrc(t.lyrics||''):[];
    const parsed=t?.source==='example'?(en?lyricLinesEN:demoLyricLines):lyricLines(this.lines);
    this.wallLines=parsed.length&&parsed[0].at>1.5&&t?.source!=='example'?[{at:0,word:'',sub:'',intro:true},...parsed]:parsed;
    const el=showBar?this.get('.now-playing'):null;
    if(el){
      const song=this.get('.song'),by=this.get('.by');
      const name=t?.title||(en&&this.c.idleText==='暂无播放'?'Nothing playing':this.c.idleText)||'',artist=t?.artist||'';
      const changed=song.textContent!==name||(by&&by.textContent!==artist);
      if(changed){song.textContent=name;if(by)by.textContent=artist}
      const cover=this.get('.cover');
      if(cover){
        cover.hidden=true;cover.onload=()=>cover.hidden=false;cover.onerror=()=>cover.hidden=true;
        if(t?.cover&&!this.c.pinCover){if(cover.getAttribute('src')!==t.cover)cover.src=t.cover;else cover.hidden=!cover.naturalWidth}
        else cover.removeAttribute('src');
      }
      el.classList.toggle('silent',!t);
      if(changed){this.scrollOverflow(song);if(by)this.scrollOverflow(by)}
    }
    const changed=this.mountLyricWall();
    this.positionMusic(changed);
  }
  mountLyricWall(){
    const wall=this.get('.lyric-wall');if(!wall)return false;
    const track=wall.querySelector('.lyric-track');if(!track)return false;
    wall._layoutLyrics=snap=>this.positionLyrics(this.currentPos||0,snap);
    const mode=this.c.lyricsMode||'both';
    const key=mode+'\n'+this.wallLines.map(l=>l.at+'\t'+l.word+'\t'+l.sub).join('\n');
    if(key===this.lyricKey)return false;
    this.lyricKey=key;this.lyricIdx=-2;this.lyricStart=0;this.lyricEnd=Infinity;
    wall.classList.toggle('empty',!this.wallLines.length);
    if(!this.wallLines.length){track.replaceChildren();return true}
    track.innerHTML=this.wallLines.map((line,i)=>{
      let body;
      if(!line.word)body='<span class="lyric-dots" aria-hidden="true"><i></i><i></i><i></i></span>';
      else if(mode==='main')body=`<span class="lyric-main">${esc(line.word)}</span>`;
      else if(mode==='sub')body=`<span class="lyric-main">${esc(line.sub||line.word)}</span>`;
      else body=`<span class="lyric-main">${esc(line.word)}</span>${line.sub?`<span class="lyric-sub">${esc(line.sub)}</span>`:''}`;
      return `<div class="lyric-row${line.word?'':' is-dots'}" data-i="${i}">${body}</div>`;
    }).join('');
    return true;
  }
  positionLyrics(pos,force=false){
    const wall=this.get('.lyric-wall');if(!wall)return;
    const rows=this.wallLines;
    wall.classList.toggle('empty',!rows.length);
    if(!rows.length)return;
    const track=wall.querySelector('.lyric-track'),viewport=wall.querySelector('.lyric-viewport');
    const nodes=track?.children;
    if(!viewport||!nodes?.length)return;
    const ex=this.track?.source==='example';
    const at=ex?((Date.now()-this.demoStart)/1000)%32:pos+this.c.offset;
    const idx=clamp(lyricIndexAt(rows,at),0,rows.length-1);
    if(!force&&idx===this.lyricIdx)return;
    const prev=this.lyricIdx;this.lyricIdx=idx;
    const animate=!force&&prev>=0&&this.c.effects;
    const forward=idx>prev,u=this.g.u,fs=this.c.lyricsStyle.fontSize*u;
    const H=viewport.clientHeight||wall.clientHeight||320*u;
    const start=Math.max(0,idx-6),end=Math.min(nodes.length-1,idx+7);
    const activeScale=(Number.isFinite(this.c.lyricsActiveScale)?this.c.lyricsActiveScale:116)/100;
    const dim=(Number.isFinite(this.c.lyricsDimOpacity)?this.c.lyricsDimOpacity:40)/100;
    const stateOf=d=>{
      if(d===0)return [activeScale,1,0];
      if(d===-1)return [.92,clamp(dim*.9,.05,.95),1.1];
      if(d<=-2)return [.86,clamp(dim*.38,.04,.75),2];
      if(d===1)return [.96,clamp(dim*1.55,.08,.98),.4];
      if(d===2)return [.91,clamp(dim,.06,.9),1.1];
      return [.86,clamp(dim*.55,.04,.8),1.9];
    };
    const hs=new Map();
    for(let i=start;i<=end;i++){
      const node=nodes[i];
      if(node.classList.contains('is-far'))node.classList.remove('is-far');
    }
    for(let i=start;i<=end;i++)hs.set(i,nodes[i].offsetHeight||fs*1.25);
    const customGap=this.c.widgetStyles?.lyrics?.rowGap;
    const gap=Number.isFinite(customGap)&&customGap>=0?customGap*u:Math.max(10*u,fs*.46),activeH=hs.get(idx)*activeScale;
    const anchorY=H<activeH*2.6?(H-activeH)/2:clamp(H*.34-activeH*.24,14*u,Math.max(14*u,H-activeH-14*u));
    const vTop=new Map([[idx,anchorY]]);
    for(let i=idx+1;i<=end;i++){
      const prevSc=stateOf(i-1-idx)[0];
      vTop.set(i,vTop.get(i-1)+hs.get(i-1)*prevSc+gap);
    }
    for(let i=idx-1;i>=start;i--){
      const sc=stateOf(i-idx)[0];
      vTop.set(i,vTop.get(i+1)-gap-hs.get(i)*sc);
    }
    if(!animate)track.classList.add('no-anim');
    const prevStart=this.lyricStart??0,prevEnd=this.lyricEnd??nodes.length-1;
    const lo=Math.min(start,prevStart),hi=Math.min(nodes.length-1,Math.max(end,prevEnd));
    for(let i=lo;i<=hi;i++){
      const node=nodes[i],d=i-idx;
      if(i<start||i>end){
        node.classList.add('is-far');node.classList.remove('is-active','is-past');
        node.style.transitionDelay='0ms';
        node.style.opacity='0';
        node.style.transform=`translate3d(0,${i<start?-fs*4:H+fs*4}px,0) scale(.84)`;
        continue;
      }
      const [sc,op]=stateOf(d),h=hs.get(i);
      const y=vTop.get(i)-h*(1-sc)/2;
      const delay=!animate?0:forward?(d===0?0:d>0?Math.min(d,5)*44:Math.min(-d,3)*22):(d===0?0:Math.min(Math.abs(d),4)*26);
      node.classList.toggle('is-active',d===0);
      node.classList.toggle('is-past',d<0);
      node.style.transitionDelay=delay+'ms';
      node.style.transform=`translate3d(0,${y.toFixed(1)}px,0) scale(${sc})`;
      node.style.opacity=String(op);
    }
    this.lyricStart=start;this.lyricEnd=end;
    if(!animate){void track.offsetHeight;track.classList.remove('no-anim')}
  }
  positionMusic(force=false){
    const t=this.track;
    const ex=t?.source==='example';
    const pos=ex?((Date.now()-this.demoStart)/1000)%t.duration:progress(t,this.now());
    this.currentPos=pos;
    const panel=this.get('.now-playing');
    if(panel){
      panel.classList.toggle('playing',isPlayingTrack(t,this.now()));
      const lyric=this.get('.lyric');
      const text=ex?(this.c.language==='en'?lyricsEN:demoLines)[Math.floor(pos/8)%demoLines.length]:lyricAt(this.lines,pos+this.c.offset);
      if(lyric&&lyric.textContent!==text){lyric.textContent=text;lyric.classList.toggle('long',text.length>20);this.scrollOverflow(lyric,1.6)}
      const cur=this.get('.timeline small'),label=t?fmt(pos)+(t.duration?' / '+fmt(t.duration):''):'';
      if(cur&&cur.textContent!==label)cur.textContent=label;
      const bar=this.get('.timeline i');if(bar)bar.style.width=(t?.duration?100*pos/t.duration:0)+'%';
    }
    this.positionLyrics(pos,force);
  }
  slide(){
    const panel=this.get('.slides');if(!panel)return;
    const list=this.c.galleryItems,idx=slideIndex(this.c,this.now());
    if(this.lastSlide===idx)return;
    const newItem=document.createElement('div');newItem.className='slide';newItem.innerHTML=art(list[idx],this.c.fit,this.c);
    const old=panel.lastElementChild;panel.append(newItem);
    if(old&&this.c.effects){
      newItem.animate([{transform:'translateX(100%)'},{transform:'translateX(0)'}],{duration:680,easing:'cubic-bezier(.3,.7,.3,1)'});
      const a=old.animate([{transform:'translateX(0)'},{transform:'translateX(-100%)'}],{duration:680,easing:'cubic-bezier(.3,.7,.3,1)'});
      a.onfinish=()=>old.remove();
    }else old?.remove();
    this.lastSlide=idx;
    this.get('.paging').innerHTML=list.length===1?'':list.length>8?`<span>${idx+1} / ${list.length}</span>`:list.map((_,n)=>`<i class="${idx===n?'current':''}"></i>`).join('');
  }
  tick(){
    if(!this.c||this.suspended||this.hidden)return;
    this.effects.idle(this.example&&(!this.state.bili||this.state.bili.mode==='idle'),this.examples);
    const now=this.now(),clock=this.clockDisplay;
    if(this.timerDisplay){
      const elapsed=fmt(timerSeconds(this.c,now));
      setClockDigits(this.timerDisplay,elapsed.length===5?'00:'+elapsed:elapsed);
    }
    if(this.songTitles.some(([,v])=>v.hidePaused))this.renderSongTitles(now);
    for(const [el,v] of this.countdowns||[]){
      const display=fmt(Math.ceil(remainingMs(v,now)/1000));
      if(el.textContent!==display)el.textContent=display;
    }
    const sec=Math.floor(now/1000);
    if(sec!==this.second||(clock&&!clock.textContent)){
      this.second=sec;
      if(clock){
        const dt=new Date(now),h24=this.c.clock24!==false,secOn=this.c.clockSeconds!==false;
        const time=dt.toLocaleTimeString(h24?'zh-CN':this.c.language==='en'?'en-US':'zh-CN',
          {hourCycle:h24?'h23':'h12',hour:'2-digit',minute:'2-digit',...(secOn?{second:'2-digit'}:{})});
        const prefix=this.c.clockDate?String(dt.getMonth()+1).padStart(2,'0')+'-'+String(dt.getDate()).padStart(2,'0')+' ':'';
        setClockDigits(clock,prefix+time);
      }
      const left=this.get('.countdown');
      if(left)left.textContent=fmt(Math.ceil(Math.max(0,this.c.breakUntil-now)/1000));
      if(this.example||this.c.expire||this.feed.node)this.renderMessages();
      this.feed.tick(now);
      if(this.visible('gallery'))this.slide();
    }
    const activeTrack=this.track&&(this.track.source==='example'||isPlayingTrack(this.track,now));
    if(activeTrack&&((this.c.music&&this.visible('music'))||(this.c.lyrics&&this.visible('lyrics'))))this.positionMusic();
  }
}

export function listen(role,onEvent,onStatus){
  const sse=new EventSource('./api/events?role='+role);
  for(const k of ['snapshot','config','bili','music','messages','clock','device','ranking','spectrum'])sse.addEventListener(k,e=>onEvent(k,JSON.parse(e.data)));
  sse.onopen=()=>onStatus?.(true);
  sse.onerror=()=>onStatus?.(false);
  return sse;
}
