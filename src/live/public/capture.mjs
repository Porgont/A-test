// This module is editor-only. No captured audio, video, device names or
// permission decisions are written into scene data or HTML exports.
export function spectrumControl(publish,notify){
  const id=Array.from(crypto.getRandomValues(new Uint8Array(12)),x=>x.toString(16).padStart(2,'0')).join('');
  let current=null,pending=false;
  function refresh(){
    const active=current?.kind;
    const label=active==='mic'?'麦克风':'共享声音';
    const stop=document.getElementById('stopSpectrum');
    if(stop){stop.hidden=!active;stop.title='断开频谱 · '+label;stop.setAttribute('aria-label',stop.title)}
    for(const node of document.querySelectorAll('[data-audio-status]'))node.textContent=pending?'正在请求音频权限…':
      active?'已连接 · '+label:'尚未连接。开启示例时可预览动画，真实输出等待声音。';
    for(const b of document.querySelectorAll('.sound-picker button')){
      b.disabled=pending||(b.dataset.item==='stop'&&!active);
      b.setAttribute('aria-pressed',String(active===b.dataset.item));
    }
  }
  function stop(signal=true){
    const prior=current;current=null;
    if(prior){
      clearInterval(prior.timer);
      prior.stream.getTracks().forEach(t=>t.stop());
      prior.context.close().catch(()=>{});
      if(signal)publish(id,[]).catch(()=>{});
    }
    refresh();
  }
  async function start(kind){
    if(kind==='stop'){stop();return}
    if(pending||current?.kind===kind)return;
    const mic=kind==='mic',devices=navigator.mediaDevices;
    if(!globalThis.AudioContext||!(mic?devices?.getUserMedia:devices?.getDisplayMedia))
      throw Error('请在本机控制台或 HTTPS 页面中打开，用支持音频采集的浏览器重试。');
    pending=true;stop(false);
    let stream,context;
    try{
      context=new AudioContext();
      const running=context.resume().catch(()=>{});
      stream=await (mic?devices.getUserMedia({audio:{echoCancellation:false,autoGainControl:false,noiseSuppression:false},video:false}):
        devices.getDisplayMedia({video:true,audio:true,systemAudio:'include'}));
      // Do not use or store screen pixels.
      stream.getVideoTracks().forEach(t=>t.stop());
      const tracks=stream.getAudioTracks().filter(t=>t.readyState==='live');
      if(!tracks.length)throw Error('没有收到声音。请重新选择标签页或整个屏幕，勾选「共享音频」。');
      // A denied autoplay policy can leave resume() pending indefinitely.
      let timer;
      try{await Promise.race([running,new Promise(ok=>{timer=setTimeout(ok,2500)})])}
      finally{clearTimeout(timer)}
      if(context.state!=='running')throw Error('浏览器尚未允许音频分析，请再点击一次连接。');
      const analyser=context.createAnalyser();
      analyser.fftSize=2048;analyser.smoothingTimeConstant=.66;
      analyser.minDecibels=-88;analyser.maxDecibels=-23;
      const source=context.createMediaStreamSource(stream);source.connect(analyser);
      const data=new Uint8Array(analyser.frequencyBinCount);
      // A logarithmic axis gives bass and voice their own readable columns.
      const ends=Array.from({length:65},(_,i)=>Math.min(data.length,Math.round(36*Math.pow(450,i/64)*analyser.fftSize/context.sampleRate)));
      const feed=current={kind,context,stream,source};
      const disconnect=msg=>{if(current===feed){stop();notify(msg,true)}};
      for(const track of tracks)track.addEventListener('ended',()=>disconnect('声音共享已结束，频谱已断开。'),{once:true});
      let sending=false,failures=0;
      const bands=new Array(64);
      const read=async()=>{
        if(sending||current!==feed)return;
        analyser.getByteFrequencyData(data);
        for(let i=0;i<64;i++){
          let peak=0;
          for(let j=ends[i];j<Math.max(ends[i]+1,ends[i+1]);j++)peak=Math.max(peak,data[j]||0);
          bands[i]=peak;
        }
        sending=true;
        try{await publish(id,bands);failures=0}
        catch(e){if(e.status===409||++failures>=3)disconnect(e.message||'频谱同步失败，已停止采集。')}
        finally{sending=false}
      };
      feed.timer=setInterval(read,65);read();
    }catch(e){
      stream?.getTracks().forEach(t=>t.stop());context?.close().catch(()=>{});
      if(e.name==='NotAllowedError'||e.name==='AbortError')throw Error('未授权或已取消，未连接声音。');
      throw e;
    }finally{pending=false;refresh()}
  }
  window.addEventListener('pagehide',()=>stop());
  return {start,refresh,stop};
}
