#requires -Version 7.0
<#
  tools/build-previews.ps1
  作用：把 docs/files/ 下的 Word（.docx）讲义用 Pandoc 转成可直接在网页里打开的 HTML 预览，
        解决浏览器点 .docx 只能下载、不能直接看的问题。
  产物：docs/preview/<相对路径去掉后缀>/index.html + media/图片
        共用样式 docs/preview/preview.css
  用法：pwsh -NoProfile -File tools/build-previews.ps1
        未安装 Pandoc 时自动跳过（不影响原 Word 下载链接）。
#>
[CmdletBinding()]
param(
    [switch]$Force
)

$ErrorActionPreference = 'Stop'
$Root     = Split-Path -Parent $PSScriptRoot
$FilesDir = Join-Path $Root 'docs\files'
$PrevRoot = Join-Path $Root 'docs\preview'
$Utf8NoBom = [System.Text.UTF8Encoding]::new($false)

# 找 Pandoc
$pandoc = $null
$cmd = Get-Command pandoc -ErrorAction SilentlyContinue
if ($cmd) { $pandoc = $cmd.Source }
if (-not $pandoc) {
    foreach ($p in @(
        (Join-Path $env:LOCALAPPDATA 'Pandoc\pandoc.exe'),
        'C:\Program Files\Pandoc\pandoc.exe'
    )) {
        if ($p -and (Test-Path -LiteralPath $p)) { $pandoc = $p; break }
    }
}
if (-not $pandoc) {
    Write-Host '  ! 未找到 Pandoc，跳过 Word 网页预览生成（原 .docx 链接仍可用）。' -ForegroundColor Yellow
    exit 0
}

New-Item -ItemType Directory -Force -Path $PrevRoot | Out-Null
$count = 0
$skipped = 0
$failed = 0

$docxFiles = @()
if (Test-Path -LiteralPath $FilesDir) {
    $docxFiles = @(Get-ChildItem -LiteralPath $FilesDir -Recurse -File -Filter *.docx | Sort-Object FullName)
}

foreach ($docx in $docxFiles) {
    $rel = ([IO.Path]::GetRelativePath($FilesDir, $docx.FullName)) -replace '\\', '/'
    $relNoExt = $rel -replace '\.[^./]+$', ''
    $outDir = Join-Path (Join-Path $PrevRoot ($relNoExt -replace '/', '\')) ''
    $outFile = Join-Path $outDir 'index.html'

    if (-not $Force -and (Test-Path -LiteralPath $outFile)) {
        $fi = Get-Item -LiteralPath $outFile
        if ($fi.LastWriteTimeUtc -ge $docx.LastWriteTimeUtc) { $skipped++; continue }
    }

    try {
        # 重建该讲义的预览目录（只清理生成物）
        $safePrev = (Resolve-Path -LiteralPath $PrevRoot).Path.TrimEnd('\') + '\'
        if (Test-Path -LiteralPath $outDir) {
            $fullOut = (Resolve-Path -LiteralPath $outDir).Path
            if ($fullOut.StartsWith($safePrev, [StringComparison]::OrdinalIgnoreCase)) {
                Remove-Item -LiteralPath $fullOut -Recurse -Force
            }
        }
        New-Item -ItemType Directory -Force -Path $outDir | Out-Null

        $bodyFile = Join-Path $outDir 'body.tmp.html'
        Push-Location $outDir
        try {
            & $pandoc $docx.FullName -f docx -t html5 --mathml --extract-media=. -o $bodyFile 2>$null
            if ($LASTEXITCODE -ne 0) { throw "pandoc 转换失败（退出码 $LASTEXITCODE）" }
        }
        finally { Pop-Location }

        $body = [IO.File]::ReadAllText($bodyFile, [System.Text.Encoding]::UTF8) -replace "`r`n", "`n"
        Remove-Item -LiteralPath $bodyFile -Force -ErrorAction SilentlyContinue

        # 相对路径：当前在 docs/preview/<slug>/index.html
        $segCount = ($relNoExt -split '/').Count
        $prefix = ('../' * ($segCount + 1))          # 回到 docs/
        $cssHref = ('../' * $segCount) + 'preview.css'  # 回到 docs/preview/
        $backHref = $prefix + 'index.html#/files'
        $dlHref = $prefix + 'files/' + ([Uri]::EscapeUriString($rel))
        $titleHtml = [System.Net.WebUtility]::HtmlEncode($docx.BaseName)

        $html = @"
<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<title>$titleHtml · 我的知识库</title>
<link rel="stylesheet" href="$cssHref" />
</head>
<body>
<div class="preview-bar">
<a class="back" href="$backHref">← 返回复习讲义</a>
<span class="ptitle">$titleHtml</span>
<a class="dl" href="$dlHref">下载 Word 原件</a>
</div>
<article class="preview-wrap">
$body
</article>
</body>
</html>
"@
        [IO.File]::WriteAllText($outFile, $html, $Utf8NoBom)
        $count++
        Write-Host ("      已生成预览：$relNoExt")
    }
    catch {
        $failed++
        Write-Host "      ! 生成失败：$rel（$($_.Exception.Message)）" -ForegroundColor Yellow
    }
}

Write-Host "      Word 网页预览：新生成 $count 份，跳过未变化 $skipped 份，失败 $failed 份 → docs/preview/"
exit 0