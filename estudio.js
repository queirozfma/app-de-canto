// Estúdio: grava a voz em camadas que tocam em volta e transforma cada uma em instrumento, bateria ou coro.
'use strict';
const M = window.Motor, S = window.Som;
const $ = (id) => document.getElementById(id);
const PROGRAMA = !!(window.chrome && window.chrome.webview);
const ANTES = 0.12; // segundos guardados antes do primeiro tempo, para quem entra adiantado
const COROS = {
  nenhum: ['sem coro', []], terca: ['+ uma voz', [2]], tercas: ['+ duas vozes', [2, 4]],
  grave: ['+ voz grave', ['oitava']], cheio: ['coro cheio', [2, 4, 'oitava']],
};
const cor = (n) => window.Tema.cores[n];

// ---------- Kits com os samples do Felipe (kits/, feitos por ferramentas/fazer_kits.py) ----------
const NOMES_PECA = { prato: 'prato', aberto: 'chimbal aberto', chimbal: 'chimbal', perc: 'percussão', palma: 'palma', caixa: 'caixa', grave808: '808', bumbo: 'bumbo' };
const kits = {}; // id -> { nome, pecas: { peca: [{ nome, nota, buffer }] } }
async function abrirKit(id) {
  if (!id || kits[id]) return kits[id] || null;
  if (!(window.KITS && window.KITS[id])) await new Promise((ok, falha) => {
    const s = document.createElement('script');
    s.src = 'kits/' + id + '.js'; s.onload = ok; s.onerror = () => falha(new Error('não achei o kit ' + id + '.'));
    document.head.append(s);
  });
  const k = window.KITS[id], pronto = { nome: k.nome, pecas: {} }, off = new OfflineAudioContext(1, 1, 48000);
  await Promise.all(Object.entries(k.pecas).map(async ([p, sons]) => {
    pronto.pecas[p] = await Promise.all(sons.map(async (s) => ({ nome: s.nome, nota: s.nota, buffer: await off.decodeAudioData(Uint8Array.from(atob(s.som), (c) => c.charCodeAt(0)).buffer) })));
  }));
  return (kits[id] = pronto);
}
const temPeca = (c, p) => (c.kit ? kits[c.kit].pecas[p] : S.PECAS.includes(p));
const linhasDe = (c) => Object.keys(NOMES_PECA).filter((p) => temPeca(c, p) || (c.proprios && c.proprios[p]));
// Som que veio da pasta conectada (pasta.js) vale mais que o do kit.
const somDaPeca = (c, p) => (c.proprios && c.proprios[p]) || (c.kit || '') && kits[c.kit].pecas[p] && kits[c.kit].pecas[p][(c.sons && c.sons[p]) || 0];
// Um 808 do kit também toca melodia: instrumento "kit:<id>", com o primeiro som que tem nota definida.
const eDeKit = (inst) => inst.startsWith('kit:');
const graveDoKit = (inst) => kits[inst.slice(4)].pecas.grave808.find((s) => s.nota);
const instrumento = (inst) => (eDeKit(inst) ? { nome: '808 ' + ((window.LISTA_KITS || []).find((k) => k.id === inst.slice(4)) || { nome: '' }).nome, meio: 34, gm: 38 } : S.INSTRUMENTOS[inst]);

let ctx = null, mestre = null;
let toque = null;     // o que está tocando em volta: { zero, camadas: Map(id -> { fonte, ganho }) }
let tarefa = null;    // gravação ou ao vivo em andamento
let vez = 0;          // muda a cada Parar, para cancelar o que estava esperando
let camadas = [];
let numero = 0;
let escalaAuto = null; // tom achado na primeira melodia

// ---------- Tempo e tom ----------
const bpm = () => Math.min(200, Math.max(50, Number($('bpm').value) || 90));
const tempo = () => 60 / bpm();
const duracao = () => Number($('compassos').value) * 4 * tempo();
const grade = () => (Number($('grade').value) ? tempo() / Number($('grade').value) : 0);
const NOTAS_ESCALA = { M: [0, 2, 4, 5, 7, 9, 11], m: [0, 2, 3, 5, 7, 8, 10] };
function escala() { // Set com as notas do tom, ou null
  const v = $('tom').value;
  if (v === 'auto' || v === 'livre') return escalaAuto && escalaAuto.notas;
  const [t, modo] = v.split(':');
  return new Set(NOTAS_ESCALA[modo].map((n) => (n + Number(t)) % 12));
}

function avisar(texto, erro) { $('aviso').textContent = texto; $('aviso').className = erro ? 'erro' : ''; }
function atualizar() {
  const ocupado = !!tarefa;
  for (const id of ['gravar', 'aovivo', 'tipo', 'inst', 'kit', 'montar']) $(id).disabled = ocupado;
  $('tocar').disabled = ocupado || !!toque || !camadas.length;
  $('parar').disabled = !ocupado && !toque;
  $('bpm').disabled = $('compassos').disabled = ocupado || camadas.length > 0; // as camadas prontas dependem deles
  $('bpm').title = $('compassos').title = camadas.length ? 'Para mudar, apague as camadas.' : '';
  $('midi').disabled = $('wav').disabled = ocupado;
  $('saida').hidden = !camadas.length;
  $('vazio').hidden = camadas.length > 0;
  $('rotuloInst').hidden = $('tipo').value === 'bateria';
  $('rotuloKit').hidden = $('montar').hidden = $('tipo').value !== 'bateria';
}

// ---------- Som ----------
async function ligarSom() {
  if (!ctx) {
    ctx = new AudioContext({ latencyHint: 'interactive' });
    mestre = ctx.createGain();
    const limite = ctx.createDynamicsCompressor(); // evita estourar com muitas camadas
    limite.threshold.value = -6; limite.ratio.value = 12;
    mestre.connect(limite).connect(ctx.destination);
  }
  mudarVolume();
  await ctx.resume();
}
function mudarVolume() { if (mestre) mestre.gain.value = (Number($('volume').value) / 100) ** 2 * 1.6; }
function clique(t, forte) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.value = forte ? 1600 : 1100;
  g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
  o.connect(g).connect(mestre); o.start(t); o.stop(t + 0.06);
  return o;
}

async function abrirMicrofone() {
  if (!navigator.mediaDevices) throw new Error('este navegador não libera o microfone. Abra no Chrome, no Edge ou no programa.');
  if (!PROGRAMA) avisar('Permita o microfone na janela do navegador.');
  // Os filtros de chamada (eco, ruído, ganho) distorcem a voz, por isso ficam desligados.
  const fluxo = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  const fonte = ctx.createMediaStreamSource(fluxo), analisador = ctx.createAnalyser();
  analisador.fftSize = ctx.sampleRate > 50000 ? 4096 : 2048;
  fonte.connect(analisador);
  return { fluxo, fonte, analisador, amostras: new Float32Array(analisador.fftSize), entrada: fluxo.getAudioTracks()[0].getSettings().latency || 0.01 };
}
function fecharMicrofone(mic) { mic.fluxo.getTracks().forEach((f) => { f.onended = null; f.stop(); }); mic.fonte.disconnect(); $('nivel').firstElementChild.style.width = '0'; }
function explicarErro(e) {
  if (e.name === 'NotAllowedError') return PROGRAMA ? 'O Windows não liberou o microfone. Em Configurações, Privacidade, Microfone, permita o acesso dos aplicativos da área de trabalho.' : 'O navegador não liberou o microfone. Clique no ícone ao lado do endereço, permita e tente de novo.';
  if (e.name === 'NotFoundError') return 'Não achei nenhum microfone ligado ao PC.';
  if (e.name === 'NotReadableError') return 'O microfone está ocupado ou desligado no Windows. Feche outros programas que o usam e tente de novo.';
  return 'Não deu certo: ' + e.message;
}
// O mesmo atraso medido no karaokê vale aqui.
function atraso(mic) {
  let v = null;
  try { v = localStorage.getItem('canto-atraso'); } catch { /* usa o estimado */ }
  return v === null ? (ctx.outputLatency || ctx.baseLatency || 0) + mic.entrada : Number(v) / 1000;
}

// ---------- Tocar em volta ----------
function comecarToque(zero) { toque = { zero, camadas: new Map() }; for (const c of camadas) ligarCamada(c); girar(); }
function ligarCamada(c) {
  if (!toque || !c.buffer) return;
  const L = c.buffer.duration, t = Math.max(toque.zero, ctx.currentTime + 0.03), velha = toque.camadas.get(c.id);
  const fonte = ctx.createBufferSource(), ganho = ctx.createGain();
  fonte.buffer = c.buffer; fonte.loop = true; ganho.gain.value = c.mudo ? 0 : c.volume;
  fonte.connect(ganho).connect(mestre);
  fonte.start(t, (t - toque.zero) % L);
  if (velha) velha.fonte.stop(t);
  toque.camadas.set(c.id, { fonte, ganho });
}
function desligarCamada(c) { const x = toque && toque.camadas.get(c.id); if (x) { x.fonte.stop(); toque.camadas.delete(c.id); } }
function parar() {
  vez++;
  if (toque) for (const { fonte } of toque.camadas.values()) fonte.stop();
  toque = null;
  if (tarefa) {
    if (tarefa.relogio) clearInterval(tarefa.relogio);
    if (tarefa.gravador) tarefa.gravador.parar();
    if (tarefa.voz) tarefa.voz.fim();
    if (tarefa.cliques) tarefa.cliques.forEach((o) => { try { o.stop(); } catch { /* já tocou */ } });
    if (tarefa.mic) fecharMicrofone(tarefa.mic);
  }
  tarefa = null;
  $('grande').textContent = '-'; $('contagem').textContent = ''; $('andamento').firstElementChild.style.width = '0';
  atualizar();
}

// Atualiza a tela: posição da volta, nota e nível do microfone.
let girando = false;
function girar() {
  if (girando) return;
  girando = true;
  const passo = () => {
    if (!toque && !tarefa) { girando = false; camadas.forEach((c) => desenhar(c)); return; }
    requestAnimationFrame(passo);
    if (tarefa && tarefa.mic) {
      tarefa.mic.analisador.getFloatTimeDomainData(tarefa.mic.amostras);
      $('nivel').firstElementChild.style.width = Math.min(100, M.volume(tarefa.mic.amostras) * 500) + '%';
      if (tarefa.inicio !== undefined) {
        const nota = M.detectarNota(tarefa.mic.amostras, ctx.sampleRate), falta = tarefa.inicio - ctx.currentTime;
        $('grande').textContent = falta > 0 ? Math.ceil(falta / tempo()) : tarefa.bateria ? 'batida' : nota === null ? '-' : M.nomeNota(nota);
        $('contagem').textContent = falta > 0 ? 'prepare' : 'gravando';
      }
    }
    if (toque) {
      const p = Math.max(0, ctx.currentTime - toque.zero) % duracao() / duracao();
      $('andamento').firstElementChild.style.width = p * 100 + '%';
      camadas.forEach((c) => desenhar(c, p));
    }
  };
  passo();
}

// ---------- Gravar ----------
async function gravar() {
  const minha = ++vez, bateria = $('tipo').value === 'bateria', L = duracao(), T = tempo();
  tarefa = { bateria };
  atualizar();
  try {
    await ligarSom();
    const mic = await abrirMicrofone();
    if (minha !== vez) { fecharMicrofone(mic); return; }
    const inst = $('inst').value, kit = $('kit').value;
    Object.assign(tarefa, { mic, gravador: S.criarGravador(ctx, mic.fonte), cliques: [] });
    mic.fluxo.getAudioTracks()[0].onended = () => { if (minha === vez) { parar(); avisar('O microfone foi desconectado.', true); } };
    let inicio;
    if (!toque) {
      inicio = ctx.currentTime + 0.2 + 4 * T;
      for (let i = 0; i < 4; i++) tarefa.cliques.push(clique(inicio - (4 - i) * T, i === 0));
      comecarToque(inicio);
    } else {
      inicio = toque.zero + Math.ceil((ctx.currentTime - toque.zero + T) / L) * L; // próxima volta
    }
    if ($('metro').checked) for (let i = 0; i < Math.round(L / T); i++) tarefa.cliques.push(clique(inicio + i * T, i % 4 === 0));
    tarefa.inicio = inicio;
    avisar(bateria ? 'Faça a batida com a boca: tum, pá, tss.' : 'Cante a melodia. Pode ser "la la la".');
    girar();
    const folga = atraso(mic), gravador = tarefa.gravador;
    while (gravador.ate() < inicio + L + folga + 0.05) {
      await new Promise((r) => setTimeout(r, 60));
      if (minha !== vez) return;
      if (ctx.currentTime > inicio + L + folga + 3) throw new Error('o som do microfone parou de chegar.');
    }
    const bruto = gravador.trecho(inicio + folga - ANTES, L + ANTES);
    gravador.parar();
    fecharMicrofone(mic);
    tarefa = { transformando: true };
    $('grande').textContent = '...'; $('contagem').textContent = '';
    avisar('Transformando a sua voz...');
    const c = await criarCamada(bruto, ctx.sampleRate, bateria ? 'bateria' : 'melodia', inst);
    if (c && c.tipo === 'bateria') { await abrirKit(kit); c.kit = kit; }
    if (c) await renderizar(c);
    if (minha !== vez) return;
    tarefa = null;
    if (!c) avisar(bateria ? 'Não ouvi nenhuma batida. Chegue mais perto do microfone e tente de novo.' : 'Não ouvi nenhuma nota. Cante mais perto do microfone e tente de novo.', true);
    else {
      camadas.push(c);
      mostrarCamadas();
      ligarCamada(c);
      const tomAchado = $('tom').value === 'auto' && escalaAuto && c.tipo === 'melodia' ? ' Tom: ' + escalaAuto.nome + '.' : '';
      avisar('Camada pronta.' + tomAchado + ' Grave outra por cima ou troque o som dela.');
    }
    $('grande').textContent = '-';
    atualizar();
  } catch (e) {
    if (minha === vez) { parar(); avisar(explicarErro(e), true); }
  }
}

async function criarCamada(bruto, taxa, tipo, inst) {
  const c = { tipo, bruto, taxa, inst, oitava: 0, coro: 'nenhum', volume: 0.8, mudo: false };
  if (tipo === 'bateria') {
    c.golpes = S.acharBatidas(bruto, taxa).map((g) => ({ ...g, inicio: g.inicio - ANTES }));
    if (!c.golpes.length) return null;
  } else {
    c.leitura = await S.lerAlturas(bruto, taxa);
    const { notas } = S.cortarNotas(c.leitura);
    c.notas = notas.map((n) => ({ ...n, inicio: n.inicio - ANTES, fim: n.fim - ANTES })).filter((n) => n.fim > 0.04);
    if (!c.notas.length) return null;
    if (!escalaAuto) escalaAuto = S.escalaDasNotas(c.notas);
  }
  c.id = ++numero;
  c.nome = (tipo === 'bateria' ? 'Batida ' : 'Melodia ') + c.id;
  return c;
}

// Batida sem microfone: abre a grade com um começo simples, para clicar.
async function montarBatida() {
  const minha = ++vez, kit = $('kit').value;
  tarefa = { transformando: true };
  atualizar();
  try {
    await ligarSom();
    await abrirKit(kit);
    const T = tempo(), golpes = [], c = { tipo: 'bateria', kit, golpes, sons: {}, volume: 0.8, mudo: false, coro: 'nenhum' };
    for (let b = 0; b < Math.round(duracao() / T); b++) {
      golpes.push({ inicio: b * T, peca: b % 2 ? 'caixa' : 'bumbo', forca: 0.9 });
      for (const m of [0, 0.5]) golpes.push({ inicio: (b + m) * T, peca: 'chimbal', forca: m ? 0.5 : 0.75 });
    }
    c.id = ++numero; c.nome = 'Batida ' + c.id;
    await renderizar(c);
    if (minha !== vez) return;
    tarefa = null;
    camadas.push(c);
    mostrarCamadas();
    if (toque) ligarCamada(c); else comecarToque(ctx.currentTime + 0.1);
    avisar('Clique na grade para pôr ou tirar batidas. Clique no nome da peça para ouvir.');
    atualizar();
  } catch (e) { if (minha === vez) { parar(); avisar('Não deu para abrir o kit: ' + e.message, true); } }
}

// Notas como vão soar: no tom, no ritmo, na região do instrumento e com o coro.
function notasFinais(c) {
  const e = escala(), corrigir = $('tom').value !== 'livre' && e;
  const base = S.encaixar(c.notas.map((n) => ({ ...n, midi: corrigir ? S.noTom(n.midi, e) : n.midi })), grade(), duracao());
  const meio = c.inst === 'voz' ? 0 : instrumento(c.inst).meio;
  const sobe = 12 * c.oitava + (meio ? 12 * Math.round((meio - M.mediana(base.map((n) => n.midi))) / 12) : 0);
  const juntas = base.map((n) => ({ ...n, midi: n.midi + sobe }));
  for (const p of COROS[c.coro][1]) juntas.push(...base.map((n) => ({ ...n, forca: n.forca * 0.7, midi: n.midi + sobe + subida(n.midi, p, e) })));
  return juntas.filter((n) => n.midi >= 12 && n.midi <= 115);
}
const subida = (midi, p, e) => (p === 'oitava' ? -12 : S.grau(midi, p, e) - S.noTom(midi, e));

// Monta o som da camada com o tamanho exato da volta. O que sobra no fim entra no começo da volta seguinte.
async function renderizar(c) {
  if (c.kit) await abrirKit(c.kit);
  if (c.inst && eDeKit(c.inst)) await abrirKit(c.inst.slice(4));
  const taxa = ctx.sampleRate, n = Math.round(duracao() * taxa), off = new OfflineAudioContext(2, n * 2, taxa);
  if (c.tipo === 'bateria') for (const g of S.encaixarGolpes(c.golpes, grade(), duracao())) { const s = somDaPeca(c, g.peca); if (s || (!c.kit && S.PECAS.includes(g.peca))) S.tocarPeca(off, off.destination, g.peca, g.inicio, g.forca, s && s.buffer); }
  else if (c.inst === 'voz') vozNoCoro(c, off, n);
  else for (const x of notasFinais(c)) S.tocarNota(off, off.destination, c.inst, x.midi, x.inicio, Math.max(0.05, x.fim - x.inicio), 0.35 + 0.65 * x.forca, eDeKit(c.inst) ? graveDoKit(c.inst) : null);
  const pronto = await off.startRendering(), b = new AudioBuffer({ numberOfChannels: 2, length: n, sampleRate: taxa });
  for (let k = 0; k < 2; k++) {
    const x = pronto.getChannelData(k), y = b.getChannelData(k);
    for (let i = 0; i < n; i++) y[i] = x[i] + x[i + n];
  }
  c.buffer = b;
}
function vozNoCoro(c, off, n) {
  const e = escala(), taxa = c.taxa, pico = c.bruto.reduce((a, v) => Math.max(a, Math.abs(v)), 1e-6);
  const por = (x, ganho, lado) => {
    const b = new AudioBuffer({ numberOfChannels: 1, length: n, sampleRate: taxa }), y = b.getChannelData(0), ini = Math.round(ANTES * taxa), rampa = Math.round(taxa * 0.008);
    for (let i = 0; i < n; i++) y[i] = (x[ini + i] || 0) * Math.min(1, i / rampa, (n - i) / rampa);
    const f = off.createBufferSource(), g = off.createGain(), p = off.createStereoPanner();
    f.buffer = b; g.gain.value = ganho * Math.min(20, 0.7 / pico); p.pan.value = lado;
    f.connect(g).connect(p).connect(off.destination); f.start();
  };
  const partes = COROS[c.coro][1];
  const deslocar = (p) => S.mudarVoz(c.bruto, taxa, c.leitura.midi, (t) => {
    // Cada nota sobe ou desce um tanto só; entre notas vale a mais próxima.
    let perto = c.notas[0], longe = Infinity;
    for (const x of c.notas) { const d = Math.max(x.inicio + ANTES - t, t - x.fim - ANTES, 0); if (d < longe) { longe = d; perto = x; } }
    return p === 0 ? 0 : 12 * c.oitava + subida(perto.midi, p, e);
  });
  por(c.oitava ? S.mudarVoz(c.bruto, taxa, c.leitura.midi, () => 12 * c.oitava) : c.bruto, partes.length ? 0.75 : 1, 0);
  partes.forEach((p, i) => por(deslocar(p), 0.45, [-0.5, 0.5, 0][i]));
}
async function refazer(lista) {
  for (const c of lista) { await renderizar(c); if (camadas.includes(c)) { ligarCamada(c); desenhar(c); } }
}

// ---------- Ao vivo ----------
async function aoVivo() {
  const minha = ++vez;
  tarefa = {};
  atualizar();
  try {
    await ligarSom();
    const mic = await abrirMicrofone();
    if (minha !== vez) { fecharMicrofone(mic); return; }
    const inst = $('inst').value === 'voz' ? 'sintetizador' : eDeKit($('inst').value) ? '808' : $('inst').value, r = S.INSTRUMENTOS[inst];
    const voz = S.criarAoVivo(ctx, mestre, inst);
    let vazias = 0, ultima = null, atual = null, sobe = r.meio ? null : 0;
    mic.fluxo.getAudioTracks()[0].onended = () => { if (minha === vez) { parar(); avisar('O microfone foi desconectado.', true); } };
    tarefa = {
      mic, voz, relogio: setInterval(() => {
        mic.analisador.getFloatTimeDomainData(mic.amostras);
        // Só os últimos 31 ms: é o mínimo para ouvir uma nota grave, e responde mais rápido.
        const fim = mic.amostras.subarray(-Math.ceil(ctx.sampleRate * 0.031)), forca = M.volume(fim), lida = forca < 0.006 ? null : M.detectarNota(fim, ctx.sampleRate);
        if (lida === null) { if (++vazias >= 3) { voz.calar(); atual = ultima = null; $('grande').textContent = '-'; } return; }
        vazias = 0;
        const e = $('tom').value.includes(':') ? escala() : null, nota = e ? S.noTom(Math.round(lida), e) : Math.round(lida);
        // Só troca de nota com duas leituras iguais e longe da anterior, para não ficar tremendo.
        if (nota === ultima && (atual === null || Math.abs(lida - atual) > 0.6)) atual = nota;
        ultima = nota;
        if (atual === null) return;
        if (sobe === null) sobe = 12 * Math.round((r.meio - atual) / 12);
        voz.nota(atual + sobe, Math.min(1, 0.3 + forca * 7));
        $('grande').textContent = M.nomeNota(atual);
      }, 12),
    };
    avisar('Cante: a sua voz sai como ' + r.nome.toLowerCase() + '. Use fone, senão o microfone ouve o instrumento.');
    girar();
  } catch (e) { if (minha === vez) { parar(); avisar(explicarErro(e), true); } }
}

// ---------- Camadas na tela ----------
function criarLista(opcoes, valor, mudar, rotulo) {
  const s = document.createElement('select');
  s.setAttribute('aria-label', rotulo);
  for (const [v, nome] of opcoes) { const o = document.createElement('option'); o.value = v; o.textContent = nome; s.append(o); }
  s.value = valor;
  s.onchange = () => mudar(s.value);
  return s;
}
function botao(texto, acao) { const b = document.createElement('button'); b.textContent = texto; b.onclick = () => acao(b); return b; }
const opcoesDeSom = () => [...Object.entries(S.INSTRUMENTOS).map(([id, i]) => [id, i.nome]), ['voz', 'Minha voz'], ...(window.LISTA_KITS || []).filter((k) => k.grave).map((k) => ['kit:' + k.id, '808 ' + k.nome])];

function mostrarCamadas() {
  if (window.atualizarDestinos) window.atualizarDestinos();
  $('camadas').replaceChildren(...camadas.map((c) => {
    const caixa = document.createElement('div'), barra = document.createElement('div'), nome = document.createElement('b'), tela = document.createElement('canvas');
    caixa.className = 'camada ' + c.tipo; barra.className = 'barra'; nome.textContent = c.nome;
    barra.append(nome);
    if (c.tipo === 'melodia') barra.append(
      criarLista(opcoesDeSom(), c.inst, (v) => { c.inst = v; refazer([c]); }, 'Som da ' + c.nome),
      criarLista(Object.entries(COROS).map(([id, [n]]) => [id, n]), c.coro, (v) => { c.coro = v; refazer([c]); }, 'Coro da ' + c.nome),
      criarLista([[2, '2 oitavas acima'], [1, '1 oitava acima'], [0, 'mesma altura'], [-1, '1 oitava abaixo'], [-2, '2 oitavas abaixo']], c.oitava, (v) => { c.oitava = Number(v); refazer([c]); }, 'Altura da ' + c.nome));
    const sons = document.createElement('div');
    sons.className = 'sons';
    if (c.tipo === 'bateria') {
      barra.append(criarLista([['', 'sons do app'], ...(window.LISTA_KITS || []).map((k) => [k.id, k.nome])], c.kit || '', async (v) => {
        try { await abrirKit(v); c.kit = v; c.sons = {}; await refazer([c]); mostrarCamadas(); } catch (e) { avisar('Não deu para abrir o kit: ' + e.message, true); }
      }, 'Kit da ' + c.nome));
      for (const p of [...linhasDe(c)].reverse()) {
        const meu = c.proprios && c.proprios[p], doKit = c.kit && kits[c.kit].pecas[p], nome = NOMES_PECA[p] + ': ';
        if (!meu && !doKit) continue;
        const opcoes = [...(meu ? [['meu', nome + meu.nome]] : []), ...(doKit ? doKit.map((s, i) => [i, nome + s.nome]) : [['app', nome + (S.PECAS.includes(p) ? 'som do app' : 'tirar')]])];
        sons.append(criarLista(opcoes, meu ? 'meu' : (c.sons && c.sons[p]) || 0, async (v) => {
          if (v !== 'meu' && meu) { c.proprios = { ...c.proprios }; delete c.proprios[p]; }
          if (v !== 'meu' && v !== 'app') c.sons = { ...c.sons, [p]: Number(v) };
          await refazer([c]);
          if (meu) mostrarCamadas();
          if (temPeca(c, p) || somDaPeca(c, p)) ouvirPeca(c, p);
        }, NOMES_PECA[p]));
      }
    }
    const rot = document.createElement('label'), vol = document.createElement('input');
    vol.type = 'range'; vol.min = 0; vol.max = 100; vol.value = c.volume * 100;
    vol.oninput = () => { c.volume = vol.value / 100; ajustarGanho(c); };
    rot.append('Volume ', vol);
    barra.append(rot,
      botao(c.mudo ? 'Ligar' : 'Silenciar', (b) => { c.mudo = !c.mudo; b.textContent = c.mudo ? 'Ligar' : 'Silenciar'; ajustarGanho(c); }),
      botao('Apagar', () => { desligarCamada(c); camadas = camadas.filter((x) => x !== c); if (!camadas.some((x) => x.tipo === 'melodia')) escalaAuto = null; if (!camadas.length && !tarefa) parar(); mostrarCamadas(); atualizar(); }));
    tela.setAttribute('role', 'img');
    tela.setAttribute('aria-label', c.tipo === 'bateria' ? 'Batidas da camada. Clique para pôr ou tirar.' : 'Notas da camada');
    if (c.tipo === 'bateria') { tela.title = 'Clique para pôr ou tirar uma batida'; tela.onclick = (ev) => mudarGolpe(c, ev); }
    c.tela = tela;
    if (c.tipo === 'bateria') tela.style.height = linhasDe(c).length * 28 + 'px';
    caixa.append(barra, ...(sons.childElementCount ? [sons] : []), tela);
    return caixa;
  }));
  camadas.forEach((c) => desenhar(c));
}
function ajustarGanho(c) { const x = toque && toque.camadas.get(c.id); if (x) x.ganho.gain.setTargetAtTime(c.mudo ? 0 : c.volume, ctx.currentTime, 0.01); }

const MARGEM = 112;
async function ouvirPeca(c, p) { await ligarSom(); const s = somDaPeca(c, p); S.tocarPeca(ctx, mestre, p, ctx.currentTime + 0.02, 0.9, s && s.buffer); }
function mudarGolpe(c, ev) {
  const linhas = linhasDe(c);
  const r = c.tela.getBoundingClientRect(), g = tempo() / 4, linha = Math.min(linhas.length - 1, Math.max(0, Math.floor((ev.clientY - r.top) / (r.height / linhas.length))));
  const largo = Math.max(1, Math.round(grade() / g)); // no encaixe solto cada batida vale duas casas
  const casa = Math.floor(Math.floor((ev.clientX - r.left - MARGEM) / (r.width - MARGEM) * duracao() / g) / largo) * largo, peca = linhas[linha];
  if (ev.clientX - r.left < MARGEM) { ouvirPeca(c, peca); return; }
  // A partir daqui a camada é o desenho: o que estava na tela, com este golpe a mais ou a menos.
  const atuais = S.encaixarGolpes(c.golpes, grade(), duracao()), tinha = atuais.filter((x) => x.peca === peca && Math.floor(x.inicio / g + 1e-6) === casa);
  c.golpes = tinha.length ? atuais.filter((x) => !tinha.includes(x)) : [...atuais, { inicio: casa * g, peca, forca: 0.8 }];
  refazer([c]);
}

function desenhar(c, posicao) {
  const tela = c.tela;
  if (!tela || !tela.isConnected) return;
  const r = tela.getBoundingClientRect(), d = devicePixelRatio || 1, w = r.width, h = r.height, L = duracao();
  if (tela.width !== Math.round(w * d) || tela.height !== Math.round(h * d)) { tela.width = Math.round(w * d); tela.height = Math.round(h * d); }
  const g = tela.getContext('2d'), x = (t) => MARGEM + t / L * (w - MARGEM);
  g.setTransform(d, 0, 0, d, 0, 0);
  g.clearRect(0, 0, w, h);
  const tempos = Math.round(L / tempo());
  for (let i = 0; i < tempos; i++) { g.fillStyle = cor('linha'); g.globalAlpha = i % 4 ? 0.5 : 1; g.fillRect(x(i * tempo()), 0, i % 4 ? 1 : 2, h); }
  g.globalAlpha = 1;
  g.font = '12px Bahnschrift, "Segoe UI", sans-serif'; g.textBaseline = 'middle';
  if (c.tipo === 'bateria') {
    // Channel rack: uma casa por semicolcheia, com os tempos alternando de tom.
    const linhas = linhasDe(c), casas = tempos * 4, cw = (w - MARGEM) / casas, lh = h / linhas.length, feitas = new Map();
    for (const b of S.encaixarGolpes(c.golpes, grade(), L)) feitas.set(b.peca + Math.floor(b.inicio / (tempo() / 4) + 1e-6), b);
    linhas.forEach((p, k) => {
      g.globalAlpha = 1; g.fillStyle = cor('apagado'); g.fillText(NOMES_PECA[p], 8, lh * (k + 0.5));
      for (let s = 0; s < casas; s++) {
        const b = feitas.get(p + s);
        g.globalAlpha = b ? 0.5 + 0.5 * b.forca : 1;
        g.fillStyle = cor(b ? { bumbo: 'certa', grave808: 'certa', caixa: 'perto', palma: 'perto', perc: 'longe' }[p] || 'voz' : Math.floor(s / 4) % 2 ? 'linha' : 'painel');
        g.beginPath(); g.roundRect(MARGEM + s * cw + 1.5, lh * k + 3, Math.max(3, cw - 3), lh - 6, 2); g.fill();
      }
    });
  } else {
    const notas = notasFinais(c), alt = notas.map((n) => n.midi), min = Math.min(...alt) - 1, max = Math.max(...alt) + 1;
    const y = (m) => h - 8 - (m - min) / Math.max(4, max - min) * (h - 16);
    let livre = Infinity;
    for (const m of [...new Set(alt)].sort((a, b) => a - b)) if (livre - y(m) >= 12) { g.fillStyle = cor('apagado'); g.fillText(M.nomeNota(m), 8, y(m)); livre = y(m); }
    for (const n of notas) { g.fillStyle = cor('voz'); g.globalAlpha = 0.45 + 0.55 * n.forca; g.beginPath(); g.roundRect(x(n.inicio) + 1, y(n.midi) - 4, Math.max(4, x(n.fim) - x(n.inicio) - 2), 8, 4); g.fill(); }
  }
  g.globalAlpha = 1;
  if (posicao !== undefined) { g.fillStyle = cor('texto'); g.fillRect(x(posicao * L), 0, 2, h); }
}

// ---------- Levar para fora ----------
function baixarMidi() {
  let canal = 0;
  const GM = { bumbo: 36, caixa: 38, chimbal: 42, palma: 39, aberto: 46, prato: 49, perc: 56, grave808: 35 };
  const faixas = camadas.map((c) => {
    if (c.tipo === 'bateria') return { nome: c.nome, canal: 9, gm: 0, notas: S.encaixarGolpes(c.golpes, grade(), duracao()).map((b) => ({ inicio: b.inicio, fim: b.inicio + tempo() / 8, midi: GM[b.peca], forca: b.forca })) };
    if (canal === 9) canal++;
    return { nome: c.nome + (c.inst === 'voz' ? '' : ' ' + instrumento(c.inst).nome), canal: canal++ % 16, gm: c.inst === 'voz' ? 53 : instrumento(c.inst).gm, notas: notasFinais(c) };
  });
  S.baixar(S.fazerMidi(faixas, bpm()), nomeArquivo('mid'), 'audio/midi');
  avisar('MIDI baixado. No FL Studio, arraste o arquivo para a janela. São ' + bpm() + ' BPM.');
}
async function baixarWav() {
  const taxa = ctx.sampleRate, n = Math.round(duracao() * taxa), juntos = [new Float32Array(n), new Float32Array(n)];
  for (const c of camadas) if (!c.mudo) juntos.forEach((y, k) => { const x = c.buffer.getChannelData(k); for (let i = 0; i < n; i++) y[i] += x[i] * c.volume; });
  const pico = Math.max(1e-6, juntos.reduce((a, y) => y.reduce((b, v) => Math.max(b, Math.abs(v)), a), 0));
  if (pico > 0.98) juntos.forEach((y) => { for (let i = 0; i < n; i++) y[i] *= 0.98 / pico; });
  S.baixar(S.fazerWav(juntos, taxa), nomeArquivo('wav'), 'audio/wav');
  avisar('Áudio baixado: uma volta inteira, com as camadas ligadas.');
}
function nomeArquivo(ext) {
  const a = new Date(), d = (n) => String(n).padStart(2, '0');
  return `estudio-${a.getFullYear()}-${d(a.getMonth() + 1)}-${d(a.getDate())}-${d(a.getHours())}${d(a.getMinutes())}${d(a.getSeconds())}-${bpm()}bpm.${ext}`;
}

// ---------- Botões ----------
for (const [id, nome] of opcoesDeSom()) { const o = document.createElement('option'); o.value = id; o.textContent = nome; $('inst').append(o); }
for (const [modo, nome] of [['M', 'maior'], ['m', 'menor']]) for (let t = 0; t < 12; t++) { const o = document.createElement('option'); o.value = t + ':' + modo; o.textContent = M.NOMES[t] + ' ' + nome; $('tom').append(o); }
for (const k of window.LISTA_KITS || []) { const o = document.createElement('option'); o.value = k.id; o.textContent = k.nome; $('kit').append(o); }
$('montar').onclick = montarBatida;
window.Tema.aoMudar(() => camadas.forEach((c) => desenhar(c)));
$('gravar').onclick = gravar;
$('aovivo').onclick = aoVivo;
$('tocar').onclick = async () => { await ligarSom(); comecarToque(ctx.currentTime + 0.1); atualizar(); avisar('Tocando em volta.'); };
$('parar').onclick = () => { const mic = tarefa && tarefa.mic; parar(); avisar(mic ? 'Parado. O microfone está desligado.' : 'Parado.'); };
$('tipo').onchange = atualizar;
$('volume').oninput = mudarVolume;
$('tom').onchange = $('grade').onchange = () => { refazer(camadas); };
$('bpm').onchange = () => { $('bpm').value = bpm(); };
$('midi').onclick = baixarMidi;
$('wav').onclick = baixarWav;
addEventListener('resize', () => camadas.forEach((c) => desenhar(c)));
// As camadas vivem só na memória: avisa antes de sair.
window.temPendente = () => camadas.length > 0;
addEventListener('beforeunload', (e) => { if (window.temPendente()) e.preventDefault(); });
atualizar();
