# Refaz "programa\App de Canto.exe". Só é preciso se algum programa*.cs mudar; mudança no HTML não precisa disso.
$ErrorActionPreference = 'Stop'
$app = Split-Path $PSScriptRoot
$saida = "$app\programa"
New-Item -ItemType Directory -Force $saida | Out-Null
# Peças do WebView2 da Microsoft: copiadas do Office na primeira vez.
$office = "$env:ProgramFiles\Microsoft Office\root\Office16\ADDINS\Microsoft Power Query for Excel Integrated\bin"
foreach ($n in 'Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.WinForms.dll', 'WebView2Loader.dll') {
  if (-not (Test-Path "$saida\$n")) { Copy-Item -LiteralPath "$office\$n" "$saida\$n" }
}
# Ícone: o círculo das 12 notas, com uma acesa.
Add-Type -AssemblyName System.Drawing
$imagens = foreach ($t in 256, 48, 32, 16) {
  $b = New-Object Drawing.Bitmap $t, $t
  $g = [Drawing.Graphics]::FromImage($b); $g.SmoothingMode = 'AntiAlias'; $g.Clear([Drawing.Color]::Transparent)
  $g.FillEllipse((New-Object Drawing.SolidBrush ([Drawing.ColorTranslator]::FromHtml('#16142d'))), 0, 0, $t - 1, $t - 1)
  $partes = if ($t -ge 48) { 12 } else { 6 }
  $larg = $t * 0.17; $m = $t * 0.17
  for ($i = 0; $i -lt $partes; $i++) {
    $cor = if ($i -eq 1) { '#22e6ff' } else { '#ff3ea5' }
    $caneta = New-Object Drawing.Pen ([Drawing.ColorTranslator]::FromHtml($cor)), $larg
    $passo = 360 / $partes
    $g.DrawArc($caneta, [single]$m, [single]$m, [single]($t - 2 * $m), [single]($t - 2 * $m), [single](-90 + $i * $passo - $passo * 0.36), [single]($passo * 0.72))
  }
  $g.Dispose()
  $ms = New-Object IO.MemoryStream; $b.Save($ms, [Drawing.Imaging.ImageFormat]::Png)
  @{ t = $t; bytes = $ms.ToArray() }
}
$f = New-Object IO.MemoryStream; $w = New-Object IO.BinaryWriter $f
$w.Write([uint16]0); $w.Write([uint16]1); $w.Write([uint16]$imagens.Count)
$pos = 6 + 16 * $imagens.Count
foreach ($i in $imagens) {
  $w.Write([byte]($i.t % 256)); $w.Write([byte]($i.t % 256)); $w.Write([uint16]0); $w.Write([uint16]1); $w.Write([uint16]32)
  $w.Write([uint32]$i.bytes.Length); $w.Write([uint32]$pos); $pos += $i.bytes.Length
}
foreach ($i in $imagens) { $w.Write([byte[]]$i.bytes) }
[IO.File]::WriteAllBytes("$PSScriptRoot\icone.ico", $f.ToArray())
# Com o programa aberto, o Windows não deixa trocar o .exe, mas deixa mudar o nome: a janela aberta continua e a próxima já é a nova.
Get-ChildItem -LiteralPath $saida -Filter 'App de Canto.antigo*.exe' | Remove-Item -Force -ErrorAction SilentlyContinue
if (Test-Path "$saida\App de Canto.exe") { Rename-Item -LiteralPath "$saida\App de Canto.exe" "App de Canto.antigo$(Get-Date -Format HHmmss).exe" }
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /platform:x64 /codepage:65001 /optimize `
  "/out:$saida\App de Canto.exe" "/win32icon:$PSScriptRoot\icone.ico" "/win32manifest:$PSScriptRoot\programa.manifest" `
  "/r:$saida\Microsoft.Web.WebView2.Core.dll" "/r:$saida\Microsoft.Web.WebView2.WinForms.dll" /r:System.Web.Extensions.dll `
  "$PSScriptRoot\programa.cs" "$PSScriptRoot\programa-links.cs" "$PSScriptRoot\programa-processo.cs" "$PSScriptRoot\programa-nova.cs" "$PSScriptRoot\programa-fila.cs" "$PSScriptRoot\programa-medidas.cs"
if ($LASTEXITCODE) { throw 'não compilou' }
"Pronto: $saida\App de Canto.exe"