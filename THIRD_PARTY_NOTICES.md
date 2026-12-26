# 第三方开源声明

组件与许可 · 2026 年 12 月 26 日更新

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

## 摄影与 RAW 文件

### LibRaw-Wasm / LibRaw / Little CMS | ISC · CDDL 1.0 · MIT

网页版 PS 仅在打开相机 RAW 文件时加载 ybouane 的 libraw-wasm 1.6.0。使用其中的 LibRaw 0.22.1、Little CMS 2.19.1 与 Emscripten 运行时。离线页将解码器交给本地工作线程。此软件部分基于 Independent JPEG Group 的工作。This software is based in part on the work of the Independent JPEG Group.

[封装与构建源码](https://github.com/ybouane/LibRaw-Wasm/tree/909d3ff518958d4c28e64d0293be00fc3ab33685) · [LibRaw 源码](https://github.com/LibRaw/LibRaw/tree/0.22.1) · [Little CMS 源码](https://github.com/mm2/Little-CMS/tree/lcms2.19.1)

### Lensfun 镜头校正数据 | CC BY-SA 3.0

网页版 PS 的镜头配置来自 Lensfun 项目贡献者。选取 Sony E 与 FE 的部分条目，转换为紧凑的系数表。暗角取各焦距和光圈下最远的标定距离。转换后的数据表沿用 CC BY-SA 3.0 许可。

[原始数据库](https://github.com/lensfun/lensfun/blob/4305b30012fc9fff7fe167dafd140116837be698/data/db/mil-sony.xml) · [许可原文](https://creativecommons.org/licenses/by-sa/3.0/)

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

### 标小智无界黑 / LogoSC Unbounded Sans | SIL OFL 1.1

网页版 PS 提供的免费商用标题字体，字体文件为 LogoSCUnboundedSans-Regular.ttf，首次选用时按需下载并缓存到浏览器。© 2022–2023 The Unbounded Sans Project Authors；标小智是上海婷平网络科技有限公司的注册商标。字体文件未作修改，随项目资源分发。

[字体项目](https://github.com/NightFurySL2001/unbounded-sans) · [许可原文](https://openfontlicense.org/open-font-license-official-text/)

### HarmonyOS Sans SC | HarmonyOS Sans 字体许可协议

网页版 PS 提供 HarmonyOS Sans SC 六个字重（Thin / Light / Regular / Medium / Bold / Black，文件为 HarmonyOS_Sans_SC_*.ttf），首次选用时按需下载并缓存到浏览器，© 2021 Huawei Device Co., Ltd.。本软件使用了 HarmonyOS Sans 字体，字体文件未作修改，依据 HarmonyOS Sans Fonts License Agreement 随项目资源提供。使用该字体不代表华为对本软件的认可或背书。

[官方页面](https://developer.huawei.com/consumer/cn/design/resource-V1/) · [许可原文](https://developer.huawei.com/consumer/cn/forum/topic/0202165330236802552?fid=0109140870620153026)

### 思源黑体 / Source Han Sans CN | SIL OFL 1.1

网页版 PS 提供思源黑体可变字体（SourceHanSansCN-VF.ttf，字重 250–900），首次选用时从 Adobe 官方仓库按需下载并缓存到浏览器，不随本软件打包分发。© 2014–2021 Adobe (http://www.adobe.com/)，保留字体名称为 Source。字体文件未作修改。

[字体项目](https://github.com/adobe-fonts/source-han-sans) · [许可原文](https://openfontlicense.org/open-font-license-official-text/)

### 思源宋体 / Source Han Serif CN | SIL OFL 1.1

网页版 PS 提供思源宋体可变字体（SourceHanSerifCN-VF.ttf，字重 250–900），首次选用时从 Adobe 官方仓库按需下载并缓存到浏览器，不随本软件打包分发。© 2014–2021 Adobe (http://www.adobe.com/)，保留字体名称为 Source。字体文件未作修改。

[字体项目](https://github.com/adobe-fonts/source-han-serif) · [许可原文](https://openfontlicense.org/open-font-license-official-text/)

### 得意黑 / Smiley Sans | SIL OFL 1.1

网页版 PS 提供得意黑（SmileySans-Oblique.ttf），首次选用时按需下载并缓存到浏览器。© 2022 atelier-anchor；字体文件未作修改，许可原文见 assets/vendor/licenses/SmileySans-OFL.txt。

[字体项目](https://github.com/atelier-anchor/smiley-sans) · [许可原文](https://openfontlicense.org/open-font-license-official-text/)

### Inter | SIL OFL 1.1

网页版 PS 提供 Inter 可变字体（InterVariable.ttf，字重 100–900），首次选用时从 Inter 官方仓库按需下载并缓存到浏览器，不随本软件打包分发。© The Inter Project Authors；字体文件未作修改。

[字体项目](https://github.com/rsms/inter) · [许可原文](https://openfontlicense.org/open-font-license-official-text/)

### 方正黑体 / 方正书宋 / 方正仿宋 / 方正楷体 | 方正免费字体许可（仅商业发布）

上述四款方正字体不随本软件打包或托管，仅在字体列表中提供方正字库官方页面链接，用户自行下载、安装或导入。方正免费字体仅限商业发布使用，不包含嵌入式用途、APP 嵌入及 WebFont / 在线云字库调用；具体授权范围以方正字库官方说明为准。

[方正字体授权说明](https://www.foundertype.com/index.php/About/powerbus) · [官方帮助](https://www.foundertype.com/plusHelp.html)

### 庞门正道标题体 | 免费商用（不可嵌入、商标、转售）

庞门正道标题体不随本软件打包或托管，仅在字体列表中提供下载说明页链接，用户自行下载、安装或导入。该字体免费商用，但禁止修改、用于商标、转售品及嵌入式用途；具体授权范围以字体作者说明为准。

[字体说明与下载页](https://www.100font.com/thread-89.htm)

## 直播与外部服务

### Node.js | MIT 及随附许可

蒲瓜牌直播工具 Windows 本地版内含 Node.js 24.24.0。运行环境及其依赖的完整随附声明位于压缩包内的 PuguaLive/app/runtime/Node-LICENSE.txt。

[Node.js](https://nodejs.org/)

### 外部服务与链接 | 各自的使用条款

访问计数、YSM 工具箱外链、直播平台及音乐服务由各自提供方运营。链接和服务接入不代表获得对方的品牌、音乐、歌词、封面或其他内容的授权。
