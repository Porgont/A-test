import {clamp,cleanGuides,maxGuides} from './core.mjs';
import {icon} from './icons.mjs';

const $=selector=>document.querySelector(selector);
const lengthOf=(axis,g)=>axis==='x'?g.w:g.h;
export function guidePixel(guide,g){return Math.round(guide.position*lengthOf(guide.axis,g))}
export function tickStep(scale){
  let n=1;
  while(n*scale<58)n*=10;
  return n*scale>=290?n/5:n*scale>=116?n/2:n;
}
function ticks(length,scale){
  const step=tickStep(scale);
  let str='';
  for(let j=0;j*step/10<length;j++){
    const px=j*step/10;
    str+=`<i class="${j%10===0?'major':j%5===0?'mid':''}" style="--pos:${px*scale}px">${j%10||length*scale-px*scale<28?'':px}</i>`;
  }
  return str;
}
function pref(name,fallback){
  try{return localStorage.getItem('pg-rulers-'+name)??fallback}catch{return fallback}
}
function save(name,value){
  try{localStorage.setItem('pg-rulers-'+name,value?'1':'0')}catch{}
}
export function makeRulers(host,get,commit,dialog,report){
  const parent=host.parentElement,board=document.createElement('div');
  board.className='pg-rulers';board.hidden=true;
  board.innerHTML=`<div class="ruler corner">px</div><div class="ruler across" data-create="y" title="向下拖出水平参考线"></div>
    <div class="ruler down" data-create="x" title="向右拖出垂直参考线"></div><div class="guide-lines"></div>
    <div class="guide-mark" hidden><b></b></div>`;
  parent.append(board);
  const lines=board.querySelector('.guide-lines'),mark=board.querySelector('.guide-mark');
  let on=pref('visible','0')==='1',show=pref('guides','1')==='1',locked=pref('locked','0')==='1';
  let editing=false,g,last='',gesture;
  function refresh(active=editing,geometry=g){
    editing=active;g=geometry;
    const enabled=editing&&on;
    parent.classList.toggle('ruler-mode',enabled);
    board.hidden=!editing||!enabled&&!show;
    const tool=$('[data-act=rulers]');
    tool?.setAttribute('aria-pressed',String(enabled));
    $('[data-act=guideMenu]')?.setAttribute('aria-pressed',String(editing&&show&&get().layoutGuides.length>0));
    if(board.hidden||!g)return;
    const b=host.getBoundingClientRect(),p=parent.getBoundingClientRect(),k=Math.min(b.width/g.w,b.height/g.h);
    if(!(k>0))return;
    const state=JSON.stringify([enabled,show,locked,g.w,g.h,b.width,b.height,b.x-p.x,b.y-p.y,get().layoutGuides]);
    if(state===last)return;
    last=state;
    Object.assign(board.style,{width:g.w*k+'px',height:g.h*k+'px',left:(b.x-p.x+(b.width-g.w*k)/2)+'px',top:(b.y-p.y+(b.height-g.h*k)/2)+'px'});
    if(enabled){
      board.querySelector('.across').innerHTML=ticks(g.w,k);
      board.querySelector('.down').innerHTML=ticks(g.h,k);
    }
    lines.innerHTML=show?get().layoutGuides.map((guide,i)=>`<div data-guide="${i}" class="guide-rail ${guide.axis}" style="--pos:${guide.position*100}%" title="${guide.axis.toUpperCase()} ${guidePixel(guide,g)} px"></div>`).join(''):'';
    board.classList.toggle('guide-locked',locked);
  }
  function values(axis){
    if(!editing||!show)return [];
    return get().layoutGuides.filter(guide=>guide.axis===axis).map(guide=>guidePixel(guide,g));
  }
  function setList(list,label){
    if(list.length>maxGuides)throw Error('每个场景最多可放置 64 条参考线。');
    commit({layoutGuides:cleanGuides(list)},{render:false,label});refresh();
  }
  function showLines(value){
    show=value;save('guides',value);refresh();
  }
  function cancel(){
    if(!gesture)return false;
    const prev=gesture;gesture=null;mark.hidden=true;
    if(prev.line)prev.line.style.visibility='';
    if(board.hasPointerCapture(prev.id))board.releasePointerCapture(prev.id);
    return true;
  }
  function move(e){
    const d=gesture;if(!d||d.id!==e.pointerId)return;
    const b=board.getBoundingClientRect(),length=lengthOf(d.axis,g);
    const relative=d.axis==='x'?(e.clientX-b.left)/b.width:(e.clientY-b.top)/b.height;
    d.remove=relative<0||relative>1;
    d.value=clamp(Math.round(relative*length),0,length);
    mark.className='guide-mark '+d.axis;
    mark.classList.toggle('discard',d.remove);
    mark.style.setProperty('--pos',(d.value/length*100)+'%');
    mark.classList.toggle('flip',relative>.74);
    mark.firstElementChild.textContent=d.remove?(d.line?'移除':'取消'):d.axis.toUpperCase()+' '+d.value+' px';
    mark.hidden=false;
  }
  board.addEventListener('pointerdown',e=>{
    const target=e.target.closest('[data-guide],[data-create]');
    if(!target||!e.isPrimary||e.button!==0||locked||gesture)return;
    e.preventDefault();e.stopPropagation();
    const idx=Number(target.dataset.guide),line=Number.isInteger(idx)?target:null;
    if(line)line.style.visibility='hidden';
    gesture={id:e.pointerId,idx,line,scene:get().currentScene,axis:line?get().layoutGuides[idx].axis:target.dataset.create};
    board.setPointerCapture(e.pointerId);move(e);
  });
  board.addEventListener('pointermove',move);
  board.addEventListener('pointerup',e=>{
    if(!gesture||gesture.id!==e.pointerId)return;
    move(e);
    const {axis,scene,idx,line,value,remove}=gesture;
    cancel();if(scene!==get().currentScene||!line&&remove)return;
    const list=[...get().layoutGuides],guide={axis,position:value/lengthOf(axis,g)};
    if(remove)list.splice(idx,1);else if(line)list[idx]=guide;else list.push(guide);
    try{
      if(!remove)showLines(true);
      setList(list,remove?'移除参考线':line?'移动参考线':'添加参考线');
    }catch(err){report(err)}
  });
  for(const name of ['pointercancel','lostpointercapture'])board.addEventListener(name,cancel);
  window.addEventListener('blur',cancel);
  new ResizeObserver(()=>refresh()).observe(parent);
  function menu(){
    const c=get(),scene=c.currentScene;
    let list=[...c.layoutGuides];
    dialog('标尺与参考线',`<div id="guideEditor">
      <p class="note">从上方或左侧标尺拖出参考线，拖到画布外即可移除。参考线按画布比例保存，只在编辑时显示。</p>
      <div class="guide-options">${[['ruler','显示标尺',on],['visible','显示参考线',show],['hold','锁定参考线',locked]].map(([key,text,yes])=>`<label class="layer-check"><input type="checkbox" data-pref="${key}" ${yes?'checked':''}>${text}</label>`).join('')}</div>
      <div class="guide-add"><select id="guideAxis" aria-label="参考线方向"><option value="x">垂直 · X</option><option value="y">水平 · Y</option></select>
      <label><input id="guideValue" type="number" min="0" step="1" aria-label="像素位置"> px</label>
      <button class="btn secondary" id="guideAdd" type="button">${icon('plus',16)}添加</button></div>
      <div class="guide-presets"><button class="btn linklike" data-grid="2">画布中心</button><button class="btn linklike" data-grid="3">三等分</button><button class="btn linklike" data-grid="10">安全边距 10%</button><button class="btn linklike" data-grid="0">清空</button></div>
      <div class="guide-list"></div>
      <div class="dialog-actions end"><button type="button" class="btn secondary" data-act="close">取消</button>
        <button type="button" class="btn primary" id="guideDone">应用设置</button></div></div>`,'guide-dialog');
    const editor=$('#guideEditor'),axis=$('#guideAxis'),value=$('#guideValue'),grid=$('.guide-list');
    const prop=key=>editor.querySelector('[data-pref="'+key+'"]');
    function display(){
      const lock=prop('hold').checked;
      grid.innerHTML=list.map((guide,i)=>`<label>${guide.axis.toUpperCase()} <input type="number" data-index="${i}" aria-label="像素位置" min="0" max="${lengthOf(guide.axis,g)}" value="${guidePixel(guide,g)}" step="1"> px<button type="button" class="btn tool" data-rm="${i}" title="移除参考线" aria-label="移除参考线">${icon('close',15)}</button></label>`).join('')||'<p class="note">当前没有参考线。</p>';
      for(const el of editor.querySelectorAll('.guide-add input,.guide-add select,.guide-add button,.guide-presets button,.guide-list input,.guide-list button'))el.disabled=lock;
    }
    const reset=()=>{value.max=lengthOf(axis.value,g);value.value=Math.round(value.max/2)};
    axis.onchange=reset;reset();display();prop('hold').onchange=display;
    function append(extra){
      const next=[...list];
      for(const item of extra)if(!next.some(x=>x.axis===item.axis&&guidePixel(x,g)===guidePixel(item,g)))next.push(item);
      if(next.length>maxGuides){report(Error('每个场景最多可放置 64 条参考线。'));return}
      list=next;prop('visible').checked=true;display();
    }
    $('#guideAdd').onclick=()=>{
      if(value.value!==''&&value.reportValidity())append([{axis:axis.value,position:Number(value.value)/Number(value.max)}]);else value.focus();
    };
    grid.onchange=e=>{
      const idx=Number(e.target.dataset.index),guide=list[idx];if(!guide)return;
      if(e.target.value!==''&&e.target.checkValidity())list[idx]={axis:guide.axis,position:Number(e.target.value)/lengthOf(guide.axis,g)};
      else e.target.value=guidePixel(guide,g);
    };
    editor.onclick=e=>{
      const btn=e.target.closest('button');if(!btn||btn.disabled)return;
      if('rm'in btn.dataset){list.splice(Number(btn.dataset.rm),1);display()}
      if('grid'in btn.dataset){
        const n=Number(btn.dataset.grid);
        if(!n){list=[];display();return}
        append(['x','y'].flatMap(axis=>(n===2?[.5]:[1/n,1-1/n]).map(position=>({axis,position}))));
      }
    };
    $('#guideDone').onclick=()=>{
      if(scene!==get().currentScene){report(Error('场景已有变更，请重新打开设置。'));return}
      on=prop('ruler').checked;locked=prop('hold').checked;show=prop('visible').checked;
      save('visible',on);save('locked',locked);save('guides',show);
      setList(list,'调整参考线');editor.closest('dialog').close();
    };
  }
  function action(act){
    if(act==='rulers'){on=!on;save('visible',on);refresh()}
    if(act==='guideToggle')showLines(!show);
    if(act==='guideMenu')menu();
  }
  return {refresh,cancel,values,action,get dragging(){return !!gesture}};
}
