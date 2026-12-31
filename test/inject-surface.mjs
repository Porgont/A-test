// 用同一套页头、材质和交互动效构建独立 HTML。矩阵页同时是源文件，可重复注入。
import { readFileSync, writeFileSync } from "node:fs";
const source = file => readFileSync(new URL("../src/" + file, import.meta.url), "utf8").replace(/\r\n?/g,"\n").trimEnd();
import {displayStart,displayStyle,displayScript} from "./display.mjs";
import {legalMarkup,legalStyle,legalScript} from "./legal.mjs";
import {updatesButton,updatesDialog,updatesScript,updatesStyle} from "./updates.mjs";
import {registry,externalTools,top,math,subTitles,route,utilities,icons,icon,catalog,direct,keywords,brand} from "./registry.mjs";

function directory(){
  function entry(id,detail){
    const [,title,symbol]=registry[id]??[null,externalTools[id].title,id], [anchor,label,hint]=detail||["",title,keywords[id]||""];
    const href=route(id)+(anchor?"#"+anchor:"");
    const glyph=id==="live"||icons[id]?icon(id):symbol;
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
    const content=secondary?'<span class="long">'+subTitles[id]+'</span><span class="math-mark" aria-hidden="true">'+(icons[id]?icon(id):registry[id][2])+'</span>':label;
    if(id===page)return '<span class="on" aria-current="page">'+content+'<span class="tag">当前</span></span>';
    const current=!secondary&&id===parent?' class="on" aria-current="location"':"";
    return '<a href="'+route(id)+'"'+current+'>'+content+'</a>';
  };
  const nav=top.map(id=>link(id,false)).join("\n      ");
  const trail=page==="calculator"?'<strong>计算概览</strong>':
    '<a href="calculator.html">计算概览</a><span aria-hidden="true">/</span><strong>'+(subTitles[page]||title)+'</strong>';
  const sub=inMath?'<div class="math-nav"><div class="math-trail">'+trail+'</div>'+
    '<details class="math-tools" id="mathTools"><summary aria-controls="mathNav">'+
    '<span class="expand-label">展开数学工具</span><span class="collapse-label">收起数学工具</span>'+
    '<span class="math-count">'+(math.length-2)+'</span></summary>'+
    '<nav id="mathNav" class="math-options" aria-label="计算器导航">'+math.slice(1).map(id=>link(id,true)).join("\n      ")+
    '</nav></details></div>':"";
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

const english=JSON.parse(source("english.json"));
export function localization(page){
  const lexicon=JSON.stringify({...english.shared,...english[page]}).replaceAll("<","\\u003c");
  const scripts=["globalThis.caEnglish="+lexicon+";",source("phrases.js")];
  // PS-only Han-safe dynamic-message rules and user layer-name protection.
  if(page==="ps")scripts.push(source("ps-english.js"));
  scripts.push(source("live/public/language.js"));
  return scripts.join("\n");
}

export function withSurface(raw, page) {
  // 生成物统一 LF，避免 Windows 工作区 CRLF 导致注入结果不幂等。
  const eol = "\n";
  let html = raw.replace(/\r\n/g,"\n");
  html=html.replace("__MATH_SYMBOLS__",()=>source("math-symbols.js"));
  html = block(html,"BLUE_THEME",source("blue-theme.css"));
  html = block(html,"COLOR_MODE",source("color-mode.js"));
  if(!html.includes("/* DISPLAY_START */")){
    html=html.replace("<title>",'<script id="display-start">__DISPLAY_START__</script>\n<title>');
  }
  html=block(html,"DISPLAY_START",displayStart);
  html = block(html,"SITE_HEAD",makeHeader(page),true);
  // Reuse the toolbox mark offline too. Browsers otherwise request a missing /favicon.ico.
  const badgeSVG='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28">'+
    '<path fill="#1858dc" d="M0 0h28v28H0z"/><g transform="translate(2 2)" stroke="white" fill="none" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">'+icons.index+'</g></svg>';
  const favicon='<link id="toolbox-icon" rel="icon" type="image/svg+xml" href="data:image/svg+xml,'+encodeURIComponent(badgeSVG)+'">';
  html=html.replace(/<link id="toolbox-icon" [^>]*>\n?/,'').replace('</head>',favicon+'\n</head>');
  // 页脚不再展示署名行；兼容清理旧产物中已注入的署名。
  html=html.replace(/<div class="site-credit">[^<]*<\/div>\n?/g,"");
  const footer=/<(footer|p) class="foot(?: box-foot)?">/.exec(html);
  if(!footer)throw Error("找不到页脚 "+page);
  const end="</"+footer[1]+">",index=html.indexOf(end,footer.index);
  if(index<0)throw Error("页脚未闭合 "+page);
  const pos=index+end.length;
  if(!html.includes("<!-- SITE_LEGAL -->"))html=html.slice(0,pos)+"\n__SITE_LEGAL__"+html.slice(pos);
  html=block(html,"SITE_LEGAL",legalMarkup(),true);
  // 有版本号时与版本并排。旧计算器只有操作提示，入口直接放在提示后面。
  if(!html.includes("<!-- SITE_NEWS_BUTTON -->")){
    const tag='<span class="ver">';
    const version=html.slice(footer.index,index).indexOf(tag);
    const at=version<0?index:footer.index+version+tag.length;
    html=html.slice(0,at)+"__SITE_NEWS_BUTTON__"+html.slice(at);
  }
  html=block(html,"SITE_NEWS_BUTTON",updatesButton,true);
  if(!html.includes("<!-- SITE_NEWS -->"))html=html.replace("<!-- SITE_LEGAL -->","__SITE_NEWS__\n<!-- SITE_LEGAL -->");
  html=block(html,"SITE_NEWS",updatesDialog,true);
  // 照片背景上使用一块连续的半透明衬底，ICE 下保留原有页脚布局。
  if(!html.includes('<div class="site-footer">')){
    html=html.replace(footer[0],'<div class="site-footer">'+footer[0])
      .replace('<!-- /SITE_LEGAL -->','<!-- /SITE_LEGAL --></div>');
  }
  if(page==="algebra"){
    html=block(html,"MATRIX_SPECTRUM",source("spectrum.js"));
    html=block(html,"MATRIX_SPECTRUM_UI",source("eigen-text.js")+"\n"+source("spectrum-ui.js"));
    // algebra.html 同时是源页。旧版本第一次运行时补上有独立标记的插槽。
    if(!html.includes("/* MATRIX_FIELDS */"))html=html.replace("/* MATRIX_SPECTRUM_UI */","__MATRIX_FIELDS__\n/* MATRIX_SPECTRUM_UI */");
    for(const [key,id] of [["A","padA"],["B","padB"],["Scale","kbox"]]){
      const token="MATRIX_KEY_"+key.toUpperCase();
      if(!html.includes("<!-- "+token+" -->")){
        const anchor=key==="Scale"?'<p class="hint" id="ophint">':'<div class="keypad" id="'+id+'" hidden></div>';
        html=html.replace(anchor,key==="Scale"?"__"+token+"__\n    "+anchor:anchor+"\n    __"+token+"__");
      }
      html=block(html,token,'<details class="math-keyboard" data-keys="matrix'+key+'"><summary>数学键盘</summary></details>',true);
    }
  }
  if(["algebra","transform"].includes(page))html=block(html,"MATRIX_FIELDS",source("study-math.js")+"\n"+source("matrix-fields.js"));
  if(page==="transform")html=block(html,"EIGEN_TEXT",source("eigen-text.js"));
  if(page==="stats")html=block(html,"STATS_FIELDS",source("study-math.js")+"\n"+source("stats-exact.js"));
  const keyboard=["space","equation","sequence","plane","algebra","transform","stats"].includes(page);
  const sheet = ["site.css"];
  if (page === "calculator" || page === "calculus") sheet.push("home.css");
  else if (page === "index") sheet.push("portal.css");
  else if (page === "veillink") sheet.push("veillink.css");
  else if (page === "space") sheet.push("geometry.css");
  else if (["plane","equation","sequence"].includes(page)) sheet.push("study.css",page+".css");
  else if (utilities.includes(page)) { sheet.push("utility.css"); if (page === "ps") { sheet.push("ps.css"); sheet.push("ps-panels.css"); sheet.push("ps-path-tools.css"); sheet.push("ps-filter-gallery.css"); sheet.push("ps-channels.css"); sheet.push("ps-document-views.css"); sheet.push("ps-shortcuts.css"); sheet.push("ps-type-panels.css"); sheet.push("ps-extra-panels.css"); sheet.push("ps-preset-panels.css"); sheet.push("ps-action-panel.css"); sheet.push("ps-spatial.css"); sheet.push("ps-draw-tools.css"); sheet.push("ps-gestures.css"); sheet.push("ps-studio.css"); sheet.push("ps-english.css"); } }
  else if (["graph","stats","algebra","transform"].includes(page)) sheet.push("tools.css");
  if(keyboard)sheet.push("math-keyboard.css");
  if(page==="plane")sheet.push("plane-curves.css");
  html = block(html, "SITE_STYLE", [...sheet,"navigation.css","reorder.css"].map(source).concat(displayStyle,legalStyle,updatesStyle).join("\n"));
  const scripts=[source("site.js"),source("catalog.js"),source("reorder.js"),displayScript,legalScript,updatesScript,localization(page)];
  if(keyboard)scripts.push(source("math-keyboard.js").replace("__MATH_SYMBOLS__",()=>source("math-symbols.js")));
  html=block(html,"SITE_MOTION",scripts.join("\n"));
  return html.replace(/\r\n?/g,"\n").replace(/\n/g,eol);
}

export function updateMatrixPage() {
  const file = new URL("../algebra.html",import.meta.url);
  const before = readFileSync(file,"utf8");
  const current = withSurface(before,"algebra");
  if (before !== current) writeFileSync(file, current, "utf8");
  return current;
}
