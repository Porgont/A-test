import {createHash,createHmac,randomUUID} from 'node:crypto';
import {inflateSync,brotliDecompressSync} from 'node:zlib';
import {safeText} from '../public/core.mjs';

const publicHost='https://api.live.bilibili.com/';
const openHost='https://live-open.biliapi.com/v2/app/';
const apiTimeout=9000;
const jsonGet=async url=>{
  const req=await fetch(publicHost+url,{headers:{'User-Agent':'HoshiLive/1.0 (local overlay)',Referer:'https://live.bilibili.com/'},
    signal:AbortSignal.timeout(apiTimeout),redirect:'error'});
  if(!req.ok)throw new Error('B 站接口暂不可用 ('+req.status+')');
  const obj=await req.json();
  if(obj.code!==0)throw new Error('B 站未返回数据 ('+obj.code+')，请核对房间号或改用网页转发');
  return obj.data;
};

export function roomNumber(input=''){
  const m=String(input).trim().match(/^(?:https?:\/\/live\.bilibili\.com\/(?:blanc\/)?)?([1-9]\d{0,15})(?:[/?#].*)?$/i);
  if(!m)throw new Error('请输入数字房间号或直播间链接');
  return m[1];
}
export async function getRoom(input){
  const id=roomNumber(input);
  const data=await jsonGet('room/v1/Room/room_init?id='+id);
  if(!data?.room_id)throw new Error('房间号不存在');
  return {id:String(data.room_id),live:data.live_status===1};
}
export async function getRecent(room){
  const data=await jsonGet('xlive/web-room/v1/dM/gethistory?roomid='+roomNumber(room));
  if(!Array.isArray(data?.room))throw new Error('B 站近期弹幕格式已变化，可改用网页转发');
  return data.room;
}
export function historyMessage(row){
  const user=row.nickname||row.uname||'观众',text=row.text||row.msg;
  return {user,text,key:[row.uid,row.timeline,row.ts,row.rnd,user,text].join('|')};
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
  if(!data)return;
  const user=data.uname||data.username||'观众',key=data.msg_id||'';
  switch(cmd){
    case 'LIVE_OPEN_PLATFORM_DM':return {user,key,text:data.msg||data.emoji_desc||'[表情]'};
    case 'LIVE_OPEN_PLATFORM_SEND_GIFT':return {user,key,type:'gift',text:'送出 '+(data.gift_name||'礼物')+' × '+(data.gift_num||1)};
    case 'LIVE_OPEN_PLATFORM_SUPER_CHAT':return {user,key,type:'sc',text:data.message||data.msg};
    case 'LIVE_OPEN_PLATFORM_GUARD':return {user:data.user_info?.uname||user,key,type:'gift',text:'加入了大航海'};
  }
}
export function messageForScreen(row){
  const user=safeText(row.user,32).trim()||'观众',text=safeText(row.text,220).trim();
  return text?{user,text,type:['gift','sc','test'].includes(row.type)?row.type:'chat',id:randomUUID(),ts:Date.now()}:null;
}
const empty=()=>({mode:'idle',state:'idle',note:'未连接直播间',room:''});
export class Bili {
  constructor(emit,onMessage,onClear){
    this.emit=emit;this.onMessage=onMessage;this.onClear=onClear;
    this.info=empty();this.seq=0;this.seen=new Set();
    this.jobs=new Set();this.pending=Promise.resolve();this.socket=null;this.session=null;
    this.queue=[];this.flush=null;
  }
  change(data){
    const next={...this.info,...data};
    if(JSON.stringify(next)===JSON.stringify(this.info))return;
    this.info=next;this.emit(this.info);
  }
  enqueue(row){
    if(!row?.text)return;
    if(row.key){
      if(this.seen.has(row.key))return;
      this.seen.add(row.key);
      if(this.seen.size>800)this.seen.delete(this.seen.values().next().value);
    }
    const item=messageForScreen(row);
    if(item){
      this.queue.push(item);if(this.queue.length>32)this.queue.shift();
      this.flush??=setTimeout(()=>{this.flush=null;this.onMessage(this.queue.splice(0))},120);
    }
  }
  clear(){this.queue=[];clearTimeout(this.flush);this.flush=null;this.onClear()}
  later(fn,delay,seq=this.seq){
    const t=setTimeout(()=>{this.jobs.delete(t);if(this.seq===seq)fn()},delay);
    this.jobs.add(t);
  }
  async stop(){
    this.seq++;
    for(const job of this.jobs)clearTimeout(job);
    this.jobs.clear();this.seen.clear();this.clear();
    const old=this.socket;this.socket=null;
    if(old){old.onclose=null;old.onerror=null;old.close()}
    const sess=this.session;this.session=null;
    this.change(empty());
    if(sess){
      await signed('end',sess.auth,{app_id:JSON.rawJSON(sess.auth.appId),game_id:sess.id})
        .catch(()=>this.change({state:'error',note:'本地已断开，平台结束请求未确认'}));
    }
  }
  switchTo(params,auth){
    const run=async()=>{
      await this.stop();
      const {mode,room}=params;
      if(mode==='idle')return;
      try{
        if(mode==='relay'){
          this.change({mode,room:room?roomNumber(room):'',state:'pending',note:'等待浏览器扩展连接…'});
          return;
        }
        if(mode==='public')return await this.poll(room,!!params.history,this.seq);
        if(mode==='open')return await this.open(auth,this.seq);
        throw new Error('请选择一种弹幕来源');
      }catch(err){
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
  async poll(room,replay,seq){
    const id=roomNumber(room);
    this.change({mode:'public',room:id,state:'pending',note:'正在解析房间号…'});
    const info=await getRoom(id);
    if(seq!==this.seq)return;
    let first=true,errors=0;
    const read=async()=>{
      try{
        const rows=await getRecent(info.id);
        if(seq!==this.seq)return;
        for(const row of rows){
          const msg=historyMessage(row);
          if(first&&!replay)this.seen.add(msg.key);
          else this.enqueue(msg);
        }
        first=false;errors=0;
        const note=rows.length?'正在轮询近期弹幕 · 每 5 秒':(info.live?'暂无公开弹幕，若持续为空请用网页转发':'房间暂无公开弹幕，正在轮询');
        this.change({room:info.id,state:rows.length?'online':'waiting',note});
      }catch(e){
        if(seq!==this.seq)return;
        errors++;
        this.change({state:'retry',note:describe(e)+'，稍后重试'});
      }
      this.later(read,Math.min(60000,5000*2**Math.min(errors,4)),seq);
    };
    await read();
  }
  relay({room,messages}){
    if(this.info.mode!=='relay')throw new Error('请先在控制台选择网页转发');
    const id=roomNumber(room);
    if(this.info.room&&id!==this.info.room)throw new Error('房间号与控制台不一致');
    this.lastRelay=Date.now();
    if(this.info.state!=='online'){
      this.change({state:'online',room:id,note:'已连接直播间网页'});
      const watch=()=>{
        if(Date.now()-this.lastRelay>45000)this.change({state:'waiting',note:'网页转发已暂停，请检查直播间标签页'});
        else this.later(watch,15000);
      };
      this.later(watch,15000);
    }
    if(Array.isArray(messages))for(const item of messages.slice(-32)){
      if(item)this.enqueue({user:item.user,text:item.text,key:safeText(item.key,100)});
    }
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
  if(err instanceof TypeError)return '连接 B 站失败，请检查网络';
  return safeText(err.message,150)||'直播连接失败';
}
