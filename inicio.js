// Tela inicial: um botão para cada área do app, com um desenho próprio (inicio-desenhos.js).
'use strict';
(() => {
  function desenhar(tela, desenho) {
    const d = devicePixelRatio || 1, w = tela.clientWidth, h = tela.clientHeight, g = tela.getContext('2d');
    tela.width = Math.round(w * d); tela.height = Math.round(h * d);
    g.scale(d, d);
    window.Desenhos[desenho](g, w, h);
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
