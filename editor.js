// Editor de notas: corrige na mão, frase por frase, o que o programa ouviu errado.
// Usa as funções de app-de-canto.html. As correções ficam guardadas neste PC; o arquivo da música não muda.
'use strict';

const chaveEdicao = (id) => 'canto-notas-' + id;
function lerEdicao(id) { try { return localStorage.getItem(chaveEdicao(id)); } catch { return null; } }
// Correções guardadas, já lidas. Se o que está guardado não serve, a música abre com as notas dela.
function notasCorrigidas(id) {
  const texto = lerEdicao(id);
  if (!texto) return null;
  try { return M.lerUltraStar(texto); } catch { return null; }
}

function comecarEdicao() {
  if (sessao || escolhida.livre || !audio) return;
  $('tom').value = '0'; // as notas são guardadas no tom original
  edicao = { frases: escolhida.frases.map((f) => ({ ...f, notas: f.notas.map((n) => ({ ...n })) })), i: 0, sel: null, historia: [], mudou: false };
  const g = gradeDa(escolhida);
  edicao.grade = { min: g.min - 3, max: g.max + 3 }; // sobra para subir e descer notas
  document.body.classList.add('editando');
  irParaFrase(Math.max(0, escolhida.frases.findIndex((f) => f.notas.some((n) => !n.semTom))));
  avisar('Arraste a nota para cima ou para baixo. Puxe as pontas para mudar o tamanho. Dois cliques no vazio criam uma nota.');
}
function sairDaEdicao() {
  if (sessao) encerrar();
  edicao = null;
  document.body.classList.remove('editando');
  usar(escolhida);
  zerarVoz();
  desenhar(-1, null);
}
function aplicarEdicao() {
  const frases = edicao.frases.filter((f) => f.notas.length);
  melodia = { ...escolhida, frases, notas: frases.flatMap((f) => f.notas) };
  letraMostrada = '';
}
function irParaFrase(i) {
  if (sessao) encerrar();
  const e = edicao;
  e.i = Math.min(e.frases.length - 1, Math.max(0, i));
  e.sel = null;
  const f = e.frases[e.i], ant = e.frases[e.i - 1], prox = e.frases[e.i + 1];
  // Margem de 0,4 s dos dois lados, sem entrar nas vizinhas. Se uma vizinha passou por cima, a frase continua inteira na janela.
  e.janela = { inicio: Math.min(f.inicio, Math.max(f.inicio - 0.4, ant ? ant.fim : 0)), fim: Math.max(f.fim, Math.min(f.fim + 0.4, prox ? prox.inicio : f.fim + 0.4)) };
  atualizarEdicao();
}
function atualizarEdicao() {
  aplicarEdicao();
  const f = edicao.frases[edicao.i], n = edicao.sel;
  $('edOnde').textContent = 'Frase ' + (edicao.i + 1) + ' de ' + edicao.frases.length + ', em ' + relogio(f.inicio);
  $('edNota').textContent = n ? 'Nota: ' + nomeOitava(n.midi) + ', ' + (n.fim - n.inicio).toFixed(2).replace('.', ',') + ' s' : 'Nenhuma nota escolhida';
  $('edAntes').disabled = edicao.i === 0;
  $('edDepois').disabled = edicao.i === edicao.frases.length - 1;
  $('edApagar').disabled = $('edDividir').disabled = !n;
  $('edDesfazer').disabled = !edicao.historia.length;
  $('edSalvar').disabled = !edicao.mudou;
  $('edVoltar').hidden = !musicaId || !lerEdicao(musicaId);
  pontos = [];
  desenhar(f.inicio, null);
}

// Guarda como estava antes de mexer, para o Desfazer.
function lembrar() {
  edicao.historia.push(JSON.stringify(edicao.frases));
  if (edicao.historia.length > 60) edicao.historia.shift();
  edicao.mudou = true;
}
function desfazer() {
  if (!edicao.historia.length) return;
  edicao.frases = JSON.parse(edicao.historia.pop());
  edicao.sel = null;
  atualizarEdicao();
}
function ordenar() { edicao.frases[edicao.i].notas.sort((a, b) => a.inicio - b.inicio); }
function mudarNota(tom, ini, fim) {
  const n = edicao.sel;
  if (!n) return;
  lembrar();
  n.midi += tom; n.inicio = Math.max(0, n.inicio + ini); n.fim = Math.max(n.inicio + 0.05, n.fim + fim);
  ordenar();
  if (tom) bip(n.midi);
  atualizarEdicao();
}
function apagarNota() {
  const f = edicao.frases[edicao.i], n = edicao.sel;
  if (!n) return;
  lembrar();
  if (n.silaba.trim()) Object.assign(n, { semTom: true, tipo: 'F' }); // a palavra continua na letra, só deixa de ter nota
  else f.notas.splice(f.notas.indexOf(n), 1);
  edicao.sel = null;
  atualizarEdicao();
}
function criarNota(midi, t) {
  lembrar();
  const n = { tipo: ':', midi, inicio: t, fim: t + 0.25, silaba: '', semTom: false, folga: 0.5 };
  edicao.frases[edicao.i].notas.push(n);
  ordenar();
  edicao.sel = n;
  bip(midi);
  atualizarEdicao();
}
function dividirNota() {
  const n = edicao.sel, meio = (n.inicio + n.fim) / 2;
  if (n.fim - n.inicio < 0.1) return;
  lembrar();
  edicao.frases[edicao.i].notas.push({ ...n, inicio: meio, silaba: '' });
  n.fim = meio;
  ordenar();
  atualizarEdicao();
}

let ctxBip = null;
function bip(midi) {
  ctxBip = ctxBip || new AudioContext();
  ctxBip.resume();
  const g = ctxBip.createGain();
  g.gain.value = volumeMelodia() * 0.5;
  g.connect(ctxBip.destination);
  tocar({ ctx: ctxBip, saida: g }, midi, ctxBip.currentTime + 0.01, ctxBip.currentTime + 0.25);
}

// Toca a frase: a voz original com as notas por cima, ou só as notas.
async function ouvirFrase(comVoz) {
  if (sessao) { encerrar(); return; }
  const ctx = new AudioContext(), saida = ctx.createGain(), { inicio, fim } = edicao.janela;
  await ctx.resume();
  saida.gain.value = volumeMelodia();
  saida.connect(ctx.destination);
  const s = { ctx, saida, entrada: 0 }, notas = ctx.createGain(), zero = ctx.currentTime + 0.1;
  notas.gain.value = 0.35;
  notas.connect(saida);
  if (comVoz) {
    const f = ctx.createBufferSource();
    f.buffer = vozGuia || audio;
    f.connect(saida);
    const de = inicio + Number($('ajuste').value) / 1000; // o ajuste de Notas também vale aqui
    f.start(zero + Math.max(0, -de), Math.max(0, de), fim - inicio);
  }
  for (const n of edicao.frases[edicao.i].notas) {
    const a = Math.max(inicio, n.inicio), b = Math.min(fim, n.fim);
    if (!n.semTom && b - a > 0.03) tocar({ ctx, saida: notas }, n.midi, zero + a - inicio, zero + b - inicio);
  }
  comecar(s, () => {
    const t = inicio + ctx.currentTime - zero - atrasoSaida(s);
    desenhar(t, null);
    if (t > fim) { encerrar(); atualizarEdicao(); }
  });
}

function salvarEdicao() {
  if (sessao) encerrar();
  aplicarEdicao();
  if (!melodia.notas.some((n) => !n.semTom)) { avisar('Assim a música fica sem nenhuma nota. Deixe pelo menos uma para salvar.', true); return; }
  const texto = M.fazerUltraStar(melodia);
  try { localStorage.setItem(chaveEdicao(musicaId), texto); } catch { avisar('Não deu para guardar as correções neste PC.', true); return; }
  // Salvar não pode custar o placar, a voz gravada nem o ajuste de Notas.
  const antes = { resultados, gravacao, ajuste: $('ajuste').value };
  const nova = M.lerUltraStar(texto), i = edicao.i, titulo = $('titulo').textContent;
  const [som, voz, id] = [audio, vozGuia, musicaId];
  edicao = null;
  escolher(nova, som, titulo, voz, id);
  ({ resultados, gravacao } = antes);
  mostrarResultados();
  $('replay').hidden = $('salvar').hidden = !gravacao;
  $('ajuste').value = antes.ajuste;
  mostrarAjuste();
  comecarEdicao();
  irParaFrase(i);
  avisar('Correções guardadas. Elas já valem no karaokê.');
}
function voltarAoAutomatico() {
  if (!confirm('Apagar as suas correções desta música e voltar às notas automáticas?')) return;
  const id = musicaId;
  try { localStorage.removeItem(chaveEdicao(id)); } catch { /* não havia nada guardado */ }
  sairDaEdicao();
  if (id.startsWith('arquivo:')) avisar('Correções apagadas. Abra a música de novo para ver as notas originais.');
  else abrirPronta(id);
}

// ---------- Mouse e teclado ----------
{
  const tela = $('linha');
  let arrasto = null;
  const achar = (ev) => {
    const g = geometria(), r = tela.getBoundingClientRect(), px = ev.clientX - r.left, py = ev.clientY - r.top;
    const n = edicao.frases[edicao.i].notas.findLast((q) => !q.semTom && px >= g.x(q.inicio) - 5 && px <= Math.max(g.x(q.fim), g.x(q.inicio) + 6) + 5 && Math.abs(py - g.y(g.dobrar(q.midi))) <= Math.max(8, g.linha));
    return { g, px, py, n };
  };
  tela.addEventListener('pointerdown', (ev) => {
    if (!edicao || sessao) return;
    const { g, px, py, n } = achar(ev);
    edicao.sel = n || null;
    if (n) {
      const larg = g.x(n.fim) - g.x(n.inicio), ponta = Math.min(8, larg / 3);
      arrasto = { g, px, py, n, antes: { ...n }, modo: px > g.x(n.fim) - ponta ? 'fim' : px < g.x(n.inicio) + ponta ? 'inicio' : 'mover', mexeu: false, foto: JSON.stringify(edicao.frases) };
      tela.setPointerCapture(ev.pointerId);
      bip(n.midi);
    }
    atualizarEdicao();
  });
  tela.addEventListener('pointermove', (ev) => {
    if (!edicao) { if (tela.style.cursor) tela.style.cursor = ''; return; }
    if (!arrasto) {
      const { g, px, n } = achar(ev), ponta = n && Math.min(8, (g.x(n.fim) - g.x(n.inicio)) / 3);
      tela.style.cursor = !n ? 'default' : px > g.x(n.fim) - ponta || px < g.x(n.inicio) + ponta ? 'ew-resize' : 'grab';
      return;
    }
    const { g, n, antes, modo } = arrasto, r = tela.getBoundingClientRect();
    const dx = ev.clientX - r.left - arrasto.px, dt = g.tempoDe(ev.clientX - r.left) - g.tempoDe(arrasto.px), tons = -Math.round((ev.clientY - r.top - arrasto.py) / g.linha);
    const era = n.midi;
    if (modo === 'fim') n.fim = Math.max(antes.inicio + 0.05, antes.fim + dt);
    else if (modo === 'inicio') n.inicio = Math.min(antes.fim - 0.05, Math.max(0, antes.inicio + dt));
    else {
      n.midi = antes.midi + tons;
      const anda = Math.abs(dx) > 10 ? dt : 0; // sem isto, subir a nota também a tiraria do tempo
      n.inicio = Math.max(0, antes.inicio + anda); n.fim = n.inicio + antes.fim - antes.inicio;
    }
    if (!arrasto.mexeu && (n.midi !== antes.midi || n.inicio !== antes.inicio || n.fim !== antes.fim)) {
      arrasto.mexeu = true;
      edicao.historia.push(arrasto.foto);
      edicao.mudou = true;
    }
    if (n.midi !== era) bip(n.midi);
    atualizarEdicao();
  });
  const soltar = () => { if (arrasto && edicao) { ordenar(); atualizarEdicao(); } arrasto = null; };
  tela.addEventListener('pointerup', soltar);
  tela.addEventListener('pointercancel', soltar);
  tela.addEventListener('dblclick', (ev) => {
    if (!edicao || sessao) return;
    const { g, px, py, n } = achar(ev);
    if (!n && px > g.esq) criarNota(g.notaDe(py), g.tempoDe(px));
  });
  addEventListener('keydown', (ev) => {
    if (!edicao || /INPUT|SELECT/.test(ev.target.tagName)) return;
    if (ev.ctrlKey && ev.key.toLowerCase() === 'z') { ev.preventDefault(); desfazer(); return; }
    const acoes = {
      ArrowUp: () => mudarNota(1, 0, 0), ArrowDown: () => mudarNota(-1, 0, 0), Delete: apagarNota,
      ArrowLeft: () => (ev.shiftKey ? mudarNota(0, 0, -0.02) : mudarNota(0, -0.02, -0.02)), ArrowRight: () => (ev.shiftKey ? mudarNota(0, 0, 0.02) : mudarNota(0, 0.02, 0.02)),
      PageUp: () => irParaFrase(edicao.i - 1), PageDown: () => irParaFrase(edicao.i + 1),
    };
    if (acoes[ev.key]) { ev.preventDefault(); acoes[ev.key](); }
  });
}

$('editar').onclick = comecarEdicao;
$('edAntes').onclick = () => irParaFrase(edicao.i - 1);
$('edDepois').onclick = () => irParaFrase(edicao.i + 1);
$('edOuvir').onclick = () => ouvirFrase(true);
$('edNotas').onclick = () => ouvirFrase(false);
$('edApagar').onclick = apagarNota;
$('edDividir').onclick = dividirNota;
$('edDesfazer').onclick = desfazer;
$('edSalvar').onclick = salvarEdicao;
$('edVoltar').onclick = voltarAoAutomatico;
$('edBaixar').onclick = () => { aplicarEdicao(); S.baixar(new TextEncoder().encode(M.fazerUltraStar(melodia)), (musicaId || 'musica').replace(/[^a-z0-9-]+/gi, '-') + '.txt', 'text/plain'); };
$('edSair').onclick = () => { if (!edicao.mudou || confirm('Sair sem salvar as correções?')) { sairDaEdicao(); avisar('Clique em Cantar.'); } };
window.temPendente = () => !!((edicao && edicao.mudou) || (letrando && letrando.mudou)); // o programa do Windows pergunta isto antes de fechar
addEventListener('beforeunload', (e) => { if (window.temPendente()) e.preventDefault(); });
