// Karaokê: ao fim de cada frase, mostra por um instante quanto dela ficou no tom.
'use strict';

const FRASE_CURTA = 0.8;   // segundos com nota; menos que isso, a porcentagem seria sorte
const MOSTRA_FRASE = 1800; // ms na tela
// Cortes folgados de propósito: a voz original das músicas prontas faz só 61% a 71%, porque as notas são automáticas.
const NOTAS_DA_FRASE = [
  { desde: 80, texto: 'Mandou bem', estado: 'certo' },
  { desde: 55, texto: 'Boa', estado: 'certo' },
  { desde: 30, texto: 'Quase', estado: 'perto' },
  { desde: 0, texto: 'Fora do tom', estado: 'longe' },
];

/**
 * @param {{dentro: number, valendo: number, cantou?: boolean}|undefined} placarDaFrase
 * @returns {{acerto: number, texto: string, estado: string}|null} null quando a frase é curta demais ou ninguém cantou: silêncio não é desafinar
 */
function avaliarFrase(placarDaFrase) {
  if (!placarDaFrase || !placarDaFrase.cantou || placarDaFrase.valendo < FRASE_CURTA) return null;
  const acerto = M.acertoDe(placarDaFrase), { texto, estado } = NOTAS_DA_FRASE.find((n) => acerto >= n.desde);
  return { acerto, texto, estado };
}

/**
 * @param {{fim: number}[]} frases
 * @param {number} t ponto da música em que a voz está, em segundos
 * @returns {number} índice da última frase que já terminou, ou -1
 */
const fraseTerminada = (frases, t) => frases.findLastIndex((f) => f.fim <= t);

let retorno = { de: null, frase: -1, nota: null, some: 0 };
// zerarVoz troca porFrase por uma lista nova: é o sinal de que o canto ou a volta do treino recomeçou.
function acompanharFrase(t) {
  if (retorno.de !== porFrase) retorno = { de: porFrase, frase: -1, nota: null, some: 0 };
  const frase = fraseTerminada(melodia.frases, t);
  if (frase <= retorno.frase) return;
  const nota = avaliarFrase(porFrase[frase]);
  retorno.frase = frase;
  if (nota) Object.assign(retorno, { nota, some: performance.now() + MOSTRA_FRASE });
}

// No canto de cima à direita do piano roll: a frase nova começa pela esquerda, então não cobre o que se canta agora.
function desenharRetorno() {
  if (!sessao || !$('pontuar').checked || retorno.de !== porFrase || !retorno.nota) return;
  const falta = retorno.some - performance.now();
  if (falta <= 0) return;
  const g = $('linha').getContext('2d'), largura = $('linha').getBoundingClientRect().width;
  const { acerto, texto, estado } = retorno.nota, escrito = texto + ' ' + acerto + '%';
  g.save();
  g.globalAlpha = Math.min(1, falta / 400); // some aos poucos
  g.font = fonte(22, 700);
  const caixa = g.measureText(escrito).width + 28;
  g.fillStyle = CORES.visor; g.strokeStyle = COR_ESTADO[estado]; g.lineWidth = 2;
  g.beginPath(); g.roundRect(largura - caixa - 14, 10, caixa, 38, 4); g.fill(); g.stroke();
  g.fillStyle = COR_ESTADO[estado]; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(escrito, largura - caixa / 2 - 14, 30);
  g.restore();
}
