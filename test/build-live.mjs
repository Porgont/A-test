// The browser editor and the authenticated Node service use the same studio and renderer.
import {createHash} from 'node:crypto';
import {existsSync,readFileSync,writeFileSync,mkdirSync,copyFileSync} from 'node:fs';
import {deflateRawSync} from 'node:zlib';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {zipParts} from '../src/live/public/archive.mjs';
const root=join(dirname(fileURLToPath(import.meta.url)),'..');
const source=join(root,'src/live'),out=join(root,'live');
const read=f=>readFileSync(join(source,f),'utf8').replace(/\r\n/g,'\n');
const pub=f=>read('public/'+f);
const scripts=['core','icons','resample','stage','crop','layers','layout','ui','files','archive','playback','draft','devices','studio'];
const art=['pugua.png','coast.png','seasons.png'];
// The signed upstream MSI is stored once in Git, verbatim as the first ZIP entry.
// Rebuilds reuse that pinned resource or a verified local copy. No install/network step.
export const installer='node-v24.24.0-x64.msi';
export const installerSHA='50f26ad6f4edf20c2e85800d344addc9c8173b174c2920cb926d4514282622c6';
function installerBytes(){
  const cache=join(root,'assets/offline',installer);
  let bytes;
  if(existsSync(cache))bytes=readFileSync(cache);
  else if(existsSync(join(out,'PuguaLive.zip'))){
    const pkg=readFileSync(join(out,'PuguaLive.zip'));
    if(pkg.length>=30&&pkg.readUInt32LE(0)===0x04034b50&&pkg.readUInt16LE(8)===0){
      const len=pkg.readUInt16LE(26),start=30+len+pkg.readUInt16LE(28);
      if(pkg.toString('utf8',30,30+len)==='PuguaLive/'+installer)bytes=pkg.subarray(start,start+pkg.readUInt32LE(18));
    }
  }
  if(!bytes||createHash('sha256').update(bytes).digest('hex')!==installerSHA){
    throw Error('找不到校验通过的 Node.js 24 安装包，请根据 src/live/docs/NODE.md 恢复本地构建缓存。');
  }
  return bytes;
}
// Explicit inventory. Never walk a live workspace to build a public download.
export const deliveryFiles=[
  installer,'docs/NODE.md','README.md','package.json','start.cmd','stop.cmd','launcher.mjs','server.mjs','tools/player.ps1',
  'docs/ARTWORK.md','docs/DEPLOY.md','deploy/nginx-live.conf','deploy/pugua-live.service','deploy/env.example',
  ...['bili','music','device','connector'].map(f=>'lib/'+f+'.mjs'),
  ...['popup.html','manifest.json','popup.js','worker.js','watch.js'].map(f=>'browser-bridge/'+f),
  ...['index.html','launch.js','overlay.html','overlay.mjs','stage.css','studio.css','art/mark.svg',
      ...scripts.map(f=>f+'.mjs'),...art.map(f=>'art/'+f)].map(f=>'public/'+f),
  ...['bili','core','music','service','device','layers'].map(f=>'test/'+f+'.test.mjs')
];
export function liveZip(){
  return Buffer.concat(zipParts(deliveryFiles.map(path=>{
    if(path===installer)return {path:'PuguaLive/'+path,bytes:installerBytes()};
    let bytes=readFileSync(join(source,path));
    if(!path.endsWith('.png')){
      const text=bytes.toString('utf8').replace(/\r\n/g,'\n');
      bytes=Buffer.from(path.endsWith('.cmd')?text.replace(/\n/g,'\r\n'):text);
    }
    const compressed=path.endsWith('.png')?undefined:deflateRawSync(bytes);
    return {path:'PuguaLive/'+path,bytes,compressed};
  })));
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
function bundledResources(){
  const files={};
  for(const name of art)files['/art/'+name]=dataURL('image/png',readFileSync(join(source,'public/art',name)));
  files['/PuguaLive.zip']=dataURL('application/zip',readFileSync(join(out,'PuguaLive.zip')));
  return files;
}
export function browserPage({offline=false,home='../index.html',version=''}={}){
  const sources=Object.fromEntries(['core.mjs','icons.mjs','stage.mjs','resample.mjs','stage.css'].map(f=>[f,pub(f)]));
  const resources=offline?bundledResources():{};
  const zip=offline?null:readFileSync(join(out,'PuguaLive.zip'));
  const integrity=zip?' data-zip-bytes="'+zip.length+'" data-zip-hash="'+createHash('sha256').update(zip).digest('hex')+'"':'';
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
    .replace('<link rel="stylesheet" href="./studio.css">',()=>'<style>'+pub('studio.css')+'</style>')
    .replace('<script defer src="./launch.js"></script>','')
    .replaceAll('./art/pugua.png',resources['/art/pugua.png']||'./art/pugua.png')
    .replace('正在连接直播控制台…','正在打开本机草稿…')
    .replace('<script type="module" src="./studio.mjs"></script>',()=>'<script type="module">\n'+script+setup+'\n</script>');
  return src;
}
export function buildLive(ver){
  mkdirSync(join(out,'art'),{recursive:true});
  for(const name of art)copyFileSync(join(source,'public/art',name),join(out,'art',name));
  copyFileSync(join(source,'public/resample.mjs'),join(out,'resample.mjs'));
  writeFileSync(join(out,'PuguaLive.zip'),liveZip());
  const cache=join(root,'assets/offline');
  mkdirSync(cache,{recursive:true});
  writeFileSync(join(cache,'pugua-live.js'),'Object.assign(globalThis.__puguaResources,'+literal(bundledResources())+');\n');
  writeFileSync(join(out,'index.html'),browserPage({version:ver.version}));
  console.log('wrote live/index.html and public desktop bundle');
}
