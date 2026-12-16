@echo off
setlocal
cd /d "%~dp0"
if exist "runtime\node.exe" (
  set "HOSHI_DATA=%~dp0..\data"
  "runtime\node.exe" launcher.mjs stop
) else (
  node.exe launcher.mjs stop
)
if errorlevel 1 pause
