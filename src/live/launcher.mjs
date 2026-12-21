import {spawn} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
if(Number(process.versions.node.split('.')[0])<24){
  console.error('请先安装 Node.js 24 或更高版本。');process.exit(1);
}
const port=+(process.env.PORT||17860), base='http://127.0.0.1:'+port+(process.env.PUBLIC_BASE_PATH||'').replace(/\/$/,'');
const action=process.argv[2];
const open=()=>process.env.HOSHI_NO_OPEN!=='1'&&spawn('rundll32.exe',['url.dll,FileProtocolHandler',base+'/'],{windowsHide:true,stdio:'ignore'}).unref();
const check=()=>fetch(base+'/health',{signal:AbortSignal.timeout(1500)}).then(r=>r.json()).catch(()=>null);
const exists=(await check())?.app==='HoshiLive';
if(action==='stop'){
  if(!exists){console.log('服务未运行。');process.exit(0)}
  const dir=resolve(process.env.HOSHI_DATA||fileURLToPath(new URL('./data',import.meta.url)));
  let secret;try{secret=JSON.parse(readFileSync(resolve(dir,'private.json'),'utf8')).stop}catch{}
  if(!secret)throw new Error('未找到当前目录的服务密钥。');
  const r=await fetch(base+'/api/shutdown',{method:'POST',headers:{'X-Hoshi-Stop':secret}});
  if(!r.ok)throw new Error('无法停止其他目录中的服务。');
  console.log('正在断开连接并停止服务。');
}else if(exists){
  console.log('蒲瓜牌直播工具已在运行。');open();
}else{
  await import('./server.mjs');
  if((await check())?.app==='HoshiLive')open();
  console.log('请保持此窗口运行。可按 Ctrl+C 停止，也可以双击停止脚本。');
}
