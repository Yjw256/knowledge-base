# 我的个人知识库

一个本地优先、可上 GitHub、可装到手机上的个人学习知识库。

- **在线地址**：https://yjw256.github.io/knowledge-base/
- **仓库**：https://github.com/Yjw256/knowledge-base
- **内容**：`content/` 下一条目一个 Markdown 文件（题目 / 知识卡 / 笔记 / 实验记录 / 项目）
- **网站**：`docs/` 纯静态站点（原生 HTML/CSS/JS）。本地使用请双击桌面快捷方式「知识库网站（本地）」或根目录 `启动本地知识库.bat`，由本机轻量服务托管在 `http://127.0.0.1:8080/`（只监听回环地址，断网可用，可点开本机 PDF）；停止用 `停止本地知识库.bat`。GitHub Pages 仅作为可选的在线备份入口（在线版打不开本机 PDF；`docs/.nojekyll` 用来关闭 Jekyll，保证 `AI_PROTOCOL.md` 按原文访问）
- **AI 协作**：所有 AI 先读根目录的 `AI_PROTOCOL.md`（含版本号自检规则）
- **电子书**：`*.pdf` 和 `课件/` 留在本机不进 Git，网站书库在本地打开时可点开 PDF，在线显示「仅本机」
- **复习讲义（Word）**：整理好的 `.docx` 讲义放在 `docs/files/<领域>/<课程或学科>/`，进 Git（在线也能下载），网站「复习讲义」页自动列出；运行 `tools/build.ps1` 时会自动用 Pandoc 生成 `docs/preview/` 网页版，点击标题直接网页打开、不强制下载（右侧仍可下载 Word 原件）；当前已收录高频、自控、微机原理、英语六级共 9 份
- **手机 App**：安卓 WebView 外壳 APK 在 `docs/download/knowledge-base.apk`（网站页脚可下载），源码与打包脚本在 `android/`（见 `android/README.md`）

## 日常命令

```powershell
# 改了 content/ 或新增了 PDF 后，重新生成网站数据
pwsh -NoProfile -File tools/build.ps1

# 校验图片 / ID / 文件是否存在
pwsh -NoProfile -File tools/check.ps1

# 重新打安卓 APK（详见 android/README.md）
pwsh -NoProfile -File android/build-apk.ps1
```

## 目录一览

| 路径 | 作用 |
| --- | --- |
| `content/` | 知识条目（.md），一条目一文件 |
| `docs/` | 网站本体（本地自托管根目录，也可作为 GitHub Pages 发布目录） |
| `tools/local_server.py` | 本地静态服务（仅监听 `127.0.0.1:8080`） |
| `tools/start-local-site.ps1` / `tools/stop-local-site.ps1` | 一键启动 / 停止本地服务 |
| `tools/install-local-site.ps1` | 创建桌面快捷方式（不设置开机自启；`-RemoveAutoStart` 可清理历史自启项） |
| `docs/data/` | 构建产物（自动生成，不要手改） |
| `docs/assets/questions/` | 题目截图 |
| `docs/files/` | 复习讲义（Word .docx 等，进 Git，可在「复习讲义」页下载原件） |
| `docs/preview/` | 由 `tools/build-previews.ps1` 生成的 Word 网页预览（点击讲义标题直接打开，不下载） |
| `docs/vendor/` | MathJax、marked 本地副本（离线可用） |
| `tools/` | `build.ps1` 构建、`check.ps1` 校验 |
| `android/` | 安卓 App（WebView 外壳）源码与 `build-apk.ps1` 打包脚本 |
| `docs/download/` | 安卓 APK 下载 |
| `AI_PROTOCOL.md` | AI 协作协议（唯一规范） |
| `使用说明.md` | 给人看的操作说明 |

本地自托管地址：`http://127.0.0.1:8080/`（请勿与 `localhost` 混用）。在线备份地址：`https://yjw256.github.io/knowledge-base/`