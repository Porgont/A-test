import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {registry,route} from "./registry.mjs";
import {compareVersion,nextVersion,releaseFormat} from "./release-version.mjs";
import {updatesButton,updatesDialog,updatesScript,updatesStyle} from "./updates.mjs";

const read=file=>readFileSync(new URL("../"+file,import.meta.url),"utf8").replace(/\r\n?/g,"\n");
const recent=JSON.parse(read("src/updates.json"));
const archived=JSON.parse(read("src/updates-archive.json"));
const releases=[...recent,...archived];
const {version,updated}=JSON.parse(read("src/version.json"));
let liveRecent=[],liveArchived=[],liveVersion=null;
let pass=0,fail=0;
function check(name,test){
  try{test();pass++}catch(err){fail++;console.error(name,err.message.slice(0,280))}
}
// 直播公告没有早期开发 null 哨兵，复用同一套版本/日期/双语结构校验。
function validateLiveList(list,label){
  const versions=new Set();
  let previous;
  for(const entry of list){
    const {version:v,date,title,notes}=entry;
    assert.ok(title&&title.trim()&&Array.isArray(notes)&&notes.length&&notes.every(s=>s&&s.trim()),label+" 标题/正文不完整 "+v);
    assert.ok(Array.isArray(entry.en)&&entry.en.length===notes.length+1&&entry.en.every(s=>s&&s.trim()),label+" 缺少对应英文公告 "+v);
    assert.equal(new Date(date).toISOString().slice(0,10),date,label+" 日期格式错误 "+v);
    assert.ok(!versions.has(v),label+" 重复版本 "+v);
    versions.add(v);
    assert.match(v,releaseFormat,label+" 版本格式错误 "+v);
    if(previous){
      assert.ok(date<=previous.date,label+" 发布日期未倒序 "+v);
      assert.ok(compareVersion(previous.version,v)>0,label+" 版本未倒序 "+v);
    }
    previous=entry;
  }
  return versions;
}
check("修订版本能递增、比较和并入下次功能更新",()=>{
  assert.equal(nextVersion("3.18","patch"),"3.18.1");
  assert.equal(nextVersion("3.18.9","patch"),"3.18.10");
  assert.equal(nextVersion("3.18.10","minor"),"3.19");
  assert.equal(nextVersion("3.18.1","major"),"4.0");
  assert.ok(compareVersion("3.18","3.18.1")<0);
  assert.ok(compareVersion("3.18.9","3.18.10")<0);
  assert.ok(compareVersion("3.18.10","3.19")<0);
  assert.equal(nextVersion("3.18","set","3.18.2"),"3.18.2");
  for(const invalid of ["3","3.18.0","3.18.01","3.18.1-test","3.18.1.1","3.18.2147483648",undefined])
    assert.throws(()=>nextVersion("3.18","set",invalid));
});
check("公告保留全部历史版本，按版本和日期倒排",()=>{
  const versions=new Set();
  let previous;
  for(const entry of releases){
    const {version:v,date,title,notes}=entry;
    assert.ok(title.trim()&&notes.length&&notes.every(s=>s.trim()));
    assert.ok(Array.isArray(entry.en)&&entry.en.length===notes.length+1&&entry.en.every(s=>s.trim()),'缺少英文公告 '+v);
    assert.equal(new Date(date).toISOString().slice(0,10),date);
    assert.ok(!versions.has(v),"重复记录 "+v);
    versions.add(v);
    if(previous)assert.ok(date<=previous.date,"发布时间乱序 "+date);
    if(v===null){
      assert.equal(entry,releases.at(-1));continue;
    }
    assert.match(v,releaseFormat);
    if(previous)assert.ok(compareVersion(previous.version,v)>0,"版本乱序 "+v);
    previous=entry;
  }
  assert.ok(versions.has(null));
  // V3.2 起的纯直播版本已拆到 src/live/updates*.json；工具箱仅保留 V3.0/V3.1。
  for(const [major,last] of [[1,2],[2,23],[3,1]]){
    for(let minor=0;minor<=last;minor++)assert.ok(versions.has(major+"."+minor),"缺少 V"+major+"."+minor);
  }
});
check("页面只显示已发布公告，当前版本和日期一致",()=>{
  const start=recent.findIndex(r=>r.version===version);
  assert.ok(start>=0,"请在 src/updates.json 添加当前版本的公告");
  assert.equal(recent[start].date,updated.slice(0,10));
  const ids=Array.from(updatesDialog.matchAll(/data-release-id="([^"]+)"/g),m=>m[1]);
  assert.deepEqual(ids,recent.slice(start).map(r=>r.version||"early"));
  assert.equal(updatesDialog.split('aria-current="true"').length,2);
  assert.ok(updatesDialog.includes('data-release-id="'+version+'" aria-current="true"'));
  assert.doesNotMatch(updatesDialog,/<dialog[^>]+\sopen(?:\s|=|>)/);
});
check("工具箱置顶 V4.6，日期与 src/version.json 一致，且不含已拆出的纯直播版本",()=>{
  assert.equal(recent[0].version,version,"工具箱 recent 首位应为当前版本 "+version);
  assert.equal(recent[0].date,updated.slice(0,10),"V4.6 日期应与 version.updated 一致");
  const pureLive=new Set(["4.0","4.1"]);
  for(const entry of releases){
    assert.ok(!pureLive.has(entry.version),"V4.0/V4.1 已拆至直播公告，工具箱仍有 "+entry.version);
    const m=/^3\.(\d+)(?:\.\d+)?$/.exec(entry.version);
    if(m)assert.ok(Number(m[1])<2,"V3.2 起的直播版本应拆至直播公告，工具箱仍有 V"+entry.version);
  }
  // V4.2/V4.3 为联合版本，工具箱侧只保留 PS 内容。
  for(const v of ["4.2","4.3"]){
    const entry=releases.find(e=>e.version===v);
    assert.ok(entry,"联合版本 V"+v+" 应保留在工具箱历史");
    const text=[entry.title,...entry.notes].join("\n");
    assert.doesNotMatch(text,/直播工具|蒲瓜|弹幕|Pugua/i,"V"+v+" 工具箱条目仍含直播段落");
  }
});
check("直播公告文件可读取，当前版本与 src/live/version.json 一致",()=>{
  liveRecent=JSON.parse(read("src/live/updates.json"));
  liveArchived=JSON.parse(read("src/live/updates-archive.json"));
  liveVersion=JSON.parse(read("src/live/version.json"));
  assert.ok(Array.isArray(liveRecent)&&liveRecent.length,"直播 recent 为空");
  assert.ok(Array.isArray(liveArchived)&&liveArchived.length,"直播 archive 为空");
  assert.equal(liveVersion.version,"4.3","直播独立版本线当前应为 V4.3");
  assert.match(liveVersion.updated,/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/,"直播 updated 时间格式错误");
  assert.equal(liveRecent[0].version,"4.3","直播 recent 首位应为 V4.3");
  assert.equal(liveRecent[0].date,liveVersion.updated.slice(0,10),"直播 V4.3 日期应与 version.updated 一致");
});
check("直播公告合并历史版本/日期倒序、无重复、双语完整",()=>{
  const all=[...liveRecent,...liveArchived];
  validateLiveList(all,"直播公告");
  assert.deepEqual(liveRecent.map(e=>e.version),["4.3","4.2","4.1","4.0"],"直播 recent 应为 V4.3–V4.0");
  assert.equal(liveArchived[0].version,"3.40","直播归档首条应为 V3.40");
  assert.equal(liveArchived.at(-1).version,"3.2","直播归档末条应为 V3.2");
  for(const entry of liveArchived){
    const m=/^3\.(\d+)(?:\.\d+)?$/.exec(entry.version);
    assert.ok(m&&Number(m[1])>=2&&Number(m[1])<=40,"直播归档只应包含 V3.2–V3.40："+entry.version);
  }
  // 被拆出的关键版本都能在直播历史中找到，避免移动时丢失。
  const liveVersions=new Set(all.map(e=>e.version));
  for(const v of ["4.3","4.2","4.1","4.0","3.40","3.20","3.12","3.2"])
    assert.ok(liveVersions.has(v),"直播公告缺少 V"+v);
});
check("直播公告不含工具箱 PS/计算器条目（允许提及网页版冻结）",()=>{
  const banned=[
    /网页版\s*PS/,
    /web\s*photoshop/i,
    /photoshop/i,
    /计算器/,
    /线性代数|矩阵|方程组|数列|圆锥曲线|微积分|导数|积分|函数图像|概率分布/,
    /calculator|linear\s*algebra|\bmatrix\b|\bequation\b|\bsequence\b|conic|integral|derivative|probability/i
  ];
  for(const entry of [...liveRecent,...liveArchived]){
    const text=[entry.title,...entry.notes,...(entry.en||[])].join("\n");
    for(const re of banned)assert.doesNotMatch(text,re,"直播公告 V"+entry.version+" 含工具箱内容 "+re);
  }
});
for(const id of Object.keys(registry)){
  check(id+" 更新公告入口、记录和交互",()=>{
    const html=read(route(id));
    if(id==="live"){
      // 直播网页使用自己的 V4.3 公告线，不再内联工具箱弹窗。
      for(const block of [updatesButton,updatesScript,updatesStyle,'id="ca-updates"','data-release-id="4.3"']){
        assert.equal(html.split(block).length,2,"遗漏或重复 "+block.slice(0,50));
      }
      assert.ok(!html.includes('data-release-id="'+version+'"'),"直播公告混入工具箱当前版本");
      return;
    }
    for(const block of [updatesButton,updatesDialog,updatesScript,updatesStyle,'id="ca-updates"']){
      assert.equal(html.split(block).length,2,"遗漏或重复 "+block.slice(0,50));
    }
    if(id==="index"){
      assert.match(html,/<footer class="foot box-foot">\s*<span class="ver">/,"首页左侧应留空");
    }
  });
}
console.log(pass+" passed, "+fail+" failed");
if(fail)process.exitCode=1;
