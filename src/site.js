/* 只处理展示和输入反馈。计算引擎、绘图和主题持久化仍由各页管理。 */
(function(){
  "use strict";
  if (typeof window === "undefined" || !window.document || !window.matchMedia || !document.querySelector) return;
  var shell = document.querySelector(".site");
  if (!shell) return;
  var root = document.documentElement;
  var reduced = matchMedia("(prefers-reduced-motion: reduce)");
  var ease = "cubic-bezier(.2,.8,.2,1)";
  var active = new Map();
  function play(target, frames, duration, extra){
    if (!target || !target.animate) return;
    var previous = active.get(target);
    if (previous) previous.cancel();
    if (reduced.matches) return;
    var animation = target.animate(frames, Object.assign({duration:duration,easing:ease},extra));
    active.set(target,animation);
    function done(){if (active.get(target) === animation) active.delete(target);}
    animation.oncancel = animation.onfinish = done;
    return animation;
  }
  function stop(){
    active.forEach(function(a){a.cancel();});
    active.clear();
    if (change) change.skipTransition();
  }
  if (reduced.addEventListener) reduced.addEventListener("change",function(){if(reduced.matches) stop();});
  window.addEventListener("pagehide",stop);

  // 站内链接永远由浏览器原生跳转。离线文件没有跨文档过渡时保留页标滑动。
  var nav = document.getElementById("nav");
  var selected = nav && nav.querySelector(".on");
  document.querySelectorAll(".tabs .on").forEach(function(a){if(!a.hasAttribute("aria-current"))a.setAttribute("aria-current","page");});
  shell.querySelectorAll("[data-fill]").forEach(function(b){
    var parts = b.dataset.fill.split(":");
    var kind = parts.pop(), key = parts[0] || "A";
    var labels = {eye:"填入单位矩阵",zero:"填入零矩阵",rand:"随机填充",clear:"清空"};
    b.setAttribute("aria-label","矩阵 "+key+"，"+labels[kind]);
  });
  shell.querySelectorAll(".st[data-axis]").forEach(function(b){
    b.setAttribute("aria-label","矩阵 "+b.dataset.k+"，"+(b.dataset.d === "1" ? "增加" : "减少")+"一"+(b.dataset.axis === "r" ? "行" : "列"));
  });
  var canMoveMarker = window.KeyframeEffect && "pseudoElement" in window.KeyframeEffect.prototype;
  var markerKey = "pugua.navigation";
  if (selected && canMoveMarker) {
    try {
      var recorded = JSON.parse(sessionStorage.getItem(markerKey));
      sessionStorage.removeItem(markerKey);
      if (recorded && recorded.href === location.href && Date.now()-recorded.time < 5000) {
        var to = selected.getBoundingClientRect();
        var shift = recorded.center - to.left - to.width/2;
        if (Math.abs(shift)>1) play(selected,[{transform:"translateX("+shift+"px)"},{transform:"none"}],360,{pseudoElement:"::after"});
      }
    } catch(_) {}
    document.addEventListener("click",function(event){
      var link = event.target.closest("a[href]");
      if (!link || event.defaultPrevented || event.button || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || link.target || reduced.matches) return;
      var from = selected.getBoundingClientRect();
      try {sessionStorage.setItem(markerKey,JSON.stringify({href:link.href,center:from.left+from.width/2,time:Date.now()}));} catch(_) {}
    });
  }
  function captureNav(event){
    if (!event.viewTransition) return;
    if (reduced.matches){event.viewTransition.skipTransition();return;}
    if (event.type === "pagereveal") shell.classList.add("is-navigation");
    shell.classList.add("capturing-nav");
    function restore(){shell.classList.remove("capturing-nav");}
    event.viewTransition.finished.then(restore,restore);
    if (active.has(selected)) active.get(selected).cancel();
  }
  window.addEventListener("pageswap",captureNav);
  window.addEventListener("pagereveal",captureNav);

  var appearance = document.getElementById("appearance");
  var change;
  if (appearance) {
    var trigger = appearance.querySelector("summary");
    var menu = document.getElementById("skins");
    var skinName = document.getElementById("skinName");
    function syncSkin(){
      var current = root.dataset.skin;
      menu.querySelectorAll("[data-skin-set]").forEach(function(b){
        var on = b.dataset.skinSet === current;
        b.setAttribute("aria-pressed",String(on));
        if (on) skinName.textContent = b.textContent;
      });
      trigger.setAttribute("aria-label","选择外观，当前为"+skinName.textContent);
    }
    function closeMenu(focus){
      appearance.open = false;
      if (focus) trigger.focus({preventScroll:true});
    }
    syncSkin();
    document.addEventListener("keydown",function(e){
      if (appearance.open && e.key === "Escape") {e.preventDefault();closeMenu(true);}
    });
    function dismiss(e){if (appearance.open && !appearance.contains(e.target)) closeMenu(false);}
    document.addEventListener("click",dismiss);
    document.addEventListener("focusin",dismiss);
    window.addEventListener("pagehide",function(){closeMenu(false);});
    menu.addEventListener("click",function(e){
      if (!e.target.closest("button")) return;
      syncSkin();
      closeMenu(true);
    });
    // 在支持 View Transitions 的浏览器中，让新配色从外观开关向页面展开。
    var redispatch = false;
    menu.addEventListener("click",function(e){
      var button = e.target.closest("[data-skin-set]");
      if (!button || redispatch || !e.isTrusted || reduced.matches || !document.startViewTransition || button.dataset.skinSet === root.dataset.skin) return;
      e.stopPropagation();
      if (change) change.skipTransition();
      var r = trigger.getBoundingClientRect();
      root.style.setProperty("--wipe-x", (r.left+r.width/2)+"px");
      root.style.setProperty("--wipe-y", (r.top+r.height/2)+"px");
      root.classList.add("switching-skin");
      closeMenu(true);
      var transition = document.startViewTransition(function(){
        redispatch = true;
        try{ button.click(); }finally{ redispatch=false; }
      });
      change=transition;
      transition.finished.finally(function(){
        if(change!==transition) return;
        root.classList.remove("switching-skin");
        root.style.removeProperty("--wipe-x");
        root.style.removeProperty("--wipe-y");
        change=null;
      });
    },true);
  }

  // 记录操作前的高度，控件增减时让相邻区域跟着移动。连续点按从当前高度接上。
  var changing = new WeakMap();
  shell.addEventListener("click",function(e){
    if (reduced.matches || !shell.animate || !e.target.closest("[data-op],[data-dist],#calcBtn,#run")) return;
    var items = [];
    var form = shell.querySelector("#opsArea,#paramArea");
    if (form && e.target.closest("[data-op],[data-dist]")) items.push(form);
    if (result && matchMedia("(min-width:851px)").matches) items.push(result.closest(".card"));
    changing.set(e,items.filter(Boolean).map(function(el){return [el,el.offsetHeight];}));
  },true);
  shell.addEventListener("click",function(e){
    var items = changing.get(e);
    if (!items) return;
    items.forEach(function(pair){
      var el = pair[0], before = pair[1];
      var previous = active.get(el);
      if (previous) previous.cancel();
      var after = el.offsetHeight;
      if (Math.abs(after-before) < 2 || Math.max(after,before) > innerHeight) return;
      play(el,[{height:before+"px",overflow:"clip"},{height:after+"px",overflow:"clip"}],280);
    });
  });

  // 同组按钮的底色滑向新选项，不移动文字和焦点。
  var startRect = new WeakMap();
  shell.addEventListener("click",function(e){
    if (!canMoveMarker || reduced.matches) return;
    var next = e.target.closest("button.chip");
    if (!next || next.matches(".on,.is-active")) return;
    var current = next.parentElement.querySelector("button.chip:is(.on,.is-active)");
    if (!current) return;
    startRect.set(e,current.getBoundingClientRect());
  },true);
  shell.addEventListener("click",function(e){
    var from = startRect.get(e);
    if (!from) return;
    var next = e.target.closest("button.chip");
    if (!next || !next.isConnected || !next.matches(".on,.is-active")) return;
    var to = next.getBoundingClientRect();
    if (!to.width || Math.abs(to.top-from.top)>to.height/2) return;
    next.classList.add("sliding");
    var motion = play(next,[
      {transform:"translateX("+(from.left-to.left)+"px) scaleX("+from.width/to.width+")",opacity:.58},
      {transform:"none",opacity:1}
    ],270,{pseudoElement:"::after"});
    function finish(){
      if (!active.has(next) || active.get(next) === motion) next.classList.remove("sliding");
    }
    if (motion) motion.finished.then(finish,finish); else finish();
  });

  var result = document.getElementById("out");
  function showOnSmallScreen(){
    if (!matchMedia("(max-width:850px)").matches || shell.classList.contains("transform-page") ||
        result.querySelector(".empty") || shell.querySelector("input[aria-invalid=true]:focus")) return;
    var panel = result.closest(".card");
    if (!panel) return;
    var box = panel.getBoundingClientRect();
    if (box.bottom > innerHeight && box.top > 135) {
      panel.scrollIntoView({block:box.height > innerHeight-135 ? "start" : "nearest",behavior:reduced.matches ? "instant" : "smooth"});
    }
  }
  function reveal(element){
    play(element,[{opacity:.3,transform:"translateY(7px)"},{opacity:1,transform:"none"}],290);
  }
  if (window.MutationObserver) {
    var parameters = document.getElementById("paramArea");
    if (parameters) new MutationObserver(function(){reveal(parameters.querySelector(".chips"));}).observe(parameters,{childList:true});
    if (result) {
      var last = 0;
      new MutationObserver(function(){
        var previous = active.get(result);
        if (!result.childElementCount){if (previous) previous.cancel();return;}
        showOnSmallScreen();
        var now = performance.now();
        if (now - last > 160 || !shell.classList.contains("transform-page")) reveal(result);
        last = now;
      }).observe(result,{childList:true});
    }
  }
  shell.addEventListener("click",function(e){
    var b = e.target.closest("#calcBtn,#run,#dim2,#dim3,#geoMode");
    if (!b || (result && result.querySelector(".msgerr"))) return;
    var canvas = shell.querySelector(b.id === "geoMode" ? "#geo3d" : "canvas");
    if (canvas) play(canvas,[{opacity:.6},{opacity:1}],360);
  });
})();
