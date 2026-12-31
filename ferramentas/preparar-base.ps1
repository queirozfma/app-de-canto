# Caminhos e funções do preparo das músicas, usados por preparar.ps1 e preparar-partes.ps1.
$app = Split-Path $PSScriptRoot
$fer = 'D:\claude\Rotina\ferramentas'
$py = "$fer\separador\python\Scripts\python.exe"
$whisper = "$fer\whisper\programa\Release\whisper-cli.exe"
$modelo = "$fer\whisper\modelo\ggml-large-v3-turbo-q5_0.bin"
$env:TORCH_HOME = "$fer\separador\modelos"
$env:HF_HOME = "$fer\separador\modelos\hf"
# Os arquivos de trabalho (uns 250 MB por música) ficam no D, porque o C tem pouco espaço.
$env:TEMP = $env:TMP = "$fer\separador\temp"
New-Item -ItemType Directory -Force $env:TEMP | Out-Null
$entrada = "$app\para-preparar"
$musicas = "$app\musicas"
# A tela de estudo é um extra da área Aulas: se ela falhar, a música continua pronta para o karaokê.
function Add-Estudo([string]$Faixas, [string]$Id, [string]$Nome) {
  '   montando a tela de estudo (ritmo, baixo e acordes)...'
  $registro = Join-Path $env:TEMP "canto-estudo-$Id.log"
  $linhas = @(& $py "$PSScriptRoot\fazer_estudo.py" $Faixas $Id $Nome "$musicas\$Id.js" "$app\estudos" 2> $registro)
  if ($LASTEXITCODE) { "   a tela de estudo não deu certo, mas a música está pronta para o karaokê. O erro está em $registro"; return }
  Remove-Item -LiteralPath $registro -Force -Confirm:$false -ErrorAction SilentlyContinue
  $linhas | Select-Object -First 1 | ForEach-Object { "   $_" }
}
# Separa a música em voz, bateria, baixo e resto. Usa a placa de vídeo, com trava de temperatura; se não der, usa o processador.
# Para não usar a placa: $env:CANTO_SEM_PLACA = '1' antes de rodar.
$pyPlaca = "$fer\separador\python-placa\Scripts\python.exe"
$limite = 80 # graus. A placa só começa a se proteger sozinha aos 83
function Get-Calor {
  $x = 0
  if ([int]::TryParse("$(nvidia-smi --query-gpu=temperature.gpu --format=csv,noheader,nounits 2>$null | Select-Object -First 1)".Trim(), [ref]$x)) { $x } else { 999 } # sem leitura, trata como quente
}
# A tela "Pôr música nova" troca estas duas por avisos para o programa (ver preparar-partes.ps1). No preparo em lote, não mostram nada.
function Write-Onde([string]$Lugar) { }
function Write-Porcento([int]$Numero) { }
# Última porcentagem que o Demucs ("34%|###") ou o Whisper ("progress = 34%") escreveu no registro. Devolve -1 se não houver.
function Get-Porcento([string]$Arquivo) {
  if (-not (Test-Path -LiteralPath $Arquivo)) { return -1 }
  try {
    $f = New-Object IO.FileStream $Arquivo, 'Open', 'Read', 'ReadWrite, Delete'
    try {
      [void]$f.Seek(-[Math]::Min(600, $f.Length), 'End')
      $fim = (New-Object IO.StreamReader $f).ReadToEnd()
    } finally { $f.Dispose() }
  } catch { return -1 } # o programa ainda está abrindo o arquivo
  $achados = [regex]::Matches($fim, '(\d{1,3})%\||progress =\s*(\d{1,3})%')
  if (-not $achados.Count) { return -1 }
  [int]($achados[$achados.Count - 1].Groups[1].Value + $achados[$achados.Count - 1].Groups[2].Value)
}
# Espera o programa terminar, contando a porcentagem. A cada volta chama $Vigia, que devolve verdadeiro para parar antes.
function Wait-Programa($Processo, [string]$Registro, [scriptblock]$Vigia) {
  $ultimo = -1
  while (-not $Processo.WaitForExit(1500)) {
    $agora = Get-Porcento "$Registro-erro.log"
    if ($agora -gt $ultimo) { $ultimo = $agora; Write-Porcento $agora }
    if ($Vigia -and (& $Vigia)) { return $false }
  }
  $true
}
function Invoke-NoProcessador([string]$Programa, [string]$Pedido, [string]$Registro) {
  Write-Onde processador
  $p = Start-Process $Programa -ArgumentList $Pedido -PassThru -WindowStyle Hidden -RedirectStandardOutput "$Registro.log" -RedirectStandardError "$Registro-erro.log"
  $null = $p.Handle # sem isto o PowerShell perde o código de saída
  try { [void](Wait-Programa $p $Registro) } finally { if (-not $p.HasExited) { taskkill /PID $p.Id /T /F *> $null } }
  $p.ExitCode -eq 0
}
# Roda um programa na placa de vídeo, vigiando a temperatura. Devolve se deu certo e uma frase para mostrar.
# É o único caminho para a placa: quem não puder usá-la refaz no processador.
function Invoke-NaPlaca([string]$Programa, [string]$Pedido, [string]$Registro) {
  if ($env:CANTO_SEM_PLACA -or -not (Test-Path -LiteralPath $Programa) -or -not (Get-Command nvidia-smi -ErrorAction SilentlyContinue)) { return @{ certo = $false; frase = 'sem placa de vídeo: uso o processador' } }
  if ((Get-Calor) -gt 60) { Write-Andamento 'esperando a placa esfriar' }
  for ($i = 0; $i -lt 30 -and (Get-Calor) -gt 60; $i++) { Start-Sleep 3 } # esfria antes de começar
  $quente = Get-Calor; $inicio = Get-Date
  if ($quente -gt 60) { return @{ certo = $false; frase = "a placa está quente ($quente °C): continuo no processador, que demora mais" } }
  Write-Onde placa
  $p = Start-Process $Programa -ArgumentList $Pedido -PassThru -WindowStyle Hidden -RedirectStandardOutput "$Registro.log" -RedirectStandardError "$Registro-erro.log"
  $null = $p.Handle # sem isto o PowerShell perde o código de saída
  $visto = @{ quente = $quente }
  try {
    if (-not (Wait-Programa $p $Registro { $visto.quente = [Math]::Max($visto.quente, (Get-Calor)); $visto.quente -ge $limite })) {
      return @{ certo = $false; frase = "a placa passou do limite de temperatura ($($visto.quente) °C): continuo no processador, que demora mais" }
    }
  } finally { if (-not $p.HasExited) { taskkill /PID $p.Id /T /F *> $null; [void]$p.WaitForExit(5000) } }
  if ($p.ExitCode) { return @{ certo = $false; frase = "a placa não deu conta (ver $Registro-erro.log): continuo no processador" } }
  @{ certo = $true; frase = "na placa de vídeo em $([int]((Get-Date) - $inicio).TotalSeconds) s, no máximo a $($visto.quente) °C" }
}
function Split-Musica([string]$Pasta) {
  $r = Invoke-NaPlaca $pyPlaca "-I -m demucs -n htdemucs -d cuda -o `"$Pasta`" `"$Pasta\musica.wav`"" "$Pasta\placa"
  if ($r.certo -and (Test-Path -LiteralPath "$Pasta\htdemucs\musica\vocals.wav")) { "   separada $($r.frase)"; return }
  "   $($r.frase)"
  if (-not (Invoke-NoProcessador $py "-I -m demucs -n htdemucs --overlap 0.1 -o `"$Pasta`" `"$Pasta\musica.wav`"" "$Pasta\demucs")) { throw "a separação falhou, ver $Pasta\demucs-erro.log" }
}
# Nome do arquivo da música em musicas/, sem acento nem espaço.
function Get-Id([string]$nome) {
  $sem = -join ($nome.ToLower().Normalize('FormD').ToCharArray() | Where-Object { [Globalization.CharUnicodeInfo]::GetUnicodeCategory($_) -ne 'NonSpacingMark' })
  $id = ($sem -replace '[^a-z0-9]+', '-').Trim('-')
  # Nome que perde letras (outro alfabeto), que é "lista" ou que já é de outra música ganha um código no fim.
  $so = { param($x) $x.ToLower() -replace '[^\p{L}\p{N}]', '' }
  $outra = $false
  if ($id -and (Test-Path -LiteralPath "$musicas\$id.js")) {
    $r = New-Object IO.StreamReader "$musicas\$id.js"; $c = New-Object char[] 2000; [void]$r.Read($c, 0, 2000); $r.Close()
    if ((-join $c) -match '"?nome"?:\s*("(?:[^"\\]|\\.)*")') { $outra = (& $so (ConvertFrom-Json "[$($Matches[1])]")[0]) -ne (& $so $nome) }
  }
  if (-not $id -or $id -eq 'lista' -or $outra -or ($sem -match '[^\x00-\x7F]' -and $sem -match '[^\x00-\x7F\p{P}\p{S}\s]')) {
    $md5 = [Security.Cryptography.MD5]::Create().ComputeHash([Text.Encoding]::UTF8.GetBytes($nome))
    $id = ("$id-" + (-join ($md5[0..2] | ForEach-Object { $_.ToString('x2') }))).Trim('-')
  }
  $id
}
# Voz para as notas e para a letra, instrumental e voz guia, a partir das 4 faixas. Pula o que já ficou pronto.
function Convert-Faixas([string]$s, [string]$t) {
  Save-Som "$t\voz22.wav" @('-i', "$s\vocals.wav", '-ar', '22050', '-c:a', 'pcm_s16le')
  Save-Som "$t\voz16.wav" @('-i', "$s\vocals.wav", '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le')
  Save-Som "$t\som.mp3" @('-i', "$s\drums.wav", '-i', "$s\bass.wav", '-i', "$s\other.wav", '-filter_complex', 'amix=inputs=3:normalize=0', '-c:a', 'libmp3lame', '-b:a', '160k')
  Save-Som "$t\guia.mp3" @('-i', "$s\vocals.wav", '-ac', '1', '-c:a', 'libmp3lame', '-b:a', '96k')
}
# Grava com outro nome e troca no fim: arquivo com o nome certo é sempre arquivo inteiro.
function Save-Som([string]$Destino, [string[]]$Pedido) {
  if (Test-Path -LiteralPath $Destino) { return }
  $novo = Join-Path (Split-Path $Destino) ('novo-' + (Split-Path $Destino -Leaf))
  ffmpeg -v error -nostdin -y @Pedido $novo
  if ($LASTEXITCODE) { throw "não consegui gravar $(Split-Path $Destino -Leaf)" }
  Move-Item -LiteralPath $novo -Destination $Destino -Force -ErrorAction Stop
}
# Idioma: ouve 30 s do meio da voz, sem os silêncios, porque o começo costuma ser só instrumental.
function Get-Lingua([string]$t) {
  $lingua = 'pt'
  ffmpeg -v error -y -i "$t\voz16.wav" -af 'silenceremove=stop_periods=-1:stop_duration=0.5:stop_threshold=-40dB' -c:a pcm_s16le "$t\semsil.wav"
  $dur = 0.0
  [void][double]::TryParse((ffprobe -v error -show_entries format=duration -of csv=p=0 "$t\semsil.wav"), 'Float', [Globalization.CultureInfo]::InvariantCulture, [ref]$dur)
  if ($dur -gt 3) {
    ffmpeg -v error -y -ss ([int][Math]::Floor($dur / 3)) -t 30 -i "$t\semsil.wav" "$t\amostra.wav"
    [void](Invoke-Whisper "-f `"$t\amostra.wav`" -dl" "$t\idioma")
    if (((Get-Content -LiteralPath "$t\idioma.log", "$t\idioma-erro.log") -join ' ') -match 'auto-detected language: (\w+)') { $lingua = $Matches[1] }
  }
  $lingua
}
# Write-Host, e não saída comum, porque quem chama guarda a resposta e o aviso tem que aparecer antes da demora.
function Write-Andamento([string]$Texto) { Write-Host "   $Texto" }
# O Whisper também usa a placa, com o mesmo vigia; se não der, refaz no processador (-ng).
function Invoke-Whisper([string]$Pedido, [string]$Registro) {
  $Pedido = "-m `"$modelo`" $Pedido"
  $r = Invoke-NaPlaca $whisper $Pedido $Registro
  if ($r.certo) { return $true }
  Write-Andamento "$($r.frase). A letra pode levar bem mais que a duração da música" # medido: 34 s de voz, 8 minutos
  return Invoke-NoProcessador $whisper "$Pedido -ng" $Registro
}
function Convert-Letra([string]$t, [string]$lingua) {
  Remove-Item -LiteralPath "$t\letra-nova.json" -Force -Confirm:$false -ErrorAction SilentlyContinue # sobra de uma vez interrompida
  $certo = Invoke-Whisper "-f `"$t\voz16.wav`" -l $lingua -mc 0 -sns -ojf -of `"$t\letra-nova`" -np -pp" "$t\whisper"
  if (-not $certo -or -not (Test-Path -LiteralPath "$t\letra-nova.json")) { throw "a letra falhou, ver $t\whisper-erro.log" }
  Move-Item -LiteralPath "$t\letra-nova.json" -Destination "$t\letra.json" -Force -ErrorAction Stop
}
