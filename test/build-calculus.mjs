// 用一份模板 src/calc.template.html 生成三个页面：
//   limits.html（极限）/ deriv.html（微分）/ integral.html（积分）
// 三页共用引擎和交互逻辑，积分页单独装配布局与样式。
// 另外把旧的 calculus.html 写成一个「已拆分」的指路页，避免老链接失效。
import { readFileSync, writeFileSync, existsSync, unlinkSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");

const PAGES = [
  { id: "limits", title: "极限", out: "limits.html" },
  { id: "deriv", title: "微分", out: "deriv.html" },
  { id: "integral", title: "积分", out: "integral.html" },
];

let engine = readFileSync(join(root, "src", "calc-core.mjs"), "utf8");
engine = engine.replace(/^export\s+default\s+/gm, "var __defaultExport = ");
engine = engine.replace(/^export\s*\{[^}]*\}\s*;?[ \t]*$/gm, "");
engine = engine.replace(/^export\s+(async\s+function|function|const|let|var|class)\s/gm, "$1 ");
engine = engine.replace(/<\/script/gi, "<\\/script");
if (/^export\s/m.test(engine)) {
  console.error("FAIL: 引擎里还有 export 没剥掉，请更新 build-calculus.mjs 的规则");
  process.exit(2);
}
const SHIM = `
var Calc = {
  parse: parse, simplify: simplify, str: toString, evalAt: evalAt,
  deriv: deriv, taylor: taylor, limit: limit,
  integrate: integrate, definiteIntegral: definiteIntegral
};
`;

const tpl = readFileSync(join(root, "src", "calc.template.html"), "utf8");
for (const need of ["__CALC_ENGINE__", "__PAGE_ID__", "__PAGE_TITLE__", "__TOOL_CSS__", "__CALC_LAYOUT__", "__INTEGRAL_UI__"]) {
  if (tpl.indexOf(need) < 0) { console.error("FAIL: 模板里缺少占位符 " + need); process.exit(2); }
}

for (const p of PAGES) {
  const integral = p.id === "integral";
  const layout = integral ? "integral.layout.html" : "calc.layout.html";
  const css = integral ? readFileSync(join(root, "src", "integral.css"), "utf8") : "";
  const actions = integral ? readFileSync(join(root, "src", "integral-ui.js"), "utf8") : "";
  const html = tpl
    .replace("__TOOL_CSS__", () => css.trimEnd())
    .replace("__INTEGRAL_UI__", () => actions.trimEnd())
    .replace("__CALC_LAYOUT__", () => readFileSync(join(root, "src", layout), "utf8").trimEnd())
    .replace("__CALC_ENGINE__", engine.trim() + "\n" + SHIM)
    .replace("__PAGE_ID__", p.id)
    .replace("__PAGE_TITLE__", p.title);
  writeFileSync(join(root, p.out), html);
  console.log("wrote " + p.out.padEnd(14) + Math.round(html.length / 1024) + " KB  (" + p.title + ")");

  if (process.argv.includes("--preview")) {
    const demoFn = p.id === "limits" ? "(x^2-1)/(x-1)" : p.id === "deriv" ? "x^2*e^x" : "1/(1+x^2)";
    const demoA = p.id === "deriv" ? "0.5" : "1";
    const demo = `<script>
(function(){
  document.getElementById("fx").value = ${JSON.stringify(demoFn)};
  document.getElementById("fx").dispatchEvent(new Event("input", { bubbles: true }));
  var a = document.getElementById("limA"); if (a) a.value = ${JSON.stringify(demoA)};
  setTimeout(function(){
    var c = document.getElementById("calcBtn");
    if (c) c.click();
  }, 30);
})();
</script>
`;
    writeFileSync(join(here, "_preview-" + p.id + ".html"), html.replace("</body>", demo + "</body>"));
    console.log("  + test/_preview-" + p.id + ".html  (演示 " + demoFn + ")");
  }

  // 运行时自检页：真的点一下运算按钮，看选中状态有没有跟着变
  if (process.argv.includes("--preview") && p.id === "limits") {
    const selfcheck = `<script>
(function(){
  document.getElementById("fx").value = "1/x";
  setTimeout(function(){
    var btns = document.querySelectorAll("[data-op]");
    var target = btns[2];
    if (target) target.click();
    var on = document.querySelector("[data-op].on");
    document.getElementById("ophint").textContent =
      "点击自检：点了第 3 个按钮 " + (target ? target.getAttribute("data-op") : "无") +
      "，现在高亮的是 " + (on ? on.getAttribute("data-op") : "无") + "（两者应一致）";
  }, 40);
})();
</script>
`;
    writeFileSync(join(here, "_check-click.html"), html.replace("</body>", selfcheck + "</body>"));
    console.log("  + test/_check-click.html  (点击自检)");
  }
}

// 旧的 calculus.html 保留为指路页
const notice = `<!doctype html>
<html lang="zh-CN" data-skin="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="theme-color" content="#eeefe8">
<title>微积分已拆成三页 · 蒲瓜的计算器</title>
<style>
body{margin:0;padding:32px 16px;background:#eeefe8;color:#1c251f;font-family:system-ui,"Microsoft YaHei",sans-serif}
.wrap{max-width:980px;margin:auto}
.intro{padding:22px;background:#1a211d;color:#f9faf5;border-radius:0;margin-bottom:16px}
h1{font-size:clamp(23px,4vw,38px);margin:0 0 8px}
p{margin:0;font-size:14px;line-height:1.65}
.routes{display:grid;gap:12px}
a.pick{display:flex;align-items:center;gap:12px;padding:16px;border-radius:0;background:#fdfdf9;color:inherit;text-decoration:none;border:1px solid #d5dbd1}
a.pick:is(:hover,:focus-visible){border-color:#88753f}
a.pick b{font-size:17px}
.ic{width:42px;height:42px;border-radius:0;background:#24302a;color:#f4df68;display:grid;place-items:center;font-size:17px;font-weight:700;flex:none}
a.pick i{display:block;font-style:normal;font-size:13px;color:#535f55;margin-top:4px}
a.pick em{margin-left:auto;font-style:normal;color:#535f55}
.foot{font-size:13px;text-align:center;margin-top:18px}
.foot a{color:#354936}
@media(min-width:860px){.routes{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media(prefers-reduced-motion:no-preference){
  @view-transition{navigation:auto}
  ::view-transition-old(root),::view-transition-new(root){animation-duration:160ms;animation-timing-function:ease-out}
}
</style>
</head>
<body>
<div class="wrap">
  <header class="intro">
    <h1>微积分计算器</h1>
    <p>请选择极限、微分或积分。</p>
  </header>
  <nav class="routes" aria-label="选择微积分工具">
  <a class="pick" href="limits.html"><span class="ic">lim</span><span><b>极限</b><i>存在 / 不存在、左极限、右极限、x→±∞，以及化简判定过程</i></span><em>→</em></a>
  <a class="pick" href="deriv.html"><span class="ic">d/dx</span><span><b>微分</b><i>一阶导、二阶导、切线、泰勒展开</i></span><em>→</em></a>
  <a class="pick" href="integral.html"><span class="ic">∫</span><span><b>积分</b><i>不定积分（原函数）、定积分（精确值或数值）、面积</i></span><em>→</em></a>
  </nav>
  <p class="foot"><a href="index.html">← 回到首页</a></p>
</div>
</body>
</html>
`;
writeFileSync(join(root, "calculus.html"), notice);
console.log("wrote calculus.html   (旧地址指路页)");
