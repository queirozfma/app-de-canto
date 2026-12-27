// Aba Melodia: partitura para o instrumento, nota ao vivo e diagnóstico de afinação e de tempo.
// Toda aba tem a mesma forma: { rotulo, legenda, desenhar, cursor, aoVivo, avaliar }. Quem chama é aulas.js.
window.Aulas = window.Aulas || {};
window.Aulas.Melodia = (() => {
  'use strict';
  const M = window.Motor, S = window.Som, { Notacao: N, Diagnostico: D, Partitura } = window.Aulas;
  const CLASSE = { certa: 'certa', desafinada: 'perto', outra: 'longe', faltou: 'faltou' };
  let folha = null, lado = null, aula = null;

  /** @param {HTMLElement} painel @param {HTMLElement} aoLado @param {object} estado aula montada por aulas.js */
  function desenhar(painel, aoLado, estado) {
    aula = estado; lado = aoLado;
    const { inst, notas, compassos, quintas } = aula;
    folha = Partitura.desenhar(painel, {
      notas: notas.map((n) => ({ midi: n.midi + inst.escrita })), compassos: N.figuras(notas, compassos), quintas, clave: inst.clave,
      cifras: aula.cifras(inst.escrita, quintas), primeiro: aula.de + 1, letras: aula.letras,
    });
    const ajuda = aula.criar('p', 'dica', notas.length ? 'Ouça uma vez com a melodia guia. Depois clique em "Tocar junto": vem um compasso de contagem e o app corrige nota por nota.' : 'Não há melodia neste trecho. Escolha outros compassos.');
    lado.replaceChildren(quadroAoVivo(), ajuda);
  }
  function quadroAoVivo() {
    const quadro = aula.criar('div', 'ao-vivo');
    quadro.append(aula.criar('b', 'nota-agora', '-'), aula.criar('span', 'nota-certa', ''));
    return quadro;
  }

  const nome = (midi) => N.nomeNota(midi + aula.inst.escrita, aula.quintas);
  function aoVivo(som, sc) {
    const agora = lado.querySelector('.nota-agora'), certa = lado.querySelector('.nota-certa');
    if (!agora) return;
    const alvo = aula.notas.find((n) => sc >= n.ini && sc < n.fim);
    certa.textContent = alvo ? 'era para ser ' + nome(alvo.midi) : '';
    agora.textContent = som && som.midi !== null ? nome(Math.round(som.midi)) : '-';
    agora.className = 'nota-agora' + (som && som.midi !== null && alvo ? ' ' + { certo: 'certa', perto: 'perto', longe: 'longe' }[M.comparar(som.midi, alvo.midi).estado] : '');
  }

  // ---------- Diagnóstico ----------
  async function avaliar({ x, taxa, antes }) {
    const lidas = await S.lerAlturas(x, taxa, N.faixaDoDetector(aula.inst)), pulo = Math.round(antes / 0.01);
    const tocadas = S.cortarNotas(lidas).notas.map((n) => ({ ...n, inicio: n.inicio - antes, fim: n.fim - antes }));
    if (!tocadas.length) return aula.avisar('Não ouvi nenhuma nota. Confira se a barrinha do microfone mexe quando você toca.', true);
    const alvos = aula.notas.map((n) => ({ midi: n.midi, inicio: aula.horaDe(n.ini), fim: aula.horaDe(n.fim) }));
    const { notas, resumo } = D.compararMelodia(alvos, tocadas, lidas.midi.slice(pulo));
    mostrar(notas, resumo);
    return resumo;
  }

  const comSinal = (v) => (v > 0 ? '+' : '') + v;
  function mostrar(notas, resumo) {
    folha.limpar();
    notas.forEach((n, i) => folha.marcar(i, CLASSE[n.altura], sinalDaAltura(n), sinalDoTempo(n), explicar(n, i)));
    const quadro = aula.criar('div', 'numeros');
    quadro.append(numero(`${resumo.certas}/${resumo.total}`, 'afinadas'), numero(`${resumo.noTempo}/${resumo.total}`, 'no tempo'));
    lado.replaceChildren(quadro, contarErros(resumo), ...aula.mostrarDicas(D.indicarMelodia(resumo, { familia: aula.inst.familia, tom: aula.nomeTom, escala: nomesDaEscala() })), ...botaoDoPior(notas));
  }
  function numero(valor, texto) {
    const n = aula.criar('div', 'numero');
    n.append(aula.criar('b', '', valor), texto);
    return n;
  }
  const sinalDaAltura = (n) => (n.altura === 'certa' ? '✓' : n.altura === 'faltou' ? '×' : n.altura === 'desafinada' ? (n.cents > 0 ? '↑' : '↓') : nome(n.tocada));
  const sinalDoTempo = (n) => ({ adiantado: '◂', atrasado: '▸', emendada: '⌒' }[n.tempo] || '');
  function explicar(n, i) {
    const era = nome(aula.notas[i].midi);
    if (n.altura === 'faltou') return `${era}: não soou`;
    const altura = n.altura === 'outra' ? `soou ${nome(n.tocada)}` : `${comSinal(n.cents)} centésimos`;
    if (n.tempo === 'emendada') return `${era}: ${altura}, sem ataque novo`;
    return `${era}: ${altura}, ${Math.abs(Math.round(n.atraso * 1000))} ms ${n.atraso < 0 ? 'antes' : 'depois'}` + (n.curta ? ', curta demais' : '');
  }
  function contarErros(r) {
    const linhas = [[r.desafinadas, 'desafinadas ↑ ↓'], [r.outras, 'trocadas'], [r.faltaram, 'não soaram ×'], [r.adiantadas, 'adiantadas ◂'], [r.atrasadas, 'atrasadas ▸'], [r.emendadas, 'emendadas ⌒'], [r.curtas, 'curtas']];
    const lista = aula.criar('ul', 'erros');
    for (const [quantas, texto] of linhas) if (quantas) lista.append(aula.criar('li', '', `${texto}: ${quantas}`));
    return lista;
  }
  function nomesDaEscala() {
    const { tom, menor } = aula.tom, graus = menor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11];
    return graus.map((g) => nome(60 + tom + g)).join(' ');
  }
  function botaoDoPior(notas) {
    const pior = D.piorCompasso(notas, aula.notas);
    if (pior < 0) return [];
    const b = aula.criar('button', '', `Estudar o compasso ${aula.de + pior + 1} mais devagar`);
    b.onclick = () => aula.irPara(aula.de + pior, aula.de + pior, 0.7);
    return [b];
  }

  return {
    rotulo: 'Tocar junto', aoLado: 'Diagnóstico', legenda: '✓ afinada · ↑ alta · ↓ baixa · ◂ adiantada · ▸ atrasada · × não soou',
    desenhar, aoVivo, avaliar, cursor: (sc) => folha && folha.cursor(sc),
  };
})();
