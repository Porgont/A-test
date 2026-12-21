// 构建时内联更新公告，所有工具及离线版共用一份记录。发版时在 updates.json 头部补上新版本。
import {readFileSync} from "node:fs";
import {releaseDialog,updatesButton} from "../src/live/lib/news.mjs";

const read=file=>readFileSync(new URL("../src/"+file,import.meta.url),"utf8").replace(/\r\n?/g,"\n").trimEnd();
const {version}=JSON.parse(read("version.json"));
// Keep source files readable while saving space across the offline pages.
const css=s=>s.replace(/\/\*[\s\S]*?\*\//g,"").replace(/\s*\n\s*/g,"").replace(/\s*([{};,])\s*/g,"$1").replace(/:\s+/g,":").replace(/;}/g,"}");
const js=s=>s.replace(/^\/\/.*\n/gm,"").replace(/^ +/gm,"").replace(/\n+(?=[})])/g,"");
const inline=file=>file.endsWith(".css")?css(read(file)):js(read(file));
export const updatesStyle=inline("updates.css"),updatesScript=inline("updates.js");
export {updatesButton};
export const updatesDialog=releaseDialog(JSON.parse(read("updates.json")),version);
