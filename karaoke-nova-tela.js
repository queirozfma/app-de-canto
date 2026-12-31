// Karaokê: a janela "Pôr música nova", uma tabela com uma música por linha. A página não usa a internet: ela pede, e o App de Canto.exe baixa e prepara.
// Tudo o que vem do programa entra com textContent, porque o título é escrito por quem publicou o vídeo.
'use strict';

const RASCUNHOS_GUARDADOS = 'canto-tabela';
let fila = { rodando: false, parando: false, linhas: [] }; // última mensagem {tipo:'fila'} do programa
let rascunhos = completar(lerRascunhos());                 // linhas ainda não enviadas ao programa
let colandoEm = null;                                      // de quem é a letra da caixa: {video} ou {rascunho}
const pedirAoPrograma = (pedido) => { if (PROGRAMA) window.chrome.webview.postMessage(pedido); };

/** A tabela abre com as linhas que cabem na tela, contando as que já estão no programa. */
function completar(linhas) { return comLinhaVazia(linhas, Math.max(3, Math.floor((innerHeight - 270) / 45)) - fila.linhas.length); }

// Trocar de tela ou fechar o app não pode apagar os links já colados. A autorização não é guardada: marca-se na hora.
function lerRascunhos() {
  try { return JSON.parse(localStorage.getItem(RASCUNHOS_GUARDADOS) || '[]').map(({ link, cifra, letra }) => novoRascunho({ link: String(link || ''), cifra: String(cifra || ''), letra: String(letra || '') })); } catch { return []; }
}
function guardarRascunhos() {
  const cheios = rascunhos.filter((r) => !rascunhoVazio(r)).map(({ link, cifra, letra }) => ({ link, cifra, letra }));
  try { localStorage.setItem(RASCUNHOS_GUARDADOS, JSON.stringify(cheios)); } catch { /* sem espaço: valem só enquanto esta tela estiver aberta */ }
}

// ---------- Desenho ----------
const celula = (...dentro) => { const td = document.createElement('td'); td.append(...dentro); return td; };
function botaoDeLinha(texto, rotulo, aoClicar) {
  const b = document.createElement('button');
  b.textContent = texto;
  b.setAttribute('aria-label', rotulo);
  b.onclick = aoClicar;
  return b;
}
function pedaco(classe, texto) {
  const e = document.createElement('div');
  e.className = classe;
  e.textContent = texto;
  return e;
}

function barrinha() {
  const e = pedaco('andamento', ''), cheia = document.createElement('i');
  e.setAttribute('role', 'progressbar');
  e.append(cheia);
  return e;
}
function encherBarra(barra, porcento, nome) {
  barra.hidden = porcento === null;
  barra.setAttribute('aria-valuenow', porcento || 0);
  barra.setAttribute('aria-label', nome);
  barra.firstChild.style.width = (porcento || 0) + '%';
}

function linhaDoPrograma(l, i) {
  const tr = document.createElement('tr'), n = i + 1, p = linhaDaFila(l), nome = l.nome || l.link;
  tr.className = l.situacao + (colandoEm && colandoEm.video === l.video ? ' escolhida' : '');
  const texto = pedaco('situacao', '');
  if (l.tecnico) texto.title = l.tecnico;
  const situacao = celula(texto, barrinha(), pedaco('falta', ''), pedaco('detalhe', ''));
  if (l.avisos.length) situacao.append(pedaco('avisos', l.avisos.join(' ')));
  if (p.cantar) situacao.append(botaoDeLinha('Cantar', 'Cantar ' + nome, () => cantarNova(l.id)));
  if (p.tentar) situacao.append(botaoDeLinha('Tentar de novo', 'Tentar de novo ' + nome, () => { if (podeComecar()) pedirAoPrograma({ tipo: 'tentar', video: l.video }); }));
  tr.append(celula(pedaco('numero', n)), celula(nome), celula(l.cifra.replace('https://www.', '')),
    celula(botaoDeLinha(l.temLetra ? 'Trocar letra' : 'Colar letra', 'Colar a letra da linha ' + n, () => abrirLetra({ video: l.video }))), celula('✓'), situacao,
    celula(...(p.tirar ? [botaoDeLinha('✕', 'Tirar a linha ' + n + ' da tabela', () => tirarDaFila(l))] : [])));
  return tr;
}
// O que muda a cada segundo é trocado no lugar: refazer a linha engoliria o clique de quem está apertando um botão dela.
function andarLinha(tr, l, lugar) {
  const p = linhaDaFila(l, lugar, fila.rodando), por = (classe, texto) => { const e = tr.querySelector('.' + classe); if (e.textContent !== texto) e.textContent = texto; e.hidden = !texto; };
  por('situacao', p.texto);
  por('falta', p.falta);
  por('detalhe', p.detalhe);
  encherBarra(tr.querySelector('.andamento'), p.barra, 'Andamento de ' + (l.nome || l.link));
}

function linhaDeRascunho(r, i) {
  const tr = document.createElement('tr'), n = fila.linhas.length + i + 1;
  tr.className = colandoEm && colandoEm.rascunho === r.rascunho ? 'escolhida' : '';
  const autorizado = Object.assign(document.createElement('input'), { type: 'checkbox', checked: r.autorizado, disabled: !PROGRAMA });
  autorizado.setAttribute('aria-label', 'Tenho autorização para baixar o áudio da linha ' + n);
  autorizado.onchange = () => { r.autorizado = autorizado.checked; };
  const campo = (qual, rotulo) => {
    const e = Object.assign(document.createElement('input'), { type: 'text', maxLength: 500, spellcheck: false, autocomplete: 'off', value: r[qual], disabled: !PROGRAMA });
    e.setAttribute('aria-label', rotulo + ' da linha ' + n);
    e.dataset.onde = r.rascunho + qual;
    e.oninput = () => {
      const estavaVazia = rascunhoVazio(r);
      r[qual] = e.value;
      if (qual === 'link') r.autorizado = autorizado.checked = false; // a autorização vale para um áudio só
      if (estavaVazia !== rascunhoVazio(r)) { rascunhos = completar(rascunhos); mostrarRascunhos(); }
      guardarRascunhos();
      mostrarBotoes();
    };
    e.onpaste = (ev) => colarLinhas(ev, rascunhos.indexOf(r));
    return e;
  };
  const letra = botaoDeLinha(r.letra ? 'Trocar letra' : 'Colar letra', 'Colar a letra da linha ' + n, () => abrirLetra({ rascunho: r.rascunho }));
  letra.disabled = !PROGRAMA;
  tr.append(celula(pedaco('numero', n)), celula(campo('link', 'Link do YouTube')), celula(campo('cifra', 'Link do Cifra Club')), celula(letra), celula(autorizado), celula(pedaco('motivo', r.motivo)),
    celula(...(rascunhoVazio(r) ? [] : [botaoDeLinha('✕', 'Tirar a linha ' + n + ' da tabela', () => trocarRascunhos(rascunhos.filter((o) => o !== r)))])));
  return tr;
}

// Refazer as linhas tiraria o cursor de quem está digitando, então o foco e a posição voltam para o mesmo campo.
function mostrarRascunhos() {
  const a = document.activeElement, onde = a && a.dataset.onde, posicao = onde && [a.selectionStart, a.selectionEnd];
  $('novaRascunhos').replaceChildren(...rascunhos.map(linhaDeRascunho));
  const mesmo = onde && $('novaRascunhos').querySelector('[data-onde="' + onde + '"]');
  if (mesmo) { mesmo.focus(); mesmo.setSelectionRange(...posicao); }
}
let linhasNaTela = []; // {marca, tr} de cada linha, para refazer só a que mudou de verdade
function mostrarFila() {
  const lugares = lugaresNaFila(fila.linhas), foco = $('novaFila').contains(document.activeElement) ? document.activeElement.getAttribute('aria-label') : null;
  linhasNaTela = fila.linhas.map((l, i) => {
    const marca = JSON.stringify([i, l.video, l.situacao, l.nome, l.cifra, l.temLetra, l.avisos, l.tecnico, l.id, !!colandoEm && colandoEm.video === l.video]), antes = linhasNaTela[i];
    const linha = antes && antes.marca === marca ? antes : { marca, tr: linhaDoPrograma(l, i) };
    andarLinha(linha.tr, l, lugares[l.video]);
    return linha;
  });
  const corpo = $('novaFila');
  linhasNaTela.forEach(({ tr }, i) => { if (corpo.rows[i] !== tr) { if (corpo.rows[i]) corpo.rows[i].replaceWith(tr); else corpo.append(tr); } });
  while (corpo.rows.length > linhasNaTela.length) corpo.lastElementChild.remove();
  if (foco && !corpo.contains(document.activeElement)) [...corpo.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === foco)?.focus();
  mostrarResumo();
}
function mostrarResumo() {
  $('novaResumo').hidden = !fila.linhas.length;
  $('novaContas').textContent = resumoDaFila(fila);
  encherBarra($('novaGeral'), fila.rodando ? Math.min(99, fila.barra || 0) : null, 'Andamento da fila');
  $('novaFalta').textContent = fila.rodando ? tempoQueFalta(fila.falta) + (Number.isFinite(fila.falta) ? ' para a fila toda (estimativa pelas músicas já feitas neste PC)' : ' da fila: aparece depois da primeira música medida neste PC') : '';
}
function mostrarBotoes() {
  const { texto } = botaoDaFila(fila, rascunhos);
  $('novaAbrir').textContent = textoDoCabecalho(fila);
  $('novaComecar').textContent = texto;
  $('novaComecar').hidden = !texto;
  $('novaComecar').disabled = !PROGRAMA;
  $('novaParar').hidden = !fila.rodando;
  $('novaParar').disabled = fila.parando;
  $('novaPesado').hidden = !fila.rodando;
  $('novaMaximo').textContent = fila.maximo ? 'Cabem até ' + fila.maximo + ' músicas na lista.' : '';
}
function mostrarNova() { mostrarFila(); mostrarRascunhos(); mostrarBotoes(); }
function trocarRascunhos(novos) {
  rascunhos = completar(novos);
  if (colandoEm && colandoEm.rascunho && !rascunhos.some((r) => r.rascunho === colandoEm.rascunho)) fecharLetra();
  guardarRascunhos();
  mostrarNova();
}
const dizer = (texto) => { $('novaRecusa').textContent = texto; };

// ---------- Tabela ----------
function colarLinhas(ev, onde) {
  const texto = ev.clipboardData.getData('text/plain');
  if (!ehColagemDeTabela(texto)) return;
  ev.preventDefault();
  const coladas = lerColagem(texto);
  dizer(coladas.length ? '' : 'Não achei links no que foi colado.');
  if (coladas.length) trocarRascunhos(colarNaTabela(rascunhos, onde, coladas));
}

/** Alguém está cantando, corrigindo notas ou pondo letra: o preparo não pode atrapalhar. */
const ocupado = () => !!(sessao || edicao || letrando || $('cantar').disabled);
function podeComecar() {
  dizer(ocupado() ? 'Termine de cantar antes de começar.' : '');
  return !ocupado();
}
function comecarNova() {
  const { pedido } = botaoDaFila(fila, rascunhos), linhas = rascunhos.filter((r) => !rascunhoVazio(r));
  if (!podeComecar()) return;
  if (pedido === 'tentar') { pedirAoPrograma({ tipo: 'tentar' }); return; }
  if (!linhas.length && !quantas(fila, 'esperando')) { dizer('Cole pelo menos um link do YouTube.'); return; }
  for (const r of linhas) r.motivo = '';
  pedirAoPrograma({ tipo: 'comecar', linhas: linhas.map(({ rascunho, link, cifra, letra, autorizado }) => ({ rascunho, link: link.trim(), cifra: cifra.trim(), letra, autorizado })) });
}
function tirarDaFila(l) {
  if (l.situacao !== 'pronta' && !confirm('Tirar esta música da fila? O que já foi baixado e separado se perde.')) return;
  if (colandoEm && colandoEm.video === l.video) fecharLetra();
  pedirAoPrograma({ tipo: 'tirar', video: l.video });
}

// ---------- Letra ----------
const linhaDaLetra = () => colandoEm && (colandoEm.video ? fila.linhas.find((l) => l.video === colandoEm.video) : rascunhos.find((r) => r.rascunho === colandoEm.rascunho));
function abrirLetra(deQuem) {
  colandoEm = deQuem;
  const l = linhaDaLetra(), n = deQuem.video ? fila.linhas.indexOf(l) + 1 : fila.linhas.length + rascunhos.indexOf(l) + 1;
  $('novaColarTitulo').textContent = 'Letra da linha ' + n + (l.nome ? ': ' + l.nome : '');
  $('novaLetra').value = l.letra || '';
  $('novaVerCifra').hidden = !l.cifra.trim();
  $('novaColar').hidden = false;
  dizer('');
  mostrarNova();
  $('novaLetra').focus();
  $('novaColar').scrollIntoView({ block: 'center' }); // com a tabela comprida, a caixa abriria fora da vista
}
function fecharLetra() {
  colandoEm = null;
  $('novaColar').hidden = true;
  $('novaLetra').value = '';
  mostrarNova();
}
function usarLetraColada() {
  const texto = $('novaLetra').value.trim(), l = linhaDaLetra();
  if (!l) { fecharLetra(); return; }
  if (!texto && !colandoEm.rascunho) { dizer('Cole a letra na caixa antes de usar.'); $('novaLetra').focus(); return; }
  if (colandoEm.rascunho) { l.letra = texto; fecharLetra(); trocarRascunhos(rascunhos); return; }
  if (l.situacao === 'pronta' && !podeComecar()) return;
  if (l.id && lerEdicao(l.id)) {
    if (!confirm('Você já corrigiu esta música à mão. A letra nova só aparece se essas correções forem apagadas. Apagar?')) return;
    try { localStorage.removeItem(chaveEdicao(l.id)); } catch { /* sem acesso às correções: a música abre com elas */ }
  }
  pedirAoPrograma({ tipo: 'letra', video: l.video, texto });
  fecharLetra();
}

// ---------- Música pronta ----------
function listarProntas() {
  const escolhida = $('prontas').value;
  $('prontas').replaceChildren($('prontas').options[0], ...(window.LISTA || []).map(({ id, nome }) => {
    const o = document.createElement('option');
    o.value = id;
    o.textContent = nome.length > 40 ? nome.slice(0, 39) + '…' : nome;
    return o;
  }));
  $('prontas').value = escolhida;
}
function recarregarLista() {
  return new Promise((ok, falha) => {
    const s = document.createElement('script');
    s.src = 'musicas/lista.js?' + Date.now();
    s.onload = () => { s.remove(); listarProntas(); ok(); };
    s.onerror = () => { s.remove(); falha(new Error('não consegui ler a lista de músicas.')); };
    document.head.append(s);
  });
}
async function cantarNova(id) {
  if (ocupado()) { dizer('Termine o que está fazendo antes de abrir outra música.'); return; }
  $('nova').close();
  await abrirPronta(id);
}
async function ficaramProntas(ids) {
  for (const id of ids) if (window.MUSICAS) delete window.MUSICAS[id]; // refeita com outra letra: a versão da memória é a velha
  try { await recarregarLista(); } catch (e) { avisar('Há música nova pronta, mas ' + e.message + ' Feche e abra o app.', true); return; }
  if (!ocupado() && !$('nova').open) avisar(ids.length > 1 ? ids.length + ' músicas novas prontas. Procure em Músicas prontas.' : 'Música nova pronta. Procure em Músicas prontas.');
}

// ---------- Conversa com o programa ----------
function receberFila(m) {
  const antes = fila.linhas;
  fila = m;
  if (colandoEm && !linhaDaLetra()) fecharLetra();
  mostrarFila();
  mostrarBotoes();
  if (antes.length !== m.linhas.length) { rascunhos = completar(rascunhos); mostrarRascunhos(); } // a numeração delas vem depois da fila
  const novas = m.linhas.filter((l) => l.situacao === 'pronta' && antes.some((a) => a.video === l.video && a.situacao !== 'pronta'));
  if (novas.length) ficaramProntas(novas.map((l) => l.id));
}
function recusarLinha({ linha, motivo }) {
  const r = rascunhos.find((o) => o.rascunho === linha);
  if (r) { r.motivo = motivo; mostrarRascunhos(); } else dizer(motivo);
}
function ouvirPrograma({ data: m }) {
  if (!m || typeof m !== 'object') return;
  if (m.tipo === 'fila') receberFila(m);
  else if (m.tipo === 'fila-aceita') trocarRascunhos(rascunhos.filter((r) => r.rascunho !== m.rascunho));
  else if (m.tipo === 'fila-recusada') recusarLinha(m);
  else if (m.tipo === 'musica-nova' || m.tipo === 'musica-nova-recusada') $('novaAntigo').hidden = false; // o .exe aberto é de antes da tabela
}

// ---------- Botões ----------
$('novaAbrir').onclick = () => {
  dizer('');
  $('novaSoPrograma').hidden = PROGRAMA;
  rascunhos = completar(rascunhos);
  mostrarNova();
  $('nova').showModal();
  pedirAoPrograma({ tipo: 'estado' });
};
$('novaFechar').onclick = () => $('nova').close();
$('novaComecar').onclick = comecarNova;
$('novaParar').onclick = () => pedirAoPrograma({ tipo: 'parar' });
$('novaUsarLetra').onclick = usarLetraColada;
$('novaVerCifra').onclick = () => { const l = linhaDaLetra(); if (l) pedirAoPrograma({ tipo: 'abrirCifra', cifra: l.cifra }); };
$('novaSairDaLetra').onclick = fecharLetra;

listarProntas();
if (PROGRAMA) {
  window.chrome.webview.addEventListener('message', ouvirPrograma);
  pedirAoPrograma({ tipo: 'estado' }); // pode haver fila em andamento desde antes desta tela
}
mostrarNova();
