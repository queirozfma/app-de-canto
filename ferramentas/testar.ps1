# Roda os testes das contas (testes.html) num Edge escondido e sem som. Termina com erro se algum falhar.
# Uso: powershell -NoProfile -ExecutionPolicy Bypass -File ferramentas\testar.ps1
$ErrorActionPreference = 'Stop'
$limite = 100 # segundos; com o PC livre leva menos de 30
$pagina = 'file:///' + ((Split-Path $PSScriptRoot) -replace '\\', '/') + '/testes.html'
$perfil = Join-Path $env:TEMP "canto-testes-$PID"
$edge = "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"

# Porta 0: o Edge escolhe uma livre e anota em DevToolsActivePort, para dois testes ao mesmo tempo não se atrapalharem.
$aberto = Start-Process $edge -PassThru -WindowStyle Hidden -ArgumentList '--headless=new', '--mute-audio', '--no-first-run', '--remote-debugging-port=0', "--user-data-dir=`"$perfil`"", $pagina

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

try {
  $fim = (Get-Date).AddSeconds($limite)
  $total = ''
  while (-not $total -and (Get-Date) -lt $fim) {
    Start-Sleep -Milliseconds 700
    if (-not (Test-Path "$perfil\DevToolsActivePort")) { continue }
    $porta = Get-Content "$perfil\DevToolsActivePort" -TotalCount 1
    $script:endereco = @(Invoke-RestMethod "http://127.0.0.1:$porta/json/list" | ForEach-Object { $_ } | Where-Object url -like '*testes.html')[0].webSocketDebuggerUrl
    if ($script:endereco) { $total = Read-Pagina 'document.getElementById("total").textContent' }
  }
  if (-not $total) { throw "testes.html não terminou em $limite s; o esperado é menos de 30 s. O PC pode estar ocupado." }
  $falhas = Read-Pagina '[...document.querySelectorAll(".falhou")].map((e) => e.textContent).join("\n")'
  $total
  $falhas
} finally { Stop-Process -Id $aberto.Id -Force -ErrorAction SilentlyContinue }
if ($falhas) { exit 1 }
