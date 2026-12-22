// Scene data shared by the editor, server, viewer and self-contained exports.
// This module deliberately has no DOM, service or microphone dependencies.
export const extraTypes={
  video:{label:'视频',icon:'film',hint:'MP4 或 WebM，支持静音循环与透明视频',limits:[8,8,.001,1000],size:[640,360]},
  gif:{label:'GIF 动图',icon:'gif',hint:'保留透明通道，可逐层控制动画',limits:[4,4,.001,1000],size:[360,320]},
  border:{label:'装饰边框',icon:'frame',hint:'透明中心，支持流光、渐变和呼吸',limits:[28,28,.02,50],size:[660,390]},
  ranking:{label:'互动排行榜',icon:'podium',hint:'按本场弹幕条数或礼物件数排名',limits:[160,96,.25,4],size:[436,430]},
  vinyl:{label:'旋转唱片',icon:'disc',hint:'跟随歌曲封面与播放状态',limits:[50,50,1,1],size:[356,356]},
  spectrum:{label:'音频频谱',icon:'voice',hint:'柱状、波形或环形，连接麦克风或共享声音',limits:[48,26,.1,50],size:[660,172]},
  pomodoro:{label:'番茄钟',icon:'tomato',hint:'专注、短休和长休自动循环',limits:[110,80,.45,4],size:[414,238]},
  sticker:{label:'互动徽章',icon:'stars',hint:'一键三连、关注、点赞、投币、收藏等装饰标志',limits:[80,44,.25,8],size:[340,86]},
  board:{label:'公告板',icon:'logbook',hint:'展示多行直播公告，支持自定义上传背景图',limits:[180,110,.25,5],size:[420,260]}
};
export const isClip=kind=>kind==='video'||kind==='gif';
export const isPictureLayer=kind=>kind==='image'||isClip(kind);
export const videoId=/^[a-f0-9]{32}\.(?:mp4|webm)$/;
export const fileId=/^[a-f0-9]{32}\.(?:png|jpg|gif|webp|mp4|webm)$/;
export const maxVideoBytes=96*1024*1024;
export const boardArts=[
  {id:'ice',name:'冰蓝微光'},
  {id:'night',name:'午夜星河'},
  {id:'sakura',name:'樱落暖纸'},
  {id:'mint',name:'薄荷晴空'}
];
export const extraLookFields={
  video:['opacity','fit','radius'],gif:['opacity','fit','radius'],
  border:['tone','accent','thickness','radius','glow','style','speed','opacity'],
  spectrum:['tone','accent','shape','bars','opacity','mirror','glow'],
  vinyl:['tone','accent','arm','labelSize','opacity','glow'],
  ranking:['tone','accent','ink','opacity','radius','bars','showFace','showHeader','showRank','showUnit','squareFace','podium'],
  pomodoro:['tone','accent','restColor','ink','opacity','radius','showDaily','progress','showRound'],
  sticker:['tone','accent','ink','opacity','radius','glow','frame','motion','speed','showText'],
  board:['tone','accent','ink','opacity','radius','builtin','fit','bgAlpha','scrim','showHeader','showIcon']
};
const bounded=(value,fallback,lo,hi)=>Number.isFinite(value)?Math.min(hi,Math.max(lo,value)):fallback;
const shortText=(value,max)=>typeof value==='string'?[...value.replace(/[\x00-\x1F\x7F]+/g,' ')].slice(0,max).join(''):'';
export function cleanExtra(kind,v={},look=false){
  const num=(k,d,l,h)=>Math.round(bounded(v[k],d,l,h));
  const color=(k,d)=>typeof v[k]==='string'&&/^#[a-f0-9]{6}$/i.test(v[k])?v[k]:d;
  const bool=(k,d)=>typeof v[k]==='boolean'?v[k]:d;
  const pick=(k,items)=>items.includes(v[k])?v[k]:items[0];
  const stamp=k=>num(k,0,0,9999999999999);
  const tone=color('tone','#397cff'),accent=color('accent','#79e2ff');
  const radius=num('radius',0,0,120),glow=num('glow',8,0,56),opacity=num('opacity',100,0,100);
  const card={kind,tone:color('tone','#eff7ff'),ink:color('ink','#17345e'),accent:color('accent','#2565ea'),
    opacity:num('opacity',90,0,100),radius:num('radius',15,0,120)};
  if(isClip(kind)){
    if(!look&&(typeof v.file!=='string'||!(kind==='gif'?/^[a-f0-9]{32}\.gif$/:videoId).test(v.file)))return;
    return {kind,file:v.file,aspect:bounded(v.aspect,1,1/48000000,48000000),lock:bool('lock',true),
      fit:pick('fit',['contain','cover','fill']),radius,opacity,loop:bool('loop',true),
      speed:num('speed',100,25,300),playing:bool('playing',true),epoch:stamp('epoch'),offset:stamp('offset'),
      ...(kind==='video'?{volume:num('volume',0,0,100)}:{})};
  }
  if(kind==='border')return {kind,tone,accent,glow,radius,opacity,style:pick('style',['flow','gradient','breathe','solid']),
    thickness:num('thickness',6,1,80),speed:num('speed',6,1,30)};
  if(kind==='spectrum')return {kind,tone,accent,opacity,glow,shape:pick('shape',['bars','wave','ring']),
    bars:num('bars',40,8,64),gain:num('gain',115,20,300),mirror:bool('mirror',true)};
  if(kind==='vinyl')return {kind,tone,accent,opacity,glow,arm:bool('arm',true),labelSize:num('labelSize',55,20,96),
    speed:num('speed',12,3,60),always:bool('always',false)};
  if(kind==='ranking')return {...card,metric:pick('metric',['chat','gift']),limit:num('limit',5,1,10),
    bars:bool('bars',true),showFace:bool('showFace',true),
    showHeader:bool('showHeader',true),heading:shortText(v.heading,24),subtitle:shortText(v.subtitle,16),
    emptyText:shortText(v.emptyText,40),showRank:bool('showRank',true),showUnit:bool('showUnit',true),
    squareFace:bool('squareFace',false),podium:bool('podium',true)};
  if(kind==='pomodoro')return {...card,restColor:color('restColor','#15988c'),showDaily:bool('showDaily',true),progress:bool('progress',true),
    showRound:bool('showRound',true),focusLabel:shortText(v.focusLabel,16),restLabel:shortText(v.restLabel,16),longLabel:shortText(v.longLabel,16),
    focus:num('focus',25,1,180),rest:num('rest',5,1,90),longRest:num('longRest',15,1,120),
    every:num('every',4,2,12),started:stamp('started'),elapsed:stamp('elapsed'),
    savedDay:stamp('savedDay'),earned:num('earned',0,0,86400000)};
  if(kind==='sticker')return {kind,
    preset:pick('preset',['triple','follow','like','coin','fav','charge','guard','share','welcome']),
    frame:pick('frame',['pill','card','bare']),
    tone:color('tone','#eff7ff'),accent:color('accent','#fb7299'),ink:color('ink','#17345e'),
    opacity:num('opacity',92,0,100),radius:num('radius',46,0,120),glow:num('glow',0,0,56),
    showText:bool('showText',true),label:shortText(v.label,20),
    motion:pick('motion',['wave','pulse','float','none']),speed:num('speed',4,1,12)};
  if(kind==='board')return {...card,
    file:typeof v.file==='string'&&/^[a-f0-9]{32}\.(?:png|jpg|gif|webp)$/.test(v.file)?v.file:'',
    builtin:pick('builtin',['','ice','night','sakura','mint']),
    fit:pick('fit',['cover','contain','fill']),
    bgAlpha:num('bgAlpha',100,0,100),
    scrim:num('scrim',20,0,85),
    showHeader:bool('showHeader',true),
    showIcon:bool('showIcon',true),
    heading:shortText(v.heading,32),
    content:typeof v.content==='string'?v.content.replace(/[\x00-\x08\x0B-\x1F\x7F]/g,'').slice(0,600):'欢迎来到直播间！\n· 记得一键三连和关注哦\n· 点歌请在弹幕发送歌名',
    align:pick('align',['left','center','right']),
    fontSize:num('fontSize',22,12,56)};
}

// Derive time from the shared server clock so a throttled tab never drops
// seconds. Skipping a session advances the phase, not the daily focus sum.
function tomatoPlan(v){
  const focus=v.focus*60000,short=v.rest*60000,long=v.longRest*60000;
  const pair=focus+short,cycle=(v.every-1)*pair+focus+long;
  return {focus,short,long,pair,cycle};
}
function focusUntil(plan,every,t){
  const {cycle,pair,focus}=plan;
  const remainder=t%cycle,completed=Math.min(every-1,Math.floor(remainder/pair));
  return (Math.floor(t/cycle)*every+completed)*focus+Math.min(focus,remainder-completed*pair);
}
export function tomatoAt(v,now){
  const plan=tomatoPlan(v);
  const {focus,short,long,pair,cycle}=plan;
  const day=new Date(now).setHours(0,0,0,0);
  const delta=v.started?Math.max(0,now-v.started):0;
  const t=v.elapsed+delta,phase=t%cycle,index=Math.min(v.every-1,Math.floor(phase/pair));
  const step=phase-index*pair,work=step<focus,last=index===v.every-1;
  const duration=work?focus:last?long:short,passed=work?step:step-focus;
  const todayStart=Math.max(v.elapsed,t-(now-day));
  const earned=(v.savedDay===day?v.earned:0)+focusUntil(plan,v.every,t)-focusUntil(plan,v.every,todayStart);
  return {day,earned,t,index,work,label:work?'专注':last?'长休息':'短休息',passed,duration,remaining:duration-passed};
}
export function changeTomato(v,op,now,options={}){
  const p=tomatoAt(v,now);
  const state={savedDay:p.day,earned:p.earned,elapsed:p.t,started:v.started?now:0};
  if(op==='toggle')state.started=v.started?0:now;
  if(op==='skip')state.elapsed+=p.remaining;
  if(op==='reset'){state.elapsed=0;state.started=0}
  if(op==='schedule'){
    const next=cleanExtra('pomodoro',{...v,...options});
    const plan=tomatoPlan(next);
    state.elapsed=Math.min(p.index,next.every-1)*plan.pair+(p.work?0:plan.focus);
    return {...next,...state};
  }
  return state;
}

export function clipMs(v,now){
  return v.offset+(v.playing&&v.epoch?Math.max(0,now-v.epoch)*v.speed/100:0);
}
export function changeClip(v,op,now,value){
  const offset=Math.round(clipMs(v,now));
  if(op==='restart')return {playing:true,epoch:now,offset:0};
  if(op==='toggle')return {playing:!v.playing,epoch:now,offset};
  if(op==='speed')return {speed:value,epoch:now,offset};
  return {};
}

const safeFace=v=>{
  const s=typeof v==='string'&&v.length<=512?v.trim().split(/[?#]/,1)[0]:'';
  const m=s.match(/^(?:https?:)?\/\/(i[012]\.hdslb\.com\/bfs\/face\/[a-zA-Z0-9_-]{1,160}\.(?:jpe?g|png|webp|gif|avif)(?:@[A-Za-z0-9_.!-]{1,100})?)$/i);
  return m&&!/\/noface\./i.test(s)?'https://'+m[1]:'';
};
// Aggregate only fresh accepted events. No chat text, identifiers or individual
// donation amounts are retained in the standings.
export class InteractionBoard{
  constructor(){this.reset()}
  reset(){this.counts=new Map();this.seen=new Set()}
  add(rows){
    let changed=false;
    for(const row of rows){
      if(!['chat','gift','sc'].includes(row.type)||row.history||!row.id)continue;
      const user=String(row.user||'').trim().slice(0,48);
      if(!user||/[*＊]{2,}|^(?:匿名|匿名用户|神秘人|游客|神秘用户)$/.test(user))continue;
      const face=row.anonymous?'':safeFace(row.profile?.face);
      if(this.seen.has(row.id)){
        const existing=this.counts.get(user);
        if(existing&&face&&existing.face!==face){existing.face=face;changed=true}
        continue;
      }
      this.seen.add(row.id);
      if(this.seen.size>2048)this.seen.delete(this.seen.values().next().value);
      let record=this.counts.get(user);
      if(!record){
        if(this.counts.size>=20000)continue;
        record={user,chat:0,gift:0};this.counts.set(user,record);
      }
      if(face&&record.face!==face)record.face=face;
      if(row.type==='gift')record.gift+=Math.round(bounded(row.count,1,1,1000000));
      else record.chat++;
      changed=true;
    }
    return changed;
  }
  filter(blocked){
    for(const user of this.counts.keys())if(blocked({user,text:''}))this.counts.delete(user);
  }
  snapshot(){
    const values=[...this.counts.values()],top=metric=>values.filter(v=>v[metric]>0)
      .sort((a,b)=>b[metric]-a[metric]).slice(0,10).map(v=>v.face?{user:v.user,value:v[metric],face:v.face}:{user:v.user,value:v[metric]});
    return {chat:top('chat'),gift:top('gift')};
  }
}
