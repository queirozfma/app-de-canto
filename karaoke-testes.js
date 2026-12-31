// Testes das contas do Karaokê. Abrir karaoke-testes.html: cada linha diz se passou. Não usa microfone nem toca som.
'use strict';
const M = window.Motor;
// O que karaoke-frase.js lê da tela, em versão mínima.
let porFrase = [], melodia = { frases: [{ fim: 3 }, { fim: 6 }, { fim: 7 }] };
let certos = 0, todos = 0;

function teste(nome, passou, detalhe = '') {
  const li = document.createElement('li');
  li.className = passou ? 'passou' : 'falhou';
  li.textContent = `${passou ? 'ok' : 'FALHOU'} · ${nome}${detalhe ? ' · ' + detalhe : ''}`;
  document.getElementById('lista').append(li);
  todos++; if (passou) certos++;
}

const textoCom = (dentro) => avaliarFrase({ dentro, valendo: 10, cantou: true }).texto;
teste('Frase: cada faixa tem o seu texto', [10, 8, 7.9, 5.5, 5.4, 3, 2.9, 0].map(textoCom).join() === 'Mandou bem,Mandou bem,Boa,Boa,Quase,Quase,Fora do tom,Fora do tom', [8, 5.5, 3, 0].map(textoCom).join());
teste('Frase curta ou sem nota não é avaliada', avaliarFrase({ dentro: 0.5, valendo: 0.7, cantou: true }) === null && avaliarFrase(undefined) === null);
teste('Silêncio não conta como fora do tom', avaliarFrase({ dentro: 0, valendo: 4 }) === null);
teste('Última frase que terminou', [0, 2.99, 3, 6.5, 9].map((t) => fraseTerminada(melodia.frases, t)).join() === '-1,-1,0,1,2');

porFrase = [{ dentro: 2, valendo: 2, cantou: true }, { dentro: 0, valendo: 2, cantou: true }, { dentro: 0.1, valendo: 0.2, cantou: true }];
acompanharFrase(2);
teste('Nada aparece antes de a frase acabar', retorno.nota === null);
acompanharFrase(3.1);
teste('Aparece quando a frase acaba', retorno.nota && retorno.nota.acerto === 100, JSON.stringify(retorno.nota));
const some = retorno.some;
acompanharFrase(3.2);
teste('A mesma frase não é avaliada duas vezes', retorno.some === some);
acompanharFrase(6.1);
teste('A frase seguinte troca o texto', retorno.nota.texto === 'Fora do tom');
acompanharFrase(7.1);
teste('Frase curta não apaga o que está na tela', retorno.frase === 2 && retorno.nota.texto === 'Fora do tom');
porFrase = [];
acompanharFrase(0.1);
teste('Recomeçar limpa o retorno', retorno.nota === null && retorno.frase === -1);

// ---------- Pontos ----------
/** Canta 30 notas de meio segundo; "voz" diz a nota ouvida em cada uma, ou null. @returns {object} jogador */
function cantarTudo(voz) {
  const notas = Array.from({ length: 30 }, (_, i) => ({ inicio: i * 0.6, fim: i * 0.6 + 0.5, midi: 60, silaba: 'la ' }));
  const jogada = criarJogada({ frases: [{ notas }], notas });
  for (let t = 0; t < 19; t += 0.02) pontuarNota(jogada, t, voz(Math.floor(t / 0.6)));
  return jogada.jogador;
}
const tudo = cantarTudo(() => 60), metade = cantarTudo((i) => (i % 2 ? 60 : null)), mudo = cantarTudo(() => null);
teste('Pontos: cantar tudo no tom passa dos milhares e chega a x4', tudo.pontos > 5000 && tudo.contas.Perfeito === 30 && multiplicador(tudo.sequencia) === 4, String(tudo.pontos));
teste('Pontos: silêncio não dá ponto, e nota errada quebra a sequência', mudo.pontos === 0 && metade.maior === 1 && metade.pontos === 1500, mudo.pontos + ' e ' + metade.pontos);
const semNotas = (estado) => { const j = criarJogada({ livre: true }); for (let t = 0; t < 20; t += 0.02) pontuarEscala(j, t, estado(t)); return j.jogador; };
const naEscala = semNotas(() => 'certo'), foraDaEscala = semNotas(() => 'longe'), comPausa = semNotas((t) => (t % 4 < 2 ? 'certo' : null));
teste('Pontos sem notas: só a voz na escala soma', naEscala.pontos > 4000 && foraDaEscala.pontos === 0 && semNotas(() => null).pontos === 0, String(naEscala.pontos));
teste('Pontos sem notas: respirar não quebra a sequência', comPausa.contas.Passou === 0 && comPausa.maior === comPausa.contas.Perfeito);
teste('Final: diz o lugar de quem cantou, e nada quando foi um só', lugarNoPlacar([{ pontos: 5 }], { pontos: 5 }) === '' && lugarNoPlacar([{ pontos: 9 }, { pontos: 5 }], { pontos: 5 }) === '2º lugar entre 2' && lugarNoPlacar([{ pontos: 9 }, { pontos: 5 }], { pontos: 9 }) === 'Primeiro lugar entre 2');

// ---------- Pôr música nova ----------
const YT = (x) => 'https://youtu.be/' + x.repeat(11), CIFRA = (x) => 'https://www.cifraclub.com.br/banda/' + x + '/';
const links = (linhas) => linhas.map((l) => l.link.slice(-1) + '|' + l.cifra.slice(-2, -1)).join();
teste('Tabela: cola duas colunas de planilha', links(lerColagem(`${YT('A')}\t${CIFRA('a')}\r\n${YT('B')}\t\r\n${YT('C')}\t${CIFRA('c')}\r\n`)) === 'A|a,B|,C|c');
teste('Tabela: cola "1 - link - link" e pula cabeçalho e linha vazia', links(lerColagem(`Música - link yt - link cifra\n\n1 - ${YT('A')} - ${CIFRA('a')}\n2 - ${YT('B')}`)) === 'A|a,B|');
teste('Tabela: link sem https:// ganha o começo', lerColagem('www.youtube.com/watch?v=AAAAAAAAAAA\ncifraclub.com.br/banda/x/').map((l) => l.link + l.cifra).join() === 'https://www.youtube.com/watch?v=AAAAAAAAAAA,https://cifraclub.com.br/banda/x/');
teste('Tabela: link estranho entra na linha, para o programa recusar', lerColagem('https://golpe.com/x\n' + YT('A'))[0].link === 'https://golpe.com/x');
teste('Tabela: um link só segue o caminho normal de colar', !ehColagemDeTabela(YT('A') + '\n') && ehColagemDeTabela(YT('A') + '\n' + YT('B')) && ehColagemDeTabela(YT('A') + ' ' + CIFRA('a')));

const comecando = comLinhaVazia([]), coladas = colarNaTabela(comecando, 0, lerColagem(YT('A') + '\n' + YT('B')));
teste('Tabela: sempre sobra uma linha vazia no fim, e só uma', comecando.length === 1 && links(coladas) === 'A|,B|,|' && comLinhaVazia([...coladas, novoRascunho()]).length === 3);
teste('Tabela: abre com várias linhas vazias, e ainda sobra uma depois da última cheia', comLinhaVazia([], 8).length === 8 && comLinhaVazia(coladas, 8).length === 8 && comLinhaVazia(colarNaTabela(comecando, 0, lerColagem(Array(9).fill(YT('A')).join('\n'))), 8).length === 10);
teste('Tabela: colar só as cifras preenche ao lado, sem desalinhar na célula vazia', links(colarNaTabela([novoRascunho({ link: YT('A') }), novoRascunho({ link: YT('B') }), novoRascunho({ link: YT('C') })], 0, lerColagem(`${CIFRA('a')}\n\n${CIFRA('c')}`))) === 'A|a,B|,C|c,|');
teste('Tabela: colar no meio não apaga as linhas de baixo', links(colarNaTabela(coladas, 0, lerColagem(YT('C') + '\n' + YT('D')))) === 'C|,D|,B|,|');
teste('Tabela: link trocado perde a autorização, e link colado nunca vem autorizado', !colarNaTabela([novoRascunho({ link: YT('A'), autorizado: true })], 0, lerColagem(YT('B') + '\n' + YT('C'))).some((r) => r.autorizado));

const linha = (situacao, mais = {}) => ({ situacao, etapa: '', porcento: null, erro: '', id: '', avisos: [], ...mais }), filaCom = (rodando, ...situacoes) => ({ rodando, linhas: situacoes.map((s) => linha(s)) });
teste('Fila: cada situação tem o seu texto', [linha('esperando'), linha('esperando', { baixada: true }), linha('andando', { etapa: 'baixar', porcento: 41.6 }), linha('andando', { etapa: 'separar' }), linha('pronta'), linha('erro', { erro: 'sem internet' })].map((l) => linhaDaFila(l).texto).join('|') === 'esperando|baixada, esperando a vez|baixando 42%|separando a voz|pronta|erro: sem internet');
teste('Fila: diz o lugar de cada uma, com as já baixadas na frente', (() => { const l = [linha('andando', { video: 'a' }), linha('esperando', { video: 'b' }), linha('esperando', { video: 'c', baixada: true })], n = lugaresNaFila(l); return linhaDaFila(l[1], n.b).texto + '|' + linhaDaFila(l[2], n.c).texto; })() === 'esperando (2ª da fila)|baixada, esperando a vez (1ª da fila)');
teste('Fila: download mostra tamanho, velocidade e tempo', linhaDaFila(linha('andando', { etapa: 'baixar', baixado: 3250586, total: 7759462, velocidade: 1258291, passou: 5 })).detalhe === '3,1 de 7,4 MB · 1,2 MB por segundo · há 5 s');
teste('Fila: etapa sem número mostra onde roda e há quanto tempo', linhaDaFila(linha('andando', { etapa: 'separar', onde: 'placa', passou: 65 })).detalhe === 'na placa de vídeo · há 1 min 5 s');
teste('Fila: a pronta conta quanto levou cada etapa', linhaDaFila(linha('pronta', { tempos: { baixar: 4, separar: 62.4, letra: 0.2 }, lugares: { separar: 'placa' } })).detalhe === 'Levou 1 min 6 s: baixar 4 s · separar a voz 1 min 2 s na placa de vídeo');
teste('Fila: tempo que falta, e sem medida não chuta', [null, 20, 60, 130, 3600, 7500].map(tempoQueFalta).join('|') === 'calculando o tempo|falta menos de 1 min|falta 1 min|faltam uns 3 min|falta cerca de 1 h|faltam umas 2 h 5 min');
teste('Fila: a barra só some fora do caminho, e nunca enche antes da hora', linhaDaFila(linha('andando', { barra: 100 })).barra === 99 && linhaDaFila(linha('pronta', { barra: 100 })).barra === null && linhaDaFila(linha('esperando')).falta === '' && linhaDaFila(linha('esperando'), 1, true).falta === 'calculando o tempo');
teste('Fila: resumo conta cada situação e a temperatura', resumoDaFila({ ...filaCom(true, 'pronta', 'andando', 'andando', 'esperando', 'erro'), calor: 54 }) === '1 pronta · 2 em andamento · 1 esperando · 1 com erro · placa de vídeo a 54 °C' && resumoDaFila(filaCom(false)) === '');
teste('Fila: porcentagem fica entre 0 e 100', linhaDaFila(linha('andando', { etapa: 'baixar', porcento: 140 })).texto === 'baixando 100%');
teste('Fila: tentar só no erro, cantar só na pronta, e a que anda não sai', ['esperando', 'andando', 'pronta', 'erro'].map((s) => linhaDaFila(linha(s))).map((p) => +p.tentar + '' + +p.cantar + +p.tirar).join() === '001,000,011,101');
teste('Fila: o botão faz o que cabe na hora', [botaoDaFila(filaCom(false), comecando), botaoDaFila(filaCom(true, 'andando'), comecando), botaoDaFila(filaCom(true, 'andando'), coladas), botaoDaFila(filaCom(false, 'esperando'), comecando), botaoDaFila(filaCom(false, 'erro', 'erro'), comecando)].map((b) => b.texto).join('|') === 'Iniciar||Pôr na fila|Iniciar|Tentar de novo as que pararam');
teste('Fila: o cabeçalho conta quantas faltam', [filaCom(true, 'pronta', 'andando', 'esperando'), filaCom(true, 'andando'), filaCom(false, 'esperando'), filaCom(false, 'erro'), filaCom(false, 'pronta')].map(textoDoCabecalho).join('|') === 'Preparando: faltam 2|Preparando: falta 1|Músicas novas: fila parada|Músicas novas: 1 com erro|Pôr música nova');

document.getElementById('total').textContent = `${certos} de ${todos} passaram.`;
