import test from 'node:test';
import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import http from 'node:http';
import net from 'node:net';
import {once} from 'node:events';
import {mkdtempSync,readdirSync,unlinkSync,rmdirSync,existsSync,writeFileSync,readFileSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {setTimeout as delay} from 'node:timers/promises';

async function getPort(){
  const testSocket=net.createServer();testSocket.listen(0,'127.0.0.1');await once(testSocket,'listening');
  const port=testSocket.address().port;
  testSocket.close();await once(testSocket,'close');return port;
}
async function harness(t,external=false,prefix=''){
  const port=await getPort();
  const parent=resolve(process.env.HOSHI_TEST_TMP||tmpdir());
  const data=mkdtempSync(join(parent,'hoshi-tests-'));
  let proc;
  const start=async()=>{
    proc=fork(new URL('../server.mjs',import.meta.url),[],{silent:true,windowsHide:true,env:{
      ...process.env,HOSHI_DATA:data,PUBLIC_BASE_PATH:prefix,PORT:String(port),HOSHI_HOST:'127.0.0.1',
      HOSHI_PASSWORD:external?'testing-only-password-23':'',HOSHI_ORIGIN:external?'https://test.invalid':''
    }});
    proc.stderr.on('data',s=>console.error(s.toString()));
    await Promise.race([once(proc.stdout,'data'),once(proc,'exit').then(()=>{throw Error('Test server failed to start')})]);
  };
  const stop=async()=>{
    if(!proc?.connected)return;
    const done=once(proc,'exit');proc.send('shutdown');const [code]=await done;
    assert.equal(code,0,'shutdown must not write to already closed SSE streams');
  };
  const base='http://127.0.0.1:'+port;
  const request=(path,body,headers={})=>new Promise((yes,no)=>{
    const req=http.request(base+path,{method:body===undefined?'GET':'POST',
      headers:{...(body===undefined?{}:{'Content-Type':'application/json'}),...(external?{Host:'test.invalid'}:{}),...headers}},
      res=>{let buf='';res.setEncoding('utf8');res.on('data',s=>buf+=s);res.on('end',()=>{
        const value=res.headers['content-type']?.includes('json')?JSON.parse(buf):buf;
        yes({code:res.statusCode,cookie:res.headers['set-cookie']?.[0],headers:res.headers,value});
      })});
    req.on('error',no);req.end(body===undefined?undefined:Buffer.isBuffer(body)?body:JSON.stringify(body));
  });
  t.after(async()=>{
    await stop();
    if(dirname(data)!==parent||!data.startsWith(join(parent,'hoshi-tests-')))throw Error('Unexpected test path');
    // Remove only known outputs created by this test process.
    const media=join(data,'media');
    if(existsSync(media)){
      for(const f of readdirSync(media))if(/^[0-9a-f]{32}\.(?:png|jpg|webp|gif|mp4|webm)$/.test(f))unlinkSync(join(media,f));
      rmdirSync(media);
    }
    for(const f of ['private.json','config.json'])if(existsSync(join(data,f)))unlinkSync(join(data,f));
    const backups=join(data,'backups');
    if(existsSync(backups)){
      for(const f of readdirSync(backups))if(/^config-\d{4}-\d{2}-\d{2}\.json$/.test(f))unlinkSync(join(backups,f));
      rmdirSync(backups);
    }
    rmdirSync(data);
  });
  await start();
  return {base,request,start,stop,data};
}
test('saving and uploading recover a missing portable folder in either order, without changing viewer links',async t=>{
  const {data,request,stop,start}=await harness(t);
  const media=join(data,'media'),file=join(data,'config.json');
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQI12P4z8DwHwAFgAI/ScLztAAAAABJRU5ErkJggg==','base64');
  const upload=()=>request('/api/upload',png,{'Content-Type':'image/png'});
  const link=async()=> (await request('/api/connections')).value.url;
  const original=await link();
  const clearFixture=()=>{
    assert.ok(data.startsWith(join(resolve(process.env.HOSHI_TEST_TMP||tmpdir()),'hoshi-tests-')));
    unlinkSync(join(data,'private.json'));unlinkSync(file);rmdirSync(media);
    const backups=join(data,'backups');
    if(existsSync(backups)){
      for(const f of readdirSync(backups))if(/^config-\d{4}-\d{2}-\d{2}\.json$/.test(f))unlinkSync(join(backups,f));
      rmdirSync(backups);
    }
    rmdirSync(data);
  };
  const edit=title=>request('/api/config',{patch:{title}});
  await edit('First');
  clearFixture();
  const saved=await edit('Second');
  assert.equal(saved.code,200);
  assert.equal(JSON.parse(readFileSync(file,'utf8')).title,'Second');
  assert.ok(existsSync(media));
  clearFixture();
  const picture=await upload();
  assert.equal(picture.code,200);
  const path=join(media,picture.value.id);
  assert.deepEqual(readFileSync(path),png);
  assert.equal(JSON.parse(readFileSync(file,'utf8')).title,'Second');
  // Old versions could leave a truncated file; do not treat it as a valid duplicate.
  writeFileSync(path,png.subarray(0,16));
  assert.equal((await upload()).value.id,picture.value.id);
  assert.deepEqual(readFileSync(path),png);
  await stop();await start();
  assert.ok(await link()===original);
  assert.equal((await request('/api/state?role=editor')).value.config.title,'Second');
  assert.equal((await request('/media/'+picture.value.id)).code,200);
  unlinkSync(path);rmdirSync(media);
  writeFileSync(media,'keep');
  try{
    const result=await upload();
    assert.equal(result.code,503);
    assert.match(result.value.error,/data/);
    assert.ok(!result.value.error.includes(data));
    assert.equal(readFileSync(media,'utf8'),'keep');
    assert.equal((await edit('Still editable')).code,200);
  }finally{unlinkSync(media)}
  assert.equal((await upload()).code,200);
  assert.deepEqual(readFileSync(path),png);
  unlinkSync(file);
  const retry=await edit('Still editable');
  assert.equal(JSON.parse(readFileSync(file,'utf8')).title,'Still editable');
  assert.equal(retry.value.version,1);
});
test('local state, SSE updates, files, filtering, separation of viewer state and persistent config',async t=>{
  const {base,request,start,stop}=await harness(t);
  assert.equal((await request('/')).code,200);
  assert.equal((await request('/overlay')).code,200);
  assert.equal((await request('/data/private.json')).code,404);
  assert.equal((await request('/server.mjs')).code,404);
  assert.equal((await request('/api/state',undefined,{Host:'example.org'})).code,403);
  assert.equal((await request('/api/config',{patch:{title:'blocked'}},{Origin:'https://other.invalid'})).code,403);
  const response=await fetch(base+'/api/events?role=viewer',{signal:AbortSignal.timeout(5000)});
  const reader=response.body.pipeThrough(new TextDecoderStream()).getReader();
  const snapshot=(await reader.read()).value;
  assert.match(snapshot,/event: snapshot/);assert.doesNotMatch(snapshot,/blocked|relay|private\.json|sceneLayouts/);
  const patch={height:2160,title:'测试标题',blocked:'保密词',sceneLayouts:{end:{layers:{'text-1':{text:'离线草稿'}}}}};
  await request('/api/config',{patch});
  const update=(await reader.read()).value;
  assert.match(update,/event: config/);assert.match(update,/测试标题/);assert.doesNotMatch(update,/保密词|sceneLayouts|离线草稿/);
  await reader.cancel();
  const state=(await request('/api/state?role=editor')).value;
  assert.equal(state.config.sceneLayouts.end.layers['text-1'].text,'离线草稿');
  assert.equal(state.config.height,2160);assert.equal(state.config.blocked,'保密词');
  assert.equal((await request('/api/chat/send',{text:'包含保密词'})).code,400);
  assert.equal((await request('/api/chat/send',{text:'欢迎'})).code,200);
  assert.equal((await request('/api/state')).value.messages[0].text,'欢迎');
  assert.equal((await request('/api/upload',Buffer.from('<html>invalid</html>'))).code,400);
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQI12P4z8DwHwAFgAI/ScLztAAAAABJRU5ErkJggg==','base64');
  const r=await request('/api/upload',png,{'Content-Type':'image/png'});
  assert.equal(r.code,200);assert.match(r.value.id,/^[a-f0-9]{32}\.png$/);
  assert.equal((await request('/media/'+r.value.id)).headers['content-type'],'image/png');
  const {relay}= (await request('/api/connections')).value;
  assert.equal((await request('/api/relay',{room:'1144',messages:[]})).code,403);
  await request('/api/bili',{mode:'relay',room:'1144'});
  const origin='chrome-extension://'+'a'.repeat(32);
  const opt=await fetch(base+'/api/relay',{method:'OPTIONS',headers:{Origin:origin,'Access-Control-Request-Method':'POST'}});
  assert.equal(opt.status,204);assert.equal(opt.headers.get('Access-Control-Allow-Origin'),origin);
  const sendExtension=(room,from=origin)=>request('/api/relay',{room,messages:[],bridgeVersion:2,chatReady:false},{'X-Hoshi-Bridge':relay,Origin:from});
  assert.equal((await sendExtension('1144','https://untrusted.invalid')).code,403);
  const heartbeat=await sendExtension('1144');
  assert.equal(heartbeat.code,200);assert.equal(heartbeat.value.accepted,0);assert.match(heartbeat.value.note,/聊天区/);
  assert.equal((await request('/api/state?role=editor')).value.bili.state,'waiting');
  assert.equal((await request('/api/relay',{room:'222',messages:[]},{'X-Hoshi-Bridge':relay})).code,400);
  const profile={face:'http://i1.hdslb.com/bfs/face/sample.jpg?v=1',admin:true,medal:'测试',level:'9',uid:1923,unknown:'drop'};
  assert.equal((await request('/api/relay',{room:'1144',messages:[{user:'新朋友',text:'你好',profile}]},{'X-Hoshi-Bridge':relay})).code,200);
  await delay(180);
  const shown=(await request('/api/state')).value.messages[0];
  assert.equal(shown.text,'你好');
  assert.deepEqual(shown.profile,{face:'https://i1.hdslb.com/bfs/face/sample.jpg',admin:true,medal:'测试',level:9});
  await request('/api/music/manual',{title:'离线歌曲',position:30,duration:40,playing:false});
  assert.equal((await request('/api/state')).value.music.track.position,30);
  const controlStream=await fetch(base+'/api/events?role=editor',{signal:AbortSignal.timeout(5000)});
  const viewStream=await fetch(base+'/api/events?role=viewer',{signal:AbortSignal.timeout(5000)});
  await stop();
  await Promise.allSettled([controlStream.text(),viewStream.text()]);
  await start();
  const refreshed=(await request('/api/state?role=editor')).value;
  assert.equal(refreshed.config.title,'测试标题');assert.equal(refreshed.messages.length,0);
  assert.equal(refreshed.music.track,null);assert.equal(refreshed.bili.mode,'idle');
  assert.equal((await request('/media/'+r.value.id)).code,200);
});
test('relay snapshots keep independent layer lifetimes, history flags, filters and clear',async t=>{
  const {request}=await harness(t);
  const get=async(role='viewer')=>(await request('/api/state?role='+role)).value.messages;
  const {relay}=(await request('/api/connections')).value;
  const configured=await request('/api/config',{patch:{expire:1,cards:true,cardDuration:0,blocked:'屏蔽',
    layers:{'chat-2':{kind:'chat',options:{expire:0}}}}});
  assert.equal(configured.code,200);assert.equal(configured.value.config.expire,1);
  await request('/api/bili',{mode:'relay',room:'1144'});
  const forward=messages=>request('/api/relay',{room:'1144',messages},{'X-Hoshi-Bridge':relay});
  assert.equal((await forward([
    {key:'old',user:'甲',text:'上一条',initial:true},
    {key:'new',user:'乙',text:'新消息'},
    {key:'skip',user:'丙',text:'屏蔽内容'}
  ])).code,200);
  await delay(1150); // Only the main chat's one-second display interval has elapsed.
  const rows=await get();
  assert.deepEqual(rows.map(row=>[row.text,!!row.history]),[['上一条',true],['新消息',false]]);
  await request('/api/config',{patch:{title:'调整布局'}});
  assert.deepEqual(await get('editor'),rows);
  await request('/api/config',{patch:{blocked:'屏蔽,甲'}});
  assert.deepEqual(await get(),rows.slice(1));
  await request('/api/config',{patch:{blocked:''}});
  assert.deepEqual(await get(),rows.slice(1));
  await forward(Array.from({length:32},(_,i)=>({key:'f'+i,user:'丁',text:'下一批'+i})));
  await delay(200);
  const limited=await get();
  assert.equal(limited.length,32);assert.equal(limited[0].text,'下一批0');
  await request('/api/chat/clear',{});
  assert.deepEqual(await get(),[]);assert.deepEqual(await get('editor'),[]);
});
test('an older editor cannot save its lyrics over a track loaded by a second controller',async t=>{
  const {request}=await harness(t);
  const current=async()=>(await request('/api/state?role=editor')).value.music.track;
  await request('/api/music/manual',{title:'同名',artist:'甲'});
  const old=await current();
  await request('/api/music/manual',{title:'同名',artist:'乙',lyrics:'[00:01]乙'});
  const stale=await request('/api/music/control',{action:'lyrics',value:'[00:01]甲',expectedTrack:old.playId});
  assert.equal(stale.code,409);assert.match(stale.value.error,/歌曲已切换/);
  const next=await current();
  assert.equal(next.lyrics,'[00:01]乙');
  assert.equal((await request('/api/music/control',{action:'lyrics',value:'[00:02]乙',expectedTrack:next.playId})).code,200);
  assert.equal((await current()).lyrics,'[00:02]乙');
});
test('HTTPS deployment requires pairing, reader link cannot edit, no remote desktop access',async t=>{
  const {request}=await harness(t,true);
  assert.equal((await request('/api/state')).code,401);
  assert.equal((await request('/art/hoshi.png')).code,401);
  assert.equal((await request('/art/HOSHI.PNG')).code,401);
  assert.equal((await request('/api/pair',{pin:'bad'})).code,401);
  const ok=await request('/api/pair',{pin:'testing-only-password-23'},{Origin:'https://test.invalid'});
  assert.equal(ok.code,200);assert.match(ok.cookie,/HttpOnly.*Secure/);
  const admin={Cookie:ok.cookie.split(';')[0]};
  const info=(await request('/api/connections',undefined,admin)).value;
  assert.equal(info.pin,'');assert.equal(info.relay,'');
  const key=new URL(info.url).searchParams.get('key');
  const view=await request('/overlay?key='+key);
  assert.equal(view.code,303);assert.equal(view.headers.location,'/overlay');
  const watcher={Cookie:view.cookie.split(';')[0]};
  assert.equal((await request('/api/state',undefined,watcher)).code,200);
  assert.equal((await request('/api/state?role=editor',undefined,watcher)).code,401);
  assert.equal((await request('/api/config',{patch:{title:'x'}},watcher)).code,401);
  assert.equal((await request('/api/config',{patch:{title:'x'}},admin)).code,200);
  assert.equal((await request('/api/music/auto',{mode:'both'},admin)).code,403);
  assert.equal((await request('/api/connections',undefined,watcher)).code,403);
  assert.equal((await request('/api/shutdown',{},admin)).code,404);
});


test('prefix, stripped proxy routes, cookies, viewer isolation and source files',async t=>{
  const {request}=await harness(t,true,'/live');
  assert.equal((await request('/live')).headers.location,'/live/');
  for(const url of ['/','/live/','/live/studio.mjs','/live/resample.mjs','/resample.mjs','/live/stage.css','/live/art/pugua.png']){
    const r=await request(url);assert.equal(r.code,200,url);
    if(url.endsWith('mjs'))assert.match(r.headers['content-type'],/javascript/);
  }
  const control=await request('/live/api/pair',{pin:'testing-only-password-23'});
  assert.match(control.cookie,/Path=\/live\/; HttpOnly; SameSite=Strict; Secure/);
  const editor={Cookie:control.cookie.split(';')[0]},conn=(await request('/api/connections',undefined,editor)).value;
  assert.match(conn.url,/^https:\/\/test.invalid\/live\/overlay\?key=/);
  const signed=await request(conn.url.slice('https://test.invalid'.length));
  assert.equal(signed.code,303);assert.equal(signed.headers.location,'/live/overlay');
  const parts=await request(conn.url.slice('https://test.invalid'.length)+'&parts=rolling,alerts,unknown,rolling&test=unused');
  assert.equal(parts.code,303);assert.equal(parts.headers.location,'/live/overlay?parts=rolling%2Calerts');
  assert.equal((await request(conn.url.slice('https://test.invalid'.length)+'&parts=invalid')).headers.location,'/live/overlay?parts=');
  assert.match(signed.cookie,/Path=\/live\//);
  const view={Cookie:signed.cookie.split(';')[0]};
  assert.equal((await request('/live/api/state?role=viewer',undefined,view)).code,200);
  for(const url of ['/live/api/events?role=editor','/live/api/state?role=editor','/live/api/connections']){
    assert([401,403].includes((await request(url,undefined,view)).code));
  }
  assert.equal((await request('/live/api/config',{patch:{title:'禁止'}},view)).code,401);
  assert.equal((await request('/live/api/device/invite',{music:true},view)).code,401);
  assert.equal((await request('/live/api/relay',{room:'1',messages:[]},editor)).code,404);
  assert.equal((await request('/live/data/private.json')).code,404);
  assert.equal((await request('/live/api/config',{patch:{title:'已更新'}},editor)).code,200);
  assert.equal((await request('/api/state',undefined,view)).value.config.title,'已更新');
});
test('device API persists pairing but never grants a login or a write token',async t=>{
  const {request,start,stop}=await harness(t,true,'/live');
  const login=async()=>({Cookie:(await request('/api/pair',{pin:'testing-only-password-23'})).cookie.split(';')[0]});
  const admin=await login();
  const code=(await request('/api/device/invite',{music:true},admin)).value.code;
  const link=await request('/live/api/device/claim',{music:true,relay:true,code});
  assert.equal(link.code,200);assert.deepEqual(link.value.permissions,{music:true,relay:false});
  const auth={Authorization:'Bearer '+link.value.token};
  assert.equal((await request('/api/device/hello',{},auth)).code,200);
  assert.equal((await request('/api/device/relay',{room:'52',messages:[]},auth)).code,403);
  assert.equal((await request('/api/state?role=editor',undefined,auth)).code,401);
  assert.equal((await request('/api/config',{patch:{}},auth)).code,401);
  assert.equal((await request('/api/music/auto',{mode:'both',lookup:false},admin)).code,200);
  const generation=(await request('/api/device/hello',{},auth)).value.generation;
  assert.equal((await request('/api/device/music',{generation,row:{source:'qq',title:'测试音乐',kind:'title',playing:true},sentAt:Date.now()},auth)).code,200);
  assert.equal((await request('/api/state?role=editor',undefined,admin)).value.music.track.title,'测试音乐');
  await stop();await start();
  assert.equal((await request('/api/device/hello',{},auth)).code,200);
  await request('/api/device/revoke',{},await login());
  assert.equal((await request('/api/device/hello',{},auth)).code,401);
});
test('viewer cookie prevents local OBS from taking over the control panel',async t=>{
  const {request}=await harness(t);
  const {url}=(await request('/api/connections')).value;
  const u=new URL(url),signed=await request(u.pathname+u.search);
  const viewer={Cookie:signed.cookie.split(';')[0]};
  assert.equal((await request('/api/state?role=viewer',undefined,viewer)).code,200);
  assert.equal((await request('/api/state?role=editor',undefined,viewer)).code,401);
  assert.equal((await request('/api/config',{patch:{}},viewer)).code,401);
  assert.equal((await request('/api/spectrum',{id:'reader-1',bands:[]},viewer)).code,401);
  assert.equal((await request('/api/ranking/reset',{},viewer)).code,401);
  assert.equal((await request('/api/link/start',{},viewer)).code,401);
  assert.equal((await request('/api/connections',undefined,viewer)).code,403);
});

test('local editor can preview its OBS URL and still return to the editor after a service restart',async t=>{
  const {request,stop,start}=await harness(t);
  const owner={Cookie:(await request('/')).cookie.split(';')[0]};
  const u=new URL((await request('/api/connections',undefined,owner)).value.url);
  const preview=await request(u.pathname+u.search,undefined,owner);
  assert.equal(preview.code,303);
  assert.equal(preview.cookie,undefined);
  assert.equal((await request('/api/state?role=viewer',undefined,owner)).code,200);
  await stop();await start();
  assert.equal((await request('/api/state?role=editor',undefined,owner)).code,200);
});

test('video requests support bounded byte ranges, and material types cannot be swapped by MIME',async t=>{
  const {request,base}=await harness(t);
  const video=Buffer.concat([Buffer.from('000000206674797069736f6d','hex'),Buffer.from('A'.repeat(128))]);
  const post=(bytes,mime)=>request('/api/upload',bytes,{'Content-Type':mime});
  assert.equal((await post(video,'image/png')).code,400);
  assert.equal((await post(Buffer.from('B'.repeat(100)),'video/webm')).code,400);
  const file=await post(video,'video/mp4');
  assert.equal(file.code,200);assert.match(file.value.id,/^[a-f0-9]{32}\.mp4$/);
  const url=base+'/media/'+file.value.id;
  const head=await fetch(url,{method:'HEAD'});
  assert.equal(head.status,200);assert.equal(head.headers.get('accept-ranges'),'bytes');
  assert.equal(head.headers.get('content-type'),'video/mp4');
  assert.equal(Number(head.headers.get('content-length')),video.length);
  for(const [value,start,end] of [['0-11',0,11],['132-',132,139],['-32',108,139],['12-999',12,139]]){
    const res=await fetch(url,{headers:{Range:'bytes='+value}});
    assert.equal(res.status,206);
    assert.equal(res.headers.get('content-range'),'bytes '+start+'-'+end+'/'+video.length);
    assert.deepEqual(Buffer.from(await res.arrayBuffer()),video.subarray(start,end+1));
  }
  for(const value of ['-0','400-','22-1','-','0-1,5-8']){
    assert.equal((await fetch(url,{headers:{Range:'bytes='+value}})).status,416);
  }
});
test('spectrum data is transient, only an editor can publish, and ranking ignores test messages',async t=>{
  const {request}=await harness(t);
  const bands=Array(64).fill(230),feed=(id,list=bands)=>request('/api/spectrum',{id,bands:list});
  assert.equal((await feed('invalid')).code,400);
  assert.equal((await feed('owner-123',[0,1,2])).code,400);
  assert.equal((await feed('owner-123',Array(64).fill(-5))).code,400);
  assert.equal((await feed('owner-123')).code,200);
  assert.equal((await feed('owner-456')).code,409);
  assert.equal((await feed('owner-123',[])).code,200);
  assert.equal((await feed('owner-456')).code,200);
  await request('/api/config',{patch:{layerState:{game:{name:'private label',locked:true}}}});
  await request('/api/chat/send',{user:'主播',text:'样式测试'});
  const viewer=(await request('/api/state')).value;
  assert.deepEqual(viewer.ranking,{chat:[],gift:[]});
  assert.deepEqual(viewer.config.layerState.game,{locked:true});
  assert.equal(viewer.config.groupPresets,undefined);
  assert.equal(viewer.spectrum,undefined);
  assert.equal((await request('/api/ranking/reset',{})).code,200);
});

test('the local editor has a versioned offline history without a startup dialog or viewer UI',async t=>{
  const {request}=await harness(t);
  const home=(await request('/')).value;
  const version=home.match(/class="studio-version">V([\d.]+)<\/span>/)?.[1];
  assert.ok(version);
  assert.equal(home.split('class="ca-news-open"').length,2);
  assert.ok(home.includes('data-release-id="'+version+'" aria-current="true"'));
  assert.ok(home.includes('data-release-id="early"'));
  assert.doesNotMatch(home,/<dialog[^>]+\sopen[\s=>]/);
  assert.ok(home.includes('src="./updates.js"')&&home.includes('href="./updates.css"'));
  assert.match((await request('/updates.js')).value,/ca-news-query|ca-news-scroll/);
  assert.match((await request('/updates.css')).value,/#ca-updates/);
  assert.doesNotMatch((await request('/overlay')).value,/ca-news-open|ca-updates|updates\.js|updates\.css/);
});
