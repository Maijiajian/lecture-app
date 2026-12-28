# Build the Android APK (release, self-signed).
# Usage (PowerShell):
#   $env:JAVA_HOME   = 'C:\path\to\jdk-17'
#   $env:ANDROID_HOME = 'C:\path\to\android-sdk'
#   .\scripts\build-apk.ps1 [-Gradle C:\path\to\gradle.bat]
# The Android Gradle Plugin rejects project paths with non-ASCII characters, so this script
# copies the project into an ASCII-only temp folder, builds there, and copies the APK to dist/.
param(
  [string]$AppRoot = (Split-Path -Parent $PSScriptRoot),
  [string]$BuildDir = (Join-Path $env:LOCALAPPDATA 'StudyCockpitBuild'),
  [string]$Gradle = ''
)

$ErrorActionPreference = 'Stop'
$AppRoot = (Resolve-Path $AppRoot).Path
if (-not $env:JAVA_HOME) { throw 'JAVA_HOME is not set (needs JDK 17)' }
if (-not $env:ANDROID_HOME) { throw 'ANDROID_HOME is not set (needs Android SDK)' }
if (-not $Gradle) {
  $cmd = Get-Command gradle -ErrorAction SilentlyContinue
  if ($cmd) { $Gradle = $cmd.Source } else { throw 'gradle not found; pass -Gradle <path to gradle.bat> (Gradle 8.7+)' }
}

$BuildDir = [System.IO.Path]::GetFullPath($BuildDir)
if ($BuildDir -match '[^\x00-\x7F]') { throw "BuildDir must be an ASCII path: $BuildDir" }
$androidOut = Join-Path $BuildDir 'android'
$webOut = Join-Path $BuildDir 'web'

Write-Host "== Syncing project to $BuildDir"
New-Item -ItemType Directory -Force -Path $androidOut, $webOut | Out-Null

robocopy (Join-Path $AppRoot 'android') $androidOut /MIR /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -ge 8) { throw "robocopy android failed ($LASTEXITCODE)" }

foreach ($dir in @('css', 'js', 'icons')) {
  robocopy (Join-Path $AppRoot $dir) (Join-Path $webOut $dir) /MIR /NFL /NDL /NJH /NJS /NP | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "robocopy $dir failed" }
}
foreach ($file in @('index.html', 'favicon.svg', 'favicon.png', 'manifest.webmanifest', 'logo.png')) {
  $src = Join-Path $AppRoot $file
  if (Test-Path $src) { Copy-Item $src (Join-Path $webOut $file) -Force }
}

$sdk = $env:ANDROID_HOME
if ($sdk -match '[^\x00-\x7F]') {
  $sdk = (New-Object -ComObject Scripting.FileSystemObject).GetFolder($sdk).ShortPath
}
Set-Content -Path (Join-Path $androidOut 'local.properties') -Value ("sdk.dir=" + ($sdk -replace '\\', '\\')) -Encoding ascii

Write-Host '== Running gradle assembleRelease'
$prevPref = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
Push-Location $androidOut
try {
  & $Gradle --no-daemon --console=plain assembleRelease "-PwebRoot=$webOut" 2>&1 | ForEach-Object { Write-Host $_ }
  $code = $LASTEXITCODE
} finally {
  Pop-Location
  $ErrorActionPreference = $prevPref
}
if ($code -ne 0) { throw "gradle build failed (exit $code)" }

$apk = Join-Path $androidOut 'app\build\outputs\apk\release\app-release.apk'
if (-not (Test-Path $apk)) { throw "APK not found: $apk" }

$gradleFile = Get-Content (Join-Path $AppRoot 'android\app\build.gradle') -Raw
$version = 'dev'
if ($gradleFile -match "def appVersion = '([^']+)'") { $version = $Matches[1] }
$dist = Join-Path $AppRoot 'dist'
New-Item -ItemType Directory -Force -Path $dist | Out-Null
$target = Join-Path $dist "study-cockpit-v$version.apk"
Copy-Item $apk $target -Force
Write-Host "== APK ready: $target" -ForegroundColor Green
Get-Item $target | Select-Object FullName, Length
