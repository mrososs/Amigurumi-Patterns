# Generates the Android launcher icons and splash images from the approved brand files.
# Windows PowerShell 5.1, uses only System.Drawing (no downloads). Called by android-brand.mjs.
param(
  [Parameter(Mandatory = $true)][string]$ResDir,
  [Parameter(Mandatory = $true)][string]$MascotPath,
  [Parameter(Mandatory = $true)][string]$WordmarkPath
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$soft = [System.Drawing.ColorTranslator]::FromHtml('#FDE4EA')   # --ag-soft  (icon field)
$paper = [System.Drawing.ColorTranslator]::FromHtml('#FBF6F0')  # --ag-bg    (splash)

function New-Canvas([int]$w, [int]$h) {
  $bmp = New-Object System.Drawing.Bitmap $w, $h, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'HighQuality'; $g.InterpolationMode = 'HighQualityBicubic'; $g.PixelOffsetMode = 'HighQuality'
  [pscustomobject]@{ Bitmap = $bmp; G = $g }
}

function Save-Png($canvas, [string]$path) {
  New-Item -ItemType Directory -Force (Split-Path $path) | Out-Null
  $canvas.G.Dispose()
  $canvas.Bitmap.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
  $canvas.Bitmap.Dispose()
}

# Draws $img scaled to fit inside ($maxW x $maxH), centred on ($cx, $cy). Returns the drawn height.
function Draw-Fit($g, $img, [double]$cx, [double]$cy, [double]$maxW, [double]$maxH) {
  $scale = [Math]::Min($maxW / $img.Width, $maxH / $img.Height)
  $w = $img.Width * $scale; $h = $img.Height * $scale
  $g.DrawImage($img, [single]($cx - $w / 2), [single]($cy - $h / 2), [single]$w, [single]$h)
  return $h
}

function Rounded-Path([double]$size, [double]$radius) {
  $p = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $radius * 2
  $p.AddArc(0, 0, $d, $d, 180, 90); $p.AddArc($size - $d, 0, $d, $d, 270, 90)
  $p.AddArc($size - $d, $size - $d, $d, $d, 0, 90); $p.AddArc(0, $size - $d, $d, $d, 90, 90)
  $p.CloseFigure(); return $p
}

$mascot = [System.Drawing.Image]::FromFile($MascotPath)
$word = [System.Drawing.Image]::FromFile($WordmarkPath)

# ── launcher icons ──────────────────────────────────────────────────────────
$legacy = @{ mdpi = 48; hdpi = 72; xhdpi = 96; xxhdpi = 144; xxxhdpi = 192 }
$adaptive = @{ mdpi = 108; hdpi = 162; xhdpi = 216; xxhdpi = 324; xxxhdpi = 432 }
foreach ($d in $legacy.Keys) {
  $s = $legacy[$d]
  $c = New-Canvas $s $s
  $brush = New-Object System.Drawing.SolidBrush $soft
  $c.G.FillPath($brush, (Rounded-Path $s ($s * 0.22)))
  Draw-Fit $c.G $mascot ($s / 2) ($s / 2) ($s * 0.78) ($s * 0.78) | Out-Null
  Save-Png $c (Join-Path $ResDir "mipmap-$d\ic_launcher.png")

  $c = New-Canvas $s $s
  $c.G.FillEllipse($brush, 0, 0, $s - 1, $s - 1)
  Draw-Fit $c.G $mascot ($s / 2) ($s / 2) ($s * 0.70) ($s * 0.70) | Out-Null
  Save-Png $c (Join-Path $ResDir "mipmap-$d\ic_launcher_round.png")

  $a = $adaptive[$d]
  $c = New-Canvas $a $a   # transparent: the soft field comes from ic_launcher_background
  Draw-Fit $c.G $mascot ($a / 2) ($a / 2) ($a * 0.58) ($a * 0.58) | Out-Null
  Save-Png $c (Join-Path $ResDir "mipmap-$d\ic_launcher_foreground.png")
}

# ── splash: paper background, mascot over the Arabic wordmark ───────────────
function New-Splash([int]$w, [int]$h, [string]$path) {
  $c = New-Canvas $w $h
  $c.G.Clear($paper)
  $base = [Math]::Min($w, $h)
  $mh = $mascot.Height * [Math]::Min(($base * 0.46) / $mascot.Width, ($base * 0.46) / $mascot.Height)
  $wh = $word.Height * [Math]::Min(($base * 0.58) / $word.Width, ($base * 0.20) / $word.Height)
  $gap = $base * 0.05
  $top = ($h - ($mh + $gap + $wh)) / 2
  Draw-Fit $c.G $mascot ($w / 2) ($top + $mh / 2) ($base * 0.46) ($base * 0.46) | Out-Null
  Draw-Fit $c.G $word ($w / 2) ($top + $mh + $gap + $wh / 2) ($base * 0.58) ($base * 0.20) | Out-Null
  Save-Png $c $path
}
$port = @{ mdpi = @(320, 480); hdpi = @(480, 800); xhdpi = @(720, 1280); xxhdpi = @(960, 1600); xxxhdpi = @(1280, 1920) }
foreach ($d in $port.Keys) {
  $w = $port[$d][0]; $h = $port[$d][1]
  New-Splash $w $h (Join-Path $ResDir "drawable-port-$d\splash.png")
  New-Splash $h $w (Join-Path $ResDir "drawable-land-$d\splash.png")
}
New-Splash 720 1280 (Join-Path $ResDir 'drawable\splash.png')

# icon used by the Android 12+ system splash (needs padding inside the circular mask)
$c = New-Canvas 432 432
Draw-Fit $c.G $mascot 216 216 230 230 | Out-Null
Save-Png $c (Join-Path $ResDir 'drawable\splash_icon.png')

$mascot.Dispose(); $word.Dispose()
Write-Output 'icons and splash generated'
