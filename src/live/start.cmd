@echo off
setlocal
cd /d "%~dp0"
if exist "runtime\node.exe" (
  set "HOSHI_DATA=%~dp0..\data"
  set "HOSHI_HOST=127.0.0.1"
  "runtime\node.exe" launcher.mjs
) else (
  where.exe node.exe >nul 2>nul
  if errorlevel 1 (
    echo Please extract the complete desktop ZIP, or install Node.js 24+ for development.
    pause
    exit /b 1
  )
  node.exe launcher.mjs
)
if errorlevel 1 pause
