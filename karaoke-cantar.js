// Karaokê: cantar, treinar um trecho, ouvir o replay, ver sem cantar e medir o atraso.
'use strict';

// ---------- Cantar ----------
// Deixa pronto o que vai tocar: o trecho escolhido, no tom e na velocidade escolhidos. Os tempos continuam os da música.
async function prepararCorrida() {
  const tom = Number($('tom').value), vel = Number($('vel').value), treino = $('treino').checked;
  const minha = tentativa, desloca = audio && !escolhida.livre ? Number($('ajuste').value) / 1000 : 0;
  let ini = 0, fim = audio ? audio.duration : escolhida.fim;
  if (treino) {
    const a = Number($('de').value), b = Math.max(a, Number($('ate').value)), ps = pedacos();
    ini = Math.max(0, ps[a].inicio + desloca - 1); // 1 segundo antes, para entrar na hora
    fim = Math.max(ini + 0.5, Math.min(fim, ps[b].fim + desloca + 0.4));
  }
  const chave = [tom, vel, ini, fim].join();
  if (corridaPronta && corridaPronta.de === escolhida && corridaPronta.chave === chave) return corridaPronta;
  const c = { de: escolhida, chave, tom, vel, treino, ini, fim, volta: (fim - ini) / vel + 1, ritmo: 2 ** (tom / 12), som: audio, voz: vozGuia };
  if (audio && (treino || tom || vel !== 1)) {
    const conta = (de, parte) => (p) => minha === tentativa && avisar('Preparando o som: ' + Math.round(100 * (de + p * parte)) + '%');
    conta(0, 0)(0);
    await new Promise((r) => setTimeout(r, 30));
    c.som = await S.prepararTrecho(audio, ini, fim, tom, vel, conta(0, vozGuia ? 0.55 : 1));
    c.voz = vozGuia && await S.prepararTrecho(vozGuia, ini, fim, tom, vel, conta(0.55, 0.45));
  }
  return (corridaPronta = c);
}

// Agenda uma volta: o som da música ou, sem ela, as notas da melodia.
function tocarVolta(s, c, zero, comGuia) {
  const fontes = [];
  const por = (buffer, destino) => {
    const f = s.ctx.createBufferSource();
    f.buffer = buffer; f.playbackRate.value = c.ritmo;
    f.connect(destino); f.start(zero); fontes.push(f);
  };
  if (c.som) {
    por(c.som, s.saida);
    if (c.voz && comGuia) {
      if (!s.guia) { s.guia = s.ctx.createGain(); s.guia.gain.value = $('guia').checked ? 1 : 0; s.guia.connect(s.saida); }
      por(c.voz, s.guia);
    }
    return;
  }
  const quando = (t) => zero + (t - c.ini) / c.vel;
  for (let i = 0; i < melodia.temposDeEntrada; i++) {
    const t = i * melodia.segPorTempo;
    if (t >= c.ini) tocar(s, 84, quando(t), quando(t) + 0.06, 'sine');
  }
  for (const n of melodia.notas) if (!n.semTom && n.inicio >= c.ini && n.inicio < c.fim) tocar(s, n.midi, quando(n.inicio), quando(n.fim) - 0.04);
}

async function cantar(livre, afinador = false) {
  if (escolhida.livre) escolhida.fim = Number($('rodada').value) ? Math.min(audio.duration, Number($('rodada').value)) : audio.duration;
  const minha = ++tentativa;
  travar(true);
  let c = null;
  if (!livre) {
    try { c = await prepararCorrida(); } catch (e) { travar(false); avisar('Não deu para preparar o som: ' + e.message, true); return; }
    if (minha !== tentativa) return;
  }
  usar(livre ? M.melodiaLivre() : S.transpor(escolhida, c.tom));
  if (c && c.treino && !melodia.livre) { // no treino só valem as notas do trecho
    const frases = melodia.frases.slice(Number($('de').value), Math.max(Number($('de').value), Number($('ate').value)) + 1);
    usar({ ...melodia, frases, notas: frases.flatMap((f) => f.notas) });
  }
  const s = await abrirMicrofone();
  if (!s) return;
  zerarVoz();
  const zero = s.ctx.currentTime + 0.3;
  if (c) { tocarVolta(s, c, zero, true); if (c.treino) tocarVolta(s, c, zero + c.volta, true); }
  s.canto = !livre && !c.treino;
  s.afinador = afinador;
  if (c && c.treino) s.treino = { volta: 0, agendadas: 2, acertos: [] };
  if (s.canto && $('guardar').checked) Object.assign(s, { gravador: S.criarGravador(s.ctx, s.fonteMic), zero, corrida: c });
  avisar(afinador ? 'Toque ou cante uma nota longa. Quando a cor bate com "no tom", está a até 5 cents da afinação.'
    : livre ? 'Cante o que quiser. O app mostra a nota da sua voz.'
    : c.treino ? 'O trecho repete até você clicar em Parar.'
      : melodia.livre ? melodia.escala ? 'As notas com borda colorida combinam com a música. Use fone, senão o microfone ouve a música.' : 'A música toca e aparece só a nota da sua voz.'
        : soLetra(melodia) ? 'Cante junto com a letra. Use fone, senão o microfone ouve a música.'
        : 'Cante junto com a melodia. Pode ser uma oitava acima ou abaixo.');
  comecar(s, () => {
    const passou = s.ctx.currentTime - zero, meiaJanela = s.amostras.length / s.ctx.sampleRate / 2;
    s.analisador.getFloatTimeDomainData(s.amostras);
    let tela = passou - atrasoSaida(s), voz = passou - atrasoTotal(s) - meiaJanela;
    if (livre) return quadro(tela, voz, s.amostras, s.ctx.sampleRate);
    if (s.treino) {
      const v = Math.max(0, Math.floor(voz / c.volta));
      if (v > s.treino.volta) { s.treino.volta = v; s.treino.acertos.push(M.acertoDe(placar)); zerarVoz(); }
      if (passou > (s.treino.agendadas - 1) * c.volta) tocarVolta(s, c, zero + s.treino.agendadas++ * c.volta, true);
      tela -= Math.max(0, Math.floor(tela / c.volta)) * c.volta;
      voz -= v * c.volta;
    }
    const ajuste = audio && !melodia.livre ? Number($('ajuste').value) / 1000 : 0;
    quadro(c.ini + tela * c.vel - ajuste, c.ini + voz * c.vel - ajuste, s.amostras, s.ctx.sampleRate);
  });
}

// ---------- Tom, treino e replay ----------
const relogio = (t) => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
// Pedaços que dá para treinar: as frases ou, sem notas, blocos de 8 segundos.
function pedacos() {
  if (!escolhida.livre) return escolhida.frases.map((f) => ({ inicio: f.inicio, fim: f.fim, texto: f.notas.map((n) => n.silaba).join('').trim() }));
  return Array.from({ length: Math.ceil(audio.duration / 8) }, (_, i) => ({ inicio: i * 8, fim: Math.min(audio.duration, i * 8 + 8), texto: '' }));
}
function listarPedacos() {
  for (const id of ['de', 'ate']) $(id).replaceChildren(...pedacos().map((p, i) => {
    const o = document.createElement('option');
    o.value = i;
    o.textContent = relogio(id === 'de' ? p.inicio : p.fim) + (p.texto ? ' ' + (p.texto.length > 26 ? p.texto.slice(0, 25) + '…' : p.texto) : '');
    return o;
  }));
}
function mostrarTreino() { for (const e of document.querySelectorAll('.soTreino')) e.hidden = !$('treino').checked; }
function treinar(i) {
  $('treino').checked = true; $('de').value = $('ate').value = i;
  mostrarTreino();
  cantar(false);
}

// As três frases com menos acerto, com um botão para treinar cada uma.
function mostrarFracos() {
  const piores = porFrase.map((p, i) => ({ i, p })).filter(({ p }) => p && p.valendo > 0.8).map(({ i, p }) => ({ i, a: M.acertoDe(p) })).filter((x) => x.a < 80).sort((x, y) => x.a - y.a).slice(0, 3);
  const titulo = document.createElement('p');
  titulo.textContent = 'Onde mais saiu do tom';
  $('fracos').replaceChildren(titulo, ...piores.map(({ i, a }) => {
    const b = document.createElement('button');
    b.textContent = 'Treinar ' + relogio(escolhida.frases[i].inicio) + ', ' + a + '%';
    b.onclick = () => { if (!sessao && !$('cantar').disabled) treinar(i); };
    return b;
  }));
  $('fracos').hidden = !piores.length;
}

function guardarVoz(s) {
  const atraso = atrasoTotal(s), dura = Math.min((s.corrida.fim - s.corrida.ini) / s.corrida.vel + 0.5, s.gravador.ate() - s.zero - atraso);
  if (dura < 1) return;
  gravacao = { x: s.gravador.trecho(s.zero + atraso, dura), taxa: s.ctx.sampleRate, dura, corrida: s.corrida, melodia, pontos, ajuste: audio && !melodia.livre ? Number($('ajuste').value) / 1000 : 0 };
  $('replay').hidden = $('salvar').hidden = false;
}
async function ouvirReplay() {
  const r = gravacao, minha = ++tentativa, ctx = new AudioContext();
  travar(true);
  await ctx.resume();
  if (minha !== tentativa) { ctx.close(); return; }
  const s = { ctx, saida: ctx.createGain(), entrada: 0 }, voz = ctx.createGain(), f = ctx.createBufferSource();
  s.saida.gain.value = volumeMelodia() * 0.7;
  s.saida.connect(ctx.destination);
  usar(r.melodia);
  pontos = r.pontos;
  const zero = ctx.currentTime + 0.2, b = new AudioBuffer({ numberOfChannels: 1, length: r.x.length, sampleRate: r.taxa });
  b.copyToChannel(r.x, 0);
  f.buffer = b;
  voz.gain.value = Math.min(12, 0.7 / r.x.reduce((a, v) => Math.max(a, Math.abs(v)), 1e-4)) * Math.max(0.2, (Number($('volume').value) / 100) ** 2);
  f.connect(voz).connect(ctx.destination);
  tocarVolta(s, r.corrida, zero, false);
  f.start(zero);
  avisar('Replay: a sua voz com a música. As cores são as mesmas do canto.');
  comecar(s, () => {
    const passou = ctx.currentTime - zero - atrasoSaida(s), t = r.corrida.ini + passou * r.corrida.vel - r.ajuste;
    const p = r.pontos.findLast((q) => q.t <= t);
    const alvo = M.notaEm(melodia, t);
    desenhar(t, p && t - p.t < 0.08 ? { midi: p.altura, estado: p.estado, desvio: alvo ? p.altura - alvo.midi : 0, sobra: 0 } : null);
    if (passou > r.dura + 0.2) { encerrar(); desenhar(-1, null); avisar('Fim do replay.'); }
  });
}
// ---------- Demonstração: passa uma voz gerada pelo mesmo detector, sem som nem microfone ----------
function vozSimulada(tipo, t) {
  const amostras = new Float32Array(2048);
  const alvo = M.notaEm(melodia, t);
  if (!alvo || alvo.semTom || tipo === 'silencio' || t > alvo.fim - 0.06) return amostras;
  const hz = M.midiParaHz(alvo.midi + { certo: 0, oitava: -12, desafinado: 2 }[tipo] + 0.15 * Math.sin(t * 33));
  for (let i = 0; i < amostras.length; i++) {
    const f = 2 * Math.PI * hz * i / 48000;
    amostras[i] = 0.1 * (Math.sin(f) + 0.5 * Math.sin(2 * f) + 0.3 * Math.sin(3 * f));
  }
  return amostras;
}
function demonstrar() {
  const tipo = $('tipoDemo').value;
  usar(escolhida.livre ? M.melodiaTeste : escolhida);
  tentativa++;
  zerarVoz();
  avisar('Voz simulada pelo PC: ' + $('tipoDemo').selectedOptions[0].textContent + '. Sem som e sem microfone.');
  const pulo = audio ? Math.max(0, melodia.notas[0].inicio - 3) : 0; // pula a introdução
  const zero = performance.now() - pulo * 1000;
  comecar({}, () => {
    const t = (performance.now() - zero) / 1000;
    quadro(t, t, vozSimulada(tipo, t), 48000);
  });
}

// ---------- Medir atraso: cliques no fone, palmas no microfone ----------
async function medir() {
  if (Number($('volume').value) === 0) { avisar('Aumente o volume da melodia para ouvir os cliques.', true); return; }
  const s = await abrirMicrofone();
  if (!s) return;
  zerarVoz();
  desenhar(-1, null);
  s.semPausa = true; // parar no meio estragaria a medida
  const primeiro = s.ctx.currentTime + 1, cliques = [], palmas = [];
  for (let i = 0; i < 10; i++) {
    const t = primeiro + i * 0.8;
    tocar(s, 84, t, t + 0.05, 'sine');
    if (i >= 2) cliques.push(t); // os dois primeiros são para pegar o ritmo
  }
  let fundo = 0.005;
  avisar('Bata palma junto com os cliques.');
  comecar(s, () => {
    const agora = s.ctx.currentTime;
    s.analisador.getFloatTimeDomainData(s.amostras);
    const forca = M.volume(s.amostras);
    mostrarNivel(forca);
    const limite = Math.max(0.03, fundo * 6);
    const i = s.amostras.findIndex((x) => Math.abs(x) > limite);
    if (i < 0) fundo = fundo * 0.95 + forca * 0.05;
    else {
      const quando = agora - (s.amostras.length - i) / s.ctx.sampleRate;
      if (!palmas.length || quando - palmas[palmas.length - 1] > 0.3) palmas.push(quando);
    }
    if (agora < cliques[cliques.length - 1] + 0.7) return;
    encerrar();
    const atraso = M.calcularAtraso(cliques, palmas);
    if (atraso === null) return avisar('Não deu para medir: ouvi poucas palmas ou fora do ritmo. Tente de novo, mais perto do microfone.', true);
    guardarAtraso(Math.min(500, Math.round(atraso * 100) * 10));
    avisar('Atraso ajustado para ' + atrasoManual + ' ms. Já pode cantar.');
  });
}
