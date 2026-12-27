// Aba Harmonia: cifra por compasso, linha do baixo na clave de fá e treino de ouvido ao lado. Tudo no som real.
window.Aulas = window.Aulas || {};
window.Aulas.Harmonia = (() => {
  'use strict';
  const { Notacao: N, Partitura, Ouvido, Som } = window.Aulas;
  const OITAVA_ESCRITA = 12; // o baixo elétrico se lê uma oitava acima do som
  let folha = null, cartoes = [], aceso = null;

  function desenhar(painel, lado, aula) {
    const quintas = N.armadura(aula.tom), notas = linhaDoBaixo(aula);
    cartoes = []; aceso = null;
    const quadro = aula.criar('div', 'cifras'), pauta = aula.criar('div', 'pauta-baixo');
    for (let c = 0; c < aula.compassos; c++) quadro.append(cartao(aula, c, quintas));
    painel.replaceChildren(quadro, aula.criar('h3', '', 'Linha do baixo, uma nota por tempo'), pauta);
    folha = Partitura.desenhar(pauta, { notas, compassos: N.figuras(notas, aula.compassos), quintas, clave: 'fa', cifras: [], primeiro: aula.de + 1, letras: [] });
    const acordes = Ouvido.acordesParaTreino(aula.estudo.acordes.slice(aula.estudo.fase + 4 * aula.de, aula.estudo.fase + 4 * (aula.ate + 1)), aula.tom);
    Ouvido.montar(lado, { criar: aula.criar, tocar: (sons) => { aula.parar(); Som.tocarExemplo(sons); }, acordes, quintas });
  }

  /** Uma nota por tempo, com a oitava trocada quando sai do alcance do baixo. */
  function linhaDoBaixo({ estudo, de, compassos }) {
    const notas = [];
    for (let t = 0; t < 4 * compassos; t++) {
      let midi = estudo.baixo[estudo.fase + 4 * de + t];
      if (midi === null || midi === undefined) continue;
      while (midi > 60) midi -= 12;
      notas.push({ ini: 4 * t, fim: 4 * t + 4, midi: midi + OITAVA_ESCRITA });
    }
    return notas;
  }

  function cartao(aula, c, quintas) {
    const caixa = aula.criar('div', 'cartao'), { inst } = aula, acordes = N.acordesDoCompasso(aula.estudo, aula.de + c);
    caixa.append(aula.criar('small', '', String(aula.de + c + 1) + (aula.letras[c] ? ' · Parte ' + aula.letras[c] : '')));
    const linha = aula.criar('div', 'acordes');
    for (const { tempo, acorde } of acordes) {
      const a = aula.criar('b', '', N.cifra(acorde, quintas));
      a.style.gridColumn = `${tempo + 1} / span 1`;
      a.title = `Tempo ${tempo + 1}: ` + N.notasDoAcorde(acorde).map((n) => N.nomeNota(48 + n, quintas)).join(' ');
      linha.append(a);
    }
    caixa.append(linha);
    if (inst.escrita % 12) caixa.append(aula.criar('span', 'para-voce', 'lê ' + acordes.map((a) => N.cifra(a.acorde, aula.quintas, inst.escrita)).join(' ')));
    cartoes.push(caixa);
    return caixa;
  }

  function cursor(sc) {
    const novo = sc === null ? null : cartoes[Math.floor(sc / 16)] || null;
    if (novo !== aceso) { if (aceso) aceso.classList.remove('agora'); if (novo) novo.classList.add('agora'); aceso = novo; }
    if (folha) folha.cursor(sc);
  }

  return { rotulo: '', aoLado: 'Treino de ouvido', legenda: 'Cifra e baixo no som real. O baixo está escrito uma oitava acima, como se lê no baixo elétrico', desenhar, cursor, aoVivo() {}, linhaDoBaixo };
})();
