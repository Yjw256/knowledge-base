# 安卓 App（WebView 外壳）说明

这个目录是「个人知识库」手机的安卓外壳：本质是一个只装了一个网页窗口的 App，启动后用系统 WebView 打开在线网站 `https://yjw256.github.io/knowledge-base/`，所以不需要在 App 里重复写页面，网站更新 App 就自动跟着更新。

- 支持：返回键回退网页历史、站外链接交给系统浏览器打开、`localStorage` 可用（掌握状态 / 复习计划保存在手机本地）
- 安装包位置：`docs/download/knowledge-base.apk`（网站页脚「📱 下载安卓 App（APK）」也能下载）
- 最低系统：Android 7.0（API 24）；目标 API 34
- 包名：`com.yjw.knowledgebase`，版本 `1.0`

## 一、直接装到手机

1. 手机浏览器打开 `https://yjw256.github.io/knowledge-base/`
2. 点页面最下面 **📱 下载安卓 App（APK）**
3. 下载完点安装；小米 / 华为 / OPPO 等需要在弹窗里允许「安装未知来源应用」
4. 如果只想要网页版：手机 Chrome 打开网站 → 菜单 → **添加到主屏幕**，效果几乎一样

> 注意：APK 是纯命令行打出来的，尚未在真机上安装实测；第一次装如果遇到系统拦截，按手机提示允许即可。

## 二、修改网址或升级版本

- 改网址：编辑 `app/src/main/java/com/yjw/knowledgebase/MainActivity.java` 里的 `START_URL` 和 `ALLOWED_HOST`
- 升版本：编辑 `app/src/main/AndroidManifest.xml` 里 `android:versionCode`（每次 +1）和 `android:versionName`

## 三、重新打包（本机已配好环境）

```powershell
pwsh -NoProfile -File android/build-apk.ps1
```

产物：`android/dist/knowledge-base.apk`，再手动复制到 `docs/download/knowledge-base.apk` 并提交推送。

脚本做的事（全在命令行完成，不用 Android Studio）：
1. `aapt2 compile` 编译资源 → `aapt2 link` 链接出基础 APK 和 `R.java`
2. `javac` 编译 Java 源码
3. `d8` 把 `.class` 转成安卓认识的 `classes.dex`
4. 把 `classes.dex` 塞进 APK，`zipalign` 对齐
5. `apksigner` 签名（第一次没有签名文件会自动生成：`D:\Android\kb-release.jks`，别名 `kb`，密码 `android` —— **这个文件别删**，以后升级 App 要用同一个签名才能覆盖安装）

> 说明：`aapt2` 不认中文路径，脚本会自动把工程复制到纯英文临时目录 `D:\Android\kb-apk-stage` 再编译。`build-tools 34` 自带的旧版 `d8` 遇到 JDK 24 编出的 class 会报错，所以脚本优先用 `cmdline-tools\latest\bin\d8.bat`。

## 四、换一台电脑从零配环境

1. 装 JDK 17 或更高（本机：`D:\AppDownload\jdk`，已配 `JAVA_HOME`）
2. 下载 Android 命令行工具：`https://dl.google.com/android/repository/commandlinetools-win-13114758_latest.zip`
   解压后放到 `D:\Android\sdk\cmdline-tools\latest\`（里面应能看到 `bin\sdkmanager.bat`）
3. 安装 SDK 包：
   ```powershell
   $env:JAVA_HOME = 'D:\AppDownload\jdk'
   & 'D:\Android\sdk\cmdline-tools\latest\bin\sdkmanager.bat' --sdk_root=D:\Android\sdk --licenses
   & 'D:\Android\sdk\cmdline-tools\latest\bin\sdkmanager.bat' --sdk_root=D:\Android\sdk 'platforms;android-34' 'build-tools;34.0.0'
   ```
4. 运行上面的 `android/build-apk.ps1` 即可