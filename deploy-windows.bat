@echo off
title LamarFlow Production Server (PC Lokal & Wi-Fi)
echo ========================================================
echo   LAMARFLOW - DEPLOY PRODUCTION DI KOMPUTER SENDIRI
echo ========================================================
echo.
echo [1/2] Membangun tampilan web (Production Build)...
call npm run build
if errorlevel 1 (
  echo Gagal build! Pastikan sudah menjalankan: npm run install:all
  pause
  exit /b 1
)
echo.
echo [2/2] Menyalakan Server Production di Port 3001...
echo       Buka di PC ini : http://localhost:3001
echo       Buka dari HP   : Lihat alamat Wi-Fi/HP yang muncul di bawah!
echo.
set NODE_ENV=production
node server/index.js
pause
