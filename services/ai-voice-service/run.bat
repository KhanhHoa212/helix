@echo off
cd /d "%~dp0"
echo ==============================================
echo   HELIX AI Voice Service (Edge-TTS)
echo ==============================================

if not exist venv (
    echo [1/3] Creating Python virtual environment...
    python -m venv venv
)

echo [2/3] Activating virtual environment...
call venv\Scripts\activate.bat

echo [3/3] Checking dependencies...
pip install -r requirements.txt --quiet

echo Starting AI Voice Service on http://localhost:5050...
python run.py
pause
