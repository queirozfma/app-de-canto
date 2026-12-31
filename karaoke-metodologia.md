# Karaokê: como fizemos o "Pôr música nova"

Atualizado em 31/12/2026. A tela pede, o programa do Windows baixa e o `preparar.ps1` prepara.

## Escolhas
- **Preparo por etapas:** cada arquivo só ganha o nome certo quando está inteiro. Se parar no meio, chamar de novo pula o que terminou.
- **Letra colada:** o Cifra Club bloqueia programas, então a pessoa copia e cola. O tempo vem do Whisper e as palavras, da página. O alinhamento pode voltar ao começo de um verso, e por isso o refrão escrito uma vez vale nas repetições.
- **Trava de 80 °C:** separação e transcrição passam pelo mesmo vigia da placa. Passou do limite, seguem no processador.

- **Tabela e fila (31/12/2026):** cada linha é uma música, e o programa faz uma por vez. A lista fica em `para-preparar\nova\fila.json`, gravada a cada mudança. Ao reabrir, a fila volta parada, porque o preparo deixa o PC pesado.
- **Trocar a letra depois de pronta:** as faixas separadas ficam guardadas nas últimas 30 músicas (cerca de 200 MB cada, por estimativa). Assim, só a letra e as notas são refeitas. Tirar a linha da tabela apaga essas faixas, e a música continua no app.

## Como o corte de "letra de outra música" foi escolhido
Em vez de chutar um número, medimos os dois lados com as músicas do app, sem mostrar nenhuma letra:
- letra trocada, em 128 pares: no máximo 3% bateu;
- letra certa com metade das palavras estragadas de propósito: de 31% a 44%.

O corte ficou em 12%, no meio do vão. Falta saber como se sai com muitas letras reais coladas.

## O que foi conferido
- Ponta a ponta no programa, com uma música de licença livre: feito pela conversa Projetos musicais.
- Whisper só no processador: letra certa, mas 8 minutos para 34 segundos de voz. A tela agora avisa que demora.
- Pasta `solo`, com separação de verdade e uma flauta feita pelo PC: funcionou. Algumas notas saem uma oitava abaixo, o que o app aceita.

- Fila: baixador e preparo de mentira, com erro no meio, link repetido, parar, fechar no meio e continuar.
- Letra trocada depois de pronta: preparo de verdade, com voz do PC e frase inventada. Levou 5 s e não ouviu a voz de novo.

## O que deu errado
- **Memória:** a primeira conta da letra guardava um objeto por casa da tabela. Com rap longo e página comprida, passaria de 1 GB pela estimativa. Com um byte por casa, o pico medido foi de 11 MB.
- **Trava incompleta:** o Whisper também usava a placa e ficou de fora do vigia até a revisão. Lição: listar todo programa que usa a placa antes de dizer que ela está protegida.
- **Erro calado:** no PowerShell, `Move-Item` que falha não para o script. Precisa de `-ErrorAction Stop`.

## Falta
- Rodar uma fila de verdade, com download e placa de vídeo.
- Medir se usar mais núcleos acelera o Whisper no processador. A medição parou porque o PC voltou a ser usado.
