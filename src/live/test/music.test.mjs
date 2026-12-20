import test from 'node:test';
import assert from 'node:assert/strict';
import {Music,clockSample,matchTrack,search,enrich} from '../lib/music.mjs';
import {Playback,manualEntry,checkLyricsTarget} from '../public/playback.mjs';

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
test('manual timing only reuses lyrics and art for the same song, artist and known length',()=>{
  const t={title:'同名',artist:'甲',duration:134.68,lyrics:'[00:01]甲',cover:'https://y.gtimg.cn/a.jpg'};
  const input={title:'同名',artist:'甲',duration:134,position:2};
  for(const patch of [{},{duration:0}]){
    const row=manualEntry({...input,...patch},t);
    assert.equal(row.cover,t.cover);assert.equal(row.lyrics,t.lyrics);
  }
  for(const patch of [{artist:'乙'},{artist:''},{duration:159},{title:'新曲'}]){
    const row=manualEntry({...input,...patch},t);
    assert.equal(row.cover,'');assert.equal(row.lyrics,'');
  }
  assert.equal(manualEntry(input,null,'[00:02]暂存').lyrics,'[00:02]暂存');
});
test('manual playback rejects stale lyric edits across clear and same-title reloads, but allows seeks',()=>{
  const p=new Playback(()=>{}),input={title:'同名',artist:'甲',duration:120};
  p.manual(input);
  const first=p.view().track.playId;
  assert.throws(()=>checkLyricsTarget(p.track,null),{status:409});
  p.control('seek',24);
  p.control('lyrics','[00:01]甲',first);
  assert.equal(p.track.lyrics,'[00:01]甲');
  p.clear();
  assert.throws(()=>p.control('lyrics','',first),{status:409});
  p.manual({...input,playId:first});
  assert.notEqual(p.view().track.playId,first);
  assert.throws(()=>p.control('lyrics','[00:01]过期',first),{status:409});
  assert.equal(p.track.lyrics,'');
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

const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(predicate){
  const stop=Date.now()+2000;
  while(!predicate()){
    if(Date.now()>stop)assert.fail('music state did not settle');
    await wait(5);
  }
}
const sample={source:'qq',title:'第一首',artist:'甲',kind:'smtc',rate:1,playing:true,updated:5000,duration:254,position:182};
const second={...sample,title:'难却 (浅影版)',artist:'浅影阿/汐音社',position:0,updated:6000};
const hit={lyrics:'[00:02]第二首',cover:'https://y.gtimg.cn/demo.jpg',duration:196};
test('switch: new caption with old duration retries as soon as Windows reports the actual length',async()=>{
  const seen=[],svc=new Music(()=>{},{delays:[0,60000],resolve:async q=>{
    seen.push([q.title,q.duration]);
    return q.duration===196?hit:null;
  }});
  svc.mode='qq';svc.accept(sample,5000);svc.accept(second,6000);
  await until(()=>svc.status.includes('重试'));
  svc.accept({...second,duration:196,position:2,updated:8000},8000);
  await until(()=>svc.track.lyrics===hit.lyrics);
  assert.equal(svc.track.cover,hit.cover);assert.equal(svc.track.position,2);
  assert.deepEqual(seen,[[second.title,254],[second.title,196]]);
  for(let i=1;i<6;i++)svc.accept({...second,duration:196,position:i+2,updated:8000+i*1000},8000+i*1000);
  await wait(15);assert.equal(seen.length,2);svc.clear();
});
test('replace an initially complete but incompatible version when the player corrects its length',async()=>{
  const queries=[];
  const svc=new Music(()=>{},{delays:[0],resolve:async (q,opts)=>{
    queries.push([q.duration,opts.fresh]);
    return q.duration===196?hit:{lyrics:'[00:01]其他版本',cover:'https://y.gtimg.cn/wrong.jpg',duration:254};
  }});
  svc.mode='both';svc.accept(second,6000);
  await until(()=>svc.track.lyrics.includes('其他版本'));
  svc.accept({...second,position:1,updated:7000,duration:196},7000);
  assert.equal(svc.track.lyrics,'');assert.equal(svc.track.cover,'');
  await until(()=>svc.track.lyrics===hit.lyrics);
  assert.equal(svc.track.cover,hit.cover);assert.deepEqual(queries,[[254,false],[196,true]]);
  svc.accept({...second,position:2,updated:8000,duration:198},8000);
  await wait(20);assert.equal(queries.length,2);
  svc.clear();
});
test('switch: ignore stale SMTC positions and late callbacks during rapid skips',async()=>{
  const pending=[];
  const svc=new Music(()=>{},{delays:[0],resolve:(track,opts,show)=>new Promise(done=>pending.push({done,opts,show}))});
  svc.mode='both';svc.accept(sample,5000);await until(()=>pending.length===1);
  svc.accept({...sample,title:'第二首'},6100);
  assert.equal(svc.track.position,0);assert.equal(svc.track.duration,0);
  await until(()=>pending.length===2);svc.accept({...second,title:'第三首',duration:196},7000);
  await until(()=>pending.length===3);
  pending[2].done(hit);await until(()=>svc.track.cover===hit.cover);
  for(const p of pending.slice(0,2)){
    assert(p.opts.signal.aborted);p.show('https://y.gtimg.cn/old.jpg');p.done({cover:'https://y.gtimg.cn/old.jpg',lyrics:'旧歌'});
  }
  await wait(10);assert.equal(svc.track.cover,hit.cover);assert.equal(svc.track.lyrics,hit.lyrics);
  svc.clear();
});
test('retry an empty search without caching the miss; do not discard QQ cover while lyrics are unavailable',async t=>{
  let searches=0,queries=0;
  t.mock.method(globalThis,'fetch',async url=>{
    if(url.includes('client_search')){
      searches++;
      return Response.json({code:0,data:{song:{list:searches<3?[]:[{songmid:'newb18',songname:second.title,albummid:'img18',
        singer:[{name:'浅影阿'},{name:'汐音社'}],interval:196}]}}});
    }
    queries++;
    if(queries===1)throw Error('temporary failure');
    return Response.json({code:0,retcode:0,lyric:hit.lyrics});
  });
  const frames=[],svc=new Music(e=>frames.push(e),{delays:[0,3,4]});
  svc.mode='both';svc.accept({...second,duration:196},6000);
  await until(()=>svc.track.lyrics===hit.lyrics);
  assert(frames.some(row=>row.track?.cover&&!row.track.lyrics));
  assert(svc.track.cover.includes('img18'));assert.equal(queries,2);svc.clear();
});
test('manual lyrics, disabled online matching, and stop all prevent automatic replacement',async()=>{
  let calls=0;
  const svc=new Music(()=>{},{delays:[0,12,15],resolve:async()=>{calls++;return null}});
  svc.mode='netease';svc.accept({...sample,source:'netease'},5000);
  await until(()=>calls===1);svc.control('lyrics','[00:01]保留');
  svc.accept({...sample,source:'netease',duration:240},6000);
  await wait(35);assert.equal(calls,1);assert.equal(svc.track.lyrics,'[00:01]保留');
  svc.lookup=false;svc.accept(second,6000);await wait(10);assert.equal(calls,1);
  svc.lookup=true;svc.accept(sample,6300);await until(()=>calls===2);svc.clear();
  await wait(35);assert.equal(calls,2);assert.equal(svc.track,null);
});
test('do not poll a lyric service forever for an instrumental',async()=>{
  let requests=0;
  const svc=new Music(()=>{},{delays:[0,3,5],resolve:async()=>{requests++;return {...hit,lyrics:''}}});
  svc.accept({...second,duration:196},6000);
  await until(()=>svc.status.includes('未匹配到歌词'));
  await wait(15);assert.equal(requests,3);assert.equal(svc.track.cover,hit.cover);svc.clear();
});

test('stale LRC edits cannot cancel automatic matching after a player changes songs',async()=>{
  let release,signal;
  const m=new Music(()=>{},{delays:[0],resolve:(q,opts)=>new Promise(done=>{release=done;signal=opts.signal})});
  m.mode='qq';m.accept(sample,5000);
  const old=m.view().track.playId;
  m.accept({...second,duration:hit.duration},6000);
  const current=m.view().track.playId;
  await until(()=>release);
  assert.throws(()=>m.control('lyrics','[00:01]旧歌',old),{status:409});
  assert.equal(signal.aborted,false);
  assert.equal(m.customLyrics,false);
  release(hit);
  await until(()=>m.track.lyrics===hit.lyrics);
  m.accept({...second,duration:hit.duration,updated:7000,position:1},7000);
  assert.equal(m.view().track.playId,current);
  m.control('lyrics','[00:01]修订',current);
  assert.equal(m.track.lyrics,'[00:01]修订');assert.equal(m.track.cover,hit.cover);
  m.clear();
});
