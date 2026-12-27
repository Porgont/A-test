// node test/ps-typography-browser.mjs [path/to/tools-ps.html | --url http://localhost:8080/tools-ps.html]
// Use PLAYWRIGHT_MODULE to point at a Playwright installation outside the repository.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { isAbsolute, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const pw = process.env.PLAYWRIGHT_MODULE || process.env.PS_SMART_PW_MODULE || "playwright";
const { chromium } = await import(isAbsolute(pw) ? pathToFileURL(pw).href : pw);
const target = process.argv[2] === "--url" ? process.argv[3] : process.argv[2];
if (process.argv[2] === "--url" && !target) throw new Error("Missing --url value");
const url = !target ? new URL("../tools-ps.html", import.meta.url)
  : /^(https?|file):/i.test(target) ? new URL(target) : pathToFileURL(resolve(target));
const browser = await chromium.launch({ channel: process.env.PS_BROWSER || "msedge", headless: true });
const errors = [];
const report = message => console.log("PASS", message);
const phone = { width: 390, height: 844 };
const landscape = { width: 844, height: 390 };
const desktop = { width: 1440, height: 900 };

async function start(touch) {
  const page = await browser.newPage({
    viewport: touch ? phone : desktop, isMobile: touch, hasTouch: touch,
    deviceScaleFactor: 1, acceptDownloads: true
  });
  page.setDefaultTimeout(5500);
  page.on("pageerror", error => errors.push(error.stack || error.message));
  await page.route(/^https?:/, route => {
    const req = new URL(route.request().url());
    return req.origin === url.origin ? route.continue() : route.abort();
  });
  await page.addInitScript(() => {
    localStorage.setItem("pugua.ps.autosave.enabled", "0");
    window.touchHits = new Set();
    document.addEventListener("pointerdown", e => {
      if (e.isTrusted && e.pointerType === "touch") {
        for (const selector of ["#ps-canvas-area", "#ps-text-float", ".ps-tf-menu", "#ps-font-pop"]) {
          if (e.target.closest(selector)) window.touchHits.add(selector);
        }
      }
    }, true);
  });
  await page.goto(url.href);
  const $ = selector => page.locator(selector);
  const activate = selector => touch ? $(selector).tap() : $(selector).click();
  await activate("#ps-home-new");
  await activate("#ps-new-confirm");
  await activate(".ps-tool[data-tool=text]");
  const display = await $("#ps-display").boundingBox();
  const x = display.x + display.width * .32, y = display.y + display.height * .45;
  if (touch) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
  const bar = $("#ps-text-float"), editor = $(".ps-text-editor textarea");
  await bar.waitFor();
  await page.waitForFunction(() => document.activeElement === document.querySelector(".ps-text-editor textarea"));
  return { page, $, activate, bar, editor };
}

async function assertInsideWorkspace(page) {
  // Wait for the editor's resize debounce and assert that both the type bar and image are usable.
  await page.waitForFunction(() => {
    const rect = selector => document.querySelector(selector).getBoundingClientRect();
    const area = rect("#ps-canvas-area"), bar = rect("#ps-text-float"), canvas = rect("#ps-display");
    return bar.width > 0 && bar.left >= area.left && bar.right <= area.right + 1 &&
      bar.top >= area.top && bar.bottom <= area.bottom + 1 &&
      Math.abs(canvas.x + canvas.width / 2 - (area.x + area.width / 2)) < 30 &&
      Math.abs(canvas.y + canvas.height / 2 - (area.y + area.height / 2)) < 30;
  });
}

async function exportType(page, $, activate) {
  await activate("#ps-export-btn");await activate("#ps-expas-proj-btn");
  await $("#ps-export-fmt").selectOption("project");
  await activate("#ps-export-confirm");
  const download = page.waitForEvent("download");
  await activate("#ps-preflight-dialog [data-pf-go]");
  const project = JSON.parse(await readFile(await (await download).path(), "utf8"));
  return project.layers.find(l => l.textData)?.textData;
}

async function fontScrolling() {
  const { page, $, activate, editor } = await start(false);
  await page.keyboard.insertText("Font 字体");
  await activate("#ps-undo-btn");
  assert.equal(await editor.inputValue(), "");
  assert(await $("#ps-undo-btn").isDisabled());
  await activate("#ps-redo-btn");
  assert.equal(await editor.inputValue(), "Font 字体");
  assert(await editor.evaluate(t => t === document.activeElement));
  await page.keyboard.press("Control+a");
  const list = $("#ps-font-list");
  const origin = () => $("#ps-display").evaluate(el => {
    const r = el.getBoundingClientRect();
    return [r.x, r.y, r.width, r.height];
  });
  const still = await origin();
  for (const picker of ["#ps-font-pick-btn", "#ps-tf-font", "#ps-prop-font"]) {
    await activate(picker);
    await list.hover();
    await page.mouse.wheel(0, 240);
    await page.waitForFunction(() => document.querySelector("#ps-font-list").scrollTop > 100);
    await page.mouse.wheel(0, 3000);
    await page.waitForFunction(() => {
      const l = document.querySelector("#ps-font-list");
      return l.scrollTop + l.clientHeight >= l.scrollHeight - 1;
    });
    await page.mouse.wheel(0, 240);
    await page.mouse.wheel(0, -3000);
    await page.waitForFunction(() => !document.querySelector("#ps-font-list").scrollTop);
    await page.mouse.wheel(0, -240);
    await $("#ps-font-search").hover();
    await page.mouse.wheel(0, 125);
    await page.waitForFunction(() => document.querySelector("#ps-font-list").scrollTop > 20);
    await $("#ps-font-search").fill("Arial");
    assert.equal(await list.evaluate(l => l.scrollTop), 0);
    await $("#ps-font-search").fill("");
    await page.keyboard.press("ArrowUp");
    assert.equal(await list.evaluate(l => l.lastElementChild.classList.contains("is-hi")), true);
    await page.keyboard.press("Escape");
    assert.deepEqual(await origin(), still, "font navigation must not pan the document");
    assert.deepEqual(await editor.evaluate(el => [el.selectionStart, el.selectionEnd]), [0, 7]);
  }
  await page.close();
  report("all three font picker entry points retain selection and scroll without moving the canvas");

  const mobile = await start(true);
  await mobile.activate("#ps-tf-font");
  const phoneList = mobile.$("#ps-font-list");
  await phoneList.waitFor();
  assert(await mobile.$("#ps-font-pop").evaluate(el => document.activeElement===el), "opening does not summon a soft keyboard");
  await mobile.page.waitForFunction(() => document.querySelector("#ps-font-pop").getAnimations().every(a => a.playState !== "running"));
  const box = await phoneList.boundingBox();
  const session = await mobile.page.context().newCDPSession(mobile.page);
  const touch = (type, pct) => session.send("Input.dispatchTouchEvent", {
    type, touchPoints: pct ? [{ x:box.x + box.width / 2, y:box.y + box.height * pct }] : []
  });
  try {
    await touch("touchStart", .86);
    for (let i = 1; i <= 8; i++) {
      await touch("touchMove", .86 - .08*i);
      await mobile.page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)));
    }
    await touch("touchEnd");
    await mobile.page.waitForFunction(() => document.querySelector("#ps-font-list").scrollTop > 30);
    assert.equal(await mobile.$("#ps-font-pop").isVisible(), true);
    report("touch: drag within the font list scrolls it without picking a font");
  } finally {
    await session.detach();
    await mobile.page.close();
  }
}

async function desktopChecks() {
  const { page, $, activate, bar, editor } = await start(false);
  const key = k => page.keyboard.press(k);
  const selection = () => editor.evaluate(el => [el.selectionStart, el.selectionEnd]);
  const layerCount = () => $(".ps-layer-item").count();
  await page.keyboard.insertText("Hello World");
  const box = await $(".ps-text-editor").boundingBox();
  await page.mouse.dblclick(box.x + 20, box.y + box.height / 2);
  assert.deepEqual(await selection(), [0, 5]);
  await activate("[data-tf-pop=style]");
  await activate("[data-tp-preset=caption]");
  await activate("[data-tf-pop=more]");
  await activate("[data-tf-style=underline]");
  await key("Escape");
  await activate("[data-tf-pop=char]");
  await activate("#ps-tp-italic");
  await key("Escape");
  assert.deepEqual(await $("#ps-tf-weight").locator("option").allTextContents(),await $("[data-opt=textWeight]").locator("option").allTextContents());
  await $("#ps-tf-weight").selectOption("700");
  assert.equal(await $("[data-opt=textWeight]").inputValue(),"700");
  await $("[data-opt=textWeight]").selectOption("400");
  assert.equal(await $("#ps-tf-weight").inputValue(),"400");
  await $("#ps-tf-weight").selectOption("700");
  assert.deepEqual(await selection(),[0,5]);
  await $("#ps-tf-color").fill("#b31320");
  await $("#ps-tf-size").fill("32");
  await key("Enter");
  assert.deepEqual(await selection(), [0, 5]);
  assert.equal(await $("[data-opt=textSize]").inputValue(), "32");
  assert.equal(await $("[data-char=size]").inputValue(), "32");
  await key("Control+Enter");

  // Read back persisted character runs. A visually checked checkbox alone cannot prove range formatting.
  const type = await exportType(page, $, activate);
  assert.equal(type.text, "Hello World");
  assert.equal(Number(type.runs[0].weight),700);
  assert.deepEqual(type.runs.map(r => [r.start, r.end, r.size, r.color, r.underline, r.italic]), [
    [0, 5, 32, "#b31320", true, true], [5, 11, 48, "#000000", false, false]
  ]);
  report("range formatting, toolbar synchronization and project read-back");

  await activate("#ps-tf-font");
  await activate('.ps-font-item[data-family="Arial"]');
  assert.equal(await $("#ps-tf-font").innerText(), "Arial");
  await activate("[data-talign=right]");
  assert.equal(await $("[data-tf-align=right]").getAttribute("aria-pressed"), "true");
  await activate("[data-tf-align=center]");
  assert.equal(await $("[data-talign=center]").getAttribute("aria-pressed"), "true");
  await activate(".ps-tool[data-tool=move]");
  await key("Control+z");
  assert.equal(await $("[data-tf-align=right]").getAttribute("aria-pressed"), "true");
  await key("Control+a");
  await bar.waitFor({ state: "hidden" });
  await key("Control+d");
  await bar.waitFor();
  await activate("#ps-xform-btn");
  await bar.waitFor({ state: "hidden" });
  await key("Escape");
  await bar.waitFor();
  report("whole-layer formatting, undo and context switching");

  const grip = $(".ps-tf-drag"), original = await grip.boundingBox();
  await page.mouse.move(original.x + 5, original.y + 8);
  await page.mouse.down();
  await page.mouse.move(original.x - 65, original.y - 152, { steps: 6 });
  await page.mouse.up();
  const moved = await grip.boundingBox();
  assert.ok(moved.x < original.x - 60 && moved.y < original.y - 40);
  await activate("[data-tf-pop=more]");
  await activate("[data-tf-act=pin]");
  const count = await layerCount();
  await $("#ps-layer-list .main-thumb").first().dblclick();
  await editor.waitFor({ state: "attached" });
  assert.deepEqual(await selection(), [0, 11]);
  assert.equal((await grip.boundingBox()).x, moved.x);
  const current = await $(".ps-text-editor").boundingBox();
  await key("Escape");
  await activate(".ps-tool[data-tool=move]");
  await page.mouse.dblclick(current.x + 20, current.y + current.height / 2);
  await editor.waitFor({ state: "attached" });
  assert.equal(await editor.inputValue(), "Hello World");
  assert.equal(await layerCount(), count);
  report("pinning, type thumbnail selection, Move-tool editing without duplicate layers");
  await page.close();
}

async function inputChecks() {
  const { page, $, activate, editor } = await start(false);
  const key = k => page.keyboard.press(k);
  const select = async (a, b = a) => {
    await editor.evaluate((el, [s, e]) => {
      el.setSelectionRange(s, e);
      el.dispatchEvent(new Event("select"));
    }, [a, b]);
  };
  const value = () => editor.inputValue();
  const selection = () => editor.evaluate(el => [el.selectionStart, el.selectionEnd]);
  await page.keyboard.insertText("aaaa");
  await select(1, 3);
  await $("#ps-tf-color").fill("#ff1100");
  await select(0);
  await page.keyboard.insertText("a");
  await key("Control+a");
  await activate("[data-tf-pop=more]");
  await activate("[data-tf-style=italic]");
  await key("Escape");
  await key("Control+z");
  assert.equal(await value(), "aaaaa", "Undo style should not remove a letter");
  await select(2, 4);
  const session = await page.context().newCDPSession(page);
  for (const text of ["n", "ni", "nih", "nihao"]) {
    await session.send("Input.imeSetComposition", { text, selectionStart: text.length, selectionEnd: text.length });
  }
  await session.send("Input.insertText", { text: "你好" });
  assert.equal(await value(), "aa你好a");
  await key("Control+z");
  assert.equal(await value(), "aaaaa");
  assert.deepEqual(await selection(), [2, 4]);
  await key("Control+Shift+z");
  assert.equal(await value(), "aa你好a");
  await key("Control+Enter");
  const type = await exportType(page, $, activate);
  assert.equal(type.text, "aa你好a");
  assert.deepEqual(type.runs.map(r => [r.start, r.end, r.color, r.italic]), [
    [0, 2, "#000000", false], [2, 4, "#ff1100", false], [4, 5, "#000000", false]
  ]);
  report("IME composition, repeated characters and undo/redo restore rich text and selection");

  await $("#ps-layer-list .main-thumb").first().dblclick();
  await editor.waitFor({ state: "attached" });
  const box = await $(".ps-text-editor").boundingBox();
  await key("Escape");
  await page.mouse.click(box.x + 6, box.y + box.height / 2);
  await editor.waitFor({ state: "attached" });
  assert.deepEqual(await selection(), [0, 0]);
  assert.ok(await editor.evaluate(el => document.activeElement === el));
  await key("Control+a");
  assert.deepEqual(await selection(), [0, 5]);
  const font = process.env.PS_TEST_FONT || "C:/Windows/Fonts/arial.ttf";
  if (existsSync(font)) {
    const before = await $("#ps-tf-font").innerText();
    await activate("#ps-tf-font");
    await $("#ps-font-input").setInputFiles(font);
    await page.waitForFunction(name => document.querySelector("#ps-tf-font").innerText !== name, before);
    const imported = await $("#ps-tf-font").innerText();
    await activate("[data-tf-align=right]");
    assert.equal(await $("#ps-tf-font").innerText(), imported);
    assert.equal(await $("#ps-font-pop").isVisible(), false);
    report("local font import survives picker close and alignment change");
  }
  await key("Escape");
  await key("v");
  await activate("[data-tf-pop=more]");
  await activate("[data-tf-act=warp]");
  await activate("#ps-warp-style");
  await activate('[data-warp-style="arc"]');
  await $("#ps-warp-bend").fill("-45");
  await $("#ps-warp-bend").blur();
  assert.equal(parseFloat(await $("#ps-warp-bend").inputValue()), -45);
  await activate("#ps-undo-btn");
  assert.equal(parseFloat(await $("#ps-warp-bend").inputValue()), 50);
  await activate("#ps-xf-ok");
  const original = await exportType(page, $, activate);
  assert.equal(original.envelope.warp.style, "arc");
  assert.equal(original.envelope.warp.bend, 50);
  assert.equal(original.font, type.font);
  report("caret placement, cancel and one-step undo of a signed warp slider");
  await page.close();
}

async function swipeTaskBar(page, bar) {
  // Locator.tap can bring a clipped item into view by itself. Verify native horizontal scrolling first.
  if (!await bar.evaluate(el => el.scrollWidth > el.clientWidth)) return;
  const session = await page.context().newCDPSession(page);
  const box = await bar.boundingBox();
  const y = box.y + box.height / 2;
  const send = (type, x) => session.send("Input.dispatchTouchEvent", {
    type, touchPoints: type === "touchEnd" ? [] : [{ x, y }]
  });
  try {
    const start = box.x + box.width - 49;
    await send("touchStart", start);
    for (let i = 1; i <= 10; i++) {
      await send("touchMove", start - i * 22);
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)));
    }
    await send("touchEnd");
    await page.waitForFunction(() => document.querySelector("#ps-text-float").scrollLeft > 24);
  } finally {
    await session.detach();
  }
}

async function touchCaretChecks() {
  const { page, $, editor, activate } = await start(true);
  // The native mobile textarea uses 16px. These taps must use actual glyphs at the canvas zoom.
  await page.keyboard.insertText("W".repeat(20));
  const box = await $(".ps-text-editor").boundingBox();
  for (const index of [15, 8, 5, 10]) {
    await page.touchscreen.tap(box.x + box.width * index / 20, box.y + box.height * .4);
    await page.waitForFunction(i => {
      const el = document.querySelector(".ps-text-editor textarea");
      return el && el.selectionStart === i && el.selectionEnd === i;
    }, index);
  }
  await page.keyboard.insertText("光标");
  assert.equal(await editor.inputValue(), "W".repeat(10) + "光标" + "W".repeat(10));
  report("touch: zoomed text hit-testing and typing beside resize handles");
  await activate("[data-tf-pop=more]");
  await activate("[data-tf-act=select-all]");
  assert.deepEqual(await editor.evaluate(el => [el.selectionStart, el.selectionEnd]), [0, 22]);
  await activate("[data-tf-pop=more]");
  await activate("[data-tf-act=paste]");
  // Use the native field without touching the host's system clipboard.
  await page.keyboard.insertText("粘贴\n文字");
  assert.equal(await $("#ps-tf-paste").inputValue(), "粘贴\n文字");
  await activate("[data-tf-act=ok]");
  assert.equal(await editor.inputValue(), "粘贴\n文字");
  await page.keyboard.press("Control+z");
  assert.equal(await editor.inputValue(), "W".repeat(10) + "光标" + "W".repeat(10));
  assert.deepEqual(await editor.evaluate(el => [el.selectionStart, el.selectionEnd]), [0, 22]);
  report("touch: select all, multiline paste field, replacement and undo");
  await page.close();
}

async function touchChecks() {
  const { page, $, activate, bar, editor } = await start(true);
  // insertText supplies IME text. All menu, canvas and toolbar gestures use trusted touch events.
  await swipeTaskBar(page, bar);
  await activate("[data-tf-pop=style]");
  await activate("[data-tp-preset=caption]");
  assert.equal(await $("#ps-tf-size").inputValue(), "16");
  await activate("[data-tf-pop=sizes]");
  await $(".ps-tf-sizes").getByRole("button", { name: "24", exact: true }).tap();
  await activate("[data-tf-align=center]");
  await activate("[data-tf-pop=more]");
  await activate("[data-tf-style=underline]");
  await page.keyboard.insertText("移动输入");
  assert.equal(await editor.inputValue(), "移动输入");
  await activate("#ps-undo-btn");
  assert.equal(await editor.inputValue(), "");
  await activate("#ps-redo-btn");
  assert.equal(await editor.inputValue(), "移动输入");
  await activate("[data-tf-pop=more]");
  await activate("[data-tf-act=ok]");
  await editor.waitFor({ state: "detached" });
  await page.setViewportSize(landscape);
  await assertInsideWorkspace(page);
  assert.equal(await $("#ps-tf-size").inputValue(), "24");
  assert.equal(await $("#ps-tf-color").inputValue(), "#cbd5e1");
  assert.equal(await $("[data-opt=textSize]").inputValue(), "24");
  assert.equal(await $("[data-talign=center]").getAttribute("aria-pressed"), "true");
  await activate("[data-tf-pop=more]");
  assert.equal(await $("[data-tf-style=underline]").getAttribute("aria-pressed"), "true");
  await activate("[data-tf-pop=more]");
  await activate("#ps-tf-font");
  await activate('.ps-font-item[data-family="Arial"]');
  await page.setViewportSize(phone);
  await assertInsideWorkspace(page);
  assert.equal(await $("#ps-tf-font").innerText(), "Arial");
  assert.deepEqual(await page.evaluate(() => [...window.touchHits].sort()),
    ["#ps-canvas-area", "#ps-font-pop", "#ps-text-float", ".ps-tf-menu"]);
  report("touch: native swipe, style preset, insertion formatting, rotation and font change");
  await page.close();
}

try {
  await fontScrolling();
  await desktopChecks();
  await inputChecks();
  await touchChecks();
  await touchCaretChecks();
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
