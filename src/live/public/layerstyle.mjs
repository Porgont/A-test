import {esc,skins,cardLooks,cardNames,widgetBlur,widgetSurface,instanceConfig,isHidden,layerFlagPatch,applySettings} from './core.mjs';
import {icon} from './icons.mjs';
import {Stage} from './stage.mjs';
import {glowSamples,shadowSamples,typeGlowCSS} from './shadows.mjs';
import {layerName} from './layers.mjs';
import {glowControls,projectionControls} from './appearance.mjs';
import {beginLook,syncLook,lookPatch,lookPreview,effectSections,glowValue,setTypeGlow,isPanel,isArt,clockPreset,panelPreset,restoreSection,shadowValue,setLayerShadow,duplicateCards} from './stylemodel.mjs';
import {fieldUI,fieldChange,updateField} from './styleinputs.mjs';
import {cardExample,renderCardExample,cardFields} from './cardstyle.mjs';
import {plateKinds,plateLimit,plateItem,plateSource,plateDefaults,reorderPlate} from './plates.mjs';
import {cropPlate} from './plateeditor.mjs';

function presets(){
  const looks={auto:'默认',frost:'冰蓝玻璃',midnight:'午夜',clean:'素白',bare:'无底板'};
  return `<div class="ev-presets">${Object.entries(looks).map(([id,label])=>
    `<button type="button" data-look="${id}"><i aria-hidden="true">${icon('spark',14)}<span></span></i>${label}</button>`).join('')}</div>`;
}
function rollSurfaceFields(ctx,ui){
  const {v,c}=ctx,{color,range}=ui;
  const rp=v.rollPlates||{mode:'none',order:'cycle',index:0,items:[]};
  const mode=rp.mode||'none',items=rp.items||[],full=items.length>=plateLimit;
  const sw=(op,opts,sel)=>`<div class="segments inner-tabs plate-options">${Object.entries(opts).map(([k,l])=>
    `<button type="button" data-roll-plate="${op}" data-arg="${k}" aria-pressed="${k===sel}">${l}</button>`).join('')}</div>`;
  const thumb=item=>`<span class="plate-thumb checker"><img draggable="false" alt="" class="plate-paper" style="${plateGeometry(plateItem(item))}" src="${esc(plateSource(item.file,c.skin==='night'))}"></span>`;
  let extra='';
  if(mode==='simple'){
    extra=color('v.rollBg','底板颜色',c.skin==='night'?'#0c1b36':'#10264a',true)+
      range('v.rollBgAlpha','底板不透明度',0,100,'%')+
      range('v.rollRadius','圆角',0,120,' px')+
      range('v.rollBorder','边框宽度',0,24,' px')+
      color('v.rollBorderColor','边框颜色','#ffffff',true);
  }else if(mode==='image'){
    const choices=Object.entries(plateKinds).map(([file,label])=>
      `<button type="button" data-roll-plate="builtin" data-arg="${file}" ${full?'disabled':''}>${thumb({file})}<span>${icon('plus',13)}${label}</span></button>`).join('');
    const rows=items.map((item,i)=>{
      const fixed=rp.order==='fixed'&&i===rp.index;
      return `<li class="plate-row" data-slot="${i}">
        <button type="button" class="plate-pick" data-roll-plate="pick" data-arg="${i}" aria-pressed="${fixed}" title="固定使用这张背景">
          ${thumb(item)}<span class="plate-row-title"><i>${i+1}</i><span>${plateKinds[item.file]||'自定义图片'}</span>${fixed?icon('check',14):''}</span>
        </button>
        <div class="plate-tools">
          <button type="button" class="btn tool" data-roll-plate="crop" data-arg="${i}" title="裁剪背景" aria-label="裁剪背景">${icon('scan',16)}</button>
          <button type="button" class="btn tool" data-roll-plate="up" data-arg="${i}" title="上移" aria-label="上移" ${i===0?'disabled':''}>${icon('up',16)}</button>
          <button type="button" class="btn tool" data-roll-plate="down" data-arg="${i}" title="下移" aria-label="下移" ${i===items.length-1?'disabled':''}>${icon('v',16)}</button>
          <button type="button" class="btn tool" data-roll-plate="remove" data-arg="${i}" title="移除" aria-label="移除">${icon('trash',16)}</button>
        </div></li>`;
    }).join('');
    extra=`<button type="button" class="btn full secondary plate-upload" data-roll-plate="upload" ${full?'disabled':''}>${icon('upload',17)}上传底板并裁剪</button>
      <p class="note">${full?'底板列表已满，移除一张后可继续添加。':'可多选 PNG、WebP、JPG 或 GIF，保留透明区域。单张最大 12 MB。'}</p>
      <div class="plate-builtins"><div class="plate-head"><b>免费底板</b><span>点击加入列表</span></div><div class="plate-tiles">${choices}</div></div>
      <div class="plate-head"><b>背景列表</b>${items.length>1?'<span>点缩略图可固定一张</span>':''}</div>
      ${items.length?`${items.length>1?sw('order',{cycle:'顺序循环',random:'随机',fixed:'固定'},rp.order):''}<ol class="plate-list">${rows}</ol>`:'<p class="plate-blank">还没有背景，弹幕暂按无底板显示。</p>'}`;
  }
  return range('v.rollAlpha','不透明度',15,100,'%')+
    `<section class="plate-controls"><div class="parts-heading"><b>弹幕底板</b>${mode==='image'?`<small>${items.length} / ${plateLimit}</small>`:''}</div>${sw('mode',{none:'无',simple:'简单模式',image:'图片底板'},mode)}${extra}</section>`;
}
function surfaceFields(ctx,ui){
  const {k,s,c,id,card}=ctx,{color,range}=ui;
  const opacity=range('v.opacity','不透明度',0,100,'%');
  if(card)return cardFields(ctx,'surface',ui);
  if(k==='rolling')return rollSurfaceFields(ctx,ui);
  if(k==='image')return opacity+range('s.radius','圆角',0,120);
  if(k==='video'||k==='gif')return opacity+range('v.radius','圆角',0,120);
  if(isArt(k))return color('v.tone','主色')+color('v.accent','强调色')+opacity+range('v.glow','发光范围',0,56)+
    (k==='border'?range('v.thickness','边框宽度',1,80)+range('v.radius','圆角',0,120):'');
  if(isPanel(k))return presets()+color('v.tone','底板颜色')+opacity+range('v.radius','圆角',0,120)+
    range('s.border','边框宽度',0,24,' px',0)+color('s.borderColor','边框颜色','#ffffff',true);
  const {alpha,border,radius}=widgetSurface({...c,widgetStyles:{...c.widgetStyles,[id]:s}},id);
  const outline=range('s.border','边框宽度',0,24,' px',border)+color('s.borderColor','边框颜色','#ffffff',true);
  const corners=range('s.radius','圆角',0,120,' px',radius);
  if(k==='glass')return presets()+color('v.color','填充颜色')+opacity+corners+outline;
  if(k==='lyrics')return presets()+`<label class="layer-check"><input type="checkbox" data-lyrics-bg ${ctx.ly.bgOpacity?'checked':''}>显示颜色底</label>`+
    color('ly.bgColor','底板颜色')+range('ly.bgOpacity','底板不透明度',0,100,'%')+range('ly.radius','圆角',0,120)+outline;
  return presets()+color('s.fill','底板颜色',skins[c.skin].paper,true)+range('s.alpha','底板不透明度',0,100,'%',alpha)+corners+outline+
    (ctx.face?'<p class="note">数字默认没有底板，移动或放大时会保留这里的设置。</p>':'');
}
function blurFields(ctx,ui){
  const {c,k,id,card,fx}=ctx;
  if(ctx.imagePlate)return ui.range('fx.soften','内容模糊',0,48)+
    '<p class="note">模糊文字和图片。图片底板的透明区域会显示原画面，切回简单模式可调整背景模糊。</p>';
  const path=card?'card.blur':k==='glass'?'v.blur':'fx.blur';
  const fallback=card?fx.blur??21:widgetBlur({...c,widgetFX:{}},id);
  return ui.range(path,'背景模糊',0,80,' px',fallback)+
    (card?`<div class="fx-actions fx-inherit"><button type="button" class="btn linklike" data-inherit-blur>跟随组件（${fx.blur??21} px）</button><button type="button" class="btn linklike" data-blur-base>设为组件默认</button></div>`:'')+
    (k==='game'?'<p class="note">边框开关和圆角在「布局」或透明画布的组件设置中调整。</p>':k==='rolling'?'<p class="note">背景模糊只跟随每条文字移动。</p>':
      '<p class="note">模糊组件后面的画面。降低底板不透明度，能更清楚地看到磨砂效果。</p>')+
    ui.range('fx.soften','内容模糊',0,48)+
    '<p class="note">模糊组件本身。设为 0 可保持文字和图片清晰。</p>'+
    (card?'<p class="note">背景模糊按消息类型保存，内容模糊作用于整个互动卡片组件。</p>':'')+
    '<p class="note">只影响网页内的画面，直播软件里的下层画面不受影响。</p>';
}
function typeEffects(ctx,ui){
  const {c,face,s}=ctx,{color,range,check}=ui;
  if(!face)return '';
  const samples=Object.entries({plain:'原色',ice:'冰川',dusk:'晚霞',neon:'霓虹'}).map(([id,label])=>
    `<button type="button" data-clock-preset="${id}" data-tab="${id}"><i aria-hidden="true">08</i>${label}</button>`);
  return `<div class="clock-swatches">${samples.join('')}</div>`+check('face.gradient','渐变文字')+
    (face.gradient?color('face.start','渐变起点',s.color||skins[c.skin].ink,true)+color('face.end','渐变终点')+range('face.angle','渐变角度',0,360,'°'):'')+
    '<p class="note">在「文字外发光」中调整数字周围的光晕。</p>';
}
export function layerFields(ctx,page){
  const ui=fieldUI(ctx);
  if(page==='blur')return blurFields(ctx,ui);
  if(page==='surface')return surfaceFields(ctx,{...ui,presets});
  if(page==='words'&&ctx.card)return cardFields(ctx,'words',ui)+cardFields(ctx,'stroke',ui);
  if(page==='typeFx')return typeEffects(ctx,ui);
  if(page==='typeGlow')return glowControls(glowValue(ctx.look,ctx.type));
  return projectionControls(shadowValue(ctx,page))+
    '<p class="note">拖动圆盘改变光源方向。扩展控制阴影实边的比例，大小控制覆盖范围。</p>';
}

// Modal state is a private snapshot. Only Apply touches the scene or history.
export function editLayerStyle(c,id,{get,commit,dialog,alert='message',rank=3,saveMedia=null}){
  if(!id)throw Error('请先选择一个图层。');
  const ctx=beginLook(c,id,alert,rank),pages=effectSections(ctx.k),isCard=!!ctx.card;
  const keys=Object.keys(pages);
  let page=keys[0],night=c.skin==='night',before=false,zoomed=true,raf=0;
  let previousOpacity=ctx.ly?.bgOpacity||45;
  const groups=[['外观',['surface','words']],['模糊',['blur']],['光影',['dropShadow','typeShadow','typeGlow']],['数字',['typeFx']]];
  const grouped=groups.map(([name,list])=>[name,list.filter(k=>pages[k])]).filter(([,list])=>list.length);
  const covered=new Set(grouped.flatMap(([,list])=>list));
  const rest=keys.filter(k=>!covered.has(k));if(rest.length)grouped.push(['其他',rest]);
  const nav=grouped.map(([name,list])=>`<span class="fx-page-group">${name}</span>`+
    list.map(key=>`<button type="button" role="tab" data-fx-page="${key}">${pages[key]}</button>`).join('')).join('');
  dialog('文字与图层效果 · '+esc(layerName(c,id)),`<div id="fx-editor" class="single-effects">
    <div class="fx-scene">
      ${isCard?'<div data-samples></div>':'<div id="fx-preview" class="stage-host" aria-hidden="true"></div>'}
      <div class="fx-actions fx-view-tools">
        ${isCard?'':'<button type="button" class="btn linklike" data-zoom-part aria-pressed="true">放大选中组件</button>'}
        <button type="button" class="btn linklike" data-compare-look aria-pressed="false">查看修改前</button>
      </div>
      <p class="note">预览仅在这里显示。应用设置后，可一次撤销。</p>
    </div>
    <div class="fx-options">
      ${isCard?'<div class="fx-scope-bar"><span>当前独立编辑</span><b data-fx-scope></b><small>仅影响此类消息</small></div>':''}
      <div class="fx-pages" role="tablist" aria-label="效果分类">${nav}</div>
      <div class="fx-step-nav">
        <button type="button" class="btn secondary" data-fx-step="-1">${icon('left',14)}上一项</button>
        <span data-fx-step-label></span>
        <button type="button" class="btn secondary" data-fx-step="1">下一项${icon('right',14)}</button>
      </div>
      <div class="fx-actions"><b data-fx-heading></b><button type="button" class="btn linklike" data-reset-section>${icon('undo',14)}恢复默认</button></div>
      <section data-pane=""></section>
    </div>
    <div class="fx-footer"><p class="note fx-warning" role="status"></p>
      <button type="button" class="btn secondary" data-act="close">取消</button>
      <button type="button" class="btn primary" data-apply-fx>应用设置</button>
    </div>
  </div>`,'fx-dialog');
  const root=document.getElementById('fx-editor'),modal=root.closest('dialog');
  const one=q=>root.querySelector(q),pane=one('[data-pane]'),demo=one('[data-samples]');
  const preview=demo?null:new Stage(one('#fx-preview')),compare=one('[data-compare-look]'),zoom=one('[data-zoom-part]');
  const warn=text=>one('.fx-warning').textContent=text;
  let refreshTimer=0,lastPaint=0;
  function paintPreview(){
    refreshTimer=0;lastPaint=performance.now();
    if(!root.isConnected||!modal.open)return;
    try{
      let view=before?c:lookPreview(ctx);
      if(demo){
        renderCardExample(demo,instanceConfig(view,id),ctx.type,ctx.rank,night);
        return;
      }
      if(isHidden(view,id))view=applySettings(view,layerFlagPatch(view,id,'hidden',false));
      preview.focusPart=zoomed?id:'';
      preview.set(view,true);preview.fit();
    }catch(error){warn(error.message)}
  }
  function refresh(slow=false){
    compare.setAttribute('aria-pressed',String(before));
    compare.textContent=before?'返回修改后':'查看修改前';
    if(zoom)zoom.setAttribute('aria-pressed',String(zoomed));
    cancelAnimationFrame(raf);
    if(slow){
      const wait=55-(performance.now()-lastPaint);
      if(wait>0){
        if(!refreshTimer)refreshTimer=setTimeout(()=>{raf=requestAnimationFrame(paintPreview)},wait);
        return;
      }
    }
    clearTimeout(refreshTimer);refreshTimer=0;
    raf=requestAnimationFrame(paintPreview);
  }
  const scopeName=()=>ctx.type==='guard'?`上舰 · ${['','总督','提督','舰长'][ctx.rank]}`:cardNames[ctx.type]||ctx.type;
  function display(rebuildDemo=false){
    if(demo&&rebuildDemo)demo.innerHTML=cardExample(ctx.type,ctx.rank,night);
    for(const btn of root.querySelectorAll('[data-fx-page]')){
      const on=page===btn.dataset.fxPage;
      btn.setAttribute('aria-pressed',String(on));btn.setAttribute('aria-selected',String(on));
    }
    const idx=keys.indexOf(page),prev=one('[data-fx-step="-1"]'),next=one('[data-fx-step="1"]'),stepLabel=one('[data-fx-step-label]');
    if(prev)prev.disabled=idx<=0;
    if(next)next.disabled=idx<0||idx>=keys.length-1;
    if(stepLabel)stepLabel.textContent=`${idx+1} / ${keys.length} · ${pages[page]}`;
    const scopeEl=one('[data-fx-scope]');
    if(scopeEl)scopeEl.textContent=scopeName();
    one('[data-fx-heading]').textContent=isCard?`${pages[page]} · ${scopeName()}`:pages[page];
    const dup=one('[data-duplicate]');
    if(dup)dup.innerHTML=`${icon('copy',15)}将「${pages[page]}」应用到全部类型`;
    pane.dataset.pane=page;
    pane.innerHTML=layerFields(ctx,page);
    const dial=one('.fx-dial');
    if(dial){
      const slider=dial.parentElement.querySelector('[type=range]');
      dial.querySelector('i').style.transform='rotate('+-slider.value+'deg)';
      const set=e=>{
        const rect=dial.getBoundingClientRect();
        const angle=Math.atan2(rect.top+rect.height/2-e.clientY,e.clientX-rect.left-rect.width/2);
        slider.value=(Math.round(angle*180/Math.PI)+360)%360;
        slider.dispatchEvent(new Event('input',{bubbles:true}));
      };
      dial.onpointerdown=e=>{dial.setPointerCapture(e.pointerId);set(e)};
      dial.onpointermove=e=>{if(dial.hasPointerCapture(e.pointerId))set(e)};
    }
    refresh();
  }
  function update(e){
    if(e.target.matches('[data-lyrics-bg]')){
      if(e.type!=='change')return;
      before=false;
      if(ctx.ly.bgOpacity)previousOpacity=ctx.ly.bgOpacity;
      ctx.ly.bgOpacity=e.target.checked?previousOpacity:0;
      display();return;
    }
    const change=fieldChange(e);if(!change)return;
    const {key,value}=change;
    before=false;warn('');
    if(page==='typeGlow'){
      const light={...glowValue(ctx.look,ctx.type),enabled:true,[key]:value};
      setTypeGlow(ctx,light);
      one('[data-field="enabled"]').checked=light.enabled;
      one('.glow-live').style.textShadow=typeGlowCSS(light,.72)||'none';
    }else if(key.includes('.')){
      updateField(ctx,key,value);
      if(key==='ly.bgOpacity')one('[data-lyrics-bg]').checked=value>0;
      if(key==='face.gradient'||key==='card.font')return display();
      // A newly chosen fill or border color should match the shown numeric values.
      if(key==='s.fill'&&ctx.s.alpha===undefined){
        ctx.s.alpha=c.glass;syncNumber('s.alpha',c.glass);
      }
      if(key==='s.borderColor'&&ctx.s.border===undefined){
        ctx.s.border=2;syncNumber('s.border',2);
      }
    }else{
      const shadow=shadowValue(ctx,page);
      if(key!=='opacity'&&shadow.opacity===0){
        shadow.opacity=page==='typeShadow'?65:35;
        syncNumber('opacity',shadow.opacity);
      }
      setLayerShadow(ctx,page,{...shadow,[key]:value});
      if(key==='angle')one('.fx-dial i').style.transform='rotate('+-value+'deg)';
    }
    refresh(e.type==='input'&&(e.target.type==='color'||e.target.type==='range'));
  }
  function syncNumber(key,value){
    for(const el of pane.querySelectorAll('[data-field="'+key+'"]')){
      el.value=value;
      if(el.type==='range')el.style.setProperty('--fill',(value-el.min)*100/(el.max-el.min)+'%');
    }
  }
  for(const name of ['input','change'])pane.addEventListener(name,update);
  root.addEventListener('click',e=>{
    const button=e.target.closest('button');if(!button||button.disabled||button.dataset.act)return;
    const d=button.dataset;warn('');
    if('applyFx'in d){
      try{
        if(c!==get())throw Error('场景已有变更，请重新打开设置。');
        commit(lookPatch(ctx),ctx.type,ctx.rank);modal.close();
      }catch(err){warn(err.message)}
      return;
    }
    if(button===compare){before=!before;refresh();return}
    if(button===zoom){zoomed=!zoomed;refresh();return}
    if('sky'in d){night=!night;refresh();return}
    before=false;
    if(d.rollPlate&&ctx.k==='rolling'){
      const op=d.rollPlate,i=Number(d.arg);
      const list=ctx.v.rollPlates={mode:'none',order:'cycle',index:0,...(ctx.v.rollPlates||{}),items:[...(ctx.v.rollPlates?.items||[])]};
      if(op==='mode'){list.mode=['none','simple','image'].includes(d.arg)?d.arg:'none';display();return}
      if(op==='order'){list.order=['random','fixed'].includes(d.arg)?d.arg:'cycle';display();return}
      if(op==='builtin'){
        if(list.items.length>=plateLimit||!Object.hasOwn(plateKinds,d.arg))return;
        list.items.push(plateItem({file:d.arg}));list.index=list.items.length-1;display();return;
      }
      if(op==='pick'&&list.items[i]){list.order='fixed';list.index=i;display();return}
      if((op==='remove'||op==='up'||op==='down')&&list.items[i]){
        if(op==='up'&&i===0||op==='down'&&i===list.items.length-1)return;
        const slot=op==='remove'?-1:i+(op==='down'?1:-1);
        ctx.v.rollPlates={...reorderPlate(list,i,slot),mode:list.mode};display();return;
      }
      if(op==='crop'&&list.items[i]){
        editPlate(ctx.v,{current:list.items[i],preferred:'message'}).then(edited=>{
          if(!edited||edited==='skip')return;
          list.items[i]=plateItem({...edited,file:list.items[i].file});
          display();
        }).catch(err=>warn(err.message));
        return;
      }
      if(op==='upload'){
        if(!saveMedia){warn('当前环境不支持上传图片。');return}
        const picker=document.createElement('input');
        picker.type='file';picker.multiple=true;picker.accept='image/png,image/jpeg,image/webp,image/gif';
        picker.onchange=async()=>{
          const files=[...(picker.files||[])];if(!files.length)return;
          try{
            if(files.length+list.items.length>plateLimit)throw Error('最多添加 12 张弹幕底板，请减少所选图片。');
            for(const file of files){
              if(file.size>12*1024*1024)throw Error('单张图片不能超过 12 MB');
              if(!/^image\/(png|jpeg|webp|gif)$/.test(file.type))throw Error('请选择 PNG、JPEG、WebP 或 GIF 图片');
            }
            const added=[];
            for(const [idx,file] of files.entries()){
              const cropped=await editPlate(ctx.v,{file,offset:idx,total:files.length,preferred:'message'});
              if(!cropped)break;
              if(cropped==='skip')continue;
              added.push(plateItem({...cropped,file:await saveMedia(file)}));
            }
            if(!added.length)return;
            list.items.push(...added);list.index=list.items.length-1;display();
          }catch(err){warn(err.message)}
        };
        picker.click();return;
      }
      return;
    }
    if(d.fxPlate&&ctx.card){
      const op=d.fxPlate,i=Number(d.arg);
      const list=ctx.card.plates={...plateDefaults,...(ctx.card.plates||{}),items:[...(ctx.card.plates?.items||[])]};
      if(op==='mode'){list.mode=d.arg==='image'?'image':'simple';syncLook(ctx);display();return}
      if(op==='order'){list.order=['random','fixed'].includes(d.arg)?d.arg:'cycle';display();return}
      if(op==='builtin'){
        if(list.items.length>=plateLimit||!Object.hasOwn(plateKinds,d.arg))return;
        list.items.push(plateItem({file:d.arg}));list.index=list.items.length-1;
        syncLook(ctx);display();return;
      }
      if(op==='pick'&&list.items[i]){list.order='fixed';list.index=i;syncLook(ctx);display();return}
      if((op==='remove'||op==='up'||op==='down')&&list.items[i]){
        if(op==='up'&&i===0||op==='down'&&i===list.items.length-1)return;
        const slot=op==='remove'?-1:i+(op==='down'?1:-1);
        ctx.card.plates=reorderPlate(list,i,slot);
        syncLook(ctx);display();return;
      }
      if(op==='crop'&&list.items[i]){
        cropPlate(instanceConfig(lookPreview(ctx),id),'cards',list.items[i],null,0,1,ctx.type).then(clip=>{
          if(!clip)return;
          ctx.card.plates.items[i]=clip;syncLook(ctx);display();
        }).catch(err=>warn(err.message));
        return;
      }
      if(op==='upload'){
        if(!saveMedia){warn('当前环境不支持上传图片。');return}
        const picker=document.createElement('input');
        picker.type='file';picker.multiple=true;picker.accept='image/png,image/jpeg,image/webp,image/gif';
        picker.onchange=async()=>{
          const files=[...(picker.files||[])];
          if(!files.length)return;
          try{
            if(files.length+list.items.length>plateLimit)throw Error('每种消息最多添加 12 张背景，请减少所选图片。');
            for(const file of files){
              if(file.size>12*1024*1024)throw Error('单张图片不能超过 12 MB');
              if(!/^image\/(png|jpeg|webp|gif)$/.test(file.type))throw Error('请选择 PNG、JPEG、WebP 或 GIF 图片');
            }
            const pending=[];
            for(const [idx,file] of files.entries()){
              const item=await cropPlate(instanceConfig(lookPreview(ctx),id),'cards',null,file,idx,files.length,ctx.type);
              if(!item)return;
              if(item!=='skip')pending.push({item,file});
            }
            for(const {item,file} of pending)list.items.push({...item,file:await saveMedia(file)});
            if(pending.length)list.index=list.items.length-1;
            syncLook(ctx);display();
          }catch(err){warn(err.message)}
        };
        picker.click();
        return;
      }
      return;
    }
    if('fxStep'in d){
      const i=keys.indexOf(page)+(Number(d.fxStep)||0);
      if(i<0||i>=keys.length)return;
      page=keys[i];
    }else if(d.fxPage)page=d.fxPage;
    else if(d.kind||d.rank){
      if(d.kind)ctx.type=d.kind;
      if(d.rank)ctx.rank=Number(d.rank);
      syncLook(ctx);display(true);return;
    }else if('inheritBlur'in d){
      ctx.card.blur=-1;
    }else if('blurBase'in d){
      ctx.fx.blur=ctx.card.blur>=0?ctx.card.blur:ctx.fx.blur??21;
      ctx.card.blur=-1;
      warn('跟随组件的消息类型将使用这个模糊值。');
    }else if('duplicate'in d){
      duplicateCards(ctx,page==='words'?'words':'effects');warn(page==='words'?'已将排版复制到全部消息类型，应用设置后生效。':'已复制到全部消息类型，应用设置后生效。');
    }else if(d.look)panelPreset(ctx,d.look);
    else if(d.clockPreset)clockPreset(ctx,d.clockPreset);
    else if('resetSection'in d)restoreSection(ctx,page);
    else if(d.glowSample)setTypeGlow(ctx,glowSamples[d.glowSample]);
    else if(d.sampleKey)setLayerShadow(ctx,page,shadowSamples[d.sampleKey]);
    else if(d.autoColor){
      const [target,field]=d.autoColor.split('.');
      updateField(ctx,d.autoColor,target==='card'?cardLooks.frost[field]:target==='face'?'':undefined);
    }else return;
    display();
  });
  // Card effects use the same design-unit scale as their responsive text.
  const resize=demo&&new ResizeObserver(refresh);
  resize?.observe(demo);
  modal.addEventListener('close',()=>{resize?.disconnect();cancelAnimationFrame(raf);preview?.destroy()},{once:true});
  display(true);
}
