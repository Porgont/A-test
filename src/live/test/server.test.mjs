import test from 'node:test';
import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import http from 'node:http';
import net from 'node:net';
import {once} from 'node:events';
import {mkdtempSync,readdirSync,unlinkSync,rmdirSync,existsSync,readFileSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {tmpdir} from 'node:os';

async function getPort(){
  const testSocket=net.createServer();testSocket.listen(0,'127.0.0.1');await once(testSocket,'listening');
  const port=testSocket.address().port;
  testSocket.close();await once(testSocket,'close');return port;
}
async function harness(t){
  const port=await getPort();
  const parent=resolve(process.env.HOSHI_TEST_TMP||tmpdir());
  const data=mkdtempSync(join(parent,'hoshi-server-tests-'));
  let proc;
  const start=async()=>{
    proc=fork(new URL('../server.mjs',import.meta.url),[],{silent:true,windowsHide:true,env:{
      ...process.env,HOSHI_DATA:data,PUBLIC_BASE_PATH:'',PORT:String(port),HOSHI_HOST:'127.0.0.1',
      HOSHI_PASSWORD:'',HOSHI_ORIGIN:''
    }});
    proc.stderr.on('data',s=>console.error(s.toString()));
    await Promise.race([once(proc.stdout,'data'),once(proc,'exit').then(()=>{throw Error('Test server failed to start')})]);
  };
  const stop=async()=>{
    if(!proc?.connected)return;
    const done=once(proc,'exit');proc.send('shutdown');const [code]=await done;
    assert.equal(code,0,'shutdown must exit cleanly');
  };
  const base='http://127.0.0.1:'+port;
  const request=(path,body,headers={})=>new Promise((yes,no)=>{
    const req=http.request(base+path,{method:body===undefined?'GET':'POST',
      headers:{...(body===undefined?{}:{'Content-Type':'application/json'}),...headers}},
      res=>{const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>{
        const raw=Buffer.concat(chunks);
        const value=res.headers['content-type']?.includes('json')?JSON.parse(raw.toString('utf8')):raw;
        yes({code:res.statusCode,headers:res.headers,value});
      })});
    req.on('error',no);req.end(body===undefined?undefined:Buffer.isBuffer(body)?body:JSON.stringify(body));
  });
  t.after(async()=>{
    await stop();
    if(dirname(data)!==parent||!data.startsWith(join(parent,'hoshi-server-tests-')))throw Error('Unexpected test path');
    const backups=join(data,'backups');
    if(existsSync(backups)){
      for(const f of readdirSync(backups))unlinkSync(join(backups,f));
      rmdirSync(backups);
    }
    const media=join(data,'media');
    if(existsSync(media)){
      for(const f of readdirSync(media))if(/^[0-9a-f]{32}\.(?:png|jpg|webp|gif|mp4|webm|mp3|wav|ogg)$/.test(f))unlinkSync(join(media,f));
      rmdirSync(media);
    }
    for(const f of ['private.json','config.json'])if(existsSync(join(data,f)))unlinkSync(join(data,f));
    rmdirSync(data);
  });
  await start();
  return {base,request,data};
}

test('startup creates daily config backup without secrets',async t=>{
  const {data}=await harness(t);
  const backups=join(data,'backups');
  assert.ok(existsSync(backups),'backups directory should exist after startup');
  const files=readdirSync(backups).filter(f=>/^config-\d{4}-\d{2}-\d{2}\.json$/.test(f));
  assert.equal(files.length,1,'expected one daily config backup file');
  const raw=readFileSync(join(backups,files[0]),'utf8');
  const parsed=JSON.parse(raw);
  assert.equal(typeof parsed,'object');
  const keys=JSON.parse(readFileSync(join(data,'private.json'),'utf8'));
  assert.ok(!raw.includes(keys.reader),'backup must not contain reader secret');
  assert.ok(!raw.includes(keys.relay),'backup must not contain relay secret');
  assert.ok(!raw.includes(keys.stop),'backup must not contain stop secret');
});

test('POST /api/upload-audio validates magic bytes and serves uploaded WAV',async t=>{
  const {request}=await harness(t);
  const bad=await request('/api/upload-audio',Buffer.from('not-an-audio-file-at-all'),{'Content-Type':'audio/wav'});
  assert.equal(bad.code,400);

  // Minimal valid 44-byte PCM WAV header
  const wav=Buffer.alloc(44);
  wav.write('RIFF',0);
  wav.writeUInt32LE(36,4);
  wav.write('WAVE',8);
  wav.write('fmt ',12);
  wav.writeUInt32LE(16,16);
  wav.writeUInt16LE(1,20);
  wav.writeUInt16LE(1,22);
  wav.writeUInt32LE(44100,24);
  wav.writeUInt32LE(88200,28);
  wav.writeUInt16LE(2,32);
  wav.writeUInt16LE(16,34);
  wav.write('data',36);
  wav.writeUInt32LE(0,40);

  const up=await request('/api/upload-audio',wav,{'Content-Type':'audio/wav'});
  assert.equal(up.code,200);
  assert.match(up.value.id,/^[a-f0-9]{32}\.wav$/);

  const got=await request('/media/'+up.value.id);
  assert.equal(got.code,200);
  assert.equal(got.headers['content-type'],'audio/wav');
  assert.deepEqual(got.value,wav);
});
