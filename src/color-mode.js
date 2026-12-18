  // 所有工具共用两种配色。旧主题值和未知参数都回落到冰蓝。
  var SKINS = ["light", "dark"], saved = "light";
  function readMode(){
    try { return new URLSearchParams(location.search).get("skin") || localStorage.getItem("la-skin-v3") || "light"; }
    catch (e) { return "light"; }
  }
  saved = readMode();
  if (SKINS.indexOf(saved) < 0) saved = "light";
  var modeButton = document.getElementById("appearance");
  function applySkin(s, remember){
    if (SKINS.indexOf(s) < 0) s = "light";
    document.documentElement.setAttribute("data-skin", s);
    if (modeButton) {
      modeButton.title = s==="dark" ? "切换到浅色模式" : "切换到深色模式";
      modeButton.setAttribute("aria-label", modeButton.title);
    }
    if (remember!==false) try { localStorage.setItem("la-skin-v3", s); } catch (e) {}
    var mc = document.querySelector('meta[name="theme-color"]');
    if (mc) mc.setAttribute("content", s==="dark"?"#07152c":"#eaf2ff");
    var sb = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
    if (sb) sb.setAttribute("content", s==="dark"?"black-translucent":"default");
    repaintForMode();
  }
  if (modeButton) modeButton.addEventListener("click", function(){
    applySkin(document.documentElement.dataset.skin==="dark" ? "light" : "dark");
  });
  function resumeMode(s){
    if(SKINS.indexOf(s)<0)s="light";
    if(s!==document.documentElement.dataset.skin)applySkin(s,false);
  }
  window.addEventListener("pageshow",function(e){if(e.persisted)resumeMode(readMode());});
  window.addEventListener("storage",function(e){if(e.key==="la-skin-v3")resumeMode(e.newValue);});
