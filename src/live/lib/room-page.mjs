// Optional Windows fallback. Start an isolated, anonymous browser for one public
// live room. Its only control channel is an inherited pipe, never a TCP port.
import {spawn} from 'node:child_process';
import {existsSync,mkdtempSync,readFileSync,realpathSync} from 'node:fs';
import {rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname,basename} from 'node:path';

const reader=readFileSync(new URL('../browser-bridge/reader.js',import.meta.url),'utf8');
const world='PuguaPublicRoom';
function browserPath(){
  if(process.platform!=='win32')return;
  for(const product of ['Microsoft/Edge/Application/msedge.exe','Google/Chrome/Application/chrome.exe']){
    for(const root of [process.env['ProgramFiles(x86)'],process.env.ProgramFiles,process.env.LOCALAPPDATA]){
      if(root&&existsSync(join(root,product)))return join(root,product);
    }
  }
}
export const hasRoomBrowser=()=>!!browserPath();

export function roomPage(room,{signal,onBatch,onFailure,history=false,shortId=''}){
  if(!/^[1-9]\d{0,15}$/.test(room))throw Error('房间号无效');
  const ids=[String(room)];
  if(/^[1-9]\d{0,15}$/.test(shortId))ids.push(String(shortId));
  const exe=browserPath();
  if(!exe)throw Error('没有找到 Edge 或 Chrome');
  if(signal.aborted)return;
  const parent=realpathSync(tmpdir()),profile=mkdtempSync(join(parent,'Pugua-Room-'));
  const privateMode=basename(exe)==='msedge.exe'?'--inprivate':'--incognito';
  const child=spawn(exe,['--headless=new',privateMode,'--mute-audio','--no-first-run',
    '--disable-background-networking','--disable-component-update','--disable-sync','--disable-extensions',
    '--window-size=1500,920','--autoplay-policy=user-gesture-required','--disk-cache-size=10485760',
    '--user-data-dir='+profile,'--remote-debugging-pipe','about:blank'],
    {windowsHide:true,stdio:['ignore','ignore','ignore','pipe','pipe']});
  const tx=child.stdio[3],rx=child.stdio[4],pending=new Map();
  let sessionId,seq=0,buffer='',closed=false,timer,force,ready=false,last=Date.now();
  let finish;
  const finished=new Promise(resolve=>{finish=resolve});
  const call=(method,params={},target=sessionId)=>new Promise((resolve,reject)=>{
    if(closed)return reject(Error('已停止'));
    const id=++seq;
    pending.set(id,{resolve,reject});
    tx.write(JSON.stringify({id,method,params,sessionId:target})+'\0');
  });
  function stop(){
    if(!closed){
      closed=true;clearInterval(timer);
      signal.removeEventListener('abort',stop);
      for(const task of pending.values())task.reject(Error('已停止'));
      pending.clear();
      if(tx?.writable)tx.end(JSON.stringify({id:++seq,method:'Browser.close'})+'\0');
      if(child.exitCode===null&&child.pid)force=setTimeout(()=>child.kill(),2500);
    }
    return finished;
  }
  function fail(note){
    if(closed)return;
    stop();
    if(!signal.aborted)onFailure(note);
  }
  const interrupted=()=>fail('独立浏览器已断开');
  tx?.on('error',interrupted);rx?.on('error',interrupted);
  child.once('error',interrupted);
  child.once('close',async()=>{
    interrupted();clearTimeout(force);
    // Only remove the unique temporary profile created above, never an existing browser directory.
    try{
      if(dirname(profile)===parent&&/^Pugua-Room-[\w-]{6}$/.test(basename(profile))&&realpathSync(profile)===profile)
        await rm(profile,{recursive:true,force:true,maxRetries:3,retryDelay:150});
    }catch{ /* The OS can finish cleaning its temp directory if a browser file is still in use. */ }
    finish();
  });
  signal.addEventListener('abort',stop,{once:true});
  const frame=msg=>{
    if(closed)return;
    if(msg.id&&pending.has(msg.id)){
      const task=pending.get(msg.id);pending.delete(msg.id);
      if(msg.error)task.reject(Error('无法载入直播间'));
      else task.resolve(msg.result);
    }else if(msg.sessionId===sessionId&&msg.method==='Runtime.bindingCalled'&&msg.params?.name==='puguaChat'){
      const payload=JSON.parse(msg.params.payload);
      if(!Array.isArray(payload.rows)||payload.rows.length>32)return;
      last=Date.now();ready=!!payload.chatReady;
      onBatch({rows:payload.rows,chatReady:ready});
    }
  };
  rx?.setEncoding('utf8');
  rx?.on('data',text=>{
    if(closed)return;
    buffer+=text;
    let end;
    while((end=buffer.indexOf('\0'))!==-1){
      const data=buffer.slice(0,end);buffer=buffer.slice(end+1);
      try{if(data)frame(JSON.parse(data))}catch{ /* Ignore malformed or unrelated browser events. */ }
    }
    if(buffer.length>16*1024*1024)interrupted();
  });
  const started=Date.now();
  timer=setInterval(()=>{
    if(Date.now()-last>45000||(!ready&&Date.now()-started>55000))fail('网页未加载出公开聊天区');
  },3000);
  async function load(){
    const {targetId}=await call('Target.createTarget',{url:'about:blank'});
    ({sessionId}=await call('Target.attachToTarget',{targetId,flatten:true}));
    await call('Runtime.enable');
    await call('Runtime.addBinding',{name:'puguaChat',executionContextName:world});
    await call('Page.enable');
    await call('Network.setBlockedURLs',{urls:['*.m3u8*','*.flv*','*.m4s*']});
    await call('Page.setDownloadBehavior',{behavior:'deny'}).catch(()=>{});
    const source=`(()=>{
      if(top!==window||location.origin!=='https://live.bilibili.com')return;
      const ids=${JSON.stringify(ids)};
      const selected=()=>{
        const path=location.pathname.split('/').filter(Boolean);
        if(path[0]==='blanc')path.shift();
        return path.length===1&&ids.includes(path[0]);
      };
      if(!selected())return;
      ${reader}
      const watcher=createRoomReader(({chatReady,rows})=>{
        if(!selected())return {stop:true};
        puguaChat(JSON.stringify({chatReady,rows}));
        return {ok:true};
      });
      addEventListener('DOMContentLoaded',()=>watcher.start({history:${!!history}}),{once:true});
      addEventListener('pagehide',watcher.stop);
    })()`;
    await call('Page.addScriptToEvaluateOnNewDocument',{worldName:world,source});
    const result=await call('Page.navigate',{url:'https://live.bilibili.com/'+room});
    if(result.errorText)fail('无法打开直播间网页');
  }
  load().catch(()=>fail('独立浏览器无法加载直播间'));
  return stop;
}
