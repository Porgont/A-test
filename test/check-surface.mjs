// 构建产物检查。各页独立加载，任何一个主题都不能借用其他主题的变量。
import { readFileSync } from "node:fs";
import { withSurface, localization } from "./inject-surface.mjs";

import { registry,route,brand,math,sharedPages,standalone } from "./registry.mjs";
const pages=sharedPages;
function checkBackground(page,html){
  const pageText=html.replace(/\r\n?/g,"\n");
  check(page+" 中英文切换与本地偏好",
    /<button [^>]*class="[^"]*\blang-toggle\b/.test(pageText)&&pageText.includes('conium.language.v1')&&
    (page==="live"?pageText.includes("Pugua Live"):pageText.split(localization(page)).length===2));
  check(page+" 独立的网站背景选项",html.split('dialog.id="ice-background"').length===2&&
    html.includes('data-bg="ice"')&&html.includes('>ICE</span>')&&html.includes('id="ice-upload"')&&
    html.includes('aria-label="关闭背景设置"')&&html.includes('anchor.after(button,wallpaper)'));
  check(page+" 图片偏好和 ICE 分离",html.includes('conium.wallpaper.v1')&&
    html.includes('indexedDB.open("conium-toolbox-background"')&&html.includes('data-wallpaper=custom')&&
    html.includes('URL.revokeObjectURL')&&html.includes('store("delete")'));
  check(page+" 背景轻磨砂",html.includes("--surface-blur:blur(4px)")&&html.includes("--surface-blur:blur(3px)")&&
    html.includes("--bar-blur:blur(9px)")&&html.includes("--surface-blur:none")&&html.includes("prefers-reduced-transparency:reduce"));
}
const skins = ["dark","light"];
const runtime = new Set(["--cols","--pure"]);
let pass = 0, fail = 0;
function check(label, ok, note = "") {
  if (ok) pass++;
  else { fail++; console.error("FAIL", label, note); }
}
for (const page of standalone) {
  const html = readFileSync(new URL("../"+route(page),import.meta.url),"utf8");
  check(page+" 页脚署名",html.split("Commanded by Conium Acid, Created by Chat GPT 6.3 Astra").length===2);
  checkBackground(page,html);
  check(page+" 蒲瓜图标",html.split('<link rel="icon" href="./art/pugua.png">').length===2);
  check(page+" 工具箱独立工作区",html.includes(brand)&&html.includes('class="toolbox-back"'));
  check(page+" 深浅色切换",html.includes(':root[data-theme=dark]')&&html.includes("hoshi-theme"));
  check(page+" 动效偏好",html.includes("prefers-reduced-motion:reduce"));
  check(page+" 独立出画",!html.includes('class="masthead"')&&!html.includes("count.getloli.com"));
}
for (const page of pages) {
  const html = readFileSync(new URL("../" + route(page), import.meta.url), "utf8");
  const section=page==="calculus"||math.slice(1).includes(page)?"计算器":registry[page][1];
  check(page+" 页脚署名",html.split("Commanded by Conium Acid, Created by Chat GPT 6.3 Astra").length===2);
  check(page+" 内嵌标签页图标",html.split('<link id="toolbox-icon" rel="icon"').length===2);
  check(page+" 品牌和标题",html.includes(brand) && html.includes("<h1>") && (page==="index"?html.includes("<h1>"+brand+"</h1>"):html.includes('class="brand-section">')&&html.split('class="brand-section">')[1].split("</span>")[0].includes(section)));
  check(page+" 默认冰蓝配色仅一次",html.split("/* BLUE_THEME */").length===2 && html.includes("--chip-on-bg:#1859df") && html.includes("--bg:#eaf2ff"));
  check(page+" 注入幂等",withSurface(html,page) === html);
  check(page+" 无未替换的占位符",!/__([A-Z][A-Z_]+)__/.test(html));
  check(page+" 只有一份样式与动效",["SITE_STYLE","SITE_MOTION"].every(id=>html.split("/* "+id+" */").length === 2));
  check(page+" 页头",html.split("<!-- SITE_HEAD -->").length === 2 && html.split('<header class="masthead">').length === 2);
  const appearance=html.match(/<button [^>]*id="appearance"[^>]*>([\s\S]*?)<\/button>/);
  check(page+" 单个外观图标",appearance&&html.split('id="appearance"').length===2&&
    /^\s*<svg [^>]*aria-hidden="true"[^>]*>.*<\/svg>\s*$/.test(appearance[1])&&
    appearance[1].includes('class="mode-day"')&&appearance[1].includes('class="mode-night"')&&
    !html.includes('id="skins"')&&!html.includes('data-skin-set='));
  check(page+" 切换按钮提示下一种模式",html.includes("切换到浅色模式")&&html.includes("切换到深色模式")&&
    html.includes('modeButton.setAttribute("aria-label"')&&html.includes(':root[data-skin=light] .mode-day,:root[data-skin=dark] .mode-night{display:none}'));
  const css = html.split("<style>")[1].split("</style>")[0].replace(/\/\*[^]*?\*\//g,"");
  const base = Array.from(css.matchAll(/:root\[data-skin="(\w+)"\]\s*\{([^{}]*)\}/g))
    .filter(m=>m[2].includes("--bg:")).map(m=>m[1]).sort();
  check(page+" 主题基础变量各一份",base.join() === skins.join(),base.join());
  check(page+" 不残留旧模式",!/data-skin(?:-set)?=["']?(?:glass|neon|brutal|mono|ark)\b/.test(html));
  checkBackground(page,html);
  check(page+" 圆角直角偏好",html.includes("--radius:16px")&&html.includes("data-corners=square")&&html.includes("conium.corners.v1"));
  check(page+" ICE 动态蓝色底层",html.includes("@keyframes ice-cloud")&&html.includes("@keyframes ice-glow")&&html.includes("prefers-reduced-motion:no-preference"));
  check(page+" 减少动态效果和透明度",css.includes("prefers-reduced-motion:reduce") && css.includes("prefers-reduced-transparency:reduce"));
  // 同时检查通用变量、主题补充变量，以及带 :is() 的多主题声明。内联赋值的变量由运行时管理。
  for (const skin of skins) {
    const effective = css.replace(/:root(?:\[data-skin=[^\]]+\]|:is\(\[data-skin=[^)]+\))\s*\{[^{}]*\}/g,block=>{
      const selector = block.split("{")[0].replace(/"/g,"");
      return selector.includes("[data-skin="+skin+"]") ? block : "";
    });
    const used = new Set(Array.from(effective.matchAll(/var\(\s*(--[\w-]+)\s*\)/g),m=>m[1]));
    const defined = new Set(Array.from(effective.matchAll(/(--[\w-]+)\s*:/g),m=>m[1]));
    const missing = [...used].filter(k=>!runtime.has(k)&&!defined.has(k));
    check(page+" "+skin+" 变量完整",!missing.length,missing.join(" "));
  }
}
console.log(pass+" passed, "+fail+" failed");
process.exitCode = fail ? 1 : 0;
