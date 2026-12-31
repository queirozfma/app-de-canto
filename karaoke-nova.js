// Karaokê: as contas da tabela "Pôr música nova": colar da planilha, situação de cada linha e botão da vez. A tela fica em karaoke-nova-tela.js.
'use strict';

const NOMES_DA_ETAPA = { baixar: 'baixando', separar: 'separando a voz', transcrever: 'escrevendo a letra', letra: 'acertando a letra', notas: 'tirando as notas', montar: 'montando' };
const TEMPO_DA_ETAPA = { baixar: 'baixar', separar: 'separar a voz', transcrever: 'escrever a letra', letra: 'acertar a letra', notas: 'tirar as notas', montar: 'montar' };
const LUGARES = { placa: 'na placa de vídeo', processador: 'no processador' };
const ENDERECO_COLADO = /(?:https?:\/\/|\b(?:www\.|m\.|music\.)?(?:youtube\.com|youtu\.be|cifraclub\.com\.br)\/)[^\s"'<>;]+/gi;
const EH_CIFRA = /^https?:\/\/[^/]*cifraclub/i;

/**
 * Lê o que veio da área de transferência: linhas com um ou dois links, em colunas de planilha ou texto solto ("1 - link - link").
 * @param {string} texto
 * @returns {{link: string, cifra: string}[]} uma por linha com link; numa coluna só de cifras, a célula vazia também conta, para não desalinhar
 */
function lerColagem(texto) {
  const linhas = texto.replace(/\s+$/, '').split(/\r\n|\r|\n/).map((linha) => {
    const links = (linha.match(ENDERECO_COLADO) || []).map((l) => (/^https?:/i.test(l) ? l : 'https://' + l).replace(/[,.)]+$/, ''));
    return { link: links.find((l) => !EH_CIFRA.test(l)) || '', cifra: links.find((l) => EH_CIFRA.test(l)) || '' };
  });
  return soCifras(linhas) ? linhas : linhas.filter((l) => l.link || l.cifra);
}
const soCifras = (linhas) => linhas.some((l) => l.cifra) && !linhas.some((l) => l.link);

/** Um texto comum, de um link só, segue o caminho normal de colar no campo. */
const ehColagemDeTabela = (texto) => /[\r\n\t]/.test(texto.trim()) || (texto.match(ENDERECO_COLADO) || []).length > 1;

const rascunhoVazio = (r) => !r.link.trim() && !r.cifra.trim() && !r.letra;
let numeroDeRascunho = 0;
const novoRascunho = (r = {}) => ({ rascunho: 'r' + ++numeroDeRascunho, link: '', cifra: '', letra: '', autorizado: false, motivo: '', ...r });

/** Completa com linhas vazias até o mínimo pedido. Depois da última preenchida sempre sobra pelo menos uma. */
function comLinhaVazia(rascunhos, minimo = 1) {
  let cheias = rascunhos.length;
  while (cheias && rascunhoVazio(rascunhos[cheias - 1])) cheias--;
  const r = rascunhos.slice(0, Math.max(cheias + 1, minimo));
  while (r.length < Math.max(cheias + 1, minimo)) r.push(novoRascunho());
  return r;
}

/**
 * Coluna só de cifras preenche as linhas de cima para baixo. Com links de música, a linha onde se colou é preenchida e as outras entram logo depois,
 * sem escrever por cima do que já estava lá. Link trocado perde a autorização, que vale para um áudio só.
 */
function colarNaTabela(rascunhos, onde, coladas) {
  const r = rascunhos.map((linha) => ({ ...linha }));
  if (soCifras(coladas)) {
    coladas.forEach(({ cifra }, i) => {
      if (!r[onde + i]) r.push(novoRascunho());
      if (cifra) Object.assign(r[onde + i], { cifra, motivo: '' });
    });
  } else if (coladas.length) {
    const [primeira, ...outras] = coladas, antes = r[onde];
    r[onde] = { ...antes, link: primeira.link, cifra: primeira.cifra || (antes.link === primeira.link ? antes.cifra : ''), motivo: '', autorizado: antes.autorizado && antes.link === primeira.link };
    r.splice(onde + 1, 0, ...outras.map((l) => novoRascunho(l)));
  }
  return comLinhaVazia(r);
}

/** @param {number} s segundos @returns {string} "45 s", "3 min 5 s" ou "1 h 5 min" */
function tempoFalado(s) {
  const t = Math.round(s), min = Math.floor(t / 60);
  if (t < 60) return t + ' s';
  if (min < 60) return min + ' min' + (t % 60 ? ' ' + t % 60 + ' s' : '');
  return Math.floor(min / 60) + ' h' + (min % 60 ? ' ' + min % 60 + ' min' : '');
}
/** Estimativa, sempre arredondada para cima. Sem medida deste PC, não chuta. @param {?number} s */
function tempoQueFalta(s) {
  if (!Number.isFinite(s)) return 'calculando o tempo';
  if (s < 60) return 'falta menos de 1 min';
  const min = Math.ceil(s / 60);
  if (min < 60) return min === 1 ? 'falta 1 min' : 'faltam uns ' + min + ' min';
  return min < 120 ? 'falta cerca de ' + tempoFalado(min * 60) : 'faltam umas ' + tempoFalado(min * 60);
}
const emMega = (bytes) => (bytes / 1048576).toFixed(1).replace('.', ',');

/** Lugar de cada música que espera, na ordem em que o programa vai preparar: primeiro as já baixadas. @returns {Object<string, number>} */
function lugaresNaFila(linhas) {
  const esperando = linhas.filter((l) => l.situacao === 'esperando'), pronta = (l) => !!(l.baixada || l.id);
  return Object.fromEntries([...esperando.filter(pronta), ...esperando.filter((l) => !pronta(l))].map((l, i) => [l.video, i + 1]));
}

function detalheDaLinha(l) {
  if (l.situacao === 'esperando') return l.detalhe || '';
  if (l.situacao === 'pronta') {
    const feitas = Object.keys(TEMPO_DA_ETAPA).filter((e) => (l.tempos || {})[e] >= 1);
    if (!feitas.length) return '';
    return 'Levou ' + tempoFalado(feitas.reduce((s, e) => s + l.tempos[e], 0)) + ': ' + feitas.map((e) => TEMPO_DA_ETAPA[e] + ' ' + tempoFalado(l.tempos[e]) + (LUGARES[l.lugares[e]] ? ' ' + LUGARES[l.lugares[e]] : '')).join(' · ');
  }
  if (l.situacao !== 'andando') return '';
  const baixando = l.etapa === 'baixar', tamanho = baixando && l.baixado > 0 ? emMega(l.baixado) + (l.total > 0 ? ' de ' + emMega(l.total) : '') + ' MB' : '';
  return [tamanho, baixando && l.velocidade > 0 ? emMega(l.velocidade) + ' MB por segundo' : '', LUGARES[l.onde], l.passou >= 1 ? 'há ' + tempoFalado(l.passou) : '', l.detalhe].filter(Boolean).join(' · ');
}

/**
 * @param {object} l linha da mensagem {tipo:'fila'} do programa
 * @param {number} [lugar] lugar na fila, se estiver esperando
 * @param {boolean} [rodando] sem a fila andando não há tempo a estimar
 * @returns {{texto: string, detalhe: string, barra: ?number, falta: string, tentar: boolean, cantar: boolean, tirar: boolean}} o que a linha mostra e aceita
 */
function linhaDaFila(l, lugar, rodando) {
  const andando = l.situacao === 'andando', noCaminho = andando || l.situacao === 'esperando';
  const espera = (l.id ? 'esperando para refazer a letra' : l.baixada ? 'baixada, esperando a vez' : 'esperando') + (lugar ? ' (' + lugar + 'ª da fila)' : '');
  const porcento = Number.isFinite(l.porcento) ? ' ' + Math.round(Math.min(100, Math.max(0, l.porcento))) + '%' : '';
  return {
    texto: andando ? (NOMES_DA_ETAPA[l.etapa] || 'começando') + porcento : { esperando: espera, pronta: 'pronta', erro: 'erro: ' + (l.erro || 'o programa não disse o motivo.') }[l.situacao] || '',
    detalhe: detalheDaLinha(l), barra: noCaminho ? Math.min(99, Math.max(0, l.barra || 0)) : null, falta: noCaminho && rodando ? tempoQueFalta(l.falta) : '',
    tentar: l.situacao === 'erro', cantar: l.situacao === 'pronta', tirar: !andando,
  };
}

/** A conta de cima da tabela. @returns {string} vazio sem nenhuma música na fila */
function resumoDaFila(fila) {
  if (!fila.linhas.length) return '';
  const [prontas, andando, esperando, erros] = ['pronta', 'andando', 'esperando', 'erro'].map((s) => quantas(fila, s));
  return [prontas + (prontas === 1 ? ' pronta' : ' prontas'), andando + ' em andamento', esperando + ' esperando', erros + ' com erro', Number.isFinite(fila.calor) ? 'placa de vídeo a ' + fila.calor + ' °C' : ''].filter(Boolean).join(' · ');
}

const quantas = (fila, situacao) => fila.linhas.filter((l) => l.situacao === situacao).length;

/** O botão principal faz a única coisa que cabe na hora; vazio some. @returns {{texto: string, pedido: string}} */
function botaoDaFila(fila, rascunhos) {
  const cheias = rascunhos.filter((r) => !rascunhoVazio(r)).length;
  if (fila.rodando) return cheias ? { texto: 'Pôr na fila', pedido: 'comecar' } : { texto: '', pedido: '' };
  if (cheias || quantas(fila, 'esperando')) return { texto: 'Iniciar', pedido: 'comecar' };
  if (quantas(fila, 'erro') > 1) return { texto: 'Tentar de novo as que pararam', pedido: 'tentar' };
  return { texto: 'Iniciar', pedido: 'comecar' };
}

/** O texto do botão do cabeçalho, para acompanhar com a janela fechada. */
function textoDoCabecalho(fila) {
  const faltam = quantas(fila, 'esperando') + quantas(fila, 'andando'), erros = quantas(fila, 'erro');
  if (fila.rodando) return 'Preparando: ' + (faltam > 1 ? 'faltam ' : 'falta ') + faltam;
  if (faltam) return 'Músicas novas: fila parada';
  return erros ? 'Músicas novas: ' + erros + ' com erro' : 'Pôr música nova';
}
