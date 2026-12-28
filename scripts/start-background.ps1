param(
    [int]$Port = 3080,
    [string]$Password = ""
)

$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$DataDir = Join-Path $RootDir "data"
$PidFile = Join-Path $DataDir "server.pid"
$OutLog = Join-Path $DataDir "server.log"
$ErrLog = Join-Path $DataDir "server.err.log"

New-Item -ItemType Directory -Force -Path $DataDir | Out-Null

if (Test-Path $PidFile) {
    $existingRaw = (Get-Content $PidFile -ErrorAction SilentlyContinue | Select-Object -First 1)
    if ($existingRaw -match '^\d+$') {
        $existingPid = [int]$existingRaw
        $existingProc = Get-Process -Id $existingPid -ErrorAction SilentlyContinue
        if ($existingProc -and $existingProc.ProcessName -like "node*") {
            Write-Host "[J2ME Cloud Runner] Server is already running in background (PID: $existingPid)"
            try {
                $health = Invoke-RestMethod -Uri "http://127.0.0.1:$Port/api/health" -TimeoutSec 3
                Write-Host "[J2ME Cloud Runner] Local URL: http://localhost:$Port"
                foreach ($u in $health.lanUrls) {
                    Write-Host "[J2ME Cloud Runner] LAN URL:   $u"
                }
            } catch {}
            exit 0
        }
    }
    Remove-Item -Force $PidFile -ErrorAction SilentlyContinue
}

$env:HOST = "0.0.0.0"
$env:PORT = "$Port"
if (-not [string]::IsNullOrEmpty($Password)) {
    $env:WEB_PASSWORD = $Password
}

$nodeCmd = Get-Command node -ErrorAction Stop
$proc = Start-Process -FilePath $nodeCmd.Source `
    -ArgumentList "server/index.js" `
    -WorkingDirectory $RootDir `
    -WindowStyle Hidden `
    -RedirectStandardOutput $OutLog `
    -RedirectStandardError $ErrLog `
    -PassThru

Set-Content -Path $PidFile -Value $proc.Id -Encoding ASCII

$health = $null
for ($i = 0; $i -lt 30; $i++) {
    if ($proc.HasExited) {
        Write-Error "Server exited unexpectedly (code=$($proc.ExitCode)). Check $ErrLog"
        exit 1
    }
    try {
        $health = Invoke-RestMethod -Uri "http://127.0.0.1:$Port/api/health" -TimeoutSec 2
        if ($health.ok) { break }
    } catch {
        Start-Sleep -Milliseconds 500
    }
}

if (-not $health -or -not $health.ok) {
    Write-Error "Server started (PID $($proc.Id)) but /api/health did not respond in time. Check $OutLog / $ErrLog"
    exit 1
}

Write-Host "[J2ME Cloud Runner] Running in background (PID: $($proc.Id))"
Write-Host "[J2ME Cloud Runner] Local URL: http://localhost:$Port"
foreach ($u in $health.lanUrls) {
    Write-Host "[J2ME Cloud Runner] LAN URL:   $u"
}
Write-Host "[J2ME Cloud Runner] Logs:      $OutLog"
