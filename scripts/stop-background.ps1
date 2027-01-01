param(
    [int]$Port = 3080,
    [switch]$PreserveAutoResume
)

$ErrorActionPreference = "SilentlyContinue"

$RootDir = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$DataDir = Join-Path $RootDir "data"
$PidFile = Join-Path $DataDir "server.pid"
$TunnelPidFile = Join-Path $DataDir "tunnel.pid"
$PublicUrlFile = Join-Path $DataDir "public-url.txt"

if (Test-Path $TunnelPidFile) {
    $rawTunnelPid = (Get-Content $TunnelPidFile | Select-Object -First 1)
    if ($rawTunnelPid -match '^\d+$') {
        $tPid = [int]$rawTunnelPid
        $tProc = Get-Process -Id $tPid
        if ($tProc) {
            Stop-Process -Id $tPid -Force
            Write-Host "[J2ME Cloud Runner] Stopped Cloudflare Tunnel (PID: $tPid)."
        }
    }
    Remove-Item -Force $TunnelPidFile
}
if (Test-Path $PublicUrlFile) {
    Remove-Item -Force $PublicUrlFile
}

$stoppedNodePid = $null
if (Test-Path $PidFile) {
    $rawPid = (Get-Content $PidFile | Select-Object -First 1)
    if ($rawPid -match '^\d+$') {
        $pidNum = [int]$rawPid
        $proc = Get-Process -Id $pidNum
        if ($proc) {
            $stoppedNodePid = $pidNum
            Stop-Process -Id $pidNum -Force
            Write-Host "[J2ME Cloud Runner] Stopped background Node server (PID: $pidNum)."
        }
    }
    Remove-Item -Force $PidFile
}

# Stop child JVMs owned by the stopped Node server (or orphaned JVMs from this workspace)
$escapedRoot = [Regex]::Escape($RootDir)
Get-CimInstance Win32_Process -Filter "Name='java.exe'" | Where-Object {
    $_.CommandLine -match $escapedRoot -and $_.CommandLine -match 'webj2me\.WebRunner'
} | ForEach-Object {
    $parentAlive = $false
    if ($_.ParentProcessId -and ($null -eq $stoppedNodePid -or $_.ParentProcessId -ne $stoppedNodePid)) {
        $parentProc = Get-Process -Id $_.ParentProcessId -ErrorAction SilentlyContinue
        if ($parentProc -and $parentProc.ProcessName -like 'node*') {
            $parentAlive = $true
        }
    }
    if (-not $parentAlive) {
        Stop-Process -Id $_.ProcessId -Force
        Write-Host "[J2ME Cloud Runner] Stopped child JVM (PID: $($_.ProcessId))."
    }
}

Write-Host "[J2ME Cloud Runner] Background server stopped."
