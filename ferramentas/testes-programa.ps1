# Testes do "Pôr música nova" no programa: links, nomes e etapas. Não usa a internet nem a placa de vídeo: o baixador e o preparo são de mentira.
# Uso: powershell -NoProfile -ExecutionPolicy Bypass -File ferramentas\testes-programa.ps1
$ErrorActionPreference = 'Stop'
$pasta = Join-Path $env:TEMP "canto-programa-$PID"
New-Item -ItemType Directory -Force "$pasta\ferramentas", "$pasta\para-preparar" | Out-Null
$script:certos = 0; $script:falhas = @()
function Test-Que([string]$Nome, [bool]$Passou, [string]$Detalhe) {
  if ($Passou) { $script:certos++ } else { $script:falhas += "FALHOU · $Nome · $Detalhe" }
}
Add-Type -Path "$PSScriptRoot\programa-links.cs", "$PSScriptRoot\programa-processo.cs", "$PSScriptRoot\programa-nova.cs" -ReferencedAssemblies System, System.Core, System.Web.Extensions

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

# ---------- Etapas ----------
# Baixador de mentira: anota que rodou, e falha ou trava se houver um arquivo pedindo.
Add-Type -OutputType ConsoleApplication -OutputAssembly "$pasta\baixador.exe" -TypeDefinition @'
using System; using System.IO;
class B { static int Main(string[] o) {
  Console.OutputEncoding = new System.Text.UTF8Encoding(false);
  File.AppendAllText(@"..\baixou.log", o[o.Length - 1] + "\n");
  if (File.Exists(@"..\travar")) System.Threading.Thread.Sleep(60000);
  if (File.Exists(@"..\falhar-baixar")) { Console.Error.WriteLine("ERROR: Private video"); return 1; }
  Console.WriteLine("ARTISTA Fulano"); Console.WriteLine("TITULO Canção \"boa\""); Console.WriteLine("BAIXA  50.0%");
  File.WriteAllText("audio.m4a", "som"); return File.Exists(@"..\falhar-no-fim") ? 1 : 0; } }
'@
@'
param([string]$Trabalho, [string]$Parte)
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false
$nova = Split-Path $Trabalho
Add-Content "$nova\preparo.log" $Parte
if ($Parte -eq 'audio') { 'ETAPA separar'; 'ETAPA transcrever'; exit 0 }
if (Test-Path "$nova\falhar-montar") { 'ERRO não consegui tirar as notas'; exit 1 }
'ETAPA letra'; if (-not (Test-Path "$Trabalho\letra.txt")) { 'AVISO letra automática' }
'PRONTA fulano-cancao'
'@ | Set-Content "$pasta\ferramentas\preparar.ps1" -Encoding utf8
$nova = "$pasta\para-preparar\nova"
function New-Nova { $n = New-Object MusicaNova $pasta, $null; $n.Baixador = "$pasta\baixador.exe"; $n }
function Send-Pedido($N, [hashtable]$Pedido) { $N.Recusa = ''; $N.Receber((ConvertTo-Json $Pedido -Compress)) }
function Wait-Situacao($N, [string]$Situacao) {
  for ($i = 0; $i -lt 150 -and $N.Retrato()['situacao'] -ne $Situacao; $i++) { Start-Sleep -Milliseconds 100 }
  $N.Retrato()
}
$link = "https://youtu.be/$id"
try {
  $n = New-Nova
  $n.Receber('isto não é json'); $n.Receber('[1]'); $n.Receber('null')
  Send-Pedido $n @{ tipo = 'comecar'; link = 'https://golpe.com'; autorizado = $true }
  Test-Que 'Link errado é recusado' ($n.Recusa -like 'link:*') $n.Recusa
  Send-Pedido $n @{ tipo = 'comecar'; link = $link; cifra = 'https://golpe.com/a/b'; autorizado = $true }
  Test-Que 'Cifra errada é recusada' ($n.Recusa -like 'cifra:*') $n.Recusa
  foreach ($nao in $false, 'true', 1, $null) {
    Send-Pedido $n @{ tipo = 'comecar'; link = $link; autorizado = $nao }
    Test-Que "Sem autorização ('$nao') não baixa" ($n.Recusa -like 'autorizado:*' -and -not (Test-Path "$nova\baixou.log")) $n.Recusa
  }

  Send-Pedido $n @{ tipo = 'comecar'; link = $link; nome = ''; autorizado = $true }
  $r = Wait-Situacao $n 'pronta'
  Test-Que 'Sem Cifra Club vai até o fim' ($r['situacao'] -eq 'pronta' -and $r['id'] -eq 'fulano-cancao') "$($r['situacao']) $($r['erro'])"
  Test-Que 'Nome sai do artista e do título' ($r['nome'] -eq 'Fulano - Canção boa') $r['nome']
  Test-Que 'Avisa que a letra é automática' ($r['avisos'] -contains 'letra automática') "$($r['avisos'])"
  Test-Que 'O áudio fica com os outros e a pasta de trabalho sai' ((Test-Path -LiteralPath "$pasta\para-preparar\Fulano - Canção boa.m4a") -and -not (Test-Path "$nova\$id")) ''
  Test-Que 'Só o link montado chega ao baixador' ((Get-Content "$nova\baixou.log") -ceq "https://www.youtube.com/watch?v=$id") (Get-Content "$nova\baixou.log")

  Set-Content "$nova\falhar-baixar" 1
  Send-Pedido $n @{ tipo = 'comecar'; link = $link; nome = 'Outra'; autorizado = $true }
  $r = Wait-Situacao $n 'erro'
  Test-Que 'Falha no download diz a etapa e o motivo' ($r['etapa'] -eq 'baixar' -and $r['erro'] -like 'O vídeo não está disponível*') "$($r['etapa']) $($r['erro'])"
  Send-Pedido $n @{ tipo = 'comecar'; link = $link; autorizado = $true }
  Test-Que 'Uma música por vez' ($n.Recusa -like '*em andamento*') $n.Recusa
  Remove-Item "$nova\falhar-baixar", "$nova\preparo.log", "$nova\baixou.log"
  Set-Content "$nova\falhar-montar" 1
  Send-Pedido $n @{ tipo = 'tentar' }
  Start-Sleep -Milliseconds 300
  $r = Wait-Situacao $n 'erro'
  Test-Que 'Falha no preparo mostra o motivo dele' ($r['erro'] -eq 'não consegui tirar as notas') $r['erro']
  Remove-Item "$nova\falhar-montar"
  $n = New-Nova # como se o app tivesse sido fechado e aberto
  Test-Que 'Reabrir o app lembra da falha' ($n.Retrato()['situacao'] -eq 'erro' -and $n.Retrato()['nome'] -eq 'Outra') "$($n.Retrato()['situacao'])"
  Send-Pedido $n @{ tipo = 'letra'; texto = 'lá lá lá' }
  Test-Que 'Dá para trocar a letra depois de uma falha' ($n.Retrato()['temLetra']) $n.Recusa
  Send-Pedido $n @{ tipo = 'tentar' }
  $r = Wait-Situacao $n 'pronta'
  Test-Que 'Tentar de novo não repete o que já deu certo' ((Get-Content "$nova\baixou.log").Count -eq 1 -and ((Get-Content "$nova\preparo.log") -join ',') -eq 'audio,montar,audio,montar') ((Get-Content "$nova\preparo.log") -join ',')

  $n.AbrirNoNavegador = [Action[string]] { param($e) $script:aberto = $e }
  Send-Pedido $n @{ tipo = 'comecar'; link = $link; cifra = $cifra; nome = 'Com letra'; autorizado = $true }
  $r = Wait-Situacao $n 'esperando-letra'
  Test-Que 'Com Cifra Club, abre a página e espera a letra' ($r['situacao'] -eq 'esperando-letra' -and $script:aberto -eq $cifra) "$($r['situacao']) $script:aberto"
  Send-Pedido $n @{ tipo = 'letra'; texto = 'x' * 20001 }
  Test-Que 'Texto grande demais é recusado' ($n.Recusa -like 'letra:*') $n.Recusa
  Send-Pedido $n @{ tipo = 'letra'; texto = 'lá lá lá' }
  $r = Wait-Situacao $n 'pronta'
  Test-Que 'Com a letra colada, termina sem aviso' ($r['situacao'] -eq 'pronta' -and $r['avisos'].Count -eq 0) "$($r['situacao']) $($r['avisos'])"

  # Sobra de um pedido antigo do mesmo vídeo, e download que cai depois de já ter o arquivo.
  New-Item -ItemType Directory -Force "$nova\$id" | Out-Null
  'id.txt', 'letra.txt', 'pronta.txt' | ForEach-Object { Set-Content "$nova\$id\$_" 'velho' }
  Set-Content "$nova\falhar-no-fim" 1
  Send-Pedido $n @{ tipo = 'comecar'; link = $link; autorizado = $true }
  $r = Wait-Situacao $n 'erro'
  Test-Que 'Pedido novo não usa sobra do antigo' (-not (Test-Path "$nova\$id\id.txt") -and -not (Test-Path "$nova\$id\pronta.txt") -and -not $r['temLetra']) ''
  Test-Que 'Download que cai no fim já guardou o nome' ((New-Nova).Retrato()['nome'] -eq 'Fulano - Canção boa') $r['nome']
  Remove-Item "$nova\falhar-no-fim"
  Send-Pedido $n @{ tipo = 'tentar' }
  Test-Que 'E a nova tentativa termina' ((Wait-Situacao $n 'pronta')['situacao'] -eq 'pronta') $n.Retrato()['erro']

  # Estado que não dá para gravar: vira erro, em vez de ficar andando para sempre.
  $preso = [IO.File]::Open("$nova\estado.json", 'Open', 'Read', 'None')
  Send-Pedido $n @{ tipo = 'comecar'; link = $link; nome = 'Presa'; autorizado = $true }
  Test-Que 'Falha ao começar vira erro' ($n.Retrato()['situacao'] -eq 'erro' -and $n.Retrato()['erro'] -like 'Não consegui começar*') $n.Retrato()['situacao']
  $preso.Close()
  Send-Pedido $n @{ tipo = 'descartar' }

  Set-Content "$nova\travar" 1
  Send-Pedido $n @{ tipo = 'comecar'; link = $link; nome = 'Parada'; autorizado = $true }
  Start-Sleep -Milliseconds 900
  $n.Parar()
  $r = Wait-Situacao $n 'erro'
  Test-Que 'Parar encerra o download' ($r['erro'] -like 'Você parou*' -and -not (Get-Process baixador -ErrorAction SilentlyContinue | Where-Object Path -eq "$pasta\baixador.exe")) $r['erro']
  Send-Pedido $n @{ tipo = 'descartar' }
  Test-Que 'Descartar apaga a pasta de trabalho' ($n.Retrato()['situacao'] -eq 'vazio' -and -not (Test-Path "$nova\$id")) $n.Retrato()['situacao']
  Set-Content "$nova\estado.json" '{"Video":"..\\..\\fora","Situacao":"erro"}'
  Test-Que 'Anotação adulterada é ignorada' ((New-Nova).Retrato()['situacao'] -eq 'vazio') ''
} finally { Remove-Item -LiteralPath $pasta -Recurse -Force -Confirm:$false -ErrorAction SilentlyContinue }
Write-Host "testes-programa.ps1: $script:certos de $($script:certos + $script:falhas.Count) passaram."
$script:falhas | Write-Host
if ($script:falhas) { exit 1 }
