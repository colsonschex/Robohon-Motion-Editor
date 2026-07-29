d@echo off
title Robohon Motion Editor Local Server

REM Force working directory to the folder where THIS .bat file lives
cd /d "%~dp0"

echo Serving Robohon Motion Editor from:
echo %cd%
echo.

echo Starting Robohon Motion Editor on http://localhost:8000 ...
start "" http://localhost:8000

python -m http.server 8000

pause