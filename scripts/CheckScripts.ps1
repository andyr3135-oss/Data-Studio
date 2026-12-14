$ErrorActionPreference = 'Stop'
Get-ChildItem $PSScriptRoot -Filter *.ps1 | ForEach-Object {
    $ParseErrors = $null
    [System.Management.Automation.Language.Parser]::ParseFile($_.FullName,[ref]$null,[ref]$ParseErrors) | Out-Null
    if ($ParseErrors.Count -gt 0) { throw $ParseErrors }
    Write-Host "$($_.Name) OK"
}
