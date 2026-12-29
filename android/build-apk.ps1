#requires -Version 7.0
<#
  android/build-apk.ps1
  作用：不依赖 Android Studio / Gradle，直接用 Android SDK 命令行工具把 WebView 外壳打成 APK。
  流程：aapt2 编译资源 → aapt2 链接 → javac 编译 Java → d8 转成 classes.dex → 塞进 APK
        → zipalign 对齐 → apksigner 签名（第一次没有 keystore 会自动用 keytool 生成）。
  用法：
    pwsh -NoProfile -File android/build-apk.ps1
  前置：D:\Android\sdk 已装 platforms\android-34 和 build-tools\34.0.0（见 android/README.md）。
#>
[CmdletBinding()]
param(
    [string]$Sdk = 'D:\Android\sdk',
    [string]$Output = (Join-Path $PSScriptRoot 'dist\knowledge-base.apk'),
    [string]$Keystore = 'D:\Android\kb-release.jks',
    [string]$StorePass = 'android',
    [string]$KeyAlias = 'kb'
)

$ErrorActionPreference = 'Stop'

$MainSrc    = Join-Path $PSScriptRoot 'app\src\main'
# aapt2 等原生工具不认带中文的路径，所以先把工程复制到纯英文临时目录再编译
$Stage      = Join-Path (Split-Path -Parent $Sdk) 'kb-apk-stage'
$Main       = Join-Path $Stage 'main'
$Build      = Join-Path $Stage 'build'
$BuildTools = Join-Path $Sdk 'build-tools\34.0.0'
$AndroidJar = Join-Path $Sdk 'platforms\android-34\android.jar'

if (-not (Test-Path -LiteralPath (Join-Path $BuildTools 'aapt2.exe'))) { throw "找不到 $BuildTools\aapt2.exe，请先安装 Android SDK（见 android/README.md）" }
if (-not (Test-Path -LiteralPath $AndroidJar)) { throw "找不到 $AndroidJar，请先安装 platforms;android-34" }

if (Test-Path -LiteralPath $Stage) { Remove-Item -Recurse -Force -LiteralPath $Stage }
New-Item -ItemType Directory -Force -Path $Stage | Out-Null
Copy-Item -LiteralPath $MainSrc -Destination $Main -Recurse
foreach ($d in @('gen', 'classes', 'dex')) {
    New-Item -ItemType Directory -Force -Path (Join-Path $Build $d) | Out-Null
}
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $Output) | Out-Null

Write-Host '[1/5] aapt2 编译资源 + 链接'
& (Join-Path $BuildTools 'aapt2.exe') compile --dir (Join-Path $Main 'res') -o (Join-Path $Build 'res.zip')
if ($LASTEXITCODE -ne 0) { throw 'aapt2 compile 失败' }

& (Join-Path $BuildTools 'aapt2.exe') link `
    -o (Join-Path $Build 'base.apk') `
    -I $AndroidJar `
    --manifest (Join-Path $Main 'AndroidManifest.xml') `
    --java (Join-Path $Build 'gen') `
    --min-sdk-version 24 `
    --target-sdk-version 34 `
    (Join-Path $Build 'res.zip') `
    --auto-add-overlay
if ($LASTEXITCODE -ne 0) { throw 'aapt2 link 失败' }

Write-Host '[2/5] javac 编译 Java'
$javaFiles = @(Get-ChildItem -LiteralPath (Join-Path $Main 'java') -Recurse -Filter *.java -File | ForEach-Object FullName)
$javaFiles += @(Get-ChildItem -LiteralPath (Join-Path $Build 'gen') -Recurse -Filter *.java -File | ForEach-Object FullName)
$argFile = Join-Path $Build 'sources.txt'
($javaFiles | ForEach-Object { '"' + ($_ -replace '\\', '/') + '"' }) | Set-Content -LiteralPath $argFile -Encoding UTF8
& javac --release 8 -encoding UTF-8 -nowarn -cp $AndroidJar -d (Join-Path $Build 'classes') "@$argFile" 2>&1 | Where-Object { $_ -notmatch 'warning' } | Select-Object -First 10
if ($LASTEXITCODE -ne 0) { throw 'javac 编译失败' }

Write-Host '[3/5] d8 生成 classes.dex'
& jar cf (Join-Path $Build 'classes.jar') -C (Join-Path $Build 'classes') .
# 优先用 cmdline-tools 自带的新版 d8（build-tools 34 的 d8 遇到 JDK 24 编译的 class 会内部报错）
$D8 = Join-Path $Sdk 'cmdline-tools\latest\bin\d8.bat'
if (-not (Test-Path -LiteralPath $D8)) { $D8 = Join-Path $BuildTools 'd8.bat' }
& $D8 --release --lib $AndroidJar --min-api 24 --output (Join-Path $Build 'dex') (Join-Path $Build 'classes.jar')
if ($LASTEXITCODE -ne 0) { throw 'd8 失败' }

Write-Host '[4/5] 打包 + zipalign'
Copy-Item -LiteralPath (Join-Path $Build 'base.apk') -Destination (Join-Path $Build 'unaligned.apk')
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::Open((Join-Path $Build 'unaligned.apk'), 'Update')
[System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, (Join-Path $Build 'dex\classes.dex'), 'classes.dex', [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null
$zip.Dispose()
& (Join-Path $BuildTools 'zipalign.exe') -f -p 4 (Join-Path $Build 'unaligned.apk') (Join-Path $Build 'aligned.apk')
if ($LASTEXITCODE -ne 0) { throw 'zipalign 失败' }

Write-Host '[5/5] apksigner 签名'
if (-not (Test-Path -LiteralPath $Keystore)) {
    Write-Host "      没有 keystore，用 keytool 生成：$Keystore"
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $Keystore) | Out-Null
    & keytool -genkeypair -keystore $Keystore -alias $KeyAlias -keyalg RSA -keysize 2048 -validity 10950 -storepass $StorePass -keypass $StorePass -dname "CN=Personal Knowledge Base, O=Yjw256, C=CN"
    if ($LASTEXITCODE -ne 0) { throw 'keytool 生成 keystore 失败' }
}
$SignedTmp = Join-Path $Stage 'knowledge-base.apk'
& (Join-Path $BuildTools 'apksigner.bat') sign --ks $Keystore --ks-key-alias $KeyAlias --ks-pass "pass:$StorePass" --key-pass "pass:$StorePass" --out $SignedTmp (Join-Path $Build 'aligned.apk')
if ($LASTEXITCODE -ne 0) { throw 'apksigner 签名失败' }

& (Join-Path $BuildTools 'apksigner.bat') verify --print-certs $SignedTmp 2>&1 | Select-Object -First 4
Copy-Item -LiteralPath $SignedTmp -Destination $Output -Force
$size = [math]::Round((Get-Item -LiteralPath $Output).Length / 1KB)
Write-Host "APK 已生成：$Output（$size KB）" -ForegroundColor Green
