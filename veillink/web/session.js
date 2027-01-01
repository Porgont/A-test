import {pack,gather,mediaSDP,stereoSDP} from "./pair.js";
import {Peer,stopTracks,localMedia} from "./peer.js";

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
function soundChannels(track) {
  return Math.min(2,Math.max(0,track?.getSettings().channelCount || 0));
}
function makeTrackInfo(stream) {
  const video=stream.getVideoTracks()[0], audio=stream.getAudioTracks()[0];
  return {video:!!video?.enabled,audio:!!audio?.enabled,channels:soundChannels(audio),
    fps:Math.round(video?.getSettings().frameRate || 30)};
}

export class Sender extends Peer {
  constructor(handlers) {
    super(true,handlers);
    this.pc.ondatachannel=e=>this.channel(e.channel);
  }
  async reply(invite) {
    this.id=invite.id;
    await this.pc.setRemoteDescription(invite.description);
    return pack(await gather(this.pc,await this.pc.createAnswer()),this.id);
  }
  async negotiate(m,pc){
    if(m.type!=="answer" || pc.signalingState!=="have-local-offer")return;
    const sdp=mediaSDP(m.sdp,pc.remoteDescription.sdp);
    await pc.setRemoteDescription({type:"answer",sdp:this.info.channels===2?stereoSDP(sdp):sdp});
    if(this.closed)return;
    clearTimeout(this.deadline);
    this.started=true;
    bundledVideo(this.videoSender,this.settings);
    this.handlers.tracks(this.stream,this.info);
  }
  async start(settings){
    if (!this.live || this.started || this.closed || this.acquiring)return;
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
    if(!this.started || this.closed)return;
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
}
