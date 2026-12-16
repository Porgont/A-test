@echo off
setlocal
cd /d "%~dp0"
where.exe node.exe >nul 2>nul
if errorlevel 1 (
  echo Node.js 24 or later is needed.
  echo Windows x64: run node-v24.24.0-x64.msi in this folder first.
  echo Other platforms: https://nodejs.org/en/download
  pause
  exit /b 1
)
node.exe launcher.mjs
if errorlevel 1 pause
