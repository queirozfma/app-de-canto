# Prepara para o app todas as músicas da pasta "para-preparar": separa a voz, transcreve a letra e tira as notas.
# Música instrumental: põe na pasta "para-preparar\solo", e a melodia sai do instrumento solista.
# Roda tudo no PC. Não altera os arquivos originais e pula as músicas que já estão prontas.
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
function Split-Musica([string]$Pasta) {
  if (-not $env:CANTO_SEM_PLACA -and (Test-Path -LiteralPath $pyPlaca) -and (Get-Command nvidia-smi -ErrorAction SilentlyContinue)) {
    for ($i = 0; $i -lt 30 -and (Get-Calor) -gt 60; $i++) { Start-Sleep 3 } # esfria antes de começar outra
    $quente = Get-Calor; $parou = $quente -gt 60; $inicio = Get-Date
    if (-not $parou) {
      $p = Start-Process $pyPlaca -ArgumentList "-I -m demucs -n htdemucs -d cuda -o `"$Pasta`" `"$Pasta\musica.wav`"" -PassThru -WindowStyle Hidden -RedirectStandardOutput "$Pasta\placa.log" -RedirectStandardError "$Pasta\placa-erro.log"
      $null = $p.Handle # sem isto o PowerShell perde o código de saída
      try {
        while (-not $p.WaitForExit(1500)) {
          $c = Get-Calor; $quente = [Math]::Max($quente, $c)
          if ($c -ge $limite) { $parou = $true; break }
        }
      } finally { if (-not $p.HasExited) { taskkill /PID $p.Id /T /F *> $null } }
      if (-not $parou -and $p.ExitCode -eq 0 -and (Test-Path "$Pasta\htdemucs\musica\vocals.wav")) { "   separada na placa de vídeo em $([int]((Get-Date) - $inicio).TotalSeconds) s, no máximo a $quente °C"; return }
    }
    if ($parou) { "   a placa passou do limite de temperatura ($quente °C): continuo no processador" } else { "   a placa não deu conta (ver $Pasta\placa-erro.log): continuo no processador" }
  }
  & $py -I -m demucs -n htdemucs --overlap 0.1 -o $Pasta "$Pasta\musica.wav" *> "$Pasta\demucs.log"
  if ($LASTEXITCODE) { throw "a separação falhou, ver $Pasta\demucs.log" }
}
New-Item -ItemType Directory -Force "$entrada\solo" | Out-Null
$arquivos = @(Get-ChildItem -LiteralPath $entrada, "$entrada\solo" -File | Where-Object { $_.Extension -match '^\.(mp3|mp4|m4a|wav|webm|flac|ogg|opus)$' })
if (-not $arquivos) { "Nenhuma música em $entrada"; return }
$n = 0
foreach ($a in $arquivos) {
  $n++
  $nome = $a.BaseName -replace '^YTSave\.to_YouTube_Media_.{11}_', '' -replace '_\d{3}_\d+p$', ''
  if ($nome -notmatch ' ') { $nome = $nome -replace '[-_]+', ' ' }
  $nome = $nome.Trim()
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
  if (Test-Path -LiteralPath "$musicas\$id.js") { "[$n de $($arquivos.Count)] $nome já está pronta"; continue }
  "[$n de $($arquivos.Count)] $nome"
  $t = Join-Path $env:TEMP "canto-$id"
  New-Item -ItemType Directory -Force $t | Out-Null
  try {
    ffmpeg -v error -y -i $a.FullName -vn -ar 44100 -ac 2 "$t\musica.wav"
    if ($LASTEXITCODE) { throw 'não consegui ler o áudio' }
    if ($a.Directory.Name -eq 'solo') {
      '   separando os instrumentos...'
      Split-Musica $t
      $s = "$t\htdemucs\musica"
      ffmpeg -v error -y -i "$s\other.wav" -ac 1 -ar 22050 -c:a pcm_s16le "$t\solo22.wav"
      ffmpeg -v error -y -i "$s\other.wav" -ac 1 -c:a libmp3lame -b:a 96k "$t\guia.mp3"
      ffmpeg -v error -y -i "$s\drums.wav" -i "$s\bass.wav" -i "$s\vocals.wav" -filter_complex 'amix=inputs=3:normalize=0' -c:a libmp3lame -b:a 160k "$t\som.mp3"
      if ($LASTEXITCODE) { throw 'não consegui juntar o acompanhamento' }
      '   tirando as notas do solo...'
      $saida = @(& $py "$PSScriptRoot\fazer_notas.py" "$t\solo22.wav" --solo "$t\notas.txt" $nome)
      if ($LASTEXITCODE) { throw 'não consegui tirar as notas' }
      "   $($saida[1])"
      & $py "$PSScriptRoot\empacotar.py" $musicas $id $nome "$t\som.mp3" "$t\guia.mp3" "$t\notas.txt" | ForEach-Object { "   pronta; $_" }
      if ($LASTEXITCODE) { throw 'não consegui montar o arquivo do app' }
      Add-Estudo $s $id $nome
      Remove-Item -LiteralPath $t -Recurse -Force -Confirm:$false
      continue
    }
    '   separando a voz e os instrumentos...'
    Split-Musica $t
    $s = "$t\htdemucs\musica"
    ffmpeg -v error -y -i "$s\vocals.wav" -ar 22050 -c:a pcm_s16le "$t\voz22.wav"
    ffmpeg -v error -y -i "$s\vocals.wav" -ac 1 -ar 16000 -c:a pcm_s16le "$t\voz16.wav"
    ffmpeg -v error -y -i "$s\drums.wav" -i "$s\bass.wav" -i "$s\other.wav" -filter_complex 'amix=inputs=3:normalize=0' -c:a libmp3lame -b:a 160k "$t\som.mp3"
    ffmpeg -v error -y -i "$s\vocals.wav" -ac 1 -c:a libmp3lame -b:a 96k "$t\guia.mp3"
    # Idioma: ouve 30 s do meio da voz, sem os silêncios, porque o começo costuma ser só instrumental.
    $lingua = 'pt'
    ffmpeg -v error -y -i "$t\voz16.wav" -af 'silenceremove=stop_periods=-1:stop_duration=0.5:stop_threshold=-40dB' -c:a pcm_s16le "$t\semsil.wav"
    $dur = 0.0
    [void][double]::TryParse((ffprobe -v error -show_entries format=duration -of csv=p=0 "$t\semsil.wav"), 'Float', [Globalization.CultureInfo]::InvariantCulture, [ref]$dur)
    if ($dur -gt 3) {
      ffmpeg -v error -y -ss ([int][Math]::Floor($dur / 3)) -t 30 -i "$t\semsil.wav" "$t\amostra.wav"
      & $whisper -m $modelo -f "$t\amostra.wav" -dl *> "$t\idioma.log"
      if ((Get-Content "$t\idioma.log" -Raw) -match 'auto-detected language: (\w+)') { $lingua = $Matches[1] }
    }
    "   transcrevendo a letra (idioma: $lingua)..."
    & $whisper -m $modelo -f "$t\voz16.wav" -l $lingua -mc 0 -sns -ojf -of "$t\letra" -np *> "$t\whisper.log"
    if ($LASTEXITCODE) { throw "a letra falhou, ver $t\whisper.log" }
    '   tirando as notas...'
    $saida = @(& $py "$PSScriptRoot\fazer_notas.py" "$t\voz22.wav" "$t\letra.json" "$t\notas.txt" $nome)
    if ($LASTEXITCODE) { throw 'não consegui tirar as notas' }
    $saida | Select-Object -First 2 | ForEach-Object { "   $_" }
    & $py "$PSScriptRoot\empacotar.py" $musicas $id $nome "$t\som.mp3" "$t\guia.mp3" "$t\notas.txt" | ForEach-Object { "   pronta; $_" }
    if ($LASTEXITCODE) { throw 'não consegui montar o arquivo do app' }
    Add-Estudo $s $id $nome
    Remove-Item -LiteralPath $t -Recurse -Force -Confirm:$false
  } catch { "   NÃO DEU: $_" }
}
'Terminou. Aperte F5 no app para ver as músicas.'