@echo off
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\stop-local-site.ps1"
echo.
pause
