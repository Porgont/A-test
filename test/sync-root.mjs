// 中文单页副本与现有 iOS 外壳使用同一套离线资源。iOS 保留 index.html 等原路径。
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");        // 线代计算器/
const ios = process.argv.includes("--ios");
const out = ios ? join(root, "ios", "Resources") : join(root, "..");
if (ios) mkdirSync(out,{recursive:true});
// 内联本地字体、脚本和引擎，不依赖路径、网络或服务器。
const font = readFileSync(join(root, "assets", "pugua-sans.woff2")).toString("base64");

import {registry,route,chinese} from "./registry.mjs";
import {lazyAssets} from "./build-tools.mjs";
const pages=Object.keys(registry);
const encode=f=>readFileSync(join(root,f)).toString("base64");
function offline(id){
  let html=readFileSync(join(root,route(id)),"utf8");
  if(!ios)for(const key of pages){
    html=html.replaceAll('href="'+route(key)+'"','href="'+chinese(key)+'"')
      .replaceAll('href="'+route(key)+'#','href="'+chinese(key)+'#')
      .replaceAll('href: "'+route(key)+'"','href: "'+chinese(key)+'"');
  }
  html=html.replaceAll('url("assets/pugua-sans.woff2")','url("data:font/woff2;base64,'+font+'")');
  html=html.replace(/<script src="(assets\/vendor\/[\w/.-]+)"><\/script>/g,
    (_,file)=>'<script src="data:text/javascript;base64,'+encode(file)+'"></script>');
  html=html.replace(/href="(assets\/vendor\/[\w/.-]+\.txt)"/g,(_,file)=>
    'download="'+file.split("/").pop()+'" href="data:text/plain;charset=utf-8;base64,'+encode(file)+'"');
  if(lazyAssets[id]){
    if(!html.includes("<!-- OFFLINE_INSERT -->"))throw Error("缺少离线资源插槽 "+id);
    const assets=Object.fromEntries(lazyAssets[id].map(f=>["assets/vendor/"+f,encode("assets/vendor/"+f)]));
    html=html.replace("<!-- OFFLINE_INSERT -->",()=>'<script id="offline-data" type="application/json">'+JSON.stringify(assets)+'</script>');
  }
  return html;
}
for(const page of pages){
  const text=offline(page),filename=ios?route(page):chinese(page);
  writeFileSync(join(out,filename),text,"utf8");
  console.log("wrote "+filename+"  "+Math.round(Buffer.byteLength(text)/1024)+" KB");
}
console.log(pages.length+" 份已同步 → "+out);
