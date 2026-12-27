// Treino de ouvido por etapas. Os sons são criados pelo app, então a resposta é sempre certa, mesmo quando o acorde veio de estimativa.
window.Aulas = window.Aulas || {};
window.Aulas.Ouvido = (() => {
  'use strict';
  const { Notacao: N } = window.Aulas;
  const PASSA = 8, ULTIMAS = 10; // acertos nas últimas respostas para liberar o conselho de seguir
  const ETAPAS = ['Subiu ou desceu', 'Maior ou menor', 'Tamanho do salto', 'Acordes da música'];
  const SALTOS = [[2, '2ª maior'], [4, '3ª maior'], [7, '5ª justa'], [12, 'oitava']];

  /** @param {number} etapa @param {{acordes: number[], quintas: number, sorte?: () => number}} contexto acordes diferentes do trecho
   * @returns {{texto: string, sons: number[][], opcoes: string[], certa: number}} */
  function sortear(etapa, { acordes, quintas, sorte = Math.random }) {
    const ate = (n) => Math.floor(sorte() * n), base = 55 + ate(12);
    if (etapa === 0) {
      const salto = 1 + ate(9), sobe = ate(2) === 0;
      return { texto: 'A segunda nota subiu ou desceu?', sons: [[base + 5], [base + 5 + (sobe ? salto : -salto)]], opcoes: ['Subiu', 'Desceu'], certa: sobe ? 0 : 1 };
    }
    if (etapa === 1) {
      const menor = ate(2);
      return { texto: 'O acorde é maior ou menor?', sons: [[base, base + (menor ? 3 : 4), base + 7]], opcoes: ['Maior', 'Menor'], certa: menor };
    }
    if (etapa === 2) {
      const certa = ate(SALTOS.length);
      return { texto: 'Qual é a distância entre as duas notas?', sons: [[base], [base + SALTOS[certa][0]]], opcoes: SALTOS.map(([, nome]) => nome), certa };
    }
    return sortearAcorde(acordes, quintas, ate);
  }
  function sortearAcorde(acordes, quintas, ate) {
    const som = (a) => N.notasDoAcorde(a).map((n) => 48 + n), opcoes = acordes.slice(0, 4), primeiro = ate(opcoes.length);
    const certa = (primeiro + 1 + ate(opcoes.length - 1)) % opcoes.length, nomes = opcoes.map((a) => N.cifra(a, quintas));
    return { texto: `O primeiro é ${nomes[primeiro]}. Qual é o segundo?`, sons: [som(opcoes[primeiro]), som(opcoes[certa])], opcoes: nomes, certa };
  }

  /** Acordes diferentes do trecho, do mais para o menos usado. Completa com os do tom se houver menos de três. */
  function acordesParaTreino(acordesDoTrecho, { tom, menor }) {
    const vezes = new Map();
    for (const a of acordesDoTrecho) vezes.set(a, (vezes.get(a) || 0) + 1);
    const lista = [...vezes].sort((a, b) => b[1] - a[1]).map(([a]) => a);
    for (const [grau, tipo] of [[0, menor], [5, menor], [7, menor]]) {
      const a = 2 * ((tom + grau) % 12) + Number(tipo);
      if (lista.length < 3 && !lista.includes(a)) lista.push(a);
    }
    return lista;
  }

  // ---------- Quadro ao lado ----------
  let etapa = 0, historico = [[], [], [], []];

  /** @param {{criar: Function, tocar: (sons: number[][]) => void, acordes: number[], quintas: number}} ligacao */
  function montar(lado, ligacao) {
    const { criar } = ligacao, abas = criar('div', 'etapas'), corpo = criar('div', 'pergunta');
    ETAPAS.forEach((nome, i) => {
      const b = criar('button', i === etapa ? 'escolhida' : '', `${i + 1}. ${nome}`);
      b.onclick = () => { etapa = i; montar(lado, ligacao); };
      abas.append(b);
    });
    const comecar = criar('button', 'principal', 'Começar');
    comecar.onclick = () => perguntar(corpo, ligacao);
    corpo.append(criar('p', 'dica', 'Ouça e escolha. Pode repetir o som quantas vezes quiser.'), comecar);
    lado.replaceChildren(abas, corpo);
  }

  function perguntar(corpo, ligacao) {
    const { criar, tocar } = ligacao, q = sortear(etapa, ligacao), respostas = criar('div', 'respostas'), retorno = criar('p', 'retorno', placar());
    const repetir = criar('button', '', 'Ouvir de novo');
    repetir.onclick = () => tocar(q.sons);
    q.opcoes.forEach((nome, i) => {
      const b = criar('button', '', nome);
      b.onclick = () => responder(corpo, ligacao, { q, i, respostas, retorno });
      respostas.append(b);
    });
    corpo.replaceChildren(criar('p', 'enunciado', q.texto), repetir, respostas, retorno);
    tocar(q.sons);
  }
  function responder(corpo, ligacao, { q, i, respostas, retorno }) {
    const acertou = i === q.certa;
    historico[etapa].push(acertou);
    [...respostas.children].forEach((b, k) => { b.disabled = true; if (k === q.certa) b.classList.add('certa'); else if (k === i) b.classList.add('longe'); });
    retorno.textContent = `${acertou ? 'Isso.' : `Era ${q.opcoes[q.certa]}.`} ${placar()}`;
    const outra = ligacao.criar('button', 'principal', 'Próxima');
    outra.onclick = () => perguntar(corpo, ligacao);
    corpo.append(outra);
    outra.focus();
  }
  function placar() {
    const ultimas = historico[etapa].slice(-ULTIMAS), certas = ultimas.filter(Boolean).length;
    if (!ultimas.length) return '';
    const pronto = ultimas.length === ULTIMAS && certas >= PASSA;
    return `${certas} de ${ultimas.length} nas últimas.` + (pronto && etapa < ETAPAS.length - 1 ? ' Pode ir para a próxima etapa.' : '');
  }

  return { ETAPAS, sortear, acordesParaTreino, montar };
})();
