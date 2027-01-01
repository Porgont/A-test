import {Sender} from "./session.js?v=021";
import {unpack} from "./pair.js";
import {settings,config,cameras,syncSettings,zoom,hideVideo,showVideo} from "./capture.js?v=021";
import {el,text,show,warn,state,supported,PairingUI} from "./pairing-ui.js";

const ui=new PairingUI(begin,end);
const title=el("title").textContent,lead=el("lead").textContent;
let link=null,busy=false,lock=null;

function phase(next,heading,description){
  const idle=next==="idle";
  show("intro",idle);
  show("entry",idle);
  show("start",next==="paired");
  show("config",true);
  ui.phase(next,heading,description);
}
function idle(){
  state("未连接");
  phase("idle",title,lead);
  config();
  if(supported)cameras();
}
function releaseWake(){
  const old=lock;lock=null;
  if(old)old.release().catch(()=>{});
}
async function wake(){
  if (document.hidden || !link?.started || lock || !navigator.wakeLock)return;
  const active=link;
  try{
    const sentinel=await navigator.wakeLock.request("screen");
    if(link!==active || document.hidden || lock) {await sentinel.release();return;}
    lock=sentinel;sentinel.onrelease=()=>{if(lock===sentinel)lock=null;};
  }catch{}
}
function end(message=""){
  const old=link;
  link=null;busy=false;
  old?.close();
  releaseWake();hideVideo();ui.reset();
  for(const id of ["reveal","help"])el(id).close();
  for(const id of ["previewBtn","pauseAudio","pauseVideo","meter","zoomRow"])show(id,false);
  zoom(null,warn);idle();warn(message);
}
async function begin(input){
  if(link || busy || !supported)return;
  warn("");
  try{
    const invitation=unpack(input,"I");
    const peer=link=new Sender({
      paired:code=>{
        if(link!==peer)return;
        busy=false;ui.clearTicket();text("check",code);
        state("已配对","active");
        phase("paired","核对后开始发送","确认这里和电脑的核对码一致。要同时传画面和声音，请打开摄像头和麦克风，再点「开始发送」。");
        config();
      },
      tracks:(stream,info)=>{if(link===peer)onTracks(peer,stream,info);},
      end:message=>{if(link===peer)end(message);}
    });
    busy=true;ui.clearTicket();
    state("正在配对","busy");
    phase("pending","正在生成回执","正在查找局域网连接，请保持页面打开。");
    try{
      const reply=await peer.reply(invitation);
      if(link!==peer || peer.live)return;
      busy=false;
      state("等待电脑连接","busy");
      phase("reply","把回执交回电脑","在电脑客户端点「扫描回执」。也可以点下方「复制回执」，把文字粘贴到客户端，再点「连接」。");
      text("qrHint","请保持本页打开。配对后再点「开始发送」。");
      show("share",!!navigator.share && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent));
      ui.ticket(reply,"回执已复制，请在电脑客户端粘贴并连接。","回执已过期。请在电脑客户端重新生成邀请。");
    }catch(error){if(link===peer)end(error);}
  }catch(error){warn(error);}
}
function onTracks(peer,stream,info){
  const video=stream.getVideoTracks()[0],audio=stream.getAudioTracks()[0];
  const hasVideo=!!(video && info.video),hasAudio=!!(audio && info.audio);
  if(document.body.dataset.phase!=="active"){
    busy=false;
    state("发送中","active");
    phase("active","正在发送到电脑","在电脑客户端首页开启「系统相机」或「系统麦克风」，两者可同时开启。请保持本页在前台。");
    config(false,true);
    ui.measure(peer,stats=>{el("meter").querySelector("meter").value=Math.sqrt(stats.level);});
    wake();
    cameras(stream).then(()=>{if(link===peer)peer.settings.camera=el("cameraSelect").value;});
  }
  zoom(video,warn);
  if(!hasVideo || el("preview").srcObject?.getVideoTracks()[0]!==video)hideVideo();
  show("previewBtn",hasVideo);show("meter",hasAudio);
  show("pauseVideo",!!video);show("pauseAudio",!!audio);
  el("pauseVideo").setAttribute("aria-pressed",!hasVideo);
  el("pauseAudio").setAttribute("aria-pressed",!hasAudio);
  text("pauseVideo",hasVideo?"暂停画面":"继续画面");
  text("pauseAudio",hasAudio?"麦克风静音":"解除静音");
  text("coverText",hasVideo?"画面已隐藏":video?"画面已暂停":"仅传声音");
  text("coverSub",hasAudio?"麦克风已开启":audio?"麦克风已静音":"未传输声音");
}
el("helpBtn").onclick=()=>el("help").showModal();
el("share").onclick=async()=>{
  try{await navigator.share({text:el("outgoing").value});}
  catch(e){if(e.name!=="AbortError")text("tip","请改用复制回执。");}
};
for(const id of ["useAudio","useVideo"])el(id).onchange=()=>config();
el("start").onclick=async()=>{
  if(!link?.live || busy || link.started)return;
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
  if(!peer?.started)return;
  config(true,true);warn("");
  try{await peer.updateCamera(settings());}
  catch(e){if(link===peer){syncSettings(peer.settings);warn(e);}}
  finally{if(link===peer)config(false,true);}
};
el("pauseVideo").onclick=()=>link?.toggle("video");
el("pauseAudio").onclick=()=>link?.toggle("audio");
el("previewBtn").onclick=()=>{
  if(!el("preview").hidden)hideVideo();
  else if(link?.info?.video)el("reveal").showModal();
};
el("confirmPreview").onclick=()=>{
  if(link?.started && link.info.video && !document.hidden)showVideo(link.stream).catch(warn);
};
document.addEventListener("visibilitychange",()=>{
  if(document.hidden){hideVideo();el("reveal").close();releaseWake();}
  else wake();
});
window.addEventListener("keydown",e=>{
  if(e.key==="Escape" && !document.querySelector("dialog[open]"))hideVideo();
});
function openFragment(){
  const value=location.hash.slice(1);
  if(!value)return;
  history.replaceState(null,"",location.pathname+location.search);
  if(link || busy)return;
  // Pre-fill only. Opening a link can never initiate pairing or capture.
  if(supported && value.startsWith("VLW1.")){
    el("incoming").value=value.slice(0,4096);
    text("tip","已带入邀请。确认来自自己的电脑后点「生成回执」。");
    warn("");ui.validate();
  }else if(value==="receive"){
    text("tip","需要接收时，请在 Windows 客户端首页点「网页接收」。");
  }
}
idle();
if(!supported)warn(!isSecureContext?"请从工具箱的 HTTPS 链接进入网页版。":"该浏览器不支持 WebRTC。请改用新版 Chrome、Edge 或 iPhone Safari。");
openFragment();
window.addEventListener("hashchange",openFragment);
