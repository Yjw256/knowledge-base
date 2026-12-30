#requires -Version 7.0
<#
  tools/privacy-guard.ps1
  作用：隐私防泄露硬闸门的纯函数库（被 tools/check.ps1 调用，也可单独做自测）。
  本文件会进入 Git 仓库，因此这里绝不硬编码任何真实姓名、学号或本机私密值；
  所有需要拦截的私密字符串都在运行时从 gitignored 的 tools/local-personal.json 读取，
  或由自测脚本作为参数传入。
#>

function Get-PrivacyNeedles {
    param([string]$RepoRoot)
    $cfgPath = Join-Path $RepoRoot 'tools/local-personal.json'
    $needles = [System.Collections.Generic.List[string]]::new()
    if (Test-Path -LiteralPath $cfgPath) {
        try {
            $cfg = Get-Content -LiteralPath $cfgPath -Raw -Encoding UTF8 | ConvertFrom-Json
            foreach ($v in @($cfg.name, $cfg.studentId)) {
                if ($null -ne $v) {
                    $s = ([string]$v).Trim()
                    if ($s.Length -ge 2 -and -not $needles.Contains($s)) { $needles.Add($s) }
                }
            }
            if ($cfg.extraPrivateStrings) {
                foreach ($v in @($cfg.extraPrivateStrings)) {
                    if ($null -ne $v) {
                        $s = ([string]$v).Trim()
                        if ($s.Length -ge 2 -and -not $needles.Contains($s)) { $needles.Add($s) }
                    }
                }
            }
        } catch {
            # 本地配置损坏时不静默放过，作为一条特殊标记抛出由上层报错
            throw "tools/local-personal.json 解析失败：$($_.Exception.Message)"
        }
    }
    return $needles.ToArray()
}

# 返回在文本里命中了哪些私密字符串（干净文本返回空数组 @()）
function Find-PrivacyLeaksInText {
    param([AllowEmptyString()][string]$Text, [string[]]$Needles)
    $hits = [System.Collections.Generic.List[string]]::new()
    if ([string]::IsNullOrEmpty($Text) -or -not $Needles) { return @() }
    foreach ($n in $Needles) {
        if ([string]::IsNullOrWhiteSpace($n)) { continue }
        if ($Text.Contains($n) -and -not $hits.Contains($n)) { $hits.Add($n) }
    }
    return $hits.ToArray()
}

# 返回文本里出现的本机用户绝对路径（如 C:\Users\... 或 D:\Users\...）
function Find-AbsolutePathLeaksInText {
    param([AllowEmptyString()][string]$Text)
    if ([string]::IsNullOrEmpty($Text)) { return @() }
    $matchesFound = [regex]::Matches($Text, '(?i)[A-Za-z]:[\\/]+Users[\\/]+[^\s`"'',;，。；）)"'']+')
    $out = @()
    foreach ($m in $matchesFound) { $out += $m.Value }
    return ($out | Select-Object -Unique)
}

# 判断某相对路径是否是禁止进入 Git 的本机私有文件
function Test-IsForbiddenTrackedPath {
    param([string]$RelativePath)
    $norm = ([string]$RelativePath).Replace('\', '/').TrimStart('./')
    $forbidden = @('tools/local-personal.json', 'docs/data/local-personal.js', 'tools/local-files.json', 'tools/local-books-extra.json', 'tools/local-resources-extra.json')
    return ($forbidden -contains $norm)
}
