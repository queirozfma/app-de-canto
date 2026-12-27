// Presets da área Autotune. Só números: quem faz o som é autotune-afinar.js e autotune-efeitos.js.
// Controles de 0 a 100. "vozes" são as harmonias: graus dentro da escala (2 = terça, 4 = quinta), oitava, cents, lado (-1 a 1) e atraso em segundos.
(function (raiz) {
  'use strict';
  const PRESETS = {
    doidao: {
      nome: 'Doidão', texto: 'Afinação dura, voz grave embaixo, muito espaço',
      controles: { forca: 100, velocidade: 100, dobra: 55, harmonia: 35, sujeira: 45, eco: 40, espaco: 60 },
      divisao: 0.75, telefone: 'nao',
      vozes: [{ graus: 2, lado: -0.6, atraso: 0.014 }, { graus: 4, lado: 0.6, atraso: 0.021 }],
    },
    natural: {
      nome: 'Natural', texto: 'Só segura a nota, quase sem aparecer',
      controles: { forca: 75, velocidade: 45, dobra: 0, harmonia: 0, sujeira: 5, eco: 0, espaco: 18 },
      divisao: 0.5, telefone: 'nao',
      vozes: [{ graus: 2, lado: -0.5, atraso: 0.016 }, { graus: -2, lado: 0.5, atraso: 0.023 }],
    },
    robo: {
      nome: 'Robô', texto: 'Tudo na mesma nota, até a fala',
      controles: { forca: 100, velocidade: 100, dobra: 35, harmonia: 30, sujeira: 60, eco: 15, espaco: 15 },
      divisao: 0.5, telefone: 'nao', umaNota: true,
      vozes: [{ graus: 4, lado: -0.4, atraso: 0 }, { oitava: 1, lado: 0.4, atraso: 0 }],
    },
    coro: {
      nome: 'Coro largo', texto: 'Várias de você, abertas dos dois lados',
      controles: { forca: 90, velocidade: 75, dobra: 25, harmonia: 80, sujeira: 10, eco: 15, espaco: 70 },
      divisao: 1, telefone: 'nao',
      vozes: [
        { cents: -9, lado: -0.9, atraso: 0.019 }, { cents: 8, lado: 0.9, atraso: 0.027 },
        { graus: 2, lado: -0.6, atraso: 0.023 }, { graus: 4, lado: 0.6, atraso: 0.031 }, { graus: -3, lado: 0.2, atraso: 0.012 },
      ],
    },
    telefone: {
      nome: 'Telefone', texto: 'Voz fina de ligação, boa para resposta',
      controles: { forca: 100, velocidade: 90, dobra: 0, harmonia: 0, sujeira: 70, eco: 45, espaco: 20 },
      divisao: 0.75, telefone: 'toda',
      vozes: [{ graus: 2, lado: -0.5, atraso: 0.012 }, { graus: 4, lado: 0.5, atraso: 0.018 }],
    },
    fundo: {
      nome: 'Fundão', texto: 'Escura e distante, com frase sim, frase não no telefone',
      controles: { forca: 100, velocidade: 85, dobra: 90, harmonia: 10, sujeira: 30, eco: 55, espaco: 85 },
      divisao: 1, telefone: 'alternado', escura: true,
      vozes: [{ graus: 2, lado: -0.8, atraso: 0.025 }, { oitava: -1, cents: 12, lado: 0.8, atraso: 0.03 }],
    },
  };

  raiz.Autotune = Object.assign(raiz.Autotune || {}, { PRESETS });
})(window);
