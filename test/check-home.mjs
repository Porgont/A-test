// 首页（选择页）结构检查
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const page = readFileSync(join(root, "calculator.html"), "utf8");

let pass = 0, fail = 0;
function check(name, cond, detail) {
  if (cond) { pass++; console.log("  ok   " + name); }
  else { fail++; console.log("  FAIL " + name + (detail ? "  (" + detail + ")" : "")); }
}

const scripts = page.split("<script>");
const ui = scripts[1] ? scripts[1].split("</script>")[0] : "";
try { new Function(ui); check("首页脚本语法", true); }
catch (e) { check("首页脚本语法", false, e.message); }

check("工具箱品牌与页标题", page.indexOf("Conium Acid 的工具箱") >= 0 && page.indexOf("<h1>") >= 0);
check("默认皮肤是冰蓝", page.indexOf('data-skin="ark"') >= 0 && ui.indexOf('|| "ark"') >= 0);
check("三套皮肤齐全",
  page.indexOf(':root[data-skin="glass"]') >= 0 && page.indexOf(':root[data-skin="light"]') >= 0 && page.indexOf(':root[data-skin="brutal"]') >= 0);
check("共六套皮肤（含冰蓝/霓虹/终端）",
  ["glass", "light", "brutal", "ark", "neon", "mono"].every((s) =>
    page.indexOf(':root[data-skin="' + s + '"]') >= 0 && page.indexOf('data-skin-set="' + s + '"') >= 0) &&
  ui.indexOf('"ark", "neon", "mono"') >= 0);
check("冰蓝皮肤使用浅底、直角及蓝色选中态",
  /:root\[data-skin="ark"\]\{[^}]*--bg:#eaf2ff/.test(page) &&
  /:root\[data-skin="ark"\]\{[^}]*--radius:0px/.test(page) &&
  /:root\[data-skin="ark"\]\{[^}]*--chip-on-bg:#1859df/.test(page) &&
  page.indexOf('class="masthead"') >= 0);
check("站内链接使用原生过渡，无点击延时", page.includes("@view-transition{navigation:auto}") && !ui.includes("dsh-leaving"));
check("终端皮肤：等宽字体",
  page.indexOf(':root[data-skin="mono"] body{font-family:ui-monospace') >= 0);

check("十一张入口卡片", (page.match(/class="pick"/g) || []).length === 11, "找到 " + (page.match(/class="pick"/g) || []).length + " 张");
check("入口指向矩阵计算器", page.indexOf('href="algebra.html"') >= 0);
check("计算概览在概率后继续扩展",["stats","equation","sequence","plane"].every((id,i,all)=>page.indexOf('class="pick" href="'+id+'.html"')>(i?page.indexOf('class="pick" href="'+all[i-1]+'.html"'):0)));
check("入口指向空间几何", page.includes('class="pick" href="space.html"') && page.includes('>空间几何<'));
check("入口指向线性变换", page.indexOf('href="transform.html"') >= 0);
check("入口指向极限页", page.indexOf('href="limits.html"') >= 0);
check("入口指向微分页", page.indexOf('href="deriv.html"') >= 0);
check("入口指向积分页", page.indexOf('href="integral.html"') >= 0);
check("入口指向图像页", page.indexOf('href="graph.html"') >= 0);
check("入口指向概率页", page.indexOf('href="stats.html"') >= 0);
check("卡片标题齐全",
  page.indexOf(">矩阵计算器<") >= 0 && page.indexOf(">线性变换 T(x) = Ax<") >= 0 &&
  page.indexOf(">极限<") >= 0 && page.indexOf(">微分<") >= 0 && page.indexOf(">积分<") >= 0 &&
  page.indexOf(">函数图像<") >= 0 && page.indexOf(">概率 · 分布列<") >= 0);
const sub = page.split('id="mathNav"')[1].split('</nav>')[0];
check("计算器主、副栏标明当前位置",page.includes('aria-current="page">计算<span')&&sub.includes('aria-current="page"><span class="long">计算概览'));
check("副栏 11 个数学工具入口",["algebra","limits","deriv","integral","space","graph","stats","transform","equation","sequence","plane"].every(id=>sub.includes('href="'+id+'.html"')));
const ver = JSON.parse(readFileSync(join(root, "src", "version.json"), "utf8"));
check("显示版本号与更新时间",
  page.indexOf("V" + ver.version) >= 0 && page.indexOf(ver.updated) >= 0 && page.indexOf("__VERSION__") < 0);
check("版本号格式正确", /^\d+\.\d+$/.test(ver.version) && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(ver.updated),
  ver.version + " / " + ver.updated);
check("页脚说明了数据不上传，并注明计数器只统计访问量", page.indexOf("不上传计算内容") >= 0 && page.indexOf("计数器") >= 0);

console.log("");
console.log(pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
