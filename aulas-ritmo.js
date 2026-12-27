// Aba Ritmo: a batida e o ritmo da melodia na grade, e a palma (ou a barra de espaço) comparada com a hora certa.
window.Aulas = window.Aulas || {};
window.Aulas.Ritmo = (() => {
  'use strict';
  const S = window.Som, { Diagnostico: D } = window.Aulas;
  const FAIXAS = [['chimbal', 'Chimbal'], ['caixa', 'Caixa'], ['bumbo', 'Bumbo'], ['melodia', 'Melodia']];
  const ALVOS = { tempos: 'os quatro tempos', caixa: 'a caixa', bumbo: 'o bumbo', chimbal: 'o chimbal', melodia: 'o ritmo da melodia' };
  const ROTULO = 78, ALTURA = 34, TOPO = 20; // coluna dos nomes, altura de cada faixa e espaço do número do compasso
  const CLASSE = { certo: 'certa', adiantado: 'perto', atrasado: 'longe', faltou: 'faltou' };
  let aula = null, painel = null, lado = null, peca = 'tempos', linhas = [], porLinha = 4, passo = 18;

  const no = (nome, atributos, texto) => {
    const e = document.createElementNS('http://www.w3.org/2000/svg', nome);
    for (const [k, v] of Object.entries(atributos)) e.setAttribute(k, v);
    if (texto !== undefined) e.textContent = texto;
    return e;
  };

  /** Semicolcheias em que cada peça bate, contadas do começo do trecho. */
  function golpesDe(qual) {
    if (qual === 'tempos') return Array.from({ length: aula.compassos * 4 }, (_, i) => i * 4);
    if (qual === 'melodia') return aula.notas.map((n) => n.ini);
    return aula.estudo.batida[qual].map((sc) => sc - aula.zero).filter((sc) => sc >= 0 && sc < aula.compassos * 16);
  }

  function desenhar(alvo, aoLado, estado) {
    aula = estado; painel = alvo; lado = aoLado;
    const largura = Math.max(420, painel.clientWidth - 22);
    porLinha = [4, 2, 1].find((n) => (largura - ROTULO) / n >= 230 || n === 1);
    passo = (largura - ROTULO) / (16 * porLinha);
    linhas = [];
    const folha = aula.criar('div', 'grades');
    for (let c = 0; c < aula.compassos; c += porLinha) folha.append(desenharGrade(c, largura));
    painel.replaceChildren(folha);
    lado.replaceChildren(escolherPeca(), aula.criar('p', 'dica', 'Bata palma perto do microfone, de fone. Sem microfone, use a barra de espaço. O app mostra se cada batida veio adiantada ou atrasada.'));
  }
  function escolherPeca() {
    const rotulo = aula.criar('label', 'escolha', 'Bater com '), s = document.createElement('select');
    s.id = 'peca';
    for (const [id, nome] of Object.entries(ALVOS)) { const o = aula.criar('option', '', nome); o.value = id; s.append(o); }
    s.value = peca;
    s.onchange = () => { peca = s.value; desenhar(painel, lado, aula); };
    rotulo.append(s);
    return rotulo;
  }

  function desenharGrade(de, largura) {
    const quantos = Math.min(porLinha, aula.compassos - de), alto = TOPO + ALTURA * (FAIXAS.length + 1) + 18;
    const svg = no('svg', { class: 'grade', width: largura, height: alto, role: 'img', 'aria-label': `Batida a partir do compasso ${aula.de + de + 1}` });
    const fim = ROTULO + quantos * 16 * passo;
    for (let t = 0; t < quantos * 4; t++) svg.append(no('rect', { x: ROTULO + t * 4 * passo, y: TOPO, width: 4 * passo, height: ALTURA * 5, class: t % 2 ? 'tempo-b' : 'tempo-a' }));
    for (let c = 0; c < quantos; c++) svg.append(no('line', { x1: ROTULO + c * 16 * passo, y1: 4, x2: ROTULO + c * 16 * passo, y2: TOPO + ALTURA * 5, class: 'travessao' }), no('text', { x: ROTULO + c * 16 * passo + 5, y: 14, class: 'numero' }, aula.de + de + c + 1));
    FAIXAS.forEach(([id, nome], i) => desenharFaixa(svg, { id, nome, y: TOPO + i * ALTURA, de, quantos, fim }));
    const y = TOPO + FAIXAS.length * ALTURA;
    svg.append(no('text', { x: 4, y: y + ALTURA / 2 + 5, class: 'nome-faixa voce' }, 'Você'));
    const marcas = no('g', {}), cursor = no('line', { y1: 4, y2: alto - 16, class: 'cursor' });
    cursor.style.display = 'none';
    for (const sc of golpesDe(peca)) if (noPedaco(sc, de)) marcas.append(no('line', { x1: xDe(sc, de), x2: xDe(sc, de), y1: y + 3, y2: y + ALTURA - 3, class: 'hora-certa' }));
    svg.append(marcas, cursor);
    linhas.push({ de, svg, cursor, y, resultado: null });
    return svg;
  }
  const noPedaco = (sc, de) => sc >= de * 16 && sc < (de + porLinha) * 16;
  const xDe = (sc, de) => ROTULO + (sc - de * 16) * passo + 3;

  function desenharFaixa(svg, { id, nome, y, de, quantos, fim }) {
    svg.append(no('text', { x: 4, y: y + ALTURA / 2 + 5, class: 'nome-faixa' + (id === peca ? ' alvo' : '') }, nome), no('line', { x1: ROTULO, y1: y + ALTURA, x2: fim, y2: y + ALTURA, class: 'pauta' }));
    if (id !== 'melodia') for (let sc = 0; sc < quantos * 16; sc++) svg.append(no('rect', { x: ROTULO + sc * passo + 1.5, y: y + 4, width: passo - 3, height: ALTURA - 8, rx: 2, class: 'casa' }));
    const golpes = id === 'melodia' ? aula.notas : golpesDe(id).map((ini) => ({ ini, fim: ini + 1 }));
    for (const g of golpes) {
      if (!noPedaco(g.ini, de)) continue;
      const ate = Math.min(g.fim, (de + quantos) * 16);
      svg.append(no('rect', { x: ROTULO + (g.ini - de * 16) * passo + 1.5, y: y + 4, width: (ate - g.ini) * passo - 3, height: ALTURA - 8, rx: 2, class: 'golpe ' + id }));
    }
  }

  // ---------- Bater junto ----------
  async function avaliar({ x, taxa, antes }) { return avaliarGolpes(S.acharBatidas(x, taxa).map((g) => g.inicio - antes)); }

  /** @param {number[]} golpes segundos desde o começo do trecho, na velocidade tocada */
  function avaliarGolpes(golpes) {
    const alvos = golpesDe(peca);
    if (!alvos.length) return aula.avisar(`Não há batida para ${ALVOS[peca]} neste trecho. Escolha outra peça.`, true);
    if (!golpes.length) return aula.avisar('Não ouvi nenhuma batida. Chegue mais perto do microfone ou use a barra de espaço.', true);
    const r = D.compararRitmo(alvos.map(aula.horaDe), golpes);
    mostrarNaGrade(r, alvos, golpes);
    mostrarAoLado(r.resumo);
    return r.resumo;
  }
  function mostrarNaGrade({ batidas, sobras }, alvos, golpes) {
    for (const l of linhas) { if (l.resultado) l.resultado.remove(); l.resultado = no('g', {}); l.svg.append(l.resultado); }
    const marcar = (sc, classe, texto, dica) => {
      const l = linhas.find((q) => noPedaco(Math.max(0, sc), q.de));
      if (!l) return;
      const x = Math.max(ROTULO, xDe(sc, l.de)), marca = no('rect', { x: x - 2, y: l.y + 3, width: 4, height: ALTURA - 6, class: 'batida ' + classe });
      marca.append(no('title', {}, dica));
      l.resultado.append(marca, no('text', { x, y: l.y + ALTURA + 13, class: 'desvio ' + classe }, texto));
    };
    batidas.forEach((b, i) => {
      if (b.tempo === 'faltou') return marcar(alvos[i], 'faltou', '×', 'faltou bater aqui');
      const ms = Math.round(b.atraso * 1000);
      marcar(aula.scNaHora(golpes[b.golpe]), CLASSE[b.tempo], (ms > 0 ? '+' : '') + ms, `${Math.abs(ms)} ms ${ms < 0 ? 'adiantado' : 'atrasado'}`);
    });
    for (const hora of sobras) marcar(aula.scNaHora(hora), 'sobra', '', 'batida a mais');
  }
  function mostrarAoLado(r) {
    const quadro = aula.criar('div', 'numeros'), ms = Math.round(r.atrasoGeral * 1000), lista = aula.criar('ul', 'erros');
    for (const [valor, texto] of [[`${r.certas}/${r.total}`, 'no tempo'], [`${ms > 0 ? '+' : ''}${ms} ms`, ms < 0 ? 'adiantado no geral' : 'atrasado no geral']]) {
      const n = aula.criar('div', 'numero');
      n.append(aula.criar('b', '', valor), texto);
      quadro.append(n);
    }
    for (const [quantas, texto] of [[r.adiantadas, 'adiantadas'], [r.atrasadas, 'atrasadas'], [r.faltaram, 'faltaram ×'], [r.sobraram, 'a mais']]) if (quantas) lista.append(aula.criar('li', '', `${texto}: ${quantas}`));
    lado.replaceChildren(escolherPeca(), quadro, lista, ...aula.mostrarDicas(D.indicarRitmo(r)));
  }

  function cursor(sc) {
    for (const l of linhas) {
      const aqui = sc !== null && noPedaco(sc, l.de);
      if (aqui && l.cursor.style.display === 'none') l.svg.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      l.cursor.style.display = aqui ? '' : 'none';
      if (aqui) { l.cursor.setAttribute('x1', xDe(sc, l.de)); l.cursor.setAttribute('x2', xDe(sc, l.de)); }
    }
  }

  return {
    rotulo: 'Bater palma junto', aoLado: 'Resultado', teclado: true, legenda: 'Número embaixo: milésimos de segundo. Negativo = adiantado, positivo = atrasado',
    desenhar, cursor, aoVivo() {}, avaliar, avaliarGolpes,
  };
})();
