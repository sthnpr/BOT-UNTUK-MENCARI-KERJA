@echo off
title LamarFlow Public Online Server (Cloudflare Tunnel)
echo ==================================================================
echo   LAMARFLOW - ONLINE KE INTERNET DARI KOMPUTER SENDIRI (GRATIS)
echo ==================================================================
echo.
echo [1/3] Membangun Production Build...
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
echo [4/4] Membuka Public HTTPS Tunnel (Cloudflare)...
echo       Link publik https://xxxx.trycloudflare.com akan muncul di bawah!
echo       Setiap orang yang buka link ini mendapat akun/Guest terpisah.
echo.

where cloudflared >nul 2>nul
if %errorlevel%==0 (
  cloudflared tunnel --url http://127.0.0.1:3001
) else (
  echo cloudflared belum terinstall global, menjalankan otomatis via npx...
  npx -y cloudflared tunnel --url http://127.0.0.1:3001
)
pause
