// 用同一套页头、材质和交互动效构建独立 HTML。矩阵页同时是源文件，可重复注入。
import { readFileSync, writeFileSync } from "node:fs";
const source = file => readFileSync(new URL("../src/" + file, import.meta.url), "utf8").trimEnd();
import {registry,top,math,subTitles,route,utilities,icons,icon,catalog,direct,keywords,brand} from "./registry.mjs";

function directory(){
  function entry(id,detail){
    const [,title,symbol]=registry[id], [anchor,label,hint]=detail||["",title,keywords[id]||""];
    const href=route(id)+(anchor?"#"+anchor:"");
    const glyph=icons[id]?icon(id):symbol;
    return '<a href="'+href+'" data-terms="'+label+' '+hint+(detail?" "+title:"")+'"'+
      (detail?' data-detail hidden':'')+'><span class="tool-symbol" aria-hidden="true">'+glyph+
      '</span><span>'+label+(detail?'<small>'+title+'</small>':'')+'</span>'+icon("arrow")+'</a>';
  }
  return Object.entries(catalog).map(([name,ids])=>{
    const cards=ids.map(id=>entry(id)).join("");
    const extras=ids.flatMap(id=>(direct[id]||[]).map(item=>entry(id,item))).join("");
    return '<section class="tool-group"><h2>'+name+'</h2><div class="group-items">'+cards+extras+'</div></section>';
  }).join("\n");
}
function makeHeader(page) {
  const [, title, symbol] = registry[page];
  const inMath=page==="calculus"||(page!=="index"&&math.includes(page));
  const parent=inMath?"calculator":page;
  const link=(id,secondary)=>{
    const label=secondary&&id==="calculator"?"概览":registry[id][0];
    const content=secondary?'<span class="long">'+subTitles[id]+'</span><span class="short">'+label+'</span>':label;
    if(id===page)return '<span class="on" aria-current="page">'+content+'<span class="tag">当前</span></span>';
    const current=!secondary&&id===parent?' class="on" aria-current="location"':"";
    return '<a href="'+route(id)+'"'+current+'>'+content+'</a>';
  };
  const nav=top.map(id=>link(id,false)).join("\n      ");
  const sub=inMath?'<nav id="mathNav" class="tabs math-nav" aria-label="计算器导航">'+math.slice(1).map(id=>link(id,true)).join("\n      ")+'</nav>':"";
  const home='<a class="brand-root" href="index.html">'+brand+'</a>';
  const part=inMath?"计算器":title;
  const section=inMath&&page!=="calculator"?'<a href="calculator.html">'+part+'</a>':part;
  const path=page==="index"?brand:home+' <span class="path-divider" aria-hidden="true">/</span> <span class="brand-section">'+section+'</span>';
  const logo=icons[page]?icon(page):symbol;
  const badge='<span class="logo"'+(page==="stats"?' id="logo"':"")+'>'+logo+'</span>';
  return source("site-head.html")
    .replace("__LOGO__",'<a href="index.html" aria-label="工具箱首页" class="brand-link">'+badge+'</a>')
    .replace("__PATH__",path).replace("__NAV__",nav).replace("    __SUBNAV__",sub?"    "+sub:"")
    .replace("__DIRECTORY__",directory());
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
  html = block(html,"BLUE_THEME",source("blue-theme.css"));
  html = block(html,"SITE_HEAD",makeHeader(page),true);
  if(page==="algebra"){
    html=block(html,"MATRIX_SPECTRUM",source("spectrum.js"));
    html=block(html,"MATRIX_SPECTRUM_UI",source("spectrum-ui.js"));
  }
  const sheet = ["site.css"];
  if (page === "calculator" || page === "calculus") sheet.push("home.css");
  else if (page === "index") sheet.push("portal.css");
  else if (page === "space") sheet.push("geometry.css");
  else if (utilities.includes(page)) sheet.push("utility.css");
  else if (["graph","stats","algebra","transform"].includes(page)) sheet.push("tools.css");
  html = block(html, "SITE_STYLE", [...sheet,"navigation.css"].map(source).join("\n"));
  html = block(html, "SITE_MOTION", source("site.js")+"\n"+source("catalog.js"));
  return html.replace(/\r\n?/g,"\n").replace(/\n/g,eol);
}

export function updateMatrixPage() {
  const file = new URL("../algebra.html",import.meta.url);
  const before = readFileSync(file,"utf8");
  const current = withSurface(before,"algebra");
  if (before !== current) writeFileSync(file, current, "utf8");
  return current;
}
