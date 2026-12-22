import test from 'node:test';
import assert from 'node:assert/strict';
import {normalize,applySettings,copyLayout,liveRect,geometry,layerStack,outputLink,outputParts,scenes,cardLooks,cleanCard,cleanLyricsStyle,cleanWidgetStyle,widgetLooks,widgetFontFamily,lyricLines,lyricIndexAt,parseLrc,widgetBlur} from '../public/core.mjs';
import {mediaRefs} from '../public/files.mjs';
import {reserveLane,LiveEffects,cardPalette} from '../public/stream.mjs';
import {emptyCard} from '../public/cardstyle.mjs';
import {publicMessage,fromEvent,messageForScreen,Bili} from '../lib/bili.mjs';
const face='https://i0.hdslb.com/bfs/face/aa.jpg';

test('old scenes are independently seeded, edited, copied and restored without resetting the canvas',()=>{
  const old=normalize({scene:'away',title:'游戏',height:1440,layers:{'text-1':{text:'第一行'}},
    widgets:{title:{x:.1,y:.1,w:.4,h:.15}},layerOrder:['title','text-1']});
  assert.equal(Object.keys(old.sceneLayouts).length,3);
  assert.notEqual(old.sceneLayouts.chat.widgets.title,old.widgets.title);
  assert.notEqual(old.sceneLayouts.end.layers['text-1'],old.layers['text-1']);
  const away=applySettings(old,{chat:false,cards:true,layout:'left',widgets:{},layers:{'text-1':{text:'离开'}},layerOrder:['cards','text-1','title']});
  const game=applySettings(away,{scene:'game'});
  assert.equal(game.cards,false);assert.equal(game.chat,true);assert.equal(game.widgets.title.x,.1);
  assert.equal(game.layers['text-1'].text,'第一行');
  const next=applySettings(game,{rolling:true,rollNames:true,height:2160,layerOrder:['rolling','text-1','title']});
  assert.equal(applySettings(next,{scene:'away'}).height,2160);
  let c=normalize(JSON.parse(JSON.stringify(next)));
  for(let i=0;i<4;i++)for(const scene of Object.keys(scenes)){
    c=applySettings(c,{scene});
    assert.deepEqual(c,normalize(c));
    assert.equal(c.rolling,scene==='game');
    assert.equal(c.chat,scene!=='away');
    assert.equal(c.cards,scene==='away');
    assert.equal(c.layers['text-1'].text,scene==='away'?'离开':'第一行');
    assert.equal(c.layerOrder[0],scene==='game'?'rolling':scene==='away'?'cards':'title');
    assert(!Object.hasOwn(c.sceneLayouts,c.scene));
  }
  const copied=applySettings(c,copyLayout(c,'away'));
  assert.equal(copied.scene,'end');assert.equal(copied.chat,false);assert.equal(copied.title,'游戏');
  assert.equal(copied.layers['text-1'].text,'离开');
  assert.notEqual(copied.cardOptions.gift,copied.sceneLayouts.away.cardOptions.gift);
  assert.equal(applySettings(copied,c).layers['text-1'].text,'第一行');
  assert.throws(()=>copyLayout(c,'end'));
});
test('a backup keeps media referenced only by an inactive scene',()=>{
  const file='a'.repeat(32)+'.png';
  const c=applySettings(normalize(),{layers:{'image-3':{file,aspect:1.5}}});
  const switched=applySettings(c,{scene:'end'});
  assert(!switched.layers['image-3']);assert.deepEqual(mediaRefs(switched),[file]);
  assert.deepEqual(mediaRefs({...switched,sceneLayouts:{}}),[]);
  assert.equal(applySettings(switched,{scene:'game'}).layers['image-3'].file,file);
});
test('region geometry and preferences are bounded, even after restoring invalid options',()=>{
  const c=normalize({rollDensity:-88,rollAlpha:999,rollStroke:12,safeX:92,safeW:100,safeH:95,safeY:50,
    cards:true,rolling:true,cardOptions:{gift:{seconds:999,motion:'<script>',sound:'external',on:false},sc:{sound:'bell'},other:{}}});
  assert.deepEqual([c.rollDensity,c.rollAlpha,c.rollStroke,c.safeW,c.safeH],[1,100,12,8,50]);
  assert.deepEqual(c.cardOptions.gift,{on:false,seconds:120,motion:'slide',sound:'off'});
  assert.equal(c.cardOptions.sc.sound,'bell');assert(!c.cardOptions.other);
  assert.equal(layerStack(c)[0],'rolling');
  assert.ok(layerStack(c).includes('cards'));
  const g=geometry(c),r=liveRect(c,'rolling',g);
  assert.equal(r.x,g.game.x);assert.equal(r.w,g.game.w);assert.equal(r.h,Math.round(g.game.h*.45));
  for(const canvas of ['16:9','9:16','1:1','21:9','custom'])for(const id of ['rolling','cards','lyrics']){
    const config=normalize({canvas,customW:320,customH:960}),box=geometry(config),area=liveRect(config,id,box);
    assert.ok(area.x>=0&&area.y>=0&&area.w>0&&area.h>0&&area.x+area.w<=box.w&&area.y+area.h<=box.h);
  }
});
test('separate outputs keep the original key and validate requested layers; malformed never means full',()=>{
  const base='https://host.invalid/live/overlay?key=example';
  assert.equal(outputLink(base,null),base);assert.equal(outputParts(null),null);
  const link=new URL(outputLink(base,['rolling','alerts','rolling','clock','countdown','text-2','invalid']));
  assert.equal(link.pathname,'/live/overlay');assert.equal(link.searchParams.get('key'),'example');
  assert.deepEqual(outputParts(link.searchParams.get('parts')),['rolling','alerts','clock','countdown','text-2']);
  assert.deepEqual(outputParts(''),[]);assert.deepEqual(outputParts('url,constructor,__proto__,text-0,<img>'),[]);
  assert.throws(()=>outputLink(base,[]));
});
test('component filters honor inheritance, explicit zeroes, removal and scene isolation',()=>{
  const c=normalize({blur:27,rolling:true,cards:true,layers:{'text-2':{text:'你好'}},
    widgetFX:{rolling:{blur:95},cards:{blur:18},chat:{blur:0},'text-2':{blur:15,soften:999},unknown:{blur:44}}});
  assert.equal(widgetBlur(c,'music'),27);assert.equal(widgetBlur(c,'chat'),0);
  assert.equal(widgetBlur(c,'rolling'),80);assert.equal(widgetBlur(c,'cards'),18);
  assert.deepEqual(c.widgetFX['text-2'],{blur:15,soften:48});assert(!c.widgetFX.unknown);
  assert.equal(applySettings(c,{layers:{}}).widgetFX['text-2'],undefined);
  const chat=applySettings(normalize(),{scene:'chat',widgetFX:{music:{blur:0}}});
  const game=applySettings(chat,{scene:'game'});
  assert.equal(widgetBlur(game,'music'),21);assert.equal(widgetBlur(applySettings(game,{scene:'chat'}),'music'),0);
  assert.deepEqual(normalize(c),c);
});
test('five independently editable card styles retain tier colors and reject malformed CSS',()=>{
  const original=normalize({skin:'ice'});
  const c=applySettings(original,{cardStyles:{gift:{...cardLooks.midnight,blur:17,nameInk:'#abc123'},
    guard:{rank1:'#cc9900',rank2:'#6122aa',rank3:'#112233'},sc:{...cardLooks.bare,showSeconds:false}}});
  assert.equal(cardPalette(c,'gift').nameInk,'#abc123');
  assert.equal(cardPalette(c,'guard',1).tint,'#cc9900');
  assert.equal(cardPalette(c,'guard',2).tint,'#6122aa');
  assert.equal(cardPalette(c,'guard',3).tint,'#112233');
  assert.equal(c.cardStyles.sc.showSeconds,false);
  assert.equal(c.cardStyles.gift.blur,17);assert.equal(c.cardStyles.follow.blur,-1);
  const away=applySettings(c,{scene:'away'});
  assert.equal(away.cardStyles.gift.blur,-1);
  assert.equal(normalize(away).sceneLayouts.game.cardStyles.gift.blur,17);
  const copied=applySettings(away,copyLayout(away,'game'));
  assert.deepEqual(copied.cardStyles,c.cardStyles);assert.notEqual(copied.cardStyles.gift,c.cardStyles.gift);
  const invalid=cleanCard({tint:'url(test)',fill:'#abc',fontName:'x";<style>',nameInk:'#123123',blur:900,alpha:-4,
    picture:'picture',showProgress:0,radius:100,textSize:99,weight:5,customCSS:'x'});
  assert.equal(invalid.tint,'');assert.equal(invalid.fill,'');assert.equal(invalid.nameInk,'#123123');
  assert.doesNotMatch(invalid.fontName,/[;<>"]/);assert.equal(invalid.picture,'auto');assert(invalid.showProgress);
  assert.deepEqual([invalid.blur,invalid.radius,invalid.textSize,invalid.weight,invalid.alpha],[80,100,99,750,0]);assert(!invalid.customCSS);
});
test('scrolling uses measured tail clearance, a finite queue and even velocity',()=>{
  const ready=[0,0];assert.deepEqual(reserveLane(ready,100,150.5,100,20),{lane:0,delay:0});
  assert.equal(ready[0],1810);assert.deepEqual(reserveLane(ready,101,50,100,20),{lane:1,delay:0});
  assert.deepEqual(reserveLane(ready,201,350,100,20),{lane:1,delay:600});
  assert.deepEqual(reserveLane(ready,300,500,100,20),{lane:0,delay:1510});
  assert.equal(reserveLane(ready,310,200,100,20),null);
  assert.deepEqual(reserveLane(ready,5000,200,100,20),{lane:1,delay:0});
});
test('reconnect snapshots, imported history, repeated batches, and clear do not replay effects',()=>{
  const live=new LiveEffects(),fly=[];
  live.fly=r=>fly.push(r.id);
  const rows=[{id:'old',type:'gift'}];live.receive(rows,true);live.receive(rows);
  rows.push({id:'one',type:'chat'},{id:'h',type:'chat',history:true},{id:'g',type:'gift'});
  live.receive(rows);live.receive(rows);live.receive(rows,true);
  assert.deepEqual(fly,['one']);
  live.c={rollGifts:true};rows.push({id:'s',type:'sc'},{id:'s',type:'sc'});
  live.receive(rows);live.receive([]);live.receive(rows);
  assert.deepEqual(fly,['one','s']);
});
test('guest event packets and open platform packets retain only public display fields',()=>{
  const gift=publicMessage({cmd:'SEND_GIFT',data:{uname:'小明',face,tid:'9',giftName:'星星',num:2,uid:1234}});
  assert.deepEqual(gift,{user:'小明',profile:{face},type:'gift',gift:'星星',count:2,key:'SEND_GIFT:9',text:'送出 星星 × 2'});
  assert.equal(publicMessage({cmd:'SEND_GIFT',data:{id:77}}).key,'');
  const guard=publicMessage({cmd:'GUARD_BUY',data:{username:'观众',guard_level:2}});
  assert.equal(guard.type,'guard');assert.equal(guard.text,'开通了提督');
  const sc=publicMessage({cmd:'SUPER_CHAT_MESSAGE',data:{user_info:{uname:'留言',face},price:30,message:'你好',id:2}});
  assert.equal(sc.price,30);assert.equal(sc.text,'你好');assert.equal(sc.profile.face,face);
  const follow=type=>publicMessage({cmd:'INTERACT_WORD',data:{msg_type:type,uname:'新朋友'}});
  assert.equal(follow(2).type,'follow');assert.equal(follow(1),undefined);assert.equal(follow(3),undefined);
  const official=(command,data)=>fromEvent({cmd:'LIVE_OPEN_PLATFORM_'+command,data});
  assert.equal(official('GUARD',{user_info:{uname:'小明'},guard_level:1}).text,'开通了总督');
  assert.equal(official('SUPER_CHAT',{rmb:100,message:'哈'}).price,100);
  assert.equal(official('SEND_GIFT',{gift_num:4,gift_name:'花'}).count,4);
  assert.equal(publicMessage({cmd:'DANMU_MSG:4:0',info:[[0,1,20,255],'你好']}).color,'#0000ff');
  const shown=messageForScreen({...gift,uid:10,secret:'a',color:'url(https://invalid)'});
  assert.equal(shown.gift,'星星');assert(!shown.key&&!shown.secret&&!shown.uid&&!shown.color);
});
test('gift counts, imported rows and live chat use independent counters',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const rows=[],b=new Bili(()=>{},batch=>rows.push(...batch),()=>{});
  const event=publicMessage({cmd:'SEND_GIFT',data:{giftName:'花',num:4,tid:'test-key'}});
  assert(b.enqueue(event));assert(!b.enqueue(event));
  assert(b.enqueue({text:'历史'},true));assert(b.enqueue({text:'实时'}));
  t.mock.timers.tick(130);
  assert.equal(rows.length,3);assert(rows[1].history);assert.equal(b.info.received,1);
  assert.equal(b.info.eventCount,1);assert.equal(b.info.historyCount,1);
  await b.stop();assert.equal(b.info.eventCount,0);
});
test('scrolling lyrics defaults to transparent with scene isolation, clean styles and bilingual LRC merge',()=>{
  const base=normalize();
  assert.equal(base.lyrics,false);
  assert.equal(base.lyricsStyle.bgOpacity,0);
  assert.equal(widgetBlur(base,'lyrics'),0);
  const styled=applySettings(base,{lyrics:true,lyricsStyle:{bgColor:'#123456',bgOpacity:65,radius:22,activeColor:'#ffe875',color:'#dceaff',fontSize:46,align:'center',shadow:16},widgetFX:{lyrics:{blur:24}}});
  assert.equal(styled.lyrics,true);assert.equal(layerStack(styled)[0],'lyrics');
  assert.equal(widgetBlur(styled,'lyrics'),24);
  assert.equal(styled.lyricsStyle.bgOpacity,65);assert.equal(styled.lyricsStyle.align,'center');
  const away=applySettings(styled,{scene:'away'});
  assert.equal(away.lyrics,false);assert.equal(away.lyricsStyle.bgOpacity,0);
  assert.equal(applySettings(away,copyLayout(away,'game')).lyricsStyle.bgColor,'#123456');
  const bad=cleanLyricsStyle({bgColor:'url(x)',bgOpacity:200,radius:-5,fontSize:999,align:'justify',shadow:99,activeColor:'#abc'});
  assert.deepEqual(bad,{bgColor:'#0c1b36',bgOpacity:100,radius:0,color:'#ffffff',activeColor:'#ffffff',fontSize:140,align:'left',shadow:64});
  const lines=lyricLines(parseLrc('[00:02.00] 君の知らない物語\n[00:02.00] 你所不知道的故事\n[00:06.00] \n[00:07.00] \n[00:10.50] 星空の下で\n[00:14.00] '));
  assert.equal(lines.length,3);
  assert.deepEqual(lines[0],{at:2,word:'君の知らない物語',sub:'你所不知道的故事'});
  assert.equal(lines[1].word,'');
  assert.equal(lines[2].word,'星空の下で');
  assert.equal(lyricIndexAt(lines,1), -1);
  assert.equal(lyricIndexAt(lines,2.5), 0);
  assert.equal(lyricIndexAt(lines,6.2), 1);
  assert.equal(lyricIndexAt(lines,11), 2);
  const link=new URL(outputLink('https://host.invalid/live/overlay?key=demo',['lyrics']));
  assert.deepEqual(outputParts(link.searchParams.get('parts')),['lyrics']);
});
test('per-widget typography, surface styles and presets are sanitized, sparse and scene-isolated',()=>{
  const base=normalize();
  assert.deepEqual(base.widgetStyles,{});
  const styled=applySettings(base,{
    widgetStyles:{
      chat:{font:'round',weight:700,fontSize:34,lineHeight:1.65,letterSpacing:2.5,rowGap:14,color:'#ffffff',outline:2,textShadow:8,...widgetLooks.midnight},
      nameTag:{font:'kai',fontSize:40,letterSpacing:4,fill:'#102040',alpha:75,radius:16,border:2,borderColor:'#88b8ff'},
      clock:{font:'mono',fontSize:44,letterSpacing:3.5,alpha:0,color:'#ffefaa',textShadow:10},
      unknown:{fontSize:50}
    }
  });
  assert.equal(styled.widgetStyles.chat.fontSize,34);
  assert.equal(styled.widgetStyles.chat.lineHeight,1.65);
  assert.equal(styled.widgetStyles.chat.letterSpacing,2.5);
  assert.equal(styled.widgetStyles.chat.rowGap,14);
  assert.equal(styled.widgetStyles.nameTag.font,'kai');
  assert.equal(styled.widgetStyles.clock.alpha,0);
  assert.equal(styled.widgetStyles.unknown,undefined);
  assert.equal(widgetFontFamily('local','LXGW WenKai').startsWith('"LXGW WenKai",'),true);
  const away=applySettings(styled,{scene:'away'});
  assert.deepEqual(away.widgetStyles,{});
  assert.equal(applySettings(away,copyLayout(away,'game')).widgetStyles.clock.fontSize,44);
  const bad=cleanWidgetStyle({font:'bad',fontName:'a";<script>',weight:123,fontSize:999,lineHeight:9,letterSpacing:80,rowGap:100,alpha:-50,radius:200,border:99,fill:'url(x)',color:'#abc',outline:50,textShadow:99});
  assert.deepEqual(bad,{fontName:'ascript',fontSize:300,lineHeight:3.2,letterSpacing:60,rowGap:80,radius:120,border:24,outline:20,textShadow:48});
});

test('empty cards identify the layer without creating messages or changing saved scenes',()=>{
  const c=normalize({cards:true,cardStyles:{message:{radius:9,tint:'#9147ff',pictureSide:'right'}},
    layerState:{cards:{name:'礼物 <A> & B'}}});
  const before=structuredClone(c),card=emptyCard(c,'cards');
  assert.match(card,/礼物 &lt;A&gt; &amp; B/);assert.match(card,/--slot-radius:9em/);assert.match(card,/#9147ff/);
  assert.match(card,/order:1/);
  assert.match(card,/仅预览/);
  assert.doesNotMatch(card,/event-card|data-event|data-sample|data-id|ev-progress|<img/);
  assert.deepEqual(c,before);
});
test('independent placeholders follow enabled message types, copies and language',()=>{
  const c=normalize({language:'en',cards:true,layers:{
    'cards-2':{kind:'cards',options:{cardStyles:{follow:{radius:7}},cardOptions:{message:{on:false},gift:{on:false},guard:{on:false},sc:{on:false},follow:{on:true}}}}
  }});
  const second=emptyCard(c,'cards-2');
  assert.match(second,/Interactive cards 2/);assert.match(second,/Preview only/);assert.match(second,/compact/);assert.match(second,/--slot-radius:7em/);
  assert.doesNotMatch(emptyCard(c,'cards'),/compact/);
  for(const option of Object.values(c.cardOptions))option.on=false;
  assert.match(emptyCard(c,'cards'),/Interactive cards/);
});
