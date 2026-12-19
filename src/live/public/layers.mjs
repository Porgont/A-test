import {esc,fmt,widgetTypes,widgetInfo,layerTypes,layerStack,remainingMs,widgetOn,widgetBlur} from './core.mjs';
import {mediaURL} from './stage.mjs';
import {icon} from './icons.mjs';
const grip=icon('grip',18);
export function layerName(c,id){
  const layer=c.layers[id],label=widgetInfo(c,id).label;
  return layer?label+' '+id.split('-')[1]:label;
}
export function layerInfo(c,id){
  const v=c.layers[id];
  if(id==='game')return (c.widgets.game?'自由摆放':'自动布局')+' · 等比缩放';
  if(id==='lyrics')return (c.lyricsStyle?.bgOpacity?'颜色底 '+c.lyricsStyle.bgOpacity+'%':'无底')+(c.widgets.lyrics?' · 自由摆放':'');
  if(!v)return id==='avatar'&&c.avatar==='obs'?'外部占位':c.widgets[id]?'自由摆放':'自动布局';
  if(v.kind==='text')return v.text.trim().replace(/\s+/g,' ')||'空白文字';
  if(v.kind==='countdown')return fmt(v.duration);
  if(v.kind==='glass')return v.blur+' px · '+v.opacity+'%';
  return v.lock?'等比缩放':'自由缩放';
}
export function layerRows(c){
  const active=layerStack(c),items=[...Object.keys(layerTypes),...Object.keys(widgetTypes).filter(id=>!widgetOn(c,id)&&(id!=='game'||c.scene==='game'))];
  const list=active.map(id=>{
    const name=layerName(c,id),v=c.layers[id];
    const preview=v?.kind==='image'?`<img alt="" src="${mediaURL('/media/'+v.file)}">`:icon(widgetInfo(c,id).icon,19);
    return `<div class="part-card in-use" data-card="${id}" role="listitem">
      <button type="button" class="choose-part" data-act="pickWidget" data-item="${id}" aria-label="选择${name}" aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown" title="长按移动，也可以按 Alt 和上下方向键">
        <span class="sort-grip">${grip}</span><span class="layer-icon">${preview}</span>
        <b>${name}</b><small>${esc(layerInfo(c,id))}</small>
      </button>
      <button class="btn tool" type="button" data-act="toggleWidget" data-item="${id}" title="移除${name}" aria-label="移除${name}">${icon(v?'trash':'minus',17)}</button>
    </div>`;
  }).join('');
  return `<div class="parts-heading"><b>图层顺序 <small>${active.length}</small></b><button type="button" class="btn linklike" data-act="resetWidgets">${icon('undo',16)}恢复自动布局</button></div>
    <p class="note part-tip">越靠上，显示越靠前。长按整行上下拖动，点图层调整位置和样式。</p>
    <div class="layer-list" role="list" aria-label="从上到下的图层">${list||'<p class="note">画面中还没有组件，在下面选择一个添加。</p>'}</div>
    <div id="partFields" hidden></div>
    <div class="component-library">
      <div class="parts-heading"><b>添加组件</b><small>点击添加到画面</small></div>
      ${items.map(id=>{
        const v=layerTypes[id],type=v||widgetTypes[id];
        return `<button type="button" class="add-layer" data-act="${v?'addLayer':'toggleWidget'}" data-item="${id}" aria-label="添加${type.label}">
          <span class="layer-icon">${icon(type.icon,19)}</span><span><b>${type.label}</b><small>${v?v.hint:id==='rolling'?'从右向左滚动，可避开指定区域':id==='alerts'?'礼物、上舰、醒目留言和关注':id==='lyrics'?'同步高亮滚动歌词，默认无底':'重新加入画面'}</small></span>${icon('plus',18)}
        </button>`;
      }).join('')}
    </div>`;
}
function color(prop,label,v){
  return `<label class="layer-color">${label}<input type="color" data-layer-prop="${prop}" value="${v[prop]}" aria-label="${label}"></label>`;
}
function slider(prop,label,v,low,high,unit=' px'){
  return `<label class="layer-slide">${label}<input type="range" min="${low}" max="${high}" value="${v[prop]}" data-layer-prop="${prop}" data-unit="${unit}"
    style="--fill:${(v[prop]-low)*100/(high-low)}%" aria-label="${label}"><output>${v[prop]}${unit}</output></label>`;
}
function check(prop,label,v){
  return `<label class="layer-check"><input type="checkbox" data-layer-prop="${prop}" ${v[prop]?'checked':''}>${label}</label>`;
}
function detail(v,id,now,c){
  if(id==='rolling'||id==='alerts')return '<button type="button" class="btn secondary full" data-act="effectSettings" data-tab="'+id+'">'+icon('adjust',17)+'设置'+widgetTypes[id].label+'</button>';
  if(id==='lyrics'){
    const s=c.lyricsStyle,hasBg=s.bgOpacity>0;
    return `<div class="parts-heading"><label class="layer-check"><input type="checkbox" data-lyrics-bg ${hasBg?'checked':''}>显示颜色底</label><label class="layer-color">底色<input type="color" data-lyrics-prop="bgColor" value="${s.bgColor}" aria-label="底板颜色"></label></div>
      <label class="layer-slide">底色不透明度<input type="range" min="0" max="100" value="${s.bgOpacity}" data-lyrics-prop="bgOpacity" data-unit="%" style="--fill:${s.bgOpacity}%" aria-label="底色不透明度"><output>${s.bgOpacity}%</output></label>
      <label class="layer-slide">底板圆角<input type="range" min="0" max="48" value="${s.radius}" data-lyrics-prop="radius" data-unit=" px" style="--fill:${s.radius*100/48}%" aria-label="底板圆角"><output>${s.radius} px</output></label>
      <div class="parts-heading"><label class="layer-color">高亮色<input type="color" data-lyrics-prop="activeColor" value="${s.activeColor}" aria-label="高亮歌词颜色"></label><label class="layer-color">普通色<input type="color" data-lyrics-prop="color" value="${s.color}" aria-label="普通歌词颜色"></label></div>
      <label class="layer-slide">字号<input type="range" min="18" max="72" value="${s.fontSize}" data-lyrics-prop="fontSize" data-unit=" px" style="--fill:${(s.fontSize-18)*100/54}%" aria-label="歌词字号"><output>${s.fontSize} px</output></label>
      <div class="layer-align">${['左对齐','居中','右对齐'].map((name,i)=>`<button type="button" data-act="alignLyrics" data-align="${['left','center','right'][i]}" aria-pressed="${s.align===['left','center','right'][i]}">${name}</button>`).join('')}</div>
      <label class="layer-slide">文字阴影<input type="range" min="0" max="36" value="${s.shadow}" data-lyrics-prop="shadow" data-unit=" px" style="--fill:${s.shadow*100/36}%" aria-label="文字阴影"><output>${s.shadow} px</output></label>
      <p class="note">默认无底。勾选颜色底或调高下方「背景」高斯模糊可加上底板与磨砂效果。</p>`;
  }
  if(id==='game')return '<p class="note">拖动画面可移动，拉动边框或修改宽、高会等比缩放。比例可在「布局」里更改。请同步调整 OBS/B站直播姬的游戏源。</p>';
  if(!v)return '';
  if(v.kind==='image')return `<div class="parts-heading">${check('lock','等比缩放',v)}<button type="button" class="btn linklike" data-act="replaceLayer" data-item="${id}">${icon('upload',16)}替换图片</button></div>
    ${slider('opacity','不透明度',v,0,100,'%')}<p class="note">图片保留透明通道。取消等比缩放后，可分别调整宽和高。</p>`;
  if(v.kind==='glass')return `${color('color','填充颜色',v)}${slider('opacity','不透明度',v,0,100,'%')}${slider('blur','高斯模糊',v,0,80)}
    <p class="note">可模糊下方的网页图片、文字和组件。直播软件里单独添加的游戏画面不受影响。</p>`;
  const running=v.deadline>now;
  const main=v.kind==='text'?`<label class="layer-wording">文字内容<textarea rows="2" data-layer-prop="text" maxlength="600" placeholder="输入要显示的文字">${esc(v.text)}</textarea></label>`:
    `<div class="layer-time"><label>倒计时长<input type="text" inputmode="text" data-duration value="${fmt(v.duration)}" maxlength="10" aria-label="倒计时长"></label>
    <button type="button" class="btn primary" data-act="runCountdown">${running?'暂停':remainingMs(v,now)===0?'重新开始':remainingMs(v,now)<v.duration*1000?'继续':'开始'}</button>
    <button type="button" class="btn secondary" data-act="resetCountdown">重置</button></div>
    <p class="note">输入分:秒或时:分:秒，也可直接填秒数。计时结束后停在 00:00。</p>`;
  return `${main}
    <div class="parts-heading">${color('color','文字颜色',v)}${check('bold','粗体',v)}</div>
    ${slider('fontSize','字号',v,8,360)}
    <div class="layer-align">${['左对齐','居中','右对齐'].map((name,i)=>`<button type="button" data-act="alignLayer" data-align="${['left','center','right'][i]}" aria-pressed="${v.align===['left','center','right'][i]}">${name}</button>`).join('')}</div>
    <div class="layer-style">${color('strokeColor','描边',v)}${slider('stroke','宽度',v,0,16)}</div>
    <div class="layer-style">${color('shadowColor','阴影',v)}${slider('shadow','模糊',v,0,48)}</div>`;
}
export function effectSliders(c,id){
  const effect=c.widgetFX[id]||{};
  const knob=(prop,label,n,max)=>`<label class="layer-slide">${label}<input type="range" min="0" max="${max}" value="${n}" data-effect="${prop}" data-owner="${id}" aria-label="${layerName(c,id)}${label}" style="--fill:${n*100/max}%"><output>${n} px</output></label>`;
  return `<div class="widget-filter"><div class="parts-heading"><b>高斯模糊</b><button type="button" class="btn linklike" data-act="clearFX" data-item="${id}">${icon('undo',15)}恢复默认</button></div>
    ${c.layers[id]?.kind==='glass'?'':knob('blur','背景',widgetBlur(c,id),80)}
    ${knob('soften','内容',effect.soften||0,48)}
    <p class="note">${id==='rolling'?'背景模糊只跟随每条文字移动。':id==='alerts'?'按卡片模糊。单独设过模糊的卡片优先使用自己的值。':''}背景仅作用于网页内的下层画面。内容模糊会柔化组件本身。</p></div>`;
}
export function layerInspector(c,id,now){
  return `<div class="parts-heading"><b>${layerName(c,id)}</b><button type="button" class="btn linklike" data-act="doneWidget">${icon('check',15)}完成</button></div>
    ${detail(c.layers[id],id,now,c)}
    ${id==='alerts'?'<button type="button" class="btn secondary full" data-act="cardStyle">'+icon('palette',17)+'自定义卡片外观</button>':''}
    ${effectSliders(c,id)}
    <div class="part-coords">${Object.entries({x:'X',y:'Y',w:'宽',h:'高'}).map(([k,l])=>
      `<label>${l} <small>px</small><input type="number" aria-label="组件${l}" data-dim="${k}" min="${k==='w'||k==='h'?1:0}" step="1"></label>`).join('')}</div>
    <div class="part-ops">${[['lowerWidget','置底'],['downWidget','下移'],['upWidget','上移'],['raiseWidget','置顶'],['resetWidget','复位']].map(([name,label])=>`<button type="button" data-act="${name}">${label}</button>`).join('')}</div>`;
}

// Delay the drag so an ordinary tap still opens the inspector, and short swipes scroll.
// The real list remains in place until release. Only the floating row and neighbours animate.
export function installLayerSorting(reorder){
  let hold,drag,animation,suppress;
  const rows=()=>Array.from(document.querySelectorAll('.layer-list [data-card]'));
  const controls=()=>document.getElementById('controls');
  function paint(){
    if(!drag)return;
    const d=drag,offset=d.startTop-d.list.getBoundingClientRect().top;
    const top=d.y-d.grab;
    d.ghost.style.top=top+'px';
    d.to=Math.max(0,Math.min(d.rows.length-1,Math.round((top-d.origin+offset)/d.step)));
    d.rows.forEach((node,i)=>{
      const shift=i===d.from?d.to-i:i>d.from&&i<=d.to?-1:i<d.from&&i>=d.to?1:0;
      node.style.transform=shift?'translateY('+(shift*d.step)+'px)':'';
    });
  }
  function autoScroll(){
    if(!drag)return;
    if(!drag.list.isConnected)return end(false);
    const scroller=controls();
    const nested=scroller.scrollHeight>scroller.clientHeight+1&&getComputedStyle(scroller).overflowY!=='visible';
    const view=nested?scroller.getBoundingClientRect():{top:document.querySelector('.mast').offsetHeight,bottom:innerHeight};
    const dy=drag.y<view.top+42?-1:drag.y>view.bottom-42?1:0;
    if(dy){
      (nested?scroller:window).scrollBy({top:dy*7,behavior:'instant'});
      paint();
    }
    animation=requestAnimationFrame(autoScroll);
  }
  function activate(){
    const d=hold;hold=null;
    if(!d?.row.isConnected)return;
    const list=d.row.parentElement,items=rows();
    if(items.length<2)return;
    const before=d.row.getBoundingClientRect(),scroller=controls();
    list.classList.add('order-active');
    const jump=d.row.getBoundingClientRect().top-before.top;
    if(jump)(scroller.scrollHeight>scroller.clientHeight+1?scroller:window).scrollBy({top:jump,behavior:'instant'});
    const rect=d.row.getBoundingClientRect();
    const ghost=d.row.cloneNode(true);
    ghost.removeAttribute('data-card');ghost.classList.add('layer-ghost');ghost.setAttribute('aria-hidden','true');
    ghost.inert=true;
    Object.assign(ghost.style,{top:rect.top+'px',left:rect.left+'px',width:rect.width+'px',height:rect.height+'px'});
    document.body.append(ghost);d.row.classList.add('sort-origin');
    const from=items.indexOf(d.row),origin=items[0].getBoundingClientRect().top;
    drag={...d,list,ghost,rows:items,from,to:from,grab:d.y-rect.top,origin,startTop:list.getBoundingClientRect().top,
      step:items[1].getBoundingClientRect().top-origin};
    try{list.setPointerCapture(d.pointer)}catch{}
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
      ghost.animate([{scale:'.98'},{scale:'1.025'},{scale:'1'}],{duration:195});
      if(d.touch)navigator.vibrate?.(10);
    }
    autoScroll();
  }
  function end(save){
    if(hold){clearTimeout(hold.timer);hold=null}
    if(!drag)return;
    const d=drag;drag=null;cancelAnimationFrame(animation);
    d.ghost.remove();d.row.classList.remove('sort-origin');d.list.classList.remove('order-active');
    for(const node of d.rows)node.style.transform='';
    if(d.list.hasPointerCapture(d.pointer))d.list.releasePointerCapture(d.pointer);
    suppress=performance.now()+300;
    if(save&&d.to!==d.from&&d.list.isConnected)reorder(d.row.dataset.card,d.to);
  }
  document.addEventListener('pointerdown',e=>{
    if(e.button!==0||!e.isPrimary||drag)return;
    const row=e.target.closest('.layer-list .choose-part')?.closest('[data-card]');
    if(!row)return;
    end(false);
    hold={row,pointer:e.pointerId,x:e.clientX,y:e.clientY,touch:e.pointerType==='touch',timer:setTimeout(activate,315)};
  });
  document.addEventListener('pointermove',e=>{
    if(hold?.pointer===e.pointerId&&Math.hypot(e.clientX-hold.x,e.clientY-hold.y)>7)end(false);
    if(drag?.pointer===e.pointerId){drag.y=e.clientY;paint();if(e.cancelable)e.preventDefault()}
  });
  document.addEventListener('touchmove',e=>{if(drag&&e.cancelable)e.preventDefault()},{passive:false});
  document.addEventListener('contextmenu',e=>{if(e.target.closest('.layer-list [data-card]'))e.preventDefault()});
  for(const type of ['pointerup','pointercancel','lostpointercapture'])document.addEventListener(type,e=>{
    if(hold?.pointer===e.pointerId||drag?.pointer===e.pointerId)end(type==='pointerup');
  });
  document.addEventListener('click',e=>{
    if(e.detail&&performance.now()<suppress&&e.target.closest('.layer-list')){
      e.preventDefault();e.stopImmediatePropagation();suppress=0;
    }
  },true);
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&drag){end(false);e.stopImmediatePropagation();e.preventDefault();return}
    const card=e.target.closest('.layer-list [data-card]');
    if(!card||!e.altKey||!['ArrowUp','ArrowDown'].includes(e.key))return;
    e.preventDefault();e.stopImmediatePropagation();
    const items=rows(),to=items.indexOf(card)+(e.key==='ArrowUp'?-1:1);
    if(to>=0&&to<items.length)reorder(card.dataset.card,to,true);
  },true);
  window.addEventListener('blur',()=>end(false));
  window.addEventListener('resize',()=>end(false));
}
