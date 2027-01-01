# Conium Acid 的工具箱

这是一个纯静态工具箱。打开 `index.html` 进入首页，在「计算」下点击「展开数学工具」切换页面，也可向下滚动查看所有计算器。「全部工具」可以按功能搜索，例如法向量、特征值或 PDF。计算和文件处理在浏览器中完成。部分旧页面仍会请求页脚访问计数图片。

- 平面几何分为点线作图和解析式作图。可以在图上连线、拖点，或每行输入一条函数或曲线方程。圆、椭圆、抛物线和双曲线支持按几何条件添加。可联立两条曲线求交点，也可用已知点反求参数。
- 解方程支持一元多项式和多元多项式方程组。数列可以输入通项或递推公式，计算第 n 项、前 n 项和与积。计算量较大时，页面会提示缩小范围或简化输入。
- 空间几何可用坐标点、线、面和预置模型建图。坐标中的字母会生成滑条。反求时选一个未知数，其余参数保留当前值，按给定区间数值求解最高 32 次的多项式约束并代回检查。
- 矩阵的特征分析适用于 1 至 6 阶数值方阵。可切换精确式和小数，部分根用所满足的方程和根序号表示。相似判断比较不变因子。
- 图片、视频、格式转换、二维码、UUID、资源包和清单工具均可本地使用。视频编码受浏览器能力与可用内存限制。PDF 转 Word 提取文本，不进行扫描件识别。

支持表达式的输入框配有数学键盘。选中一段式子再按函数键可直接套用函数。长按首页或计算概览的卡片可以调整顺序，使用键盘时可聚焦卡片并按 Alt 和方向键。

计算结果优先显示分数、根式和符号表达式。复杂的实代数数可用定义多项式和隔离区间唯一确定。分母超过 10000 的数值按小数显示，近似计算会标明。图上读数受显示精度限制。

## VeilLink

在首页或「全部工具 → 媒体与文件」打开 [VeilLink](tools-veillink.html)。iPhone 和 iPad 用户可在 [iOS / iPadOS 发送端](tools-veillink.html#ios)卡片点按钮或扫码，用 Safari 直接发送。安卓和另一台 Windows 电脑也能使用[网页发送端](https://cal.pugua.net/veillink/web/)，电脑使用 [VeilLink Windows 客户端](https://github.com/Porgont/VeilLink/releases/tag/v0.2.1) 接收。0.2.0 也可以继续用。

电脑点「网页接收」→「生成配对邀请」。手机扫码生成回执，在电脑扫描或粘贴回执。核对码一致后，在手机网页打开摄像头和麦克风，点「开始发送」。回到客户端首页，分别选「系统相机」→「开启系统相机」和「系统麦克风」→「开启输出」，两者可以同时使用。首次使用按提示安装对应组件。

网页源文件来自 [VeilLink 的 web 目录](https://github.com/Porgont/VeilLink/tree/v0.2.1/web)，含本地二维码组件及许可，部署到 `veillink/web/`。更新镜像时将原始 ZIP、APK 和 `SHA256SUMS.txt` 一起放入 `veillink/downloads/<tag>/`，更新 `test/veillink.mjs` 的版本、页面说明和测试。构建时会校验文件并生成指向本站的二维码。

## 蒲瓜牌直播工具

在首页或「全部工具」搜索「弹幕」进入[蒲瓜牌直播工具](live/index.html)。网页版用于排版、试发弹幕和预览。「场景编辑 → 组件」可长按图层排序，添加倒计时、文本、透明图片或毛玻璃矩形。「样式」里可以更换直播底图。网页和本地版各自保存。

点「下载本地版」后可选「直链下载」或「GitHub 下载」，两处提供同一份 Windows 标准包。弹窗底部的「查看 GitHub 仓库」会在新标签页打开[直播工具项目主页](https://github.com/Porgont/PuguaLive)。要把当前布局和原图一起带走，请在接入指南里选「生成带当前场景的定制 ZIP」。定制包沿用网页版 V4.3，只在本机生成。之后可通过带图 JSON 传递修改，定制包和 JSON 只供自己使用。

Windows 10/11 x64 用户完整解压后，双击 `蒲瓜牌直播工具.exe`。标准包默认使用 WebView2 独立窗口，右击托盘图标可选「用浏览器打开控制台」。点 × 后选「最小化到托盘」可保持直播，选「关闭控制台」将停止服务。点「分离输出」可为单个组件复制链接。把本地控制台复制的链接粘贴到 OBS 浏览器源或 B站直播姬网页素材。公开版不含私人立绘。详见[本地版说明](src/live/README.md)和[更新、配对与远程部署手册](src/live/docs/DEPLOY.md)。

维护站内下载时，从 [PuguaLive Releases](https://github.com/Porgont/PuguaLive/releases) 取出已发布的标准包原件，替换 `live/downloads/` 下的 ZIP，并将版本号、字节数和发布页的 SHA-256 写入 `src/live/site/desktop.json`。运行 `node test/build-home.mjs` 和 `node test/check-live.mjs` 核对文件。构建会同步更新托盘检查所用的 `live/downloads/version.json`。保留 `live/PuguaLive-4.3.zip` 和 `src/live/version.json` 供冻结的场景编辑器使用。

## 使用许可与第三方声明

[使用许可](LICENSE)仅适用于 Conium Acid 有权许可的原创部分。第三方软件、字体和素材分别遵循各自的许可，见[第三方声明](THIRD_PARTY_NOTICES.md)与[随附的许可原文](THIRD_PARTY_LICENSES.txt)。

页脚由 `test/legal.mjs` 读取文档生成，样式和交互在 `src/legal.css`、`src/legal.js`。许可原文汇编由 `test/build-home.mjs` 从 `assets/vendor` 生成。直播工具的许可入口仅在网页编辑器中显示。

## 构建和检查

使用 Node.js 24 或更高版本依次执行下列命令。构建无需安装 npm 包。测试通过后再同步离线文件。

```sh
node test/build-home.mjs
node test/build-transform.mjs
node test/build-calculus.mjs
node test/build-stats.mjs
node test/build-graph.mjs
node test/check-all.mjs
```

- `node test/sync-root.mjs` 在项目上一级生成中文名 HTML。将这些文件放在同一目录，打开 `Conium Acid的工具箱.html`。
- `node test/sync-root.mjs --ios` 向 `ios/Resources` 输出使用原相对路径的独立页面，供已有的 iOS 打包流程使用。
- 直接双击仓库中的英文名页面前，先运行构建命令生成 `assets/offline`。在线部署从 `assets/vendor` 按需读取运行库。
- `test/build-home.mjs` 同时调用 `test/build-live.mjs`，依据文件清单生成 `live/` 下的网页和干净包。直播时请将数据保存在仓库外，勿发布 `data/`、本机素材或凭据。
- 版本和日期来自 `src/version.json`。运行 `node test/bump-version.mjs minor` 后重新构建、测试并同步。

## 维护

新增数学输入时，复用 `src/math-symbols.js` 中的积分键盘和光标插入规则。按输入语法在 `src/math-keyboard.js` 登记目标与可用键，在模板使用 `details[data-keys]`，并在 `test/check-studies.mjs` 验证键盘。只接受整数、数量或范围的控件保留原有输入方式。

新计算器的数值层优先从原式保留精确值，显示时使用 `src/study-math.js` 的格式化方法。不要用浮点结果猜分数或根式。涉及代入或反求参数时传递精确表达式，并保留近似标记。

在 `test/registry.mjs` 管理路径、中文文件名、固定导航、工具分组和搜索词。主栏入口保持固定，新增页面放入对应分类。导航与外观由 `test/inject-surface.mjs` 统一注入。

`test/build-home.mjs` 会调用 `test/build-tools.mjs`。空间几何在 `src/geometry*`，日常工具在 `src/utility/`。矩阵页 `algebra.html` 本身是源文件，其中标记的特征分析引擎和结果视图由 `test/build-transform.mjs` 从 `src/spectrum*.js` 更新。其他根目录 HTML 是构建产物。
