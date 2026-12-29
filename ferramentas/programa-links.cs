// Confere o que a pessoa colou em "Pôr música nova". Só saem daqui endereços montados de novo pelo programa, nunca o texto cru.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;

public static class Links
{
    static readonly string[] SitesYouTube = { "youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com" };
    static readonly string[] SitesCifra = { "cifraclub.com.br", "www.cifraclub.com.br", "m.cifraclub.com.br" };
    static readonly string[] CaminhosDeVideo = { "shorts", "embed", "live" };

    static Uri LerHttps(string texto)
    {
        Uri u;
        bool serve = Uri.TryCreate((texto ?? "").Trim(), UriKind.Absolute, out u) && u.Scheme == "https" && u.UserInfo == "" && u.IsDefaultPort;
        return serve ? u : null;
    }

    static string ParteDaBusca(Uri u, string nome)
    {
        return u.Query.TrimStart('?').Split('&').Where(p => p.StartsWith(nome + "=", StringComparison.Ordinal))
            .Select(p => p.Substring(nome.Length + 1)).FirstOrDefault();
    }

    /// <summary>Os 11 caracteres que identificam um vídeo do YouTube ou YouTube Music. Devolve null para playlist, busca, canal ou outro site.</summary>
    public static string IdDoVideo(string texto)
    {
        Uri u = LerHttps(texto);
        if (u == null) return null;
        string[] partes = u.AbsolutePath.Trim('/').Split('/');
        string id = null;
        if (u.Host == "youtu.be" && partes.Length == 1) id = partes[0];
        else if (SitesYouTube.Contains(u.Host) && u.AbsolutePath == "/watch") id = ParteDaBusca(u, "v");
        else if (SitesYouTube.Contains(u.Host) && partes.Length == 2 && CaminhosDeVideo.Contains(partes[0])) id = partes[1];
        return EhId(id) ? id : null;
    }

    public static bool EhId(string id) { return id != null && Regex.IsMatch(id, @"\A[A-Za-z0-9_-]{11}\z"); }

    public static string EnderecoDoVideo(string id) { return "https://www.youtube.com/watch?v=" + id; }

    /// <summary>Endereço da página da música no Cifra Club, sem busca nem âncora. Devolve null se não for página de música de lá.</summary>
    public static string PaginaCifra(string texto)
    {
        Uri u = LerHttps(texto);
        if (u == null || !SitesCifra.Contains(u.Host)) return null;
        Match m = Regex.Match(u.AbsolutePath, @"\A/([a-z0-9_-]+)/([a-z0-9_-]+)(/letra)?(/[a-z0-9_.-]*)?/?\z", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
        return m.Success ? "https://www.cifraclub.com.br/" + m.Groups[1].Value + "/" + m.Groups[2].Value + m.Groups[3].Value + "/" : null;
    }

    /// <summary>Nome que serve de arquivo no Windows: sem aspas, barras, quebras de linha nem caracteres invisíveis. Pode devolver vazio.</summary>
    public static string LimparNome(string nome)
    {
        char[] proibidos = Path.GetInvalidFileNameChars();
        var limpo = new StringBuilder();
        foreach (char c in (nome ?? "").Replace('|', '-')) // "Artista | Música" é comum em título de vídeo
            limpo.Append(Array.IndexOf(proibidos, c) >= 0 || CharUnicodeInfo.GetUnicodeCategory(c) == UnicodeCategory.Format ? ' ' : c);
        string junto = Regex.Replace(limpo.ToString(), @"\s+", " ").Trim(' ', '.', '-');
        if (junto.Length <= 120) return junto;
        int fim = char.IsHighSurrogate(junto[119]) ? 119 : 120; // não corta um emoji no meio
        return junto.Substring(0, fim).Trim(' ', '.', '-');
    }
}
