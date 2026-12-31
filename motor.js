// Contas do app de canto: descobrir a nota, comparar com a certa, guardar a melodia.
// Não mexe em tela, microfone nem som, para poder ser testado sozinho (testes.html).
(function (raiz) {
  'use strict';

  const NOMES = ['Dó', 'Dó#', 'Ré', 'Ré#', 'Mi', 'Fá', 'Fá#', 'Sol', 'Sol#', 'Lá', 'Lá#', 'Si'];
  const resto12 = (n) => ((n % 12) + 12) % 12;
  const nomeNota = (midi) => NOMES[resto12(Math.round(midi))];
  const hzParaMidi = (hz) => 69 + 12 * Math.log2(hz / 440);
  const midiParaHz = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

  // Quem faz a melodia. min e max: alcance em Hz. escrita: semitons entre o som e a nota que a pessoa lê.
  const TOCADORES = {
    voz: { nome: 'voz', min: 65, max: 1100, escrita: 0 },
    flauta: { nome: 'flauta', min: 230, max: 2600, escrita: 0 },
    pife: { nome: 'pife', min: 350, max: 4200, escrita: 0 },
    sib: { nome: 'clarinete, trompete ou sax tenor (Si♭)', min: 100, max: 2100, escrita: 2 },
    mib: { nome: 'sax alto ou barítono (Mi♭)', min: 65, max: 1500, escrita: 9 },
    outro: { nome: 'outro instrumento em Dó', min: 75, max: 3000, escrita: 0 },
  };
  const VOLUME_MIN = 0.003; // abaixo disso conta como silêncio
  const LIMIAR = 0.15; // quanto menor, mais exigente para aceitar um som como nota

  function volume(amostras) {
    let media = 0;
    for (let i = 0; i < amostras.length; i++) media += amostras[i];
    media /= amostras.length;
    let soma = 0;
    for (let i = 0; i < amostras.length; i++) soma += (amostras[i] - media) ** 2;
    return Math.sqrt(soma / amostras.length);
  }

  // Método YIN: procura o tempo que o som leva para se repetir. Devolve a nota MIDI (com fração) ou null.
  function detectarNota(amostras, taxa, faixa = TOCADORES.voz) {
    if (volume(amostras) < VOLUME_MIN) return null;
    const maxTau = Math.min(Math.ceil(taxa / faixa.min), Math.floor(amostras.length / 2));
    const minTau = Math.max(2, Math.floor(taxa / faixa.max));
    const janela = amostras.length - maxTau;
    const dif = new Float32Array(maxTau + 1);
    let acumulado = 0;
    dif[0] = 1;
    for (let tau = 1; tau <= maxTau; tau++) {
      let soma = 0;
      for (let i = 0; i < janela; i++) {
        const d = amostras[i] - amostras[i + tau];
        soma += d * d;
      }
      acumulado += soma;
      dif[tau] = acumulado > 0 ? (soma * tau) / acumulado : 1;
    }
    for (let tau = Math.max(2, minTau); tau < maxTau; tau++) {
      if (dif[tau] >= LIMIAR || dif[tau - 1] < dif[tau]) continue; // subindo: o vale ficou antes da faixa
      while (tau + 1 < maxTau && dif[tau + 1] < dif[tau]) tau++;
      const a = dif[tau - 1], b = dif[tau], c = dif[tau + 1];
      const curva = a - 2 * b + c;
      let volta = tau + (curva > 0 ? (a - c) / (2 * curva) : 0);
      if (volta < 60) { // nota aguda: medir várias voltas juntas dá mais precisão
        for (let k = 2; (k + 0.5) * volta < maxTau - 1; k *= 2) {
          let q = Math.round(k * volta);
          while (dif[q + 1] < dif[q] && q + 2 < maxTau && q < k * volta + 2) q++;
          while (dif[q - 1] < dif[q] && q > k * volta - 2) q--;
          const e = dif[q - 1], f = dif[q], g = dif[q + 1], cv = e - 2 * f + g;
          if (cv > 0 && f < 2 * LIMIAR) volta = (q + (e - g) / (2 * cv)) / k;
        }
      }
      return hzParaMidi(taxa / volta);
    }
    return null;
  }

  // Compara ignorando a oitava. "desvio" vai de -6 a 6 semitons: positivo = voz acima da nota certa.
  // "folga" é quanto a voz pode errar e ainda valer: meio semitom no canto, 1 no rap, em que a voz desliza.
  function comparar(voz, certa, folga = 0.5) {
    const total = voz - certa;
    const oitavas = Math.round(total / 12);
    const desvio = total - 12 * oitavas;
    const longe = Math.abs(desvio);
    const estado = longe <= folga ? 'certo' : longe <= folga + 1 ? 'perto' : 'longe';
    return { desvio, oitavas, estado };
  }

  function mediana(lista) {
    const o = [...lista].sort((a, b) => a - b);
    const m = o.length >> 1;
    return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
  }

  // Compara a hora dos cliques com a hora das palmas. Devolve o atraso em segundos, ou null se não deu para confiar.
  function calcularAtraso(cliques, palmas, ate = 0.5) {
    const atrasos = [];
    for (const c of cliques) {
      const p = palmas.find((x) => x - c > -0.1 && x - c < ate);
      if (p !== undefined) atrasos.push(p - c);
    }
    if (atrasos.length < 5) return null;
    const meio = mediana(atrasos);
    if (mediana(atrasos.map((a) => Math.abs(a - meio))) > 0.05) return null;
    return Math.max(0, meio);
  }

  // Melodia francesa do século XVIII ("Ah ! vous dirai-je, maman"), em domínio público.
  // A letra é só o nome das notas. Cada item: nota MIDI e duração em tempos.
  const A = [[60, 1], [60, 1], [67, 1], [67, 1], [69, 1], [69, 1], [67, 2]];
  const B = [[65, 1], [65, 1], [64, 1], [64, 1], [62, 1], [62, 1], [60, 2]];
  const C = [[67, 1], [67, 1], [65, 1], [65, 1], [64, 1], [64, 1], [62, 2]];

  function montarMelodia(frases, segPorTempo, temposDeEntrada) {
    let t = temposDeEntrada * segPorTempo;
    const prontas = frases.map((frase) => {
      const inicio = t;
      const notas = frase.map(([midi, tempos]) => {
        const nota = { midi, inicio: t, fim: t + tempos * segPorTempo, silaba: nomeNota(midi) + ' ' };
        t = nota.fim;
        return nota;
      });
      return { inicio, fim: t, notas };
    });
    return { frases: prontas, notas: prontas.flatMap((f) => f.notas), segPorTempo, temposDeEntrada, fim: t };
  }

  const melodiaTeste = montarMelodia([A, B, C, C, A, B], 0.8, 4);
  const notaEm = (melodia, t) => { // na dúvida entre nota e fala no mesmo instante, vale a nota
    const aqui = melodia.notas.filter((n) => t >= n.inicio && t < n.fim);
    return aqui.find((n) => !n.semTom) || aqui[0] || null;
  };

  // Lê um arquivo de notas do UltraStar. Batida em segundos = 15 / BPM do arquivo; nota 0 = Dó central (MIDI 60).
  function lerUltraStar(texto) {
    const cab = {}, frases = [];
    let atual = [], deslocamento = 0, parte = 1, dueto = false;
    const fechar = () => { if (atual.length) frases.push(atual); atual = []; };
    for (const linha of texto.split(/\r\n|\n|\r/)) {
      const c = linha.match(/^#([^:]+):(.*)$/);
      if (c) { cab[c[1].trim().toUpperCase()] = c[2].trim(); continue; }
      const p = linha.match(/^P\s*(\d)/);
      if (p) { fechar(); parte = Number(p[1]); deslocamento = 0; if (parte > 1) dueto = true; continue; }
      if (/^E\s*$/.test(linha)) break;
      if (/^B\s/.test(linha)) throw new Error('esta música muda de velocidade no meio, e o app ainda não lê isso.');
      if (parte === 2) continue; // dueto: fica só a primeira voz
      const n = linha.match(/^([:*FRG])\s*(-?\d+)\s+(\d+)\s+(-?\d+)(?: (.*))?$/);
      if (n) {
        if (Number(n[3]) > 0) atual.push({ tipo: n[1], batida: Number(n[2]) + deslocamento, dur: Number(n[3]), tom: Number(n[4]), silaba: (n[5] || '').replace(/~/g, '') });
        continue;
      }
      const q = linha.match(/^-\s*(-?\d+)(?:\s+(-?\d+))?/);
      if (q) { fechar(); if (/^yes$/i.test(cab.RELATIVE || '')) deslocamento += Number(q[2] ?? q[1]); }
    }
    fechar();
    const bpm = parseFloat((cab.BPM || '').replace(',', '.'));
    if (!(bpm > 0) || !frases.length) throw new Error('este .txt não parece um arquivo de notas do UltraStar.');
    const seg = 15 / bpm, gap = (parseFloat((cab.GAP || '0').replace(',', '.')) || 0) / 1000;
    const prontas = frases.map((f) => {
      const notas = f.sort((a, b) => a.batida - b.batida).map((n) => ({
        midi: 60 + n.tom, inicio: gap + n.batida * seg, fim: gap + (n.batida + n.dur) * seg,
        silaba: n.silaba, tipo: n.tipo,
        // Fala livre não tem nota para acertar. Rap só tem se o arquivo foi feito por ferramentas/fazer_notas.py.
        semTom: 'FRG'.includes(n.tipo) && !(n.tipo === 'R' && cab.RAPCOMNOTA === '1'), folga: n.tipo === 'R' ? 1 : 0.5,
      }));
      return { inicio: notas[0].inicio, fim: Math.max(...notas.map((n) => n.fim)), notas };
    }).sort((a, b) => a.inicio - b.inicio);
    return {
      titulo: cab.TITLE || 'Sem título', artista: cab.ARTIST || '', arquivoAudio: cab.AUDIO || cab.MP3 || '', dueto,
      frases: prontas, notas: prontas.flatMap((f) => f.notas), segPorTempo: 1, temposDeEntrada: 0, fim: Math.max(...prontas.map((f) => f.fim)),
    };
  }

  // O contrário: escreve as notas num .txt do UltraStar, com passos de 10 ms.
  function fazerUltraStar(m) {
    const q = (t) => Math.round(t * 100), linhas = [`#TITLE:${m.titulo || ''}`, `#ARTIST:${m.artista || ''}`, '#BPM:1500', '#GAP:0', '#RAPCOMNOTA:1'];
    m.frases.forEach((f, i) => {
      if (i) linhas.push('- ' + q(f.notas[0].inicio));
      f.notas.forEach((n, k) => {
        const prox = f.notas.find((q, j) => j > k && (n.semTom || !q.semTom)), fim = prox ? Math.min(n.fim, prox.inicio) : n.fim; // sem uma nota por cima da outra
        const tipo = n.semTom ? 'F' : n.folga > 0.5 ? 'R' : ':';
        linhas.push(`${tipo} ${q(n.inicio)} ${Math.max(1, q(fim) - q(n.inicio))} ${n.semTom ? 0 : Math.round(n.midi) - 60} ${n.silaba || '~'}`);
      });
    });
    return linhas.concat('E', '').join('\n');
  }

  // Mudança de tom (-6 a 6) que deixa mais notas dentro de uma escala maior começada em "tonica" (0 = Dó).
  function melhorTom(pesos, tonica) {
    const maior = [0, 2, 4, 5, 7, 9, 11], total = pesos.reduce((a, b) => a + b, 0) || 1;
    let melhor = { tom: 0, parte: -1 };
    for (const tom of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6]) {
      const parte = pesos.reduce((s, p, i) => s + (maior.includes(resto12(i + tom - tonica)) ? p : 0), 0) / total;
      if (parte > melhor.parte + 0.005) melhor = { tom, parte };
    }
    return melhor;
  }

  // Arquivos antigos do UltraStar costumam vir na codificação do Windows, não em UTF-8.
  function lerTexto(bytes) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); }
  }

  // Sem melodia certa: a linha do tempo vira páginas de 8 segundos só com a voz.
  const PAGINA = 8;
  const melodiaLivre = (duracao = Infinity) => ({ livre: true, frases: [], notas: [], segPorTempo: 1, temposDeEntrada: 0, fim: duracao });

  // Frase que deve estar na tela. A próxima aparece até 2 segundos antes de começar.
  function fraseEm(melodia, t) {
    if (melodia.livre) {
      const i = Math.max(0, Math.floor(t / PAGINA));
      return { i, inicio: i * PAGINA, fim: (i + 1) * PAGINA, notas: [] };
    }
    if (!melodia.frases.length) return { i: 0, inicio: 0, fim: PAGINA, notas: [] };
    let i = 0;
    while (i + 1 < melodia.frases.length && t >= Math.max(melodia.frases[i].fim, melodia.frases[i + 1].inicio - 2)) i++;
    return { i, ...melodia.frases[i] };
  }

  // Sem nota certa: diz só se a voz está bem em cima da nota mais próxima.
  function afinacao(midi) {
    const sobra = midi - Math.round(midi);
    return { estado: Math.abs(sobra) <= 0.25 ? 'certo' : 'perto', sobra };
  }

  // Transformada rápida de Fourier, no próprio lugar (tamanho potência de 2).
  function fft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
    }
    for (let tam = 2; tam <= n; tam <<= 1) {
      const meio = tam / 2, passo = -2 * Math.PI / tam;
      for (let k = 0; k < meio; k++) {
        const c = Math.cos(passo * k), s = Math.sin(passo * k);
        for (let i = k; i < n; i += tam) {
          const j = i + meio, a = re[j] * c - im[j] * s, b = re[j] * s + im[j] * c;
          re[j] = re[i] - a; im[j] = im[i] - b; re[i] += a; im[i] += b;
        }
      }
    }
  }

  // Estima as 7 notas que combinam com uma música sem arquivo de notas, comparando com os perfis de Krumhansl.
  // "afina" é quanto a gravação está acima ou abaixo do Lá 440, em semitons.
  const MAIOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
  const MENOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
  const JANELA_ESCALA = 16384;
  const comecosDaEscala = (total) => {
    const salto = Math.max(JANELA_ESCALA, Math.floor(total / 400));
    return Array.from({ length: Math.max(0, Math.floor((total - JANELA_ESCALA) / salto) + 1) }, (_, i) => i * salto);
  };
  // As 12 notas mais fortes de um pedaço do som: [nota, força]. "canais" são os lados da gravação, somados.
  function picosDoTrecho(canais, ini, taxa) {
    const N = JANELA_ESCALA, re = new Float64Array(N), im = new Float64Array(N);
    for (const c of canais) for (let i = 0; i < N; i++) re[i] += c[ini + i];
    for (let i = 0; i < N; i++) re[i] *= 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N);
    fft(re, im);
    const forca = (k) => Math.log(Math.hypot(re[k], im[k]) + 1e-12);
    const achados = [];
    for (let k = Math.ceil(80 * N / taxa); k < 2000 * N / taxa; k++) {
      const b = forca(k), a = forca(k - 1), c = forca(k + 1);
      if (b > a && b >= c) achados.push([hzParaMidi((k + (a - c) / (2 * (a - 2 * b + c))) * taxa / N), Math.exp(b)]);
    }
    achados.sort((x, y) => y[1] - x[1]);
    if (!achados.length || achados[0][1] <= 1) return [];
    return achados.slice(0, 12).map(([m, f]) => [m, Math.sqrt(f / achados[0][1])]);
  }
  function detectarEscala(amostras, taxa) {
    return escalaDosPicos(comecosDaEscala(amostras.length).flatMap((ini) => picosDoTrecho([amostras], ini, taxa)));
  }
  // A mesma conta em pedaços: chama "respirar" a cada 8 ms de trabalho, para a tela não travar.
  async function detectarEscalaAosPoucos(canais, taxa, respirar) {
    const picos = [];
    let desde = performance.now();
    for (const ini of comecosDaEscala(canais[0].length)) {
      picos.push(...picosDoTrecho(canais, ini, taxa));
      if (performance.now() - desde > 8) { await respirar(); desde = performance.now(); }
    }
    return escalaDosPicos(picos);
  }
  function escalaDosPicos(picos) {
    if (!picos.length) return null;
    let x = 0, y = 0;
    for (const [m, f] of picos) { x += f * Math.cos(2 * Math.PI * m); y += f * Math.sin(2 * Math.PI * m); }
    const afina = Math.atan2(y, x) / (2 * Math.PI);
    const croma = new Array(12).fill(0);
    for (const [m, f] of picos) croma[resto12(Math.round(m - afina))] += f;
    return { ...escolherEscala(croma), afina, croma };
  }

  // Recebe a força de cada uma das 12 notas e devolve a escala mais parecida.
  function escolherEscala(croma) {
    const semelhanca = (perfil, tom) => {
      const mc = croma.reduce((a, b) => a + b) / 12, mp = perfil.reduce((a, b) => a + b) / 12;
      let cima = 0, c2 = 0, p2 = 0;
      for (let i = 0; i < 12; i++) { const c = croma[(i + tom) % 12] - mc, p = perfil[i] - mp; cima += c * p; c2 += c * c; p2 += p * p; }
      return cima / Math.sqrt(c2 * p2 || 1);
    };
    const opcoes = [];
    for (let tom = 0; tom < 12; tom++) {
      opcoes.push({ tom, menor: false, nota: semelhanca(MAIOR, tom) }, { tom, menor: true, nota: semelhanca(MENOR, tom) });
    }
    opcoes.sort((a, b) => b.nota - a.nota);
    const { tom, menor, nota } = opcoes[0];
    const notas = new Set((menor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11]).map((i) => (i + tom) % 12));
    return { nome: NOMES[tom] + (menor ? ' menor' : ' maior'), tom, menor, notas, semelhanca: nota };
  }

  // Compara a voz com a nota mais próxima da escala. Exige mais precisão que a melodia, porque há 7 notas valendo.
  function compararEscala(voz, escala) {
    const v = voz - escala.afina;
    let certa = null;
    for (let m = Math.floor(v) - 2; m <= v + 3; m++) {
      if (escala.notas.has(resto12(m)) && (certa === null || Math.abs(m - v) < Math.abs(certa - v))) certa = m;
    }
    const desvio = v - certa, longe = Math.abs(desvio);
    return { desvio, certa, estado: longe <= 0.3 ? 'certo' : longe <= 0.6 ? 'perto' : 'longe' };
  }

  // Pontos: 10 por segundo dentro da nota. O tempo valendo é o das notas ou, sem notas, o tempo com voz.
  function criarPlacar() { return { dentro: 0, valendo: 0, anterior: null }; }
  function somarPontos(p, t, estado, valendo) {
    const passou = p.anterior === null ? 0 : Math.min(0.1, Math.max(0, t - p.anterior));
    p.anterior = t;
    if (!valendo) return;
    p.valendo += passou;
    if (estado === 'certo') p.dentro += passou;
  }
  const pontosPossiveis = (melodia) => Math.round(10 * melodia.notas.reduce((s, n) => s + (n.semTom ? 0 : n.fim - n.inicio), 0));
  const pontosDe = (p) => Math.round(p.dentro * 10);
  const acertoDe = (p) => (p.valendo > 0 ? Math.round(100 * p.dentro / p.valendo) : 0);
  // Só com a letra não há nota para comparar: o app mostra o verso na hora certa e não dá pontos.
  // Texto colado vira versos: sem linhas vazias nem marcações como [Refrão].
  const lerVersos = (texto) => texto.split(/\r\n|\n|\r/).map((v) => v.replace(/[~\s\u200b\ufeff]+/g, ' ').trim()).filter((v) => v && !/^\[[^\]]*\]$/.test(v));
  // Monta a letra a partir do começo de cada verso. Dentro do verso, o tempo das palavras é estimado pelo tamanho delas.
  function montarLetra(versos, tempos, duracao) {
    const n = Math.min(versos.length, tempos.length), peso = (p) => p.length + 1, pesos = versos.map((v) => v.split(' ').reduce((s, p) => s + peso(p), 0));
    const ritmos = tempos.slice(1, n).map((t, i) => (t - tempos[i]) / pesos[i]).sort((a, b) => a - b), ritmo = Math.min(0.25, ritmos[(ritmos.length - 1) >> 1] || 0.08);
    const frases = versos.slice(0, n).map((v, i) => {
      const inicio = tempos[i], teto = i + 1 < n ? tempos[i + 1] - 0.03 : Math.max(duracao, inicio + 0.2);
      const fim = Math.min(teto, inicio + Math.max(0.8, pesos[i] * ritmo * 1.1)); // antes de uma pausa longa, o verso acaba no ritmo dos outros
      let t = inicio;
      const notas = v.split(' ').map((p) => { const a = t; t += (fim - inicio) * peso(p) / pesos[i]; return { tipo: 'F', midi: 60, inicio: a, fim: t, silaba: p + ' ', semTom: true, folga: 0.5 }; });
      return { inicio, fim, notas };
    });
    return { frases, notas: frases.flatMap((f) => f.notas), fim: frases.length ? frases[n - 1].fim : 0 };
  }
  const soLetra = (melodia) => !melodia.livre && !melodia.notas.some((n) => !n.semTom);

  raiz.Motor = {
    TOCADORES, fazerUltraStar, melhorTom, fft, escolherEscala, detectarEscala, detectarEscalaAosPoucos, compararEscala, criarPlacar, somarPontos, soLetra, lerVersos, montarLetra, pontosPossiveis, pontosDe, acertoDe,
    lerUltraStar, lerTexto, melodiaLivre, fraseEm, afinacao,
    NOMES, nomeNota, resto12, hzParaMidi, midiParaHz, volume, detectarNota, comparar,
    mediana, calcularAtraso, montarMelodia, melodiaTeste, notaEm,
  };
})(window);
