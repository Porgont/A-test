
import { readFileSync, writeFileSync } from "node:fs";

const files = ["src/home.html", "algebra.html", "src/transform.template.html", "src/calc.template.html",
  "src/stats.template.html", "src/graph.template.html"];
const marker = "/* ===== 界面与过渡 ===== */";
const css = [
  marker,
  "@media (prefers-reduced-motion:no-preference){",
  "  @view-transition{navigation:auto}",
  "  ::view-transition-old(root),::view-transition-new(root){animation-duration:160ms;animation-timing-function:ease-out}",
  "  :is(button,.tabs a,.pick){transition:transform 130ms ease,border-color 160ms ease,background-color 160ms ease,box-shadow 160ms ease}",
  "  :is(button,.tabs a,.pick):active{transform:translateY(1px)}",
  "}",
  "@media (prefers-reduced-motion:reduce){",
  "  *,*::before,*::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}",
  "}",
  ".masthead{display:contents}",
  ":root[data-skin=ark] .masthead{display:flex;flex-direction:column;gap:16px;padding:20px;border:1px solid #29312d;border-radius:0;background:radial-gradient(ellipse at 92% 0%,#344139,transparent 60%),#1a211d;color:#f9faf5}",
  ":root[data-skin=ark] .masthead .hero{text-align:left;padding:0}",
  ":root[data-skin=ark] .masthead .hero::after,:root[data-skin=ark] .card::before{display:none}",
  ":root[data-skin=ark] .masthead .heroTitle{font-weight:800;letter-spacing:-.045em}",
  ":root[data-skin=ark] .masthead :is(.heroSub,.ver,.brandName){color:#c6cec4;letter-spacing:0;opacity:1}",
  ":root[data-skin=ark] .masthead .ver b{color:#f4df68}",
  ":root[data-skin=ark] .masthead .toprow{justify-content:flex-start;margin:0}",
  ":root[data-skin=ark] .masthead :is(.topbar,.skins){margin:0}",
  ":root[data-skin=ark] .masthead .skins{background:#29322c;border-color:#566159;border-radius:0}",
  ":root[data-skin=ark] .masthead .skins button{color:#e1e7dc;border-radius:0}",
  ":root[data-skin=ark] .masthead .skins button.on{color:var(--chip-on-fg)}",
  ":root[data-skin=ark] .masthead .logo{background:#f4df68;color:#1a211d}",
  ":root[data-skin=ark] .tabs{background:var(--card);border-radius:0;padding:5px}",
  ":root[data-skin=ark] .tabs :is(a,.on){border-radius:0}",
  ":root[data-skin=ark] .tabs::after{display:none}",
  ":root[data-skin=ark] :is(.pick,.card){box-shadow:var(--shadow)}",
  ":root[data-skin=ark] :is(button,input,select,.logo,.mtag,.ptag,.tagline,.calcbox,.rcell,.formula,.legend,.msgbox,.keypad){border-radius:0}",
  ":root[data-skin=ark] :is(.fxin,.geo,.grid input,.tools button,.sym,.run,.runbtn){border-radius:0}",
  ":root[data-skin=ark] :is(.run,.runbtn){background:var(--btn-bg);color:var(--btn-fg);letter-spacing:.05em}",
  ":root[data-skin=ark] .pick{position:relative}",
  ":root[data-skin=ark] .pick .plogo{border-radius:0;font-size:18px;white-space:nowrap}",
  ":root[data-skin=ark] .pick .ptitle{font-size:17px;color:var(--fg)}",
  ":root[data-skin=ark] .pick .pdesc{line-height:1.65}",
  ":root[data-skin=ark] .picks .pick:first-child{background:#f7f1d9;border-color:#d9cca1}",
  ":root[data-skin=ark] .pick:is(:hover,:focus-visible){border-color:#88753f;box-shadow:0 5px 16px #222a211a;transform:none}",
  ":root[data-skin=ark] .tabs a:hover{background:var(--track)}",
  "@media(min-width:1000px){",
  "  .wrap:not(.hitcounter)>.masthead{grid-column:1/-1}",
  "  .masthead>.hero{grid-column:1}",
  "  .masthead>:is(.topbar,.toprow){grid-column:2;justify-content:flex-end;gap:18px;margin:0}",
  "  :root[data-skin=ark] .masthead{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;padding:22px 26px}",
  "  :root[data-skin=ark] .masthead .topbar{flex-direction:column;align-items:flex-end;gap:9px}",
  "  :root[data-skin=ark] .masthead .heroTitle{font-size:clamp(32px,3.1vw,46px)}",
  "}",
  ""
].join("\n");
const motionJs = [
  "/* ===== 结果过渡 ===== */",
  "(function(){",
  '  var result = document.getElementById("out");',
  "  if (!result || !result.animate) return;",
  '  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)");',
  "  var animation;",
  "  new MutationObserver(function(){",
  "    if (animation) animation.cancel();",
  "    if (reduced.matches || !result.childElementCount) return;",
  "    animation = result.animate([{opacity:.72},{opacity:1}], {duration:160,easing:'ease-out'});",
  "  }).observe(result,{childList:true});",
  '  reduced.addEventListener("change",function(){if (reduced.matches && animation) animation.cancel();});',
  "})();"
].join("\n");

const arkColors = {
  bg:"#eeefe8", "bg-image":"none", fg:"#1c251f", "fg-dim":"#535f55",
  card:"#fdfdf9", "card-border":"#d5dbd1", radius:"0px",
  shadow:"0 1px 2px #222a210b,0 4px 12px #222a2108", track:"#e8ebe4",
  chip:"#f4f5ef", "chip-border":"#d1d8ce", "chip-on-bg":"#f4df68", "chip-on-fg":"#242719",
  mark:"#24302a", "mark-fg":"#f4df68", "input-bg":"#f3f5ef", "input-border":"#b9c4b9",
  "btn-bg":"#29382f", "btn-fg":"#fff", "focus-ring":"#d9bf58", "accent-line":"#586c52"
};

for (const file of files) {
  const url = new URL("../" + file, import.meta.url);
  const original = readFileSync(url, "utf8");
  if (original.includes(marker)) continue;
  const eol = original.includes("\r\n") ? "\r\n" : "\n";
  let html = original.replace(/\r\n/g,"\n");
  const oldCssStart = html.indexOf("/* ===== 动效层 ===== */");
  const oldCssEnd = html.indexOf("/* ===== 高级感细节层 ===== */", oldCssStart);
  const oldJsStart = html.indexOf("/* ===== 动效层 JS ===== */");
  const oldJsEnd = html.indexOf("\n})();",oldJsStart) + "\n})();".length;
  if (Math.min(oldCssStart,oldCssEnd,oldJsStart) < 0 || oldJsEnd <= oldJsStart ||
      html.indexOf("</script>",oldJsStart) < oldJsEnd) throw Error("动效边界无效 " + file);
  html = html.slice(0,oldJsStart) + (html.includes('id="out"') ? motionJs : "") + html.slice(oldJsEnd);
  html = html.slice(0,oldCssStart) + html.slice(oldCssEnd);
  html = html.replace(/(:root\[data-skin="ark"\]\s*\{)([^}]+)(\})/g,
    (_,start,body,end) => start + body.replace(/--([\w-]+):[^;]+;/g,
      (prior,name)=>Object.hasOwn(arkColors,name) ? "--"+name+":"+arkColors[name]+";" : prior) + end);
  html = html.replace("</style>",css+"</style>");
  const hero = html.indexOf('  <div class="hero">');
  const nav = html.indexOf('  <nav class="tabs"', hero);
  if (hero < 0 || nav < 0) throw Error("页头边界无效 " + file);
  html = html.slice(0,hero) + '  <div class="masthead">\n' + html.slice(hero,nav).trimEnd() +
    "\n  </div>\n\n" + html.slice(nav);
  writeFileSync(url,html.replace(/\n/g,eol));
}
