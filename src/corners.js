(function(){
  "use strict";
  if(typeof document==="undefined"||!document.createElement||!document.querySelector)return;
  __WALLPAPER_CONTROL__
  var wallpaper=createWallpaperControl();
  var key="conium.corners.v1",root=document.documentElement,button;
  function render(value){
    var square=value==="square";
    root.dataset.corners=square?"square":"round";
    if(!button)return;
    button.title=square?"切换为圆角":"切换为直角";
    button.setAttribute("aria-label",button.title);
    button.querySelector("rect").setAttribute("rx",square?"0":"5");
  }
  function refresh(){
    try{render(localStorage.getItem(key));}catch(e){render(root.dataset.corners);}
  }
  function attach(){
    var anchor=document.querySelector(".view-options #appearance, .mast-actions [data-act=theme]");
    if(!anchor)return;
    if(button&&button.isConnected)return;
    button=document.createElement("button");
    button.type="button";
    button.className="corner-toggle";
    button.innerHTML='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="5"/><path stroke-opacity=".58" d="M9 8h7v7" stroke-dasharray="1 3"/></svg>';
    anchor.after(button,wallpaper);
    refresh();
    button.addEventListener("click",function(){
      render(root.dataset.corners==="square"?"round":"square");
      try{localStorage.setItem(key,root.dataset.corners);}catch(e){}
    });
  }
  attach();
  var studio=document.querySelector("#studio");
  if(studio)new MutationObserver(attach).observe(studio,{childList:true});
  window.addEventListener("storage",function(e){if(e.key===key)render(e.newValue);});
  window.addEventListener("pageshow",function(e){if(e.persisted)refresh();});
})();
