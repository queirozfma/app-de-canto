# Quem cuida de quê no app

Pedido de Felipe em 27/12/2026: o app é um só, com um botão para cada área. A conversa Projetos musicais cuida do app inteiro, e cada área tem a própria conversa, embaixo dela na barra.

| Conversa | Cuida de | Arquivos que ela pode mudar |
|---|---|---|
| **Projetos musicais** | O app inteiro: tela inicial, visual, contas comuns, programa do Windows, Estúdio | `inicio.html`, `inicio.js`, `inicio-*`, `estilo.css`, `tema.js`, `motor.js`, `som.js`, `testes.html`, `estudio.html`, `estudio.js`, `estudio-*`, `pasta.js`, `kits/`, `ferramentas/fazer_kits.py`, `ferramentas/programa*`, `ferramentas/fazer-programa.ps1`, `ferramentas/testar.ps1`, `ferramentas/testes-programa.ps1`, `COMO-ABRIR.txt`, `IDEIA.md`, este arquivo |
| **Aulas** | O que o Breno pediu: melodia, ritmo e harmonia | `aulas.html`, `aulas.js`, `aulas.css`, `aulas-*`, `estudos/`, `ferramentas/fazer_estudo.py` |
| **Karaokê** | Cantar com pontuação, batalha, notas das músicas, corretor | `app-de-canto.html`, `karaoke-*`, `batalha*`, `editor.js`, `musicas/`, `ferramentas/fazer_notas.py`, `ferramentas/empacotar.py`, `ferramentas/preparar*.ps1`, `ferramentas/casar_letra.py`, `ferramentas/limpar_letra.py`, `ferramentas/com_nome.py`, `ferramentas/testes_casar_letra.py` |
| **Autotune** | Presets de voz: afinação forte, dobras, eco e espaço | `autotune.html`, `autotune.js`, `autotune.css`, `autotune-*` |
| **Sampler Maker** | Pads no estilo MPC e SP-404: cortar, tocar e montar batida | `sampler.html`, `sampler.js`, `sampler.css`, `sampler-*` |

## Regras

- Todas trabalham na mesma pasta, com git, na `main`. Cada uma só muda os arquivos da sua linha e faz commit só deles, pelo nome (`git add arquivo`, nunca `git add -A`). Não trocar de branch nem desfazer commit de outra. O envio ao GitHub (`queirozfma/app-de-canto`, privado) é só da conversa principal, depois de conferir. Não mudar o repositório para público nem convidar ninguém sem Felipe pedir.
- Músicas, letras, kits e samples ficam fora do git (`.gitignore`).
- O PC tem 8 GB de memória: um navegador de teste por vez em cada conversa, e nada pesado (separação de voz) junto com testes.
- Precisou de algo num arquivo de outra: pedir com `SendMessage`, dizendo o que falta e por quê. Função nova só da sua área fica no seu próprio arquivo.
- Antes de uma mudança grande, guardar uma cópia dos seus arquivos no scratchpad.
- Toda tela carrega `tema.js` no `<head>` e usa o mesmo cabeçalho `.topo` de `estudio.html`. As cores vêm das variáveis de `estilo.css`, para todos os temas funcionarem. O padrão é o Madeira.
- A página não lê arquivos nem usa a internet (`connect-src 'none'`). Dados entram como `.js` com base64, ou por pasta que a pessoa escolhe.
- `ferramentas/testar.ps1` roda os testes de todas as áreas e tem que continuar passando inteiro. Para rodar só alguns: `-Paginas aulas-testes.html,testes.html`.

## Como escrever o código

Felipe pediu para seguir a linha do Fábio Akita. A base é o texto ["Clean Code pra Agentes de IA"](https://akitaonrails.com/2026/04/20/clean-code-para-agentes-de-ia/), adaptado ao que temos aqui:

- **Arquivo:** até 500 linhas, de preferência 200 a 300. Passou disso, dividir por assunto. Script grande fica em `.js`, não dentro do `.html`.
- **Função:** curta, de 4 a 20 linhas quando der, e com um trabalho só. No máximo 2 níveis de `if` ou laço; sair cedo em vez de aninhar.
- **Nome:** específico e fácil de achar com busca. Nada de `dados`, `processar` ou letra solta fora de conta curta.
- **Tipos:** sem Node aqui, JavaScript leva `@param` e `@returns` nas funções que outro arquivo usa. Python leva anotação de tipo.
- **Comentário:** o porquê, não o que a linha já diz. Não apagar comentário útil ao mexer.
- **Sem cópia:** a mesma conta em dois lugares vira uma função em `motor.js` ou `som.js` (pedir à conversa principal).
- **Teste:** função nova ganha teste, e todo erro corrigido ganha um teste que o pegaria. Tudo roda com `ferramentas/testar.ps1`.
- **Erro:** a mensagem diz o que veio e o que era esperado.
- **Passos pequenos:** uma mudança, teste, próxima. Arrumar o código faz parte de cada mudança, sem reescrever o que funciona só por estilo.

Fora da regra hoje: `estudio.js`, com 512 linhas.
