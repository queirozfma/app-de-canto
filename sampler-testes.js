// Testes do Sampler: corte, sequência, modos de tocar, WAV e MIDI, com sons criados pelo PC e resposta conhecida.
// sampler-testes.html roda tudo; sampler-testes.html#cortes roda só um grupo.
'use strict';
const Q = window.SamplerSom, C = window.SamplerCortes, S = window.Som, TAXA = Q.TAXA;
const resultados = [];
function teste(nome, passou, detalhe = '') { resultados.push({ nome, passou, detalhe }); }

const criarBuffer = (x) => { const b = new AudioBuffer({ numberOfChannels: 1, length: x.length, sampleRate: TAXA }); b.copyToChannel(x, 0); return b; };
const criarTom = (hz, segundos) => criarBuffer(Float32Array.from({ length: segundos * TAXA }, (_, i) => 0.5 * Math.sin(2 * Math.PI * hz * i / TAXA)));

// Dois compassos a 90 BPM: bumbo nas batidas pares, caixa nas ímpares e chimbal no resto, sobre um baixo contínuo.
const BPM = 90, BATIDA = 60 / BPM, GOLPES = [0, 0.75, 1, 1.5, 2, 2.75, 3, 3.5, 4, 4.5, 5, 5.75, 6, 6.5, 7, 7.5];
function criarLoop(volumeDoBaixo) {
  const x = Float32Array.from({ length: Math.round(8 * BATIDA * TAXA) }, (_, i) => volumeDoBaixo * Math.sin(2 * Math.PI * 55 * i / TAXA));
  let semente = 1;
  const chiado = () => { semente = semente * 16807 % 2147483647; return semente / 1073741823.5 - 1; };
  for (const batida of GOLPES) {
    const de = Math.round(batida * BATIDA * TAXA), peca = batida % 2 === 0 ? 'bumbo' : batida % 2 === 1 ? 'caixa' : 'chimbal', [volume, queda] = { bumbo: [0.7, 0.06], caixa: [0.5, 0.04], chimbal: [0.25, 0.015] }[peca];
    for (let i = 0; i < TAXA * 0.2 && de + i < x.length; i++) {
      const t = i / TAXA, onda = peca === 'bumbo' ? Math.sin(2 * Math.PI * (60 + 80 * Math.exp(-t / 0.02)) * t + 0.5) : chiado();
      x[de + i] += volume * Math.exp(-t / queda) * onda;
    }
  }
  return x;
}

async function testarCortes() {
  for (const baixo of [0, 0.08]) {
    const cortes = C.escolherCortes(await C.acharAtaques(criarBuffer(criarLoop(baixo))), 0, 8 * BATIDA, 100);
    const erros = GOLPES.map((b) => cortes.map((c) => c - b * BATIDA).sort((a, z) => Math.abs(a) - Math.abs(z))[0] * 1000);
    teste(`Ataques no lugar, com baixo em ${baixo}`, cortes.length === GOLPES.length && erros.every((e) => e <= 1 && e > -4), `${cortes.length} de ${GOLPES.length}; erro em ms (+ = atrasado): ${erros.map((e) => e.toFixed(1)).join(' ')}`);
  }
  const ataques = [{ hora: 1, salto: 1 }, { hora: 2, salto: 0.5 }, { hora: 3, salto: 0.05 }];
  teste('Sensibilidade: menos fica com os fortes', C.escolherCortes(ataques, 0, 4, 0).join() === '1' && C.escolherCortes(ataques, 0, 4, 50).join() === '1,2' && C.escolherCortes(ataques, 0, 4, 100).join() === '1,2,3');
  teste('Só corta entre o início e o fim', C.escolherCortes(ataques, 1.5, 2.5, 100).join() === '2');
  teste('Som em silêncio não tem ataque', (await C.acharAtaques(criarBuffer(new Float32Array(TAXA)))).length === 0);
  teste('Partes iguais', C.dividirIgual(1, 3, 4).join() === '1,1.5,2,2.5');
  const v = C.velocidadeDoTrecho(8 * BATIDA);
  teste('Velocidade do trecho: 2 compassos a 90', Math.abs(v.bpm - 90) < 1e-6 && v.compassos === 2 && C.velocidadeDoTrecho(1) === null);
}

function testarTempo() {
  const e = Q.encaixarNoTempo;
  teste('Encaixe em 1/16', e(1.11, 0.25, 50) === 1 && e(1.13, 0.25, 50) === 1.25 && e(1.13, 0, 50) === 1.13);
  teste('Balanço de 66% atrasa só o segundo de cada par', Math.abs(e(0.25, 0.25, 66) - 0.33) < 1e-9 && e(0.5, 0.25, 66) === 0.5 && Math.abs(e(0.75, 0.25, 66) - 0.83) < 1e-9);
  teste('Tercina ignora o balanço', Math.abs(e(0.3, 1 / 3, 70) - 1 / 3) < 1e-9);
  const pad = Q.novoPad('x', criarTom(100, 0.1)), tempo = { batidas: 4, grade: 0.25, balanco: 50 };
  const lista = Q.montarSequencia([{ pad: 0, bruto: 3.95, dur: 1 }, { pad: 0, bruto: 1.01, dur: 0.1 }, { pad: 0, bruto: 0.98, dur: 0.3 }, { pad: 1, bruto: 1, dur: 1 }, { pad: 0, bruto: 5, dur: 1 }], [pad], tempo);
  teste('Fim da volta vai para o começo; repetido, pad vazio e fora do tamanho saem', lista.map((g) => `${g.pos}/${g.dur}`).join() === '0/1,1/0.3', lista.map((g) => `${g.pos}/${g.dur}`).join());
}

async function gravarTocador(segundos, tocarNele) {
  const ctx = new OfflineAudioContext(1, segundos * TAXA, TAXA);
  tocarNele(Q.criarTocador(ctx, ctx.destination));
  return (await ctx.startRendering()).getChannelData(0);
}
const forca = (x, de, ate) => Math.sqrt(x.slice(de * TAXA, ate * TAXA).reduce((s, v) => s + v * v, 0) / ((ate - de) * TAXA));
async function testarModos() {
  const tom = criarTom(440, 1), mudo = criarBuffer(new Float32Array(TAXA)), pad = (ajustes, b = tom) => Q.novoPad('x', b, ajustes);
  let x = await gravarTocador(2, (t) => { t.tocar(1, pad({ grupo: 1 }), 0); t.tocar(2, pad({ grupo: 1 }, mudo), 0.5); });
  teste('Mesmo grupo: o último cala o outro', forca(x, 0.1, 0.4) > 0.3 && forca(x, 0.51, 0.9) < 1e-4);
  x = await gravarTocador(2, (t) => { t.tocar(1, pad({ grupo: 1 }), 0); t.tocar(2, pad({ grupo: 2 }, mudo), 0.5); });
  teste('Grupos diferentes não se calam', forca(x, 0.51, 0.9) > 0.3);
  x = await gravarTocador(2, (t) => { t.tocar(2, pad({ grupo: 1 }, mudo), 0.5); t.tocar(1, pad({ grupo: 1 }), 0); });
  teste('Grupo vale também quando o segundo foi agendado antes', forca(x, 0.51, 0.9) < 1e-4);
  x = await gravarTocador(1, (t) => t.calar(t.tocar(1, pad({}), 0.5), 0.1));
  teste('Agendado e parado antes de soar: silêncio total', x.every((v) => v === 0));
  x = await gravarTocador(2, (t) => t.tocar(1, pad({ modo: 'segurar' }), 0, 0.3));
  teste('Segurar: para ao soltar', forca(x, 0.05, 0.28) > 0.3 && forca(x, 0.31, 0.9) < 1e-4);
  x = await gravarTocador(2, (t) => t.tocar(1, pad({ modo: 'toque' }), 0, 0.3));
  teste('Um toque: segue até o fim', forca(x, 0.5, 0.9) > 0.3);
  x = await gravarTocador(2, (t) => t.tocar(1, pad({ modo: 'volta', fim: 0.25 }), 0, 1.5));
  teste('Em volta: repete até parar', forca(x, 1, 1.4) > 0.3 && forca(x, 1.52, 1.9) < 1e-4);
  x = await gravarTocador(1, (t) => t.tocar(1, pad({ tom: 12 }), 0));
  let voltas = 0;
  for (let i = 4801; i < 19201; i++) if (x[i - 1] <= 0 && x[i] > 0) voltas++;
  teste('Afinar 12 semitons dobra a frequência e reduz a duração à metade', Math.abs(voltas / 0.3 - 880) < 5 && forca(x, 0.51, 0.9) < 1e-4, `${(voltas / 0.3).toFixed(0)} Hz`);
  const rampa = criarBuffer(Float32Array.from({ length: TAXA }, (_, i) => i / TAXA));
  x = await gravarTocador(1, (t) => t.tocar(1, pad({ ini: 0.2, fim: 0.6, inverter: true }, rampa), 0));
  teste('Inverter toca só o trecho, de trás para frente', Math.abs(x[4800] - 0.5) < 0.01 && Math.abs(x[14400] - 0.3) < 0.01 && x[20000] === 0);
}

// Prova de ponta a ponta: cortar em 32, tocar os pedaços em ordem e gerar o WAV tem que devolver o som original.
async function testarSequencia() {
  const original = criarLoop(0.08), buffer = criarBuffer(original), cortes = C.dividirIgual(0, buffer.duration, 32), tempo = { batidas: 8, grade: 0.25, balanco: 50 };
  const pads = cortes.map((ini, k) => Q.novoPad('p' + k, buffer, { ini, fim: cortes[k + 1] ?? buffer.duration, grupo: 5 })), golpes = pads.map((_, k) => ({ pad: k, bruto: k * 0.25, dur: 0.25 }));
  const [x] = await Q.renderizarSequencia(Q.montarSequencia(golpes, pads, tempo), pads, 8, BPM), pedaco = x.length / 32;
  let pior = 0;
  for (let i = 0; i < x.length; i++) if (i % pedaco > 60 && i % pedaco < pedaco - 250) pior = Math.max(pior, Math.abs(x[i] - original[i])); // fora das emendas de poucos ms
  teste('Cortar e tocar em ordem devolve o som original', x.length === original.length && pior < 1e-3, `${x.length} de ${original.length} amostras; maior diferença ${pior.toExponential(1)}`);
  const longo = [Q.novoPad('longo', criarTom(440, 1.5))], [y] = await Q.renderizarSequencia([{ pad: 0, pos: 3, dur: 0.25 }], longo, 4, 120);
  teste('Fim de som longo entra no começo da volta', forca(y, 0, 0.9) > 0.3 && forca(y, 1.05, 1.45) < 1e-4);
}
async function testarSaidas() {
  const pads = Array.from({ length: 64 }, () => Q.novoPad('x', criarTom(100, 0.1))), golpes = [{ pad: 0, pos: 0, dur: 0.25 }, { pad: 2, pos: 1.5, dur: 0.25 }, { pad: 63, pos: 7.75, dur: 0.25 }];
  const notas = Q.notasDaSequencia(golpes, pads, 8, BPM);
  teste('MIDI: nota e tempo de cada pad', notas.map((n) => `${n.midi}@${(n.inicio / BATIDA).toFixed(2)}`).join() === '36@0.00,38@1.50,99@7.75');
  const texto = [...S.fazerMidi([{ nome: 'S', canal: 9, gm: 0, notas }], BPM)].map((b) => b.toString(16).padStart(2, '0')).join('');
  teste('MIDI: arquivo com 90 BPM e a primeira nota', texto.includes('ff51030a2c2b') && texto.includes('0099247f'));
  const alto = await Q.renderizarPad(Q.novoPad('x', criarTom(100, 0.5), { vol: 1.5, tom: -12 })), muito = await Q.renderizarPad(Q.novoPad('x', criarBuffer(new Float32Array(100).fill(1)), { vol: 1.5 }));
  teste('WAV do pad: volume, duração e sem estourar', alto[0].length === TAXA && Math.abs(Math.max(...alto[0]) - 0.75) < 0.01 && Math.max(...muito[0]) <= 0.981);
}
async function testarKits() {
  const ordem = Q.ordenarKit({ bumbo: [{ nome: 'b1' }, { nome: 'b2' }], caixa: [{ nome: 'c1' }], chimbal: [{ nome: 'h1' }] }).map((s) => s.nome).join();
  teste('Kit: bumbo, caixa e chimbal nos primeiros pads', ordem === 'b1,c1,h1,b2', ordem);
  const ruins = [];
  for (const { id } of window.LISTA_KITS) try { const { pads } = await Q.abrirKit(id); if (pads.length < 8 || pads.length > 16) ruins.push(`${id}: ${pads.length}`); } catch (e) { ruins.push(`${id}: ${e.message}`); }
  teste(`Os ${window.LISTA_KITS.length} kits abrem`, !ruins.length, ruins.join('; '));
}

async function testarProjetos() {
  const nomeDoBanco = 'canto-sampler-teste-' + Date.now(), guarda = window.SamplerGuardar.abrirGuarda(nomeDoBanco);
  const longo = criarTom(440, 1), curto = criarTom(200, 0.2), pads = new Array(64).fill(null);
  pads[0] = Q.novoPad('0 longo', longo, { ini: 0.1, fim: 0.4, tom: -3, inverter: true, grupo: 5 }); pads[1] = Q.novoPad('1 longo', longo, { modo: 'volta' }); pads[63] = Q.novoPad('curto', curto);
  const conteudo = { pads, golpes: [{ pad: 1, bruto: 1.013, dur: 0.5, desde: 9 }], corte: { nome: 'l', buffer: longo, ini: 0, fim: 1, marcas: [0, 0.5], tipo: 'iguais', mexido: false }, ajustes: { bpm: '93', grade: 'tercina' } };
  await guarda.guardar('um', conteudo);
  const volta = await guarda.abrir('um'), semBuffer = ({ buffer, ...resto }) => JSON.stringify(resto);
  teste('Projeto volta igual: pads, golpes, corte e ajustes', [0, 1, 63].every((i) => semBuffer(volta.pads[i]) === semBuffer(pads[i])) && volta.pads[2] === null && JSON.stringify(volta.golpes) === '[{"pad":1,"bruto":1.013,"dur":0.5}]' && semBuffer(volta.corte) === semBuffer(conteudo.corte) && volta.ajustes.bpm === '93');
  teste('Projeto volta com o som exato, uma vez só', volta.pads[0].buffer === volta.corte.buffer && volta.pads[0].buffer.getChannelData(0).every((v, i) => v === longo.getChannelData(0)[i]) && await guarda.contarSons() === 2);
  await guarda.guardar('dois', { ...volta, pads: [volta.pads[0]], corte: null });
  teste('Dois projetos dividem o mesmo som', await guarda.contarSons() === 2 && (await guarda.listar()).map((p) => `${p.nome} ${p.cheios}`).sort().join() === 'dois 1,um 3');
  await guarda.apagar('um');
  teste('Apagar um projeto só leva os sons que ninguém mais usa', await guarda.contarSons() === 1 && (await guarda.abrir('dois')).pads[0].nome === '0 longo' && await guarda.abrir('um') === null);
  await guarda.guardar('um', conteudo);
  teste('Som apagado do banco volta ao guardar de novo', (await guarda.abrir('um')).pads[63].buffer.length === curto.length);
  indexedDB.deleteDatabase(nomeDoBanco);
}

function mostrarResultado(r) {
  const li = document.createElement('li');
  li.textContent = `${r.passou ? 'Passou' : 'FALHOU'}: ${r.nome}${r.detalhe ? ' (' + r.detalhe + ')' : ''}`;
  if (!r.passou) li.className = 'falhou';
  document.getElementById('lista').append(li);
}
const GRUPOS = { cortes: testarCortes, tempo: testarTempo, modos: testarModos, sequencia: testarSequencia, saidas: testarSaidas, projetos: testarProjetos, kits: testarKits };
(async () => {
  try {
    for (const [nome, rodar] of Object.entries(GRUPOS)) if (!location.hash || location.hash === '#' + nome) await rodar();
  } catch (e) { teste('Os testes rodaram até o fim', false, e.stack); }
  resultados.forEach(mostrarResultado);
  document.getElementById('total').textContent = `${resultados.filter((r) => r.passou).length} de ${resultados.length} testes passaram.`;
})();
