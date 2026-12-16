import test from 'node:test';
import assert from 'node:assert/strict';
import {defaults,resolution,geometry,normalize,canvases,ratios,fmt,parseTime,parseLrc,lyricAt,esc,validCover,progress,slideSize} from '../public/core.mjs';

test('custom images, crop ranges and gallery aperture match the output',()=>{
  const id='b'.repeat(32)+'.png',old='c'.repeat(32)+'.gif';
  const c=normalize({galleryItems:[id],imageSlots:{cover:id,logo:'bad.png',unknown:id},
    imageCrops:{cover:{x:-1,y:1.4,z:9},[id]:{x:.27,y:.12,z:1.2},[old]:{x:.8,y:.8,z:2},frame:{x:'0.4',y:1,z:4}}});
  assert.equal(c.useArt,false);
  assert.deepEqual(c.imageSlots,{cover:id});
  assert.deepEqual(c.imageCrops,{cover:{x:0,y:1,z:6},[id]:{x:.27,y:.12,z:1.2}});
  assert.deepEqual(slideSize(c),{w:359,h:136});
  assert.deepEqual(slideSize({...c,height:2160}),{w:718,h:272});
  assert.deepEqual(slideSize({...c,music:false}),{w:1432,h:136});
});

test('default OBS coordinates and UHD',()=>{
  assert.deepEqual(geometry(defaults).game,{x:20,y:87,w:1440,h:810});
  for(const height of [720,1080,1440,2160]){
    const {w,h}=geometry({...defaults,height}).game;
    assert.equal(w,height*4/3);assert.equal(h,height*3/4);
  }
  assert.deepEqual(geometry({...defaults,height:2160}).game,{x:40,y:174,w:2880,h:1620});
  assert.deepEqual(resolution({...defaults,height:2160}),{w:3840,h:2160});
  assert.deepEqual(resolution({...defaults,height:2160,canvas:'9:16'}),{w:2160,h:3840});
  assert.deepEqual(resolution({...defaults,canvas:'custom',customW:1512,customH:982}),{w:1512,h:982});
});
test('aperture stays in bounds and avoids sidebar across independent ratios, UHD, vertical and square canvases',()=>{
  function within(r,g){
    assert.ok(r.x>=0&&r.y>=0&&r.w>0&&r.h>0&&r.x+r.w<=g.w&&r.y+r.h<=g.h,JSON.stringify(r));
  }
  const separate=(a,b)=>a.x>=b.x+b.w||a.y>=b.y+b.h||b.x>=a.x+a.w||b.y>=a.y+a.h;
  for(const canvas of canvases)for(const gameRatio of ratios)for(const height of [720,1080,1440,2160])
  for(const layout of ['right','left','solo'])for(const chat of [true,false])for(const avatar of ['default','none','obs'])
  for(const music of [true,false]){
    const c={...defaults,canvas,gameRatio,height,layout,chat,avatar,music,gallery:music,padding:music?40:8,sideSize:music?32:17};
    const g=geometry(c);within(g.game,g);within(g.top,g);
    const [a,b]=(gameRatio==='custom'?'16:9':gameRatio).split(':').map(Number);
    assert.ok(Math.abs(g.game.w*b-g.game.h*a)<=Math.max(a,b));
    assert.ok(separate(g.top,g.game));
    if(music){within(g.foot,g);assert.ok(separate(g.foot,g.game))}
    if(g.hasSide&&chat){within(g.chat,g);assert.ok(separate(g.chat,g.game))}
    if(g.hasSide&&avatar!=='none'){within(g.avatar,g);assert.ok(separate(g.avatar,g.game))}
    if(g.hasSide&&chat&&avatar!=='none')assert.ok(separate(g.avatar,g.chat));
  }
});
test('empty gallery and hidden music reclaim the footer',()=>{
  const blank=geometry({...defaults,music:false,gallery:true,galleryItems:[]});
  assert.equal(blank.foot.h,0);
});
test('configuration and displayed text are constrained to the supported schema',()=>{
  const c=normalize({skin:'bad',height:360,zoom:-10,unknown:'test',title:'a'.repeat(130),glass:999,chat:'true',avatar:'file',avatarFile:'../bad.jpg',
    galleryItems:['art:2','art:2','../secret','/img/photo','javascript:test','<svg>'],accent:'red;}'});
  assert.equal(c.height,1080);assert.equal(c.skin,'ice');assert.equal(c.zoom,30);assert.equal(c.avatar,'default');
  assert.equal(c.title.length,80);assert.equal(c.glass,100);assert.deepEqual(c.galleryItems,['art:2']);
  assert.ok(!('unknown'in c));assert.equal(c.accent,'');
  assert.equal(esc('<b>" &'), '&lt;b&gt;&quot; &amp;');
  assert.equal(validCover('https://y.gtimg.cn/music/a.jpg'),true);assert.equal(validCover('https://y.gtimg.cn.evil.example/a.jpg'),false);
});
test('LRC offsets, multiple timestamps per line, blank interludes and fractions',()=>{
  const lines=parseLrc('[ar:测试]\n[offset:100]\n[00:01.2][00:04.200]海风\n[00:03.00]\n[01:20:50]下一行');
  assert.equal(lines.length,4);
  assert.equal(lyricAt(lines,1),'');assert.equal(lyricAt(lines,1.15),'海风');
  assert.equal(lyricAt(lines,3.4),'');assert.equal(lyricAt(lines,4.11),'海风');assert.equal(lyricAt(lines,80.41),'下一行');
  assert.equal(parseLrc('unlabeled').length,0);
  assert.equal(parseTime('01:02:03.5'),3723.5);assert.equal(fmt(3723.51),'01:02:03');
  assert.equal(parseTime('1：59'),119);assert.ok(Number.isNaN(parseTime('a:b')));
});
test('timer interpolates, pauses and clamps locally without repeated network calls',()=>{
  const t={position:34.5,duration:100,playing:true,stamp:1000};
  assert.equal(progress(t,2250),35.75);assert.equal(progress({...t,playing:false},2250),34.5);
  assert.equal(progress(t,1000000),100);
});



test('gallery switches at an agreed time and can be pinned across devices',async()=>{
  const {slideIndex}=await import('../public/core.mjs');
  const c={...defaults,galleryIndex:1,galleryEpoch:1000,seconds:4};
  assert.equal(slideIndex(c,1000),1);
  assert.equal(slideIndex(c,5000),2);
  assert.equal(slideIndex(c,13000),0);
  assert.equal(slideIndex({...c,galleryPause:true},20000),1);
  assert.equal(slideIndex({...c,galleryItems:[]},20000),0);
});
