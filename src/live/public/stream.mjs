import {stageColor,cardBodyBold,textLines,esc,clamp,chatProfile,chatEmotes,cardNames,eventNames,cardFonts,skins,widgetBlur} from './core.mjs';
import {projectionCSS,alphaShadow,typeGlowCSS,glowAndShadow,shadowSamples} from './shadows.mjs';
import {plateAt,plateSource,plateGeometry,platePosition,plateSize,giftCombo,comboWindow} from './plates.mjs';
import {icon} from './icons.mjs';

// Keep the original plain text for speech, moderation and event identity.
// The three live views share one renderer, with no inline event attributes.
export function chatContent(row,language='zh'){
  const text=String(row.text??''),{emotes}=chatEmotes(row.emotes,text);
  if(!emotes)return esc(text);
  const options=emotes.sort((a,b)=>b.text.length-a.text.length);
  let out='',at=0,images=0;
  while(at<text.length){
    let next=text.length,hit;
    for(const token of options){
      const pos=text.indexOf(token.text,at);
      if(pos>=at&&pos<next){hit=token;next=pos}
    }
    out+=esc(text.slice(at,next));
    if(!hit)break;
    const name=hit.text.replace(/^\[|\]$/g,'').trim();
    const title=(language==='en'?'Emote':'表情')+(name&&name!=='表情'?' · '+name:'');
    const alt=esc('['+title+']');
    if(hit.url&&images++<32){
      out+='<img class="dm-emote'+(hit.sticker?' is-sticker':'')+'" decoding="async" referrerpolicy="no-referrer" alt="'+alt+'" title="'+esc(title)+'" src="'+esc(hit.url)+'">';
    }else out+=alt;
    at=next+hit.text.length;
  }
  return out;
}
export function bindChatImages(root){
  for(const img of root.querySelectorAll('img.dm-emote')){
    img.onerror=()=>img.replaceWith(document.createTextNode(img.alt));
    if(img.complete&&!img.naturalWidth)img.onerror();
  }
}

// Every line travels at the same velocity. Only open the lane after the tail
// of the previous line (including badges) has cleared the starting edge.
export function reserveLane(ready,now,width,speed,gap){
  const lane=ready.indexOf(Math.min(...ready));
  if(lane<0||ready[lane]-now>3800||speed<=0)return null;
  const at=Math.max(ready[lane],now);
  ready[lane]=at+1000*(Math.ceil(width)+gap)/speed;
  return {lane,delay:at-now};
}
const trialRows={
  message:{user:'微风邮局',text:'煮包能唱never gonna give you up吗'},
  gift:{user:'云层小岛',gift:'小花花',count:3,text:'送出 小花花 × 3'},
  guard:{user:'薄荷汽水',profile:{guard:3},text:'开通了舰长'},
  sc:{user:'春日来信',price:30,text:'给阿姨倒上一杯卡布奇诺'},
  follow:{user:'小鱼干',text:'关注了直播间'}
};
// Only pass public data sanitized by chatProfile. The list and cards share badge rules.
export function authorBadges(c,p,settings=c){
  const badges=[];
  if(settings.showTitles){
    const role=p.guard?(c.language==='en'?['','Governor','Admiral','Captain']:['','总督','提督','舰长'])[p.guard]:'';
    if(p.admin)badges.push('<i class="dm-tag mod">'+(c.language==='en'?'Mod':'房管')+'</i>');
    if(role)badges.push(`<i class="dm-tag guard">${role}</i>`);
    if(p.title&&p.title!==role&&!(p.admin&&p.title==='房管'))badges.push(`<i class="dm-tag">${esc(p.title)}</i>`);
  }
  const minMedal=Number.isFinite(settings.minMedal)?settings.minMedal:(Number.isFinite(settings.chatMinMedal)?settings.chatMinMedal:0);
  if(settings.showMedals&&p.medal&&(!minMedal||(p.level||0)>=minMedal))badges.push(`<i class="dm-tag medal"><em>${esc(p.medal)}</em>${p.level?`<small>${p.level}</small>`:''}</i>`);
  return badges.join('');
}
function pictureFor(p){
  return `<img alt="" referrerpolicy="no-referrer" decoding="async" src="${esc(p.face)}">`;
}
const trialRowsEN={
  message:{user:'Breezy Mail',text:'Evening! What are you singing today?'},
  gift:{user:'Cloud Island',gift:'Flower',count:3,text:'sent a flower × 3'},
  guard:{user:'Mint Soda',profile:{guard:3},text:'became a Captain'},
  sc:{user:'Spring Letter',price:30,text:'Love the stream. See you next time!'},
  follow:{user:'Little Fish',text:'followed the stream'}
};
export function trialEvent(type,rank=3,language='zh'){
  const en=language==='en',data={type,...(en?trialRowsEN:trialRows)[type]};
  if(type==='guard'){
    data.profile={guard:rank};data.text=en?'became '+['','a Governor','an Admiral','a Captain'][rank]:'开通了'+['','总督','提督','舰长'][rank];
  }
  return data;
}
export function cardPalette(c,type,rank=3){
  const s=c.cardStyles[type],skin=skins[c.skin];
  const tint=(type==='guard'&&s['rank'+rank])||s.tint||
    {message:'#3977df',gift:'#186ace',guard:['','#b67108','#8247d0','#1472d3'][rank],sc:'#c74567',follow:'#d45184'}[type];
  const highlight=c.skin==='night'&&!s.fill?stageColor(tint,42,'#ffffff'):tint;
  return {tint,fill:s.fill||skin.paper,edge:s.edge||'#ffffff',nameInk:s.nameInk||skin.ink,
    textInk:s.textInk||(type==='guard'?highlight:skin.ink),valueInk:s.valueInk||highlight};
}
// The editor crop and the live source both use the same card and content box.
// Only the progress rail is alpha-masked. The lettering remains editable.
export function paintPlate(el,item,src){
  const old=el.querySelector('.plate-paper');
  el.classList.toggle('has-plate',!!item);
  el.classList.toggle('has-frame',!!item?.frame);
  if(!item){
    old?.remove();
    for(const key of ['url','size','position','insets','left','right','frame'])el.style.removeProperty('--plate-'+key);
    return;
  }
  const paper=old||document.createElement('img');
  if(!old){
    paper.alt='';paper.draggable=false;paper.decoding='async';paper.className='plate-paper';
    el.prepend(paper);
  }
  if(paper.getAttribute('src')!==src){
    paper.src=src;
    el.style.setProperty('--plate-url','url("'+src+'")');
  }
  paper.style.cssText=plateGeometry(item);
  const {w,h}=plateSize(item),frame=item.frame||(540/98),fh=540/frame;
  if(item.frame)el.style.setProperty('--plate-frame',String(item.frame));
  else el.style.removeProperty('--plate-frame');
  el.style.setProperty('--plate-size',w*100+'% '+h*100+'%');
  el.style.setProperty('--plate-position','calc(50% + '+(540*item.x)+'em) calc(50% + '+(fh*item.y)+'em)');
  el.style.setProperty('--plate-insets',(14+item.shift)+'em '+item.right+'em '+(14-item.shift)+'em '+item.left+'em');
  el.style.setProperty('--plate-left',item.left+'em');el.style.setProperty('--plate-right',item.right+'em');
}
export function styleEventCard(el,c){
  const type=el.dataset.event,rank=Number(el.dataset.rank);
  const s=c.cardStyles[type],p=cardPalette(c,type,rank);
  const bg=stageColor(p.fill,s.alpha);
  const tint=stageColor(p.tint,16,p.fill);
  const wash=stageColor(tint,s.alpha);
  const effect=c.widgetFX?.cards;
  const sharedBlur=c.cardUnit!==undefined&&c.stageUnit===undefined?(effect?.blur??21):widgetBlur(c,'cards');
  const blur=s.blur>=0?s.blur:sharedBlur;
  el.querySelector('[data-shadow-filter]')?.remove();
  el.style.filter=effect?.soften?'blur('+effect.soften*(c.cardUnit||1)+'px)':'none';
  const family=s.font==='local'&&s.fontName?`"${s.fontName}",${cardFonts.system[1]}`:cardFonts[s.font][1];
  const mark=el.querySelector('strong')?.textContent||'';
  const valueSize=Math.min(s.valueSize,Math.floor(260/Math.max(1,mark.length)));
  el.classList.toggle('type-overline',!!s.overline);
  const glow=typeGlowCSS(s.typeGlow,c.cardUnit||1),text=s.typeShadow||effect?.typeShadow;
  const shade=text?projectionCSS(text,c.cardUnit||1,true):s.textShadow?`0 .07em ${s.textShadow/24}em ${s.shadowInk}`:'none';
  el.classList.toggle('type-glow',!!glow);
  const vars={
    '--tint':p.tint,'--ev-name':p.nameInk,'--ev-text':p.textInk,'--ev-value':p.valueInk,
    '--icon-top':stageColor(p.tint,78,'#ffffff'),'--icon-shade':stageColor(p.tint,19),
    '--ev-icon':s.iconSize+'em','--ev-shape':s.square?'20%':'50%','--ev-bar':s.progressSize+'em',
    '--ev-shade':glowAndShadow(glow,shade),
    '--ev-outline':s.outline?`${s.outline/24}em ${s.outlineInk}`:'0 transparent',
    '--ev-ornament':s.ornament&&s.alpha>0?'block':'none','--ev-rank':String(s.weight),
    '--ev-ls':s.letterSpacing+'em','--ev-gap':s.rowGap+'em',
    '--ev-body-weight':cardBodyBold(s,type)?'700':'400','--ev-slant':s.italic?'italic':'normal','--ev-lines':textLines(s),
    '--ev-align':s.align||'left','--ev-jc':({left:'flex-start',center:'center',right:'flex-end'})[s.align]||'flex-start',
    '--ev-ai':({top:'flex-start',center:'center',bottom:'flex-end'})[s.valign]||'center',
    '--ev-fs':s.nameSize+'em','--ev-size':s.textSize+'em','--ev-count':valueSize+'em'
  };
  for(const [key,value] of Object.entries(vars))el.style.setProperty(key,value);
  Object.assign(el.style,{fontFamily:family,borderRadius:s.radius+'em',border:s.border+'em solid '+p.edge,
    background:s.washed?`linear-gradient(113deg,${wash},${bg} 64%,${wash})`:bg,
    backdropFilter:blur?'blur('+blur+'em)':'none',webkitBackdropFilter:blur?'blur('+blur+'em)':'none',
    boxShadow:s.shadow?`0 ${s.shadow/3}em ${s.shadow}em ${s.shadowInk}33`:'none'});
  // The layer shadow uses canvas pixels like other panels. Only typography
  // follows the card's local scale. Standalone style previews have no stage.
  const drop=s.dropShadow||effect?.dropShadow,unit=c.stageUnit||c.cardUnit||1;
  el.style.boxShadow=drop?projectionCSS(drop,unit):
    s.shadow?projectionCSS(shadowSamples.soft,unit):'none';
  const toggle=(selector,on)=>{const node=el.querySelector(selector);if(node)node.hidden=!on};
  const portraitOnly=type==='message'&&s.picture==='auto'&&!s.fallbackIcon;
  toggle('.ev-icon',s.picture!=='off'&&(!portraitOnly||!!el.querySelector('.ev-icon img')));
  toggle('.ev-icon .ico',!portraitOnly);toggle('.ev-icon img',s.picture==='auto');
  const iconBox=el.querySelector('.ev-icon');
  iconBox.style.order=s.pictureSide==='right'?'1':'0';
  if(s.avatarFrame)iconBox.dataset.frame=s.avatarFrame;else delete iconBox.dataset.frame;
  toggle('.ev-user',s.showName||!!el.querySelector('.ev-tags'));toggle('.ev-user b',s.showName);toggle('.ev-badge',s.showBadge);toggle('strong',s.showValue);
  toggle('.ev-seconds',s.showSeconds);toggle('.ev-progress',s.showProgress);
  const plate=plateAt(c.cardStyles?.[type]?.plates||c.cardPlates,el.platePosition,el.plateSeed);
  paintPlate(el,plate,plate&&plateSource(plate.file,c.skin==='night'));
  if(plate&&drop)alphaShadow(el,drop,unit,el);
}
export function createEventCard(c,row,manual=false,count=row.count||1,position=platePosition(row,c)){
  const type=row.type,{profile:p={}}=chatProfile(row.profile),el=document.createElement('section');
  el.className=`event-card ev-${type}${type==='guard'?' rank-'+(p.guard||3):''}`;
  el.dataset.event=type;el.dataset.rank=p.guard||3;
  el.platePosition=position;el.plateSeed=row.plateSeed||0;
  if(row.id)el.dataset.id=row.id;
  const glyph={message:'chat',gift:'gift',guard:'crown',sc:'chat',follow:'heart'}[type];
  const identity=c.cardStyles[type];
  const face=p.face&&identity.picture==='auto'?pictureFor(p):'';
  const labels=authorBadges(c,p,identity);
  const badges=labels?`<span class="ev-tags">${labels}</span>`:'';
  const en=c.language==='en',who=identity.showName?row.user:'';
  const gv=c.giftVerb?.trim(),gdv=c.guardVerb?.trim(),fv=c.followText?.trim();
  let info=row.text;
  if(type==='gift')info=(gv?gv+' ':(en?'Sent ':'送出 '))+row.gift;
  else if(type==='follow'&&fv)info=fv;
  else if(type==='guard'&&gdv&&typeof row.text==='string'){
    if(row.text.startsWith('开通了'))info=gdv+row.text.slice(3);
    else if(row.text.startsWith('became '))info=gdv+' '+row.text.slice(7);
  }
  const mark=type==='gift'?'× '+count:type==='sc'&&row.price?'¥'+row.price:'';
  el.innerHTML=`<div class="ev-icon">${icon(glyph)}${face}</div>
    <div class="ev-body"><div class="ev-user"><b>${esc(who)}</b>${badges}${manual?'<small>'+(en?'Preview':'预览')+'</small>':''}${type==='sc'?'<small class="ev-badge">'+(en?'Super Chat':'醒目留言')+'</small>':''}</div>
    <div class="ev-caption"><span>${type==='message'||type==='sc'?chatContent(row,c.language):esc(info)}</span></div></div>
    ${mark?`<strong>${esc(mark)}</strong>`:''}${type==='sc'?'<i class="ev-seconds"></i>':''}
    <div class="ev-rail"><div class="ev-progress"></div></div>`;
  const img=el.querySelector('.ev-icon img');
  if(img){
    img.onerror=()=>{
      if(type==='message'&&!identity.fallbackIcon&&img.parentElement)img.parentElement.hidden=true;
      img.remove();
    };
    if(img.complete&&!img.naturalWidth)img.onerror();
  }
  bindChatImages(el);
  styleEventCard(el,c);return el;
}
function eventChime(owner,sound,volume,manual,chimeFile=''){
  if(sound==='off'||(!manual&&!owner.audio)||!volume)return;
  const now=performance.now();
  if(!manual&&now-owner.lastTone<550)return;
  owner.lastTone=now;
  if(sound==='custom'&&chimeFile&&globalThis.Audio){
    try{
      const clip=new Audio('./media/'+chimeFile);
      clip.volume=Math.min(1,Math.max(0,volume/100));
      clip.play().catch(()=>{});
    }catch{}
    return;
  }
  if(!globalThis.AudioContext)return;
  try{
    const ctx=owner.ctx??=new AudioContext();
    if(ctx.state==='suspended')ctx.resume().catch(()=>{});
    const notes={light:[784],bell:[659,988],rise:[523,659,784,1046]}[sound];
    if(!notes)return;
    notes.forEach((freq,i)=>{
      const osc=ctx.createOscillator(),amp=ctx.createGain(),t=ctx.currentTime+i*.105;
      osc.frequency.value=freq;
      amp.gain.setValueAtTime(0,t);amp.gain.linearRampToValueAtTime(.17*volume/100,t+.012);
      amp.gain.exponentialRampToValueAtTime(.0001,t+.36);
      osc.connect(amp);amp.connect(ctx.destination);osc.start(t);osc.stop(t+.4);
      osc.onended=()=>{osc.disconnect();amp.disconnect()};
    });
  }catch{ /* Browser audio may be unavailable. Never interrupt the picture. */ }
}
function dropCard(card){
  clearTimeout(card.timer);card.remove();
}
function flyBody(el,row,c){
  const {profile:p={}}=chatProfile(row.profile);
  const face=c.rollFaces&&p.face?pictureFor(p):'';
  const badge=authorBadges(c,p,{showTitles:c.rollTitles,showMedals:c.rollMedals});
  const name=c.rollNames?`<b>${esc(row.user)} · </b>`:'';
  if(c.rollColor&&/^#[a-f0-9]{6}$/i.test(row.color))el.style.color='var(--ws-color,'+row.color+')';
  el.innerHTML=face+badge+name+`<span>${chatContent(row,c.language)}</span>`;
  const img=el.querySelector(':scope > img');if(img)img.onerror=()=>img.remove();
  bindChatImages(el);
}
export class LiveEffects {
  constructor(audio=false){
    this.audio=audio;this.ids=new Set();this.lastTone=-Infinity;this.demoAt=0;this.demoIndex=0;
  }
  mount(root,c,g,visible){
    const roll=visible('rolling')&&root.querySelector('.roll-region');
    const shared=[c.language,c.scene,c.blocked,g.u];
    const rk=roll&&JSON.stringify([...shared,roll.clientWidth,roll.clientHeight,c.rollSpeed,c.rollSize,c.rollStroke,
      c.rollDensity,c.rollNames,c.rollColor,c.rollFaces,c.rollTitles,c.rollMedals,c.rollGifts,
      c.rollPlates,c.rollBg,c.rollBgAlpha,c.rollRadius,c.rollBorder,c.rollBorderColor,c.widgetFX?.rolling?.dropShadow]);
    if(this.rk!==rk||!roll)this.clearRoll();
    this.rk=rk;this.c={...c,cardUnit:g.u,stageUnit:g.u};this.g=g;
    if(roll){
      this.track??=document.createElement('div');this.track.className='roll-track';roll.prepend(this.track);
      const font=Math.min(g.u*c.rollSize,roll.clientHeight/1.34);
      this.trackSpan=roll.clientWidth;
      const step=this.step=Math.ceil(font*1.38);
      const n=Math.min(c.rollDensity,Math.max(1,Math.floor(roll.clientHeight/step)));
      this.ready??=Array(n).fill(-Infinity);
      this.track.style.cssText=`font-size:${font}px;--fly-opacity:${c.rollAlpha/100};--edge:${c.rollStroke*g.u}px`;
      if(c.rollSafe){
        const x=c.safeX,y=c.safeY,w=x+c.safeW,h=y+c.safeH;
        this.track.style.clipPath=`polygon(evenodd,0 0,100% 0,100% 100%,0 100%,0 0,${x}% ${y}%,${w}% ${y}%,${w}% ${h}%,${x}% ${h}%,${x}% ${y}%)`;
        roll.querySelector('.roll-hole').hidden=false;
        roll.querySelector('.roll-hole').style.cssText=`left:${x}%;top:${y}%;width:${c.safeW}%;height:${c.safeH}%`;
      }
    }
  }
  clearRoll(){
    this.track?.replaceChildren();this.track=null;this.ready=null;this.demoAt=0;this.trackSpan=0;
  }
  destroy(){
    this.clearRoll();this.ctx?.close().catch(()=>{});
  }
  receive(rows,seed=false){
    const clear=this.hadRows&&!rows.length;
    this.hadRows=rows.length>0;
    if(clear){
      this.track?.replaceChildren();this.ready?.fill(-Infinity);this.demoAt=0;
    }
    for(const row of rows){
      if(!row.id)continue;
      if(this.ids.has(row.id)){
        if(row.revision&&this.track){
          const line=[...this.track.children].find(el=>el.dataset.id===row.id);
          if(line&&line.chatRevision!==row.revision){
            flyBody(line,row,this.c);
            line.chatRevision=row.revision;
            const motion=line.getAnimations()[0];
            if(motion?.effect)motion.effect.setKeyframes([{transform:'translateX('+this.track.clientWidth+'px)'},{transform:'translateX(-'+line.offsetWidth+'px)'}]);
          }
        }
        continue;
      }
      this.ids.add(row.id);
      if(this.ids.size>256)this.ids.delete(this.ids.values().next().value);
      if(seed||row.history)continue;
      const interaction=Object.hasOwn(eventNames,row.type);
      if(!interaction||this.c?.rollGifts)this.fly(row);
    }
  }
  idle(example,examples){
    if(!this.track)return;
    if(!example){
      if(this.demoAt){
        this.demoAt=0;
        for(const node of this.track.querySelectorAll('[data-sample]'))node.remove();
      }
      return;
    }
    if(performance.now()<this.demoAt)return;
    const first=!this.demoAt;
    this.demoAt=performance.now()+Math.max(950,4400/this.ready.length);
    for(let j=0;j<(first?Math.min(3,this.ready.length):1);j++){
      const [user,text,style,profile]=examples[this.demoIndex++%examples.length];
      this.fly({user,text,profile,color:['#ffffff','#b7faff','#ffdb94','#fff','#f7cdff'][style]},first?[.51,.23,.07][j]:0,true);
    }
  }
  fly(row,ahead=0,sample=false){
    if(!this.track||this.track.childElementCount>=96)return;
    const {c,g,track}=this,el=document.createElement('div');
    el.className='fly-line';
    el.chatRevision=row.revision;
    if(sample)el.dataset.sample='';
    if(row.id)el.dataset.id=row.id;
    flyBody(el,row,c);
    const rp=c.rollPlates;
    const rollDrop=c.widgetFX?.rolling?.dropShadow;
    if(rollDrop)el.style.setProperty('--fly-box-shadow',projectionCSS(rollDrop,g.u));
    if(rp?.mode==='simple'){
      el.classList.add('fly-has-bg');
      const bg=c.rollBg||(c.skin==='night'?'#0c1b36':'#10264a');
      el.style.background=stageColor(bg,c.rollBgAlpha??72);
      el.style.borderRadius=((c.rollRadius??99)*g.u)+'px';
      if((c.rollBorder||0)>0)el.style.border=`${c.rollBorder*g.u}px solid ${c.rollBorderColor||'#ffffff'}`;
    }else if(rp?.mode==='image'&&rp.items?.length){
      this.rollPos=(this.rollPos||0);
      this.rollSeed??=Math.floor(Math.random()*0x7fffffff);
      const item=plateAt(rp,this.rollPos++,this.rollSeed);
      if(item){
        el.classList.add('fly-has-plate');
        const shift=(item.shift||0)*0.015;
        const padL=0.4+Math.max(0,item.left||0)*0.018,padR=0.4+Math.max(0,item.right||0)*0.018;
        el.style.padding=`${Math.max(0.08,0.24+shift).toFixed(3)}em ${padR.toFixed(3)}em ${Math.max(0.08,0.24-shift).toFixed(3)}em ${padL.toFixed(3)}em`;
        const clip=document.createElement('span');
        clip.className='fly-plate-clip';
        const bgImg=document.createElement('img');
        bgImg.className='fly-plate-bg plate-paper';bgImg.alt='';bgImg.draggable=false;bgImg.decoding='async';
        bgImg.style.cssText=plateGeometry(item);
        bgImg.src=plateSource(item.file,c.skin==='night');
        clip.append(bgImg);
        el.prepend(clip);
      }
    }
    track.append(el);
    const width=el.offsetWidth,span=this.trackSpan||(this.trackSpan=track.clientWidth),velocity=c.rollSpeed*g.u;
    const now=performance.now(),lead=1000*span*ahead/velocity;
    const slot=reserveLane(this.ready,now-lead,width,velocity,Math.max(20*g.u,this.step*.86));
    if(!slot){el.remove();return}
    el.style.top=(slot.lane*this.step)+'px';
    const animation=el.animate([{transform:`translateX(${span}px)`},{transform:`translateX(-${width}px)`}],
      {duration:1000*(span+width)/velocity,delay:slot.delay-lead,easing:'linear',fill:'both'});
    animation.onfinish=()=>el.remove();
  }
}
// Unified interactive cards: displays any subset of message, gift, guard, sc and follow
// with per-type appearance, duration, motion, sound, gift combo merging and SC pinning.
export class CardFeed {
  constructor(audio=false){
    this.audio=audio;this.ids=new Set();this.manual=[];this.manualSeq=0;this.lastTone=-Infinity;this.previewStep=-1;
  }
  mount(node,c,g){
    this.node=node;if(!node)return;
    this.list=document.createElement('div');this.list.className='event-cards';node.append(this.list);
    const cardH=c.cardHeight||98;
    const scale=g.u||Math.min(node.clientWidth/540,node.clientHeight/cardH)||1;
    this.c={...c,cardUnit:scale,stageUnit:g.u};
    this.list.style.setProperty('--card-h',cardH+'em');
    Object.assign(this.list.style,{fontSize:scale+'px',gap:c.cardGap+'em',
      justifyContent:c.cardAnchor[0]==='b'?'flex-end':'flex-start',alignItems:c.cardAnchor[1]==='r'?'flex-end':'flex-start'});
    this.limit=clamp(Math.floor((node.clientHeight/scale+c.cardGap)/(cardH+c.cardGap)),1,c.cardLimit);
    this.key='';
  }
  receive(rows,seed=false){
    const c=this.c;
    for(const row of rows){
      if(!row.id||this.ids.has(row.id))continue;
      this.ids.add(row.id);
      if(this.ids.size>256)this.ids.delete(this.ids.values().next().value);
      if(seed||row.history||!this.node||!c)continue;
      const type=Object.hasOwn(eventNames,row.type)?row.type:'message';
      const opt=c.cardOptions?.[type];
      if(opt?.on&&opt.sound!=='off')eventChime(this.soundOwner||this,opt.sound,c.cardVolume,false,opt.chimeFile);
    }
  }
  preview(type,rank=3){
    if(!this.node||!Object.hasOwn(trialRows,type))return;
    const c=this.c,opt=c.cardOptions?.[type];
    if(!opt?.on)return;
    const now=Date.now(),id='manual-'+(++this.manualSeq);
    const row={...trialEvent(type,rank,c.language),id,manual:true,ts:now,platePosition:++this.previewStep};
    const key=giftCombo(row,true);
    const old=key&&this.manual.find(m=>m.combo===key&&now-m.ts<comboWindow);
    if(old){
      old.count=(old.count||1)+(row.count||1);
      old.ts=now;old.revision=(old.revision||0)+1;
      old.expires=now+(opt.seconds||6)*1000;
    }else{
      this.manual.push({...row,combo:key,count:row.count||1,revision:0,expires:now+(opt.seconds||6)*1000});
    }
    eventChime(this.soundOwner||this,opt.sound,c.cardVolume,true,opt.chimeFile);
    this.draw(this.lastRows||[],now,false,[]);
  }
  draw(rows,now,example,examples){
    if(!this.node)return;
    this.lastRows=rows;
    const c=this.c,opts=c.cardOptions;
    this.manual=this.manual.filter(m=>now<m.expires);
    const combined=[];
    for(const r of rows){
      if(!r.id)continue;
      const type=Object.hasOwn(eventNames,r.type)?r.type:'message';
      const opt=opts[type];
      if(!opt?.on)continue;
      if(type==='sc'&&c.cardMinPrice>0&&(Number(r.price)||0)<c.cardMinPrice)continue;
      const ms=opt.seconds*1000;
      if(ms&&r.ts&&now-r.ts>=ms)continue;
      const key=giftCombo(r,false);
      const prev=key&&combined.find(x=>x.combo===key&&r.ts&&x.ts&&Math.abs(r.ts-x.ts)<comboWindow);
      if(prev){
        prev.count=(prev.count||1)+(r.count||1);
        prev.ts=r.ts;prev.revision=(prev.revision||0)+1;
      }else{
        combined.push({...r,type,combo:key,count:r.count||1,cardMs:ms});
      }
    }
    const minGift=c.cardMinGift||1;
    const filtered=minGift>1?combined.filter(r=>r.type!=='gift'||(r.count||1)>=minGift):combined;
    const items=[...filtered,...this.manual.map(m=>({...m,cardMs:Math.max(1000,m.expires-m.ts)}))];
    if(items.length>this.limit){
      while(items.length>this.limit){
        const idx=items.findIndex(item=>item.type!=='sc');
        items.splice(idx>=0?idx:0,1);
      }
    }
    if(example&&!items.length){
      const offset=Math.floor(now/4200);
      const kinds=Object.keys(cardNames).filter(type=>opts[type]?.on);
      if(kinds.length){
        for(let i=offset-this.limit+1;i<=offset;i++){
          const type=kinds[((i%kinds.length)+kinds.length)%kinds.length];
          const [user,text,,profile]=examples[((i%examples.length)+examples.length)%examples.length];
          const event=type==='message'?null:trialEvent(type,3,c.language);
          const ms=opts[type].seconds*1000;
          items.push({id:'sample-'+i,sample:true,platePosition:i,ts:now,cardMs:ms,...(event||{type:'message',user,text,profile})});
        }
      }
    }
    // Keep the newest SC pinned at the top edge when mixed with other cards.
    const scIndex=items.findLastIndex(x=>x.type==='sc');
    if(scIndex>=0){
      const sc=items.splice(scIndex,1)[0];
      items.unshift(sc);
    }
    let key='';
    for(const r of items)key+=r.id+':'+(r.revision||0)+':'+(r.count||1)+'|';
    if(this.key===key)return;
    this.key=key;
    const current=new Map([...this.list.children].map(node=>[node.dataset.id,node]));
    const keep=new Set(items.map(r=>String(r.id)));
    for(const [id,node] of current)if(!keep.has(id))node.remove();
    const minimal=matchMedia('(prefers-reduced-motion: reduce)').matches;
    let cursor=this.list.firstElementChild;
    for(const row of items){
      const previous=current.get(String(row.id));
      const rev=(row.revision||0)+':'+(row.count||1);
      if(previous&&previous.chatRevision===rev){
        if(previous!==cursor)this.list.insertBefore(previous,cursor);
        else cursor=cursor.nextElementSibling;
        continue;
      }
      const type=row.type,opt=opts[type],ms=row.cardMs||0;
      const el=createEventCard(c,row,!!row.manual,row.count||1,row.platePosition);
      if(row.sample)el.dataset.sample='';
      el.chatRevision=rev;
      if(previous){previous.replaceWith(el);if(previous===cursor)cursor=el.nextElementSibling}
      else this.list.insertBefore(el,cursor);
      const name=el.querySelector('.ev-user b');
      if(name?.textContent&&name.clientWidth&&name.scrollWidth>name.clientWidth){
        name.style.fontSize=Math.max(16,c.cardStyles[type].nameSize*name.clientWidth/(name.scrollWidth+1))+'em';
      }
      const motionKind=opt?.motion||'slide';
      if(!previous&&!minimal&&motionKind!=='none'){
        const transform=motionKind==='pop'?'scale(.82)':motionKind==='slide'?'translateX(-12%)':'none';
        el.animate([{transform,opacity:0},{transform:'none',opacity:1}],{duration:300,easing:'cubic-bezier(.18,.82,.25,1.16)'});
      }
      if(previous&&row.type==='gift'&&!minimal&&c.cardStyles.gift.showValue){
        el.querySelector('strong')?.animate([{transform:'scale(1.27)'},{transform:'none'}],{duration:270});
      }
      const left=ms?clamp(ms-(now-(row.ts||now)),0,ms):0;
      const bar=el.querySelector('.ev-progress'),seconds=el.querySelector('.ev-seconds');
      if(ms&&left>0){
        bar.animate([{transform:`scaleX(${left/ms})`},{transform:'scaleX(0)'}],{duration:left,fill:'forwards'});
        if(seconds)seconds.dataset.expires=now+left;
      }else{bar.hidden=true;if(seconds)seconds.hidden=true}
      if(!minimal){
        const caption=el.querySelector('.ev-caption'),span=caption.firstElementChild;
        const over=span.offsetWidth-caption.clientWidth;
        if(over>0)span.animate([{transform:'none'},{transform:`translateX(-${over}px)`}],
          {duration:ms?Math.max(350,left*.76):Math.max(3500,over*26),delay:ms?left*.1:750,iterations:ms?1:Infinity,direction:'alternate',fill:'both'});
      }
    }
  }
  tick(now){
    if(!this.node)return;
    let expired=false;
    for(const el of this.list.querySelectorAll('[data-expires]')){
      const left=+el.dataset.expires-now;
      if(left<=0)expired=true;
      const s=Math.max(0,Math.ceil(left/1000))+'s';
      if(el.textContent!==s)el.textContent=s;
    }
    if(this.manual.some(m=>now>=m.expires))expired=true;
    if(expired)this.draw(this.lastRows||[],now,false,[]);
  }
  destroy(){
    this.manual=[];this.node=null;this.list=null;this.ctx?.close().catch(()=>{});
  }
}
