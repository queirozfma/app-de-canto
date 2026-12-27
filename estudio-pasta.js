// Liga o navegador de samples (pasta.js) às batidas do Estúdio. Usa as funções de estudio.js.
'use strict';
(() => {
  const abertos = new Map(); // caminho -> som já decodificado

  async function decodificar(som) {
    if (!abertos.has(som.caminho)) abertos.set(som.caminho, await ctx.decodeAudioData(await (await som.abrir()).arrayBuffer()));
    return abertos.get(som.caminho);
  }

  async function porNaBatida(som, buffer, camada) {
    const peca = $('destinoPeca').value || window.Pasta.pecaPeloNome(som.caminho);
    camada.proprios = { ...camada.proprios, [peca]: { nome: som.nome, buffer } };
    await refazer([camada]);
    mostrarCamadas();
    avisar(som.nome + ' virou ' + NOMES_PECA[peca] + ' na ' + camada.nome + '.');
  }

  async function usarSom(som) {
    try {
      await ligarSom();
      const buffer = await decodificar(som), camada = camadas.find((c) => String(c.id) === $('destino').value);
      S.tocarPeca(ctx, mestre, 'perc', ctx.currentTime + 0.02, 0.9, buffer);
      if (camada) await porNaBatida(som, buffer, camada);
      else avisar('Tocando ' + som.nome + '. Para usar numa batida, escolha a camada em "Pôr em".');
    } catch (e) { avisar('Não deu para abrir ' + som.nome + ': ' + e.message, true); }
  }

  // Chamado por estudio.js quando a lista de camadas muda.
  window.atualizarDestinos = () => {
    const destino = $('destino'), antes = destino.value, batidas = camadas.filter((c) => c.tipo === 'bateria');
    destino.replaceChildren(new Option('só ouvir', ''), ...batidas.map((c) => new Option(c.nome, c.id)));
    destino.value = batidas.some((c) => String(c.id) === antes) ? antes : batidas.length ? batidas[batidas.length - 1].id : '';
  };

  $('destinoPeca').append(...Object.entries(NOMES_PECA).map(([peca, nome]) => new Option(nome, peca)));
  window.atualizarDestinos();
  window.Pasta.montar({ usar: usarSom, avisar });
})();
