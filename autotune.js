// Tela da área Autotune: liga os botões às contas. Som e afinação ficam nos arquivos autotune-*.js.
'use strict';
const A = window.Autotune, M = window.Motor, S = window.Som, $ = (id) => document.getElementById(id);
const DURACAO_MAXIMA = 180; // segundos: cada camada de 3 minutos ocupa uns 35 MB, e o PC pode ter pouca memória
const DURACAO_MINIMA = 0.4;
const CONTROLES = [
  ['forca', 'Afinação'], ['velocidade', 'Velocidade'], ['dobra', 'Dobra grave'], ['harmonia', 'Harmonia'],
  ['sujeira', 'Sujeira'], ['eco', 'Eco'], ['espaco', 'Espaço'],
];

let voz = null;          // resultado de prepararVoz
let pronto = null;       // { canais, afinada, escala } do último cálculo
let presetAtual = 'doidao';
let gravacao = null, abrindo = false; // abrindo: microfone ou arquivo ainda chegando
let pedido = 0, calculando = false, espera = 0;
let naoBaixado = false;
const tocador = A.criarTocador(atualizar);

function avisar(texto, erro) { $('aviso').textContent = texto; $('aviso').className = erro ? 'erro' : ''; }
function atualizar() {
  const ocupado = abrindo || !!gravacao;
  document.body.classList.toggle('gravando', !!gravacao);
  $('gravar').textContent = gravacao ? 'Parar gravação' : 'Gravar voz';
  $('gravar').disabled = abrindo;
  $('abrir').disabled = $('exemplo').disabled = ocupado;
  $('tocar').disabled = ocupado || !pronto;
  $('baixar').disabled = ocupado || !pronto || calculando;
  $('tocar').textContent = tocador.tocando() ? 'Parar' : 'Tocar';
  $('vazio').hidden = !!voz;
  if (!tocador.tocando()) $('agulha').hidden = true;
}

// ---------- Controles ----------
function mostrarValor(id) {
  const v = Number($(id).value), ms = Math.round(1000 * A.tempoDaVelocidade(v / 100));
  $(id + 'Valor').textContent = id === 'velocidade' ? (ms < 3 ? 'na hora' : ms + ' ms') : v;
}
function criarControles() {
  for (const [id, nome] of CONTROLES) {
    const rotulo = document.createElement('label'), valor = document.createElement('output'), faixa = document.createElement('input');
    valor.id = id + 'Valor'; faixa.id = id; faixa.type = 'range'; faixa.min = 0; faixa.max = 100;
    rotulo.append(nome, valor, faixa);
    faixa.oninput = () => { mostrarValor(id); marcarPreset(true); pedirCalculo(); };
    $('controles').append(rotulo);
  }
}
function criarPresets() {
  for (const [id, p] of Object.entries(A.PRESETS)) {
    const botao = document.createElement('button'), nome = document.createElement('b'), texto = document.createElement('small');
    botao.dataset.preset = id; nome.textContent = p.nome; texto.textContent = p.texto;
    botao.append(nome, texto);
    botao.onclick = () => { usarPreset(id); pedirCalculo(0); };
    $('presets').append(botao);
  }
}
function marcarPreset(mexido) {
  for (const b of $('presets').children) b.setAttribute('aria-pressed', b.dataset.preset === presetAtual);
  $('titulo').textContent = 'Autotune: ' + A.PRESETS[presetAtual].nome + (mexido ? ' (mexido)' : '');
}
function usarPreset(id) {
  const p = A.PRESETS[id];
  presetAtual = id;
  for (const [nome, valor] of Object.entries(p.controles)) { $(nome).value = valor; mostrarValor(nome); }
  $('divisao').value = p.divisao; $('telefone').value = p.telefone;
  marcarPreset(false);
}
const bpm = () => Math.min(200, Math.max(50, Number($('bpm').value) || 140));
function lerAjustes() {
  const { vozes, escura, umaNota } = A.PRESETS[presetAtual];
  const controles = Object.fromEntries(CONTROLES.map(([id]) => [id, Number($(id).value) / 100]));
  return { ...controles, vozes, escura, umaNota, bpm: bpm(), divisao: Number($('divisao').value), telefone: $('telefone').value };
}

// ---------- Cálculo ----------
// Espera a mão parar no controle antes de calcular.
function pedirCalculo(atraso = 180) { clearTimeout(espera); espera = setTimeout(calcular, atraso); }
async function calcular() {
  pedido++;
  if (calculando || !voz) return; // o laço abaixo percebe o pedido novo
  calculando = true;
  document.body.classList.add('calculando');
  atualizar();
  try {
    let feito;
    do { feito = pedido; await calcularUmaVez(voz); } while (feito !== pedido);
  } catch (e) { avisar(A.explicarErro(e), true); }
  calculando = false;
  document.body.classList.remove('calculando');
  atualizar();
}
async function calcularUmaVez(estaVoz) {
  const escala = A.escalaEscolhida($('tom').value, estaVoz.escalaAchada), { canais, afinada } = await A.produzirVoz(estaVoz, lerAjustes(), escala);
  if (estaVoz !== voz) return;
  pronto = { canais, afinada, escala };
  naoBaixado = true;
  tocador.trocarSons({ antes: A.paraBuffer([A.igualarVolume(voz.amostras, canais)], voz.taxa), depois: A.paraBuffer(canais, voz.taxa) });
  $('tomAchado').textContent = $('tom').value === 'auto' ? escala.nome : '';
  desenhar();
}
function desenhar() {
  A.desenharNotas($('notas'), voz && pronto ? { cantadas: voz.midi, finais: pronto.afinada.alturas, escala: pronto.escala.notas } : null);
}

// ---------- De onde vem a voz ----------
async function usarVoz(amostras, taxa, nome) {
  if (amostras.length / taxa < DURACAO_MINIMA) throw new Error('ficou curto demais. Grave pelo menos meio segundo.');
  if (amostras.length / taxa > DURACAO_MAXIMA) throw new Error(`o áudio tem ${Math.round(amostras.length / taxa / 60)} minutos, e o limite é ${DURACAO_MAXIMA / 60}. Corte um trecho e abra de novo.`);
  avisar('Lendo a voz...');
  const nova = await A.prepararVoz(amostras, taxa);
  if (!nova.notas.length) throw new Error('não achei nota cantada nesse áudio. Chegue mais perto do microfone ou use um áudio só com a voz.');
  voz = nova;
  $('nomeVoz').textContent = nome;
  await calcular();
  if (pronto) avisar('Pronto. Toque e troque entre Antes e Depois.' + ($('tom').value === 'auto' ? ' Se soar errado, escolha o tom da música à mão.' : ''));
}
// Tudo que troca a voz passa por aqui: para o som, mostra o erro e destrava os botões.
async function trocarVoz(buscar) {
  if (naoBaixado && voz && !voz.exemplo && !confirm('A voz de agora vai ser trocada, e o que não foi baixado se perde. Continuar?')) return;
  tocador.parar();
  abrindo = true;
  atualizar();
  try {
    await tocador.ligarSom();
    await buscar();
  } catch (e) { avisar(A.explicarErro(e), true); }
  abrindo = false;
  atualizar();
}
const abrirExemplo = () => trocarVoz(async () => {
  await usarVoz(A.criarVozExemplo(tocador.taxa()).amostras, tocador.taxa(), 'Voz de exemplo, feita pelo PC e desafinada de propósito');
  voz.exemplo = true;
});
const abrirArquivo = (arquivo) => trocarVoz(async () => {
  avisar('Abrindo ' + arquivo.name + '...');
  await usarVoz(await A.lerArquivo(await tocador.ligarSom(), arquivo), tocador.taxa(), arquivo.name);
});
const comecarGravacao = () => trocarVoz(async () => {
  avisar('Permita o microfone, se aparecer a pergunta.');
  gravacao = await A.criarGravacao(await tocador.ligarSom());
  gravacao.aoPerder(terminarGravacao);
  mostrarGravacao();
});
async function terminarGravacao() {
  const esta = gravacao;
  if (!esta) return;
  gravacao = null;
  abrindo = true;
  atualizar();
  $('nivel').firstElementChild.style.width = '0';
  try { await usarVoz(await esta.terminar(), tocador.taxa(), 'Sua gravação'); } catch (e) { avisar(A.explicarErro(e), true); }
  abrindo = false;
  atualizar();
}
function mostrarGravacao() {
  if (!gravacao) return;
  const s = gravacao.duracao();
  $('nivel').firstElementChild.style.width = Math.min(100, gravacao.nivel() * 500) + '%';
  avisar(`Gravando: ${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}. Clique em Parar gravação quando terminar.`);
  if (s >= DURACAO_MAXIMA - 1) terminarGravacao();
  else requestAnimationFrame(mostrarGravacao);
}

// ---------- Tocar e baixar ----------
function moverAgulha() {
  if (!tocador.tocando() || !voz) return;
  const parte = tocador.posicao() * voz.taxa / voz.amostras.length;
  $('agulha').hidden = parte > 1;
  $('agulha').style.transform = `translateX(${A.xDaParte($('notas'), parte)}px)`;
  requestAnimationFrame(moverAgulha);
}
async function tocarDe(segundos) {
  if (!pronto || abrindo || gravacao) return;
  const jaTocava = tocador.tocando();
  await tocador.tocar(segundos);
  atualizar();
  if (!jaTocava) moverAgulha();
}
function escolherLado(nome) {
  tocador.escolher(nome);
  $('ouvirAntes').setAttribute('aria-pressed', nome === 'antes');
  $('ouvirDepois').setAttribute('aria-pressed', nome === 'depois');
}
function baixarWav() {
  const a = new Date(), d = (n) => String(n).padStart(2, '0');
  const nome = `autotune-${presetAtual}-${a.getFullYear()}-${d(a.getMonth() + 1)}-${d(a.getDate())}-${d(a.getHours())}${d(a.getMinutes())}${d(a.getSeconds())}-${bpm()}bpm.wav`;
  S.baixar(S.fazerWav(pronto.canais, voz.taxa), nome, 'audio/wav');
  naoBaixado = false;
  avisar('Baixado: ' + nome);
}

// ---------- Ligações ----------
criarControles();
criarPresets();
for (const modo of ['maior', 'menor']) M.NOMES.forEach((nome, t) => $('tom').append(new Option(`${nome} ${modo}`, `${t}:${modo}`)));
$('gravar').onclick = () => (gravacao ? terminarGravacao() : comecarGravacao());
$('abrir').onclick = () => $('arquivo').click();
$('arquivo').onchange = () => { const [arquivo] = $('arquivo').files; $('arquivo').value = ''; if (arquivo) abrirArquivo(arquivo); };
$('exemplo').onclick = abrirExemplo;
$('tocar').onclick = () => (tocador.tocando() ? tocador.parar() : tocarDe(0));
$('ouvirAntes').onclick = () => escolherLado('antes');
$('ouvirDepois').onclick = () => escolherLado('depois');
$('baixar').onclick = baixarWav;
$('volume').oninput = () => tocador.mudarVolume($('volume').value / 100);
$('notas').onclick = (e) => voz && tocarDe(A.parteNoClique($('notas'), e.clientX) * voz.amostras.length / voz.taxa);
$('tom').onchange = () => pedirCalculo(0);
for (const id of ['divisao', 'telefone', 'bpm']) $(id).onchange = () => { if (id === 'bpm') $('bpm').value = bpm(); else marcarPreset(true); pedirCalculo(0); };
addEventListener('resize', desenhar);
window.Tema.aoMudar(desenhar);
window.temPendente = () => !!gravacao || (naoBaixado && !!voz && !voz.exemplo);
addEventListener('beforeunload', (e) => { if (window.temPendente()) e.preventDefault(); });
tocador.mudarVolume($('volume').value / 100);
usarPreset('doidao');
atualizar();
