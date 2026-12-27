// Visor da onda do Sampler: desenha o som, o começo, o fim e os cortes, e deixa ajustar tudo com o mouse.
'use strict';
(() => {
  const E = window.Sampler, Q = window.SamplerSom, C = window.SamplerCortes, cores = window.Tema.cores;
  const tela = document.getElementById('onda'), BLOCO = 256, PEGADA = 8; // PEGADA: distância em pixels para agarrar uma marca

  /** Ajusta a tela à densidade do monitor e limpa. @param {HTMLCanvasElement} alvo @returns {[CanvasRenderingContext2D, number, number]} */
  E.prepararTela = (alvo) => {
    const d = devicePixelRatio || 1, w = alvo.clientWidth, h = alvo.clientHeight, largura = Math.round(w * d), altura = Math.round(h * d);
    if (alvo.width !== largura || alvo.height !== altura) { alvo.width = largura; alvo.height = altura; }
    const g = alvo.getContext('2d');
    g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h);
    return [g, w, h];
  };

  /** O que o visor mostra: o pad escolhido ou o som em corte. @returns {{ som: object, vista: [number, number] }|null} */
  E.cena = () => {
    if (E.aba === 'cortar') return E.corte && { som: E.corte, vista: E.vistaCorte || [0, E.corte.buffer.duration] };
    const pad = E.aba === 'pad' && E.pads[E.escolhido];
    if (!pad) return null;
    const sobra = (pad.fim - pad.ini) * 0.05;
    return { som: pad, vista: E.vistaPad || [Math.max(0, pad.ini - sobra), Math.min(pad.buffer.duration, pad.fim + sobra)] };
  };
  const mudarVista = (vista) => { if (E.aba === 'pad') E.vistaPad = vista; else E.vistaCorte = vista; };
  /** @returns {[number, number][]} começo e fim de cada pedaço do corte */
  E.pedacos = () => (E.corte ? E.corte.marcas.map((m, i) => [m, E.corte.marcas[i + 1] ?? E.corte.fim]) : []);

  // ---------- Desenho da onda ----------
  const resumos = new WeakMap();
  function resumir(buffer) { // menor e maior valor de cada bloco, para desenhar sons longos sem reler tudo
    if (resumos.has(buffer)) return resumos.get(buffer);
    const x = buffer.getChannelData(0), faixas = new Float32Array(Math.ceil(x.length / BLOCO) * 2);
    let pico = 1e-6;
    x.forEach((v, i) => {
      const f = Math.floor(i / BLOCO) * 2;
      if (v < faixas[f]) faixas[f] = v; if (v > faixas[f + 1]) faixas[f + 1] = v;
      pico = Math.max(pico, Math.abs(v));
    });
    resumos.set(buffer, { faixas, pico });
    return resumos.get(buffer);
  }
  function extremos(x, faixas, de, ate) {
    let menor = 0, maior = 0;
    if (ate - de > BLOCO * 2) {
      for (let f = Math.floor(de / BLOCO) * 2; f < Math.min(faixas.length, ate / BLOCO * 2); f += 2) { menor = Math.min(menor, faixas[f]); maior = Math.max(maior, faixas[f + 1]); }
      return [menor, maior];
    }
    menor = maior = x[de] || 0;
    for (let i = de; i <= ate && i < x.length; i++) { menor = Math.min(menor, x[i]); maior = Math.max(maior, x[i]); }
    return [menor, maior];
  }
  const fundo = document.createElement('canvas');
  let fundoAtual = { chave: '', buffer: null };
  function desenharFundo({ som, vista }, w, h) { // só refaz a onda quando algo muda; marcas e cursor vão por cima
    const d = devicePixelRatio || 1, chave = [w, h, d, ...vista, cores.voz].join();
    if (chave === fundoAtual.chave && som.buffer === fundoAtual.buffer) return;
    fundoAtual = { chave, buffer: som.buffer };
    fundo.width = Math.round(w * d); fundo.height = Math.round(h * d);
    const g = fundo.getContext('2d'), { faixas, pico } = resumir(som.buffer), x = som.buffer.getChannelData(0), taxa = som.buffer.sampleRate;
    const porPixel = (vista[1] - vista[0]) * taxa / w, altura = (h / 2 - 16) / pico;
    g.scale(d, d); g.fillStyle = cores.voz;
    for (let i = 0; i < w; i++) {
      const [menor, maior] = extremos(x, faixas, Math.floor(vista[0] * taxa + i * porPixel), Math.floor(vista[0] * taxa + (i + 1) * porPixel));
      g.fillRect(i, h / 2 - maior * altura, 1, Math.max(1, (maior - menor) * altura));
    }
  }
  function desenharMarca(g, x, h, cor, texto, lado) { // lado: 'dir' e 'esq' ficam em cima; 'baixo' é o número do corte
    g.fillStyle = cor; g.fillRect(x - 1, 0, 2, h);
    if (!texto) return;
    const largura = g.measureText(texto).width + 8, inicio = lado === 'esq' ? x - largura : x, topo = lado === 'baixo' ? h - 15 : 0;
    g.fillRect(inicio, topo, largura, 15); g.fillStyle = cores.visor; g.fillText(texto, inicio + 4, topo + 11);
  }
  function desenharPedacos(g, px, w, h) {
    const lista = E.pedacos(), visiveis = lista.filter(([a, b]) => px(b) > 0 && px(a) < w).length;
    lista.forEach(([a, b], i) => {
      if (px(b) < 0 || px(a) > w) return;
      if (i % 2) { g.globalAlpha = 0.07; g.fillStyle = cores.texto; g.fillRect(px(a), 0, px(b) - px(a), h); g.globalAlpha = 1; }
      desenharMarca(g, px(a), h, cores.certa, w / visiveis > 22 ? String(i + 1) : '', 'baixo');
    });
  }
  let pedacoOuvido = null;
  function desenharCursor(g, px, h) {
    const naAbaPad = E.aba === 'pad', pad = naAbaPad ? E.pads[E.escolhido] : pedacoOuvido, agora = E.ctx?.currentTime;
    const voz = pad && E.ctx && E.tocador.ativas(agora).find((v) => v.id === (naAbaPad ? E.escolhido : 'pedaco'));
    if (!voz) return;
    const tamanho = pad.fim - pad.ini, andou = (agora - voz.ini) * Q.ritmoDoPad(pad) % (pad.modo === 'volta' ? tamanho : Infinity);
    g.fillStyle = cores.texto; g.fillRect(px(pad.inverter ? pad.fim - andou : pad.ini + andou), 0, 1.5, h);
  }
  E.desenharOnda = () => {
    const [g, w, h] = E.prepararTela(tela), cena = E.cena();
    if (!cena || !w) return;
    const { som, vista } = cena, px = (hora) => (hora - vista[0]) / (vista[1] - vista[0]) * w;
    desenharFundo(cena, w, h);
    g.drawImage(fundo, 0, 0, w, h);
    g.font = '600 11px ' + getComputedStyle(document.body).fontFamily;
    g.globalAlpha = 0.72; g.fillStyle = cores.visor; g.fillRect(0, 0, px(som.ini), h); g.fillRect(px(som.fim), 0, w, h); g.globalAlpha = 1;
    if (E.aba === 'cortar') desenharPedacos(g, px, w, h);
    desenharMarca(g, px(som.ini), h, cores.perto, 'início', 'dir'); desenharMarca(g, px(som.fim), h, cores.perto, 'fim', 'esq');
    desenharCursor(g, px, h);
  };

  // ---------- Mouse ----------
  function apontar(e) { // onde o mouse está e qual marca está embaixo dele
    const { som, vista } = E.cena(), r = tela.getBoundingClientRect(), porPixel = (vista[1] - vista[0]) / r.width, x = e.clientX - r.left;
    const hora = Math.max(0, Math.min(som.buffer.duration, vista[0] + x * porPixel));
    const maisPerto = (lista) => lista.filter((m) => Math.abs(m.hora - hora) / porPixel < PEGADA).sort((a, b) => Math.abs(a.hora - hora) - Math.abs(b.hora - hora))[0];
    const pontas = [{ nome: 'ini', hora: som.ini }, { nome: 'fim', hora: som.fim }], cortes = E.aba === 'cortar' ? som.marcas.map((m, k) => ({ nome: 'corte', hora: m, k })) : [];
    // Em cima ficam os rótulos de início e fim; no resto da altura o corte tem preferência.
    const naFaixaDeCima = e.clientY - r.top < 20, marca = naFaixaDeCima ? maisPerto(pontas) || maisPerto(cortes) : maisPerto(cortes) || maisPerto(pontas);
    return { som, vista, hora, x, porPixel, marca };
  }
  function moverCorte(corte, k, hora) {
    const antes = k ? corte.marcas[k - 1] + 0.005 : corte.ini, depois = (corte.marcas[k + 1] ?? corte.fim) - 0.005;
    corte.marcas[k] = Math.max(antes, Math.min(depois, hora)); corte.mexido = true;
  }
  function moverMarca({ som, marca }, hora) {
    const noZero = C.recuarAoZero(som.buffer.getChannelData(0), som.buffer.sampleRate, hora);
    if (marca.nome === 'corte') { moverCorte(som, marca.k, noZero); return; }
    if (marca.nome === 'ini') som.ini = Math.max(0, Math.min(som.fim - 0.01, noZero)); else som.fim = Math.max(som.ini + 0.01, hora);
    if (E.aba !== 'cortar') return;
    if (som.tipo === 'iguais' && !som.mexido) som.marcas = C.dividirIgual(som.ini, som.fim, som.marcas.length);
    else som.marcas = som.marcas.filter((m) => m >= som.ini && m < som.fim - 0.005);
  }
  function ouvirPedaco(hora) {
    const [ini, fim] = E.pedacos().find(([a, b]) => hora >= a && hora < b) || [E.corte.ini, E.corte.fim];
    E.ligarSom();
    pedacoOuvido = Q.novoPad('', E.corte.buffer, { ini, fim });
    E.tocador.tocar('pedaco', pedacoOuvido, E.ctx.currentTime);
  }

  let arraste = null;
  tela.onpointerdown = (e) => {
    if (e.button || !E.cena()) return;
    arraste = { ...apontar(e), andou: false };
    try { tela.setPointerCapture(e.pointerId); } catch { /* clique criado por teste não tem ponteiro */ }
  };
  tela.onpointermove = (e) => {
    if (!E.cena()) return;
    if (!arraste) { tela.style.cursor = apontar(e).marca ? 'ew-resize' : 'default'; return; }
    const x = e.clientX - tela.getBoundingClientRect().left;
    if (!arraste.andou && Math.abs(x - arraste.x) < 3) return;
    if (!arraste.andou && arraste.marca) E.guardar();
    arraste.andou = true;
    const [de, ate] = arraste.vista, dura = arraste.som.buffer.duration;
    if (arraste.marca) { mudarVista(arraste.vista); moverMarca(arraste, Math.max(0, Math.min(dura, de + x * arraste.porPixel))); return; } // a vista fica parada enquanto arrasta
    const passeio = Math.max(-de, Math.min(dura - ate, (arraste.x - x) * arraste.porPixel));
    mudarVista([de + passeio, ate + passeio]);
  };
  tela.onpointerup = () => {
    const solto = arraste;
    arraste = null;
    if (!solto) return;
    if (!solto.andou && E.aba === 'pad') E.baterInteiro(E.escolhido);
    if (!solto.andou && E.aba === 'cortar') ouvirPedaco(solto.hora);
    E.mostrarSom();
  };
  tela.onpointercancel = () => { arraste = null; };
  tela.ondblclick = (e) => {
    if (E.aba !== 'cortar' || !E.corte) return;
    const { som, hora, marca } = apontar(e);
    if (marca || hora <= som.ini || hora >= som.fim) return;
    E.guardar();
    const novo = C.recuarAoZero(som.buffer.getChannelData(0), som.buffer.sampleRate, hora);
    som.marcas = [...(som.marcas.length ? som.marcas : [som.ini]), novo].sort((a, b) => a - b); som.mexido = true;
    E.mostrarSom();
  };
  tela.oncontextmenu = (e) => {
    e.preventDefault();
    const alvo = E.aba === 'cortar' && E.corte && apontar(e);
    if (!alvo || alvo.marca?.nome !== 'corte') return;
    E.guardar(); alvo.som.marcas.splice(alvo.marca.k, 1); alvo.som.mexido = true;
    E.mostrarSom();
  };
  tela.addEventListener('wheel', (e) => {
    if (!E.cena()) return;
    e.preventDefault();
    const { som, vista: [de, ate], hora } = apontar(e), dura = som.buffer.duration;
    const larga = Math.max(Math.min(dura, 0.01), Math.min(dura, (ate - de) * (e.deltaY > 0 ? 1.25 : 0.8))), novo = Math.max(0, Math.min(dura - larga, hora - (hora - de) / (ate - de) * larga));
    mudarVista([novo, novo + larga]);
  }, { passive: false });
})();
