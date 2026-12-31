// Karaokê: o círculo de notas, o piano roll e a letra.
'use strict';

// ---------- Desenho ----------
function preparar(tela) {
  const r = tela.getBoundingClientRect(), d = devicePixelRatio || 1;
  const w = Math.round(r.width * d), h = Math.round(r.height * d);
  if (tela.width !== w || tela.height !== h) { tela.width = w; tela.height = h; }
  const g = tela.getContext('2d');
  g.setTransform(d, 0, 0, d, 0, 0);
  g.clearRect(0, 0, r.width, r.height);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  return [g, r.width, r.height];
}
const fonte = (px, peso = 600) => `${peso} ${px}px Bahnschrift, "Segoe UI", sans-serif`;

let ultimoDesenho = [-1, null];
function desenhar(t, voz) {
  if (letrando) return; // a tela mostra os versos a marcar
  ultimoDesenho = [t, voz];
  $('relogio').textContent = relogio(Math.max(0, t));
  desenharCirculo(t, voz);
  desenharLinha(t);
  desenharRetorno();
  desenharSubindo(t);
  mostrarLetra(t);
}

function dica(voz) {
  if (!voz.estado) return '';
  if (melodia.escala && voz.estado === 'certo') return $('pontuar').checked ? 'vale ponto' : 'combina';
  if (melodia.livre && !melodia.escala) return voz.estado === 'certo' ? 'bem na nota' : voz.sobra > 0 ? 'um pouco alto' : 'um pouco baixo';
  if (voz.estado === 'certo') return voz.oitavas ? Math.abs(voz.oitavas) + ' oitava' + (Math.abs(voz.oitavas) > 1 ? 's' : '') + (voz.oitavas < 0 ? ' abaixo, tudo bem' : ' acima, tudo bem') : 'no tom';
  return (voz.desvio < 0 ? '↑ suba' : '↓ desça') + (voz.estado === 'perto' ? ' um pouco' : '');
}

function desenharCirculo(t, voz) {
  const [g, w, h] = preparar($('circulo'));
  if (h < 60) return; // escondido no editor
  const cx = w / 2, cy = h / 2, R = Math.min(w, h) / 2 - 18, larg = R * 0.27, meio = R - larg / 2;
  const lida = quemFaz().escrita, ang = (nota) => (M.resto12(nota + lida) / 12) * 2 * Math.PI - Math.PI / 2;
  const alvo = M.notaEm(melodia, t);
  const comTom = alvo && !alvo.semTom;
  const proxima = alvo ? null : melodia.notas.find((n) => n.inicio > t && !n.semTom) || null;
  const falta = proxima ? proxima.inicio - t : Infinity;
  for (let i = 0; i < 12; i++) {
    const a = ang(i), meia = Math.PI / 12 - 0.018;
    const eAlvo = comTom && M.resto12(alvo.midi) === i;
    g.beginPath();
    g.arc(cx, cy, R, a - meia, a + meia);
    g.arc(cx, cy, R - larg, a + meia, a - meia, true);
    g.closePath();
    g.fillStyle = eAlvo ? CORES.certa : nome(i).includes('#') ? CORES.fundo : CORES.linha;
    g.fill();
    if ((proxima && M.resto12(proxima.midi) === i) || (melodia.escala && melodia.escala.notas.has(i))) { g.strokeStyle = CORES.certa; g.lineWidth = 2; g.stroke(); }
    const nomeI = nome(i);
    g.fillStyle = eAlvo ? '#2a2205' : nomeI.includes('#') ? CORES.apagado : CORES.texto;
    g.font = fonte(nomeI.includes('#') ? R * 0.095 : R * 0.13);
    g.fillText(nomeI, cx + meio * Math.cos(a), cy + meio * Math.sin(a));
  }
  if (voz) {
    const a = ang(voz.midi), cor = COR_ESTADO[voz.estado] || CORES.texto;
    // Ponteiro por fora e por dentro do anel, para não tapar o nome da nota.
    g.strokeStyle = cor; g.lineCap = 'round';
    g.lineWidth = 6;
    g.beginPath(); g.moveTo(cx + (R - larg - 22) * Math.cos(a), cy + (R - larg - 22) * Math.sin(a));
    g.lineTo(cx + (R - larg - 5) * Math.cos(a), cy + (R - larg - 5) * Math.sin(a)); g.stroke();
    g.fillStyle = cor;
    g.beginPath(); g.arc(cx + (R + 10) * Math.cos(a), cy + (R + 10) * Math.sin(a), 7, 0, 7); g.fill();
    g.font = fonte(R * 0.36, 700);
    g.fillText(nome(voz.midi), cx, cy - R * 0.1);
    g.font = fonte(Math.max(13, R * 0.1));
    if (sessao && sessao.afinador) { // quanto falta, em cents, e a frequência
      const cents = Math.round(voz.sobra * 100), larg = R * 1.05;
      g.fillText((cents > 0 ? '+' : '') + cents + ' cents', cx, cy + R * 0.14);
      g.fillStyle = CORES.apagado;
      g.fillText(M.midiParaHz(voz.midi + 12 * Math.log2(Number($('la').value) / 440 || 1)).toFixed(1).replace('.', ',') + ' Hz', cx, cy + R * 0.47);
      g.fillRect(cx - larg / 2, cy + R * 0.29, larg, 2); g.fillRect(cx - 1, cy + R * 0.24, 2, R * 0.1);
      g.fillStyle = cor; g.beginPath(); g.arc(cx + voz.sobra * larg, cy + R * 0.29 + 1, Math.max(4, R * 0.045), 0, 7); g.fill();
    } else g.fillText(dica(voz), cx, cy + R * 0.16);
  } else if (t >= 0 && falta <= 4 * melodia.segPorTempo && !melodia.notas.some((n) => n.fim <= t && t - n.fim < 2 && n.inicio < t)) {
    g.fillStyle = CORES.texto; g.font = fonte(R * 0.4);
    g.fillText(Math.ceil(falta / melodia.segPorTempo), cx, cy - R * 0.06);
  } else if (alvo) {
    g.fillStyle = CORES.apagado; g.font = fonte(Math.max(13, R * 0.1), 400);
    g.fillText(comTom ? 'sem voz' : 'fala livre', cx, cy - R * 0.06);
  } else if (melodia.livre) {
    g.fillStyle = CORES.apagado; g.font = fonte(Math.max(13, R * 0.1), 400);
    g.fillText('cante qualquer nota', cx, cy);
  }
  const mostrar = comTom ? alvo : proxima;
  if (mostrar) {
    g.fillStyle = CORES.certa; g.font = fonte(Math.max(13, R * 0.1), 400);
    g.fillText((comTom ? 'certa: ' : 'próxima: ') + nome(mostrar.midi), cx, cy + R * 0.34);
  }
}

// ---------- Grade fixa, igual piano roll ----------
const quemFaz = () => M.TOCADORES[$('tocador').value] || M.TOCADORES.voz;
const nome = (midi) => M.nomeNota(midi + quemFaz().escrita); // nome que a pessoa lê no instrumento dela
const nomeOitava = (midi) => nome(midi) + (Math.floor((Math.round(midi) + quemFaz().escrita) / 12) - 1);

// Faixa de notas da grade. É uma só para a música inteira, para os nomes da esquerda nunca mudarem de lugar.
let grade = { de: null };
function gradeDa(m) {
  if (grade.de === m && grade.quem === quemFaz()) return grade;
  let min, max;
  const notas = m.notas.filter((n) => !n.semTom);
  if (notas.length) {
    min = Math.min(...notas.map((n) => n.midi)) - 1; max = Math.max(...notas.map((n) => n.midi)) + 1;
    if (max - min + 1 > 30) { // grande demais: fica a faixa de 30 notas com mais música, e o resto aparece dobrado na oitava
      let melhor = -1, onde = min;
      for (let b = min; b + 29 <= max; b++) {
        const v = notas.reduce((s, n) => s + (n.midi > b && n.midi < b + 29 ? n.fim - n.inicio : 0), 0);
        if (v > melhor) { melhor = v; onde = b; }
      }
      min = onde; max = onde + 29;
    }
    while (max - min + 1 < 18) { max++; if (max - min + 1 < 18) min--; }
  } else { // sem melodia certa: duas oitavas na região de quem está cantando ou tocando
    min = quemFaz() === M.TOCADORES.voz ? 47 : 12 * Math.round((M.hzParaMidi(quemFaz().min) + 6) / 12); max = min + 24;
  }
  return (grade = { de: m, quem: quemFaz(), min, max });
}
function geometria(t = 0) {
  const r = $('linha').getBoundingClientRect(), w = r.width, h = r.height, { min, max } = edicao ? edicao.grade : gradeDa(melodia);
  const f = edicao ? edicao.janela : M.fraseEm(melodia, t), esq = 72, dir = 14, linha = h / (max - min + 1);
  return {
    f, w, h, min, max, linha, esq,
    x: (s) => esq + 6 + (s - f.inicio) / (f.fim - f.inicio) * (w - esq - dir - 6),
    y: (m) => (max - m + 0.5) * linha,
    dobrar: (m) => { while (m > max + 0.5) m -= 12; while (m < min - 0.5) m += 12; return m; },
    tempoDe: (px) => f.inicio + (px - esq - 6) / (w - esq - dir - 6) * (f.fim - f.inicio),
    notaDe: (py) => Math.round(max + 0.5 - py / linha),
  };
}

function desenharLinha(t) {
  const [g] = preparar($('linha')), { f, w, h, min, max, linha, esq, x, y, dobrar } = geometria(t);
  const alvo = M.notaEm(melodia, t), acesa = alvo && !alvo.semTom ? Math.round(dobrar(alvo.midi)) : null;
  const tamanho = Math.min(13, linha * 1.02);
  for (let m = min; m <= max; m++) {
    const n = nome(m), preta = n.includes('#'), topo = y(m) - linha / 2;
    if (preta) { g.fillStyle = CORES.escura; g.fillRect(esq, topo, w - esq, linha); }
    if (melodia.escala && melodia.escala.notas.has(M.resto12(m))) { g.fillStyle = CORES.certa; g.globalAlpha = 0.1; g.fillRect(esq, topo, w - esq, linha); g.globalAlpha = 1; }
    g.fillStyle = CORES.risco; g.fillRect(esq, y(m) + linha / 2 - 0.5, w - esq, n === 'Dó' ? 2 : 1);
    // Teclado da esquerda
    g.fillStyle = m === acesa ? CORES.certa : preta ? '#15191d' : '#dfe4e8';
    g.fillRect(0, topo + 0.5, preta ? esq * 0.62 : esq - 2, linha - 1);
    if (!preta) { g.fillStyle = '#20272d'; g.font = fonte(tamanho, 600); g.textAlign = 'right'; g.fillText(n === 'Dó' ? nomeOitava(m) : n, esq - 7, y(m) + 0.5); }
    else if (linha >= 9.5) { g.fillStyle = m === acesa ? '#20272d' : CORES.apagado; g.font = fonte(Math.min(11, linha), 400); g.textAlign = 'left'; g.fillText(n, 4, y(m) + 0.5); }
  }
  g.textAlign = 'center';
  g.save(); g.beginPath(); g.rect(esq, 0, w - esq, h); g.clip();
  const passo = f.fim - f.inicio > 12 ? 1 : 0.5; // riscos de tempo, mais fortes a cada segundo
  for (let s = Math.ceil(f.inicio / passo) * passo; s < f.fim; s += passo) { g.fillStyle = CORES.risco; g.fillRect(Math.round(x(s)), 0, s % 1 ? 1 : 2, h); }
  const alt = Math.min(22, Math.max(8, linha - 1));
  for (const n of melodia.notas) {
    if (n.semTom || n.fim < f.inicio || n.inicio > f.fim || (!edicao && !f.notas.includes(n))) continue;
    const m = dobrar(n.midi), larg = Math.max(4, x(n.fim) - x(n.inicio) - 2);
    g.beginPath(); g.roundRect(x(n.inicio) + 1, y(m) - alt / 2, larg, alt, 2);
    const tocando = t >= n.inicio && t < n.fim;
    g.fillStyle = CORES.certa; g.globalAlpha = tocando || edicao ? 1 : 0.62;
    if (tocando && !edicao) { g.shadowColor = CORES.certa; g.shadowBlur = 14; }
    g.fill(); g.shadowBlur = 0;
    g.fillStyle = '#fff'; g.globalAlpha = 0.35; g.fillRect(x(n.inicio) + 2, y(m) - alt / 2 + 1, larg - 2, 1); // brilho de cima
    g.fillStyle = '#000'; g.fillRect(x(n.inicio) + larg - 2, y(m) - alt / 2 + 2, 1.5, alt - 4);              // alça de esticar
    g.globalAlpha = 1;
    if (edicao && edicao.sel === n) { g.strokeStyle = CORES.texto; g.lineWidth = 3; g.stroke(); }
    if (m !== n.midi) { g.fillStyle = CORES.texto; g.font = fonte(10, 600); g.fillText(m < n.midi ? '▲' : '▼', x(n.inicio) + 1 + larg / 2, y(m) + 0.5); } // está uma oitava acima ou abaixo da grade
    if (edicao && n.silaba.trim()) { g.fillStyle = CORES.texto; g.font = fonte(12, 400); g.fillText(n.silaba.trim(), x(n.inicio) + larg / 2, Math.max(8, y(m) - alt / 2 - 8)); }
  }
  for (let i = 0; i < pontos.length; i++) {
    const p = pontos[i];
    if (p.t < f.inicio || p.t >= f.fim) continue;
    g.fillStyle = COR_ESTADO[p.estado];
    const larg = pontos[i + 1] && pontos[i + 1].t - p.t < 0.08 ? x(pontos[i + 1].t) - x(p.t) + 0.6 : 3;
    g.fillRect(x(p.t), y(dobrar(p.altura)) - 3, larg, 6);
  }
  if (sessao && t >= f.inicio && t <= f.fim) { // agulha
    g.fillStyle = CORES.voz; g.fillRect(x(t) - 1, 0, 2, h);
    g.beginPath(); g.moveTo(x(t) - 6, 0); g.lineTo(x(t) + 6, 0); g.lineTo(x(t), 8); g.fill();
  }
  g.restore();
}

// ---------- Quem faz a melodia ----------
function mudarTocador() {
  const v = $('tocador').value;
  try { localStorage.setItem('canto-tocador', v); localStorage.setItem('canto-pife', $('tomPife').value); } catch { /* vale só nesta vez */ }
  $('rotuloPife').hidden = v !== 'pife';
  $('acharTom').hidden = v === 'voz';
  if (!sessao) desenhar(-1, null);
}
// Escolhe o tom em que a música usa mais as notas naturais do instrumento, que são as mais fáceis de tocar.
function acharTom() {
  const v = $('tocador').value, pesos = new Array(12).fill(0);
  if (escolhida.escala) for (const n of escolhida.escala.notas) pesos[n] = 1;
  else for (const n of escolhida.notas) if (!n.semTom) pesos[M.resto12(n.midi)] += n.fim - n.inicio;
  if (!pesos.some((p) => p)) return avisar('Abra uma música primeiro.', true);
  const tonica = v === 'pife' ? Number($('tomPife').value) : M.resto12(-quemFaz().escrita), { tom, parte } = M.melhorTom(pesos, tonica);
  $('tom').value = tom;
  avisar('Tom: ' + $('tom').selectedOptions[0].textContent + '. Assim ' + Math.round(parte * 100) + '% da melodia fica nas notas ' + (v === 'pife' ? 'da escala do pife em ' + M.NOMES[tonica] : 'sem sustenido do instrumento') + '.');
}

let letraMostrada = '';
function mostrarLetra(t) {
  const f = M.fraseEm(melodia, t), i = f.i;
  const chave = i + ':' + f.notas.map((n) => (t >= n.fim ? 'f' : t >= n.inicio ? 'a' : '-')).join('');
  if (chave === letraMostrada) return;
  letraMostrada = chave;
  $('verso').replaceChildren(...f.notas.map((n) => {
    const s = document.createElement('span');
    s.textContent = n.silaba;
    s.className = t >= n.fim ? 'foi' : t >= n.inicio ? 'agora' : '';
    return s;
  }));
  $('verso').classList.toggle('longo', $('verso').textContent.length > 64); // em duas linhas, esconderia o próximo verso
  const prox = melodia.frases[i + 1];
  $('proximo').textContent = prox ? prox.notas.map((n) => n.silaba).join('') : '';
}
