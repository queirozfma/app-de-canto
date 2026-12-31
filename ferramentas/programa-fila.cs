// A tabela do "Pôr música nova": guarda as músicas pedidas e baixa até 3 juntas e prepara uma por vez. Um erro não para as outras.
// A fila fica em para-preparar\nova\fila.json, para o app poder fechar no meio. As etapas de cada música estão em programa-nova.cs.
using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

public class Fila
{
    const int MaximoLetra = 20000;
    const int MaximoLinhas = 200; // teto da tabela, mesmo com muito disco livre: ela é redesenhada a cada passo
    const long TrabalhoPorMusica = 250L << 20, FolgaNoDisco = 10L << 30;
    const int DownloadsJuntos = 3;
    const int ProntasGuardadas = 30; // cada pronta guarda uns 40 MB, para a letra poder ser trocada depois
    // Se a pasta de um pedido antigo do mesmo vídeo não pôde ser apagada, estes arquivos trariam o nome e a letra de antes.
    static readonly string[] SobrasDeOutroPedido = { "id.txt", "nome.txt", "letra.txt", "montando.txt", "pronta.txt" };
    readonly string app, nova, arquivoEstado;
    readonly Action<Dictionary<string, object>> publicar;
    readonly object trava = new object();
    List<Pedido> linhas = new List<Pedido>();
    readonly Dictionary<Pedido, Processo> ativos = new Dictionary<Pedido, Processo>();
    readonly HashSet<Pedido> baixando = new HashSet<Pedido>(); // os ativos que estão no download; o outro ativo, se houver, está no preparo
    int vagas = DownloadsJuntos, pausa;
    readonly HashSet<Pedido> lote = new HashSet<Pedido>(); // as músicas da barra geral: as desta leva, sem as que já estavam prontas
    readonly Medidas medidas;
    double barraGeral;
    int? calor;
    bool vigiando;
    bool rodando;
    bool parada;        // a pessoa clicou em Parar: nada começa até ela clicar em Iniciar
    bool emPausa;       // o YouTube limitou os pedidos: espera antes do próximo download
    bool semDownloads;  // limitou de novo: nenhum download começa até a pessoa clicar em Iniciar

    // Trocados nos testes por versões de mentira.
    public string Baixador, Preparo;
    public int PausaDoLimite = 60000; // milésimos de segundo
    public Func<long> EspacoLivre;
    public Action<string> AbrirNoNavegador = endereco => Process.Start(new ProcessStartInfo(endereco) { UseShellExecute = true });

    public Fila(string app, Action<Dictionary<string, object>> publicar)
    {
        this.app = app;
        this.publicar = publicar;
        nova = Path.Combine(app, "para-preparar", "nova");
        arquivoEstado = Path.Combine(nova, "fila.json");
        Preparo = Path.Combine(app, "ferramentas", "preparar.ps1");
        EspacoLivre = () => new DriveInfo(Path.GetPathRoot(Path.GetFullPath(app))).AvailableFreeSpace;
        medidas = new Medidas(Path.Combine(nova, "tempos.json"));
        Lembrar();
    }

    public bool Trabalhando { get { lock (trava) return rodando; } }
    string PastaDe(Pedido p) { return Path.Combine(nova, p.Video); }
    Pedido Achar(string video) { return linhas.FirstOrDefault(p => p.Video == video); }

    // ---------- O que a página pede ----------
    public void Receber(string json)
    {
        Dictionary<string, object> m;
        try { m = new JavaScriptSerializer { MaxJsonLength = 2 * MaximoLinhas * MaximoLetra }.Deserialize<Dictionary<string, object>>(json); }
        catch (ArgumentException) { return; }
        catch (InvalidOperationException) { return; }
        if (m == null) return;
        try { Atender(Texto(m, "tipo"), m); }
        catch (Exception e) { if (EhDeArquivo(e) || e is System.ComponentModel.Win32Exception) Recusar(Texto(m, "video"), "", e.Message); else throw; }
    }

    static bool EhDeArquivo(Exception e) { return e is IOException || e is UnauthorizedAccessException; }
    static string Texto(Dictionary<string, object> m, string nome) { object v; return m.TryGetValue(nome, out v) ? v as string ?? "" : ""; }

    void Atender(string tipo, Dictionary<string, object> m)
    {
        string video = Texto(m, "video");
        if (tipo == "estado") { Publicar(); LerCalor(); }
        else if (tipo == "comecar") Comecar(m);
        else if (tipo == "letra") ReceberLetra(video, Texto(m, "texto"));
        else if (tipo == "abrirCifra") AbrirCifra(Texto(m, "cifra"));
        else if (tipo == "tentar") Tentar(video);
        else if (tipo == "parar") Parar();
        else if (tipo == "tirar") Tirar(video);
    }

    // Linha boa entra na fila; linha recusada volta para a página com o motivo e não atrapalha as outras.
    void Comecar(Dictionary<string, object> m)
    {
        object lista;
        m.TryGetValue("linhas", out lista);
        foreach (var linha in (lista as IEnumerable ?? new object[0]).OfType<Dictionary<string, object>>())
        {
            string[] recusa;
            try { recusa = Aceitar(linha); }
            catch (Exception e) { if (!EhDeArquivo(e)) throw; recusa = new[] { "", e.Message }; }
            if (recusa != null) Recusar(Texto(linha, "rascunho"), recusa[0], recusa[1]);
            else if (publicar != null) publicar(new Dictionary<string, object> { { "tipo", "fila-aceita" }, { "rascunho", Texto(linha, "rascunho") } });
        }
        Guardar();
        Seguir();
    }

    string[] Aceitar(Dictionary<string, object> linha)
    {
        object sim;
        string video = Links.IdDoVideo(Texto(linha, "link")), cifra = Texto(linha, "cifra"), pagina = Links.PaginaCifra(cifra), letra = Texto(linha, "letra");
        if (video == null) return new[] { "link", "Use o link de um vídeo do YouTube ou YouTube Music. Playlist e busca não servem." };
        if (cifra.Trim() != "" && pagina == null) return new[] { "cifra", "Use o link da página da música no Cifra Club, ou deixe vazio." };
        if (!linha.TryGetValue("autorizado", out sim) || !true.Equals(sim)) return new[] { "autorizado", "Marque que você tem autorização para baixar este áudio." };
        if (letra.Length > MaximoLetra) return new[] { "letra", LetraGrande(letra) };
        lock (trava)
        {
            int repetida = linhas.FindIndex(p => p.Video == video);
            if (repetida >= 0) return new[] { "link", "Este link já está na linha " + (repetida + 1) + "." };
            int maximo = Maximo();
            if (linhas.Count >= maximo) return new[] { "", maximo == MaximoLinhas ? "A tabela já tem " + maximo + " músicas. Tire as prontas antes de pôr mais." : "Não há espaço no disco para mais esta. Libere espaço e tente de novo." };
            var novo = new Pedido { Video = video, Cifra = pagina ?? "", TemLetra = letra.Trim() != "" };
            Directory.CreateDirectory(PastaDe(novo));
            foreach (string sobra in SobrasDeOutroPedido) File.Delete(Path.Combine(PastaDe(novo), sobra));
            if (novo.TemLetra) Disco.Gravar(Path.Combine(PastaDe(novo), "letra.txt"), letra);
            linhas.Add(novo);
            Incluir(novo);
        }
        return null;
    }

    /// <summary>Quantas linhas a tabela aceita agora: as que já estão nela mais as que cabem no disco.</summary>
    public int Maximo()
    {
        lock (trava)
        {
            long reservadas = linhas.Count(p => !p.JaPronta), cabem = (EspacoLivre() - FolgaNoDisco) / TrabalhoPorMusica - reservadas;
            return (int)Math.Min(MaximoLinhas, linhas.Count + Math.Max(0, cabem));
        }
    }

    static string LetraGrande(string letra) { return "O texto tem " + letra.Length + " letras; o máximo é " + MaximoLetra + ". Cole só a letra da música."; }

    // Vale em qualquer hora: antes, durante e depois. Numa música pronta, só a letra e as notas são refeitas.
    void ReceberLetra(string video, string texto)
    {
        if (texto.Length > MaximoLetra) { Recusar(video, "letra", LetraGrande(texto)); return; }
        if (texto.Trim() == "") { Recusar(video, "letra", "Cole a letra na caixa antes de usar."); return; }
        bool seguir = false;
        lock (trava)
        {
            Pedido p = Achar(video);
            if (p == null) return;
            Disco.Gravar(Path.Combine(PastaDe(p), "letra.txt"), texto);
            p.TemLetra = p.LetraNova = true;
            if (p.Situacao == "pronta")
            {
                seguir = rodando && !parada || !linhas.Any(o => o.Situacao == "esperando"); // fila parada de propósito continua parada
                p.Situacao = "esperando";
                p.Barra = 0; // é outro trabalho, só com as três últimas etapas
                Incluir(p);
            }
        }
        Guardar();
        if (seguir) Seguir(); else Publicar();
    }

    void AbrirCifra(string link)
    {
        string pagina = Links.PaginaCifra(link);
        if (pagina == null) { Recusar("", "cifra", "Este não é o link de uma música no Cifra Club."); return; }
        try { AbrirNoNavegador(pagina); }
        catch (Exception e) { Recusar("", "cifra", "Não consegui abrir o navegador: " + e.Message); }
    }

    /// <summary>Sem dizer qual, tenta todas as que pararam.</summary>
    void Tentar(string video)
    {
        lock (trava) foreach (Pedido p in linhas.Where(p => p.Situacao == "erro" && (video == "" || p.Video == video))) { p.Situacao = "esperando"; p.Baixada = p.Limitada = false; Incluir(p); } // o áudio que já está no disco não é baixado de novo
        Guardar();
        Seguir();
    }

    public void Parar()
    {
        lock (trava)
        {
            if (!rodando) return;
            parada = true;
            emPausa = false;
            pausa++;
            foreach (Processo processo in ativos.Values) if (processo != null) processo.Parar();
        }
        Distribuir();
    }

    // Numa pronta, sai só da tabela: a música continua no app.
    void Tirar(string video)
    {
        lock (trava)
        {
            Pedido p = Achar(video);
            if (p == null) return;
            if (p.Situacao == "andando") { Recusar(video, "", "Pare o preparo antes de tirar esta música."); return; }
            if (Directory.Exists(PastaDe(p))) Directory.Delete(PastaDe(p), true);
            linhas.Remove(p);
            lote.Remove(p);
        }
        Guardar();
        Publicar();
    }

    // ---------- Quem é a vez ----------
    void Seguir()
    {
        lock (trava) semDownloads = parada = false;
        Distribuir();
    }

    // Chamado sempre que algo muda. Decide tudo com a trava na mão: assim uma música posta nesse instante não fica esperando à toa.
    void Distribuir()
    {
        lock (trava)
        {
            if (!parada)
            {
                while (!emPausa && !semDownloads && baixando.Count < vagas && Proxima(false) != null) Ativar(Proxima(false), true);
                if (ativos.Count == baixando.Count && Proxima(true) != null) Ativar(Proxima(true), false);
            }
            bool antes = rodando;
            rodando = ativos.Count > 0 || emPausa && Proxima(false) != null;
            if (rodando && !antes) { lote.RemoveWhere(p => p.Situacao == "pronta"); foreach (Pedido p in linhas.Where(p => p.Situacao == "esperando" || p.Situacao == "andando")) lote.Add(p); barraGeral = 0; }
            if (rodando && !vigiando) { vigiando = true; Task.Run(() => Vigiar()); }
        }
        Publicar();
    }

    Pedido Proxima(bool baixada) { return linhas.FirstOrDefault(p => p.Situacao == "esperando" && (p.Baixada || p.JaPronta) == baixada); }

    void Ativar(Pedido p, bool baixar)
    {
        p.Situacao = "andando";
        p.Erro = p.Tecnico = p.Detalhe = p.Etapa = p.Onde = "";
        p.Baixado = p.Total = p.Velocidade = 0;
        p.InicioEtapa = p.InicioOnde = DateTime.UtcNow;
        p.Porcento = null;
        p.Avisos.Clear();
        Processo processo = null;
        try { processo = new Processo(); }
        catch (System.ComponentModel.Win32Exception) { } // MusicaNova reclama, e o erro fica na linha
        ativos[p] = processo;
        if (baixar) baixando.Add(p);
        Task.Run(() => Fazer(p, processo, baixar));
    }

    void Fazer(Pedido p, Processo processo, bool baixar)
    {
        Exception erro = null;
        try
        {
            Guardar();
            var musica = new MusicaNova(app, p, trava, processo, Preparo, Baixador, medidas, Guardar, Publicar);
            if (baixar) musica.Baixar(); else musica.Montar();
        }
        catch (Exception e) { erro = e; }
        Terminar(p, erro, baixar);
        Distribuir();
    }

    void Terminar(Pedido p, Exception erro, bool baixar)
    {
        lock (trava)
        {
            bool pararam = ativos[p] != null && ativos[p].Parado;
            if (ativos[p] != null) ativos[p].Dispose();
            ativos.Remove(p);
            baixando.Remove(p);
            p.Erro = "";
            p.Tecnico = erro is ErroDaMusica ? ((ErroDaMusica)erro).Tecnico : "";
            if (pararam && erro != null) p.Situacao = "esperando";
            else if (erro is LimiteDoYouTube) IrMaisDevagar(p, erro.Message);
            else if (erro != null) { p.Situacao = "erro"; p.Erro = erro.Message; }
            else if (baixar) { p.Situacao = "esperando"; p.Baixada = true; p.Limitada = false; }
            else p.Situacao = p.LetraNova ? "esperando" : "pronta"; // letra colada no último instante: volta para a fila e refaz só essa parte
        }
        try { Guardar(); }
        catch (Exception e)
        {
            if (!EhDeArquivo(e)) throw;
            lock (trava) p.Avisos.Add("Não consegui guardar o andamento: " + e.Message);
        }
    }

    // Na primeira vez, um download por vez e depois de uma pausa. Se limitar de novo, para de pedir: insistir só pioraria.
    void IrMaisDevagar(Pedido p, string motivo)
    {
        vagas = 1;
        if (p.Limitada) { p.Situacao = "erro"; p.Erro = motivo; semDownloads = true; return; }
        p.Limitada = true;
        p.Situacao = "esperando";
        p.Detalhe = "O YouTube limitou os pedidos. Tento de novo daqui a pouco, uma por vez.";
        emPausa = true;
        int esta = ++pausa;
        Task.Delay(PausaDoLimite).ContinueWith(t =>
        {
            lock (trava) { if (esta != pausa) return; emPausa = false; }
            Distribuir();
        });
    }

    // ---------- Andamento ----------
    // Música nova na fila aumenta o trabalho: só aí a barra geral recomeça a conta.
    void Incluir(Pedido p) { if (lote.Add(p) || p.Barra == 0) barraGeral = 0; }

    // Enquanto há trabalho, o tempo e a barra andam a cada segundo, e a temperatura é lida a cada cinco.
    void Vigiar()
    {
        for (int vez = 0; ; vez++)
        {
            lock (trava) if (!rodando) { vigiando = false; return; }
            if (vez % 5 == 0) LerCalor(); else Publicar();
            System.Threading.Thread.Sleep(1000);
        }
    }

    void LerCalor()
    {
        Task.Run(() => { int? lido = Placa.Calor(); lock (trava) calor = lido; Publicar(); });
    }

    void AndarBarras(DateTime agora)
    {
        foreach (Pedido p in linhas) p.Barra = medidas.Barra(p, agora);
        Pedido[] contam = linhas.Where(p => lote.Contains(p) && p.Situacao != "erro").ToArray(); // a que falhou não segura a barra das outras
        if (contam.Length > 0) barraGeral = Math.Max(barraGeral, Math.Min(rodando ? 99 : 100, contam.Average(p => p.Barra)));
    }

    Dictionary<string, object> RetratoDe(Pedido p, double? falta, DateTime agora)
    {
        return new Dictionary<string, object> {
            { "video", p.Video }, { "link", Links.EnderecoDoVideo(p.Video) }, { "cifra", p.Cifra }, { "nome", p.Nome }, { "situacao", p.Situacao }, { "etapa", p.Etapa }, { "detalhe", p.Detalhe },
            { "porcento", p.Porcento }, { "erro", p.Erro }, { "tecnico", p.Tecnico }, { "avisos", p.Avisos.ToArray() }, { "id", p.Id }, { "temLetra", p.TemLetra }, { "baixada", p.Baixada },
            { "onde", p.Onde }, { "baixado", p.Baixado }, { "total", p.Total }, { "velocidade", p.Velocidade }, { "tempos", p.Tempos }, { "lugares", p.Lugares }, { "barra", Math.Floor(p.Barra) },
            { "passou", p.Situacao == "andando" && p.InicioEtapa != default(DateTime) ? Math.Floor((agora - p.InicioEtapa).TotalSeconds) : 0 }, { "falta", falta } };
    }

    /// <summary>A tabela do jeito que a página recebe.</summary>
    public Dictionary<string, object> Retrato()
    {
        lock (trava)
        {
            DateTime agora = DateTime.UtcNow;
            AndarBarras(agora);
            Dictionary<Pedido, double?> faltas = rodando ? medidas.Faltas(linhas, agora) : new Dictionary<Pedido, double?>();
            double? tudo = faltas.Count > 0 && faltas.Values.All(f => f != null) ? faltas.Values.Max() : null;
            return new Dictionary<string, object> { { "tipo", "fila" }, { "maximo", MaximoOuTeto() }, { "rodando", rodando }, { "parando", rodando && parada }, { "calor", calor },
                { "barra", Math.Floor(barraGeral) }, { "falta", tudo }, { "linhas", linhas.Select(p => RetratoDe(p, faltas.ContainsKey(p) ? faltas[p] : null, agora)).ToArray() } };
        }
    }

    int MaximoOuTeto() { try { return Maximo(); } catch (Exception e) { if (!EhDeArquivo(e)) throw; return MaximoLinhas; } } // só informa; quem recusa é Aceitar

    void Publicar() { if (publicar != null) publicar(Retrato()); }

    /// <summary>Último pedido recusado, para os testes.</summary>
    public string Recusa = "";
    void Recusar(string linha, string campo, string motivo)
    {
        Recusa = campo + ": " + motivo;
        if (publicar != null) publicar(new Dictionary<string, object> { { "tipo", "fila-recusada" }, { "linha", linha }, { "campo", campo }, { "motivo", motivo } });
    }

    void Guardar()
    {
        lock (trava) { Directory.CreateDirectory(nova); Disco.Gravar(arquivoEstado, new JavaScriptSerializer().Serialize(linhas)); }
    }

    // Ao abrir o app, a fila volta parada: quem decide quando o PC fica pesado é a pessoa. O que veio do disco é conferido de novo antes de virar caminho ou link.
    void Lembrar()
    {
        try
        {
            if (!File.Exists(arquivoEstado)) return;
            foreach (Pedido p in new JavaScriptSerializer().Deserialize<List<Pedido>>(File.ReadAllText(arquivoEstado)) ?? new List<Pedido>())
            {
                if (p == null || !Links.EhId(p.Video) || Achar(p.Video) != null || !Directory.Exists(PastaDe(p))) continue;
                p.Cifra = Links.PaginaCifra(p.Cifra) ?? "";
                p.Nome = Links.LimparNome(p.Nome);
                p.Avisos = p.Avisos ?? new List<string>();
                p.Tempos = p.Tempos ?? new Dictionary<string, double>();
                p.Lugares = p.Lugares ?? new Dictionary<string, string>();
                p.Barra = Math.Max(0, Math.Min(100, p.Barra));
                p.Baixada = p.Limitada = false; // quem sabe se o áudio está lá é o disco
                if (p.Situacao != "pronta" && p.Situacao != "erro") p.Situacao = "esperando";
                linhas.Add(p);
            }
            foreach (Pedido velha in linhas.Where(p => p.Situacao == "pronta").Reverse().Skip(ProntasGuardadas).ToArray()) { Directory.Delete(PastaDe(velha), true); linhas.Remove(velha); }
        }
        catch (Exception e) { if (!(EhDeArquivo(e) || e is ArgumentException || e is InvalidOperationException)) throw; GuardarEstragada(); }
    }

    // A próxima gravação escreveria por cima; com a cópia, ainda dá para recuperar os links à mão.
    void GuardarEstragada()
    {
        try { File.Copy(arquivoEstado, arquivoEstado + ".estragada", true); }
        catch (Exception e) { if (!EhDeArquivo(e)) throw; }
    }
}
