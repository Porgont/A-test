using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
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
        readonly ToolStripMenuItem primary, webview, browser, startup, updates, lan, check;
        readonly EventWaitHandle showEvent, browserEvent, quitEvent;
        bool closing, online, starting, checking, noticeShown, background, preferBrowser;
        Form window;
        internal int Result { get; private set; }

        static ToolStripMenuItem Item(ToolStrip container, string label, Action action) {
            var item = new ToolStripMenuItem(label);
            if (action != null) item.Click += (s,e) => {
                try { action(); } catch (Exception ex) { Program.Warn(ex.Message); }
            };
            container.Items.Add(item);
            return item;
        }
        internal TrayHost(int port, bool silent, bool forceBrowser, EventWaitHandle show, EventWaitHandle open, EventWaitHandle quit) {
            background = silent; preferBrowser = forceBrowser;
            showEvent = show; browserEvent = open; quitEvent = quit;
            service = new LiveService(port, prefs.lan);
            var handle = dispatch.Handle;
            service.Stopped += () => {
                if (!closing && !dispatch.IsDisposed)
                    dispatch.BeginInvoke((Action)(() => {
                        if (online && !closing) Fail("本地服务已停止，请重新打开蒲瓜弹幕姬。");
                    }));
            };
            menu.Font = new Font("Microsoft YaHei UI", 9F);
            menu.ShowImageMargin = true;
            var heading = Item(menu, Program.Name + "   V" + version, null);
            heading.Enabled = false;
            primary = Item(menu, "打开独立窗口", OpenWindow);
            Item(menu, "用浏览器打开", OpenBrowser);
            var choice = Item(menu, "默认打开方式", null);
            webview = Item(choice.DropDown, "独立窗口优先（WebView2）", () => SetDefault(false));
            browser = Item(choice.DropDown, "系统默认浏览器", () => SetDefault(true));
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
            Item(tools.DropDown, "下载 WebView2（微软官网）", () => Program.Shell(Program.WebViewDownload));
            Item(tools.DropDown, "打开工具箱首页", () => Program.Shell(Program.Home));
            menu.Items.Add(new ToolStripSeparator());
            Item(menu, "退出弹幕姬并停止服务", ExitThread);
            menu.Opening += (s,e) => RefreshMenu();
            RefreshMenu();
            tray = new NotifyIcon { Icon = logo, Text = Program.Name + " · 正在启动", ContextMenuStrip = menu, Visible = true };
            tray.MouseDoubleClick += (s,e) => { if (e.Button == MouseButtons.Left) OpenDefault(); };
            tray.BalloonTipClicked += (s,e) => { if (online) OpenDefault(); };
            events.Tick += (_,e) => {
                if (quitEvent.WaitOne(0)) { ExitThread(); return; }
                if (!online) return;
                if (browserEvent.WaitOne(0)) OpenBrowser();
                else if (showEvent.WaitOne(0)) OpenDefault();
            };
            events.Start();
            dispatch.BeginInvoke((Action)Start);
        }
        void RefreshMenu() {
            webview.Checked = !prefs.browser;
            browser.Checked = prefs.browser;
            lan.Checked = prefs.lan;
            updates.Checked = !prefs.skipUpdateCheck;
            try { startup.Checked = login.Enabled(); }
            catch { startup.Enabled = false; }
        }
        void SetDefault(bool useBrowser) {
            prefs.browser = useBrowser;
            prefs.Save();
            RefreshMenu();
            OpenDefault();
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
                        "端口已被占用。请先退出其他文件夹的弹幕姬或双击旧版 stop.cmd，再重新启动。" :
                        "本地服务没有启动。请完整解压，检查 app 文件夹和 data 文件夹的写入权限。");
                    return;
                }
                online = true;
                tray.Text = Program.Name + " V" + version + " · 双击打开，右击设置";
                if (!background) {
                    if (preferBrowser) OpenBrowser(); else OpenDefault();
                }
                if (!prefs.skipUpdateCheck) CheckUpdate(false);
            } catch (Exception e) { if (!closing) Fail("启动失败。\n" + e.Message); }
        }
        void OpenDefault() {
            if (prefs.browser) OpenBrowser(); else OpenWindow();
        }
        void OpenBrowser() {
            if (!online || closing) return;
            background = false;
            try { Program.Shell(service.Address); }
            catch { Program.Warn("请在浏览器地址栏打开\n" + service.Address); }
        }
        // A renderer can fail while the streamer is sharing their desktop.
        // Respect a deliberate hide instead of launching a new foreground window.
        internal static bool NeedsBrowser(Form form) {
            return !form.IsDisposed && form.Visible && form.WindowState != FormWindowState.Minimized;
        }
        void Fallback(Form form) {
            if (closing || form != window) return;
            bool visible = NeedsBrowser(form);
            window = null;
            starting = false;
            form.Dispose();
            if (!visible) return;
            try {
                Program.Shell(service.Address + "#webview2");
                Hint("独立窗口不可用，已改用系统浏览器。右击托盘图标，在「更新与帮助」里可下载 WebView2。");
            } catch { Program.Warn("独立窗口暂时不可用。请在浏览器地址栏打开\n" + service.Address); }
        }
        void External(string address) {
            if (closing) return;
            try { Program.Shell(address); } catch { Hint("请检查系统默认浏览器。"); }
        }
        // This method deliberately has no parameters or return types from the optional SDK.
        internal static async Task<bool> TryEmbedded(Form form, string address, Action<string> external,
                Action failed, Action settings) {
            try {
                var init = Embedded.Open(form, address, external, failed, settings);
                if (await Task.WhenAny(init, Task.Delay(14500)) != init) return false;
                await init;
                return true;
            } catch { return false; }
        }
        async void OpenWindow() {
            if (!online || closing || starting) return;
            background = false;
            if (window != null && !window.IsDisposed) {
                if (window.WindowState == FormWindowState.Minimized) window.WindowState = FormWindowState.Normal;
                window.Show(); window.Activate(); return;
            }
            starting = true;
            var area = Screen.PrimaryScreen.WorkingArea;
            float scale;
            using (var screen = Graphics.FromHwnd(IntPtr.Zero)) scale = Math.Max(1, screen.DpiX / 96F);
            var form = window = new Form {
                Text = Program.Name + "   ·   正在打开控制台", Icon = logo, StartPosition = FormStartPosition.CenterScreen,
                BackColor = Color.FromArgb(235,245,255), MinimumSize = new Size(420,440),
                Size = new Size(Math.Min((int)(1440*scale), (int)(area.Width*.94)), Math.Min((int)(980*scale), (int)(area.Height*.94)))
            };
            Action hide = () => {
                form.Hide();
                if (noticeShown) return;
                noticeShown = true;
                Hint("直播仍在运行。双击托盘图标返回控制台，右击可切换浏览器或完全退出。");
            };
            form.FormClosing += (s,e) => {
                if (closing) return;
                if (e.CloseReason == CloseReason.UserClosing) { e.Cancel = true; hide(); }
                else if (e.CloseReason == CloseReason.WindowsShutDown) ExitThread();
            };
            form.Resize += (s,e) => { if (form.WindowState == FormWindowState.Minimized && !closing) hide(); };
            var loading = new Label { Text = "正在打开蒲瓜弹幕姬…", Font = new Font("Microsoft YaHei UI", 14F),
                Dock = DockStyle.Fill, ForeColor = Color.FromArgb(31,74,142), TextAlign = ContentAlignment.MiddleCenter };
            form.Controls.Add(loading);
            form.Show();
            try {
                Action broken = () => {
                    if (!closing && !form.IsDisposed) form.BeginInvoke((Action)(() => Fallback(form)));
                };
                Action settings = () => {
                    if (!closing && !form.IsDisposed) menu.Show(Cursor.Position);
                };
                if (!await TryEmbedded(form, service.Address, External, broken, settings)) { Fallback(form); return; }
                if (closing || window != form) return;
                loading.Dispose();
                form.Text = Program.Name + "   ·   直播控制台   V" + version;
                starting = false;
            } catch { Fallback(form); }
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
            window?.Dispose();
            service.Dispose();
            base.ExitThreadCore();
        }
        protected override void Dispose(bool disposing) {
            if (disposing) {
                closing = true;
                events.Dispose(); tray.Dispose(); menu.Dispose();
                window?.Dispose(); service.Dispose(); logo?.Dispose(); dispatch.Dispose();
            }
            base.Dispose(disposing);
        }
    }
}
