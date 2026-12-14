# Conium Acid 的工具箱

七项工具移植自站点所有者提供的 innovaage-site。这里只包含工具自身，不依赖原网站的导航、投稿、登录或服务端接口。
工具页面的表单在这里的 HTML 片段里，交互脚本按工具分组。test/build-tools.mjs 由 test/build-home.mjs 调用。
assets/vendor 中保留原站的运行库和对应的许可文件。docx.iife.js 的 UTF-8 解码器中四个字面替换字符写成了等价的 Unicode 转义，避免和损坏的编码混淆。
视频专业模式使用原站的单线程 FFmpeg 内核。格式、编码器和音轨选项仍受浏览器与内核能力限制。
离线页面由 test/sync-root.mjs 生成。模块和 WASM 从离线数据创建，不需要启动本地服务器。
