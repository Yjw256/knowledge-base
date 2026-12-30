#requires -Version 7.0
<#
  tools/build.ps1
  作用：
    1) 扫描 content/**/*.md（Markdown + frontmatter）→ 生成 docs/data/entries.js
    2) 扫描 docs/files/ 下的 Word 讲义 → 生成 docs/data/files.js（复习讲义目录）
    3) 扫描本机全部 PDF（不进 Git）+ 各科外部电子书 → 生成 docs/data/books.js（电子书库目录）
    4) 扫描初三数学 / 高中物理必修三拓展资料 → 生成 docs/data/resources.js（含图片卷复制）
    5) 复制 AI_PROTOCOL.md 到 docs/，并生成 docs/data/ai.js（版本号 + 全文）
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
# 公开站点不泄露本机绝对路径：站内阅读的笔记/文本里，把 C:\...\xxx.pdf 缩成文件名
function Hide-LocalPaths([string]$Text) {
    if ([string]::IsNullOrEmpty($Text)) { return $Text }
    $Text = [regex]::Replace($Text, '`[A-Za-z]:\\[^`\r\n]+`', {
        param($m)
        $inner = $m.Value.Substring(1, $m.Value.Length - 2)
        '`' + (($inner -split '[\\/]')[-1]) + '`'
    })
    $Text = [regex]::Replace($Text, '[A-Za-z]:\\[^\s`"'',;，。；）)]+', {
        param($m) ($m.Value -split '[\\/]')[-1]
    })
    return $Text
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

Write-Host '[1/5] 解析 content/*.md ...'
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
Write-Host '[2/5] 扫描 docs/files 下的复习讲义 ...'
$prevScript = Join-Path $PSScriptRoot 'build-previews.ps1'
if (Test-Path -LiteralPath $prevScript) {
    Write-Host '      生成 Word 网页预览 ...'
    & $prevScript
    if ($LASTEXITCODE -ne 0) { $Warnings.Add('Word 网页预览生成脚本返回非零退出码，已继续构建') }
}
$FilesDir = Join-Path $SiteDir 'files'
$FileGroupOrder = @('高频电子线路', '自动控制原理', '模拟电子技术', '数字电子技术', '微机原理与接口技术', 'FPGA与数字逻辑', '信号与系统', '数字信号处理', '计算机网络', '考研英语', '考研数学', '考研政治', '通用笔记')

function Get-FileGroup([string]$relToFiles) {
    $parts = $relToFiles -split '/'
    if ($parts.Count -ge 3 -and $parts[0] -eq '大学课程') { return $parts[1] }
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

# ---------------------------------------------------------------- 本地外部文件映射（不进 Git，供 WPS 协议助手查路径）
$LocalMap = [ordered]@{}
$LocalSeq = 0
function Get-NextLocalKey([string]$AbsPath) {
    $script:LocalSeq++
    $key = 'ext:' + $script:LocalSeq
    $script:LocalMap[$key] = $AbsPath
    return $key
}

# ---------------------------------------------------------------- 电子书库
Write-Host '[3/5] 扫描本机 PDF 与各科电子书 ...'
$SubjectOrder = @('高等数学', '概率论与数理统计', '高频电子线路', '自动控制原理', '模拟电子技术', '数字电子技术', '微机原理与接口技术', '信号与系统', '数字信号处理', '单片机与嵌入式', 'FPGA与数字逻辑', 'MATLAB与工程计算', '电子测量实验', '大学物理实验', '计算机网络', '英语六级', '电子信息就业与笔试', '政治（马原）')
$GroupOrder = @('教材讲义', '期末复习', '习题册', '习题与答案', '公式手册', '实验与上机', '课件·笔记小结', '课件·讲义', '课件·基础习题册详解', '课件·课后作业', '课件·周测与答案', '课件·测试卷', '课件·其他', '补充课件与习题', '讲义资料', '实验讲义', '课堂 PPT', '课堂练习', '习题与复习', '分章测试题', '分章知识清单', '复习笔记', '课外专题教程', '基础课件', '分章课件', '系统讲义', '习题与解析', 'PCB设计教程', '课设资料', '开发板教程', '上机题库', '章节课件', '期末试题', '真题补充', '企业笔试题', '马原复习', '实验报告（本机原件）')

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

$books = [System.Collections.Generic.List[object]]::new()
$pdfs = Get-ChildItem -LiteralPath $Root -Recurse -Filter *.pdf -File
foreach ($pdf in $pdfs) {
    $rel = ([IO.Path]::GetRelativePath($SiteDir, $pdf.FullName)) -replace '\\', '/'
    $title = $pdf.BaseName -replace '^\(\d+(?:-\d+)?\)--\s*', ''
    $title = $title -replace '_已解密$', ''
    $subject = '高等数学'
    foreach ($s in $SubjectOrder) { if ($rel -like "*$s*") { $subject = $s } }
    $books.Add([ordered]@{
        title   = $title
        file    = $rel
        key     = ''
        subject = $subject
        group   = (Get-BookGroup $rel)
        sizeKB  = [math]::Round($pdf.Length / 1KB)
    })
}

$script:BookAbsSet = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
function Add-ExternalBook([string]$Subject, [string]$Group, [string]$Title, [string]$AbsPath) {
    if (-not (Test-Path -LiteralPath $AbsPath)) {
        $Warnings.Add("外部电子书不存在，已跳过：$AbsPath")
        return
    }
    if (-not $script:BookAbsSet.Add($AbsPath)) { return }
    $fi = Get-Item -LiteralPath $AbsPath
    $books.Add([ordered]@{
        title   = $Title
        file    = ''
        key     = (Get-NextLocalKey $AbsPath)
        subject = $Subject
        group   = $Group
        sizeKB  = [math]::Round($fi.Length / 1KB)
    })
}

$D = 'D:\Users\Desktop\桌面资料整理'
# 高频电子线路
$gp = Join-Path $D 'QQ文件夹\04_高频电子线路\高频电子线路'
Add-ExternalBook '高频电子线路' '教材讲义' '高频电子线路 · 电子教材' (Join-Path $gp '电子教材.pdf')
Add-ExternalBook '高频电子线路' '期末复习' '高频电子线路 · 期末材料 1' (Join-Path $gp '期末材料1.pdf')
Add-ExternalBook '高频电子线路' '期末复习' '高频电子线路 · 期末材料 2' (Join-Path $gp '期末材料2.pdf')
Add-ExternalBook '高频电子线路' '习题册' '高频电子线路 · 作业题' (Join-Path $gp '作业题.pdf')

# 自动控制原理
$zk = Join-Path $D 'QQ文件夹\03_自动控制\自动控制原理'
Add-ExternalBook '自动控制原理' '教材讲义' '自动控制原理 · 教材电子版' (Join-Path $zk '教材电子版.pdf')
Add-ExternalBook '自动控制原理' '期末复习' '自动控制原理 · 期末资料 1' (Join-Path $zk '期末资料1.pdf')
Add-ExternalBook '自动控制原理' '期末复习' '自动控制原理 · 期末资料 2（例题）' (Join-Path $zk '期末资料2_一些例题.pdf')
Add-ExternalBook '自动控制原理' '期末复习' '自动控制原理 · 某年期末试卷' (Join-Path $zk '某年期末试卷.pdf')

# 微机原理与接口技术
$wj = Join-Path $D 'QQ文件夹\02_微机原理与接口技术'
Add-ExternalBook '微机原理与接口技术' '教材讲义' '微机原理与接口技术 · 电子教材' (Join-Path $wj '电子教材.pdf')
Add-ExternalBook '微机原理与接口技术' '期末复习' '微机原理与接口技术 · 复习材料（老师版）' (Join-Path $wj '复习材料（老师版）.pdf')
Add-ExternalBook '微机原理与接口技术' '实验与上机' '微机原理与接口技术 · 实验 10 题' (Join-Path $wj '实验10题.pdf')

# 模拟电子技术
$md = Join-Path $D '05_课程学习\模电\模电\【批量下载】Part1 - 二极管等\模电知识点复习与习题讲解-b站'
Add-ExternalBook '模拟电子技术' '课件·讲义' '模拟电子技术 · 模电课件合集（全）' (Join-Path $md '模电课件合集（全）.pdf')
Add-ExternalBook '模拟电子技术' '习题与答案' '模拟电子技术 · 例题答案' (Join-Path $md '例题答案.pdf')
Add-ExternalBook '模拟电子技术' '课件·其他' '模拟电子技术 · 考试注意事项' (Join-Path $md '考试注意事项.pdf')
$md2 = Join-Path $D '05_课程学习\数电模电\数模电\水木清华阳哥\模电基础课程配套课件'
Add-ExternalBook '模拟电子技术' '课件·讲义' '模电基础课 · 第 1 章 常用半导体器件' (Join-Path $md2 '模电初试基础课_第1章常用半导体器件第二部分.pdf')
Add-ExternalBook '模拟电子技术' '课件·讲义' '模电基础课 · 第 2 章 基本放大电路（全）' (Join-Path $md2 '模电初试基础课_第2章基本放大电路-全.pdf')
$tm = Join-Path $D '05_课程学习\数电模电\数模电\水木清华阳哥\数电与模电习题册'
Add-ExternalBook '模拟电子技术' '习题册' '全国模电考研真题' (Join-Path $tm '全国模电考研真题.pdf')

# 数字电子技术
$sz = Join-Path $D '04_竞赛与比赛\电赛\电赛资料\441全国大学生电子设计大赛项目合集毕业设计单片机PCB电赛作品STM32-先转存在提取以免丢失\（先转存-避免失效）\01 新增竞赛空间电子设计大赛资料\独家电赛资料——竞赛空间\1-c语言电路学习资料\2-电路原理资料\数字电子技术基础+阎石+第五版.pdf'
Add-ExternalBook '数字电子技术' '教材讲义' '数字电子技术基础（阎石 第五版）' $sz
Add-ExternalBook '数字电子技术' '习题册' '全国数电考研真题' (Join-Path $tm '全国数电考研真题.pdf')

# 本机扩充书架（课件 PPT / 实验报告 PDF / Word 讲义等，local-books-extra.json 已 gitignore 不进仓库）
$ExtraBooksJson = Join-Path $PSScriptRoot 'local-books-extra.json'
if (Test-Path -LiteralPath $ExtraBooksJson) {
    try {
        $extraBooksList = Read-Utf8 $ExtraBooksJson | ConvertFrom-Json
        foreach ($eb in @($extraBooksList)) {
            if ($null -eq $eb -or -not $eb.absPath) { continue }
            Add-ExternalBook ([string]$eb.subject) ([string]$eb.group) ([string]$eb.title) ([string]$eb.absPath)
        }
        Write-Host ("      已合并本机扩充书架记录 " + @($extraBooksList).Count + " 条（按路径自动去重）")
    } catch {
        $Warnings.Add("local-books-extra.json 读取失败，已跳过：$($_.Exception.Message)")
    }
}

$booksArr = @($books | Sort-Object `
    @{ Expression = { $i = [array]::IndexOf($SubjectOrder, $_.subject); if ($i -lt 0) { 999 } else { $i } } },
    @{ Expression = { $i = [array]::IndexOf($GroupOrder, $_.group); if ($i -lt 0) { 999 } else { $i } } },
    @{ Expression = { $_.title }; Descending = $false })
$booksJson = ConvertTo-Json -InputObject @($booksArr) -Depth 6 -Compress
Write-Utf8 (Join-Path $DataDir 'books.js') ("// 自动生成于 $stamp，请勿手改。新增 PDF 后运行 tools/build.ps1`nwindow.DB_BOOKS = $booksJson;`n")
Write-Host "      电子书 $($booksArr.Count) 本（高数 $((@($booksArr | Where-Object { $_.subject -eq '高等数学' })).Count) + 专业课 $((@($booksArr | Where-Object { $_.subject -ne '高等数学' })).Count)）→ docs/data/books.js"

# ---------------------------------------------------------------- 拓展资料
Write-Host '[4/5] 整理初三数学 / 高中物理必修三拓展资料 ...'
$ResDir = Join-Path $SiteDir 'resources'
$MathSrc = Join-Path $D '99_待确认\高中补课资料\补课\长沙长郡智谷高中初升高数学试卷'
$PhysBookPdf = Join-Path $D '99_待确认\高中补课资料\教材帮高中物理人教版必修3册【认准唯一售后微信：ziliaode】.pdf'
$PhysTopicsDir = Join-Path $D '99_待确认\高中补课资料\补课\高中物理\3.人教版物理举一反三-必修三（2025更完）'
$PhysTestsDir = Join-Path $D '99_待确认\高中补课资料\补课\高中物理\物理试题\必修3'
$ObsDir = 'D:\Users\Documents\Obsidian Vault'

function Clean-SetTitle([string]$Name) {
    $t = $Name -replace '（renrendoc）', '' -replace '（book118）', ''
    return $t.Trim()
}

$mathTopics = [System.Collections.Generic.List[object]]::new()
# 1) 图片卷（复制到 docs/resources/chusan-math/gallery，供线上与本地直接浏览）
$galleryBranchItems = [System.Collections.Generic.List[object]]::new()
if (Test-Path -LiteralPath $MathSrc) {
    $setDirs = Get-ChildItem -LiteralPath $MathSrc -Directory | Sort-Object Name
    $setIdx = 0
    foreach ($sd in $setDirs) {
        $imgFiles = Get-ChildItem -LiteralPath $sd.FullName -File | Where-Object { $_.Extension -match '^\.(jpg|jpeg|png|gif)$' }
        if (-not $imgFiles) { continue }
        $setIdx++
        $slug = ('set-{0:d2}' -f $setIdx)
        $destDir = Join-Path $ResDir "chusan-math\gallery\$slug"
        if (-not (Test-Path -LiteralPath $destDir)) { New-Item -ItemType Directory -Force -Path $destDir | Out-Null }
        $ordered = @($imgFiles | Sort-Object { $n = 0; if ($_.BaseName -match '(\d+)') { $n = [int]$Matches[1] }; $n })
        $imgs = @()
        $pageNo = 0
        foreach ($img in $ordered) {
            $pageNo++
            $ext = $img.Extension.ToLower()
            if ($ext -eq '.jpeg') { $ext = '.jpg' }
            $destName = "page$pageNo$ext"
            Copy-Item -LiteralPath $img.FullName -Destination (Join-Path $destDir $destName) -Force
            $imgs += "resources/chusan-math/gallery/$slug/$destName"
            foreach ($old in Get-ChildItem -LiteralPath $destDir -File | Where-Object { $_.BaseName -eq "page$pageNo" -and $_.Extension.ToLower() -ne $ext }) {
                Remove-Item -LiteralPath $old.FullName -Force
            }
        }
        $totalKB = [math]::Round((($imgFiles | Measure-Object Length -Sum).Sum) / 1KB)
        $galleryBranchItems.Add([ordered]@{
            id     = "math-gallery-$slug"
            title  = (Clean-SetTitle $sd.Name)
            kind   = 'gallery'
            images = @($imgs)
            pages  = $pageNo
            sizeKB = $totalKB
        })
    }
}

$textBranchItems = [System.Collections.Generic.List[object]]::new()
if (Test-Path -LiteralPath $MathSrc) {
    $ti = 0
    foreach ($tf in (Get-ChildItem -LiteralPath $MathSrc -Filter '*文本版*.txt' -File | Sort-Object Name)) {
        $ti++
        $txt = Read-Utf8 $tf.FullName
        $txt = $txt -replace "`r`n", "`n" -replace "`r", "`n"
        $txt = Hide-LocalPaths $txt
        $title = $tf.BaseName -replace '（文本版）$', ''
        $textBranchItems.Add([ordered]@{
            id      = "math-text-$ti"
            title   = $title
            kind    = 'text'
            content = $txt
            sizeKB  = [math]::Round($tf.Length / 1KB)
        })
    }
}

function Get-ObjVal($obj, [string]$key) {
    if ($null -eq $obj) { return $null }
    if ($obj -is [System.Collections.IDictionary]) {
        if ($obj.Contains($key)) { return $obj[$key] }
        return $null
    }
    $p = $obj.PSObject.Properties[$key]
    if ($null -ne $p) { return $p.Value }
    return $null
}

function Sanitize-ResourceItem($obj) {
    $h = [ordered]@{}
    foreach ($k in @('id','title','kind','sizeKB','note','content','key','studentKey','teacherKey','previewUrl','entryId','images','pages')) {
        $v = Get-ObjVal $obj $k
        if ($k -eq 'images') {
            if ($null -ne $v) { $arr = @($v); if ($arr.Count -gt 0) { $h[$k] = $arr } }
            continue
        }
        if ($null -ne $v -and ([string]$v) -ne '') { $h[$k] = $v }
    }
    return ,$h
}

function Convert-ExtraResItem($obj) {
    $h = Sanitize-ResourceItem $obj
    $pAbs = Get-ObjVal $obj 'absPath'
    if ($null -ne $pAbs -and ([string]$pAbs) -ne '') { $h['key'] = (Get-NextLocalKey ([string]$pAbs)) }
    $pStu = Get-ObjVal $obj 'studentPath'
    if ($null -ne $pStu -and ([string]$pStu) -ne '') { $h['studentKey'] = (Get-NextLocalKey ([string]$pStu)) }
    $pTea = Get-ObjVal $obj 'teacherPath'
    if ($null -ne $pTea -and ([string]$pTea) -ne '') { $h['teacherKey'] = (Get-NextLocalKey ([string]$pTea)) }
    return ,$h
}

function Convert-ExtraResBranch($br) {
    $items = [System.Collections.Generic.List[object]]::new()
    foreach ($it in @($br.items)) { $null = $items.Add((Convert-ExtraResItem $it)) }
    $h = [ordered]@{
        id    = [string](Get-ObjVal $br 'id')
        name  = [string](Get-ObjVal $br 'name')
        desc  = [string](Get-ObjVal $br 'desc')
        items = @($items)
    }
    return ,$h
}

$ExtraResPath = Join-Path $PSScriptRoot 'local-resources-extra.json'
$extraRes = $null
if (Test-Path -LiteralPath $ExtraResPath) {
    try { $extraRes = Read-Utf8 $ExtraResPath | ConvertFrom-Json }
    catch { $Warnings.Add("local-resources-extra.json 读取失败，已跳过：$($_.Exception.Message)"); $extraRes = $null }
}

$mathBranches = @()
if ($galleryBranchItems.Count -gt 0) {
    $mathBranches += [ordered]@{
        id    = 'math-school-tests'
        name  = '名校入学分班卷'
        desc  = '长沙名校初升高 / 高一入学考试数学卷，按套浏览原卷图片'
        items = @($galleryBranchItems)
    }
}
if ($textBranchItems.Count -gt 0) {
    $mathBranches += [ordered]@{
        id    = 'math-text-tests'
        name  = '文本版试卷'
        desc  = '可直接在线读题的文字版试卷'
        items = @($textBranchItems)
    }
}
if ($null -ne $extraRes -and $null -ne $extraRes.math) {
    $mergedMath = [System.Collections.Generic.List[object]]::new()
    foreach ($b in @($extraRes.math.prependBranches)) { if ($null -ne $b) { $null = $mergedMath.Add((Convert-ExtraResBranch $b)) } }
    foreach ($b in $mathBranches) {
        $newBr = [ordered]@{ id = $b.id; name = $b.name; desc = $b.desc; items = @() }
        $lst = [System.Collections.Generic.List[object]]::new()
        foreach ($it in @($b.items)) { $null = $lst.Add((Sanitize-ResourceItem $it)) }
        $newBr['items'] = @($lst)
        $null = $mergedMath.Add($newBr)
    }
    foreach ($b in @($extraRes.math.appendBranches)) { if ($null -ne $b) { $null = $mergedMath.Add((Convert-ExtraResBranch $b)) } }
    $mathBranches = @($mergedMath)
}

$mathTopics.Add([ordered]@{
    id       = 'chusan-math'
    name     = '初三数学'
    stamp    = '数'
    subtitle = '初升高数学衔接 · 长沙名校入学分班考与中考复习'
    branches = @($mathBranches)
})

# 2) 高中物理必修三
$physBranches = [System.Collections.Generic.List[object]]::new()
$bookItems = [System.Collections.Generic.List[object]]::new()
if (Test-Path -LiteralPath $PhysBookPdf) {
    $fi = Get-Item -LiteralPath $PhysBookPdf
    $bookItems.Add([ordered]@{
        id     = 'phys-textbook'
        title  = '教材帮 · 高中物理 必修第三册（人教版）'
        kind   = 'pdf'
        key    = (Get-NextLocalKey $PhysBookPdf)
        sizeKB = [math]::Round($fi.Length / 1KB)
        note   = '教辅 PDF · 本机默认用 WPS 打开'
    })
}
if (Test-Path -LiteralPath $PhysTestsDir) {
    $sumFile = Get-ChildItem -LiteralPath $PhysTestsDir -Recurse -Filter '*知识清单*.docx' -File | Select-Object -First 1
    if ($sumFile) {
        $bookItems.Add([ordered]@{
            id     = 'phys-knowledge-list'
            title  = '必修第三册 · 知识清单'
            kind   = 'word'
            key    = (Get-NextLocalKey $sumFile.FullName)
            sizeKB = [math]::Round($sumFile.Length / 1KB)
            note   = 'Word 文档 · 本机默认用 WPS 打开'
        })
    }
}
if ($bookItems.Count -gt 0) {
    $physBranches.Add([ordered]@{
        id    = 'phys-books'
        name  = '教材与知识清单'
        desc  = '教材帮必修三 + 全册知识清单'
        items = @($bookItems)
    })
}

# 举一反三专题：学生版与教师版配对
$topicMap = @{}
if (Test-Path -LiteralPath $PhysTopicsDir) {
    $studentFiles = Get-ChildItem -LiteralPath $PhysTopicsDir -File -Filter '*.docx' | Where-Object { $_.Name -match '（学生版）' }
    $teacherDir = Join-Path $PhysTopicsDir '教师版（含答案解析，目录与学生版一致）'
    foreach ($sf in $studentFiles) {
        $mm = [regex]::Match($sf.BaseName, '^专题\s*([0-9]+(?:\.[0-9]+)?)\s+(.+?)（学生版）')
        if (-not $mm.Success) { continue }
        $num = $mm.Groups[1].Value
        $name = $mm.Groups[2].Value.Trim()
        $tp = Join-Path $teacherDir ($sf.Name -replace '（学生版）', '（教师版）')
        if (-not (Test-Path -LiteralPath $tp)) {
            $cand = Get-ChildItem -LiteralPath $teacherDir -File -Filter "*$num*$name*" -ErrorAction SilentlyContinue | Select-Object -First 1
            if ($cand) { $tp = $cand.FullName }
        }
        if (-not (Test-Path -LiteralPath $tp)) {
            $tp2 = Get-ChildItem -LiteralPath $teacherDir -File -Filter "*$($sf.BaseName.Split(' ')[0])*" -ErrorAction SilentlyContinue | Select-Object -First 1
            if ($tp2) { $tp = $tp2.FullName }
        }
        $entry = [ordered]@{
            num     = $num
            title   = "专题 $num $name"
            student = (Get-NextLocalKey $sf.FullName)
            teacher = ''
            sizeKB  = [math]::Round($sf.Length / 1KB)
        }
        if (Test-Path -LiteralPath $tp) {
            $entry.teacher = (Get-NextLocalKey $tp)
            $entry.sizeKB = [math]::Round(((Get-Item -LiteralPath $sf.FullName).Length + (Get-Item -LiteralPath $tp).Length) / 1KB)
        }
        $topicMap[$num] = $entry
    }
}
$chapterNames = [ordered]@{
    '1'  = '第九章 静电场及其应用'
    '10' = '第十章 静电场中的能量'
    '11' = '第十一章 电路及其应用'
    '12' = '第十二章 电能 能量守恒定律'
    '13' = '第十三章 电磁感应与电磁波初步'
}
$sortedNums = @($topicMap.Keys | Sort-Object {
    $p = $_ -split '\.'
    $maj = [int]$p[0]; $min = 0; if ($p.Count -gt 1) { [int]$p[1] } else { 0 }
    if ($maj -eq 1) { $maj = 9 }
    ($maj * 100) + $min
})
$topicIdx = 0
foreach ($chKey in $chapterNames.Keys) {
    $chItems = [System.Collections.Generic.List[object]]::new()
    foreach ($num in $sortedNums) {
        $maj = ($num -split '\.')[0]
        $mapped = if ($maj -eq '1') { '1' } else { $maj }
        if ($mapped -ne $chKey) { continue }
        $topicIdx++
        $it = $topicMap[$num]
        $chItems.Add([ordered]@{
            id         = "phys-topic-$topicIdx"
            title      = $it.title
            kind       = 'wordpair'
            studentKey = $it.student
            teacherKey = $it.teacher
            sizeKB     = $it.sizeKB
        })
    }
    if ($chItems.Count -gt 0) {
        $physBranches.Add([ordered]@{
            id    = "phys-ch-$chKey"
            name  = $chapterNames[$chKey]
            desc  = '人教版必修第三册 · 举一反三专题（学生版 / 教师版）'
            items = @($chItems)
        })
    }
}

# 试卷与知识汇总（来自 物理试题\必修3）
$testItems = [System.Collections.Generic.List[object]]::new()
if (Test-Path -LiteralPath $PhysTestsDir) {
    $idx = 0
    foreach ($tf in (Get-ChildItem -LiteralPath $PhysTestsDir -Recurse -File | Where-Object { $_.Extension -match '^\.(docx|doc|pdf)$' } | Sort-Object FullName)) {
        if ($tf.BaseName -match '知识清单') { continue }
        $idx++
        $kind = if ($tf.Extension -eq '.pdf') { 'pdf' } else { 'word' }
        $testItems.Add([ordered]@{
            id     = "phys-test-$idx"
            title  = $tf.BaseName
            kind   = $kind
            key    = (Get-NextLocalKey $tf.FullName)
            sizeKB = [math]::Round($tf.Length / 1KB)
            note   = if ($kind -eq 'word') { 'Word 文档 · 本机默认用 WPS 打开' } else { 'PDF · 本机默认用 WPS 打开' }
        })
    }
}
if ($testItems.Count -gt 0) {
    $physBranches.Add([ordered]@{
        id    = 'phys-tests'
        name  = '试卷与知识汇总'
        desc  = '期中复习卷与知识梳理'
        items = @($testItems)
    })
}

# Obsidian 三篇必修三笔记 → 站内阅读
$noteItems = [System.Collections.Generic.List[object]]::new()
if (Test-Path -LiteralPath $ObsDir) {
    $noteNames = @(
        '物理必修三期末训练卷（练习帮精选50题）.md',
        '物理必修三期末训练卷（分节覆盖61题）.md',
        '物理必修三试卷资源清单.md'
    )
    $ni = 0
    foreach ($nn in $noteNames) {
        $np = Join-Path $ObsDir $nn
        if (-not (Test-Path -LiteralPath $np)) { $Warnings.Add("Obsidian 笔记不存在，已跳过：$nn"); continue }
        $ni++
        $md = (Read-Utf8 $np) -replace "`r`n", "`n" -replace "`r", "`n"
        $md = [regex]::Replace($md, '(?s)^---\n.*?\n---\n?', '')
        $md = Hide-LocalPaths $md
        $title = $nn -replace '\.md$', ''
        foreach ($ln in ($md -split "`n")) {
            if ($ln -match '^#\s+(.+)$') { $title = $Matches[1].Trim(); break }
        }
        $noteItems.Add([ordered]@{
            id      = "phys-note-$ni"
            title   = $title
            kind    = 'note'
            content = $md.Trim()
            sizeKB  = [math]::Round((Get-Item -LiteralPath $np).Length / 1KB)
        })
    }
}
if ($noteItems.Count -gt 0) {
    $physBranches.Add([ordered]@{
        id    = 'phys-notes'
        name  = '自编训练卷与资源清单'
        desc  = 'Obsidian 笔记整理成站内可直接阅读的页面'
        items = @($noteItems)
    })
}

# 应用本机扩充的物理分支（branchExtras 追加到既有分支、prependBranches 放最前、afterBranches 插到指定分支之后）
$curPhys = [System.Collections.Generic.List[object]]::new()
foreach ($b in $physBranches) {
    $lst = [System.Collections.Generic.List[object]]::new()
    foreach ($it in @($b.items)) { $null = $lst.Add((Sanitize-ResourceItem $it)) }
    $nb = [ordered]@{ id = $b.id; name = $b.name; desc = $b.desc; items = $lst }
    $null = $curPhys.Add($nb)
}
if ($null -ne $extraRes -and $null -ne $extraRes.physics) {
    $pex = $extraRes.physics
    if ($null -ne $pex.branchExtras) {
        foreach ($prop in $pex.branchExtras.PSObject.Properties) {
            $targetId = [string]$prop.Name
            foreach ($br in $curPhys) {
                if ($br.id -eq $targetId) {
                    foreach ($it in @($prop.Value)) { $null = $br.items.Add((Convert-ExtraResItem $it)) }
                }
            }
        }
    }
    foreach ($br in $curPhys) {
        $br.items = @($br.items)
    }
    if ($pex.afterBranches) {
        foreach ($ab in @($pex.afterBranches)) {
            $conv = Convert-ExtraResBranch $ab
            $anchor = [string](Get-ObjVal $ab 'insertAfter')
            $pos = -1
            for ($i = 0; $i -lt $curPhys.Count; $i++) { if ($curPhys[$i].id -eq $anchor) { $pos = $i; break } }
            if ($pos -ge 0) { $curPhys.Insert($pos + 1, $conv) } else { $curPhys.Add($conv) }
        }
    }
    if ($pex.prependBranches) {
        $preList = [System.Collections.Generic.List[object]]::new()
        foreach ($pb in @($pex.prependBranches)) { if ($null -ne $pb) { $null = $preList.Add((Convert-ExtraResBranch $pb)) } }
        for ($i = $preList.Count - 1; $i -ge 0; $i--) { $curPhys.Insert(0, $preList[$i]) }
    }
}
$physBranches = @()
foreach ($b in $curPhys) {
    $finalB = [ordered]@{ id = $b.id; name = $b.name; desc = $b.desc; items = @($b.items) }
    $physBranches += $finalB
}

$physicsTopic = [ordered]@{
    id       = 'physics-bx3'
    name     = '高中物理必修三'
    stamp    = '物'
    subtitle = '人教版必修第三册 · 教材 / 举一反三 / 试卷 / 笔记'
    branches = @($physBranches)
}

$resourcesObj = [ordered]@{
    topics = @($mathTopics[0], $physicsTopic)
}
$resourcesJson = ConvertTo-Json -InputObject $resourcesObj -Depth 10 -Compress
Write-Utf8 (Join-Path $DataDir 'resources.js') ("// 自动生成于 $stamp，请勿手改。由 tools/build.ps1 扫描本机资料生成`nwindow.DB_RESOURCES = $resourcesJson;`n")
$mathCount = 0; foreach ($b in $mathBranches) { $mathCount += @($b.items).Count }
$physCount = 0; foreach ($b in $physBranches) { $physCount += @($b.items).Count }
Write-Host "      拓展资料：初三数学 $mathCount 项 / 高中物理必修三 $physCount 项 → docs/data/resources.js"

# 本地映射表只写本机，不进 Git
$LocalMapPath = Join-Path $PSScriptRoot 'local-files.json'
Write-Utf8 $LocalMapPath ((ConvertTo-Json -InputObject $LocalMap -Depth 4) + "`n")

# 本地个人信息配置（tools/local-personal.json 与 docs/data/local-personal.js 均已 gitignore，只存本机）
$localPersonalPath = Join-Path $PSScriptRoot 'local-personal.json'
if (-not (Test-Path -LiteralPath $localPersonalPath)) {
    Write-Utf8 $localPersonalPath ((ConvertTo-Json -InputObject ([ordered]@{ name = ''; studentId = ''; extraPrivateStrings = @() }) -Depth 4) + "`n")
}
$localPersonalObj = [ordered]@{ name = ''; studentId = '' }
try {
    $parsedLP = Read-Utf8 $localPersonalPath | ConvertFrom-Json
    if ($null -ne $parsedLP.name) { $localPersonalObj.name = [string]$parsedLP.name }
    if ($null -ne $parsedLP.studentId) { $localPersonalObj.studentId = [string]$parsedLP.studentId }
} catch {
    $Warnings.Add("local-personal.json 读取失败，已按空本地信息处理：$($_.Exception.Message)")
}
$lpJson = ConvertTo-Json -InputObject $localPersonalObj -Depth 4 -Compress
Write-Utf8 (Join-Path $DataDir 'local-personal.js') ("// 本地专用文件（已被 .gitignore 忽略，不提交 Git）：由 tools/local-personal.json 生成`nwindow.KB_LOCAL_PERSONAL = $lpJson;`n")
Write-Host '      本地个人信息配置 -> docs/data/local-personal.js（仅本机，不进 Git）'

# ---------------------------------------------------------------- AI 协议
Write-Host '[5/5] 同步 AI_PROTOCOL.md ...'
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