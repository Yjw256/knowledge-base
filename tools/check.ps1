#requires -Version 7.0
<#
  tools/check.ps1
  作用：校验知识库数据完整性
    - 网站核心文件是否存在（index.html / css / js / vendor / data）
    - 每个 content/*.md：frontmatter 必填字段、id 唯一、type 合法、date 格式、images 文件存在
  用法：pwsh -NoProfile -File tools/check.ps1   （有错时退出码 1）
#>
[CmdletBinding()]
param()

$Root    = Split-Path -Parent $PSScriptRoot
$SiteDir = Join-Path $Root 'docs'
$Errors  = [System.Collections.Generic.List[string]]::new()
$checkCount = 0

function Add-Err([string]$msg) { $script:Errors.Add($msg) }

# 1) 核心文件
$core = @(
    'index.html', 'css\style.css', 'js\app.js',
    'data\entries.js', 'data\books.js', 'data\files.js', 'data\ai.js',
    'AI_PROTOCOL.md',
    'vendor\mathjax\tex-svg.js', 'vendor\marked\marked.min.js',
    'manifest.webmanifest', 'sw.js'
)
foreach ($rel in $core) {
    $p = Join-Path $SiteDir $rel
    $checkCount++
    if (-not (Test-Path -LiteralPath $p)) { Add-Err "缺少网站文件：docs\$rel" }
}
if (-not (Test-Path -LiteralPath (Join-Path $Root 'AI_PROTOCOL.md'))) { Add-Err '缺少仓库根 AI_PROTOCOL.md' }

# 2) 条目
$ValidTypes = @('题目', '知识卡', '笔记', '实验记录', '项目')
$ContentDir = Join-Path $Root 'content'
$ids = @{}
$n = 0
if (Test-Path -LiteralPath $ContentDir) {
    foreach ($f in (Get-ChildItem -LiteralPath $ContentDir -Recurse -Filter *.md -File)) {
        $n++
        $checkCount++
        $raw = [System.IO.File]::ReadAllText($f.FullName, [System.Text.Encoding]::UTF8)
        $raw = $raw -replace "`r`n", "`n"
        $m = [regex]::Match($raw, '(?s)^---\n(.*?)\n---\n')
        if (-not $m.Success) { Add-Err "缺少 frontmatter：$($f.FullName)"; continue }
        $fm = @{}
        foreach ($line in ($m.Groups[1].Value -split "`n")) {
            $mm = [regex]::Match($line.Trim(), '^([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(.*)$')
            if ($mm.Success) { $fm[$mm.Groups[1].Value] = $mm.Groups[2].Value.Trim() }
        }
        foreach ($req in 'id', 'title', 'type', 'domain', 'subject', 'date') {
            if (-not $fm.ContainsKey($req) -or $fm[$req] -eq '') { Add-Err "缺少 $req：$($f.Name)" }
        }
        if ($fm['id']) {
            if ($ids.ContainsKey($fm['id'])) { Add-Err "id 重复：$($fm['id'])（$($f.Name) 与 $($ids[$fm['id']])）" }
            else { $ids[$fm['id']] = $f.Name }
        }
        if ($fm['type'] -and ($ValidTypes -notcontains $fm['type'])) { Add-Err "type 非法（$($fm['type'])）：$($f.Name)" }
        if ($fm['date'] -and ($fm['date'] -notmatch '^\d{4}-\d{2}-\d{2}$')) { Add-Err "date 格式应为 YYYY-MM-DD：$($f.Name)" }
        if ($fm.ContainsKey('images') -and $fm['images'] -match '^\[(.*)\]$') {
            $inner = $Matches[1].Trim()
            if ($inner -ne '') {
                foreach ($img in ($inner -split ',')) {
                    $img = $img.Trim().Trim('"').Trim("'")
                    if ($img -eq '') { continue }
                    $p = Join-Path $SiteDir ($img -replace '/', '\')
                    $checkCount++
                    if (-not (Test-Path -LiteralPath $p)) { Add-Err "图片不存在：$img（$($f.Name)）" }
                }
            }
        }
        if ($fm['type'] -eq '题目') {
            foreach ($sec in '题干', '解析', '薄弱点', '举一反三') {
                if ($raw -notmatch "(?m)^##\s*$sec\s*$") { Add-Err "题目缺少「## $sec」小节：$($f.Name)" }
            }
        }
    }
}

Write-Host "检查项：$checkCount 项；内容条目：$n 条；唯一 ID：$($ids.Count) 个"
if ($Errors.Count -gt 0) {
    Write-Host "发现 $($Errors.Count) 个错误：" -ForegroundColor Red
    foreach ($e in $Errors) { Write-Host "  x $e" -ForegroundColor Red }
    exit 1
}
Write-Host '校验通过，全部正常。' -ForegroundColor Green