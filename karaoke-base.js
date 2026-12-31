// Karaokê: o estado da tela, o microfone e o começo e fim de cada sessão.
'use strict';

const M = window.Motor, S = window.Som;
const $ = (id) => document.getElementById(id);
const PROGRAMA = !!(window.chrome && window.chrome.webview); // aberto pelo App de Canto.exe, não pelo navegador
let melodia = M.melodiaTeste; // o que está na tela agora
let escolhida = melodia;      // para onde volta depois do canto livre
let placar = M.criarPlacar();  // pontos de quem está cantando
let resultados = [];           // placar da música aberta
let vozGuia = null;           // voz original separada, para ajudar a cantar
let audio = null;             // música aberta do PC, já decodificada
let edicao = null;            // editor de notas aberto (editor.js): { frases, i, sel, historia, mudou, janela, grade }
let letrando = null;          // pondo letra (karaoke-letra.js): { texto, versos, tempos, mudou }
let musicaId = null;          // nome usado para guardar as correções de notas
const CORES = window.Tema.cores;
const COR_ESTADO = { get certo() { return CORES.voz; }, get perto() { return CORES.perto; }, get longe() { return CORES.longe; } };

// ---------- Estado ----------
let sessao = null;    // o que está rodando agora: canto, demonstração ou medição
let tentativa = 0;    // evita que um pedido de microfone antigo volte depois de Parar
let atrasoManual = window.Atraso.ler(); // em ms; null = estimado pelo navegador
let pontos = [];      // voz ao longo da música: { t, altura, estado }
let recentes = [];    // últimas leituras, para suavizar
let porFrase = [];    // acerto de cada frase, para mostrar onde saiu do tom
let gravacao = null;  // última voz guardada para o replay; vive só na memória
let corridaPronta = null; // som já preparado para o tom, a velocidade e o trecho escolhidos

// Cada caixa ou fone tem o seu atraso: ao trocar de saída no Windows, vale o que foi medido nela.
async function reverAtraso() {
  await window.Atraso.acharSaida();
  atrasoManual = window.Atraso.ler();
  mostrarAtraso();
}
function guardarAtraso(ms) {
  atrasoManual = ms || null;
  window.Atraso.guardar(ms);
  mostrarAtraso();
}
function mostrarAtraso() {
  $('atraso').value = atrasoManual ?? 0;
  $('atrasoTexto').textContent = window.Atraso.texto(atrasoManual);
}
function avisar(texto, erro) { $('aviso').textContent = texto; $('aviso').className = erro ? 'erro' : ''; }
function travar(rodando) {
  for (const id of ['cantar', 'livre', 'abrir', 'prontas', 'quem', 'rodada', 'voltar', 'medir', 'demo', 'tipoDemo', 'tom', 'vel', 'treino', 'de', 'ate', 'guardar', 'replay', 'salvar', 'tocador', 'tomPife', 'acharTom', 'afinador', 'editar', 'porLetra', 'novaAbrir']) $(id).disabled = rodando;
  window.Fone.travar(rodando);
  $('parar').disabled = !rodando;
  $('pausar').disabled = true; // comecar() libera, quando a sessão tem som para congelar
  $('pausar').textContent = $('ltPausar').textContent = 'Pausar';
}

// ---------- Microfone e som ----------
function explicarErro(e) {
  if (e.name === 'NotAllowedError' && PROGRAMA) return 'O Windows não liberou o microfone. Em Configurações, Privacidade, Microfone, permita o acesso dos aplicativos da área de trabalho.';
  if (e.name === 'NotAllowedError') return 'O navegador não liberou o microfone. Clique no cadeado ou no ícone ao lado do endereço, permita o microfone e tente de novo.';
  if (e.name === 'NotFoundError') return 'Não achei nenhum microfone ligado ao PC.';
  if (e.name === 'NotReadableError') return 'O microfone está ocupado ou desligado no Windows. Feche outros programas que o usam e tente de novo.';
  return 'Não consegui abrir o microfone: ' + e.message;
}

async function abrirMicrofone() {
  const minha = ++tentativa;
  travar(true);
  avisar(PROGRAMA ? 'Ligando o microfone...' : 'Permita o microfone na janela do navegador.');
  let fluxo = null, ctx = null;
  try {
    if (!navigator.mediaDevices) throw new Error('abra a página no Chrome ou no Edge.');
    // Os filtros de chamada (eco, ruído, ganho) distorcem o canto, por isso ficam desligados.
    fluxo = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    if (minha !== tentativa) { fluxo.getTracks().forEach((f) => f.stop()); return null; }
    ctx = new AudioContext({ latencyHint: 'interactive' });
    await ctx.resume();
    await reverAtraso();
    if (minha !== tentativa) { fluxo.getTracks().forEach((f) => f.stop()); ctx.close(); return null; }
    const analisador = ctx.createAnalyser();
    analisador.fftSize = ctx.sampleRate > 50000 ? 4096 : 2048;
    const fonteMic = ctx.createMediaStreamSource(fluxo);
    fonteMic.connect(analisador); // só para análise: não vai para a caixa de som
    const saida = ctx.createGain();
    saida.gain.value = volumeMelodia();
    const faixa = fluxo.getAudioTracks()[0], entrada = faixa.getSettings().latency || 0.01;
    const fone = await window.Fone.abrir(ctx, { entrada, junto: volumeMelodia });
    if (minha !== tentativa) { fone.fechar(); fluxo.getTracks().forEach((f) => f.stop()); ctx.close(); return null; }
    saida.connect(fone.musica);
    const s = { vigia: window.Atraso.criarVigia(), ctx, fluxo, fonteMic, analisador, saida, amostras: new Float32Array(analisador.fftSize), entrada, fone };
    faixa.onended = () => { if (sessao === s) { encerrar(); avisar('O microfone foi desconectado.', true); } };
    return s;
  } catch (e) {
    if (fluxo) fluxo.getTracks().forEach((f) => f.stop());
    if (ctx) ctx.close();
    if (minha === tentativa) { travar(false); avisar(explicarErro(e), true); }
    return null;
  }
}

const volumeMelodia = () => (Number($('volume').value) / 100) ** 2 * (audio ? 1 : 0.6);
const atrasoSaida = (s) => window.Atraso.caminho(s.ctx, s.entrada, atrasoManual).saida;
const atrasoTotal = (s) => window.Atraso.caminho(s.ctx, s.entrada, atrasoManual).total;

function tocar(s, midi, inicio, fim, forma = 'triangle') {
  const osc = s.ctx.createOscillator(), g = s.ctx.createGain();
  osc.type = forma;
  osc.frequency.value = M.midiParaHz(midi);
  g.gain.setValueAtTime(0, inicio);
  g.gain.linearRampToValueAtTime(1, inicio + 0.015);
  g.gain.setValueAtTime(1, Math.max(inicio + 0.015, fim - 0.05));
  g.gain.linearRampToValueAtTime(0, fim);
  osc.connect(g).connect(s.saida);
  osc.start(inicio);
  osc.stop(fim + 0.02);
}

function encerrar() {
  tentativa++;
  window.Atraso.avisarMudo('');
  if (sessao) {
    if (sessao.canto && pontos.length && $('pontuar').checked) registrar(); // cantou alguma coisa, mesmo sem acertar
    if (sessao.gravador) { guardarVoz(sessao); sessao.gravador.parar(); }
    if (sessao.canto && $('pontuar').checked) mostrarFracos();
    cancelAnimationFrame(sessao.quadro);
    if (sessao.fluxo) sessao.fluxo.getTracks().forEach((f) => { f.onended = null; f.stop(); });
    if (sessao.fone) sessao.fone.fechar();
    if (sessao.ctx) sessao.ctx.close();
  }
  sessao = null;
  document.body.classList.remove('cantando', 'afinando');
  $('nivel').firstElementChild.style.width = '0';
  travar(false);
}

// Congela o relógio do som: música, voz, pontos e gravação param e voltam juntos. O microfone fica mudo na pausa.
let avisoAntes = '';
function pausar() {
  const s = sessao;
  if (!s || !s.ctx || s.semPausa) return;
  s.pausada = !s.pausada;
  if (s.fluxo) s.fluxo.getTracks().forEach((f) => { f.enabled = !s.pausada; });
  if (s.pausada) { s.ctx.suspend(); avisoAntes = $('aviso').textContent; } else s.ctx.resume();
  if (s.fone) s.fone.pausar(s.pausada);
  $('nivel').firstElementChild.style.width = '0';
  $('pausar').textContent = $('ltPausar').textContent = s.pausada ? 'Continuar' : 'Pausar';
  avisar(s.pausada ? 'Pausado. Aperte espaço ou clique em Continuar.' : avisoAntes);
}

function comecar(s, passo) {
  sessao = s;
  document.body.classList.add('cantando');
  document.body.classList.toggle('afinando', !!s.afinador);
  travar(true);
  $('pausar').disabled = !s.ctx || !!s.semPausa || !!s.afinador;
  if (document.activeElement) document.activeElement.blur(); // senão o espaço apertaria o último botão clicado
  const girar = () => {
    if (sessao !== s) return;
    s.quadro = requestAnimationFrame(girar);
    if (!s.pausada) passo();
  };
  girar();
}
