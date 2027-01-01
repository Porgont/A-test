// 工具箱路由、本地依赖、功能入口和文本转换回归。
import { existsSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
let passed=0,failed=0;
function test(name,fn){
  try{fn();passed++;}
  catch(error){failed++;console.error("FAIL",name,error.message);}
}
const approx=(a,b,eps=1e-8)=>assert(Math.abs(a-b)<=eps*Math.max(1,Math.abs(b)),a+" ≠ "+b);
function closeArray(actual,expected){
  assert.equal(actual.length,expected.length);
  actual.forEach((x,i)=>approx(x,expected[i]));
}
function finish(){
  console.log(passed+" passed, "+failed+" failed");
  process.exitCode=failed?1:0;
}
import {registry,route,brand,math,top,utilities,chinese,direct,standalone} from "./registry.mjs";
import {libraries,lazyAssets} from "./build-tools.mjs";
import {statSync} from "node:fs";
const html=Object.fromEntries(Object.keys(registry).map(key=>[key,read(route(key))]));
const tiles={
  index:[...top.slice(1),"ps","veillink",...standalone,"ysm"],calculator:math.slice(2)
};
test("首页主卡和底排默认顺序",()=>{
  const ids=[...html.index.matchAll(/class="pick portal-item tile-([a-z]+)"/g)].map(m=>m[1]);
  assert.deepEqual(ids,["calculator","live","veillink","ysm","ps","image","video","qrcode","convert","uuid","pack","manifest"]);
  assert.equal(html.index.split('<div class="more-tools">')[0].split('class="pick portal-item').length-1,7);
});
test("VeilLink 两端直链、校验文件与 GitHub 发布包一致",()=>{
  const dir="veillink/downloads/v0.2.1/", releases="https://github.com/Porgont/VeilLink/releases/";
  const body=html.veillink.split("<main")[1].split("</main>")[0];
  assert(body.includes('href="'+releases+'tag/v0.2.1"'));
  assert(body.includes('href="'+dir+'SHA256SUMS.txt"'));
  assert(body.includes('class="veil-qr"><svg'));
  assert.equal(body.split('href="veillink/web/"').length-1,2);
  const ios=body.split('id="ios"')[1].split("</section>")[0];
  assert(ios.includes("iOS / iPadOS 发送端") && ios.includes("Safari"));
  assert(ios.includes('href="veillink/web/"') && ios.includes("打开网页发送端"));
  assert(ios.includes('class="veil-qr"><svg') && !ios.includes("download="));
  assert(!body.includes("__IOS_QR__"));
  assert(!body.includes("#receive") && !body.includes("VB-CABLE"));
  for(const text of ["手机网页发送，Windows 客户端接收","系统相机和系统麦克风可以同时使用","网页接收","生成配对邀请","开始发送","开启系统相机","开启输出"])
    assert(body.includes(text));
  const web=read("veillink/web/index.html");
  assert(web.includes('id="incoming"') && web.includes('id="useAudio"') && web.includes('id="outputs"'));
  assert(!/id="(receiver|create|listenBtn|role)"/.test(web));
  assert(web.includes("系统相机和系统麦克风可以同时使用"));
  for(const file of ["app.css","sender.css","sender.js","capture.js","session.js","pair.js","peer.js","pairing-ui.js","qr.js","vendor/jsQR.js","vendor/qrcode.js"])
    assert(read("veillink/web/"+file).length>100);
  for(const file of ["app.js","desktop.js","pcm.js","receiver.js","receiver.css","input.js"])
    assert(!existsSync(new URL("../veillink/web/"+file,import.meta.url)));
  const list=read(dir+"SHA256SUMS.txt");
  for(const [file,sha] of [
    ["VeilLink-0.2.1-Windows-x64.zip","313272069ba14f06abb2addb9263282558c8cdb2fbe99c3830c60cd710cc50ae"],
    ["VeilLink-0.1.0-Android.apk","bce176277fc0a207bfd5286613713d39c37290114e0e21f320e98c233d37a549"]
  ]){
    assert(body.includes('href="'+dir+file+'" download="'+file+'"'));
    assert(body.includes('href="'+releases+'download/v0.2.1/'+file+'"'));
    assert(list.includes(sha+"  "+file));
    assert.equal(createHash("sha256").update(readFileSync(new URL("../"+dir+file,import.meta.url))).digest("hex"),sha);
  }
});
test("YSM 首页与全部工具共用三色立方体",()=>{
  const links=[...html.index.matchAll(/<a\b[^>]*href="https:\/\/asu\.pugua\.net\/Asu\/YSM-Tools\/"[^>]*>([\s\S]*?)<\/a>/g)];
  assert.equal(links.length,2);
  for(const [,contents] of links)for(const tone of ['#65b3ff','#2886ea','#1260c8'])assert(contents.includes('fill="'+tone+'"'));
});
for(const key of Object.keys(tiles)){
  test(key+" 工具入口",()=>{
    const cards=[...html[key].matchAll(/<a class="pick[^"]*" href="([^"]+)"/g)].map(m=>m[1]);
    assert.deepEqual(cards.sort(),tiles[key].map(route).sort());
    assert(html[key].includes(brand));
  });
}
test("独立离线路径不重复",()=>assert.equal(new Set(Object.keys(registry).map(chinese)).size,Object.keys(registry).length));
for(const [key,page] of Object.entries(html)){
  const head=page.split('<!-- SITE_HEAD -->')[1]?.split('<!-- /SITE_HEAD -->')[0]||'';
  test(key+" 页面链接",()=>{
    for(const m of page.matchAll(/href(?:=|: )"([a-z-]+\.html)"/g))assert(Object.keys(html).some(k=>route(k)===m[1]),m[1]);
  });
  if(standalone.includes(key)){
    test(key+" 独立编辑器与工具箱返回入口",()=>{
      assert(page.includes('data-edition="browser"'));assert(page.includes('data-home="../index.html"'));
      assert(page.includes(brand));assert(page.includes('class="toolbox-back"'));
      assert(!head);
    });
    continue;
  }
  const primary=head.split('id="nav"')[1].split("</nav>")[0],mathPage=(math.includes(key)&&key!=="index")||key==="calculus";
  test(key+" 主栏保持 9 项顺序",()=>{
    const links=primary.replace(/<span class="tag">当前<\/span>/g,"");
    const labels=Array.from(links.matchAll(/<(?:span|a)\b[^>]*>([^<]+)<\//g),m=>m[1]);
    assert.deepEqual(labels,top.map(id=>registry[id][0]));
    assert.equal(head.includes('id="mathNav"'),mathPage);
  });
  test(key+" 展开菜单完整",()=>{
    const directory=head.split('id="toolDirectory"')[1].split('id="noToolMatch"')[0];
    for(const id of math.slice(2).concat(utilities,standalone,"ysm"))assert(directory.includes('href="'+route(id)+'"'));
    for(const [page,details] of Object.entries(direct))for(const [target] of details){
      assert(directory.includes('href="'+route(page)+'#'+target+'"'));
      if(page==="live"){assert(html.live.includes("'"+target+"'"));continue}
      const attr=({space:"value",plane:"value",algebra:"data-op",sequence:"data-mode"})[page]||"id";
      const source=html[page].split("<!-- /SITE_HEAD -->")[1];
      if(page==="plane"&&["curves","circle","ellipse","parabola","hyperbola"].includes(target)){
        assert(source.includes(target==="curves"?'key==="curves"':'data-curve="'+target+'"'));
        continue;
      }
      assert(source.includes(page==="equation"?'["'+target+'",':attr+'="'+target+'"'),page+" #"+target);
    }
  });
  test(key+" 导航完整",()=>{
    for(const k of (key==="index"||utilities.includes(key)?top:math)){
      if(k===key)continue;
      const r=route(k);
      assert(head.includes('href="'+r+'"')||page.includes('href: "'+r+'"'),key+" 缺少 "+r);
    }
  });
}
for(const id of utilities){
  const page=html[id];
  test(id+" 不依赖原站与第三方脚本",()=>{
    assert(!/<script[^>]*\bsrc="(?:https?:|\/\/)/i.test(page));assert(!/innovaage-site|投稿|InnovaAge/i.test(page));
    for(const file of libraries[id]||[])assert(page.includes('src="assets/vendor/'+file+'"'));
  });
  test(id+" 页面脚本语法",()=>new Function(page.slice(page.indexOf("<script>")+8,page.indexOf("</script>",page.indexOf("<script>")))));
  test(id+" 表单标识唯一",()=>{
    const ids=[...page.split("<main")[1].split("</main>")[0].matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
    assert(ids.length>3);assert.equal(new Set(ids).size,ids.length);
  });
  for(const file of (libraries[id]||[]).concat(lazyAssets[id]||[])){
    test(id+" 本地组件 "+file,()=>{
      const f=new URL("../assets/vendor/"+file,import.meta.url);
      assert(statSync(f).size>1000);
      if(file.endsWith(".wasm"))assert.equal(readFileSync(f).subarray(0,4).toString("hex"),"0061736d");
      if(/\.(wasm|mjs)$|^ffmpeg\//.test(file)){
        const wrapper=new URL("../assets/offline/"+file.split("/").pop()+".js",import.meta.url);
        assert(statSync(wrapper).size>statSync(f).size);
      }
    });
  }
}
const controls={
  veillink:"web downloads windows android quickstart",
  image:"file-input run-btn max-w max-h whitebg-input whitebg-run download-all",
  ps:"ps-app ps-display ps-tools ps-layer-list ps-blend-mode ps-export-btn ps-new-btn",
  video:"v-file-input v-mode-quick v-run-btn v-mode-pro p-file-input p-run p-cancel p-save p-log",
  convert:"audio pdf data b64 md imgconv sub radix",pack:"pack downloads history rules faq pack-file pack-build",
  uuid:"uuid-run uuid-count uuid-out uuid-copy uuid-clear",
  qrcode:"qr-text qr-level qr-size qr-download qr-copy qr-canvas",
  manifest:"mf-type mf-download mf-copy mf-out mf-reroll"
};
for(const [id,fields] of Object.entries(controls))test(id+" 关键功能",()=>{
  for(const key of fields.split(" "))assert(html[id].includes('id="'+key+'"'),key);
});
for(const [id,n] of [["convert",8],["pack",5]])test(id+" 分栏导航",()=>{
  const menu=html[id].split('<nav class="module-menu"')[1].split("</nav>")[0];
  const tabs=[...menu.matchAll(/href="#(\w+)"/g)].map(m=>m[1]);
  assert.equal(tabs.length,n);for(const t of tabs)assert(html[id].includes('id="'+t+'"'));
});
const C=new Function("document","window",read("src/utility/convert-tool.js")+"\nreturn window.IA_CONVERT;")({readyState:"loading",addEventListener(){}},{});
test("中文 Base64 往返",()=>{const s="向量 u × v 🚲";assert.equal(C.b64Decode(C.b64Encode(s)),s);});
test("拒绝无效 UTF-8",()=>assert.throws(()=>C.b64Decode("/w==")));
test("CSV 引号、换行和逗号",()=>{
  const s=[{a:"hi,world",b:'say "hello"'},{a:"你好",b:"1\n2"}];
  assert.deepEqual(JSON.parse(C.csvToJson(C.jsonToCsv(JSON.stringify(s)))),s);
});
test("CSV 特殊列名",()=>assert.equal(JSON.parse(C.csvToJson("__proto__,name\na,b"))[0].__proto__,"a"));
test("CSV 异常格式",()=>{
  for(const s of ['a,b\na,"b','a,a\nc,d','a,b\nc,d,e'])assert.throws(()=>C.csvToJson(s));
});
test("字幕保留原文",()=>{
  const s='1\n00:00:03,100 --> 00:00:04,540\nHello, 3.14. 10:00,00\n\n2\n00:00:04,600 --> 00:00:06,000\nhttps://a.b/c';
  const v=C.srtToVtt(s);
  assert(v.includes("03.100 -->"));assert.equal(C.vttToSrt(v).trim(),s);
});
test("VTT 样式与注释",()=>assert.equal(C.vttToSrt('WEBVTT\n\nNOTE 示例\n\n00:05.2 --> 00:06.5 align:start\n123').trim(),'1\n00:00:05,200 --> 00:00:06,500\n123'));
test("进制转换",()=>{assert.equal(C.radixValid("0xFE",16),254);assert.equal(C.radixValid("110",2),6);});
test("拒绝伪二进制或越界输入",()=>{for(const s of ["102","1x"])assert.throws(()=>C.radixValid(s,2));assert.throws(()=>C.radixValid("9007199254740992",10));});
test("选择 MP3 支持的采样率",()=>assert.equal(C.nearestMp3Rate(44000),44100));
test("高清视频预设及自动码率",()=>{
  const code=read("src/utility/video-tool.js");
  const presets=new Function(code.slice(code.indexOf("var PRESETS = {"),code.indexOf("};",code.indexOf("var PRESETS = {"))+2)+"\nreturn PRESETS;")();
  const rate=new Function("resolveTarget",code.match(/function autoMbps\(\)[\s\S]*?\n  }/)[0]+"\nreturn autoMbps();");
  for(const [key,w,h,mbps] of [["p2160",3840,2160,24],["p1440",2560,1440,12],["p1080",1920,1080,4],["p720",1280,720,2.5]]){
    assert(html.video.includes('data-preset="'+key+'"'));assert.equal(presets[key].w,w);assert.equal(presets[key].h,h);
    assert.equal(rate(()=>presets[key]),mbps);
  }
});
finish();
