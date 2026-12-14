// 每个分区保留独立的输入、结果和文件状态。
(function(){
  "use strict";
  const main = document.querySelector(".utility");
  if (!main) return;
  const tabs = Array.from(main.querySelectorAll(".module-menu a"));
  if (tabs.length){
    function choose(hash){
      const current=tabs.find(link=>link.hash===hash)||tabs[0];
      tabs.forEach(link=>{
        const chosen=link===current;
        const section=document.getElementById(link.hash.slice(1));
        section.hidden=!chosen;
        if(chosen)link.setAttribute("aria-current","location");
        else link.removeAttribute("aria-current");
      });
    }
    main.addEventListener("click",event=>{
      const link=event.target.closest('a[href^="#"]');
      if (!link || event.ctrlKey || event.shiftKey || event.metaKey || event.altKey || !tabs.some(tab=>tab.hash===link.hash))return;
      event.preventDefault();
      if(location.hash!==link.hash){
        try{history.pushState(null,"",link.hash);}catch(_){location.hash=link.hash;}
      }
      choose(link.hash);
      if (main.getBoundingClientRect().top<0) main.scrollIntoView({block:"start"});
    });
    window.addEventListener("hashchange",()=>choose(location.hash));
    window.addEventListener("popstate",()=>choose(location.hash));
    choose(location.hash);
  }
  main.querySelectorAll(".preset-row button.chip").forEach(button=>{
    function mark(){button.setAttribute("aria-pressed",String(button.classList.contains("is-active")));}
    new MutationObserver(mark).observe(button,{attributes:true,attributeFilter:["class"]});
    mark();
  });
  main.querySelectorAll(".dropzone").forEach(zone=>{
    zone.setAttribute("role","button");
    if(!zone.hasAttribute("tabindex")) zone.tabIndex=0;
  });
  main.querySelectorAll("input[type=number]:not([aria-label])").forEach(field=>{
    if(field.labels && field.labels.length)return;
    const label=field.closest(".field")?.querySelector("label")?.textContent||"数值";
    const tag={major:"主版本号",minor:"次版本号",patch:"修订号"}[field.id.split("-").pop()] || "";
    field.setAttribute("aria-label",label+" "+tag);
  });
  main.querySelectorAll("textarea[readonly],.form-status,.note[id],.pack-verdict").forEach(node=>{
    if(!node.hasAttribute("aria-live"))node.setAttribute("aria-live","polite");
  });
  main.querySelectorAll(".mode-tab").forEach((tab,i,tabs)=>{
    tab.addEventListener("keydown",event=>{
      if(!["ArrowLeft","ArrowRight"].includes(event.key)) return;
      event.preventDefault();
      const next=tabs[(i+(event.key==="ArrowRight"?1:tabs.length-1))%tabs.length];
      next.focus();next.click();
    });
  });
})();
