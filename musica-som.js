// Abre o som das músicas prontas sem prender a tela. Usado pelo Karaokê e pela Batalha.
'use strict';

const TEXTO_POR_VEZ = 1 << 20; // letras de base64 por pedaço; múltiplo de 4, para cada pedaço fechar sozinho
const respirar = () => new Promise((ok) => setTimeout(ok)); // deixa a tela se mexer entre dois pedaços

/**
 * Lê musicas/<id>.js e devolve o conteúdo, sem deixar cópia na página.
 * @param {string} id nome do arquivo, sem .js
 * @returns {Promise<{nome: string, som: string, voz?: string, notas?: string}>}
 */
function carregarArquivo(id) {
  return new Promise((ok, falha) => {
    const s = document.createElement('script');
    s.src = 'musicas/' + id + '.js';
    s.onload = () => {
      const m = window.MUSICAS && window.MUSICAS[id];
      s.remove();
      if (!m) { falha(new Error('o arquivo musicas/' + id + '.js está com defeito.')); return; }
      delete window.MUSICAS[id];
      ok(m);
    };
    s.onerror = () => { s.remove(); falha(new Error('não achei musicas/' + id + '.js.')); };
    document.head.append(s);
  });
}

/**
 * Passa o texto base64 para bytes, um pedaço por vez.
 * @param {string} texto
 * @returns {Promise<ArrayBuffer>}
 */
async function tirarBase64(texto) {
  const sobra = texto.endsWith('==') ? 2 : texto.endsWith('=') ? 1 : 0;
  const bytes = new Uint8Array(texto.length / 4 * 3 - sobra);
  for (let i = 0; i < texto.length; i += TEXTO_POR_VEZ) {
    const pedaco = atob(texto.slice(i, i + TEXTO_POR_VEZ)), ini = i / 4 * 3;
    for (let k = 0; k < pedaco.length; k++) bytes[ini + k] = pedaco.charCodeAt(k);
    await respirar();
  }
  return bytes.buffer;
}

/**
 * @param {string} texto som em base64
 * @returns {Promise<AudioBuffer>}
 */
async function decodificar(texto) {
  return new OfflineAudioContext(2, 1, 48000).decodeAudioData(await tirarBase64(texto));
}
