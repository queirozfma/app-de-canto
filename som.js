// Contas de som do app e do Estúdio: mudar tom e velocidade, tirar notas e batidas da voz, coro, instrumentos, MIDI e WAV.
// Usa motor.js. Não mexe na tela nem abre o microfone.
(function (raiz) {
  'use strict';
  const M = raiz.Motor;
  const respirar = () => new Promise((r) => setTimeout(r));

  // ---------- Tom e velocidade ----------
  // Estica o som sem mudar o tom (método WSOLA): cola janelas de 60 ms, escolhendo o encaixe mais parecido com o que vinha tocando.
  async function esticar(canais, fator, taxa, progresso) {
    const n = canais[0].length, total = Math.round(n * fator);
    const salto = Math.round(taxa * 0.03), janela = salto * 2, busca = Math.round(taxa * 0.01), D = 6;
    const curto = new Float32Array(Math.floor(n / D)); // cópia leve, só para procurar o encaixe
    for (let i = 0; i < curto.length; i++) for (const c of canais) for (let k = 0; k < D; k++) curto[i] += c[i * D + k];
    const saida = canais.map(() => new Float32Array(total + janela));
    const forma = Float32Array.from({ length: janela }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / janela));
    const semelhanca = (dado, a, b, tam) => {
      let ab = 0, bb = 1e-9;
      for (let i = 0; i < tam; i++) { const y = dado[b + i] || 0; ab += (dado[a + i] || 0) * y; bb += y * y; }
      return ab / Math.sqrt(bb);
    };
    let antes = 0;
    for (let q = 0; q * salto < total; q++) {
      const ideal = Math.round(q * salto / fator);
      let pos = ideal;
      if (q > 0) {
        const alvo = Math.floor((antes + salto) / D), tam = Math.floor(salto / D);
        let melhor = -Infinity;
        for (let d = -Math.floor(busca / D); d <= busca / D; d++) {
          const p = Math.floor(ideal / D) + d;
          if (p < 0) continue;
          const v = semelhanca(curto, alvo, p, tam);
          if (v > melhor) { melhor = v; pos = p * D; }
        }
        const meio = pos;
        melhor = -Infinity;
        for (let p = Math.max(0, meio - D); p <= meio + D; p++) {
          const v = semelhanca(canais[0], antes + salto, p, salto >> 1);
          if (v > melhor) { melhor = v; pos = p; }
        }
      }
      canais.forEach((c, k) => {
        const s = saida[k], base = q * salto;
        for (let i = 0; i < janela && base + i < s.length; i++) s[base + i] += (c[pos + i] || 0) * (q === 0 && i < salto ? 1 : forma[i]);
      });
      antes = pos;
      if (q % 200 === 199) { if (progresso) progresso(q * salto / total); await respirar(); }
    }
    return saida.map((s) => s.subarray(0, total));
  }

  // Corta de "ini" a "fim" (segundos) e prepara para tocar com playbackRate = 2^(tom/12). Assim o tom muda e a velocidade fica em "vel".
  async function prepararTrecho(buffer, ini, fim, tom, vel, progresso) {
    const taxa = buffer.sampleRate, a = Math.max(0, Math.round(ini * taxa)), b = Math.min(buffer.length, Math.round(fim * taxa));
    let canais = Array.from({ length: buffer.numberOfChannels }, (_, k) => buffer.getChannelData(k).subarray(a, b));
    const fator = 2 ** (tom / 12) / vel;
    if (Math.abs(fator - 1) > 1e-6) canais = await esticar(canais, fator, taxa, progresso);
    const novo = new AudioBuffer({ numberOfChannels: canais.length, length: canais[0].length, sampleRate: taxa });
    canais.forEach((c, k) => novo.copyToChannel(c, k));
    return novo;
  }

  function transpor(melodia, tom) {
    if (!tom) return melodia;
    const nova = (n) => ({ ...n, midi: n.midi + tom });
    const frases = melodia.frases.map((f) => ({ ...f, notas: f.notas.map(nova) }));
    const escala = melodia.escala && { ...melodia.escala, notas: new Set([...melodia.escala.notas].map((n) => M.resto12(n + tom))) };
    return { ...melodia, frases, notas: frases.flatMap((f) => f.notas), ...(escala ? { escala } : {}) };
  }

  // ---------- Gravar na memória ----------
  // Guarda cada bloco com a hora em que entrou, para depois recortar pelo relógio do áudio.
  function criarGravador(ctx, fonte) {
    const N = 4096, no = ctx.createScriptProcessor(N, 1, 1), blocos = [];
    no.onaudioprocess = (e) => blocos.push([Math.round(e.playbackTime * ctx.sampleRate) - 2 * N, e.inputBuffer.getChannelData(0).slice()]);
    fonte.connect(no);
    no.connect(ctx.destination); // a saída é silêncio; sem esta ligação o navegador não chama a função
    return {
      parar() { no.onaudioprocess = null; fonte.disconnect(no); no.disconnect(); },
      ate: () => (blocos.length ? (blocos[blocos.length - 1][0] + N) / ctx.sampleRate : 0),
      trecho(t0, duracao) {
        const ini = Math.round(t0 * ctx.sampleRate), x = new Float32Array(Math.max(0, Math.round(duracao * ctx.sampleRate)));
        for (const [q, dado] of blocos) for (let i = Math.max(0, ini - q); i < N && q + i - ini < x.length; i++) x[q + i - ini] = dado[i];
        return x;
      },
    };
  }

  // ---------- Voz vira notas ----------
  const PASSO = 0.01;
  /**
   * Altura e força do som a cada 10 ms.
   * @param {Float32Array} x
   * @param {number} taxa amostras por segundo
   * @param {{min: number, max: number}} [faixa] alcance em Hz de quem toca; a flauta passa do limite da voz
   * @returns {Promise<{midi: (number|null)[], forca: number[], curta: number[]}>}
   */
  async function lerAlturas(x, taxa, faixa = M.TOCADORES.voz) {
    const r = Math.max(1, Math.round(taxa / 24000)), tx = taxa / r, y = new Float32Array(Math.floor(x.length / r));
    for (let i = 0; i < y.length; i++) { for (let k = 0; k < r; k++) y[i] += x[i * r + k]; y[i] /= r; }
    const crua = [], forca = [], curta = [];
    for (let q = 0; q * PASSO * tx < y.length; q++) {
      const b = new Float32Array(1024), c = Math.round(q * PASSO * tx) - 512;
      for (let i = 0; i < 1024; i++) b[i] = y[c + i] || 0;
      forca.push(M.volume(b));
      curta.push(M.volume(b.subarray(332, 692))); // 15 ms: percebe a consoante entre duas notas iguais
      crua.push(M.detectarNota(b, tx, faixa));
      if (q % 100 === 99) await respirar();
    }
    const midi = crua.map((m, i) => {
      if (m === null) return null;
      const perto = crua.slice(Math.max(0, i - 2), i + 3).filter((v) => v !== null);
      return perto.length < 3 ? null : M.mediana(perto);
    });
    return { midi, forca, curta };
  }

  // Corta a voz em notas: silêncio, mudança de altura que se mantém, ou a mesma nota atacada de novo.
  function cortarNotas({ midi, forca, curta = forca }) {
    const pico = Math.max(...forca, 1e-9), notas = [];
    let ini = -1;
    const fechar = (fim) => {
      if (ini >= 0 && fim - ini >= 7) {
        const m = midi.slice(ini, fim).filter((v) => v !== null);
        notas.push({ inicio: ini * PASSO, fim: fim * PASSO, altura: M.mediana(m), forca: Math.min(1, Math.max(...forca.slice(ini, fim)) / pico) });
      }
      ini = -1;
    };
    for (let i = 0; i < midi.length; i++) {
      if (midi[i] === null || forca[i] < pico * 0.06) {
        if (ini >= 0 && midi.slice(i, i + 4).every((v) => v === null || v === undefined)) fechar(i);
        else if (forca[i] < pico * 0.06) fechar(i);
        continue;
      }
      if (ini < 0) { ini = i; continue; }
      const atual = M.mediana(midi.slice(Math.max(ini, i - 15), i).filter((v) => v !== null).concat(midi[i]));
      const frente = midi.slice(i, i + 5);
      const mudou = i - ini >= 5 && frente.length === 5 && frente.every((v) => v !== null && Math.abs(v - atual) > 0.65);
      const vale = Math.min(...curta.slice(Math.max(ini, i - 6), i + 1)), antes = Math.max(...curta.slice(Math.max(ini, i - 20), Math.max(ini, i - 5) + 1));
      const deNovo = i - ini >= 10 && vale < antes * 0.45 && curta[i] > vale * 1.8;
      if (mudou || deNovo) { fechar(i); ini = i; }
    }
    fechar(midi.length);
    // Quanto a pessoa cantou acima ou abaixo da afinação do piano, no geral.
    let cx = 0, cy = 0;
    for (const n of notas) { const p = n.fim - n.inicio; cx += p * Math.cos(2 * Math.PI * n.altura); cy += p * Math.sin(2 * Math.PI * n.altura); }
    const afina = notas.length ? Math.atan2(cy, cx) / (2 * Math.PI) : 0;
    for (const n of notas) n.midi = Math.round(n.altura - afina);
    return { notas, afina };
  }

  function escalaDasNotas(notas) {
    if (!notas.length) return null;
    const croma = new Array(12).fill(0);
    for (const n of notas) croma[M.resto12(n.midi)] += n.fim - n.inicio;
    return M.escolherEscala(croma);
  }
  const noTom = (midi, escala) => {
    for (let d = 0; d < 7; d++) for (const m of [midi - d, midi + d]) if (escala.has(M.resto12(m))) return m;
    return midi;
  };
  // Anda "passos" notas dentro da escala. 2 = terça, 4 = quinta.
  function grau(midi, passos, escala) {
    let m = noTom(midi, escala);
    for (let k = Math.abs(passos); k > 0;) { m += Math.sign(passos); if (escala.has(M.resto12(m))) k--; }
    return m;
  }

  // Leva cada começo para a grade. Se duas notas caem no mesmo ponto, fica a mais longa.
  function encaixar(notas, grade, duracao) {
    const prontas = [];
    for (const n of notas) {
      let ini = grade ? Math.round(n.inicio / grade) * grade : Math.max(0, n.inicio);
      if (ini >= duracao - 1e-6) ini = 0;
      const novo = { ...n, inicio: ini, fim: Math.min(duracao, ini + Math.max(0.07, n.fim - Math.max(0, n.inicio))) };
      const igual = prontas.findIndex((p) => Math.abs(p.inicio - ini) < 1e-6);
      if (igual < 0) prontas.push(novo);
      else if (novo.fim > prontas[igual].fim) prontas[igual] = novo;
    }
    prontas.sort((a, b) => a.inicio - b.inicio);
    prontas.forEach((n, i) => { if (prontas[i + 1]) n.fim = Math.min(n.fim, prontas[i + 1].inicio); });
    return prontas;
  }

  // ---------- Beatbox vira bateria ----------
  const PECAS = ['bumbo', 'caixa', 'chimbal'];
  function acharBatidas(x, taxa) {
    const N = 1024, salto = Math.round(taxa * 0.005), fluxo = [];
    let antes = null;
    for (let i = 0; i + N <= x.length; i += salto) {
      const e = espectro(x, i, N);
      let s = 0;
      if (antes) for (let k = 1; k < e.length; k++) s += Math.max(0, e[k] - antes[k]);
      fluxo.push(s);
      antes = e;
    }
    const maior = Math.max(...fluxo, 0), golpes = [];
    if (maior < 0.5) return golpes; // só silêncio ou chiado baixo
    let ultimo = -99;
    for (let i = 1; i < fluxo.length - 1; i++) {
      const volta = fluxo.slice(Math.max(0, i - 12), i + 13);
      if (fluxo[i] < maior * 0.12 || fluxo[i] < Math.max(...volta.slice(Math.max(0, Math.min(12, i) - 6), 19)) || fluxo[i] < 2.5 * M.mediana(volta) || i - ultimo < 16) continue;
      ultimo = i;
      const t = Math.max(0, i * salto + N / 2 - Math.round(taxa * 0.004)), e = espectro(x, t, 2048), hz = taxa / 2048;
      let grave = 0, agudo = 0, tudo = 1e-12, forca = 0;
      for (let k = 1; k < e.length; k++) { const p = e[k] * e[k], f = k * hz; tudo += p; if (f < 350) grave += p; if (f > 4500) agudo += p; }
      for (let k = t; k < Math.min(x.length, t + 2048); k++) forca = Math.max(forca, Math.abs(x[k]));
      golpes.push({ inicio: t / taxa, peca: agudo / tudo > 0.55 ? 'chimbal' : grave / tudo > 0.6 ? 'bumbo' : 'caixa', forca });
    }
    const pico = Math.max(...golpes.map((g) => g.forca), 1e-9);
    return golpes.map((g) => ({ ...g, forca: Math.max(0.35, g.forca / pico) }));
  }
  function espectro(x, ini, N) {
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let i = 0; i < N; i++) re[i] = (x[ini + i] || 0) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
    M.fft(re, im);
    return Float64Array.from({ length: N / 2 }, (_, k) => Math.hypot(re[k], im[k]));
  }
  function encaixarGolpes(golpes, grade, duracao) {
    const vistos = new Map();
    for (const g of golpes) {
      let ini = grade ? Math.round(g.inicio / grade) * grade : Math.max(0, g.inicio);
      if (ini >= duracao - 1e-6) ini = 0;
      const chave = g.peca + ini.toFixed(4);
      if (!vistos.has(chave) || vistos.get(chave).forca < g.forca) vistos.set(chave, { ...g, inicio: ini });
    }
    return [...vistos.values()].sort((a, b) => a.inicio - b.inicio);
  }

  // ---------- Coro ----------
  // Muda a altura da própria voz sem deixar com som de esquilo (método PSOLA): recorta cada vibração e recoloca mais junto ou mais longe.
  // "mudar" recebe o tempo em segundos e devolve quantos semitons subir ou descer.
  function mudarVoz(x, taxa, midi, mudar) {
    const marcas = [], solto = Math.round(taxa * 0.005);
    const notaEm = (i) => midi[Math.min(midi.length - 1, Math.max(0, Math.round(i / taxa / PASSO)))];
    for (let i = 0; i < x.length;) {
      const m = notaEm(i);
      if (m === null || m === undefined) { marcas.push({ i, p: solto, voz: false }); i += solto; continue; }
      const p = Math.round(taxa / M.midiParaHz(m)), antes = marcas[marcas.length - 1];
      const folga = antes && antes.voz ? Math.round(p * 0.2) : Math.round(p / 2);
      let melhor = i, alto = -Infinity;
      for (let k = Math.max(0, i - folga); k <= i + folga && k < x.length; k++) if (x[k] > alto) { alto = x[k]; melhor = k; }
      if (antes && melhor <= antes.i) melhor = antes.i + 1;
      marcas.push({ i: melhor, p, voz: true });
      i = melhor + p;
    }
    const y = new Float32Array(x.length), peso = new Float32Array(x.length);
    let j = 0;
    for (let t = 0; t < x.length && marcas.length;) {
      while (j + 1 < marcas.length && Math.abs(marcas[j + 1].i - t) <= Math.abs(marcas[j].i - t)) j++;
      const { i, p, voz } = marcas[j], c = Math.round(t);
      for (let k = -p; k <= p; k++) {
        if (c + k < 0 || c + k >= y.length || i + k < 0 || i + k >= x.length) continue;
        const w = 0.5 + 0.5 * Math.cos(Math.PI * k / p);
        y[c + k] += w * x[i + k];
        peso[c + k] += w;
      }
      t += voz ? p / 2 ** (mudar(t / taxa) / 12) : p;
    }
    let ex = 0, ey = 1e-12;
    for (let i = 0; i < y.length; i++) { if (peso[i] > 1) y[i] /= peso[i]; ex += x[i] * x[i]; ey += y[i] * y[i]; }
    const ganho = Math.min(3, Math.sqrt(ex / ey)); // mesma força da voz original
    return y.map((v) => v * ganho);
  }

  // ---------- Instrumentos, todos criados por conta ----------
  // ondas: [forma, multiplicador da frequência, volume, desafinação em centésimos]. "meio" leva a voz para a região do instrumento.
  const INSTRUMENTOS = {
    sintetizador: { nome: 'Sintetizador', gm: 81, ondas: [['sawtooth', 1, 0.22, -7], ['sawtooth', 1, 0.22, 7]], filtro: 3200, ataque: 0.01, solta: 0.1 },
    baixo: { nome: 'Baixo', gm: 33, ondas: [['sawtooth', 1, 0.35, 0], ['sine', 1, 0.5, 0]], filtro: 650, ataque: 0.008, solta: 0.07, meio: 40 },
    808: { nome: '808', gm: 38, ondas: [['sine', 1, 0.75, 0], ['sine', 2, 0.12, 0]], filtro: 2500, ataque: 0.004, solta: 0.25, meio: 34, queda: true },
    flauta: { nome: 'Flauta', gm: 73, ondas: [['sine', 1, 0.45, 0], ['sine', 2, 0.07, 0], ['sine', 3, 0.025, 0]], filtro: 6000, ataque: 0.05, solta: 0.09, meio: 74, vibrato: 14 },
    cordas: { nome: 'Cordas', gm: 48, ondas: [['sawtooth', 1, 0.13, -9], ['sawtooth', 1, 0.13, 0], ['sawtooth', 1, 0.13, 9]], filtro: 2200, ataque: 0.15, solta: 0.35, vibrato: 6 },
    orgao: { nome: 'Órgão', gm: 16, ondas: [['sine', 1, 0.28, 0], ['sine', 2, 0.18, 0], ['sine', 3, 0.1, 0], ['sine', 4, 0.07, 0]], filtro: 8000, ataque: 0.008, solta: 0.05 },
    piano: { nome: 'Piano elétrico', gm: 4, dedilhado: true },
    violao: { nome: 'Violão', gm: 24, dedilhado: true, meio: 55 },
  };

  // Liga as ondas de um instrumento. Serve para uma nota só e para o modo ao vivo, em que a altura vai mudando.
  function montarOndas(ctx, destino, inst, hz, t) {
    const r = INSTRUMENTOS[inst], filtro = ctx.createBiquadFilter(), g = ctx.createGain();
    filtro.type = 'lowpass'; filtro.frequency.value = r.filtro;
    g.gain.setValueAtTime(0, t);
    filtro.connect(g).connect(destino);
    const oscs = r.ondas.map(([forma, mult, vol, cent]) => {
      const o = ctx.createOscillator(), v = ctx.createGain();
      o.type = forma; o.frequency.setValueAtTime(hz * mult, t); o.detune.value = cent; v.gain.value = vol;
      o.connect(v).connect(filtro); o.start(t);
      return { o, mult };
    });
    if (r.vibrato) {
      const lfo = ctx.createOscillator(), prof = ctx.createGain();
      lfo.frequency.value = 5.2;
      prof.gain.setValueAtTime(0, t); prof.gain.linearRampToValueAtTime(r.vibrato, t + 0.5);
      lfo.connect(prof); for (const { o } of oscs) prof.connect(o.detune);
      lfo.start(t); oscs.push({ o: lfo, mult: 0 });
    }
    return { g, oscs, parar: (fim) => oscs.forEach(({ o }) => o.stop(fim)) };
  }

  function tocarNota(ctx, destino, inst, midi, t, duracao, forca = 1, amostra = null) {
    if (amostra) { // som de kit com nota conhecida: toca mais rápido ou mais devagar para mudar a altura
      const f = ctx.createBufferSource(), g = ctx.createGain();
      f.buffer = amostra.buffer; f.playbackRate.value = 2 ** ((midi - amostra.nota) / 12);
      g.gain.setValueAtTime(0.85 * forca, t); g.gain.setTargetAtTime(0, t + duracao, 0.05);
      f.connect(g).connect(destino); f.start(t); f.stop(t + duracao + 0.4);
      return;
    }
    const r = INSTRUMENTOS[inst], hz = M.midiParaHz(midi);
    if (inst === 'violao') {
      const f = ctx.createBufferSource(), g = ctx.createGain();
      f.buffer = corda(hz, ctx.sampleRate);
      g.gain.setValueAtTime(0.55 * forca, t); g.gain.setTargetAtTime(0, t + duracao, 0.08);
      f.connect(g).connect(destino); f.start(t); f.stop(t + duracao + 0.5);
      return;
    }
    if (inst === 'piano') { // uma onda balançando a outra, como nos pianos elétricos digitais
      const a = ctx.createOscillator(), b = ctx.createOscillator(), prof = ctx.createGain(), g = ctx.createGain(), fim = t + duracao;
      a.frequency.value = hz; b.frequency.value = hz * 14; prof.gain.setValueAtTime(hz * 1.2 * forca, t); prof.gain.exponentialRampToValueAtTime(1, t + 0.25);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.45 * forca, t + 0.004); g.gain.setTargetAtTime(0, t + 0.01, 0.7); g.gain.setTargetAtTime(0, fim, 0.06);
      b.connect(prof).connect(a.frequency); a.connect(g).connect(destino);
      a.start(t); b.start(t); a.stop(fim + 0.4); b.stop(fim + 0.4);
      return;
    }
    const { g, oscs, parar } = montarOndas(ctx, destino, inst, hz, t), fim = Math.max(t + r.ataque, t + duracao);
    g.gain.linearRampToValueAtTime(forca, t + r.ataque);
    if (r.queda) {
      for (const { o, mult } of oscs) if (mult) { o.frequency.setValueAtTime(hz * mult * 2.5, t); o.frequency.exponentialRampToValueAtTime(hz * mult, t + 0.05); }
      g.gain.setTargetAtTime(forca * 0.5, t + 0.05, 0.4);
    }
    g.gain.setTargetAtTime(0, fim, r.solta / 3);
    parar(fim + r.solta * 2);
  }

  // Corda dedilhada (Karplus-Strong): um chiado curto que vai se repetindo e amaciando.
  const cordas = new Map();
  function corda(hz, taxa) {
    const chave = Math.round(hz * 100) + ':' + taxa;
    if (!cordas.has(chave)) {
      const volta = taxa / hz - 0.5, x = new Float32Array(Math.round(taxa * 2.5)), n = Math.floor(volta), resto = volta - n;
      let semente = 7, liso = 0;
      for (let i = 0; i < n; i++) { semente = (semente * 16807) % 2147483647; liso = 0.5 * liso + 0.5 * (semente / 1073741823.5 - 1); x[i] = liso; }
      const em = (i) => (i < 0 ? 0 : x[i]);
      for (let i = n; i < x.length; i++) {
        const a = em(i - n) * (1 - resto) + em(i - n - 1) * resto, b = em(i - n - 1) * (1 - resto) + em(i - n - 2) * resto;
        x[i] = 0.4985 * (a + b);
      }
      const b = new AudioBuffer({ numberOfChannels: 1, length: x.length, sampleRate: taxa });
      b.copyToChannel(x, 0);
      cordas.set(chave, b);
    }
    return cordas.get(chave);
  }

  let chiado = null;
  function tocarPeca(ctx, destino, peca, t, forca = 1, amostra = null) {
    const g = ctx.createGain();
    g.connect(destino);
    if (amostra) { const f = ctx.createBufferSource(); f.buffer = amostra; g.gain.value = 0.9 * forca; f.connect(g); f.start(t); return; }
    if (peca !== 'chimbal') { // corpo do tambor
      const o = ctx.createOscillator(), [alto, baixo, tempo, vol] = peca === 'bumbo' ? [160, 48, 0.32, 0.95] : [240, 180, 0.12, 0.4];
      const go = ctx.createGain();
      o.frequency.setValueAtTime(alto, t); o.frequency.exponentialRampToValueAtTime(baixo, t + 0.08);
      go.gain.setValueAtTime(vol * forca, t); go.gain.exponentialRampToValueAtTime(0.001, t + tempo);
      o.connect(go).connect(g); o.start(t); o.stop(t + tempo + 0.02);
    }
    if (peca !== 'bumbo') {
      if (!chiado || chiado.sampleRate !== ctx.sampleRate) {
        chiado = new AudioBuffer({ numberOfChannels: 1, length: ctx.sampleRate / 2, sampleRate: ctx.sampleRate });
        const d = chiado.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      const f = ctx.createBufferSource(), h = ctx.createBiquadFilter(), gn = ctx.createGain(), [corte, tempo, vol] = peca === 'caixa' ? [1200, 0.18, 0.5] : [7500, 0.06, 0.35];
      f.buffer = chiado; h.type = 'highpass'; h.frequency.value = corte;
      gn.gain.setValueAtTime(vol * forca, t); gn.gain.exponentialRampToValueAtTime(0.001, t + tempo);
      f.connect(h).connect(gn).connect(g); f.start(t); f.stop(t + tempo + 0.02);
    }
  }

  // Toca a voz como instrumento na hora: chame nota() enquanto houver voz e calar() no silêncio.
  function criarAoVivo(ctx, destino, inst) {
    const r = INSTRUMENTOS[inst];
    let atual = null;
    if (r.dedilhado) return {
      nota(midi, forca) { if (midi !== atual) { atual = midi; tocarNota(ctx, destino, inst, midi, ctx.currentTime, 0.9, forca); } },
      calar() { atual = null; }, fim() {},
    };
    const { g, oscs, parar } = montarOndas(ctx, destino, inst, 220, ctx.currentTime);
    return {
      nota(midi, forca) {
        const t = ctx.currentTime;
        if (midi !== atual) for (const { o, mult } of oscs) if (mult) o.frequency.setTargetAtTime(M.midiParaHz(midi) * mult, t, atual === null ? 0.001 : 0.012);
        g.gain.setTargetAtTime(forca, t, Math.min(0.04, r.ataque + 0.004));
        atual = midi;
      },
      calar() { if (atual !== null) g.gain.setTargetAtTime(0, ctx.currentTime, r.solta / 3); atual = null; },
      fim() { g.gain.setTargetAtTime(0, ctx.currentTime, 0.02); parar(ctx.currentTime + 0.2); },
    };
  }

  // ---------- Arquivos ----------
  // faixas: [{ nome, canal, gm, notas: [{ inicio, fim, midi, forca }] }], tempos em segundos.
  function fazerMidi(faixas, bpm) {
    const TPQ = 480, tique = (s) => Math.max(0, Math.round(s * bpm / 60 * TPQ));
    const variavel = (n) => { const b = [n & 127]; while ((n >>= 7) > 0) b.unshift((n & 127) | 128); return b; };
    const n32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
    const letras = (s) => [...new TextEncoder().encode(s)];
    const trilha = (ev) => { const corpo = [...ev, 0, 0xff, 0x2f, 0]; return [...letras('MTrk'), ...n32(corpo.length), ...corpo]; };
    const us = Math.round(60e6 / bpm);
    const partes = [trilha([0, 0xff, 0x51, 3, (us >> 16) & 255, (us >> 8) & 255, us & 255, 0, 0xff, 0x58, 4, 4, 2, 24, 8])];
    for (const f of faixas) {
      const nome = letras(f.nome), ev = [0, 0xff, 3, ...variavel(nome.length), ...nome];
      if (f.canal !== 9) ev.push(0, 0xc0 | f.canal, f.gm);
      const marcas = f.notas.flatMap((n) => {
        const a = tique(n.inicio), b = Math.max(a + 1, tique(n.fim));
        return [[a, 1, n.midi, Math.max(1, Math.min(127, Math.round(127 * (0.4 + 0.6 * n.forca))))], [b, 0, n.midi, 0]];
      }).sort((x, y) => x[0] - y[0] || x[1] - y[1]);
      let antes = 0;
      for (const [t, liga, nota, vel] of marcas) { ev.push(...variavel(t - antes), (liga ? 0x90 : 0x80) | f.canal, nota, vel); antes = t; }
      partes.push(trilha(ev));
    }
    return new Uint8Array([...letras('MThd'), 0, 0, 0, 6, 0, 1, 0, partes.length, TPQ >> 8, TPQ & 255, ...partes.flat()]);
  }

  function fazerWav(canais, taxa) {
    const n = canais[0].length, c = canais.length, d = new DataView(new ArrayBuffer(44 + n * c * 2));
    const txt = (p, s) => { for (let i = 0; i < s.length; i++) d.setUint8(p + i, s.charCodeAt(i)); };
    txt(0, 'RIFF'); d.setUint32(4, 36 + n * c * 2, true); txt(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, c, true);
    d.setUint32(24, taxa, true); d.setUint32(28, taxa * c * 2, true); d.setUint16(32, c * 2, true); d.setUint16(34, 16, true); txt(36, 'data'); d.setUint32(40, n * c * 2, true);
    for (let i = 0, p = 44; i < n; i++) for (let k = 0; k < c; k++, p += 2) d.setInt16(p, Math.max(-1, Math.min(1, canais[k][i])) * 32767, true);
    return new Uint8Array(d.buffer);
  }

  function baixar(bytes, nome, tipo) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes], { type: tipo }));
    a.download = nome;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }

  raiz.Som = {
    esticar, prepararTrecho, transpor, criarGravador, lerAlturas, cortarNotas, escalaDasNotas, noTom, grau, encaixar,
    PECAS, acharBatidas, encaixarGolpes, mudarVoz, INSTRUMENTOS, tocarNota, tocarPeca, criarAoVivo, fazerMidi, fazerWav, baixar,
  };
})(window);
