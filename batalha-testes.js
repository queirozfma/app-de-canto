// Testes das contas da Batalha. Abrir batalha-testes.html: cada linha diz se passou. Não usa microfone nem toca som.
'use strict';
const M = window.Motor;
let certos = 0, todos = 0;
function teste(nome, passou, detalhe = '') {
  const li = document.createElement('li');
  li.className = passou ? 'passou' : 'falhou';
  li.textContent = `${passou ? 'ok' : 'FALHOU'} · ${nome}${detalhe !== '' ? ' · ' + detalhe : ''}`;
  document.getElementById('lista').append(li);
  todos++; if (passou) certos++;
}

const musica = M.montarMelodia(Array.from({ length: 14 }, () => [[60, 1], [62, 1], [64, 1], [65, 1], [67, 2]]), 0.5, 2); // 14 frases de 3 s
/** Joga a música inteira. voz(nota, t) diz a nota cantada, ou null. */
function jogar(voz, opcoes = {}, jogador = {}) {
  const blocos = montarBlocos(musica, opcoes), j = criarJogador({ nome: 'A', ...jogador }), saiu = [];
  for (let t = 0; t < musica.fim + 1; t += 1 / 60) { const n = M.notaEm(musica, t); saiu.push(...ouvirJogador(j, blocos, t, n ? voz(n, t) : null)); }
  return { j, blocos, saiu };
}
const certo = jogar((n) => n.midi), oitava = jogar((n) => n.midi - 12), errado = jogar((n) => n.midi + 3), mudo = jogar(() => null);
teste('Quem acerta tudo tira só Perfeito', certo.j.contas.Perfeito === certo.blocos.length && acertoDoJogador(certo.j) === 100, certo.j.pontos);
teste('Cantar uma oitava abaixo vale o mesmo', oitava.j.pontos === certo.j.pontos);
teste('Fora do tom ou em silêncio não pontua', errado.j.pontos === 0 && mudo.j.pontos === 0 && errado.j.maior === 0);
teste('Multiplicador sobe com 4, 10 e 20 seguidos', [0, 3, 4, 9, 10, 19, 20, 99].map(multiplicador).join() === '1,1,2,2,3,3,4,4');
const tropeco = jogar((n) => (n === musica.notas[7] ? null : n.midi));
teste('Um erro zera a sequência e o multiplicador', tropeco.saiu[7].nome === 'Passou' && tropeco.saiu[8].pontos === 100 && tropeco.j.maior === certo.blocos.length - 8, tropeco.saiu[8].pontos);
const especial = certo.saiu.find((r) => r.bloco.especial);
teste('Trecho especial vale o dobro', especial.pontos === 100 * multiplicador(certo.saiu.indexOf(especial) + 1) * 2 * (certo.saiu.slice(0, certo.saiu.indexOf(especial)).some((r) => r.ligouTurbo) ? 2 : 1), especial.pontos);
const ligou = certo.saiu.findIndex((r) => r.ligouTurbo), noTurbo = certo.saiu[ligou + 1];
teste('Turbo dispara sozinho e dobra os pontos', ligou > 0 && noTurbo.pontos === 100 * multiplicador(ligou + 2) * (noTurbo.bloco.especial ? 2 : 1) * 2, 'no acerto ' + (ligou + 1));
teste('Meio bloco no tom é Bom', (() => { const r = jogar((n, t) => (t < n.inicio + (n.fim - n.inicio) * 0.4 ? n.midi : null)); return r.j.contas.Bom === r.blocos.length; })());
teste('Nível muda a folga', ['facil', 'normal', 'dificil'].map((nivel) => (jogar((n) => n.midi + 1.2, {}, { nivel }).j.pontos > 0 ? 1 : 0)).join('') === '100' && ['facil', 'normal', 'dificil'].map((nivel) => (jogar((n) => n.midi + 0.8, {}, { nivel }).j.pontos > 0 ? 1 : 0)).join('') === '110');

// ---------- Ajuda de mira ----------
// Vozes de mentira, sempre iguais: cada nota tem um erro sorteado até "erro" semitons, entrada atrasada e pequenas falhas de leitura.
const sorte = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };
const vozFalsa = ({ erro, atraso, falhas }, semente) => (n, t) => {
  const i = musica.notas.indexOf(n), cantada = t - n.inicio < atraso ? i - 1 : i; // atrasado, ainda segura a nota anterior
  if (cantada < 0 || sorte(Math.floor(t * 12) + semente * 31) < falhas) return null;
  return musica.notas[cantada].midi + (2 * sorte(cantada + 1 + semente * 101) - 1) * erro;
};
const VOZES = { boa: { erro: 0.6, atraso: 0.04, falhas: 0.03 }, media: { erro: 2, atraso: 0.12, falhas: 0.1 }, ruim: { erro: 6, atraso: 0.2, falhas: 0.15 } };
const pontosDaVoz = (voz, ajuda, nivel = 'normal') => M.mediana([1, 2, 3, 4, 5, 6, 7].map((s) => jogar(vozFalsa(VOZES[voz], s), {}, { ajuda, nivel }).j.pontos));
for (const nivel of Object.keys(NIVEIS)) for (const ajuda of Object.keys(AJUDAS)) {
  const [boa, media, ruim] = ['boa', 'media', 'ruim'].map((v) => pontosDaVoz(v, ajuda, nivel));
  teste(`Ajuda ${ajuda}, nível ${nivel}: a voz boa ganha da média, e a média da ruim`, boa > media * 1.1 && media > ruim * 1.5, [boa, media, ruim].join(' > '));
}
teste('Ajuda sobe a voz média', pontosDaVoz('media', 'desligada') * 2 < pontosDaVoz('media', 'ligada'));
teste('Ajuda não dá ponto a silêncio nem a voz bem fora do tom', Object.keys(AJUDAS).every((ajuda) => jogar(() => null, {}, { ajuda }).j.pontos === 0 && jogar((n) => n.midi + 2.6, {}, { ajuda, nivel: 'facil' }).j.contas.Perfeito === 0 && jogar(() => 69.5, {}, { ajuda }).j.pontos === 0));
teste('Ímã: puxa muito de perto, pouco de longe e nada fora do alcance', puxar(0.4, AJUDAS.ligada) < 0.1 && puxar(2.4, AJUDAS.ligada) > 2.2 && puxar(3, AJUDAS.ligada) === 3 && puxar(-1, AJUDAS.ligada) < 0 && puxar(1, AJUDAS.desligada) === 1);
const atrasada = (ajuda) => jogar((n, t) => { const antes = musica.notas[musica.notas.indexOf(n) - 1]; return t - n.inicio < 0.12 ? (antes ? antes.midi : null) : n.midi; }, {}, { ajuda });
teste('Entrada um pouco atrasada não derruba nada', atrasada('ligada').j.contas.Perfeito === atrasada('ligada').blocos.length);
teste('Falha curta da leitura não quebra a nota', (() => { const cortada = (ajuda) => jogar((n, t) => (Math.floor(t * 10) % 2 ? null : n.midi), {}, { ajuda }).j.contas.Perfeito; return cortada('ligada') > cortada('desligada'); })());
teste('Todo bloco é julgado uma vez só, com qualquer ajuda', Object.keys(AJUDAS).every((ajuda) => { const r = jogar((n) => n.midi, {}, { ajuda }); return r.saiu.length === r.blocos.length && new Set(r.saiu.map((x) => x.bloco)).size === r.blocos.length; }));

const turnos = jogar((n) => n.midi, { turnos: true });
const donos = turnos.blocos.map((b) => b.dono), deUm = donos.filter((d) => d === 0).length;
teste('Turnos: a vez alterna e só troca entre frases', donos.includes(1) && turnos.blocos.every((b, i) => !i || b.dono === turnos.blocos[i - 1].dono || b.frase !== turnos.blocos[i - 1].frase), donos.join(''));
teste('Turnos: cada um só é julgado na sua vez', turnos.saiu.length === deUm);
teste('Turnos: acertando tudo, os dois empatam mesmo com vezes diferentes', (() => {
  const f = fatoresJustos(turnos.blocos), [a, b] = [0, 1].map((l) => jogar((n) => n.midi, { turnos: true }, { lado: l, fator: f[l] }).j.pontos);
  return Math.abs(a - b) < 100;
})());
teste('Turnos: o trecho especial cai uma vez para cada um', new Set(turnos.blocos.filter((b) => b.especial).map((b) => b.dono)).size === 2);
teste('Turnos: avisa de quem é a vez e a troca', (() => { const troca = turnos.blocos.find((b) => b.dono === 1).inicio; return vezDe(turnos.blocos, troca - 1).proximo === 1 && vezDe(turnos.blocos, 0).dono === 0 && vezDe(turnos.blocos, 0).proximo === null && vezDe(turnos.blocos, 999) === null; })());
const nota = (inicio, dura) => ({ midi: 60, inicio, fim: inicio + dura, folga: 0.5 }), maiorVez = (blocos) => { let comeco = blocos[0].inicio, maior = 0; blocos.forEach((b, i) => { if (i && b.dono !== blocos[i - 1].dono) comeco = b.inicio; maior = Math.max(maior, b.fim - comeco); }); return maior; };
const comPausas = Array.from({ length: 80 }, (_, i) => nota(i * 0.5 + Math.floor(i / 9) * 0.4, 0.5)), semPausas = Array.from({ length: 80 }, (_, i) => nota(i * 0.5, 0.5));
teste('Turnos: frase longa é repartida numa pausa ou, sem pausa, na nota', maiorVez(montarBlocos({ frases: [{ notas: comPausas }] }, { turnos: true })) <= 11.6 && maiorVez(montarBlocos({ frases: [{ notas: semPausas }] }, { turnos: true })) <= 11.6, maiorVez(montarBlocos({ frases: [{ notas: comPausas }] }, { turnos: true })).toFixed(1) + ' s');
teste('Duração corta também dentro da frase longa', montarBlocos({ frases: [{ notas: semPausas }] }, { ate: 20 }).at(-1).fim <= 20.5);
teste('Trecho sem canto: conta o tempo e mostra o verso que vem', (() => {
  const n = (inicio, silaba) => ({ ...nota(inicio, 1), silaba }), a = [n(0, 'um '), n(1, 'dois ')], b = [n(12, 'três '), n(13, 'quatro '), n(20, 'cinco ')], m = { frases: [{ notas: a }, { notas: b }], notas: [...a, ...b] };
  return pausaNoCanto(m, 1.5) === null && pausaNoCanto(m, 4).falta === 8 && pausaNoCanto(m, 4).verso === 'três quatro cinco ' && pausaNoCanto(m, 11) === null && pausaNoCanto(m, 16).verso === 'cinco ' && pausaNoCanto(m, 30) === null && pausaNoCanto(m, 4, 10) === null;
})());
/** Os dois cantam juntos, um contra o outro. @returns {number[]} pontos */
function duelo(vozes, semente, ajuda) {
  const blocos = montarBlocos(musica), js = [0, 1].map((lado) => criarJogador({ nome: '', lado, ajuda })), falas = vozes.map((v, i) => vozFalsa(VOZES[v], semente + i * 50));
  for (let t = 0; t < musica.fim + 1; t += 1 / 60) { const n = M.notaEm(musica, t); js.forEach((j, i) => ouvirJogador(j, blocos, t, n ? falas[i](n, t) : null, js[1 - i].pontos)); }
  return js.map((j) => j.pontos);
}
const duelos = [['boa', 'media'], ['media', 'ruim']].flatMap((v) => Object.keys(AJUDAS).flatMap((ajuda) => Array.from({ length: 20 }, (_, s) => duelo(v, s, ajuda))));
teste('Quem está atrás enche o turbo mais rápido', (() => { const encher = (outro) => { const j = criarJogador({ nome: '' }); let n = 0; while (j.turboAte < 0) { julgarBloco(j, { inicio: n, fim: n, valendo: 1 }, 1, outro); n++; } return n; }; return encher(0) === 13 && encher(1) < 6; })());
teste('Mesmo com esse turbo, quem canta melhor ganha', duelos.filter(([a, b]) => a > b).length === duelos.length, duelos.filter(([a, b]) => a > b).length + ' de ' + duelos.length);

teste('Duração corta a música numa frase', montarBlocos(musica, { ate: 10 }).every((b) => b.frase < 4) && montarBlocos(musica, { ate: 10 }).length > 10);
teste('Notas curtas se juntam, e fala sem nota fica de fora', (() => { const nota = (inicio, semTom = false) => ({ midi: 60, inicio, fim: inicio + 0.15, semTom, folga: 0.5 }); const b = montarBlocos({ frases: [{ notas: [nota(0), nota(0.15), nota(0.3), nota(0.45), nota(1, true)] }, { notas: [nota(3, true)] }] }); return b.length === 2 && b[0].notas.length === 3; })());
teste('Música sem nota não dá bloco', montarBlocos({ frases: [{ notas: [{ semTom: true, inicio: 0, fim: 1 }] }] }).length === 0);
teste('Vencedor e empate', vencedor([{ pontos: 2 }, { pontos: 1 }]) === 0 && vencedor([{ pontos: 1 }, { pontos: 2 }]) === 1 && vencedor([{ pontos: 1 }, { pontos: 1 }]) === null);

const v = (midi, forca) => ({ midi, forca }), lado = { piso: 0.01, ganho: 1 };
teste('Vazamento: a mesma nota bem mais forte do outro lado não conta', vozDoDono(v(60, 0.02), v(60.2, 0.1), lado, lado, 2.5) === null);
teste('Vazamento: os dois na mesma nota, com força parecida, contam', vozDoDono(v(60, 0.08), v(60, 0.1), lado, lado, 2.5) === 60);
teste('Vazamento: nota diferente conta, mesmo com o outro mais forte', vozDoDono(v(64, 0.02), v(60, 0.1), lado, lado, 2.5) === 64);
teste('Abaixo do volume mínimo é silêncio', vozDoDono(v(60, 0.005), v(null, 0), lado, lado, 2.5) === null);
teste('Microfone mais baixo é igualado antes de comparar', vozDoDono(v(60, 0.03), v(60, 0.1), { piso: 0.01, ganho: 3 }, lado, 2.5) === 60);
const seno = (hz, forca = 0.2) => Float32Array.from({ length: 2048 }, (_, i) => forca * Math.sin(2 * Math.PI * hz * i / 48000));
teste('Canais iguais são reconhecidos, mesmo com volume diferente', canaisParecidos(seno(220), seno(220, 0.05)) > 0.99 && canaisParecidos(seno(220), seno(331)) < 0.2 && canaisParecidos(seno(220), new Float32Array(2048)) === null);
const copia = Array(20).fill(1);
teste('Mesmo som nos dois canais: decide pela proporção, não pelo vazamento', mesmoSom({ um: [0.1, 0.05], dois: [0.1, 0.05] }, copia) && !mesmoSom({ um: [0.1, 0.02], dois: [0.02, 0.1] }, copia) && !mesmoSom({ um: [0.1, 0.1], dois: [0.1, 0.1] }, Array(20).fill(0.3)));
const boa = calibrar({ sala: [0.005, 0.004], um: [0.1, 0.01], dois: [0.005, 0.05] });
teste('Teste de microfones: bom sinal não dá aviso e iguala os volumes', !boa.problemas.length && Math.abs(boa.ganhos[1] - 2) < 1e-9 && boa.pisos[0] >= 0.009 - 1e-9, JSON.stringify(boa));
teste('Teste de microfones: avisa voz fraca, vazamento e troca', calibrar({ sala: [0.08, 0.004], um: [0.1, 0.01], dois: [0.01, 0.1] }).problemas.length === 1 && calibrar({ sala: [0, 0], um: [0.1, 0.07], dois: [0.07, 0.1] }).problemas[0].includes('vazando') && calibrar({ sala: [0, 0], um: [0.05, 0.1], dois: [0.1, 0.05] }).problemas[0].includes('trocados'));
teste('Pista: nota fora da faixa é dobrada na oitava', (() => { const f = faixaDaPista([{ notas: [{ midi: 40, inicio: 0, fim: 1 }, { midi: 60, inicio: 1, fim: 9 }, { midi: 70, inicio: 9, fim: 19 }] }]); const m = dobrarNaFaixa(40, f); return m >= f.min && m <= f.max && (m - 40) % 12 === 0; })());

document.getElementById('total').textContent = `${certos} de ${todos} passaram.`;
