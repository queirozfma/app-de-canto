// Janela de projetos do Sampler e rascunho automático: fechar a página não perde o que foi montado.
'use strict';
(() => {
  const E = window.Sampler, $ = (id) => document.getElementById(id), G = window.SamplerGuardar, guarda = G.abrirGuarda();
  const RASCUNHO = '\u0000rascunho', ENTRE_RASCUNHOS = 2000; // o nome começa com um caractere que ninguém digita
  const AJUSTES = ['bpm', 'compassos', 'grade', 'balanco'];
  let aberto = ''; // nome do projeto aberto; vazio = ainda sem nome

  // ---------- Tela <-> projeto ----------
  const conteudoDaTela = () => ({ pads: E.pads, golpes: E.golpes, corte: E.corte, ajustes: Object.fromEntries(AJUSTES.map((id) => [id, $(id).value])) });
  function porNaTela(conteudo, nome) {
    if (E.tocando) E.parar();
    E.guardar(); // abrir por engano tem desfazer
    Object.assign(E, { pads: conteudo.pads, golpes: conteudo.golpes, corte: conteudo.corte, vistaCorte: null });
    for (const id of AJUSTES) if (conteudo.ajustes[id] !== undefined) $(id).value = conteudo.ajustes[id];
    $('balancoTxt').textContent = $('balanco').value + '%';
    E.escolher(0); mudarAberto(nome); E.mostrar();
  }
  function mudarAberto(nome) { aberto = nome; $('projetos').textContent = nome || 'Projetos'; $('projetos').title = nome ? `Projeto: ${nome}` : 'Guardar e abrir projetos'; }

  // ---------- Rascunho ----------
  // Compara antes de gravar, então ficar com a página parada não usa o disco.
  const retrato = () => JSON.stringify({ ...G.separarSons('', conteudoDaTela()).ficha, quando: 0, aberto });
  let ultimoRetrato = '', gravando = false, jaAvisou = false;
  async function guardarRascunho() {
    const agora = retrato();
    if (gravando || agora === ultimoRetrato) return;
    gravando = true;
    try { await guarda.guardar(RASCUNHO, conteudoDaTela(), aberto); ultimoRetrato = agora; jaAvisou = false; } catch (erro) {
      if (!jaAvisou) E.avisar('O rascunho não foi guardado: ' + erro.message, true);
      jaAvisou = true; // uma vez só, para não repetir a cada tentativa
    } finally { gravando = false; }
  }
  async function retomarRascunho() {
    const rascunho = await guarda.abrir(RASCUNHO).catch((erro) => { E.avisar('Não deu para retomar o rascunho: ' + erro.message, true); return null; });
    const telaVazia = !E.pads.some(Boolean) && !E.corte; // a pessoa pode ter começado antes de o rascunho abrir
    if (rascunho && telaVazia && (rascunho.pads.some(Boolean) || rascunho.corte)) { porNaTela(rascunho, rascunho.aberto || ''); E.avisar('Voltei para onde você parou.'); }
    ultimoRetrato = retrato();
    setInterval(guardarRascunho, ENTRE_RASCUNHOS);
    document.addEventListener('visibilitychange', () => { if (document.hidden) guardarRascunho(); });
    addEventListener('pagehide', guardarRascunho);
  }

  // ---------- Janela ----------
  const janela = $('janelaProjetos');
  function dizer(texto, erro = false) { $('avisoProjetos').textContent = texto; $('avisoProjetos').classList.toggle('erro', erro); }
  /** Pede um segundo clique antes de algo que não tem volta. */
  function comConfirmacao(botao, pergunta, fazer) {
    const texto = botao.textContent;
    botao.onclick = () => {
      if (botao.textContent === pergunta) { botao.textContent = texto; fazer(); return; }
      botao.textContent = pergunta;
      setTimeout(() => { if (botao.textContent === pergunta) botao.textContent = texto; }, 4000);
    };
  }
  function linhaDoProjeto({ nome, quando, cheios }) {
    const linha = document.createElement('li'), texto = document.createElement('span'), detalhe = document.createElement('small'), abrir = document.createElement('button'), apagar = document.createElement('button');
    texto.textContent = nome; texto.title = nome;
    detalhe.textContent = `${cheios} pads, ${new Date(quando).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}`;
    abrir.textContent = 'Abrir'; abrir.onclick = () => abrirProjeto(nome);
    apagar.textContent = 'Apagar'; comConfirmacao(apagar, 'Apagar mesmo?', () => apagarProjeto(nome));
    linha.append(texto, detalhe, abrir, apagar);
    return linha;
  }
  async function mostrarLista() {
    const lista = (await guarda.listar()).filter((p) => p.nome !== RASCUNHO);
    $('listaProjetos').replaceChildren(...lista.map(linhaDoProjeto));
    if (!lista.length) $('listaProjetos').textContent = 'Nenhum projeto guardado ainda.';
  }
  const tentar = async (oque, fazer) => { try { await fazer(); } catch (erro) { dizer(`Não deu para ${oque}: ${erro.message}`, true); } };

  let substituir = ''; // nome já existente, à espera do segundo clique
  const guardarProjeto = () => tentar('guardar', async () => {
    const nome = $('nomeProjeto').value.trim();
    if (!nome) { dizer('Escreva um nome para o projeto.', true); $('nomeProjeto').focus(); return; }
    const existe = (await guarda.listar()).some((p) => p.nome === nome);
    if (existe && nome !== aberto && nome !== substituir) { substituir = nome; dizer(`Já existe "${nome}". Clique em Guardar de novo para substituir.`, true); return; }
    substituir = '';
    await guarda.guardar(nome, conteudoDaTela());
    mudarAberto(nome); await mostrarLista(); dizer(`"${nome}" guardado neste PC.`);
  });
  const abrirProjeto = (nome) => tentar('abrir', async () => {
    const conteudo = await guarda.abrir(nome);
    if (!conteudo) { dizer(`"${nome}" não está mais guardado.`, true); await mostrarLista(); return; }
    porNaTela(conteudo, nome); janela.close(); E.avisar(`"${nome}" aberto.`);
  });
  const apagarProjeto = (nome) => tentar('apagar', async () => {
    await guarda.apagar(nome);
    if (nome === aberto) mudarAberto(''); // o que está na tela continua, só perde o nome
    await mostrarLista(); dizer(`"${nome}" apagado.`);
  });
  function novoProjeto() {
    porNaTela({ pads: new Array(64).fill(null), golpes: [], corte: null, ajustes: {} }, '');
    janela.close(); E.avisar('Projeto novo. Desfazer traz o anterior de volta.');
  }

  $('projetos').onclick = () => {
    substituir = ''; $('nomeProjeto').value = aberto; dizer('');
    janela.showModal(); tentar('ler os projetos', mostrarLista);
  };
  $('formProjeto').onsubmit = (e) => { e.preventDefault(); guardarProjeto(); };
  $('novoProjeto').onclick = novoProjeto; $('fecharProjetos').onclick = () => janela.close();
  E.guardarRascunho = guardarRascunho;
  E.rascunhoPronto = retomarRascunho();
})();
