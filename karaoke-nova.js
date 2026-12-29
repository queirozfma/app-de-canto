// Karaokê: o que a janela "Pôr música nova" mostra em cada situação. Só contas; os botões ficam em karaoke-nova-tela.js.
'use strict';

const ETAPAS_NOVA = [
  ['baixar', 'Baixar o áudio'], ['separar', 'Separar a voz'], ['transcrever', 'Ouvir a letra'],
  ['letra', 'Acertar a letra'], ['notas', 'Tirar as notas'], ['montar', 'Montar a música'],
];

/**
 * @param {object|null} e mensagem {tipo:'musica-nova'} do programa; null antes da primeira
 * @returns {object} o que mostrar: rodando, livre (dá para começar outra), aceitaLetra, tentar, parar, descartar, cifra, frase, porcento, etapas
 */
function painelNova(e) {
  const situacao = (e && e.situacao) || 'vazio', feita = situacao === 'pronta';
  const onde = ETAPAS_NOVA.findIndex(([id]) => id === (e && e.etapa));
  const rodando = situacao === 'andando' || situacao === 'esperando-letra';
  const p = {
    rodando, livre: situacao === 'vazio' || feita,
    aceitaLetra: situacao === 'esperando-letra' || situacao === 'erro' || (rodando && onde < 3), // depois de um erro, outra letra refaz as notas
    tentar: situacao === 'erro', parar: situacao === 'andando', descartar: rodando || situacao === 'erro', pronta: feita,
    cifra: !!(e && e.cifra) && (rodando || situacao === 'erro'),
    porcento: situacao === 'andando' && Number.isFinite(e.porcento) ? Math.min(100, Math.max(0, e.porcento)) : null,
    etapas: ETAPAS_NOVA.map(([, nome], i) => ({ nome, estado: feita || i < onde ? 'feita' : i === onde && situacao !== 'vazio' ? (situacao === 'erro' ? 'falhou' : 'agora') : '' })),
  };
  return { ...p, frase: fraseNova(e, situacao, onde) };
}

function fraseNova(e, situacao, onde) {
  if (situacao === 'esperando-letra') return 'Falta a letra: cole aqui embaixo ou siga com a automática.';
  if (situacao === 'erro') return 'Parou: ' + (e.erro || 'o programa não disse o motivo.');
  if (situacao === 'pronta') return (e.nome || 'A música') + ' está pronta.';
  if (situacao !== 'andando') return '';
  const nome = onde < 0 ? 'Começando' : ETAPAS_NOVA[onde][1];
  return nome + (Number.isFinite(e.porcento) ? ' (' + Math.round(e.porcento) + '%)' : '') + (e.detalhe ? ': ' + e.detalhe : '...');
}

/** O texto do botão do cabeçalho, para acompanhar com a janela fechada. `naoVista`: ficou pronta enquanto a pessoa cantava. */
function botaoNova(e, naoVista = false) {
  const situacao = e && e.situacao;
  if (situacao === 'andando') return 'Preparando música...';
  if (situacao === 'esperando-letra') return 'Música nova: falta a letra';
  if (situacao === 'erro') return 'Música nova: parou';
  return situacao === 'pronta' && naoVista ? 'Música nova: pronta' : 'Pôr música nova';
}

/** O que falta no formulário, ou null. O programa confere os links de verdade. */
function faltaNaNova({ link, autorizado }) {
  if (!link.trim()) return { campo: 'link', motivo: 'Cole o link da música no YouTube.' };
  if (!autorizado) return { campo: 'autorizado', motivo: 'Marque que você tem autorização para baixar este áudio.' };
  return null;
}
