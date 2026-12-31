// Batalha: abre os microfones sem os filtros de chamada e entrega a voz de cada lado, sem misturar os canais.
'use strict';

const SEM_FILTROS = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
const MODOS = { dois: 'Dois aparelhos, um por jogador', estereo: 'Um aparelho: jogador 1 na esquerda, 2 na direita', turnos: 'Por turnos: cada um canta na sua vez' };

function explicarMicrofone(e) {
  if (e.name === 'NotAllowedError') return 'O microfone não foi liberado. Permita o acesso no Windows, em Configurações, Privacidade, Microfone.';
  if (e.name === 'NotFoundError' || e.name === 'OverconstrainedError') return 'Não achei o microfone escolhido. Confira o cabo e clique em Procurar microfones.';
  if (e.name === 'NotReadableError') return 'O microfone está ocupado ou desligado no Windows. Feche outros programas que o usam.';
  return 'Não consegui abrir o microfone: ' + e.message;
}

const pedirFluxo = (id) => navigator.mediaDevices.getUserMedia({ audio: { ...SEM_FILTROS, channelCount: { ideal: 2 }, ...(id ? { deviceId: { exact: id } } : {}) } });
const fecharFluxo = (fluxo) => fluxo.getTracks().forEach((f) => { f.onended = null; f.stop(); });

/** Aparelhos de entrada, sem os atalhos "padrão" e "comunicações", que repetem um deles. @returns {Promise<{id: string, nome: string}[]>} */
async function listarMicrofones() {
  const lista = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput');
  const reais = lista.filter((d) => !['default', 'communications'].includes(d.deviceId));
  return (reais.length ? reais : lista).map((d, i) => ({ id: d.deviceId, nome: d.label || 'Microfone ' + (i + 1) }));
}

/**
 * Procura o que está ligado e sugere o modo. Abre e fecha o microfone, porque o nome dos aparelhos só aparece depois da permissão.
 * @returns {Promise<{microfones: {id: string, nome: string}[], modo: string, canais: number}>}
 */
async function procurarMicrofones() {
  const fluxo = await pedirFluxo(null), canais = fluxo.getAudioTracks()[0].getSettings().channelCount || 1;
  fecharFluxo(fluxo);
  const microfones = await listarMicrofones();
  return { microfones, canais, modo: microfones.length > 1 ? 'dois' : canais > 1 ? 'estereo' : 'turnos' };
}

/**
 * @param {{modo: string, aparelhos: string[]}} escolha
 * @param {() => void} aoCair chamado se um microfone for desligado
 * @returns {Promise<object>} entrada com ctx, latencia, canais e fechar()
 */
async function abrirEntrada({ modo, aparelhos }, aoCair) {
  const fluxos = [];
  let ctx = null;
  const fechar = () => { fluxos.forEach(fecharFluxo); if (ctx) ctx.close(); };
  try {
    if (modo === 'dois' && aparelhos[0] === aparelhos[1]) throw new Error('escolha um aparelho diferente para cada jogador.');
    fluxos.push(await pedirFluxo(aparelhos[0]));
    if (modo === 'dois') fluxos.push(await pedirFluxo(aparelhos[1]));
    ctx = new AudioContext({ latencyHint: 'interactive' });
    await ctx.resume();
    const medidor = () => { const a = ctx.createAnalyser(); a.fftSize = ctx.sampleRate > 50000 ? 4096 : 2048; return a; };
    const lados = [medidor(), medidor()], fontes = fluxos.map((f) => ctx.createMediaStreamSource(f)); // só para análise: a voz não vai para a caixa
    if (modo === 'dois') fontes.forEach((f, i) => f.connect(lados[i]));
    else {
      const divisor = ctx.createChannelSplitter(2);
      fontes[0].connect(divisor);
      lados.forEach((a, i) => divisor.connect(a, i));
    }
    const faixas = fluxos.map((f) => f.getAudioTracks()[0]);
    faixas.forEach((f) => { f.onended = aoCair; });
    return { ctx, fluxos, fontes, lados, fechar, modo, canais: faixas[0].getSettings().channelCount || 1, latencia: faixas[0].getSettings().latency || 0.01, amostras: lados.map((a) => new Float32Array(a.fftSize)), recentes: [[], []] };
  } catch (e) { fechar(); throw e; }
}

/** Volume e nota de cada lado agora. A nota é a do meio das três últimas leituras. @returns {{forca: number, midi: ?number}[]} */
function lerVozes(entrada) {
  return entrada.lados.map((a, i) => {
    const x = entrada.amostras[i];
    a.getFloatTimeDomainData(x);
    const lida = window.Motor.detectarNota(x, entrada.ctx.sampleRate);
    entrada.recentes[i] = lida === null ? [] : [...entrada.recentes[i].slice(-2), lida];
    return { forca: window.Motor.volume(x), midi: lida === null ? null : window.Motor.mediana(entrada.recentes[i]) };
  });
}
