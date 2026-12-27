// Contas de som do Sampler: tocar um pad, montar a sequência no tempo e gerar WAV e MIDI. Não mexe na tela.
// O pad guarda só o começo e o fim do pedaço: o som original nunca é alterado.
/**
 * @typedef {{ nome: string, buffer: AudioBuffer, ini: number, fim: number, vol: number, tom: number, fino: number, inverter: boolean, modo: 'toque'|'segurar'|'volta', grupo: number }} Pad
 *   ini e fim em segundos, tom em semitons, fino em centésimos de semitom, grupo 0 = nenhum.
 * @typedef {{ pad: number, bruto: number, dur: number, desde?: number }} Golpe  Tempos em batidas. "bruto" é a hora tocada, antes do encaixe.
 * @typedef {{ pad: number, pos: number, dur: number, desde?: number }} GolpeEncaixado
 */
'use strict';
window.SamplerSom = (() => {
  const TAXA = 48000, NOTA_DO_PAD_1 = 36, SAIDA_DO_CORTE = 0.006; // segundos para calar sem estalo

  /** @param {string} nome @param {AudioBuffer} buffer @param {Partial<Pad>} [ajustes] @returns {Pad} */
  const novoPad = (nome, buffer, ajustes) => ({ nome, buffer, ini: 0, fim: buffer.duration, vol: 1, tom: 0, fino: 0, inverter: false, modo: 'toque', grupo: 0, ...ajustes });
  /** Quanto o som anda mais rápido por causa da afinação. @param {Pad} pad @returns {number} */
  const ritmoDoPad = (pad) => 2 ** ((pad.tom + pad.fino / 100) / 12);
  /** @param {Pad} pad @returns {number} segundos, já com a afinação */
  const duracaoDoPad = (pad) => (pad.fim - pad.ini) / ritmoDoPad(pad);
  /** @param {ArrayBuffer} arquivo @returns {Promise<AudioBuffer>} */
  const abrirAudio = (arquivo) => new OfflineAudioContext(1, 1, TAXA).decodeAudioData(arquivo);

  const invertidos = new WeakMap();
  function somInvertido(buffer) {
    if (invertidos.has(buffer)) return invertidos.get(buffer);
    const novo = new AudioBuffer({ numberOfChannels: buffer.numberOfChannels, length: buffer.length, sampleRate: buffer.sampleRate });
    for (let c = 0; c < buffer.numberOfChannels; c++) novo.copyToChannel(buffer.getChannelData(c).slice().reverse(), c);
    invertidos.set(buffer, novo);
    return novo;
  }

  // ---------- Tocar ----------
  function calarVoz(voz, hora) {
    if (hora >= voz.fim) return;
    const { gain } = voz.corte;
    voz.fim = Math.max(hora, voz.ini);
    if (hora <= voz.ini) { gain.cancelScheduledValues(0); gain.setValueAtTime(0, 0); voz.fonte.stop(voz.ini); return; } // nem chegou a soar
    gain.cancelScheduledValues(voz.fim);
    gain.setValueAtTime(1, voz.fim); gain.linearRampToValueAtTime(0, voz.fim + SAIDA_DO_CORTE);
    voz.fonte.stop(voz.fim + SAIDA_DO_CORTE + 0.002);
  }

  function criarVoz(ctx, destino, id, pad, hora) {
    const fonte = ctx.createBufferSource(), entrada = ctx.createGain(), corte = ctx.createGain(), emVolta = pad.modo === 'volta';
    const tamanho = pad.fim - pad.ini, dura = duracaoDoPad(pad), comeco = pad.inverter ? pad.buffer.duration - pad.fim : pad.ini;
    fonte.buffer = pad.inverter ? somInvertido(pad.buffer) : pad.buffer;
    fonte.playbackRate.value = ritmoDoPad(pad);
    fonte.connect(entrada).connect(corte).connect(destino);
    // Pedaço tirado do meio do som: entra em menos de 1 ms, para não estalar nem amaciar o ataque.
    entrada.gain.setValueAtTime(comeco > 0 ? 0 : pad.vol, hora);
    if (comeco > 0) entrada.gain.linearRampToValueAtTime(pad.vol, hora + 0.0008);
    if (emVolta) {
      Object.assign(fonte, { loop: true, loopStart: comeco, loopEnd: comeco + tamanho });
      fonte.start(hora, comeco);
    } else {
      entrada.gain.setValueAtTime(pad.vol, hora + dura - Math.min(0.004, dura / 4)); entrada.gain.linearRampToValueAtTime(0, hora + dura);
      fonte.start(hora, comeco, tamanho);
    }
    return { id, grupo: pad.grupo, ini: hora, fim: emVolta ? Infinity : hora + dura, fonte, corte };
  }

  /**
   * O mesmo tocador serve ao vivo e para gerar o WAV, então os dois soam iguais.
   * tocar(id, pad, hora, segundos): "segundos" é quanto o pad ficou apertado; null = até soltar. O modo "toque" ignora.
   * @param {BaseAudioContext} ctx @param {AudioNode} destino
   */
  function criarTocador(ctx, destino) {
    let vozes = [];
    function tocar(id, pad, hora, segundos = null) {
      vozes = vozes.filter((v) => v.fim > hora - 1);
      const nova = criarVoz(ctx, destino, id, pad, hora);
      // O último pad do grupo cala os outros. O mesmo pad também cala a si próprio.
      for (const outra of vozes.filter((v) => v.id === id || (pad.grupo && v.grupo === pad.grupo))) {
        if (outra.ini <= hora) calarVoz(outra, hora); else calarVoz(nova, outra.ini);
      }
      if (segundos !== null && pad.modo !== 'toque') calarVoz(nova, hora + segundos);
      vozes.push(nova);
      return nova;
    }
    return { tocar, calar: calarVoz, pararTudo: (hora) => vozes.forEach((v) => calarVoz(v, hora)), ativas: (hora) => vozes.filter((v) => v.ini <= hora && v.fim > hora) };
  }

  // ---------- Tempo ----------
  /**
   * Leva um tempo para o ponto mais perto da grade, já com o balanço (o segundo de cada par atrasa).
   * @param {number} bruto em batidas @param {number} grade em batidas; 0 = livre @param {number} balanco de 50 (reto) a 75 @returns {number}
   */
  function encaixarNoTempo(bruto, grade, balanco) {
    if (!grade) return bruto;
    const ehTercina = Math.abs(grade - 1 / 3) < 1e-9, atraso = ehTercina ? 0 : 2 * grade * balanco / 100 - grade, perto = Math.round(bruto / grade);
    const pontos = [perto - 1, perto, perto + 1].filter((k) => k >= 0).map((k) => k * grade + (k % 2 ? atraso : 0));
    return pontos.reduce((a, b) => (Math.abs(b - bruto) < Math.abs(a - bruto) - 1e-9 ? b : a));
  }

  /**
   * Golpes no lugar certo e em ordem, sem dois do mesmo pad no mesmo ponto (fica o mais longo).
   * @param {Golpe[]} golpes @param {(Pad|null)[]} pads @param {{ batidas: number, grade: number, balanco: number }} tempo @returns {GolpeEncaixado[]}
   */
  function montarSequencia(golpes, pads, { batidas, grade, balanco }) {
    const porLugar = new Map();
    for (const g of golpes) {
      if (g.bruto >= batidas || !pads[g.pad]) continue;
      const pos = encaixarNoTempo(g.bruto, grade, balanco) % batidas, dur = Math.min(g.dur, batidas - pos), lugar = g.pad + ':' + pos.toFixed(4);
      if (!porLugar.has(lugar) || porLugar.get(lugar).dur < dur) porLugar.set(lugar, { pad: g.pad, pos, dur, desde: g.desde });
    }
    return [...porLugar.values()].sort((a, b) => a.pos - b.pos);
  }

  // ---------- Arquivos ----------
  const canaisDe = (buffer) => Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
  function semEstourar(canais) {
    let pico = 0;
    for (const canal of canais) for (const v of canal) pico = Math.max(pico, Math.abs(v));
    return pico > 0.98 ? canais.map((canal) => canal.map((v) => v * 0.98 / pico)) : canais;
  }

  /**
   * Faz duas voltas e guarda a segunda: o fim de um som longo entra no começo, como ao ouvir em volta.
   * @param {GolpeEncaixado[]} sequencia @param {(Pad|null)[]} pads @param {number} batidas @param {number} bpm @returns {Promise<Float32Array[]>} estéreo, 48 kHz
   */
  async function renderizarSequencia(sequencia, pads, batidas, bpm) {
    const seg = 60 / bpm, tamanho = Math.round(batidas * seg * TAXA), ctx = new OfflineAudioContext(2, tamanho * 2, TAXA), tocador = criarTocador(ctx, ctx.destination);
    for (const volta of [0, 1]) for (const g of sequencia) tocador.tocar(g.pad, pads[g.pad], volta * tamanho / TAXA + g.pos * seg, g.dur * seg);
    return semEstourar(canaisDe(await ctx.startRendering()).map((canal) => canal.slice(tamanho)));
  }
  /** O pad inteiro, com volume, afinação e inversão aplicados. @param {Pad} pad @returns {Promise<Float32Array[]>} */
  async function renderizarPad(pad) {
    const ctx = new OfflineAudioContext(pad.buffer.numberOfChannels, Math.max(1, Math.ceil(duracaoDoPad(pad) * TAXA)), TAXA);
    criarTocador(ctx, ctx.destination).tocar(0, { ...pad, modo: 'toque' }, 0);
    return semEstourar(canaisDe(await ctx.startRendering()));
  }
  /** Notas para Som.fazerMidi: o pad A1 é a nota 36, o A2 a 37, e assim por diante. @param {GolpeEncaixado[]} sequencia @param {(Pad|null)[]} pads @param {number} batidas @param {number} bpm */
  function notasDaSequencia(sequencia, pads, batidas, bpm) {
    const seg = 60 / bpm;
    return sequencia.map((g) => {
      const dur = pads[g.pad].modo === 'toque' ? Math.min(0.25, batidas - g.pos) : g.dur;
      return { inicio: g.pos * seg, fim: (g.pos + dur) * seg, midi: NOTA_DO_PAD_1 + g.pad, forca: 1 };
    });
  }

  // ---------- Kits ----------
  const LUGARES = ['bumbo', 'caixa', 'chimbal', 'aberto', 'bumbo', 'caixa', 'palma', 'perc', 'grave808', 'prato', 'chimbal', 'perc'];
  // As peças principais ficam sempre no mesmo pad; o resto do kit preenche o que sobrar.
  function ordenarKit(pecas) {
    const filas = new Map(Object.entries(pecas).map(([peca, sons]) => [peca, sons.map((som) => ({ ...som, peca }))])), ordem = [];
    for (const peca of LUGARES) if (filas.get(peca)?.length) ordem.push(filas.get(peca).shift());
    while (ordem.length < 16 && [...filas.values()].some((f) => f.length)) for (const f of filas.values()) if (f.length) ordem.push(f.shift());
    return ordem.slice(0, 16);
  }
  function buscarKit(id) {
    if (window.KITS && window.KITS[id]) return Promise.resolve(window.KITS[id]);
    return new Promise((ok, falha) => {
      const script = document.createElement('script');
      script.src = 'kits/' + id + '.js';
      script.onload = () => ok(window.KITS[id]); script.onerror = () => falha(new Error(`esperava o arquivo kits/${id}.js e ele não abriu.`));
      document.head.append(script);
    });
  }
  /** Até 16 pads com os sons de um kit de kits/lista.js. @param {string} id @returns {Promise<{ nome: string, pads: Pad[] }>} */
  async function abrirKit(id) {
    const kit = await buscarKit(id);
    const pads = await Promise.all(ordenarKit(kit.pecas).map(async (som) => {
      const buffer = await abrirAudio(Uint8Array.from(atob(som.som), (letra) => letra.charCodeAt(0)).buffer);
      return novoPad(som.nome, buffer, { grupo: som.peca === 'chimbal' || som.peca === 'aberto' ? 1 : 0 }); // chimbal fechado cala o aberto
    }));
    return { nome: kit.nome, pads };
  }

  return { TAXA, novoPad, ritmoDoPad, duracaoDoPad, abrirAudio, criarTocador, encaixarNoTempo, montarSequencia, renderizarSequencia, renderizarPad, notasDaSequencia, ordenarKit, abrirKit };
})();
