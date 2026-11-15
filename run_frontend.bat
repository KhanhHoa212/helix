@echo off
set "PATH=C:\Program Files\nodejs;%PATH%"
cd /d "%~dp0frontend"
echo Starting HELIX Frontend on http://localhost:3000 ...
npm run dev -- --port 3000
