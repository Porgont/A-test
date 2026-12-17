// 共用外观资源只进网站编辑页，不进入直播场景或导出的 HTML。
import {readFileSync} from "node:fs";
const src=name=>readFileSync(new URL("../src/"+name,import.meta.url),"utf8").replace(/\r\n?/g,"\n").trimEnd();
export const displayStart=src("display-start.js");
export const displayStyle=["ambient.css","corners.css","wallpaper.css"].map(src).join("\n");
export const displayScript=src("corners.js").replace("__WALLPAPER_CONTROL__",()=>src("wallpaper.js"));
