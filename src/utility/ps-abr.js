/* Photoshop ABR，离线解析。输入 ArrayBuffer 或 TypedArray，输出逐行的 8 位覆盖率。
   名称等文字应当用 textContent 显示。spacing / hardness / roundness 是百分数，
   angle 是度。角度、圆度、预设直径由画笔工具应用，硬度已绘入计算笔尖。
   格式参考：Adobe Photoshop File Formats 的 Descriptor / PackBits 章节，
   GIMP 的 gimpbrush-load.c 和 ag-psd 的 ABR 格式说明及样本。 */
function parsePsAbr(input,options={}){
  const limit=key=>{
    const n=options[key],hard=parsePsAbr.limits[key];
    return Number.isSafeInteger(n)&&n>=0?Math.min(n,hard):hard;
  };
  const maxPixels=limit("maxPixels"),maxDimension=limit("maxDimension"),maxBrushes=limit("maxBrushes");
  const bytes=ArrayBuffer.isView(input)?new Uint8Array(input.buffer,input.byteOffset,input.byteLength):
    Object.prototype.toString.call(input)==="[object ArrayBuffer]"?new Uint8Array(input):null;
  if(!bytes||bytes.length<4)throw new Error("Invalid ABR header");
  if(bytes.length>limit("maxBytes"))throw new RangeError("ABR file too large");
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const bad=()=>{throw new Error("Invalid ABR record")};
  const clean=s=>typeof s==="string"?s.replace(/[\0-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,"").trim().slice(0,200):"";
  const title=clean(options.name).replace(/\.abr$/i,"")||"ABR";
  const fallback=i=>title+" "+String(i).padStart(3,"0");
  // 记录和分区均单独限定范围，某一项的错误长度不能读到下一项。
  class Reader{
    constructor(pos,end){this.pos=pos;this.end=end}
    get left(){return this.end-this.pos}
    take(n){
      if(n<0||n>this.left)bad();
      const offset=this.pos;this.pos+=n;return offset;
    }
    block(n){return new Reader(this.take(n),this.pos)}
    byte(){return bytes[this.take(1)]}
    u16(){return view.getUint16(this.take(2))}
    i16(){return view.getInt16(this.take(2))}
    u32(){return view.getUint32(this.take(4))}
    i32(){return view.getInt32(this.take(4))}
    tag(n=4){
      const p=this.take(n);
      return n<=255?String.fromCharCode(...bytes.subarray(p,p+n)):"";
    }
    id(){return this.tag(this.u32()||4)}
    unicode(keep=true){
      const n=this.u32(),p=this.take(n*2);
      let s="";
      if(keep)for(let i=0;i<Math.min(n,256);i++)s+=String.fromCharCode(view.getUint16(p+2*i));
      return clean(s);
    }
  }
  const file=new Reader(0,bytes.length),version=file.u16(),second=file.u16();
  const brushes=[],samples=[],byId=new Map(),presets=[];
  let skipped=0,pixels=0,work=0;
  // 数据本身的预算之外，再限制畸形 RLE 反复解压的工作量。
  function reserve(w,h){
    const n=w*h;
    if(w<1||h<1||w>maxDimension||h>maxDimension||n>maxPixels-pixels||n>2*maxPixels-work)bad();
    work+=n;
  }
  // PackBits：行长表按字节记数，128 是 NOP。每行独立校验输入和展开长度。
  function unpack(p,end,row){
    let x=0;
    while(p<end){
      const code=bytes[p++];
      if(code===128)continue;
      const n=code<128?code+1:257-code;
      if(x+n>row.length)bad();
      if(code<128){
        if(n>end-p)bad();
        row.set(bytes.subarray(p,p+n),x);p+=n;
      }else{
        if(p===end)bad();
        row.fill(bytes[p++],x,x+n);
      }
      x+=n;
    }
    if(x!==row.length)bad();
  }
  function bitmap(r){
    const top=r.i32(),left=r.i32(),height=r.i32()-top,width=r.i32()-left;
    const depth=r.u16(),codec=r.byte();
    if((depth!==8&&depth!==16)||codec>1||width<=0||height<=0||width>maxDimension||height>maxDimension)bad();
    const stride=width*(depth/8),table=r.pos;
    if(codec){
      r.take(2*height);
      let size=0;
      for(let y=0;y<height;y++){
        const n=view.getUint16(table+2*y);
        if(n<2*Math.ceil(stride/128))bad();
        size+=n;
      }
      if(size>r.left)bad();
    }else if(stride*height>r.left)bad();
    reserve(width,height);
    const start=r.pos,alpha=new Uint8Array(width*height);
    if(depth===8&&!codec)alpha.set(bytes.subarray(start,start+alpha.length));
    else{
      const scratch=codec?new Uint8Array(stride):null;
      // Photoshop 常用 0…32768，也有 0…65535 的文件。按行探测，避免分配整张 16 位副本。
      let peak=32768;
      function rows(detect){
        let p=start;
        for(let y=0;y<height;y++){
          const n=codec?view.getUint16(table+2*y):stride;
          if(codec)unpack(p,p+n,scratch);
          const row=codec?scratch:bytes.subarray(p,p+n);
          p+=n;
          if(depth===8)alpha.set(row,y*width);
          else if(detect){
            for(let i=0;i<stride;i+=2){
              if(row[i]>128||(row[i]===128&&row[i+1])){peak=65535;return}
            }
          }else{
            for(let i=0,x=y*width;i<stride;i+=2)alpha[x++]=Math.round((row[i]*256+row[i+1])*255/peak);
          }
        }
      }
      if(depth===16)rows(true);
      rows(false);
    }
    return {width,height,alpha};
  }
  function computed(diameter,hardness){
    if(!Number.isFinite(diameter)||diameter<=0||diameter>maxDimension)bad();
    // 大直径的解析圆保留实际 diameter，缓存的标准笔尖限制为 512²。
    const d=Math.min(512,Math.max(1,Math.round(diameter))),radius=d/2;
    reserve(d,d);
    const alpha=new Uint8Array(d*d),fade=radius*(1-hardness/100);
    for(let y=0;y<d;y++)for(let x=0;x<d;x++){
      const dx=x+.5-radius,dy=y+.5-radius,inside=radius-Math.sqrt(dx*dx+dy*dy);
      const t=fade>=.5?inside/fade:inside+.5;
      alpha[y*d+x]=t>=1?255:t<=0?0:Math.round(255*t*t*(3-2*t));
    }
    return {width:d,height:d,alpha,computed:true};
  }
  function add(tip,name,settings){
    const brush={...tip,name};
    for(const [key,min,max] of [["diameter",1,8192],["spacing",0,1000],["angle",-360,360],["roundness",1,100],["hardness",0,100]]){
      const v=settings[key];
      if(Number.isFinite(v))brush[key]=Math.min(max,Math.max(min,v));
    }
    brushes.push(brush);pixels+=tip.alpha.length;
  }
  function legacy(){
    for(let i=0;i<second;i++){
      if(brushes.length>=maxBrushes||i>=4096||file.left<6){skipped+=second-i;break}
      const type=file.u16(),size=file.u32();
      if(size>file.left){skipped+=second-i;break}
      const r=file.block(size);
      try{
        r.take(4);
        const spacing=r.u16();
        if(type===1){
          const diameter=r.u16(),roundness=r.u16(),angle=r.i16(),hardness=Math.min(100,r.u16());
          add(computed(diameter,hardness),fallback(i+1),{diameter,roundness,angle,hardness,spacing});
        }else if(type===2){
          const name=version===2?r.unicode():"";
          r.take(9); // 抗锯齿与旧式 16 位边界
          add(bitmap(r),name||fallback(i+1),{spacing});
        }else skipped++;
      }catch{skipped++}
    }
  }
  // desc 是 Photoshop Action Descriptor。只保留主画笔形状所需字段，
  // 纹理、双重画笔等嵌套 Brsh 不能覆盖主笔尖。未知类型只终止当前 desc 区。
  let fields=250000;
  function descriptors(r){
    if(r.u32()!==16)bad();
    function count(){
      const n=r.u32();
      if(n>fields)bad();
      fields-=n;return n;
    }
    function reference(){
      for(let i=count();i>0;i--){
        const tag=r.tag();
        if(tag==="Idnt"||tag==="indx"){r.take(4);continue}
        r.unicode(false);r.id();
        if(tag==="prop")r.id();
        else if(tag==="Enmr"){r.id();r.id()}
        else if(tag==="rele")r.take(4);
        else if(tag==="name")r.unicode(false);
        else if(tag!=="Clss")bad();
      }
    }
    function object(depth,role){
      r.unicode(false);
      const out={kind:r.id()};
      for(let i=count();i>0;i--){
        const key=r.id(),type=r.tag();
        let next="";
        if(key==="Brsh"&&role==="root")next="presets";
        else if(key==="Brsh"&&role==="preset")next="shape";
        else if((role==="preset"||role==="shape")&&
          ["Nm  ","sampledData","Dmtr","Spcn","Angl","Rndn","Hrdn"].includes(key))next="value";
        const item=field(type,depth+1,next);
        if(next)out[key]=item;
      }
      return out;
    }
    function field(type,depth,role){
      if(depth>24)bad();
      switch(type){
        case "Objc":case "GlbO":return object(depth,role);
        case "VlLs":
          for(let i=count();i>0;i--){
            const item=field(r.tag(),depth+1,role==="presets"?"preset":"");
            if(role==="presets"){
              if(presets.length<4096)presets.push(item);
              else skipped++;
            }
          }
          break;
        case "TEXT":return r.unicode(role==="value");
        case "UntF":r.take(4);return view.getFloat64(r.take(8));
        case "UnFl":r.take(4);return view.getFloat32(r.take(4));
        case "doub":return view.getFloat64(r.take(8));
        case "long":return r.i32();
        case "bool":r.take(1);break;
        case "enum":r.id();r.id();break;
        case "type":case "GlbC":r.unicode(false);r.id();break;
        case "comp":r.take(8);break;
        case "obj ":reference();break;
        case "alis":case "tdta":case "Pth ":r.take(r.u32());break;
        default:bad();
      }
    }
    object(0,"root");
  }
  const idKey=s=>clean(s).replace(/^\{(.+)\}$/,"$1").toLowerCase();
  let sampleCount=0;
  function collect(r){
    while(r.left>=4){
      if(++sampleCount>4096)bad();
      const size=r.u32(),row=r.block(size);
      r.take(Math.min(r.left,(4-size%4)%4));
      try{
        const id=clean(row.tag(row.byte()));
        row.take(second===1?10:264);
        const sample={id,index:samples.length+1,start:row.pos,end:row.end,used:false};
        samples.push(sample);
        if(id&&!byId.has(idKey(id)))byId.set(idKey(id),sample);
      }catch{skipped++}
    }
  }
  function emit(sample,preset,number){
    if(sample)sample.used=true;
    if(brushes.length>=maxBrushes||pixels>=maxPixels){skipped++;return}
    const s=preset?.Brsh||{};
    const id=sample?.id||"",displayId=/^[\da-f-]{32,38}$/i.test(idKey(id))?"":id;
    const name=clean(preset?.["Nm  "])||clean(s["Nm  "])||displayId||fallback(number);
    const settings={diameter:s.Dmtr,spacing:s.Spcn,roundness:s.Rndn,angle:s.Angl,hardness:s.Hrdn};
    try{
      if(sample){
        if(sample.failed)bad();
        if(!sample.tip){
          sample.tip=bitmap(new Reader(sample.start,sample.end));
          add(sample.tip,name,settings);
        }else{
          // 共享一个采样图像的多个预设只解压一次，各自持有独立的编辑副本。
          const {width,height,alpha}=sample.tip;
          reserve(width,height);
          add({width,height,alpha:alpha.slice()},name,settings);
        }
      }else if(s.kind==="computedBrush"){
        const hard=Number.isFinite(s.Hrdn)?Math.max(0,Math.min(100,s.Hrdn)):100;
        add(computed(s.Dmtr,hard),name,{...settings,hardness:hard});
      }else skipped++;
    }catch{if(sample)sample.failed=true;skipped++}
  }
  function modern(){
    if(second!==1&&second!==2)throw new Error("Unsupported ABR subversion");
    let sections=0;
    while(file.left>=12){
      if(++sections>4096||file.tag()!=="8BIM")break;
      const key=file.tag(),n=file.u32(),truncated=n>file.left,part=file.block(Math.min(n,file.left));
      try{
        if(key==="samp")collect(part);
        else if(key==="desc")descriptors(part);
        if(truncated)skipped++;
      }catch{skipped++}
      // 有些写入器未在分区之间补齐到四字节。
      while(file.left&&file.pos%4&&bytes[file.pos]===0)file.pos++;
    }
    if(file.left>3||bytes.subarray(file.pos).some(b=>b!==0))skipped++;
    // 预设与样本的顺序可以不同，也可共享同一采样图像。
    for(let i=0;i<presets.length;i++){
      const preset=presets[i],shape=preset?.Brsh;
      let sample;
      if(shape?.kind==="sampledBrush"||shape?.sampledData){
        const id=idKey(shape.sampledData);
        sample=id?byId.get(id):samples.length===1?samples[0]:null;
      }
      emit(sample,preset,i+1);
    }
    for(const sample of samples)if(!sample.used)emit(sample,null,sample.index);
  }
  if(version===1||version===2)legacy();
  else if([6,7,9,10].includes(version))modern();
  else throw new Error("Unsupported ABR version");
  return {version,brushes,skipped};
}
parsePsAbr.limits=Object.freeze({maxBytes:128*1024*1024,maxPixels:64*1024*1024,maxBrushes:512,maxDimension:8192});
