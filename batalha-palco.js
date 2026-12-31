// Batalha: o desenho do palco. Duas pistas em que as notas correm até a linha de cada jogador, placar grande e letra no meio.
'use strict';

const CORES_DO_LADO = ['#35d6ff', '#ffa53c'];
const OURO = '#ffe04a', FUNDO = '#0b0d14', CLARO = '#f4f6fb', APAGADO = '#8d95a8';
const ANTES = 1.2, DEPOIS = 4.3; // segundos de música visíveis de cada lado da linha
const letra = (px, peso = 700) => `${peso} ${Math.round(px)}px Bahnschrift, "Segoe UI", sans-serif`;

function prepararPalco(tela) {
  const d = Math.min(1.5, devicePixelRatio || 1), w = tela.clientWidth, h = tela.clientHeight; // acima de 1,5 só pesa
  if (tela.width !== Math.round(w * d) || tela.height !== Math.round(h * d)) { tela.width = Math.round(w * d); tela.height = Math.round(h * d); }
  const g = tela.getContext('2d', { alpha: false });
  g.setTransform(d, 0, 0, d, 0, 0);
  g.fillStyle = FUNDO; g.fillRect(0, 0, w, h);
  g.textBaseline = 'middle';
  return [g, w, h];
}

/** Faixa de notas da pista: as duas oitavas com mais música. O resto aparece dobrado na oitava. */
function faixaDaPista(blocos) {
  const notas = blocos.flatMap((b) => b.notas), menor = Math.min(...notas.map((n) => n.midi)), maior = Math.max(...notas.map((n) => n.midi));
  if (maior - menor < 24) { const sobra = Math.max(0, 12 - (maior - menor)) / 2; return { min: menor - 1 - sobra, max: maior + 1 + sobra }; }
  const peso = (de) => notas.reduce((s, n) => s + (n.midi >= de && n.midi <= de + 24 ? n.fim - n.inicio : 0), 0);
  let melhor = menor;
  for (let de = menor; de + 24 <= maior; de++) if (peso(de) > peso(melhor)) melhor = de;
  return { min: melhor - 1, max: melhor + 25 };
}
function dobrarNaFaixa(midi, { min, max }) {
  let m = midi;
  while (m > max) m -= 12;
  while (m < min) m += 12;
  return m;
}

function texto(g, escrito, x, y, px, cor, onde = 'center', peso = 700) {
  g.font = letra(px, peso); g.fillStyle = cor; g.textAlign = onde;
  g.fillText(escrito, x, y);
}
/** Diminui a letra até caber. */
function textoQueCabe(g, escrito, x, y, px, largura, cor, onde = 'center') {
  g.font = letra(px);
  const mede = g.measureText(escrito).width;
  texto(g, escrito, x, y, mede > largura ? px * largura / mede : px, cor, onde);
}

function desenharPista(g, jogo, lado, t, { x: x0, y: y0, w, h }) {
  const j = jogo.jogadores[lado], cor = CORES_DO_LADO[lado], linha = x0 + w * ANTES / (ANTES + DEPOIS), x = (s) => linha + (s - t) * w / (ANTES + DEPOIS);
  const { min, max } = jogo.faixa, y = (m) => y0 + h - 14 - (m - min) / (max - min) * (h - 28), alto = Math.max(10, Math.min(22, h / 11)), turbo = emTurbo(j, t);
  g.save();
  g.beginPath(); g.rect(x0, y0, w, h); g.clip();
  g.fillStyle = '#141824'; g.fillRect(x0, y0, w, h);
  if (turbo) { g.fillStyle = cor; g.globalAlpha = 0.16 + 0.05 * Math.sin(t * 5); g.fillRect(x0, y0, w, h); g.globalAlpha = 1; }
  g.fillStyle = '#20263a';
  for (let s = Math.ceil(t - ANTES); s < t + DEPOIS; s++) g.fillRect(x(s), y0, 1, h);
  for (const b of jogo.blocos) {
    if (b.fim < t - ANTES - 0.1 || b.inicio > t + DEPOIS || (b.dono !== null && b.dono !== lado)) continue;
    const feito = j.julgados.get(b);
    if (b.especial && !feito) { g.fillStyle = OURO; g.globalAlpha = 0.09; g.fillRect(x(b.inicio), y0, x(b.fim) - x(b.inicio), h); }
    g.globalAlpha = feito === 'Passou' ? 0.3 : feito === 'Bom' ? 0.65 : 1;
    g.fillStyle = feito === 'Passou' ? APAGADO : b.especial ? OURO : cor;
    for (const n of b.notas) { g.beginPath(); g.roundRect(x(n.inicio), y(dobrarNaFaixa(n.midi, jogo.faixa)) - alto / 2, Math.max(6, x(n.fim) - x(n.inicio) - 2), alto, alto / 2); g.fill(); }
    g.globalAlpha = 1;
  }
  g.fillStyle = CLARO;
  for (const p of jogo.rastros[lado]) if (p.t > t - ANTES) { g.globalAlpha = p.certo ? 1 : 0.45; g.fillRect(x(p.t) - 2, y(dobrarNaFaixa(p.midi, jogo.faixa)) - 2.5, 5, 5); }
  g.globalAlpha = 1;
  g.fillStyle = cor; g.fillRect(linha - 2, y0, 4, h);
  for (const f of jogo.flashes[lado]) desenharFlash(g, f, linha, y0, h);
  g.restore();
}

function desenharFlash(g, f, linha, y0, h) {
  const idade = (performance.now() - f.quando) / f.dura;
  if (idade >= 1) return;
  g.globalAlpha = Math.min(1, 2.5 * (1 - idade));
  if (f.faiscas) { // Perfeito: faíscas que abrem a partir da linha
    g.fillStyle = f.cor;
    for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6 + 0.3, raio = h * (0.06 + 0.3 * idade) * (i % 2 ? 1 : 0.65); g.fillRect(linha + raio * Math.cos(a) - 3, y0 + h / 2 + raio * Math.sin(a) - 3, 6, 6); }
  }
  texto(g, f.escrito, linha + 14, y0 + h * f.altura - 16 * idade, f.px, f.cor, 'left', 800);
  g.globalAlpha = 1;
}

function desenharPlacar(g, jogo, lado, t, { x, y, w, h }) {
  const j = jogo.jogadores[lado], cor = CORES_DO_LADO[lado], esquerda = lado === 0, borda = esquerda ? x + 16 : x + w - 16, onde = esquerda ? 'left' : 'right', vezes = multiplicador(j.sequencia), turbo = emTurbo(j, t);
  textoQueCabe(g, j.nome, borda, y + h * 0.17, h * 0.2, w * 0.62, cor, onde);
  texto(g, Math.round(jogo.mostrados[lado]).toLocaleString('pt-BR'), borda, y + h * 0.53, h * 0.46, CLARO, onde, 800);
  const fora = esquerda ? x + w - 16 : x + 16, outro = esquerda ? 'right' : 'left';
  texto(g, 'x' + vezes * (turbo ? 2 : 1), fora, y + h * 0.36, h * (0.36 + 0.03 * vezes + 0.12 * Math.max(0, 1 - (performance.now() - jogo.subiu[lado]) / 350)), turbo ? OURO : vezes > 1 ? cor : APAGADO, outro, 800);
  texto(g, j.sequencia + (j.sequencia === 1 ? ' seguida' : ' seguidas'), fora, y + h * 0.66, h * 0.13, j.sequencia ? CLARO : APAGADO, outro);
  const barra = w - 32, cheia = turbo ? (j.turboAte - t) / DURA_TURBO : j.energia;
  g.fillStyle = '#20263a'; g.fillRect(x + 16, y + h * 0.84, barra, h * 0.07);
  g.fillStyle = turbo ? OURO : cor; g.fillRect(esquerda ? x + 16 : x + 16 + barra * (1 - Math.min(1, cheia)), y + h * 0.84, barra * Math.max(0, Math.min(1, cheia)), h * 0.07);
}

/**
 * Trecho sem canto: quanto falta para a voz voltar e o verso que vem.
 * @returns {?{falta: number, verso: string}} null quando há letra agora, ou quando ninguém canta mais até o fim
 */
function pausaNoCanto(melodia, t, fim = Infinity) {
  const { notas } = melodia, i = notas.findIndex((n) => n.fim > t), prox = notas[i];
  if (!prox || prox.inicio >= fim || prox.inicio - t < 2 || (i && t - notas[i - 1].fim < 0.6)) return null;
  // Há notas transcritas sem sílaba: nesse caso vale o primeiro verso com letra que comece logo depois.
  const versos = melodia.frases.map((f) => f.notas.filter((n) => n.inicio >= prox.inicio)).filter((resto) => resto.length && resto[0].inicio < prox.inicio + 8).map((resto) => resto.map((n) => n.silaba).join(''));
  return { falta: Math.ceil(prox.inicio - t), verso: versos.find((v) => /\p{L}/u.test(v)) || '' };
}

function desenharLetra(g, jogo, t, { x, y, w, h }) {
  const pausa = t >= jogo.ini && pausaNoCanto(jogo.melodia, t, jogo.fim);
  if (pausa) {
    textoQueCabe(g, 'Voltam a cantar em ' + pausa.falta + ' s', x + w / 2, y + h * 0.33, h * 0.36, w * 0.9, OURO);
    textoQueCabe(g, pausa.verso, x + w / 2, y + h * 0.76, h * 0.26, w * 0.94, CLARO);
    return;
  }
  const f = window.Motor.fraseEm(jogo.melodia, t), prox = jogo.melodia.frases[f.i + 1], inteira = f.notas.map((n) => n.silaba).join(''), centro = x + w / 2;
  let px = h * 0.42;
  g.font = letra(px);
  const mede = g.measureText(inteira).width;
  if (mede > w * 0.96) px *= w * 0.96 / mede;
  g.font = letra(px); g.textAlign = 'left';
  let onde = centro - g.measureText(inteira).width / 2;
  for (const n of f.notas) { g.fillStyle = t >= n.fim ? APAGADO : t >= n.inicio ? OURO : CLARO; g.fillText(n.silaba, onde, y + h * 0.36); onde += g.measureText(n.silaba).width; }
  if (prox) textoQueCabe(g, prox.notas.map((n) => n.silaba).join(''), centro, y + h * 0.8, h * 0.24, w * 0.9, APAGADO);
}

/** Nos turnos: de quem é a vez e, perto da troca, de quem vai ser. */
function vezDe(blocos, t) {
  const i = blocos.findIndex((b) => b.fim > t);
  if (i < 0 || blocos[i].dono === null) return null;
  const { dono } = blocos[i], troca = blocos.slice(i).find((b) => b.dono !== dono);
  return { dono, falta: blocos[i].inicio - t, proximo: troca && troca.inicio - t < 3 ? troca.dono : null };
}

function desenharAvisoDaVez(g, jogo, t, w, h) {
  const vez = jogo.turnos && vezDe(jogo.blocos, t);
  if (!vez) return;
  const quem = vez.proximo ?? vez.dono;
  textoQueCabe(g, (vez.proximo === null ? 'Canta: ' : 'Prepare-se: ') + jogo.jogadores[quem].nome, w / 2, h * 0.17, h * 0.045, w * 0.19, CORES_DO_LADO[quem]);
}

function desenharFaixaDoMeio(g, jogo, w, h) {
  const b = jogo.faixaDoMeio, idade = b ? (performance.now() - b.quando) / 1600 : 1;
  if (idade >= 1) return;
  g.globalAlpha = Math.min(1, 3 * (1 - idade));
  g.fillStyle = b.cor; g.fillRect(0, h * 0.44, w, h * 0.13);
  textoQueCabe(g, b.escrito, w / 2, h * 0.505, h * 0.09, w * 0.9, '#10131c');
  g.globalAlpha = 1;
}

/** @param {number} t ponto da música que se ouve agora; negativo ou antes de jogo.ini na contagem */
function desenharPalco(tela, jogo, t) {
  const [g, w, h] = prepararPalco(tela), alto = h * 0.2, pista = h * 0.31, [a, b] = jogo.mostrados;
  desenharPlacar(g, jogo, 0, t, { x: 0, y: 0, w: w * 0.4, h: alto });
  desenharPlacar(g, jogo, 1, t, { x: w * 0.6, y: 0, w: w * 0.4, h: alto });
  const falta = Math.max(0, jogo.fim - Math.max(t, jogo.ini));
  texto(g, Math.floor(falta / 60) + ':' + String(Math.floor(falta % 60)).padStart(2, '0'), w / 2, h * 0.045, h * 0.055, CLARO);
  const parte = a + b > 0 ? a / (a + b) : 0.5; // cabo de guerra: quem está na frente
  g.fillStyle = CORES_DO_LADO[0]; g.fillRect(w * 0.42, h * 0.095, w * 0.16 * parte, h * 0.02);
  g.fillStyle = CORES_DO_LADO[1]; g.fillRect(w * 0.42 + w * 0.16 * parte, h * 0.095, w * 0.16 * (1 - parte), h * 0.02);
  desenharAvisoDaVez(g, jogo, t, w, h);
  desenharPista(g, jogo, 0, t, { x: 0, y: alto, w, h: pista });
  desenharLetra(g, jogo, t, { x: 0, y: alto + pista, w, h: h - alto - 2 * pista });
  desenharPista(g, jogo, 1, t, { x: 0, y: h - pista, w, h: pista });
  desenharFaixaDoMeio(g, jogo, w, h);
  const contagem = Math.ceil(jogo.ini - t);
  if (contagem > 0) texto(g, String(Math.min(3, contagem)), w / 2, h / 2, h * 0.4, CLARO, 'center', 800);
}
