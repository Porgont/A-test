import {esc,clamp,chatProfile,eventNames,cardFonts,skins,widgetBlur} from './core.mjs';
import {icon} from './icons.mjs';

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
  gift:{user:'云层小岛',gift:'小花花',count:3,text:'送出 小花花 × 3'},
  guard:{user:'薄荷汽水',profile:{guard:3},text:'开通了舰长'},
  sc:{user:'春日来信',price:30,text:'今天的直播也很开心，期待下一次见面！'},
  follow:{user:'小鱼干',text:'关注了直播间'}
};
function pictureFor(p){
  return `<img alt="" referrerpolicy="no-referrer" decoding="async" src="${esc(p.face)}">`;
}
export function trialEvent(type,rank=3){
  const data={type,...trialRows[type]};
  if(type==='guard'){
    data.profile={guard:rank};data.text='开通了'+['','总督','提督','舰长'][rank];
  }
  return data;
}
export function cardPalette(c,type,rank=3){
  const s=c.alertStyles[type],skin=skins[c.skin];
  const tint=(type==='guard'&&s['rank'+rank])||s.tint||
    {gift:'#186ace',guard:['','#b67108','#8247d0','#1472d3'][rank],sc:'#c74567',follow:'#d45184'}[type];
  const highlight=c.skin==='night'&&!s.fill?'color-mix(in srgb,'+tint+',white 58%)':tint;
  return {tint,fill:s.fill||skin.paper,edge:s.edge||'#ffffff',nameInk:s.nameInk||skin.ink,
    textInk:s.textInk||(type==='guard'?highlight:skin.ink),valueInk:s.valueInk||highlight};
}
export function styleEventCard(el,c){
  const type=el.dataset.event,rank=Number(el.dataset.rank);
  const s=c.alertStyles[type],p=cardPalette(c,type,rank);
  const bg=`color-mix(in srgb,${p.fill} ${s.alpha}%,transparent)`;
  const tint=`color-mix(in srgb,${p.tint} 16%,${p.fill})`;
  const wash=`color-mix(in srgb,${tint} ${s.alpha}%,transparent)`;
  const blur=s.blur>=0?s.blur:widgetBlur(c,'alerts');
  const family=s.font==='local'&&s.fontName?`"${s.fontName}",${cardFonts.system[1]}`:cardFonts[s.font][1];
  const mark=el.querySelector('strong')?.textContent||'';
  const valueSize=Math.min(s.valueSize,Math.floor(260/Math.max(1,mark.length)));
  const vars={
    '--tint':p.tint,'--ev-name':p.nameInk,'--ev-text':p.textInk,'--ev-value':p.valueInk,
    '--ev-icon':s.iconSize+'em','--ev-shape':s.square?'20%':'50%','--ev-bar':s.progressSize+'em',
    '--ev-shade':s.textShadow?`0 .07em ${s.textShadow/24}em ${s.shadowInk}`:'none',
    '--ev-outline':s.outline?`${s.outline/24}em ${s.outlineInk}`:'0 transparent',
    '--ev-ornament':s.ornament&&s.alpha>0?'block':'none','--ev-rank':String(s.weight),
    '--ev-fs':s.nameSize+'em','--ev-size':s.textSize+'em','--ev-count':valueSize+'em'
  };
  for(const [key,value] of Object.entries(vars))el.style.setProperty(key,value);
  Object.assign(el.style,{fontFamily:family,borderRadius:s.radius+'em',border:s.border+'em solid '+p.edge,
    background:s.washed?`linear-gradient(113deg,${wash},${bg} 64%,${wash})`:bg,
    backdropFilter:blur?'blur('+blur+'em)':'none',webkitBackdropFilter:blur?'blur('+blur+'em)':'none',
    boxShadow:s.shadow?`0 ${s.shadow/3}em ${s.shadow}em ${s.shadowInk}33`:'none'});
  const toggle=(selector,on)=>{const node=el.querySelector(selector);if(node)node.hidden=!on};
  toggle('.ev-icon',s.picture!=='off');toggle('.ev-icon img',s.picture==='auto');
  el.querySelector('.ev-icon').style.order=s.pictureSide==='right'?'1':'0';
  toggle('.ev-user',s.showName);toggle('.ev-badge',s.showBadge);toggle('strong',s.showValue);
  toggle('.ev-seconds',s.showSeconds);toggle('.ev-progress',s.showProgress);
}
export function createEventCard(c,row,manual=false,count=row.count||1){
  const type=row.type,{profile:p={}}=chatProfile(row.profile),el=document.createElement('section');
  el.className=`event-card ev-${type}${type==='guard'?' rank-'+(p.guard||3):''}`;
  el.dataset.event=type;el.dataset.rank=p.guard||3;
  if(row.id)el.dataset.id=row.id;
  const glyph={gift:'gift',guard:'crown',sc:'chat',follow:'heart'}[type];
  const face=c.showUser&&c.showFaces&&p.face&&c.alertStyles[type].picture==='auto'?pictureFor(p):'';
  const who=c.showUser?row.user:'观众';
  const info=type==='gift'?'送出 '+row.gift:row.text;
  const mark=type==='gift'?'× '+count:type==='sc'&&row.price?'¥'+row.price:'';
  el.innerHTML=`<div class="ev-icon">${icon(glyph)}${face}</div>
    <div class="ev-body"><div class="ev-user"><b>${esc(who)}</b>${manual?'<small>预览</small>':''}${type==='sc'?'<small class="ev-badge">醒目留言</small>':''}</div>
    <div class="ev-caption"><span>${esc(info)}</span></div></div>
    ${mark?`<strong>${esc(mark)}</strong>`:''}${type==='sc'?'<i class="ev-seconds"></i>':''}
    <div class="ev-progress"></div>`;
  const img=el.querySelector('img');if(img)img.onerror=()=>img.remove();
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
export class LiveEffects {
  constructor(audio=false){
    this.audio=audio;this.ids=new Set();this.lastTone=-Infinity;this.demoAt=0;this.demoIndex=0;
  }
  mount(root,c,g,visible){
    const roll=visible('rolling')&&root.querySelector('.roll-region');
    const stack=visible('alerts')&&root.querySelector('.event-stack');
    const shared=[c.scene,c.blocked,c.showUser,c.showFaces,c.showMedals,c.showTitles,g.u];
    const rk=roll&&JSON.stringify([...shared,roll.clientWidth,roll.clientHeight,c.rollSpeed,c.rollSize,c.rollStroke,
      c.rollDensity,c.rollNames,c.rollColor,c.rollFaces,c.rollMedals,c.rollGifts]);
    const ak=stack&&JSON.stringify([...shared,c.alertOptions]);
    if(this.rk!==rk||!roll)this.clearRoll();
    if(this.ak!==ak||!stack)this.clearAlerts();
    this.rk=rk;this.ak=ak;this.c=c;this.g=g;
    if(roll){
      this.track??=document.createElement('div');this.track.className='roll-track';roll.prepend(this.track);
      const font=Math.min(g.u*c.rollSize,roll.clientHeight/1.34);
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
      Object.assign(this.cards.style,{fontSize:scale+'px',gap:c.alertGap+'em',
        justifyContent:c.alertAnchor.startsWith('b')?'flex-end':'flex-start',
        alignItems:c.alertAnchor.endsWith('r')?'flex-end':'flex-start'});
      this.maxCards=clamp(Math.floor((stack.clientHeight/scale+c.alertGap)/(98+c.alertGap)),1,c.alertLimit);
      this.trim();
      for(const el of this.cards.children)styleEventCard(el,c);
    }
  }
  clearRoll(){
    this.track?.replaceChildren();this.track=null;this.ready=null;this.demoAt=0;
  }
  clearAlerts(){
    if(this.cards)for(const el of [...this.cards.children])dropCard(el);
    this.cards=null;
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
      if(!row.id||this.ids.has(row.id))continue;
      this.ids.add(row.id);
      if(this.ids.size>256)this.ids.delete(this.ids.values().next().value);
      if(seed||row.history)continue;
      const interaction=Object.hasOwn(eventNames,row.type);
      if(interaction)this.alert(row);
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
    if(sample)el.dataset.sample='';
    if(row.id)el.dataset.id=row.id;
    const {profile:p={}}=chatProfile(row.profile);
    const face=c.showUser&&c.showFaces&&c.rollFaces&&p.face?pictureFor(p):'';
    const badge=c.showUser&&c.showMedals&&c.rollMedals&&p.medal?`<i>${esc(p.medal)}${p.level?' '+p.level:''}</i>`:'';
    const name=c.showUser&&c.rollNames?`<b>${esc(row.user)} · </b>`:'';
    if(c.rollColor&&/^#[a-f0-9]{6}$/i.test(row.color))el.style.color=row.color;
    el.innerHTML=face+badge+name+`<span>${esc(row.text)}</span>`;
    const img=el.querySelector('img');if(img)img.onerror=()=>img.remove();
    track.append(el);
    const width=el.offsetWidth,span=track.clientWidth,velocity=c.rollSpeed*g.u;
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
    this.alert(trialEvent(type,rank),true);
  }
  trim(){
    const cards=this.cards;
    while(cards.childElementCount>this.maxCards){
      const oldest=cards.querySelector(':scope > :not(.ev-sc)')||cards.lastElementChild;
      dropCard(oldest);
    }
  }
  alert(row,manual=false){
    const {cards,c}=this,type=row.type;
    if(!cards||!c.alertOptions[type]?.on)return;
    const opts=c.alertOptions[type],now=performance.now();
    const {profile:p={}}=chatProfile(row.profile);
    const key=type==='gift'&&!/[*＊]|^观众$|匿名|神秘人/.test(row.user)?
      JSON.stringify([row.user,p.face,row.gift,manual]):null;
    const old=key&&Array.from(cards.children).find(node=>node.combo===key&&now-node.received<3500);
    const count=(row.count||1)+(old?.count||0);
    if(old)dropCard(old);
    const el=createEventCard(c,row,manual,count);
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
    eventChime(this.soundOwner||this,opts.sound,c.alertVolume,manual);
  }
}
