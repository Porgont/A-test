# Windows 上的 Node.js 24

运行蒲瓜弹幕姬本地版需要 Node.js 24 或更高版本。已安装合适版本时直接双击 `start.cmd`。运行 `node --version` 可以查看版本。

Windows x64 的官方安装程序 `node-v24.24.0-x64.msi` 位于解压后的 `PuguaLive` 文件夹。只在需要时自行双击运行。安装后重新打开 `start.cmd`。其他处理器或系统请使用 [Node.js 官方下载页](https://nodejs.org/en/download)选择适配的软件包。

随附的是 [Node.js 24.24.0 LTS 官方发布](https://nodejs.org/en/blog/release/v24.24.0)的原始安装程序，保留 OpenJS Foundation 数字签名和原有许可。其 [SHA-256 校验值](https://nodejs.org/dist/v24.24.0/SHASUMS256.txt) 为 `50f26ad6f4edf20c2e85800d344addc9c8173b174c2920cb926d4514282622c6`。项目不代为运行安装程序。

## 维护者构建

工具箱从已提交的干净 ZIP 复用未压缩的原始 MSI。若清除了整个构建目录，可将[同一官方文件](https://nodejs.org/dist/v24.24.0/node-v24.24.0-x64.msi)保存为工具箱下的 `assets/offline/node-v24.24.0-x64.msi`。核对签名后运行构建。脚本会再次核对文件摘要。升级时同时更新文件名、校验值、启动提示及本页内容。
