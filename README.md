# Conium Acid 的工具箱

这是一个纯静态工具箱。打开 `index.html` 进入首页，在「计算」下切换数学页面。「全部工具」可以按功能搜索，例如法向量、特征值或 PDF。计算和文件处理在浏览器中完成。部分旧页面仍会请求页脚访问计数图片。

- 空间几何可用坐标点、线、面和预置模型建图。坐标中的字母会生成滑条。反求时选一个未知数，其余参数保留当前值，按给定区间数值求解最高 32 次的多项式约束并代回检查。
- 矩阵的特征分析适用于 1 至 6 阶数值方阵。可切换精确式和小数，部分根用所满足的方程和根序号表示。相似判断比较不变因子。
- 图片、视频、格式转换、二维码、UUID、资源包和清单工具均可本地使用。视频编码受浏览器能力与可用内存限制。PDF 转 Word 提取文本，不进行扫描件识别。

## 构建和检查

使用现有 Node.js 依次执行下列命令。构建无需安装 npm 包。测试通过后再同步离线文件。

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
- 版本和日期来自 `src/version.json`。运行 `node test/bump-version.mjs minor` 后重新构建、测试并同步。

## 维护

在 `test/registry.mjs` 管理路径、中文文件名、固定导航、工具分组和搜索词。主栏入口保持固定，新增页面放入对应分类。导航与外观由 `test/inject-surface.mjs` 统一注入。

`test/build-home.mjs` 会调用 `test/build-tools.mjs`。空间几何在 `src/geometry*`，日常工具在 `src/utility/`。矩阵页 `algebra.html` 本身是源文件，其中标记的特征分析引擎和结果视图由 `test/build-transform.mjs` 从 `src/spectrum*.js` 更新。其他根目录 HTML 是构建产物。
