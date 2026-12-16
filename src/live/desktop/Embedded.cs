// Isolate every WebView2 type here. No SDK or runtime is needed by browser mode.
using System;
using System.IO;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace PuguaLive {
    internal static class Embedded {
        static bool configured;
        static bool Own(string url, string address) {
            return Uri.TryCreate(url, UriKind.Absolute, out var value) &&
                value.GetLeftPart(UriPartial.Authority) + "/" == address &&
                (value.AbsolutePath == "/" || value.AbsolutePath == "/index.html");
        }
        internal static async Task Open(Form form, string address, Action<string> external, Action failed, Action settings) {
            if (!configured) {
                CoreWebView2Environment.SetLoaderDllFolderPath(Program.Runtime);
                configured = true;
            }
            var folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "PuguaLive", "WebView2", Program.FolderId);
            var env = await CoreWebView2Environment.CreateAsync(null, folder);
            if (form.IsDisposed) return;
            var browser = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = form.BackColor };
            form.Controls.Add(browser);
            await browser.EnsureCoreWebView2Async(env);
            if (form.IsDisposed) return;
            var core = browser.CoreWebView2;
            var ready = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
            core.Settings.AreHostObjectsAllowed = false;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.IsWebMessageEnabled = true;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.IsPasswordAutosaveEnabled = false;
            core.Settings.IsGeneralAutofillEnabled = false;
            core.NavigationStarting += (s,e) => {
                if (Own(e.Uri, address)) return;
                e.Cancel = true;
                if (e.Uri == Program.Home) external(Program.Home);
            };
            core.FrameNavigationStarting += (s,e) => e.Cancel = true;
            core.NewWindowRequested += (s,e) => {
                e.Handled = true;
                // A browser on this PC already has local read access. Never put the OBS key on the command line.
                if (e.Uri.StartsWith(address + "overlay?", StringComparison.Ordinal) || e.Uri == address + "overlay")
                    external(address + "overlay");
                else if (e.Uri == Program.Home || e.Uri == Program.WebViewDownload) external(e.Uri);
            };
            core.WebMessageReceived += (s,e) => {
                if (!Own(e.Source, address) || !Own(core.Source, address)) return;
                string command;
                try { command = e.TryGetWebMessageAsString(); } catch { return; }
                if (command == "open-browser") external(address);
                if (command == "desktop-menu") settings();
            };
            core.ProcessFailed += (s,e) => {
                if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited ||
                    e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited ||
                    e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessUnresponsive) failed();
            };
            core.NavigationCompleted += (s,e) => {
                if (e.IsSuccess) ready.TrySetResult(true);
                else if (e.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled) failed();
            };
            core.ContainsFullScreenElementChanged += (s,e) => {
                form.FormBorderStyle = core.ContainsFullScreenElement ? FormBorderStyle.None : FormBorderStyle.Sizable;
                form.WindowState = core.ContainsFullScreenElement ? FormWindowState.Maximized : FormWindowState.Normal;
            };
            form.Disposed += (s,e) => ready.TrySetCanceled();
            core.Navigate(address);
            await ready.Task;
            if (!form.IsDisposed) { browser.BringToFront(); browser.Focus(); }
        }
    }
}
