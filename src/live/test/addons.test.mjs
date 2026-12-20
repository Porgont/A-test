import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalize,applySettings,createLayer,copyComponent,widgetRect,widgetValue,layerStack,saveLook,useLook,combineGroup,saveGroup,addGroup,batchPlacement,translateBoxes,geometry,outputParts} from '../public/core.mjs';
import {layerInspector,layerRows} from '../public/layers.mjs';
import {cleanExtra,clipMs,changeClip,tomatoAt,changeTomato,InteractionBoard,extraTypes} from '../public/widgets.mjs';
import {mediaRefs,standaloneConfig} from '../public/files.mjs';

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
  assert.equal(layerRows(c).match(/data-act="addLayer"/g).length,24);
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
  assert.equal(regrouped.groups.length,1);
  assert.equal(regrouped.groups[0].name,'新组合');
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
  c=applySettings(c,addGroup(c,0,start+10000).patch);
  assert.equal(c.groups.length,2);
  assert.equal(new Set(c.groups.flatMap(k=>k.items)).size,8);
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
