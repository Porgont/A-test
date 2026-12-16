import test from 'node:test';
import assert from 'node:assert/strict';
import {Music,clockSample,matchTrack,search,enrich} from '../lib/music.mjs';

test('Windows timeline including pause, seek and rate',()=>{
  const row={kind:'smtc',playing:true,rate:1,position:14,duration:204,updated:90000};
  const t=clockSample(row,null,92000);assert.equal(t.position,16);assert.equal(t.timing,'smtc');
  const pause=clockSample({...row,position:17,playing:false,updated:93000},t,94000);
  assert.equal(pause.position,17);assert.equal(pause.playing,false);
  const seek=clockSample({...row,position:85,updated:97000,rate:2},pause,98000);assert.equal(seek.position,87);
});
test('zero or missing Windows position uses timer and freezes on pause',()=>{
  const row={kind:'smtc',playing:true,rate:0,position:0,duration:0,updated:-11644473600000};
  let t=clockSample(row,null,10000);assert.equal(t.position,0);assert.equal(t.timing,'timer');
  t=clockSample(row,t,17000);assert.equal(t.position,7);
  t=clockSample({...row,playing:false},t,18000);assert.equal(t.position,8);
  t=clockSample({...row,playing:false},t,25000);assert.equal(t.position,8);
  t=clockSample(row,t,28000);assert.equal(t.position,8);
  t=clockSample(row,t,30000);assert.equal(t.position,10);
});
test('client track change resets timer, manual playback can seek and reset',()=>{
  const svc=new Music(()=>{});svc.lookup=false;svc.mode='qq';
  const row={source:'qq',kind:'title',playing:true,title:'今天',artist:'A'};
  svc.accept(row,100000);svc.accept(row,103500);assert.equal(svc.track.position,3.5);
  svc.accept({...row,title:'明天'},105000);assert.equal(svc.track.position,0);
  svc.manual({title:'手动',position:3,duration:10,playing:false});svc.control('seek',11);
  assert.equal(svc.track.position,10);svc.control('play');assert.equal(svc.track.position,0);
  svc.control('lyrics','[00:02]嗨');assert.equal(svc.track.lyrics,'[00:02]嗨');
  svc.control('reset');assert.equal(svc.track.position,0);svc.clear();assert.equal(svc.track,null);
});
test('song matching avoids wrong artists and versions',()=>{
  const track={title:'Test Song',artist:'A + B',duration:180};
  const item={...track,title:'test song'};
  const list=[{...track,title:'Test Song (live)'},{...track,artist:'Other'},{...track,duration:323},item];
  assert.equal(matchTrack(list,track),item);assert.equal(matchTrack(list.slice(0,3),track),undefined);
});
test('both providers parse metadata and timed lyrics without needing network access',async t=>{
  t.mock.method(globalThis,'fetch',async url=>{
    const path=new URL(url);
    let data;
    if(path.pathname.includes('search/get'))data={code:200,result:{songs:[{name:'风',id:1,duration:88000,artists:[{name:'A'}],album:{name:'海'}}]}};
    if(path.pathname.includes('song/detail'))data={code:200,songs:[{album:{picUrl:'https://p1.music.126.net/demo.jpg'}}]};
    if(path.pathname.includes('song/lyric'))data={code:200,lrc:{lyric:'[00:01]风'}};
    if(path.pathname.includes('client_search'))data={code:0,data:{song:{list:[{songmid:'abc123',songname:'风',albumname:'海',albummid:'abc321',singer:[{name:'A'}],interval:88}]}}};
    if(path.pathname.includes('query_lyric'))data={code:0,retcode:0,lyric:'[00:01]风&#10;'};
    assert.ok(data);return Response.json(data);
  });
  for(const provider of ['netease','qq']){
    const [song]=await search(provider,'风');
    assert.equal(song.title,'风');assert.equal(song.duration,88);
    const m=await enrich(song);assert.equal(m.lyrics.trim(),'[00:01]风');assert.match(m.cover,/^https:\/\//);
  }
  await assert.rejects(()=>enrich({id:'../../',source:'qq'}));
});
