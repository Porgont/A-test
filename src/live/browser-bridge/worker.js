importScripts('rooms.js');
// The extension can POST only to the configured local receiver from the selected live room.
chrome.runtime.onMessage.addListener((message,sender,respond)=>{
  if(message.type!=='relay'||!sender.tab||sender.id!==chrome.runtime.id||sender.frameId!==0)return;
  const forward=async()=>{
    const {active}=await chrome.storage.session.get('active');
    if(!active||sender.tab.id!==active.tabId||!active.session||message.session!==active.session)return {stop:true};
    const room=liveRoomId(sender.url);
    let result;
    if(room!==active.room)result={stop:true,note:'直播间已变化，请重新开启。'};
    else try{
      const r=await fetch('http://127.0.0.1:'+active.port+'/api/relay',{
        method:'POST',headers:{'Content-Type':'application/json','X-Hoshi-Bridge':active.secret},
        credentials:'omit',redirect:'error',signal:AbortSignal.timeout(10000),
        body:JSON.stringify({room,messages:message.rows,bridgeVersion:2,chatReady:message.chatReady===true})
      });
      const data=await r.json();
      result=r.ok?{ok:true,note:data.note||'已连接，等待直播间新消息。',accepted:data.accepted??message.rows.length}:
        {ok:false,stop:r.status===403,retry:r.status===429||r.status>=500,note:data.error||'转发失败，请检查控制台。'};
    }catch{
      result={ok:false,retry:true,note:'未连接到本地版。请确认本地版正在运行，转发码来自当前控制台。正在重试。'};
    }
    const now=await chrome.storage.session.get(['active','last']);
    if(now.active?.session!==active.session)return {stop:true};
    const last={...result,at:Date.now(),total:(now.last?.total||0)+(result.accepted||0)};
    if(message.skipped>0)last.note+=' 转发积压，已跳过 '+message.skipped+' 条。';
    await chrome.storage.session.set({last});
    return last;
  };
  forward().then(respond,()=>respond({ok:false,retry:true,note:'扩展无法转发，请检查浏览器扩展权限。'}));
  return true;
});
chrome.tabs.onRemoved.addListener(async id=>{
  const {active}=await chrome.storage.session.get('active');
  if(active?.tabId===id)await chrome.storage.session.remove(['active','last']);
});
