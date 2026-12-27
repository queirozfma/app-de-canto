// Tela do Sampler: pads, painéis, arquivos, botões e teclado. As contas ficam em sampler-som.js e sampler-cortes.js.
'use strict';
(() => {
  const E = window.Sampler, Q = window.SamplerSom, C = window.SamplerCortes, S = window.Som, $ = (id) => document.getElementById(id);
  const TECLAS = ['KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyQ', 'KeyW', 'KeyE', 'KeyR', 'Digit1', 'Digit2', 'Digit3', 'Digit4'];
  const TECLAS_BANCO = ['Digit5', 'Digit6', 'Digit7', 'Digit8'], PRIMEIRO_GRUPO_DOS_CORTES = 5, SOM_COMPRIDO = 4; // segundos
  const bancoTemSom = (b) => E.pads.slice(b * 16, b * 16 + 16).some(Boolean);
  const virgula = (n, casas) => n.toFixed(casas).replace('.', ',');

  // ---------- Montagem dos pads e bancos ----------
  function criarBotaoPad(tecla, k) {
    const b = document.createElement('button');
    b.className = 'pad'; b.dataset.pad = k; b.style.gridArea = `${4 - (k >> 2)} / ${k % 4 + 1}`; // o pad 1 fica embaixo, à esquerda
    b.innerHTML = `<span class="linha"><span>${k + 1}</span><kbd>${tecla.slice(-1)}</kbd></span><span class="nome"></span>`;
    let preso = null; // lembra o pad apertado mesmo se o banco mudar no meio
    b.onpointerdown = (e) => {
      if (e.button) return;
      try { b.setPointerCapture(e.pointerId); } catch { /* clique criado por teste não tem ponteiro */ }
      preso = E.banco * 16 + k; E.bater(preso);
    };
    b.onpointerup = b.onpointercancel = () => { if (preso !== null) E.soltar(preso); preso = null; };
    b.onclick = (e) => { if (e.detail === 0) E.baterInteiro(E.banco * 16 + k); }; // Enter com o pad em foco
    return b;
  }
  const botoesPad = TECLAS.map(criarBotaoPad);
  $('pads').append(...[3, 2, 1, 0].flatMap((linha) => botoesPad.slice(linha * 4, linha * 4 + 4)));
  const botoesBanco = [...'ABCD'].map((letra, k) => {
    const b = document.createElement('button');
    b.textContent = letra; b.title = `Banco ${letra} (tecla ${k + 5})`; b.onclick = () => trocarBanco(k);
    $('jogarEm').append(new Option('banco ' + letra, k));
    return b;
  });
  $('bancos').append(...botoesBanco);
  for (let k = 1; k <= 8; k++) $('pGrupo').append(new Option(k, k));
  for (const kit of window.LISTA_KITS || []) $('kit').append(new Option(kit.nome, kit.id));

  function trocarBanco(b) { E.escolher(b * 16 + E.escolhido % 16); E.mostrar(); }
  E.trocarAba = (aba) => {
    E.aba = aba;
    if (aba === 'cortar') $('jogarEm').value = [0, 1, 2, 3].find((b) => !bancoTemSom(b)) ?? E.banco;
    E.mostrar();
  };

  // ---------- Mostrar ----------
  function textoDoSom() {
    const pad = E.pads[E.escolhido];
    if (E.aba === 'pad') return E.nomeDoPad(E.escolhido) + (pad ? `: ${pad.nome}, ${virgula(Q.duracaoDoPad(pad), 2)} s` : '');
    if (E.aba === 'cortar' && E.corte) return E.corte.nome + (E.corte.marcas.length ? `, ${E.corte.marcas.length} pedaços` : '');
    return '';
  }
  const sinal = (v) => (v > 0 ? '+' : '') + v;
  function mostrarControles(pad) {
    $('pVol').value = Math.round(pad.vol * 100); $('pVolTxt').textContent = Math.round(pad.vol * 100) + '%';
    $('pTom').value = pad.tom; $('pTomTxt').textContent = sinal(pad.tom);
    $('pFino').value = pad.fino; $('pFinoTxt').textContent = sinal(pad.fino);
    $('pModo').value = pad.modo; $('pGrupo').value = pad.grupo; $('pInv').checked = pad.inverter;
  }
  const travar = (painel, travado) => { for (const e of $(painel).querySelectorAll('input, select, button')) e.disabled = travado; };
  E.mostrarSom = () => {
    const pad = E.pads[E.escolhido];
    for (const b of $('abas').children) b.setAttribute('aria-pressed', b.dataset.aba === E.aba);
    for (const nome of ['pad', 'cortar', 'pasta']) $('painel-' + nome).hidden = nome !== E.aba;
    $('caixaOnda').hidden = E.aba === 'pasta';
    $('nomeSom').textContent = $('nomeSom').title = textoDoSom();
    $('ondaVazia').textContent = E.cena() ? '' : E.aba === 'pad' ? 'Pad vazio. Solte um som em cima dele, abra um arquivo ou carregue um kit.' : 'Solte aqui um som comprido, ou use Abrir som.';
    $('porNoPad').textContent = 'Pôr no pad ' + E.nomeDoPad(E.escolhido);
    travar('painel-pad', !pad); travar('painel-cortar', !E.corte);
    mostrarControles(pad || Q.novoPad('', { duration: 0 }));
  };
  E.mostrarTransporte = () => {
    $('gravar').classList.toggle('ligado', E.gravando); $('gravar').textContent = E.gravando ? 'Parar de gravar' : 'Gravar';
    $('tocar').textContent = E.tocando ? 'Parar' : 'Tocar';
    if (!E.tocando) $('relogio').textContent = '1.1';
  };
  E.mostrar = () => {
    botoesPad.forEach((b, k) => {
      const i = E.banco * 16 + k, pad = E.pads[i];
      b.classList.toggle('vazio', !pad); b.classList.toggle('escolhido', i === E.escolhido);
      b.lastChild.textContent = pad ? pad.nome : ''; b.title = pad ? pad.nome : 'vazio';
    });
    botoesBanco.forEach((b, k) => { b.setAttribute('aria-pressed', k === E.banco); b.classList.toggle('cheio', bancoTemSom(k)); });
    E.mostrarSom(); E.mostrarSequencia();
  };
  function mostrarRelogio() {
    const batida = E.batidaOuvida(), naVolta = batida % E.batidas();
    $('relogio').textContent = batida < 0 ? 'em ' + Math.ceil(-batida) : `${Math.floor(naVolta / 4) + 1}.${Math.floor(naVolta % 4) + 1}`;
  }
  function desenharQuadro() {
    const soando = new Set(E.ctx ? E.tocador.ativas(E.ctx.currentTime).map((v) => v.id) : []);
    botoesPad.forEach((b, k) => b.classList.toggle('tocando', soando.has(E.banco * 16 + k)));
    if (E.tocando) mostrarRelogio();
    if (E.aba !== 'pasta') E.desenharOnda();
    E.desenharSequencia();
    requestAnimationFrame(desenharQuadro);
  }

  // ---------- Carregar sons ----------
  E.porNoPad = (i, nome, buffer) => { E.guardar(); E.pads[i] = Q.novoPad(nome, buffer); E.escolher(i); };
  E.porNoCorte = (nome, buffer, ini = 0, fim = buffer.duration) => { E.guardar(); E.corte = { nome, buffer, ini, fim, marcas: [], tipo: '', mexido: false }; E.vistaCorte = null; };
  E.carregarKit = async (id) => {
    const banco = E.banco, { nome, pads } = await Q.abrirKit(id);
    E.guardar();
    for (let k = 0; k < 16; k++) E.pads[banco * 16 + k] = pads[k] || null;
    E.vistaPad = null; E.mostrar(); E.avisar(`${nome} no banco ${'ABCD'[banco]}: ${pads.length} sons.`);
  };
  async function abrirArquivos(arquivos) {
    const sons = [];
    for (const arquivo of arquivos) {
      try { sons.push({ nome: arquivo.name.replace(/\.[^.]+$/, ''), buffer: await Q.abrirAudio(await arquivo.arrayBuffer()) }); } catch { E.avisar(`Não deu para abrir ${arquivo.name}. Use WAV, MP3, OGG, FLAC ou M4A.`, true); }
    }
    return sons;
  }
  /** Som comprido sozinho vai para o corte; os outros enchem os pads em ordem. @param {File[]} arquivos @param {number|null} [pad] pad em que o arquivo foi solto */
  E.receberArquivos = async (arquivos, pad = null) => {
    const sons = await abrirArquivos(arquivos), [primeiro] = sons;
    if (!primeiro) return;
    if (pad === null && sons.length === 1 && (E.aba === 'cortar' || primeiro.buffer.duration > SOM_COMPRIDO)) {
      E.porNoCorte(primeiro.nome, primeiro.buffer); E.trocarAba('cortar'); E.avisar(primeiro.nome + ' pronto para cortar.');
      return;
    }
    const base = pad ?? E.escolhido;
    E.guardar();
    sons.slice(0, 64 - base).forEach((som, k) => { E.pads[base + k] = Q.novoPad(som.nome, som.buffer); });
    E.escolher(base); E.trocarAba('pad');
    E.avisar(sons.length === 1 ? `${primeiro.nome} no pad ${E.nomeDoPad(base)}.` : `${sons.length} sons a partir do pad ${E.nomeDoPad(base)}.`);
  };

  // ---------- Cortar ----------
  let ataquesAchados = { buffer: null, lista: [] };
  async function buscarAtaques(buffer) {
    if (ataquesAchados.buffer === buffer) return ataquesAchados.lista;
    E.avisar('Procurando ataques...');
    await new Promise((r) => setTimeout(r, 30)); // deixa o aviso aparecer
    ataquesAchados = { buffer, lista: await C.acharAtaques(buffer, (parte) => E.avisar(`Procurando ataques: ${Math.round(parte * 100)}%`)) };
    return ataquesAchados.lista;
  }
  E.cortarPorAtaque = async () => {
    const corte = E.corte, ataques = await buscarAtaques(corte.buffer);
    if (corte !== E.corte) return; // a pessoa trocou de som enquanto procurava
    E.guardar('ataque');
    Object.assign(corte, { marcas: C.escolherCortes(ataques, corte.ini, corte.fim, +$('sens').value), tipo: 'ataque', mexido: false });
    E.mostrarSom();
    const n = corte.marcas.length;
    E.avisar(n ? `${n} pedaços por ataque.` : 'Não achei ataques. Aumente a sensibilidade ou use partes iguais.', !n);
  };
  E.cortarIgual = () => {
    const corte = E.corte;
    E.guardar();
    Object.assign(corte, { marcas: C.dividirIgual(corte.ini, corte.fim, +$('partes').value), tipo: 'iguais', mexido: false });
    E.mostrarSom(); E.avisar(corte.marcas.length + ' partes iguais.');
  };
  function limparCortes() {
    E.guardar();
    Object.assign(E.corte, { marcas: [], tipo: '', mexido: false, ini: 0, fim: E.corte.buffer.duration });
    E.vistaCorte = null; E.mostrarSom();
  }
  E.jogarNosPads = () => {
    const banco = +$('jogarEm').value, base = banco * 16, todos = E.pedacos(), pedacos = todos.slice(0, 64 - base);
    if (!pedacos.length) { E.avisar('Faça os cortes primeiro.', true); return; }
    E.guardar();
    const grupo = $('secalam').checked ? PRIMEIRO_GRUPO_DOS_CORTES + banco : 0, ultimo = base + Math.max(16, pedacos.length);
    for (let i = base; i < Math.min(64, ultimo); i++) E.pads[i] = null; // o banco fica só com estes pedaços
    pedacos.forEach(([ini, fim], k) => { E.pads[base + k] = Q.novoPad(`${k + 1} ${E.corte.nome}`, E.corte.buffer, { ini, fim, grupo }); });
    E.escolher(base); E.mostrar();
    const sobra = todos.length - pedacos.length;
    E.avisar(`${pedacos.length} pedaços, do pad ${E.nomeDoPad(base)} ao ${E.nomeDoPad(base + pedacos.length - 1)}.${sobra ? ` Sobraram ${sobra} sem pad.` : ''}`);
  };
  function usarVelocidade() {
    const achada = C.velocidadeDoTrecho(E.corte.fim - E.corte.ini);
    if (!achada) { E.avisar('O trecho entre início e fim é curto demais: marque pelo menos 1 compasso.', true); return; }
    $('bpm').value = Math.round(achada.bpm); E.mudarVelocidade();
    E.avisar(`Contando ${achada.compassos} compasso(s) no trecho: ${virgula(achada.bpm, 1)} BPM, arredondado para ${Math.round(achada.bpm)}.`);
  }

  // ---------- Pasta de samples ----------
  let somDaPasta = null; // último som clicado na lista
  async function ouvirDaPasta(som) {
    try {
      E.ligarSom();
      som.buffer ||= await Q.abrirAudio(await (await som.abrir()).arrayBuffer());
      somDaPasta = som; $('porNoPad').disabled = $('porNoCorte').disabled = false;
      E.tocador.tocar('pasta', Q.novoPad(som.nome, som.buffer), E.ctx.currentTime);
      E.avisar(`Tocando ${som.nome}.`);
    } catch (erro) { E.avisar(`Não deu para abrir ${som.nome}: ${erro.message}`, true); }
  }
  function usarNoPad() {
    const i = E.escolhido;
    E.porNoPad(i, somDaPasta.nome, somDaPasta.buffer);
    if (i % 16 < 15) E.escolher(i + 1); // já aponta para o próximo, para encher o banco em sequência
    E.mostrar(); E.avisar(`${somDaPasta.nome} no pad ${E.nomeDoPad(i)}.`);
  }
  $('porNoPad').onclick = usarNoPad;
  $('porNoCorte').onclick = () => { E.porNoCorte(somDaPasta.nome, somDaPasta.buffer); E.trocarAba('cortar'); };
  E.ouvirDaPasta = ouvirDaPasta;

  // ---------- Baixar ----------
  const nomeDeArquivo = (texto) => texto.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'som';
  E.baixarMidi = () => {
    const notas = Q.notasDaSequencia(E.sequencia(), E.pads, E.batidas(), E.bpm());
    S.baixar(S.fazerMidi([{ nome: 'Sampler', canal: 9, gm: 0, notas }], E.bpm()), `sampler-${E.bpm()}bpm.mid`, 'audio/midi');
    E.avisar('MIDI pronto. O pad A1 é a nota 36, o A2 é a 37, e assim por diante.');
  };
  E.baixarWav = async () => {
    E.avisar('Gerando o WAV...');
    S.baixar(S.fazerWav(await Q.renderizarSequencia(E.sequencia(), E.pads, E.batidas(), E.bpm()), Q.TAXA), `sampler-${E.bpm()}bpm.wav`, 'audio/wav');
    E.avisar(`WAV pronto, com ${$('compassos').value} compasso(s) para repetir em volta.`);
  };
  async function baixarPad() {
    const pad = E.pads[E.escolhido];
    S.baixar(S.fazerWav(await Q.renderizarPad(pad), Q.TAXA), nomeDeArquivo(pad.nome) + '.wav', 'audio/wav');
  }

  // ---------- Botões e controles ----------
  function ligarControle(id, campo, ler) {
    $(id).oninput = () => {
      const pad = E.pads[E.escolhido];
      if (!pad) return;
      E.guardar(id + E.escolhido);
      if (campo === 'modo') E.calarPad(E.escolhido);
      pad[campo] = ler($(id));
      E.mostrarSom(); E.mostrarSequencia();
    };
  }
  ligarControle('pVol', 'vol', (e) => e.value / 100); ligarControle('pTom', 'tom', (e) => +e.value); ligarControle('pFino', 'fino', (e) => +e.value);
  ligarControle('pModo', 'modo', (e) => e.value); ligarControle('pGrupo', 'grupo', (e) => +e.value); ligarControle('pInv', 'inverter', (e) => e.checked);
  for (const [id, normal] of [['pVol', 100], ['pTom', 0], ['pFino', 0]]) $(id).ondblclick = () => { $(id).value = normal; $(id).oninput(); };
  $('pInteiro').onclick = () => { const pad = E.pads[E.escolhido]; E.guardar(); pad.ini = 0; pad.fim = pad.buffer.duration; E.vistaPad = null; E.mostrarSom(); };
  $('pCortar').onclick = () => { const pad = E.pads[E.escolhido]; E.porNoCorte(pad.nome, pad.buffer, pad.ini, pad.fim); E.trocarAba('cortar'); };
  $('pApagar').onclick = () => { E.guardar(); E.calarPad(E.escolhido); E.pads[E.escolhido] = null; E.mostrar(); };
  $('pBaixar').onclick = baixarPad;
  $('porAtaque').onclick = E.cortarPorAtaque; $('porIguais').onclick = E.cortarIgual;
  $('sens').onchange = () => { if (E.corte?.tipo === 'ataque') E.cortarPorAtaque(); };
  $('partes').onchange = () => { if (E.corte?.tipo === 'iguais') E.cortarIgual(); };
  $('limparCortes').onclick = limparCortes; $('usarBpm').onclick = usarVelocidade; $('jogar').onclick = E.jogarNosPads;
  $('bpm').onchange = E.mudarVelocidade; $('volume').oninput = E.mudarVolume;
  $('compassos').onchange = $('grade').onchange = () => E.mostrarSequencia();
  $('balanco').oninput = () => { $('balancoTxt').textContent = $('balanco').value + '%'; };
  $('gravar').onclick = E.alternarGravacao; $('desfazer').onclick = E.desfazer;
  $('tocar').onclick = () => (E.tocando ? E.parar() : E.comecar());
  $('limparSeq').onclick = () => { E.guardar(); E.golpes = []; E.mostrarSequencia(); E.avisar('Sequência limpa. Desfazer traz de volta.'); };
  $('midi').onclick = E.baixarMidi; $('wav').onclick = E.baixarWav;
  $('kit').onchange = async () => {
    const id = $('kit').value;
    $('kit').value = ''; E.avisar('Abrindo o kit...');
    try { await E.carregarKit(id); } catch (erro) { E.avisar('Não deu para abrir o kit: ' + erro.message, true); }
  };
  for (const b of $('abas').children) b.onclick = () => E.trocarAba(b.dataset.aba);
  $('abrir').onclick = () => $('arquivos').click();
  $('arquivos').onchange = async (e) => { const lista = [...e.target.files]; e.target.value = ''; await E.receberArquivos(lista); };

  // ---------- Soltar arquivos ----------
  const padEmbaixo = (e) => e.target.closest?.('.pad') || null;
  const limparAlvo = () => document.querySelectorAll('.alvo').forEach((x) => x.classList.remove('alvo'));
  addEventListener('dragover', (e) => { e.preventDefault(); limparAlvo(); (padEmbaixo(e) || $('areaSom')).classList.add('alvo'); });
  addEventListener('dragleave', (e) => { if (!e.relatedTarget) limparAlvo(); });
  addEventListener('drop', (e) => {
    e.preventDefault(); limparAlvo();
    const pad = padEmbaixo(e);
    if (e.dataTransfer.files.length) E.receberArquivos([...e.dataTransfer.files], pad ? E.banco * 16 + +pad.dataset.pad : null);
  });

  // ---------- Teclado ----------
  const escrevendo = ({ target }) => /^(SELECT|TEXTAREA)$/.test(target.tagName) || (target.tagName === 'INPUT' && /text|number/.test(target.type));
  const teclasPresas = new Map(); // tecla -> pad, para soltar o certo mesmo trocando de banco
  function apertarTecla(e) {
    const k = TECLAS.indexOf(e.code), banco = TECLAS_BANCO.indexOf(e.code);
    if (banco >= 0) { trocarBanco(banco); return; }
    if (k < 0 || teclasPresas.has(e.code)) return;
    teclasPresas.set(e.code, E.banco * 16 + k); E.bater(E.banco * 16 + k);
  }
  addEventListener('keydown', (e) => {
    if (document.querySelector('dialog[open]')) return; // na janela de projetos as teclas são de quem digita
    if (escrevendo(e)) { if (e.key === 'Enter') e.target.blur(); return; }
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') { e.preventDefault(); E.desfazer(); return; }
    if (e.code === 'Space') e.preventDefault(); // espaço é sempre tocar e parar, mesmo com um botão em foco
    if (e.ctrlKey || e.altKey || e.metaKey || e.repeat) return;
    if (e.code === 'Space') $('tocar').onclick(); else apertarTecla(e);
  });
  addEventListener('keyup', (e) => {
    if (e.code === 'Space' && !escrevendo(e)) e.preventDefault();
    if (teclasPresas.has(e.code)) E.soltar(teclasPresas.get(e.code));
    teclasPresas.delete(e.code);
  });
  addEventListener('blur', () => { for (const i of teclasPresas.values()) E.soltar(i); teclasPresas.clear(); });
  document.addEventListener('change', (e) => { if (e.target.tagName === 'SELECT') e.target.blur(); }); // devolve o teclado para os pads

  window.Pasta.montar({ usar: ouvirDaPasta, avisar: E.avisar });
  E.mostrar(); E.mostrarTransporte();
  E.avisar('Carregue um kit ou solte um som na tela.');
  requestAnimationFrame(desenharQuadro);
})();
