// 许可只在请求查看时打开。切换时不改变页面地址或当前工具的输入。
(function(){
  "use strict";
  if(typeof window==="undefined"||!window.document||!document.querySelector)return;
  const box=document.querySelector("#ca-legal-dialog");
  if(!box||!box.querySelectorAll)return;
  const root=box.closest(".ca-legal");
  const tabs=Array.from(box.querySelectorAll('[role="tab"]'));
  const panels=Array.from(box.querySelectorAll('[role="tabpanel"]'));
  let trigger,pressedOutside=false;
  function select(i,focus=true){
    tabs.forEach((tab,k)=>{
      tab.setAttribute("aria-selected",String(k===i));
      tab.tabIndex=k===i?0:-1;
      panels[k].hidden=k!==i;
    });
    panels[i].querySelector(".ca-reading").scrollTop=0;
    if(focus)tabs[i].focus({preventScroll:true});
  }
  function close(){
    box.close();
  }
  root.querySelectorAll("[data-ca-open]").forEach(button=>{
    button.addEventListener("click",()=>{
      trigger=button;
      const i=Number(button.dataset.caOpen);
      select(i,false);
      box.showModal();
      tabs[i].focus({preventScroll:true});
    });
  });
  tabs.forEach((tab,i)=>{
    tab.addEventListener("click",()=>select(i));
    tab.addEventListener("keydown",event=>{
      const next={ArrowLeft:(i+tabs.length-1)%tabs.length,ArrowRight:(i+1)%tabs.length,Home:0,End:tabs.length-1}[event.key];
      if(next!==undefined){event.preventDefault();select(next);}
    });
  });
  // 避免穿透到画布快捷键。Esc 交给原生 dialog，点击背板也可关闭。
  box.addEventListener("keydown",event=>event.stopPropagation());
  box.querySelector(".ca-close").addEventListener("click",close);
  function outside(event){
    const r=box.getBoundingClientRect();
    return event.target===box&&(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom);
  }
  box.addEventListener("pointerdown",event=>{pressedOutside=outside(event);});
  box.addEventListener("click",event=>{
    event.stopPropagation();
    if(pressedOutside&&outside(event))close();
    pressedOutside=false;
  });
  box.addEventListener("close",()=>{
    pressedOutside=false;
    if(trigger?.isConnected)trigger.focus({preventScroll:true});
  });
})();
