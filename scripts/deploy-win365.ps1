param(
    [int]$Port = 3080
)

$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Set-Location $RootDir

function Test-Cmd([string]$Name) {
    return [bool](Get-Command $Name -ErrorAction SilentlyContinue)
}

function Refresh-EnvPath {
    $machinePath = [Environment]::GetEnvironmentVariable("Path", "Machine")
    $userPath = [Environment]::GetEnvironmentVariable("Path", "User")
    $env:Path = "$machinePath;$userPath"
}

Write-Host "=====================================================" -ForegroundColor Cyan
Write-Host "   J2ME CLOUD RUNNER - TRIEN KHAI TREN WINDOWS 365   " -ForegroundColor Cyan
Write-Host "=====================================================" -ForegroundColor Cyan
Write-Host ""

# 1. Check Node.js and Java
if (-not (Test-Cmd "node")) {
    if (Test-Cmd "winget") {
        Write-Host "[1/4] Dang cai Node.js LTS qua winget..." -ForegroundColor Yellow
        & winget install --id OpenJS.NodeJS.LTS -e --accept-source-agreements --accept-package-agreements
        Refresh-EnvPath
    }
    if (-not (Test-Cmd "node")) {
        Write-Host "[LOI] Khong tim thay Node.js. Hay cai tu: https://nodejs.org/" -ForegroundColor Red
        exit 1
    }
}
Write-Host "[OK] Node.js: $(& node -v)" -ForegroundColor Green

if (-not (Test-Cmd "java")) {
    if (Test-Cmd "winget") {
        Write-Host "[1/4] Dang cai Java 21 (Temurin JDK) qua winget..." -ForegroundColor Yellow
        & winget install --id EclipseAdoptium.Temurin.21.JDK -e --accept-source-agreements --accept-package-agreements
        Refresh-EnvPath
    }
    if (-not (Test-Cmd "java")) {
        Write-Host "[LOI] Khong tim thay Java (JDK 17/21). Hay cai tu: https://adoptium.net/" -ForegroundColor Red
        exit 1
    }
}
Write-Host "[OK] Java da san sang." -ForegroundColor Green

# 2. Setup dependencies / build if missing
$NeedSetup = (-not (Test-Path (Join-Path $RootDir "java-bridge\lib\freej2me.jar"))) -or
             (-not (Test-Path (Join-Path $RootDir "java-bridge\build\webj2me\WebRunner.class"))) -or
             (-not (Test-Path (Join-Path $RootDir "node_modules")))
if ($NeedSetup) {
    Write-Host "[2/4] Dang cai thu vien & bien dich Java bridge (scripts/setup.ps1)..." -ForegroundColor Yellow
    & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $RootDir "scripts\setup.ps1")
    if ($LASTEXITCODE -ne 0) {
        Write-Host "[LOI] setup.ps1 that bai." -ForegroundColor Red
        exit 1
    }
} else {
    Write-Host "[2/4] Thu vien Node.js & Java bridge da san sang." -ForegroundColor Green
}

# 3. Inspect machine RAM and suggest maxTotalSessionRamMb
try {
    $cs = Get-CimInstance Win32_ComputerSystem
    $totalRamGb = [math]::Round(($cs.TotalPhysicalMemory / 1GB), 1)
    $suggestedMb = if ($totalRamGb -le 5) { 2500 } elseif ($totalRamGb -le 9) { 5500 } else { 12000 }
    Write-Host ""
    Write-Host "[May Win365] Tong RAM may chu: $totalRamGb GB -> Goi y dat 'Gioi han tong RAM treo (MB)' trong Admin: $suggestedMb MB" -ForegroundColor Cyan
} catch {}

# 4. Start Web server in background
Write-Host ""
Write-Host "[3/4] Dang khoi dong may chu Web chay ngam..." -ForegroundColor Yellow
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $RootDir "scripts\start-background.ps1") -Port $Port
if ($LASTEXITCODE -ne 0) { exit 1 }

# 5. Choose public exposure mode
Write-Host ""
Write-Host "Chon che do mo Web ra Internet:" -ForegroundColor Cyan
Write-Host "  [1] Mo link cong khai mien phi ngay (https://xxx.trycloudflare.com - khuyen dung de test ngay)"
Write-Host "  [2] Dung Cloudflare Tunnel Token co dinh (ten mien rieng, khong doi link khi khoi dong lai Win365)"
Write-Host "  [3] Chi chay noi bo tren Win365 (http://localhost:$Port)"
$choice = Read-Host "Nhap lua chon (1/2/3, mac dinh 1)"
if ([string]::IsNullOrWhiteSpace($choice)) { $choice = "1" }

$autostartArgs = @("-NoProfile", "-ExecutionPolicy", "Bypass", "-File", (Join-Path $RootDir "scripts\install-win365-autostart.ps1"), "-Port", "$Port")

if ($choice -eq "1") {
    & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $RootDir "scripts\start-tunnel.ps1") -Port $Port
    $autostartArgs += "-WithQuickTunnel"
} elseif ($choice -eq "2") {
    $token = Read-Host "Dan Cloudflare Tunnel Token cua ban"
    if ([string]::IsNullOrWhiteSpace($token)) {
        Write-Host "[Canh bao] Token rong -> chi chay noi bo." -ForegroundColor Yellow
    } else {
        & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $RootDir "scripts\start-tunnel.ps1") -Port $Port -TunnelToken $token -SaveToken
        $autostartArgs += @("-TunnelToken", $token)
    }
}

Write-Host ""
Write-Host "[4/4] Dang cai tu khoi dong cung Windows 365..." -ForegroundColor Yellow
& powershell @autostartArgs

Write-Host ""
Write-Host "================ HOAN TAT TRIEN KHAI ================" -ForegroundColor Green
$urlFile = Join-Path $RootDir "data\public-url.txt"
if (Test-Path $urlFile) {
    $pubUrl = (Get-Content $urlFile -Raw).Trim()
    if ($pubUrl) {
        Write-Host "Link Web cong khai: $pubUrl" -ForegroundColor Green
    }
}
Write-Host "Link noi bo Win365: http://localhost:$Port" -ForegroundColor Cyan
Write-Host "Viec can lam ngay sau khi vao Web:" -ForegroundColor Yellow
Write-Host "  1. Dang nhap Admin -> bam [Doi MK] de doi mat khau & doi username 'admin' cho bao mat."
Write-Host "  2. Vao [Quan ly khach] -> chinh 'Gioi han tong RAM treo (MB)' cho dung voi RAM may Win365."
Write-Host "  3. Vao [Quan ly khach] -> kiem tra link FB/Zalo lien he & gioi han Max TK/1 IP."
Write-Host "=====================================================" -ForegroundColor Green
