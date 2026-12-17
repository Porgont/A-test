  // 所有工具共用两种配色。旧主题值和未知参数都回落到冰蓝。
  var SKINS = ["light", "dark"], saved = "light";
  function readMode(){
    try { return new URLSearchParams(location.search).get("skin") || localStorage.getItem("la-skin-v3") || "light"; }
    catch (e) { return "light"; }
  }
  saved = readMode();
  if (SKINS.indexOf(saved) < 0) saved = "light";
  function applySkin(s, remember){
    if (SKINS.indexOf(s) < 0) s = "light";
    document.documentElement.setAttribute("data-skin", s);
    Array.prototype.forEach.call(document.querySelectorAll("#skins button"), function(b){
      var on = b.getAttribute("data-skin-set") === s;
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", String(on));
      if (on) {
        var label=document.getElementById("skinName"),trigger=document.querySelector("#appearance summary");
        if(label)label.textContent=b.textContent;
        if(trigger)trigger.setAttribute("aria-label","选择外观，当前为"+b.textContent);
      }
    });
    if (remember!==false) try { localStorage.setItem("la-skin-v3", s); } catch (e) {}
    var mc = document.querySelector('meta[name="theme-color"]');
    if (mc) mc.setAttribute("content", s==="dark"?"#07152c":"#eaf2ff");
    var sb = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
    if (sb) sb.setAttribute("content", s==="dark"?"black-translucent":"default");
    repaintForMode();
  }
  Array.prototype.forEach.call(document.querySelectorAll("#skins button"), function(b){
    b.addEventListener("click", function(){applySkin(b.getAttribute("data-skin-set"));});
  });
  function resumeMode(s){
    if(SKINS.indexOf(s)<0)s="light";
    if(s!==document.documentElement.dataset.skin)applySkin(s,false);
  }
  window.addEventListener("pageshow",function(e){if(e.persisted)resumeMode(readMode());});
  window.addEventListener("storage",function(e){if(e.key==="la-skin-v3")resumeMode(e.newValue);});
