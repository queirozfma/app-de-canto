"""Testes da limpeza e do casamento da letra. Todas as frases são inventadas; nenhuma é de música real.

Uso: python ferramentas/testes_casar_letra.py
"""
import json
import pathlib
import subprocess
import sys
import tempfile
import unittest
import wave

from casar_letra import MAIS_LONGA, Palavra, achar_voz, casar, em_formato_whisper
from limpar_letra import eh_legenda, limpar_letra

VERSO_1 = ["o gato azul comprou um guarda-chuva", "e foi nadar na fila do cinema", "ninguém sabia onde ficava a chuva", "nem quem pagou o preço do problema"]
REFRAO = ["dança, tamanduá, dança no quintal", "que o relógio perdeu o jornal"]
VERSO_2 = ["a formiga vendeu sua bicicleta", "pra comprar três planetas de papel", "guardou a lua dentro da gaveta", "e pintou de laranja todo o céu"]
PAGINA = [*VERSO_1, *REFRAO, *VERSO_2]
OUTRA = ["seu cachorro dirige um caminhão vermelho", "cheio de abacaxi e de pandeiro", "quando a neve derrete no espelho", "eu almoço farinha com tempero"]


def ouvir(versos: list[str], ini: float = 10.0, passo: float = 0.4) -> list[Palavra]:
    """O que o Whisper devolveria: uma palavra a cada `passo` segundos."""
    return [Palavra(ini + k * passo, ini + k * passo + passo * 0.9, p) for k, p in enumerate(" ".join(versos).split())]


def texto(palavras: list[Palavra]) -> str:
    return " ".join(p.texto for p in palavras)


class Limpeza(unittest.TestCase):
    def test_tira_acordes_tablatura_e_marcas(self):
        colada = "\n".join([
            "Tom: Am", "Composição de Fulano Inventado", "Enviada por Beltrano", "Capotraste na 2ª casa", "[Intro] Am  G/B  C7M  F#m7(b5)", "", "E|--0--2--3-----|", "B|--1--3--0--1--|",
            "[Primeira Parte]", "", "Am          G", "O gato azul comprou um pão (2x)", "   C   E", "A lua caiu", "Refrão:", "[Refrão]", "| Am | G | % |", "Dm7  G7(9)  C9 (2x)",
            "Refrão: dança no quintal", "Bis", "(x3)", "Solo", "N.C."])
        self.assertEqual(limpar_letra(colada), ["O gato azul comprou um pão", "A lua caiu", "dança no quintal"])

    def test_verso_que_parece_marca_ou_acorde_fica(self):
        versos = ["A casa caiu", "E a ponte também", "Final de tarde no quintal", "Parte de mim quer bolo", "Tom de azul", "É", "Em casa", "Solo sagrado do pato"]
        self.assertEqual(limpar_letra("\n".join(versos)), versos)

    def test_legenda_inventada(self):
        for t in ("Legenda por Fulano", "Legendas pela comunidade Amara.org", "Transcrição e Legendas Beltrano", "Subtitles by Someone", "Obrigado por assistir!"):
            self.assertTrue(eh_legenda(t), t)
        for t in ("a legenda do meu filme", "legenda de um sonho torto", "obrigado por dançar", "assistir o sol nascer"):
            self.assertFalse(eh_legenda(t), t)


class Casamento(unittest.TestCase):
    def test_troca_a_palavra_errada_e_mantem_o_tempo(self):
        ouvidas = ouvir(PAGINA)
        erradas = [p._replace(texto={"comprou": "compõe", "tamanduá,": "tamanho", "gaveta": "caneta"}.get(p.texto, p.texto)) for p in ouvidas]
        saida, mensagens = casar(erradas, PAGINA)
        self.assertEqual(saida, ouvidas)
        self.assertIn("3 palavras trocadas", mensagens[0])

    def test_palavra_nao_ouvida_entra_entre_as_vizinhas(self):
        ouvidas = [p for k, p in enumerate(ouvir(PAGINA)) if k not in (3, 14, 15)]
        saida, _ = casar(ouvidas, PAGINA)
        self.assertEqual(texto(saida), " ".join(PAGINA))
        self.em_ordem(saida)

    def test_palavra_nao_ouvida_divide_o_tempo_da_que_foi_esticada(self):
        ouvidas = ouvir(PAGINA)
        ouvidas[2:4] = [ouvidas[2]._replace(fim=ouvidas[3].fim)]
        saida, _ = casar(ouvidas, PAGINA)
        self.assertEqual(texto(saida), " ".join(PAGINA))
        self.em_ordem(saida)

    def test_refrao_escrito_uma_vez_e_cantado_tres(self):
        cantado = [*VERSO_1, *REFRAO, *VERSO_2, *REFRAO, *REFRAO]
        saida, mensagens = casar(ouvir(cantado), PAGINA)
        self.assertEqual(texto(saida), " ".join(cantado))
        self.assertEqual(len(mensagens), 1)

    def test_refrao_repetido_tambem_e_corrigido(self):
        cantado = [*VERSO_1, *REFRAO, *VERSO_2, *REFRAO]
        ouvidas = ouvir(cantado)
        ouvidas[-3] = ouvidas[-3]._replace(texto="perdão")
        self.assertEqual(texto(casar(ouvidas, PAGINA)[0]), " ".join(cantado))

    def test_verso_que_a_pagina_nao_tem_fica_como_foi_ouvido(self):
        cantado = [*VERSO_1, "obrigado plateia do circo invisível", *REFRAO, *VERSO_2]
        saida, mensagens = casar(ouvir(cantado), PAGINA)
        self.assertEqual(texto(saida), " ".join(cantado))
        self.assertTrue(any(m.startswith("AVISO") for m in mensagens))

    def test_palavra_dividida_ou_grudada(self):
        ouvidas = ouvir(PAGINA)
        a, b = ouvidas[11], ouvidas[12]
        partida = [Palavra(a.ini, a.ini + 0.1, a.texto[:3]), Palavra(a.ini + 0.1, a.fim, a.texto[3:])]
        saida, _ = casar([*ouvidas[:11], *partida, *ouvidas[12:]], PAGINA)
        self.assertEqual(texto(saida), " ".join(PAGINA))
        grudada = Palavra(a.ini, b.fim, a.texto + b.texto)
        saida, _ = casar([*ouvidas[:11], grudada, *ouvidas[13:]], PAGINA)
        self.assertEqual(texto(saida), " ".join(PAGINA))
        self.em_ordem(saida)

    def test_primeiro_e_ultimo_verso_nao_ouvidos_entram_onde_ha_voz(self):
        todas = ouvir(PAGINA)
        n, m = len(VERSO_1[0].split()), len(VERSO_2[-1].split())
        voz = [(todas[0].ini, todas[-1].fim)]
        saida, _ = casar(todas[n:-m], PAGINA, voz)
        self.assertEqual(texto(saida), " ".join(PAGINA))
        self.assertGreaterEqual(saida[0].ini, voz[0][0])
        self.em_ordem(saida)

    def test_verso_nao_ouvido_sem_voz_fica_de_fora(self):
        todas = ouvir(PAGINA)
        n = len(VERSO_1[0].split())
        saida, mensagens = casar(todas[n:], PAGINA, [(todas[n].ini, todas[-1].fim)])
        self.assertEqual(texto(saida), " ".join(PAGINA[1:]))

    def test_sobra_da_pagina_nao_entra_na_musica(self):
        pagina = ["Aulas de violão grátis para você", "Mais cifras deste artista", *PAGINA, "Baixe o aplicativo agora mesmo"]
        ouvidas = ouvir(PAGINA)
        saida, _ = casar(ouvidas, pagina, [(ouvidas[0].ini, ouvidas[-1].fim)])
        self.assertEqual(texto(saida), " ".join(PAGINA))

    def test_letra_de_outra_musica_e_recusada(self):
        ouvidas = ouvir(PAGINA)
        saida, mensagens = casar(ouvidas, OUTRA)
        self.assertEqual(saida, ouvidas)
        self.assertTrue(mensagens[0].startswith("AVISO") and "outra música" in mensagens[0])

    def test_letra_vazia_ou_pouca_voz_fica_a_automatica(self):
        for ouvidas, versos in ((ouvir(PAGINA), []), (ouvir(["só três palavras"]), PAGINA), ([], PAGINA)):
            saida, mensagens = casar(ouvidas, versos)
            self.assertEqual(saida, ouvidas)
            self.assertTrue(mensagens[0].startswith("AVISO"))

    def em_ordem(self, palavras: list[Palavra]) -> None:
        for a, b in zip(palavras, palavras[1:]):
            self.assertLessEqual(a.ini, a.fim)
            self.assertLessEqual(a.fim, b.ini + 1e-6)


class Arquivos(unittest.TestCase):
    def setUp(self):
        guarda = tempfile.TemporaryDirectory()
        self.addCleanup(guarda.cleanup)
        self.pasta = pathlib.Path(guarda.name)
        with wave.open(str(self.pasta / "voz.wav"), "wb") as w:
            w.setparams((1, 2, 16000, 0, "NONE", ""))
            w.writeframes(b"\0\0" * 16000 * 10 + b"\0\x20\0\xe0" * 8000 * 20)

    def rodar(self, palavras: list[Palavra], letra: str | None) -> tuple[str, str]:
        ouvido = em_formato_whisper(palavras)
        ouvido["transcription"].append({"offsets": {"from": 90000, "to": 92000}, "text": " Legenda por Fulano",
                                        "tokens": [{"text": " Legenda", "offsets": {"from": 90000, "to": 92000}}]})
        (self.pasta / "ouvido.json").write_text(json.dumps(ouvido, ensure_ascii=False), encoding="utf-8")
        if letra is not None:
            (self.pasta / "letra.txt").write_text(letra, encoding="utf-8")
        programa = pathlib.Path(__file__).with_name("casar_letra.py")
        r = subprocess.run([sys.executable, "-X", "utf8", str(programa), *(str(self.pasta / n) for n in ("ouvido.json", "letra.txt", "voz.wav", "saida.json"))],
                           capture_output=True, encoding="utf-8")
        self.assertEqual(r.returncode, 0, r.stderr)
        feito = json.loads((self.pasta / "saida.json").read_text(encoding="utf-8"))
        return "".join(t["text"] for t in feito["transcription"]).strip(), r.stdout

    def test_sem_letra_colada_so_tira_a_legenda(self):
        self.assertEqual(self.rodar(ouvir(PAGINA), None)[0], " ".join(PAGINA))

    def test_com_letra_colada(self):
        saida, dito = self.rodar(ouvir(PAGINA)[6:], "﻿[Verso]\nAm G\n" + "\n".join(PAGINA))
        self.assertEqual(saida.split()[-1], "céu")
        self.assertIn("DETALHE Letra casada", dito)

    def test_acha_onde_ha_voz(self):
        self.assertEqual([tuple(round(x) for x in t) for t in achar_voz(str(self.pasta / "voz.wav"))], [(10, 30)])

    def test_palavra_comprida_nao_e_jogada_fora_depois(self):
        t = em_formato_whisper([Palavra(1, 20, "aaa")])["transcription"][0]["offsets"]
        self.assertLessEqual((t["to"] - t["from"]) / 1000, MAIS_LONGA)


if __name__ == "__main__":
    unittest.main()
