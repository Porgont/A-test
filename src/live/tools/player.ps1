# Read-only local observer for Windows 10/11. The launcher supplies the script through -Command.
# We never ask a player to play, pause or seek. Ignore all unrelated media sessions.
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$managerType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime]
$propertiesType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties,Windows.Media.Control,ContentType=WindowsRuntime]
$asyncTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Length -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
} | Select-Object -First 1
function Read-MediaOperation ($Operation, $ResultType) {
    $task = $asyncTask.MakeGenericMethod($ResultType).Invoke($null, @($Operation))
    if (-not $task.Wait(3500)) { throw 'SMTC timeout' }
    return $task.Result
}
function Get-HoshiPlayerName ([string]$Identifier) {
    if ($Identifier -match '(?i)qqmusic|qq\.music|qq音乐') {return 'qq'}
    if ($Identifier -match '(?i)cloudmusic|netease.{0,10}music|网易云音乐') {return 'netease'}
    return ''
}
$manager = $null
$once = $env:HOSHI_SAMPLE -eq '1'
do {
    $rows = @()
    $status = 'ok'
    try {
        if ($null -eq $manager) { $manager = Read-MediaOperation ($managerType::RequestAsync()) $managerType }
        foreach ($session in $manager.GetSessions()) {
            $source = Get-HoshiPlayerName $session.SourceAppUserModelId
            if (-not $source) { continue }
            try {
                $props = Read-MediaOperation ($session.TryGetMediaPropertiesAsync()) $propertiesType
                if (-not $props.Title) { continue }
                $info = $session.GetPlaybackInfo()
                $position = 0
                $duration = 0
                $updated = 0
                try {
                    $t = $session.GetTimelineProperties()
                    $position = $t.Position.TotalSeconds
                    $duration = $t.EndTime.TotalSeconds
                    $updated = $t.LastUpdatedTime.ToUnixTimeMilliseconds()
                } catch { $updated = 0 }
                $rows += [ordered]@{
                    source=$source; title=$props.Title; artist=$props.Artist
                    playing=($info.PlaybackStatus.ToString() -eq 'Playing'); rate=[double]$info.PlaybackRate
                    position=$position; duration=$duration; updated=$updated; kind='smtc'
                }
            } catch { $status='properties' }
        }
    } catch { $status='unavailable'; $manager=$null }
    # The Win32 title is used only for the two named players when SMTC is not available.
    $apps = @(Get-Process -Name QQMusic,cloudmusic -ErrorAction SilentlyContinue)
    foreach ($app in $apps) {
        $name = Get-HoshiPlayerName $app.ProcessName
        if ($rows.source -contains $name) { continue }
        $caption = $app.MainWindowTitle -replace '\s+[-|]\s+(QQ音乐|网易云音乐|QQ Music|CloudMusic)$',''
        if ($caption -match '^(.+?)\s+[-–—]\s+(.+?)$') {
            $rows += [ordered]@{ source=$name; title=$Matches[1]; artist=$Matches[2]; playing=$true; kind='title' }
        }
    }
    $running = @($apps | ForEach-Object {Get-HoshiPlayerName $_.ProcessName} | Sort-Object -Unique)
    $json = ConvertTo-Json -InputObject ([ordered]@{status=$status; rows=$rows; running=$running}) -Compress -Depth 5
    [Console]::WriteLine($json)
    if (-not $once) { Start-Sleep -Milliseconds 1100 }
} while (-not $once)
