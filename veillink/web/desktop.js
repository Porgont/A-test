// The Windows receiver loads the packaged files into a local WebView2 mapped
// origin. Public pages cannot connect to the desktop or request shared memory.
const native=location.origin==="https://receiver.veillink.invalid" && window.chrome?.webview;
const audioSlot=4096, audioSlots=8;
export const desktop=native?createDesktop():null;

function createDesktop(){
  let videoBytes,audioBytes,reader,ctx,source,node,sink,canvas,context,videoTrack,audioTrack;
  let seq=0,serial=0,session=0,waiting=false,rate=30,channels=2,fail;
  const pending=new Set();
  const post=(...fields)=>native.postMessage(fields.join(" "));
  native.addEventListener("sharedbufferreceived",event=>{
    if(event.additionalData==="video")videoBytes=event.getBuffer();
    if(event.additionalData==="audio")audioBytes=event.getBuffer();
  });
  native.addEventListener("message",e=>{
    const [cmd,stamp,slot]=String(e.data).split(" ");
    if(cmd==="network"){
      const list=String(e.data).split(" ").slice(1).filter(ip=>/^[0-9.]{7,15}$/.test(ip));
      const field=document.getElementById("lanIP");
      document.getElementById("adapters").replaceChildren(...list.map(ip=>new Option(ip,ip)));
      if(!field.value && list.length)field.value=list[0];
      return;
    }
    if(+stamp!==session || !fail)return;
    if(cmd==="v")waiting=false;
    if(cmd==="a")pending.delete(+slot);
    if(cmd==="error")fail("电脑端已停止网页接收。请检查锁定状态或其他连接。");
  });
  function stopVideo(){
    seq++;
    const old=reader;
    reader=videoTrack=null;
    old?.cancel().catch(()=>{});
    if(canvas){canvas.width=canvas.height=1;canvas=context=null;}
    post("gap",session,1);
  }
  function stopAudio(){
    serial++;
    if(node){node.port.onmessage=null;node.port.close();node.disconnect();}
    source?.disconnect();
    if(sink){sink.pause();sink.srcObject=null;sink=null;}
    ctx?.close().catch(()=>{});
    ctx=source=node=audioTrack=null;
    post("gap",session,2);
  }
  // The Windows host acknowledges each read before the buffer is reused.
  // Never queue video behind an occupied slot or serialize pixels as JSON.
  async function forwardVideo(track,epoch){
    const stream=new MediaStreamTrackProcessor({track,maxBufferSize:1}).readable;
    const input=reader=stream.getReader();
    while(seq===epoch){
      const {value:frame,done}=await input.read();
      if(done)break;
      try{
        if(waiting || !videoBytes || seq!==epoch)continue;
        const rect=frame.visibleRect;
        let w=rect.width&~1,h=rect.height&~1,rotation=frame.rotation||0;
        if(w<16 || h<16)continue;
        let format=frame.format;
        const common=(format==="I420" || format==="NV12") && w<=4096 && h<=4096 && w*h<=4096*2304;
        if(common){
          const layout=[{offset:0,stride:w},{offset:w*h,stride:format==="I420"?w/2:w}];
          if(format==="I420") layout.push({offset:w*h*5/4,stride:w/2});
          await frame.copyTo(videoBytes,{rect:{x:rect.x,y:rect.y,width:w,height:h},layout});
        } else {
          // Some hardware decoders expose opaque GPU frames only. Keep the
          // fallback bounded and reuse the same canvas. It never enters the DOM.
          const scale=Math.min(1,1920/Math.max(frame.displayWidth,frame.displayHeight));
          w=(frame.displayWidth*scale)&~1;h=(frame.displayHeight*scale)&~1;rotation=0;
          if(!canvas || canvas.width!==w || canvas.height!==h){
            canvas=new OffscreenCanvas(w,h);
            context=canvas.getContext("2d",{willReadFrequently:true,alpha:false});
          }
          context.drawImage(frame,0,0,w,h);
          new Uint8Array(videoBytes,0,w*h*4).set(context.getImageData(0,0,w,h).data);
          format="RGBA";
        }
        if(seq!==epoch)continue;
        waiting=true;
        post("video",session,format,w,h,rate,rotation,Date.now());
      }finally{frame.close();}
    }
  }
  async function forwardAudio(track,epoch) {
    const audio=ctx=new AudioContext({sampleRate:48000,latencyHint:"interactive"});
    // Silence is the only output of this worklet. The microphone is never
    // monitored through the PC's speakers in desktop mode.
    await Promise.all([audio.resume(),audio.audioWorklet.addModule("./pcm.js")]);
    if(serial!==epoch)return;
    const remote=new MediaStream([track]);
    // Chromium needs an attached sink to pull a remote WebRTC track.
    // Keep both the sink and the WebView itself muted.
    sink=new Audio();sink.muted=true;sink.volume=0;sink.srcObject=remote;
    sink.play().catch(()=>{});
    source=audio.createMediaStreamSource(remote);
    node=new AudioWorkletNode(audio,"veil-pcm",{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1],
      channelCount:channels,channelCountMode:"explicit",processorOptions:{channels}});
    node.port.onmessage=({data})=>{
      if(serial!==epoch || !audioBytes || pending.size>=audioSlots)return;
      let slot=0;
      while(pending.has(slot))slot++;
      new Int16Array(audioBytes,slot*audioSlot,data.length).set(data);
      pending.add(slot);
      post("audio",session,slot,channels,data.byteLength,Date.now());
    };
    source.connect(node).connect(audio.destination);
    if(audio.state!=="running")throw Error("音频组件未运行");
  }
  return {
    begin(handler) {
      fail=handler;
      session++;waiting=false;pending.clear();
      post("begin",session);
    },
    tracks(video,audio,info) {
      rate=info.fps;
      if(video!==videoTrack){
        stopVideo();
        if(video){
          videoTrack=video;
          const epoch=seq;
          forwardVideo(video,epoch).catch(()=>{if(epoch===seq)fail?.("电脑端无法读取此视频。请更新 WebView2 或降低视频规格后重试。");});
        }
      }
      if(audio!==audioTrack){
        stopAudio();
        if(audio){
          audioTrack=audio;channels=info.channels===1?1:2;
          const epoch=serial;
          forwardAudio(audio,epoch).catch(()=>{if(epoch===serial)fail?.("电脑端未能启动音频接收。请检查 WebView2 版本后重试。");});
        }
      }
    },
    stats(ms){if(fail)post("ping",session,ms??-1);},
    stop(){
      if(!fail)return;
      fail=null;stopVideo();stopAudio();post("end",session);
    }
  };
}
