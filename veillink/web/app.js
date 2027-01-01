import {Link} from "./session.js";
import {unpack} from "./pair.js";
import {drawCode,scan,closeReader,fromImage} from "./qr.js";
import {settings,config,cameras,syncSettings,zoom,hideVideo,quiet,showVideo,listen} from "./capture.js";
import {desktop} from "./desktop.js";

const el=id=>document.getElementById(id);
function text(id,value){ el(id).textContent=value; }
function show(id,visible){el(id).hidden=!visible;}
function state(label,type=""){text("stateText",label);el("state").dataset.type=type;}
function warn(e) {
  const reason={
    NotAllowedError:"权限未开启。请在浏览器的网站设置中允许所选设备，再重试。",
    NotFoundError:"找不到所选设备，请换一个镜头、麦克风或关闭不用的输入。",
    NotReadableError:"设备可能正被占用。请关闭其他相机或录音应用后重试。",
    OverconstrainedError:"设备不支持当前设置，请降低帧率或选择默认设备。",
    SecurityError:"浏览器阻止了采集。请在系统浏览器中用 HTTPS 打开。",
    InvalidStateError:"当前连接不可用，请重新生成邀请。"
  };
  const message=reason[e?.name] || (typeof e==="string"?e:e?.name==="Error"?e.message:"操作失败。请使用新版浏览器并重试。");
  text("alert",message);show("alert",!!message);
}
function clearTicket(){
  show("ticket",false);show("outgoing",false);
  el("outgoing").value="";el("incoming").value="";
  drawCode("",el("qr"));drawCode("",el("bigQr"));el("zoomCode").close();
  text("manual","显示文字");
}
const fragment=location.hash.slice(1);
if(fragment) history.replaceState(null,"",location.pathname+location.search);
const isMobile=/Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
let sending=!desktop && (fragment.startsWith("VLW1.") || fragment==="send" || (fragment!=="receive" && isMobile));
let link=null,busy=false,expires=0,countdown,statistics,lock,phase="",version=0;
const supported=window.isSecureContext && typeof RTCPeerConnection!=="undefined";
const onlineURL="https://cal.pugua.net/veillink/web/";

function showPhase(next){
  const prior=phase;
  phase=next;
  document.body.dataset.phase=next;
  el("role").dataset.side=sending?"send":"receive";
  // Keep the return code entry next to the invitation on wide screens.
  if(next==="invite")document.querySelector("aside").prepend(el("entry"));
  else if(el("entry").parentElement.tagName==="ASIDE")el("ticket").after(el("entry"));
  el("entry").classList.toggle("card",next==="invite");
  const pairing=next==="invite"||next==="reply",connected=next==="paired"||next==="active";
  const idle=next==="idle",pending=next==="pending";
  show("role",!desktop && idle);
  show("startPane",idle && !sending);
  show("entry",idle?sending:next==="invite");
  show("waiting",pending);
  show("ticket",pairing);
  show("connected",connected);
  show("stop",!idle);
  show("clock",pairing);
  show("start",sending && next==="paired");
  show("config",sending);
  show("output",!sending);
  show("guide",!sending && idle);
  el("sender").setAttribute("aria-pressed",sending);
  el("receiver").setAttribute("aria-pressed",!sending);
  text("stop",connected?"结束连接":"取消配对");
  text("entryTitle",sending?"读取邀请":"填入发送端的回执");
  el("scanBtn").querySelector("span").textContent=sending?"扫描邀请":"扫描回执";
  el("incoming").placeholder=sending?"粘贴接收端的邀请链接或文字":"粘贴发送端生成的整段回执";
  text("import",sending?"生成回执":"连接");
  show("import",true);
  el("import").disabled=busy || !supported;
  el("create").disabled=!supported;
  el("scanBtn").disabled=el("fileBtn").disabled=!supported || busy;
  el("incoming").disabled=!supported || busy;
  text("tip","");
  if (idle) {
    text("title",sending?"发送音视频":"接收音视频");
    text("lead",sending?"先在另一台设备选「接收」并生成邀请，再用本机扫码或粘贴。":"两台设备连上同一 Wi-Fi，手机或另一台电脑都可以发送。");
    state("未连接");config();
    if (sending)cameras();
  } else if (pending) {
    state("正在配对","busy");
    text("title","正在准备连接");
    text("lead","正在查找局域网连接，请保持页面打开。");
  } else if(pairing){
    state(sending?"等待接收端":"等待回执","busy");
    text("title",sending?"把回执交回接收端":"用发送端扫描邀请");
    text("lead",sending?"在原来的接收页点「扫描回执」，或点「复制回执」后到接收页粘贴并连接。":"用手机相机扫码，或在另一台设备的「发送」页粘贴邀请。");
    text("qrHint",sending?"保持本页打开。连接成功后再点「开始发送」。":"这是单次邀请。请勿在直播或共享屏幕中展示。");
  } else if(connected){
    const active=next==="active";
    state(active?(sending?"发送中":"接收中"):"已配对","active");
    text("title",active?(sending?"正在发送":"正在接收"):sending?"选择要发送的内容":"等待发送端开始");
    text("lead",active?(desktop?"在 VeilLink 主窗口看音量、选择输出设备。此窗口可最小化，关闭会断开。":sending?"请保持此页在前台。隐藏预览不会中断传输。":"预览与监听默认关闭。直播时请保持隐藏。"):
      sending?"确认两端核对码一致后，选择摄像头或麦克风，点「开始发送」。":"确认两端核对码一致后，在发送端点「开始发送」。");
    if(!active)text("tip","");
  }
  // Move only the captions and tools. QR modules and live frames stay still.
  if(prior && !document.hidden && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const ids=idle?(sending?["entry","config"]:["startPane","guide"]):pairing?["entry","copyBtn"]:["title","lead"];
    for(const id of ids) {
      const node=el(id);
      if(node.hidden)continue;
      node.getAnimations?.().filter(a=>a.id==="appear").forEach(a=>a.cancel());
      node.animate?.([{opacity:.35,transform:"translateY(6px)"},{opacity:1,transform:"none"}],
        {id:"appear",duration:210,easing:"cubic-bezier(.2,.72,.24,1)"});
    }
  }
}

function releaseWake(){
  const old=lock;lock=null;
  if(old)old.release().catch(()=>{});
}
async function wake(){
  if (document.hidden || !sending || !link?.started || lock || !navigator.wakeLock)return;
  const active=link;
  try{
    const sentinel=await navigator.wakeLock.request("screen");
    if(link!==active || document.hidden || lock) {await sentinel.release();return;}
    lock=sentinel;sentinel.onrelease=()=>{if(lock===sentinel)lock=null;};
  }catch{}
}
function end(message=""){
  version++;
  const old=link;
  link=null;busy=false;expires=0;
  old?.close();
  desktop?.stop();
  clearInterval(countdown);clearInterval(statistics);
  closeReader();releaseWake();quiet();hideVideo();clearTicket();
  for(const id of ["reveal","help"])el(id).close();
  for(const id of ["previewBtn","listenBtn","pauseAudio","pauseVideo","meter","zoomRow"])show(id,false);
  for(const id of ["size","fps","bitrate"])text(id,"—");
  text("check","");text("detail","");zoom(null,warn);
  showPhase("idle");warn(message);
}
function startClock() {
  expires=Date.now()+300000;
  const tick=()=>{
    const n=Math.ceil((expires-Date.now())/1000);
    if(n<=0){end("邀请已过期。请在接收端重新生成。");return;}
    text("clock",Math.floor(n/60)+":"+String(n%60).padStart(2,"0"));
  };
  clearInterval(countdown);countdown=setInterval(tick,1000);tick();
}
function ticket(code) {
  const base=desktop?onlineURL:new URL(location.pathname,location.origin).href;
  const value=sending?code:base+"#"+code;
  el("outgoing").value=value;
  el("copyBtn").querySelector("span").textContent=sending?"复制回执":"复制邀请";
  show("share",sending && !!navigator.share && isMobile);
  try {drawCode(value,el("qr"));show("enlarge",true);}
  catch{ show("enlarge",false);show("outgoing",true); }
  el("incoming").value="";
  busy=false;showPhase(sending?"reply":"invite");startClock();
}
function onPaired(code){
  clearInterval(countdown);closeReader();clearTicket();
  busy=false;
  text("check",code);
  if(desktop)desktop.begin(error=>end(error));
  showPhase("paired");
}
async function report(peer) {
  if (link!==peer || !peer.started || peer.reporting || (document.hidden && !desktop))return;
  peer.reporting=true;
  try{
    const stats=await peer.stats();
    if(link!==peer)return;
    const {video,audio,channels}=peer.info;
    const first=peer.stream.getVideoTracks()[0]?.getSettings();
    const w=stats.width||first?.width,h=stats.height||first?.height;
    text("size",video && w && h?w+" × "+h:"—");
    text("fps",video && stats.fps?Math.round(stats.fps)+" fps":"—");
    text("bitrate",stats.rate>=1000?(stats.rate/1000).toFixed(1)+" Mbps":stats.rate?stats.rate+" kbps":"—");
    const items=[];
    if(stats.rtt!==null)items.push("往返 "+stats.rtt+" ms");
    if(video && !sending)items.push("丢帧 "+stats.dropped);
    if(audio)items.push(channels===2?"采集双声道":channels===1?"采集单声道":"正在传声");
    text("detail",items.join("  ·  "));
    el("meter").querySelector("meter").value=audio?Math.sqrt(stats.level):0;
    desktop?.stats(stats.rtt);
  } catch{}finally{peer.reporting=false;}
}
function onTracks(stream,info){
  const peer=link;
  if(!peer || peer.closed)return;
  const video=stream.getVideoTracks()[0],audio=stream.getAudioTracks()[0];
  const hasVideo=!!(video && info.video && (sending || !video.muted));
  const hasAudio=!!(audio && info.audio && (sending || !audio.muted));
  const first=phase!=="active";
  if(first){
    busy=false;showPhase("active");
    config(false,true);
    statistics=setInterval(()=>report(peer),1000);
    report(peer);wake();
  }
  if(sending) {
    if(first)cameras(stream).then(()=>{if(link===peer)peer.settings.camera=el("cameraSelect").value;});
    zoom(video,warn);
  }
  if (!hasVideo)hideVideo();
  else if (el("preview").srcObject && el("preview").srcObject.getVideoTracks()[0]!==video) {
    hideVideo();
  }
  if (!hasAudio)quiet();
  show("previewBtn",!desktop && hasVideo);
  show("listenBtn",!desktop && !sending && hasAudio);
  show("meter",hasAudio && !desktop);
  show("pauseVideo",sending && !!video);show("pauseAudio",sending && !!audio);
  el("pauseVideo").setAttribute("aria-pressed",!hasVideo);
  el("pauseAudio").setAttribute("aria-pressed",!hasAudio);
  text("pauseVideo",hasVideo?"暂停画面":"继续画面");
  text("pauseAudio",hasAudio?"麦克风静音":"解除静音");
  text("coverText",hasVideo?"画面已隐藏":video?"画面已暂停":"仅传声音");
  text("coverSub",hasAudio?(sending?"麦克风已开启":desktop?"音频已接入客户端":"收到音频，本机未自动外放"):audio?"麦克风已静音":"未传输声音");
  if(desktop)desktop.tracks(hasVideo?video:null,hasAudio?audio:null,info);
}
function createLink(){
  const peer=new Link(sending,{
    paired:code=>{if(link===peer)onPaired(code);},
    tracks:(stream,info)=>{if(link===peer)onTracks(stream,info);},
    end:message=>{if(link===peer)end(message);}
  });
  return link=peer;
}
async function begin(input) {
  if(busy || !supported || link?.live)return;
  warn("");closeReader();
  const rev=version;
  try{
    const invite=sending?unpack(input,"I"):null;
    if(!sending && link) {
      unpack(input,"R",link.id);
      if(Date.now()>=expires){end("邀请已过期，请重新生成。");return;}
      busy=true;
      const peer=link;
      await peer.accept(input);
      if(link===peer && !peer.live){showPhase("pending");clearTicket();}
    }else{
      busy=true;showPhase("pending");
      const peer=createLink();
      const result=await (sending?peer.reply(invite):peer.invite(el("lanIP").value.trim()));
      if(link===peer && !peer.live)ticket(result);
    }
  }catch(e){
    if(rev!==version)return;
    if(busy)end();
    warn(e);
  }
}
el("stop").onclick=()=>end();
el("create").onclick=()=>begin("");
el("import").onclick=()=>begin(el("incoming").value);
el("incoming").onkeydown=e=>{if(e.key==="Enter" && (e.ctrlKey||e.metaKey))el("import").click();};
el("incoming").oninput=()=>warn("");
el("scanBtn").onclick=()=>scan(code=>begin(code),warn);
el("fileBtn").onclick=()=>el("image").click();
el("image").onchange=async e=>{
  const file=e.target.files[0],rev=version;e.target.value="";
  if(!file)return;
  try {const code=await fromImage(file);if(rev===version)begin(code);}
  catch(error){if(rev===version)warn(error);}
};
el("helpBtn").onclick=()=>el("help").showModal();
el("enlarge").onclick=()=>{drawCode(el("outgoing").value,el("bigQr"));el("zoomCode").showModal();};
el("zoomCode").onclose=()=>drawCode("",el("bigQr"));
el("manual").onclick=()=>{
  const out=el("outgoing");out.hidden=!out.hidden;
  text("manual",out.hidden?"显示文字":"收起文字");
  if(!out.hidden)out.select();
};
el("copyBtn").onclick=async()=>{
  const out=el("outgoing"),rev=version;
  try{
    await navigator.clipboard.writeText(out.value);
    if(rev===version && out.value)text("tip",sending?"回执已复制，请在原接收页粘贴。":"邀请已复制，请交给自己的发送设备。");
  }catch{
    if(rev!==version || !out.value)return;
    show("outgoing",true);text("manual","收起文字");out.select();
    text("tip","请手动复制上面的配对信息。");
  }
};
el("share").onclick=async()=>{
  try{await navigator.share({text:el("outgoing").value});}
  catch(e){if(e.name!=="AbortError")text("tip","请改用复制回执。");}
};
for(const id of ["receiver","sender"]){
  el(id).onclick=()=>{
    if(link || desktop || sending===(id==="sender"))return;
    sending=id==="sender";
    end();
    if(!supported)unsupported();
  };
}
for(const id of ["useAudio","useVideo"])el(id).onchange=()=>config();
el("start").onclick=async()=>{
  if(!link?.live || busy || !sending || link.started)return;
  const peer=link;
  warn("");busy=true;config(true);
  text("tip","请允许访问选择的设备…");
  try{
    if(!navigator.mediaDevices?.getUserMedia)throw Error("请在系统浏览器中用 HTTPS 打开本页面。");
    await peer.start(settings());
  }catch(e){
    if(link!==peer)return;
    busy=false;config();text("tip","");warn(e);
  }
};
for(const id of ["cameraSelect","res","rate"])el(id).onchange=async()=>{
  const peer=link;
  if(!peer?.started || !sending)return;
  config(true,true);warn("");
  try{await peer.updateCamera(settings());}
  catch(e){if(link===peer){syncSettings(peer.settings);warn(e);}}
  finally{if(link===peer)config(false,true);}
};
el("pauseVideo").onclick=()=>link?.toggle("video");
el("pauseAudio").onclick=()=>link?.toggle("audio");
el("previewBtn").onclick=()=>{
  if(!el("preview").hidden)hideVideo();
  else if(!desktop && link?.info?.video)el("reveal").showModal();
};
el("confirmPreview").onclick=()=>{
  if(link?.started && link.info.video && !desktop && !document.hidden)showVideo(link.stream).catch(warn);
};
el("listenBtn").onclick=()=>{
  if(link?.started && link.info.audio && !desktop && !sending) listen(link.stream).catch(warn);
};
document.addEventListener("visibilitychange",()=>{
  if(document.hidden){hideVideo();quiet();closeReader();el("reveal").close();releaseWake();}
  else{wake();if(!link?.live && expires && phase!=="idle" && Date.now()>expires)end("配对已过期，请重新生成邀请。");}
});
window.addEventListener("pagehide",()=>end());
window.addEventListener("keydown",e=>{
  if(e.key==="Escape" && !document.querySelector("dialog[open]")){hideVideo();quiet();}
});
function unsupported(){
  warn(!isSecureContext?"请从工具箱的 HTTPS 链接进入网页版。":"该浏览器不支持 WebRTC。请改用新版 Chrome、Edge 或 iPhone Safari。");
}
if(desktop){
  document.body.classList.add("native");
  text("outputTitle","连接 Windows 设备");
  text("startHint","邀请会附带本机内网地址。可展开下方设置切换网卡。");
  text("outputHint","在主窗口按需开启「系统相机」或「系统麦克风」。请保持本窗口打开，可最小化。断开后黑屏静音，紧急切断会锁定接收。");
}
showPhase("idle");
if(!supported)unsupported();
else if(!desktop) {
  function openFragment(value) {
    if(link || busy || (!value.startsWith("VLW1.") && !["send","receive"].includes(value)))return;
    // A link can populate an invitation, never initiate a connection or capture.
    sending=value!=="receive";
    end();
    if(value.startsWith("VLW1.")){
      el("incoming").value=value.slice(0,4096);
      text("tip","已带入邀请。确认来自自己的设备后点「生成回执」。");
    }
  }
  window.addEventListener("hashchange",()=>{
    const next=location.hash.slice(1);
    history.replaceState(null,"",location.pathname+location.search);
    openFragment(next);
  });
  if(fragment.startsWith("VLW1."))openFragment(fragment);
}
