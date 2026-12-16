@echo off
title Pasang / Update Antigravity Liquid Glass Pro
echo ======================================================
echo   Antigravity Liquid Glass Pro Installer
echo   Pastikan aplikasi Antigravity sudah DITUTUP!
echo ======================================================
echo.
where node >nul 2>nul
if errorlevel 1 (
  echo [PERLU NODE.JS] Node.js belum terpasang di Windows ini.
  echo Silakan install dulu dari: https://nodejs.org
  echo Atau jalankan di PowerShell: winget install OpenJS.NodeJS.LTS
  echo.
  pause
  exit /b 1
)
node "%~dp0theme-patcher.cjs" install
echo.
pause
