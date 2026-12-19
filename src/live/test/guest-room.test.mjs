import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {Bili,getRoom,guestConnection,pack,fromEvent,publicMessage,historyMessage,messageForScreen} from '../lib/bili.mjs';
import {normalize,chatProfile} from '../public/core.mjs';

const face='https://i1.hdslb.com/bfs/face/avatar-test.jpg';
const hosts=['a','b'].map(n=>({host:n+'.chat.bilibili.com',wss_port:443}));
const params={token:'public-test',host_server_list:hosts};
const ok=data=>Response.json({code:0,data});

test('PC guest config uses the canonical room, platform hosts and anonymous socket auth',async t=>{
  const paths=[];
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    paths.push(new URL(url).pathname+new URL(url).search);
    assert.equal(init.headers.Cookie,undefined);
    assert.equal(init.redirect,'error');
    return ok({...params,host_server_list:[{host:'bilibili.com.example.org',wss_port:443},...hosts]});
  });
  const guest=await guestConnection('321');
  assert.equal(guest.url,'wss://a.chat.bilibili.com:443/sub');
  assert.deepEqual(JSON.parse(guest.auth),{uid:0,roomid:321,protover:3,platform:'web',type:2,key:params.token});
  assert.deepEqual(paths,['/room/v1/Danmu/getConf?room_id=321&platform=pc&player=web']);
  assert.equal((await guestConnection('321',undefined,1)).url,'wss://b.chat.bilibili.com:443/sub');
});

test('invalid guest parameters fall back to web config, never to an arbitrary endpoint',async t=>{
  let valid=true;
  t.mock.method(globalThis,'fetch',async url=>url.includes('getConf')?ok({...params,token:''}):
    ok({host_list:valid?hosts:[{host:'a.chat.bilibili.com/path',wss_port:443},{host:'a.chat.bilibili.com',wss_port:65536}],token:'alternate'}));
  assert.equal(JSON.parse((await guestConnection('77')).auth).key,'alternate');
  valid=false;
  await assert.rejects(guestConnection('77'),/没有提供/);
});

test('rooms with restricted access never start a public connection',async t=>{
  let flag;
  t.mock.method(globalThis,'fetch',async()=>ok({room_id:123,live_status:1,[flag]:true}));
  for(flag of ['encrypted','is_locked','is_hidden'])await assert.rejects(getRoom('123'),/访客/);
});

test('guest messages keep only a supplied public name and display badges',()=>{
  const meta=[];
  meta[15]={id_str:'x1',user:{base:{face,name:'新朋友'},medal:{name:'星光',level:8},guard:{level:3},origin_info:{name:'private'}}};
  const row=publicMessage({cmd:'DANMU_MSG:4:0:2',info:[meta,'第一条',[999,'来客',1]],data:null});
  assert.deepEqual(row,{key:'live:x1',text:'第一条',user:'来客',profile:{face,medal:'星光',level:8,guard:3,admin:true}});
  meta[15].user.anon={is_anon:1};
  assert.equal(publicMessage({cmd:'DANMU_MSG',info:[meta,'匿名',[0,'匿名观众']]}).profile,undefined);
  assert.equal(publicMessage({cmd:'OTHER',info:[meta,'不是弹幕']}),undefined);
  const info=[[],'文字',[0,'小星'],[17,'蒲瓜']];
  info[7]=2;
  assert.deepEqual(publicMessage({cmd:'DANMU_MSG',info}).profile,{medal:'蒲瓜',level:17,guard:2});
});

test('open-platform, recent and relay data respect badge visibility and filter untrusted portraits',()=>{
  const data={uname:'测试',msg:'hello',uface:face,fans_medal_name:'青空',fans_medal_level:5,guard_level:1,title_name:'主播'};
  const row=fromEvent({cmd:'LIVE_OPEN_PLATFORM_DM',data:{...data,fans_medal_wearing_status:false}});
  assert.deepEqual(row.profile,{face,guard:1,title:'主播'});
  assert.deepEqual(historyMessage({...data,uface:'http://i1.hdslb.com/bfs/face/avatar-test.jpg?tracking=1'}).profile,
    {face,medal:'青空',level:5,guard:1,title:'主播'});
  assert.equal(historyMessage({nickname:'访客',text:'hello',origin_info:{face}}).profile,undefined);
  for(const url of ['data:image/svg+xml,test','https://safe@i0.hdslb.com/bfs/face/test.jpg','https://i1.hdslb.com/bfs/face/../a.jpg',
    'https://i2.hdslb.com/bfs/face/noface.jpg','https://i0.hdslb.com.example.org/bfs/face/test.jpg','https://127.0.0.1/a.jpg']){
    assert.deepEqual(chatProfile({face:url,guard:42,admin:'yes',level:5,title:'title-11'}),{});
  }
  const shown=messageForScreen({...row,uid:123,profile:{...row.profile,uid:42,raw:'untrusted'}});
  assert.deepEqual(shown.profile,row.profile);
  assert.equal(shown.uid,undefined);
  for(const flag of ['showFaces','showMedals','showTitles']){
    assert.equal(normalize({})[flag],true);
    assert.equal(normalize({[flag]:false})[flag],false);
  }
});

// Give the room service realistic WSS packets and deterministic time. Never contact Bilibili.
function fixture(t,{live=false,history=()=>ok({room:[]})}={}){
  const sockets=[],received=[],calls=[];
  const b=new Bili(()=>{},rows=>received.push(...rows),()=>{});
  t.mock.timers.enable({apis:['setTimeout']});
  t.mock.method(globalThis,'fetch',async url=>{
    const name=new URL(url).pathname.split('/').at(-1);calls.push(name);
    if(name==='room_init')return ok({room_id:97531,short_id:55,live_status:live?1:0});
    if(name==='getConf')return ok(params);
    if(name==='gethistory')return history();
    throw Error('Unexpected endpoint');
  });
  const real=globalThis.WebSocket;
  globalThis.WebSocket=class{
    static OPEN=1;
    constructor(url){sockets.push(this);this.url=url;this.sent=[];this.readyState=1}
    send(buf){this.sent.push(buf)}
    close(){this.closed=true}
    receive(op,payload){
      const pkt=pack(op,JSON.stringify(payload));
      this.onmessage({data:pkt.buffer.slice(pkt.byteOffset,pkt.byteOffset+pkt.length)});
    }
    auth(){this.onopen();this.receive(8,{code:0})}
  };
  t.after(async()=>{await b.stop();globalThis.WebSocket=real});
  return {b,sockets,calls,received,goLive:()=>live=true,tick:async ms=>{t.mock.timers.tick(ms);await delay(0)}};
}
test('waiting for broadcast avoids new socket attempts until live, then reconnects with the next server',async t=>{
  const {b,sockets,calls,goLive,tick,received}=fixture(t);
  await b.switchTo({mode:'public',room:'55'});goLive();
  await tick(59999);
  assert.deepEqual(calls,['room_init']);assert.equal(b.info.state,'waiting');
  await tick(1);
  const first=sockets[0];first.auth();
  assert.equal(JSON.parse(first.sent[0].subarray(16)).roomid,97531);
  assert.equal(b.info.source,'socket');
  first.onclose();await tick(3999);assert.equal(sockets.length,1);
  await tick(1);
  const second=sockets[1];assert.notEqual(first.url,second.url);second.auth();
  first.receive(5,{cmd:'DANMU_MSG',data:{msg:'过期'}});
  second.receive(5,{cmd:'DANMU_MSG',data:{msg:'新消息',uface:face}});
  await tick(130);assert.deepEqual(received.map(v=>v.text),['新消息']);assert.equal(received[0].profile.face,face);
  assert.ok(!JSON.stringify(b.info).includes(params.token));
  await b.switchTo({mode:'relay'});await tick(120000);
  assert.ok(second.closed);assert.equal(b.jobs.size,0);assert.equal(sockets.length,2);
});

test('silent but healthy room explains the wait and recovers on the first live message',async t=>{
  const {b,sockets,tick}=fixture(t,{live:true});
  await b.switchTo({mode:'public',room:'55'});
  const ws=sockets[0];ws.auth();
  for(let i=0;i<3;i++){ws.receive(3,{});await tick(20000)}
  assert.equal(b.info.state,'waiting');assert.match(b.info.note,/网页转发/);
  ws.receive(5,{cmd:'DANMU_MSG',data:{msg:'来了'}});
  await tick(130);assert.equal(b.info.state,'online');assert.equal(b.info.received,1);
});

test('a late recent-list response cannot resurrect chat after broadcast end',async t=>{
  let release;
  const {b,sockets,calls,received,tick}=fixture(t,{live:true,history:()=>new Promise(resolve=>{release=resolve})});
  const start=b.switchTo({mode:'public',room:'55',history:true});
  await delay(0);sockets[0].auth();
  sockets[0].receive(5,{cmd:'PREPARING'});
  release(ok({room:[{text:'过期历史',nickname:'观众'}]}));await start;
  await tick(59999);
  assert.deepEqual(received,[]);assert.equal(b.info.state,'waiting');
  assert.equal(calls.filter(x=>x==='gethistory').length,1);
  await tick(1);
  assert.equal(sockets.length,2);assert.ok(sockets[0].closed);
  sockets[1].auth();release(ok({room:[]}));await tick(1);
  assert.equal(b.info.source,'socket');
});
