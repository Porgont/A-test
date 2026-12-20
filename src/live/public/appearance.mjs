import {captionKinds,layerStack,layerKind,esc,applySettings,instanceConfig,instancePatch,skins,widgetBlur,widgetSurface,layerLook,applyLook,textWidgets} from './core.mjs';
import {defaultTypeGlow,glowSamples,shadowSamples,typeGlowCSS} from './shadows.mjs';
import {usingPlates} from './plates.mjs';
import {icon} from './icons.mjs';
import {typeToggles,numeric,colorBox} from './styleinputs.mjs';
import {beginLook,clearFaceGlow,glowValue,letteringState,lookPatch,shadowValue} from './stylemodel.mjs';
import {Stage} from './stage.mjs';
import {layerName} from './layers.mjs';

const panels=textWidgets.filter(k=>k!=='rolling');
const cards=['alerts','cards'];
const extras=['ranking','pomodoro'];
const media=['video','gif'];
const typeBits={italic:'italic',underline:'underline',strike:'strike',overline:'overline'};
const compatibility={
  ...Object.fromEntries(Object.keys(typeToggles).map(key=>[key,textWidgets])),
  outline:textWidgets,outlineColor:textWidgets,
  fill:[...panels,'glass','gallery'],alpha:[...panels,'glass','gallery'],color:textWidgets,
  radius:[...panels,'glass','gallery','image','video','gif','border'],
  border:[...panels.filter(id=>!extras.includes(id)),'gallery','glass'],
  borderColor:[...panels.filter(id=>!extras.includes(id)),'gallery','glass'],
  blur:()=>true,soften:()=>true,
  typeGlow:textWidgets,typeShadow:textWidgets,dropShadow:id=>id!=='rolling'
};
export function supportsStyle(kind,key){
  const rule=compatibility[key];
  return Array.isArray(rule)?rule.includes(kind):!!rule?.(kind);
}
function imagePlate(c,id){
  const kind=layerKind(c,id);
  return cards.includes(kind)&&usingPlates(instanceConfig(c,id)[kind==='alerts'?'alertPlates':'cardPlates']);
}
const simpleSettings=['fill','alpha','radius','border','borderColor','blur'];
function supportsTarget(c,id,key){
  return supportsStyle(layerKind(c,id),key)&&!(simpleSettings.includes(key)&&imagePlate(c,id));
}
const found=(from,key)=>Object.hasOwn(from,key);
function mapped(from,mapping){
  return Object.fromEntries(Object.entries(mapping).filter(([key])=>found(from,key)).map(([key,k])=>[k,from[key]]));
}
// Only touch fields that the user checked. In particular a black text color
// must not reset a gradient fill, an outline or an independent font size.
export function appearancePatch(c,ids,props){
  const view={...c,layers:{...c.layers},widgetStyles:{...c.widgetStyles},widgetFX:{...c.widgetFX}};
  const patch={};
  for(const id of layerStack(c).filter(key=>ids.includes(key))){
    const kind=layerKind(c,id),cfg=instanceConfig(c,id),layer=view.layers[id];
    const changes=Object.fromEntries(Object.entries(props).filter(([k])=>supportsTarget(c,id,k)));
    if(!Object.keys(changes).length)continue;
    const style={...view.widgetStyles[id]},fx={...view.widgetFX[id]};
    const options={};
    function applyLayer(values){
      if(!Object.keys(values).length)return;
      view.layers[id]={...view.layers[id],...values};patch.layers=view.layers;
    }
    if(found(changes,'typeGlow')&&!cards.includes(kind)){
      if(changes.typeGlow)fx.typeGlow={...changes.typeGlow};else delete fx.typeGlow;
      view.widgetFX[id]=fx;patch.widgetFX=view.widgetFX;
      if(kind==='clock'||kind==='timer')options[kind+'Face']=clearFaceGlow(cfg[kind+'Face']);
    }
    for(const k of ['typeShadow','dropShadow','soften','blur']){
      if(!found(changes,k))continue;
      if(k==='blur'&&kind==='glass')applyLayer({blur:changes.blur});
      else{
        if(changes[k]===null)delete fx[k];else fx[k]=changes[k];
        view.widgetFX[id]=fx;patch.widgetFX=view.widgetFX;
      }
    }
    const surface=mapped(changes,{fill:'fill',alpha:'alpha',border:'border',borderColor:'borderColor',radius:'radius',color:'color'});
    if(cards.includes(kind)){
      const cardChanges=mapped(changes,{...typeBits,bold:'bold',outline:'outline',outlineColor:'outlineInk',fill:'fill',alpha:'alpha',color:'textInk',border:'border',borderColor:'edge',radius:'radius'});
      if(found(changes,'color'))cardChanges.nameInk=changes.color;
      if(found(changes,'blur'))cardChanges.blur=-1;
      // A checked batch shadow replaces that one override on every card.
      const updateCard=s=>{
        const value={...s,...cardChanges};
        if(found(changes,'typeGlow')){
          if(changes.typeGlow)value.typeGlow={...changes.typeGlow};else delete value.typeGlow;
        }
        for(const key of ['typeShadow','dropShadow'])if(found(changes,key))delete value[key];
        return value;
      };
      if(kind==='cards')options.cardStyle=updateCard(cfg.cardStyle);
      else options.alertStyles=Object.fromEntries(Object.entries(cfg.alertStyles).map(([key,s])=>[key,updateCard(s)]));
    }else{
      if(extras.includes(kind)||media.includes(kind)||kind==='border'){
        applyLayer(mapped(changes,{fill:'tone',alpha:'opacity',color:'ink',radius:'radius'}));
      }else if(kind==='lyrics'){
        options.lyricsStyle={...cfg.lyricsStyle,...mapped(changes,{fill:'bgColor',alpha:'bgOpacity',color:'color',radius:'radius'})};
        if(changes.color)options.lyricsStyle.activeColor=changes.color;
        Object.assign(style,mapped(changes,{border:'border',borderColor:'borderColor'}));
      }else if(kind==='glass'){
        applyLayer(mapped(changes,{fill:'color',alpha:'opacity'}));
        Object.assign(style,mapped(changes,{radius:'radius',border:'border',borderColor:'borderColor'}));
      }else if(captionKinds.includes(kind)){
        if(changes.color){applyLayer({color:changes.color});delete surface.color}
        Object.assign(style,surface);
      }else Object.assign(style,surface);
      Object.assign(style,mapped(changes,typeBits));
      if(captionKinds.includes(kind)){
        applyLayer(mapped(changes,{bold:'bold',outline:'stroke',outlineColor:'strokeColor'}));
      }else{
        if(found(changes,'bold'))style.weight=changes.bold?700:400;
        if(found(changes,'outlineColor'))style.outlineColor=changes.outlineColor;
        if(found(changes,'outline')){
          if(kind==='rolling')options.rollStroke=changes.outline;
          else style.outline=changes.outline;
        }
      }
      if(kind==='rolling'&&changes.color)options.rollColor=false;
      if(JSON.stringify(style)!==JSON.stringify(c.widgetStyles[id]||{})){
        view.widgetStyles[id]=style;patch.widgetStyles=view.widgetStyles;
      }
    }
    if(Object.keys(options).length){
      const next=instancePatch(view,id,options);Object.assign(view,next);Object.assign(patch,next);
    }
  }
  return patch;
}
// Keep a private, appearance-only snapshot. The system clipboard and
// scene contents (files, timers, names and positions) never enter a paste.
export function copyStyle(c,id){
  if(!layerStack(c).includes(id))throw Error('请先选择一个图层。');
  return structuredClone(layerLook(c,id,layerName(c,id)));
}
function commonStyle(look){
  const {kind:k,style:s,values:v,fx}=look;
  const out={...mapped(s,{fill:'fill',alpha:'alpha',radius:'radius',color:'color',border:'border',borderColor:'borderColor'}),...fx};
  if(textWidgets.includes(k))Object.assign(out,letteringState(look),{typeGlow:glowValue(look,'gift',null)});
  if(captionKinds.includes(k))out.color=v.color;
  if(k==='glass')Object.assign(out,{fill:v.color,alpha:v.opacity,blur:v.blur});
  if(k==='lyrics')Object.assign(out,mapped(v.lyricsStyle,{bgColor:'fill',bgOpacity:'alpha',radius:'radius',color:'color'}));
  if(cards.includes(k)){
    const card=k==='cards'?v.cardStyle:v.alertStyles.gift;
    Object.assign(out,mapped(card,{fill:'fill',alpha:'alpha',radius:'radius',textInk:'color',border:'border',edge:'borderColor',dropShadow:'dropShadow',typeShadow:'typeShadow'}));
    if(card.blur>=0)out.blur=card.blur;
  }
  // Native and old scalar shadows must replace a directional target as well.
  const source={k,s,v,ly:v.lyricsStyle,fx};
  if(!out.typeShadow&&(captionKinds.includes(k)||k==='lyrics'||found(s,'textShadow')))out.typeShadow=shadowValue(source,'typeShadow');
  if(!out.dropShadow&&found(s,'shadow'))out.dropShadow=shadowValue(source,'dropShadow');
  if(extras.includes(k))Object.assign(out,mapped(v,{tone:'fill',opacity:'alpha',ink:'color',radius:'radius'}));
  if(media.includes(k)||k==='border')out.radius=v.radius;
  return Object.fromEntries(Object.entries(out).filter(([key,value])=>value!==undefined&&supportsStyle(k,key)));
}
function transferType(view,id,look,diff){
  const k=layerKind(view,id);
  if(!textWidgets.includes(k)||!textWidgets.includes(look.kind)||cards.includes(k)||cards.includes(look.kind))return;
  // Strokes, bold and line styles already use native fields via appearancePatch.
  // Carry over exact weights between layers with a weight picker.
  const text=mapped(look.style,{font:'font',fontName:'fontName',weight:'weight',fontSize:'fontSize',lineHeight:'lineHeight',
    letterSpacing:'letterSpacing'});
  const src=look.values;
  if(captionKinds.includes(look.kind)){
    Object.assign(text,mapped(src,{font:'font',fontName:'fontName',
      fontSize:'fontSize',lineHeight:'lineHeight',letterSpacing:'letterSpacing'}));
  }
  if(look.kind==='rolling')text.fontSize=src.rollSize;
  if(look.kind==='lyrics')text.fontSize=src.lyricsStyle.fontSize;
  if(!Object.keys(text).length)return;
  const ctx=beginLook({...view,...diff},id);
  if(captionKinds.includes(k)){
    Object.assign(ctx.v,mapped(text,{font:'font',fontName:'fontName',
      fontSize:'fontSize',lineHeight:'lineHeight',letterSpacing:'letterSpacing'}));
  }else{
    if(k==='rolling'){
      if(text.fontSize)ctx.v.rollSize=text.fontSize;
      delete text.fontSize;
    }
    if(k==='lyrics'&&text.fontSize){ctx.ly.fontSize=text.fontSize;delete text.fontSize}
    Object.assign(ctx.s,text);
  }
  const result=lookPatch(ctx);
  if(Object.keys(diff).length||JSON.stringify(ctx.look)!==JSON.stringify(layerLook(view,id)))Object.assign(diff,result);
}
export function pasteStyle(c,ids,look){
  if(!look)throw Error('请先复制图层样式。');
  const view={...c},patch={},shared=commonStyle(look);
  const targets=layerStack(c).filter(id=>ids.includes(id));
  if(!targets.length)throw Error('请选择要粘贴的图层。');
  let count=0;
  for(const id of targets){
    const k=layerKind(c,id);
    let diff;
    if(['clock','timer'].includes(k)&&['clock','timer'].includes(look.kind))diff=applyLook(view,id,look);
    else if(k===look.kind||captionKinds.includes(k)&&captionKinds.includes(look.kind)||media.includes(k)&&media.includes(look.kind)){
      diff=applyLook(view,id,{...look,kind:k});
    }else{
      diff=appearancePatch(view,[id],shared);
      transferType(view,id,look,diff);
    }
    if(Object.keys(diff).length){Object.assign(view,diff);Object.assign(patch,diff);count++}
  }
  if(!count)throw Error('这些图层没有可共用的样式。');
  return {patch,count};
}
const opt=(key,body)=>`<div class="fx-row" data-property="${key}"><input type="checkbox" data-include="${key}" aria-label="应用此项">${body}<small data-total></small></div>`;
function appearanceFields(c,id,words=false){
  const v=instanceConfig(c,id),k=layerKind(c,id),l=c.layers[id],s=widgetSurface(c,id);
  const card=k==='alerts'?v.alertStyles.gift:k==='cards'?v.cardStyle:{};
  const lyrics=k==='lyrics'?v.lyricsStyle:{};
  const skin=skins[c.skin];
  if(words){
    const values=letteringState(layerLook(c,id));
    const toggles=Object.entries(typeToggles).map(([key,label])=>opt(key,
      `<label class="type-switch"><span>${label}</span><span class="select-box"><select aria-label="${label}" data-field="${key}">
        <option value="1" ${values[key]?'selected':''}>已开启</option><option value="0" ${values[key]?'':'selected'}>已关闭</option>
      </select>${icon('v',14)}</span></label>`));
    return [
      opt('color',colorBox('color','文字颜色',lyrics.color||card.textInk||s.color||l?.ink||l?.color||(['rolling','liveBadge'].includes(k)?'#ffffff':skin.ink))),
      ...toggles,opt('outline',numeric('outline','文字描边',values.outline,0,16)),
      opt('outlineColor',colorBox('outlineColor','描边颜色',values.outlineColor)),
      '<p class="note">卡片的加粗只改变正文。描边宽度会限制在各组件支持的范围内。</p>'
    ].join('');
  }
  return [
    opt('fill',colorBox('fill','底板颜色',lyrics.bgColor||card.fill||s.fill||(k==='glass'&&l.color)||l?.tone||skin.paper)),
    opt('alpha',numeric('alpha','底板不透明度',lyrics.bgOpacity??card.alpha??l?.opacity??s.alpha??c.glass,0,100,'%')),
    opt('radius',numeric('radius','圆角',lyrics.radius??card.radius??s.radius??l?.radius??12,0,48)),
    opt('blur',numeric('blur','背景模糊',card.blur>=0?card.blur:widgetBlur(c,id),0,80)),
    opt('soften',numeric('soften','内容模糊',c.widgetFX[id]?.soften||0,0,48)),
    opt('border',numeric('border','边框宽度',card.border??s.border??2,0,6)),
    opt('borderColor',colorBox('borderColor','边框颜色',card.edge||s.borderColor||'#ffffff'))
  ].join('');
}
const names={surface:'底板',words:'文字排版',dropShadow:'组件投影',typeShadow:'文字投影',typeGlow:'文字外发光'};
function shadowFields(key,s){
  return `<section data-pane="${key}" data-property="${key}" hidden>
    <div class="fx-actions"><label class="layer-check"><input type="checkbox" data-include="${key}">应用此项</label>
      <small data-total></small><button type="button" class="btn linklike" data-look-reset>恢复默认</button></div>
    ${key==='typeGlow'?glowControls(s):projectionControls(s)+
      '<p class="note">拖动圆盘改变光源方向。扩展控制阴影实边的比例，大小控制覆盖范围。</p>'}
  </section>`;
}
export function glowControls(s){
  const samples=Object.entries({ice:'冰川',dusk:'晚霞',neon:'霓虹',pearl:'柔白'}).map(([key,title])=>
    `<button type="button" data-glow-sample="${key}"><span aria-hidden="true" style="text-shadow:${typeGlowCSS(glowSamples[key],.67)}">Aa</span>${title}</button>`).join('');
  return `<label class="layer-check glow-toggle"><input type="checkbox" data-field="enabled" ${s.enabled?'checked':''}>启用文字外发光<span class="glow-live" aria-hidden="true" style="text-shadow:${typeGlowCSS(s,.72)||'none'}">Aa</span></label>
    <div class="glow-samples">${samples}</div>
    ${colorBox('color','发光颜色',s.color)}
    ${numeric('opacity','不透明度',s.opacity,0,100,'%')}
    ${numeric('spread','扩展',s.spread,0,100,'%')}
    ${numeric('size','大小',s.size,0,100)}
    ${numeric('falloff','衰减',s.falloff,0,100,'%')}
    <p class="note">扩展加厚字边的光，大小控制覆盖范围。衰减越高，远处的光越淡。调整参数会开启外发光，关闭后保留设置。</p>`;
}
export function projectionControls(s){
  return `<div class="fx-samples">${Object.entries({soft:'柔和',crisp:'硬边',halo:'居中投影',off:'关闭投影'}).map(([k,v])=>`<button type="button" class="btn secondary" data-sample-key="${k}">${v}</button>`).join('')}</div>
    ${colorBox('color','阴影颜色',s.color)}
    ${numeric('opacity','不透明度',s.opacity,0,100,'%')}
    <div class="fx-direction"><div class="fx-dial" aria-hidden="true"><i></i></div>${numeric('angle','光源角度',s.angle,0,360,'°')}</div>
    ${numeric('distance','距离',s.distance,0,120)}
    ${numeric('spread','扩展',s.spread,0,100,'%')}
    ${numeric('size','大小',s.size,0,100)}`;
}

export function editBulkAppearance(c,start,{get,commit,dialog}){
  const ids=layerStack(c),id=start[0]||ids[0];
  if(!id)throw Error('请先添加组件。');
  const fx=c.widgetFX[id]||{},tabs=Object.keys(names);
  const controls=ids.map(k=>`<label class="layer-check" title="${esc(layerName(c,k))}"><input type="checkbox" data-target="${k}" ${start.includes(k)?'checked':''}>${icon((c.layers[k]?.kind||k)==='music'?'note':'layers',14)}<span>${esc(layerName(c,k))}</span></label>`).join('');
  dialog('全局设置',`<div id="fx-editor">
    <div class="fx-scene">
      <div id="fx-preview" class="stage-host" aria-hidden="true"></div>
      <div class="fx-actions fx-view-tools">
        <button class="btn linklike" type="button" data-zoom-part aria-pressed="false">放大选中组件</button>
        <button class="btn linklike" type="button" data-compare-look aria-pressed="false">查看修改前</button>
      </div>
      <div class="fx-actions"><b id="fx-selected"></b><button class="btn linklike" type="button" data-select-all>全选</button>
      <button class="btn linklike" type="button" data-select-none>清空选择</button></div>
      <div class="fx-choices">${controls}</div>
      <p class="note">预览只在这里显示。确认后将勾选的项目应用到所选图层，可以一次撤销。</p>
    </div>
    <div class="fx-options">
      <div class="segments inner-tabs fx-tabs">${tabs.map(k=>`<button type="button" data-fx-page="${k}">${names[k]}</button>`).join('')}</div>
      <section data-pane="surface">${appearanceFields(c,id)}</section>
      <section data-pane="words" hidden>${appearanceFields(c,id,true)}</section>
      ${shadowFields('dropShadow',fx.dropShadow||shadowSamples.soft)}
      ${shadowFields('typeShadow',fx.typeShadow||{...shadowSamples.crisp,distance:2,size:5,angle:90,spread:0})}
      ${shadowFields('typeGlow',glowValue(layerLook(c,id)))}
      <p class="note fx-warning" role="status"></p>
    </div>
    <div class="fx-footer"><button type="button" class="btn secondary" data-act="close">取消</button>
      <button type="button" class="btn primary" data-apply-fx>应用设置</button></div>
  </div>`,'fx-dialog');
  const root=document.getElementById('fx-editor'),modal=root.closest('dialog');
  const all=q=>[...root.querySelectorAll(q)],one=q=>root.querySelector(q);
  const selected=()=>all('[data-target]:checked').map(input=>input.dataset.target);
  const preview=new Stage(one('#fx-preview'));
  const switches=all('[data-include]'),targetList=all('[data-target]');
  const page=k=>{
    for(const button of all('[data-fx-page]'))button.setAttribute('aria-pressed',String(button.dataset.fxPage===k));
    for(const pane of all('[data-pane]'))pane.hidden=pane.dataset.pane!==k;
  };
  page('surface');
  let raf=0,closeup=false,before=false;
  const zoom=one('[data-zoom-part]'),compare=one('[data-compare-look]');
  const read=el=>el.type==='checkbox'?el.checked:el.type==='color'?el.value:el.tagName==='SELECT'?el.value==='1':Number(el.value);
  function collect(){
    const props={};
    for(const input of switches){
      if(input.disabled||!input.checked)continue;
      const prop=input.dataset.include,container=input.closest('[data-property]');
      const values=Object.fromEntries([...container.querySelectorAll('[data-field]')].map(el=>[el.dataset.field,read(el)]));
      props[prop]=found(values,prop)?values[prop]:container.dataset.reset?null:values;
    }
    return props;
  }
  function refresh(){
    const ids=selected();
    zoom.disabled=ids.length!==1;
    zoom.setAttribute('aria-pressed',String(closeup&&ids.length===1));
    compare.setAttribute('aria-pressed',String(before));
    compare.textContent=before?'返回修改后':'查看修改前';
    one('#fx-selected').textContent='已选 '+ids.length+' / '+targetList.length;
    for(const toggle of switches){
      const key=toggle.dataset.include,area=toggle.closest('[data-property]');
      const count=ids.filter(k=>supportsTarget(c,k,key)).length;
      toggle.disabled=!count;
      const hint=area.querySelector('[data-total]');
      hint.textContent=String(count)+' 层';
      area.classList.toggle('fx-muted',count===0);
      for(const input of area.querySelectorAll('input:not([data-include]),button,select'))input.disabled=!count;
    }
    for(const key of tabs){
      const active=one('[data-pane="'+key+'"] [data-include]:enabled:checked');
      one('[data-fx-page="'+key+'"]').classList.toggle('marked',!!active);
    }
    for(const el of all('[type=range]')){
      el.style.setProperty('--fill',100*(+el.value-el.min)/(el.max-el.min)+'%');
      if(el.dataset.field==='angle')el.closest('.fx-direction').querySelector('i').style.transform='rotate('+-el.value+'deg)';
    }
    const props=collect();
    if(found(props,'typeGlow'))one('.glow-live').style.textShadow=typeGlowCSS(props.typeGlow,.72)||'none';
    one('[data-apply-fx]').disabled=!ids.length||!Object.keys(props).length;
    const reset=all('[data-reset] [data-include]:checked').length;
    one('.fx-warning').textContent=!ids.length?'请勾选要修改的图层。':reset?'已勾选恢复默认的效果设置。':ids.some(id=>imagePlate(c,id))?'图片底板不应用底色、圆角、边框和背景模糊。':'每项右侧为支持该设置的图层数。';
    cancelAnimationFrame(raf);
    raf=requestAnimationFrame(()=>{
      preview.focusPart=closeup&&ids.length===1?ids[0]:'';
      preview.set(before?c:applySettings(c,appearancePatch(c,ids,props)),true);
      preview.fit();
    });
  }
  function update(control,value){
    before=false;
    const box=control.closest('[data-property]');
    const key=control.dataset.field||control.dataset.hexValue;
    for(const el of box.querySelectorAll('[data-field="'+key+'"],[data-hex-value="'+key+'"]')){
      if(el.type==='checkbox')el.checked=!!value;else el.value=value;
    }
    if(box.dataset.property==='typeGlow'&&key!=='enabled')box.querySelector('[data-field="enabled"]').checked=true;
    box.querySelector('[data-include]').checked=true;
    delete box.dataset.reset;
  }
  root.addEventListener('input',e=>{
    const el=e.target;
    if(el.dataset.hexValue){
      const hex=el.value.replace(/^#/,'');
      if(!/^[0-9a-f]{6}$/i.test(hex))return;
      update(el,'#'+hex);
    }else if(el.dataset.field){
      if(el.type==='number'&&!el.value)return;
      const n=el.type==='checkbox'?el.checked:el.type==='color'||el.tagName==='SELECT'?el.value:Math.round(Math.max(+el.min,Math.min(+el.max,+el.value)));
      update(el,n);
    }
    refresh();
  });
  root.addEventListener('change',e=>{
    const el=e.target;
    if(el.dataset.hexValue||el.type==='number'){
      const ctrl=el.closest('[data-property]').querySelector(el.dataset.hexValue?'input[type=color]':'input[type=range][data-field="'+el.dataset.field+'"]');
      el.value=ctrl.value;
    }
  });
  for(const dial of all('.fx-dial')){
    const set=event=>{
      const bounds=dial.getBoundingClientRect();
      const angle=Math.atan2(bounds.top+bounds.height/2-event.clientY,event.clientX-bounds.left-bounds.width/2);
      const slider=dial.parentElement.querySelector('[type=range]');
      if(!slider.disabled){update(slider,(Math.round(angle*180/Math.PI)+360)%360);refresh()}
    };
    dial.onpointerdown=e=>{dial.setPointerCapture(e.pointerId);set(e)};
    dial.onpointermove=e=>{if(dial.hasPointerCapture(e.pointerId))set(e)};
  }
  root.addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b||b.disabled||b.dataset.act)return;
    const d=b.dataset,box=b.closest('[data-property]');
    if(d.fxPage)return page(d.fxPage);
    if(b===zoom)closeup=!closeup;
    if(b===compare)before=!before;
    if('selectAll'in d||'selectNone'in d)for(const el of targetList)el.checked='selectAll'in d;
    if(d.sampleKey)for(const [k,v] of Object.entries(shadowSamples[d.sampleKey]))update(box.querySelector('[data-field="'+k+'"]'),v);
    if(d.glowSample)for(const [k,v] of Object.entries(glowSamples[d.glowSample]))update(box.querySelector('[data-field="'+k+'"]'),v);
    if('lookReset'in d){
      before=false;
      if(box.dataset.property==='typeGlow'){
        for(const [key,value] of Object.entries(defaultTypeGlow))update(box.querySelector('[data-field="'+key+'"]'),value);
        box.querySelector('[data-field="enabled"]').checked=false;
      }
      box.querySelector('[data-include]').checked=true;box.dataset.reset='yes';
    }
    if('applyFx'in d){
      try{
        if(c!==get())throw Error('场景已有变更，请重新打开设置。');
        commit(appearancePatch(c,selected(),collect()));modal.close();
      }catch(err){one('.fx-warning').textContent=err.message}
      return;
    }
    refresh();
  });
  modal.addEventListener('close',()=>{cancelAnimationFrame(raf);preview.destroy()},{once:true});
  refresh();
}
