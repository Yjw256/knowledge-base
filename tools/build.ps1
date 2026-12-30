#requires -Version 7.0
<#
  tools/build.ps1
  作用：
    1) 扫描 content/**/*.md（Markdown + frontmatter）→ 生成 docs/data/entries.js
    2) 扫描 docs/files/ 下的 Word 讲义 → 生成 docs/data/files.js（复习讲义目录）
    3) 扫描本机全部 PDF（不进 Git）→ 生成 docs/data/books.js（电子书库目录）
    4) 复制 AI_PROTOCOL.md 到 docs/，并生成 docs/data/ai.js（版本号 + 全文）
  用法：pwsh -NoProfile -File tools/build.ps1
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'

$Root       = Split-Path -Parent $PSScriptRoot
$SiteDir    = Join-Path $Root 'docs'
$ContentDir = Join-Path $Root 'content'
$DataDir    = Join-Path $SiteDir 'data'
$Utf8NoBom  = [System.Text.UTF8Encoding]::new($false)
$Warnings   = [System.Collections.Generic.List[string]]::new()

if (-not (Test-Path -LiteralPath $DataDir)) { New-Item -ItemType Directory -Force -Path $DataDir | Out-Null }

function Read-Utf8([string]$Path) {
    $text = [System.IO.File]::ReadAllText($Path, [System.Text.Encoding]::UTF8)
    if ($text.Length -gt 0 -and $text[0] -eq [char]0xFEFF) { $text = $text.Substring(1) }
    return $text
}
function Write-Utf8([string]$Path, [string]$Text) {
    [System.IO.File]::WriteAllText($Path, $Text, $Utf8NoBom)
}

# ---------------------------------------------------------------- 解析条目
function ConvertTo-Entry {
    param([System.IO.FileInfo]$File)

    $raw = (Read-Utf8 $File.FullName) -replace "`r`n", "`n" -replace "`r", "`n"
    $m = [regex]::Match($raw, '(?s)^---\n(.*?)\n---\n?(.*)$')
    if (-not $m.Success) { $Warnings.Add("缺少 frontmatter，已跳过：$($File.FullName)"); return $null }

    $fmText = $m.Groups[1].Value
    $body   = $m.Groups[2].Value.Trim()
    $meta   = @{}
    foreach ($line in ($fmText -split "`n")) {
        $t = $line.Trim()
        if ($t -eq '' -or $t.StartsWith('#')) { continue }
        $mm = [regex]::Match($t, '^([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(.*)$')
        if (-not $mm.Success) { continue }
        $key = $mm.Groups[1].Value
        $val = $mm.Groups[2].Value.Trim()
        if ($val -match '^\[(.*)\]$') {
            $inner = $Matches[1].Trim()
            $items = @()
            if ($inner -ne '') {
                foreach ($it in ($inner -split ',')) {
                    $s = $it.Trim().Trim('"').Trim("'")
                    if ($s -ne '') { $items += $s }
                }
            }
            $meta[$key] = $items
        }
        else {
            $meta[$key] = $val.Trim('"').Trim("'")
        }
    }

    foreach ($req in 'id', 'title', 'type', 'domain', 'subject', 'date') {
        if (-not $meta.ContainsKey($req) -or [string]::IsNullOrWhiteSpace([string]$meta[$req])) {
            $Warnings.Add("缺少必填字段 $req：$($File.Name)")
        }
    }

    # 薄弱点：提取「## 薄弱点」小节里的列表项
    $weaknesses = @()
    $wm = [regex]::Match($body, '(?ms)^##\s*薄弱点\s*\n(.*?)(?=^##\s|\z)')
    if ($wm.Success) {
        foreach ($ln in ($wm.Groups[1].Value -split "`n")) {
            if ($ln -match '^\s*[-*]\s+(.+)$') {
                $w = $Matches[1].Trim()
                $w = [regex]::Replace($w, '\*\*|`', '')
                $w = ($w -replace '\s+', ' ').Trim()
                if ($w -ne '') { $weaknesses += $w }
            }
        }
    }

    # 摘要：优先取「## 题干」首段，去掉 Markdown / 公式 / HTML 标签
    $sm = [regex]::Match($body, '(?ms)^##\s*题干\s*\n(.*?)(?=^##\s|\z)')
    $src = if ($sm.Success) { $sm.Groups[1].Value } else { $body }
    $plain = [regex]::Replace($src, '(?s)<details>.*?</details>', ' ')
    $plain = [regex]::Replace($plain, '(?s)\$\$.*?\$\$', ' ')
    $plain = [regex]::Replace($plain, '\$[^$\n]*\$', ' ')
    $plain = [regex]::Replace($plain, '(?s)<[^>]+>', ' ')
    $plain = $plain -replace '[#>*`_~\[\]\(\)!]', ' '
    $plain = ($plain -replace '\s+', ' ').Trim()
    if ($plain.Length -gt 96) { $plain = $plain.Substring(0, 96) + '…' }

    # 图片存在性检查
    $images = @()
    if ($meta.ContainsKey('images')) { $images = @($meta['images']) }
    foreach ($img in $images) {
        $imgPath = Join-Path $SiteDir ($img -replace '/', '\')
        if (-not (Test-Path -LiteralPath $imgPath)) { $Warnings.Add("图片不存在：$img（来自 $($File.Name)）") }
    }

    $rel = [IO.Path]::GetRelativePath($Root, $File.FullName) -replace '\\', '/'
    return [ordered]@{
        id         = [string]$meta['id']
        title      = [string]$meta['title']
        type       = [string]$meta['type']
        domain     = [string]$meta['domain']
        subject    = [string]$meta['subject']
        chapter    = [string]$meta['chapter']
        tags       = @($meta['tags'])
        source     = [string]$meta['source']
        date       = [string]$meta['date']
        images     = @($images)
        status     = if ($meta['status']) { [string]$meta['status'] } else { '未掌握' }
        weaknesses = @($weaknesses)
        summary    = $plain
        body       = $body
        raw        = $raw
        file       = $rel
    }
}

Write-Host '[1/4] 解析 content/*.md ...'
$entries = @()
if (Test-Path -LiteralPath $ContentDir) {
    $seenIds = @{}
    foreach ($f in (Get-ChildItem -LiteralPath $ContentDir -Recurse -Filter *.md -File | Sort-Object FullName)) {
        $e = ConvertTo-Entry -File $f
        if ($null -eq $e) { continue }
        if ($seenIds.ContainsKey($e.id)) { $Warnings.Add("id 重复：$($e.id)（$($f.Name)）") }
        else { $seenIds[$e.id] = $true }
        $entries += $e
    }
}
$entries = @($entries | Sort-Object @{ Expression = { $_.date }; Descending = $true }, @{ Expression = { $_.id }; Descending = $false })
$entriesJson = ConvertTo-Json -InputObject @($entries) -Depth 8 -Compress
$stamp = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
Write-Utf8 (Join-Path $DataDir 'entries.js') ("// 自动生成于 $stamp，请勿手改。改 content/ 后运行 tools/build.ps1`nwindow.DB_ENTRIES = $entriesJson;`n")
Write-Host "      条目 $($entries.Count) 条 → docs/data/entries.js"

# ---------------------------------------------------------------- 复习讲义（Word 等文档）
Write-Host '[2/4] 扫描 docs/files 下的复习讲义 ...'
$prevScript = Join-Path $PSScriptRoot 'build-previews.ps1'
if (Test-Path -LiteralPath $prevScript) {
    Write-Host '      生成 Word 网页预览 ...'
    & $prevScript
    if ($LASTEXITCODE -ne 0) { $Warnings.Add('Word 网页预览生成脚本返回非零退出码，已继续构建') }
}
$FilesDir = Join-Path $SiteDir 'files'
$FileGroupOrder = @('高频电子线路', '自动控制原理', '模拟电子技术', '数字电子技术', '微机原理与接口技术', '信号与系统', '考研英语', '考研数学', '考研政治')

function Get-FileGroup([string]$relToFiles) {
    $parts = $relToFiles -split '/'
    # docs/files/大学课程/<课程名>/xxx.docx → 按课程分组
    if ($parts.Count -ge 3 -and $parts[0] -eq '大学课程') { return $parts[1] }
    # docs/files/考研英语/xxx.docx → 按学科分组
    if ($parts.Count -ge 2) { return $parts[0] }
    return '其他'
}

$handouts = @()
if (Test-Path -LiteralPath $FilesDir) {
    foreach ($f in (Get-ChildItem -LiteralPath $FilesDir -Recurse -File | Where-Object { $_.Extension -match '^\.(docx|doc|pptx|xlsx)$' })) {
        $relToFiles = ([IO.Path]::GetRelativePath($FilesDir, $f.FullName)) -replace '\\', '/'
        $relNoExt = $relToFiles -replace '\.[^./]+$', ''
        $previewRel = 'preview/' + $relNoExt + '/index.html'
        $previewPath = Join-Path $SiteDir ($previewRel -replace '/', '\')
        $handouts += [ordered]@{
            title   = $f.BaseName
            file    = 'files/' + $relToFiles
            preview = if ($f.Extension -eq '.docx' -and (Test-Path -LiteralPath $previewPath)) { $previewRel } else { '' }
            group   = (Get-FileGroup $relToFiles)
            domain  = ($relToFiles -split '/')[0]
            ext     = $f.Extension.TrimStart('.').ToLower()
            sizeKB  = [math]::Round($f.Length / 1KB)
            updated = $f.LastWriteTime.ToString('yyyy-MM-dd')
        }
    }
}
$handouts = @($handouts | Sort-Object @{ Expression = { $i = [array]::IndexOf($FileGroupOrder, $_.group); if ($i -lt 0) { 999 } else { $i } } }, @{ Expression = { $_.title }; Descending = $false })
$filesJson = ConvertTo-Json -InputObject @($handouts) -Depth 6 -Compress
Write-Utf8 (Join-Path $DataDir 'files.js') ("// 自动生成于 $stamp，请勿手改。新增 Word 讲义到 docs/files/ 后运行 tools/build.ps1`nwindow.DB_FILES = $filesJson;`n")
Write-Host "      复习讲义 $($handouts.Count) 份 → docs/data/files.js"

# ---------------------------------------------------------------- 电子书库
Write-Host '[3/4] 扫描本机 PDF ...'
$GroupOrder = @('教材讲义', '习题册', '公式手册', '课件·笔记小结', '课件·讲义', '课件·基础习题册详解', '课件·课后作业', '课件·周测与答案', '课件·测试卷', '课件·其他')

function Get-BookGroup([string]$rel) {
    if ($rel -like '../课件/*') {
        $name = [IO.Path]::GetFileNameWithoutExtension($rel)
        if ($name -match '基础习题册') { return '课件·基础习题册详解' }
        if ($name -match '课后作业') { return '课件·课后作业' }
        if ($name -match '笔记') { return '课件·笔记小结' }
        if ($name -match '讲义') { return '课件·讲义' }
        if ($name -match '周') { return '课件·周测与答案' }
        if ($name -match '测|摸底|入营|结营') { return '课件·测试卷' }
        return '课件·其他'
    }
    $n = [IO.Path]::GetFileNameWithoutExtension($rel)
    if ($n -match '公式') { return '公式手册' }
    if ($n -match '660|严选|练习册|习题') { return '习题册' }
    return '教材讲义'
}

$books = @()
$pdfs = Get-ChildItem -LiteralPath $Root -Recurse -Filter *.pdf -File
foreach ($pdf in $pdfs) {
    $rel = ([IO.Path]::GetRelativePath($SiteDir, $pdf.FullName)) -replace '\\', '/'
    $title = $pdf.BaseName -replace '^\(\d+(?:-\d+)?\)--\s*', ''
    $title = $title -replace '_已解密$', ''
    $books += [ordered]@{
        title  = $title
        file   = $rel
        group  = (Get-BookGroup $rel)
        sizeKB = [math]::Round($pdf.Length / 1KB)
    }
}
$books = @($books | Sort-Object @{ Expression = { [array]::IndexOf($GroupOrder, $_.group) } }, @{ Expression = { $_.title }; Descending = $false })
$booksJson = ConvertTo-Json -InputObject @($books) -Depth 6 -Compress
Write-Utf8 (Join-Path $DataDir 'books.js') ("// 自动生成于 $stamp，请勿手改。新增 PDF 后运行 tools/build.ps1`nwindow.DB_BOOKS = $booksJson;`n")
Write-Host "      电子书 $($books.Count) 本 → docs/data/books.js"

# ---------------------------------------------------------------- AI 协议
Write-Host '[4/4] 同步 AI_PROTOCOL.md ...'
$protoPath = Join-Path $Root 'AI_PROTOCOL.md'
$protoRaw = Read-Utf8 $protoPath
$pv = [regex]::Match($protoRaw, '(?m)^protocol_version:\s*(\d+)').Groups[1].Value
$pu = [regex]::Match($protoRaw, '(?m)^protocol_updated:\s*(\S+)').Groups[1].Value
if ($pv -eq '') { $pv = '1'; $Warnings.Add('AI_PROTOCOL.md 缺少 protocol_version，按 1 处理') }
Copy-Item -LiteralPath $protoPath -Destination (Join-Path $SiteDir 'AI_PROTOCOL.md') -Force
$aiObj = [ordered]@{ version = [int]$pv; updated = $pu; text = $protoRaw }
$aiJson = ConvertTo-Json -InputObject $aiObj -Depth 5 -Compress
Write-Utf8 (Join-Path $DataDir 'ai.js') ("// 自动生成于 $stamp，请勿手改。来自仓库根 AI_PROTOCOL.md`nwindow.DB_AI = $aiJson;`n")
Write-Host "      协议版本 v$pv（$pu）→ docs/AI_PROTOCOL.md + docs/data/ai.js"

# ---------------------------------------------------------------- 结果
Write-Host ''
if ($Warnings.Count -gt 0) {
    Write-Host "发现 $($Warnings.Count) 条警告：" -ForegroundColor Yellow
    foreach ($w in $Warnings) { Write-Host "  ! $w" -ForegroundColor Yellow }
}
else {
    Write-Host '构建完成，无警告。' -ForegroundColor Green
}