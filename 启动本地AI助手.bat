@echo off
title 知识库本地 AI 小助手 (127.0.0.1:18765)
cd /d "%~dp0"
echo 正在启动知识库本地 AI 小助手，请勿关闭本窗口……
where python >nul 2>nul
if %errorlevel%==0 (
    python "%~dp0tools\kb_local_bridge.py" --open-browser
) else (
    py -3 "%~dp0tools\kb_local_bridge.py" --open-browser
)
echo.
echo 本地小助手已退出。如遇到报错，请把上方提示截图发给豆包排查。
pause
