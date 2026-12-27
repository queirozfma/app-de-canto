// Contas do diagnóstico das Aulas: compara o que era para tocar com o que foi tocado e indica o que estudar.
// Usa motor.js. Todos os tempos em segundos, na mesma linha do tempo. Atraso positivo = tocou depois da hora.
window.Aulas = window.Aulas || {};
window.Aulas.Diagnostico = (() => {
  'use strict';
  const M = window.Motor;
  const AFINADA = 25, OUTRA_NOTA = 50; // centésimos de semitom
  const FOLGA_MELODIA = 0.07, FOLGA_RITMO = 0.045;
  const JANELA_MELODIA = 0.4, JANELA_RITMO = 0.2; // mais longe que isso, não é a mesma nota

  /** Emparelha duas listas em ordem com o menor custo total (programação dinâmica).
   * @param {(i: number, j: number) => number} custo Infinity quando o par não pode existir
   * @returns {number[]} para cada alvo, o índice do tocado, ou -1 */
  function alinhar(quantosAlvos, quantosTocados, custo, pular) {
    const T = Array.from({ length: quantosAlvos + 1 }, () => new Float64Array(quantosTocados + 1));
    for (let i = 1; i <= quantosAlvos; i++) T[i][0] = i * pular.alvo;
    for (let j = 1; j <= quantosTocados; j++) T[0][j] = j * pular.tocado;
    for (let i = 1; i <= quantosAlvos; i++) {
      for (let j = 1; j <= quantosTocados; j++) T[i][j] = Math.min(T[i - 1][j - 1] + custo(i - 1, j - 1), T[i - 1][j] + pular.alvo, T[i][j - 1] + pular.tocado);
    }
    const pares = new Array(quantosAlvos).fill(-1);
    for (let i = quantosAlvos, j = quantosTocados; i > 0 && j > 0;) {
      if (T[i][j] === T[i - 1][j - 1] + custo(i - 1, j - 1)) { pares[i - 1] = j - 1; i--; j--; } else if (T[i][j] === T[i - 1][j] + pular.alvo) i--; else j--;
    }
    return pares;
  }

  const estadoDoTempo = (atraso, folga) => (Math.abs(atraso) <= folga ? 'certo' : atraso < 0 ? 'adiantado' : 'atrasado');

  // ---------- Melodia ----------
  function julgarAltura(altura, midi) {
    const { desvio, oitavas } = M.comparar(altura, midi), cents = Math.round(desvio * 100), longe = Math.abs(cents);
    return { cents, oitavas, tocada: midi + Math.round(desvio), altura: longe <= AFINADA ? 'certa' : longe <= OUTRA_NOTA ? 'desafinada' : 'outra' };
  }

  // Nota sem par: talvez tenha soado emendada na anterior, sem ataque novo.
  function julgarSemPar(alvo, alturas, passo) {
    const dura = alvo.fim - alvo.inicio, meio = alturas.slice(Math.round((alvo.inicio + 0.2 * dura) / passo), Math.round((alvo.inicio + 0.8 * dura) / passo));
    const com = meio.filter((m) => m !== null && m !== undefined);
    if (!meio.length || com.length < 0.6 * meio.length) return { altura: 'faltou' };
    return { ...julgarAltura(M.mediana(com), alvo.midi), tempo: 'emendada' };
  }

  /** @param {{inicio: number, fim: number, midi: number}[]} alvos
   * @param {{inicio: number, fim: number, altura: number}[]} tocadas saída de Som.cortarNotas
   * @param {(number|null)[]} alturas uma altura a cada "passo" segundos, saída de Som.lerAlturas */
  function compararMelodia(alvos, tocadas, alturas, passo = 0.01) {
    const custo = (i, j) => {
      const dt = Math.abs(tocadas[j].inicio - alvos[i].inicio);
      return dt > JANELA_MELODIA ? Infinity : dt / JANELA_MELODIA + 0.5 * Math.min(3, Math.abs(M.comparar(tocadas[j].altura, alvos[i].midi).desvio));
    };
    const pares = alinhar(alvos.length, tocadas.length, custo, { alvo: 1.2, tocado: 0.6 });
    const notas = alvos.map((alvo, i) => {
      if (pares[i] < 0) return julgarSemPar(alvo, alturas, passo);
      const t = tocadas[pares[i]], atraso = t.inicio - alvo.inicio, parte = (t.fim - t.inicio) / (alvo.fim - alvo.inicio);
      return { ...julgarAltura(t.altura, alvo.midi), atraso, tempo: estadoDoTempo(atraso, FOLGA_MELODIA), curta: parte < 0.5 && alvo.fim - alvo.inicio > 0.3 };
    });
    return { notas, resumo: resumirMelodia(notas, alvos) };
  }

  function resumirMelodia(notas, alvos) {
    const conta = (f) => notas.filter(f).length, soaram = notas.filter((n) => n.altura === 'certa' || n.altura === 'desafinada');
    const comHora = notas.filter((n) => n.atraso !== undefined);
    const salto = (i) => i > 0 && Math.abs(alvos[i].midi - alvos[i - 1].midi) >= 5;
    return {
      total: notas.length, certas: conta((n) => n.altura === 'certa'), desafinadas: conta((n) => n.altura === 'desafinada'), outras: conta((n) => n.altura === 'outra'),
      faltaram: conta((n) => n.altura === 'faltou'), emendadas: conta((n) => n.tempo === 'emendada'), curtas: conta((n) => n.curta),
      noTempo: conta((n) => n.tempo === 'certo'), adiantadas: conta((n) => n.tempo === 'adiantado'), atrasadas: conta((n) => n.tempo === 'atrasado'),
      errosEmSalto: notas.filter((n, i) => n.altura === 'outra' && salto(i)).length,
      afinacaoGeral: soaram.length ? Math.round(M.mediana(soaram.map((n) => n.cents))) : 0,
      atrasoGeral: comHora.length ? M.mediana(comHora.map((n) => n.atraso)) : 0,
    };
  }

  // ---------- Ritmo ----------
  /** @param {number[]} alvos horas certas @param {number[]} golpes horas das palmas */
  function compararRitmo(alvos, golpes, folga = FOLGA_RITMO) {
    const custo = (i, j) => { const dt = Math.abs(golpes[j] - alvos[i]); return dt > JANELA_RITMO ? Infinity : dt / JANELA_RITMO; };
    const pares = alinhar(alvos.length, golpes.length, custo, { alvo: 0.6, tocado: 0.6 });
    const batidas = alvos.map((hora, i) => {
      if (pares[i] < 0) return { tempo: 'faltou' };
      const atraso = golpes[pares[i]] - hora;
      return { atraso, tempo: estadoDoTempo(atraso, folga), golpe: pares[i] };
    });
    const usados = new Set(pares);
    const sobras = golpes.filter((_, j) => !usados.has(j)), atrasos = batidas.filter((b) => b.atraso !== undefined).map((b) => b.atraso);
    const conta = (tempo) => batidas.filter((b) => b.tempo === tempo).length, geral = atrasos.length ? M.mediana(atrasos) : 0;
    return {
      batidas, sobras,
      resumo: {
        total: alvos.length, certas: conta('certo'), adiantadas: conta('adiantado'), atrasadas: conta('atrasado'), faltaram: conta('faltou'), sobraram: sobras.length,
        atrasoGeral: geral, espalhado: atrasos.length ? M.mediana(atrasos.map((a) => Math.abs(a - geral))) : 0, corrida: correu(alvos, batidas),
      },
    };
  }
  // Quanto a pessoa foi saindo do lugar do começo ao fim, em segundos (reta dos mínimos quadrados). Negativo = foi acelerando.
  function correu(alvos, batidas) {
    const pontos = batidas.map((b, i) => [alvos[i], b.atraso]).filter(([, a]) => a !== undefined);
    if (pontos.length < 6) return 0;
    const media = (k) => pontos.reduce((s, p) => s + p[k], 0) / pontos.length, mx = media(0), my = media(1);
    const cima = pontos.reduce((s, [x, y]) => s + (x - mx) * (y - my), 0), baixo = pontos.reduce((s, [x]) => s + (x - mx) ** 2, 0) || 1;
    return (cima / baixo) * (pontos[pontos.length - 1][0] - pontos[0][0]);
  }

  // ---------- O que estudar ----------
  // Só cita livro e exercício cujo conteúdo é conhecido. No resto, indica o tipo de estudo.
  const LONGAS = {
    flauta: 'Notas longas com o afinador, bem devagar. Moyse, "De la sonorité", começa por esse trabalho.',
    voz: 'Notas longas numa vogal só, com o afinador, sem empurrar o ar.',
    corda: 'Notas longas com o afinador, ouvindo a corda solta que combina.',
    sopro: 'Notas longas com o afinador, mantendo o ar firme até o fim.',
    tecla: 'Confira o Lá do app e do teclado: a afinação do teclado não muda com o toque.',
  };
  function indicarMelodia(r, { familia, tom, escala }) {
    const dicas = [], parte = (n) => n / Math.max(1, r.total);
    const por = (peso, titulo, texto) => dicas.push({ peso, titulo, texto });
    if (Math.abs(r.afinacaoGeral) > 12) por(2, `Tudo ${r.afinacaoGeral > 0 ? 'alto' : 'baixo'}, uns ${Math.abs(r.afinacaoGeral)} centésimos`, 'Afine antes de repetir: é o instrumento inteiro, não uma nota.');
    if (parte(r.outras) > 0.1 && r.errosEmSalto >= r.outras / 2) por(1 + parte(r.outras), 'Notas trocadas nos saltos', `Arpejos e intervalos de ${tom}, devagar, ouvindo a nota antes de tocar.`);
    else if (parte(r.outras) > 0.1) por(1 + parte(r.outras), 'Notas trocadas', `Escala de ${tom}: ${escala}.` + (familia === 'flauta' ? ' Taffanel & Gaubert, nº 4 dos "17 grandes exercícios", percorre as escalas em todos os tons.' : ' Suba e desça devagar, sem parar.'));
    if (parte(r.desafinadas) > 0.2 && Math.abs(r.afinacaoGeral) <= 12) por(parte(r.desafinadas), 'Afinação variando de nota para nota', LONGAS[familia]);
    const fora = r.adiantadas + r.atrasadas;
    if (parte(fora) > 0.2) por(parte(fora) + 0.1, r.adiantadas > r.atrasadas ? 'Entrando antes da hora' : 'Entrando depois da hora', 'Fale o ritmo contando os tempos, depois toque numa nota só com o metrônomo, mais devagar.');
    if (parte(r.faltaram) > 0.15) por(parte(r.faltaram) + 0.05, 'Notas que não soaram', 'Baixe a velocidade e toque um compasso por vez, até sair inteiro duas vezes seguidas.');
    if (parte(r.emendadas) > 0.1) por(parte(r.emendadas), 'Notas emendadas', familia === 'flauta' || familia === 'sopro' ? 'Estudo de articulação: "tu, tu, tu" numa nota só e depois na escala.' : 'Ataque cada nota de novo, mesmo quando ela se repete.');
    if (!dicas.length && Math.min(r.certas, r.noTempo) < 0.9 * r.total) por(0, 'Quase lá', 'Os erros são poucos e soltos. Repita só os compassos marcados, devagar, e volte ao trecho inteiro.');
    if (!dicas.length) por(0, 'Trecho seguro', 'Aumente um pouco a velocidade ou desligue a melodia guia.');
    return dicas.sort((a, b) => b.peso - a.peso).slice(0, 2);
  }

  function indicarRitmo(r) {
    const dicas = [], ms = Math.round(Math.abs(r.atrasoGeral) * 1000);
    const por = (titulo, texto) => dicas.push({ titulo, texto });
    if (Math.abs(r.corrida) > 0.06) por(r.corrida < 0 ? 'Foi acelerando' : 'Foi ficando para trás', 'Conte os tempos em voz alta com o metrônomo ligado. Depois desligue e confira se termina junto.');
    if (r.faltaram + r.sobraram > 0.25 * r.total) por('O desenho do ritmo ainda não fixou', 'Escute uma volta sem bater. Depois fale "tá" em cada batida e só então bata.');
    if (ms > 20 && r.espalhado < 0.03) por(`Tudo ${r.atrasoGeral < 0 ? 'adiantado' : 'atrasado'}, uns ${ms} ms`, 'Você está regular. Se isso se repetir sempre, meça o atraso do microfone; se já mediu, tente ouvir mais o bumbo.');
    if (r.espalhado >= 0.03) por('Batidas espalhadas', 'Bata só nos quatro tempos até ficar regular. Depois volte para este ritmo, mais devagar.');
    if (!dicas.length && r.certas < 0.9 * r.total) por('Quase lá', 'O tempo está firme, com poucas batidas fora. Repita o trecho olhando só para elas.');
    if (!dicas.length) por('Firme no tempo', 'Tente uma peça mais difícil, como o chimbal ou o ritmo da melodia, ou suba a velocidade.');
    return dicas.slice(0, 2);
  }

  /** Compasso com mais erros, para estudar separado. @returns {number} contado a partir do começo do trecho, ou -1 */
  function piorCompasso(notas, alvos) {
    const erros = [];
    notas.forEach((n, i) => { const c = Math.floor(alvos[i].ini / 16); erros[c] = (erros[c] || 0) + (n.altura === 'faltou' || n.altura === 'outra' ? 2 : n.altura === 'desafinada' || n.tempo !== 'certo' ? 1 : 0); });
    let pior = -1;
    erros.forEach((e, c) => { if (e > (pior < 0 ? 0 : erros[pior])) pior = c; });
    return pior;
  }

  return { alinhar, compararMelodia, compararRitmo, indicarMelodia, indicarRitmo, piorCompasso };
})();
