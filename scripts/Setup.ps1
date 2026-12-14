[CmdletBinding()]
param([switch]$Online, [switch]$InstallJsonlite)
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root
function Check-Result {
    if ($LASTEXITCODE -ne 0) { throw "Command failed with exit code $LASTEXITCODE" }
}
if (!(Test-Path ".venv\Scripts\python.exe")) {
    if (Get-Command py.exe -ErrorAction SilentlyContinue) { & py.exe -3.12 -m venv .venv }
    else { & python.exe -m venv .venv }
    Check-Result
}
$Python = Join-Path $Root '.venv\Scripts\python.exe'
& $Python -c "import sys,struct; assert sys.version_info[:2]==(3,12) and struct.calcsize('P')==8, 'Use Python 3.12 x64'"
Check-Result
$Flags = @('--only-binary=:all:', '--disable-pip-version-check', '--require-hashes')
if (!$Online) { $Flags += @('--no-index','--find-links', (Join-Path $Root 'wheelhouse')) }
& $Python -m pip install @Flags -r requirements-win.lock
Check-Result
& $Python -m pip check
Check-Result
if (!(Test-Path 'apps\frontend\dist\index.html')) {
    if (!$Online) { throw "Use the release zip with a built UI or build from source with -Online." }
    Push-Location apps\frontend
    try {
        & npm.cmd ci --ignore-scripts --no-audit --no-fund
        Check-Result
        & npm.cmd run build
        Check-Result
    } finally { Pop-Location }
}
. "$PSScriptRoot\Runtime.ps1"
if ($InstallJsonlite) {
    if (!$Online) { throw "Installing jsonlite requires explicit -Online." }
    & Rscript.exe --vanilla -e "p<-path.expand(Sys.getenv('R_LIBS_USER'));dir.create(p,recursive=TRUE,showWarnings=FALSE);install.packages('jsonlite',lib=p,repos='https://cloud.r-project.org',type='binary')"
    Check-Result
}
& Rscript.exe --vanilla -e "library(jsonlite);print(R.version.string);stopifnot(mean(c(1,2,3))==2)"
Check-Result
Write-Host 'Ready. Run .\scripts\Start.ps1'
