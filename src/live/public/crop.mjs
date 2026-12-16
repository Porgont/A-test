import {clamp,esc,geometry,slideSize} from './core.mjs';
import {art,cropStyle} from './stage.mjs';
import {icon} from './icons.mjs';
import {localArtwork,refineArtwork,resetArtwork} from './resample.mjs';

export function slotBox(c,slot){
  const g=geometry(c);
  if(slot==='gallery')return slideSize(c,g);
  if(['cover','chatIcon','logo'].includes(slot))return {w:1,h:1};
  if(slot==='frame')return g;
  if(slot==='preview')return g.game;
  if(slot==='wallpaper')return {w:innerWidth,h:innerHeight};
  if(slot.startsWith('thumb')){
    const tile=document.querySelector('.scene');
    return {w:tile?.clientWidth||220,h:tile?.clientHeight||72};
  }
  return g.space;
}
// Store a normalized focal point and zoom, so the source file and GIF animation are preserved.
export async function cropImage(c,item,slot='gallery',label='裁剪图集图片',clip=null){
  const box=document.getElementById('cropbox'),file=item instanceof Blob;
  if(file&&item.size>12*1024*1024)throw Error('单张图片不能超过 12 MB');
  if(file&&!/^image\/(png|jpeg|webp|gif)$/.test(item.type))throw Error('请选择 PNG、JPEG、WebP 或 GIF 图片');
  const url=file?URL.createObjectURL(item):'';
  const {w,h}=slotBox(c,slot);
  const ratio=w/h;
  const source=file?`<img draggable="false" alt="" src="${url}">`:art(item,'cover',c);
  box.innerHTML=`<div class="dialog-title"><h2 id="cropTitle">${icon('scan',21)}${esc(label)}</h2><button class="btn tool" data-close aria-label="关闭">${icon('close')}</button></div>
    <div class="dialog-body">
      <div class="crop-hint"><span>拖动图片调整位置，滚轮或滑条缩放</span><b>${w} × ${h}${w===1?'':' px'}</b></div>
      <div class="crop-work"><div class="crop-frame checker" tabindex="0" aria-label="裁剪区域，可用方向键移动" style="aspect-ratio:${ratio};width:min(100%,${ratio*43}vh)">${source}<i class="crop-grid"></i></div></div>
      <div class="crop-zoom">${icon('minus')}<input aria-label="图片缩放" type="range" min="1" max="6" step=".01"><output></output>${icon('plus')}</div>
      <div class="crop-footer"><button class="btn linklike" data-reset>${icon('undo')}居中重置</button><div class="flex">
      <button class="btn secondary" data-close>取消</button><button class="btn primary" data-confirm>应用裁剪</button></div></div>
    </div>`;
  const q=s=>box.querySelector(s),frame=q('.crop-frame'),im=frame.firstElementChild,slider=q('input');
  if(file)localArtwork(im,item);
  const watcher=new ResizeObserver(()=>refineArtwork(im,80));
  let point={x:.5,y:.5,z:1,...clip},drag=null,result=null;
  function update(){
    im.style.cssText='object-fit:cover;'+cropStyle(point);
    refineArtwork(im,75);
    slider.value=point.z;slider.style.setProperty('--fill',((point.z-1)/5*100)+'%');
    q('output').textContent=Math.round(point.z*100)+'%';
  }
  function move(dx,dy,start){
    const r=frame.getBoundingClientRect(),orig=im.naturalWidth?im.naturalWidth/im.naturalHeight:ratio;
    const extraW=Math.max(r.width,r.height*orig)*point.z-r.width;
    const extraH=Math.max(r.height,r.width/orig)*point.z-r.height;
    point.x=extraW>.4?clamp(start.x-dx/extraW,0,1):.5;
    point.y=extraH>.4?clamp(start.y-dy/extraH,0,1):.5;
    update();
  }
  try{
    box.showModal();
    q('[data-confirm]').disabled=true;
    for(const b of box.querySelectorAll('[data-close]'))b.onclick=()=>box.close();
    if(im instanceof HTMLImageElement){
      try{await im.decode()}catch{box.close();throw Error('图片无法读取，请换一张再试')}
    }
    if(!box.open)return null;
    watcher.observe(frame);
    update();
    const done=new Promise(resolve=>box.addEventListener('close',()=>resolve(result),{once:true}));
    frame.onpointerdown=e=>{
      if(!e.isPrimary)return;
      drag={sx:e.clientX,sy:e.clientY,...point};frame.setPointerCapture(e.pointerId);
    };
    frame.onpointermove=e=>{if(drag&&e.isPrimary)move(e.clientX-drag.sx,e.clientY-drag.sy,drag)};
    frame.onlostpointercapture=()=>{drag=null};
    frame.onwheel=e=>{e.preventDefault();point.z=clamp(point.z*(e.deltaY>0?.94:1.065),1,6);update()};
    frame.onkeydown=e=>{
      const d={ArrowRight:[3,0],ArrowLeft:[-3,0],ArrowUp:[0,-3],ArrowDown:[0,3]}[e.key];
      if(d){e.preventDefault();move(...d,{...point})}
    };
    slider.oninput=()=>{point.z=+slider.value;update()};
    q('[data-reset]').onclick=()=>{point={x:.5,y:.5,z:1};update()};
    q('[data-confirm]').disabled=false;
    q('[data-confirm]').onclick=()=>{result={...point};box.close()};
    return await done;
  }finally{
    watcher.disconnect();resetArtwork(im);
    if(url)URL.revokeObjectURL(url);
    box.replaceChildren();
  }
}
