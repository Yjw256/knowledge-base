@echo off
rem Open the local knowledge base. Also silently register the kbwps:// protocol so books open in WPS.
set "ROOT=%~dp0"
if exist "%ROOT%tools\register-wps-protocol.ps1" (
  powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%ROOT%tools\register-wps-protocol.ps1" >nul 2>&1
)
start "" "%ROOT%docs\index.html"