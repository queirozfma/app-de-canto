// Efeitos da área Autotune, na ordem: camadas de voz, compressor, sujeira, telefone, eco no tempo da música, espaço.
// Tudo sai num OfflineAudioContext, mais rápido que tocar, e volta com o pico travado em -1 dB.
(function (raiz) {
  'use strict';
  const TETO = 0.89;           // -1 dB: nenhum preset passa disto
  const RABO_MAXIMO = 8;       // segundos de eco e espaço depois da última palavra
  const VOLUME_ENTRADA = 0.6;  // toda voz entra com este pico, para o preset soar igual em gravação baixa ou alta
  const ATRASO_MESA = 0.012;   // cada um dos dois compressores segura o som por 6 ms; tirar isso deixa antes e depois alinhados
  const { maiorPico } = raiz.Autotune;

  // Liga nós em fila e devolve o último.
  const ligar = (...nos) => nos.reduce((a, b) => a.connect(b));
  function criarGanho(ctx, valor) { const g = ctx.createGain(); g.gain.value = valor; return g; }
  function criarFiltro(ctx, tipo, hz, { q = 0.7, db = 0 } = {}) {
    const f = ctx.createBiquadFilter();
    f.type = tipo; f.frequency.value = hz; f.Q.value = q; f.gain.value = db;
    return f;
  }
  function criarCompressor(ctx, limiar, razao, ataque, solta) {
    const c = ctx.createDynamicsCompressor();
    c.threshold.value = limiar; c.ratio.value = razao; c.attack.value = ataque; c.release.value = solta; c.knee.value = 6;
    return c;
  }

  // Curva que achata os picos aos poucos: quanto mais força, mais harmônicos novos.
  function curvaDaSujeira(sujeira) {
    const n = 2049, forca = 1 + 14 * sujeira;
    return Float32Array.from({ length: n }, (_, i) => Math.tanh(forca * (2 * i / (n - 1) - 1)) / Math.tanh(forca));
  }

  /**
   * Resposta de uma sala inventada: chiado que some aos poucos e vai perdendo o agudo.
   * @param {number} taxa
   * @param {number} segundos tempo até cair 60 dB
   * @returns {Float32Array[]} lado esquerdo e direito
   */
  function criarSala(taxa, segundos) {
    let semente = 20261227;
    const sorteio = () => (semente = (semente * 16807) % 2147483647) / 1073741823.5 - 1;
    return [0, 1].map(() => {
      const x = new Float32Array(Math.round(taxa * segundos));
      let liso = 0;
      for (let i = 0; i < x.length; i++) {
        const t = i / x.length;
        liso += (sorteio() - liso) * (0.75 - 0.6 * t);
        x[i] = liso * 10 ** (-3 * t) * Math.min(1, i / (0.008 * taxa));
      }
      return x;
    });
  }

  function paraBuffer(canais, taxa) {
    const b = new AudioBuffer({ numberOfChannels: canais.length, length: canais[0].length, sampleRate: taxa });
    canais.forEach((c, k) => b.copyToChannel(c, k));
    return b;
  }

  const segundosDaSala = (espaco) => 1 + 3 * espaco;
  const voltaDoEco = (eco) => 0.2 + 0.4 * eco;

  // Quanto som sobra depois da voz: o eco até cair 50 dB, ou a sala, o que for maior.
  function calcularRabo({ eco, espaco, tempoDoEco }) {
    const repeticoes = eco ? Math.log(0.003) / Math.log(voltaDoEco(eco)) : 0;
    const sala = espaco ? segundosDaSala(espaco) : 0;
    return Math.min(RABO_MAXIMO, Math.max(0.3, repeticoes * tempoDoEco + 0.5 * sala, sala));
  }

  // Cada camada com volume, lado e atraso próprios. As de trás perdem agudo, para o "s" não somar.
  function entrarCamadas(ctx, camadas, taxa, destino) {
    const ganhoGeral = VOLUME_ENTRADA / Math.max(1e-4, maiorPico(camadas[0].som));
    for (const { som, volume, lado = 0, atraso = 0, corte } of camadas) {
      const fonte = ctx.createBufferSource(), pan = ctx.createStereoPanner();
      fonte.buffer = paraBuffer([som], taxa);
      pan.pan.value = lado;
      const nos = [fonte, criarGanho(ctx, volume * ganhoGeral)];
      if (corte) nos.push(criarFiltro(ctx, 'lowpass', corte));
      ligar(...nos, pan, destino);
      fonte.start(atraso);
    }
  }

  // Voz limpa e voz suja lado a lado; o controle mistura as duas.
  function sujar(ctx, entrada, sujeira) {
    const saida = ctx.createGain();
    ligar(entrada, criarGanho(ctx, 1 - 0.7 * sujeira), saida);
    if (!sujeira) return saida;
    const forma = ctx.createWaveShaper();
    forma.curve = curvaDaSujeira(sujeira); forma.oversample = '4x';
    ligar(entrada, forma, criarFiltro(ctx, 'lowpass', 7500), criarGanho(ctx, 0.55 * sujeira), saida);
    return saida;
  }

  // Uma frase no telefone, a outra normal. A troca leva 20 ms para não estalar.
  function alternarFrases(paramTelefone, paramNormal, frases) {
    frases.forEach((f, i) => {
      const t = Math.max(0, f.inicio - 0.06), noTelefone = i % 2;
      paramTelefone.setTargetAtTime(noTelefone, t, 0.007);
      paramNormal.setTargetAtTime(1 - noTelefone, t, 0.007);
    });
  }

  function passarNoTelefone(ctx, entrada, modo, frases) {
    if (modo === 'nao') return entrada;
    const saida = ctx.createGain(), normal = criarGanho(ctx, modo === 'toda' ? 0 : 1), fina = criarGanho(ctx, modo === 'toda' ? 1 : 0);
    ligar(entrada, normal, saida);
    ligar(entrada, criarFiltro(ctx, 'highpass', 450), criarFiltro(ctx, 'highpass', 450), criarFiltro(ctx, 'peaking', 1600, { q: 1, db: 7 }),
      criarFiltro(ctx, 'lowpass', 3000), criarFiltro(ctx, 'lowpass', 3000), criarGanho(ctx, 1.3), fina, saida);
    if (modo === 'alternado') alternarFrases(fina.gain, normal.gain, frases);
    return saida;
  }

  // Eco que vai da esquerda para a direita. O grave sai, para as repetições não embolarem a voz.
  function ecoar(ctx, entrada, { eco, tempoDoEco }) {
    const saida = criarGanho(ctx, 0.75 * eco), junta = ctx.createChannelMerger(2);
    const esquerda = ctx.createDelay(4), direita = ctx.createDelay(4);
    esquerda.delayTime.value = direita.delayTime.value = tempoDoEco;
    const mono = criarGanho(ctx, 1);
    mono.channelCount = 1; mono.channelCountMode = 'explicit';
    ligar(entrada, mono, criarFiltro(ctx, 'highpass', 350), criarFiltro(ctx, 'lowpass', 3800), esquerda);
    ligar(esquerda, criarGanho(ctx, voltaDoEco(eco)), direita);
    ligar(direita, criarGanho(ctx, voltaDoEco(eco)), esquerda);
    esquerda.connect(junta, 0, 0); direita.connect(junta, 0, 1);
    junta.connect(saida);
    return saida;
  }

  function tocarCanais(ctx, canais, taxa) {
    const fonte = ctx.createBufferSource();
    fonte.buffer = paraBuffer(canais, taxa);
    fonte.start();
    return fonte;
  }
  async function renderizar(tamanho, taxa, montar) {
    const ctx = new OfflineAudioContext(2, tamanho, taxa);
    montar(ctx);
    const pronto = await ctx.startRendering();
    return [pronto.getChannelData(0), pronto.getChannelData(1)];
  }

  // A sala é a conta mais pesada. Como quase não tem agudo, sai na metade da taxa, em um quarto do tempo.
  function criarEspaco(seco, taxa, espaco) {
    const taxaSala = taxa / 2;
    return renderizar(Math.ceil(seco[0].length / 2), taxaSala, (ctx) => {
      const antes = ctx.createDelay(0.2), sala = ctx.createConvolver();
      antes.delayTime.value = 0.03; // a palavra sai limpa antes de a sala responder
      sala.buffer = paraBuffer(criarSala(taxaSala, segundosDaSala(espaco)), taxaSala);
      ligar(tocarCanais(ctx, seco, taxa), criarFiltro(ctx, 'highpass', 220), antes, sala, criarGanho(ctx, 0.9 * espaco), ctx.destination);
    });
  }

  // Voz e eco, ainda sem sala.
  function montarMesa(ctx, camadas, taxa, ajustes, frases) {
    const soma = ctx.createGain();
    entrarCamadas(ctx, camadas, taxa, soma);
    const firme = ligar(soma, criarFiltro(ctx, 'highpass', 85), criarCompressor(ctx, -22, 5, 0.003, 0.09));
    const cor = ajustes.escura ? criarFiltro(ctx, 'highshelf', 3500, { db: -7 }) : criarFiltro(ctx, 'peaking', 3800, { db: 3 });
    const voz = passarNoTelefone(ctx, ligar(sujar(ctx, firme, ajustes.sujeira), cor), ajustes.telefone, frases);
    voz.connect(ctx.destination);
    if (ajustes.eco) ecoar(ctx, voz, ajustes).connect(ctx.destination);
  }
  // Sobe ou desce tudo junto até o pico ficar no teto. Não corta onda nenhuma.
  function travarVolume(canais) {
    const pico = canais.reduce((a, c) => Math.max(a, maiorPico(c)), 0);
    if (!pico) return canais;
    return canais.map((c) => c.map((v) => v * TETO / pico));
  }

  /**
   * @param {Array<{som: Float32Array, volume: number, lado?: number, atraso?: number, corte?: number}>} camadas a primeira é a voz principal
   * @param {number} taxa
   * @param {{sujeira: number, eco: number, espaco: number, tempoDoEco: number, telefone: string, escura?: boolean}} ajustes controles de 0 a 1, tempo em segundos
   * @param {Array<{inicio: number, fim: number}>} frases
   * @returns {Promise<Float32Array[]>} esquerda e direita, com pico de -1 dB
   */
  async function aplicarEfeitos(camadas, taxa, ajustes, frases) {
    const inicio = Math.round(ATRASO_MESA * taxa), tamanho = inicio + camadas[0].som.length + Math.round(calcularRabo(ajustes) * taxa);
    const seco = await renderizar(tamanho, taxa, (ctx) => montarMesa(ctx, camadas, taxa, ajustes, frases));
    const sala = ajustes.espaco ? await criarEspaco(seco, taxa, ajustes.espaco) : null;
    const juntos = await renderizar(tamanho, taxa, (ctx) => {
      const mestre = criarCompressor(ctx, -10, 4, 0.004, 0.12);
      tocarCanais(ctx, seco, taxa).connect(mestre);
      if (sala) tocarCanais(ctx, sala, taxa / 2).connect(mestre);
      mestre.connect(ctx.destination);
    });
    return travarVolume(juntos.map((c) => c.subarray(inicio)));
  }

  // Junta a voz principal, a dobra grave e as harmonias do preset, com o volume dos controles.
  function listarCamadas({ dobra, harmonia, vozes }) {
    const lista = [{ volume: 1 }];
    if (dobra) lista.push({ oitava: -1, volume: 0.9 * dobra, atraso: 0.008, corte: 2600 });
    if (harmonia) for (const v of vozes) lista.push({ ...v, volume: 0.6 * harmonia, corte: 6500 });
    return lista;
  }

  /**
   * Caminho inteiro: voz preparada entra, som pronto sai.
   * @param {object} voz resultado de prepararVoz
   * @param {object} ajustes controles de 0 a 1, mais vozes, telefone, escura, umaNota, bpm e divisao (em tempos)
   * @param {object} escala resultado de escalaEscolhida
   * @returns {Promise<{canais: Float32Array[], afinada: object}>}
   */
  async function produzirVoz(voz, ajustes, escala) {
    const A = raiz.Autotune, afinada = A.afinar(voz, ajustes, escala), lista = listarCamadas(ajustes);
    const chave = [ajustes.forca, ajustes.velocidade, !!ajustes.umaNota, escala.tom, [...escala.notas], [...escala.harmonia]].join('|');
    const sons = await A.cantarCamadas(voz, afinada, escala, lista, chave);
    const tempoDoEco = 60 / ajustes.bpm * ajustes.divisao;
    const canais = await aplicarEfeitos(lista.map((c, i) => ({ ...c, som: sons[i] })), voz.taxa, { ...ajustes, tempoDoEco }, voz.frases);
    return { canais, afinada };
  }

  Object.assign(raiz.Autotune, { TETO, curvaDaSujeira, criarSala, calcularRabo, aplicarEfeitos, listarCamadas, produzirVoz, paraBuffer });
})(window);
