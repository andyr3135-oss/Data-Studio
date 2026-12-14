$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root
. "$PSScriptRoot\Runtime.ps1"
$Python = Join-Path $Root '.venv\Scripts\python.exe'
if (!(Test-Path $Python)) { throw 'Run scripts\Setup.ps1 first.' }
if (Test-Path '.runtime\server.pid') {
    $ServerId = [int](Get-Content -Raw '.runtime\server.pid')
    if (Get-Process -Id $ServerId -ErrorAction SilentlyContinue) {
        New-Item -ItemType File -Path ".runtime\open-$ServerId" -Force | Out-Null
        Write-Host 'Requested browser window.'
        return
    }
    Remove-Item -LiteralPath '.runtime\server.pid'
}
$Process = Start-Process -FilePath $Python -ArgumentList 'run.py' -WorkingDirectory $Root -WindowStyle Hidden -PassThru
for ($i=0; $i -lt 100; $i++) {
    if ($Process.HasExited) { throw 'Cannot start Data Studio. Check the port and run .venv\Scripts\python.exe run.py to diagnose.' }
    if (Test-Path '.runtime\server.pid') { Write-Host 'Data Studio is running on loopback.'; return }
    Start-Sleep -Milliseconds 200
}
throw 'Startup timed out.'
