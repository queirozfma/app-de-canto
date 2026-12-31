# Testes do "Pôr música nova" no programa: links, nomes, etapas e fila. Não usa a internet nem a placa de vídeo: o baixador e o preparo são de mentira.
# Uso: powershell -NoProfile -ExecutionPolicy Bypass -File ferramentas\testes-programa.ps1
$ErrorActionPreference = 'Stop'
$pasta = Join-Path $env:TEMP "canto-programa-$PID"
New-Item -ItemType Directory -Force "$pasta\ferramentas", "$pasta\para-preparar" | Out-Null
$script:certos = 0; $script:falhas = @()
function Test-Que([string]$Nome, [bool]$Passou, [string]$Detalhe) {
  if ($Passou) { $script:certos++ } else { $script:falhas += "FALHOU · $Nome · $Detalhe" }
}
Add-Type -Path "$PSScriptRoot\programa-links.cs", "$PSScriptRoot\programa-processo.cs", "$PSScriptRoot\programa-nova.cs", "$PSScriptRoot\programa-fila.cs", "$PSScriptRoot\programa-medidas.cs" -ReferencedAssemblies System, System.Core, System.Web.Extensions

# ---------- Links ----------
$id = 'a1B2c3D4_-x'
foreach ($bom in "https://www.youtube.com/watch?v=$id", "https://youtu.be/${id}?si=abc", "https://music.youtube.com/watch?v=$id&list=RD123", "https://m.youtube.com/watch?app=x&v=$id", "https://youtube.com/shorts/$id", "  https://www.youtube.com/live/$id  ") {
  Test-Que "Aceita $bom" ([Links]::IdDoVideo($bom) -ceq $id) ([Links]::IdDoVideo($bom))
}
foreach ($ruim in '', 'oi', "http://www.youtube.com/watch?v=$id", 'https://www.youtube.com/playlist?list=PL123', 'https://www.youtube.com/watch?v=curto', "https://www.youtube.com/watch?v=$id`" & calc", "https://youtube.com.golpe.com/watch?v=$id",
  "https://golpe.com/watch?v=$id", "https://www.youtube.com@golpe.com/watch?v=$id", "https://www.youtube.com:8443/watch?v=$id", "https://www.youtube.com/results?search_query=$id", "file:///C:/watch?v=$id", "--exec calc") {
  Test-Que "Recusa '$ruim'" ($null -eq [Links]::IdDoVideo($ruim)) ([Links]::IdDoVideo($ruim))
}
$cifra = 'https://www.cifraclub.com.br/banda-x/musica-y/'
foreach ($bom in $cifra, 'https://www.cifraclub.com.br/banda-x/musica-y', 'https://m.cifraclub.com.br/banda-x/musica-y/?utm=1#tom', 'https://cifraclub.com.br/banda-x/musica-y/simplificada.html') {
  Test-Que "Aceita $bom" ([Links]::PaginaCifra($bom) -eq $cifra) ([Links]::PaginaCifra($bom))
}
Test-Que 'Mantém a página só da letra' ([Links]::PaginaCifra("${cifra}letra/") -eq "${cifra}letra/") ([Links]::PaginaCifra("${cifra}letra/"))
foreach ($ruim in '', 'https://www.cifraclub.com.br/', 'https://www.cifraclub.com.br/banda-x/', 'http://www.cifraclub.com.br/banda-x/musica-y/', 'https://cifraclub.com.br.golpe.com/a/b/', 'https://www.letras.mus.br/a/b/', 'https://www.cifraclub.com.br/a/b"&calc/') {
  Test-Que "Recusa '$ruim'" ($null -eq [Links]::PaginaCifra($ruim)) ([Links]::PaginaCifra($ruim))
}
Test-Que 'Nome perde o que o Windows não aceita' ([Links]::LimparNome("  A/B: `"C`"`r`n- D?. ") -eq 'A B C - D') ([Links]::LimparNome("  A/B: `"C`"`r`n- D?. "))
Test-Que 'Barra em pé vira traço' ([Links]::LimparNome('Fulana | Canção') -eq 'Fulana - Canção') ([Links]::LimparNome('Fulana | Canção'))
Test-Que 'Nome não sai da pasta' ([Links]::LimparNome('..\..\x') -notmatch '\\') ([Links]::LimparNome('..\..\x'))
Test-Que 'Nome comprido é cortado' ([Links]::LimparNome('a' * 300).Length -eq 120) ''

# ---------- Medidas, barra e tempo que falta ----------
$m = New-Object Medidas "$pasta\medidas-de-teste.json"
$agora = [DateTime]::UtcNow
function New-Pedido([hashtable]$Campos) { $p = New-Object Pedido; $p.Duracao = 200; $p.InicioEtapa = $p.InicioOnde = $agora; foreach ($c in $Campos.Keys) { $p.$c = $Campos[$c] }; $p }
$p = New-Pedido @{ Situacao = 'andando'; Etapa = 'separar' }
Test-Que 'Sem medida, não chuta o tempo' ($null -eq $m.Faltas([Pedido[]]@($p), $agora)[$p]) ''
Test-Que 'Sem medida, a barra anda por etapas' ([Math]::Round($m.Barra($p, $agora)) -eq 17) $m.Barra($p, $agora)
# Música de 100 s: baixar 10, separar 20, transcrever 30, letra 1, notas 4, montar 5.
$i = 0; foreach ($s in 10, 20, 30, 1, 4, 5) { $m.Anotar([Medidas]::Etapas[$i], $(if ($i -in 1, 2) { 'placa' } else { '' }), 100, $s); $i++ }
$b2 = New-Pedido @{ Baixada = $true }; $c2 = New-Pedido @{}
$f = $m.Faltas([Pedido[]]@($p, $b2, $c2), $agora)
Test-Que 'O tempo segue a duração da música, e a fila soma um preparo por vez' ($f[$p] -eq 120 -and $f[$b2] -eq 240 -and $f[$c2] -eq 360) "$($f[$p]) $($f[$b2]) $($f[$c2])"
$p.Porcento = 50
Test-Que 'Com porcentagem de verdade, a conta usa o ritmo dela' ($m.Faltas([Pedido[]]@($p), $agora.AddSeconds(10))[$p] -eq 90) $m.Faltas([Pedido[]]@($p), $agora.AddSeconds(10))[$p]
$p.Barra = $m.Barra($p, $agora); $antes = $p.Barra
Test-Que 'Cada etapa pesa o seu tempo na barra' ([Math]::Round($antes, 1) -eq 28.6) $antes
$p.Onde = 'processador'; $p.Porcento = 1
Test-Que 'No processador sem medida, volta a calcular' ($null -eq $m.Faltas([Pedido[]]@($p), $agora)[$p]) ''
$m.Anotar('separar', 'processador', 100, 500); $m.Anotar('separar', 'placa', 100, 20)
Test-Que 'No processador, a conta cresce e a barra não volta' ($m.Faltas([Pedido[]]@($p), $agora)[$p] -eq 1080 -and $m.Barra($p, $agora) -eq $antes) $m.Faltas([Pedido[]]@($p), $agora)[$p]
$p.Etapa = 'montar'; $p.Onde = ''; $p.Porcento = $null
Test-Que 'A barra não enche antes de terminar, mesmo demorando' ($m.Barra($p, $agora.AddHours(1)) -lt 100 -and $m.Faltas([Pedido[]]@($p), $agora.AddHours(1))[$p] -gt 0) ''
$p.Situacao = 'pronta'
Test-Que 'Pronta enche a barra' ($m.Barra($p, $agora) -eq 100) ''
$p = New-Pedido @{ JaPronta = $true }
Test-Que 'Trocar a letra conta só as três últimas etapas' ([Math]::Round($m.Faltas([Pedido[]]@($p), $agora)[$p], 3) -eq 20) $m.Faltas([Pedido[]]@($p), $agora)[$p]

# ---------- Fila ----------
# Baixador de mentira: anota que rodou, e falha ou trava se houver um arquivo pedindo (para todos ou só para um vídeo).
Add-Type -OutputType ConsoleApplication -OutputAssembly "$pasta\baixador.exe" -TypeDefinition @'
using System; using System.IO;
class B { static int Main(string[] o) {
  Console.OutputEncoding = new System.Text.UTF8Encoding(false);
  string link = o[o.Length - 1], id = link.Substring(link.Length - 11);
  for (int vez = 0; ; vez++) try { File.AppendAllText(@"..\baixou.log", link + "\n"); break; } catch (IOException) { if (vez > 50) throw; System.Threading.Thread.Sleep(20); } // três escrevem juntos
  if (File.Exists(@"..\travar")) System.Threading.Thread.Sleep(60000);
  if (File.Exists(@"..\limitar")) { Console.Error.WriteLine("ERROR: HTTP Error 429: Too Many Requests"); return 1; }
  if (File.Exists(@"..\falhar-" + id)) { Console.Error.WriteLine("ERROR: Private video"); return 1; }
  Console.WriteLine("ARTISTA Fulano"); Console.WriteLine("TITULO Canção \"boa\" " + id.Substring(0, 2)); Console.WriteLine("DURACAO 200"); Console.WriteLine("BAIXA 500|1000|250.5"); Console.WriteLine("BAIXA NA|NA|NA");
  File.WriteAllText("audio.m4a", "som"); return File.Exists(@"..\falhar-no-fim") ? 1 : 0; } }
'@
# Preparo de mentira, com as mesmas marcas do de verdade: com pronta.txt na pasta, não refaz nada.
@'
param([string]$Trabalho, [string]$Parte)
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false
$nova = Split-Path $Trabalho; $id = Split-Path $Trabalho -Leaf
Add-Content "$nova\preparo.log" "$Parte $id"
if ($Parte -eq 'audio') { 'ETAPA separar'; 'ONDE placa'; 'PORCENTO 40'; Start-Sleep -Milliseconds 300; 'ETAPA transcrever'; 'ONDE placa'; 'DETALHE a placa esquentou'; 'ONDE processador'; Start-Sleep -Milliseconds 200; exit 0 }
if (Test-Path "$Trabalho\pronta.txt") { "PRONTA fulano-$id"; exit 0 }
if (Test-Path "$nova\falhar-montar") { 'ERRO não consegui tirar as notas, ver C:\pasta\notas.log'; exit 1 }
if (Test-Path "$Trabalho\letra.txt") { Add-Content "$nova\letras.log" (Get-Content "$Trabalho\letra.txt" -Encoding UTF8) -Encoding UTF8 } else { 'AVISO letra automática' }
'ETAPA letra'
while (Test-Path "$nova\segurar-montar") { Set-Content "$nova\segurando" 1; Start-Sleep -Milliseconds 50 }
Set-Content "$Trabalho\pronta.txt" 1
"PRONTA fulano-$id"
'@ | Set-Content "$pasta\ferramentas\preparar.ps1" -Encoding utf8
$nova = "$pasta\para-preparar\nova"
$a, $b, $c = 'AAAAAAAAAAA', 'BBBBBBBBBBB', 'CCCCCCCCCCC'
function New-Fila { $n = New-Object Fila $pasta, $null; $n.Baixador = "$pasta\baixador.exe"; $n.PausaDoLimite = 300; $n.EspacoLivre = [Func[long]] { 1TB }; $n }
function Send-Pedido($N, [hashtable]$Pedido) { $N.Recusa = ''; $N.Receber((ConvertTo-Json $Pedido -Compress -Depth 5)) }
function Send-Links($N, [string[]]$Videos) { Send-Pedido $N @{ tipo = 'comecar'; linhas = @($Videos | ForEach-Object { @{ link = "https://youtu.be/$_"; autorizado = $true } }) } }
function Wait-Parada($N) { for ($i = 0; $i -lt 300 -and $N.Trabalhando; $i++) { Start-Sleep -Milliseconds 100 }; Get-Situacoes $N }
function Wait-Arquivo([string]$Arquivo) { for ($i = 0; $i -lt 150 -and -not (Test-Path $Arquivo); $i++) { Start-Sleep -Milliseconds 100 } }
function Get-Situacoes($N) { ($N.Retrato()['linhas'] | ForEach-Object { $_['situacao'] }) -join ',' }
function Get-Linha($N, [string]$Video) { $N.Retrato()['linhas'] | Where-Object { $_['video'] -ceq $Video } }
function Read-Registro([string]$Nome) { if (Test-Path "$nova\$Nome") { @(Get-Content "$nova\$Nome" -Encoding UTF8) -join ',' } }
function Clear-Registros { Remove-Item "$nova\*.log" -Force -Confirm:$false }
function Clear-Fila($N) { foreach ($l in $N.Retrato()['linhas']) { Send-Pedido $N @{ tipo = 'tirar'; video = $l['video'] } } }
try {
  $n = New-Fila
  $n.Receber('isto não é json'); $n.Receber('[1]'); $n.Receber('null'); $n.Receber('{"tipo":"comecar","linhas":"x"}'); $n.Receber('{"tipo":"comecar"}')
  Test-Que 'Mensagem estragada não faz nada' ($n.Retrato()['linhas'].Count -eq 0 -and -not $n.Trabalhando) ''
  Send-Pedido $n @{ tipo = 'comecar'; linhas = @(@{ link = 'https://golpe.com'; autorizado = $true }) }
  Test-Que 'Link errado é recusado' ($n.Recusa -like 'link:*') $n.Recusa
  Send-Pedido $n @{ tipo = 'comecar'; linhas = @(@{ link = "https://youtu.be/$a"; cifra = 'https://golpe.com/a/b'; autorizado = $true }) }
  Test-Que 'Cifra errada é recusada' ($n.Recusa -like 'cifra:*') $n.Recusa
  foreach ($nao in $false, 'true', 1, $null) {
    Send-Pedido $n @{ tipo = 'comecar'; linhas = @(@{ link = "https://youtu.be/$a"; autorizado = $nao }) }
    Test-Que "Sem autorização ('$nao') não baixa" ($n.Recusa -like 'autorizado:*' -and -not (Test-Path "$nova\baixou.log")) $n.Recusa
  }

  # Três de uma vez, com erro na do meio.
  Set-Content "$nova\falhar-$b" 1
  Send-Links $n $a, $b, $c
  $s = Wait-Parada $n
  Test-Que 'Erro no meio não para as outras' ($s -eq 'pronta,erro,pronta') $s
  Test-Que 'Baixa cada uma uma vez, só com o link montado' (((Get-Content "$nova\baixou.log" | Sort-Object) -join ',') -ceq (($a, $b, $c | ForEach-Object { "https://www.youtube.com/watch?v=$_" }) -join ',')) (Read-Registro 'baixou.log')
  Test-Que 'O preparo faz uma até o fim antes de começar outra' ((Read-Registro 'preparo.log') -cin "audio $a,montar $a,audio $c,montar $c", "audio $c,montar $c,audio $a,montar $a") (Read-Registro 'preparo.log')
  $l = Get-Linha $n $b
  Test-Que 'O erro diz a etapa e o motivo' ($l['etapa'] -eq 'baixar' -and $l['erro'] -like 'O vídeo não está disponível.' -and $l['tecnico'] -eq 'ERROR: Private video') "$($l['etapa']) $($l['erro'])"
  $l = Get-Linha $n $a
  Test-Que 'Nome sai do artista e do título' ($l['nome'] -eq 'Fulano - Canção boa AA') $l['nome']
  Test-Que 'Sem letra colada, avisa que é automática' ($l['avisos'] -contains 'letra automática') "$($l['avisos'])"
  Test-Que 'O áudio fica com os outros' ((Test-Path -LiteralPath "$pasta\para-preparar\Fulano - Canção boa AA.m4a") -and -not (Test-Path "$nova\$a\audio.m4a")) ''
  Test-Que 'Guarda o tempo e o lugar de cada etapa' ((($l['tempos'].Keys | Sort-Object) -join ',') -eq 'baixar,letra,separar,transcrever' -and $l['lugares']['separar'] -eq 'placa' -and $l['lugares']['transcrever'] -eq 'processador') "$($l['tempos'].Keys) $($l['lugares'].Values)"
  $guardadas = Get-Content "$nova\tempos.json" -Raw | ConvertFrom-Json
  Test-Que 'As medidas ficam no disco, só das que terminaram' (@($guardadas | Where-Object Etapa -eq 'baixar').Count -eq 2 -and @($guardadas | Where-Object Duracao -ne 200).Count -eq 0) ($guardadas | ConvertTo-Json -Compress)
  Test-Que 'A barra da fila só enche no fim' ($n.Retrato()['barra'] -eq 100 -and $l['barra'] -eq 100) $n.Retrato()['barra']
  Send-Links $n $a
  Test-Que 'Link repetido é recusado e diz onde está' ($n.Recusa -like '*linha 1.' -and $n.Retrato()['linhas'].Count -eq 3) $n.Recusa

  $n = New-Fila
  Test-Que 'Fechar e abrir lembra da tabela' ((Get-Situacoes $n) -eq 'pronta,erro,pronta') (Get-Situacoes $n)
  Remove-Item "$nova\falhar-$b"; Clear-Registros
  Set-Content "$nova\falhar-montar" 1
  Send-Pedido $n @{ tipo = 'tentar'; video = $b }
  $s = Wait-Parada $n
  Test-Que 'Falha no preparo mostra o motivo dele' ((Get-Linha $n $b)['erro'] -eq 'não consegui tirar as notas.' -and (Get-Linha $n $b)['tecnico'] -eq 'ver C:\pasta\notas.log') (Get-Linha $n $b)['erro']
  Remove-Item "$nova\falhar-montar"
  Send-Pedido $n @{ tipo = 'tentar'; video = $b }
  $s = Wait-Parada $n
  Test-Que 'Tentar de novo só mexe na que falhou, sem baixar outra vez' ($s -eq 'pronta,pronta,pronta' -and (Read-Registro 'baixou.log') -ceq "https://www.youtube.com/watch?v=$b") (Read-Registro 'baixou.log')

  # Letra depois de pronta.
  Clear-Registros
  Send-Pedido $n @{ tipo = 'letra'; video = $a; texto = 'lá lá lá' }
  $s = Wait-Parada $n
  Test-Que 'Letra depois de pronta refaz só a letra e as notas' ($s -eq 'pronta,pronta,pronta' -and (Read-Registro 'preparo.log') -ceq "montar $a" -and (Read-Registro 'letras.log') -eq 'lá lá lá' -and -not (Read-Registro 'baixou.log')) "$s $(Read-Registro 'preparo.log')"
  Set-Content "$nova\falhar-montar" 1
  Send-Pedido $n @{ tipo = 'letra'; video = $a; texto = 'segunda' }
  [void](Wait-Parada $n)
  Remove-Item "$nova\falhar-montar"
  $n = New-Fila
  Send-Pedido $n @{ tipo = 'tentar' }
  $s = Wait-Parada $n
  Test-Que 'Se refazer falhar, tentar de novo ainda usa a letra nova' ($s -eq 'pronta,pronta,pronta' -and (Read-Registro 'letras.log') -like '*segunda') "$s $(Read-Registro 'letras.log')"
  Send-Pedido $n @{ tipo = 'letra'; video = $a; texto = 'x' * 20001 }
  Test-Que 'Texto grande demais é recusado' ($n.Recusa -like 'letra:*') $n.Recusa
  Send-Pedido $n @{ tipo = 'letra'; video = $a; texto = '  ' }
  Test-Que 'Letra vazia é recusada' ($n.Recusa -like 'letra:*') $n.Recusa
  Clear-Fila $n
  Test-Que 'Tirar apaga a pasta de trabalho' ($n.Retrato()['linhas'].Count -eq 0 -and -not (Test-Path "$nova\$a")) ''

  # Letra colada antes, e letra colada no meio da montagem.
  Clear-Registros; Set-Content "$nova\segurar-montar" 1
  Send-Pedido $n @{ tipo = 'comecar'; linhas = @(@{ link = "https://youtu.be/$a"; letra = 'antes'; autorizado = $true }) }
  Wait-Arquivo "$nova\segurando"
  Send-Pedido $n @{ tipo = 'letra'; video = $a; texto = 'no meio' }
  Send-Links $n $b
  for ($i = 0; $i -lt 100 -and -not (Get-Linha $n $b)['baixada']; $i++) { Start-Sleep -Milliseconds 100 }
  Test-Que 'Com uma no preparo, outra entra, baixa e espera a vez' ((Get-Situacoes $n) -eq 'andando,esperando' -and (Get-Linha $n $b)['baixada']) (Get-Situacoes $n)
  Send-Pedido $n @{ tipo = 'tirar'; video = $a }
  Test-Que 'A que está andando não sai da tabela' ($n.Retrato()['linhas'].Count -eq 2 -and $n.Recusa -like '*Pare*') $n.Recusa
  Remove-Item "$nova\segurar-montar", "$nova\segurando"
  $s = Wait-Parada $n
  Test-Que 'Letra colada antes vale, e a colada no meio é usada em seguida' ($s -eq 'pronta,pronta' -and (Read-Registro 'letras.log') -eq 'antes,no meio' -and -not (Get-Linha $n $a)['avisos'].Count) "$s $(Read-Registro 'letras.log')"
  Clear-Fila $n

  $n.AbrirNoNavegador = [Action[string]] { param($e) $script:aberto = $e }
  Send-Pedido $n @{ tipo = 'abrirCifra'; cifra = 'https://golpe.com/a/b' }
  Test-Que 'Só abre página do Cifra Club' (-not $script:aberto -and $n.Recusa -like 'cifra:*') "$script:aberto"
  Send-Pedido $n @{ tipo = 'abrirCifra'; cifra = $cifra }
  Test-Que 'Abre o Cifra Club no navegador' ($script:aberto -eq $cifra) "$script:aberto"

  # Sobra de um pedido antigo do mesmo vídeo, e download que cai depois de já ter o arquivo.
  New-Item -ItemType Directory -Force "$nova\$a" | Out-Null
  'id.txt', 'letra.txt', 'pronta.txt' | ForEach-Object { Set-Content "$nova\$a\$_" 'velho' }
  Set-Content "$nova\falhar-no-fim" 1
  Send-Links $n $a
  [void](Wait-Parada $n)
  Test-Que 'Pedido novo não usa sobra do antigo' (-not (Test-Path "$nova\$a\id.txt") -and -not (Test-Path "$nova\$a\pronta.txt") -and -not (Get-Linha $n $a)['temLetra']) ''
  Test-Que 'Download que cai no fim já guardou o nome' ((Get-Linha (New-Fila) $a)['nome'] -eq 'Fulano - Canção boa AA') (Get-Linha $n $a)['nome']
  Remove-Item "$nova\falhar-no-fim"
  Clear-Fila $n

  # Parar, fechar no meio e continuar.
  Clear-Registros; Set-Content "$nova\travar" 1
  Send-Links $n $a, $b
  Wait-Arquivo "$nova\baixou.log"
  Copy-Item "$nova\fila.json" "$pasta\fechou-no-meio.json" # o que estaria no disco se a luz caísse agora
  $n.Parar()
  $s = Wait-Parada $n
  Test-Que 'Parar encerra o download e devolve a música à fila' ($s -eq 'esperando,esperando' -and -not (Get-Process baixador -ErrorAction SilentlyContinue | Where-Object Path -eq "$pasta\baixador.exe")) $s
  Remove-Item "$nova\travar"
  Copy-Item "$pasta\fechou-no-meio.json" "$nova\fila.json" -Force
  $n = New-Fila
  Test-Que 'Fechar no meio não perde a fila, e ela volta parada' ((Get-Situacoes $n) -eq 'esperando,esperando' -and -not $n.Trabalhando) (Get-Situacoes $n)
  Send-Pedido $n @{ tipo = 'comecar'; linhas = @() }
  $s = Wait-Parada $n
  Test-Que 'Continuar leva a fila até o fim' ($s -eq 'pronta,pronta') $s
  Clear-Fila $n

  # Downloads juntos, limite do YouTube e espaço em disco.
  Clear-Registros; Set-Content "$nova\travar" 1
  $cinco = 'DEFGH'.ToCharArray() | ForEach-Object { "$_" * 11 }
  Send-Links $n $cinco
  Start-Sleep -Seconds 2
  Test-Que 'Baixa 3 juntas, não mais' ((Get-Situacoes $n) -eq 'andando,andando,andando,esperando,esperando' -and (Get-Content "$nova\baixou.log").Count -eq 3) (Get-Situacoes $n)
  $n.Parar()
  $s = Wait-Parada $n
  Test-Que 'Parar encerra os três' ($s -eq 'esperando,esperando,esperando,esperando,esperando' -and -not (Get-Process baixador -ErrorAction SilentlyContinue | Where-Object Path -eq "$pasta\baixador.exe")) $s
  Remove-Item "$nova\travar"; Clear-Registros; Set-Content "$nova\limitar" 1
  Send-Pedido $n @{ tipo = 'comecar' }
  $s = Wait-Parada $n
  Test-Que 'YouTube limitou de novo: para de pedir, e as outras ficam esperando' (($s -split ',' | Where-Object { $_ -eq 'erro' }).Count -eq 1 -and (Get-Content "$nova\baixou.log").Count -eq 4) "$s $((Get-Content "$nova\baixou.log").Count)"
  Remove-Item "$nova\limitar"
  Send-Pedido $n @{ tipo = 'tentar' }
  $s = Wait-Parada $n
  Test-Que 'Depois do limite, segue até o fim' ($s -eq 'pronta,pronta,pronta,pronta,pronta') $s
  Clear-Fila $n
  $n = New-Fila; $n.PausaDoLimite = 1500; Set-Content "$nova\limitar" 1; Clear-Registros
  Send-Links $n $a, $b
  for ($i = 0; $i -lt 100 -and (Get-Situacoes $n) -ne 'esperando,esperando'; $i++) { Start-Sleep -Milliseconds 50 }
  $andava = $n.Trabalhando; Remove-Item "$nova\limitar"
  $s = Wait-Parada $n
  Test-Que 'Limite que passa: a fila espera e continua sozinha' ($andava -and $s -eq 'pronta,pronta') $s
  Clear-Fila $n
  Test-Que 'Com muito disco, o máximo é o teto da tabela' ($n.Maximo() -eq 200) $n.Maximo()
  $n.EspacoLivre = [Func[long]] { 10GB + 600MB }
  Test-Que 'Com pouco disco, o máximo é o que cabe' ($n.Maximo() -eq 2) $n.Maximo()
  $n.EspacoLivre = [Func[long]] { 1GB }
  Send-Links $n $a
  Test-Que 'Sem espaço, recusa e diz por quê' ($n.Recusa -like '*espaço no disco*' -and $n.Retrato()['linhas'].Count -eq 0) $n.Recusa
  $n = New-Fila

  # Fila que não dá para gravar: vira erro na linha, em vez de ficar andando para sempre.
  $preso = [IO.File]::Open("$nova\fila.json", 'Open', 'Read', 'None')
  Send-Links $n $a
  $preso.Close()
  Test-Que 'Disco preso é avisado e a fila não trava' ($n.Recusa -ne '' -and -not $n.Trabalhando -and (Get-Situacoes $n) -eq 'esperando') "$($n.Recusa) $(Get-Situacoes $n)"
  Clear-Fila $n

  Set-Content "$nova\fila.json" '[{"Video":"..\\..\\fora","Situacao":"erro"},null]'
  Test-Que 'Anotação adulterada é ignorada' ((New-Fila).Retrato()['linhas'].Count -eq 0) ''
  Set-Content "$nova\fila.json" '[{"Video":'
  Test-Que 'Anotação estragada é ignorada, com cópia' ((New-Fila).Retrato()['linhas'].Count -eq 0 -and (Test-Path "$nova\fila.json.estragada")) ''
} finally { Remove-Item -LiteralPath $pasta -Recurse -Force -Confirm:$false -ErrorAction SilentlyContinue }
Write-Host "testes-programa.ps1: $script:certos de $($script:certos + $script:falhas.Count) passaram."
$script:falhas | Write-Host
if ($script:falhas) { exit 1 }
