// Atraso da caixa de som e aviso de microfone mudo. Usado no modo de 1 jogador e na batalha.
// O atraso é o caminho todo: do PC à caixa, da caixa ao microfone e de volta. Bluetooth passa fácil de 200 ms.
'use strict';
window.Atraso = (() => {
  const CHAVE = 'canto-atraso-por-saida', ULTIMA = 'canto-saida', MAXIMO = 1000;
  const CLIQUES = 10, DE_AQUECER = 2, INTERVALO = 1.4; // o intervalo precisa ser maior que o maior atraso, senão um clique passa por outro
  let nome = '';
  try { nome = localStorage.getItem(ULTIMA) || ''; } catch { /* sem guardar: vale o padrão do Windows */ }

  const lerTudo = () => { try { return JSON.parse(localStorage.getItem(CHAVE)) || {}; } catch { return {}; } };
  /** @returns {?number} o atraso desta saída em ms, ou null para o automático */
  const ler = () => lerTudo()[nome] ?? null;
  /** Vale só para a saída de som em uso. Zero ou null volta ao automático. */
  function guardar(ms) {
    const tudo = lerTudo();
    if (ms) tudo[nome] = Math.min(MAXIMO, ms); else delete tudo[nome];
    try { localStorage.setItem(CHAVE, JSON.stringify(tudo)); } catch { /* vale só nesta vez */ }
  }

  // "Padrão - Alto-falantes (JBL)" vira "Alto-falantes (JBL)".
  const semPrefixo = (rotulo) => rotulo.replace(/^(padr[ãa]o|default)\s*[-–]\s*/i, '');
  /** Descobre a saída de som do Windows. O nome só aparece depois de o microfone ser liberado; antes, vale o da última vez. @returns {Promise<string>} */
  async function acharSaida() {
    try {
      const saidas = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audiooutput' && d.label);
      const padrao = saidas.find((d) => d.deviceId === 'default') || saidas[0];
      if (padrao) { nome = semPrefixo(padrao.label); localStorage.setItem(ULTIMA, nome); }
    } catch { /* fica o último nome conhecido */ }
    return nome;
  }

  /** @returns {string} "automático" ou "240 ms", com o nome da saída */
  const texto = (ms) => (ms ? ms + ' ms' : 'automático') + (nome ? ', em ' + nome : '');

  /**
   * Quanto o som demora para sair e quanto a voz demora ao todo, em segundos. Com medida, vale ela: o navegador não enxerga o atraso da caixa Bluetooth.
   * @param {{outputLatency?: number, baseLatency?: number}} ctx
   * @param {number} entrada demora do microfone, em segundos
   */
  function caminho(ctx, entrada, ms = ler()) {
    const doNavegador = ctx.outputLatency || ctx.baseLatency || 0;
    return ms ? { saida: Math.max(0, ms / 1000 - entrada), total: ms / 1000 } : { saida: doNavegador, total: doNavegador + entrada };
  }

  /**
   * Toca os cliques e escuta. Serve o clique que o microfone ouve da caixa ou a palma batida junto com ele.
   * @param {AudioContext} ctx @param {AudioNode} destino
   * @returns {{ouvir: (amostras: Float32Array) => ?{ms: ?number}}} chamar a cada quadro; responde quando termina
   */
  function criarMedida(ctx, destino) {
    const primeiro = ctx.currentTime + 1, cliques = [], batidas = [];
    for (let i = 0; i < CLIQUES; i++) {
      const t = primeiro + i * INTERVALO, osc = ctx.createOscillator(), g = ctx.createGain();
      osc.frequency.value = 1400;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + 0.002); g.gain.setValueAtTime(1, t + 0.04); g.gain.linearRampToValueAtTime(0, t + 0.05);
      osc.connect(g).connect(destino); osc.start(t); osc.stop(t + 0.06);
      if (i >= DE_AQUECER) cliques.push(t); // os primeiros são para pegar o ritmo
    }
    let fundo = 0.005;
    const ouvir = (amostras) => {
      const agora = ctx.currentTime, limite = Math.max(0.03, fundo * 6), i = amostras.findIndex((x) => Math.abs(x) > limite);
      if (i < 0) fundo = fundo * 0.95 + window.Motor.volume(amostras) * 0.05;
      else {
        const quando = agora - (amostras.length - i) / ctx.sampleRate;
        if (!batidas.length || quando - batidas.at(-1) > 0.3) batidas.push(quando);
      }
      if (agora < cliques.at(-1) + MAXIMO / 1000 + 0.2) return null;
      const atraso = window.Motor.calcularAtraso(cliques, batidas, MAXIMO / 1000);
      return { ms: atraso === null ? null : Math.max(10, Math.min(MAXIMO, Math.round(atraso * 100) * 10)) };
    };
    return { ouvir };
  }

  // ---------- Microfone mudo ----------
  const SEM_VOZ = 0.004, SEM_SINAL = 0.0003, ESPERA = 4; // volumes de 0 a 1 e segundos
  /**
   * Percebe o microfone que não chega ao PC. Antes de ouvir alguém, basta faltar voz na hora de cantar; depois, só o silêncio total avisa, porque a pessoa pode ter parado.
   * @returns {(t: number, forca: number, horaDeCantar: boolean) => boolean} true enquanto o aviso deve aparecer
   */
  function criarVigia() {
    let ouviu = false, mudo = 0, antes = null, aviso = false;
    return (t, forca, horaDeCantar) => {
      const passou = antes === null ? 0 : Math.min(0.1, Math.max(0, t - antes));
      antes = t;
      if (forca >= SEM_VOZ) { ouviu = true; mudo = 0; aviso = false; }
      else if (horaDeCantar && (!ouviu || forca < SEM_SINAL)) mudo += passou;
      if (mudo >= ESPERA) aviso = true;
      return aviso;
    };
  }
  /** Mostra ou esconde a faixa de aviso. Vazio esconde. */
  function avisarMudo(quem) {
    let faixa = document.getElementById('semMicrofone');
    if (!faixa) { if (!quem) return; faixa = document.createElement('p'); faixa.id = 'semMicrofone'; faixa.setAttribute('role', 'alert'); document.body.append(faixa); }
    const escrito = quem ? 'O PC não está ouvindo ' + quem + '. Confira o cabo, a chave do microfone e o ganho na placa.' : '';
    if (faixa.textContent !== escrito) faixa.textContent = escrito;
    faixa.hidden = !quem;
  }

  return { MAXIMO, ler, guardar, acharSaida, texto, semPrefixo, caminho, criarMedida, criarVigia, avisarMudo };
})();
