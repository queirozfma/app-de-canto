// Contas de escrita musical das Aulas: instrumento, tom, nome das notas, figuras, compassos e cifra.
// Usa motor.js. Não mexe na tela nem no som, para poder ser testado sozinho (aulas-testes.html).
// "sc" é semicolcheia contada desde o primeiro pulso da música. Compassos são sempre 4/4, com 16 semicolcheias.
window.Aulas = window.Aulas || {};
window.Aulas.Notacao = (() => {
  'use strict';
  const M = window.Motor;
  const SC = 16;
  const resto7 = (n) => ((n % 7) + 7) % 7;

  // escrita: semitons entre o som e a nota no papel. grave e agudo: som real confortável para quem está começando.
  const INSTRUMENTOS = {
    flauta: { nome: 'Flauta', familia: 'flauta', clave: 'sol', escrita: 0, grave: 62, agudo: 88, som: 'flauta' },
    pife: { nome: 'Pife (lido em Dó)', familia: 'flauta', clave: 'sol', escrita: 0, grave: 67, agudo: 91, som: 'flauta' },
    clarinete: { nome: 'Clarinete em Si♭', familia: 'sopro', clave: 'sol', escrita: 2, grave: 52, agudo: 79, som: 'orgao' },
    trompete: { nome: 'Trompete em Si♭', familia: 'sopro', clave: 'sol', escrita: 2, grave: 55, agudo: 77, som: 'orgao' },
    saxAlto: { nome: 'Sax alto em Mi♭', familia: 'sopro', clave: 'sol', escrita: 9, grave: 51, agudo: 78, som: 'orgao' },
    saxTenor: { nome: 'Sax tenor em Si♭', familia: 'sopro', clave: 'sol', escrita: 14, grave: 46, agudo: 73, som: 'orgao' },
    saxBaritono: { nome: 'Sax barítono em Mi♭', familia: 'sopro', clave: 'sol', escrita: 21, grave: 39, agudo: 66, som: 'orgao' },
    trombone: { nome: 'Trombone', familia: 'sopro', clave: 'fa', escrita: 0, grave: 41, agudo: 65, som: 'orgao' },
    violino: { nome: 'Violino', familia: 'corda', clave: 'sol', escrita: 0, grave: 55, agudo: 86, som: 'cordas' },
    violoncelo: { nome: 'Violoncelo', familia: 'corda', clave: 'fa', escrita: 0, grave: 38, agudo: 64, som: 'cordas' },
    violao: { nome: 'Violão ou guitarra', familia: 'corda', clave: 'sol', escrita: 12, grave: 45, agudo: 76, som: 'violao' },
    teclado: { nome: 'Teclado', familia: 'tecla', clave: 'sol', escrita: 0, grave: 57, agudo: 84, som: 'piano' },
    vozAguda: { nome: 'Voz aguda', familia: 'voz', clave: 'sol', escrita: 0, grave: 58, agudo: 77, som: 'flauta' },
    vozGrave: { nome: 'Voz grave', familia: 'voz', clave: 'fa', escrita: 0, grave: 43, agudo: 64, som: 'flauta' },
  };

  /** Alcance em Hz para o detector de notas: uma oitava de folga, porque muita gente toca noutra oitava.
   * @param {{grave: number, agudo: number}} inst */
  function faixaDoDetector(inst) {
    return { min: Math.max(65, M.midiParaHz(inst.grave - 12)), max: Math.min(4200, M.midiParaHz(inst.agudo + 12)) };
  }

  // ---------- Tempo e compassos ----------
  /** Liga semicolcheias a segundos pelas batidas da gravação, que nunca são totalmente regulares.
   * @param {{batidas: number[], fase: number}} estudo */
  function criarMapa(estudo) {
    const { batidas, fase } = estudo, ultimo = batidas.length - 1;
    const passo = (i) => batidas[Math.min(ultimo, i + 1)] - batidas[Math.min(ultimo - 1, i)];
    const segundoDe = (sc) => {
      const i = Math.max(0, Math.min(ultimo - 1, Math.floor(sc / 4)));
      return batidas[i] + (sc / 4 - i) * passo(i);
    };
    const scDe = (segundo) => {
      let a = 0, b = ultimo - 1;
      while (a < b) { const m = (a + b + 1) >> 1; if (batidas[m] <= segundo) a = m; else b = m - 1; }
      return 4 * (a + (segundo - batidas[a]) / passo(a));
    };
    return { segundoDe, scDe, total: Math.floor((batidas.length - fase) / 4), inicioDe: (compasso) => 4 * fase + SC * compasso };
  }

  /** Notas que começam dentro do trecho, com o tempo contado a partir do começo dele.
   * @returns {{ini: number, fim: number, midi: number}[]} */
  function notasDoTrecho(estudo, mapa, de, ate) {
    const zero = mapa.inicioDe(de), fim = mapa.inicioDe(ate + 1);
    return estudo.melodia.filter(([a]) => a >= zero && a < fim).map(([a, b, midi]) => ({ ini: a - zero, fim: Math.min(b, fim) - zero, midi }));
  }

  /** Muda a melodia de oitava para caber no instrumento. O deslocamento sai da música inteira, para não variar entre trechos. */
  function caberNoInstrumento(notas, todas, inst) {
    const meio = M.mediana(todas.length ? todas : [60]), alvo = (inst.grave + inst.agudo) / 2, desloca = 12 * Math.round((alvo - meio) / 12);
    let dobradas = 0;
    const prontas = notas.map((n) => {
      let midi = n.midi + desloca;
      while (midi < inst.grave) midi += 12;
      while (midi > inst.agudo) midi -= 12;
      if (midi !== n.midi + desloca) dobradas++;
      return { ...n, midi };
    });
    return { notas: prontas, desloca, dobradas };
  }

  // ---------- Tom e nome das notas ----------
  // Posição na linha das quintas: ... Fá -1, Dó 0, Sol 1, Ré 2 ... Diz o nome certo de cada nota no tom.
  const QUINTAS_DO_MAIOR = [0, -5, 2, -3, 4, -1, 6, 1, -4, 3, -2, 5];
  const LETRAS = [['F', 3], ['C', 0], ['G', 4], ['D', 1], ['A', 5], ['E', 2], ['B', 6]];
  const NOME_PT = { C: 'Dó', D: 'Ré', E: 'Mi', F: 'Fá', G: 'Sol', A: 'Lá', B: 'Si' };
  const SINAL = { '-2': '♭♭', '-1': '♭', 0: '', 1: '♯', 2: '♯♯' };

  /** Tom da música pelas notas da melodia e pelos acordes. É estimativa. */
  function acharTom(estudo) {
    const croma = new Array(12).fill(0);
    for (const [a, b, midi] of estudo.melodia) croma[M.resto12(midi)] += b - a;
    for (const acorde of estudo.acordes) for (const nota of notasDoAcorde(acorde)) croma[M.resto12(nota)] += 2;
    const { tom, menor } = M.escolherEscala(croma);
    return { tom, menor };
  }
  /** Quantidade de sustenidos (positivo) ou bemóis (negativo) na armadura. */
  const armadura = ({ tom, menor }, escrita = 0) => QUINTAS_DO_MAIOR[M.resto12(tom + escrita + (menor ? 3 : 0))];

  /** @returns {{letra: string, acidente: number, passo: number}} passo conta as linhas e espaços: Dó 0 (oitava -1) = 0. */
  function grafar(midi, quintas) {
    const pc = M.resto12(midi);
    let k = 0;
    for (let q = quintas - 3; q < quintas + 9; q++) if (M.resto12(q * 7) === pc) k = q;
    const [letra, grau] = LETRAS[resto7(k + 1)], acidente = Math.floor((k + 1) / 7);
    const natural = midi - acidente;
    return { letra, acidente, passo: Math.floor(natural / 12) * 7 + grau };
  }
  const nomeNota = (midi, quintas) => { const g = grafar(midi, quintas); return NOME_PT[g.letra] + SINAL[g.acidente]; };
  const nomeTom = ({ tom, menor }, escrita = 0) => nomeNota(60 + tom + escrita, armadura({ tom, menor }, escrita)) + (menor ? ' menor' : ' maior');

  // ---------- Acordes ----------
  // O estudo guarda cada acorde como 2 * nota + menor.
  const notasDoAcorde = (acorde) => { const raiz = acorde >> 1; return [raiz, raiz + (acorde % 2 ? 3 : 4), raiz + 7]; };
  function cifra(acorde, quintas, escrita = 0) {
    const g = grafar(60 + (acorde >> 1) + escrita, quintas);
    return g.letra + SINAL[g.acidente] + (acorde % 2 ? 'm' : '');
  }
  /** Acordes de um compasso, só quando mudam. @returns {{tempo: number, acorde: number}[]} */
  function acordesDoCompasso(estudo, compasso) {
    const zero = estudo.fase + 4 * compasso, lista = [];
    for (let tempo = 0; tempo < 4; tempo++) {
      const acorde = estudo.acordes[zero + tempo];
      if (acorde !== undefined && (!lista.length || lista[lista.length - 1].acorde !== acorde)) lista.push({ tempo, acorde });
    }
    return lista;
  }

  // ---------- Figuras ----------
  // Uma figura só vale se deixa claro onde estão os tempos. Senão, vira duas ligadas.
  const cabeNota = (pos, dur) => ({ 16: pos === 0, 12: pos % 4 === 0 && pos <= 4, 8: pos % 4 === 0, 6: pos % 8 === 0, 4: pos % 2 === 0 && pos !== 6, 3: pos % 4 <= 1, 2: pos % 4 <= 2, 1: true }[dur]);
  const cabePausa = (pos, dur) => ({ 16: pos === 0, 8: pos % 8 === 0, 4: pos % 4 === 0, 2: pos % 2 === 0, 1: true }[dur]);
  function dividir(pos, tamanho, cabe) {
    const partes = [];
    while (tamanho > 0) {
      const dur = [16, 12, 8, 6, 4, 3, 2, 1].find((d) => d <= tamanho && cabe(pos, d));
      partes.push({ pos, dur });
      pos += dur; tamanho -= dur;
    }
    return partes;
  }

  /** Reparte as notas do trecho em figuras, compasso por compasso.
   * @param {{ini: number, fim: number}[]} notas em ordem, sem uma por cima da outra
   * @returns {{pos: number, dur: number, nota: number|null, liga: boolean}[][]} liga: continua na próxima figura */
  function figuras(notas, compassos) {
    const prontas = Array.from({ length: compassos }, () => []);
    const por = (ini, fim, nota) => {
      for (let a = ini; a < fim;) {
        const c = Math.floor(a / SC), b = Math.min(fim, (c + 1) * SC);
        for (const p of dividir(a % SC, b - a, nota === null ? cabePausa : cabeNota)) prontas[c].push({ ...p, nota, liga: nota !== null && c * SC + p.pos + p.dur < fim });
        a = b;
      }
    };
    let cheio = 0;
    notas.forEach((n, i) => { if (n.ini > cheio) por(cheio, n.ini, null); por(n.ini, n.fim, i); cheio = n.fim; });
    if (cheio < compassos * SC) por(cheio, compassos * SC, null);
    return prontas;
  }

  /** Junta colcheias e semicolcheias do mesmo tempo num grupo só. @returns {object[][]} */
  function grupos(compasso) {
    const lista = [];
    for (const f of compasso) {
      if (f.nota === null) continue;
      const ultimo = lista[lista.length - 1], vizinha = ultimo && ultimo[ultimo.length - 1];
      const junta = vizinha && f.dur < 4 && vizinha.dur < 4 && vizinha.pos + vizinha.dur === f.pos && Math.floor(vizinha.pos / 4) === Math.floor(f.pos / 4);
      if (junta) ultimo.push(f); else lista.push([f]);
    }
    return lista;
  }

  return { SC, INSTRUMENTOS, faixaDoDetector, criarMapa, notasDoTrecho, caberNoInstrumento, acharTom, armadura, grafar, nomeNota, nomeTom, notasDoAcorde, cifra, acordesDoCompasso, figuras, grupos };
})();
