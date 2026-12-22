import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalize,applySettings,widgetTypes,layerTypes,widgetSurface,songTitleText,isPlayingTrack,includesOutput,outputLink,createLayer,copyComponent,widgetRect,widgetValue,layerStack,saveLook,useLook,combineGroup,saveGroup,addGroup,batchPlacement,translateBoxes,geometry,outputParts,cleanCustomCSS,scopeCSS,buildUserCSS} from '../public/core.mjs';
import {layerInspector,layerRows} from '../public/layers.mjs';
import {cleanExtra,clipMs,changeClip,tomatoAt,changeTomato,InteractionBoard,extraTypes} from '../public/widgets.mjs';
import {mediaRefs,standaloneConfig} from '../public/files.mjs';
import {styleExtra,paintSpectrum} from '../public/extras.mjs';
import {applyProjection,shadowSamples} from '../public/shadows.mjs';
import {authorBadges} from '../public/stream.mjs';

const id='0123456789abcdef0123456789abcdef';
const add=(c,kind,options={})=>applySettings(c,createLayer(c,kind,options).patch);
const min=60000,start=new Date(2026,8,13,9,0).getTime();

test('new layers stay opt-in, appear once in the library and accept independent looks',()=>{
  let c=normalize();
  assert.deepEqual(c.layers,{});
  for(const kind of Object.keys(extraTypes)){
    const layer=kind+'-1';
    const file=kind==='video'?id+'.mp4':id+'.gif';
    c=add(c,kind,{file,epoch:start});
    assert.ok(layerInspector(c,layer,start).includes('外观预设'));
    assert.deepEqual(outputParts(layer),[layer]);
    const library=layerRows(c);
    assert.equal(library.split('data-act="addLayer" data-item="'+kind+'"').length,2);
    c=applySettings(c,saveLook(c,layer,'我的 '+kind));
    const look=c.appearancePresets.at(-1);
    for(const prop of ['epoch','file','playing','started','elapsed','earned','focus','metric','volume','always'])assert.ok(!(prop in look.values));
    const {patch,id:copy}=copyComponent(c,layer);
    c=applySettings(c,patch);
    c=applySettings(c,useLook(c,copy,c.appearancePresets.length-1));
    assert.deepEqual(c.layers[copy],c.layers[layer]);
  }
  assert.deepEqual(normalize(JSON.parse(JSON.stringify(c))),c);
  assert.equal(layerRows(c).match(/data-act="addLayer"/g).length,Object.keys(widgetTypes).length+Object.keys(layerTypes).length);
});
test('movie and GIF references, durations, aspect ratio and styles are validated',()=>{
  for(const [k,bad] of [['gif',id+'.webm'],['video',id+'.png'],['video','https://example.test/v.mp4'],['gif','../'+id+'.gif']])
    assert.equal(cleanExtra(k,{file:bad}),undefined);
  const c=add(normalize(),'video',{file:id+'.webm',aspect:16/9,epoch:start,speed:543,volume:-9,fit:'unsupported'});
  const video=c.layers['video-1'],r=widgetRect(c,'video-1');
  assert.deepEqual([video.speed,video.volume,video.fit,video.loop],[300,0,'contain',true]);
  assert.ok(Math.abs(r.w/r.h-16/9)<.01);
  assert.equal(cleanExtra('border',{style:'url(test)',accent:'red',thickness:-23}).style,'flow');
  assert.equal(cleanExtra('ranking',{limit:300}).limit,10);
  assert.equal(cleanExtra('spectrum',{bars:-1}).bars,8);
});
test('video and GIF fitting uses the chosen fit after unlocking the aspect ratio',()=>{
  for(const kind of ['video','gif'])for(const fit of ['contain','cover','fill']){
    const file=id+(kind==='video'?'.mp4':'.gif');
    const v=cleanExtra(kind,{file,fit,lock:false,aspect:16/9});
    const style={setProperty(key,value){this[key]=value}};
    styleExtra({style},v,{u:1},{w:240,h:240});
    assert.equal(style['--ex-fit'],fit);
  }
});
test('spectrum glow follows the full range of the layer effects slider',()=>{
  const ctx={clearRect(){},createLinearGradient(){return {addColorStop(){}}},beginPath(){},moveTo(){},lineTo(){},stroke(){}};
  const canvas={width:720,height:160,getContext:()=>ctx};
  for(const glow of [0,24,36,56]){
    paintSpectrum({v:cleanExtra('spectrum',{glow}),el:{querySelector:()=>canvas}},null,true,0);
    assert.equal(ctx.shadowBlur,glow);
  }
});
test('border glow coexists with blur and optional directional shadow',()=>{
  const shadow={...shadowSamples.crisp,spread:0};
  for(const dropShadow of [undefined,shadowSamples.off,shadow]){
    const style={filter:'blur(7px)'};
    applyProjection({style},'border',{soften:7,dropShadow},1);
    assert.ok(style.filter.startsWith('var(--frame-glow) blur(7px)'));
    assert.equal(style.filter.includes('drop-shadow('),dropShadow===shadow);
  }
});
test('song titles use the same directional word shadow as other captions',()=>{
  const style={setProperty(key,value){this[key]=value}};
  applyProjection({style},'songtitle',{typeShadow:shadowSamples.crisp},1);
  assert.equal(style['--word-shadow'],style.textShadow);
  assert.match(style['--word-shadow'],/px/);
});
test('a single media clock drives pause, resume, speed and restart across viewers',()=>{
  let v=cleanExtra('gif',{file:id+'.gif',epoch:start});
  const act=(op,dt,value)=>{v={...v,...changeClip(v,op,start+dt,value)}};
  act('speed',500,200);
  assert.equal(clipMs(v,start+1000),1500);
  act('toggle',1000);
  assert.equal(clipMs(v,start+15000),1500);
  act('toggle',15000);
  assert.equal(clipMs(v,start+16000),3500);
  act('restart',17000);
  assert.equal(clipMs(v,start+17000),0);
});
test('Pomodoro advances through short and long breaks even on a throttled tab',()=>{
  const v=cleanExtra('pomodoro',{started:start});
  const phase=t=>tomatoAt(v,start+t*min);
  assert.deepEqual([phase(0).label,phase(0).remaining,phase(0).earned],['专注',25*min,0]);
  assert.deepEqual([phase(25).label,phase(25).remaining,phase(25).earned],['短休息',5*min,25*min]);
  assert.deepEqual([phase(115).label,phase(115).remaining,phase(115).index,phase(115).earned],['长休息',15*min,3,100*min]);
  assert.deepEqual([phase(130).index,phase(130).earned,phase(130).label],[0,100*min,'专注']);
  assert.equal(phase(400).earned,310*min);
});
test('pause, skip, schedule and midnight never credit unworked focus minutes',()=>{
  let v=cleanExtra('pomodoro',{started:start});
  const act=(op,t,options)=>{v={...v,...changeTomato(v,op,start+t*min,options)}};
  act('toggle',3);act('skip',6);
  assert.equal(tomatoAt(v,start+10*min).earned,3*min);
  act('toggle',10);act('schedule',11,{rest:2});act('reset',15);
  const p=tomatoAt(v,start+20*min);
  assert.deepEqual([v.started,p.earned,p.remaining],[0,5*min,25*min]);
  const midnight=new Date(2026,8,14).getTime();
  v=cleanExtra('pomodoro',{started:midnight-2*min});
  assert.equal(tomatoAt(v,midnight+3*min).earned,3*min);
  v={...v,...changeTomato(v,'toggle',midnight+3*min)};
  assert.equal(tomatoAt(v,midnight+25*3600000).earned,0);
});
test('leaderboard separates fresh comments and gifted quantities, with bounded and private output',()=>{
  const board=new InteractionBoard(),gift={id:'1',type:'gift',user:'A',count:7,text:'secret'};
  assert.ok(board.add([gift,gift,{...gift,id:'2',count:2},{id:'3',type:'sc',user:'B',price:10},
    {id:'4',type:'chat',user:'B'},{id:'5',type:'test',user:'C'},{id:'6',type:'chat',user:'***'},
    {id:'7',type:'chat',user:'D',history:true}]));
  assert.deepEqual(board.snapshot(),{chat:[{user:'B',value:2}],gift:[{user:'A',value:9}]});
  board.filter(m=>m.user==='A');assert.deepEqual(board.snapshot().gift,[]);
  board.add(Array.from({length:16},(_,i)=>({id:'c'+i,user:'u'+i,type:'chat'})));
  assert.equal(board.snapshot().chat.length,10);
  board.reset();assert.deepEqual(board.snapshot(),{chat:[],gift:[]});
  const face='https://i0.hdslb.com/bfs/face/1234567890abcdef.jpg';
  assert.ok(board.add([{id:'f1',type:'chat',user:'Alice',profile:{face:'https://evil.example/a.jpg'}}]));
  assert.deepEqual(board.snapshot().chat,[{user:'Alice',value:1}]);
  assert.ok(board.add([{id:'f1',type:'chat',user:'Alice',profile:{face}}]));
  assert.deepEqual(board.snapshot().chat,[{user:'Alice',value:1,face}]);
  board.reset();
});

test('groups can move as one unit, align to a reference and keep lock/hidden state',()=>{
  let c=add(add(add(normalize(),'text'),'glass'),'border');
  const ids=['glass-1','text-1','border-1'];
  c=applySettings(c,combineGroup(c,ids,'场景组'));
  c=applySettings(c,{layerState:{'border-1':{locked:true},'text-1':{hidden:true}}});
  const bounds=Object.fromEntries(ids.map(k=>[k,widgetRect(c,k)]));
  const moved=translateBoxes(bounds,geometry(c),-99999,99999);
  for(const k of ids){
    assert.equal(moved[k].x-bounds[k].x,moved['text-1'].x-bounds['text-1'].x);
    assert.equal(moved[k].y-bounds[k].y,moved['text-1'].y-bounds['text-1'].y);
    assert.ok(moved[k].x>=0&&moved[k].y+moved[k].h<=geometry(c).h);
  }
  const next=applySettings(c,batchPlacement(c,ids,bounds,'left',bounds['border-1']));
  assert.equal(widgetRect(next,'glass-1').x,bounds['border-1'].x);
  for(const k of ['text-1','border-1'])assert.deepEqual(widgetRect(next,k),bounds[k]);
  assert.throws(()=>combineGroup(c,['missing','text-1'],'无效'));
  const regrouped=applySettings(c,combineGroup(c,['glass-1','border-1'],'新组合'));
  assert.equal(regrouped.groups.length,2);
  assert.deepEqual(regrouped.groups.find(g=>g.name==='新组合').items,['border-1','glass-1']);
  assert.equal(regrouped.groups[1].name,'新组合');
});
test('composite presets clone independent layers, preserve media/position/order and reset clocks',()=>{
  let c=add(add(add(normalize(),'video',{file:id+'.mp4',epoch:start}),'pomodoro',{started:start}),'gif',{file:id+'.gif',epoch:start});
  const ids=['video-1','pomodoro-1','gif-1','game'];
  const g=geometry(c),box={x:42,y:58,w:340,h:340};
  c=applySettings(c,{layerState:{'video-1':{locked:true,name:'演示'}},widgetFX:{'video-1':{blur:9}},
    widgets:{...c.widgets,'video-1':widgetValue(box,g)}});
  c=applySettings(c,combineGroup(c,ids,'三种媒体'));
  c=applySettings(c,saveGroup(c,ids,'素材',{}));
  const preset=c.groupPresets[0];
  assert.equal(preset.items.length,4);
  assert.throws(()=>saveGroup(c,ids,'素材',{}));
  c=applySettings(c,{scene:'away'});
  assert.deepEqual(c.groups,[]);assert.equal(c.groupPresets.length,1);
  c=applySettings(c,addGroup(c,0,start+9000).patch);
  const sceneIds=c.groups[0].items;
  assert.deepEqual(layerStack(c).slice(0,4),sceneIds);
  assert.equal(c.layers['pomodoro-1'].started,0);
  assert.equal(c.layers['video-1'].epoch,start+9000);
  assert.deepEqual(widgetRect(c,'video-1'),box);
  assert.equal(c.widgetFX['video-1'].blur,9);
  assert.deepEqual(c.layerState['video-1'],{name:'演示',locked:true});
  assert.equal(c.showGame,true);
  assert.equal(sceneIds.includes('game'),true);
  assert.throws(()=>addGroup(c,0,start+10000),/透明画布/);
  assert.equal(c.groups.length,1);
  // A group without the singleton canvas can still be placed repeatedly.
  c=applySettings(c,saveGroup(c,sceneIds.filter(id=>id!=='game'),'仅媒体',{}));
  c=applySettings(c,addGroup(c,1,start+10000).patch);
  assert.equal(c.groups.length,2);
  assert.equal(new Set(c.groups.flatMap(k=>k.items)).size,7);
  assert.equal(c.layers['video-2'].epoch,start+10000);
  assert.equal(c.layers['video-1'].epoch,start+9000);
  assert.deepEqual(normalize(JSON.parse(JSON.stringify(c))),c);
  assert.equal(applySettings(c,{scene:'game'}).groups.length,1);
});
test('standalone ignores hidden sources, private names and presets; full backup includes all references',()=>{
  let c=add(add(normalize(),'video',{file:id+'.webm'}),'gif',{file:id+'.gif'});
  c=applySettings(c,{layerState:{'video-1':{name:'<img onerror="x">',hidden:true},'gif-1':{name:'内部编号'}}});
  const list=layerRows(c);
  assert.ok(!list.includes('<img onerror='));
  assert.ok(list.includes('&lt;img'));
  const cfg=standaloneConfig(c);
  assert.deepEqual(mediaRefs(cfg),[id+'.gif']);
  assert.ok(!JSON.stringify(cfg).includes('内部编号'));
  c=applySettings(c,saveGroup(c,['video-1','gif-1'],'备份',{}));
  c=applySettings(c,{layers:{}});
  assert.deepEqual(mediaRefs(c).sort(),[id+'.gif',id+'.webm']);
  assert.deepEqual(mediaRefs(standaloneConfig(c)),[]);
});
test('invalid groups and unknown media are discarded without introducing new layer keys',()=>{
  const c=normalize({layers:{'video-1':{file:'./password'},'gif-1':{file:id+'.gif'}},
    groups:[{id:'set-1',name:'组合',items:['bad','gif-1','gif-1','chat']},
      {id:'set-2',name:'冲突',items:['gif-1','title']},{id:'bad',name:'无效',items:['game','nameTag']}],
    groupPresets:[{name:'不完整',items:[{data:{kind:'bogus'}},{}]}]});
  assert.deepEqual(c.groups,[{id:'set-1',name:'组合',items:['gif-1','chat']}]);
  assert.deepEqual(c.groupPresets,[]);
  assert.equal(c.layers['video-1'],undefined);
});

test('song titles follow the current track independently of the music bar and lyrics',()=>{
  const start=20000,track={title:'曲名 <甲> & 乙',artist:'歌手',position:2,duration:4,stamp:start,playing:true};
  const c=add(normalize({music:false,lyrics:false}),'songtitle');
  const v=c.layers['songtitle-1'];
  assert.equal(v.overflow,'marquee');assert.equal(v.hidePaused,false);
  assert.equal(songTitleText(v,null,start),'');
  assert.equal(songTitleText(v,track,start),track.title);
  assert.equal(songTitleText(v,{...track,title:'下一首',artist:'另一个人'},start),'下一首');
  assert.equal(songTitleText(v,{...track,playing:false},start),track.title);
  assert.equal(songTitleText({...v,hidePaused:true},{...track,playing:false},start),'');
  assert.equal(isPlayingTrack(track,start+1999),true);
  assert.equal(isPlayingTrack(track,start+2000),false);
  assert.equal(songTitleText({...v,hidePaused:true},track,start+2000),'');
  assert.equal(songTitleText({...v,hidePaused:true},{...track,duration:0},start+9000),track.title);
  assert.equal(songTitleText({...v,hidePaused:true},{...track,source:'example'},start+9000),track.title);
  assert.equal(layerRows(c).split('data-act="addLayer" data-item="songtitle"').length,2);
  const inspector=layerInspector(c,'songtitle-1',start);
  for(const label of ['当前播放的歌名','歌名过长时','暂停或播放结束时隐藏','无播放时的文案','文字排版','文字与图层效果'])assert.ok(inspector.includes(label));
  assert.doesNotMatch(inspector,/data-duration|data-layer-prop="text"/);
});
test('song title looks preserve contents, idle behavior and per-layer output selection',()=>{
  let c=add(normalize(),'songtitle',{overflow:'ellipsis',idleText:'空闲',hidePaused:true,fontSize:53});
  const id='songtitle-1';
  c=applySettings(c,saveLook(c,id,'告示'));
  c=add(c,'songtitle',{idleText:'<空>',overflow:'shrink',fontSize:27});
  c=applySettings(c,useLook(c,'songtitle-2',0));
  const second=c.layers['songtitle-2'];
  assert.equal(second.fontSize,53);assert.equal(second.overflow,'shrink');assert.equal(second.hidePaused,false);
  assert.equal(songTitleText(second,null,start),'<空>');assert.match(layerInspector(c,'songtitle-2',start),/&lt;空&gt;/);
  assert.equal('idleText' in c.appearancePresets[0].values,false);
  assert.equal('duration' in second,false);
  const copy=copyComponent(c,id);c=applySettings(c,copy.patch);
  assert.equal(c.layers[copy.id].idleText,'空闲');
  const family=outputParts(new URL(outputLink('https://host.invalid/overlay',['songtitle'])).searchParams.get('parts'));
  for(const key of [id,'songtitle-2',copy.id]){
    assert.ok(includesOutput(c,family,key));assert.equal(includesOutput(c,[id],key),key===id);
    assert.equal(includesOutput(c,[],key),false);
    assert.equal(includesOutput(c,null,key),true);
  }
  assert.equal(includesOutput(c,family,'music'),false);
  assert.equal(includesOutput(c,family,'lyrics'),false);
  assert.deepEqual(outputParts('songtitle-2,songtitle-2,other,songtitle-0'),['songtitle-2']);
  assert.deepEqual(standaloneConfig(c).layers,c.layers);
  const invalid=add(normalize(),'songtitle',{idleText:'xy'.repeat(41),hidePaused:'yes',overflow:'anything'}).layers[id];
  assert.equal(invalid.overflow,'marquee');assert.equal(invalid.idleText.length,60);assert.equal(invalid.hidePaused,false);
});

test('V3.33 widget customization fields validate bounds, copy cleanly and filter medal badges',()=>{
  const rank=cleanExtra('ranking',{showHeader:false,heading:'x'.repeat(40),subtitle:'y'.repeat(30),emptyText:'z'.repeat(60),showRank:false,showUnit:false,squareFace:true,podium:false});
  assert.equal(rank.showHeader,false);assert.equal(rank.heading.length,24);assert.equal(rank.subtitle.length,16);assert.equal(rank.emptyText.length,40);
  assert.equal(rank.showRank,false);assert.equal(rank.showUnit,false);assert.equal(rank.squareFace,true);assert.equal(rank.podium,false);
  const pomo=cleanExtra('pomodoro',{showRound:false,focusLabel:'冲刺\n'.repeat(10),restLabel:'喝水',longLabel:'休息一下'});
  assert.equal(pomo.showRound,false);assert.equal(pomo.focusLabel.length,16);assert.equal(pomo.restLabel,'喝水');assert.equal(pomo.longLabel,'休息一下');
  assert.ok(!pomo.focusLabel.includes('\n'));
  const c=normalize({
    clock24:false,clockSeconds:false,clockDate:true,
    badgeText:'A'.repeat(30),badgeDot:false,badgeDotColor:'#ff3366',
    titleIcon:false,nameDecor:false,
    musicArtist:false,musicWave:false,musicProgress:false,musicHideIdle:true,
    lyricsMode:'sub',lyricsHideIdle:true,lyricsFade:99,lyricsActiveScale:200,lyricsDimOpacity:2,
    chatOrder:'top',chatMinMedal:10,
    cardMinPrice:50,cardMinGift:5,giftVerb:'投喂',guardVerb:'成为了',followText:'点了个关注'
  });
  assert.equal(c.clock24,false);assert.equal(c.clockSeconds,false);assert.equal(c.clockDate,true);
  assert.equal(c.badgeText.length,20);assert.equal(c.badgeDot,false);assert.equal(c.badgeDotColor,'#ff3366');
  assert.equal(c.titleIcon,false);assert.equal(c.nameDecor,false);
  assert.equal(c.musicArtist,false);assert.equal(c.musicWave,false);assert.equal(c.musicProgress,false);assert.equal(c.musicHideIdle,true);
  assert.equal(c.lyricsMode,'sub');assert.equal(c.lyricsHideIdle,true);
  assert.equal(c.lyricsFade,35);assert.equal(c.lyricsActiveScale,145);assert.equal(c.lyricsDimOpacity,10);
  assert.equal(c.chatOrder,'top');assert.equal(c.chatMinMedal,10);
  assert.equal(c.cardMinPrice,50);assert.equal(c.cardMinGift,5);
  assert.equal(c.giftVerb,'投喂');assert.equal(c.guardVerb,'成为了');assert.equal(c.followText,'点了个关注');
  assert.equal(normalize({badgeDotColor:'red'}).badgeDotColor,'');
  assert.equal(normalize({chatOrder:'middle'}).chatOrder,'bottom');
  assert.equal(normalize({lyricsMode:'unknown'}).lyricsMode,'both');
  assert.equal(authorBadges(c,{medal:'蒲瓜',level:5},c),'');
  assert.ok(authorBadges(c,{medal:'蒲瓜',level:12},c).includes('蒲瓜'));
  const badgeCopy=copyComponent(c,'liveBadge');
  const withCopy=applySettings(c,badgeCopy.patch);
  assert.equal(withCopy.layers[badgeCopy.id].options.badgeDotColor,'#ff3366');
  assert.equal(withCopy.layers[badgeCopy.id].options.badgeText.length,20);
  assert.match(layerInspector(c,'clock',start),/24 小时制/);
  assert.match(layerInspector(c,'liveBadge',start),/状态文字/);
  assert.match(layerInspector(c,'music',start),/无播放时隐藏/);
  assert.match(layerInspector(c,'lyrics',start),/上下渐隐范围/);
  assert.match(layerInspector(c,'chat',start),/粉丝牌最低等级/);
  assert.match(layerInspector(c,'cards',start),/SC 最低金额/);
});

test('custom CSS mode sanitizes unsafe rules, scopes output, follows parts and surfaces cardGap in cards inspector',()=>{
  const dirty='</style>@import url("https://evil.test/x.css");.chat{background:url(https://evil.test/a.png);color:#fff;width:expression(alert(1))}';
  const cleaned=cleanCustomCSS(dirty);
  assert.ok(!cleaned.includes('</style'));
  assert.ok(!cleaned.includes('@import'));
  assert.ok(!cleaned.includes('evil.test'));
  assert.ok(!cleaned.includes('expression('));
  assert.ok(cleaned.includes('color:#fff'));
  assert.equal(scopeCSS('opacity:.9;border-radius:20px','.live-stage [data-widget="chat"]'),'.live-stage [data-widget="chat"]{opacity:.9 !important;border-radius:20px !important}');
  assert.equal(scopeCSS('.ev-user b{color:#fff}&.silent{opacity:.5}','.live-stage [data-widget="cards"]'),'.live-stage [data-widget="cards"] .ev-user b{color:#fff !important}.live-stage [data-widget="cards"].silent{opacity:.5 !important}');
  assert.equal(scopeCSS('@keyframes pulse{from{opacity:.5}to{opacity:1}}','.live-stage'),'@keyframes pulse{from{opacity:.5}to{opacity:1}}');
  const c=normalize({cards:true,cardGap:18,customCSS:'.chat{border-radius:28px}',widgetCSS:{cards:'opacity:.95',chat:'.dm-text{letter-spacing:1px}'}});
  assert.equal(c.cardGap,18);
  assert.ok(buildUserCSS(c).includes('.live-stage .chat{border-radius:28px !important}'));
  assert.ok(buildUserCSS(c,['cards']).includes('[data-widget="cards"]{opacity:.95 !important}'));
  assert.ok(!buildUserCSS(c,['cards']).includes('[data-widget="chat"]'));
  const hidden=applySettings(c,{layers:{'text-1':{kind:'text',text:'hi'}},layerState:{'text-1':{hidden:true}},widgetCSS:{'text-1':'color:red'}});
  assert.equal(standaloneConfig(hidden).widgetCSS['text-1'],undefined);
  const insp=layerInspector(c,'cards',start);
  assert.match(insp,/data-setting="cardGap"/);
  assert.match(insp,/data-act="widgetCSS"/);
  assert.match(layerInspector(c,'music',start),/data-setting="pinCover"/);
  const withVinyl=add(c,'vinyl');
  assert.match(layerInspector(withVinyl,'vinyl-1',start),/data-setting="pinCover"/);
});

test('chat bubble mode options sanitize bounds, copy per instance and render inspector controls',()=>{
  const c=normalize({chatRowStyle:'bubble',chatRowBg:'#eef6ff',chatRowAlpha:120,chatRowRadius:99,chatRowGap:-5,chatRowBorder:false,chatRowShadow:false,chatFaceShape:'rounded',chatTagPill:true});
  assert.equal(c.chatRowStyle,'bubble');assert.equal(c.chatRowBg,'#eef6ff');
  assert.equal(c.chatRowAlpha,100);assert.equal(c.chatRowRadius,99);assert.equal(c.chatRowGap,0);
  assert.equal(c.chatRowBorder,false);assert.equal(c.chatRowShadow,false);
  assert.equal(c.chatFaceShape,'rounded');assert.equal(c.chatTagPill,true);
  assert.equal(normalize({chatRowStyle:'invalid',chatFaceShape:'star',chatRowBg:'red'}).chatRowStyle,'flat');
  assert.equal(normalize({chatFaceShape:'star'}).chatFaceShape,'circle');
  assert.equal(normalize({chatRowBg:'red'}).chatRowBg,'');
  const copy=copyComponent(c,'chat');
  const next=applySettings(c,copy.patch);
  assert.equal(next.layers[copy.id].options.chatRowStyle,'bubble');
  assert.equal(next.layers[copy.id].options.chatFaceShape,'rounded');
  const insp=layerInspector(c,'chat',start);
  for(const token of ['data-setting="chatRowStyle"','data-setting="chatRowAlpha"','data-setting="chatRowRadius"','data-setting="chatRowGap"','data-setting="chatFaceShape"','data-setting="chatTagPill"'])assert.ok(insp.includes(token),'missing '+token);
});

test('sticker badges, notice boards and glass square corners validate cleanly',()=>{
  const s=cleanExtra('sticker',{preset:'triple',frame:'pill',motion:'wave',speed:99,label:'别忘三连',accent:'#fb7299'});
  assert.equal(s.preset,'triple');assert.equal(s.speed,12);assert.equal(s.label,'别忘三连');
  const b=cleanExtra('board',{file:id+'.png',fit:'contain',bgAlpha:150,scrim:95,heading:'公告',content:'第一行\n第二行',fontSize:99});
  assert.equal(b.file,id+'.png');assert.equal(b.fit,'contain');assert.equal(b.bgAlpha,100);assert.equal(b.scrim,85);assert.equal(b.fontSize,56);
  const bad=cleanExtra('board',{file:'../secret.png',fit:'zoom'});
  assert.equal(bad.file,'');assert.equal(bad.fit,'cover');
  let c=add(normalize(),'sticker',{preset:'follow'});
  c=add(c,'board',{file:id+'.png',heading:'今日安排'});
  assert.ok(mediaRefs(c).includes(id+'.png'));
  assert.match(layerInspector(c,'sticker-1',start),/data-layer-prop="preset"/);
  assert.match(layerInspector(c,'board-1',start),/data-act="uploadBoardBg"/);
  assert.match(layerInspector(c,'board-1',start),/data-act="setBoardArt"/);
  assert.match(layerInspector(c,'board-1',start),/data-field="s\.outline"/);
  assert.equal(cleanExtra('board',{builtin:'sakura'}).builtin,'sakura');
  assert.equal(cleanExtra('board',{builtin:'unknown'}).builtin,'');
  // Surface radius defaults must match real rendered CSS corners.
  const base=normalize({nameTag:true,gallery:true});
  for(const k of ['chat','music','gallery','nameTag'])assert.equal(widgetSurface(base,k).radius,15,k+' should default to 15px');
  const glassScene=add(base,'glass',{});
  assert.equal(widgetSurface(glassScene,'glass-1').radius,0);
  const imgScene=add(base,'image',{file:id+'.png'});
  assert.equal(widgetSurface(imgScene,'image-1').radius,0);
  // Board text size must stay anchored to canvas unit u and style.fontSize, not box resize.
  const bSmall={setProperty(k,v){this[k]=v}},bLarge={setProperty(k,v){this[k]=v}};
  const bv=cleanExtra('board',{heading:'公告',content:'测试'});
  styleExtra({style:bSmall},bv,{u:1},{w:240,h:150},{fontSize:22,letterSpacing:2});
  styleExtra({style:bLarge},bv,{u:1},{w:960,h:600},{fontSize:22,letterSpacing:2});
  assert.equal(bSmall.fontSize,'1px');
  assert.equal(bLarge.fontSize,'1px');
  assert.equal(bSmall['--ex-type'],'22em');
  assert.equal(bLarge['--ex-type'],'22em');
  assert.equal(bSmall['--ex-ls'],'2px');
  assert.equal(bLarge['--ex-ls'],'2px');
});
test('interactive card avatarFrame validates and widened ranges apply cleanly',async()=>{
  const {cleanCard}=await import('../public/core.mjs');
  assert.equal(cleanCard({avatarFrame:'gold'}).avatarFrame,'gold');
  assert.equal(cleanCard({avatarFrame:'invalid'}).avatarFrame,'');
  const wide=cleanCard({nameSize:120,textSize:120,valueSize:120,iconSize:160,radius:120,border:24,outline:20,rowGap:80,progressSize:24,letterSpacing:60});
  assert.equal(wide.nameSize,120);assert.equal(wide.textSize,120);assert.equal(wide.valueSize,120);
  assert.equal(wide.iconSize,160);assert.equal(wide.radius,120);assert.equal(wide.border,24);
  assert.equal(wide.outline,20);assert.equal(wide.rowGap,80);assert.equal(wide.progressSize,24);assert.equal(wide.letterSpacing,60);
});
