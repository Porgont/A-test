// 两份仓库文档是正文的唯一来源。仅支持标题、段落、分组和 HTTPS 链接。
import {readFileSync,writeFileSync} from "node:fs";

const file=path=>new URL("../"+path,import.meta.url);
const read=path=>readFileSync(file(path),"utf8").replace(/\r\n?/g,"\n").trimEnd();
export const legalStyle=read("src/legal.css"),legalScript=read("src/legal.js");
const repository="https://github.com/Porgont/A-test";
const originals=[
  "licenses/ffmpeg-wasm.txt","licenses/mp4box.txt","lamejs/LICENSE.txt",
  "pdfjs/LICENSE.txt","docx/LICENSE.txt","marked/LICENSE.txt","licenses/Turndown.txt",
  "7z-wasm/License.txt","7z-wasm/unRarLicense.txt","licenses/qrcode-generator.txt",
  "licenses/NotoSansSC-OFL.txt","licenses/UnboundedSans-OFL.txt","licenses/HarmonyOS-Sans-LICENSE.txt",
  "licenses/SmileySans-OFL.txt","licenses/SourceHanSans-OFL.txt","licenses/SourceHanSerif-OFL.txt","licenses/Inter-OFL.txt",
  "licenses/LibRaw-Wasm.txt","licenses/Lensfun-CC-BY-SA-3.0.txt",
  "licenses/GPL-2.0.txt","licenses/LGPL-2.1.txt",
  "licenses/GPL-3.0.txt","licenses/LGPL-3.0.txt"
];
const bundleName="THIRD_PARTY_LICENSES.txt";
const textURL=text=>"data:text/plain;charset=utf-8;base64,"+Buffer.from("\uFEFF"+text).toString("base64");

export function licenseTexts(){
  const head="Conium Acid 的工具箱 · 第三方许可原文汇编\n\n"+read("THIRD_PARTY_NOTICES.md");
  return [head,...originals.map(path=>{
    const name="assets/vendor/"+path;
    return "==== "+name+" ====\n\n"+read(name).replace(/[ \t]+$/gm,"");
  })].join("\n\n")+"\n";
}
export function buildLicenseTexts(){
  writeFileSync(file(bundleName),licenseTexts(),"utf8");
}
export function offlineLicenseLink(html){
  const ref='href="'+bundleName+'"';
  if(html.split(ref).length!==2)throw Error("第三方许可原文链接缺失或重复");
  return html.replace(ref,()=>`href="${textURL(licenseTexts())}"`);
}
const esc=s=>s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
const external=(url,label)=>`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)}<span aria-hidden="true">↗</span></a>`;
const inline=line=>line.split(/(\[[^\]\n]+\]\(https:\/\/[^\s)]+\)|https:\/\/github\.com\/Porgont\/A-test)/).map(part=>{
  if(part===repository)return external(repository,part);
  const link=/^\[([^\]]+)\]\((https:\/\/[^\s)]+)\)$/.exec(part);
  return link?external(link[2],link[1]):esc(part);
}).join("");
const prose=blocks=>blocks.map(para=>`<p>${inline(para)}</p>`).join("\n");

function documentParts(path){
  const text=read(path),[heading,status,intro,...blocks]=text.split(/\n\n+/);
  if(!heading.startsWith("# ")||!status||!blocks.length)throw Error("许可文档格式错误 "+path);
  const title=heading.slice(2);
  const lead=`<div class="ca-intro"><div class="ca-tag">${esc(status)}</div><h2>${esc(title)}</h2><p>${inline(intro)}</p></div>`;
  const sections=[];
  for(const block of blocks){
    if(block.startsWith("## "))sections.push({name:block.slice(3),items:[]});
    else sections.at(-1).items.push(block);
  }
  return {text,lead,sections};
}
const terms=documentParts("LICENSE"),notices=documentParts("THIRD_PARTY_NOTICES.md");
const rights=terms.sections.at(-1).items.at(-1);
if(!rights.startsWith("© "))throw Error("许可协议缺少版权行");
const termsBody=terms.lead+terms.sections.map(({name,items})=>{
  const [,order,title]=/^(\d+)  (.+)$/.exec(name);
  return `<section class="ca-clause"><h3><span>${esc(order)}</span>${esc(title)}</h3>${prose(items)}</section>`;
}).join("\n");
const noticesBody=notices.lead+notices.sections.map(({name,items})=>{
  const entries=[];
  for(const item of items){
    if(item.startsWith("### ")){
      const [title,type]=item.slice(4).split(" | ");
      if(!type)throw Error("组件缺少许可信息 "+title);
      entries.push({title,type,body:[]});
    } else entries.at(-1).body.push(item);
  }
  const rows=entries.map(({title,type,body})=>`<details class="ca-package"><summary><strong>${esc(title)}</strong><span>${esc(type)}</span></summary><div>${prose(body)}</div></details>`);
  return `<section class="ca-group"><h3>${esc(name)}</h3>${rows.join("\n")}</section>`;
}).join("\n");
const download='<svg aria-hidden="true" viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2v10m-4-4 4 4 4-4M3 12v4a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-4"/></svg>';
const labels=["使用许可","第三方开源声明"];

export function legalMarkup({live=false,offline=false}={}){
  const href=offline?textURL(licenseTexts()):(live?"../":"")+bundleName;
  const panels=[termsBody,noticesBody].map((body,i)=>`<div role="tabpanel" aria-labelledby="ca-tab-${i}" id="ca-panel-${i}"${i?" hidden":""}>
  <div class="ca-reading" tabindex="0" role="region" aria-label="${labels[i]}正文">${body}</div>
  <div class="ca-actions">
    <a class="ca-download" download="${i?bundleName:"Conium-Acid-LICENSE-V1.0.txt"}" href="${i?href:textURL(terms.text+"\n")}">${download}${i?"下载许可原文汇编":"下载使用许可"}</a>
    ${i?external(repository,"GitHub"):external(repository+"/issues","授权咨询")}
  </div>
</div>`);
  return `<div class="ca-legal">
  <div class="ca-links"><span>${esc(rights)}</span><div role="group" aria-label="许可与项目">
    ${labels.map((label,i)=>`<button type="button" data-ca-open="${i}" aria-haspopup="dialog" aria-controls="ca-legal-dialog">${label}</button>`).join("")}
    ${external(repository,"GitHub")}
  </div></div>
  <dialog id="ca-legal-dialog" aria-label="许可与声明">
    <div class="ca-bar">
      <div role="tablist" aria-label="文档">
        ${labels.map((label,i)=>`<button type="button" id="ca-tab-${i}" role="tab" aria-selected="${i===0}" aria-controls="ca-panel-${i}" tabindex="${i?-1:0}">${label}</button>`).join("")}
      </div>
      <button class="ca-close" type="button" aria-label="关闭许可与声明"><svg aria-hidden="true" viewBox="0 0 20 20" width="20" height="20" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m5 5 10 10M15 5 5 15"/></svg></button>
    </div>
    ${panels.join("\n")}
  </dialog>
</div>`;
}
