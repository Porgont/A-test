# Build the portable Windows GUI with the SDK compiler and the inbox .NET Framework.
# A build never changes the user's installed runtimes, startup choices or personal data.
param([switch]$Smoke)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$cache = Join-Path $root 'assets\offline\desktop'
$source = Join-Path $root 'src\live\desktop'
$framework = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'
$dotnet = (Get-Command dotnet.exe).Source
$compiler = Get-ChildItem -LiteralPath (Join-Path (Split-Path $dotnet) 'sdk') -Directory |
    Where-Object { $_.Name -match '^[0-9.]+$' } | Sort-Object { [version]$_.Name } -Descending |
    ForEach-Object { Join-Path $_.FullName 'Roslyn\bincore\csc.dll' } |
    Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
if (!$compiler) { throw 'Install a .NET SDK to compile the Windows launcher' }

# Bundle multiple sizes of the existing public icon. No custom portrait is a build input.
Add-Type -AssemblyName System.Drawing
$png = [Drawing.Image]::FromFile((Join-Path $root 'src\live\public\art\pugua.png'))
$ico = Join-Path $cache 'PuguaLive.ico'
$sizes = @(16, 24, 32, 48, 64, 128, 256)
$parts = [Collections.Generic.List[byte[]]]::new()
try {
    foreach ($size in $sizes) {
        $out = [Drawing.Bitmap]::new($size,$size,[Drawing.Imaging.PixelFormat]::Format32bppArgb)
        $g = [Drawing.Graphics]::FromImage($out)
        $data = [IO.MemoryStream]::new()
        try {
            $g.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
            $g.PixelOffsetMode = [Drawing.Drawing2D.PixelOffsetMode]::HighQuality
            $g.DrawImage($png,0,0,$size,$size)
            $out.Save($data,[Drawing.Imaging.ImageFormat]::Png)
            $parts.Add($data.ToArray())
        } finally { $g.Dispose(); $out.Dispose(); $data.Dispose() }
    }
} finally { $png.Dispose() }
$writer = [IO.BinaryWriter]::new([IO.File]::Create($ico))
try {
    $writer.Write([uint16]0); $writer.Write([uint16]1); $writer.Write([uint16]$parts.Count)
    $offset = 6 + 16 * $parts.Count
    for ($i=0; $i -lt $parts.Count; $i++) {
        $edge = [byte]($sizes[$i] % 256)
        $writer.Write($edge); $writer.Write($edge); $writer.Write([uint16]0)
        $writer.Write([uint16]1); $writer.Write([uint16]32)
        $writer.Write([int]$parts[$i].Length); $writer.Write([int]$offset)
        $offset += $parts[$i].Length
    }
    foreach ($data in $parts) { $writer.Write([byte[]]$data) }
} finally { $writer.Dispose() }

$exe = Join-Path $cache 'Launcher.exe'
$options = @('/nologo','/noconfig','/nostdlib+','/deterministic+','/platform:x64','/optimize+','/debug-','/codepage:65001',
    "/win32icon:$ico","/win32manifest:$source\app.manifest","/pathmap:$root=.")
if ($Smoke) {
    $exe = Join-Path $cache 'DesktopSmoke.exe'
    $options += @('/target:exe','/main:PuguaLive.DesktopSmoke',"$root\test\desktop-smoke.cs")
} else { $options += '/target:winexe' }
$options += "/out:$exe"
foreach ($ref in 'mscorlib','System','System.Core','System.Drawing','System.Windows.Forms','System.Net.Http','System.Runtime.Serialization','System.Xml','Microsoft.CSharp') {
    $options += "/reference:$framework\$ref.dll"
}
foreach ($ref in 'Microsoft.Web.WebView2.Core','Microsoft.Web.WebView2.WinForms') {
    $options += "/reference:$cache\$ref.dll"
}
$options += @("$source\Launcher.cs","$source\TrayHost.cs","$source\Embedded.cs")
& $dotnet $compiler @options
if ($LASTEXITCODE -ne 0) {exit $LASTEXITCODE}
Write-Host (Split-Path $exe -Leaf) ((Get-FileHash -LiteralPath $exe).Hash.ToLowerInvariant())
