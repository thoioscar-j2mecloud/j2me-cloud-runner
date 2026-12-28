param(
    [int]$Port = 3080,
    [switch]$PreserveAutoResume
)

$ErrorActionPreference = "SilentlyContinue"

$RootDir = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$DataDir = Join-Path $RootDir "data"
$PidFile = Join-Path $DataDir "server.pid"

if (-not $PreserveAutoResume) {
    try {
        Invoke-RestMethod -Uri "http://127.0.0.1:$Port/api/sessions/stop-all" -Method Post -TimeoutSec 5 | Out-Null
        Write-Host "[J2ME Cloud Runner] Stopped all active sessions."
    } catch {}
}

if (Test-Path $PidFile) {
    $rawPid = (Get-Content $PidFile | Select-Object -First 1)
    if ($rawPid -match '^\d+$') {
        $pidNum = [int]$rawPid
        $proc = Get-Process -Id $pidNum
        if ($proc) {
            Stop-Process -Id $pidNum -Force
            Write-Host "[J2ME Cloud Runner] Stopped background Node server (PID: $pidNum)."
        }
    }
    Remove-Item -Force $PidFile
}

# Clean up any leftover J2ME worker processes launched from this workspace
$escapedRoot = [Regex]::Escape($RootDir)
Get-CimInstance Win32_Process -Filter "Name='java.exe'" | Where-Object {
    $_.CommandLine -match $escapedRoot -and $_.CommandLine -match 'webj2me\.WebRunner'
} | ForEach-Object {
    Stop-Process -Id $_.ProcessId -Force
    Write-Host "[J2ME Cloud Runner] Stopped child JVM (PID: $($_.ProcessId))."
}

Write-Host "[J2ME Cloud Runner] Background server stopped."
