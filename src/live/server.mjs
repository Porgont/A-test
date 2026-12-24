// Pugua Live • single owner HTTP/SSE server. Node.js 24+, no npm dependencies.
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {randomBytes,randomInt,createHash,timingSafeEqual} from 'node:crypto';
import {desktopIndex} from './lib/news.mjs';
import {Connector} from './lib/connector.mjs';
import {DeviceHub,chatBatch} from './lib/device.mjs';
import {InteractionBoard,fileId,maxVideoBytes} from './public/widgets.mjs';
import {openStudio} from './public/scenes.mjs';
import {PlateCounter} from './public/plates.mjs';
import {applySettings,outputParts,safeText} from './public/core.mjs';
import {Music,search,enrich} from './lib/music.mjs';
import {Bili,messageForScreen,roomHostPortrait} from './lib/bili.mjs';
import {hasRoomBrowser,roomPage} from './lib/room-page.mjs';

const root=path.dirname(fileURLToPath(import.meta.url)), web=path.join(root,'public');
// 直播工具使用独立版本线：源码树 src/live 与桌面包 app/ 都直接携带 version.json 与 updates*.json。
// updates.css/js 是共用的公告展示资源，源码树中位于 src/ 下，本地开发时回退一级目录。
const releaseRoot=root;
const release=load(path.join(releaseRoot,'version.json'),{}).version;
function loadLiveHistory(){
  const recentPath=path.join(releaseRoot,'updates.json');
  if(fs.existsSync(recentPath)){
    const recent=load(recentPath,[]);
    const archive=load(path.join(releaseRoot,'updates-archive.json'),[]);
    return [...(Array.isArray(recent)?recent:[]),...(Array.isArray(archive)?archive:[])];
  }
  // 直播独立公告合入前，单独工作树临时回退工具箱公告；正式桌面包始终携带自己的 updates.json。
  const toolbox=path.join(releaseRoot,'..');
  const recent=load(path.join(toolbox,'updates.json'),[]);
  const archive=load(path.join(toolbox,'updates-archive.json'),[]);
  return [...(Array.isArray(recent)?recent:[]),...(Array.isArray(archive)?archive:[])];
}
const studioHTML=Buffer.from(desktopIndex(fs.readFileSync(path.join(web,'index.html'),'utf8'),
  loadLiveHistory(),release));
const port=Number(process.env.PORT||17860);
const portable=process.env.PUGUA_DESKTOP==='1'&&!process.env.HOSHI_ORIGIN;
const published=process.env.HOSHI_ORIGIN?new URL(process.env.HOSHI_ORIGIN):null;
if(published&&(published.username||published.password||published.hash||published.search))throw Error('站点地址不能含凭据、片段或查询参数');
const external=published?.origin||'';
const prefix=(process.env.PUBLIC_BASE_PATH??published?.pathname??'').replace(/\/$/,'');
if(!/^(?:\/[A-Za-z0-9_-]+)*$/.test(prefix))throw Error('对外路径应为空或 /live 这样的子路径');
const portrait=!external&&fs.existsSync(path.join(web,'art','hoshi.png'));
const listen=process.env.HOSHI_HOST||(external?'127.0.0.1':'0.0.0.0');
if(external&&(!external.startsWith('https://')||String(process.env.HOSHI_PASSWORD||'').length<16))
  throw new Error('外网模式需要 HTTPS 的 HOSHI_ORIGIN 和至少 16 位 HOSHI_PASSWORD');
const data=path.resolve(process.env.HOSHI_DATA||path.join(root,'data'));
if(data===web||data.startsWith(web+path.sep))throw Error('数据目录必须放在网页目录以外');
const assets=path.join(data,'media'),backups=path.join(data,'backups'),file=path.join(data,'config.json');
fs.mkdirSync(assets,{recursive:true});
const random=()=>randomBytes(24).toString('hex');
const localUrl='http://127.0.0.1:'+port+prefix;
function load(name,initial){
  try{return JSON.parse(fs.readFileSync(name,'utf8'))}catch(e){
    if(e.code!=='ENOENT')throw new Error('无法读取 '+path.basename(name)+'，请先备份再检查 JSON 格式');
    return initial;
  }
}
function writeComplete(name,bytes){
  const tmp=name+'.'+randomBytes(8).toString('hex')+'.tmp';
  try{
    fs.writeFileSync(tmp,bytes,{mode:0o600,flag:'wx'});
    fs.renameSync(tmp,name);
  }catch(e){
    if(e.code!=='EEXIST')try{fs.unlinkSync(tmp)}catch{}
    throw e;
  }
}
function store(name,value){writeComplete(name,JSON.stringify(value,null,2))}
const serverKeys=path.join(data,'private.json');
const keys=load(serverKeys,{reader:random(),relay:random()});
if(!keys.stop){keys.stop=random();store(serverKeys,keys)}
const pin=process.env.HOSHI_PASSWORD||String(randomInt(100000,1000000));
const session=random(), peers=new Set();
let config=openStudio(load(file,{})),version=0, messages=[];
let lastBackupDay='';
function backupConfig(force=false){
  try{
    const day=new Date().toISOString().slice(0,10);
    const target=path.join(backups,'config-'+day+'.json');
    if(!force&&lastBackupDay===day&&fs.existsSync(target))return;
    fs.mkdirSync(backups,{recursive:true});
    if(force||!fs.existsSync(target))store(target,config);
    lastBackupDay=day;
    const files=fs.readdirSync(backups).filter(f=>/^config-.+\.json$/.test(f)).sort();
    for(const old of files.slice(0,Math.max(0,files.length-10))){
      try{fs.unlinkSync(path.join(backups,old))}catch{}
    }
  }catch{}
}
backupConfig();
const sanitize=cfg=>{
  const {blocked,sceneLayouts,sceneBook,appearancePresets,groupPresets,groups,layoutGuides,...rest}=cfg;
  rest.layerState=Object.fromEntries(Object.entries(rest.layerState).map(([id,{name,...flags}])=>[id,flags]));
  return rest;
};
const blocked=(m)=>config.blocked.toLowerCase().split(/[,，、\n]+/).map(x=>x.trim()).filter(Boolean)
  .some(word=>(m.user+' '+m.text).toLowerCase().includes(word));
function cleanMessages(){
  // Send the same bounded, filtered snapshot to each view. The main chat's
  // fade interval must not trim a card or copy with a different lifetime.
  return messages.filter(m=>!blocked(m));
}
const board=new InteractionBoard(),plateCounter=new PlateCounter();
let lastRoom='',activeFeed='',feedAt=0;
function resetBoard(){board.reset();send('ranking',board.snapshot())}
function updateChat(rows) {
  const accepted=rows.filter(m=>!blocked(m));
  if(board.add(accepted))send('ranking',board.snapshot());
  if(!rows.length)plateCounter.clear();
  messages=(rows.length?messages.concat(accepted.map(row=>plateCounter.stamp(row))):[]).slice(-32);
  send('messages',cleanMessages());
}
function reviseChat(item){
  const at=messages.findIndex(m=>m.id===item.id);
  if(at<0)return; // Already cleared, blocked or outside the current snapshot.
  const revised={...messages[at],...item};
  if(blocked(revised))messages.splice(at,1);
  else{
    messages[at]=revised;
    // Masked guest names were never counted. The same ID cannot score twice.
    if(board.add([revised]))send('ranking',board.snapshot());
  }
  send('messages',cleanMessages());
}
function dispatch(res,event,value){
  if(res.destroyed||res.writableEnded)return;
  if(res.writableLength>1024*1024){res.destroy();return}
  res.write('event: '+event+'\ndata: '+JSON.stringify(value)+'\n\n');
}
function send(event,value,onlyAdmin=false) {
  for(const peer of peers)if(!onlyAdmin||peer.admin)dispatch(peer.res,event,value);
}
const music=new Music(m=>send('music',m));
const allowRoomBrowser=!external&&hasRoomBrowser();
const bili=new Bili(info=>{
  if(info.room&&info.room!==lastRoom){lastRoom=info.room;resetBoard()}
  send('bili',info,true);
},updateChat,()=>updateChat([]),allowRoomBrowser?roomPage:null,reviseChat,roomHostPortrait);
const shared={keys,save:()=>{fs.mkdirSync(data,{recursive:true});store(serverKeys,keys)},notify:info=>send('device',info,true)};
const hub=external?new DeviceHub({...shared,music,bili}):null;
const connector=external?null:new Connector(shared);
const monitor=setInterval(()=>hub?.expire(),4000);
monitor.unref();
function snapshot(admin) {
  return {config:admin?config:sanitize(config),version,messages:cleanMessages(),ranking:board.snapshot(),music:music.view(),now:Date.now(),
    ...(admin?{bili:bili.info,desktop:process.platform==='win32'&&!external,publicMode:!!external}:{})};
}
// Portable folders can be moved while the tray service is still running.
// Recreate missing files from memory without rotating live links or replacing
// an existing setup. A broken media folder must not block ordinary edits.
function saveData(write,media=false){
  try{
    if(media||!fs.existsSync(data))fs.mkdirSync(assets,{recursive:true});
    if(!fs.existsSync(serverKeys))store(serverKeys,keys);
    if(media&&!fs.existsSync(file))store(file,config);
    return write();
  }catch(e){
    if(!e.code)throw e;
    if(['ENOSPC','EDQUOT'].includes(e.code))throw fail('磁盘空间不足，请清理空间后重试。',507);
    if(['EACCES','EPERM','EROFS','EBUSY'].includes(e.code))throw fail('无法写入 data 文件夹，请检查写入权限或文件占用。',503);
    if(['ENOTDIR','EISDIR','EEXIST','ENOENT'].includes(e.code))throw fail('请检查 data 和 data/media 是否都是可用的文件夹。',503);
    throw fail('保存失败，请检查数据文件夹所在的磁盘是否可用。',503);
  }
}
function changeConfig(patch) {
  const changed=applySettings(config,patch);
  const same=JSON.stringify(config)===JSON.stringify(changed);
  saveData(()=>{if(!same||!fs.existsSync(file))store(file,changed)});
  if(same)return;
  const refilter=changed.blocked!==config.blocked;
  config=changed;version++;
  backupConfig();
  for(const {res,admin} of peers)dispatch(res,'config',{version,config:admin?config:sanitize(config)});
  messages=messages.filter(m=>!blocked(m));send('messages',cleanMessages());
  if(refilter){board.filter(blocked);send('ranking',board.snapshot())}
}
const heartbeat=setInterval(()=>send('clock',Date.now()),15000);
heartbeat.unref();
const maxUpload=12*1024*1024;
const maxAudioBytes=2*1024*1024;
const audioFileId=/^[a-f0-9]{32}\.(?:mp3|wav|ogg|webm)$/;
const mime={'.html':'text/html; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.gif':'image/gif','.webp':'image/webp','.mp4':'video/mp4','.webm':'video/webm','.mp3':'audio/mpeg','.wav':'audio/wav','.ogg':'audio/ogg','.woff2':'font/woff2'};
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
async function read(req,limit=320000){
  if(+req.headers['content-length']>limit)throw fail('文件过大',413);
  let size=0;const chunks=[];
  for await(const chunk of req){
    size+=chunk.length;if(size>limit)throw fail('数据超过限制',413);chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
async function readJSON(req,limit) {
  if(!/^application\/json\b/i.test(req.headers['content-type']||''))throw fail('仅接受 JSON 请求',415);
  let obj;const raw=await read(req,limit);
  try{obj=JSON.parse(raw)}catch{throw fail('数据格式不正确')}
  if(!obj||typeof obj!=='object'||Array.isArray(obj))throw fail('请输入有效的数据');
  return obj;
}
function json(res,obj,status=200){
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
  res.end(JSON.stringify(obj));
}
function download(req,res,filename,cache=false){
  const ext=path.extname(filename).toLowerCase(),stat=fs.statSync(filename,{throwIfNoEntry:false});
  if(!mime[ext]||!stat?.isFile())throw fail('文件不存在',404);
  const tag='"'+stat.size+'-'+Math.floor(stat.mtimeMs)+'"';
  const headers={'Content-Type':mime[ext],'Content-Length':stat.size,'Cache-Control':cache?'private, max-age=86400':'no-cache',ETag:tag};
  const video=ext==='.mp4'||ext==='.webm';
  if(video)headers['Accept-Ranges']='bytes';
  const range=video&&req.headers.range;
  if(!range&&req.headers['if-none-match']===tag){res.writeHead(304,{ETag:tag});res.end();return}
  let start=0,end=stat.size-1;
  if(range){
    const parts=/^bytes=(\d*)-(\d*)$/.exec(range);
    if(parts?.[1]){
      start=Number(parts[1]);
      if(parts[2])end=Math.min(end,Number(parts[2]));
    }else if(parts?.[2])start=Math.max(0,stat.size-Number(parts[2]));
    else start=stat.size;
    if(!Number.isSafeInteger(start)||start>end){
      res.writeHead(416,{'Content-Range':'bytes */'+stat.size});return res.end();
    }
    headers['Content-Length']=end-start+1;
    headers['Content-Range']=`bytes ${start}-${end}/${stat.size}`;
  }
  res.writeHead(range?206:200,headers);
  if(req.method==='HEAD')return res.end();
  const stream=fs.createReadStream(filename,range?{start,end}:undefined);
  res.once('close',()=>stream.destroy());stream.on('error',()=>res.destroy()).pipe(res);
}
function attach(buf,video=false){
  const prefix=buf.subarray(0,12).toString('hex');
  const ext=video?(prefix.startsWith('1a45dfa3')&&buf.subarray(0,512).includes('webm')?'webm':prefix.slice(8,16)==='66747970'?'mp4':''):
    prefix.startsWith('89504e470d0a1a0a')?'png':prefix.startsWith('ffd8ff')?'jpg':
    /^47494638(?:37|39)61/.test(prefix)?'gif':/^52494646.{8}57454250/.test(prefix)?'webp':'';
  if(!ext||buf.length<30)throw fail(video?'仅支持 MP4 和 WebM 视频':'仅支持 PNG、JPEG、WebP 和 GIF 图片');
  const id=createHash('sha256').update(buf).digest('hex').slice(0,32)+'.'+ext;
  const filename=path.join(assets,id);
  return saveData(()=>{
    const existing=fs.statSync(filename,{throwIfNoEntry:false});
    if(existing?.isFile()&&existing.size===buf.length)return id;
    const files=fs.readdirSync(assets).filter(x=>x!==id&&(fileId.test(x)||audioFileId.test(x)));
    if(files.length>=512||files.reduce((n,f)=>n+fs.statSync(path.join(assets,f)).size,0)+buf.length>768*1024*1024)
      throw fail('素材目录已达上限，请备份后清理未用素材',413);
    writeComplete(filename,buf);
    return id;
  },true);
}
function attachAudio(buf){
  const prefix=buf.subarray(0,12).toString('hex');
  const ext=
    prefix.startsWith('494433')||/^ff(?:fb|f3|f2|fa)/.test(prefix)?'mp3':
    /^52494646.{8}57415645/.test(prefix)?'wav':
    prefix.startsWith('4f676753')?'ogg':
    prefix.startsWith('1a45dfa3')&&buf.subarray(0,512).includes('webm')?'webm':'';
  if(!ext||buf.length<12)throw fail('仅支持 MP3、WAV、OGG 和 WebM 音频');
  const id=createHash('sha256').update(buf).digest('hex').slice(0,32)+'.'+ext;
  const filename=path.join(assets,id);
  return saveData(()=>{
    const existing=fs.statSync(filename,{throwIfNoEntry:false});
    if(existing?.isFile()&&existing.size===buf.length)return id;
    const files=fs.readdirSync(assets).filter(x=>x!==id&&(fileId.test(x)||audioFileId.test(x)));
    if(files.length>=512||files.reduce((n,f)=>n+fs.statSync(path.join(assets,f)).size,0)+buf.length>768*1024*1024)
      throw fail('素材目录已达上限，请备份后清理未用素材',413);
    writeComplete(filename,buf);
    return id;
  },true);
}
const equal=(a,b)=>{
  const x=Buffer.from(String(a??'')),y=Buffer.from(String(b??''));return x.length===y.length&&timingSafeEqual(x,y);
};
const isPrivate=ip=>/^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(ip);
const ipN=ip=>ip.split('.').reduce((a,v)=>(a<<8)+Number(v),0);
const nets=()=>Object.values(os.networkInterfaces()).flat().filter(n=>n.family==='IPv4'&&!n.internal&&isPrivate(n.address));
const localAddresses=()=>nets().map(n=>n.address);
const onSubnet=ip=>isPrivate(ip)&&nets().some(n=>(ipN(ip)&ipN(n.netmask))===(ipN(n.address)&ipN(n.netmask)));
const paired=new Map();
function throttle(id,n=10){
  const now=Date.now(),hits=(paired.get(id)||[]).filter(time=>time>now-60000);
  if(hits.length>=n)throw fail('请求过于频繁，请稍后重试',429);
  hits.push(now);paired.set(id,hits);
}
function cookie(req,name){
  return req.headers.cookie?.split(/;\s*/).find(x=>x.startsWith(name+'='))?.slice(name.length+1)||'';
}
function setCookie(res,name,value){
  res.setHeader('Set-Cookie',name+'='+value+'; Path='+prefix+'/; HttpOnly; SameSite=Strict'+(external?'; Secure':''));
}
function credentials(obj) {
  const env=process.env;
  return {appId:String(env.BILI_APP_ID||obj.appId||'').trim(),key:String(env.BILI_ACCESS_KEY||obj.key||'').trim(),
    secret:String(env.BILI_ACCESS_SECRET||obj.secret||'').trim(),code:String(obj.code||env.BILI_CODE||'').trim()};
}
const chatImageSources=[0,1,2].flatMap(n=>['face','garb','emote','live','liveopen','emoticon']
  .map(category=>'https://i'+n+'.hdslb.com/bfs/'+category+'/')).join(' ');
async function route(req,res){
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Cross-Origin-Resource-Policy','same-origin');
  res.setHeader('Content-Security-Policy',"default-src 'self'; media-src 'self' blob: data:; img-src 'self' blob: data: https://y.gtimg.cn https://*.music.126.net https://*.music.163.com "+chatImageSources+"; style-src 'self' 'unsafe-inline'; script-src 'self'; worker-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  const ip=req.socket.remoteAddress?.replace(/^::ffff:/,'')||'',local=!external&&(ip==='127.0.0.1'||ip===req.socket.localAddress);
  const host=req.headers.host,origin=req.headers.origin;
  const allowed=['localhost','127.0.0.1',...localAddresses()].map(v=>v+(port===80?'':':'+port));
  if(external?host!==new URL(external).host:!allowed.includes(host)||(!local&&!onSubnet(ip)))throw fail('仅限本机或同一局域网',403);
  const base=external||'http://'+host;
  const url=new URL(req.url,base),post=req.method==='POST';
  // A reverse proxy may strip the prefix. The same server is also testable directly.
  if(url.origin!==base)throw fail('请求地址无效',400);
  if(prefix&&url.pathname===prefix&&!post){
    res.writeHead(308,{Location:prefix+'/'+url.search,'Cache-Control':'no-store'});return res.end();
  }
  const p=prefix&&url.pathname.startsWith(prefix+'/')?url.pathname.slice(prefix.length):url.pathname;
  if(p==='/api/shutdown'&&local&&post&&!origin&&equal(req.headers['x-hoshi-stop'],keys.stop)){
    json(res,{ok:true});setImmediate(shutdown);return;
  }
  if(p==='/api/relay'&&local&&(post||req.method==='OPTIONS')){
    if(origin&&!/^chrome-extension:\/\/[a-p]{32}$/.test(origin))throw fail('仅限本机扩展',403);
    if(origin){
      res.setHeader('Access-Control-Allow-Origin',origin);
      res.setHeader('Vary','Origin');
    }
    if(!post){
      if(!origin||req.headers['access-control-request-method']!=='POST')throw fail('仅限本机扩展',403);
      res.writeHead(204,{'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'Content-Type, X-Hoshi-Bridge'});
      return res.end();
    }
    if(!equal(req.headers['x-hoshi-bridge'],keys.relay))throw fail('转发密钥不匹配',403);
    throttle('relay',300);
    const body=await readJSON(req),batch=chatBatch(body);
    if(connector.active&&keys.connector?.permissions.relay){
      await connector.forward(batch);
      return json(res,{ok:true});
    }
    const checked=body.bridgeVersion===2?await bili.matchRelay(batch):batch;
    const accepted=bili.relay({...checked,chatReady:body.chatReady});
    const note=bili.info.supplement?(body.chatReady===false&&!accepted?'没有找到聊天区，请展开直播间聊天列表。':'正在为当前房间补收弹幕，已收到的消息会自动去重。'):bili.info.note;
    return json(res,{ok:true,accepted,note});
  }
  if(origin&&origin!==base)throw fail('请求来源无效',403);
  if(post&&req.headers['sec-fetch-site']==='cross-site')throw fail('请从控制台操作',403);
  if(!post&&!['GET','HEAD'].includes(req.method))throw fail('请求方法无效',405);
  const viewCookie=equal(cookie(req,'hoshiView'),keys.reader);
  const owner=equal(cookie(req,'hoshiControl'),session);
  const admin=owner||(local&&!viewCookie);
  const reader=admin||viewCookie;
  if(hub&&post&&p.startsWith('/api/device/')){
    const action=p.slice('/api/device/'.length);
    if(action==='claim'){
      throttle('device-invite',12);
      return json(res,hub.claim(await readJSON(req)));
    }
    if(['hello','music','relay','stop'].includes(action)){
      const auth=req.headers.authorization;
      hub.authorize(auth);throttle('device-stream',500);
      return json(res,hub.receive(action,await readJSON(req),auth));
    }
  }
  if(post&&p==='/api/pair'){
    throttle('pin-'+ip);
    if(!equal((await readJSON(req)).pin,pin))throw fail('配对码错误或已失效',401);
    setCookie(res,'hoshiControl',session);
    return json(res,{ok:true});
  }
  if(!post&&p==='/health')return json(res,{app:'HoshiLive',ready:true});
  if(!post&&(p==='/overlay'||p==='/overlay.html')&&url.searchParams.has('key')){
    if(!equal(url.searchParams.get('key'),keys.reader))throw fail('OBS 链接已失效',403);
    // A local editor opening a preview already has access. Adding a viewer cookie
    // there would lock it out on restart, when its previous editor session expires.
    if(!local||!owner)setCookie(res,'hoshiView',keys.reader);
    const ids=outputParts(url.searchParams.get('parts'));
    const suffix=ids===null?'':'?parts='+encodeURIComponent(ids.join(','));
    res.writeHead(303,{Location:prefix+'/overlay'+suffix,'Cache-Control':'no-store'});return res.end();
  }
  if(!post&&!p.startsWith('/api/')){
    const rel=p==='/'?'index.html':p==='/overlay'?'overlay.html':p.substring(1);
    if(/^media\//.test(rel)){
      const mediaId=rel.slice(6);
      if(!reader||(!fileId.test(mediaId)&&!audioFileId.test(mediaId)))throw fail('无权读取素材',403);
      return download(req,res,path.join(assets,mediaId),true);
    }
    if(!/^(?:art\/)?[a-z0-9_-]+\.[a-z0-9]+$/i.test(rel))throw fail('页面不存在',404);
    if(rel.toLowerCase()==='art/hoshi.png'){
      if(!reader)throw fail('请先配对',401);
      if(!portrait)throw fail('已关闭内置立绘',404);
    }
    if(rel==='updates.css'||rel==='updates.js'){
      const local=path.join(releaseRoot,rel);
      return download(req,res,fs.existsSync(local)?local:path.join(root,'..',rel));
    }
    if(rel==='index.html'){
      if(admin&&local)setCookie(res,'hoshiControl',session);
      res.writeHead(200,{'Content-Type':mime['.html'],'Content-Length':studioHTML.length,'Cache-Control':'no-cache'});
      return res.end(req.method==='HEAD'?undefined:studioHTML);
    }
    return download(req,res,path.join(web,rel),rel.startsWith('art/'));
  }
  const isEditor=url.searchParams.get('role')==='editor';
  if(!reader||(!admin&&(isEditor||post)))throw fail('请先在本机控制台完成配对',401);
  if(!post&&p==='/api/state')return json(res,snapshot(isEditor));
  if(!post&&p==='/api/events'){
    if(peers.size>50)throw fail('连接过多',429);
    const peer={res,admin:isEditor};
    res.writeHead(200,{'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-store, no-transform',
      Connection:'keep-alive','X-Accel-Buffering':'no'});
    res.write('retry: 1800\n\n');
    res.on('close',()=>peers.delete(peer));
    res.on('error',()=>{peers.delete(peer);res.destroy()});
    peers.add(peer);dispatch(res,'snapshot',snapshot(isEditor));return;
  }
  if(!admin)throw fail('此链接仅可预览',403);
  if(!post&&p==='/api/connections'){
    const lan=external||(!local?base:(listen==='127.0.0.1'?'':localAddresses().map(ip=>'http://'+ip+':'+port)[0]||''));
    const target=local?localUrl:lan+prefix;
    return json(res,{local,portable:portable&&local,publicMode:!!external,portrait,device:hub?.summary()??(local?connector.summary():null),
      lan:external||!lan?'':lan+prefix,pin:local?pin:'',relay:local?keys.relay:'',port,hasCredentials:!!(process.env.BILI_APP_ID&&process.env.BILI_ACCESS_SECRET&&process.env.BILI_ACCESS_KEY),roomBrowser:local&&allowRoomBrowser,
      url:target+'/overlay?key='+keys.reader,
      lanUrl:lan?lan+prefix+'/overlay?key='+keys.reader:'',viewers:[...peers].filter(c=>!c.admin).length});
  }
  if(!post)throw fail('没有这个接口',404);
  if(p==='/api/upload'){
    const video=/^video\/(?:mp4|webm)$/i.test(req.headers['content-type']||'');
    return json(res,{id:attach(await read(req,video?maxVideoBytes:maxUpload),video)});
  }
  if(p==='/api/upload-audio'){
    return json(res,{id:attachAudio(await read(req,maxAudioBytes))});
  }
  const body=await readJSON(req,p==='/api/config'?2*1024*1024:undefined);
  if(hub&&p==='/api/device/invite')return json(res,hub.issue(body));
  if(hub&&p==='/api/device/revoke'){hub.clear();return json(res,hub.summary())}
  if(connector&&local&&p.startsWith('/api/link/')){
    const op=p.slice('/api/link/'.length);
    if(op==='pair')await connector.pair(body);
    else if(op==='start')connector.start();
    else if(op==='stop'||op==='forget')connector.stop(op==='forget');
    else throw fail('操作无效',404);
    return json(res,connector.summary());
  }
  switch(p){
    case '/api/ranking/reset':resetBoard();break;
    case '/api/spectrum':{
      // Transient display data only. The viewer has no capture permissions.
      const {id,bands}=body,now=Date.now();
      if(typeof id!=='string'||!/^[-\w]{8,64}$/.test(id)||!Array.isArray(bands)||
        (bands.length!==0&&bands.length!==64)||bands.some(n=>!Number.isInteger(n)||n<0||n>255))
        throw fail('频谱数据无效');
      if(id!==activeFeed&&now-feedAt<3200)throw fail('另一台控制台正在提供频谱，请先断开它。',409);
      if(!bands.length||now-feedAt>=32){
        activeFeed=bands.length?id:'';feedAt=bands.length?now:0;
        send('spectrum',bands);
      }
      break;
    }
    case '/api/config':
      changeConfig(body.patch||{});
      return json(res,{config,version});
    case '/api/bili/supplement':
      if(!local)throw fail('请在本机控制台设置网页补收。',403);
      if(body.enabled===true&&connector?.active&&keys.connector?.permissions.relay)
        throw fail('已选择将网页弹幕转发至远程服务，请先停止远程连接。');
      bili.setSupplement(body.room,body.enabled===true);
      return json(res,{ok:true,supplement:bili.info.supplement});
    case '/api/bili':
      if(body.mode==='open'&&!local&&!external)throw fail('请在本机控制台输入身份码',403);
      if(body.mode==='relay'&&external)hub.require('relay');
      if(body.mode==='relay'&&connector?.active&&keys.connector?.permissions.relay)
        throw fail('已选择将网页弹幕转发至远程服务，请先停止远程连接。');
      if(body.mode!=='idle'){lastRoom='';resetBoard()}
      await bili.switchTo({...body,useRoomPage:local&&allowRoomBrowser&&body.useRoomPage===true},credentials(body));
      break;
    case '/api/chat/clear':bili.clear();break;
    case '/api/chat/send':{
      const row=messageForScreen({type:'test',user:body.user||'主播',text:body.text});
      if(!row)throw fail('请输入测试弹幕');
      if(blocked(row))throw fail('该消息已被关键词过滤');
      updateChat([row]);break;
    }
    case '/api/music/search':
      throttle('lookup',35);
      return json(res,{list:await search(body.source,body.query)});
    case '/api/music/lyrics':
      throttle('lyrics',35);
      return json(res,await enrich(body));
    case '/api/music/auto':
      if(hub){hub.follow(body.mode,body.lookup);break}
      if(!local)throw fail('自动识别只能在播放音乐的本机控制台开启',403);
      music.desktop(body.mode,body.lookup);break;
    case '/api/music/manual':music.manual(body);break;
    case '/api/music/control':music.control(body.action,body.value,body.expectedTrack);break;
    case '/api/music/clear':music.clear();break;
    default:throw fail('没有这个接口',404);
  }
  return json(res,{ok:true});
}

const server=http.createServer({requestTimeout:30000,headersTimeout:12000},(req,res)=>{
  route(req,res).catch(e=>{
    if(res.headersSent||res.destroyed)return res.destroy();
    const msg=e.code||e instanceof TypeError||e.name==='TimeoutError'?'请求失败，请检查网络、磁盘或外部服务':safeText(e.message,200);
    json(res,{error:msg},e.status||400);
  });
});
server.on('error',e=>{
  if(portable&&e.code==='EADDRINUSE')console.error('PUGUA_PORT_IN_USE');
  console.error(e.code==='EADDRINUSE'?'端口已被使用，请检查 '+localUrl:e.message);
  if(portable)process.exit(1);
  process.exitCode=1;
});
server.listen(port,listen,()=>{
  if(portable)console.log('PUGUA_READY');
  console.log('蒲瓜牌直播工具  '+(external?external+prefix:localUrl)+'/');
  if(!external&&listen!=='127.0.0.1')for(const ip of localAddresses())console.log('局域网  http://'+ip+':'+port+prefix+'/');
});
let closing=false;
async function shutdown(){
  if(closing)return;
  closing=true;
  const connected=[...peers];peers.clear();
  clearInterval(heartbeat);clearInterval(monitor);connector?.stop();server.close();
  for(const {res} of connected)if(!res.destroyed&&!res.writableEnded)res.end();
  music.stop();await bili.stop();
  process.exit(0);
}
// Only the desktop launcher owns this pipe. Closing the GUI or a browser tab
// does not stop the overlay. Quitting the tray, including a crash, closes stdin.
if(portable){
  process.stdin.once('end',shutdown);
  process.stdin.once('error',shutdown);
  process.stdin.resume();
}
process.on('SIGINT',shutdown);process.on('SIGTERM',shutdown);
process.on('message',m=>{if(m==='shutdown')shutdown()});
