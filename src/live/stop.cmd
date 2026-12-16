@echo off
setlocal
cd /d "%~dp0"
node.exe launcher.mjs stop
if errorlevel 1 pause
