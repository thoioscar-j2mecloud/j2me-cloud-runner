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

function Extract-CloudflareToken([string]$Raw) {
    if ([string]::IsNullOrWhiteSpace($Raw)) { return "" }
    $trimmed = $Raw.Trim()
    if ($trimmed -match '(eyJ[A-Za-z0-9_\-+=.]{20,})') {
        return $Matches[1]
    }
    return $trimmed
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
        Write-Host "[LOI] Khong tim thay Java (JDK 11/17/21). Hay cai tu: https://adoptium.net/" -ForegroundColor Red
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

# 3. Inspect machine RAM and protect Windows 365 from OOM
try {
    $cs = Get-CimInstance Win32_ComputerSystem
    $totalRamGb = [math]::Round(($cs.TotalPhysicalMemory / 1GB), 1)
    $suggestedMb = if ($totalRamGb -le 5) { 2500 } elseif ($totalRamGb -le 9) { 5500 } else { 12000 }
    Write-Host ""
    Write-Host "[May Win365] Tong RAM may chu: $totalRamGb GB -> Goi y dat 'Gioi han tong RAM treo (MB)' trong Admin: $suggestedMb MB" -ForegroundColor Cyan

    $settingsFile = Join-Path $RootDir "data\settings.json"
    if (Test-Path $settingsFile) {
        $cfg = Get-Content $settingsFile -Raw -Encoding UTF8 | ConvertFrom-Json
        $curLimit = [int]($cfg.maxTotalSessionRamMb)
        if ($curLimit -eq 0 -or $curLimit -gt $suggestedMb) {
            Write-Host "[CANH BAO RAM] Gioi han trong data/settings.json dang la $curLimit MB (cao hon muc an toan $suggestedMb MB cua may $totalRamGb GB)." -ForegroundColor Yellow
            $ans = Read-Host "Tu dong dieu chinh ve $suggestedMb MB de chong tran RAM Win365? (Y/n, mac dinh Y)"
            if ([string]::IsNullOrWhiteSpace($ans) -or $ans -match '^(y|yes)$') {
                $cfg.maxTotalSessionRamMb = $suggestedMb
                $cfg | ConvertTo-Json -Depth 5 | Set-Content -Path $settingsFile -Encoding UTF8
                Write-Host "[OK] Da cap nhat maxTotalSessionRamMb = $suggestedMb MB vao data/settings.json." -ForegroundColor Green
            }
        }
    }
} catch {}

# 4. Start Web server in background
Write-Host ""
Write-Host "[3/4] Dang khoi dong may chu Web chay ngam..." -ForegroundColor Yellow
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $RootDir "scripts\start-background.ps1") -Port $Port
if ($LASTEXITCODE -ne 0) { exit 1 }

# 5. Choose public exposure mode (Custom Domain first)
Write-Host ""
Write-Host "Chon che do mo Web ra Internet:" -ForegroundColor Cyan
Write-Host "  [1] Dung TEN MIEN RIENG qua Cloudflare Tunnel Token (khuyen dung - HTTPS tu dong, khong doi link khi reboot)"
Write-Host "  [2] Mo link mien phi tam thoi (https://xxx.trycloudflare.com - Cloudflare Quick Tunnel)"
Write-Host "  [3] Chi chay noi bo tren Win365 (http://localhost:$Port - hoac tu tro Reverse Proxy rieng)"
$choice = Read-Host "Nhap lua chon (1/2/3, mac dinh 1)"
if ([string]::IsNullOrWhiteSpace($choice)) { $choice = "1" }

$autostartArgs = @("-NoProfile", "-ExecutionPolicy", "Bypass", "-File", (Join-Path $RootDir "scripts\install-win365-autostart.ps1"), "-Port", "$Port")

if ($choice -eq "1") {
    $tokenFile = Join-Path $RootDir "data\tunnel-token.txt"
    $domainFile = Join-Path $RootDir "data\custom-domain.txt"
    $hasSaved = (Test-Path $tokenFile) -and (-not [string]::IsNullOrWhiteSpace((Get-Content $tokenFile -Raw -ErrorAction SilentlyContinue)))

    if ($hasSaved) {
        $rawToken = Read-Host "Dan Cloudflare Tunnel Token (nhan Enter de giu Token da luu)"
    } else {
        $rawToken = Read-Host "Dan Token hoac nguyen lenh 'cloudflared.exe service install eyJ...' (bo trong Enter de dung link Quick Tunnel mien phi)"
    }

    $cleanToken = Extract-CloudflareToken $rawToken
    if ([string]::IsNullOrEmpty($cleanToken) -and $hasSaved) {
        $cleanToken = Extract-CloudflareToken (Get-Content $tokenFile -Raw -ErrorAction SilentlyContinue)
    }

    if (-not [string]::IsNullOrEmpty($cleanToken)) {
        $domainInput = Read-Host "Nhap ten mien cua ban de ghi nho (vd: https://treo.tenmiencuaban.com - hoac bo trong)"
        $tunnelArgs = @("-NoProfile", "-ExecutionPolicy", "Bypass", "-File", (Join-Path $RootDir "scripts\start-tunnel.ps1"), "-Port", "$Port", "-TunnelToken", $cleanToken, "-SaveToken")
        if (-not [string]::IsNullOrWhiteSpace($domainInput)) {
            $tunnelArgs += @("-DomainUrl", $domainInput.Trim())
        } elseif (Test-Path $domainFile) {
            $oldDom = (Get-Content $domainFile -Raw -ErrorAction SilentlyContinue)
            if ($oldDom -and $oldDom.Trim()) {
                $tunnelArgs += @("-DomainUrl", $oldDom.Trim())
            }
        }
        & powershell @tunnelArgs
        $autostartArgs += @("-TunnelToken", $cleanToken)
    } else {
        Write-Host "[Chuyen che do] Chua co Token -> tu dong mo Cloudflare Quick Tunnel mien phi..." -ForegroundColor Yellow
        & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $RootDir "scripts\start-tunnel.ps1") -Port $Port -ForceQuick
        $autostartArgs += "-WithQuickTunnel"
    }
} elseif ($choice -eq "2") {
    & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $RootDir "scripts\start-tunnel.ps1") -Port $Port -ForceQuick
    $autostartArgs += "-WithQuickTunnel"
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
Write-Host "  2. Vao [Quan ly khach] -> kiem tra lai 'Gioi han tong RAM treo (MB)', link FB/Zalo & Max TK/1 IP."
Write-Host "=====================================================" -ForegroundColor Green
