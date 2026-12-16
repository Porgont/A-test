import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as pause} from 'node:timers/promises';
import {DeviceHub,song,chatBatch} from '../lib/device.mjs';
import {Connector,destination} from '../lib/connector.mjs';
import {Bili} from '../lib/bili.mjs';
import {Music,desktopSample} from '../lib/music.mjs';
import {zipParts} from '../public/archive.mjs';
function setup(){
  const keys={},now=()=>current;
  let current=1780000000000;
  const messages=[],music=new Music(()=>{}),bili=new Bili(()=>{},batch=>messages.push(...batch),()=>{messages.length=0});
  const hub=new DeviceHub({keys,save(){},notify(){},music,bili,now});
  const grant={music:true,relay:true};
  function pair(scope=grant){
    const {code}=hub.issue(scope);
    const {token}=hub.claim({...grant,code});
    return {code,token,auth:'Bearer '+token};
  }
  return {hub,music,bili,keys,pair,messages,grant,now,advance(ms){current+=ms}};
}
const sample={source:'qq',kind:'smtc',title:'示例曲',artist:'测试者',playing:true,position:19,duration:160,rate:1};
test('device codes expire and are single-use, credentials are scoped and revocable',()=>{
  const {hub,keys,advance,pair,grant}=setup();
  const code=hub.issue(grant).code;advance(300001);
  assert.throws(()=>hub.claim({...grant,code}),/已过期/);
  const e=pair({music:true});
  assert.throws(()=>hub.claim({...grant,code:e.code}),/无效/);
  assert(!JSON.stringify(keys).includes(e.token));assert(!JSON.stringify(hub.summary()).includes('hash'));
  assert.throws(()=>hub.receive('relay',{room:'1',messages:[]},e.auth),/授权/);
  assert.throws(()=>hub.receive('music',{},'Bearer test'),/授权/);
  hub.receive('hello',{},e.auth);assert(hub.summary().online);
  hub.clear();assert(!keys.device);assert.throws(()=>hub.authorize(e.auth),/失效/);
});
test('only the explicit music and chat fields are forwarded',()=>{
  const row=song({...sample,cookie:'omit',window:'omit',album:'omit',cover:'omit'});
  assert.deepEqual(Object.keys(row).sort(),['artist','duration','kind','playing','position','rate','source','title','updated']);
  for(const patch of [{source:'other'},{position:-1},{duration:Infinity},{title:''},{playing:'yes'},{kind:'raw'}])assert.throws(()=>song({...sample,...patch}));
  const msg=chatBatch({room:'12',messages:[{user:'张',text:'好',key:'1',cookies:'omit'}]});
  assert.deepEqual(msg,{room:'12',messages:[{user:'张',text:'好',key:'1'}]});
  assert.throws(()=>chatBatch({room:'12',messages:new Array(33)}));
  assert.throws(()=>chatBatch({room:'outside',messages:[]}));
});
test('music samples account for clock skew, pause, seek, source selection, loss and reconnection',()=>{
  const {hub,now,music,pair,advance}=setup(),{auth}=pair();
  hub.follow('qq',false);
  const {generation}=hub.receive('hello',{},auth);
  const send=patch=>hub.receive('music',{sentAt:now()-7200000,generation,row:{...sample,updated:now()-7202000,...patch}},auth);
  send({});assert.equal(music.track.position,21);
  advance(500);send({position:80,playing:false});assert.equal(music.track.playing,false);assert.equal(music.track.position,80);
  assert.throws(()=>send({source:'netease'}),/不一致/);
  send({kind:'title',title:'换歌'});assert.equal(music.track.timing,'timer');
  music.control('seek',25);assert.equal(music.track.position,25);
  advance(25000);hub.expire();assert.equal(hub.summary().online,false);assert(!music.track.playing);
  send({position:81});assert.equal(music.track.position,83);assert(hub.summary().online);
  hub.follow('netease',false);assert.throws(()=>send({}),/切换/);
  music.manual({title:'手动播放'});assert.throws(()=>send({}),/切换/);
});
test('paired browser chat keeps the room boundary, deduplicates and clears',async t=>{
  const {hub,bili,pair,messages}=setup(),{auth}=pair({relay:true});
  t.after(()=>bili.stop());
  assert.throws(()=>hub.follow('both',false),/授权/);
  await bili.switchTo({mode:'relay',room:'345'});
  const relay=room=>hub.receive('relay',{room,messages:[{key:'message1',user:'本机',text:'重复测试'}]},auth);
  assert.throws(()=>relay('123'),/房间号/);relay('345');relay('345');await pause(170);
  assert.equal(messages.length,1);bili.clear();assert.equal(messages.length,0);
  await bili.stop();assert.throws(()=>relay('345'),/网页转发/);
});
test('desktop connector starts only on request and follows both ends of an allowlist',async t=>{
  const {hub,grant,now,music,bili,messages}=setup(),keys={};
  let report,stopped=0;
  const observer={stop(){stopped++},desktop(source,lookup,cb){assert.equal(source,'qq');assert(!lookup);report=cb}};
  async function request(input,options){
    const url=new URL(input),action=url.pathname.split('/').at(-1);
    assert.equal(url.origin,'https://live.test');assert(url.pathname.startsWith('/live/api/device/'));
    assert.equal(options.redirect,'error');assert.equal(options.credentials,'omit');assert(!url.search);
    const payload=JSON.parse(options.body);
    assert(!options.body.includes('sensitive'));
    try{return Response.json(action==='claim'?hub.claim(payload):hub.receive(action,payload,options.headers.Authorization))}
    catch(e){return Response.json({error:e.message},{status:e.status||400})}
  }
  const link=new Connector({keys,now,request,observer,save(){},notify(){}});
  t.after(async()=>{link.stop(true);await bili.stop()});
  await link.pair({address:'https://live.test/live/',code:hub.issue(grant).code,...grant});
  assert(!link.active&&!report);assert(!JSON.stringify(link.summary()).includes(keys.connector.token));
  hub.follow('qq',false);await bili.switchTo({mode:'relay',room:'405'});
  link.start();await pause(20);assert(link.live);assert(report);
  await report({...sample,updated:now(),cookie:'sensitive'});assert.equal(music.track.title,'示例曲');
  await link.forward({room:'405',messages:[{user:'某人',text:'你好',extra:'sensitive'}]});await pause(165);
  assert.equal(messages.length,1);
  await assert.rejects(link.forward({room:'901',messages:[]}),/不一致/);
  link.stop();assert(!link.live&&stopped);
  link.start();await pause(20);assert(link.live);hub.clear();
  await assert.rejects(link.forward({room:'405',messages:[]}),/失效/);assert(!link.active);
});
test('connector refuses plaintext addresses, credentials, queries, fragments and invalid paths',()=>{
  for(const url of ['http://site.test/','https://a:b@site.test/','https://site.test/?key=a','https://site.test/#abc','https://site.test/..%2f'])assert.throws(()=>destination(url));
  assert.equal(destination('https://site.test/live/'),'https://site.test/live');
});
test('custom download appends only user-selected files to the original ZIP directory',()=>{
  const bytes=Buffer.from('sample');
  const clean=Buffer.concat(zipParts([{path:'PuguaLive/server.mjs',bytes}]));
  const custom=Buffer.concat(zipParts([{path:'PuguaLive/data/config.json',bytes}],clean));
  assert.equal(clean.readUInt16LE(clean.length-12),1);
  assert.equal(custom.readUInt16LE(custom.length-12),2);
  assert.throws(()=>zipParts([],new Uint8Array(16)));
  assert.throws(()=>zipParts([{path:'../data',bytes}]));
});

test('a missing Windows timeline sends timer mode and keeps the same track on reconnect',()=>{
  const {hub,music,now,advance,pair}=setup(),{auth}=pair({music:true});
  hub.follow('qq',false);
  const generation=hub.signal().generation;
  const row=song(desktopSample({...sample,position:-1,updated:-11644473600000,duration:1e10,rate:0}));
  assert.deepEqual([row.position,row.duration,row.updated,row.rate],[0,0,0,1]);
  hub.receive('music',{row,generation,sentAt:now()},auth);
  assert.equal(music.track.timing,'timer');
  advance(2000);
  hub.receive('music',{row,generation,sentAt:now()},auth);
  assert.equal(music.track.position,2);
  hub.receive('stop',{},auth);
  assert.equal(music.track.playing,false);
  advance(10000);
  hub.receive('music',{row,generation,sentAt:now()},auth);
  assert.equal(music.track.position,2);
  assert(music.track.playing);
});
