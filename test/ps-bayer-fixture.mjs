// Small single-strip uncompressed Bayer DNG. No embedded JPEG or thumbnail.
export function makeDNG(w=320,h=224){
  const entries=[],add=(tag,type,values)=>{
    const a=typeof values==="string"?[...Buffer.from(values+"\0")]:Array.isArray(values)?values:[values];
    const n=[0,1,1,2,4,8,0,0,0,4,8][type],b=Buffer.alloc(n*a.length);
    a.forEach((x,i)=>{
      if(n===1)b[i]=x;
      else if(n===2)b.writeUInt16LE(x,i*2);
      else if(n===4)b.writeUInt32LE(x,i*4);
      else{b.writeInt32LE(x[0],i*8);b.writeInt32LE(x[1],i*8+4)}
    });
    const e={tag,type,count:a.length,b};entries.push(e);return e;
  };
  add(254,4,0);add(256,4,w);add(257,4,h);add(258,3,16);add(259,3,1);add(262,3,32803);
  add(271,2,"Offline");add(272,2,"Test Camera");const offset=add(273,4,0);add(274,3,1);
  add(277,3,1);add(278,4,h);add(279,4,w*h*2);add(284,3,1);
  add(33421,3,[2,2]);add(33422,1,[0,1,1,2]);
  add(50706,1,[1,4,0,0]);add(50707,1,[1,1,0,0]);add(50708,2,"Offline Test Camera");
  add(50710,1,[0,1,2]);add(50711,3,1);add(50714,3,0);add(50717,4,16383);
  add(50719,4,[0,0]);add(50720,4,[w,h]);add(50721,10,[32404,-15371,-4985,-9692,18760,415,556,-2040,10572].map(x=>[x,10000]));
  add(50728,5,[[1,1],[1,1],[1,1]]);add(50778,3,21);add(50829,4,[0,0,h,w]);
  const base=8,sz=base+6+entries.length*12;
  let ptr=sz;for(const e of entries)if(e.b.length>4){e.ptr=ptr;ptr+=(e.b.length+1)&~1}
  const b=Buffer.alloc(ptr+w*h*2);b.write("II");b.writeUInt16LE(42,2);b.writeUInt32LE(base,4);b.writeUInt16LE(entries.length,8);
  offset.b.writeUInt32LE(ptr);
  entries.forEach((e,i)=>{
    const p=10+i*12;b.writeUInt16LE(e.tag,p);b.writeUInt16LE(e.type,p+2);b.writeUInt32LE(e.count,p+4);
    if(e.ptr)b.writeUInt32LE(e.ptr,p+8);
    e.b.copy(b,e.ptr||p+8);
  });
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const ch=(x%2)+(y%2);
    const v=(ch===0?x/w:ch===2?y/h:1-x/w)*14500+400;
    b.writeUInt16LE(Math.round(v),ptr+2*(y*w+x));
  }
  return b;
}
