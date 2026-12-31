// 中文单页副本与现有 iOS 外壳使用同一套离线资源。iOS 保留 index.html 等原路径。
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");        // 线代计算器/
const ios = process.argv.includes("--ios");
const out = ios ? join(root, "ios", "Resources") : join(root, "..");
if (ios) mkdirSync(out,{recursive:true});
// 内联本地字体、脚本和引擎，不依赖路径、网络或服务器。
const font = readFileSync(join(root, "assets", "pugua-sans.woff2")).toString("base64");

import {offlineLicenseLink} from "./legal.mjs";
import {browserPage} from "./build-live.mjs";
import {registry,route,chinese} from "./registry.mjs";
import {lazyAssets} from "./build-tools.mjs";
const pages=Object.keys(registry);
const encode=f=>readFileSync(join(root,f)).toString("base64");
const liveLogo=encode("live/art/pugua.png");
const outputName=key=>ios?(key==="live"?"live.html":route(key)):chinese(key);
function offline(id){
  if(id==="live")return browserPage({offline:true,home:outputName("index")});
  let html=readFileSync(join(root,route(id)),"utf8");
  // 单页副本不附带安装包，下载链接仍指向官网的同版文件。
  if(id==="veillink"){
    const host=readFileSync(join(root,"CNAME"),"utf8").trim();
    html=html.replaceAll('href="veillink/downloads/','href="https://'+host+'/veillink/downloads/');
  }
  for(const key of pages){
    if(ios&&key!=='live')continue;
    html=html.replaceAll('href="'+route(key)+'"','href="'+outputName(key)+'"')
      .replaceAll('href="'+route(key)+'#','href="'+outputName(key)+'#')
      .replaceAll('href: "'+route(key)+'"','href: "'+outputName(key)+'"');
  }
  html=html.replaceAll('src="live/art/pugua.png"','src="data:image/png;base64,'+liveLogo+'"');
  html=html.replaceAll('url("assets/pugua-sans.woff2")','url("data:font/woff2;base64,'+font+'")');
  // PS 免费字体改为按需下载并缓存，离线单页不再内联 assets/ps-fonts 字体文件
  html=html.replace(/<script src="(assets\/vendor\/[\w/.-]+)"><\/script>/g,
    (_,file)=>'<script src="data:text/javascript;base64,'+encode(file)+'"></script>');
  html=html.replace(/href="(assets\/vendor\/[\w/.-]+\.txt)"/g,(_,file)=>
    'download="'+file.split("/").pop()+'" href="data:text/plain;charset=utf-8;base64,'+encode(file)+'"');
  if(lazyAssets[id]){
    if(!html.includes("<!-- OFFLINE_INSERT -->"))throw Error("缺少离线资源插槽 "+id);
    const assets=Object.fromEntries(lazyAssets[id].map(f=>["assets/vendor/"+f,encode("assets/vendor/"+f)]));
    html=html.replace("<!-- OFFLINE_INSERT -->",()=>'<script id="offline-data" type="application/json">'+JSON.stringify(assets)+'</script>');
  }
  return offlineLicenseLink(html);
}
// A Studio-only build keeps other desktop copies untouched. The iOS shell
// opens index.html, so include the portal that links to the editor as well.
const selected=process.argv.includes("--live")?["index","live"]:
  process.argv.includes("--veillink")?["index","veillink"]:
  process.argv.includes("--ps")?(ios?["index","ps"]:["ps"]):pages;
for(const page of selected){
  const text=offline(page),filename=outputName(page);
  writeFileSync(join(out,filename),text,"utf8");
  console.log("wrote "+filename+"  "+Math.round(Buffer.byteLength(text)/1024)+" KB");
}
console.log(selected.length+" 份已同步 → "+out);
