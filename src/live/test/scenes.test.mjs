import test from 'node:test';
import assert from 'node:assert/strict';
import {beginLook,shadowValue} from '../public/stylemodel.mjs';
import {normalize,applySettings,layerStack,layerDepth,geometry,sceneSnapshot,instanceConfig,widgetRect,widgetBlur,createLayer,copyComponent,saveLook,useLook} from '../public/core.mjs';
import {addScene,openStudio,removeScene,renameScene,applyTemplate,switchScene,sceneTemplate,suggestName,customScenes,sceneForKey} from '../public/scenes.mjs';
import {parseSceneFile,mediaRefs,standaloneConfig} from '../public/files.mjs';
import {appearancePatch,supportsStyle} from '../public/appearance.mjs';
import {cleanProjection,projectionCSS,shadowSamples} from '../public/shadows.mjs';
import {messageStyle,trialEvent,LiveEffects} from '../public/stream.mjs';
import {speechText,voicePreferences} from '../public/speech.mjs';

test('fresh projects match three independent 1080p layouts, without media or active timers',()=>{
  const game=openStudio();
  assert.deepEqual(game.sceneBook.map(x=>[x.id,x.name]),[['game','游戏'],['sing','唱歌'],['chat','聊天']]);
  assert.equal(game.currentScene,'game');
  assert.ok(game.alerts&&game.lyrics);
  assert.equal(game.rolling,false);
  assert.ok(!game.layerOrder.includes('rolling'));
  const check=(c,id,expected)=>{
    const {x,y,w,h}=c.widgets[id];
    assert.deepEqual([x*1920,y*1080,w*1920,h*1080].map(Math.round),expected);
  };
  check(game,'lyrics',[1478,773,422,287]);
  check(game,'chat',[1478,20,422,472]);
  check(game,'music',[20,916,835,144]);
  check(game,'alerts',[877,936,583,144]);
  for(const id of ['music','gallery','chat','alerts','lyrics'])assert.equal(widgetBlur(game,id),21);
  for(const style of [...Object.values(game.alertStyles),game.lyricsStyle,...Object.values(game.widgetStyles)])assert.equal(style.radius,15);
  const singing=applySettings(game,switchScene(game,'sing'));
  assert.equal(singing.showGame,false);
  assert.equal(singing.avatar,'obs');
  assert.equal(singing.layers['ranking-1'].metric,'gift');
  assert.equal(singing.layers['ranking-1'].limit,7);
  assert.equal(singing.layers['ranking-1'].radius,15);
  assert.equal(widgetBlur(singing,'ranking-1'),20);
  assert.equal(singing.widgetStyles.clock.alpha,0);
  assert.equal(widgetBlur(singing,'clock'),0);
  check(singing,'avatar',[484,111,896,943]);
  check(singing,'cards',[20,105,427,435]);
  check(singing,'ranking-1',[22,571,425,459]);
  check(singing,'lyrics',[1411,343,498,641]);
  check(singing,'music',[1411,225,498,98]);
  const talking=applySettings(singing,switchScene(singing,'chat'));
  assert.deepEqual(talking.layers,{});
  assert.equal(talking.lyrics,false);
  check(talking,'music',[20,244,427,81]);
  check(talking,'cards',[20,341,427,505]);
  for(const c of [talking,singing]){
    assert.equal(c.scene,'game');
    assert.ok(c.cards&&!c.chat&&!c.showGame&&!c.gallery);
    assert.deepEqual([c.cardDuration,c.cardLimit,c.cardAnchor,c.cardStyle.radius],[10,6,'tl',15]);
    assert.equal(c.widgetStyles.clock.fontSize,55);
    for(const id of ['cards','music','lyrics'])assert.equal(widgetBlur(c,id),20);
  }
  for(const c of [game,singing,talking]){
    assert.deepEqual([...mediaRefs(c)],[]);
    assert.equal(c.timerStart,0);
    assert.equal(c.galleryEpoch,0);
  }
  assert.deepEqual(applySettings(talking,switchScene(talking,'game')),game);
  assert.deepEqual(applySettings(singing,switchScene(singing,'game')),game);
});
test('frosted preset layers share a projection, without changing lyric text shadows or previous layouts',()=>{
  for(const id of ['game','sing','chat']){
    const c=applySettings(openStudio(),applyTemplate(openStudio(),id));
    for(const key of new Set([...layerStack(c),...Object.keys(c.widgetFX)])){
      if(!widgetBlur(c,key))continue;
      for(const type of key==='alerts'?Object.keys(c.alertStyles):['gift']){
        assert.deepEqual(shadowValue(beginLook(c,key,type),'dropShadow'),shadowSamples.soft,id+' '+key+' '+type);
      }
    }
    if(c.cards)for(const s of Object.values(messageStyle(c).alertStyles)){
      assert.deepEqual(s.dropShadow,shadowSamples.soft);
    }
    assert.equal(c.lyricsStyle.shadow,id==='game'?12:1);
    assert.equal(c.widgetStyles.lyrics?.shadow,undefined);
    assert.equal(c.widgetFX.clock,undefined);
  }
  const custom=applySettings(openStudio(),{rolling:true,widgetFX:{music:{blur:9,dropShadow:shadowSamples.crisp}}});
  assert.ok(layerDepth(custom,'rolling')>layerDepth(custom,'game'));
  assert.deepEqual(openStudio(structuredClone(custom)),custom);
  const fresh=applySettings(custom,applyTemplate(custom,'game'));
  assert.equal(fresh.rolling,false);
  assert.ok(!layerStack(fresh).includes('rolling'));
  assert.ok(layerStack(applySettings(fresh,{rolling:true})).includes('rolling'));
  assert.deepEqual(custom.widgetFX.music.dropShadow,shadowSamples.crisp);
});
test('legacy books keep every custom scene, active settings and numeric bindings',()=>{
  const old=openStudio();
  old.sceneBook=old.sceneBook.filter(e=>e.id!=='chat');
  old.sceneBook[0].name='游戏直播';old.sceneBook[1].name='唱歌直播';
  old.widgetFX.chat.blur=9;
  old.sceneBook[1].config.widgetFX.music.blur=31;
  for(let i=1;i<=24;i++)old.sceneBook.push({id:'scene-'+i,name:'Saved '+i,config:sceneSnapshot({title:'Saved '+i})});
  const before=structuredClone(old);
  let c=openStudio(old);
  assert.deepEqual(old,before);
  assert.equal(customScenes(c).length,24);
  assert.equal(c.widgetFX.chat.blur,9);
  assert.equal(c.sceneBook[1].config.widgetFX.music.blur,31);
  assert.deepEqual(c.sceneBook[2].config,sceneTemplate('chat'));
  assert.deepEqual(Array.from('01239',k=>sceneForKey(c,k)),['chat','game','sing','scene-1','scene-7']);
  assert.equal(sceneForKey(openStudio(),'3'),undefined);
  assert.throws(()=>addScene(c,'Extra'));
  c=applySettings(c,switchScene(c,'scene-24'));
  assert.equal(c.title,'Saved 24');
  for(const id of ['chat','sing','game']){
    const next=applySettings(c,applyTemplate(c,id));
    assert.equal(next.currentScene,'scene-24');
    assert.equal(next.title,'Saved 24');
    assert.deepEqual(next.sceneBook,c.sceneBook);
    assert.deepEqual(next.widgets,sceneTemplate(id).widgets);
    assert.deepEqual(applySettings(next,applyTemplate(next,id)),next);
    c=next;
  }
  const legacyActive=structuredClone(c);
  legacyActive.sceneBook=legacyActive.sceneBook.filter(e=>e.id!=='chat');
  assert.deepEqual(openStudio(legacyActive),c);
});
test('upgrade only the legacy singing preset clock, even when the scene is inactive',()=>{
  const old=openStudio();
  delete old.sceneBookVersion;
  const sing=old.sceneBook.find(e=>e.id==='sing').config;
  sing.widgetStyles.clock={alpha:0};
  sing.widgetFX.clock={blur:19};
  const migrated=openStudio(old);
  const current=applySettings(migrated,switchScene(migrated,'sing'));
  assert.equal(widgetBlur(current,'clock'),0);
  assert.equal(sing.widgetFX.clock.blur,19);
  const active={...current,widgetFX:sing.widgetFX};
  delete active.sceneBookVersion;
  assert.equal(widgetBlur(openStudio(active),'clock'),0);
  // Changing a preset intentionally to 19 px in the new version survives a restart.
  const edited=applySettings(current,{widgetFX:sing.widgetFX});
  assert.equal(widgetBlur(openStudio(edited),'clock'),19);
  assert.equal(widgetBlur(openStudio({...active,widgetFX:{clock:{blur:16}}}),'clock'),16);
  assert.equal(widgetBlur(openStudio({...active,widgetStyles:{clock:{alpha:42}}}),'clock'),19);
  assert.equal(widgetBlur(openStudio({...active,widgets:{clock:{...active.widgets.clock,x:.3}}}),'clock'),19);
  const custom=applySettings(edited,addScene(edited,'My own scene'));
  delete custom.sceneBookVersion;
  assert.equal(widgetBlur(openStudio(custom),'clock'),19);
});
test('saved projects keep an older on-air layout, settings and media across round trips',()=>{
  const old=normalize({scene:'away',awayTitle:'Old',streamer:'Host',height:1440,blocked:'private'});
  let state=openStudio(old);
  assert.equal(state.currentScene,'scene-1');
  for(const id of ['game','sing','scene-1'])state=applySettings(state,switchScene(state,id));
  assert.equal(state.awayTitle,'Old');
  assert.equal(state.scene,'away');
  assert.equal(state.height,1440);
  assert.equal(state.blocked,'private');
  assert.ok(!JSON.stringify(state.sceneBook).includes('private'));
  assert.deepEqual(openStudio(JSON.parse(JSON.stringify(state))),state);
});
test('custom scenes are independent, rename safely, and can be removed with fallback to Gaming',()=>{
  let c=openStudio();
  c=applySettings(c,{language:'en',blocked:'private',title:'Original'});
  c=applySettings(c,addScene(c,'Studio'));
  assert.equal(c.currentScene,'scene-1');
  c=applySettings(c,{title:'Independent',clockIcon:false,albumStyle:'vinyl',albumPeriod:19});
  c=applySettings(c,renameScene(c,'scene-1','Duet'));
  assert.equal(suggestName(c,'Duet'),'Duet 2');
  assert.throws(()=>addScene(c,'DUET'));
  assert.throws(()=>renameScene(c,'game','Fake'));
  assert.throws(()=>removeScene(c,'sing'));
  c=applySettings(c,switchScene(c,'game'));
  assert.equal(c.title,'Original');
  assert.equal(c.clockIcon,true);
  c=applySettings(c,switchScene(c,'scene-1'));
  assert.deepEqual([c.title,c.albumStyle,c.albumPeriod,c.clockIcon],['Independent','vinyl',19,false]);
  const next=applySettings(c,applyTemplate(c,'sing'));
  assert.equal(next.currentScene,c.currentScene);
  assert.equal(next.title,c.title);
  assert.equal(next.language,'en');
  c=applySettings(c,removeScene(c,'scene-1'));
  assert.equal(c.title,'Original');
  assert.equal(c.currentScene,'game');
  assert.equal(c.blocked,'private');
  assert.equal(c.sceneBook.length,3);
});
test('scene import reads data only, drops nested projects, moderation settings and studio assets',()=>{
  const base=openStudio();
  const config={...base,blocked:'private',language:'en',imageSlots:{logo:'a'.repeat(32)+'.png',wallpaper:'b'.repeat(32)+'.png'}};
  const packed={app:'PuguaScene',version:1,name:'Study',config,media:{}};
  for(const result of [
    parseSceneFile(JSON.stringify(packed)),
    parseSceneFile(JSON.stringify({...packed,app:'HoshiLive'})),
    parseSceneFile('<!DOCTYPE html><script>throw Error("must not run"); globalThis.__hoshiFiles={};\nconst exportedScene={};exportedScene.set(normalize('+JSON.stringify(config)+'),false);</script>')
  ]){
    assert.deepEqual(result.config,sceneSnapshot(config));
    for(const k of ['blocked','sceneBook','language','currentScene','groupPresets','appearancePresets'])assert.ok(!(k in result.config));
    assert.deepEqual(result.config.imageSlots,{});
    assert.deepEqual(result.media,{});
  }
  for(const raw of ['{}','<script>alert(1)</script>',JSON.stringify({...packed,version:0}),JSON.stringify({...packed,config:{}})])assert.throws(()=>parseSceneFile(raw));
});
test('full project media includes inactive scenes, standalone output keeps only active assets',()=>{
  const asset='a'.repeat(32)+'.png';
  let c=openStudio();
  c=applySettings(c,addScene(c,'Other'));
  c=applySettings(c,{imageSlots:{frame:asset}});
  c=applySettings(c,switchScene(c,'game'));
  assert.ok([...mediaRefs(c)].includes(asset));
  assert.ok(!JSON.stringify(standaloneConfig(c)).includes(asset));
});
test('sample alerts are editor-only, quiet, and suppressed by live alerts',()=>{
  const effects=new LiveEffects(false),events=[];
  effects.c={...openStudio(),language:'en'};
  effects.cards={children:[]};effects.maxCards=2;
  effects.alert=(item,manual,sample)=>events.push({item,manual,sample});
  effects.sampleAlert(false);
  assert.equal(events.length,0);
  effects.sampleAlert(true);
  assert.equal(events.length,2);
  assert.ok(events.every(e=>!e.manual&&e.sample));
  assert.equal(events[0].item.gift,'Flower');
  effects.nextTrial=0;
  effects.cards.children=[{hasAttribute:()=>false}];
  effects.sampleAlert(true);
  assert.equal(events.length,2);
});
test('chat cards can share alert looks or retain their own without sharing settings',()=>{
  const c=normalize({...sceneTemplate('game'),cards:true,cardInteractions:'alerts',cardStyle:{fill:'#123abc'},
    alertStyles:{gift:{fill:'#ff4433'}},widgetFX:{cards:{blur:33},alerts:{blur:22}}});
  const linked=messageStyle(c);
  assert.equal(linked.alertStyles.message.fill,'#123abc');
  assert.equal(linked.alertStyles.gift.fill,'#ff4433');
  assert.equal(linked.cardEffects.gift.blur,22);
  const same=messageStyle({...c,cardInteractions:'same'});
  assert.equal(same.alertStyles.gift.fill,same.alertStyles.message.fill);
  assert.equal(same.cardEffects.gift.blur,33);
  assert.equal(trialEvent('message').type,'message');
});
test('layer and type shadows clamp values, keep light direction and scale with output',()=>{
  assert.deepEqual(cleanProjection({color:'invalid',distance:-8,opacity:130,size:200,angle:720,spread:-10}),
    {color:shadowSamples.soft.color,distance:0,opacity:100,size:100,angle:360,spread:0});
  assert.equal(projectionCSS(shadowSamples.off),'none');
  const shadow={...shadowSamples.soft,angle:90,opacity:100,size:20,distance:5,spread:25};
  assert.equal(projectionCSS(shadow,2),'0px 10px 30px 10px #0c254cff');
  assert.equal(projectionCSS(shadow,1,true).split(',').length,9);
  assert.match(projectionCSS({...shadow,angle:0,spread:0},1,true),/^-5px 0px 20px /);
});
test('bulk edits only change checked properties, honor layer types, and survive looks and copies',()=>{
  let c=applySettings(openStudio(),{rolling:true});
  const copy=copyComponent(c,'chat',widgetRect(c,'chat',geometry(c)));
  c=applySettings(c,copy.patch);
  const added=createLayer(c,'text',{text:'Hi'});
  c=applySettings(c,added.patch);
  const before=structuredClone(c);
  const settings={typeShadow:shadowSamples.halo,dropShadow:shadowSamples.soft,color:'#aa3344',radius:14,blur:16};
  c=applySettings(c,appearancePatch(c,[copy.id,'lyrics','alerts','rolling',added.id],settings));
  assert.deepEqual(c.widgetStyles.chat,before.widgetStyles.chat);
  assert.equal(c.lyricsStyle.fontSize,before.lyricsStyle.fontSize);
  assert.equal(c.lyricsStyle.activeColor,'#aa3344');
  assert.equal(c.layers[added.id].text,'Hi');
  assert.equal(c.layers[added.id].color,'#aa3344');
  assert.equal(c.alertStyles.gift.textInk,'#aa3344');
  assert.deepEqual(c.widgetFX[copy.id].dropShadow,shadowSamples.soft);
  assert.equal(c.widgetFX.rolling.dropShadow,undefined);
  assert.equal(supportsStyle('image','typeShadow'),false);
  assert.equal(supportsStyle('game','dropShadow'),true);
  c=applySettings(c,saveLook(c,copy.id,'Glow'));
  c=applySettings(c,useLook(c,'chat',0));
  assert.deepEqual(c.widgetFX.chat.typeShadow,shadowSamples.halo);
  const reset=applySettings(c,appearancePatch(c,[copy.id],{dropShadow:null}));
  assert.equal(reset.widgetFX[copy.id].dropShadow,undefined);
  assert.deepEqual(instanceConfig(reset,copy.id).widgetFX.chat.typeShadow,shadowSamples.halo);
  assert.deepEqual(reset.widgetFX.chat.dropShadow,shadowSamples.soft);
});
test('English and original speech variables work without altering message text',()=>{
  const row={type:'chat',text:'你好',user:'A'};
  const prefs=voicePreferences({templates:{chat:'{name} reads {message}'}});
  assert.equal(speechText(row,prefs),'A reads 你好');
  assert.equal(speechText(row,voicePreferences({templates:{chat:'{昵称}：{弹幕内容}'}})),'A：你好');
});
