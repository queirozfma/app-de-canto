// Voz guia no fone: a música vai para a caixa e a voz original só para quem canta. Usado nos dois modos.
// Com o fone em outra saída há dois relógios de som. Eles são acertados no começo e corrigidos quando se afastam.
'use strict';
window.Fone = (() => {
  const GUARDADO = 'canto-fone', A = window.Atraso;
  const MODOS = { juntas: 'Junto com a música', outra: 'No fone, em outra saída', placa: 'No fone, na saída direita da placa' };
  const DICAS = {
    juntas: 'A voz guia sai na mesma caixa que a música.',
    outra: 'A música fica na saída padrão do Windows. Para ouvir a sua voz no fone, use o botão DIRECT MONITOR da placa, em volume baixo para não apitar.',
    placa: 'Atenção: só funciona com o cabo da saída 2 (R) desligado da caixa. A música sai na esquerda e a voz guia na direita. Com o cabo ligado, a voz guia sai na caixa.',
  };
  const TOLERA = 0.03, DEMAIS = 0.12, LEITURAS = 40; // segundos de diferença entre fone e caixa; quadros na média
  const padrao = { modo: 'juntas', id: '', nome: '', volume: 60, musica: 25 };
  let escolha = { ...padrao };
  try { escolha = { ...padrao, ...JSON.parse(localStorage.getItem(GUARDADO)) }; } catch { /* fica o padrão */ }
  if (!MODOS[escolha.modo]) escolha.modo = 'juntas';
  const guardar = () => { try { localStorage.setItem(GUARDADO, JSON.stringify(escolha)); } catch { /* vale só nesta vez */ } };
  const forca = (v) => (v / 100) ** 2;
  let emUso = null; // o som aberto agora, para os controles valerem na hora

  /** Saídas de som com nome, sem os atalhos do Windows, e o nome da saída padrão. @returns {Promise<{lista: {id: string, nome: string}[], daMusica: string}>} */
  async function listarSaidas() {
    const todas = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audiooutput' && d.label);
    const atalho = todas.find((d) => d.deviceId === 'default');
    return { lista: todas.filter((d) => !['default', 'communications'].includes(d.deviceId)).map((d) => ({ id: d.deviceId, nome: d.label })), daMusica: atalho ? A.semPrefixo(atalho.label) : '' };
  }
  /** O fone escolhido, se estiver ligado e não for a mesma saída da música. @returns {{id: ?string, motivo: string}} */
  function conferirFone({ lista, daMusica }, { id, nome }) {
    const achado = lista.find((d) => d.id === id) || (nome && lista.find((d) => d.nome === nome));
    if (!achado) return { id: null, motivo: nome ? 'Não achei o fone "' + nome + '".' : 'Escolha qual saída é o fone.' };
    if (achado.nome === daMusica) return { id: null, motivo: 'O fone escolhido é a mesma saída da música.' };
    return { id: achado.id, motivo: '' };
  }

  function mostrarFaixa(escrito) {
    let faixa = document.getElementById('semFone');
    if (!faixa) { if (!escrito) return; faixa = document.createElement('p'); faixa.id = 'semFone'; faixa.setAttribute('role', 'alert'); document.body.append(faixa); }
    faixa.textContent = escrito; faixa.hidden = !escrito;
    clearTimeout(faixa.some);
    if (escrito) faixa.some = setTimeout(() => { faixa.hidden = true; }, 7000);
  }

  const doMeio = (lista) => [...lista].sort((a, b) => a - b)[lista.length >> 1];
  /** Em que ponto do relógio deste som está o que se ouve agora. */
  const ouvindo = (ctx) => ctx.currentTime - (ctx.outputLatency || ctx.baseLatency || 0);

  /** Um só relógio: voz junto com a música, ou uma em cada lado da placa. */
  function abrirNaPlaca(ctx, separada) {
    const guia = ctx.createGain();
    let musica = ctx.destination, musicaNoFone = null;
    if (separada) {
      const lados = ctx.createChannelMerger(2);
      const mono = () => { const g = ctx.createGain(); g.channelCount = 1; g.channelCountMode = 'explicit'; return g; };
      lados.connect(ctx.destination);
      musica = mono(); musica.connect(lados, 0, 0);
      musicaNoFone = mono(); musicaNoFone.connect(lados, 0, 1);
      const direita = mono(); guia.connect(direita).connect(lados, 0, 1);
    }
    return { ctx, guia, musica, musicaNoFone, paraFone: (t) => t, medir() {}, limpar() {} };
  }

  /** Dois relógios: um segundo som, ligado à saída do fone. */
  async function abrirEmOutra(ctx, id, sobra) {
    const outro = new AudioContext({ latencyHint: 'interactive' });
    try { await outro.setSinkId(id); await outro.resume(); } catch (e) { outro.close(); throw e; }
    const guia = outro.createGain(), musicaNoFone = outro.createGain(), leituras = [];
    guia.connect(outro.destination); musicaNoFone.connect(outro.destination);
    const medir = () => { leituras.push(ouvindo(outro) - ouvindo(ctx)); if (leituras.length > LEITURAS) leituras.shift(); };
    for (let i = 0; i < 15; i++) { await new Promise((r) => setTimeout(r, 12)); medir(); }
    // sobra: o que a caixa atrasa além do que o navegador sabe (medido em "Medir atraso").
    return { ctx: outro, guia, musica: ctx.destination, musicaNoFone, medir, limpar: () => { leituras.length = 0; }, cheio: () => leituras.length >= 15, paraFone: (t) => t + doMeio(leituras) + sobra };
  }

  /**
   * Abre as saídas de som de uma sessão.
   * @param {AudioContext} ctx o som da música
   * @param {{entrada: number, junto: () => number}} opcoes entrada: demora do microfone; junto: volume da música, usado quando a voz sai na mesma caixa
   * @returns {Promise<object>} musica (onde ligar a música), tocarGuia, ligar, acompanhar, pausar, fechar
   */
  async function abrir(ctx, { entrada = 0.01, junto = () => 1 } = {}) {
    let via = null, mudo = false, ligada = true, pausada = false;
    const pecas = [];
    if (escolha.modo === 'outra') {
      const { id, motivo } = conferirFone(await listarSaidas(), escolha);
      try {
        if (!id) throw new Error(motivo);
        via = await abrirEmOutra(ctx, id, A.caminho(ctx, entrada).saida - A.caminho(ctx, entrada, null).saida);
      } catch (e) { mudo = true; mostrarFaixa((motivo || 'O fone não abriu: ' + e.message) + ' A música toca sem a voz guia.'); }
    }
    if (!via) via = abrirNaPlaca(ctx, escolha.modo === 'placa');

    const acertarVolumes = () => {
      const separada = escolha.modo !== 'juntas';
      via.guia.gain.value = mudo || !ligada ? 0 : separada ? forca(escolha.volume) : junto();
      if (via.musicaNoFone) via.musicaNoFone.gain.value = mudo ? 0 : forca(escolha.musica);
    };
    if (escolha.modo === 'juntas') via.guia.connect(ctx.destination);

    function soltar(p) { p.fontes.forEach((f) => { try { f.stop(); } catch { /* já tinha parado */ } f.disconnect(); }); p.fontes = []; }
    function porParaTocar(p) {
      soltar(p);
      p.comeco = via.paraFone(p.zero);
      const agora = via.ctx.currentTime + 0.02, atrasado = Math.max(0, agora - p.comeco), de = p.de + atrasado * p.ritmo;
      for (const [som, destino] of [[p.voz, via.guia], [via.musicaNoFone && p.musica, via.musicaNoFone]]) {
        if (!som || de >= som.duration) continue;
        const f = via.ctx.createBufferSource();
        f.buffer = som; f.playbackRate.value = p.ritmo; f.connect(destino); f.start(Math.max(agora, p.comeco), de);
        p.fontes.push(f);
      }
    }
    const calar = (escrito) => { if (mudo) return; mudo = true; acertarVolumes(); mostrarFaixa(escrito); };
    const conferir = async () => { if (escolha.modo === 'outra' && !mudo && !conferirFone(await listarSaidas(), escolha).id) calar('O fone foi desligado. A voz guia parou e a música continua.'); };
    if (escolha.modo === 'outra') { navigator.mediaDevices.addEventListener('devicechange', conferir); via.ctx.onerror = () => calar('O fone parou de responder. A voz guia parou e a música continua.'); }
    acertarVolumes();

    const som = {
      musica: via.musica,
      acertarVolumes,
      ligar(sim) { ligada = sim; acertarVolumes(); },
      /** Toca a voz na mesma hora que a música. zero: hora no relógio da música; de: ponto do arquivo, em segundos. */
      tocarGuia({ voz, musica = null, zero, de = 0, ritmo = 1 }) {
        const p = { voz, musica: escolha.modo === 'juntas' ? null : musica, zero, de, ritmo, fontes: [], comeco: 0 };
        if (mudo) return;
        pecas.push(p); porParaTocar(p);
      },
      /** Chamar a cada quadro. Corrige a diferença entre fone e caixa numa pausa do canto, ou na hora se ficou grande. @returns {number} diferença em segundos */
      acompanhar(pausaNoCanto) {
        via.medir();
        if (mudo || pausada || !via.cheio || !via.cheio()) return 0;
        const agora = via.ctx.currentTime;
        while (pecas.length > 1 && agora > pecas[0].comeco + (pecas[0].voz.duration - pecas[0].de) / pecas[0].ritmo) soltar(pecas.shift());
        if (!pecas.length) return 0;
        const diferenca = via.paraFone(pecas[0].zero) - pecas[0].comeco;
        if (Math.abs(diferenca) > DEMAIS || (pausaNoCanto && Math.abs(diferenca) > TOLERA)) pecas.forEach(porParaTocar);
        return diferenca;
      },
      async pausar(sim) {
        pausada = sim;
        if (via.ctx === ctx) return;
        via.limpar(); // o que foi medido antes da pausa não vale mais
        await (sim ? via.ctx.suspend() : via.ctx.resume());
      },
      parar() { pecas.forEach(soltar); pecas.length = 0; },
      fechar() {
        som.parar();
        if (navigator.mediaDevices) navigator.mediaDevices.removeEventListener('devicechange', conferir);
        if (via.ctx !== ctx) via.ctx.close();
        if (emUso === som) emUso = null;
      },
    };
    return (emUso = som);
  }

  // ---------- Painel ----------
  const criar = (tipo, dados = {}, ...dentro) => { const e = Object.assign(document.createElement(tipo), dados); e.append(...dentro); return e; };
  const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

  /** Um bipe só na saída pedida, para conferir a ligação. */
  async function bipar(noFone, dizer) {
    let ctx = null;
    try {
      ctx = new AudioContext();
      if (noFone && escolha.modo === 'outra') {
        const { id, motivo } = conferirFone(await listarSaidas(), escolha);
        if (!id) { dizer(motivo); return; }
        await ctx.setSinkId(id);
      }
      await ctx.resume();
      const osc = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + 0.1;
      osc.frequency.value = noFone ? 880 : 440;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.25, t + 0.02); g.gain.setValueAtTime(0.25, t + 0.6); g.gain.linearRampToValueAtTime(0, t + 0.65);
      osc.connect(g);
      if (escolha.modo === 'placa') { const lados = ctx.createChannelMerger(2); g.connect(lados, 0, noFone ? 1 : 0); lados.connect(ctx.destination); } else g.connect(ctx.destination);
      osc.start(t); osc.stop(t + 0.7);
      dizer(noFone ? 'Bipe agudo no fone. Se saiu na caixa, a ligação está trocada.' : 'Bipe grave na caixa.');
      await dormir(1200);
    } catch (e) { dizer('Não deu para tocar o bipe: ' + e.message); }
    finally { if (ctx) ctx.close(); }
  }

  /** A saída mais provável de ser o fone: a já usada, depois a que tem nome de fone, depois a do próprio PC, depois qualquer outra. */
  function acharFone({ lista, daMusica }, { id, nome }) {
    const outras = lista.filter((d) => d.nome !== daMusica);
    return outras.find((d) => d.id === id) || (nome && outras.find((d) => d.nome === nome)) || outras.find((d) => /fone|headphone|headset/i.test(d.nome)) || outras.find((d) => /realtek|high definition audio device/i.test(d.nome)) || outras[0] || null;
  }

  /** Monta os controles dentro do elemento dado. A caixinha "playback" da página liga e desliga a voz só no fone com um clique. */
  function montarPainel(onde) {
    const modo = criar('select', { id: 'foneModo' }, ...Object.entries(MODOS).map(([value, textContent]) => criar('option', { value, textContent })));
    const saida = criar('select', { id: 'foneSaida' }), dica = criar('span', { id: 'foneDica', className: 'dica' });
    const controle = (id, campo) => { const e = criar('input', { id, type: 'range', min: 0, max: 100, value: escolha[campo] }); e.oninput = () => { escolha[campo] = Number(e.value); guardar(); if (emUso) emUso.acertarVolumes(); }; return e; };
    const testarFone = criar('button', { textContent: 'Testar fone' }), testarCaixa = criar('button', { textContent: 'Testar caixa' });
    const rotuloSaida = criar('label', {}, 'Fone ', saida), soFone = criar('span', { className: 'soFone' }, criar('label', {}, 'Volume da voz guia ', controle('foneVolume', 'volume')), criar('label', {}, 'Música no fone ', controle('foneMusica', 'musica')), testarFone, testarCaixa);
    const dizer = (t) => { dica.textContent = t; };
    const mostrar = () => { rotuloSaida.hidden = escolha.modo !== 'outra'; soFone.hidden = escolha.modo === 'juntas'; dizer(DICAS[escolha.modo]); };
    const encher = async (pedir) => {
      if (escolha.modo !== 'outra') return;
      let achadas = await listarSaidas();
      if (!achadas.lista.length && pedir) { // os nomes só aparecem com o microfone liberado
        const fluxo = await navigator.mediaDevices.getUserMedia({ audio: true });
        fluxo.getTracks().forEach((f) => f.stop());
        achadas = await listarSaidas();
      }
      const outras = achadas.lista.filter((d) => d.nome !== achadas.daMusica), certo = outras.find((d) => d.id === escolha.id) || outras.find((d) => d.nome === escolha.nome);
      saida.replaceChildren(criar('option', { value: '', textContent: certo || !escolha.nome ? 'Escolha o fone' : escolha.nome + ' (desligado)' }), ...outras.map((d) => criar('option', { value: d.id, textContent: d.nome })));
      saida.value = certo ? certo.id : '';
      if (pedir && !outras.length) dizer('O Windows só mostra uma saída de som. Ligue o fone em outra saída do PC, ou use a saída direita da placa.');
    };
    modo.value = escolha.modo;
    const playback = document.getElementById('playback');
    const pintarBotao = () => { if (playback) playback.checked = escolha.modo !== 'juntas'; };
    const contar = (escrito, erro) => { dizer(escrito); mostrarFaixa(escrito); if (erro) dica.setAttribute('role', 'alert'); };
    async function ligarPlayback() {
      if (escolha.modo !== 'juntas') { modo.value = 'juntas'; modo.onchange(); contar('Playback desligado: a voz original volta a sair junto com a música.'); return; }
      playback.disabled = true;
      try {
        let achadas = await listarSaidas();
        if (!achadas.lista.length) { (await navigator.mediaDevices.getUserMedia({ audio: true })).getTracks().forEach((f) => f.stop()); achadas = await listarSaidas(); }
        const fone = acharFone(achadas, escolha);
        if (fone) { escolha.id = fone.id; escolha.nome = fone.nome; }
        modo.value = fone ? 'outra' : 'placa'; modo.onchange();
        contar(fone ? 'Playback ligado: a voz original sai só em "' + fone.nome + '". Se o fone está em outro lugar, troque em "Fone".' : 'Só achei uma saída de som. Tire da placa o cabo da saída 2 (R) da caixa, senão a voz original sai nela também.', !fone);
      } catch (e) { contar('Não consegui ligar o playback: ' + e.message, true); }
      finally { playback.disabled = false; pintarBotao(); }
    }
    if (playback) playback.onchange = ligarPlayback;
    modo.onchange = () => {
      escolha.modo = modo.value; guardar(); mostrar(); pintarBotao();
      const guia = document.getElementById('guia');
      if (escolha.modo !== 'juntas' && guia && !guia.checked) { guia.checked = true; guia.dispatchEvent(new Event('change')); } // quem liga o fone quer a voz
      encher(true).catch((e) => dizer('Não consegui listar as saídas de som: ' + e.message));
    };
    saida.onchange = () => { escolha.id = saida.value; escolha.nome = saida.value ? saida.selectedOptions[0].textContent : ''; guardar(); };
    testarFone.onclick = () => bipar(true, dizer);
    testarCaixa.onclick = () => bipar(false, dizer);
    onde.append(criar('label', {}, 'Voz guia sai ', modo), rotuloSaida, soFone, dica);
    mostrar(); pintarBotao();
    if (navigator.mediaDevices) { encher(false).catch(() => {}); navigator.mediaDevices.addEventListener('devicechange', () => encher(false).catch(() => {})); }
  }
  /** Trocar de saída no meio do canto confundiria os relógios. */
  const travar = (sim) => { for (const id of ['foneModo', 'foneSaida', 'playback']) { const e = document.getElementById(id); if (e) e.disabled = sim; } };

  return { abrir, montarPainel, travar, conferirFone, acharFone };
})();
