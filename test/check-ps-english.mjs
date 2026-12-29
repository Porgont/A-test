// Coverage and integrity checks for the PS (tools-ps.html) English dictionary.
//
// Static scan of the editor and its panel and filter modules for Chinese
// visible copy. Every extracted atom must be an exact shared/ps dictionary
// key, a literal segment of a "{n}" template, or an explicitly whitelisted
// proper noun / example / internal token. Dynamic concatenations are covered
// by template keys (phrases.js) and the PS-only rules in src/ps-english.js.
//
// Run: node test/check-ps-english.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const read = p => readFileSync(join(root, p), 'utf8');

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; }
  catch (e) { failed++; console.error('FAIL', name, '-', e.message); }
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }

const HAN = /[一-鿿]/;
// Renumber placeholders by occurrence so a split HTML node's global {3}/{4}
// aligns with ordinal {1}/{2} used in a per-node dictionary template.
const renumber = s => { let n = 0; return s.replace(/\{\d+\}/g, () => '{' + (++n) + '}'); };
const norm = s => String(s).replace(/ /g, ' ').replace(/\s+/g, ' ').trim();

/* ------------------------------------------------------------------ */
/* JSON integrity                                                      */
/* ------------------------------------------------------------------ */

let english;
test('english.json is valid JSON with shared + ps objects', () => {
  english = JSON.parse(read('src/english.json'));
  assert(english && typeof english === 'object', 'top-level object missing');
  assert(english.shared && typeof english.shared === 'object' && !Array.isArray(english.shared),
    'shared must be an object');
  assert(english.ps && typeof english.ps === 'object' && !Array.isArray(english.ps),
    'ps dictionary must be an object');
  for (const [k, v] of Object.entries(english.shared)) {
    assert(typeof k === 'string' && typeof v === 'string', `shared value not string: ${k}`);
  }
  for (const [k, v] of Object.entries(english.ps)) {
    assert(typeof k === 'string' && typeof v === 'string', `ps value not string: ${k}`);
    assert(k.length > 0, 'empty ps key');
  }
});

const ps = english?.ps || {};
const shared = english?.shared || {};
const merged = { ...shared, ...ps };

test('ps dictionary has a useful size (>1000 entries)', () => {
  assert(Object.keys(ps).length > 1000, `only ${Object.keys(ps).length} ps entries`);
});

test('every {n} template has matching placeholders in its English value', () => {
  for (const [zh, en] of Object.entries(ps)) {
    if (!zh.includes('{1}')) continue;
    const zhNums = [...zh.matchAll(/\{(\d+)\}/g)].map(m => Number(m[1])).sort((a, b) => a - b);
    const enNums = [...en.matchAll(/\{(\d+)\}/g)].map(m => Number(m[1])).sort((a, b) => a - b);
    assert(JSON.stringify(zhNums) === JSON.stringify(enNums),
      `placeholder mismatch for "${zh}": ${zhNums} vs ${enNums}`);
  }
});

test('required smart-object strings are pre-translated', () => {
  const required = [
    '智能对象', '转换为智能对象', '编辑智能对象内容', '栅格化智能对象', '栅格化',
    '链接的副本', '已转换为智能对象', '已栅格化智能对象', '已更新智能对象内容',
    '双击编辑智能对象内容', '按住 Alt 拖动创建链接副本',
    '暂不支持外部链接与完整智能滤镜'
  ];
  for (const k of required) assert(ps[k] || shared[k], `missing smart-object key: ${k}`);
});

test('short standalone panel labels have exact keys (not only template fragments)', () => {
  // These are substrings of longer templates, so the fragment heuristic can
  // otherwise exempt them even though they render as standalone labels.
  for (const k of ['描边', '投影', '字重', '官方页面']) {
    assert(ps[k] || shared[k], `missing standalone label: ${k}`);
  }
});

/* ------------------------------------------------------------------ */
/* Extraction helpers                                                  */
/* ------------------------------------------------------------------ */

function decodeEntities(s) {
  return s
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'");
}

// Split an HTML-ish string into visible text nodes and translatable attrs.
function htmlAtoms(html) {
  const atoms = [];
  const textParts = html.split(/<[^>]*>/);
  for (const part of textParts) {
    const t = norm(decodeEntities(part));
    if (t) atoms.push(t);
  }
  const attrRe = /(?:title|aria-label|aria-description|placeholder|alt)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
  let m;
  while ((m = attrRe.exec(html))) {
    const t = norm(decodeEntities(m[1] ?? m[2] ?? ''));
    if (t) atoms.push(t);
  }
  return atoms;
}

// Collapse ${ ... } expressions (brace/quote aware) and number placeholders.
function normalizeTemplate(raw) {
  let out = '', i = 0, n = 0;
  while (i < raw.length) {
    if (raw[i] === '$' && raw[i + 1] === '{') {
      let depth = 1, j = i + 2, q = null;
      while (j < raw.length && depth > 0) {
        const ch = raw[j];
        if (q) {
          if (ch === '\\') { j += 2; continue; }
          if (ch === q) q = null;
        } else if (ch === '"' || ch === "'" || ch === '`') q = ch;
        else if (ch === '{') depth++;
        else if (ch === '}') { depth--; if (depth === 0) { j++; break; } }
        j++;
      }
      n++;
      out += '{' + n + '}';
      i = j;
    } else { out += raw[i++]; }
  }
  return out;
}

// Extract ordinary quoted strings and template literals. A full JS parser is
// intentionally not required; regex pairing is sufficient for UI copy and the
// code-looking false positives are discarded below.
function jsStringValues(code) {
  const out = [];
  const patterns = [
    { re: /"((?:\\.|[^"\\\n])*)"/g, tpl: false },
    { re: /'((?:\\.|[^'\\\n])*)'/g, tpl: false },
    { re: /`((?:\\.|(?!`)[\s\S])*)`/g, tpl: true }
  ];
  for (const { re, tpl } of patterns) {
    let m;
    while ((m = re.exec(code))) {
      let v = m[1];
      if (tpl) v = normalizeTemplate(v);
      out.push(v);
    }
  }
  return out;
}

// A real UI string never contains these code constructs.
function looksLikeCode(s) {
  return /=>|\bfunction\b|\bconst\b|\blet\b|\bvar\b|\breturn\b|\bawait\b|\bnew\b|\bif\s*\(|\bfor\s*\(|\bwhile\s*\(|\$\{|=>|\{\}|\)\s*\{/.test(s)
    || /[;{}]/.test(s);
}

const html = read('src/utility/ps.html');
const modules = ['tool','panels','type-panels','extra-panels','preset-panels','document-views','shortcuts',
  'detail','optics','spatial','spatial-editor','filter-gallery','path-tools','draw-gestures','psd','color-modes','export-view','heal'];

const candidates = [];
for (const atom of htmlAtoms(html)) candidates.push({ atom, from: 'ps.html' });
for (const module of modules) for (const raw of jsStringValues(read('src/utility/ps-'+module+'.js'))) {
  if (looksLikeCode(raw.replace(/\{\d+\}/g, ''))) continue;
  // JS strings that contain markup carry their own text/attribute atoms.
  if (/<[a-zA-Z/]/.test(raw)) {
    for (const a of htmlAtoms(raw)) candidates.push({ atom: a, from: 'ps-'+module+'.js' });
  } else {
    const t = norm(raw);
    if (t) candidates.push({ atom: t, from: 'ps-'+module+'.js' });
  }
}

/* ------------------------------------------------------------------ */
/* Whitelist: proper nouns, examples, formulas, shortcuts, internal ids */
/* ------------------------------------------------------------------ */

const FONT_NAMES = new Set([
  '标小智无界黑', '标小智无界黑 Regular', '思源黑体', '思源黑体 CN VF', '思源黑体 CN',
  '思源宋体', '思源宋体 CN VF', '思源宋体 CN', '得意黑', '阿里巴巴普惠体 3.0',
  '阿里巴巴普惠体 2.0', '阿里妈妈数黑体', '创客贴金刚体', '方正黑体', '方正黑体简体',
  '方正黑体_GBK', '方正书宋', '方正书宋简体', '方正书宋_GBK', '方正仿宋',
  '方正仿宋简体', '方正仿宋_GBK', '方正楷体', '方正楷体简体', '方正楷体_GBK'
]);
const FONT_PATTERN = /^(思源|方正|阿里|得意|创客|标小智|鸿蒙|站酷|庞门|华文|汉仪|微软|方正|楷体|宋体|黑体|仿宋)/;
// User examples / sample data / internal comparison literals that are not UI.
const WHITELIST_EXACT = new Set([
  '我的霓虹', '例如：我的霓虹', '如：我的霓虹', '示例', '示例：', '测试', 'test'
]);
const WHITELIST_PATTERNS = [
  /^[A-Za-z0-9_.\-+/ %()@#:;，、。*]+$/, // no Han (already filtered) - kept for clarity
  /^[A-Za-z0-9_.-]+\.(png|jpg|jpeg|webp|psd|pugua-ps\.json|ttf|otf|woff2?|json|html)$/i,
  /^[A-Za-z0-9_.-]+$/, // latin identifiers / keys
  /^[\d\s.:×x%@°+\-–—()（）/]+$/, // numeric / punctuation-only
  /^(SIL|OFL|Apache|MIT|BSD|GPL|CC)[\s\w.+\-]*$/i, // license identifiers
  /^[A-Za-z0-9 _./]+(Regular|Bold|Medium|Light|Heavy|Italic|VF|CN|GBK)$/i // font styles
];

const templateLiterals = Object.keys(ps).filter(k => k.includes('{1}'));
function isTemplateSegment(t) {
  // A fixed fragment of a registered "{n}" message template.
  if (t.length < 2) return true;
  for (const key of templateLiterals) {
    if (key.includes(t)) return true;
    // Also allow the fragment when its spaces differ.
    const compactKey = key.replace(/\s+/g, '');
    if (compactKey.includes(t.replace(/\s+/g, ''))) return true;
  }
  return false;
}

function isWhitelisted(t) {
  if (FONT_NAMES.has(t)) return true;
  if (FONT_PATTERN.test(t)) return true;
  if (WHITELIST_EXACT.has(t)) return true;
  for (const re of WHITELIST_PATTERNS) if (re.test(t)) return true;
  return false;
}

if (process.env.PS_DUMP_DYN) {
  const dyn = [...new Set(candidates.map(c => norm(renumber(c.atom))).filter(t => t.includes('{')))];
  console.error('DYNATOMS', dyn.length);
  for (const t of dyn) console.error(t);
}

/* ------------------------------------------------------------------ */
/* Coverage                                                            */
/* ------------------------------------------------------------------ */

const uncovered = new Map();
for (const { atom, from } of candidates) {
  const t = norm(renumber(atom));
  if (!t || !HAN.test(t)) continue;
  if (merged[t]) continue;
  if (isTemplateSegment(t)) continue;
  if (isWhitelisted(t)) continue;
  const key = t;
  if (!uncovered.has(key)) uncovered.set(key, { count: 0, from: new Set() });
  const e = uncovered.get(key);
  e.count++;
  e.from.add(from);
}

test('every visible Chinese atom is translated, a template fragment, or whitelisted', () => {
  if (uncovered.size === 0) return;
  const rows = [...uncovered.entries()]
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 40)
    .map(([k, v]) => `  • ${JSON.stringify(k)} (×${v.count}, ${[...v.from].join('/')})`)
    .join('\n');
  throw new Error(`${uncovered.size} uncovered Chinese atom(s):\n${rows}`);
});

test('dynamic message templates are registered (>=60 {n} keys)', () => {
  assert(templateLiterals.length >= 60, `only ${templateLiterals.length} template keys`);
});

/* ------------------------------------------------------------------ */
/* PS-only runtime helper wiring                                       */
/* ------------------------------------------------------------------ */

test('ps-english.js exists and is mounted only for the ps surface', () => {
  const psJs = read('src/ps-english.js');
  assert(psJs.includes('caPhrases.unshift'), 'ps-english must register a phrase rule');
  assert(psJs.includes('data-en'), 'ps-english must protect user layer names');
  assert(psJs.includes('ps-lang-toggle') && psJs.includes('.ps-bar-right'),
    'ps-english must expose a visible switch inside the PS bar (global masthead is hidden)');
  assert(/className\s*=\s*['"][^'"]*lang-toggle/.test(psJs),
    'injected switch must reuse the .lang-toggle delegation');
  assert(psJs.includes('ps-new-name') && psJs.includes('未命名'),
    'ps-english must translate the generated default document-name input');
  assert(read('src/english.json').includes('"未命名-{1}.png"') && read('src/english.json').includes('"未命名-{1}"'),
    'english.json must template numbered default document names');
  const inject = read('test/inject-surface.mjs');
  assert(/page\s*===\s*["']ps["']/.test(inject), 'inject-surface must gate on page==="ps"');
  assert(inject.includes('ps-english.js'), 'inject-surface must load ps-english.js');
  assert(inject.includes('ps-english.css'), 'inject-surface must load ps-english.css');
  const langIdx = inject.indexOf('live/public/language.js');
  const psIdx = inject.indexOf('ps-english.js');
  assert(psIdx > -1 && langIdx > -1 && psIdx < langIdx,
    'ps-english.js must load before language.js');
  const css = read('src/ps-english.css');
  assert(css.includes('ps-lang-toggle'), 'ps-english.css must style the injected switch');
});

/* ------------------------------------------------------------------ */

console.log(`${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
