// "Pôr música nova": leva uma música do link até o karaokê. Baixa o áudio, chama o preparo e anota o andamento.
// O que já foi feito fica em para-preparar\nova\<id do vídeo>, para tentar de novo da etapa que falhou. Quem escolhe a música da vez é programa-fila.cs.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;

/// <summary>Uma linha da tabela. É guardada em disco entre uma tentativa e outra.</summary>
public class Pedido
{
    public string Video { get; set; }
    public string Cifra { get; set; }
    public string Nome { get; set; }
    /// <summary>esperando, andando, pronta ou erro.</summary>
    public string Situacao { get; set; }
    public string Etapa { get; set; }
    public string Detalhe { get; set; }
    public double? Porcento { get; set; }
    public string Erro { get; set; }
    /// <summary>A mensagem original do programa que falhou, para quem for investigar.</summary>
    public string Tecnico { get; set; }
    /// <summary>placa, processador ou vazio: onde a etapa de agora está rodando.</summary>
    public string Onde { get; set; }
    /// <summary>Duração da música em segundos, ou 0 se ainda não se sabe.</summary>
    public double Duracao { get; set; }
    /// <summary>De 0 a 100, só anda para a frente.</summary>
    public double Barra { get; set; }
    /// <summary>Segundos de cada etapa feita, e onde ela rodou.</summary>
    public Dictionary<string, double> Tempos { get; set; }
    public Dictionary<string, string> Lugares { get; set; }
    // Só do momento: bytes do download, bytes por segundo e relógios da etapa. InicioOnde recomeça quando a placa dá lugar ao processador.
    [ScriptIgnore] public double Baixado, Total, Velocidade;
    [ScriptIgnore] public DateTime InicioEtapa, InicioOnde, UltimoAviso;
    public string Id { get; set; }
    public bool TemLetra { get; set; }
    /// <summary>Chegou uma letra que ainda não foi usada.</summary>
    public bool LetraNova { get; set; }
    /// <summary>Já entrou no karaokê uma vez: daqui em diante só a letra e as notas são refeitas.</summary>
    public bool JaPronta { get; set; }
    /// <summary>O áudio já está na pasta de trabalho.</summary>
    public bool Baixada { get; set; }
    /// <summary>O YouTube já limitou este pedido uma vez, e ele voltou para a fila.</summary>
    public bool Limitada { get; set; }
    public List<string> Avisos { get; set; }
    public Pedido() { Situacao = "esperando"; Etapa = Detalhe = Nome = Erro = Tecnico = Onde = Cifra = Id = ""; Avisos = new List<string>(); Tempos = new Dictionary<string, double>(); Lugares = new Dictionary<string, string>(); }
}

/// <summary>Falha com o motivo em português simples, e a mensagem original à parte.</summary>
public class ErroDaMusica : Exception
{
    public readonly string Tecnico;
    public ErroDaMusica(string motivo, string tecnico) : base(motivo) { Tecnico = tecnico; }
}

/// <summary>O YouTube pediu para ir mais devagar.</summary>
public class LimiteDoYouTube : ErroDaMusica { public LimiteDoYouTube(string motivo, string tecnico) : base(motivo, tecnico) { } }

public static class Disco
{
    /// <summary>Grava com outro nome e troca no fim: o arquivo com o nome certo está sempre inteiro.</summary>
    public static void Gravar(string arquivo, string texto)
    {
        string rascunho = arquivo + ".tmp";
        File.WriteAllText(rascunho, texto, new UTF8Encoding(false));
        for (int vez = 0; ; vez++) // antivírus e afins seguram o arquivo por instantes
            try { if (File.Exists(arquivo)) File.Replace(rascunho, arquivo, null); else File.Move(rascunho, arquivo); return; }
            catch (Exception e) { if (vez >= 5 || !(e is IOException || e is UnauthorizedAccessException)) throw; System.Threading.Thread.Sleep(30 << vez); }
    }
}

public class MusicaNova
{
    const int MaximoMinutos = 15; // mais que isso não cabe na memória na hora de separar a voz
    const string PediuCalma = @"\b429\b|too many requests|rate.?limit|not a bot";
    static readonly string[] SoServiamParaSeparar = { "musica.wav", "semsil.wav", "amostra.wav" };
    readonly Pedido pedido;
    readonly object trava; // a mesma da fila, que lê o pedido enquanto ele anda
    readonly Processo processo;
    readonly string entrada, nova, preparo, baixador;
    readonly Medidas medidas;
    readonly Action guardar, publicar;
    bool inteira; // a etapa de agora começou do zero, e serve de medida

    public MusicaNova(string app, Pedido pedido, object trava, Processo processo, string preparo, string baixador, Medidas medidas, Action guardar, Action publicar)
    {
        if (processo == null) throw new Exception("O Windows não deixou começar o preparo. Feche e abra o app.");
        this.pedido = pedido; this.trava = trava; this.processo = processo; this.preparo = preparo; this.baixador = baixador; this.medidas = medidas; this.guardar = guardar; this.publicar = publicar;
        entrada = Path.Combine(app, "para-preparar");
        nova = Path.Combine(entrada, "nova");
    }

    string Pasta { get { return Path.Combine(nova, pedido.Video); } }

    // ---------- As etapas ----------
    /// <summary>Primeira parte: só usa a internet, e várias músicas podem estar nela ao mesmo tempo.</summary>
    public void Baixar()
    {
        if (AudioBaixado() == null) BaixarDoYouTube();
        lock (trava) if (pedido.Nome == "") pedido.Nome = "Música " + pedido.Video; // o download terminou, mas o app fechou antes de saber o título
    }

    /// <summary>Segunda parte: separa, ouve e monta. Uma música por vez, porque a placa e a memória não dão para duas.</summary>
    public void Montar()
    {
        using (new FileStream(Path.Combine(nova, ".trava"), FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None)) // duas janelas do app não preparam ao mesmo tempo
        {
            if (!pedido.JaPronta) Preparar("audio"); // chamado sempre: quem sabe o que já está pronto é o disco, e o preparo pula essas partes
            lock (trava)
            {
                if (pedido.LetraNova) File.Delete(Path.Combine(Pasta, "pronta.txt")); // sem isto o preparo diria que não há nada a fazer
                pedido.LetraNova = false;
            }
            try { Preparar("montar"); }
            catch { lock (trava) pedido.LetraNova = pedido.TemLetra; throw; } // a próxima tentativa refaz com a letra
            if (pedido.Id == "") throw new Exception("O preparo terminou sem dizer qual música ficou pronta.");
            lock (trava) pedido.JaPronta = true;
            FecharEtapa();
            guardar(); // antes de mexer nos arquivos: se o app fechar aqui, nada é baixado de novo
            if (AudioBaixado() != null) Arrumar();
        }
    }

    string AudioBaixado()
    {
        return Directory.GetFiles(Pasta, "audio.*").FirstOrDefault(a => Regex.IsMatch(a, @"\.(m4a|webm|opus|ogg|mp3|mp4|aac|flac|wav)\z") && !a.Contains(".temp.") && new FileInfo(a).Length > 0);
    }

    void BaixarDoYouTube()
    {
        Mudar("baixar");
        inteira = !Directory.GetFiles(Pasta, "audio.*").Any(); // sobra de download interrompido: esta vez será mais curta
        string programa = baixador ?? Processo.Achar("yt-dlp.exe", "yt-dlp.yt-dlp");
        if (programa == null) throw new Exception("Não achei o yt-dlp neste PC. É ele que baixa o áudio.");
        string artista = "", erro = "";
        int saida = processo.Rodar(programa, OpcoesDoBaixador(), Pasta, null, linha =>
        {
            if (linha.StartsWith("ARTISTA ")) artista = linha.Substring(8);
            else if (linha.StartsWith("TITULO ")) GuardarNome(artista, linha.Substring(7));
            else if (linha.StartsWith("DURACAO ")) { double d = Numero(linha.Substring(8)); if (d > 0) lock (trava) pedido.Duracao = d; }
            else if (linha.StartsWith("BAIXA ")) MostrarDownload(linha.Substring(6).Split('|'));
        }, linha => { if (!linha.StartsWith("WARNING")) erro = linha; });
        if (saida != 0 && Regex.IsMatch(erro, PediuCalma, RegexOptions.IgnoreCase)) throw new LimiteDoYouTube(ExplicarErro(erro), erro);
        if (saida != 0) throw new ErroDaMusica(ExplicarErro(erro), erro);
        if (AudioBaixado() == null) throw new Exception("Nada foi baixado. Transmissão ao vivo e vídeo com mais de " + MaximoMinutos + " minutos não servem.");
        FecharEtapa();
    }

    // Guardado assim que o título chega: se o download cair depois, a próxima tentativa já sabe o nome.
    void GuardarNome(string artista, string titulo)
    {
        lock (trava) { if (pedido.Nome != "") return; pedido.Nome = NomeDoVideo(artista, titulo); }
        try { guardar(); }
        catch (IOException) { } // é guardado de novo no fim da etapa
        catch (UnauthorizedAccessException) { }
        publicar();
    }

    List<string> OpcoesDoBaixador()
    {
        var o = new List<string> { "--ignore-config", "--no-playlist", "--continue", "--newline", "--no-color", "--encoding", "utf-8", "--retries", "2", "--fragment-retries", "2",
            "--socket-timeout", "30", "--match-filters", "!is_live & live_status!=?is_upcoming & duration<=?" + MaximoMinutos * 60, "-f", "bestaudio[ext=m4a]/bestaudio", "-o", "audio.%(ext)s",
            "--progress", "--progress-template", "download:BAIXA %(progress.downloaded_bytes)s|%(progress.total_bytes,progress.total_bytes_estimate)s|%(progress.speed)s", "--print", "before_dl:DURACAO %(duration)s", "--print", "before_dl:ARTISTA %(artist|)s", "--print", "before_dl:TITULO %(title)s", "--abort-on-unavailable-fragments", "--no-simulate" };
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
        return Regex.IsMatch(erro, PediuCalma, RegexOptions.IgnoreCase) ? "O YouTube limitou os pedidos. Espere um pouco e tente de novo."
            : Regex.IsMatch(erro, "private|unavailable|removed", RegexOptions.IgnoreCase) ? "O vídeo não está disponível."
            : Regex.IsMatch(erro, "sign in|403", RegexOptions.IgnoreCase) ? "O YouTube não liberou este áudio."
            : Regex.IsMatch(erro, "getaddrinfo|timed out|resolve|connection", RegexOptions.IgnoreCase) ? "Não consegui falar com o YouTube. Confira a internet."
            : "O download falhou.";
    }

    // Nome e letra vão por arquivo: nada do que a pessoa digitou entra na linha de comando.
    void Preparar(string parte)
    {
        File.WriteAllText(Path.Combine(Pasta, "nome.txt"), pedido.Nome, new UTF8Encoding(false));
        string powershell = Path.Combine(Environment.SystemDirectory, @"WindowsPowerShell\v1.0\powershell.exe"), ffmpeg = Processo.Achar("ffmpeg.exe", "yt-dlp.FFmpeg");
        string erro = "", ultimo = "";
        int saida = processo.Rodar(powershell, new[] { "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", preparo, "-Trabalho", Pasta, "-Parte", parte },
            Pasta, ffmpeg == null ? null : Path.GetDirectoryName(ffmpeg), linha =>
            {
                if (linha.StartsWith("ETAPA ")) Mudar(linha.Substring(6));
                else if (linha.StartsWith("DETALHE ")) { lock (trava) pedido.Detalhe = linha.Substring(8); publicar(); }
                else if (linha.StartsWith("ONDE ")) MudarLugar(linha.Substring(5));
                else if (linha.StartsWith("PORCENTO ")) { lock (trava) pedido.Porcento = Math.Min(100, Numero(linha.Substring(9))); publicar(); }
                else if (linha.StartsWith("AVISO ")) { lock (trava) pedido.Avisos.Add(linha.Substring(6)); publicar(); }
                else if (linha.StartsWith("ERRO ")) erro = linha.Substring(5);
                else if (linha.StartsWith("PRONTA ")) lock (trava) pedido.Id = linha.Substring(7);
            }, linha => ultimo = linha);
        if (saida != 0 || erro != "") throw ErroDoPreparo(erro, "código " + saida + ": " + ultimo);
    }

    // "não consegui tirar as notas, ver C:\\...": a pessoa lê o motivo, e o caminho do registro fica à parte.
    static ErroDaMusica ErroDoPreparo(string erro, string tecnico)
    {
        if (erro == "") return new ErroDaMusica("O preparo parou no meio.", tecnico);
        int registro = erro.IndexOf(", ver ", StringComparison.Ordinal);
        return registro < 0 ? new ErroDaMusica(erro, "") : new ErroDaMusica(erro.Substring(0, registro) + ".", erro.Substring(registro + 2));
    }

    // Música pronta: o áudio vai para junto dos outros originais, e o que só servia para separar sai (umas 5 vezes o que fica).
    // Ficam a voz, o instrumental e a letra ouvida, porque a letra pode ser trocada depois.
    void Arrumar()
    {
        string audio = AudioBaixado(), fim = Path.GetExtension(audio), destino = Path.Combine(entrada, pedido.Nome + fim);
        try
        {
            if (File.Exists(destino)) destino = Path.Combine(entrada, pedido.Nome + " " + pedido.Video + fim);
            File.Move(audio, destino);
            foreach (string sobra in SoServiamParaSeparar) File.Delete(Path.Combine(Pasta, sobra));
            string faixas = Path.Combine(Pasta, "faixas");
            if (Directory.Exists(faixas)) Directory.Delete(faixas, true);
        }
        catch (IOException e) { lock (trava) pedido.Avisos.Add("A música está pronta, mas não consegui arrumar os arquivos: " + e.Message); }
        catch (UnauthorizedAccessException e) { lock (trava) pedido.Avisos.Add("A música está pronta, mas não consegui arrumar os arquivos: " + e.Message); }
    }

    // ---------- Andamento ----------
    static double Numero(string texto)
    {
        double lido;
        return Double.TryParse(texto.Trim(), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out lido) ? lido : 0; // o baixador escreve NA quando não sabe
    }

    void Mudar(string etapa)
    {
        FecharEtapa();
        lock (trava)
        {
            pedido.Etapa = etapa;
            pedido.Detalhe = pedido.Onde = "";
            pedido.Porcento = null;
            pedido.InicioEtapa = pedido.InicioOnde = DateTime.UtcNow;
            inteira = etapa != "separar" && etapa != "transcrever"; // nestas, só depois que o trabalho de verdade começa: retomar pula o que já está pronto
        }
        publicar();
    }

    // Trocar a placa pelo processador recomeça a etapa: o relógio e a porcentagem também.
    void MudarLugar(string onde)
    {
        lock (trava)
        {
            inteira = true;
            if (pedido.Onde == onde) return;
            pedido.Onde = onde;
            pedido.Porcento = null;
            pedido.InicioOnde = DateTime.UtcNow;
        }
        publicar();
    }

    /// <summary>Anota quanto levou a etapa que acabou. A que falha não passa por aqui.</summary>
    void FecharEtapa()
    {
        lock (trava)
        {
            if (pedido.InicioEtapa == default(DateTime) || pedido.Etapa == "") return;
            double levou = (DateTime.UtcNow - pedido.InicioEtapa).TotalSeconds;
            if (inteira || !pedido.Tempos.ContainsKey(pedido.Etapa)) { pedido.Tempos[pedido.Etapa] = Math.Round(levou, 1); pedido.Lugares[pedido.Etapa] = pedido.Onde; }
            if (inteira) medidas.Anotar(pedido.Etapa, pedido.Onde, pedido.Duracao, (DateTime.UtcNow - pedido.InicioOnde).TotalSeconds);
            pedido.InicioEtapa = default(DateTime);
        }
    }

    void MostrarDownload(string[] partes)
    {
        if (partes.Length != 3) return;
        lock (trava)
        {
            pedido.Baixado = Numero(partes[0]); pedido.Total = Numero(partes[1]); pedido.Velocidade = Numero(partes[2]);
            pedido.Porcento = pedido.Total > 0 ? Math.Min(100, 100 * pedido.Baixado / pedido.Total) : (double?)null;
            if ((DateTime.UtcNow - pedido.UltimoAviso).TotalMilliseconds < 300) return; // o baixador fala muitas vezes por segundo
            pedido.UltimoAviso = DateTime.UtcNow;
        }
        publicar();
    }
}
