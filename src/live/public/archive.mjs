// ZIP32. Build a new directory when adding the user's scene to the clean download.
// The scene and its images are only appended in the user's browser.
const encoder=new TextEncoder();
const crcTable=Uint32Array.from({length:256},(_,i)=>{
  for(let k=0;k<8;k++)i=(i>>>1)^(i&1?0xedb88320:0);
  return i;
});
function crc(bytes){
  let n=-1;
  for(const b of bytes)n=(n>>>8)^crcTable[(n^b)&255];
  return (n^-1)>>>0;
}
function header(size,...values){
  const buf=new Uint8Array(size),data=new DataView(buf.buffer);
  for(const [i,v,n] of values)if(n===4)data.setUint32(i,v,true);else data.setUint16(i,v,true);
  return buf;
}
export function zipParts(files,base=null){
  const parts=[],dir=[];
  let offset=0,count=0,dirSize=0;
  if(base){
    const end=base.byteLength-22;
    const fail=()=>{throw Error('本地版文件不完整，请刷新页面后重试。')};
    if(end<0)fail();
    const d=new DataView(base.buffer,base.byteOffset+end,22);
    offset=d.getUint32(16,true);count=d.getUint16(10,true);dirSize=d.getUint32(12,true);
    if(d.getUint32(0,true)!==0x06054b50||!count||offset+dirSize!==end||base[0]!==80||base[1]!==75)fail();
    parts.push(base.subarray(0,offset));dir.push(base.subarray(offset,end));
  }
  for(const {path,bytes,compressed} of files){
    const nativeName=path==='PuguaLive/蒲瓜牌直播工具.exe'||path==='PuguaLive/使用说明.txt';
    if(!nativeName&&(!/^[a-z0-9._/-]+$/i.test(path)||path.startsWith('/')||path.includes('..')))throw Error('压缩包路径无效');
    const name=encoder.encode(path),payload=compressed||bytes;
    const common=[[4,20],[6,2048],[8,compressed?8:0],[12,33],[14,crc(bytes),4],[18,payload.length,4],[22,bytes.length,4],[26,name.length]];
    parts.push(header(30,[0,0x04034b50,4],...common),name,payload);
    dir.push(header(46,[0,0x02014b50,4],[4,20],...common.map(([i,v,n])=>[i+2,v,n]),[42,offset,4]),name);
    offset+=30+name.length+payload.length;
    dirSize+=46+name.length;count++;
    if(offset>0x7fffffff||count>65535)throw Error('打包内容过大，请精简素材。');
  }
  return [...parts,...dir,header(22,[0,0x06054b50,4],[8,count],[10,count],[12,dirSize,4],[16,offset,4])];
}

// Only the public ZIP is fetched. Uploaded files stay in the browser.
// Pages supports byte ranges. A basic static server may send the entire file instead.
export async function fetchStudioZip(src,meta,progress=()=>{},request=fetch){
  const size=Number(meta.zipBytes),chunk=1024*1024;
  if(!Number.isSafeInteger(size)||size<22||size>128*1024*1024||!/^[a-f0-9]{64}$/.test(meta.zipHash))
    throw Error('本地版信息不完整，请刷新页面后重试。');
  const data=new Uint8Array(size),active=new Set();
  let loaded=0,next=chunk,stopped=false,shown=-1;
  function report(){
    const value=Math.floor(100*loaded/size);
    if(value>shown){shown=value;progress(value)}
  }
  async function part(start){
    const end=Math.min(size,start+chunk);
    let ranged=true;
    for(let attempt=0;attempt<3;attempt++){
      if(stopped)throw Error('下载已停止');
      const controller=new AbortController();
      active.add(controller);
      let timer,written=0;
      const watch=()=>{clearTimeout(timer);timer=setTimeout(()=>controller.abort(),30000)};
      try{
        watch();
        const response=await request(src,{signal:controller.signal,credentials:'omit',redirect:'error',cache:'no-store',
          headers:ranged?{Range:'bytes='+start+'-'+(end-1)}:{}});
        const full=response.status===200&&start===0;
        if(!full&&(response.status!==206||response.headers.get('Content-Range')!=='bytes '+start+'-'+(end-1)+'/'+size)){
          if(start===0&&[400,403,405,416].includes(response.status))ranged=false;
          throw Error('下载响应不完整');
        }
        const length=full?size:end-start;
        const push=bytes=>{
          if(bytes.length+written>length)throw Error('安装包大小不匹配');
          data.set(bytes,start+written);written+=bytes.length;loaded+=bytes.length;report();
        };
        if(response.body?.getReader){
          const reader=response.body.getReader();
          for(;;){
            const {value,done}=await reader.read();
            if(done)break;
            push(value);watch();
          }
        }else push(new Uint8Array(await response.arrayBuffer()));
        if(written!==length)throw Error('文件不完整');
        return full;
      }catch{
        controller.abort();loaded-=written;
        if(stopped||attempt===2)throw Error('下载中断，请检查网络后重新下载。当前草稿已保留。');
        await new Promise(resolve=>setTimeout(resolve,400*(attempt+1)));
      }finally{
        clearTimeout(timer);active.delete(controller);
      }
    }
  }
  async function worker(){
    while(next<size&&!stopped){
      const start=next;next+=chunk;
      await part(start);
    }
  }
  try{
    report();
    if(!await part(0))await Promise.all(Array.from({length:4},worker));
    if(loaded!==size)throw Error('本地版文件不完整，请重新下载。');
    if(globalThis.crypto?.subtle){
      const digest=await crypto.subtle.digest('SHA-256',data);
      const hash=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
      if(hash!==meta.zipHash)throw Error('压缩包校验失败，请刷新页面再下载。');
    }
    return data;
  }finally{
    stopped=true;
    for(const controller of active)controller.abort();
  }
}
