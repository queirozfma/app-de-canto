// Tema e menu do cabeçalho, comuns a todas as telas. O tema fica guardado neste PC.
'use strict';
window.Tema = (() => {
  // "pronta: false" deixa a área fora do menu e apagada na tela inicial, porque a página ainda não existe.
  const AREAS = [
    { id: 'karaoke', nome: 'Karaokê', pagina: 'app-de-canto.html', pronta: true, texto: 'Cante e veja na hora se está no tom.' },
    { id: 'aulas', nome: 'Aulas', pagina: 'aulas.html', pronta: false, texto: 'Melodia, ritmo e harmonia para estudar com o seu instrumento.' },
    { id: 'sampler', nome: 'Sampler Maker', pagina: 'sampler.html', pronta: false, texto: 'Corte um som, espalhe nos pads e toque.' },
    { id: 'autotune', nome: 'Autotune', pagina: 'autotune.html', pronta: false, texto: 'Grave a voz e jogue um efeito doidão por cima.' },
    { id: 'estudio', nome: 'Estúdio', pagina: 'estudio.html', pronta: true, texto: 'A voz vira instrumento, a boca vira bateria. Monte a batida com os seus samples.' },
  ];
  const TEMAS = { neon: 'Neon', grafite: 'Grafite', hacker: 'Hacker' }, ouvintes = [];
  let atual = 'neon';
  try { atual = localStorage.getItem('canto-tema') || 'neon'; } catch { /* fica o neon */ }
  if (!TEMAS[atual]) atual = 'neon';
  document.documentElement.dataset.tema = atual;
  const cores = {};
  function lerCores() {
    const e = getComputedStyle(document.documentElement);
    for (const n of ['fundo', 'painel', 'linha', 'texto', 'apagado', 'certa', 'voz', 'perto', 'longe', 'escura', 'risco', 'visor']) cores[n] = e.getPropertyValue('--' + n).trim();
  }
  function mudar(novo) {
    atual = novo;
    document.documentElement.dataset.tema = novo;
    try { localStorage.setItem('canto-tema', novo); } catch { /* vale só nesta vez */ }
    lerCores();
    ouvintes.forEach((f) => f());
  }
  lerCores();
  function montarMenu() {
    const nav = document.querySelector('.topo nav'), aqui = location.pathname.split('/').pop();
    if (!nav) return;
    nav.replaceChildren(...[{ nome: 'Início', pagina: 'inicio.html', pronta: true }, ...AREAS].filter((a) => a.pronta).map((a) => {
      const aba = document.createElement(a.pagina === aqui ? 'b' : 'a');
      aba.className = 'aba'; aba.textContent = a.nome;
      if (a.pagina !== aqui) aba.href = a.pagina;
      return aba;
    }));
  }
  addEventListener('DOMContentLoaded', () => {
    montarMenu();
    const s = document.createElement('select');
    s.id = 'tema'; s.setAttribute('aria-label', 'Tema');
    for (const [id, nome] of Object.entries(TEMAS)) { const o = document.createElement('option'); o.value = id; o.textContent = 'Tema ' + nome; s.append(o); }
    s.value = atual;
    s.onchange = () => mudar(s.value);
    document.querySelector('.topo').append(s);
  });
  // Desenha a onda do som, como o visor dos programas de música.
  function onda(tela, x) {
    const d = devicePixelRatio || 1, w = tela.clientWidth, h = tela.clientHeight;
    if (!w) return;
    if (tela.width !== Math.round(w * d)) { tela.width = Math.round(w * d); tela.height = Math.round(h * d); }
    const g = tela.getContext('2d');
    g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h);
    g.strokeStyle = cores.voz; g.lineWidth = 1.5; g.shadowColor = cores.voz; g.shadowBlur = 6;
    g.beginPath();
    for (let i = 0; i < w; i++) { const v = x ? x[Math.floor(i / w * x.length)] * 3 : 0, y = h / 2 - Math.max(-1, Math.min(1, v)) * (h / 2 - 2); if (i) g.lineTo(i, y); else g.moveTo(i, y); }
    g.stroke();
  }
  return { AREAS, cores, onda, aoMudar: (f) => ouvintes.push(f) };
})();
