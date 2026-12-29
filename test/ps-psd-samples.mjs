// Small deterministic fixtures. These do not call the Studio writer.
import {deflateSync} from "node:zlib";
const join=(...items)=>Buffer.concat(items.map(t=>Buffer.from(t)));
const int=(v,n)=>{const b=Buffer.alloc(n);b.writeUIntBE(v<0?2**(8*n)+v:v,0,n);return b};
const i16=n=>int(n,2),i32=n=>int(n,4),i64=n=>join(i32(Math.floor(n/2**32)),i32(n));
const block=bytes=>join(i32(bytes.length),bytes);
export const sample=(c,x,y,depth=16)=>(1+x*599+y*3679+c*23101)%(depth===16?65536:256);
export function fixture({large=true,depth=16,comp=3,w=29,h=13,layers=true,alpha=false,locks=4}={}){
  const wide=large?i64:i32,count=alpha?4:3;
  const header=join("8BPS",i16(large?2:1),Buffer.alloc(6),i16(count),i32(h),i32(w),i16(depth),i16(3),i32(0),i32(0));
  const max=2**depth-1;
  function encode(n,start){
    const data=[],lengths=[];
    for(let c=start;c<start+n;c++)for(let y=0;y<h;y++){
      const bytes=Buffer.alloc(w*depth/8);
      let prior=0;
      for(let x=0;x<w;x++){
        const value=c===3?[0,Math.round(max*.5),max][x%3]:sample(c,x,y,depth);
        const delta=comp===3?(value-prior)&max:value;
        if(depth===16)bytes.writeUInt16BE(delta,x*2);else bytes[x]=delta;
        prior=value;
      }
      if(comp===1){
        const parts=[];
        for(let k=0;k<bytes.length;k+=128){
          const part=bytes.subarray(k,k+128);
          parts.push(Buffer.from([part.length-1]),part);
        }
        const row=Buffer.concat(parts);
        lengths.push((large?i32:i16)(row.length));data.push(row);
      }else data.push(bytes);
    }
    const raw=Buffer.concat(data);
    return join(i16(comp),Buffer.concat(lengths),comp>=2?deflateSync(raw):raw);
  }
  const merged=encode(count,0);
  if(!layers)return join(header,wide(0),merged);
  const parts=Array.from({length:count},(_,c)=>encode(1,c));
  const info=join(i16(alpha?-1:1),i32(0),i32(0),i32(h),i32(w),i16(count),
    ...parts.flatMap((v,c)=>[i16(c===3?-1:c),wide(v.length)]),"8BIMnorm",[255,0,0,0],
    block(join(i32(0),i32(0),[3],"RGB","8BIMPxSD",wide(4),[1,2,3,4],"8BIMlspf",i32(4),i32(locks))),...parts);
  const padded=join(info,Buffer.alloc((4-info.length%4)%4));
  const section=depth===16?join(wide(0),i32(0),"8BIMMt16",wide(0),"8BIMLr16",wide(padded.length),padded):
    join(wide(padded.length),padded,i32(0));
  return join(header,wide(section.length),section,merged);
}
