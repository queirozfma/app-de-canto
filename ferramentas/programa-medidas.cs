// Quanto cada etapa leva neste PC, e as contas da barrinha e do tempo que falta. Tudo sai de música já medida: sem medida, a conta devolve nada.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Web.Script.Serialization;

/// <summary>Uma etapa que foi do começo ao fim.</summary>
public class Medida
{
    public string Etapa { get; set; }
    /// <summary>placa, processador ou vazio, nas etapas em que isso não muda.</summary>
    public string Onde { get; set; }
    /// <summary>Duração da música, em segundos.</summary>
    public double Duracao { get; set; }
    public double Segundos { get; set; }
}

public class Medidas
{
    public static readonly string[] Etapas = { "baixar", "separar", "transcrever", "letra", "notas", "montar" };
    const int Guardadas = 300, Recentes = 20;
    readonly string arquivo;
    List<Medida> lista = new List<Medida>();

    /// <param name="arquivo">onde guardar; null não guarda</param>
    public Medidas(string arquivo)
    {
        this.arquivo = arquivo;
        try { if (arquivo != null && File.Exists(arquivo)) lista = (new JavaScriptSerializer().Deserialize<List<Medida>>(File.ReadAllText(arquivo)) ?? lista).Where(Serve).ToList(); }
        catch (Exception e) { if (!(e is IOException || e is UnauthorizedAccessException || e is ArgumentException || e is InvalidOperationException)) throw; } // sem as medidas, só volta a "calculando"
    }

    static bool Serve(Medida m) { return m != null && Etapas.Contains(m.Etapa) && m.Duracao > 0 && m.Segundos > 0; }

    public void Anotar(string etapa, string onde, double duracao, double segundos)
    {
        var m = new Medida { Etapa = etapa, Onde = onde ?? "", Duracao = duracao, Segundos = segundos };
        if (!Serve(m)) return;
        lista.Add(m);
        if (lista.Count > Guardadas) lista.RemoveRange(0, lista.Count - Guardadas);
        try { if (arquivo != null) Disco.Gravar(arquivo, new JavaScriptSerializer().Serialize(lista)); }
        catch (Exception e) { if (!(e is IOException || e is UnauthorizedAccessException)) throw; } // vale enquanto o app estiver aberto
    }

    /// <summary>Segundos que a etapa deve levar, ou null se ainda não foi medida. Sem saber onde vai rodar, vale o lugar da última vez.</summary>
    public double? Prever(string etapa, string onde, double duracao)
    {
        Medida ultima = lista.LastOrDefault(m => m.Etapa == etapa);
        if (ultima == null) return null;
        string lugar = String.IsNullOrEmpty(onde) ? ultima.Onde : onde;
        Medida[] iguais = lista.Where(m => m.Etapa == etapa && m.Onde == lugar).Reverse().Take(Recentes).ToArray();
        double d = duracao > 0 ? duracao : lista.Average(m => m.Duracao); // a duração só chega com o download
        return iguais.Length == 0 ? (double?)null : iguais.Sum(m => m.Segundos) / iguais.Sum(m => m.Duracao) * d;
    }

    static IEnumerable<string> EtapasDe(Pedido p) { return p.JaPronta ? Etapas.Skip(3) : Etapas; } // letra trocada: só o fim é refeito

    double? PreverNa(Pedido p, string etapa) { return Prever(etapa, etapa == p.Etapa && p.Situacao == "andando" ? p.Onde : "", p.Duracao); }

    /// <summary>Quanto falta da etapa de agora: pelo número que o programa informa, se houver; senão, pelo tempo previsto.</summary>
    double? FaltaDaEtapa(Pedido p, DateTime agora)
    {
        double passou = Math.Max(0, (agora - p.InicioOnde).TotalSeconds);
        if (p.Etapa == "baixar" && p.Velocidade > 0 && p.Total > 0) return Math.Max(0, p.Total - p.Baixado) / p.Velocidade;
        if (p.Etapa != "baixar" && p.Porcento >= 10) return passou * (100 - p.Porcento.Value) / p.Porcento.Value;
        double? previsto = PreverNa(p, p.Etapa);
        return previsto == null ? null : (double?)Math.Max(previsto.Value - passou, previsto.Value * 0.05); // passou da conta: falta pouco, mas não zero
    }

    double? Somar(IEnumerable<double?> partes) { double s = 0; foreach (double? x in partes) { if (x == null) return null; s += x.Value; } return s; }

    double? FaltaDoDownload(Pedido p, DateTime agora)
    {
        if (p.Baixada || p.JaPronta || p.Situacao == "andando" && p.Etapa != "baixar" && p.Etapa != "") return 0;
        return p.Situacao == "andando" && p.Etapa == "baixar" ? FaltaDaEtapa(p, agora) : PreverNa(p, "baixar");
    }

    double? FaltaDoPreparo(Pedido p, DateTime agora)
    {
        string[] etapas = EtapasDe(p).Where(e => e != "baixar").ToArray();
        int atual = p.Situacao == "andando" ? Array.IndexOf(etapas, p.Etapa) : -1;
        return Somar(etapas.Skip(Math.Max(atual, 0)).Select(e => atual >= 0 && e == p.Etapa ? FaltaDaEtapa(p, agora) : PreverNa(p, e)));
    }

    /// <summary>Segundos até cada música ficar pronta, na ordem em que serão feitas: o preparo é um por vez, e os downloads correm ao lado.</summary>
    public Dictionary<Pedido, double?> Faltas(IEnumerable<Pedido> linhas, DateTime agora)
    {
        var faltas = new Dictionary<Pedido, double?>();
        double? livre = 0; // quando o preparo fica livre
        foreach (Pedido p in linhas.Where(p => p.Situacao == "andando" || p.Situacao == "esperando").OrderBy(Vez))
        {
            double? baixar = FaltaDoDownload(p, agora), preparar = FaltaDoPreparo(p, agora);
            livre = livre == null || baixar == null || preparar == null ? null : (double?)Math.Max(livre.Value, baixar.Value) + preparar;
            faltas[p] = livre;
        }
        return faltas;
    }

    static int Vez(Pedido p)
    {
        if (p.Situacao == "andando") return p.Etapa == "baixar" || p.Etapa == "" ? 2 : 0;
        return p.Baixada || p.JaPronta ? 1 : 3;
    }

    /// <summary>De 0 a 99: quanto da música já andou. Com todas as etapas medidas, cada uma pesa o seu tempo; sem isso, pesam igual. Nunca volta, e 100 é só para a pronta.</summary>
    public double Barra(Pedido p, DateTime agora)
    {
        if (p.Situacao == "pronta") return 100;
        string[] etapas = EtapasDe(p).ToArray();
        int atual = Array.IndexOf(etapas, p.Etapa);
        if (p.Situacao != "andando" || atual < 0) return p.Barra;
        double?[] tempos = etapas.Select(e => PreverNa(p, e)).ToArray();
        double[] pesos = tempos.Any(t => t == null) ? etapas.Select(e => 1.0).ToArray() : tempos.Select(t => t.Value).ToArray();
        double dentro = 0;
        if (p.Porcento != null) dentro = p.Porcento.Value / 100;
        else if (tempos[atual] != null) dentro = (agora - p.InicioOnde).TotalSeconds / tempos[atual].Value;
        double feito = pesos.Take(atual).Sum() + pesos[atual] * Math.Max(0, Math.Min(0.97, dentro));
        return Math.Max(p.Barra, Math.Min(99, 100 * feito / pesos.Sum()));
    }
}

public static class Placa
{
    /// <summary>Temperatura da placa de vídeo em graus, ou null se não der para ler.</summary>
    public static int? Calor()
    {
        var pedido = new ProcessStartInfo("nvidia-smi", "--query-gpu=temperature.gpu --format=csv,noheader,nounits") { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true };
        try
        {
            using (Process p = Process.Start(pedido))
            {
                if (!p.WaitForExit(4000)) { p.Kill(); return null; }
                int graus;
                return Int32.TryParse(p.StandardOutput.ReadLine(), out graus) ? graus : (int?)null;
            }
        }
        catch (System.ComponentModel.Win32Exception) { return null; } // PC sem placa da NVIDIA
        catch (InvalidOperationException) { return null; }            // terminou bem na hora de ser fechado
    }
}
