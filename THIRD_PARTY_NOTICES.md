# 第三方开源声明

组件与许可 · 2026 年 12 月 18 日更新

以下是工具箱使用的主要第三方组件。原作者保留各自权利，使用和再分发以相应许可原文为准。下列链接会在新标签页打开。

## 视频与音频

### FFmpeg / ffmpeg.wasm | GPL-2.0-or-later · MIT

视频专业转码使用 @ffmpeg/core 0.12.10 单线程内核，编译时启用了 --enable-gpl、libx264 和 libx265。@ffmpeg/ffmpeg 0.12.15 的 Worker 采用 MIT 许可，内核及其链接的库各有许可要求。

再分发时请注意内核及编解码库的许可要求，包括提供对应源码和构建脚本。下方链接用于识别项目，不能替代对应源码。

[内核](https://www.npmjs.com/package/@ffmpeg/core/v/0.12.10) · [封装库](https://github.com/ffmpegwasm/ffmpeg.wasm) · [FFmpeg 许可](https://ffmpeg.org/legal.html)

### MP4Box.js | BSD-3-Clause

读取视频轨道和编码信息。使用 mp4box 0.5.2，作者为 Telecom ParisTech/TSI/MM/GPAC 的 Cyril Concolato 等。

[项目主页](https://github.com/gpac/mp4box.js)

### lamejs / LAME | LGPL

MP3 编码使用 @breezystack/lamejs 1.2.7，软件包标注 LGPL-3.0，基于 Alex Zhukov 等开发的 lamejs 和 LAME。原包所附的授权问答也一并保留。

[lamejs](https://www.npmjs.com/package/@breezystack/lamejs/v/1.2.7) · [LAME](https://lame.sourceforge.net/)

## 文档与文本

### PDF.js | Apache-2.0

PDF 转 Word 时提取文本。使用 Mozilla 及贡献者的 pdfjs-dist 6.4.299，包括主模块和 Worker。

[项目主页](https://github.com/mozilla/pdf.js)

### docx | MIT

生成 Word 文档。使用 Dolan 及贡献者的 docx 9.5.1。项目将解码器中的四个替换字符改写为等价的 Unicode 转义。

[项目主页](https://github.com/dolanmiu/docx)

### Marked | MIT

将 Markdown 转为 HTML。使用 Christopher Jeffrey 及贡献者的 marked 18.1.1，随附文件还包含上游项目的声明。

[项目主页](https://github.com/markedjs/marked)

### Turndown | MIT

将 HTML 转为 Markdown。使用 Dom Christie 的 turndown 7.2.0。

[项目主页](https://github.com/mixmark-io/turndown)

## 文件、二维码与字体

### 7-Zip / 7z-wasm | LGPL-2.1-or-later · unRAR 限制

资源包解压使用 7z-wasm 1.2.0，基于 Igor Pavlov 的 7-Zip 24.09。7zz.umd.js 和 7zz.wasm 还受 unRAR 条款约束。再分发时还需遵守有关对应源码和构建材料的要求。

[7z-wasm](https://www.npmjs.com/package/7z-wasm/v/1.2.0) · [7-Zip](https://www.7-zip.org/license.txt)

### QR Code Generator | MIT

二维码生成使用 Kazuhiko Arase 的 qrcode-generator 1.4.4。QR Code 是 DENSO WAVE INCORPORATED 的注册商标。

[项目主页](https://github.com/kazuhikoarase/qrcode-generator)

### Noto Sans SC | SIL OFL 1.1

工具箱的 Pugua Sans 为 Noto Sans SC 的子集，字体文件为 pugua-sans.woff2。文件标明 © 2014–2021 Adobe，保留字体名称为 Source。

[字体项目](https://github.com/notofonts/noto-cjk) · [许可原文](https://openfontlicense.org/open-font-license-official-text/)

## 直播与外部服务

### Node.js | MIT 及随附许可

蒲瓜牌直播工具 Windows 本地版内含 Node.js 24.24.0。运行环境及其依赖的完整随附声明位于压缩包内的 PuguaLive/app/runtime/Node-LICENSE.txt。

[Node.js](https://nodejs.org/)

### 外部服务与链接 | 各自的使用条款

访问计数、YSM 工具箱外链、直播平台及音乐服务由各自提供方运营。链接和服务接入不代表获得对方的品牌、音乐、歌词、封面或其他内容的授权。
