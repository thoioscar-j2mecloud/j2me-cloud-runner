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

function Refresh-RuntimePath {
    $parts = @()
    $mPath = [Environment]::GetEnvironmentVariable("Path", "Machine")
    $uPath = [Environment]::GetEnvironmentVariable("Path", "User")
    if ($mPath) { $parts += ($mPath -split ';') }
    if ($uPath) { $parts += ($uPath -split ';') }
    if ($env:Path) { $parts += ($env:Path -split ';') }

    $candidates = @(
        (Join-Path $env:ProgramFiles "nodejs"),
        (Join-Path ${env:ProgramFiles(x86)} "nodejs")
    )
    foreach ($pattern in @(
        (Join-Path $env:ProgramFiles "Eclipse Adoptium\*\bin"),
        (Join-Path $env:ProgramFiles "Java\*\bin"),
        (Join-Path $env:ProgramFiles "Microsoft\jdk*\bin"),
        (Join-Path $env:ProgramFiles "Zulu\*\bin")
    )) {
        try {
            Get-ChildItem -Path $pattern -Directory -ErrorAction SilentlyContinue | ForEach-Object {
                $candidates += $_.FullName
            }
        } catch {}
    }

    $seen = [System.Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
    $final = @()
    foreach ($p in ($candidates + $parts)) {
        if ([string]::IsNullOrWhiteSpace($p)) { continue }
        $clean = $p.Trim().TrimEnd('\')
        if ($clean -and (Test-Path $clean) -and $seen.Add($clean)) {
            $final += $clean
        }
    }
    $env:Path = ($final -join ';')
}

function Get-LocalLanUrls([int]$ListenPort) {
    $urls = @()
    try {
        $ips = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
            Where-Object {
                $_.IPAddress -ne '127.0.0.1' -and
                $_.IPAddress -notlike '169.254.*' -and
                $_.PrefixOrigin -ne 'WellKnown'
            } |
            Select-Object -ExpandProperty IPAddress -Unique
        foreach ($ip in $ips) {
            $urls += "http://${ip}:${ListenPort}"
        }
    } catch {}
    return $urls
}

Refresh-RuntimePath

if (Test-Path $PidFile) {
    $existingRaw = (Get-Content $PidFile -ErrorAction SilentlyContinue | Select-Object -First 1)
    if ($existingRaw -match '^\d+$') {
        $existingPid = [int]$existingRaw
        $existingProc = Get-Process -Id $existingPid -ErrorAction SilentlyContinue
        if ($existingProc -and $existingProc.ProcessName -like "node*") {
            Write-Host "[J2ME Cloud Runner] Server is already running in background (PID: $existingPid)"
            Write-Host "[J2ME Cloud Runner] Local URL: http://localhost:$Port"
            foreach ($u in (Get-LocalLanUrls $Port)) {
                Write-Host "[J2ME Cloud Runner] LAN URL:   $u"
            }
            exit 0
        }
    }
    Remove-Item -Force $PidFile -ErrorAction SilentlyContinue
}

$env:HOST = "0.0.0.0"
$env:PORT = "$Port"
$env:AUTO_RESUME_SESSIONS = "true"
if (-not [string]::IsNullOrEmpty($Password)) {
    $env:ADMIN_PASSWORD = $Password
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

$ready = $false
for ($i = 0; $i -lt 30; $i++) {
    if ($proc.HasExited) {
        Write-Host "[J2ME Cloud Runner] Server exited unexpectedly (code=$($proc.ExitCode))." -ForegroundColor Red
        if (Test-Path $ErrLog) {
            Write-Host "--- Last lines of server.err.log ---" -ForegroundColor Yellow
            Get-Content $ErrLog -Tail 10
        }
        exit 1
    }
    try {
        $status = Invoke-RestMethod -Uri "http://127.0.0.1:$Port/api/auth/status" -TimeoutSec 2
        if ($status -and ($status.authRequired -eq $true -or $null -ne $status.authenticated)) {
            $ready = $true
            break
        }
    } catch {
        Start-Sleep -Milliseconds 500
    }
}

if (-not $ready) {
    Write-Error "Server started (PID $($proc.Id)) but /api/auth/status did not respond in time. Check $OutLog / $ErrLog"
    exit 1
}

Write-Host "[J2ME Cloud Runner] Running in background (PID: $($proc.Id))" -ForegroundColor Green
Write-Host "[J2ME Cloud Runner] Local URL: http://localhost:$Port"
foreach ($u in (Get-LocalLanUrls $Port)) {
    Write-Host "[J2ME Cloud Runner] LAN URL:   $u"
}
if (-not (Test-Path (Join-Path $DataDir "users.json"))) {
    Write-Host "[J2ME Cloud Runner] Default login (first run): admin / admin123" -ForegroundColor Yellow
}
Write-Host "[J2ME Cloud Runner] Logs:      $OutLog"
