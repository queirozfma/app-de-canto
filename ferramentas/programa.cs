// Janela do App de Canto no Windows. Mostra inicio.html com o WebView2, que já vem no Windows.
using System;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("App de Canto")]
[assembly: AssemblyProduct("App de Canto")]

class Janela : Form
{
    const string Endereco = "https://canto.example/"; // endereço de mentira: aponta para a pasta do app, não para a internet
    readonly WebView2 tela = new WebView2();

    Janela()
    {
        Text = "App de Canto";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor = tela.DefaultBackgroundColor = Color.FromArgb(0x0b, 0x0a, 0x18);
        StartPosition = FormStartPosition.CenterScreen;
        Rectangle area = Screen.PrimaryScreen.WorkingArea;
        Size = new Size(Math.Min(1400, area.Width), Math.Min(820, area.Height));
        MinimumSize = new Size(760, 560);
        tela.Dock = DockStyle.Fill;
        Controls.Add(tela);
        Load += Abrir;
        FormClosing += AntesDeFechar;
    }

    bool podeFechar;

    // A página não consegue avisar sozinha quando a janela fecha, então o programa pergunta se há algo sem salvar.
    async void AntesDeFechar(object sender, FormClosingEventArgs e)
    {
        if (podeFechar || tela.CoreWebView2 == null || e.CloseReason == CloseReason.WindowsShutDown) return;
        e.Cancel = true;
        string r = "false";
        try
        {
            System.Threading.Tasks.Task<string> pergunta = tela.CoreWebView2.ExecuteScriptAsync("!!(window.temPendente && window.temPendente())");
            if (await System.Threading.Tasks.Task.WhenAny(pergunta, System.Threading.Tasks.Task.Delay(2000)) == pergunta) r = pergunta.Result;
        }
        catch { } // página travada: fecha mesmo assim
        if (r == "true" && MessageBox.Show(this, "Você tem trabalho que ainda não foi salvo. Fechar mesmo assim?", "App de Canto",
            MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
        podeFechar = true;
        Close();
    }

    static bool DoApp(string endereco) { return endereco.StartsWith(Endereco, StringComparison.OrdinalIgnoreCase); }

    async void Abrir(object sender, EventArgs e)
    {
        try
        {
            string aqui = Path.GetDirectoryName(Application.ExecutablePath);
            string app = Path.GetDirectoryName(aqui);
            if (!File.Exists(Path.Combine(app, "inicio.html")))
                throw new Exception("Não achei inicio.html. O programa precisa ficar na pasta \"programa\", dentro da pasta do app.");
            CoreWebView2Environment ambiente = await CoreWebView2Environment.CreateAsync(null, Path.Combine(aqui, "dados"), null);
            await tela.EnsureCoreWebView2Async(ambiente);
            CoreWebView2 w = tela.CoreWebView2;
            w.Settings.AreDevToolsEnabled = false;
            w.Settings.AreDefaultContextMenusEnabled = false;
            w.Settings.IsStatusBarEnabled = false;
            // O microfone só é pedido quando alguém clica em algo que o usa, e a pasta de samples só quando alguém a conecta. Todo o resto é negado.
            w.PermissionRequested += (s, p) =>
            {
                p.State = (p.PermissionKind == CoreWebView2PermissionKind.Microphone || p.PermissionKind == CoreWebView2PermissionKind.FileReadWrite) && DoApp(p.Uri)
                    ? CoreWebView2PermissionState.Allow : CoreWebView2PermissionState.Deny;
            };
            w.NavigationStarting += (s, n) => { if (!DoApp(n.Uri)) n.Cancel = true; };
            w.NewWindowRequested += (s, n) => { n.Handled = true; };
            w.SetVirtualHostNameToFolderMapping("canto.example", app, CoreWebView2HostResourceAccessKind.DenyCors);
            await w.CallDevToolsProtocolMethodAsync("Network.enable", "{}");
            await w.CallDevToolsProtocolMethodAsync("Network.setCacheDisabled", "{\"cacheDisabled\":true}"); // música nova aparece sempre
            w.Navigate(Endereco + "inicio.html");
        }
        catch (Exception erro)
        {
            MessageBox.Show("Não deu para abrir o App de Canto.\n\n" + erro.Message, "App de Canto", MessageBoxButtons.OK, MessageBoxIcon.Error);
            Close();
        }
    }

    [STAThread]
    static void Main()
    {
        Application.EnableVisualStyles();
        Application.Run(new Janela());
    }
}