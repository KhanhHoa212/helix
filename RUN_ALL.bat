@echo off
title HELIX SYSTEM LAUNCHER
echo ========================================================
echo         DANG KHOI DONG HE THONG HELIX (FE + BE)
echo ========================================================
echo.

cd /d "%~dp0"

echo [1/2] Dang khoi dong Backend (.NET 10 WebAPI)...
start "HELIX Backend (Port 5250)" cmd /k "run_backend.bat"

ping 127.0.0.1 -n 4 >nul

echo [2/2] Dang khoi dong Frontend (Vite React)...
start "HELIX Frontend (Port 5173)" cmd /k "run_frontend.bat"

ping 127.0.0.1 -n 4 >nul

echo.
echo ========================================================
echo   HE THONG DA KHOI DONG THANH CONG!
echo   Frontend : http://localhost:5173
echo   Backend  : http://localhost:5250
echo   Swagger  : http://localhost:5250/swagger
echo ========================================================
echo Dang mo trinh duyet...
start http://localhost:5173
