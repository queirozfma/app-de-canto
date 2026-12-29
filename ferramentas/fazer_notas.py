"""Transforma a voz separada de uma música em arquivo de notas do UltraStar.

Uso: python fazer_notas.py voz.wav palavras.json saida.txt "Título" ["Artista"]
     python fazer_notas.py solo.wav --solo saida.txt "Título"      (instrumento solista, sem letra)

voz.wav        voz sem o instrumental (Demucs), 22050 Hz, 16 bits. Em estéreo é melhor: dá para tirar o coro dos lados
palavras.json  letra com tempo, do whisper-cli (-ojf -mc 0 -sns)

Trecho cantado, com notas firmes seguidas, vira nota (":"). Rap vira "R", com a nota de cada pedaço da fala;
o cabeçalho #RAPCOMNOTA avisa o app para pontuar com mais folga. Palavra sem nota nenhuma vira "F": só letra.
Não mostra a letra na tela, só contagens.
"""
import json
import sys
import wave

import numpy as np

TAXA = 22050
PASSO = 220            # cerca de 10 ms
HZ_MIN, HZ_MAX = 70, 900
BATIDA = 0.025         # segundos; BPM do arquivo = 15 / BATIDA
FIRME = 0.45           # semitons que a voz pode balançar dentro de uma nota
MIN_NOTA = 0.15        # segundos
CANTADO = 0.6          # parte da voz, em volta, que precisa ser nota firme para contar como canto


def ler_wav(caminho):
    with wave.open(caminho) as w:
        assert (w.getframerate(), w.getsampwidth()) == (TAXA, 2), "formato inesperado"
        x = np.frombuffer(w.readframes(w.getnframes()), "<i2").astype(np.float64).reshape(-1, w.getnchannels()) / 32768
    return x[:, 0] if x.shape[1] == 1 else so_o_centro(x[:, 0], x[:, 1])


def so_o_centro(e, d):
    """Fica com o que soa igual nos dois lados: a voz principal. Coro e dobras costumam ficar abertos para os lados."""
    N, H = 2048, 512
    jan = np.hanning(N + 1)[:-1]
    e, d = (np.pad(v, (N, N + H)) for v in (e, d))
    n = (len(e) - N) // H + 1
    y = np.zeros(len(e))
    for a in range(0, n, 256):
        i = np.arange(a, min(n, a + 256))[:, None] * H + np.arange(N)
        E, D = np.fft.rfft(e[i] * jan), np.fft.rfft(d[i] * jan)
        igual = 2 * np.real(E * np.conj(D)) / (np.abs(E) ** 2 + np.abs(D) ** 2 + 1e-9)
        q = np.fft.irfft((E + D) / 2 * np.clip((igual - 0.55) / 0.35, 0.02, 1), N) * jan
        for k, linha in zip(i[:, 0], q):
            y[k:k + N] += linha
    return y[N:-(N + H)] / 1.5


def notas_firmes(midi, ini, fim):
    """Dentro de uma palavra, acha pedaços em que a voz fica parada numa nota: [(ini, fim, altura)] em quadros."""
    achadas, i = [], ini
    minimo = int(MIN_NOTA * TAXA / PASSO)
    while i < fim:
        if np.isnan(midi[i]):
            i += 1
            continue
        j = i + 1
        while j < fim and not np.isnan(midi[j]) and abs(midi[j] - np.median(midi[i:j])) <= FIRME * 1.6:
            j += 1
        trecho = midi[i:j]
        if j - i >= minimo and np.percentile(np.abs(trecho - np.median(trecho)), 80) <= FIRME:
            achadas.append((i, j, float(np.median(trecho))))
            i = j
        else:
            i += 1
    return achadas


def limpar(midi):
    """Tira leituras soltas, mais curtas que 60 ms."""
    midi, i = midi.copy(), 0
    while i < len(midi):
        j = i + 1
        while j < len(midi) and np.isnan(midi[j]) == np.isnan(midi[i]) and (np.isnan(midi[i]) or abs(midi[j] - midi[j - 1]) < 2):
            j += 1
        if j - i < 6:
            midi[i:j] = np.nan
        i = j
    return midi


def achar_canto(midi):
    """Notas firmes nos trechos em que a voz canta de verdade: [[ini, fim, altura]] em segundos."""
    q = TAXA / PASSO
    midi = limpar(midi)
    notas = notas_firmes(midi, 0, len(midi))
    firme = np.zeros(len(midi))
    for i, j, _ in notas:
        firme[i:j] = 1
    volta = np.ones(int(8 * q))
    parte = np.convolve(firme, volta, "same") / np.maximum(np.convolve(~np.isnan(midi), volta, "same"), q)
    saida = []
    for i, j, altura in notas:
        if parte[(i + j) // 2] < CANTADO:
            continue
        if saida and i / q - saida[-1][1] < 0.12 and round(altura) == round(saida[-1][2]):
            saida[-1][1] = j / q
        else:
            saida.append([i / q, j / q, altura])
    return saida


def seguir_altura(x):
    """Altura quadro a quadro para fala rápida: janela curta, vários palpites por quadro e o caminho mais contínuo entre eles."""
    jan, tau_min, tau_max, tam = 900, int(TAXA / HZ_MAX), int(TAXA / HZ_MIN), 2048
    x = np.pad(x, (jan // 2, jan + tau_max))
    n = (len(x) - jan - tau_max) // PASSO
    K, SEM = 5, 0.38                       # palpites por quadro; custo de dizer "sem nota"
    alt, custo = np.zeros((n, K)), np.full((n, K), 9.0)
    for i in range(n):
        q = x[i * PASSO:i * PASSO + jan + tau_max]
        if np.sqrt(np.mean(q[:jan] ** 2)) < 0.006:
            continue
        corr = np.fft.irfft(np.conj(np.fft.rfft(q[:jan], tam)) * np.fft.rfft(q, tam), tam)[:tau_max + 1]
        soma = np.concatenate(([0], np.cumsum(q ** 2)))
        e = soma[jan:jan + tau_max + 1] - soma[:tau_max + 1]
        d = np.maximum(e[0] + e - 2 * corr, 0)
        cm = np.ones_like(d)
        cm[1:] = d[1:] * np.arange(1, tau_max + 1) / np.maximum(np.cumsum(d[1:]), 1e-12)
        t = np.nonzero((cm[tau_min:-1] < cm[tau_min - 1:-2]) & (cm[tau_min:-1] <= cm[tau_min + 1:]))[0] + tau_min
        t = t[np.argsort(cm[t] + 0.0004 * t)][:K - 1]   # empate: prefere o período menor
        a, b, c = cm[t - 1], cm[t], cm[t + 1]
        fino = t + (a - c) / np.maximum(2 * (a - 2 * b + c), 1e-9)
        alt[i, :len(t)] = 69 + 12 * np.log2(TAXA / fino / 440)
        custo[i, :len(t)] = b + 0.0004 * t
    custo[:, K - 1] = SEM
    total, volta = custo[0].copy(), np.zeros((n, K), int)
    for i in range(1, n):
        salto = np.minimum(0.12 * np.abs(alt[i][:, None] - alt[i - 1][None, :]), 0.9)
        salto[K - 1, :] = salto[:, K - 1] = 0.12
        salto[K - 1, K - 1] = 0
        passo = salto + total[None, :]
        volta[i] = passo.argmin(1)
        total = passo.min(1) + custo[i]
    midi, k = np.full(n, np.nan), int(total.argmin())
    for i in range(n - 1, -1, -1):
        if k != K - 1:
            midi[i] = alt[i, k]
        k = volta[i, k]
    return midi


def achar_rap(midi, palavras, canto):
    """Corta a fala em pedaços com altura parecida: muda de nota na palavra nova ou quando a voz anda mais de 1 semitom."""
    q = TAXA / PASSO
    midi = limpar(midi)
    for a, b, _ in canto:                      # onde já há nota cantada, fica a nota cantada
        midi[int((a - 0.03) * q):int((b + 0.03) * q) + 1] = np.nan
    cortes = {int(p[0] * q) for p in palavras}
    saida, i = [], 0
    while i < len(midi):
        if np.isnan(midi[i]):
            i += 1
            continue
        j = i + 1
        while j < len(midi) and not np.isnan(midi[j]):
            if j - i >= 7 and (j in cortes or abs(np.median(midi[j:j + 4]) - np.median(midi[i:j])) > 1.0):
                break
            j += 1
        if j - i >= 7:                         # 70 ms
            saida.append([i / q, j / q, float(np.median(midi[i:j]))])
        i = j
    return saida


def corrigir_oitavas(notas):
    """Nota perdida uma oitava acima ou abaixo das vizinhas volta para perto delas."""
    antes = [n[2] for n in notas]
    for n in notas:
        perto = sorted((h, m[1] - m[0]) for h, m in zip(antes, notas) if abs(m[0] - n[0]) < 4 and m is not n)
        if len(perto) < 4:
            continue
        peso = np.cumsum([p for _, p in perto])
        meio = perto[int(np.searchsorted(peso, peso[-1] / 2))][0]
        if abs(n[2] - meio) > 9 and n[1] - n[0] < 0.6:
            n[2] += 12 * round((meio - n[2]) / 12)


MAIOR = np.array([6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88])
MENOR = np.array([6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17])


def achar_escala(notas, afina):
    """As 7 notas do tom da música, pela duração de cada nota (perfis de Krumhansl)."""
    croma = np.zeros(12)
    for n in notas:
        croma[round(n[2] - afina) % 12] += n[1] - n[0]
    opcoes = [(np.corrcoef(croma, np.roll(p, k))[0, 1], k, g)
              for p, g in ((MAIOR, (0, 2, 4, 5, 7, 9, 11)), (MENOR, (0, 2, 3, 5, 7, 8, 10))) for k in range(12)]
    certeza, tom, graus = max(opcoes)
    return {(g + tom) % 12 for g in graus} if certeza > 0.6 else set(range(12))


def arredondar(altura, afina, escala, folga):
    """Nota inteira mais próxima. Na dúvida entre duas, ganha a que está no tom."""
    h = altura - afina
    certa = round(h)
    if certa % 12 in escala:
        return certa
    outras = [m for m in (certa - 1, certa + 1) if m % 12 in escala and abs(m - h) <= folga]
    return min(outras, key=lambda m: abs(m - h)) if outras else certa


def seguir_solo(x):
    """Melodia mais forte quando há outros instrumentos junto: soma os harmônicos de cada nota possível e segue o caminho mais contínuo."""
    N, POR = 4096, 4                           # quartos de semitom
    grade = np.arange(55 * POR, 98 * POR + 1) / POR
    hz = 440 * 2 ** ((grade - 69) / 12)
    jan = np.hanning(N)
    x = np.pad(x, (N // 2, N))
    n = (len(x) - N) // PASSO
    forca = np.zeros((n, len(grade)))
    pesos = [1, 0.55, 0.4, 0.25, 0.15]
    for a in range(0, n, 512):
        i = np.arange(a, min(n, a + 512))[:, None] * PASSO + np.arange(N)
        E = np.abs(np.fft.rfft(x[i] * jan))
        E = np.sqrt(E)                         # os sons fracos contam um pouco mais
        for w, h in zip(pesos, range(1, 6)):
            pos = np.minimum(hz * h * N / TAXA, N // 2 - 1)
            k = pos.astype(int)
            forca[a:a + len(i)] += w * (E[:, k] * (1 - (pos - k)) + E[:, k + 1] * (pos - k))
    # Conta só o que se destaca do resto naquele instante.
    forca -= np.median(forca, axis=1, keepdims=True)
    forca /= np.percentile(forca.max(1), 90) + 1e-9
    SEM = 0.45                                 # abaixo disso, melhor dizer que não há solo
    dist = np.abs(grade[:, None] - grade[None, :])
    salto = np.where(dist < 0.6, dist * 0.05, np.minimum(0.25 + 0.03 * dist, 0.7))
    total, volta = np.append(forca[0], SEM), np.zeros((n, len(grade) + 1), np.int32)
    M = len(grade)
    for i in range(1, n):
        passo = total[None, :M] - salto
        k = passo.argmax(1)
        melhor = passo[np.arange(M), k]
        vindo = total[M] - 0.25
        volta[i, :M] = np.where(vindo > melhor, M, k)
        kk = int(total[:M].argmax())
        volta[i, M] = kk if total[kk] - 0.25 > total[M] else M
        total = np.append(np.maximum(melhor, vindo) + forca[i], max(total[M], total[kk] - 0.25) + SEM)
    midi, k = np.full(n, np.nan), int(total.argmax())
    for i in range(n - 1, -1, -1):
        if k != M:
            midi[i] = grade[k]
        k = volta[i, k]
    return midi


def achar_ataques(x):
    """Momentos em que o volume cai de repente e volta: é onde a voz ataca de novo, mesmo na mesma nota."""
    jan = int(0.016 * TAXA)
    soma = np.concatenate(([0], np.cumsum(np.pad(x, (jan // 2, jan)) ** 2)))
    i = np.arange(len(x) // PASSO) * PASSO
    v = np.sqrt(np.maximum(soma[i + jan] - soma[i], 0) / jan)
    ataques = []
    for k in range(10, len(v) - 10):
        antes, depois = v[k - 9:k - 1].max(), v[k + 2:k + 10].max()
        if v[k] == v[k - 4:k + 5].min() and min(antes, depois) > 0.01 and v[k] < 0.4 * min(antes, depois):
            ataques.append(k * PASSO / TAXA + 0.01)
    return ataques


def cortar_nos_ataques(notas, ataques):
    saida = []
    for a, b, *resto in notas:
        for c in ataques:
            if c - a >= 0.08 and b - c >= 0.08:
                saida.append([a, c, *resto])
                a = c
        saida.append([a, b, *resto])
    return saida


def juntar(notas, comecos):
    """Une pedaços seguidos da mesma nota, menos quando ali começa outra palavra ou a voz ataca de novo."""
    saida = []
    for n in notas:
        a = saida[-1] if saida else None
        if a and n[0] - a[1] < 0.06 and n[2] == a[2] and not any(abs(c - n[0]) < 0.05 for c in comecos):
            a[1] = n[1]
        else:
            saida.append(list(n))
    return saida

def ler_palavras(caminho):
    with open(caminho, encoding="utf-8", errors="replace") as f:
        return juntar_palavras(json.load(f))


def juntar_palavras(dados):
    """Junta os pedaços do whisper em palavras com começo e fim."""
    palavras = []
    for trecho in dados["transcription"]:
        dura = (trecho["offsets"]["to"] - trecho["offsets"]["from"]) / 1000
        if dura > 8 and len(trecho["text"].split()) / dura < 0.4:
            continue  # poucas palavras em muito tempo: o whisper costuma inventar isso quando não entende
        nova = True
        for p in trecho["tokens"]:
            texto = p["text"]
            if texto.startswith("[_") or not texto.strip():
                continue
            a, b = p["offsets"]["from"] / 1000, p["offsets"]["to"] / 1000
            if nova or texto.startswith(" "):
                palavras.append([a, max(a, b), texto.strip()])
            else:
                palavras[-1][1] = max(palavras[-1][1], b)
                palavras[-1][2] += texto.strip()
            nova = False
    return [p for p in palavras if any(c.isalnum() for c in p[2])]


def montar(palavras, notas):
    """Cada nota fica com a palavra em que mais cabe; palavra sem nota vira fala."""
    donos = {}
    for n in notas:
        juntos = [(min(n[1], b) - max(n[0], a), -k) for k, (a, b, _) in enumerate(palavras)]
        cabe, k = max(juntos) if juntos else (-9, 0)
        k = -k
        donos.setdefault(k if cabe > -0.3 else None, []).append(n)
    itens = [(*n, "~") for n in donos.pop(None, [])]
    for k, (a, b, texto) in enumerate(palavras):
        if k in donos:
            for q, n in enumerate(donos[k]):
                itens.append((*n, texto + " " if q == 0 else "~"))
        else:
            itens.append((a, max(b, a + 0.05), None, "F", texto + " "))
    return sorted(itens, key=lambda i: i[:2])


def escrever(itens, saida, titulo, artista):
    linhas = [f"#TITLE:{titulo}", f"#ARTIST:{artista}", f"#BPM:{15 / BATIDA:g}", "#GAP:0", "#RAPCOMNOTA:1"]
    livre, inicio_frase, letras, fim_anterior = 0, 0.0, 0, None
    for n, (a, b, altura, tipo, texto) in enumerate(itens):
        ini = max(livre, round(a / BATIDA))
        limite = round(itens[n + 1][0] / BATIDA) if n + 1 < len(itens) else 10 ** 9
        dur = max(1, min(round(b / BATIDA), limite) - ini)
        if fim_anterior is None:
            inicio_frase = a
        elif a - fim_anterior > 0.7 or (texto != "~" and (a - inicio_frase > 6 or letras > 42)):
            linhas.append(f"- {ini}")
            inicio_frase, letras = a, 0
        letras += len(texto)
        tom = 0 if altura is None else altura - 60
        linhas.append(f"{tipo} {ini} {dur} {tom} {texto}")
        livre, fim_anterior = ini + dur, b
    with open(saida, "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(linhas + ["E", ""]))


def tirar_melodia(x, palavras, solo=False):
    """Notas prontas: [inicio, fim, nota MIDI inteira, tipo], com ":" para canto e "R" para rap."""
    if solo:
        notas = [[*n, ":"] for n in achar_rap(seguir_solo(x), [], [])]
    else:
        altura = seguir_altura(x)
        canto = achar_canto(altura)
        notas = sorted([[*n, ":"] for n in canto] + [[*n, "R"] for n in achar_rap(altura, palavras, canto)])
    if not notas:
        return [], 0.0
    corrigir_oitavas(notas)
    firmes = [n for n in notas if n[3] == ":"] or notas
    pesos = np.array([n[1] - n[0] for n in firmes])
    afina = float(np.angle(np.sum(np.exp(2j * np.pi * np.array([n[2] for n in firmes])) * pesos)) / (2 * np.pi))
    escala = achar_escala(firmes if pesos.sum() > 15 else notas, afina)
    for n in notas:
        n[2] = arredondar(n[2], afina, escala, 0.6)
    ataques = achar_ataques(x)
    return juntar(cortar_nos_ataques(notas, ataques), [p[0] for p in palavras] + ataques), afina


def main():
    voz, letra, saida, titulo, artista = (sys.argv[1:] + [""])[:5]
    solo = letra == "--solo"
    palavras = [] if solo else ler_palavras(letra)
    notas, afina = tirar_melodia(ler_wav(voz), palavras, solo)
    itens = montar(palavras, notas)
    if any(i[3] != 'F' for i in itens):
        escrever(itens, saida, titulo, artista)
    else:                                                     # instrumental: sem notas, o app mostra só a escala
        open(saida, 'w').close()
    conta = lambda tipo: (sum(n[3] == tipo for n in notas), sum(n[1] - n[0] for n in notas if n[3] == tipo))
    print(f"palavras: {len(palavras)}, sem nota: {sum(i[3] == 'F' for i in itens)}; afinação: {afina:+.2f}")
    print("canto: %d notas, %.0f s; rap: %d notas, %.0f s" % (*conta(":"), *conta("R")))


if __name__ == "__main__":
    main()
