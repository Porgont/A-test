import {checkCode,stereoSDP} from "./pair.js";

export const timeout="直连未成功。请确认设备在同一局域网并允许本地网络访问。配对超时可在 Windows 客户端指定电脑的内网 IP，再生成邀请。";
export const stopTracks=stream=>stream?.getTracks().forEach(t=>t.stop());

export async function localMedia(pc,desc,channels) {
  if(channels===2){
    const adjusted=stereoSDP(desc.sdp);
    if(adjusted!==desc.sdp){
      // Some engines require an unmodified local description. Retain the
      // working transport and let them negotiate audio using their defaults.
      try{await pc.setLocalDescription({type:desc.type,sdp:adjusted});return adjusted;}
      catch(e){if(pc.signalingState==="closed")throw e;}
    }
  }
  await pc.setLocalDescription(desc);
  return desc.sdp;
}

/** Shared transport only. Each side installs its own negotiation and track handlers. */
export class Peer {
  constructor(sending,handlers) {
    this.sending=sending;
    this.handlers=handlers;
    this.pc=new RTCPeerConnection({iceServers:[],bundlePolicy:"max-bundle",iceCandidatePoolSize:0});
    this.stream=new MediaStream();
    this.live=false;
    this.closed=false;
    this.started=false;
    this.chain=Promise.resolve();
    this.pc.onconnectionstatechange=this.pc.oniceconnectionstatechange=()=>{
      const states=[this.pc.connectionState,this.pc.iceConnectionState];
      if (states.includes("failed")) this.fail(timeout);
      else if (states.includes("disconnected") || states.includes("closed"))
        this.fail("网络已断开，采集和输出已停止。请重新配对。");
    };
  }
  channel(dc) {
    if (this.dc || dc.label!=="VeilLink/1" || this.closed) {dc.close();return;}
    this.dc=dc;
    dc.onclose=()=>this.fail("对方已断开，音视频已停止。");
    dc.onerror=()=>this.fail("连接中断，请重新配对。");
    dc.onmessage=e=>{
      this.chain=this.chain.then(()=>this.message(e.data)).catch(()=>this.fail("协商音视频失败。请更新浏览器或重新配对。"));
    };
    dc.onopen=async()=>{
      if (this.closed)return;
      clearTimeout(this.deadline);
      this.live=true;
      try{
        const code=await checkCode(this.pc);
        if (!this.closed) this.handlers.paired(code);
      }catch{this.fail("无法验证连接，请重新配对。");}
    };
  }
  send(obj) {
    if (this.closed || this.dc?.readyState!=="open") return false;
    this.dc.send(JSON.stringify(obj));
    return true;
  }
  fail(text) { if (!this.closed){this.close();this.handlers.end(text);} }
  async message(raw) {
    if (this.closed || !this.live)return;
    if (typeof raw!=="string" || raw.length>65000) throw Error();
    const m=JSON.parse(raw);
    if (m.type==="bye") {this.fail("对方已结束连接。");return;}
    await this.negotiate(m,this.pc);
  }
  async stats(){
    const result={width:0,height:0,fps:0,rate:0,level:0,dropped:0,rtt:null};
    let bytes=0,frames=0;
    const measureAudio=r=>{
      if(!this.info.audio)return;
      result.level=Math.max(result.level,r.audioLevel||0);
      const energy=r.totalAudioEnergy,seconds=r.totalSamplesDuration;
      if(Number.isFinite(energy) && Number.isFinite(seconds)){
        const last=this.audioSample;
        if(last && seconds>last.seconds && energy>last.energy)
          result.level=Math.max(result.level,Math.sqrt((energy-last.energy)/(seconds-last.seconds)));
        this.audioSample={energy,seconds};
      }
    };
    const reports=await this.pc.getStats();
    const kind=this.sending?"outbound-rtp":"inbound-rtp";
    reports.forEach(r=>{
      if (r.type==="candidate-pair" && r.state==="succeeded" && r.nominated && Number.isFinite(r.currentRoundTripTime))result.rtt=Math.round(r.currentRoundTripTime*1000);
      if (this.sending && r.type==="media-source" && r.kind==="audio")measureAudio(r);
      if (r.type!==kind)return;
      bytes+=(this.sending?r.bytesSent:r.bytesReceived)||0;
      if ((r.kind||r.mediaType)==="audio" && !this.sending)measureAudio(r);
      if ((r.kind||r.mediaType)==="video"){
        result.width=r.frameWidth||0;result.height=r.frameHeight||0;
        result.fps=r.framesPerSecond||0;
        result.dropped=r.framesDropped||0;
        frames+=r.framesEncoded||r.framesDecoded||0;
      }
    });
    const now=performance.now();
    if(this.last){
      const elapsed=Math.max(.1,(now-this.last.now)/1000);
      result.rate=Math.max(0,Math.round((bytes-this.last.bytes)*8/(elapsed*1000)));
      if(!result.fps)result.fps=Math.max(0,Math.round((frames-this.last.frames)/elapsed));
    }
    this.last={now,bytes,frames};
    return result;
  }
  close(){
    if(this.closed)return;
    try{this.send({type:"bye"});}catch{}
    this.closed=true;this.live=false;
    clearTimeout(this.deadline);
    stopTracks(this.stream);
    try{this.dc?.close();}catch{}
    this.pc.close();
  }
}
