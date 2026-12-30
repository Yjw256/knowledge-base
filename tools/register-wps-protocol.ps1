$ErrorActionPreference = 'Stop'

$scriptPath = Join-Path $PSScriptRoot 'open-in-wps.ps1'
if (-not (Test-Path -LiteralPath $scriptPath)) {
    throw ('找不到打开脚本：' + $scriptPath)
}

$psExe = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
if (-not (Test-Path -LiteralPath $psExe)) { $psExe = 'powershell.exe' }

$key = 'HKCU:\Software\Classes\kbwps'
New-Item -Path $key -Force | Out-Null
Set-ItemProperty -Path $key -Name '(default)' -Value 'URL:Knowledge Base WPS Protocol'
Set-ItemProperty -Path $key -Name 'URL Protocol' -Value ''
New-Item -Path ($key + '\DefaultIcon') -Force | Out-Null
Set-ItemProperty -Path ($key + '\DefaultIcon') -Name '(default)' -Value ($psExe + ',0')
New-Item -Path ($key + '\shell\open\command') -Force | Out-Null
$cmd = '"' + $psExe + '" -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "' + $scriptPath + '" "%1"'
Set-ItemProperty -Path ($key + '\shell\open\command') -Name '(default)' -Value $cmd