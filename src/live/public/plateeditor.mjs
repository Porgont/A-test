import {plateKinds,plateLimit,plateItem,plateSource,plateSize,plateGeometry,plateRatio,plateDefaults,reorderPlate} from './plates.mjs';
import {esc,cardNames,clamp,layerKind,instanceConfig} from './core.mjs';
import {icon} from './icons.mjs';
import {createEventCard,trialEvent,paintPlate} from './stream.mjs';

const field=()=>'cardPlates';
const caption=item=>plateKinds[item.file]||'自定义图片';
const command=(op,arg='')=>'data-act="plate" data-op="'+op+'" data-arg="'+arg+'"';
const switcher=(op,items,selected)=>`<div class="segments inner-tabs plate-options">${Object.entries(items).map(([key,label])=>
  `<button type="button" ${command(op,key)} aria-pressed="${key===selected}">${label}</button>`).join('')}</div>`;
function thumbnail(item,night){
  return `<span class="plate-thumb checker"><img draggable="false" alt="" class="plate-paper"
    style="${plateGeometry(item)}" src="${esc(plateSource(item.file,night))}"></span>`;
}
export function platePanel(view,kind){
  const list=view[field(kind)],{mode,order,items,index}=list;
  const night=view.skin==='night',full=items.length>=plateLimit;
  const tool=(op,i,symbol,text,disabled=false)=>`<button type="button" class="btn tool" ${command(op,i)}
    title="${text}" aria-label="${text}" ${disabled?'disabled':''}>${icon(symbol,16)}</button>`;
  const row=(item,i)=>{
    const fixed=order==='fixed'&&i===index;
    return `<li class="plate-row" data-slot="${i}">
      <button type="button" class="plate-pick" ${command('pick',i)} aria-pressed="${fixed}" title="固定使用这张背景">
        ${thumbnail(item,night)}<span class="plate-row-title"><i>${i+1}</i><span>${caption(item)}</span>${fixed?icon('check',14):''}</span>
      </button>
      <div class="plate-tools">${tool('crop',i,'scan','编辑裁剪')}${tool('up',i,'up','上移背景',i===0)}${tool('down',i,'v','下移背景',i===items.length-1)}${tool('remove',i,'trash','移除背景')}</div>
    </li>`;
  };
  const choices=Object.entries(plateKinds).map(([file,label])=>
    `<button type="button" ${command('builtin',file)} ${full?'disabled':''}>${thumbnail(plateItem({file}),night)}
      <span>${icon('plus',13)}${label}</span></button>`).join('');
  return `<section class="plate-controls" data-plate-owner="${kind}">
    <div class="parts-heading"><b>卡片背景</b>${mode==='image'?`<small>${items.length} / ${plateLimit}</small>`:''}</div>
    ${switcher('mode',{simple:'简单模式',image:'图片底板'},mode)}
    ${mode==='simple'?'':`<button type="button" class="btn full secondary plate-upload" ${command('upload')} ${full?'disabled':''}>${icon('upload',17)}上传背景并裁剪</button>
      <p class="note">${full?'背景列表已满，移除一张后可以继续添加。':'可多选 PNG、WebP、JPG 或 GIF，保留透明区域。单张最大 12 MB。'}</p>
      <div class="plate-builtins">
        <div class="plate-head"><b>免费底板</b><span>点击加入列表</span></div>
        <div class="plate-tiles">${choices}</div>
      </div>
      <div class="plate-head"><b>背景列表</b>${items.length>1?'<span>点缩略图可固定一张</span>':''}</div>
      ${items.length?`${items.length>1?switcher('order',{cycle:'顺序循环',random:'随机',fixed:'固定'},order):''}
        <ol class="plate-list">${items.map(row).join('')}</ol>`:'<p class="plate-blank">还没有背景，暂用简单模式。</p>'}`}
  </section>`;
}

function plateTarget(c,id){
  const kind=layerKind(c,id),view=instanceConfig(c,id),key=field(kind),list=view[key];
  if(kind!=='cards'||!list)throw Error('请重新选择要设置的卡片。');
  return {view,id,kind,key,list,scene:c.currentScene};
}
function ensureTarget(target,c){
  const {id,kind,list,scene}=target;
  if(c.currentScene!==scene||layerKind(c,id)!==kind||JSON.stringify(plateTarget(c,id).list)!==JSON.stringify(list)){
    throw Error('场景或背景列表已变化，请重新选择卡片。');
  }
}
function commitList(target,list,edit,label,slot){
  const selector='.plate-controls[data-plate-owner="'+target.kind+'"] .plate-list';
  const top=document.querySelector(selector)?.scrollTop||0;
  edit(target.id,{[target.key]:list},{label});
  const rail=document.querySelector(selector);
  if(!rail)return;
  rail.scrollTop=top;
  const selected=rail.children[slot];
  if(!selected)return;
  const box=rail.getBoundingClientRect(),row=selected.getBoundingClientRect();
  if(row.top<box.top)rail.scrollTop+=row.top-box.top;
  else if(row.bottom>box.bottom)rail.scrollTop+=row.bottom-box.bottom;
}
export async function plateAction(button,id,{get,edit,choose}){
  const target=plateTarget(get(),id),{view,kind,list,key}=target;
  const {op,arg}=button.dataset,i=Number(arg),items=list.items.slice();
  if(op==='mode')return edit(id,{[key]:{...list,mode:arg}},{label:'切换卡片背景'});
  if(list.mode!=='image')return;
  if(op==='upload')return choose(target);
  let next={...list,items},label='更改背景顺序',slot=i;
  if(op==='order'){next.order=arg;slot=arg==='fixed'?list.index:null}
  else if(op==='builtin'){
    if(items.length>=plateLimit||!Object.hasOwn(plateKinds,arg))return;
    items.push(plateItem({file:arg}));slot=next.index=items.length-1;label='添加卡片背景';
  }else if(!items[i])return;
  else if(op==='pick'){next.order='fixed';next.index=i;label='固定卡片背景'}
  else if(op==='remove'||op==='up'||op==='down'){
    if(op==='up'&&i===0||op==='down'&&i===items.length-1)return;
    slot=op==='remove'?Math.min(i,items.length-2):i+(op==='down'?1:-1);
    next=reorderPlate(list,i,op==='remove'?-1:slot);
    if(op==='remove')label='移除卡片背景';
  }else if(op==='crop'){
    const clip=await cropPlate(view,kind,items[i]);
    if(!clip)return;
    items[i]=clip;label='裁剪卡片背景';
  }else return;
  ensureTarget(target,get());
  commitList(target,next,edit,label,slot);
}
export async function addPlateFiles(target,files,{get,edit,save}){
  if(!target||!files.length)return;
  const {view,kind,list}=target;
  if(list.mode!=='image')return;
  if(files.length+list.items.length>plateLimit)throw Error('每个组件最多添加 12 张背景，请减少所选图片。');
  for(const file of files){
    if(file.size>12*1024*1024)throw Error('单张图片不能超过 12 MB');
    if(!/^image\/(png|jpeg|webp|gif)$/.test(file.type))throw Error('请选择 PNG、JPEG、WebP 或 GIF 图片');
  }
  const pending=[];
  for(const [i,file] of files.entries()){
    ensureTarget(target,get());
    const item=await cropPlate(view,kind,null,file,i,files.length);
    if(!item)return;
    if(item!=='skip')pending.push({item,file});
  }
  if(!pending.length)return;
  const items=list.items.slice(),index=items.length;
  for(const {item,file} of pending){
    ensureTarget(target,get());
    items.push({...item,file:await save(file)});
  }
  ensureTarget(target,get());
  commitList(target,{...list,index,items},edit,'添加卡片背景',index);
}

const plateSlide=(key,label,min,max,value)=>`<label class="plate-range"><span>${label}</span>
  <input type="range" data-plate-control="${key}" min="${min}" max="${max}" value="${value}" step="1" aria-label="${label}"><output></output></label>`;
const fxCommand=(op,arg='')=>'data-fx-plate="'+op+'" data-arg="'+arg+'"';
export function plateControls(list,night,owner='message'){
  const src=list||plateDefaults,{mode='simple',order='cycle',items=[],index=0}=src;
  const full=items.length>=plateLimit;
  const sw=(op,opts,selected)=>`<div class="segments inner-tabs plate-options">${Object.entries(opts).map(([key,label])=>
    `<button type="button" ${fxCommand(op,key)} aria-pressed="${key===selected}">${label}</button>`).join('')}</div>`;
  const toolBtn=(op,i,symbol,text,disabled=false)=>`<button type="button" class="btn tool" ${fxCommand(op,i)}
    title="${text}" aria-label="${text}" ${disabled?'disabled':''}>${icon(symbol,16)}</button>`;
  const row=(item,i)=>{
    const fixed=order==='fixed'&&i===index;
    return `<li class="plate-row" data-slot="${i}">
      <button type="button" class="plate-pick" ${fxCommand('pick',i)} aria-pressed="${fixed}" title="固定使用这张背景">
        ${thumbnail(item,night)}<span class="plate-row-title"><i>${i+1}</i><span>${caption(item)}</span>${fixed?icon('check',14):''}</span>
      </button>
      <div class="plate-tools">${toolBtn('crop',i,'scan','编辑裁剪')}${toolBtn('up',i,'up','上移背景',i===0)}${toolBtn('down',i,'v','下移背景',i===items.length-1)}${toolBtn('remove',i,'trash','移除背景')}</div>
    </li>`;
  };
  const choices=Object.entries(plateKinds).map(([file,label])=>
    `<button type="button" ${fxCommand('builtin',file)} ${full?'disabled':''}>${thumbnail(plateItem({file}),night)}
      <span>${icon('plus',13)}${label}</span></button>`).join('');
  return `<section class="plate-controls" data-plate-owner="${owner}">
    <div class="parts-heading"><b>底板模式</b>${mode==='image'?`<small>${items.length} / ${plateLimit}</small>`:''}</div>
    ${sw('mode',{simple:'简单模式',image:'图片底板'},mode)}
    ${mode==='simple'?'':`<button type="button" class="btn full secondary plate-upload" ${fxCommand('upload')} ${full?'disabled':''}>${icon('upload',17)}上传背景并裁剪</button>
      <p class="note">${full?'背景列表已满，移除一张后可以继续添加。':'可多选 PNG、WebP、JPG 或 GIF，保留透明区域。单张最大 12 MB。'}</p>
      <div class="plate-builtins">
        <div class="plate-head"><b>免费底板</b><span>点击加入列表</span></div>
        <div class="plate-tiles">${choices}</div>
      </div>
      <div class="plate-head"><b>背景列表</b>${items.length>1?'<span>点缩略图可固定一张</span>':''}</div>
      ${items.length?`${items.length>1?sw('order',{cycle:'顺序循环',random:'随机',fixed:'固定'},order):''}
        <ol class="plate-list">${items.map(row).join('')}</ol>`:'<p class="plate-blank">还没有背景，暂用简单模式。</p>'}`}
  </section>`;
}
export async function cropPlate(view,kind,current,file,offset=0,total=1,preferred=''){
  const box=document.getElementById('cropbox');
  if(box.open)throw Error('请先完成当前裁剪。');
  const settings=view;
  const enabled=Object.entries(cardNames).filter(([type])=>view.cardOptions?.[type]?.on);
  const types=Object.fromEntries(enabled.length?enabled:Object.entries(cardNames));
  const first=preferred&&Object.hasOwn(types,preferred)?preferred:Object.keys(types)[0];
  const title=total>1?' · '+(offset+1)+' / '+total:'';
  const url=file?URL.createObjectURL(file):plateSource(current.file,view.skin==='night');
  const image=new Image();
  const cardH=view.cardHeight||98,cardW=Math.max(120,Math.round((view.widgets?.cards?.w||0.28125)*1920));
  const cardRatio=clamp(cardW/cardH,.35,12);
  const frameChoices=[
    ['card',`跟随卡片 (${cardW}×${cardH})`],
    ['default','标准横幅 (540×98)'],
    ['3','宽卡 (3:1)'],
    ['2','中卡 (2:1)'],
    ['1.778','宽屏 (16:9)'],
    ['1.333','卡片 (4:3)'],
    ['1','方形 (1:1)'],
    ['0.75','竖卡 (3:4)'],
    ['image','原图比例']
  ];
  const initialChoice=current?.frame?(frameChoices.find(([k])=>Number.isFinite(+k)&&Math.abs(+k-current.frame)<.05)?.[0]||'card'):(Math.abs(cardRatio-plateRatio)>.08?'card':'default');
  box.classList.add('plate-editor');
  box.innerHTML=`<div class="dialog-title"><h2 id="cropTitle">${icon('scan',20)}<span>裁剪卡片背景</span>${title}</h2>
    <button class="btn tool" type="button" data-dismiss aria-label="关闭">${icon('close')}</button></div>
    <div class="dialog-body plate-form">
    <div class="plate-toolbar">
      <label class="plate-sample" ${Object.keys(types).length===1?'hidden':''}><span>示例</span><div class="select-box"><select data-sample-type aria-label="示例类型">
        ${Object.entries(types).map(([type,label])=>`<option value="${type}" ${type===first?'selected':''}>${label}</option>`).join('')}
      </select>${icon('v',14)}</div></label>
      <label class="plate-sample"><span>裁剪比例</span><div class="select-box"><select data-frame-ratio aria-label="裁剪比例">
        ${frameChoices.map(([k,label])=>`<option value="${k}" ${k===initialChoice?'selected':''}>${label}</option>`).join('')}
      </select>${icon('v',14)}</div></label>
      <label class="layer-check"><input type="checkbox" data-guide checked>半透明文字参考</label>
      <button type="button" class="btn tool" data-sky aria-label="切换预览底色" title="切换预览底色">${icon('moon',17)}</button>
    </div>
    <div class="plate-matte">
      <div tabindex="0" class="plate-window checker guide" aria-label="裁剪区域，可用方向键移动">
        <div class="event-examples plate-example"><div class="event-cards"></div></div>
      </div>
    </div>
    <p class="note">拖动图片对准半透明文字，滚轮或双指缩放。棋盘格代表透明区域。</p>
    <div class="plate-zoom-buttons">
      <button type="button" class="btn secondary" data-contain>完整放入</button>
      <button type="button" class="btn secondary" data-cover>铺满底板</button>
      <button type="button" class="btn linklike" data-reset>${icon('undo',15)}重置</button>
    </div>
    ${plateSlide('zoom','图片缩放',-332,600,0)}
    <div class="plate-insets"><b>内容位置</b><span data-frame-dim>540 × 98</span></div>
    ${plateSlide('left','左边距',0,100,16)}${plateSlide('right','右边距',0,100,20)}${plateSlide('shift','上下偏移',-14,14,0)}
    <div class="crop-footer">
      ${total>1?'<button class="btn linklike" type="button" data-skip>跳过这张</button>':'<span></span>'}
      <div class="flex"><button type="button" class="btn secondary" data-dismiss>${total>1?'取消全部':'取消'}</button>
      <button type="button" class="btn primary" data-confirm disabled>${offset+1<total?'应用并继续':'应用裁剪'}</button></div>
    </div></div>`;
  const q=s=>box.querySelector(s),frame=q('.plate-window'),list=q('.event-cards');
  let item,card,width,imgRatio=plateRatio,result=null;
  const activeFrame=()=>item?.frame||plateRatio;
  const sizing=new ResizeObserver(()=>{if(item&&box.open&&frame.clientWidth!==width)showSample()});
  // All pointer coordinates are relative to the exact same frame used on air.
  function showSample(){
    const type=q('[data-sample-type]').value;
    const row=trialEvent(type,3,view.language);
    if(type==='sc')row.text=view.language==='en'?'Great stream!':'今晚直播好开心！';
    const curFrame=activeFrame(),fh=Math.round(540/curFrame);
    frame.style.aspectRatio=String(curFrame);
    if(q('[data-frame-dim]'))q('[data-frame-dim]').textContent='540 × '+fh;
    width=frame.clientWidth;
    card=createEventCard({...settings,cardUnit:width/540||1,cardPlates:null,cardStyles:{...settings.cardStyles,[type]:{...settings.cardStyles[type],plates:null}}},row);
    card.style.setProperty('--card-h',fh+'em');
    list.replaceChildren(card);
    const secs=view.cardOptions?.[type]?.seconds||0;
    const digits=card.querySelector('.ev-seconds');
    if(digits){if(secs>0)digits.textContent=secs+'s';else digits.hidden=true}
    const progress=card.querySelector('.ev-progress');
    if(secs>0)progress.style.transform='scaleX(.72)';
    else progress.hidden=true;
    redraw(item);
  }
  function redraw(value){
    item=plateItem(value);
    paintPlate(card,item,url);
    for(const input of box.querySelectorAll('[data-plate-control]')){
      const key=input.dataset.plateControl,zoom=key==='zoom';
      input.value=zoom?Math.round(Math.log2(item.zoom)*100):item[key];
      input.style.setProperty('--fill',(input.value-input.min)/(input.max-input.min)*100+'%');
      input.nextElementSibling.textContent=zoom?Math.round(item.zoom*100)+'%':item[key]+' px';
    }
  }
  const centered=z=>redraw({...item,x:0,y:0,zoom:z});
  function zoomAbout(start,z,old,at=old){
    const zoom=clamp(z,.1,64),scale=zoom/start.zoom;
    redraw({...start,zoom,x:at.x+(start.x-old.x)*scale,y:at.y+(start.y-old.y)*scale});
  }
  const points=new Map();
  function gesture(){
    const [a,b]=points.values(),r=frame.getBoundingClientRect();
    const x=b?(a.x+b.x)/2:a.x,y=b?(a.y+b.y)/2:a.y;
    return {x:(x-r.left)/r.width-.5,y:(y-r.top)/r.height-.5,distance:b?Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)):1};
  }
  try{
    const done=new Promise(resolve=>box.addEventListener('close',()=>resolve(result),{once:true}));
    box.showModal();
    for(const b of box.querySelectorAll('[data-dismiss]'))b.onclick=()=>box.close();
    if(q('[data-skip]'))q('[data-skip]').onclick=()=>{result='skip';box.close()};
    image.src=url;
    try{await image.decode()}catch{if(!box.open)return await done;box.close();await done;throw Error('图片无法读取，请换一张再试')}
    if(!box.open)return await done;
    if(!image.naturalWidth||image.naturalWidth*image.naturalHeight>48000000){
      box.close();await done;throw Error('图片无法解码或超过 4800 万像素');
    }
    const ratio=imgRatio=image.naturalWidth/image.naturalHeight;
    const pickFrame=val=>val==='default'?plateRatio:val==='card'?cardRatio:val==='image'?clamp(ratio,.35,12):clamp(+val||plateRatio,.35,12);
    const startFrame=current?.frame||pickFrame(q('[data-frame-ratio]').value);
    const base=plateItem({file:current?.file||'',ratio,frame:startFrame});
    item=current?plateItem({...current,ratio,frame:current.frame||startFrame}):base;
    showSample();sizing.observe(frame);
    q('[data-sample-type]').onchange=showSample;
    q('[data-frame-ratio]').onchange=e=>{
      const nextFrame=pickFrame(e.target.value);
      item=plateItem({...item,frame:nextFrame,x:0,y:0,zoom:1});
      showSample();
    };
    q('[data-guide]').onchange=e=>frame.classList.toggle('guide',e.target.checked);
    q('[data-sky]').onclick=e=>{
      const dark=frame.classList.toggle('deep');
      e.currentTarget.innerHTML=icon(dark?'sun':'moon',17);
    };
    q('[data-contain]').onclick=()=>centered(1);
    q('[data-cover]').onclick=()=>{const f=activeFrame();centered(Math.max(f/ratio,ratio/f))};
    q('[data-reset]').onclick=()=>redraw(base);
    for(const input of box.querySelectorAll('[data-plate-control]'))input.oninput=()=>{
      const key=input.dataset.plateControl;
      if(key==='zoom')zoomAbout(item,2**(+input.value/100),{x:0,y:0});
      else redraw({...item,[key]:+input.value});
    };
    let start,origin;
    frame.onpointerdown=e=>{
      if(e.button!==0||points.size>=2)return;
      frame.setPointerCapture(e.pointerId);points.set(e.pointerId,{x:e.clientX,y:e.clientY});
      start=item;origin=gesture();
    };
    frame.onpointermove=e=>{
      if(!points.has(e.pointerId))return;
      points.set(e.pointerId,{x:e.clientX,y:e.clientY});
      const g=gesture();zoomAbout(start,start.zoom*g.distance/origin.distance,origin,g);
    };
    frame.onlostpointercapture=e=>{
      points.delete(e.pointerId);
      if(points.size){start=item;origin=gesture()}
    };
    frame.onwheel=e=>{
      e.preventDefault();
      const r=frame.getBoundingClientRect();
      zoomAbout(item,item.zoom*(e.deltaY>0?.94:1/.94),{x:(e.clientX-r.left)/r.width-.5,y:(e.clientY-r.top)/r.height-.5});
    };
    frame.onkeydown=e=>{
      const d={ArrowRight:[1,0],ArrowLeft:[-1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
      if(!d)return;
      e.preventDefault();const step=e.shiftKey?10:1,fh=540/activeFrame();
      redraw({...item,x:item.x+d[0]*step/540,y:item.y+d[1]*step/fh});
    };
    q('[data-confirm]').disabled=false;
    q('[data-confirm]').onclick=()=>{result=item;box.close()};
    frame.focus({preventScroll:true});
    return await done;
  }finally{
    sizing.disconnect();
    if(box.open)box.close();
    if(file)URL.revokeObjectURL(url);
    box.classList.remove('plate-editor');box.replaceChildren();
  }
}
