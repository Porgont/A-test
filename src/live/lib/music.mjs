import {Playback} from '../public/playback.mjs';
import {spawn} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {createInterface} from 'node:readline';
import {clamp, cleanTrack, safeText, validCover, progress, providers} from '../public/core.mjs';

const CACHE = new Map();
const limit = (s='')=>safeText(s,120);
const isId=(source,id)=> source==='qq'?/^[a-z0-9]{3,32}$/i.test(String(id)):source==='netease'&&/^\d{1,16}$/.test(String(id));
const clean=s=>limit(s).toLowerCase().normalize('NFKC').replace(/[\s\p{P}\p{S}]/gu,'');
function decode(s) {
  return String(s||'').replace(/&#(x[a-f0-9]+|\d+);/gi,(_,v)=>{
    const n=Number.parseInt(v.replace(/^x/i,''),/^x/i.test(v)?16:10);
    return n>=0 && n<=1114111?String.fromCodePoint(n):'';
  }).replaceAll('&quot;','"').replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&apos;',"'").replaceAll('&amp;','&');
}
async function json(endpoint, params, provider, options={}) {
  const url = endpoint+'?'+new URLSearchParams(params);
  const cached=CACHE.get(url);
  if(!options.fresh&&cached&&cached.until>Date.now())return cached.data;
  const timeout=AbortSignal.timeout(7500);
  const signal=options.signal?AbortSignal.any([options.signal,timeout]):timeout;
  const response=await fetch(url,{headers:{'User-Agent':'HoshiLive/1.0 (local overlay)',Referer:provider==='qq'?'https://y.qq.com/':'https://music.163.com/'},
    redirect:'error',signal});
  if(!response.ok)throw new Error('音乐服务不可用 ('+response.status+')');
  const body=await response.text();
  if(body.length>1500000)throw new Error('音乐接口数据过大');
  let data;
  try{data=JSON.parse(body)}catch{throw new Error('音乐平台暂时没有返回歌曲数据')}
  if(![0,200].includes(data.code))throw new Error('音乐接口暂不可用，请稍后重试 ('+data.code+')');
  if(CACHE.size>80)CACHE.delete(CACHE.keys().next().value);
  CACHE.set(url,{data,until:Date.now()+1800000});
  return data;
}

export async function search(source, query, options) {
  const q=safeText(query,96).trim();
  if(!q||!['netease','qq'].includes(source))throw new Error('请选择音乐平台并输入歌名');
  if(source==='qq'){
    const res=await json('https://c.y.qq.com/soso/fcgi-bin/client_search_cp',{format:'json',p:1,n:8,w:q},source,options);
    return (res.data?.song?.list||[]).slice(0,8).map(row=>({
      id:row.songmid,source,title:limit(decode(row.songname)),artist:limit(row.singer.map(a=>decode(a.name)).join(' / ')),
      duration:Number(row.interval)||0,album:limit(decode(row.albumname)),
      cover:row.albummid?'https://y.gtimg.cn/music/photo_new/T002R300x300M000'+row.albummid+'.jpg':''
    })).filter(t=>isId(source,t.id));
  }
  const res=await json('https://music.163.com/api/search/get/web',{type:1,offset:0,limit:8,s:q},source,options);
  return (res.result?.songs||[]).slice(0,8).map(row=>({
    id:String(row.id),source,title:limit(row.name),artist:limit(row.artists.map(a=>a.name).join(' / ')),
    duration:Math.round(row.duration/1000),album:limit(row.album?.name),cover:''
  })).filter(t=>isId(source,t.id));
}

export async function enrich(song, options){
  const {source,id}=song;
  if(!isId(source,id))throw new Error('歌曲编号不正确');
  let lyrics='',cover=song.cover||'';
  if(source==='qq'){
    const res=await json('https://c.y.qq.com/lyric/fcgi-bin/fcg_query_lyric_new.fcg',{format:'json',nobase64:1,songmid:id},source,options);
    if(res.retcode===0)lyrics=decode(res.lyric);
  }else{
    const [lrc,detail]=await Promise.allSettled([
      json('https://music.163.com/api/song/lyric',{id,lv:1,kv:1,tv:-1},source,options),
      json('https://music.163.com/api/song/detail/',{id,ids:'['+id+']'},source,options)
    ]);
    lyrics=lrc.value?.lrc?.lyric||'';
    const pic=detail.value?.songs?.[0]?.album?.picUrl?.replace(/^http:/,'https:');
    if(validCover(pic))cover=pic+'?param=300y300';
  }
  return {lyrics:safeText(lyrics,60000),cover:validCover(cover)?cover:''};
}
const compatibleLength=(a,b)=>!a||!b||Math.abs(a-b)<12;
export function matchTrack(list,t){
  const title=clean(t.title),firstArtist=clean(t.artist.split(/[,，、/&;；]/)[0]);
  return list.filter(s=>clean(s.title)===title&&(!firstArtist||clean(s.artist).includes(firstArtist))&&
    compatibleLength(t.duration,s.duration)).sort((a,b)=>t.duration?
      Math.abs(t.duration-a.duration)-Math.abs(t.duration-b.duration):0)[0];
}
async function autoLookup(t,options,coverReady) {
  const firstArtist=t.artist.split(/[,，、/&;；]/)[0].trim();
  const queries=new Set([[t.title,firstArtist].filter(Boolean).join(' '),t.title]);
  for(const q of queries){
    const best=matchTrack(await search(t.source,q,options),t);
    if(!best)continue;
    if(validCover(best.cover))coverReady(best.cover,best.duration);
    return {...await enrich(best,options),duration:best.duration};
  }
  return null;
}

// Windows can expose only a title, a complete timestamp or an unchanging zero.
// A fresh timeline stamp is authoritative. Between samples use a monotonic anchor on the server.
export function clockSample(row,prev,now=Date.now()){
  const active=!!row.playing, rate=clamp(+row.rate||1,.1,4);
  const duration=(row.duration>0&&row.duration<=86400?row.duration:prev?.duration)||0;
  const hasTime=row.kind==='smtc'&&row.updated>0&&row.updated<=now+10000&&row.position>=0&&
    (row.position>0||row.duration>0)&&(!duration||row.position<=duration+2);
  const running=active&&prev?.playing!==false;
  const elapsed=active?Math.max(0,(now-row.updated)/1000)*rate:0;
  let observed=hasTime?row.position+elapsed:0;
  let position=prev?progress(prev,now):0;
  let timing=hasTime?'smtc':'timer';
  const changed=!prev||prev.sampleTime!==row.updated||prev.samplePos!==row.position||prev.playing!==active;
  if(hasTime&&(!duration||observed<=duration+2)){
    if(!prev||(changed&&(Math.abs(position-observed)>.75||prev.playing!==active)))position=observed;
    // Some clients refresh the timestamp but leave the playback position fixed.
    if(prev&&row.position===prev.samplePos&&running&&prev.sampleTime!==row.updated&&prev.playing){
      position=progress(prev,now);timing='timer';
    }
  }else if(hasTime){timing='timer'}
  return {playing:active,rate,stamp:now,position:clamp(position,0,duration||86400),duration,timing,
    sampleTime:row.updated,samplePos:row.position};
}

// A Windows session without a timeline may return the epoch of FILETIME, a
// negative seek position or an unbounded end time. Send timer mode in that case.
export function desktopSample(row){
  const valid=n=>Number.isFinite(n)&&n>=0&&n<=86400;
  const timeline=row.kind==='smtc'&&Number.isSafeInteger(row.updated)&&row.updated>0&&valid(row.position);
  return {...row,updated:timeline?row.updated:0,position:timeline?row.position:0,
    duration:valid(row.duration)?row.duration:0,rate:row.rate>0&&row.rate<=4?row.rate:1};
}

export class Music extends Playback {
  constructor(emit,{resolve=autoLookup,delays=[220,1400,3200,6500]}={}){
    super(emit);this.proc=null;
    this.resolve=resolve;this.delays=delays;
  }
  cancelMatch(){
    this.serial++;
    clearTimeout(this.retryTimer);
    this.request?.abort();this.request=null;
  }
  control(action,value){
    if(action==='lyrics'&&this.track){
      this.customLyrics=true;
      this.cancelMatch();
    }
    super.control(action,value);
  }
  // A track's title, artist and SMTC timeline can arrive on separate polls.
  // Never bind a pending request to mutable playback state or to the next track.
  startMatch(t,corrected=false){
    this.cancelMatch();
    if(!this.lookup||this.customLyrics)return;
    const epoch=this.serial,controller=this.request=new AbortController();
    const current=()=>this.serial===epoch&&this.track===t&&this.lookup&&!controller.signal.aborted;
    const publishCover=(cover,duration)=>{
      if(!current()||!validCover(cover))return;
      this.matchedDuration=duration||0;
      if(t.cover!==cover){t.cover=cover;this.update()}
    };
    const run=async attempt=>{
      if(!current())return;
      const query={source:t.source,title:t.title,artist:t.artist,duration:t.duration};
      let result,failed=false;
      try{
        result=await this.resolve(query,{fresh:corrected||attempt>0,signal:controller.signal},publishCover);
      }catch{failed=true}
      if(!current())return;
      if(result){
        if(result.lyrics||result.cover)this.matchedDuration=result.duration||0;
        if(result.cover)t.cover=result.cover;
        if(result.lyrics)t.lyrics=result.lyrics;
        if(!t.duration&&result.duration)t.duration=result.duration;
      }
      if(t.lyrics&&t.cover){this.update('已匹配歌词和封面');return}
      if(attempt+1<this.delays.length){
        this.update(t.lyrics?'已匹配歌词，正在补充封面…':t.cover?'已匹配封面，正在补充歌词…':'正在自动重试匹配…');
        this.retryTimer=setTimeout(()=>run(attempt+1),this.delays[attempt+1]);
        this.retryTimer.unref();
      }else{
        this.update(t.lyrics?'已匹配歌词，暂无封面':failed?'在线匹配暂不可用，可导入 LRC':'未匹配到歌词，可导入 LRC');
      }
    };
    this.retryTimer=setTimeout(()=>run(0),this.delays[0]);
    this.retryTimer.unref();
  }
  stop(){
    this.cancelMatch();
    const proc=this.proc;this.proc=null;
    clearInterval(this.monitor);
    if(proc)proc.kill();
  }
  desktop(mode,lookup,onSample){
    if(process.platform!=='win32')throw new Error('此功能需要在播放音乐的 Windows 电脑上运行服务');
    if(!['netease','qq','both'].includes(mode))throw new Error('请选择音乐客户端');
    this.stop();this.mode=mode;this.track=null;this.lookup=!!lookup;
    this.update('正在连接 Windows 媒体会话…');
    const script=readFileSync(new URL('../tools/player.ps1',import.meta.url),'utf8');
    const proc=this.proc=spawn('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{
      windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,HOSHI_SAMPLE:'0'}
    });
    let last=Date.now(),misses=0,lastSource='';
    this.monitor=setInterval(()=>{if(last<Date.now()-24000)proc.kill()},5000);
    const failed=()=>{
      if(this.proc!==proc)return;
      this.clear();this.update('未能读取 Windows 媒体会话，可使用手动计时');
    };
    proc.on('error',failed);proc.on('exit',failed);
    proc.stderr.resume();
    createInterface({input:proc.stdout}).on('line',line=>{
      if(this.proc!==proc)return;
      let data;try{data=JSON.parse(line)}catch{return}
      last=Date.now();
      const list=(data.rows||[]).filter(r=>['netease','qq'].includes(r.source)&&(mode==='both'||r.source===mode)&&r.title?.trim());
      const row=list.find(r=>r.playing&&r.source===lastSource)||list.find(r=>r.playing)||list.find(r=>r.source===lastSource)||list[0];
      if(!row){
        if(onSample){
          if(++misses===4)onSample(null);
          return;
        }
        if(this.track&&++misses<4)return;
        const msg=data.status==='ok'?'等待'+(mode==='both'?'网易云音乐或 QQ 音乐':providers[mode])+'播放，需开启系统媒体控制':'系统未提供媒体信息，可切换手动计时';
        if(this.track||this.status!==msg){this.cancelMatch();this.track=null;this.update(msg)}
        return;
      }
      misses=0;lastSource=row.source;
      const sample=desktopSample(row);
      if(onSample)onSample(sample);else this.accept(sample);
    });
  }
  accept(row,now=Date.now()){
    const prev=this.track,title=limit(row.title).trim().slice(0,100),artist=limit(row.artist).trim().slice(0,100);
    const changed=!prev||prev.title!==title||prev.artist!==artist||prev.source!==row.source;
    // Do not carry the last song's elapsed time across a metadata-only update.
    if(changed)this.staleStamp=prev&&prev.source===row.source&&prev.sampleTime===row.updated&&
      row.position===prev.samplePos&&row.position>0?row.updated:0;
    if(this.staleStamp&&this.staleStamp===row.updated&&row.position>0)
      row={...row,position:0,duration:0,updated:0};
    else this.staleStamp=0;
    const sample=clockSample(row,changed?null:prev,now);
    if(changed){
      const t=this.track={...cleanTrack({title,artist,source:row.source}),...sample};
      this.customLyrics=false;this.corrections=0;this.matchedDuration=0;
      this.update(this.lookup?'正在匹配封面和歌词…':'已连接客户端');
      this.startMatch(t);
    }else{
      const corrected=sample.duration>0&&(!prev.duration||Math.abs(prev.duration-sample.duration)>=2);
      const needsSync=sample.playing!==prev.playing||sample.duration!==prev.duration||sample.timing!==prev.timing||
        sample.rate!==prev.rate||Math.abs(progress(prev,now)-sample.position)>.65;
      Object.assign(prev,sample);
      // A title can have multiple releases. A successful early result can still
      // belong to the wrong one if Windows initially sent the previous clock.
      const rematch=this.lookup&&!this.customLyrics;
      const incompatible=!compatibleLength(this.matchedDuration,sample.duration);
      if(rematch&&incompatible){
        prev.cover='';prev.lyrics='';this.matchedDuration=0;
        if(this.corrections>=3){
          this.cancelMatch();this.update('播放器时长不稳定，可手动搜歌或导入 LRC');return;
        }
      }
      if((corrected||incompatible)&&rematch&&(!prev.cover||!prev.lyrics)&&this.corrections<3){
        this.corrections++;
        this.update('正在按新时长匹配…');
        this.startMatch(prev,true);
      }else if(needsSync)this.update();
    }
  }
}
