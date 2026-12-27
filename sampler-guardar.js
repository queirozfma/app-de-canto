// Guarda os projetos do Sampler no banco do navegador (IndexedDB), só neste PC. Não mexe na tela.
// Cada som é gravado uma vez, separado do projeto: guardar de novo depois de mexer num pad não regrava a música inteira.
/**
 * @typedef {{ pads: (Pad|null)[], golpes: Golpe[], corte: object|null, ajustes: Record<string, string> }} Conteudo  O que está na tela.
 * @typedef {{ nome: string, quando: number, pads: object[], golpes: Golpe[], corte: object|null, ajustes: object, aberto?: string }} Ficha
 *   O projeto sem os sons: no lugar de "buffer" vai "som", o código do som. "aberto" só existe no rascunho: nome do projeto que estava aberto.
 */
'use strict';
window.SamplerGuardar = (() => {
  const codigos = new WeakMap(); // AudioBuffer -> código com que foi guardado
  function codigoDoSom(buffer) {
    if (!codigos.has(buffer)) codigos.set(buffer, Date.now().toString(36) + Math.random().toString(36).slice(2));
    return codigos.get(buffer);
  }

  /** Separa o projeto dos sons. @param {string} nome @param {Conteudo} conteudo @returns {{ ficha: Ficha, sons: Map<string, AudioBuffer> }} */
  function separarSons(nome, conteudo) {
    const sons = new Map();
    const semSom = (peca) => {
      if (!peca) return null;
      const { buffer, ...resto } = peca, som = codigoDoSom(buffer);
      sons.set(som, buffer);
      return { ...resto, som };
    };
    const golpes = conteudo.golpes.map(({ pad, bruto, dur }) => ({ pad, bruto, dur })); // "desde" só vale enquanto toca
    return { ficha: { nome, quando: Date.now(), pads: conteudo.pads.map(semSom), golpes, corte: semSom(conteudo.corte), ajustes: conteudo.ajustes }, sons };
  }
  /** @param {Ficha} ficha @returns {string[]} códigos dos sons que o projeto usa */
  const sonsDaFicha = (ficha) => [...new Set([...ficha.pads, ficha.corte].filter(Boolean).map((peca) => peca.som))];

  const paraGuardar = (buffer) => ({ taxa: buffer.sampleRate, canais: Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c).slice()) });
  function refazerBuffer(codigo, { taxa, canais }) {
    const buffer = new AudioBuffer({ numberOfChannels: canais.length, length: canais[0].length, sampleRate: taxa });
    canais.forEach((canal, c) => buffer.copyToChannel(canal, c));
    codigos.set(buffer, codigo);
    return buffer;
  }

  /** @param {string} [nomeDoBanco] os testes usam outro, para não tocar nos projetos da pessoa */
  function abrirGuarda(nomeDoBanco = 'canto-sampler') {
    const esperar = (pedido) => new Promise((ok, falha) => { pedido.onsuccess = () => ok(pedido.result); pedido.onerror = () => falha(pedido.error); });
    let banco = null;
    function abrirBanco() {
      const pedido = indexedDB.open(nomeDoBanco, 1);
      pedido.onupgradeneeded = () => { pedido.result.createObjectStore('projetos', { keyPath: 'nome' }); pedido.result.createObjectStore('sons'); };
      return esperar(pedido);
    }
    /** Só termina quando o banco confirma que gravou. */
    async function transacao(modo, trabalho) {
      banco ||= abrirBanco().catch((erro) => { banco = null; throw erro; });
      const t = (await banco).transaction(['projetos', 'sons'], modo);
      const fim = new Promise((ok, falha) => { t.oncomplete = ok; t.onabort = () => falha(t.error || new Error('a gravação foi cancelada.')); });
      const [resultado] = await Promise.all([trabalho(t.objectStore('projetos'), t.objectStore('sons')), fim]);
      return resultado;
    }
    async function apagarSonsSemDono(projetos, sons) {
      const usados = new Set((await esperar(projetos.getAll())).flatMap(sonsDaFicha));
      for (const codigo of await esperar(sons.getAllKeys())) if (!usados.has(codigo)) sons.delete(codigo);
    }

    /** Guarda ou substitui. @param {string} nome @param {Conteudo} conteudo @param {string} [aberto] */
    async function guardar(nome, conteudo, aberto) {
      const { ficha, sons: usados } = separarSons(nome, conteudo);
      if (aberto !== undefined) ficha.aberto = aberto;
      await transacao('readwrite', async (projetos, sons) => {
        const jaTem = new Set(await esperar(sons.getAllKeys()));
        for (const [codigo, buffer] of usados) if (!jaTem.has(codigo)) sons.put(paraGuardar(buffer), codigo);
        projetos.put(ficha);
        await apagarSonsSemDono(projetos, sons);
      });
    }
    /** @param {string} nome @returns {Promise<(Conteudo & { nome: string, aberto?: string })|null>} null se não existe */
    const abrir = (nome) => transacao('readonly', async (projetos, sons) => {
      const ficha = await esperar(projetos.get(nome));
      if (!ficha) return null;
      const buffers = new Map(await Promise.all(sonsDaFicha(ficha).map(async (codigo) => {
        const som = await esperar(sons.get(codigo));
        if (!som) throw new Error(`o projeto "${nome}" espera um som que não está mais guardado.`);
        return [codigo, refazerBuffer(codigo, som)];
      })));
      const comSom = (peca) => { if (!peca) return null; const { som, ...resto } = peca; return { ...resto, buffer: buffers.get(som) }; };
      return { ...ficha, pads: ficha.pads.map(comSom), corte: comSom(ficha.corte) };
    });
    /** @returns {Promise<{ nome: string, quando: number, cheios: number }[]>} do mais novo ao mais antigo */
    const listar = async () => (await transacao('readonly', (projetos) => esperar(projetos.getAll())))
      .map((f) => ({ nome: f.nome, quando: f.quando, cheios: f.pads.filter(Boolean).length })).sort((a, b) => b.quando - a.quando);
    const apagar = (nome) => transacao('readwrite', async (projetos, sons) => { projetos.delete(nome); await apagarSonsSemDono(projetos, sons); });
    const contarSons = () => transacao('readonly', (_, sons) => esperar(sons.count()));
    return { guardar, abrir, listar, apagar, contarSons };
  }
  return { separarSons, abrirGuarda };
})();
