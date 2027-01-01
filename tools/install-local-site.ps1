param(
    [switch]$RemoveAutoStart
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$BatPath = Join-Path $Root '启动本地知识库.bat'
$RunKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$LegacyRunNames = @('KnowledgeBaseLocal', 'GaoShuLocalSite')
$Desktop = [Environment]::GetFolderPath('Desktop')
$ShortcutPath = Join-Path $Desktop '知识库网站（本地）.lnk'

function Remove-LegacyAutoStart {
    foreach ($name in $LegacyRunNames) {
        Remove-ItemProperty -Path $RunKey -Name $name -ErrorAction SilentlyContinue
    }
}

# 本工具不再注册开机自启；顺手清理历史版本可能留下的启动项。
try {
    Remove-LegacyAutoStart
} catch { }

if ($RemoveAutoStart) {
    Write-Output '已清理开机自启项。'
    exit 0
}

if (-not (Test-Path -LiteralPath $BatPath)) {
    Write-Output ('找不到启动脚本：' + $BatPath)
    exit 1
}
if (-not (Test-Path -LiteralPath $Desktop)) {
    Write-Output ('找不到桌面目录：' + $Desktop)
    exit 1
}

# 快捷方式直接指向 .bat，避免安全软件把“隐藏窗口的 PowerShell 快捷方式”当成异常启动项。
$ws = New-Object -ComObject WScript.Shell
$sc = $ws.CreateShortcut($ShortcutPath)
$sc.TargetPath = $BatPath
$sc.Arguments = ''
$sc.WorkingDirectory = $Root
$sc.WindowStyle = 7
$sc.Description = '启动本地知识库网站（http://127.0.0.1:8080/）'
$icon = Join-Path $Root 'docs\icons\icon.ico'
if (Test-Path -LiteralPath $icon) { $sc.IconLocation = $icon + ',0' }
$sc.Save()

Write-Output ('桌面快捷方式：' + $ShortcutPath)
Write-Output '开机自启：未设置（已清理旧的自动启动项）'
