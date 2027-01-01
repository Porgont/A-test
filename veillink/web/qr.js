// All decoding takes place locally. Only load the fallback decoder when
// someone actually uses the camera or selects an image.
const el=id=>document.getElementById(id);
let decoder, generation=0, stream, timer, video;
const canvas=document.createElement("canvas");
const ctx=canvas.getContext("2d",{willReadFrequently:true});
function decodeLibrary() {
  if (!decoder) decoder=new Promise((resolve,reject)=>{
    const script=document.createElement("script");
    script.src="./vendor/jsQR.js";
    script.onload=resolve;
    script.onerror=()=>{decoder=null;reject(Error("识别组件未加载，请重试或粘贴配对文字。"));};
    document.head.append(script);
  });
  return decoder;
}
export function drawCode(value,output) {
  if (!value) { output.width=output.height=1; return; }
  const qr=window.qrcode(0,"M");
  qr.addData(value,"Byte");
  qr.make();
  const n=qr.getModuleCount(), unit=Math.max(4,Math.floor(900/(n+8)));
  output.width=output.height=unit*(n+8);
  const g=output.getContext("2d");
  g.fillStyle="white";g.fillRect(0,0,output.width,output.height);
  g.fillStyle="#0c242c";
  for(let row=0;row<n;row++) for(let col=0;col<n;col++) {
    if(qr.isDark(row,col))g.fillRect((col+4)*unit,(row+4)*unit,unit,unit);
  }
}
function read(source,w,h,limit) {
  if (!w || !h) return "";
  const scale=Math.min(1,limit/Math.max(w,h));
  w=Math.max(1,Math.round(w*scale));h=Math.max(1,Math.round(h*scale));
  if (canvas.width!==w || canvas.height!==h) {canvas.width=w;canvas.height=h;}
  ctx.drawImage(source,0,0,w,h);
  const pixels=ctx.getImageData(0,0,w,h);
  ctx.clearRect(0,0,w,h);
  return window.jsQR(pixels.data,w,h,{inversionAttempts:"dontInvert"})?.data || "";
}
export async function fromImage(file) {
  if (file.size>18000000 || !/^image\/(png|jpeg|webp)$/.test(file.type)) throw Error("请选择小于 18 MB 的 PNG、JPEG 或 WebP 截图。");
  const url=URL.createObjectURL(file);
  try {
    const img=new Image();
    img.src=url;
    await Promise.all([img.decode(),decodeLibrary()]);
    const text=read(img,img.naturalWidth,img.naturalHeight,1600);
    if (!text) throw Error("没有读到二维码。请裁掉截图周围的内容，或粘贴配对文字。");
    return text;
  } finally { URL.revokeObjectURL(url);canvas.width=1; }
}
function release(){
  generation++;
  clearTimeout(timer);
  stream?.getTracks().forEach(t=>t.stop());
  if (video) {video.pause();video.srcObject=null;}
  video=stream=null;
  canvas.width=1;
}
export function closeReader(){
  release();
  if(el("reader").open)el("reader").close();
}
el("reader").addEventListener("close",release);
export function scan(oncode,onerror) {
  const modal=el("reader"),select=el("scanCamera");
  if (!navigator.mediaDevices?.getUserMedia) return onerror(Error("此浏览器无法扫码，可用图片或文字配对。"));
  if (modal.open) return;
  modal.showModal();
  select.hidden=true;
  select.onchange=()=>open(select.value);
  async function open(id) {
    release();
    const token=generation;
    try {
      el("scanText").textContent="请允许本次扫码使用镜头。镜头画面不会显示或发送。";
      const media=await navigator.mediaDevices.getUserMedia({audio:false,video:{
        ...(id?{deviceId:{exact:id}}:{facingMode:{ideal:"environment"}}),
        width:{ideal:1280},height:{ideal:720},frameRate:{ideal:12,max:20}
      }});
      if(token!==generation || !modal.open){media.getTracks().forEach(t=>t.stop());return;}
      stream=media;
      const source=video=document.createElement("video");
      source.muted=true;source.playsInline=true;source.srcObject=media;
      await Promise.all([source.play(),decodeLibrary()]);
      if(token!==generation)return;
      const devices=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==="videoinput" && d.deviceId);
      if(token!==generation)return;
      select.replaceChildren(...devices.map((d,i)=>new Option(d.label || "镜头 "+(i+1),d.deviceId)));
      const track=media.getVideoTracks()[0];
      select.value=track.getSettings().deviceId;
      select.hidden=devices.length<2;
      el("scanText").textContent="对准镜头并保持二维码完整。镜头画面已隐藏，识别后自动关闭。";
      const until=Date.now()+45000;
      function check(){
        if (token!==generation)return;
        if(Date.now()>until || track.readyState!=="live"){
          closeReader();onerror(Error("扫码已停止。请重试、选择其他镜头或粘贴配对文字。"));return;
        }
        let code="";
        try{if(source.readyState>=2)code=read(source,source.videoWidth,source.videoHeight,960);}catch{}
        if(code){closeReader();oncode(code);}
        else timer=setTimeout(check,180);
      }
      check();
    } catch(e){ if (token===generation){closeReader();onerror(e);} }
  }
  open("");
}
