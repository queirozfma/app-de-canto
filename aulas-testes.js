// Testes das contas das Aulas. Abrir aulas-testes.html: cada linha diz se passou. Os sons têm erros de propósito e resposta conhecida.
(async () => {
  'use strict';
  const M = window.Motor, S = window.Som, { Notacao: N, Diagnostico: D, Ouvido } = window.Aulas;
  const TAXA = 48000;
  let certos = 0, todos = 0;
  function teste(nome, passou, detalhe = '') {
    const li = document.createElement('li');
    li.className = passou ? 'passou' : 'falhou';
    li.textContent = `${passou ? 'ok' : 'FALHOU'} · ${nome}${detalhe ? ' · ' + detalhe : ''}`;
    document.getElementById('lista').append(li);
    todos++; if (passou) certos++;
  }
  const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const FLAUTA = N.INSTRUMENTOS.flauta;

  // ---------- Escrita ----------
  const nomes = (midis, q) => midis.map((m) => N.nomeNota(m, q)).join(' ');
  teste('Fá maior usa Si bemol', nomes([65, 70], -1) === 'Fá Si♭', nomes([65, 70], -1));
  teste('Lá maior usa Dó, Fá e Sol sustenidos', nomes([61, 66, 68], 3) === 'Dó♯ Fá♯ Sol♯', nomes([61, 66, 68], 3));
  teste('Dó menor usa Mi, Lá e Si bemóis', nomes([63, 68, 70], N.armadura({ tom: 0, menor: true })) === 'Mi♭ Lá♭ Si♭');
  teste('Lá menor com sensível: Sol sustenido', N.nomeNota(68, 0) === 'Sol♯');
  teste('Dó bemol fica na oitava de cima', N.grafar(71, -6).passo === 42 && N.grafar(71, -6).letra === 'C', JSON.stringify(N.grafar(71, -6)));
  teste('Dó central é a primeira linha suplementar', N.grafar(60, 0).passo === 35);
  teste('Armadura: Dó maior no sax alto vira Lá maior', N.armadura({ tom: 0, menor: false }, 9) === 3 && N.nomeTom({ tom: 0, menor: false }, 9) === 'Lá maior');
  teste('Armadura: Dó menor no clarinete vira Ré menor', N.armadura({ tom: 0, menor: true }, 2) === -1 && N.nomeTom({ tom: 0, menor: true }, 2) === 'Ré menor');
  teste('Cifra de Mi♭ em Si♭ vira F', N.cifra(6, -3, 0) === 'E♭' && N.cifra(6, -1, 2) === 'F');
  teste('Todo instrumento tem alcance de oitava ou mais e clave conhecida', Object.values(N.INSTRUMENTOS).every((i) => i.agudo - i.grave >= 12 && ['sol', 'fa'].includes(i.clave)));

  const resumo = (c) => c.map((f) => (f.nota === null ? 'p' : 'n') + f.dur + (f.liga ? '~' : '')).join(' ');
  teste('Nota que passa do compasso vira ligada', igual(N.figuras([{ ini: 12, fim: 20 }], 2).map(resumo), ['p8 p4 n4~', 'n4 p4 p8']), JSON.stringify(N.figuras([{ ini: 12, fim: 20 }], 2).map(resumo)));
  teste('Síncope não esconde o meio do compasso', resumo(N.figuras([{ ini: 6, fim: 10 }], 1)[0]) === 'p4 p2 n2~ n2 p2 p4', resumo(N.figuras([{ ini: 6, fim: 10 }], 1)[0]));
  let soma = true;
  for (let ini = 0; ini < 32; ini++) for (let fim = ini + 1; fim <= 32; fim++) soma = soma && N.figuras([{ ini, fim }], 2).every((c) => c.reduce((s, f) => s + f.dur, 0) === 16);
  teste('Todo compasso fecha com 16 semicolcheias', soma);
  teste('Colcheias do mesmo tempo ficam unidas', igual(N.grupos(N.figuras([0, 2, 4, 6].map((ini) => ({ ini, fim: ini + 2 })), 1)[0]).map((g) => g.length), [2, 2]));

  const mapa = N.criarMapa({ batidas: [0.5, 1, 1.52, 2, 2.5, 3, 3.5, 4, 4.5], fase: 1 });
  teste('Semicolcheia vira segundo e volta', [0, 3, 7.5, 20, 33].every((sc) => Math.abs(mapa.scDe(mapa.segundoDe(sc)) - sc) < 1e-6) && mapa.segundoDe(6) === 1.26 && mapa.total === 2);
  const cabidas = N.caberNoInstrumento([{ midi: 48 }, { midi: 60 }, { midi: 40 }], [48, 50, 52], FLAUTA);
  teste('Voz grave sobe oitavas inteiras e cabe na flauta', cabidas.notas.every((n, i) => n.midi >= 62 && n.midi <= 88 && (n.midi - [48, 60, 40][i]) % 12 === 0), JSON.stringify(cabidas));

  // ---------- Diagnóstico da melodia, com som ----------
  // Flauta de mentira: onda com harmônicos, vibrato leve e um pouco de ar. erro: { cents, atraso, muda, fim }.
  const ESCALA = [74, 76, 78, 79, 81, 79, 78, 76, 74, 81, 86, 81];
  const alvos = ESCALA.map((midi, i) => ({ midi, inicio: i * 0.5, fim: i * 0.5 + 0.5 }));
  function tocarErrado(erros) {
    const x = new Float32Array(TAXA * 7);
    let semente = 5;
    const ar = () => { semente = (semente * 16807) % 2147483647; return semente / 1073741823.5 - 1; };
    for (let i = 0; i < x.length; i++) x[i] = ar() * 0.0008;
    alvos.forEach((a, i) => {
      const e = erros[i] || {};
      if (e.muda) return;
      const ini = a.inicio + 0.25 + (e.atraso || 0), cedo = Math.min(0, (erros[i + 1] || {}).atraso || 0), // a flauta larga uma nota antes de tocar a outra
        dura = a.fim - a.inicio - 0.04 + cedo - (e.atraso || 0), hz = M.midiParaHz(a.midi + (e.cents || 0) / 100);
      let fase = 0;
      for (let k = 0; k < dura * TAXA; k++) {
        const t = k / TAXA, forca = Math.min(1, t / 0.02, (dura - t) / 0.02) * 0.2;
        fase += 2 * Math.PI * hz * (1 + 0.004 * Math.sin(2 * Math.PI * 5 * t)) / TAXA;
        x[Math.round(ini * TAXA) + k] += forca * (Math.sin(fase) + 0.3 * Math.sin(2 * fase) + 0.1 * Math.sin(3 * fase) + 0.03 * ar());
      }
    });
    return x;
  }
  async function corrigir(x) {
    const lidas = await S.lerAlturas(x, TAXA, N.faixaDoDetector(FLAUTA)), tocadas = S.cortarNotas(lidas).notas.map((n) => ({ ...n, inicio: n.inicio - 0.25, fim: n.fim - 0.25 }));
    return D.compararMelodia(alvos, tocadas, lidas.midi.slice(25));
  }
  const limpo = await corrigir(tocarErrado({}));
  teste('Tudo certo: nenhuma falsa acusação', limpo.resumo.certas === 12 && limpo.resumo.noTempo === 12, JSON.stringify(limpo.resumo));
  const vies = Math.max(...limpo.notas.map((n) => Math.abs(n.atraso || 0)));
  teste('Nota no tempo é medida com erro de até 25 ms', vies <= 0.025, Math.round(vies * 1000) + ' ms');

  const ERROS = { 1: { cents: 40 }, 3: { cents: -40 }, 4: { cents: 100 }, 6: { atraso: 0.12 }, 8: { atraso: -0.12 }, 10: { muda: true } };
  const { notas, resumo: r } = await corrigir(tocarErrado(ERROS));
  teste('40 centésimos acima aparece como alta', notas[1].altura === 'desafinada' && Math.abs(notas[1].cents - 40) <= 8, notas[1].cents + '');
  teste('40 centésimos abaixo aparece como baixa', notas[3].altura === 'desafinada' && Math.abs(notas[3].cents + 40) <= 8, notas[3].cents + '');
  teste('Um semitom acima é nota trocada', notas[4].altura === 'outra' && notas[4].tocada === ESCALA[4] + 1, JSON.stringify(notas[4]));
  teste('120 ms depois é atrasada', notas[6].tempo === 'atrasado' && Math.abs(notas[6].atraso - 0.12) < 0.03, Math.round(notas[6].atraso * 1000) + ' ms');
  teste('120 ms antes é adiantada', notas[8].tempo === 'adiantado' && Math.abs(notas[8].atraso + 0.12) < 0.03, Math.round(notas[8].atraso * 1000) + ' ms');
  teste('Nota não tocada aparece como falta', notas[10].altura === 'faltou');
  const inocentes = [0, 2, 5, 7, 9, 11].filter((i) => notas[i].altura !== 'certa' || notas[i].tempo !== 'certo');
  teste('As outras seis continuam certas', inocentes.length === 0, JSON.stringify(r));
  const grave = await corrigir(tocarErrado(Object.fromEntries(ESCALA.map((_, i) => [i, { cents: -1200 }]))));
  teste('Uma oitava abaixo vale como certa', grave.resumo.certas === 12, JSON.stringify(grave.resumo));
  const alto = await corrigir(tocarErrado(Object.fromEntries(ESCALA.map((_, i) => [i, { cents: 20 }]))));
  teste('Instrumento 20 centésimos alto: diz para afinar', Math.abs(alto.resumo.afinacaoGeral - 20) <= 5 && /Tudo alto/.test(D.indicarMelodia(alto.resumo, { familia: 'flauta', tom: 'Ré maior', escala: '' })[0].titulo), alto.resumo.afinacaoGeral + '');

  const DUAS = [{ midi: 74, inicio: 0, fim: 0.5 }, { midi: 74, inicio: 0.5, fim: 1 }];
  const emendada = D.compararMelodia(DUAS, [{ altura: 74.02, inicio: 0, fim: 0.98 }], new Array(100).fill(74.02));
  teste('Nota repetida sem ataque novo é emendada, não falta', emendada.notas[1].tempo === 'emendada' && emendada.notas[1].altura === 'certa');
  teste('Silêncio: tudo faltou', D.compararMelodia(DUAS, [], new Array(100).fill(null)).resumo.faltaram === 2);

  // ---------- Diagnóstico do ritmo, com som ----------
  const horas = Array.from({ length: 16 }, (_, i) => i * 0.5);
  function palmas(tempos) {
    const x = new Float32Array(TAXA * 9);
    let semente = 9;
    for (const t of tempos) for (let k = 0; k < TAXA * 0.06; k++) { semente = (semente * 16807) % 2147483647; x[Math.round((t + 0.25) * TAXA) + k] += 0.5 * (semente / 1073741823.5 - 1) * Math.exp(-k / (TAXA * 0.012)); }
    return S.acharBatidas(x, TAXA).map((g) => g.inicio - 0.25);
  }
  const certinho = D.compararRitmo(horas, palmas(horas));
  teste('Palmas certas: 16 de 16', certinho.resumo.certas === 16 && Math.abs(certinho.resumo.atrasoGeral) < 0.012, JSON.stringify(certinho.resumo));
  const tortas = horas.map((h, i) => h + (i === 3 ? 0.08 : i === 7 ? -0.08 : 0)).filter((_, i) => i !== 11).concat(2.25);
  const torto = D.compararRitmo(horas, palmas(tortas.sort((a, b) => a - b)));
  teste('80 ms depois, 80 ms antes, uma falta e uma a mais', torto.batidas[3].tempo === 'atrasado' && torto.batidas[7].tempo === 'adiantado' && torto.batidas[11].tempo === 'faltou' && torto.resumo.sobraram === 1 && torto.resumo.certas === 13, JSON.stringify(torto.resumo));
  const correndo = D.compararRitmo(horas, horas.map((h) => h * 0.985));
  teste('Quem acelera ouve que acelerou', D.indicarRitmo(correndo.resumo)[0].titulo === 'Foi acelerando', Math.round(correndo.resumo.corrida * 1000) + ' ms');
  const constante = D.compararRitmo(horas, horas.map((h) => h + 0.035));
  teste('Regular mas 35 ms atrasado', /Tudo atrasado, uns 35 ms/.test(D.indicarRitmo(constante.resumo)[0].titulo), D.indicarRitmo(constante.resumo)[0].titulo);

  teste('Três palmas fora em 16 não é "firme no tempo"', D.indicarRitmo(torto.resumo)[0].titulo === 'Quase lá', D.indicarRitmo(torto.resumo)[0].titulo);

  // ---------- Indicações e treino de ouvido ----------
  const base = { total: 20, certas: 20, desafinadas: 0, outras: 0, faltaram: 0, emendadas: 0, noTempo: 20, adiantadas: 0, atrasadas: 0, errosEmSalto: 0, afinacaoGeral: 0 };
  const dica = (muda) => D.indicarMelodia({ ...base, ...muda }, { familia: 'flauta', tom: 'Ré maior', escala: 'Ré Mi' })[0];
  teste('Erros em graus vizinhos: escala', /Escala de Ré maior/.test(dica({ outras: 5 }).texto));
  teste('Erros em saltos: arpejos', /Arpejos/.test(dica({ outras: 5, errosEmSalto: 4 }).texto));
  teste('Afinação solta: notas longas', /Notas longas/.test(dica({ desafinadas: 8 }).texto));
  teste('Poucos erros soltos não viram "trecho seguro"', dica({ certas: 17, outras: 1, faltaram: 1, desafinadas: 1 }).titulo === 'Quase lá' && dica({}).titulo === 'Trecho seguro');
  teste('Pior compasso é o que tem mais erros', D.piorCompasso([{ altura: 'certa', tempo: 'certo' }, { altura: 'outra', tempo: 'certo' }, { altura: 'certa', tempo: 'atrasado' }], [{ ini: 0 }, { ini: 20 }, { ini: 40 }]) === 1);
  const contexto = { acordes: Ouvido.acordesParaTreino([0, 0, 0], { tom: 0, menor: false }), quintas: 0 };
  let coerente = contexto.acordes.length === 3;
  for (let i = 0; i < 400; i++) {
    const q = Ouvido.sortear(i % 4, contexto), [a, b] = q.sons, d = b ? b[0] - a[0] : 0;
    const esperada = [d > 0 ? 'Subiu' : 'Desceu', a[1] - a[0] === 4 ? 'Maior' : 'Menor', { 2: '2ª maior', 4: '3ª maior', 7: '5ª justa', 12: 'oitava' }[d], b && N.cifra(2 * (b[0] % 12) + Number(b[1] - b[0] === 3), 0)][i % 4];
    coerente = coerente && q.opcoes[q.certa] === esperada && (i % 4 !== 3 || a[0] !== b[0]);
  }
  teste('400 perguntas do treino de ouvido com a resposta que o som tem', coerente);

  document.getElementById('total').textContent = `${certos} de ${todos} passaram`;
})().catch((e) => { document.getElementById('lista').innerHTML += '<li class="falhou"></li>'; document.getElementById('lista').lastChild.textContent = 'FALHOU · os testes pararam: ' + e.stack; document.getElementById('total').textContent = 'parou com erro'; });
