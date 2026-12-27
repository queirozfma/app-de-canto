// Desenho das alturas: a voz como foi cantada e como ficou, numa grade de notas.
(function (raiz) {
  'use strict';
  const M = raiz.Motor, A = raiz.Autotune, MARGEM = 46; // espaço dos nomes das notas

  function faixaDeNotas(listas) {
    let min = Infinity, max = -Infinity;
    for (const lista of listas) for (const m of lista) if (m !== null) { min = Math.min(min, m); max = Math.max(max, m); }
    if (min > max) return { min: 55, max: 67 };
    return { min: Math.floor(min) - 1.5, max: Math.ceil(max) + 1.5 };
  }

  function prepararTela(tela) {
    const d = devicePixelRatio || 1, w = tela.clientWidth, h = tela.clientHeight, g = tela.getContext('2d');
    tela.width = Math.round(w * d); tela.height = Math.round(h * d);
    g.setTransform(d, 0, 0, d, 0, 0);
    return { g, w, h };
  }

  function desenharGrade(g, w, h, faixa, escala, y) {
    const cores = raiz.Tema.cores, linha = h / (faixa.max - faixa.min), pular = Math.ceil(13 / linha);
    g.font = '12px Consolas, monospace'; g.textBaseline = 'middle';
    for (let m = Math.ceil(faixa.min); m <= faixa.max; m++) {
      const vale = escala.has(M.resto12(m));
      g.fillStyle = vale ? cores.risco : cores.escura;
      g.fillRect(MARGEM, y(m) - linha / 2 + 0.5, w - MARGEM, linha - 1);
      if (!vale || (pular > 1 && M.resto12(m) % pular)) continue;
      g.fillStyle = cores.apagado;
      g.fillText(M.nomeNota(m) + (Math.floor(m / 12) - 1), 8, y(m));
    }
  }

  function desenharAlturas(g, alturas, x, y, cor, grossura, pontilhada) {
    g.strokeStyle = cor; g.lineWidth = grossura; g.lineCap = g.lineJoin = 'round';
    g.setLineDash(pontilhada ? [1, 4] : []);
    g.beginPath();
    let solta = true;
    alturas.forEach((m, i) => {
      if (m === null) { solta = true; return; }
      if (solta) g.moveTo(x(i), y(m)); else g.lineTo(x(i), y(m));
      solta = false;
    });
    g.stroke();
    g.setLineDash([]);
  }

  /**
   * @param {HTMLCanvasElement} tela
   * @param {{cantadas: Array<number|null>, finais: Array<number|null>, escala: Set<number>}|null} dados um valor a cada 10 ms
   */
  function desenharNotas(tela, dados) {
    const { g, w, h } = prepararTela(tela);
    if (!w || !dados) return;
    const { cantadas, finais, escala } = dados, faixa = faixaDeNotas([cantadas, finais]), cores = raiz.Tema.cores;
    const y = (m) => (faixa.max - m) / (faixa.max - faixa.min) * h, x = (i) => MARGEM + i / cantadas.length * (w - MARGEM);
    desenharGrade(g, w, h, faixa, escala, y);
    desenharAlturas(g, finais, x, y, cores.certa, 4);
    desenharAlturas(g, cantadas, x, y, cores.voz, 1.8);
  }

  // Da posição do clique para o tempo, e do tempo para a posição da agulha. Partes de 0 a 1.
  const parteNoClique = (tela, clienteX) => { const r = tela.getBoundingClientRect(); return Math.max(0, Math.min(1, (clienteX - r.left - MARGEM) / (r.width - MARGEM))); };
  const xDaParte = (tela, parte) => MARGEM + Math.min(1, parte) * (tela.clientWidth - MARGEM);

  Object.assign(A, { desenharNotas, parteNoClique, xDaParte });
})(window);
