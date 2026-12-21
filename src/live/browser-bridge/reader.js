// The extension and the separate local guest browser read the same public chat nodes.
function createRoomReader(deliver){
  const rows='.danmaku-item,.chat-item,.chat-history-list [data-danmaku],[data-danmaku][data-uname],.chat-items [data-msg-id],.chat-items [data-danmaku-id],.chat-list [data-danmaku-id]';
  const list='.chat-items,.chat-history-list,.chat-history-panel,.chat-list,.danmaku-list,[data-role="chat-list"]';
  const content='.danmaku-content,.danmaku-msg,.danmaku-text,.chat-item__content,.chat-message-content,.chat-item-content,.danmaku-item-content,[data-danmaku]';
  const users='.user-name,.username,.user-name__text,.chat-item__name,.danmaku-name,[data-uname]';
  // Only the actual message may contain unnamed emotes. Titles, names and
  // medals often contain decorative images with no text alternative.
  const textOf=(node,placeholder='')=>{
    if(!node)return '';
    if(!node.querySelector('img'))return node.textContent.trim();
    const copy=node.cloneNode(true);
    for(const image of copy.querySelectorAll('img'))image.replaceWith(image.alt||image.title||placeholder);
    return copy.textContent.trim();
  };
  // Extract chat images only. Portraits, medals and room decorations live
  // outside the message body. Do not forward arbitrary image sources.
  function richText(node,body){
    const raw=(node.dataset.danmaku||body?.dataset.danmaku||'').trim();
    const target=body||node;
    const images=target.matches('img')?[target]:[...target.querySelectorAll('img')];
    const links=[];
    for(const img of images){
      const src=String(img.getAttribute('data-src')||img.getAttribute('data-original')||img.currentSrc||img.getAttribute('src')||'').split(/[?#]/,1)[0];
      const trusted=/^(?:https?:)?\/\/i[012]\.hdslb\.com\/bfs\/(?:garb|emote|live|liveopen|emoticon)\//i.test(src);
      if(!body&&!img.matches('.emoticon,.emoji,[data-emoticon-unique],.danmaku-emoticon,.danmaku-emoji'))continue;
      if(!trusted&&!img.matches('[class*="emot"],[class*="emoji"],[data-emoticon-unique]')&&!img.alt&&!img.title)continue;
      const name=(img.alt||img.title||img.getAttribute('data-emoji')||'').trim().slice(0,64);
      links.push({text:name||'[表情]',url:trusted&&src.length<=350?src:''});
    }
    const visible=body&&!body.matches('img')?textOf(body,'[表情]'):'';
    let text=(raw||visible||links[0]?.text||'').slice(0,220).trim();
    if(links.length===1&&(!visible||visible===links[0].text||visible==='[表情]')&&
       (!raw||!raw.includes(links[0].text)||raw===links[0].text)){
      links[0].text=text;links[0].sticker=true;
    }else if(links.length&&visible&&links.some(v=>!text.includes(v.text)&&visible.includes(v.text)))text=visible.slice(0,220);
    if(!links.length&&text&&(node.dataset.dmType==='1'||node.dataset.emoticonUnique||target.matches('.danmaku-emoticon,[data-emoticon-unique]')))links.push({text,sticker:true});
    const emotes=[...new Map(links.filter(v=>v.text&&text.includes(v.text)).map(v=>[v.text,v])).values()].slice(0,12);
    return {text,...(emotes.length?{emotes}:{})};
  }
  // Only read badges and portrait elements attached to this chat row, never the chat text.
  function sender(node,body,author){
    const data=node.dataset,extra=author?.dataset||{};
    if(data.isMystery==='1'||data.isMystery==='true')return {};
    const find=selector=>[...node.querySelectorAll(selector)].find(el=>!body?.contains(el));
    const image=find('img.user-face,.user-avatar img,img.user-avatar,.avatar img,img[src*="/bfs/face/"],img[data-src*="/bfs/face/"],img[data-original*="/bfs/face/"],[data-face],[data-uface]');
    const face=[data.face,data.uface,data.avatar,extra.face,extra.uface,extra.avatar,image?.dataset.face,image?.dataset.uface,
      image?.dataset.src,image?.dataset.original,image?.currentSrc,image?.getAttribute('src')]
      .map(value=>(value||'').trim().split(/[?#]/,1)[0])
      .find(value=>value.length<=350&&/^(?:https?:)?\/\/i[012]\.hdslb\.com\/bfs\/face\/(?!noface\.)/i.test(value));
    const medal=find('.fans-medal-content,.fans-medal-name,.medal-name,.fans-medal-label,[data-medal-name]');
    const level=find('.fans-medal-level,.medal-level,[data-medal-level]');
    const badge=find('.user-title,.title-label,.title-icon,[data-user-title]');
    const guard=find('.guard-icon,.guard-badge,[data-guard-level],[title="总督"],[title="提督"],[title="舰长"]');
    const p={};
    if(face)p.face=face;
    const name=(data.medalName||medal?.dataset.medalName||textOf(medal)).trim().slice(0,16);
    if(name){
      p.medal=name;
      const number=data.medalLevel||level?.dataset.medalLevel||textOf(level);
      if(/^\d{1,3}$/.test(number))p.level=Number(number);
    }
    const title=(data.userTitle||badge?.dataset.userTitle||badge?.title||badge?.alt||textOf(badge)).trim().slice(0,12);
    if(title&&!/^(?:\[表情\]\s*)+$/.test(title))p.title=title;
    if(data.isAdmin==='1'||data.isAdmin==='true'||extra.isAdmin==='1'||find('.room-admin,.admin-icon,[title="房管"],[title="房间管理员"]'))p.admin=true;
    const rank=Number(data.guardLevel||guard?.dataset.guardLevel)||['','总督','提督','舰长'].indexOf(guard?.title||guard?.alt||textOf(guard));
    if(rank>=1&&rank<=3)p.guard=rank;
    return Object.keys(p).length?{profile:p}:{};
  }
  function message(node){
    if(node.matches('.gift-item,.welcome-item,.notice-item,.system-msg,.room-entry-card,.convention-msg'))return;
    const data=node.dataset,body=node.querySelector(content)||node.querySelector('.danmaku-emoticon,img[data-emoticon-unique],img.danmaku-emoji');
    if(!body&&!data.danmaku)return;
    const rich=richText(node,body);
    if(!rich.text)return;
    const author=node.querySelector(users);
    const supplied=(data.uname||data.username||author?.dataset.uname||'').trim().replace(/[ :：]+$/,'');
    const shown=textOf(author).replace(/[ :：]+$/,'');
    const anonymous=data.isMystery==='1'||data.isMystery==='true';
    const user=anonymous&&/[*＊]{2,}/.test(supplied)?supplied:shown||supplied;
    if(!user&&!node.matches('.danmaku-item,[data-danmaku]')&&!node.closest(list))return;
    return {user:user.slice(0,48)||'观众',...rich,...sender(node,body,author),...(anonymous?{anonymous:true}:{})};
  }
  let current;
  const faceRe=/^(?:https?:)?\/\/i[012]\.hdslb\.com\/bfs\/face\/(?!noface\.)/i;
  const badId=/^(?:0+|-1|undefined|null|nan)$/i;
  const safeFace=v=>{
    const s=typeof v==='string'?v.trim().split(/[?#]/,1)[0]:'';
    return s&&s.length<=350&&faceRe.test(s)?s:'';
  };
  const mergeMeta=(row,meta)=>{
    if(!meta||row.anonymous)return;
    const p={...row.profile};
    if(!p.face&&meta.face)p.face=meta.face;
    if(!p.medal&&meta.medal){
      p.medal=meta.medal;
      if(meta.level)p.level=meta.level;
    }else if(p.medal&&meta.medal===p.medal&&!p.level&&meta.level)p.level=meta.level;
    if(!p.title&&meta.title)p.title=meta.title;
    if(!p.guard&&meta.guard)p.guard=meta.guard;
    if(!p.admin&&meta.admin)p.admin=true;
    if(Object.keys(p).length)row.profile=p;
    if(row.color===undefined&&meta.color!==undefined)row.color=meta.color;
  };
  const keepFace=(s,raw)=>{
    let data;
    try{data=typeof raw==='string'?JSON.parse(raw):null}catch{return}
    if(!data||typeof data!=='object')return;
    const id=typeof data.id==='string'?data.id.trim():'';
    if(!id||id.length>96||badId.test(id)||/[\s|]/.test(id))return;
    const meta={};
    const face=safeFace(data.face);if(face)meta.face=face;
    const medal=typeof data.medal==='string'?data.medal.trim().slice(0,16):'';
    if(medal){meta.medal=medal;const lvl=Number(data.level);if(Number.isInteger(lvl)&&lvl>=1&&lvl<=999)meta.level=lvl}
    const title=typeof data.title==='string'?data.title.trim().slice(0,12):'';
    if(title&&!/^(?:\[表情\]\s*)+$/.test(title))meta.title=title;
    const guard=Number(data.guard);if(guard>=1&&guard<=3)meta.guard=guard;
    if(data.admin===true)meta.admin=true;
    const color=Number(data.color);if(Number.isInteger(color)&&color>=0&&color<=0xffffff)meta.color=color;
    if(!Object.keys(meta).length)return;
    const now=Date.now();
    s.faces.delete(id);s.faces.set(id,{at:now,...meta});
    if(s.faces.size>512){
      for(const [k,v] of s.faces){
        if(now-v.at>60000||s.faces.size>512)s.faces.delete(k);
        else break;
      }
    }
    const key='dm:'+id;
    for(const pending of s.pending)if(pending.key===key)mergeMeta(pending,meta);
  };
  function stop(){
    const s=current;if(!s)return;
    current=null;
    clearInterval(s.tick);clearTimeout(s.timer);clearTimeout(s.scan);
    for(const [doc,observer] of s.docs){
      observer.disconnect();
      doc.removeEventListener('__pugua_face_data',s.onFace);
      doc.dispatchEvent(new CustomEvent('__pugua_face_ctrl',{detail:false}));
    }
    s.docs.clear();
    document.removeEventListener('load',s.frame,true);
    s.faces.clear();
  }
  function schedule(s,delay=250){
    if(s!==current||s.timer||s.busy)return;
    s.timer=setTimeout(()=>{s.timer=null;void flush(s)},delay);
  }
  function collect(s,nodes,initial=false){
    const additions=[];
    for(const node of nodes){
      if(node.querySelector('.danmaku-item,.chat-item'))continue;
      if(!node.matches('.chat-item,.danmaku-item')&&node.parentElement?.closest('.chat-item,.danmaku-item'))continue;
      const row=message(node);if(!row)continue;
      const id=[node.dataset.id_str,node.dataset.idStr,node.dataset.danmakuId,node.dataset.msgId]
        .find(v=>v&&v.length<=96&&!/^(?:0+|-1|undefined|null|nan)$/i.test(v)&&!/[\s|]/.test(v));
      const sig=row.user+'\n'+row.text,last=s.seen.get(node);
      if(last&&id&&last.id===id&&s.pending.includes(last.row)){
        // The page may fill in names and images in a second render pass.
        const profile=!row.anonymous&&(last.row.profile||row.profile)?{...last.row.profile,...row.profile}:undefined;
        const emotes=row.emotes||last.row.emotes;
        Object.assign(last.row,row);
        if(profile)last.row.profile=profile;else delete last.row.profile;
        if(emotes)last.row.emotes=emotes;
        last.sig=sig;
        continue;
      }
      if(last&&last.sig===sig&&(!id||!last.id||last.id===id)){
        if(id&&!last.id){
          last.id=id;
          if(s.pending.includes(last.row)){
            last.row.key='dm:'+id;
            const cached=s.faces.get(id);
            if(cached&&Date.now()-cached.at<=60000)mergeMeta(last.row,cached);
          }
        }
        if(row.profile)last.row.profile={...last.row.profile,...row.profile};
        if(row.emotes)last.row.emotes=row.emotes;
        continue;
      }
      const entry={...row,initial,key:id?'dm:'+id:crypto.randomUUID()};
      if(id){
        const cached=s.faces.get(id);
        if(cached&&Date.now()-cached.at<=60000)mergeMeta(entry,cached);
      }
      s.seen.set(node,{sig,id,row:entry});
      if(initial&&!s.history)continue;
      additions.push(entry);
    }
    s.pending.push(...(initial?additions.slice(-10):additions));
    limitPending(s);
    if(s.pending.length&&!initial)schedule(s);
  }
  function limitPending(s){
    if(s.pending.length>1024)s.skipped+=s.pending.splice(0,s.pending.length-1024).length;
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
      // Read completed rows in this mutation turn, before the virtual list
      // can recycle the same DOM node for the next burst of messages.
      if(s.changed.size){collect(s,s.changed);s.changed.clear()}
    });
    observer.observe(doc.body,{childList:true,subtree:true,characterData:true,attributes:true,
      attributeFilter:['data-uname','data-danmaku','data-username','data-msg-id','data-danmaku-id','data-id_str','data-id-str',
        'data-is-mystery','data-medal-name','data-medal-level','data-face','data-uface','data-avatar','data-src','data-original','src','alt','title']});
    s.docs.set(doc,observer);
    doc.addEventListener('__pugua_face_data',s.onFace);
    doc.dispatchEvent(new CustomEvent('__pugua_face_ctrl',{detail:true}));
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
    for(const [doc,obs] of s.docs)if(!active.has(doc)){
      obs.disconnect();
      doc.removeEventListener('__pugua_face_data',s.onFace);
      doc.dispatchEvent(new CustomEvent('__pugua_face_ctrl',{detail:false}));
      s.docs.delete(doc);
    }
    for(const doc of active)watch(s,doc,initial);
    return [...s.docs.keys()].some(doc=>!!doc.querySelector(list+',.danmaku-item,[data-danmaku][data-uname]'));
  }
  async function flush(s){
    if(s!==current||s.busy)return;
    s.busy=true;
    let result;
    try{
      const chatReady=scan(s),batch=s.pending.splice(0,32);
      result=await deliver({type:'relay',rows:batch,chatReady,session:s.session,skipped:s.skipped});
      if(s!==current)return result;
      if(result?.stop)stop();
      else if(!result?.ok&&result?.retry){
        // Retry a bounded batch with the same IDs. A lost acknowledgement cannot duplicate messages.
        s.pending.unshift(...batch);limitPending(s);
      }
    }catch{
      if(current===s)stop();
      return {ok:false,note:'扩展连接已中断，请刷新直播间后重新启用。'};
    }finally{
      s.busy=false;
      if(s.pending.length)schedule(s,result?.ok?250:4500);
    }
    return result;
  }
  function start(m){
    stop();
    const s=current={docs:new Map(),seen:new WeakMap(),changed:new Set(),pending:[],faces:new Map(),skipped:0,session:m.session,history:m.history===true};
    s.onFace=e=>{if(s===current)keepFace(s,e.detail)};
    scan(s,true);
    s.frame=e=>{if(e.target?.tagName==='IFRAME'&&s===current){scan(s,true);schedule(s)}};
    document.addEventListener('load',s.frame,true);
    s.tick=setInterval(()=>flush(s),13000);
    return flush(s);
  }
  return {start,stop};
}
