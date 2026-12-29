"""Prepara uma música para a tela de estudo: pulso, compasso, baixo, acordes, batida, forma e melodia em figuras.

Uso: python fazer_estudo.py pasta-com-as-4-faixas id "Nome" musicas/<id>.js estudos

Sem notas prontas, passe "-" no lugar de musicas/<id>.js: a melodia sai da faixa dos instrumentos.
As 4 faixas (drums, bass, other, vocals) saem do Demucs. Tudo aqui é estimativa: o pulso costuma acertar, os acordes
erram mais. O resultado é estudos/<id>.js, com as faixas em Ogg para ouvir cada parte separada.
"""
import base64
import json
import os
import pathlib
import re
import subprocess
import sys
import wave

import numpy as np

import fazer_notas as fn

SR, H = 22050, 220
Q = SR / H
FAIXAS = ("drums", "bass", "other", "vocals")
TIPOS = (("", (0, 4, 7)), ("m", (0, 3, 7)))


def ler(p):
    with wave.open(str(p)) as w:
        x = np.frombuffer(w.readframes(w.getnframes()), "<i2").astype(float).reshape(-1, w.getnchannels()).mean(1) / 32768
        if w.getframerate() == 44100:
            k = np.sinc(np.arange(-32, 33) / 2) * np.hamming(65)
            x = np.convolve(x, k / k.sum(), "same")[::2]
    return x


def espectro(x, N):
    x = np.pad(x, (N // 2, N))
    n, j = (len(x) - N) // H, np.hanning(N)
    return np.concatenate([np.abs(np.fft.rfft(x[np.arange(a, min(n, a + 500))[:, None] * H + np.arange(N)] * j)) for a in range(0, n, 500)])


def ataques(L):
    a = np.maximum(np.diff(L, axis=0, prepend=L[:1]), 0).sum(1)
    a = np.maximum(a - np.convolve(a, np.ones(41) / 41, "same"), 0)
    return a / (a.std() + 1e-9)


def pulso(x):
    """BPM pela repetição dos ataques; batidas pelo caminho que cai nos ataques com passo regular."""
    at = ataques(np.log1p(50 * espectro(x, 1024)))
    ac = np.array([0] + [np.dot(at[:-k], at[k:]) / (len(at) - k) for k in range(1, int(Q * 4))])
    opc = []
    for b in np.arange(60, 185, .25):
        v = sum(np.interp(Q * 60 / b * m, np.arange(len(ac)), ac) * w for m, w in ((1, 1), (2, .8), (4, .6)))
        opc.append((v * np.exp(-.5 * (np.log2(b / 105) / .55) ** 2), b))
    bpm = float(max(opc)[1])
    P, at2 = Q * 60 / bpm, np.convolve(at, np.hanning(7) / 3, "same")
    nota, volta = at2.copy(), np.full(len(at), -1)
    for i in range(int(P * .6), len(at)):
        a = np.arange(max(0, int(i - P * 1.5)), int(i - P * .6))
        if len(a):
            v = nota[a] - 100 * np.log((i - a) / P) ** 2
            k = v.argmax()
            nota[i], volta[i] = at2[i] + v[k], a[k]
    i, bat = len(at) - int(P) + int(nota[-int(P):].argmax()), []
    while i >= 0:
        bat.append(i)
        i = volta[i]
    return bpm, np.array(bat[::-1]) / Q


def croma(x):
    S = espectro(x, 4096)
    fr = np.arange(S.shape[1]) * SR / 4096
    ok = (fr > 60) & (fr < 1600)
    m = np.round(69 + 12 * np.log2(np.maximum(fr, 1) / 440)).astype(int) % 12
    return np.stack([np.sqrt(S[:, ok & (m == k)]).sum(1) for k in range(12)], 1)


def acordes(C, baixo):
    """Um acorde por tempo: o caminho que troca pouco (Viterbi) e ouve a nota do baixo. Devolve índice = 2*nota + menor."""
    moldes = []
    for t in range(12):
        for _, iv in TIPOS:
            v = np.zeros(12)
            v[[(t + i) % 12 for i in iv]] = 1
            moldes.append((v - .25) / np.linalg.norm(v - .25))
    C = C - C.mean(1, keepdims=True)
    S = C / (np.linalg.norm(C, axis=1, keepdims=True) + 1e-9) @ np.array(moldes).T
    for i, b in enumerate(baixo):
        if b is not None:
            S[i, [2 * (b % 12), 2 * (b % 12) + 1]] += .15
    T, V = S[0].copy(), []
    for s in S[1:]:
        tr = T[:, None] - .35 * (1 - np.eye(24))
        V.append(tr.argmax(0))
        T = tr.max(0) + s
    k = int(T.argmax())
    c = [k]
    for v in V[::-1]:
        k = int(v[k])
        c.append(k)
    return c[::-1]


def quantizar(notas, bat, div=4):
    """Começo e fim de cada nota na semicolcheia mais próxima; na dúvida, prefere as posições mais fortes."""
    g, passo = np.arange(len(bat)), bat[1] - bat[0]
    pos = lambda t: (t - bat[0]) / passo if t < bat[0] else len(bat) - 1 + (t - bat[-1]) / passo if t > bat[-1] else float(np.interp(t, bat, g))
    s = []
    for a, b, m in notas:
        i = pos(a) * div
        k = min(range(int(np.floor(i)) - 1, int(np.floor(i)) + 3), key=lambda z: abs(z - i) + (.12 if z % 2 else 0))
        s.append([k, max(k + 1, round(pos(b) * div + .15)), m])
    s.sort()
    for a, b in zip(s, s[1:]):
        if b[0] - a[1] in (-1, 1) or a[1] > b[0]:
            a[1] = b[0]
    return [n for n in s if n[1] > n[0]]


def batida(x, bat):
    """Que peça bate em cada semicolcheia: grave = bumbo, médio = caixa, agudo = chimbal."""
    S = espectro(x, 1024)
    fr = np.arange(S.shape[1]) * SR / 1024
    passos = np.interp(np.arange(4 * len(bat) - 3) / 4, np.arange(len(bat)), bat)
    r = {}
    for nome, a, b in (("bumbo", 30, 130), ("caixa", 250, 3000), ("chimbal", 6500, 11000)):
        F = np.maximum(np.diff(S[:, (fr >= a) & (fr < b)].sum(1), prepend=0), 0)
        f = np.array([F[max(0, int(t * Q) - 4):int(t * Q) + 6].sum() for t in passos])
        r[nome] = f / (np.percentile(f, 97) + 1e-9)
    golpes = {"bumbo": r["bumbo"] > .33, "chimbal": r["chimbal"] > .08}
    golpes["caixa"] = (r["caixa"] > .5) & (~golpes["bumbo"] | (r["caixa"] > 1.3 * r["bumbo"]))   # o estalo do bumbo também tem médio
    return {k: [int(i) for i in np.flatnonzero(v)] for k, v in golpes.items()}


def forma(cr, energia, lim, fase):
    """Blocos de 4 compassos com som parecido ganham a mesma letra."""
    X = []
    ini = list(range(fase, len(lim) - 7, 16))
    for i in ini:
        a, b = lim[i][0], lim[min(i + 15, len(lim) - 1)][1]
        c = cr[int(a * Q):int(b * Q)].mean(0)
        e = np.array([np.sqrt(np.mean(v[int(a * SR):int(b * SR)] ** 2)) for v in energia.values()])
        X.append((c / (np.linalg.norm(c) + 1e-9), e))
    topo = np.max([e for _, e in X], 0) + 1e-9
    grupos, letras = [], []
    for c, e in X:
        v = np.append(c, .6 * e / topo)
        dist = [np.linalg.norm(v - g) for g in grupos]
        if dist and min(dist) < .3:
            k = int(np.argmin(dist))
        elif len(grupos) < 8:
            grupos.append(v)
            k = len(grupos) - 1
        else:
            k = int(np.argmin(dist))
        letras.append(k)
    partes = []
    for i, k in zip(ini, letras):
        if not partes or partes[-1]["letra"] != "ABCDEFGH"[k]:
            partes.append({"compasso": (i - fase) // 4, "letra": "ABCDEFGH"[k]})
    return partes


def melodia_pronta(js):
    """Notas que o app já usa em musicas/<id>.js, em segundos."""
    achou = re.search(r'"?notas"?:\s*("(?:[^"\\]|\\.)*")', pathlib.Path(js).read_text(encoding="utf-8"))
    if not achou:
        return None
    t = json.loads(achou[1])
    cab = dict(re.findall(r"^#([^:\n]+):(.*)$", t, re.M))
    seg, gap = 15 / float(cab["BPM"].replace(",", ".")), float(cab.get("GAP", 0) or 0) / 1000
    return [(gap + int(a) * seg, gap + (int(a) + int(d)) * seg, 60 + int(m)) for a, d, m in re.findall(r"^[:*R]\s*(-?\d+)\s+(\d+)\s+(-?\d+)", t, re.M)]


def estudar(pasta, js=None):
    fx = {k: ler(pathlib.Path(pasta) / f"{k}.wav") for k in FAIXAS}
    bpm, bat = pulso(fx["drums"] + .5 * fx["bass"] + .5 * fx["other"])
    lim = list(zip(bat, np.append(bat[1:], 2 * bat[-1] - bat[-2])))
    antes = fn.HZ_MIN, fn.HZ_MAX
    fn.HZ_MIN, fn.HZ_MAX = 38, 260
    hb = fn.seguir_altura(fx["bass"] * .5 / (np.abs(fx["bass"]).max() + 1e-9))
    fn.HZ_MIN, fn.HZ_MAX = antes
    bx = []
    for a, b in lim:
        v = hb[int(a * Q):int(b * Q)]
        v = v[~np.isnan(v)]
        bx.append(int(round(np.median(v))) if len(v) > 8 else None)
    cr = croma(fx["other"] + fx["bass"])
    ac = acordes(np.stack([cr[int(a * Q):max(int(a * Q) + 1, int(b * Q))].mean(0) for a, b in lim]), bx)
    muda = np.array([0] + [ac[i] != ac[i - 1] for i in range(1, len(ac))])
    fase = max(range(4), key=lambda k: muda[k::4].sum())
    notas, de = (melodia_pronta(js) if js and pathlib.Path(js).is_file() else None), "voz"
    if not notas:
        de, notas = "instrumento", [(a, b, m) for a, b, m, *_ in fn.tirar_melodia(fx["other"], [], True)[0]]
    return fx, dict(bpm=round(bpm, 2), fase=int(fase), batidas=[round(float(b), 3) for b in bat], acordes=ac, baixo=bx, de=de,
                    melodia=quantizar(notas, bat), batida=batida(fx["drums"], bat), partes=forma(cr, fx, lim, fase))


def gravar(arquivo, texto):
    """Grava com outro nome e troca no fim: se o preparo parar no meio, o arquivo antigo continua inteiro."""
    novo = arquivo.with_name(arquivo.name + ".novo")
    novo.write_text(texto, encoding="utf-8")
    os.replace(novo, arquivo)


def main():
    pasta, id_, nome, js, destino = sys.argv[1:6]
    _, d = estudar(pasta, js)
    d["nome"] = nome
    d["sons"] = {}
    for k in FAIXAS:
        r = subprocess.run(["ffmpeg", "-v", "error", "-i", str(pathlib.Path(pasta) / f"{k}.wav"), "-ac", "1", "-c:a", "libvorbis", "-q:a", "2", "-f", "ogg", "-"], capture_output=True, check=True)
        d["sons"][k] = base64.b64encode(r.stdout).decode()
    destino = pathlib.Path(destino)
    destino.mkdir(exist_ok=True)
    gravar(destino / f"{id_}.js", f'(window.ESTUDOS=window.ESTUDOS||{{}})["{id_}"]=' + json.dumps(d, ensure_ascii=False) + ";")
    ids = {p.stem for p in destino.glob("*.js") if p.stem != "lista"}
    lista = [{"id": i, "nome": re.search(r'"nome": ("(?:[^"\\]|\\.)*")', (destino / f"{i}.js").read_text(encoding="utf-8"))[1]} for i in sorted(ids)]
    for i in lista:
        i["nome"] = json.loads(i["nome"])
    gravar(destino / "lista.js", "window.LISTA_ESTUDOS=" + json.dumps(lista, ensure_ascii=False) + ";")
    nomes = "C C# D D# E F F# G G# A A# B".split()
    cif = [nomes[a // 2] + TIPOS[a % 2][0] for a in d["acordes"]]
    print(f"{nome}: {d['bpm']} BPM, {len(d['batidas'])} tempos, {len(d['melodia'])} notas ({d['de']}), partes {' '.join(p['letra'] + str(p['compasso'] + 1) for p in d['partes'])}")
    print("  passo varia", round(1000 * float(np.diff(d["batidas"]).std())), "ms; batida", {k: len(v) for k, v in d["batida"].items()})
    print("  " + " | ".join(" ".join(dict.fromkeys(cif[i:i + 4])) for i in range(d["fase"], min(len(cif), d["fase"] + 96), 4)))


if __name__ == "__main__":
    main()
