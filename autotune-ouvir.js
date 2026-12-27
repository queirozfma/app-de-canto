// Microfone e tocador da área Autotune. "Antes" e "Depois" tocam juntos, e a chave só troca qual dos dois se ouve.
(function (raiz) {
  'use strict';
  const M = raiz.Motor, S = raiz.Som, A = raiz.Autotune;
  const NO_PROGRAMA = location.hostname === 'canto.example';
  const FORTE = 0.005; // segundos da troca entre antes e depois, para não estalar

  /** Tocador com troca na hora. "aoParar" é chamado quando o som acaba ou é parado. */
  function criarTocador(aoParar) {
    let ctx = null, mestre = null, tocando = null, sons = null, qual = 'depois', volume = 0.36;

    async function ligarSom() {
      if (!ctx) {
        ctx = new AudioContext();
        mestre = ctx.createGain();
        mestre.connect(ctx.destination);
      }
      mestre.gain.value = volume;
      await ctx.resume();
      return ctx;
    }
    function posicao() {
      if (!tocando) return 0;
      return Math.max(0, Math.min(sons.depois.duration, ctx.currentTime - tocando.zero));
    }
    function criarFaixa(nome, t, de) {
      const fonte = ctx.createBufferSource(), ganho = ctx.createGain();
      fonte.buffer = sons[nome]; ganho.gain.value = nome === qual ? 1 : 0;
      fonte.connect(ganho).connect(mestre);
      fonte.start(t, Math.min(de, sons[nome].duration));
      return { fonte, ganho };
    }
    function calar() {
      if (!tocando) return;
      tocando.depois.fonte.onended = null;
      for (const nome of ['antes', 'depois']) tocando[nome].fonte.stop();
      tocando = null;
    }
    function comecar(de) {
      calar();
      const t = ctx.currentTime + 0.02;
      tocando = { zero: t - de, antes: criarFaixa('antes', t, de), depois: criarFaixa('depois', t, de) };
      tocando.depois.fonte.onended = parar;
    }
    function parar() { calar(); aoParar(); }
    async function tocar(de = 0) { await ligarSom(); if (sons) comecar(de < sons.depois.duration - 0.05 ? de : 0); }
    // Som novo enquanto toca: continua do mesmo ponto.
    function trocarSons(novos) {
      const de = posicao();
      sons = novos;
      if (tocando) comecar(Math.min(de, sons.depois.duration - 0.05));
    }
    function escolher(nome) {
      qual = nome;
      if (tocando) for (const n of ['antes', 'depois']) tocando[n].ganho.gain.setTargetAtTime(n === nome ? 1 : 0, ctx.currentTime, FORTE);
    }
    function mudarVolume(v) { volume = v ** 2; if (mestre) mestre.gain.value = volume; }
    return { ligarSom, tocar, parar, trocarSons, escolher, mudarVolume, posicao, tocando: () => !!tocando, taxa: () => ctx.sampleRate };
  }

  // Volume médio só de onde há voz. O corte segue o pico: com corte fixo, gravação baixa parecia mais alta do que é.
  function mediaForte(x) {
    const corte = 0.03 * A.maiorPico(x);
    let soma = 0, quantas = 0;
    for (let i = 0; i < x.length; i++) if (Math.abs(x[i]) > corte) { soma += x[i] * x[i]; quantas++; }
    return Math.sqrt(soma / Math.max(1, quantas));
  }
  // Deixa a voz original com o mesmo volume da pronta. Sem isto, o mais alto sempre parece melhor.
  function igualarVolume(antes, depois) {
    const pico = A.maiorPico(antes);
    if (!pico) return antes;
    const alvo = Math.max(mediaForte(depois[0]), mediaForte(depois[1])), ganho = Math.min(A.TETO / pico, alvo / mediaForte(antes));
    return antes.map((v) => v * ganho);
  }

  /** Abre o microfone e guarda a voz na memória até "terminar". Só chamar num clique da pessoa. */
  async function criarGravacao(ctx) {
    if (!navigator.mediaDevices) throw new Error('este navegador não libera o microfone. Abra no Chrome, no Edge ou no programa.');
    // Os filtros de chamada (eco, ruído, ganho) distorcem a voz, por isso ficam desligados.
    const fluxo = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    const fonte = ctx.createMediaStreamSource(fluxo), analisador = ctx.createAnalyser(), quadro = new Float32Array(2048);
    analisador.fftSize = 2048;
    fonte.connect(analisador);
    const gravador = S.criarGravador(ctx, fonte), inicio = ctx.currentTime + 0.05;
    const fechar = () => { gravador.parar(); fluxo.getTracks().forEach((f) => { f.onended = null; f.stop(); }); fonte.disconnect(); };
    return {
      fechar,
      duracao: () => Math.max(0, ctx.currentTime - inicio),
      nivel() { analisador.getFloatTimeDomainData(quadro); return M.volume(quadro); },
      aoPerder(f) { fluxo.getAudioTracks()[0].onended = f; },
      async terminar() {
        const fim = ctx.currentTime;
        for (let i = 0; i < 10 && gravador.ate() < fim; i++) await new Promise((r) => setTimeout(r, 40)); // o último pedaço chega atrasado
        const amostras = gravador.trecho(inicio, fim - inicio);
        fechar();
        return amostras;
      },
    };
  }

  function explicarErro(e) {
    if (e.name === 'NotAllowedError') return NO_PROGRAMA ? 'O Windows não liberou o microfone. Em Configurações, Privacidade, Microfone, permita o acesso dos aplicativos da área de trabalho.' : 'O navegador não liberou o microfone. Clique no ícone ao lado do endereço, permita e tente de novo.';
    if (e.name === 'NotFoundError') return 'Não achei nenhum microfone ligado ao PC.';
    if (e.name === 'NotReadableError') return 'O microfone está ocupado ou desligado no Windows. Feche outros programas que o usam e tente de novo.';
    if (e.name === 'EncodingError') return 'Não consegui ler esse arquivo. Tente um WAV, MP3, M4A, OGG ou FLAC.';
    return 'Não deu certo: ' + e.message;
  }

  /** Lê um arquivo de áudio escolhido pela pessoa e junta os canais em um. */
  async function lerArquivo(ctx, arquivo) {
    const b = await ctx.decodeAudioData(await arquivo.arrayBuffer()), x = b.getChannelData(0).slice();
    for (let k = 1; k < b.numberOfChannels; k++) { const c = b.getChannelData(k); for (let i = 0; i < x.length; i++) x[i] += c[i]; }
    return x.map((v) => v / b.numberOfChannels);
  }

  Object.assign(A, { criarTocador, criarGravacao, explicarErro, lerArquivo, igualarVolume });
})(window);
