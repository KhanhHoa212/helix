
@echo off
setlocal

cd /d "%~dp0"

echo ========================================================
echo   HELIX Pronunciation Assessment Service
echo ========================================================

REM 1. Verify FFmpeg installation
set "FFMPEG_BIN=%~dp0tools\ffmpeg\bin"
set "FFMPEG_BINARY=%FFMPEG_BIN%\ffmpeg.exe"

if not exist "%FFMPEG_BINARY%" (
    echo [ERROR] FFmpeg executable not found:
    echo %FFMPEG_BINARY%
    echo.
    echo Please install FFmpeg into tools\ffmpeg\bin
    exit /b 1
)

REM 2. Verify Python environment
if not exist "venv\Scripts\python.exe" (
    echo [1/3] Creating Python virtual environment...
    python -m venv venv

    if errorlevel 1 (
        echo [ERROR] Cannot create virtual environment.
        exit /b 1
    )
)

echo [2/3] Activating virtual environment...
call venv\Scripts\activate.bat

if errorlevel 1 (
    echo [ERROR] Cannot activate virtual environment.
    exit /b 1
)

REM 3. Install dependencies
echo [3/3] Checking dependencies...
python -m pip install -r requirements.txt

if errorlevel 1 (
    echo [ERROR] Dependency installation failed.
    exit /b 1
)

REM 4. Verify FFmpeg executable
"%FFMPEG_BINARY%" -version

if errorlevel 1 (
    echo [ERROR] FFmpeg cannot execute.
    exit /b 1
)

echo.
echo Starting HELIX on http://localhost:5051
echo Swagger UI: http://localhost:5051/docs
echo.

python run.py

endlocal
pause
