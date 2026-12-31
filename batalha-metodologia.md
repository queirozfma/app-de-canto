# Metodologia da batalha de karaokê

Feita em 31/12/2026, a pedido de Felipe, para dois microfones na virada do ano.

## Como funciona
- **Microfones:** dois aparelhos, um aparelho em estéreo (jogador 1 na esquerda, 2 na direita) ou por turnos, com qualquer microfone. Sem filtro de eco, ruído ou ganho.
- **Teste:** mede a sala com a música, depois cada voz sozinha. Daí saem o volume mínimo de cada um, a correção de microfone mais baixo e o limite de vazamento.
- **Vazamento:** a voz não conta quando a mesma nota está bem mais forte no outro microfone.
- **Pontos:** notas curtas se juntam em blocos de 0,4 s. Perfeito com 55% do tempo no tom, Bom com 22%. Qualquer oitava vale.
- **Ajuda de mira:** um botão liga e desliga para os dois, ligada por padrão. A voz não muda: o ponto é puxado para a nota quando está perto, e entrada atrasada ou falha curta da leitura não derrubam a nota. Acima de 1,8 semitom não conta. Três vozes falsas no nível normal (boa, média, ruim): desligada 47.900, 6.980 e 1.620; ligada 47.900, 24.820 e 6.220.
- **Turnos justos:** o programa joga a partida perfeita dos dois lados e corrige os pontos para os máximos ficarem iguais.

- **Vezes curtas:** a vez passa numa pausa de 0,25 s depois de 7 s, ou em qualquer nota depois de 11 s, mesmo no meio da frase.
- **Sem canto:** a tela conta os segundos até a voz voltar e mostra o próximo verso.
- **Turbo de quem está atrás:** enche até três vezes mais rápido, só quando cantam juntos. Em 80 disputas simuladas, quem cantava melhor ganhou todas.
- **Músicas indicadas:** a voz original passou pela pontuação nas 62 músicas. Abaixo de 80% de acerto, ou com vez de mais de 15 s, a música vai para "Menos indicadas".

## Como foi testado
- Contas: testes em `batalha-testes.html`.
- Partidas inteiras com vozes falsas em estéreo, que seguem o relógio do jogo: uma acerta, a outra erra de propósito.
- Música de verdade, 1 min e meio, com voz falsa: 60 quadros por segundo, 3 travadas acima de 50 ms em 5.979 quadros, uns 630 MB de memória no navegador.

## O que deu errado
- **Canais iguais:** a primeira conta dizia "mesmo som" sempre que uma voz sozinha vazava, porque o vazamento é uma cópia. Agora compara a proporção entre os lados quando cada um canta.
- **Notas depois do fim do áudio:** nunca eram julgadas e desequilibravam os turnos. Agora ficam de fora.

- **Medição sem fim:** o programa que mediu as 62 músicas não parou na última e gravou erro por três horas (740 MB). Medidor precisa de limite de tempo e de parar no primeiro erro.
- **Próximo verso vazio:** há notas transcritas sem sílaba. Agora vale o primeiro verso com letra.

## Falta
- Microfone de verdade, a mesa, a sala com caixa de som e a janela do App de Canto.
