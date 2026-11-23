@echo off
cd /d "%~dp0"
start "" cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:8000"
echo MTG app server is running. Close this window to stop.
py -m http.server 8000
