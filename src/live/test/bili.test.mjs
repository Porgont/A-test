import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,createHmac} from 'node:crypto';
import {deflateSync,brotliCompressSync} from 'node:zlib';
import {Bili,fromEvent,roomNumber,sign,pack,unpack,historyMessage} from '../lib/bili.mjs';
import {setTimeout as delay} from 'node:timers/promises';

test('only numeric room ids or Bilibili live URLs are accepted',()=>{
  assert.equal(roomNumber('1234'),'1234');assert.equal(roomNumber('https://live.bilibili.com/456?share=foo'),'456');
  assert.equal(roomNumber('https://live.bilibili.com/blanc/9876'),'9876');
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
