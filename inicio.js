// Tela inicial: um botão para cada área do app, com um desenho próprio.
'use strict';
(() => {
  const CORES = window.Tema.cores;

  // Cada desenho recebe o pincel, a largura e a altura do botão.
  const DESENHOS = {
    karaoke(g, w, h) { // notas do piano roll com a voz passando por cima
      const notas = [[0.05, 0.42, 0.2], [0.27, 0.3, 0.12], [0.41, 0.2, 0.22], [0.65, 0.34, 0.1], [0.77, 0.26, 0.2]];
      g.globalAlpha = 0.75; g.fillStyle = CORES.certa;
      for (const [x, y, l] of notas) { g.beginPath(); g.roundRect(x * w, y * h, l * w, 13, 3); g.fill(); }
      g.globalAlpha = 1; g.strokeStyle = CORES.voz; g.lineWidth = 3; g.beginPath();
      for (const [x, y, l] of notas) for (let i = 0; i <= 20; i++) { const px = (x + l * i / 20) * w, py = y * h + 6 + Math.sin(i * 1.1) * 3; if (i) g.lineTo(px, py); else g.moveTo(px, py); }
      g.stroke();
    },
    aulas(g, w, h) { // pauta com uma escala subindo
      const topo = h * 0.22, vao = 13;
      g.strokeStyle = CORES.linha; g.lineWidth = 1.5;
      for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(0, topo + i * vao); g.lineTo(w, topo + i * vao); g.stroke(); }
      for (let i = 0; i < 7; i++) {
        const x = w * (0.1 + i * 0.13), y = topo + 4 * vao - i * vao / 2;
        g.fillStyle = g.strokeStyle = i === 4 ? CORES.certa : CORES.voz;
        g.beginPath(); g.ellipse(x, y, 8, 6, -0.35, 0, 7); g.fill();
        g.beginPath(); g.moveTo(x + 7, y); g.lineTo(x + 7, y - 36); g.stroke();
      }
    },
    autotune(g, w, h) { // a voz solta em cinza e a mesma voz presa em degraus
      const altura = (x) => h * 0.3 + Math.sin(x * 9) * h * 0.13 + Math.sin(x * 23) * h * 0.03, degrau = h * 0.07;
      const linha = (cor, y) => { g.strokeStyle = cor; g.beginPath(); for (let i = 0; i <= w; i += 2) { if (i) g.lineTo(i, y(i / w)); else g.moveTo(0, y(0)); } g.stroke(); };
      g.lineWidth = 2; linha(CORES.linha, altura);
      g.lineWidth = 4; g.shadowBlur = 14; g.shadowColor = CORES.certa;
      linha(CORES.certa, (x) => Math.round(altura(x) / degrau) * degrau);
    },
    sampler(g, w, h) { // 16 pads, alguns acesos
      const lado = Math.min(h * 0.6, w * 0.6) / 4, acesos = { 0: 'certa', 3: 'voz', 6: 'perto', 9: 'certa', 11: 'voz' };
      for (let i = 0; i < 16; i++) {
        const cor = acesos[i];
        g.fillStyle = CORES[cor || 'painel'];
        g.shadowColor = CORES[cor || 'visor']; g.shadowBlur = cor ? 16 : 0;
        g.beginPath(); g.roundRect(w - lado * (4.3 - i % 4), 16 + lado * Math.floor(i / 4), lado - 6, lado - 6, 5); g.fill();
      }
    },
    estudio(g, w, h) { // canais com a batida montada
      const casas = 16, linhas = ['1000100010001000', '0000100000001000', '1010101010101010'], cw = (w - 30) / casas;
      linhas.forEach((linha, k) => [...linha].forEach((v, i) => {
        g.fillStyle = v === '1' ? CORES[['certa', 'perto', 'voz'][k]] : CORES[Math.floor(i / 4) % 2 ? 'linha' : 'painel'];
        g.beginPath(); g.roundRect(15 + i * cw, 24 + k * 32, cw - 4, 25, 3); g.fill();
      }));
    },
  };

  function desenhar(tela, desenho) {
    const d = devicePixelRatio || 1, w = tela.clientWidth, h = tela.clientHeight, g = tela.getContext('2d');
    tela.width = Math.round(w * d); tela.height = Math.round(h * d);
    g.scale(d, d);
    DESENHOS[desenho](g, w, h);
  }

  const portas = window.Tema.AREAS.map((area) => {
    const porta = document.createElement(area.pronta ? 'a' : 'div'), tela = document.createElement('canvas');
    const nome = document.createElement('h2'), texto = document.createElement('p');
    porta.className = area.pronta ? 'porta' : 'porta fechada';
    if (area.pronta) porta.href = area.pagina;
    tela.setAttribute('aria-hidden', 'true');
    nome.textContent = area.nome;
    texto.textContent = area.pronta ? area.texto : 'Em construção. ' + area.texto;
    porta.append(tela, nome, texto);
    new ResizeObserver(() => desenhar(tela, area.id)).observe(tela);
    return { porta, redesenhar: () => desenhar(tela, area.id) };
  });
  document.getElementById('portas').append(...portas.map((p) => p.porta));
  window.Tema.aoMudar(() => portas.forEach((p) => p.redesenhar()));
})();
