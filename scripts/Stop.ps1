$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
if (!(Test-Path '.runtime\server.pid')) { Write-Host 'Already stopped.'; return }
$ServerId = [int](Get-Content -Raw '.runtime\server.pid')
New-Item -ItemType File -Path ".runtime\stop-$ServerId" -Force | Out-Null
for ($i=0; $i -lt 150; $i++) {
    if (!(Test-Path '.runtime\server.pid')) { Write-Host 'Data Studio stopped.'; return }
    Start-Sleep -Milliseconds 200
}
throw 'Stop not acknowledged. Check the original server process.'
