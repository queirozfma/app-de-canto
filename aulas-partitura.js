// Desenha a partitura das Aulas em SVG: clave, armadura, figuras, ligaduras, cifra e o resultado de cada nota.
// Usa aulas-notacao.js. As cores vêm das classes em aulas.css, para os três temas funcionarem.
window.Aulas = window.Aulas || {};
window.Aulas.Partitura = (() => {
  'use strict';
  const N = window.Aulas.Notacao;
  const ESPACO = 9, MEIO = ESPACO / 2, HASTE = 31; // distância entre linhas, entre alturas vizinhas e tamanho da haste
  const ESCALA = 1.3; // a folha é desenhada menor e ampliada, para ler de longe, com o instrumento na mão
  const LARGURA_MINIMA = 230; // de cada compasso; abaixo disso as semicolcheias encostam

  // meio: passo da linha do meio da pauta. armaduraBase: onde vai cada sustenido e bemol, na ordem em que aparecem.
  const CLAVES = {
    sol: { sinal: '\u{1D11E}', meio: 41, linha: 39, desce: 0, sustenidos: [45, 42, 46, 43, 40, 44, 41], bemois: [41, 44, 40, 43, 39, 42, 38] },
    fa: { sinal: '\u{1D122}', meio: 29, linha: 31, desce: 11, sustenidos: [31, 28, 32, 29, 26, 30, 27], bemois: [27, 30, 26, 29, 25, 28, 24] },
  };
  const ACIDENTE = { '-2': '♭♭', '-1': '♭', 0: '♮', 1: '♯', 2: '♯♯' };
  const PAUSA = { 4: '\u{1D13D}', 2: '\u{1D13E}', 1: '\u{1D13F}' };

  const no = (nome, atributos = {}, texto) => {
    const e = document.createElementNS('http://www.w3.org/2000/svg', nome);
    for (const [k, v] of Object.entries(atributos)) e.setAttribute(k, v);
    if (texto !== undefined) e.textContent = texto;
    return e;
  };
  const linha = (x1, y1, x2, y2, classe) => no('line', { x1, y1, x2, y2, class: classe });

  // Quais acidentes já valem: os da armadura e os que apareceram neste compasso.
  function acidentesDoTom(quintas) {
    const vale = new Map();
    for (let i = 0; i < Math.abs(quintas); i++) vale.set((quintas > 0 ? CLAVES.sol.sustenidos[i] : CLAVES.sol.bemois[i]) % 7, Math.sign(quintas));
    return vale;
  }

  // ---------- Uma linha de pauta ----------
  function medirLinha(notasEscritas, clave) {
    const passos = notasEscritas.map((n) => n.passo), alto = Math.max(clave.meio + 4, ...passos), baixo = Math.min(clave.meio - 4, ...passos);
    const acima = 26 + Math.max(16, (alto - clave.meio - 4) * MEIO + 12), abaixo = Math.max(16, (clave.meio - 4 - baixo) * MEIO + 12);
    return { acima, altura: acima + 4 * ESPACO + abaixo + 30, resultado: acima + 4 * ESPACO + abaixo + 8 };
  }

  function desenharComeco(g, clave, quintas, comFormula, topo) {
    const y = (passo) => topo + 2 * ESPACO - (passo - clave.meio) * MEIO;
    g.append(no('text', { x: 6, y: y(clave.linha) + clave.desce, class: clave === CLAVES.sol ? 'clave' : 'clave fa' }, clave.sinal));
    let x = 38;
    for (const passo of (quintas > 0 ? clave.sustenidos : clave.bemois).slice(0, Math.abs(quintas))) {
      g.append(no('text', { x, y: y(passo) + 5, class: 'acidente' }, quintas > 0 ? '♯' : '♭'));
      x += 8;
    }
    if (!comFormula) return x + 6;
    for (const meia of [0, 1]) g.append(no('text', { x: x + 5, y: topo + ESPACO * (1.85 + 2 * meia), class: 'formula' }, '4'));
    return x + 24;
  }

  function desenharPausa(g, x, topo, dur) {
    if (dur >= 8) g.append(no('rect', { x: x - 5, y: topo + (dur === 16 ? ESPACO : 2 * ESPACO - 4.5), width: 11, height: 4.5, class: 'pausa' }));
    else g.append(no('text', { x: x - 4, y: topo + 2 * ESPACO + (dur === 4 ? 7 : 14), class: 'pausa sinal' }, PAUSA[dur]));
  }

  function desenharCabeca(g, x, y, dur, passo, clave) {
    for (let p = clave.meio + 6; p <= passo; p += 2) g.append(linha(x - 9, y + (passo - p) * MEIO, x + 9, y + (passo - p) * MEIO, 'pauta'));
    for (let p = clave.meio - 6; p >= passo; p -= 2) g.append(linha(x - 9, y - (p - passo) * MEIO, x + 9, y - (p - passo) * MEIO, 'pauta'));
    g.append(no('ellipse', { cx: x, cy: y, rx: dur === 16 ? 6.6 : 5.6, ry: 4, transform: `rotate(-20 ${x} ${y})`, class: dur >= 8 ? 'cabeca vazada' : 'cabeca' }));
    if ([12, 6, 3].includes(dur)) g.append(no('circle', { cx: x + 10, cy: y - (passo % 2 === clave.meio % 2 ? MEIO : 0), r: 1.7, class: 'ponto' }));
  }

  // Barras que unem colcheias e semicolcheias do mesmo tempo. A inclinação acompanha a melodia, com limite.
  function desenharGrupo(camada, figuras) {
    const soma = figuras.reduce((s, f) => s + f.passo, 0) / figuras.length, sobe = soma < figuras[0].clave.meio, sinal = sobe ? -1 : 1;
    const primeira = figuras[0], ultima = figuras[figuras.length - 1], lado = sobe ? 5.2 : -5.2, larg = ultima.x - primeira.x || 1;
    const inclina = Math.max(-0.18, Math.min(0.18, (ultima.y - primeira.y) / larg));
    // A ponta mais apertada manda: nenhuma haste fica menor que 24.
    const base = figuras.map((f) => f.y + sinal * HASTE - inclina * (f.x - primeira.x)).reduce((a, b) => (sobe ? Math.min(a, b) : Math.max(a, b)));
    const ponta = (x) => base + inclina * (x - primeira.x);
    for (const f of figuras) if (f.dur < 16) f.g.append(linha(f.x + lado, f.y, f.x + lado, ponta(f.x), 'haste'));
    const barra = (de, ate, nivel) => {
      const d = -sinal * nivel * 6.5, [a, b] = [de, ate].map((x) => ponta(x) + d);
      camada.append(no('path', { d: `M${de + lado} ${a}L${ate + lado} ${b}v${-sinal * 4}L${de + lado} ${a - sinal * 4}z`, class: 'barra-nota' }));
    };
    if (figuras.length === 1) return desenharBandeiras(primeira, primeira.x + lado, ponta(primeira.x), sinal);
    barra(primeira.x, ultima.x, 0);
    figuras.forEach((f, i) => {
      if (f.dur !== 1) return;
      const outra = figuras[i + 1], antes = figuras[i - 1];
      if (outra && outra.dur === 1) barra(f.x, outra.x, 1);
      else if (!antes || antes.dur !== 1) barra(antes ? f.x - 7 : f.x, antes ? f.x : f.x + 7, 1);
    });
  }
  function desenharBandeiras(f, x, y, sinal) {
    const quantas = f.dur === 1 ? 2 : f.dur < 4 ? 1 : 0;
    for (let k = 0; k < quantas; k++) {
      const a = y - sinal * k * 7;
      f.g.append(no('path', { d: `M${x} ${a}c1 ${-sinal * 7} 9 ${-sinal * 8} 6 ${-sinal * 18}c-1 ${sinal * 6} -4 ${sinal * 8} -6 ${sinal * 9}z`, class: 'cabeca' }));
    }
  }
  function desenharLigadura(camada, a, xFim) {
    const lado = a.passo < a.clave.meio ? 1 : -1, y = a.y + lado * 8, x = a.x + 5;
    camada.append(no('path', { d: `M${x} ${y}Q${(x + xFim) / 2} ${y + lado * 8} ${xFim} ${y}`, class: 'ligadura' }));
  }

  const folgaDe = (alvo) => { const e = getComputedStyle(alvo); return parseFloat(e.paddingLeft) + parseFloat(e.paddingRight); };

  // ---------- Partitura inteira ----------
  /** @param {HTMLElement} alvo
   * @param {{notas: {midi: number}[], compassos: object[][], quintas: number, clave: 'sol'|'fa', cifras: {pos: number, texto: string}[][], primeiro: number, letras: (string|undefined)[]}} peca
   *   notas com a altura já escrita para o instrumento; compassos vindos de Notacao.figuras
   * @returns {{cursor: (sc: number|null) => void, marcar: (nota: number, classe: string, acima: string, abaixo: string, dica: string) => void, limpar: () => void}} */
  function desenhar(alvo, peca) {
    const clave = CLAVES[peca.clave], largura = Math.max(320, (alvo.clientWidth - folgaDe(alvo) - 2) / ESCALA), grafadas = peca.notas.map((n) => N.grafar(n.midi, peca.quintas));
    const porLinha = [4, 2, 1].find((n) => (largura - 110) / n >= LARGURA_MINIMA || n === 1), linhas = [], daNota = peca.notas.map(() => []);
    const svg = no('svg', { class: 'partitura', width: largura * ESCALA, role: 'img', 'aria-label': 'Partitura do trecho' });
    let topo = 0;
    for (let c = 0; c < peca.compassos.length; c += porLinha) {
      const l = desenharLinha(svg, { peca, clave, grafadas, daNota, de: c, porLinha, topo, largura });
      linhas.push(l);
      topo += l.altura;
    }
    svg.setAttribute('height', topo * ESCALA);
    svg.setAttribute('viewBox', `0 0 ${largura} ${topo}`);
    alvo.replaceChildren(svg);
    return controlar(alvo, svg, linhas, daNota, porLinha);
  }

  function desenharLinha(svg, { peca, clave, grafadas, daNota, de, porLinha, topo, largura }) {
    const doPedaco = peca.compassos.slice(de, de + porLinha), usadas = new Set(doPedaco.flat().filter((f) => f.nota !== null).map((f) => f.nota));
    const medida = medirLinha([...usadas].map((i) => grafadas[i]), clave), g = no('g', { transform: `translate(0 ${topo})` }), pauta = medida.acima;
    svg.append(g);
    for (let i = 0; i < 5; i++) g.append(linha(0, pauta + i * ESPACO, largura - 1, pauta + i * ESPACO, 'pauta'));
    const x0 = desenharComeco(g, clave, peca.quintas, de === 0, pauta), larg = (largura - x0 - 1) / porLinha, soltas = [];
    doPedaco.forEach((figuras, i) => {
      const x = x0 + i * larg, c = de + i;
      g.append(linha(x + larg, pauta, x + larg, pauta + 4 * ESPACO, 'travessao'));
      g.append(no('text', { x: x + 2, y: 11, class: 'numero' }, peca.primeiro + c));
      if (peca.letras[c]) g.append(no('text', { x: x + 24, y: 12, class: 'letra-parte' }, 'Parte ' + peca.letras[c]));
      for (const { pos, texto } of peca.cifras[c] || []) g.append(no('text', { x: xDe(x, larg, pos) - 5, y: 29, class: 'cifra' }, texto));
      desenharCompasso(g, { figuras, x, larg, pauta, clave, grafadas, quintas: peca.quintas, daNota, soltas, resultado: medida.resultado });
    });
    ligarNotas(g, soltas, largura);
    const cursor = linha(0, 32, 0, medida.altura - 26, 'cursor');
    cursor.style.display = 'none';
    g.append(cursor);
    return { ...medida, topo, x0, larg, cursor };
  }
  const xDe = (x, larg, pos) => x + 18 + (pos / N.SC) * (larg - 20);

  function desenharCompasso(g, { figuras, x, larg, pauta, clave, grafadas, quintas, daNota, soltas, resultado }) {
    const doTom = acidentesDoTom(quintas), noCompasso = new Map();
    for (const f of figuras) {
      f.x = xDe(x, larg, f.pos);
      if (f.nota === null) { desenharPausa(g, f.x, pauta, f.dur); continue; }
      const { passo, acidente } = grafadas[f.nota], comecou = daNota[f.nota].length === 0;
      f.passo = passo; f.clave = clave; f.y = pauta + 2 * ESPACO - (passo - clave.meio) * MEIO;
      f.g = no('g', { class: 'nota' });
      const vale = noCompasso.has(passo) ? noCompasso.get(passo) : doTom.get(passo % 7) || 0;
      if (vale !== acidente && comecou) { f.g.append(no('text', { x: f.x - 15, y: f.y + 5, class: 'acidente' }, ACIDENTE[acidente])); noCompasso.set(passo, acidente); }
      desenharCabeca(f.g, f.x, f.y, f.dur, passo, clave);
      daNota[f.nota].push({ g: f.g, x: f.x, linha: g, resultado });
      g.append(f.g);
      soltas.push(f);
    }
    for (const grupo of N.grupos(figuras)) {
      const camada = no('g', { class: 'nota' });
      g.append(camada);
      desenharGrupo(camada, grupo);
    }
  }
  function ligarNotas(g, figuras, largura) {
    figuras.forEach((f, i) => { if (f.liga) desenharLigadura(g, f, figuras[i + 1] ? figuras[i + 1].x - 5 : largura - 4); });
  }

  // ---------- Cursor e resultado ----------
  function controlar(alvo, svg, linhas, daNota, porLinha) {
    let atual = -1;
    const mostrar = (i) => {
      if (i === atual) return;
      if (linhas[atual]) linhas[atual].cursor.style.display = 'none';
      atual = i;
      if (!linhas[i]) return;
      linhas[i].cursor.style.display = '';
      alvo.scrollTo({ top: Math.max(0, linhas[i].topo * ESCALA - 8), behavior: 'smooth' });
    };
    return {
      cursor(sc) {
        if (sc === null) return mostrar(-1);
        const i = Math.min(linhas.length - 1, Math.max(0, Math.floor(sc / N.SC / porLinha))), l = linhas[i], dentro = sc / N.SC - i * porLinha;
        mostrar(i);
        const x = xDe(l.x0 + Math.floor(dentro) * l.larg, l.larg, (dentro - Math.floor(dentro)) * N.SC);
        l.cursor.setAttribute('x1', x); l.cursor.setAttribute('x2', x);
      },
      marcar(nota, classe, acima, abaixo, dica) {
        const partes = daNota[nota];
        for (const p of partes) p.g.setAttribute('class', 'nota ' + classe);
        if (!partes.length) return;
        const { linha: g, x, resultado } = partes[0], grupo = no('g', { class: 'resultado ' + classe });
        grupo.append(no('text', { x, y: resultado + 4 }, acima), no('text', { x, y: resultado + 18, class: 'hora' }, abaixo));
        partes[0].g.append(no('title', {}, dica));
        g.append(grupo);
      },
      limpar() {
        svg.querySelectorAll('.resultado, .nota title').forEach((e) => e.remove());
        svg.querySelectorAll('.nota').forEach((e) => e.setAttribute('class', 'nota'));
      },
    };
  }

  return { desenhar };
})();
