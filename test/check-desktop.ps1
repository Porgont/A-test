# Standalone Windows GUI check. Requires the compiler cache described in src/live/docs/NODE.md.
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$cache=Join-Path $root 'assets\offline\desktop'
& (Join-Path $PSScriptRoot 'compile-live.ps1') -Smoke
if($LASTEXITCODE -ne 0){exit $LASTEXITCODE}
Add-Type -AssemblyName System.IO.Compression.FileSystem
$dir=Join-Path $PSScriptRoot ('_desktop\qa-'+[Guid]::NewGuid().ToString('N'))
[IO.Compression.ZipFile]::ExtractToDirectory((Join-Path $root 'live\PuguaLive.zip'),$dir)
$pkg=Join-Path $dir 'PuguaLive'
if (Test-Path -LiteralPath (Join-Path $pkg 'data')){throw 'Use the public build'}
Copy-Item -LiteralPath (Join-Path $cache 'DesktopSmoke.exe') -Destination $pkg
New-Item -ItemType File -Path (Join-Path $pkg '.desktop-test') | Out-Null
Write-Host "Testing isolated Windows build in $pkg"
$before=$env:Path
try{
    $env:Path="$env:WINDIR\System32;$env:WINDIR"
    foreach ($option in '', '--unavailable', '--missing-sdk') {
        & (Join-Path $pkg 'DesktopSmoke.exe') $option
        if($LASTEXITCODE -ne 0){exit $LASTEXITCODE}
    }
}finally{$env:Path=$before}
