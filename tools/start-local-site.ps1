param(
    [switch]$NoBrowser
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$ServerPy = Join-Path $PSScriptRoot 'local_server.py'
$RuntimeDir = Join-Path $Root '.local-site'
$LogFile = Join-Path $RuntimeDir 'server.log'
$HealthUrl = 'http://127.0.0.1:8080/__kb_local/health'
$SiteUrl = 'http://127.0.0.1:8080/'

function Show-KbError {
    param([string]$Message)
    try {
        Add-Type -AssemblyName System.Windows.Forms
        [System.Windows.Forms.MessageBox]::Show($Message, '知识库本地版', 'OK', 'Error') | Out-Null
    } catch {
        Write-Error $Message
    }
}

function Test-LocalHealth {
    try {
        $r = Invoke-RestMethod -Uri $HealthUrl -TimeoutSec 2 -ErrorAction Stop
        return ($r -and $r.ok -eq $true -and $r.app -eq 'knowledge-base-local')
    } catch {
        return $false
    }
}

function Find-StablePython {
    $candidates = New-Object System.Collections.Generic.List[string]

    $pyLauncher = Get-Command 'py.exe' -ErrorAction SilentlyContinue
    if ($pyLauncher) {
        try {
            $out = & $pyLauncher.Source -3 -c "import sys; print(sys.executable)" 2>$null
            if ($LASTEXITCODE -eq 0 -and $out) {
                $candidates.Add(([string]($out | Select-Object -First 1)).Trim())
            }
        } catch { }
    }

    $pyCmd = Get-Command 'python.exe' -ErrorAction SilentlyContinue
    if ($pyCmd) { $candidates.Add($pyCmd.Source) }

    $pyRoot = Join-Path $env:LOCALAPPDATA 'Programs\Python'
    if (Test-Path -LiteralPath $pyRoot) {
        Get-ChildItem -LiteralPath $pyRoot -Directory -Filter 'Python3*' -ErrorAction SilentlyContinue |
            Sort-Object Name -Descending |
            ForEach-Object { $candidates.Add((Join-Path $_.FullName 'python.exe')) }
    }

    foreach ($c in $candidates) {
        if ([string]::IsNullOrWhiteSpace($c)) { continue }
        if ($c -match 'sandbox_runtime|WindowsApps|\\Doubao\\') { continue }
        if (Test-Path -LiteralPath $c) { return $c }
    }
    return $null
}

try {
    if (-not (Test-Path -LiteralPath $ServerPy)) {
        throw ('找不到服务脚本：' + $ServerPy)
    }

    if (Test-LocalHealth) {
        if (-not $NoBrowser) { Start-Process -FilePath $SiteUrl }
        exit 0
    }

    $listeners = Get-NetTCPConnection -LocalPort 8080 -State Listen -ErrorAction SilentlyContinue
    if ($listeners) {
        $ownerPids = ($listeners | Select-Object -ExpandProperty OwningProcess -Unique) -join ', '
        throw ('端口 8080 已被其他程序占用（PID: ' + $ownerPids + '），请先关闭占用程序。')
    }

    $py = Find-StablePython
    if (-not $py) {
        throw '找不到可用的 Python 3，请确认已安装 Python 并加入 PATH。'
    }
    $pyw = Join-Path (Split-Path -Parent $py) 'pythonw.exe'
    if (-not (Test-Path -LiteralPath $pyw)) { $pyw = $py }

    $registerScript = Join-Path $PSScriptRoot 'register-wps-protocol.ps1'
    if (Test-Path -LiteralPath $registerScript) {
        try { & $registerScript } catch { }
    }

    if (-not (Test-Path -LiteralPath $RuntimeDir)) {
        New-Item -ItemType Directory -Path $RuntimeDir -Force | Out-Null
    }

    $proc = Start-Process -FilePath $pyw -ArgumentList ('"' + $ServerPy + '"') -WorkingDirectory $Root -WindowStyle Hidden -PassThru

    $ok = $false
    for ($i = 0; $i -lt 50; $i++) {
        Start-Sleep -Milliseconds 200
        if (Test-LocalHealth) { $ok = $true; break }
        if ($proc.HasExited) { break }
    }

    if (-not $ok) {
        $tail = ''
        if (Test-Path -LiteralPath $LogFile) {
            $tail = (Get-Content -LiteralPath $LogFile -Tail 8 -Encoding UTF8) -join "`n"
        }
        $msg = '本地服务启动失败。'
        if ($tail) { $msg += "`n`n最近日志：`n" + $tail }
        throw $msg
    }

    if (-not $NoBrowser) { Start-Process -FilePath $SiteUrl }
    exit 0
} catch {
    Show-KbError $_.Exception.Message
    exit 1
}
