// Karaokê: a janela "Pôr música nova". A página não usa a internet: ela pede, e o App de Canto.exe baixa e prepara.
// Tudo o que vem do programa entra com textContent, porque o título é escrito por quem publicou o vídeo.
'use strict';

let musicaNova = null;       // última mensagem {tipo:'musica-nova'} do programa
let vimosPreparar = false;   // só abre sozinha a música que ficou pronta com esta tela aberta
let prontaNaoVista = false;  // ficou pronta enquanto a pessoa fazia outra coisa
let letraEsperando = '';     // letra colada antes de começar: vai depois que o programa aceitar o pedido
const pedirAoPrograma = (pedido) => { if (PROGRAMA) window.chrome.webview.postMessage(pedido); };

function mostrarNova() {
  const e = musicaNova, p = painelNova(e);
  $('novaAbrir').textContent = botaoNova(e, prontaNaoVista);
  for (const id of ['novaLink', 'novaCifra', 'novaNome', 'novaAutorizado']) $(id).disabled = !PROGRAMA || !p.livre;
  $('novaComecar').hidden = !p.livre;
  $('novaComecar').disabled = !PROGRAMA;
  $('novaLetra').disabled = !PROGRAMA || !(p.livre || p.aceitaLetra);
  $('novaUsarLetra').hidden = !p.aceitaLetra;
  $('novaAutomatica').hidden = !(e && e.situacao === 'esperando-letra');
  $('novaVerCifra').hidden = !p.cifra;
  $('novaTentar').hidden = !p.tentar;
  $('novaParar').hidden = !p.parar;
  $('novaDescartar').hidden = !p.descartar;
  $('novaCantar').hidden = !p.pronta;
  $('novaPesado').hidden = !p.rodando;
  $('novaAndamento').hidden = !e || e.situacao === 'vazio';
  $('novaTitulo').textContent = (e && e.nome) || '';
  $('novaFrase').textContent = p.frase;
  $('novaFrase').className = p.tentar ? 'erro' : '';
  $('novaTemLetra').hidden = !(p.aceitaLetra && e.temLetra);
  $('novaBarra').hidden = !p.rodando || e.situacao === 'esperando-letra';
  if (p.porcento === null) $('novaBarra').removeAttribute('value'); else $('novaBarra').value = p.porcento;
  $('novaEtapas').replaceChildren(...p.etapas.map(({ nome, estado }) => {
    const li = document.createElement('li');
    li.className = estado;
    li.textContent = nome;
    if (estado === 'agora') li.setAttribute('aria-current', 'step');
    return li;
  }));
  $('novaAvisos').replaceChildren(...((e && e.avisos) || []).map((texto) => {
    const li = document.createElement('li');
    li.textContent = texto;
    return li;
  }));
}

function recusarNova(campo, motivo) {
  $('novaRecusa').textContent = motivo;
  const onde = { link: 'novaLink', cifra: 'novaCifra', autorizado: 'novaAutorizado', letra: 'novaLetra' }[campo];
  if (onde && !$(onde).disabled) $(onde).focus();
}

/** Alguém está cantando, corrigindo notas ou pondo letra: a música nova não pode atrapalhar. */
const ocupado = () => !!(sessao || edicao || letrando || $('cantar').disabled);

function comecarNova() {
  const pedido = { link: $('novaLink').value.trim(), cifra: $('novaCifra').value.trim(), nome: $('novaNome').value.trim(), autorizado: $('novaAutorizado').checked };
  const falta = ocupado() ? { campo: '', motivo: 'Termine de cantar antes de começar.' } : faltaNaNova(pedido);
  if (falta) { recusarNova(falta.campo, falta.motivo); return; }
  recusarNova('', '');
  letraEsperando = $('novaLetra').value.trim();
  pedirAoPrograma({ tipo: 'comecar', ...pedido });
}
function tentarNova() {
  if (ocupado()) { recusarNova('', 'Termine de cantar antes de continuar.'); return; }
  recusarNova('', '');
  pedirAoPrograma({ tipo: 'tentar' });
}
function usarLetraColada() {
  const texto = $('novaLetra').value.trim();
  if (!texto) { recusarNova('', 'Cole a letra na caixa antes de usar.'); $('novaLetra').focus(); return; }
  recusarNova('', '');
  pedirAoPrograma({ tipo: 'letra', texto });
}

// ---------- Música pronta ----------
function listarProntas() {
  $('prontas').replaceChildren($('prontas').options[0], ...(window.LISTA || []).map(({ id, nome }) => {
    const o = document.createElement('option');
    o.value = id;
    o.textContent = nome.length > 40 ? nome.slice(0, 39) + '…' : nome;
    return o;
  }));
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
async function cantarNova() {
  if (ocupado()) { recusarNova('', 'Termine o que está fazendo antes de abrir a música nova.'); return; }
  const { id } = musicaNova;
  $('nova').close();
  await abrirPronta(id);
}
async function ficouPronta() {
  try { await recarregarLista(); } catch (e) { avisar('A música ficou pronta, mas ' + e.message + ' Feche e abra o app.', true); return; }
  for (const id of ['novaLink', 'novaCifra', 'novaNome', 'novaLetra']) $(id).value = '';
  $('novaAutorizado').checked = false;
  prontaNaoVista = ocupado() && !$('nova').open;
  mostrarNova();
  // Com aviso na janela aberta, espera a pessoa ler; ocupada, não interrompe.
  if (!ocupado() && !(musicaNova.avisos || []).length) await cantarNova();
  else if (!ocupado() && !$('nova').open) avisar((musicaNova.nome || 'A música nova') + ' está pronta. Procure em Músicas prontas.');
}

function ouvirPrograma({ data: m }) {
  if (!m || typeof m !== 'object') return;
  if (m.tipo === 'musica-nova-recusada') { letraEsperando = ''; recusarNova(m.campo, m.motivo || 'O programa recusou o pedido.'); return; }
  if (m.tipo !== 'musica-nova') return;
  musicaNova = m;
  const { rodando } = painelNova(m);
  if (rodando && letraEsperando) { pedirAoPrograma({ tipo: 'letra', texto: letraEsperando }); letraEsperando = ''; }
  mostrarNova();
  if (m.situacao === 'pronta' && vimosPreparar) { vimosPreparar = false; ficouPronta(); }
  if (rodando) vimosPreparar = true;
}

// ---------- Botões ----------
$('novaAbrir').onclick = () => {
  prontaNaoVista = false;
  recusarNova('', '');
  $('novaSoPrograma').hidden = PROGRAMA;
  mostrarNova();
  $('nova').showModal();
  pedirAoPrograma({ tipo: 'estado' });
};
$('novaFechar').onclick = () => $('nova').close();
$('novaLink').oninput = () => { $('novaAutorizado').checked = false; }; // a autorização vale para um áudio só
$('novaComecar').onclick = comecarNova;
$('novaTentar').onclick = tentarNova;
$('novaUsarLetra').onclick = usarLetraColada;
$('novaAutomatica').onclick = () => pedirAoPrograma({ tipo: 'letra', texto: '' });
$('novaVerCifra').onclick = () => pedirAoPrograma({ tipo: 'abrirCifra' });
$('novaParar').onclick = () => pedirAoPrograma({ tipo: 'parar' });
$('novaDescartar').onclick = () => { if (confirm('Descartar esta música? O que já foi baixado e separado se perde.')) { letraEsperando = ''; pedirAoPrograma({ tipo: 'descartar' }); } };
$('novaCantar').onclick = async () => { try { await recarregarLista(); } catch { /* a música abre mesmo sem a lista */ } cantarNova(); };

listarProntas();
if (PROGRAMA) {
  window.chrome.webview.addEventListener('message', ouvirPrograma);
  pedirAoPrograma({ tipo: 'estado' }); // pode haver uma música em andamento desde antes desta tela
}
mostrarNova();
