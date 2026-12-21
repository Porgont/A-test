import {tomatoAt,clipMs,isClip,extraTypes} from './widgets.mjs';
import {stageColor,esc,fmt,isPlayingTrack} from './core.mjs';
import {icon,userFace} from './icons.mjs';

const stickerIcons={
  like:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10v10H4a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1h3Zm3 10h6.6a2 2 0 0 0 1.95-1.56l1.2-5.4A2 2 0 0 0 17.8 10.6H14l.62-3.4a1.9 1.9 0 0 0-3.5-1.3L7 10v10h3Z" fill="currentColor"/></svg>',
  coin:'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.2" fill="none" stroke="currentColor" stroke-width="2.1"/><path d="M8.6 8.8h6.8M12 8.8v6.9M9.1 12.2h5.8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  fav:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3.2 2.65 5.38 5.93.86-4.29 4.18 1.01 5.9L12 16.73l-5.3 2.79 1.01-5.9-4.29-4.18 5.93-.86L12 3.2Z" fill="currentColor"/></svg>',
  follow:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.2s-7.2-4.6-8.9-8.8C1.9 8.4 3.8 5 7.4 5c1.9 0 3.5 1 4.6 2.5C13.1 6 14.7 5 16.6 5c3.6 0 5.5 3.4 4.3 6.4-1.7 4.2-8.9 8.8-8.9 8.8Z" fill="currentColor"/><path d="M12 9.4v4.8M9.6 11.8h4.8" stroke="#fff" stroke-width="1.9" stroke-linecap="round"/></svg>',
  guard:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 17.5 2.4 7.8l5.1 3.9L12 5.5l4.5 6.2 5.1-3.9-1.1 9.7H3.5Zm1.2 2.3h14.6" fill="currentColor" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg>',
  charge:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.5 2.5 5.2 13.1h5.6L9.7 21.5l9.1-11.2h-5.8l.5-7.8Z" fill="currentColor"/></svg>',
  share:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 5.2 20.6 11 14 16.8v-3.5c-4.7 0-7.8 1.2-10.1 4.4.8-4.7 3.7-8.1 10.1-8.9V5.2Z" fill="currentColor"/></svg>',
  welcome:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.1 6.2L20.3 11l-6.2 2.1L12 19.3l-2.1-6.2L3.7 11l6.2-1.8L12 3Z" fill="currentColor"/></svg>'
};
const stickerLabels={
  triple:['一键三连','Triple!'],follow:['+ 关注','Follow'],like:['点赞','Like'],coin:['投币','Coin'],
  fav:['收藏','Fav'],charge:['充电','Boost'],guard:['上舰','Join'],share:['分享','Share'],welcome:['欢迎光临','Welcome']
};
export function extraMarkup(v){
  if(v.kind==='board'){
    return `<div class="board-stage">${v.file||v.builtin?`<img class="board-bg" alt="" draggable="false"><i class="board-scrim"></i>`:''}${v.showHeader!==false?`<header class="board-head">${v.showIcon!==false?icon('logbook',24):''}<b></b></header>`:''}<div class="board-body"></div></div>`;
  }
  if(v.kind==='sticker'){
    const keys=v.preset==='triple'?['like','coin','fav']:[v.preset];
    const icons=keys.map((k,i)=>`<i class="stk-ico" style="--i:${i}">${stickerIcons[k]||stickerIcons.welcome}</i>`).join('');
    return `<div class="sticker-stage sticker-frame-${v.frame} sticker-motion-${v.motion}"><span class="sticker-icons">${icons}</span>${v.showText?'<b></b>':''}</div>`;
  }
  if(v.kind==='border')return `<div class="frame-light frame-${v.style}"></div><i class="frame-hit top"></i><i class="frame-hit bottom"></i><i class="frame-hit left"></i><i class="frame-hit right"></i>`;
  if(v.kind==='spectrum')return '<canvas aria-hidden="true"></canvas>';
  if(v.kind==='vinyl')return `<div class="disc-plate"><div class="disc-label">${icon('note',42)}<img hidden alt=""></div></div>${v.arm?'<i class="disc-arm"></i>':''}`;
  if(v.kind==='pomodoro')return `<div class="focus-stage">
    <div class="focus-line">${icon('tomato',24)}<b></b>${v.showRound!==false?'<span></span>':''}</div>
    <strong></strong>${v.progress?'<div class="focus-track"><i></i></div>':''}
    ${v.showDaily?'<div class="focus-day"></div>':''}</div>`;
  if(v.kind==='ranking')return `<div class="rank-stage${v.podium!==false?' has-podium':''}${v.squareFace?' has-square-face':''}">${v.showHeader!==false?`<header>${icon('podium',24)}
    <b>${esc(v.heading?.trim()||(v.metric==='chat'?'弹幕榜':'礼物榜'))}</b><span></span></header>`:''}<div class="rank-list"></div></div>`;
  return '';
}
export function styleExtra(el,v,g,r,style={}){
  const s=el.style,u=g.u;
  const prop=(name,value)=>s.setProperty('--ex-'+name,String(value));
  prop('tone',v.tone);prop('accent',v.accent);
  if(v.tone)prop('edge-shade',stageColor(v.tone,76));
  if(v.accent)prop('track-fill',stageColor(v.accent,19));
  prop('glow',(v.glow||0)*u+'px');prop('dur',(v.speed||1)+'s');
  if(v.kind==='ranking'||v.kind==='pomodoro'){
    s.background=stageColor(v.tone,v.opacity);
    s.color=v.ink;
    // Fit the entire row stack or timer to its box, even at the largest
    // font and spacing. Keep the original 366-unit layout at default settings.
    const rank=v.kind==='ranking',size=style.fontSize||(rank?20:65),gap=style.rowGap??8;
    const lh=style.lineHeight||(rank?1.2:1.34),ls=style.letterSpacing??(rank?0:-size*.02);
    const row=Math.max(50,Math.ceil(size*lh)+10);
    const h=rank?(v.showHeader!==false?80:36)+v.limit*(row+gap+1):205-(v.showDaily?0:28)-(v.progress?0:13)+Math.max(0,size*lh-87.1);
    const width=Math.max(366,rank?72+size*8+Math.max(0,ls)*6:44+size*4.5+Math.max(0,ls)*8);
    const unit=Math.min(r.w/width,r.h/h);
    s.fontSize=unit+'px';
    prop('type',size+'em');prop('tracking',ls*unit+'px');
    if(rank){prop('row',row+'em');prop('gap',gap+'em')}
  }else if(v.kind==='board'){
    s.background=stageColor(v.tone,v.opacity);
    s.color=v.ink;
    const unit=Math.min(r.w/380,r.h/220);
    s.fontSize=Math.max(.5*u,unit)+'px';
    prop('ink',v.ink);
    prop('type',(style.fontSize||v.fontSize||22)+'em');
    prop('lh',style.lineHeight||1.55);
    prop('ls',((style.letterSpacing??0)*unit)+'px');
    prop('align',style.align||v.align||'left');
  }else if(v.kind==='sticker'){
    s.background=v.frame==='bare'?'transparent':stageColor(v.tone,v.opacity);
    s.color=v.ink;
    s.borderRadius=v.frame==='pill'?'999px':(v.radius*u)+'px';
    const unit=Math.min(r.w/(v.showText?(v.preset==='triple'?260:180):(v.preset==='triple'?175:82)),r.h/72);
    s.fontSize=unit+'px';
    prop('glow',(v.glow||0)*u+'px');
    prop('dur',(v.speed||4)+'s');
  }else s.opacity=String(v.opacity/100);
  if(v.kind==='vinyl')prop('label',v.labelSize+'%');
  if(v.kind==='border'){
    prop('line',Math.min(r.w/2,r.h/2,v.thickness*u)+'px');
    prop('diag',Math.ceil(Math.hypot(r.w,r.h))+'px');
  }
  if(v.kind!=='sticker'&&Number.isFinite(v.radius))s.borderRadius=v.radius*u+'px';
  if(isClip(v.kind))prop('fit',v.fit);
  if(v.kind==='spectrum'){
    // Bound the backing store even for a full-screen 4K layer.
    const canvas=el.querySelector('canvas'),scale=Math.min(1,1280/r.w,720/r.h);
    canvas.width=Math.max(1,Math.round(r.w*scale));canvas.height=Math.max(1,Math.round(r.h*scale));
  }
}

function drawFocus(el,v,now,en){
  const p=tomatoAt(v,now),accent=p.work?v.accent:v.restColor;
  const custom=p.work?v.focusLabel:p.label==='长休息'?v.longLabel:v.restLabel;
  const label=custom?.trim()||(en?(p.work?'Focus':p.label==='长休息'?'Long break':'Short break'):p.label);
  const key=[label,v.showRound!==false?1:0,p.index,Math.ceil(p.remaining/1000),Math.floor(p.earned/60000)].join();
  if(el._focusKey===key)return;
  el._focusKey=key;
  el.style.setProperty('--ex-accent',accent);
  el.querySelector('b').textContent=label+(v.started?'':v.elapsed?(en?' · Paused':' · 已暂停'):(en?' · Ready':' · 待开始'));
  const round=el.querySelector('.focus-line span');
  if(round)round.textContent=en?`Round ${p.index+1} / ${v.every}`:`第 ${p.index+1} / ${v.every} 轮`;
  el.querySelector('strong').textContent=fmt(Math.ceil(p.remaining/1000));
  if(v.progress)el.querySelector('.focus-track i').style.transform=`scaleX(${p.passed/p.duration})`;
  if(v.showDaily)el.querySelector('.focus-day').textContent=en?`Today  ${Math.floor(p.earned/60000)} min`:`今日专注  ${Math.floor(p.earned/60000)} 分钟`;
}
function drawRanking(el,v,stage){
  const real=stage.state.ranking?.[v.metric]||[],chat=v.metric==='chat';
  const sample=!real.length&&stage.example&&['idle','demo'].includes(stage.state.bili?.mode);
  const en=stage.c?.language==='en';
  const rows=sample?(en?['Spring Letter','Mint Soda','Cloud Island','Blueberry','Rain']:['春日来信','薄荷汽水','云层小岛','蓝莓气泡','时雨']).map((user,i)=>({user,value:[76,54,39,27,12][i]})):real;
  const top=rows.slice(0,v.limit);
  const showHeader=v.showHeader!==false,showRank=v.showRank!==false,showUnit=v.showUnit!==false,podium=v.podium!==false;
  const key=[chat?1:0,sample?1:0,en?1:0,v.bars?1:0,v.showFace?1:0,showHeader?1:0,v.heading||'',v.subtitle||'',v.emptyText||'',showRank?1:0,showUnit?1:0,v.squareFace?1:0,podium?1:0,...top.map(r=>r.user+':'+r.value+':'+(r.face||''))].join('|');
  if(el._rankKey===key)return;
  el._rankKey=key;
  const box=el.querySelector('.rank-stage');
  if(box){box.classList.toggle('has-podium',podium);box.classList.toggle('has-square-face',!!v.squareFace)}
  const headB=el.querySelector('header b'),headSpan=el.querySelector('header span');
  if(headB)headB.textContent=v.heading?.trim()||(en?(chat?'Top chatters':'Top gifters'):(chat?'弹幕榜':'礼物榜'));
  if(headSpan)headSpan.textContent=v.subtitle?.trim()||(en?(sample?'Demo':'This session'):sample?'示例':'本场');
  const empty=v.emptyText?.trim()||(en?`Waiting for the first ${chat?'message':'gift'}`:`等待本场第一${chat?'条弹幕':'份礼物'}`);
  const list=el.querySelector('.rank-list');
  list.innerHTML=top.map(({user,value,face},i)=>{
    const avatar=!v.showFace?'':face?`<span class="rank-face${v.squareFace?' square':''}"><img alt="" referrerpolicy="no-referrer" decoding="async" src="${esc(face)}"></span>`:sample?userFace(i):'';
    return `<div class="rank-item">
    ${v.bars?`<i style="width:${Math.round(100*value/Math.max(1,top[0].value))}%"></i>`:''}
    ${showRank?`<em>${String(i+1).padStart(2,'0')}</em>`:''}${avatar}<b>${esc(user)}</b>
    <strong>${Number(value)}${showUnit?`<small> ${en?(chat?'msgs':'gifts'):chat?'条':'件'}</small>`:''}</strong></div>`;
  }).join('')||`<div class="rank-empty">${esc(empty)}</div>`;
  for(const img of list.querySelectorAll('.rank-face img')){
    img.onerror=()=>img.parentElement?.remove();
    if(img.complete&&!img.naturalWidth)img.onerror();
  }
}
function drawDisc(el,v,stage,url){
  const t=stage.state.music?.track,slot=stage.c.imageSlots?.cover;
  const src=(!stage.c.pinCover&&t?.cover)||(slot&&url('/media/'+slot))||'';
  const img=el.querySelector('img');
  if(src&&img.getAttribute('src')!==src){
    img.hidden=true;img.onload=()=>img.hidden=false;img.onerror=()=>img.hidden=true;img.src=src;
  }else if(!src){img.removeAttribute('src');img.hidden=true}
  spinDisc(el,v,stage,stage.now());
}
function spinDisc(el,v,stage,now){
  const t=stage.state.music?.track;
  const active=t?isPlayingTrack(t,now):stage.example;
  el.classList.toggle('spinning',!!(v.always||active));
}

// Keep a single decoded GIF frame in memory. The first pass indexes timings,
// subsequent seeks (including pause, resume or joining mid-loop) use that index.
class AnimatedLayer{
  constructor(url){
    this.url=url;this.node=document.createElement('canvas');this.abort=new AbortController();
    this.ends=[];this.index=-1;this.at=0;
    this.open().catch(()=>this.native());
  }
  async open(){
    if(!globalThis.ImageDecoder||!await ImageDecoder.isTypeSupported('image/gif'))return this.native();
    let data;
    if(this.url.startsWith('data:image/gif;base64,')){
      const raw=atob(this.url.slice(this.url.indexOf(',')+1));
      data=new Uint8Array(raw.length);
      for(let i=0;i<raw.length;i++)data[i]=raw.charCodeAt(i);
    }else{
      const response=await fetch(this.url,{signal:this.abort.signal});
      if(!response.ok)throw Error('GIF 读取失败');
      data=await response.arrayBuffer();
    }
    if(this.closed)return;
    const decoder=this.decoder=new ImageDecoder({data,type:'image/gif',preferAnimation:true});
    await decoder.tracks.ready;
    this.count=decoder.tracks.selectedTrack?.frameCount||1;
    this.seek(this.at);
  }
  native(){
    if(this.closed)return;
    this.decoder?.close();this.decoder=null;
    const image=new Image();image.alt='';image.src=this.url;
    this.node.replaceWith(image);this.node=image;this.fallback=true;
    image.dataset.nativeGif='';
  }
  seek(at){
    this.at=at;
    if(this.closed||!this.decoder||!this.count||this.pending)return;
    const ends=this.ends,len=ends.length,complete=len===this.count;
    if(complete&&this.v?.loop)at=at%ends[len-1];
    let idx=-1;
    const cur=this.index;
    if(cur>=0&&cur<len&&ends[cur]>at&&(cur===0||ends[cur-1]<=at))idx=cur;
    else if(cur+1>=0&&cur+1<len&&ends[cur+1]>at&&ends[cur]<=at)idx=cur+1;
    else{
      let lo=0,hi=len;
      while(lo<hi){const mid=(lo+hi)>>1;if(ends[mid]<=at)lo=mid+1;else hi=mid}
      idx=lo<len?lo:complete?this.count-1:len;
    }
    if(idx===this.index)return;
    this.pending=true;
    this.decoder.decode({frameIndex:idx}).then(({image})=>{
      try{
        if(this.closed)return;
        const c=this.node;
        if(c.width!==image.displayWidth||c.height!==image.displayHeight){
          c.width=image.displayWidth;c.height=image.displayHeight;
        }
        const ctx=c.getContext('2d');
        ctx.clearRect(0,0,c.width,c.height);ctx.drawImage(image,0,0);
        if(this.ends.length===idx)this.ends.push((this.ends[idx-1]||0)+Math.max(16,(image.duration||100000)/1000));
        this.index=idx;
      }finally{image.close()}
    }).catch(()=>this.native()).finally(()=>{this.pending=false});
  }
  close(){this.closed=true;this.abort.abort();this.decoder?.close();this.node.remove()}
}
class MotionLayer{
  constructor(url,audio){
    this.url=url;this.audio=audio;
    const node=this.node=document.createElement('video');
    node.playsInline=true;node.preload='auto';node.muted=true;node.src=url;
    node.onloadedmetadata=()=>this.sync(this.at||0);
    node.onerror=()=>{node.dataset.failed=''};
  }
  sync(at){
    const n=this.node,v=this.v;
    this.at=at;
    if(!v||!n.duration)return;
    const time=at/1000,ended=!v.loop&&time>=n.duration;
    const expected=v.loop?time%n.duration:Math.min(time,Math.max(0,n.duration-.025));
    n.loop=v.loop;n.muted=!this.audio||!v.volume;n.volume=v.volume/100;
    if(n.playbackRate!==v.speed/100)n.playbackRate=v.speed/100;
    if(!n.seeking&&Math.abs(n.currentTime-expected)>(n.paused ? .03 : .38))n.currentTime=expected;
    if(!v.playing||ended){n.pause();return}
    if(n.paused&&!this.pending){
      this.pending=true;
      n.play().catch(()=>{if(!this.closed)n.dataset.blocked=''}).finally(()=>{this.pending=false});
    }
  }
  close(){
    this.closed=true;
    this.node.onloadedmetadata=null;this.node.onerror=null;this.node.pause();
    this.node.removeAttribute('src');this.node.load();this.node.remove();
  }
}

export function paintSpectrum(entry,bands,demo,stamp){
  const {v,el}=entry;
  const canvas=entry.canvas||(entry.canvas=el.querySelector('canvas'));
  const ctx=entry.ctx||(entry.ctx=canvas.getContext('2d'));
  const w=canvas.width,h=canvas.height,n=v.bars,ring=v.shape==='ring',wave=v.shape==='wave';
  if(!entry.level||entry.level.length!==n)entry.level=new Float32Array(n);
  const level=entry.level;
  let peak=0;
  for(let i=0;i<n;i++){
    const j=Math.round(i*63/(n-1));
    const mock=.12+.29*(1+Math.sin(i*.49+stamp*.003))*(.58+.42*Math.sin(i*.13-stamp*.007));
    const a=Math.min(1,(bands?(bands[j]||0)/255:demo?mock:0)*v.gain/100);
    level[i]=Math.max(a,level[i]*.83);peak=Math.max(peak,level[i]);
  }
  if(peak<.002&&entry.silent)return false;
  entry.silent=peak<.002;
  ctx.clearRect(0,0,w,h);
  const gradKey=w+':'+h+':'+(ring?1:0)+':'+v.tone+':'+v.accent;
  if(entry.gradKey!==gradKey){
    const color=ctx.createLinearGradient(0,0,w,ring?h:0);
    color.addColorStop(0,v.tone);color.addColorStop(1,v.accent);
    entry.grad=color;entry.gradKey=gradKey;
  }
  const color=entry.grad;
  ctx.fillStyle=color;ctx.strokeStyle=color;ctx.lineCap='round';
  ctx.shadowColor=v.tone;ctx.shadowBlur=v.glow;
  const step=w/n,unit=Math.min(w,h),bar=Math.max(1,step*.57);
  if(ring){
    ctx.lineWidth=Math.max(1,unit*1.18/n);ctx.beginPath();
    for(let i=0;i<n;i++){
      const angle=i*Math.PI*2/n-Math.PI/2,x=Math.cos(angle),y=Math.sin(angle);
      const inner=unit*(.27-(v.mirror ? .08*level[i] : 0)),outer=unit*(.282+.135*level[i]);
      ctx.moveTo(w/2+x*inner,h/2+y*inner);ctx.lineTo(w/2+x*outer,h/2+y*outer);
    }
    ctx.stroke();
  }else if(wave){
    ctx.lineWidth=Math.max(2,Math.min(h*.035,9));
    for(const side of v.mirror?[1,-1]:[1]){
      ctx.beginPath();ctx.moveTo(0,h*.5);
      for(let i=0;i<n;i++){
        const y=h*(.5-side*level[i]*.45*(v.mirror?1:i%2?1:-1));
        ctx.quadraticCurveTo(i*step,y,(i+.5)*step,y);
      }
      ctx.lineTo(w,h*.5);ctx.stroke();
    }
  }else{
    ctx.beginPath();ctx.lineWidth=Math.min(bar,h*.12);
    for(let i=0;i<n;i++){
      const size=level[i]*(h-ctx.lineWidth)*.94,x=(i+.5)*step;
      const base=v.mirror?(h+size)/2:h-ctx.lineWidth*.6;
      ctx.moveTo(x,base);ctx.lineTo(x,base-size-.01);
    }
    ctx.stroke();
  }
  return !entry.silent;
}

export class ExtraPlayback{
  constructor(stage,url,audio){
    this.stage=stage;this.url=url;this.audio=audio;this.items=[];
    this.next=()=>this.frame();
  }
  mount(){
    const stage=this.stage,old=new Map(this.items.map(e=>[e.id,e]));
    this.items=[];
    for(const [id,v] of Object.entries(stage.c.layers||{})){
      if(!Object.hasOwn(extraTypes,v.kind)||!stage.visible(id))continue;
      const el=stage.get(`[data-widget="${id}"]`);
      if(!el)continue;
      const entry={id,el,v};
      if(isClip(v.kind)){
        const url=this.url('/media/'+v.file),prev=old.get(id)?.clip;
        if(prev?.url===url){entry.clip=prev;old.delete(id)}
        else entry.clip=v.kind==='gif'?new AnimatedLayer(url):new MotionLayer(url,this.audio);
        entry.clip.v=v;
        el.append(entry.clip.node);
      }
      this.items.push(entry);
    }
    for(const e of old.values())e.clip?.close();
    this.receive('snapshot');this.tick();
    this.pause();this.wake();
  }
  needsFrame(){
    if(this.stage.suspended||this.stage.hidden)return false;
    const stamp=performance.now();
    return this.items.some(e=>
      (e.v.kind==='gif'&&e.v.playing)||
      (e.v.kind==='spectrum'&&(this.stage.example||stamp<this.until||!e.silent))
    );
  }
  wake(){
    if(this.frameId||!this.needsFrame())return;
    this.frameId=requestAnimationFrame(this.next);
  }
  pause(){
    if(this.frameId){cancelAnimationFrame(this.frameId);this.frameId=0}
  }
  receive(type,value){
    if(type==='spectrum'){
      this.bands=value?.length?value:null;this.until=performance.now()+900;
      this.wake();return;
    }
    for(const {v,el} of this.items){
      if(v.kind==='ranking'&&['snapshot','ranking','bili'].includes(type))drawRanking(el,v,this.stage);
      if(v.kind==='vinyl'&&['snapshot','music'].includes(type))drawDisc(el,v,this.stage,this.url);
      if(v.kind==='sticker'){
        const b=el.querySelector('b');
        if(b){
          const en=this.stage.c?.language==='en';
          b.textContent=v.label?.trim()||stickerLabels[v.preset]?.[en?1:0]||'';
        }
      }
      if(v.kind==='board'){
        const en=this.stage.c?.language==='en';
        const headB=el.querySelector('.board-head b');
        if(headB)headB.textContent=v.heading?.trim()||(en?'Notice':'直播公告');
        const body=el.querySelector('.board-body');
        if(body)body.textContent=v.content||'';
        const bg=el.querySelector('.board-bg');
        const src=v.file?this.url('/media/'+v.file):v.builtin?(globalThis.__puguaResources?.['/art/board-'+v.builtin+'.png']||'./art/board-'+v.builtin+'.png'):'';
        if(bg&&src){
          if(bg.getAttribute('src')!==src)bg.src=src;
          bg.style.objectFit=v.fit||'cover';
          bg.style.opacity=String((v.bgAlpha??100)/100);
        }
        const scrim=el.querySelector('.board-scrim');
        if(scrim)scrim.style.background=v.scrim?stageColor(v.tone,v.scrim):'none';
      }
    }
  }
  frame(){
    this.frameId=0;
    if(this.stage.suspended||this.stage.hidden)return;
    const stamp=performance.now(),now=this.stage.now();
    const bands=stamp<this.until?this.bands:null,paint=!this.last||stamp-this.last>=32;
    for(const e of this.items){
      if(e.v.kind==='gif')e.clip.seek(clipMs(e.v,now));
      if(e.v.kind==='spectrum'&&paint)paintSpectrum(e,bands,this.stage.example,stamp);
    }
    if(paint)this.last=stamp;
    if(this.needsFrame())this.frameId=requestAnimationFrame(this.next);
  }
  tick(){
    const now=this.stage.now();
    for(const {el,v,clip} of this.items){
      if(v.kind==='pomodoro')drawFocus(el,v,now,this.stage.c?.language==='en');
      if(v.kind==='video')clip.sync(clipMs(v,now));
      if(v.kind==='vinyl')spinDisc(el,v,this.stage,now);
    }
  }
  destroy(){
    this.pause();
    for(const e of this.items)e.clip?.close();
    this.items=[];
  }
}
