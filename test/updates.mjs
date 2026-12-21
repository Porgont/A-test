// 构建时内联更新公告，所有工具及离线版共用一份记录。发版时在 updates.json 头部补上新版本。
import {readFileSync} from "node:fs";
import {releaseDialog,updatesButton} from "../src/live/lib/news.mjs";

const read=file=>readFileSync(new URL("../src/"+file,import.meta.url),"utf8").replace(/\r\n?/g,"\n").trimEnd();
const {version}=JSON.parse(read("version.json"));
// Keep source files readable while saving space across the offline pages.
const cssVars={text:'t',sub:'s',blue:'b',paper:'p',inset:'i',tint:'k'};
const shrink=s=>s.replace(/ca-news-(head|heading|count|close|scroll|empty|title|query|enter|veil)\b/g,(_,k)=>"c"+k[0]+k.at(-1)).replace(/\bca-(find|filters)\b/g,(_,k)=>"c"+k[0]+k.at(-1)).replace(/\bdata-series\b/g,"data-s").replace(/\.dataset\.series\b/g,".dataset.s");
const css=s=>shrink(s.replace(/\/\*[\s\S]*?\*\//g,"").replace(/\s*\n\s*/g,"").replace(/\s*([{};,>~])\s*/g,"$1").replace(/:\s+/g,":").replace(/;}/g,"}").replace(/@media \(/g,"@media(").replace(/:where\(/g,":where(").replace(/#ffffff/gi,"#fff").replace(/#000000/gi,"#000").replace(/\b0px\b/g,"0").replace(/--news-(text|sub|blue|paper|inset|tint)\b/g,(_,k)=>"--n"+cssVars[k]));
const js=s=>shrink(s.replace(/^\/\/.*\n/gm,"").replace(/^ +/gm,"").replace(/([;{},])\n+/g,"$1").replace(/(\|\|)\n+/g,"$1").replace(/\n+(?=[})])/g,""));
const inline=file=>file.endsWith(".css")?css(read(file)):js(read(file));
export const updatesStyle=inline("updates.css"),updatesScript=inline("updates.js");
export {updatesButton};
export const updatesDialog=shrink(releaseDialog(JSON.parse(read("updates.json")),version));
