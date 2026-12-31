// Karaokê: pontos, sequência, multiplicador e a tela final. As regras são as da Batalha (batalha.js), sem turbo nem trecho em dobro.
'use strict';

const PEDACO_LIVRE = 0.8;  // música sem notas: segundos de voz que viram uma nota
const MOSTRA_PONTO = 1000; // ms que o "Perfeito" fica subindo
const numero = (n) => Math.round(n).toLocaleString('pt-BR');

/** @returns {object} a conta de quem vai cantar esta melodia desde o começo */
function criarJogada(melodia) {
  const blocos = melodia.livre ? [] : montarBlocos(melodia);
  for (const b of blocos) b.especial = false;
  return { blocos, jogador: criarJogador({ nome: '' }), livre: { inicio: 0, dentro: 0, valendo: 0, anterior: null }, sobe: null, mostrado: 0, multiplicou: 0 };
}

/**
 * Um instante da voz numa música com notas. Só soma quando a voz está no tom: silêncio e nota errada chegam como null.
 * @param {number} t ponto da música em que a voz estava
 * @param {?number} certa a nota da melodia, se a voz está nela
 * @returns {object[]} o que acabou de ser julgado
 */
function pontuarNota(jogada, t, certa) {
  jogada.jogador.energia = 0; // sem turbo: ele só existe na Batalha
  return ouvirJogador(jogada.jogador, jogada.blocos, t, certa);
}

/** Música sem notas: cada pedaço de voz vale como uma nota da escala. O silêncio não soma nem quebra a sequência. @returns {object[]} */
function pontuarEscala(jogada, t, estado) {
  const l = jogada.livre, passou = l.anterior === null ? 0 : Math.min(0.1, Math.max(0, t - l.anterior));
  l.anterior = t;
  if (!estado) return [];
  if (!l.valendo) l.inicio = t;
  l.valendo += passou;
  if (estado === 'certo') l.dentro += passou;
  if (l.valendo < PEDACO_LIVRE) return [];
  jogada.jogador.energia = 0;
  const feito = julgarBloco(jogada.jogador, { inicio: l.inicio, fim: t, valendo: l.valendo, notas: [], especial: false }, l.dentro);
  Object.assign(l, { dentro: 0, valendo: 0 });
  return [feito];
}

/** Chamado a cada quadro com a voz já comparada. */
function pontuarQuadro(jogada, t, voz, alvo) {
  const antes = multiplicador(jogada.jogador.sequencia);
  const feitos = melodia.livre ? (melodia.escala ? pontuarEscala(jogada, t, voz && voz.estado) : [])
    : pontuarNota(jogada, t, voz && alvo && voz.estado === 'certo' ? alvo.midi : null);
  const agora = performance.now();
  for (const f of feitos) if (f.pontos) jogada.sobe = { ...f, midi: f.bloco.notas.length ? f.bloco.notas.at(-1).midi : voz.midi, quando: agora }; // só o último: dois juntos ficariam um em cima do outro
  if (multiplicador(jogada.jogador.sequencia) > antes) jogada.multiplicou = agora;
}

// ---------- Na tela ----------
const temPontos = () => $('pontuar').checked && !soLetra(melodia) && (!melodia.livre || !!melodia.escala);
function escrever(onde, texto) { if (onde.textContent !== texto) onde.textContent = texto; } // mudar texto à toa a cada quadro pesa
function mostrarPontos() {
  const treino = sessao && sessao.treino, j = jogada.jogador, vezes = multiplicador(j.sequencia);
  $('pontos').hidden = !temPontos();
  jogada.mostrado += (j.pontos - jogada.mostrado) * 0.25; // sobe contando, em vez de pular
  if (j.pontos - jogada.mostrado < 1) jogada.mostrado = j.pontos;
  escrever($('pontosTotal'), treino ? M.acertoDe(placar) + '%' : numero(jogada.mostrado));
  escrever($('pontosVezes'), treino ? '' : 'x' + vezes);
  $('pontosVezes').className = 'vezes' + vezes + (performance.now() - jogada.multiplicou < 400 ? ' subiu' : '');
  escrever($('pontosSequencia'), treino ? '' : j.sequencia + (j.sequencia === 1 ? ' seguida' : ' seguidas'));
  escrever($('pontosTom'), treino ? 'no tom. Volta ' + (treino.volta + 1) + (treino.acertos.length ? '. Antes: ' + treino.acertos.slice(-4).map((a) => a + '%').join(', ') : '') : M.acertoDe(placar) + '% no tom');
}

/** "Perfeito +200" subindo no lugar da nota que acabou de ser cantada. */
function desenharSubindo(t) {
  const s = jogada.sobe, idade = s ? (performance.now() - s.quando) / MOSTRA_PONTO : 1;
  if (idade >= 1 || !sessao || sessao.treino || !temPontos()) return;
  const g = $('linha').getContext('2d'), { f, w, h, esq, x, y, dobrar } = geometria(t), perfeito = s.nome === 'Perfeito';
  if (s.bloco.fim < f.inicio) return; // a frase da nota já saiu da tela
  const px = Math.max(esq + 85, Math.min(w - 85, x(s.bloco.fim))), py = Math.max(16, Math.min(h - 16, y(dobrar(s.midi)) - 24 - 44 * idade)), escrito = s.nome + ' +' + numero(s.pontos);
  g.save();
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  g.globalAlpha = Math.min(1, 2.5 * (1 - idade));
  g.font = fonte(perfeito ? 25 : 20, 800);
  g.strokeStyle = CORES.visor; g.lineWidth = 5; g.fillStyle = perfeito ? CORES.certa : CORES.voz;
  g.strokeText(escrito, px, py); g.fillText(escrito, px, py);
  g.restore();
}

// ---------- Fim da música ----------
/** @param {{pontos: number}[]} todos do maior para o menor @returns {string} vazio quando só uma pessoa cantou */
function lugarNoPlacar(todos, meu) {
  if (todos.length < 2) return '';
  const lugar = todos.findIndex((r) => r.pontos === meu.pontos) + 1;
  return lugar === 1 ? 'Primeiro lugar entre ' + todos.length : lugar + 'º lugar entre ' + todos.length;
}
function mostrarFinal(resultado) {
  const { contas, maior } = jogada.jogador;
  $('finalNome').textContent = resultado.nome;
  $('finalPontos').textContent = numero(resultado.pontos);
  $('finalLugar').textContent = lugarNoPlacar(resultados, resultado);
  $('finalContas').replaceChildren(...[['No tom', resultado.acerto + '%'], ['Perfeito', contas.Perfeito], ['Bom', contas.Bom], ['Maior sequência', maior]].map(([rotulo, valor]) => {
    const caixa = document.createElement('div'), b = document.createElement('b'), s = document.createElement('span');
    b.textContent = valor; s.textContent = rotulo;
    caixa.append(b, s);
    return caixa;
  }));
  $('finalQuem').value = $('quem').value;
  $('final').showModal();
}
