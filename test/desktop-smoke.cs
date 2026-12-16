// Run with check-desktop.ps1 in a freshly extracted public build. Never use a live user's data.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Web.WebView2.Core;

namespace PuguaLive {
    class DesktopSmoke {
        sealed class ProbeWindow : Form {
            protected override bool ShowWithoutActivation { get { return true; } }
            public ProbeWindow() {
                ShowInTaskbar = false; StartPosition = FormStartPosition.Manual; Location = new Point(-8000,-8000);
                Size = new Size(1440,980); BackColor = Color.White; Opacity = 0;
            }
        }
        static void Require(bool result,string message) {
            if (!result) throw new Exception(message);
            Console.WriteLine("PASS " + message);
        }
        static async Task Until(Func<Task<bool>> condition, string reason, int ms = 18000) {
            var limit = DateTime.UtcNow.AddMilliseconds(ms);
            while (DateTime.UtcNow < limit) {
                if (await condition()) return;
                await Task.Delay(100);
            }
            throw new TimeoutException(reason);
        }
        [STAThread]
        static int Main(string[] args) {
            bool missing=args.Contains("--unavailable"),sdk=args.Contains("--missing-sdk");
            Console.OutputEncoding = new UTF8Encoding(false);
            if (!File.Exists(Path.Combine(Program.Root,".desktop-test")) || (!missing&&!sdk&&Directory.Exists(Program.Data)))
                throw new Exception("A new temporary test folder is required");
            Directory.CreateDirectory(Program.Data);
            Environment.SetEnvironmentVariable("WEBVIEW2_USER_DATA_FOLDER", Path.Combine(Program.Root, "browser-test"));
            if (!sdk) Program.ResolveSdk();
            if (missing) Environment.SetEnvironmentVariable("WEBVIEW2_BROWSER_EXECUTABLE_FOLDER",
                Directory.CreateDirectory(Path.Combine(Program.Root,"empty-runtime")).FullName);
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            int exit = 1;
            var ui = new Control();
            var h=ui.Handle;
            ui.BeginInvoke((Action)(async () => {
                try {
                    if (missing||sdk) {
                        using (var hidden=new ProbeWindow()) {
                            hidden.Show();
                            var ok=await TrayHost.TryEmbedded(hidden,"http://127.0.0.1:1/", _=>{}, ()=>{}, ()=>{});
                            Require(!ok,sdk?"missing optional SDK activates browser fallback":"unavailable WebView2 runtime activates browser fallback");
                        }
                        exit=0;return;
                    }
                    var settings = new Preferences { browser=true, lan=false, skipUpdateCheck=true };
                    settings.Save();
                    Require(Preferences.Load().browser, "browser preference persisted");
                    settings.browser=false;settings.Save();
                    Require(!Preferences.Load().browser, "WebView2 preference persisted");
                    var testFolder = Directory.CreateDirectory(Path.Combine(Program.Root,"simulated-login")).FullName;
                    var link = new StartAtLogin(testFolder);
                    Require(!link.Enabled(), "startup off by default");
                    link.Set(true);Require(link.Enabled(), "opt-in creates a shortcut in isolated fixture");
                    link.Set(false);Require(!link.Enabled(), "opt-out removed test shortcut");
                    Console.WriteLine("Version " + Release.Installed());
                    var reserve = new TcpListener(IPAddress.Loopback,0);
                    reserve.Start();
                    var port = ((IPEndPoint)reserve.LocalEndpoint).Port;
                    reserve.Stop();
                    using(var service=new LiveService(port,false)) {
                        Require(await service.Start(), "bundled Node started without system PATH");
                        using (var other=new LiveService(port,false)) {
                            Require(!await other.Start(),"duplicate on same port does not adopt another server");
                        }
                        await TestWindow(service.Address);
                    }
                    exit=0;
                } catch(Exception problem) { Console.Error.WriteLine(problem.ToString()); }
                finally { Application.ExitThread(); }
            }));
            Application.Run();ui.Dispose();return exit;
        }
        static async Task TestWindow(string url) {
            var requests=new List<string>();int settings=0,failures=0;
            using (var form=new ProbeWindow()) {
                form.Show();
                var open=TrayHost.TryEmbedded(form,url,request=>requests.Add(request),()=>failures++,()=>settings++);
                if (await Task.WhenAny(open,Task.Delay(20000))!=open) throw new Exception("Window startup timeout");
                Require(await open,"embedded console selected when available");
                var component=form.Controls.OfType<WebView2>().Single();
                var core=component.CoreWebView2;
                Console.WriteLine("Embedded runtime " + core.Environment.BrowserVersionString);
                await Until(async()=>await core.ExecuteScriptAsync("!!document.querySelector('#stage .live-stage')")=="true","studio controls missing");
                Require(core.Source==url,"own service in WebView2");
                Require(await core.ExecuteScriptAsync("document.querySelector('.studio-credit').textContent.includes('Commanded by Conium Acid')")=="true","app credit");
                await core.ExecuteScriptAsync("document.querySelector('[data-act=more]').click()");
                await Until(async()=>await core.ExecuteScriptAsync("!!document.querySelector('[data-act=systemBrowser]')")=="true","menu missing");
                await Task.Delay(500);
                using(var output=File.Create(Path.Combine(Program.Root,"webview.png")))
                    await core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,output);
                await core.ExecuteScriptAsync("document.querySelector('[data-act=systemBrowser]').click()");
                await Until(()=>Task.FromResult(requests.Contains(url)), "browser button");
                Require(requests.Count==1,"dedicated browser control");
                await core.ExecuteScriptAsync("window.chrome.webview.postMessage('desktop-menu');window.chrome.webview.postMessage('https://example.invalid/')");
                await Until(()=>Task.FromResult(settings==1),"settings bridge");
                Require(requests.Count==1,"only named commands are allowed");
                await core.ExecuteScriptAsync("document.querySelector('[data-act=pop]').click()");
                await Until(()=>Task.FromResult(requests.Count==2),"preview button");
                Require(requests[1]==url+"overlay","no OBS credential in browser launch");
                await core.ExecuteScriptAsync("document.querySelector('.toolbox-back').click()");
                await Until(()=>Task.FromResult(requests.Count==3),"toolbox home");
                Require(requests[2]==Program.Home&&core.Source.StartsWith(url),"toolbox opens outside host");
                await core.ExecuteScriptAsync("document.querySelector('[data-act=nav][data-tab=music]').click()");
                await Until(async()=>await core.ExecuteScriptAsync("!!document.querySelector('[data-act=autoMusic]')")=="true","music pane not ready");
                Require(await core.ExecuteScriptAsync("document.body.scrollWidth<=innerWidth")=="true","desktop layout fits");
                await Task.Delay(400);
                using(var output=File.Create(Path.Combine(Program.Root,"music-window.png")))
                    await core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,output);
                Require(failures==0,"no WebView2 failure");
                Require(TrayHost.NeedsBrowser(form),"visible controller can fall back to browser");
                form.Hide();
                Require(!TrayHost.NeedsBrowser(form),"a hidden controller will not open a browser over the stream");
                using(var client=new WebClient()){
                    client.Proxy=null;
                    Require((await client.DownloadStringTaskAsync(url+"health")).Contains("HoshiLive"),"hidden window keeps service alive");
                }
            }
        }
    }
}
