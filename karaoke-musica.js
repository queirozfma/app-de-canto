// Karaokê: abrir músicas, somar o placar e tratar cada quadro da voz.
'use strict';

// ---------- Abrir música do PC ----------
const { soLetra } = M;
function usar(nova) { melodia = nova; letraMostrada = ''; }
function escolher(nova, som, titulo, voz = null, id = null) {
  audio = som;
  musicaId = id;
  $('editar').hidden = nova.livre || soLetra(nova) || !som || !id;
  $('porLetra').hidden = !som || !id || !(nova.livre || soLetra(nova));
  $('porLetra').textContent = nova.livre ? 'Pôr letra' : 'Mudar letra';
  vozGuia = voz;
  $('rotuloGuia').hidden = !voz;
  escolhida = nova;
  resultados = [];
  porFrase = [];
  corridaPronta = gravacao = null;
  $('fracos').hidden = $('replay').hidden = $('salvar').hidden = true;
  $('tom').value = '0'; $('vel').value = '1'; $('treino').checked = false;
  listarPedacos();
  mostrarTreino();
  mostrarResultados();
  $('rotuloRodada').hidden = !nova.livre;
  usar(nova);
  zerarVoz();
  mostrarPontos(); // senão fica o total da música anterior
  $('titulo').textContent = titulo;
  $('voltar').hidden = nova === M.melodiaTeste;
  $('rotuloAjuste').hidden = !(som && !nova.livre);
  $('ajuste').value = 0;
  mostrarAjuste();
  if (som && Number($('volume').value) < 60) $('volume').value = 60;
  desenhar(-1, null);
}
function mostrarAjuste() {
  const s = Number($('ajuste').value) / 1000;
  $('ajusteTexto').textContent = s === 0 ? 'no tempo' : Math.abs(s).toFixed(2).replace('.', ',') + ' s ' + (s > 0 ? 'depois' : 'antes');
}
function escalaDoAudio(buffer) {
  const mono = Float32Array.from(buffer.getChannelData(0));
  if (buffer.numberOfChannels > 1) buffer.getChannelData(1).forEach((v, i) => { mono[i] += v; });
  return M.detectarEscala(mono, buffer.sampleRate);
}
const textoEscala = (e) => e ? 'Pelo som, combina com ' + e.nome + ' (estimado): são as notas com borda colorida.' : 'Vai aparecer só a nota da sua voz.';

// As músicas prontas ficam em musicas/ como texto, porque a página aberta por dois cliques não pode ler outros arquivos sozinha.
// Cada arquivo põe em window.MUSICAS[id]: nome, som (o que toca), voz (guia, opcional) e notas (.txt do UltraStar, opcional).
const tirarBase64 = (texto) => Uint8Array.from(atob(texto), (c) => c.charCodeAt(0)).buffer;
const decodificar = (bytes) => new OfflineAudioContext(2, 1, 48000).decodeAudioData(bytes);
async function abrirPronta(id) {
  travar(true);
  $('parar').disabled = true;
  avisar('Abrindo a música...');
  try {
    if (!(window.MUSICAS && window.MUSICAS[id])) {
      await new Promise((ok, falha) => {
        const s = document.createElement('script');
        s.src = 'musicas/' + id + '.js';
        s.onload = ok;
        s.onerror = () => falha(new Error('não achei musicas/' + id + '.js.'));
        document.head.append(s);
      });
    }
    const m = window.MUSICAS[id];
    const buffer = await decodificar(tirarBase64(m.som));
    const voz = m.voz ? await decodificar(tirarBase64(m.voz)) : null;
    const corrigida = notasCorrigidas(id), notas = corrigida || (m.notas ? M.lerUltraStar(m.notas) : null);
    const escala = notas ? null : escalaDoAudio(buffer);
    $('rodada').value = '60';
    escolher(notas || { ...M.melodiaLivre(buffer.duration), escala }, buffer, m.nome, voz, id);
    avisar(notas && soLetra(notas) ? 'Letra pronta, sem notas nem pontos. Clique em Cantar.' : notas ? 'Música pronta' + (corrigida ? ', com as suas correções' : '') + '. Clique em Cantar.' : textoEscala(escala) + ' Clique em Cantar.');
  } catch (e) { avisar('Não deu para abrir: ' + e.message, true); }
  travar(false);
}

// ---------- Placar ----------
function registrar() {
  resultados.push({ nome: $('quem').value.trim() || 'Sem nome', pontos: M.pontosDe(placar), acerto: M.acertoDe(placar) });
  resultados.sort((a, b) => b.pontos - a.pontos);
  mostrarResultados();
}
function mostrarResultados() {
  $('placar').hidden = !resultados.length || !$('pontuar').checked;
  $('placar').querySelector('ol').replaceChildren(...resultados.map((r) => {
    const li = document.createElement('li'), s = document.createElement('small');
    s.textContent = ' ' + r.acerto + '% no tom';
    li.append(r.nome + ': ' + r.pontos + ' ', s);
    return li;
  }));
}
function mostrarPontos() {
  $('pontos').hidden = !$('pontuar').checked || soLetra(melodia) || (melodia.livre && !melodia.escala);
  $('pontos').querySelector('b').textContent = M.pontosDe(placar);
  const tr = sessao && sessao.treino;
  if (tr) $('pontos').querySelector('b').textContent = M.acertoDe(placar) + '%';
  $('pontos').querySelector('span').textContent = tr ? 'no tom. Volta ' + (tr.volta + 1) + (tr.acertos.length ? '. Antes: ' + tr.acertos.slice(-4).map((a) => a + '%').join(', ') : '') : (melodia.livre ? 'pontos, ' : 'de ' + M.pontosPossiveis(melodia) + ' pontos na música inteira. Até aqui: ') + M.acertoDe(placar) + '% no tom';
}

async function abrirArquivos(lista) {
  const txt = lista.find((a) => /\.txt$/i.test(a.name));
  const sons = lista.filter((a) => a !== txt);
  if (!txt && !sons.length) return;
  travar(true);
  $('parar').disabled = true;
  avisar('Abrindo a música...');
  try {
    const texto = txt && M.lerTexto(await txt.arrayBuffer());
    let notas = txt ? M.lerUltraStar(texto) : null;
    const som = (notas && sons.find((a) => a.name.toLowerCase() === notas.arquivoAudio.toLowerCase())) || sons[0];
    let buffer = null;
    if (som) {
      try { buffer = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(await som.arrayBuffer()); }
      catch { throw new Error('o navegador não conseguiu ler o som de "' + som.name + '". O arquivo pode estar com defeito ou num formato que ele não abre.'); }
    }
    const nome = notas ? notas.titulo + (notas.artista ? ', ' + notas.artista : '') : som.name.replace(/\.[^.]+$/, '');
    // O resumo do conteúdo separa dois arquivos com o mesmo título.
    const id = notas ? 'arquivo:' + nome + ':' + [...texto].reduce((h, c) => (h * 31 + c.codePointAt(0)) | 0, 7).toString(36) : 'arquivo:som:' + som.name + ':' + som.size, corrigida = notasCorrigidas(id);
    if (corrigida) notas = { ...notas, ...corrigida };
    if (!notas) $('rodada').value = '0';
    const escala = notas ? null : escalaDoAudio(buffer);
    escolher(notas || { ...M.melodiaLivre(buffer.duration), escala }, buffer, nome, null, id);
    avisar(!notas ? 'Sem arquivo de notas. ' + textoEscala(escala)
      : soLetra(notas) ? 'Letra pronta, sem notas nem pontos. Clique em Cantar.'
      : !buffer ? 'Notas abertas sem o áudio: o app toca a melodia. Para ouvir a música, escolha o .txt e o áudio juntos.'
        : (notas.dueto ? 'Dueto: o app mostra só a primeira voz. ' : '') + 'Música pronta' + (corrigida ? ', com as suas correções' : '') + '. Clique em Cantar. Se as notas estiverem fora do tempo, mexa em Notas.');
  } catch (e) { avisar('Não deu para abrir: ' + e.message, true); }
  travar(false);
}

// ---------- Um quadro da tela ----------
function zerarVoz() { pontos = []; recentes = []; porFrase = []; placar = M.criarPlacar(); $('fracos').hidden = true; }
function mostrarNivel(forca) { $('nivel').firstElementChild.style.width = Math.min(100, forca * 500) + '%'; }

// tTela: ponto da música que Felipe está ouvindo. tVoz: ponto da música que a voz captada estava cantando.
function quadro(tTela, tVoz, amostras, taxa) {
  mostrarNivel(M.volume(amostras));
  window.Tema.onda($('onda'), amostras);
  const afinando = sessao && sessao.afinador;
  let lida = M.detectarNota(amostras, taxa, quemFaz());
  if (lida !== null && afinando) lida -= 12 * Math.log2(Number($('la').value) / 440 || 1);
  if (lida === null) recentes = [];
  else recentes = [...recentes.slice(afinando ? -8 : -2), lida];
  const voz = lida === null ? null : { midi: M.mediana(recentes) };
  const alvo = M.notaEm(melodia, tVoz);
  if (voz && melodia.escala) {
    Object.assign(voz, M.compararEscala(voz.midi, melodia.escala));
    pontos.push({ t: tVoz, altura: voz.midi, estado: voz.estado });
  } else if (voz && melodia.livre) {
    Object.assign(voz, M.afinacao(voz.midi));
    if (afinando) voz.estado = Math.abs(voz.sobra) <= 0.05 ? 'certo' : Math.abs(voz.sobra) <= 0.15 ? 'perto' : 'longe';
    pontos.push({ t: tVoz, altura: voz.midi, estado: voz.estado });
  } else if (voz && alvo && !alvo.semTom) {
    Object.assign(voz, M.comparar(voz.midi, alvo.midi, alvo.folga));
    pontos.push({ t: tVoz, altura: alvo.midi + voz.desvio, estado: voz.estado });
  }
  const valendo = tVoz >= 0 && tVoz < melodia.fim && (melodia.livre ? !!(voz && melodia.escala) : !!(alvo && !alvo.semTom));
  M.somarPontos(placar, tVoz, voz && voz.estado, valendo);
  if (valendo && alvo) {
    const i = melodia.frases.findIndex((f) => f.notas.includes(alvo));
    M.somarPontos(porFrase[i] = porFrase[i] || M.criarPlacar(), tVoz, voz && voz.estado, true);
    if (voz) porFrase[i].cantou = true;
  }
  acompanharFrase(tVoz);
  mostrarPontos();
  desenhar(tTela, voz);
  if (!sessao.treino && Math.min(tTela, tVoz) > melodia.fim + (audio ? 1.5 : 0.3)) {
    const canto = sessao.canto;
    encerrar();
    avisar(canto && $('pontuar').checked && !soLetra(melodia) ? 'Fim: ' + M.pontosDe(placar) + (melodia.livre ? '' : ' de ' + M.pontosPossiveis(melodia)) + ' pontos. Troque o nome em Quem canta e passe a vez.' : 'Fim. Clique em Cantar para tentar de novo.');
  }
}
