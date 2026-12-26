// node test/check-ps-brush-store.mjs。仅依赖 Node，测试过程中不访问浏览器或用户数据库。
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const source=["ps-abr","ps-brush-store"].map(n=>readFileSync(new URL("../src/utility/"+n+".js",import.meta.url),"utf8")).join("\n");
const bind=new Function("indexedDB","document","createImageBitmap",source+"\nreturn createPsBrushStore;");
const normalize=p=>({...p,spacing:p.spacing??18});
const create=bind();
const store=create({normalize});
const file=(name,content)=>Object.assign(new Blob([content]),{name});
const json=data=>file("test.pugua-brushes.json",JSON.stringify(data));
const code=k=>e=>e?.code===k;
const preset={id:"pen",name:"画笔 × 2",shape:"sample",group:"我的画笔",tip:"A",dualTip:"B",size:72.5,
  angle:-15,hard:63,roundness:87,scatter:2.75,pressureSize:true,flipX:false,mode:"multiply"};
const tip=(...a)=>({width:a.length,height:1,alpha:Uint8Array.from(a)});
const tips={A:tip(0,20,127,255),B:tip(255,0),unused:tip(50)};
const library={presets:[preset,{...preset,id:"pen2",dualTip:"square"}],tips,groups:["空组","我的画笔"]};
let count=0;
async function test(title,run){await run();count++;console.log("PASS",title)}

await test("画笔包保留组与标量设置，只写入实际使用的主笔尖和双重笔尖",async()=>{
  const blob=store.exportPack(library);
  assert.ok(blob instanceof Blob);
  const pack=JSON.parse(await blob.text());
  assert.equal((await store.importFile(blob)).presets.length,2);
  assert.deepEqual(Object.keys(pack.tips),["A","B"]);
  const a=await store.importFile(json(pack)),b=await store.importFile(json(pack));
  assert.equal(a.skipped,0);assert.deepEqual(a.groups,library.groups);
  const [p,p2]=a.presets;
  assert.deepEqual({...p,id:preset.id,tip:"A",dualTip:"B"},normalize(preset));
  assert.equal(p.tip,p2.tip);assert.equal(p2.dualTip,"square");
  assert.deepEqual(a.tips[p.tip],tips.A);assert.deepEqual(a.tips[p.dualTip],tips.B);
  assert.notEqual(p.id,p2.id);assert.notEqual(p.id,b.presets[0].id);assert.notEqual(p.tip,b.presets[0].tip);
  assert.notEqual(p.tip,p.dualTip);
});
await test("内置画笔独立导出，打包大于 base64 分片长度的共享笔尖",async()=>{
  const alpha=Uint8Array.from({length:257*240},(_,i)=>i%251);
  const builtins={grain:{width:257,height:240,alpha}};
  Object.defineProperty(builtins,"unused",{get(){throw Error("不应展开无关内置笔尖")}});
  const local=create({normalize,builtinTips:builtins});
  const blob=local.exportPack({presets:[
    {...preset,tip:"grain",dualTip:"round"},
    {...preset,id:"round",shape:"round",tip:undefined,dualTip:"grain"}
  ]});
  const out=await store.importFile(file("复用.pugua-brushes.json",blob));
  assert.deepEqual(out.tips[out.presets[0].tip],builtins.grain);
  assert.equal(out.presets[1].dualTip,out.presets[0].tip);
  assert.equal(out.presets[0].dualTip,"round");
});
await test("损坏记录、保留属性名、包格式与记录数量上限",async()=>{
  const obj=JSON.parse(await store.exportPack(library).text());
  obj.presets.unshift({...preset,tip:"__proto__"},{...preset,dualTip:"missing"},{...preset,tip:"bad"});
  obj.tips.bad={width:2,height:1,alpha:"!!=="};
  const out=await store.importFile(json(obj));
  assert.equal(out.skipped,3);assert.equal(out.presets.length,2);
  assert.deepEqual(Object.keys(out.tips).sort(),[out.presets[0].tip,out.presets[0].dualTip].sort());
  await assert.rejects(store.importFile(json({...obj,version:77})),code("pack"));
  await assert.rejects(store.importFile(json({...obj,presets:Array(513).fill(preset)})),code("limit"));
  await assert.rejects(store.importFile(file("x.json","{")),code("pack"));
  await assert.rejects(store.importFile(file("x.json","[".repeat(1000)+"]".repeat(1000))),code("pack"));
  assert.throws(()=>store.exportPack({...library,tips:{...tips,A:tip(0,0)}}),code("tip"));
  await assert.rejects(store.importFile(file("file.exe","")),code("format"));
  await assert.rejects(store.importFile({name:"file.abr",size:store.limits.maxAbrBytes+1}),code("bytes"));
  assert.throws(()=>store.exportPack({presets:[preset],tips:{A:tips.A}}),code("tip"));
  assert.throws(()=>store.exportPack({presets:[preset],tips,groups:Array(257).fill("a")}),code("limit"));
  assert.throws(()=>store.exportPack({presets:[preset],tips:{...tips,A:tip(...new Array(1025).fill(1))}}),code("tip"));
});
await test("透明图按 alpha，白底图按反相亮度，紧贴非空边界裁剪，原图不变",()=>{
  const white=[255,255,255,255],clear=[0,0,0,0],black=[0,0,0,255];
  const check=(list,expected)=>{
    const data=Uint8ClampedArray.from(list.flat()),before=data.slice();
    const canvas={width:4,height:2,getContext:()=>({getImageData:()=>({data})})};
    const out=store.fromCanvas(canvas,"小笔尖"),[p]=out.presets;
    assert.equal(p.name,"小笔尖");assert.equal(out.skipped,0);
    assert.deepEqual(out.tips[p.tip],tip(...expected));assert.deepEqual(data,before);
  };
  check([clear,white,[8,7,6,122],clear,clear,clear,clear,clear],[255,122]);
  check([white,white,white,white,white,black,[128,128,128,255],white],[255,127]);
  check([white,clear,clear,clear,clear,clear,clear,clear],[255]);
  for(const color of [white,clear])
    assert.throws(()=>store.fromCanvas({width:1,height:1,getContext:()=>({getImageData:()=>({data:color})})},""),code("blank"));
  assert.throws(()=>store.fromCanvas({width:16384,height:10000}),code("size"));
});
await test("大笔尖降采样至 1024，默认直径不超过 500",()=>{
  const data=Uint8ClampedArray.from({length:2048*4},(_,i)=>i%4===3?(i%8===7?64:128):0);
  const out=store.fromCanvas({width:2048,height:1,getContext:()=>({getImageData:()=>({data})})},"线");
  const p=out.presets[0],t=out.tips[p.tip];
  assert.equal(p.size,500);assert.equal(t.width,1024);assert.equal(t.height,1);
  assert.ok(t.alpha.every(a=>a===96));
});
await test("小型 ABR 文件实际解析，按文件名分组并保留顺序及跳过数",async()=>{
  const head=Buffer.from([0,1,0,2,0,7,0,0,0,0,0,2,0,0,0,37]),data=Buffer.alloc(37);
  data.writeUInt16BE(29,4);data.writeUInt32BE(1,23);data.writeUInt32BE(3,27);
  data.writeUInt16BE(8,31);data.set([255,128,0],34);
  const out=await store.importFile(file("画册.ABR",Buffer.concat([head,data])));
  assert.deepEqual(out.groups,["画册"]);assert.equal(out.skipped,1);
  const [p]=out.presets;assert.equal(p.spacing,29);assert.equal(p.group,"画册");
  assert.deepEqual(out.tips[p.tip],tip(255,128,0));
  await assert.rejects(store.importFile(file("bad.abr","abc")),code("abr"));
});

await test("PNG、JPEG、WebP 在解码前检查尺寸，解码结束释放资源",async()=>{
  // 只模拟平台解码器。文件头检查、画布提取和回收均走正式实现。
  let decoded=0,closed=0;
  const ctx={clearRect(){},drawImage(){},getImageData:()=>({data:[0,0,0,255,220,220,220,255]})};
  const images=bind(null,{createElement:()=>({getContext:()=>ctx})},async()=>{
    decoded++;return {width:2,height:1,close(){closed++}};
  })({normalize});
  const png=Buffer.alloc(33);png.set([137,80,78,71,13,10,26,10,0,0,0,13]);png.write("IHDR",12);
  png.writeUInt32BE(2,16);png.writeUInt32BE(1,20);
  const jpg=Buffer.from([255,216,255,224,0,4,0,0,255,194,0,11,8,0,1,0,2,1,1,17,0]);
  const webp=type=>{
    const buf=Buffer.alloc(30);buf.write("RIFF");buf.write("WEBP"+type,8);
    if(type==="VP8X")buf[24]=1;
    if(type==="VP8L")buf.set([47,1],20);
    if(type==="VP8 ")buf.set([157,1,42,2,0,1,0],23);
    return buf;
  };
  for(const [name,h] of [["p.png",png],["j.jpeg",jpg],["a.webp",webp("VP8X")],["b.webp",webp("VP8L")],["c.webp",webp("VP8 ")]]){
    const out=await images.importFile(file(name,h));
    assert.deepEqual(out.tips[out.presets[0].tip],tip(255,35));
  }
  png.writeUInt32BE(0x7fffffff,16);jpg.writeUInt16BE(65535,15);
  const huge=webp("VP8X");huge[26]=255;
  for(const [name,h] of [["p.png",png],["j.jpg",jpg],["w.webp",huge]])
    await assert.rejects(images.importFile(file(name,h)),code("size"));
  await assert.rejects(images.importFile(file("x.png",Buffer.alloc(256))),code("image"));
  assert.equal(decoded,5);assert.equal(closed,5);
});

// 模拟 IndexedDB 请求顺序、结构化复制、原子提交及事务中止，在内存中运行。
function fakeIDB(){
  let data=new Map(),created=false;
  const api={quota:false,writes:[],open(){
    const req={result:{close(){},createObjectStore(){},transaction(name,mode){
      const stage=new Map(data),ops=[];let aborted=false;
      const tx={abort(){aborted=true},objectStore:()=>({
        get(key){
          const r={};ops.push(()=>{r.result=structuredClone(stage.get(key));r.onsuccess?.()});return r;
        },
        put(value,key){
          assert.equal(mode,"readwrite");
          ops.push(()=>{
            if(api.quota&&key==="index"){
              api.quota=false;tx.error={name:"QuotaExceededError"};
              tx.onerror?.({target:tx});tx.abort();return;
            }
            stage.set(key,structuredClone(value));api.writes.push(key);
          });
        },
        delete(key){ops.push(()=>stage.delete(key))}
      })};
      queueMicrotask(()=>{
        for(const op of ops){if(aborted)break;op()}
        if(aborted)tx.onabort?.();
        else{if(mode==="readwrite")data=stage;tx.oncomplete?.()}
      });
      return tx;
    }}};
    queueMicrotask(()=>{if(!created)req.onupgradeneeded?.();created=true;req.onsuccess?.()});
    return req;
  },keys:()=>[...data.keys()]};
  return api;
}
await test("并发保存、延迟读取、元数据变更、删除和重新加载",async()=>{
  const db=fakeIDB(),factory=bind(db),s=factory({normalize});
  assert.deepEqual(await s.load(),{presets:[],tips:{},groups:[]});
  const state=structuredClone(library);
  const first=s.save(state);
  state.presets[0].name="最新";
  const next=s.save(state);
  state.presets[0].name="不应写入";
  await Promise.all([first,next]);
  assert.deepEqual(db.writes,["tip:A","tip:B","index"]);
  const out=await s.load();assert.equal(out.presets[0].name,"最新");
  assert.deepEqual(Object.keys(out.tips).sort(),["A","B"]);
  out.presets[0].hard=12;
  await s.save(out);assert.deepEqual(db.writes.slice(3),["index"]);
  out.tips.A=tip(22);out.presets.shift();
  const saving=s.save(out),read=s.load();
  await saving;assert.deepEqual((await read).tips.A,tip(22));
  assert.deepEqual(db.keys().sort(),["index","tip:A"]);
  const restored=await factory({normalize}).load();
  assert.equal(restored.presets[0].id,"pen2");assert.equal(restored.tips.B,undefined);
});
await test("配额不足回滚、失败后恢复、内置资源排除及其他窗口冲突",async()=>{
  const db=fakeIDB(),factory=bind(db),a=factory({normalize,builtinTips:{B:tips.B}}),b=factory({normalize,builtinTips:{B:tips.B}});
  await a.load();await b.load();await a.save(library);
  assert.deepEqual(db.keys().sort(),["index","tip:A"]);
  await assert.rejects(b.save(library),code("stale"));
  await assert.rejects(factory({normalize}).save(library),code("stale"));
  const old=await b.load();assert.equal(old.presets.length,2);
  db.quota=true;
  const clear={presets:[],groups:[],tips:{}};
  await assert.rejects(b.save(clear),code("quota"));
  assert.deepEqual(await b.load(),old);
  await b.save(clear);assert.deepEqual(await a.load(),clear);
  await assert.rejects(store.load(),code("unavailable"));
  await assert.rejects(store.save(clear),code("unavailable"));
});
console.log(count+" passed");
