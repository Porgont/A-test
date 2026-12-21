using System;
using System.Drawing;
using System.IO;
using System.Threading;
using System.Windows.Forms;
using Timer = System.Windows.Forms.Timer;

namespace PuguaLive {
    internal sealed class TrayHost : ApplicationContext {
        readonly NotifyIcon tray;
        readonly ContextMenuStrip menu = new ContextMenuStrip();
        readonly Timer events = new Timer { Interval = 350 };
        readonly Control dispatch = new Control();
        readonly Preferences prefs = Preferences.Load();
        readonly StartAtLogin login = new StartAtLogin(Environment.GetFolderPath(Environment.SpecialFolder.Startup));
        readonly LiveService service;
        readonly Version version = Release.Installed();
        readonly Icon logo = Icon.ExtractAssociatedIcon(Program.Executable);
        readonly ToolStripMenuItem startup, updates, lan, check;
        readonly EventWaitHandle showEvent, quitEvent;
        bool closing, online, checking, background;
        internal int Result { get; private set; }

        static ToolStripMenuItem Item(ToolStrip container, string label, Action action) {
            var item = new ToolStripMenuItem(label);
            if (action != null) item.Click += (s,e) => {
                try { action(); } catch (Exception ex) { Program.Warn(ex.Message); }
            };
            container.Items.Add(item);
            return item;
        }
        internal static void BindBrowserClick(NotifyIcon icon, Action open) {
            // Activate on the first release. A fast second click must not open
            // a second tab, even if the shell delivers two single clicks.
            var lastClick = new System.Diagnostics.Stopwatch();
            icon.MouseClick += (s,e) => {
                if (e.Button != MouseButtons.Left || e.Clicks > 1) return;
                if (lastClick.IsRunning && lastClick.ElapsedMilliseconds < SystemInformation.DoubleClickTime) return;
                lastClick.Restart();
                open();
            };
        }
        internal TrayHost(int port, bool silent, EventWaitHandle show, EventWaitHandle quit) {
            background = silent;
            showEvent = show; quitEvent = quit;
            service = new LiveService(port, prefs.lan);
            var handle = dispatch.Handle;
            service.Stopped += () => {
                if (!closing && !dispatch.IsDisposed)
                    dispatch.BeginInvoke((Action)(() => {
                        if (online && !closing) Fail("本地服务已停止，请重新打开蒲瓜牌直播工具。");
                    }));
            };
            menu.Font = new Font("Microsoft YaHei UI", 9F);
            menu.ShowImageMargin = true;
            var heading = Item(menu, Program.Name + "   V" + version, null);
            heading.Enabled = false;
            Item(menu, "用浏览器打开控制台", OpenBrowser);
            menu.Items.Add(new ToolStripSeparator());
            startup = Item(menu, "开机启动，收起到托盘", () => {
                login.Set(!login.Enabled());
                Hint(login.Enabled() ? "下次登录 Windows 时自动启动。" : "已关闭开机启动。");
            });
            lan = Item(menu, "允许局域网配对", () => {
                if (!prefs.lan && MessageBox.Show("在可信局域网内允许其他设备配对。下次启动时生效，是否继续？",
                    Program.Name, MessageBoxButtons.OKCancel, MessageBoxIcon.Question) != DialogResult.OK) return;
                prefs.lan = !prefs.lan;
                prefs.Save();
                Hint("局域网设置将在下次启动时生效。");
            });
            Item(menu, "打开配置与素材文件夹", () => Program.Shell(Program.Data));
            var tools = Item(menu, "更新与帮助", null);
            check = Item(tools.DropDown, "检查更新…", () => CheckUpdate(true));
            updates = Item(tools.DropDown, "自动检查更新", () => {
                prefs.skipUpdateCheck = !prefs.skipUpdateCheck;
                prefs.Save();
                if (!prefs.skipUpdateCheck) CheckUpdate(false);
            });
            Item(tools.DropDown, "打开工具箱首页", () => Program.Shell(Program.Home));
            menu.Items.Add(new ToolStripSeparator());
            Item(menu, "退出直播工具并停止服务", ExitThread);
            menu.Opening += (s,e) => RefreshMenu();
            RefreshMenu();
            tray = new NotifyIcon { Icon = logo, Text = Program.Name + " · 正在启动", ContextMenuStrip = menu, Visible = true };
            BindBrowserClick(tray, OpenBrowser);
            tray.BalloonTipClicked += (s,e) => { if (online) OpenBrowser(); };
            events.Tick += (_,e) => {
                if (quitEvent.WaitOne(0)) { ExitThread(); return; }
                if (!online) return;
                if (showEvent.WaitOne(0)) OpenBrowser();
            };
            events.Start();
            dispatch.BeginInvoke((Action)Start);
        }
        void RefreshMenu() {
            lan.Checked = prefs.lan;
            updates.Checked = !prefs.skipUpdateCheck;
            try { startup.Checked = login.Enabled(); }
            catch { startup.Enabled = false; }
        }
        void Hint(string text) {
            if (!closing) tray.ShowBalloonTip(5500, Program.Name, text, ToolTipIcon.Info);
        }
        void Fail(string message) {
            Result = 1;
            if (!background) Program.Warn(message);
            ExitThread();
        }
        async void Start() {
            try {
                bool ready = await service.Start();
                if (closing) return;
                if (!ready) {
                    Fail(service.InUse ?
                        "端口已被占用。请先退出其他文件夹的直播工具或双击旧版 stop.cmd，再重新启动。" :
                        "本地服务没有启动。请完整解压，检查 app 文件夹和 data 文件夹的写入权限。");
                    return;
                }
                online = true;
                tray.Text = Program.Name + " V" + version + " · 单击打开控制台，右击设置";
                if (!background) OpenBrowser();
                if (!prefs.skipUpdateCheck) CheckUpdate(false);
            } catch (Exception e) { if (!closing) Fail("启动失败。\n" + e.Message); }
        }
        void OpenBrowser() {
            if (closing) return;
            background = false; // Also honor a click while the service is starting.
            if (!online) return;
            try { Program.Shell(service.Address); }
            catch { Program.Warn("请在浏览器地址栏打开\n" + service.Address); }
        }
        void External(string address) {
            if (closing) return;
            try { Program.Shell(address); } catch { Hint("请检查系统默认浏览器。"); }
        }
        async void CheckUpdate(bool manual) {
            if (checking || closing) return;
            var delta = DateTime.UtcNow.Ticks - prefs.checkedUtc;
            if (!manual && delta >= 0 && delta < TimeSpan.TicksPerDay) return;
            checking = true; check.Enabled = false;
            try {
                prefs.checkedUtc = DateTime.UtcNow.Ticks;
                try { prefs.Save(); } catch (IOException) { }
                var latest = await Release.Latest();
                if (closing) return;
                bool upgrade = latest > version;
                check.Text = upgrade ? "发现 V" + latest + "，查看更新…" : "检查更新…";
                if (!manual) {
                    if (upgrade) Hint("发现新版本 V" + latest + "。可在「更新与帮助」中查看，当前直播不受影响。");
                    return;
                }
                if (!upgrade) { Program.Warn("当前已是最新版本 V" + version + "。"); return; }
                if (MessageBox.Show("新版本 V" + latest + " 已发布。\n结束直播并退出后再更新，请保留原有 data 文件夹。\n现在打开下载页？",
                        Program.Name, MessageBoxButtons.YesNo, MessageBoxIcon.Information) == DialogResult.Yes)
                    External(Program.Download);
            } catch { if (manual && !closing) Program.Warn("暂时无法连接更新服务。当前版本可以继续使用。"); }
            finally { checking = false; if (!closing) check.Enabled = true; }
        }
        protected override void ExitThreadCore() {
            if (closing) return;
            closing = true;
            events.Stop();
            tray.Visible = false;
            service.Dispose();
            base.ExitThreadCore();
        }
        protected override void Dispose(bool disposing) {
            if (disposing) {
                closing = true;
                events.Dispose(); tray.Dispose(); menu.Dispose();
                service.Dispose(); logo?.Dispose(); dispatch.Dispose();
            }
            base.Dispose(disposing);
        }
    }
}
