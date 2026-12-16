param(
    [string]$InstallDir = ''
)

$ErrorActionPreference = 'Continue'
$serviceName = 'RdCenterTaskManagement'

try {
    $svc = Get-Service -Name $serviceName -ErrorAction SilentlyContinue
    if ($svc) {
        if ($svc.Status -ne 'Stopped') {
            Stop-Service -Name $serviceName -Force -ErrorAction SilentlyContinue
            for ($i = 0; $i -lt 20; $i++) {
                Start-Sleep -Milliseconds 500
                $svc = Get-Service -Name $serviceName -ErrorAction SilentlyContinue
                if (-not $svc -or $svc.Status -eq 'Stopped') { break }
            }
        }
        & sc.exe delete $serviceName | Out-Null
    }
  } catch { }

try {
    & netsh.exe advfirewall firewall delete rule name="RdCenter Task Management" | Out-Null
} catch { }

exit 0
