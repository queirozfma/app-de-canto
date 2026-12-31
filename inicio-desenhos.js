// Desenhos dos botões da tela inicial: cada área é uma peça de estúdio, com volume e luz. Usado por inicio.js.
'use strict';
window.Desenhos = (() => {
  const CORES = window.Tema.cores;
  const RODAPE = 104; // altura reservada para o nome e o texto da porta

  function caixa(g, x, y, w, h, raio) { g.beginPath(); g.roundRect(x, y, w, h, raio); }

  // Escurece (0 a -1) ou clareia (0 a 1) o que já foi pintado no caminho atual, de cima para baixo.
  function relevo(g, y, h, brilho, sombra) {
    const luz = g.createLinearGradient(0, y, 0, y + h);
    luz.addColorStop(0, `rgba(255,255,255,${brilho})`); luz.addColorStop(0.35, 'rgba(255,255,255,0)');
    luz.addColorStop(0.6, 'rgba(0,0,0,0)'); luz.addColorStop(1, `rgba(0,0,0,${sombra})`);
    g.fillStyle = luz; g.fill();
  }

  function comSombra(g, desfoque, descida, pintar) {
    g.save(); g.shadowColor = 'rgba(0,0,0,.65)'; g.shadowBlur = desfoque; g.shadowOffsetY = descida; pintar(); g.restore();
  }

  // Pad ou tecla de borracha. Com "cor", a peça está acesa e espalha luz.
  function tecla(g, x, y, w, h, cor) {
    caixa(g, x, y, w, h, Math.min(w, h) * 0.13);
    g.fillStyle = cor || CORES.linha;
    comSombra(g, 6, 3, () => g.fill());
    if (cor) { g.save(); g.shadowColor = cor; g.shadowBlur = 18; g.fill(); g.restore(); }
    relevo(g, y, h, cor ? 0.38 : 0.16, 0.42);
    caixa(g, x + 0.5, y + 0.5, w - 1, h - 1, Math.min(w, h) * 0.13);
    g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 1; g.stroke();
  }

  // Tela afundada no painel, com reflexo na diagonal.
  function visor(g, x, y, w, h, dentro) {
    caixa(g, x - 7, y - 7, w + 14, h + 14, 8); g.fillStyle = CORES.escura; comSombra(g, 10, 4, () => g.fill()); relevo(g, y - 7, h + 14, 0.12, 0.3);
    g.save(); caixa(g, x, y, w, h, 4); g.fillStyle = CORES.visor; g.fill(); g.clip();
    g.save(); dentro(); g.restore();
    const vidro = g.createLinearGradient(x, y, x + w * 0.6, y + h);
    vidro.addColorStop(0, 'rgba(255,255,255,.10)'); vidro.addColorStop(0.45, 'rgba(255,255,255,.02)'); vidro.addColorStop(0.46, 'rgba(255,255,255,0)');
    g.fillStyle = vidro; g.fillRect(x, y, w, h); g.restore();
  }

  function botaoGiratorio(g, x, y, raio, giro) {
    g.beginPath(); g.arc(x, y, raio + 9, Math.PI * 0.75, Math.PI * (0.75 + 1.5 * giro));
    g.strokeStyle = CORES.certa; g.lineWidth = 4; g.lineCap = 'round'; g.stroke();
    g.beginPath(); g.arc(x, y, raio, 0, 7); g.fillStyle = CORES.linha; comSombra(g, 12, 6, () => g.fill()); relevo(g, y - raio, raio * 2, 0.25, 0.5);
    g.beginPath(); g.arc(x, y, raio * 0.72, 0, 7); g.fillStyle = CORES.painel; g.fill(); relevo(g, y - raio * 0.72, raio * 1.44, 0.22, 0.2);
    const angulo = Math.PI * (0.75 + 1.5 * giro);
    g.beginPath(); g.moveTo(x + Math.cos(angulo) * raio * 0.35, y + Math.sin(angulo) * raio * 0.35); g.lineTo(x + Math.cos(angulo) * raio * 0.9, y + Math.sin(angulo) * raio * 0.9);
    g.strokeStyle = CORES.texto; g.stroke();
  }

  function karaoke(g, w, h) { // visor com as notas da música e a voz passando por cima
    const alt = h - RODAPE - 34, larg = w - 50;
    const notas = [[0.04, 0.68, 0.18], [0.24, 0.5, 0.11], [0.37, 0.28, 0.23], [0.63, 0.56, 0.1], [0.75, 0.38, 0.21]];
    visor(g, 25, 25, larg, alt, () => {
      g.strokeStyle = CORES.risco; g.lineWidth = 1;
      for (let i = 1; i < 16; i++) { g.globalAlpha = i % 4 ? 0.5 : 1; g.beginPath(); g.moveTo(25 + larg * i / 16, 25); g.lineTo(25 + larg * i / 16, 25 + alt); g.stroke(); }
      g.globalAlpha = 1; g.shadowColor = CORES.certa; g.shadowBlur = 12; g.fillStyle = CORES.certa;
      for (const [x, y, l] of notas) { caixa(g, 25 + x * larg, 25 + y * alt, l * larg, 13, 3); g.fill(); }
      g.shadowColor = CORES.voz; g.strokeStyle = CORES.voz; g.lineWidth = 2.5; g.lineJoin = 'round'; g.beginPath();
      for (const [x, y, l] of notas) for (let i = 0; i <= 24; i++) g.lineTo(25 + (x + l * i / 24) * larg, 25 + y * alt + 6 + Math.sin(i * 0.9) * 3 + 9 * Math.exp(-i / 2));
      g.stroke();
    });
  }

  function batalha(g, w, h) { // placar partido ao meio: colunas de luzes para cada jogador
    const alt = h - RODAPE - 34, larg = w - 50, meio = 25 + larg / 2, luzes = 8, passo = (alt - 16) / luzes;
    const lados = [[CORES.voz, [5, 7, 4, 6, 3], 35], [CORES.perto, [4, 5, 7, 3, 6], meio + 30]], casa = (larg / 2 - 40) / 5;
    const coluna = (cor, x, acesas) => {
      for (let k = 0; k < luzes; k++) {
        g.fillStyle = k < acesas ? cor : CORES.risco; g.shadowColor = cor; g.shadowBlur = k < acesas ? 8 : 0;
        g.fillRect(x, 25 + alt - 8 - (k + 1) * passo, casa - 5, passo - 4);
      }
    };
    visor(g, 25, 25, larg, alt, () => {
      for (const [cor, alturas, x0] of lados) alturas.forEach((acesas, i) => coluna(cor, x0 + i * casa, acesas));
      g.shadowBlur = 0; g.fillStyle = CORES.texto; g.font = '800 26px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('VS', meio, 25 + alt / 2);
    });
  }

  function notaNoPapel(g, x, y, cor) {
    g.fillStyle = g.strokeStyle = cor; g.lineWidth = 1.8;
    g.beginPath(); g.ellipse(x, y, 7.5, 5.4, -0.35, 0, 7); g.fill();
    g.beginPath(); g.moveTo(x + 6.6, y - 1); g.lineTo(x + 6.6, y - 38); g.stroke();
  }

  function aulas(g, w, h) { // folhas de partitura na estante; a nota da vez vem marcada
    const larg = w - 90, alt = h - RODAPE - 24, vao = 10;
    for (const [giro, tom] of [[0.022, 0.16], [-0.012, 0]]) {
      g.save(); g.translate(w / 2, 25 + alt / 2); g.rotate(giro);
      g.fillStyle = CORES.texto; comSombra(g, 14, 6, () => g.fillRect(-larg / 2, -alt / 2, larg, alt));
      g.fillStyle = `rgba(0,0,0,${tom})`; g.fillRect(-larg / 2, -alt / 2, larg, alt);
      if (!tom) for (const [linha, desenho] of [[0, [0, 1, 2, 4, 3, 5, 6, 4]], [1, [6, 5, 3, 4, 2, 3, 1, 0]]]) {
        const topo = -alt / 2 + 46 + linha * alt * 0.47;
        g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 1;
        for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(-larg / 2 + 22, topo + i * vao); g.lineTo(larg / 2 - 22, topo + i * vao); g.stroke(); }
        desenho.forEach((grau, i) => notaNoPapel(g, -larg / 2 + 54 + i * (larg - 100) / 7.4, topo + 4 * vao - grau * vao / 2, !linha && i === 3 ? CORES.longe : CORES.visor));
      }
      g.restore();
    }
  }

  function autotune(g, w, h) { // botão no máximo e a voz presa em degraus no visor
    const alt = h - RODAPE - 40, raio = Math.min(alt * 0.3, w * 0.12), larg = w - raio * 2 - 100;
    botaoGiratorio(g, 34 + raio, 28 + alt / 2, raio, 0.94);
    const x0 = 66 + raio * 2, altura = (p) => 28 + alt * (0.5 + 0.27 * Math.sin(p * 8) + 0.06 * Math.sin(p * 21)), degrau = alt / 7;
    visor(g, x0, 28, larg, alt, () => {
      const linha = (y) => { g.beginPath(); for (let i = 0; i <= larg; i += 2) g.lineTo(x0 + i, y(i / larg)); g.stroke(); };
      g.strokeStyle = CORES.apagado; g.globalAlpha = 0.6; g.lineWidth = 1.5; linha(altura);
      g.globalAlpha = 1; g.strokeStyle = CORES.certa; g.shadowColor = CORES.certa; g.shadowBlur = 12; g.lineWidth = 3; linha((p) => 28 + Math.round((altura(p) - 28) / degrau) * degrau);
    });
  }

  function sampler(g, w, h) { // 16 pads de borracha ao lado do visor com o som cortado
    const alt = h - RODAPE - 26, casa = alt / 4, x0 = w - casa * 4 - 20, acesos = { 2: CORES.certa, 5: CORES.longe, 12: CORES.voz };
    for (let i = 0; i < 16; i++) tecla(g, x0 + casa * (i % 4), 20 + casa * Math.floor(i / 4), casa - 7, casa - 7, acesos[i]);
    const larg = x0 - 58;
    if (larg < 50) return;
    visor(g, 27, 28, larg, alt * 0.5, () => {
      g.fillStyle = CORES.voz;
      for (let i = 0; i < larg; i += 3) { const forca = Math.exp(-(i % (larg / 3)) / (larg / 7)) * (0.55 + 0.45 * Math.sin(i * 1.7)) * alt * 0.2; g.fillRect(27 + i, 28 + alt * 0.25 - forca, 2, forca * 2 + 1); }
      g.fillStyle = CORES.longe; for (const corte of [1, 2]) g.fillRect(27 + larg * corte / 3 - 1, 28, 1.5, alt);
    });
  }

  function estudio(g, w, h) { // sequenciador com as teclas da batida e os faders
    const alt = h - RODAPE - 30, linhas = ['1000100010001000', '0000100000001000', '1010101010101010'], casa = (w - 44) / 16, passo = alt * 0.5 / 3;
    linhas.forEach((linha, k) => [...linha].forEach((toca, i) => tecla(g, 22 + i * casa + Math.floor(i / 4) * 1.5, 20 + k * passo, casa - 5, passo - 7, toca === '1' ? [CORES.longe, CORES.perto, CORES.certa][k] : null)));
    const topo = 20 + alt * 0.56, curso = alt * 0.44;
    for (let i = 0; i < 8; i++) {
      const x = 22 + (i + 0.5) * (w - 44) / 8, y = topo + curso * (0.15 + 0.5 * Math.abs(Math.sin(i * 2.1 + 0.6)));
      caixa(g, x - 2.5, topo, 5, curso, 2.5); g.fillStyle = '#000'; g.fill();
      tecla(g, x - 11, y, 22, 17, null); g.fillStyle = CORES.texto; g.fillRect(x - 9, y + 7.5, 18, 2);
    }
  }

  return { karaoke, batalha, aulas, autotune, sampler, estudio };
})();
