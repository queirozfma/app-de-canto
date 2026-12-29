"""Troca as palavras que o Whisper ouviu pelas da letra colada, mantendo os tempos.

Uso: python casar_letra.py letra.json letra.txt voz16.wav saida.json

letra.json  o que o Whisper ouviu (-ojf)
letra.txt   letra colada; pode não existir ou estar vazia, e aí só sai a legenda inventada
voz16.wav   voz separada, em um canal: palavra não ouvida só entra onde há voz
saida.json  mesmo formato do Whisper, uma palavra por trecho, para fazer_notas.py

Escreve linhas "DETALHE ..." e "AVISO ...", com contagens e sem mostrar a letra.
"""
import difflib
import json
import os
import pathlib
import sys
import wave
from array import array
from typing import NamedTuple

from limpar_letra import eh_legenda, limpar_letra, simplificar

# Pontos do alinhamento. Voltar para outro verso custa o bastante para não valer por uma palavra comum como "que".
IGUAL, DIFERENTE = 2.0, -0.6
SOBRA_OUVIDA, FALTA_OUVIR = 0.5, 0.35
PULO = 3.5
MESMA_MUSICA = 0.12     # parte do ouvido que precisa bater em sequências de 3 palavras. Medido: letra trocada, até 0,03; certa com metade errada, 0,31
MIN_OUVIDAS = 8         # com menos que isso não dá para saber se a letra é desta música
MIN_PALAVRA = 0.12      # segundos: mais rápido que isso ninguém canta
MAX_PALAVRA = 0.6       # segundos que uma palavra não ouvida ocupa, no máximo
MAIS_LONGA = 7.9        # fazer_notas.py joga fora trecho de uma palavra com mais de 8 s


# De onde veio cada casa do alinhamento, em um byte. ANDAR: tipo do passo, palavras ouvidas e palavras da letra que ele usa.
PULOU, FALTOU, SOBROU, TROCOU, UMA_POR_DUAS, DUAS_POR_UMA = 1, 2, 3, 4, 5, 6
ANDAR = {FALTOU: ("falta", 0, 1), SOBROU: ("sobra", 1, 0), TROCOU: ("troca", 1, 1), UMA_POR_DUAS: ("troca", 1, 2), DUAS_POR_UMA: ("troca", 2, 1)}


class Palavra(NamedTuple):
    ini: float
    fim: float
    texto: str


class Passo(NamedTuple):
    """Um passo do alinhamento: quais palavras ouvidas [i, i2) viram quais palavras da letra [j, j2)."""
    tipo: str
    i: int
    i2: int
    j: int
    j2: int


def semelhanca(a: str, b: str) -> float:
    """Pontos de trocar a palavra ouvida `a` pela da letra `b`."""
    if a == b:
        return IGUAL
    if abs(len(a) - len(b)) > 3 or not set(a) & set(b):
        return DIFERENTE
    parecido = difflib.SequenceMatcher(None, a, b, autojunk=False).ratio()
    return 2 * parecido - 0.5 if parecido >= 0.6 else DIFERENTE


def alinhar(ouvidas: list[str], letra: list[str], comecos: list[int]) -> list[Passo]:
    """Melhor caminho pela letra, podendo pular para o começo de qualquer verso: é assim que o refrão se repete.

    Guarda só as últimas linhas de pontos e um byte por casa para o caminho: rap longo com página comprida dá milhões de casas.
    """
    M = len(letra)
    nada = float("-inf")
    numero = {b: n for n, b in enumerate(dict.fromkeys(letra))}
    qual = [numero[b] for b in letra]
    dupla = [letra[j] + letra[j + 1] for j in range(M - 1)]
    notas: dict[str, array] = {}
    veio, saltos = [], []       # por palavra ouvida: de onde veio cada casa, e de onde saiu o pulo
    antes2, antes = None, None
    for i in range(len(ouvidas) + 1):
        linha, marca = [nada] * (M + 1), bytearray(M + 1)
        if i == 0:
            linha[0] = 0.0
        else:
            a = ouvidas[i - 1]
            if a not in notas:
                notas[a] = array("d", [semelhanca(a, b) for b in numero])
            junto = ouvidas[i - 2] + a if i > 1 else None
            _receber(linha, marca, antes, antes2, notas[a], qual, letra, dupla, a, junto)
        de = max(range(M + 1), key=linha.__getitem__)
        for k in comecos:
            if linha[de] - PULO > linha[k]:
                linha[k], marca[k] = linha[de] - PULO, PULOU
        for j in range(1, M + 1):
            if linha[j - 1] - FALTA_OUVIR > linha[j]:
                linha[j], marca[j] = linha[j - 1] - FALTA_OUVIR, FALTOU
        veio.append(marca)
        saltos.append(de)
        antes2, antes = antes, linha
    return _voltar(veio, saltos, max(range(M + 1), key=antes.__getitem__))


def _receber(linha: list[float], marca: bytearray, antes: list[float], antes2: list[float] | None, notas: array,
             qual: list[int], letra: list[str], dupla: list[str], ouvida: str, junto: str | None) -> None:
    """Preenche a linha de uma palavra ouvida a partir das anteriores."""
    for j in range(len(linha)):
        melhor, como = antes[j] - SOBRA_OUVIDA, SOBROU
        if j:
            v = antes[j - 1] + notas[qual[j - 1]]
            if v >= melhor:
                melhor, como = v, TROCOU
            if j > 1 and dupla[j - 2] == ouvida and antes[j - 2] + IGUAL >= melhor:
                melhor, como = antes[j - 2] + IGUAL, UMA_POR_DUAS
            if junto is not None and letra[j - 1] == junto and antes2[j - 1] + IGUAL >= melhor:
                melhor, como = antes2[j - 1] + IGUAL, DUAS_POR_UMA
        linha[j], marca[j] = melhor, como


def _voltar(veio: list[bytearray], saltos: list[int], j: int) -> list[Passo]:
    caminho, i = [], len(veio) - 1
    while veio[i][j]:
        como = veio[i][j]
        if como == PULOU:
            passo = Passo("pulo", i, i, saltos[i], j)
        else:
            tipo, di, dj = ANDAR[como]
            passo = Passo(tipo, i - di, i, j - dj, j)
        caminho.append(passo)
        i, j = passo.i, passo.j
    return caminho[::-1]


def quanto_bate(caminho: list[Passo], ouvidas: list[str], letra: list[str]) -> float:
    """Parte das palavras ouvidas que caiu em sequências de 3 ou mais iguais. Palavra comum solta não conta."""
    total = seguidas = 0
    fim_antes = None
    for p in [*caminho, Passo("fim", 0, 0, 0, 0)]:
        igual = p.tipo == "troca" and "".join(ouvidas[p.i:p.i2]) == "".join(letra[p.j:p.j2])
        if igual and (p.i, p.j) == fim_antes:
            seguidas += p.i2 - p.i
        else:
            total += seguidas if seguidas >= 3 else 0
            seguidas = p.i2 - p.i if igual else 0
        fim_antes = (p.i2, p.j2) if igual else None
    return total / max(1, len(ouvidas))


def achar_voz(caminho: str) -> list[tuple[float, float]]:
    """Trechos em que há voz, em segundos."""
    import numpy as np
    with wave.open(caminho) as w:
        taxa = w.getframerate()
        x = np.frombuffer(w.readframes(w.getnframes()), "<i2").astype(np.float32) / 32768
    passo = taxa // 10
    forca = np.sqrt(np.mean(x[:len(x) // passo * passo].reshape(-1, passo) ** 2, axis=1))
    trechos: list[list[float]] = []
    for k in np.nonzero(forca > 0.012)[0]:
        if trechos and k / 10 - trechos[-1][1] < 0.25:
            trechos[-1][1] = (k + 1) / 10
        else:
            trechos.append([k / 10, (k + 1) / 10])
    return [(a, b) for a, b in trechos if b - a >= 0.2]


def recortar(voz: list[tuple[float, float]], ini: float, fim: float) -> list[tuple[float, float]]:
    return [(max(a, ini), min(b, fim)) for a, b in voz if min(b, fim) - max(a, ini) > 0.05]


def espalhar(textos: list[str], livres: list[tuple[float, float]]) -> list[Palavra]:
    """Divide o tempo livre entre as palavras, pelo tamanho de cada uma. Encosta no fim, junto da próxima palavra ouvida."""
    tempo = sum(b - a for a, b in livres)
    usado = min(tempo, MAX_PALAVRA * len(textos))
    peso = sum(len(t) + 1 for t in textos)

    def no_relogio(gasto: float) -> float:
        for a, b in livres:
            if gasto <= b - a:
                return a + gasto
            gasto -= b - a
        return livres[-1][1]

    saida, gasto = [], tempo - usado
    for t in textos:
        parte = usado * (len(t) + 1) / peso
        ini = no_relogio(gasto + 1e-6)
        saida.append(Palavra(ini, max(ini, min(no_relogio(gasto + parte), ini + parte)), t))
        gasto += parte
    return saida


class Montagem:
    """Refaz a lista de palavras seguindo o caminho e guarda as contagens para o aviso."""

    def __init__(self, ouvidas: list[Palavra], versos: list[str], voz: list[tuple[float, float]] | None):
        self.ouvidas, self.voz = ouvidas, voz
        self.letra = [p for v in versos for p in v.split()]
        self.verso_de = [k for k, v in enumerate(versos) for _ in v.split()]
        self.saida: list[Palavra] = []
        self.faltando: list[int] = []       # palavras da letra esperando lugar
        self.entraram = self.sem_lugar = self.trocadas = self.mantidas = 0

    def tempo_livre(self, ini: float, fim: float) -> list[tuple[float, float]]:
        if self.voz is not None:
            return recortar(self.voz, ini, fim)
        return [(ini, fim)] if fim - ini > 0.05 else []

    def encaixar(self, proxima: float, borda: str = "") -> None:
        """Põe as palavras que faltavam entre a última da saída e a próxima ouvida."""
        faltam, self.faltando = self.faltando, []
        if not faltam:
            return
        antes = self.saida[-1] if self.saida else None
        livres = self.tempo_livre(antes.fim if antes else 0.0, proxima)
        tempo = sum(b - a for a, b in livres)
        if borda:
            cabem = self.so_o_que_cabe(faltam, tempo, borda)
            self.sem_lugar += len(faltam) - len(cabem)
            faltam = cabem
        textos = [self.letra[j] for j in faltam]
        if textos and tempo >= MIN_PALAVRA * len(textos):
            self.saida += espalhar(textos, livres)
        elif antes and 0 < len(textos) <= 3 and proxima - antes.ini >= MIN_PALAVRA * (len(textos) + 1):
            # O Whisper costuma esticar a palavra anterior por cima da que não ouviu: as duas dividem o tempo dela.
            fim = min(proxima, antes.ini + MAX_PALAVRA * (len(textos) + 1))
            self.saida[-1:] = espalhar([antes.texto, *textos], [(antes.ini, fim)])
        else:
            self.sem_lugar += len(textos)
            return
        self.entraram += len(textos)

    def so_o_que_cabe(self, faltam: list[int], tempo: float, borda: str) -> list[int]:
        """No começo e no fim da música só entram versos inteiros, dos mais perto da voz ouvida para os mais longe."""
        if self.voz is None:
            return []
        cantado = sum(p.fim - p.ini for p in self.ouvidas)
        cabem = int(tempo / max(MIN_PALAVRA, 0.7 * cantado / len(self.ouvidas)))
        versos: list[list[int]] = []
        for j in faltam:
            if versos and self.verso_de[versos[-1][-1]] == self.verso_de[j]:
                versos[-1].append(j)
            else:
                versos.append([j])
        if borda == "comeco":
            versos.reverse()
        ficam: list[int] = []
        for v in versos:
            if len(ficam) + len(v) > cabem:
                break
            ficam += v
        return sorted(ficam)

    def trocar(self, p: Passo) -> None:
        ini, fim = self.ouvidas[p.i].ini, self.ouvidas[p.i2 - 1].fim
        self.encaixar(ini, "" if self.saida else "comeco")
        textos = self.letra[p.j:p.j2]
        self.trocadas += simplificar("".join(o.texto for o in self.ouvidas[p.i:p.i2])) != simplificar("".join(textos))
        if len(textos) == 1:
            self.saida.append(Palavra(ini, fim, textos[0]))
        else:
            self.saida += espalhar(textos, [(ini, max(fim, ini + 0.06))])

    def manter(self, sobras: list[int]) -> None:
        """Verso cantado que a página não traz fica como o Whisper ouviu."""
        self.encaixar(self.ouvidas[sobras[0]].ini, "" if self.saida else "comeco")
        self.saida += [self.ouvidas[i] for i in sobras]
        self.mantidas += len(sobras)

    def no_meio_do_verso(self, j: int) -> bool:
        return 0 < j < len(self.letra) and self.verso_de[j - 1] == self.verso_de[j]

    def seguir(self, caminho: list[Passo]) -> list[Palavra]:
        usadas = {j for p in caminho if p.tipo == "troca" for j in range(p.j, p.j2)}
        sobras: list[int] = []
        for n, p in enumerate(caminho):
            if p.tipo == "sobra":
                sobras.append(p.i)
                if n + 1 < len(caminho) and caminho[n + 1].tipo == "sobra":
                    continue
                # Uma ou duas palavras a mais no meio de um verso são erro de ouvido; a página manda.
                if len(sobras) >= 3 or not self.no_meio_do_verso(p.j):
                    self.manter(sobras)
                sobras = []
            elif p.tipo == "falta":
                self.faltando.append(p.j)
            elif p.tipo == "pulo":
                self.faltando += [j for j in range(p.j, p.j2) if j not in usadas]
            else:
                self.trocar(p)
        ultimo = caminho[-1].j2 if caminho else 0
        self.faltando += [j for j in range(ultimo, len(self.letra)) if j not in usadas]
        self.encaixar(self.voz[-1][1] if self.voz else 0.0, "fim")
        return self.saida


def casar(ouvidas: list[Palavra], versos: list[str], voz: list[tuple[float, float]] | None = None) -> tuple[list[Palavra], list[str]]:
    """Palavras prontas e as mensagens para quem está esperando. Letra de outra música devolve o que foi ouvido."""
    if not versos:
        return ouvidas, ["AVISO A letra colada só tinha acordes ou marcas: ficou a letra automática."]
    if len(ouvidas) < MIN_OUVIDAS:
        return ouvidas, [f"AVISO Ouvi só {len(ouvidas)} palavras, pouco para conferir a letra colada: ficou a automática."]
    m = Montagem(ouvidas, versos, voz)
    comecos = [j for j in range(len(m.letra)) if not j or m.verso_de[j] != m.verso_de[j - 1]]
    a, b = [simplificar(p.texto) for p in ouvidas], [simplificar(t) for t in m.letra]
    caminho = alinhar(a, b, comecos)
    bate = quanto_bate(caminho, a, b)
    if bate < MESMA_MUSICA:
        return ouvidas, [f"AVISO A letra colada parece ser de outra música (só {bate:.0%} bateu): ficou a automática."]
    saida = m.seguir(caminho)
    mensagens = [f"DETALHE Letra casada: {bate:.0%} já batia, {m.trocadas} palavras trocadas, {m.entraram} incluídas."]
    if m.sem_lugar:
        mensagens.append(f"AVISO {m.sem_lugar} palavras coladas ficaram de fora: não achei onde são cantadas. Pode ser texto da página ou verso que o PC não ouviu.")
    if m.mantidas:
        mensagens.append(f"AVISO {m.mantidas} palavras cantadas não estão na página: ficaram como o PC ouviu.")
    return saida, mensagens


def em_formato_whisper(palavras: list[Palavra]) -> dict:
    trechos = []
    for p in palavras:
        tempos = {"from": round(p.ini * 1000), "to": round(min(p.fim, p.ini + MAIS_LONGA) * 1000)}
        trechos.append({"offsets": tempos, "text": " " + p.texto, "tokens": [{"text": " " + p.texto, "offsets": tempos}]})
    return {"transcription": trechos}


def main() -> None:
    from fazer_notas import juntar_palavras
    ouvido, colada, voz, saida = sys.argv[1:5]
    dados = json.loads(pathlib.Path(ouvido).read_text(encoding="utf-8", errors="replace"))
    dados["transcription"] = [t for t in dados["transcription"] if not eh_legenda(t["text"])]
    palavras = [Palavra(*p) for p in juntar_palavras(dados)]
    arquivo = pathlib.Path(colada)
    texto = arquivo.read_text(encoding="utf-8-sig", errors="replace") if arquivo.exists() else ""
    mensagens = ["DETALHE Sem letra colada: fica a automática."]
    if texto.strip():
        palavras, mensagens = casar(palavras, limpar_letra(texto), achar_voz(voz))
    pathlib.Path(saida + ".novo").write_text(json.dumps(em_formato_whisper(palavras), ensure_ascii=False), encoding="utf-8")
    os.replace(saida + ".novo", saida)
    print("\n".join(mensagens))


if __name__ == "__main__":
    main()
