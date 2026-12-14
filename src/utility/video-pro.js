/*
 * 视频工具 · 专业模式
 *
 * 与「快速模式」的分工：
 *   快速模式 = MediaRecorder 实时录制，不下载内核、打开就能用，但受实时管线限制
 *   专业模式 = ffmpeg.wasm 真内核，参数精确、HDR 可控，代价是约 32MB 内核与较慢的速度
 *
 * 专业模式依赖跨源隔离（SharedArrayBuffer），由 sw.js 给本页注入 COOP/COEP。
 * 页面没进隔离状态时这里会明确提示，而不是让用户看着加载卡死。
 */
(function () {
  'use strict';

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  var VENDOR = 'assets/vendor/ffmpeg/';
  var IN_NAME = 'in.bin';
  var OUT_BASE = 'out';

  var state = {
    file: null,
    objUrl: null,
    info: null,
    probe: null,
    ffmpeg: null,
    coreReady: false,
    coreLoading: false,
    running: false,
    cancelled: false,
    result: null,
    logText: '',
    startedAt: 0
  };

  /* ---------- 格式化 ---------- */
  function fmtBytes(n) {
    if (!n) return '0 B';
    if (n < 1024) return n + ' B';
    if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
    if (n < 1073741824) return (n / 1048576).toFixed(1) + ' MB';
    return (n / 1073741824).toFixed(2) + ' GB';
  }

  function fmtDur(s) {
    if (!s || !isFinite(s)) return '未知';
    var m = Math.floor(s / 60);
    var sec = Math.floor(s % 60);
    if (m >= 60) {
      var h = Math.floor(m / 60);
      return h + ' 时 ' + (m % 60) + ' 分';
    }
    return m + ' 分 ' + (sec < 10 ? '0' : '') + sec + ' 秒';
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function setStatus(text, kind) {
    var box = $('#p-status');
    if (!box) return;
    box.hidden = !text;
    box.className = 'note' + (kind === 'err' ? ' t-danger' : kind === 'ok' ? ' t-ok' : '');
    box.textContent = text || '';
  }

  function setProgress(pct, text) {
    var box = $('#p-progress');
    if (!box) return;
    if (pct === null) { box.hidden = true; return; }
    box.hidden = false;
    var fill = $('#p-progress-fill');
    if (fill) fill.style.width = Math.max(0, Math.min(100, pct)) + '%';
    var label = $('#p-progress-text');
    if (label && text) label.textContent = text;
  }

  function appendLog(line) {
    var box = $('#p-log');
    if (!box) return;
    var text = state.logText + line + '\n';
    if (text.length > 4000) text = text.slice(text.length - 4000);
    state.logText = text;
    box.textContent = text;
    box.scrollTop = box.scrollHeight;
  }

  /* ---------- 跨源隔离（已不需要） ----------
   *
   * 早期用多线程内核（core-mt）时必须进跨源隔离才有 SharedArrayBuffer，
   * 于是靠 sw.js 注入 COOP/COEP 再自动刷新一次。多线程内核在 blob worker
   * 里跑 pthread 会函数表错配，最后换成单线程内核（@ffmpeg/core 0.12.10），
   * 而单线程内核完全不碰 SharedArrayBuffer（内核脚本里 SAB / pthread
   * / crossOriginIsolated 都是 0 处引用），隔离就成了纯粹的风险来源：
   * 刷新时机一错就进不去，还平白限制了 Safari / Firefox。
   * 所以整套注入 + 自动刷新都删掉，页面直接加载内核。
   */

  /* ---------- 内核 ----------
   *
   * 本站是纯静态托管（GitHub Pages），响应头改不了，COOP/COEP 只能由 sw.js 注入。
   * 但一旦进了 COEP 上下文，浏览器会拦掉「用网络 URL 创建的 Worker 脚本」
   * （报 ERR_BLOCKED_BY_RESPONSE，require-corp 和 credentialless 都一样），
   * 而用 Blob URL 创建的 Worker 不受影响。
   *
   * ffmpeg.wasm 的标准 FFmpeg 类在 load() 里写死 new Worker(网络URL)，
   * 且它的 classWorkerURL 分支强制 type:"module"（module worker 里没有 importScripts，
   * 内核会加载失败）。所以这里不用它的封装，直接照 814.ffmpeg.js 的消息协议
   * 自建一个轻量客户端，把内核脚本全部先取成 Blob 再创建 classic worker。
   *
   * 协议（与 814.ffmpeg.js 一致）：post {id, type, data}，回 {id, type, data}；
   * 失败回 {id, type:'ERROR', data:string}；LOG / PROGRESS 无 id，单独分发。
   */
  var blobUrls = {};

  function toBlobUrl(path, mime, onBytes) {
    if (blobUrls[path]) return blobUrls[path];
    if (ToolAssets.local) return ToolAssets.prepare(path).then(function () {
      if (onBytes) onBytes(ToolAssets.bytes(path).byteLength);
      return ToolAssets.source(path, mime);
    });
    // 32MB 的 wasm 在弱网下容易半路断掉，失败一次自动重试一轮
    function attempt(n) {
      return fetch(path)
        .then(function (res) {
          if (!res.ok) throw new Error('内核文件获取失败（HTTP ' + res.status + '）：' + path);
          // 流式读，边下边报字节数；老浏览器没有 body 就直接整块拿
          if (!res.body || !res.body.getReader) return res.arrayBuffer();
          var reader = res.body.getReader();
          var chunks = [];
          function pump() {
            return reader.read().then(function (step) {
              if (step.done) {
                var total = chunks.reduce(function (a, c) { return a + c.length; }, 0);
                var out = new Uint8Array(total);
                var off = 0;
                chunks.forEach(function (c) { out.set(c, off); off += c.length; });
                return out;
              }
              chunks.push(step.value);
              if (onBytes) onBytes(step.value.length);
              return pump();
            });
          }
          return pump();
        })
        .catch(function (err) {
          if (n > 0) {
            return new Promise(function (r) { setTimeout(r, 800); }).then(function () { return attempt(n - 1); });
          }
          throw new Error('内核文件获取失败（' + (err && err.message ? err.message : err) + '）：' + path);
        });
    }
    var p = attempt(1)
      .then(function (buf) {
        return URL.createObjectURL(new Blob([buf], { type: mime || 'application/octet-stream' }));
      });
    blobUrls[path] = p;
    // 重试也失败就把缓存清掉，下次还能再试
    p.catch(function () { delete blobUrls[path]; });
    return p;
  }

  function FfmpegLite() {
    this.worker = null;
    this.loaded = false;
    this.seq = 0;
    this.pending = {};
    this.handlers = { log: [], progress: [] };
  }

  FfmpegLite.prototype.on = function (ev, fn) {
    var a = this.handlers[ev];
    if (a && a.indexOf(fn) < 0) a.push(fn);
  };

  FfmpegLite.prototype.off = function (ev, fn) {
    var a = this.handlers[ev];
    if (!a) return;
    var i = a.indexOf(fn);
    if (i >= 0) a.splice(i, 1);
  };

  FfmpegLite.prototype.emit = function (ev, payload) {
    var a = this.handlers[ev] || [];
    for (var i = 0; i < a.length; i++) {
      try { a[i](payload); } catch (e) {}
    }
  };

  FfmpegLite.prototype.post = function (type, data, transfer) {
    var self = this;
    return new Promise(function (resolve, reject) {
      if (!self.worker) { reject(new Error('内核未启动')); return; }
      var id = self.seq++;
      self.pending[id] = { resolve: resolve, reject: reject };
      try {
        self.worker.postMessage({ id: id, type: type, data: data }, transfer || []);
      } catch (err) {
        delete self.pending[id];
        reject(err);
      }
    });
  };

  FfmpegLite.prototype.handle = function (m) {
    if (!m) return;
    if (m.type === 'LOG') { this.emit('log', m.data); return; }
    if (m.type === 'PROGRESS') { this.emit('progress', m.data); return; }
    var cb = this.pending[m.id];
    if (!cb) return;
    delete this.pending[m.id];
    if (m.type === 'ERROR') cb.reject(new Error(String(m.data)));
    else cb.resolve(m.data);
  };

  // file: 的不透明来源不允许 Worker 再用 importScripts 读取另一个本地 Blob。
  // 把单线程内核与消息处理器打成同一个脚本，通过结构化克隆传入 wasmBinary。
  function localWorker(){
    let core;
    self.onmessage=async function(event){
      const {id,type,data}=event.data;
      try{
        let result=true;
        switch(type){
          case 'LOAD':
            core=await createFFmpegCore({wasmBinary:data.binary});
            core.setLogger(message=>self.postMessage({type:'LOG',data:message}));
            core.setProgress(message=>self.postMessage({type:'PROGRESS',data:message}));
            break;
          case 'WRITE_FILE':core.FS.writeFile(data.path,data.data);break;
          case 'READ_FILE':result=core.FS.readFile(data.path,{encoding:'binary'});break;
          case 'DELETE_FILE':
            if(core.FS.analyzePath(data.path).exists)core.FS.unlink(data.path);
            break;
          case 'EXEC':
            core.setTimeout(data.timeout);
            try{core.exec(...data.args);result=core.ret;}finally{core.reset();}
            break;
          default:throw Error('不支持的内核操作');
        }
        self.postMessage({id,type,data:result},result instanceof Uint8Array?[result.buffer]:[]);
      }catch(err){
        self.postMessage({id,type:'ERROR',data:String(err)});
      }
    };
  }
  function localKernel(onBytes){
    const js=VENDOR+'ffmpeg-core.js',wasm=VENDOR+'ffmpeg-core.wasm';
    return Promise.all([ToolAssets.prepare(js),ToolAssets.prepare(wasm)]).then(()=>{
      const binary=ToolAssets.bytes(wasm);
      if(onBytes)onBytes(binary.byteLength);
      const blob=new Blob([ToolAssets.bytes(js),'\n;(',localWorker.toString(),')();\n'],{type:'text/javascript'});
      return [URL.createObjectURL(blob),binary];
    });
  }
  FfmpegLite.prototype.load = function (onBytes, onStaged) {
    var self = this;
    const local=ToolAssets.local;
    const loader=local?localKernel(onBytes):Promise.all([
      toBlobUrl(VENDOR + '814.ffmpeg.js', 'text/javascript', onBytes),
      toBlobUrl(VENDOR + 'ffmpeg-core.js', 'text/javascript', onBytes),
      toBlobUrl(VENDOR + 'ffmpeg-core.wasm', 'application/wasm', onBytes)
    ]);
    return loader.then(function (u) {
      try{
        if(self.stopped)throw new Error('已取消');
        if(onStaged)onStaged();
        self.worker=new Worker(u[0]);
      }finally{
        if(local)URL.revokeObjectURL(u[0]);
      }
      self.worker.onmessage = function (e) { self.handle(e.data); };
      self.worker.onerror = function (ev) {
        self.terminate();
        if(state.ffmpeg===self){state.ffmpeg=null;state.coreReady=false;state.coreLoading=false;}
        self.emit('log',{type:'stderr',message:'内核工作线程出错，'+((ev&&ev.message)||'请检查本地文件是否完整')});
      };
      const args=local?{binary:u[1]}:{coreURL:u[1],wasmURL:u[2],workerURL:u[1]};
      return self.post('LOAD',args).then(function(){self.loaded=true;});
    });
  };
  FfmpegLite.prototype.exec = function (args, timeout) {
    return this.post('EXEC', { args: args, timeout: typeof timeout === 'number' ? timeout : -1 });
  };

  FfmpegLite.prototype.writeFile = function (path, data) {
    var buf = data instanceof Uint8Array ? data : new Uint8Array(data);
    return this.post('WRITE_FILE', { path: path, data: buf }, [buf.buffer]);
  };

  FfmpegLite.prototype.readFile = function (path) {
    return this.post('READ_FILE', { path: path, encoding: 'binary' });
  };

  FfmpegLite.prototype.deleteFile = function (path) {
    return this.post('DELETE_FILE', { path: path });
  };

  FfmpegLite.prototype.terminate = function () {
    this.stopped=true;
    if (this.worker) {
      try { this.worker.terminate(); } catch (e) {}
      this.worker = null;
    }
    for (var id in this.pending) {
      try { this.pending[id].reject(new Error('内核已终止')); } catch (e) {}
    }
    this.pending = {};
    this.loaded = false;
  };

  function ensureCore() {
    if (state.coreReady && state.ffmpeg) return Promise.resolve(state.ffmpeg);
    if (state.coreLoading) return Promise.reject(new Error('内核正在加载，请稍候'));

    state.coreLoading = true;
    var t0 = Date.now();
    var inst = new FfmpegLite();
    state.ffmpeg=inst;

    inst.on('log', function (e) {
      if (e && e.message) appendLog(e.message);
    });
    inst.on('progress', onProgress);

    // 三个内核文件合计约 32.3MB（decimal），用来算下载百分比
    var KERNEL_BYTES = 32347655;
    var gotBytes = 0;
    var lastPaint = 0;
    function onBytes(n) {
      if(inst.stopped)return;
      gotBytes += n;
      var now = Date.now();
      if (now - lastPaint < 200 && gotBytes < KERNEL_BYTES) return;
      lastPaint = now;
      var mb = gotBytes / 1048576;
      var all = KERNEL_BYTES / 1048576;
      setProgress(Math.min(98, (gotBytes / KERNEL_BYTES) * 100),
        '正在载入内核（' + mb.toFixed(1) + ' / ' + all.toFixed(1) + ' MB），首次会下完整个内核…');
    }

    setProgress(0, '正在载入内核（约 30.8MB，首次较慢；之后会走缓存）…');

    return inst.load(onBytes, function () {
      setProgress(99, '内核已下载，正在初始化…');
    }).then(function () {
      if(inst.stopped||state.ffmpeg!==inst)throw new Error('已取消');
      state.ffmpeg = inst;
      state.coreReady = true;
      if(state.ffmpeg!==inst){inst.terminate();throw err;}
      state.coreLoading = false;
      setProgress(null);
      setStatus('内核就绪（' + ((Date.now() - t0) / 1000).toFixed(1) + ' 秒）', 'ok');
      syncUi();
      return inst;
    }).catch(function (err) {
      state.coreLoading = false;
      setProgress(null);
      if(state.ffmpeg===inst)state.ffmpeg=null;
      try { inst.terminate(); } catch (e) {}
      throw err;
    });
  }

  function onProgress(e) {
    if (!state.running || !e) return;
    var p = typeof e.progress === 'number' ? e.progress : 0;
    if (p <= 0) return;
    var pct = Math.max(0, Math.min(99.5, p * 100));
    var text = '转码中 ' + pct.toFixed(1) + '%';
    var dur = state.info && state.info.duration;
    if (dur > 0 && p > 0) {
      var elapsed = (Date.now() - state.startedAt) / 1000;
      var full = elapsed / p;
      var eta = full - elapsed;
      if (eta > 0 && isFinite(eta)) text += ' · 剩余约 ' + fmtDur(eta);
    }
    setProgress(pct, text);
  }

  /* ---------- 选文件 ---------- */
  function pickFile(file) {
    if(state.running){setStatus('请先停止当前转码，再选择文件。','err');return;}
    if (!file) return;
    releaseFile();

    state.file = file;
    state.objUrl = URL.createObjectURL(file);
    state.result = null;
    state.probe = null;

    var list = $('#p-file-list');
    if (list) {
      list.hidden = false;
      list.innerHTML = '<div class="file-item"><span class="file-name">' + escapeHtml(file.name) +
        '</span><span class="file-size">' + fmtBytes(file.size) + '</span></div>';
    }

    setStatus('正在读取视频信息…');

    var v = document.createElement('video');
    v.preload = 'metadata';
    v.muted = true;
    v.setAttribute('playsinline', '');
    v.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;';
    var done = false;

    function fin(info, err) {
      if (done) return;
      done = true;
      try { v.removeAttribute('src'); v.load(); v.remove(); } catch (e) {}
      if(file!==state.file||state.running)return;
      if (err) {
        state.info = null;
        setStatus(err, 'err');
      } else {
        state.info = info;
        countSizeWarning();
        setStatus('已选择：' + info.width + ' × ' + info.height + ' · ' + fmtDur(info.duration) +
          '（点「开始转码」后才会分析编码与 HDR）');
      }
      syncUi();
    }

    v.onloadedmetadata = function () {
      fin({ width: v.videoWidth, height: v.videoHeight, duration: v.duration });
    };
    v.onerror = function () {
      fin(null, '浏览器无法解码这个文件，可能编码或容器比较特殊');
    };
    setTimeout(function () { if (!done) fin(null, '读取超时，文件可能过大或格式特殊'); }, 15000);

    v.src = state.objUrl;
    v.load();
  }

  function countSizeWarning() {
    var warn = $('#p-size-warn');
    if (!warn) return;
    if (!state.file) { warn.hidden = true; return; }
    var mb = state.file.size / 1048576;
    if (mb > 800) {
      warn.hidden = false;
      warn.className = 'note t-danger';
      warn.textContent = '文件 ' + fmtBytes(state.file.size) +
        '，超过浏览器内转码的稳妥范围（约 800MB）。内核要把整个文件读进内存，很可能中途失败；大文件建议交给本地 ffmpeg。';
    } else if (mb > 300) {
      warn.hidden = false;
      warn.className = 'note';
      warn.textContent = '文件 ' + fmtBytes(state.file.size) + '，转码期间内存占用较高，建议关掉其他标签页。';
    } else {
      warn.hidden = true;
    }
  }

  function clearOutput(){
    if(state.result?.url)URL.revokeObjectURL(state.result.url);
    state.result=null;
    const box=$('#p-result-wrap'),video=$('#p-preview'),save=$('#p-save');
    if(box)box.hidden=true;
    if(video){video.removeAttribute('src');video.load();}
    if(save)save.removeAttribute('href');
  }

  function releaseFile() {
    clearOutput();
    if (state.objUrl) { URL.revokeObjectURL(state.objUrl); state.objUrl = null; }
    state.file = null;
    state.info = null;
    state.probe = null;
    var list = $('#p-file-list');
    if (list) { list.hidden = true; list.innerHTML = ''; }
    var warn = $('#p-size-warn');
    if (warn) warn.hidden = true;
  }

  /* ---------- 控件取值 ---------- */
  function readOpts() {
    var val = function (id) { var el = $('#' + id); return el ? el.value : ''; };
    var num = function (id) { var el = $('#' + id); return el ? Number(el.value) : 0; };
    return {
      container: val('p-container') || 'mp4',
      vmode: val('p-vmode') || 'encode',
      codec: val('p-codec') || 'h264',
      qmode: val('p-qmode') || 'crf',
      crf: num('p-crf') || 23,
      bitrate: num('p-bitrate') || 8,
      scale: val('p-scale') || 'source',
      fps: num('p-fps') || 0,
      hdr: val('p-hdr') || 'auto',
      audio: val('p-audio') || 'aac'
    };
  }

  function codecFitsContainer(codec, container) {
    if (container === 'webm') return codec === 'vp9';
    if (container === 'mp4') return codec === 'h264' || codec === 'h265';
    return true;
  }

  /* 源视频编码能不能原样装进目标容器（不重编码时用）。
     mp4 不认 vp9/vp8，webm 不认 hevc，mkv 什么都认。 */
  function videoFitsContainer(codec, container) {
    var c = (codec || '').toLowerCase();
    if (!c) return true;
    if (container === 'mkv') return true;
    if (container === 'mp4') return /h264|avc|hevc|h265|av1|av01|mpeg4/.test(c);
    if (container === 'webm') return /vp8|vp9|av1|av01/.test(c);
    return true;
  }

  function audioFitsContainer(codec, container) {
    if (!codec) return true;
    var a = codec.toLowerCase();
    if (container === 'mp4') return /aac|mp3|ac3|eac3|alac|pcm/.test(a);
    if (container === 'webm') return /opus|vorbis/.test(a);
    return true;
  }

  function audioWord(codec) {
    if (!codec) return '';
    return codec.split(/[\s(]/)[0].toLowerCase();
  }

  /* ---------- 流信息解析 ---------- */
  function parseStreams(text) {
    var out = { video: null, audio: null };

    var vm = text.match(/Stream #\d+:\d+(?:\[[^\]]+\])?(?:[^:]*)?: Video: ([^\n]+)/i);
    var am = text.match(/Stream #\d+:\d+(?:\[[^\]]+\])?(?:[^:]*)?: Audio: ([^\n]+)/i);

    if (vm) {
      var v = vm[1];
      var pix = (v.match(/(yuv\w+|p010le|p016le|gbrp\w*)/) || [])[1] || '';
      out.video = {
        codec: (v.split(/[,()]/)[0] || '').trim(),
        detail: v.trim(),
        pixFmt: pix,
        tenBit: /10le|p010|Main 10|10 bit/i.test(v),
        hdr: /smpte2084|smpte-st-2084|arib-std-b67|bt2020/i.test(v),
        trc: /smpte2084|smpte-st-2084/.test(v) ? 'smpte2084'
          : /arib-std-b67/.test(v) ? 'arib-std-b67' : '',
        dolbyVision: /dovi|dvhe|dvh1|dolby vision/i.test(v),
        hdr10plus: /smpte2094|hdr10\+/i.test(v)
      };
    }
    if (am) {
      var a = am[1];
      out.audio = { codec: (a.split(/[,()]/)[0] || '').trim(), detail: a.trim() };
    }
    return out;
  }

  function analyzeSource(ffmpeg) {
    return new Promise(function (resolve) {
      var lines = [];
      function onLog(e) { if (e && e.message) lines.push(e.message); }
      ffmpeg.on('log', onLog);
      ffmpeg.exec(['-hide_banner', '-i', IN_NAME, '-t', '0.01', '-f', 'null', '-'])
        .catch(function () {})
        .then(function () {
          try { ffmpeg.off('log', onLog); } catch (e) {}
          if(ffmpeg!==state.ffmpeg){resolve(null);return;}
          state.probe = parseStreams(lines.join('\n'));
          renderProbe();
          resolve(state.probe);
        });
    });
  }

  function renderProbe() {
    var host = $('#p-diag');
    if (!host) return;
    var p = state.probe || {};
    var rows = '';

    rows += '<div><dt>文件</dt><dd>' + escapeHtml(state.file ? state.file.name : '') +
      '（' + fmtBytes(state.file ? state.file.size : 0) + '）</dd></div>';
    if (state.info) {
      rows += '<div><dt>画面</dt><dd>' + state.info.width + ' × ' + state.info.height + '</dd></div>';
      rows += '<div><dt>时长</dt><dd>' + fmtDur(state.info.duration) + '</dd></div>';
    }
    if (p.video) {
      rows += '<div><dt>视频编码</dt><dd>' + escapeHtml(p.video.codec) + '</dd></div>';
      rows += '<div><dt>像素格式</dt><dd>' + escapeHtml(p.video.pixFmt || '未识别') + '</dd></div>';
      rows += '<div><dt>动态范围</dt><dd' + (p.video.hdr ? ' class="t-ok"' : '') + '>' +
        (p.video.hdr ? 'HDR' + (p.video.trc ? '（' + p.video.trc + '）' : '') : 'SDR') +
        (p.video.dolbyVision ? ' · Dolby Vision' : '') +
        (p.video.hdr10plus ? ' · HDR10+' : '') + '</dd></div>';
    }
    if (p.audio) {
      rows += '<div><dt>音频编码</dt><dd>' + escapeHtml(p.audio.codec) + '</dd></div>';
    }
    host.innerHTML = rows;

    // 检测到 HDR 时把默认策略切到「保留」
    var hdrSel = $('#p-hdr');
    if (hdrSel && p.video && p.video.hdr && hdrSel.value === 'auto') {
      hdrSel.value = 'keep';
      syncUi();
    }
    // Dolby Vision / HDR10+ 只能靠无损封装保住
    var tip = $('#p-hdr-tip');
    if (tip) {
      if (p.video && (p.video.dolbyVision || p.video.hdr10plus)) {
        tip.hidden = false;
        tip.className = 'note t-danger';
        tip.textContent = '源带' + (p.video.dolbyVision ? ' Dolby Vision' : '') +
          (p.video.hdr10plus ? ' HDR10+ 动态元数据' : '') +
          '。重编码会丢掉这部分元数据，只有「不重编码（原样复制）」能完整保留。';
      } else {
        tip.hidden = true;
      }
    }
  }

  /* ---------- 参数构建 ---------- */
  function buildArgs(opts, srcName, outExt) {
    var args = ['-hide_banner', '-y', '-i', srcName];
    var pv = state.probe && state.probe.video;

    if (opts.vmode === 'copy') {
      args.push('-c:v', 'copy');
    } else {
      var enc = { h264: 'libx264', h265: 'libx265', vp9: 'libvpx-vp9' }[opts.codec] || 'libx265';
      args.push('-c:v', enc);
      args.push('-preset', 'veryfast');

      if (opts.qmode === 'bitrate') {
        args.push('-b:v', opts.bitrate + 'M');
        args.push('-maxrate', (opts.bitrate * 1.5).toFixed(1) + 'M');
        args.push('-bufsize', (opts.bitrate * 2).toFixed(1) + 'M');
      } else if (opts.codec === 'vp9') {
        args.push('-crf', String(opts.crf), '-b:v', '0');
      } else {
        args.push('-crf', String(opts.crf));
      }

      var filters = [];

      if (opts.hdr === 'sdr') {
        // HDR -> SDR：zscale 线性化 + tonemap + 回到 bt709
        filters.push('zscale=t=linear:npl=100');
        filters.push('format=gbrpf32le');
        filters.push('zscale=p=bt709');
        filters.push('tonemap=hable:desat=0');
        filters.push('zscale=t=bt709:m=bt709:r=tv');
        filters.push('format=yuv420p');
        args.push('-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-color_range', 'tv');
      } else {
        var h = opts.scale === 'source' ? 0 : parseInt(opts.scale, 10);
        if (h) filters.push('scale=-2:' + h);

        if (opts.hdr === 'keep' && opts.codec !== 'vp9') {
          args.push('-pix_fmt', 'yuv420p10le');
          args.push('-color_primaries', 'bt2020');
          args.push('-color_trc', (pv && pv.trc) || 'smpte2084');
          args.push('-colorspace', 'bt2020nc');
          args.push('-color_range', 'tv');
          if (opts.codec === 'h265') {
            args.push('-x265-params', 'hdr10=1:hdr10-opt=1');
          }
        } else if (opts.codec !== 'vp9') {
          args.push('-pix_fmt', 'yuv420p');
        }
      }

      if (filters.length) args.push('-vf', filters.join(','));
      if (opts.fps) args.push('-r', String(opts.fps));
    }

    if (opts.audio === 'none') {
      args.push('-an');
    } else if (opts.audio === 'copy') {
      args.push('-c:a', 'copy');
    } else if (opts.audio === 'opus') {
      args.push('-c:a', 'libopus', '-b:a', '128k');
    } else {
      args.push('-c:a', 'aac', '-b:a', '192k');
    }

    if (outExt === 'mp4') {
      args.push('-movflags', '+faststart');
      if (opts.codec === 'h265' && opts.vmode !== 'copy') args.push('-tag:v', 'hvc1');
    }

    args.push(OUT_BASE + '.' + outExt);
    return args;
  }

  /* ---------- 运行 ---------- */
  var jobId=0;
  function run() {
    if (state.running) return Promise.resolve();
    if (!state.file) { setStatus('请先选择视频', 'err'); return Promise.resolve(); }

    var opts = readOpts();
    var outExt = opts.container;

    // 这个内核（ffmpeg.wasm 单线程）里 H.265 与 VP9 编码器实测不可用：x265 一帧都不出就卡死，
    // libvpx 首帧就内存越界。所以编码只走 H.264，并在选到不可用组合时明确提示，不静默跑错。
    if (opts.vmode === 'encode') {
      if (opts.codec === 'h265' || opts.codec === 'vp9') {
        setStatus('当前内核的 H.265 / VP9 编码器跑不起来（实测卡死或崩溃），编码只能选 H.264。要原样保留 HDR，请把视频处理改成「不重编码」。', 'err');
        return Promise.resolve();
      }
      if (outExt === 'webm') {
        setStatus('webm 容器需要 VP9，而 VP9 在当前内核不可用。编码请选 mp4 + H.264。', 'err');
        return Promise.resolve();
      }
      if (opts.hdr === 'keep') {
        setStatus('保留 HDR 需要 10-bit 的 H.265/VP9 编码器，当前内核没有可用的编码器能做到。两条路：视频处理选「不重编码」（HDR 与元数据完整保留），或动态范围选「转成 SDR」。', 'err');
        return Promise.resolve();
      }
    }

    // 容器容不下所选编码时，直接把下拉改正，不静默跑错参数
    if (opts.vmode === 'encode' && !codecFitsContainer(opts.codec, outExt)) {
      var sel = $('#p-codec');
      if (sel) sel.value = 'h264';
      syncUi();
      setStatus('这个容器放不下所选编码，已改成 H.264，再点一次开始', 'err');
      return Promise.resolve();
    }

    const ticket=++jobId;
    clearOutput();
    state.running = true;
    state.cancelled = false;
    state.result = null;
    state.startedAt = Date.now();
    syncUi();

    var t0 = Date.now();

    return ensureCore()
      .then(function (ffmpeg) {
        if(ticket!==jobId)return;
        setStatus('正在把文件读入内核内存…（' + fmtBytes(state.file.size) + '，大文件较慢）');
        setProgress(0, '读取文件…');
        return state.file.arrayBuffer().then(function (buf) {
          return ffmpeg.writeFile(IN_NAME, new Uint8Array(buf));
        });
      })
      .then(function () {
        setStatus('正在分析源文件…');
        if(ticket===jobId)return analyzeSource(state.ffmpeg);
      })
      .then(function () {
        if (ticket!==jobId||state.cancelled) return null;

        // 不重编码时，源编码装不进目标容器就只能换容器（MKV 全兼容），
        // 绝不能硬塞，否则 ffmpeg 会在封装阶段报错，白跑一场
        if (opts.vmode === 'copy') {
          var srcV = state.probe && state.probe.video ? state.probe.video.codec : '';
          if (srcV && !videoFitsContainer(srcV, outExt)) {
            var before = outExt;
            outExt = 'mkv';
            setStatus('源视频是 ' + srcV + '，' + before + ' 容器装不下，已改成 MKV 原样封装（画质与 HDR 元数据都不受影响）', 'err');
          }
        }

        var audio = opts.audio;
        var srcAudio = state.probe && state.probe.audio ? audioWord(state.probe.audio.codec) : '';
        if (audio === 'copy' && srcAudio && !audioFitsContainer(srcAudio, outExt)) {
          audio = outExt === 'webm' ? 'opus' : 'aac';
          setStatus('源音频是 ' + srcAudio + '，' + outExt + ' 容器放不下，已自动转成 ' + audio.toUpperCase(), 'err');
        }

        var useOpts = Object.assign({}, opts, { audio: audio });
        var args = buildArgs(useOpts, IN_NAME, outExt);

        setStatus('开始转码…');
        setProgress(0, '转码中…');

        return state.ffmpeg.exec(args).then(function (code) {
          if(code!==0)throw new Error('编码器返回错误 '+code+'，请检查容器和编码格式');
          return useOpts;
        });
      })
      .then(function (useOpts) {
        if (ticket!==jobId||!useOpts) return null;
        setProgress(99.5, '写出文件…');
        return state.ffmpeg.readFile(OUT_BASE + '.' + outExt).then(function (data) {
          if(ticket===jobId)finish(data, outExt, useOpts, t0);
        });
      })
      .catch(function (err) {
        if(ticket!==jobId)return;
        setProgress(null);
        if (state.cancelled) setStatus('已取消');
        else setStatus('转码失败：' + (err && err.message ? err.message : err) + '（内核日志见下方）', 'err');
      })
      .then(function () {
        if(ticket!==jobId)return;
        return cleanupFs(outExt).then(function(){
          if(ticket!==jobId)return;
          state.running=false;syncUi();
        });
      });
  }

  function finish(data, outExt, opts, t0) {
    var bytes = data && data.length ? data.length : 0;
    if(!bytes)throw new Error('编码器没有输出视频，请检查输入文件与设置。');
    var mime = outExt === 'webm' ? 'video/webm' : outExt === 'mkv' ? 'video/x-matroska' : 'video/mp4';
    var blob = new Blob([data], { type: mime });

    var base = state.file.name.replace(/\.[^.]+$/, '');
    var tag;
    if (opts.vmode === 'copy') {
      tag = 'copy';
    } else {
      tag = opts.codec;
      if (opts.hdr === 'keep') tag += '-hdr';
      else if (opts.hdr === 'sdr') tag += '-sdr';
      if (opts.scale !== 'source') tag += '-' + opts.scale + 'p';
      if (opts.fps) tag += '-' + opts.fps + 'fps';
    }
    var name = base + '-' + tag + '.' + outExt;

    var url = URL.createObjectURL(blob);
    state.result = { blob: blob, url: url, name: name, size: bytes };

    var wrap = $('#p-result-wrap');
    if (wrap) wrap.hidden = false;
    var v = $('#p-preview');
    var tip = $('#p-preview-tip');
    if (tip) { tip.hidden = true; tip.textContent = ''; }
    if (v) {
      v.src = url;
      v.load();
      // 有的浏览器在跑完 wasm 后会卡住媒体管线，预览一直不出画面。
      // 这时候别让用户以为转码失败：照实说明，并提示直接下载。
      var ok = false;
      v.onloadedmetadata = function () { ok = true; if (tip) tip.hidden = true; };
      setTimeout(function () {
        if (ok || !tip || state.result?.url!==url) return;
        tip.hidden = false;
        tip.textContent = '预览没能加载出来（部分浏览器在转码后会卡住视频解码）。文件已经正常生成，点「下载结果」用本地播放器打开即可。';
      }, 10000);
    }

    var stats = $('#p-result-stats');
    if (stats) {
      var rows = '';
      rows += '<div><dt>输出文件</dt><dd>' + escapeHtml(name) + '</dd></div>';
      rows += '<div><dt>体积</dt><dd>' + fmtBytes(bytes) + '</dd></div>';
      rows += '<div><dt>用时</dt><dd>' + ((Date.now() - t0) / 1000).toFixed(1) + ' 秒</dd></div>';
      rows += '<div><dt>视频</dt><dd>' + (opts.vmode === 'copy' ? '原样复制（未重编码）' : opts.codec.toUpperCase()) + '</dd></div>';
      rows += '<div><dt>音频</dt><dd>' + (opts.audio === 'none' ? '已移除' : opts.audio === 'copy' ? '原样复制' : opts.audio.toUpperCase()) + '</dd></div>';
      rows += '<div><dt>HDR</dt><dd>' + (opts.hdr === 'keep' ? '保留 HDR 元数据' : opts.hdr === 'sdr' ? '已转 SDR' : '跟随源') + '</dd></div>';
      stats.innerHTML = rows;
    }

    var dl = $('#p-save');
    if (dl) { dl.href = url; dl.download = name; }

    setProgress(100, '完成');
    setStatus('完成：' + name + '（' + fmtBytes(bytes) + '）', 'ok');
  }

  function cleanupFs(ext) {
    const ffmpeg=state.ffmpeg;
    if (!ffmpeg || !state.coreReady) return Promise.resolve();
    // 只回收这一次作业的输入和目标文件。取消或转换失败时，文件可能尚未创建。
    return Promise.allSettled([IN_NAME,OUT_BASE+'.'+ext].map(function (path) {
      return ffmpeg.deleteFile(path);
    }));
  }
  function cancel() {
    if (!state.running) return;
    jobId++;
    state.cancelled = true;
    setStatus('正在中止…');
    try { if (state.ffmpeg) state.ffmpeg.terminate(); } catch (e) {}
    state.ffmpeg = null;
    state.coreReady = false;
    state.coreLoading = false;
    state.running = false;
    setProgress(null);
    setStatus('已取消。内核已释放，下次使用需要重新加载。');
    syncUi();
  }

  /* ---------- 界面同步 ---------- */
  function syncUi() {
    var runBtn = $('#p-run');
    var cancelBtn = $('#p-cancel');
    var clearBtn = $('#p-clear');
    if (runBtn) runBtn.disabled = !state.file || state.running;
    if (cancelBtn) cancelBtn.hidden = !state.running;
    if (clearBtn) clearBtn.disabled = !state.file || state.running;

    var opts = readOpts();

    var codecSel = $('#p-codec');
    if (codecSel) {
      $$('option', codecSel).forEach(function (o) {
        // 内核里跑不起来的编码器（H.265 / VP9）永久置灰，不让人点出必然失败的组合
        o.disabled = !!o.getAttribute('data-unavailable') || !codecFitsContainer(o.value, opts.container);
      });
      if (!codecFitsContainer(codecSel.value, opts.container) || codecSel.value === 'h265' || codecSel.value === 'vp9') {
        codecSel.value = 'h264';
      }
    }

    var isCopy = opts.vmode === 'copy';
    ['p-codec', 'p-qmode', 'p-crf', 'p-bitrate', 'p-scale', 'p-fps'].forEach(function (id) {
      var el = $('#' + id);
      if (el) el.disabled = isCopy;
    });

    var crfField = $('#p-crf-field');
    var brField = $('#p-bitrate-field');
    if (crfField) crfField.hidden = opts.qmode !== 'crf';
    if (brField) brField.hidden = opts.qmode !== 'bitrate';

    // 复制模式下 HDR 选项无意义，置灰并说明
    var hdrSel = $('#p-hdr');
    if (hdrSel) {
      hdrSel.disabled = isCopy;
      // 「保留 HDR」只有不重编码才做得到（内核没有可用的 10-bit 编码器），编码时置灰
      $$('option', hdrSel).forEach(function (o) { if (o.value === 'keep') o.disabled = !isCopy; });
      if (!isCopy && hdrSel.value === 'keep') hdrSel.value = 'sdr';
    }

    // 音频选项：容器不支持时禁用对应项
    var audioSel = $('#p-audio');
    if (audioSel) {
      $$('option', audioSel).forEach(function (o) {
        if (o.value === 'opus') o.disabled = opts.container === 'mp4';
        if (o.value === 'aac') o.disabled = opts.container === 'webm';
      });
      if (audioSel.value === 'opus' && opts.container === 'mp4') audioSel.value = 'aac';
      if (audioSel.value === 'aac' && opts.container === 'webm') audioSel.value = 'opus';
    }

    var hdrTip = $('#p-hdr-tip');
    if (hdrTip && isCopy && !hdrTip.textContent) hdrTip.hidden = true;
  }

  /* ---------- 模式切换 ---------- */
  function setMode(mode) {
    var quick = $('#v-quick');
    var pro = $('#v-pro');
    var bq = $('#v-mode-quick');
    var bp = $('#v-mode-pro');
    var note = $('#v-mode-note');
    if (!quick || !pro) return;

    var isPro = mode === 'pro';
    quick.hidden = isPro;
    pro.hidden = !isPro;

    if (bq) {
      bq.classList.toggle('is-active', !isPro);
      bq.setAttribute('aria-selected', String(!isPro));
    }
    if (bp) {
      bp.classList.toggle('is-active', isPro);
      bp.setAttribute('aria-selected', String(isPro));
    }
    if (note) {
      note.textContent = isPro
        ? '专业模式：跑真 ffmpeg 内核，参数精确、能把 HDR 转成 SDR；完整保留 HDR 要用「不重编码」。速度比实时慢，长视频耗时较久，首次使用需下载约 32MB 内核。'
        : '快速模式：浏览器实时录制，打开即用，长视频和 4K 可能掉帧。';
    }
    if (isPro) syncUi();
  }

  /* ---------- 初始化 ---------- */
  function init() {
    var mq = $('#v-mode-quick');
    var mp = $('#v-mode-pro');
    if (mq) mq.addEventListener('click', function () { setMode('quick'); });
    if (mp) mp.addEventListener('click', function () { setMode('pro'); });

    var input = $('#p-file-input');
    if (input) {
      input.addEventListener('change', function () {
        if (input.files && input.files[0]) pickFile(input.files[0]);
      });
    }

    var drop = $('#p-drop');
    if (drop) {
      ['dragenter', 'dragover'].forEach(function (ev) {
        drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('is-over'); });
      });
      ['dragleave', 'drop'].forEach(function (ev) {
        drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('is-over'); });
      });
      drop.addEventListener('drop', function (e) {
        var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (f) pickFile(f);
      });
    }

    var runBtn = $('#p-run');
    if (runBtn) runBtn.addEventListener('click', function () { run(); });

    var cancelBtn = $('#p-cancel');
    if (cancelBtn) cancelBtn.addEventListener('click', cancel);

    var clearBtn = $('#p-clear');
    if (clearBtn) {
      clearBtn.addEventListener('click', function () {
        if (state.result && state.result.url) URL.revokeObjectURL(state.result.url);
        state.result = null;
        releaseFile();
        var wrap = $('#p-result-wrap');
        if (wrap) wrap.hidden = true;
        var log = $('#p-log');
        if (log) log.textContent = '';
        state.logText = '';
        var diag = $('#p-diag');
        if (diag) diag.innerHTML = '';
        setStatus('');
        syncUi();
      });
    }

    ['p-container', 'p-vmode', 'p-codec', 'p-qmode', 'p-scale', 'p-hdr', 'p-audio']
      .forEach(function (id) {
        var el = $('#' + id);
        if (el) el.addEventListener('change', syncUi);
      });

    syncUi();
  }

  /* 测试钩子：自检脚本要能直接驱动这套流程，不依赖真实点击 */
  window.__videoPro = {
    state: state,
    pick: pickFile,
    run: run,
    cancel: cancel,
    opts: readOpts,
    setMode: setMode,
    ensureCore: ensureCore
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
