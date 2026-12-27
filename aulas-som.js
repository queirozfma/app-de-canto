// Som das Aulas: abre as quatro faixas do estudo, toca o trecho com guia e metrônomo e grava a pessoa tocando junto.
// Usa motor.js e som.js. O microfone só abre dentro de gravarJunto e medirAtraso, chamados por clique.
window.Aulas = window.Aulas || {};
window.Aulas.Som = (() => {
  'use strict';
  const M = window.Motor, S = window.Som;
  const TAXA = 32000; // das faixas na memória: guarda até 16 kHz e ocupa um terço a menos que 48000
  const FAIXAS = ['other', 'vocals', 'bass', 'drums'];
  const CANAIS = [...FAIXAS, 'guia', 'metro'];
  const ANTES = 0.25, DEPOIS = 0.3; // sobra da gravação em volta do trecho, para quem entra cedo ou sai tarde

  let ctx = null, mestre = null, corrida = null, mic = null, volume = 0.6;
  const ganhos = {}, ligadas = Object.fromEntries(CANAIS.map((c) => [c, true]));
  const saida = () => ctx.outputLatency || ctx.baseLatency || 0;

  async function acordar() {
    if (!ctx) {
      ctx = new AudioContext();
      mestre = ctx.createGain();
      mestre.connect(ctx.destination);
      for (const c of CANAIS) { ganhos[c] = ctx.createGain(); ganhos[c].connect(mestre); ganhos[c].gain.value = Number(ligadas[c]); }
      mudarVolume(volume);
    }
    await ctx.resume();
    return { ctx, mestre };
  }
  function mudarVolume(v) { volume = v; if (mestre) mestre.gain.value = v ** 2 * 1.6; }
  function ligar(canal, sim) { ligadas[canal] = sim; if (ctx) ganhos[canal].gain.setTargetAtTime(Number(sim), ctx.currentTime, 0.015); }

  // ---------- Preparar ----------
  function bytesDe(base64) {
    const texto = atob(base64), bytes = new Uint8Array(texto.length);
    for (let i = 0; i < texto.length; i++) bytes[i] = texto.charCodeAt(i);
    return bytes.buffer;
  }
  /** Junta as quatro faixas num som de quatro canais. Assim, ao mudar a velocidade, todas andam exatamente juntas.
   * @param {Record<string, string>} sons Ogg em base64, por faixa @returns {Promise<AudioBuffer>} */
  async function abrirFaixas(sons) {
    const leitor = new OfflineAudioContext(1, 1, TAXA);
    let junto = null;
    for (const [i, faixa] of FAIXAS.entries()) { // uma por vez: abrir as quatro juntas dobraria a memória usada
      const aberta = await leitor.decodeAudioData(bytesDe(sons[faixa]));
      junto = junto || new AudioBuffer({ numberOfChannels: 4, length: aberta.length, sampleRate: TAXA });
      junto.copyToChannel(aberta.getChannelData(0).subarray(0, junto.length), i);
    }
    return junto;
  }

  function clique(onde, destino, t, forte) {
    const o = onde.createOscillator(), g = onde.createGain();
    o.frequency.value = forte ? 1600 : 1100;
    g.gain.setValueAtTime(0.3, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    o.connect(g).connect(destino); o.start(t); o.stop(t + 0.06);
  }
  // Guia e metrônomo viram som pronto: ligar, desligar e repetir não tira ninguém do lugar.
  async function fazerGuia({ guia, timbre, tempos, dura }) {
    const fora = new OfflineAudioContext(2, Math.ceil(dura * TAXA), TAXA), junta = fora.createChannelMerger(2), canal = [0, 1].map((i) => { const g = fora.createGain(); g.channelCount = 1; g.channelCountMode = 'explicit'; g.connect(junta, 0, i); return g; });
    junta.connect(fora.destination);
    for (const n of guia) S.tocarNota(fora, canal[0], timbre, n.midi, n.inicio, Math.max(0.05, n.fim - n.inicio - 0.03), 0.8);
    tempos.forEach((t, i) => clique(fora, canal[1], t, i % 4 === 0));
    return fora.startRendering();
  }

  /** @param {AudioBuffer} faixas @param {{ini: number, fim: number, vel: number, guia: object[], timbre: string, tempos: number[]}} trecho
   *   ini e fim em segundos da gravação; guia e tempos já na velocidade escolhida, a partir de zero */
  async function prepararTrecho(faixas, trecho) {
    const dura = (trecho.fim - trecho.ini) / trecho.vel;
    const [musica, guia] = await Promise.all([S.prepararTrecho(faixas, trecho.ini, trecho.fim, 0, trecho.vel), fazerGuia({ ...trecho, dura })]);
    const tudo = new AudioBuffer({ numberOfChannels: 6, length: Math.round(dura * TAXA), sampleRate: TAXA });
    for (let i = 0; i < 4; i++) tudo.copyToChannel(musica.getChannelData(i).subarray(0, tudo.length), i);
    for (let i = 0; i < 2; i++) tudo.copyToChannel(guia.getChannelData(i).subarray(0, tudo.length), 4 + i);
    return { ...trecho, dura, som: tudo };
  }

  // ---------- Tocar ----------
  /** @param {object} trecho saída de prepararTrecho @param {{contagem?: boolean, volta?: boolean, aoFim?: () => void}} modo */
  async function tocar(trecho, { contagem = false, volta = false, aoFim } = {}) {
    await acordar();
    calar();
    const fonte = ctx.createBufferSource(), separa = ctx.createChannelSplitter(6), tempo = trecho.dura / trecho.tempos.length;
    const comeco = ctx.currentTime + 0.12, zero = comeco + (contagem ? 4 * tempo : 0);
    if (contagem) for (let i = 0; i < 4; i++) clique(ctx, mestre, comeco + i * tempo, i === 0);
    fonte.buffer = trecho.som; fonte.loop = volta;
    fonte.connect(separa);
    CANAIS.forEach((c, i) => separa.connect(ganhos[c], i));
    fonte.start(zero);
    const esta = { fonte, separa, zero, trecho, volta, tempo };
    corrida = esta;
    fonte.onended = () => { if (corrida === esta) { calar(); if (aoFim) aoFim(); } };
    return esta;
  }
  function calar() {
    if (!corrida) return;
    const { fonte, separa } = corrida;
    corrida = null;
    fonte.onended = null;
    fonte.stop();
    separa.disconnect();
  }
  function parar() { calar(); fecharMicrofone(); }

  /** Onde a música está agora, como a pessoa ouve. passou: segundos desde o começo do trecho, na velocidade escolhida. Antes de começar, "falta" diz quantos tempos de contagem restam. */
  function posicao() {
    if (!corrida) return null;
    const passou = ctx.currentTime - saida() - corrida.zero;
    if (passou < 0) return { passou, falta: Math.ceil(-passou / corrida.tempo) };
    const t = corrida.volta ? passou % corrida.trecho.dura : Math.min(passou, corrida.trecho.dura);
    return { passou, segundo: corrida.trecho.ini + t * corrida.trecho.vel };
  }

  // ---------- Microfone ----------
  async function abrirMicrofone() {
    if (!navigator.mediaDevices) throw new Error('este navegador não libera o microfone. Abra no Edge ou no programa.');
    // Os filtros de chamada (eco, ruído, ganho) distorcem o som, por isso ficam desligados.
    const fluxo = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    const fonte = ctx.createMediaStreamSource(fluxo), analisador = ctx.createAnalyser();
    analisador.fftSize = 2048;
    fonte.connect(analisador);
    mic = { fluxo, fonte, analisador, amostras: new Float32Array(2048), entrada: fluxo.getAudioTracks()[0].getSettings().latency || 0.01, gravador: S.criarGravador(ctx, fonte) };
    return mic;
  }
  function fecharMicrofone() {
    if (!mic) return;
    mic.gravador.parar();
    mic.fonte.disconnect();
    mic.fluxo.getTracks().forEach((f) => f.stop());
    mic = null;
  }
  const esperar = (s) => new Promise((r) => setTimeout(r, s * 1000));

  // O mesmo atraso medido no karaokê vale aqui.
  function lerAtraso() { try { const v = localStorage.getItem('canto-atraso'); return v === null ? null : Number(v); } catch { return null; } }
  function guardarAtraso(ms) { try { localStorage.setItem('canto-atraso', ms); } catch { /* vale só nesta vez */ } }
  const atrasoTotal = () => { const ms = lerAtraso(); return ms === null ? saida() + mic.entrada : ms / 1000; };

  /** Toca o trecho com contagem e grava o microfone. Devolve null se a pessoa parou antes do fim.
   * @returns {Promise<{x: Float32Array, taxa: number, antes: number, dura: number}|null>} o som começa "antes" segundos antes do trecho */
  async function gravarJunto(trecho) {
    await acordar();
    fecharMicrofone();
    const esta = await abrirMicrofone(), toque = await tocar(trecho, { contagem: true });
    const desconto = atrasoTotal(), fim = toque.zero + trecho.dura + desconto + DEPOIS;
    while (mic === esta && esta.gravador.ate() < fim) await esperar(0.05);
    if (mic !== esta) return null;
    const x = esta.gravador.trecho(toque.zero + desconto - ANTES, trecho.dura + ANTES + DEPOIS);
    fecharMicrofone();
    return { x, taxa: ctx.sampleRate, antes: ANTES, dura: trecho.dura };
  }

  /** Volume e nota do microfone neste instante, para mostrar ao vivo. */
  function ouvirAgora(faixa) {
    if (!mic) return null;
    mic.analisador.getFloatTimeDomainData(mic.amostras);
    return { nivel: M.volume(mic.amostras), midi: faixa ? M.detectarNota(mic.amostras, ctx.sampleRate, faixa) : null };
  }

  /** Oito cliques, a pessoa bate palma junto. @returns {Promise<number|null>} atraso em ms, ou null se não deu para confiar */
  async function medirAtraso() {
    await acordar();
    parar();
    const esta = await abrirMicrofone(), zero = ctx.currentTime + 0.8, cliques = Array.from({ length: 8 }, (_, i) => i * 0.7);
    for (const c of cliques) clique(ctx, mestre, zero + c, c === 0);
    while (mic === esta && esta.gravador.ate() < zero + 5.6) await esperar(0.05);
    if (mic !== esta) return null;
    const x = esta.gravador.trecho(zero - 0.3, 5.9);
    fecharMicrofone();
    const atraso = M.calcularAtraso(cliques, S.acharBatidas(x, ctx.sampleRate).map((g) => g.inicio - 0.3));
    if (atraso === null) return null;
    const ms = Math.min(500, Math.round(atraso * 1000));
    guardarAtraso(ms);
    return ms;
  }

  /** Som de piano para o treino de ouvido. Cada item: notas que soam juntas. */
  async function tocarExemplo(acordes, passo = 0.9) {
    await acordar();
    calar();
    const t0 = ctx.currentTime + 0.05;
    acordes.forEach((notas, i) => notas.forEach((midi) => S.tocarNota(ctx, mestre, 'piano', midi, t0 + i * passo, passo * 0.95, 0.9 / Math.sqrt(notas.length))));
  }

  function explicarErro(e) {
    if (e.name === 'NotAllowedError') return 'O microfone não foi liberado. No navegador, clique no ícone ao lado do endereço; no programa, veja Privacidade, Microfone, nas Configurações do Windows.';
    if (e.name === 'NotFoundError') return 'Não achei nenhum microfone ligado ao PC.';
    if (e.name === 'NotReadableError') return 'O microfone está ocupado. Feche outros programas que o usam e tente de novo.';
    return 'Não deu certo: ' + e.message;
  }

  return { abrirFaixas, prepararTrecho, tocar, parar, posicao, gravarJunto, ouvirAgora, medirAtraso, lerAtraso, guardarAtraso, tocarExemplo, ligar, mudarVolume, explicarErro, CANAIS };
})();
