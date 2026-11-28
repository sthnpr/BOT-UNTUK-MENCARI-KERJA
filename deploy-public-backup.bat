@echo off
title LamarFlow Public Online Server (Backup Anti-NXDOMAIN ISP)
echo ==================================================================
echo   LAMARFLOW - ONLINE KE INTERNET (JALUR BACKUP ANTI-NXDOMAIN ISP)
echo ==================================================================
echo.
echo [1/4] Membangun Production Build...
call npm run build
if errorlevel 1 (
  echo Gagal build! Jalankan dulu: npm run install:all
  pause
  exit /b 1
)

echo.
echo [2/4] Mematikan server lama di Port 3001 (jika masih berjalan)...
for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":3001 " ^| findstr "LISTENING"') do (
  taskkill /F /PID %%a >nul 2>nul
)
timeout /t 1 /nobreak >nul

echo.
echo [3/4] Menyalakan server LamarFlow versi terbaru di background (Port 3001)...
start "LamarFlow-API" /min cmd /c "set NODE_ENV=production && node server/index.js"
timeout /t 3 /nobreak >nul

echo.
echo [4/4] Membuka Public HTTPS Tunnel via localhost.run (domain .lhr.life)...
echo       Link publik https://xxxx.lhr.life langsung aktif tanpa delay DNS!
echo       Lokal di laptop ini: http://localhost:3001
echo.
ssh -o StrictHostKeyChecking=no -o ServerAliveInterval=30 -R 80:127.0.0.1:3001 nokey@localhost.run
pause
