// node test/check-live.mjs — no account, desktop session, live room or public endpoint required.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync, readdirSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {browserPage,liveZip,deliveryFiles,installer} from './build-live.mjs';
import {imageLabels,geometry,normalize,setPortrait} from '../src/live/public/core.mjs';
import {mediaURL} from '../src/live/public/stage.mjs';
import {mediaRefs,backup} from '../src/live/public/files.mjs';
import {route,chinese} from './registry.mjs';
const root=join(dirname(fileURLToPath(import.meta.url)),'..');
const service=join(root,'src/live');
const bytes=name=>readFileSync(join(root,name));
const read=name=>bytes(name).toString('utf8').replace(/\r\n/g,'\n');
const version=JSON.parse(read('src/version.json')).version;
const page=read('live/index.html'),zip=bytes('live/PuguaLive.zip');
let pass=0,fail=0;
async function check(label,test){
  try{await test();pass++}catch(e){fail++;console.error(label,String(e.stdout||e.stderr||e.message).slice(-1400))}
}
await check('本机版与设备测试',()=>{
  const names=deliveryFiles.filter(f=>f.startsWith('test/')&&f.endsWith('.test.mjs'));
  const result=execFileSync(process.execPath,['--test','--test-reporter=tap',...names],
    {cwd:service,encoding:'utf8',timeout:90000,stdio:['ignore','pipe','pipe']});
  const passed=Number(/^# pass (\d+)/m.exec(result)?.[1]);
  assert(passed>=30&&/^# fail 0$/m.test(result)&&/^# skipped 0$/m.test(result));
  pass+=passed-1;
});
await check('入口路径与浏览器版本',()=>{
  assert.equal(route('live'),'live/index.html');
  assert(page===browserPage({version}),'请重新运行构建脚本');
  assert(page.includes('data-release="'+version+'"')&&page.includes('data-edition="browser"'));
  assert(page.includes('data-home="../index.html"')&&page.includes('aria-label="返回首页"'));
  assert(!page.includes('src="./studio.mjs"'));
});
await check('内联模块语法',()=>{
  const open='<script type="module">',start=page.indexOf(open),end=page.indexOf('</script>',start);
  assert(start!==-1&&end>start&&page.indexOf('</script>',end+1)===-1);
  execFileSync(process.execPath,['--input-type=module','--check'],{input:page.slice(start+open.length,end),stdio:'pipe'});
});
await check('离线网页包含图片、程序与相对首页',()=>{
  const home=chinese('index'),offline=browserPage({offline:true,home,version});
  assert(offline.includes('data-home="'+home+'"'));
  assert(offline.includes('class="gate-home" href="'+home+'"'));
  assert(offline.includes('"\/PuguaLive.zip":"data:application/zip;base64,'+zip.toString('base64')+'"'));
  for(const name of ['pugua','coast','seasons'])assert(offline.includes('"/art/'+name+'.png":"data:image/png;base64,'));
  assert(!offline.includes('src="../assets/offline/'));
});
await check('禁用私人立绘与图片丢失时禁止请求',async()=>{
  setPortrait(false);
  const c=normalize({avatar:'default',avatarLast:'default'});
  assert.equal(c.avatar,'obs');assert.equal(c.avatarLast,'obs');
  assert.equal(Object.keys(imageLabels).length,13);
  const id='a'.repeat(32)+'.png',cfg=normalize({avatarFile:id,imageSlots:{cover:id},galleryItems:[id,'art:0']});
  assert.deepEqual(mediaRefs(cfg),[id]);
  globalThis.__puguaResources={};
  try{
    assert(!mediaURL('/media/'+id).includes(id));
    await assert.rejects(backup(cfg),/原图已丢失/);
  }finally{delete globalThis.__puguaResources}
});
await check('游戏开窗与 4K 读数',()=>{
  const g=geometry(normalize({height:2160})),r=g.game;
  assert.deepEqual([g.w,g.h,r.x,r.y,r.w,r.h],[3840,2160,40,174,2880,1620]);
});
await check('只读页独立于工具箱与示例',()=>{
  const viewer=read('src/live/public/overlay.html');
  assert(viewer.includes('overlay.mjs')&&viewer.includes('stage.css'));
  assert(!/toolbox-back|返回首页|studio\.mjs|<nav|<button/.test(viewer));
});
await check('静态目录与白名单完全一致',()=>{
  const walk=dir=>readdirSync(join(root,dir),{withFileTypes:true}).flatMap(f=>{
    const path=dir+'/'+f.name;
    assert(!f.isSymbolicLink());
    return f.isDirectory()?walk(path):[path];
  });
  const art=['coast','pugua','seasons'].map(n=>'art/'+n+'.png');
  assert.deepEqual(walk('live').sort(),['index.html','resample.mjs','PuguaLive.zip',...art].map(n=>'live/'+n).sort());
  for(const file of art)assert(bytes('live/'+file).equals(bytes('src/live/public/'+file)));
  assert(read('live/resample.mjs')===read('src/live/public/resample.mjs'));
});
await check('下载包仅含指定源码、公共素材、部署样例和测试',()=>{
  assert.equal(deliveryFiles.length,new Set(deliveryFiles).size);
  assert(deliveryFiles.includes('start.cmd')&&deliveryFiles.includes('deploy/nginx-live.conf'));
  for(const name of deliveryFiles){
    assert(!/(^|\/)(?:\.|data\/|private|hoshi\.png|node_modules\/)|\.tmp$|\.log$/i.test(name),name);
    if(name!==installer&&!name.endsWith('.png'))assert(!/[A-Za-z]:[\\/]Users[\\/]|Image_\d{10}|-----BEGIN .*PRIVATE KEY-----/.test(read('src/live/'+name)),name);
  }
  assert(zip.equals(liveZip()),'本机压缩包与允许发布的文件清单不同步');
  assert.equal(zip.readUInt16LE(zip.length-12),deliveryFiles.length);
});
console.log(pass+' passed, '+fail+' failed');
if(fail)process.exitCode=1;
