// Estado do Sampler (window.Sampler), desfazer, tocar os pads ao vivo e a sequência em volta.
// Os outros arquivos da tela completam window.Sampler com o que desenham.
'use strict';
window.Sampler = (() => {
  const $ = (id) => document.getElementById(id), Q = window.SamplerSom;
  const BANCOS = 'ABCD', CONTAGEM = 4; // batidas de contagem antes de gravar

  const E = {
    /** @type {(Pad|null)[]} */ pads: new Array(64).fill(null),
    /** @type {Golpe[]} */ golpes: [],
    banco: 0, escolhido: 0, aba: 'pad',
    corte: null, // { nome, buffer, ini, fim, marcas, tipo: ''|'ataque'|'iguais', mexido }
    vistaPad: null, vistaCorte: null, // trecho da onda na tela, [de, até] em segundos; null = tudo
    ctx: null, tocador: null, tocando: false, gravando: false,
  };
  E.avisar = (texto, erro = false) => { $('aviso').textContent = $('aviso').title = texto; $('aviso').classList.toggle('erro', erro); };
  E.nomeDoPad = (i) => BANCOS[i >> 4] + (i % 16 + 1);
  E.escolher = (i) => { E.escolhido = i; E.banco = i >> 4; E.vistaPad = null; };

  // ---------- Desfazer ----------
  const passado = [];
  let ultimaChave = '', ultimaHora = 0;
  /** Chamar antes de cada mudança. A mesma chave em seguida (arrastar um controle) conta como uma mudança só. @param {string} [chave] */
  E.guardar = (chave = '') => {
    const agora = performance.now(), continua = chave && chave === ultimaChave && agora - ultimaHora < 1200;
    ultimaChave = chave; ultimaHora = agora;
    if (continua) return;
    passado.push({ pads: E.pads.map((p) => p && { ...p }), golpes: E.golpes.map((g) => ({ ...g })), corte: E.corte && { ...E.corte, marcas: [...E.corte.marcas] } });
    if (passado.length > 50) passado.shift();
    $('desfazer').disabled = false;
  };
  E.desfazer = () => {
    if (!passado.length) return;
    soltarTudo(); // um som em volta não pode ficar preso
    Object.assign(E, passado.pop());
    ultimaChave = ''; $('desfazer').disabled = !passado.length;
    E.mostrar(); E.avisar('Desfeito.');
  };

  // ---------- Relógio ----------
  let horaZero = 0, andamento = 90, agendadoAte = 0, repique = 0; // horaZero: hora do áudio na batida 0
  let volumeGeral = null;
  E.bpm = () => Math.max(50, Math.min(200, +$('bpm').value || 90));
  E.batidas = () => +$('compassos').value * 4;
  E.grade = () => ($('grade').value === 'tercina' ? 1 / 3 : +$('grade').value);
  E.sequencia = () => Q.montarSequencia(E.golpes, E.pads, { batidas: E.batidas(), grade: E.grade(), balanco: +$('balanco').value });
  const batidaNaHora = (hora) => (hora - horaZero) * andamento / 60, horaDaBatida = (batida) => horaZero + batida * 60 / andamento;
  // O som sai um pouco depois do relógio, e a pessoa bate junto com o que ouve.
  E.batidaOuvida = () => batidaNaHora(E.ctx.currentTime - (E.ctx.outputLatency || E.ctx.baseLatency || 0));

  E.ligarSom = () => {
    if (!E.ctx) {
      E.ctx = new AudioContext({ latencyHint: 'interactive' });
      volumeGeral = E.ctx.createGain(); volumeGeral.gain.value = $('volume').value / 100; volumeGeral.connect(E.ctx.destination);
      E.tocador = Q.criarTocador(E.ctx, volumeGeral);
    }
    if (E.ctx.state === 'suspended') E.ctx.resume();
  };
  E.mudarVolume = () => { if (volumeGeral) volumeGeral.gain.setTargetAtTime($('volume').value / 100, E.ctx.currentTime, 0.01); };
  /** Muda a velocidade sem a sequência pular de lugar. */
  E.mudarVelocidade = () => {
    $('bpm').value = E.bpm();
    if (!E.tocando) return;
    const agora = E.ctx.currentTime, batida = batidaNaHora(agora);
    andamento = E.bpm(); horaZero = agora - batida * 60 / andamento;
  };

  // ---------- Pads ao vivo ----------
  const apertados = new Map(); // pad -> { voz, golpe, batida }
  function anotarGolpe(i, batida) {
    if (!E.gravando || batida <= -0.5) return null; // meia batida antes do 1 já vale como 1
    // "desde": só repete na próxima volta, porque agora a pessoa já ouviu
    const golpe = { pad: i, bruto: Math.max(0, batida) % E.batidas(), dur: 0.25, desde: batida + E.batidas() / 2 };
    E.golpes.push(golpe); E.mostrarSequencia();
    return golpe;
  }
  E.bater = (i) => {
    if (E.escolhido !== i) { E.escolher(i); E.mostrar(); }
    const pad = E.pads[i];
    if (!pad) { E.avisar('Pad ' + E.nomeDoPad(i) + ' vazio. Solte um som nele ou carregue um kit.'); return; }
    E.ligarSom();
    if (apertados.has(i) && pad.modo === 'volta') { calarPad(i); return; } // em volta: um toque liga, outro desliga
    const batida = E.batidaOuvida();
    apertados.set(i, { voz: E.tocador.tocar(i, pad, E.ctx.currentTime), golpe: anotarGolpe(i, batida), batida });
  };
  function calarPad(i) {
    const aperto = apertados.get(i);
    if (!aperto) return;
    apertados.delete(i);
    E.tocador.calar(aperto.voz, E.ctx.currentTime);
    if (!aperto.golpe) return;
    aperto.golpe.dur = Math.max(0.06, Math.min(E.batidas(), E.batidaOuvida() - aperto.batida));
    E.mostrarSequencia();
  }
  E.calarPad = calarPad;
  const soltarTudo = () => { for (const i of [...apertados.keys()]) calarPad(i); };
  /** Tirou o dedo: "segurar" para; "um toque" segue até o fim; "em volta" espera outro toque. @param {number} i */
  E.soltar = (i) => {
    const modo = E.pads[i]?.modo;
    if (modo === 'segurar') calarPad(i); else if (modo !== 'volta') apertados.delete(i);
  };
  /** Clique sem segurar: toca o pad inteiro. @param {number} i */
  E.baterInteiro = (i) => {
    E.bater(i);
    if (E.pads[i]?.modo === 'segurar') setTimeout(() => E.soltar(i), Q.duracaoDoPad(E.pads[i]) * 1000); else E.soltar(i);
  };

  // ---------- Tocar e gravar em volta ----------
  function clicarMetronomo(hora, forte) {
    const onda = E.ctx.createOscillator(), ganho = E.ctx.createGain();
    onda.frequency.value = forte ? 1600 : 1050;
    ganho.gain.setValueAtTime(0.25, hora); ganho.gain.exponentialRampToValueAtTime(0.001, hora + 0.04);
    onda.connect(ganho).connect(volumeGeral); onda.start(hora); onda.stop(hora + 0.05);
  }
  function agendarGolpes(ate) {
    const n = E.batidas(), sequencia = E.sequencia();
    for (let volta = Math.max(0, Math.floor(agendadoAte / n)); volta * n < ate; volta++) for (const g of sequencia) {
      const batida = volta * n + g.pos;
      if (batida < agendadoAte || batida >= ate || batida < (g.desde ?? -1)) continue;
      E.tocador.tocar(g.pad, E.pads[g.pad], Math.max(E.ctx.currentTime, horaDaBatida(batida)), g.dur * 60 / andamento);
    }
  }
  function agendar() { // deixa prontos os próximos 120 ms, para o som não depender da tela
    const ate = batidaNaHora(E.ctx.currentTime + 0.12);
    if (ate <= agendadoAte) return;
    agendarGolpes(ate);
    for (let b = Math.ceil(agendadoAte); b < ate; b++) if (b < 0 || $('metro').checked) clicarMetronomo(Math.max(E.ctx.currentTime, horaDaBatida(b)), b % 4 === 0);
    agendadoAte = ate;
  }
  /** @param {number} [contagem] batidas de contagem antes do começo */
  E.comecar = (contagem = 0) => {
    E.ligarSom();
    for (const g of E.golpes) delete g.desde;
    andamento = E.bpm(); agendadoAte = -contagem;
    horaZero = E.ctx.currentTime + 0.06 + contagem * 60 / andamento;
    E.tocando = true; agendar(); repique = setInterval(agendar, 25);
    E.mostrarTransporte();
  };
  E.parar = () => {
    soltarTudo(); clearInterval(repique);
    E.tocando = E.gravando = false;
    E.tocador.pararTudo(E.ctx.currentTime);
    E.mostrarTransporte(); E.mostrarSequencia();
  };
  E.alternarGravacao = () => {
    if (E.gravando) { E.gravando = false; E.mostrarTransporte(); E.avisar('Gravação parada. A sequência continua tocando.'); return; }
    E.guardar(); E.gravando = true;
    if (E.tocando) E.mostrarTransporte(); else E.comecar(CONTAGEM);
    E.avisar('Gravando em volta: cada passada soma por cima.');
  };
  return E;
})();
