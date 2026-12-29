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

// ---------- Pôr música nova ----------
const nova = (situacao, etapa, mais = {}) => painelNova({ situacao, etapa, porcento: null, avisos: [], ...mais });
teste('Música nova: sem nada em andamento, dá para começar', painelNova(null).livre && nova('vazio').livre && !nova('vazio').parar && !nova('vazio').descartar);
teste('Música nova: andando, só dá para parar ou descartar', (({ livre, parar, descartar, tentar }) => !livre && parar && descartar && !tentar)(nova('andando', 'separar')));
teste('Música nova: esperando a letra não há o que parar', !nova('esperando-letra', 'letra').parar && nova('esperando-letra', 'letra').descartar);
teste('Música nova: letra só é aceita antes da etapa da letra', ['baixar', 'separar', 'transcrever', 'letra', 'notas', 'montar'].map((e) => +nova('andando', e).aceitaLetra).join('') === '111000' && nova('esperando-letra', 'letra').aceitaLetra && !nova('pronta', 'montar').aceitaLetra);
teste('Música nova: depois de um erro dá para mandar outra letra, em qualquer etapa', ['separar', 'letra', 'notas', 'montar'].every((e) => nova('erro', e).aceitaLetra));
teste('Música nova: erro mostra o motivo e a etapa que falhou', (({ frase, tentar, etapas }) => tentar && frase === 'Parou: sem internet' && etapas.map((e) => e.estado).join() === 'feita,falhou,,,,')(nova('erro', 'separar', { erro: 'sem internet' })));
teste('Música nova: porcentagem fica entre 0 e 100, e sem número a barra corre solta', nova('andando', 'baixar', { porcento: 140 }).porcento === 100 && nova('andando', 'baixar').porcento === null && nova('andando', 'baixar', { porcento: 0 }).porcento === 0);
teste('Música nova: pronta marca todas as etapas', nova('pronta', 'montar').etapas.every((e) => e.estado === 'feita'));
teste('Música nova: pede o link e a autorização', faltaNaNova({ link: ' ', autorizado: true }).campo === 'link' && faltaNaNova({ link: 'x', autorizado: false }).campo === 'autorizado' && faltaNaNova({ link: 'x', autorizado: true }) === null);

document.getElementById('total').textContent = `${certos} de ${todos} passaram.`;
