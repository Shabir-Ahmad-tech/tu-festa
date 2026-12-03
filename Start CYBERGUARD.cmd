@echo off
cd /d "%~dp0"
python -B server.py --port 0 --lan --kiosk --open-browser
if errorlevel 1 pause
