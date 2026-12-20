import test from 'node:test';
import assert from 'node:assert/strict';
import {normalize,geometry,applySettings,copyComponent,createLayer,layerStack,combineGroup,widgetRect,cleanPose,cleanGuides,
  instanceConfig,saveGroup,addGroup,saveLook,useLook,sceneSnapshot,rect,widgetBlur,widgetSurface,
  instancePatch,liveRect,placeNear,intersection,widgetValue} from '../public/core.mjs';
import {openStudio,switchScene,addScene} from '../public/scenes.mjs';
import {copyStyle,pasteStyle} from '../public/appearance.mjs';
import {anchorOf,pivotBox,rotatedBox,resizeTurned,transformPatch,wrapAngle,poseAt,copyAt} from '../public/precision.mjs';
import {tickStep,guidePixel} from '../public/rulers.mjs';
import {EditHistory} from '../public/timeline.mjs';
import {shortcutEntries,shortcutGroups} from '../public/shortcuts.mjs';
import {standaloneConfig} from '../public/files.mjs';
import {layerInspector} from '../public/layers.mjs';
import {beginLook,effectSections} from '../public/stylemodel.mjs';
import {layerFields} from '../public/layerstyle.mjs';
import {messageStyle} from '../public/stream.mjs';

const styledFace={gradient:true,end:'#df9265',angle:36,glow:'#1753fb',power:76,blur:21,blink:true};
const turn={turn:26.5,pivot:7},box=rect(640,390,320,120);
const add=(c,kind,params)=>applySettings(c,createLayer(c,kind,params).patch);
const move=(c,id,box,pose)=>applySettings(c,transformPatch(c,id,geometry(c),box,pose));
const close=(a,b,epsilon=.6)=>assert.ok(Math.abs(a-b)<=epsilon,a+' ≈ '+b);
test('older scenes opt out of clock effects, turns and guides by default',()=>{
  const c=openStudio({title:'Older scene',clock:true});
  assert.deepEqual(c.layoutGuides,[]);
  assert.deepEqual(poseAt(c,'clock'),{turn:0,pivot:4});
  assert.deepEqual([c.clockFace.gradient,c.clockFace.power,c.clockFace.blink],[false,0,false]);
  assert.match(layerInspector(c,'clock',0),/data-act="layerEffects"/);
  assert.equal(effectSections('clock').typeShadow,'文字投影');
  assert.match(layerFields(beginLook(c,'clock'),'typeShadow'),/data-field="angle"/);
});
test('moving, scaling or copying clocks never inherits blur or a panel from the theme',()=>{
  let c=normalize({blur:44,glass:90,clockFace:styledFace,clockMode:'elapsed'});
  assert.equal(widgetBlur(c,'clock'),0);
  c=move(c,'clock',rect(210,285,620,135),turn);
  c=applySettings(c,copyComponent(c,'clock').patch);
  c=add(c,'clock');
  for(const id of ['clock','clock-2','clock-3']){
    assert.equal(widgetBlur(c,id),0);
    assert.deepEqual(widgetSurface(c,id),{alpha:0,border:0,radius:0});
    assert.doesNotMatch(layerInspector(c,id,0),/data-effect="blur"/);
    assert.match(layerFields(beginLook(c,id),'blur'),/value="0" data-field="fx.blur"/);
    assert.equal(widgetBlur(standaloneConfig(c),id),0);
  }
  assert.equal(c.clockFace.blur,styledFace.blur);
  assert.equal(widgetBlur(move(c,'title',box,turn),'title'),44);
});
test('a clock can still opt into its own background and keep it through edits and export',()=>{
  let c=normalize({widgetFX:{clock:{blur:26}},widgetStyles:{clock:{alpha:65,fill:'#2468ab',radius:8}}});
  c=move(c,'clock',box,turn);
  c=applySettings(c,copyComponent(c,'clock').patch);
  c=applySettings(c,{widgetFX:{...c.widgetFX,clock:{blur:0}}});
  const out=standaloneConfig(c);
  assert.equal(widgetBlur(out,'clock'),0);
  assert.equal(widgetBlur(out,'clock-2'),26);
  assert.equal(widgetSurface(out,'clock-2').alpha,65);
  assert.equal(widgetSurface(out,'clock-2').fill,'#2468ab');
});
test('face inputs and pose properties are strictly bounded',()=>{
  const c=normalize({clockFace:{gradient:1,end:'url(bad)',angle:700,glow:'#abcd',power:200,blur:-8,blink:'yes',media:'no'},
    layerState:{clock:{turn:280,pivot:-1,extra:'x'},game:{turn:90,pivot:3},missing:{turn:30}}});
  assert.deepEqual(c.clockFace,{...normalize().clockFace,angle:360,power:100,blur:0});
  assert.deepEqual(c.layerState,{clock:{turn:180},game:{pivot:3}});
  assert.deepEqual(cleanPose({turn:NaN,pivot:4.3},'clock'),{});
});
test('the copy of a clock has an independent face and the same transform',()=>{
  let c=move(normalize({clockFace:styledFace}),'clock',box,turn);
  c=applySettings(c,copyComponent(c,'clock').patch);
  assert.deepEqual(c.layerState['clock-2'],turn);
  assert.deepEqual(instanceConfig(c,'clock-2').clockFace,styledFace);
  c=applySettings(c,{clockFace:{gradient:false}});
  assert.equal(c.clockFace.gradient,false);assert.equal(instanceConfig(c,'clock-2').clockFace.gradient,true);
});
test('clock style presets and clipboard do not overwrite an active timer',()=>{
  let c=normalize({clockFace:styledFace,clockMode:'elapsed',timerStart:789,clockIcon:false});
  c=add(c,'clock',{options:{clockMode:'elapsed',timerStart:171717,timerHeld:60}});
  const style=copyStyle(c,'clock');
  assert.ok(!JSON.stringify(style).includes('timerStart'));
  c=applySettings(c,pasteStyle(c,['clock-2'],style).patch);
  assert.equal(c.layers['clock-2'].options.timerStart,171717);
  assert.equal(c.layers['clock-2'].options.timerHeld,60);
  assert.equal(c.layers['clock-2'].options.clockIcon,false);
  c=applySettings(c,saveLook(c,'clock-2','A'));
  c=applySettings(c,{clockFace:{}});
  c=applySettings(c,useLook(c,'clock',0));
  assert.equal(c.timerStart,789);assert.deepEqual(c.clockFace,styledFace);
});
test('a multi-layer paste respects geometry, group membership, titles and layer flags',()=>{
  let c=move(normalize({title:'Custom',clockFace:styledFace,widgetStyles:{clock:{color:'#1199ab',fontSize:38,fill:'#070f38'}},
    widgetFX:{clock:{typeShadow:{angle:125}}},layerState:{title:{locked:true}}}),'clock',box,turn);
  c=applySettings(c,combineGroup(c,['music','clock'],'A'));
  const look=copyStyle(c,'clock');
  const result=pasteStyle(c,['title','music','missing'],look);
  const next=applySettings(c,result.patch);
  assert.equal(result.count,2);assert.deepEqual(next.widgets,c.widgets);
  assert.equal(next.widgetStyles.title.fontSize,38);assert.equal(next.widgetStyles.music.color,'#1199ab');
  assert.equal(next.widgetFX.title.typeShadow.angle,125);
  for(const name of ['groups','title','layerState'])assert.deepEqual(next[name],c[name]);
});
test('copying text to countdown preserves time and the source text is never copied',()=>{
  let c=add(normalize(),'text',{text:'Keep private',color:'#1155aa',fontSize:77,stroke:3});
  c=add(c,'countdown',{duration:45,deadline:48000});
  const look=copyStyle(c,'text-1');
  assert.ok(!JSON.stringify(look).includes('Keep private'));
  const next=applySettings(c,pasteStyle(c,['countdown-1'],look).patch);
  assert.equal(next.layers['countdown-1'].fontSize,77);
  assert.equal(next.layers['countdown-1'].deadline,c.layers['countdown-1'].deadline);
  assert.equal(next.layers['countdown-1'].duration,45);
  assert.throws(()=>pasteStyle(c,[],look));assert.throws(()=>pasteStyle(c,['title'],null));
});
test('free transform pins all nine anchors during combined rotation and scale',()=>{
  const c=normalize(),g=geometry(c);
  for(const pivot of [0,1,2,3,4,5,6,7,8]){
    const pose={turn:16.5,pivot},angle=-33;
    const from=anchorOf(box,pose);
    const changed=pivotBox(c,'title',g,box,pose,angle,1.3);
    const to=anchorOf(changed,{turn:angle,pivot});
    close(from.x,to.x);close(from.y,to.y);
    const result=move(c,'title',changed,{turn:angle,pivot});
    assert.deepEqual(poseAt(result,'title'),{turn:angle,pivot});
    assert.deepEqual(widgetRect(result,'title',g),changed);
  }
});
test('rotated handles operate in the local axes and use the opposite anchor',()=>{
  const c=normalize(),g=geometry(c);
  const next=resizeTurned(c,'title',g,box,90,'e',0,50);
  assert.equal(next.w,box.w+50);assert.equal(next.h,box.h);
  const before=anchorOf(box,{turn:90,pivot:3}),after=anchorOf(next,{turn:90,pivot:3});
  close(before.x,after.x);close(before.y,after.y);
  const visual=rotatedBox(next,90);
  close(visual.h,next.w);close(visual.w,next.h);
  assert.equal(wrapAngle(183.4),-176.6);assert.equal(wrapAngle(-350.5),9.5);
});
test('game stays unrotated and locked or hidden layers cannot be transformed',()=>{
  const c=normalize({layerState:{music:{locked:true},title:{hidden:true}}}),g=geometry(c);
  assert.throws(()=>transformPatch(c,'music',g,box,turn));assert.throws(()=>transformPatch(c,'title',g,box,turn));
  const game=move(c,'game',box,turn);
  assert.equal(game.layerState.game?.turn,undefined);assert.equal(game.layerState.game.pivot,7);
  const r=widgetRect(game,'game',g);close(r.w/r.h,16/9,.02);
});
test('drag copies keep the order, grouping and transforms of their sources',()=>{
  let c=move(openStudio(),'music',box,turn);
  c=applySettings(c,combineGroup(c,['music','clock'],'Songs'));
  const existing=structuredClone(c),g=geometry(c);
  const moved={music:rect(320,200,480,120),clock:rect(430,410,280,50)};
  const {ids,patch}=copyAt(c,moved,g);
  const result=applySettings(c,patch);
  assert.deepEqual(c,existing);assert.equal(ids.length,2);
  assert.deepEqual(layerStack(result).slice(2),layerStack(c));
  assert.equal(result.groups.length,2);assert.deepEqual(result.groups[1].items,ids);
  assert.deepEqual(result.layerState['music-2'],turn);
  for(const id of ids)assert.deepEqual(widgetRect(result,id,g),moved[id.split('-')[0]]);
  assert.throws(()=>copyAt(c,{},g));
});
test('new rolling layers can be placed separately and return to their own automatic height',()=>{
  for(const canvas of ['16:9','9:16','16:10','1:1','21:9']){
    let c=add(normalize({rolling:true,canvas}),'rolling');
    const g=geometry(c),id='rolling-2',original=liveRect(c,'rolling',g);
    const placed=placeNear(c,id,g,widgetRect(c,id,g),[original]);
    assert.equal(intersection(placed,original),0);
    c=applySettings(c,{widgets:{[id]:widgetValue(placed,g)}});
    c=applySettings(c,instancePatch(c,id,{rollArea:10}));
    assert.deepEqual(widgetRect(c,id,g),placed);
    c=applySettings(c,{widgets:{}});
    const short=widgetRect(c,id,g);
    assert.deepEqual(short,liveRect(instanceConfig(c,id),'rolling',g));
    c=applySettings(c,instancePatch(c,id,{rollArea:80}));
    assert.ok(widgetRect(c,id,g).h>short.h);
    assert.deepEqual(liveRect(c,'rolling',g),original);
    c=applySettings(c,{widgets:{rolling:widgetValue(placed,g)},showGame:false});
    assert.deepEqual(widgetRect(c,id,geometry(c)),liveRect(instanceConfig(c,id),'rolling',geometry(c)));
    assert.deepEqual(liveRect(c,'rolling',geometry(c)),placed);
  }
});
test('copying cards rebinds the alert source only when both layers are copied',()=>{
  const c=normalize({cards:true,alerts:true,cardSource:'alerts-2',layers:{
    'alerts-2':{options:{alertStyles:{gift:{tint:'#f478ed'}}}},'cards-2':{options:{cardSource:'alerts'}}
  },layerOrder:['alerts','cards','cards-2','alerts-2']});
  const {ids,patch}=copyAt(c,{alerts:box,cards:box,'alerts-2':box,'cards-2':box},geometry(c));
  const copied=applySettings(c,patch);
  assert.equal(instanceConfig(copied,ids[1]).cardSource,ids[3]);
  assert.equal(instanceConfig(copied,ids[2]).cardSource,ids[0]);
  assert.equal(copied.cardSource,'alerts-2');
  assert.equal(copied.layers['cards-2'].options.cardSource,'alerts');
  const only=copyAt(c,{cards:box},geometry(c));
  assert.equal(instanceConfig(applySettings(c,only.patch),only.ids[0]).cardSource,'alerts-2');
});
test('group presets recreate card-to-alert links after renumbering, saving and reloading',()=>{
  const c=normalize({cards:true,cardSource:'alerts-2',layers:{'alerts-2':{options:{alertStyles:{gift:{tint:'#f478ed'}}}}}});
  const saved=normalize(JSON.parse(JSON.stringify({...c,...saveGroup(c,['cards','alerts-2'],'Cards',{})})));
  const {ids,patch}=addGroup(saved,0,100);
  const next=applySettings(saved,patch);
  const cards=ids.find(id=>id.startsWith('cards-')),alerts=ids.find(id=>id.startsWith('alerts-'));
  assert.equal(instanceConfig(next,cards).cardSource,alerts);
  next.layers['alerts-2'].options.alertStyles.gift.tint='#237ede';
  assert.equal(messageStyle(instanceConfig(next,cards)).alertStyles.gift.tint,'#f478ed');
  const again=applySettings(next,addGroup(next,0,200).patch);
  assert.equal(again.layers['cards-3'].options.cardSource,'alerts-4');
  assert.equal(again.layers[cards].options.cardSource,alerts);
  const invalid=structuredClone(saved.groupPresets);
  const index=invalid[0].items.findIndex(item=>item.data.kind==='cards');
  invalid[0].items[index].cardSourceIndex=index;
  assert.equal(normalize({groupPresets:invalid}).groupPresets[0].items[index].cardSourceIndex,undefined);
});
test('removed alert references fall back before a different layer can reuse the number',()=>{
  const c=normalize({cards:true,cardSource:'alerts-2',layers:{
    'cards-2':{options:{cardSource:'alerts-2'}},'alerts-2':{}
  }});
  assert.equal(instanceConfig(c,'cards-2').cardSource,'alerts-2');
  const removed=applySettings(c,{layers:{'cards-2':c.layers['cards-2']}});
  const recreated=add(removed,'alerts');
  assert.ok(recreated.layers['alerts-2']);
  for(const view of [removed,recreated]){
    assert.equal(view.cardSource,'alerts');
    assert.equal(instanceConfig(view,'cards-2').cardSource,'alerts');
  }
});
test('restoring a group cannot capture an absent external source by reusing its number',()=>{
  const c=normalize({alerts:true,cards:true,cardSource:'alerts-2',layers:{'alerts-2':{}}});
  const saved=saveGroup(c,['alerts','cards'],'External',{});
  const linked=applySettings(c,saved);
  assert.equal(addGroup(linked,0,0).patch.layers['cards-2'].options.cardSource,'alerts-2');
  const fresh=normalize(saved),added=addGroup(fresh,0,0);
  assert.ok(added.patch.layers['alerts-2']);
  assert.equal(added.patch.layers['cards-2'].options.cardSource,'alerts');
});
test('a group preset reproduces rotation and clock effects but resets its timer',()=>{
  let c=move(normalize({clockFace:styledFace,timerStart:999}),'clock',box,turn);
  c=applySettings(c,saveGroup(c,['clock','music'],'Demo',{clock:box,music:rect(10,920,650,120)}));
  const next=applySettings(c,addGroup(c,0,100).patch);
  assert.deepEqual(next.layerState['clock-2'],turn);
  assert.deepEqual(instanceConfig(next,'clock-2').clockFace,styledFace);
  assert.equal(instanceConfig(next,'clock-2').timerStart,0);
});
test('guide validation, resolution scaling, bounds and ruler spacing',()=>{
  const guides=cleanGuides([{axis:'x',position:.125},{axis:'x',position:.125},{axis:'z',position:1},{axis:'y',position:1.4},
    {axis:'x',position:Infinity},{}]);
  assert.equal(guides.length,2);
  assert.equal(guidePixel(guides[0],{w:1920}),240);assert.equal(guidePixel(guides[0],{w:3840}),480);
  assert.equal(guidePixel(guides[1],{h:720}),720);
  assert.equal(cleanGuides(Array.from({length:80},(_,i)=>({axis:'x',position:i/80}))).length,64);
  for(const scale of [.02,.11,.3,.45,1,2,4])assert.ok(tickStep(scale)*scale>=58);
});
test('scene switching retains guides and effects, output excludes editor-only settings',()=>{
  let c=move(applySettings(openStudio(),{clockFace:styledFace,layoutGuides:[{axis:'x',position:.5}]}),'clock',box,turn);
  const source=sceneSnapshot(c);
  c=applySettings(c,addScene(c,'Song'));
  assert.deepEqual(c.layoutGuides,source.layoutGuides);
  c=applySettings(c,switchScene(c,'sing'));
  assert.deepEqual(c.layoutGuides,[]);
  c=applySettings(c,switchScene(c,'game'));
  assert.deepEqual(sceneSnapshot(c),source);
  const output=standaloneConfig(c);
  assert.equal(output.layoutGuides,undefined);assert.equal(output.sceneBookVersion,undefined);
  assert.deepEqual(output.layerState.clock,turn);
  assert.deepEqual(output.clockFace,styledFace);
});
test('history merges related continuous changes and restores directly across scenes',()=>{
  const history=new EditHistory();
  let c=openStudio();history.reset(c,0);
  const apply=(patch,merge,time)=>{
    const next=applySettings(c,patch);
    history.push(c,next,Object.keys(patch),{merge},time);c=next;
  };
  apply({blur:11},'blur',1000);apply({blur:12},'blur',1500);apply({blur:22},'blur',3000);
  apply(switchScene(c,'sing'),'',3500);assert.equal(history.at,3);
  c=history.jump(1,{...c,language:'en'});assert.equal(c.blur,12);
  assert.equal(c.language,'en');assert.equal(c.currentScene,'game');
  c=history.jump(3,c);assert.equal(c.currentScene,'sing');
  c=history.jump(1,c);apply({blur:33},'blur',3700);
  assert.equal(history.canRedo,false);assert.equal(history.at,2);
  assert.equal(history.jump(-2,c),undefined);
});
test('history bounds memory and does not create a branch on a jump',()=>{
  const history=new EditHistory(),c=openStudio();
  for(let i=1;i<=85;i++)history.push({...c,blur:i-1},{...c,blur:i},['blur'],{label:'Blur'},i);
  assert.equal(history.items.length,61);assert.equal(history.at,60);
  assert.equal(history.jump(0,{...c,blur:85}).blur,25);assert.equal(history.canUndo,false);
  assert.equal(history.canRedo,true);assert.equal(history.jump(60,c).blur,85);
});
test('shortcut filter matches bilingual actions, combinations and keyboard aliases',()=>{
  const count=(s,cat)=>shortcutEntries(s,cat).reduce((n,g)=>n+g[3].length,0);
  assert.equal(count(''),27);assert.equal(shortcutGroups.length,5);
  assert.equal(count('ctrl + alt + c'),1);assert.equal(count('⌘⌥v'),1);
  assert.equal(count('时钟'),1);assert.equal(count('Clock'),1);
  assert.equal(count('旋转','guide'),0);assert.equal(count('Ctrl+D'),1);
  assert.equal(count('<script>'),0);
});
