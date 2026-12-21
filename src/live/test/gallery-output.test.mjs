import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  normalize,geometry,applySettings,copyComponent,createLayer,instancePatch,instanceConfig,
  isHidden,layerFlagPatch,layerStack,outputLink,outputParts,slideIndex,addGroup,saveGroup,saveLook,useLook
} from '../public/core.mjs';
import {stageColor} from '../public/core.mjs';
import {authorBadges,messageStyle} from '../public/stream.mjs';
import {connectPane,designPane,mediaPane,tabs} from '../public/ui.mjs';
import {layerInspector} from '../public/layers.mjs';
import {Stage} from '../public/stage.mjs';
import {copyAt} from '../public/precision.mjs';
import {EditHistory} from '../public/timeline.mjs';
import {parseSceneFile,standaloneConfig,mediaRefs} from '../public/files.mjs';

test('the layout tab shows only three scene templates, even for layouts saved in older releases',()=>{
  for(const layout of ['right','left','solo']){
    const c=normalize({layout}),html=designPane(c,'layout');
    assert.deepEqual([...html.matchAll(/data-act="applyTemplate" data-tab="([^"]+)"/g)].map(m=>m[1]),['game','sing','chat']);
    assert.equal(html.match(/class="layout-thumb"/g).length,3);
    assert.doesNotMatch(html,/data-key="layout"|右侧栏|左侧栏|纯画面/);
    assert.match(html,/data-act="copyScene"/);
    assert.match(html,/data-setting="canvas"/);
    assert.equal(c.layout,layout);
  }
});

test('global settings lead the layer panel and media keeps only artwork, images and backgrounds',()=>{
  const c=normalize({}),panel=designPane(c,'parts');
  assert.equal(panel.match(/data-act="globalLook"/g).length,1);
  assert.match(panel,/<div class="panel-body">\s*<button [^>]*data-act="globalLook"/);
  assert.doesNotMatch(tabs.media[1],/图集/);
  for(const sub of ['avatar','images','background']){
    const media=mediaPane(c,sub,geometry(c),false);
    assert.deepEqual(Array.from(media.matchAll(/data-act="mediaSub" data-tab="(\w+)"/g),m=>m[1]),['avatar','images','background']);
    assert.doesNotMatch(media,/data-act="(?:uploadImages|cropGallery|resetGallery)"/);
    assert.match(media,new RegExp('data-act="'+(sub==='avatar'?'uploadAvatar':'uploadSlot')+'"'));
  }
});

test('only the layer manager owns adding, removing and showing scene components',()=>{
  const c=normalize({chat:true,rolling:true,alerts:true,avatar:'obs',showGame:false,layerState:{rolling:{hidden:true},alerts:{hidden:true},avatar:{hidden:true}}});
  const manager=designPane(c,'parts');
  for(const id of ['chat','rolling','alerts','avatar']){
    assert.ok(manager.includes('data-act="hideWidget" data-item="'+id+'"'));
    assert.ok(manager.includes('data-act="toggleWidget" data-item="'+id+'"'));
  }
  for(const draft of [true,false])for(const area of ['connect','speech']){
    const html=connectPane(c,area,'public',{}, {draft,relay:'test'});
    assert.doesNotMatch(html,/显示弹幕列表|data-setting="(?:chat|rolling|alerts)"|data-act="(?:hideWidget|toggleWidget|addLayer)"/);
    assert.doesNotMatch(html,/data-act="chatSub" data-tab="(?:style|rolling|alerts)"|data-event-option=|data-setting="(?:showUser|rollNames)"/);
    if(area==='connect')assert.match(html,/data-setting="blocked"/);
  }
  for(const kind of ['rolling','alerts']){
    const panel=layerInspector(c,kind,0);
    assert.match(panel,/已隐藏/);assert.doesNotMatch(panel,/data-act="effectSettings"/);
    assert.match(panel,/data-act="preview(?:Roll|Alert)"[^>]*disabled/);
  }
  const instance=copyComponent(c,'rolling'),copy=applySettings(c,instance.patch);
  const panel=layerInspector(copy,instance.id,0);
  assert.doesNotMatch(panel,/已隐藏|data-act="previewRoll"[^>]*disabled/);
  assert.match(panel,/data-act="rollPreset"/);
  const hidden=mediaPane(c,'avatar',geometry(c),false);
  assert.match(hidden,/已隐藏/);assert.doesNotMatch(hidden,/hideAvatar|显示形象|隐藏形象/);
  const removed=normalize({avatar:'none'});
  assert.doesNotMatch(mediaPane(removed,'avatar',geometry(removed),false),/data-act="uploadAvatar"|data-key="avatar"/);
  assert.doesNotMatch(designPane(c,'layout'),/data-act="showCanvas"/);
  assert.match(layerInspector(c,'alerts',0),/data-event-option="on"/);
  assert.match(layerInspector(c,'chat',0),/data-setting="showUser"/);
});

test('list headers, flying badges and chat card metadata are edited per instance',()=>{
  let c=normalize({chat:true,rolling:true,cards:true,alerts:true});
  for(const [kind,keys] of [['chat',['showUser','showTitles','showMedals','showFaces','chatHeader','chatHeading','chatSubtitle','chatStar']],
    ['rolling',['rollNames','rollTitles','rollMedals','rollFaces']],['cards',['card.showName','card.showTitles','card.showMedals','card.picture']]]){
    const html=layerInspector(c,kind,0);
    for(const key of keys)assert.ok(html.includes('"'+key+'"'),key);
    const extra=copyComponent(c,kind);c=applySettings(c,extra.patch);
    const update=kind==='chat'?{chatHeading:'A&B',chatSubtitle:'',chatStar:false,showFaces:false}:
      kind==='rolling'?{rollTitles:true,rollFaces:true}:{cardStyle:{...c.cardStyle,showMedals:false,picture:'icon'}};
    c=applySettings(c,instancePatch(c,extra.id,update));
    const view=instanceConfig(c,extra.id);
    for(const [key,value] of Object.entries(update)){
      assert.deepEqual(view[key],value);assert.notDeepEqual(c[key],value);
    }
  }
  c=applySettings(c,{showFaces:false,showUser:false,showMedals:false,showTitles:false});
  const profile={admin:true,guard:3,medal:'A&B',level:12,title:'<test>'};
  assert.equal(authorBadges(c,profile),'');
  const labels=authorBadges(c,profile,c.cardStyle);
  assert.match(labels,/房管/);assert.match(labels,/舰长/);assert.match(labels,/A&amp;B/);assert.match(labels,/&lt;test&gt;/);
  assert.equal(messageStyle(c).alertStyles.message.picture,'auto');
  assert.equal(c.rollTitles,false);
  const old=normalize({showUser:false,rollFaces:true,rollMedals:true,rollNames:true,cardStyle:{picture:'auto'}});
  assert.equal(old.rollFaces,false);assert.equal(old.cardStyle.picture,'icon');assert.equal(old.cardStyle.showName,false);
});
test('embedded source uses alpha-aware RGB paints without a CSS mixing dependency',()=>{
  assert.equal(stageColor('#c1ddff',86),'rgba(193,221,255,0.86)');
  assert.equal(stageColor('#123456',0),'rgba(18,52,86,0)');
  assert.equal(stageColor('#000000',50,'#ffffff'),'#808080');
  for(const file of ['stage.css','stage.mjs','extras.mjs','stream.mjs']){
    assert.doesNotMatch(readFileSync(new URL('../public/'+file,import.meta.url),'utf8'),/color-mix\(/,file);
  }
});
test('copied fallback portraits retain only the chat asset and keep independent crops',()=>{
  const first='a'.repeat(32)+'.png',second='b'.repeat(32)+'.png',logo='f'.repeat(32)+'.png';
  assert.equal(normalize({}).showIcons,false);
  assert.equal(normalize({}).cardStyle.fallbackIcon,false);
  const c=normalize({chat:true,showIcons:true,imageSlots:{chatIcon:first,logo},imageCrops:{chatIcon:{x:.3,y:.4,z:1.5},logo:{x:0,y:0,z:2}}});
  const copy=copyComponent(c,'chat'),out=applySettings(c,copy.patch);
  assert.deepEqual(out.layers[copy.id].options.imageSlots,{chatIcon:first});
  assert.deepEqual(out.layers[copy.id].options.imageCrops,{chatIcon:c.imageCrops.chatIcon});
  const changed=applySettings(out,instancePatch(out,copy.id,{imageSlots:{chatIcon:second},imageCrops:{}}));
  assert.equal(changed.imageSlots.chatIcon,first);assert.equal(changed.imageCrops.chatIcon.z,1.5);
  assert.ok(mediaRefs(changed).includes(second));
  const offline=mediaRefs(standaloneConfig(changed));
  assert.ok(!offline.includes(first)&&!offline.includes(second));
  assert.ok(mediaRefs(changed).includes(second));
  assert.doesNotMatch(mediaPane(c,'images',geometry(c),false),/data-slot="chatIcon"/);
  assert.match(layerInspector(changed,copy.id,0),/data-slot="chatIcon"/);
});

test('room supplement is discoverable before connecting, while other sources cannot start it',()=>{
  const c=normalize({}),room=connectPane(c,'connect','public',{}, {relay:'test'});
  assert.match(room,/漏弹幕？试试网页补收/);
  assert.match(room,/建议：.*房间号\+网页补收.*大流量.*<dt>优势<\/dt>/);
  assert.match(room,/网页补收 · 减少漏弹幕/);
  assert.match(room,/data-act="activateSupplement"[^>]*disabled/);
  assert.match(room,/查看安装图解/);assert.match(room,/app\/browser-bridge/);
  assert.match(room,/转发此房间/);assert.match(room,/补收 0 条/);
  assert.doesNotMatch(room,/id="chatSupplement"[^>]* hidden/);
  for(const mode of ['open','relay'])assert.doesNotMatch(connectPane(c,'connect',mode,{}, {relay:'test'}),/data-act="activateSupplement"|source-advice/);
  for(const conn of [{draft:true},{}]){
    const html=connectPane(c,'connect','public',{},conn);
    assert.match(html,/网页补收 · 减少漏弹幕/);assert.doesNotMatch(html,/data-act="activateSupplement"/);
  }
});

test('each slideshow has its own inspector, timing, crops, visibility and ordering',()=>{
  const first=normalize({galleryItems:['art:0','art:1'],galleryPause:true,seconds:16});
  let c=applySettings(first,copyComponent(first,'gallery').patch);
  const second='gallery-2';
  c=applySettings(c,layerFlagPatch(c,second,'hidden',true));
  c=applySettings(c,instancePatch(c,second,{
    galleryItems:['art:2','art:1','art:0'],imageCrops:{'art:1':{x:.4,y:.7,z:3}},
    galleryIndex:1,galleryEpoch:1000,seconds:4,fit:'contain',galleryPause:false
  }));
  assert.ok(isHidden(c,second));
  assert.deepEqual(c.galleryItems,first.galleryItems);
  assert.deepEqual(c.imageCrops,first.imageCrops);
  assert.equal(c.seconds,16);assert.equal(c.galleryPause,true);
  const view=instanceConfig(c,second);
  assert.equal(view.imageCrops['art:1'].z,3);
  assert.equal(slideIndex(view,5000),2);
  for(const id of ['gallery',second]){
    const html=layerInspector(c,id,5000);
    assert.doesNotMatch(html,/gotoMedia/);
    assert.equal(html.match(/draggable="true"/g).length,id===second?3:2);
    for(const action of ['uploadImages','resetGallery','showImage','cropGallery','replaceGallery','previousImage','nextImage','removeImage']){
      assert.ok(html.includes('data-act="'+action+'"'),action);
    }
    assert.match(html,/data-setting="galleryPause"/);
    assert.ok(html.includes('data-setting="seconds" min="2" max="240" value="'+(id===second?4:16)+'"'));
    assert.ok(html.includes('data-val="'+(id===second?'contain':'cover')+'" aria-pressed="true"'));
    assert.ok(html.includes('data-i="'+(id===second?2:0)+'" class="media-thumb" aria-current="true"'));
  }
});

test('foreground links follow currently visible widgets, including later additions and scene changes',()=>{
  const base='https://example.invalid/overlay?key=viewer';
  const link=new URL(outputLink(base,['foreground']));
  assert.equal(link.searchParams.get('key'),'viewer');
  const parts=outputParts(link.searchParams.get('parts'));
  assert.deepEqual(outputParts(parts),['foreground']);
  assert.deepEqual(outputParts('foreground,chat'),['chat']);
  assert.deepEqual(outputParts('foreground-invalid'),[]);
  assert.equal(outputLink(base,null),base);
  let c=normalize({gallery:true});
  c=applySettings(c,copyComponent(c,'gallery').patch);
  c=applySettings(c,createLayer(c,'text').patch);
  c=applySettings(c,layerFlagPatch(c,'gallery','hidden',true));
  for(const state of [c,normalize({gallery:false,rolling:true,lyrics:true})]){
    const visible=id=>Stage.prototype.visible.call({c:state,parts},id);
    assert.deepEqual(layerStack(state).filter(visible),layerStack(state).filter(id=>!isHidden(state,id)));
  }
  assert.equal(Stage.prototype.visible.call({c,parts:['gallery-2']},'text-1'),false);
  assert.equal(Stage.prototype.visible.call({c,parts:[]},'gallery-2'),false);
});

test('legacy openings migrate to one primary canvas in active, inactive and imported layouts',()=>{
  const old={
    scene:'game',canvas:'16:9',showGame:false,gameRatio:'4:3',
    layers:{'game-2':{kind:'game'},'game-3':{kind:'game'}},
    widgets:{game:{x:.1,y:.2,w:.4,h:.4},'game-2':{x:.4,y:.3,w:.31,h:.22},'game-3':{x:.2,y:.1,w:.3,h:.4}},
    layerOrder:['game-2','clock','game-3','game','title'],
    layerState:{'game-2':{hidden:true},'game-3':{name:'窗口',locked:true}},
    groups:[{id:'set-1',items:['game-3','title']}],widgetFX:{'game-3':{blur:12}}
  };
  const c=normalize(old);
  assert.equal(c.showGame,true);assert.equal(c.gameRatio,'4:3');
  assert.equal(c.gameRadius,0);assert.equal(c.gameBorder,true);
  assert.deepEqual(c.layerOrder,['clock','game','title']);
  assert.deepEqual(c.layerState.game,{locked:true,name:'窗口'});
  assert.deepEqual(c.widgetFX.game,{blur:12});
  assert.deepEqual(c.groups[0].items,['game','title']);
  assert.deepEqual(geometry(c).game,{x:384,y:108,w:576,h:432});
  assert.ok(!JSON.stringify(c).includes('game-'));
  assert.deepEqual(normalize(c),c);
  const scene=parseSceneFile(JSON.stringify({app:'PuguaScene',version:1,config:old})).config;
  assert.deepEqual(scene.widgets.game,c.widgets.game);
  const book=normalize({currentScene:'game',sceneBook:[{id:'game'},{id:'sing',config:old}]});
  assert.deepEqual(book.sceneBook[1].config.widgets.game,c.widgets.game);
  const active=normalize({...old,showGame:true,gameBorder:false,gameRadius:53});
  assert.equal(active.widgets.game.x,.1);assert.equal(active.gameRadius,53);assert.equal(active.gameBorder,false);
  assert.deepEqual(active.layerOrder,['clock','game','title']);
  assert.equal(active.layerState.game,undefined);
  assert.deepEqual(active.groups,[]);
  const hidden=normalize({...old,showGame:true,layerState:{...old.layerState,game:{hidden:true}}});
  assert.equal(hidden.widgets.game.x,.2);assert.deepEqual(hidden.layerState.game,c.layerState.game);
  const allHidden=normalize({...old,showGame:true,layerState:{...old.layerState,game:{hidden:true},'game-3':{hidden:true}}});
  assert.equal(allHidden.widgets.game.x,.1);assert.equal(allHidden.layerState.game.hidden,true);
  const inferred=normalize({...old,gameRatio:undefined});
  assert.equal(inferred.gameRatio,'custom');assert.deepEqual(geometry(inferred).game,geometry(c).game);
  const fallback=normalize({...old,widgets:{}});
  assert.ok(geometry(fallback).game.w>0);
  const legacy=normalize({scene:'away',showGame:true});
  assert.equal(legacy.showGame,false);
  const promoted=normalize({...old,scene:'away',showGame:true});
  assert.equal(promoted.showGame,true);assert.equal(promoted.widgets.game.x,.2);
});

test('transparent canvas uses the same controls and settings for layout, layer, history and offline output',()=>{
  const c=normalize({gameRatio:'custom',gameW:11,gameH:6,gameRadius:35,gameBorder:false});
  for(const html of [designPane(c,'layout'),layerInspector(c,'game',1000)]){
    for(const k of ['gameRatio','gameW','gameH','gameRadius','gameBorder']){
      assert.equal(html.split('data-setting="'+k+'"').length,2);
    }
    assert.match(html,/value="custom" selected/);
    assert.match(html,/data-setting="gameRadius"[^>]*value="35"/);
    assert.doesNotMatch(html,/data-setting="gameBorder"[^>]*checked/);
  }
  assert.equal(normalize({gameRadius:-9}).gameRadius,0);
  assert.equal(normalize({gameRadius:800}).gameRadius,540);
  const next=applySettings(c,{gameBorder:true,gameRadius:0,gameRatio:'9:16'});
  const edits=new EditHistory();
  edits.push(c,next,['gameBorder','gameRadius','gameRatio']);
  const prev=edits.jump(0,next);
  assert.deepEqual(prev,c);assert.deepEqual(edits.jump(1,prev),next);
  const offline=normalize(standaloneConfig(c));
  assert.equal(offline.gameRadius,35);assert.equal(offline.gameBorder,false);
  assert.deepEqual(geometry(offline).game,geometry(c).game);
  const withLook=applySettings(next,saveLook(c,'game','无框'));
  const restored=applySettings(withLook,useLook(withLook,'game',0));
  assert.equal(restored.gameRadius,35);assert.equal(restored.gameBorder,false);
  assert.equal(restored.gameRatio,next.gameRatio);
});

test('the canvas cannot be copied via duplicate, Alt-drag or composite presets',()=>{
  const c=normalize({gameRatio:'1:1',gameBorder:false,gameRadius:92});
  const g=geometry(c);
  assert.throws(()=>createLayer(c,'game'),/透明画布/);
  assert.throws(()=>copyComponent(c,'game'),/透明画布/);
  assert.throws(()=>copyAt(c,{game:g.game,chat:g.chat},g),/透明画布/);
  assert.deepEqual(c.layers,{});
  const saved=applySettings(c,saveGroup(c,['chat','game'],'示例',{}));
  const data=saved.groupPresets[0],game=data.items.find(i=>i.data.kind==='game');
  const migrated=normalize({...saved,groupPresets:[{...data,items:[game,...data.items]}]});
  assert.equal(migrated.groupPresets[0].items.length,2);
  assert.throws(()=>addGroup(migrated,0,300),/透明画布/);
  const empty=applySettings(migrated,{showGame:false,gameRatio:'16:9',gameRadius:0,gameBorder:true});
  const added=applySettings(empty,addGroup(empty,0,300).patch);
  assert.equal(added.gameRatio,'1:1');assert.equal(added.gameRadius,92);assert.equal(added.gameBorder,false);
  assert.equal(added.showGame,true);assert.equal(added.groups[0].items.includes('game'),true);
  assert.ok(!JSON.stringify(added).includes('game-'));
  assert.deepEqual(normalize(added),added);
});
