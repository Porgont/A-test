(function(){
  if(typeof window==="undefined"||!window.document||!document.querySelector)return;
  const catalog=document.getElementById("catalog");
  if(!catalog||!catalog.querySelector)return;
  const trigger=catalog.querySelector("summary"),input=document.getElementById("toolQuery");
  const directory=document.getElementById("toolDirectory"),empty=document.getElementById("noToolMatch");
  const items=[...directory.querySelectorAll("a")];
  const normalize=text=>text.trim().normalize("NFKC").toLowerCase().replace(/[\s·./_-]+/g,"");
  function filter(){
    const key=normalize(input.value);
    directory.classList.toggle("searching",!!key);
    let visible=0;
    for(const link of items){
      link.hidden=key?!normalize(link.dataset.terms).includes(key):link.hasAttribute("data-detail");
      if(!link.hidden)visible++;
    }
    for(const group of directory.children)group.hidden=!group.querySelector("a:not([hidden])");
    directory.hidden=visible===0;empty.hidden=visible>0;
    document.getElementById("catalogPanel").scrollTop=0;
  }
  function close(focus){
    catalog.open=false;
    if(focus)trigger.focus({preventScroll:true});
  }
  catalog.addEventListener("toggle",()=>{
    trigger.setAttribute("aria-expanded",String(catalog.open));
    trigger.setAttribute("aria-label",catalog.open?"收起全部工具":"展开全部工具");
    if(!catalog.open)return;
    const appearance=document.getElementById("appearance");
    if(appearance)appearance.open=false;
    input.value="";filter();
    if(matchMedia("(hover:hover) and (pointer:fine)").matches)input.focus({preventScroll:true});
  });
  input.addEventListener("input",filter);
  document.getElementById("catalogClose").addEventListener("click",()=>close(true));
  catalog.addEventListener("keydown",event=>{
    if(event.isComposing||event.altKey||event.ctrlKey||event.metaKey)return;
    if(event.key==="Escape"){event.preventDefault();close(true);return;}
    const visible=items.filter(link=>!link.hidden);
    if(!visible.length)return;
    const index=visible.indexOf(event.target);
    if(event.target===input&&event.key==="Enter"){
      event.preventDefault();
      visible[0].click();
    }else if(["ArrowDown","ArrowUp"].includes(event.key)){
      event.preventDefault();
      const down=event.key==="ArrowDown";
      const next=index<0?(down?0:visible.length-1):index+(down?1:-1);
      (visible[next]||input).focus();
    }
  });
  function outside(e){if(catalog.open&&!catalog.contains(e.target))close(false);}
  document.addEventListener("click",outside);
  document.addEventListener("focusin",outside);
  window.addEventListener("pagehide",()=>close(false));
  directory.addEventListener("click",e=>{
    const a=e.target.closest("a");
    if(!a||e.ctrlKey||e.shiftKey||e.altKey||e.metaKey||e.button)return;
    close(false);
    if(a.hash&&a.pathname===location.pathname&&a.hash===location.hash){
      window.dispatchEvent(new Event("hashchange"));
    }
  });
})();
