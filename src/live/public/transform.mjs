import {clamp,layerKind} from './core.mjs';
import {anchorOf,pivotBox,poseAt,transformPatch,wrapAngle} from './precision.mjs';
import {icon} from './icons.mjs';

const anchors=['左上','上中','右上','左中','中心','右中','左下','下中','右下'];
export function transformActions(){
  return `<span class="transform-actions" role="group" aria-label="完成或取消自由变换">
    <button class="btn secondary" type="button" data-shape-op="cancel" title="取消变换 (Esc)">${icon('close',15)}<span>取消</span></button>
    <button class="btn primary" type="button" data-shape-op="apply" title="应用变换 (Enter)">${icon('check',15)}<span>完成</span></button>
  </span>`;
}
export function transformBar(){
  const field=(key,label,min,max,unit,step=1)=>`<label><span>${label}</span>
    <input type="number" data-shape="${key}" aria-label="${label}" step="${step}" min="${min}" max="${max}"><small>${unit}</small></label>`;
  return `<div class="transform-bar" role="group" aria-label="自由变换" hidden>
    <div class="anchors" role="group" aria-label="变换参考点">${anchors.map((name,i)=>`<button type="button" aria-label="${name}" title="${name}" data-origin="${i}"></button>`).join('')}</div>
    <div class="shape-fields">
      ${field('x','X',0,16384,'px')}${field('y','Y',0,16384,'px')}
      ${field('size','缩放',1,50000,'%',.1)}${field('turn','角度',-180,180,'°',.1)}
    </div>
    <div class="shape-buttons"><button type="button" aria-label="恢复变换前" title="恢复变换前" data-shape-op="reset">${icon('undo',17)}</button></div>
  </div>`;
}
export function transformPanel(stage,get,commit,display,repaint,report){
  const rack=document.querySelector('.transform-bar'),fields=[...rack.querySelectorAll('[data-shape]')];
  const preview=document.getElementById('preview');
  const actions=preview.querySelector('.transform-actions');
  let draft,baseline;
  const panel=document.getElementById('controls');
  const percent=()=>Math.round(1000*draft.box.w/draft.initial.w)/10;
  function values(){
    if(!draft)return;
    const current={x:draft.box.x,y:draft.box.y,size:percent(),turn:draft.pose.turn};
    for(const input of fields){
      const key=input.dataset.shape;
      input.disabled=key==='turn'&&draft.game;
      if(input!==document.activeElement)input.value=current[key];
      if(key==='x'||key==='y')input.max=key==='x'?stage.g.w-draft.box.w:stage.g.h-draft.box.h;
    }
    for(const b of rack.querySelectorAll('[data-origin]'))b.setAttribute('aria-pressed',String(Number(b.dataset.origin)===draft.pose.pivot));
  }
  function change(box,pose=draft.pose){
    if(!draft)return;
    draft.box=box;draft.pose=pose;
    display(draft);values();
  }
  function begin(id,box){
    draft={id,source:get(),game:layerKind(get(),id)==='game',initial:box,box,pose:poseAt(get(),id)};
    rack.hidden=false;preview.classList.add('transform-active');panel.inert=true;
    values();repaint();
  }
  function done(apply=false,reset=true){
    if(!draft)return;
    const {id,source,initial,box,pose}=draft;
    draft=baseline=null;rack.hidden=true;preview.classList.remove('transform-active');panel.inert=false;
    if(!reset)return;
    const changed=Object.keys(initial).some(key=>initial[key]!==box[key])||pose.turn!==poseAt(source,id).turn||pose.pivot!==poseAt(source,id).pivot;
    try{
      if(apply&&changed&&source===get())commit(transformPatch(source,id,stage.g,box,pose),{label:'自由变换',render:false});
    }finally{
      // Previewing a transform can temporarily detach an automatic slot.
      if(stage.key===''){stage.set(get(),stage.example)}
      repaint();
    }
  }
  function rotate(turn,box=draft.box,pose=draft.pose){
    if(draft.game)return;
    const angle=turn===180?180:wrapAngle(turn);
    change(pivotBox(get(),draft.id,stage.g,box,pose,angle),{...pose,turn:angle});
  }
  function edit(input,final){
    if(!draft||!input.dataset.shape)return;
    // Typing 100 starts with 1. Never let an intermediate minimum size or
    // clamped angle change the aspect ratio or reference point of the next key.
    const {shape:key}=input.dataset,{box,id,pose}=baseline?.control===input?baseline:draft,g=stage.g;
    if(input.value!==''&&(final||input.validity.valid)){
      const n=clamp(Number(input.value),+input.min,+input.max);
      if(key==='turn')rotate(n);
      else if(key==='size')change(pivotBox(get(),id,g,box,pose,pose.turn,n*draft.initial.w/(100*box.w)));
      else if(key==='x'||key==='y')change({...box,[key]:Math.round(n)});
    }
    if(final)input.value=key==='size'?percent():key==='turn'?draft.pose.turn:draft.box[key];
  }
  rack.addEventListener('focusin',e=>{
    if(draft&&e.target.matches('input'))baseline={control:e.target,id:draft.id,box:draft.box,pose:draft.pose};
  });
  rack.oninput=e=>{if(!e.isComposing)edit(e.target,false)};
  rack.onchange=e=>edit(e.target,true);
  rack.addEventListener('focusout',e=>{baseline=null;if(e.target.matches('input'))values()});
  const onOp=e=>{
    const b=e.target.closest('button');if(!b||!draft)return;
    if(b.dataset.origin!==undefined)change(draft.box,{...draft.pose,pivot:Number(b.dataset.origin)});
    else if(b.dataset.shapeOp==='reset')change(draft.initial,poseAt(draft.source,draft.id));
    else if(b.dataset.shapeOp==='apply'||b.dataset.shapeOp==='cancel')try{done(b.dataset.shapeOp==='apply')}catch(err){report(err)}
  };
  rack.onclick=onOp;
  if(actions)actions.onclick=onOp;
  function move(dx,dy){
    const {box}=draft;
    change({...box,x:clamp(box.x+dx,0,stage.g.w-box.w),y:clamp(box.y+dy,0,stage.g.h-box.h)});
  }
  return {begin,done,change,rotate,move,values,get active(){return draft}};
}
