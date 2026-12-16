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
    const fail=()=>{throw Error('本机版文件不完整，请刷新页面后重试。')};
    if(end<0)fail();
    const d=new DataView(base.buffer,base.byteOffset+end,22);
    offset=d.getUint32(16,true);count=d.getUint16(10,true);dirSize=d.getUint32(12,true);
    if(d.getUint32(0,true)!==0x06054b50||!count||offset+dirSize!==end||base[0]!==80||base[1]!==75)fail();
    parts.push(base.subarray(0,offset));dir.push(base.subarray(offset,end));
  }
  for(const {path,bytes,compressed} of files){
    if(!/^[a-z0-9._/-]+$/i.test(path)||path.startsWith('/')||path.includes('..'))throw Error('压缩包路径无效');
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
