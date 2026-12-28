$ErrorActionPreference = "Stop"
$TaskName = "J2MECloudRunner"

$existing = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
if ($existing) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
    Write-Host "[J2ME Cloud Runner] Removed scheduled task '$TaskName'."
} else {
    Write-Host "[J2ME Cloud Runner] Scheduled task '$TaskName' is not installed."
}
