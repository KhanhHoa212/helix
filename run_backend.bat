@echo off
set "DOTNET_CLI_HOME=%~dp0.dotnet_home"
set "DOTNET_SKIP_FIRST_TIME_EXPERIENCE=1"
set "DOTNET_NOLOGO=1"
set "DOTNET_CLI_TELEMETRY_OPTOUT=1"
cd /d "%~dp0backend"
echo Starting HELIX Backend on http://localhost:5250 ...
dotnet run --project src/Helix.API
