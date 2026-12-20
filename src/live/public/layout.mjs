import {changeClip,changeTomato,isClip,isPictureLayer} from './widgets.mjs';
import {batchPlacement,translateBoxes,clamp,rect,widgetTypes,widgetOn,widgetRect,widgetValue,fitWidget,gameAspect,defaults,layerDepth,layerStack,reorderPatch,createLayer,fitImage,changeCountdown,remainingMs,parseTime,fmt,widgetLooks,cleanWidgetStyle,isHidden,isLocked,copyComponent,alignedRect,layerFlagPatch,arrangePatch,layerKind,instancePatch,instanceConfig,intersection,placeNear,scenes} from './core.mjs';
import {filterLibrary,layerInspector,layerInfo,layerName,installLayerSorting} from './layers.mjs';
import {positionWidget} from './stage.mjs';
import {refineArtwork} from './resample.mjs';
import {icon} from './icons.mjs';
import {poseAt,rotatedBox,resizeTurned,wrapAngle,anchorOf,copyAt} from './precision.mjs';
import {makeRulers} from './rulers.mjs';
import {transformPanel} from './transform.mjs';

const $=q=>document.querySelector(q);
const posStyle=r=>`left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px`;
const tool=(action,img,title)=>`<button type="button" data-act="${action}" title="${title}" aria-label="${title}">${icon(img,16)}</button>`;
const actions=`${tool('freeTransform','xform','自由变换 (T)')}${tool('raiseWidget','layers','置于顶层')}${tool('resetWidget','undo','恢复自动位置')}${tool('removeWidget','trash','移除组件')}${tool('doneWidget','check','完成编辑')}`;

// This layer sits outside the scaled OBS canvas. Handles retain their size at 720p and 4K.
export function createLayoutEditor(stage,get,commit,openParts,showGameMeasures,refreshAudio=()=>{},{dialog,report}={}){
  const host=stage.container;
  const layer=document.createElement('div');
  layer.className='layout-tools';
  layer.innerHTML=`<div class="axis x" hidden></div><div class="axis y" hidden></div>
    <div class="selection" data-handle="move" hidden>
      <em data-handle="turn" title="拖动旋转，按住 Shift 每次旋转 15°">${icon('undo',13)}</em><s class="origin-pin"></s>
      ${['nw','n','ne','e','se','s','sw','w'].map(edge=>`<i data-handle="${edge}"></i>`).join('')}
    </div><div class="float-tools" hidden><strong></strong>${actions}</div>`;
  host.append(layer);
  const frame=layer.querySelector('.selection'),bar=layer.querySelector('.float-tools');
  let selected='',editing=false,drag=null,hold=null,styleTab='words',snapping=true;
  let multi=false,marked=new Set(),multiScene='';
  const rulers=makeRulers(host,get,commit,dialog,report);
  const transform=transformPanel(stage,get,commit,d=>{
    const el=current(d.id);if(!el)return;
    stage.key='';
    positionWidget(el,d.id,d.box,stage.g,get(),layerDepth(get(),d.id));
    el.style.rotate=d.pose.turn?d.pose.turn+'deg':'';
    if(d.game)gameMeasures(d.box);
    outline(d.box);
  },refresh,report);
  function resetDraft(){
    rulers.cancel();if(transform.active)transform.done();
  }
  function enableTransform(){
    const el=selected&&current(selected);
    if(!el||isLocked(get(),selected)||isHidden(get(),selected))throw Error('请先选中一个可移动的图层。');
    if(!drag&&!transform.active)transform.begin(selected,read(el));
  }
  const deltaFor=e=>{
    const step=e.shiftKey?10:1;
    return {ArrowUp:[0,-step],ArrowDown:[0,step],ArrowLeft:[-step,0],ArrowRight:[step,0]}[e.key];
  };
  function mark(ids=[],active=true){
    cancel();resetDraft();multi=active;marked=new Set(ids);multiScene=get().currentScene;
    selected='';editing=active;refresh();
  }
  function switchMark(id){
    if(!widgetOn(get(),id))return;
    if(!multi){marked.clear();if(selected)marked.add(selected)}
    if(marked.has(id))marked.delete(id);else marked.add(id);
    mark([...marked]);
  }
  function drawMarked(c){
    if(multi&&multiScene!==c.currentScene){multi=false;marked.clear()}
    for(const id of marked)if(!widgetOn(c,id))marked.delete(id);
    const list=$('.layer-list');
    list?.classList.toggle('multi-mode',multi);
    $('[data-act=multiLayer]')?.setAttribute('aria-pressed',String(multi));
    const panel=$('.batch-fields');
    if(panel){
      panel.hidden=!multi;
      panel.querySelector('#batchCount').textContent='已选 '+marked.size+' 层';
      for(const b of panel.querySelectorAll('button:not([data-act=multiDone])'))b.disabled=b.dataset.act==='pasteStyle'?!marked.size||!$('#studio').classList.contains('has-copied-style'):marked.size<2;
    }
    for(const b of document.querySelectorAll('.mark-part')){
      const on=multi&&marked.has(b.dataset.item);
      b.setAttribute('aria-pressed',String(on));b.closest('.part-card').classList.toggle('marked',on);
    }
    for(const el of stage.el.querySelectorAll('[data-widget]'))el.classList.toggle('batch-marked',multi&&marked.has(el.dataset.widget));
    for(const b of document.querySelectorAll('[data-act=selectGroup]')){
      const group=c.groups.find(g=>g.id===b.dataset.item);
      b.setAttribute('aria-pressed',String(!!(multi&&group&&group.items.length===marked.size&&group.items.every(id=>marked.has(id)))));
    }
    const search=$('#searchLayers');
    if(search&&!search.dataset.ready){search.dataset.ready='1';filterLibrary(search.value)}
  }
  function movingBoxes(){
    const c=get(),all=bounds();
    return Object.fromEntries([...marked].filter(id=>all[id]&&!isLocked(c,id)).map(id=>[id,all[id]]));
  }
  function saveBoxes(boxes){
    const c=get(),widgets={...c.widgets};
    for(const [id,r] of Object.entries(boxes)){
      if(!isLocked(c,id)&&!isHidden(c,id))widgets[id]=widgetValue(r,stage.g,layerDepth(c,id));
    }
    commit({widgets},{render:false,label:'移动多选图层'});refresh();
  }
  function canvasPick(id){
    const group=get().groups.find(g=>g.items.includes(id));
    if(multi&&marked.has(id))return;
    if(group){openParts();mark(group.items);return}
    select(id,true,true);
  }
  const setLyrics=(patch,merge='')=>{
    const c=get(),base=instanceConfig(c,selected).lyricsStyle;
    commit(instancePatch(c,selected,{lyricsStyle:{...base,...patch}}),{render:false,merge:merge?selected+'-'+merge:''});
    const label=document.querySelector('[data-card="'+selected+'"] small');if(label)label.textContent=layerInfo(get(),selected);
  };
  const current=id=>stage.get(`[data-widget="${id}"]`);
  function surface(){
    const a=stage.el.getBoundingClientRect(),b=host.getBoundingClientRect();
    return {x:a.left-b.left,y:a.top-b.top,k:a.width/stage.g.w,left:a.left,top:a.top};
  }
  function read(el){
    const {left,top,k}=surface(),r=el.getBoundingClientRect();
    if(el.style.rotate&&el.style.rotate!=='0deg'){
      // Rotation changes the screen bounding box, never the layout size.
      const w=el.offsetWidth,h=el.offsetHeight;
      return rect((r.left+r.width/2-left)/k-w/2,(r.top+r.height/2-top)/k-h/2,w,h);
    }
    return rect((r.left-left)/k,(r.top-top)/k,r.width/k,r.height/k);
  }
  function setFields(r){
    const fields=$('#partFields');
    if(!fields)return;
    fields.hidden=!selected||!r;
    if(fields.hidden){fields.replaceChildren();fields.dataset.id='';return}
    const card=document.querySelector(`[data-card="${selected}"]`);
    if(card&&card.nextElementSibling!==fields)card.after(fields);
    if(fields.dataset.id!==selected){
      fields.dataset.id=selected;
      fields.innerHTML=layerInspector(get(),selected,stage.now(),styleTab);
      fields.querySelector('[data-act=pasteStyle]').disabled=!$('#studio').classList.contains('has-copied-style');
      const fx=get().widgetFX[selected];
      for(const input of fields.querySelectorAll('input,button')){
        const d=input.dataset;
        const prop=d.wsProp||d.wsHex||d.prop;
        const text=['textShadow','textShadowColor'].includes(prop)||d.lyricsProp==='shadow'||['shadow','shadowColor'].includes(d.layerProp);
        const panel=['shadow','shadowColor'].includes(prop);
        if(text&&fx?.typeShadow||panel&&fx?.dropShadow)input.disabled=true;
      }
      refreshAudio();
    }
    for(const input of fields.querySelectorAll('[data-dim]'))if(input!==document.activeElement||drag)input.value=r[input.dataset.dim];
  }
  function outline(r){
    const s=surface(),x=s.x+r.x*s.k,y=s.y+r.y*s.k,w=r.w*s.k,h=r.h*s.k;
    const pose=transform.active?.pose||poseAt(get(),selected);
    frame.style.cssText=posStyle({x,y,w,h})+';rotate:'+pose.turn+'deg;--ox:'+(pose.pivot%3)*50+'%;--oy:'+Math.floor(pose.pivot/3)*50+'%';
    frame.classList.toggle('turn-ready',!!transform.active&&!transform.active.game);
    const topHandle=anchorOf(r,{turn:pose.turn,pivot:1});
    const tx=s.x+topHandle.x*s.k,ty=s.y+topHandle.y*s.k;
    frame.classList.toggle('turn-inset',ty<36||tx<36||tx>host.clientWidth-36||ty>host.clientHeight-36);
    frame.classList.toggle('tiny',h<35||w<55);
    bar.querySelector('strong').textContent=r.w+' × '+r.h;
    bar.style.left=clamp(x+w/2-bar.offsetWidth/2,3,Math.max(3,host.clientWidth-bar.offsetWidth-3))+'px';
    const above=y-bar.offsetHeight-10,below=y+h+10;
    bar.style.top=clamp(above>=2?above:below+bar.offsetHeight<host.clientHeight?below:y+9,3,Math.max(3,host.clientHeight-bar.offsetHeight-3))+'px';
    setFields(r);
  }
  function refresh(){
    const c=get();if(!c||!stage.g)return;
    if(transform.active&&(transform.active.source!==c||transform.active.id!==selected))transform.done(false,false);
    drawMarked(c);
    const toggle=$('[data-act=arrange]');
    toggle.setAttribute('aria-pressed',String(editing));
    toggle.querySelector('span').textContent=editing?'完成布局':'编辑布局';
    host.classList.toggle('arranging',editing);
    rulers.refresh(editing,stage.g);
    const snapBox=$('#snapLayers');if(snapBox)snapBox.checked=snapping;
    for(const slot of stage.el.querySelectorAll('.obs-outline'))if(!editing)slot.remove();
    for(const id of layerStack(c)){
      if(!editing||layerKind(c,id)!=='avatar'||isHidden(c,id)||current(id)||instanceConfig(c,id).avatar!=='obs')continue;
      const r=widgetRect(c,id,stage.g)||stage.g.avatar;
      stage.el.insertAdjacentHTML('beforeend',`<div class="obs-outline" data-widget="${id}" style="${posStyle(r)};z-index:${layerDepth(c,id)}">外部形象</div>`);
    }
    for(const el of stage.el.querySelectorAll('[data-widget]'))el.classList.toggle('layer-locked',isLocked(c,el.dataset.widget));
    const item=selected&&current(selected);
    if(selected&&!widgetOn(c,selected))selected='';
    for(const card of document.querySelectorAll('[data-card]')){
      card.classList.toggle('chosen',card.dataset.card===selected);
      card.querySelector('.choose-part')?.setAttribute('aria-expanded',String(card.dataset.card===selected));
    }
    frame.hidden=bar.hidden=!selected||!item||isLocked(c,selected)||isHidden(c,selected);
    bar.hidden=frame.hidden||!!transform.active;
    const t=$('.editing-buttons [data-act=freeTransform]');if(t)t.disabled=frame.hidden;
    if(!frame.hidden)outline(transform.active?.box||drag?.last||read(item));
    else if(selected)setFields(item?read(item):widgetRect(c,selected,stage.g)||rect(0,0,0,0));
    else setFields(null);
    if(!drag&&!transform.active){noteOverlap();showGameMeasures(selected)}
  }
  function guides(x=null,y=null){
    for(const [dir,value] of [['x',x],['y',y]]){
      const line=layer.querySelector('.axis.'+dir);
      line.hidden=value===null;
      if(!line.hidden){const s=surface();line.style[dir==='x'?'left':'top']=(s[dir]+s.k*value)+'px'}
    }
  }
  function gameMeasures(r){
    const out=$('#gameMeasures strong'),coords=document.querySelectorAll('#gameMeasures .coord b');
    if(out)out.textContent=r.w+' × '+r.h;
    if(coords.length===2){coords[0].textContent=r.x;coords[1].textContent=r.y}
  }
  function cancel(){
    if(hold)clearTimeout(hold.timer);
    hold=null;
    const d=drag;drag=null;
    for(const ghost of d?.ghosts||[])ghost.remove();
    if(d?.last&&transform.active)transform.change(d.base,d.pose);
    else if(d?.last&&d.el.isConnected){
      stage.key='';stage.set(get(),stage.example);
      if(layerKind(get(),d.id)==='game')showGameMeasures(selected);
    }
    host.classList.remove('dragging-part');guides();
  }
  function finish(){
    cancel();resetDraft();multi=false;marked.clear();selected='';editing=false;refresh();
  }
  function select(id,open=false,reveal=false){
    resetDraft();multi=false;marked.clear();editing=true;selected=id;
    const switched=open?openParts():false;
    refresh();
    if(reveal&&id)showFields(!switched,true);
  }
  function save(id,r,z){
    const c=get(),g=stage.g,newZ=z??layerDepth(c,id);
    if(isLocked(c,id)||isHidden(c,id))return;
    const patch={widgets:{...c.widgets,[id]:widgetValue(fitWidget(id,r,g,'',c),g,newZ)}};
    if(id==='game'&&!c.layerOrder.length)patch.layerOrder=layerStack(c,true);
    // A geometry change must not detach the inspector or reset its scroll.
    const original=widgetRect(c,id,g);
    const resized=original&&(original.w!==r.w||original.h!==r.h);
    commit(patch,{render:false,label:resized?'缩放组件':'移动组件'});
    const caption=document.querySelector(`[data-card="${id}"] .part-caption small`);
    if(caption&&!c.groups.some(group=>group.items.includes(id)))caption.textContent=layerInfo(get(),id);
    refresh();
  }
  function reorder(id,to,keyboard=false){
    const c=get(),order=layerStack(c),from=order.indexOf(id);
    to=clamp(to,0,order.length-1);
    if(from<0||to===from||isLocked(c,id))return;
    order.splice(from,1);order.splice(to,0,id);
    commit(reorderPatch(c,order));
    const row=document.querySelector(`[data-card="${id}"] .choose-part`);
    if(keyboard)row?.focus({preventScroll:true});
    if(row&&!matchMedia('(prefers-reduced-motion: reduce)').matches)row.animate(
      [{transform:'scale(.98)',opacity:.75},{transform:'scale(1)',opacity:1}],{duration:180});
    if(keyboard)row?.scrollIntoView({block:'nearest'});
  }
  installLayerSorting(reorder);
  function showFields(smooth=false,fromCanvas=false){
    const fields=$('#partFields');
    if(!fields||fields.hidden||document.fullscreenElement)return;
    const card=fields.previousElementSibling;
    if(!card)return;
    const controls=$('#controls');
    if(controls&&getComputedStyle(controls).overflowY!=='visible'){
      // offsetParent can skip #controls entirely during a tab transition.
      // Compare in one coordinate system, relative to the scrollport.
      const view=controls.getBoundingClientRect(),head=card.getBoundingClientRect();
      const foot=fields.getBoundingClientRect(),pad=10;
      const top=head.top-view.top,bottom=foot.bottom-view.top;
      let delta=0;
      if(fromCanvas||top<pad||foot.bottom-head.top>controls.clientHeight-2*pad)delta=top-pad;
      else if(bottom>controls.clientHeight-pad)delta=bottom-controls.clientHeight+pad;
      if(Math.abs(delta)>1){
        controls.scrollBy({top:delta,behavior:smooth&&!matchMedia('(prefers-reduced-motion: reduce)').matches?'smooth':'instant'});
      }
      return;
    }
    if(fromCanvas)return;
    const viewport=innerHeight-135;
    if(card.offsetHeight+fields.offsetHeight+14<viewport){
      card.scrollIntoView({block:'nearest',behavior:'instant'});
      fields.scrollIntoView({block:'nearest',behavior:'instant'});
    }else card.scrollIntoView({block:'start',behavior:'instant'});
  }
  function bounds(includeHidden=false){
    const c=get();
    return Object.fromEntries(layerStack(c).filter(id=>(includeHidden||!isHidden(c,id))&&current(id)).map(id=>[id,read(current(id))]));
  }
  function noteOverlap(){
    const note=$('#partFields .overlap-note');
    if(!note||!selected)return;
    const c=get(),boxes=bounds(),r=boxes[selected];
    const hits=!r||layerKind(c,selected)==='game'?[]:Object.entries(boxes)
      .filter(([id,other])=>id!==selected&&layerKind(c,id)!=='game'&&intersection(r,other)>Math.min(r.h*r.w,other.w*other.h)*.12);
    note.hidden=!hits.length;
    note.textContent=hits.length?'与'+hits.slice(0,2).map(([id])=>'「'+layerName(c,id)+'」').join('、')+'重叠，可以继续叠放。':'';
  }
  function flag(id,prop){
    const c=get();if(!widgetOn(c,id))return;
    cancel();
    const value=!c.layerState?.[id]?.[prop];
    if(value&&selected===id&&prop==='hidden')selected='';
    const patch=layerFlagPatch(c,id,prop,value);
    if(prop==='locked'&&value&&!c.widgets[id]){
      const el=current(id),r=el?read(el):widgetRect(c,id,stage.g);
      if(r?.w&&r.h){
        patch.widgets={...c.widgets,[id]:widgetValue(r,stage.g,layerDepth(c,id))};
        if(!c.layerOrder.length)patch.layerOrder=layerStack(c,true);
      }
    }
    commit(patch);refresh();
  }
  function duplicate(id){
    const c=get(),el=current(id);
    if(!widgetOn(c,id))return;
    const result=copyComponent(c,id,el&&read(el));
    multi=false;marked.clear();selected=result.id;editing=true;commit(result.patch);refresh();showFields();
  }
  function align(edge){
    const c=get(),el=current(selected),g=stage.g;
    if(!el||isHidden(c,selected)||isLocked(c,selected))return;
    const anchor=$('#alignBase')?.value;
    const target=anchor!=='canvas'&&current(anchor);
    const ref=target?read(target):rect(0,0,g.w,g.h);
    save(selected,edge==='fit'?ref:alignedRect(read(el),ref,edge));
    const picker=$('#alignBase');if(picker)picker.value=anchor;
  }
  function add(kind,options={}){
    const c=get();
    if(Object.hasOwn(widgetTypes,kind)){
      if(!widgetOn(c,kind)&&(kind!=='game'||c.scene==='game'))return toggle(kind);
      const initial=kind==='title'?{title:c[scenes[c.scene].field]}:kind==='nameTag'?{streamer:c.streamer}:
        kind==='avatar'?{avatar:c.avatar,avatarFile:c.avatarFile}:kind==='gallery'?{galleryItems:c.galleryItems,imageCrops:c.imageCrops}: {};
      options={options:initial};
    }
    const {id,patch}=createLayer(c,kind,options);
    const view={...c,...patch},r=widgetRect(view,id,stage.g);
    const occupied=Object.entries(bounds()).filter(([key])=>layerKind(c,key)===kind).map(([,b])=>b);
    if(occupied.length){
      const placed=placeNear(view,id,stage.g,r,occupied);
      if(placed.x!==r.x||placed.y!==r.y)patch.widgets[id]=widgetValue(placed,stage.g,layerDepth(view,id));
    }
    multi=false;marked.clear();selected=id;editing=true;commit(patch);refresh();showFields();
  }
  function update(id,patch,render=true,merge=''){
    const c=get(),v=c.layers[id];
    if(!v||isPictureLayer(v.kind)&&isLocked(c,id)&&('lock' in patch||'file' in patch))return;
    const changed={...v,...patch},layers={...c.layers,[id]:changed};
    const cfg={layers};
    if(isPictureLayer(changed.kind)&&(patch.lock||patch.file)){
      const g=stage.g,b=widgetRect(c,id,g);
      let box=b;
      if(changed.lock){
        const w=Math.min(b.w,g.h*changed.aspect,g.w),h=w/changed.aspect;
        box=fitImage({x:b.x,y:b.y,w,h},g,changed.aspect);
      }
      cfg.widgets={...c.widgets,[id]:widgetValue(box,g,layerDepth(c,id))};
    }
    commit(cfg,{render,merge});
    if(!render){
      const label=document.querySelector(`[data-card="${id}"] small`);
      if(label)label.textContent=layerInfo(get(),id);
    }
  }
  function timer(op,seconds){
    const v=get().layers[selected];
    if(v?.kind==='countdown')update(selected,changeCountdown(v,op,stage.now(),seconds));
  }
  function updateCountdownButton(){
    const run=$('[data-act=runCountdown]'),v=get()?.layers[selected];
    if(!run||v?.kind!=='countdown')return;
    const left=remainingMs(v,stage.now());
    run.textContent=!left?'重新开始':v.deadline?'暂停':left<v.duration*1000?'继续':'开始';
  }
  function toggle(id){
    const c=get(),on=widgetOn(c,id),patch={};
    if(on&&isLocked(c,id))return;
    if(on)patch.groups=c.groups.map(g=>({...g,items:g.items.filter(k=>k!==id)})).filter(g=>g.items.length>1);
    if(!on||isHidden(c,id))Object.assign(patch,layerFlagPatch(c,id,'hidden',false));
    if(c.layers[id]){
      const layers={...c.layers},widgets={...c.widgets};
      delete layers[id];delete widgets[id];
      if(selected===id)selected='';
      commit({...patch,layers,widgets,layerOrder:c.layerOrder.filter(key=>key!==id)});
      refresh();return;
    }
    if(id==='avatar'){
      if(on)patch.avatarLast=c.avatar;
      patch.avatar=on?'none':c.avatar==='none'?c.avatarLast:c.avatar;
    }else patch[widgetTypes[id].flag||id]=!on;
    if(!on){
      if(id==='gallery'&&!c.galleryItems.length)patch.galleryItems=defaults.galleryItems;
      if(id==='nameTag'&&!c.streamer)patch.streamer='主播';
      if(id==='title'&&!c.title&&c.scene==='game')patch.title='直播标题';
      if(c.layout==='solo'&&['avatar','chat'].includes(id)&&!c.widgets[id]){
        const g=stage.g,w=365*g.u,h=440*g.u;
        patch.widgets={...c.widgets,[id]:widgetValue(rect(g.w-w-g.p,id==='chat'?g.top.h:g.h-h-g.p,w,h),g,layerDepth(c,id))};
      }
    }
    if(selected===id)selected='';
    commit(patch);
    if(!on){select(id);showFields()}else refresh();
  }
  function action(act,id){
    if(act==='freeTransform')return enableTransform();
    if(['rulers','guideToggle','guideMenu'].includes(act)){
      if(!editing)select('',true);
      if(act==='guideToggle'&&!get().layoutGuides.length)return rulers.action('guideMenu');
      return rulers.action(act);
    }
    if(act==='multiLayer'||act==='multiDone')return mark(act==='multiLayer'&&selected?[selected]:[],act==='multiLayer'&&!multi);
    if(act==='markLayer'||act==='pickWidget'&&multi)return switchMark(id);
    if(act==='selectGroup'){
      const g=get().groups.find(g=>g.id===id);
      if(g)mark(g.items);
      return;
    }
    if(act==='batchAlign'){
      const boxes=bounds(),ids=[...marked].filter(key=>boxes[key]);
      if(ids.length<2)throw Error('请选择至少两个可见图层。');
      commit(batchPlacement(get(),ids.slice(1),boxes,id,boxes[ids[0]],stage.g));refresh();return;
    }
    if(act==='fitTarget')return align('fit');
    if(act==='tomatoAction'&&get().layers[selected]?.kind==='pomodoro')return update(selected,changeTomato(get().layers[selected],id,stage.now()));
    if(act==='clipAction'&&isClip(get().layers[selected]?.kind))return update(selected,changeClip(get().layers[selected],id,stage.now()));
    if(act==='arrange'){if(editing)finish();else select('',true);return}
    if(act==='doneWidget')return finish();
    if(act==='toggleWidget')return toggle(id);
    if(act==='pickWidget'){
      if(selected===id){selected='';refresh();return}
      select(id);showFields();return;
    }
    if(act==='runCountdown'||act==='resetCountdown')return timer(act==='runCountdown'?'toggle':'reset');
    if(act==='alignLayer')return update(selected,{align:id});
    if(act==='alignLyrics'&&layerKind(get(),selected)==='lyrics'){
      setLyrics({align:id},'lyrics-align');
      for(const b of document.querySelectorAll('#partFields [data-act=alignLyrics]'))b.setAttribute('aria-pressed',String(b.dataset.align===id));
      return;
    }
    if(act==='clockTheme'&&selected&&layerKind(get(),selected)==='clock'){
      const c=get(),style={...c.widgetStyles[selected]},currentFace=instanceConfig(c,selected).clockFace;
      const presets={
        ice:['#1853cc','#35cdfc',117,'#4cceff',36,9],
        dusk:['#9534ca','#ff784c',110,'#ff6e8f',26,12],
        neon:['#f1fbff','#75f6ff',180,'#008bff',94,10]
      };
      const face={...defaults.clockFace,blink:currentFace.blink},values=presets[id];
      if(values){
        const [color,end,angle,glow,power,blur]=values;
        style.color=color;Object.assign(face,{gradient:true,end,angle,glow,power,blur});
      }else delete style.color;
      commit({...instancePatch(c,selected,{clockFace:face}),widgetStyles:{...c.widgetStyles,[selected]:style}},{label:'时钟数字效果'});
      return;
    }
    if(act==='wsTab'){
      styleTab=id==='surface'?'surface':'words';
      const fields=$('#partFields');if(fields&&selected){fields.dataset.id='';refresh()}
      return;
    }
    if(act==='wsReset'&&selected){
      const widgetStyles={...get().widgetStyles};delete widgetStyles[selected];
      commit({widgetStyles},{render:false});
      const fields=$('#partFields');if(fields){fields.dataset.id='';refresh()}
      return;
    }
    if(act==='wsAuto'&&selected){
      const cur={...(get().widgetStyles?.[selected]||{})};delete cur[id];
      const next=cleanWidgetStyle(cur),widgetStyles={...get().widgetStyles};
      if(Object.keys(next).length)widgetStyles[selected]=next;else delete widgetStyles[selected];
      commit({widgetStyles},{render:false});
      const fields=$('#partFields');if(fields){fields.dataset.id='';refresh()}
      return;
    }
    if(act==='wsLook'&&selected&&Object.hasOwn(widgetLooks,id)){
      const c=get(),cur=c.widgetStyles?.[selected]||{},preset=widgetLooks[id];
      const widgetStyles={...c.widgetStyles},widgetFX={...c.widgetFX};
      if(id==='auto'){
        const keep={...cur};
        for(const k of ['fill','alpha','radius','border','borderColor','shadow','shadowColor','color','subColor','outline','outlineColor','textShadow','textShadowColor'])delete keep[k];
        const cleaned=cleanWidgetStyle(keep);
        if(Object.keys(cleaned).length)widgetStyles[selected]=cleaned;else delete widgetStyles[selected];
        const {blur,...fx}=widgetFX[selected]||{};
        if(Object.keys(fx).length)widgetFX[selected]=fx;else delete widgetFX[selected];
      }else{
        widgetStyles[selected]=cleanWidgetStyle({...cur,...preset});
        const blur={frost:20,midnight:18,clean:0,bare:0}[id];
        if(Number.isFinite(blur))widgetFX[selected]={...(widgetFX[selected]||{}),blur};
      }
      commit({widgetStyles,widgetFX},{render:false});
      const fields=$('#partFields');if(fields){fields.dataset.id='';refresh()}
      return;
    }
    if(act==='hideWidget')return flag(id,'hidden');
    if(act==='lockWidget')return flag(id,'locked');
    if(act==='copyWidget')return duplicate(id);
    if(act==='alignWidget')return align(id);
    if(act==='smartArrange'){
      const patch=arrangePatch(get(),bounds(),stage.g);
      const n=Object.keys(patch.widgets).filter(key=>patch.widgets[key]!==get().widgets[key]).length;
      if(n)commit(patch);
      return n;
    }
    if(act==='resetWidgets'){
      const c=get(),widgets=Object.fromEntries(Object.entries(c.widgets).filter(([key])=>isLocked(c,key)));
      const layerState={...c.layerState};
      for(const [id,flags] of Object.entries(layerState))if(!flags.locked){
        const {turn,pivot,...saved}=flags;layerState[id]=saved;
      }
      finish();commit({widgets,layerState,layerOrder:layerStack(c).some(key=>isLocked(c,key))?c.layerOrder:[]});return;
    }
    if(!selected||isLocked(get(),selected))return;
    const item=current(selected);
    if(!item)return;
    if(act==='removeWidget')return toggle(selected);
    if(act==='resetWidget'){
      const widgets={...get().widgets},flags={...get().layerState[selected]};delete widgets[selected];
      delete flags.turn;delete flags.pivot;
      commit({widgets,layerState:{...get().layerState,[selected]:flags}});refresh();return;
    }
    const order=layerStack(get()),at=order.indexOf(selected);
    const targets={raiseWidget:0,lowerWidget:order.length-1,upWidget:at-1,downWidget:at+1};
    if(Object.hasOwn(targets,act))reorder(selected,targets[act]);
  }
  function begin(e,id,edge){
    const el=current(id);if(!el||isLocked(get(),id)||isHidden(get(),id))return;
    const g=stage.g,base=transform.active?.box||read(el),s=surface();
    const pose=transform.active?.pose||poseAt(get(),id);
    const xs=[...rulers.values('x'),0,g.w/2,g.w],ys=[...rulers.values('y'),0,g.h/2,g.h];
    const add=r=>{xs.push(r.x,r.x+r.w,r.x+r.w/2);ys.push(r.y,r.y+r.h,r.y+r.h/2)};
    const batch=multi&&marked.has(id)&&edge==='move'?movingBoxes():null;
    if(layerKind(get(),id)!=='game'&&!batch?.game)add(get().scene==='game'&&get().showGame&&!isHidden(get(),'game')?g.game:g.space);
    for(const other of stage.el.querySelectorAll('[data-widget]'))if(other!==el&&!batch?.[other.dataset.widget]&&!isHidden(get(),other.dataset.widget))add(rotatedBox(read(other),poseAt(get(),other.dataset.widget).turn));
    const copy=!!(e.altKey&&edge==='move'&&!transform.active);
    drag={id,el,pose,edge,base,batch,px:e.clientX,py:e.clientY,pointer:e.pointerId,k:s.k,xs,ys,copy,ghosts:[]};
    if(edge==='turn'){
      const p=anchorOf(base,pose);
      drag.cx=s.left+p.x*s.k;drag.cy=s.top+p.y*s.k;
      drag.from=Math.atan2(e.clientY-drag.cy,e.clientX-drag.cx);
    }
    host.classList.add('dragging-part');
    if(!host.hasPointerCapture(e.pointerId))host.setPointerCapture(e.pointerId);
  }
  host.addEventListener('pointerdown',e=>{
    if(!e.isPrimary||e.button!==0||e.target.closest('.float-tools'))return;
    const handle=e.target.closest('[data-handle]'),el=e.target.closest('[data-widget]');
    if(transform.active&&!handle)return;
    if(!handle&&!el){if(multi)mark([],false);else if(editing){selected='';refresh()}return}
    if(!handle&&(isLocked(get(),el.dataset.widget)||isHidden(get(),el.dataset.widget)))return;
    if(!handle&&el.dataset.widget===host.dataset.avatarTarget&&host.classList.contains('place-avatar')&&!editing)return;
    e.preventDefault();
    if(e.target.ownerDocument.activeElement?.matches('input,textarea,select,[contenteditable]'))e.target.ownerDocument.activeElement.blur();
    if(handle){
      if((e.ctrlKey||e.metaKey)&&!transform.active&&handle.dataset.handle==='move'){openParts();switchMark(selected);return}
      if(!$('#partFields')&&!transform.active)select(selected,true,true);
      begin(e,selected,handle.dataset.handle);return;
    }
    const id=el.dataset.widget;
    if(e.ctrlKey||e.metaKey){openParts();switchMark(id);return}
    if(editing||e.pointerType!=='touch'){canvasPick(id);begin(e,id,'move');return}
    host.setPointerCapture(e.pointerId);
    hold={id,pointer:e.pointerId,x:e.clientX,y:e.clientY,timer:setTimeout(()=>{
      if(!hold||!el.isConnected){hold=null;return}
      hold=null;canvasPick(id);begin(e,id,'move');
    },290)};
  });
  host.addEventListener('contextmenu',e=>{if(e.target.closest('[data-widget],.layout-tools'))e.preventDefault()});
  function snap(list,edges,tol){
    let d=tol,line=null;
    for(const edge of edges)for(const at of list)if(Math.abs(edge-at)<Math.abs(d)){d=at-edge;line=at}
    return [line===null?0:d,line];
  }
  function dragNode(d,id){
    const source=current(id);if(!d.copy)return source;
    const ghost=d.ghosts.find(node=>node.dataset.cloneOf===id);
    if(ghost)return ghost;
    const copy=source.cloneNode(true);
    copy.dataset.cloneOf=id;copy.removeAttribute('data-widget');copy.inert=true;
    copy.classList.add('clone-ghost');copy.classList.remove('batch-marked');
    copy.setAttribute('aria-hidden','true');
    for(const node of copy.querySelectorAll('[id]'))node.removeAttribute('id');
    for(const video of copy.querySelectorAll('video')){video.muted=true;video.autoplay=false;video.preload='none'}
    stage.el.append(copy);d.ghosts.push(copy);
    return copy;
  }
  host.addEventListener('pointermove',e=>{
    if(hold&&hold.pointer===e.pointerId&&Math.hypot(e.clientX-hold.x,e.clientY-hold.y)>7){
      clearTimeout(hold.timer);hold=null;
    }
    const d=drag;if(!d||d.pointer!==e.pointerId||!d.el.isConnected)return;
    const dx=(e.clientX-d.px)/d.k,dy=(e.clientY-d.py)/d.k;
    if(!d.last&&Math.hypot(dx,dy)*d.k<(d.copy?3:1))return;
    const b=d.base,edge=d.edge,move=edge==='move',tol=!snapping||e.shiftKey?0:6/d.k;
    if(edge==='turn'){
      const diff=Math.atan2(e.clientY-d.cy,e.clientX-d.cx)-d.from;
      const degrees=d.pose.turn+diff*180/Math.PI;
      transform.rotate(e.shiftKey?Math.round(degrees/15)*15:wrapAngle(degrees),b,d.pose);
      d.last=transform.active.box;
      return;
    }
    if(d.pose.turn&&!move){
      d.last=resizeTurned(get(),d.id,stage.g,b,d.pose.turn,edge,dx,dy);
      if(transform.active)transform.change(d.last);
      else {positionWidget(d.el,d.id,d.last,stage.g,get(),10001);outline(d.last)}
      return;
    }
    let l=b.x,t=b.y,r=l+b.w,bottom=t+b.h;
    if(move||edge.includes('w'))l+=dx;
    if(move||edge.includes('e'))r+=dx;
    if(move||edge.includes('n'))t+=dy;
    if(move||edge.includes('s'))bottom+=dy;
    const visible=rotatedBox({x:l,y:t,w:r-l,h:bottom-t},d.pose.turn);
    const [ax,gx]=snap(d.xs,move?[visible.x,visible.x+visible.w,(l+r)/2]:edge.includes('w')?[l]:edge.includes('e')?[r]:[],tol);
    const [ay,gy]=snap(d.ys,move?[visible.y,visible.y+visible.h,(t+bottom)/2]:edge.includes('n')?[t]:edge.includes('s')?[bottom]:[],tol);
    if(move||edge.includes('w'))l+=ax;
    if(move||edge.includes('e'))r+=ax;
    if(move||edge.includes('n'))t+=ay;
    if(move||edge.includes('s'))bottom+=ay;
    if(d.batch){
      d.moved=translateBoxes(d.batch,stage.g,l-b.x,t-b.y);d.last=d.moved[d.id];
      for(const [key,r] of Object.entries(d.moved)){
        const el=dragNode(d,key);
        if(el)positionWidget(el,key,r,stage.g,get(),d.copy?10001:layerDepth(get(),key));
      }
      guides(gx,gy);return;
    }
    const next=fitWidget(d.id,{x:l,y:t,w:r-l,h:bottom-t},stage.g,move?'':edge,get());
    d.last=next;
    if(transform.active){transform.change(next);guides(gx,gy);return}
    positionWidget(dragNode(d,d.id),d.id,next,stage.g,get(),10001);
    if(!move)for(const img of d.el.querySelectorAll('img[data-artwork]'))refineArtwork(img,85);
    if(layerKind(get(),d.id)==='game')gameMeasures(next);
    outline(next);guides(gx,gy);
  });
  function release(e){
    if(hold?.pointer===e.pointerId){
      const id=hold.id;clearTimeout(hold.timer);hold=null;
      if(e.type==='pointerup'&&current(id))canvasPick(id);
    }
    const d=drag;if(!d||d.pointer!==e.pointerId)return;
    if(e.type!=='pointerup'||!d.el.isConnected){cancel();refresh();return}
    drag=null;guides();host.classList.remove('dragging-part');
    if(!d.last||transform.active)return;
    if(d.copy){
      for(const ghost of d.ghosts)ghost.remove();
      try{
        const {ids,patch}=copyAt(get(),d.moved||{[d.id]:d.last},stage.g);
        commit(patch,{label:'拖动复制'});
        if(ids.length>1)mark(ids);else select(ids[0],true,true);
      }catch(err){report(err);refresh()}
      return;
    }
    d.el.style.zIndex=String(layerDepth(get(),d.id));
    if(d.moved)saveBoxes(d.moved);else save(d.id,d.last);
  }
  for(const name of ['pointerup','pointercancel','lostpointercapture'])host.addEventListener(name,release);
  window.addEventListener('blur',()=>{cancel();refresh()});
  function editProperty(e){
    const input=e.target;
    if(input.id==='snapLayers'){snapping=input.checked;return}
    if(input.matches('[data-lyrics-bg]')&&layerKind(get(),selected)==='lyrics'&&e.type==='change'){
      const alpha=input.checked?(instanceConfig(get(),selected).lyricsStyle.bgOpacity||58):0;
      const slider=$('#partFields [data-lyrics-prop=bgOpacity]');
      if(slider){slider.value=String(alpha);slider.style.setProperty('--fill',alpha+'%');slider.closest('label').querySelector('output').textContent=alpha+'%'}
      setLyrics({bgOpacity:alpha},'lyrics-bgOpacity');
      return;
    }
    const lprop=input.dataset.lyricsProp;
    if(lprop&&layerKind(get(),selected)==='lyrics'){
      const value=input.type==='range'?Number(input.value):input.value;
      if(input.type==='range'){
        input.closest('label').querySelector('output').textContent=value+input.dataset.unit;
        input.style.setProperty('--fill',(value-input.min)*100/(Number(input.max)-Number(input.min))+'%');
        if(lprop==='bgOpacity'){const box=$('#partFields [data-lyrics-bg]');if(box)box.checked=value>0}
      }
      const patch={[lprop]:value};
      if(lprop==='bgColor'&&!instanceConfig(get(),selected).lyricsStyle.bgOpacity){
        patch.bgOpacity=58;
        const box=$('#partFields [data-lyrics-bg]');if(box)box.checked=true;
        const slider=$('#partFields [data-lyrics-prop=bgOpacity]');
        if(slider){slider.value='58';slider.style.setProperty('--fill','58%');slider.closest('label').querySelector('output').textContent='58%'}
      }
      setLyrics(patch,'lyrics-'+lprop);
      return;
    }
    const field=input.dataset.clockFace;
    if(field&&selected&&layerKind(get(),selected)==='clock'){
      const face=instanceConfig(get(),selected).clockFace;
      const value=input.type==='checkbox'?input.checked:input.type==='range'?Number(input.value):input.value;
      if(!Object.hasOwn(face,field)||face[field]===value)return;
      if(input.type==='range'){
        input.style.setProperty('--fill',(value/input.max*100)+'%');
        input.closest('label').querySelector('output').textContent=value+input.dataset.unit;
      }
      commit(instancePatch(get(),selected,{clockFace:{...face,[field]:value}}),
        {render:input.type==='checkbox',label:'时钟数字效果',merge:input.type==='checkbox'?'':selected+'-face-'+field});
      return;
    }
    const wsHex=input.dataset.wsHex;
    if(wsHex&&selected&&e.type==='change'){
      let hex=input.value.trim().replace(/^#/,'');
      if(/^[a-f0-9]{3}$/i.test(hex))hex=[...hex].map(ch=>ch+ch).join('');
      if(/^[a-f0-9]{6}$/i.test(hex)){
        const value='#'+hex.toLowerCase();
        const cur={...(get().widgetStyles?.[selected]||{}),[wsHex]:value};
        commit({widgetStyles:{...get().widgetStyles,[selected]:cleanWidgetStyle(cur)}},{render:false,merge:selected+'-ws-'+wsHex});
        const fields=$('#partFields');if(fields){fields.dataset.id='';refresh()}
      }else{
        const picker=input.parentElement?.querySelector('input[type=color]');
        if(picker)input.value=picker.value.toUpperCase();
      }
      return;
    }
    const wsProp=input.dataset.wsProp;
    if(wsProp&&selected&&!e.isComposing){
      const value=input.type==='range'||wsProp==='weight'?Number(input.value):input.value;
      if(input.type==='range'){
        const digits=Number(input.dataset.digits)||0;
        input.closest('label').querySelector('output').textContent=(digits?value.toFixed(digits):value)+(input.dataset.unit||'');
        input.style.setProperty('--fill',(value-input.min)*100/(Number(input.max)-Number(input.min))+'%');
      }
      if(input.type==='color'){
        for(const picker of document.querySelectorAll('#partFields [data-ws-prop="'+wsProp+'"],#partFields [data-ws-hex="'+wsProp+'"]')){
          if(picker!==input)picker.value=value.toUpperCase();
        }
      }
      const next=cleanWidgetStyle({...(get().widgetStyles?.[selected]||{}),[wsProp]:value});
      const widgetStyles={...get().widgetStyles};
      if(Object.keys(next).length)widgetStyles[selected]=next;else delete widgetStyles[selected];
      commit({widgetStyles},{render:false,merge:selected+'-ws-'+wsProp});
      $('#partFields [data-act=wsReset]')?.toggleAttribute('hidden',!widgetStyles[selected]);
      if(wsProp==='font'){const fields=$('#partFields');if(fields){fields.dataset.id='';refresh()}}
      return;
    }
    const prop=input.dataset.layerProp,id=selected;
    if(!prop||!id||!get().layers[id]||e.isComposing)return;
    const bool=input.type==='checkbox',numeric=input.type==='number',v=get().layers[id];
    if(e.type==='input'&&(bool||numeric))return;
    if(numeric){
      input.value=input.value===''?String(v[prop]):String(clamp(Math.round(Number(input.value)),+input.min,+input.max));
    }
    const value=bool?input.checked:numeric||input.type==='range'?Number(input.value):input.value;
    if(input.type==='range'){
      const label=input.closest('label');
      const digits=prop==='lineHeight'?2:prop==='letterSpacing'?1:0;
      label.querySelector('output').textContent=(digits?value.toFixed(digits):value)+(input.dataset.unit||'');
      input.style.setProperty('--fill',(value-input.min)*100/(Number(input.max)-Number(input.min))+'%');
    }
    if(get().layers[id][prop]!==value){
      if(v.kind==='pomodoro'&&numeric)update(id,changeTomato(v,'schedule',stage.now(),{[prop]:value}));
      else if(isClip(v.kind)&&prop==='speed')update(id,changeClip(v,'speed',stage.now(),value),false,id+'-'+prop);
      else update(id,{[prop]:value},bool,id+'-'+prop);
      if(prop==='font'){const fields=$('#partFields');if(fields){fields.dataset.id='';refresh()}}
    }
  }
  for(const type of ['input','compositionend','change'])document.addEventListener(type,editProperty);
  document.addEventListener('change',e=>{
    if(e.target.matches('[data-duration]')&&get().layers[selected]?.kind==='countdown'){
      const text=e.target.value.trim().replaceAll('：',':');
      const seconds=parseTime(text);
      if(!/^\d+(?::[0-5]?\d){0,2}$/.test(text)||!Number.isInteger(seconds)||seconds<1||seconds>359999){
        e.target.value=fmt(get().layers[selected].duration);
        e.target.setCustomValidity('请填 1 秒到 99:59:59 的时长，例如 05:00。');
        e.target.reportValidity();
        e.target.addEventListener('input',()=>e.target.setCustomValidity(''),{once:true});
      }else if(seconds!==get().layers[selected].duration){
        // Do not remove a start button between pointerdown and click.
        const patch=changeCountdown(get().layers[selected],'duration',stage.now(),seconds);
        update(selected,patch,false);e.target.value=fmt(seconds);updateCountdownButton();
      }else e.target.value=fmt(seconds);
      return;
    }
    const dim=e.target.dataset.dim,el=selected&&current(selected);
    if(!dim||!el)return;
    if(e.target.value!==''){
      const c=get(),v=c.layers[selected],r={...read(el),[dim]:+e.target.value};
      const aspect=layerKind(c,selected)==='game'?gameAspect(c):v?.kind==='vinyl'?1:isPictureLayer(v?.kind)&&v.lock?v.aspect:0;
      if(aspect&&['w','h'].includes(dim)){
        if(dim==='w')r.h=r.w/aspect;else r.w=r.h*aspect;
      }
      save(selected,r);
    }
    const item=current(selected);if(item)e.target.value=read(item)[dim];
  });
  function key(e){
    if(e.defaultPrevented||e.isComposing)return false;
    if(drag||rulers.dragging){
      if(e.key==='Escape'){cancel();rulers.cancel();refresh()}
      return true;
    }
    if(transform.active){
      const rack=e.target.closest('.transform-bar');
      if(e.key==='Escape'){transform.done();return true}
      if(e.key==='Enter'&&!(rack&&e.target.closest('button'))){
        if(rack)e.target.blur();
        transform.done(true);return true;
      }
      if(rack&&e.target.matches('input'))return false;
      if(rack&&e.target.matches('button')&&['Enter',' '].includes(e.key))return false;
      const delta=deltaFor(e);
      if(delta&&!e.metaKey&&!e.ctrlKey&&!e.altKey)transform.move(...delta);
      else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z')transform.done();
      else if(e.key==='?'||e.key==='Tab')return false;
      return true;
    }
    if(!editing||e.target.closest('input,textarea,select,[contenteditable]'))return false;
    if(e.key==='Escape'){finish();return true}
    if(e.target.matches('button')&&['Enter',' '].includes(e.key))return false;
    if(multi&&!drag&&marked.size&&!e.metaKey&&!e.ctrlKey){
      const step=e.shiftKey?10:1,delta={ArrowUp:[0,-step],ArrowDown:[0,step],ArrowLeft:[-step,0],ArrowRight:[step,0]}[e.key];
      if(delta){saveBoxes(translateBoxes(movingBoxes(),stage.g,...delta));return true}
    }
    const el=selected&&current(selected);
    if(!selected||drag)return false;
    if((e.metaKey||e.ctrlKey)&&!e.altKey&&!e.shiftKey&&e.key.toLowerCase()==='d'){if(!e.repeat)duplicate(selected);return true}
    if(!el||e.metaKey||e.ctrlKey||isLocked(get(),selected)||isHidden(get(),selected))return false;
    if(['Delete','Backspace'].includes(e.key)){toggle(selected);return true}
    const step=e.shiftKey?10:1,delta={ArrowUp:[0,-step],ArrowDown:[0,step],ArrowLeft:[-step,0],ArrowRight:[step,0]}[e.key];
    if(!delta)return false;
    const r=read(el);save(selected,{...r,x:r.x+delta[0],y:r.y+delta[1]});return true;
  }
  new ResizeObserver(()=>{if(!drag)refresh()}).observe(host);
  return {refresh,finish,action,key,add,update,updateCountdownButton,mark,bounds,
    get transforming(){return !!transform.active},get marked(){return [...marked]},get editing(){return editing},get selected(){return selected}};
}
