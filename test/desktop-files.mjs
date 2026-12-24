// The tracked clean download carries the pinned runtime. A fresh checkout can
// rebuild on macOS or Linux without installing .NET, npm modules or Windows tools.
import {existsSync,readFileSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {inflateRawSync} from 'node:zlib';
import {fileURLToPath} from 'node:url';
const root=dirname(dirname(fileURLToPath(import.meta.url)));
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const get=path=>readFileSync(join(root,path));
export function sourceStamp(){
  const list=['test/compile-live.ps1','src/live/public/art/pugua.png',
    ...['Launcher.cs','TrayHost.cs','app.manifest'].map(f=>'src/live/desktop/'+f)];
  return digest(list.map(name=>{
    const bytes=get(name);
    return digest(name.endsWith('.png')?bytes:bytes.toString('utf8').replace(/\r\n/g,'\n'));
  }).join('\n'));
}
export const pinned=()=>JSON.parse(get('src/live/desktop/pins.json'));
export const launcherName='蒲瓜牌直播工具.exe';
export const destination=name=>name==='Launcher.exe'?launcherName:'app/runtime/'+name;
function fromZip(zip,name){
  const wanted='PuguaLive/'+destination(name);
  for(let i=0;i+30<=zip.length&&zip.readUInt32LE(i)===0x04034b50;){
    const method=zip.readUInt16LE(i+8),length=zip.readUInt32LE(i+18),size=zip.readUInt32LE(i+22);
    const start=i+30,n=zip.readUInt16LE(i+26),body=start+n+zip.readUInt16LE(i+28);
    if(body+length>zip.length)break;
    if(zip.toString('utf8',start,start+n)===wanted){
      if(size>105*1024*1024||![0,8].includes(method))break;
      const data=zip.subarray(body,body+length);
      return method===8?inflateRawSync(data,{maxOutputLength:size}):data;
    }
    i=body+length;
  }
}
export function desktopFiles({preferArchive=false}={}){
  const pin=pinned();
  if(sourceStamp()!==pin.sources)throw Error('桌面源码已修改，请在 Windows 下重新编译启动器并核对摘要');
  let zip;
  return Object.entries(pin.files).map(([name,hash])=>{
    if(!/^[A-Za-z0-9._-]+$/.test(name))throw Error('运行库路径无效');
    const file=join(root,'assets/offline/desktop',name);
    let bytes;
    if(!preferArchive&&existsSync(file))bytes=readFileSync(file);
    else{
      zip??=get((()=>{const version=JSON.parse(get('src/live/version.json')).version,current='live/PuguaLive-'+version+'.zip';return existsSync(join(root,current))?current:'live/PuguaLive.zip'})());
      bytes=fromZip(zip,name);
    }
    if(!bytes||digest(bytes)!==hash)
      throw Error(name+' 内容缺失或摘要不符，请根据 src/live/docs/NODE.md 恢复已核验的文件。');
    return {path:destination(name),bytes};
  });
}
