param(
    [int]$Port = 3080,
    [string]$Password = "",
    [switch]$WithQuickTunnel,
    [string]$TunnelToken = ""
)

$ErrorActionPreference = "Stop"

$TaskName = "J2MECloudRunner"
$TunnelTaskName = "J2MECloudRunnerTunnel"
$RootDir = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$DataDir = Join-Path $RootDir "data"
$StartScript = Join-Path $RootDir "scripts\start-background.ps1"
$TunnelScript = Join-Path $RootDir "scripts\start-tunnel.ps1"
$TokenFile = Join-Path $DataDir "tunnel-token.txt"

if (-not (Test-Path $StartScript)) {
    throw "Missing script: $StartScript"
}

$argLine = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$StartScript`" -Port $Port"
if (-not [string]::IsNullOrEmpty($Password)) {
    $escapedPass = $Password -replace '"', '\"'
    $argLine += " -Password `"$escapedPass`""
}

$action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument $argLine -WorkingDirectory $RootDir
$settings = New-ScheduledTaskSettingsSet `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -ExecutionTimeLimit ([TimeSpan]::Zero) `
    -RestartCount 3 `
    -RestartInterval (New-TimeSpan -Minutes 1)

$principalIdentity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principalObj = New-Object Security.Principal.WindowsPrincipal($principalIdentity)
$isAdmin = $principalObj.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)

$triggers = @()
if ($isAdmin) {
    $triggers += New-ScheduledTaskTrigger -AtStartup
}
$triggers += New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME

Register-ScheduledTask `
    -TaskName $TaskName `
    -Action $action `
    -Trigger $triggers `
    -Settings $settings `
    -Description "Auto-start J2ME Cloud Runner Web server and resume AFK sessions on Windows 365" `
    -Force | Out-Null

Write-Host "[J2ME Cloud Runner] Scheduled task '$TaskName' installed successfully."
if ($isAdmin) {
    Write-Host "[J2ME Cloud Runner] Mode: AtStartup + AtLogOn (runs automatically even before RDP login)."
} else {
    Write-Host "[J2ME Cloud Runner] Mode: AtLogOn for $env:USERNAME (run PowerShell as Administrator to also enable AtStartup before RDP login)."
}

$cleanToken = $TunnelToken.Trim()
if (-not [string]::IsNullOrEmpty($cleanToken)) {
    New-Item -ItemType Directory -Force -Path $DataDir | Out-Null
    Set-Content -Path $TokenFile -Value $cleanToken -Encoding ASCII
}

$hasSavedToken = (Test-Path $TokenFile) -and (-not [string]::IsNullOrWhiteSpace((Get-Content $TokenFile -Raw -ErrorAction SilentlyContinue)))
if ($WithQuickTunnel -or -not [string]::IsNullOrEmpty($cleanToken) -or $hasSavedToken) {
    $tArgLine = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$TunnelScript`" -Port $Port"
    $tAction = New-ScheduledTaskAction -Execute "powershell.exe" -Argument $tArgLine -WorkingDirectory $RootDir
    Register-ScheduledTask `
        -TaskName $TunnelTaskName `
        -Action $tAction `
        -Trigger $triggers `
        -Settings $settings `
        -Description "Auto-start Cloudflare Tunnel for J2ME Cloud Runner on Windows 365" `
        -Force | Out-Null
    Write-Host "[J2ME Cloud Runner] Scheduled task '$TunnelTaskName' installed successfully."
}
