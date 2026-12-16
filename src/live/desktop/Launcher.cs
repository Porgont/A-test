// Native Windows 10/11 launcher. The Node child is private to this application.
// Only a local GUI, the user's browser and the tray share the live service.
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Reflection;
using System.Runtime.Serialization;
using System.Runtime.Serialization.Json;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

[assembly: AssemblyTitle("蒲瓜弹幕姬")]
[assembly: AssemblyDescription("蒲瓜弹幕姬 · 直播控制台")]
[assembly: AssemblyProduct("Conium Acid 的工具箱")]
[assembly: AssemblyCompany("Conium Acid")]
[assembly: AssemblyCopyright("Commanded by Conium Acid, Created by Chat GPT 6.3 Astra")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: System.Runtime.Versioning.TargetFramework(".NETFramework,Version=v4.8")]

namespace PuguaLive {
    internal static class Program {
        internal const string Name = "蒲瓜弹幕姬";
        internal const string Download = "https://cal.pugua.net/live/#update";
        internal const string WebViewDownload = "https://developer.microsoft.com/zh-cn/microsoft-edge/webview2/#download";
        internal const string Home = "https://cal.pugua.net/";
        internal static readonly string Root = Path.GetFullPath(AppDomain.CurrentDomain.BaseDirectory);
        internal static readonly string AppDir = Path.Combine(Root, "app");
        internal static readonly string Runtime = Path.Combine(AppDir, "runtime");
        internal static readonly string Data = Path.Combine(Root, "data");
        internal static readonly string Executable = Application.ExecutablePath;
        internal static string FolderId {
            get {
                using (var sha = SHA256.Create()) {
                    var input = Root.ToUpperInvariant() + "|" + Environment.UserDomainName + "\\" + Environment.UserName;
                    return BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(input)), 0, 12).Replace("-", "");
                }
            }
        }
        internal static void ResolveSdk() {
            AppDomain.CurrentDomain.AssemblyResolve += (sender, args) => {
                var name = new AssemblyName(args.Name).Name;
                if (name != "Microsoft.Web.WebView2.Core" && name != "Microsoft.Web.WebView2.WinForms") return null;
                var file = Path.Combine(Runtime, name + ".dll");
                return File.Exists(file) ? Assembly.LoadFrom(file) : null;
            };
        }
        internal static void Warn(string message) {
            MessageBox.Show(message, Name, MessageBoxButtons.OK, MessageBoxIcon.Information);
        }
        internal static void Shell(string path) {
            Process.Start(new ProcessStartInfo(path) { UseShellExecute = true });
        }
        internal static int Port {
            get {
                int value;
                return int.TryParse(Environment.GetEnvironmentVariable("PUGUA_PORT"), out value) &&
                    value >= 1024 && value <= 65535 ? value : 17860;
            }
        }
        [STAThread]
        static int Main(string[] args) {
            bool silent = args.Contains("--tray"), stop = args.Contains("--exit");
            var channel = @"Local\PuguaLive-" + FolderId + "-" + Port;
            bool first;
            try {
                using (var mutex = new Mutex(true, channel, out first))
                using (var show = new EventWaitHandle(false, EventResetMode.AutoReset, channel + "-Show"))
                using (var browser = new EventWaitHandle(false, EventResetMode.AutoReset, channel + "-Browser"))
                using (var quit = new EventWaitHandle(false, EventResetMode.AutoReset, channel + "-Exit")) {
                    if (!first) {
                        if (stop) quit.Set();
                        else if (!silent) (args.Contains("--browser") ? browser : show).Set();
                        return 0;
                    }
                    if (stop) return 0;
                    try {
                        if (!File.Exists(Path.Combine(Runtime, "node.exe")) || !File.Exists(Path.Combine(AppDir, "server.mjs"))) {
                            if (!silent) Warn("找不到运行文件。请先完整解压 ZIP，保留 exe 旁边的 app 文件夹，再重新打开。");
                            return 2;
                        }
                        Directory.CreateDirectory(Data);
                        ResolveSdk();
                        Application.EnableVisualStyles();
                        Application.SetCompatibleTextRenderingDefault(false);
                        using (var host = new TrayHost(Port, silent, args.Contains("--browser"), show, browser, quit)) {
                            Application.Run(host);
                            return host.Result;
                        }
                    } finally { mutex.ReleaseMutex(); }
                }
            } catch (Exception e) {
                if (!silent) Warn("暂时无法启动。请把压缩包完整解压到有写入权限的本地文件夹。\n\n" + e.Message);
                return 1;
            }
        }
    }

    [DataContract]
    internal sealed class Preferences {
        [DataMember] public bool browser;
        [DataMember] public bool lan;
        [DataMember] public bool skipUpdateCheck;
        [DataMember] public long checkedUtc;
        internal static readonly string FileName = Path.Combine(Program.Data, "desktop.json");
        internal static Preferences Load() {
            try {
                using (var stream = File.OpenRead(FileName)) {
                    return new DataContractJsonSerializer(typeof(Preferences)).ReadObject(stream) as Preferences ?? new Preferences();
                }
            } catch { return new Preferences(); }
        }
        internal void Save() {
            var temp = FileName + ".tmp";
            using (var stream = File.Create(temp)) new DataContractJsonSerializer(typeof(Preferences)).WriteObject(stream, this);
            if (File.Exists(FileName)) File.Replace(temp, FileName, null);
            else File.Move(temp, FileName);
        }
    }

    [DataContract]
    internal sealed class Release {
        [DataMember] public string version { get; set; }
        internal static Version Parse(byte[] content) {
            if (content.Length > 4096) throw new InvalidDataException();
            using (var stream = new MemoryStream(content)) {
                var info = (Release)new DataContractJsonSerializer(typeof(Release)).ReadObject(stream);
                return Version.Parse(info.version);
            }
        }
        internal static Version Installed() {
            return Parse(File.ReadAllBytes(Path.Combine(Program.AppDir, "version.json")));
        }
        internal static async Task<Version> Latest() {
            using (var transport = new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false })
            using (var client = new HttpClient(transport)) {
                client.Timeout = TimeSpan.FromSeconds(12);
                client.MaxResponseContentBufferSize = 4096;
                return Parse(await client.GetByteArrayAsync("https://cal.pugua.net/live/version.json"));
            }
        }
    }

    // A visible, per-user Startup shortcut. Created only by an explicit tray command.
    internal sealed class StartAtLogin {
        readonly string path;
        internal StartAtLogin(string directory) {
            path = Path.Combine(directory, Program.Name + ".lnk");
        }
        dynamic Link() {
            dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell", true));
            return shell.CreateShortcut(path);
        }
        internal bool Enabled() {
            if (!File.Exists(path)) return false;
            dynamic item = Link();
            return string.Equals((string)item.TargetPath, Program.Executable, StringComparison.OrdinalIgnoreCase)
                && (string)item.Arguments == "--tray";
        }
        internal void Set(bool value) {
            if (File.Exists(path) && !Enabled())
                throw new IOException("启动文件夹已有另一份同名快捷方式，请先在旧版托盘菜单关闭开机启动。");
            if (!value) { if (Enabled()) File.Delete(path); return; }
            dynamic item = Link();
            item.TargetPath = Program.Executable;
            item.Arguments = "--tray";
            item.WorkingDirectory = Program.Root;
            item.Description = "登录 Windows 后启动蒲瓜弹幕姬，保留在系统托盘";
            item.Save();
        }
    }

    internal sealed class LiveService : IDisposable {
        readonly Process child = new Process();
        readonly TaskCompletionSource<bool> ready = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        internal event Action Stopped;
        internal bool Closing { get; private set; }
        internal string Address { get; private set; }
        internal bool InUse { get; private set; }
        internal int Id { get { return child.Id; } }
        internal LiveService(int port, bool lan) {
            Address = "http://127.0.0.1:" + port + "/";
            var settings = new ProcessStartInfo {
                FileName = Path.Combine(Program.Runtime, "node.exe"),
                Arguments = "server.mjs", WorkingDirectory = Program.AppDir,
                UseShellExecute = false, CreateNoWindow = true, WindowStyle = ProcessWindowStyle.Hidden,
                RedirectStandardOutput = true, RedirectStandardInput = true, RedirectStandardError = true,
                StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8
            };
            foreach (string key in new[] { "NODE_OPTIONS", "NODE_PATH", "HOSHI_ORIGIN", "HOSHI_PASSWORD", "PUBLIC_BASE_PATH" })
                settings.EnvironmentVariables.Remove(key);
            settings.EnvironmentVariables["HOSHI_HOST"] = lan ? "0.0.0.0" : "127.0.0.1";
            settings.EnvironmentVariables["HOSHI_DATA"] = Program.Data;
            settings.EnvironmentVariables["PORT"] = port.ToString();
            settings.EnvironmentVariables["PUGUA_DESKTOP"] = "1";
            child.StartInfo = settings;
            child.OutputDataReceived += (_, e) => {
                if (e.Data == "PUGUA_READY") ready.TrySetResult(true);
            };
            child.ErrorDataReceived += (_, e) => { if (e.Data == "PUGUA_PORT_IN_USE") InUse = true; };
            child.EnableRaisingEvents = true;
            child.Exited += (_, e) => { ready.TrySetResult(false); if (!Closing) Stopped?.Invoke(); };
        }
        internal async Task<bool> Start() {
            child.Start();
            child.BeginOutputReadLine();
            child.BeginErrorReadLine();
            await Task.WhenAny(ready.Task, Task.Delay(20000));
            return ready.Task.IsCompleted && ready.Task.Result;
        }
        public void Dispose() {
            if (Closing) return;
            Closing = true;
            try {
                if (!child.HasExited) {
                    try { child.StandardInput.Close(); } catch (IOException) { }
                    if (!child.WaitForExit(6500) && !child.HasExited) child.Kill();
                }
            } catch (InvalidOperationException) { }
            finally { child.Dispose(); }
        }
    }
}
