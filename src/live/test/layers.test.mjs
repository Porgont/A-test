import test from 'node:test';
import assert from 'node:assert/strict';
import {normalize,geometry,widgetTypes,widgetRect,widgetValue,fitWidget,layerStack,layerDepth,reorderPatch,createLayer,remainingMs,changeCountdown} from '../public/core.mjs';
import {mediaRefs} from '../public/files.mjs';
import {layerRows,layerInspector} from '../public/layers.mjs';
const add=(c,type,props)=>normalize({...c,...createLayer(c,type,props).patch});
const png='0123456789abcdef0123456789abcdef.png';
test('legacy layers preserve their first-run geometry and new broadcast layers are opt-in',()=>{
  const c=normalize();
  assert.deepEqual(layerStack(c),['music','gallery','chat','avatar','title','nameTag','clock','liveBadge','game']);
  assert.deepEqual(layerStack(normalize({rolling:true,alerts:true,lyrics:true,cards:true,timer:true})),Object.keys(widgetTypes));
  assert.deepEqual(geometry(c).game,{x:20,y:87,w:1440,h:810});
  const old=normalize({widgets:{music:{x:.1,y:.2,w:.35,h:.2,z:1},chat:{x:.4,y:.3,w:.4,h:.4,z:99}}});
  assert.equal(layerStack(old)[0],'chat');assert.equal(layerStack(old).at(-1),'music');
  const before=geometry(old),moved=normalize({...old,...reorderPatch(old,layerStack(old).reverse())});
  assert.deepEqual(geometry(moved),before);
  assert.equal(layerStack(moved)[0],'music');assert(layerDepth(moved,'music')>layerDepth(moved,'title'));
  assert(!moved.widgets.title);assert.equal(moved.widgets.chat.x,old.widgets.chat.x);
  assert.deepEqual(normalize(moved),moved);
});
test('user layers have distinct IDs, clean styles, escaped text and safe asset references',()=>{
  const c=add(add(add(add(normalize(),'text',{text:'<title>" & 字'}),'text',{text:'第二行'}),'glass',{opacity:120,blur:200,color:'url(unsafe)'}),'image',{file:png,aspect:1.5});
  assert.deepEqual(layerStack(c).slice(0,4),['image-1','glass-1','text-2','text-1']);
  assert(!layerInspector(c,'text-1',0).includes('<title>'));assert(layerRows(c).includes('&lt;title&gt;'));
  assert.equal(c.layers['glass-1'].opacity,100);
  assert.equal(c.layers['glass-1'].blur,80);assert.match(c.layers['glass-1'].color,/^#[0-9a-f]{6}$/);
  assert.deepEqual(mediaRefs(c),[png]);
  assert.throws(()=>createLayer(c,'image',{file:'https://not-a-file.invalid'}),/图片/);
  const clean=normalize({...c,layers:{...c.layers,'text-3':{kind:'image',color:'bad',text:'x'.repeat(900)},random:{},'image-7':{file:'../test.png'}},layerOrder:['text-2','text-2','random','prototype','untrusted']});
  assert.equal(clean.layers['text-3'].kind,'text');assert.equal(clean.layers['text-3'].text.length,600);
  assert(!clean.layers['image-7']);assert(!clean.layers.random);
  assert.deepEqual(clean.layerOrder,['text-2']);
  assert.deepEqual(normalize(JSON.parse(JSON.stringify(clean))),clean);
});
test('countdowns start paused, track wall-clock timestamps and pause, resume, reset, end and restart independently',()=>{
  const c=add(add(normalize(),'countdown',{duration:12}),'countdown',{duration:70});
  let v=c.layers['countdown-1'];
  assert.equal(remainingMs(v,10),12000);
  v=changeCountdown(v,'toggle',1000);
  assert.equal(remainingMs(v,2134),10866);
  const saved=normalize({...c,layers:{...c.layers,'countdown-1':v}});
  v=changeCountdown(saved.layers['countdown-1'],'toggle',2300);
  assert.equal(remainingMs(v,34000),10700);
  v=changeCountdown(v,'toggle',34000);
  assert.equal(remainingMs(v,45000),0);assert.equal(remainingMs(c.layers['countdown-2'],45000),70000);
  v=changeCountdown(v,'toggle',47000);assert.equal(remainingMs(v,48000),11000);
  v=changeCountdown(v,'reset',48000);assert.equal(v.deadline,0);assert.equal(v.remaining,12000);
  v=changeCountdown(v,'duration',48000,3600);assert.equal(v.remaining,3600000);
  for(const n of [0,Infinity,NaN,-1,360000])assert.throws(()=>changeCountdown(v,'duration',48000,n));
  assert.equal(geometry(c).game.w,1440);
});
test('image aspect stays locked from all eight handles and across portrait, square and 4K layouts',()=>{
  for(const aspect of [.5,9/16,1,16/9,3.5]){
    const c=add(normalize(),'image',{file:png,aspect}),g=geometry(c),id='image-1';
    assert(c.layers[id].lock);
    for(const edge of ['w','e','n','s','nw','ne','sw','se']){
      const r=fitWidget(id,{x:200,y:100,w:650,h:315},g,edge,c);
      assert(Math.abs(r.w-r.h*aspect)<1+aspect);
      if(edge.includes('w'))assert.equal(r.x+r.w,850);
      if(edge.includes('n'))assert.equal(r.y+r.h,415);
      const widgets={[id]:widgetValue(r,g)};
      // A drag, save or reload must not shrink a rounded image by another pixel.
      assert.deepEqual(widgetRect({...c,widgets},id,g),r);
      for(const canvas of ['16:9','4:3','1:1','9:16']){
        const next=normalize({...c,widgets,canvas,height:2160}),dim=geometry(next),a=widgetRect(next,id);
        assert(a.x>=0&&a.y>=0&&a.x+a.w<=dim.w&&a.y+a.h<=dim.h);
        assert(Math.abs(a.w-a.h*aspect)<1+aspect);
      }
    }
  }
  const unlocked=add(normalize(),'image',{file:png,aspect:1,lock:false});
  const box={x:280,y:177,w:322,h:111};
  assert.deepEqual(fitWidget('image-1',box,geometry(unlocked),'e',unlocked),box);
});
test('layer removal discards its visible order, position and file without affecting unrelated layers',()=>{
  const c=add(add(normalize(),'text'),'image',{file:png});
  const widgets={'image-1':{x:.4,y:.4,w:.3,h:.3,z:21}};
  const next=normalize({...c,widgets,layers:{'text-1':c.layers['text-1']}});
  assert(!layerStack(next).includes('image-1'));assert(!next.widgets['image-1']);assert(!next.layerOrder.includes('image-1'));
  assert.deepEqual(mediaRefs(next),[]);
  assert.equal(layerStack(next)[0],'text-1');
});
