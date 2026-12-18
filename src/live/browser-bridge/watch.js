// This isolated script only runs in the live room explicitly selected in the popup.
(()=>{
  if(globalThis.__puguaWatch)return;
  globalThis.__puguaWatch=true;
  const {start,stop}=createRoomReader(payload=>chrome.runtime.sendMessage(payload));
  chrome.runtime.onMessage.addListener((m,_,send)=>{
    if(m.type==='stop'){stop();send({ok:true});return}
    if(m.type==='start'){start(m).then(send,()=>{stop();send({ok:false,note:'无法读取聊天区，请刷新直播间。'})});return true}
  });
  addEventListener('pagehide',stop);
})();
