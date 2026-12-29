# Roda os testes de todas as áreas (*testes.html) num Edge escondido e sem som, uma página por vez. Termina com erro se algum falhar.
# Sem -Paginas, roda antes os testes que não são de página: o programa do Windows (testes-programa.ps1) e o Python (testes_*.py).
# Uso: powershell -NoProfile -ExecutionPolicy Bypass -File ferramentas\testar.ps1 [-Paginas testes.html,aulas-testes.html]
param([string[]]$Paginas)
$ErrorActionPreference = 'Stop'
$limite = 100 # segundos por página; com o PC livre leva menos de 30
$app = Split-Path $PSScriptRoot
$foraDaTela = -not $Paginas
if (-not $Paginas) { $Paginas = (Get-ChildItem $app -Filter '*testes.html').Name }
$Paginas = $Paginas -split ',' # com -File, a lista chega como um texto só
$raiz = 'file:///' + ($app -replace '\\', '/')
$perfil = Join-Path $env:TEMP "canto-testes-$PID"
$python = 'D:\claude\Rotina\ferramentas\separador\python\Scripts\python.exe' # o mesmo do preparo
$edge = "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"

# Testes que não abrem página. Devolve quantos grupos falharam.
function Test-ForaDaTela {
  $falhas = 0
  & powershell -NoProfile -ExecutionPolicy Bypass -File "$PSScriptRoot\testes-programa.ps1" | Write-Host
  if ($LASTEXITCODE) { $falhas++ }
  foreach ($t in Get-ChildItem $PSScriptRoot -Filter 'testes_*.py') {
    cmd /c "`"$python`" -B `"$($t.FullName)`" 2>&1" | Select-Object -Last 15 | Write-Host # o unittest escreve tudo na saída de erro
    if ($LASTEXITCODE) { $falhas++; Write-Host "$($t.Name) FALHOU" }
  }
  return $falhas
}
$falhasFora = if ($foraDaTela) { Test-ForaDaTela } else { 0 }

# Porta 0: o Edge escolhe uma livre e anota em DevToolsActivePort, para dois testes ao mesmo tempo não se atrapalharem.
$aberto = Start-Process $edge -PassThru -WindowStyle Hidden -ArgumentList '--headless=new', '--mute-audio', '--no-first-run', '--remote-debugging-port=0', "--user-data-dir=`"$perfil`"", "$raiz/COMO-ABRIR.txt" # uma aba em branco não pode abrir arquivo do PC

# Endereço de comando da aba aberta em $filtro; vazio enquanto ela não abre.
function Get-Endereco([string]$filtro) {
  if (-not (Test-Path "$perfil\DevToolsActivePort")) { return '' }
  $porta = Get-Content "$perfil\DevToolsActivePort" -TotalCount 1
  return @(Invoke-RestMethod "http://127.0.0.1:$porta/json/list" | ForEach-Object { $_ } | Where-Object url -like $filtro)[0].webSocketDebuggerUrl
}

function Read-Pagina([string]$conta) {
  $pedido = @{ id = 1; method = 'Runtime.evaluate'; params = @{ expression = $conta; returnByValue = $true } } | ConvertTo-Json -Compress
  $soquete = New-Object Net.WebSockets.ClientWebSocket
  try {
    [void]$soquete.ConnectAsync([Uri]$script:endereco, [Threading.CancellationToken]::None).Wait(5000)
    [void]$soquete.SendAsync([ArraySegment[byte]][Text.Encoding]::UTF8.GetBytes($pedido), 'Text', $true, [Threading.CancellationToken]::None).Wait(5000)
    $espaco = New-Object byte[] 262144
    $chegou = $soquete.ReceiveAsync([ArraySegment[byte]]$espaco, [Threading.CancellationToken]::None)
    if (-not $chegou.Wait(8000)) { return '' } # a página está no meio de uma conta longa
    return ([Text.Encoding]::UTF8.GetString($espaco, 0, $chegou.Result.Count) | ConvertFrom-Json).result.result.value
  } finally { $soquete.Dispose() }
}

# Abre uma página de testes na mesma aba, espera o total e devolve quantos testes falharam.
function Test-Pagina([string]$nome) {
  $fim = (Get-Date).AddSeconds($limite)
  $total = ''
  [void](Read-Pagina "location.href = '$raiz/$nome'")
  while (-not $total -and (Get-Date) -lt $fim) {
    Start-Sleep -Milliseconds 700
    $script:endereco = Get-Endereco "*/$nome"
    if ($script:endereco) { $total = Read-Pagina '(document.getElementById("total") || {}).textContent' }
  }
  if (-not $total) { throw "$nome não terminou em $limite s; o esperado é menos de 30 s. O PC pode estar ocupado." }
  Write-Host "${nome}: $total"
  $falhas = Read-Pagina '[...document.querySelectorAll(".falhou")].map((e) => e.textContent).join("\n")'
  if ($falhas) { Write-Host $falhas }
  return [bool]$falhas
}

try {
  $comeco = (Get-Date).AddSeconds(60)
  while (-not ($script:endereco = Get-Endereco '*/COMO-ABRIR.txt')) {
    if ((Get-Date) -gt $comeco) { throw 'O Edge de teste não abriu em 60 s.' }
    Start-Sleep -Milliseconds 300
  }
  $comFalha = @($Paginas | Where-Object { Test-Pagina $_ })
} finally { Stop-Process -Id $aberto.Id -Force -ErrorAction SilentlyContinue }
if ($comFalha -or $falhasFora) { exit 1 }