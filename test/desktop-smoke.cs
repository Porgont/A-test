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

namespace PuguaLive {
    class DesktopSmoke {
        static void Require(bool result,string message) {
            if (!result) throw new Exception(message);
            Console.WriteLine("PASS " + message);
        }
        [STAThread]
        static int Main(string[] args) {
            Console.OutputEncoding = new UTF8Encoding(false);
            if (!File.Exists(Path.Combine(Program.Root,".desktop-test")) || Directory.Exists(Program.Data))
                throw new Exception("A new temporary test folder is required");
            Directory.CreateDirectory(Program.Data);
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            int exit = 1;
            var ui = new Control();
            var h=ui.Handle;
            ui.BeginInvoke((Action)(async () => {
                try {
                    // Dispatch real WinForms events to an invisible test icon.
                    // Count launches without opening a tab in the user's browser.
                    using (var icon = new NotifyIcon()) {
                        int opens = 0;
                        TrayHost.BindBrowserClick(icon, () => ++opens);
                        var handler = typeof(NotifyIcon).GetMethod("OnMouseClick",
                            System.Reflection.BindingFlags.Instance | System.Reflection.BindingFlags.NonPublic);
                        Action<MouseButtons,int> click = (button, count) =>
                            handler.Invoke(icon, new object[] { new MouseEventArgs(button,count,0,0,0) });
                        click(MouseButtons.Right,1); click(MouseButtons.Middle,1);
                        Require(opens == 0, "right and middle clicks do not launch the console");
                        click(MouseButtons.Left,1);
                        Require(opens == 1, "one left click immediately launches the console");
                        click(MouseButtons.Left,2); click(MouseButtons.Left,1);
                        Require(opens == 1, "a double click cannot launch a second tab");
                        await Task.Delay(SystemInformation.DoubleClickTime + 60);
                        click(MouseButtons.Left,1);
                        Require(opens == 2, "a later click can reopen the console");
                    }
                    var settings = new Preferences { lan=false, skipUpdateCheck=true };
                    settings.Save();
                    Require(Preferences.Load().skipUpdateCheck,"tray preferences persisted");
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
                        using (var client = new WebClient()) {
                            client.Proxy=null;
                            Require((await client.DownloadStringTaskAsync(service.Address+"health")).Contains("HoshiLive"), "browser service is ready");
                        }
                    }
                    exit=0;
                } catch(Exception problem) { Console.Error.WriteLine(problem.ToString()); }
                finally { Application.ExitThread(); }
            }));
            Application.Run();ui.Dispose();return exit;
        }
    }
}
