// Grade da sequência do Sampler: uma linha por pad do banco aberto. Clicar põe ou tira um golpe.
'use strict';
(() => {
  const E = window.Sampler, Q = window.SamplerSom, cores = window.Tema.cores, $ = (id) => document.getElementById(id);
  const tela = $('seq'), NOMES = 118; // largura da coluna de nomes, em pixels
  let desenhados = []; // { x, fim, linha, pos } de cada golpe na tela, para achar o clicado

  const passo = () => (E.grade() === 1 / 3 ? 1 / 3 : Math.min(0.25, E.grade() || 0.25));
  E.mostrarSequencia = () => {
    const sequencia = E.sequencia(), noBanco = sequencia.filter((g) => g.pad >> 4 === E.banco).length;
    $('seqInfo').textContent = sequencia.length ? `${sequencia.length} golpes, ${noBanco} neste banco` : 'Clique na grade para montar, ou grave tocando os pads.';
    for (const id of ['midi', 'wav', 'limparSeq']) $(id).disabled = !sequencia.length;
  };

  function desenharLinhas(g, w, altura) {
    g.font = `${Math.min(11, altura - 1)}px ${getComputedStyle(document.body).fontFamily}`; g.textBaseline = 'middle';
    for (let k = 0; k < 16; k++) {
      const i = E.banco * 16 + k, pad = E.pads[i], topo = (15 - k) * altura;
      if (i === E.escolhido) { g.fillStyle = cores.painel; g.fillRect(0, topo, w, altura); }
      g.fillStyle = cores.risco; g.fillRect(0, topo, w, 1);
      g.fillStyle = pad ? cores.texto : cores.linha; g.fillText(`${k + 1}  ${pad ? pad.nome : ''}`, 6, topo + altura / 2 + 0.5, NOMES - 10);
    }
  }
  function desenharTempos(g, h, porBatida) {
    const divisoes = Math.round(E.batidas() / passo());
    for (let k = 0; k <= divisoes; k++) {
      const batida = k * passo(), inteira = Math.abs(batida - Math.round(batida)) < 1e-6;
      g.fillStyle = inteira ? cores.linha : cores.risco;
      g.fillRect(NOMES + batida * porBatida, 0, inteira && Math.round(batida) % 4 === 0 ? 2 : 1, h);
    }
  }
  function desenharGolpes(g, altura, porBatida) {
    desenhados = E.sequencia().filter((s) => s.pad >> 4 === E.banco).map((s) => {
      const dur = E.pads[s.pad].modo === 'toque' ? Math.min(passo(), E.batidas() - s.pos) : s.dur, x = NOMES + s.pos * porBatida;
      return { x, fim: x + Math.max(4, dur * porBatida - 1), linha: s.pad % 16, pos: s.pos };
    });
    g.fillStyle = cores.certa;
    for (const d of desenhados) g.fillRect(d.x, (15 - d.linha) * altura + 1.5, d.fim - d.x, altura - 2);
  }
  E.desenharSequencia = () => {
    const [g, w, h] = E.prepararTela(tela), porBatida = (w - NOMES) / E.batidas();
    if (!w) return;
    desenharLinhas(g, w, h / 16); desenharTempos(g, h, porBatida); desenharGolpes(g, h / 16, porBatida);
    const batida = E.tocando ? E.batidaOuvida() : -1;
    if (batida >= 0) { g.fillStyle = cores.voz; g.fillRect(NOMES + (batida % E.batidas()) * porBatida, 0, 2, h); }
  };

  function porGolpe(i, x, largura) {
    const lugar = Math.floor((x - NOMES) / (largura - NOMES) * E.batidas() / passo() + 1e-9);
    E.golpes.push({ pad: i, bruto: Math.min(lugar * passo(), E.batidas() - passo()), dur: passo() });
    if (E.tocando) return;
    E.ligarSom(); E.tocador.tocar(i, E.pads[i], E.ctx.currentTime, passo() * 60 / E.bpm());
  }
  function tirarGolpe(i, pos) { // tira também os repetidos que caíram no mesmo ponto
    E.golpes = E.golpes.filter((g) => g.pad !== i || Math.abs(Q.encaixarNoTempo(g.bruto, E.grade(), +$('balanco').value) % E.batidas() - pos) > 1e-4);
  }
  tela.onpointerdown = (e) => {
    if (e.button) return;
    const r = tela.getBoundingClientRect(), x = e.clientX - r.left, linha = Math.max(0, Math.min(15, 15 - Math.floor((e.clientY - r.top) / r.height * 16))), i = E.banco * 16 + linha;
    if (x < NOMES || !E.pads[i]) { E.baterInteiro(i); return; } // no nome toca; vazio, "bater" avisa
    const clicado = desenhados.find((d) => d.linha === linha && x >= d.x && x < d.fim);
    E.guardar();
    if (clicado) tirarGolpe(i, clicado.pos); else porGolpe(i, x, r.width);
    E.escolher(i); E.mostrar();
  };
})();
