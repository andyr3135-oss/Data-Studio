if (!(Get-Command Rscript.exe -ErrorAction SilentlyContinue)) {
    $Roots = @("$env:ProgramFiles\R", "$env:LOCALAPPDATA\Programs\R")
    $R = Get-ChildItem -Path $Roots -Directory -Filter 'R-*' -ErrorAction SilentlyContinue |
        Sort-Object Name -Descending | ForEach-Object { Join-Path $_.FullName 'bin\Rscript.exe' } |
        Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
    if (!$R) { throw 'Install R for Windows (x64), or add its bin directory to PATH.' }
    $env:Path = "$(Split-Path -Parent $R);$env:Path"
}
