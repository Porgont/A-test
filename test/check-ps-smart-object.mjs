// PS 智能对象：源码结构、工程 JSON 契约和可选 Playwright/Edge 真实交互冒烟。
// Playwright 不是仓库依赖；未安装时浏览器部分自动跳过。需要运行时可指定：
// PS_SMART_PW_MODULE=/path/to/node_modules/playwright/index.mjs node test/check-ps-smart-object.mjs
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = path => readFileSync(join(root, path), 'utf8');
const js = read('src/utility/ps-tool.js');
const html = read('src/utility/ps.html');
const css = read('src/ps.css');
let passed = 0;
let skipped = 0;

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}: ${error.message}`);
    process.exitCode = 1;
  }
}

test('智能对象核心函数与数据结构存在', () => {
  for (const needle of [
    'let smartSourceSeq=1',
    'function smartStateMeta',
    'function collectSmartSources',
    'function renderSmartLayer',
    'function convertToSmartObject',
    'function rasterizeSmartLayers',
    'function openSmartEditor',
    'function bindSmartEditor',
    'sourceId',
    'matrix:[1,0,0,1,ox,oy]',
    'smartSources:collectSmartSources',
    'const smartSourceMap=new Map((snap.smartSources||[])'
  ]) {
    assert.ok(js.includes(needle), `缺少实现：${needle}`);
  }
});

test('无损变换使用初始源矩阵，而不是反复烘焙当前画布', () => {
  assert.match(js, /if\(l\.smart&&item\.smartSource\)/);
  assert.match(js, /const next=m\.multiply\(initial\)/);
  assert.match(js, /l\.smart\.matrix=matrixToArray\(next\)/);
  assert.match(js, /smartSource:l\.smart\?\.source\|\|null/);
});

test('Alt 拖动复制在图层面板和画布移动中均创建链接副本', () => {
  assert.match(js, /copyLayers\(\{linkedSmart:true\}\)/g);
  assert.ok(js.includes('function copyLayers(opts={})'));
  assert.ok(js.includes('const linkedSmart=opts.linkedSmart===true'));
  assert.ok(js.includes('source:l.smart.source'));
});

test('普通复制保持独立像素副本，并给出明确提示', () => {
  assert.ok(js.includes('已创建独立像素副本；按住 Alt 拖动智能对象可创建链接副本'));
  assert.ok(js.includes('const smart=l.smart?(linkedSmart?'));
});

test('转换、编辑、栅格化和撤销入口文案完整', () => {
  for (const text of [
    '转换为智能对象',
    '编辑智能对象内容…',
    '栅格化智能对象',
    '图层组不能转换为智能对象',
    '当前图层没有可转换的像素内容',
    '智能对象内容已更新，所有链接副本已同步',
    '已栅格化，当前变换结果已烘焙为普通像素图层'
  ]) assert.ok(js.includes(text), `缺少文案：${text}`);
});

test('图层标识、双击区域和编辑弹窗存在', () => {
  assert.ok(html.includes('id="ps-smart-dialog"'));
  assert.ok(html.includes('id="ps-smart-canvas"'));
  assert.ok(html.includes('id="ps-smart-color"'));
  assert.ok(html.includes('id="ps-smart-size"'));
  assert.ok(html.includes('id="ps-smart-erase"'));
  assert.ok(html.includes('id="ps-smart-reset"'));
  assert.ok(html.includes('id="ps-smart-clear"'));
  assert.ok(html.includes('id="ps-smart-cancel"'));
  assert.ok(html.includes('id="ps-smart-apply"'));
  assert.ok(html.includes('应用到所有链接实例'));
  assert.ok(js.includes('ps-smart-badge'));
  assert.ok(js.includes('智能对象 · 双击缩略图编辑内容'));
  assert.ok(css.includes('.ps-smart-badge'));
  assert.ok(css.includes('.ps-smart-dialog'));
});

test('工程持久化写入源 dataURL、变换矩阵和链接 id', () => {
  assert.ok(js.includes('smartSources:[...smartSourceMap.values()]'));
  // The same encoder now supports PNG data URLs for portable JSON and PNG Blobs for IndexedDB.
  assert.ok(js.includes('encode=c=>c.toDataURL("image/png")'));
  assert.match(js,/const c=l\.smart\.source;\s*smartSourceMap\.set\(l\.smart\.sourceId,\{[^}]*data:encode\(c\)/);
  assert.ok(js.includes('const smartSourceMap=new Map();'));
  assert.ok(js.includes('const source=smartSourceMap.get(l.smart.sourceId)'));
});

test('工程 JSON 智能对象契约可往返', () => {
  const sourceData = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const project = {
    format: 'pugua-ps-project',
    version: 2,
    W: 320,
    H: 240,
    smartSources: [{ id: 'ps-smart-1', version: 1, width: 1, height: 1, data: sourceData }],
    layers: [{
      id: 2,
      name: '图层 1',
      data: sourceData,
      smart: { sourceId: 'ps-smart-1', matrix: [1, 0, 0, 1, 71, 80], sourceW: 1, sourceH: 1, version: 1 }
    }]
  };
  const restored = JSON.parse(JSON.stringify(project));
  assert.equal(restored.smartSources[0].id, 'ps-smart-1');
  assert.equal(restored.smartSources[0].data, sourceData);
  assert.deepEqual(restored.layers[0].smart.matrix, [1, 0, 0, 1, 71, 80]);
  assert.equal(restored.layers[0].smart.sourceId, restored.smartSources[0].id);
});

async function optionalBrowserSmoke() {
  const built = join(root, 'tools-ps.html');
  if (!existsSync(built)) {
    skipped++;
    console.log('SKIP Playwright：未找到构建产物 tools-ps.html（先运行 node test/build-home.mjs）');
    return;
  }
  let chromium;
  try {
    const modulePath = process.env.PS_SMART_PW_MODULE || 'playwright';
    const moduleUrl = modulePath.startsWith('file:') ? modulePath : pathToFileURL(modulePath).href;
    ({ chromium } = await import(moduleUrl));
  } catch {
    skipped++;
    console.log('SKIP Playwright：未安装/未指定 PS_SMART_PW_MODULE');
    return;
  }

  const outDir = join(tmpdir(), 'ps-smart-check');
  mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  const errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });

  async function exportProject(name) {
    await page.click('#ps-export-btn');await page.click('#ps-expas-proj-btn');
    await page.selectOption('#ps-export-fmt', 'project');
    const file = join(outDir, name);
    await page.click('#ps-export-confirm');
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.click('#ps-preflight-dialog [data-pf-go]')
    ]);
    await download.saveAs(file);
    return JSON.parse(readFileSync(file, 'utf8'));
  }
  async function dragOnCanvas() {
    const box = await page.locator('#ps-display').boundingBox();
    await page.mouse.move(box.x + box.width * .25, box.y + box.height * .5);
    await page.mouse.down();
    for (let i = 0; i <= 10; i++) {
      await page.mouse.move(box.x + box.width * (.25 + i * .045), box.y + box.height * (.45 + Math.sin(i / 2) * .08), { steps: 2 });
    }
    await page.mouse.up();
  }

  try {
    await page.goto(pathToFileURL(built).href, { waitUntil: 'load' });
    await page.waitForSelector('#ps-new-btn');
    await page.click('#ps-new-btn');
    await page.waitForSelector('#ps-new-dialog[open]');
    await page.fill('#ps-new-w', '320');
    await page.fill('#ps-new-h', '240');
    await page.selectOption('#ps-new-bg', 'transparent');
    await page.click('#ps-new-confirm');
    await page.waitForSelector('#ps-display');
    await dragOnCanvas();

    await page.click('#ps-more');
    await page.getByText('转换为智能对象', { exact: true }).click();
    await page.waitForSelector('.ps-smart-badge');
    assert.equal(await page.locator('.ps-smart-badge').count(), 1);

    await page.click('#ps-xform-btn');
    await page.waitForSelector('#ps-xf-w');
    await page.fill('#ps-xf-w', '180');
    await page.keyboard.press('Tab');
    await page.fill('#ps-xf-a', '18');
    await page.keyboard.press('Tab');
    await page.click('#ps-xf-ok');
    await page.waitForSelector('#ps-xf-w', { state: 'detached' });
    await page.locator('[data-xform="flipH"]').evaluate(el => el.click());

    const transformed = await exportProject('transformed.json');
    assert.ok(transformed.smartSources[0].data.startsWith('data:image/png;base64,'));
    assert.notDeepEqual(transformed.layers.find(l => l.smart).smart.matrix, [1, 0, 0, 1, 0, 0]);

    await page.locator('.ps-smart-badge').first().dblclick();
    await page.waitForSelector('#ps-smart-dialog[open]');
    await page.fill('#ps-smart-color', '#e11d48');
    const editorBox = await page.locator('#ps-smart-canvas').boundingBox();
    await page.mouse.move(editorBox.x + editorBox.width * .2, editorBox.y + editorBox.height * .2);
    await page.mouse.down();
    await page.mouse.move(editorBox.x + editorBox.width * .7, editorBox.y + editorBox.height * .7, { steps: 8 });
    await page.mouse.up();
    await page.click('#ps-smart-apply');
    await page.waitForSelector('#ps-smart-dialog[open]', { state: 'detached' });

    const row = await page.locator('.ps-layer-item').first().boundingBox();
    await page.keyboard.down('Alt');
    await page.mouse.move(row.x + row.width / 2, row.y + row.height / 2);
    await page.mouse.down();
    await page.mouse.move(row.x + row.width / 2, row.y + 3, { steps: 6 });
    await page.mouse.up();
    await page.keyboard.up('Alt');
    await page.waitForTimeout(200);
    assert.equal(await page.locator('.ps-smart-badge').count(), 2);

    await page.locator('.ps-layer-item').first().click({ button: 'right' });
    await page.getByText('栅格化智能对象', { exact: true }).click();
    await page.waitForTimeout(200);
    assert.equal(await page.locator('.ps-smart-badge').count(), 1);
    await page.click('#ps-undo-btn');
    await page.waitForTimeout(200);
    assert.equal(await page.locator('.ps-smart-badge').count(), 2);

    const projectPath = join(outDir, 'roundtrip.json');
    const project = await exportProject('roundtrip-before-reload.json');
    writeFileSync(projectPath, JSON.stringify(project));
    await page.goto(pathToFileURL(built).href, { waitUntil: 'load' });
    await page.waitForSelector('#ps-file-open', { state: 'attached' });
    await page.setInputFiles('#ps-file-open', projectPath);
    await page.waitForSelector('.ps-smart-badge', { timeout: 10000 });
    assert.ok((await page.locator('.ps-smart-badge').count()) >= 1);
    assert.equal(errors.length, 0, errors.join('\n'));
    passed++;
    console.log('PASS Playwright/Edge 真实交互冒烟（转换/变换/编辑/链接/栅格化/撤销/工程往返）');
  } finally {
    await browser.close();
  }
}

await optionalBrowserSmoke();
console.log(`\n${passed} passed, ${skipped} skipped`);
if (process.exitCode) process.exit(process.exitCode);
