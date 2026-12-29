"""Limpa a letra colada de uma página de cifra: ficam só os versos cantados.

Saem acordes, tablatura, marcas como [Refrão] e (2x), o cabeçalho da cifra e legenda inventada pelo Whisper.
"""
import re
import unicodedata

_ACORDE = re.compile(
    r"^\(?[A-G][#b♯♭]?(?:m|M|maj|min|dim|aug|sus|add|°|º|ø|\+|-)?(?:\d{1,2})?(?:M|maj|m|sus|add|°|º|\+|-|[#b]|\d|\([^)]*\))*(?:/[A-G]?[#b♯♭]?\d{0,2}[+-]?)?\)?\*?$")
_ENFEITE = re.compile(r"^(?:[|/\\%\-–.:,()]+|N\.C\.?|\(?\d{1,2}\s?x\)?|\(?x\s?\d{1,2}\)?)$", re.I)
_VEZES = re.compile(r"[(\[]\s*(?:\d{1,2}\s*x|x\s*\d{1,2}|\d{1,2}\s*vezes|bis)\s*[)\]]|(?<!\w)(?:\d{1,2}x|x\d{1,2})(?!\w)|\s+bis\s*$", re.I)
_PARTE = (r"(?:intro(?:du[cç][aã]o)?|(?:pr[eé]|p[oó]s)[- ]?(?:refr[aã]o|chorus)|refr[aã]o|chorus|hook|verso|verse|estrofe|ponte|bridge|solo|"
          r"interl[uú]dio|interlude|instrumental|final|outro|dedilhado|riff|primeira parte|segunda parte|terceira parte|(?:\d+[ªa] )?parte|part|tab|bis)")
_SO_PARTE = re.compile(rf"^[(\[]?\s*(?:repet(?:e|ir)\s+(?:o\s+)?)?{_PARTE}(?:\s+(?:final|\d+|[a-d]))?\s*[)\]]?\s*[:.]?\s*$", re.I)
_PARTE_ANTES = re.compile(rf"^{_PARTE}(?:\s+\d+)?\s*:\s*", re.I)
_CABECALHO = re.compile(
    r"^\s*composi(?:[cç][aã]o|tor|tores)\s*(?::|de\b|\s*$)"
    r"|^\s*(?:tom|afina[cç][aã]o|capotraste na|capotraste|capo|key|tuning|parte \d+ de \d+)\b\s*(?::|\d|\s*$)"
    r"|^\s*(?:composed by|(?:enviad[ao]|revisad[ao]|legendad[ao]|traduzid[ao]) por)\b"
    r"|cifra\s?club|letras\.mus|https?://|www\.|\bexibi[cç][oõ]es\b", re.I)
_LEGENDA = re.compile(
    r"legendas?\s+(?:por|pela|feitas?)\b|transcri[cç][aã]o\s+(?:e\s+legendas?|por)\b|amara\.org|subtitles?\s+(?:by|provided)|sous-titres|"
    r"captions?\s+by|inscreva-se\s+no\s+canal|obrigad[oa]\s+por\s+assistir|thanks?\s+(?:you\s+)?for\s+watching|subt[ií]tulos\s+(?:por|realizados)", re.I)


def simplificar(texto: str) -> str:
    """Só letras e números, sem acento e em minúsculas: é assim que duas palavras são comparadas."""
    sem_acento = "".join(c for c in unicodedata.normalize("NFD", texto) if not unicodedata.combining(c))
    return "".join(c for c in sem_acento.casefold() if c.isalnum())


def eh_legenda(texto: str) -> bool:
    """Crédito de legenda que o Whisper inventa em trecho sem voz. Frase comprida fica: pode ter verso junto."""
    return len(texto.split()) <= 14 and bool(_LEGENDA.search(texto))


def _eh_tablatura(linha: str) -> bool:
    riscos = sum(c in "-|" for c in linha)
    return riscos >= 5 and riscos > 0.35 * len(linha.replace(" ", ""))


def _eh_so_acorde(linha: str) -> bool:
    partes = linha.split()
    return any(_ACORDE.match(p) for p in partes) and all(_ACORDE.match(p) or _ENFEITE.match(p) for p in partes)


def limpar_linha(linha: str) -> str:
    """O verso sem as marcas da página, ou vazio quando a linha não é cantada."""
    linha = linha.replace("\u200b", "").replace("\ufeff", "").strip()
    if _eh_tablatura(linha) or _CABECALHO.search(linha) or eh_legenda(linha):
        return ""
    linha = _VEZES.sub(" ", re.sub(r"\[[^\]]*\]", " ", _VEZES.sub(" ", linha))).strip()
    if _SO_PARTE.match(linha):
        return ""
    linha = _PARTE_ANTES.sub("", linha).strip()
    if all(_ENFEITE.match(p) for p in linha.split()) or _eh_so_acorde(linha):
        return ""
    return " ".join(p for p in linha.split() if simplificar(p))


def limpar_letra(texto: str) -> list[str]:
    """Versos cantados, na ordem da página."""
    return [v for v in map(limpar_linha, texto.splitlines()) if v]
