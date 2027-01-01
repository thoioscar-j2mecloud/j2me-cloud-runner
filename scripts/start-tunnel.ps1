param(
    [int]$Port = 3080,
    [string]$TunnelToken = "",
    [switch]$SaveToken
)

$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$DataDir = Join-Path $RootDir "data"
$ToolsDir = Join-Path $RootDir "tools"
$PidFile = Join-Path $DataDir "tunnel.pid"
$TokenFile = Join-Path $DataDir "tunnel-token.txt"
$UrlFile = Join-Path $DataDir "public-url.txt"
$OutLog = Join-Path $DataDir "tunnel.log"
$ErrLog = Join-Path $DataDir "tunnel.err.log"

New-Item -ItemType Directory -Force -Path $DataDir, $ToolsDir | Out-Null

$cleanToken = $TunnelToken.Trim()
if (-not [string]::IsNullOrEmpty($cleanToken) -and $SaveToken) {
    Set-Content -Path $TokenFile -Value $cleanToken -Encoding ASCII
} elseif ([string]::IsNullOrEmpty($cleanToken) -and (Test-Path $TokenFile)) {
    $cleanToken = (Get-Content $TokenFile -Raw -ErrorAction SilentlyContinue)
    if ($cleanToken) { $cleanToken = $cleanToken.Trim() }
}

$cloudflaredExe = $null
$cmd = Get-Command cloudflared -ErrorAction SilentlyContinue
if ($cmd) {
    $cloudflaredExe = $cmd.Source
} elseif (Test-Path (Join-Path $ToolsDir "cloudflared.exe")) {
    $cloudflaredExe = Join-Path $ToolsDir "cloudflared.exe"
} else {
    $cloudflaredExe = Join-Path $ToolsDir "cloudflared.exe"
    $dlUrl = "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe"
    Write-Host "[Tunnel] Downloading cloudflared-windows-amd64.exe..." -ForegroundColor Cyan
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    Invoke-WebRequest -Uri $dlUrl -OutFile $cloudflaredExe -UseBasicParsing
    Write-Host "[Tunnel] Downloaded to $cloudflaredExe" -ForegroundColor Green
}

if (Test-Path $PidFile) {
    $oldRaw = (Get-Content $PidFile -ErrorAction SilentlyContinue | Select-Object -First 1)
    if ($oldRaw -match '^\d+$') {
        $oldProc = Get-Process -Id ([int]$oldRaw) -ErrorAction SilentlyContinue
        if ($oldProc) {
            Stop-Process -Id $oldProc.Id -Force -ErrorAction SilentlyContinue
        }
    }
    Remove-Item -Force $PidFile -ErrorAction SilentlyContinue
}

Remove-Item -Force $OutLog, $ErrLog, $UrlFile -ErrorAction SilentlyContinue

if (-not [string]::IsNullOrEmpty($cleanToken)) {
    $args = @("tunnel", "--no-autoupdate", "run", "--token", $cleanToken)
    $proc = Start-Process -FilePath $cloudflaredExe `
        -ArgumentList $args `
        -WorkingDirectory $RootDir `
        -WindowStyle Hidden `
        -RedirectStandardOutput $OutLog `
        -RedirectStandardError $ErrLog `
        -PassThru
    Set-Content -Path $PidFile -Value $proc.Id -Encoding ASCII
    Start-Sleep -Seconds 2
    if ($proc.HasExited) {
        Write-Host "[Tunnel] Named Tunnel exited (code=$($proc.ExitCode)). Check your token in data/tunnel-token.txt." -ForegroundColor Red
        if (Test-Path $ErrLog) { Get-Content $ErrLog -Tail 10 }
        exit 1
    }
    Write-Host "[Tunnel] Cloudflare Named Tunnel running in background (PID: $($proc.Id))." -ForegroundColor Green
    Write-Host "[Tunnel] Access via the custom domain configured in Cloudflare Zero Trust."
    exit 0
}

$quickArgs = @("tunnel", "--no-autoupdate", "--url", "http://127.0.0.1:$Port")
$proc = Start-Process -FilePath $cloudflaredExe `
    -ArgumentList $quickArgs `
    -WorkingDirectory $RootDir `
    -WindowStyle Hidden `
    -RedirectStandardOutput $OutLog `
    -RedirectStandardError $ErrLog `
    -PassThru
Set-Content -Path $PidFile -Value $proc.Id -Encoding ASCII

Write-Host "[Tunnel] Starting Cloudflare Quick Tunnel (waiting up to 25s for public URL)..." -ForegroundColor Cyan
$foundUrl = $null
for ($i = 0; $i -lt 50; $i++) {
    if ($proc.HasExited) {
        Write-Host "[Tunnel] Quick Tunnel exited unexpectedly (code=$($proc.ExitCode))." -ForegroundColor Red
        if (Test-Path $ErrLog) { Get-Content $ErrLog -Tail 10 }
        exit 1
    }
    $combined = ""
    if (Test-Path $OutLog) { $combined += (Get-Content $OutLog -Raw -ErrorAction SilentlyContinue) + "`n" }
    if (Test-Path $ErrLog) { $combined += (Get-Content $ErrLog -Raw -ErrorAction SilentlyContinue) }
    if ($combined -match '(https://[a-zA-Z0-9-]+\.trycloudflare\.com)') {
        $foundUrl = $Matches[1]
        break
    }
    Start-Sleep -Milliseconds 500
}

if ($foundUrl) {
    Set-Content -Path $UrlFile -Value $foundUrl -Encoding ASCII
    Write-Host "[Tunnel] Public Web URL: $foundUrl" -ForegroundColor Green
    Write-Host "[Tunnel] Saved URL to $UrlFile"
} else {
    Write-Host "[Tunnel] Tunnel process started (PID: $($proc.Id)), URL not captured yet. Check $ErrLog." -ForegroundColor Yellow
}
