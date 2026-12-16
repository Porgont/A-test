// Runs in the extension's isolated world, only on the tab approved in the popup.
(()=>{
  if(globalThis.__hoshiWatch)return;
  globalThis.__hoshiWatch=true;
  const rootSelector='.danmaku-item,[data-danmaku][data-uname],.chat-item[data-uname]';
  let observer,seen,pending=[],timer,tick,inFlight=false,started=false;
  const items=node=>{
    if(node.nodeType!==1)return [];
    const parent=node.closest(rootSelector);
    return parent?[parent]:Array.from(node.querySelectorAll(rootSelector));
  };
  function collect(nodes,ignore=false){
    for(const node of nodes){
      const user=node.dataset.uname||node.querySelector('.user-name,.username')?.textContent?.replace(/[ :：]+$/,'');
      const text=node.dataset.danmaku||node.querySelector('.danmaku-content,.danmaku-msg')?.textContent;
      if(!user||!text)continue;
      const key=user+'|'+text;
      if(seen.get(node)===key)continue;
      seen.set(node,key);
      if(!ignore)pending.push({key:crypto.randomUUID(),user:user.slice(0,32),text:text.slice(0,220)});
    }
    if(pending.length>32)pending=pending.slice(-32);
  }
  function stop(){
    started=false;clearInterval(tick);clearTimeout(timer);observer?.disconnect();pending=[];
  }
  async function flush(){
    if(inFlight||!started)return;
    inFlight=true;
    const rows=pending.splice(0,32);
    try{
      const reply=await chrome.runtime.sendMessage({type:'relay',rows});
      if(reply?.stop)stop();
      return reply;
    }catch{
      stop();return {note:'连接中断，请重新启用。'};
    }finally{inFlight=false}
  }
  function batch(){
    if(!started||timer)return;
    timer=setTimeout(async()=>{timer=null;await flush();if(pending.length)batch()},420);
  }
  function start(){
    stop();started=true;timer=null;seen=new WeakMap();
    collect(document.querySelectorAll(rootSelector),true);
    observer=new MutationObserver(changes=>{
      for(const change of changes){
        if(change.type==='attributes')collect(items(change.target));
        else for(const n of change.addedNodes){
          if(n.nodeType===3){const row=n.parentElement?.closest(rootSelector);if(row)collect([row])}
          else collect(items(n));
        }
      }
      if(pending.length)batch();
    });
    observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['data-danmaku','data-uname']});
    tick=setInterval(flush,13000);
    return flush();
  }
  chrome.runtime.onMessage.addListener((m,_,send)=>{
    if(m.type==='stop'){stop();send({ok:true});return}
    if(m.type==='start'){start().then(send);return true}
  });
  addEventListener('pagehide',stop);
})();
