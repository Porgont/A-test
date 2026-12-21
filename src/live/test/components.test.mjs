import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalize,applySettings,geometry,widgetTypes,layerTypes,layerStack,layerKind,widgetOn,isLocked,isHidden,
  createLayer,copyComponent,instanceConfig,instancePatch,layerFlagPatch,widgetRect,widgetValue,
  outputParts,outputLink,includesOutput,liveRect,intersection,alignedRect,arrangePatch,saveLook,useLook,scenes,maxLayers
} from '../public/core.mjs';
import {layerRows} from '../public/layers.mjs';
import {aperturePath} from '../public/stage.mjs';
import {mediaRefs,standaloneConfig} from '../public/files.mjs';
import {MessageReader,speechText,voicePreferences} from '../public/speech.mjs';

const png='0123456789abcdef0123456789abcdef.png';
const webp='ef0123456789abcdef0123456789abcd.webp';
const add=(c,kind,opts)=>applySettings(c,createLayer(c,kind,opts).patch);
const copy=(c,id)=>applySettings(c,copyComponent(c,id).patch);
const flag=(c,id,key,value=true)=>applySettings(c,layerFlagPatch(c,id,key,value));
const on=()=>normalize({cards:true,rolling:true,lyrics:true});

test('the library keeps all types available but only one transparent canvas',()=>{
  let c=on();
  const media={image:png,gif:png.replace('.png','.gif'),video:png.replace('.png','.webm')};
  for(const kind of Object.keys(layerTypes))c=add(c,kind,media[kind]?{file:media[kind]}:{});
  const available=c=>Array.from(layerRows(c).matchAll(/data-act="addLayer"[^>]*data-item="([^"]+)"/g),m=>m[1]);
  const expected=[...Object.keys(widgetTypes),...Object.keys(layerTypes)].sort();
  assert.deepEqual(available(c).sort(),expected);
  for(const source of layerStack(c)){
    const kind=layerKind(c,source);
    if(kind==='game'){
      assert.throws(()=>copy(c,source),/透明画布/);
      assert.match(layerRows(c),/data-act="copyWidget" data-item="game"[^>]*disabled/);
      continue;
    }
    c=copy(c,source);
    const id=kind+'-2';
    assert.equal(layerStack(c)[0],id);
    assert.equal(layerKind(c,id),kind);
    assert.ok(widgetRect(c,id).w>0&&widgetRect(c,id).h>0);
    assert.ok(widgetOn(c,source));
    // Verify copies of copies independently so the larger library still fits the scene cap.
    const third=copy(c,id);
    assert.equal(layerStack(third)[0],kind+'-3');
    assert.deepEqual(normalize(JSON.parse(JSON.stringify(third))),third);
  }
  assert.deepEqual(available(c).sort(),expected);
  assert.deepEqual(normalize(JSON.parse(JSON.stringify(c))),c);
});

test('copies share content sources but keep their own mutable settings and flags',()=>{
  let c=normalize({cards:true,widgetStyles:{cards:{fill:'#112233'}},widgetFX:{cards:{blur:0}}});
  c=flag(flag(c,'cards','locked'),'cards','hidden');
  c=copy(c,'cards');
  assert.ok(isHidden(c,'cards')&&isLocked(c,'cards'));
  assert.ok(!isHidden(c,'cards-2')&&!isLocked(c,'cards-2'));
  assert.deepEqual(c.widgetStyles['cards-2'],{fill:'#112233'});
  assert.deepEqual(c.widgetFX['cards-2'],{blur:0});
  const original=structuredClone(c.cardOptions);
  const view=instanceConfig(c,'cards-2');
  const gift={...view.cardOptions.gift,on:!view.cardOptions.gift.on};
  c=applySettings(c,instancePatch(c,'cards-2',{cardOptions:{gift},blocked:'x',title:'x'}));
  assert.deepEqual(c.cardOptions,original);
  assert.deepEqual(instanceConfig(c,'cards-2').cardOptions.gift,gift);
  assert.equal('blocked' in c.layers['cards-2'].options,false);
  assert.equal('title' in c.layers['cards-2'].options,false);
  c=applySettings(c,{cards:false});
  assert.ok(!widgetOn(c,'cards')&&widgetOn(c,'cards-2'));
});

test('scene changes restore each layer, its flags, order and position without overwriting existing layouts',()=>{
  const old={scene:'game',widgets:{chat:{x:.18,y:.23,w:.25,h:.45,z:6}},layerOrder:['chat','clock']};
  let c=normalize(old);
  assert.deepEqual(c.widgets,old.widgets);
  assert.deepEqual(c.layerOrder,old.layerOrder);
  c=flag(flag(copy(c,'chat'),'chat-2','hidden'),'chat','locked');
  const before=structuredClone(c);
  for(const layout of ['right','left','solo']){
    const restored=normalize({...before,layout});
    assert.equal(restored.layout,layout);
    assert.deepEqual(restored.widgets,c.widgets);
    assert.deepEqual(restored.layerState,c.layerState);
    assert.deepEqual(layerStack(restored,true),layerStack(c,true));
    assert.deepEqual(layerStack(restored),layerStack(c));
  }
  c=applySettings(c,{scene:'away'});
  assert.equal(c.layers['chat-2'],undefined);
  assert.ok(!isLocked(c,'chat'));
  c=applySettings(c,{scene:'game'});
  for(const k of ['layers','layerState','widgets','layerOrder'])assert.deepEqual(c[k],before[k]);
});

test('style presets cross scenes without copying names, files, placement, timers, hidden state or locks',()=>{
  let c=add(on(),'text',{text:'第一行',color:'#aa3399',fontSize:68});
  c=flag(c,'text-1','locked');
  c=applySettings(c,saveLook(c,'text-1','片头'));
  assert.throws(()=>saveLook(c,'text-1',' 片头 '));
  assert.throws(()=>saveLook(c,'text-1',' '));
  assert.throws(()=>useLook(c,'chat',0));
  c=applySettings(c,{scene:'end'});
  c=add(c,'text',{text:'明天见'});
  const pos=widgetRect(c,'text-1');
  c=applySettings(c,useLook(c,'text-1',0));
  assert.deepEqual(widgetRect(c,'text-1'),pos);
  assert.equal(c.layers['text-1'].text,'明天见');
  assert.equal(c.layers['text-1'].color,'#aa3399');
  assert.ok(!isLocked(c,'text-1'));
  c=add(c,'image',{file:png,opacity:33,aspect:2});
  c=applySettings(c,saveLook(c,'image-1','半透'));
  c=add(c,'image',{file:webp,aspect:3,lock:false});
  c=applySettings(c,useLook(c,'image-2',1));
  assert.deepEqual(c.layers['image-2'],{kind:'image',file:webp,aspect:3,lock:false,opacity:33});
  c=add(c,'countdown',{duration:25,fontSize:90,deadline:100000});
  c=applySettings(c,saveLook(c,'countdown-1','大字'));
  c=add(c,'countdown',{duration:30,deadline:50000});
  c=applySettings(c,useLook(c,'countdown-2',2));
  assert.equal(c.layers['countdown-2'].deadline,50000);
  assert.equal(c.layers['countdown-2'].duration,30);
  assert.equal(c.layers['countdown-2'].fontSize,90);
  assert.doesNotMatch(JSON.stringify(c.appearancePresets),/第一行|\.png|deadline|duration|locked|hidden/);
});

test('untrusted backups cannot invent layer types or inject foreign preset values',()=>{
  const c=normalize({layers:{
    ['__proto__']:{kind:'text'},'clock-2':{kind:'chat',options:{layers:{},timerHeld:40,chatSize:40}},
    'rolling-3':{options:{safeX:80,safeW:40}},'image-5':{file:'not-a-media-id'},'unknown-1':{}
  },appearancePresets:[
    {kind:'unknown',name:'x'},{kind:'__proto__',name:'x'},
    {kind:'image',name:'样式',values:{file:png,opacity:-99},fx:{blur:1000},style:{fill:'bad'}}
  ],layerState:{'clock-2':{hidden:true,locked:'on'},'image-5':{hidden:true}}});
  assert.deepEqual(Object.keys(c.layers).sort(),['clock-2','rolling-3']);
  assert.equal(layerKind(c,'clock-2'),'clock');
  assert.equal('chatSize' in c.layers['clock-2'].options,false);
  assert.equal(c.layers['rolling-3'].options.safeW,20);
  assert.deepEqual(c.layerState,{'clock-2':{hidden:true}});
  assert.deepEqual(c.appearancePresets,[{kind:'image',name:'样式',values:{opacity:0},fx:{blur:80},style:{}}]);
  const full=normalize({layers:Object.fromEntries(Array.from({length:60},(_,i)=>['text-'+(i+1),{}]))});
  assert.equal(Object.keys(full.layers).length,maxLayers);
  assert.throws(()=>createLayer(full,'text'));
});

test('backups find unique media in hidden and inactive copies of galleries and images',()=>{
  let c=add(on(),'image',{file:png});
  c=add(c,'gallery',{options:{galleryItems:[webp,png]}});
  c=flag(c,'image-1','hidden');
  c=applySettings(c,{scene:'end'});
  assert.deepEqual(mediaRefs(c).sort(),[png,webp].sort());
});

test('standalone HTML keeps art used by a copy but omits hidden layers, unused frames and presets',()=>{
  const unused='b'.repeat(32)+'.png',hidden='a'.repeat(32)+'.png';
  let c=normalize({music:false,frameMode:'none',galleryItems:[hidden],imageSlots:{cover:png,frame:unused}});
  c=add(c,'music',{options:{album:true}});
  c=add(c,'gallery',{options:{galleryItems:[webp]}});
  c=add(c,'image',{file:hidden});
  c=flag(flag(c,'image-1','hidden'),'gallery','hidden');
  c=applySettings(c,saveLook(c,'gallery-2','照片'));
  const playback=standaloneConfig(c);
  assert.deepEqual(mediaRefs(playback).sort(),[png,webp].sort());
  assert.ok(!playback.layers['image-1']&&!playback.appearancePresets);
  assert.deepEqual(mediaRefs(c).sort(),[unused,hidden,png,webp].sort());
});

test('legacy backups with removed avatar component and group presets import safely',()=>{
  const legacy=normalize({
    avatar:'file',avatarFile:png,avatarLast:'obs',zoom:120,dx:10,dy:-5,mirrored:true,
    layerOrder:['avatar','chat','game'],
    layers:{'avatar-2':{kind:'avatar',options:{avatar:'obs',avatarFile:png}}},
    groupPresets:[{name:'旧组合',items:[
      {data:{kind:'avatar',options:{avatar:'obs'}},box:{x:.1,y:.1,w:.2,h:.2}},
      {data:{kind:'text',options:{text:'标题'}},box:{x:.2,y:.2,w:.3,h:.1}},
      {data:{kind:'clock',options:{}},box:{x:.3,y:.3,w:.2,h:.1}}
    ]}]
  });
  assert.equal('avatar' in legacy,false);
  assert.equal(legacy.layers['avatar-2'],undefined);
  assert.equal(legacy.layerOrder.includes('avatar'),false);
  assert.equal(legacy.groupPresets.length,1);
  assert.deepEqual(legacy.groupPresets[0].items.map(x=>x.data.kind),['text','clock']);
});

test('legacy backups with alerts, cards links, presets and parts URLs migrate safely',()=>{
  const plate='c'.repeat(32)+'.png';
  // 1) Alerts-only promotes to primary cards and preserves ?parts=alerts.
  const promoted=normalize({
    alerts:true,alertGap:14,alertLimit:4,alertAnchor:'tr',alertVolume:55,
    alertOptions:{gift:{on:false,seconds:8,motion:'pop',sound:'bell'}},
    alertStyles:{gift:{tint:'#ff3344',radius:20}},
    alertPlates:{mode:'image',order:'cycle',index:0,items:[{file:plate}]},
    widgets:{alerts:{x:.1,y:.2,w:.3,h:.4,z:25}},
    widgetFX:{alerts:{blur:18}},widgetStyles:{alerts:{fill:'#112233'}},
    layerOrder:['alerts','chat'],groups:[{id:'set-1',name:'互动组',items:['alerts','chat']}]
  });
  assert.equal(promoted.cards,true);
  assert.equal(promoted.cardOptions.message.on,false);
  assert.equal(promoted.cardOptions.gift.on,false);
  assert.equal(promoted.cardOptions.gift.seconds,8);
  assert.equal(promoted.cardOptions.gift.sound,'bell');
  assert.equal(promoted.cardStyles.gift.tint,'#ff3344');
  assert.equal(promoted.cardPlates.items[0].file,plate);
  assert.equal(promoted.cardGap,14);assert.equal(promoted.cardLimit,4);
  assert.equal(promoted.cardAnchor,'tr');assert.equal(promoted.cardVolume,55);
  assert.equal(promoted.widgetFX.cards.blur,18);
  assert.equal(promoted.widgetStyles.cards.fill,'#112233');
  assert.deepEqual(promoted.layerOrder,['cards','chat']);
  assert.deepEqual(promoted.groups[0].items,['cards','chat']);
  assert.equal(includesOutput(promoted,outputParts('alerts'),'cards'),true);

  // 2) Cards + alerts both active: cards bakes linked alertStyles, alerts becomes cards-2.
  const both=normalize({
    cards:true,alerts:true,cardInteractions:'alerts',cardSource:'alerts',
    cardDuration:0,cardGift:true,cardSc:false,cardStyle:{fill:'#123456',picture:'icon'},
    alertStyles:{gift:{fill:'#ff4433',radius:19}},
    alertOptions:{guard:{on:false}},
    layers:{'alerts-2':{kind:'alerts',options:{alertStyles:{sc:{tint:'#9900ff'}}}}},
    layerOrder:['cards','alerts','alerts-2'],
    appearancePresets:[{kind:'alerts',name:'旧提醒预设',values:{alertStyles:{gift:{tint:'#22aacc'}},alertGap:12}}],
    groupPresets:[{name:'旧卡片组',items:[
      {data:{kind:'cards',options:{cardInteractions:'alerts',cardStyle:{fill:'#010203'}}},cardSourceIndex:1,box:{x:.1,y:.1,w:.2,h:.2}},
      {data:{kind:'alerts',options:{alertStyles:{gift:{tint:'#aa5500'}}}},box:{x:.3,y:.1,w:.2,h:.2}}
    ]}]
  });
  assert.equal(both.cards,true);
  assert.equal(both.cardOptions.message.on,true);
  assert.equal(both.cardOptions.message.seconds,0);
  assert.equal(both.cardOptions.gift.on,true);
  assert.equal(both.cardOptions.sc.on,false);
  assert.equal(both.cardStyles.message.fill,'#123456');
  assert.equal(both.cardStyles.gift.fill,'#ff4433');
  assert.equal(both.cardStyles.gift.picture,'icon');
  assert.equal(both.layers['cards-2'].kind,'cards');
  assert.equal(both.layers['cards-2'].options.cardOptions.message.on,false);
  assert.equal(both.layers['cards-2'].options.cardOptions.guard.on,false);
  assert.equal(both.layers['cards-2'].options.fromAlerts,'alerts');
  assert.equal(both.layers['cards-3'].options.cardStyles.sc.tint,'#9900ff');
  assert.equal(both.layers['cards-3'].options.fromAlerts,'alerts-2');
  assert.equal(includesOutput(both,outputParts('alerts'),'cards-2'),true);
  assert.equal(both.appearancePresets[0].kind,'cards');
  assert.equal(both.appearancePresets[0].values.cardStyles.gift.tint,'#22aacc');
  assert.equal(both.appearancePresets[0].values.cardGap,12);
  assert.equal(both.groupPresets[0].items[0].data.options.cardStyles.gift.tint,'#aa5500');
  assert.equal(both.groupPresets[0].items[1].data.kind,'cards');
  assert.equal(both.groupPresets[0].items[1].data.options.cardOptions.message.on,false);
});

test('all six alignments preserve size and the unrelated coordinate',()=>{
  const source={x:12,y:23,w:100,h:50},ref={x:60,y:100,w:400,h:160};
  for(const [edge,x] of [['left',60],['center',210],['right',360]])assert.deepEqual(alignedRect(source,ref,edge),{...source,x});
  for(const [edge,y] of [['top',100],['middle',155],['bottom',210]])assert.deepEqual(alignedRect(source,ref,edge),{...source,y});
});

test('automatic lyrics and cards avoid each other across scenes, while manual positions are preserved',()=>{
  for(const scene of Object.keys(scenes))for(const canvas of ['16:9','9:16','1:1','4:3','3:4','21:9']){
    const c=normalize({scene,canvas,lyrics:true,cards:true,rolling:true}),g=geometry(c);
    assert.equal(intersection(liveRect(c,'cards',g),liveRect(c,'lyrics',g)),0,scene+' '+canvas);
  }
  const c=on(),g=geometry(c),box={x:55,y:505,w:550,h:330};
  const manual=applySettings(c,{widgets:{cards:widgetValue(box,g)}});
  assert.deepEqual(liveRect(manual,'cards',g),box);
  assert.equal(intersection(box,liveRect(manual,'lyrics',g)),0);
});

test('smart arrangement leaves hidden and locked layers in place',()=>{
  let c=copy(copy(on(),'chat'),'chat');
  const box={x:160,y:260,w:288,h:302},g=geometry(c);
  const boxes={chat:box,'chat-2':box,'chat-3':box};
  c=applySettings(c,{widgets:Object.fromEntries(Object.keys(boxes).map(id=>[id,widgetValue(box,g)]))});
  c=flag(flag(c,'chat-2','locked'),'chat-3','hidden');
  const arranged=applySettings(c,arrangePatch(c,boxes,g));
  assert.deepEqual(widgetRect(arranged,'chat-2'),box);
  assert.deepEqual(widgetRect(arranged,'chat-3'),box);
  assert.equal(intersection(widgetRect(arranged,'chat-2'),widgetRect(arranged,'chat')),0);
});

test('custom output selects only the requested numbered layers and keeps invalid requests blank',()=>{
  const ids=['chat-2','game','title-2','lyrics-3','countdown-1'];
  assert.deepEqual(outputParts('game-3,game,game-2'),['game']);
  const url=new URL(outputLink('https://example.invalid/source',ids));
  assert.deepEqual(outputParts(url.searchParams.get('parts')),ids);
  assert.deepEqual(outputParts('chat-2,chat-2,unknown,chat-0,chat-22x'),['chat-2']);
  assert.deepEqual(outputParts('invalid'),[]);
  assert.throws(()=>outputLink(url.href,['invalid']));
});

test('the transparent canvas opening rounds the same rectangle as the frame and clamps to half the short edge',()=>{
  const bounds={x:10,y:10,w:60,h:50},hole={x:12,y:14,w:50,h:30};
  const outer='M0 0h60v50h-60Z';
  assert.equal(aperturePath(bounds,null),outer);
  assert.equal(aperturePath(bounds,hole),outer+'M2 4h50v30h-50Z');
  assert.equal(aperturePath(bounds,hole,4),outer+'M6 4H48A4 4 0 0 1 52 8V30A4 4 0 0 1 48 34H6A4 4 0 0 1 2 30V8A4 4 0 0 1 6 4Z');
  assert.equal(aperturePath(bounds,hole,100),aperturePath(bounds,hole,15));
});

const chat=(id,text)=>({id,type:'chat',user:'蒲瓜',text});
function readerFixture(t,settings){
  const local={voiceURI:'local',localService:true,lang:'zh-CN'};
  const spoken=[],engine={
    getVoices:()=>[{voiceURI:'cloud',lang:'zh-CN',localService:false},local],
    speak:u=>spoken.push(u),pause(){},resume(){},cancel(){}
  };
  class Utterance{constructor(text){this.text=text}}
  const reader=new MessageReader(engine,Utterance,settings);
  t.after(()=>reader.stop());
  return {reader,spoken,engine};
}
test('speech is opt-in, local only, and ignores initial, replayed, historical and duplicate messages',t=>{
  const {reader,spoken,engine}=readerFixture(t,{voice:'cloud'});
  reader.receive([chat('a','开播前')]);
  assert.equal(spoken.length,0);
  assert.ok(reader.start());
  reader.receive([chat('b','初次连接')],true);
  reader.receive([chat('a','开播前'),chat('b','初次连接'),{...chat('c','旧弹幕'),history:true}]);
  assert.equal(spoken.length,0);
  reader.receive([chat('d','你好'),chat('e','你好'),chat('f','https://example.com/hello')]);
  assert.equal(spoken.length,1);
  assert.equal(spoken[0].voice.voiceURI,'local');
  assert.equal(spoken[0].text,'蒲瓜说，你好');
  assert.equal(reader.queue.length,0);
  reader.stop();
  engine.getVoices=()=>[{voiceURI:'cloud',localService:false}];
  assert.equal(reader.start(),false);
});

test('speech prioritizes paid messages, respects pause and ignores stale end callbacks',t=>{
  const {reader,spoken}=readerFixture(t,{capacity:2});
  reader.start();reader.receive([chat('a','一')]);
  reader.pause();reader.receive([chat('b','二'),{...chat('c','三'),type:'sc'},chat('d','四')]);
  assert.deepEqual(reader.queue.map(e=>e.row.id),['c','d']);
  reader.skip();assert.equal(spoken.length,1);
  reader.pause();assert.equal(reader.current.row.id,'c');
  spoken[0].onend();
  assert.equal(reader.current.row.id,'c');
  reader.filter('三');
  assert.equal(reader.current.row.id,'d');
  reader.clear();assert.ok(!reader.current&&!reader.queue.length);
  reader.pause();reader.receive([chat('e','测试')]);reader.queue[0].at-=60000;
  reader.pause();assert.ok(!reader.current);
  reader.receive([chat('f','恢复')]);spoken.at(-1).onerror({error:'not-allowed'});
  assert.ok(!reader.active&&reader.error);
});

test('speech templates omit names on request, filter keywords and links, and honor preferences',()=>{
  const prefs=voicePreferences({names:false,volume:500,templates:{gift:'收到了{数量}个{礼物}'}});
  assert.equal(prefs.volume,100);
  assert.equal(speechText(chat('a','你好'),prefs),'你好');
  assert.equal(speechText({...chat('b','已关注'),type:'follow'},prefs),'感谢关注');
  assert.equal(speechText({...chat('c','礼物'),type:'gift',gift:'小花花',count:6},prefs),'收到了6个小花花');
  assert.equal(speechText(chat('d','www.example.org'),prefs),'');
  assert.equal(speechText(chat('e','来看看'),prefs,'某人，蒲瓜'),'');
  assert.equal(speechText(chat('f','啊'.repeat(82)),prefs),'');
  assert.equal(speechText({...chat('g','进场'),type:'enter'},prefs),'');
});
