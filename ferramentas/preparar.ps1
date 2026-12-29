# Prepara para o app todas as músicas da pasta "para-preparar": separa a voz, transcreve a letra e tira as notas.
# Música instrumental: põe na pasta "para-preparar\solo", e a melodia sai do instrumento solista.
# Roda tudo no PC. Não altera os arquivos originais e pula as músicas que já estão prontas.
# Com -Trabalho e -Parte, prepara uma música só, em etapas, para a tela "Pôr música nova" (ver preparar-partes.ps1).
param([string]$Trabalho, [ValidateSet('audio', 'montar')][string]$Parte)
. "$PSScriptRoot\preparar-base.ps1"
if ($Trabalho -or $Parte) { . "$PSScriptRoot\preparar-partes.ps1"; exit $saidaDasPartes }
New-Item -ItemType Directory -Force "$entrada\solo" | Out-Null
$arquivos = @(Get-ChildItem -LiteralPath $entrada, "$entrada\solo" -File | Where-Object { $_.Extension -match '^\.(mp3|mp4|m4a|wav|webm|flac|ogg|opus)$' })
if (-not $arquivos) { "Nenhuma música em $entrada"; return }
$n = 0
foreach ($a in $arquivos) {
  $n++
  $nome = $a.BaseName -replace '^YTSave\.to_YouTube_Media_.{11}_', '' -replace '_\d{3}_\d+p$', ''
  if ($nome -notmatch ' ') { $nome = $nome -replace '[-_]+', ' ' }
  $nome = $nome.Trim()
  $id = Get-Id $nome
  if (Test-Path -LiteralPath "$musicas\$id.js") { "[$n de $($arquivos.Count)] $nome já está pronta"; continue }
  "[$n de $($arquivos.Count)] $nome"
  $t = Join-Path $env:TEMP "canto-$id"
  if (Test-Path -LiteralPath $t) { Remove-Item -LiteralPath $t -Recurse -Force -Confirm:$false } # sobra de uma tentativa que falhou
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
    Convert-Faixas $s $t
    $lingua = Get-Lingua $t
    "   transcrevendo a letra (idioma: $lingua)..."
    Convert-Letra $t $lingua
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