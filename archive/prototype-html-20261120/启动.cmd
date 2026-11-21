@echo off
cd /d "%~dp0"
echo Starting local static server for HTML history snapshot ...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1" -Port 8080
if errorlevel 1 (
  echo.
  echo Fallback: try python
  python -m http.server 8080
)
pause
