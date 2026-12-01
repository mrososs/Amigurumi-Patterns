# Builds the signed CLIENT DEMO APK (Windows PowerShell 5.1). One command, repeatable:
#
#   powershell -ExecutionPolicy Bypass -File apps\mobile\scripts\build-demo-apk.ps1
#
# Needs (outside the repository, see docs/development/ANDROID-DEMO-BUILD.md):
#   <ToolsDir>\jdk21                      JDK 21
#   <ToolsDir>\android-sdk                Android SDK (platform 37, build-tools 37)
#   <ToolsDir>\keys\demo-signing.env      AMG_KEYSTORE, AMG_KEYSTORE_PASSWORD, AMG_KEY_ALIAS, AMG_KEY_PASSWORD (never committed)
#   <ToolsDir>\tmp                        a short temp folder (see the note on the JDK socket bug below)
#
# Output: client-demo\Amigurumi-Client-Demo.apk at the repository root (git-ignored: it carries client brand files).
param(
  [string]$ToolsDir = 'D:\tools',
  [string]$ApiUrl = 'https://amigurumi-api-staging.amigurumi-patterns.workers.dev',
  [string]$VersionName = '0.9.1-demo',
  [string]$VersionCode = '2',
  # where the finished APK is copied; default: client-demo\ at the repository root (git-ignored)
  [string]$OutDir = ''
)
$ErrorActionPreference = 'Stop'
$mobile = Split-Path -Parent $PSScriptRoot
$repo = Resolve-Path (Join-Path $mobile '..\..')
$android = Join-Path $mobile 'android'

# signing secrets come from a file outside the repository and are never printed
$signing = Join-Path $ToolsDir 'keys\demo-signing.env'
if (-not (Test-Path $signing)) { throw "Signing file not found: $signing" }
Get-Content $signing | ForEach-Object {
  if ($_ -match '^\s*([A-Z_]+)\s*=\s*(.*)\s*$') { Set-Item -Path "Env:$($Matches[1])" -Value $Matches[2].Trim('"') }
}
foreach ($name in 'AMG_KEYSTORE', 'AMG_KEYSTORE_PASSWORD', 'AMG_KEY_ALIAS', 'AMG_KEY_PASSWORD') {
  if (-not (Get-Item "Env:$name" -ErrorAction SilentlyContinue)) { throw "$name is missing from $signing" }
}

$env:JAVA_HOME = Join-Path $ToolsDir 'jdk21'
$env:ANDROID_HOME = Join-Path $ToolsDir 'android-sdk'
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
$env:Path = "$env:JAVA_HOME\bin;$env:Path"
# JDK 21 on Windows builds its NIO selector pipe from a Unix-domain socket in the temp folder; a short 8.3 path such as
# C:\Users\NAME~1\... makes Gradle fail with "Unable to establish loopback connection". Point it at a short folder.
$tmp = Join-Path $ToolsDir 'tmp'
New-Item -ItemType Directory -Force $tmp | Out-Null
$env:JAVA_TOOL_OPTIONS = "-Djdk.net.unixdomain.tmpdir=$tmp"
$env:AMG_VERSION_NAME = $VersionName
$env:AMG_VERSION_CODE = $VersionCode

Push-Location $mobile
try {
  Write-Host '== 1/5 web bundle (staging API, release assets only, no source maps)'
  $env:MOBILE_RELEASE_BUILD = '1'
  $env:VITE_API_MODE = 'staging'
  $env:VITE_API_BASE_URL = $ApiUrl
  pnpm exec vite build --emptyOutDir
  if ($LASTEXITCODE -ne 0) { throw 'vite build failed' }
  # never ship a build that could run on mock data: the staging address must be inside the web bundle
  $baked = Get-ChildItem (Join-Path $mobile 'dist\assets\*.js') | Select-String -Pattern ([regex]::Escape($ApiUrl)) -List
  if (-not $baked) { throw "The API address $ApiUrl is not in the web bundle: this build would not talk to the real API" }

  if (-not (Test-Path $android)) { pnpm exec cap add android }
  Write-Host '== 2/5 capacitor sync'
  pnpm exec cap sync android
  if ($LASTEXITCODE -ne 0) { throw 'cap sync failed' }

  Write-Host '== 3/5 native plugins, manifest, branding'
  node scripts/android-prepare.mjs
  if ($LASTEXITCODE -ne 0) { throw 'android-prepare failed' }
  node scripts/android-brand.mjs
  if ($LASTEXITCODE -ne 0) { throw 'android-brand failed' }
}
finally { Pop-Location }

Write-Host '== 4/5 gradle assembleRelease'
Push-Location $android
try {
  & .\gradlew.bat assembleRelease --no-daemon --console=plain
  if ($LASTEXITCODE -ne 0) { throw 'gradle failed' }
}
finally { Pop-Location }

Write-Host '== 5/5 copy and verify'
$built = Join-Path $android 'app\build\outputs\apk\release\app-release.apk'
$outDir = if ($OutDir) { $OutDir } else { Join-Path $repo 'client-demo' }
New-Item -ItemType Directory -Force $outDir | Out-Null
$target = Join-Path $outDir 'Amigurumi-Client-Demo.apk'
Copy-Item $built $target -Force
$buildTools = Get-ChildItem (Join-Path $env:ANDROID_HOME 'build-tools') | Sort-Object Name -Descending | Select-Object -First 1
& (Join-Path $buildTools.FullName 'apksigner.bat') verify --print-certs $target | Select-String 'Verifies|Number of signers'
& (Join-Path $buildTools.FullName 'aapt2.exe') dump badging $target | Select-String '^package:'
$item = Get-Item $target
Write-Host ('APK: {0}' -f $item.FullName)
Write-Host ('Size: {0:N1} MB ({1} bytes)' -f ($item.Length / 1MB), $item.Length)
Write-Host ('SHA-256: {0}' -f (Get-FileHash $target -Algorithm SHA256).Hash)
