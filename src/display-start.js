// 在第一帧前读取偏好，跨页面切换时不闪白。存储受限时使用默认值。
(function(){
  try{
    var root=document.documentElement;
    var mode=new URLSearchParams(location.search).get("skin") || localStorage.getItem("la-skin-v3");
    if(mode==="dark"&&root.hasAttribute("data-skin"))root.dataset.skin="dark";
    if(localStorage.getItem("conium.corners.v1")==="square")root.dataset.corners="square";
  }catch(e){}
})();
