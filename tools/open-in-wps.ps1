param(
    [Parameter(Position = 0)]
    [string]$Url,
    [switch]$ResolveOnly
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$Docs = Join-Path $Root 'docs'

function Show-Fail([string]$Message) {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        [System.Windows.Forms.MessageBox]::Show($Message, '知识库 · 打开 WPS', 'OK', 'Warning') | Out-Null
    } catch {
        Write-Host $Message
    }
}

try {
    if ([string]::IsNullOrWhiteSpace($Url)) { throw '没有收到要打开的文件地址。' }
    if ($Url -notmatch '^kbwps://open\?(?:.*&)?p=([^&]+)') { throw '链接格式不正确。' }
    $b64 = [Uri]::UnescapeDataString($Matches[1])
    $b64 = $b64.Replace('-', '+').Replace('_', '/')
    switch ($b64.Length % 4) {
        2 { $b64 += '==' }
        3 { $b64 += '=' }
    }
    $token = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($b64))

    $path = $null
    $isMapped = $false
    if ($token.StartsWith('ext:')) {
        $mapPath = Join-Path $PSScriptRoot 'local-files.json'
        if (-not (Test-Path -LiteralPath $mapPath)) { throw '找不到本机资料映射表，请先运行 tools\build.ps1。' }
        $map = Get-Content -LiteralPath $mapPath -Raw -Encoding UTF8 | ConvertFrom-Json
        $prop = $map.PSObject.Properties[$token]
        if ($null -ne $prop) {
            $path = [string]$prop.Value
            $isMapped = $true
        }
    } else {
        $path = Join-Path $Docs ($token -replace '/', '\')
    }
    if ([string]::IsNullOrWhiteSpace($path)) { throw '映射表里找不到这个文件。' }

    $full = [IO.Path]::GetFullPath($path)
    if (-not (Test-Path -LiteralPath $full -PathType Leaf)) { throw ('文件不存在：' + $full) }

    $allowed = @('.pdf', '.doc', '.docx', '.ppt', '.pptx', '.xls', '.xlsx')
    $ext = [IO.Path]::GetExtension($full).ToLowerInvariant()
    if ($allowed -notcontains $ext) { throw ('不支持用 WPS 打开这种文件：' + $ext) }

    if (-not $isMapped) {
        $rootFull = [IO.Path]::GetFullPath($Root).TrimEnd('\') + '\'
        if (-not $full.StartsWith($rootFull, [StringComparison]::OrdinalIgnoreCase)) {
            throw '不允许打开仓库目录以外的文件。'
        }
    }

    if ($ResolveOnly) {
        Write-Output $full
        exit 0
    }

    $wps = $null
    $regPaths = @(
        'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\wps.exe',
        'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\wps.exe',
        'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\App Paths\wps.exe'
    )
    foreach ($rp in $regPaths) {
        try {
            $item = Get-ItemProperty -LiteralPath $rp -ErrorAction Stop
            $cand = [string]$item.'(default)'
            if ($cand -and (Test-Path -LiteralPath $cand)) { $wps = $cand; break }
        } catch { }
    }
    if (-not $wps) {
        $cmd = Get-Command 'wps.exe' -ErrorAction SilentlyContinue
        if ($cmd) { $wps = $cmd.Source }
    }

    if ($wps -and (Test-Path -LiteralPath $wps)) {
        Start-Process -FilePath $wps -ArgumentList ('"' + $full + '"')
    } else {
        Start-Process -FilePath $full
    }
} catch {
    Show-Fail $_.Exception.Message
}