// node test/check-live.mjs — no account, desktop session, live room or public endpoint required.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {fetchStudioZip} from '../src/live/public/archive.mjs';
import {execFileSync} from 'node:child_process';
import {readFileSync, readdirSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {browserPage,liveZip,appFiles,deliveryFiles,shortcutPage,desktopRelease} from './build-live.mjs';
import {desktopFiles,launcherName} from './desktop-files.mjs';
import {imageLabels,geometry,normalize} from '../src/live/public/core.mjs';
import {mediaURL} from '../src/live/public/stage.mjs';
import {mediaRefs,backup} from '../src/live/public/files.mjs';
import {route,chinese} from './registry.mjs';
const root=join(dirname(fileURLToPath(import.meta.url)),'..');
const service=join(root,'src/live');
const bytes=name=>readFileSync(join(root,name));
const read=name=>bytes(name).toString('utf8').replace(/\r\n/g,'\n');
const version=JSON.parse(read('src/live/version.json')).version;
const zipName='PuguaLive-'+version+'.zip';
const page=read('live/index.html'),zip=bytes('live/'+zipName);
let pass=0,fail=0;
async function check(label,test){
  try{await test();pass++}catch(e){fail++;console.error(label,String(e.stdout||e.stderr||e.message).slice(-1400))}
}
await check('本地版与设备测试',()=>{
  const names=appFiles.filter(f=>f.startsWith('test/')&&f.endsWith('.test.mjs'));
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
  assert(page.includes('data-zip-name="'+zipName+'"'));
  assert(page.includes('data-home="../index.html"')&&page.includes('aria-label="返回首页"'));
  assert(!page.includes('src="./studio.mjs"'));
});
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
await check('网页转发说明与随包扩展的路径、名称和版本一致',()=>{
  const manifest=JSON.parse(read('src/live/browser-bridge/manifest.json'));
  const appLabel='「'+manifest.name+'」'+manifest.version;
  assert(deliveryFiles.includes('app/browser-bridge/manifest.json'));
  for(const file of ['src/live/public/studio.mjs','src/live/desktop/Readme.txt','src/live/README.md']){
    const doc=read(file);
    for(const label of [appLabel,'browser-bridge','edge://extensions/','chrome://extensions/'])
      assert.ok(doc.includes(label),file+' 缺少 '+label);
  }
  assert(page.includes('PuguaLive/app/browser-bridge'));
});
await check('打包前核对发布文件与安装包摘要',()=>{
  assert(page.includes('data-zip-bytes="'+zip.length+'" data-zip-hash="'+sha(zip)+'"'));
});
await check('下载进度、断流重试和乱序分段重组',async()=>{
  const block=1024*1024,sample=zip.subarray(0,block*5+157);
  const meta={zipHash:sha(sample),zipBytes:sample.length};
  const seen=[],history=[];
  const load=async(src,options)=>{
    assert.equal(src,'./'+zipName);assert.equal(options.credentials,'omit');
    const [,from,to]=/^bytes=(\d+)-(\d+)$/.exec(options.headers.Range).map(Number);
    const attempt=seen.includes(from);
    seen.push(from);
    if(from===block*2&&!attempt)throw Error('临时掉线');
    const stop=from===block&&!attempt?to-321:to+1;
    return new Response(sample.subarray(from,stop),{status:206,headers:{'Content-Range':'bytes '+from+'-'+to+'/'+sample.length}});
  };
  const result=await fetchStudioZip('./'+zipName,meta,n=>history.push(n),load);
  assert(Buffer.from(result).equals(sample));
  assert.equal(seen.length,8);assert.equal(history[0],0);assert.equal(history.at(-1),100);
  assert(history.length>4&&history.every((n,i)=>i===0||n>history[i-1]));
});
await check('普通静态服务整包下载和错误文件拦截',async()=>{
  const sample=zip.subarray(0,62000);
  const meta={zipHash:sha(sample),zipBytes:sample.length};
  const good=await fetchStudioZip('local',meta,undefined,async()=>new Response(sample));
  assert(Buffer.from(good).equals(sample));
  await assert.rejects(fetchStudioZip('local',meta,undefined,async()=>new Response(new Uint8Array(sample.length))),/校验失败/);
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
  assert(offline.includes('"/'+zipName+'":"data:application/zip;base64,'+zip.toString('base64')+'"'));
  for(const name of ['pugua','coast','seasons','relay-devmode','relay-puzzle','relay-menu','board-ice','board-night','board-sakura','board-mint'])assert(offline.includes('"/art/'+name+'.png":"data:image/png;base64,'));
  assert(!offline.includes('src="../assets/offline/'));
});
await check('旧立绘配置安全忽略与图片丢失时禁止请求',async()=>{
  const c=normalize({avatar:'default',avatarLast:'default',frameMode:'none'});
  assert.equal('avatar' in c,false);assert.equal(c.frameMode,'none');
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
  const art=['coast','pugua','seasons','relay-devmode','relay-puzzle','relay-menu','board-ice','board-night','board-sakura','board-mint'].map(n=>'art/'+n+'.png');
  assert.deepEqual(walk('live').sort(),['index.html','shortcuts.html','resample.mjs',zipName,'downloads/'+desktopRelease.file,'downloads/version.json','version.json',...art].map(n=>'live/'+n).sort());
  assert.equal(read('live/shortcuts.html'),shortcutPage());
  for(const file of art)assert(bytes('live/'+file).equals(bytes('src/live/public/'+file)));
  assert(read('live/resample.mjs')===read('src/live/public/resample.mjs'));
});
await check('本站和 GitHub 共用同一个发布包，不与网页定制包混用',()=>{
  const {file,version:desktop,bytes:size,sha256,github}=desktopRelease;
  const mirror=bytes('live/downloads/'+file);
  assert.deepEqual(JSON.parse(read('live/downloads/version.json')),{version:desktop,bytes:size,sha256});
  assert.equal(file,'PuguaLive-'+desktop+'.zip');
  assert.equal(desktopRelease.repository,'https://github.com/Porgont/PuguaLive');
  assert.equal(github,desktopRelease.repository+'/releases/download/v'+desktop+'/'+file);
  assert(page.includes('data-repository')&&page.includes('查看 GitHub 仓库'));
  assert.equal(mirror.length,size);
  assert.equal(sha(mirror),sha256);
  assert(page.includes(github)&&page.includes('直链下载')&&page.includes('GitHub 下载'));
  assert.equal(mirror.subarray(0,4).toString('hex'),'504b0304');
  assert(!appFiles.some(f=>f.includes('site/downloads')));
});
await check('托盘启动系统默认浏览器控制台',()=>{
  const host=read('src/live/desktop/TrayHost.cs');
  assert(host.includes('BindBrowserClick(tray, OpenBrowser)')&&host.includes('icon.MouseClick +=')&&!host.includes('tray.MouseDoubleClick'));
  assert(host.includes('ContextMenuStrip = menu')&&host.includes('SystemInformation.DoubleClickTime'));
  assert(page.includes('左键单击右下角的蒲瓜图标')&&!page.includes('双击右下角蒲瓜图标'));
  assert(host.includes('Program.Shell(service.Address)')&&host.includes('退出直播工具并停止服务'));
  assert(page.includes('双击「蒲瓜牌直播工具.exe」')&&page.includes('系统默认浏览器')&&!page.includes('WebView2'));
  assert.equal(read('live/version.json'),read('src/live/version.json'));
});
await check('从已发布压缩包独立恢复 x64 启动器和固定版本的运行库',()=>{
  const binaries=desktopFiles({preferArchive:true});
  const files=new Map(binaries.map(f=>[f.path,f.bytes]));
  assert.equal(files.size,3);
  for(const path of [launcherName,'app/runtime/node.exe'])
      assert.equal(files.get(path).toString('ascii',0,2),'MZ');
  const exe=files.get(launcherName),pe=exe.readUInt32LE(60);
  assert.equal(exe.readUInt16LE(pe+4),0x8664);
  assert.equal(exe.readUInt16LE(pe+24+68),2);
  assert(files.get('app/runtime/Node-LICENSE.txt').length>1000);
});
await check('下载包仅含经过核对的程序、运行库和公共素材',()=>{
  assert.equal(deliveryFiles.length,new Set(deliveryFiles).size);
  assert(deliveryFiles.includes(launcherName)&&deliveryFiles.includes('app/deploy/nginx-live.conf'));
  assert(!deliveryFiles.some(f=>f.endsWith('.msi')));
  for(const name of deliveryFiles){
    assert(!/(^|\/)(?:\.|data\/|private|hoshi\.png|node_modules\/)|\.tmp$|\.log$/i.test(name),name);
  }
  for(const name of appFiles){
    if(!name.endsWith('.png'))assert(!/[A-Za-z]:[\\/]Users[\\/]|Image_\d{10}|-----BEGIN .*PRIVATE KEY-----/.test(read('src/live/'+name)),name);
  }
  assert(zip.equals(liveZip()),'本地压缩包与允许发布的文件清单不同步');
  assert.equal(zip.readUInt16LE(zip.length-12),deliveryFiles.length);
});
console.log(pass+' passed, '+fail+' failed');
if(fail)process.exitCode=1;
