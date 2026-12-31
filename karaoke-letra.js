// Karaokê: pôr letra numa música que não tem. Cola o texto, a música toca e a barra de espaço marca o começo de cada verso.
// A letra fica guardada neste PC, no mesmo lugar das correções de notas (editor.js); o arquivo da música não muda.
'use strict';

const chaveRascunho = (id) => 'canto-letra-' + id;
function lerRascunho(id) {
  try {
    const r = JSON.parse(localStorage.getItem(chaveRascunho(id)));
    if (r && typeof r.texto === 'string' && Array.isArray(r.tempos)) return { texto: r.texto, tempos: r.tempos.filter(Number.isFinite) };
  } catch { /* sem rascunho que sirva */ }
  return null;
}

function comecarLetra() {
  if (sessao || !audio || !musicaId) return;
  const r = lerRascunho(musicaId) || {
    texto: escolhida.livre ? '' : escolhida.frases.map((f) => f.notas.map((n) => n.silaba).join('').trim()).join('\n'),
    tempos: escolhida.livre ? [] : escolhida.frases.map((f) => f.inicio),
  };
  letrando = { ...r, versos: M.lerVersos(r.texto), mudou: false };
  $('ltTexto').value = r.texto;
  document.body.classList.add('letrando');
  mostrarMarcacao(0);
  avisar('Cole a letra, um verso por linha. Depois clique em Marcar o tempo e aperte espaço no começo de cada verso.');
}
function sairDaLetra() {
  if (sessao) encerrar();
  letrando = null;
  document.body.classList.remove('letrando');
  usar(escolhida);
  desenhar(-1, null);
}
function mostrarMarcacao(t) {
  const l = letrando, i = l.tempos.length, rodando = !!sessao;
  const por = (id, texto) => { if ($(id).textContent !== texto) $(id).textContent = texto; };
  por('relogio', relogio(Math.max(0, t)));
  por('verso', l.versos[i] || (l.versos.length ? 'Todos os versos marcados.' : 'A letra aparece aqui.'));
  por('proximo', l.versos[i + 1] || '');
  por('ltOnde', i + ' de ' + l.versos.length + ' versos marcados');
  por('ltTocar', rodando ? 'Parar' : i ? 'Continuar marcando' : 'Marcar o tempo');
  $('ltTexto').readOnly = rodando;
  $('ltTocar').disabled = !rodando && (!l.versos.length || i >= l.versos.length);
  $('ltVerso').disabled = !rodando || i >= l.versos.length;
  $('ltVoltar').disabled = $('ltZerar').disabled = !i;
  $('ltPausar').disabled = !rodando;
  $('ltSalvar').disabled = !i || !l.mudou;
  $('ltTirar').hidden = !lerEdicao(musicaId);
}

async function tocarParaMarcar(de) {
  if (sessao) encerrar();
  const l = letrando, minha = ++tentativa, ctx = new AudioContext();
  await ctx.resume();
  if (minha !== tentativa || letrando !== l) { ctx.close(); return; }
  const s = { ctx, saida: ctx.createGain(), entrada: 0 }, f = ctx.createBufferSource(), zero = ctx.currentTime + 0.1;
  s.saida.gain.value = volumeMelodia();
  s.saida.connect(ctx.destination);
  f.buffer = audio;
  f.connect(s.saida);
  f.start(zero, de);
  s.tempo = () => de + ctx.currentTime - zero - atrasoSaida(s);
  avisar('Aperte espaço quando cada verso começar.');
  comecar(s, () => {
    const t = s.tempo();
    if (t > audio.duration) { encerrar(); avisar('A música acabou. Clique em Salvar letra.'); }
    mostrarMarcacao(Math.min(t, audio.duration));
  });
}
function marcarVerso() {
  const l = letrando;
  if (!sessao || !sessao.tempo || l.tempos.length >= l.versos.length) return;
  if (sessao.pausada) { pausar(); return; }
  const t = Math.max(0, sessao.tempo()), antes = l.tempos.at(-1);
  if (antes !== undefined && t - antes < 0.25) return; // toque repetido sem querer
  l.tempos.push(t);
  l.mudou = true;
  if (l.tempos.length === l.versos.length) { encerrar(); avisar('Todos os versos marcados. Clique em Salvar letra.'); }
  mostrarMarcacao(t);
}
function desfazerVerso() {
  const t = letrando.tempos.pop();
  if (t === undefined) return;
  letrando.mudou = true;
  tocarParaMarcar(Math.max(0, t - 3)); // volta um pouco antes, para pegar o ritmo de novo
}
function salvarLetra() {
  if (sessao) encerrar();
  const l = letrando, { versos, tempos } = l, faltam = versos.length - tempos.length;
  const nova = { titulo: $('titulo').textContent, ...M.montarLetra(versos, tempos, audio.duration) }, texto = M.fazerUltraStar(nova);
  try {
    localStorage.setItem(chaveEdicao(musicaId), texto);
    localStorage.setItem(chaveRascunho(musicaId), JSON.stringify({ texto: l.texto, tempos }));
  } catch { mostrarMarcacao(0); avisar('Não deu para guardar a letra neste PC.', true); return; }
  letrando = null;
  document.body.classList.remove('letrando');
  escolher(M.lerUltraStar(texto), audio, $('titulo').textContent, vozGuia, musicaId);
  avisar('Letra guardada. ' + (faltam ? 'Faltam ' + faltam + ' versos: clique em Pôr letra para continuar. ' : '') + 'Clique em Cantar.');
}
async function tirarLetra() {
  if (!confirm('Apagar a letra que você pôs nesta música?')) return;
  const id = musicaId;
  try { localStorage.removeItem(chaveEdicao(id)); localStorage.removeItem(chaveRascunho(id)); } catch { /* não havia nada guardado */ }
  sairDaLetra();
  if (!id.startsWith('arquivo:')) { abrirPronta(id); return; }
  travar(true);
  $('parar').disabled = true;
  const escala = await escalaDoAudio(audio);
  travar(false);
  escolher({ ...M.melodiaLivre(audio.duration), escala }, audio, $('titulo').textContent, null, id);
  avisar('Letra apagada.');
}

$('porLetra').onclick = comecarLetra;
$('ltTexto').oninput = () => {
  const l = letrando;
  l.texto = $('ltTexto').value;
  l.versos = M.lerVersos(l.texto);
  l.tempos.length = Math.min(l.tempos.length, l.versos.length);
  l.mudou = true;
  mostrarMarcacao(0);
};
$('ltTocar').onclick = () => {
  if (sessao) { encerrar(); mostrarMarcacao(0); avisar('Parado. Dá para continuar de onde parou ou salvar.'); return; }
  tocarParaMarcar(Math.max(0, (letrando.tempos.at(-1) ?? 0) - 3));
};
$('ltVerso').onpointerdown = marcarVerso; // no aperto, não na soltura: é o tempo que conta
$('ltPausar').onclick = pausar;
$('ltVoltar').onclick = desfazerVerso;
$('ltZerar').onclick = () => {
  if (!confirm('Apagar os tempos marcados e começar de novo? O texto fica.')) return;
  if (sessao) encerrar();
  letrando.tempos = [];
  letrando.mudou = true;
  mostrarMarcacao(0);
};
$('ltSalvar').onclick = salvarLetra;
$('ltTirar').onclick = tirarLetra;
$('ltSair').onclick = () => { if (!letrando.mudou || confirm('Sair sem salvar a letra?')) { sairDaLetra(); avisar('Clique em Cantar.'); } };

// Espaço: marca o verso quando está pondo letra; no canto, pausa e continua.
addEventListener('keydown', (ev) => {
  if (ev.code !== 'Space' || !sessao || /TEXTAREA|SELECT/.test(ev.target.tagName) && !ev.target.readOnly || ev.target.type === 'text') return;
  if (!letrando && $('pausar').disabled) return;
  ev.preventDefault();
  if (ev.repeat) return;
  if (letrando) marcarVerso(); else pausar();
});
