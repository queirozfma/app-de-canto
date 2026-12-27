// Tela das Aulas: escolhe música, trecho e instrumento, toca, grava e entrega o trabalho para a aba aberta.
(() => {
  'use strict';
  const { Notacao: N, Som, Melodia, Ritmo, Harmonia } = window.Aulas;
  const $ = (id) => document.getElementById(id);
  const ABAS = { melodia: Melodia, ritmo: Ritmo, harmonia: Harmonia };
  const VELOCIDADES = [0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.1];
  const NOME_FAIXA = { drums: 'Bateria', bass: 'Baixo', other: 'Instrumentos', vocals: 'Voz', guia: 'Melodia guia', metro: 'Metrônomo' };
  const MAXIMO = 32; // compassos por vez: mais que isso demora para preparar

  const estado = { estudo: null, mapa: null, som: null, de: 0, ate: 3, aba: 'melodia' };
  let aula = null, preparado = null, vez = 0, vezMusica = 0, gravando = false;

  function criar(tag, classe = '', texto = '') { const e = document.createElement(tag); if (classe) e.className = classe; if (texto) e.textContent = texto; return e; }
  function avisar(texto, erro = false) { $('aviso').textContent = texto; $('aviso').className = erro ? 'erro' : ''; }
  const guardar = (chave, valor) => { try { localStorage.setItem('canto-aulas-' + chave, valor); } catch { /* vale só nesta vez */ } };
  const lembrar = (chave) => { try { return localStorage.getItem('canto-aulas-' + chave); } catch { return null; } };

  // ---------- Música ----------
  function carregarArquivo(id) {
    return new Promise((certo, erro) => {
      const s = document.createElement('script');
      s.src = `estudos/${encodeURIComponent(id)}.js`;
      s.onload = () => { s.remove(); certo(window.ESTUDOS[id]); };
      s.onerror = () => erro(new Error(`não abri estudos/${id}.js. Rode ferramentas/fazer_estudo.py para essa música.`));
      document.head.append(s);
    });
  }
  async function abrirMusica(id) {
    const minha = ++vezMusica;
    parar();
    estado.som = null; preparado = null; travar(true);
    avisar('Abrindo a música…');
    try {
      const estudo = await carregarArquivo(id), som = await Som.abrirFaixas(estudo.sons);
      if (minha !== vezMusica) return;
      delete window.ESTUDOS[id]; // o som já está aberto; o texto ocuparia memória à toa
      delete estudo.sons;
      Object.assign(estado, { estudo, som, mapa: N.criarMapa(estudo), tom: N.acharTom(estudo) });
      comecarOnde();
      avisar('Ouça o trecho e depois toque junto, de fone.');
      guardar('musica', id);
    } catch (e) { avisar('Não deu para abrir: ' + e.message, true); } finally { if (minha === vezMusica) travar(false); }
  }
  // Começa no primeiro compasso com melodia de verdade, para a tela não abrir vazia.
  function comecarOnde() {
    let de = 0;
    while (de + 4 < estado.mapa.total && N.notasDoTrecho(estado.estudo, estado.mapa, de, de).length < 3) de++;
    irPara(de, de + 3);
  }

  // ---------- Trecho ----------
  function irPara(de, ate, velocidade) {
    if (!estado.mapa) return;
    const total = estado.mapa.total;
    estado.de = Math.max(0, Math.min(total - 1, de || 0));
    estado.ate = Math.max(estado.de, Math.min(total - 1, estado.de + MAXIMO - 1, ate || 0));
    if (velocidade) $('velocidade').value = velocidade;
    $('de').max = $('ate').max = total;
    $('de').value = estado.de + 1; $('ate').value = estado.ate + 1;
    parar();
    montarAula();
  }
  function letraEm(compasso) { const p = estado.estudo.partes.filter((q) => q.compasso <= compasso).pop(); return p ? p.letra : ''; }

  // Tudo que uma aba precisa saber do trecho escolhido.
  function montarAula() {
    if (!estado.estudo) return;
    const { estudo, mapa, tom, de, ate } = estado, inst = N.INSTRUMENTOS[$('instrumento').value], vel = Number($('velocidade').value), zero = mapa.inicioDe(de);
    const { notas, dobradas } = N.caberNoInstrumento(N.notasDoTrecho(estudo, mapa, de, ate), estudo.melodia.map((n) => n[2]), inst);
    const comeca = mapa.segundoDe(zero), compassos = ate - de + 1, quintas = N.armadura(tom, inst.escrita);
    preparado = null;
    aula = {
      estudo, tom, de, ate, inst, vel, zero, notas, dobradas, compassos, quintas, comeca, nomeTom: N.nomeTom(tom, inst.escrita),
      letras: Array.from({ length: compassos }, (_, i) => (i === 0 || estudo.partes.some((p) => p.compasso === de + i) ? letraEm(de + i) : undefined)),
      horaDe: (sc) => (mapa.segundoDe(zero + sc) - comeca) / vel,
      scNaHora: (hora) => mapa.scDe(comeca + hora * vel) - zero,
      cifras: (escrita, q) => Array.from({ length: compassos }, (_, i) => N.acordesDoCompasso(estudo, de + i).map(({ tempo, acorde }) => ({ pos: 4 * tempo, texto: N.cifra(acorde, q, escrita) }))),
      criar, avisar, irPara, parar, mostrarDicas,
    };
    mostrarAula();
  }
  function mostrarAula() {
    const aba = ABAS[estado.aba], { estudo, tom, inst, compassos, dobradas } = aula;
    $('titulo').textContent = estudo.nome;
    $('ficha').textContent = `${Math.round(estudo.bpm * aula.vel)} BPM · 4/4 · ${N.nomeTom(tom)}` + (inst.escrita % 12 ? `, você lê em ${aula.nomeTom}` : '');
    for (const id of Object.keys(ABAS)) { $('aba-' + id).setAttribute('aria-selected', id === estado.aba); }
    $('legenda').textContent = aba.legenda;
    $('tituloLado').textContent = aba.aoLado;
    $('gravar').hidden = !aba.rotulo; $('gravar').textContent = aba.rotulo;
    $('teclado').hidden = !aba.teclado;
    aba.desenhar($('painel'), $('lado'), aula);
    $('compassoAgora').textContent = aula.de + 1;
    desenharForma();
    if (dobradas && estado.aba === 'melodia') avisar(`${dobradas} ${dobradas === 1 ? 'nota mudou' : 'notas mudaram'} de oitava para caber no instrumento (${compassos} ${compassos === 1 ? 'compasso' : 'compassos'}).`);
  }
  function mostrarDicas(dicas) {
    return dicas.map(({ titulo, texto }) => { const d = criar('div', 'indicacao'); d.append(criar('b', '', titulo), criar('p', '', texto)); return d; });
  }

  // Tira de blocos com as partes da música, como a lista de reprodução de um programa de música.
  function desenharForma() {
    const { partes } = estado.estudo, total = estado.mapa.total;
    const blocos = partes.map((p, i) => {
      const fim = (partes[i + 1] ? partes[i + 1].compasso : total) - 1, b = criar('button', 'parte', p.letra);
      b.style.flex = fim - p.compasso + 1;
      b.dataset.letra = p.letra;
      b.title = `Parte ${p.letra}: compassos ${p.compasso + 1} a ${fim + 1}`;
      b.onclick = () => irPara(p.compasso, fim);
      return b;
    });
    const marca = criar('i', 'trecho');
    marca.style.left = `${100 * estado.de / total}%`;
    marca.style.width = `${100 * (estado.ate - estado.de + 1) / total}%`;
    $('forma').replaceChildren(...blocos, marca);
  }

  // ---------- Tocar ----------
  async function prepararSom() {
    if (preparado) return preparado;
    avisar('Preparando o trecho…');
    const { notas, inst, vel, comeca, compassos, zero, horaDe } = aula, desta = aula;
    const guia = notas.map((n) => ({ midi: n.midi, inicio: horaDe(n.ini), fim: horaDe(n.fim) }));
    const tempos = Array.from({ length: 4 * compassos }, (_, i) => horaDe(4 * i));
    const pronto = await Som.prepararTrecho(estado.som, { ini: comeca, fim: estado.mapa.segundoDe(zero + 16 * compassos), vel, guia, timbre: inst.som, tempos });
    if (desta === aula) preparado = pronto;
    return pronto;
  }
  async function comecar(fazer) {
    if (!estado.som) return;
    parar();
    const minha = ++vez;
    travar(true);
    try {
      const trecho = await prepararSom();
      if (minha === vez) await fazer(trecho, () => minha === vez);
    } catch (e) { parar(); avisar(Som.explicarErro(e), true); } finally { if (minha === vez) travar(false); }
  }
  const ouvir = () => comecar(async (trecho) => {
    await Som.tocar(trecho, { volta: $('repetir').checked, aoFim: terminar });
    avisar('Tocando. Ligue e desligue as faixas para ouvir cada parte.');
    girar();
  });
  const gravar = () => comecar(async (trecho, valendo) => {
    const aba = ABAS[estado.aba];
    gravando = true;
    avisar('Um compasso de contagem e pode entrar. O som do microfone fica só na memória.');
    girar();
    const gravacao = await Som.gravarJunto(trecho);
    gravando = false;
    if (!gravacao || !valendo()) return;
    avisar('Comparando com a partitura…');
    if (await aba.avaliar(gravacao)) avisar('Pronto. Pare o mouse em cima de uma nota ou batida para ver os números.');
  });
  // Sem microfone: cada toque no espaço conta como uma palma.
  const baterNoEspaco = () => comecar(async (trecho, valendo) => {
    const golpes = [], ouvirTecla = (e) => {
      if (e.code !== 'Space') return;
      e.preventDefault();
      const p = Som.posicao();
      if (p && !e.repeat && p.passou > -0.2) golpes.push(p.passou);
    };
    if (document.activeElement) document.activeElement.blur(); // senão o espaço clicaria no botão
    addEventListener('keydown', ouvirTecla, true);
    await Som.tocar(trecho, { contagem: true, aoFim: () => { removeEventListener('keydown', ouvirTecla, true); terminar(); if (valendo() && Ritmo.avaliarGolpes(golpes)) avisar('Pronto. O número embaixo de cada batida está em milésimos de segundo.'); } });
    soltarTecla = () => removeEventListener('keydown', ouvirTecla, true);
    avisar('Um compasso de contagem e pode bater na barra de espaço.');
    girar();
  });
  let soltarTecla = null;

  function parar() {
    vez++;
    gravando = false;
    if (soltarTecla) { soltarTecla(); soltarTecla = null; }
    Som.parar();
    travar(false);
    terminar();
  }
  function terminar() { $('nivel').firstElementChild.style.width = '0'; if (aula) ABAS[estado.aba].cursor(null); $('parar').disabled = true; }
  function travar(sim) { for (const id of ['ouvir', 'gravar', 'teclado', 'medir']) $(id).disabled = sim || !estado.som; if (sim) $('parar').disabled = false; }

  let rodando = false;
  function girar() { $('parar').disabled = false; if (!rodando) { rodando = true; requestAnimationFrame(quadro); } }
  function quadro() {
    const p = Som.posicao();
    if (!p && !gravando) { rodando = false; terminar(); return; }
    const aba = ABAS[estado.aba], sc = p && p.segundo !== undefined ? estado.mapa.scDe(p.segundo) - aula.zero : null;
    const som = Som.ouvirAgora(estado.aba === 'melodia' ? N.faixaDoDetector(aula.inst) : null);
    if (p && p.falta) $('compassoAgora').textContent = '−' + p.falta;
    if (sc !== null) { const dentro = Math.max(0, Math.min(16 * aula.compassos - 0.01, sc)); aba.cursor(dentro); $('compassoAgora').textContent = `${aula.de + Math.floor(dentro / 16) + 1}.${Math.floor(dentro / 4) % 4 + 1}`; }
    if (som) { $('nivel').firstElementChild.style.width = Math.min(100, som.nivel * 400) + '%'; aba.aoVivo(som, sc); }
    requestAnimationFrame(quadro);
  }

  // ---------- Atraso ----------
  function mostrarAtraso() { const ms = Som.lerAtraso(); $('atraso').value = ms || 0; $('atrasoTexto').textContent = ms === null ? 'automático' : ms + ' ms'; }
  async function medir() {
    parar();
    const minha = ++vez;
    travar(true);
    avisar('Bata palma junto com os 8 cliques, de fone.');
    try {
      const ms = await Som.medirAtraso();
      if (minha !== vez) return;
      avisar(ms === null ? 'Não deu para medir: ouvi poucas palmas ou fora do ritmo. Tente de novo, mais perto do microfone.' : `Atraso ajustado para ${ms} ms. Vale também no karaokê e no Estúdio.`, ms === null);
    } catch (e) { avisar(Som.explicarErro(e), true); } finally { mostrarAtraso(); if (minha === vez) { travar(false); terminar(); } }
  }

  // ---------- Ligar a tela ----------
  function encher(select, itens, escolhido) {
    select.replaceChildren(...itens.map(([valor, texto]) => { const o = criar('option', '', texto); o.value = valor; return o; }));
    if (itens.some(([v]) => String(v) === String(escolhido))) select.value = escolhido;
  }
  function montarFaixas() {
    for (const [canal, nome] of Object.entries(NOME_FAIXA)) {
      const rotulo = criar('label'), caixa = document.createElement('input');
      caixa.type = 'checkbox'; caixa.id = 'faixa-' + canal; caixa.checked = canal !== 'metro';
      caixa.onchange = () => Som.ligar(canal, caixa.checked);
      Som.ligar(canal, caixa.checked);
      rotulo.append(caixa, nome);
      $('faixas').append(rotulo);
    }
  }
  function trocarAba(id) { parar(); estado.aba = id; guardar('aba', id); if (aula) mostrarAula(); }

  function iniciar() {
    const lista = window.LISTA_ESTUDOS || [];
    encher($('instrumento'), Object.entries(N.INSTRUMENTOS).map(([id, i]) => [id, i.nome]), lembrar('instrumento') || 'flauta');
    encher($('velocidade'), VELOCIDADES.map((v) => [v, Math.round(v * 100) + '%']), 1);
    encher($('musica'), lista.map((m) => [m.id, m.nome]), lembrar('musica') || 'estudo-exemplo'); // na primeira vez abre a música leve, de acordes conhecidos
    montarFaixas();
    mostrarAtraso();
    if (ABAS[lembrar('aba')]) estado.aba = lembrar('aba');
    $('musica').onchange = () => abrirMusica($('musica').value);
    $('instrumento').onchange = () => { guardar('instrumento', $('instrumento').value); parar(); montarAula(); };
    $('velocidade').onchange = () => { parar(); montarAula(); };
    $('de').onchange = $('ate').onchange = () => irPara(Number($('de').value) - 1, Number($('ate').value) - 1);
    $('volume').oninput = () => Som.mudarVolume($('volume').value / 100);
    $('atraso').oninput = () => { Som.guardarAtraso(Number($('atraso').value)); mostrarAtraso(); };
    $('ouvir').onclick = ouvir; $('gravar').onclick = gravar; $('teclado').onclick = baterNoEspaco; $('parar').onclick = () => { parar(); avisar('Parado.'); }; $('medir').onclick = medir;
    for (const id of Object.keys(ABAS)) $('aba-' + id).onclick = () => trocarAba(id);
    let espera = 0;
    addEventListener('resize', () => { clearTimeout(espera); espera = setTimeout(() => { if (aula) { parar(); mostrarAula(); } }, 200); });
    addEventListener('pagehide', parar);
    travar(true);
    if (!lista.length) return avisar('Ainda não há música preparada para estudo. O programa ferramentas/fazer_estudo.py prepara uma.', true);
    abrirMusica($('musica').value);
  }
  iniciar();
})();
