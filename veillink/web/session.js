import {pack,unpack,gather,mediaSDP,stereoSDP,newId,checkCode} from "./pair.js";

const timeout="直连未成功。请确认双方在同一局域网、允许本地网络访问，检查访客网络隔离。也可在接收端指定本机内网 IP 后重新生成邀请。";
export const stopTracks=stream=>stream?.getTracks().forEach(t=>t.stop());

export function videoConstraints(settings) {
  const camera=settings.camera;
  const source=["user","environment"].includes(camera)?{facingMode:{ideal:camera}}:{deviceId:{exact:camera}};
  const w=settings.width, h=Math.round(w*9/16);
  return {...source,...(w?{width:{ideal:w},height:{ideal:h}}:{}),frameRate:{ideal:settings.rate,max:settings.rate}};
}
function soundConstraints({mic,voice}) {
  return {channelCount:{ideal:voice?1:2},sampleRate:{ideal:48000},echoCancellation:voice,
    autoGainControl:voice,noiseSuppression:voice,...(mic?{deviceId:{exact:mic}}:{})};
}
function bundledVideo(sender,settings) {
  if (!sender?.getParameters || !sender.setParameters) return;
  const params=sender.getParameters();
  if (!params.encodings?.length) return;
  const w=settings.width || 1280;
  const mbits=w>2560?23:w>1920?14:w>1280?8:w>854?4:2;
  params.encodings[0].maxBitrate=Math.round(mbits*1e6*Math.min(2,Math.max(0.65,settings.rate/30)));
  // Adapt resolution under load before dropping tracking frames.
  params.degradationPreference="maintain-framerate";
  sender.setParameters(params).catch(()=>{});
}
async function localMedia(pc,desc,channels) {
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
function soundChannels(track) {
  return Math.min(2,Math.max(0,track?.getSettings().channelCount || 0));
}
function makeTrackInfo(stream) {
  const video=stream.getVideoTracks()[0], audio=stream.getAudioTracks()[0];
  return {video:!!video?.enabled,audio:!!audio?.enabled,channels:soundChannels(audio),
    fps:Math.round(video?.getSettings().frameRate || 30)};
}

export class Link {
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
    if (sending) {
      this.pc.ondatachannel=e=>this.channel(e.channel);
    } else {
      this.channel(this.pc.createDataChannel("VeilLink/1"));
      this.pc.ontrack=e=>{
        const t=e.track;
        if (this.closed || this.stream.getTracks().some(x=>x.kind===t.kind)) {t.stop();return;}
        this.stream.addTrack(t);
        // Request a small playout buffer on fast LANs. Engines can raise it
        // for jitter or ignore the hint entirely.
        try{if("jitterBufferTarget" in e.receiver)e.receiver.jitterBufferTarget=t.kind==="audio"?20:30;}catch{}
        t.onended=()=>this.fail("对方停止了传输。");
        t.onmute=t.onunmute=()=>{if(this.started&&!this.closed)this.handlers.tracks(this.stream,this.info);};
      };
    }
  }
  async invite(lanIP){
    this.id=newId();
    return pack(await gather(this.pc,await this.pc.createOffer()),this.id,lanIP);
  }
  async reply(invite) {
    this.id=invite.id;
    await this.pc.setRemoteDescription(invite.description);
    return pack(await gather(this.pc,await this.pc.createAnswer()),this.id);
  }
  async accept(text) {
    const reply=unpack(text,"R",this.id);
    await this.pc.setRemoteDescription(reply.description);
    if (!this.live) this.deadline=setTimeout(()=>this.fail(timeout),20000);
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
    const pc=this.pc;
    if (m.type==="offer" && !this.sending && !this.started) {
      this.setInfo(m.info);
      const sdp=mediaSDP(m.sdp,pc.remoteDescription.sdp);
      await pc.setRemoteDescription({type:"offer",sdp:this.info.channels===2?stereoSDP(sdp):sdp});
      const answer=await localMedia(pc,await pc.createAnswer(),this.info.channels);
      if (this.closed)return;
      this.started=true;
      this.send({type:"answer",sdp:mediaSDP(answer,pc.localDescription.sdp)});
      this.handlers.tracks(this.stream,this.info);
    } else if(m.type==="answer" && this.sending && pc.signalingState==="have-local-offer"){
      const sdp=mediaSDP(m.sdp,pc.remoteDescription.sdp);
      await pc.setRemoteDescription({type:"answer",sdp:this.info.channels===2?stereoSDP(sdp):sdp});
      if(this.closed)return;
      clearTimeout(this.deadline);
      this.started=true;
      bundledVideo(this.videoSender,this.settings);
      this.handlers.tracks(this.stream,this.info);
    } else if(m.type==="state" && !this.sending && this.started){
      this.setInfo(m.info);
      this.handlers.tracks(this.stream,this.info);
    }
  }
  setInfo({video,audio,channels,fps}) {
    if(typeof video!=="boolean" || typeof audio!=="boolean" || ![0,1,2].includes(channels) ||
       !Number.isInteger(fps) || fps<1 || fps>480) throw Error();
    this.info={video,audio,channels,fps};
  }
  async start(settings){
    if (!this.sending || !this.live || this.started || this.closed || this.acquiring)return;
    if (!settings.video && !settings.audio) throw Error("请先选择摄像头或麦克风。");
    this.acquiring=true;
    let media;
    try{
      media=await navigator.mediaDevices.getUserMedia({
        video:settings.video?videoConstraints(settings):false,audio:settings.audio?soundConstraints(settings):false
      });
    } finally {this.acquiring=false;}
    if (this.closed) {stopTracks(media);return;}
    this.stream=media;
    this.settings=settings;
    try {
      for(const track of media.getTracks()){
        track.onended=()=>this.fail("采集设备已断开，传输已停止。");
        if (track.kind==="video" && "contentHint" in track) track.contentHint="motion";
        // Sending never subscribes to media from the receiving machine.
        const transceiver=this.pc.addTransceiver(track,{direction:"sendonly",streams:[media]});
        if (track.kind==="video") this.videoSender=transceiver.sender;
      }
      this.info=makeTrackInfo(media);
      const offer=await localMedia(this.pc,await this.pc.createOffer(),this.info.channels);
      if (this.closed)return;
      this.send({type:"offer",info:this.info,sdp:mediaSDP(offer,this.pc.localDescription.sdp)});
      this.deadline=setTimeout(()=>this.fail("接收端没有响应，已停止采集。"),15000);
    } catch(e) { this.fail("无法启动传输，已停止采集。请改用较低的画质再试。"); }
  }
  toggle(kind) {
    if(!this.sending || !this.started || this.closed)return;
    const t=this.stream.getTracks().find(x=>x.kind===kind);
    if(!t)return;
    t.enabled=!t.enabled;
    this.update();
  }
  update(){
    this.info=makeTrackInfo(this.stream);
    this.send({type:"state",info:this.info});
    this.handlers.tracks(this.stream,this.info);
  }
  async updateCamera(next) {
    if (!this.videoSender || this.closed || !this.started || this.switching) return;
    this.switching=true;
    const old=this.videoSender.track;
    let fresh;
    try {
      if(next.camera===this.settings.camera) {
        await old.applyConstraints(videoConstraints(next));
      } else {
        fresh=await navigator.mediaDevices.getUserMedia({video:videoConstraints(next),audio:false});
        if(this.closed){stopTracks(fresh);return;}
        const track=fresh.getVideoTracks()[0];
        track.enabled=old.enabled;
        track.contentHint="motion";
        await this.videoSender.replaceTrack(track);
        if(this.closed){stopTracks(fresh);return;}
        this.stream.removeTrack(old);this.stream.addTrack(track);
        old.onended=null;old.stop();
        track.onended=()=>this.fail("摄像头已断开，传输已停止。");
      }
      if(this.closed)return;
      this.settings=next;
      bundledVideo(this.videoSender,next);
      this.update();
    }catch(e){
      stopTracks(fresh);
      throw Error("设备无法在传输中切换到这个镜头或规格。可断开后选择再连接。");
    }finally{this.switching=false;}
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
