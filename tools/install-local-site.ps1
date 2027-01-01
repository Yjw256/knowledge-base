param(
    [switch]$RemoveAutoStart
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$StartScript = Join-Path $PSScriptRoot 'start-local-site.ps1'
$PsExe = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
if (-not (Test-Path -LiteralPath $PsExe)) { $PsExe = 'powershell.exe' }
$RunKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$RunName = 'KnowledgeBaseLocal'
$Desktop = [Environment]::GetFolderPath('Desktop')
$ShortcutPath = Join-Path $Desktop '知识库网站（本地）.lnk'

if ($RemoveAutoStart) {
    try {
        Remove-ItemProperty -Path $RunKey -Name $RunName -ErrorAction SilentlyContinue
        Write-Output '已移除开机自启项。'
    } catch {
        Write-Output ('移除开机自启失败：' + $_.Exception.Message)
        exit 1
    }
    exit 0
}

if (-not (Test-Path -LiteralPath $StartScript)) {
    Write-Output ('找不到启动脚本：' + $StartScript)
    exit 1
}
if (-not (Test-Path -LiteralPath $Desktop)) {
    Write-Output ('找不到桌面目录：' + $Desktop)
    exit 1
}

$ws = New-Object -ComObject WScript.Shell
$sc = $ws.CreateShortcut($ShortcutPath)
$sc.TargetPath = $PsExe
$sc.Arguments = '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "' + $StartScript + '"'
$sc.WorkingDirectory = $Root
$sc.WindowStyle = 7
$sc.Description = '启动本地知识库网站（http://127.0.0.1:8080/）'
$icon = Join-Path $Root 'docs\icons\icon.ico'
if (Test-Path -LiteralPath $icon) { $sc.IconLocation = $icon + ',0' }
$sc.Save()

if (-not (Test-Path -LiteralPath $RunKey)) {
    New-Item -Path $RunKey -Force | Out-Null
}
$autoStartCommand = '"' + $PsExe + '" -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "' + $StartScript + '" -NoBrowser'
Set-ItemProperty -LiteralPath $RunKey -Name $RunName -Value $autoStartCommand

Write-Output ('桌面快捷方式：' + $ShortcutPath)
Write-Output ('开机自启项：' + $RunKey + ' \ ' + $RunName)
