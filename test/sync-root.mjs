// Syncs the master pages to the workspace root, rewriting cross-page links
// to the root copy filenames. Run: node test/sync-root.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");        // 线代计算器/
const out = join(root, "..");         // 工作区根目录
// 中文版文件不和站点的 assets 目录并列，内联字体以便单独离线打开。
const font = readFileSync(join(root, "assets", "pugua-sans.woff2")).toString("base64");

const PAGES = [
  { master: "index.html", copy: "蒲瓜的计算器.html", links: { "algebra.html": "线性代数计算器.html", "transform.html": "线性变换演示.html", "limits.html": "极限计算器.html", "deriv.html": "微分计算器.html", "integral.html": "积分计算器.html", "graph.html": "函数图像.html", "stats.html": "概率分布列.html", "calculus.html": "微积分计算器.html" } },
  { master: "algebra.html", copy: "线性代数计算器.html", links: { "index.html": "蒲瓜的计算器.html", "transform.html": "线性变换演示.html", "limits.html": "极限计算器.html", "deriv.html": "微分计算器.html", "integral.html": "积分计算器.html", "graph.html": "函数图像.html", "stats.html": "概率分布列.html" } },
  { master: "transform.html", copy: "线性变换演示.html", links: { "index.html": "蒲瓜的计算器.html", "algebra.html": "线性代数计算器.html", "limits.html": "极限计算器.html", "deriv.html": "微分计算器.html", "integral.html": "积分计算器.html", "graph.html": "函数图像.html", "stats.html": "概率分布列.html" } },
  { master: "limits.html", copy: "极限计算器.html", links: { "index.html": "蒲瓜的计算器.html", "algebra.html": "线性代数计算器.html", "transform.html": "线性变换演示.html", "deriv.html": "微分计算器.html", "integral.html": "积分计算器.html", "graph.html": "函数图像.html", "stats.html": "概率分布列.html" } },
  { master: "deriv.html", copy: "微分计算器.html", links: { "index.html": "蒲瓜的计算器.html", "algebra.html": "线性代数计算器.html", "transform.html": "线性变换演示.html", "limits.html": "极限计算器.html", "integral.html": "积分计算器.html", "graph.html": "函数图像.html", "stats.html": "概率分布列.html" } },
  { master: "integral.html", copy: "积分计算器.html", links: { "index.html": "蒲瓜的计算器.html", "algebra.html": "线性代数计算器.html", "transform.html": "线性变换演示.html", "limits.html": "极限计算器.html", "deriv.html": "微分计算器.html", "graph.html": "函数图像.html", "stats.html": "概率分布列.html" } },
  { master: "graph.html", copy: "函数图像.html", links: { "index.html": "蒲瓜的计算器.html", "algebra.html": "线性代数计算器.html", "transform.html": "线性变换演示.html", "limits.html": "极限计算器.html", "deriv.html": "微分计算器.html", "integral.html": "积分计算器.html", "stats.html": "概率分布列.html" } },
  { master: "stats.html", copy: "概率分布列.html", links: { "index.html": "蒲瓜的计算器.html", "algebra.html": "线性代数计算器.html", "transform.html": "线性变换演示.html", "limits.html": "极限计算器.html", "deriv.html": "微分计算器.html", "integral.html": "积分计算器.html", "graph.html": "函数图像.html" } },
  { master: "calculus.html", copy: "微积分计算器.html", links: { "index.html": "蒲瓜的计算器.html", "limits.html": "极限计算器.html", "deriv.html": "微分计算器.html", "integral.html": "积分计算器.html" } },
];

let done = 0, skip = 0;
for (const p of PAGES) {
  let html;
  try {
    html = readFileSync(join(root, p.master), "utf8");
  } catch (e) {
    console.log("skip  " + p.master + "（还没有这个页面）");
    skip++;
    continue;
  }
  let text = html.replace('url("assets/pugua-sans.woff2")', 'url("data:font/woff2;base64,' + font + '")');
  for (const [from, to] of Object.entries(p.links)) {
    text = text.split('href="' + from + '"').join('href="' + to + '"');
    // 微积分三页的导航链接来自内联 NAV 配置。
    text = text.split('href: "' + from + '"').join('href: "' + to + '"');
  }
  writeFileSync(join(out, p.copy), text);
  console.log("wrote " + p.copy + "  " + Math.round(text.length / 1024) + " KB");
  done++;
}
console.log(done + " 份已同步" + (skip ? "，" + skip + " 份跳过" : "") + " → " + out);
