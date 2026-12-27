// The browser editor and the authenticated Node service use the same studio and renderer.
import {displayStart,displayStyle,displayScript} from './display.mjs';
import {legalMarkup,legalStyle,legalScript} from './legal.mjs';
import {updatesScript,updatesStyle} from './updates.mjs';
import {releaseDialog,updatesButton} from '../src/live/lib/news.mjs';
import {createHash} from 'node:crypto';
import {existsSync,readFileSync,writeFileSync,mkdirSync,copyFileSync} from 'node:fs';
import {deflateRawSync} from 'node:zlib';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {zipParts} from '../src/live/public/archive.mjs';
import {installDesktopDownloads} from '../src/live/site/downloads.mjs';
const root=join(dirname(fileURLToPath(import.meta.url)),'..');
const source=join(root,'src/live'),out=join(root,'live');
const read=f=>readFileSync(join(source,f),'utf8').replace(/\r\n/g,'\n');
const pub=f=>read('public/'+f);
// Hosted Windows downloads and the editor's frozen scene ZIP have
// independent versions. Never rebuild the mirrored release asset here.
const release=JSON.parse(read('site/desktop.json'));
if(!/^\d+\.\d+(?:\.\d+)?$/.test(release.version))throw Error('无效的直播本地版版本号');
const file='PuguaLive-'+release.version+'.zip';
const repository='https://github.com/Porgont/PuguaLive';
export const desktopRelease={...release,file,repository,github:repository+'/releases/download/v'+release.version+'/'+file};
function checkDesktopMirror(){
  const bytes=readFileSync(join(out,'downloads',file));
  if(bytes.length!==release.bytes||createHash('sha256').update(bytes).digest('hex')!==release.sha256)
    throw Error('站内标准包与 GitHub 发布文件不一致 '+file);
}
const scripts=['shadows','widgets','plates','core','scenes','icons','resample','stream','extras','stage','crop','plateeditor','stylemodel','styleinputs','cardstyle','typography','controls','layers','precision','transform','rulers','timeline','shortcuts','layout','ui','appearance','files','archive','playback','draft','devices','layerstyle','speech','capture','studio'];
const art=['pugua.png','coast.png','seasons.png','relay-devmode.png','relay-puzzle.png','relay-menu.png','board-ice.png','board-night.png','board-sakura.png','board-mint.png'];
import {desktopFiles,pinned,destination} from './desktop-files.mjs';
// 直播工具使用独立版本线（src/live/version.json）和独立公告（src/live/updates*.json）。
// 公告子流程合入前，单独工作树临时回退到工具箱 src/updates*.json，仅用于本地构建测试。
const toolboxSrc=join(root,'src');
const liveVersion=()=>JSON.parse(read('version.json'));
function liveDataPath(name){
  const local=join(source,name);
  return existsSync(local)?local:join(toolboxSrc,name);
}
function liveHistory(){
  const recentPath=join(source,'updates.json');
  if(existsSync(recentPath)){
    const recent=JSON.parse(readFileSync(recentPath,'utf8'));
    const archivePath=join(source,'updates-archive.json');
    const archive=existsSync(archivePath)?JSON.parse(readFileSync(archivePath,'utf8')):[];
    return [...(Array.isArray(recent)?recent:[]),...(Array.isArray(archive)?archive:[])];
  }
  const recent=JSON.parse(readFileSync(join(toolboxSrc,'updates.json'),'utf8'));
  const archivePath=join(toolboxSrc,'updates-archive.json');
  const archive=existsSync(archivePath)?JSON.parse(readFileSync(archivePath,'utf8')):[];
  return [...(Array.isArray(recent)?recent:[]),...(Array.isArray(archive)?archive:[])];
}
// 与 test/updates.mjs 相同的内联压缩：把公告类名替换成随页内联的短名，保持样式/脚本一致。
const shrinkNews=s=>s
  .replace(/ca-news-(head|heading|count|close|scroll|empty|title|query|enter|veil)\b/g,(_,k)=>'c'+k[0]+k.at(-1))
  .replace(/\bca-(find|filters)\b/g,(_,k)=>'c'+k[0]+k.at(-1))
  .replace(/\bdata-series\b/g,'data-s')
  .replace(/\.dataset\.series\b/g,'.dataset.s');
// Explicit inventory. Never walk a live workspace to build a public download.
export const appFiles=[
  'docs/NODE.md','README.md','package.json','start.cmd','stop.cmd','launcher.mjs','server.mjs','tools/player.ps1',
  'docs/ARTWORK.md','docs/DEPLOY.md','deploy/nginx-live.conf','deploy/pugua-live.service','deploy/env.example',
  ...['bili','room-page','music','device','connector','news'].map(f=>'lib/'+f+'.mjs'),
  ...['popup.html','manifest.json','popup.js','rooms.js','worker.js','reader.js','watch.js','faces.js'].map(f=>'browser-bridge/'+f),
  ...['index.html','launch.js','english.js','language.js','shortcuts.css','shortcuts.html','overlay.html','overlay.mjs','stage.css','studio.css','art/mark.svg',
      ...scripts.map(f=>f+'.mjs'),...art.map(f=>'art/'+f)].map(f=>'public/'+f),
  ...['bili','guest-room','core','music','service','device','layers','interaction','components','addons','scenes','editing','styles','plates','gallery-output'].map(f=>'test/'+f+'.test.mjs')
];
const newsFiles=['updates.css','updates.js','updates.json','updates-archive.json'];
export const deliveryFiles=[
  ...Object.keys(pinned().files).map(destination),'使用说明.txt','app/version.json',...newsFiles.map(f=>'app/'+f),...appFiles.map(f=>'app/'+f),'app/public/display.css','app/public/display.js'
];
export function liveZip(){
  const files=desktopFiles();
  const instructions=read('desktop/Readme.txt').replace(/\n/g,'\r\n');
  files.push({path:'使用说明.txt',bytes:Buffer.from('\uFEFF'+instructions)},
    {path:'app/version.json',bytes:Buffer.from(read('version.json'))});
  for(const name of newsFiles){
    const bytes=name.endsWith('.json')
      ?readFileSync(liveDataPath(name))
      :Buffer.from(read('../'+name));
    files.push({path:'app/'+name,bytes});
  }
  for(const name of appFiles){
    let bytes=readFileSync(join(source,name));
    if(!name.endsWith('.png')){
      let text=bytes.toString('utf8').replace(/\r\n/g,'\n');
      if(name==='public/index.html'){
        text=text
          .replace('<html lang="zh-CN">','<html lang="zh-CN" data-edition="desktop">')
          .replace('<link rel="stylesheet" href="./studio.css">','<link rel="stylesheet" href="./studio.css">\n<link rel="stylesheet" href="./display.css">')
          .replace('<script defer src="./language.js"></script>','<script defer src="./language.js"></script>\n<script defer src="./display.js"></script>');
      }
      bytes=Buffer.from(name.endsWith('.cmd')?text.replace(/\n/g,'\r\n'):text);
    }
    files.push({path:'app/'+name,bytes});
  }
  files.push(
    {path:'app/public/display.css',bytes:Buffer.from(displayStyle+'\n')},
    {path:'app/public/display.js',bytes:Buffer.from(displayStart+'\n'+displayScript+'\n')}
  );
  const packed=files.map(({path,bytes})=>({path:'PuguaLive/'+path,bytes,
    compressed:path.endsWith('.png')?undefined:deflateRawSync(bytes)}));
  return Buffer.concat(zipParts(packed));
}
// Compile the project's simple, static ES module graph into lexical scopes. No runtime eval,
// no file:// cross-origin module loads, and no dependency on a CDN or a bundler installation.
function inlineGraph(){
  const done=new Set();
  return scripts.map(name=>{
    const exports=[];
    const code=pub(name+'.mjs')
      .replace(/^import \{([^}\n]+)\} from '\.\/([a-z]+)\.mjs';$/gm,(_,symbols,dependency)=>{
        if(!done.has(dependency))throw Error(name+' depends on '+dependency);
        return 'const {'+symbols+'}=modules.'+dependency+';';
      })
      .replace(/^export ((?:async )?(?:function|class|const) (\w+))/gm,(_,decl,id)=>{exports.push(id);return decl});
    if(/^(?:export|import)\s/m.test(code))throw Error('无法内联模块 '+name);
    done.add(name);
    return 'modules.'+name+'=(()=>{\n'+code+'\nreturn {'+exports.join(',')+'};\n})();';
  }).join('\n');
}
const literal=o=>JSON.stringify(o).replaceAll('<','\\u003c').replaceAll('>','\\u003e');
const dataURL=(mime,bytes)=>'data:'+mime+';base64,'+bytes.toString('base64');
// Plain file:// pages cannot fetch ZIPs. Generated wrappers stay in the ignored
// local cache, while the standalone Chinese and iOS copies carry their own bytes.
const fileSetup=`if(location.protocol==='file:'){
  await new Promise(resolve=>{
    const s=document.createElement('script');
    s.onload=s.onerror=resolve;s.src='../assets/offline/pugua-live.js';
    document.head.append(s);
  });
}\n`;
const zipName=version=>'PuguaLive-'+version+'.zip';
function bundledResources(version){
  const files={};
  for(const name of art)files['/art/'+name]=dataURL('image/png',readFileSync(join(source,'public/art',name)));
  files['/'+zipName(version)]=dataURL('application/zip',readFileSync(join(out,zipName(version))));
  return files;
}
export function browserPage({offline=false,home='../index.html',version=''}={}){
  if(!version)version=liveVersion().version;
  const sources=Object.fromEntries(['shadows.mjs','widgets.mjs','plates.mjs','core.mjs','icons.mjs','stream.mjs','extras.mjs','stage.mjs','resample.mjs','stage.css'].map(f=>[f,pub(f)]));
  const resources=offline?bundledResources(version):{};
  const zip=offline?null:readFileSync(join(out,zipName(version)));
  const integrity=' data-zip-name="'+zipName(version)+'"'+(zip?' data-zip-bytes="'+zip.length+'" data-zip-hash="'+createHash('sha256').update(zip).digest('hex')+'"':'');
  const desktop='('+installDesktopDownloads.toString().replace(/\r\n/g,'\n')+')('+literal(desktopRelease)+',modules);';
  const script='const modules=Object.create(null);\nglobalThis.__puguaSources='+literal(sources)+';\n'+
    'globalThis.__puguaResources='+literal(resources)+';\n'+(offline?'':fileSetup)+inlineGraph().replace(/<\/script/gi,'<\\/script');
  let stage=pub('stage.css');
  if(offline){
    // Set these as CSS variables from the embedded resources below to avoid a second copy.
    for(const name of ['coast','seasons'])stage=stage.replaceAll('url(./art/'+name+'.png)','var(--scene-'+name+')');
  }
  const setup=offline?`for(const n of ['coast','seasons'])document.documentElement.style.setProperty('--scene-'+n,'url("'+globalThis.__puguaResources['/art/'+n+'.png']+'")');\n`:'';
  const src=pub('index.html').replace('<html lang="zh-CN">','<html lang="zh-CN" data-edition="browser" data-home="'+home+'" data-release="'+version+'"'+integrity+'>')
    .replace('class="gate-home" href="https://cal.pugua.net/"','class="gate-home" href="'+home+'"')
    .replace('直播控制台</title>','Conium Acid 的工具箱</title>')
    .replace('<link rel="stylesheet" href="./stage.css">',()=>'<style id="stageStyle">'+stage+'</style>')
    .replace('<link rel="stylesheet" href="./studio.css">',()=>'<style>'+pub('studio.css')+'\n'+displayStyle+'\n'+legalStyle+'\n'+updatesStyle+'\n'+read('site/downloads.css')+'</style>')
    .replace('<link rel="stylesheet" href="./shortcuts.css">',()=>'<style>'+pub('shortcuts.css')+'</style>')
    .replace('<script defer src="./launch.js"></script>','')
    .replace('<script defer src="./english.js"></script>','')
    .replace('<script defer src="./language.js"></script>','')
    .replace('</footer>',()=>updatesButton+'</footer>\n'+legalMarkup({live:true,offline})+'\n'+shrinkNews(releaseDialog(liveHistory(),version)))
    .replaceAll('./art/pugua.png',resources['/art/pugua.png']||'./art/pugua.png')
    .replace('正在连接直播控制台…','正在打开本机草稿…')
    .replace('<script type="module" src="./studio.mjs"></script>',()=>'<script type="module">\n'+displayStart+'\n'+displayScript+'\n'+legalScript+'\n'+updatesScript+'\n'+pub('english.js')+'\n'+pub('language.js')+'\n'+script+setup+'\n'+desktop+'\n</script>');
  return src;
}
export function shortcutPage(){
  return pub('shortcuts.html')
    .replace('<body class="key-page">','<body class="key-page" data-site>')
    .replace('<link rel="stylesheet" href="./shortcuts.css">',()=>'<style>'+pub('shortcuts.css')+'</style>')
    .replace('<script type="module" src="./shortcuts.mjs"></script>',()=>'<script type="module">'+pub('shortcuts.mjs')+'</script>');
}
export function buildLive(){
  checkDesktopMirror();
  // The Windows tray checks the standard ZIP, independent of the frozen scene editor.
  writeFileSync(join(out,'downloads','version.json'),read('site/desktop.json'));
  const ver=liveVersion();
  mkdirSync(join(out,'art'),{recursive:true});
  for(const name of art)copyFileSync(join(source,'public/art',name),join(out,'art',name));
  copyFileSync(join(source,'public/resample.mjs'),join(out,'resample.mjs'));
  // A clean checkout reads its pinned runtime from the current scene
  // ZIP, so finish building and verifying before replacing that file.
  const sceneZip=liveZip(),target=join(out,zipName(ver.version));
  if(!existsSync(target)||!readFileSync(target).equals(sceneZip))writeFileSync(target,sceneZip);
  writeFileSync(join(out,'version.json'),read('version.json'));
  const cache=join(root,'assets/offline');
  mkdirSync(cache,{recursive:true});
  writeFileSync(join(cache,'pugua-live.js'),'Object.assign(globalThis.__puguaResources,'+literal(bundledResources(ver.version))+');\n');
  writeFileSync(join(out,'shortcuts.html'),shortcutPage());
  writeFileSync(join(out,'index.html'),browserPage({version:ver.version}));
  console.log('wrote live/index.html and public desktop bundle '+zipName(ver.version));
}
