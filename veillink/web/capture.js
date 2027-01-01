const el=id=>document.getElementById(id);
const enabled=id=>el(id).checked;
export function settings(){
  return {video:enabled("useVideo"),audio:enabled("useAudio"),camera:el("cameraSelect").value,
    width:+el("res").value,rate:+el("rate").value,mic:el("micSelect").value,voice:el("sound").value==="mono"};
}

export function config(busy=false,active=false) {
  const {video,audio}=settings();
  el("videoOptions").hidden=!video;
  el("audioOptions").hidden=!audio;
  el("useVideo").disabled=el("useAudio").disabled=busy || active;
  el("start").disabled=busy || (!audio && !video);
  for (const id of ["cameraSelect","res","rate"]) el(id).disabled=busy;
  el("sound").disabled=el("micSelect").disabled=busy || active;
  el("configHint").textContent=active?"实际规格取决于设备和网络。改变采集类型或麦克风前，请先断开。":
    !audio&&!video?"请选择摄像头或麦克风。":"配对后点「开始发送」才会采集。画质、帧率和声道以浏览器实际提供为准。";
}
export function syncSettings(s) {
  el("cameraSelect").value=s.camera;el("res").value=s.width;el("rate").value=s.rate;
}
export async function cameras(active) {
  try {
    const devices=await navigator.mediaDevices.enumerateDevices();
    for (const [kind,id] of [["videoinput","cameraSelect"],["audioinput","micSelect"]]) {
      const list=el(id),track=active?.getTracks().find(t=>kind.startsWith(t.kind));
      const saved=list.value,deviceId=track?.getSettings().deviceId;
      const entries=devices.filter(d=>d.kind===kind && d.label && d.deviceId && d.deviceId!=="default" && d.deviceId!=="communications");
      if (!entries.length) continue;
      for(const option of list.querySelectorAll("[data-hardware]")) option.remove();
      for(const d of entries){
        const option=new Option(d.label,d.deviceId);
        option.dataset.hardware="1";
        list.add(option);
      }
      if ([...list.options].some(o=>o.value===deviceId)) list.value=deviceId;
      else if ([...list.options].some(o=>o.value===saved)) list.value=saved;
    }
  }catch{}
}

let modifying=false;
export function zoom(track,warn) {
  const row=el("zoomRow"),slider=el("zoom"),label=el("zoomValue");
  const range=track?.getCapabilities?.().zoom;
  row.hidden=!range || !(range.max>range.min);
  slider.oninput=null;
  if(row.hidden)return;
  slider.min=range.min;slider.max=range.max;slider.step=range.step || 0.1;
  slider.value=track.getSettings().zoom || 1;
  label.value=(+slider.value).toFixed(1)+"×";
  slider.oninput=async()=>{
    label.value=(+slider.value).toFixed(1)+"×";
    if(modifying)return;
    modifying=true;
    try {
      let target;
      do {
        target=+slider.value;
        await track.applyConstraints({advanced:[{zoom:target}]});
      } while(target!==+slider.value && track.readyState==="live");
    }catch{warn(Error("浏览器没有允许这个变焦倍率。"));}
    finally{modifying=false;}
  };
}

// Preview and local monitoring are independent of what is being transmitted.
// No stream is attached to a visible video element before explicit consent.
const audio=new Audio();
audio.autoplay=false;
export function hideVideo() {
  const v=el("preview");
  v.hidden=true;v.pause();v.srcObject=null;
  el("cover").hidden=false;el("previewBtn").textContent="显示预览";
}
export function quiet(){
  audio.pause();audio.srcObject=null;el("listenBtn").textContent="开启监听";
}
export async function showVideo(stream) {
  const v=el("preview");
  v.muted=true;v.srcObject=new MediaStream(stream.getVideoTracks());
  try{
    await v.play();
    if(v.srcObject && !document.hidden){
      v.hidden=false;el("cover").hidden=true;el("previewBtn").textContent="隐藏预览";
    }else hideVideo();
  }catch{hideVideo();throw Error("本机无法显示预览，传输不受影响。");}
}
export async function listen(stream) {
  if(audio.srcObject){quiet();return;}
  audio.srcObject=new MediaStream(stream.getAudioTracks());
  try{
    await audio.play();
    if(audio.srcObject)el("listenBtn").textContent="停止监听";
  }catch{quiet();throw Error("播放失败，请检查浏览器的声音权限。");}
}
