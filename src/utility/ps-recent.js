// 本机最近工程。工程正文与目录在同一个 IndexedDB 事务中更新，缩略图永远指向已提交的版本。
function createPSRecentLibrary(api){
  "use strict";
  const {capture,serialize,restore,toast,current}=api;
  const $=id=>document.getElementById(id);
  const DB="pugua-ps-autosave-v1",INDEX="recent:index",CACHE="ps-recent-items-v1";
  const OPT_IN="pugua.ps.autosave.enabled",LEGACY="pugua.ps.autosave.dirty",LIMIT=8;
  // 失败只保留槽位和提示，不持有画布。冲突分流时槽位对象不变。
  // A conflict can give a document a new ID while the next snapshot encodes.
  // Track jobs by the stable slot object and serialize only the commit phase.
  const jobs=new Map(),committing=new WeakMap(),failures=new Map();
  function pendingJob(id){
    for(const [link,job] of jobs)if(link.id===id)return job;
  }
  let items=[],enabled=false,message="",pending=0,start=0,opening=false;
  const validate=list=>Array.isArray(list)?list.filter(r=>typeof r?.id==="string"&&typeof r.name==="string"&&r.id!=="index").slice(0,LIMIT):[];
  try{
    enabled=localStorage.getItem(OPT_IN)==="1";
    items=validate(JSON.parse(localStorage.getItem(CACHE)||"[]"));
  }catch{}
  function render(){
    const grid=$("ps-recent-grid");if(!grid)return;
    $("ps-recent-auto").checked=enabled;
    $("ps-recent-clear").hidden=!items.length;
    const notice=failures.values().next().value?.text||message;
    $("ps-recent-note").textContent=notice||(enabled?
      "自动保留最近 8 个工程的编辑进度，仅存于此浏览器。清理站点数据会删除草稿，重要作品请另存 PSD。":
      "保留最近打开或手动保存的版本。开启自动保存后，编辑进度只存在此浏览器，不会写回原文件。");
    $("ps-recent-note").classList.toggle("is-error",!!notice);
    grid.replaceChildren();
    if(!items.length){
      const empty=document.createElement("p");empty.className="ps-recent-empty";
      empty.textContent=enabled?"开始编辑后，点这里的缩略图就能接着做":"打开工程后，你可以从这里继续编辑";
      grid.append(empty);
    }
    for(const it of items){
      const row=document.createElement("div");row.className="ps-recent-row";
      const card=document.createElement("button");card.type="button";card.className="ps-recent-card";
      card.title="继续编辑 "+it.name+(it.time?"\n"+new Date(it.time).toLocaleString():"");
      const th=document.createElement("div");th.className="ps-recent-thumb";
      if(it.thumb?.startsWith?.("data:image/")){
        const img=document.createElement("img");img.alt="";img.src=it.thumb;th.append(img);
      }else th.textContent=it.kind||"工程";
      if(it.draft||it.conflict){
        const badge=document.createElement("span");badge.textContent=it.conflict?"冲突副本":"浏览器草稿";th.append(badge);
      }
      const b=document.createElement("b");b.textContent=it.name;
      const sm=document.createElement("small");sm.textContent=(it.w||"?")+" × "+(it.h||"?")+(it.time?" · "+new Date(it.time).toLocaleString(undefined,{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit"}):"");
      card.append(th,b,sm);card.onclick=()=>open(it.id);
      const del=document.createElement("button");del.type="button";del.className="ps-recent-remove";del.textContent="×";
      del.title="移除 "+it.name;del.setAttribute("aria-label",del.title);del.onclick=()=>remove(it.id);
      row.append(card,del);grid.append(row);
    }
  }
  function publish(list){
    items=validate(list);message="";
    try{localStorage.setItem(CACHE,JSON.stringify(items))}
    catch{try{localStorage.setItem(CACHE,JSON.stringify(items.map(({thumb,...row})=>row)))}catch{}}
    render();
  }
  function report(err,link,name){
    const next=err?.name==="QuotaExceededError"?"浏览器存储空间不足，请先将工程另存到本机。":
      err?.message==="PNG 编码失败"?"草稿图片编码失败，请重试或将工程另存到本机。":"无法读写浏览器草稿，请检查站点存储权限并另存工程。";
    if(next!==(link?failures.get(link)?.text:message))toast(next);
    if(link)failures.set(link,{name,text:next});else message=next;
    render();
  }
  async function transaction(mode,fn){
    const db=await new Promise((resolve,reject)=>{
      const request=indexedDB.open(DB,1);
      request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains("kv"))request.result.createObjectStore("kv")};
      request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
    });
    try{
      return await new Promise((resolve,reject)=>{
        const tx=db.transaction("kv",mode);
        let reason;
        tx.onabort=()=>reject(reason||tx.error);
        const req=fn(tx.objectStore("kv"),error=>{reason=error;tx.abort()});
        tx.oncomplete=()=>resolve(req?.result);
      });
    }finally{db.close()}
  }
  const read=key=>transaction("readonly",st=>st.get(key));
  async function mutate(change){
    let updated;
    await transaction("readwrite",(st,abort)=>{
      const request=st.get(INDEX);
      request.onsuccess=()=>{
        try{
          const rows=request.result===undefined?items:validate(request.result);
          const next=change(st,rows);if(!next)return;
          updated=next.slice(0,LIMIT);
          for(const row of rows)if(!updated.some(r=>r.id===row.id))st.delete("recent:"+row.id);
          st.put(updated,INDEX);
        }catch(e){abort(e)}
      };
    });
    if(updated)publish(updated);
    return !!updated;
  }
  async function open(id){
    if(opening)return;
    opening=true;
    try{
      for(let job;job=pendingJob(id);)await job.ready;
      const rec=await read("recent:"+id);
      if(!rec?.proj)throw Error("此浏览器中找不到该版本，请重新打开原文件");
      await restore(id,rec);
    }catch(e){toast("无法打开最近工程："+(e.message||e))}
    finally{opening=false}
  }
  async function remove(id){
    if(!confirm((id?"移除这个工程的浏览器副本？":"清除所有最近工程和浏览器草稿？")+"\n未另存的编辑进度将丢失，磁盘上的原文件不受影响。"))return;
    if(!id||current()?.slot.id===id)cancelTimer();
    for(const link of jobs.keys())if(!id||link.id===id)jobs.delete(link);
    for(const link of failures.keys())if(!id||link.id===id)failures.delete(link);
    syncGuard();
    try{
      await mutate((st,rows)=>id?rows.filter(row=>row.id!==id):[]);
      toast(id?"已移除浏览器副本":"已清除最近工程");
    }catch(e){report(e)}
  }
  // 旧版将最近一次自动保存单独放在 latest。迁入时保留原工程，事务失败则原样保留。
  async function init(){
    try{
      const index=await read(INDEX);
      if(index!==undefined){items=validate(index);render()}
      let legacy=false;try{legacy=localStorage.getItem(LEGACY)==="1"}catch{}
      if(!legacy)return;
      const rec=await read("latest");
      if(!rec?.proj)return;
      const id="recovery-v1",name=rec.docName||"恢复的工程";
      await mutate((st,rows)=>{
        st.put({...rec,docName:name,draft:true},"recent:"+id);st.delete("latest");
        return [{id,name,w:rec.proj.W,h:rec.proj.H,time:rec.savedAt,draft:true,kind:"已恢复"},...rows.filter(r=>r.id!==id)];
      });
      try{localStorage.removeItem(LEGACY)}catch{}
    }catch(e){report(e)}
  }
  // IDB 编码和写入跨事件循环。只在尚有未落盘的草稿时提示刷新风险。
  let guarding=false,savedTimer=0;
  function warnOnLeave(e){
    flush(true);
    e.preventDefault();e.returnValue="";
  }
  function syncGuard(committed=false){
    const writing=[...jobs.values()].some(job=>job.protect);
    const failure=failures.values().next().value;
    const active=!!(pending||writing||failure);
    if(active!==guarding){
      if(active)window.addEventListener("beforeunload",warnOnLeave);
      else window.removeEventListener("beforeunload",warnOnLeave);
      guarding=active;
    }
    const indicator=$("ps-recent-state");if(!indicator)return;
    const next=failure?"「"+failure.name+"」草稿保存失败，请用“保存到最近工程”重试":writing?"正在保存浏览器草稿…":pending?"草稿待保存":committed?"草稿已保存":"";
    if(indicator.textContent===next)return;
    clearTimeout(savedTimer);
    indicator.textContent=next;indicator.hidden=!next;
    if(!active&&committed)savedTimer=setTimeout(()=>{indicator.textContent="";indicator.hidden=true},1400);
  }
  function newID(){return window.crypto?.randomUUID?.()||"r"+Date.now().toString(36)+Math.random().toString(36).slice(2)}
  function slot(id=newID(),version){return {id,version,owner:newID()}}
  function discard(link){
    // 确认关闭后仍让已启动的保存完成，失败时不再保护已放弃的文档。
    const job=jobs.get(link);if(job)job.discarded=true;
    if(failures.delete(link)){render();syncGuard()}
  }
  // Private storage on some engines accepts ArrayBuffers but rejects Blob
  // values. Retry the entire aborted transaction once, including the index.
  let preferBuffers=false;
  async function storeProject(proj,write){
    if(preferBuffers){await api.asBuffers(proj);return write()}
    try{return await write()}
    catch(error){
      if(!["UnknownError","DataCloneError","NotSupportedError"].includes(error?.name)||!await api.asBuffers(proj))throw error;
      const saved=await write();
      if(saved)preferBuffers=true;
      return saved;
    }
  }
  async function save(name,source,kind="file",target){
    const link=source?.slot||target?.recentSlot||current()?.slot;
    if(!link?.id||!name)return false;
    const job={auto:kind==="auto",protect:kind!=="file"};
    job.ready=new Promise(done=>{job.finish=done});jobs.set(link,job);syncGuard();
    let committed=false;
    try{
      source=source||capture(target);
      const draft=kind==="manual"||job.auto&&source.dirty;
      const time=Date.now(),meta={name,w:source.W,h:source.H,time,thumb:source.thumb,draft,kind:(String(name).match(/\.([a-z\d]{1,8})$/i)?.[1]||"工程").toUpperCase()};
      const proj=await serialize(source);
      const prior=committing.get(link);
      if(prior)await prior.ready;
      if(jobs.get(link)!==job)return false;
      committing.set(link,job);
      const id=link.id;
      meta.version=newID();meta.owner=link.owner;
      const rec={proj,docName:name,savedAt:time,draft,version:meta.version,activeIdx:source.activeIdx,guides:source.guides,drawing:source.drawing};
      const done=await storeProject(proj,()=>mutate((st,rows)=>{
        if(jobs.get(link)!==job)return;
        meta.id=id;delete meta.conflict;
        const stored=rows.find(r=>r.id===id);
        // 两个标签页打开同一个版本。读取和比较必须与保存处在同一读写事务内。
        if(stored&&stored.version!==link.version&&stored.owner!==link.owner){
          meta.id=newID();meta.conflict=true;
        }else if(stored?.conflict)meta.conflict=true;
        const next=[meta,...rows.filter(r=>r.id!==meta.id)].sort((a,b)=>b.time-a.time);
        // Keep both versions together even when the other tab owns the
        // oldest slot. Discard the least recent unrelated item instead.
        if(meta.id!==id&&next.length>LIMIT)next.splice(next.findLastIndex(r=>r!==meta&&r!==stored),1);
        if(next.indexOf(meta)>=LIMIT)return;
        st.put(rec,"recent:"+meta.id);
        return next;
      }));
      if(done){
        committed=job.protect;link.id=meta.id;link.version=meta.version;
        if(jobs.get(link)===job&&failures.delete(link))render();
        if(meta.id!==id)toast("另一页更新了同一工程，已分别保留两个版本");
        else if(kind==="manual")toast("已存到此浏览器的最近工程");
      }else if(jobs.get(link)===job&&job.protect)throw Error("未写入最近工程");
      return done;
    }catch(e){
      if(jobs.get(link)===job)report(e,job.protect&&!job.discarded?link:null,name);
      return false;
    }finally{
      if(committing.get(link)===job)committing.delete(link);
      if(jobs.get(link)===job)jobs.delete(link);
      job.finish();syncGuard(committed);
    }
  }
  function cancelTimer(){clearTimeout(pending);pending=0;start=0}
  function flush(force=false){
    const doc=current();
    if(!enabled||!pending||!doc)return;
    if(!force&&(doc.busy||jobs.has(doc.slot))){
      pending=setTimeout(()=>flush(),650);return;
    }
    cancelTimer();save(doc.name,null,"auto");
  }
  function schedule(delay=1600){
    if(!enabled||!current())return;
    if(!start)start=Date.now();
    clearTimeout(pending);
    pending=setTimeout(()=>flush(),Math.max(0,Math.min(delay,12000-(Date.now()-start))));
    syncGuard();
  }
  function enable(on,local=true){
    enabled=!!on;
    if(local)try{localStorage.setItem(OPT_IN,enabled?"1":"0")}catch{}
    if(!enabled){
      cancelTimer();failures.clear();
      for(const [link,job] of jobs)if(job.auto)jobs.delete(link);
    }else if(current()?.dirty)schedule(500);
    render();syncGuard();
    if(local)toast(enabled?"已开启浏览器自动保存，不会写回原文件":"已关闭自动保存，已有草稿仍可打开");
  }
  $("ps-recent-clear")?.addEventListener("click",()=>remove());
  $("ps-recent-auto")?.addEventListener("change",e=>enable(e.target.checked));
  window.addEventListener("storage",e=>{
    if(e.key===OPT_IN)enable(e.newValue==="1",false);
    if(e.key===CACHE)read(INDEX).then(index=>{items=validate(index);render()}).catch(report);
  });
  document.addEventListener("visibilitychange",()=>{if(document.hidden)flush(true)});
  window.addEventListener("pagehide",()=>flush(true));
  render();init();
  return {slot,get items(){return items},get enabled(){return enabled},enable,schedule,flush,open,save,cancelTimer,discard,failed:link=>failures.has(link)};
}
