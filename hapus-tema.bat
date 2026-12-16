@echo off
title Hapus / Restore Tema Asli Antigravity
echo ======================================================
echo   Mengembalikan Antigravity ke Tampilan Standar Asli
echo   Pastikan aplikasi Antigravity sudah DITUTUP!
echo ======================================================
echo.
where node >nul 2>nul
if errorlevel 1 (
  echo [PERLU NODE.JS] Node.js belum terpasang di Windows ini.
  echo Silakan install dulu dari: https://nodejs.org
  echo.
  pause
  exit /b 1
)
node "%~dp0theme-patcher.cjs" restore
echo.
pause
