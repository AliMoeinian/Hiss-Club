@echo off
setlocal EnableExtensions
title HissClub - Local Server
cd /d "%~dp0"

echo.
echo   ========================================
echo    HissClub  -  Local Launcher (v0.7.0)
echo   ========================================
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js is not installed or not in PATH.
  echo Please install Node.js LTS from: https://nodejs.org/
  echo.
  pause
  exit /b 1
)

where npm >nul 2>&1
if errorlevel 1 (
  echo [ERROR] npm is not available in PATH.
  echo Please reinstall Node.js LTS from: https://nodejs.org/
  echo.
  pause
  exit /b 1
)

if not exist "node_modules\" (
  echo [1/3] Installing dependencies...
  call npm install
  if errorlevel 1 (
    echo.
    echo [ERROR] npm install failed. Check your internet connection and try again.
    pause
    exit /b 1
  )
) else (
  echo [1/3] Dependencies already installed.
)

echo [2/3] Building HissClub for smooth local performance...
call npm run build
if errorlevel 1 (
  echo.
  echo [ERROR] Build failed.
  pause
  exit /b 1
)

echo [3/3] Starting local server and opening browser...
echo Press Ctrl+C in this window to stop HissClub.
echo.
call node ".\node_modules\vite\bin\vite.js" preview --host 127.0.0.1 --port 5174 --open
if errorlevel 1 (
  echo.
  echo [ERROR] Could not start the local server.
)

echo.
pause
endlocal
