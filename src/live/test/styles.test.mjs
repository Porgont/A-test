import test from 'node:test';
import assert from 'node:assert/strict';
import {normalize,createLayer,copyComponent,applySettings,layerLook,widgetTypes,layerTypes,textWidgets,instanceConfig,defaults,skins} from '../public/core.mjs';
import {beginLook,lookPreview,lookPatch,clockPreset,panelPreset,restoreSection,syncLook,duplicateCards,
  effectSections,shadowValue,setLayerShadow,hasEffects,inheritSceneGlass,sceneOverrides} from '../public/stylemodel.mjs';
import {typeInspector} from '../public/typography.mjs';
import {layerFields} from '../public/layerstyle.mjs';
import {shadowSamples} from '../public/shadows.mjs';
import {appearancePatch,copyStyle,pasteStyle} from '../public/appearance.mjs';
import {standaloneConfig} from '../public/files.mjs';

const base=normalize({streamer:'Studio',nameTag:true,avatar:'obs',cards:true,lyrics:true,rolling:true,alerts:true});
const add=(c,kind,options={})=>applySettings(c,createLayer(c,kind,options).patch);
const snapshot=ctx=>applySettings(ctx.c,lookPatch(ctx));
function example(kind){
  if(Object.hasOwn(widgetTypes,kind))return [base,kind];
  const extension={image:'png',video:'webm',gif:'gif'}[kind];
  return [add(base,kind,extension?{file:'a'.repeat(32)+'.'+extension}:{}),kind+'-1'];
}
const shared='s.font s.weight s.lineHeight s.letterSpacing';
const body=shared+' s.fontSize s.color s.subColor';
const standard='s.fill s.alpha s.radius s.border s.borderColor';
const caption='v.font v.bold v.fontSize v.lineHeight v.letterSpacing v.color';
const card='card.font card.weight card.letterSpacing card.rowGap card.nameSize card.textSize card.nameInk card.textInk card.picture card.pictureSide card.iconSize card.square card.showName card.showProgress card.progressSize';
const cardPlate='card.fill card.tint card.alpha card.radius card.border card.edge card.washed card.ornament';
const layerArt='v.tone v.accent v.opacity v.glow';
const required={
  title:[body,standard],clock:[body+' face.blink',standard],chat:[body+' s.rowGap',standard],
  nameTag:[body,standard],liveBadge:[body,standard],music:[body,standard],gallery:['',standard],
  lyrics:[shared+' ly.fontSize ly.activeColor ly.color s.rowGap','ly.bgColor ly.bgOpacity ly.radius s.border s.borderColor'],
  text:[caption,standard],countdown:[caption,standard],songtitle:[caption,standard],
  cards:[card,cardPlate],alerts:[card+' v.alertGap card.valueInk card.valueSize card.showValue',cardPlate],
  rolling:[shared+' v.rollSize v.rollColor s.color s.subColor','v.rollAlpha'],
  glass:['','v.color v.opacity s.radius s.border s.borderColor'],image:['','v.opacity s.radius'],
  video:['','v.opacity v.radius'],gif:['','v.opacity v.radius'],
  vinyl:['',layerArt],spectrum:['',layerArt],border:['',layerArt+' v.radius v.thickness'],
  ranking:[shared+' s.fontSize s.rowGap v.ink v.accent','v.opacity v.tone v.radius'],pomodoro:[shared+' s.fontSize v.ink v.accent v.restColor','v.opacity v.tone v.radius'],
  avatar:['',''],game:['','']
};
function checkFields(html,names){
  for(const name of names.split(' ').filter(Boolean))assert.ok(html.includes('data-field="'+name+'"'),'missing '+name);
}
for(const k of [...Object.keys(widgetTypes),...Object.keys(layerTypes)]){
  test(k+' separates typography, content, glass, strokes and projections',()=>{
    const [c,id]=example(k),before=structuredClone(c),ctx=beginLook(c,id);
    const panel=typeInspector(c,id,k),pages=effectSections(k);
    const all=Object.keys(pages).map(page=>layerFields(ctx,page)).join('');
    const [type,surface]=required[k];
    checkFields(panel,type);
    checkFields(all,surface);
    assert.doesNotMatch(panel,/data-field="[^"]*(?:outline|stroke|blur|soften|shadow|fill|alpha|border|radius|glow)/i);
    assert.doesNotMatch(all,/data-field="[^"]*(?:font|weight|letterSpacing|lineHeight|rowGap|rollSize|cardGap|alertGap|nameSize|textSize|valueSize|align)/i);
    assert.doesNotMatch(all,/value="(?:NaN|undefined|null)"/);
    if(['lyrics','text','countdown','songtitle'].includes(k))assert.match(panel,/data-type-align/);
    const blur=ctx.card?'card.blur':k==='glass'?'v.blur':'fx.blur';
    checkFields(layerFields(ctx,'blur'),blur+' fx.soften');
    const [target,field]=blur.split('.');
    ctx[target][field]=31;ctx.fx.soften=7;
    assert.equal(!!pages.typeShadow,textWidgets.includes(k));
    assert.equal(!!pages.dropShadow,k!=='rolling');
    if(textWidgets.includes(k)){
      const stroke=ctx.card?'card.outline card.outlineInk':k==='rolling'?'v.rollStroke s.outlineColor':
        ['text','countdown','songtitle'].includes(k)?'v.stroke v.strokeColor':'s.outline s.outlineColor';
      checkFields(layerFields(ctx,'typeFx'),stroke);
    }
    for(const page of ['dropShadow','typeShadow'].filter(p=>pages[p])){
      checkFields(layerFields(ctx,page),'color opacity angle distance spread size');
      setLayerShadow(ctx,page,shadowSamples.crisp);
    }
    assert.deepEqual(c,before,'the live scene changed while editing');
    const next=snapshot(ctx),reopened=beginLook(standaloneConfig(next),id);
    assert.deepEqual(lookPreview(ctx),next);
    assert.equal(reopened[target][field],31);
    assert.equal(reopened.fx.soften,7);
    assert.equal(hasEffects(next,id),true);
    if(pages.typeShadow)assert.deepEqual(shadowValue(reopened,'typeShadow'),shadowSamples.crisp);
    if(pages.dropShadow)assert.deepEqual(shadowValue(reopened,'dropShadow'),shadowSamples.crisp);
    assert.deepEqual(c,before);
  });
}
test('clock effects, default panel and text resets have separate scopes',()=>{
  const c=normalize({clockFace:{blink:true},widgetStyles:{clock:{fontSize:77,weight:700,color:'#112233',letterSpacing:2.5}}});
  assert.equal(hasEffects(c,'clock'),false);
  const ctx=beginLook(c,'clock');
  clockPreset(ctx,'neon');ctx.s.outline=3;
  checkFields(layerFields(ctx,'typeFx'),'face.gradient face.start face.end face.angle face.power face.glow face.blur');
  setLayerShadow(ctx,'typeShadow',shadowSamples.halo);
  panelPreset(ctx,'midnight');
  assert.equal(ctx.s.outline,3);assert.equal(ctx.face.blink,true);
  assert.equal(ctx.s.color,'#112233');assert.equal(ctx.face.start,'#f1fbff');
  ctx.fx.blur=47;ctx.fx.soften=4;setLayerShadow(ctx,'dropShadow',shadowSamples.soft);
  restoreSection(ctx,'surface');
  assert.equal(ctx.s.fill,undefined);
  assert.deepEqual(ctx.fx,{blur:47,soften:4,typeShadow:shadowSamples.halo,dropShadow:shadowSamples.soft});
  restoreSection(ctx,'typeFx');
  assert.deepEqual(ctx.face,{...defaults.clockFace,blink:true});
  assert.deepEqual(ctx.s,c.widgetStyles.clock);
  restoreSection(ctx,'words');assert.deepEqual(ctx.s,{});
  assert.equal(ctx.fx.blur,47);
  panelPreset(ctx,'bare');
  assert.equal(ctx.fx.blur,0);assert.equal(ctx.fx.soften,4);assert.deepEqual(ctx.fx.typeShadow,shadowSamples.halo);
});
test('old shadows are readable, independently editable and preserved by unrelated edits',()=>{
  const c=applySettings(add(base,'text',{text:'Hello',shadow:21,shadowColor:'#080808'}),
    {widgetStyles:{'text-1':{shadow:32,shadowColor:'#0a2040'}}});
  const ctx=beginLook(c,'text-1');
  assert.equal(shadowValue(ctx,'typeShadow').size,21);
  assert.equal(shadowValue(ctx,'typeShadow').color,'#080808');
  assert.equal(shadowValue(ctx,'dropShadow').size,32);
  ctx.s.alpha=43;assert.equal(snapshot(ctx).layers['text-1'].shadow,21);
  setLayerShadow(ctx,'typeShadow',shadowSamples.off);
  assert.equal(shadowValue(ctx,'typeShadow').opacity,0);
  restoreSection(ctx,'typeShadow');assert.equal(shadowValue(ctx,'typeShadow').size,8);
  assert.equal(shadowValue(ctx,'dropShadow').size,32);
});
test('per-alert settings, typography and effects can be copied or reset separately',()=>{
  const c=normalize({alerts:true,widgetFX:{alerts:{blur:42,typeShadow:shadowSamples.halo}},
    alertStyles:{gift:{nameSize:31,blur:25,showName:false,outline:5},sc:{nameSize:23,showName:true}}});
  const ctx=beginLook(c,'alerts','sc');
  checkFields(typeInspector(c,'alerts','alerts','sc'),'card.showValue card.valueInk card.valueSize card.showSeconds card.showBadge');
  assert.equal(shadowValue(ctx,'typeShadow').size,shadowSamples.halo.size);
  ctx.type='gift';syncLook(ctx);setLayerShadow(ctx,'typeShadow',shadowSamples.crisp);
  assert.equal(ctx.v.alertStyles.sc.typeShadow,undefined);
  duplicateCards(ctx);
  const a=ctx.v.alertStyles;
  assert.equal(a.sc.nameSize,23);assert.equal(a.sc.showName,true);
  assert.equal(a.sc.blur,25);assert.equal(a.sc.outline,5);
  assert.deepEqual(a.sc.typeShadow,shadowSamples.crisp);assert.notEqual(a.sc.typeShadow,a.gift.typeShadow);
  ctx.card.blur=15;duplicateCards(ctx,'words');assert.equal(a.sc.nameSize,31);
  assert.equal(a.sc.showName,true);assert.equal(a.sc.blur,25);
  duplicateCards(ctx,'detail');assert.equal(a.sc.showName,false);
  const after=snapshot(ctx);
  const bulk=applySettings(after,appearancePatch(after,['alerts'],{typeShadow:shadowSamples.soft,blur:32}));
  assert.equal(bulk.alertStyles.gift.blur,-1);
  assert.equal(bulk.alertStyles.gift.typeShadow,undefined);
  assert.equal(bulk.alertStyles.sc.outline,5);
  assert.equal(bulk.widgetFX.alerts.blur,32);
  assert.deepEqual(shadowValue(beginLook(bulk,'alerts','sc'),'typeShadow'),shadowSamples.soft);
  assert.equal(c.alertStyles.sc.nameSize,23);
});
test('a duplicated rolling layer responds to fixed colors without changing source preferences',()=>{
  const copy=copyComponent(base,'rolling'),c=applySettings(base,copy.patch);
  const after=applySettings(c,appearancePatch(c,[copy.id],{color:'#461dbb'}));
  assert.equal(after.rollColor,true);
  assert.equal(instanceConfig(after,copy.id).rollColor,false);
  assert.equal(after.widgetStyles[copy.id].color,'#461dbb');
  assert.equal(after.widgetStyles.rolling,undefined);
});

test('cross-kind paste writes real size, stroke and shadow fields without changing a duplicate’s source',()=>{
  let c=add(base,'text',{fontSize:42,stroke:5,shadow:16,color:'#770abc',letterSpacing:3});
  const copy=copyComponent(c,'rolling');
  c=applySettings(c,copy.patch);
  c=applySettings(c,{widgetFX:{[copy.id]:{typeShadow:shadowSamples.off}}});
  const look=copyStyle(c,'text-1');
  const pasted=applySettings(c,pasteStyle(c,[copy.id,'lyrics'],look).patch);
  const dest=instanceConfig(pasted,copy.id);
  assert.equal(dest.rollSize,42);assert.equal(dest.rollStroke,5);assert.equal(dest.rollColor,false);
  assert.equal(dest.widgetStyles.rolling.letterSpacing,3);
  assert.equal(dest.widgetStyles.rolling.fontSize,undefined);assert.equal(dest.widgetStyles.rolling.outline,undefined);
  assert.equal(dest.widgetFX.rolling.typeShadow.size,16);assert.equal(pasted.rollSize,c.rollSize);
  assert.equal(pasted.lyricsStyle.fontSize,42);
  const back=applySettings(pasted,pasteStyle(pasted,['clock'],copyStyle(pasted,copy.id)).patch);
  assert.equal(back.widgetStyles.clock.fontSize,42);assert.equal(back.widgetStyles.clock.outline,5);
  assert.equal(layerLook(back,'clock').fx.typeShadow.size,16);
});

test('scene glass reset never removes independent effects or typography',()=>{
  const copy=copyComponent(base,'chat');
  let c=applySettings(base,copy.patch);
  const custom={alpha:42,fill:'#884422',fontSize:36,radius:14,border:6,shadow:24};
  const fx={blur:28,soften:3,typeShadow:shadowSamples.crisp};
  c=applySettings(c,{widgetStyles:{[copy.id]:custom,clock:custom,chat:{radius:13}},
    widgetFX:{[copy.id]:fx,clock:fx,music:{blur:14},lyrics:{blur:6}}});
  assert.deepEqual(sceneOverrides(c).sort(),[copy.id,'music']);
  const after=applySettings(c,inheritSceneGlass(c));
  assert.deepEqual(sceneOverrides(after),[]);
  assert.deepEqual(after.widgetStyles.clock,custom);assert.deepEqual(after.widgetFX.clock,fx);
  assert.equal(after.widgetStyles[copy.id].alpha,undefined);
  assert.deepEqual({...after.widgetStyles[copy.id],alpha:42},custom);
  assert.deepEqual(after.widgetFX[copy.id],{soften:3,typeShadow:shadowSamples.crisp});
  assert.equal(after.widgetFX.lyrics.blur,6);assert.equal(c.widgetFX[copy.id].blur,28);
});
test('card letter spacing and row gap stay with typography and are bounded on import',()=>{
  const ctx=beginLook(normalize({alerts:true,alertStyles:{gift:{letterSpacing:2.5,rowGap:9},sc:{rowGap:80,letterSpacing:-19}}}),'alerts');
  assert.equal(ctx.v.alertStyles.sc.rowGap,12);assert.equal(ctx.v.alertStyles.sc.letterSpacing,-4);
  duplicateCards(ctx,'effects');
  assert.equal(ctx.v.alertStyles.sc.rowGap,12);
  duplicateCards(ctx,'words');
  assert.equal(snapshot(ctx).alertStyles.sc.letterSpacing,2.5);
  assert.equal(snapshot(ctx).alertStyles.sc.rowGap,9);
});

test('song title and text exchange formatting without exchanging content or playback options',()=>{
  let c=add(add(base,'text',{text:'字幕',fontSize:69,align:'left',letterSpacing:3,stroke:4}),'songtitle',{idleText:'等待',hidePaused:true});
  c=applySettings(c,pasteStyle(c,['songtitle-1'],copyStyle(c,'text-1')).patch);
  const title=c.layers['songtitle-1'];
  assert.equal(title.fontSize,69);assert.equal(title.align,'left');assert.equal(title.stroke,4);
  assert.equal(title.idleText,'等待');assert.equal(title.hidePaused,true);assert.ok(!('text' in title));
  c=applySettings(c,appearancePatch(c,['songtitle-1'],{color:'#3491ba',blur:16,soften:1,alpha:18,radius:9}));
  assert.equal(c.layers['songtitle-1'].color,'#3491ba');assert.equal(c.widgetFX['songtitle-1'].blur,16);
  assert.equal(c.widgetStyles['songtitle-1'].radius,9);
  c=applySettings(c,pasteStyle(c,['text-1'],copyStyle(c,'songtitle-1')).patch);
  assert.equal(c.layers['text-1'].text,'字幕');assert.equal(c.layers['text-1'].color,'#3491ba');
  assert.ok(!('idleText' in c.layers['text-1']));
});
test('the secondary color picker displays inherited text and theme colors until overridden',()=>{
  const c=normalize({skin:'night',widgetStyles:{clock:{color:'#831443'},music:{color:'#aabbcc'}}});
  for(const [k,color] of Object.entries({liveBadge:'#ffffff',music:'#aabbcc',clock:'#831443',title:skins.night.accent2,chat:skins.night.accent2})){
    const html=typeInspector(c,k,k);
    assert.ok(html.includes('value="'+color+'" data-field="s.subColor"'),k);
  }
});
