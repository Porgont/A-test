// PS 增强浏览器深度冒烟（Playwright + 本机 Edge）。
//
// 运行方式（Node 24；仓库未把 Playwright 列为长期依赖，避免影响 check-all）：
//   1. 先构建：& 'C:\Program Files\nodejs\node.exe' test/build-home.mjs
//      （test/build-tools.mjs 仅导出 buildTools，直接执行不会构建。）
//   2. 任选一种：
//      a. 临时安装到系统目录后指定模块：
//         npm install playwright@1.66.1 --prefix "$env:TEMP\qa-playwright-runner"
//         $env:PLAYWRIGHT_MODULE="$env:TEMP\qa-playwright-runner\node_modules\playwright\index.mjs"
//         & 'C:\Program Files\nodejs\node.exe' test/ps-browser-smoke.mjs
//      b. 若当前目录已安装 playwright：
//         & 'C:\Program Files\nodejs\node.exe' test/ps-browser-smoke.mjs
//      c. 也可先启动 serve.mjs，再传 --url http://127.0.0.1:8080/tools-ps.html
//
// 脚本默认使用 file:// 打开根目录构建产物；截图写入系统临时目录，不向仓库提交。
// 真实浏览器全屏在 headless/无授权环境不可用，因此使用 requestFullscreen/exitFullscreen
// 与 fullscreenElement mock 验证调用链和状态同步；真实 Esc 退出需在有全屏权限的 Edge 中人工复核。
import { readFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const args = process.argv.slice(2);
const argValue = name => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : "";
};
const url = argValue("--url") || pathToFileURL(join(root, "tools-ps.html")).href;
const headed = args.includes("--headed");
const shotDir = resolve(argValue("--shot-dir") || join(tmpdir(), "ps-qa-evidence"));
await mkdir(shotDir, { recursive: true });

let passed = 0;
let failed = 0;
let skipped = 0;
const failures = [];
const notes = [];

async function check(name, fn) {
  try {
    await fn();
    passed++;
    console.log("PASS", name);
  } catch (error) {
    failed++;
    failures.push({ name, message: error?.message || String(error) });
    console.error("FAIL", name, error?.message || error);
  }
}

function skip(name, reason) {
  skipped++;
  console.log("SKIP", name, "-", reason);
}

async function loadPlaywright() {
  const candidates = [
    process.env.PLAYWRIGHT_MODULE,
    "playwright",
    join(tmpdir(), "qa-playwright-runner", "node_modules", "playwright", "index.mjs")
  ].filter(Boolean);
  let lastError;
  for (const spec of candidates) {
    try {
      if (spec === "playwright") return await import(spec);
      return await import(pathToFileURL(resolve(spec)).href);
    } catch (error) {
      lastError = error;
    }
  }
  throw new Error(
    "无法加载 playwright。请在可解析 playwright 的环境运行，或设置 PLAYWRIGHT_MODULE 指向 playwright/index.mjs。\n" +
    (lastError?.message || "")
  );
}

const isNetworkNoise = text => /font|fonts\.|githubusercontent|jsdelivr|raw\.github|net::|ERR_|Failed to load resource|favicon|下载失败|字体下载/i.test(String(text || ""));

async function createDocument(page) {
  await page.click("#ps-new-btn");
  await page.waitForSelector("#ps-new-dialog[open]", { timeout: 5000 });
  await page.click("#ps-new-confirm");
  await page.waitForSelector("#ps-new-dialog", { state: "hidden", timeout: 5000 });
  await page.waitForSelector(".ps-doc-tab", { timeout: 5000 });
}

async function createText(page) {
  await page.click('[data-tool="text"]');
  const box = await page.locator("#ps-canvas-area").boundingBox();
  if (!box) throw new Error("找不到 #ps-canvas-area");
  await page.mouse.move(box.x + Math.min(240, box.width / 3), box.y + Math.min(180, box.height / 3));
  await page.mouse.down();
  await page.mouse.move(
    box.x + Math.min(430, box.width / 2),
    box.y + Math.min(245, box.height / 2),
    { steps: 6 }
  );
  await page.mouse.up();
  await page.waitForSelector("#ps-text-float:not([hidden])", { timeout: 5000 });
  await page.keyboard.type("QA 字体");
  await page.waitForFunction(() => {
    const el = document.querySelector("#ps-tf-font");
    return el && el.textContent.trim().length > 0;
  }, { timeout: 5000 });
}

async function openFontPicker(page) {
  await page.click("#ps-tf-font");
  await page.waitForSelector("#ps-font-pop:not([hidden])", { timeout: 5000 });
}

async function closeFontPicker(page) {
  const pop = page.locator("#ps-font-pop");
  if (await pop.isVisible().catch(() => false)) {
    await page.click("#ps-tf-font");
    await page.waitForSelector("#ps-font-pop", { state: "hidden", timeout: 5000 });
  }
}

let playwright;
try {
  playwright = await loadPlaywright();
} catch (error) {
  console.error(error.message);
  process.exit(2);
}

const browser = await playwright.chromium.launch({
  channel: "msedge",
  headless: !headed,
  args: ["--allow-file-access-from-files", "--disable-background-networking"]
});

try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true
  });
  const page = await context.newPage();
  const consoleErrors = [];
  const networkNoise = [];
  const failedRequests = [];

  page.on("console", msg => {
    if (msg.type() !== "error") return;
    const text = msg.text();
    if (isNetworkNoise(text)) networkNoise.push(text);
    else consoleErrors.push(text);
  });
  page.on("pageerror", error => {
    const text = error?.stack || error?.message || String(error);
    if (isNetworkNoise(text)) networkNoise.push(text);
    else consoleErrors.push(text);
  });
  page.on("requestfailed", request => {
    const text = `${request.url()} ${request.failure()?.errorText || ""}`;
    if (isNetworkNoise(text)) networkNoise.push(text);
    else failedRequests.push(text);
  });

  // 用本机 Arial 作为合法 TTF 响应，验证默认字体静默下载 HUD 与 FontFace 注册；
  // 若本机没有 Arial，则不伪造成功，只记录外部字体网络限制。
  const arialPath = "C:\\Windows\\Fonts\\arial.ttf";
  let fontRoute = null;
  if (existsSync(arialPath)) {
    const fontBuffer = await readFile(arialPath);
    await page.route(/HarmonyOS_Sans_SC_Regular\.ttf/, async route => {
      await new Promise(resolve => setTimeout(resolve, 700));
      await route.fulfill({
        status: 200,
        contentType: "font/ttf",
        headers: { "Access-Control-Allow-Origin": "*" },
        body: fontBuffer
      });
    });
    fontRoute = "local-arial-fulfill";
  }

  await page.goto(url, { waitUntil: "load", timeout: 30000 });
  await page.waitForSelector("#ps-app", { timeout: 10000 });

  if (url.startsWith("file:")) {
    await check("离线启动仅使用本机字体缓存，无自动下载或错误卡片", async () => {
      await page.waitForTimeout(850);
      if (await page.locator("#ps-font-dl:visible, #ps-confirm-dialog[open]").count()) throw new Error("离线预载出现提示");
      if (await page.evaluate(() => performance.getEntriesByType("resource").some(x=>/HarmonyOS_Sans_SC_Regular/.test(x.name)))) throw new Error("离线预载发起了网络请求");
    });
    if (fontRoute) {
      // 单独模拟本站 HTTP 页面以保留网页字体预载测试，测试全程不访问公网。
      const html = await readFile(fileURLToPath(url));
      await page.route("https://ps-font.test/tools-ps.html", route => route.fulfill({contentType:"text/html; charset=utf-8",body:html}));
      await page.goto("https://ps-font.test/tools-ps.html", {waitUntil:"domcontentloaded"});
    }
  }
  await check("网页默认字体静默预载：不弹确认框，下载 HUD 可出现并完成", async () => {
    if (fontRoute) await page.locator("#ps-font-dl").waitFor({state:"visible",timeout:8000});
    else await page.waitForTimeout(800);
    const confirmOpen = await page.locator("#ps-confirm-dialog[open]").count();
    if (confirmOpen) throw new Error("默认字体预载弹出了下载确认对话框");

    if (!fontRoute) {
      skip("默认字体下载 HUD", "未找到 C:\\Windows\\Fonts\\arial.ttf，且外网字体下载未做确定性 mock；已验证无确认框。");
      return;
    }

    const hud = page.locator("#ps-font-dl");
    await hud.waitFor({ state: "visible", timeout: 8000 });
    const hudText = (await hud.innerText()).replace(/\s+/g, " ").trim();
    if (!/HarmonyOS Sans SC|下载|%/.test(hudText)) throw new Error(`下载 HUD 文案异常：${hudText}`);
    await page.screenshot({ path: join(shotDir, "01-font-download-hud.png") });
    await hud.waitFor({ state: "hidden", timeout: 12000 });
    notes.push(`字体 HUD 最终文案/状态：${hudText}`);
    if(!await page.evaluate(()=>[...document.fonts].some(face=>face.family.includes("HarmonyOS Sans SC")&&face.status==="loaded")))throw new Error("成功下载后没有可用的字体");
  });
  if (page.url()!==url && url.startsWith("file:")) await page.goto(url,{waitUntil:"load"});

  await check("新建文档后文字工具默认字体为 HarmonyOS Sans SC", async () => {
    await createDocument(page);
    await createText(page);
    const font = (await page.locator("#ps-tf-font").innerText()).trim();
    if (font !== "HarmonyOS Sans SC") throw new Error(`实际字体为 ${font}`);
    const selectValue = (await page.locator("#ps-prop-font").textContent()).trim();
    if (selectValue !== "HarmonyOS Sans SC") throw new Error(`属性字体下拉为 ${selectValue}`);
  });

  await check("字体选择器中 HarmonyOS Sans SC 带推荐标签", async () => {
    await openFontPicker(page);
    const row = page.locator('#ps-font-list .ps-font-item[data-family="HarmonyOS Sans SC"]');
    await row.waitFor({ timeout: 5000 });
    const tag = row.locator(".tag-rec");
    await tag.waitFor({ state: "visible", timeout: 3000 });
    if ((await tag.innerText()).trim() !== "推荐") throw new Error("推荐标签文案不是「推荐」");
    await page.screenshot({ path: join(shotDir, "02-font-recommend.png") });
    await closeFontPicker(page);
  });

  await check("选择系统字体后写入 localStorage 并在刷新/新建文字后保持", async () => {
    await openFontPicker(page);
    const msRow = page.locator('#ps-font-list .ps-font-item[data-family="Microsoft YaHei"]');
    await msRow.waitFor({ timeout: 5000 });
    await msRow.click();
    await page.waitForFunction(
      () => localStorage.getItem("ps-text-last-font-v1") === "Microsoft YaHei",
      { timeout: 5000 }
    );
    await closeFontPicker(page);

    await page.reload({ waitUntil: "load" });
    await page.waitForSelector("#ps-app", { timeout: 10000 });
    await createDocument(page);
    await createText(page);
    const font = (await page.locator("#ps-tf-font").innerText()).trim();
    if (font !== "Microsoft YaHei") throw new Error(`刷新后实际字体为 ${font}`);
  });

  await check("无效 localStorage 字体会回退到 HarmonyOS Sans SC", async () => {
    await page.evaluate(() => localStorage.setItem("ps-text-last-font-v1", "__QA_INVALID_FONT__"));
    await page.reload({ waitUntil: "load" });
    await page.waitForSelector("#ps-app", { timeout: 10000 });
    await createDocument(page);
    await createText(page);
    const font = (await page.locator("#ps-tf-font").innerText()).trim();
    if (font !== "HarmonyOS Sans SC") throw new Error(`无效值未回退，实际为 ${font}`);
    const persistedInvalid = await page.evaluate(() => localStorage.getItem("ps-text-last-font-v1"));
    if (persistedInvalid === "__QA_INVALID_FONT__") throw new Error("无效字体键仍在本地缓存中");
  });

  await check("核心交互冒烟：切换工具、打开导出弹窗、切换主题", async () => {
    for (const tool of ["move", "brush", "text"]) {
      await page.click(`[data-tool="${tool}"]`);
      await page.waitForFunction(
        t => document.querySelector(`[data-tool="${t}"]`)?.getAttribute("aria-pressed") === "true",
        tool,
        { timeout: 3000 }
      );
    }

    await page.click("#ps-export-btn");
    await page.waitForSelector("#ps-export-as-dialog[open]", { timeout: 5000 });
    await page.screenshot({ path: join(shotDir, "03-export-dialog.png") });
    await page.click('#ps-export-as-dialog [data-close-expas]');
    await page.waitForSelector("#ps-export-as-dialog", { state: "hidden", timeout: 5000 });

    const before = await page.locator("html").getAttribute("data-ps-theme");
    await page.click("#ps-theme-btn");
    await page.waitForTimeout(250);
    const after = await page.locator("html").getAttribute("data-ps-theme");
    if (before === after) throw new Error("主题切换未改变 data-ps-theme");
    await page.screenshot({ path: join(shotDir, "04-light-theme.png") });
  });

  await check("基础动效实际生效：菜单/字体弹层/模态/Toast", async () => {
    await page.click('button[data-menu="view"]');
    await page.waitForSelector(".ps-menu-drop:not([hidden])", { timeout: 5000 });
    const menuAnim = await page.$eval(".ps-menu-drop", el => getComputedStyle(el).animationName);
    if (menuAnim !== "psPopIn") throw new Error(`菜单 animation-name=${menuAnim}`);
    await page.click('button[data-menu="view"]');

    await createText(page).catch(() => {});
    await openFontPicker(page);
    const fontAnim = await page.$eval("#ps-font-pop", el => getComputedStyle(el).animationName);
    if (fontAnim !== "psPopIn") throw new Error(`字体弹层 animation-name=${fontAnim}`);
    await closeFontPicker(page);

    await page.click("#ps-export-btn");
    await page.waitForSelector("#ps-export-as-dialog[open]", { timeout: 5000 });
    const modalAnim = await page.$eval("#ps-export-as-dialog", el => getComputedStyle(el).animationName);
    const backdropAnim = await page.$eval("#ps-export-as-dialog", el => getComputedStyle(el, "::backdrop").animationName);
    if (modalAnim !== "psDialogIn") throw new Error(`模态 animation-name=${modalAnim}`);
    if (backdropAnim !== "psVeilIn") throw new Error(`遮罩 animation-name=${backdropAnim}`);
    await page.click('#ps-export-as-dialog [data-close-expas]');

    await page.click("#ps-theme-btn");
    await page.waitForSelector("#ps-toast:not([hidden])", { timeout: 5000 });
    const toastAnim = await page.$eval("#ps-toast", el => getComputedStyle(el).animationName);
    if (toastAnim !== "psToastIn") throw new Error(`Toast animation-name=${toastAnim}`);
  });

  await check("面板切换动效使用 psPaneIn（验收项）", async () => {
    await page.click('[data-layer-tab="channels"]');
    await page.waitForSelector("#ps-pane-channels:not([hidden])", { timeout: 5000 });
    const anim = await page.$eval("#ps-pane-channels", el => getComputedStyle(el).animationName);
    if (anim !== "psPaneIn") throw new Error(`面板 animation-name=${anim}；psPaneIn 关键帧未绑定到 .ps-side-pane`);
  });

  await check("无未分类控制台错误/页面异常（外部字体与网络失败已过滤）", async () => {
    if (consoleErrors.length) throw new Error(consoleErrors.join("\n"));
    if (failedRequests.length) throw new Error(failedRequests.join("\n"));
  });

  await context.close();

  // 全屏 mock：真实 headless Edge 通常不授予全屏权限。
  const fsContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await fsContext.addInitScript(() => {
    window.__qaFsCalls = [];
    let current = null;
    Object.defineProperty(Document.prototype, "fullscreenElement", {
      configurable: true,
      get() { return current; }
    });
    Element.prototype.requestFullscreen = async function requestFullscreen() {
      window.__qaFsCalls.push("request");
      current = this;
      document.dispatchEvent(new Event("fullscreenchange"));
      return undefined;
    };
    document.exitFullscreen = async function exitFullscreen() {
      window.__qaFsCalls.push("exit");
      current = null;
      document.dispatchEvent(new Event("fullscreenchange"));
      return undefined;
    };
  });
  const fsPage = await fsContext.newPage();
  await fsPage.goto(url, { waitUntil: "load" });
  await fsPage.waitForSelector("#ps-app");

  await check("右上角按钮调用 requestFullscreen 并同步 aria/title", async () => {
    await fsPage.click("#ps-immerse-btn");
    await fsPage.waitForFunction(() => document.fullscreenElement === document.documentElement);
    const state = await fsPage.evaluate(() => ({
      pressed: document.querySelector("#ps-immerse-btn").getAttribute("aria-pressed"),
      title: document.querySelector("#ps-immerse-btn").title,
      label: document.querySelector("#ps-immerse-btn").getAttribute("aria-label"),
      isOn: document.querySelector("#ps-immerse-btn").classList.contains("is-on"),
      calls: window.__qaFsCalls
    }));
    if (state.pressed !== "true" || !state.title.includes("退出全屏") || state.label !== "退出全屏" || !state.isOn) {
      throw new Error(JSON.stringify(state));
    }
    if (!state.calls.includes("request")) throw new Error("未记录 requestFullscreen 调用");
    await fsPage.screenshot({ path: join(shotDir, "05-fullscreen-mock.png") });
  });

  await check("再次点击/退出后按钮状态恢复", async () => {
    await fsPage.click("#ps-immerse-btn");
    await fsPage.waitForFunction(() => document.fullscreenElement === null);
    const state = await fsPage.evaluate(() => ({
      pressed: document.querySelector("#ps-immerse-btn").getAttribute("aria-pressed"),
      title: document.querySelector("#ps-immerse-btn").title,
      label: document.querySelector("#ps-immerse-btn").getAttribute("aria-label"),
      calls: window.__qaFsCalls
    }));
    if (state.pressed !== "false" || !state.title.includes("全屏") || state.label !== "切换全屏") {
      throw new Error(JSON.stringify(state));
    }
    if (!state.calls.includes("exit")) throw new Error("未记录 exitFullscreen 调用");
  });

  await check("视图菜单中的全屏项可触发（当前实现位置）", async () => {
    await fsPage.click('button[data-menu="view"]');
    await fsPage.waitForSelector(".ps-menu-drop:not([hidden])");
    const item = fsPage.locator('.ps-menu-drop .ps-menu-item', { hasText: "全屏" });
    await item.waitFor({ state: "visible" });
    const kbd = await item.locator(".m-kbd").innerText().catch(() => "");
    if (kbd.trim() !== "F11") throw new Error(`F11 标识异常：${kbd}`);
    await item.click();
    await fsPage.waitForFunction(() => document.fullscreenElement === document.documentElement);
    await fsPage.keyboard.press("Escape").catch(() => {});
    await fsPage.evaluate(() => document.exitFullscreen()).catch(() => {});
  });

  await fsContext.close();

  // reduced motion：独立上下文。
  const reducedContext = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: "reduce"
  });
  const reducedPage = await reducedContext.newPage();
  await reducedPage.goto(url, { waitUntil: "load" });
  await reducedPage.waitForSelector("#ps-app");

  await check("prefers-reduced-motion 下菜单/模态/Toast 动画禁用", async () => {
    await reducedPage.click('button[data-menu="view"]');
    await reducedPage.waitForSelector(".ps-menu-drop:not([hidden])");
    const menu = await reducedPage.$eval(".ps-menu-drop", el => getComputedStyle(el).animationName);
    if (menu !== "none") throw new Error(`菜单动画未禁用：${menu}`);
    await reducedPage.keyboard.press("Escape").catch(() => {});

    await createDocument(reducedPage);
    await reducedPage.click("#ps-export-btn");
    await reducedPage.waitForSelector("#ps-export-as-dialog[open]");
    const modal = await reducedPage.$eval("#ps-export-as-dialog", el => getComputedStyle(el).animationName);
    const backdrop = await reducedPage.$eval("#ps-export-as-dialog", el => getComputedStyle(el, "::backdrop").animationName);
    if (modal !== "none" || backdrop !== "none") throw new Error(`模态/遮罩动画未禁用：${modal}/${backdrop}`);
    await reducedPage.click('#ps-export-as-dialog [data-close-expas]');

    await reducedPage.click("#ps-theme-btn");
    await reducedPage.waitForSelector("#ps-toast:not([hidden])");
    const toast = await reducedPage.$eval("#ps-toast", el => getComputedStyle(el).animationName);
    if (toast !== "none") throw new Error(`Toast 动画未禁用：${toast}`);
  });

  await reducedContext.close();
} finally {
  await browser.close();
}

console.log("");
console.log(`${passed} passed, ${failed} failed, ${skipped} skipped`);
if (notes.length) {
  console.log("\n记录：");
  for (const note of notes) console.log("- " + note);
}
if (failures.length) {
  console.log("\n失败项：");
  for (const item of failures) console.log(`- ${item.name}: ${item.message}`);
}
console.log(`截图目录：${shotDir}`);
process.exitCode = failed ? 1 : 0;
