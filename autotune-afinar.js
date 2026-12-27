// Afinação da área Autotune: lê a voz, decide a nota certa a cada 10 ms e refaz a voz nessa nota.
// Usa motor.js e som.js. Não mexe na tela nem toca som, para poder ser testado sozinho (autotune-testes.html).
(function (raiz) {
  'use strict';
  const M = raiz.Motor, S = raiz.Som;
  const PASSO = 0.01;       // lerAlturas devolve uma altura a cada 10 ms
  const TROCA = 0.2;        // semitons a mais para trocar de nota: sem isto a voz no meio de duas fica tremendo
  const PORTA = 0.025;      // abaixo desta parte do pico é respiro ou chiado, que o compressor deixaria alto
  const TOLERANCIA_PORTA = 12; // quadros abertos antes e depois da voz, para não comer consoante
  const CONCORDAM = 0.7;    // de 0 a 1: quanto as notas precisam errar para o mesmo lado
  const LENTO = 0.25;       // segundos que a afinação leva no controle mais lento
  const GRAUS = { maior: [0, 2, 4, 5, 7, 9, 11], menor: [0, 2, 3, 5, 7, 8, 10] };
  const TODAS = new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  const respirar = () => new Promise((r) => setTimeout(r));

  const maiorPico = (x) => { let p = 0; for (let i = 0; i < x.length; i++) p = Math.max(p, Math.abs(x[i])); return p; };

  // Ganho de 0 a 1 por quadro: abre um pouco antes da voz e fecha um pouco depois.
  function curvaDaPorta(forca) {
    const corte = forca.reduce((a, v) => Math.max(a, v), 0) * PORTA, aberta = new Float32Array(forca.length);
    forca.forEach((v, i) => {
      if (v < corte) return;
      aberta.fill(1, Math.max(0, i - TOLERANCIA_PORTA), i + TOLERANCIA_PORTA + 1);
    });
    return aberta;
  }

  function calarChiado(x, taxa, forca) {
    const aberta = curvaDaPorta(forca), limpa = new Float32Array(x.length), liso = 1 - Math.exp(-1 / (0.012 * taxa));
    let ganho = 0;
    for (let i = 0; i < x.length; i++) {
      ganho += (aberta[Math.min(aberta.length - 1, Math.floor(i / taxa / PASSO))] - ganho) * liso;
      limpa[i] = x[i] * ganho;
    }
    return limpa;
  }

  // Frases: trechos com voz separados por pelo menos 0,35 s de silêncio. Tempos em segundos.
  function acharFrases(forca) {
    const corte = forca.reduce((a, v) => Math.max(a, v), 0) * 0.06, frases = [];
    forca.forEach((v, i) => {
      if (!corte || v < corte) return;
      const t = i * PASSO, ultima = frases[frases.length - 1];
      if (ultima && t - ultima.fim < 0.35) ultima.fim = t + PASSO;
      else frases.push({ inicio: t, fim: t + PASSO });
    });
    return frases;
  }

  // cortarNotas acha quanto a voz inteira está acima ou abaixo do piano. Isso só vale se as notas concordam:
  // quem erra ora para cima, ora para baixo daria uma média sem sentido, e a voz iria para a nota vizinha.
  function desvioConfiavel(notas, afina) {
    let x = 0, y = 0, total = 0;
    for (const n of notas) { const p = n.fim - n.inicio; total += p; x += p * Math.cos(2 * Math.PI * n.altura); y += p * Math.sin(2 * Math.PI * n.altura); }
    return total && Math.hypot(x, y) / total >= CONCORDAM ? afina : 0;
  }

  /**
   * Prepara a voz uma vez só; os controles usam o resultado.
   * @param {Float32Array} amostras voz em um canal
   * @param {number} taxa amostras por segundo
   * @returns {Promise<object>} { amostras, limpa, taxa, midi, frases, afina, escalaAchada, notas }
   */
  async function prepararVoz(amostras, taxa) {
    const { midi, forca, curta } = await S.lerAlturas(amostras, taxa);
    const cortadas = S.cortarNotas({ midi, forca, curta }), afina = desvioConfiavel(cortadas.notas, cortadas.afina);
    const notas = cortadas.notas.map((n) => ({ ...n, midi: Math.round(n.altura - afina) }));
    return { amostras, limpa: calarChiado(amostras, taxa, forca), taxa, midi, frases: acharFrases(forca), afina, notas, escalaAchada: S.escalaDasNotas(notas), prontas: new Map() };
  }

  /**
   * Traduz a escolha da tela para uma escala.
   * @param {string} escolha 'auto', 'todas' ou '9:menor' (tônica de 0 a 11 e modo)
   * @param {object|null} achada o que escalaDasNotas achou na voz
   * @returns {{tom: number, notas: Set<number>, harmonia: Set<number>, nome: string}}
   */
  function escalaEscolhida(escolha, achada) {
    const reserva = achada || { tom: 0, notas: new Set(GRAUS.maior), nome: 'Dó maior' };
    if (escolha === 'auto') return { ...reserva, harmonia: reserva.notas };
    if (escolha === 'todas') return { tom: reserva.tom, notas: TODAS, harmonia: reserva.notas, nome: 'as 12 notas' };
    const [tom, modo] = escolha.split(':');
    if (!GRAUS[modo] || !(tom >= 0 && tom < 12)) throw new Error(`tom "${escolha}" não existe; o esperado é "auto", "todas" ou algo como "9:menor".`);
    const notas = new Set(GRAUS[modo].map((g) => (g + Number(tom)) % 12));
    return { tom: Number(tom), notas, harmonia: notas, nome: `${M.NOMES[tom]} ${modo}` };
  }

  // Nota certa de cada quadro. Segura a nota atual até a voz estar claramente em outra.
  function notasCertas(midi, escala, afina) {
    let atual = null;
    return midi.map((m) => {
      if (m === null) return (atual = null);
      const { certa } = M.compararEscala(m, { notas: escala.notas, afina });
      const longeDaAtual = atual === null ? Infinity : Math.abs(m - afina - atual);
      if (longeDaAtual > Math.abs(m - afina - certa) + TROCA) atual = certa;
      return atual;
    });
  }

  // Robô: tudo na mesma nota, a tônica mais perto do meio da voz.
  function notaFixa(midi, tom) {
    const cantadas = midi.filter((m) => m !== null);
    if (!cantadas.length) return midi.map(() => null);
    const meio = M.mediana(cantadas), nota = tom + 12 * Math.round((meio - tom) / 12);
    return midi.map((m) => (m === null ? null : nota));
  }

  // "velocidade" de 0 a 1 vira o tempo, em segundos, que a voz leva para escorregar até a nota. 1 = na hora.
  const tempoDaVelocidade = (velocidade) => LENTO * (1 - velocidade) ** 2;

  // Altura final de cada quadro. A correção cresce aos poucos; por isso, no lento, o vibrato sobrevive.
  function alturasAfinadas(midi, certas, forca, velocidade) {
    const tempo = tempoDaVelocidade(velocidade), passo = tempo < PASSO / 4 ? 1 : 1 - Math.exp(-PASSO / tempo);
    let correcao = 0;
    return midi.map((m, i) => {
      if (m === null) { correcao = 0; return null; }
      correcao += (certas[i] - m - correcao) * passo;
      return m + forca * correcao;
    });
  }

  /**
   * @param {object} voz resultado de prepararVoz
   * @param {{forca: number, velocidade: number, umaNota?: boolean}} ajustes forca e velocidade de 0 a 1
   * @param {object} escala resultado de escalaEscolhida
   * @returns {{certas: Array<number|null>, alturas: Array<number|null>}} um valor a cada 10 ms
   */
  function afinar(voz, ajustes, escala) {
    const certas = ajustes.umaNota ? notaFixa(voz.midi, escala.tom) : notasCertas(voz.midi, escala, voz.afina);
    return { certas, alturas: alturasAfinadas(voz.midi, certas, ajustes.forca, ajustes.velocidade) };
  }

  // Quantos semitons somar em cada nota certa para fazer a segunda voz dentro da escala.
  function distanciaDaHarmonia({ graus = 0, oitava = 0, cents = 0 }, escala) {
    return (certa) => 12 * oitava + cents / 100 + (graus ? S.grau(certa, graus, escala.harmonia) - certa : 0);
  }

  // mudarVoz arredonda a volta da onda para um número inteiro de amostras, o que desafina até uns 14 cents no agudo.
  // Aqui a conta parte da mesma volta arredondada, e o erro some.
  function semitonsExatos(taxa, cantada, desejada) {
    const volta = Math.round(taxa / M.midiParaHz(cantada));
    return 12 * Math.log2(volta * M.midiParaHz(desejada) / taxa);
  }

  function cantarEm(voz, desejadas) {
    let ultima = 0;
    return S.mudarVoz(voz.limpa, voz.taxa, voz.midi, (t) => {
      const q = Math.min(desejadas.length - 1, Math.round(t / PASSO));
      if (desejadas[q] !== null) ultima = semitonsExatos(voz.taxa, voz.midi[q], desejadas[q]);
      return ultima;
    });
  }

  /**
   * Refaz a voz em cada camada pedida (principal, dobra grave, harmonias). Guarda as prontas: mexer só no eco não refaz a voz.
   * @param {object} voz resultado de prepararVoz
   * @param {object} afinada resultado de afinar
   * @param {object} escala resultado de escalaEscolhida
   * @param {Array<{graus?: number, oitava?: number, cents?: number}>} camadas
   * @param {string} chave muda quando a afinação muda
   * @returns {Promise<Float32Array[]>}
   */
  async function cantarCamadas(voz, afinada, escala, camadas, chave) {
    if (voz.chave !== chave) { voz.prontas.clear(); voz.chave = chave; }
    const saidas = [];
    for (const camada of camadas) {
      const id = [camada.graus || 0, camada.oitava || 0, camada.cents || 0].join();
      if (!voz.prontas.has(id)) {
        const distancia = distanciaDaHarmonia(camada, escala);
        voz.prontas.set(id, cantarEm(voz, afinada.alturas.map((a, i) => (a === null ? null : a + distancia(afinada.certas[i])))));
        await respirar();
      }
      saidas.push(voz.prontas.get(id));
    }
    return saidas;
  }

  raiz.Autotune = Object.assign(raiz.Autotune || {}, {
    PASSO, maiorPico, prepararVoz, escalaEscolhida, notasCertas, notaFixa, alturasAfinadas, tempoDaVelocidade, afinar, cantarCamadas, acharFrases, curvaDaPorta, desvioConfiavel,
  });
})(window);
