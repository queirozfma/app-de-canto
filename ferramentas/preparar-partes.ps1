# Prepara uma música só, em duas partes, para a tela "Pôr música nova". Quem chama é o App de Canto.exe:
#   preparar.ps1 -Trabalho <pasta> -Parte audio     separa a voz e transcreve a letra
#   preparar.ps1 -Trabalho <pasta> -Parte montar    casa a letra colada, tira as notas e monta a música
# A pasta traz audio.<ext>, nome.txt e, se houver, letra.txt. Nome e letra nunca passam por linha de comando.
# O programa pode matar tudo no meio: cada arquivo só ganha o nome certo quando está inteiro, e chamar de novo continua dali.
# Saída, uma por linha: ETAPA nome | DETALHE texto | AVISO texto | ERRO texto (sai com 1) | PRONTA id | ONDE placa ou processador | PORCENTO número
$utf8 = New-Object Text.UTF8Encoding $false
try { [Console]::OutputEncoding = $utf8 } catch { } # sem janela de console não há o que mudar
$OutputEncoding = $utf8
$env:PYTHONIOENCODING = 'utf-8'
$saidaDasPartes = 0

function Write-Linha([string]$Tipo, [string]$Texto) { "$Tipo $(($Texto -replace '\s+', ' ').Trim())" }
function Write-Andamento([string]$Texto) { Write-Host (Write-Linha DETALHE $Texto) }
function Write-Onde([string]$Lugar) { Write-Host "ONDE $Lugar" }
function Write-Porcento([int]$Numero) { Write-Host "PORCENTO $Numero" }
function Write-Inteiro([string]$Arquivo, [string]$Texto) {
  [IO.File]::WriteAllText("$Arquivo.novo", $Texto, $utf8)
  Move-Item -LiteralPath "$Arquivo.novo" -Destination $Arquivo -Force -ErrorAction Stop
}
# Roda um programa em Python desta pasta com o nome lido do arquivo. O erro dele vai para um registro.
function Invoke-ComNome([string]$t, [string]$Programa, [string[]]$Pedido, [string]$Falha) {
  $registro = "$t\$($Programa -replace '\.py$', '').log"
  $linhas = @(& $py "$PSScriptRoot\com_nome.py" "$t\nome.txt" $Programa @Pedido 2> $registro)
  if ($LASTEXITCODE) { throw "$Falha, ver $registro" }
  $linhas
}
# A música é nova? Se um "montar" anterior parou no meio, o arquivo em musicas/ é o nosso e pode ser refeito.
function Assert-Nova([string]$t, [string]$id) {
  if ((Test-Path -LiteralPath "$musicas\$id.js") -and -not (Test-Path -LiteralPath "$t\montando.txt")) { throw 'Esta música já está no app. Procure em Músicas prontas.' }
}
function Get-IdDoTrabalho([string]$t) {
  if (Test-Path -LiteralPath "$t\id.txt") { return [IO.File]::ReadAllText("$t\id.txt") }
  if (-not (Test-Path -LiteralPath "$t\nome.txt")) { throw "falta nome.txt em $t" }
  $nome = [IO.File]::ReadAllText("$t\nome.txt").Trim()
  if (-not $nome) { throw 'o nome da música está vazio' }
  $id = Get-Id $nome
  Assert-Nova $t $id
  Write-Inteiro "$t\id.txt" $id
  $id
}

function Invoke-ParteAudio([string]$t) {
  Assert-Nova $t (Get-IdDoTrabalho $t)
  Write-Linha ETAPA separar
  if (-not (Test-Path -LiteralPath "$t\faixas\musica\vocals.wav")) {
    $audio = @(Get-ChildItem -LiteralPath $t -File | Where-Object { $_.BaseName -eq 'audio' })[0]
    if (-not $audio) { throw "falta o arquivo audio em $t" }
    Save-Som "$t\musica.wav" @('-i', $audio.FullName, '-vn', '-ar', '44100', '-ac', '2')
    Split-Musica $t | ForEach-Object { Write-Linha DETALHE $_ }
    if (-not (Test-Path -LiteralPath "$t\htdemucs\musica\vocals.wav")) { throw 'a separação terminou sem a faixa da voz' }
    Move-Item -LiteralPath "$t\htdemucs" -Destination "$t\faixas" -ErrorAction Stop
  }
  Convert-Faixas "$t\faixas\musica" $t
  Write-Linha ETAPA transcrever
  if (Test-Path -LiteralPath "$t\letra.json") { return }
  $lingua = Get-Lingua $t
  Write-Linha DETALHE "Idioma: $lingua"
  Convert-Letra $t $lingua
}

# A letra colada pode ter mudado desde a última vez. Se o resultado mudar, as notas são refeitas.
function Join-Letra([string]$t) {
  $linhas = @(& $py "$PSScriptRoot\casar_letra.py" "$t\letra.json" "$t\letra.txt" "$t\voz16.wav" "$t\casada-nova.json" 2> "$t\casar_letra.log")
  if ($LASTEXITCODE) { throw "não consegui casar a letra, ver $t\casar_letra.log" }
  $linhas
  $igual = (Test-Path -LiteralPath "$t\casada.json") -and (Get-FileHash -LiteralPath "$t\casada.json").Hash -eq (Get-FileHash -LiteralPath "$t\casada-nova.json").Hash
  if (-not $igual -and (Test-Path -LiteralPath "$t\notas.txt")) { Remove-Item -LiteralPath "$t\notas.txt" -Force -Confirm:$false -ErrorAction Stop }
  Move-Item -LiteralPath "$t\casada-nova.json" -Destination "$t\casada.json" -Force -ErrorAction Stop
}

function Invoke-ParteMontar([string]$t) {
  $id = Get-IdDoTrabalho $t
  if (Test-Path -LiteralPath "$t\pronta.txt") { Write-Linha PRONTA $id; return }
  Assert-Nova $t $id
  foreach ($f in 'letra.json', 'voz16.wav', 'voz22.wav', 'som.mp3', 'guia.mp3') { if (-not (Test-Path -LiteralPath "$t\$f")) { throw "falta $f`: a parte audio não terminou" } }
  Write-Linha ETAPA letra
  Join-Letra $t
  Write-Linha ETAPA notas
  if (-not (Test-Path -LiteralPath "$t\notas.txt")) {
    Invoke-ComNome $t 'fazer_notas.py' @("$t\voz22.wav", "$t\casada.json", "$t\notas-novas.txt", '{nome}') 'não consegui tirar as notas' | Select-Object -First 2 | ForEach-Object { Write-Linha DETALHE $_ }
    Move-Item -LiteralPath "$t\notas-novas.txt" -Destination "$t\notas.txt" -Force -ErrorAction Stop
  }
  if (-not (Get-Item -LiteralPath "$t\notas.txt").Length) { Write-Linha AVISO 'Não achei voz cantada: a música entra no modo livre, sem letra nem notas.' }
  Write-Linha ETAPA montar
  Write-Inteiro "$t\montando.txt" $id
  Invoke-ComNome $t 'empacotar.py' @($musicas, $id, '{nome}', "$t\som.mp3", "$t\guia.mp3", "$t\notas.txt") 'não consegui montar o arquivo do app' | ForEach-Object { Write-Linha DETALHE $_ }
  # A tela de estudo é um extra da área Aulas: se ela falhar, a música continua pronta para o karaokê.
  # Ao trocar a letra de uma música pronta, as faixas já saíram, e a tela de estudo continua a que foi feita.
  try { if (Test-Path -LiteralPath "$t\faixas\musica") { [void](Invoke-ComNome $t 'fazer_estudo.py' @("$t\faixas\musica", $id, '{nome}', "$musicas\$id.js", "$app\estudos") 'a tela de estudo não deu certo') } }
  catch { Write-Linha AVISO 'A tela de estudo (Aulas) não deu certo, mas a música está pronta para o karaokê.' }
  Write-Inteiro "$t\pronta.txt" $id
  Write-Linha PRONTA $id
}

try {
  if (-not $Parte -or -not $Trabalho -or -not (Test-Path -LiteralPath $Trabalho -PathType Container)) { throw 'use -Trabalho com uma pasta que existe e -Parte audio ou montar' }
  $t = (Get-Item -LiteralPath $Trabalho).FullName.TrimEnd('\')
  if ($Parte -eq 'audio') { Invoke-ParteAudio $t } else { Invoke-ParteMontar $t }
} catch {
  Write-Linha ERRO $_.Exception.Message
  $saidaDasPartes = 1
}
