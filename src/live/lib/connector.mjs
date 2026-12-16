// Windows-side outbound HTTPS client. No listening port beyond the existing local service.
import {Music} from './music.mjs';
import {song,chatBatch} from './device.mjs';
export function destination(input){
  let url;
  try{url=new URL(String(input))}catch{throw Error('请填写远程控制台的 HTTPS 地址')}
  if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||
     !/^\/(?:[A-Za-z0-9_-]+\/?)*$/.test(url.pathname))throw Error('请使用不含凭据和查询参数的 HTTPS 控制台地址');
  return url.href.replace(/\/$/,'');
}
export class Connector {
  constructor({keys,save,notify,request=fetch,observer,now=Date.now}){
    Object.assign(this,{keys,save,notify,request,now});
    this.active=false;this.live=false;this.status='';this.serial=0;this.sampleId=0;
    this.watch=observer||new Music(m=>{
      if(m.mode==='manual'&&this.mode){this.mode='';this.status='未读到播放器，将自动重试';this.emit()}
    });
  }
  summary(){
    const c=this.keys.connector;
    return c?{paired:true,name:c.name,address:c.address,permissions:c.permissions,active:this.active,online:this.live,
      mode:this.mode||'',relay:!!this.relay,room:this.room||'',note:this.status}:{paired:false};
  }
  emit(){this.notify(this.summary())}
  async post(action,body,link=this.keys.connector){
    const headers={'Content-Type':'application/json'};
    if(link.token)headers.Authorization='Bearer '+link.token;
    let res;
    try{
      res=await this.request(destination(link.address)+'/api/device/'+action,{
        method:'POST',headers,body:JSON.stringify(body),credentials:'omit',redirect:'error',signal:AbortSignal.timeout(8000)
      });
    }catch{throw Error('无法连接远程服务，请核对地址和 HTTPS 证书')}
    if(!res.headers.get('content-type')?.includes('application/json'))throw Error('该地址没有可用的直播服务');
    const data=await res.json();
    if(!res.ok)throw Object.assign(Error(String(data.error||'远程服务未响应').slice(0,120)),{status:res.status});
    return data;
  }
  async pair({address,code,name,music,relay}){
    if(this.keys.connector||this.pairing)throw Error('先断开并移除之前的配对');
    if(!music&&!relay)throw Error('请选择允许转发的内容');
    address=destination(address);
    this.pairing=true;
    try{
      const data=await this.post('claim',{code,name,music:!!music,relay:!!relay},{address});
      const permissions={music:!!music&&data.permissions?.music===true,relay:!!relay&&data.permissions?.relay===true};
      if(!/^[\w-]{43}$/.test(data.token||'')||!(permissions.music||permissions.relay))throw Error('配对响应无效');
      this.keys.connector={address,token:data.token,name:String(name||'直播电脑').slice(0,40),permissions};
      try{this.save()}catch(e){delete this.keys.connector;throw e}
      this.status='已配对，点击启动后连接';this.emit();
    }finally{this.pairing=false}
  }
  start(){
    if(!this.keys.connector)throw Error('请先配对远程控制台');
    if(this.active)return;
    this.active=true;this.retry=0;this.status='正在连接';this.emit();
    void this.pulse(++this.serial);
  }
  haltCapture(){
    ++this.sampleId;this.mode='';this.generation='';this.relay=false;this.room='';
    this.watch.stop();
  }
  stop(forget=false){
    const link=this.keys.connector;
    if(this.active&&link)void this.post('stop',{},link).catch(()=>{});
    ++this.serial;clearTimeout(this.timer);this.haltCapture();
    this.active=false;this.live=false;this.status='已停止';
    if(forget){delete this.keys.connector;this.save()}
    this.emit();
  }
  async pulse(epoch){
    if(!this.active||this.serial!==epoch)return;
    try{
      const data=await this.post('hello',{});
      if(epoch!==this.serial)return;
      this.live=true;this.retry=0;this.status='已连接';
      const scopes=this.keys.connector.permissions;
      this.relay=scopes.relay&&data.relay===true;
      this.room=this.relay?String(data.room||''):'';
      const next=scopes.music&&['qq','netease','both'].includes(data.music)?data.music:'';
      if(next!==this.mode||data.generation!==this.generation){
        this.watch.stop();const id=++this.sampleId;
        this.mode=next;this.generation=data.generation;
        if(next){
          let sending=false,queued;
          const report=async sample=>{
            if(epoch!==this.serial||id!==this.sampleId)return;
            if(sending){queued=sample;return}
            sending=true;
            try{
              const row=sample?song(sample):null;
              if(!row||next==='both'||row.source===next)
                await this.post('music',{row,sentAt:this.now(),generation:data.generation});
            }catch(e){
              if(epoch===this.serial&&id===this.sampleId)this.problem(e);
            }finally{
              sending=false;
              if(queued!==undefined){const last=queued;queued=undefined;void report(last)}
            }
          };
          this.watch.desktop(next,false,report);
        }
      }
      this.emit();
    }catch(e){
      if(epoch!==this.serial)return;
      this.problem(e);
    }
    if(this.serial===epoch&&this.active){
      this.timer=setTimeout(()=>this.pulse(epoch),this.retry?Math.min(30000,1500*2**Math.min(5,this.retry)):5000);
      this.timer.unref();
    }
  }
  problem(e){
    this.haltCapture();this.live=false;
    if(e.status===401||e.status===403){this.active=false;this.serial++;this.status='授权已撤销，请移除后重新配对'}
    else{this.retry++;this.status='连接中断，正在重试'}
    this.emit();
  }
  async forward(body){
    if(!this.active||!this.live||!this.relay||!this.keys.connector?.permissions.relay)throw Error('请在远程控制台开启网页转发');
    const batch=chatBatch(body);
    if(this.room&&this.room!==batch.room)throw Error('房间号与远程控制台不一致');
    const epoch=this.serial;
    try{await this.post('relay',batch)}
    catch(e){if(epoch===this.serial&&[401,403].includes(e.status))this.problem(e);throw e}
  }
}
