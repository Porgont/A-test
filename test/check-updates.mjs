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
let pass=0,fail=0;
function check(name,test){
  try{test();pass++}catch(err){fail++;console.error(name,err.message.slice(0,280))}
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
  for(const [major,last] of [[1,2],[2,23],[3,11]]){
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
for(const id of Object.keys(registry)){
  check(id+" 更新公告入口、记录和交互",()=>{
    const html=read(route(id));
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
