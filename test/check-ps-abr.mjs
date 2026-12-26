// node test/check-ps-abr.mjs
// --fixture 在系统临时目录生成两个可手工导入的原创 ABR 文件，不依赖网络或第三方库。
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {runInThisContext} from "node:vm";

const source=readFileSync(new URL("../src/utility/ps-abr.js",import.meta.url),"utf8");
const parse=runInThisContext("(()=>{"+source+"\nreturn parsePsAbr})()");
let passed=0;
function test(name,fn){fn();passed++;console.log("PASS",name)}

// 独立写出小型二进制记录。故意使用负坐标，避免把 right / bottom 当作宽高。
const bytes=(...values)=>Buffer.from(values);
const cat=(...parts)=>Buffer.concat(parts.map(p=>Buffer.isBuffer(p)?p:Buffer.from(p,"latin1")));
const short=n=>bytes(n>>8,n),long=n=>bytes(n>>24,n>>16,n>>8,n);
const double=n=>{const b=Buffer.alloc(8);b.writeDoubleBE(n);return b};
const utf=s=>cat(long(s.length+1),Buffer.from(s+"\0","utf16le").swap16());
const pad=b=>cat(b,Buffer.alloc((-b.length)&3));
const block=b=>cat(long(b.length),b);
const bounds=(w,h,num)=>cat(num(-7),num(-3),num(h-7),num(w-3));
const bitmap=(w,h,pixels,bits=8,codec=0)=>cat(bounds(w,h,long),short(bits),bytes(codec),pixels);
const packed=(...rows)=>cat(...rows.map(r=>short(r.length)),...rows);
const old=(v,...records)=>cat(short(v),short(records.length),...records);
const legacy=(v,name,data,w,h)=>cat(short(2),block(cat(long(0),short(23),v===2?utf(name):"",bytes(1),bounds(w,h,short),data)));
const calc=(d,h)=>cat(short(1),block(cat(long(0),short(13),short(d),short(55),short(-17),short(h))));
const section=(key,b)=>cat("8BIM",key,pad(block(b)));
const modern=(v,minor,...parts)=>cat(short(v),short(minor),...parts);
const sampled=(id,data,minor=2)=>pad(block(cat(bytes(id.length),id,Buffer.alloc(minor===1?10:264),data)));
const key=id=>cat(long(id.length===4?0:id.length),id);
const obj=(id,items)=>cat(utf(""),key(id),long(items.length),...items.map(([k,v])=>cat(key(k),v)));
const unit=(num,u="#Prc")=>cat("UntF",u,double(num));
function preset(name,id,diameter=30,hardness=70){
  const shape=[["Dmtr",unit(diameter,"#Pxl")],["Angl",unit(-15,"#Ang")],["Rndn",unit(85)],["Spcn",unit(21)]];
  if(id)shape.push(["sampledData",cat("TEXT",utf(id))],["Nm  ",cat("TEXT",utf("Source"))]);
  else shape.push(["Hrdn",unit(hardness)]);
  return cat("Objc",obj("brushPreset",[
    ["Nm  ",cat("TEXT",utf(name))],
    ["Brsh",cat("Objc",obj(id?"sampledBrush":"computedBrush",shape))],
    ["dualBrush",cat("Objc",obj("dualBrush",[["Brsh",cat("Objc",obj("computedBrush",[["Dmtr",unit(4,"#Pxl")]]))]]))],
    ["flipX",cat("bool",bytes(0))],["mode",cat("enum",key("BlnM"),key("Nrml"))]
  ]));
}
const desc=(...entries)=>section("desc",cat(long(16),obj("null",[["Brsh",cat("VlLs",long(entries.length),...entries)]])));
const a="490643ec-7f51-45e7-9060-4c0f78d1a245",b="259ecb4b-545c-48be-99e5-960f8c815e19";
const raw=bitmap(3,2,bytes(0,50,127,180,200,255));
const rle=bitmap(4,2,packed(bytes(128,1,0,25,255,127),bytes(253,255,128)),8,1);
const mask=t=>Array.from(t.alpha);
test("ABR 1 采样笔尖与计算笔尖",()=>{
  const out=parse(old(1,legacy(1,"",raw,3,2),calc(7,0),calc(7,100)),{name:"圆笔.abr"});
  assert.equal(out.version,1);assert.equal(out.skipped,0);
  const [first,soft,hard]=out.brushes;
  assert.equal(first.name,"圆笔 001");assert.equal(first.spacing,23);
  assert.deepEqual(mask(first),[0,50,127,180,200,255]);
  assert.deepEqual([soft.angle,soft.roundness,soft.hardness,soft.spacing],[-17,55,0,13]);
  assert.equal(soft.alpha[24],255);assert.equal(hard.alpha[0],0);assert.ok(soft.alpha[22]<hard.alpha[22]);
});
test("ABR 2 中文名称、RLE 混合数据包、空指令与有偏移的输入视图",()=>{
  const file=old(2,legacy(2,"毛笔 🖌",rle,4,2));
  const bytes=cat("junk",file,"tail");
  const [p]=parse(new DataView(bytes.buffer,bytes.byteOffset+4,file.length)).brushes;
  assert.equal(p.name,"毛笔 🖌");assert.deepEqual(mask(p),[0,25,127,127,255,255,255,255]);
});
test("ABR 6.1 / 6.2 / 7 / 9 / 10 分区、Unicode 名称、ID 配对与重复预设",()=>{
  for(const [v,m] of [[6,1],[6,2],[7,1],[9,2],[10,2]]){
    const file=modern(v,m,section("patt",bytes(7)),desc(preset("B",b),preset("彩色 A",a),preset("A copy",a)),
      section("samp",cat(sampled(a,raw,m),sampled(b,rle,m))));
    const {version,brushes,skipped}=parse(Uint8Array.from(file).buffer);
    assert.equal(version,v);assert.equal(skipped,0);
    assert.deepEqual(brushes.map(t=>[t.name,t.width,t.height]),[["B",4,2],["彩色 A",3,2],["A copy",3,2]]);
    const [tip,one,two]=brushes;
    assert.deepEqual([tip.angle,tip.spacing,tip.roundness,tip.diameter],[-15,21,85,30]);
    one.alpha.fill(0);assert.equal(two.alpha[5],255);
  }
});
test("无采样区的计算笔尖保留预设尺寸和硬度",()=>{
  const {brushes:[p],skipped}=parse(modern(10,2,desc(preset("软圆",null,29,17))));
  assert.equal(skipped,0);assert.equal(p.width,29);assert.equal(p.hardness,17);assert.equal(p.name,"软圆");
  assert.equal(p.alpha[14*29+14],255);assert.equal(p.alpha[0],0);
});
test("16 位未压缩与 RLE 正确区分 32768 和 65535 满量程",()=>{
  for(const max of [32768,65535])for(const codec of [0,1]){
    const row=cat(short(16384),short(0),short(8192)),end=cat(short(max),short(32768),short(0));
    const pixels=codec?packed(cat(bytes(5),row),cat(bytes(5),end)):cat(row,end);
    const data=bitmap(3,2,pixels,16,codec);
    const [p]=parse(modern(10,2,section("samp",sampled(a,data)))).brushes;
    assert.deepEqual(mask(p),max===32768?[128,0,64,255,255,0]:[64,0,32,255,128,0]);
  }
});
test("损坏行、无效类型和超大尺寸不影响后续笔尖",()=>{
  const damaged=[
    bitmap(3,1,packed(bytes(253,1)),8,1), // 输出长度越界
    bitmap(3,1,packed(bytes(2,1)),8,1),   // 文字包越界
    bitmap(3,1,packed(bytes(255,1)),8,1), // 输出长度不足
    bitmap(3,1,bytes(0,8,255,5),8,1),    // 行表长度超过当前记录
    bitmap(3,2,bytes(2,4),8,0),bitmap(1,1,bytes(1),32),bitmap(1,1,bytes(1),8,9),
    bitmap(0,12,bytes(1)),bitmap(1000000,1000000,bytes(1))
  ];
  const damagedSection=section("samp",cat(...damaged.map((d,i)=>sampled("bad"+i,d)),sampled(a,raw)));
  const out=parse(modern(6,2,damagedSection));
  assert.equal(out.skipped,damaged.length);assert.equal(out.brushes.length,1);assert.equal(out.brushes[0].alpha[5],255);
  const oldOut=parse(old(1,cat(short(9),block(bytes(0,0))),calc(3,60)));
  assert.equal(oldOut.skipped,1);assert.equal(oldOut.brushes.length,1);
});
test("未知描述符单独跳过，未关联的有效样本仍可用",()=>{
  const bad=section("desc",cat(long(16),obj("null",[["Brsh","NOPE"]])));
  const out=parse(modern(7,2,bad,section("samp",sampled("Pencil",rle))));
  assert.equal(out.skipped,1);assert.equal(out.brushes[0].name,"Pencil");
  assert.equal(parse(modern(6,1,desc(preset("缺失",b)))).skipped,1);
});
test("输入检查、截断和文件 / 单边 / 总像素 / 数量预算",()=>{
  const file=modern(10,2,section("samp",cat(sampled(a,raw),sampled(b,rle))));
  assert.throws(()=>parse(bytes(0,2)),/header/);
  assert.throws(()=>parse(old(57)),/version/);assert.throws(()=>parse(modern(10,3)),/subversion/);
  assert.throws(()=>parse(file,{maxBytes:file.length-1}),/too large/);
  assert.equal(parse(file,{maxDimension:3}).skipped,1);
  assert.equal(parse(file,{maxBrushes:1}).skipped,1);
  assert.equal(parse(file,{maxPixels:13}).skipped,1);
  assert.equal(parse(file,{maxPixels:14}).brushes.length,2);
  assert.equal(parse(old(1,calc(8193,70)),{maxDimension:100000}).skipped,1);
  assert.equal(parse(cat(short(1),short(65535),short(2),long(0xffffffff))).skipped,65535);
  assert.equal(parse(modern(6,2,section("samp",long(0xffffffff)))).skipped,1);
  for(let end=4;end<file.length;end+=17){
    const out=parse(file.subarray(0,end));
    assert.ok(out.brushes.every(t=>t.alpha.length===t.width*t.height));
  }
});
test("过深列表、超长字符串、伪造大数组不会吞掉下一分区",()=>{
  let list=cat("long",long(3));
  for(let i=0;i<40;i++)list=cat("VlLs",long(1),list);
  for(const invalid of [list,cat("VlLs",long(0xffffffff)),cat("TEXT",long(0xffffffff))]){
    const damaged=section("desc",cat(long(16),obj("null",[["Brsh",invalid]])));
    const out=parse(modern(7,1,damaged,section("samp",sampled(a,raw,1))));
    assert.equal(out.skipped,1);assert.deepEqual(mask(out.brushes[0]),[0,50,127,180,200,255]);
  }
  const partial=modern(10,2,cat("8BIMsamp",long(0x7fffffff),sampled(a,raw)));
  const out=parse(partial);assert.equal(out.skipped,1);assert.equal(out.brushes.length,1);
});
console.log(passed+" passed");
if(process.argv.includes("--fixture")){
  const dir=mkdtempSync(join(tmpdir(),"ps-abr-"));
  function fixture(name,data){
    const file=join(dir,name);
    assert.equal(parse(data).skipped,0);
    writeFileSync(file,data,{flag:"wx"});console.log(file);
  }
  // 五瓣花与斜纹笔尖均由公式生成。第一个文件覆盖旧版采样，第二个覆盖现代预设及 RLE。
  const d=51,petals=Buffer.alloc(d*d),rows=[];
  for(let y=0;y<d;y++){
    for(let x=0;x<d;x++){
      const u=x-25,v=y-25,edge=18+6*Math.sin(5*Math.atan2(u,v)),r=Math.hypot(u,v);
      petals[y*d+x]=Math.round(255*Math.min(1,Math.max(0,edge-r),Math.max(0,r-3)));
    }
    rows.push(cat(bytes(d-1),petals.subarray(y*d,y*d+d)));
  }
  const tip=bitmap(d,d,petals),hatch=Buffer.alloc(64*32);
  for(let i=0;i<hatch.length;i++)hatch[i]=((i%64+Math.floor(i/64))%10)<4?255:0;
  fixture("sampled-v2.abr",old(2,legacy(2,"五瓣花",tip,d,d),legacy(2,"斜纹",bitmap(64,32,hatch),64,32)));
  fixture("presets-v10.abr",modern(10,2,
    section("samp",cat(sampled(a,bitmap(d,d,packed(...rows),8,1)),sampled(b,bitmap(64,32,hatch)))),
    desc(preset("斜纹印章",b,64),preset("五瓣花",a,d),preset("柔边圆笔",null,45,15))));
}
