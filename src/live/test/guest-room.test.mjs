import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {Bili,getRoom,guestConnection,pack,fromEvent,publicMessage,historyMessage,messageForScreen,roomHostPortrait} from '../lib/bili.mjs';
import {normalize,chatProfile} from '../public/core.mjs';
import {chatBatch} from '../lib/device.mjs';
import {chatContent} from '../public/stream.mjs';

const face='https://i1.hdslb.com/bfs/face/avatar-test.jpg';
const hosts=['a','b'].map(n=>({host:n+'.chat.bilibili.com',wss_port:443}));
const params={token:'public-test',host_server_list:hosts};
const ok=data=>Response.json({code:0,data});

const large='https://i0.hdslb.com/bfs/garb/room-sticker.png';
const inline='https://i1.hdslb.com/bfs/emote/dog.gif';
const chatPacket=(text,id,extra={},image='{}',name='张***')=>{
  const meta=[];
  meta[3]=16777215;meta[4]=1777777777;meta[5]=123;meta[12]=extra.dm_type||0;
  meta[13]=image;meta[15]={extra:JSON.stringify({id_str:id,...extra})};
  return {cmd:'DANMU_MSG:4:0:2:2:2:0',info:[meta,text,[0,name]]};
};
test('public packets preserve nested 64-bit string IDs, room stickers and repeated inline emotes',()=>{
  const a=publicMessage(chatPacket('收到','10000000000000000001',{dm_type:1},{url:large,emoticon_unique:'room_1_2'}));
  const b=publicMessage(chatPacket('收到','10000000000000000002',{dm_type:1},{url:large}));
  assert.notEqual(a.key,b.key);
  assert.deepEqual(a.emotes,[{text:'收到',url:large,sticker:true}]);
  assert.deepEqual(messageForScreen(a).emotes,a.emotes);
  const message=publicMessage(chatPacket('1 < 2 [dog] 好 [dog]','3',{emots:{'[dog]':{url:inline},unused:{url:large}}}));
  const html=chatContent(message);
  assert.equal(html.match(/<img /g).length,2);
  assert(html.includes('1 &lt; 2 ')&&html.includes(' 好 ')&&html.includes(inline));
  assert(!html.includes(large));assert(!message.emotes[0].sticker);
  const meta=[];meta[15]={extra:'bad json'};
  assert.deepEqual(publicMessage({cmd:'DANMU_MSG',info:[meta,'普通文字']}),{user:'观众',text:'普通文字',key:''});
});
test('room history, official events and relay preserve safe images, reject third-party tracking and show a visible fallback',()=>{
  const live='https://i2.hdslb.com/bfs/live/abcd.png';
  const r=historyMessage({nickname:'A',emoticon:{emoji:'加油',url:live.replace('https:','http:')+'?track=1'}});
  assert.deepEqual(r.emotes,[{text:'加油',url:live,sticker:true}]);
  const event=fromEvent({cmd:'LIVE_OPEN_PLATFORM_DM',data:{emoji_desc:'加油',emoji_img_url:live}});
  assert.deepEqual(event.emotes,r.emotes);
  const batch=chatBatch({room:'12',messages:[event,event]});
  assert.deepEqual(batch.messages[0].emotes,r.emotes);
  assert.notEqual(batch.messages[0].key,batch.messages[1].key);
  for(const url of ['javascript:alert(1)','https://i0.hdslb.com.evil.test/bfs/live/a.png',
    'https://bob@i1.hdslb.com/bfs/live/a.png','https://i0.hdslb.com/bfs/live/../face/a.jpg',
    'https://i2.hdslb.com/bfs/live/a.svg','https://i1.hdslb.com/bfs/live/a.png" onerror="alert(1)','data:image/png,xxx','']){
    const filtered=messageForScreen({...r,emotes:[{text:'加油',url,sticker:true,secret:'private'}]});
    assert.deepEqual(filtered.emotes,[{text:'加油',sticker:true}]);
    assert.equal(chatContent(filtered),'[表情 · 加油]');assert.equal(chatContent(filtered,'en'),'[Emote · 加油]');
  }
  assert.equal(chatContent({text:'<img src=x>'}),'&lt;img src=x&gt;');
  assert.equal(chatContent(historyMessage({text:'普通文字',emoticon:{url:'',emoticon_unique:''}})),'普通文字');
});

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
test('legacy relay placeholder art is never a badge and does not suppress real message emotes',()=>{
  const rows=chatBatch({room:'55',messages:['222','23112'].map(text=>({text,user:'测试主播',profile:{title:'[表情]'}}))}).messages;
  for(const row of rows){
    assert.equal(row.profile,undefined);
    assert.equal(chatContent(row),row.text);
  }
  assert.deepEqual(chatProfile({title:'[表情][表情]',medal:'[表情]',admin:true}),{profile:{admin:true}});
  assert.deepEqual(chatProfile({title:'房管',medal:'小船',level:4}),{profile:{title:'房管',medal:'小船',level:4}});
  const emote=messageForScreen({user:'测试',profile:{title:'[表情]'},text:'[表情]',emotes:[{text:'[表情]',url:inline}]});
  assert.ok(chatContent(emote).includes(inline));assert.equal(emote.profile,undefined);
});
test('room-only avatar lookup uses a verified image and discards all other public metadata',async t=>{
  const info={uid:678,uname:'房主',face:face+'?param=secret',other:'not for display'};
  t.mock.method(globalThis,'fetch',async (url,opts)=>{
    assert.equal(url,'https://api.live.bilibili.com/live_user/v1/UserInfo/get_anchor_in_room?roomid=1234');
    assert.equal(opts.redirect,'error');assert(!opts.headers.Cookie);return ok({info});
  });
  assert.deepEqual(await roomHostPortrait('1234'),{name:'房主',face});
  info.face='https://example.invalid/user.jpg';
  assert.equal(await roomHostPortrait('1234'),null);
  info.face=face;info.is_mystery=1;
  assert.equal(await roomHostPortrait('1234'),null);
  await assert.rejects(roomHostPortrait('https://example.org/1234'));
});
test('the host photo updates only exact, visible, missing portraits across relay and history',async t=>{
  const {b,tick,received}=fixture(t),changes=[];
  const other='https://i2.hdslb.com/bfs/face/own.png';
  let finish,calls=0;
  b.loadHost=async room=>{assert.equal(room,'123');calls++;return new Promise(resolve=>{finish=resolve})};
  b.onRevision=item=>changes.push(item.id);
  await b.switchTo({mode:'relay'});
  const row=(key,user='测试主播',extra={})=>({key,user,text:key,...extra});
  const relay=messages=>b.relay({room:'123',messages,chatReady:true});
  const batch=[row('222','测试主播',{initial:true,profile:{title:'[表情]'}}),row('23112','测试主播',{profile:{medal:'船员',level:5}}),
    row('masked','测***'),row('anonymous','测试主播',{anonymous:true}),row('other','测试主播2'),row('has','测试主播',{profile:{face:other}})];
  assert.equal(relay(batch),6);await tick(180);
  assert.equal(received.length,6);assert.equal(calls,1);assert.equal(received[0].profile,undefined);
  const [one,two]=received.map(x=>x.id);
  finish({name:'测试主播',face});await tick(1);
  assert.deepEqual(changes,[one,two]);
  assert.deepEqual(received[0].profile,{face});assert.deepEqual(received[1].profile,{medal:'船员',level:5,face});
  assert.deepEqual(received.slice(2).map(x=>x.profile?.face),[undefined,undefined,undefined,other]);
  assert.equal(relay(batch),0);assert.equal(relay([row('another')]),1);await tick(150);
  assert.equal(received.at(-1).profile.face,face);assert.equal(calls,1);assert.equal(b.info.received,6);assert.equal(b.info.historyCount,1);
});
test('a supplemental host message can be updated before flush and is never attached to another room',async t=>{
  const {b,tick,sockets,received}=fixture(t,{live:true}),changes=[];
  let finish,signal;
  b.loadHost=async (room,s)=>{signal=s;return new Promise(resolve=>{finish=resolve})};
  b.onRevision=row=>changes.push(row);
  await b.switchTo({mode:'public',room:'55'});sockets[0].auth();b.setSupplement('97531',true);
  const row={text:'222',user:'测试主播',key:'dm:event:1'};
  b.relay({room:'97531',messages:[row],chatReady:true});finish({name:'测试主播',face});
  await tick(0);await tick(150);
  assert.equal(received[0].profile.face,face);assert.equal(changes.length,0);
  await b.switchTo({mode:'relay',room:'222'});
  assert.ok(signal.aborted);b.relay({room:'222',messages:[row]});await tick(160);
  const obsolete=finish,oldSignal=signal;
  await b.switchTo({mode:'relay',room:'333'});
  assert.ok(oldSignal.aborted);b.relay({room:'333',messages:[row]});
  obsolete({name:'测试主播',face});finish(null);await tick(160);
  assert.equal(received[1].profile,undefined);assert.equal(received[2].profile,undefined);assert.equal(changes.length,0);
});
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

test('room bursts deliver all events in order with no 32-row queue loss',async t=>{
  const {b,sockets,tick,received}=fixture(t,{live:true});
  await b.switchTo({mode:'public',room:'55'});const ws=sockets[0];ws.auth();
  for(let i=0;i<137;i++){const msg=chatPacket('编号'+i,'n'+i);ws.receive(5,msg);ws.receive(5,msg)}
  await tick(130);
  assert.equal(b.info.received,137);
  assert.deepEqual(received.map(m=>m.text),Array.from({length:137},(_,i)=>'编号'+i));
  assert.equal(b.queue.length,0);
});

test('supplement is opt-in, same-room only, matches one occurrence at a time and leaves the socket connected',async t=>{
  const {b,sockets,tick,received}=fixture(t,{live:true});
  await b.switchTo({mode:'public',room:'55'});
  const ws=sockets[0];ws.auth();
  const forward=rows=>b.relay({room:'97531',messages:rows,chatReady:true});
  assert.throws(()=>forward([]),/网页转发/);
  assert.throws(()=>b.setSupplement('99',true),/请先/);
  b.setSupplement('97531',true);
  assert.equal((await b.matchRelay({room:'55'})).room,'97531');
  assert.throws(()=>b.relay({room:'76543',messages:[]}),/不一致/);
  ws.receive(5,chatPacket('哈哈','s1'));
  const rows=[{user:'张三',text:'哈哈',key:'dm:web1'},{user:'张三',text:'哈哈',key:'dm:web2'},
    {user:'李四',text:'加油',key:'dm:web3',emotes:[{text:'加油',url:large,sticker:true}]}];
  assert.equal(forward(rows),2);assert.equal(forward(rows),0);
  ws.receive(5,chatPacket('哈哈','s2'));
  ws.receive(5,chatPacket('下一条','s3'));
  await tick(130);
  assert.deepEqual(received.map(x=>x.text),['哈哈','哈哈','加油','下一条']);
  assert.deepEqual(received.map(x=>x.user),['张三','张三','李四','张***']);
  assert.equal(received[2].emotes[0].url,large);
  assert.equal(b.info.source,'socket');assert.equal(b.info.supplement,'online');
  assert.equal(b.info.received,4);assert.equal(b.info.supplementCount,2);
  b.setSupplement('97531',false);assert.throws(()=>forward(rows),/网页转发/);
  assert.equal(ws.closed,undefined);
  b.setSupplement('97531',true);ws.receive(5,{cmd:'PREPARING'});
  assert.throws(()=>forward(rows),/网页转发/);assert.equal(b.info.supplement,'');
  await b.stop();assert.equal(b.jobs.size,0);assert.equal(b.info.canSupplement,false);
});

test('late browser copies update a displayed nickname and emote only for a shared ID, without replaying',async t=>{
  const {b,sockets,tick,received}=fixture(t,{live:true}),changes=[];
  b.onRevision=row=>changes.push({...row});
  await b.switchTo({mode:'public',room:'55'});
  const ws=sockets[0];ws.auth();
  b.setSupplement('97531',true);
  const forward=messages=>b.relay({room:'97531',messages,chatReady:true});
  const id='10234567891234567899';
  ws.receive(5,chatPacket('收到',id));
  await tick(200);
  const {id:original,ts}=received[0];
  const row={user:'张小明',text:'收到',key:'dm:'+id,emotes:[{sticker:true,text:'收到',url:large}]};
  assert.equal(forward([row,row]),0);
  assert.equal(changes.length,1);assert.equal(changes[0].user,'张小明');
  assert.equal(changes[0].id,original);assert.equal(changes[0].ts,ts);
  assert.equal(changes[0].emotes[0].url,large);
  assert.equal(b.info.received,1);assert.equal(b.info.supplementCount,0);
  b.receivePublic({user:'林***',text:'赞',key:'dm:same-key'},'page');
  await tick(750);
  assert.equal(forward([{user:'林子',text:'赞',key:'dm:same-key'}]),0);
  assert.equal(changes[1].user,'林子');assert.equal(changes[1].id,received[1].id);
  ws.receive(5,chatPacket('哈哈','delay1'));
  await tick(750);
  assert.equal(forward([{user:'张三',text:'哈哈',key:'dm:legacy'}]),0);
  assert.equal(changes.length,2);
  assert.equal(received[2].user,'张***');
});

test('matching profile information arriving after the browser row enriches it without replay',async t=>{
  const {b,sockets,tick,received}=fixture(t,{live:true});
  const revisions=[];b.onRevision=row=>revisions.push({...row});
  await b.switchTo({mode:'public',room:'55'});sockets[0].auth();b.setSupplement('97531',true);
  const first={text:'你好',user:'小林',profile:{admin:true},key:'dm:112233445566778899'};
  b.relay({room:'97531',messages:[first],chatReady:true});await tick(750);
  const {id,ts}=received[0];
  const later={text:first.text,user:'小***',profile:{face,guard:3,medal:'蒲瓜',level:16},key:'live:112233445566778899'};
  b.receivePublic(later,'live');b.receivePublic(later,'live');await tick(750);
  assert.equal(received.length,1);assert.equal(revisions.length,1);
  assert.equal(revisions[0].id,id);assert.equal(revisions[0].ts,ts);
  assert.equal(revisions[0].user,'小林');assert.deepEqual(revisions[0].profile,{admin:true,...later.profile});
  const bad='https://untrusted.invalid/bfs/face/unknown.jpg';
  assert.equal(historyMessage({text:'x',user:{base:{face:bad}},uface:face}).profile.face,face);
  assert.equal(messageForScreen({anonymous:true,text:'x',profile:{face}}).profile,undefined);
});

test('different visible names and IDs remain separate, and anonymous senders are never enriched',async t=>{
  const {b,sockets,tick,received}=fixture(t,{live:true});
  await b.switchTo({mode:'public',room:'55'});
  const ws=sockets[0];ws.auth();
  b.setSupplement('97531',true);
  const forward=messages=>b.relay({room:'97531',messages,chatReady:true});
  ws.receive(5,chatPacket('哈哈','guest'));
  const anon=chatPacket('来了','same-anon');
  anon.info[0][15].user={anon:{is_anon:1}};
  ws.receive(5,anon);
  ws.receive(5,chatPacket('好','1234567890000001111'));
  assert.equal(forward([{text:'哈哈',user:'林子',key:'dm:other'},
    {text:'来了',user:'张同学',key:'dm:same-anon',profile:{face}},
    {text:'好',user:'张三',key:'dm:1234567890000002222'}]),2);
  await tick(750);
  assert.deepEqual(received.map(r=>r.user),['张***','张***','张***','林子','张三']);
  assert.equal(received[1].profile,undefined);
  const batch=chatBatch({room:'97531',messages:[{text:'嗨',user:'匿名',anonymous:true,profile:{face}}]});
  assert.equal(batch.messages[0].anonymous,true);assert.equal(batch.messages[0].profile,undefined);
});

test('a healthy socket can be supplemented by recent chat without replaying history, duplicates or interactions',async t=>{
  let room=[{id_str:'old',text:'之前',nickname:'A'}];
  const {b,sockets,received,tick}=fixture(t,{live:true,history:()=>ok({room})});
  await b.switchTo({mode:'public',room:'55',history:false});
  const ws=sockets[0];ws.auth();ws.receive(5,chatPacket('相同','101'));
  room=[...room,{id_str:'101',text:'相同',nickname:'张三'},{id_str:'102',text:'补到',nickname:'乙'}];
  await tick(8000);await tick(180);
  assert.deepEqual(received.map(r=>r.text),['相同','补到']);
  assert.equal(b.info.source,'socket');assert.equal(b.info.received,2);
  ws.receive(5,chatPacket('补到','102'));ws.receive(5,chatPacket('补到','103'));
  await tick(160);
  assert.deepEqual(received.map(r=>r.text),['相同','补到','补到']);
  assert.equal(b.info.historyCount,0);
});

test('high-traffic bursts preserve exact id_str portrait matching and block same-source duplicates beyond the short recent window',async t=>{
  const {b,sockets,tick,received}=fixture(t,{live:true}),revisions=[];
  b.onRevision=row=>revisions.push({...row});
  await b.switchTo({mode:'public',room:'55'});const ws=sockets[0];ws.auth();b.setSupplement('97531',true);
  const liveBurstId='f1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4ef01';
  b.receivePublic({user:'林***',text:'带头像目标',key:'live:'+liveBurstId,profile:{face}},'live');
  for(let i=0;i<900;i++)ws.receive(5,chatPacket('刷屏'+i,'burst-'+i));
  await tick(150);
  // Same-source retry after >800 items must not duplicate.
  assert.equal(b.receivePublic({user:'林***',text:'带头像目标',key:'live:'+liveBurstId,profile:{face}},'live'),false);
  // Cross-source relay arriving after >800 items must still merge visible name with live avatar.
  assert.equal(b.relay({room:'97531',messages:[{key:'dm:'+liveBurstId,user:'林子',text:'带头像目标'}],chatReady:true}),0);
  assert.equal(revisions.length,1);
  assert.equal(revisions[0].user,'林子');
  assert.equal(revisions[0].profile.face,face);
  assert.equal(received.filter(r=>r.text==='带头像目标').length,1);
});

test('relay forwards page-supplied public avatars and colors while dropping them on anonymous rows',async t=>{
  const {b,tick,received}=fixture(t,{live:true});
  await b.switchTo({mode:'relay',room:'55'});
  const count=b.relay({room:'55',chatReady:true,messages:[
    {key:'dm:uuid-face-1',user:'小蒲',text:'有头像',color:0x33aaff,profile:{face,medal:'蒲瓜',level:12,guard:3,admin:true}},
    {key:'dm:uuid-anon-2',user:'神秘人',text:'匿名',anonymous:true,color:0xffffff,profile:{face}}
  ]});
  assert.equal(count,2);
  await tick(150);
  const [normal,anon]=received;
  assert.equal(normal.profile.face,face);
  assert.equal(normal.profile.medal,'蒲瓜');
  assert.equal(normal.profile.level,12);
  assert.equal(normal.profile.guard,3);
  assert.equal(normal.profile.admin,true);
  assert.equal(normal.color,'#33aaff');
  assert.equal(anon.profile,undefined);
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
