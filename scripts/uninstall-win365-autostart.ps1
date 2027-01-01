$ErrorActionPreference = "Stop"

foreach ($TaskName in @("J2MECloudRunner", "J2MECloudRunnerTunnel")) {
    $existing = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
    if ($existing) {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
        Write-Host "[J2ME Cloud Runner] Removed scheduled task '$TaskName'."
    } else {
        Write-Host "[J2ME Cloud Runner] Scheduled task '$TaskName' is not installed."
    }
}
