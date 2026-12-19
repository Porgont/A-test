// The extension and the separate local guest browser read the same public chat nodes.
function createRoomReader(deliver){
  const rows='.danmaku-item,.chat-item,.chat-history-list [data-danmaku],[data-danmaku][data-uname],.chat-items [data-msg-id],.chat-items [data-danmaku-id]';
  const list='.chat-items,.chat-history-list,.chat-history-panel,.chat-list,.danmaku-list,[data-role="chat-list"]';
  const content='.danmaku-content,.danmaku-msg,.danmaku-text,.chat-item__content,.chat-message-content,.chat-item-content,.danmaku-item-content,[data-danmaku]';
  const users='.user-name,.username,.user-name__text,.chat-item__name,.danmaku-name,[data-uname]';
  const textOf=node=>{
    if(!node)return '';
    if(!node.querySelector('img'))return node.textContent.trim();
    const copy=node.cloneNode(true);
    for(const image of copy.querySelectorAll('img'))image.replaceWith(image.alt||image.title||'[表情]');
    return copy.textContent.trim();
  };
  // Only read badges and portrait elements attached to this chat row, never the chat text.
  function sender(node,body,author){
    const data=node.dataset,extra=author?.dataset||{};
    if(data.isMystery==='1'||data.isMystery==='true')return {};
    const find=selector=>[...node.querySelectorAll(selector)].find(el=>!body?.contains(el));
    const image=find('img.user-face,.user-avatar img,img.user-avatar,.avatar img,img[src*="/bfs/face/"],[data-face]');
    const face=String(data.face||data.avatar||extra.face||extra.avatar||image?.dataset.face||image?.currentSrc||image?.getAttribute('src')||'').split(/[?#]/,1)[0];
    const medal=find('.fans-medal-content,.fans-medal-name,.medal-name,.fans-medal-label,[data-medal-name]');
    const level=find('.fans-medal-level,.medal-level,[data-medal-level]');
    const badge=find('.user-title,.title-label,.title-icon,[data-user-title]');
    const guard=find('.guard-icon,.guard-badge,[data-guard-level],[title="总督"],[title="提督"],[title="舰长"]');
    const p={};
    if(face.length<=350&&/^(?:https?:)?\/\/i[012]\.hdslb\.com\/bfs\/face\//i.test(face))p.face=face;
    const name=(data.medalName||medal?.dataset.medalName||textOf(medal)).trim().slice(0,16);
    if(name){
      p.medal=name;
      const number=data.medalLevel||level?.dataset.medalLevel||textOf(level);
      if(/^\d{1,3}$/.test(number))p.level=Number(number);
    }
    const title=(data.userTitle||badge?.dataset.userTitle||badge?.title||badge?.alt||textOf(badge)).trim().slice(0,12);
    if(title)p.title=title;
    if(data.isAdmin==='1'||data.isAdmin==='true'||extra.isAdmin==='1'||find('.room-admin,.admin-icon,[title="房管"],[title="房间管理员"]'))p.admin=true;
    const rank=Number(data.guardLevel||guard?.dataset.guardLevel)||['','总督','提督','舰长'].indexOf(guard?.title||guard?.alt||textOf(guard));
    if(rank>=1&&rank<=3)p.guard=rank;
    return Object.keys(p).length?{profile:p}:{};
  }
  function message(node){
    if(node.matches('.gift-item,.welcome-item,.notice-item,.system-msg,.room-entry-card,.convention-msg'))return;
    const data=node.dataset,body=node.querySelector(content);
    const text=(data.danmaku||body?.dataset.danmaku||textOf(body)).trim();
    if(!text||!body&&!data.danmaku)return;
    const author=node.querySelector(users);
    const user=(data.uname||data.username||author?.dataset.uname||textOf(author)).trim().replace(/[ :：]+$/,'');
    if(!user&&!node.matches('.danmaku-item,[data-danmaku]')&&!node.closest(list))return;
    return {user:user.slice(0,32)||'观众',text:text.slice(0,220),...sender(node,body,author)};
  }
  let current;
  function stop(){
    const s=current;if(!s)return;
    current=null;
    clearInterval(s.tick);clearTimeout(s.timer);clearTimeout(s.scan);
    for(const observer of s.docs.values())observer.disconnect();
    document.removeEventListener('load',s.frame,true);
  }
  function schedule(s,delay=360){
    if(s!==current||s.timer||s.busy)return;
    s.timer=setTimeout(()=>{s.timer=null;void flush(s)},delay);
  }
  function collect(s,nodes,initial=false){
    const additions=[];
    for(const node of nodes){
      if(!node.isConnected||node.querySelector('.danmaku-item,.chat-item'))continue;
      if(!node.matches('.chat-item,.danmaku-item')&&node.parentElement?.closest('.chat-item,.danmaku-item'))continue;
      const row=message(node);if(!row)continue;
      const id=node.dataset.danmakuId||node.dataset.msgId;
      const sig=(id||'')+'\n'+row.user+'\n'+row.text;
      if(s.seen.get(node)===sig)continue;
      s.seen.set(node,sig);
      if(initial&&!s.history)continue;
      additions.push({...row,initial,key:id&&id!=='0'?'dm:'+id:crypto.randomUUID()});
    }
    s.pending.push(...(initial?additions.slice(-10):additions));
    if(s.pending.length>64)s.pending.splice(0,s.pending.length-64);
    if(s.pending.length&&!initial)schedule(s);
  }
  function candidate(s,n){
    const el=n.nodeType===1?n:n.parentElement;
    if(!el)return;
    const row=el.closest('.danmaku-item,.chat-item')||el.closest(rows);
    if(row)s.changed.add(row);
    if(n.nodeType===1&&(!row||row===el))for(const item of el.querySelectorAll(rows))s.changed.add(item);
  }
  function watch(s,doc,initial){
    if(!doc?.body||s.docs.has(doc))return;
    collect(s,doc.querySelectorAll(rows),initial);
    const observer=new MutationObserver(records=>{
      if(s!==current)return;
      for(const record of records){
        if(record.type==='childList'){
          for(const n of record.addedNodes)candidate(s,n);
        }else candidate(s,record.target);
      }
      if(s.changed.size&&!s.scan)s.scan=setTimeout(()=>{
        s.scan=null;if(s!==current)return;
        collect(s,s.changed);s.changed.clear();
      },55);
    });
    observer.observe(doc.body,{childList:true,subtree:true,characterData:true,attributes:true,
      attributeFilter:['data-uname','data-danmaku','data-username','data-msg-id','data-danmaku-id']});
    s.docs.set(doc,observer);
  }
  function scan(s,initial=false){
    const active=new Set([document]);
    // Bilibili sometimes mounts the whole chat list in a same-origin /blanc/ room.
    for(const f of document.querySelectorAll('iframe')){
      try{
        const doc=f.contentDocument,url=doc?.location;
        if(url?.origin!==location.origin||!/^\/blanc\/[1-9]\d{0,15}\/?$/.test(url.pathname))continue;
        active.add(doc);
      }catch{ /* Cross-origin frames are outside the selected page. */ }
    }
    for(const [doc,obs] of s.docs)if(!active.has(doc)){obs.disconnect();s.docs.delete(doc)}
    for(const doc of active)watch(s,doc,initial);
    return [...s.docs.keys()].some(doc=>!!doc.querySelector(list+',.danmaku-item,[data-danmaku][data-uname]'));
  }
  async function flush(s){
    if(s!==current||s.busy)return;
    s.busy=true;
    let result;
    try{
      const chatReady=scan(s),batch=s.pending.splice(0,32);
      result=await deliver({type:'relay',rows:batch,chatReady,session:s.session});
      if(s!==current)return result;
      if(result?.stop)stop();
      else if(!result?.ok&&result?.retry){
        // Retry a bounded batch with the same IDs. A lost acknowledgement cannot duplicate messages.
        s.pending=[...batch,...s.pending].slice(-64);
      }
    }catch{
      if(current===s)stop();
      return {ok:false,note:'扩展连接已中断，请刷新直播间后重新启用。'};
    }finally{
      s.busy=false;
      if(s.pending.length)schedule(s,result?.ok?360:4500);
    }
    return result;
  }
  function start(m){
    stop();
    const s=current={docs:new Map(),seen:new WeakMap(),changed:new Set(),pending:[],session:m.session,history:m.history===true};
    scan(s,true);
    s.frame=e=>{if(e.target?.tagName==='IFRAME'&&s===current){scan(s,true);schedule(s)}};
    document.addEventListener('load',s.frame,true);
    s.tick=setInterval(()=>flush(s),13000);
    return flush(s);
  }
  return {start,stop};
}
