# Karaokê: como fizemos o "Pôr música nova"

Atualizado em 31/12/2026. A tela pede, o programa do Windows baixa e o `preparar.ps1` prepara.

## Escolhas
- **Preparo por etapas:** cada arquivo só ganha o nome certo quando está inteiro. Se parar no meio, chamar de novo pula o que terminou.
- **Letra colada:** o Cifra Club bloqueia programas, então a pessoa copia e cola. O tempo vem do Whisper e as palavras, da página. O alinhamento pode voltar ao começo de um verso, e por isso o refrão escrito uma vez vale nas repetições.
- **Trava de 80 °C:** separação e transcrição passam pelo mesmo vigia da placa. Passou do limite, seguem no processador.

- **Tabela e fila (31/12/2026):** cada linha é uma música. O programa baixa até 3 juntas e prepara uma por vez, por causa da memória da placa e do PC. Se o YouTube limitar os pedidos, espera 1 minuto e passa a baixar uma por vez; se limitar de novo, para de pedir até a pessoa clicar em Iniciar. A lista fica em `para-preparar\nova\fila.json`, gravada a cada mudança. Ao reabrir, a fila volta parada, porque o preparo deixa o PC pesado.
- **Andamento e tempo que falta:** cada etapa que termina é anotada em `para-preparar\nova\tempos.json`, com a duração da música e se rodou na placa ou no processador. O tempo previsto é a média das 20 últimas no mesmo lugar, vezes a duração da música nova. Sem medida, a tela diz "calculando". A porcentagem vem do baixador, do Demucs e do Whisper. Onde não há porcentagem, a tela mostra o tempo decorrido.
- **Barrinha:** cada etapa pesa o tempo medido dela. Sem todas as medidas, as seis pesam igual. Ela não volta, e só enche quando a música fica pronta. A barra geral recomeça só quando entra música nova na fila.
- **Trocar a letra depois de pronta:** a voz, o instrumental e a letra ouvida ficam guardados nas últimas 30 músicas (uns 35 MB numa música de 4 minutos, pela conta dos formatos). As 4 faixas separadas são apagadas, e por isso a tela de estudo não é refeita junto. Assim, só a letra e as notas são refeitas. Tirar a linha da tabela apaga esses arquivos, e a música continua no app.
- **Máximo da tabela:** o que cabe no disco, a 250 MB por música e com 10 GB de folga, até o teto de 200 linhas.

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
- **Parar que não parava:** com três downloads juntos, às vezes a fila recomeçava logo depois de "Parar". O sinal de parar era apagado pelo primeiro que terminava. Agora só "Iniciar" apaga. Lição: testar parar com vários em andamento, não com um.
- **Memória:** a primeira conta da letra guardava um objeto por casa da tabela. Com rap longo e página comprida, passaria de 1 GB pela estimativa. Com um byte por casa, o pico medido foi de 11 MB.
- **Trava incompleta:** o Whisper também usava a placa e ficou de fora do vigia até a revisão. Lição: listar todo programa que usa a placa antes de dizer que ela está protegida.
- **Erro calado:** no PowerShell, `Move-Item` que falha não para o script. Precisa de `-ErrorAction Stop`.

## Falta
- Rodar uma fila de verdade, com download e placa de vídeo.
- Medir se usar mais núcleos acelera o Whisper no processador. A medição parou porque o PC voltou a ser usado.

# Abrir música e pontos (31/12/2026)

## Abrir sem travar
- A música anterior sai da memória antes de a próxima ser aberta, e o texto do arquivo é apagado depois de lido (`musica-som.js`, também usado pela Batalha).
- O texto do som e a escala das músicas sem notas são processados em pedaços, com a tela livre entre eles. Beat Triton: de 1,28 s de tela parada para cerca de 0,1 s.
- Conferido com oito músicas seguidas: a memória oscila entre 570 e 1.150 MB e volta, sem acumular.

## Pontos
- As regras são as da Batalha, sem turbo nem trecho em dobro: Perfeito 100, Bom 60, e multiplicador x2, x3 e x4 com 4, 10 e 20 acertos seguidos.
- Só conta a voz que o karaokê já considera "no tom". Silêncio e voz 2 semitons fora deram zero com voz falsa.
- Música sem notas: cada 0,8 s de voz vale como uma nota da escala, e respirar não quebra a sequência.
- A "% no tom" continua a mesma conta de antes.
- Falta conferir com microfone de verdade.
