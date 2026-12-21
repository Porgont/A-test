import {stageColor,cardBodyBold,textLines,instanceConfig,esc,clamp,chatProfile,chatEmotes,eventNames,cardFonts,skins,widgetBlur} from './core.mjs';
import {projectionCSS,alphaShadow,typeGlowCSS,glowAndShadow} from './shadows.mjs';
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
  message:{user:'微风邮局',text:'晚上好！今天唱哪首歌？'},
  gift:{user:'云层小岛',gift:'小花花',count:3,text:'送出 小花花 × 3'},
  guard:{user:'薄荷汽水',profile:{guard:3},text:'开通了舰长'},
  sc:{user:'春日来信',price:30,text:'今天的直播也很开心，期待下一次见面！'},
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
  if(settings.showMedals&&p.medal)badges.push(`<i class="dm-tag medal"><em>${esc(p.medal)}</em>${p.level?`<small>${p.level}</small>`:''}</i>`);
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
  const s=c.alertStyles[type],skin=skins[c.skin];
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
  if(!item){
    old?.remove();
    for(const key of ['url','size','position','insets','left','right'])el.style.removeProperty('--plate-'+key);
    return;
  }
  const paper=old||document.createElement('img');
  if(!old){
    paper.alt='';paper.draggable=false;paper.className='plate-paper';
    el.prepend(paper);
  }
  if(paper.getAttribute('src')!==src){
    paper.src=src;
    el.style.setProperty('--plate-url','url("'+src+'")');
  }
  paper.style.cssText=plateGeometry(item);
  const {w,h}=plateSize(item);
  el.style.setProperty('--plate-size',w*100+'% '+h*100+'%');
  el.style.setProperty('--plate-position','calc(50% + '+(540*item.x)+'em) calc(50% + '+(98*item.y)+'em)');
  el.style.setProperty('--plate-insets',(14+item.shift)+'em '+item.right+'em '+(14-item.shift)+'em '+item.left+'em');
  el.style.setProperty('--plate-left',item.left+'em');el.style.setProperty('--plate-right',item.right+'em');
}
export function styleEventCard(el,c){
  const type=el.dataset.event,rank=Number(el.dataset.rank);
  const s=c.alertStyles[type],p=cardPalette(c,type,rank);
  const bg=stageColor(p.fill,s.alpha);
  const tint=stageColor(p.tint,16,p.fill);
  const wash=stageColor(tint,s.alpha);
  const effect=c.cardEffects?.[type]||c.widgetFX?.alerts;
  // Mixed chat cards may inherit their effects from another alert layer.
  const sharedBlur=c.cardEffects?(effect?.blur??11):widgetBlur(c,'alerts');
  const blur=s.blur>=0?s.blur:sharedBlur;
  el.querySelector('[data-shadow-filter]')?.remove();
  el.style.filter=effect?.soften?'blur('+effect.soften*(c.cardUnit||1)+'px)':c.cardEffects?'none':'';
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
  if(drop)el.style.boxShadow=projectionCSS(drop,unit);
  const toggle=(selector,on)=>{const node=el.querySelector(selector);if(node)node.hidden=!on};
  const portraitOnly=type==='message'&&s.picture==='auto'&&!s.fallbackIcon;
  toggle('.ev-icon',s.picture!=='off'&&(!portraitOnly||!!el.querySelector('.ev-icon img')));
  toggle('.ev-icon .ico',!portraitOnly);toggle('.ev-icon img',s.picture==='auto');
  el.querySelector('.ev-icon').style.order=s.pictureSide==='right'?'1':'0';
  toggle('.ev-user',s.showName||!!el.querySelector('.ev-tags'));toggle('.ev-user b',s.showName);toggle('.ev-badge',s.showBadge);toggle('strong',s.showValue);
  toggle('.ev-seconds',s.showSeconds);toggle('.ev-progress',s.showProgress);
  const plate=plateAt(type==='message'?c.cardPlates:c.alertPlates,el.platePosition,el.plateSeed);
  paintPlate(el,plate,plate&&plateSource(plate.file,c.skin==='night'));
  if(plate&&drop)alphaShadow(el,drop,unit,el);
}
export function createEventCard(c,row,manual=false,count=row.count||1,position=platePosition(row,c,!!c.cardEffects)){
  const type=row.type,{profile:p={}}=chatProfile(row.profile),el=document.createElement('section');
  el.className=`event-card ev-${type}${type==='guard'?' rank-'+(p.guard||3):''}`;
  el.dataset.event=type;el.dataset.rank=p.guard||3;
  el.platePosition=position;el.plateSeed=row.plateSeed||0;
  if(row.id)el.dataset.id=row.id;
  const glyph={message:'chat',gift:'gift',guard:'crown',sc:'chat',follow:'heart'}[type];
  const identity=c.cardEffects?c.cardStyle:c.alertStyles[type];
  const face=p.face&&identity.picture==='auto'?pictureFor(p):'';
  const labels=authorBadges(c,p,identity);
  const badges=labels?`<span class="ev-tags">${labels}</span>`:'';
  const en=c.language==='en',who=identity.showName?row.user:'';
  const info=type==='gift'?(en?'Sent ':'送出 ')+row.gift:row.text;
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
function eventChime(owner,sound,volume,manual){
  if(sound==='off'||(!manual&&!owner.audio)||!volume||!globalThis.AudioContext)return;
  const now=performance.now();
  if(!manual&&now-owner.lastTone<550)return;
  owner.lastTone=now;
  try{
    const ctx=owner.ctx??=new AudioContext();
    if(ctx.state==='suspended')ctx.resume().catch(()=>{});
    const notes={light:[784],bell:[659,988],rise:[523,659,784,1046]}[sound];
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
    const stack=visible('alerts')&&root.querySelector('.event-stack');
    const shared=[c.language,c.scene,c.blocked,g.u];
    const rk=roll&&JSON.stringify([...shared,roll.clientWidth,roll.clientHeight,c.rollSpeed,c.rollSize,c.rollStroke,
      c.rollDensity,c.rollNames,c.rollColor,c.rollFaces,c.rollTitles,c.rollMedals,c.rollGifts]);
    const ak=stack&&JSON.stringify([...shared,c.alertOptions,Object.values(c.alertStyles).map(s=>[s.picture,s.showName,s.showTitles,s.showMedals])]);
    if(this.rk!==rk||!roll)this.clearRoll();
    if(this.ak!==ak||!stack)this.clearAlerts();
    this.rk=rk;this.ak=ak;this.c={...c,cardUnit:g.u,stageUnit:g.u};this.g=g;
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
    if(stack){
      this.cards??=document.createElement('div');this.cards.className='event-cards';stack.prepend(this.cards);
      const scale=Math.min(stack.clientWidth/540,stack.clientHeight/98);
      // Match the card's actual type scale, including height-limited layouts.
      this.c.cardUnit=scale||g.u;
      Object.assign(this.cards.style,{fontSize:scale+'px',gap:c.alertGap+'em',
        justifyContent:c.alertAnchor.startsWith('b')?'flex-end':'flex-start',
        alignItems:c.alertAnchor.endsWith('r')?'flex-end':'flex-start'});
      this.maxCards=clamp(Math.floor((stack.clientHeight/scale+c.alertGap)/(98+c.alertGap)),1,c.alertLimit);
      this.trim();
      for(const el of this.cards.children)styleEventCard(el,this.c);
    }
  }
  clearRoll(){
    this.track?.replaceChildren();this.track=null;this.ready=null;this.demoAt=0;this.trackSpan=0;
  }
  clearAlerts(){
    if(this.cards)for(const el of [...this.cards.children])dropCard(el);
    this.cards=null;this.nextTrial=0;this.trialIndex=0;
  }
  destroy(){
    this.clearRoll();this.clearAlerts();this.ctx?.close().catch(()=>{});
  }
  receive(rows,seed=false){
    // Expiring or filtering a row can make it disappear and return later.
    // Retain a bounded set across those changes, including snapshots.
    const clear=this.hadRows&&!rows.length;
    this.hadRows=rows.length>0;
    if(clear){
      if(this.cards)for(const el of [...this.cards.children])dropCard(el);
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
      if(interaction)this.alert(row);
      if(!interaction||this.c?.rollGifts)this.fly(row);
    }
  }
  sampleAlert(example){
    if(!this.cards)return;
    const items=[...this.cards.children];
    if(!example){
      for(const el of items)if(el.hasAttribute('data-sample'))dropCard(el);
      this.nextTrial=0;return;
    }
    if(items.some(e=>!e.hasAttribute('data-sample'))||performance.now()<this.nextTrial)return;
    const types=['gift','guard','sc','follow'].filter(type=>this.c.alertOptions[type].on);
    if(!types.length)return;
    const n=this.trialIndex||0,count=items.length?1:this.maxCards;
    for(let i=0;i<count;i++){
      const type=types[(n+i)%types.length];
      this.alert(trialEvent(type,3,this.c.language),false,true);
    }
    this.trialIndex=n+count;
    this.nextTrial=performance.now()+Math.min(3750,Math.min(...types.map(type=>this.c.alertOptions[type].seconds))*850);
  }
  idle(example,examples){
    this.sampleAlert(example);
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
  preview(type,rank=3){
    if(!this.cards||!Object.hasOwn(trialRows,type))return;
    this.alert(trialEvent(type,rank,this.c.language),true);
  }
  trim(){
    const cards=this.cards;
    while(cards.childElementCount>this.maxCards){
      const oldest=cards.querySelector(':scope > :not(.ev-sc)')||cards.lastElementChild;
      dropCard(oldest);
    }
  }
  alert(row,manual=false,sample=false){
    const {cards,c}=this,type=row.type;
    if(!cards||!c.alertOptions[type]?.on)return;
    if(!sample)for(const node of cards.querySelectorAll('[data-sample]'))dropCard(node);
    const opts=c.alertOptions[type],now=performance.now();
    const key=giftCombo(row,manual);
    const old=key&&Array.from(cards.children).find(node=>node.combo===key&&now-node.received<comboWindow);
    const count=(row.count||1)+(old?.count||0);
    if(old)dropCard(old);
    // A combo is still the original card even if its quantity is updated.
    const position=old?.platePosition??(sample||manual?this.previewStep=(this.previewStep??-1)+1:platePosition(row,c,false));
    const el=createEventCard(c,row,manual,count,position);
    if(sample)el.dataset.sample='';
    el.combo=key;el.count=count;el.received=now;
    if(type==='sc'){
      const last=cards.querySelector('.ev-sc');if(last)dropCard(last);
      cards.prepend(el);
    }else cards.append(el);
    this.trim();
    if(!cards.contains(el))return;
    const duration=opts.seconds*1000,kind=opts.motion;
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    if(!reduced&&kind!=='none'){
      const start=kind==='slide'?'translateX(-12%)':kind==='pop'?'scale(.82)':'none';
      el.animate([{transform:start,opacity:0},{transform:'none',opacity:1}],{duration:360,easing:'cubic-bezier(.18,.82,.25,1.16)'});
      el.animate([{opacity:1},{opacity:0}],{delay:duration-240,duration:240,fill:'forwards'});
    }
    if(old&&!reduced&&c.alertStyles.gift.showValue)el.querySelector('strong').animate([{transform:'scale(1.27)'},{transform:'none'}],{duration:270});
    el.querySelector('.ev-progress').animate([{transform:'scaleX(1)'},{transform:'scaleX(0)'}],{duration,fill:'forwards'});
    const caption=el.querySelector('.ev-caption'),span=caption.firstElementChild;
    const over=span.offsetWidth-caption.clientWidth;
    if(over>0)span.animate([{transform:'translateX(0)'},{transform:`translateX(-${over}px)`}],
      {delay:duration*.13,duration:duration*.74,fill:'both',easing:'linear'});
    const seconds=el.querySelector('.ev-seconds');
    const expire=()=>{
      const left=duration-(performance.now()-now);
      if(left<=0||!cards.contains(el)){dropCard(el);return}
      if(seconds)seconds.textContent=Math.ceil(left/1000)+'s';
      el.timer=setTimeout(expire,seconds?Math.min(left,1000):left);
    };
    expire();
    if(!sample)eventChime(this.soundOwner||this,opts.sound,c.alertVolume,manual);
  }
}
// Cards are a persistent view of chat history, separate from notification sounds,
// gift combo tracking and SC pinning. A style link only reads appearance.
export function messageStyle(c){
  const source=c.cardSource!=='alerts'&&c.layers?.[c.cardSource]?.kind==='alerts'?instanceConfig(c,c.cardSource):c;
  const alertStyles={message:c.cardStyle};
  // A linked alert supplies the visual design. Viewer information belongs to this chat layer.
  for(const key of Object.keys(eventNames))alertStyles[key]=c.cardInteractions==='alerts'?
    {...source.alertStyles[key],picture:c.cardStyle.picture,showName:c.cardStyle.showName}:c.cardStyle;
  const cardEffects={message:c.widgetFX?.cards||{}};
  for(const key of Object.keys(eventNames))cardEffects[key]=c.cardInteractions==='alerts'?source.widgetFX?.alerts||{}:cardEffects.message;
  const alertPlates=c.cardInteractions==='alerts'?source.alertPlates:c.cardPlates;
  return {...c,alertStyles,cardEffects,alertPlates,widgetFX:{...c.widgetFX,alerts:c.widgetFX?.cards}};
}
const includeEvent={gift:'cardGift',sc:'cardSc',guard:'cardGuard',follow:'cardFollow'};
export class CardFeed{
  mount(node,c,g){
    this.node=node;if(!node)return;
    this.list=document.createElement('div');this.list.className='event-cards';node.append(this.list);
    const scale=Math.min(node.clientWidth/540,node.clientHeight/98);
    this.c={...messageStyle(c),cardUnit:scale||g.u,stageUnit:g.u};
    Object.assign(this.list.style,{fontSize:scale+'px',gap:c.cardGap+'em',
      justifyContent:c.cardAnchor[0]==='b'?'flex-end':'flex-start',alignItems:c.cardAnchor[1]==='r'?'flex-end':'flex-start'});
    this.limit=clamp(Math.floor((node.clientHeight/scale+c.cardGap)/(98+c.cardGap)),1,c.cardLimit);
    this.key='';
  }
  draw(rows,now,example,examples){
    if(!this.node)return;
    const c=this.c,ms=c.cardDuration*1000;
    const items=rows.filter(r=>r.id&&(!ms||!r.ts||now-r.ts<ms)&&
      (!Object.hasOwn(eventNames,r.type)||(c.cardInteractions!=='off'&&c[includeEvent[r.type]]))).slice(-this.limit);
    if(example&&!items.length){
      const offset=Math.floor(now/4200);
      const kinds=Object.keys(eventNames).filter(type=>c.cardInteractions!=='off'&&c[includeEvent[type]]);
      for(let i=offset-this.limit+1;i<=offset;i++){
        const [user,text,,profile]=examples[i%examples.length];
        const event=kinds.length&&i%3===0?trialEvent(kinds[Math.floor(i/3)%kinds.length],3,c.language):null;
        const shared=c.cardInteractions!=='alerts'||!kinds.length;
        const slot=shared?i:event?Math.floor(i/3):i-Math.floor(i/3)-1;
        items.push({id:'sample-'+i,sample:true,platePosition:slot,ts:now,...(event||{user,text,profile})});
      }
    }
    let key='';
    for(const r of items)key+=r.id+':'+(r.revision||0)+'|';
    if(this.key===key)return;
    this.key=key;
    const current=new Map([...this.list.children].map(node=>[node.dataset.id,node]));
    const keep=new Set(items.map(r=>String(r.id)));
    for(const [id,node] of current)if(!keep.has(id))node.remove();
    const minimal=matchMedia('(prefers-reduced-motion: reduce)').matches;
    for(const row of items){
      const previous=current.get(String(row.id));
      if(previous&&previous.chatRevision===(row.revision||0))continue;
      const type=Object.hasOwn(eventNames,row.type)?row.type:'message';
      const el=createEventCard(c,{...row,type},false,row.count||1,row.platePosition);
      if(row.sample)el.dataset.sample='';
      el.chatRevision=row.revision||0;
      if(previous)previous.replaceWith(el);else this.list.append(el);
      const name=el.querySelector('.ev-user b');
      if(name?.clientWidth&&name.scrollWidth>name.clientWidth){
        name.style.fontSize=Math.max(16,c.alertStyles[type].nameSize*name.clientWidth/(name.scrollWidth+1))+'em';
      }
      if(!previous&&!minimal&&c.cardMotion!=='none'){
        const transform=c.cardMotion==='pop'?'scale(.88)':c.cardMotion==='slide'?'translateY(20%)':'none';
        el.animate([{transform,opacity:0},{transform:'none',opacity:1}],{duration:270,easing:'cubic-bezier(.2,.85,.27,1)'});
      }
      const left=ms?clamp(ms-(now-(row.ts||now)),0,ms):0;
      const bar=el.querySelector('.ev-progress'),seconds=el.querySelector('.ev-seconds');
      if(ms&&left>0){
        bar.animate([{transform:`scaleX(${left/ms})`},{transform:'scaleX(0)'}],{duration:left,fill:'forwards'});
        if(seconds)seconds.dataset.expires=now+left;
      }else{bar.hidden=true;if(seconds)seconds.hidden=true}
      const caption=el.querySelector('.ev-caption'),span=caption.firstElementChild;
      const over=span.offsetWidth-caption.clientWidth;
      if(!minimal&&over>0)span.animate([{transform:'none'},{transform:`translateX(-${over}px)`}],
        {duration:ms?Math.max(350,left*.76):Math.max(3500,over*26),delay:ms?left*.1:750,iterations:ms?1:Infinity,direction:'alternate',fill:'both'});
    }
  }
  tick(now){
    if(!this.node)return;
    for(const el of this.list.querySelectorAll('[data-expires]')){
      const s=Math.max(0,Math.ceil((+el.dataset.expires-now)/1000))+'s';
      if(el.textContent!==s)el.textContent=s;
    }
  }
}
