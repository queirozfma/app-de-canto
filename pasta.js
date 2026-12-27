// Navegador de samples, comum ao Estúdio e ao Sampler: conecta uma pasta do PC, procura e avisa qual som foi clicado.
// Só leitura: nada é copiado nem alterado. A página que usa precisa ter: #conectar, #pastaInfo, #buscaSom, #pastaArquivos e #achados.
'use strict';
window.Pasta = (() => {
  const $ = (id) => document.getElementById(id);
  const SOM = /\.(wav|mp3|ogg|flac|aif|aiff|m4a)$/i, MAX = 200;
  const REGRAS = [['aberto', /open|\boh\b|aberto/i], ['chimbal', /hat|chimbal|\bhh\b/i], ['prato', /crash|prato|cymbal|ride/i], ['palma', /clap|snap|palma/i],
    ['caixa', /snare|caixa|rim/i], ['grave808', /808|bass|\bsub/i], ['bumbo', /kick|bumbo|stomp/i]];
  let sons = [], leitura = 0;
  let aoUsar = () => {}, avisar = () => {}; // quem chama montar() troca pelos seus

  // A pasta escolhida fica lembrada neste PC. O navegador pede a permissão de novo a cada vez que o app abre.
  const banco = () => new Promise((ok, falha) => {
    const p = indexedDB.open('canto-pasta', 1);
    p.onupgradeneeded = () => p.result.createObjectStore('p');
    p.onsuccess = () => ok(p.result); p.onerror = () => falha(p.error);
  });
  async function lembrar(valor) {
    const b = await banco();
    return new Promise((ok, falha) => {
      const o = b.transaction('p', valor ? 'readwrite' : 'readonly').objectStore('p'), r = valor ? o.put(valor, 'pasta') : o.get('pasta');
      r.onsuccess = () => ok(r.result); r.onerror = () => falha(r.error);
    });
  }

  /** @param {string} caminho @returns {string} peça de bateria que o nome sugere; "perc" quando não dá para saber */
  function pecaPeloNome(caminho) {
    if (/hat|chimbal/i.test(caminho) && /open|\boh\b|aberto/i.test(caminho)) return 'aberto'; // "OPEN HATS/hat 2": o arquivo sozinho parece fechado
    for (const parte of caminho.split('/').reverse()) for (const [peca, regra] of REGRAS) if (regra.test(parte)) return peca;
    return 'perc';
  }
  const anotar = (caminho, abrir) => { if (SOM.test(caminho) && !/__MACOSX|(^|\/)\._/.test(caminho)) sons.push({ caminho, nome: caminho.split('/').pop().replace(SOM, ''), abrir }); };

  async function lerPasta(alca) {
    const minha = ++leitura;
    sons = [];
    const fila = [[alca, '']];
    while (fila.length) {
      const [d, base] = fila.shift();
      for await (const [nome, item] of d.entries()) {
        if (minha !== leitura) return;
        if (item.kind === 'directory') fila.push([item, base + nome + '/']);
        else anotar(base + nome, () => item.getFile());
      }
      $('pastaInfo').textContent = 'lendo... ' + sons.length + ' sons';
    }
    pronta(alca.name);
  }
  function pronta(nome) {
    sons.sort((a, b) => a.caminho.localeCompare(b.caminho, 'pt-BR', { numeric: true }));
    $('conectar').textContent = 'Trocar pasta';
    $('buscaSom').hidden = $('achados').hidden = false;
    $('pastaInfo').textContent = nome + ': ' + sons.length.toLocaleString('pt-BR') + ' sons';
    listar();
  }

  async function conectar() {
    try {
      if (!window.showDirectoryPicker) { $('pastaArquivos').click(); return; }
      const guardada = !sons.length && await lembrar().catch(() => null);
      if (guardada && await guardada.requestPermission({ mode: 'read' }) === 'granted') { await lerPasta(guardada); return; }
      const alca = await window.showDirectoryPicker({ mode: 'read' });
      await lembrar(alca).catch(() => {}); // sem lembrar, é só escolher de novo na próxima vez
      await lerPasta(alca);
    } catch (e) { if (e.name !== 'AbortError') avisar('Não deu para abrir a pasta: ' + e.message, true); }
  }

  function listar() {
    const palavras = $('buscaSom').value.toLowerCase().split(/\s+/).filter(Boolean);
    const achados = sons.filter((s) => { const c = s.caminho.toLowerCase(); return palavras.every((p) => c.includes(p)); });
    $('achados').replaceChildren(...achados.slice(0, MAX).map((s) => {
      const b = document.createElement('button'), onde = document.createElement('small');
      b.textContent = s.nome; onde.textContent = s.caminho.split('/').slice(-3, -1).join(' / ');
      b.title = s.caminho; b.append(onde);
      b.onclick = () => clicar(s, b);
      return b;
    }));
    if (achados.length > MAX) { const p = document.createElement('p'); p.textContent = `Mostrando ${MAX} de ${achados.length.toLocaleString('pt-BR')}. Escreva mais para achar, como "kick coala".`; $('achados').append(p); }
    if (!achados.length) $('achados').textContent = 'Nenhum som com esse nome.';
  }

  function clicar(som, botao) {
    document.querySelectorAll('#achados .usado').forEach((b) => b.classList.remove('usado'));
    botao.classList.add('usado');
    aoUsar(som, botao);
  }

  function receberArquivos(evento) { // caminho de quem não tem o seletor de pasta novo
    const arquivos = [...evento.target.files];
    if (!arquivos.length) return;
    leitura++; sons = [];
    for (const f of arquivos) anotar(f.webkitRelativePath.split('/').slice(1).join('/'), async () => f);
    pronta(arquivos[0].webkitRelativePath.split('/')[0]);
  }

  /**
   * Liga os botões da página ao navegador de samples.
   * @param {object} opcoes
   * @param {(som: {nome: string, caminho: string, abrir: () => Promise<File>}, botao: HTMLElement) => void} opcoes.usar chamado a cada som clicado
   * @param {(texto: string, erro?: boolean) => void} opcoes.avisar mostra uma mensagem na página
   */
  function montar(opcoes) {
    aoUsar = opcoes.usar;
    avisar = opcoes.avisar;
    $('conectar').onclick = conectar;
    $('buscaSom').oninput = listar;
    $('pastaArquivos').onchange = receberArquivos;
    lembrar().then((alca) => { if (alca && !sons.length) $('conectar').textContent = 'Reconectar ' + alca.name; }).catch(() => {}); // sem pasta lembrada, o botão fica como está
  }
  return { montar, pecaPeloNome };
})();
