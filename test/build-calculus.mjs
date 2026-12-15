// 用一份模板 src/calc.template.html 生成三个页面：
//   limits.html（极限）/ deriv.html（微分）/ integral.html（积分）
// 三页共用引擎和交互逻辑，积分页单独装配布局与样式。
// 另外把旧的 calculus.html 写成一个「已拆分」的指路页，避免老链接失效。
import { readFileSync, writeFileSync, existsSync, unlinkSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { withSurface } from "./inject-surface.mjs";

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
  deriv: deriv, taylor: taylor, limit: limit, valueAt: valueAt, displayExpr: displayExpr,
  integrate: integrate, definiteIntegral: definiteIntegral
};
`;

const tpl = readFileSync(join(root, "src", "calc.template.html"), "utf8");
for (const need of ["__CALC_ENGINE__", "__PAGE_ID__", "__PAGE_TITLE__", "__TOOL_CSS__", "__CALC_LAYOUT__", "__INTEGRAL_UI__"]) {
  if (tpl.indexOf(need) < 0) { console.error("FAIL: 模板里缺少占位符 " + need); process.exit(2); }
}

const source = name => readFileSync(join(root,"src",name),"utf8").trimEnd();
const [modes, bounds] = source("integral.layout.html").split("<!-- field divider -->").map(s=>s.trim());
const fields = '<div class="point-fields"><label class="bound" id="pointParams" for="limA">__LABEL__<input id="limA" value="0" autocomplete="off" spellcheck="false" aria-describedby="ophint"></label>__ORDER__</div><p id="ophint"></p>';
const orderField = '<label class="bound" id="orderParams" for="order" hidden>阶数<input id="order" value="5" type="number" min="1" max="12" step="1" inputmode="numeric" autocomplete="off"></label>';
for (const p of PAGES) {
  const integral = p.id === "integral";
  const derivative = p.id === "deriv";
  const layout = source("calc.layout.html")
    .replace("__CALC_PAGE__",p.id)
    .replace("__CALC_MAIN__",integral ? "integral-workspace" : "calc-workspace")
    .replace("__OP_ROW__",integral ? modes : '<div id="opChoices" class="mode-options" role="group" aria-label="运算类型"></div>')
    .replace("__OP_FIELDS__",integral ? bounds : fields.replace("__LABEL__", derivative ? "计算点 a" : "趋近值 a").replace("__ORDER__",derivative ? orderField : ""))
    .replace("__FX_LABEL__",integral ? "被积函数" : "函数")
    .replaceAll("__EXAMPLE__",integral ? "x*cos(x)" : derivative ? "x^2" : "sin(x)/x")
    .replace("__ANSWER__",integral ? "原函数" : "计算结果")
    .replace("            __PLOT_POINT__",integral ? "" : '            <button id="plotA">以 a 为中心</button>');
  const css = source("calculus.css") + (integral ? "\n" + source("integral.css") : "");
  const actions = integral ? source("integral-ui.js") : "";
  const html = withSurface(tpl
    .replace("__TOOL_CSS__", () => css.trimEnd())
    .replace("__INTEGRAL_UI__", () => actions.trimEnd())
    .replace("__CALC_LAYOUT__", () => layout)
    .replace("__CALC_ENGINE__", engine.trim() + "\n" + SHIM)
    .replace("__PAGE_ID__", p.id)
    .replace("__PAGE_TITLE__", p.title), p.id);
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
const home = source("home.html");
const links = ["limits","deriv","integral"].map(id => {
  const start = home.indexOf('<a class="pick" href="' + id + '.html">');
  const end = home.indexOf("</a>",start);
  if (start < 0 || end < start) throw Error("旧页面缺失链接 " + id);
  return home.slice(start,end+4);
});
const notice = withSurface(source("calculus-legacy.html")
  .replace("__BASE_THEMES__",()=>home.split("<style>")[1].split(".skins{flex-wrap:")[0])
  .replace("__THEME__",()=>home.split("<script>")[1].split("__SITE_MOTION__")[0])
  .replace("__ROUTES__",links.join("\n")), "calculus") + "\n";
writeFileSync(join(root, "calculus.html"), notice);
console.log("wrote calculus.html   (旧地址指路页)");
