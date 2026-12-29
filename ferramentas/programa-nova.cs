// "Pôr música nova": baixa o áudio de um link, chama o preparo e conta o andamento para a página. Uma música por vez.
// O que já foi feito fica em para-preparar\nova\<id do vídeo>, para tentar de novo da etapa que falhou.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

/// <summary>O que é guardado em disco entre uma tentativa e outra.</summary>
public class Pedido
{
    public string Video { get; set; }
    public string Cifra { get; set; }
    public string Nome { get; set; }
    public string Situacao { get; set; }
    public string Etapa { get; set; }
    public string Erro { get; set; }
    public string Id { get; set; }
    public bool AudioPronto { get; set; }
    public bool LetraDecidida { get; set; }
    public List<string> Avisos { get; set; }
    public Pedido() { Situacao = "vazio"; Etapa = Nome = Erro = Cifra = Id = ""; Avisos = new List<string>(); }
}

public class MusicaNova
{
    const int MaximoMinutos = 15; // mais que isso não cabe na memória na hora de separar a voz
    const int MaximoLetra = 20000;
    // Se a pasta de um pedido antigo do mesmo vídeo não pôde ser apagada, estes arquivos trariam o nome e a letra de antes.
    static readonly string[] SobrasDeOutroPedido = { "id.txt", "nome.txt", "letra.txt", "montando.txt", "pronta.txt" };
    readonly string entrada, nova, arquivoEstado;
    readonly Action<Dictionary<string, object>> publicar;
    readonly object trava = new object();
    Pedido pedido = new Pedido();
    string detalhe = "";
    double? porcento;
    Processo processo;

    // Trocados nos testes por versões de mentira.
    public string Baixador, Preparo;
    public Action<string> AbrirNoNavegador = endereco => Process.Start(new ProcessStartInfo(endereco) { UseShellExecute = true });

    public MusicaNova(string app, Action<Dictionary<string, object>> publicar)
    {
        this.publicar = publicar;
        entrada = Path.Combine(app, "para-preparar");
        nova = Path.Combine(entrada, "nova");
        arquivoEstado = Path.Combine(nova, "estado.json");
        Preparo = Path.Combine(app, "ferramentas", "preparar.ps1");
        Lembrar();
    }

    public bool Trabalhando { get { lock (trava) return pedido.Situacao == "andando"; } }
    string Pasta { get { return Path.Combine(nova, pedido.Video); } }

    // ---------- O que a página pede ----------
    public void Receber(string json)
    {
        Dictionary<string, object> m;
        try { m = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(json); }
        catch (ArgumentException) { return; }
        catch (InvalidOperationException) { return; }
        if (m == null) return;
        try { Atender(Texto(m, "tipo"), m); }
        catch (Exception e) { if (e is IOException || e is UnauthorizedAccessException || e is System.ComponentModel.Win32Exception) Recusar("", e.Message); else throw; }
    }

    static string Texto(Dictionary<string, object> m, string nome) { object v; return m.TryGetValue(nome, out v) ? v as string ?? "" : ""; }

    void Atender(string tipo, Dictionary<string, object> m)
    {
        object sim;
        if (tipo == "estado") Publicar();
        else if (tipo == "comecar") Comecar(Texto(m, "link"), Texto(m, "cifra"), Texto(m, "nome"), m.TryGetValue("autorizado", out sim) && true.Equals(sim));
        else if (tipo == "letra") ReceberLetra(Texto(m, "texto"));
        else if (tipo == "abrirCifra") AbrirCifra();
        else if (tipo == "tentar") Tentar();
        else if (tipo == "parar") Parar();
        else if (tipo == "descartar") Descartar();
    }

    void Comecar(string link, string cifra, string nome, bool autorizado)
    {
        string video = Links.IdDoVideo(link), pagina = Links.PaginaCifra(cifra);
        if (video == null) { Recusar("link", "Use o link de um vídeo do YouTube ou YouTube Music. Playlist e busca não servem."); return; }
        if (cifra.Trim() != "" && pagina == null) { Recusar("cifra", "Use o link da página da música no Cifra Club, ou deixe vazio."); return; }
        if (!autorizado) { Recusar("autorizado", "Confirme que você tem autorização para baixar este áudio."); return; }
        lock (trava)
        {
            if (pedido.Situacao != "vazio" && pedido.Situacao != "pronta") { Recusar("", "Já tem uma música em andamento. Termine ou descarte antes de começar outra."); return; }
            pedido = new Pedido { Video = video, Cifra = pagina ?? "", Nome = Links.LimparNome(nome), LetraDecidida = pagina == null };
            Directory.CreateDirectory(Pasta);
            foreach (string sobra in SobrasDeOutroPedido) File.Delete(Path.Combine(Pasta, sobra));
        }
        Seguir();
        if (pagina != null) AbrirCifra();
    }

    void ReceberLetra(string texto)
    {
        if (texto.Length > MaximoLetra) { Recusar("letra", "O texto tem " + texto.Length + " letras; o máximo é " + MaximoLetra + ". Cole só a letra da música."); return; }
        bool esperava;
        lock (trava)
        {
            bool tarde = pedido.Situacao == "vazio" || pedido.Situacao == "pronta" || pedido.Situacao == "andando" && pedido.AudioPronto && pedido.LetraDecidida;
            if (tarde) { Recusar("letra", "A letra desta música já foi montada."); return; }
            string arquivo = Path.Combine(Pasta, "letra.txt");
            if (texto.Trim() == "") File.Delete(arquivo);
            else File.WriteAllText(arquivo, texto, new UTF8Encoding(false));
            pedido.LetraDecidida = true;
            esperava = pedido.Situacao == "esperando-letra";
        }
        if (esperava) Seguir(); else { Guardar(); Publicar(); }
    }

    void AbrirCifra()
    {
        string pagina;
        lock (trava) pagina = pedido.Cifra;
        if (pagina == "") return;
        try { AbrirNoNavegador(pagina); }
        catch (Exception e) { Recusar("cifra", "Não consegui abrir o navegador: " + e.Message); }
    }

    void Tentar()
    {
        lock (trava) if (pedido.Situacao != "erro") return;
        Seguir();
    }

    public void Parar()
    {
        Processo p;
        lock (trava) p = processo;
        if (p != null) p.Parar();
    }

    void Descartar()
    {
        lock (trava)
        {
            if (pedido.Situacao == "andando") { Recusar("", "Pare o preparo antes de descartar."); return; }
            if (pedido.Video != null && Directory.Exists(Pasta)) Directory.Delete(Pasta, true);
            pedido = new Pedido();
        }
        Guardar();
        Publicar();
    }

    // ---------- As etapas ----------
    void Seguir()
    {
        lock (trava)
        {
            if (pedido.Situacao == "andando") return;
            pedido.Situacao = "andando";
            pedido.Erro = "";
            pedido.Avisos.Clear();
            try { processo = new Processo(); Guardar(); }
            catch (Exception e) // sem isto ficaria "andando" sem ninguém trabalhando
            {
                if (processo != null) processo.Dispose();
                processo = null;
                pedido.Situacao = "erro";
                pedido.Erro = "Não consegui começar: " + e.Message;
            }
        }
        if (Trabalhando) Task.Run(() => Trabalhar()); else Publicar();
    }

    // A situação só muda depois que tudo foi solto: assim uma letra que chega nesse instante não encontra o trabalho pela metade.
    void Trabalhar()
    {
        string fim, erro = "";
        try { fim = PassarPelasEtapas(); }
        catch (Exception e) { fim = "erro"; erro = processo.Parado ? "Você parou. O que já foi feito está guardado." : e.Message; }
        bool letraJaVeio;
        lock (trava)
        {
            processo.Dispose();
            processo = null;
            pedido.Situacao = fim;
            pedido.Erro = erro;
            letraJaVeio = fim == "esperando-letra" && pedido.LetraDecidida;
        }
        if (letraJaVeio) { Seguir(); return; }
        try { Guardar(); }
        catch (Exception e)
        {
            if (!(e is IOException || e is UnauthorizedAccessException)) throw;
            lock (trava) pedido.Avisos.Add("Não consegui guardar o andamento: " + e.Message);
        }
        Publicar();
    }

    string PassarPelasEtapas()
    {
        using (new FileStream(Path.Combine(nova, ".trava"), FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None)) // duas janelas do app não preparam ao mesmo tempo
        {
            if (AudioBaixado() == null) Baixar();
            lock (trava) if (pedido.Nome == "") pedido.Nome = "Música " + pedido.Video; // o download terminou, mas o app fechou antes de saber o título
            Preparar("audio"); // chamado sempre: quem sabe o que já está pronto é o disco, e o preparo pula essas partes
            lock (trava) pedido.AudioPronto = true;
            lock (trava) if (!pedido.LetraDecidida) { pedido.Etapa = "letra"; detalhe = ""; return "esperando-letra"; }
            Preparar("montar");
            if (pedido.Id == "") throw new Exception("O preparo terminou sem dizer qual música ficou pronta.");
            Arrumar();
            return "pronta";
        }
    }

    string AudioBaixado()
    {
        return Directory.GetFiles(Pasta, "audio.*").FirstOrDefault(a => Regex.IsMatch(a, @"\.(m4a|webm|opus|ogg|mp3|mp4|aac|flac|wav)\z") && !a.Contains(".temp.") && new FileInfo(a).Length > 0);
    }

    void Baixar()
    {
        Mudar("baixar", "");
        string programa = Baixador ?? Processo.Achar("yt-dlp.exe", "yt-dlp.yt-dlp");
        if (programa == null) throw new Exception("Não achei o yt-dlp neste PC. É ele que baixa o áudio.");
        string artista = "", erro = "";
        int saida = processo.Rodar(programa, OpcoesDoBaixador(), Pasta, null, linha =>
        {
            if (linha.StartsWith("ARTISTA ")) artista = linha.Substring(8);
            else if (linha.StartsWith("TITULO ")) GuardarNome(artista, linha.Substring(7));
            else if (linha.StartsWith("BAIXA ")) MostrarPorcento(linha.Substring(6));
        }, linha => { if (!linha.StartsWith("WARNING")) erro = linha; });
        if (saida != 0) throw new Exception(ExplicarErro(erro));
        if (AudioBaixado() == null) throw new Exception("Nada foi baixado. Transmissão ao vivo e vídeo com mais de " + MaximoMinutos + " minutos não servem.");
    }

    // Guardado assim que o título chega: se o download cair depois, a próxima tentativa já sabe o nome.
    void GuardarNome(string artista, string titulo)
    {
        lock (trava) { if (pedido.Nome != "") return; pedido.Nome = NomeDoVideo(artista, titulo); }
        try { Guardar(); }
        catch (IOException) { } // é guardado de novo no fim da etapa
        catch (UnauthorizedAccessException) { }
        Publicar();
    }

    List<string> OpcoesDoBaixador()
    {
        var o = new List<string> { "--ignore-config", "--no-playlist", "--continue", "--newline", "--no-color", "--encoding", "utf-8", "--retries", "2", "--fragment-retries", "2",
            "--socket-timeout", "30", "--match-filters", "!is_live & live_status!=?is_upcoming & duration<=?" + MaximoMinutos * 60, "-f", "bestaudio[ext=m4a]/bestaudio", "-o", "audio.%(ext)s",
            "--progress", "--progress-template", "download:BAIXA %(progress._percent_str)s", "--print", "before_dl:ARTISTA %(artist|)s", "--print", "before_dl:TITULO %(title)s", "--abort-on-unavailable-fragments", "--no-simulate" };
        string deno = Processo.Achar("deno.exe", "DenoLand.Deno"), ffmpeg = Processo.Achar("ffmpeg.exe", "yt-dlp.FFmpeg");
        if (deno != null) o.AddRange(new[] { "--js-runtimes", "deno:" + deno });
        if (ffmpeg != null) o.AddRange(new[] { "--ffmpeg-location", Path.GetDirectoryName(ffmpeg) });
        o.Add(Links.EnderecoDoVideo(pedido.Video));
        return o;
    }

    string NomeDoVideo(string artista, string titulo)
    {
        bool falta = artista != "" && titulo.IndexOf(artista, StringComparison.CurrentCultureIgnoreCase) < 0;
        string nome = Links.LimparNome(falta ? artista + " - " + titulo : titulo);
        return nome == "" ? "Música " + pedido.Video : nome;
    }

    static string ExplicarErro(string erro)
    {
        string motivo = Regex.IsMatch(erro, @"\b429\b|too many requests|rate.?limit", RegexOptions.IgnoreCase) ? "O YouTube limitou os pedidos. Espere um pouco e tente de novo."
            : Regex.IsMatch(erro, "private|unavailable|removed", RegexOptions.IgnoreCase) ? "O vídeo não está disponível."
            : Regex.IsMatch(erro, "sign in|403", RegexOptions.IgnoreCase) ? "O YouTube não liberou este áudio."
            : Regex.IsMatch(erro, "getaddrinfo|timed out|resolve|connection", RegexOptions.IgnoreCase) ? "Não consegui falar com o YouTube. Confira a internet."
            : "O download falhou.";
        return motivo + (erro == "" ? "" : " (" + erro + ")");
    }

    // Nome e letra vão por arquivo: nada do que a pessoa digitou entra na linha de comando.
    void Preparar(string parte)
    {
        File.WriteAllText(Path.Combine(Pasta, "nome.txt"), pedido.Nome, new UTF8Encoding(false));
        string powershell = Path.Combine(Environment.SystemDirectory, @"WindowsPowerShell\v1.0\powershell.exe"), ffmpeg = Processo.Achar("ffmpeg.exe", "yt-dlp.FFmpeg");
        string erro = "", ultimo = "";
        int saida = processo.Rodar(powershell, new[] { "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", Preparo, "-Trabalho", Pasta, "-Parte", parte },
            Pasta, ffmpeg == null ? null : Path.GetDirectoryName(ffmpeg), linha =>
            {
                if (linha.StartsWith("ETAPA ")) Mudar(linha.Substring(6), "");
                else if (linha.StartsWith("DETALHE ")) Mudar(null, linha.Substring(8));
                else if (linha.StartsWith("AVISO ")) { lock (trava) pedido.Avisos.Add(linha.Substring(6)); Publicar(); }
                else if (linha.StartsWith("ERRO ")) erro = linha.Substring(5);
                else if (linha.StartsWith("PRONTA ")) lock (trava) pedido.Id = linha.Substring(7);
            }, linha => ultimo = linha);
        if (saida != 0 || erro != "") throw new Exception(erro != "" ? erro : "O preparo parou no meio (código " + saida + "). " + ultimo);
    }

    // Música pronta: o áudio vai para junto dos outros originais, e o resto da pasta de trabalho sai.
    void Arrumar()
    {
        string audio = AudioBaixado(), fim = Path.GetExtension(audio), destino = Path.Combine(entrada, pedido.Nome + fim);
        try
        {
            if (File.Exists(destino)) destino = Path.Combine(entrada, pedido.Nome + " " + pedido.Video + fim);
            File.Move(audio, destino);
            Directory.Delete(Pasta, true);
        }
        catch (IOException e) { lock (trava) pedido.Avisos.Add("A música está pronta, mas não consegui arrumar os arquivos: " + e.Message); }
        catch (UnauthorizedAccessException e) { lock (trava) pedido.Avisos.Add("A música está pronta, mas não consegui arrumar os arquivos: " + e.Message); }
    }

    // ---------- Andamento ----------
    void Mudar(string etapa, string texto)
    {
        lock (trava) { if (etapa != null) pedido.Etapa = etapa; detalhe = texto; porcento = null; }
        Publicar();
    }

    void MostrarPorcento(string texto)
    {
        double lido;
        if (!Double.TryParse(texto.Trim().TrimEnd('%'), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out lido)) return;
        lock (trava) { if (porcento != null && lido < 100 && Math.Abs(lido - porcento.Value) < 1) return; porcento = lido; }
        Publicar();
    }

    /// <summary>O andamento do jeito que a página recebe.</summary>
    public Dictionary<string, object> Retrato()
    {
        lock (trava) return new Dictionary<string, object> {
            { "tipo", "musica-nova" }, { "situacao", pedido.Situacao }, { "etapa", pedido.Etapa }, { "detalhe", detalhe }, { "porcento", porcento }, { "nome", pedido.Nome },
            { "link", pedido.Video == null ? "" : Links.EnderecoDoVideo(pedido.Video) }, { "cifra", pedido.Cifra }, { "erro", pedido.Erro }, { "avisos", pedido.Avisos.ToArray() }, { "id", pedido.Id },
            { "temLetra", pedido.Video != null && File.Exists(Path.Combine(Pasta, "letra.txt")) }, { "letraDecidida", pedido.LetraDecidida } };
    }

    void Publicar() { if (publicar != null) publicar(Retrato()); }

    /// <summary>Último pedido recusado, para os testes.</summary>
    public string Recusa = "";
    void Recusar(string campo, string motivo)
    {
        Recusa = campo + ": " + motivo;
        if (publicar != null) publicar(new Dictionary<string, object> { { "tipo", "musica-nova-recusada" }, { "campo", campo }, { "motivo", motivo } });
    }

    void Guardar()
    {
        lock (trava)
        {
            Directory.CreateDirectory(nova);
            string rascunho = arquivoEstado + ".tmp";
            File.WriteAllText(rascunho, new JavaScriptSerializer().Serialize(pedido), new UTF8Encoding(false));
            for (int vez = 0; ; vez++) // antivírus e afins seguram o arquivo por instantes
                try { if (File.Exists(arquivoEstado)) File.Replace(rascunho, arquivoEstado, null); else File.Move(rascunho, arquivoEstado); return; }
                catch (Exception e) { if (vez >= 5 || !(e is IOException || e is UnauthorizedAccessException)) throw; System.Threading.Thread.Sleep(30 << vez); }
        }
    }

    // Ao abrir o app: volta ao que estava em andamento. O que veio do disco é conferido de novo antes de virar caminho ou link.
    void Lembrar()
    {
        try
        {
            if (!File.Exists(arquivoEstado)) return;
            Pedido lido = new JavaScriptSerializer().Deserialize<Pedido>(File.ReadAllText(arquivoEstado));
            if (lido == null || !Links.EhId(lido.Video) || lido.Situacao == "pronta" || lido.Situacao == "vazio" || !Directory.Exists(Path.Combine(nova, lido.Video))) return;
            lido.Cifra = Links.PaginaCifra(lido.Cifra) ?? "";
            lido.Nome = Links.LimparNome(lido.Nome);
            lido.Avisos = lido.Avisos ?? new List<string>();
            if (lido.Situacao == "andando") { lido.Situacao = "erro"; lido.Erro = "O app fechou no meio do preparo. O que já foi feito está guardado."; }
            pedido = lido;
        }
        catch (Exception e) { if (!(e is IOException || e is UnauthorizedAccessException || e is ArgumentException || e is InvalidOperationException)) throw; } // anotação estragada: começa do zero
    }
}
