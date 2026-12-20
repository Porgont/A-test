(function(){
  if(typeof window==="undefined"||!window.document||!document.querySelector)return;
  const catalog=document.getElementById("catalog");
  if(!catalog||!catalog.querySelector)return;
  // The translated row can scroll on small screens. Keep the active tab
  // visible without changing the page's vertical scroll or stealing focus.
  const nav=document.getElementById("nav");
  function revealTab(){
    const active=nav?.querySelector(".on,[aria-current=page]");
    if(!active||nav.clientWidth>=nav.scrollWidth)return;
    const box=nav.getBoundingClientRect(),mark=active.getBoundingClientRect();
    if(mark.left<box.left||mark.right>box.right)
      nav.scrollLeft+=(mark.left+mark.right-box.left-box.right)/2;
  }
  document.addEventListener("ca-language",revealTab);
  window.addEventListener("pageshow",revealTab);
  if(nav&&window.ResizeObserver)new ResizeObserver(revealTab).observe(nav);
  const math=document.getElementById("mathTools");
  if(math){
    const toggle=math.querySelector("summary"),list=math.querySelector("nav");
    const shut=e=>{if(math.open&&!math.contains(e.target))math.open=false;};
    math.addEventListener("toggle",()=>{
      if(!math.open)return;
      catalog.open=false;
      list.scrollTop=0;
      const current=list.querySelector("[aria-current]");
      if(current&&current.offsetTop+current.offsetHeight>list.clientHeight)
        list.scrollTop=current.offsetTop-list.clientHeight+current.offsetHeight+8;
    });
    math.addEventListener("keydown",e=>{
      if(e.key==="Escape"&&math.open){e.preventDefault();math.open=false;toggle.focus({preventScroll:true});}
      if(e.key==="ArrowDown"&&e.target===toggle){e.preventDefault();math.open=true;list.querySelector("a")?.focus({preventScroll:true});}
    });
    document.addEventListener("click",shut);document.addEventListener("focusin",shut);
    list.addEventListener("click",e=>{if(e.target.closest("a"))math.open=false;});
    window.addEventListener("pagehide",()=>{math.open=false;});
  }
  const trigger=catalog.querySelector("summary"),input=document.getElementById("toolQuery");
  const directory=document.getElementById("toolDirectory"),empty=document.getElementById("noToolMatch");
  const items=[...directory.querySelectorAll("a")];
  const normalize=text=>text.trim().normalize("NFKC").toLowerCase().replace(/[\s·./_-]+/g,"");
  function filter(){
    const key=normalize(input.value);
    directory.classList.toggle("searching",!!key);
    let visible=0;
    for(const link of items){
      link.hidden=key?!normalize(link.dataset.terms+" "+link.textContent).includes(key):link.hasAttribute("data-detail");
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
    input.value="";filter();
    if(matchMedia("(hover:hover) and (pointer:fine)").matches)input.focus({preventScroll:true});
  });
  input.addEventListener("input",filter);
  document.getElementById("catalogClose").addEventListener("click",()=>close(true));
  catalog.addEventListener("keydown",event=>{
    if(event.isComposing||event.altKey||event.ctrlKey||event.metaKey)return;
    if(event.key==="Escape"){event.preventDefault();close(true);return;}
    const visible=[...directory.querySelectorAll("a:not([hidden])")];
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
