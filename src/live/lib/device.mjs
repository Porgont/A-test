// One owner, one paired workstation. The service persists only the credential digest.
import {createHash,randomBytes,timingSafeEqual,randomUUID} from 'node:crypto';
import {safeText,progress,chatProfile,chatEmotes} from '../public/core.mjs';
import {roomNumber} from './bili.mjs';
const digest=value=>createHash('sha256').update(value).digest('hex');
const secret=()=>randomBytes(32).toString('base64url');
const equal=(x,y)=>typeof x==='string'&&typeof y==='string'&&x.length===y.length&&
  Buffer.byteLength(x)===Buffer.byteLength(y)&&timingSafeEqual(Buffer.from(x),Buffer.from(y));
const fail=(message,status=400)=>Object.assign(Error(message),{status});
const validMode=mode=>['both','qq','netease'].includes(mode);
const grant=(body,cap={music:true,relay:true})=>{
  const permissions={music:body.music===true&&cap.music,relay:body.relay===true&&cap.relay};
  if(!permissions.music&&!permissions.relay)throw fail('请在两端选择至少一项相同的授权。');
  return permissions;
};
// Only the two opted-in sources pass. Never copy through a session object, cookie or raw DOM.
export function song(row){
  if(!row||!['qq','netease'].includes(row.source)||!['title','smtc'].includes(row.kind)||
    typeof row.playing!=='boolean'||typeof row.title!=='string'||!row.title.trim())throw fail('音乐来源或曲目信息无效');
  const bounded=(key,max,fallback=0)=>{
    const n=row[key]??fallback;
    if(!Number.isFinite(n)||n<0||n>max)throw fail('播放时间或速率超出范围');
    return n;
  };
  const source=row.source,kind=row.kind;
  const rate=bounded('rate',4,1)||1;
  return {source,kind,title:safeText(row.title,120).trim(),artist:safeText(row.artist,120).trim(),
    playing:row.playing,position:bounded('position',86400),duration:bounded('duration',86400),rate,
    updated:kind==='smtc'?bounded('updated',Number.MAX_SAFE_INTEGER):0};
}
export function chatBatch(body){
  const room=roomNumber(body.room);
  if(!Array.isArray(body.messages)||body.messages.length>32)throw fail('转发消息格式无效');
  const messages=body.messages.map(item=>{
    const text=safeText(item?.text,220).trim(),user=safeText(item?.user,48).trim();
    if(!text)throw fail('消息内容为空');
    const key=safeText(item.key,100).trim();
    const color=typeof item.color==='string'&&/^#[a-f\d]{6}$/i.test(item.color)?item.color.toLowerCase():
      Number.isInteger(item.color)&&item.color>=0&&item.color<=0xffffff?'#'+item.color.toString(16).padStart(6,'0'):'';
    return {user,text,key:key&&key!=='0'?key:randomUUID(),...(item.anonymous===true?{anonymous:true}:chatProfile(item.profile)),...chatEmotes(item.emotes,text),...(color?{color}:{}),...(item.initial===true?{initial:true}:{})};
  });
  return {room,messages};
}
export class DeviceHub {
  constructor({keys,save,notify,music,bili,now=Date.now}){
    Object.assign(this,{keys,save,notify,music,bili,now});
    this.online=false;this.last=0;this.generation=secret();this.pending=null;
  }
  summary(){
    const d=this.keys.device;
    if(!d)return {paired:false,online:false};
    return {paired:true,name:d.name,permissions:d.permissions,online:this.online,last:this.last};
  }
  issue(body){
    if(this.keys.device)throw fail('请先解除已配对的直播电脑');
    const permissions=grant(body);
    const code=randomBytes(8).toString('hex').toUpperCase();
    const until=this.now()+5*60000;
    this.pending={hash:digest(code),until,permissions};
    return {code,until,permissions};
  }
  claim(body){
    const p=this.pending,code=String(body.code||'').replace(/[\s-]/g,'').toUpperCase();
    if(!p||this.now()>=p.until||this.keys.device||!equal(p.hash,digest(code)))throw fail('配对码无效或已过期',401);
    const permissions=grant(body,p.permissions);
    const token=secret(),name=safeText(body.name,40).trim()||'直播电脑';
    this.keys.device={hash:digest(token),permissions,name};
    try{this.save()}catch(e){delete this.keys.device;throw e}
    this.pending=null;this.notify(this.summary());
    return {token,permissions,name};
  }
  authorize(bearer){
    const token=/^Bearer ([A-Za-z0-9_-]{43})$/.exec(bearer||'')?.[1];
    if(!token||!equal(this.keys.device?.hash,digest(token)))throw fail('设备授权已失效，请重新配对',401);
  }
  require(scope){
    if(!this.keys.device?.permissions[scope])throw fail('尚未授权这项功能，请先配对直播电脑',403);
  }
  clear(){
    this.pending=null;this.offline();this.generation=secret();
    if(this.keys.device){
      const old=this.keys.device;delete this.keys.device;
      try{this.save()}catch(e){this.keys.device=old;throw e}
    }
    if(this.bili.info.mode==='relay')void this.bili.stop();
    if(this.music.mode!=='manual')this.music.clear();
    this.last=0;this.notify(this.summary());
  }
  expire(){if(this.online&&this.now()-this.last>22000)this.offline()}
  offline(){
    if(!this.online)return;
    this.online=false;
    if(this.music.mode!=='manual'){
      this.music.cancelMatch();
      const t=this.music.track;
      if(t){t.position=progress(t,this.now());t.playing=false;t.stamp=this.now()}
      this.music.update('直播电脑已离线，正在等待重连');
    }
    if(this.bili.info.mode==='relay')this.bili.change({state:'waiting',note:'直播电脑已离线，等待重连'});
    this.notify(this.summary());
  }
  follow(mode,lookup){
    this.require('music');
    if(!validMode(mode))throw fail('请选择音乐客户端');
    const m=this.music;
    m.stop();m.track=null;m.mode=mode;m.lookup=!!lookup;
    this.generation=secret();
    m.update(this.online?'等待直播电脑上报播放状态':'已开启识别，等待直播电脑连接');
  }
  signal(){
    const scopes=this.keys.device.permissions;
    const relay=scopes.relay&&this.bili.info.mode==='relay';
    return {now:this.now(),music:scopes.music&&validMode(this.music.mode)?this.music.mode:'',
      generation:this.generation,relay,room:relay?this.bili.info.room:''};
  }
  receive(action,body,auth){
    this.authorize(auth);
    const now=this.now(),d=this.signal();
    if(action==='stop'){this.offline();return {ok:true}}
    if(action==='music'){
      this.require('music');
      if(!d.music||body.generation!==d.generation)throw fail('识别状态已切换',409);
      const m=this.music;
      if(body.row===null){
        m.track=null;m.cancelMatch();m.update('等待网易云音乐或 QQ 音乐播放');
      }else{
        const row=song(body.row);
        if(d.music!=='both'&&d.music!==row.source)throw fail('播放器与指定来源不一致');
        if(!Number.isSafeInteger(body.sentAt)||body.sentAt<=0)throw fail('设备时间无效');
        // Preserve the age of the playback sample without assuming synchronized system clocks.
        const age=body.sentAt-row.updated;
        row.updated=row.updated&&age>=-5000&&age<=86400000?now-Math.max(0,age):0;
        const wasOffline=!this.online;
        if(wasOffline&&m.track)m.status='已恢复播放器连接';
        m.accept(row,now);
        if(wasOffline)m.update();
      }
    }else if(action==='relay'){
      this.require('relay');
      if(!d.relay)throw fail('请在远程控制台开启网页转发',409);
      this.bili.relay(chatBatch(body));
    }else if(action!=='hello')throw fail('未知设备操作',404);
    this.last=now;
    if(!this.online){
      this.online=true;
      if(this.music.mode!=='manual'&&action==='hello')this.music.update('直播电脑已连接，等待播放器');
      this.notify(this.summary());
    }
    return this.signal();
  }
}
