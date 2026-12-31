// Karaokê: liga os botões e prepara a tela. Carrega por último, porque usa todos os outros.
'use strict';

// ---------- Botões ----------
$('cantar').onclick = () => cantar(false);
$('livre').onclick = () => cantar(true);
$('abrir').onclick = () => $('arquivos').click();
$('arquivos').onchange = () => { abrirArquivos([...$('arquivos').files]); $('arquivos').value = ''; };
$('prontas').onchange = () => {
  const id = $('prontas').value;
  $('prontas').value = ''; // volta ao nome da lista; a música aberta aparece no título
  if (id) abrirPronta(id);
};
$('guia').onchange = () => { if (sessao && sessao.fone) sessao.fone.ligar($('guia').checked); };
$('voltar').onclick = () => { escolher(M.melodiaTeste, null, 'App de canto, versão de teste'); avisar('Melodia de teste pronta. Clique em Cantar.'); };
$('ajuste').oninput = mostrarAjuste;
for (const [id, q] of Object.entries(M.TOCADORES)) { const o = document.createElement('option'); o.value = id; o.textContent = q.nome; $('tocador').append(o); }
M.NOMES.forEach((n, i) => { const o = document.createElement('option'); o.value = i; o.textContent = n; $('tomPife').append(o); });
$('tomPife').value = '7';
try { $('tocador').value = localStorage.getItem('canto-tocador') || 'voz'; $('tomPife').value = localStorage.getItem('canto-pife') || '7'; } catch { /* fica voz */ }
if (!$('tocador').value) $('tocador').value = 'voz';
$('tocador').onchange = $('tomPife').onchange = mudarTocador;
$('acharTom').onclick = acharTom;
$('afinador').onclick = () => cantar(true, true);
for (let n = 6; n >= -6; n--) {
  const o = document.createElement('option');
  o.value = n;
  o.textContent = n === 0 ? 'original' : Math.abs(n) / 2 + (Math.abs(n) > 2 ? ' tons' : ' tom') + (n > 0 ? ' acima' : ' abaixo');
  o.textContent = o.textContent.replace('.', ',');
  $('tom').append(o);
}
$('tom').value = '0';
$('treino').onchange = mostrarTreino;
$('de').onchange = () => { if (Number($('ate').value) < Number($('de').value)) $('ate').value = $('de').value; };
$('replay').onclick = ouvirReplay;
$('salvar').onclick = () => { S.baixar(S.fazerWav([gravacao.x], gravacao.taxa), 'minha-voz.wav', 'audio/wav'); avisar('Voz salva na pasta Downloads.'); };
listarPedacos();
$('demo').onclick = demonstrar;
$('medir').onclick = medir;
$('parar').onclick = () => { encerrar(); desenhar(-1, null); avisar('Parado. O microfone está desligado.'); };
$('volume').oninput = () => { if (sessao && sessao.saida) sessao.saida.gain.value = volumeMelodia(); if (sessao && sessao.fone) sessao.fone.acertarVolumes(); };
window.Fone.montarPainel($('fone'));
$('atraso').oninput = () => guardarAtraso(Number($('atraso').value));
if (navigator.mediaDevices) navigator.mediaDevices.addEventListener('devicechange', () => { if (!sessao) reverAtraso(); });
reverAtraso();
window.Tema.aoMudar(() => { if (!sessao) { desenhar(...ultimoDesenho); window.Tema.onda($('onda')); } });
window.Tema.onda($('onda'));
new ResizeObserver(() => { if (!sessao) desenhar(...ultimoDesenho); }).observe($('linha'));
new ResizeObserver(() => { if (!sessao) desenhar(...ultimoDesenho); }).observe($('circulo'));
// Pontuação ligada ou desligada: as cores da voz continuam nos dois casos.
function mudarPontuacao() {
  try { localStorage.setItem('canto-pontuar', $('pontuar').checked ? '1' : '0'); } catch { /* vale só nesta vez */ }
  $('rotuloQuem').hidden = !$('pontuar').checked;
  mostrarPontos();
  mostrarResultados();
}
try { $('pontuar').checked = localStorage.getItem('canto-pontuar') !== '0'; } catch { /* fica ligada */ }
$('pontuar').onchange = mudarPontuacao;

mudarPontuacao();
mostrarAtraso();
mudarTocador();
