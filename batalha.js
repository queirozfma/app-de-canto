// Batalha: as contas do jogo de dois cantores. Pontos, sequência, multiplicador, turbo e vez de cada um.
// Não mexe em tela, microfone nem som, para poder ser testado sozinho (batalha-testes.html).
'use strict';

const NIVEIS = { facil: { nome: 'Fácil', folga: 1.5 }, normal: { nome: 'Normal', folga: 1 }, dificil: { nome: 'Difícil', folga: 0.5 } }; // semitons que a voz pode errar
// Ajuda de mira: a voz não muda, só o ponto dela. ima: até quantos semitons a nota puxa. cedo e tarde: segundos de folga na entrada e na saída.
// falha: silêncio curto depois de um acerto que não quebra a nota.
const ERRO_MAXIMO = 1.8; // semitons: mais longe que isso a voz não conta, nem com a ajuda no nível fácil
const AJUDAS = {
  desligada: { ima: 0, curva: 0, cedo: 0, tarde: 0, falha: 0 },
  ligada: { ima: 2.5, curva: 1.5, cedo: 0.08, tarde: 0.15, falha: 0.15 },
};
// Cortes folgados: as notas das músicas prontas são automáticas, e a própria voz original fica só 61% a 71% do tempo dentro delas.
const JULGAMENTOS = [{ nome: 'Perfeito', desde: 0.55, pontos: 100, energia: 0.08 }, { nome: 'Bom', desde: 0.22, pontos: 60, energia: 0.03 }, { nome: 'Passou', desde: 0, pontos: 0, energia: 0 }];
const DEGRAUS = [{ desde: 20, vezes: 4 }, { desde: 10, vezes: 3 }, { desde: 4, vezes: 2 }, { desde: 0, vezes: 1 }]; // acertos seguidos
const DURA_TURBO = 8;       // segundos valendo o dobro
const BLOCO = 0.4;          // notas curtas se juntam até dar este tempo: menos que isso, o acerto seria sorte
const TRECHO_ESPECIAL = 5;  // uma frase a cada cinco vale o dobro
const VEZ_MINIMA = 7;       // segundos de cada vez no modo por turnos
const VEZ_LONGA = 11;       // daqui em diante a vez passa em qualquer nota: há frases transcritas de meio minuto
const PAUSA = 0.25;         // segundos sem nota que já servem para passar a vez no meio da frase
const SOBRA = 4;            // a última frase pode passar da duração escolhida até este tanto; mais que isso, é cortada

/**
 * Junta as notas da melodia nos blocos que o jogo julga.
 * @param {object} melodia do Motor
 * @param {{turnos?: boolean, ate?: number}} [opcoes] ate: segundos de música a jogar, contados da primeira nota
 * @returns {{inicio: number, fim: number, valendo: number, notas: object[], frase: number, especial: boolean, dono: ?number}[]}
 */
function montarBlocos(melodia, { turnos = false, ate = Infinity } = {}) {
  const blocos = [], frases = melodia.frases.map((f) => f.notas.filter((n) => !n.semTom)).filter((notas) => notas.length);
  if (!frases.length) return blocos;
  const limite = frases[0][0].inicio + ate;
  const vez = { dono: 0, quantas: 0, comeco: frases[0][0].inicio };
  frases.forEach((todas, frase) => {
    if (todas[0].inicio >= limite) return;
    const notas = todas[todas.length - 1].fim > limite + SOBRA ? todas.filter((n) => n.inicio < limite) : todas;
    let atual = null;
    for (const n of notas) {
      const dura = n.fim - n.inicio, pausa = atual ? n.inicio - atual.fim : Infinity; // o começo da frase vale como pausa
      if (atual && atual.valendo < BLOCO && pausa < 0.2) { atual.notas.push(n); atual.fim = Math.max(atual.fim, n.fim); atual.valendo += dura; continue; }
      const cantando = n.inicio - vez.comeco;
      if (turnos && ((cantando >= VEZ_MINIMA && pausa >= PAUSA) || cantando >= VEZ_LONGA)) Object.assign(vez, { dono: 1 - vez.dono, quantas: vez.quantas + 1, comeco: n.inicio });
      // Nos turnos, o especial vem em duas vezes seguidas, uma de cada jogador.
      const especial = turnos ? Math.floor(vez.quantas / 2) % 3 === 1 : frase % TRECHO_ESPECIAL === TRECHO_ESPECIAL - 2;
      blocos.push(atual = { inicio: n.inicio, fim: n.fim, valendo: dura, notas: [n], frase, especial, dono: turnos ? vez.dono : null });
    }
  });
  return blocos.filter((b) => b.valendo >= 0.1);
}

const multiplicador = (sequencia) => DEGRAUS.find((d) => sequencia >= d.desde).vezes;

function criarJogador({ nome, nivel = 'normal', ajuda = 'desligada', lado = 0, fator = 1 }) {
  return { nome, nivel, ajuda, lado, fator, pontos: 0, sequencia: 0, maior: 0, contas: { Perfeito: 0, Bom: 0, Passou: 0 }, energia: 0, turboAte: -1, proximo: 0, dentro: new Map(), ultimoAcerto: -1, mira: null, anterior: null, julgados: new Map() };
}
const emTurbo = (j, t) => t < j.turboAte;
const acertoDoJogador = (j) => { const { Perfeito, Bom, Passou } = j.contas, todos = Perfeito + Bom + Passou; return todos ? Math.round(100 * (Perfeito + Bom) / todos) : 0; };

/** @param {number} atras de 0 a 1: quanto o jogador está atrás do outro. Só acelera o turbo; os pontos de cada nota não mudam. */
function julgarBloco(j, bloco, dentro, atras = 0) {
  const julgamento = JULGAMENTOS.find((x) => dentro / bloco.valendo >= x.desde), acertou = julgamento.pontos > 0;
  j.sequencia = acertou ? j.sequencia + 1 : 0;
  j.maior = Math.max(j.maior, j.sequencia);
  j.contas[julgamento.nome]++;
  const turbo = emTurbo(j, bloco.inicio), vezes = multiplicador(j.sequencia) * (bloco.especial ? 2 : 1) * (turbo ? 2 : 1), pontos = Math.round(julgamento.pontos * vezes * j.fator);
  j.pontos += pontos;
  if (!turbo) j.energia = Math.min(1, j.energia + julgamento.energia * (bloco.especial ? 2 : 1) * (1 + 2 * atras));
  const ligouTurbo = j.energia >= 1; // dispara sozinho: ninguém está no teclado
  if (ligouTurbo) { j.energia = 0; j.turboAte = bloco.fim + DURA_TURBO; }
  j.julgados.set(bloco, julgamento.nome);
  return { nome: julgamento.nome, pontos, bloco, ligouTurbo, t: bloco.fim };
}

/** Nos turnos, as vezes não têm o mesmo tamanho. O fator faz os dois chegarem ao mesmo total se acertarem tudo. @returns {number[]} */
function fatoresJustos(blocos) {
  const maximos = [0, 1].map((lado) => {
    const j = criarJogador({ nome: '', lado });
    for (const b of blocos) if (b.dono === null || b.dono === lado) julgarBloco(j, b, b.valendo);
    return j.pontos;
  });
  const media = (maximos[0] + maximos[1]) / 2;
  return maximos.map((m) => (m ? media / m : 1));
}

/** Puxa o desvio para a nota: perto, quase zera; no fim do alcance do ímã, não muda nada. @returns {number} semitons */
function puxar(desvio, { ima, curva }) {
  const longe = Math.abs(desvio);
  return longe < ima ? desvio * (longe / ima) ** curva : desvio;
}

/**
 * Onde a voz cai, já com a ajuda. Vale primeiro a nota de agora; se ela não bate, a que acabou há pouco e a que está para entrar.
 * @returns {?{nota: object, bloco: object, midi: number, certo: boolean}} midi na oitava da nota; null se não há nota por perto
 */
function mirar(j, blocos, t, midi) {
  const ajuda = AJUDAS[j.ajuda], perto = [];
  for (let i = j.proximo; i < blocos.length && blocos[i].inicio - ajuda.cedo <= t; i++) {
    if (blocos[i].dono !== null && blocos[i].dono !== j.lado) continue;
    for (const nota of blocos[i].notas) if (t >= nota.inicio - ajuda.cedo && t < nota.fim + ajuda.tarde) perto.push({ nota, bloco: blocos[i], agora: t >= nota.inicio && t < nota.fim });
  }
  perto.sort((a, b) => b.agora - a.agora);
  const miras = perto.map(({ nota, bloco, agora }) => {
    const cru = midi === null ? 0 : window.Motor.comparar(midi, nota.midi).desvio, desvio = puxar(cru, ajuda), folga = NIVEIS[j.nivel].folga + (nota.folga > 0.5 ? 0.5 : 0);
    return { nota, bloco, agora, midi: nota.midi + desvio, certo: midi !== null && Math.abs(cru) <= Math.max(ERRO_MAXIMO, folga) && Math.abs(desvio) <= folga };
  });
  return miras.find((m) => m.certo) || miras[0] || null;
}

/**
 * Um instante da voz de um jogador.
 * @param {object} j jogador
 * @param {object[]} blocos
 * @param {number} t ponto da música em que a voz estava
 * @param {?number} midi nota cantada, ou null em silêncio
 * @param {number} [pontosDoOutro] para o turbo de quem está atrás encher mais rápido. Nos turnos não vale: estar atrás pode ser só a ordem das vezes.
 * @returns {object[]} o que acabou de ser julgado
 */
function ouvirJogador(j, blocos, t, midi, pontosDoOutro = 0) {
  const passou = j.anterior === null ? 0 : Math.min(0.1, Math.max(0, t - j.anterior)), julgados = [];
  j.anterior = t;
  while (j.proximo < blocos.length) {
    const b = blocos[j.proximo];
    if (b.dono !== null && b.dono !== j.lado) { j.proximo++; continue; }
    if (t < b.fim + AJUDAS[j.ajuda].tarde) break;
    julgados.push(julgarBloco(j, b, j.dentro.get(b) || 0, b.dono === null && pontosDoOutro > j.pontos ? 1 - j.pontos / pontosDoOutro : 0));
    j.dentro.delete(b);
    j.proximo++;
  }
  const mira = mirar(j, blocos, t, midi), falhou = midi === null && t - j.ultimoAcerto <= AJUDAS[j.ajuda].falha;
  if (mira && midi !== null && mira.certo) j.ultimoAcerto = t;
  if (mira && (mira.certo || (falhou && mira.agora))) j.dentro.set(mira.bloco, (j.dentro.get(mira.bloco) || 0) + passou);
  j.mira = midi === null ? null : mira;
  return julgados;
}

/** @returns {?number} 0, 1 ou null no empate */
const vencedor = ([a, b]) => (a.pontos === b.pontos ? null : a.pontos > b.pontos ? 0 : 1);

// ---------- Dois microfones na mesma sala ----------
/**
 * A voz deste microfone é do dono dele? Fica de fora o que é baixo demais e o que é a voz do outro vazando: a mesma nota, bem mais forte lá.
 * @param {{midi: ?number, forca: number}} minha
 * @param {{midi: ?number, forca: number}} outra
 * @param {{piso: number, ganho: number}} meu piso: volume mínimo; ganho: iguala um microfone mais baixo que o outro
 * @param {{ganho: number}} dela
 * @param {number} limite quantas vezes mais forte do outro lado já é vazamento
 */
function vozDoDono(minha, outra, meu, dela, limite) {
  if (minha.midi === null || minha.forca < meu.piso) return null;
  const maisForteLa = outra.forca * dela.ganho > limite * minha.forca * meu.ganho;
  return maisForteLa && outra.midi !== null && Math.abs(outra.midi - minha.midi) < 0.7 ? null : minha.midi;
}

/** Quanto do som de um canal é cópia do outro, de 0 a 1, mesmo com volumes diferentes. Null se algum está em silêncio. */
function canaisParecidos(x, y) {
  let xx = 0, yy = 0, xy = 0;
  for (let i = 0; i < x.length; i++) { xx += x[i] * x[i]; yy += y[i] * y[i]; xy += x[i] * y[i]; }
  return Math.min(xx, yy) / x.length < 1e-6 ? null : xy * xy / (xx * yy);
}

/** Os dois microfones chegam no mesmo som? Uma voz sozinha vaza igualzinha para o outro lado, então vale a proporção: se ela não muda de um cantor para o outro, não há o que separar. */
function mesmoSom({ um, dois }, copias) {
  if (!um || !dois || copias.length < 10 || window.Motor.mediana(copias) < 0.97) return false;
  const troca = (um[0] * dois[1]) / Math.max(um[1] * dois[0], 1e-12);
  return troca > 1 / 1.7 && troca < 1.7;
}

/**
 * Contas do teste de microfones, a partir do volume de cada um em cada passo.
 * @param {{sala: number[], um: number[], dois: number[]}} v volume [mic 1, mic 2] com a sala tocando, com o jogador 1 cantando e com o 2
 * @returns {{pisos: number[], ganhos: number[], limite: number, problemas: string[]}}
 */
function calibrar({ sala, um, dois }) {
  const pisos = sala.map((s, i) => Math.max(0.004, Math.min(1.8 * s, 0.5 * [um[0], dois[1]][i]))), problemas = [];
  const ganhos = um[0] > 0 && dois[1] > 0 ? [1, um[0] / dois[1]] : [1, 1];
  const separacao = Math.min(um[0] / Math.max(um[1] * ganhos[1], 1e-6), dois[1] * ganhos[1] / Math.max(dois[0], 1e-6));
  if (um[0] < 2 * sala[0]) problemas.push('A voz do jogador 1 está quase no volume da sala. Chegue mais perto do microfone ou abaixe a música.');
  if (dois[1] < 2 * sala[1]) problemas.push('A voz do jogador 2 está quase no volume da sala. Chegue mais perto do microfone ou abaixe a música.');
  if (separacao < 1) problemas.push('Os microfones parecem trocados: a voz de um sai mais forte no lado do outro.');
  else if (separacao < 2) problemas.push('Uma voz está vazando muito no outro microfone. Afastem-se um do outro.');
  return { pisos, ganhos, limite: Math.max(1.6, Math.min(4, Math.sqrt(Math.max(1, separacao)))), problemas };
}
