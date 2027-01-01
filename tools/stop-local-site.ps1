$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$RuntimeDir = Join-Path $Root '.local-site'
$PidFile = Join-Path $RuntimeDir 'server.pid'
$HealthUrl = 'http://127.0.0.1:8080/__kb_local/health'

function Test-LocalHealth {
    try {
        $r = Invoke-RestMethod -Uri $HealthUrl -TimeoutSec 2 -ErrorAction Stop
        return ($r -and $r.ok -eq $true -and $r.app -eq 'knowledge-base-local')
    } catch {
        return $false
    }
}

function Stop-LocalServerProcess {
    param([int]$ServerPid)
    if ($ServerPid -le 0) { return $false }
    $proc = Get-CimInstance Win32_Process -Filter ('ProcessId = ' + $ServerPid) -ErrorAction SilentlyContinue
    if (-not $proc) { return $false }
    $cmd = [string]$proc.CommandLine
    if ($cmd -notmatch 'local_server\.py') { return $false }
    Stop-Process -Id $ServerPid -Force -ErrorAction Stop
    return $true
}

$stopped = $false

if (Test-Path -LiteralPath $PidFile) {
    try {
        $text = (Get-Content -LiteralPath $PidFile -Raw -Encoding ASCII).Trim()
        if ($text -match '^\d+$') {
            if (Stop-LocalServerProcess ([int]$text)) { $stopped = $true }
        }
    } catch { }
}

if (-not $stopped) {
    $listeners = Get-NetTCPConnection -LocalPort 8080 -State Listen -ErrorAction SilentlyContinue |
        Where-Object { $_.LocalAddress -in @('127.0.0.1', '0.0.0.0', '::1') }
    foreach ($l in @($listeners)) {
        if ($l -and (Stop-LocalServerProcess ([int]$l.OwningProcess))) { $stopped = $true }
    }
}

Start-Sleep -Milliseconds 350
if (Test-Path -LiteralPath $PidFile) {
    try { Remove-Item -LiteralPath $PidFile -Force } catch { }
}

if (Test-LocalHealth) {
    throw '停止失败：127.0.0.1:8080 仍在响应。'
}

if ($stopped) {
    Write-Host '本地知识库服务已停止。'
} else {
    Write-Host '本地知识库服务当前没有运行。'
}
