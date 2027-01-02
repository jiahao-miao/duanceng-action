@echo off
chcp 65001 >nul
cd /d "%~dp0"
python lan_server.py --html "..\断层行动html 2.4 Beta 1.html"
pause
