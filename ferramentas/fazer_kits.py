"""Monta os kits de bateria do Estúdio com os samples do Felipe.

Uso: python fazer_kits.py            (refaz a pasta kits/)

Só lê D:\\MATERIAIS MUSICAIS. Cada kit vira uma cópia reduzida em kits/<id>.js: até 8 sons por peça, em Ogg, com o volume
nivelado. O app aberto por dois cliques não pode ler a pasta original sozinho, por isso a cópia.
"""
import base64
import json
import pathlib
import re
import subprocess
import sys
import unicodedata
from concurrent.futures import ThreadPoolExecutor

import numpy as np

import fazer_notas as fn

ORIGEM = pathlib.Path(r"D:\MATERIAIS MUSICAIS")
DESTINO = pathlib.Path(__file__).resolve().parent.parent / "kits"
POR_PECA = 8
TAXA = 44100
# Ordem importa: "open hat" antes de "hat", "808" antes de "kick".
PECAS = [
    ("aberto", r"open|\boh\b", 1.6), ("chimbal", r"hat|chimbal|hihat|\bhh\b", 0.6), ("prato", r"crash|prato|cymbal|ride", 2.6),
    ("palma", r"clap|snap|palma", 1.0), ("caixa", r"snare|caixa|rim", 1.0), ("grave808", r"808|bass|\bsub", 2.6),
    ("bumbo", r"kick|bumbo|stomp", 1.0), ("perc", r"perc|shaker|tom\b|toms|bongo|conga|cowbell|bell", 1.2),
]
FORA = re.compile(r"loop|break|fill|roll|melod|vocal|vox|chant|stem|fx|ambien|riser|lifter|impact|virada|construction|acapella|\d+ ?bpm|slide|sonoplastia|efeito|intro", re.I)


def kits():
    """(nome, pasta) de cada kit."""
    for vol in (ORIGEM / "MONSTRO V1", ORIGEM / "MONSTRO V2" / "MONSTRO Vol. 2"):
        for p in sorted(vol.iterdir()):
            if p.is_dir() and "Drum Kit" in p.name:
                yield p.name.split(" - ")[0].title().replace("Dj ", "DJ ").replace("Jd ", "JD ") + (" 1" if "V1" in str(vol) else " 2"), p
    for p in sorted((ORIGEM / "Boom bap lofi").iterdir()):
        if p.is_dir():
            yield "Boom bap " + p.name.split(" ")[0], p
    yield "Andromeda", ORIGEM / "Andromedra"
    yield "Plugi raro", ORIGEM / "PLugi raro"
    for p in sorted((ORIGEM / "SAMPLES").iterdir()):
        if p.is_dir():
            yield p.name.split(" - ")[-1].replace("(WAV)", "").replace("Drum Kit", "").strip(), p


def peca_de(arq, raiz):
    """A pasta diz mais do que o nome do arquivo; os dois juntos não podem ter cara de loop."""
    rel = arq.relative_to(raiz)
    if FORA.search(str(rel)):
        return None
    if re.search(r"hat|chimbal", str(rel), re.I) and re.search(r"open|\boh\b", str(rel), re.I):
        return "aberto", 1.6
    for texto in (rel.stem, *reversed(rel.parts[:-1])):
        for peca, regra, dura in PECAS:
            if re.search(regra, texto, re.I):
                return peca, dura
    return None


def ler(arq, dura):
    r = subprocess.run(["ffmpeg", "-v", "error", "-t", str(dura + 0.6), "-i", str(arq), "-vn", "-ac", "1", "-ar", str(TAXA), "-f", "f32le", "-"], capture_output=True)
    x = np.frombuffer(r.stdout, "<f4").astype(np.float64)
    if r.returncode or len(x) < 400 or np.abs(x).max() < 0.01:
        return None
    x = x / np.abs(x).max()
    ini = max(0, int(np.argmax(np.abs(x) > 0.03)) - 40)           # sem silêncio antes: a batida cai na hora
    x = x[ini:ini + int(dura * TAXA)].copy()
    fim = len(x) - int(np.argmax(np.abs(x[::-1]) > 0.004))
    x = x[:max(fim, 400)]
    n = min(len(x) // 4, int(0.03 * TAXA))
    x[-n:] *= np.linspace(1, 0, n)
    return x * 0.89


def nota_do_grave(x):
    """Nota MIDI do 808, para ele poder tocar melodia. None quando não tem altura firme."""
    k = np.sinc(np.arange(-32, 33) / 2) * np.hamming(65)
    y = np.convolve(x, k / k.sum(), "same")[::2]
    fn.HZ_MIN, fn.HZ_MAX = 28, 260
    h = fn.seguir_altura(y)[8:80]
    h = h[~np.isnan(h)]
    if len(h) < 20:
        return None
    m = float(np.median(h))
    return round(m, 2) if np.mean(np.abs(h - m) < 0.7) > 0.6 else None


def texto(x):
    r = subprocess.run(["ffmpeg", "-v", "error", "-f", "f32le", "-ar", str(TAXA), "-ac", "1", "-i", "-", "-c:a", "libvorbis", "-q:a", "5", "-f", "ogg", "-"],
                       input=x.astype("<f4").tobytes(), capture_output=True)
    return base64.b64encode(r.stdout).decode() if r.returncode == 0 else None


def um_som(item):
    arq, peca, dura = item
    x = ler(arq, dura)
    if x is None:
        return None
    b = texto(x)
    return b and (peca, re.sub(r"^.* - ", "", arq.stem)[:40], b, x if peca == "grave808" else None)


def main():
    DESTINO.mkdir(exist_ok=True)
    lista = []
    so = sys.argv[1:]
    with ThreadPoolExecutor(3) as roda:
        for nome, pasta in kits():
            chao = unicodedata.normalize("NFD", nome.lower()).encode("ascii", "ignore").decode()
            id_ = re.sub(r"[^a-z0-9]+", "-", chao).strip("-")
            if so and id_ not in so:
                continue
            grupos = {}
            for arq in sorted(p for p in pasta.rglob("*") if p.suffix.lower() in (".wav", ".mp3") and "__MACOSX" not in str(p) and not p.name.startswith("._")):
                p = peca_de(arq, pasta)
                if p:
                    grupos.setdefault(p[0], []).append((arq, *p))
            escolhidos = []
            for g in grupos.values():                             # espalhados pela pasta, não só os primeiros
                passo = max(1, len(g) / POR_PECA)
                escolhidos += [g[int(k * passo)] for k in range(min(POR_PECA, len(g)))]
            kit = {"nome": nome, "pecas": {}}
            for s in roda.map(um_som, escolhidos):
                if s:
                    som = {"nome": s[1], "som": s[2]}
                    if s[3] is not None:
                        som["nota"] = nota_do_grave(s[3])
                    kit["pecas"].setdefault(s[0], []).append(som)
            if not all(p in kit["pecas"] for p in ("bumbo", "caixa", "chimbal")):
                print(f"pulei {nome}: faltou bumbo, caixa ou chimbal", flush=True)
                continue
            (DESTINO / f"{id_}.js").write_text(f'window.KITS=window.KITS||{{}};window.KITS["{id_}"]=' + json.dumps(kit, ensure_ascii=False) + ";", encoding="utf-8")
            lista.append({"id": id_, "nome": nome, "grave": any(s.get("nota") for s in kit["pecas"].get("grave808", []))})
            print(nome, {k: len(v) for k, v in kit["pecas"].items()}, flush=True)
    if not so:
        (DESTINO / "lista.js").write_text("window.LISTA_KITS=" + json.dumps(lista, ensure_ascii=False) + ";", encoding="utf-8")
        print(len(lista), "kits")


if __name__ == "__main__":
    main()
