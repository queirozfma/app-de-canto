// Testes da área Autotune. A voz de prova é criada pelo PC, com a nota certa e o erro conhecidos.
'use strict';
const A = window.Autotune, M = window.Motor, S = window.Som, TAXA = 48000;
const resultados = [];
function teste(nome, passou, detalhe = '') { const r = { nome, passou, detalhe }; resultados.push(r); mostrar(r); }
const f1 = (v) => (v === null || !Number.isFinite(v) ? String(v) : v.toFixed(1));

// Erro em cents contra a nota certa, no miolo de cada nota (fora da entrada e da saída).
function errosNoMiolo(midi, notas) {
  return notas.map((n) => {
    const miolo = midi.slice(Math.round((n.inicio + 0.12) / A.PASSO), Math.round((n.fim - 0.05) / A.PASSO)).filter((m) => m !== null);
    return miolo.length ? 100 * (M.mediana(miolo) - n.midi) : NaN;
  });
}
const erroMedio = (erros) => erros.reduce((a, e) => a + Math.abs(e), 0) / erros.length;
const piorErro = (erros) => Math.max(...erros.map(Math.abs));

// Milissegundos do começo da nota até a altura ficar a menos de 20 cents da certa por 30 ms.
function tempoAteANota(midi, nota) {
  const ini = Math.round(nota.inicio / A.PASSO), fim = Math.round(nota.fim / A.PASSO);
  for (let q = ini; q < fim - 2; q++) {
    if ([0, 1, 2].every((k) => midi[q + k] !== null && Math.abs(midi[q + k] - nota.midi) < 0.2)) return (q - ini) * A.PASSO * 1000;
  }
  return Infinity;
}

// Ajustes de 0 a 1 a partir de um preset, como a tela faz.
function ajustesDe(preset, bpm = 120) {
  const controles = Object.fromEntries(Object.entries(preset.controles).map(([k, v]) => [k, v / 100]));
  return { ...preset, ...controles, bpm };
}
const rms = (x) => Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length);
// Força de uma frequência só, para medir filtro e distorção.
function forcaEm(x, hz, taxa) {
  let re = 0, im = 0;
  for (let i = 0; i < x.length; i++) { const w = 2 * Math.PI * hz * i / taxa; re += x[i] * Math.cos(w); im += x[i] * Math.sin(w); }
  return 2 * Math.hypot(re, im) / x.length;
}

async function testarAfinacao(voz, exemplo) {
  const escala = A.escalaEscolhida('auto', voz.escalaAchada);
  teste('Descobre um tom com as notas da melodia', exemplo.notas.every((n) => escala.notas.has(n.midi % 12)), escala.nome);
  const antes = errosNoMiolo(voz.midi, exemplo.notas);
  teste('A voz de prova está mesmo desafinada', erroMedio(antes) > 25, `erro médio ${f1(erroMedio(antes))} cents, pior ${f1(piorErro(antes))}`);
  const lerPrincipal = async (forca, velocidade) => {
    const [som] = await A.cantarCamadas(voz, A.afinar(voz, { forca, velocidade }, escala), escala, [{}], `${forca} ${velocidade}`);
    return (await S.lerAlturas(som, TAXA)).midi;
  };
  const dura = await lerPrincipal(1, 1), depois = errosNoMiolo(dura, exemplo.notas), tempos = exemplo.notas.map((n) => tempoAteANota(dura, n));
  teste('Força 100: pior nota a menos de 10 cents da certa', piorErro(depois) < 10, `erro médio ${f1(erroMedio(depois))} cents, pior ${f1(piorErro(depois))}`);
  teste('Velocidade 100: chega na nota em até 80 ms', Math.max(...tempos) <= 80, `mediana ${f1(M.mediana(tempos))} ms, pior ${f1(Math.max(...tempos))} ms; a voz de prova escorrega por 50 ms`);
  const lenta = await lerPrincipal(1, 0.3), temposLentos = exemplo.notas.map((n) => tempoAteANota(lenta, n)).filter(Number.isFinite);
  teste('Velocidade 30 chega bem depois', M.mediana(temposLentos) > M.mediana(tempos) + 50, `mediana ${f1(M.mediana(temposLentos))} ms`);
  const zero = errosNoMiolo(await lerPrincipal(0, 1), exemplo.notas);
  teste('Força 0 não muda a altura', zero.every((e, i) => Math.abs(e - antes[i]) < 8), `diferença maior ${f1(Math.max(...zero.map((e, i) => Math.abs(e - antes[i]))))} cents`);
  const agudas = A.criarVozExemplo(TAXA, [[81, 0.6, 0.3, 'a'], [84, 0.6, -0.3, 'e']]), vozAguda = await A.prepararVoz(agudas.amostras, TAXA);
  const escalaDo = A.escalaEscolhida('0:maior', null), [som] = await A.cantarCamadas(vozAguda, A.afinar(vozAguda, { forca: 1, velocidade: 1 }, escalaDo), escalaDo, [{}], 'a');
  const erroAgudo = piorErro(errosNoMiolo((await S.lerAlturas(som, TAXA)).midi, agudas.notas));
  teste('Voz aguda também chega a menos de 10 cents', erroAgudo < 10, `pior ${f1(erroAgudo)} cents`);
}

function testarContas() {
  const doMaior = A.escalaEscolhida('0:maior', null);
  teste('Voz tremendo no meio de duas notas não fica trocando', new Set(A.notasCertas([60.9, 61.05, 60.95, 61.05, 60.95], doMaior, 0)).size === 1);
  teste('Nota nova depois do silêncio é escolhida do zero', A.notasCertas([60, null, 61.05], doMaior, 0)[2] === 62);
  teste('Robô usa uma nota só, a tônica', JSON.stringify(A.notaFixa([57, null, 63, 60], 9)) === '[57,null,57,57]', JSON.stringify(A.notaFixa([57, null, 63, 60], 9)));
  const lento = A.alturasAfinadas(new Array(100).fill(60.4), new Array(100).fill(60), 1, 0);
  teste('No lento, a altura vai chegando aos poucos', lento[0] > 60.35 && lento[25] < 60.2 && lento[25] > 60.1 && lento[99] < 60.02, `${lento[0].toFixed(2)}, ${lento[25].toFixed(2)}, ${lento[99].toFixed(2)}`);
  const cantadas = (erros) => erros.map((e, i) => ({ inicio: i, fim: i + 1, altura: 60 + i + e }));
  teste('Voz toda 0,3 acima: desconta. Erros para os dois lados: não desconta', A.desvioConfiavel(cantadas([0.3, 0.32, 0.28]), 0.3) === 0.3 && A.desvioConfiavel(cantadas([0.35, -0.35, 0.4, -0.3]), 0.48) === 0);
  let erro = '';
  try { A.escalaEscolhida('12:maior', null); } catch (e) { erro = e.message; }
  teste('Tom inválido dá erro que explica o que veio', erro.includes('12:maior'), erro);
  const forca = [...new Array(50).fill(1), ...new Array(20).fill(0), ...new Array(50).fill(1), ...new Array(50).fill(0), ...new Array(50).fill(1)];
  teste('Pausa de 0,2 s não corta a frase; a de 0,5 s corta', A.acharFrases(forca).length === 2);
  const curva = A.curvaDaSujeira(1);
  const baixa = new Float32Array(4800).map((_, i) => 0.05 * Math.sin(i / 10)), alta = baixa.map((v) => v * 8);
  teste('Antes e depois saem com o mesmo volume', Math.abs(A.maiorPico(A.igualarVolume(baixa, [alta, alta])) - 0.4) < 0.02 && A.maiorPico(A.igualarVolume(baixa, [baixa.map((v) => v * 40), alta])) <= A.TETO + 1e-6);
  teste('Sujeira não passa de 1', Math.max(...curva) <= 1 && Math.min(...curva) >= -1);
}

async function testarPresets(voz) {
  const escala = A.escalaEscolhida('auto', voz.escalaAchada);
  for (const [id, preset] of Object.entries(A.PRESETS)) {
    const inicio = performance.now(), { canais } = await A.produzirVoz(voz, ajustesDe(preset), escala);
    const pico = Math.max(...canais.map(A.maiorPico)), ok = canais.every((c) => c.every(Number.isFinite));
    const cheio = canais[0].reduce((n, v) => n + (Math.abs(v) >= 0.999), 0), fim = Math.max(...canais.map((c) => A.maiorPico(c.slice(-480))));
    teste(`${preset.nome} (${id}): não estoura e termina em silêncio`, ok && pico <= A.TETO + 1e-6 && !cheio && fim < 0.02 && rms(canais[0]) > 0.02,
      `pico ${(20 * Math.log10(pico)).toFixed(2)} dB, média ${(20 * Math.log10(rms(canais[0]))).toFixed(1)} dB, fim ${fim.toFixed(4)}; ${Math.round(performance.now() - inicio)} ms de conta`);
  }
  const tudo = Object.fromEntries(['forca', 'velocidade', 'dobra', 'harmonia', 'sujeira', 'eco', 'espaco'].map((k) => [k, 1]));
  const { canais } = await A.produzirVoz(voz, { ...A.PRESETS.coro, ...tudo, bpm: 60 }, escala);
  teste('Tudo no máximo: não estoura', Math.max(...canais.map(A.maiorPico)) <= A.TETO + 1e-6);
}

async function testarEfeitos() {
  const secos = { sujeira: 0, eco: 0, espaco: 0, tempoDoEco: 0.5, telefone: 'nao' };
  const clique = new Float32Array(TAXA / 2).map((_, i) => (i < 480 ? 0.5 * Math.sin(2 * Math.PI * 1000 * i / TAXA) : 0));
  const comEco = await A.aplicarEfeitos([{ som: clique, volume: 1 }], TAXA, { ...secos, eco: 1, tempoDoEco: 0.375 }, []);
  const comeco = (x, de, ate) => { for (let i = Math.round(de * TAXA); i < ate * TAXA; i++) if (Math.abs(x[i]) > 0.02) return i / TAXA; return null; };
  const direta = comeco(comEco[0], 0, 0.2), primeira = comeco(comEco[0], 0.2, 0.6), segunda = comeco(comEco[1], 0.5, 1);
  teste('Eco cai no tempo: esquerda em 0,375 s, direita em 0,750 s', Math.abs(primeira - 0.375) < 0.003 && Math.abs(segunda - 0.75) < 0.003, `${primeira} s e ${segunda} s`);
  teste('A voz sai no mesmo instante em que entrou', direta < 0.002, `${(1000 * direta).toFixed(1)} ms de diferença`);
  const mistura = new Float32Array(TAXA).map((_, i) => 0.2 * (Math.sin(2 * Math.PI * 150 * i / TAXA) + Math.sin(2 * Math.PI * 1500 * i / TAXA) + Math.sin(2 * Math.PI * 6000 * i / TAXA)));
  const [fone] = await A.aplicarEfeitos([{ som: mistura, volume: 1 }], TAXA, { ...secos, telefone: 'toda' }, []);
  const [g, m, a] = [150, 1500, 6000].map((hz) => forcaEm(fone.slice(9600, 38400), hz, TAXA));
  teste('Telefone tira grave e agudo', g < m * 0.05 && a < m * 0.1, `150 Hz ${(20 * Math.log10(g / m)).toFixed(0)} dB, 6000 Hz ${(20 * Math.log10(a / m)).toFixed(0)} dB em relação a 1500 Hz`);
  const puro = new Float32Array(TAXA).map((_, i) => 0.5 * Math.sin(2 * Math.PI * 300 * i / TAXA));
  const terceiro = async (sujeira) => { const [x] = await A.aplicarEfeitos([{ som: puro, volume: 1 }], TAXA, { ...secos, sujeira }, []); return forcaEm(x.slice(9600, 38400), 900, TAXA) / forcaEm(x.slice(9600, 38400), 300, TAXA); };
  const [limpo, sujo] = [await terceiro(0), await terceiro(1)];
  teste('Sujeira cria harmônicos', sujo > 0.08 && sujo > 4 * limpo, `terceiro harmônico: ${(100 * limpo).toFixed(1)}% sem, ${(100 * sujo).toFixed(1)}% com`);
  const silencio = await A.prepararVoz(new Float32Array(TAXA), TAXA);
  const { canais } = await A.produzirVoz(silencio, ajustesDe(A.PRESETS.doidao), A.escalaEscolhida('auto', silencio.escalaAchada));
  teste('Silêncio continua silêncio, sem erro', canais.every((c) => c.every((v) => Math.abs(v) < 1e-3)));
}

function mostrar(r) {
  const li = document.createElement('li');
  li.textContent = `${r.passou ? 'Passou' : 'FALHOU'}: ${r.nome}${r.detalhe ? ' (' + r.detalhe + ')' : ''}`;
  if (!r.passou) li.className = 'falhou';
  document.getElementById('lista').append(li);
}

// autotune-testes.html roda tudo; autotune-testes.html#presets roda só um grupo, para dividir quando o PC está ocupado.
const GRUPOS = { contas: testarContas, afinacao: testarAfinacao, presets: testarPresets, efeitos: testarEfeitos };
(async () => {
  try {
    const pedido = location.hash.slice(1), exemplo = A.criarVozExemplo(TAXA), voz = await A.prepararVoz(exemplo.amostras, TAXA);
    for (const [nome, rodar] of Object.entries(GRUPOS)) if (!pedido || pedido === nome) await rodar(voz, exemplo);
  } catch (e) { teste('Os testes rodaram até o fim', false, e.stack); }
  document.getElementById('total').textContent = `${resultados.filter((r) => r.passou).length} de ${resultados.length} testes passaram.`;
})();