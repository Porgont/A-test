import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,createHmac} from 'node:crypto';
import {deflateSync,brotliCompressSync} from 'node:zlib';
import {Bili,fromEvent,roomNumber,sign,pack,unpack,historyMessage,publicMessage,guestConnection,getRecent} from '../lib/bili.mjs';
import {setTimeout as delay} from 'node:timers/promises';

test('only numeric room ids or Bilibili live URLs are accepted',()=>{
  assert.equal(roomNumber('1234'),'1234');assert.equal(roomNumber('https://live.bilibili.com/456?share=foo'),'456');
  assert.equal(roomNumber('https://live.bilibili.com/blanc/9876'),'9876');
  assert.equal(roomNumber('live.bilibili.com/9876?spm_id_from=test'),'9876');
  assert.equal(roomNumber('https://live.bilibili.com/h5/1234/'),'1234');
  assert.equal(roomNumber('https://live.bilibili.com/room/1234/'),'1234');
  assert.throws(()=>roomNumber('https://live.bilibili.com.invalid/456'));
  for(const input of ['','-3','https://example.com/333','abc','0'])assert.throws(()=>roomNumber(input));
});
test('signature matches canonical headers, content digest and SHA256',()=>{
  const body='{"game_id":"test"}',k={key:'test',secret:'key'};
  const h=sign(body,k,'nonce',1234567);
  assert.equal(h['x-bili-content-md5'],createHash('md5').update(body).digest('hex'));
  const message=Object.keys(h).filter(n=>n.startsWith('x-bili-')).sort().map(n=>n+':'+h[n]).join('\n');
  assert.equal(h.Authorization,createHmac('sha256','key').update(message).digest('hex'));
  assert.ok(!JSON.stringify(h).includes('"secret"'));
});
test('single, concatenated, zlib, brotli and malformed frames',()=>{
  const event={cmd:'LIVE_OPEN_PLATFORM_DM',data:{uname:'小星',msg:'hello',msg_id:'a1'}};
  const data=Buffer.concat([pack(5,JSON.stringify(event)),pack(3,Buffer.alloc(4)),pack(8,'{"code":0}')]);
  for(const version of [1,2,3]){
    const raw=version===1?data:pack(5,version===2?deflateSync(data):brotliCompressSync(data));
    if(version!==1)raw.writeUInt16BE(version,6);
    const frames=unpack(raw);
    assert.deepEqual(frames.map(p=>p.op),[5,3,8]);
    assert.deepEqual(fromEvent(frames[0].body),{user:'小星',key:'a1',text:'hello'});
  }
  assert.equal(unpack(Buffer.alloc(100)).length,0);assert.equal(unpack(data.subarray(0,15)).length,0);
  assert.equal(fromEvent({cmd:'LIVE_OPEN_PLATFORM_SEND_GIFT',data:{gift_name:'花',gift_num:3}}).type,'gift');
  assert.equal(fromEvent({cmd:'LIVE_OPEN_PLATFORM_SUPER_CHAT',data:{message:'hi'}}).text,'hi');
});
test('room mode resolves short ID, deduplicates messages and clears the timer',async t=>{
  const rows=[{nickname:'test',text:'new',timeline:'now'}];let seen=[];
  t.mock.method(globalThis,'fetch',async url=>Response.json({code:0,data:url.includes('room_init')?{room_id:87654,live_status:1}:{room:rows}}));
  const service=new Bili(()=>{},messages=>seen.push(...messages),()=>{});
  t.after(()=>service.stop());
  await service.switchTo({mode:'public',room:'10',history:true});
  assert.equal(service.info.room,'87654');service.enqueue(historyMessage(rows[0]));
  await delay(160);assert.equal(seen.length,1);
  await service.stop();assert.equal(service.jobs.size,0);
});
test('open-platform start, WSS auth, chat, session cleanup and int64 app_id serialization',async t=>{
  const requests=[],received=[];let socket;
  const auth={key:'a',secret:'b',code:'unit',appId:'1623456789012345678'};
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    requests.push([url.split('/').at(-1),init.body]);
    return Response.json({code:0,data:{game_info:{game_id:'sample-id'},anchor_info:{room_id:1234},
      websocket_info:{wss_link:['wss://test.chat.bilibili.com/sub'],auth_body:'{"test":1}'}}});
  });
  const original=globalThis.WebSocket;
  globalThis.WebSocket=class {
    static OPEN=1;
    constructor(){socket=this;this.readyState=1;this.sent=[]}
    send(buf){this.sent.push(buf)}close(){this.closed=true}
    receive(op,data){const b=pack(op,JSON.stringify(data));this.onmessage({data:b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)})}
  };
  const service=new Bili(()=>{},messages=>received.push(...messages),()=>{});
  t.after(async()=>{await service.stop();globalThis.WebSocket=original});
  await service.switchTo({mode:'open'},auth);
  assert.ok(requests[0][1].includes('"app_id":'+auth.appId));socket.onopen();
  assert.equal(socket.sent[0].readUInt32BE(8),7);socket.receive(8,{code:0});assert.equal(service.info.state,'online');
  socket.receive(5,{cmd:'LIVE_OPEN_PLATFORM_DM',data:{uname:'来宾',msg:'收到'}});await delay(160);
  assert.equal(received[0].text,'收到');await service.stop();
  assert.equal(socket.closed,true);assert.deepEqual(requests.map(r=>r[0]),['start','end']);
  assert.equal(service.jobs.size,0);
});

test('public live chat authenticates before showing messages and keeps the two counts separate',async t=>{
  const delivered=[],server=new Bili(()=>{},rows=>delivered.push(...rows),()=>{});
  let ws;
  t.mock.method(globalThis,'fetch',async url=>{
    assert.equal(new URL(url).origin,'https://api.live.bilibili.com');
    return Response.json({code:0,data:url.includes('room_init')?{room_id:4321,live_status:1}:
      url.includes('getDanmuInfo')?{host_list:[{host:'example.org',wss_port:443},{host:'example.chat.bilibili.com',wss_port:443}],token:'guest'}:
      {admin:[{nickname:'admin',text:'history',timeline:'2024-01-10'}],room:[{nickname:'admin',text:'history',timeline:'2024-01-10'}]}});
  });
  const old=globalThis.WebSocket;
  globalThis.WebSocket=class {
    static OPEN=1;
    constructor(url){ws=this;this.url=url;this.readyState=1;this.frames=[]}
    send(b){this.frames.push(b)}
    close(){this.closed=true}
    sendToClient(op,body){
      const bytes=pack(op,JSON.stringify(body));
      this.onmessage({data:bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length)});
    }
  };
  t.after(async()=>{await server.stop();globalThis.WebSocket=old});
  await server.switchTo({mode:'public',room:'123',history:true});
  await delay(0);
  assert.equal(ws.url,'wss://example.chat.bilibili.com:443/sub');
  ws.onopen();assert.equal(ws.frames[0].readUInt32BE(8),7);
  const auth=JSON.parse(ws.frames[0].subarray(16));assert.equal(auth.roomid,4321);assert.equal(auth.uid,0);
  const event={cmd:'DANMU_MSG:4:0:2:2:2:0',info:[[0,0,0,0,10,170],'new',[31,'person']]};
  ws.sendToClient(5,event);assert.equal(server.received,0);
  ws.sendToClient(8,{code:0});
  assert.equal(server.info.source,'socket');assert.equal(ws.frames[1].readUInt32BE(8),2);
  ws.sendToClient(5,event);ws.sendToClient(5,event);ws.sendToClient(5,{cmd:'WELCOME'});
  await delay(180);
  assert.deepEqual(delivered.map(r=>r.text),['history','new']);
  assert.equal(server.info.historyCount,1);assert.equal(server.info.received,1);
  assert.ok(!JSON.stringify(server.info).includes('guest'));
  ws.onclose();await delay(10);assert.equal(server.info.source,'history');
  await server.stop();assert.ok(ws.closed);assert.equal(server.jobs.size,0);
  ws.sendToClient(5,event);assert.equal(server.queue.length,0);
});

test('guest connection requires a platform-supplied token and a trusted live host',async t=>{
  t.mock.method(globalThis,'fetch',async()=>Response.json({code:0,data:{host_list:[{host:'server.bilibili.com.invalid',wss_port:443}],token:'guest'}}));
  await assert.rejects(guestConnection('12'),/没有提供/);
  assert.equal(publicMessage({cmd:'DANMU_MSG',data:{msg:'hello'}}).user,'观众');
  assert.equal(publicMessage({cmd:'OTHER',data:{msg:'hello'}}),undefined);
});

test('placeholder IDs cannot suppress later messages',()=>{
  const row={nickname:'A',id_str:'0'};
  assert.notEqual(historyMessage({...row,text:'one'}).key,historyMessage({...row,text:'two'}).key);
  assert.equal(publicMessage({cmd:'DANMU_MSG',data:{msg:'a',msg_id:'0'}}).key,'');
});

test('an empty public feed stays waiting, then recovers without treating old chat as new',async t=>{
  const server=new Bili(()=>{},()=>{},()=>{});let rows=[];
  t.after(()=>server.stop());
  t.mock.method(globalThis,'fetch',async url=>Response.json(url.includes('getDanmuInfo')?{code:-352}:
    {code:0,data:url.includes('room_init')?{room_id:10,live_status:1}:{room:[],admin:rows}}));
  t.mock.timers.enable({apis:['setTimeout']});
  await server.switchTo({mode:'public',room:'10',history:false});
  await delay(0);
  assert.equal(server.info.state,'waiting');assert.match(server.info.note,/-352/);
  rows=[{nickname:'user',text:'now',uid:1,timeline:'2025'}];
  t.mock.timers.tick(5000);await delay(0);t.mock.timers.tick(121);
  assert.equal(server.info.received,1);assert.equal(server.info.historyCount,0);
  t.mock.timers.tick(5000);await delay(0);assert.equal(server.received,1);
  assert.equal((await getRecent('10')).length,1);
});

test('guest browser fallback is optional and only the current room can submit rows',async t=>{
  let reader,closed=0,opened=0;
  const received=[],server=new Bili(()=>{},rows=>received.push(...rows),()=>{},(room,opts)=>{
    assert.equal(room,'1234567');reader=opts;opened++;
    return ()=>{closed++};
  });
  t.after(()=>server.stop());
  t.mock.method(globalThis,'fetch',async url=>Response.json(url.includes('getDanmuInfo')?{code:-352}:
    {code:0,data:url.includes('room_init')?{room_id:1234567,live_status:1}:{room:[],admin:[]}}));
  await server.switchTo({mode:'public',room:'123',useRoomPage:false});
  await delay(0);
  assert.equal(opened,0);
  await server.switchTo({mode:'public',room:'123',history:false,useRoomPage:true});
  await delay(0);
  assert.equal(opened,1);assert.equal(reader.history,false);assert.equal(reader.shortId,'123');
  reader.onBatch({chatReady:true,rows:[]});
  assert.equal(server.info.state,'waiting');assert.equal(server.info.source,'page');
  const first={user:'A',text:'第一条',key:'a'},second={user:'B',text:'第二条',key:'b'};
  reader.onBatch({chatReady:true,rows:[first]});
  reader.onBatch({chatReady:true,rows:[first,second]});
  await delay(160);
  assert.deepEqual(received.map(row=>row.text),['第一条','第二条']);
  assert.equal(server.info.received,2);assert.equal(server.info.historyCount,0);assert.equal(server.info.state,'online');
  await server.switchTo({mode:'relay'});
  assert.equal(closed,1);assert.equal(reader.signal.aborted,true);
  reader.onBatch({chatReady:true,rows:[second]});reader.onFailure('已关闭');
  assert.equal(server.info.mode,'relay');assert.equal(server.queue.length,0);assert.equal(server.jobs.size,0);
});

test('the guest page accepts the platform-confirmed short URL even when connecting by long ID',async t=>{
  let reader;
  const server=new Bili(()=>{},()=>{},()=>{},(room,opts)=>{
    reader={room,shortId:opts.shortId};return ()=>{};
  });
  t.after(()=>server.stop());
  let short_id=6;
  t.mock.method(globalThis,'fetch',async url=>Response.json(url.includes('getDanmuInfo')?{code:-352}:
    {code:0,data:url.includes('room_init')?{room_id:7734200,short_id,live_status:1}:{room:[]}}));
  await server.switchTo({mode:'public',room:'7734200',useRoomPage:true});
  await delay(0);
  assert.deepEqual(reader,{room:'7734200',shortId:'6'});
  short_id='6/other';
  await server.switchTo({mode:'public',room:'7734200',useRoomPage:true});
  await delay(0);
  assert.deepEqual(reader,{room:'7734200',shortId:''});
});

test('a denied room lookup can use the public page, and a closed page returns to recent messages',async t=>{
  let reader,rows=[];
  const server=new Bili(()=>{},()=>{},()=>{},(room,opts)=>{
    assert.equal(room,'42');reader=opts;return ()=>{};
  });
  t.after(()=>server.stop());
  t.mock.method(globalThis,'fetch',async url=>Response.json(url.includes('gethistory')?
    {code:0,data:{room:rows}}:{code:-352}));
  await assert.rejects(server.switchTo({mode:'public',room:'42'}),/-352/);
  assert.equal(reader,undefined);
  await server.switchTo({mode:'public',room:'42',history:true,useRoomPage:true});
  await delay(0);
  reader.onBatch({chatReady:true,rows:[{user:'A',text:'old',key:'a',initial:true}]});
  assert.equal(server.historyCount,1);assert.equal(server.info.state,'waiting');
  reader.onBatch({chatReady:true,rows:[{user:'A',text:'new',key:'b'}]});
  assert.equal(server.info.state,'online');assert.equal(server.received,1);
  rows=[{nickname:'A',text:'new',timeline:'1'},{nickname:'A',text:'next',timeline:'2'}];
  reader.onFailure('浏览器已关闭');
  await delay(160);
  assert.equal(server.info.source,'history');assert.equal(server.info.received,2);
});

test('switching sources aborts slow public lookup and does not leak stale results',async t=>{
  const server=new Bili(()=>{},()=>{},()=>{});let pending;
  t.after(()=>server.stop());
  t.mock.method(globalThis,'fetch',(_,options)=>new Promise((_,reject)=>{
    pending=options.signal;pending.addEventListener('abort',()=>reject(pending.reason),{once:true});
  }));
  const start=server.switchTo({mode:'public',room:'1'});
  await delay(0);
  await server.switchTo({mode:'relay'});await start;
  assert.equal(pending.aborted,true);assert.equal(server.info.mode,'relay');assert.equal(server.jobs.size,0);
});

test('relay can bind a verified room alias, reports missing panels and ignores retried rows',async t=>{
  const received=[],server=new Bili(()=>{},rows=>received.push(...rows),()=>{});
  t.after(()=>server.stop());
  t.mock.method(globalThis,'fetch',async url=>Response.json({code:0,data:{room_id:url.endsWith('=123')?1234567:9999}}));
  await server.switchTo({mode:'relay',room:'1234567'});
  await assert.rejects(server.matchRelay({room:'345'}),/不一致/);
  const batch=await server.matchRelay({room:'123',messages:[],chatReady:false});
  assert.equal(batch.room,'1234567');assert.equal(server.relay(batch),0);assert.equal(server.info.state,'waiting');
  batch.chatReady=true;batch.messages.push({key:'one',user:'观众',text:'hi'});
  assert.equal(server.relay(batch),1);assert.equal(server.relay(batch),0);await delay(160);
  assert.equal(received.length,1);assert.equal(server.info.received,1);
  await server.switchTo({mode:'relay'});assert.equal(server.info.received,0);
  server.relay({room:'4567',messages:[],chatReady:true});assert.equal(server.info.room,'4567');assert.ok(server.watching);
  server.relay({room:'4567',messages:[{key:'h',user:'观众',text:'上一条',initial:true}]});
  await delay(160);assert.equal(server.info.historyCount,1);assert.equal(server.info.received,0);
  assert.throws(()=>server.relay({room:'11',messages:[]}),/不一致/);
});
