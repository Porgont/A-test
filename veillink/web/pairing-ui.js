import {drawCode,scan,closeReader,fromImage} from "./qr.js";

export const el=id=>document.getElementById(id);
export function text(id,value){ el(id).textContent=value; }
export function show(id,visible){el(id).hidden=!visible;}
export function state(label,type=""){text("stateText",label);el("state").dataset.type=type;}
export function warn(e) {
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
export const supported=window.isSecureContext && typeof RTCPeerConnection!=="undefined";

// Pairing controls are shared by two separate entry points. Only the packaged
// Windows page can issue invitations and handle incoming media.
export class PairingUI {
  constructor(submit,stop){
    this.sequence=0;
    this.stop=stop;
    this.expires=0;
    el("stop").onclick=()=>stop();
    el("import").onclick=()=>submit(el("incoming").value);
    el("incoming").onkeydown=e=>{
      if(e.key==="Enter" && (e.ctrlKey||e.metaKey)){e.preventDefault();el("import").click();}
    };
    el("incoming").oninput=()=>{warn("");text("tip","");this.validate();};
    el("scanBtn").onclick=()=>scan(submit,warn);
    el("fileBtn").onclick=()=>el("image").click();
    el("image").onchange=async e=>{
      const file=e.target.files[0],rev=this.sequence;e.target.value="";
      if(!file)return;
      try {
        const code=await fromImage(file);
        if(rev===this.sequence)submit(code);
      }catch(error){if(rev===this.sequence)warn(error);}
    };
    el("enlarge").onclick=()=>{drawCode(el("outgoing").value,el("bigQr"));el("zoomCode").showModal();};
    el("zoomCode").onclose=()=>drawCode("",el("bigQr"));
    el("manual").onclick=()=>{
      const out=el("outgoing");out.hidden=!out.hidden;
      text("manual",out.hidden?"显示文字":"收起文字");
      if(!out.hidden)out.select();
    };
    el("copyBtn").onclick=async()=>{
      const out=el("outgoing"),rev=this.sequence;
      try{
        await navigator.clipboard.writeText(out.value);
        if(rev===this.sequence && out.value)text("tip",this.copied);
      }catch{
        if(rev!==this.sequence || !out.value)return;
        show("outgoing",true);text("manual","收起文字");out.select();
        text("tip","请手动复制上面的配对信息。");
      }
    };
    document.addEventListener("visibilitychange",()=>{
      if(document.hidden)closeReader();
      else if(this.expired())stop(this.expiredText);
    });
    window.addEventListener("pagehide",()=>stop());
    this.validate();
  }
  validate(){
    el("import").disabled=!supported || !el("incoming").value.trim();
    el("scanBtn").disabled=el("fileBtn").disabled=el("incoming").disabled=!supported;
  }
  phase(next,title,lead){
    const prior=document.body.dataset.phase;
    document.body.dataset.phase=next;
    const pending=next==="pending",paired=next==="paired" || next==="active";
    const ticket=next==="invite" || next==="reply";
    document.querySelector(".bar").hidden=next==="idle";
    show("connected",paired);show("waiting",pending);
    show("ticket",ticket);show("clock",ticket);
    show("stop",next!=="idle");text("stop",paired?"结束连接":"取消配对");
    text("tip","");text("title",title);text("lead",lead);
    this.validate();
    if(prior && prior!==next && !document.hidden && !matchMedia("(prefers-reduced-motion: reduce)").matches){
      // Motion is limited to captions. Leave QR pixels and the privacy cover stationary.
      for(const node of [el("title"),el("lead")]){
        node.getAnimations?.().filter(a=>a.id==="appear").forEach(a=>a.cancel());
        node.animate?.([{opacity:.35,transform:"translateY(6px)"},{opacity:1,transform:"none"}],
          {id:"appear",duration:210,easing:"cubic-bezier(.2,.72,.24,1)"});
      }
    }
  }
  ticket(value,copied,expiredText){
    this.copied=copied;this.expiredText=expiredText;
    el("outgoing").value=value;
    try {drawCode(value,el("qr"));show("enlarge",true);}
    catch{show("enlarge",false);show("outgoing",true);text("manual","收起文字");}
    el("incoming").value="";
    this.validate();
    this.expires=Date.now()+300000;
    const tick=()=>{
      const n=Math.ceil((this.expires-Date.now())/1000);
      if(n<=0){this.stop(expiredText);return;}
      text("clock",Math.floor(n/60)+":"+String(n%60).padStart(2,"0"));
    };
    clearInterval(this.countdown);this.countdown=setInterval(tick,1000);tick();
  }
  expired(){return this.expires>0 && Date.now()>=this.expires;}
  clearTicket(){
    this.sequence++;
    clearInterval(this.countdown);this.expires=0;
    closeReader();
    show("ticket",false);show("outgoing",false);
    el("outgoing").value="";el("incoming").value="";
    drawCode("",el("qr"));drawCode("",el("bigQr"));el("zoomCode").close();
    text("manual","显示文字");
  }
  reset(){
    this.clearTicket();
    this.peer=null;clearInterval(this.statistics);
    for(const id of ["size","fps","bitrate"])text(id,"—");
    text("check","");text("detail","");
  }
  measure(peer,onStats){
    clearInterval(this.statistics);
    this.peer=peer;
    const report=async()=>{
      if(this.peer!==peer || !peer.started || peer.reporting || (document.hidden && peer.sending))return;
      peer.reporting=true;
      try{
        const stats=await peer.stats();
        if(this.peer!==peer)return;
        const {video,audio,channels}=peer.info;
        const first=peer.stream.getVideoTracks()[0]?.getSettings();
        const w=stats.width||first?.width,h=stats.height||first?.height;
        text("size",video && w && h?w+" × "+h:"—");
        text("fps",video && stats.fps?Math.round(stats.fps)+" fps":"—");
        text("bitrate",stats.rate>=1000?(stats.rate/1000).toFixed(1)+" Mbps":stats.rate?stats.rate+" kbps":"—");
        const items=[];
        if(stats.rtt!==null)items.push("往返 "+stats.rtt+" ms");
        if(video && !peer.sending)items.push("丢帧 "+stats.dropped);
        if(audio)items.push(channels===2?"采集双声道":channels===1?"采集单声道":"正在传声");
        text("detail",items.join("  ·  "));
        onStats(stats);
      }catch{}finally{peer.reporting=false;}
    };
    this.statistics=setInterval(report,1000);report();
  }
}
