// 查看公告不会跳离当前工具，直接分享首页 #updates 也能打开同一份记录。
(function(){
  "use strict";
  if(typeof window==="undefined"||!window.document?.querySelector)return;
  const box=document.querySelector("#ca-updates"),button=document.querySelector(".ca-news-open");
  if(!box?.showModal||!button?.addEventListener)return;
  const view=box.querySelector(".ca-news-scroll"),query=box.querySelector("input");
  const filters=[...box.querySelectorAll("[data-series]")],empty=box.querySelector(".ca-news-empty");
  const count=box.querySelector("#ca-news-count"),dismiss=box.querySelector(".ca-news-close");
  const normalize=s=>s.normalize("NFKC").toLowerCase().replace(/\s+/g,"");
  const records=[...box.querySelectorAll("[data-release-id]")].map(item=>{
    const version=item.dataset.releaseId,major=version.split(".")[0];
    return {item,version,series:major==="1"?"early":major,text:normalize(item.textContent)};
  });
  let series="all",outside=false,focusTarget;
  function filter(next){
    series=next;
    const value=normalize(query.value);
    const exact=/^v?(\d+\.\d+(?:\.\d+)?)$/.exec(value);
    let visible=0;
    for(const row of records){
      row.item.hidden=!(series==="all"||series===row.series)||
        !(exact?row.version===exact[1]:row.text.includes(value)||normalize(row.item.textContent).includes(value));
      if(!row.item.hidden)visible++;
    }
    for(const f of filters)f.setAttribute("aria-pressed",String(f.dataset.series===series));
    empty.hidden=visible!==0;
    count.textContent="共 "+visible+" 条";
    view.scrollTop=0;
  }
  function reset(){query.value="";filter("all")}
  function open(trigger){
    if(box.open)return;
    reset();focusTarget=trigger;
    box.showModal();dismiss.focus({preventScroll:true});
  }
  button.addEventListener("click",()=>open(button));
  query.addEventListener("input",()=>filter(series));
  for(const f of filters)f.addEventListener("click",()=>filter(f.dataset.series));
  empty.querySelector("button").addEventListener("click",()=>{reset();filters[0].focus({preventScroll:true})});
  box.addEventListener("keydown",event=>{
    event.stopPropagation();
    if(event.key==="Escape"&&!event.isComposing){event.preventDefault();box.close()}
  });
  dismiss.addEventListener("click",()=>box.close());
  function backdrop(event){
    if(event.target!==box)return false;
    const b=box.getBoundingClientRect();
    return event.clientX<b.left||event.clientX>b.right||event.clientY<b.top||event.clientY>b.bottom;
  }
  box.addEventListener("pointerdown",event=>{outside=backdrop(event)});
  box.addEventListener("click",event=>{
    event.stopPropagation();
    if(outside&&backdrop(event))box.close();
    outside=false;
  });
  box.addEventListener("close",()=>{
    outside=false;
    if(location.hash==="#updates")history.replaceState(history.state,"",location.pathname+location.search);
    if(focusTarget?.isConnected)focusTarget.focus({preventScroll:true});
  });
  function fromLink(){
    if(location.hash==="#updates")open(null);
  }
  fromLink();
  window.addEventListener("hashchange",fromLink);
})();
