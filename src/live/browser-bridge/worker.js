// The extension never accepts URLs from a page. It can POST only to the local relay endpoint.
chrome.runtime.onMessage.addListener((message,sender,respond)=>{
  if(message.type!=='relay'||!sender.tab||sender.id!==chrome.runtime.id)return;
  const forward=async()=>{
    const {active}=await chrome.storage.session.get('active');
    if(!active||sender.tab.id!==active.tabId||sender.frameId!==0)return {stop:true};
    const room=sender.url?.match(/^https:\/\/live\.bilibili\.com\/(?:blanc\/)?(\d+)(?:[/?#]|$)/)?.[1];
    if(room!==active.room)return {stop:true,note:'直播间已变化，请重新开启。'};
    try{
      const r=await fetch('http://127.0.0.1:'+active.port+'/api/relay',{
        method:'POST',headers:{'Content-Type':'application/json','X-Hoshi-Bridge':active.secret},
        credentials:'omit',redirect:'error',signal:AbortSignal.timeout(5000),
        body:JSON.stringify({room,messages:message.rows})
      });
      const result=await r.json();
      return {note:r.ok?'已连接，正在接收网页上的新弹幕。':result.error||'转发失败，请检查控制台。',ok:r.ok};
    }catch{return {note:'无法连接，请先启动本机服务。',ok:false}}
  };
  forward().then(result=>{
    void chrome.storage.session.set({last:result});respond(result);
  }).catch(()=>respond({note:'转发失败。'}));
  return true;
});
chrome.tabs.onRemoved.addListener(async id=>{
  const {active}=await chrome.storage.session.get('active');
  if(active?.tabId===id)await chrome.storage.session.remove(['active','last']);
});
