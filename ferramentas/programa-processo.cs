// Roda outro programa escondido e garante que ele, e tudo o que ele abrir, morra junto quando a pessoa para ou o app fecha.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;

public sealed class Processo : IDisposable
{
    [StructLayout(LayoutKind.Sequential)]
    struct Limites
    {
        public long TempoProcesso, TempoGrupo; public uint Regras; public UIntPtr MemMin, MemMax; public uint Quantos; public UIntPtr Afinidade; public uint Prioridade, Agenda;
        public ulong L, E, O, BL, BE, BO; // contadores de leitura e escrita, que o Windows pede e não usamos
        public UIntPtr MemProcesso, MemGrupo, PicoProcesso, PicoGrupo;
    }
    const int LimitesEstendidos = 9;
    const uint MorrerAoFechar = 0x2000;
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr CreateJobObject(IntPtr seguranca, string nome);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool SetInformationJobObject(IntPtr grupo, int tipo, ref Limites limites, int tamanho);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool AssignProcessToJobObject(IntPtr grupo, IntPtr processo);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool TerminateJobObject(IntPtr grupo, uint codigo);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);

    readonly object trava = new object();
    IntPtr grupo;
    bool parado;

    public Processo()
    {
        grupo = CreateJobObject(IntPtr.Zero, null);
        var limites = new Limites { Regras = MorrerAoFechar };
        if (grupo == IntPtr.Zero || !SetInformationJobObject(grupo, LimitesEstendidos, ref limites, Marshal.SizeOf(typeof(Limites))))
            throw new Win32Exception(Marshal.GetLastWin32Error());
    }

    // Só recebe opções fixas e caminhos do programa. Aspas não existem em caminho do Windows; se aparecerem, algo está errado.
    static string Citar(string opcao)
    {
        if (opcao.Contains("\"")) throw new ArgumentException("Opção com aspas: " + opcao);
        return "\"" + opcao + "\"";
    }

    /// <summary>Roda até o fim e devolve o código de saída. Cada linha da saída vai para aoLer, e as de erro para aoErrar.</summary>
    public int Rodar(string programa, IEnumerable<string> opcoes, string pasta, string pastaExtra, Action<string> aoLer, Action<string> aoErrar)
    {
        var pedido = new ProcessStartInfo(programa, String.Join(" ", opcoes.Select(Citar)))
        {
            UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = pasta,
            RedirectStandardOutput = true, RedirectStandardError = true, StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8
        };
        if (pastaExtra != null) pedido.EnvironmentVariables["PATH"] = pastaExtra + ";" + Environment.GetEnvironmentVariable("PATH");
        using (var p = new Process { StartInfo = pedido })
        {
            p.OutputDataReceived += (s, e) => { if (!String.IsNullOrWhiteSpace(e.Data)) aoLer(e.Data.Trim()); };
            p.ErrorDataReceived += (s, e) => { if (!String.IsNullOrWhiteSpace(e.Data)) aoErrar(e.Data.Trim()); };
            lock (trava)
            {
                if (parado) return -1;
                p.Start();
                if (!AssignProcessToJobObject(grupo, p.Handle) && !p.HasExited) { p.Kill(); throw new Win32Exception(Marshal.GetLastWin32Error()); }
            }
            p.BeginOutputReadLine();
            p.BeginErrorReadLine();
            p.WaitForExit();
            return p.ExitCode;
        }
    }

    public bool Parado { get { lock (trava) return parado; } }

    public void Parar() { lock (trava) { parado = true; if (grupo != IntPtr.Zero) TerminateJobObject(grupo, 1); } }

    public void Dispose() { lock (trava) { if (grupo != IntPtr.Zero) CloseHandle(grupo); grupo = IntPtr.Zero; } }

    /// <summary>Acha um programa instalado pelo winget ou no PATH. Devolve null se não houver.</summary>
    public static string Achar(string arquivo, string pacote)
    {
        string winget = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Microsoft", "WinGet", "Packages");
        var pastas = new List<string>();
        try
        {
            if (Directory.Exists(winget))
                foreach (string d in Directory.GetDirectories(winget, pacote + "_*"))
                {
                    pastas.Add(d);
                    pastas.AddRange(Directory.GetDirectories(d, "ffmpeg*").Select(s => Path.Combine(s, "bin")));
                }
        }
        catch (UnauthorizedAccessException) { } // sem acesso ao winget: resta o PATH
        pastas.AddRange((Environment.GetEnvironmentVariable("PATH") ?? "").Split(';').Select(d => d.Trim().Trim('"')));
        return pastas.Where(d => d.Length > 2 && d[1] == ':' && d.IndexOfAny(Path.GetInvalidPathChars()) < 0).Select(d => Path.Combine(d, arquivo)).FirstOrDefault(File.Exists);
    }
}
