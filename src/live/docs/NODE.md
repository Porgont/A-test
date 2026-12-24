# Windows 本地版运行环境

## 使用者

完整解压到有写入权限的目录，再双击 `蒲瓜牌直播工具.exe`。适用于 Windows 10/11 x64 和 .NET Framework 4.8。请保留旁边的 `app` 文件夹，程序直接使用 `app/runtime/node.exe`，无需安装 Node.js、npm 或修改系统 PATH。`data` 文件夹会保存在 EXE 旁边。网页定制包里可能已经带有这个文件夹。

控制台通过系统默认浏览器打开。关闭标签页后，左键单击托盘图标即可重新打开。

项目自行编译的启动器尚无发布者签名，Windows 可能提示未知发布者。请核实来源，保留系统安全保护。也可以使用 `app/start.cmd` 和 `app/stop.cmd` 启停服务。开发或远程部署使用适配系统的 [Node.js 24 或更高版本](https://nodejs.org/en/download)，详见[运行手册](DEPLOY.md)。

## 文件来源与许可

- [Node.js 24.24.0 LTS](https://nodejs.org/en/blog/release/v24.24.0) 使用[官方 Windows x64 ZIP](https://nodejs.org/dist/v24.24.0/node-v24.24.0-win-x64.zip)，[官方 SHA-256 清单](https://nodejs.org/dist/v24.24.0/SHASUMS256.txt)中的摘要为 `97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc`。保留原始签名的 `node.exe` 和许可文件 `Node-LICENSE.txt`。

## 工具箱维护者

直播工具使用独立版本线：版本号与构建产物名由 `src/live/version.json` 决定，当前为 `4.3`，构建输出 `live/PuguaLive-4.3.zip`，不再读取工具箱的 `src/version.json`。常规构建从已提交的干净 `live/PuguaLive-<版本号>.zip`（如 `PuguaLive-4.3.zip`）复用经核验的二进制文件，无需安装 .NET SDK。校验值记录在 `src/live/desktop/pins.json`。构建只收录指定清单中的文件，禁止用个人版、带图定制包或运行后的目录替代干净包。

发布时把干净包上传到独立 GitHub 仓库 [Porgont/PuguaLive](https://github.com/Porgont/PuguaLive) 的 Releases，并保持直链 `https://github.com/Porgont/PuguaLive/releases/download/v<版本>/PuguaLive-<版本>.zip` 与网页版冻结包一致；网页版公告数据为 `src/live/updates.json` 与 `src/live/updates-archive.json`，与工具箱公告分开。

1. 重新编译启动器时，在 Windows x64 准备 .NET SDK 和 .NET Framework 4.8。把上述原始二进制和许可文件按清单中的名称放入忽略提交的 `assets/offline/desktop/`。核对 ZIP 的摘要，用 `Get-AuthenticodeSignature` 核对 Node.js 程序签名。
2. 在仓库根目录用 PowerShell 运行 `./test/compile-live.ps1`。核对编译器输出的 `Launcher.exe` 摘要。使用下列命令计算编译输入摘要，并在复核改动后同步更新 `pins.json` 的 `sources` 和文件摘要。

   ```powershell
   node --input-type=module -e "import {sourceStamp} from './test/desktop-files.mjs'; console.log(sourceStamp())"
   ```

3. 运行 `node test/build-home.mjs` 和 `node test/check-all.mjs`，在 Windows 上再运行 `./test/check-desktop.ps1` 验证托盘和本地服务。只提交通过校验的公开干净包。
