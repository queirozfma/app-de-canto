# App de canto: proposta e versão de teste

25/12/2026. A versão de teste está pronta em `app-de-canto.html`, com uma melodia de domínio público. Para abrir: `COMO-ABRIR.txt`. Nada instalado, baixado ou publicado.

## App inteiro, 27/12/2026

O app passou a ter uma tela inicial com um botão por área. Quem cuida de cada uma está em [DIVISAO.md](DIVISAO.md).

- **Visual:** o padrão é o tema Madeira, com jeito de aparelho de estúdio: tampo e laterais de nogueira, visor âmbar e botões vermelhos. Felipe pediu, porque o Neon estava rosa demais e com cara de Paint. Neon, Grafite e Hacker continuam na tela inicial. Nada de arte nem logo do FL Studio ou da Akai.
- **Samples:** 23 kits de bateria, com até 8 sons por peça, feitos de cópias reduzidas da pasta de samples de Felipe (`ferramentas/fazer_kits.py`). O kit do DJ Coala volume 1 ficou de fora, porque não tem bumbo separado. Os 808 com altura firme também tocam melodia.
- **Pasta conectada:** qualquer som da pasta entra na batida, sem cópia. O seletor de pasta de verdade ainda não foi clicado num teste: a leitura foi conferida com uma pasta simulada de 5.002 sons.
- **VSTs:** não rodam dentro do app, porque são plugins do Windows que precisam de um programa como o FL Studio. O caminho é baixar o MIDI e abrir no FL.
- **Direitos:** `kits/`, `musicas/` e `estudos/` não saem do PC. Antes de um lançamento, conferir a licença de cada pacote de samples.
- **Revisão:** 12 erros achados e corrigidos, entre eles o editor que travava ao salvar durante a escuta e o microfone que ficava ligado sem botão de parar.
## Velocidade: ideias guardadas em 28/12/2026

A separação da voz passou para a placa de vídeo, com trava em 80 °C: de 4 a 6 minutos por música para 40 a 100 segundos, com máximo de 59 °C nas primeiras cinco. Ainda não feitas, só apontadas:

1. **Várias músicas numa abertura só do separador.** Numa música de 100 s, uns 56 s foram abrindo o programa e 27 s separando (medido uma vez).
2. **Whisper abre duas vezes por música,** para o idioma e para a letra. A primeira levou uns 14 s (medido uma vez).
3. **Karaokê: soltar da memória a música já aberta** (`karaoke-musica.js`). O arquivo dela, de 3,6 a 14 MB, fica guardado a cada troca. As Aulas já soltam. Pode ajudar no travamento, mas isso não foi medido.

Para revisar, chamar o agente `revisor-akita`, que só relata.

## Novidades de 27/12/2026, pedidas por quem toca flauta e pife
- **Grade fixa, igual piano roll:** os nomes das notas ficam parados à esquerda durante a música inteira. Nota fora da faixa de 30 aparece dobrada na oitava, com uma seta.
- **Corrigir notas:** editor na mesma grade, frase por frase. Arrastar, esticar, criar, dividir, apagar, desfazer, ouvir com a voz original, salvar e voltar ao automático. As correções ficam no app deste PC, não no arquivo da música.
- **Quem faz a melodia:** voz, flauta, pife, instrumentos em Si♭ e Mi♭ (com a nota que a pessoa lê) e outros em Dó. "Achar o tom mais fácil" escolhe o tom com mais notas da escala do instrumento.
- **Afinador:** nota, cents e frequência, com o Lá ajustável de 425 a 455 Hz.
- **Extração de notas refeita:** separa a voz do centro do coro dos lados, corrige oitava trocada e respeita notas repetidas. Numa voz criada pelo PC, com resposta conhecida, foi de 71% para 97% certas; tirada do meio de um beat, de 60% para 66%, e 79% em outra separação. Quase todo o resto é nota que falta.
- **Nas duas músicas reais o ganho foi pequeno:** contra a voz principal, Froid ficou igual (68% do tempo) e 333 foi de 77% para 81%. O número do app caiu (Froid 67% para 61%, 333 76% para 71%) porque ele compara com a voz junto do coro, e as notas novas ignoram o coro. Falta ouvir para dizer se ficou melhor.
- **Solo instrumental:** pasta `para-preparar\solo`. Uma flauta criada pelo PC, com acordes, baixo e bateria, deu 79% certas. O acompanhamento perde os acordes, que saem junto com o solo; a "Voz guia" traz os dois de volta.
- **Não testado:** flauta, pife e microfone de verdade.

## Novidades de 26/12/2026
- **Cantar livre:** Felipe canta qualquer coisa e o app mostra a nota. Verde: bem na nota. Laranja: um pouco alto ou baixo.
- **Abrir música:** aceita o `.txt` do UltraStar junto com o áudio. Só o áudio também toca, mas mostra apenas a nota da voz. Só o `.txt` toca a melodia com som de teste.
- **Notas:** controle para acertar as notas com a gravação, quando ficam adiantadas ou atrasadas.
- **Só letra:** vídeo de karaokê, sem a voz de quem canta, entra com a letra na hora certa e sem notas nem pontos. A letra é lida da tela pelo Windows, e o tempo vem da cor que pinta as palavras ou da hora em que o verso some. Instrumental sem letra na tela entra no modo livre.
- **Beat Triton:** o vídeo que Felipe baixou no desktop virou um botão. É um beat instrumental, sem voz e sem letra, então não há melodia de cantor para extrair.
- **Pontuação:** 10 pontos por segundo dentro da nota, com placar por nome. Rodada de 1 minuto ou música toda. O placar some ao trocar de música ou fechar a página.
- **Música sem arquivo de notas:** o app estima pelo som a escala que combina e dá ponto para as notas dela. No Triton deu Lá# menor (Si bemol menor), igual nos três terços do beat. É estimativa, não a melodia de uma música.
- **Bicho de 7 Cabeças (Froid part. Cynthia Luz):** instrumental, letra, notas e "Voz guia". A música inteira vale ponto. O máximo é 1.367 pontos.
- **Rap com nota:** o flow desliza, então cada pedaço da fala vira uma nota e a voz pode errar até 1 semitom. No canto, a folga é de meio semitom.
- **Como foi feita:** Demucs separou a voz, o Whisper transcreveu a letra e `ferramentas/fazer_notas.py` achou as notas. Tudo no PC. A voz original faz 61% na música inteira (canto 66%, rap 57%); a mesma voz fora de lugar faz 7%.
- **333 (Matuê):** pronta, com letra, notas e voz guia. O máximo é 1.388 pontos. A voz original faz 71% (canto 76%, rap 58%).
- **Mais músicas:** pôr os arquivos em `para-preparar` e abrir `PREPARAR-MUSICAS.bat`. Leva um pouco mais que a duração de cada música. As prontas aparecem na lista "Músicas prontas". O idioma da letra é reconhecido sozinho. As próximas estão em `para-preparar\LISTA.txt`.
- **Falhas conhecidas:** a letra é automática e pode ter erro; falta a letra até uns 30 segundos; coro e vozes dobradas podem dar nota errada.
- **Programa do Windows:** `programa\App de Canto.exe`, com janela própria e atalho na área de trabalho. Usa o mesmo `app-de-canto.html`, então toda mudança vale para os dois. Para refazer: `ferramentas\fazer-programa.ps1`. As peças do WebView2 foram copiadas do Office deste PC; para distribuir o app, baixar o pacote oficial da Microsoft.
- **No karaokê:** mudar o tom (até 3 tons para cima ou para baixo), cantar mais devagar, treinar um trecho em volta e ouvir o replay da própria voz. A voz só é guardada se a caixa for marcada, e fica na memória.
- **Estúdio (`estudio.html`):** a voz vira 8 instrumentos, ao vivo ou gravada; beatbox vira bumbo, caixa e chimbal; camadas em volta; coro no tom; saída em MIDI e WAV. Os sons são criados pelo app, sem samples.
- **Limites do Estúdio:** as camadas somem ao fechar; ao vivo há um atraso de uns 0,1 segundo; o beatbox só foi testado com bateria gerada pelo PC.
- **Batalha (`batalha.html`):** pedido de Felipe em 31/12/2026. Dois jogadores, com dois microfones ou por turnos, placar e multiplicador.
- **Outros jogos com amigos:** Felipe deixou de fora por enquanto (eco, voz que controla).
- **Pontuação opcional:** a caixa "Pontuação" liga e desliga pontos e placar.
- **Demucs:** instalado com o ok de Felipe em `D:\claude\Rotina\ferramentas\separador`. Para tirar, basta apagar a pasta.
- **Uso só em casa:** a pasta `musicas` contém o beat e as músicas inteiras, com letra. Tirar antes de publicar ou enviar.
- **Limites:** dueto mostra só a primeira voz; música que muda de velocidade no arquivo é recusada; fala livre não cobra nota, nem o rap de arquivos feitos por outras pessoas.
- **Testado sem voz real:** 72 de 72 testes de conta; uma música gerada pelo PC, com arquivo de notas, deu 98% no tom. Falta testar com um arquivo UltraStar de verdade.

## O que foi testado em 25/12/2026, sem voz real
Testado no Edge, com som mudo e tons gerados pelo PC. As contas podem ser repetidas abrindo `testes.html`.

- **Notas:** os 24 testes daquele dia passaram. O pior erro foi 0,21 semitom, com chiado de fundo.
- **Página, melodia inteira:** voz afinada e uma oitava abaixo, 100% no tom; desafinada em 2 semitons, 0% no tom; silêncio, nenhuma nota.
- **Caminho do microfone:** com um microfone simulado e atrasado, "Medir atraso" achou 210 ms, e o canto uma oitava abaixo deu 97% no tom.
- **Microfone:** só é pedido no clique e desliga no Parar e no fim. A página não carrega nada da internet e bloqueia envios.

**Só a voz real vai mostrar:** se a leitura acompanha voz com ar, vibrato e notas escorregadas; o atraso do microfone e do fone de Felipe; o eco sem fone; se o volume mínimo serve para o microfone; e se as cores ajudam a corrigir o tom.

**Ideia de Felipe:** escolher uma música, cantar no microfone e ver ao vivo a nota que a voz atinge e a nota que deveria atingir. Em cima, um círculo com as 12 notas; embaixo, a melodia correndo numa linha do tempo. Voz e nota certa em cores diferentes.

## O que já existe
- **Karaoke Party:** site sueco [lançado em 2008](https://www.prlog.org/10107008-sing-karaoke-and-compete-with-friends-on-unique-site.html). O endereço não abriu em 25/12/2026. Há vídeo publicado em outubro de 2015, então o "fechou em 2011" do AlternativeTo não bate. A data do fim não foi confirmada.
- **[AllKaraoke](https://github.com/Asvarox/allkaraoke):** o mais próximo. Roda no navegador, detecta o tom, código livre (MIT), música pelo YouTube.
- **[UltraStar Deluxe](https://github.com/UltraStar-Deluxe/USDX):** jogo livre (GPL) para instalar no PC. Usa um arquivo de texto com [início, duração, nota e sílaba](https://usdx.eu/format).
- Não achei nenhum com o círculo de notas. A busca foi curta.

## O que copiar da experiência
A ideia é recriar o Karaoke Party a partir de registros públicos, com código, nome e visual próprios. Nada de marca, arte ou músicas do site.

Vi trechos de dois vídeos: [2012, em sueco](https://www.youtube.com/watch?v=3Thk7zJqeLU&t=180s) e [2015, em inglês, com visual novo](https://www.youtube.com/watch?v=ipD4hVGRQmM&t=330s). Felipe confirmou em 25/12/2026 que é esse o site.

| Parte | Visto nos vídeos | No nosso app |
|---|---|---|
| **Ao cantar** | Barras cinza com a melodia, mais altas para notas mais agudas, e a sílaba embaixo. Uma linha vertical anda pela frase | Copiar a ideia |
| **Voz** | Verde dentro da barra no acerto. Fora dela, blocos na altura cantada: amarelo, laranja ou vermelho | Copiar a ideia, com cores próprias |
| **Letra** | Verso atual grande, colorido conforme avança; o próximo, menor, embaixo | Copiar |
| **Pontos** | Barra e número no alto, ao vivo. No fim: total, um boneco com um título e a posição no dia, na semana e no mês | Feito em 26/12: pontos ao vivo e placar por nome |
| **Antes de cantar** | Com voz guia (fácil) ou instrumental (difícil), gravação opcional e mudança de tom. Dueto em 2015 | Depois |
| **Escolha** | Busca, gênero, década e ordem por artista, nome, popularidade ou data. A tela de 2012 citava 1.182 músicas | Começar com uma música |

- **Suposto:** a cor muda conforme a distância da nota certa. Não achei como os pontos eram calculados nem se cantar em outra oitava valia.
- **Círculo de notas:** não apareceu nos trechos vistos. Fica como a novidade de Felipe.
- **Não consultado:** as cópias do site no Wayback Machine.

## O ponto difícil: de onde vem a melodia certa
O áudio comum não diz qual é a nota da voz. Alguém ou algum programa precisa escrever isso.

| Caminho | Qualidade | Direitos |
|---|---|---|
| **Arquivo UltraStar** | Melhor ponto de partida: já traz notas, tempo e letra. Depende de quem fez e precisa casar com a mesma gravação | Arquivo feito por fã não dá direito sobre a música nem a letra |
| **MIDI** | Notas exatas, mas é preciso achar a trilha da voz, que pode faltar ou ser simplificada. Não casa sozinho com a gravação | A composição continua protegida, mesmo em MIDI |
| **Extrair a voz da gravação** | Serve para quase qualquer música, mas erra com coro, efeito e rap; pede revisão. O [UltraSinger](https://github.com/rakuri255/UltraSinger) faz isso | O próprio projeto pede uso só com músicas Creative Commons |

**Recomendo:** arquivo UltraStar primeiro; extrair a voz só se não houver. Uso pessoal e publicação são casos diferentes: antes de publicar, conferir direitos de música, letra e gravação.

## Menor versão que já dá para cantar
**Entra:** uma página aberta no próprio PC, no Chrome ou Edge; uma melodia de teste tocada pelo app; depois uma música, com áudio e arquivo de notas que Felipe já tenha; círculo, linha do tempo e letra. O som do microfone é analisado na hora, sem gravar nem enviar.

**Fica de fora:** catálogo, busca de músicas, YouTube, pontuação, contas, celular, dois cantores, extração automática e publicação.

**Cuidados**
- **Atraso do microfone:** teste inicial com cliques e palmas, mais um ajuste manual. O app desconta esse tempo ao comparar.
- **Eco:** cantar de fone. Sem fone, o app pode ler a música em vez da voz. Desligar os filtros de voz do navegador, que podem distorcer o canto.
- **Oitava:** Dó grave e Dó agudo contam como a mesma nota. O círculo já junta as oitavas; a linha aproxima a voz da melodia e avisa "1 oitava abaixo".
- **Rap e fala:** quase não têm nota fixa. A primeira música precisa ser cantada.

**Funcionou se** (a meta 1 e a 2 passaram com tons do PC; o resto depende de voz real ou ainda não foi testado):
1. Tons gerados pelo PC aparecem com a nota certa, com erro de até um quarto de semitom.
2. Cantar a melodia de teste acende a nota certa, inclusive uma oitava abaixo; errar de propósito aparece como erro.
3. A resposta parece imediata: até 0,15 s na tela.
4. Com a internet desligada, continua funcionando.
5. Felipe canta uma música inteira e entende, sem explicação, se deve subir ou descer.

**Próximo passo:** quando Felipe quiser, cantar a melodia de teste. Depois, escolher a primeira música, que define qual caminho da melodia usar.
