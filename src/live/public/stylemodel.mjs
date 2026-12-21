// Edit a private appearance snapshot. The only route back to the scene is
// applyLook, so editing a duplicate cannot overwrite the original or its timer.
import {cardBodyBold,captionKinds,layerLook,cleanLook,applyLook,defaults,widgetLooks,cardLooks,defaultLyricsStyle,applySettings,textWidgets,layerKind} from './core.mjs';
import {defaultTypeGlow,shadowSamples} from './shadows.mjs';
import {usingPlates} from './plates.mjs';

export const isCard=k=>k==='cards'||k==='alerts';
export const isCaption=k=>captionKinds.includes(k);
export const isPanel=k=>['ranking','pomodoro'].includes(k);
export const isArt=k=>['border','spectrum','vinyl'].includes(k);
const nativeRadius=k=>isPanel(k)||['video','gif','border'].includes(k);
export const ordinaryPlate=k=>['clock','timer','music','title','chat','gallery','nameTag','liveBadge',...captionKinds,'lyrics'].includes(k);
const clockColors={
  ice:['#1853cc','#35cdfc',117],
  dusk:['#9534ca','#ff784c',110],
  neon:['#f1fbff','#75f6ff',180]
};
export function beginLook(c,id,alert='gift',rank=3){
  const look=structuredClone(layerLook(c,id)),k=look.kind;
  const ctx={c,id,look,k,base:cleanLook({kind:k,name:'默认'}),type:k==='cards'?'message':alert,rank};
  return syncLook(ctx);
}
export function syncLook(ctx){
  const {kind:k,style:s,values:v,fx}=ctx.look;
  const card=k==='cards'?v.cardStyle:k==='alerts'?v.alertStyles[ctx.type]:null;
  Object.assign(ctx,{s,v,fx,card,imagePlate:!!card&&usingPlates(v[k==='alerts'?'alertPlates':'cardPlates']),face:k==='timer'?v.timerFace:v.clockFace,ly:v.lyricsStyle});
  return ctx;
}
export function lookPatch(ctx){
  return applyLook(ctx.c,ctx.id,cleanLook(ctx.look));
}
export function lookPreview(ctx){
  return applySettings(ctx.c,lookPatch(ctx));
}
// Read the primary text, keeping native controls (caption bold, nickname
// weight, per-card body weight and moving chat strokes) as single sources.
export function letteringState({kind:k,style:s,values:v},type='gift'){
  const card=k==='cards'?v.cardStyle:k==='alerts'?v.alertStyles[type]:null;
  const caption=isCaption(k),t=card||s;
  const bold=card?cardBodyBold(card,type):caption?v.bold:
    s.weight?s.weight>=700:['music','title','liveBadge','nameTag','rolling','lyrics','pomodoro'].includes(k);
  const outline=card?card.outline:caption?v.stroke:k==='rolling'?v.rollStroke:s.outline??0;
  const outlineColor=card?card.outlineInk:caption?v.strokeColor:s.outlineColor||(k==='rolling'?'#0b152c':'#0d1e34');
  return {bold,italic:!!t.italic,underline:!!t.underline,strike:!!t.strike,overline:!!t.overline,outline,outlineColor};
}
export function effectSections(k){
  const pages={};
  if(!['game','avatar'].includes(k))pages.surface=ordinaryPlate(k)||isPanel(k)||isCard(k)||k==='glass'?'底板':'图层';
  if(k==='clock'||k==='timer')pages.typeFx='数字渐变';
  pages.blur='高斯模糊';
  if(k!=='rolling')pages.dropShadow='组件投影';
  if(textWidgets.includes(k)){pages.typeShadow='文字投影';pages.typeGlow='文字外发光'}
  return pages;
}
export function clockPreset(ctx,id){
  const {v,face,k}=ctx,key=k==='timer'?'timerFace':'clockFace';
  v[key]={...defaults[key],blink:face.blink,glow:face.glow,power:face.power,blur:face.blur};
  if(id!=='plain'){
    const [start,end,angle]=clockColors[id];
    Object.assign(v[key],{gradient:true,start,end,angle});
  }
  syncLook(ctx);
}
// Old clocks store a halo on the digits. Keep that rendering until the first
// glow edit, then clear the legacy fields so only one light can be active.
export function glowValue({kind:k,values:v,fx},type='gift',fallback=defaultTypeGlow){
  const owner=k==='cards'?v.cardStyle:k==='alerts'?v.alertStyles[type]:fx;
  if(owner?.typeGlow)return {...owner.typeGlow};
  const face=v[k+'Face'];
  if(face&&(face.power||face.glow!==defaults[k+'Face'].glow||face.blur!==defaults[k+'Face'].blur)){
    return {...defaultTypeGlow,enabled:!!face.power,color:face.glow,size:face.blur,opacity:face.power||defaultTypeGlow.opacity,spread:0};
  }
  return fallback&&{...fallback};
}
export function clearFaceGlow(face){
  const {glow,power,blur}=defaults.clockFace;
  return {...face,glow,power,blur};
}
export function setTypeGlow(ctx,value){
  const owner=ctx.card||ctx.fx;
  if(value)owner.typeGlow={...value};else delete owner.typeGlow;
  if(ctx.face)Object.assign(ctx.face,clearFaceGlow(ctx.face));
}
const panelKeys=['fill','alpha','radius','border','borderColor','shadow','shadowColor'];
const lettering=['italic','underline','strike','overline','outline'];
const wordKeys=[...lettering,'outlineColor','color','subColor','font','fontName','fontSize','weight','lineHeight','letterSpacing','rowGap','align'];
function copyKeys(next,source,keys){
  for(const key of keys){
    if(Object.hasOwn(source,key))next[key]=source[key];else delete next[key];
  }
}
function copyCardFields(ctx,next,keys){
  const target=ctx.card;
  copyKeys(target,next,keys);
  if(ctx.type==='guard'&&keys.includes('tint'))target['rank'+ctx.rank]=next['rank'+ctx.rank];
}
const cardSurface=['alpha','fill','tint','washed','ornament','radius','border','edge','blur','shadow','dropShadow'];
const cardText=[...lettering,'bold','outlineInk','nameInk','textInk','nameSize','textSize','valueInk','valueSize','font','fontName','weight','letterSpacing','rowGap'];
const cardDetails=['picture','fallbackIcon','pictureSide','square','showName','showTitles','showMedals','showBadge','showSeconds','showValue','showProgress','progressSize','iconSize'];
// Panel presets never recolor the text, remove its outline, or touch its shadow.
export function panelPreset(ctx,id){
  const {s,v,k,fx,card,ly,base}=ctx;
  const reset=id==='auto',p=widgetLooks[id],blur={frost:20,midnight:18,clean:0,bare:0}[id];
  if(card){
    const preset=reset?cardLooks.frost:cardLooks[id];
    copyCardFields(ctx,preset,cardSurface);
    if(!reset&&fx.dropShadow)card.dropShadow=legacyShadow(ctx,'dropShadow');
    if(id==='bare')card.dropShadow={...shadowSamples.off};
    return;
  }
  if(!ordinaryPlate(k)&&!isPanel(k)&&k!=='glass')return;
  copyKeys(s,{},panelKeys);
  delete fx.dropShadow;
  if(reset)delete fx.blur;
  else if(k!=='glass')fx.blur=blur;
  if(k==='lyrics'){
    Object.assign(ly,reset?{bgOpacity:0,radius:defaultLyricsStyle.radius,bgColor:defaultLyricsStyle.bgColor}:
      {bgOpacity:p.alpha,radius:p.radius,bgColor:p.fill||defaultLyricsStyle.bgColor});
    if(!reset)copyKeys(s,p,['border','borderColor','shadow','shadowColor']);
  }else if(isPanel(k)){
    const basic=base.values;
    Object.assign(v,{tone:reset?basic.tone:p.fill||basic.tone,radius:reset?basic.radius:p.radius,opacity:reset?basic.opacity:p.alpha});
    if(id==='bare')fx.dropShadow={...shadowSamples.off};
  }else if(k==='glass'){
    Object.assign(v,reset?base.values:{opacity:p.alpha,color:p.fill||base.values.color,blur});
    if(!reset)copyKeys(s,p,['border','borderColor','shadow','shadowColor','radius']);
  }else if(!reset)copyKeys(s,p,panelKeys);
}
export function restoreSection(ctx,section){
  const {k,v,s,fx,card,ly,base}=ctx;
  if(ctx.imagePlate&&section==='surface'){
    copyCardFields(ctx,cardLooks.frost,['tint']);return;
  }
  if(ctx.imagePlate&&section==='blur'){delete fx.soften;return}
  if(section==='surface'){
    // Reset only this tab. Named panel presets can also set glass and shadow.
    const effect=card||fx,keep={...effect},legacy={...s},glass=v.blur;
    panelPreset(ctx,'auto');
    copyKeys(effect,keep,['blur','dropShadow',...(card?['shadow']:[])]);
    copyKeys(s,legacy,['shadow','shadowColor']);
    if(k==='glass')v.blur=glass;
    if(nativeRadius(k))v.radius=base.values.radius;
    if(isArt(k))copyKeys(v,base.values,['tone','accent','thickness','glow','opacity']);
    if(['gif','video','image'].includes(k))v.opacity=base.values.opacity;
    if(k==='image')delete s.radius;
    if(k==='rolling')v.rollAlpha=base.values.rollAlpha;
  }else if(section==='blur'){
    delete fx.soften;
    if(k==='glass')v.blur=base.values.blur;
    else if(card){
      card.blur=-1;
      if(k==='cards')delete fx.blur;
    }
    else delete fx.blur;
  }else if(section==='typeGlow'){
    setTypeGlow(ctx,null);
  }else if(section==='typeFx'&&ctx.face){
    clockPreset(ctx,'plain');
  }else if(section==='words'){
    copyKeys(s,{},wordKeys);
    if(card)copyKeys(card,cardLooks.frost,cardText);
    if(isCaption(k))copyKeys(v,base.values,['stroke','strokeColor','color','font','fontName','fontSize','lineHeight','letterSpacing','bold','align']);
    if(isPanel(k))copyKeys(v,base.values,['ink','accent','restColor']);
    if(ly)copyKeys(ly,defaultLyricsStyle,['color','activeColor','align','fontSize']);
    if(k==='rolling')copyKeys(v,base.values,['rollColor','rollSize','rollStroke']);
    if(k==='chat')v.chatSize=base.values.chatSize;
    if(ctx.face)ctx.face.blink=defaults[k+'Face'].blink;
  }else if(section==='detail'&&card)copyKeys(card,cardLooks.frost,cardDetails);
  else if(section==='dropShadow'||section==='typeShadow'){
    const text=section==='typeShadow';
    if(card){
      delete card[section];
      const prop=text?'textShadow':'shadow';card[prop]=cardLooks.frost[prop];
    }else{
      delete fx[section];
      copyKeys(s,{},text?['textShadow','textShadowColor']:['shadow','shadowColor']);
      if(text&&isCaption(k))copyKeys(v,base.values,['shadow','shadowColor']);
      if(text&&ly)ly.shadow=defaultLyricsStyle.shadow;
    }
  }
  syncLook(ctx);
}
// Preserve legacy shadows exactly until the first edit. Show their values
// in the same inspector that edits directional shadows.
function legacyShadow(ctx,key){
  const {k,s,v,ly,card}=ctx,text=key==='typeShadow';
  let size=0,opacity=100,color='#07224e',offset=.3;
  if(card){
    size=text?card.textShadow:ctx.imagePlate?0:card.shadow;color=card.shadowInk;opacity=text?100:20;
  }else if(text){
    if(isCaption(k)){size=v.shadow;color=v.shadowColor}
    else if(ly){size=ly.shadow;opacity=52;color='#061024';offset=.24}
    else{size=s.textShadow??(k==='rolling'?4:0);color=s.textShadowColor||color;offset=.24}
  }else{
    size=s.shadow??({music:20,chat:20,nameTag:6,gallery:12,lyrics:ly?.bgOpacity?30:0,ranking:18,pomodoro:18}[k]||0);
    color=s.shadowColor||color;opacity=s.shadow!==undefined?38:14;
  }
  return {color,angle:90,distance:Math.round(size*offset),size,spread:0,opacity:size?opacity:0};
}
export function shadowValue(ctx,key){
  return {...(ctx.card?.[key]||ctx.fx[key]||legacyShadow(ctx,key))};
}
export function setLayerShadow(ctx,key,value){
  if(!ctx.card)copyKeys(ctx.s,{},key==='typeShadow'?['textShadow','textShadowColor']:['shadow','shadowColor']);
  (ctx.card||ctx.fx)[key]={...value};
}
export function duplicateCards(ctx,scope='effects'){
  if(ctx.k!=='alerts')return;
  const fields=scope==='words'?cardText:scope==='detail'?cardDetails:
    [...(ctx.imagePlate?['tint','dropShadow']:cardSurface),'shadowInk','textShadow','typeShadow','typeGlow'];
  const source=scope==='words'?{...ctx.card,bold:cardBodyBold(ctx.card,ctx.type)}:ctx.card;
  for(const card of Object.values(ctx.v.alertStyles))copyKeys(card,structuredClone(source),fields);
  syncLook(ctx);
}

export function hasEffects(c,id){
  if(Object.keys(c.widgetFX[id]||{}).length)return true;
  if(Object.keys(c.widgetStyles[id]||{}).some(k=>!wordKeys.includes(k)))return true;
  const {v,base,ly,face,k}=beginLook(c,id);
  const diff=(a,b,keys)=>keys.some(key=>a?.[key]!==b?.[key]);
  if(face&&diff(face,k==='timer'?defaults.timerFace:defaults.clockFace,['start','gradient','end','angle','glow','power','blur']))return true;
  if(ly&&diff(ly,defaultLyricsStyle,['bgColor','bgOpacity','radius','shadow']))return true;
  const cards=k==='cards'?[v.cardStyle]:Object.values(v.alertStyles||{});
  if(cards.some(card=>diff(card,cardLooks.frost,[...cardSurface,'rank1','rank2','rank3','textShadow','shadowInk','typeShadow','typeGlow'])))return true;
  return diff(v,base.values,['opacity','radius','blur','glow','tone','thickness','rollAlpha','shadow','shadowColor',...(isArt(k)?['accent']:k==='glass'?['color']:[])]);
}

// The scene controls feed the glass surfaces in the header, player and chat.
// Never erase typography or glass settings on independent layers.
export function sceneOverrides(c){
  return Object.keys({...c.widgetFX,...c.widgetStyles}).filter(id=>
    ['chat','music','title'].includes(layerKind(c,id))&&
    (Number.isFinite(c.widgetFX[id]?.blur)||Number.isFinite(c.widgetStyles[id]?.alpha)));
}
export function inheritSceneGlass(c){
  const widgetStyles={...c.widgetStyles},widgetFX={...c.widgetFX};
  for(const id of sceneOverrides(c)){
    for(const [map,key] of [[widgetStyles,'alpha'],[widgetFX,'blur']]){
      if(!map[id])continue;
      const next={...map[id]};delete next[key];
      if(Object.keys(next).length)map[id]=next;else delete map[id];
    }
  }
  return {widgetStyles,widgetFX};
}
