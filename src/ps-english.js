/*
 * PS page-only English overlay helpers.
 *
 * Loaded after src/phrases.js and before src/live/public/language.js (see
 * test/inject-surface.mjs). It does not change any other page: it only
 * registers an additional phrase rule and protects user-authored layer names.
 *
 * 1. Han-safe dynamic templates. phrases.js gives up when a captured variable
 *    contains Chinese that is not itself a dictionary key (file names, font
 *    families, layer names, ...). We build matchers from every "{n}" template
 *    in caEnglish and preserve user values while translating the fixed parts.
 *
 * 2. User layer names. The layer list / property / style header render the
 *    current layer name as plain text. Built-in default names (背景, 图层 1,
 *    组 1, 文字图层 1, 路径 1, copies/cuts, numbered adjustment layers) are
 *    translated; any other Chinese name is user content and is pinned with
 *    data-en so an exact dictionary collision cannot rewrite it.
 */
(function () {
  'use strict';
  if (typeof window === 'undefined' || !globalThis.caEnglish) return;

  const strings = globalThis.caEnglish;
  const han = /[一-鿿]/;

  /* ------------------------------------------------------------------ */
  /* Dynamic template matching                                           */
  /* ------------------------------------------------------------------ */

  function escapeRegExp(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  const matchers = Object.entries(strings)
    .filter(([k]) => typeof k === 'string' && k.includes('{1}'))
    .map(([zh, en]) => {
      const parts = zh.split(/\{\d+\}/);
      let re = '^';
      for (let i = 0; i < parts.length; i++) {
        // Whitespace runs are tolerant because language.js normalizes spaces.
        re += escapeRegExp(parts[i]).replace(/ /g, '\\s+');
        if (i < parts.length - 1) {
          const lastPlaceholder = i === parts.length - 2;
          const tailEmpty = (parts[parts.length - 1] || '').trim() === '';
          // Greedy only for the final placeholder when nothing literal follows,
          // so adjacent optional groups (e.g. suffixes) are absorbed together.
          re += lastPlaceholder && tailEmpty ? '([\\s\\S]*)' : '([\\s\\S]*?)';
        }
      }
      re += '$';
      let compiled;
      try { compiled = new RegExp(re); } catch { return null; }
      return { re: compiled, en, len: zh.replace(/\{\d+\}/g, '').length };
    })
    .filter(Boolean)
    .sort((a, b) => b.len - a.len);

  function translateCapture(value, depth) {
    if (!value || !han.test(value)) return value;
    if (strings[value]) return strings[value];
    if (depth < 3) {
      const nested = matchWord(value, depth + 1);
      if (nested) return nested;
    }
    // A count suffix such as "3 个组" is a numeric variable with a known fixed
    // Chinese unit. Replace only contiguous dictionary runs; unknown user text
    // (e.g. a font/file name) is left untouched.
    if (/\d/.test(value)) {
      const replaced = value.replace(/[一-鿿]+/g, run => {
        const en = strings[run];
        return en ? ' ' + en.trim() + ' ' : run;
      });
      if (!han.test(replaced)) return replaced.replace(/\s+/g, ' ').trim();
    }
    return value;
  }

  function matchWord(word, depth) {
    if (!word || !han.test(word)) return null;
    for (const m of matchers) {
      const hit = word.match(m.re);
      if (!hit) continue;
      let out = m.en.replace(/\{(\d+)\}/g, (_, i) => translateCapture(hit[Number(i)], depth || 0));
      out = out.replace(/\s+/g, ' ').trim();
      if (out && out !== word) return out;
    }
    return null;
  }

  // Numbered derived layer names whose root is a known dictionary label,
  // e.g. "矩形 1", "色相/饱和度 2", "背景 副本".
  const DERIVED_RE = /^(.+?)(?:\s+(\d+))?(?:\s+(副本|拷贝|剪切))?$/;
  function derivedLayer(word) {
    const m = word.match(DERIVED_RE);
    if (!m || (!m[2] && !m[3])) return null;
    const root = m[1].trim();
    const enRoot = strings[root];
    if (!enRoot) return null;
    let out = enRoot;
    if (m[2]) out += ' ' + m[2];
    if (m[3]) out += ' ' + (strings[m[3]] || (m[3] === '副本' ? 'copy' : m[3]));
    return out;
  }

  const psRule = function (word) {
    const templated = matchWord(word, 0);
    if (templated) return templated;
    return derivedLayer(word);
  };

  globalThis.caPhrases = Array.isArray(globalThis.caPhrases) ? globalThis.caPhrases : [];
  globalThis.caPhrases.unshift(psRule);

  /* ------------------------------------------------------------------ */
  /* User-authored layer name protection                                 */
  /* ------------------------------------------------------------------ */

  const NAME_SELECTOR = [
    '.ps-layer-item .ps-layer-meta > b',
    '#ps-prop-layer-name',
    '#ps-draw-info [data-paint="layers"]',
    '#ps-style-layer-name'
  ].join(',');

  // Built-in default / derived layer names that must still be translated.
  const BUILTIN_ROOTS = [
    '未选择图层', '背景', '图层', '组', '文字图层', '路径', '合并可见图层',
    '白色背景', '色相/饱和度', '亮度/对比度', '色阶', '曲线', '色彩平衡',
    '黑白', '照片滤镜', '通道混合器', '颜色查找', '渐变映射', '可选颜色',
    '反相', '阈值', '渐变', '纯色', '图案', '曝光', '自然饱和度',
    '阴影/高光', '色温', '色调', '色相', '饱和度'
  ];
  const BUILTIN_RE = new RegExp(
    '^(?:' + BUILTIN_ROOTS.map(escapeRegExp).join('|') + ')' +
    '(?:\\s*\\d+)?(?:\\s*(?:副本|拷贝|剪切))?$'
  );

  function stripSuffix(t) {
    return t.replace(/\s*(?:副本|拷贝|剪切)\s*$/, '').replace(/\s*\d+\s*$/, '').trim();
  }

  function isBuiltinName(text) {
    const t = text.trim();
    if (BUILTIN_RE.test(t)) return true;
    const core = stripSuffix(t);
    if (core && strings[core]) return true;
    if (matchWord(t, 0)) return true;
    return false;
  }

  function protectEl(el) {
    if (!el || el.nodeType !== 1) return;
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') return;
    const text = (el.textContent || '').trim();
    if (!text || !han.test(text)) return;
    if (isBuiltinName(text)) {
      // Allow normal dictionary/template translation.
      if (el.hasAttribute('data-en')) el.removeAttribute('data-en');
    } else {
      // User content: pin the original so an exact key collision cannot
      // rewrite it. data-en is only consulted while switching to English.
      if (el.getAttribute('data-en') !== text) el.setAttribute('data-en', text);
    }
  }

  function scan(root) {
    if (!root) return;
    if (root.nodeType === 1 && root.matches && root.matches(NAME_SELECTOR)) protectEl(root);
    if (root.querySelectorAll) {
      const list = root.querySelectorAll(NAME_SELECTOR);
      for (const el of list) protectEl(el);
    }
  }

  function initLayerGuard() {
    scan(document);
    if (!document.documentElement) return;
    const observer = new MutationObserver(records => {
      for (const r of records) {
        if (r.type === 'childList') {
          for (const n of r.addedNodes) {
            if (n.nodeType === 1) scan(n);
          }
        } else if (r.type === 'characterData') {
          const parent = r.target && r.target.parentElement;
          if (parent && parent.matches && parent.matches(NAME_SELECTOR)) protectEl(parent);
        }
      }
    });
    observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initLayerGuard, { once: true });
  } else {
    initLayerGuard();
  }

  /* ------------------------------------------------------------------ */
  /* Visible language switch inside the fullscreen PS bar               */
  /* ------------------------------------------------------------------ */
  /*
   * src/ps.css hides the global site masthead (which owns the original
   * .lang-toggle). The PS page therefore needs its own visible switch.
   * We reuse the .lang-toggle class: language.js delegates clicks on the
   * document and updates every matching button's label/title/aria-label.
   */
  const PS_BAR_SELECTOR = '.ps-bar-right';

  function mountPsToggle() {
    const bar = document.querySelector(PS_BAR_SELECTOR);
    if (!bar) return false;
    let btn = document.getElementById('ps-lang-toggle');
    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'ps-lang-toggle';
      btn.className = 'lang-toggle ps-lang-toggle ps-btn';
      btn.setAttribute('aria-label', 'Switch language');
      bar.insertBefore(btn, bar.firstChild);
    }
    return true;
  }

  if (!mountPsToggle()) {
    // The static markup is already parsed at this point, but keep a fallback
    // for any future async re-render of the menu bar.
    const mountObserver = new MutationObserver(() => {
      if (mountPsToggle()) mountObserver.disconnect();
    });
    mountObserver.observe(document.documentElement, { childList: true, subtree: true });
  }

  /* ------------------------------------------------------------------ */
  /* Built-in document-name input values                                */
  /* ------------------------------------------------------------------ */
  /*
   * language.js skips <input> values, so the generated default name in the
   * New Document dialog ("未命名-2") would stay Chinese. Only the known
   * generated pattern is rewritten; a user-edited value is never touched
   * (its data-ps-auto marker is cleared on real input). Switching back to
   * Chinese restores the original default.
   */
  const DEFAULT_NAME_RE = /^未命名(?:-(\d+))?(?:\.png)?$/;

  function syncDefaultNameInputs() {
    const el = document.getElementById('ps-new-name');
    if (!el) return;
    const en = document.documentElement.lang === 'en';
    if (en) {
      const value = el.value || '';
      // ps-tool resets the input when the dialog opens, so a stale marker is
      // discarded whenever the value is again a generated Chinese default.
      if (DEFAULT_NAME_RE.test(value)) {
        const translated = matchWord(value, 0) || value.replace(/^未命名/, 'Untitled');
        if (translated && translated !== value) {
          el.dataset.psAuto = value;
          el.value = translated;
        }
      }
    } else if (el.dataset.psAuto) {
      const original = el.dataset.psAuto;
      const expectedEn = matchWord(original, 0) || original.replace(/^未命名/, 'Untitled');
      // Only restore when the field still shows the auto translation; a real
      // user edit clears the marker via the input listener.
      if (el.value === expectedEn || /^Untitled/.test(el.value)) el.value = original;
      delete el.dataset.psAuto;
    }
  }

  document.addEventListener('ca-language', () => {
    setTimeout(syncDefaultNameInputs, 0);
  });
  // ps-tool's own click handler runs before this document-level bubble listener.
  document.addEventListener('click', e => {
    if (e.target.closest && (e.target.closest('#ps-new-btn') || e.target.closest('[data-menu="file"]'))) {
      setTimeout(syncDefaultNameInputs, 80);
    }
  });
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && (e.key === 'n' || e.key === 'N')) {
      setTimeout(syncDefaultNameInputs, 80);
    }
  });
  document.addEventListener('input', e => {
    if (e.target && e.target.id === 'ps-new-name') delete e.target.dataset.psAuto;
  }, true);
  // Cover dialogs opened through menus / shortcuts whose open attribute flips.
  new MutationObserver(syncDefaultNameInputs).observe(document.documentElement, {
    subtree: true, attributes: true, attributeFilter: ['open']
  });
  syncDefaultNameInputs();

  // Exposed for lightweight checks / debugging.
  globalThis.PS_EN = { matchWord, derivedLayer, isBuiltinName, mountPsToggle };
})();
