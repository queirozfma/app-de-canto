// Batalha: a tela de preparo, o teste de microfones e a partida do começo à revanche.
'use strict';

const M = window.Motor, $ = (id) => document.getElementById(id);
const GUARDADO = 'canto-batalha', PADRAO = { pisos: [0.008, 0.008], ganhos: [1, 1], limite: 2.5 };
let calibragem = { chave: '', ...PADRAO }; // medidas do último teste, válidas só para a mesma ligação
let musica = null;   // { id, nome, som, voz, melodia } decodificada
let entrada = null;  // microfones abertos
let jogo = null;     // partida em andamento
let ajudaLigada = true; // a mesma para os dois jogadores
let vez = 0;         // muda a cada início ou parada: o que ficou esperando antes disso desiste

function avisar(escrito, erro = false) { $('aviso').textContent = escrito; $('aviso').className = erro ? 'erro' : ''; }

// ---------- Escolhas ----------
const CAMPOS = ['nome0', 'nome1', 'nivel0', 'nivel1', 'musica', 'duracao', 'volume', 'modo', 'aparelho0', 'aparelho1'];
function guardarEscolhas() {
  const tudo = Object.fromEntries(CAMPOS.map((id) => [id, $(id).value]));
  try { localStorage.setItem(GUARDADO, JSON.stringify({ ...tudo, trocar: $('trocar').checked, guia: $('guia').checked, ajuda: ajudaLigada, calibragem })); } catch { /* vale só nesta vez */ }
}
function lerEscolhas() { try { return JSON.parse(localStorage.getItem(GUARDADO)) || {}; } catch { return {}; } }
function encher(id, opcoes) {
  const antes = $(id).value;
  $(id).replaceChildren(...opcoes.map(([valor, nome]) => { const o = document.createElement('option'); o.value = valor; o.textContent = nome; return o; }));
  if (opcoes.some(([valor]) => valor === antes)) $(id).value = antes;
}
/**
 * As melhores para a batalha primeiro. window.BATALHA diz quantas notas a música tem (empacotar.py) e, se já foi medido,
 * quanto a própria voz original acerta: abaixo de 80%, as notas é que estão erradas. Sem nota, a música fica de fora.
 */
function listarMusicas() {
  const contas = window.BATALHA || {}, lista = window.LISTA || [], nome = (m) => (m.nome.length > 55 ? m.nome.slice(0, 54) + '…' : m.nome);
  const grupo = (rotulo, musicas) => { const g = document.createElement('optgroup'); g.label = rotulo; g.append(...musicas.map((m) => { const o = document.createElement('option'); o.value = m.id; o.textContent = nome(m); return o; })); return g; };
  const tipo = (m) => { const c = contas[m.id] ?? {}, { notas = Infinity, acerto = 100, vez = 0 } = typeof c === 'number' ? { notas: c } : c; return notas < 10 ? 'fora' : notas < 60 || acerto < 80 || vez > 15 ? 'menos' : 'boa'; };
  const boas = lista.filter((m) => tipo(m) === 'boa'), menos = lista.filter((m) => tipo(m) === 'menos');
  $('musica').replaceChildren(...[grupo('Boas para batalha', boas), grupo('Menos indicadas', menos)].filter((g) => g.children.length));
}
/** Vale na hora, mesmo no meio da partida, e sempre para os dois. */
function mudarAjuda(ligada) {
  ajudaLigada = ligada;
  for (const b of document.querySelectorAll('.ajuda')) { b.textContent = 'Ajuda: ' + (ligada ? 'ligada' : 'desligada'); b.setAttribute('aria-pressed', ligada); }
  if (jogo) for (const j of jogo.jogadores) j.ajuda = ligada ? 'ligada' : 'desligada';
}
const nomeDe = (i) => $('nome' + i).value.trim() || 'Jogador ' + (i + 1);
const escolhaDeMic = () => ({ modo: $('modo').value, aparelhos: [$('aparelho0').value, $('aparelho1').value], trocar: $('trocar').checked && $('modo').value !== 'turnos' });
const chaveDoMic = () => JSON.stringify(escolhaDeMic());
const medidas = () => (calibragem.chave === chaveDoMic() ? calibragem : PADRAO);
function mostrarLigacao() {
  const modo = $('modo').value;
  $('rotuloAparelho1').hidden = modo !== 'dois';
  $('rotuloTrocar').hidden = modo === 'turnos';
  [0, 1].forEach((i) => { $('medidorNome' + i).textContent = modo === 'turnos' ? 'Canal ' + (i + 1) : nomeDe(i); $('medidor' + i).lastElementChild.style.left = Math.min(98, larguraDe(medidas().pisos[i])) + '%'; });
  $('atraso').value = window.Atraso.ler() || 0;
  $('atrasoTexto').textContent = window.Atraso.texto(window.Atraso.ler());
}

async function procurar() {
  avisar('Procurando microfones...');
  try {
    const { microfones, modo, canais } = await procurarMicrofones(), lista = microfones.map((m) => [m.id, m.nome]);
    for (const id of ['aparelho0', 'aparelho1']) encher(id, lista);
    if (lista[1] && $('aparelho0').value === $('aparelho1').value) $('aparelho1').value = (lista.find(([id]) => id !== $('aparelho0').value) || lista[0])[0];
    $('modo').value = modo;
    mostrarLigacao();
    guardarEscolhas();
    avisar('Achei ' + lista.length + (lista.length === 1 ? ' aparelho' : ' aparelhos') + (canais > 1 ? ', com dois canais' : ', com um canal só') + '. Clique em Testar microfones.');
    return true;
  } catch (e) { avisar(explicarMicrofone(e), true); return false; }
}

// ---------- Música ----------
function notasDaMusica(id, m) {
  try { const minhas = localStorage.getItem('canto-notas-' + id); if (minhas) return M.lerUltraStar(minhas); } catch { /* correção estragada: valem as notas da música */ }
  return m.notas ? M.lerUltraStar(m.notas) : null;
}
async function abrirMusica() {
  const id = $('musica').value, comVoz = $('guia').checked;
  if (musica && musica.id === id && (musica.voz || !comVoz)) return musica;
  musica = null; // solta a anterior antes de abrir outra: cada uma ocupa uns 100 MB
  const m = await carregarArquivo(id), melodia = notasDaMusica(id, m);
  if (!melodia || montarBlocos(melodia).length < 4) throw new Error('esta música não tem notas para pontuar. Escolha outra.');
  const nova = { id, nome: m.nome, melodia, som: await decodificar(m.som), voz: comVoz && m.voz ? await decodificar(m.voz) : null };
  return (musica = nova);
}

// ---------- Teste de microfones ----------
const larguraDe = (forca) => Math.min(100, Math.sqrt(forca) * 220);
function mostrarMedidores(vozes) {
  vozes.forEach((v, i) => {
    $('medidor' + i).firstElementChild.style.width = larguraDe(v.forca) + '%';
    $('medidorNota' + i).textContent = v.midi === null || v.forca < medidas().pisos[i] ? '' : M.nomeNota(v.midi);
  });
}
async function abrirMicrofones() {
  if (!$('aparelho0').options.length && !(await procurar())) return null;
  const minha = vez;
  const nova = await abrirEntrada(escolhaDeMic(), () => { if (entrada === nova) { pararTudo(); avisar('Um microfone foi desligado. Confira o cabo.', true); } });
  if (minha !== vez) { nova.fechar(); return null; }
  await window.Atraso.acharSaida(); // com o microfone liberado, o nome da caixa aparece
  mostrarLigacao();
  nova.fone = await window.Fone.abrir(nova.ctx, { entrada: nova.latencia, junto: volumeDaMusica });
  if (minha !== vez) { nova.fone.fechar(); nova.fechar(); return null; }
  if (escolhaDeMic().trocar) nova.lados.reverse();
  return nova;
}

/** Escuta por um tempo. Com voz: só conta os instantes em que alguém canta, até somar o bastante. */
async function escutar({ segundos, comVoz = false, sala = [0, 0], limite = 20 }) {
  const minha = vez, leituras = [], comeco = performance.now();
  let ouvido = 0, antes = comeco;
  while (ouvido < segundos && (performance.now() - comeco) / 1000 < limite) {
    await new Promise((r) => setTimeout(r, 30));
    if (minha !== vez) return null;
    const vozes = lerVozes(entrada), agora = performance.now();
    mostrarMedidores(vozes);
    if (!comVoz || vozes.some((v, i) => v.midi !== null && v.forca > Math.max(0.004, 1.4 * sala[i]))) {
      ouvido += (agora - antes) / 1000;
      leituras.push({ forcas: vozes.map((v) => v.forca), parecidos: canaisParecidos(...entrada.amostras) });
    }
    antes = agora;
  }
  return ouvido < segundos * 0.6 ? { ouviu: false } : { ouviu: true, leituras, forcas: [0, 1].map((i) => M.mediana(leituras.map((l) => l.forcas[i]))), parecidos: leituras.map((l) => l.parecidos).filter((p) => p !== null) };
}

function tocarTrecho(ctx, m, de, quando, volume, fone) {
  const saida = ctx.createGain();
  saida.gain.value = volume;
  saida.connect(fone.musica);
  if (m.voz && $('guia').checked) fone.tocarGuia({ voz: m.voz, musica: m.som, zero: quando, de });
  const f = ctx.createBufferSource();
  f.buffer = m.som; f.connect(saida); f.start(quando, de);
  return { stop() { f.stop(); fone.parar(); } };
}
const volumeDaMusica = () => (Number($('volume').value) / 100) ** 2;

async function testar() {
  if (entrada) { pararTudo(); return; }
  vez++;
  const minha = vez, turnos = $('modo').value === 'turnos', dizer = (escrito) => { $('passoDoTeste').textContent = escrito; }, resultado = [];
  $('resultadoDoTeste').replaceChildren();
  $('comecar').disabled = true;
  try {
    dizer('Abrindo...');
    const m = await abrirMusica();
    entrada = await abrirMicrofones();
    if (!entrada || minha !== vez) return;
    $('testar').textContent = 'Parar teste';
    avisar('');
    dizer('Fiquem em silêncio: medindo a sala com a música.');
    const tocando = tocarTrecho(entrada.ctx, m, Math.max(0, m.melodia.notas[0].inicio), entrada.ctx.currentTime + 0.1, volumeDaMusica(), entrada.fone);
    await escutar({ segundos: 0.8 });
    const sala = await escutar({ segundos: 4 });
    tocando.stop();
    if (!sala) return;
    sala.forcas = [0, 1].map((i) => sala.leituras.map((l) => l.forcas[i]).sort((a, b) => a - b)[Math.floor(sala.leituras.length * 0.9)]);
    const passos = turnos ? [['alguém', 'um']] : [[nomeDe(0), 'um'], [nomeDe(1), 'dois']], volumes = { sala: sala.forcas }, copias = [];
    for (const [quem, chave] of passos) {
      dizer('Agora só ' + quem + ': cante uma nota longa, "aaaa".');
      await escutar({ segundos: 0.7 }); // o fim da voz de antes não entra na conta
      const r = await escutar({ segundos: 2, comVoz: true, sala: sala.forcas });
      if (!r) return;
      if (!r.ouviu) { resultado.push('Não ouvi ' + quem + '. Confira o cabo, o volume do microfone e se a chave está ligada.'); break; }
      volumes[chave] = r.forcas;
      copias.push(...r.parecidos);
    }
    concluirTeste(volumes, copias, turnos, resultado);
  } catch (e) { resultado.push(explicarMicrofone(e)); }
  finally {
    if (minha === vez) {
      dizer(resultado.length ? 'Terminou com avisos:' : 'Tudo certo! Podem começar.');
      $('resultadoDoTeste').replaceChildren(...resultado.map((r) => { const li = document.createElement('li'); li.textContent = r; return li; }));
      soltarMicrofones();
      mostrarLigacao();
      guardarEscolhas();
    }
  }
}

function concluirTeste(volumes, copias, turnos, resultado) {
  if (turnos) {
    if (!volumes.um) return;
    calibragem = { ...PADRAO, chave: chaveDoMic(), pisos: volumes.sala.map((s, i) => Math.max(0.004, Math.min(1.8 * s, volumes.um[i] * 0.5 || 1))) };
    return;
  }
  if (mesmoSom(volumes, copias)) {
    $('modo').value = 'turnos';
    calibragem = { chave: '', ...PADRAO };
    resultado.push('Os dois canais trazem o mesmo som, então não dá para separar as vozes. Mudei para "Por turnos". Para cantarem juntos, abra o pan da mesa: microfone 1 todo na esquerda, 2 todo na direita. Depois teste de novo.');
    return;
  }
  if (!volumes.um || !volumes.dois) return;
  let c = calibrar(volumes);
  if (volumes.um[1] > 1.5 * volumes.um[0] && volumes.dois[0] > 1.5 * volumes.dois[1]) {
    $('trocar').checked = !$('trocar').checked;
    c = calibrar(Object.fromEntries(Object.entries(volumes).map(([k, [a, b]]) => [k, [b, a]])));
    resultado.push('Os microfones estavam trocados. Já inverti os lados.');
  }
  calibragem = { chave: chaveDoMic(), pisos: c.pisos, ganhos: c.ganhos, limite: c.limite };
  resultado.push(...c.problemas);
}

function soltarMicrofones() {
  if (entrada && entrada.fone) entrada.fone.fechar();
  if (entrada) entrada.fechar();
  entrada = null;
  $('testar').textContent = 'Testar microfones';
  $('comecar').disabled = false;
  mostrarMedidores([{ forca: 0, midi: null }, { forca: 0, midi: null }]);
}
function pararTudo() {
  vez++;
  if (jogo) cancelAnimationFrame(jogo.quadro);
  jogo = null;
  window.Atraso.avisarMudo('');
  soltarMicrofones();
  $('passoDoTeste').textContent = '';
  $('jogo').hidden = true;
  $('fim').hidden = true;
}

// ---------- Medir atraso ----------
async function medirAtraso() {
  pararTudo();
  const minha = vez;
  $('comecar').disabled = $('testar').disabled = $('medir').disabled = true;
  try {
    entrada = await abrirMicrofones();
    if (!entrada || minha !== vez) return;
    avisar('Vão tocar 10 cliques. Deixe o microfone perto da caixa ou bata palma junto com eles.');
    const { ctx } = entrada, volume = ctx.createGain();
    volume.gain.value = Math.max(0.1, volumeDaMusica());
    volume.connect(entrada.fone.musica);
    const medida = window.Atraso.criarMedida(ctx, volume);
    let fim = null;
    while (!fim) {
      await new Promise((r) => setTimeout(r, 15));
      if (minha !== vez) return;
      const vozes = lerVozes(entrada);
      mostrarMedidores(vozes);
      fim = medida.ouvir(entrada.amostras[vozes[1].forca > vozes[0].forca ? 1 : 0]);
    }
    if (fim.ms === null) { avisar('Não deu para medir: ouvi poucos cliques ou fora do ritmo. Aumente o volume, chegue o microfone mais perto da caixa e tente de novo.', true); return; }
    window.Atraso.guardar(fim.ms);
    avisar('Atraso medido: ' + window.Atraso.texto(fim.ms) + '. Já podem cantar.');
  } catch (e) { if (minha === vez) avisar(explicarMicrofone(e), true); }
  finally { $('testar').disabled = $('medir').disabled = false; if (minha === vez) { soltarMicrofones(); mostrarLigacao(); } }
}

// ---------- Partida ----------
async function comecar() {
  pararTudo();
  const minha = vez;
  $('comecar').disabled = $('testar').disabled = true;
  avisar('Abrindo a música...');
  try {
    const m = await abrirMusica();
    if (minha !== vez) return;
    entrada = await abrirMicrofones();
    if (!entrada) return;
    avisar('');
    guardarEscolhas();
    montarJogo(m);
  } catch (e) { soltarMicrofones(); avisar(/música/.test(e.message) ? 'Não deu: ' + e.message : explicarMicrofone(e), true); }
  finally { $('testar').disabled = false; $('comecar').disabled = false; }
}

function montarJogo(m) {
  const turnos = $('modo').value === 'turnos', blocos = montarBlocos(m.melodia, { turnos, ate: Number($('duracao').value) || Infinity }).filter((b) => b.fim <= m.som.duration), fatores = fatoresJustos(blocos);
  const ini = Math.max(0, blocos[0].inicio - 4), fim = Math.min(m.som.duration, blocos[blocos.length - 1].fim + 2), zero = entrada.ctx.currentTime + 3.2;
  const jogadores = [0, 1].map((i) => criarJogador({ nome: nomeDe(i), nivel: $('nivel' + i).value, ajuda: ajudaLigada ? 'ligada' : 'desligada', lado: i, fator: fatores[i] }));
  jogo = { melodia: m.melodia, blocos, turnos, jogadores, faixa: faixaDaPista(blocos), ini, fim, zero, mostrados: [0, 0], rastros: [[], []], flashes: [[], []], subiu: [0, 0], faixaDoMeio: null, naFrente: null, atraso: window.Atraso.ler(), vigias: [0, 1].map(window.Atraso.criarVigia), medidas: medidas() };
  jogo.tocando = tocarTrecho(entrada.ctx, m, ini, zero, volumeDaMusica(), entrada.fone);
  $('fim').hidden = true;
  $('jogo').hidden = false;
  if (document.activeElement) document.activeElement.blur();
  const este = jogo, girar = () => { if (jogo !== este) return; este.quadro = requestAnimationFrame(girar); quadroDoJogo(este); };
  girar();
}

/** A voz que vale para cada jogador agora. Nos turnos, vale o microfone mais forte, para quem estiver na vez. */
function vozesDosJogadores(j, vozes) {
  const { pisos, ganhos, limite } = j.medidas;
  if (!j.turnos) return [0, 1].map((i) => vozDoDono(vozes[i], vozes[1 - i], { piso: pisos[i], ganho: ganhos[i] }, { ganho: ganhos[1 - i] }, limite));
  const mais = vozes[1].forca > vozes[0].forca ? 1 : 0, midi = vozes[mais].forca >= pisos[mais] ? vozes[mais].midi : null;
  return [midi, midi];
}

// Avisa na tela quando a voz de alguém não chega ao PC. Nos turnos há um microfone só.
function vigiarMicrofones(j, lidas, t) {
  const canta = !!M.notaEm(j.melodia, t), agora = performance.now() / 1000;
  if (j.turnos) return window.Atraso.avisarMudo(j.vigias[0](agora, Math.max(...lidas.map((v) => v.forca)), canta) ? 'o microfone' : '');
  const mudos = j.jogadores.filter((_, i) => j.vigias[i](agora, lidas[i].forca, canta)).map((p) => p.nome);
  window.Atraso.avisarMudo(mudos.length ? 'o microfone de ' + mudos.join(' e ') : '');
}

function quadroDoJogo(j) {
  const { ctx } = entrada, passou = ctx.currentTime - j.zero, { saida, total } = window.Atraso.caminho(ctx, entrada.latencia, j.atraso);
  const tela = j.ini + passou - saida, voz = j.ini + passou - total - entrada.amostras[0].length / ctx.sampleRate / 2;
  const lidas = lerVozes(entrada);
  vigiarMicrofones(j, lidas, voz);
  entrada.fone.acompanhar(!M.notaEm(j.melodia, tela));
  vozesDosJogadores(j, lidas).forEach((midi, i) => {
    const jogador = j.jogadores[i];
    if (voz >= j.ini) for (const r of ouvirJogador(jogador, j.blocos, voz, midi, j.jogadores[1 - i].pontos)) festejar(j, i, r);
    guardarRastro(j, i, voz);
    j.mostrados[i] += (jogador.pontos - j.mostrados[i]) * 0.2;
  });
  verVirada(j);
  desenharPalco($('palco'), j, tela);
  if (Math.min(tela, voz) >= j.fim) terminar(j);
}

// O rastro mostra a voz já puxada pela ajuda, na oitava da nota.
function guardarRastro(j, i, t) {
  const rastro = j.rastros[i], { mira } = j.jogadores[i];
  while (rastro.length && rastro[0].t < t - ANTES - 0.5) rastro.shift();
  if (mira) rastro.push({ t, midi: mira.midi, certo: mira.certo });
}

// ---------- Festa ----------
const MARCOS = [10, 20, 30, 50, 75, 100];
function festejar(j, i, r) {
  const jogador = j.jogadores[i], cor = CORES_DO_LADO[i], agora = performance.now(), px = innerHeight * 0.045;
  j.flashes[i] = j.flashes[i].filter((f) => agora - f.quando < f.dura && f.altura !== 0.2);
  j.flashes[i].push({ escrito: r.nome + (r.pontos ? ' +' + r.pontos : ''), quando: agora, dura: 800, cor: r.nome === 'Perfeito' ? OURO : r.nome === 'Bom' ? CLARO : APAGADO, px, altura: 0.2, faiscas: r.nome === 'Perfeito' });
  if (r.pontos && DEGRAUS.some((d) => d.vezes > 1 && d.desde === jogador.sequencia)) j.subiu[i] = agora; // o multiplicador pulsa ao subir
  if (r.ligouTurbo) j.flashes[i].push({ escrito: 'TURBO: vale o dobro!', quando: agora, dura: 1800, cor: OURO, px: px * 1.5, altura: 0.55 });
  else if (r.pontos && MARCOS.includes(jogador.sequencia)) j.flashes[i].push({ escrito: jogador.sequencia + ' seguidas!', quando: agora, dura: 1500, cor, px: px * 1.4, altura: 0.55 });
}
function verVirada(j) {
  const lider = vencedor(j.jogadores);
  if (lider === null || lider === j.naFrente) return;
  if (j.naFrente !== null) j.faixaDoMeio = { escrito: j.jogadores[lider].nome + ' virou o placar!', quando: performance.now(), cor: CORES_DO_LADO[lider] };
  j.naFrente = lider;
}

function terminar(j) {
  cancelAnimationFrame(j.quadro);
  jogo = null;
  j.tocando.stop();
  soltarMicrofones();
  window.Atraso.avisarMudo('');
  const ganhou = vencedor(j.jogadores);
  $('fimTitulo').textContent = ganhou === null ? 'Empate!' : j.jogadores[ganhou].nome + ' venceu!';
  $('fimTitulo').style.color = ganhou === null ? CLARO : CORES_DO_LADO[ganhou];
  $('fimContas').replaceChildren(...j.jogadores.map((p, i) => {
    const caixa = document.createElement('div'), nome = document.createElement('b'), pontos = document.createElement('strong'), contas = document.createElement('span');
    caixa.className = 'jogador ' + ['um', 'dois'][i];
    nome.textContent = p.nome;
    pontos.textContent = p.pontos.toLocaleString('pt-BR');
    contas.textContent = acertoDoJogador(p) + '% de acerto. Maior sequência: ' + p.maior + '. Perfeitos: ' + p.contas.Perfeito + '.';
    caixa.append(nome, pontos, contas);
    return caixa;
  }));
  $('fim').hidden = false;
  $('revanche').focus();
}

// ---------- Botões ----------
function iniciarTela() {
  for (const i of [0, 1]) encher('nivel' + i, Object.entries(NIVEIS).map(([id, n]) => [id, n.nome]));
  encher('modo', Object.entries(MODOS));
  listarMusicas();
  const antes = lerEscolhas();
  for (const i of [0, 1]) $('nivel' + i).value = 'normal';
  for (const id of CAMPOS) if (antes[id] !== undefined && !(id.startsWith('aparelho')) && ($(id).tagName !== 'SELECT' || [...$(id).options].some((o) => o.value === antes[id]))) $(id).value = antes[id];
  $('trocar').checked = !!antes.trocar;
  $('guia').checked = !!antes.guia || $('playback').checked; // o Playback pode vir ligado do modo de 1 jogador
  mudarAjuda(antes.ajuda !== false);
  if (antes.calibragem && antes.calibragem.pisos) calibragem = antes.calibragem;
  mostrarLigacao();
  reencontrar(antes);
}
// Os mesmos aparelhos da outra vez, sem pedir nada: a lista vem com nome se o microfone já foi permitido.
async function reencontrar(antes) {
  if (!navigator.mediaDevices || !antes.aparelho0) return;
  const lista = (await listarMicrofones()).map((m) => [m.id, m.nome]);
  if (!lista.some(([id]) => id === antes.aparelho0)) return;
  encher('aparelho0', lista); encher('aparelho1', lista);
  $('aparelho0').value = antes.aparelho0;
  if (lista.some(([id]) => id === antes.aparelho1)) $('aparelho1').value = antes.aparelho1;
  mostrarLigacao();
}
window.Fone.montarPainel($('fone'));
for (const id of [...CAMPOS, 'trocar', 'guia']) $(id).addEventListener('change', () => { mostrarLigacao(); guardarEscolhas(); });
$('atraso').oninput = () => { window.Atraso.guardar(Number($('atraso').value)); mostrarLigacao(); };
$('medir').onclick = medirAtraso;
if (navigator.mediaDevices) navigator.mediaDevices.addEventListener('devicechange', () => window.Atraso.acharSaida().then(mostrarLigacao));
window.Atraso.acharSaida().then(mostrarLigacao);
for (const b of document.querySelectorAll('.ajuda')) b.onclick = () => { mudarAjuda(!ajudaLigada); guardarEscolhas(); b.blur(); };
$('procurar').onclick = procurar;
$('testar').onclick = testar;
$('comecar').onclick = $('revanche').onclick = comecar;
$('parar').onclick = $('outra').onclick = pararTudo;
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('jogo').hidden) pararTudo(); });
iniciarTela();
