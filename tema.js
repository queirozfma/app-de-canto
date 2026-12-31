// Tema e menu do cabeçalho, comuns a todas as telas. O tema fica guardado neste PC.
'use strict';
window.Tema = (() => {
  // "pronta: false" deixa a área fora do menu e apagada na tela inicial, porque a página ainda não existe.
  // "foraDoMenu: true" tem porta na tela inicial, mas só aparece no menu da própria página: falta espaço no cabeçalho.
  const AREAS = [
    { id: 'karaoke', nome: 'Karaokê', pagina: 'app-de-canto.html', pronta: true, texto: 'Cante e veja na hora se está no tom.' },
    { id: 'batalha', nome: 'Batalha', pagina: 'batalha.html', pronta: true, foraDoMenu: true, texto: 'Dois cantam, um placar. Com dois microfones ou revezando um só.' },
    { id: 'aulas', nome: 'Aulas', pagina: 'aulas.html', pronta: true, texto: 'Melodia, ritmo e harmonia para estudar com o seu instrumento.' },
    { id: 'sampler', nome: 'Sampler Maker', pagina: 'sampler.html', pronta: true, texto: 'Corte um som, espalhe nos pads e toque.' },
    { id: 'autotune', nome: 'Autotune', pagina: 'autotune.html', pronta: true, texto: 'Grave a voz e jogue um efeito doidão por cima.' },
    { id: 'estudio', nome: 'Estúdio', pagina: 'estudio.html', pronta: true, texto: 'A voz vira instrumento, a boca vira bateria. Monte a batida com os seus samples.' },
  ];
  const TEMAS = { madeira: 'Madeira', neon: 'Neon', grafite: 'Grafite', hacker: 'Hacker' }, ouvintes = [];
  const CHAVE = 'canto-tema-2'; // mudou de nome em 27/12/2026, para quem usava o Neon antigo já abrir no Madeira
  let atual = 'madeira';
  try { atual = localStorage.getItem(CHAVE) || atual; } catch { /* fica o Madeira */ }
  if (!TEMAS[atual]) atual = 'madeira';
  document.documentElement.dataset.tema = atual;
  const cores = {};
  function lerCores() {
    const e = getComputedStyle(document.documentElement);
    for (const n of ['fundo', 'painel', 'linha', 'texto', 'apagado', 'certa', 'voz', 'perto', 'longe', 'escura', 'risco', 'visor']) cores[n] = e.getPropertyValue('--' + n).trim();
  }
  function mudar(novo) {
    atual = novo;
    document.documentElement.dataset.tema = novo;
    try { localStorage.setItem(CHAVE, novo); } catch { /* vale só nesta vez */ }
    lerCores();
    ouvintes.forEach((f) => f());
  }
  lerCores();
  function montarMenu() {
    const nav = document.querySelector('.topo nav'), aqui = location.pathname.split('/').pop();
    if (!nav) return;
    nav.replaceChildren(...[{ nome: 'Início', pagina: 'inicio.html', pronta: true }, ...AREAS].filter((a) => a.pronta && (!a.foraDoMenu || a.pagina === aqui)).map((a) => {
      const aba = document.createElement(a.pagina === aqui ? 'b' : 'a');
      aba.className = 'aba'; aba.textContent = a.nome;
      if (a.pagina !== aqui) aba.href = a.pagina;
      return aba;
    }));
  }
  // Só na tela inicial: nas outras, o cabeçalho precisa do espaço para os botões da área.
  function montarEscolhaDeTema() {
    if (!document.getElementById('portas')) return;
    const s = document.createElement('select');
    s.id = 'tema'; s.setAttribute('aria-label', 'Tema');
    for (const [id, nome] of Object.entries(TEMAS)) { const o = document.createElement('option'); o.value = id; o.textContent = 'Tema ' + nome; s.append(o); }
    s.value = atual;
    s.onchange = () => mudar(s.value);
    document.querySelector('.topo').append(s);
  }
  addEventListener('DOMContentLoaded', () => { montarMenu(); montarEscolhaDeTema(); montarMadeira(); });
  // Ruído suave de 0 a 1: sorteio fixo em cada ponto inteiro, misturado no meio do caminho.
  function ruido(x, y) {
    const sorte = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
    const a = Math.floor(x), b = Math.floor(y), u = (x - a) ** 2 * (3 - 2 * (x - a)), v = (y - b) ** 2 * (3 - 2 * (y - b));
    return (sorte(a, b) * (1 - u) + sorte(a + 1, b) * u) * (1 - v) + (sorte(a, b + 1) * (1 - u) + sorte(a + 1, b + 1) * u) * v;
  }
  // Tom da nogueira num ponto: anéis largos, tortos de leve, com fibras finas por cima. "longo" segue o veio.
  function tomDaMadeira(longo, atraves) {
    const anel = atraves * 0.085 + 5 * ruido(longo * 0.0035, atraves * 0.018), faixa = Math.abs((anel % 1) - 0.5) * 2;
    return Math.min(1, 0.12 + 0.5 * faixa * faixa + 0.26 * ruido(longo * 0.03, atraves * 1.1) + 0.12 * ruido(longo * 0.4, atraves * 2.3));
  }
  /**
   * Pinta uma tábua de nogueira. É calculada aqui porque a página não carrega imagens.
   * @param {HTMLCanvasElement} tela
   * @param {number} w @param {number} h tamanho em pixels
   * @param {boolean} emPe veio na vertical
   */
  function pintarMadeira(tela, w, h, emPe) {
    if (!w || !h || (tela.width === w && tela.height === h)) return;
    tela.width = w; tela.height = h;
    const g = tela.getContext('2d'), tabua = g.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const tom = emPe ? tomDaMadeira(y, x + 300) : tomDaMadeira(x, y), p = (y * w + x) * 4;
      tabua.data[p] = 48 + 86 * tom; tabua.data[p + 1] = 26 + 54 * tom; tabua.data[p + 2] = 14 + 29 * tom; tabua.data[p + 3] = 255;
    }
    g.putImageData(tabua, 0, 0);
  }
  // O tema Madeira tem uma tábua no cabeçalho e uma em cada lateral. O CSS mostra e posiciona.
  function montarMadeira() {
    const topo = document.querySelector('.topo');
    if (!topo) return;
    const pecas = [['tabua topo-madeira', topo, false], ['tabua lado-esquerdo', document.body, true], ['tabua lado-direito', document.body, true]].map(([classe, dono, emPe]) => {
      const tela = document.createElement('canvas');
      tela.className = classe; tela.setAttribute('aria-hidden', 'true'); dono.append(tela);
      return { tela, emPe };
    });
    const pintar = () => { if (atual === 'madeira') for (const { tela, emPe } of pecas) pintarMadeira(tela, tela.clientWidth, tela.clientHeight, emPe); };
    new ResizeObserver(pintar).observe(topo);
    addEventListener('resize', pintar);
    ouvintes.push(pintar);
    pintar();
  }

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
