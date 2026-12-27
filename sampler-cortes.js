// Contas do corte: achar os ataques de um som comprido, dividir em partes iguais e calcular a velocidade. Não mexe na tela.
/** @typedef {{ hora: number, salto: number }} Ataque  hora em segundos; salto = quanto a força subiu ali. */
'use strict';
window.SamplerCortes = (() => {
  const S = window.Som, MENOR_PEDACO = 0.03; // segundos

  function misturarCanais(buffer) {
    const x = buffer.getChannelData(0).slice();
    for (let c = 1; c < buffer.numberOfChannels; c++) buffer.getChannelData(c).forEach((v, i) => { x[i] += v; });
    return x.map((v) => v / buffer.numberOfChannels);
  }

  /** Recua até 1 ms para cortar onde a onda cruza o zero, sem estalo. @param {Float32Array} x @param {number} taxa @param {number} hora @returns {number} segundos */
  function recuarAoZero(x, taxa, hora) {
    const alvo = Math.round(hora * taxa);
    for (let i = alvo; i > Math.max(0, alvo - taxa / 1000); i--) if (x[i] === 0 || x[i] * x[i - 1] < 0) return i / taxa;
    return alvo / taxa;
  }

  const soma = (lista, de, ate) => { let s = 0; for (let k = de; k < ate; k++) s += lista[k]; return s; };
  // Força de cada milissegundo em volta de um ponto. "agudo" mede a diferença entre amostras: um baixo contínuo por baixo quase some.
  function forcaPorMilissegundo(x, taxa, centro, agudo) {
    const bloco = Math.round(taxa / 1000), forca = [];
    for (let k = -25; k < 25; k++) {
      let s = 0;
      for (let i = centro + k * bloco; i < centro + (k + 1) * bloco; i++) s += ((x[i] || 0) - (agudo ? x[i - 1] || 0 : 0)) ** 2;
      forca.push(s);
    }
    return forca;
  }

  /** Som.acharBatidas erra alguns milésimos. Aqui o corte vai para onde a força sobe de repente. @returns {Ataque} */
  function afinarAtaque(x, taxa, hora) {
    const centro = Math.round(hora * taxa), bloco = Math.round(taxa / 1000), forca = forcaPorMilissegundo(x, taxa, centro, true);
    let subida = 25, maior = -Infinity;
    for (let k = 4; k < forca.length - 4; k++) {
      const quanto = soma(forca, k, k + 4) - soma(forca, k - 4, k);
      if (quanto > maior * 1.0001) { maior = quanto; subida = k; }
    }
    const pico = Math.max(...forca.slice(subida, subida + 4)), fundo = Math.max(...forca.slice(Math.max(0, subida - 8), Math.max(1, subida - 3)));
    // O começo é o primeiro milissegundo acima do fundo. Um bumbo pode ter só um estalo e cair logo em seguida.
    let comeco = Math.max(0, subida - 3);
    while (comeco < subida + 3 && forca[comeco] <= fundo + 0.05 * (pico - fundo)) comeco++;
    const cheia = forcaPorMilissegundo(x, taxa, centro, false), salto = soma(cheia, subida, subida + 4) - soma(cheia, subida - 4, subida);
    return { hora: recuarAoZero(x, taxa, Math.max(0, centro + (comeco - 25) * bloco) / taxa), salto: Math.sqrt(Math.max(0, salto) / (4 * bloco)) };
  }

  // Um som que já começa forte não tem silêncio antes, e o primeiro golpe passaria batido.
  function comecaForte(x, taxa) {
    const pico = (de, ate) => { let m = 0; for (let i = de; i < ate; i++) m = Math.max(m, Math.abs(x[i])); return m; };
    return pico(0, Math.min(x.length, taxa * 0.01)) > 0.1 * pico(0, x.length);
  }

  /**
   * Analisa um minuto por vez, para a tela não travar.
   * @param {AudioBuffer} buffer @param {(parte: number) => void} [progresso] de 0 a 1 @returns {Promise<Ataque[]>} do mais forte ao mais fraco
   */
  async function acharAtaques(buffer, progresso) {
    const x = misturarCanais(buffer), taxa = buffer.sampleRate, minuto = 60 * taxa, borda = taxa / 2, ataques = [];
    for (let i = 0; i < x.length; i += minuto) {
      const de = Math.max(0, i - borda), golpes = S.acharBatidas(x.subarray(de, Math.min(x.length, i + minuto + borda)), taxa).map((g) => de / taxa + g.inicio);
      for (const hora of golpes) if (hora * taxa >= i && hora * taxa < i + minuto) ataques.push(afinarAtaque(x, taxa, hora));
      if (progresso) progresso(Math.min(1, (i + minuto) / x.length));
      await new Promise((r) => setTimeout(r));
    }
    if (comecaForte(x, taxa) && !ataques.some((a) => a.hora < MENOR_PEDACO)) ataques.push({ hora: 0, salto: Infinity });
    return ataques.sort((a, b) => b.salto - a.salto);
  }

  /** @param {Ataque[]} ataques @param {number} ini @param {number} fim @param {number} sensibilidade de 0 (só o mais forte) a 100 (todos) @returns {number[]} cortes em segundos */
  function escolherCortes(ataques, ini, fim, sensibilidade) {
    const dentro = ataques.filter((a) => a.hora >= ini && a.hora < fim - 0.01), forte = dentro.find((a) => a.salto < Infinity)?.salto || 0;
    const minimo = forte * (1 - sensibilidade / 100) ** 2;
    return dentro.filter((a) => a.salto >= minimo).map((a) => a.hora).sort((a, b) => a - b).filter((hora, i, l) => !i || hora - l[i - 1] > MENOR_PEDACO);
  }

  /** @param {number} ini @param {number} fim @param {number} partes @returns {number[]} */
  const dividirIgual = (ini, fim, partes) => Array.from({ length: partes }, (_, i) => ini + (fim - ini) * i / partes);

  /** Supõe 4 batidas por compasso e escolhe quantos compassos deixam a velocidade entre 70 e 140. @param {number} segundos @returns {{ bpm: number, compassos: number }|null} null se for curto demais */
  function velocidadeDoTrecho(segundos) {
    let bpm = 240 / segundos, compassos = 1;
    while (bpm < 70) { bpm *= 2; compassos *= 2; }
    return bpm < 140 ? { bpm, compassos } : null;
  }

  return { recuarAoZero, acharAtaques, escolherCortes, dividirIgual, velocidadeDoTrecho };
})();
