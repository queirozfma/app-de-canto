// A tabela do "Pôr música nova": guarda as músicas pedidas e prepara uma por vez, na ordem. Um erro não para as outras.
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
    const int MaximoLetra = 20000, MaximoLinhas = 100;
    const int ProntasGuardadas = 30; // cada pronta guarda uns 200 MB, para a letra poder ser trocada depois
    // Se a pasta de um pedido antigo do mesmo vídeo não pôde ser apagada, estes arquivos trariam o nome e a letra de antes.
    static readonly string[] SobrasDeOutroPedido = { "id.txt", "nome.txt", "letra.txt", "montando.txt", "pronta.txt" };
    readonly string app, nova, arquivoEstado;
    readonly Action<Dictionary<string, object>> publicar;
    readonly object trava = new object();
    List<Pedido> linhas = new List<Pedido>();
    Processo processo;
    bool rodando, parando;

    // Trocados nos testes por versões de mentira.
    public string Baixador, Preparo;
    public Action<string> AbrirNoNavegador = endereco => Process.Start(new ProcessStartInfo(endereco) { UseShellExecute = true });

    public Fila(string app, Action<Dictionary<string, object>> publicar)
    {
        this.app = app;
        this.publicar = publicar;
        nova = Path.Combine(app, "para-preparar", "nova");
        arquivoEstado = Path.Combine(nova, "fila.json");
        Preparo = Path.Combine(app, "ferramentas", "preparar.ps1");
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
        if (tipo == "estado") Publicar();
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
            if (linhas.Count >= MaximoLinhas) return new[] { "", "A tabela já tem " + MaximoLinhas + " músicas. Tire as prontas antes de pôr mais." };
            var novo = new Pedido { Video = video, Cifra = pagina ?? "", TemLetra = letra.Trim() != "" };
            Directory.CreateDirectory(PastaDe(novo));
            foreach (string sobra in SobrasDeOutroPedido) File.Delete(Path.Combine(PastaDe(novo), sobra));
            if (novo.TemLetra) Disco.Gravar(Path.Combine(PastaDe(novo), "letra.txt"), letra);
            linhas.Add(novo);
        }
        return null;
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
                seguir = !linhas.Any(o => o.Situacao == "esperando"); // fila parada de propósito continua parada
                p.Situacao = "esperando";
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
        lock (trava) foreach (Pedido p in linhas.Where(p => p.Situacao == "erro" && (video == "" || p.Video == video))) p.Situacao = "esperando";
        Guardar();
        Seguir();
    }

    public void Parar()
    {
        lock (trava)
        {
            if (!rodando) return;
            parando = true;
            if (processo != null) processo.Parar();
        }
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
        }
        Guardar();
        Publicar();
    }

    // ---------- Uma por vez ----------
    void Seguir()
    {
        lock (trava)
        {
            if (!rodando && linhas.Any(p => p.Situacao == "esperando")) { rodando = true; parando = false; Task.Run(() => Trabalhar()); }
        }
        Publicar();
    }

    void Trabalhar()
    {
        for (Pedido p = Proxima(); p != null; p = Proxima())
        {
            string erro = null;
            try { Guardar(); Publicar(); new MusicaNova(app, p, trava, processo, Preparo, Baixador, Guardar, Publicar).Passar(); }
            catch (Exception e) { erro = e.Message; }
            Terminar(p, erro);
        }
        Publicar();
    }

    // Só diz que a fila acabou com a trava na mão: assim uma música posta nesse instante não fica esperando à toa.
    Pedido Proxima()
    {
        lock (trava)
        {
            Pedido p = parando ? null : linhas.FirstOrDefault(o => o.Situacao == "esperando");
            if (p == null) { rodando = parando = false; return null; }
            p.Situacao = "andando";
            p.Erro = p.Detalhe = p.Etapa = "";
            p.Porcento = null;
            p.Avisos.Clear();
            try { processo = new Processo(); }
            catch (System.ComponentModel.Win32Exception) { processo = null; } // Passar() reclama, e o erro fica na linha
            return p;
        }
    }

    void Terminar(Pedido p, string erro)
    {
        lock (trava)
        {
            if (processo != null) processo.Dispose();
            processo = null;
            // Letra colada no último instante: volta para a fila e refaz só essa parte.
            p.Situacao = parando && erro != null ? "esperando" : erro != null ? "erro" : p.LetraNova ? "esperando" : "pronta";
            p.Erro = p.Situacao == "erro" ? erro : "";
        }
        try { Guardar(); }
        catch (Exception e)
        {
            if (!EhDeArquivo(e)) throw;
            lock (trava) p.Avisos.Add("Não consegui guardar o andamento: " + e.Message);
        }
    }

    // ---------- Andamento ----------
    /// <summary>A tabela do jeito que a página recebe.</summary>
    public Dictionary<string, object> Retrato()
    {
        lock (trava) return new Dictionary<string, object> { { "tipo", "fila" }, { "rodando", rodando }, { "parando", parando }, { "linhas", linhas.Select(p => new Dictionary<string, object> {
            { "video", p.Video }, { "link", Links.EnderecoDoVideo(p.Video) }, { "cifra", p.Cifra }, { "nome", p.Nome }, { "situacao", p.Situacao }, { "etapa", p.Etapa }, { "detalhe", p.Detalhe },
            { "porcento", p.Porcento }, { "erro", p.Erro }, { "avisos", p.Avisos.ToArray() }, { "id", p.Id }, { "temLetra", p.TemLetra } }).ToArray() } };
    }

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
