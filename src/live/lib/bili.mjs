import {createHash,createHmac,randomUUID} from 'node:crypto';
import {inflateSync,brotliDecompressSync} from 'node:zlib';
import {safeText,chatProfile,chatEmotes} from '../public/core.mjs';

const publicHost='https://api.live.bilibili.com/';
const openHost='https://live-open.biliapi.com/v2/app/';
const apiTimeout=9000;
const jsonGet=async (url,signal)=>{
  const timeout=AbortSignal.timeout(apiTimeout);
  const req=await fetch(publicHost+url,{headers:{'User-Agent':'PuguaLive/1.0 (local overlay)',Referer:'https://live.bilibili.com/'},
    signal:signal?AbortSignal.any([timeout,signal]):timeout,redirect:'error'});
  if(!req.ok)throw Object.assign(new Error('B 站接口暂不可用 (HTTP '+req.status+')'),{status:req.status});
  const obj=await req.json();
  if(obj.code!==0)throw Object.assign(new Error('B 站未提供公开数据 ('+obj.code+')'),{apiCode:obj.code});
  return obj.data;
};

export function roomNumber(input=''){
  const m=String(input).trim().match(/^(?:(?:https?:\/\/)?live\.bilibili\.com\/(?:(?:blanc|h5|room)\/)?)?([1-9]\d{0,15})(?:[/?#].*)?$/i);
  if(!m)throw new Error('请输入数字房间号或 live.bilibili.com 的直播间链接');
  return m[1];
}
export async function getRoom(input,signal){
  const id=roomNumber(input);
  const data=await jsonGet('room/v1/Room/room_init?id='+id,signal);
  if(!data?.room_id)throw new Error('房间号不存在');
  if([data.encrypted,data.is_hidden,data.is_locked].some(v=>v===true||v===1||v==='1'))
    throw new Error('当前房间未开放访客访问，请在 B 站确认直播间状态。');
  const canonical=roomNumber(data.room_id);
  // A short ID can be both the lookup key and the final address after a redirect.
  const shortId=/^[1-9]\d{0,15}$/.test(data.short_id)?String(data.short_id):id!==canonical?id:'';
  return {id:canonical,shortId,live:Number(data.live_status)===1};
}
export async function getRecent(room,signal){
  const data=await jsonGet('xlive/web-room/v1/dM/gethistory?roomid='+roomNumber(room),signal);
  if(!Array.isArray(data?.room)&&!Array.isArray(data?.admin))throw new Error('B 站近期弹幕格式已变化');
  const rows=[...(Array.isArray(data.admin)?data.admin:[]),...(Array.isArray(data.room)?data.room:[])];
  return rows.filter(r=>r&&typeof r==='object').sort((a,b)=>String(a.timeline||'').localeCompare(String(b.timeline||'')));
}
// Look up the room itself, never its viewers. Don't send chat text, names,
// account IDs or browser credentials to the endpoint or retain its raw reply.
export async function roomHostPortrait(room,signal){
  const data=await jsonGet('live_user/v1/UserInfo/get_anchor_in_room?roomid='+roomNumber(room),signal);
  const name=data?.info?.uname,face=chatProfile(data?.info).profile?.face;
  if(typeof name!=='string'||name.length>48||!face||privateSender(data.info))return null;
  return {name:name.trim(),face};
}
// Never resolve UIDs or use origin_info. Respect anonymous names and hidden medals.
function privateSender(data,info){
  const account=info?.[0]?.[15]?.user||data?.user||data?.user_info||{};
  return [account.base?.is_mystery,account.is_mystery,data?.is_mystery,account.anon?.is_anon].some(v=>v===true||v===1||v==='1');
}
function senderProfile(data,info){
  data??={};
  const account=info?.[0]?.[15]?.user||data.user||data.user_info||{};
  const base=account.base||account;
  if(privateSender(data,info))return {};
  const badge=account.medal||data.medal_info||data.medal||info?.[3];
  const wearing=data.fans_medal_wearing_status;
  const worn=wearing!==false&&wearing!==0&&wearing!=='0'&&wearing!=='false';
  return chatProfile({
    face:[base.face,base.uface,account.face,account.uface,data.uface,data.face,data.user_face,data.avatar]
      .find(value=>value&&chatProfile({face:value}).profile?.face),
    medal:worn?(badge?.name||badge?.medal_name||data.fans_medal_name||data.medal_name||badge?.[1]):'',
    level:badge?.level??badge?.medal_level??data.fans_medal_level??data.medal_level??badge?.[0],
    admin:data.is_admin??data.isadmin??account.is_admin??info?.[2]?.[2],
    guard:account.guard?.level||account.guard?.guard_level||data.guard_level||info?.[7],
    title:account.title?.name||data.title_name||data.user_title
  });
}
function extraFields(value){
  if(value&&typeof value==='object')return value;
  if(typeof value==='string'&&value.length<=65536)try{return JSON.parse(value)||{}}catch{}
  return {};
}
// A numeric 64-bit ID parsed as a JS number may alias a second message.
function stableId(...ids){
  return ids.find(x=>typeof x==='string'?x.length<=128&&!/^(?:0*|undefined|null|-1|\s+)$/i.test(x):Number.isSafeInteger(x)&&x>0);
}
function chatBody(content,data={},meta=[],extra={}){
  data??={};meta??=[];
  const image=typeof meta[13]==='object'&&meta[13]||data.emoticon||extra.emoticon||{};
  const src=image.url||image.emoji_img_url||data.emoji_img_url||data.emoticon_url;
  const sticker=!!(src||image.emoticon_unique||extra.emoticon_unique||data.emoticon_unique||
    Number(extra.dm_type??data.dm_type??meta[12])===1||data.emoji_desc);
  const text=safeText(content||extra.content||data.emoji_desc||image.emoji,220).trim()||(sticker?'[表情]':'');
  const entries=[];
  if(sticker)entries.push({text,url:src,sticker:true});
  else{
    const dict=extra.emots||data.emots||data.emoticons;
    if(dict&&typeof dict==='object')for(const [token,item] of Object.entries(dict).slice(0,24)){
      const name=text.includes(token)?token:item?.emoji||item?.text;
      if(name)entries.push({text:name,url:item?.url||item?.emoji_img_url});
    }
  }
  return {text,...chatEmotes(entries,text)};
}
export function historyMessage(row){
  const user=row.nickname||row.uname||row.user?.base?.name||'观众',extra=extraFields(row.extra);
  const body=chatBody(row.text||row.msg,row,[],extra),id=stableId(row.id_str,row.msg_id,extra.id_str);
  return {user,...body,...senderProfile(row),...(privateSender(row)?{anonymous:true}:{}),key:'recent:'+(id||[row.uid,row.timeline,row.ts,row.rnd,user,body.text].join('|'))};
}

// Only use the guest connection parameters supplied for this room. No credentials from the browser.
export async function guestConnection(room,signal,attempt=0){
  const id=roomNumber(room);
  // A room may have the PC guest service but no web-player configuration.
  const endpoints=['room/v1/Danmu/getConf?room_id='+id+'&platform=pc&player=web',
    'xlive/web-room/v1/index/getDanmuInfo?id='+id+'&type=0'];
  let failure;
  for(const endpoint of endpoints){
    signal?.throwIfAborted();
    try{
      const data=await jsonGet(endpoint,signal);
      const list=data?.host_server_list??data?.host_list;
      if(!Array.isArray(list)||typeof data.token!=='string'||!data.token)continue;
      const hosts=list.filter(h=>typeof h?.host==='string'&&
        /^(?:[a-z0-9-]+\.)+(?:bilibili\.com|biliapi\.com)$/i.test(h.host)&&
        Number.isInteger(h.wss_port)&&h.wss_port>=1&&h.wss_port<=65535);
      if(!hosts.length)continue;
      const host=hosts[attempt%hosts.length];
      const auth=JSON.stringify({uid:0,roomid:JSON.rawJSON(id),protover:3,platform:'web',type:2,key:data.token});
      return {url:'wss://'+host.host+':'+host.wss_port+'/sub',auth};
    }catch(err){
      if(signal?.aborted||err.status===429||err instanceof TypeError)throw err;
      failure=err;
    }
  }
  throw failure||new Error('直播间没有提供公开实时连接');
}
function chatColor(value){
  if(typeof value==='string'&&/^#[a-f\d]{6}$/i.test(value))return {color:value.toLowerCase()};
  const n=typeof value==='string'&&/^\d{1,8}$/.test(value)?Number(value):value;
  return Number.isInteger(n)&&n>=0&&n<=0xffffff?{color:'#'+n.toString(16).padStart(6,'0')}:{};
}
const pieces=n=>Math.min(999999,Number.isSafeInteger(+n)&&+n>0?+n:1);
function interaction(command,data){
  if(!data||typeof data!=='object')return;
  if(!['SEND_GIFT','GUARD_BUY','GUARD','SUPER_CHAT_MESSAGE','SUPER_CHAT','INTERACT_WORD'].includes(command))return;
  const user=data.uname||data.username||data.user_info?.uname||'观众';
  // A gift's product ID identifies the product, never a particular purchase.
  const id=[data.msg_id,data.tid,data.id_str,command.startsWith('SUPER_CHAT')?data.id:null]
    .find(x=>['string','number'].includes(typeof x)&&x&&x!=='0');
  const row={user,key:id?command+':'+String(id).slice(0,128):'',...senderProfile(data)};
  if(command==='SEND_GIFT'){
    const gift=safeText(data.giftName||data.gift_name,32).trim()||'礼物',count=pieces(data.num??data.gift_num);
    return {...row,type:'gift',gift,count,text:'送出 '+gift+' × '+count};
  }
  if(command==='GUARD_BUY'||command==='GUARD'){
    const tier=['','总督','提督','舰长'][row.profile?.guard]||'大航海';
    return {...row,type:'guard',text:'开通了'+tier};
  }
  if(command==='INTERACT_WORD'){
    if(Number(data.msg_type)===2)return {...row,type:'follow',text:'关注了直播间'};
    return;
  }
  const text=safeText(data.message||data.msg,220).trim(),price=Number(data.price??data.rmb);
  if(text)return {...row,type:'sc',text,...(price>0&&Number.isFinite(price)?{price}:{})};
}
export function publicMessage(event){
  const cmd=event?.cmd?.split?.(':')[0];
  if(cmd!=='DANMU_MSG')return interaction(cmd,event?.data);
  const meta=event.info?.[0],person=event.info?.[2],data=event.data;
  const user=person?.[1]||meta?.[15]?.user?.base?.name||data?.uname||data?.user_info?.uname||'观众';
  const extra=extraFields(meta?.[15]?.extra??data?.extra);
  const body=chatBody(event.info?.[1]||data?.msg||data?.text,data,meta,extra);
  if(!body.text)return;
  const id=stableId(extra.id_str,meta?.[15]?.id_str,data?.msg_id,data?.id_str);
  const key=id||(meta?.[4]&&stableId(meta?.[5])?[person?.[0],user,meta[4],meta[5],body.text].join('|'):'');
  return {user,...body,key:key?'live:'+key:'',...senderProfile(data,event.info),...(privateSender(data,event.info)?{anonymous:true}:{}),...chatColor(meta?.[3]??data?.color)};
}

export function sign(body,auth,nonce=randomUUID(),time=Math.floor(Date.now()/1000)) {
  const headers={
    'x-bili-accesskeyid':auth.key,
    'x-bili-content-md5':createHash('md5').update(body).digest('hex'),
    'x-bili-signature-method':'HMAC-SHA256',
    'x-bili-signature-nonce':nonce,
    'x-bili-signature-version':'1.0',
    'x-bili-timestamp':String(time)
  };
  const message=Object.keys(headers).sort().map(k=>k+':'+headers[k]).join('\n');
  return {...headers,Authorization:createHmac('sha256',auth.secret).update(message).digest('hex'),
    'Content-Type':'application/json',Accept:'application/json'};
}
export async function signed(action,auth,params) {
  const body=JSON.stringify(params);
  const res=await fetch(openHost+action,{method:'POST',headers:sign(body,auth),body,
    signal:AbortSignal.timeout(apiTimeout),redirect:'error'});
  if(!res.ok)throw new Error('开放平台请求失败 ('+res.status+')');
  const result=await res.json();
  if(result.code!==0)throw new Error('B 站开放平台 ('+result.code+') '+safeText(result.message,100));
  return result.data;
}
export function pack(op,data='') {
  const buf=Buffer.from(data);
  const p=Buffer.alloc(16+buf.length);
  p.writeUInt32BE(p.length,0);p.writeUInt16BE(16,4);p.writeUInt16BE(1,6);
  p.writeUInt32BE(op,8);p.writeUInt32BE(1,12);buf.copy(p,16);
  return p;
}
export function unpack(data,depth=0) {
  const list=[];
  if(depth>3||data.length>8*1024*1024)return list;
  const options={maxOutputLength:8*1024*1024};
  for(let pos=0;pos+16<=data.length;){
    const len=data.readUInt32BE(pos),header=data.readUInt16BE(pos+4),ver=data.readUInt16BE(pos+6);
    if(header<16||len<header||pos+len>data.length)break;
    const op=data.readUInt32BE(pos+8), body=data.subarray(pos+header,pos+len);
    pos+=len;
    try{
      if(ver===2||ver===3)list.push(...unpack(ver===2?inflateSync(body,options):brotliDecompressSync(body,options),depth+1));
      else if(op===3)list.push({op});
      else if(op===5||op===8)list.push({op,body:body.length?JSON.parse(body.toString()):{}});
    }catch{ /* Skip individual malformed frames without affecting other packets. */ }
  }
  return list;
}
export function fromEvent({cmd,data}){
  if(!data||typeof cmd!=='string'||!cmd.startsWith('LIVE_OPEN_PLATFORM_'))return;
  if(cmd!=='LIVE_OPEN_PLATFORM_DM')return interaction(cmd.slice('LIVE_OPEN_PLATFORM_'.length),data);
  const user=data.uname||data.username||data.user_info?.uname||'观众',key=stableId(data.msg_id,data.id_str)||'';
  const body=chatBody(data.msg||data.emoji_desc||'[表情]',data,[],extraFields(data.extra));
  return {user,key,...senderProfile(data),...chatColor(data.color),...body};
}
export function messageForScreen(row){
  const user=safeText(row.user,48).trim()||'观众',text=safeText(row.text,220).trim();
  if(!text)return null;
  const type=['gift','guard','sc','follow','test'].includes(row.type)?row.type:'chat';
  const item={user,text,...(row.anonymous?{}:chatProfile(row.profile)),...chatEmotes(row.emotes,text),...chatColor(row.color),type,id:randomUUID(),ts:Date.now()};
  if(type==='gift'){item.gift=safeText(row.gift,32)||'礼物';item.count=pieces(row.count)}
  if(type==='sc'&&Number.isFinite(row.price)&&row.price>0)item.price=row.price;
  return item;
}
const empty=()=>({mode:'idle',state:'idle',note:'未连接直播间',room:'',received:0,historyCount:0,eventCount:0,source:'',
  supplement:'',supplementCount:0,canSupplement:false});
const masked=name=>/[*＊]{2,}/.test(name);
// A short, repeated chat like “哈哈” is not enough to identify two rows.
// Without a shared ID, even the visible part of a name must agree.
function compatibleName(a,b){
  if(a===b)return true;
  if(masked(a)===masked(b))return false;
  const [partial,full]=masked(a)?[a,b]:[b,a];
  const [prefix,suffix,...extra]=partial.split(/[*＊]{2,}/);
  return !extra.length&&!!(prefix||suffix)&&full.startsWith(prefix)&&full.endsWith(suffix);
}
// Before dispatch, prefer the visible browser copy of a masked guest row.
// After dispatch, only a shared message ID can authorize a name correction.
// Corrections preserve the event ID, timestamp, plate and notification state.
function preferVisible(owner,entry,row,exact){
  if(!entry.item||entry.anonymous||row.anonymous)return;
  const item=entry.item,queued=owner.queue.includes(item);
  if(!exact&&!queued)return;
  const incoming=messageForScreen(row);
  if(!incoming||incoming.text!==item.text)return;
  let changed=false;
  if(masked(item.user)&&!masked(incoming.user)&&incoming.user!=='观众'){
    entry.user=item.user=incoming.user;
    if(!exact)delete item.profile;
    if(!exact&&incoming.profile)item.profile=incoming.profile;
    changed=true;
  }
  // Either stream can arrive first. Only the same message ID may supply a
  // missing portrait or badge. A matching text or partial name is insufficient.
  if(exact&&incoming.profile&&compatibleName(item.user,incoming.user)){
    const profile={...item.profile};
    for(const [key,value] of Object.entries(incoming.profile)){
      if(key==='level'&&profile.medal&&profile.medal!==incoming.profile.medal)continue;
      if(profile[key]===undefined){profile[key]=value;changed=true}
    }
    if(changed)item.profile=profile;
  }
  if(incoming.emotes?.some(e=>e.url)&&!item.emotes?.some(e=>e.url)){
    item.emotes=incoming.emotes;changed=true;
  }
  if(changed)owner.fillHostPortrait(item,owner.info.room);
  if(changed&&!queued){
    item.revision=(item.revision||0)+1;
    owner.onRevision?.(item);
  }
}

// Each occurrence may match at most once per source. Never collapse a run
// of identical messages within a single feed, even with masked guest names.
function roomFeed(owner,current){
  const recent=[],byId=new Map();
  const rememberId=(id,entry,now)=>{
    if(!id)return;
    byId.delete(id);byId.set(id,entry);
    if(byId.size>2048){
      for(const [k,v] of byId){
        if(now-v.at>60000||byId.size>2048)byId.delete(k);
        else break;
      }
    }
  };
  return (row,source,history=false)=>{
    if(!current()||!row?.text)return false;
    if(row.type&&row.type!=='chat')return owner.enqueue(row,history);
    const now=Date.now(),text=row.text.trim(),user=row.user||'观众';
    const id=/^(?:recent|live|dm):([^|]{1,96})$/.exec(row.key||'')?.[1];
    while(recent.length&&now-recent[0].at>15000)recent.shift();
    const known=id?byId.get(id):undefined;
    if(known&&now-known.at>60000)byId.delete(id);
    const liveKnown=known&&now-known.at<=60000?known:undefined;
    if(liveKnown?.sources.has(source))return false;
    const exact=liveKnown;
    // The guest browser and a signed-in relay may share the very same dm: key.
    if(!exact&&row.key&&owner.seen.has(row.key))return false;
    const same=exact||recent.find(r=>{
      if(r.sources.has(source))return false;
      if(text!==r.text||r.anonymous||row.anonymous)return false;
      if(id&&r.id&&['recent','live'].includes(source)&&['recent','live'].includes(r.first))return false;
      if(/^\d{14,}$/.test(id)&&/^\d{14,}$/.test(r.id))return false;
      return user===r.user||now-r.at<=4000&&compatibleName(user,r.user);
    });
    if(same){
      same.sources.add(source);
      if(source==='relay'||exact)preferVisible(owner,same,row,!!exact);
      if(row.key)owner.remember(row.key);
      return false;
    }
    const stable=id&&/^\d{14,}$/.test(id)?'chat-id:'+id:'';
    if(stable&&owner.seen.has(stable))return false;
    const entry={at:now,user,text,id,first:source,sources:new Set([source]),anonymous:row.anonymous};
    if(!owner.enqueue(row,history,entry,owner.info.room))return false;
    if(stable)owner.remember(stable);
    rememberId(id,entry,now);
    recent.push(entry);
    if(recent.length>512)recent.shift();
    return true;
  };
}
export class Bili {
  constructor(emit,onMessage,onClear,openRoomPage=null,onRevision=null,loadHost=null){
    this.emit=emit;this.onMessage=onMessage;this.onClear=onClear;
    this.onRevision=onRevision;
    this.loadHost=loadHost;this.host=null;
    this.openRoomPage=openRoomPage;
    this.info=empty();this.seq=0;this.seen=new Set();
    this.jobs=new Set();this.pending=Promise.resolve();this.socket=null;this.session=null;
    this.received=0;this.historyCount=0;this.eventCount=0;
    this.queue=[];this.flush=null;
  }
  change(data){
    const next={...this.info,...data};
    if(JSON.stringify(next)===JSON.stringify(this.info))return;
    this.info=next;this.emit(this.info);
  }
  fillHostPortrait(item,room){
    if(!this.loadHost||!room||item.type!=='chat'||item.profile?.face||masked(item.user)||
      /^(?:观众|匿名|匿名用户|匿名观众|神秘人)$/.test(item.user))return;
    let host=this.host;
    const attach=row=>{
      if(!host.value||row.profile?.face||row.user!==host.value.name)return false;
      row.profile={...row.profile,face:host.value.face};
      return true;
    };
    if(!host||host.room!==room||Date.now()>=host.until){
      host?.request.abort();
      host=this.host={room,request:new AbortController(),pending:new Set(),until:Infinity,value:null};
      // No waiting on the chat delivery path. Update only the same visible
      // message when a response arrives after its first paint.
      this.loadHost(room,host.request.signal).then(value=>{
        if(this.host!==host)return;
        host.value=value;
        for(const row of host.pending){
          if(attach(row)&&!this.queue.includes(row)){
            row.revision=(row.revision||0)+1;
            this.onRevision?.(row);
          }
        }
      }).catch(()=>{}).finally(()=>{
        host.pending=null;host.until=Date.now()+(host.value?600000:60000);
      });
    }
    if(host.value)attach(item);
    else if(host.pending){
      host.pending.add(item);
      if(host.pending.size>32)host.pending.delete(host.pending.values().next().value);
    }
  }
  resetHostPortrait(){
    this.host?.request.abort();this.host=null;
  }
  enqueue(row,history=false,entry,room=''){
    if(!row?.text||row.key&&this.seen.has(row.key))return false;
    const item=messageForScreen(row);
    if(!item)return false;
    if(history)item.history=true;
    if(!row.anonymous)this.fillHostPortrait(item,room);
    if(entry)entry.item=item;
    if(row.key)this.remember(row.key);
    this.queue.push(item);
    if(history)this.historyCount++;else if(item.type==='chat')this.received++;else this.eventCount++;
    // Each SSE snapshot holds 32 rows. Deliver a full batch before accepting
    // more, so dense packets cannot evict events before any viewer sees them.
    if(this.queue.length>=32)this.flushChat();
    else this.flush??=setTimeout(()=>this.flushChat(),this.info.supplement==='online'&&masked(item.user)?650:120);
    return true;
  }
  flushChat(){
    clearTimeout(this.flush);this.flush=null;
    if(!this.queue.length)return;
    this.onMessage(this.queue.splice(0));
    this.change({received:this.received,historyCount:this.historyCount,eventCount:this.eventCount});
  }
  remember(key){
    this.seen.add(key);
    if(this.seen.size>800)this.seen.delete(this.seen.values().next().value);
  }
  clear(){this.host?.pending?.clear();this.queue=[];clearTimeout(this.flush);this.flush=null;this.onClear()}
  later(fn,delay,seq=this.seq){
    const t=setTimeout(()=>{this.jobs.delete(t);if(this.seq===seq)fn()},delay);
    this.jobs.add(t);return t;
  }
  async stop(){
    this.seq++;
    this.resetHostPortrait();
    this.pendingRead?.abort();this.pendingRead=null;
    const stopPage=this.stopPage;this.stopPage=null;
    this.received=0;this.historyCount=0;this.eventCount=0;this.relayAlias=null;this.watching=false;
    this.receivePublic=null;this.publicShortId='';this.lastSupplement=0;this.watchSupplement=null;
    for(const job of this.jobs)clearTimeout(job);
    this.jobs.clear();this.seen.clear();this.clear();
    const old=this.socket;this.socket=null;
    if(old){old.onclose=null;old.onerror=null;old.close()}
    const sess=this.session;this.session=null;
    this.change(empty());
    if(stopPage)await stopPage();
    if(sess){
      await signed('end',sess.auth,{app_id:JSON.rawJSON(sess.auth.appId),game_id:sess.id})
        .catch(()=>this.change({state:'error',note:'本地已断开，平台结束请求未确认'}));
    }
  }
  switchTo(params,auth){
    // Don't make Disconnect wait for a slow initial room lookup.
    this.pendingRead?.abort();
    const run=async()=>{
      await this.stop();
      const {mode,room}=params;
      if(mode==='idle')return;
      try{
        if(mode==='relay'){
          this.change({mode,room:room?roomNumber(room):'',state:'pending',source:'relay',note:'接收已开启。请在直播间点击扩展，粘贴转发码并开始转发。'});
          return;
        }
        if(mode==='public'){
          this.pendingRead=new AbortController();
          return await this.poll(room,!!params.history,this.seq,this.pendingRead.signal,params.useRoomPage===true);
        }
        if(mode==='open')return await this.open(auth,this.seq);
        throw new Error('请选择一种弹幕来源');
      }catch(err){
        if(this.pendingRead?.signal.aborted)return;
        const msg=describe(err);
        await this.stop();
        this.change({state:'error',note:msg});
        throw new Error(msg);
      }
    };
    const job=this.pending.then(run,run);
    this.pending=job.catch(()=>{});
    return job;
  }
  async poll(room,replay,seq,signal,usePage=false,tries=0){
    const id=roomNumber(room);
    let retired=false;
    const active=()=>this.seq===seq&&!signal.aborted;
    const current=()=>!retired&&active();
    this.change({mode:'public',room:id,state:'pending',source:'',note:'正在解析房间号…'});
    let info;
    try{info=await getRoom(id,signal)}
    catch(error){
      if(!current())return;
      const unavailable=error instanceof TypeError||error.name==='TimeoutError'||error.status>=500;
      const pageOnly=usePage&&this.openRoomPage&&(error.apiCode===-352||[403,412].includes(error.status));
      if(!unavailable&&!pageOnly)throw error;
      if(usePage&&this.openRoomPage)info={id,live:true};
      else{
        this.change({state:'retry',note:describe(error)+'，稍后自动重试。'});
        this.later(()=>this.poll(id,replay,seq,signal,usePage,tries+1).catch(err=>{
          if(current())this.change({state:'error',note:describe(err)});
        }),Math.min(60000,5000*2**Math.min(tries,4)),seq);
        return;
      }
    }
    if(!current())return;
    if(!info.live){
      this.change({room:info.id,state:'waiting',note:'房间暂未开播。每分钟检查一次，开播后自动连接。'});
      this.later(()=>this.poll(id,replay,seq,signal,usePage).catch(err=>{
        if(current())this.change({state:'error',note:describe(err)});
      }),60000,seq);
      return;
    }
    this.change({room:info.id,note:'正在连接直播间…',canSupplement:true});
    let first=true,errors=0,realtime=false,attempt=0,reason='',reading=false,scheduled;
    let pageActive=false,pageStarted=false,pageReady=false,connecting=true;
    this.publicShortId=info.shortId||'';
    const accept=this.receivePublic=roomFeed(this,current);
    let hasRecent=false;
    const read=async()=>{
      if(!current()||reading||pageActive)return;
      clearTimeout(scheduled);this.jobs.delete(scheduled);
      reading=true;
      try{
        const rows=await getRecent(info.id,signal);
        if(!current()||pageActive)return;
        let available=0;
        for(const row of rows){
          const msg=historyMessage(row);
          if(typeof msg.text!=='string'||!msg.text.trim())continue;
          available++;
          if(first&&!replay)this.remember(msg.key);
          else accept(msg,'recent',first);
        }
        hasRecent=!!available;first=false;errors=0;
        if(!connecting&&!realtime&&!this.stopPage){
          const note=available?'每 5 秒检查一次近期弹幕，消息可能延迟。':
            (info.live?'近期列表为空，仍在检查。直播间有新消息时可改用网页转发。':'房间暂未开播，正在等待公开消息。');
          this.change({source:'history',state:available?'online':'waiting',note:reason+note});
        }
      }catch(e){
        if(!current())return;
        errors++;
        if(!connecting&&!realtime&&!this.stopPage)this.change({source:'history',state:'retry',note:reason+describe(e)+'，稍后重试。'});
      }finally{
        reading=false;
        if(current()&&!pageActive){
          // A successful WebSocket handshake does not guarantee a full feed.
          // Keep the recent list as a secondary source, backing off if empty.
          const interval=realtime?(hasRecent?8000:30000):5000;
          scheduled=setTimeout(()=>{this.jobs.delete(scheduled);void read()},Math.min(60000,interval*2**Math.min(errors,4)));
          this.jobs.add(scheduled);
        }
      }
    };
    const startPage=()=>{
      if(!usePage||pageStarted||!this.openRoomPage)return false;
      pageStarted=true;
      const onFailure=note=>{
        if(!current()||realtime)return;
        const resume=pageActive;pageActive=false;
        this.stopPage=null;
        reason=note+'。';
        this.change({source:'history',state:'waiting',note:reason+'正在检查近期弹幕，也可以改用网页转发。'});
        if(resume)void read();
      };
      const onBatch=({rows,chatReady})=>{
        if(!current()||realtime)return;
        if(rows.some(row=>!row.initial)){
          pageActive=true;
          clearTimeout(scheduled);this.jobs.delete(scheduled);
        }
        for(const row of rows)accept(row,'page',!!row.initial);
        pageReady=chatReady||rows.length>0;
        if(pageActive&&!pageReady){pageActive=false;void read()}
        this.change({source:'page',state:pageActive?'online':'waiting',note:pageActive?'正在同步公开聊天列表。':
          pageReady?'已找到聊天区，等待新弹幕。若仍收不到消息，可改用已登录的网页转发。':'正在用独立浏览器打开直播间，载入聊天区可能需要几十秒。'});
      };
      try{
        this.change({source:'page',state:'pending',note:'实时接口暂不可用，正在启动独立浏览器。'});
        this.stopPage=this.openRoomPage(info.id,{signal,shortId:info.shortId,history:replay,onBatch,onFailure});
        return !!this.stopPage;
      }catch{onFailure('独立浏览器无法启动');return false}
    };
    const fallback=(note,retry=true)=>{
      if(!current())return;
      const wasLive=realtime;
      realtime=false;connecting=false;reason=note+' ';
      if(retry)this.later(connect,Math.min(120000,4000*2**Math.min(attempt++,5)),seq);
      if(!this.stopPage&&(!retry||attempt>1))startPage();
      if(!this.stopPage){
        this.change({source:'history',state:retry?'retry':'waiting',
          note:reason+(retry?'正在检查近期弹幕，稍后重新连接。':'正在检查近期弹幕。若没有消息，可改用网页转发。')});
      }
      if(wasLive)void read();
    };
    const connect=async()=>{
      let guest,ws;
      try{
        guest=await guestConnection(info.id,signal,attempt);
        if(!current())return;
        ws=this.socket=new WebSocket(guest.url);
      }catch(e){
        const denied=e.apiCode!==undefined;
        fallback(denied?'实时连接不可用（'+e.apiCode+'）。':'实时连接暂不可用。',!denied);
        return;
      }
      ws.binaryType='arraybuffer';
      const valid=()=>current()&&this.socket===ws;
      const end=(note,retry=true)=>{
        if(!valid())return;
        this.socket=null;ws.onclose=ws.onerror=null;ws.close();fallback(note,retry);
      };
      let last=Date.now(),gotMessage=false;
      const ping=()=>{
        if(!valid())return;
        if(Date.now()-last>50000||ws.readyState!==WebSocket.OPEN)return end('实时连接已中断。');
        ws.send(pack(2));this.later(ping,20000,seq);
      };
      ws.onopen=()=>{if(valid())ws.send(pack(7,guest.auth))};
      ws.onmessage=e=>{
        if(!valid()||!(e.data instanceof ArrayBuffer))return;
        for(const frame of unpack(Buffer.from(e.data))){
          if(frame.op===8&&!realtime){
            if(frame.body?.code!==0)return end('实时连接未获授权。',false);
            realtime=true;connecting=false;attempt=0;reason='';last=Date.now();
            if(this.stopPage){
              const close=this.stopPage;this.stopPage=null;
              pageActive=false;pageStarted=false;void close();
            }
            if(!reading&&!this.jobs.has(scheduled))void read();
            this.change({state:'online',source:'socket',note:'已接入实时弹幕，正在等待新消息。'});
            this.later(()=>{
              if(valid()&&!gotMessage&&!this.received)this.change({state:'waiting',
                note:'实时连接正常，暂未收到新弹幕。若直播间已有新消息，可点下方「改用网页转发」。'});
            },60000,seq);
            ping();
          }else if(realtime&&frame.op===3)last=Date.now();
          else if(realtime&&frame.op===5){
            if(frame.body?.cmd==='PREPARING'){
              // Discard a still-pending history request from the previous broadcast.
              retired=true;
              this.resetHostPortrait();
              this.socket=null;ws.onclose=ws.onerror=null;ws.close();realtime=false;
              clearTimeout(scheduled);this.jobs.delete(scheduled);
              this.receivePublic=null;this.lastSupplement=0;
              clearTimeout(this.watchSupplement);this.jobs.delete(this.watchSupplement);this.watchSupplement=null;
              this.change({state:'waiting',source:'',canSupplement:false,supplement:'',note:'直播已结束。每分钟检查一次，开播后自动连接。'});
              this.later(()=>this.poll(id,false,seq,signal,usePage).catch(err=>{
                if(active())this.change({state:'error',note:describe(err)});
              }),60000,seq);
              return;
            }
            const msg=publicMessage(frame.body);
            if(msg){
              last=Date.now();accept(msg,'live');
              if(!gotMessage&&!msg.type){
                gotMessage=true;
                this.change({state:'online',note:'正在接收直播间的实时弹幕。'});
              }
            }
          }
        }
      };
      ws.onclose=ws.onerror=()=>end('实时连接已中断。');
      this.later(()=>{if(!realtime)end('实时连接超时。')},12000,seq);
    };
    void connect();
    await read();
  }
  setSupplement(room,enabled){
    if(this.info.mode!=='public'||!this.receivePublic||!this.info.canSupplement||this.info.room!==room)
      throw new Error('请先连接要补收的直播间。');
    if(!enabled){
      clearTimeout(this.watchSupplement);this.jobs.delete(this.watchSupplement);this.watchSupplement=null;
      this.lastSupplement=0;this.change({supplement:''});return;
    }
    if(!this.info.supplement)this.change({supplement:'pending'});
  }
  async matchRelay(batch){
    const expected=this.info.room,actual=roomNumber(batch.room);
    if(this.info.mode==='public'&&this.info.supplement&&this.publicShortId===actual)return {...batch,room:expected};
    if(!expected||expected===actual||this.info.mode!=='relay')return batch;
    const seq=this.seq;
    if(this.relayAlias!==actual){
      const short=BigInt(actual)<BigInt(expected)?actual:expected,other=short===actual?expected:actual;
      const info=await getRoom(short).catch(()=>null);
      if(seq!==this.seq||this.info.room!==expected||info?.id!==other)throw new Error('房间号与控制台不一致。请核对房间号，或清空房间号后重新接收。');
      this.relayAlias=actual;
    }
    return {...batch,room:expected};
  }
  relay({room,messages,chatReady}){
    const supplement=this.info.mode==='public'&&this.info.supplement&&this.receivePublic;
    if(!supplement&&this.info.mode!=='relay')throw new Error('请先在本地控制台选择「网页转发」，点「接收并复制转发码」。');
    const id=roomNumber(room);
    if(this.info.room&&id!==this.info.room)throw new Error('房间号与控制台不一致');
    let accepted=0,added=0;
    if(Array.isArray(messages))for(const item of messages){
      if(!item)continue;
      const row={user:item.user,text:item.text,key:safeText(item.key,100),profile:item.profile,emotes:item.emotes,color:item.color,anonymous:item.anonymous===true};
      const initial=item.initial===true;
      if(supplement?supplement(row,'relay',initial):this.enqueue(row,initial,null,id)){
        accepted++;if(!initial)added++;
      }
    }
    const missing=chatReady===false&&!accepted;
    if(supplement){
      this.lastSupplement=Date.now();
      if(!this.watchSupplement){
        const check=()=>{
          this.watchSupplement=null;
          if(!this.info.supplement)return;
          if(Date.now()-this.lastSupplement>=45000)this.change({supplement:'paused'});
          else this.watchSupplement=this.later(check,15000);
        };
        this.watchSupplement=this.later(check,15000);
      }
      this.change({supplement:missing?'missing':'online',supplementCount:this.info.supplementCount+added,
        ...(added&&this.info.state==='waiting'?{state:'online',note:'正在接收网页补收的弹幕。'}:{})});
      return accepted;
    }
    this.lastRelay=Date.now();
    if(!this.watching){
      this.watching=true;
      const watch=()=>{
        if(Date.now()-this.lastRelay>45000){
          this.watching=false;
          this.change({state:'waiting',note:'网页转发已暂停，请检查直播间标签页或重新启用扩展'});
        }else this.later(watch,15000);
      };
      this.later(watch,15000);
    }
    const note=missing?'扩展已连接，尚未识别聊天区。请展开聊天列表，确认网页上能看到弹幕。':
      this.received?'正在接收直播间网页上的弹幕。':this.historyCount?'已导入近期弹幕，等待新消息。':'已连接直播间网页，等待新弹幕。';
    this.change({state:missing?'waiting':'online',room:id,note});
    return accepted;
  }
  async open(auth,seq){
    if(!auth?.key||!auth?.secret||!auth?.code||!/^[1-9]\d{0,18}$/.test(auth.appId))throw new Error('需要直播开放平台的项目 ID、开发密钥和主播身份码');
    this.change({mode:'open',state:'pending',note:'正在向开放平台申请授权…'});
    const result=await signed('start',auth,{code:auth.code,app_id:JSON.rawJSON(auth.appId)});
    if(seq!==this.seq){
      if(result?.game_info?.game_id)await signed('end',auth,{app_id:JSON.rawJSON(auth.appId),game_id:result.game_info.game_id}).catch(()=>{});
      return;
    }
    const id=result?.game_info?.game_id;
    if(!id)throw new Error('未取得场次信息');
    this.session={id,auth};
    const ws=result.websocket_info, addresses=ws?.wss_link?.filter(s=>/^wss:\/\/[\w.-]+\.(?:bilibili\.com|biliapi\.com)(?::\d+)?\//i.test(s));
    if(!addresses?.length||!ws.auth_body)throw new Error('未取得可用长连地址');
    this.change({room:String(result.anchor_info?.room_id||''),note:'正在连接弹幕服务器…'});
    let fails=0;
    const beat=async()=>{
      try{await signed('heartbeat',auth,{game_id:id});fails=0}
      catch{if(++fails>=3&&this.seq===seq){await this.stop();this.change({state:'error',note:'项目心跳失败，请重新授权'});return}}
      if(seq===this.seq)this.later(beat,20000,seq);
    };
    this.later(beat,20000,seq);
    let attempt=0;
    const connect=()=>{
      if(this.seq!==seq)return;
      const url=addresses[attempt%addresses.length];
      const socket=this.socket=new WebSocket(url);
      socket.binaryType='arraybuffer';
      const valid=()=>this.seq===seq&&this.socket===socket;
      let last=Date.now(),authorized=false;
      const ping=()=>{
        if(!valid())return;
        if(!authorized||Date.now()-last>48000)return socket.close();
        if(socket.readyState===WebSocket.OPEN)socket.send(pack(2,'[object Object]'));
        this.later(ping,20000,seq);
      };
      socket.onopen=()=>{if(valid()){socket.send(pack(7,ws.auth_body));this.later(ping,17000,seq)}};
      socket.onmessage=evt=>{
        if(!valid()||!(evt.data instanceof ArrayBuffer))return;
        for(const p of unpack(Buffer.from(evt.data))){
          if(p.op===8){
            if(p.body.code!==0)return socket.close();
            authorized=true;attempt=0;last=Date.now();
            this.change({state:'online',note:'开放平台实时长连已连接'});
          }else if(p.op===3)last=Date.now();
          else if(p.op===5&&authorized){
            if(p.body.cmd==='LIVE_OPEN_PLATFORM_GAME_END'){
              void this.switchTo({mode:'idle'});return;
            }
            this.enqueue(fromEvent(p.body));
          }
        }
      };
      socket.onerror=()=>{if(valid())socket.close()};
      socket.onclose=()=>{
        if(!valid())return;
        this.socket=null;attempt++;
        this.change({state:'retry',note:'弹幕连接已中断，正在重连…'});
        this.later(connect,Math.min(20000,1000*2**Math.min(attempt,5)),seq);
      };
      this.later(()=>{if(valid()&&!authorized)socket.close()},15000,seq);
    };
    connect();
  }
}
function describe(err) {
  if(err.name==='TimeoutError')return '连接 B 站超时';
  if(['ENOTFOUND','EAI_AGAIN'].includes(err.cause?.code))return '无法解析 B 站地址，请检查本机网络和 DNS';
  if(err instanceof TypeError)return '连接 B 站失败，请检查网络';
  return safeText(err.message,150)||'直播连接失败';
}
