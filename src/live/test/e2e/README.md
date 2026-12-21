# src/live 测试与冒烟检查指南

本目录用于存放 `src/live` 的无依赖冒烟检查与 E2E 测试说明。

## 1. 运行单元测试

在仓库根目录执行：

```bash
node --test src/live/test/*.test.mjs
```

Windows PowerShell 5.1 不展开通配符，可改用下方的冒烟脚本，或显式传文件列表。

## 2. 运行冒烟检查（零依赖）

`check-smoke.mjs` 会依次检查构建产物 `live/index.html` 是否存在且有效，并运行 `src/live/test/*.test.mjs`：

```bash
node src/live/test/e2e/check-smoke.mjs
```

查看帮助：

```bash
node src/live/test/e2e/check-smoke.mjs --help
```

## 3. 使用无头 Edge 进行 E2E 检查

如需在本地验证 `live/index.html` 的实际渲染与控制台报错，可使用本机 Microsoft Edge 的无头模式：

```powershell
& "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" `
  --headless=new --disable-gpu --dump-dom `
  "file:///G:/Artificial%20Idiot/%E7%BA%BF%E4%BB%A3%E8%AE%A1%E7%AE%97%E5%99%A8/live/index.html"
```

如需交互式或断言式 E2E（例如校验扩展向 `/blanc/<roomId>` iframe 注入 `faces.js` 后能否回传头像事件），可配合 Edge 的 `--remote-debugging-port` 启动并通过 CDP 连接，或在独立目录安装测试框架后针对 `live/index.html` 与 `src/live/browser-bridge/` 编写用例。
