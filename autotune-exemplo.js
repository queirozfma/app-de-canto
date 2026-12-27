// Voz desafinada criada pelo PC: serve de exemplo na tela e de prova nos testes, porque a altura certa é conhecida.
(function (raiz) {
  'use strict';
  const M = raiz.Motor;
  // Ressonâncias da boca em cada vogal: [Hz, largura, força].
  const VOGAIS = {
    a: [[750, 110, 1], [1200, 130, 0.6], [2600, 200, 0.25]],
    e: [[480, 90, 1], [1900, 150, 0.45], [2600, 200, 0.3]],
    o: [[480, 90, 1], [880, 110, 0.55], [2500, 200, 0.15]],
  };
  // Melodia própria, em Lá menor: [nota, segundos, erro em semitons, vogal]. null = respiro.
  const MELODIA = [
    [57, 0.45, 0.35, 'a'], [60, 0.45, -0.3, 'e'], [62, 0.35, 0.3, 'o'], [64, 0.9, -0.4, 'a'], null,
    [64, 0.35, 0.25, 'e'], [62, 0.35, -0.35, 'a'], [60, 0.45, 0.4, 'o'], [57, 1, -0.3, 'a'], null,
    [69, 0.45, -0.35, 'a'], [67, 0.35, 0.3, 'e'], [64, 0.45, -0.25, 'o'], [65, 0.35, 0.3, 'a'], [64, 0.9, 0.35, 'e'], null,
    [60, 0.35, -0.4, 'a'], [59, 0.45, 0.3, 'o'], [57, 1.1, -0.35, 'a'],
  ];
  const RESPIRO = 0.55;

  function marcarNotas(melodia) {
    let t = 0.3;
    const notas = [];
    for (const item of melodia) {
      if (!item) { t += RESPIRO; continue; }
      const [midi, duracao, erro, vogal] = item;
      notas.push({ midi, erro, vogal, inicio: t, fim: t + duracao });
      t += duracao;
    }
    return { notas, total: t + 0.4 };
  }

  // Força de cada harmônico: o som da garganta, moldado pela boca.
  function forcaDoHarmonico(hz, vogal) {
    let soma = 0.01;
    for (const [centro, largura, forca] of VOGAIS[vogal]) soma += forca / (1 + ((hz - centro) / largura) ** 2);
    return soma * Math.min(1, 300 / hz) ** 0.5;
  }

  // Escorrega 50 ms de uma nota para a outra e treme um pouco nas longas, como gente.
  function alturaCantada(nota, anterior, t) {
    const dentro = t - nota.inicio, longa = nota.fim - nota.inicio > 0.8;
    const tremor = longa && dentro > 0.3 ? 0.25 * Math.sin(2 * Math.PI * 5.5 * dentro) : 0;
    const alvo = nota.midi + nota.erro;
    if (!anterior || dentro > 0.05) return alvo + tremor;
    return alvo + (anterior.midi + anterior.erro - alvo) * (0.5 + 0.5 * Math.cos(Math.PI * dentro / 0.05));
  }

  function cantarNota(x, taxa, nota, anterior, fases) {
    const ini = Math.round(nota.inicio * taxa), fim = Math.round(nota.fim * taxa);
    let pesos = [];
    for (let i = ini; i < fim; i++) {
      const t = i / taxa, hz = M.midiParaHz(alturaCantada(nota, anterior, t));
      if ((i - ini) % 256 === 0) pesos = fases.map((_, k) => (hz * (k + 1) < 6000 ? forcaDoHarmonico(hz * (k + 1), nota.vogal) : 0));
      const envelope = Math.min(1, (t - nota.inicio) / 0.02 + (anterior ? 0.55 : 0), (nota.fim - t) / 0.03 + (nota.emendada ? 0.55 : 0));
      let soma = 0;
      for (let k = 0; k < fases.length; k++) {
        fases[k] = (fases[k] + hz * (k + 1) / taxa) % 1;
        if (pesos[k]) soma += pesos[k] * Math.sin(2 * Math.PI * fases[k]);
      }
      x[i] += 0.16 * envelope * soma;
    }
  }

  /**
   * @param {number} taxa
   * @param {Array} melodia mesmo formato de MELODIA
   * @returns {{amostras: Float32Array, notas: Array<{midi: number, erro: number, inicio: number, fim: number}>}}
   */
  function criarVozExemplo(taxa, melodia = MELODIA) {
    const { notas, total } = marcarNotas(melodia), x = new Float32Array(Math.round(total * taxa)), fases = new Array(40).fill(0);
    notas.forEach((n, i) => {
      const antes = notas[i - 1], ligada = antes && Math.abs(antes.fim - n.inicio) < 0.001 ? antes : null;
      n.emendada = !!notas[i + 1] && Math.abs(notas[i + 1].inicio - n.fim) < 0.001;
      cantarNota(x, taxa, n, ligada, fases);
    });
    let semente = 7;
    for (let i = 0; i < x.length; i++) { semente = (semente * 16807) % 2147483647; x[i] += 0.0006 * (semente / 1073741823.5 - 1); }
    return { amostras: x, notas };
  }

  raiz.Autotune = Object.assign(raiz.Autotune || {}, { criarVozExemplo });
})(window);
