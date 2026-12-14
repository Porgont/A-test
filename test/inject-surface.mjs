// 用同一套页头、材质和交互动效构建独立 HTML。矩阵页同时是源文件，可重复注入。
import { readFileSync, writeFileSync } from "node:fs";
const source = file => readFileSync(new URL("../src/" + file, import.meta.url), "utf8").trimEnd();
const sections = {
  index: ["首页","蒲瓜的计算器","", "蒲瓜的计算器"],
  algebra: ["矩阵","矩阵计算器","Σ","矩阵 · 方程组 · 特征值"],
  transform: ["变换","线性变换","T","线性变换 T(x) = Ax"],
  limits: ["极限","极限","lim","极限与判定过程"],
  deriv: ["微分","微分","d/dx","求导 · 切线 · 泰勒展开"],
  integral: ["积分","积分","∫","原函数 · 定积分 · 面积"],
  graph: ["图像","函数图像","ƒ","二维曲线 · 三维曲面"],
  stats: ["概率","概率","P","分布列 · 期望 · 方差"]
};

function makeHeader(page) {
  const [, title, symbol, tagline] = sections[page];
  const nav = ["index","algebra","transform"].includes(page)
    ? Object.entries(sections).map(([id,[name]])=>id===page
      ? '<span class="on">'+name+'<span class="tag">当前</span></span>'
      : '<a href="'+id+'.html">'+name+'</a>').join("\n      ") : "";
  const logo = page === "index"
    ? '<svg viewBox="0 0 32 32" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M17 6c3-4 7-3 8-2m-9 2c-1-2-2-3-4-3M16 7c-4 0-7 3-5 7 1 2-5 3-5 8 0 8 20 8 20 0 0-5-6-6-5-8 2-4-1-7-5-7Z"/><path d="M12 22c4-5 4 5 8 0"/></svg>'
    : symbol;
  return source("site-head.html")
    .replace("__LOGO__", '<span class="logo"'+(page==="stats"?' id="logo"':"")+'>'+logo+'</span>')
    .replace("__TITLE__", title).replace("__DESCRIPTION__",tagline).replace("__NAV__",nav);
}

// 只替换同一对标记内的内容，不扫描其他 style 或 script 块。
function block(html, token, value, markup = false) {
  const open = markup ? "<!-- " + token + " -->" : "/* " + token + " */";
  const close = markup ? "<!-- /" + token + " -->" : "/* /" + token + " */";
  const slot = "__" + token + "__";
  const content = open + "\n" + value + "\n" + close;
  if (html.includes(slot)) return html.replace(slot, () => content);
  const start = html.indexOf(open), end = html.indexOf(close);
  if (start < 0 || end < start || start !== html.lastIndexOf(open) || end !== html.lastIndexOf(close)
    || /<\/(?:script|style)>/i.test(html.slice(start,end))) throw Error("注入标记无效 " + token);
  return html.slice(0,start) + content + html.slice(end + close.length);
}

export function withSurface(raw, page) {
  const eol = raw.includes("\r\n") ? "\r\n" : "\n";
  let html = raw.replace(/\r\n/g,"\n");
  if (page !== "calculus") html = block(html,"SITE_HEAD",makeHeader(page),true);
  const sheet = ["site.css"];
  if (page === "index" || page === "calculus") sheet.push("home.css");
  else if (["graph","stats","algebra","transform"].includes(page)) sheet.push("tools.css");
  html = block(html, "SITE_STYLE", sheet.map(source).join("\n"));
  html = block(html, "SITE_MOTION", source("site.js"));
  return html.replace(/\r\n?/g,"\n").replace(/\n/g,eol);
}

export function updateMatrixPage() {
  const file = new URL("../algebra.html",import.meta.url);
  const before = readFileSync(file,"utf8");
  const current = withSurface(before,"algebra");
  if (before !== current) writeFileSync(file, current, "utf8");
  return current;
}
