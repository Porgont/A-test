// 原文、下载内容与可见页脚应一致。许可弹窗不进入直播输出。
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {registry,route} from "./registry.mjs";
import {legalMarkup,legalStyle,legalScript,licenseTexts,offlineLicenseLink} from "./legal.mjs";

const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8").replace(/\r\n?/g,"\n");
const license=read("LICENSE").trimEnd(),bundle=read("THIRD_PARTY_LICENSES.txt");
let pass=0,fail=0;
function check(name,fn){
  try{fn();pass++}catch(err){fail++;console.error(name,err.message.slice(0,260))}
}
for(const id of Object.keys(registry)){
  check(id+" 许可入口、弹窗、页脚与原文链接",()=>{
    const html=read(route(id)),live=id==="live";
    for(const block of [legalMarkup({live}),legalStyle,legalScript,'id="ca-legal-dialog"']){
      assert.equal(html.split(block).length,2,"遗漏或重复 "+block.slice(0,45));
    }
    assert.ok(!html.includes("Commanded by Conium Acid"),"不应再展示页脚署名");
    assert.ok(html.indexOf('class="ca-legal"')>html.indexOf("</footer>"));
    assert.ok(html.includes('href="'+(live?"../":"")+'THIRD_PARTY_LICENSES.txt"'));
  });
}
check("正式使用许可和第三方声明",()=>{
  const content=legalMarkup();
  assert.match(content,/V1\.0 · 2026 年 12 月 18 日生效/);
  assert.doesNotMatch(content+bundle+license,/审核稿|尚未生效|仅供审阅|拟议条款|材料待补齐|draft\.txt/);
  assert.doesNotMatch(content,/<dialog[^>]+\sopen(?:\s|=|>)/);
  assert.doesNotMatch(legalScript,/\.click\(|setTimeout\(/);
  assert.match(legalScript,/button\.addEventListener\("click",/);
  assert.equal(content.split('class="ca-package"').length-1,22);
  assert.match(content,/LibRaw-Wasm/);
  assert.match(content,/Lensfun/);
  assert.equal(content.split('class="ca-clause"').length-1,6);
  for(const link of content.matchAll(/<a [^>]*href="https:[^>]+>/g))assert.match(link[0],/target="_blank" rel="noopener noreferrer"/);
});
check("离线下载对应仓库文件",()=>{
  const offline=offlineLicenseLink(legalMarkup());
  const local=Array.from(offline.matchAll(/href="data:text\/plain;charset=utf-8;base64,([^"]+)"/g),
    m=>Buffer.from(m[1],"base64").toString("utf8").replace(/^\uFEFF/,"").trimEnd());
  assert.equal(local.length,2);
  assert.ok(local[0]===license&&local[1]===bundle.trimEnd());
  assert.ok(legalMarkup({offline:true,live:true})===offline);
});
check("汇编与随附组件的原始声明一致",()=>{
  assert.ok(bundle===licenseTexts());
  assert.ok(bundle.includes(read("THIRD_PARTY_NOTICES.md").trimEnd()));
  for(const name of ["licenses/LibRaw-Wasm.txt","licenses/Lensfun-CC-BY-SA-3.0.txt","7z-wasm/License.txt","7z-wasm/unRarLicense.txt","docx/LICENSE.txt","pdfjs/LICENSE.txt","marked/LICENSE.txt",
    "lamejs/LICENSE.txt","licenses/GPL-2.0.txt","licenses/NotoSansSC-OFL.txt"]){
    assert.ok(bundle.includes(read("assets/vendor/"+name).replace(/[ \t]+$/gm,"").trimEnd()),name);
  }
});
check("直播输出与原有本地控制台保持独立",()=>{
  for(const page of ["overlay.html","index.html"])assert.doesNotMatch(read("src/live/public/"+page),/ca-legal|本地审核稿/);
});
console.log(`${pass} passed, ${fail} failed`);
process.exitCode=fail?1:0;
