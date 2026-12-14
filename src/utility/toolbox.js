/* ============================================================
   Conium Acid 的工具箱
   ------------------------------------------------------------
   工具一：把图片压到指定分辨率以内（默认 2048 × 2048）。
   工具二：透明底图片加白底，输出格式与原图一致。
   全部在浏览器本地完成，图片不上传。

   「1000 × 4000」是竖长画布：宽最多 1000、高最多 4000。
   如果用户需要横图，可以点预设里的 4000 × 1000，或用 ⇄ 按钮对调。
   ============================================================ */
(function () {
  'use strict';

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function fmtBytes(n) {
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(0) + ' KB';
    return (n / 1024 / 1024).toFixed(2) + ' MB';
  }

  /**
   * 算出等比缩放后的目标尺寸。
   * 规则：两个方向都不能超过上限；只缩小不放大；取整后不会越界。
   */
  function fitSize(w, h, maxW, maxH) {
    const scale = Math.min(maxW / w, maxH / h, 1);   // 上限 1 → 不放大
    return {
      width: Math.max(1, Math.floor(w * scale)),
      height: Math.max(1, Math.floor(h * scale)),
      scale: scale
    };
  }

  /** 解码图片（尽量带上 EXIF 方向），返回 { bitmap, width, height, revoke } */
  async function decode(file) {
    if (typeof createImageBitmap === 'function') {
      // 先试带方向信息的方式，失败再退回普通方式
      try {
        const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
        return { source: bmp, width: bmp.width, height: bmp.height, revoke: () => bmp.close && bmp.close() };
      } catch (e) { /* 继续试下一种 */ }
      try {
        const bmp = await createImageBitmap(file);
        return { source: bmp, width: bmp.width, height: bmp.height, revoke: () => bmp.close && bmp.close() };
      } catch (e) { /* 回退到 <img> */ }
    }

    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('这个文件不是浏览器能识别的图片'));
        el.src = url;
      });
      return {
        source: img,
        width: img.naturalWidth,
        height: img.naturalHeight,
        revoke: () => URL.revokeObjectURL(url)
      };
    } catch (e) {
      URL.revokeObjectURL(url);
      throw e;
    }
  }

  /**
   * 分步缩放：一次缩太多（比如 8000 → 1000）会丢细节，
   * 每次最多缩一半，反复几次，质量明显更好。
   */
  function drawScaled(source, fromW, fromH, toW, toH) {
    let curW = fromW;
    let curH = fromH;
    let cur = source;

    while (curW / 2 >= toW && curH / 2 >= toH) {
      const nextW = Math.max(toW, Math.floor(curW / 2));
      const nextH = Math.max(toH, Math.floor(curH / 2));
      const step = document.createElement('canvas');
      step.width = nextW;
      step.height = nextH;
      const sctx = step.getContext('2d');
      sctx.imageSmoothingEnabled = true;
      sctx.imageSmoothingQuality = 'high';
      sctx.drawImage(cur, 0, 0, curW, curH, 0, 0, nextW, nextH);
      cur = step;
      curW = nextW;
      curH = nextH;
    }

    const out = document.createElement('canvas');
    out.width = toW;
    out.height = toH;
    const ctx = out.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    // 输出 JPG 时先铺白底，避免透明区域变黑
    if (state.format === 'image/jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, toW, toH);
    }
    ctx.drawImage(cur, 0, 0, curW, curH, 0, 0, toW, toH);
    return out;
  }

  function canvasToBlob(canvas, type, quality) {
    return new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('导出失败，可能是图片太大超出浏览器限制'))),
        type,
        type === 'image/png' ? undefined : quality
      );
    });
  }

  /* ---------- 状态 ---------- */
  const state = {
    files: [],
    maxW: 2048,
    maxH: 2048,
    unlimited: false,   // true = 不限分辨率，只转换格式
    format: 'image/jpeg',
    quality: 0.92,
    results: []
  };

  function setStatus(kind, html) {
    const box = $('#tool-status');
    if (!box) return;
    box.hidden = false;
    box.className = 'form-status form-status--' + kind;
    box.innerHTML = html;
  }

  function clearStatus() {
    const box = $('#tool-status');
    if (box) { box.hidden = true; box.innerHTML = ''; }
  }

  function extFor(type) {
    return type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg';
  }

  /* ---------- 选图 ---------- */
  function addFiles(fileList) {
    const incoming = Array.prototype.slice.call(fileList).filter((f) => /^image\//.test(f.type));
    if (!incoming.length) {
      setStatus('err', '拖进来的文件里没有浏览器能识别的图片（支持 JPG / PNG / WebP）。');
      return;
    }
    state.files = state.files.concat(incoming);
    renderFileList();
    clearStatus();
  }

  function renderFileList() {
    const box = $('#file-list');
    const runBtn = $('#run-btn');
    const clearBtn = $('#clear-btn');
    if (!box) return;

    if (!state.files.length) {
      box.hidden = true;
      box.innerHTML = '';
      if (runBtn) runBtn.disabled = true;
      if (clearBtn) clearBtn.disabled = true;
      return;
    }

    box.hidden = false;
    box.innerHTML = state.files
      .map((f, i) => '<div class="file-item"><span class="file-name">' + escapeHtml(f.name) +
        '</span><span class="file-size">' + fmtBytes(f.size) + '</span>' +
        '<button class="file-del" type="button" data-index="' + i + '" aria-label="移除">×</button></div>')
      .join('');

    $$('.file-del', box).forEach((btn) => {
      btn.addEventListener('click', () => {
        state.files.splice(Number(btn.getAttribute('data-index')), 1);
        renderFileList();
      });
    });

    if (runBtn) runBtn.disabled = false;
    if (clearBtn) clearBtn.disabled = false;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  /* ---------- 处理 ---------- */
  async function run() {
    if (!state.files.length) return;

    const runBtn = $('#run-btn');
    if (runBtn) { runBtn.disabled = true; runBtn.textContent = '处理中…'; }
    clearStatus();

    state.results.forEach((r) => { if (r.url) URL.revokeObjectURL(r.url); });
    state.results = [];

    const lines = [];

    for (const file of state.files) {
      let decoded = null;
      try {
        decoded = await decode(file);
        const srcW = decoded.width;
        const srcH = decoded.height;

        // 无限制：完全不动像素尺寸，只做格式转换
        const fit = state.unlimited
          ? { width: srcW, height: srcH, scale: 1 }
          : fitSize(srcW, srcH, state.maxW, state.maxH);

        const needResize = fit.scale < 1;
        // 目标格式和源格式不同时也必须重新编码。
        // 以前只在「需要缩放」时才重新编码，导致选了 JPG 但图片本来就在范围内时，
        // 直接复制了原始 PNG 字节却命名成 .jpg —— 扩展名与内容不符。
        const needReencode = (file.type || '') !== state.format;

        const name = file.name.replace(/\.[^.]+$/, '');
        let blob, outW, outH, skipped = false;

        if (!needResize && !needReencode) {
          // 尺寸和格式都不用变：直接沿用原图，最省时间也不掉画质
          skipped = true;
          outW = srcW;
          outH = srcH;
          blob = file;
        } else {
          const tw = needResize ? fit.width : srcW;
          const th = needResize ? fit.height : srcH;
          const canvas = drawScaled(decoded.source, srcW, srcH, tw, th);
          outW = tw;
          outH = th;
          blob = await canvasToBlob(canvas, state.format, state.quality);
        }

        const outName = name + '-' + outW + 'x' + outH + '.' + extFor(state.format);
        const url = URL.createObjectURL(blob);

        state.results.push({
          name: outName,
          url: url,
          blob: blob,
          srcName: file.name,
          srcW: srcW,
          srcH: srcH,
          srcBytes: file.size,
          outW: outW,
          outH: outH,
          outBytes: blob.size,
          skipped: skipped
        });

        lines.push(
          '<li><b>' + escapeHtml(file.name) + '</b>：' + srcW + '×' + srcH + '（' + fmtBytes(file.size) + '） → ' +
          '<b>' + outW + '×' + outH + '</b>（' + fmtBytes(blob.size) + '）' +
          (skipped ? ' <span class="t-dim">尺寸与格式都没变，原样另存</span>' : '') + '</li>'
        );
      } catch (err) {
        lines.push('<li><b>' + escapeHtml(file.name) + '</b>：处理失败 —— ' + escapeHtml(err.message) + '</li>');
      } finally {
        if (decoded && decoded.revoke) decoded.revoke();
      }
    }

    if (runBtn) { runBtn.disabled = false; runBtn.textContent = '开始处理'; }

    if (!state.results.length) {
      setStatus('err', '没有成功处理任何图片：<ul>' + lines.join('') + '</ul>');
      return;
    }

    showResult(state.results[0]);
    setStatus('ok', '处理完成：<ul>' + lines.join('') + '</ul>');
  }

  function showResult(r) {
    $('#preview-empty').hidden = true;
    $('#preview-wrap').hidden = false;
    $('#preview-img').src = r.url;
    $('#download-link').href = r.url;
    $('#download-link').setAttribute('download', r.name);

    const saved = r.srcBytes - r.outBytes;
    const pct = r.srcBytes ? Math.round((saved / r.srcBytes) * 100) : 0;

    $('#stat-list').innerHTML =
      row('原图', r.srcW + ' × ' + r.srcH + '　' + fmtBytes(r.srcBytes)) +
      row('结果', r.outW + ' × ' + r.outH + '　' + fmtBytes(r.outBytes)) +
      row('体积', r.skipped ? '未改动（尺寸与格式都没变）'
        : (saved > 0 ? '减少 ' + fmtBytes(saved) + '（−' + pct + '%）' : '未减少，可把画质调低一点')) +
      row('文件名', r.name);

    const all = $('#download-all');
    if (all) {
      const many = state.results.length > 1;
      all.hidden = !many;
      all.textContent = many ? '继续下载其余 ' + (state.results.length - 1) + ' 张' : '';
    }
  }

  function row(k, v) {
    return '<div><dt>' + escapeHtml(k) + '</dt><dd>' + escapeHtml(v) + '</dd></div>';
  }

  /* ---------- 透明底加白底 ---------- */

  /* 输出格式跟着原图走：PNG→PNG、WebP→WebP、JPG→JPG（JPG 无透明不受影响）。
     BMP 这类浏览器导不出的，回退 PNG 并提示。 */
  const WHITE_OK = { 'image/png': 'png', 'image/webp': 'webp', 'image/jpeg': 'jpg' };

  const whiteBg = { file: null, url: null };

  function whiteBgStatus(kind, html) {
    const box = $('#whitebg-status');
    if (!box) return;
    box.hidden = false;
    box.className = 'form-status form-status--' + kind;
    box.innerHTML = html;
  }

  /** 画到原尺寸 canvas，看有没有 alpha < 255 的像素 */
  function hasAlpha(source, w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(source, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] < 255) return true;
    }
    return false;
  }

  async function runWhiteBg() {
    const file = whiteBg.file;
    if (!file) return;

    const btn = $('#whitebg-run');
    if (btn) { btn.disabled = true; btn.textContent = '处理中…'; }
    whiteBgStatus('ok', '正在检查透明通道…');

    let decoded = null;
    try {
      decoded = await decode(file);
      const w = decoded.width;
      const h = decoded.height;

      const resultBox = $('#whitebg-result');
      if (resultBox) { resultBox.hidden = true; resultBox.innerHTML = ''; }

      const srcType = file.type || '';
      const outExt = WHITE_OK[srcType] || 'png';
      const needPngFallback = !WHITE_OK[srcType];

      if (!hasAlpha(decoded.source, w, h)) {
        whiteBgStatus('err', '这张图没有透明区域，不需要加白底。');
        return;
      }

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(decoded.source, 0, 0, w, h);

      const outType = needPngFallback ? 'image/png' : srcType;
      const blob = await canvasToBlob(canvas, outType, 1);

      if (whiteBg.url) URL.revokeObjectURL(whiteBg.url);
      whiteBg.url = URL.createObjectURL(blob);

      const name = file.name.replace(/\.[^.]+$/, '');
      const outName = name + '-白底.' + outExt;

      if (resultBox) {
        resultBox.hidden = false;
        const a = document.createElement('a');
        a.className = 'btn btn--sm';
        a.href = whiteBg.url;
        a.download = outName;
        a.textContent = '下载 ' + outName + '（' + fmtBytes(blob.size) + '）';
        resultBox.appendChild(a);
      }

      whiteBgStatus('ok', '已加白底，' + w + ' × ' + h + '，输出仍是 ' + outExt.toUpperCase() +
        (needPngFallback ? '（原格式导不出，已回退 PNG）' : '') + '。');
    } catch (err) {
      whiteBgStatus('err', '处理失败：' + escapeHtml(err.message));
    } finally {
      if (decoded && decoded.revoke) decoded.revoke();
      if (btn) { btn.disabled = false; btn.textContent = '加白底'; }
    }
  }

  function renderWhiteBgFile() {
    const box = $('#whitebg-file');
    const runBtn = $('#whitebg-run');
    if (!box) return;
    if (!whiteBg.file) {
      box.hidden = true;
      box.innerHTML = '';
      if (runBtn) runBtn.disabled = true;
      return;
    }
    box.hidden = false;
    box.innerHTML = '<div class="file-item"><span class="file-name">' + escapeHtml(whiteBg.file.name) +
      '</span><span class="file-size">' + fmtBytes(whiteBg.file.size) + '</span></div>';
    if (runBtn) runBtn.disabled = false;
  }

  function initWhiteBg() {
    const dropzone = $('#whitebg-dropzone');
    const input = $('#whitebg-input');
    if (!dropzone || !input) return;

    input.addEventListener('change', () => {
      if (input.files && input.files[0]) {
        whiteBg.file = input.files[0];
        const box = $('#whitebg-status');
        if (box) { box.hidden = true; box.innerHTML = ''; }
        renderWhiteBgFile();
      }
      input.value = '';
    });

    ['dragenter', 'dragover'].forEach((ev) =>
      dropzone.addEventListener(ev, (e) => { e.preventDefault(); dropzone.classList.add('is-over'); }));

    ['dragleave', 'drop'].forEach((ev) =>
      dropzone.addEventListener(ev, (e) => { e.preventDefault(); dropzone.classList.remove('is-over'); }));

    dropzone.addEventListener('drop', (e) => {
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) {
        whiteBg.file = f;
        const box = $('#whitebg-status');
        if (box) { box.hidden = true; box.innerHTML = ''; }
        renderWhiteBgFile();
      }
    });

    dropzone.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); }
    });

    $('#whitebg-run').addEventListener('click', runWhiteBg);
  }

  /* ---------- 事件绑定 ---------- */
  function init() {
    const dropzone = $('#dropzone');
    const input = $('#file-input');
    if (!dropzone || !input) return;

    input.addEventListener('change', () => {
      addFiles(input.files);
      input.value = '';
    });

    ['dragenter', 'dragover'].forEach((ev) =>
      dropzone.addEventListener(ev, (e) => { e.preventDefault(); dropzone.classList.add('is-over'); }));

    ['dragleave', 'drop'].forEach((ev) =>
      dropzone.addEventListener(ev, (e) => { e.preventDefault(); dropzone.classList.remove('is-over'); }));

    dropzone.addEventListener('drop', (e) => {
      if (e.dataTransfer && e.dataTransfer.files) addFiles(e.dataTransfer.files);
    });

    dropzone.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); }
    });

    // 分辨率上限
    const maxW = $('#max-w');
    const maxH = $('#max-h');
    function syncMax() {
      const w = Math.max(16, Math.min(20000, Number(maxW.value) || 2048));
      const h = Math.max(16, Math.min(20000, Number(maxH.value) || 2048));
      state.maxW = w;
      state.maxH = h;
      highlightPreset();
      renderFitNote();
    }
    maxW.addEventListener('input', syncMax);
    maxH.addEventListener('input', syncMax);

    /** 「分辨率上限」下面那句说明 */
    function renderFitNote() {
      const note = $('#fit-note');
      if (!note) return;
      if (state.unlimited) {
        note.innerHTML = '不限分辨率，<b>只转换格式</b>，像素尺寸保持不变。';
        return;
      }
      const w = state.maxW;
      const h = state.maxH;
      note.textContent = '最长宽高分别为 ' + w + ' 和 ' + h + ' 像素。保持比例，只缩小，不放大。';
    }

    /** 无限制时，宽高输入与对调按钮没有意义，禁用掉避免误解 */
    function syncUnlimitedUi() {
      const off = state.unlimited;
      [maxW, maxH, $('#swap-wh')].forEach((el) => { if (el) el.disabled = off; });
    }

    $$('.chip[data-preset]').forEach((chip) => {
      chip.addEventListener('click', () => {
        const raw = chip.getAttribute('data-preset');
        if (raw === 'unlimited') {
          state.unlimited = true;
          syncUnlimitedUi();
          highlightPreset();
          renderFitNote();
          return;
        }
        const [w, h] = raw.split('x');
        state.unlimited = false;
        maxW.value = w;
        maxH.value = h;
        syncUnlimitedUi();
        syncMax();
      });
    });

    $('#swap-wh').addEventListener('click', () => {
      if (state.unlimited) return;
      const w = maxW.value;
      maxW.value = maxH.value;
      maxH.value = w;
      syncMax();
    });

    function highlightPreset() {
      $$('.chip[data-preset]').forEach((chip) => {
        const raw = chip.getAttribute('data-preset');
        let on;
        if (raw === 'unlimited') on = state.unlimited;
        else {
          const [w, h] = raw.split('x');
          on = !state.unlimited && Number(w) === state.maxW && Number(h) === state.maxH;
        }
        chip.classList.toggle('is-active', on);
      });
    }

    // 输出格式
    $$('.chip[data-format]').forEach((chip) => {
      chip.addEventListener('click', () => {
        $$('.chip[data-format]').forEach((c) => c.classList.remove('is-active'));
        chip.classList.add('is-active');
        state.format = chip.getAttribute('data-format');
        const qf = $('#quality-field');
        const lossless = state.format === 'image/png';
        qf.style.opacity = lossless ? '.45' : '1';
        qf.style.pointerEvents = lossless ? 'none' : 'auto';
      });
    });

    const quality = $('#quality');
    quality.addEventListener('input', () => {
      state.quality = Number(quality.value) / 100;
      $('#quality-value').textContent = quality.value;
    });

    $('#run-btn').addEventListener('click', run);

    $('#clear-btn').addEventListener('click', () => {
      state.files = [];
      state.results.forEach((r) => { if (r.url) URL.revokeObjectURL(r.url); });
      state.results = [];
      renderFileList();
      clearStatus();
      $('#preview-wrap').hidden = true;
      $('#preview-empty').hidden = false;
      $('#preview-img').removeAttribute('src');
    });

    $('#download-all').addEventListener('click', () => {
      // 依次触发下载（浏览器会逐个保存），第一张已由前面的按钮负责
      state.results.slice(1).forEach((r, i) => {
        setTimeout(() => {
          const a = document.createElement('a');
          a.href = r.url;
          a.download = r.name;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
        }, i * 350);
      });
    });

    // 供自检脚本调用，不在界面上暴露
    window.__toolbox = {
      fitSize: fitSize,
      state: state,
      addFiles: addFiles,
      run: run,
      hasAlpha: hasAlpha,
      whiteBg: whiteBg
    };

    syncMax();
    renderFileList();
    initWhiteBg();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
