// PS 增强回归：默认字体/字体记忆/静默预载、全屏状态、统一动效与构建产物结构。
// 只做静态与构建后结构检查；真实浏览器行为见 test/ps-browser-smoke.mjs。
// 运行：& 'C:\Program Files\nodejs\node.exe' test/check-ps-enhancements.mjs
// 构建：& 'C:\Program Files\nodejs\node.exe' test/build-home.mjs
// 注意：test/build-tools.mjs 只导出 buildTools，直接执行不会构建；当前仓库由 build-home.mjs 调用它。
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import assert from "node:assert/strict";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const read = rel => readFileSync(join(root, rel), "utf8");

const psJs = read("src/utility/ps-tool.js");
const psHtml = read("src/utility/ps.html");
const psCss = read("src/ps.css");
const builtHtml = read("tools-ps.html");

let passed = 0;
let failed = 0;
const failures = [];

function test(name, fn) {
  try {
    fn();
    passed++;
  } catch (error) {
    failed++;
    failures.push({ name, message: error?.message || String(error) });
    console.error("FAIL", name, error?.message || error);
  }
}

function lineOf(text, needle) {
  const index = text.indexOf(needle);
  if (index < 0) return -1;
  return text.slice(0, index).split("\n").length;
}

function blockBetween(text, start, ends) {
  const startIndex = text.indexOf(start);
  assert.ok(startIndex >= 0, `缺少代码块起点：${start}`);
  let endIndex = text.length;
  for (const end of ends) {
    const i = text.indexOf(end, startIndex + start.length);
    if (i >= 0) endIndex = Math.min(endIndex, i);
  }
  return text.slice(startIndex, endIndex);
}

function cssRules(css, selectorFragment) {
  const escaped = selectorFragment.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`([^{}]*${escaped}[^{}]*)\\{([^}]*)\\}`, "g");
  const rules = [];
  let match;
  while ((match = re.exec(css))) {
    rules.push({ selector: match[1], body: match[2], raw: match[0] });
  }
  return rules;
}

function assertAnimation(css, selectorFragment, animationName) {
  const rules = cssRules(css, selectorFragment);
  assert.ok(rules.length, `CSS 中缺少选择器：${selectorFragment}`);
  const rule = rules.find(item => new RegExp(`animation[^;]*${animationName}`).test(item.body));
  assert.ok(rule, `${selectorFragment} 未使用 ${animationName}；匹配规则：${rules.map(r => r.raw.slice(0, 180)).join(" | ")}`);
  return rule;
}

// ---------- 默认字体、推荐标签与记忆 ----------
test("默认字体常量、初始 toolOpts 与本地存储键", () => {
  assert.match(psJs, /const DEFAULT_TEXT_FONT="HarmonyOS Sans SC",FALLBACK_TEXT_FONT="Microsoft YaHei",FONT_LAST_KEY="ps-text-last-font-v1"/);
  assert.match(psJs, /textFont:DEFAULT_TEXT_FONT/);
});

test("HarmonyOS Sans SC 被标记为推荐字体并渲染推荐标签", () => {
  assert.match(psJs, /\{family:"HarmonyOS Sans SC",recommended:true/);
  assert.match(psJs, /const recTag=f\.recommended\?`<span class="tag tag-rec"[^>]*>推荐<\/span>`:""/);
  assert.match(psCss, /\.ps-font-item \.tag\.tag-rec\{[^}]*\}/);
  assert.match(psHtml, /id="ps-font-pop"/);
});

test("默认字体静默预载：不弹确认、失败不打扰、初始化和联网时调度", () => {
  assert.match(psJs, /function preloadDefaultFont\(\)\{[\s\S]*?ensureBuiltinFont\(DEFAULT_TEXT_FONT,"400",false,\{skipConfirm:true,quietError:true\}\)/);
  assert.match(psJs, /if\(!skipConfirm\)\{[\s\S]*?confirmBuiltinFontDownload/);
  assert.match(psJs, /settleBuiltinDownload\(key,def,w,"done",!!opts\.quietError\)/);
  assert.match(psJs, /if\(need\.family===DEFAULT_TEXT_FONT\)\{preloadDefaultFont\(\);continue\}/);
  assert.match(psJs, /if\(toolOpts\.textFont===DEFAULT_TEXT_FONT\)scheduleDefaultFontPreload\(350\)/);
  assert.match(psJs, /addEventListener\("online"[\s\S]*?preloadDefaultFont\(\)/);
});

test("上次字体仅在有效时恢复，并在提交选择时持久化", () => {
  const restoreBlock = blockBetween(
    psJs,
    "// 记住用户上次选用的字体",
    ["function saveFontMeta", "function bufToB64"]
  );
  assert.match(restoreBlock, /const last=localStorage\.getItem\(FONT_LAST_KEY\)/);
  assert.match(restoreBlock, /BUILTIN_FONTS\.includes\(last\)|builtinWebFontDef\(last\)|importedFonts\.some|findOptionalFont\(\[last\]\)/);
  assert.match(restoreBlock, /toolOpts\.textFont=last/);

  const applyBlock = blockBetween(psJs, "function applyFontChoice", ["function filteredFonts"]);
  assert.match(applyBlock, /if\(commit\)\{try\{localStorage\.setItem\(FONT_LAST_KEY,family\)\}catch\{\}\}/);
});

// ---------- 全屏 ----------
test("右上角按钮初始语义和浏览器 Fullscreen API 接入", () => {
  assert.match(psHtml, /<button[^>]*id="ps-immerse-btn"[^>]*title="全屏 \(F11\)"[^>]*aria-label="切换全屏"[^>]*aria-pressed="false"/);
  assert.match(psJs, /async function toggleFullscreen\(\)\{[\s\S]*?document\.fullscreenElement[\s\S]*?document\.exitFullscreen\(\)[\s\S]*?document\.documentElement\.requestFullscreen\(\)/);
  assert.match(psJs, /function syncFullscreenButton\(\)\{[\s\S]*?btn\.setAttribute\("aria-pressed",String\(on\)\)[\s\S]*?btn\.title=on\?"退出全屏 \(Esc\)":"全屏 \(F11\)"/);
  assert.match(psJs, /document\.addEventListener\("fullscreenchange",syncFullscreenButton\)/);
  assert.ok(psJs.includes('$("ps-immerse-btn").onclick=toggleFullscreen'));
});

test("全屏菜单项存在且标注 F11（当前位于视图菜单）", () => {
  const viewBlock = blockBetween(psJs, 'if(key==="view")return [', ["if(key===\"window\")return ["]);
  assert.match(viewBlock, /\{label:"全屏",kbd:"F11",checked:!!document\.fullscreenElement,run:toggleFullscreen\}/);
});

test("全屏菜单项只出现在「视图」菜单", () => {
  const windowBlock = blockBetween(psJs, 'if(key==="window")return [', ['if(key==="help")return [', 'if(key==="help"']);
  assert.doesNotMatch(windowBlock, /\{label:"全屏",kbd:"F11"/,
    "全屏菜单项不应重复出现在 window 菜单；当前设计放在视图菜单。");
});

// ---------- 动效 ----------
test("统一关键帧齐全", () => {
  for (const name of ["psPopIn", "psDialogIn", "psVeilIn", "psToastIn", "psPaneIn"]) {
    assert.match(psCss, new RegExp(`@keyframes ${name}\\{`), `缺少 @keyframes ${name}`);
  }
});

test("弹层/菜单/字体选择器/工具飞出/画笔弹层使用 psPopIn", () => {
  const rule = assertAnimation(psCss, ".ps-pop:not([hidden])", "psPopIn");
  for (const selector of [
    ".ps-pop:not([hidden])",
    ".ps-menu-drop:not([hidden])",
    ".ps-submenu-drop:not([hidden])",
    ".ps-font-pop:not([hidden])",
    ".ps-tool-flyout:not([hidden])",
    ".ps-brush-pop:not([hidden])"
  ]) {
    assert.ok(rule.selector.includes(selector), `合并动画选择器缺少 ${selector}`);
  }
});

test("模态框、遮罩和 Toast 使用指定动效", () => {
  assertAnimation(psCss, ".ps-modal[open]", "psDialogIn");
  assertAnimation(psCss, ".ps-modal[open]::backdrop", "psVeilIn");
  assertAnimation(psCss, ".ps-toast:not([hidden])", "psToastIn");
});

test("面板切换使用 psPaneIn", () => {
  // 关键帧已定义，但基线 CSS 没有把它绑定到任何 pane；这是验收范围内的实现缺口。
  const paneRule = psCss.match(/([^{}]*\.ps-(?:side-)?pane[^{}]*)\{[^}]*animation[^;]*psPaneIn/);
  assert.ok(paneRule, "未找到 .ps-pane/.ps-side-pane 的 psPaneIn 绑定；建议在 src/ps.css 约 1352 行动画选择器中加入 .ps-side-pane:not([hidden])（或实际面板容器选择器）。");
});

test("prefers-reduced-motion 下禁用新增动画和过渡", () => {
  const mediaIndex = psCss.lastIndexOf("@media (prefers-reduced-motion: reduce)");
  assert.ok(mediaIndex >= 0, "缺少 prefers-reduced-motion 媒体查询");
  const reduced = psCss.slice(mediaIndex);
  for (const selector of [
    ".ps-pop:not([hidden])",
    ".ps-menu-drop:not([hidden])",
    ".ps-font-pop:not([hidden])",
    ".ps-modal[open]",
    ".ps-modal[open]::backdrop",
    ".ps-toast:not([hidden])"
  ]) {
    assert.ok(reduced.includes(selector), `reduced-motion 缺少 ${selector}`);
  }
  assert.match(reduced, /animation:none!important/);
  assert.match(reduced, /transition:none!important/);
});

// ---------- 构建产物 ----------
test("构建后的 tools-ps.html 包含本次 PS 增强结构", () => {
  for (const marker of [
    'id="ps-immerse-btn"',
    "ps-text-last-font-v1",
    "scheduleDefaultFontPreload",
    "syncFullscreenButton",
    "psPopIn",
    "tag-rec",
    "HarmonyOS Sans SC"
  ]) {
    assert.ok(builtHtml.includes(marker), `构建产物缺少 ${marker}；请先构建 tools-ps.html`);
  }
  assert.match(builtHtml, /id="ps-immerse-btn"[^>]*aria-pressed="false"/);
});

// ---------- 首选项弹窗布局 ----------
test("首选项弹窗保持左导航右内容的两栏布局，不被通用 .ps-modal-body 覆盖为纵向", () => {
  const rules = cssRules(psCss, ".ps-pref-body");
  const rowRule = rules.find(item => /flex-direction:\s*row/.test(item.body));
  assert.ok(rowRule, "首选项主体缺少 flex-direction:row");
  assert.ok(/\.ps-modal\s*>\s*\.ps-modal-body\.ps-pref-body/.test(rowRule.selector), "首选项主体需要更高优先级，避免被后面的 .ps-modal-body 覆盖");
  assert.match(builtHtml, /\.ps-modal > \.ps-modal-body\.ps-pref-body\{[^}]*flex-direction:row/);
});

// ---------- 图层吸附（含内部孔洞） ----------
test("图层吸附特征按有效透明度计算外框，并把内部透明孔洞边缘与中心加入对齐线", () => {
  assert.match(psJs, /function layerSnapProfile\(l\)\{/);
  assert.match(psJs, /if\(src\.mask&&src\.mask\.width===cw&&src\.mask\.height===ch\)/);
  assert.match(psJs, /if\(mimg\)a=a\*mimg\.data\[di\]\/255/);
  assert.match(psJs, /holes\.push\(\{x:src\.x\+rx0\+lx/);
  assert.match(psJs, /for\(const h of profile\.holes\)\{[\s\S]*?xs\.push\(h\.x,h\.x\+h\.w\/2,h\.x\+h\.w\)[\s\S]*?ys\.push\(h\.y,h\.y\+h\.h\/2,h\.y\+h\.h\)/);
  assert.match(psJs, /function collectSnapTargets\(excludeLayerId,opts=\{\}\)\{/);
});

test("裁剪、选框、形状、参考线、选区与选区像素移动均接入吸附并支持 Ctrl/Cmd 临时关闭", () => {
  assert.match(psJs, /collectSnapTargets\(null,\{allLayers:true\}\)/);
  assert.match(psJs, /resizeCropFrame\(action,mode,pt,e\.altKey,canSnap\?tg:null,thr\)/);
  assert.match(psJs, /function resizeCropFrame[\s\S]*?cropSnapEdge\(x,"v",threshold,targets\)[\s\S]*?cropSnapEdge\(y,"h",threshold,targets\)/);
  assert.match(psJs, /for\(const off of \[0,st\.w\/2,st\.w\]\)/);
  assert.match(psJs, /function snapPoint\(x,y,targets,disableSnap\)/);
  assert.match(psJs, /type:"select",sx:sp\.x,sy:sp\.y[\s\S]*?snapTargets:snapT/);
  assert.match(psJs, /action\.type==="shape"\)\{[\s\S]*?snapPoint\(ex,ey,action\.snapTargets,false\)/);
  assert.match(psJs, /if\(action\.snapBounds\)\{[\s\S]*?snapBox\(action\.snapBounds\.x\+dx/);
  assert.match(psJs, /action\.type==="guide"\)\{[\s\S]*?cropSnapEdge\(pos/);
  assert.ok(builtHtml.includes("layerSnapProfile"), "构建产物缺少 layerSnapProfile");
  assert.ok(builtHtml.includes("cropSnapEdge(x,\"v\",threshold,targets)")&&builtHtml.includes("cropSnapEdge(y,\"h\",threshold,targets)"), "构建产物缺少裁剪吸附逻辑");
});

test("PS 脚本源码可被 JS 解析（不执行浏览器 API）", () => {
  // 仅语法解析；IIFE 内部的 document 访问不会在 new Function 构造时执行。
  new Function(psJs);
});

function finish() {
  console.log(`${passed} passed, ${failed} failed`);
  if (failed) {
    console.log("\n失败项：");
    for (const item of failures) console.log(`- ${item.name}: ${item.message}`);
  }
  process.exitCode = failed ? 1 : 0;
}

finish();
